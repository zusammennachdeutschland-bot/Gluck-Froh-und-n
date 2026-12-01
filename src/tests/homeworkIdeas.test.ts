import assert from 'node:assert/strict';
import {
  normalizeReviewWordKey,
  collectWrongWordsFromSubmissions,
  mergeReviewLists,
  pruneLearnedReviewWords,
  reviewListStorageKey,
  loadReviewList,
  saveReviewList,
  loadDismissedReviewKeys,
  dismissReviewWord,
  filterDismissedReviewWords,
  reviewWordToLernstudioItem,
  filterRecordingsForHomework,
  toLinkedRecording
} from '../utils/homeworkIdeas.js';
import type { HomeworkSubmission } from '../shared/homeworkTypes.js';
import type { GrainDiscoveredRecording } from '../types/index.js';

// Polyfill localStorage in node test environment
if (typeof localStorage === 'undefined') {
  const store: Record<string, string> = {};
  (globalThis as any).localStorage = {
    getItem: (key: string) => store[key] || null,
    setItem: (key: string, val: string) => { store[key] = val; },
    removeItem: (key: string) => { delete store[key]; }
  };
}

console.log('--- Running Homework Ideas (A8 + B7) Unit Tests ---');

const sub = (
  partial: Partial<HomeworkSubmission> & { responses: HomeworkSubmission['responses'] }
): HomeworkSubmission =>
  ({
    id: 'sub_x',
    assignmentId: 'hw_1',
    studentName: 'Test',
    attemptNumber: 1,
    startedAt: '2026-11-20T10:00:00.000Z',
    completedAt: '2026-11-20T10:05:00.000Z',
    timeSpentSeconds: 60,
    totalQuestions: 1,
    correctAnswersCount: 0,
    scorePercentage: 0,
    responses: [],
    ...partial
  }) as HomeworkSubmission;

const resp = (germanWord: string, isCorrect: boolean, correctAnswer = germanWord) => ({
  questionId: `q_${germanWord}`,
  germanWord,
  studentAnswer: isCorrect ? germanWord : 'xxx',
  correctAnswer,
  isCorrect,
  timeSpentSeconds: 5
});

const rec = (partial: Partial<GrainDiscoveredRecording>): GrainDiscoveredRecording =>
  ({
    id: 'rec_1',
    title: 'Lesson',
    startDatetime: '2026-11-20T10:00:00.000Z',
    durationSeconds: 3600,
    durationMinutes: 60,
    recordingUrl: 'https://grain.example/r1',
    sourcePlatform: 'zoom',
    matchStatus: 'unmatched',
    confidenceScore: 0,
    ...partial
  }) as GrainDiscoveredRecording;

// --- normalizeReviewWordKey ---
assert.equal(normalizeReviewWordKey('  Die Katze '), 'die katze');
assert.equal(normalizeReviewWordKey('Haus'), 'haus');
assert.equal(normalizeReviewWordKey(''), '');

// --- collectWrongWordsFromSubmissions: wrong-only, counts, arabic lookup ---
{
  const subs = [
    sub({
      id: 's1',
      studentId: 'st_1',
      assignmentId: 'hw_1',
      assignmentTitle: 'واجب 1',
      responses: [resp('die Katze', false), resp('der Hund', false), resp('das Haus', true)]
    }),
    sub({
      id: 's2',
      studentId: 'st_1',
      assignmentId: 'hw_2',
      assignmentTitle: 'واجب 2',
      startedAt: '2026-11-21T10:00:00.000Z',
      completedAt: '2026-11-21T10:05:00.000Z',
      responses: [resp('die Katze', false), resp('der Hund', true)]
    })
  ];
  const words = collectWrongWordsFromSubmissions(subs, {
    studentIds: ['st_1'],
    arabicByGerman: new Map([['die katze', 'القطة']])
  });
  // der Hund was answered correctly in the LATER submission -> learned, drops out.
  assert.deepEqual(words.map((w) => w.key), ['die katze']);
  assert.equal(words[0].incorrectCount, 2);
  assert.equal(words[0].arabic, 'القطة');
  assert.equal(words[0].assignmentTitle, 'واجب 2');
  assert.deepEqual(words[0].studentIds, ['st_1']);
}

