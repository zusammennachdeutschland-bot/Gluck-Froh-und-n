import assert from 'node:assert/strict';
import {
  evaluateRecordingMatchAgainstLessons,
  detectGrainTwoPartRecordingPairs,
  sanitizeGrainGroupLearningRecord,
  evaluateGroupLearningBoostForCandidate
} from '../services/grainService';
import { parseStandardizedZoomTopic } from '../services/zoomSessionStandardizer';
import {
  findTrustedGrainRecordingForLesson,
  findAllPairedGrainRecordings,
  resolveGrainPartLinkUrls
} from '../components/GrainTitlePicker';
import {
  parseLectureHomeworkOptions,
  combineLectureTitleSelection,
  combineLectureHomeworkSelection
} from '../services/grainSummaryComposer';
import { isCalendarSeriesUnchanged } from '../services/calendarSyncService';
import {
  evaluateRemoteZoomMeetingMatch,
  computeZoomSeriesExpiresAt,
  findExpiringZoomSeries
} from '../services/zoomService';
// @ts-ignore plain .mjs mirror helpers
import {
  sanitizeLogText,
  rolloverDailyBudget,
  normalizeRecording,
  isFreshUploadingMarker,
  nextProcessingFailureState,
  isTerminalProcessingFailure,
  partitionStandardizedMirrorQueue
  // @ts-ignore
} from '../../scripts/grainMirrorCommon.mjs';
// @ts-ignore plain .mjs mirror helpers
import { dmBudgetRemaining, dmBudgetFits } from '../../scripts/dailymotionMirror.mjs';

let passed = 0;
const ok = (name: string) => { passed++; console.log(`ok - ${name}`); };

// --- Grain matcher: identifier-backed strong (>=75) auto-matches ---
const group: any = { id: 'g1', name: 'Group A' };
const lesson: any = {
  id: 'l1', groupId: 'g1', groupName: 'Group A', title: 'Group A',
  date: '2026-12-07', time: '17:00', durationMinutes: 60, type: 'online'
};
const rec78: any = {
  id: 'r1', title: 'Monday - 17:00 - Group A',
  startDatetime: '2026-12-07T15:20:00Z', // 17:20 Africa/Cairo
  durationSeconds: 0, recordingUrl: 'https://grain.com/share/recording/r1',
  sourcePlatform: 'zoom'
};
const matched = evaluateRecordingMatchAgainstLessons(rec78, [lesson], [group], [], [], undefined, [], []);
assert.equal(matched.confidenceScore, 78, `score ${matched.confidenceScore}`);
assert.equal(matched.matchStatus, 'automatically_matched', 'strong 78 auto-matches, no confirmation');
assert.ok(!matched.workflowStatuses.includes('needs_teacher_confirmation' as never));
ok('grain strong >=75 identifier-backed auto-match');

// Date/time/duration/participants alone never match (no programmatic ID).
const bare: any = {
  ...rec78, id: 'r2', title: 'Ahmed lesson', durationSeconds: 3600,
  startDatetime: '2026-12-07T15:00:00Z', participantNames: ['Ahmed']
};
const student: any = { id: 'st1', name: 'Ahmed', groupId: 'g1' };
const bareRes = evaluateRecordingMatchAgainstLessons(bare, [lesson], [group], [student], [], undefined, [], []);
assert.equal(bareRes.matchStatus, 'unmatched');
assert.equal(bareRes.suggestedLessonId, undefined);
ok('grain no identifier = no match');

// Cancelled lesson never matches.
const cancelledRes = evaluateRecordingMatchAgainstLessons(
  rec78, [{ ...lesson, status: 'cancelled' }], [group], [], [], undefined, [], []
);
assert.equal(cancelledRes.matchStatus, 'unmatched');
assert.equal(cancelledRes.suggestedLessonId, undefined);
assert.equal(cancelledRes.cancelledLessonId, 'l1');
ok('grain cancelled lesson never matches');

