import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Other OP-CB libraries on drives plugged into this computer (0.7.10): the library folder of a
 * portable OP-CB (`OP-CB\OP-CB-data\library` at the top of a drive). The installed app reads its
 * books too, while the drive is plugged in, so a drive carrying a library does not need its own
 * copy of the app started (ADR-015 amendment 2026-12-09).
 *
 * Only that one place on each drive is looked at, never searched below; nothing is written there
 * (downloads still go to this app's own folder); a drive that is gone takes its books with it.
 */

const PORTABLE_LIBRARY = ['OP-CB', 'OP-CB-data', 'library'] as const;

export interface FindOptions {
  platform?: NodeJS.Platform;
  /** Linux: the user whose removable drives are under /media/<user> and /run/media/<user>. */
  user?: string;
  /** Tests: whether a folder is there (a directory). */
  isDir?: (p: string) => Promise<boolean>;
  /** Tests: the folders in a folder (Linux mount roots). */
  listDirs?: (p: string) => Promise<string[]>;
  /** How long one drive may take to answer (a sleeping or network drive), default 1.5 s. */
  timeoutMs?: number;
}

function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(fallback), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      () => {
        clearTimeout(t);
        resolve(fallback);
      },
    );
  });
}

const realIsDir = (p: string) =>
  fs.stat(p).then(
    (st) => st.isDirectory(),
    () => false,
  );
const realListDirs = (p: string) =>
  fs.readdir(p, { withFileTypes: true }).then(
    (es) => es.filter((e) => e.isDirectory() || e.isSymbolicLink()).map((e) => path.join(p, e.name)),
    () => [] as string[],
  );

function same(a: string, b: string, platform: NodeJS.Platform): boolean {
  const norm = (p: string) => {
    const r = (platform === 'win32' ? path.win32 : path.posix).resolve(p).replace(/[\\/]+$/, '');
    return platform === 'win32' ? r.toLowerCase() : r;
  };
  return norm(a) === norm(b);
}

/** The library folders of other OP-CBs on the drives plugged in now (not `ownDir`), at most eight. */
export async function findOtherLibraries(ownDir: string, o: FindOptions = {}): Promise<string[]> {
  const platform = o.platform ?? process.platform;
  const isDir = o.isDir ?? realIsDir;
  const listDirs = o.listDirs ?? realListDirs;
  const ms = o.timeoutMs ?? 1500;
  let roots: string[] = [];
  if (platform === 'win32') {
    // Drive letters D: to Z: (A: and B: are floppy letters, C: the system drive).
    roots = 'DEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((l) => `${l}:\\`);
  } else if (platform === 'linux') {
    let user = o.user;
    if (user === undefined)
      try {
        user = os.userInfo().username;
      } catch {
        user = '';
      }
    const parents = [...(user ? [`/media/${user}`, `/run/media/${user}`] : []), '/media', '/mnt'];
    const lists = await Promise.all(parents.map((p) => withTimeout(listDirs(p), ms, [] as string[])));
    roots = [...new Set(lists.flat())];
  } else if (platform === 'darwin') {
    roots = await withTimeout(listDirs('/Volumes'), ms, [] as string[]);
  }
  const join = platform === 'win32' ? path.win32.join : path.posix.join;
  const candidates = roots.slice(0, 64).map((r) => join(r, ...PORTABLE_LIBRARY));
  const found = await Promise.all(candidates.map((c) => withTimeout(isDir(c), ms, false)));
  return candidates.filter((c, i) => found[i] && !same(c, ownDir, platform)).slice(0, 8);
}
