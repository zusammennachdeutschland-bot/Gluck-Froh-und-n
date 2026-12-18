/**
 * Review20 FIX3 PORTAL-DELTA tests.
 * Run: tsx src/tests/review20Fix3Portal.test.ts
 * (Not registered in package.json — integrator owns that.)
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildTokensByStudentMap,
  isLivePortalTokenDocForStudent,
  type ParentPortalTokenDoc
} from '../shared/parentPortalToken';
import { normalizeHomeworkAssignment } from '../shared/homeworkStorageSync';
import { homeworkDeadlineToCairoDateInput } from '../shared/homeworkDeadline';
import {
  isGermanNumberWord as isNumShared,
  isGreetingOrPoliteTerm as isGreetShared
} from '../shared/lernstudioDistractors';
import {
  isGermanNumberWord as isNumUtils,
  isGreetingOrPoliteTerm as isGreetUtils
} from '../utils/lernstudioDistractors';
import {
  collectWrongWordsFromSubmissions,
  dismissReviewWord,
  loadDismissedReviewKeys
} from '../utils/homeworkIdeas';
import { evaluateOnlineHomeworkFollowUp } from '../utils/lessonHomeworkLinkUtils';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');
let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`✅ ${name}`);
};

const doc = (p: Partial<ParentPortalTokenDoc>): ParentPortalTokenDoc => ({
  token: 'ABCDEFGHJKLM',
  studentId: 'st1',
  ownerUid: 'uid1',
  createdAt: '2026-12-01T00:00:00.000Z',
  revoked: false,
  lastSnapshotAt: null,
  ...p
});

check('army18 P2-1 live-doc classifier: live/revoked/missing/not-covering', () => {
  assert.equal(isLivePortalTokenDocForStudent(doc({}), 'st1'), true);
  assert.equal(isLivePortalTokenDocForStudent(doc({ studentIds: ['st2', 'st1'] }), 'st1'), true);
  assert.equal(isLivePortalTokenDocForStudent(doc({ revoked: true }), 'st1'), false);
  assert.equal(isLivePortalTokenDocForStudent(null, 'st1'), false);
  assert.equal(isLivePortalTokenDocForStudent(doc({ studentIds: ['st2'], studentId: 'st2' }), 'st1'), false);
});

check('army18 P2-2 dispatch/report map picks family over solo duplicate', () => {
  const solo = doc({ token: 'ABCDEFGHJKLM', createdAt: '2026-12-10T00:00:00.000Z' });
  const family = doc({
    token: 'NPQRSTUVWXYZ',
    studentIds: ['st1', 'st2'],
    createdAt: '2026-12-01T00:00:00.000Z'
  });
  for (const order of [[solo, family], [family, solo]]) {
    assert.equal(buildTokensByStudentMap(order).get('st1')?.token, 'NPQRSTUVWXYZ');
  }
  for (const rel of [
    'src/components/WhatsAppDispatchQueueModal.tsx',
    'src/components/ArabicParentReportModal.tsx'
  ]) {
    assert.ok(read(rel).includes('buildTokensByStudentMap(portalTokenDocs'), rel);
  }
});

check('broad P2-1 partial adopted in profile + report; profile verified-only link', () => {
  const profile = read('src/components/StudentProfileModal.tsx');
  assert.ok(profile.includes('isParentPortalPartialError(err)'));
  assert.ok(profile.includes('setPortalVerifiedToken(err.token)'));
  assert.ok(profile.includes('getParentPortalTokenDocStrict(portalToken)'));
  assert.ok(profile.includes('portalVerifiedToken === portalToken'));
  assert.ok(profile.includes('refreshLocalParentPortalTokensFromFirestore({ force: true })'));
  const report = read('src/components/ArabicParentReportModal.tsx');
  assert.ok(report.includes('isParentPortalPartialError(err)'));
  assert.ok(report.includes('setPortalLinkVersion(v => v + 1)'));
});

check('army18 P3-6/P3-7 parent page: dead stale strings gone, garbage hash refetches', () => {
  const page = read('src/pages/ParentPortalPage.tsx');
  assert.ok(!page.includes('stalePrefix'), 'dead stale strings deleted (banner removed by Abdo 2026-12-02)');
  assert.ok(!page.includes('isPortalSnapshotStale'), 'no stale banner re-added');
  assert.ok(page.includes('if (nextToken !== lastTokenRef.current)'));
  assert.ok(page.includes("lastTokenRef.current = null;"));
});

check('army19 #3 group assignment questionTypes deduped', () => {
  const hw = normalizeHomeworkAssignment({
    id: 'hw1',
    title: 't',
    audienceMode: 'group',
    groupId: 'g1',
    groupName: 'G1',
    assignedStudents: [{ id: 'st1', name: 'A', groupId: 'g1' }],
    questionTypes: ['true_false', 'true_false', 'choice_2']
  } as any);
  assert.deepEqual(hw.questionTypes, ['true_false', 'choice_2']);
});

check('broad P3-3 empty selection = empty + reseed + creation guard', () => {
  const modal = read('src/shared/components/LernstudioHomeworkModal.tsx');
  assert.ok(!modal.includes('selectedItemIds.length || currentSet?.items?.length'));
  assert.ok(!modal.includes('selectedGrammarExerciseIds.length || currentGrammarExercises.length'));
  assert.ok(modal.includes('مفيش كلمات مختارة للواجب'));
  assert.ok(modal.includes('مفيش تمارين قواعد مختارة للواجب'));
  assert.ok(modal.includes('exercises: JSON.parse(JSON.stringify(finalGrammarExercises))'));
});

check('broad P3-4 stale banner dedupes verbs, renders lobby/study/quiz', () => {
  const player = read('src/pages/HomeworkPlayerPage.tsx');
  assert.ok(player.includes('!missingItems.has(id)'));
  assert.ok((player.match(/\{staleSelectionBanner\}/g) || []).length >= 3);
});

check('army19 #5 modal failures toast + keep open; edit deadline Cairo + past guard', () => {
  const modal = read('src/shared/components/LernstudioHomeworkModal.tsx');
  assert.ok(modal.includes('تعذر حذف الواجب — لم يُحذف'));
  assert.ok(modal.includes('تعذر حفظ تعديلات الواجب — لم تُحفظ'));
  assert.ok(modal.includes('homeworkDeadlineToCairoDateInput(hw.deadline)'));
  assert.ok(!modal.includes('String(hw.deadline).slice(0, 10)'));
  assert.equal(homeworkDeadlineToCairoDateInput('2026-12-10'), '2026-12-10');
  assert.equal(homeworkDeadlineToCairoDateInput('2026-12-10T23:30:00.000Z'), '2026-12-11');
  assert.equal(homeworkDeadlineToCairoDateInput('2026-12-10T10:00:00.000Z'), '2026-12-10');
  assert.equal(homeworkDeadlineToCairoDateInput('garbage'), '');
  assert.equal(homeworkDeadlineToCairoDateInput(''), '');
});

check('army19 #7 absent student who completed counts tracked+solved', () => {
  const summary = evaluateOnlineHomeworkFollowUp(
    {
      id: 'hw1',
      audienceMode: 'group',
      groupId: 'g1',
      assignedStudents: [{ id: 'st1', name: 'A', groupId: 'g1' }],
      questionCount: 5
    } as any,
    [
      {
        id: 'sub1',
        assignmentId: 'hw1',
        studentId: 'st1',
        studentName: 'A',
        status: 'completed',
        scorePercentage: 100,
        correctAnswersCount: 5,
        totalQuestions: 5,
        responses: []
      } as any
    ],
    [{ id: 'st1', name: 'A', groupId: 'g1' } as any],
    { groupId: 'g1', report: { studentAttendance: { st1: 'absent' } } } as any
  );
  assert.equal(summary.totalTrackedCount, 1);
  assert.equal(summary.solvedCount, 1);
  assert.equal(summary.absentCount, 0);
  assert.equal(summary.completionRate, 100);
});

check('army19 #8 classifiers: gut/dank/ein/eine/mal not greeting/number', () => {
  for (const [isNum, isGreet] of [
    [isNumShared, isGreetShared],
    [isNumUtils, isGreetUtils]
  ] as const) {
    assert.equal(isGreet('gut'), false);
    assert.equal(isGreet('dank'), false);
    assert.equal(isGreet('guten morgen'), true);
    assert.equal(isGreet('vielen dank'), true);
    assert.equal(isGreet('danke schön'), true);
    assert.equal(isGreet('hallo'), true);
    assert.equal(isNum('ein'), false);
    assert.equal(isNum('eine'), false);
    assert.equal(isNum('mal'), false);
    assert.equal(isNum('eins'), true);
    assert.equal(isNum('zwei'), true);
    assert.equal(isNum('einundzwanzig'), true);
  }
});

check('army19 #9 pending grading not wrong; dismissed keeps newest 200', () => {
  const words = collectWrongWordsFromSubmissions([
    {
      id: 's1',
      assignmentId: 'hw1',
      studentId: 'st1',
      completedAt: '2026-12-10T10:00:00.000Z',
      responses: [
        { germanWord: 'das Haus', isCorrect: false, pendingServerGrading: true },
        { germanWord: 'der Hund', isCorrect: false }
      ]
    } as any
  ]);
  assert.deepEqual(words.map((w) => w.key), ['der hund']);

  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v)
  };
  for (let i = 0; i < 205; i += 1) dismissReviewWord('st1', `w${i}`);
  const dismissed = loadDismissedReviewKeys('st1');
  assert.equal(dismissed.length, 200);
  assert.equal(dismissed[0], 'w5');
  assert.equal(dismissed[199], 'w204');
  dismissReviewWord('st1', 'w5');
  assert.equal(loadDismissedReviewKeys('st1')[199], 'w5', 're-dismiss refreshes recency');
});

console.log(`\nreview20Fix3Portal: ${passed} checks passed`);
