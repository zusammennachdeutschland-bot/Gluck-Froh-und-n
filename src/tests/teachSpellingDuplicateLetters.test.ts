import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  applyWordCompleteChoice,
  emptyWordCompleteProgress,
  splitGermanArticleAndWord,
  type WordCompleteProgress
} from '../shared/components/LernstudioTeachPage';

// Problem 3 — stage 8 spelling game (complete the word), "das
// Mittagessen" (وجبة الغداء). The entered prefix "Mittag" was correct and
// the remaining letters were available, yet the question locked as wrong
// (-25). Abdo clarified the duplicate-letter angle: choosing S was
// counted wrong because there are two S letters — the second S was
// treated as wrong although both S letters should be allowed normally.
//
// Root cause: the click handler read the slot index / used-tile ids from
// the render closure and wrote them back with state setters. A tap that
// arrived before the previous tap's state committed (fast tapping, or a
// double-fired tap in the Android WebView) was judged against the
// PREVIOUS slot with the PREVIOUS used list: for duplicate letters the
// second S tap overwrote the first S tap's progress (slot fell one
// behind, the first S tile id was lost), so the next correct letter was
// judged against an 's' slot and locked wrong. Fix: progress lives in a
// ref updated synchronously via the pure applyWordCompleteChoice
// transition; state only mirrors it for rendering. Each duplicate tile
// is a distinct occurrence (matched by tile id, compared by letter,
// case-insensitively); a genuinely wrong letter still locks the
// question and scoring is unchanged (+200 complete / -25 wrong).
// Run with:
//   ./node_modules/.bin/tsx src/tests/teachSpellingDuplicateLetters.test.ts

console.log('--- Running Teach Spelling Duplicate-Letters Tests (Problem 3) ---');

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function check(name: string, fn: () => void): void {
  fn();
  process.stdout.write(`✓ ${name}\n`);
}

// Build the tile pool exactly as the stage-8 question generator does:
// one uppercase tile per target character, id unique per occurrence.
const { article, wordOnly } = splitGermanArticleAndWord('das Mittagessen');
const targetChars = wordOnly.split('');
const tiles = targetChars.map((ch, idx) => ({
  id: `w7_${idx}_${ch.toUpperCase()}_test`,
  char: ch.toUpperCase()
}));
const tileForOccurrence = (occurrenceIndex: number) => tiles[occurrenceIndex];
// Mittagessen: M0 i1 t2 t3 a4 g5 e6 s7 s8 e9 n10
const firstS = tileForOccurrence(7);
const secondS = tileForOccurrence(8);

function tapAll(
  progress: WordCompleteProgress,
  choices: typeof tiles
): { outcomes: string[]; progress: WordCompleteProgress } {
  const outcomes: string[] = [];
  let current = progress;
  for (const choice of choices) {
    const result = applyWordCompleteChoice(current, targetChars, choice);
    outcomes.push(result.outcome);
    current = result.progress;
  }
  return { outcomes, progress: current };
}

check('article is split off and the pool holds every duplicate occurrence', () => {
  assert.equal(article, 'das');
  assert.equal(wordOnly, 'Mittagessen');
  assert.equal(tiles.length, 11);
  const counts = new Map<string, number>();
  for (const tile of tiles) counts.set(tile.char, (counts.get(tile.char) ?? 0) + 1);
  assert.equal(counts.get('S'), 2, 'two S tiles');
  assert.equal(counts.get('T'), 2, 'two T tiles');
  assert.equal(counts.get('E'), 2, 'two E tiles');
  assert.equal(new Set(tiles.map((t) => t.id)).size, tiles.length, 'tile ids are unique per occurrence');
  assert.notEqual(firstS.id, secondS.id);
});

check('exact duplicate-S scenario: both S tiles are valid, in either tile order', () => {
  // Spell Mittag + e, then use the SECOND S tile first and the FIRST S
  // tile second — identical letters must be interchangeable occurrences.
  const sequence = [
    tileForOccurrence(0), // M
    tileForOccurrence(1), // i
    tileForOccurrence(3), // t (second T tile first)
    tileForOccurrence(2), // t
    tileForOccurrence(4), // a
    tileForOccurrence(5), // g
    tileForOccurrence(9), // e (second E tile first)
    secondS, // s
    firstS, // s — the other S must still be accepted
    tileForOccurrence(6), // e
    tileForOccurrence(10) // n
  ];
  const { outcomes, progress } = tapAll(emptyWordCompleteProgress(), sequence);
  assert.deepEqual(outcomes, [
    'correct', 'correct', 'correct', 'correct', 'correct', 'correct',
    'correct', 'correct', 'correct', 'correct', 'complete'
  ]);
  assert.equal(progress.filledChars.join(''), 'Mittagessen');
  assert.equal(progress.slotIndex, 11);
  assert.ok(progress.usedChoiceIds.includes(firstS.id));
  assert.ok(progress.usedChoiceIds.includes(secondS.id));
  assert.equal(new Set(progress.usedChoiceIds).size, 11);
});