// --- collect: per-student filter + open-mode submissions ignored under a filter ---
{
  const subs = [
    sub({ id: 's1', studentId: 'st_1', responses: [resp('die Katze', false)] }),
    sub({ id: 's2', studentId: 'st_2', responses: [resp('der Fisch', false)] }),
    sub({ id: 's3', responses: [resp('das Brot', false)] }) // no studentId (open mode)
  ];
  const forSt1 = collectWrongWordsFromSubmissions(subs, { studentIds: ['st_1'] });
  assert.deepEqual(forSt1.map((w) => w.key), ['die katze']);
  const all = collectWrongWordsFromSubmissions(subs);
  assert.deepEqual(
    all.map((w) => w.key).sort(),
    ['das brot', 'der fisch', 'die katze']
  );
}

// --- collect: wrong again after a correct answer re-enters the list ---
{
  const subs = [
    sub({ id: 's1', completedAt: '2026-11-20T10:05:00.000Z', responses: [resp('die Katze', false)] }),
    sub({
      id: 's2',
      startedAt: '2026-11-21T10:00:00.000Z',
      completedAt: '2026-11-21T10:05:00.000Z',
      responses: [resp('die Katze', true)]
    }),
    sub({
      id: 's3',
      startedAt: '2026-11-22T10:00:00.000Z',
      completedAt: '2026-11-22T10:05:00.000Z',
      responses: [resp('die Katze', false)]
    })
  ];
  const words = collectWrongWordsFromSubmissions(subs);
  assert.equal(words.length, 1);
  assert.equal(words[0].incorrectCount, 2);
}

// --- collect: empty / no wrong answers ---
assert.deepEqual(collectWrongWordsFromSubmissions([]), []);
assert.deepEqual(
  collectWrongWordsFromSubmissions([sub({ responses: [resp('die Katze', true)] })]),
  []
);

// --- mergeReviewLists: union, max count, latest date, student union ---
{
  const a = [
    {
      key: 'die katze',
      germanWord: 'die Katze',
      arabic: 'القطة',
      incorrectCount: 2,
      lastWrongAt: '2026-11-20T10:05:00.000Z',
      studentIds: ['st_1']
    }
  ];
  const b = [
    {
      key: 'die katze',
      germanWord: 'die Katze',
      incorrectCount: 3,
      lastWrongAt: '2026-11-22T10:05:00.000Z',
      studentIds: ['st_2']
    },
    { key: 'der hund', germanWord: 'der Hund', incorrectCount: 1, studentIds: ['st_2'] }
  ];
  const merged = mergeReviewLists(a, b);
  assert.equal(merged.length, 2);
  const katze = merged.find((w) => w.key === 'die katze')!;
  assert.equal(katze.incorrectCount, 3);
  assert.equal(katze.lastWrongAt, '2026-11-22T10:05:00.000Z');
  assert.equal(katze.arabic, 'القطة');
  assert.deepEqual(katze.studentIds.sort(), ['st_1', 'st_2']);
}

// --- pruneLearnedReviewWords: learned words drop, untouched words stay ---
{
  const stored = [
    { key: 'die katze', germanWord: 'die Katze', incorrectCount: 2, studentIds: ['st_1'] },
    { key: 'der hund', germanWord: 'der Hund', incorrectCount: 1, studentIds: ['st_1'] },
    { key: 'das brot', germanWord: 'das Brot', incorrectCount: 1, studentIds: ['st_1'] }
  ];
  const subs = [
    sub({
      studentId: 'st_1',
      responses: [resp('die Katze', true)] // answered correctly since -> learned
    })
  ];
  const kept = pruneLearnedReviewWords(stored, subs, { studentIds: ['st_1'] });
  // die Katze dropped; der Hund + das Brot have no new submissions, so they stay.
  assert.deepEqual(kept.map((w) => w.key).sort(), ['das brot', 'der hund']);
}

