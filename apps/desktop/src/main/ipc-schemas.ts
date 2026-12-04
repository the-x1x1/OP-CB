import {
  s,
  boundsSchema,
  positionSchema,
  regionSchema,
  timeRangeSchema,
  worldQuerySchema,
  type Schema,
} from '@opcb/world-model';
import {
  GEODATA_MAX_FILE_BYTES,
  LOCAL_SERVICE_IDS,
  MAX_OVERLAY_VALUE_OVERLAYS,
  MAX_READING_KEYS,
  readGuideProgress,
  readCollectionLookupRequest,
  readReferenceSearchRequest,
  readShareStartRequest,
  readPassphraseChange,
  readPassphraseRequest,
  readPrivateId,
  readLibraryDownloadRequest,
  readLibraryAskRequest,
  readLibraryOpenRequest,
  readPrepRecord,
} from '@opcb/ipc-contract';
import type {
  RequestChannel,
  RequestOf,
  Collection,
  WatchZone,
  CameraSourceInput,
  WorldSubscribeRequest,
  TimelineState,
} from '@opcb/ipc-contract';
import type { LensDefinition, RenderingRule } from '@opcb/render-core';
import { appSettingsPatchSchema } from '@opcb/config';

/**
 * One request schema per IPC channel. The mapped type makes the catalogue
 * exhaustive: adding a channel to the contract without a schema here is a compile
 * error, and the router refuses any channel that is not in this map at runtime.
 *
 * Limits are deliberate: every string has a max length, every array a max size, so
 * a compromised renderer cannot make main allocate unboundedly.
 */
export type RequestSchemas = { readonly [C in RequestChannel]: Schema<RequestOf<C>> };

/** `void` requests: the renderer sends `undefined`; `null` is tolerated for JSON transports. */
const voidSchema: Schema<void> = {
  kind: 'void',
  parse: (value, path = '') =>
    value === undefined || value === null
      ? { ok: true, value: undefined }
      : { ok: false, issues: [{ path, message: 'expected no payload' }] },
};

/** A request read by the contract's own reader (command-center.ts): it is the record, or refused whole. */
function fromReader<T>(read: (value: unknown) => T | undefined, what: string): Schema<T> {
  return {
    kind: 'object',
    parse: (value, path = '') => {
      const v = read(value);
      return v === undefined ? { ok: false, issues: [{ path, message: `not a ${what}` }] } : { ok: true, value: v };
    },
  } as Schema<T>;
}

const id = s.string({ min: 1, max: 512 });
const shortId = s.string({ min: 1, max: 128, pattern: /^[a-zA-Z0-9][a-zA-Z0-9._:-]*$/ });
/** A data vault's id: the 128-bit random id in its marker file (packages/offline vault.ts). */
const vaultId = s.string({ min: 32, max: 32, pattern: /^[0-9a-f]{32}$/ });
/** "HH:MM", 24-hour. */
const clockTime = s.string({ min: 5, max: 5, pattern: /^([01]\d|2[0-3]):[0-5]\d$/ });
const providerId = s.string({ min: 1, max: 64, pattern: /^[a-z0-9][a-z0-9-]*$/ });
const iso = s.string({ min: 20, max: 40, pattern: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/ });
const objectType = s.string({ min: 1, max: 64, pattern: /^[a-z0-9][a-z0-9-]*$/ });
const severity = s.enum(['INFO', 'MINOR', 'MODERATE', 'SEVERE', 'EXTREME'] as const);
const credentialKey = s.string({ min: 1, max: 128, pattern: /^[a-z0-9][a-z0-9._-]*$/i });
const httpsUrl = s.refine(s.string({ min: 8, max: 2048 }), (v) => {
  let u: URL;
  try {
    u = new URL(v);
  } catch {
    return 'invalid url';
  }
  if (u.protocol !== 'https:') return 'only https urls may be opened';
  if (u.username || u.password) return 'credentials in url are not allowed';
  return undefined;
});
const cameraUrl = s.refine(s.string({ min: 8, max: 2048 }), (v) => {
  let u: URL;
  try {
    u = new URL(v);
  } catch {
    return 'invalid url';
  }
  return ['rtsp:', 'rtsps:', 'http:', 'https:'].includes(u.protocol)
    ? undefined
    : 'camera urls must be rtsp(s):// or http(s)://';
});

