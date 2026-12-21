import assert from 'node:assert/strict';

/**
 * Review23 ROUND29 — Grain/Zoom/Sync/OTA/Storage.
 * Dirty-shape parity, next layer after R28's timestamp shapes:
 * 1) parseTimestampMs / HLC legacy fallback never folded Arabic-Indic
 *    / Persian / fullwidth digits (homeworkDeadline has since R26) and
 *    rejected Firestore {seconds:'…'} string shapes, so a synced stamp
 *    in those shapes read as 1970 and lost every merge.
 * 2) Grain learning confirmedAt/correctedAt still raw Date.parse:
 *    a numeric-string re-confirmation newer than the correction read
 *    as 0, so the corrected-away slot stayed penalised forever (and
 *    a numeric-string correction was ignored entirely).
 * 3) tombstoneMatchesEntityKind: 'school_note' / ' Student ' /
 *    'homework-assignment' spellings were "unknown kind" → matched
 *    EVERY entity kind, so a note tombstone swept a same-id lesson.
 * 4) isAndroidOriginRecord: ' Android ' lost the tie-break, padded
 *    ' web ' fell through to the device label and could flip true.
 * 5) safeRevision/safeCounter: numeric-string / Arabic-digit
 *    revision+version (same backup round-trip as timestamps) read 0,
 *    making records unsendable / resetting version to 1.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round29GrainSync20261221.test.ts
 */
const mem = new Map<string, string>();
const lsStub = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => { mem.set(k, String(v)); },
  removeItem: (k: string) => { mem.delete(k); },
  clear: () => mem.clear(),
  key: (i: number) => Array.from(mem.keys())[i] ?? null,
  get length() { return mem.size; },
};
(globalThis as any).localStorage = lsStub;
(globalThis as any).window = { localStorage: lsStub, addEventListener: () => {}, removeEventListener: () => {} };

const eq = (a: any, b: any, m: string) => assert.equal(a, b, m);
const ar = (s: string) => s.replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
const fa = (s: string) => s.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
const fw = (s: string) => s.replace(/\d/g, (d) => '０１２３４５６７８９'[Number(d)]);

const { parseTimestampMs, tombstoneMatchesEntityKind, isAndroidOriginRecord, mergeEntities } =
  await import('../services/sync/mergeEngine');
const { HybridLogicalClock } = await import('../services/sync/hlcClock');
const { safeRevision } = await import('../services/sync/deltaBuilder');
const { evaluateGroupLearningBoostForCandidate } = await import('../services/grainService');
const { getHomeworkCloseAtMs } = await import('../shared/homeworkDeadline');

// --- 1) timestamp digit folding + Firestore string seconds ---
const ms = Date.now() - 60_000;
const sec = Math.floor(ms / 1000);
for (const [label, val, want] of [
  ['arabic numeric-string ms', ar(String(ms)), ms],
  ['persian numeric-string ms', fa(String(ms)), ms],
  ['fullwidth numeric-string ms', fw(String(ms)), ms],
  ['arabic seconds string', ar(String(sec)), sec * 1000],
  ['arabic ISO', ar(new Date(ms).toISOString()), ms],
  ['firestore string seconds', { seconds: String(sec), nanoseconds: '500000000' }, sec * 1000 + 500],
  ['firestore arabic string seconds', { _seconds: ar(String(sec)), _nanoseconds: 0 }, sec * 1000],
] as const) {
  eq(parseTimestampMs(val as any), want, `parseTimestampMs: ${label}`);
}
// far-future Arabic stamp still not ordering evidence
eq(parseTimestampMs(ar(String(Date.now() + 86400_000 * 365))), 0, 'parseTimestampMs: far-future arabic rejected');
// HLC legacy side same shapes beats older hlc stamp
const olderHlc = { hlc: { pt: ms - 3_600_000, c: 5, nodeId: 'dev-a' } } as any;
eq(HybridLogicalClock.compare({ updatedAt: ar(String(ms)) } as any, olderHlc), 1, 'hlc: arabic legacy newer wins');
eq(HybridLogicalClock.compare({ updatedAt: { seconds: String(sec) } } as any, olderHlc), 1, 'hlc: firestore string-seconds legacy newer wins');
// homework deadline Firestore string seconds closes too
eq(getHomeworkCloseAtMs({ deadline: { seconds: String(sec) } as any }), sec * 1000, 'homework deadline: firestore string seconds');

// --- 2) Grain learning stamp shapes ---
const boostArgs = {
  groupId: 'g1', recordingDayOfWeek: 2, recordingMinutesOfDay: 18 * 60,
  recordingDurationMinutes: 60, lessonWeekday: 2, lessonMinutesOfDay: 18 * 60,
  normalizedTitle: '', normalizedParticipants: [],
  activeGroups: [{ id: 'g1', name: 'G1' }] as any,
};
const learnRec = (confirmedAt: any, correctedAt: any): any => ({
  id: 'b', groupId: 'g1', teacherConfirmed: true, lessonWeekday: 2, recordingDayOfWeek: 2,
  lessonScheduledStartTime: '18:00', recordingStartTime: '18:00',
  confirmedAt, updatedAt: confirmedAt,
  correctionHistory: [{ correctedAt, previousSuggestedGroupId: 'g1', chosenGroupId: 'g2' }],
});
const corrMs = ms - 3_600_000;
// re-confirmation AFTER correction, numeric-string stamp → not corrected away
eq(evaluateGroupLearningBoostForCandidate({ ...boostArgs, learningRecords: [learnRec(String(ms), new Date(corrMs).toISOString())] }).wasCorrectedAway,
  false, 'grain learning: numeric-string re-confirmation revives slot');
