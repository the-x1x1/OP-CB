import type {
  GeoBounds,
  GeoPosition,
  TimeRange,
  WorldEvent,
  WorldObject,
  WorldQuery,
  WorldQueryResult,
  SeverityClass,
} from '@opcb/world-model';
import {
  SEVERITY_ORDER,
  boundsContain,
  geodesicInverse,
  lookAngles,
  regionContains,
  sunPosition,
} from '@opcb/world-model';
import type {
  AppSettings,
  CameraListEntry,
  Collection,
  EventChannel,
  FeedItem,
  RequestChannel,
  NearbyPlaceResult,
  SkyOverheadAnswer,
  PlaceSearchAnswer,
  RequestOf,
  ResponseOf,
  SearchResult,
  TimelineState,
  UpdaterState,
  WatchZone,
  WorldClient,
  WorldEvents,
  WorldSubscription,
  DiagnosticsSnapshot,
  OfflineStatus,
} from '@opcb/ipc-contract';
import {
  DEFAULT_SERVICE_PORTS,
  EMERGENCY_REFERENCES,
  EVENT_TYPE_LABELS,
  IPC_CONTRACT_VERSION,
  LOCAL_SERVICE_IDS,
  formatViewLink,
  type GuideProgress,
  type ModeState,
  type PrepRecord,
} from '@opcb/ipc-contract';
import type { LensDefinition } from '@opcb/render-core';
import { BUILT_IN_LENSES, resolveMapProviders } from '@opcb/render-core';
import type { SourceHealthEntry } from '@opcb/source-health';
import type { ProviderStatus } from '@opcb/provider-sdk';
import {
  buildAircraft,
  buildCamera,
  buildEarthquakes,
  buildFireDetection,
  buildSatellite,
  buildVessels,
  buildWeatherAlert,
  buildWind,
  demoSnapshotSvg,
  DEMO_PROVIDERS,
} from './world.js';
import { buildDemoSources, connectionFrom } from './sources.js';
import { DEMO_PLACES } from './places.js';

/**
 * DemoClient — an in-process WorldClient built from fixtures. Used by the browser dev
 * build (`dev:browser`), screenshot/CI runs and the shell's static-markup tests.
 * Everything it serves is RECORDED DATA: app.info.demoMode is true, provenance.origin
 * is 'recorded', feed items carry `recorded: true`. No network, no filesystem.
 *
 * Time is injectable (`now`) and the movers are pure functions of elapsed time, so a
 * test can call `tick(ms)` and observe deterministic world.changed events.
 */
export interface DemoClientOptions {
  now?: (() => number) | undefined;
  /** Browser hook for app.openExternal (DemoClient itself never touches the DOM). */
  openExternal?: ((url: string) => boolean) | undefined;
  /** Browser hook for exports: returns a path/label when the download was handed to the user. */
  download?: ((name: string, mimeType: string, bytes: Uint8Array) => string | null) | undefined;
  /** Start the 1 s mover clock immediately (browser); tests call tick() themselves. */
  autoTick?: boolean | undefined;
}

type Listener<E extends EventChannel> = (payload: WorldEvents[E]) => void;

export class DemoClient implements WorldClient {
  readonly contractVersion = IPC_CONTRACT_VERSION;
  private readonly now: () => number;
  private readonly startMs: number;
  private readonly openExternalHook: ((url: string) => boolean) | undefined;
  private readonly downloadHook: DemoClientOptions['download'];
  private readonly listeners = new Map<EventChannel, Set<Listener<EventChannel>>>();
  private readonly staticObjects = new Map<string, WorldObject>();
  private readonly events = new Map<string, WorldEvent>();
  private movers = new Map<string, WorldObject>();
  private sources: SourceHealthEntry[];
  /** Cameras "registered" during a demo session; discarded when the session ends. */
  private userCameras: CameraListEntry[] = [];
  private settings: AppSettings;
  private timeline: TimelineState;
  private subscription: WorldSubscription = {};
  /** The rest of a paged snapshot (world.subscribe with pageSize). */
  private pages: { token: string; rest: WorldObject[]; size: number } | undefined;
  private pageSeq = 0;
  private collections: Collection[] = [];
  private watchzones: WatchZone[] = [];
  private customLenses: LensDefinition[] = [];
  /** The Command Center's records: kept in memory for the page's life, never written anywhere. */
  private guides: GuideProgress[] = [];
  private prep: PrepRecord[] = [];
  private modeChosen = false;
  private readonly credentials = new Set<string>();
  private readonly providerSettings = new Map<string, Record<string, import('@opcb/world-model').JsonValue>>();
  private feed: FeedItem[] = [];
  private updater: UpdaterState;
  private rendererReport: RequestOf<'diagnostics.renderer'> | undefined;
  private timer: ReturnType<typeof setInterval> | undefined;
  private lastTickMs: number;

  constructor(options: DemoClientOptions = {}) {
    this.now = options.now ?? Date.now;
    this.startMs = this.now();
    this.lastTickMs = this.startMs;
    this.openExternalHook = options.openExternal;
    this.downloadHook = options.download;
    const nowMs = this.startMs;
    const eq = buildEarthquakes(nowMs);
    for (const o of eq.objects) this.staticObjects.set(o.id, o);
    for (const e of eq.events) this.events.set(e.id, e);
    for (const o of [buildFireDetection(nowMs), buildWeatherAlert(nowMs), buildCamera(nowMs), ...buildWind(nowMs)])
      this.staticObjects.set(o.id, o);
    this.rebuildMovers(nowMs);
    this.sources = buildDemoSources(nowMs);
    this.settings = {
      renderMode: 'AUTO',
      firstRunCompleted: false,
      basemapId: 'natural-earth',
      terrainId: 'ellipsoid',
      activeLensId: 'overview',
      reducedMotion: false,
      textScale: 1,
      updater: { automatic: false, prerelease: false },
      cameras: { go2rtcPath: '' },
      demoMode: true,
      privacy: { telemetry: false },
      providers: Object.fromEntries(this.sources.map((s) => [s.providerId, { enabled: s.enabled }])),
      hiddenLayers: ['aircraft.military-only', 'camera.previews'],
      tileCache: { maxMB: 2048, preloadWorld: false },
      history: { maxMB: 10_240 },
      reference: { borders: true, labels: true },
      display: { graphics: 'auto', visualStyle: 'standard', hud: false, dayNight: false },
    };
    const iso = (ms: number) => new Date(ms).toISOString();
    this.timeline = {
      mode: 'LIVE',
      cursor: iso(nowMs),
      speed: 1,
      range: { start: iso(nowMs - 24 * 3600_000), end: iso(nowMs) },
      availability: this.availability(nowMs),
    };
    this.updater = {
      channel: 'stable',
      automatic: false,
      status: 'disabled',
      currentVersion: '0.1.0-demo',
      signed: false,
      message: 'Updates are disabled in demo mode (recorded data build).',
    };
    this.feed = this.buildFeed(nowMs);
    if (options.autoTick) this.start();
  }