const lodMode = s.enum(['hidden', 'density', 'points', 'markers', 'icons'] as const);
const lodBand = s.object({ global: lodMode, continental: lodMode, regional: lodMode, local: lodMode });
const renderingRuleSchema = s.object({
  objectTypes: s.array(objectType, { max: 64 }),
  lod: lodBand,
  styleClass: s.string({ min: 1, max: 64, pattern: /^[a-z0-9][a-z0-9-]*$/ }),
  icon: s.optional(s.string({ min: 1, max: 64, pattern: /^[a-z0-9][a-z0-9-]*$/ })),
  sizeBy: s.optional(
    s.object({
      property: s.string({ min: 1, max: 128 }),
      min: s.number(),
      max: s.number(),
      scale: s.tuple([s.number({ min: 0, max: 512 }), s.number({ min: 0, max: 512 })]),
    }),
  ),
  colorBy: s.optional(
    s.object({
      property: s.string({ min: 1, max: 128 }),
      bands: s.array(s.object({ upTo: s.number(), suffix: s.string({ min: 1, max: 32 }) }), { max: 32 }),
    }),
  ),
  basePriority: s.number({ min: 0, max: 1000 }),
  densityCellDeg: s.optional(
    s.object({
      global: s.optional(s.number({ min: 0.01, max: 90 })),
      continental: s.optional(s.number({ min: 0.01, max: 90 })),
      regional: s.optional(s.number({ min: 0.01, max: 90 })),
      local: s.optional(s.number({ min: 0.01, max: 90 })),
    }),
  ),
  clusterPx: s.optional(s.number({ min: 0, max: 512 })),
}) as unknown as Schema<RenderingRule>;

export const lensDefinitionSchema = s.object(
  {
    id: shortId,
    name: s.string({ min: 1, max: 100 }),
    description: s.optional(s.string({ max: 500 })),
    objectTypes: s.array(objectType, { max: 64 }),
    eventTypes: s.array(objectType, { max: 64 }),
    providerPreferences: s.optional(s.array(providerId, { max: 64 })),
    renderingRules: s.array(renderingRuleSchema, { max: 64 }),
    visiblePanels: s.array(s.string({ min: 1, max: 32 }), { max: 16 }),
    builtIn: s.optional(s.boolean()),
  },
  { strict: true },
) as unknown as Schema<LensDefinition>;

const collectionItemSchema = s.object(
  {
    id: shortId,
    kind: s.enum(['location', 'object', 'event', 'watchzone', 'note', 'lens'] as const),
    title: s.string({ min: 1, max: 200 }),
    createdAt: iso,
    updatedAt: iso,
    position: s.optional(positionSchema),
    objectId: s.optional(id),
    eventId: s.optional(id),
    watchZoneId: s.optional(shortId),
    lensId: s.optional(shortId),
    note: s.optional(s.string({ max: 10_000 })),
    tags: s.optional(s.array(s.string({ min: 1, max: 64 }), { max: 32 })),
  },
  { strict: true },
);

export const collectionSchema = s.object(
  {
    id: shortId,
    name: s.string({ min: 1, max: 200 }),
    createdAt: iso,
    updatedAt: iso,
    items: s.array(collectionItemSchema, { max: 10_000 }),
  },
  { strict: true },
) as unknown as Schema<Collection>;

export const watchZoneSchema = s.object(
  {
    id: shortId,
    name: s.string({ min: 1, max: 200 }),
    geometry: regionSchema,
    eventTypes: s.array(objectType, { max: 64 }),
    minimumSeverity: s.optional(severity),
    desktopMinimumSeverity: s.optional(severity),
    notifications: s.object({ inApp: s.boolean(), desktop: s.boolean() }),
    quietHours: s.optional(s.object({ start: clockTime, end: clockTime }, { strict: true })),
    enabled: s.boolean(),
    createdAt: iso,
  },
  { strict: true },
) as unknown as Schema<WatchZone>;

