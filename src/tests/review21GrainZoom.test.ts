import assert from 'node:assert/strict';
import {
  evaluateRecordingMatchAgainstLessons,
  detectGrainTwoPartRecordingPairs
} from '../services/grainService';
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
assert.equal(dmBudgetFits({ usedCount: 0, usedSeconds: 0, durationSeconds: Number.NaN }), true);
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

console.log(`review21GrainZoom PASS (${passed} groups)`);
