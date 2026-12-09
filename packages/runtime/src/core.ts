import { readGeodata, type GeodataRead } from './support/geodata-import.js';
import os from 'node:os';
import path from 'node:path';
import { existsSync, promises as fs } from 'node:fs';
import { spawn as nodeSpawn } from 'node:child_process';
import {
  boundsCenter,
  ownEntry,
  systemClock,
  type Clock,
  type GeoBounds,
  type JsonValue,
  type TimeRange,
  type WorldObject,
} from '@opcb/world-model';
import { HttpClient, LoggerHub, RingBufferSink, type Logger } from '@opcb/core';
import {
  type ObjectDetailsAnswer,
  type OverlayValueAnswer,
  type FlightRouteAnswer,
  type ObjectTrackAnswer,
  type ProviderDataPolicy,
  type ProviderManifest,
  type WorldProvider,
} from '@opcb/provider-sdk';
import { ProviderHost, type ObservationBatch } from '@opcb/provider-runtime';
import { WorldState } from '@opcb/state-engine';
import { HistoryStore, TimelineController, createHistoryBackend, type HistoryBackendKind } from '@opcb/history-store';
import {
  DEFAULT_RULES,
  EventEngine,
  FeedBuilder,
  WatchZoneEvaluator,
  mayInterrupt,
  readingLimitRule,
  severityAtLeast,
  type LimitedReading,
} from '@opcb/event-engine';
import {
  BuiltinGazetteer,
  CompositeGazetteer,
  isReferenceLabelsFile,
  isReferencePlacesFile,
  referenceGazetteer,
  type ReferencePlacesFile,
  type Gazetteer,
  type HistoryReader,
} from '@opcb/query-engine';
import {
  ConnectionMonitor,
  PrivateStore,
  VaultMonitor,
  WorldPackRegistry,
  initVault,
  probeVault,
  vaultSummary,
  vaultWritable,
  type RegistryVault,
  type VaultInstallTarget,
} from '@opcb/offline';
import {
  CameraHub,
  CameraRelay,
  DirectGateway,
  Go2rtcGateway,
  Go2rtcSidecar,
  PublicFrameRegistry,
  createFetchByteFetcher,
  createFetchUpstreamOpener,
  type RegisteredCamera,
  type SecretStore,
  type SpawnFn,
} from '@opcb/camera-gateway';
import {
  CURRENT_SCHEMA_VERSION,
  DEFAULT_SETTINGS,
  SettingsStore,
  dataDirs,
  ensureDataDirs,
  type DataDirs,
} from '@opcb/config';
import { DiagnosticsCollector } from '@opcb/diagnostics';
import { UpdaterController, createInertAutoUpdater, policyInputFromSettings } from '@opcb/updater';
import { BUILT_IN_LENSES, type LensDefinition } from '@opcb/render-core';
import { readGuideProgress, readPrepRecord } from '@opcb/ipc-contract';
import type {
  AppSettings as ContractSettings,
  Collection,
  GuideProgress,
  PrepRecord,
  DiagnosticsSnapshot,
  FeedItem,
  FieldHostStatus,
  OfflineStatus,
  ViewLink,
  WatchZone,
  WorldFlightInfo,
} from '@opcb/ipc-contract';
import {
  createAllProviders,
  createSatelliteReprojector,
  providerIds as bundledProviderIds,
  type ConnectorProviderDefinition,
} from '@opcb/providers';
import type { HostBridge, RuntimeCredentialStore, WorldRuntimeDeps } from './deps.js';
import { inProcessHostBridge } from './deps.js';
import { RuntimeEmitter } from './support/emitter.js';
import { KpIndex } from './support/kp-index.js';
import { hardwareLines, scanLocalHardware } from './support/local-hardware.js';
import { scanWindowsHardware } from './support/local-hardware-windows.js';
import { findOtherLibraries } from './support/other-libraries.js';
import { readPower } from './support/power.js';
import { JsonDocStore } from './support/json-doc-store.js';
import {
  FileProviderCache,
  ProviderSettingsStore,
  createLocalAccess,
  deniedProviderCache,
  isLoopbackHost,
} from './support/provider-storage.js';
import { createMqtt } from './support/mqtt-client.js';
import { createLocalListener } from './support/local-listener.js';
import { ConnectorDefinitions } from './support/definitions.js';
import { LateGazetteer, PlaceIndexGazetteer } from './support/gazetteer.js';
import { PASS_ALERT_REFRESH_MS, PassAlerts } from './support/pass-alerts.js';
import { SubscriptionRegistry, deltaFor, diffObjectSets, filterObjects } from './support/subscriptions.js';
import { SnapshotPages } from './support/snapshot-pages.js';
import {
  buildFlightInfo,
  loadAviationReference,
  objectCallsign,
  splitFlightCallsign,
  type AviationReference,
} from './support/flight-info.js';
import { createDemoProviders } from './demo/index.js';
import { LocalServices } from './support/local-services.js';
import { MapDownloads } from './support/map-download.js';
import { ZimLibrary } from './support/zim-library.js';
import { LibraryDownloads } from './support/library-downloads.js';
import { LibraryShare } from './support/library-share.js';
import { MartinBasemaps } from './martin-basemap.js';
import {
  validateCollection,
  validateLens,
  validateStoredCamera,
  validateWatchZone,
  type StoredCamera,
} from './validate.js';

const DEFAULT_SWEEP_MS = 15_000;
const DEFAULT_FLUSH_MS = 250;
// Tiers start at 5 and 30 minutes (history-store TRACK_DOWNSAMPLE_TIERS); a sweep every six
// hours meant an hour of aircraft sat at full resolution for up to six.
const DEFAULT_RETENTION_MS = 15 * 60_000;
const FIRST_RETENTION_DELAY_MS = 2 * 60_000;
const SOURCES_UPDATE_THROTTLE_MS = 5_000;
const SIZE_CAP_CHECK_MS = 10 * 60_000;
const TIMELINE_TICK_MS = 1_000;
/** How often events whose object has gone quiet are looked at (an aircraft's emergency, a distress beacon). */
const END_QUIET_MS = 60_000;
const PROBE_HOST = 'earthquake.usgs.gov';
const PROBE_URL = `https://${PROBE_HOST}/earthquakes/feed/v1.0/summary/all_hour.geojson`;
const PROBE_MIN_INTERVAL_MS = 30_000;
/** Field profile: sources on the internet wait this many times their normal interval. */
const FIELD_POLL_SCALE = 3;
const DEFAULT_VERSION = '0.1.0';

/** Project pages that are always openable, independent of which providers are registered. */
const STATIC_EXTERNAL_HOSTS: readonly string[] = Object.freeze(['github.com']);

function httpsHost(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' ? parsed.hostname.toLowerCase() : undefined;
  } catch {
    return undefined;
  }
}

/** In-memory credentials for browser/demo composition — nothing is ever written to disk. */
class MemoryCredentialStore implements RuntimeCredentialStore {
  private readonly values = new Map<string, string>();
  private readonly listeners = new Set<(key: string) => void>();
  async get(key: string): Promise<string | undefined> {
    return this.values.get(key);
  }
  async has(key: string): Promise<boolean> {
    return this.values.has(key);
  }
  async set(key: string, value: string): Promise<void> {
    this.values.set(key, value);
    this.fire(key);
  }
  async delete(key: string): Promise<void> {
    this.values.delete(key);
    this.fire(key);
  }
  onChange(listener: (key: string) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
  private fire(key: string): void {
    for (const l of [...this.listeners]) l(key);
  }
}

/**
 * RuntimeCore — the composed object graph. `createWorldRuntime` builds one of these and
 * wraps it in the `RequestHandlers` map; nothing outside the runtime package touches it.
 *
 * Data flow, once:
 *
 *   providers → ProviderHost ─┬→ WorldState ─→ EventEngine ─→ FeedBuilder / WatchZones
 *                             ├→ HistoryStore (policy-gated)
 *                             └→ PublicFrameRegistry (camera refs)
 *   WorldState / timeline projection → per-client `world.changed`
 *   SourceHealthRegistry + ConnectionMonitor → `sources.changed` / `connection.changed`
 */
/**
 * The only place the runtime starts a child process. go2rtc is detached from the
 * terminal's stdio and given no shell, so a path the operator typed is spawned as a
 * program and never interpreted by a shell.
 */
const defaultSpawn: SpawnFn = (command, args, opts) =>
  nodeSpawn(command, args, { cwd: opts.cwd, shell: false, stdio: 'ignore', windowsHide: true });

/** A historical snapshot read slower than this is logged with its time and size. */
const SLOW_PROJECTION_MS = 500;

export class RuntimeCore {
  /** A Martin tile server as 2D basemaps (offline-basemaps B4), read for `map.providers.list`. */
  readonly martin = new MartinBasemaps();
  readonly clock: Clock;
  readonly loggerHub: LoggerHub;
  readonly log: Logger;
  readonly logSink: RingBufferSink | undefined;
  readonly dirs: DataDirs;
  readonly demo: boolean;
  readonly version: string;
  readonly commit: string;
  readonly channel: 'stable' | 'prerelease' | 'dev';
  readonly platform: string;
  readonly startedAt: string;
  readonly hostBridge: HostBridge;
  readonly credentials: RuntimeCredentialStore;
  readonly emitter = new RuntimeEmitter();
  readonly subscriptions = new SubscriptionRegistry();
  /** The unfetched rest of paged world.subscribe snapshots (support/snapshot-pages.ts). */
  readonly snapshotPages = new SnapshotPages(() => this.clock.now());
  /** The planetary K index for the Sky tab, asked for only while it asks (support/kp-index.ts). */
  readonly kpIndex = new KpIndex({
    fetchImpl: (input, init) => (this.deps.fetchImpl ?? fetch)(input, init),
    now: () => this.clock.now(),
    isOnline: () => this.providerHost?.isOnline() ?? false,
    onProblem: (message) =>
      this.loggerHub.logger('provider').warn('K index not read', { message: message.slice(0, 200) }),
  });
  /** A opcb:// link waiting for the window (ADR-004 amendment 2026-10-20). */
  private pendingLink: ViewLink | null = null;

  /** Whether a window has booted and asked `link.take`: from then on links are events only. */
  private windowTookLinks = false;

