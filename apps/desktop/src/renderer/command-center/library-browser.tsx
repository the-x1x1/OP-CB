import { useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import type { LibraryBook, LibraryFindAnswer } from '@opcb/ipc-contract';
import { Button } from '@opcb/ui';
import { useCC } from './use-cc.js';
import { bytesText } from './map-download-panel.js';
import {
  pixelsLookBlank,
  SHELF_LOOKS,
  featuredBook,
  recentBooks,
  rememberOpened,
  shelfOf,
  shelvesOf,
  type Shelf,
} from './library-categories.js';

/**
 * The library as a wall of covers (2026-12-03): a "start here" banner, the books opened last, then
 * one sideways-scrolling row per shelf, the way a video service lays out its films. Search by
 * title sits on top; every cover opens its book in the reader.
 */
export function LibraryBrowser({ books }: { books: readonly LibraryBook[] }) {
  const [, store] = useCC();
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<LibraryFindAnswer | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [recent, setRecent] = useState<string[]>(() => recentBooks());
  const shelves = useMemo(() => shelvesOf(books), [books]);
  const byId = useMemo(() => new Map(books.map((b) => [b.id, b])), [books]);
  const featured = useMemo(() => featuredBook(books), [books]);
  const recentList = recent.map((id) => byId.get(id)).filter((b): b is LibraryBook => b !== undefined);
  const rowRefs = useRef(new Map<Shelf, HTMLElement>());

  const open = async (bookId: string, key?: string) => {
    const r = await store.openLibrary(key ? { kind: 'book', bookId, key } : { kind: 'book', bookId });
    if (r.opened) setRecent(rememberOpened(bookId));
    setNote(r.opened ? null : (r.message ?? 'not opened'));
  };
  const find = async (e: FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) return setFound(null);
    setBusy(true);
    try {
      setFound(await store.findInLibrary({ query: q, limit: 30 }));
    } catch (err) {
      setFound({ hits: [], searched: 0, notes: [err instanceof Error ? err.message : 'the search failed'] });
    } finally {
      setBusy(false);
    }
  };
  const total = books.reduce((n, b) => n + b.sizeBytes, 0);

  return (
    <div className="wv-lib">
      <form className="wv-lib__search" onSubmit={(e) => void find(e)} role="search">
        <input
          className="wv-input"
          placeholder={`Search ${books.length} books by page title — burns, water, solar panel, knots…`}
          value={query}
          maxLength={200}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!e.target.value.trim()) setFound(null);
          }}
          aria-label="Search the library"
        />
        <Button size="sm" type="submit" disabled={busy || !query.trim()}>
          {busy ? 'Searching…' : 'Search'}
        </Button>
      </form>
      <nav className="wv-lib__chips" aria-label="Shelves">
        {shelves.map(({ shelf, books: on }) => (
          <button
            key={shelf}
            type="button"
            className="wv-lib__chip"
            style={{ '--shelf': SHELF_LOOKS[shelf].hue } as CSSProperties}
            onClick={() => rowRefs.current.get(shelf)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
          >
            {SHELF_LOOKS[shelf].icon} {shelf} <span>{on.length}</span>
          </button>
        ))}
        <span className="wv-cc-muted wv-lib__total">
          {books.length} books · {bytesText(total)}
        </span>
      </nav>

      {found ? (
        <section className="wv-lib__results" aria-label="Search results">
          <h4>
            {found.hits.length ? `Pages titled “${query.trim()}…”` : `No page titles start with “${query.trim()}”`}
            <button type="button" className="wv-cc-link" onClick={() => setFound(null)}>
              Clear
            </button>
          </h4>
          {found.hits.length ? (
            <ul>
              {found.hits.map((h) => (
                <li key={`${h.bookId}/${h.key}`}>
                  <button type="button" onClick={() => void open(h.bookId, h.key)}>
                    <strong>{h.title}</strong>
                    <span>{h.bookTitle}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="wv-cc-muted">Title search: try the main word of the subject, or ask the library below.</p>
          )}
          {found.notes.map((n) => (
            <p key={n} className="wv-cc-muted">
              {n}
            </p>
          ))}
        </section>
      ) : null}

      {featured && !found ? (
        <section
          className="wv-lib__hero"
          style={{ '--shelf': SHELF_LOOKS[featured.shelf].hue } as CSSProperties}
          aria-label="Start here"
        >
          <div className="wv-lib__hero-text">
            <div className="wv-lib__eyebrow">Start here</div>
            <h3>{featured.book.title}</h3>
            {featured.book.description ? <p>{featured.book.description}</p> : null}
            <div className="wv-lib__hero-actions">
              <Button disabled={!featured.book.readable} onClick={() => void open(featured.book.id)}>
                Open
              </Button>
              {featured.also.map((b) => (
                <Button key={b.id} variant="ghost" disabled={!b.readable} onClick={() => void open(b.id)}>
                  {b.title}
                </Button>
              ))}
            </div>
          </div>
          {featured.book.illustration ? (
            <img src={featured.book.illustration} alt="" className="wv-lib__hero-art" />
          ) : null}
        </section>
      ) : null}

      {recentList.length ? <Row title="Continue reading" books={recentList} onOpen={(id) => void open(id)} /> : null}
      {shelves.map(({ shelf, books: on }) => (
        <Row
          key={shelf}
          title={shelf}
          shelf={shelf}
          books={on}
          onOpen={(id) => void open(id)}
          refFn={(el) => {
            if (el) rowRefs.current.set(shelf, el);
            else rowRefs.current.delete(shelf);
          }}
        />
      ))}
      {note ? <p className="wv-cc-problem">{note}</p> : null}
    </div>
  );
}

function Row({
  title,
  shelf,
  books,
  onOpen,
  refFn,
}: {
  title: string;
  shelf?: Shelf;
  books: readonly LibraryBook[];
  onOpen: (id: string) => void;
  refFn?: (el: HTMLElement | null) => void;
}) {
  const track = useRef<HTMLDivElement>(null);
  const scroll = (dir: number) =>
    track.current?.scrollBy({ left: dir * track.current.clientWidth * 0.85, behavior: 'smooth' });
  return (
    <section className="wv-lib__row" ref={refFn} aria-label={title}>
      <h4>
        {shelf ? `${SHELF_LOOKS[shelf].icon} ` : ''}
        {title} <span className="wv-cc-muted">{books.length}</span>
      </h4>
      <div className="wv-lib__rail">
        <button
          type="button"
          className="wv-lib__arrow wv-lib__arrow--left"
          aria-label="Scroll left"
          onClick={() => scroll(-1)}
        >
          ‹
        </button>
        <div className="wv-lib__track" ref={track}>
          {books.map((b) => (
            <Cover key={b.id} book={b} onOpen={onOpen} />
          ))}
        </div>
        <button
          type="button"
          className="wv-lib__arrow wv-lib__arrow--right"
          aria-label="Scroll right"
          onClick={() => scroll(1)}
        >
          ›
        </button>
      </div>
    </section>
  );
}

function Cover({ book, onOpen }: { book: LibraryBook; onOpen: (id: string) => void }) {
  const look = SHELF_LOOKS[shelfOf(book)];
  const why = book.problem ?? (book.readable ? undefined : 'OP-CB cannot open this file');
  // A book's picture that is all white or see-through shows as an empty tile on the white art
  // square (the Army Publishing Directorate's, 0.7.6): its letters are shown instead.
  const [blank, setBlank] = useState(false);
  return (
    <button
      type="button"
      className={`wv-lib__cover${book.readable ? '' : ' wv-lib__cover--off'}`}
      style={{ '--shelf': look.hue } as CSSProperties}
      onClick={() => book.readable && onOpen(book.id)}
      title={why ?? book.description ?? book.title}
      aria-disabled={!book.readable}
    >
      <span className="wv-lib__art">
        {book.illustration && !blank ? (
          <img src={book.illustration} alt="" onLoad={(e) => setBlank(imageLooksBlank(e.currentTarget))} />
        ) : (
          <span className="wv-lib__mono">{monogram(book.title)}</span>
        )}
      </span>
      <span className="wv-lib__title">{book.title}</span>
      <span className="wv-lib__meta">
        {bytesText(book.sizeBytes)}
        {book.date ? ` · ${book.date.slice(0, 7)}` : ''}
      </span>
      {book.description ? (
        <span className="wv-lib__blurb">
          <strong>{book.title}</strong>
          {book.description}
        </span>
      ) : null}
      {why ? <span className="wv-lib__warn">{why}</span> : null}
    </button>
  );
}

/** Whether a loaded picture has (almost) nothing on it to see: white or see-through. */
function imageLooksBlank(img: HTMLImageElement): boolean {
  try {
    const w = Math.min(64, img.naturalWidth || 48);
    const h = Math.min(64, img.naturalHeight || 48);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d');
    if (!g) return false;
    g.drawImage(img, 0, 0, w, h);
    return pixelsLookBlank(g.getImageData(0, 0, w, h).data);
  } catch {
    return false;
  }
}

/** One or two capital letters from a title, for a cover without a picture. */
export function monogram(title: string): string {
  const words = title
    .replace(/[^\p{L}\p{N} ]+/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
  const pick = words.filter((w) => !/^(the|of|and|a|an|for|to|in|on)$/i.test(w));
  return ((pick[0]?.[0] ?? title[0] ?? '?') + (pick[1]?.[0] ?? '')).toUpperCase();
}
