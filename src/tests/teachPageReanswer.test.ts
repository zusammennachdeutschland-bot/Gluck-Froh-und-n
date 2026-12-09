import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  resolveTeachReanswer,
  removeTeachWrongItem,
  type TeachAnswerOutcome
} from '../shared/components/LernstudioTeachPage';
import type { LernstudioItem } from '../types/lernstudio';

// X-P2-12 — wrong-answer lock bypassed by "Previous" on the teach page
// (REVIEW-2026-12-01-extra-ar.md). The child answers wrong (-50, word
// recorded in the review list), presses "Previous" then "Next", returns to
// the same question and answers correctly (+100) — the word stayed in the
// review list and stars could be inflated without limit. Fix: answered
// questions are tracked per stage (ref map, keyed `s<stage>:<index>` /
// `gram:<exerciseIndex>`); a re-answer grants no stars a second time, and
// a correct answer after a wrong one removes the word from the review list.
// The pure decision lives in resolveTeachReanswer
// (LernstudioTeachPage.tsx); the source-level pins below lock the wiring
// around it (every star change gated on firstAnswer, review-list removal
// on wasWrongBefore, tracking never cleared by "Previous") so a later edit
// cannot silently reintroduce the farming.
// Run with:
//   npx tsx src/tests/teachPageReanswer.test.ts

console.log('--- Running Teach Page Re-answer Unit Tests (X-P2-12) ---');

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function check(name: string, fn: () => void): void {
  fn();
  process.stdout.write(`✓ ${name}\n`);
}

const word = (id: string): LernstudioItem => ({
  id,
  german: 'Haus',
  arabic: 'بيت',
  emoji: '🏠'
});

// Simulate the handler star ledger exactly as the component wires it:
// stars change ONLY when the decision says firstAnswer.
function applyStars(stars: number, correct: boolean, firstAnswer: boolean): number {
  if (!firstAnswer) return stars;
  return correct ? stars + 100 : Math.max(0, stars - 50);
}

// ---------------------------------------------------------- pure decision
check('first correct answer is a first answer', () => {
  const answered = new Map<string, TeachAnswerOutcome>();
  assert.deepEqual(resolveTeachReanswer(answered, 's2:0', true), {
    firstAnswer: true,
    wasWrongBefore: false
  });
});

check('first wrong answer is a first answer, not a re-answer', () => {
  const answered = new Map<string, TeachAnswerOutcome>();
  assert.deepEqual(resolveTeachReanswer(answered, 's2:0', false), {
    firstAnswer: true,
    wasWrongBefore: false
  });
});

check('re-answering after Previous grants no stars a second time', () => {
  const answered = new Map<string, TeachAnswerOutcome>();
  let stars = 0;
  // First pass: correct, +100.
  const first = resolveTeachReanswer(answered, 's3:2', true);
  stars = applyStars(stars, true, first.firstAnswer);
  assert.equal(stars, 100);
  // "Previous" then "Next" back to the same question, correct again.
  const second = resolveTeachReanswer(answered, 's3:2', true);
  assert.deepEqual(second, { firstAnswer: false, wasWrongBefore: false });
  stars = applyStars(stars, true, second.firstAnswer);
  assert.equal(stars, 100, 'second correct answer on the same question must not add stars');
  // And again — no limit to farm.
  const third = resolveTeachReanswer(answered, 's3:2', true);
  stars = applyStars(stars, true, third.firstAnswer);
  assert.equal(stars, 100);
});

