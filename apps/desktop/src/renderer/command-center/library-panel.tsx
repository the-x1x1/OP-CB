import { useEffect, useState, type FormEvent } from 'react';
import { COLLECTION_ITEM, type CatalogAnswer, type CatalogEntry } from '@opcb/ipc-contract';
import { Button } from '@opcb/ui';
import { useCC, useShellFacts } from './use-cc.js';
import { bytesText, etaText } from './map-download-panel.js';
import { catalogCountText, flavourText } from './catalog-text.js';
import { LibraryBrowser } from './library-browser.js';
import { answerBlocks, type Inline } from './answer-text.js';

/**
 * The built-in library (2026-10-30): ZIM files OP-CB opens itself, the public-domain
 * emergency references, and books from the Kiwix catalogue downloaded into the library folder.
 */

const SUGGESTED = ['wikipedia', 'medicine', 'post-disaster', 'water', 'wikivoyage', 'ifixit', 'wikihow'] as const;

export function BuiltInLibrary() {
  const [cc, store] = useCC();
  const shelf = cc.shelf;
  useEffect(() => {
    void store.refreshShelf();
  }, [store]);
  const books = shelf?.books ?? [];
  return (
    <section className="wv-cc-card wv-cc-card--library">
      <h3 className="wv-cc-caps">Your library</h3>
      {cc.shelfProblem ? <p className="wv-cc-problem">{cc.shelfProblem}</p> : null}
      {books.length ? (
        <LibraryBrowser books={books} />
      ) : shelf === null && !cc.shelfProblem ? (
        <p>
          Reading the library… Every book is opened once to list it; a large library on a USB drive can take a minute or
          two the first time.
        </p>
      ) : (
        <p>
          No books in the library yet. Put .zim files in the library folder, plug in a drive that carries a portable
          OP-CB with books (they are read from there), or download them below (the starter collection and the Kiwix
          catalogue).
        </p>
      )}
      <div className="wv-cc-actions">
        <Button size="sm" variant="ghost" onClick={() => void store.openLibrary({ kind: 'folder' })}>
          Open the library folder
        </Button>
        <Button size="sm" variant="ghost" disabled={cc.shelfLoading} onClick={() => void store.refreshShelf()}>
          {cc.shelfLoading ? 'Looking…' : 'Look again'}
        </Button>
        {shelf?.freeBytes !== undefined ? (
          <span className="wv-cc-muted">{bytesText(shelf.freeBytes)} free on that drive</span>
        ) : null}
      </div>
      {shelf?.otherFolders?.length ? (
        <p className="wv-cc-muted">
          Also on this shelf, while its drive is plugged in: the books of the OP-CB library at{' '}
          {shelf.otherFolders.map((f, i) => (
            <span key={f}>
              {i ? ', ' : ''}
              <code>{f}</code>
            </span>
          ))}
          . They are read from there; new downloads go to this app's own library folder.
        </p>
      ) : null}
      <p className="wv-cc-muted">
        ZIM files OP-CB opens itself — no Kiwix program needed. Pages open in a separate reader window with page scripts
        off and nothing loaded from the internet. Each book keeps its own licence and credits, shown in the book.
      </p>
    </section>
  );
}

/**
 * Ask the library (ADR-015): the local model answers from pages OP-CB finds in the books and
 * emergency references, and the answer lists those pages so each can be opened and checked.
 */