  /**
   * A link opened from outside: once a window is up (it has asked `link.take` at boot) it is
   * an event, `link.opened`, and nothing is kept; before that (the app was started by the
   * link) it waits for that first `link.take`. Never both, so a window reloaded or re-created
   * later does not open an old link again, and a link is never opened twice.
   */
  openLink(link: ViewLink): void {
    if (this.windowTookLinks) this.emitter.emit('link.opened', link);
    else this.pendingLink = link;
  }

  takeLink(): ViewLink | null {
    this.windowTookLinks = true;
    const link = this.pendingLink;
    this.pendingLink = null;
    return link;
  }

  settings!: SettingsStore;
  providerHost!: ProviderHost;
  private sourcesTimer: ReturnType<typeof setInterval> | undefined;
  /** What the page last said it draws with (`diagnostics.renderer`). */
  rendererReport: { active: '2D' | '3D'; webgl2: boolean; gpu?: string; fps?: number } | undefined;
  /**
   * Diagnostics lines added by what is composed around the core (the local API lives on the
   * composed runtime, runtime.ts): each answers one `sidecars` entry, or nothing to say.
   */
  readonly extraDiagnostics: Array<() => DiagnosticsSnapshot['sidecars'][number] | undefined> = [];
  state!: WorldState;
  history!: HistoryStore;
  timeline!: TimelineController;
  events!: EventEngine;
  feed!: FeedBuilder;
  watchZones!: WatchZoneEvaluator;
  packs!: WorldPackRegistry;
  /** Health of the operator's data vaults (external drives), re-checked every 30 s. */
  vaults!: VaultMonitor;
  connection!: ConnectionMonitor;
  cameras!: CameraHub;
  cameraSecrets!: SecretStore;
  /** Registered cameras on disk (URLs and credential keys, never secrets). */
  cameraStore!: JsonDocStore<StoredCamera>;
  directGateway!: DirectGateway;
  publicFrames!: PublicFrameRegistry;
  /** Providers that have sent camera observations (see onBatch). */
  private readonly cameraProviders = new Set<string>();
  cameraRelay: CameraRelay | undefined;
  /** Constructed always; `not-configured` and inert until the operator sets a binary path. */
  go2rtc!: Go2rtcSidecar;
  go2rtcGateway!: Go2rtcGateway;
  diagnostics!: DiagnosticsCollector;
  updater!: UpdaterController;
  providerSettings!: ProviderSettingsStore;
  collections!: JsonDocStore<Collection>;
  /** Guided setup progress (the Command Center, 2026-10-30). */
  guides!: JsonDocStore<GuideProgress>;
  /** The operator's preparedness inventory: this computer only, out only by their export. */
  preparedness!: JsonDocStore<PrepRecord>;
  /** The operator's local services (Ollama, kiwix-serve, Kolibri), asked over loopback. */
  localServices!: LocalServices;
  /** Offline maps downloaded in the app (support/map-download.ts). */
  mapDownloads!: MapDownloads;
  /** The built-in library: ZIM files read here, and downloads into it (2026-10-30). */
  zimLibrary!: ZimLibrary;
  /** The library shared read-only with phones and tablets on the local network (off unless asked). */
  libraryShare!: LibraryShare;
  /** The operator's encrypted documents (`<data>/private`). */
  privateStore!: PrivateStore;
  libraryDownloads!: LibraryDownloads;
  watchZoneStore!: JsonDocStore<WatchZone>;
  lenses!: JsonDocStore<LensDefinition>;
  gazetteer!: Gazetteer;
  /** Countries, states and provinces from the map's label file, once read (search by name). */
  readonly referencePlaces = new LateGazetteer();
  historyReader!: HistoryReader;

  /** Most recent failed history read, surfaced in Diagnostics until the next success. */
  lastHistoryReadError: { at: string; message: string } | undefined;

  /** Record or clear the history-read failure Diagnostics reports. */
  noteHistoryRead(error: string | undefined): void {
    this.lastHistoryReadError =
      error === undefined ? undefined : { at: new Date(this.clock.now()).toISOString(), message: error };
  }

  /** Last viewport the shell reported; biases search and bounds-query providers. */
  viewport: GeoBounds | undefined;
  /** Where the last reported view was centred (`world.viewport`), for `world.details`. */
  viewCenter: { latitude: number; longitude: number } | undefined;
  /** What the shell's OS network monitor last reported through `setNetworkOnline`. */
  osOnline = true;
  /** The host's on-battery flag (Electron powerMonitor), through `setPowerSource`. */
  private onBattery: boolean | undefined;
  /** When the computer last woke from sleep, through `notifyResume`. */
  private resumedAt: string | undefined;
  private osListeners = new Set<(online: boolean) => void>();
  private historyOpen = false;
  private lastProbeAt = 0;
  private probeClient: HttpClient | undefined;
  private definitionsManager: ConnectorDefinitions | undefined;
  private emitSourcesNow: (() => void) | undefined;
  private projected = new Map<string, WorldObject>();
  /** Whether `projected` is what the shell holds (a projection has run since leaving live). */
  private projectedActive = false;
  private projecting = false;
  /** A projection was asked for while one ran: run once more when it ends, at the cursor then. */
  private projectAgain = false;
  /** Bumped when the timeline returns to live: a projection begun before it is not published. */
  private projectionEpoch = 0;
  private timers: Array<ReturnType<typeof setInterval>> = [];
  private passAlerts: PassAlerts | undefined;
  private detach: Array<() => void> = [];
  private started = false;
  private stopped = false;

  /**
   * A dropped file read into shapes (`geodata.read`): off the main thread when main gave a
   * reader, else here. A reader that could not run at all (its worker never started) is logged
   * and the file is read here instead; once it ran, its answer stands, a failure included. The
   * reader copies the bytes it hands on, so they are still here for that.
   */
  async readGeodataFile(name: string, bytes: Uint8Array): Promise<GeodataRead> {
    const off = this.deps.geodataReader;
    if (off) {
      try {
        return await off(name, bytes);
      } catch (err) {
        this.log.warn('geodata reader failed; reading in-process', {
          message: err instanceof Error ? err.message : String(err),
        });
      }
    }
    return readGeodata(name, bytes);
  }

  constructor(private readonly deps: WorldRuntimeDeps) {
    this.clock = deps.clock ?? systemClock;
    this.demo = deps.demo ?? false;
    this.version = deps.version ?? DEFAULT_VERSION;
    this.commit = deps.commit ?? 'unknown';
    this.channel = deps.channel ?? 'dev';
    this.platform = deps.platform ?? process.platform;
    this.startedAt = new Date(this.clock.now()).toISOString();
    this.hostBridge = deps.host ?? inProcessHostBridge;
    this.credentials = deps.credentials ?? new MemoryCredentialStore();
    this.dirs = deps.dirs ?? dataDirs(deps.dataDir ?? path.join(os.tmpdir(), 'opcb-runtime'));
    if (deps.loggerHub) {
      this.loggerHub = deps.loggerHub;
      this.logSink = undefined;
    } else {
      this.logSink = new RingBufferSink();
      this.loggerHub = new LoggerHub({ level: 'info', sinks: [this.logSink], now: () => this.clock.now() });
    }
    this.log = deps.logger ?? this.loggerHub.logger('app');
  }

  // ---- construction ---------------------------------------------------------

  async build(): Promise<void> {
    await ensureDataDirs(this.dirs);

    this.settings =
      this.deps.settings ??
      (
        await SettingsStore.open({
          file: this.dirs.settingsFile,
          // The version the startup migrations brought the file to. A literal 1 here meant
          // every save wrote the document back as version 1, and each start re-ran every
          // migration after it.
          schemaVersion: CURRENT_SCHEMA_VERSION,
          logger: this.loggerHub.logger('app'),
          now: () => this.clock.now(),
        })
      ).store;
    this.providerSettings = new ProviderSettingsStore(
      path.join(this.dirs.root, 'provider-settings.json'),
      this.loggerHub.logger('provider'),
    );
    await this.providerSettings.load();

    this.state = new WorldState({ clock: this.clock, flushDelayMs: this.deps.flushDelayMs ?? DEFAULT_FLUSH_MS });
    this.buildProviderHost();
    await this.buildHistory();
    this.buildEvents();
    await this.buildOffline();
    this.buildCameras();
    await this.buildUserDocuments();
    this.buildUpdater();
    this.buildDiagnostics();
    this.wire();
  }

  private buildProviderHost(): void {
    const userAgent = `OP-CB/${this.version}`;
    this.providerHost = new ProviderHost({
      clock: this.clock,
      loggerHub: this.loggerHub,
      credentials: this.credentials,
      userAgent,
      cacheStore: (providerId, cacheAllowed) =>
        cacheAllowed
          ? new FileProviderCache(
              path.join(this.dirs.cacheDir, `${safeFileName(providerId)}.json`),
              this.clock,
              true,
              this.loggerHub.logger('provider'),
            )
          : deniedProviderCache,
      settingsStore: (providerId) => this.providerSettings.view(providerId),
      localAccess: (providerId, allowedHosts, trustedHosts, grantedFolder, grantedFolderDeclared) =>
        createLocalAccess({
          allowedHosts,
          trustedHosts,
          // A provider that declares a granted-folder setting reads only the folder the user
          // named (nothing while it is empty) and may convert with the user's ogr2ogr; the
          // others read the bundled resources, or a per-provider grant the app injected.
          grantDir: grantedFolderDeclared ? grantedFolder : () => this.grantDirFor(providerId),
          ogr2ogr: grantedFolderDeclared,
          ...(this.deps.fetchImpl ? { fetchImpl: this.deps.fetchImpl } : {}),
        }),
      // The one listener (ADR-003 amendment): HTTP on 127.0.0.1 for local-process sources,
      // the bearer token compared here against the credential store.
      listen: (_providerId, resolveSecret, onRefused) =>
        createLocalListener({ resolveSecret, ...(onRefused ? { onRefused } : {}) }),
      // MQTT (ADR-003 amendment): the runtime's own 3.1.1 subscriber, to loopback hosts the
      // manifest names or the one the user named, with the provider's own credential keys.
      mqtt: (_providerId, allowedHosts, trustedHosts, resolveSecret) =>
        createMqtt({
          allowed: (host) => {
            const named = trustedHosts().some((t) => t.toLowerCase() === host);
            return named || (isLoopbackHost(host) && allowedHosts.some((a) => a.toLowerCase() === host));
          },
          resolveSecret,
          ...(this.deps.mqttConnect ? { connect: this.deps.mqttConnect } : {}),
        }),
      ...(this.deps.fetchImpl ? { fetchImpl: this.deps.fetchImpl } : {}),
      ...(this.deps.webSocketImpl ? { webSocketImpl: this.deps.webSocketImpl } : {}),
      ...(this.deps.manualScheduling ? { manualScheduling: true } : {}),
    });

    const disabled = new Set(this.deps.disabledProviders ?? []);
    const enabledSetting = this.settings.get().providers;
    for (const provider of this.providerList()) {
      try {
        const id = provider.manifest.id;
        const configured = enabledSetting[id]?.enabled;
        const enabled = disabled.has(id) ? false : (configured ?? provider.manifest.enabledByDefault);
        this.providerHost.register(provider, { enabled, ...this.definitions.metaFor(id) });
      } catch (err) {
        // A provider with an invalid manifest must never stop the application from starting.
        this.log.error('provider not registered', {
          providerId: provider.manifest?.id ?? 'unknown',
          error: errorText(err),
        });
      }
    }
  }