// Two-part pairing never promotes a cancelled-tied recording.
const p1: any = {
  id: 'p1', title: rec78.title, startDatetime: '2026-12-07T15:00:00Z',
  recordingUrl: 'https://grain.com/p1', suggestedLessonId: 'l1',
  matchStatus: 'automatically_matched', candidates: [{ lessonId: 'l1', confidenceScore: 90 }],
  workflowStatuses: [], matchReasons: []
};
const p2cancelled: any = {
  ...p1, id: 'p2', startDatetime: '2026-12-07T15:40:00Z',
  recordingUrl: 'https://grain.com/p2', cancelledLessonId: 'lX',
  matchStatus: 'suggested_match'
};
const paired = detectGrainTwoPartRecordingPairs({
  recordings: [p1, p2cancelled], lessons: [lesson], groups: [group], students: []
});
const p2out = paired.find((r: any) => r.id === 'p2') as any;
assert.notEqual(p2out.matchStatus, 'automatically_matched');
assert.notEqual(p2out.detectedPartSlot, 'part2');
ok('two-part pairing excludes cancelled-tied');

// --- Title picker trust / pairing / part links ---
const pickerLesson: any = { id: 'l1', groupId: 'g1', date: '2026-12-07', time: '17:00' };
assert.equal(
  findTrustedGrainRecordingForLesson(
    [{ id: 'x', suggestedLessonId: 'l1', cancelledLessonId: 'l9', matchStatus: 'strong_match' } as any],
    pickerLesson
  ),
  undefined,
  'cancelled-tied strong suggestion is not trusted'
);
const primary: any = {
  id: 'p1', confirmedLessonId: 'l1', matchStatus: 'already_linked',
  detectedPartSlot: 'part1', startDatetime: '2026-12-07T15:00:00Z', pairedRecordingId: 'stale'
};
const stalePair: any = {
  id: 'stale', matchStatus: 'unmatched', detectedPartSlot: 'part2',
  startDatetime: '2026-12-01T15:40:00Z'
};
assert.deepEqual(findAllPairedGrainRecordings([primary, stalePair], primary, pickerLesson), []);
const urls = resolveGrainPartLinkUrls({
  matched: { recordingUrl: 'https://grain.com/part2', detectedPartSlot: 'part2' },
  paired: { recordingUrl: 'https://grain.com/unknown', detectedPartSlot: undefined }
});
assert.equal(urls.part1Url, 'https://grain.com/unknown');
assert.equal(urls.part2Url, 'https://grain.com/part2', 'same URL never fills both slots');
ok('title picker trust/pairing/part-links');

// --- Summary composer homework options ---
assert.deepEqual(
  parseLectureHomeworkOptions([
    'حل تمارين صفحة 12',
    'Do exercises on page 12', // not Arabic
    'لم يتم ذكر واجب في المحاضرة', // no-homework statement
    'مفيش أي واجب النهارده',
  ]),
  ['حل تمارين صفحة 12']
);
assert.equal(combineLectureTitleSelection(['Die Schule', 'Die Schule'], ['Die Schule']), 'Die Schule');
assert.equal(combineLectureHomeworkSelection(['حل صفحة 1', 'حل صفحة 1'], ['حل صفحة 1']), 'حل صفحة 1');
ok('homework options validation + combine dedupe');

// --- Calendar series unchanged: exact BYDAY, single RRULE ---
const calArgs: any = {
  weekday: 1, startTime: '17:00', interval: 1, byDay: 'MO',
  timezone: 'Africa/Cairo', desiredStartIsoLocal: '2026-12-14T17:00:00'
};
const existing = (recurrence: string[]) => ({
  start: { dateTime: '2026-12-07T17:00:00+02:00', timeZone: 'Africa/Cairo' },
  recurrence
});
assert.equal(isCalendarSeriesUnchanged({ ...calArgs, existing: existing(['RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=MO']) }), true);
assert.equal(isCalendarSeriesUnchanged({ ...calArgs, existing: existing(['RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,TU']) }), false, 'extra BYDAY day is a change');
assert.equal(
  isCalendarSeriesUnchanged({
    ...calArgs,
    existing: existing(['RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=MO', 'RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=TU'])
  }),
  false,
  'second RRULE is a change'
);
ok('calendar unchanged exact recurrence');

