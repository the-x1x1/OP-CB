import type {
  GeoBounds,
  GeoPosition,
  JsonValue,
  TimeRange,
  WorldEvent,
  WorldObject,
  WorldQuery,
  WorldQueryResult,
  GeoRegion,
  SeverityClass,
  RasterOverlay,
  WorldGeometry,
} from '@opcb/world-model';
import type { ObjectDetailsAnswer, OverlayValueAnswer, ProviderManifest } from '@opcb/provider-sdk';
import type { SourceHealthEntry, ConnectionSnapshot } from '@opcb/source-health';
import type { StateChange, TrackPoint } from '@opcb/state-engine';
import type { LensDefinition, ResolvedMapProvider } from '@opcb/render-core';
import type { ViewLink } from './view-link.js';
import type { CollectionLookupAnswer, CollectionLookupRequest, ReferenceSearchAnswer } from './library-collection.js';
import type { LibraryShareStatus, PrivateAddAnswer, PrivateExportAnswer, PrivateStatus } from './private-folder.js';
import type {
  AiTestAnswer,
  AiTestRequest,
  CatalogAnswer,
  CatalogRequest,
  DataLocationInfo,
  DataMoveAnswer,
  GuideProgress,
  LibraryDownloadRequest,
  LibraryDownloadStatus,
  LibraryAskAnswer,
  LibraryAskRequest,
  LibraryFindAnswer,
  LibraryFindRequest,
  LibraryOpenRequest,
  LibrarySearchAnswer,
  LibraryShelf,
  LocalServiceId,
  MapDownloadRequest,
  MapDownloadStatus,
  LocalServiceStatus,
  MeshTestAnswer,
  MeshTestRequest,
  ModeState,
  OperatingMode,
  PrepRecord,
} from './command-center.js';

/**
 * @opcb/ipc-contract — the typed bridge between the OP-CB runtime (Electron
 * main process) and the React shell (renderer). Frozen with architecture-contract-v1.
 *
 * Rules (directive §76): every action is an allowlisted, typed request. There is no
 * generic execute/readFile/request. The renderer never receives raw secrets; it
 * receives capability results. The same interface is implemented in-process for
 * browser development and demo mode.
 */
export const IPC_CONTRACT_VERSION = 1;

/** The most keys one `history.readings` request may ask for. */
export const MAX_READING_KEYS = 32;

// ---- request/response catalogue ---------------------------------------------

/**
 * One point of `world.track`. Without `source` it is OP-CB's own record (history store
 * or the live tail); with it, the object's source supplied it on request for the selected
 * object, and `source` is the label to show ("adsb.lol history"). `predicted` marks a
 * computed future position (a satellite's orbit), never an observation.
 */
export interface WorldTrackPoint extends TrackPoint {
  source?: string;
  /** The licence line the source requires, shown with `source` ("… adsb.lol contributors (ODbL 1.0)"). */
  sourceAttribution?: string;
  predicted?: boolean;
}

/**
 * One source's answer about the selected object (provider-sdk object-details.ts), with the
 * provider it came from: `label` and `attribution` are shown with it.
 */
export interface WorldObjectDetails extends ObjectDetailsAnswer {
  providerId: string;
}

/**
 * What a drawn overlay's source says lies under it at one point (`overlays.valueAt`,
 * provider-sdk overlay-value.ts), with the overlay and provider it came from: `label` and
 * `attribution` are shown with the values.
 */
export interface OverlayValueResult extends OverlayValueAnswer {
  overlayId: string;
  providerId: string;
}

/** A shape from a file the operator dropped on the map (`geodata.read`): drawn for the session only. */
export interface GeodataShape {
  geometry: WorldGeometry;
  name?: string;
}

/** What `geodata.read` made of a dropped file. */
export interface GeodataReadResult {
  format?: 'geojson' | 'topojson' | 'kml' | 'kmz' | 'gpx';
  shapes: GeodataShape[];
  /** What was left out or could not be read, for the operator. */
  issues: string[];
}

/** The largest file `geodata.read` takes, before base64 (25 MiB). */
export const GEODATA_MAX_FILE_BYTES = 25 * 1024 * 1024;

/** The most overlays one `overlays.valueAt` asks about. */
export const MAX_OVERLAY_VALUE_OVERLAYS = 8;

/**
 * What is known of the selected aircraft's flight (`world.flight`, 2026-09-28): the airline
 * and aircraft type named from the bundled reference tables, and the planned route from a
 * route source (provider-sdk flight-route.ts). Every part is best effort and may be absent.
 */
export interface WorldFlightAirport {
  /** ICAO location indicator (`EGLL`), or the source's code when it has no ICAO one. */
  code: string;
  icao?: string;
  iata?: string;
  name?: string;
  city?: string;
  /** ISO 3166-1 alpha-2. */
  countryCode?: string;
  latitude?: number;
  longitude?: number;
  elevationM?: number;
  /**
   * Where the name and position came from: `route` — the route source's answer;
   * `reference` — OP-CB's bundled airports; absent — only the code is known.
   */
  describedBy?: 'route' | 'reference';
}

export interface WorldFlightRoute {
  /** Origin, any stops, destination — in order; at least two. */
  airports: WorldFlightAirport[];
  /** The route source's label ("adsb.lol routes"). */
  source: string;
  attribution?: string;
  /** The source's own check of the aircraft's position against the route, when it made one. */
  plausible?: boolean;
  /** What the operator must know about it: a schedule, not today's flight plan. */
  note: string;
}

export type WorldFlightRouteStatus =
  /** A route was found. */
  | 'found'
  /** The source answered and does not know this callsign. */
  | 'unknown'
  /** No source could be asked, or the lookup failed (offline, refused, timed out). */
  | 'unavailable'
  /** Not looked up: no callsign, or one shaped like a registration rather than an airline flight. */
  | 'not-applicable';

export interface WorldFlightInfo {
  objectId: string;
  /** The callsign as broadcast, normalised (upper-case, no spaces). */
  callsign?: string;
  /** From the callsign's three-letter ICAO designator, or the route source's airline code. */
  airline?: { icao: string; name?: string; iata?: string };
  /** The flight number to show: IATA style when the airline has an IATA code ("BA 123"), else the callsign's. */
  flightNumber?: string;
  /** The aircraft type designator's name from the bundled type table. */
  aircraftType?: { code: string; name: string };
  route?: WorldFlightRoute;
  routeStatus: WorldFlightRouteStatus;
  /** Credit for the bundled tables used for the airline, type and airport names, when any was. */
  referenceAttribution?: string;
}

export interface WorldChangedEvent extends StateChange {
  /** Full objects for added/updated ids that match the client's subscription. */
  objects: WorldObject[];
  /** Freshness updates for refreshed ids. */
  freshness: Array<{ id: string; freshness: WorldObject['freshness'] }>;
}

export interface WorldSubscription {
  objectTypes?: string[];
  bounds?: GeoBounds;
  /** Include objects outside bounds that are selected/pinned. */
  pinnedIds?: string[];
}

/**
 * `world.subscribe` with an optional page size. A whole-world snapshot is tens of thousands
 * of objects — ~30 MB of JSON — and received in one message it is one long task on the page
 * (~180 ms measured: the IPC copy and one parse). With `pageSize`, the answer carries at
 * most that many objects and a token; the rest are fetched a page at a time through
 * `world.subscribe.more`, so the page draws frames in between.
 */
export interface WorldSubscribeRequest extends WorldSubscription {
  pageSize?: number;
}

export interface WorldSubscribeResponse {
  snapshot: WorldObject[];
  /** Objects in the whole snapshot, all pages together. */
  count: number;
  /** Present when more pages follow. */
  more?: { token: string; remaining: number };
}

/** One further page of a paged snapshot. `done` on the last. */
export interface WorldSnapshotPage {
  snapshot: WorldObject[];
  done: boolean;
}

/** Observation history on disk, per object type (history-store `usage`). */
export interface HistoryUsage {
  bytes: number;
  partitions: number;
  /** The operator's cap (Settings → History), when there is one. */
  maxBytes?: number;
  byType: Array<{ objectType: string; bytes: number; rows: number; partitions: number }>;
  /** Observations not written since start because they repeated their object's last one. */
  skippedUnchanged: number;
}

export interface MapProviderList {
  basemaps: ResolvedMapProvider[];
  terrains: ResolvedMapProvider[];
  activeBasemapId: string;
  activeTerrainId: string;
}

