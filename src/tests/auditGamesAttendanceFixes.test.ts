/**
 * Audit-fixes regression tests — Top-20 items 12, 16, 20 (2026-11-29).
 *
 * Item 12 (BUG-11/12, OLD-12 2026-12-01): game win logic.
 *   - The victory screen shows only at first-attempt accuracy >= 60% — a
 *     correct last answer alone never shows victory below the threshold,
 *     and a wrong last answer never shows victory either (WhatsInTheBox).
 *   - `passed` in every completion payload comes from the same shared
 *     decision (`decideTemplateGameEnd`), so the screen and the payload
 *     can never disagree.
 *   - Team template games: wrong questions must return in a retry round
 *     (GameRunner-style, practice only); `passed` must come from accuracy,
 *     and a real loss (below 60%) must be possible.
 * Item 16 (BUG-16/R4): portal attendance must be counted from the FULL
 *   lessons history, not the 60-day RAM window — verified behaviourally on
 *   the pure snapshot builder plus a wiring check on the publisher hook.
 * Item 20 (BUG-17): the silent-success test flaw must stay fixed, and the
 *   games QA script must check the real sound library / real scoring.
 *
 * No DOM harness exists in this repo, so the game checks are behavioural
 * (assertions on `decideTemplateGameEnd` / `computeTemplateGameAccuracy` /
 * `isTemplateGamePassed`), not source pins. Per-game wiring (each of the 17
 * games calling `decideTemplateGameEnd` at its end-of-game branch) is
 * verified by direct code inspection + `tsc` + `games-qa`, not by a test.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildParentPortalSnapshotForStudent } from '../services/parentPortalSnapshotPublisher';
import { computeTemplateGameAccuracy, decideTemplateGameEnd, isTemplateGamePassed, TEMPLATE_GAME_PASS_THRESHOLD } from '../shared/components/games/useTemplateGameQuestions';
import { decideTicTacToeMatchPassed } from '../shared/components/games/LernstudioTicTacToeGame';
import { decideUltimateTicTacToeMatchPassed } from '../shared/components/games/LernstudioUltimateTicTacToeGame';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
function localDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function shiftedDate(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return localDateStr(d);
}

export function runAuditGamesAttendanceFixesTests(): void {
  // --- Item 12a (2026-11-30 P1-14): the pass rule, BEHAVIORALLY. ---
  // The pure helpers carry the exact arithmetic getAccuracy() uses, so the
  // 60% boundary is tested on real numbers, not on source text.
  assert.equal(TEMPLATE_GAME_PASS_THRESHOLD, 60, 'threshold is 60%');
  assert.equal(computeTemplateGameAccuracy(6, 10), 60);
  assert.equal(isTemplateGamePassed(6, 10), true, '6/10 = 60% passes');
  assert.equal(computeTemplateGameAccuracy(5, 10), 50);
  assert.equal(isTemplateGamePassed(5, 10), false, '5/10 = 50% fails');
  assert.equal(computeTemplateGameAccuracy(0, 0), 0, 'no attempts → 0%');
  assert.equal(isTemplateGamePassed(0, 0), false, 'no attempts never passes');
  assert.equal(computeTemplateGameAccuracy(3, 5), 60);
  assert.equal(isTemplateGamePassed(3, 5), true, '3/5 = 60% passes');
  assert.equal(computeTemplateGameAccuracy(9, 10), 90);
  assert.equal(isTemplateGamePassed(9, 10), true, '9/10 = 90% passes');
  assert.equal(computeTemplateGameAccuracy(10, 10), 100);

  // --- Item 12a (OLD-12 / F-P2-19, 2026-12-01): the victory gate, BEHAVIORALLY. ---
  // The end-of-game decision is one pure function: the victory screen and the
  // completion payload can never disagree. Boundaries are asserted on real
  // numbers, not on source text.
  assert.deepEqual(decideTemplateGameEnd(60), { passed: true, showVictory: true }, '60% shows victory and passes');
  assert.deepEqual(decideTemplateGameEnd(59), { passed: false, showVictory: false }, '59% shows game over, no victory');
  assert.deepEqual(decideTemplateGameEnd(0), { passed: false, showVictory: false }, '0% never shows victory');
  assert.deepEqual(decideTemplateGameEnd(100), { passed: true, showVictory: true }, '100% shows victory');
  // Full chain, counts -> accuracy -> decision (the wiring every game uses):
  assert.deepEqual(decideTemplateGameEnd(computeTemplateGameAccuracy(6, 10)), { passed: true, showVictory: true }, '6/10 = 60% victory');
  assert.deepEqual(decideTemplateGameEnd(computeTemplateGameAccuracy(5, 10)), { passed: false, showVictory: false }, '5/10 = 50% game over');
  assert.deepEqual(decideTemplateGameEnd(computeTemplateGameAccuracy(0, 0)), { passed: false, showVictory: false }, '0/0 never victory');
  assert.deepEqual(decideTemplateGameEnd(computeTemplateGameAccuracy(3, 5)), { passed: true, showVictory: true }, '3/5 = 60% victory');
  assert.deepEqual(decideTemplateGameEnd(computeTemplateGameAccuracy(9, 10)), { passed: true, showVictory: true }, '9/10 = 90% victory');
  assert.deepEqual(decideTemplateGameEnd(computeTemplateGameAccuracy(0, 10)), { passed: false, showVictory: false }, '0/10 game over');
  // Invariant: the screen and the payload always agree, at every accuracy.
  for (let acc = 0; acc <= 100; acc += 1) {
    const end = decideTemplateGameEnd(acc);
    assert.equal(end.showVictory, end.passed, `accuracy ${acc}: showVictory === passed`);
    assert.equal(end.passed, acc >= TEMPLATE_GAME_PASS_THRESHOLD, `accuracy ${acc}: passed iff >= 60`);
  }

  // --- M32 (2026-12-06): TicTacToe victory gated on >= 60% accuracy. ---
  // A won board alone never passes, and the fanfare fires on the same
  // decision as the completion payload.
  assert.equal(
    decideTicTacToeMatchPassed({ matchWinner: 'X', opponentMode: 'ai', accuracy: 50 }),
    false,
    'M32: X wins the board at 50% accuracy → no pass'
  );
  assert.equal(
    decideTicTacToeMatchPassed({ matchWinner: 'X', opponentMode: 'ai', accuracy: 60 }),
    true,
    'M32: X wins the board at 60% accuracy → pass'
  );
  assert.equal(
    decideTicTacToeMatchPassed({ matchWinner: 'X', opponentMode: 'ai', accuracy: 100 }),
    true,
    'M32: X wins the board at 100% accuracy → pass'
  );
  assert.equal(
    decideTicTacToeMatchPassed({ matchWinner: 'O', opponentMode: 'ai', accuracy: 100 }),
    false,
    'M32: O wins (AI mode) even at 100% → no pass (only X passes vs AI)'
  );
  assert.equal(
    decideTicTacToeMatchPassed({ matchWinner: 'O', opponentMode: 'pvp', accuracy: 60 }),
    true,
    'M32: O wins in PvP at 60% → pass'
  );
  assert.equal(
    decideTicTacToeMatchPassed({ matchWinner: 'O', opponentMode: 'pvp', accuracy: 40 }),
    false,
    'M32: O wins in PvP at 40% → no pass'
  );
  assert.equal(
    decideTicTacToeMatchPassed({ matchWinner: 'draw', opponentMode: 'pvp', accuracy: 90 }),
    true,
    'M32: a PvP draw at 90% still passes (win condition unchanged — only the accuracy gate is new)'
  );
  assert.equal(
    decideTicTacToeMatchPassed({ matchWinner: 'draw', opponentMode: 'pvp', accuracy: 40 }),
    false,
    'M32: a PvP draw at 40% does NOT pass (the new accuracy gate)'
  );
  assert.equal(
    decideTicTacToeMatchPassed({ matchWinner: 'draw', opponentMode: 'ai', accuracy: 90 }),
    false,
    'M32: a draw vs AI never passes'
  );

  // --- Ultimate TicTacToe mirrors the regular game: either PvP side
  // passes at >= 60% (an O win used to show the victory screen with
  // passed:false and no fanfare — screen/fanfare/payload disagreed).
  assert.equal(
    decideUltimateTicTacToeMatchPassed({ matchWinner: 'O', opponentMode: 'pvp', accuracy: 60 }),
    true,
    'Ultimate: O wins in PvP at 60% → pass (fanfare + payload agree with screen)'
  );
  assert.equal(
    decideUltimateTicTacToeMatchPassed({ matchWinner: 'O', opponentMode: 'pvp', accuracy: 59 }),
    false,
    'Ultimate: O wins in PvP below 60% → no pass'
  );
  assert.equal(
    decideUltimateTicTacToeMatchPassed({ matchWinner: 'X', opponentMode: 'pvp', accuracy: 60 }),
    true,
    'Ultimate: X wins in PvP at 60% → pass'
  );
  assert.equal(
    decideUltimateTicTacToeMatchPassed({ matchWinner: 'O', opponentMode: 'ai', accuracy: 100 }),
    false,
    'Ultimate: O wins vs AI even at 100% → no pass'
  );
  assert.equal(
    decideUltimateTicTacToeMatchPassed({ matchWinner: 'X', opponentMode: 'ai', accuracy: 60 }),
    true,
    'Ultimate: X wins vs AI at 60% → pass'
  );
  assert.equal(
    decideUltimateTicTacToeMatchPassed({ matchWinner: 'draw', opponentMode: 'pvp', accuracy: 90 }),
    true,
    'Ultimate: PvP draw at >=60% passes, mirroring regular TicTacToe'
  );
  assert.equal(
    decideUltimateTicTacToeMatchPassed({ matchWinner: 'draw', opponentMode: 'ai', accuracy: 90 }),
    false,
    'Ultimate: draw vs AI never passes'
  );
  {
    // One decision feeds screen + fanfare + payload in the component.
    const ult = fs.readFileSync('src/shared/components/games/LernstudioUltimateTicTacToeGame.tsx', 'utf8');
    assert.match(ult, /const matchPassed = decideUltimateTicTacToeMatchPassed\(\{/);
    assert.match(ult, /setMatchVictory\(matchPassed && sim\.macroOutcome\.winner !== 'draw'\)/);
    assert.match(ult, /if \(matchPassed\) \{\s*playGameSfx\('fanfare_victory'\)/);
    assert.match(ult, /passed: matchPassed,/);
  }

  // --- L17 (2026-12-06): GameRunner plays the victory fanfare only on a
  // real pass. No DOM harness exists, so this is a structural pin on the
  // completion branch of handleNextQuestion: accuracy is computed first,
  // and the fanfare/voice/confetti sit inside an `accuracy >= 60` guard.
  {
    const runnerSrc = fs.readFileSync(
      path.join(REPO_ROOT, 'src', 'shared', 'components', 'LernstudioGameRunner.tsx'),
      'utf8'
    );
    const fnStart = runnerSrc.indexOf('const handleNextQuestion');
    assert.ok(fnStart >= 0, 'L17: handleNextQuestion exists');
    const fnEnd = runnerSrc.indexOf('const handleRestartGame', fnStart);
    assert.ok(fnEnd > fnStart, 'L17: handleNextQuestion closes before handleRestartGame');
    const fnBody = runnerSrc.slice(fnStart, fnEnd);
    const accIdx = fnBody.indexOf('const accuracy = Math.min(100');
    const gateIdx = fnBody.indexOf('if (end.showVictory) {');
    assert.ok(fnBody.includes('const end = decideTemplateGameEnd(accuracy);'), 'L17: gate is the shared >=60% decision');
    const fanfareIdx = fnBody.indexOf("playSfx('fanfare_victory')");
    const voiceIdx = fnBody.indexOf("playVoice('gewonnen')");
    const confettiIdx = fnBody.indexOf('triggerConfetti()');
    const reportIdx = fnBody.indexOf('onGameComplete({');
    assert.ok(accIdx >= 0 && gateIdx > accIdx, 'L17: accuracy is computed before the fanfare gate');
    assert.ok(fanfareIdx > gateIdx && voiceIdx > gateIdx && confettiIdx > gateIdx, 'L17: fanfare, voice and confetti are inside the accuracy >= 60 gate');
    assert.ok(reportIdx > fanfareIdx, 'L17: the completion report still follows the fanfare');
    assert.ok(
      fnBody.indexOf('passed: end.passed') > 0,
      'L17: the reported passed flag still uses the same 60% rule'
    );
  }

  // --- L18 (2026-12-06): WordNinja bomb game-over reports the live score.
  // No DOM harness exists, so this is a structural pin: the bomb branch
  // (inside the setLives updater) reports scoreRef.current — never the
  // render closure's `score` — and scoreRef is mirrored wherever setScore
  // is called and reset in restartGame.
  {
    const ninjaSrc = fs.readFileSync(
      path.join(REPO_ROOT, 'src', 'shared', 'components', 'games', 'LernstudioWordNinjaGame.tsx'),
      'utf8'
    );
    const bombStart = ninjaSrc.indexOf('if (fruit.isBomb)');
    assert.ok(bombStart >= 0, 'L18: bomb branch exists');
    const bombEnd = ninjaSrc.indexOf('if (fruit.isTarget)', bombStart);
    assert.ok(bombEnd > bombStart, 'L18: bomb branch closes before the target branch');
    const bombBody = ninjaSrc.slice(bombStart, bombEnd);
    assert.ok(
      bombBody.includes('reportResultOnce(scoreRef.current, end.passed)'),
      'L18: bomb game-over reports scoreRef.current (live score)'
    );
    assert.ok(
      !bombBody.includes('reportResultOnce(score,'),
      'L18: bomb game-over no longer reports the stale closure score'
    );
    assert.ok(
      ninjaSrc.includes('scoreRef.current = nextScore'),
      'L18: scoreRef is mirrored when the score changes'
    );
    const restartStart = ninjaSrc.indexOf('const restartGame');
    assert.ok(restartStart >= 0, 'L18: restartGame exists');
    const restartBody = ninjaSrc.slice(restartStart, ninjaSrc.indexOf('};', restartStart));
    assert.ok(restartBody.includes('scoreRef.current = 0'), 'L18: restartGame resets scoreRef');
  }

  // --- Small-stuff P2-1 (re-review 2026-12-01): team-count toggle resets
  // the accuracy refs. A team-count change rebuilds the teams and restarts
  // the match, so the 60% gate must be computed on the NEW match's
  // answers only. Structural pins (no DOM harness): the toggle handler
  // must zero the refs, and the Wheel toggle must also clear the
  // reported flag + the passed state (a stale reportedRef would swallow
  // the new match's completion report entirely).
  const raceSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'src', 'shared', 'components', 'games', 'LernstudioRaceGame.tsx'),
    'utf8'
  );
  const wheelSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'src', 'shared', 'components', 'games', 'LernstudioWheelGame.tsx'),
    'utf8'
  );
  const toggleBody = (src: string): string => {
    const start = src.indexOf('const handleToggleTeamCount');
    assert.ok(start >= 0, 'handleToggleTeamCount exists');
    const end = src.indexOf('};', start);
    assert.ok(end > start, 'toggle handler closes');
    return src.slice(start, end);
  };
  assert.ok(
    toggleBody(raceSrc).includes('correctRef.current = 0'),
    'Race toggle zeroes correctRef'
  );
  assert.ok(
    toggleBody(raceSrc).includes('totalRef.current = 0'),
    'Race toggle zeroes totalRef'
  );
  assert.ok(
    toggleBody(wheelSrc).includes('correctRef.current = 0'),
    'Wheel toggle zeroes correctRef'
  );
  assert.ok(
    toggleBody(wheelSrc).includes('totalRef.current = 0'),
    'Wheel toggle zeroes totalRef'
  );
  assert.ok(
    toggleBody(wheelSrc).includes('reportedRef.current = false'),
    'Wheel toggle clears reportedRef so the new match can report'
  );
  assert.ok(
    toggleBody(wheelSrc).includes('setWheelPassed(false)'),
    'Wheel toggle clears the passed state'
  );

  // --- Small-stuff P2-2 (re-review 2026-12-01): a lost Memory game
  // earns 0 stars. The old star formula floored at 1, so the failure
  // screen lit a star the player did not earn (trophy was already gated).
  const memorySrc = fs.readFileSync(
    path.join(REPO_ROOT, 'src', 'shared', 'components', 'games', 'LernstudioMemoryGame.tsx'),
    'utf8'
  );
  assert.ok(
    memorySrc.includes('!gamePassed'),
    'Memory stars are gated on the game being passed'
  );
  assert.ok(
    /const starsEarned = !gamePassed\s*\n?\s*\? 0/.test(memorySrc),
    'a lost Memory game earns 0 stars'
  );

  // --- Item 16: portal attendance counts the FULL history. ---
  // A completed lesson 90 days ago has aged out of the 60-day RAM window,
  // so the old publisher (windowed `lessons`) counted 1/1 while the full
  // history counts 2/2. The future lesson has no report and counts in neither.
  const student = {
    id: 'stu_audit',
    groupId: 'grp_audit',
    name: 'Test Student',
    paymentStatus: 'pending'
  } as any;
  const group = {
    id: 'grp_audit',
    name: 'Test Group',
    paymentCycle: 'per_lesson',
    pricePerSession: 100
  } as any;
  const oldLesson = {
    id: 'les_old',
    groupId: 'grp_audit',
    date: shiftedDate(-90),
    time: '17:00',
    status: 'completed',
    title: 'Old lesson',
    report: { studentAttendance: { stu_audit: 'present' } }
  } as any;
  const recentLesson = {
    id: 'les_recent',
    groupId: 'grp_audit',
    date: shiftedDate(-5),
    time: '17:00',
    status: 'completed',
    title: 'Recent lesson',
    report: { studentAttendance: { stu_audit: 'present' } }
  } as any;
  const futureLesson = {
    id: 'les_future',
    groupId: 'grp_audit',
    date: shiftedDate(3),
    time: '17:00',
    status: 'scheduled',
    title: 'Future lesson'
  } as any;
  const fullHistory = [oldLesson, recentLesson, futureLesson];
  const windowedHistory = [recentLesson, futureLesson];

  const fullSnapshot = buildParentPortalSnapshotForStudent(
    student,
    group,
    fullHistory,
    [group],
    [],
    []
  );
  assert.equal(
    fullSnapshot.attendance.present,
    2,
    'full history counts the 90-day-old completed lesson (present = 2)'
  );
  assert.equal(
    fullSnapshot.attendance.last.length,
    2,
    'full history keeps the old lesson in the last-lessons list'
  );
  const windowedSnapshot = buildParentPortalSnapshotForStudent(
    student,
    group,
    windowedHistory,
    [group],
    [],
    []
  );
  assert.equal(
    windowedSnapshot.attendance.present,
    1,
    'windowed input undercounts (present = 1) — this is the BUG-16 mechanism'
  );

  // Wiring: the publisher hook must hand the FULL history to the builder.
  const hookPublisherSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'src/hooks/useParentPortalSnapshotPublisher.ts'),
    'utf8'
  );
  assert.ok(
    hookPublisherSrc.includes('getFullLessonsSnapshot'),
    'publisher hook reads the full lessons history via getFullLessonsSnapshot()'
  );
  assert.ok(
    hookPublisherSrc.includes('fullLessons,'),
    'publisher hook passes fullLessons (not the windowed list) to the snapshot builder'
  );

  // --- Item 20a: silent-success test flaw stays fixed. ---
  const termVisitSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'src/tests/termVisitPlanner.test.ts'),
    'utf8'
  );
  assert.ok(
    termVisitSrc.includes('process.exit(result.passed ? 0 : 1)'),
    'termVisitPlanner self-run exits non-zero when its tests fail'
  );
  for (const f of ['backupEngine.test.ts', 'mergeEngine.test.ts', 'financeService.test.ts']) {
    const src = fs.readFileSync(path.join(REPO_ROOT, 'src/tests', f), 'utf8');
    assert.ok(
      !src.includes('return { passed: true, log }'),
      `${f}: no unconditional passed:true return remains`
    );
    assert.ok(
      src.includes('process.exit(result.passed ? 0 : 1)'),
      `${f}: self-run exits with the real result`
    );
  }

  // --- Item 20b: games QA script checks the real code, not itself. ---
  const qaSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'scripts/test_lernstudio_gameplay_qa.mjs'),
    'utf8'
  );
  assert.ok(
    qaSrc.includes('lernstudioAudioUtils.ts'),
    'QA script reads the real sound library instead of a hardcoded key list'
  );
  assert.ok(
    qaSrc.includes('score + 100'),
    'QA script checks the real +100 template-game scoring'
  );
  assert.ok(
    !qaSrc.includes('score += 10 + streak * 2'),
    'QA script no longer tests its own toy streak model'
  );
  assert.ok(
    qaSrc.includes('process.exit(1)'),
    'QA script exits non-zero on failure'
  );
}

// Self-run when executed directly via tsx
if (
  typeof process !== 'undefined' &&
  process.argv &&
  process.argv[1]?.includes('auditGamesAttendanceFixes.test')
) {
  try {
    runAuditGamesAttendanceFixesTests();
    console.log('ALL AUDIT GAMES/ATTENDANCE FIXES TESTS PASSED ✓');
    process.exit(0);
  } catch (err) {
    console.error('AUDIT GAMES/ATTENDANCE FIXES TESTS FAILED ✕');
    console.error(err);
    process.exit(1);
  }
}
