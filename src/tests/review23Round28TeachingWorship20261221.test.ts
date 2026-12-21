// Review23 ROUND28 teaching/games/homework/sets/worship — 2026-12-21.
// NEW only (rounds 1-27 deduped; leads were the untouched exports of
// homeworkStorageSync / homeworkIdeas / overallCategory / worship
// notifications / dictation): fallback attempt limits trusting an
// allowReplay:'false' string, audience/roster/identity helpers
// crashing on numeric ids and authorising a deleted:'true' snapshot
// student or rejecting an NFD/spacing name twin, dedupe splitting on
// a padded assignmentId with a ' Completed ' status and
// cloudSynced:'false' reading synced, local cap dropping a pending
// cloudSynced:'false' record, preserve duplicating a padded-id
// incoming record, stage/question-count helpers ignoring variant
// type tokens and string/Arabic counts, archived-meta junk rows
// blocking every later save, refresh timestamps trusting
// string/future/negative values, participant identity splitting on
// NFD names and padded assignment ids, review-word item ids
// colliding on a missing key, dictation dropping Arabic-Indic digits
// and decimal commas, overallCategory missing Arabic-digit scores
// and label/lang variants, worship notification ids falling back to
// today on an Arabic-digit date, worship settings ignoring
// Arabic-digit numbers / 'off' toggles / ISO quietUntil, and game
// results zeroing Arabic-digit scores and splitting mode variants.
// Unwired on purpose: run directly with
// `TZ=Africa/Cairo npx tsx src/tests/review23Round28TeachingWorship20261221.test.ts`.
import assert from 'node:assert/strict';
import {
  buildDeterministicSubmissionId, buildMinimalHomeworkShareUrl,
  buildShortHomeworkShareUrl, calculateTotalHomeworkQuestions,
  capLocalRecordsKeepingPending, deduplicateSubmissions,
  encodeQuestionTypeCountsParam, extractShortIdFromPathname,
  formatHomeworkStorageSize, getArchivedAssignmentsMetadata,
  getAuthorizedGroupStudentsForAssignment, getHomeworkFollowUpRoster,
  getHomeworkLastRefreshTimestamp, getOrCreateOpenParticipantId,
  getQuestionTypeMeta, getSubmissionIdentityKey,
  normalizeHomeworkAssignment, parseQuestionTypeCountsParam,
  preserveLocalHomeworkRecordsOnSyncSave, recordHomeworkLastRefreshTimestamp,
  resolveAssignmentAudienceMode, resolveFallbackAttemptLimits,
  resolveStageQuestionCount, saveArchivedAssignmentMetadata,
  validateHomeworkSubmissionIdentity,
} from '../shared/homeworkStorageSync';
import {
  collectWrongWordsFromSubmissions, filterRecordingsForHomework,
  loadDismissedReviewKeys, loadReviewList, reviewWordToLernstudioItem,
  toLinkedRecording,
} from '../utils/homeworkIdeas';
import {
  bestDictationAlternative, buildDictationDeck, classifyRecognitionError,
  decideDictationSupport, judgeDictationAttempt, levenshtein,
  normalizeGermanForDictation,
} from '../shared/germanDictation';
import {
  localizeOverallCategory, overallCategoryBandForScore,
} from '../utils/overallCategory';
import {
  filterRestorableWorshipPending, isWorshipNotificationId,
  worshipNotificationId, worshipPlanMatchesPending,
} from '../services/worship/worshipNotifications';
import { normalizeWorshipSettings } from '../services/worship/worshipSettings';
import {
  buildSetGameStatsMap, sanitizeLernstudioGameResult,
} from '../shared/lernstudioGameResults';

const checks: Array<[string, () => void]> = [];
const check = (name: string, fn: () => void) => { checks.push([name, fn]); };

check('homework fallback: string limits honoured, false-string replay denied', () => {
  assert.deepEqual(
    resolveFallbackAttemptLimits({ maxAttempts: '٣', allowReplay: 'false' } as any),
    { maxAttempts: 3, allowReplay: false });
  assert.deepEqual(
    resolveFallbackAttemptLimits({ maxAttempts: 0, allowReplay: 'false' } as any),
    { maxAttempts: 0, allowReplay: false },
    "unlimited attempts + allowReplay:'false' granted replay");
  assert.deepEqual(
    resolveFallbackAttemptLimits({ maxAttempts: '2', allowReplay: 'yes' } as any),
    { maxAttempts: 2, allowReplay: true });
});