// --- Zoom: same ID survives renamed topic; daily recurrence mismatch ---
const session: any = {
  id: 's1', groupId: 'g1', weekday: 1, weekdayName: 'Monday', startTime: '17:00',
  durationMinutes: 60, recurrence: 'weekly', standardizedTitle: 'Monday - 17:00 - Group A',
  timezone: 'Africa/Cairo', zoomMeetingId: '12345678901', meetingSource: 'zoom_api'
};
const remote: any = {
  zoomMeetingId: '12345678901', topic: 'Renamed by teacher',
  joinUrl: 'https://zoom.us/j/12345678901', type: 8, duration: 60,
  timezone: 'Africa/Cairo', startTime: '2026-12-07T17:00:00',
  recurrence: { type: 2, repeatInterval: 1, weeklyDays: '2' }
};
assert.equal(evaluateRemoteZoomMeetingMatch(session, remote).matchConfidence, 'verified_strong');
assert.notEqual(
  evaluateRemoteZoomMeetingMatch(session, { ...remote, recurrence: { type: 1, repeatInterval: 1, weeklyDays: '2' } }).matchConfidence,
  'verified_strong',
  'daily recurrence is not the weekly series'
);
assert.ok(computeZoomSeriesExpiresAt('2026-12-07T17:00:00', 1, Number.NaN));
assert.ok(computeZoomSeriesExpiresAt('2026-12-07T17:00:00', 1, 9999)!.startsWith('2027-'));
assert.deepEqual(findExpiringZoomSeries([{ ...session, zoomSeriesExpiresAt: '2026-12-20T00:00:00Z' }], Date.parse('2026-12-07T00:00:00Z'), Number.NaN).length, 1);
ok('zoom id/topic, recurrence type, expiry guards');

// --- Mirrors: standardized gate + sanitized budget/attempt math ---
const { eligible, ignored } = partitionStandardizedMirrorQueue([
  { id: 'a', title: 'Monday - 17:00 - Group A' },
  { id: 'b', title: 'Klasse10' }
]);
assert.deepEqual(eligible.map((r: any) => r.id), ['a']);
assert.deepEqual(ignored.map((r: any) => r.id), ['b'], 'nonstandard terminally ignored, queue continues');
assert.equal(rolloverDailyBudget({ budgetDay: '2026-12-06', used: 9, today: '2026-12-07', storedDay: '2026-12-07', storedUsed: Number.NaN }).used, 0);
assert.equal(normalizeRecording({ id: 'x', duration_ms: Number.NaN }).durationSeconds, 0);
assert.equal(normalizeRecording({ id: 'x', duration_seconds: -5 }).durationSeconds, 0);
const now = Date.parse('2026-12-07T12:00:00Z');
assert.equal(isFreshUploadingMarker({ status: 'uploading', uploadStartedAt: '2026-12-07T12:05:00Z' }, now), true, 'future marker still fresh');
const fail = nextProcessingFailureState({ processingAttempts: Number.NaN });
assert.equal(fail.processingAttempts, 1);
assert.equal(isTerminalProcessingFailure({ status: 'failed', processingAttempts: 3 }), true);
assert.ok(!sanitizeLogText('see https://www.youtube.com/shorts/AbC12345678').includes('AbC12345678'));
assert.ok(!sanitizeLogText('see https://dai.ly/k123abc').includes('k123abc'));
assert.deepEqual(dmBudgetRemaining({ usedCount: -5, usedSeconds: Number.NaN }), { remainingCount: 15, remainingSeconds: 0 });
// Integrator: round18 — unknown duration cannot be proven to fit.
assert.equal(dmBudgetFits({ usedCount: 0, usedSeconds: 0, durationSeconds: Number.NaN }), false);
ok('mirror gate + budget/attempt/sanitize guards');