  private providerList(): WorldProvider[] {
    if (this.deps.providerInstances) return [...this.deps.providerInstances];
    if (this.demo) return createDemoProviders(this.deps.resourcesDir);
    return createAllProviders({ ...(this.deps.providers ?? {}), connectorDefinitions: this.connectorDefinitions() });
  }

  /**
   * Sources configured as data (ADR-013): `connectors/enabled/*.json` under the resources
   * directory (reviewed, shipped) and `connectors/*.json` under the data directory (the
   * operator's own). A file that does not validate is logged and skipped; the id of a
   * hand-written provider cannot be reused. The same folders are re-read by
   * `sources.definitions.reload` (support/definitions.ts).
   */
  private connectorDefinitions(): ConnectorProviderDefinition[] {
    const explicit = this.deps.providers?.connectorDefinitions;
    if (explicit) return [...explicit];
    const loaded = this.definitions.load();
    if (loaded.length)
      this.log.info('connector definitions loaded', {
        count: loaded.length,
        ids: loaded.map((d) => `${d.id} (${d.connector})`),
      });
    return loaded;
  }

  /**
   * The readings of an object whose sources declare limits (a manifest's telemetry series with
   * `limits`), for the reading-limit rule: from each provider the object came from, the first
   * declaration of a key wins. A source with no limits gives the rule nothing to do.
   */
  private limitedReadings(o: WorldObject): LimitedReading[] {
    const out: LimitedReading[] = [];
    const keys = new Set<string>();
    const providers = [...o.sourceRefs.map((r) => r.providerId), o.provenance.providerId];
    for (const id of new Set(providers)) {
      for (const s of this.providerHost.manifest(id)?.telemetry?.series ?? []) {
        if (!s.limits || keys.has(s.key)) continue;
        keys.add(s.key);
        out.push({ key: s.key, name: s.name, ...(s.units ? { units: s.units } : {}), limits: s.limits });
      }
    }
    return out;
  }

  /** Re-read the definition folders after the packs changed; a failure is logged, never thrown. */
  private async reloadPackDefinitions(reason: string): Promise<void> {
    if (this.demo || this.deps.providerInstances || this.deps.providers?.connectorDefinitions) return;
    try {
      await this.definitions.reload();
    } catch (err) {
      this.log.warn('connector definitions not reloaded', {
        reason,
        error: err instanceof Error ? err.message.slice(0, 160) : 'error',
      });
    }
  }

  /** The operator's connector definitions, live (ADR-013 amendment, `sources.definitions.*`). */
  get definitions(): ConnectorDefinitions {
    if (!this.definitionsManager) {
      // No folder when the composition is given (tests, demo): nothing to list or reload.
      const composed = this.demo || !!this.deps.providerInstances || !!this.deps.providers?.connectorDefinitions;
      this.definitionsManager = new ConnectorDefinitions({
        host: this.providerHost,
        ...(!composed && this.deps.resourcesDir
          ? { bundledDir: path.join(this.deps.resourcesDir, 'connectors', 'enabled') }
          : {}),
        ...(!composed ? { userDir: path.join(this.dirs.root, 'connectors') } : {}),
        // Packs are scanned after the providers are built; the first reload after the scan
        // brings in their definition sets (buildOffline), and each pack change reloads.
        ...(!composed ? { packSets: () => (this.packs ? this.packs.definitionSets() : []) } : {}),
        reservedIds: () => bundledProviderIds(),
        enabledSetting: (id) =>
          (this.deps.disabledProviders ?? []).includes(id) ? false : this.settings.get().providers[id]?.enabled,
        storeSecret: (key, value) => this.credentials.set(key, value),
        persistEnabled: async (id, enabled) => {
          const current = this.settings.get();
          await this.settings.patch({ providers: { ...current.providers, [id]: { enabled } } });
        },
        removed: (id) => this.state.removeProvider(id),
        changed: () => this.emitSourcesNow?.(),
        logger: this.loggerHub.logger('provider'),
        clock: this.clock,
        userAgent: `OP-CB/${this.version}`,
        ...(this.deps.fetchImpl ? { fetchImpl: this.deps.fetchImpl } : {}),
      });
    }
    return this.definitionsManager;
  }

  /** Bundled fixtures directory granted to filesystem-transport providers. */
  private grantDirFor(providerId: string): string | undefined {
    return ownEntry(this.deps.localGrants, providerId) ?? this.deps.resourcesDir;
  }

  private async buildHistory(): Promise<void> {
    const created = await createHistoryBackend({
      dataDir: this.dirs.historyDir,
      preferred: (this.deps.historyBackend ?? 'ndjson') as HistoryBackendKind,
      logger: this.loggerHub.logger('history'),
      clock: this.clock,
    });
    // Replay puts satellites where their element sets say they were at the cursor, not where
    // the first propagation of each set happened to leave them (provider-celestrak reproject.ts).
    const satellites = createSatelliteReprojector();
    void satellites
      .prepare()
      .catch((err: unknown) =>
        this.loggerHub
          .logger('history')
          .warn('satellite replay uses stored positions: propagator unavailable', { error: errorText(err) }),
      );
    this.history = new HistoryStore({
      dataDir: this.dirs.historyDir,
      backend: created.backend,
      clock: this.clock,
      logger: this.loggerHub.logger('history'),
      reprojectors: [satellites],
      policies: (providerId) => this.policyFor(providerId),
      providerInfo: (providerId) => {
        const m = this.providerHost.manifest(providerId);
        return m
          ? { sourceName: m.name, ...(m.attribution.text ? { attribution: m.attribution.text } : {}) }
          : undefined;
      },
      requestedBackend: created.requestedBackend,
      ...(created.fallbackReason !== undefined ? { fallbackReason: created.fallbackReason } : {}),
    });
    await this.history.open();
    this.history.setMaxBytes(this.settings.get().history.maxMB * 1024 * 1024);
    this.historyOpen = true;

    this.timeline = new TimelineController({ history: this.history, clock: this.clock });
    // The adapter that lets query-engine read history without knowing the store.
    this.historyReader = {
      objectsAt: (cursor, opts) =>
        this.history.snapshotAt(cursor, {
          ...(opts.objectTypes ? { objectTypes: opts.objectTypes } : {}),
          ...(opts.providerIds ? { providerIds: opts.providerIds } : {}),
          ...(opts.bounds ? { bounds: opts.bounds } : {}),
          ...(opts.lookbackSeconds !== undefined ? { lookbackSeconds: opts.lookbackSeconds } : {}),
        }),
    };
  }

  private buildEvents(): void {
    this.events = new EventEngine({
      clock: this.clock,
      sourceHealth: this.providerHost.health,
      rules: [...DEFAULT_RULES, readingLimitRule((o) => this.limitedReadings(o))],
    });
    this.feed = new FeedBuilder();
    this.watchZones = new WatchZoneEvaluator({ clock: this.clock });
  }

  private async buildOffline(): Promise<void> {
    this.vaults = new VaultMonitor({
      vaults: () => this.settings.get().storage?.vaults ?? [],
      logger: this.loggerHub.logger('offline'),
    });
    await this.vaults.check();
    this.packs = new WorldPackRegistry({
      vaults: () => this.registryVaults(),
      dataDir: this.dirs.root,
      appVersion: this.version,
      clock: this.clock,
      logger: this.loggerHub.logger('offline'),
      flags: () => ({
        history: this.historyOpen,
        collections: true,
        localAircraft: hasLocalAircraftSource(this.providerHost.list()),
      }),
    });
    await this.packs.refresh();
    if (this.packs.definitionSets().length) await this.reloadPackDefinitions('startup');
    const builtin = new BuiltinGazetteer();
    this.gazetteer = new CompositeGazetteer([
      new PlaceIndexGazetteer(() => this.packs.placeIndex()),
      builtin,
      this.referencePlaces,
    ]);
    void this.loadReferencePlaces(builtin);

    // The OS signal is the injected one AND whatever the shell last told us through
    // `setNetworkOnline`; either saying "offline" is authoritative.
    const injected = this.deps.network;
    const network = {
      isOnline: () => this.osOnline && (injected?.isOnline() ?? true),
      subscribe: (listener: (online: boolean) => void) => {
        this.osListeners.add(listener);
        const off = injected?.subscribe?.((online) => listener(online && this.osOnline));
        return () => {
          this.osListeners.delete(listener);
          off?.();
        };
      },
    };
    this.connection = new ConnectionMonitor({
      network,
      sourceHealth: this.providerHost.health,
      clock: this.clock,
      logger: this.loggerHub.logger('offline'),
      ...(this.deps.disableReachabilityProbe ? {} : { probe: () => this.probeReachability() }),
    });
  }

