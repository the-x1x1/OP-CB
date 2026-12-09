import path from 'node:path';
import { promises as fs } from 'node:fs';
import {
  EventTypes,
  FIELD_OBJECT_TYPES,
  formatIssues,
  isValidLatLon,
  worldQuerySchema,
  type GeoBounds,
  type JsonValue,
  type TimeRange,
  type WorldEvent,
  type WorldObject,
  type WorldQuery,
  type WorldQueryResult,
  ownEntry,
} from '@opcb/world-model';
import type { TrackPoint } from '@opcb/state-engine';
import { mayExport } from '@opcb/provider-sdk';
import {
  applyObjectQuery,
  collapseDuplicatePlaces,
  executeEventQuery,
  executeQuery,
  executeQueryWithHistory,
  searchWorld,
} from '@opcb/query-engine';
import { whatChanged } from '@opcb/event-engine';
import { MAX_PRIVATE_FILE_BYTES, VaultPackError, parsePublisherKeyFile, placeHitToSearchResult } from '@opcb/offline';
import { exportBundle } from '@opcb/diagnostics';
import {
  EVENT_TYPE_LABELS,
  GEODATA_MAX_FILE_BYTES,
  MAX_OVERLAY_VALUE_OVERLAYS,
  MAX_READING_KEYS,
  formatViewLink,
  LOCAL_SERVICE_IDS,
  readGuideProgress,
  readPrepRecord,
  readCollectionLookupRequest,
  readReferenceSearchRequest,
  readShareStartRequest,
  readPassphraseChange,
  readPassphraseRequest,
  readPrivateId,
  readLibraryDownloadRequest,
  readLibraryAskRequest,
  readLibraryOpenRequest,
  type LocalServiceId,
  type LibraryOpenRequest,
  type MapDownloadRequest,
  type ModeState,
  type OperatingMode,
  type PrepRecord,
  type AppSettings,
  type Collection,
  type CollectionItem,
  type DiagnosticsSnapshot,
  type EventTypeInfo,
  type SearchResult,
  type TileCacheStatus,
  type TimelineState,
  type WorldSubscription,
} from '@opcb/ipc-contract';
import { SettingsWriteError } from '@opcb/config';
import type { RequestHandlers } from './contract.js';
import { BUILT_IN_LENSES, MAP_PROVIDER_CATALOG, resolveMapProviders } from '@opcb/render-core';
import { RuntimeCore, errorText } from './core.js';
import { filterObjects } from './support/subscriptions.js';
import { ownPlaceResults } from './support/own-places-search.js';
import { SKY_LIMIT_DEFAULT, skyOverhead } from './support/sky-overhead.js';
import { auroraHere } from './support/aurora-here.js';
import { zonesFromGeodata, zonesToGeodata } from './support/zone-geodata.js';
import { mergeObjectTrack } from './support/object-track.js';
import { libraryPath } from './support/local-services.js';
import { askLibrary } from './support/library-ask.js';
import {
  collectionFromGeodata,
  collectionGeodata,
  geoFormatFor,
  lineGeodata,
  MAX_LINE_EXPORT_POINTS,
  objectsToKml,
  trackGeodata,
  placesOf,
  type CollectionGeoFormat,
} from './support/collection-geodata.js';
import {
  DeniedError,
  InvalidRequestError,
  NotFoundError,
  UnavailableError,
  requireCollection,
  requireLens,
  requireWatchZone,
  validateCollection,
  validateRegion,
} from './validate.js';

const MAX_EXPORT_ROWS = 200_000;

/**
 * Every IPC channel, implemented once. The desktop's IPC router and the in-process client
 * call exactly this table; main may override individual channels (native dialogs, the
 * safeStorage credential store), but a channel is never left unimplemented here.
 */
/** "Nearby" in world.related: within this distance, altitude included. */
const NEARBY_RADIUS_M = 250_000;

