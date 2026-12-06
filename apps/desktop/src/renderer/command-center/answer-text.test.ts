import { test } from 'node:test';
import assert from 'node:assert/strict';
import { answerBlocks, inlineParts } from './answer-text.js';

test('answer text: the Markdown a model writes, read as headings, lists and emphasis', () => {
  const blocks = answerBlocks(
    '**Steps:**\n1. Boil the water [1].\n2. Let it cool.\n\n**Warnings:**\n- Do not drink *cloudy* water [6].\n\nThe pages do not cover `chlorine` doses.',
  );
  assert.deepEqual(
    blocks.map((b) => b.kind),
    ['heading', 'list', 'heading', 'list', 'para'],
  );
  assert.deepEqual(blocks[0], { kind: 'heading', parts: [{ kind: 'text', text: 'Steps' }] });
  const steps = blocks[1] as Extract<(typeof blocks)[number], { kind: 'list' }>;
  assert.equal(steps.ordered, true);
  assert.equal(steps.start, 1);
  assert.deepEqual(steps.items[0], [{ kind: 'text', text: 'Boil the water [1].' }]);
  const warn = blocks[3] as Extract<(typeof blocks)[number], { kind: 'list' }>;
  assert.equal(warn.ordered, false);
  assert.deepEqual(warn.items[0], [
    { kind: 'text', text: 'Do not drink ' },
    { kind: 'em', text: 'cloudy' },
    { kind: 'text', text: ' water [6].' },
  ]);
  assert.deepEqual(blocks[4], {
    kind: 'para',
    parts: [
      { kind: 'text', text: 'The pages do not cover ' },
      { kind: 'code', text: 'chlorine' },
      { kind: 'text', text: ' doses.' },
    ],
  });
});

test('answer text: plain text and stray marks stay text; markup is never made', () => {
  assert.deepEqual(inlineParts('2 * 3 = 6 and a_b_c'), [{ kind: 'text', text: '2 * 3 = 6 and a_b_c' }]);
  assert.deepEqual(inlineParts('<b>x</b> **y**'), [
    { kind: 'text', text: '<b>x</b> ' },
    { kind: 'strong', text: 'y' },
  ]);
  assert.deepEqual(answerBlocks(''), []);
});
