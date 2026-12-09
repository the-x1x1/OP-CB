import { test } from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startRuntime } from '../helpers/harness.js';
import { buildZim, type ZimItemSpec } from '../helpers/zim-file.js';

const book = (title: string): ZimItemSpec[] => [
  { ns: 'M', path: 'Title', body: title, plain: true },
  { ns: 'W', path: 'mainPage', redirect: 'C/index' },
  { ns: 'C', path: 'index', title, mime: 'text/html', body: `<html><body><h1>${title}</h1><p>Text.</p></body></html>` },
];

test('library: the books of an OP-CB library on a drive plugged in are on the shelf, read only', async () => {
  const drive = await fs.mkdtemp(path.join(os.tmpdir(), 'opcb-drive-'));
  const driveLibrary = path.join(drive, 'OP-CB', 'OP-CB-data', 'library');
  await fs.mkdir(driveLibrary, { recursive: true });
  let plugged = true;
  const h = await startRuntime({ otherLibraries: async () => (plugged ? [driveLibrary] : []) });
  try {
    await fs.mkdir(path.join(h.dataDir, 'library'), { recursive: true });
    await fs.writeFile(
      path.join(h.dataDir, 'library', 'mine.zim'),
      buildZim(book('My book'), { minor: 2, uuid: 'a'.repeat(32) }),
    );
    await fs.writeFile(
      path.join(driveLibrary, 'drive.zim'),
      buildZim(book('Drive book'), { minor: 2, uuid: 'b'.repeat(32) }),
    );
    // The same book on both: shown once.
    await fs.writeFile(
      path.join(driveLibrary, 'mine-copy.zim'),
      buildZim(book('My book'), { minor: 2, uuid: 'a'.repeat(32) }),
    );

    const shelf = await h.client.request('library.shelf', undefined);
    assert.deepEqual(shelf.books.map((b) => b.title).sort(), ['Drive book', 'My book']);
    assert.deepEqual(shelf.otherFolders, [driveLibrary]);
    const lib = h.runtime.core.zimLibrary;
    const r = await lib.lookup('b'.repeat(32), (await lib.mainKey('b'.repeat(32)))!);
    assert.equal(r.kind, 'item');
    const ask = await lib.passages('drive book text', { max: 3 });
    assert.ok(ask.searched >= 2);

    // Unplugged: its books go, ours stay.
    plugged = false;
    const after = await h.client.request('library.shelf', undefined);
    assert.deepEqual(
      after.books.map((b) => b.title),
      ['My book'],
    );
    assert.equal(after.otherFolders, undefined);
  } finally {
    await h.dispose();
    await fs.rm(drive, { recursive: true, force: true });
  }
});
