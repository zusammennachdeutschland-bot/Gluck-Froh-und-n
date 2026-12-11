import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  evaluateRecordingMatchAgainstLessons,
  findCancelledLessonForRecording,
  isPlaceholderGrainRecordingUrl,
  resolveExtractedRecordingEvidence
} from '../services/grainService';
import {
  buildGrainLibraryEntries,
  computeGrainLibraryStats
} from '../services/grainRecordingStatus';
import { isLessonTopicLeakedFromTeacherNotes } from '../utils/lessonUtils';
import { sanitizeStoredZoomMeetingLink } from '../components/LessonControlModal';
import type {
  GrainDiscoveredRecording,
  Group,
  GroupWeeklySession,
  Lesson,
  Student,
  ZoomMeetingHistory
} from '../types';

// P2 GROUP 4 — review round 3 (2026-12-02):
// - P2-4: recording evidence ignores recordingLink2; bare /app/recordings
//   is not a placeholder.
// - P2-5: legacy Grain URL in the Zoom field is lost when the recording
//   field is busy.
// - P2-19: cancelled-flag edge cases hide a real recording from review.
// - P2-11: teacherNotes leak detector too narrow (short / segment copies).
// - P2-12: absent-strip ordering (updateLesson before saveLessonReport).
// - P2-18: stale portal-link preview in the send screen.
// Run with:
//   npx tsx src/tests/p2Group4GrainLeaks.test.ts

console.log('--- Running P2 Group 4 Grain/Leaks Tests ---');

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  process.stdout.write(`✓ ${name}\n`);
}

function toLocalIso(year: number, month: number, day: number, hour: number, minute: number): string {
  return new Date(year, month - 1, day, hour, minute, 0, 0).toISOString();
}

// --- P2-4: placeholder detection -------------------------------------------

check('P2-4: bare /app/recordings listing page is a placeholder', () => {
  assert.equal(isPlaceholderGrainRecordingUrl('https://grain.com/app/recordings'), true);
  assert.equal(isPlaceholderGrainRecordingUrl('https://grain.com/app/recordings/'), true);
  assert.equal(isPlaceholderGrainRecordingUrl('https://grain.com/recordings'), true);
  assert.equal(isPlaceholderGrainRecordingUrl('https://grain.com/app/recordings/unlinked'), true);
  assert.equal(isPlaceholderGrainRecordingUrl('https://grain.com/app/recordings/manual'), true);
  assert.equal(isPlaceholderGrainRecordingUrl('https://grain.com/'), true);
});

check('P2-4: real recording URLs are NOT placeholders', () => {
  assert.equal(isPlaceholderGrainRecordingUrl('https://grain.com/share/recording/abc123'), false);
  assert.equal(isPlaceholderGrainRecordingUrl('https://grain.com/app/recordings/abc123'), false);
  assert.equal(isPlaceholderGrainRecordingUrl('https://zoom.us/j/81122334455'), false);
  assert.equal(isPlaceholderGrainRecordingUrl(''), false);
  assert.equal(isPlaceholderGrainRecordingUrl(undefined), false);
});

// --- P2-4: recording evidence reads all link fields ------------------------

const evidenceLesson = (patch: Partial<Lesson>): Lesson =>
  ({
    id: 'les_ev',
    groupId: 'grp_a',
    date: '2026-11-16',
    time: '16:00',
    type: 'online',
    status: 'scheduled',
    ...patch
  }) as Lesson;

check('P2-4: evidence reads recordingLink2 when recordingLink is empty', () => {
  const { realRecordingUrl, hasRealRecording } = resolveExtractedRecordingEvidence(
    evidenceLesson({ recordingLink: '', recordingLink2: 'https://grain.com/share/recording/xyz' }),
    []
  );
  assert.equal(hasRealRecording, true);
  assert.equal(realRecordingUrl, 'https://grain.com/share/recording/xyz');
});

check('P2-4: evidence reads grainMeta.recordingUrl as a fallback', () => {
  const { realRecordingUrl, hasRealRecording } = resolveExtractedRecordingEvidence(
    evidenceLesson({
      recordingLink: '',
      recordingLink2: '',
      grainMeta: { recordingUrl: 'https://grain.com/share/recording/meta1' } as any
    }),
    []
  );
  assert.equal(hasRealRecording, true);
  assert.equal(realRecordingUrl, 'https://grain.com/share/recording/meta1');
});

