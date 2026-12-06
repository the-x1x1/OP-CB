/**
 * Finding the library pages that answer a question (ADR-015, 0.7.7).
 *
 * 0.7.6 gave the whole question to the title search and kept the shortest titles, so a
 * question such as “How do I make water safe to drink?” was answered from the articles titled
 * “Make” and “Safe”. Here the question is cut down to its subject words, titles are looked up
 * by those words and by the pairs of them, and each candidate page is then read and scored by
 * how many of the subject words its text holds. The page the model gets is the stretch of the
 * text where those words are, not only its first lines.
 *
 * Pure helpers; ZimLibrary.passages does the reading.
 */

/** Words that say how a question is asked, not what it is about. */
const QUESTION_WORDS = new Set(
  (
    'a about after again all also am an and any are as at be because been before being best between both but by ' +
    'can could did do does doing done during each else ever every few for from get gets getting give go going ' +
    'good got had has have having he her here him his how i if in into is it its just keep know like make makes ' +
    'making many may me might more most much must my need needs no not now of off on once one only or other our ' +
    'out over own please really right same say see she should so some someone something such take tell than that ' +
    'the their them then there these they thing things this those through to too try under until up us use used ' +
    'using very want was way ways we well were what whats when where which while who whom why will with without ' +
    'would you your yourself'
  ).split(' '),
);

/** The subject words of a question, in its order, lower case, each once (at most eight). */
export function subjectWords(question: string): string[] {
  const out: string[] = [];
  for (const raw of question.toLowerCase().split(/[^\p{L}\p{N}]+/u)) {
    const w = raw.replace(/'s$/, '');
    if (w.length < 3 || QUESTION_WORDS.has(w) || /^\d+$/.test(w) || out.includes(w)) continue;
    out.push(w);
    if (out.length >= 8) break;
  }
  return out;
}

/** The stem a word is matched by: “drinking” and “drinks” match “drink”, “safety” matches “safe”. */
export function stem(word: string): string {
  let w = word.toLowerCase();
  for (const end of ['ing', 'ies', 'es', 'ed', 's'])
    if (w.length - end.length >= 4 && w.endsWith(end)) {
      w = end === 'ies' ? `${w.slice(0, -3)}y` : w.slice(0, -end.length);
      break;
    }
  return w;
}

/** Whether a token of a text is one of the subject words (or a longer form of it). */
function matches(token: string, s: string): boolean {
  return token === s || (s.length >= 4 && token.startsWith(s));
}

function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

/**
 * Title prefixes to look up, at most ten: all the subject words, each neighbouring pair, each
 * word, then the pairs turned round and with an “-ing” first word (“drinking water”).
 */
export function titleQueries(words: readonly string[]): string[] {
  const out: string[] = [];
  const add = (s: string) => {
    if (s && !out.includes(s)) out.push(s);
  };
  if (words.length > 1) add(words.join(' '));
  for (let i = 0; i + 1 < words.length; i++) add(`${words[i]} ${words[i + 1]}`);
  for (const w of words) add(w);
  // A later word put first: questions name the action last, titles name it first.
  for (let i = words.length - 1; i > 0; i--)
    for (let j = 0; j < i; j++) {
      const s = stem(words[i]!);
      if (!s.endsWith('e') && s.length >= 4) add(`${s}ing ${words[j]}`);
      add(`${words[i]} ${words[j]}`);
    }
  return out.slice(0, 10);
}

/** The share of the subject words a title holds (0–1), less a little for each other word in it. */
export function titleScore(title: string, words: readonly string[]): number {
  if (!words.length) return 0;
  const t = tokens(title);
  const stems = words.map(stem);
  const hit = stems.filter((s) => t.some((tok) => matches(tok, s))).length;
  if (!hit) return 0;
  const other = t.filter((tok) => !stems.some((s) => matches(tok, s))).length;
  return hit / words.length - Math.min(other, 6) * 0.03;
}

/** A disambiguation page: a list of other articles, never an answer. */
export function isListOfMeanings(text: string): boolean {
  return /\bmay (also )?refer to\b|\bmay mean\b|\bis a disambiguation\b/i.test(text.slice(0, 800));
}

/** How often each subject word (by its stem) is in a text, in the order of `words`. */
export function wordCounts(text: string, words: readonly string[]): number[] {
  const stems = words.map(stem);
  const counts = stems.map(() => 0);
  const re = /[\p{L}\p{N}]+/gu;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const tok = m[0].toLowerCase();
    const which = stems.findIndex((s) => matches(tok, s));
    if (which >= 0) counts[which]!++;
  }
  return counts;
}