export function AskLibrary() {
  const [cc, store] = useCC();
  const { settings } = useShellFacts();
  const model = settings?.services?.aiModel;
  const [question, setQuestion] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const a = cc.lastLibraryAsk;
  const readable = (cc.shelf?.books ?? []).some((b) => b.readable);
  const ask = (e: FormEvent) => {
    e.preventDefault();
    if (model && question.trim()) void store.askLibrary(model, question.trim());
  };
  const openSource = async (s: NonNullable<typeof a>['sources'][number]) => {
    const r =
      s.kind === 'book' && s.bookId
        ? await store.openLibrary(
            s.key ? { kind: 'book', bookId: s.bookId, key: s.key } : { kind: 'book', bookId: s.bookId },
          )
        : s.referenceId
          ? await store.openLibrary({ kind: 'reference', id: s.referenceId })
          : { opened: false, message: 'that page cannot be opened' };
    setNote(r.opened ? null : (r.message ?? 'not opened'));
  };
  return (
    <section className="wv-cc-card">
      <h3 className="wv-cc-caps">Ask the library</h3>
      <p className="wv-cc-muted">
        Ask a question in your own words. OP-CB finds matching pages in your books and emergency references and the
        local AI answers from those pages only, listing them so you can check. Nothing leaves this computer.
      </p>
      {!model ? (
        <p className="wv-cc-muted">Choose a local AI model first (Local Intelligence).</p>
      ) : !readable ? (
        <p className="wv-cc-muted">Add books to the library first.</p>
      ) : (
        <form className="wv-cc-inline" onSubmit={ask}>
          <input
            className="wv-input"
            placeholder="How do I make water safe to drink?"
            value={question}
            maxLength={500}
            onChange={(e) => setQuestion(e.target.value)}
            aria-label="Question for the library"
          />
          <Button size="sm" type="submit" disabled={cc.askBusy || !question.trim()}>
            {cc.askBusy ? 'Reading and answering…' : 'Ask'}
          </Button>
        </form>
      )}
      {a ? (
        <div className="wv-cc-answer">
          <div className="wv-cc-answer__label">
            {a.grounded ? `Answer from ${a.sources.length} library pages (${a.model})` : 'No answer'}
          </div>
          {a.ok ? <AnswerText text={a.text ?? ''} /> : <p className="wv-cc-problem">{a.message}</p>}
          {a.sources.length ? (
            <ol>
              {a.sources.map((s) => (
                <li key={s.n} value={s.n}>
                  <button type="button" className="wv-cc-link" onClick={() => void openSource(s)}>
                    {s.title}
                  </button>
                  <span className="wv-cc-muted">
                    {' '}
                    — {s.kind === 'reference' ? `${s.from}, page ${s.page ?? 1}` : s.from}
                  </span>
                </li>
              ))}
            </ol>
          ) : null}
          <div className="wv-cc-muted">
            {(a.elapsedMs / 1000).toFixed(1)} s
            {a.tokensPerSecond !== undefined ? ` · ${a.tokensPerSecond} tokens/s` : ''}
            {' · '}An AI can misread a page: for medicine and anything dangerous, open the pages and check.
          </div>
        </div>
      ) : null}
      {note ? <p className="wv-cc-problem">{note}</p> : null}
    </section>
  );
}

export function EmergencyReferences() {
  const [cc, store] = useCC();
  const refs = cc.shelf?.references ?? [];
  const st = cc.libraryDownload;
  const offline = cc.mode?.chosen === 'offline';
  const fetching = (st.phase === 'downloading' || st.phase === 'verifying') && st.item === 'emergency references';
  const busyElse = (st.phase === 'downloading' || st.phase === 'verifying') && !fetching;
  const missing = refs.filter((r) => !r.installed);
  const [note, setNote] = useState<string | null>(null);
  return (
    <section className="wv-cc-card">
      <h3 className="wv-cc-caps">Emergency references</h3>
      <p className="wv-cc-muted">
        Public-domain guides from FEMA, the CDC, the USDA and the U.S. Army, kept in the library folder and readable
        offline.
      </p>
      <ul className="wv-cc-list">
        {refs.map((r) => (
          <li key={r.id} className="wv-cc-libbook">
            <div>
              <strong>{r.title}</strong>
              <span className="wv-cc-muted">
                {' '}
                · {r.publisher}
                {r.edition ? ` · ${r.edition}` : ''}
              </span>
              <div className="wv-cc-muted">{r.topic}</div>
            </div>
            {r.installed ? (
              <Button
                size="sm"
                onClick={() =>
                  void store
                    .openLibrary({ kind: 'reference', id: r.id })
                    .then((x) => setNote(x.opened ? null : (x.message ?? null)))
                }
              >
                Open
              </Button>
            ) : (
              <span className="wv-cc-chip wv-cc-chip--muted">Not downloaded</span>
            )}
          </li>
        ))}
      </ul>
      <div className="wv-cc-actions">
        <Button
          size="sm"
          variant="primary"
          disabled={!missing.length || fetching || busyElse || offline}
          onClick={() => void store.startLibraryDownload({ kind: 'references', ids: missing.map((r) => r.id) })}
        >
          {missing.length
            ? `Download ${missing.length === refs.length ? 'all' : `the ${missing.length} missing`}`
            : 'All downloaded'}
        </Button>
        {fetching ? (
          <Button size="sm" variant="ghost" onClick={() => void store.cancelLibraryDownload()}>
            Stop
          </Button>
        ) : null}
        {offline && missing.length ? <span className="wv-cc-muted">Downloading needs Online mode.</span> : null}
      </div>
      {st.item === 'emergency references' ? <DownloadState /> : null}
      {note ? <p className="wv-cc-problem">{note}</p> : null}
      <p className="wv-cc-muted">
        Works of the U.S. federal government are public domain. They open in your computer’s PDF viewer. Not a
        substitute for trained help: call emergency services when you can.
      </p>
    </section>
  );
}