eq(evaluateGroupLearningBoostForCandidate({ ...boostArgs, learningRecords: [learnRec(ar(String(ms)), new Date(corrMs).toISOString())] }).wasCorrectedAway,
  false, 'grain learning: arabic re-confirmation revives slot');
// correction AFTER confirmation, numeric-string correctedAt → corrected away
eq(evaluateGroupLearningBoostForCandidate({ ...boostArgs, learningRecords: [learnRec(new Date(corrMs).toISOString(), String(ms))] }).wasCorrectedAway,
  true, 'grain learning: numeric-string correction counts');
// far-future confirmation stamp is not evidence (correction stands)
eq(evaluateGroupLearningBoostForCandidate({ ...boostArgs, learningRecords: [learnRec(String(Date.now() + 86400_000 * 365), new Date(corrMs).toISOString())] }).wasCorrectedAway,
  true, 'grain learning: far-future confirmation ignored');

// --- 3) tombstone kind spellings ---
for (const [type, kind, want] of [
  ['school_note', 'schoolNotes', true],
  ['school_note', 'lessons', false],
  [' Student ', 'students', true],
  [' Student ', 'groups', false],
  ['homework-assignment', 'homeworkAssignments', true],
  ['homework-assignment', 'homeworkSubmissions', false],
  ['lernstudio_set', 'lernstudioSets', true],
  ['lernstudio_set', 'lessons', false],
  ['hod complaint', 'hodComplaints', true],
  ['hod complaint', 'hodVisits', false],
  ['lesson', 'lessons', true],
  ['payment', 'financeTransactions', true],
  ['unknown_future_kind', 'lessons', true], // forward-compat: unknown still sweeps
] as const) {
  eq(tombstoneMatchesEntityKind(type, kind), want, `tombstone kind ${JSON.stringify(type)} vs ${kind}`);
}

// --- 4) origin platform variants ---
eq(isAndroidOriginRecord({ originPlatform: ' Android ' }), true, 'origin: padded Android');
eq(isAndroidOriginRecord({ originPlatform: 'ANDROID' }), true, 'origin: upper Android');
eq(isAndroidOriginRecord({ originPlatform: ' web ', updatedByDeviceId: 'android-phone' }), false, 'origin: padded web not flipped by label');
eq(isAndroidOriginRecord({ originPlatform: 'Web', updatedByDeviceId: 'android-phone' }), false, 'origin: cased web not flipped');
eq(isAndroidOriginRecord({ updatedByDeviceId: 'my-android' }), true, 'origin: label fallback kept');

// --- 5) revision/version counters ---
eq(safeRevision('7'), 7, 'safeRevision numeric string');
eq(safeRevision(ar('12')), 12, 'safeRevision arabic string');
eq(safeRevision(' 9 '), 9, 'safeRevision padded string');
eq(safeRevision(true), 0, 'safeRevision boolean still 0');
eq(safeRevision('99999999999999999999'), 0, 'safeRevision unsafe string 0');
eq(safeRevision('7.9'), 7, 'safeRevision fractional string floors');
// merge keeps string version instead of resetting to 1
const merged = mergeEntities(
  [{ id: 's1', name: 'Old', version: '41', updatedAt: ms - 1000 } as any],
  [{ id: 's1', name: 'New', version: '42', updatedAt: ms } as any],
  'students',
);
eq((merged.merged[0] as any).name, 'New', 'merge: newer string-version record wins');
assert.ok(Number((merged.merged[0] as any).version) >= 42, `merge: version not reset, got ${(merged.merged[0] as any).version}`);

// --- 6) Zoom series expiry shapes ---
const { findExpiringZoomSeries } = await import('../services/zoomService');
const sess = (extra: any): any => ({
  id: 'ws1', groupId: 'g1', dayOfWeek: 6, startTime: '12:00', durationMinutes: 60,
  type: 'online', zoomMeetingId: '123456789', ...extra,
});
const expIso = new Date(ms + 86400_000).toISOString();
eq(findExpiringZoomSeries([sess({ zoomSeriesExpiresAt: ar(expIso) })], ms).length, 1, 'zoom expiry: arabic ISO warns');
eq(findExpiringZoomSeries([sess({ zoomSeriesExpiresAt: expIso, deleted: 'false' })], ms).length, 1, 'zoom expiry: deleted false-string still warns');
eq(findExpiringZoomSeries([sess({ zoomSeriesExpiresAt: expIso, deletedAt: expIso })], ms).length, 0, 'zoom expiry: deletedAt tombstone silent');
eq(findExpiringZoomSeries([sess({ zoomSeriesExpiresAt: expIso, status: 'deleted' })], ms).length, 0, 'zoom expiry: status deleted silent');

console.log('review23Round29GrainSync: all checks passed');