check('homework audience/roster/identity: numeric ids, deleted-string, name twins', () => {
  assert.equal(resolveAssignmentAudienceMode({ groupId: 123 } as any), 'group');
  const authorized = getAuthorizedGroupStudentsForAssignment(
    {
      audienceMode: 'group', groupId: 'g1',
      assignedStudents: [
        { id: 's1', name: 'A', deleted: 'true' },
        { id: 5, name: 'Schön' },
      ],
    } as any,
    [{ id: 's2', name: 'B', groupId: 'g1', deleted: 'false' }] as any);
  assert.deepEqual(authorized.map((s) => s.id), ['5', 's2'],
    "deleted:'true' snapshot authorised / deleted:'false' roster dropped / numeric id crashed");
  const hw = {
    id: 'h1', audienceMode: 'group', groupId: 'g1',
    assignedStudents: [{ id: 's1', name: 'Judy  Schön' }],
  } as any;
  assert.equal(validateHomeworkSubmissionIdentity(hw,
    { studentId: ' s1 ', studentName: ' Judy Scho\u0308n ' } as any).valid, true,
    'NFD/spacing name twin rejected as a different student');
  const roster = getHomeworkFollowUpRoster(
    { audienceMode: 'group', groupId: 'g1', createdAt: '2026-12-01' } as any,
    [
      { id: 's2', name: 'B', groupId: 'g2',
        groupHistory: [{ groupId: ' g1 ', joinedDate: '2026-11-01', leftDate: '2026-12-10' }] },
      { id: 's3', name: 'C', groupId: 'g1', joinedDate: Date.parse('2026-12-20T12:00:00Z') },
    ] as any);
  assert.deepEqual(roster.map((s) => s.id), ['s2'],
    'padded history group missed / epoch joinedDate after creation included');
});

check('homework dedupe/identity: padded assignment, status variant, false-string sync', () => {
  assert.equal(getSubmissionIdentityKey({ studentId: 5 } as any), 'sid::5');
  const deduped = deduplicateSubmissions([
    { id: 'a', assignmentId: 'h1', studentId: 's1', attemptNumber: 1,
      status: ' Completed ', cloudSynced: 'false', responses: [1],
      updatedAt: '2026-01-01T00:00:00Z' },
    { id: 'b', assignmentId: ' h1 ', studentId: 's1', attemptNumber: '١',
      status: 'in_progress', responses: [1, 2, 3],
      updatedAt: '2026-01-02T00:00:00Z' },
  ] as any);
  assert.equal(deduped.length, 1, 'padded assignmentId split one attempt into two');
  assert.equal(deduped[0].id, 'a', "' Completed ' lost to a newer in-progress twin");
  assert.equal(deduped[0].cloudSynced, false, "cloudSynced:'false' read as synced");
});

check('homework local cap/preserve: pending false-string kept, padded id not duplicated', () => {
  const capped = capLocalRecordsKeepingPending([
    { id: 'a', cloudSynced: true }, { id: 'b', cloudSynced: true },
    { id: 'p', cloudSynced: 'false' },
  ] as any, 2, 'x');
  assert.ok(capped.some((r: any) => r.id === 'p'),
    "pending cloudSynced:'false' record dropped by the cap");
  const preserved = preserveLocalHomeworkRecordsOnSyncSave(
    [{ id: 'x', v: 1 }] as any, [{ id: ' x ', v: 2 }] as any);
  assert.equal(preserved.length, 1, 'padded incoming id duplicated the local record');
  assert.equal((preserved[0] as any).v, 2, 'incoming record did not win');
});

check('homework stages/counts/meta: variant tokens and string/Arabic counts', () => {
  assert.equal(getQuestionTypeMeta(' Missing-Letter ' as any).id, 'missing_letter');
  assert.equal(resolveStageQuestionCount(' Missing_Letter ' as any, 10,
    { missing_letter: '٣' } as any), 3);
  assert.equal(calculateTotalHomeworkQuestions(10,
    ['missing_letter', ' Missing_Letter '] as any), 10,
    'variant duplicate type double-counted the stage');
  assert.equal(encodeQuestionTypeCountsParam(
    ['missing_letter', 'missing_letter'], { missing_letter: '٣' } as any),
    'missing_letter:3');
  assert.deepEqual(parseQuestionTypeCountsParam('missing-letter:٣,true_false:5'),
    { missing_letter: 3, true_false: 5 });
  assert.equal(formatHomeworkStorageSize('٢٠٤٨' as any), '2 ك.ب');
});