export function createHandlers(core: RuntimeCore): RequestHandlers {
  const handlers: RequestHandlers = {
    // ---- app -----------------------------------------------------------------
    'app.info': async () => ({
      version: core.version,
      channel: core.channel,
      commit: core.commit,
      demoMode: core.demoMode(),
      platform: core.platform,
    }),
    'app.openExternal': async ({ url }) => {
      const target = externalUrl(url, core.externalHostAllowlist());
      let opened = false;
      await openOrSay('The link', async () => {
        opened = await core.hostBridge.openExternal(target);
      });
      return { opened };
    },

    // ---- settings ------------------------------------------------------------
    'settings.get': async () => core.settingsSnapshot(),
    'settings.set': async (patch) => {
      if (typeof patch !== 'object' || patch === null || Array.isArray(patch))
        throw new InvalidRequestError('settings patch must be an object');
      // Vaults are granted through the folder dialog (offline.addVault), which marks the folder;
      // a path typed into settings from the page is never one.
      if ('storage' in patch)
        throw new InvalidRequestError(
          'data vaults are added with offline.addVault and removed with offline.removeVault',
        );
      let next: AppSettings;
      try {
        next = await core.settings.patch(patch as Partial<AppSettings>);
      } catch (err) {
        // A write that failed is said as such (it carries its own code), not as a refused patch.
        if (err instanceof SettingsWriteError) throw err;
        throw new InvalidRequestError(errorText(err));
      }
      // Provider enablement is applied to the live host, not just persisted.
      const providers = (patch as Partial<AppSettings>).providers;
      if (providers) {
        for (const [providerId, value] of Object.entries(providers)) {
          if (core.providerHost.manifest(providerId)) await core.providerHost.setEnabled(providerId, value.enabled);
        }
      }
      // An operator-supplied sidecar path takes effect now, not at the next launch.
      if ((patch as Partial<AppSettings>).cameras) await core.applyGo2rtcSetting();
      core.updater.applyPolicy();
      return { ...next, providers: core.settingsSnapshot().providers, demoMode: core.demoMode() };
    },

    // ---- map providers -------------------------------------------------------
    'map.providers.list': async () => {
      const settings = core.settingsSnapshot();
      const configured = new Set<string>();
      for (const entry of MAP_PROVIDER_CATALOG) {
        if (entry.requiresCredential && (await core.credentials.has(entry.requiresCredential)))
          configured.add(entry.requiresCredential);
      }
      const online = core.providerHost.isOnline();
      const resolved = resolveMapProviders({
        credentials: configured,
        offlineBasemapAvailable: core.packs.pmtilesPaths().length > 0,
        online,
        // Only asked for offline: it waits for the cache's startup scan, and online the
        // answer changes nothing.
        cachedTileSources: online ? [] : await core.cachedTileSources(),
      });
      // The offline vector basemaps read the installed pack's archive: its address filled in here
      // (the catalogue cannot know it), and left empty — unselectable — without one.
      // Credited with what the pack's own source asks for, not the catalogue's default.
      const packUrl = core.offlineBasemapUrl();
      const packCredit = packUrl ? core.packs.pmtilesAttribution() : undefined;
      if (packUrl)
        for (const e of resolved)
          if (e.descriptor.kind === 'pmtiles' && !e.descriptor.url) {
            e.descriptor = { ...e.descriptor, url: packUrl, ...(packCredit ? { attribution: packCredit } : {}) };
            if (packCredit) e.attribution = packCredit;
          }
      // A Martin source the operator named (Settings → Rendering), in the dark and light styles.
      const martin = await core.martin.entries(settings.martin);
      return {
        basemaps: [...resolved.filter((e) => e.kind === 'basemap'), ...martin],
        terrains: resolved.filter((e) => e.kind === 'terrain'),
        activeBasemapId: settings.basemapId,
        activeTerrainId: settings.terrainId,
      };
    },

    /**
     * Which event types a watch zone can usefully subscribe to. A type is available when
     * something in *this* build can produce it: a registered rule whose object types an
     * enabled provider supplies, or one of the two the engine raises itself. The
     * interface used to carry a hardcoded list that included `satellite-decay` (no rule
     * produces it anywhere) and `launch` (a rule exists, no launch provider ships) while
     * omitting `watch-zone-entry`, which the evaluator requires for aircraft and vessel
     * entry alerts — so two boxes did nothing and the one that mattered was unreachable.
     */
    'events.types.list': async () => {
      const rules = core.events.activeRules();
      const enabled = core.providerHost.health.list().filter((e) => e.enabled);
      const suppliedTypes = new Set<string>();
      for (const entry of enabled) {
        for (const t of core.providerHost.manifest(entry.providerId)?.objectTypes ?? []) suppliedTypes.add(t);
      }
      const limitsDeclared = enabled.some((entry) =>
        (core.providerHost.manifest(entry.providerId)?.telemetry?.series ?? []).some((series) => series.limits),
      );
      const out: EventTypeInfo[] = [];
      for (const type of Object.values(EventTypes) as string[]) {
        const label = ownEntry(EVENT_TYPE_LABELS, type) ?? type;
        if (type === EventTypes.WatchZoneEntry || type === EventTypes.SourceStatusChange) {
          out.push({ type, label, available: true, objectTypes: [] });
          continue;
        }
        const rule = rules.find((r) => r.eventTypes.includes(type));
        if (!rule) {
          out.push({
            type,
            label,
            available: false,
            unavailableReason: 'No rule in this build produces this event',
            objectTypes: [],
          });
          continue;
        }
        const objectTypes = [...rule.objectTypes];
        // A reading passes a limit only where a source says what its limits are.
        if (type === EventTypes.ReadingLimit && !limitsDeclared) {
          out.push({
            type,
            label,
            available: false,
            unavailableReason: 'No enabled source declares limits for its readings',
            objectTypes,
          });
          continue;
        }
        const supplied = objectTypes.filter((t) => suppliedTypes.has(t));
        out.push(
          supplied.length > 0
            ? { type, label, available: true, objectTypes }
            : {
                type,
                label,
                available: false,
                unavailableReason: `No enabled source provides ${objectTypes.join(' or ')}`,
                objectTypes,
              },
        );
      }
      return out;
    },

    // ---- world ---------------------------------------------------------------
    'world.query': async (request) => {
      const query = parseQuery(request);
      if (!core.isLive()) {
        const objects = await core.activeObjects();
        return applyObjectQuery(objects, stripTime(query), 'historical', core.clock.now());
      }
      if (query.time)
        return executeQueryWithHistory(query, {
          state: core.state,
          history: core.historyReader,
          now: () => core.clock.now(),
        });
      return executeQuery(query, { state: core.state, now: () => core.clock.now() });
    },
    'world.get': async ({ objectId }) => {
      requireId(objectId, 'objectId');
      if (core.isLive()) return core.state.get(objectId) ?? null;
      for (const o of await core.activeObjects()) if (o.id === objectId) return o;
      return null;
    },
    'world.track': async ({ objectId, time, selected }) => {
      requireId(objectId, 'objectId');
      const range = time ?? {
        start: new Date(core.clock.now() - 3_600_000).toISOString(),
        end: new Date(core.clock.now()).toISOString(),
      };
      requireRange(range);
      const live = core.state.track(objectId);
      // A history read that fails would otherwise be indistinguishable from an object
      // with no recorded track: the caller would be shown a short trail and told
      // nothing. The failure is logged and surfaced on the result instead.
      let persisted: TrackPoint[] = [];
      let historyError: string | undefined;
      try {
        persisted = await core.history.track(objectId, range);
      } catch (err) {
        historyError = errorText(err);
        core.log.warn('history track read failed', { objectId, error: historyError });
      }
      core.noteHistoryRead(historyError);
      // History is authoritative for the requested window; live track points fill the tail.
      const seen = new Set(persisted.map((p) => p.observedAt));
      const merged = [...persisted, ...live.filter((p) => !seen.has(p.observedAt) && within(range, p.observedAt))];
      merged.sort((a, b) => Date.parse(a.observedAt) - Date.parse(b.observedAt));
      // The selected object, live: what its source can add (support/object-track.ts). Only
      // ever for the object the operator selected — the flag is the shell's to set, and a
      // source is asked for nothing about anything else.
      if (selected === true && core.isLive())
        return mergeObjectTrack(merged, await core.objectTracks(objectId, range), range);
      return merged;
    },
    'world.details': async ({ objectId, observer }) => {
      requireId(objectId, 'objectId');
      const where =
        observer && isValidLatLon(observer.latitude, observer.longitude)
          ? { latitude: observer.latitude, longitude: observer.longitude }
          : undefined;
      return core.objectDetails(objectId, where);
    },
    'world.flight': async ({ objectId }) => {
      requireId(objectId, 'objectId');
      return core.flightInfo(objectId);
    },
    'world.events': async (request) => {
      const query = parseQuery(request);
      return executeEventQuery(query, { events: core.events.store, now: () => core.clock.now() });
    },
    'world.event': async ({ eventId }) => {
      requireId(eventId, 'eventId');
      return core.events.store.get(eventId) ?? null;
    },
    'world.subscribe': async (request, ctx) => {
      const subscription = parseSubscription(request);
      core.subscriptions.set(ctx.clientId, subscription);
      const objects = await core.activeObjects();
      const snapshot = filterObjects(objects, subscription);
      const { first, more } = core.snapshotPages.start(ctx.clientId, snapshot, parsePageSize(request));
      return { snapshot: first, count: snapshot.length, ...(more ? { more } : {}) };
    },
    'world.subscribe.more': async ({ token }, ctx) => {
      if (typeof token !== 'string' || !token) throw new InvalidRequestError('world.subscribe.more needs a token');
      const next = core.snapshotPages.next(ctx.clientId, token);
      // Expired, finished, or replaced by a newer subscription: the page starts over.
      if (!next) throw new NotFoundError('snapshot page not found (expired or replaced)');
      return { snapshot: next.page, done: next.done };
    },
    'world.related': async ({ objectId, eventId }) => {
      if (!objectId && !eventId) throw new InvalidRequestError('world.related needs objectId or eventId');
      const objects: WorldObject[] = [];
      const events: WorldEvent[] = [];
      if (eventId) {
        const event = core.events.store.get(eventId);
        if (event) {
          events.push(...core.events.store.related({ eventId }));
          for (const id of event.objectIds) {
            const o = core.state.get(id);
            if (o) objects.push(o);
          }
        }
      }
      if (objectId) {
        events.push(...core.events.store.related({ objectId }));
        const object = core.state.get(objectId);
        // Proximity, nothing more: the eight nearest objects of any type within 250 km.
        // "Related" in the panel means "also here", and the panel labels it that way —
        // no provider, category or causal relationship is inferred from position.
        // Distance is in three dimensions: the spatial index is by ground position, and an
        // earthquake's "nearby" list was five Starlinks passing 550 km overhead.
        if (object?.position) {
          const alt = object.position.altitudeM ?? 0;
          let kept = 0;
          for (const near of core.state.nearest(object.position, 64, undefined, NEARBY_RADIUS_M)) {
            if (near.object.id === objectId) continue;
            // A wind grid's point is a sample of a field, not something "also here": with the
            // wind layer on, the nearest one would take a place among the eight.
            if (FIELD_OBJECT_TYPES.has(near.object.type) && !FIELD_OBJECT_TYPES.has(object.type)) continue;
            const dAlt = (near.object.position?.altitudeM ?? 0) - alt;
            if (Math.hypot(near.distanceM, dAlt) > NEARBY_RADIUS_M) continue;
            objects.push(near.object);
            if (++kept >= 8) break;
          }
        }
      }
      return { objects: dedupeById(objects), events: dedupeById(events) };
    },
    'world.whatChanged': async ({ region, time }) => {
      const parsedRegion = validateRegion(region);
      if (!parsedRegion) throw new InvalidRequestError('invalid region');
      requireRange(time);
      return whatChanged(
        { region: parsedRegion, time },
        {
          events: core.events.store,
          state: core.state,
          history: core.historyReader,
          now: () => core.clock.now(),
        },
      );
    },
    'world.viewport': async ({ bounds, zoom, center }) => {
      if (!isBounds(bounds) || typeof zoom !== 'number' || !Number.isFinite(zoom))
        throw new InvalidRequestError('invalid viewport');
      const c =
        center && isValidLatLon(center.latitude, center.longitude)
          ? { latitude: center.latitude, longitude: center.longitude }
          : undefined;
      core.setViewport(bounds, c);
    },

    // ---- sources -------------------------------------------------------------
    'sources.list': async () => {
      core.tellUnreadable(core.providerSettings.problem, 'Source settings');
      return core.providerHost.health.list();
    },
    'overlays.list': async () => core.providerHost.overlays(),
    'geodata.read': async ({ name, data }) => {
      if (typeof name !== 'string' || !name || typeof data !== 'string')
        throw new InvalidRequestError('geodata.read needs a file name and its bytes');
      const bytes = Buffer.from(data, 'base64');
      if (bytes.byteLength > GEODATA_MAX_FILE_BYTES)
        return { shapes: [], issues: [`larger than ${GEODATA_MAX_FILE_BYTES / 1024 / 1024} MB`] };
      const read = await core.readGeodataFile(name, new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength));
      return { ...(read.format ? { format: read.format } : {}), shapes: read.features, issues: read.issues };
    },
    'overlays.valueAt': async ({ position, overlayIds }) => {
      if (!position || !isValidLatLon(position.latitude, position.longitude))
        throw new InvalidRequestError('overlays.valueAt needs a position');
      if (!Array.isArray(overlayIds) || overlayIds.some((id) => typeof id !== 'string' || !id))
        throw new InvalidRequestError('overlays.valueAt needs overlayIds');
      return core.overlayValues(
        { latitude: position.latitude, longitude: position.longitude },
        overlayIds.slice(0, MAX_OVERLAY_VALUE_OVERLAYS),
      );
    },
    'sources.manifest': async ({ providerId }) => {
      requireId(providerId, 'providerId');
      return core.providerHost.manifest(providerId) ?? null;
    },
    'sources.setEnabled': async ({ providerId, enabled }) => {
      requireId(providerId, 'providerId');
      if (!core.providerHost.manifest(providerId)) throw new NotFoundError(`unknown provider ${providerId}`);
      await core.providerHost.setEnabled(providerId, enabled === true);
      // What the host holds after the wait, not what this request asked: a switch asked for
      // after this one may have finished first (off while on was still starting), and writing
      // this request's word to the file brought the source back on at the next start.
      const now = core.providerHost.list().find((p) => p.manifest.id === providerId)?.enabled ?? enabled === true;
      if (!now) core.state.removeProvider(providerId);
      const current = core.settings.get();
      await core.settings.patch({ providers: { ...current.providers, [providerId]: { enabled: now } } });
    },
    'sources.refresh': async ({ providerId }) => {
      requireId(providerId, 'providerId');
      if (!core.providerHost.manifest(providerId)) throw new NotFoundError(`unknown provider ${providerId}`);
      await core.providerHost.pollNow(providerId);
      core.state.flush();
    },
    'sources.connection': async () => core.connectionSnapshot(),
    'sources.settings.get': async ({ providerId }) => {
      requireId(providerId, 'providerId');
      return core.providerSettings.get(providerId);
    },
    'sources.settings.set': async ({ providerId, settings }) => {
      requireId(providerId, 'providerId');
      // Deliberately not restricted to registered providers: settings belong to the
      // provider *id*, not to a live instance. They are written before a provider loads,
      // survive a composition that does not include it, and are read when it returns —
      // which is what makes them persist across a restart.
      if (typeof settings !== 'object' || settings === null || Array.isArray(settings))
        throw new InvalidRequestError('settings must be an object');
      await core.providerSettings.set(providerId, settings as Record<string, JsonValue>);
    },

    // ---- connector definitions (ADR-013 amendment 2026-09-23) ---------------
    'sources.definitions.list': async () => core.definitions.listing(),
    'sources.definitions.reload': async () => core.definitions.reload(),
    'sources.definitions.setEnabled': async ({ file, enabled }) => {
      if (typeof file !== 'string' || file.length === 0 || file.length > 300)
        throw new InvalidRequestError('invalid file');
      return core.definitions.setEnabled(file, enabled === true);
    },
    // The runtime cannot open a window; main overrides this with the OS file manager.
    'sources.definitions.openFolder': async () => ({ opened: false, folder: core.definitions.folder() }),
    'sources.definitions.draft': async ({ url }, ctx) => {
      if (typeof url !== 'string' || url.length > 2048) throw new InvalidRequestError('invalid url');
      return core.definitions.draft(url, ctx.signal);
    },
    'sources.definitions.save': async ({ id, definition }) => {
      if (typeof id !== 'string') throw new InvalidRequestError('invalid id');
      if (typeof definition !== 'object' || definition === null || Array.isArray(definition))
        throw new InvalidRequestError('definition must be an object');
      return core.definitions.save(id, definition as Record<string, JsonValue>);
    },

    // ---- credentials (never readable through IPC) -----------------------------
    'credentials.has': async ({ key }) => {
      requireId(key, 'key');
      return { present: await core.credentials.has(key) };
    },
    'credentials.set': async ({ key, value }) => {
      requireId(key, 'key');
      if (typeof value !== 'string' || value.length === 0 || value.length > 4096)
        throw new InvalidRequestError('credential value must be a non-empty string');
      await core.credentials.set(key, value);
    },
    'credentials.delete': async ({ key }) => {
      requireId(key, 'key');
      await core.credentials.delete(key);
    },

    // ---- history and timeline -------------------------------------------------
    'history.query': async (request) => {
      const query = parseQuery(request);
      return core.history.queryObjects(query);
    },
    'history.availability': async ({ objectTypes }) => {
      const list = await core.history.availability(objectTypes && objectTypes.length ? objectTypes : undefined);
      return list.map((a) => ({ objectType: a.objectType, ranges: a.ranges.map((r) => ({ ...r })) }));
    },
    'history.usage': async () => core.history.usage(),
    'history.readings': async ({ objectId, keys, time }) => {
      requireId(objectId, 'objectId');
      requireRange(time);
      if (
        !Array.isArray(keys) ||
        keys.length === 0 ||
        keys.length > MAX_READING_KEYS ||
        !keys.every((k) => typeof k === 'string' && k.length > 0 && k.length <= 64)
      )
        throw new InvalidRequestError(`keys must be 1–${MAX_READING_KEYS} names`);
      return core.history.readings(objectId, keys, time);
    },
    'timeline.get': async () => core.timeline.state(),
    'timeline.set': async (update) => {
      if (typeof update !== 'object' || update === null)
        throw new InvalidRequestError('timeline update must be an object');
      const before = core.timeline.currentMode;
      let state: TimelineState;
      try {
        state = core.timeline.set(update);
      } catch (err) {
        throw new InvalidRequestError(errorText(err));
      }
      if (before !== 'LIVE' && state.mode === 'LIVE') core.resetProjection();
      else if (state.mode !== 'LIVE' && state.mode !== 'PAUSED') await core.projectHistorical();
      await core.timeline.refreshAvailability().catch(() => undefined);
      return core.timeline.state();
    },

    // ---- search and lenses ----------------------------------------------------
    'search.query': async ({ text, bias, limit }) => {
      if (typeof text !== 'string') throw new InvalidRequestError('search text must be a string');
      const trimmed = text.trim();
      if (!trimmed) return [];
      const resolvedBias = bias ?? core.defaultBias();
      const results = searchWorld(trimmed.slice(0, 500), {
        state: core.state,
        gazetteer: core.gazetteer,
        events: core.events.store,
        now: () => core.clock.now(),
        limit: clampLimit(limit, 20, 100),
        ...(resolvedBias ? { bias: resolvedBias } : {}),
      });
      // Worldpack place hits that the gazetteer merged keep their 'worldpack' source label.
      const merged = mergePackResults(core, trimmed, results, clampLimit(limit, 20, 100));
      // The operator's own places: collected locations and watch zones, by name.
      const own = ownPlaceResults(
        await core.collections.list(),
        await core.watchZoneStore.list(),
        trimmed.slice(0, 200),
        10,
      );
      if (!own.length) return merged;
      return [...own, ...merged]
        .sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
        .slice(0, clampLimit(limit, 20, 100));
    },
    // Online geocoding is asked by the desktop main process, which overrides this with the
    // rate-limited Nominatim/Photon client (apps/desktop/src/main/place-search.ts). Anywhere
    // else — the browser build, tests — there is none, and nothing is sent anywhere.
    'search.places': async () => ({
      status: 'unavailable',
      results: [],
      attribution: '',
      message: 'Online place search is part of the desktop app; the built-in gazetteer is searched instead.',
    }),
    // Street-level pictures: the desktop app's main process asks Panoramax
    // (apps/desktop/src/main/street-level.ts); anywhere else there is no such client.
    'imagery.streetLevel': async () => ({
      status: 'unavailable',
      pictures: [],
      attribution: '',
      message: 'Street-level pictures are part of the desktop app.',
    }),
    // The satellites above a place's horizon now (support/sky-overhead.ts): from the live
    // world's propagated positions, nothing looked up.
    'sky.overhead': async ({ observer, minElevationDeg, limit, excludeCategories, visibleOnly }) => {
      const { latitude, longitude } = observer ?? {};
      if (
        typeof latitude !== 'number' ||
        typeof longitude !== 'number' ||
        !(Math.abs(latitude) <= 90) ||
        !(Math.abs(longitude) <= 180)
      )
        throw new InvalidRequestError('sky.overhead needs an observer');
      const min = typeof minElevationDeg === 'number' ? Math.max(-5, Math.min(90, minElevationDeg)) : 0;
      const sky = skyOverhead(core.state.ofType('satellite'), { latitude, longitude }, core.clock.now(), {
        minElevationDeg: min,
        limit: clampLimit(limit, SKY_LIMIT_DEFAULT, 500),
        ...(Array.isArray(excludeCategories) ? { excludeCategories: excludeCategories.slice(0, 20) } : {}),
        ...(visibleOnly === true ? { visibleOnly: true } : {}),
      });
      // And the aurora forecast there, from the areas an aurora source holds (support/aurora-here.ts).
      const aurora = auroraHere(core.state.ofType('weather-alert'), { latitude, longitude });
      // And the planetary K index, for the whole Earth (support/kp-index.ts).
      const kp = core.kpIndex.current();
      return { ...sky, ...(aurora ? { aurora } : {}), ...(kp ? { kp } : {}) };
    },
    // Offline reverse lookup ("What's here"): the gazetteers in memory, nothing sent anywhere.
    'search.nearest': async ({ position, kinds, limit, maxDistanceM }) => {
      const { latitude, longitude } = position ?? {};
      if (
        typeof latitude !== 'number' ||
        typeof longitude !== 'number' ||
        !(Math.abs(latitude) <= 90) ||
        !(Math.abs(longitude) <= 180)
      )
        throw new InvalidRequestError('search.nearest needs a position');
      return (
        core.gazetteer.nearest?.(
          { latitude, longitude },
          {
            kinds: kinds?.length ? kinds : ['city'],
            limit: clampLimit(limit, 1, 10),
            ...(maxDistanceM !== undefined ? { maxDistanceM } : {}),
          },
        ) ?? []
      ).map((p) => ({
        id: p.id,
        name: p.name,
        kind: p.kind === 'coordinate' ? 'poi' : p.kind,
        position: p.position,
        distanceM: Math.round(p.distanceM),
        bearingDeg: Math.round(p.bearingDeg * 10) / 10,
        ...(p.countryCode ? { countryCode: p.countryCode } : {}),
        ...(p.region ? { region: p.region } : {}),
      }));
    },
    'lenses.list': async () => core.allLenses(),
    'lenses.save': async (lens) => {
      const parsed = requireLens(lens);
      if (parsed.builtIn) throw new InvalidRequestError('built-in lenses cannot be overwritten');
      await core.lenses.save(parsed);
      const all = await core.allLenses();
      core.emitter.emit('lenses.changed', all);
      return all;
    },
    'lenses.delete': async ({ id }) => {
      requireId(id, 'id');
      // Checked without a wait: waiting here let a save of the same lens asked for after this
      // deletion be applied before it, and the deletion then removed the lens just saved.
      if (BUILT_IN_LENSES.some((l) => l.id === id)) throw new InvalidRequestError('built-in lenses cannot be deleted');
      await core.lenses.remove(id);
      const all = await core.allLenses();
      core.emitter.emit('lenses.changed', all);
      return all;
    },

    // ---- collections ----------------------------------------------------------
    'collections.list': async () => core.listFor(core.collections, 'Places'),
    'collections.save': async (collection) => core.collections.save(requireCollection(collection)),
    'collections.delete': async ({ id }) => {
      requireId(id, 'id');
      return core.collections.remove(id);
    },
    'collections.export': async ({ id, format = 'json' }) => {
      requireId(id, 'id');
      if (!['json', 'gpx', 'kml', 'geojson'].includes(format))
        throw new InvalidRequestError('format must be json, gpx, kml or geojson');
      const collection = await core.collections.get(id);
      if (!collection) throw new NotFoundError(`unknown collection ${id}`);
      const geo = format === 'json' ? undefined : (format as CollectionGeoFormat);
      const choice = await core.hostBridge.pickSaveFile({
        title: 'Export collection',
        defaultPath: suggestedPath(core, `${slug(collection.name)}.${geo ?? 'opcb-collection.json'}`),
        filters: [
          geo === 'gpx'
            ? { name: 'GPX waypoints', extensions: ['gpx'] }
            : geo === 'kml'
              ? { name: 'KML placemarks', extensions: ['kml'] }
              : geo === 'geojson'
                ? { name: 'GeoJSON', extensions: ['geojson'] }
                : { name: 'OP-CB collection', extensions: ['json'] },
        ],
      });
      if ('cancelled' in choice) return { cancelled: true };
      // The operator's own places go out as they are; a collected object's position only while
      // it is in the world and every source behind it allows export (the rule export.objects
      // keeps) — in the collection file too, where such an object keeps its name and id only.
      const attribution = new Set<string>();
      let skipped = 0;
      const mayGo = (item: CollectionItem): boolean => {
        if (item.kind !== 'object' || !item.position) return true;
        const object = item.objectId ? core.state.get(item.objectId) : undefined;
        const ok =
          !!object &&
          object.sourceRefs.every((r) => {
            const policy = core.policyFor(r.providerId);
            return !!policy && mayExport(policy);
          });
        if (!ok) skipped++;
        else if (object?.provenance.attribution) attribution.add(object.provenance.attribution);
        return ok;
      };
      if (!geo) {
        const items = collection.items.map((item) => {
          if (mayGo(item)) return item;
          const { position: _withheld, ...rest } = item;
          return rest;
        });
        await writeExportFile(
          choice.path,
          `${JSON.stringify({ version: 1, collection: { ...collection, items } }, null, 2)}\n`,
        );
        return skipped ? { path: choice.path, skipped } : { path: choice.path };
      }
      const items = collection.items.filter((item) => !!item.position && mayGo(item));
      const places = placesOf(items);
      const body = collectionGeodata(geo, collection, places, {
        exportedAt: new Date(core.clock.now()).toISOString(),
        attribution: [...attribution].sort(),
      });
      await writeExportFile(choice.path, `${body}\n`);
      core.log.info('collection exported', { format: geo, places: places.length, skipped });
      return { path: choice.path, places: places.length, skipped };
    },
    'collections.import': async () => {
      const choice = await core.hostBridge.pickOpenFile({
        title: 'Import collection',
        filters: [{ name: 'Collection, or places (GPX, KML, GeoJSON)', extensions: ['json', 'gpx', 'kml', 'geojson'] }],
      });
      if ('cancelled' in choice) return { imported: null, issues: ['cancelled'] };
      let raw: string;
      let fileMtimeMs = core.clock.now();
      try {
        const stat = await fs.stat(choice.path);
        if (Number.isFinite(stat.mtimeMs)) fileMtimeMs = Math.floor(stat.mtimeMs);
        if (stat.size > MAX_COLLECTION_IMPORT_BYTES)
          return { imported: null, issues: [`file is larger than ${MAX_COLLECTION_IMPORT_BYTES / 1_000_000} MB`] };
        raw = await fs.readFile(choice.path, 'utf8');
      } catch (err) {
        return { imported: null, issues: [`file is not readable: ${errorText(err)}`] };
      }
      // Places from another tool: a new collection of locations, named after the file.
      const geo = geoFormatFor(choice.path);
      if (geo) {
        const read = collectionFromGeodata(geo, raw, {
          name: path.basename(choice.path).replace(/\.[^.]+$/, ''),
          nowIso: new Date(core.clock.now()).toISOString(),
          fileTime: new Date(fileMtimeMs).toISOString(),
        });
        if ('malformed' in read) return { imported: null, issues: [read.malformed] };
        if (!read.collection.items.length)
          return {
            imported: null,
            issues: [
              `no places in the file${read.skipped ? ` (${read.skipped} lines, shapes or bad points left out)` : ''}`,
            ],
          };
        const placed = await importedCollection(read.collection, (id) => core.collections.get(id));
        if (!placed.unchanged) await core.collections.save(placed.collection);
        return {
          imported: placed.collection,
          issues: read.skipped
            ? [`${read.skipped} lines, shapes or bad points left out: a collection keeps places`]
            : [],
        };
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw) as unknown;
      } catch {
        return { imported: null, issues: ['file is not valid JSON'] };
      }
      const envelope = parsed as { collection?: unknown };
      const collection = validateCollection(envelope?.collection ?? parsed);
      if (!collection) return { imported: null, issues: ['file does not contain a valid collection'] };
      const placed = await importedCollection(collection, (id) => core.collections.get(id));
      if (placed.unchanged) return { imported: placed.collection, issues: [] };
      await core.collections.save(placed.collection);
      return { imported: placed.collection, issues: [] };
    },

    // ---- watch zones ----------------------------------------------------------
    'watchzones.list': async () => core.listFor(core.watchZoneStore, 'Watch zones'),
    'watchzones.save': async (zone) => {
      const parsed = requireWatchZone(zone);
      const zones = await core.watchZoneStore.save(parsed);
      core.watchZones.setZones(zones);
      return zones;
    },
    'watchzones.export': async ({ format }) => {
      if (format !== 'kml' && format !== 'geojson') throw new InvalidRequestError('format must be kml or geojson');
      const zones = await core.watchZoneStore.list();
      const choice = await core.hostBridge.pickSaveFile({
        title: 'Export watch zones',
        defaultPath: suggestedPath(core, `opcb-watch-zones.${format}`),
        filters: [
          format === 'kml' ? { name: 'KML', extensions: ['kml'] } : { name: 'GeoJSON', extensions: ['geojson'] },
        ],
      });
      if ('cancelled' in choice) return { cancelled: true };
      const out = zonesToGeodata(format, zones, new Date(core.clock.now()).toISOString());
      await writeExportFile(choice.path, `${out.text}\n`);
      return { path: choice.path, zones: out.written, skipped: out.skipped };
    },
    'watchzones.import': async () => {
      const choice = await core.hostBridge.pickOpenFile({
        title: 'Import watch zones',
        filters: [{ name: 'Shapes (KML, GeoJSON)', extensions: ['kml', 'geojson', 'json'] }],
      });
      if ('cancelled' in choice) return { zones: [], issues: ['cancelled'] };
      let raw: string;
      try {
        const stat = await fs.stat(choice.path);
        if (stat.size > MAX_COLLECTION_IMPORT_BYTES)
          return { zones: [], issues: [`file is larger than ${MAX_COLLECTION_IMPORT_BYTES / 1_000_000} MB`] };
        raw = await fs.readFile(choice.path, 'utf8');
      } catch (err) {
        return { zones: [], issues: [`file is not readable: ${errorText(err)}`] };
      }
      const read = zonesFromGeodata(/\.kml$/i.test(choice.path) ? 'kml' : 'geojson', raw);
      if ('malformed' in read) return { zones: [], issues: [read.malformed] };
      return read.zones.length ? read : { zones: [], issues: ['no shapes in the file', ...read.issues] };
    },
    'watchzones.delete': async ({ id }) => {
      requireId(id, 'id');
      const zones = await core.watchZoneStore.remove(id);
      core.watchZones.setZones(zones);
      return zones;
    },

    // ---- feed ------------------------------------------------------------------
    'feed.recent': async ({ limit, minimumSeverity } = {}) =>
      core.feedItems(clampLimit(limit, 50, 500), minimumSeverity),

    // ---- offline ---------------------------------------------------------------
    // ---- the Command Center (2026-10-30) ----------------------------------------
    // The runtime has no start screen: here the mode is whatever the settings say. The desktop
    // app overrides both (main.ts) so nothing leaves the computer until the operator chooses.
    'mode.state': async () => modeState(core, true),
    'mode.choose': async ({ mode }) => {
      if (mode !== 'online' && mode !== 'offline') throw new InvalidRequestError('mode must be online or offline');
      await chooseMode(core, mode);
      return modeState(core, true);
    },
    'services.status': async (_req, ctx) => core.localServices.statusAll(ctx.signal),
    // Opening a page in the browser is the desktop's; a runtime alone has no browser.
    'services.open': async ({ id, path: page }) => {
      requireServiceId(id);
      if (page !== undefined && !libraryPath(page)) throw new InvalidRequestError('not a library page');
      return { opened: false };
    },
    'library.search': async ({ book, pattern }, ctx) => {
      if (typeof book !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/.test(book))
        throw new InvalidRequestError('book must be a book name from the library');
      if (typeof pattern !== 'string' || !pattern.trim() || pattern.length > 200)
        throw new InvalidRequestError('pattern must be 1–200 characters');
      return core.localServices.librarySearch(book, pattern.trim(), ctx.signal);
    },
    'mesh.sendTest': async (req, ctx) => {
      if (typeof req?.to !== 'string' || !/^![0-9a-f]{8}$/.test(req.to))
        throw new InvalidRequestError('to must be a node id such as !a1b2c3d4');
      if (typeof req.text !== 'string' || !req.text.trim() || req.text.length > 200)
        throw new InvalidRequestError('text must be 1–200 characters');
      const answer = await core.providerHost.sendTestMessage(
        'meshtastic-local',
        { to: req.to, text: req.text },
        { signal: ctx.signal },
      );
      if (!answer)
        return {
          outcome: 'not-connected',
          evidence: { connected: false, accepted: false, relayed: false, acknowledged: false },
          message: 'the Meshtastic source is not running',
          at: new Date(core.clock.now()).toISOString(),
        };
      core.log.info('mesh test message', { outcome: answer.outcome });
      return answer;
    },
    'ai.test': async (req, ctx) => {
      if (typeof req?.model !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,199}$/.test(req.model))
        throw new InvalidRequestError('model must be an installed model name');
      if (typeof req.prompt !== 'string' || !req.prompt.trim() || req.prompt.length > 2000)
        throw new InvalidRequestError('prompt must be 1–2000 characters');
      const answer = await core.localServices.aiTest({ model: req.model, prompt: req.prompt }, ctx.signal);
      core.log.info('local AI test', { model: req.model, ok: answer.ok, elapsedMs: answer.elapsedMs });
      return answer;
    },
    'guides.list': async () => core.listFor(core.guides, 'Walkthrough progress'),
    'guides.save': async (progress) => {
      const p = readGuideProgress(progress);
      if (!p) throw new InvalidRequestError('not a guide progress record');
      return core.guides.save(p);
    },
    'guides.reset': async ({ id }) => {
      requireId(id, 'id');
      return core.guides.remove(id);
    },
    'prep.list': async () => core.listFor(core.preparedness, 'The preparedness inventory'),
    'prep.save': async (record) => {
      const r = readPrepRecord(record);
      if (!r) throw new InvalidRequestError('not a preparedness record');
      return core.preparedness.save(r, (items) => {
        if (items.length >= 2000 && !items.some((i) => i.id === r.id))
          throw new InvalidRequestError('the inventory holds at most 2,000 records');
      });
    },
    'prep.delete': async ({ id }) => {
      requireId(id, 'id');
      return core.preparedness.remove(id);
    },
    'prep.export': async ({ format }) => {
      if (format !== 'csv' && format !== 'json') throw new InvalidRequestError('format must be csv or json');
      const records = await core.preparedness.list();
      const choice = await core.hostBridge.pickSaveFile({
        title: format === 'csv' ? 'Save the preparedness checklist' : 'Back up the preparedness inventory',
        defaultPath: suggestedPath(core, format === 'csv' ? 'preparedness-checklist.csv' : 'preparedness.json'),
        filters: [format === 'csv' ? { name: 'CSV', extensions: ['csv'] } : { name: 'JSON', extensions: ['json'] }],
      });
      if ('cancelled' in choice) return { cancelled: true };
      const body =
        format === 'csv'
          ? prepCsv(records)
          : `${JSON.stringify({ version: 1, kind: 'opcb-preparedness', records }, null, 2)}\n`;
      await writeExportFile(choice.path, body);
      core.log.info('preparedness exported', { format, records: records.length });
      return { path: choice.path, records: records.length };
    },

    'maps.download.plan': async (req) => {
      const r = readMapDownloadRequest(req);
      if (typeof r === 'string') throw new InvalidRequestError(r);
      if (r.vaultId && !core.vaultTarget(r.vaultId)) throw new InvalidRequestError('no such data vault');
      // Demo mode contacts nothing (the welcome screen and banner say so).
      if (core.demoMode()) return { phase: 'failed', request: r, message: 'the demo build downloads no maps' };
      return core.mapDownloads.startPlan(r);
    },
    'maps.download.start': async () => core.mapDownloads.start(),
    'maps.download.status': async () => core.mapDownloads.current(),
    'maps.download.cancel': async () => core.mapDownloads.cancel(),

    // Moving the data folder is the desktop's (main.ts overrides these); a runtime alone reports.
    'data.location': async () => ({ root: core.dirs.root, kind: 'usual' as const, usualRoot: core.dirs.root }),
    'data.moveTo': async () => ({ ok: false, message: 'only the desktop app can move its data', restartNeeded: false }),
    'data.useUsual': async () => ({
      ok: false,
      message: 'only the desktop app can move its data',
      restartNeeded: false,
    }),
    'data.restart': async () => ({ restarting: false }),

    // ---- the built-in library (2026-10-30) ----------------------------------------------------
    'library.shelf': async () => {
      const [books, references] = await Promise.all([core.zimLibrary.books(), core.libraryDownloads.references()]);
      const free = await fs
        .statfs(core.zimLibrary.dir)
        .then((st) => Number(st.bavail) * Number(st.bsize))
        .catch(() => undefined);
      const others = core.zimLibrary.otherFolders;
      return {
        folder: core.zimLibrary.dir,
        books,
        references,
        ...(free !== undefined ? { freeBytes: free } : {}),
        ...(others.length ? { otherFolders: [...others] } : {}),
      };
    },
    'library.find': async (req) => {
      if (typeof req?.query !== 'string' || !req.query.trim() || req.query.length > 200)
        throw new InvalidRequestError('query must be 1–200 characters');
      if (req.bookId !== undefined && (typeof req.bookId !== 'string' || !/^[0-9a-z-]{1,64}$/.test(req.bookId)))
        throw new InvalidRequestError('bookId must be a book from the library');
      if (req.limit !== undefined && (!Number.isInteger(req.limit) || req.limit < 1 || req.limit > 50))
        throw new InvalidRequestError('limit is 1 to 50');
      return core.zimLibrary.find({
        query: req.query,
        ...(req.bookId ? { bookId: req.bookId } : {}),
        ...(req.limit ? { limit: req.limit } : {}),
        ...(req.withText ? { withText: true } : {}),
      });
    },
    // ADR-015: an answer from the local model, given only pages found in the library.
    'library.ask': async (req, ctx) => {
      const r = readLibraryAskRequest(req);
      if (!r) throw new InvalidRequestError('question must be 1–500 characters and model an installed model name');
      // Demo mode contacts nothing (the welcome screen and banner say so).
      if (core.demoMode())
        return {
          ok: false,
          model: r.model,
          question: r.question,
          message: 'the demo build asks no model',
          sources: [],
          searched: 0,
          elapsedMs: 0,
          grounded: false,
          at: new Date(core.clock.now()).toISOString(),
        };
      const answer = await askLibrary(
        {
          passages: (q, max, chars, signal) =>
            core.zimLibrary.passages(q, { max, chars, ...(signal ? { signal } : {}) }),
          searchReferences: (q, signal) => core.libraryDownloads.searchReferences(q, signal),
          referencePage: (id, page) => core.libraryDownloads.referencePage(id, page),
          generate: (model, prompt, signal) => core.localServices.generate(model, prompt, signal),
          now: () => core.clock.now(),
        },
        r,
        ctx.signal,
      );
      core.log.info('library question', {
        model: r.model,
        ok: answer.ok,
        sources: answer.sources.length,
        elapsedMs: answer.elapsedMs,
      });
      return answer;
    },
    // Opening a window or a PDF viewer is the desktop's (main.ts); a runtime alone opens nothing.
    'library.open': async (req) => {
      readLibraryOpen(req);
      return { opened: false, message: 'only the desktop app opens the reader' };
    },
    'library.catalog': async (req, ctx) => {
      if (req?.query !== undefined && (typeof req.query !== 'string' || req.query.length > 200))
        throw new InvalidRequestError('query is at most 200 characters');
      if (
        req?.language !== undefined &&
        (typeof req.language !== 'string' || !/^[a-z]{2,3}(,[a-z]{2,3})*$/.test(req.language))
      )
        throw new InvalidRequestError('language is an ISO 639-3 code such as eng');
      if (
        req?.name !== undefined &&
        (typeof req.name !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/.test(req.name))
      )
        throw new InvalidRequestError('name is a catalogue book name such as wikipedia_en_all');
      if (core.demoMode()) return { ok: false, entries: [], message: 'the demo build contacts no catalogue' };
      return core.libraryDownloads.catalog(
        {
          ...(req?.query ? { query: req.query } : {}),
          ...(req?.name ? { name: req.name } : {}),
          ...(req?.language ? { language: req.language } : {}),
          ...(req?.count ? { count: req.count } : {}),
        },
        ctx.signal,
      );
    },
    'library.download.start': async (req) => {
      if (core.demoMode()) return { phase: 'failed', message: 'the demo build downloads nothing' };
      const r = readLibraryDownloadRequest(req);
      if (!r)
        throw new InvalidRequestError(
          'kind must be zim (with a catalogue entry), references, or collection (1 to 30 catalogue entries)',
        );
      return core.libraryDownloads.start(r);
    },
    'library.download.status': async () => core.libraryDownloads.current(),
    'library.download.cancel': async () => core.libraryDownloads.cancel(),
    // ---- the private folder (2026-11-22) ------------------------------------------------------
    // The passphrase is passed to the store and nowhere else: not logged, not in an error.
    'private.status': async () => core.privateStore.status(),
    'private.setup': async (req) => {
      const r = readPassphraseRequest(req);
      if (!r) throw new InvalidRequestError('a passphrase is needed');
      if (core.demoMode()) throw new UnavailableError('the demo build keeps no private folder');
      return core.privateStore.setup(r.passphrase);
    },
    'private.unlock': async (req) => {
      const r = readPassphraseRequest(req);
      if (!r) throw new InvalidRequestError('a passphrase is needed');
      return core.privateStore.unlock(r.passphrase);
    },
    'private.lock': async () => {
      core.privateStore.close();
      return core.privateStore.status();
    },
    'private.changePassphrase': async (req) => {
      const r = readPassphraseChange(req);
      if (!r) throw new InvalidRequestError('the current and the new passphrase are needed');
      return core.privateStore.changePassphrase(r.current, r.next);
    },
    'private.add': async () => {
      core.privateStore.list(); // closed → refused before a dialog opens
      const choice = await core.hostBridge.pickOpenFile({ title: 'Put a file in the private folder' });
      if ('cancelled' in choice) return { status: await core.privateStore.status(), cancelled: true };
      let data: Buffer;
      try {
        const st = await fs.stat(choice.path);
        if (!st.isFile()) throw new InvalidRequestError('that is not a file');
        if (st.size > MAX_PRIVATE_FILE_BYTES)
          throw new InvalidRequestError(
            `a file in the private folder can be at most ${MAX_PRIVATE_FILE_BYTES / 1024 ** 2} MB`,
          );
        data = await fs.readFile(choice.path);
      } catch (err) {
        if (err instanceof InvalidRequestError) throw err;
        throw new UnavailableError(`the file could not be read (${(err as NodeJS.ErrnoException).code ?? 'error'})`);
      }
      const added = await core.privateStore.add(path.basename(choice.path), data);
      data.fill(0);
      core.log.info('private folder: a file was added', { bytes: added.sizeBytes });
      return { status: await core.privateStore.status(), added };
    },
    'private.export': async (req) => {
      const r = readPrivateId(req);
      if (!r) throw new InvalidRequestError('id names a file in the private folder');
      const { entry, data } = await core.privateStore.read(r.id);
      const choice = await core.hostBridge.pickSaveFile({
        title: 'Save a copy outside the private folder (not encrypted)',
        defaultPath: suggestedPath(core, entry.name),
      });
      if ('cancelled' in choice) {
        data.fill(0);
        return { cancelled: true };
      }
      try {
        await fs.writeFile(choice.path, data);
      } catch (err) {
        throw new UnavailableError(`the copy could not be written (${(err as NodeJS.ErrnoException).code ?? 'error'})`);
      } finally {
        data.fill(0);
      }
      core.log.info('private folder: a copy was saved outside it', { bytes: entry.sizeBytes });
      return { path: choice.path };
    },
    'private.remove': async (req) => {
      const r = readPrivateId(req);
      if (!r) throw new InvalidRequestError('id names a file in the private folder');
      await core.privateStore.remove(r.id);
      return core.privateStore.status();
    },
    'library.references.search': async (req, ctx) => {
      const r = readReferenceSearchRequest(req);
      if (!r) throw new InvalidRequestError('query must be 1–200 characters');
      return core.libraryDownloads.searchReferences(r.query, ctx.signal);
    },
    // ---- the library on the local network (2026-11-22): off unless the operator asks ------------
    'library.share.status': async () => core.libraryShare.status(),
    'library.share.start': async (req) => {
      const r = readShareStartRequest(req);
      if (!r) throw new InvalidRequestError('minutes must be 30, 120, 480 or 720');
      if (core.demoMode()) throw new UnavailableError('the demo build shares nothing');
      try {
        return await core.libraryShare.start(r.minutes);
      } catch (err) {
        throw new UnavailableError(
          `the library could not be shared (${(err as NodeJS.ErrnoException).code ?? (err instanceof Error ? err.message : 'error')})`,
        );
      }
    },
    'library.share.stop': async () => core.libraryShare.stop(),
    'library.collection.lookup': async (req, ctx) => {
      const r = readCollectionLookupRequest(req);
      if (!r) throw new InvalidRequestError('language is an ISO 639-3 code such as eng');
      if (core.demoMode()) return { ok: false, items: [], notes: [], message: 'the demo build contacts no catalogue' };
      return core.libraryDownloads.lookupCollection(r.language, ctx.signal);
    },

    'offline.status': async () => core.offlineStatus(),
    'field.status': async () => core.fieldStatus(),
    'offline.installPack': async () => {
      const choice = await core.hostBridge.pickOpenFile({
        title: 'Install world pack',
        filters: [{ name: 'OP-CB pack', extensions: ['worldpack'] }],
      });
      if ('cancelled' in choice) return { installed: null, issues: ['cancelled'] };
      let result;
      try {
        result = await core.packs.install(choice.path);
      } catch (err) {
        return { installed: null, issues: [errorText(err)] };
      }
      core.emitter.emit('offline.changed', core.offlineStatus());
      return { installed: result.installed, issues: result.issues };
    },
    'offline.installPackTo': async ({ vaultId }) => {
      requireId(vaultId, 'vaultId');
      if (!(core.settings.get().storage?.vaults ?? []).some((v) => v.id === vaultId))
        throw new InvalidRequestError('no such data vault');
      const choice = await core.hostBridge.pickOpenFile({
        title: 'Install world pack onto the vault',
        filters: [{ name: 'OP-CB pack', extensions: ['worldpack'] }],
      });
      if ('cancelled' in choice) return { installed: null, issues: ['cancelled'] };
      let result;
      try {
        result = await core.installPackToVault(choice.path, vaultId);
      } catch (err) {
        return { installed: null, issues: [errorText(err)] };
      }
      core.emitter.emit('offline.changed', core.offlineStatus());
      return { installed: result.installed, issues: result.issues };
    },
    'offline.addVault': async () => {
      if (!core.hostBridge.pickFolder)
        return { status: core.offlineStatus(), added: null, issues: ['this window cannot choose folders'] };
      const choice = await core.hostBridge.pickFolder({
        title: 'Choose a folder for OP-CB data (an external drive)',
      });
      if ('cancelled' in choice) return { status: core.offlineStatus(), added: null, issues: ['cancelled'] };
      const label = choice.path.split(/[\\/]/).filter(Boolean).pop() ?? 'Vault';
      const r = await core.addVault(choice.path, label);
      if (!r.ok) return { status: core.offlineStatus(), added: null, issues: [r.reason] };
      const added = (core.settings.get().storage?.vaults ?? []).at(-1)?.label ?? label;
      return {
        status: core.offlineStatus(),
        added,
        issues: r.adopted ? [`"${added}" was already an OP-CB vault; its packs are read from it again`] : [],
      };
    },
    'offline.removeVault': async ({ id }) => {
      requireId(id, 'id');
      await core.removeVault(id);
      return core.offlineStatus();
    },
    'offline.removePack': async ({ id }) => {
      requireId(id, 'id');
      try {
        await core.packs.remove(id);
      } catch (err) {
        if (err instanceof VaultPackError) throw new InvalidRequestError(err.message);
        throw new UnavailableError(errorText(err));
      }
      const status = core.offlineStatus();
      core.emitter.emit('offline.changed', status);
      return status;
    },
    'offline.setPackEnabled': async ({ id, enabled }) => {
      requireId(id, 'id');
      try {
        await core.packs.setEnabled(id, enabled === true);
      } catch (err) {
        throw new UnavailableError(errorText(err));
      }
      const status = core.offlineStatus();
      core.emitter.emit('offline.changed', status);
      return status;
    },
    'offline.trustPublisher': async ({ packId, name }) => {
      requireId(packId, 'packId');
      try {
        await core.packs.trustPackPublisher(packId, typeof name === 'string' ? name : '');
      } catch (err) {
        throw new InvalidRequestError(errorText(err));
      }
      const status = core.offlineStatus();
      core.emitter.emit('offline.changed', status);
      return status;
    },
    'offline.importPublisher': async () => {
      const choice = await core.hostBridge.pickOpenFile({
        title: 'Add a pack publisher',
        filters: [{ name: 'OP-CB publisher key', extensions: ['worldpack-pub'] }],
      });
      if ('cancelled' in choice) return { status: core.offlineStatus(), added: null, issues: ['cancelled'] };
      let text: string;
      try {
        const st = await fs.stat(choice.path);
        if (st.size > 16 * 1024)
          return { status: core.offlineStatus(), added: null, issues: ['not a publisher key file'] };
        text = await fs.readFile(choice.path, 'utf8');
      } catch (err) {
        return { status: core.offlineStatus(), added: null, issues: [errorText(err)] };
      }
      const key = parsePublisherKeyFile(text);
      if (!key.ok) return { status: core.offlineStatus(), added: null, issues: [key.reason] };
      let publisher;
      try {
        publisher = await core.packs.addPublisher(key.name, key.publicKey);
      } catch (err) {
        // The registry's reason (at most 64 publishers): a plain error reached the window as
        // "internal error".
        return { status: core.offlineStatus(), added: null, issues: [errorText(err)] };
      }
      const status = core.offlineStatus();
      core.emitter.emit('offline.changed', status);
      return { status, added: publisher.name, issues: [] };
    },
    'offline.removePublisher': async ({ keyId }) => {
      try {
        await core.packs.removePublisher(keyId);
      } catch (err) {
        throw new UnavailableError(errorText(err));
      }
      const status = core.offlineStatus();
      core.emitter.emit('offline.changed', status);
      return status;
    },
    'offline.setRequireTrusted': async ({ required }) => {
      try {
        await core.packs.setRequireTrusted(required === true);
      } catch (err) {
        throw new UnavailableError(errorText(err));
      }
      const status = core.offlineStatus();
      core.emitter.emit('offline.changed', status);
      return status;
    },

    // ---- export ----------------------------------------------------------------
    'export.objects': async (request) => exportObjects(core, request),
    'export.track': async (request) => exportTrack(core, request),
    'export.line': async (request) => {
      const format = request?.format;
      if (format !== 'gpx' && format !== 'kml' && format !== 'geojson')
        throw new InvalidRequestError('format must be gpx, kml or geojson');
      const points = Array.isArray(request.points) ? request.points : [];
      if (points.length < 2 || points.length > MAX_LINE_EXPORT_POINTS)
        throw new InvalidRequestError(`a line has 2 to ${MAX_LINE_EXPORT_POINTS} points`);
      for (const p of points)
        if (
          typeof p?.latitude !== 'number' ||
          typeof p.longitude !== 'number' ||
          !(Math.abs(p.latitude) <= 90) ||
          !(Math.abs(p.longitude) <= 180)
        )
          throw new InvalidRequestError('every point needs a latitude and a longitude on the globe');
      const closed = request.closed === true && points.length >= 3;
      const name =
        (typeof request.name === 'string' && request.name.trim().slice(0, 200)) ||
        (closed ? 'Measured area' : 'Measured line');
      const choice = await core.hostBridge.pickSaveFile({
        title: closed ? 'Export the measured shape' : 'Export the measured line',
        defaultPath: suggestedPath(core, `${slug(name)}.${format}`),
        filters: [
          format === 'gpx'
            ? { name: 'GPX route', extensions: ['gpx'] }
            : format === 'kml'
              ? { name: 'KML', extensions: ['kml'] }
              : { name: 'GeoJSON', extensions: ['geojson'] },
        ],
      });
      if ('cancelled' in choice) return { cancelled: true };
      const body = lineGeodata(
        format,
        name,
        points.map((p) => ({ latitude: p.latitude, longitude: p.longitude })),
        closed,
        new Date(core.clock.now()).toISOString(),
      );
      await writeExportFile(choice.path, `${body}\n`);
      return { path: choice.path, points: points.length };
    },
    'export.readings': async (request) => exportReadings(core, request),

    // ---- cameras ----------------------------------------------------------------
    'camera.register': async (source) => {
      if (typeof source?.url !== 'string' || typeof source.name !== 'string')
        throw new InvalidRequestError('camera needs a name and a url');
      // RTSP is only reachable through the optional sidecar; start it before the hub
      // routes, so a configured binary that fails to start is reported as such rather
      // than the registration appearing to succeed against a dead gateway.
      if (/^rtsps?:/i.test(source.url)) await core.ensureGo2rtc();
      const registration = await core.cameras.register(source);
      await core.persistCameras();
      return registration;
    },
    'camera.snapshot': async ({ cameraId }) => {
      requireId(cameraId, 'cameraId');
      return core.cameras.snapshot(cameraId);
    },
    'camera.stream': async ({ cameraId }) => {
      requireId(cameraId, 'cameraId');
      await core.ensureCameraRelay();
      if (core.go2rtc.configured() && !core.go2rtc.isRunning()) await core.ensureGo2rtc();
      return core.cameras.stream(cameraId);
    },
    'camera.unregister': async ({ cameraId }) => {
      requireId(cameraId, 'cameraId');
      await core.cameras.unregister(cameraId);
      await core.persistCameras();
    },
    'camera.list': async () => {
      // The gateways hold the list; its file is read at start, and a notice says if it was not.
      await core.listFor(core.cameraStore, 'Your camera list');
      return (await core.cameras.list()).map((c) => ({
        cameraId: c.cameraId,
        name: c.name,
        objectId: c.objectId,
        gateway: c.gateway,
        health: {
          status: c.health.status,
          ...(c.health.lastSuccessAt ? { lastSuccessAt: c.health.lastSuccessAt } : {}),
          ...(c.health.lastErrorAt ? { lastErrorAt: c.health.lastErrorAt } : {}),
          ...(c.health.lastError
            ? { lastError: { code: c.health.lastError.code, message: c.health.lastError.message } }
            : {}),
        },
      }));
    },

    // ---- diagnostics -------------------------------------------------------------
    'diagnostics.get': async () => core.diagnostics.snapshot(),
    'diagnostics.renderer': async (report) => {
      core.rendererReport = { ...report };
    },
    'diagnostics.export': async (_request, ctx) => {
      const stamp = new Date(core.clock.now()).toISOString().replace(/[:.]/g, '-');
      const choice = await core.hostBridge.pickSaveFile({
        title: 'Export diagnostics bundle',
        defaultPath: suggestedPath(core, `opcb-diagnostics-${stamp}.json`),
        filters: [{ name: 'JSON', extensions: ['json'] }],
      });
      if ('cancelled' in choice) return { cancelled: true };
      const snapshot = (await handlers['diagnostics.get'](undefined, ctx)) as DiagnosticsSnapshot;
      try {
        await exportBundle(path.dirname(choice.path), {
          snapshot,
          logFile: core.dirs.logFile,
          fileName: path.basename(choice.path),
          extraRoots: [core.dirs.root],
        });
      } catch (err) {
        throw unwritable(err);
      }
      return { path: choice.path, redacted: true };
    },

    // A test notification (ADR-004 amendment 2026-10-12): the in-app toast through the same
    // event a watch zone's or a pass alert's takes, and the host's desktop notification, so the
    // operator sees both arrive before a real one is due.
    // Links to a view (ADR-004 amendment 2026-10-20): the one a window had not yet heard of,
    // and a view's own link put on the clipboard (the window itself may not write to it).
    'link.take': async () => core.takeLink(),
    'link.copy': async ({ link }) => {
      const url = formatViewLink(link);
      let copied = false;
      try {
        copied = core.hostBridge.copyText?.(url) ?? false;
      } catch {
        copied = false;
      }
      return { url, copied };
    },

    'notifications.test': async () => {
      const at = new Date(core.clock.now());
      const body = `Sent from Diagnostics at ${at.toISOString().slice(11, 19)} UTC. A watch zone's or a pass alert's notice arrives this way.`;
      core.emitter.emit('notification', {
        id: `notification:test:${at.getTime()}`,
        title: 'OP-CB test notification',
        body,
        severity: 'INFO',
      });
      let desktop = false;
      try {
        desktop =
          core.hostBridge.showNotification({ title: 'OP-CB test notification', body, severity: 'INFO' }) !== false;
      } catch {
        desktop = false;
      }
      return { inApp: true, desktop };
    },

    // ---- updater -------------------------------------------------------------------
    'updater.state': async () => core.updater.state(),
    'updater.check': async () => core.updater.check(),
    'updater.install': async () => core.updater.install(),

    // ---- tile cache --------------------------------------------------------------------
    // The disk tile cache lives in the desktop main process, which overrides these. Anywhere
    // else there is none, and saying so is the whole answer.
    'tiles.status': async () => NO_TILE_CACHE,
    'tiles.clear': async () => NO_TILE_CACHE,
    'tiles.prefetch': async () => undefined,
    // A picture of the window is the desktop shell's (main.ts); without one there is none to save.
    'view.capture': async () => ({ cancelled: true }),
  };
  return handlers;
}