export type TimelineMode = 'LIVE' | 'PAUSED' | 'REPLAY' | 'HISTORICAL';

export interface TimelineState {
  mode: TimelineMode;
  /** Current time cursor (UTC ISO). In LIVE mode equals now. */
  cursor: string;
  speed: 0.25 | 1 | 5 | 20 | 60 | 600 | 3600;
  /** Visible range of the timeline control. */
  range: TimeRange;
  /** Data availability windows per object type, from history. */
  availability: Array<{ objectType: string; ranges: TimeRange[] }>;
}

export interface SearchResult {
  kind: 'place' | 'object' | 'event' | 'command' | 'query';
  id: string;
  title: string;
  subtitle?: string;
  position?: GeoPosition;
  bounds?: GeoBounds;
  /**
   * For a place known only by its point: the map zoom that shows it whole (a country ~4, a
   * state ~6, a city ~10). Without it every such place was framed at city zoom.
   */
  zoom?: number;
  /** For 'query' results: the deterministic WorldQuery the text parsed into. */
  query?: WorldQuery;
  /**
   * Where the result came from (local index, live state, provider). `geocoder` (additive,
   * 2026-09-28): an online place search (`search.places`), shown with its attribution.
   */
  source: 'local-index' | 'world-state' | 'worldpack' | 'command' | 'parser' | 'geocoder';
  score: number;
}

/**
 * The answer to `search.places` (additive, 2026-09-28): places found by an online geocoder
 * (OpenStreetMap Nominatim, Photon as the fallback), asked in the main process on the
 * operator's explicit request — never per keystroke. `status` says why there are none:
 * `offline` (the gazetteer is all there is), `disabled` (switched off in Settings), `busy`
 * (the one-request-a-second budget is spoken for; try again), `unavailable` (the service
 * failed, or this build has no online search). `attribution` must be shown with the results.
 */
export interface PlaceSearchAnswer {
  status: 'ok' | 'offline' | 'disabled' | 'busy' | 'unavailable';
  /** Places only (`kind: 'place'`, `source: 'geocoder'`), best first. */
  results: SearchResult[];
  attribution: string;
  /** The service that answered. */
  service?: 'nominatim' | 'photon';
  /** For a status other than `ok`: what to tell the operator. */
  message?: string;
}

/**
 * A place near a point (`search.nearest`, additive, 2026-10-05): the offline reverse lookup
 * behind "What's here" — the built-in gazetteer and the bundled Natural Earth countries,
 * regions and cities, not an online service. `distanceM` and `bearingDeg` say where the point
 * is from the place (on the WGS84 ellipsoid): "23 km NNE of Hilo".
 */
export interface NearbyPlaceResult {
  id: string;
  name: string;
  kind: 'country' | 'region' | 'city' | 'island' | 'airport' | 'port' | 'poi';
  position: GeoPosition;
  /** ISO 3166-1 alpha-2, when known. */
  countryCode?: string;
  /** The first-level region a city lies in. */
  region?: string;
  distanceM: number;
  bearingDeg: number;
}

/**
 * A satellite above a place's horizon (`sky.overhead`, additive, 2026-10-05): where it is in the
 * sky from the place now, and whether the Sun lights it — worked out by the runtime from the
 * positions the satellite source propagated, nothing looked up.
 */
export interface SkySatellite {
  id: string;
  name: string;
  /** The satellite source's category (`satelliteCategory`: station, starlink, gnss, weather, …). */
  category?: string;
  /** Degrees clockwise from true north. */
  azimuthDeg: number;
  /** Degrees above the horizon. */
  elevationDeg: number;
  /** Straight-line distance from the place, metres. */
  rangeM: number;
  /** Height above the ellipsoid, metres. */
  altitudeM: number;
  /** Whether the Sun lights it (cylindrical shadow). Seen with the eye only when the sky is dark too. */
  sunlit: boolean;
}

export interface SkyOverheadAnswer {
  /** When the look angles are for (now). */
  at: string;
  observer: GeoPosition;
  /** How many are above the minimum elevation, the categories left out not counted (more than `satellites` when limited). */
  total: number;
  /** Of those, how many could be seen with the eye: sunlit, 10° up or more, the Sun 6° or more down. */
  visible: number;
  /**
   * Near enough to be above the horizon but left out: their positions, carried as far as they
   * go, are more than a minute behind now (the satellite source has stopped propagating).
   */
  stale: number;
  /** The Sun's altitude at the place, degrees (below −6: civil dusk is over). */
  sunElevationDeg: number;
  /** Highest first: those the request's filters keep, up to its limit. */
  satellites: SkySatellite[];
  /**
   * The aurora forecast at the place, when a source that forecasts it is on (additive,
   * 2026-10-16): the highest level of chance whose area holds the place — `swpc-aurora`'s
   * weather-alert areas, which carry `auroraChancePct`. Absent when no such area is held.
   */
  aurora?: SkyAurora;
  /**
   * (additive, 2026-10-20) The planetary K index now: one reading for the whole Earth from NOAA
   * SWPC, asked by the runtime itself while the Sky tab asks (runtime support/kp-index.ts).
   * Absent offline, before the first answer, or when the newest reading is over nine hours old.
   */
  kp?: SkyKp;
}

export interface SkyKp {
  /** 0–9. */
  kp: number;
  /** The start of the three hours it is for. */
  at: string;
  /** How old that is now. */
  ageMs: number;
  /** NOAA's geomagnetic storm level for it, from Kp 5 (G1) to 9 (G5). */
  storm?: 'G1' | 'G2' | 'G3' | 'G4' | 'G5';
  attribution: string;
}

export interface SkyAurora {
  /** The place is where the chance of aurora overhead is at least this, percent. */
  chancePct: number;
  /** …and below this, when a higher level exists and the place is outside its area. */
  belowPct?: number;
  /** The time the forecast is for. */
  forecastFor?: string;
  /** The source's credit. */
  attribution?: string;
}

/** One street-level picture near a point (`imagery.streetLevel`). */
export interface StreetLevelPicture {
  id: string;
  /** Where it was taken. */
  position: GeoPosition;
  /** Metres from the asked point. */
  distanceM: number;
  /** Which way the camera looked, degrees clockwise from north, when known. */
  headingDeg?: number;
  takenAt?: string;
  /** A small picture to show (https). */
  thumbUrl: string;
  /** The picture's page on its service, to open in the browser. */
  pageUrl: string;
  /** Its own licence (per picture: CC-BY-SA-4.0, etalab-2.0 …) and who took it. */
  license: string;
  author?: string;
  service: 'panoramax' | 'kartaview';
}

export interface StreetLevelAnswer {
  status: 'ok' | 'offline' | 'disabled' | 'busy' | 'unavailable';
  pictures: StreetLevelPicture[];
  /** The services' credit line. */
  attribution: string;
  message?: string;
}

export interface CollectionItem {
  id: string;
  kind: 'location' | 'object' | 'event' | 'watchzone' | 'note' | 'lens';
  title: string;
  createdAt: string;
  updatedAt: string;
  position?: GeoPosition;
  objectId?: string;
  eventId?: string;
  watchZoneId?: string;
  lensId?: string;
  note?: string;
  tags?: string[];
}

export interface Collection {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  items: CollectionItem[];
}

export interface WatchZone {
  id: string;
  name: string;
  geometry: GeoRegion;
  eventTypes: string[];
  minimumSeverity?: SeverityClass;
  notifications: { inApp: boolean; desktop: boolean };
  /**
   * Escalation: desktop notifications only from this severity up (in-app follows
   * `minimumSeverity`). A zone can list every advisory and still only reach the desktop for
   * warnings. Absent: the desktop gets what the zone raises.
   */
  desktopMinimumSeverity?: SeverityClass;
  /**
   * Local hours ("HH:MM", this machine's time zone) during which the zone does not interrupt:
   * no toast and no desktop notification for anything below SEVERE. Events are still raised
   * and listed in the feed. `start` after `end` spans midnight (22:00–07:00).
   */
  quietHours?: { start: string; end: string };
  enabled: boolean;
  createdAt: string;
}

export interface FeedItem {
  id: string;
  at: string;
  eventId?: string;
  objectId?: string;
  title: string;
  subtitle?: string;
  severity: SeverityClass;
  position?: GeoPosition;
  type: string;
  /** Recorded (demo) data is always labelled. */
  recorded?: boolean;
}