  // ---- lifecycle ---------------------------------------------------------------------------

  start(intervalMs = 1000): void {
    if (this.timer) return;
    this.timer = setInterval(() => this.tick(this.now()), intervalMs);
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  /** Advance movers to `nowMs` and emit a world.changed delta for subscribed movers. */
  tick(nowMs: number): void {
    if (nowMs <= this.lastTickMs) return;
    this.lastTickMs = nowMs;
    this.rebuildMovers(nowMs);
    if (this.timeline.mode !== 'LIVE') return;
    const updated = [...this.movers.values()].filter((o) => this.matchesSubscription(o));
    this.emit('world.changed', {
      added: [],
      updated: updated.map((o) => o.id),
      removed: [],
      refreshed: [],
      at: new Date(nowMs).toISOString(),
      objectCount: this.allObjects().length,
      objects: updated,
      freshness: [],
    });
    if (Math.floor((nowMs - this.startMs) / 1000) % 30 === 0) this.emit('timeline.changed', this.timelineNow(nowMs));
  }

  // ---- WorldClient ---------------------------------------------------------------------------

  on<E extends EventChannel>(event: E, listener: (payload: WorldEvents[E]) => void): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(listener as Listener<EventChannel>);
    return () => {
      set?.delete(listener as Listener<EventChannel>);
    };
  }

  private modeState(): ModeState {
    const network = this.settings.network;
    const current = network?.workOffline ? 'offline' : 'online';
    return {
      chosen: this.modeChosen ? current : null,
      remembered: network?.chosenAt ? current : null,
      osOnline: typeof navigator === 'undefined' ? true : navigator.onLine,
      localHosts: [...(network?.localHosts ?? [])],
      enforcement: 'app',
    };
  }

  private emit<E extends EventChannel>(event: E, payload: WorldEvents[E]): void {
    for (const l of [...(this.listeners.get(event) ?? [])]) (l as Listener<E>)(payload);
  }

  async request<C extends RequestChannel>(channel: C, request: RequestOf<C>): Promise<ResponseOf<C>> {
    const r = this.handle(channel, request);
    return r as ResponseOf<C>;
  }