// ---- helpers ----------------------------------------------------------------------

const NO_TILE_CACHE: TileCacheStatus = Object.freeze({
  available: false,
  bytes: 0,
  tiles: 0,
  maxBytes: 0,
  preload: { state: 'off', done: 0, total: 0 },
}) as TileCacheStatus;

function parseQuery(request: unknown): WorldQuery {
  const parsed = worldQuerySchema.parse(request ?? {});
  if (!parsed.ok) throw new InvalidRequestError(`invalid query: ${formatIssues(parsed.issues)}`);
  return parsed.value;
}

function stripTime(query: WorldQuery): WorldQuery {
  const out: WorldQuery = { ...query };
  delete out.time;
  return out;
}

function parsePageSize(request: unknown): number | undefined {
  const v = request && typeof request === 'object' ? (request as { pageSize?: unknown }).pageSize : undefined;
  if (v === undefined) return undefined;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 100 || v > 100_000)
    throw new InvalidRequestError('pageSize must be an integer from 100 to 100000');
  return v;
}

function parseSubscription(request: unknown): WorldSubscription {
  if (request === undefined || request === null) return {};
  if (typeof request !== 'object' || Array.isArray(request)) throw new InvalidRequestError('invalid subscription');
  const r = request as Record<string, unknown>;
  const out: WorldSubscription = {};
  if (Array.isArray(r['objectTypes']))
    out.objectTypes = r['objectTypes'].filter((v): v is string => typeof v === 'string').slice(0, 64);
  if (r['bounds'] !== undefined) {
    if (!isBounds(r['bounds'])) throw new InvalidRequestError('invalid subscription bounds');
    out.bounds = r['bounds'];
  }
  if (Array.isArray(r['pinnedIds']))
    out.pinnedIds = r['pinnedIds'].filter((v): v is string => typeof v === 'string').slice(0, 500);
  return out;
}

