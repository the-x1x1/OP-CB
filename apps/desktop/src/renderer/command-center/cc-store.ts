import type {
  AiTestAnswer,
  LibraryAskAnswer,
  CatalogAnswer,
  CatalogRequest,
  CollectionLookupAnswer,
  CollectionLookupRequest,
  ReferenceSearchAnswer,
  GuideProgress,
  LibraryDownloadRequest,
  LibraryDownloadStatus,
  LibraryFindAnswer,
  LibraryFindRequest,
  LibraryOpenRequest,
  LibraryShelf,
  LibrarySearchAnswer,
  LocalServiceStatus,
  MapDownloadRequest,
  MapDownloadStatus,
  MeshTestAnswer,
  ModeState,
  OperatingMode,
  PrepRecord,
  WorldClient,
} from '@opcb/ipc-contract';
import type { WorldObject } from '@opcb/world-model';
import { MESH_PROVIDER, RECEIVER_PROVIDERS, type LastSearch } from './checks.js';
import type { CheckResult, GuideDefinition, SectionId } from './guide-types.js';
import { currentProgress, recordCheck, startGuide } from './guide-engine.js';
import { describeError } from '../store/sync.js';

/**
 * The Command Center's own state, beside the shell's store: whether it is open and where, the
 * mode, the local services, walkthrough progress, the inventory, and the last results of the
 * tests a walkthrough checks (a place search, a library search, an AI answer, a test message).
 * The runtime holds everything that lasts; this keeps what the page needs to draw it.
 */
export interface CommandCenterState {
  open: boolean;
  section: SectionId;
  /** The walkthrough open over the section, if any. */
  guideId: string | null;
  mode: ModeState | null;
  modeError: string | null;
  services: LocalServiceStatus[] | null;
  servicesBusy: boolean;
  guides: GuideProgress[];
  prep: PrepRecord[];
  /** Why the last save, removal or export of the inventory failed (cleared by the next that works). */
  prepProblem?: string | undefined;
  meshNodes: WorldObject[] | null;
  receiverObjects: number | null;
  lastPlaceSearch?: LastSearch;
  lastLibrarySearch?: LastSearch & { book: string; answer: LibrarySearchAnswer };
  lastAiTest?: { offline: boolean; answer: AiTestAnswer };
  aiBusy: boolean;
  /** The last question asked of the library (ADR-015). */
  lastLibraryAsk?: LibraryAskAnswer;
  askBusy: boolean;
  lastMeshTest?: { to: string; name: string; answer: MeshTestAnswer };
  meshBusy: boolean;
  /** Why the last radio test could not be asked at all (not a report from the radio). */
  meshError?: string | undefined;
  /** The map download, as the runtime last said (polled while it runs). */
  mapDownload: MapDownloadStatus;
  /** Why the last start or stop of the map download could not be asked (cleared by the next). */
  mapNote?: string | undefined;
  /** The built-in library: books, references, and the download into it (polled while it runs). */
  shelf: LibraryShelf | null;
  /** Why the shelf could not be read the last time it was asked for (a folder on a drive that is gone). */
  shelfProblem?: string | undefined;
  /** The shelf is being read (the first look at a large library on a USB drive takes a minute or two). */
  shelfLoading: boolean;
  libraryDownload: LibraryDownloadStatus;
  /** Why the last stop of a library download could not be asked (cleared by the next start or stop). */
  libraryNote?: string | undefined;
  lastLibraryFind?: LastSearch;
}

export const INITIAL_CC_STATE: CommandCenterState = {
  open: false,
  section: 'overview',
  guideId: null,
  mode: null,
  modeError: null,
  services: null,
  servicesBusy: false,
  guides: [],
  prep: [],
  meshNodes: null,
  receiverObjects: null,
  aiBusy: false,
  askBusy: false,
  meshBusy: false,
  mapDownload: { phase: 'idle' },
  shelf: null,
  shelfLoading: false,
  libraryDownload: { phase: 'idle' },
};

type Listener = () => void;

export class CommandCenterStore {
  private state: CommandCenterState = INITIAL_CC_STATE;
  private readonly listeners = new Set<Listener>();
  private started = false;