export interface WorldPackSummary {
  id: string;
  name: string;
  version: string;
  installedAt: string;
  sizeBytes: number;
  bounds: GeoBounds;
  contents: string[];
  status: 'active' | 'disabled' | 'invalid';
  message?: string;
  /** Who signed the pack's manifest (ADR-007 signing); absent from older hosts. */
  signature?: WorldPackSignatureSummary;
  /** When the pack was built and when its publisher says it goes out of date (manifest). */
  createdAt?: string;
  expiresAt?: string;
  /**
   * (additive, 2026-10-08) The data vault the pack lives on (an external drive, say), when it is
   * not in the app's own folder. While that vault is not connected the pack is listed `invalid`
   * with a message saying so — kept, never forgotten or deleted.
   */
  vault?: { id: string; label: string };
  /**
   * (additive, 2026-11-08) Where the pack's data comes from, as its manifest records it at build
   * time: each provider's credit and licence (config/licenses/providers.json). Settings shows the
   * credits under the pack. Absent from older hosts and from a pack whose manifest is unreadable.
   */
  sources?: Array<{ providerId: string; license: string; attribution: string }>;
}

/**
 * (additive, 2026-10-08) An operator-granted data folder outside the app's own — an external
 * SSD, typically (docs/cyberdeck/ARCHITECTURE.md). Identified by the marker file OP-CB writes
 * when it is added, never by its path: an unmounted drive's mount point is an empty folder on the
 * internal disk, and nothing is ever written there.
 *
 *  - `ready`      readable and writable, with room
 *  - `read-only`  readable; nothing is written (mounted read-only, or no permission)
 *  - `low-space`  readable; nothing new is written until there is room
 *  - `absent`     not there, or the folder is there without the marker (drive not mounted)
 *  - `foreign`    a different vault's marker is there (another drive mounted at that path)
 *  - `error`      could not be checked (I/O error, unreadable marker)
 */
/** A data vault as settings hold it; `id` is the one in the vault's marker file. */
export interface VaultSetting {
  id: string;
  label: string;
  path: string;
}

export interface VaultHealthSummary {
  id: string;
  label: string;
  path: string;
  state: 'ready' | 'read-only' | 'low-space' | 'absent' | 'foreign' | 'error';
  message: string;
  freeBytes?: number;
  totalBytes?: number;
  checkedAt: string;
}

/**
 * A pack's signature as the page shows it. `signed` verifies but the key is not one of the
 * operator's publishers; `trusted` is one of them; `unchecked` could not be verified by this
 * runtime; `invalid` was refused. The public key itself stays in the main process.
 */
export interface WorldPackSignatureSummary {
  status: 'unsigned' | 'signed' | 'trusted' | 'unchecked' | 'invalid';
  /** First 16 hex digits of the key's SHA-256. */
  keyId?: string;
  publisher?: string;
  reason?: string;
}

export interface WorldPackTrustSummary {
  /** Only packs signed by one of `publishers` are installed or used. */
  requireTrusted: boolean;
  publishers: Array<{ keyId: string; name: string; addedAt: string }>;
}

/**
 * (additive, 2026-10-08, docs/cyberdeck M5) This computer's power, as the OS reports it: Linux
 * sysfs for the battery level, the host's on-battery flag elsewhere. Read when asked.
 */
export interface PowerStatus {
  source: 'battery' | 'ac' | 'unknown';
  /** 0–100 across all batteries; absent when none reports it. */
  batteryPct?: number;
  charging?: boolean;
  /** No battery at all (a desktop, a virtual machine). */
  noBattery?: boolean;
}

/** (additive, 2026-10-08) What the field status strip needs from the host, beyond sources and vaults. */
export interface FieldHostStatus {
  power: PowerStatus;
  /** Free and total space on the drive holding the app's data (history, caches). */
  appDisk?: { freeBytes: number; totalBytes: number };
  /** When the computer last woke from sleep (ISO), if it has since the app started. */
  resumedAt?: string;
  at: string;
}

export interface OfflineStatus {
  connection: ConnectionSnapshot;
  packs: WorldPackSummary[];
  /** The operator's pack publishers (ADR-007 signing); absent from older hosts. */
  trust?: WorldPackTrustSummary;
  /** Which local capabilities are available right now. */
  capabilities: {
    localMap: boolean;
    localSearch: boolean;
    history: boolean;
    collections: boolean;
    localAircraft: boolean;
  };
  /** (additive, 2026-10-08) The operator's data vaults and their health; absent from older hosts. */
  vaults?: VaultHealthSummary[];
}

export interface DiagnosticsSnapshot {
  app: {
    version: string;
    channel: 'stable' | 'prerelease' | 'dev';
    commit: string;
    demoMode: boolean;
    startedAt: string;
  };
  runtime: { electron: string; chrome: string; node: string; platform: string; arch: string };
  providers: SourceHealthEntry[];
  database: {
    status: 'ok' | 'degraded' | 'error';
    backend: string;
    sizeBytes: number;
    partitions: number;
    message?: string;
  };
  offline: OfflineStatus;
  /**
   * What the page last reported (`diagnostics.renderer`). Before any report — the page has
   * not drawn yet, or this is a headless runtime — it says unknown rather than guessing.
   */
  renderer: { active: '2D' | '3D' | 'unknown'; gpu?: string; webgl2?: boolean; fps?: number };
  sidecars: Array<{
    id: string;
    status: 'not-configured' | 'stopped' | 'running' | 'error';
    version?: string;
    message?: string;
  }>;
  updater: UpdaterState;
  disk: { dataDir: string; usedBytes: number; freeBytes?: number };
  logs: { path: string; sizeBytes: number };
  /** Memory by process kind and its recent trend; absent where it is not measured (headless runtime). */
  memory?: MemorySnapshot;
}

/**
 * What the app's processes hold, as the operating system counts it (working set), and how
 * the total has moved: flat over hours is healthy, a steady climb is a leak.
 */
export interface MemorySnapshot {
  sampledAt: string;
  /** Megabytes per process kind (`Browser` is the main process, `Tab` the page, `GPU`…). */
  processes: Array<{ type: string; count: number; workingSetMB: number }>;
  totalMB: number;
  /** The main process's JavaScript heap in use. */
  mainHeapMB: number;
  /** Totals of the recent samples, oldest first (one every ten minutes). */
  history: Array<{ at: string; totalMB: number }>;
}

export interface UpdaterState {
  channel: 'stable' | 'prerelease';
  automatic: boolean;
  status: 'idle' | 'checking' | 'available' | 'downloading' | 'downloaded' | 'up-to-date' | 'error' | 'disabled';
  currentVersion: string;
  availableVersion?: string;
  signed: boolean;
  message?: string;
  lastCheckedAt?: string;
  /** (additive, 2026-10-20) Whether this installation installs updates itself; false for the .deb. */
  canInstall?: boolean;
}