  private buildCameras(): void {
    const fetchImpl = this.deps.fetchImpl ?? fetch;
    const log = this.loggerHub.logger('camera');
    // Camera credentials go to the same OS-protected store as provider keys (DPAPI on
    // Windows), under the reserved `camera.<id>.credential` key space — not to memory,
    // which would lose them on every restart and contradict what the operator guide
    // promises. `credentials` is `MemoryCredentialStore` only in tests and browser dev.
    this.cameraSecrets = {
      get: (key) => this.credentials.get(key),
      set: (key, value) => this.credentials.set(key, value),
      delete: (key) => this.credentials.delete(key),
    };
    this.publicFrames = new PublicFrameRegistry({ logger: log });
    // The relay is a loopback HTTP server; it is constructed here but only listens once
    // a stream is actually requested, so a headless session never opens a socket.
    this.cameraRelay = new CameraRelay({
      openUpstream: createFetchUpstreamOpener(fetchImpl),
      fetchBytes: createFetchByteFetcher(fetchImpl),
      logger: log,
    });
    this.directGateway = new DirectGateway({
      fetchBytes: createFetchByteFetcher(fetchImpl),
      openUpstream: createFetchUpstreamOpener(fetchImpl),
      secrets: this.cameraSecrets,
      relay: this.cameraRelay,
      clock: this.clock,
      logger: log,
      userAgent: `OP-CB/${this.version}`,
    });
    // go2rtc is optional and operator-supplied: nothing is downloaded and nothing is
    // spawned until `cameras.go2rtcPath` names a binary that exists. Constructing it
    // unconditionally means `camera.status` can report `not-configured` honestly instead
    // of the gateway being absent from the hub entirely.
    const configured = this.settings.get().cameras.go2rtcPath;
    this.go2rtc = new Go2rtcSidecar({
      ...(configured ? { binaryPath: configured } : {}),
      configDir: this.dirs.root,
      spawn: this.deps.spawnImpl ?? defaultSpawn,
      fetch: fetchImpl as unknown as ConstructorParameters<typeof Go2rtcSidecar>[0]['fetch'],
      fileExists: (filePath) => existsSync(filePath),
      writeFile: (filePath, content) => fs.writeFile(filePath, content, 'utf8'),
      clock: this.clock,
      logger: log,
    });
    this.go2rtcGateway = new Go2rtcGateway({
      sidecar: this.go2rtc,
      fetch: fetchImpl as unknown as ConstructorParameters<typeof Go2rtcGateway>[0]['fetch'],
      secrets: this.cameraSecrets,
      relay: this.cameraRelay,
      clock: this.clock,
      logger: log,
    });
    this.cameras = new CameraHub({
      direct: this.directGateway,
      go2rtc: this.go2rtcGateway,
      publicFrames: this.publicFrames,
      fetchBytes: createFetchByteFetcher(fetchImpl),
      openUpstream: createFetchUpstreamOpener(fetchImpl),
      relay: this.cameraRelay,
      clock: this.clock,
      logger: log,
      userAgent: `OP-CB/${this.version}`,
    });
  }

  /**
   * Bring the go2rtc sidecar up on demand (an RTSP camera is registered or streamed).
   * Returns false when it is not configured or would not start — the caller reports that
   * as a camera error rather than pretending the stream exists.
   */
  async ensureGo2rtc(): Promise<boolean> {
    if (this.stopped || !this.go2rtc.configured()) return false;
    if (this.go2rtc.isRunning()) return true;
    const started = await this.go2rtc.start();
    if (started)
      await this.go2rtcGateway
        .syncStreams()
        .catch((err: unknown) => this.log.warn('go2rtc stream sync failed', { error: errorText(err) }));
    else this.log.warn('go2rtc sidecar did not start', { status: this.go2rtc.status().status });
    return started;
  }

  /** Apply a changed `cameras.go2rtcPath`; a running sidecar is stopped before the swap. */
  async applyGo2rtcSetting(): Promise<void> {
    await this.go2rtc.setBinaryPath(this.settings.get().cameras.go2rtcPath);
  }

  /**
   * Read the map's label file (countries, regions) and the populated places (cities) and make
   * them searchable; search works without them meanwhile. A missing or bad places file costs
   * only the cities.
   */
  private async loadReferencePlaces(builtin: BuiltinGazetteer): Promise<void> {
    const file = this.deps.referenceLabelsPath;
    if (!file) return;
    try {
      const parsed: unknown = JSON.parse(await fs.readFile(file, 'utf8'));
      if (!isReferenceLabelsFile(parsed)) {
        this.log.warn('reference places not loaded', { reason: 'not a reference labels file' });
        return;
      }
      const places = await this.readReferenceCities();
      // What the built-in gazetteer already has (it carries bounds) is left to it.
      const known = (name: string, kind: import('@opcb/query-engine').PlaceKind) =>
        builtin.lookup(name, { kinds: [kind], limit: 1 }).some((h) => h.score >= 1 && h.name === name);
      const gazetteer = referenceGazetteer(parsed, known, places);
      this.referencePlaces.set(gazetteer);
      this.log.info('reference places loaded', {
        countries: parsed.countries.length,
        regions: parsed.states.length,
        cities: places?.cities.length ?? 0,
      });
    } catch (err) {
      this.log.warn('reference places not loaded', {
        reason: err instanceof Error ? err.message.slice(0, 160) : 'error',
      });
    }
  }

  private async readReferenceCities(): Promise<ReferencePlacesFile | undefined> {
    const file = this.deps.referencePlacesPath;
    if (!file) return undefined;
    try {
      const parsed: unknown = JSON.parse(await fs.readFile(file, 'utf8'));
      if (isReferencePlacesFile(parsed)) return parsed;
      this.log.warn('reference cities not loaded', { reason: 'not a reference places file' });
    } catch (err) {
      this.log.warn('reference cities not loaded', {
        reason: err instanceof Error ? err.message.slice(0, 160) : 'error',
      });
    }
    return undefined;
  }

  /**
   * Re-register the cameras from `cameras.json` into their gateways. Without this a
   * camera survived a restart as a marker on the map (the provider draws it from its
   * own settings) but had no registration behind it, so every snapshot and stream
   * request failed with NOT_FOUND — visible, and broken.
   */
  private async restoreCameras(): Promise<void> {
    const stored = await this.cameraStore.list();
    if (stored.length === 0) return;
    const direct: RegisteredCamera[] = [];
    const viaSidecar: RegisteredCamera[] = [];
    for (const c of stored) {
      const { id: _id, ...record } = c;
      (record.kind === 'rtsp' ? viaSidecar : direct).push(record as RegisteredCamera);
    }
    this.directGateway.restore(direct);
    this.go2rtcGateway.restore(viaSidecar);
    this.log.info('cameras restored', { direct: direct.length, go2rtc: viaSidecar.length });
  }

  /** Bring the loopback camera relay up on demand (first `camera.stream`). */
  async ensureCameraRelay(): Promise<void> {
    const relay = this.cameraRelay;
    if (!relay || relay.isListening() || this.stopped) return;
    try {
      await relay.start();
    } catch (err) {
      this.log.warn('camera relay failed to start', { error: errorText(err) });
    }
  }

  private async buildUserDocuments(): Promise<void> {
    const log = this.loggerHub.logger('app');
    this.collections = new JsonDocStore<Collection>(this.dirs.collectionsFile, validateCollection, log);
    this.watchZoneStore = new JsonDocStore<WatchZone>(this.dirs.watchzonesFile, validateWatchZone, log);
    this.lenses = new JsonDocStore<LensDefinition>(this.dirs.lensesFile, validateLens, log);
    this.cameraStore = new JsonDocStore<StoredCamera>(this.dirs.camerasFile, validateStoredCamera, log);
    this.guides = new JsonDocStore<GuideProgress>(this.dirs.guidesFile, readGuideProgress, log);
    this.preparedness = new JsonDocStore<PrepRecord>(this.dirs.preparednessFile, readPrepRecord, log);
    this.localServices = new LocalServices({
      fetchImpl: (input, init) => (this.deps.fetchImpl ?? fetch)(input, init),
      settings: () => this.settings.get(),
      now: () => this.clock.now(),
    });
    this.mapDownloads = new MapDownloads({
      fetchImpl: (input, init) => (this.deps.fetchImpl ?? fetch)(input, init),
      registry: () => this.packs,
      vaultTarget: (id) => this.vaultTarget(id),
      appPacksDir: this.dirs.worldpacksDir,
      now: () => this.clock.now(),
      log: this.loggerHub.logger('offline'),
      onChange: (st) => {
        if (st.phase === 'done') this.emitter.emit('offline.changed', this.offlineStatus());
      },
    });
    const libraryDir = this.dirs.libraryDir;
    this.zimLibrary = new ZimLibrary(
      libraryDir,
      this.loggerHub.logger('offline'),
      this.deps.otherLibraries ?? (() => findOtherLibraries(libraryDir)),
    );
    this.privateStore = new PrivateStore({ dataDir: this.dirs.root, now: () => this.clock.now() });
    this.libraryShare = new LibraryShare({
      books: () => this.zimLibrary.books(),
      lookup: (bookId, key) => this.zimLibrary.lookup(bookId, key),
      mainKey: (bookId) => this.zimLibrary.mainKey(bookId),
      references: () => this.libraryDownloads.references(),
      referenceFile: (id) => this.libraryDownloads.referenceFile(id),
      findTitles: (query) => this.zimLibrary.find({ query, limit: 50 }),
      searchReferences: (query) => this.libraryDownloads.searchReferences(query),
      now: () => this.clock.now(),
      log: this.loggerHub.logger('offline'),
    });
    this.libraryDownloads = new LibraryDownloads({
      fetchImpl: (input, init) => (this.deps.downloadFetchImpl ?? this.deps.fetchImpl ?? fetch)(input, init),
      dir: this.dirs.libraryDir,
      now: () => this.clock.now(),
      log: this.loggerHub.logger('offline'),
    });
    await this.collections.load();
    await this.restoreCameras();
    await this.lenses.load();
    const zones = await this.watchZoneStore.load();
    this.watchZones.setZones(zones);
  }

  private readonly toldUnreadable = new Set<string>();
  /**
   * A list for the window, with a notice the first time it is asked for when its file did not
   * read: the list shows empty, and without a word the operator takes their places, zones or
   * inventory for gone. The notice says why and that nothing is written over the file.
   */
  async listFor<T extends { id: string }>(store: JsonDocStore<T>, what: string): Promise<T[]> {
    const items = await store.list();
    this.tellUnreadable(store.problem, what);
    return items;
  }

  /** The notice above, for any file with a `problem`: once per session for each. */
  tellUnreadable(problem: string | undefined, what: string): void {
    if (problem && !this.toldUnreadable.has(what)) {
      this.toldUnreadable.add(what);
      this.emitter.emit('notification', {
        id: `unreadable-${what.toLowerCase().replace(/[^a-z]+/g, '-')}`,
        title: `${what} could not be read`,
        body: `${problem}. Nothing is written over it, so what it holds is kept; changes are refused until it reads. Restart OP-CB if another program had it open.`,
        severity: 'MODERATE',
      });
    }
  }

  private buildUpdater(): void {
    this.updater = new UpdaterController({
      updater: this.deps.updater ?? createInertAutoUpdater(),
      currentVersion: this.version,
      policy: () =>
        policyInputFromSettings(this.settings.get().updater, this.deps.build ?? { signed: false, packaged: false }),
      logger: this.loggerHub.logger('updater'),
      now: () => this.clock.now(),
    });
  }