check('P2-4: recordingLink still wins, and a placeholder in link 1 falls through to link 2', () => {
  const first = resolveExtractedRecordingEvidence(
    evidenceLesson({
      recordingLink: 'https://grain.com/share/recording/first',
      recordingLink2: 'https://grain.com/share/recording/second'
    }),
    []
  );
  assert.equal(first.realRecordingUrl, 'https://grain.com/share/recording/first');
  const placeholderFirst = resolveExtractedRecordingEvidence(
    evidenceLesson({
      recordingLink: 'https://grain.com/app/recordings/unlinked',
      recordingLink2: 'https://grain.com/share/recording/second'
    }),
    []
  );
  assert.equal(placeholderFirst.hasRealRecording, true);
  assert.equal(placeholderFirst.realRecordingUrl, 'https://grain.com/share/recording/second');
});

check('P2-4: no link anywhere and no source id means no recording', () => {
  const { hasRealRecording, realRecordingUrl } = resolveExtractedRecordingEvidence(
    evidenceLesson({ recordingLink: '', recordingLink2: '' }),
    []
  );
  assert.equal(hasRealRecording, false);
  assert.equal(realRecordingUrl, '');
});

// --- P2-5: legacy Grain URL in the Zoom field -------------------------------

const GRAIN_URL = 'https://grain.com/share/recording/legacy1';
const OTHER_LINK = 'https://grain.com/share/recording/other1';

check('P2-5: non-Grain Zoom link passes through untouched', () => {
  assert.deepEqual(
    sanitizeStoredZoomMeetingLink('https://zoom.us/j/81122334455', '', ''),
    { zoomLink: 'https://zoom.us/j/81122334455', recordingLink: '', recordingLink2: '' }
  );
});

check('P2-5: Grain URL in Zoom field moves to the recording field when free', () => {
  assert.deepEqual(
    sanitizeStoredZoomMeetingLink(GRAIN_URL, '', ''),
    { zoomLink: '', recordingLink: GRAIN_URL, recordingLink2: '' }
  );
});

check('P2-5: Grain URL in Zoom field is rescued into recordingLink2 when recording is busy', () => {
  assert.deepEqual(
    sanitizeStoredZoomMeetingLink(GRAIN_URL, OTHER_LINK, ''),
    { zoomLink: '', recordingLink: OTHER_LINK, recordingLink2: GRAIN_URL }
  );
});

check('P2-5: Grain URL is returned as overflow when both recording fields are busy', () => {
  assert.deepEqual(
    sanitizeStoredZoomMeetingLink(GRAIN_URL, OTHER_LINK, 'https://grain.com/share/recording/second1'),
    {
      zoomLink: '',
      recordingLink: OTHER_LINK,
      recordingLink2: 'https://grain.com/share/recording/second1',
      overflowGrainUrl: GRAIN_URL
    }
  );
});

check('P2-5: placeholder in the Zoom field is dropped, never rescued', () => {
  assert.deepEqual(
    sanitizeStoredZoomMeetingLink('https://grain.com/app/recordings/manual', OTHER_LINK, ''),
    { zoomLink: '', recordingLink: OTHER_LINK, recordingLink2: '' }
  );
});

// --- P2-19: cancelled-flag time matching ------------------------------------

const groupA: Group = {
  id: 'grp_a',
  name: 'Julia Ali A1',
  grade: 'Grade 8',
  type: 'online',
  lessonDurationMinutes: 60,
  zoomLink: 'https://zoom.us/j/81122334455'
} as Group;