export interface AppSettings {
  renderMode: '2D' | '3D' | 'AUTO';
  /** Set once the first-run welcome has been dismissed; persisted with the other settings. */
  firstRunCompleted: boolean;
  basemapId: string;
  terrainId: string;
  activeLensId: string;
  reducedMotion: boolean;
  textScale: number;
  updater: { automatic: boolean; prerelease: boolean };
  /**
   * Optional local services the operator supplies themselves. `go2rtcPath` is the
   * absolute path to a go2rtc binary the operator installed and verified; empty means
   * not configured, and RTSP cameras then fail with UNSUPPORTED_SCHEME rather than
   * anything being downloaded or started on their behalf (ADR-009).
   */
  cameras: { go2rtcPath: string };
  demoMode: boolean;
  privacy: { telemetry: false };
  providers: Record<string, { enabled: boolean }>;
  /**
   * Overview layers switched off in the lens rail, by the id of the category lens that
   * defines them (`aviation`, `space`, …). Stored as what is hidden, not what is shown, so a
   * category added in a later build is visible by default.
   */
  hiddenLayers: string[];
  /**
   * Map tiles kept on disk by the main process. `maxMB` caps it (least recently used tiles
   * go first); `preloadWorld` fetches the whole globe down to zoom 7 in the background —
   * off by default, because whether a basemap's terms allow bulk download is the operator's
   * decision, not the app's.
   */
  tileCache: { maxMB: number; preloadWorld: boolean };
  /**
   * Observation history on disk. Over `maxMB` the oldest partitions of anything not kept
   * indefinitely are deleted first — movement tracks and satellite passes, never
   * earthquakes, infrastructure or the operator's own records.
   */
  /**
   * `backend` (additive, 2026-10-05): how history is stored, read at start. Absent: DuckDB /
   * Parquet in the app (with NDJSON as the fallback when the native module cannot load);
   * `ndjson` is the way back. History written by the other one stays on disk; DuckDB reads
   * NDJSON-era files beside its own (docs/roadmap/DUCKDB-DEFAULT.md).
   */
  history: { maxMB: number; backend?: 'duckdb-parquet' | 'ndjson' };
  /**
   * The reference layer: faint country and state borders and their names (Natural Earth,
   * bundled). Both on by default; either can be switched off in Settings → Map.
   */
  reference: { borders: boolean; labels: boolean };
  /**
   * (additive, 2026-10-04) A Martin tile server as a 2D basemap (offline-basemaps B4): the
   * TileJSON URL of one of its sources in the Protomaps basemap schema, the one LAN host the
   * operator trusts, and the credit to show when the TileJSON states none. Absent or an
   * empty `url`: no Martin basemap is offered.
   */
  martin?: { url: string; trustedHost: string; attribution: string };
  /**
   * How the map is drawn. `graphics` is the GPU cost (render-core graphics.ts; Auto picks from
   * the GPU the app runs on). `visualStyle` is a full-screen look — night vision, thermal, a
   * CRT, noir — applied on the 3D globe as a post-process and approximated in 2D. `hud` is
   * the readout of the view centre, altitude and time in the corners. `dayNight` shades the
   * night side of the Earth from the Sun's real position. `models3d` (additive, 2026-09-28):
   * draw nearby aircraft and ships as 3D models when the globe is close in; absent means the
   * graphics quality decides (on for High and Balanced, off for Low — render-core graphics.ts).
   */
  display: {
    graphics: 'auto' | 'high' | 'balanced' | 'low';
    visualStyle: VisualStyleId;
    hud: boolean;
    dayNight: boolean;
    models3d?: boolean;
    /**
     * (additive, 2026-09-29) The one full-cover imagery layer drawn over the basemap — a
     * source's overlay that is not weather, such as NASA's daily true colour — by provider id;
     * absent, none. Chosen in the map's view bar: two such pictures over each other hid one
     * another, so only one is drawn at a time.
     */
    imagery?: string;
    /** (additive, 2026-10-05) The latitude and longitude grid over the map (G); absent means off. */
    grid?: boolean;
    /**
     * (additive, 2026-10-05) A grid reference in the HUD: with `mgrs` or `utm` the HUD adds a row
     * for the view centre in that form and gives the pointer's position (CUR) in it too, and the
     * selection's Position section adds it beside the coordinates. Absent or `none`: degrees only.
     */
    hudGrid?: 'none' | 'mgrs' | 'utm';
    /**
     * (additive, 2026-11-11) Contact sonar: a small north-up scope in the HUD's corner, the
     * objects round the selection (or the middle of the view) out to the range rings' outer
     * ring, with a sweep. Shown only with the HUD; absent means off.
     */
    hudSonar?: boolean;
    /**
     * (additive, 2026-10-08, docs/cyberdeck M5) How hard the app works — the name of the last
     * profile chosen; choosing one sets other settings, which the operator may change after.
     * `field`: Low graphics, the 2D map, the field status strip on, and sources on the internet
     * polled a third as often (the runtime reads this key for that). `balanced` (or absent):
     * Automatic graphics, normal polling. `docked`: High graphics, the 3D globe, normal polling.
     * Chosen by the operator only — never switched on battery by itself, and never slows or
     * stops a source on this computer.
     */
    profile?: 'field' | 'balanced' | 'docked';
    /** (additive, 2026-10-08) The compact field status strip under the top bar; absent means off. */
    fieldStatus?: boolean;
  };
  /**
   * (additive, 2026-09-28) Online place search (`search.places`): absent means on. Off, the
   * search box finds only objects, events and the built-in gazetteer, and nothing is sent.
   * `service` is asked first and the other only when it finds nothing or fails (default
   * Nominatim): Nominatim's policy asks that an application can be switched to another
   * service without a software update, and this is that switch.
   */
  search?: { online: boolean; service?: 'nominatim' | 'photon' };
  /**
   * (additive, 2026-10-05) Work offline: OP-CB asks nothing of the internet — sources on
   * the internet pause, map tiles come only from the tile cache, packs and the bundled world,
   * place search uses the built-in gazetteer, update checks wait. Sources on this computer or
   * the operator's own network keep running. Absent means off.
   */
  network?: {
    workOffline: boolean;
    /**
     * (additive, 2026-10-30) When the operator last chose a mode on the start screen or in the
     * Command Center (ISO). Absent: never chosen, and the start screen offers no default.
     */
    chosenAt?: string;
    /**
     * (additive, 2026-10-30) Hosts on the operator's own network approved for offline use, one
     * each (`localHostProblem` in command-center.ts): requests to them pass the offline gate.
     */
    localHosts?: string[];
  };
  /**
   * (additive, 2026-10-30) The operator's local services (command-center.ts): the port each is
   * asked on, on this computer only, and the model the AI test uses. Absent: the usual ports.
   */
  services?: {
    ports?: Partial<Record<LocalServiceId, number>>;
    aiModel?: string;
  };
  /**
   * (additive, 2026-10-08, docs/cyberdeck M6, ADR-014) The local read-only API for other programs
   * of this user on this computer (Formicaria): a Unix socket, Linux only, off unless turned on.
   * `ownPosition` separately allows it to answer with this computer's own GPS position.
   */
  localApi?: { enabled: boolean; ownPosition?: boolean };
  /**
   * (additive, 2026-10-08) Data vaults the operator added (Settings → Offline): folders outside
   * the app's own, usually on an external drive, that hold world packs. Settings, credentials,
   * history and indexes stay in the app's own folder. Absent: none.
   */
  storage?: { vaults: VaultSetting[] };
  /**
   * (additive, 2026-09-28) The operator's home view: set from the current view in Settings,
   * flown to with Home or Shift+H, and at start when `flyOnStart` is on (asked on the
   * welcome screen). Absent until set. OP-CB never looks up where the operator is.
   */
  home?: HomeSettings;
  /**
   * (additive, 2026-10-05) Satellite pass alerts: a notice `leadMinutes` before each listed
   * satellite rises over the home view — only for passes it can be seen with the eye when
   * `visibleOnly` — and a Windows notification too when `desktop`. Absent: none.
   */
  passAlerts?: PassAlertSettings;
}

export interface PassAlertSettings {
  /** The satellites to warn of: object id, and the name to say. At most 20. */
  satellites: Array<{ objectId: string; name: string }>;
  /** How long before it rises, minutes (1–60). */
  leadMinutes: number;
  visibleOnly: boolean;
  desktop: boolean;
}

export interface HomeSettings {
  /** The view to return to; null until the operator sets one. */
  view: HomeView | null;
  /** Fly there once the map has drawn its first frame. Off unless the operator turns it on. */
  flyOnStart: boolean;
}

/**
 * A place and a height to look at it from: the ground in the middle of the view when it
 * was set, the camera's altitude for the globe and the map's zoom for 2D, and the tilt and
 * heading it was seen with. A home set before these were kept has neither and is seen from
 * straight above, facing north.
 */
export interface HomeView {
  latitude: number;
  longitude: number;
  /** Camera altitude, metres (the globe). */
  altitudeM: number;
  /** Web-Mercator zoom (the 2D map). */
  zoom: number;
  /** The view's pitch (−90 straight down), when it was tilted. */
  pitchDegrees?: number;
  /** Which way the view faced, degrees clockwise from north, when not north. */
  headingDegrees?: number;
}

/** The visual styles (Settings → Map → Style, and the `V` key to cycle). */
export const VISUAL_STYLE_IDS = ['standard', 'night-vision', 'thermal', 'crt', 'noir'] as const;
export type VisualStyleId = (typeof VISUAL_STYLE_IDS)[number];

/**
 * One event type a watch zone can subscribe to, with whether this installation can
 * actually produce it. An unavailable type is still listed — with the reason — rather
 * than hidden, so a zone that would never fire cannot be created by accident and the
 * absence is explained instead of silent.
 */
