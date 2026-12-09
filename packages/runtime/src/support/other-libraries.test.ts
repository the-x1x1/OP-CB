import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findOtherLibraries } from './other-libraries.js';

test('other libraries (Windows): a portable OP-CB library on another drive, not our own', async () => {
  const there = new Set(['D:\\OP-CB\\OP-CB-data\\library', 'E:\\OP-CB\\OP-CB-data\\library']);
  const asked: string[] = [];
  const found = await findOtherLibraries('e:\\op-cb\\OP-CB-data\\library\\', {
    platform: 'win32',
    isDir: async (p) => (asked.push(p), there.has(p)),
  });
  assert.deepEqual(found, ['D:\\OP-CB\\OP-CB-data\\library'], 'our own library (E:, any case) is not counted twice');
  assert.ok(!asked.some((p) => /^[ABC]:/.test(p)), 'A:, B: and C: are not looked at');
  assert.ok(
    asked.every((p) => /^[D-Z]:\\OP-CB\\OP-CB-data\\library$/.test(p)),
    'only that one place on each drive',
  );
});

test('other libraries (Linux): removable drives under /media and /run/media; a slow drive is passed over', async () => {
  const dirs: Record<string, string[]> = {
    '/media/ana': ['/media/ana/easystore', '/media/ana/CAMERA'],
    '/run/media/ana': [],
    '/media': ['/media/ana'],
    '/mnt': ['/mnt/field'],
  };
  const found = await findOtherLibraries('/home/ana/.config/OP-CB/library', {
    platform: 'linux',
    user: 'ana',
    listDirs: async (p) => dirs[p] ?? [],
    isDir: async (p) => {
      if (p.startsWith('/mnt/field')) return new Promise<boolean>(() => undefined); // never answers
      return p === '/media/ana/easystore/OP-CB/OP-CB-data/library';
    },
    timeoutMs: 50,
  });
  assert.deepEqual(found, ['/media/ana/easystore/OP-CB/OP-CB-data/library']);
  assert.deepEqual(await findOtherLibraries('/x', { platform: 'aix' as NodeJS.Platform }), []);
});
