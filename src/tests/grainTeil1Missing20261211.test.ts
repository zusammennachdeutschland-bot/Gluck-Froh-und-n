import assert from 'node:assert/strict';
import {
  Group,
  GroupWeeklySession,
  Lesson,
  Student,
  GrainDiscoveredRecording
} from '../types';
import {
  applyAutomaticGrainMatchesAndTwoPartPairs,
  evaluateRecordingMatchAgainstLessons
} from '../services/grainService';

// Diagnosis 2026-12-11 14:06 EET — Adam/Saif/Jahia/Farida lesson (Fri 11 Dec 2026,
// 09:00): Aufnahmelinks showed Aufnahme 1 (Teil 1) EMPTY while Aufnahme 2
// (Teil 2) held the Grain link (grain.com/share/recording/28bd...).
//
// Code-proven mechanism (grainService.ts):
// - A recording whose start is inside the Part-2 offset window (32–52 min
//   after the lesson start, DEFAULT_PART2_DETECTION_CONFIG) is classified
//   detectedPartSlot='part2' (evaluateRecordingMatchAgainstLessons ~L3700).
// - applyAutomaticGrainMatchesAndTwoPartPairs then attaches it with
//   preferredSlot='recordingLink2', so it lands ONLY in recordingLink2 /
//   grainMeta.recordingUrlPart2 (~L5815 + prepareConfirmedGrainLessonAttachment
//   preferredSlot branch) — Teil 1 is never back-filled and a lone Part 2 is
//   never promoted to Teil 1 (it genuinely IS Part 2, starting ~09:40).
// - So an empty Teil 1 means: no Part-1 Grain session was ever auto-linked
//   to this lesson. Why is phone-local data (the store is not on the
//   server — MCP snapshots for Adam only hold the 2026-11-20 recording),
//   ranked causes in the record:
//   1. Part-1 session never reached the phone store (Grain still
//      processing / bot never joined the first Zoom meeting — the free
//      40-min cut means two separate Zoom meetings, and meeting 1 may
//      have used a different/orphan link);
//   2. Part 1 arrived but failed the programmatic-identifier gate
//      (no matching Zoom ID / standardized topic / calendar UID / learned
//      rule) or scored below auto-assign, so it sits in Prüfen unmatched;
//   3. Part 1 is tied to a cancelled duplicate lesson at the same slot
//      (same mechanism as the 2026-12-11 morning bug) — apk-586+ surfaces
//      it in Prüfen labelled 'cancelled_lesson' instead of auto-linking;
//   4. Part 1 was removed from the library.
// Discriminating on-device check: Grain-Aufzeichnungen → look for a
// Dec 11 ~09:00 recording: in Prüfen unmatched => (2); labelled
// cancelled_lesson => (3); absent entirely => (1)/(4).
//
// Fix in this batch (code-proven UX gap): when Teil 2 is linked but Teil 1
// is empty, LessonControlModal now shows an inline hint under Aufnahme 1
// telling the teacher Part 1 is missing and where to look (Prüfen) instead
// of a silent blank input.

function toLocalIso(year: number, month: number, day: number, hour: number, minute: number): string {
  const dt = new Date(year, month - 1, day, hour, minute, 0, 0);
  return dt.toISOString();
}

if (typeof (globalThis as any).window === 'undefined') {
  (globalThis as any).window = globalThis;
}
if (typeof (globalThis as any).localStorage === 'undefined') {
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => {
      store.clear();
    }
  };
}