// --- CrossC neighbours ---
// Mirror: same-day NaN budget, duration fallback, far-future marker, log ids.
assert.equal(rolloverDailyBudget({ budgetDay: '2026-12-07', used: Number.NaN, today: '2026-12-07' }).used, 0);
assert.equal(rolloverDailyBudget({ budgetDay: '2026-12-07', used: -3, today: '2026-12-07' }).used, 0);
assert.equal(normalizeRecording({ id: 'x', duration_ms: Number.NaN, duration_seconds: 2700 }).durationSeconds, 2700);
assert.equal(normalizeRecording({ id: 'x', duration_ms: -5, duration: 60 }).durationSeconds, 60);
assert.equal(isFreshUploadingMarker({ status: 'uploading', uploadStartedAt: '2027-12-07T12:00:00Z' }, now), false, 'far-future marker not fresh forever');
assert.ok(!sanitizeLogText('see https://www.youtube-nocookie.com/embed/AbC12345678').includes('AbC12345678'));
assert.ok(!sanitizeLogText('see https://www.youtube.com/v/AbC12345678').includes('AbC12345678'));
assert.ok(!sanitizeLogText('see https://www.dailymotion.com/embed/video/k123abc').includes('k123abc'));
ok('crossC mirror neighbours');

// Calendar: BYHOUR / RDATE series are not unchanged.
assert.equal(isCalendarSeriesUnchanged({ ...calArgs, existing: existing(['RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=MO;BYHOUR=9']) }), false);
assert.equal(isCalendarSeriesUnchanged({ ...calArgs, existing: existing(['RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=MO', 'RDATE;TZID=Africa/Cairo:20261221T170000']) }), false);
ok('crossC calendar BYHOUR/RDATE');

// Picker: pair-link-only with unparseable start does not pull in; same URL not both parts.
const noStartPair: any = { id: 'stale', matchStatus: 'unmatched', detectedPartSlot: 'part2' };
assert.deepEqual(findAllPairedGrainRecordings([primary, noStartPair], primary, pickerLesson), []);
assert.equal(
  resolveGrainPartLinkUrls({
    matched: { recordingUrl: 'https://grain.com/a', detectedPartSlot: 'part1' },
    paired: null,
    grainMetaPart2Url: 'https://grain.com/a'
  }).part2Url,
  undefined
);
ok('crossC picker pair/part-url neighbours');

// Composer: Arabic digits alone are not homework; case-variant dup titles collapse.
assert.deepEqual(parseLectureHomeworkOptions(['١٢٣', 'حل صفحة ١٢']), ['حل صفحة ١٢']);
assert.equal(combineLectureTitleSelection(['Die Schule', 'die Schule'], ['Die Schule', 'die Schule']), 'Die Schule');
ok('crossC composer neighbours');

// Pairing: recording without candidates array does not crash.
const noCand: any = { ...p1, id: 'nc', candidates: undefined, suggestedLessonId: 'l1', confirmedLessonId: undefined };
assert.ok(Array.isArray(detectGrainTwoPartRecordingPairs({ recordings: [p1, noCand], lessons: [lesson], groups: [group], students: [] })));
ok('crossC pairing missing candidates');


// --- Review22: German-weekday standardized titles (mirrors already accept) ---
assert.deepEqual(parseStandardizedZoomTopic('Montag - 17:00 - Group A'), {
  weekdayIndex: 1, weekdayName: 'Monday', startTime: '17:00', groupName: 'Group A'
});
assert.equal(parseStandardizedZoomTopic('Sonntag - 09:30 - Group A')?.weekdayIndex, 0);
assert.equal(parseStandardizedZoomTopic('Freitag - 25:00 - Group A'), null, 'invalid hour still rejected');
assert.equal(parseStandardizedZoomTopic('Montag - Group A'), null, 'missing time still nonstandard');
const germanRes = evaluateRecordingMatchAgainstLessons(
  { ...rec78, id: 'r-de', title: 'Montag - 17:00 - Group A', startDatetime: '2026-12-07T15:00:00Z', durationSeconds: 2400 },
  [lesson], [group], [], [], undefined, [], []
);
assert.equal(germanRes.matchStatus, 'automatically_matched', 'German-weekday title matches like English');
ok('german weekday standardized title normalized + matched');