const subscriptionSchema = s.object(
  {
    objectTypes: s.optional(s.array(objectType, { max: 64 })),
    bounds: s.optional(boundsSchema),
    pinnedIds: s.optional(s.array(id, { max: 1000 })),
    pageSize: s.optional(s.number({ min: 100, max: 100_000, integer: true })),
  },
  { strict: true },
) as unknown as Schema<WorldSubscribeRequest>;

const cameraSourceSchema = s.object(
  {
    name: s.string({ min: 1, max: 200 }),
    url: cameraUrl,
    position: s.optional(positionSchema),
    headingDegrees: s.optional(s.number({ min: 0, max: 360 })),
  },
  { strict: true },
) as unknown as Schema<CameraSourceInput>;

const timelinePatchSchema = s.object(
  {
    mode: s.optional(s.enum(['LIVE', 'PAUSED', 'REPLAY', 'HISTORICAL'] as const)),
    cursor: s.optional(iso),
    speed: s.optional(s.enum([0.25, 1, 5, 20, 60, 600, 3600] as const)),
    range: s.optional(timeRangeSchema),
  },
  { strict: true },
) as unknown as Schema<Partial<Pick<TimelineState, 'mode' | 'cursor' | 'speed' | 'range'>>>;

const objectIdRequest = s.object({ objectId: id }, { strict: true });
const eventIdRequest = s.object({ eventId: id }, { strict: true });
const idRequest = s.object({ id: shortId }, { strict: true });
const providerRequest = s.object({ providerId }, { strict: true });
const cameraIdRequest = s.object({ cameraId: shortId }, { strict: true });
/**
 * A definition file name as `sources.definitions.list` gives it: `bundled/` for shipped
 * ones, `pack/<pack id>/` for a world pack's signed set, bare for the operator's folder.
 */
const definitionFile = s.string({
  min: 6,
  max: 300,
  pattern: /^(bundled\/|pack\/[a-z0-9][a-z0-9-]{1,63}\/)?[A-Za-z0-9][A-Za-z0-9._-]*\.json$/,
});
const jsonSettings = s.record(s.json({ maxDepth: 8 }), { keyPattern: /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/, max: 128 });

