import type { GeodataRead } from './support/geodata-import.js';
import type { Clock, GeoPosition, SeverityClass } from '@opcb/world-model';
import type { LocalHardwareScan } from './support/local-hardware.js';
import type { Logger, LoggerHub, CredentialResolver } from '@opcb/core';
import type { DataDirs, SettingsStore } from '@opcb/config';
import type { WorldProvider } from '@opcb/provider-sdk';
import type { DiagnosticsSnapshot } from '@opcb/ipc-contract';
import type { NetworkSignal } from '@opcb/offline';
import type { SpawnFn } from '@opcb/camera-gateway';
import type { AutoUpdaterLike } from '@opcb/updater';
import type { ProviderRegistryOptions } from '@opcb/providers';

/**
 * Everything the runtime needs from its shell. The desktop main process supplies the
 * real implementations; browser/demo/test callers can leave almost all of it out.
 */

/** Credential storage. Reads are for the network layer only — `credentials.get` is never an IPC channel. */
export interface RuntimeCredentialStore extends CredentialResolver {
  has(key: string): Promise<boolean>;
  set(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
  onChange?(listener: (key: string) => void): () => void;
}

export type FileChoice = { path: string } | { cancelled: true };

/**
 * HostBridge — capabilities that genuinely need the desktop shell: native dialogs, the
 * OS browser, OS notifications and app paths. The runtime calls it; the in-process
 * implementation answers `{ cancelled: true }` so every handler still returns a valid
 * contract response in the browser and in tests.
 */
export interface HostBridge {
  pickOpenFile(opts: { title: string; filters?: Array<{ name: string; extensions: string[] }> }): Promise<FileChoice>;
  pickSaveFile(opts: {
    title: string;
    defaultPath?: string;
    filters?: Array<{ name: string; extensions: string[] }>;
  }): Promise<FileChoice>;
  openExternal(url: string): Promise<boolean>;
  /**
   * An operating-system notification: a watch zone's, when the zone asks for one on the
   * desktop. The only way the runtime raises one; `severity` INFO is shown without a sound.
   * (2026-10-12) May answer whether one was shown (`false`: no support on this host); a host
   * that answers nothing is taken as having shown it.
   */
  showNotification(notification: { title: string; body: string; severity?: SeverityClass }): boolean | void;
  appPaths(): { downloads?: string };
  /** (2026-10-08) The OS folder dialog, for a data vault. Hosts without one cannot add vaults. */
  pickFolder?(opts: { title: string }): Promise<FileChoice>;
  /** (2026-10-20) Text onto the system clipboard (a view's link). False: this host has none. */
  copyText?(text: string): boolean;
}

/** The browser / in-process HostBridge: no dialogs, no shell, nothing silently written anywhere. */
export const inProcessHostBridge: HostBridge = {
  pickOpenFile: async () => ({ cancelled: true }),
  pickSaveFile: async () => ({ cancelled: true }),
  openExternal: async () => false,
  showNotification: () => false,
  appPaths: () => ({}),
};

export interface WorldRuntimeDeps {
  /** userData layout. Defaults to `dataDirs(<os tmp>/opcb-runtime)` only when `dataDir` is also absent. */
  dirs?: DataDirs;
  /** Convenience alternative to `dirs`. */
  dataDir?: string;
  settings?: SettingsStore;
  credentials?: RuntimeCredentialStore;
  logger?: Logger;
  loggerHub?: LoggerHub;

  version?: string;
  commit?: string;
  channel?: 'stable' | 'prerelease' | 'dev';
  platform?: string;

  /** Fixture-backed providers, `provenance.origin: 'recorded'`, `app.info.demoMode === true`. */
  demo?: boolean;

  clock?: Clock;
  host?: HostBridge;
  /** OS connectivity signal. Defaults to "always online"; the desktop passes Electron's `net`. */
  network?: NetworkSignal;
  /**
   * Map tile sources with tiles in the desktop's disk cache (apps/desktop/src/main/
   * tile-cache.ts), so that offline `map.providers.list` keeps them selectable. Absent: none.
   */
  cachedTileSources?: () => Promise<readonly string[]>;
  /**
   * Where the renderer reads an installed world pack's PMTiles basemap: the desktop serves the
   * newest pack's archive at this address (apps/desktop/src/main/pack-basemap.ts). Absent: the
   * offline vector basemaps are listed but have nothing to read.
   */
  offlineBasemapUrl?: string;
  fetchImpl?: typeof fetch;
  /**
   * The fetch for downloads into the library (Kiwix books, the emergency references). The
   * desktop passes Electron's `net.fetch`, which asks as the browser does: the first screen test
   * (2026-10-30) found cdc.gov answering 403 and irp.fas.org a challenge page to Node's fetch,
   * while the same addresses give a browser the PDF. Absent: `fetchImpl`.
   */
  downloadFetchImpl?: typeof fetch;
  /** Child-process spawner for the optional go2rtc sidecar (tests pass a fake; nothing else spawns). */
  spawnImpl?: SpawnFn;
  webSocketImpl?: typeof WebSocket;
  /** MQTT socket factory (tests pass a fake broker; the runtime uses node:net / node:tls). */
  mqttConnect?: (opts: { host: string; port: number; tls: boolean }) => import('node:net').Socket;