  constructor(
    private readonly client: WorldClient,
    private readonly now: () => number = Date.now,
  ) {}

  get = (): CommandCenterState => this.state;

  subscribe = (l: Listener): (() => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };

  private set(patch: Partial<CommandCenterState>): void {
    this.state = { ...this.state, ...patch };
    for (const l of [...this.listeners]) l();
  }

  /** Read what lasts, once; the mode again whenever settings change (Work offline in Settings). */
  start(): void {
    if (this.started) return;
    this.started = true;
    void this.refreshMode();
    void this.loadRecords();
    this.client.on('settings.changed', () => void this.refreshMode());
  }

  isOffline(): boolean {
    return this.state.mode?.chosen === 'offline';
  }

  // ---- navigation --------------------------------------------------------------------------
  openAt(section: SectionId = this.state.section, guideId: string | null = null): void {
    this.set({ open: true, section, guideId });
    void this.refreshServices();
    void this.refreshShelf();
  }
  close(): void {
    this.set({ open: false, guideId: null });
  }
  show(section: SectionId): void {
    this.set({ section, guideId: null });
  }
  openGuide(guideId: string | null): void {
    this.set({ guideId });
  }

  /**
   * A ticket for an answer about `key` (the mode, a download's status, the shelf): it holds
   * while no later request about the same thing has been sent. An answer that comes after a
   * later one was asked for is older than what is shown, and is dropped. A status poll answered
   * after a Start, still saying idle, showed the download as not running and stopped the polling.
   */
  private ask(key: string): () => boolean {
    const n = (this.asked.get(key) ?? 0) + 1;
    this.asked.set(key, n);
    return () => this.asked.get(key) === n;
  }
  private readonly asked = new Map<string, number>();

  // ---- the mode ----------------------------------------------------------------------------
  async refreshMode(): Promise<void> {
    const latest = this.ask('mode');
    try {
      const mode = await this.client.request('mode.state', undefined);
      if (latest()) this.set({ mode, modeError: null });
    } catch (err) {
      if (latest()) this.set({ modeError: err instanceof Error ? err.message : 'the runtime did not answer' });
    }
  }

  async chooseMode(mode: OperatingMode): Promise<boolean> {
    const latest = this.ask('mode');
    try {
      const state = await this.client.request('mode.choose', { mode });
      if (latest()) this.set({ mode: state, modeError: null });
      return true;
    } catch (err) {
      this.set({ modeError: err instanceof Error ? err.message : 'the mode was not set' });
      return false;
    }
  }

  // ---- local services ----------------------------------------------------------------------
  async refreshServices(): Promise<void> {
    if (this.state.servicesBusy) return;
    this.set({ servicesBusy: true });
    try {
      this.set({ services: await this.client.request('services.status', undefined) });
    } catch {
      this.set({ services: [] });
    } finally {
      this.set({ servicesBusy: false });
    }
  }

  /**
   * A local service's page in the browser: null when it opened, else why not, for the control
   * pressed to show (it showed nothing: a browser that could not be started said only false).
   */
  async openService(id: LocalServiceStatus['id'], path?: string): Promise<string | null> {
    try {
      const r = await this.client.request('services.open', path ? { id, path } : { id });
      return r.opened ? null : 'The page could not be opened from here.';
    } catch (err) {
      return describeError(err);
    }
  }

  async librarySearch(book: string, pattern: string): Promise<LibrarySearchAnswer> {
    const offline = this.isOffline();
    const answer = await this.client.request('library.search', { book, pattern });
    // `book` is the catalogue id the server is asked by; the walkthrough says the book's title.
    const title = this.get()
      .services?.find((x) => x.id === 'kiwix')
      ?.books?.find((b) => b.id === book)?.title;
    this.set({
      lastLibrarySearch: {
        offline,
        text: pattern,
        count: answer.hits.length,
        at: this.now(),
        book: title ?? book,
        answer,
      },
    });
    return answer;
  }