function isBounds(value: unknown): value is GeoBounds {
  if (typeof value !== 'object' || value === null) return false;
  const b = value as Record<string, unknown>;
  return ['west', 'south', 'east', 'north'].every((k) => typeof b[k] === 'number' && Number.isFinite(b[k] as number));
}

/** A map download request read strictly, or why not. */
/** A `library.open` request, checked; throws InvalidRequestError otherwise. */
export function readLibraryOpen(v: unknown): LibraryOpenRequest {
  const r = readLibraryOpenRequest(v);
  if (!r) throw new InvalidRequestError('not a library request: kind book (bookId, key?), reference (id) or folder');
  return r;
}

export function readMapDownloadRequest(v: unknown): MapDownloadRequest | string {
  if (typeof v !== 'object' || v === null) return 'not a map download request';
  const r = v as Record<string, unknown>;
  if (r['kind'] !== 'extract' && r['kind'] !== 'planet') return 'kind must be extract or planet';
  const zoom = (z: unknown) => typeof z === 'number' && Number.isInteger(z) && z >= 0 && z <= 15;
  if (!zoom(r['worldMaxZoom']) || !zoom(r['maxZoom'])) return 'zooms are whole numbers from 0 to 15';
  const out: MapDownloadRequest = {
    kind: r['kind'],
    worldMaxZoom: r['worldMaxZoom'] as number,
    maxZoom: r['maxZoom'] as number,
  };
  if (r['bounds'] !== undefined) {
    const b = r['bounds'] as Record<string, unknown>;
    const n = (k: string, lim: number) => typeof b?.[k] === 'number' && Math.abs(b[k] as number) <= lim;
    if (!n('west', 180) || !n('east', 180) || !n('south', 90) || !n('north', 90))
      return 'bounds are degrees on the Earth';
    out.bounds = {
      west: b['west'] as number,
      south: b['south'] as number,
      east: b['east'] as number,
      north: b['north'] as number,
    };
  }
  if (r['name'] !== undefined) {
    if (typeof r['name'] !== 'string' || r['name'].length > 60) return 'the name is at most 60 characters';
    out.name = r['name'];
  }
  if (r['vaultId'] !== undefined) {
    if (typeof r['vaultId'] !== 'string' || !/^[0-9a-f]{32}$/.test(r['vaultId'])) return 'not a vault id';
    out.vaultId = r['vaultId'];
  }
  return out;
}