  private handle<C extends RequestChannel>(channel: C, request: RequestOf<C>): ResponseOf<RequestChannel> {
    const nowMs = this.now();
    const iso = new Date(nowMs).toISOString();
    switch (channel) {
      case 'app.info':
        return { version: '0.1.0-demo', channel: 'dev', commit: 'demo', demoMode: true, platform: 'browser' };
      case 'app.openExternal': {
        const { url } = request as RequestOf<'app.openExternal'>;
        return { opened: this.openExternalHook ? this.openExternalHook(url) : false };
      }
      case 'settings.get':
        return this.settings;
      case 'settings.set': {
        const partial = request as RequestOf<'settings.set'>;
        this.settings = { ...this.settings, ...partial, demoMode: true, privacy: { telemetry: false } };
        if (partial.providers)
          for (const [id, v] of Object.entries(partial.providers)) this.setEnabled(id, v.enabled, nowMs);
        this.emit('settings.changed', this.settings);
        return this.settings;
      }

      case 'map.providers.list': {
        // Demo mode has no credentials and no installed packs: the catalog resolves to the
        // zero-credential entries, exactly as a fresh install would.
        const resolved = resolveMapProviders({ credentials: [], offlineBasemapAvailable: false, online: true });
        return {
          basemaps: resolved.filter((e) => e.kind === 'basemap'),
          terrains: resolved.filter((e) => e.kind === 'terrain'),
          activeBasemapId: this.settings.basemapId,
          activeTerrainId: this.settings.terrainId,
        };
      }

      case 'world.query':
        return this.queryObjects(request as WorldQuery, nowMs);
      case 'world.get': {
        const { objectId } = request as RequestOf<'world.get'>;
        return this.findObject(objectId) ?? null;
      }
      case 'world.track': {
        const { objectId } = request as RequestOf<'world.track'>;
        return this.track(objectId, nowMs);
      }
      case 'world.details':
        // The demo world has no sources to ask; the panel shows what the object carries.
        return [];
      case 'world.flight': {
        // The recorded demo world has no route source and no reference tables: an aircraft's
        // flight is its callsign, and the route is unavailable.
        const { objectId } = request as RequestOf<'world.flight'>;
        const o = this.findObject(objectId);
        if (!o || o.type !== 'aircraft') return null;
        const callsign = typeof o.labels['callsign'] === 'string' ? o.labels['callsign'].replace(/\s+/g, '') : '';
        return { objectId, ...(callsign ? { callsign } : {}), routeStatus: 'unavailable' };
      }
      case 'world.events': {
        const q = request as WorldQuery;
        const items = [...this.events.values()]
          .filter((e) => !q.eventTypes || q.eventTypes.includes(e.type))
          .slice(0, q.limit ?? 500);
        return {
          items,
          total: items.length,
          truncated: false,
          basis: 'live',
          evaluatedAt: iso,
        } satisfies WorldQueryResult<WorldEvent>;
      }
      case 'world.event': {
        const { eventId } = request as RequestOf<'world.event'>;
        return this.events.get(eventId) ?? null;
      }
      case 'world.subscribe': {
        const { pageSize, ...subscription } = (request ?? {}) as RequestOf<'world.subscribe'>;
        this.subscription = subscription as WorldSubscription;
        const snapshot = this.visibleObjects(nowMs).filter((o) => this.matchesSubscription(o));
        this.pages = undefined;
        if (!pageSize || snapshot.length <= pageSize) return { snapshot, count: snapshot.length };
        const token = `demo${++this.pageSeq}`;
        this.pages = { token, rest: snapshot.slice(pageSize), size: pageSize };
        return {
          snapshot: snapshot.slice(0, pageSize),
          count: snapshot.length,
          more: { token, remaining: snapshot.length - pageSize },
        };
      }
      case 'world.subscribe.more': {
        const { token } = request as RequestOf<'world.subscribe.more'>;
        if (!this.pages || this.pages.token !== token)
          throw { code: 'NOT_FOUND', message: 'snapshot page not found (expired or replaced)', channel };
        const page = this.pages.rest.splice(0, this.pages.size);
        const done = this.pages.rest.length === 0;
        if (done) this.pages = undefined;
        return { snapshot: page, done };
      }
      case 'world.related': {
        const { objectId, eventId } = request as RequestOf<'world.related'>;
        if (eventId) {
          const ev = this.events.get(eventId);
          return {
            objects: ev ? ev.objectIds.map((id) => this.findObject(id)).filter((o): o is WorldObject => !!o) : [],
            events: [],
          };
        }
        return {
          objects: [],
          events: objectId ? [...this.events.values()].filter((e) => e.objectIds.includes(objectId)) : [],
        };
      }
      case 'world.whatChanged': {
        const { region, time } = request as RequestOf<'world.whatChanged'>;
        const within = (e: WorldEvent) =>
          e.geometry?.type === 'Point' &&
          regionContains(region, { latitude: e.geometry.coordinates[1], longitude: e.geometry.coordinates[0] }) &&
          e.startAt >= time.start &&
          e.startAt <= time.end;
        const newEvents = [...this.events.values()].filter(within);
        return {
          region,
          time,
          newEvents,
          endedEvents: [],
          statusChanges: [],
          countChanges: [{ objectType: 'earthquake', before: 0, after: newEvents.length }],
          newAlerts: newEvents.filter((e) => (e.severity ? SEVERITY_ORDER[e.severity] : 0) >= SEVERITY_ORDER.MODERATE),
        };
      }
      case 'world.viewport':
        return undefined;

      case 'sources.list':
        return this.sources;
      case 'overlays.list':
        return []; // demo sources publish no raster overlays
      case 'overlays.valueAt':
        return []; // and so have no values under them
      case 'geodata.read':
        return { shapes: [], issues: ['files are not read in the demo'] };
      case 'sources.manifest':
        return null; // demo has no provider manifests loaded; the panel falls back to health meta
      case 'sources.setEnabled': {
        const { providerId, enabled } = request as RequestOf<'sources.setEnabled'>;
        this.setEnabled(providerId, enabled, nowMs);
        return undefined;
      }
      case 'sources.refresh': {
        const { providerId } = request as RequestOf<'sources.refresh'>;
        this.refresh(providerId, nowMs);
        return undefined;
      }
      case 'sources.connection':
        return connectionFrom(this.sources, nowMs);
      case 'sources.settings.get': {
        const { providerId } = request as RequestOf<'sources.settings.get'>;
        return this.providerSettings.get(providerId) ?? {};
      }
      case 'sources.settings.set': {
        const { providerId, settings } = request as RequestOf<'sources.settings.set'>;
        this.providerSettings.set(providerId, settings);
        return undefined;
      }

      // Demo mode has no definition folder: listed empty, and nothing is fetched or written.
      case 'sources.definitions.list':
      case 'sources.definitions.reload':
        return { folder: null, files: [], added: [], removed: [], restarted: [] };
      case 'sources.definitions.setEnabled':
        return { folder: null, files: [] };
      case 'sources.definitions.openFolder':
        return { opened: false, folder: null };
      case 'sources.definitions.draft':
      case 'sources.definitions.save':
        throw { code: 'UNAVAILABLE', message: 'demo mode has no definition folder', channel };

      case 'credentials.has': {
        const { key } = request as RequestOf<'credentials.has'>;
        return { present: this.credentials.has(key) };
      }
      case 'credentials.set': {
        const { key } = request as RequestOf<'credentials.set'>;
        this.credentials.add(key);
        /* value intentionally discarded: the demo never stores secrets */ return undefined;
      }
      case 'credentials.delete': {
        const { key } = request as RequestOf<'credentials.delete'>;
        this.credentials.delete(key);
        return undefined;
      }

      case 'history.query':
        return this.queryObjects({ ...(request as WorldQuery) }, nowMs, true);
      case 'history.availability':
        return this.availability(nowMs);
      case 'history.readings':
        // The demo keeps no history, so no object has readings before now.
        return { readings: [], truncated: false };
      case 'history.usage':
        // The demo keeps no history on disk.
        return { bytes: 0, partitions: 0, byType: [], skippedUnchanged: 0 };
      case 'timeline.get':
        return this.timelineNow(nowMs);
      case 'timeline.set': {
        const patch = request as RequestOf<'timeline.set'>;
        const next: TimelineState = { ...this.timelineNow(nowMs), ...patch };
        if (Date.parse(next.cursor) > nowMs) next.cursor = iso;
        if (next.mode === 'LIVE') next.cursor = iso;
        this.timeline = next;
        this.emit('timeline.changed', this.timeline);
        return this.timeline;
      }

      case 'search.query':
        return this.search(request as RequestOf<'search.query'>);
      case 'search.places':
        // Recorded data only: the demo sends nothing anywhere, and says so.
        return {
          status: 'unavailable',
          results: [],
          attribution: '',
          message: 'The demo build searches its recorded data and the built-in gazetteer only.',
        } satisfies PlaceSearchAnswer;
      case 'imagery.streetLevel':
        return {
          status: 'unavailable',
          pictures: [],
          attribution: '',
          message: 'The demo build sends nothing anywhere: no street-level pictures.',
        };
      case 'search.nearest': {
        // The recorded place index stands in for the gazetteer: cities, nearest first.
        const { position, limit = 1, maxDistanceM = Infinity } = request as RequestOf<'search.nearest'>;
        return DEMO_PLACES.map((p) => ({ p, g: geodesicInverse(p.position, position) }))
          .filter(({ g }) => g.distanceM <= maxDistanceM)
          .sort((a, b) => a.g.distanceM - b.g.distanceM)
          .slice(0, limit)
          .map(({ p, g }) => ({
            id: `place:${p.id}`,
            name: p.name,
            kind: 'city',
            position: p.position,
            region: p.region,
            distanceM: Math.round(g.distanceM),
            bearingDeg: Math.round(g.initialBearingDeg * 10) / 10,
          })) satisfies NearbyPlaceResult[];
      }
      case 'sky.overhead': {
        // The recorded satellites where they were recorded: look angles, the Sun's height and
        // the categories as the runtime gives them; no shadow model (every one counts as lit).
        const {
          observer,
          minElevationDeg = 0,
          limit = 200,
          excludeCategories = [],
          visibleOnly = false,
        } = request as RequestOf<'sky.overhead'>;
        const sunElevationDeg = Math.round(sunPosition(nowMs, observer).altitudeDeg * 10) / 10;
        const above = this.visibleObjects(nowMs)
          .filter((o) => o.type === 'satellite' && o.position?.altitudeM !== undefined)
          .filter((o) => !excludeCategories.includes(String(o.properties['satelliteCategory'] ?? '')))
          .map((o) => ({ o, look: lookAngles(observer, o.position!) }))
          .filter(({ look }) => look.elevationDeg >= minElevationDeg)
          .sort((a, b) => b.look.elevationDeg - a.look.elevationDeg)
          .map(({ o, look }) => {
            const category = o.properties['satelliteCategory'];
            return {
              id: o.id,
              name: o.labels['name'] ?? o.id,
              ...(typeof category === 'string' ? { category } : {}),
              azimuthDeg: Math.round(look.azimuthDeg * 10) / 10,
              elevationDeg: Math.round(look.elevationDeg * 10) / 10,
              rangeM: Math.round(look.rangeM),
              altitudeM: Math.round(o.position!.altitudeM!),
              sunlit: true,
            };
          });
        const eye = (s: { elevationDeg: number }) => sunElevationDeg <= -6 && s.elevationDeg >= 10;
        const visible = above.filter(eye).length;
        return {
          at: new Date(nowMs).toISOString(),
          observer: { latitude: observer.latitude, longitude: observer.longitude },
          total: above.length,
          visible,
          stale: 0,
          sunElevationDeg,
          satellites: (visibleOnly ? above.filter(eye) : above).slice(0, limit),
        } satisfies SkyOverheadAnswer;
      }
      case 'lenses.list':
        return [...BUILT_IN_LENSES, ...this.customLenses];
      case 'lenses.save': {
        const lens = request as LensDefinition;
        this.customLenses = [...this.customLenses.filter((l) => l.id !== lens.id), { ...lens, builtIn: false }];
        const all = [...BUILT_IN_LENSES, ...this.customLenses];
        this.emit('lenses.changed', all);
        return all;
      }
      case 'lenses.delete': {
        const { id } = request as RequestOf<'lenses.delete'>;
        this.customLenses = this.customLenses.filter((l) => l.id !== id);
        const all = [...BUILT_IN_LENSES, ...this.customLenses];
        this.emit('lenses.changed', all);
        return all;
      }

      case 'collections.list':
        return this.collections;
      case 'collections.save': {
        const c = request as Collection;
        this.collections = [...this.collections.filter((x) => x.id !== c.id), c].sort((a, b) =>
          a.createdAt.localeCompare(b.createdAt),
        );
        return this.collections;
      }
      case 'collections.delete': {
        const { id } = request as RequestOf<'collections.delete'>;
        this.collections = this.collections.filter((c) => c.id !== id);
        return this.collections;
      }
      case 'collections.export': {
        const { id, format } = request as RequestOf<'collections.export'>;
        const c = this.collections.find((x) => x.id === id);
        // The browser demo writes the collection file only (GPX, KML and GeoJSON are the app's).
        if (!c || !this.downloadHook || (format && format !== 'json')) return { cancelled: true };
        const path = this.downloadHook(
          `${c.name.replace(/[^a-z0-9-]+/gi, '_')}.opcb-collection.json`,
          'application/json',
          new TextEncoder().encode(JSON.stringify({ format: 'opcb-collection/1', collection: c }, null, 2)),
        );
        return path ? { path } : { cancelled: true };
      }
      case 'collections.import':
        return { imported: null, issues: ['Import needs a file picker; not available in the browser demo'] };

      case 'watchzones.list':
        return this.watchzones;
      case 'watchzones.save': {
        const z = request as WatchZone;
        this.watchzones = [...this.watchzones.filter((x) => x.id !== z.id), z];
        return this.watchzones;
      }
      case 'watchzones.export':
        // Files are the app's; the browser demo writes none.
        return { cancelled: true };
      case 'watchzones.import':
        return { zones: [], issues: ['Importing zones needs a file picker; not available in the browser demo'] };
      case 'watchzones.delete': {
        const { id } = request as RequestOf<'watchzones.delete'>;
        this.watchzones = this.watchzones.filter((z) => z.id !== id);
        return this.watchzones;
      }

      case 'feed.recent': {
        const { limit, minimumSeverity } = request as RequestOf<'feed.recent'>;
        const min = minimumSeverity ? SEVERITY_ORDER[minimumSeverity] : 0;
        return this.feed.filter((f) => SEVERITY_ORDER[f.severity] >= min).slice(0, limit ?? 100);
      }

      case 'offline.status':
        return this.offlineStatus(nowMs);
      case 'offline.installPack':
        return {
          installed: null,
          issues: ['Worldpack installation needs a file picker; not available in the browser demo'],
        };
      case 'offline.removePack':
      case 'offline.setPackEnabled':
      case 'offline.trustPublisher':
      case 'offline.removePublisher':
      case 'offline.setRequireTrusted':
      case 'offline.removeVault':
        return this.offlineStatus(nowMs);
      case 'offline.addVault':
        return {
          status: this.offlineStatus(nowMs),
          added: null,
          issues: ['Adding a data vault needs a folder picker; not available in the browser demo'],
        };
      case 'offline.installPackTo':
        return { installed: null, issues: ['No data vaults in the browser demo'] };
      // The Command Center in the browser demo: the mode is remembered for the page only, local
      // services are never asked (a page cannot reach them), records live in memory.
      case 'mode.state':
        return this.modeState();
      case 'mode.choose': {
        const { mode } = request as RequestOf<'mode.choose'>;
        this.modeChosen = true;
        this.settings = {
          ...this.settings,
          network: {
            ...this.settings.network,
            workOffline: mode === 'offline',
            chosenAt: new Date(nowMs).toISOString(),
          },
        };
        this.emit('settings.changed', this.settings);
        return this.modeState();
      }
      case 'services.status':
        return LOCAL_SERVICE_IDS.map((id) => ({
          id,
          name: {
            ollama: 'Ollama (local AI models)',
            kiwix: 'Kiwix library server',
            kolibri: 'Kolibri learning platform',
          }[id],
          endpoint: `http://127.0.0.1:${DEFAULT_SERVICE_PORTS[id]}`,
          state: 'not-found' as const,
          detail: 'the browser demo asks no local service',
          checkedAt: new Date(nowMs).toISOString(),
        }));
      case 'services.open':
        return { opened: false };
      case 'library.search': {
        const r = request as RequestOf<'library.search'>;
        return { ok: false, book: r.book, pattern: r.pattern, hits: [], message: 'the browser demo has no library' };
      }
      case 'mesh.sendTest':
        return {
          outcome: 'not-connected',
          evidence: { connected: false, accepted: false, relayed: false, acknowledged: false },
          message: 'the browser demo has no radio',
          at: new Date(nowMs).toISOString(),
        };
      case 'ai.test':
        return {
          ok: false,
          model: (request as RequestOf<'ai.test'>).model,
          message: 'the browser demo asks no local AI',
          elapsedMs: 0,
          grounded: false,
          at: new Date(nowMs).toISOString(),
        };
      case 'guides.list':
        return structuredClone(this.guides);
      case 'guides.save': {
        const g = request as RequestOf<'guides.save'>;
        this.guides = [...this.guides.filter((x) => x.id !== g.id), structuredClone(g)];
        return structuredClone(this.guides);
      }
      case 'guides.reset':
        this.guides = this.guides.filter((x) => x.id !== (request as RequestOf<'guides.reset'>).id);
        return structuredClone(this.guides);
      case 'prep.list':
        return structuredClone(this.prep);
      case 'prep.save': {
        const r = request as RequestOf<'prep.save'>;
        this.prep = [...this.prep.filter((x) => x.id !== r.id), structuredClone(r)];
        return structuredClone(this.prep);
      }
      case 'prep.delete':
        this.prep = this.prep.filter((x) => x.id !== (request as RequestOf<'prep.delete'>).id);
        return structuredClone(this.prep);
      case 'prep.export':
        return { cancelled: true };
      // The browser demo downloads nothing: it says so.
      case 'maps.download.plan':
        return {
          phase: 'failed',
          request: request as RequestOf<'maps.download.plan'>,
          message: 'the browser demo downloads no maps',
        };
      case 'data.location':
        return { root: '(browser demo: nothing is kept)', kind: 'usual', usualRoot: '(browser demo)' };
      case 'data.moveTo':
      case 'data.useUsual':
        return { ok: false, message: 'the browser demo keeps no data', restartNeeded: false };
      case 'data.restart':
        return { restarting: false };
      case 'maps.download.start':
      case 'maps.download.status':
      case 'maps.download.cancel':
        return { phase: 'idle' };
      case 'library.shelf':
        return {
          folder: '(browser demo: nothing is kept)',
          books: [],
          references: EMERGENCY_REFERENCES.map((r) => ({ ...r, urls: [...r.urls] })),
        };
      case 'library.find':
        return { hits: [], searched: 0, notes: ['the browser demo has no library'] };
      case 'library.ask':
        return {
          ok: false,
          model: (request as RequestOf<'library.ask'>).model,
          question: (request as RequestOf<'library.ask'>).question,
          message: 'the browser demo has no library and asks no local AI',
          sources: [],
          searched: 0,
          elapsedMs: 0,
          grounded: false,
          at: new Date(nowMs).toISOString(),
        };
      case 'library.open':
        return { opened: false, message: 'the browser demo opens nothing' };
      case 'library.catalog':
        return { ok: false, entries: [], message: 'the browser demo contacts no catalogue' };
      case 'library.download.start':
        return { phase: 'failed', message: 'the browser demo downloads nothing' };
      case 'library.download.status':
      case 'library.download.cancel':
        return { phase: 'idle' };
      // The browser demo keeps no private folder: every answer says none is set up, nothing is
      // stored, and the dialogs are cancelled (the card says so when setup does not take).
      case 'private.status':
      case 'private.lock':
      case 'private.setup':
      case 'private.unlock':
      case 'private.changePassphrase':
      case 'private.remove':
        return { set: false, open: false };
      case 'private.add':
        return { status: { set: false, open: false }, cancelled: true };
      case 'private.export':
        return { cancelled: true };
      case 'library.share.status':
      case 'library.share.stop':
      case 'library.share.start':
        // The browser demo shares nothing; start answers as not sharing (the card says so).
        return { sharing: false };
      case 'library.references.search':
        return { hits: [], searched: 0, unreadable: [] };
      case 'library.collection.lookup':
        return { ok: false, items: [], notes: [], message: 'the browser demo contacts no catalogue' };
      case 'field.status':
        // A browser cannot read this computer's power or disks: said as unknown, never made up.
        return { power: { source: 'unknown' }, at: new Date(nowMs).toISOString() };
      case 'offline.importPublisher':
        return {
          status: this.offlineStatus(nowMs),
          added: null,
          issues: ['Adding a publisher key needs a file picker; not available in the browser demo'],
        };

      case 'export.readings':
      case 'export.track':
        // The browser demo records no history to export.
        return { cancelled: true };
      case 'export.line':
        // GPX, KML and GeoJSON files are the app's; the browser demo writes none.
        return { cancelled: true };

      case 'export.objects': {
        const { query, format } = request as RequestOf<'export.objects'>;
        const result = this.queryObjects(query, nowMs);
        // KML is the app's; the browser demo writes GeoJSON, JSON and CSV.
        if (!this.downloadHook || format === 'kml') return { cancelled: true };
        const body =
          format === 'csv'
            ? [
                'id,type,latitude,longitude,observedAt,freshness',
                ...result.items.map(
                  (o) =>
                    `${o.id},${o.type},${o.position?.latitude ?? ''},${o.position?.longitude ?? ''},${o.observedAt},${o.freshness}`,
                ),
              ].join('\n')
            : format === 'geojson'
              ? JSON.stringify({
                  type: 'FeatureCollection',
                  features: result.items
                    .filter((o) => o.position)
                    .map((o) => ({
                      type: 'Feature',
                      id: o.id,
                      geometry: { type: 'Point', coordinates: [o.position!.longitude, o.position!.latitude] },
                      properties: {
                        ...o.properties,
                        type: o.type,
                        observedAt: o.observedAt,
                        freshness: o.freshness,
                        attribution: o.provenance.attribution,
                      },
                    })),
                })
              : JSON.stringify({ recorded: true, exportedAt: iso, objects: result.items }, null, 2);
        const path = this.downloadHook(
          `opcb-export.${format}`,
          format === 'csv' ? 'text/csv' : 'application/json',
          new TextEncoder().encode(body),
        );
        return path ? { path, skippedProviders: [] } : { cancelled: true };
      }

      // Demo mode keeps a synthetic registry so add/remove behave coherently. It is a
      // recording, not a gateway: no URL is contacted and no credential is stored.
      // Demo mode runs the same four rules; launches and satellite decay have no
      // producer here either, and the demo says so rather than offering them.
      case 'events.types.list':
        return [
          { type: 'earthquake', label: EVENT_TYPE_LABELS['earthquake']!, available: true, objectTypes: ['earthquake'] },
          {
            type: 'wildfire-cluster',
            label: EVENT_TYPE_LABELS['wildfire-cluster']!,
            available: true,
            objectTypes: ['fire-detection'],
          },
          {
            type: 'weather-alert',
            label: EVENT_TYPE_LABELS['weather-alert']!,
            available: true,
            objectTypes: ['weather-alert'],
          },
          {
            type: 'launch',
            label: EVENT_TYPE_LABELS['launch']!,
            available: false,
            unavailableReason: 'No enabled source provides launch',
            objectTypes: ['launch'],
          },
          {
            type: 'satellite-decay',
            label: EVENT_TYPE_LABELS['satellite-decay']!,
            available: false,
            unavailableReason: 'No rule in this build produces this event',
            objectTypes: [],
          },
          { type: 'watch-zone-entry', label: EVENT_TYPE_LABELS['watch-zone-entry']!, available: true, objectTypes: [] },
          {
            type: 'source-status-change',
            label: EVENT_TYPE_LABELS['source-status-change']!,
            available: true,
            objectTypes: [],
          },
        ];

      case 'camera.register': {
        const source = request as RequestOf<'camera.register'>;
        const cameraId = demoCameraId(source.url);
        const rtsp = /^rtsps?:/i.test(source.url);
        const entry = {
          cameraId,
          name: source.name.trim().slice(0, 120),
          objectId: `camera:cameras-local:${cameraId}`,
          gateway: rtsp ? 'go2rtc' : 'direct',
        };
        this.userCameras = [...this.userCameras.filter((c) => c.cameraId !== cameraId), entry];
        return { cameraId, objectId: entry.objectId, gateway: entry.gateway as 'direct' | 'go2rtc' };
      }
      case 'camera.snapshot': {
        const capturedAt = iso;
        return {
          cameraId: (request as RequestOf<'camera.snapshot'>).cameraId,
          capturedAt,
          mimeType: 'image/svg+xml',
          bytes: new TextEncoder().encode(demoSnapshotSvg(capturedAt)),
        };
      }
      case 'camera.stream':
        return {
          cameraId: (request as RequestOf<'camera.stream'>).cameraId,
          kind: 'snapshot-poll',
          url: 'demo://cameras/synthetic-frame',
        };
      case 'camera.unregister': {
        const { cameraId } = request as RequestOf<'camera.unregister'>;
        this.userCameras = this.userCameras.filter((c) => c.cameraId !== cameraId);
        return undefined;
      }
      case 'camera.list':
        return [
          {
            cameraId: 'demo-hnl-h1-01',
            name: 'H-1 Freeway — Kalihi (demo)',
            objectId: 'camera:cctv-public:demo-hnl-h1-01',
            gateway: 'direct',
          },
          ...this.userCameras,
        ];

      case 'diagnostics.get':
        return this.diagnostics(nowMs);
      case 'link.take':
        return null;
      case 'link.copy':
        // The browser demo has no clipboard of its own to write to: the link is shown instead.
        return { url: formatViewLink((request as RequestOf<'link.copy'>).link), copied: false };
      case 'notifications.test':
        this.emit('notification', {
          id: `notification:test:${nowMs}`,
          title: 'OP-CB test notification',
          body: 'Sent from Diagnostics. In the browser demo there is no desktop notification.',
          severity: 'INFO',
        });
        return { inApp: true, desktop: false };
      case 'diagnostics.renderer':
        this.rendererReport = { ...(request as RequestOf<'diagnostics.renderer'>) };
        return undefined;
      case 'diagnostics.export': {
        if (!this.downloadHook) return { cancelled: true };
        const path = this.downloadHook(
          'opcb-diagnostics.json',
          'application/json',
          new TextEncoder().encode(JSON.stringify({ redacted: true, ...this.diagnostics(nowMs) }, null, 2)),
        );
        return path ? { path, redacted: true } : { cancelled: true };
      }

      case 'updater.state':
        return this.updater;
      case 'updater.check':
        this.updater = { ...this.updater, lastCheckedAt: iso };
        this.emit('updater.changed', this.updater);
        return this.updater;
      case 'updater.install':
        return this.updater;

      // The browser demo has no disk to keep tiles on.
      case 'tiles.status':
      case 'tiles.clear':
        return { available: false, bytes: 0, tiles: 0, maxBytes: 0, preload: { state: 'off', done: 0, total: 0 } };
      case 'tiles.prefetch':
        return undefined;
      // The browser demo has no window to capture or disk to save to.
      case 'view.capture':
        return { cancelled: true };
    }
    throw new Error(`unknown channel ${String(channel)}`);
  }