// --- localStorage review list round-trip + dismiss ---
{
  const sid = 'st_test_1';
  assert.equal(reviewListStorageKey(sid), 'gluck_homework_review_st_test_1');
  assert.deepEqual(loadReviewList(sid), []);
  saveReviewList(sid, [
    { key: 'die katze', germanWord: 'die Katze', incorrectCount: 2, studentIds: [sid] },
    { key: 'der hund', germanWord: 'der Hund', incorrectCount: 1, studentIds: [sid] }
  ]);
  assert.equal(loadReviewList(sid).length, 2);
  assert.deepEqual(loadDismissedReviewKeys(sid), []);
  dismissReviewWord(sid, 'der hund');
  assert.deepEqual(loadDismissedReviewKeys(sid), ['der hund']);
  const kept = filterDismissedReviewWords(loadReviewList(sid), loadDismissedReviewKeys(sid));
  assert.deepEqual(kept.map((w) => w.key), ['die katze']);
  localStorage.removeItem(reviewListStorageKey(sid));
  localStorage.removeItem(`gluck_homework_review_dismissed_${sid}`);
  assert.deepEqual(loadReviewList(sid), []);
}

// --- reviewWordToLernstudioItem ---
{
  const item = reviewWordToLernstudioItem({
    key: 'die katze',
    germanWord: 'die Katze',
    arabic: 'القطة',
    incorrectCount: 1,
    studentIds: ['st_1']
  });
  assert.equal(item.id, 'review:die katze');
  assert.equal(item.german, 'die Katze');
  assert.equal(item.arabic, 'القطة');
}

// --- filterRecordingsForHomework: matched first, unmatched next, newest first ---
{
  const recordings = [
    rec({ id: 'r_old_matched', startDatetime: '2026-11-18T10:00:00.000Z', matchedGroupId: 'g1' }),
    rec({ id: 'r_new_unmatched', startDatetime: '2026-11-22T10:00:00.000Z' }),
    rec({
      id: 'r_new_matched',
      startDatetime: '2026-11-21T10:00:00.000Z',
      matchedStudentIds: ['st_1']
    }),
    rec({ id: 'r_other_group', startDatetime: '2026-11-23T10:00:00.000Z', matchedGroupId: 'g2' }),
    rec({ id: 'r_no_url', startDatetime: '2026-11-24T10:00:00.000Z', recordingUrl: '' as any })
  ];
  const filtered = filterRecordingsForHomework(recordings, {
    groupId: 'g1',
    studentIds: ['st_1']
  });
  // Other-group recording excluded; no-url recording excluded; matched first (newest first), then unmatched.
  assert.deepEqual(
    filtered.map((r) => r.id),
    ['r_new_matched', 'r_old_matched', 'r_new_unmatched']
  );
  // No filter: everything valid, newest first.
  const all = filterRecordingsForHomework(recordings);
  assert.deepEqual(
    all.map((r) => r.id),
    ['r_other_group', 'r_new_unmatched', 'r_new_matched', 'r_old_matched']
  );
  assert.deepEqual(filterRecordingsForHomework([]), []);
}

// --- toLinkedRecording ---
{
  const linked = toLinkedRecording(
    rec({
      id: 'r1',
      title: 'Freitag um 3 Uhr',
      startDatetime: '2026-11-20T15:00:00.000Z',
      sourcePlatform: 'google_meet'
    })
  );
  assert.deepEqual(linked, {
    id: 'r1',
    url: 'https://grain.example/r1',
    title: 'Freitag um 3 Uhr',
    recordedAt: '2026-11-20T15:00:00.000Z',
    sourcePlatform: 'google_meet'
  });
}

console.log('All Homework Ideas (A8 + B7) tests passed.');