function requireServiceId(id: unknown): asserts id is LocalServiceId {
  if (!LOCAL_SERVICE_IDS.includes(id as LocalServiceId)) throw new InvalidRequestError('unknown local service');
}

/**
 * The mode as settings hold it. `sessionChosen` is the desktop's: false until the operator has
 * chosen on the start screen this session.
 */
export function modeState(core: RuntimeCore, sessionChosen: boolean): ModeState {
  const network = core.settings.get().network;
  const current: OperatingMode = network?.workOffline ? 'offline' : 'online';
  return {
    chosen: sessionChosen ? current : null,
    remembered: network?.chosenAt ? current : null,
    osOnline: core.osOnline,
    localHosts: [...(network?.localHosts ?? [])],
    enforcement: 'app',
  };
}

/** Set the mode: Work offline follows it, and the choice is remembered. Approved hosts are kept. */
export async function chooseMode(core: RuntimeCore, mode: OperatingMode): Promise<void> {
  const network = core.settings.get().network;
  await core.settings.patch({
    network: {
      ...(network ?? {}),
      workOffline: mode === 'offline',
      chosenAt: new Date(core.clock.now()).toISOString(),
    },
  });
}

const PREP_CSV_COLUMNS = [
  'kind',
  'category',
  'name',
  'quantity',
  'unit',
  'expires',
  'checkedOn',
  'checkEveryDays',
  'phone',
  'notes',
] as const;