export interface EventTypeInfo {
  type: string;
  label: string;
  available: boolean;
  unavailableReason?: string;
  /** Object types the producing rule consumes (empty for engine-internal events). */
  objectTypes: string[];
}

/** Human wording for each event type, used wherever one is offered or shown. */
export const EVENT_TYPE_LABELS: Readonly<Record<string, string>> = Object.freeze({
  earthquake: 'Earthquakes',
  'wildfire-cluster': 'Wildfire clusters',
  'weather-alert': 'Weather alerts',
  storm: 'Tropical cyclones',
  'air-quality': 'Unhealthy air',
  'reading-limit': 'A reading passes its limit',
  'aircraft-emergency': 'An aircraft broadcasts an emergency',
  'gnss-interference': 'Aircraft report degraded GPS',
  'distress-beacon': 'A distress beacon is heard (AIS-SART, MOB, EPIRB)',
  launch: 'Launches',
  'satellite-decay': 'Satellite decay',
  'watch-zone-entry': 'Something enters the zone',
  'source-status-change': 'A source changes state',
});

export interface CameraSourceInput {
  name: string;
  /** rtsp://, http(s):// (MJPEG/HLS/snapshot). Credentials in the URL are moved to secure storage by main. */
  url: string;
  position?: GeoPosition;
  headingDegrees?: number;
}

export interface CameraRegistration {
  cameraId: string;
  objectId: string;
  gateway: 'direct' | 'go2rtc';
}
/** How a registered camera's picture is doing, as its gateway last saw it (no URL, no host). */
export interface CameraPictureHealth {
  status: 'unknown' | 'ok' | 'degraded' | 'unavailable';
  lastSuccessAt?: string;
  lastErrorAt?: string;
  lastError?: { code: string; message: string };
}
/** One row of `camera.list`: what the interface may know about a registered camera — never its URL. */
export interface CameraListEntry {
  cameraId: string;
  name: string;
  objectId: string;
  gateway: string;
  /**
   * The picture's health. The object's own freshness badge says the registration is current
   * (the provider republishes it every poll); this says whether frames are being served — a
   * camera whose host times out read LIVE · High confidence on 2026-10-03 with no picture.
   */
  health?: CameraPictureHealth;
}
export interface CameraSnapshot {
  cameraId: string;
  /** When the image was taken, as far as it is known — see `capturedAtSource`. */
  capturedAt: string;
  /**
   * Where `capturedAt` comes from. `upstream`: the image host's own Last-Modified for this
   * image. `fetched`: the host published no capture time, so this is when OP-CB
   * fetched it, and the image may be older. Absent: a camera that produces the image on
   * request (a user's own camera), where the two are the same moment.
   */
  capturedAtSource?: 'upstream' | 'fetched';
  mimeType: string;
  bytes: Uint8Array;
}
export interface CameraStreamDescriptor {
  cameraId: string;
  /**
   * `mp4`: a short recorded clip the source replaces every few minutes (TfL JamCams), not a
   * continuous stream — the renderer loops it and says so (ADR-009 amendment 2026-09-23).
   * `snapshot-poll`: there is no video at all; `url` is the latest still.
   */
  kind: 'mjpeg' | 'hls' | 'webrtc' | 'mp4' | 'snapshot-poll';
  url: string;
  expiresAt?: string;
}

export interface WhatChangedResult {
  region: GeoRegion;
  time: TimeRange;
  newEvents: WorldEvent[];
  endedEvents: WorldEvent[];
  statusChanges: Array<{ objectId: string; from: string; to: string; at: string }>;
  countChanges: Array<{ objectType: string; before: number; after: number }>;
  newAlerts: WorldEvent[];
}

/**
 * One file in a connector-definition folder (ADR-013 amendment 2026-09-23, for phase
 * `source-health-ui`): its name (`bundled/<file>` for a shipped one), the id and connector
 * when it validated, whether that source is enabled, and why it was refused.
 */
export interface DefinitionFileEntry {
  file: string;
  id?: string;
  connector?: string;
  enabled: boolean;
  /** A shipped definition; its file cannot be edited or removed from the app. */
  bundled: boolean;
  /**
   * From an installed world pack's signed definition set (`pack/<id>/<file>`): loaded only
   * when `trusted` (signed by one of the operator's publishers); removed with the pack.
   */
  pack?: { id: string; name: string; trusted: boolean; publisher?: string };
  problems: string[];
  warnings: string[];
}

export interface DefinitionsListing {
  /** The operator's own folder (absolute), or null when this runtime has none (demo, tests). */
  folder: string | null;
  files: DefinitionFileEntry[];
}

/** What a reload changed: ids started, stopped, and restarted because their file changed. */
export interface DefinitionsReload extends DefinitionsListing {
  added: string[];
  removed: string[];
  restarted: string[];
}

/** A draft from one sample of a URL (the drafter `connector:add` uses), with the validator's verdict. */
export interface DefinitionDraft {
  definition: Record<string, JsonValue>;
  connector: string;
  notes: string[];
  todo: string[];
  validation: { ok: boolean; errors: string[]; warnings: string[] };
}

/**
 * The full request catalogue: channel → { request, response }.
 * Channel names are the allowlist enforced by the preload/main IPC layer.
 */
export interface WorldRequests {
  'app.info': {
    request: void;
    response: {
      version: string;
      channel: 'stable' | 'prerelease' | 'dev';
      commit: string;
      demoMode: boolean;
      platform: string;
    };
  };
  'app.openExternal': { request: { url: string }; response: { opened: boolean } };
  'settings.get': { request: void; response: AppSettings };
  'settings.set': { request: Partial<AppSettings>; response: AppSettings };
  /** Basemaps and terrain this installation can actually show, with availability resolved (ADR-008). */
  'map.providers.list': { request: void; response: MapProviderList };
  'events.types.list': { request: void; response: EventTypeInfo[] };

  'world.query': { request: WorldQuery; response: WorldQueryResult<WorldObject> };
  'world.get': { request: { objectId: string }; response: WorldObject | null };
  /**
   * `selected` (optional, additive, 2026-09-27): the operator has this object selected, so
   * the runtime may add what its source knows of it (provider-sdk object-track.ts) — an
   * aircraft's recent adsb.lol history, a satellite's next orbit — each point labelled.
   * Without it the answer is OP-CB's own track, as before.
   */
  'world.track': { request: { objectId: string; time?: TimeRange; selected?: boolean }; response: WorldTrackPoint[] };
  /**
   * Additive, 2026-09-27: what the sources of the selected object know about it beyond their
   * polls — a satellite's catalogue record, its next passes over `observer` (the point the
   * operator chose; without one, the centre of the last `world.viewport`). Asked for the
   * selected object only.
   */
  'world.details': {
    request: { objectId: string; observer?: { latitude: number; longitude: number } };
    response: WorldObjectDetails[];
  };
  /**
   * (additive, 2026-09-28) The selected aircraft's flight: airline, type, planned route. Null
   * when there is no such object or it is not an aircraft. The shell asks only for the object
   * the operator selected; the runtime asks a route source (provider-sdk flight-route.ts).
   */
  'world.flight': { request: { objectId: string }; response: WorldFlightInfo | null };
  'world.events': { request: WorldQuery; response: WorldQueryResult<WorldEvent> };
  'world.event': { request: { eventId: string }; response: WorldEvent | null };
  'world.subscribe': { request: WorldSubscribeRequest; response: WorldSubscribeResponse };
  /** The next page of the snapshot `token` names; NOT_FOUND once it has expired or been replaced. */
  'world.subscribe.more': { request: { token: string }; response: WorldSnapshotPage };
  'world.related': {
    request: { objectId?: string; eventId?: string };
    response: { objects: WorldObject[]; events: WorldEvent[] };
  };
  'world.whatChanged': { request: { region: GeoRegion; time: TimeRange }; response: WhatChangedResult };
  /** `center`: where the view is centred (a globe-wide view's bounds are the whole world). */
  'world.viewport': {
    request: { bounds: GeoBounds; zoom: number; center?: { latitude: number; longitude: number } };
    response: void;
  };