const sessions: GroupWeeklySession[] = [
  {
    id: 'sess_a_mon',
    groupId: groupA.id,
    groupNameSnapshot: groupA.name,
    weekday: 1,
    weekdayName: 'Monday',
    startTime: '16:00',
    durationMinutes: 60,
    timezone: 'Africa/Cairo',
    recurrence: 'weekly',
    sessionCode: 'JULIAA1-MON-1600',
    standardizedTitle: 'Monday - 16:00 - Julia Ali A1',
    zoomMeetingId: '81122334455',
    zoomJoinUrl: 'https://zoom.us/j/81122334455',
    meetingSource: 'zoom_api',
    syncState: 'synced',
    calendarEventUid: 'gluck-session-sess_a_mon@glueck.app',
    updatedAt: Date.now()
  } as GroupWeeklySession
];

const lessonAt = (id: string, time: string, status: 'scheduled' | 'cancelled'): Lesson =>
  ({
    id,
    groupId: groupA.id,
    groupName: groupA.name,
    grade: 'Grade 8',
    title: `Lesson ${time}`,
    date: '2026-11-16',
    time,
    durationMinutes: 60,
    type: 'online',
    status,
    paymentStatus: 'pending',
    amountDue: 300,
    amountPaid: 0,
    sessionNumber: 1,
    totalSessionsInPackage: 4
  }) as Lesson;

const cancelled1600 = lessonAt('les_cancelled_1600', '16:00', 'cancelled');
const active1800 = lessonAt('les_active_1800', '18:00', 'scheduled');
const students: Student[] = [];
const zoomHistory: ZoomMeetingHistory[] = [];

const recordingAt = (id: string, hour: number, minute: number) => ({
  startDatetime: toLocalIso(2026, 11, 16, hour, minute),
  title: 'Monday - 16:00 - Julia Ali A1',
  calendarEventTitle: undefined,
  zoomMeetingId: '81122334455',
  zoomMeetingUrl: 'https://zoom.us/j/81122334455',
  meetCode: undefined,
  calendarEventUid: undefined
});

check('P2-19: recording near the cancelled lesson start is still flagged', () => {
  const flagged = findCancelledLessonForRecording(
    recordingAt('r1', 16, 1),
    [cancelled1600, active1800],
    [groupA],
    sessions,
    zoomHistory
  );
  assert.equal(flagged?.id, 'les_cancelled_1600');
});

check('P2-19: recording at the edge of the time window is still flagged', () => {
  const flagged = findCancelledLessonForRecording(
    recordingAt('r2', 16, 29),
    [cancelled1600, active1800],
    [groupA],
    sessions,
    zoomHistory
  );
  assert.equal(flagged?.id, 'les_cancelled_1600');
});

check('P2-19: recording of the ACTIVE lesson 2h later is NOT flagged as cancelled', () => {
  const flagged = findCancelledLessonForRecording(
    recordingAt('r3', 18, 1),
    [cancelled1600, active1800],
    [groupA],
    sessions,
    zoomHistory
  );
  assert.equal(flagged, undefined);
});

// --- 2026-12-11 fix: a cancelled DUPLICATE at the SAME slot as the active
// lesson must never hide the active lesson's recording — not even on an
// exact standardized-topic match (the old code exempted topic matches
// from the active-closer guard, so all 12 new Dec 4-10 sessions vanished
// from the library). The active lesson wins the tie.
const active1600 = lessonAt('les_active_1600', '16:00', 'scheduled');

check('P2-19: same-slot duplicate — active lesson wins, Part 1 is NOT flagged', () => {
  const flagged = findCancelledLessonForRecording(
    recordingAt('r5', 16, 1),
    [cancelled1600, active1600],
    [groupA],
    sessions,
    zoomHistory
  );
  assert.equal(flagged, undefined);
});

check('P2-19: same-slot duplicate — active lesson wins, Part 2 (+41m) is NOT flagged', () => {
  const flagged = findCancelledLessonForRecording(
    recordingAt('r6', 16, 41),
    [cancelled1600, active1600],
    [groupA],
    sessions,
    zoomHistory
  );
  assert.equal(flagged, undefined);
});

check('P2-19: same-slot duplicate — without the active lesson the flag still fires', () => {
  const flagged = findCancelledLessonForRecording(
    recordingAt('r7', 16, 1),
    [cancelled1600],
    [groupA],
    sessions,
    zoomHistory
  );
  assert.equal(flagged?.id, 'les_cancelled_1600');
});