check('homework normalize: junk groupName, variant types, false-string deleted auto-closes', () => {
  const n = normalizeHomeworkAssignment({
    id: 'h1', audienceMode: 'group', groupId: ' g1 ', groupName: 42,
    questionTypes: ['missing_letter', ' Missing_Letter ', 'missing-letter'],
  } as any);
  assert.equal(n.groupName, '42');
  assert.deepEqual(n.questionTypes, ['missing_letter']);
  const closed = normalizeHomeworkAssignment({
    id: 'h2', audienceMode: 'open', deleted: 'false', status: 'active',
    dueDate: '2020-01-01',
  } as any);
  assert.equal(closed.status, 'closed',
    "deleted:'false' blocked the past-due auto-close");
  assert.equal(closed.isActive, false);
});

check('homework archived meta/refresh: junk rows cleaned, save still lands', () => {
  const store = new Map<string, string>();
  (globalThis as any).window = { addEventListener: () => {}, dispatchEvent: () => {} };
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() { return store.size; },
  };
  (globalThis as any).window.localStorage = (globalThis as any).localStorage;
  try {
    store.set('glueck_hw_archived_meta_v1_local_unauthenticated', JSON.stringify([
      null, 'x', { id: ' hw1 ', title: 42, questionCount: '٥' },
      { id: 'hw1', title: 'dup' },
    ]));
    const meta = getArchivedAssignmentsMetadata();
    assert.equal(meta.length, 1, 'junk/duplicate archived rows survived');
    assert.equal(meta[0].id, 'hw1');
    assert.equal(meta[0].questionCount, 5);
    saveArchivedAssignmentMetadata({ id: 'hw2', title: 'T' } as any);
    assert.ok(getArchivedAssignmentsMetadata().some((m) => m.id === 'hw2'),
      'a junk archived row blocked every later save');
    store.set('glueck_hw_last_refresh_v1_local_unauthenticated', JSON.stringify(
      { a: '١٢٣', b: 99999999999999, c: -5 }));
    assert.equal(getHomeworkLastRefreshTimestamp(' a '), 123);
    assert.ok(getHomeworkLastRefreshTimestamp('b') <= Date.now(),
      'far-future refresh timestamp trusted (refresh suppressed for years)');
    assert.equal(getHomeworkLastRefreshTimestamp('c'), 0);
    const recorded = recordHomeworkLastRefreshTimestamp('x', '٤٥٦' as any);
    assert.equal(recorded, 456);
    assert.equal(getHomeworkLastRefreshTimestamp('x'), 456);
  } finally {
    delete (globalThis as any).window;
    delete (globalThis as any).localStorage;
  }
});

check('homework participant/deterministic identity: NFD and padded twins unify', () => {
  const store = new Map<string, string>();
  (globalThis as any).window = { addEventListener: () => {}, dispatchEvent: () => {} };
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
  };
  (globalThis as any).window.localStorage = (globalThis as any).localStorage;
  try {
    const first = getOrCreateOpenParticipantId('hw1', 'Schön');
    assert.equal(getOrCreateOpenParticipantId('hw1', 'Scho\u0308n'), first,
      'NFD name minted a second participant identity');
    assert.equal(getOrCreateOpenParticipantId(' hw1 ', ' Schön  '), first,
      'padded assignment id minted a second participant identity');
    const det = buildDeterministicSubmissionId(' hw1 ', ' s1 ', 'A', '٢' as any);
    assert.ok(det.endsWith('_a2'), `Arabic-digit attempt became ${det}`);
    assert.equal(buildDeterministicSubmissionId('hw1', 's1', 'A', 1.5),
      buildDeterministicSubmissionId('hw1', 's1', 'A', 1),
      'fractional attempt minted a distinct submission id');
  } finally {
    delete (globalThis as any).window;
    delete (globalThis as any).localStorage;
  }
});