/** The inventory as a checklist to print: one row each, sorted by kind and category. */
export function prepCsv(records: PrepRecord[]): string {
  const cell = (v: unknown) => {
    const t = v === undefined ? '' : String(v);
    // A leading = + - @ would be read as a formula by a spreadsheet: quote it as text.
    const safe = /^[=+\-@\t\r]/.test(t) ? `'${t}` : t;
    return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const rows = [...records]
    .sort(
      (a, b) => a.kind.localeCompare(b.kind) || a.category.localeCompare(b.category) || a.name.localeCompare(b.name),
    )
    .map((r) => PREP_CSV_COLUMNS.map((k) => cell(r[k])).join(','));
  return `${['checked', ...PREP_CSV_COLUMNS].join(',')}\n${rows.map((r) => `,${r}`).join('\n')}\n`;
}

/**
 * Write an export where the operator chose. A file that cannot be written there (a folder's
 * name, a folder since removed, a file another program holds open, a full or read-only drive)
 * is said in words the window shows: a plain error reached it as "internal error".
 */
export async function writeExportFile(file: string, data: string | Uint8Array): Promise<void> {
  try {
    await fs.writeFile(file, data);
  } catch (err) {
    throw unwritable(err);
  }
}

/** Why a chosen file could not be written, as an error the window shows. */
export function unwritable(err: unknown): UnavailableError {
  const code = (err as NodeJS.ErrnoException).code;
  const why =
    code === 'EACCES' || code === 'EPERM'
      ? 'this account may not write there'
      : code === 'EBUSY'
        ? 'another program has the file open'
        : code === 'EISDIR'
          ? 'that is a folder'
          : code === 'ENOENT' || code === 'ENOTDIR'
            ? 'the folder is not there'
            : code === 'ENOSPC'
              ? 'the drive is full'
              : code === 'EROFS'
                ? 'the drive is read-only'
                : (code ?? 'unknown error');
  return new UnavailableError(`the file could not be written: ${why}`);
}

/**
 * Opens something with the system (a link in the browser, a folder in the file manager): a
 * failure is said as what could not be opened and why, not shown as an internal error. With
 * no program for the link, or a folder that cannot be made, the window showed only that.
 */
export async function openOrSay(what: string, open: () => Promise<unknown>): Promise<void> {
  try {
    await open();
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    const why =
      code === 'EACCES' || code === 'EPERM'
        ? 'this account may not use it'
        : code === 'ENOENT' || code === 'ENOTDIR'
          ? 'it is not there'
          : code === 'EROFS'
            ? 'the drive is read-only'
            : errorText(err) || 'unknown error';
    throw new UnavailableError(`${what} could not be opened: ${why}`);
  }
}

function requireId(value: unknown, field: string): asserts value is string {
  if (typeof value !== 'string' || !value.trim() || value.length > 512)
    throw new InvalidRequestError(`${field} must be a non-empty string`);
}

function requireRange(range: unknown): asserts range is TimeRange {
  const r = range as Partial<TimeRange> | undefined;
  const start = r?.start ? Date.parse(r.start) : NaN;
  const end = r?.end ? Date.parse(r.end) : NaN;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end)
    throw new InvalidRequestError('invalid time range');
}