  // ---- internals -------------------------------------------------------------------------------

  private rebuildMovers(nowMs: number): void {
    const next = new Map<string, WorldObject>();
    for (const o of [
      ...buildAircraft(nowMs, this.startMs),
      ...buildVessels(nowMs, this.startMs),
      buildSatellite(nowMs, this.startMs),
    ])
      next.set(o.id, o);
    this.movers = next;
  }

  private allObjects(): WorldObject[] {
    return [...this.staticObjects.values(), ...this.movers.values()];
  }

  private findObject(id: string): WorldObject | undefined {
    return this.staticObjects.get(id) ?? this.movers.get(id);
  }

  /** Objects for the current timeline: LIVE serves everything; a historical cursor serves only recorded earthquakes up to that time, marked HISTORICAL. */
  private visibleObjects(nowMs: number): WorldObject[] {
    const t = this.timelineNow(nowMs);
    if (t.mode === 'LIVE') return this.allObjects().filter((o) => this.enabledProvider(o.provenance.providerId));
    const cursor = t.cursor;
    return [...this.staticObjects.values()]
      .filter((o) => o.type === 'earthquake' && o.observedAt <= cursor && this.enabledProvider(o.provenance.providerId))
      .map((o) => ({ ...o, freshness: 'HISTORICAL' as const }));
  }

