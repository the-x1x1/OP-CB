import type { LibraryBook } from '@opcb/ipc-contract';

/**
 * Shelves for the library (2026-12-03): the operator's books sorted by what they are for, so a
 * library of a hundred files reads as a few groups rather than one alphabetical list.
 *
 * A book is placed by its Kiwix name (`M/Name`, `wikipedia_en_all`) or, without one, its file
 * name: the first rule whose pattern matches wins. Nothing is read from the book's contents and
 * nothing is sent anywhere; a book no rule knows goes on "Other books".
 */

export const SHELVES = [
  'Emergency & medical',
  'Survival & practical skills',
  'Encyclopedias & reference',
  'Science, math & textbooks',
  'Technology & computers',
  'Video courses & talks',
  'Books, literature & culture',
  'Other books',
] as const;

export type Shelf = (typeof SHELVES)[number];

const RULES: readonly (readonly [RegExp, Shelf])[] = [
  // Health first: "wikipedia_en_medicine" is medicine before it is Wikipedia.
  [
    /^(mdwiki|wikipedia_en_medicine|medlineplus|quickguidesformedicine|hesperian|zimgit-medicine)/,
    'Emergency & medical',
  ],
  [
    /(medcoe\.army\.mil|military-medicine|medicalsciences\.stackexchange|ready\.gov|wikem|fas-military)/,
    'Emergency & medical',
  ],
  [
    /^(zimgit-|survivorlibrary|armypubs|lrnselfreliance|s2underground|urban-prepper|trueprepper|canadian-prepper)/,
    'Survival & practical skills',
  ],
  [
    /^(cd3wdproject|solar\.lowtechmagazine|appropedia|energypedia|gardenology|usda-|ifixit|wikihow)/,
    'Survival & practical skills',
  ],
  [
    /^(gardening|cooking|diy|mechanics|outdoors|sustainability|ham|bicycles|aviation|woodworking|homebrew)\.stackexchange/,
    'Survival & practical skills',
  ],
  [
    /^(wikipedia|wiktionary|wikivoyage|wikibooks|wikiquote|wikisource|wikiversity|wikispecies|theworldfactbook|opcb-drive-guide)/,
    'Encyclopedias & reference',
  ],
  [
    /^(khanacademy|libretexts|open-textbook-library|milneopentextbooks|phet|apod\.nasa\.gov|mathoverflow)/,
    'Science, math & textbooks',
  ],
  [
    /^(math|physics|chemistry|biology|engineering|astronomy|earthscience|stats|space)\.stackexchange/,
    'Science, math & textbooks',
  ],
  [
    /^(stackoverflow|docs\.python\.org|freecodecamp|archlinux|askubuntu|superuser|serverfault|developer\.mozilla)/,
    'Technology & computers',
  ],
  [/\.stackexchange/, 'Technology & computers'],
  [/^(crashcourse|ted_|voa_learning|ncert-audiobooks)/, 'Video courses & talks'],
  [/^(gutenberg|mutopiaproject|booksdash)/, 'Books, literature & culture'],
];

/** The shelf a book belongs on. */
export function shelfOf(book: Pick<LibraryBook, 'name' | 'file'>): Shelf {
  const key = (book.name || book.file.replace(/\.zim$/i, '')).toLowerCase();
  for (const [re, shelf] of RULES) if (re.test(key)) return shelf;
  return 'Other books';
}

/** The books on each shelf, shelves in the order above, books by title; empty shelves left out. */
export function shelvesOf<B extends Pick<LibraryBook, 'name' | 'file' | 'title'>>(
  books: readonly B[],
): { shelf: Shelf; books: B[] }[] {
  const by = new Map<Shelf, B[]>();
  for (const b of books) {
    const s = shelfOf(b);
    const list = by.get(s);
    if (list) list.push(b);
    else by.set(s, [b]);
  }
  return SHELVES.filter((s) => by.has(s)).map((s) => ({
    shelf: s,
    books: [...by.get(s)!].sort((a, b) => a.title.localeCompare(b.title)),
  }));
}

/** How each shelf looks on the wall of covers: a colour for its covers and a sign for its row. */
export const SHELF_LOOKS: Readonly<Record<Shelf, { hue: string; icon: string }>> = {
  'Emergency & medical': { hue: '#c2413b', icon: '✚' },
  'Survival & practical skills': { hue: '#5f8f3e', icon: '⛺' },
  'Encyclopedias & reference': { hue: '#3d6fb4', icon: '📚' },
  'Science, math & textbooks': { hue: '#7d55b8', icon: '🔬' },
  'Technology & computers': { hue: '#2c8c8c', icon: '💻' },
  'Video courses & talks': { hue: '#c7772a', icon: '▶' },
  'Books, literature & culture': { hue: '#9a6b45', icon: '📖' },
  'Other books': { hue: '#6b665c', icon: '•' },
};

/** Books, in this order, that make the best "start here" (by Kiwix name, or file name). */
const START_HERE = [
  /^opcb-drive-guide/,
  /^hesperian/,
  /^wikipedia_en_all/,
  /^mdwiki/,
  /^zimgit-post-disaster/,
  /^wikem/,
  /^ifixit/,
];

/**
 * The book for the banner, with up to three more essentials beside it; undefined for an empty
 * library. The first of START_HERE that is on the shelf and readable, else the biggest book.
 */
export function featuredBook<B extends Pick<LibraryBook, 'name' | 'file' | 'title' | 'readable' | 'sizeBytes'>>(
  books: readonly B[],
): { book: B; shelf: Shelf; also: B[] } | undefined {
  const key = (b: B) => (b.name || b.file.replace(/\.zim$/i, '')).toLowerCase();
  const picks: B[] = [];
  for (const re of START_HERE) {
    const b = books.find((x) => x.readable && re.test(key(x)));
    if (b && !picks.includes(b)) picks.push(b);
  }
  const book = picks[0] ?? [...books].filter((b) => b.readable).sort((a, b) => b.sizeBytes - a.sizeBytes)[0];
  if (!book) return undefined;
  return { book, shelf: shelfOf(book), also: picks.filter((b) => b !== book).slice(0, 3) };
}

const RECENT_KEY = 'opcb.library.recent';
const MAX_RECENT = 12;

/** The ids of the books opened last, newest first (kept in this window's own storage). */
export function recentBooks(storage: Pick<Storage, 'getItem'> | undefined = safeStorage()): string[] {
  try {
    const v = JSON.parse(storage?.getItem(RECENT_KEY) ?? '[]') as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, MAX_RECENT) : [];
  } catch {
    return [];
  }
}

/** Puts a book first in the recent list and returns the list. */
export function rememberOpened(
  id: string,
  storage: Pick<Storage, 'getItem' | 'setItem'> | undefined = safeStorage(),
): string[] {
  const next = [id, ...recentBooks(storage).filter((x) => x !== id)].slice(0, MAX_RECENT);
  try {
    storage?.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    /* storage full or refused: the list is kept for this session only */
  }
  return next;
}

function safeStorage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

/** A cover picture's RGBA pixels of which fewer than 2 % are both visible and darker than near-white. */
export function pixelsLookBlank(rgba: ArrayLike<number>): boolean {
  const n = Math.floor(rgba.length / 4);
  if (!n) return true;
  let ink = 0;
  for (let i = 0; i < n; i++) {
    const r = rgba[i * 4]!;
    const g = rgba[i * 4 + 1]!;
    const b = rgba[i * 4 + 2]!;
    const a = rgba[i * 4 + 3]!;
    if (a > 32 && 0.299 * r + 0.587 * g + 0.114 * b < 235) ink++;
  }
  return ink / n < 0.02;
}