// --- Review22: rescheduled lesson, topic keeps old slot, no Zoom ID ---
const oldSession: any = {
  id: 's-old', groupId: 'g1', weekday: 1, weekdayName: 'Monday', startTime: '17:00',
  durationMinutes: 60, recurrence: 'weekly', standardizedTitle: 'Monday - 17:00 - Group A',
  timezone: 'Africa/Cairo', calendarEventUid: 'uid-old', meetingSource: 'zoom_api'
};
const rescheduledLesson: any = {
  ...lesson, id: 'l-resched', date: '2026-12-09', time: '19:00' // Wednesday
};
const reschedRec: any = {
  id: 'r-resched', title: 'Monday - 17:00 - Group A',
  startDatetime: '2026-12-09T17:00:00Z', // Wed 19:00 Africa/Cairo
  durationSeconds: 2400, recordingUrl: 'https://grain.com/share/recording/r-resched',
  sourcePlatform: 'zoom', calendarEventUid: 'uid-old'
};
const reschedRes = evaluateRecordingMatchAgainstLessons(
  reschedRec, [rescheduledLesson], [group], [], [], undefined, [oldSession], []
);
assert.equal(reschedRes.matchStatus, 'automatically_matched', `rescheduled via UID+topic, got ${reschedRes.matchStatus} ${reschedRes.confidenceScore}`);
assert.equal(reschedRes.suggestedLessonId, 'l-resched');
assert.equal(reschedRes.matchedSessionId, 's-old');
// Topic via Zoom history alone (no UID exposed either).
const historyRes = evaluateRecordingMatchAgainstLessons(
  { ...reschedRec, id: 'r-hist', calendarEventUid: undefined },
  [rescheduledLesson], [group], [], [], undefined, [oldSession],
  [{ id: 'h1', sessionId: 's-old', groupId: 'g1', previousTopic: 'Monday - 17:00 - Group A' } as any]
);
assert.equal(historyRes.matchStatus, 'automatically_matched', 'rescheduled via Zoom-history topic');
assert.equal(historyRes.suggestedLessonId, 'l-resched');
// Cancelled guard: a cancelled lesson strictly closer to the recording
// owns the identifier evidence — it is not lent to the active lesson.
const cancelledCloser: any = { ...lesson, id: 'l-cancelled', date: '2026-12-09', time: '19:00', status: 'cancelled' };
const activeLater: any = { ...rescheduledLesson, id: 'l-later', time: '19:20' };
const guardedRes = evaluateRecordingMatchAgainstLessons(
  reschedRec, [activeLater, cancelledCloser], [group], [], [], undefined, [oldSession], []
);
assert.notEqual(guardedRes.matchStatus, 'automatically_matched', 'cancelled guard blocks topic/UID evidence');
assert.equal(guardedRes.suggestedLessonId, undefined);
// Same identifiers, wrong group: never evidence.
const wrongGroupRes = evaluateRecordingMatchAgainstLessons(
  reschedRec, [{ ...rescheduledLesson, groupId: 'g2', groupName: 'Group B', title: 'Group B' }],
  [group, { id: 'g2', name: 'Group B' } as any], [], [], undefined, [oldSession], []
);
assert.notEqual(wrongGroupRes.matchStatus, 'automatically_matched');
ok('rescheduled lesson matched by UID/history topic, cancelled + wrong-group guards');

