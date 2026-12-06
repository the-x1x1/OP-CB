import type {
  LibraryAskAnswer,
  LibraryAskRequest,
  LibraryAskSource,
  LibraryFindAnswer,
  ReferenceSearchAnswer,
} from '@opcb/ipc-contract';

/**
 * Questions answered from the operator's own library (ADR-015, 2026-12-03).
 *
 * 1. The ZIM books are searched by the question's subject words (`ZimLibrary.passages`: titles
 *    by those words, then each likely page read and scored by the words its text holds; 0.7.7)
 *    and the downloaded emergency references by their words (`ReferenceSearch`).
 * 2. The best few pages, numbered, are the only material put in front of the local model,
 *    with an instruction to answer from them alone and to cite them as [1], [2], …
 * 3. The answer comes back with those pages, so the operator can open each one and check.
 *
 * Nothing leaves the computer: the model is the operator's own Ollama on loopback
 * (`LocalServices.generate`). When nothing in the library matches, the model is not asked at
 * all and the answer says so — it never falls back to the model's own knowledge.
 */

export interface LibraryAskDeps {
  /** The best pages for a question, each with the stretch of its text that answers it. */
  passages(question: string, max: number, chars: number, signal?: AbortSignal): Promise<LibraryFindAnswer>;
  searchReferences(query: string, signal?: AbortSignal): Promise<ReferenceSearchAnswer>;
  /** The text of one page of a downloaded reference (1-based), or undefined. */
  referencePage(id: string, page: number): Promise<string | undefined>;
  generate(
    model: string,
    prompt: string,
    signal?: AbortSignal,
  ): Promise<{ ok: true; text: string; tokensPerSecond?: number } | { ok: false; message: string }>;
  now(): number;
}

export const MAX_BOOK_PAGES = 5;
export const MAX_REFERENCE_PAGES = 3;
/** Characters of each page given to the model. */
export const PAGE_CHARS = 1500;
const MAX_ANSWER = 6000;

/** The prompt: the rules, the numbered pages, the question. Exported for tests. */
export function askPrompt(question: string, pages: readonly { n: number; label: string; text: string }[]): string {
  return [
    'You answer questions for someone who may be without internet, doctors or other help.',
    'Use ONLY the numbered library pages below. Cite the pages you use like [1] or [2].',
    'If the pages do not answer the question, say plainly that the library pages found do not cover it,',
    'and suggest what to look up instead. Never add facts that are not in the pages.',
    'Keep the answer short and practical: steps first, warnings included.',
    '',
    'LIBRARY PAGES:',
    ...pages.map((p) => `[${p.n}] ${p.label}\n${p.text}\n`),
    `QUESTION: ${question}`,
    'ANSWER:',
  ].join('\n');
}

/** Removes a reasoning model's `<think>…</think>` block, kept out of the answer shown. */
export function withoutThinking(text: string): string {
  return text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
}

export async function askLibrary(
  deps: LibraryAskDeps,
  req: LibraryAskRequest,
  signal?: AbortSignal,
): Promise<LibraryAskAnswer> {
  const started = deps.now();
  const at = () => new Date(deps.now()).toISOString();
  const base = { model: req.model, question: req.question };

  const [books, refs] = await Promise.all([
    deps.passages(req.question, MAX_BOOK_PAGES, PAGE_CHARS, signal),
    deps
      .searchReferences(req.question.slice(0, 200), signal)
      .catch((): ReferenceSearchAnswer => ({ hits: [], searched: 0, unreadable: [] })),
  ]);

  const sources: LibraryAskSource[] = [];
  const pages: { n: number; label: string; text: string }[] = [];
  for (const h of books.hits) {
    if (pages.length >= MAX_BOOK_PAGES) break;
    const text = (h.text ?? '').trim();
    if (text.length < 40) continue;
    const n = pages.length + 1;
    pages.push({ n, label: `${h.title} — ${h.bookTitle}`, text: text.slice(0, PAGE_CHARS) });
    sources.push({ n, kind: 'book', title: h.title, from: h.bookTitle, bookId: h.bookId, key: h.key });
  }
  for (const h of refs.hits.slice(0, MAX_REFERENCE_PAGES)) {
    const text = ((await deps.referencePage(h.id, h.page).catch(() => undefined)) ?? h.snippet).trim();
    if (!text) continue;
    const n = pages.length + 1;
    pages.push({ n, label: `${h.title}, page ${h.page}`, text: text.slice(0, PAGE_CHARS) });
    sources.push({ n, kind: 'reference', title: h.title, from: h.title, referenceId: h.id, page: h.page });
  }
  const searched = books.searched + refs.searched;

  if (!pages.length)
    return {
      ...base,
      ok: false,
      message:
        'Nothing in the library matched this question, so the model was not asked. ' +
        'Try naming the subject plainly (for example “burns” or “water purification”).',
      sources: [],
      searched,
      elapsedMs: deps.now() - started,
      grounded: false,
      at: at(),
    };

  const r = await deps.generate(req.model, askPrompt(req.question, pages), signal);
  if (!r.ok)
    return {
      ...base,
      ok: false,
      message: r.message,
      sources,
      searched,
      elapsedMs: deps.now() - started,
      grounded: false,
      at: at(),
    };
  return {
    ...base,
    ok: true,
    text: withoutThinking(r.text).slice(0, MAX_ANSWER),
    sources,
    searched,
    elapsedMs: deps.now() - started,
    ...(r.tokensPerSecond !== undefined ? { tokensPerSecond: r.tokensPerSecond } : {}),
    grounded: true,
    at: at(),
  };
}