  private buildDiagnostics(): void {
    this.diagnostics = new DiagnosticsCollector(
      {
        app: () => ({
          version: this.version,
          channel: this.channel,
          commit: this.commit,
          demoMode: this.demoMode(),
          startedAt: this.startedAt,
        }),
        runtime: () =>
          this.deps.runtimeInfo?.() ?? {
            electron: 'n/a',
            chrome: 'n/a',
            node: process.version,
            platform: this.platform,
            arch: process.arch,
          },
        providers: () => this.providerHost.health.list(),
        memory: () => this.deps.memoryInfo?.(),
        database: async () => {
          const d = await this.history.diagnostics();
          // A read that failed is reported even when the store itself looks healthy: a
          // truncated track is otherwise indistinguishable from an object with no history.
          const failure = this.lastHistoryReadError;
          const message = failure
            ? `${d.message ? `${d.message}; ` : ''}last read failed at ${failure.at}: ${failure.message}`
            : d.message;
          return {
            status: failure && d.status === 'ok' ? 'degraded' : d.status,
            backend: d.kind,
            sizeBytes: d.sizeBytes,
            partitions: d.partitions,
            ...(message ? { message } : {}),
          };
        },
        offline: () => this.offlineStatus(),
        renderer: () => this.deps.rendererInfo?.() ?? this.rendererReport ?? { active: 'unknown' },
        sidecars: async () => {
          const status = await this.cameras.status();
          const out: DiagnosticsSnapshot['sidecars'] = [
            {
              id: 'go2rtc',
              status: status.go2rtc ? mapSidecarStatus(status.go2rtc.state) : 'not-configured',
              ...(status.go2rtc?.sidecar?.version ? { version: status.go2rtc.sidecar.version } : {}),
              ...(status.go2rtc?.message ? { message: status.go2rtc.message } : {}),
            },
            {
              id: 'camera-relay',
              status: this.cameraRelay?.isListening() ? 'running' : 'stopped',
              message: this.cameraRelay?.isListening()
                ? `loopback relay on 127.0.0.1:${this.cameraRelay.port() ?? 0}, ${this.cameraRelay.activeStreams()} active stream(s)`
                : 'starts on the first camera stream request',
            },
          ];
          const hardwareScan = this.deps.hardwareScan ?? (process.platform === 'linux' ? scanLocalHardware : undefined);
          const scan = hardwareScan
            ? () => hardwareScan().then(hardwareLines)
            : process.platform === 'win32'
              ? () => scanWindowsHardware()
              : undefined;
          if (scan)
            out.push(
              ...(await scan().catch((err: unknown) => [
                {
                  id: 'hardware',
                  status: 'error' as const,
                  message: `could not read USB devices: ${errorText(err)}`,
                },
              ])),
            );
          for (const line of this.extraDiagnostics) {
            const entry = line();
            if (entry) out.push(entry);
          }
          for (const v of this.vaults.current())
            out.push({
              id: `vault:${v.label}`,
              status:
                v.state === 'absent' ? 'stopped' : v.state === 'foreign' || v.state === 'error' ? 'error' : 'running',
              message: `${v.state}: ${v.message}${v.freeBytes !== undefined ? ` (${(v.freeBytes / 1024 ** 3).toFixed(1)} GB free)` : ''} — ${v.path}`,
            });
          return out;
        },
        updater: () => this.updater.state(),
        disk: async () => ({ dataDir: this.dirs.root, usedBytes: await directorySize(this.dirs.root) }),
        logs: async () => ({ path: this.dirs.logFile, sizeBytes: await fileSize(this.dirs.logFile) }),
      },
      { logger: this.loggerHub.logger('diagnostics'), now: () => this.clock.now() },
    );
  }

  // ---- wiring ---------------------------------------------------------------

  private wire(): void {
    this.detach.push(this.providerHost.onObservations((batch) => this.onBatch(batch)));
    this.detach.push(this.providerHost.onOverlays((overlays) => this.emitter.emit('overlays.changed', { overlays })));
    this.detach.push(
      this.state.onChange((change) => {
        void this.onStateChange(change);
      }),
    );
    this.detach.push(this.events.attach(this.state));
    this.detach.push(this.events.on('event', ({ event }) => this.onEvent(event)));
    const emitSources = () => {
      if (this.sourcesTimer) clearTimeout(this.sourcesTimer);
      this.sourcesTimer = undefined;
      this.emitter.emit('sources.changed', {
        entries: this.providerHost.health.list(),
        connection: this.connectionSnapshot(),
      });
    };
    this.emitSourcesNow = emitSources;
    this.detach.push(
      this.providerHost.health.on('change', () => {
        // A provider coming up or going down is a real connectivity observation, so the
        // monitor re-evaluates: together with its own SourceHealthRegistry subscription
        // this gives the two agreeing evaluations its hysteresis asks for, and the
        // indicator follows the sources instead of waiting for the next 30 s probe.
        void this.connection.tick().catch(() => undefined);
        emitSources();
      }),
    );
    // A successful poll changes a source's lastSuccess without a status transition. The
    // shell was told only about transitions, so Sources read "updated 28m ago" for feeds
    // polling every 15 s. Those updates go out too, at most every few seconds.
    this.detach.push(
      this.providerHost.health.on('update', () => {
        this.sourcesTimer ??= later(emitSources, this.deps.sourcesUpdateThrottleMs ?? SOURCES_UPDATE_THROTTLE_MS);
      }),
    );
    this.detach.push(() => {
      if (this.sourcesTimer) clearTimeout(this.sourcesTimer);
    });
    this.detach.push(
      this.connection.on('change', (snapshot) => {
        this.providerHost.setOnline(snapshot.state !== 'OFFLINE');
        this.emitter.emit('connection.changed', snapshot);
        this.emitter.emit('offline.changed', this.offlineStatus());
      }),
    );
    this.detach.push(
      // A drive pulled or plugged in: its packs leave or come back.
      this.vaults.on('changed', () => {
        void this.packs
          .refresh()
          .then(() => {
            this.emitter.emit('offline.changed', this.offlineStatus());
            void this.reloadPackDefinitions('vault changed');
          })
          .catch((err: unknown) =>
            this.log.warn('pack refresh after a vault change failed', { error: errorText(err) }),
          );
      }),
    );
    this.detach.push(
      this.packs.on('changed', () => {
        this.emitter.emit('offline.changed', this.offlineStatus());
        // A pack installed, removed, switched or trusted can bring or take a definition set.
        void this.reloadPackDefinitions('packs changed');
      }),
    );
    this.detach.push(
      this.timeline.onChange((state) => {
        this.emitter.emit('timeline.changed', state);
        if (!isLiveMode(state.mode)) void this.projectHistorical();
      }),
    );
    this.detach.push(
      this.settings.onChange((settings) => {
        this.emitter.emit('settings.changed', settings as ContractSettings);
        this.applyProfile();
        this.updater.applyPolicy();
        this.history.setMaxBytes(settings.history.maxMB * 1024 * 1024);
      }),
    );
    this.detach.push(
      this.updater.onChange((state) => {
        this.emitter.emit('updater.changed', state);
      }),
    );
    this.detach.push(
      this.feed.on('item', (item) => {
        this.emitter.emit('feed.item', item);
      }),
    );
  }

  private onBatch(batch: ObservationBatch): void {
    this.state.ingest(batch.observations, {
      snapshot: batch.snapshot,
      ...(batch.complete ? { withdraws: true } : {}),
      providerId: batch.providerId,
      ...(batch.freshness ? { freshness: batch.freshness } : {}),
    });
    this.history.writeBatch(batch);
    // Camera objects are the only source of public frame refs the gateway will resolve.
    // Re-derived only when cameras can have changed: a batch that carries some, or one from
    // a provider that has carried some (its snapshot may have dropped them). Aircraft and
    // ship batches arrive every few seconds and would otherwise re-parse ~10k frame URLs each.
    const carriesCameras = batch.observations.some((o) => o.objectType === 'camera');
    if (carriesCameras) this.cameraProviders.add(batch.providerId);
    if (carriesCameras || this.cameraProviders.has(batch.providerId)) this.syncPublicFrames();
  }

  private syncPublicFrames(): void {
    this.publicFrames.syncFromObjects(this.state.ofType('camera'));
  }

  private async onStateChange(change: import('@opcb/state-engine').StateChange): Promise<void> {
    for (const id of change.removed) this.watchZones.forgetObject(id);
    // A camera that left the world (its provider switched off, say) stops being fetchable now.
    if (change.removed.some((id) => id.startsWith('camera:'))) this.syncPublicFrames();

    const touched: WorldObject[] = [];
    for (const id of [...change.added, ...change.updated]) {
      const o = this.state.get(id);
      if (o) touched.push(o);
    }
    for (const hit of this.watchZones.evaluateObjects(touched)) this.onWatchZoneHit(hit);

    if (isLiveMode(this.timeline.currentMode)) this.publishDelta(change, (id) => this.state.get(id));
  }

  private onEvent(event: import('@opcb/world-model').WorldEvent): void {
    this.feed.push(event);
    for (const hit of this.watchZones.evaluateEvent(event)) this.onWatchZoneHit(hit);
  }

  private onWatchZoneHit(hit: import('@opcb/event-engine').WatchZoneHit): void {
    // Entry events are real events: they go through the store (and therefore the feed).
    this.events.ingestEvent(hit.event);
    // The zone's own switches, and its quiet hours (local time), decide what interrupts. The
    // in-app switch used to be ignored: switched off, a zone still raised a toast.
    const local = new Date(this.clock.now());
    if (!mayInterrupt(hit.zone, hit.notification.severity, local.getHours() * 60 + local.getMinutes())) return;
    if (hit.zone.notifications.inApp) this.emitter.emit('notification', hit.notification);
    if (
      hit.zone.notifications.desktop &&
      severityAtLeast(hit.notification.severity, hit.zone.desktopMinimumSeverity ?? 'INFO')
    ) {
      try {
        this.hostBridge.showNotification({
          title: hit.notification.title,
          body: hit.notification.body,
          severity: hit.notification.severity,
        });
      } catch {
        /* the shell may not support it */
      }
    }
  }

  private publishDelta(
    change: import('@opcb/state-engine').StateChange,
    lookup: (id: string) => WorldObject | undefined,
  ): void {
    for (const subscription of this.subscriptions.all()) {
      const delta = deltaFor(change, subscription, lookup);
      if (delta) this.emitter.emit('world.changed', delta, subscription.clientId);
    }
  }