  private enabledProvider(providerId: string): boolean {
    return this.sources.find((s) => s.providerId === providerId)?.enabled ?? true;
  }

  private matchesSubscription(o: WorldObject): boolean {
    const s = this.subscription;
    if (s.pinnedIds?.includes(o.id)) return true;
    if (s.objectTypes && !s.objectTypes.includes(o.type)) return false;
    if (s.bounds && o.position && !boundsContain(s.bounds, o.position)) return false;
    return this.enabledProvider(o.provenance.providerId);
  }

  private queryObjects(q: WorldQuery, nowMs: number, historical = false): WorldQueryResult<WorldObject> {
    let items = historical
      ? this.visibleObjects(nowMs).filter((o) => o.type === 'earthquake')
      : this.visibleObjects(nowMs);
    if (q.objectTypes) items = items.filter((o) => q.objectTypes!.includes(o.type));
    if (q.providerIds) items = items.filter((o) => q.providerIds!.includes(o.provenance.providerId));
    if (q.region) items = items.filter((o) => o.position && regionContains(q.region!, o.position));
    if (q.time) items = items.filter((o) => o.observedAt >= q.time!.start && o.observedAt <= q.time!.end);
    if (q.text) {
      const t = q.text.toLowerCase();
      items = items.filter(
        (o) => o.id.toLowerCase().includes(t) || Object.values(o.labels).some((l) => l.toLowerCase().includes(t)),
      );
    }
    const total = items.length;
    const limit = q.limit ?? 1000;
    return {
      items: items.slice(0, limit),
      total,
      truncated: total > limit,
      basis: historical ? 'historical' : 'live',
      evaluatedAt: new Date(nowMs).toISOString(),
    };
  }