  async aiTest(model: string, prompt: string): Promise<AiTestAnswer> {
    const offline = this.isOffline();
    this.set({ aiBusy: true });
    let answer: AiTestAnswer;
    try {
      answer = await this.client.request('ai.test', { model, prompt });
    } catch (err) {
      // Said where the answer goes: thrown, the button only stopped waiting, and nothing showed.
      answer = {
        ok: false,
        model,
        message: `The model could not be asked: ${describeError(err)}`,
        elapsedMs: 0,
        grounded: false,
        at: new Date(this.now()).toISOString(),
      };
    }
    try {
      this.set({ lastAiTest: { offline, answer } });
      return answer;
    } finally {
      this.set({ aiBusy: false });
    }
  }

  /** A question answered by the local model from library pages only (ADR-015). */
  async askLibrary(model: string, question: string): Promise<LibraryAskAnswer> {
    this.set({ askBusy: true });
    let answer: LibraryAskAnswer;
    try {
      answer = await this.client.request('library.ask', { model, question });
    } catch (err) {
      answer = {
        ok: false,
        model,
        question,
        message: `The library could not be asked: ${describeError(err)}`,
        sources: [],
        searched: 0,
        elapsedMs: 0,
        grounded: false,
        at: new Date(this.now()).toISOString(),
      };
    }
    try {
      this.set({ lastLibraryAsk: answer });
      return answer;
    } finally {
      this.set({ askBusy: false });
    }
  }

  /**
   * One test message; `null` when the request itself failed. That is said apart from the
   * radio's reports: what the radio did is not known, and no report is made up for it.
   */
  async meshTest(to: string, name: string, text: string): Promise<MeshTestAnswer | null> {
    this.set({ meshBusy: true, meshError: undefined });
    try {
      const answer = await this.client.request('mesh.sendTest', { to, text });
      this.set({ lastMeshTest: { to, name, answer } });
      return answer;
    } catch (err) {
      this.set({
        meshError: `The test could not be asked of OP-CB (${describeError(err)}); whether the radio sent anything is not known.`,
      });
      return null;
    } finally {
      this.set({ meshBusy: false });
    }
  }

  // ---- map download --------------------------------------------------------------------------
  private mapTimer: ReturnType<typeof setInterval> | undefined;

  private watchMap(): void {
    if (this.mapTimer) return;
    this.mapTimer = setInterval(() => void this.refreshMap(), 1000);
  }

  async refreshMap(): Promise<MapDownloadStatus> {
    const latest = this.ask('map');
    try {
      const st = await this.client.request('maps.download.status', undefined);
      if (!latest()) return this.state.mapDownload;
      this.set({ mapDownload: st });
      if (!['planning', 'downloading', 'verifying', 'installing'].includes(st.phase) && this.mapTimer) {
        clearInterval(this.mapTimer);
        this.mapTimer = undefined;
      }
      return st;
    } catch {
      return this.state.mapDownload;
    }
  }

  async planMap(req: MapDownloadRequest): Promise<void> {
    const latest = this.ask('map');
    try {
      const st = await this.client.request('maps.download.plan', req);
      if (latest()) this.set({ mapDownload: st });
      this.watchMap();
    } catch (err) {
      if (latest())
        this.set({
          mapDownload: { phase: 'failed', request: req, message: err instanceof Error ? err.message : 'refused' },
        });
    }
  }

  // A start or stop whose request fails says so beside the buttons, apart from the status the
  // runtime reports (which the polling replaces every second). Thrown, the press showed nothing.
  async startMap(): Promise<void> {
    this.set({ mapNote: undefined });
    const latest = this.ask('map');
    try {
      const st = await this.client.request('maps.download.start', undefined);
      if (latest()) this.set({ mapDownload: st });
    } catch (err) {
      this.set({ mapNote: `The download could not be started: ${describeError(err)}` });
    }
    this.watchMap();
  }

  async cancelMap(): Promise<void> {
    this.set({ mapNote: undefined });
    const latest = this.ask('map');
    try {
      const st = await this.client.request('maps.download.cancel', undefined);
      if (latest()) this.set({ mapDownload: st });
    } catch (err) {
      this.set({ mapNote: `The download could not be stopped: ${describeError(err)}` });
    }
    this.watchMap();
  }