/**
 * How much each subject word counts, from how many of the candidate pages hold it: a word on
 * every page (“treat”, “high”) says little, a word on few (“burn”, “hilo”) says much.
 */
export function wordWeights(countsByPage: readonly (readonly number[])[], n: number): number[] {
  const pages = countsByPage.length;
  return Array.from({ length: n }, (_, i) => {
    const df = countsByPage.filter((c) => (c[i] ?? 0) > 0).length;
    return Math.log((pages + 1) / (df + 0.5)) + 0.1;
  });
}

/**
 * The stretch of `text` (about `size` characters) that holds the most of the subject words
 * (the weightier first), and the share of the words found anywhere in it (0–1).
 */
export function bestPassage(
  text: string,
  words: readonly string[],
  size: number,
  weights: readonly number[] = words.map(() => 1),
): { passage: string; coverage: number } {
  const stems = words.map(stem);
  if (!stems.length || !text) return { passage: text.slice(0, size), coverage: 0 };
  const re = /[\p{L}\p{N}]+/gu;
  const found: { at: number; which: number }[] = [];
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const tok = m[0].toLowerCase();
    const which = stems.findIndex((s) => matches(tok, s));
    if (which >= 0) found.push({ at: m.index, which });
  }
  const coverage = new Set(found.map((f) => f.which)).size / stems.length;
  if (!found.length) return { passage: text.slice(0, size), coverage: 0 };
  // The window whose different words weigh the most, then with the most mentions.
  let best = { start: 0, value: -1 };
  let j = 0;
  for (let i = 0; i < found.length; i++) {
    while (found[j]!.at < found[i]!.at - size * 0.7) j++;
    const kinds = new Set<number>();
    for (let k = j; k <= i; k++) kinds.add(found[k]!.which);
    let value = (i - j + 1) * 0.01;
    for (const w of kinds) value += weights[w] ?? 1;
    if (value > best.value) best = { start: found[j]!.at, value };
  }
  // Begin a little before the first word, at the start of a sentence or line where one is near.
  let start = Math.max(0, best.start - Math.floor(size * 0.15));
  const cut = Math.max(text.lastIndexOf('\n', best.start), text.lastIndexOf('. ', best.start));
  if (cut >= start - size * 0.15 && cut < best.start) start = cut + (text[cut] === '.' ? 2 : 1);
  if (start < size * 0.15) start = 0;
  return { passage: text.slice(start, start + size).trim(), coverage };
}

/**
 * A page's score: the weighted share of the subject words its text holds counts most, then how
 * often the weightier words come up, then its title, then a practical book.
 */
export function passageScore(p: {
  counts: readonly number[];
  weights: readonly number[];
  title: number;
  bonus: number;
}): number {
  const total = p.weights.reduce((a, b) => a + b, 0) || 1;
  let cover = 0;
  let often = 0;
  p.counts.forEach((c, i) => {
    const w = p.weights[i] ?? 0;
    if (c > 0) cover += w;
    often += w * Math.min(1, Math.log(1 + c) / Math.log(11));
  });
  return (cover / total) * 3 + (often / total) * 1.5 + p.title * 1.5 + p.bonus * 0.4;
}

/** Books written for emergencies and getting by, read first when the scores are close. */
const PRACTICAL_BOOK =
  /hesperian|mdwiki|medicine|medline|wikem|borden|first.?aid|survival|prepper|ready\.gov|post-disaster|zimgit|appropedia|armypubs|army|cd3wd|self.?reliance|lrnselfreliance|water|food|outdoors|energypedia|gardening|cooking/i;

export function bookBonus(book: { title: string; name?: string; file: string }): number {
  return PRACTICAL_BOOK.test(`${book.file} ${book.name ?? ''} ${book.title}`) ? 1 : 0;
}
