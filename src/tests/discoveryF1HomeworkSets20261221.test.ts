// Discovery F1 retry (2026-12-21): homework + learning-sets substance.
// Unwired on purpose: run directly with
// `tsx src/tests/discoveryF1HomeworkSets20261221.test.ts`.
import assert from 'node:assert/strict';
import {
  buildSeparatedHomeworkTrackingLists,
  getPendingHomeworkFollowUps
} from '../utils/homeworkFollowUpUtils';
import {
  evaluateOnlineHomeworkFollowUp,
  resolveStudentPersonalOnlineHomeworkResult,
  preloadHomeworkLinkModule
} from '../utils/lessonHomeworkLinkUtils';
await preloadHomeworkLinkModule(); // Bundle E: homework chunk on demand
import { buildMissingLetterMask, partitionSaveableGrammarExercises } from '../shared/lernstudioVocabularyAdapter';
import { buildDynamicQuestionPool, isValidMissingLetterMask } from '../shared/lernstudioQuestionAdapter';
import { validateAndParseLernstudioJson } from '../shared/lernstudioAiUtils';
import {
  computeHomeworkContentFingerprint,
  restoreGamificationStateFromSnapshot
} from '../shared/homeworkGamification';
import { collectWrongWordsFromSubmissions } from '../utils/homeworkIdeas';

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

const now = new Date('2026-12-21T12:00:00');
const hw: any = {
  id: 'hw1', title: 'HW', audienceMode: 'group', groupId: 'g1', groupName: 'G',
  assignedStudents: [
    { id: 'sArch', name: 'Arch', groupId: 'g1' },
    { id: 'sAct', name: 'Act', groupId: 'g1' }
  ],
  isActive: true, status: 'active', createdAt: now.toISOString(),
  questionCount: 10, setSnapshot: { items: [] }, allowedGameModes: [],
  maxAttempts: 0, allowReplay: true, createdBy: 't'
};
const students: any[] = [
  { id: 'sArch', name: 'Arch', groupId: 'g1', status: 'archived' },
  { id: 'sAct', name: 'Act', groupId: 'g1', status: 'active' }
];

check('archived snapshot member excluded from follow-up tracking', () => {
  const lists = buildSeparatedHomeworkTrackingLists({
    lessons: [], groups: [{ id: 'g1', name: 'G' }] as any, students,
    assignments: [hw], submissions: [], now, ignoreBrowserLocalFlags: true
  });
  const summary = lists.onlineFollowUps[0]?.onlineFollowUpSummary;
  assert.equal(summary?.totalTrackedCount, 1);
  assert.deepEqual(summary?.studentResults.map((s) => s.studentName), ['Act']);
});

check('pending follow-up anchors to next future lesson, not started one', () => {
  const lessons: any[] = [
    { id: 'l1', groupId: 'g1', status: 'completed', date: '2026-12-19', time: '10:00' },
    { id: 'l2', groupId: 'g1', status: 'scheduled', date: '2026-12-21', time: '09:00' },
    { id: 'l3', groupId: 'g1', status: 'scheduled', date: '2026-12-22', time: '10:00' }
  ];
  const pending = getPendingHomeworkFollowUps(lessons, [{ id: 'g1', name: 'G' }] as any, now);
  assert.equal(pending.length, 1);
  assert.equal(pending[0].nextLessonDateStr, '2026-12-22');
  assert.equal(pending[0].isTomorrow, true);
});

check('private evaluate: archived lesson does not resurrect under namesake', () => {
  const openHw: any = { ...hw, audienceMode: 'open', groupId: undefined, assignedStudents: undefined };
  const roster: any[] = [
    { id: 'sArch', name: 'Same', status: 'archived' },
    { id: 'sAct', name: 'Same', status: 'active' }
  ];
  const summary = evaluateOnlineHomeworkFollowUp(openHw, [], roster, {
    groupId: 'quick_group', studentId: 'sArch', studentName: 'Same'
  } as any);
  assert.equal(summary.totalTrackedCount, 0);
  assert.equal(summary.studentResults.length, 0);
});

check('personal result: cross-group same-name submission does not leak', () => {
  const sub: any = {
    id: 'sub1', assignmentId: 'hw1', studentName: 'Act', groupId: 'otherGroup',
    attemptNumber: 1, status: 'completed', startedAt: '', completedAt: '2026-12-20',
    timeSpentSeconds: 10, totalQuestions: 10, correctAnswersCount: 9,
    scorePercentage: 90, responses: []
  };
  const res = resolveStudentPersonalOnlineHomeworkResult(hw, [sub], {
    id: 'sAct', name: 'Act', groupId: 'g1'
  } as any);
  assert.equal(res?.hasSubmission, false);
  assert.equal(
    resolveStudentPersonalOnlineHomeworkResult(hw, [sub], {
      id: 'sArch', name: 'Arch', groupId: 'g1', status: 'archived'
    } as any),
    null
  );
});

