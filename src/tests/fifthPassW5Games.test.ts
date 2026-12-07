/**
 * Fifth-pass W5: P11 + P12 — game accuracy pins.
 *
 * P11 (WordDetective): accuracy used to be words-solved / total-words, so
 * solving every word passed with 100% no matter how many wrong letter
 * guesses were made. Accuracy is now first-attempt letter accuracy
 * (correctLetterGuesses / totalLetterGuesses), and `passed` still comes
 * from decideTemplateGameEnd (the 60% gate).
 *
 * P12 (SentenceGame): the solo<->team switcher restarted the questions but
 * not the accuracy refs, so the reported accuracy mixed two matches.
 * resetSentenceGameAccuracyRefs is the reset the switcher performs.
 */
import assert from 'node:assert/strict';
import {
  recordWordDetectiveLetterGuess,
  computeWordDetectiveAccuracy,
  type WordDetectiveLetterTally
} from '../shared/components/games/LernstudioWordDetectiveGame';
import { resetSentenceGameAccuracyRefs } from '../shared/components/games/LernstudioSentenceGame';
import {
  computeTemplateGameAccuracy,
  decideTemplateGameEnd
} from '../shared/components/games/useTemplateGameQuestions';

console.log('--- Running Fifth-Pass W5 Games Tests (P11 + P12) ---');

// Play a sequence of letter guesses: true = correct letter, false = wrong.
function playGuesses(guesses: boolean[]): WordDetectiveLetterTally {
  let tally: WordDetectiveLetterTally = { correctGuesses: 0, totalGuesses: 0 };
  for (const correct of guesses) {
    tally = recordWordDetectiveLetterGuess(tally, correct);
  }
  return tally;
}

// ==========================================================================
// P11: clean solve, no wrong guesses -> 100%, passed
// ==========================================================================
{
  const tally = playGuesses([true, true, true, true]);
  assert.equal(computeWordDetectiveAccuracy(tally), 100, 'P11: 4/4 correct letters is 100%');
  assert.equal(
    decideTemplateGameEnd(computeWordDetectiveAccuracy(tally)).passed,
    true,
    'P11: clean solve passes the 60% gate'
  );
  console.log('[PASS] P11: clean solve -> 100%, passed');
}

// ==========================================================================
// P11: THE REPORTED BYPASS — solve every word with wrong guesses.
// 2 words, 4 correct + 5 wrong letters each (inside the medium 6-mistake
// budget): old code reported solved 2/2 = 100% passed; letter accuracy is
// 8/18 = 44% -> failed.
// ==========================================================================
{
  const perWord = [true, true, true, true, false, false, false, false, false];
  const tally = playGuesses([...perWord, ...perWord]);
  assert.equal(tally.correctGuesses, 8, 'P11: 8 correct letters across both words');
  assert.equal(tally.totalGuesses, 18, 'P11: 18 total letter guesses');
  assert.equal(computeWordDetectiveAccuracy(tally), 44, 'P11: 8/18 letter accuracy is 44%');
  assert.equal(
    decideTemplateGameEnd(computeWordDetectiveAccuracy(tally)).passed,
    false,
    'P11: solving every word with 5 wrong guesses per word must NOT pass'
  );
  console.log('[PASS] P11: solved-all-words with wrong guesses -> 44%, NOT passed');
}

// ==========================================================================
// P11: gate boundary — exactly 60% passes, 50% does not
// ==========================================================================
{
  const atThreshold = playGuesses([true, true, true, true, true, true, false, false, false, false]);
  assert.equal(computeWordDetectiveAccuracy(atThreshold), 60, 'P11: 6/10 is 60%');
  assert.equal(
    decideTemplateGameEnd(computeWordDetectiveAccuracy(atThreshold)).passed,
    true,
    'P11: exactly 60% passes'
  );
  const belowThreshold = playGuesses([true, true, true, true, true, false, false, false, false, false]);
  assert.equal(computeWordDetectiveAccuracy(belowThreshold), 50, 'P11: 5/10 is 50%');
  assert.equal(
    decideTemplateGameEnd(computeWordDetectiveAccuracy(belowThreshold)).passed,
    false,
    'P11: 50% does not pass'
  );
  console.log('[PASS] P11: 60% gate boundary (60 passes, 50 fails)');
}