export function KiwixCatalog() {
  const [cc, store] = useCC();
  const st = cc.libraryDownload;
  const offline = cc.mode?.chosen === 'offline';
  const [query, setQuery] = useState('');
  const [language, setLanguage] = useState('eng');
  const [answer, setAnswer] = useState<CatalogAnswer | null>(null);
  const [busy, setBusy] = useState(false);
  const active = st.phase === 'downloading' || st.phase === 'verifying';
  useEffect(() => {
    void store.refreshLibraryDownload();
  }, [store]);
  const search = async (q: string) => {
    setQuery(q);
    setBusy(true);
    try {
      setAnswer(await store.searchCatalog({ query: q, ...(language ? { language } : {}), count: 50 }));
    } finally {
      setBusy(false);
    }
  };
  const download = (e: CatalogEntry) => void store.startLibraryDownload({ kind: 'zim', entry: e });
  const sorted = [...(answer?.entries ?? [])].sort((a, b) => (a.sizeBytes ?? 0) - (b.sizeBytes ?? 0));
  return (
    <section className="wv-cc-card">
      <h3 className="wv-cc-caps">Get books from the Kiwix library</h3>
      <p className="wv-cc-muted">
        Wikipedia, WikiMed, iFixit, Wikivoyage, survival and medicine collections — from library.kiwix.org, straight
        into your library folder. A download that stops carries on where it left off.
      </p>
      <form
        className="wv-cc-inline"
        onSubmit={(e) => {
          e.preventDefault();
          void search(query);
        }}
      >
        <input
          className="wv-input"
          placeholder="Search the catalogue"
          value={query}
          maxLength={200}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select
          className="wv-input"
          value={language}
          onChange={(e) => setLanguage(e.target.value)}
          aria-label="Language"
        >
          <option value="eng">English</option>
          <option value="spa">Spanish</option>
          <option value="fra">French</option>
          <option value="">Any language</option>
        </select>
        <Button size="sm" type="submit" disabled={busy || offline}>
          {busy ? 'Searching…' : 'Search'}
        </Button>
      </form>
      <div className="wv-cc-actions">
        {SUGGESTED.map((s) => (
          <button
            key={s}
            type="button"
            className="wv-cc-chip"
            disabled={busy || offline}
            onClick={() => void search(s)}
          >
            {s}
          </button>
        ))}
      </div>
      {offline ? <p className="wv-cc-muted">The catalogue and downloads need Online mode.</p> : null}
      {answer && !answer.ok ? <p className="wv-cc-problem">{answer.message}</p> : null}
      {answer?.ok && catalogCountText(sorted.length, answer.total) ? (
        <p className="wv-cc-muted">{catalogCountText(sorted.length, answer.total)}</p>
      ) : null}
      {answer?.ok ? (
        sorted.length ? (
          <ul className="wv-cc-list">
            {sorted.map((e) => (
              <li key={e.id} className="wv-cc-libbook">
                <div>
                  <strong>{e.title}</strong>
                  <span className="wv-cc-muted">
                    {flavourText(e.flavour) ? ` · ${flavourText(e.flavour)}` : ''}
                    {e.sizeBytes ? ` · ${bytesText(e.sizeBytes)}` : ''}
                    {e.articleCount ? ` · ${e.articleCount.toLocaleString('en-US')} pages` : ''}
                    {e.issued ? ` · ${e.issued}` : ''}
                  </span>
                  {e.summary ? <div className="wv-cc-muted">{e.summary}</div> : null}
                </div>
                <Button size="sm" disabled={active || offline} onClick={() => download(e)}>
                  Download
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p>Nothing in the catalogue matched.</p>
        )
      ) : null}
      {st.phase !== 'idle' && st.item !== 'emergency references' && st.item !== COLLECTION_ITEM ? (
        <DownloadState />
      ) : null}
    </section>
  );
}

export function DownloadState() {
  const [cc, store] = useCC();
  const st = cc.libraryDownload;
  const p = st.progress;
  const pct = p && p.bytesTotal ? Math.min(100, (p.bytesDone / p.bytesTotal) * 100) : 0;
  const active = st.phase === 'downloading' || st.phase === 'verifying';
  return (
    <div className="wv-cc-answer" role="status">
      {st.item ? <div className="wv-cc-muted">{st.item}</div> : null}
      {st.step ? (
        <p className="wv-cc-muted">
          {st.step.done} of {st.step.total}
          {st.book && (st.phase === 'downloading' || st.phase === 'verifying') ? ` · now: ${st.book}` : ''}
        </p>
      ) : null}
      {p ? (
        <>
          <div className="wv-cc-bar" aria-hidden="true">
            <span style={{ width: `${pct.toFixed(1)}%` }} />
          </div>
          <p className="wv-cc-muted">
            {bytesText(p.bytesDone)} of {bytesText(p.bytesTotal)}
            {p.bytesPerSecond ? ` · ${bytesText(p.bytesPerSecond)}/s` : ''}
            {etaText(p.bytesDone, p.bytesTotal, p.bytesPerSecond)}
            {st.resumedFrom ? ` · carried on from ${bytesText(st.resumedFrom)}` : ''}
          </p>
        </>
      ) : null}
      {st.message ? (
        <p className={st.phase === 'failed' ? 'wv-cc-problem' : ''}>
          {st.message.charAt(0).toUpperCase() + st.message.slice(1)}.
        </p>
      ) : null}
      {st.problems?.length ? (
        <ul className="wv-cc-list wv-cc-list--tight">
          {st.problems.map((x) => (
            <li key={x} className="wv-cc-problem">
              {x}
            </li>
          ))}
        </ul>
      ) : null}
      {active && st.item !== 'emergency references' ? (
        <Button size="sm" variant="ghost" onClick={() => void store.cancelLibraryDownload()}>
          Stop (keeps what is downloaded)
        </Button>
      ) : null}
      {cc.libraryNote ? <p className="wv-cc-problem">{cc.libraryNote}</p> : null}
    </div>
  );
}

function InlineText({ parts }: { parts: Inline[] }) {
  return (
    <>
      {parts.map((p, i) =>
        p.kind === 'strong' ? (
          <strong key={i}>{p.text}</strong>
        ) : p.kind === 'em' ? (
          <em key={i}>{p.text}</em>
        ) : p.kind === 'code' ? (
          <code key={i}>{p.text}</code>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </>
  );
}

/** The model's answer, its Markdown shown as headings, lists and emphasis (answer-text.ts). */
function AnswerText({ text }: { text: string }) {
  return (
    <div className="wv-cc-answer__text">
      {answerBlocks(text).map((b, i) =>
        b.kind === 'heading' ? (
          <h4 key={i}>
            <InlineText parts={b.parts} />
          </h4>
        ) : b.kind === 'para' ? (
          <p key={i}>
            <InlineText parts={b.parts} />
          </p>
        ) : b.ordered ? (
          <ol key={i} start={b.start}>
            {b.items.map((it, j) => (
              <li key={j}>
                <InlineText parts={it} />
              </li>
            ))}
          </ol>
        ) : (
          <ul key={i}>
            {b.items.map((it, j) => (
              <li key={j}>
                <InlineText parts={it} />
              </li>
            ))}
          </ul>
        ),
      )}
    </div>
  );
}