  // ---- the single live/historical seam --------------------------------------

  /**
   * The objects the application is currently showing. LIVE and PAUSED serve live world
   * state; REPLAY and HISTORICAL serve objects reconstructed from history at the cursor
   * (freshness HISTORICAL, provenance origin 'historical'). Every read path goes through
   * here so the shell never branches on the timeline mode.
   */
  async activeObjects(): Promise<Iterable<WorldObject>> {
    if (isLiveMode(this.timeline.currentMode)) return this.state.all();
    return this.timeline.snapshotAt(this.timeline.cursor);
  }

  isLive(): boolean {
    return isLiveMode(this.timeline.currentMode);
  }

  /**
   * What the sources of one object can add to its track (provider-sdk object-track.ts):
   * each provider that reported it is asked, at most three, in parallel, each bounded by
   * the host's timeout. Called by `world.track` for the selected object only.
   */
  async objectTracks(objectId: string, range: TimeRange): Promise<Array<ObjectTrackAnswer | undefined>> {
    const object = this.state.get(objectId);
    if (!object) return [];
    const providers = [...new Set([object.provenance.providerId, ...object.sourceRefs.map((r) => r.providerId)])];
    const externalId = object.id.split(':').slice(2).join(':') || undefined;
    return Promise.all(
      providers.slice(0, 3).map((providerId) =>
        this.providerHost.objectTrack(providerId, {
          objectId,
          objectType: object.type,
          ...(externalId ? { externalId } : {}),
          properties: object.properties,
          time: range,
        }),
      ),
    );
  }

  /**
   * What the sources of one object can say about it beyond their polls (provider-sdk
   * object-details.ts): each provider that reported it is asked, at most three, in parallel,
   * each bounded by the host's timeout. `observer` is the point the operator chose; without
   * one, the centre of the last reported view. Called by `world.details` for the selected
   * object only.
   */
  async objectDetails(
    objectId: string,
    observer?: { latitude: number; longitude: number },
  ): Promise<Array<ObjectDetailsAnswer & { providerId: string }>> {
    const object = this.state.get(objectId);
    if (!object) return [];
    const providers = [...new Set([object.provenance.providerId, ...object.sourceRefs.map((r) => r.providerId)])];
    const externalId = object.id.split(':').slice(2).join(':') || undefined;
    const where = observer ?? this.viewCenter;
    const answers = await Promise.all(
      providers.slice(0, 3).map(async (providerId) => {
        const answer = await this.providerHost.objectDetails(providerId, {
          objectId,
          objectType: object.type,
          ...(externalId ? { externalId } : {}),
          properties: object.properties,
          ...(where ? { observer: { latitude: where.latitude, longitude: where.longitude } } : {}),
          nowMs: this.clock.now(),
        });
        return answer ? { ...answer, providerId } : undefined;
      }),
    );
    return answers.filter((a): a is ObjectDetailsAnswer & { providerId: string } => a !== undefined);
  }

  /**
   * What the sources of the overlays the shell is drawing say lies under them at one point
   * (`overlays.valueAt`, provider-sdk overlay-value.ts), in the order asked. Each overlay is
   * asked of the running provider that published it, all at once, each bounded by the host's
   * timeout; one that is not published now, or has nothing there, is left out.
   */
  async overlayValues(
    position: { latitude: number; longitude: number },
    overlayIds: readonly string[],
  ): Promise<Array<OverlayValueAnswer & { overlayId: string; providerId: string }>> {
    const published = new Map(this.providerHost.overlays().map((o) => [o.id, o.providerId]));
    const asked = [...new Set(overlayIds)].filter((id) => published.has(id));
    const answers = await Promise.all(
      asked.map(async (overlayId) => {
        const answer = await this.providerHost.overlayValue(overlayId, position);
        return answer ? { ...answer, overlayId, providerId: published.get(overlayId)! } : undefined;
      }),
    );
    return answers.filter((a): a is OverlayValueAnswer & { overlayId: string; providerId: string } => a !== undefined);
  }

  /** The bundled airline, type and airport tables (support/flight-info.ts), read once on first use. */
  private aviationReference: Promise<AviationReference> | undefined;

  /**
   * What is known of one aircraft's flight (`world.flight`, support/flight-info.ts): airline
   * and type from the bundled tables, and the planned route from a route source — the
   * providers that reported the aircraft first, then any other, at most two asked, one after
   * the other, each bounded by the host's timeout. Only a callsign shaped like an airline
   * flight is looked up. Called for the selected aircraft only. Null for anything else.
   */
  async flightInfo(objectId: string): Promise<WorldFlightInfo | null> {
    let object = this.state.get(objectId);
    if (!object && !this.isLive()) for (const o of await this.activeObjects()) if (o.id === objectId) object = o;
    if (!object || object.type !== 'aircraft') return null;
    this.aviationReference ??= loadAviationReference(this.deps.resourcesDir);
    const reference = await this.aviationReference;
    const callsign = objectCallsign(object);
    if (!splitFlightCallsign(callsign)) return buildFlightInfo(object, reference, undefined, false);
    const own = new Set([object.provenance.providerId, ...object.sourceRefs.map((r) => r.providerId)]);
    const sources = this.providerHost.flightRouteProviders();
    const ordered = [...sources.filter((id) => own.has(id)), ...sources.filter((id) => !own.has(id))];
    const position = object.position
      ? { latitude: object.position.latitude, longitude: object.position.longitude }
      : undefined;
    let answer: FlightRouteAnswer | undefined;
    for (const providerId of ordered.slice(0, 2)) {
      const got = await this.providerHost.flightRoute(providerId, {
        objectId,
        callsign: callsign!,
        ...(position ? { position } : {}),
      });
      if (got && (!answer || got.airports.length >= 2)) answer = got;
      if (answer && answer.airports.length >= 2) break;
    }
    return buildFlightInfo(object, reference, answer, true);
  }

  /**
   * Recompute the historical projection and push the difference to subscribers.
   *
   * A projection reads history, which takes a moment, and the timeline can move meanwhile.
   * Two things went wrong with that on the laptop on 2026-09-29. Returning to live during a
   * 20x replay: a projection already under way finished after `resetProjection` had put the
   * live objects back, and published the past over them — the map kept 281 of its 591 objects,
   * the road cameras (which keep no history) gone until each source spoke again. And a scrub
   * that moved the cursor while a projection ran was dropped, so the map could stop at a time
   * the cursor had already left. A projection begun before a return to live is now discarded,
   * and one asked for while another runs is run again when it ends.
   */
  async projectHistorical(): Promise<void> {
    if (this.stopped) return;
    if (this.projecting) {
      this.projectAgain = true;
      return;
    }
    this.projecting = true;
    try {
      do {
        this.projectAgain = false;
        const epoch = this.projectionEpoch;
        const startedMs = this.clock.now();
        const objects = await this.timeline.snapshotAt(this.timeline.cursor);
        const tookMs = this.clock.now() - startedMs;
        // A slow read is what a scrub feels like (up to twelve seconds before 2026-10-04).
        if (tookMs >= SLOW_PROJECTION_MS)
          this.log.info('historical projection slow', {
            ms: tookMs,
            objects: objects.length,
            ...(this.history.lastSnapshot
              ? {
                  reads: this.history.lastSnapshot.reads.map(
                    (r) => `${r.types} ${r.lookbackSeconds}s ${r.rows} rows ${r.ms} ms`,
                  ),
                }
              : {}),
          });
        // Back to live while history was read: live state is what the shell must hold.
        if (isLiveMode(this.timeline.currentMode) || this.stopped) return;
        // Back to live and into the past again while history was read: this read is for a
        // time no longer shown, and the one asked for since (`projectAgain`) is made next.
        // Returning here dropped it, and the map stayed live under a timeline in the past.
        if (epoch !== this.projectionEpoch) continue;
        const next = new Map(objects.map((o) => [o.id, o] as const));
        // The first projection after leaving live is diffed against what the shell holds —
        // live state — not against an empty set: diffed against nothing it only added, and every
        // live object with no history at the cursor stayed on the map, a live aircraft or a
        // satellite's live position shown as if it were the past.
        const previous = this.projectedActive
          ? this.projected
          : new Map([...this.state.all()].map((o) => [o.id, o] as const));
        const change = diffObjectSets(previous, next, this.timeline.cursor);
        this.projectedActive = true;
        this.projected = next;
        if (change.added.length || change.updated.length || change.removed.length) {
          this.publishDelta(change, (id) => next.get(id));
        }
      } while (this.projectAgain && !isLiveMode(this.timeline.currentMode));
    } catch (err) {
      this.log.warn('historical projection failed', { error: errorText(err) });
    } finally {
      this.projecting = false;
      this.projectAgain = false;
    }
  }

  /** Called when the timeline returns to LIVE: the shell's view is replaced by live state. */
  resetProjection(): void {
    this.projectionEpoch++;
    const wasActive = this.projectedActive;
    this.projectedActive = false;
    if (!wasActive) return;
    const change = diffObjectSets(
      this.projected,
      new Map([...this.state.all()].map((o) => [o.id, o] as const)),
      new Date(this.clock.now()).toISOString(),
    );
    this.projected = new Map();
    if (change.added.length || change.updated.length || change.removed.length) {
      this.publishDelta(change, (id) => this.state.get(id));
    }
  }

  // ---- lifecycle ------------------------------------------------------------

  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;
    this.applyProfile(true);
    // The network signal is read by the monitor, which announces nothing about its first state:
    // an app that starts with the signal off (the start screen not yet answered, Work offline,
    // no network) must tell the host before the sources start, or each tries the internet once
    // and logs the refusal (some fifteen warnings per start in the jconn log, 2026-11-13). The
    // monitor's own OFFLINE is not enough: with no source live yet it says OFFLINE online too.
    if (!this.osOnline || this.deps.network?.isOnline() === false) this.providerHost.setOnline(false);
    await this.providerHost.start();
    this.connection.start();
    this.vaults.start();
    await this.connection.tick().catch(() => undefined);
    await this.timeline
      .refreshAvailability()
      .catch((err: unknown) => this.log.warn('availability refresh failed', { error: errorText(err) }));