  // ---- the built-in library -----------------------------------------------------------------
  private libraryTimer: ReturnType<typeof setInterval> | undefined;

  async refreshShelf(): Promise<LibraryShelf | null> {
    const latest = this.ask('shelf');
    this.set({ shelfLoading: true });
    try {
      const shelf = await this.client.request('library.shelf', undefined);
      if (!latest()) return this.state.shelf;
      this.set({ shelf, shelfProblem: undefined, shelfLoading: false });
      return shelf;
    } catch (err) {
      // Said beside the list: the books last read stay, and the reason they may not be all.
      if (latest()) this.set({ shelfProblem: describeError(err), shelfLoading: false });
      return this.state.shelf;
    }
  }

  async findInLibrary(req: LibraryFindRequest): Promise<LibraryFindAnswer> {
    const offline = this.isOffline();
    const answer = await this.client.request('library.find', req);
    this.set({ lastLibraryFind: { offline, text: req.query, count: answer.hits.length, at: this.now() } });
    return answer;
  }

  async openLibrary(req: LibraryOpenRequest): Promise<{ opened: boolean; message?: string }> {
    try {
      return await this.client.request('library.open', req);
    } catch (err) {
      return { opened: false, message: err instanceof Error ? err.message : 'not opened' };
    }
  }

  async searchCatalog(req: CatalogRequest): Promise<CatalogAnswer> {
    try {
      return await this.client.request('library.catalog', req);
    } catch (err) {
      return { ok: false, entries: [], message: err instanceof Error ? err.message : 'the catalogue did not answer' };
    }
  }

  /** Words searched for inside the downloaded references (their pages' text). */
  async searchReferences(query: string): Promise<ReferenceSearchAnswer | { failed: string }> {
    try {
      return await this.client.request('library.references.search', { query });
    } catch (err) {
      return { failed: err instanceof Error ? err.message : 'the search did not answer' };
    }
  }

  /** The starter collection looked up in the Kiwix catalogue (library-collection.ts). */
  async lookupCollection(req: CollectionLookupRequest): Promise<CollectionLookupAnswer> {
    try {
      return await this.client.request('library.collection.lookup', req);
    } catch (err) {
      return {
        ok: false,
        items: [],
        notes: [],
        message: err instanceof Error ? err.message : 'the catalogue did not answer',
      };
    }
  }

  private watchLibrary(): void {
    if (this.libraryTimer) return;
    this.libraryTimer = setInterval(() => void this.refreshLibraryDownload(), 1000);
  }

  async refreshLibraryDownload(): Promise<LibraryDownloadStatus> {
    const latest = this.ask('library');
    try {
      const st = await this.client.request('library.download.status', undefined);
      if (!latest()) return this.state.libraryDownload;
      const was = this.state.libraryDownload.phase;
      this.set({ libraryDownload: st });
      if (st.phase !== 'downloading' && st.phase !== 'verifying') {
        if (this.libraryTimer) clearInterval(this.libraryTimer);
        this.libraryTimer = undefined;
        if (was === 'downloading' || was === 'verifying') void this.refreshShelf();
      }
      return st;
    } catch {
      return this.state.libraryDownload;
    }
  }

  async startLibraryDownload(req: LibraryDownloadRequest): Promise<void> {
    this.set({ libraryNote: undefined });
    const latest = this.ask('library');
    try {
      const st = await this.client.request('library.download.start', req);
      if (latest()) this.set({ libraryDownload: st });
      this.watchLibrary();
    } catch (err) {
      if (latest())
        this.set({ libraryDownload: { phase: 'failed', message: err instanceof Error ? err.message : 'refused' } });
    }
  }

  async cancelLibraryDownload(): Promise<void> {
    this.set({ libraryNote: undefined });
    const latest = this.ask('library');
    try {
      const st = await this.client.request('library.download.cancel', undefined);
      if (latest()) this.set({ libraryDownload: st });
    } catch (err) {
      this.set({ libraryNote: `The download could not be stopped: ${describeError(err)}` });
    }
    this.watchLibrary();
  }