  'sources.list': { request: void; response: SourceHealthEntry[] };
  /** Raster overlays every running provider publishes (ADR-008 amendment 2026-09-23). */
  'overlays.list': { request: void; response: RasterOverlay[] };
  /**
   * Additive, 2026-10-15: what the sources of the overlays the shell is drawing say lies under
   * them at one point (What's here), in the order asked; an overlay whose source has nothing
   * there, cannot be asked, or is a network source while working offline is left out. At most
   * MAX_OVERLAY_VALUE_OVERLAYS overlays.
   */
  'overlays.valueAt': {
    request: { position: { latitude: number; longitude: number }; overlayIds: string[] };
    response: OverlayValueResult[];
  };
  /**
   * Additive, 2026-10-15: a file the operator dropped on the map (GeoJSON, TopoJSON, KML, KMZ or
   * GPX by its name), as shapes and names to draw for the session. The bytes come base64; at most
   * GEODATA_MAX_FILE_BYTES. Nothing in the file is followed or fetched, and nothing is kept.
   */
  'geodata.read': { request: { name: string; data: string }; response: GeodataReadResult };
  'sources.manifest': { request: { providerId: string }; response: ProviderManifest | null };
  'sources.setEnabled': { request: { providerId: string; enabled: boolean }; response: void };
  'sources.refresh': { request: { providerId: string }; response: void };
  'sources.connection': { request: void; response: ConnectionSnapshot };
  'sources.settings.get': { request: { providerId: string }; response: Record<string, JsonValue> };
  'sources.settings.set': { request: { providerId: string; settings: Record<string, JsonValue> }; response: void };
  /** The operator's definition folder and every definition file, accepted or refused (ADR-013). */
  'sources.definitions.list': { request: void; response: DefinitionsListing };
  /** Re-read the folders while providers run: removed files stop, new ones start, changed ones restart. */
  'sources.definitions.reload': { request: void; response: DefinitionsReload };
  /** Enable or disable the source a definition file declares (persisted like `sources.setEnabled`). */
  'sources.definitions.setEnabled': { request: { file: string; enabled: boolean }; response: DefinitionsListing };
  /** Open the operator's folder in the OS file manager (created if missing). */
  'sources.definitions.openFolder': { request: void; response: { opened: boolean; folder: string | null } };
  /** Fetch one sample of `url` (https, a public host) in the main process and draft a definition from it. */
  'sources.definitions.draft': { request: { url: string }; response: DefinitionDraft };
  /** Write a definition into the operator's folder, disabled; refuses an existing file or a taken id. */
  'sources.definitions.save': {
    request: { id: string; definition: Record<string, JsonValue> };
    response: { file: string; listing: DefinitionsReload };
  };

  'credentials.has': { request: { key: string }; response: { present: boolean } };
  'credentials.set': { request: { key: string; value: string }; response: void };
  'credentials.delete': { request: { key: string }; response: void };

  'history.query': { request: WorldQuery; response: WorldQueryResult<WorldObject> };
  'history.availability': {
    request: { objectTypes?: string[] };
    response: Array<{ objectType: string; ranges: TimeRange[] }>;
  };
  'history.usage': { request: void; response: HistoryUsage };
  /**
   * Every stored reading of up to `MAX_READING_KEYS` numeric payload keys of one object in
   * `time`, oldest first (the Readings section; telemetry R3). At most 20,000 rows, the newest;
   * `truncated` says when more were stored.
   */
  'history.readings': {
    request: { objectId: string; keys: string[]; time: TimeRange };
    response: { readings: Array<{ observedAt: string; values: Record<string, number> }>; truncated: boolean };
  };
  'timeline.get': { request: void; response: TimelineState };
  'timeline.set': {
    request: Partial<Pick<TimelineState, 'mode' | 'cursor' | 'speed' | 'range'>>;
    response: TimelineState;
  };

  'search.query': { request: { text: string; bias?: GeoPosition; limit?: number }; response: SearchResult[] };
  /** Places from an online geocoder (additive, 2026-09-28): see PlaceSearchAnswer. */
  'search.places': { request: { text: string; bias?: GeoPosition; limit?: number }; response: PlaceSearchAnswer };
  /**
   * (additive, 2026-10-20) Street-level pictures near a point, from open imagery services that
   * need no key (Panoramax; KartaView when that has nothing within reach), asked by the main
   * process on the operator's request from What's here — never while the map moves. Each
   * picture carries its own licence and author.
   */
  'imagery.streetLevel': {
    request: { position: GeoPosition; radiusM?: number; limit?: number };
    response: StreetLevelAnswer;
  };
  /** The places nearest a point, nearest first (additive, 2026-10-05): see NearbyPlaceResult. */
  'search.nearest': {
    request: {
      position: GeoPosition;
      /** Cities when not said. */
      kinds?: Array<'country' | 'region' | 'city' | 'airport' | 'port'>;
      /** 1–10, default 1. */
      limit?: number;
      maxDistanceM?: number;
    };
    response: NearbyPlaceResult[];
  };
  /** The satellites above a place's horizon now, highest first (additive, 2026-10-05): see SkyOverheadAnswer. */
  'sky.overhead': {
    request: {
      observer: GeoPosition;
      /** −5 to 90; 0 when not said. */
      minElevationDeg?: number;
      /** 1–500; 200 when not said. */
      limit?: number;
      /** `satelliteCategory` values left out before anything is counted or cut (e.g. `starlink`). */
      excludeCategories?: string[];
      /** Only those that could be seen with the eye. */
      visibleOnly?: boolean;
    };
    response: SkyOverheadAnswer;
  };
  'lenses.list': { request: void; response: LensDefinition[] };
  'lenses.save': { request: LensDefinition; response: LensDefinition[] };
  'lenses.delete': { request: { id: string }; response: LensDefinition[] };

  'collections.list': { request: void; response: Collection[] };
  'collections.save': { request: Collection; response: Collection[] };
  'collections.delete': { request: { id: string }; response: Collection[] };
  /**
   * A collection to a file. `format` (additive, 2026-10-05): `json` (the default) is the
   * OP-CB collection file, everything in it; `gpx`, `kml` and `geojson` write its places —
   * the operator's own always, a collected object only while its sources allow export — and
   * say how many went out and how many were left out.
   */
  'collections.export': {
    request: { id: string; format?: 'json' | 'gpx' | 'kml' | 'geojson' };
    response: { path: string; places?: number; skipped?: number } | { cancelled: true };
  };
  'collections.import': { request: void; response: { imported: Collection | null; issues: string[] } };

  'watchzones.list': { request: void; response: WatchZone[] };
  'watchzones.save': { request: WatchZone; response: WatchZone[] };
  'watchzones.delete': { request: { id: string }; response: WatchZone[] };
  /**
   * Every zone to a file other tools draw (additive, 2026-10-05): KML (Google Earth, ATAK) or
   * GeoJSON (QGIS). A circle goes out as a polygon (GeoJSON also keeps its centre and radius);
   * an admin region without bounds has no outline and is counted in `skipped`.
   */
  'watchzones.export': {
    request: { format: 'kml' | 'geojson' };
    response: { path: string; zones: number; skipped: number } | { cancelled: true };
  };
  /**
   * Shapes from a KML or GeoJSON file (additive, 2026-10-05), read as zone drafts — a name and
   * an outline each — for the interface to save with the event types it chooses; nothing is
   * saved here. `issues` says what was left out (points, lines, shapes across 180°), or
   * `cancelled`.
   */
  'watchzones.import': {
    request: void;
    response: { zones: Array<{ name: string; geometry: GeoRegion }>; issues: string[] };
  };

  'feed.recent': { request: { limit?: number; minimumSeverity?: SeverityClass }; response: FeedItem[] };

  /**
   * (additive, 2026-10-30, the Command Center) The operating mode: `mode.state` reads it,
   * `mode.choose` sets it — the start screen's choice and the Command Center's switch, without a
   * restart. Cached data is kept either way.
   */
  'mode.state': { request: void; response: ModeState };
  'mode.choose': { request: { mode: OperatingMode }; response: ModeState };
  /** (additive, 2026-10-30) The operator's local services, asked now on this computer (loopback). */
  'services.status': { request: void; response: LocalServiceStatus[] };
  /** (additive, 2026-10-30) A local service's own page in the browser; the address is built in main. */
  'services.open': { request: { id: LocalServiceId; path?: string }; response: { opened: boolean } };
  /** (additive, 2026-10-30) Full-text search of one book in the operator's offline library. */
  'library.search': { request: { book: string; pattern: string }; response: LibrarySearchAnswer };
  /** (additive, 2026-10-30) One test message from the operator's Meshtastic radio, on their press. */
  'mesh.sendTest': { request: MeshTestRequest; response: MeshTestAnswer };
  /** (additive, 2026-10-30) The offline inference test: one prompt to one local model. */
  'ai.test': { request: AiTestRequest; response: AiTestAnswer };
  /** (additive, 2026-10-30) Guided setup progress (guides.json). */
  'guides.list': { request: void; response: GuideProgress[] };
  'guides.save': { request: GuideProgress; response: GuideProgress[] };
  'guides.reset': { request: { id: string }; response: GuideProgress[] };
  /** (additive, 2026-10-30) The preparedness inventory (preparedness.json, this computer only). */
  'prep.list': { request: void; response: PrepRecord[] };
  'prep.save': { request: PrepRecord; response: PrepRecord[] };
  'prep.delete': { request: { id: string }; response: PrepRecord[] };
  /** A file the operator chooses: CSV (a checklist to print) or JSON (a backup to import later). */
  'prep.export': {
    request: { format: 'csv' | 'json' };
    response: { path: string; records: number } | { cancelled: true };
  };