  private track(objectId: string, nowMs: number): ResponseOf<'world.track'> {
    const o = this.movers.get(objectId);
    if (!o) return [];
    const points: ResponseOf<'world.track'> = [];
    const stepMs = 10_000;
    const from = Math.max(this.startMs, nowMs - 240 * stepMs);
    for (let t = from; t <= nowMs; t += stepMs) {
      const at =
        o.type === 'aircraft'
          ? buildAircraft(t, this.startMs).find((a) => a.id === objectId)
          : o.type === 'vessel'
            ? buildVessels(t, this.startMs).find((v) => v.id === objectId)
            : buildSatellite(t, this.startMs);
      if (at?.position)
        points.push({
          observedAt: new Date(t).toISOString(),
          latitude: at.position.latitude,
          longitude: at.position.longitude,
          ...(at.position.altitudeM !== undefined ? { altitudeM: at.position.altitudeM } : {}),
        });
    }
    return points;
  }

  private availability(nowMs: number): TimelineState['availability'] {
    const eq = [...this.staticObjects.values()]
      .filter((o) => o.type === 'earthquake')
      .map((o) => Date.parse(o.observedAt));
    if (eq.length === 0) return [];
    return [
      {
        objectType: 'earthquake',
        ranges: [{ start: new Date(Math.min(...eq)).toISOString(), end: new Date(nowMs).toISOString() }],
      },
    ];
  }