  notePlaceSearch(text: string, count: number): void {
    this.set({ lastPlaceSearch: { offline: this.isOffline(), text, count, at: this.now() } });
  }

  // ---- what the checks fetch -----------------------------------------------------------------
  async refreshMeshNodes(): Promise<WorldObject[]> {
    try {
      const r = await this.client.request('world.query', { providerIds: [MESH_PROVIDER], limit: 500 });
      this.set({ meshNodes: r.items });
      return r.items;
    } catch {
      this.set({ meshNodes: [] });
      return [];
    }
  }

  async refreshReceivers(): Promise<number> {
    try {
      const r = await this.client.request('world.query', { providerIds: [...RECEIVER_PROVIDERS], limit: 1 });
      this.set({ receiverObjects: r.total });
      return r.total;
    } catch {
      this.set({ receiverObjects: 0 });
      return 0;
    }
  }

  // ---- records -------------------------------------------------------------------------------
  async loadRecords(): Promise<void> {
    try {
      const [guides, prep] = await Promise.all([
        this.client.request('guides.list', undefined),
        this.client.request('prep.list', undefined),
      ]);
      this.set({ guides, prep });
    } catch {
      /* the Command Center shows what it has */
    }
  }

  async saveGuide(progress: GuideProgress): Promise<void> {
    // Shown at once; written behind.
    this.set({ guides: [...this.state.guides.filter((g) => g.id !== progress.id), progress] });
    try {
      this.set({ guides: await this.client.request('guides.save', progress) });
    } catch {
      /* kept for this session; the next save tries again */
    }
  }

  /**
   * A check has come back. It is recorded on the step it ran on, in the walkthrough's progress
   * as it is now: taken from before the check, it undid whatever the operator did while the
   * check ran (Back, Skip, another step chosen), and put the walkthrough back on that step.
   */
  async recordCheckResult(def: GuideDefinition, stepId: string, result: CheckResult): Promise<void> {
    const now = this.now();
    const progress =
      currentProgress(
        def,
        this.state.guides.find((g) => g.id === def.id),
      ) ?? startGuide(def, now);
    await this.saveGuide(recordCheck(def, progress, result, now, stepId));
  }

  /** Start a walkthrough over: null when saved, else what to say (it is started over here all the same). */
  async resetGuide(id: string): Promise<string | null> {
    try {
      this.set({ guides: await this.client.request('guides.reset', { id }) });
      return null;
    } catch (err) {
      this.set({ guides: this.state.guides.filter((g) => g.id !== id) });
      return `Started over here, but not saved (${describeError(err)}): it may come back at the next start.`;
    }
  }

  // A failure is kept as the reason (`prepProblem`), shown with the inventory: swallowed, a record
  // the file could not take was "check the fields", a removal did nothing without a word, and
  // an export to a file that could not be written looked like a cancelled dialog.
  async savePrep(record: PrepRecord): Promise<boolean> {
    try {
      this.set({ prep: await this.client.request('prep.save', record), prepProblem: undefined });
      return true;
    } catch (err) {
      this.set({ prepProblem: `Not saved: ${describeError(err)}` });
      return false;
    }
  }

  async deletePrep(id: string): Promise<void> {
    try {
      this.set({ prep: await this.client.request('prep.delete', { id }), prepProblem: undefined });
    } catch (err) {
      this.set({ prepProblem: `Not removed: ${describeError(err)}` });
    }
  }

  async exportPrep(format: 'csv' | 'json'): Promise<string | null> {
    try {
      const r = await this.client.request('prep.export', { format });
      this.set({ prepProblem: undefined });
      return 'cancelled' in r ? null : r.path;
    } catch (err) {
      this.set({ prepProblem: `Not saved to a file: ${describeError(err)}` });
      return null;
    }
  }
}

const stores = new WeakMap<WorldClient, CommandCenterStore>();

/** One store per client (the window's), made on first use. */
export function commandCenterStoreFor(client: WorldClient): CommandCenterStore {
  let s = stores.get(client);
  if (!s) {
    s = new CommandCenterStore(client);
    stores.set(client, s);
  }
  return s;
}