  /**
   * (additive, 2026-10-30) Offline maps downloaded in the app (runtime support/map-download.ts):
   * `plan` reads the newest Protomaps build's directories and says the exact size; `start`
   * downloads what was planned into a world pack; `status` is polled while it runs.
   */
  'maps.download.plan': { request: MapDownloadRequest; response: MapDownloadStatus };
  'maps.download.start': { request: void; response: MapDownloadStatus };
  'maps.download.status': { request: void; response: MapDownloadStatus };
  'maps.download.cancel': { request: void; response: MapDownloadStatus };

  /**
   * (additive, 2026-10-30) Where all of OP-CB's data lives (main data-location.ts): read it,
   * move it to a folder the operator picks (from the next start), go back to the usual folder,
   * restart to apply. Only the desktop app moves anything.
   */
  'data.location': { request: void; response: DataLocationInfo };
  'data.moveTo': { request: void; response: DataMoveAnswer };
  'data.useUsual': { request: void; response: DataMoveAnswer };
  'data.restart': { request: void; response: { restarting: boolean } };

  /**
   * (additive, 2026-10-30) The built-in library: ZIM files OP-CB reads itself (runtime
   * support/zim-library.ts), the Kiwix catalogue and downloads into the library folder, and the
   * public-domain emergency references. `library.open` is the desktop's (a reader window, or the
   * system's PDF viewer).
   */
  'library.shelf': { request: void; response: LibraryShelf };
  'library.find': { request: LibraryFindRequest; response: LibraryFindAnswer };
  /** (additive, 2026-12-03, ADR-015) A question answered by the local model from library pages only. */
  'library.ask': { request: LibraryAskRequest; response: LibraryAskAnswer };
  'library.open': { request: LibraryOpenRequest; response: { opened: boolean; message?: string } };
  'library.catalog': { request: CatalogRequest; response: CatalogAnswer };
  'library.download.start': { request: LibraryDownloadRequest; response: LibraryDownloadStatus };
  'library.download.status': { request: void; response: LibraryDownloadStatus };
  'library.download.cancel': { request: void; response: LibraryDownloadStatus };
  'library.collection.lookup': { request: CollectionLookupRequest; response: CollectionLookupAnswer };
  'library.references.search': { request: { query: string }; response: ReferenceSearchAnswer };
  'library.share.status': { request: void; response: LibraryShareStatus };
  'library.share.start': { request: { minutes: number }; response: LibraryShareStatus };
  'library.share.stop': { request: void; response: LibraryShareStatus };
  'private.status': { request: void; response: PrivateStatus };
  'private.setup': { request: { passphrase: string }; response: PrivateStatus };
  'private.unlock': { request: { passphrase: string }; response: PrivateStatus };
  'private.lock': { request: void; response: PrivateStatus };
  'private.changePassphrase': { request: { current: string; next: string }; response: PrivateStatus };
  'private.add': { request: void; response: PrivateAddAnswer };
  'private.export': { request: { id: string }; response: PrivateExportAnswer };
  'private.remove': { request: { id: string }; response: PrivateStatus };

  'offline.status': { request: void; response: OfflineStatus };
  /** (additive, 2026-10-08) Power and disk headroom for the field status strip (docs/cyberdeck M5). */
  'field.status': { request: void; response: FieldHostStatus };
  'offline.installPack': { request: void; response: { installed: WorldPackSummary | null; issues: string[] } };
  'offline.removePack': { request: { id: string }; response: OfflineStatus };
  'offline.setPackEnabled': { request: { id: string; enabled: boolean }; response: OfflineStatus };
  /** Trust whoever signed an installed pack. */
  'offline.trustPublisher': { request: { packId: string; name: string }; response: OfflineStatus };
  /** Add a publisher from the `.worldpack-pub` key file they handed out (a file picker). */
  'offline.importPublisher': {
    request: void;
    response: { status: OfflineStatus; added: string | null; issues: string[] };
  };
  'offline.removePublisher': { request: { keyId: string }; response: OfflineStatus };
  'offline.setRequireTrusted': { request: { required: boolean }; response: OfflineStatus };
  /**
   * (additive, 2026-10-08) Data vaults. `addVault` asks for a folder (the OS folder dialog in
   * main), marks it as a vault — or adopts the vault already there — and adds it to settings;
   * `removeVault` stops using one and leaves its files alone; `installPackTo` installs a pack
   * file the operator picks onto a vault that is connected and writable.
   */
  'offline.addVault': { request: void; response: { status: OfflineStatus; added: string | null; issues: string[] } };
  'offline.removeVault': { request: { id: string }; response: OfflineStatus };
  'offline.installPackTo': {
    request: { vaultId: string };
    response: { installed: WorldPackSummary | null; issues: string[] };
  };

  'export.objects': {
    /** `kml` (additive, 2026-10-05): objects with a position as placemarks, for Google Earth and ATAK. */
    request: { query: WorldQuery; format: 'geojson' | 'json' | 'csv' | 'kml' };
    response: { path: string; skippedProviders: string[] } | { cancelled: true };
  };
  /**
   * One object's recorded track over `time` to a file the operator picks (roadmap 0.4: history
   * export): a GeoJSON LineString with each point's time, or CSV rows. Only when every source
   * of the track allows export; otherwise `refused` names them and nothing is written.
   */
  /**
   * One object's readings of `keys` over `time` to a CSV file the operator picks (one row per
   * observation, one column per key), under the same export rule as `export.track`.
   */
  'export.readings': {
    request: { objectId: string; keys: string[]; time: TimeRange };
    response: { path: string; rows: number } | { cancelled: true } | { refused: string[] };
  };
  'export.track': {
    /** `gpx` and `kml` (additive, 2026-10-05): a GPX track with timed points, a KML line. */
    request: { objectId: string; time: TimeRange; format: 'geojson' | 'csv' | 'gpx' | 'kml' };
    response: { path: string; points: number } | { cancelled: true } | { refused: string[] };
  };
  /**
   * The measure tool's line (additive, 2026-10-05): the operator's own points, 2–500 of them,
   * as a GPX route, a KML line (a polygon when `closed`) or GeoJSON. Nothing from a source is in
   * it, so no data policy applies.
   */
  'export.line': {
    request: {
      points: Array<{ latitude: number; longitude: number }>;
      closed?: boolean;
      name?: string;
      format: 'gpx' | 'kml' | 'geojson';
    };
    response: { path: string; points: number } | { cancelled: true };
  };

  'camera.register': { request: CameraSourceInput; response: CameraRegistration };
  'camera.snapshot': { request: { cameraId: string }; response: CameraSnapshot };
  'camera.stream': { request: { cameraId: string }; response: CameraStreamDescriptor };
  'camera.unregister': { request: { cameraId: string }; response: void };
  'camera.list': { request: void; response: CameraListEntry[] };

  'diagnostics.get': { request: void; response: DiagnosticsSnapshot };
  'diagnostics.export': { request: void; response: { path: string; redacted: true } | { cancelled: true } };
  /**
   * (2026-10-12) A test notification, so the operator can see that notifications reach them
   * before a real one is due: the in-app toast is always raised; `desktop` says whether the
   * host showed an operating-system notification too (false in the browser demo, and on a
   * desktop without notification support).
   */
  'notifications.test': { request: void; response: { inApp: true; desktop: boolean } };
  /**
   * (additive, 2026-10-20) The link the app was started with, once: a link that arrives
   * before the window is up waits here (view-link.ts). Null when there is none.
   */
  'link.take': { request: void; response: ViewLink | null };
  /** (additive, 2026-10-20) The link for a view, put on the clipboard by the host. */
  'link.copy': { request: { link: ViewLink }; response: { url: string; copied: boolean } };
  /** The page telling the runtime what it draws with, for Diagnostics and the exported bundle. */
  'diagnostics.renderer': {
    request: { active: '2D' | '3D'; webgl2: boolean; gpu?: string; fps?: number };
    response: void;
  };

