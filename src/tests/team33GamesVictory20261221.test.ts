/**
 * Team 33/40 (2026-12-21) — games logic / scoring / victory >=60%.
 * Regression tests for the 6 roots in
 * ~/workspace/review/zero-problems-20261221/team-33-games.md:
 *  1. Wheel manual Finish after 1 correct answer passed at 100%.
 *  2. Synced/stored results bypassed >=60 / score-cap sanitisation.
 *  3. '__proto__' team/mode names lost their scores.
 *  4. Central reportCompletion trusted caller passed/score/maxScore.
 *  5. State-only answer guards: fast double-tap double-counted/reported.
 *  6. Accuracy helpers did not fail closed on non-finite counts.
 * Run: ./node_modules/.bin/tsx src/tests/team33GamesVictory20261221.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildTeamScoresMap,
  buildTemplateCompletionPayload,
  computeTemplateGameAccuracy,
  computeWholeDeckAccuracy,
  decideHeartsOutGameEnd,
  decideTemplateGameEnd,
  isTemplateGamePassed,
} from '../shared/components/games/useTemplateGameQuestions';
import {
  buildSetGameStatsMap,
  mergeLernstudioGameResults,
  sanitizeLernstudioGameResult,
} from '../shared/lernstudioGameResults';

console.log('--- Team33 games victory/scoring ---');
const src = (f: string) => readFileSync(f, 'utf8');
const G = 'src/shared/components/games/';

// ---- 6. Accuracy helpers fail closed -------------------------------------
assert.equal(computeTemplateGameAccuracy(Infinity, 10), 0, 'Infinity correct is 0%, not a pass');
assert.equal(computeTemplateGameAccuracy(NaN, 10), 0, 'NaN correct is 0%');
assert.equal(computeTemplateGameAccuracy(5, NaN), 0, 'NaN total is 0%');
assert.equal(computeTemplateGameAccuracy(5, Infinity), 0, 'Infinity total is 0%');
assert.equal(computeTemplateGameAccuracy(-3, 10), 0, 'negative correct clamps to 0');
assert.equal(computeTemplateGameAccuracy(15, 10), 100, 'correct>total clamps to 100, never above');
assert.equal(computeTemplateGameAccuracy(1, 0), 0, 'no attempts is 0%, never 100%');
assert.equal(computeTemplateGameAccuracy(0, 0), 0);
assert.equal(isTemplateGamePassed(Infinity, 10), false);
assert.deepEqual(decideTemplateGameEnd(Infinity), { passed: false, showVictory: false });
assert.deepEqual(decideTemplateGameEnd(NaN), { passed: false, showVictory: false });
// Unchanged honest behaviour: floor, exact 60 passes, 59.5 does not.
assert.equal(computeTemplateGameAccuracy(25, 42), 59, '59.5% still floors to 59');
assert.equal(computeTemplateGameAccuracy(3, 5), 60, 'exact 60% still passes');
assert.deepEqual(decideTemplateGameEnd(60), { passed: true, showVictory: true });
assert.deepEqual(decideTemplateGameEnd(59), { passed: false, showVictory: false });
assert.equal(decideHeartsOutGameEnd(7, 10, 10).passed, true, 'hearts-out 70% whole deck passes');
assert.equal(decideHeartsOutGameEnd(3, 5, 10).passed, false, 'hearts-out 3/10 whole deck fails');

// ---- 1. Wheel early Finish: whole-deck denominator ------------------------
// 1 correct, manual Finish, maxTurns 12 -> 8%, no pass/victory.
assert.equal(computeWholeDeckAccuracy(1, 1, 12), 8, '1/1 early finish on a 12-turn deck is 8%');
assert.equal(decideTemplateGameEnd(computeWholeDeckAccuracy(1, 1, 12)).passed, false);
// Full match unchanged: all question turns answered.
assert.equal(computeWholeDeckAccuracy(10, 10, 10), 100);
assert.equal(computeWholeDeckAccuracy(6, 10, 10), 60);
// Bonus/steal turns shrink the deck: 5 bonus + 7/7 correct on 12 turns.
assert.equal(computeWholeDeckAccuracy(7, 7, 12 - 5), 100, 'bonus turns do not over-penalise');
const wheel = src(G + 'LernstudioWheelGame.tsx');
assert.ok(wheel.includes('computeWholeDeckAccuracy('), 'Wheel finish uses whole-deck accuracy');
assert.ok(
  wheel.includes('Math.max(0, maxTurns - nonQuestionTurnsRef.current)'),
  'Wheel deck excludes landed bonus/steal turns'
);
assert.ok(
  !/accuracy = totalRef\.current > 0 \? Math\.min\(100, Math\.floor\(\(correctRef/.test(wheel),
  'Wheel answered-only accuracy is gone'
);

// ---- 2. Sanitise on record/load/merge/stats -------------------------------
const poison = {
  id: 'p1', setId: 's1', gameMode: 'quiz' as never,
  score: 9999, maxScore: 100, accuracy: 10, passed: true, playedAt: 5,
};
const cleaned = sanitizeLernstudioGameResult(poison as never)!;
assert.equal(cleaned.passed, false, 'passed below 60% is stored as a fail');
assert.equal(cleaned.score, 100, 'score capped at maxScore');
assert.equal(cleaned.accuracy, 10);
assert.equal(sanitizeLernstudioGameResult({ ...poison, accuracy: 999, passed: true } as never)!.accuracy, 100);
assert.equal(sanitizeLernstudioGameResult({ ...poison, accuracy: -5, passed: true } as never)!.passed, false);
const nanCleaned = sanitizeLernstudioGameResult(
  { ...poison, score: NaN, accuracy: NaN, playedAt: NaN, passed: true } as never
)!;
assert.equal(nanCleaned.score, 0, 'NaN score -> 0');
assert.equal(nanCleaned.accuracy, 0, 'NaN accuracy -> 0');
assert.equal(nanCleaned.playedAt, 0, 'NaN playedAt -> 0');
assert.equal(nanCleaned.passed, false);
assert.equal(sanitizeLernstudioGameResult({ ...poison, score: -50 } as never)!.score, 0, 'negative score -> 0');
assert.equal(sanitizeLernstudioGameResult({ setId: 's1' } as never), null, 'no id -> dropped');
assert.equal(sanitizeLernstudioGameResult({ id: 'x' } as never), null, 'no setId -> dropped');
// Valid entries untouched.
const valid = {
  id: 'v1', setId: 's1', gameMode: 'wheel' as never, score: 80, maxScore: 100,
  accuracy: 75, passed: true, playedAt: 100, durationSeconds: 60,
  teamScores: { Red: 80, Blue: 40 },
};
assert.deepEqual(sanitizeLernstudioGameResult(valid as never), valid, 'valid entry unchanged');
// Merge sanitises both sides and still unions/dedupes by id.
const merged = mergeLernstudioGameResults([poison as never], [valid as never, poison as never]);
assert.equal(merged.length, 2, 'merge dedupes by id');
assert.equal(merged.find((r) => r.id === 'p1')!.passed, false, 'merged poison no longer passes');
assert.equal(merged.find((r) => r.id === 'p1')!.score, 100, 'merged poison score capped');
// Stats read through the sanitiser: poison cannot inflate best/last.
const stats = buildSetGameStatsMap([poison as never, valid as never]);
assert.equal(stats.get('s1')!.attempts, 2);
assert.equal(stats.get('s1')!.bestScore, 80, 'best is last-mode best, not poisoned 9999');
assert.equal(stats.get('s1')!.lastAccuracy, 75);
assert.equal(stats.get('s1')!.bestByMode['quiz'], 100, 'per-mode best capped at maxScore');
const resultsSrc = src('src/shared/lernstudioGameResults.ts');
// R23 R42: pin updated — R25 strengthened Boolean(result.passed)
// (passed:'false' is truthy and passed at >=60) to resultFlag(...);
// the >=60 gate itself is unchanged.
assert.ok(resultsSrc.includes('passed: resultFlag(result.passed) && accuracy >= 60'), 'F2 pin kept');
assert.equal(sanitizeLernstudioGameResult({ ...valid, passed: 'false' } as never)!.passed, false,
  "passed:'false' at 75% does not pass");
assert.equal(sanitizeLernstudioGameResult({ ...valid, passed: 'نعم' } as never)!.passed, true,
  "passed:'نعم' at 75% passes");
assert.ok(
  (resultsSrc.match(/sanitizeLernstudioGameResult\(/g) || []).length >= 5,
  'sanitiser used by record/load/merge/stats'
);
assert.ok(
  src('src/context/AppContext.tsx').includes('sanitizeLernstudioGameResult(r)'),
  'AppContext boot state sanitises game results'
);

// ---- 3. '__proto__' team/mode names keep their scores ---------------------
const teamMap = buildTeamScoresMap(['__proto__', '__proto__', 'A'], [10, 20, 30]);
assert.equal(Object.prototype.hasOwnProperty.call(teamMap, '__proto__'), true, '__proto__ is an own key');
assert.equal(teamMap['__proto__'], 10);
assert.equal(teamMap['__proto__ (2)'], 20, 'duplicate __proto__ gets its suffix score');
assert.equal(teamMap['A'], 30);
assert.deepEqual(JSON.parse(JSON.stringify(teamMap)), JSON.parse('{"__proto__":10,"__proto__ (2)":20,"A":30}'));
assert.deepEqual(buildTeamScoresMap(['Ahmed', 'Ahmed'], [300, 100]), { Ahmed: 300, 'Ahmed (2)': 100 });
assert.equal(buildTeamScoresMap(['X'], [NaN])['X'], 0, 'NaN team score -> 0');
// Stats with a synced '__proto__' mode: numeric best, not Object.prototype.
const protoStats = buildSetGameStatsMap([
  { id: 'a', setId: 's2', gameMode: 'quiz' as never, score: 5, accuracy: 50, playedAt: 1 },
  { id: 'b', setId: 's2', gameMode: '__proto__' as never, score: 42, accuracy: 90, playedAt: 2 },
]);
assert.equal(typeof protoStats.get('s2')!.bestScore, 'number');
assert.equal(protoStats.get('s2')!.bestScore, 42, '__proto__ mode best is numeric');
assert.equal(protoStats.get('s2')!.bestByMode['__proto__'], 42);
// Sanitised teamScores keep a '__proto__' team too.
const protoTeam = sanitizeLernstudioGameResult({
  ...valid, teamScores: JSON.parse('{"__proto__": 33, "Red": 10}'),
} as never)!;
assert.equal(protoTeam.teamScores!['__proto__'], 33);

// ---- 4. reportCompletion payload builder ----------------------------------
assert.equal(
  buildTemplateCompletionPayload({ score: 10, maxScore: 10, passed: true }, 40).passed,
  false, 'passed below 60% accuracy -> false at the choke point'
);
assert.equal(buildTemplateCompletionPayload({ score: 10, maxScore: 10, passed: true }, 60).passed, true);
assert.equal(buildTemplateCompletionPayload({ score: 10, maxScore: 10, passed: false }, 90).passed, false);
const nanPayload = buildTemplateCompletionPayload({ score: NaN, maxScore: NaN, passed: true }, NaN);
assert.ok(Number.isFinite(nanPayload.score) && Number.isFinite(nanPayload.maxScore), 'NaN score/max -> finite');
assert.equal(nanPayload.accuracy, 0);
assert.equal(nanPayload.passed, false);
assert.equal(buildTemplateCompletionPayload({ score: 999, maxScore: 100, passed: true }, 80).score, 100, 'score capped');
assert.deepEqual(
  buildTemplateCompletionPayload({ score: 80, maxScore: 100, passed: true, teamScores: { Red: 80 } }, 75),
  { score: 80, maxScore: 100, accuracy: 75, passed: true, teamScores: { Red: 80 } },
  'normal payload unchanged'
);
assert.ok(
  src(G + 'useTemplateGameQuestions.ts').includes('...buildTemplateCompletionPayload(params, accuracy)'),
  'reportCompletion routes through the sanitising builder'
);

// ---- 5. Synchronous answer locks + reported guards ------------------------
// Structural pins: the ref lock must be set BEFORE the counters move, so a
// second invocation in the same tick (before React commits state) is a no-op.
function assertLockBeforeCount(file: string, lock: string, counter: string) {
  const s = src(G + file);
  const lockIdx = s.indexOf(`${lock}.current = true;`);
  const countIdx = s.indexOf(counter);
  assert.ok(lockIdx !== -1, `${file}: ${lock} is set`);
  assert.ok(countIdx !== -1 && lockIdx < countIdx, `${file}: lock set before counting`);
  assert.ok(s.includes(`${lock}.current = false;`), `${file}: lock cleared on advance/reset`);
}
assertLockBeforeCount('LernstudioRaceGame.tsx', 'answerLockRef', 'totalRef.current += 1;');
assertLockBeforeCount('LernstudioWheelGame.tsx', 'answerLockRef', 'totalRef.current += 1;');
assertLockBeforeCount('LernstudioSentenceGame.tsx', 'checkLockRef', 'totalRef.current += 1;');
assertLockBeforeCount('LernstudioTicTacToeGame.tsx', 'answerLockRef', 'totalAnswersRef.current += 1;');
assertLockBeforeCount('LernstudioUltimateTicTacToeGame.tsx', 'vocabAnswerLockRef', 'vocabTotalRef.current += 1;');
for (const f of [
  'LernstudioRaceGame.tsx',
  'LernstudioSentenceGame.tsx',
  'LernstudioTicTacToeGame.tsx',
  'LernstudioUltimateTicTacToeGame.tsx',
]) {
  const s = src(G + f);
  assert.ok(s.includes('reportedRef'), `${f}: reportedRef guard present`);
  assert.ok(/(!reportedRef\.current|\|\| reportedRef\.current)/.test(s), `${f}: completion reported at most once`);
}

console.log('Team33 games victory/scoring: all assertions passed');