// --- Review22: unknown duration = 0 points, no window widening ---
const noDurLesson: any = { ...lesson, durationMinutes: 0, duration: undefined };
const durRec: any = {
  id: 'r-dur', title: 'Monday - 17:00 - Group A',
  startDatetime: '2026-12-07T15:00:00Z', durationSeconds: 3600,
  recordingUrl: 'https://grain.com/share/recording/r-dur', sourcePlatform: 'zoom'
};
const noDurRes = evaluateRecordingMatchAgainstLessons(durRec, [noDurLesson], [group], [], [], undefined, [], []);
assert.equal(noDurRes.confidenceScore, 90, `64 time + 26 topic, no fake-60 duration points (got ${noDurRes.confidenceScore})`);
assert.equal(noDurRes.candidates[0].evidence.durationMinutesLesson, 0);
assert.equal(noDurRes.candidates[0].evidence.durationDiffMinutes, -1);
// Stored group duration counts (actually stored, not invented).
const storedDurRes = evaluateRecordingMatchAgainstLessons(
  durRec, [noDurLesson], [{ ...group, lessonDurationMinutes: 60 }], [], [], undefined, [], []
);
assert.equal(storedDurRes.candidates[0].evidence.durationMinutesLesson, 60);
assert.equal(storedDurRes.candidates[0].evidence.durationDiffMinutes, 0);
// Window: 78m after start is outside the un-widened 75m window when
// duration is unknown, inside it only with a stored 60m duration.
const lateRec: any = { ...durRec, id: 'r-late', startDatetime: '2026-12-07T16:18:00Z' }; // 18:18 Cairo
assert.equal(
  evaluateRecordingMatchAgainstLessons(lateRec, [noDurLesson], [group], [], [], undefined, [], []).matchStatus,
  'unmatched', 'unknown duration does not widen the window'
);
assert.notEqual(
  evaluateRecordingMatchAgainstLessons(lateRec, [noDurLesson], [{ ...group, lessonDurationMinutes: 60 }], [], [], undefined, [], []).matchStatus,
  'unmatched', 'stored duration widens as before'
);
// Learned duration: unknown stays 0 and earns no boost.
const sanitized = sanitizeGrainGroupLearningRecord({
  id: 'glr1', grainRecordingId: 'r1', lessonId: 'l1', groupId: 'g1'
} as any);
assert.equal(sanitized?.recordingDuration, 0, 'sanitize never invents 60');
const learnBase: any = {
  id: 'glr2', grainRecordingId: 'r0', lessonId: 'l0', groupId: 'g1', studentIds: [],
  recordingDate: '2026-11-30', recordingDayOfWeek: 1, lessonWeekday: 1,
  recordingStartTime: '17:00', lessonScheduledStartTime: '17:00',
  normalizedTitle: 'monday 17 00 group a', participantSignatures: [],
  matchingEvidence: [], teacherConfirmed: true, confirmedAt: '2026-11-30T15:00:00Z',
  ruleEnabled: true
};
const boostArgs = {
  groupId: 'g1', recordingDayOfWeek: 1, recordingMinutesOfDay: 17 * 60,
  recordingDurationMinutes: 60, lessonWeekday: 1, lessonMinutesOfDay: 17 * 60,
  normalizedTitle: 'monday 17 00 group a', normalizedParticipants: [],
  activeGroups: [group]
};
assert.equal(
  evaluateGroupLearningBoostForCandidate({ ...boostArgs, learningRecords: [{ ...learnBase, recordingDuration: 0 }] }).boostPoints,
  24, 'unknown learned duration: slot 18 + title 6, no duration +2'
);
assert.equal(
  evaluateGroupLearningBoostForCandidate({ ...boostArgs, learningRecords: [{ ...learnBase, recordingDuration: 60 }] }).boostPoints,
  26, 'stored learned duration earns the +2'
);
ok('unknown duration zero points / no widening; stored duration counts');

// --- Review22 P1: part-2 pairing promotes only auto-assignable later ---
const cand = (score: number, canAutoAssign: boolean, ev: any = {}) => ({
  lessonId: 'l1', confidenceScore: score, canAutoAssign, matchTier: 'standardized_topic',
  evidence: { zoomLinkStatus: 'not_exposed_by_grain', reasons: [], ...ev }
});
const mkRec = (id: string, start: string, candidate: any, status = 'suggested_match'): any => ({
  id, title: 'Monday - 17:00 - Group A', startDatetime: start,
  recordingUrl: `https://grain.com/${id}`, suggestedLessonId: 'l1',
  matchStatus: status, candidates: [candidate], workflowStatuses: [], matchReasons: []
});
const part1Strong = mkRec('pp1', '2026-12-07T15:00:00Z', cand(95, true), 'automatically_matched');
const pairWith = (later: any) =>
  detectGrainTwoPartRecordingPairs({
    recordings: [part1Strong, later], lessons: [lesson], groups: [group], students: []
  }).find((r: any) => r.id === later.id) as any;