  private timelineNow(nowMs: number): TimelineState {
    const iso = new Date(nowMs).toISOString();
    const t = this.timeline;
    const range: TimeRange =
      t.mode === 'LIVE'
        ? { start: new Date(nowMs - (Date.parse(t.range.end) - Date.parse(t.range.start))).toISOString(), end: iso }
        : t.range;
    return { ...t, cursor: t.mode === 'LIVE' ? iso : t.cursor, range, availability: this.availability(nowMs) };
  }

  private setEnabled(providerId: string, enabled: boolean, nowMs: number): void {
    const e = this.sources.find((s) => s.providerId === providerId);
    if (!e || e.enabled === enabled) return;
    const from = e.health.status;
    const to: ProviderStatus = enabled
      ? e.meta.credentialsRequired.some((k) => !this.credentials.has(k))
        ? 'AUTH_REQUIRED'
        : 'LIVE'
      : 'DISABLED';
    e.enabled = enabled;
    e.health = { ...e.health, status: to, ...(enabled ? { lastAttempt: new Date(nowMs).toISOString() } : {}) };
    e.transitions = [{ from, to, at: new Date(nowMs).toISOString() }, ...e.transitions].slice(0, 20);
    this.settings = { ...this.settings, providers: { ...this.settings.providers, [providerId]: { enabled } } };
    this.emit('sources.changed', { entries: this.sources, connection: connectionFrom(this.sources, nowMs) });
    this.emit('connection.changed', connectionFrom(this.sources, nowMs));
    this.emit('settings.changed', this.settings);
  }

  private refresh(providerId: string, nowMs: number): void {
    const e = this.sources.find((s) => s.providerId === providerId);
    if (!e || !e.enabled) return;
    const iso = new Date(nowMs).toISOString();
    const from = e.health.status;
    const missing = e.meta.credentialsRequired.filter((k) => !this.credentials.has(k));
    // Recorded demo: a refresh with credentials present brings AUTH_REQUIRED sources up; other states are re-attempted but keep their recorded outcome.
    const to: ProviderStatus = from === 'AUTH_REQUIRED' && missing.length === 0 ? 'LIVE' : from;
    const { message: _dropped, ...rest } = e.health;
    e.health =
      to === 'LIVE' && from !== to
        ? { ...rest, status: to, lastAttempt: iso, lastSuccess: iso, credentialState: 'present' }
        : { ...e.health, status: to, lastAttempt: iso };
    if (to !== from) e.transitions = [{ from, to, at: iso }, ...e.transitions].slice(0, 20);
    this.emit('sources.changed', { entries: this.sources, connection: connectionFrom(this.sources, nowMs) });
    this.emit('connection.changed', connectionFrom(this.sources, nowMs));
  }