check('P2-19: recording just outside the time window is NOT flagged', () => {
  const flagged = findCancelledLessonForRecording(
    recordingAt('r4', 16, 31),
    [cancelled1600, active1800],
    [groupA],
    sessions,
    zoomHistory
  );
  assert.equal(flagged, undefined);
});

check('P2-19: end-to-end — active-lesson recording never carries the cancelled flag', () => {
  const result = evaluateRecordingMatchAgainstLessons(
    {
      id: 'rec_active_1800',
      title: 'Monday - 18:00 - Julia Ali A1',
      startDatetime: toLocalIso(2026, 11, 16, 18, 1),
      durationSeconds: 40 * 60,
      recordingUrl: 'https://grain.com/share/recording/active1800',
      sourcePlatform: 'zoom',
      zoomMeetingId: '81122334455',
      zoomMeetingUrl: 'https://zoom.us/j/81122334455'
    },
    [cancelled1600, active1800],
    [groupA],
    students,
    [],
    undefined,
    sessions,
    zoomHistory
  );
  assert.equal(result.cancelledLessonId, undefined);
});

// --- P2-19: stale suggestion re-enters review in the library --------------

const baseRecording = (patch: Partial<GrainDiscoveredRecording>): GrainDiscoveredRecording =>
  ({
    id: 'rec_x',
    title: 'Monday - 16:00 - Julia Ali A1',
    startDatetime: toLocalIso(2026, 11, 16, 16, 1),
    durationSeconds: 40 * 60,
    durationMinutes: 40,
    recordingUrl: 'https://grain.com/share/recording/x',
    sourcePlatform: 'zoom',
    zoomMeetingId: '81122334455',
    zoomMeetingUrl: 'https://zoom.us/j/81122334455',
    matchStatus: 'unmatched',
    confidenceScore: 0,
    matchReasons: ['No scheduled lesson matched.'],
    candidates: [],
    workflowStatuses: ['needs_teacher_confirmation'],
    ...patch
  }) as GrainDiscoveredRecording;

check('P2-19: library surfaces flagged + confirmed-cancelled in review, and re-checks stale-suggested', () => {
  const flagged = baseRecording({ id: 'rec_flagged', cancelledLessonId: 'les_cancelled_1600' });
  const staleLinked = baseRecording({
    id: 'rec_stale_link',
    matchStatus: 'already_linked',
    confirmedLessonId: 'les_cancelled_1600'
  });
  const staleSuggested = baseRecording({
    id: 'rec_stale_sugg',
    matchStatus: 'suggested_match',
    suggestedLessonId: 'les_cancelled_1600',
    confidenceScore: 80,
    confidenceLevel: 'high'
  });
  const entries = buildGrainLibraryEntries({
    recordings: [flagged, staleLinked, staleSuggested],
    lessons: [cancelled1600, active1800],
    groups: [groupA],
    weeklySessions: sessions,
    zoomHistory
  });
  // 2026-12-11 fix: cancelled-tied recordings no longer vanish — they
  // surface in the review queue (Prüfen) so the teacher can see/rescue
  // them. All three land there with the cancelled-lesson review reason.
  assert.equal(entries.length, 3, 'flagged + stale-linked + stale-suggested all surface in review');
  for (const entry of entries) {
    assert.equal(entry.lifecycleStatus, 'review_required', `${entry.primaryRecording.id} lands in the review queue`);
    assert.equal(entry.recognition.reviewReasonCode, 'cancelled_lesson', `${entry.primaryRecording.id} names the cancelled lesson as its review reason`);
    assert.equal(entry.primaryRecording.cancelledLessonId, undefined, `${entry.primaryRecording.id} carries no cancelled flag on the surfaced entry`);
  }
  const flaggedEntry = entries.find((e) => e.primaryRecording.id === 'rec_flagged')!;
  assert.equal(flaggedEntry.primaryRecording.matchStatus, 'unmatched');
  const staleSuggEntry = entries.find((e) => e.primaryRecording.id === 'rec_stale_sugg')!;
  assert.equal(staleSuggEntry.primaryRecording.matchStatus, 'unmatched');
  assert.equal(staleSuggEntry.primaryRecording.suggestedLessonId, undefined);
  assert.equal(computeGrainLibraryStats(entries).reviewRequired, 3);
});