const weakLater = pairWith(mkRec('pp2-weak', '2026-12-07T15:40:00Z', cand(60, false)));
assert.equal(weakLater.detectedPartSlot, 'part2');
assert.equal(weakLater.matchStatus, 'needs_confirmation', 'weak later candidate not promoted by timing');
assert.ok(weakLater.workflowStatuses.includes('needs_teacher_confirmation'));

const strongLater = pairWith(mkRec('pp2-strong', '2026-12-07T15:40:00Z', cand(90, true), 'strong_match'));
assert.equal(strongLater.matchStatus, 'automatically_matched', 'auto-assignable later promoted');

const strongAfterWeakEarlier = detectGrainTwoPartRecordingPairs({
  recordings: [
    mkRec('pp1-weak', '2026-12-07T15:00:00Z', cand(60, false)),
    mkRec('pp2-strong2', '2026-12-07T15:40:00Z', cand(90, true), 'strong_match')
  ],
  lessons: [lesson], groups: [group], students: []
}).find((r: any) => r.id === 'pp2-strong2') as any;
assert.equal(strongAfterWeakEarlier.matchStatus, 'automatically_matched',
  'promotion rests on the later candidate itself, not the earlier recording');

const conflictLater = pairWith(mkRec('pp2-conflict', '2026-12-07T15:40:00Z',
  cand(90, true, { zoomLinkStatus: 'mismatch', reasons: ['Conflicting identifiers detected'] }), 'strong_match'));
assert.equal(conflictLater.matchStatus, 'needs_confirmation', 'conflicting later not promoted');

const schedLater = pairWith(mkRec('pp2-sched', '2026-12-07T15:40:00Z',
  cand(90, true, { scheduleChangedRequiresConfirmation: true }), 'strong_match'));
assert.equal(schedLater.matchStatus, 'needs_confirmation', 'schedule-change later not promoted');

const correctedLater = pairWith(mkRec('pp2-corrected', '2026-12-07T15:40:00Z',
  cand(90, true, { reasons: ['Smart Group Learning: teacher previously corrected and reassigned this time slot to another group'] }), 'strong_match'));
assert.equal(correctedLater.matchStatus, 'needs_confirmation', 'corrected-away later not promoted');

const noTierLater = pairWith(mkRec('pp2-notier', '2026-12-07T15:40:00Z',
  { ...cand(90, true), matchTier: 'date_and_session' }, 'strong_match'));
assert.equal(noTierLater.matchStatus, 'needs_confirmation', 'non-identifier later not promoted');

// Existing confirmed Part 1 in grainMeta: same gate for a lone Part 2.
const lessonWithPart1: any = {
  ...lesson,
  grainMeta: { recordingId: 'pp1', startTimestamp: '2026-12-07T15:00:00Z' }
};
const loneWeak = detectGrainTwoPartRecordingPairs({
  recordings: [mkRec('pp2-lone-weak', '2026-12-07T15:40:00Z', cand(60, false))],
  lessons: [lessonWithPart1], groups: [group], students: []
}).find((r: any) => r.id === 'pp2-lone-weak') as any;
assert.equal(loneWeak.matchStatus, 'needs_confirmation', 'lone weak part2 not promoted by confirmed part1');
const loneStrong = detectGrainTwoPartRecordingPairs({
  recordings: [mkRec('pp2-lone-strong', '2026-12-07T15:40:00Z', cand(90, true), 'strong_match')],
  lessons: [lessonWithPart1], groups: [group], students: []
}).find((r: any) => r.id === 'pp2-lone-strong') as any;
assert.equal(loneStrong.matchStatus, 'automatically_matched', 'lone auto-assignable part2 promoted');
ok('part2 promotion gated on later candidate auto-assignability');

console.log(`review21GrainZoom PASS (${passed} groups)`);