check('missing-letter mask: internal consonant only everywhere', () => {
  assert.equal(buildMissingLetterMask('der Tag'), ''); // only last-letter consonant
  assert.equal(buildMissingLetterMask('der Hund'), 'Hu_d');
  assert.equal(isValidMissingLetterMask('der Hund', 'der Hun_'), false);
  assert.equal(isValidMissingLetterMask('der Hund', 'der _und'), false);
  assert.equal(isValidMissingLetterMask('der Hund', 'der H_nd'), false); // vowel
  assert.equal(isValidMissingLetterMask('der Hund', 'der Hu_d'), true);
});

check('import: article twins dedupe + vowel mask regenerated', () => {
  const r = validateAndParseLernstudioJson(JSON.stringify({
    title: 'T', level: 'B1',
    items: [
      { german: 'der Hund', arabic: 'كلب', missingLetterWord: 'H_nd' },
      { german: 'Hund', article: 'der', arabic: 'كلب' }
    ]
  }));
  assert.equal(r.success, true);
  assert.equal(r.data?.level, 'A2');
  assert.equal(r.data?.items?.length, 1);
  assert.equal(r.data?.items?.[0].missingLetterWord, 'Hu_d');
});

check('grammar partition dedupes exact exercises', () => {
  const ex: any = { id: 'e1', type: 'multiple_choice', question: 'Q?', correctAnswer: 'der', options: ['der', 'die'] };
  const { validExercises, droppedCount } = partitionSaveableGrammarExercises([
    ex, { ...ex, id: 'e2' }, { ...ex, id: 'e3', question: 'Other?' }
  ]);
  assert.equal(validExercises.length, 2);
  assert.equal(droppedCount, 1);
});

check('question pool: duplicate grammar ids + accepted variants dropped', () => {
  const set: any = {
    id: 's1', title: 'T', topic: 'T', level: 'A1', difficulty: 'easy',
    createdAt: '', updatedAt: 0, setKind: 'mixed', items: [],
    customExercises: [
      { id: 'c1', type: 'multiple_choice', question: 'Q1', correctAnswer: 'der', acceptedAnswers: ['die'], options: ['der', 'die', 'das'] },
      { id: 'c1', type: 'multiple_choice', question: 'Q2', correctAnswer: 'das', options: ['das', 'der'] }
    ]
  };
  const pool = buildDynamicQuestionPool(set, 'ar', { seed: 'f1' });
  const ids = pool.map((q) => q.id);
  assert.equal(new Set(ids).size, ids.length);
  const q1 = pool.find((q) => q.prompt === 'Q1');
  assert.ok(q1 && !q1.options?.includes('die'));
});

check('gamification restore: freeze consumes closed time first', () => {
  const restored = restoreGamificationStateFromSnapshot(
    {
      points: 50, streak: 12, maxStreak: 5, doublePointsActive: false,
      timeRemainingSeconds: 300, initialTimerSeconds: 600,
      freezeRemainingSeconds: 100, slowMotionRemainingSeconds: 0,
      processedQuestionIds: [], appliedBonusRoundIds: [], bonusHistory: []
    } as any,
    10, undefined, Date.now() - 60_000
  );
  assert.equal(restored.freezeRemainingSeconds, 40);
  assert.equal(restored.timeRemainingSeconds, 300);
  assert.equal(restored.maxStreak, 12);
});

check('fingerprint sees hideGermanText edits', () => {
  const base: any = [{ id: 'q1', correctAnswer: 'der Hund', options: ['der Hund'] }];
  const edited: any = [{ id: 'q1', correctAnswer: 'der Hund', options: ['der Hund'], hideGermanText: true }];
  assert.notEqual(
    computeHomeworkContentFingerprint(base),
    computeHomeworkContentFingerprint(edited)
  );
});

check('review list orders by updatedAt for in-progress wrongs', () => {
  const subs: any[] = [
    {
      id: 'a', assignmentId: 'hw1', studentId: 'sAct', attemptNumber: 1,
      status: 'completed', startedAt: '2026-12-18T10:00:00Z',
      completedAt: '2026-12-18T10:10:00Z', updatedAt: '2026-12-18T10:10:00Z',
      responses: [{ questionId: 'q1', germanWord: 'der Hund', studentAnswer: 'der Hund', correctAnswer: 'der Hund', isCorrect: true, timeSpentSeconds: 5 }]
    },
    {
      id: 'b', assignmentId: 'hw1', studentId: 'sAct', attemptNumber: 2,
      status: 'in_progress', startedAt: '2026-12-17T10:00:00Z',
      completedAt: '', updatedAt: '2026-12-20T10:00:00Z',
      responses: [{ questionId: 'q1', germanWord: 'der Hund', studentAnswer: 'die Hund', correctAnswer: 'der Hund', isCorrect: false, timeSpentSeconds: 5 }]
    }
  ];
  const words = collectWrongWordsFromSubmissions(subs, { studentIds: ['sAct'] });
  assert.equal(words.length, 1);
  assert.equal(words[0].germanWord, 'der Hund');
});

console.log(`\n${passed} checks passed`);