function within(range: TimeRange, iso: string): boolean {
  const t = Date.parse(iso);
  return t >= Date.parse(range.start) && t <= Date.parse(range.end);
}

function clampLimit(limit: unknown, fallback: number, max: number): number {
  if (typeof limit !== 'number' || !Number.isFinite(limit)) return fallback;
  return Math.max(1, Math.min(max, Math.trunc(limit)));
}

function dedupeById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

/**
 * The composite gazetteer already merges worldpack places into the parser's results; this
 * adds direct pack hits for queries the grammar did not turn into a place intent, so an
 * offline session still finds everything in its installed packs.
 */
function mergePackResults(core: RuntimeCore, text: string, results: SearchResult[], limit: number): SearchResult[] {
  const index = core.packs.placeIndex();
  if (index.size === 0) return results.slice(0, limit);
  const byId = new Map(results.map((r) => [r.id, r] as const));
  for (const hit of index.search(text, { limit })) {
    const result = placeHitToSearchResult(hit);
    const existing = byId.get(result.id);
    if (!existing || existing.score < result.score) byId.set(result.id, result);
  }
  const out = [...byId.values()];
  out.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  // A pack's Honolulu and the built-in one are one place (different ids, same city).
  return collapseDuplicatePlaces(out).slice(0, limit);
}

/**
 * `app.openExternal` is an allowlist, not a pass-through: https only, no embedded
 * credentials, and the host must come from a registered provider's attribution / terms /
 * credential-help links (or the static project set). Anything else is DENIED.
 */
function externalUrl(url: unknown, allowed: ReadonlySet<string>): string {
  if (typeof url !== 'string' || url.length > 2048)
    throw new InvalidRequestError('url must be a string of at most 2048 characters');
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new InvalidRequestError('url is not valid');
  }
  if (parsed.protocol !== 'https:') throw new InvalidRequestError('only https links can be opened externally');
  if (parsed.username || parsed.password) throw new InvalidRequestError('url must not carry credentials');
  const host = parsed.hostname.toLowerCase();
  if (!allowed.has(host)) throw new DeniedError(`${host} is not an allowed external host`);
  return parsed.toString();
}

function slug(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60) || 'collection'
  );
}

function suggestedPath(core: RuntimeCore, fileName: string): string {
  const downloads = core.hostBridge.appPaths().downloads;
  return downloads ? path.join(downloads, fileName) : fileName;
}

// ---- export.objects ----------------------------------------------------------------

async function exportObjects(
  core: RuntimeCore,
  request: { query: WorldQuery; format: 'geojson' | 'json' | 'csv' | 'kml' },
): Promise<{ path: string; skippedProviders: string[] } | { cancelled: true }> {
  const format = request?.format;
  if (format !== 'geojson' && format !== 'json' && format !== 'csv' && format !== 'kml')
    throw new InvalidRequestError('format must be geojson, json, csv or kml');
  const query = parseQuery(request?.query);

  const result: WorldQueryResult<WorldObject> = core.isLive()
    ? query.time
      ? await executeQueryWithHistory(query, {
          state: core.state,
          history: core.historyReader,
          now: () => core.clock.now(),
        })
      : executeQuery(query, { state: core.state, now: () => core.clock.now() })
    : applyObjectQuery(await core.activeObjects(), stripTime(query), 'historical', core.clock.now());

  // Policy gate: an object is exportable only when every provider that supports it allows export.
  const skipped = new Set<string>();
  const allowed: WorldObject[] = [];
  for (const object of result.items.slice(0, MAX_EXPORT_ROWS)) {
    const providers = new Set(object.sourceRefs.map((r) => r.providerId));
    let ok = true;
    for (const providerId of providers) {
      const policy = core.policyFor(providerId);
      if (!policy || !mayExport(policy)) {
        skipped.add(providerId);
        ok = false;
      }
    }
    if (ok) allowed.push(object);
  }

  const choice = await core.hostBridge.pickSaveFile({
    title: 'Export objects',
    defaultPath: suggestedPath(
      core,
      `opcb-export-${new Date(core.clock.now()).toISOString().slice(0, 10)}.${format === 'geojson' ? 'geojson' : format}`,
    ),
    filters: [{ name: format.toUpperCase(), extensions: [format === 'geojson' ? 'geojson' : format] }],
  });
  if ('cancelled' in choice) return { cancelled: true };

  const attribution = [...new Set(allowed.map((o) => o.provenance.attribution).filter((a): a is string => Boolean(a)))];
  const body =
    format === 'csv'
      ? toCsv(allowed)
      : format === 'kml'
        ? objectsToKml(allowed, attribution, new Date(core.clock.now()).toISOString())
        : format === 'geojson'
          ? toGeoJson(allowed, attribution)
          : JSON.stringify(
              { exportedAt: new Date(core.clock.now()).toISOString(), attribution, objects: allowed },
              null,
              2,
            );
  await writeExportFile(choice.path, `${body}\n`);
  core.log.info('objects exported', { format, objects: allowed.length, skippedProviders: skipped.size });
  return { path: choice.path, skippedProviders: [...skipped].sort() };
}