check('wrong then correct: no stars on the re-answer, word leaves the review list', () => {
  const answered = new Map<string, TeachAnswerOutcome>();
  let stars = 0;
  let wrongItems: LernstudioItem[] = [];
  // First pass: wrong, -50, word recorded.
  const first = resolveTeachReanswer(answered, 's2:0', false);
  stars = applyStars(stars, false, first.firstAnswer);
  if (first.firstAnswer) wrongItems = [...wrongItems, word('w1')];
  assert.equal(stars, 0);
  assert.deepEqual(wrongItems.map((w) => w.id), ['w1']);
  // "Previous" then "Next", correct this time.
  const second = resolveTeachReanswer(answered, 's2:0', true);
  assert.deepEqual(second, { firstAnswer: false, wasWrongBefore: true });
  stars = applyStars(stars, true, second.firstAnswer);
  if (second.wasWrongBefore) wrongItems = removeTeachWrongItem(wrongItems, 'w1');
  assert.equal(stars, 0, 'correct re-answer after a wrong one grants no stars');
  assert.deepEqual(wrongItems, [], 'word must leave the review list once answered correctly');
});

check('wrong then wrong: no second penalty, no duplicate review entry', () => {
  const answered = new Map<string, TeachAnswerOutcome>();
  let stars = 200;
  const first = resolveTeachReanswer(answered, 's4:1', false);
  stars = applyStars(stars, false, first.firstAnswer);
  assert.equal(stars, 150);
  const second = resolveTeachReanswer(answered, 's4:1', false);
  assert.deepEqual(second, { firstAnswer: false, wasWrongBefore: false });
  stars = applyStars(stars, false, second.firstAnswer);
  assert.equal(stars, 150, 'second wrong answer on the same question must not deduct again');
});

check('correct then wrong: no penalty and no review-list entry', () => {
  const answered = new Map<string, TeachAnswerOutcome>();
  let stars = 100;
  let wrongItems: LernstudioItem[] = [];
  const first = resolveTeachReanswer(answered, 's6:0', true);
  stars = applyStars(stars, true, first.firstAnswer);
  assert.equal(stars, 200);
  const second = resolveTeachReanswer(answered, 's6:0', false);
  assert.deepEqual(second, { firstAnswer: false, wasWrongBefore: false });
  stars = applyStars(stars, false, second.firstAnswer);
  if (second.firstAnswer) wrongItems = [...wrongItems, word('w2')];
  assert.equal(stars, 200, 'wrong re-answer after a correct first answer must not deduct');
  assert.deepEqual(wrongItems, [], 'a word answered correctly first must not join the review list');
});

check('tracking is per stage: same index in another stage is a fresh question', () => {
  const answered = new Map<string, TeachAnswerOutcome>();
  assert.deepEqual(resolveTeachReanswer(answered, 's2:0', true), {
    firstAnswer: true,
    wasWrongBefore: false
  });
  assert.deepEqual(resolveTeachReanswer(answered, 's3:0', true), {
    firstAnswer: true,
    wasWrongBefore: false
  });
  assert.deepEqual(resolveTeachReanswer(answered, 's2:1', true), {
    firstAnswer: true,
    wasWrongBefore: false
  });
  // ...but the first one stays answered.
  assert.deepEqual(resolveTeachReanswer(answered, 's2:0', true), {
    firstAnswer: false,
    wasWrongBefore: false
  });
});

check('grammar exercises track separately from vocab stages', () => {
  const answered = new Map<string, TeachAnswerOutcome>();
  assert.deepEqual(resolveTeachReanswer(answered, 'gram:1', false), {
    firstAnswer: true,
    wasWrongBefore: false
  });
  assert.deepEqual(resolveTeachReanswer(answered, 'gram:1', true), {
    firstAnswer: false,
    wasWrongBefore: true
  });
  assert.deepEqual(resolveTeachReanswer(answered, 'gram:2', true), {
    firstAnswer: true,
    wasWrongBefore: false
  });
});

check('removeTeachWrongItem removes only the matching word', () => {
  const list = [word('w1'), word('w2'), word('w3')];
  assert.deepEqual(
    removeTeachWrongItem(list, 'w2').map((w) => w.id),
    ['w1', 'w3']
  );
  assert.deepEqual(
    removeTeachWrongItem(list, 'missing').map((w) => w.id),
    ['w1', 'w2', 'w3']
  );
  assert.deepEqual(removeTeachWrongItem([], 'w1'), []);
});