check('homework share urls: extra path rejected, junk fields do not crash', () => {
  assert.equal(extractShortIdFromPathname('/Herr-Abdul-rahman/AbC123/extra'), '',
    'a longer path still resolved as the short link');
  assert.equal(extractShortIdFromPathname('/Herr-Abdul-rahman/AbC123/'), 'AbC123');
  assert.equal(
    buildMinimalHomeworkShareUrl({ id: ' h/1 ', shareToken: 123 } as any,
      ' https://x.test/ '),
    'https://x.test/homework/h%2F1?token=123');
  assert.equal(buildShortHomeworkShareUrl({ shortId: 123456 } as any,
    'https://x.test/'), 'https://x.test/Herr-Abdul-rahman/123456');
});

check('homework ideas: review item key, linked epoch, matched-string recording', () => {
  assert.equal(reviewWordToLernstudioItem(
    { key: ' HUND ', germanWord: 'Hund', arabic: 'كلب' } as any).id, 'review:hund');
  assert.equal(reviewWordToLernstudioItem(
    { germanWord: 'Katze' } as any).id, 'review:katze',
    'missing key collapsed every review item onto review:');
  const collected = collectWrongWordsFromSubmissions([
    { studentId: 's1', assignmentId: ' hw1 ', assignmentTitle: ' T ',
      responses: [{ germanWord: 'Hund', isCorrect: false }] },
  ] as any);
  assert.equal(collected[0].assignmentId, 'hw1');
  const linked = toLinkedRecording({
    id: ' r1 ', recordingUrl: 'https://x.test/r',
    startDatetime: 1766000000000, sourcePlatform: ' grain ',
  } as any);
  assert.equal(linked.recordedAt, new Date(1766000000000).toISOString(),
    'epoch recording time dropped from the linked recording');
  assert.equal(linked.sourcePlatform, 'grain');
  const filtered = filterRecordingsForHomework([
    { id: 'r1', recordingUrl: 'https://x.test/1', matchedStudentIds: 's9' },
    { id: 'r2', recordingUrl: 'https://x.test/2' },
  ] as any, { studentIds: ['s1'] });
  assert.deepEqual(filtered.map((r) => r.id), ['r2'],
    "another student's recording (string matched ids) surfaced as unmatched");
  const store = new Map<string, string>([
    ['gluck_homework_review_s1', JSON.stringify([
      { key: 'hund', germanWord: 'Hund', incorrectCount: 0 },
      { key: 'katze', germanWord: 'Katze', incorrectCount: '٢',
        lastWrongAt: '2999-01-01T00:00:00Z', assignmentId: ' hw1 ' },
    ])],
    ['gluck_homework_review_dismissed_s1', JSON.stringify([' HUND ', 'hund', '', 5])],
  ]);
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
  };
  try {
    const loaded = loadReviewList('s1');
    assert.deepEqual(loaded.map((w) => w.key), ['katze'],
      'zero-count stored review word still listed');
    assert.ok(Date.parse(loaded[0].lastWrongAt || '') <= Date.now(),
      'far-future lastWrongAt pinned the review sort');
    assert.equal(loaded[0].assignmentId, 'hw1');
    assert.deepEqual(loadDismissedReviewKeys('s1'), ['hund']);
  } finally {
    delete (globalThis as any).localStorage;
  }
});

check('dictation: Arabic digits, decimal comma, deck/support/error variants', () => {
  assert.equal(normalizeGermanForDictation('٢١'), 'einundzwanzig');
  assert.equal(judgeDictationAttempt('drei Komma fünf', '3,5').verdict, 'exact',
    'decimal comma scored as a miss');
  const deck = buildDictationDeck([
    { id: ' 1 ', german: 'Hund', article: 'der', arabic: {}, english: 'dog',
      exampleSentenceGerman: {}, example: 'Der Hund läuft.' },
  ] as any, { includeExamples: 'false', maxItems: '٥' } as any);
  assert.equal(deck.length, 1, "includeExamples:'false' still dealt the example");
  assert.equal(deck[0].meaning, 'dog', 'junk arabic blocked the english meaning');
  assert.equal(deck[0].id, '1');
  const withExample = buildDictationDeck([
    { id: '1', german: 'Hund', exampleSentenceGerman: {}, example: 'Der Hund läuft.' },
  ] as any);
  assert.equal(withExample.length, 2, 'junk exampleSentenceGerman blocked the example');
  assert.deepEqual(decideDictationSupport(
    { hasRecognitionCtor: 'true', isNativePlatform: 'false', isSecureContext: 'yes' } as any),
    { speakAvailable: true, reason: null });
  assert.equal(classifyRecognitionError('not_allowed'), 'permission');
  assert.equal(levenshtein(null as any, 'hund'), 4);
  assert.equal(bestDictationAlternative('Hund', 'Hund' as any).result.verdict, 'exact');
});

