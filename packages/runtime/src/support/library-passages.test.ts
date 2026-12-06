import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bestPassage, isListOfMeanings, stem, subjectWords, titleQueries, titleScore } from './library-passages.js';

test('library passages: the subject words of a question', () => {
  assert.deepEqual(subjectWords('How do I make water safe to drink?'), ['water', 'safe', 'drink']);
  assert.deepEqual(subjectWords("What's the best way to treat a snake bite?"), ['treat', 'snake', 'bite']);
  assert.deepEqual(subjectWords('how do I'), []);
  assert.equal(stem('drinking'), 'drink');
  assert.equal(stem('burns'), 'burn');
  assert.equal(stem('injuries'), 'injury');
});

test('library passages: titles looked up, and scored by the subject words they hold', () => {
  const q = titleQueries(['water', 'safe', 'drink']);
  assert.equal(q[0], 'water safe drink');
  assert.ok(q.includes('water') && q.includes('drink') && q.includes('drinking water'));
  assert.ok(q.length <= 10);
  const w = ['water', 'safe', 'drink'];
  assert.ok(titleScore('Drinking water', w) > titleScore('Water', w));
  assert.ok(titleScore('Water', w) > titleScore('Water (album by a band)', w));
  assert.equal(titleScore('Make', w), 0);
  assert.equal(isListOfMeanings('Safe may refer to: a box'), true);
  assert.equal(isListOfMeanings('A safe is a box'), false);
});

test('library passages: the stretch of a page that holds the words', () => {
  const text = `${'Other things entirely. '.repeat(100)}Boil drinking water to make it safe. ${'More other things. '.repeat(100)}`;
  const p = bestPassage(text, ['water', 'safe', 'drink'], 200);
  assert.equal(p.coverage, 1);
  assert.match(p.passage, /Boil drinking water to make it safe/);
  assert.ok(p.passage.length <= 200);
  assert.equal(bestPassage('nothing here', ['water'], 50).coverage, 0);
});