// ------------------------------------------------------------- wiring pins
const page = readFileSync(
  join(root, 'src/shared/components/LernstudioTeachPage.tsx'),
  'utf8'
);

check('all vocab stage handlers route through applyTeachAnswer', () => {
  // S7-51: keyed by stage + item id (teachQuestionKey), NOT by shuffled
  // question index — an index key let a different word inherit another
  // word's outcome after a reshuffle/stage change.
  for (const stage of [2, 3, 4, 5, 6, 7, 8]) {
    assert.ok(
      page.includes(`applyTeachAnswer(teachQuestionKey(${stage}, currentQ.targetItem.id)`),
      `missing applyTeachAnswer wiring for stage ${stage}`
    );
  }
  assert.ok(
    page.includes('applyTeachAnswer(`gram:${currentEx.id || grammarExIndex}`'),
    'grammar practice must route through applyTeachAnswer too'
  );
});

check('every star change is gated on firstAnswer', () => {
  const lines = page.split('\n');
  const starIdxs = lines
    .map((line, i) => ({ line, i }))
    .filter(({ line }) => /setStars\(\(prev\)|setStars\(\(s\)/.test(line));
  assert.ok(starIdxs.length >= 9, `expected >= 9 star-change sites, found ${starIdxs.length}`);
  for (const { line, i } of starIdxs) {
    // Gated either inline (`if (decision.firstAnswer) setStars(...)`) or
    // as the first statements of an `if (decision.firstAnswer) {` block.
    const window = lines.slice(Math.max(0, i - 2), i + 1).join('\n');
    assert.ok(
      /if \(decision\.firstAnswer\)/.test(window),
      `star change must be gated on decision.firstAnswer: ${line.trim()}`
    );
  }
});

check('every wrong-item recording is gated on firstAnswer', () => {
  const lines = page.split('\n');
  const recordIdxs = lines
    .map((line, i) => ({ line, i }))
    .filter(
      ({ line }) => /recordWrongItem\(/.test(line) && !line.includes('const recordWrongItem')
    );
  assert.ok(recordIdxs.length >= 8, `expected >= 8 recordWrongItem sites, found ${recordIdxs.length}`);
  for (const { line, i } of recordIdxs) {
    const window = lines.slice(Math.max(0, i - 2), i + 1).join('\n');
    assert.ok(
      /if \(decision\.firstAnswer\)/.test(window),
      `recordWrongItem must be gated on decision.firstAnswer: ${line.trim()}`
    );
  }
});

check('correct re-answer after wrong removes the word from the review list', () => {
  assert.ok(
    page.includes('if (decision.wasWrongBefore) removeWrongItem(item.id);'),
    'applyTeachAnswer must remove the word when wasWrongBefore'
  );
});

check('"Previous" resets the visible answer state but never clears tracking', () => {
  const prevStart = page.indexOf('const handlePrevQuestion');
  assert.ok(prevStart >= 0, 'handlePrevQuestion must exist');
  const prevEnd = page.indexOf('// --- Handlers for Stage 2', prevStart);
  const prevBody = page.slice(prevStart, prevEnd >= 0 ? prevEnd : prevStart + 2000);
  assert.ok(prevBody.includes('resetAnswerState()'), 'Previous still resets the visible answer state');
  assert.ok(
    !prevBody.includes('answeredQuestionsRef'),
    'Previous must NOT touch answeredQuestionsRef — tracking survives navigation'
  );
});

check('tracking resets only when the teach page opens fresh', () => {
  assert.ok(
    page.includes('answeredQuestionsRef.current = new Map();'),
    'open-reset effect must clear the answered map for a fresh session'
  );
});

console.log('All teach page re-answer tests passed.');