  private search({ text, limit = 12 }: RequestOf<'search.query'>): SearchResult[] {
    const q = text.trim().toLowerCase();
    if (!q) return [];
    const out: SearchResult[] = [];
    for (const p of DEMO_PLACES) {
      const score = p.name.toLowerCase().startsWith(q) ? 90 : p.name.toLowerCase().includes(q) ? 60 : 0;
      if (score)
        out.push({
          kind: 'place',
          id: `place:${p.id}`,
          title: p.name,
          subtitle: `${p.region} · recorded place index`,
          position: p.position,
          bounds: p.bounds,
          source: 'local-index',
          score,
        });
    }
    for (const o of this.allObjects()) {
      const hay = [o.id, ...Object.values(o.labels)].join(' ').toLowerCase();
      if (!hay.includes(q)) continue;
      const title = o.labels['callsign'] ?? o.labels['name'] ?? o.labels['title'] ?? o.id;
      const r: SearchResult = {
        kind: 'object',
        id: o.id,
        title,
        subtitle: `${o.type} · ${o.provenance.sourceName}`,
        source: 'world-state',
        score: title.toLowerCase().startsWith(q) ? 80 : 50,
      };
      if (o.position) r.position = o.position;
      out.push(r);
    }
    for (const e of this.events.values()) {
      if (!e.title.toLowerCase().includes(q)) continue;
      const r: SearchResult = {
        kind: 'event',
        id: e.id,
        title: e.title,
        subtitle: `${e.type} · recorded`,
        source: 'world-state',
        score: 55,
      };
      if (e.geometry?.type === 'Point')
        r.position = { latitude: e.geometry.coordinates[1], longitude: e.geometry.coordinates[0] };
      out.push(r);
    }
    return out.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title)).slice(0, limit);
  }

  private buildFeed(nowMs: number): FeedItem[] {
    const items: FeedItem[] = [];
    for (const e of this.events.values()) {
      const pos: GeoPosition | undefined =
        e.geometry?.type === 'Point'
          ? { latitude: e.geometry.coordinates[1], longitude: e.geometry.coordinates[0] }
          : undefined;
      const item: FeedItem = {
        id: `feed:${e.id}`,
        at: e.startAt,
        eventId: e.id,
        title: e.title,
        subtitle: e.summary,
        severity: e.severity ?? 'INFO',
        type: e.type,
        recorded: true,
      };
      if (pos) item.position = pos;
      if (e.objectIds[0]) item.objectId = e.objectIds[0];
      items.push(item);
    }
    const alert = this.staticObjects.get('weather-alert:nws:urn-oid-2-49-0-1-840-0-demo-hawaii-hsw');
    if (alert?.position)
      items.push({
        id: 'feed:alert:hsw',
        at: alert.observedAt,
        objectId: alert.id,
        title: 'High Surf Warning — Oahu north shores',
        subtitle: 'NWS Honolulu · until this evening',
        severity: 'MODERATE',
        type: 'weather-alert',
        position: alert.position,
        recorded: true,
      });
    const fire = this.staticObjects.get('fire-detection:firms:viirs-noaa20-20260921-0530-3412');
    if (fire?.position)
      items.push({
        id: 'feed:fire:viirs',
        at: fire.observedAt,
        objectId: fire.id,
        title: 'VIIRS fire detection near Chatsworth, CA',
        subtitle: 'NOAA-20 · brightness 341 K · FRP 18 MW',
        severity: 'MINOR',
        type: 'wildfire-cluster',
        position: fire.position,
        recorded: true,
      });
    items.push({
      id: 'feed:source:aisstream',
      at: new Date(nowMs - 25 * 60_000).toISOString(),
      title: 'AISStream went OFFLINE',
      subtitle: 'websocket closed; reconnecting with backoff',
      severity: 'MINOR',
      type: 'source-status-change',
      recorded: true,
    });
    items.push({
      id: 'feed:source:celestrak',
      at: new Date(nowMs - 2 * 3600_000).toISOString(),
      title: 'CelesTrak is STALE',
      subtitle: 'serving cached elements (3 h old)',
      severity: 'INFO',
      type: 'source-status-change',
      recorded: true,
    });
    return items.sort((a, b) => b.at.localeCompare(a.at));
  }

  private offlineStatus(nowMs: number): OfflineStatus {
    return {
      connection: connectionFrom(this.sources, nowMs),
      packs: [],
      capabilities: {
        localMap: false,
        localSearch: true,
        history: true,
        collections: true,
        localAircraft: this.enabledProvider(DEMO_PROVIDERS.aircraft.id),
      },
    };
  }

  private diagnostics(nowMs: number): DiagnosticsSnapshot {
    return {
      app: {
        version: '0.1.0-demo',
        channel: 'dev',
        commit: 'demo',
        demoMode: true,
        startedAt: new Date(this.startMs).toISOString(),
      },
      runtime: {
        electron: 'not running (browser demo)',
        chrome: 'browser',
        node: 'not available in renderer',
        platform: 'browser',
        arch: 'unknown',
      },
      providers: this.sources,
      database: {
        status: 'ok',
        backend: 'in-memory (demo)',
        sizeBytes: 0,
        partitions: 1,
        message: 'History is served from recorded fixtures',
      },
      offline: this.offlineStatus(nowMs),
      renderer: this.rendererReport ?? { active: 'unknown', gpu: 'canvas (demo host)' },
      sidecars: [
        { id: 'go2rtc', status: 'not-configured' },
        { id: 'readsb', status: 'not-configured', message: 'Demo aircraft are a recorded track' },
      ],
      updater: this.updater,
      disk: { dataDir: 'in-memory (demo)', usedBytes: 0 },
      logs: { path: 'console (demo)', sizeBytes: 0 },
    };
  }

  /** Test helper: current severity-filtered feed size. */
  feedSize(minimum?: SeverityClass): number {
    return this.feed.filter((f) => SEVERITY_ORDER[f.severity] >= (minimum ? SEVERITY_ORDER[minimum] : 0)).length;
  }
}

export function createDemoClient(options: DemoClientOptions = {}): DemoClient {
  return new DemoClient(options);
}

export type { GeoBounds };

/** A stable 12-hex id derived from the URL, the same shape the real gateway assigns. */
function demoCameraId(url: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < url.length; i++) {
    h1 = Math.imul(h1 ^ url.charCodeAt(i), 0x01000193) >>> 0;
    h2 = Math.imul(h2 + url.charCodeAt(i), 0x85ebca6b) >>> 0;
  }
  return (h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0')).slice(0, 12);
}