async function runTests() {
  console.log('Running Grain Teil 1 missing (2026-12-11) tests...');
  let passed = 0;

  const group: Group = {
    id: 'grp_adam_4',
    name: 'Adam, Saif, Jahia und Farida',
    grade: 'Grade 4',
    type: 'online',
    lessonDurationMinutes: 60,
    monthlyPackagePrice: 800,
    sessionCount: 8,
    color: '#6366F1',
    schedules: [{ day: 'Friday', time: '09:00' }]
  };

  const students: Student[] = [
    {
      id: 'stu_adam',
      name: 'Adam Khaled',
      grade: 'Grade 4',
      parentName: 'Khaled',
      parentPhone: '01011111111',
      studentPhone: '01022222222',
      groupId: group.id,
      paymentPlan: '4_lessons',
      documents: [],
      joinedDate: '2026-01-01'
    }
  ];

  const sessions: GroupWeeklySession[] = [
    {
      id: 'sess_adam_fri',
      groupId: group.id,
      groupNameSnapshot: group.name,
      weekday: 5,
      weekdayName: 'Friday',
      startTime: '09:00',
      durationMinutes: 60,
      timezone: 'Africa/Cairo',
      recurrence: 'weekly',
      sessionCode: 'ADAM4-FRI-0900',
      standardizedTitle: 'Friday - 09:00 - Adam, Saif, Jahia und Farida',
      zoomMeetingId: '82233445566',
      zoomJoinUrl: 'https://zoom.us/j/82233445566',
      meetingSource: 'zoom_api',
      syncState: 'synced',
      calendarEventUid: 'gluck-session-sess_adam_fri@glueck.app',
      planWarning40Min: true,
      updatedAt: Date.now()
    }
  ];

  const lesson: Lesson = {
    id: 'les_adam_fri_1211',
    groupId: group.id,
    groupName: group.name,
    grade: 'Grade 4',
    title: 'Friday Lesson',
    date: '2026-12-11',
    time: '09:00',
    durationMinutes: 60,
    type: 'online',
    status: 'scheduled',
    paymentStatus: 'pending',
    amountDue: 300,
    amountPaid: 0,
    sessionNumber: 1,
    totalSessionsInPackage: 4
  };

  // TEST 1: lone Part 2 (starts +41m) auto-links ONLY to recordingLink2;
  // recordingLink (Teil 1) stays empty — this is the exact 2026-12-11
  // screenshot state.
  {
    const evaluated = evaluateRecordingMatchAgainstLessons(
      {
        id: 'rec_part2_only',
        title: 'Friday - 09:00 - Adam, Saif, Jahia und Farida',
        startDatetime: toLocalIso(2026, 12, 11, 9, 41),
        durationSeconds: 19 * 60,
        recordingUrl: 'https://grain.com/share/recording/28bd-part2-only',
        sourcePlatform: 'zoom',
        zoomMeetingId: '82233445566',
        zoomMeetingUrl: 'https://zoom.us/j/82233445566',
        hasAiSummary: true
      },
      [lesson],
      [group],
      students,
      [],
      undefined,
      sessions,
      []
    );

    assert.equal(evaluated.matchStatus, 'automatically_matched');
    assert.equal(evaluated.suggestedLessonId, lesson.id);
    assert.equal(evaluated.evidence?.detectedPartSlot, 'part2');

    const applied = applyAutomaticGrainMatchesAndTwoPartPairs({
      recordings: [evaluated],
      lessons: [lesson],
      groups: [group],
      students,
      learningRecords: [],
      weeklySessions: sessions,
      zoomMeetingHistory: []
    });

    const patch = applied.lessonPatches[lesson.id];
    assert.ok(patch, 'lone Part 2 must auto-attach to the lesson');
    assert.equal(patch.recordingLink2, 'https://grain.com/share/recording/28bd-part2-only');
    assert.equal(patch.recordingLink, undefined, 'Teil 1 must stay empty when no Part-1 recording linked');
    assert.equal(patch.grainMeta?.recordingUrlPart2, 'https://grain.com/share/recording/28bd-part2-only');
    assert.equal(patch.grainMeta?.recordingUrl, '', 'Part-1 meta URL must stay empty, never the Part-2 URL');
    assert.equal(patch.grainMeta?.recordingId, '', 'Part-1 meta id must not hold the Part-2 recording');
    assert.equal(patch.grainMeta?.recordingIdPart2, 'rec_part2_only');
    passed++;
    console.log('✓ Test 1: lone Part 2 auto-links to Teil 2 only; Teil 1 stays empty (2026-12-11 screenshot state)');
  }

  // TEST 2: when BOTH parts arrive, Part 1 fills Teil 1 and Part 2 fills
  // Teil 2 (no regression from the lone-Part-2 behaviour).
  {
    const part1 = evaluateRecordingMatchAgainstLessons(
      {
        id: 'rec_part1',
        title: 'Friday - 09:00 - Adam, Saif, Jahia und Farida',
        startDatetime: toLocalIso(2026, 12, 11, 9, 0),
        durationSeconds: 40 * 60,
        recordingUrl: 'https://grain.com/share/recording/part1-0900',
        sourcePlatform: 'zoom',
        zoomMeetingId: '82233445566',
        zoomMeetingUrl: 'https://zoom.us/j/82233445566',
        hasAiSummary: true
      },
      [lesson],
      [group],
      students,
      [],
      undefined,
      sessions,
      []
    );
    const part2 = evaluateRecordingMatchAgainstLessons(
      {
        id: 'rec_part2',
        title: 'Friday - 09:00 - Adam, Saif, Jahia und Farida',
        startDatetime: toLocalIso(2026, 12, 11, 9, 41),
        durationSeconds: 19 * 60,
        recordingUrl: 'https://grain.com/share/recording/part2-0941',
        sourcePlatform: 'zoom',
        zoomMeetingId: '82233445566',
        zoomMeetingUrl: 'https://zoom.us/j/82233445566',
        hasAiSummary: true
      },
      [lesson],
      [group],
      students,
      [],
      undefined,
      sessions,
      []
    );

    const applied = applyAutomaticGrainMatchesAndTwoPartPairs({
      recordings: [part1, part2],
      lessons: [lesson],
      groups: [group],
      students,
      learningRecords: [],
      weeklySessions: sessions,
      zoomMeetingHistory: []
    });

    const patch = applied.lessonPatches[lesson.id];
    assert.ok(patch, 'both parts must auto-attach');
    assert.equal(patch.recordingLink, 'https://grain.com/share/recording/part1-0900');
    assert.equal(patch.recordingLink2, 'https://grain.com/share/recording/part2-0941');
    passed++;
    console.log('✓ Test 2: both parts fill Teil 1 + Teil 2');
  }

  console.log(`\n${passed}/2 tests passed.`);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