// ==========================================================================
// P11: zero guesses (e.g. hint-only play) is 0%, never a free pass
// ==========================================================================
{
  const tally: WordDetectiveLetterTally = { correctGuesses: 0, totalGuesses: 0 };
  assert.equal(computeWordDetectiveAccuracy(tally), 0, 'P11: 0 guesses is 0%');
  assert.equal(
    decideTemplateGameEnd(computeWordDetectiveAccuracy(tally)).passed,
    false,
    'P11: 0 guesses must not pass'
  );
  console.log('[PASS] P11: zero guesses -> 0%, NOT passed');
}

// ==========================================================================
// P11: tally increments — a wrong guess counts in the denominator only
// ==========================================================================
{
  let tally: WordDetectiveLetterTally = { correctGuesses: 0, totalGuesses: 0 };
  tally = recordWordDetectiveLetterGuess(tally, false);
  assert.deepEqual(tally, { correctGuesses: 0, totalGuesses: 1 }, 'P11: wrong guess: total +1, correct +0');
  tally = recordWordDetectiveLetterGuess(tally, true);
  assert.deepEqual(tally, { correctGuesses: 1, totalGuesses: 2 }, 'P11: correct guess: both +1');
  console.log('[PASS] P11: tally increments (wrong -> denominator only)');
}

// ==========================================================================
// P12: mode-switch reset zeroes the refs and re-stamps the clock
// ==========================================================================
{
  const correctRef = { current: 2 };
  const totalRef = { current: 10 };
  const startedAtRef = { current: 1000 };
  resetSentenceGameAccuracyRefs({ correctRef, totalRef, startedAtRef });
  assert.equal(correctRef.current, 0, 'P12: correctRef reset to 0');
  assert.equal(totalRef.current, 0, 'P12: totalRef reset to 0');
  assert.ok(startedAtRef.current > 1000, 'P12: startedAtRef re-stamped to now');
  console.log('[PASS] P12: reset zeroes correct/total refs and re-stamps startedAt');
}

// ==========================================================================
// P12: THE REPORTED SCENARIO — failing solo (2/10), switch mode, ace team
// (10/10). Old code reported (2+10)/(10+10) = 12/20 = 60% -> passed on a
// mixed record. After the reset the new match stands alone: 10/10 = 100%,
// and the abandoned 2/10 contributes nothing.
// ==========================================================================
{
  // Solo run: 2 correct of 10 (20%, failing).
  const correctRef = { current: 2 };
  const totalRef = { current: 10 };
  const startedAtRef = { current: Date.now() - 60000 };
  assert.equal(
    computeTemplateGameAccuracy(correctRef.current, totalRef.current),
    20,
    'P12: solo run was 2/10 = 20%'
  );
  assert.equal(
    decideTemplateGameEnd(computeTemplateGameAccuracy(correctRef.current, totalRef.current)).passed,
    false,
    'P12: solo run alone fails'
  );

  // Mode switch resets the refs.
  resetSentenceGameAccuracyRefs({ correctRef, totalRef, startedAtRef });
  assert.equal(
    computeTemplateGameAccuracy(correctRef.current, totalRef.current),
    0,
    'P12: fresh match starts at 0%, not carrying the old 2/10'
  );

  // Team run: 10 correct of 10 in the NEW match only.
  correctRef.current = 10;
  totalRef.current = 10;
  assert.equal(
    computeTemplateGameAccuracy(correctRef.current, totalRef.current),
    100,
    'P12: new match reports 10/10 = 100% (not the mixed 12/20 = 60%)'
  );
  assert.notEqual(
    computeTemplateGameAccuracy(correctRef.current, totalRef.current),
    60,
    'P12: the mixed 12/20 = 60% figure must not appear'
  );
  console.log('[PASS] P12: mode switch isolates matches (2/10 solo + 10/10 team -> 100% team, no 60% mix)');
}

// ==========================================================================
// P12: a passed solo run must not carry over either — switch, answer
// nothing, and the fresh match is 0%, not 100%.
// ==========================================================================
{
  const correctRef = { current: 10 };
  const totalRef = { current: 10 };
  const startedAtRef = { current: Date.now() - 60000 };
  resetSentenceGameAccuracyRefs({ correctRef, totalRef, startedAtRef });
  assert.equal(
    computeTemplateGameAccuracy(correctRef.current, totalRef.current),
    0,
    'P12: abandoned 10/10 does not carry into the fresh match'
  );
  assert.equal(
    decideTemplateGameEnd(computeTemplateGameAccuracy(correctRef.current, totalRef.current)).passed,
    false,
    'P12: fresh match with no answers must not pass'
  );
  console.log('[PASS] P12: abandoned pass does not carry over');
}

console.log('--- ALL FIFTH-PASS W5 GAMES TESTS (P11 + P12) PASSED ---');
