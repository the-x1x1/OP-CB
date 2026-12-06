import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { LibraryFindAnswer, ReferenceSearchAnswer } from '@opcb/ipc-contract';
import { askLibrary, askPrompt, withoutThinking, type LibraryAskDeps } from './library-ask.js';

const burns = 'Burns. Cool the burn at once with clean cold water for at least 10 minutes. Do not use butter or oil.';

function deps(over: Partial<LibraryAskDeps> = {}, prompts: string[] = []): LibraryAskDeps {
  let t = 1_000;
  return {
    passages: async (): Promise<LibraryFindAnswer> => ({
      hits: [
        { bookId: 'a'.repeat(32), bookTitle: 'Where There Is No Doctor', key: 'wtnd/10', title: 'Burns', text: burns },
        { bookId: 'a'.repeat(32), bookTitle: 'Where There Is No Doctor', key: 'wtnd/x', title: 'Burn', text: 'short' },
      ],
      searched: 3,
      notes: [],
    }),
    searchReferences: async (): Promise<ReferenceSearchAnswer> => ({
      hits: [{ id: 'cdc-wound-care', title: 'Emergency Wound Care', page: 1, snippet: 'clean the wound', score: 2 }],
      searched: 2,
      unreadable: [],
    }),
    referencePage: async () => 'Clean the wound with soap and clean water.',
    generate: async (_m, prompt) => {
      prompts.push(prompt);
      return { ok: true, text: '<think>hmm</think>Cool it with water [1]. Keep it clean [2].', tokensPerSecond: 5 };
    },
    now: () => (t += 500),
    ...over,
  };
}

test('library question: the model gets only the pages found, numbered, and the answer lists them', async () => {
  const prompts: string[] = [];
  const a = await askLibrary(deps({}, prompts), { question: 'How do I treat a burn?', model: 'qwen3:8b' });
  assert.equal(a.ok, true);
  assert.equal(a.grounded, true);
  assert.equal(a.text, 'Cool it with water [1]. Keep it clean [2].', 'the thinking block is not shown');
  assert.deepEqual(
    a.sources.map((s) => [s.n, s.kind, s.title, s.from]),
    [
      [1, 'book', 'Burns', 'Where There Is No Doctor'],
      [2, 'reference', 'Emergency Wound Care', 'Emergency Wound Care'],
    ],
    'a page with almost no text is not given to the model',
  );
  assert.equal(a.sources[0]?.key, 'wtnd/10');
  assert.equal(a.sources[1]?.page, 1);
  assert.equal(a.searched, 5);
  assert.equal(prompts.length, 1);
  assert.match(prompts[0]!, /\[1\] Burns — Where There Is No Doctor\nBurns\. Cool the burn/);
  assert.match(prompts[0]!, /\[2\] Emergency Wound Care, page 1\nClean the wound with soap/);
  assert.match(prompts[0]!, /QUESTION: How do I treat a burn\?\nANSWER:$/);
});

test('library question: nothing found → the model is not asked, and the answer says so', async () => {
  const prompts: string[] = [];
  const a = await askLibrary(
    deps(
      {
        passages: async () => ({ hits: [], searched: 4, notes: [] }),
        searchReferences: async () => ({ hits: [], searched: 1, unreadable: [] }),
      },
      prompts,
    ),
    { question: 'Who won the 1987 World Series?', model: 'qwen3:8b' },
  );
  assert.equal(a.ok, false);
  assert.equal(a.grounded, false);
  assert.equal(prompts.length, 0);
  assert.match(a.message ?? '', /model was not asked/);
});

test('library question: a reference search that fails leaves the books; a model that fails is said', async () => {
  const a = await askLibrary(
    deps({
      searchReferences: async () => {
        throw new Error('disk gone');
      },
      generate: async () => ({ ok: false, message: 'Ollama did not answer on its port — is it running?' }),
    }),
    { question: 'burns', model: 'qwen3:8b' },
  );
  assert.equal(a.ok, false);
  assert.equal(a.sources.length, 1);
  assert.match(a.message ?? '', /Ollama did not answer/);
});

test('library question: helpers', () => {
  assert.equal(withoutThinking('<think>\nlong\n</think>\n\nAnswer.'), 'Answer.');
  assert.equal(withoutThinking('No think block.'), 'No think block.');
  const p = askPrompt('q?', [{ n: 1, label: 'L', text: 'T' }]);
  assert.match(p, /Use ONLY the numbered library pages/);
  assert.match(p, /\[1\] L\nT\n/);
});