    this.timers.push(
      interval(() => {
        this.state.sweep();
      }, this.deps.sweepIntervalMs ?? DEFAULT_SWEEP_MS),
    );
    const sweep = () =>
      void this.history
        .sweepRetention()
        .catch((err: unknown) => this.log.warn('retention sweep failed', { error: errorText(err) }));
    this.timers.push(interval(sweep, this.deps.retentionIntervalMs ?? DEFAULT_RETENTION_MS));
    // The first sweep does not wait a full interval: history written before write-time dedupe,
    // and anything over the size cap, is dealt with shortly after start.
    this.timers.push(later(sweep, this.deps.firstRetentionDelayMs ?? FIRST_RETENTION_DELAY_MS));
    // The size cap is checked more often than the full sweep; it only reads the index.
    this.timers.push(
      interval(() => {
        void this.history
          .enforceSizeCap()
          .catch((err: unknown) => this.log.warn('history size cap failed', { error: errorText(err) }));
      }, SIZE_CAP_CHECK_MS),
    );
    this.timers.push(
      interval(() => {
        this.onTimelineTick();
      }, TIMELINE_TICK_MS),
    );
    // An aircraft's emergency or a distress beacon that has gone quiet is ended even while
    // nothing else of its type reports (event-engine `endsWhenQuiet` rules).
    this.timers.push(
      interval(() => {
        this.events.endQuiet();
      }, END_QUIET_MS),
    );
    // Satellite pass alerts (support/pass-alerts.ts): looked at again every twenty minutes,
    // shortly after start (once the satellites have arrived), and whenever the settings change.
    this.passAlerts = new PassAlerts({
      now: () => this.clock.now(),
      settings: () => this.settings.get().passAlerts,
      home: () => {
        const view = this.settings.get().home?.view;
        return view ? { latitude: view.latitude, longitude: view.longitude } : undefined;
      },
      details: (objectId, observer) => this.objectDetails(objectId, observer),
      notify: (n) => {
        this.emitter.emit('notification', { id: n.id, title: n.title, body: n.body, severity: 'INFO' });
        if (n.desktop)
          try {
            this.hostBridge.showNotification({ title: n.title, body: n.body, severity: 'INFO' });
          } catch {
            /* the shell may not support it */
          }
      },
      setTimer: (fn, ms) => later(fn, ms),
      clearTimer: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
    });
    const lookForPasses = () =>
      void this.passAlerts
        ?.refresh()
        .catch((err: unknown) => this.log.warn('pass alerts failed', { error: errorText(err) }));
    this.timers.push(interval(lookForPasses, PASS_ALERT_REFRESH_MS));
    this.timers.push(later(lookForPasses, 45_000));
    this.timers.push(later(lookForPasses, 3 * 60_000));
    this.detach.push(this.settings.onChange(() => lookForPasses()));
    this.log.info('runtime started', {
      demo: this.demoMode(),
      providers: this.providerHost.list().length,
      historyBackend: this.history.backend.kind,
    });
  }

  private onTimelineTick(): void {
    const before = this.timeline.currentMode;
    const next = this.timeline.tick();
    if (!next) return;
    if (before !== 'LIVE' && next.mode === 'LIVE') this.resetProjection();
  }

  async stop(): Promise<void> {
    if (this.stopped) return;
    this.stopped = true;
    for (const t of this.timers) clearInterval(t);
    this.timers = [];
    this.passAlerts?.stop();
    for (const off of this.detach) {
      try {
        off();
      } catch {
        /* ignore */
      }
    }
    this.detach = [];
    this.connection.stop();
    this.vaults.stop();
    await this.providerHost.dispose().catch(() => undefined);
    this.events.dispose();
    this.state.dispose();
    this.libraryDownloads?.cancel();
    this.privateStore?.close();
    await this.libraryShare?.stop().catch(() => undefined);
    await this.zimLibrary?.close().catch(() => undefined);
    await this.cameraRelay?.stop().catch(() => undefined);
    await this.go2rtc?.stop().catch(() => undefined);
    await this.history
      .close()
      .catch((err: unknown) => this.log.warn('history close failed', { error: errorText(err) }));
    this.historyOpen = false;
    this.updater.dispose();
    this.emitter.clear();
    this.log.info('runtime stopped');
  }

  // ---- shared helpers used by the handlers ----------------------------------

  demoMode(): boolean {
    return this.demo || this.settings.get().demoMode;
  }

  /** The newest installed world pack's PMTiles basemap on disk, if one is installed and enabled. */
  offlineBasemapPath(): string | undefined {
    return this.packs?.pmtilesPaths()[0];
  }

  /**
   * The address the renderer reads that basemap from, versioned by the archive's path so a
   * newly installed pack is not served from the old one's cached header; none without both.
   */
  offlineBasemapUrl(): string | undefined {
    const file = this.offlineBasemapPath();
    const base = this.deps.offlineBasemapUrl;
    if (!file || !base) return undefined;
    return `${base}?pack=${encodeURIComponent(path.basename(path.dirname(path.dirname(file))) || path.basename(file))}`;
  }

  /** Tile sources with something in the desktop's disk cache; none when there is no cache or it cannot say. */
  async cachedTileSources(): Promise<readonly string[]> {
    try {
      return (await this.deps.cachedTileSources?.()) ?? [];
    } catch {
      return [];
    }
  }

  policyFor(providerId: string): ProviderDataPolicy | undefined {
    return this.providerHost.manifest(providerId)?.dataPolicy;
  }

  manifests(): ProviderManifest[] {
    return this.providerHost.list().map((p) => p.manifest);
  }

  /**
   * Hosts `app.openExternal` may open: the attribution, terms and credential-help links
   * declared by the registered providers, plus the project's own pages. Derived from the
   * manifests so adding a provider never means editing an allowlist by hand.
   */
  externalHostAllowlist(): ReadonlySet<string> {
    const hosts = new Set(STATIC_EXTERNAL_HOSTS);
    for (const manifest of this.manifests()) {
      for (const url of [
        manifest.dataPolicy.termsUrl,
        manifest.attribution.url,
        ...manifest.credentials.map((c) => c.helpUrl),
      ]) {
        const host = httpsHost(url);
        if (host) hosts.add(host);
      }
    }
    return hosts;
  }

  connectionSnapshot(): OfflineStatus['connection'] {
    return this.connection.snapshot();
  }

  offlineStatus(): OfflineStatus {
    return { ...this.packs.status(this.connectionSnapshot()), vaults: this.vaults.current().map(vaultSummary) };
  }

  /** The configured vaults with what their last check said, for the pack registry. */
  private registryVaults(): RegistryVault[] {
    return (this.settings.get().storage?.vaults ?? []).map((v) => ({
      id: v.id,
      label: v.label,
      root: v.path,
      state: this.vaults.get(v.id)?.state ?? 'absent',
    }));
  }

  /**
   * Make a folder the operator chose a data vault (marking it, or adopting the vault already
   * there) and add it to settings. Never creates the folder.
   */
  async addVault(
    folder: string,
    label: string,
  ): Promise<{ ok: true; adopted: boolean } | { ok: false; reason: string }> {
    if ((this.settings.get().storage?.vaults ?? []).length >= 8) return { ok: false, reason: 'at most 8 data vaults' };
    const r = await initVault(folder, label, {
      appDataDir: this.dirs.root,
      now: () => this.clock.now(),
      ...(this.deps.vaultsOnAppDrive ? { allowSameDrive: true } : {}),
    });
    if (!r.ok) return r;
    // The list as it is now, after the wait for the folder: a vault added or removed meanwhile
    // is in it, and writing back the list from before would undo that.
    const current = this.settings.get().storage?.vaults ?? [];
    if (current.length >= 8) return { ok: false, reason: 'at most 8 data vaults' };
    if (current.some((v) => v.id === r.vault.id))
      return { ok: false, reason: `"${r.vault.label}" is already a vault here` };
    // One vault inside another would read the inner one as a pack folder of the outer.
    const nested = current.find((v) => isWithin(v.path, r.vault.path) || isWithin(r.vault.path, v.path));
    if (nested) return { ok: false, reason: `${r.vault.path} overlaps the vault "${nested.label}" (${nested.path})` };
    await this.settings.patch({ storage: { vaults: [...current, r.vault] } });
    await this.refreshVaults();
    this.log.info('vault added', { id: r.vault.id, label: r.vault.label, adopted: r.adopted });
    return { ok: true, adopted: r.adopted };
  }

  /** Stop using a vault. Its files, marker included, are left exactly as they are. */
  async removeVault(id: string): Promise<boolean> {
    const current = this.settings.get().storage?.vaults ?? [];
    if (!current.some((v) => v.id === id)) return false;
    await this.settings.patch({ storage: { vaults: current.filter((v) => v.id !== id) } });
    await this.refreshVaults();
    this.log.info('vault removed', { id });
    return true;
  }

  /** Install a pack onto a vault, re-checking the vault before writing and before activating. */
  async installPackToVault(file: string, vaultId: string): ReturnType<WorldPackRegistry['install']> {
    const target = this.vaultTarget(vaultId);
    if (!target) throw new Error('no such data vault');
    return this.packs.install(file, target);
  }

  /** A vault as an install target: re-proved the right, writable drive before each write. */
  vaultTarget(vaultId: string): (VaultInstallTarget & { label: string; path: string }) | undefined {
    const setting = (this.settings.get().storage?.vaults ?? []).find((v) => v.id === vaultId);
    const vault = this.registryVaults().find((v) => v.id === vaultId);
    if (!setting || !vault) return undefined;
    const recheck = async (): Promise<{ ok: true; device: number } | { ok: false; reason: string }> => {
      const h = await probeVault(setting, { probeWrite: true });
      if (!vaultWritable(h.state)) return { ok: false, reason: h.message };
      if (h.device === undefined) return { ok: false, reason: `could not tell which drive ${setting.path} is on` };
      return { ok: true, device: h.device };
    };
    return { vault, recheck, label: setting.label, path: setting.path };
  }

  /** Field profile (docs/cyberdeck M5): internet sources poll a third as often; local ones never slow. */
  private applyProfile(atStart = false): void {
    const profile = (this.settings.get().display as { profile?: string }).profile;
    const scale = profile === 'field' ? FIELD_POLL_SCALE : 1;
    if (!atStart && this.providerHost.pollIntervalScale === scale) return;
    this.providerHost.setPollScale(scale);
    this.log.info('profile applied', { profile: profile ?? 'balanced', remotePollScale: scale });
  }