  'updater.state': { request: void; response: UpdaterState };
  'updater.check': { request: void; response: UpdaterState };
  'updater.install': { request: void; response: UpdaterState };

  /** The desktop's disk tile cache (apps/desktop/src/main/tile-cache.ts). */
  'tiles.status': { request: void; response: TileCacheStatus };
  'tiles.clear': { request: void; response: TileCacheStatus };
  /** The camera settled here: fetch the next levels of this source's tiles for it. */
  'tiles.prefetch': { request: { sourceId: string; bounds: GeoBounds; zoom: number }; response: void };
  /**
   * (additive, 2026-10-05) Save a picture of the map: main captures the window's pixels within
   * `rect` (CSS pixels, the map's box; the whole window without it), asks where to save it,
   * and writes a PNG. Nothing leaves the computer.
   */
  'view.capture': {
    request: { rect?: { x: number; y: number; width: number; height: number } };
    response: { path: string; width: number; height: number } | { cancelled: true };
  };
}

/**
 * The disk tile cache, as Settings shows it. `available` is false where there is none — the
 * browser demo, or a development build served over http.
 */
export interface TileCacheStatus {
  available: boolean;
  bytes: number;
  tiles: number;
  maxBytes: number;
  preload: { state: 'off' | 'running' | 'done' | 'stopped'; done: number; total: number; message?: string };
}

export type RequestChannel = keyof WorldRequests;
export type RequestOf<C extends RequestChannel> = WorldRequests[C]['request'];
export type ResponseOf<C extends RequestChannel> = WorldRequests[C]['response'];

/** Events pushed from the runtime to the shell. */
export interface WorldEvents {
  'world.changed': WorldChangedEvent;
  'sources.changed': { entries: SourceHealthEntry[]; connection: ConnectionSnapshot };
  /** The full overlay list whenever a provider's overlays appear, change or go away. */
  'overlays.changed': { overlays: RasterOverlay[] };
  'connection.changed': ConnectionSnapshot;
  'timeline.changed': TimelineState;
  'feed.item': FeedItem;
  notification: {
    id: string;
    title: string;
    body: string;
    severity: SeverityClass;
    eventId?: string;
    watchZoneId?: string;
  };
  'updater.changed': UpdaterState;
  'offline.changed': OfflineStatus;
  /** (additive, 2026-10-08) Power source changed, or the computer woke from sleep. */
  'field.changed': FieldHostStatus;
  'settings.changed': AppSettings;
  'lenses.changed': LensDefinition[];
  /** (additive, 2026-10-20) A opcb:// link was opened from outside the app (view-link.ts). */
  'link.opened': ViewLink;
}

export type EventChannel = keyof WorldEvents;

export const REQUEST_CHANNELS: readonly RequestChannel[] = Object.freeze([
  'app.info',
  'app.openExternal',
  'settings.get',
  'settings.set',
  'map.providers.list',
  'events.types.list',
  'world.query',
  'world.get',
  'world.track',
  'world.details',
  'world.flight',
  'world.events',
  'world.event',
  'world.subscribe',
  'world.subscribe.more',
  'world.related',
  'world.whatChanged',
  'world.viewport',
  'sources.list',
  'sources.manifest',
  'sources.setEnabled',
  'sources.refresh',
  'sources.connection',
  'sources.settings.get',
  'sources.settings.set',
  'sources.definitions.list',
  'sources.definitions.reload',
  'sources.definitions.setEnabled',
  'sources.definitions.openFolder',
  'sources.definitions.draft',
  'sources.definitions.save',
  'overlays.list',
  'overlays.valueAt',
  'geodata.read',
  'credentials.has',
  'credentials.set',
  'credentials.delete',
  'history.query',
  'history.availability',
  'history.usage',
  'history.readings',
  'timeline.get',
  'timeline.set',
  'search.query',
  'search.places',
  'imagery.streetLevel',
  'search.nearest',
  'sky.overhead',
  'lenses.list',
  'lenses.save',
  'lenses.delete',
  'collections.list',
  'collections.save',
  'collections.delete',
  'collections.export',
  'collections.import',
  'watchzones.list',
  'watchzones.save',
  'watchzones.delete',
  'watchzones.export',
  'watchzones.import',
  'feed.recent',
  'mode.state',
  'mode.choose',
  'services.status',
  'services.open',
  'library.search',
  'mesh.sendTest',
  'ai.test',
  'guides.list',
  'guides.save',
  'guides.reset',
  'prep.list',
  'prep.save',
  'prep.delete',
  'prep.export',
  'maps.download.plan',
  'maps.download.start',
  'maps.download.status',
  'maps.download.cancel',
  'data.location',
  'data.moveTo',
  'data.useUsual',
  'data.restart',
  'library.shelf',
  'library.find',
  'library.ask',
  'library.open',
  'library.catalog',
  'library.download.start',
  'library.download.status',
  'library.download.cancel',
  'library.collection.lookup',
  'library.references.search',
  'library.share.status',
  'library.share.start',
  'library.share.stop',
  'private.status',
  'private.setup',
  'private.unlock',
  'private.lock',
  'private.changePassphrase',
  'private.add',
  'private.export',
  'private.remove',
  'offline.status',
  'field.status',
  'offline.installPack',
  'offline.removePack',
  'offline.setPackEnabled',
  'offline.trustPublisher',
  'offline.importPublisher',
  'offline.removePublisher',
  'offline.setRequireTrusted',
  'offline.addVault',
  'offline.removeVault',
  'offline.installPackTo',
  'export.objects',
  'export.track',
  'export.readings',
  'export.line',
  'camera.register',
  'camera.snapshot',
  'camera.stream',
  'camera.unregister',
  'camera.list',
  'diagnostics.get',
  'diagnostics.export',
  'diagnostics.renderer',
  'notifications.test',
  'link.take',
  'link.copy',
  'updater.state',
  'updater.check',
  'updater.install',
  'tiles.status',
  'tiles.clear',
  'tiles.prefetch',
  'view.capture',
]);

export const EVENT_CHANNELS: readonly EventChannel[] = Object.freeze([
  'world.changed',
  'sources.changed',
  'overlays.changed',
  'connection.changed',
  'timeline.changed',
  'feed.item',
  'notification',
  'updater.changed',
  'offline.changed',
  'field.changed',
  'settings.changed',
  'lenses.changed',
  'link.opened',
]);

/** Channel names as they appear on the wire (namespaced to avoid collisions with Electron internals). */
export const IPC_PREFIX = 'opcb:';
export function wireChannel(channel: RequestChannel | EventChannel): string {
  return `${IPC_PREFIX}${channel}`;
}

/**
 * WorldClient — what the shell consumes. Implemented by the preload bridge
 * (Electron) and by an in-process runtime client (browser dev, demo, tests).
 */
export interface WorldClient {
  readonly contractVersion: number;
  request<C extends RequestChannel>(channel: C, request: RequestOf<C>): Promise<ResponseOf<C>>;
  on<E extends EventChannel>(event: E, listener: (payload: WorldEvents[E]) => void): () => void;
}

/** Bridge shape exposed on `window.opcb` by the preload script. */
export interface WorldBridge extends WorldClient {
  readonly platform: string;
}

declare global {
  interface Window {
    opcb?: WorldBridge;
  }
}

/** Structured IPC error transferred to the renderer (never includes stack traces or secrets). */
export interface IpcError {
  code: 'INVALID_REQUEST' | 'NOT_FOUND' | 'DENIED' | 'UNAVAILABLE' | 'INTERNAL' | 'CANCELLED';
  message: string;
  channel: string;
}

export function isIpcError(v: unknown): v is IpcError {
  return typeof v === 'object' && v !== null && 'code' in v && 'channel' in v && 'message' in v;
}

export * from './command-center.js';
export * from './library-collection.js';
export * from './private-folder.js';
export * from './local-api.js';
export * from './view-link.js';
