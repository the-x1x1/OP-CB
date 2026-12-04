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