check('rapid taps with no render between them stay in sync (G then E, S then S)', () => {
  // Chaining the returned progress synchronously is exactly what the
  // component ref does; the old closure-based handler judged each of
  // these taps against the previous slot.
  let progress = emptyWordCompleteProgress();
  const rapid = [
    tileForOccurrence(0),
    tileForOccurrence(1),
    tileForOccurrence(2),
    tileForOccurrence(3),
    tileForOccurrence(4),
    tileForOccurrence(5), // g
    tileForOccurrence(6), // e immediately after g
    firstS, // s
    secondS, // s immediately after s
    tileForOccurrence(9), // e immediately after the second s
    tileForOccurrence(10)
  ];
  for (const choice of rapid) {
    const result = applyWordCompleteChoice(progress, targetChars, choice);
    assert.notEqual(result.outcome, 'wrong', `tap ${choice.char} must not be false-wrong`);
    assert.notEqual(result.outcome, 'ignored', `tap ${choice.char} must be consumed`);
    progress = result.progress;
  }
  assert.equal(progress.filledChars.join(''), 'Mittagessen');
  assert.equal(progress.locked, true, 'completed word locks against extra taps');
});

check('re-tapping an already-used S tile is ignored, the other S still works', () => {
  const prefix = tapAll(emptyWordCompleteProgress(), [
    tileForOccurrence(0),
    tileForOccurrence(1),
    tileForOccurrence(2),
    tileForOccurrence(3),
    tileForOccurrence(4),
    tileForOccurrence(5),
    tileForOccurrence(6),
    firstS
  ]).progress;
  assert.equal(prefix.filledChars.join(''), 'Mittages');

  const doubleFired = applyWordCompleteChoice(prefix, targetChars, firstS);
  assert.equal(doubleFired.outcome, 'ignored', 'double-fired tap on a used tile is not wrong');
  assert.equal(doubleFired.progress, prefix);

  const otherS = applyWordCompleteChoice(doubleFired.progress, targetChars, secondS);
  assert.equal(otherS.outcome, 'correct', 'the remaining S tile is independently valid');
  assert.equal(otherS.progress.filledChars.join(''), 'Mittagess');
});

check('a genuinely wrong letter still locks the question (order is preserved)', () => {
  const prefix = tapAll(emptyWordCompleteProgress(), [
    tileForOccurrence(0),
    tileForOccurrence(1),
    tileForOccurrence(2),
    tileForOccurrence(3),
    tileForOccurrence(4),
    tileForOccurrence(5)
  ]).progress;
  assert.equal(prefix.filledChars.join(''), 'Mittag');

  // S before the required e is out of order — still wrong, still locked.
  const wrong = applyWordCompleteChoice(prefix, targetChars, firstS);
  assert.equal(wrong.outcome, 'wrong');
  assert.equal(wrong.progress.locked, true);
  assert.equal(wrong.progress.filledChars.join(''), 'Mittag');

  const afterLock = applyWordCompleteChoice(wrong.progress, targetChars, tileForOccurrence(6));
  assert.equal(afterLock.outcome, 'ignored', 'no full-credit retry after a wrong pick');
});

// ------------------------------------------------------------- wiring pins
const page = readFileSync(
  join(root, 'src/shared/components/LernstudioTeachPage.tsx'),
  'utf8'
);

check('stage-8 handler judges taps through the synchronous progress ref', () => {
  const start = page.indexOf('const handleStage7ChoiceClick');
  assert.ok(start >= 0, 'handleStage7ChoiceClick must exist');
  const end = page.indexOf('// Stage Stepper Configuration', start);
  const body = page.slice(start, end >= 0 ? end : start + 4000);
  assert.ok(
    body.includes('applyWordCompleteChoice(') && body.includes('stage7ProgressRef.current'),
    'handler must apply the pure transition to the ref'
  );
  assert.ok(
    !body.includes('stage7CurrentSlotIndex') && !body.includes('stage7UsedChoiceIds.includes'),
    'handler must not judge taps from stale render-closure state'
  );
  assert.ok(
    page.includes('stage7ProgressRef.current = emptyWordCompleteProgress();'),
    'resetAnswerState must clear the progress ref for the next question'
  );
});

check('scoring and wrong-answer locking are unchanged', () => {
  const start = page.indexOf('const handleStage7ChoiceClick');
  const end = page.indexOf('// Stage Stepper Configuration', start);
  const body = page.slice(start, end >= 0 ? end : start + 4000);
  assert.ok(body.includes('setStars((prev) => prev + 200)'), 'complete word still +200');
  assert.ok(body.includes('setStars((prev) => Math.max(0, prev - 25))'), 'wrong letter still -25');
  assert.ok(body.includes('حرف غير مطابق (-25'), 'wrong feedback unchanged');
  assert.ok(
    page.includes('disabled={isUsed || isAnswerSubmitted}'),
    'used tiles / submitted question stay disabled in the render'
  );
});

console.log('All teach spelling duplicate-letters tests passed.');