  /**
   * Reads a dropped file off the main thread (main's worker, geodata-worker.ts): a large file
   * read in the main process held the whole app while it was read. When the reader fails to
   * run (not when the file is bad: that is an answer), the file is read in-process.
   */
  geodataReader?: (name: string, bytes: Uint8Array) => Promise<GeodataRead>;
  /**
   * Directory of bundled read-only data granted to filesystem-transport providers
   * (e.g. the seed airports GeoJSON). Without it those providers report an error
   * instead of silently serving nothing.
   */
  resourcesDir?: string;
  /**
   * The Natural Earth label file the map draws place names from (`reference/labels.json`).
   * When given, its countries and ~4,500 states and provinces are searchable by name.
   */
  referenceLabelsPath?: string;
  /**
   * The Natural Earth populated places the app ships for search (`reference/places.json`,
   * not drawn): about 7,300 cities and towns. Read with the label file; either may be absent.
   */
  referencePlacesPath?: string;
  /** Per-provider overrides of the granted directory. */
  localGrants?: Record<string, string>;

  /** Registry options, or an explicit provider list (tests, demo). */
  providers?: ProviderRegistryOptions;
  providerInstances?: WorldProvider[];
  /** Provider ids to register but leave disabled regardless of `enabledByDefault`. */
  disabledProviders?: string[];

  /** World-state sweep interval (default 15 s). */
  sweepIntervalMs?: number;
  /** World-state flush batching delay (default 250 ms). */
  flushDelayMs?: number;
  /** History retention sweep interval (default 15 min). */
  retentionIntervalMs?: number;
  /** Longest a source's health update waits before `sources.changed` carries it (default 5 s). */
  sourcesUpdateThrottleMs?: number;
  /** Delay before the first retention sweep after start (default 2 min). */
  firstRetentionDelayMs?: number;
  historyBackend?: 'ndjson' | 'duckdb-parquet';
  /** Disable the provider polling scheduler; tests drive `sources.refresh`. */
  manualScheduling?: boolean;
  /** Skip the reachability probe (offline tests, demo). */
  disableReachabilityProbe?: boolean;
  /**
   * Tests only: let a data vault sit on the same drive as the app's own data. In the app a vault
   * must be on another drive — that is what stops an empty mount point on the internal disk from
   * being marked as one (packages/offline vault.ts initVault).
   */
  vaultsOnAppDrive?: boolean;
  /**
   * Radio hardware on this computer for Diagnostics (support/local-hardware.ts). Defaults to the
   * sysfs scan on Linux and nothing elsewhere; tests pass a fixed scan.
   */
  hardwareScan?: () => Promise<LocalHardwareScan>;
  /**
   * Library folders of other OP-CBs on drives plugged in, whose books are read too
   * (support/other-libraries.ts); default the drives of this computer, tests pass their own.
   */
  otherLibraries?: () => Promise<string[]>;
  /** Where the local API's socket goes (ADR-014); default `$XDG_RUNTIME_DIR/opcb/api.sock`. */
  localApiSocket?: string;
  /** Tests: where `/sys` is for the battery read (support/power.ts); default the real one. */
  powerSysRoot?: string;

  /** electron-updater stand-in. Defaults to the inert updater (status `disabled`). */
  updater?: AutoUpdaterLike;
  /** Build trust inputs for the update policy. */
  build?: { signed: boolean; packaged: boolean };

  /** Renderer / runtime facts for diagnostics; the desktop fills these from Electron. */
  rendererInfo?: () => DiagnosticsSnapshot['renderer'];
  runtimeInfo?: () => DiagnosticsSnapshot['runtime'];
  /** Process memory and its trend (the desktop samples Electron's app metrics). */
  memoryInfo?: () => DiagnosticsSnapshot['memory'];

  /** Search bias when the caller gives none (last viewport centre). */
  defaultSearchBias?: GeoPosition;
}