export const REQUEST_SCHEMAS: RequestSchemas = {
  'app.info': voidSchema,
  'app.openExternal': s.object({ url: httpsUrl }, { strict: true }),
  'settings.get': voidSchema,
  'settings.set': appSettingsPatchSchema,
  'map.providers.list': voidSchema,
  'events.types.list': voidSchema,

  'world.query': worldQuerySchema,
  'world.get': objectIdRequest,
  'world.track': s.object(
    { objectId: id, time: s.optional(timeRangeSchema), selected: s.optional(s.boolean()) },
    { strict: true },
  ) as Schema<RequestOf<'world.track'>>,
  'world.details': s.object(
    {
      objectId: id,
      observer: s.optional(
        s.object(
          { latitude: s.number({ min: -90, max: 90 }), longitude: s.number({ min: -180, max: 180 }) },
          { strict: true },
        ),
      ),
    },
    { strict: true },
  ) as Schema<RequestOf<'world.details'>>,
  'world.flight': objectIdRequest,
  'world.events': worldQuerySchema,
  'world.event': eventIdRequest,
  'world.subscribe': subscriptionSchema,
  'world.subscribe.more': s.object(
    { token: s.string({ min: 1, max: 64, pattern: /^[A-Za-z0-9_-]+$/ }) },
    { strict: true },
  ) as Schema<RequestOf<'world.subscribe.more'>>,
  'world.related': s.object({ objectId: s.optional(id), eventId: s.optional(id) }, { strict: true }) as Schema<
    RequestOf<'world.related'>
  >,
  'world.whatChanged': s.object({ region: regionSchema, time: timeRangeSchema }, { strict: true }) as Schema<
    RequestOf<'world.whatChanged'>
  >,
  'world.viewport': s.object(
    {
      bounds: boundsSchema,
      zoom: s.number({ min: 0, max: 30 }),
      center: s.optional(
        s.object(
          { latitude: s.number({ min: -90, max: 90 }), longitude: s.number({ min: -180, max: 180 }) },
          { strict: true },
        ),
      ),
    },
    { strict: true },
  ) as Schema<RequestOf<'world.viewport'>>,

  'sources.list': voidSchema,
  'overlays.list': voidSchema,
  'geodata.read': s.object(
    {
      name: s.string({ min: 1, max: 256 }),
      // base64 of at most GEODATA_MAX_FILE_BYTES (4 characters per 3 bytes, padded).
      data: s.string({ min: 0, max: Math.ceil(GEODATA_MAX_FILE_BYTES / 3) * 4 }),
    },
    { strict: true },
  ) as Schema<RequestOf<'geodata.read'>>,
  'overlays.valueAt': s.object(
    {
      position: s.object(
        { latitude: s.number({ min: -90, max: 90 }), longitude: s.number({ min: -180, max: 180 }) },
        { strict: true },
      ),
      overlayIds: s.array(shortId, { max: MAX_OVERLAY_VALUE_OVERLAYS }),
    },
    { strict: true },
  ) as Schema<RequestOf<'overlays.valueAt'>>,
  'sources.manifest': providerRequest,
  'sources.setEnabled': s.object({ providerId, enabled: s.boolean() }, { strict: true }),
  'sources.refresh': providerRequest,
  'sources.connection': voidSchema,
  'sources.settings.get': providerRequest,
  'sources.settings.set': s.object({ providerId, settings: jsonSettings }, { strict: true }),
  'sources.definitions.list': voidSchema,
  'sources.definitions.reload': voidSchema,
  'sources.definitions.setEnabled': s.object({ file: definitionFile, enabled: s.boolean() }, { strict: true }),
  'sources.definitions.openFolder': voidSchema,
  'sources.definitions.draft': s.object({ url: httpsUrl }, { strict: true }),
  'sources.definitions.save': s.object(
    { id: providerId, definition: s.record(s.json({ maxDepth: 16 }), { max: 64 }) },
    { strict: true },
  ) as Schema<RequestOf<'sources.definitions.save'>>,

  'credentials.has': s.object({ key: credentialKey }, { strict: true }),
  'credentials.set': s.object({ key: credentialKey, value: s.string({ min: 1, max: 4096 }) }, { strict: true }),
  'credentials.delete': s.object({ key: credentialKey }, { strict: true }),

  'history.query': worldQuerySchema,
  'history.availability': s.object(
    { objectTypes: s.optional(s.array(objectType, { max: 64 })) },
    { strict: true },
  ) as Schema<RequestOf<'history.availability'>>,
  'history.usage': voidSchema,
  'history.readings': s.object(
    {
      objectId: id,
      keys: s.array(s.string({ min: 1, max: 64 }), { min: 1, max: MAX_READING_KEYS }),
      time: timeRangeSchema,
    },
    { strict: true },
  ) as Schema<RequestOf<'history.readings'>>,
  'diagnostics.renderer': s.object(
    {
      active: s.enum(['2D', '3D'] as const),
      webgl2: s.boolean(),
      gpu: s.optional(s.string({ max: 256 })),
      fps: s.optional(s.number({ min: 0, max: 1000 })),
    },
    { strict: true },
  ) as Schema<RequestOf<'diagnostics.renderer'>>,
  'timeline.get': voidSchema,
  'timeline.set': timelinePatchSchema,

  'search.query': s.object(
    {
      text: s.string({ max: 500 }),
      bias: s.optional(positionSchema),
      limit: s.optional(s.number({ min: 1, max: 200, integer: true })),
    },
    { strict: true },
  ) as Schema<RequestOf<'search.query'>>,
  // One explicit request per search (Enter), never per keystroke: a short text, a bias, a small limit.
  'imagery.streetLevel': s.object(
    {
      position: s.object(
        { latitude: s.number({ min: -90, max: 90 }), longitude: s.number({ min: -180, max: 180 }) },
        { strict: true },
      ),
      radiusM: s.optional(s.number({ min: 10, max: 2000 })),
      limit: s.optional(s.number({ min: 1, max: 12 })),
    },
    { strict: true },
  ) as Schema<RequestOf<'imagery.streetLevel'>>,
  'search.places': s.object(
    {
      text: s.string({ max: 200 }),
      bias: s.optional(positionSchema),
      limit: s.optional(s.number({ min: 1, max: 10, integer: true })),
    },
    { strict: true },
  ) as Schema<RequestOf<'search.places'>>,
  'search.nearest': s.object(
    {
      position: positionSchema,
      kinds: s.optional(s.array(s.enum(['country', 'region', 'city', 'airport', 'port'] as const), { max: 5 })),
      limit: s.optional(s.number({ min: 1, max: 10, integer: true })),
      maxDistanceM: s.optional(s.number({ min: 0, max: 20_100_000 })),
    },
    { strict: true },
  ) as Schema<RequestOf<'search.nearest'>>,
  'sky.overhead': s.object(
    {
      observer: positionSchema,
      minElevationDeg: s.optional(s.number({ min: -5, max: 90 })),
      limit: s.optional(s.number({ min: 1, max: 500, integer: true })),
      excludeCategories: s.optional(s.array(s.string({ max: 40 }), { max: 20 })),
      visibleOnly: s.optional(s.boolean()),
    },
    { strict: true },
  ) as Schema<RequestOf<'sky.overhead'>>,
  'lenses.list': voidSchema,
  'lenses.save': lensDefinitionSchema,
  'lenses.delete': idRequest,

  'collections.list': voidSchema,
  'collections.save': collectionSchema,
  'collections.delete': idRequest,
  'collections.export': s.object(
    { id: shortId, format: s.optional(s.enum(['json', 'gpx', 'kml', 'geojson'] as const)) },
    { strict: true },
  ) as Schema<RequestOf<'collections.export'>>,
  'collections.import': voidSchema,

  'watchzones.list': voidSchema,
  'watchzones.save': watchZoneSchema,
  'watchzones.delete': idRequest,
  'watchzones.export': s.object({ format: s.enum(['kml', 'geojson'] as const) }, { strict: true }) as Schema<
    RequestOf<'watchzones.export'>
  >,
  'watchzones.import': voidSchema,

  'feed.recent': s.object(
    { limit: s.optional(s.number({ min: 1, max: 500, integer: true })), minimumSeverity: s.optional(severity) },
    { strict: true },
  ) as Schema<RequestOf<'feed.recent'>>,

  'mode.state': voidSchema,
  'mode.choose': s.object({ mode: s.enum(['online', 'offline'] as const) }, { strict: true }),
  'services.status': voidSchema,
  'services.open': s.object(
    {
      id: s.enum(LOCAL_SERVICE_IDS as readonly ['ollama', 'kiwix', 'kolibri']),
      path: s.optional(s.string({ min: 9, max: 1000 })),
    },
    { strict: true },
  ) as Schema<RequestOf<'services.open'>>,
  'library.search': s.object(
    {
      book: s.string({ min: 1, max: 200, pattern: /^[A-Za-z0-9][A-Za-z0-9._-]*$/ }),
      pattern: s.string({ min: 1, max: 200 }),
    },
    { strict: true },
  ),
  'mesh.sendTest': s.object(
    { to: s.string({ min: 9, max: 9, pattern: /^![0-9a-f]{8}$/ }), text: s.string({ min: 1, max: 200 }) },
    { strict: true },
  ),
  'ai.test': s.object(
    {
      model: s.string({ min: 1, max: 200, pattern: /^[a-zA-Z0-9][a-zA-Z0-9._:/-]*$/ }),
      prompt: s.string({ min: 1, max: 2000 }),
    },
    { strict: true },
  ),
  'guides.list': voidSchema,
  'guides.save': fromReader(readGuideProgress, 'guide progress record'),
  'guides.reset': s.object({ id: s.string({ min: 1, max: 64, pattern: /^[a-z0-9][a-z0-9-]*$/ }) }, { strict: true }),
  'prep.list': voidSchema,
  'prep.save': fromReader(readPrepRecord, 'preparedness record'),
  'prep.delete': s.object({ id: s.string({ min: 1, max: 64, pattern: /^[a-z0-9][a-z0-9-]*$/ }) }, { strict: true }),
  'prep.export': s.object({ format: s.enum(['csv', 'json'] as const) }, { strict: true }),
  'maps.download.plan': s.object(
    {
      kind: s.enum(['extract', 'planet'] as const),
      worldMaxZoom: s.number({ min: 0, max: 15, integer: true }),
      maxZoom: s.number({ min: 0, max: 15, integer: true }),
      bounds: s.optional(boundsSchema),
      name: s.optional(s.string({ min: 1, max: 60 })),
      vaultId: s.optional(vaultId),
    },
    { strict: true },
  ) as Schema<RequestOf<'maps.download.plan'>>,
  'maps.download.start': voidSchema,
  'maps.download.status': voidSchema,
  'maps.download.cancel': voidSchema,
  'data.location': voidSchema,
  'data.moveTo': voidSchema,
  'data.useUsual': voidSchema,
  'data.restart': voidSchema,
  'library.shelf': voidSchema,
  'library.find': s.object(
    {
      query: s.string({ min: 1, max: 200 }),
      bookId: s.optional(s.string({ min: 1, max: 64, pattern: /^[0-9a-z-]+$/ })),
      limit: s.optional(s.number({ min: 1, max: 50, integer: true })),
      withText: s.optional(s.boolean()),
    },
    { strict: true },
  ) as Schema<RequestOf<'library.find'>>,
  'library.ask': fromReader(readLibraryAskRequest, 'library question'),
  'library.open': fromReader(readLibraryOpenRequest, 'library request'),
  'library.catalog': s.object(
    {
      query: s.optional(s.string({ min: 0, max: 200 })),
      name: s.optional(s.string({ min: 1, max: 200, pattern: /^[A-Za-z0-9][A-Za-z0-9._-]*$/ })),
      language: s.optional(s.string({ min: 2, max: 40, pattern: /^[a-z]{2,3}(,[a-z]{2,3})*$/ })),
      count: s.optional(s.number({ min: 1, max: 100, integer: true })),
    },
    { strict: true },
  ) as Schema<RequestOf<'library.catalog'>>,
  'library.download.start': fromReader(readLibraryDownloadRequest, 'library download request'),
  'library.download.status': voidSchema,
  'library.download.cancel': voidSchema,
  'library.collection.lookup': fromReader(readCollectionLookupRequest, 'collection lookup request'),
  'library.references.search': fromReader(readReferenceSearchRequest, 'reference search'),
  'library.share.status': voidSchema,
  'library.share.start': fromReader(readShareStartRequest, 'share request'),
  'library.share.stop': voidSchema,
  'private.status': voidSchema,
  'private.setup': fromReader(readPassphraseRequest, 'passphrase request'),
  'private.unlock': fromReader(readPassphraseRequest, 'passphrase request'),
  'private.lock': voidSchema,
  'private.changePassphrase': fromReader(readPassphraseChange, 'passphrase change'),
  'private.add': voidSchema,
  'private.export': fromReader(readPrivateId, 'private file request'),
  'private.remove': fromReader(readPrivateId, 'private file request'),
  'offline.status': voidSchema,
  'field.status': voidSchema,
  'offline.installPack': voidSchema,
  'offline.removePack': idRequest,
  'offline.setPackEnabled': s.object({ id: shortId, enabled: s.boolean() }, { strict: true }),
  'offline.trustPublisher': s.object(
    { packId: shortId, name: s.string({ min: 0, max: 80 }) },
    { strict: true },
  ) as Schema<RequestOf<'offline.trustPublisher'>>,
  'offline.importPublisher': voidSchema,
  'offline.removePublisher': s.object(
    { keyId: s.string({ min: 16, max: 16, pattern: /^[0-9a-f]{16}$/ }) },
    { strict: true },
  ),
  'offline.setRequireTrusted': s.object({ required: s.boolean() }, { strict: true }),
  'offline.addVault': voidSchema,
  'offline.removeVault': s.object({ id: vaultId }, { strict: true }),
  'offline.installPackTo': s.object({ vaultId }, { strict: true }),

  'export.objects': s.object(
    { query: worldQuerySchema, format: s.enum(['geojson', 'json', 'csv', 'kml'] as const) },
    { strict: true },
  ),
  'export.readings': s.object(
    {
      objectId: id,
      keys: s.array(s.string({ min: 1, max: 64 }), { min: 1, max: MAX_READING_KEYS }),
      time: timeRangeSchema,
    },
    { strict: true },
  ),
  'export.track': s.object(
    { objectId: id, time: timeRangeSchema, format: s.enum(['geojson', 'csv', 'gpx', 'kml'] as const) },
    { strict: true },
  ),
  'export.line': s.object(
    {
      points: s.array(
        s.object(
          { latitude: s.number({ min: -90, max: 90 }), longitude: s.number({ min: -180, max: 180 }) },
          { strict: true },
        ),
        { min: 2, max: 500 },
      ),
      closed: s.optional(s.boolean()),
      name: s.optional(s.string({ max: 200 })),
      format: s.enum(['gpx', 'kml', 'geojson'] as const),
    },
    { strict: true },
  ) as Schema<RequestOf<'export.line'>>,

  'camera.register': cameraSourceSchema,
  'camera.snapshot': cameraIdRequest,
  'camera.stream': cameraIdRequest,
  'camera.unregister': cameraIdRequest,
  'camera.list': voidSchema,

  'diagnostics.get': voidSchema,
  'diagnostics.export': voidSchema,
  'notifications.test': voidSchema,
  'link.take': voidSchema,
  'link.copy': s.object(
    {
      link: s.object(
        {
          latitude: s.number({ min: -90, max: 90 }),
          longitude: s.number({ min: -180, max: 180 }),
          zoom: s.optional(s.number({ min: 0, max: 22 })),
          altitudeM: s.optional(s.number({ min: 1, max: 50_000_000 })),
          mode: s.optional(s.enum(['2D', '3D'] as const)),
          lensId: s.optional(shortId),
          show: s.optional(s.array(shortId, { max: 32 })),
          hide: s.optional(s.array(shortId, { max: 32 })),
          select: s.optional(s.string({ min: 1, max: 128 })),
        },
        { strict: true },
      ),
    },
    { strict: true },
  ) as Schema<RequestOf<'link.copy'>>,

  'updater.state': voidSchema,
  'updater.check': voidSchema,
  'updater.install': voidSchema,

  'tiles.status': voidSchema,
  'tiles.clear': voidSchema,
  'tiles.prefetch': s.object(
    { sourceId: providerId, bounds: boundsSchema, zoom: s.number({ min: 0, max: 30 }) },
    { strict: true },
  ) as Schema<RequestOf<'tiles.prefetch'>>,
  'view.capture': s.object(
    {
      rect: s.optional(
        s.object(
          {
            x: s.number({ min: 0, max: 20_000 }),
            y: s.number({ min: 0, max: 20_000 }),
            width: s.number({ min: 1, max: 20_000 }),
            height: s.number({ min: 1, max: 20_000 }),
          },
          { strict: true },
        ),
      ),
    },
    { strict: true },
  ) as Schema<RequestOf<'view.capture'>>,
};

export function schemaFor(channel: string): Schema<unknown> | undefined {
  return Object.prototype.hasOwnProperty.call(REQUEST_SCHEMAS, channel)
    ? (REQUEST_SCHEMAS[channel as RequestChannel] as Schema<unknown>)
    : undefined;
}