  /**
   * Power and disk headroom for the field status strip, read when asked: battery from Linux
   * sysfs (elsewhere only the host's on-battery flag), free space where the app keeps its data.
   */
  async fieldStatus(): Promise<FieldHostStatus> {
    const power =
      this.platform === 'linux'
        ? await readPower({
            ...(this.deps.powerSysRoot ? { sysRoot: this.deps.powerSysRoot } : {}),
            ...(this.onBattery !== undefined ? { onBattery: this.onBattery } : {}),
          })
        : {
            source:
              this.onBattery === undefined
                ? ('unknown' as const)
                : this.onBattery
                  ? ('battery' as const)
                  : ('ac' as const),
          };
    let appDisk: FieldHostStatus['appDisk'];
    try {
      const st = await fs.statfs(this.dirs.root);
      appDisk = { freeBytes: Number(st.bavail) * Number(st.bsize), totalBytes: Number(st.blocks) * Number(st.bsize) };
    } catch {
      appDisk = undefined;
    }
    return {
      power,
      ...(appDisk ? { appDisk } : {}),
      ...(this.resumedAt ? { resumedAt: this.resumedAt } : {}),
      at: new Date(this.clock.now()).toISOString(),
    };
  }

  /** The OS says the computer moved to battery or to mains (Electron powerMonitor). */
  setPowerSource(onBattery: boolean): void {
    if (this.onBattery === onBattery) return;
    this.onBattery = onBattery;
    this.log.info('power source', { onBattery });
    void this.fieldStatus().then((st) => this.emitter.emit('field.changed', st));
  }

  /**
   * The computer woke from sleep. Devices may have gone and come back, a drive may be missing:
   * re-check the vaults now rather than at the next 30 s check, and tell the page. Sources keep
   * their own reconnect logic (a serial node that went away reconnects on its own back-off).
   */
  async notifyResume(): Promise<void> {
    this.resumedAt = new Date(this.clock.now()).toISOString();
    this.log.info('resumed from sleep', {});
    await this.refreshVaults().catch((err: unknown) =>
      this.log.warn('vault check after resume failed', { message: err instanceof Error ? err.message : String(err) }),
    );
    this.emitter.emit('field.changed', await this.fieldStatus());
  }

  /** Re-check the vaults now, re-read packs, and tell the page. */
  async refreshVaults(): Promise<void> {
    await this.vaults.check();
    await this.packs.refresh();
    this.emitter.emit('offline.changed', this.offlineStatus());
    void this.reloadPackDefinitions('vaults changed');
  }

  async allLenses(): Promise<LensDefinition[]> {
    const user = await this.listFor(this.lenses, 'Your lenses');
    const builtInIds = new Set(BUILT_IN_LENSES.map((l) => l.id));
    return [...BUILT_IN_LENSES.map((l) => ({ ...l })), ...user.filter((l) => !builtInIds.has(l.id))];
  }

  async snapshotFor(clientId: string): Promise<WorldObject[]> {
    const subscription = this.subscriptions.get(clientId);
    const objects = await this.activeObjects();
    return subscription ? filterObjects(objects, subscription) : [...objects];
  }

  feedItems(limit: number, minimumSeverity?: FeedItem['severity']): FeedItem[] {
    return this.feed.recent({ limit, ...(minimumSeverity ? { minimumSeverity } : {}) });
  }

  settingsSnapshot(): ContractSettings {
    const current = this.settings.get();
    // Provider enablement is authoritative in the host, not in the file.
    const providers: ContractSettings['providers'] = { ...current.providers };
    for (const p of this.providerHost.list()) providers[p.manifest.id] = { enabled: p.enabled };
    return { ...current, providers, demoMode: this.demoMode() };
  }

  setViewport(bounds: GeoBounds | undefined, center?: { latitude: number; longitude: number }): void {
    this.viewport = bounds;
    this.viewCenter = bounds ? center : undefined;
    this.providerHost.setViewport(bounds, center);
  }

  /** Search bias: the centre of the last reported viewport, else the configured default. */
  defaultBias(): { latitude: number; longitude: number } | undefined {
    // A view across the antimeridian (Fiji, the Aleutians) runs west > east; its middle is there.
    if (this.viewport) return boundsCenter(this.viewport);
    return this.deps.defaultSearchBias;
  }

  /**
   * Application-level connectivity from the shell's OS monitor. The ConnectionMonitor
   * owns the final verdict (probe + source health + hysteresis); an OS "offline" signal
   * is authoritative and takes effect immediately.
   */
  setNetworkOnline(online: boolean): void {
    if (this.osOnline === online) return;
    this.osOnline = online;
    // Back online (the network, or the operator's Online on the start screen): probe now rather
    // than answer from the throttled result taken while the door was shut.
    if (online) this.lastProbeAt = 0;
    if (!online) {
      this.providerHost.setOnline(false);
      this.providerHost.health.setNetworkOnline(false);
    }
    for (const l of [...this.osListeners]) {
      try {
        l(online);
      } catch {
        /* ignore */
      }
    }
    void this.connection.tick().catch(() => undefined);
  }

  /**
   * Reachability probe for the connection monitor: one conditional GET to a host the USGS
   * provider already allowlists, at most every 30 s, through the shared HttpClient (so it
   * obeys the same allowlist, timeout, size cap and circuit breaker as any other request).
   */
  private async probeReachability(): Promise<boolean> {
    const now = this.clock.now();
    // A last probe "later than now" is a clock since put back: it counts as never.
    if (this.lastProbeAt > now) this.lastProbeAt = 0;
    if (now - this.lastProbeAt < PROBE_MIN_INTERVAL_MS && this.lastProbeAt !== 0) return this.providerHost.isOnline();
    this.lastProbeAt = now;
    if (!this.probeClient) {
      this.probeClient = new HttpClient({
        allowedHosts: [PROBE_HOST],
        clock: this.clock,
        logger: this.loggerHub.logger('offline'),
        defaultTimeoutMs: 5_000,
        maxRetries: 0,
        requestsPerMinute: 4,
        cacheEnabled: false,
        userAgent: `OP-CB/${this.version}`,
        ...(this.deps.fetchImpl ? { fetchImpl: this.deps.fetchImpl } : {}),
      });
    }
    try {
      const res = await this.probeClient.request({
        url: PROBE_URL,
        method: 'GET',
        maxBytes: 64 * 1024,
        timeoutMs: 5_000,
        allowStale: false,
      });
      return res.status >= 200 && res.status < 400;
    } catch {
      return false;
    }
  }

  /**
   * Persist the camera registry, to two places with two different jobs:
   *
   *  - `cameras.json` holds what the *gateway* needs to serve frames again after a
   *    restart: the URL and, when the URL carried a login, the key under which the OS
   *    credential store holds it. Never the credential itself.
   *  - the `cameras-local` provider settings hold what the *provider* needs to draw a
   *    marker: id, name, position, heading. No URL, as documented — a camera's address
   *    is not something a provider settings file should carry.
   */
  async persistCameras(): Promise<void> {
    const records = [...this.directGateway.export(), ...this.go2rtcGateway.export()];
    await this.cameraStore.replaceAll(records.map((c) => ({ ...c, id: c.cameraId })));

    const cameras: JsonValue[] = records.map((c) => ({
      cameraId: c.cameraId,
      name: c.name,
      gateway: c.kind === 'rtsp' ? 'go2rtc' : 'direct',
      kind: c.kind,
      ...(c.position ? { position: { latitude: c.position.latitude, longitude: c.position.longitude } } : {}),
      ...(c.headingDegrees !== undefined ? { headingDegrees: c.headingDegrees } : {}),
    }));
    await this.providerSettings.set('cameras-local', { cameras });
    // Draw it now: on the next 30-second poll a camera just added was missing from the map
    // and from search for up to half a minute (2026-10-03), and a removed one lingered.
    await this.providerHost.pollNow('cameras-local').catch(() => undefined);
  }
}

/**
 * Whether a running source on this computer or the operator's network brings aircraft (a
 * readsb, a local ADS-B feed): the offline capability the diagnostics report. Any running
 * local source used to count, so an enabled ingest or Traccar source read as local aircraft
 * (ingest phase, O1).
 */
export function hasLocalAircraftSource(
  providers: ReadonlyArray<{ running: boolean; manifest: { transport: string; objectTypes: readonly string[] } }>,
): boolean {
  return providers.some(
    (p) => p.running && p.manifest.transport === 'local-process' && p.manifest.objectTypes.includes('aircraft'),
  );
}

export function isLiveMode(mode: string): boolean {
  return mode === 'LIVE' || mode === 'PAUSED';
}

export function errorText(err: unknown): string {
  return (err instanceof Error ? err.message : String(err)).slice(0, 300);
}

export function defaultSettings(): ContractSettings {
  return { ...DEFAULT_SETTINGS };
}

/** A one-shot timer that does not keep the process alive; cleared like the intervals on stop. */
function later(fn: () => void, ms: number): ReturnType<typeof setInterval> {
  const t = setTimeout(fn, ms);
  if (typeof t === 'object' && t !== null && 'unref' in t) (t as { unref(): void }).unref();
  return t as unknown as ReturnType<typeof setInterval>;
}

function interval(fn: () => void, ms: number): ReturnType<typeof setInterval> {
  const t = setInterval(fn, ms);
  if (typeof t === 'object' && t !== null && 'unref' in t) (t as { unref(): void }).unref();
  return t;
}

function safeFileName(id: string): string {
  return id.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
}

function mapSidecarStatus(
  state: 'ready' | 'degraded' | 'unavailable' | 'not-configured',
): DiagnosticsSnapshot['sidecars'][number]['status'] {
  switch (state) {
    case 'ready':
      return 'running';
    case 'degraded':
      return 'error';
    case 'unavailable':
      return 'stopped';
    case 'not-configured':
      return 'not-configured';
  }
}

async function fileSize(file: string): Promise<number> {
  try {
    return (await fs.stat(file)).size;
  } catch {
    return 0;
  }
}

async function directorySize(dir: string): Promise<number> {
  let total = 0;
  const stack = [dir];
  let visited = 0;
  while (stack.length > 0 && visited < 5_000) {
    const current = stack.pop()!;
    let entries: import('node:fs').Dirent[];
    try {
      entries = await fs.readdir(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      visited++;
      const abs = path.join(current, e.name);
      if (e.isDirectory()) stack.push(abs);
      else total += await fileSize(abs);
    }
  }
  return total;
}

/** Is `inner` the same folder as `outer` or inside it? */
function isWithin(outer: string, inner: string): boolean {
  const rel = path.relative(path.resolve(outer), path.resolve(inner));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}
