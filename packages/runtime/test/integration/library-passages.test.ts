import { test } from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { startRuntime } from '../helpers/harness.js';
import { buildZim, type ZimItemSpec } from '../helpers/zim-file.js';

const html = (t: string, body: string) =>
  `<html><head><title>${t}</title></head><body><h1>${t}</h1>${body}</body></html>`;
const filler = 'Unrelated history of the subject, with dates and names. '.repeat(40);

/** An encyclopedia with one-word titles that 0.7.6 put first, and the article that answers. */
const encyclopedia: ZimItemSpec[] = [
  { ns: 'M', path: 'Title', body: 'Encyclopedia', plain: true },
  { ns: 'W', path: 'mainPage', redirect: 'C/index' },
  { ns: 'C', path: 'index', title: 'Main page', mime: 'text/html', body: html('Main page', '<p>Welcome.</p>') },
  {
    ns: 'C',
    path: 'Make',
    title: 'Make',
    mime: 'text/html',
    body: html('Make', `<p>Make is a build tool. ${filler}</p>`),
  },
  {
    ns: 'C',
    path: 'Safe',
    title: 'Safe',
    mime: 'text/html',
    body: html('Safe', `<p>A safe is a locked box for valuables. ${filler}</p>`),
  },
  {
    ns: 'C',
    path: 'Safe_(disambiguation)',
    title: 'Safety',
    mime: 'text/html',
    body: html('Safety', '<p>Safety may refer to: water safety, road safety.</p>'),
  },
  {
    ns: 'C',
    path: 'Drinking_water',
    title: 'Drinking water',
    mime: 'text/html',
    body: html(
      'Drinking water',
      `<p>${filler}</p><p>To make water safe to drink, boil it for one minute, or add two drops of bleach per litre and wait thirty minutes.</p>`,
    ),
  },
];

/** A practical book whose chapter is about water. */
const health: ZimItemSpec[] = [
  { ns: 'M', path: 'Title', body: 'Hesperian Health Guides', plain: true },
  { ns: 'M', path: 'Name', body: 'hesperian_en_all', plain: true },
  { ns: 'W', path: 'mainPage', redirect: 'C/index' },
  {
    ns: 'C',
    path: 'index',
    title: 'Hesperian Health Guides',
    mime: 'text/html',
    body: html('Hesperian', '<p>Books.</p>'),
  },
  {
    ns: 'C',
    path: 'cgeh/6',
    title: 'Water (A Community Guide to Environmental Health)',
    mime: 'text/html',
    body: html(
      'Water',
      `<details><summary>Text of this page</summary><pre>Safe drinking water. Filter cloudy water through cloth, then disinfect it: boiling, sunlight (SODIS) in clear bottles for six hours, or chlorine. Store drinking water covered.</pre></details>`,
    ),
  },
  {
    ns: 'C',
    path: 'wtnd/13',
    title: 'Some very common sicknesses (Where There Is No Doctor)',
    mime: 'text/html',
    body: html(
      'Some very common sicknesses',
      '<pre>Diarrhea. Signs of dehydration in a baby: sunken soft spot, dry mouth, little or no urine. Give rehydration drink.</pre>',
    ),
  },
];

test('library passages: a question finds the pages about its subject, not the one-word titles', async () => {
  const h = await startRuntime();
  try {
    const dir = path.join(h.dataDir, 'library');
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'encyclopedia.zim'), buildZim(encyclopedia, { minor: 2, uuid: '1'.repeat(32) }));
    // The same encyclopedia twice (as WikiMed and MDWiki are): its article is given once.
    await fs.writeFile(
      path.join(dir, 'encyclopedia-copy.zim'),
      buildZim(encyclopedia, { minor: 2, uuid: '3'.repeat(32) }),
    );
    await fs.writeFile(
      path.join(dir, 'hesperian_en_all_2026-12.zim'),
      buildZim(health, { minor: 2, uuid: '2'.repeat(32) }),
    );
    const lib = h.runtime.core.zimLibrary;
    const r = await lib.passages('How do I make water safe to drink?', { max: 5, chars: 300 });
    const titles = r.hits.map((x) => x.title);
    assert.ok(titles.includes('Drinking water'), titles.join(' | '));
    assert.ok(titles.includes('Water (A Community Guide to Environmental Health)'), titles.join(' | '));
    assert.ok(!titles.includes('Make') && !titles.includes('Safe'), `one-word titles left out: ${titles.join(' | ')}`);
    assert.ok(!titles.includes('Safety'), 'a list of meanings is not a page to answer from');
    assert.ok(titles.indexOf('Drinking water') < 2);
    const drinking = r.hits.find((x) => x.title === 'Drinking water')!;
    assert.match(
      drinking.text ?? '',
      /boil it for one minute/,
      'the passage is the part about the question, not the start',
    );
    assert.ok((drinking.text ?? '').length <= 300);
    assert.equal(titles.filter((t) => t === 'Drinking water').length, 1, 'one article once');
    assert.equal(r.searched, 3);
    // A small practical book is read through: the chapter's title does not name the subject.
    const d = await lib.passages('What are the signs of dehydration in a baby?', { max: 3, chars: 300 });
    assert.equal(d.hits[0]?.title, 'Some very common sicknesses (Where There Is No Doctor)');
    assert.deepEqual((await lib.passages('how do I', {})).hits, []);
  } finally {
    await h.dispose();
  }
});