check('overall category: Arabic score, label and lang variants', () => {
  assert.equal(overallCategoryBandForScore('٧٥'), 'excellent');
  assert.equal(overallCategoryBandForScore('45/90'), 'needs_improvement',
    'fraction score read as its numerator');
  assert.equal(localizeOverallCategory('جيد جدا', null, 'en'), 'Very Good');
  assert.equal(localizeOverallCategory('very_good', null, 'de'), 'Sehr Gut');
  assert.equal(localizeOverallCategory('Excellent', null, ' AR '), 'ممتاز');
  assert.equal(localizeOverallCategory('Excellent', null, 'de-DE'), 'Ausgezeichnet');
});

check('worship notifications: Arabic date/slot ids, restorable and pending variants', () => {
  assert.equal(
    worshipNotificationId('adhan', '٢٠٢٦-١٢-٢٠', '٢' as any),
    worshipNotificationId('adhan', '2026-12-20', 2),
    'Arabic-digit date/slot fell back to today/slot 0');
  assert.equal(isWorshipNotificationId('٢٠٠٠٠٠٠١' as any), true);
  const future = new Date(Date.now() + 3600e3);
  const restorable = filterRestorableWorshipPending([
    { id: 999, extra: { kind: ' Azkar ' }, schedule: { at: future } },
    { id: worshipNotificationId('azkar', '2026-12-21', 600),
      extra: { kind: 'azkar' }, schedule: { at: 'junk' } },
  ] as any, { azkarEnabled: true } as any);
  assert.equal(restorable.length, 1,
    'padded kind dropped / junk instant resurrected after a failed schedule');
  assert.equal(restorable[0].id, 999);
  assert.equal(worshipPlanMatchesPending(
    [{ id: 20000001, at: future }] as any,
    [{ id: '20000001', schedule: { at: String(future.getTime()) } }] as any),
    true, 'string id/epoch pending never matched the plan (reschedule churn)');
});

check('worship settings: Arabic numbers, off toggle, ISO quietUntil', () => {
  const s = normalizeWorshipSettings({
    adhanEnabled: 'off', beforePrayerMinutes: '١٥', azkarStartHour: '٦',
    quietUntil: new Date(Date.now() + 3600e3).toISOString(),
  } as any);
  assert.equal(s.adhanEnabled, false, "'off' adhan toggle came back ON");
  assert.equal(s.beforePrayerMinutes, 15);
  assert.equal(s.azkarStartHour, 6);
  assert.ok(s.quietUntil > Date.now(), 'ISO quietUntil dropped (azkar during lesson)');
});

check('games: Arabic-digit result numbers and mode variants stay one bucket', () => {
  const r = sanitizeLernstudioGameResult({
    id: 'r1', setId: 'set1', gameMode: 'word-ninja', score: '٨',
    maxScore: '١٠', accuracy: '٨٠', passed: 'yes', playedAt: '2026-12-20T12:00:00Z',
    teamScores: { ' Team A ': '٥', 'Team A': 7 },
  } as any);
  assert.ok(r);
  assert.equal(r?.score, 8);
  assert.equal(r?.accuracy, 80);
  assert.equal(r?.passed, true, '>=60% Arabic-digit accuracy did not pass');
  assert.equal(r?.gameMode, 'word_ninja' as any);
  assert.deepEqual(r?.teamScores, { 'Team A': 7 });
  const stats = buildSetGameStatsMap([
    { id: 'a', setId: 'set1', gameMode: 'word-ninja', score: 5, accuracy: 80,
      passed: true, playedAt: 1000 },
    { id: 'b', setId: 'set1', gameMode: 'word_ninja', score: 9, accuracy: 80,
      passed: true, playedAt: 2000 },
  ] as any);
  assert.equal(Object.keys(stats.get('set1')?.bestByMode || {}).length, 1,
    'mode spelling variants split the best-score bucket');
  assert.equal(stats.get('set1')?.bestScore, 9);
});

let failed = 0;
for (const [name, fn] of checks) {
  try { fn(); console.log(`ok - ${name}`); }
  catch (err) { failed += 1; console.error(`FAIL - ${name}\n  ${(err as Error).message}`); }
}
console.log(`${checks.length - failed}/${checks.length} checks passed`);
if (failed) process.exit(1);
