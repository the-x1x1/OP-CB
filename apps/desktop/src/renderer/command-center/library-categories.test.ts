import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  featuredBook,
  pixelsLookBlank,
  recentBooks,
  rememberOpened,
  shelfOf,
  shelvesOf,
} from './library-categories.js';

const book = (name: string | undefined, file: string, title = file) => ({ ...(name ? { name } : {}), file, title });

test('shelves: a book goes on the shelf for what it is for, by its Kiwix name', () => {
  assert.equal(shelfOf(book('wikipedia_en_medicine', 'wikipedia_en_medicine_maxi_2026-10.zim')), 'Emergency & medical');
  assert.equal(shelfOf(book('wikipedia_en_all', 'wikipedia_en_all_maxi_2026-08.zim')), 'Encyclopedias & reference');
  assert.equal(shelfOf(book('hesperian_en_all', 'hesperian_en_all_2026-12.zim')), 'Emergency & medical');
  assert.equal(shelfOf(book('medcoe.army.mil_en_borden', 'x.zim')), 'Emergency & medical');
  assert.equal(shelfOf(book('survivorlibrary.com_en_all', 'x.zim')), 'Survival & practical skills');
  assert.equal(shelfOf(book('diy.stackexchange.com_en_all', 'x.zim')), 'Survival & practical skills');
  assert.equal(shelfOf(book('physics.stackexchange.com_en_all', 'x.zim')), 'Science, math & textbooks');
  assert.equal(shelfOf(book('unix.stackexchange.com_en_all', 'x.zim')), 'Technology & computers');
  assert.equal(shelfOf(book('ted_mul_all', 'x.zim')), 'Video courses & talks');
  assert.equal(shelfOf(book('gutenberg_en_all', 'x.zim')), 'Books, literature & culture');
});

test('shelves: without a name the file name decides; an unknown book is on "Other books"', () => {
  assert.equal(shelfOf(book(undefined, 'khanacademy_en_all_2023-03.zim')), 'Science, math & textbooks');
  assert.equal(shelfOf(book(undefined, 'MDWIKI_en_all_maxi.zim')), 'Emergency & medical');
  assert.equal(shelfOf(book('something_new', 'something_new.zim')), 'Other books');
});

test('shelves: grouped in shelf order, titles sorted, empty shelves left out', () => {
  const groups = shelvesOf([
    book('gutenberg_en_all', 'g.zim', 'Project Gutenberg'),
    book('mdwiki_en_all', 'm.zim', 'WikiMed'),
    book('wikem_en_all', 'w.zim', 'WikEM'),
    book(undefined, 'odd.zim', 'Odd'),
  ]);
  assert.deepEqual(
    groups.map((g) => [g.shelf, g.books.map((b) => b.title)]),
    [
      ['Emergency & medical', ['WikEM', 'WikiMed']],
      ['Books, literature & culture', ['Project Gutenberg']],
      ['Other books', ['Odd']],
    ],
  );
});

test('start here: the drive guide first, then the essentials; else the biggest readable book', () => {
  const b = (name: string, size = 1, readable = true) => ({
    name,
    file: `${name}.zim`,
    title: name,
    readable,
    sizeBytes: size,
  });
  const f = featuredBook([
    b('gutenberg_en_all', 9),
    b('wikipedia_en_all', 5),
    b('opcb-drive-guide_en_all'),
    b('hesperian_en_all'),
  ]);
  assert.equal(f?.book.name, 'opcb-drive-guide_en_all');
  assert.deepEqual(
    f?.also.map((x) => x.name),
    ['hesperian_en_all', 'wikipedia_en_all'],
  );
  assert.equal(featuredBook([b('a', 1), b('c', 7), b('d', 9, false)])?.book.name, 'c');
  assert.equal(featuredBook([]), undefined);
});

test('continue reading: newest first, no repeats, at most twelve, damaged storage read as empty', () => {
  const store = new Map<string, string>();
  const s = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  rememberOpened('a', s);
  rememberOpened('b', s);
  assert.deepEqual(rememberOpened('a', s), ['a', 'b']);
  for (let i = 0; i < 20; i++) rememberOpened(`x${i}`, s);
  assert.equal(recentBooks(s).length, 12);
  store.set('opcb.library.recent', '{not json');
  assert.deepEqual(recentBooks(s), []);
});

test('library: a cover picture that is all white or see-through is taken as blank', () => {
  const px = (r: number, g: number, b: number, a: number, n: number) =>
    Array.from({ length: n }, () => [r, g, b, a]).flat();
  assert.equal(pixelsLookBlank(px(255, 255, 255, 255, 100)), true);
  assert.equal(pixelsLookBlank(px(0, 0, 0, 0, 100)), true);
  assert.equal(pixelsLookBlank([...px(255, 255, 255, 255, 90), ...px(20, 40, 120, 255, 10)]), false);
  assert.equal(pixelsLookBlank([]), true);
});
