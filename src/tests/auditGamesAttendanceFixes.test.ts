/**
 * Audit-fixes regression tests — Top-20 items 12, 16, 20 (2026-11-29).
 *
 * Item 12 (BUG-11/12): template-game win logic.
 *   - Solo template games: a wrong LAST answer must end the game (game over),
 *     never a victory with `passed: true`; `passed` must come from
 *     first-attempt accuracy (>= 60%, like GameRunner).
 *   - Team template games: wrong questions must return in a retry round
 *     (GameRunner-style, practice only); `passed` must come from accuracy,
 *     and a real loss (below 60%) must be possible.
 * Item 16 (BUG-16/R4): portal attendance must be counted from the FULL
 *   lessons history, not the 60-day RAM window — verified behaviourally on
 *   the pure snapshot builder plus a wiring check on the publisher hook.
 * Item 20 (BUG-17): the silent-success test flaw must stay fixed, and the
 *   games QA script must check the real sound library / real scoring.
 *
 * No DOM harness exists in this repo, so the game checks are source pins
 * (the established pattern in parentPortalSubPages.test.ts) while the
 * attendance check runs the real builder function.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildParentPortalSnapshotForStudent } from '../services/parentPortalSnapshotPublisher';
import { computeTemplateGameAccuracy, isTemplateGamePassed, TEMPLATE_GAME_PASS_THRESHOLD } from '../shared/components/games/useTemplateGameQuestions';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const GAMES_DIR = path.join(REPO_ROOT, 'src/shared/components/games');

const SOLO_TEMPLATE_GAMES = [
  'LernstudioBridgeBuilderGame',
  'LernstudioColorMasterGame',
  'LernstudioFactoryMachineGame',
  'LernstudioFollowCluesGame',
  'LernstudioRobotRepairGame',
  'LernstudioRocketCountdownGame',
  'LernstudioSubmarineGame',
  'LernstudioVendingMachineGame',
  'LernstudioWordRhythmGame',
  'LernstudioWordWashGame'
];

const TEAM_TEMPLATE_GAMES = [
  'LernstudioIslandCrossingGame',
  'LernstudioPitStopGame',
  'LernstudioPuzzleMastersGame',
  'LernstudioSpaceFleetGame',
  'LernstudioTargetAttackGame',
  'LernstudioTeamAuctionGame',
  'LernstudioTowerArchitectsGame'
];

function readGame(name: string): string {
  return fs.readFileSync(path.join(GAMES_DIR, `${name}.tsx`), 'utf8');
}

function countOccurrences(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1;
}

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
  // --- Item 12a: shared hook exposes the accuracy rule. ---
  const hookSrc = fs.readFileSync(
    path.join(GAMES_DIR, 'useTemplateGameQuestions.ts'),
    'utf8'
  );
  assert.ok(
    hookSrc.includes('TEMPLATE_GAME_PASS_THRESHOLD = 60'),
    'hook defines TEMPLATE_GAME_PASS_THRESHOLD = 60 (GameRunner rule)'
  );
  assert.ok(
    hookSrc.includes('const getAccuracy = useCallback'),
    'hook exposes getAccuracy() for first-attempt accuracy'
  );
  assert.ok(
    hookSrc.includes('getAccuracy\n  };') || hookSrc.includes('getAccuracy'),
    'hook returns getAccuracy in its session object'
  );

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
  assert.ok(
    hookSrc.includes('computeTemplateGameAccuracy(correctCountRef.current, attemptsCountRef.current)'),
    'getAccuracy must delegate to the pure helper (same arithmetic, one place)'
  );

  // --- Item 12a: solo template games — wrong last answer is a game over. ---
  for (const name of SOLO_TEMPLATE_GAMES) {
    const src = readGame(name);
    assert.ok(
      !src.includes('passed: true'),
      `${name}: no unconditional passed:true remains (wrong-last-answer victory)`
    );
    assert.ok(
      countOccurrences(src, 'getAccuracy() >= TEMPLATE_GAME_PASS_THRESHOLD') >= 2,
      `${name}: passed comes from accuracy in both the correct-last and wrong-last branches`
    );
    assert.ok(
      src.includes('setIsGameOver(true);'),
      `${name}: wrong last answer ends the game instead of showing victory`
    );
  }

  // --- Item 12b: team template games — retry round + accuracy-based pass. ---
  for (const name of TEAM_TEMPLATE_GAMES) {
    const src = readGame(name);
    assert.ok(
      src.includes('wrongIndicesRef') && src.includes('retryQueueRef'),
      `${name}: wrong questions are queued for a retry round`
    );
    assert.ok(
      src.includes('advanceAfterAnswer'),
      `${name}: retry round advances through the queued questions`
    );
    assert.ok(
      src.includes('const passed = getAccuracy() >= TEMPLATE_GAME_PASS_THRESHOLD;'),
      `${name}: passed comes from first-attempt accuracy, not from a positive score`
    );
    assert.ok(
      !src.includes('passed: best > 0') &&
        !src.includes('passed: bestPct > 0') &&
        !src.includes('passed: best > 100'),
      `${name}: no "some team scored" pass rule remains`
    );
    assert.ok(
      src.includes('setIsGameOver(true);'),
      `${name}: a below-threshold match is genuinely lost (real loss possible)`
    );
  }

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