/**
 * One object's recorded track to a file. History is the record: live points fill the tail,
 * nothing a source is asked about now (an aircraft's route) is included. Every provider of
 * the track, recorded or live, must allow export, or nothing is written.
 */
async function exportTrack(
  core: RuntimeCore,
  request: { objectId: string; time: TimeRange; format: 'geojson' | 'csv' | 'gpx' | 'kml' },
): Promise<{ path: string; points: number } | { cancelled: true } | { refused: string[] }> {
  const format = request?.format;
  if (format !== 'geojson' && format !== 'csv' && format !== 'gpx' && format !== 'kml')
    throw new InvalidRequestError('format must be geojson, csv, gpx or kml');
  requireId(request.objectId, 'objectId');
  requireRange(request.time);
  const { objectId, time } = request;
  const recorded = await core.history.track(objectId, time);
  const seen = new Set(recorded.map((p) => p.observedAt));
  const points = [
    ...recorded,
    ...core.state.track(objectId).filter((p) => !seen.has(p.observedAt) && within(time, p.observedAt)),
  ].sort((a, b) => Date.parse(a.observedAt) - Date.parse(b.observedAt));
  if (points.length === 0) throw new InvalidRequestError('no recorded track in that window');
  const refused = await exportRefusals(core, objectId, time);
  if (refused.length) return { refused };
  const live = core.state.get(objectId);
  const providers = new Set([
    ...(await core.history.trackProviders(objectId, time)),
    ...(live?.sourceRefs.map((r) => r.providerId) ?? []),
  ]);

  const name = live?.labels['callsign'] ?? live?.labels['name'] ?? objectId.split(':').pop() ?? 'track';
  const safe =
    String(name)
      .replace(/[^A-Za-z0-9._-]+/g, '-')
      .slice(0, 60) || 'track';
  const choice = await core.hostBridge.pickSaveFile({
    title: 'Export track',
    defaultPath: suggestedPath(core, `opcb-track-${safe}-${time.start.slice(0, 10)}.${format}`),
    filters: [{ name: { geojson: 'GeoJSON', csv: 'CSV', gpx: 'GPX track', kml: 'KML' }[format], extensions: [format] }],
  });
  if ('cancelled' in choice) return { cancelled: true };
  const attribution = [...providers]
    .map((id) => core.policyFor(id)?.attributionText)
    .filter((a): a is string => Boolean(a));
  const body =
    format === 'gpx' || format === 'kml'
      ? trackGeodata(format, String(name), points, {
          exportedAt: new Date(core.clock.now()).toISOString(),
          attribution,
        })
      : format === 'csv'
        ? [
            'observedAt,latitude,longitude,altitudeM',
            ...points.map((p) => [p.observedAt, p.latitude, p.longitude, p.altitudeM ?? ''].join(',')),
          ].join('\n')
        : JSON.stringify(
            {
              type: 'Feature',
              id: objectId,
              geometry: {
                type: 'LineString',
                coordinates: points.map((p) =>
                  p.altitudeM !== undefined ? [p.longitude, p.latitude, p.altitudeM] : [p.longitude, p.latitude],
                ),
              },
              properties: {
                id: objectId,
                start: points[0]!.observedAt,
                end: points[points.length - 1]!.observedAt,
                times: points.map((p) => p.observedAt),
                providers: [...providers].sort(),
                attribution,
                exportedAt: new Date(core.clock.now()).toISOString(),
              },
            },
            null,
            2,
          );
  await writeExportFile(choice.path, `${body}\n`);
  core.log.info('track exported', { format, points: points.length });
  return { path: choice.path, points: points.length };
}

/** The providers of an object's recorded rows and of its live self that refuse export. */
async function exportRefusals(core: RuntimeCore, objectId: string, time: TimeRange): Promise<string[]> {
  const live = core.state.get(objectId);
  const providers = new Set([
    ...(await core.history.trackProviders(objectId, time)),
    ...(live?.sourceRefs.map((r) => r.providerId) ?? []),
  ]);
  return [...providers]
    .filter((id) => {
      const policy = core.policyFor(id);
      return !policy || !mayExport(policy);
    })
    .sort();
}

/** One object's recorded readings to CSV: observedAt, then one column per key. */
async function exportReadings(
  core: RuntimeCore,
  request: { objectId: string; keys: string[]; time: TimeRange },
): Promise<{ path: string; rows: number } | { cancelled: true } | { refused: string[] }> {
  requireId(request?.objectId, 'objectId');
  requireRange(request.time);
  const { objectId, keys, time } = request;
  if (
    !Array.isArray(keys) ||
    keys.length === 0 ||
    keys.length > MAX_READING_KEYS ||
    !keys.every((k) => typeof k === 'string' && /^[A-Za-z_][A-Za-z0-9_.]{0,63}$/.test(k))
  )
    throw new InvalidRequestError(`keys must be 1–${MAX_READING_KEYS} reading names`);
  const { readings } = await core.history.readings(objectId, keys, time, 1_000_000);
  if (readings.length === 0) throw new InvalidRequestError('no recorded readings in that window');
  const refused = await exportRefusals(core, objectId, time);
  if (refused.length) return { refused };
  const choice = await core.hostBridge.pickSaveFile({
    title: 'Export readings',
    defaultPath: suggestedPath(
      core,
      `opcb-readings-${
        objectId
          .split(':')
          .pop()
          ?.replace(/[^A-Za-z0-9._-]+/g, '-') ?? 'object'
      }-${time.start.slice(0, 10)}.csv`,
    ),
    filters: [{ name: 'CSV', extensions: ['csv'] }],
  });
  if ('cancelled' in choice) return { cancelled: true };
  const body = [
    ['observedAt', ...keys].join(','),
    ...readings.map((r) => [r.observedAt, ...keys.map((k) => r.values[k] ?? '')].join(',')),
  ].join('\n');
  await writeExportFile(choice.path, `${body}\n`);
  core.log.info('readings exported', { rows: readings.length, keys: keys.length });
  return { path: choice.path, rows: readings.length };
}

function toGeoJson(objects: readonly WorldObject[], attribution: string[]): string {
  const features = objects.map((o) => ({
    type: 'Feature' as const,
    id: o.id,
    geometry:
      o.geometry ??
      (o.position ? { type: 'Point' as const, coordinates: [o.position.longitude, o.position.latitude] } : null),
    properties: {
      id: o.id,
      type: o.type,
      observedAt: o.observedAt,
      freshness: o.freshness,
      confidence: o.confidence,
      ...o.labels,
      ...o.properties,
      provider: o.provenance.providerId,
      source: o.provenance.sourceName,
      origin: o.provenance.origin,
      ...(o.provenance.attribution ? { attribution: o.provenance.attribution } : {}),
    },
  }));
  return JSON.stringify(
    { type: 'FeatureCollection', features, ...(attribution.length ? { attribution } : {}) },
    null,
    2,
  );
}

const CSV_COLUMNS = [
  'id',
  'type',
  'observedAt',
  'updatedAt',
  'freshness',
  'confidence',
  'latitude',
  'longitude',
  'altitudeM',
  'label',
  'provider',
  'source',
  'origin',
  'attribution',
] as const;

export function toCsv(objects: readonly WorldObject[]): string {
  const rows = [CSV_COLUMNS.join(',')];
  for (const o of objects) {
    rows.push(CSV_COLUMNS.map((column) => csvCell(csvValue(o, column))).join(','));
  }
  return rows.join('\n');
}

function csvValue(o: WorldObject, column: (typeof CSV_COLUMNS)[number]): string | number | undefined {
  switch (column) {
    case 'id':
      return o.id;
    case 'type':
      return o.type;
    case 'observedAt':
      return o.observedAt;
    case 'updatedAt':
      return o.updatedAt;
    case 'freshness':
      return o.freshness;
    case 'confidence':
      return o.confidence;
    case 'latitude':
      return o.position?.latitude;
    case 'longitude':
      return o.position?.longitude;
    case 'altitudeM':
      return o.position?.altitudeM;
    case 'label':
      return o.labels['name'] ?? o.labels['callsign'] ?? o.labels['title'] ?? o.labels['place'];
    case 'provider':
      return o.provenance.providerId;
    case 'source':
      return o.provenance.sourceName;
    case 'origin':
      return o.provenance.origin;
    case 'attribution':
      return o.provenance.attribution;
  }
}

/**
 * CSV cells are quoted and a text starting =/+/-/@ is prefixed so a spreadsheet never executes a
 * cell. A number is written as it is: it cannot be a formula, and prefixing it turned every
 * negative latitude, longitude and altitude (west, south, below the ellipsoid) into text.
 */
export function csvCell(value: string | number | undefined): string {
  if (value === undefined) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  const text = String(value);
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** The largest file read as a collection or as places (a GPX of 2,000 waypoints is well under 1 MB). */
const MAX_COLLECTION_IMPORT_BYTES = 20_000_000;

/**
 * Where an imported collection goes. A collection with its id that is not there is added as
 * it is. One that is there with the same name and items is left alone (importing the same file
 * twice changes nothing). One that is there and differs — edited since it was exported, or a
 * different collection that happens to share the id — is kept, and the import is added beside
 * it under a new id as "<name> (imported)": importing never overwrites what the operator has.
 */
export async function importedCollection(
  incoming: Collection,
  get: (id: string) => Promise<Collection | undefined>,
): Promise<{ collection: Collection; unchanged: boolean }> {
  const existing = await get(incoming.id);
  if (!existing) return { collection: incoming, unchanged: false };
  if (existing.name === incoming.name && JSON.stringify(existing.items) === JSON.stringify(incoming.items))
    return { collection: existing, unchanged: true };
  for (let n = 1; n < 1000; n++) {
    const id = `${incoming.id.slice(0, 100)}-imported${n === 1 ? '' : `-${n}`}`;
    const copy = await get(id);
    // The same file imported again is the copy made of it the first time, not one more.
    if (copy && JSON.stringify(copy.items) === JSON.stringify(incoming.items))
      return { collection: copy, unchanged: true };
    if (copy) continue;
    const name = `${incoming.name.slice(0, 180)} (imported${n === 1 ? '' : ` ${n}`})`;
    return { collection: { ...incoming, id, name }, unchanged: false };
  }
  // An answer the window can show, not an internal error.
  throw new InvalidRequestError('too many imported copies of this collection: remove some and import it again');
}