// --- P2-11: leak detector widening -----------------------------------------

const leakedLesson = (topic: string, notes: string): any => ({
  topic,
  report: { teacherNotes: notes }
});

check('P2-11: short verbatim topic inside longer notes is a leak', () => {
  assert.equal(
    isLessonTopicLeakedFromTeacherNotes(
      leakedLesson('الطالب ضعيف', 'الطالب ضعيف في الحفظ ويحتاج مراجعة يومية')
    ),
    true
  );
});

check('P2-11: long verbatim segment of the notes inside the topic is a leak', () => {
  assert.equal(
    isLessonTopicLeakedFromTeacherNotes(
      leakedLesson(
        'الطالب كان متعبا جدا اليوم ولم يركز أبدا - مراجعة الأفعال',
        'ملاحظة خاصة. الطالب كان متعبا جدا اليوم ولم يركز أبدا.'
      )
    ),
    true
  );
});

check('P2-11: whole short notes inside the topic are a leak', () => {
  assert.equal(
    isLessonTopicLeakedFromTeacherNotes(
      leakedLesson('الطالب ضعيف جدا اليوم', 'ضعيف جدا')
    ),
    true
  );
});

check('P2-11: single common German word is NOT a leak', () => {
  assert.equal(
    isLessonTopicLeakedFromTeacherNotes(
      leakedLesson('Verben', 'راجعنا اليوم Verben مع الطالب وكان ضعيفا فيها')
    ),
    false
  );
  assert.equal(
    isLessonTopicLeakedFromTeacherNotes(
      leakedLesson('Artikel', 'Heute Artikel geübt, der Schüler war gut dabei')
    ),
    false
  );
});

check('P2-11: single common Arabic word is NOT a leak', () => {
  assert.equal(
    isLessonTopicLeakedFromTeacherNotes(
      leakedLesson('الأفعال', 'راجعنا اليوم الأفعال مع الطالب وكان ممتازا')
    ),
    false
  );
});

check('P2-11: single uncommon word inside the notes IS a leak', () => {
  assert.equal(
    isLessonTopicLeakedFromTeacherNotes(
      leakedLesson('Schmetterling', 'Heute Schmetterling und Biene gelernt, der Schüler war müde')
    ),
    true
  );
});

check('P2-11: genuine different topic is NOT a leak', () => {
  assert.equal(
    isLessonTopicLeakedFromTeacherNotes(
      leakedLesson('الأفعال المنفصلة', 'ملاحظة مختلفة تماما')
    ),
    false
  );
});

// --- P2-12 / P2-18: source pins on the send screen -------------------------

const modalSrc = fs.readFileSync(
  path.resolve(process.cwd(), 'src/components/ArabicParentReportModal.tsx'),
  'utf8'
);

check('P2-12: the modal strips absent grades before updateLesson, not only in saveLessonReport', () => {
  assert.ok(
    modalSrc.includes('stripAbsentStudentGradesFromReport'),
    'ArabicParentReportModal must import stripAbsentStudentGradesFromReport'
  );
  assert.ok(
    (modalSrc.match(/stripAbsentStudentGradesFromReport/g) || []).length >= 4,
    'the strip must run at all three save sites (explanation, attendance, recordings) plus the import'
  );
  assert.ok(
    modalSrc.includes('report: reportToWrite'),
    'updateLesson/saveLessonReport must receive the stripped report'
  );
});

check('P2-18: the modal re-reads the portal token map when it changes', () => {
  assert.ok(
    modalSrc.includes('PARENT_PORTAL_TOKEN_MAP_KEY'),
    'the modal must watch the token-map storage key'
  );
  assert.ok(
    modalSrc.includes("window.addEventListener('storage'"),
    'the modal must listen for cross-tab token-map changes'
  );
  assert.ok(
    modalSrc.includes("document.addEventListener('visibilitychange'"),
    'the modal must re-read the token map when it returns to the foreground'
  );
});

console.log(`\nALL ${passed} P2 GROUP 4 GRAIN/LEAKS TESTS PASSED!`);
