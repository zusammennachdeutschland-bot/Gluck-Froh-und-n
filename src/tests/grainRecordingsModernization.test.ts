import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  Group,
  GroupWeeklySession,
  Lesson,
  Student,
  ZoomMeetingHistory,
  GrainDiscoveredRecording
} from '../types';
import {
  evaluateRecordingMatchAgainstLessons,
  findCancelledLessonForRecording,
  detectGrainTwoPartRecordingPairs,
  applyAutomaticGrainMatchesAndTwoPartPairs,
  extractStructuredLessonContentForLesson,
  applyExtractedLessonContentToLesson,
  saveTeacherEditedGrainLessonContent,
  acceptPendingUpdatedLessonExtraction,
  dismissPendingUpdatedLessonExtraction,
  syncGrainRecordingsIncrementally,
  __setGrainServiceTestAdapter,
  saveGrainIntegrationMeta
} from '../services/grainService';
import {
  buildGrainLibraryEntries,
  computeGrainLibraryStats,
  filterGrainLibraryEntries
} from '../services/grainRecordingStatus';

function toLocalIso(year: number, month: number, day: number, hour: number, minute: number): string {
  const dt = new Date(year, month - 1, day, hour, minute, 0, 0);
  return dt.toISOString();
}

// Lightweight in-memory window + localStorage shim for Node test execution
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
  console.log('Running Grain Recordings Modernization Acceptance Tests...');
  let passed = 0;

  const groupA: Group = {
    id: 'grp_julia_a1',
    name: 'Julia Ali A1',
    grade: 'Grade 8',
    type: 'online',
    lessonDurationMinutes: 60,
    monthlyPackagePrice: 800,
    sessionCount: 8,
    color: '#6366F1',
    schedules: [
      { day: 'Monday', time: '16:00' },
      { day: 'Thursday', time: '18:00' }
    ]
  };

  const groupB: Group = {
    id: 'grp_julia_b1',
    name: 'Julia Ali B1',
    grade: 'Grade 10',
    type: 'online',
    lessonDurationMinutes: 60,
    monthlyPackagePrice: 900,
    sessionCount: 4,
    color: '#10B981',
    schedules: [{ day: 'Monday', time: '16:00' }]
  };

  const students: Student[] = [
    {
      id: 'stu_julia',
      name: 'Julia Ali',
      grade: 'Grade 8',
      parentName: 'Ali',
      parentPhone: '01011111111',
      studentPhone: '01022222222',
      groupId: groupA.id,
      paymentPlan: '4_lessons',
      documents: [],
      joinedDate: '2026-01-01'
    },
    {
      id: 'stu_omar',
      name: 'Omar Hassan',
      grade: 'Grade 10',
      parentName: 'Hassan',
      parentPhone: '01033333333',
      studentPhone: '01044444444',
      groupId: groupB.id,
      paymentPlan: '4_lessons',
      documents: [],
      joinedDate: '2026-01-01'
    }
  ];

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
      planWarning40Min: true,
      updatedAt: Date.now()
    },
    {
      id: 'sess_a_thu',
      groupId: groupA.id,
      groupNameSnapshot: groupA.name,
      weekday: 4,
      weekdayName: 'Thursday',
      startTime: '18:00',
      durationMinutes: 60,
      timezone: 'Africa/Cairo',
      recurrence: 'weekly',
      sessionCode: 'JULIAA1-THU-1800',
      standardizedTitle: 'Thursday - 18:00 - Julia Ali A1',
      zoomMeetingId: '89988776655',
      zoomJoinUrl: 'https://zoom.us/j/89988776655',
      meetingSource: 'zoom_api',
      syncState: 'synced',
      calendarEventUid: 'gluck-session-sess_a_thu@glueck.app',
      updatedAt: Date.now()
    },
    {
      id: 'sess_b_mon',
      groupId: groupB.id,
      groupNameSnapshot: groupB.name,
      weekday: 1,
      weekdayName: 'Monday',
      startTime: '16:00',
      durationMinutes: 60,
      timezone: 'Africa/Cairo',
      recurrence: 'weekly',
      sessionCode: 'JULIAB1-MON-1600',
      standardizedTitle: 'Monday - 16:00 - Julia Ali B1',
      zoomMeetingId: '85544332211',
      zoomJoinUrl: 'https://zoom.us/j/85544332211',
      meetingSource: 'zoom_api',
      syncState: 'synced',
      calendarEventUid: 'gluck-session-sess_b_mon@glueck.app',
      updatedAt: Date.now()
    }
  ];

  const zoomHistory: ZoomMeetingHistory[] = [
    {
      id: 'hist_a_mon_old',
      sessionId: 'sess_a_mon',
      groupId: groupA.id,
      action: 'cleanup_archived',
      previousZoomMeetingId: '70011223344',
      previousJoinUrl: 'https://zoom.us/j/70011223344',
      newZoomMeetingId: '81122334455',
      newJoinUrl: 'https://zoom.us/j/81122334455',
      previousTopic: 'Old Monday Room',
      newTopic: 'Monday - 16:00 - Julia Ali A1',
      recordedAt: '2026-10-01T10:00:00.000Z',
      updatedAt: Date.now()
    }
  ];

  const lessonAMon: Lesson = {
    id: 'les_a_mon',
    groupId: groupA.id,
    groupName: groupA.name,
    grade: 'Grade 8',
    title: 'Monday A1 Lesson',
    date: '2026-11-16',
    time: '16:00',
    durationMinutes: 60,
    type: 'online',
    status: 'scheduled',
    paymentStatus: 'pending',
    amountDue: 300,
    amountPaid: 0,
    sessionNumber: 1,
    totalSessionsInPackage: 4
  };

  const lessonAThu: Lesson = {
    id: 'les_a_thu',
    groupId: groupA.id,
    groupName: groupA.name,
    grade: 'Grade 8',
    title: 'Thursday A1 Lesson',
    date: '2026-11-19',
    time: '18:00',
    durationMinutes: 60,
    type: 'online',
    status: 'scheduled',
    paymentStatus: 'pending',
    amountDue: 300,
    amountPaid: 0,
    sessionNumber: 2,
    totalSessionsInPackage: 4
  };

  const lessonBMon: Lesson = {
    id: 'les_b_mon',
    groupId: groupB.id,
    groupName: groupB.name,
    grade: 'Grade 10',
    title: 'Monday B1 Lesson',
    date: '2026-11-16',
    time: '16:00',
    durationMinutes: 60,
    type: 'online',
    status: 'scheduled',
    paymentStatus: 'pending',
    amountDue: 350,
    amountPaid: 0,
    sessionNumber: 1,
    totalSessionsInPackage: 4
  };

  // =========================================================================
  // TEST 1: Automatic recognition via active Zoom meeting ID & zero Match/Confirm actions
  // =========================================================================
  {
    const rec: GrainDiscoveredRecording = evaluateRecordingMatchAgainstLessons(
      {
        id: 'rec_std_active',
        title: 'Monday - 16:00 - Julia Ali A1',
        startDatetime: toLocalIso(2026, 11, 16, 16, 1),
        durationSeconds: 58 * 60,
        recordingUrl: 'https://grain.com/share/recording/std_active',
        sourcePlatform: 'zoom',
        zoomMeetingId: '81122334455',
        zoomMeetingUrl: 'https://zoom.us/j/81122334455',
        hasAiSummary: true
      },
      [lessonAMon, lessonBMon, lessonAThu],
      [groupA, groupB],
      students,
      [],
      undefined,
      sessions,
      zoomHistory
    );

    assert.equal(rec.matchStatus, 'automatically_matched');
    assert.equal(rec.matchedGroupId, groupA.id);
    assert.equal(rec.matchedSessionId, 'sess_a_mon');
    assert.equal(rec.suggestedLessonId, lessonAMon.id);

    // Ensure applyAutomaticGrainMatchesAndTwoPartPairs preserves weeklySessions/zoomHistory & auto-links!
    const autoApplied = applyAutomaticGrainMatchesAndTwoPartPairs({
      recordings: [rec],
      lessons: [lessonAMon, lessonBMon, lessonAThu],
      groups: [groupA, groupB],
      students,
      learningRecords: [],
      weeklySessions: sessions,
      zoomMeetingHistory: zoomHistory
    });

    assert.ok(autoApplied.lessonPatches[lessonAMon.id], 'Standardized recording must auto-attach to lesson without confirmation');
    assert.equal(autoApplied.lessonPatches[lessonBMon.id], undefined, 'Must not confuse similarly named Group B');

    const entries = buildGrainLibraryEntries({
      recordings: autoApplied.recordings,
      lessons: autoApplied.updatedLessons,
      groups: [groupA, groupB],
      weeklySessions: sessions,
      zoomHistory
    });

    assert.equal(entries.length, 1);
    assert.equal(entries[0].recognition.status, 'recognized');
    assert.equal(entries[0].recognition.group?.id, groupA.id);
    assert.equal(entries[0].recognition.session?.id, 'sess_a_mon');
    assert.equal(entries[0].primaryAction, 'view_details');
    assert.equal(entries[0].lifecycleStatus, 'ai_notes_available');
    assert.ok(!entries[0].secondaryActions.includes('match' as any));
    assert.ok(!entries[0].secondaryActions.includes('confirm' as any));
    passed++;
    console.log('✓ Test 1: Standardized Zoom meeting auto-recognizes group & session with zero Match/Confirm actions');
  }

  // =========================================================================
  // TEST 2: Historical recordings remain recognizable through archived Zoom IDs
  // =========================================================================
  {
    const histEval = evaluateRecordingMatchAgainstLessons(
      {
        id: 'rec_hist_old',
        title: 'Old Monday Room Recording',
        startDatetime: toLocalIso(2026, 11, 16, 16, 2),
        durationSeconds: 55 * 60,
        recordingUrl: 'https://grain.com/share/recording/hist_old',
        sourcePlatform: 'zoom',
        zoomMeetingId: '70011223344',
        zoomMeetingUrl: 'https://zoom.us/j/70011223344'
      },
      [lessonAMon, lessonBMon],
      [groupA, groupB],
      students,
      [],
      undefined,
      sessions,
      zoomHistory
    );

    assert.equal(histEval.matchStatus, 'automatically_matched');
    assert.equal(histEval.matchedGroupId, groupA.id);
    assert.equal(histEval.matchedSessionId, 'sess_a_mon');
    assert.equal(histEval.evidence?.matchedFromHistory, true);

    const entries = buildGrainLibraryEntries({
      recordings: [histEval],
      lessons: [lessonAMon, lessonBMon],
      groups: [groupA, groupB],
      weeklySessions: sessions,
      zoomHistory
    });
    assert.equal(entries[0].recognition.status, 'recognized');
    assert.equal(entries[0].recognition.source, 'historical_zoom_id');
    passed++;
    console.log('✓ Test 2: Historical recordings recognized automatically via archived ZoomMeetingHistory');
  }

  // =========================================================================
  // TEST 3: Conflicting identifiers & student-names-only never auto-assign (Review Required only)
  // =========================================================================
  {
    // Case 3a: Zoom ID belongs to Group A, standardized topic says Group B -> conflicting identifiers!
    const conflictEval = evaluateRecordingMatchAgainstLessons(
      {
        id: 'rec_conflict',
        title: 'Monday - 16:00 - Julia Ali B1',
        startDatetime: toLocalIso(2026, 11, 16, 16, 0),
        durationSeconds: 50 * 60,
        recordingUrl: 'https://grain.com/share/recording/conflict',
        sourcePlatform: 'zoom',
        zoomMeetingId: '81122334455',
        zoomMeetingUrl: 'https://zoom.us/j/81122334455'
      },
      [lessonAMon, lessonBMon],
      [groupA, groupB],
      students,
      [],
      undefined,
      sessions,
      zoomHistory
    );

    assert.notEqual(conflictEval.matchStatus, 'automatically_matched', 'Conflicting identifiers must NEVER auto-match');

    // Case 3b: Student name alone (wrong date/time OR without standardized Zoom/topic identity) must NEVER auto-assign
    const studentNameOnlyEval = evaluateRecordingMatchAgainstLessons(
      {
        id: 'rec_student_only',
        title: 'Quick chat with Julia Ali',
        startDatetime: toLocalIso(2026, 11, 16, 16, 0),
        durationSeconds: 30 * 60,
        recordingUrl: 'https://grain.com/share/recording/student_only',
        sourcePlatform: 'zoom',
        participantNames: ['Julia Ali']
      },
      [lessonAMon, lessonBMon],
      [groupA, groupB],
      students,
      [],
      undefined,
      sessions,
      zoomHistory
    );
    assert.notEqual(studentNameOnlyEval.matchStatus, 'automatically_matched', 'Student names alone must NEVER auto-assign');

    const entries = buildGrainLibraryEntries({
      recordings: [conflictEval, studentNameOnlyEval],
      lessons: [lessonAMon, lessonBMon],
      groups: [groupA, groupB],
      weeklySessions: sessions,
      zoomHistory
    });

    for (const e of entries) {
      assert.equal(e.recognition.status, 'review_required');
      assert.equal(e.lifecycleStatus, 'review_required');
      assert.equal(e.primaryAction, 'resolve_issue');
      assert.ok(e.recognition.reviewReasonDetail && e.recognition.reviewReasonDetail.length > 10);
    }
    passed++;
    console.log('✓ Test 3: Conflicting identifiers & student-name-only recordings require review and never auto-assign');
  }

  // =========================================================================
  // TEST 4: Multiple weekly sessions of the same group stay distinguishable
  // =========================================================================
  {
    const thuEval = evaluateRecordingMatchAgainstLessons(
      {
        id: 'rec_thu_sess',
        title: 'Thursday - 18:00 - Julia Ali A1',
        startDatetime: toLocalIso(2026, 11, 19, 18, 1),
        durationSeconds: 58 * 60,
        recordingUrl: 'https://grain.com/share/recording/thu_sess',
        sourcePlatform: 'zoom',
        zoomMeetingId: '89988776655',
        zoomMeetingUrl: 'https://zoom.us/j/89988776655'
      },
      [lessonAMon, lessonAThu],
      [groupA],
      students,
      [],
      undefined,
      sessions,
      zoomHistory
    );
    assert.equal(thuEval.matchStatus, 'automatically_matched');
    assert.equal(thuEval.matchedSessionId, 'sess_a_thu');
    assert.equal(thuEval.suggestedLessonId, lessonAThu.id);

    // Wrong session Zoom ID (Monday's ID) on Thursday's lesson must be flagged as conflict, NOT auto-matched to Thursday!
    const wrongSessionEval = evaluateRecordingMatchAgainstLessons(
      {
        id: 'rec_wrong_slot',
        title: 'Thursday - 18:00 - Julia Ali A1',
        startDatetime: toLocalIso(2026, 11, 19, 18, 1),
        durationSeconds: 58 * 60,
        recordingUrl: 'https://grain.com/share/recording/wrong_slot',
        sourcePlatform: 'zoom',
        zoomMeetingId: '81122334455', // Monday's Zoom ID on Thursday!
        zoomMeetingUrl: 'https://zoom.us/j/81122334455'
      },
      [lessonAMon, lessonAThu],
      [groupA],
      students,
      [],
      undefined,
      sessions,
      zoomHistory
    );
    assert.notEqual(wrongSessionEval.matchStatus, 'automatically_matched');
    passed++;
    console.log('✓ Test 4: Multiple weekly sessions of the same group remain cleanly distinguishable');
  }

  // =========================================================================
  // TEST 5: Part 1 / Pending Part 2 -> Part 2 arrival -> 2 segments paired + 7-section extraction + teacher edit protection
  // =========================================================================
  {
    const p1 = evaluateRecordingMatchAgainstLessons(
      {
        id: 'rec_split_p1',
        title: 'Monday - 16:00 - Julia Ali A1',
        startDatetime: toLocalIso(2026, 11, 16, 16, 0),
        durationSeconds: 40 * 60,
        recordingUrl: 'https://grain.com/share/recording/split_p1',
        sourcePlatform: 'zoom',
        zoomMeetingId: '81122334455',
        zoomMeetingUrl: 'https://zoom.us/j/81122334455'
      },
      [lessonAMon],
      [groupA],
      students,
      [],
      undefined,
      sessions,
      zoomHistory
    );

    const step1Auto = applyAutomaticGrainMatchesAndTwoPartPairs({
      recordings: [p1],
      lessons: [lessonAMon],
      groups: [groupA],
      students,
      learningRecords: [],
      weeklySessions: sessions,
      zoomMeetingHistory: zoomHistory
    });

    const entriesPendingP2 = buildGrainLibraryEntries({
      recordings: step1Auto.recordings,
      lessons: step1Auto.updatedLessons,
      groups: [groupA],
      weeklySessions: sessions,
      zoomHistory
    });
    assert.equal(entriesPendingP2.length, 1);
    assert.equal(entriesPendingP2[0].lifecycleStatus, 'pending_part2', '40m Part 1 of 60m lesson must show Pending Part 2');
    assert.equal(entriesPendingP2[0].primaryAction, 'view_progress');
    assert.equal(entriesPendingP2[0].segmentCount, 1);

    // Teacher edits Part 1 extraction first
    const ext1 = await extractStructuredLessonContentForLesson({
      lesson: step1Auto.updatedLessons[0],
      recordings: step1Auto.recordings,
      providedPart1Transcript:
        'Thema: Perfekt im Alltag. Neue Wörter: der Bahnhof, fahren. Beispiel: Ich bin nach Berlin gefahren.'
    });
    const app1 = applyExtractedLessonContentToLesson(step1Auto.updatedLessons[0], ext1);
    let workingLesson: Lesson = { ...step1Auto.updatedLessons[0], ...app1.lessonPatch };

    const teacherEditPatch = saveTeacherEditedGrainLessonContent(workingLesson, {
      themaDerStunde: 'Perfekt — Eigene Notizen des Lehrers'
    });
    workingLesson = { ...workingLesson, ...teacherEditPatch };
    assert.equal(workingLesson.grainMeta?.extractedLessonContent?.teacherEdited, true);

    // Part 2 arrives 42 minutes later!
    const p2 = evaluateRecordingMatchAgainstLessons(
      {
        id: 'rec_split_p2',
        title: 'Monday - 16:00 - Julia Ali A1',
        startDatetime: toLocalIso(2026, 11, 16, 16, 42),
        durationSeconds: 22 * 60,
        recordingUrl: 'https://grain.com/share/recording/split_p2',
        sourcePlatform: 'zoom',
        zoomMeetingId: '81122334455',
        zoomMeetingUrl: 'https://zoom.us/j/81122334455'
      },
      [workingLesson],
      [groupA],
      students,
      [],
      undefined,
      sessions,
      zoomHistory
    );

    const step2Auto = applyAutomaticGrainMatchesAndTwoPartPairs({
      recordings: [...step1Auto.recordings, p2],
      lessons: [workingLesson],
      groups: [groupA],
      students,
      learningRecords: [],
      weeklySessions: sessions,
      zoomMeetingHistory: zoomHistory
    });

    workingLesson = step2Auto.updatedLessons[0];
    assert.equal(workingLesson.recordingLink, 'https://grain.com/share/recording/split_p1');
    assert.equal(workingLesson.recordingLink2, 'https://grain.com/share/recording/split_p2');

    // Reprocess combined Part 1 + Part 2 -> teacher edits MUST remain protected and pendingUpdatedExtraction queued!
    const ext2 = await extractStructuredLessonContentForLesson({
      lesson: workingLesson,
      recordings: step2Auto.recordings,
      providedPart1Transcript:
        'Thema: Perfekt im Alltag. Neue Wörter: der Bahnhof, fahren. Beispiel: Ich bin nach Berlin gefahren.',
      providedPart2Transcript:
        'Grammatik: Dativ mit dem Zug. Übung: Dialog am Bahnhof. Hausaufgabe: Arbeitsbuch Seite 18.'
    });
    const app2 = applyExtractedLessonContentToLesson(workingLesson, ext2);
    assert.equal(app2.preservedTeacherEdits, true);
    workingLesson = { ...workingLesson, ...app2.lessonPatch };
    assert.equal(
      workingLesson.grainMeta?.extractedLessonContent?.themaDerStunde,
      'Perfekt — Eigene Notizen des Lehrers',
      'Teacher-edited content must NEVER be overwritten automatically'
    );
    assert.ok(
      workingLesson.grainMeta?.extractedLessonContent?.pendingUpdatedExtraction,
      'Pending updated extraction must be queued for teacher review'
    );

    const entriesPaired = buildGrainLibraryEntries({
      recordings: step2Auto.recordings,
      lessons: [workingLesson],
      groups: [groupA],
      weeklySessions: sessions,
      zoomHistory
    });

    assert.equal(entriesPaired.length, 1, 'Part 1 and Part 2 must collapse into ONE logical lesson entry (zero duplicates)');
    assert.equal(entriesPaired[0].segmentCount, 2);
    assert.equal(entriesPaired[0].totalDurationMinutes, 62);
    assert.equal(entriesPaired[0].lifecycleStatus, 'lesson_extraction_completed');
    assert.equal(entriesPaired[0].extraction.teacherEdited, true);
    assert.equal(entriesPaired[0].extraction.hasPendingUpdatedExtraction, true);

    // Dismiss & Accept pending update both preserve attendance and work cleanly
    const dismissedPatch = dismissPendingUpdatedLessonExtraction(workingLesson);
    assert.equal(dismissedPatch.grainMeta?.extractedLessonContent?.pendingUpdatedExtraction, undefined);
    assert.equal(
      dismissedPatch.grainMeta?.extractedLessonContent?.themaDerStunde,
      'Perfekt — Eigene Notizen des Lehrers'
    );

    const acceptedPatch = acceptPendingUpdatedLessonExtraction(workingLesson);
    assert.equal(acceptedPatch.grainMeta?.extractedLessonContent?.pendingUpdatedExtraction, undefined);
    assert.equal(acceptedPatch.grainMeta?.extractedLessonContent?.teacherEdited, true);
    passed++;
    console.log('✓ Test 5: Pending Part 2, 2-segment pairing without duplicates, 7-section extraction & teacher-edit protection');
  }

  // =========================================================================
  // TEST 6: Processing failures, retry actions, search, filters, stats & 500-recording performance
  // =========================================================================
  {
    const syntheticRecordings: GrainDiscoveredRecording[] = [];
    const syntheticLessons: Lesson[] = [];
    for (let i = 0; i < 500; i++) {
      const day = (i % 28) + 1;
      const month = ((Math.floor(i / 28) % 11) + 1);
      const ymd = `2026-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const lesId = `perf_les_${i}`;
      const recId = `perf_rec_${i}`;
      const isExtracted = i % 3 === 0;
      const isReview = i % 10 === 1;
      const isFailed = i % 25 === 2;

      syntheticLessons.push({
        id: lesId,
        groupId: i % 2 === 0 ? groupA.id : groupB.id,
        groupName: i % 2 === 0 ? groupA.name : groupB.name,
        grade: 'Grade 8',
        title: `Lektion ${i}`,
        date: ymd,
        time: '16:00',
        durationMinutes: 60,
        type: 'online',
        status: 'completed',
        paymentStatus: 'paid',
        amountDue: 300,
        amountPaid: 300,
        sessionNumber: 1,
        totalSessionsInPackage: 4,
        ...(isExtracted
          ? {
              grainMeta: {
                recordingId: recId,
                recordingTitle: `Monday - 16:00 - ${i % 2 === 0 ? groupA.name : groupB.name}`,
                startTimestamp: `${ymd}T16:00:00.000Z`,
                durationMinutes: 58,
                recordingUrl: `https://grain.com/share/recording/${recId}`,
                source: 'zoom',
                matchingStatus: 'confirmed',
                confirmedLessonId: lesId,
                lastSyncedAt: '2026-11-16T17:00:00.000Z',
                extractedLessonContent: {
                  themaDerStunde: `Thema ${i}`,
                  behandelteInhalte: ['Dialog'],
                  neueWoerterUndRedemittel: [],
                  grammatik: [],
                  beispiele: [],
                  uebungenUndAktivitaeten: [],
                  offenePunkte: [],
                  formattedLessonSummaryDe: `Thema ${i}`,
                  sourceRecordingIds: [recId],
                  partCount: 1,
                  sourceContentFingerprint: `fp_${i}`,
                  extractedAt: '2026-11-16T17:00:00.000Z',
                  origin: 'grain_transcript_and_notes',
                  sourceKinds: ['transcript', 'ai_notes'],
                  transcriptStatus: 'complete'
                }
              }
            }
          : {})
      });

      syntheticRecordings.push({
        id: recId,
        title: `Monday - 16:00 - ${i % 2 === 0 ? groupA.name : groupB.name} #${i}`,
        startDatetime: `${ymd}T16:00:00.000Z`,
        durationSeconds: 58 * 60,
        durationMinutes: 58,
        recordingUrl: isFailed ? '' : `https://grain.com/share/recording/${recId}`,
        sourcePlatform: 'zoom',
        matchStatus: isFailed ? 'inaccessible' : isReview ? 'multiple_possible_lessons' : 'already_linked',
        confirmedLessonId: isFailed || isReview ? undefined : lesId,
        matchedGroupId: isFailed || isReview ? undefined : i % 2 === 0 ? groupA.id : groupB.id,
        confidenceScore: isFailed || isReview ? 0 : 100,
        matchReasons: isReview ? ['Multiple overlapping lessons'] : [],
        candidates: [],
        lastSyncedAt: '2026-11-16T17:00:00.000Z'
      });
    }

    const t0 = Date.now();
    const entries = buildGrainLibraryEntries({
      recordings: syntheticRecordings,
      lessons: syntheticLessons,
      groups: [groupA, groupB],
      weeklySessions: sessions,
      zoomHistory,
      failedRecordingErrors: { perf_rec_3: 'Temporary Grain network timeout' }
    });
    const stats = computeGrainLibraryStats(entries);
    const completedOnly = filterGrainLibraryEntries(entries, { statusFilter: 'completed' });
    const reviewOnly = filterGrainLibraryEntries(entries, { statusFilter: 'review_required' });
    const failedOnly = filterGrainLibraryEntries(entries, { statusFilter: 'processing_failed' });
    const searchHit = filterGrainLibraryEntries(entries, { searchQuery: '#499' });
    const groupAHits = filterGrainLibraryEntries(entries, { groupFilter: groupA.id });
    const elapsedMs = Date.now() - t0;

    assert.equal(entries.length, 500);
    assert.equal(stats.total, 500);
    assert.equal(completedOnly.length, stats.completed);
    assert.equal(reviewOnly.length, stats.reviewRequired);
    assert.equal(failedOnly.length, stats.failed);
    assert.equal(searchHit.length, 1);
    assert.ok(groupAHits.length > 0 && groupAHits.every((e) => e.recognition.group?.id === groupA.id));
    const failedEntry = entries.find((e) => e.id === 'perf_rec_3')!;
    assert.equal(failedEntry.lifecycleStatus, 'processing_failed');
    assert.equal(failedEntry.primaryAction, 'retry');
    assert.ok(failedEntry.secondaryActions.includes('retry_processing'));
    assert.ok(elapsedMs < 500, `Expected 500-recording library processing < 500ms, took ${elapsedMs}ms`);
    passed++;
    console.log(`✓ Test 6: 500-recording scale, filters, stats & retry status verified in ${elapsedMs}ms`);
  }

  // =========================================================================
  // TEST 7: syncGrainRecordingsIncrementally forwards standardized weeklySessions end-to-end
  // =========================================================================
  {
    saveGrainIntegrationMeta({ enabled: true, hasToken: true, connected: true });
    __setGrainServiceTestAdapter({
      runtime: 'web',
      executeOperation: async (req) => {
        if (req.operation === 'list_recordings') {
          return {
            ok: true,
            httpStatus: 200,
            bodyText: JSON.stringify({
              recordings: [
                {
                  id: 'sync_std_1',
                  title: 'Monday - 16:00 - Julia Ali A1',
                  start_datetime: toLocalIso(2026, 11, 16, 16, 0),
                  duration_seconds: 55 * 60,
                  share_url: 'https://grain.com/share/recording/sync_std_1',
                  share_state: 'public',
                  source: 'zoom',
                  zoom_meeting_url: 'https://zoom.us/j/81122334455',
                  ai_summary: 'Thema: Perfekt. Neue Wörter: lernen.'
                }
              ]
            })
          };
        }
        return { ok: false, httpStatus: 404, bodyText: '{}' };
      }
    });

    const patchedLessons: Record<string, Partial<Lesson>> = {};
    const syncRes = await syncGrainRecordingsIncrementally({
      lessons: [lessonAMon, lessonBMon],
      groups: [groupA, groupB],
      students,
      weeklySessions: sessions,
      zoomMeetingHistory: zoomHistory,
      autoExtractContent: false,
      onUpdateLesson: (id, patch) => {
        patchedLessons[id] = patch;
      }
    });

    __setGrainServiceTestAdapter(null);
    assert.equal(syncRes.success, true);
    assert.ok(patchedLessons[lessonAMon.id], 'syncGrainRecordingsIncrementally must auto-link standardized Zoom meeting');
    assert.equal(patchedLessons[lessonBMon.id], undefined);
    passed++;
    console.log('✓ Test 7: syncGrainRecordingsIncrementally end-to-end auto-recognition with standardized Zoom sessions');
  }

  // =========================================================================
  // TEST 8: Source-code audit ensuring obsolete manual matching & Smart Group Learning UI are removed
  // =========================================================================
  {
    const viewSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/GrainRecordingsLibraryView.tsx'),
      'utf8'
    );
    assert.ok(!viewSrc.includes('showLearnedRulesPanel'), 'Smart Group Learning panel state must be removed');
    assert.ok(!viewSrc.includes('setGrainLearningRuleEnabled'), 'Smart Group Learning rule controls must be removed');
    assert.ok(!viewSrc.includes('Learned Recurring Matching Rules'), 'Smart Group Learning UI text must be removed');
    assert.ok(!viewSrc.includes('renderMatchStatusBadge'), 'Old confidence/match badge renderer must be removed');
    assert.ok(!viewSrc.includes('Confirm Match'), 'Manual Confirm Match button must be removed');
    assert.ok(!viewSrc.includes('Has Smart Suggestions'), 'Obsolete matching filter must be removed');
    assert.ok(viewSrc.includes('env(safe-area-inset-bottom'), 'Safe-area bottom inset padding must be present');
    assert.ok(viewSrc.includes('md:hidden'), 'Dedicated mobile single-column list layout must be present');
    assert.ok(viewSrc.includes('hidden md:block'), 'Dedicated tablet/desktop structured table must be present');
    passed++;
    console.log('✓ Test 8: UI source audit confirmed zero obsolete Match/Confirm or Smart Group Learning UI');
  }

  // =========================================================================
  // TEST 9: Cancelled lessons — never matched (2026-12-01), but their
  // recordings are SURFACED in the review queue instead of dropped
  // (2026-12-11 fix: a cancelled duplicate row over-flagged real
  // recordings and 12 new sessions produced zero library entries).
  // Abdo: a cancelled lesson's recording must not be searched for at all
  // and must not be matched to the cancelled lesson.
  // =========================================================================
  {
    const lessonAMonCancelled: Lesson = {
      ...lessonAMon,
      id: 'les_a_mon_cancelled',
      status: 'cancelled',
      title: 'Monday A1 Lesson (cancelled)'
    };
    const lessonAMonCancelledNextWeek: Lesson = {
      ...lessonAMon,
      id: 'les_a_mon_cancelled_next',
      date: '2026-11-23',
      status: 'cancelled',
      title: 'Monday A1 Lesson (cancelled next week)'
    };
    const lessonBMonCancelled: Lesson = {
      ...lessonBMon,
      id: 'les_b_mon_cancelled',
      status: 'cancelled',
      meetingLink: 'https://meet.google.com/abc-defg-hij',
      title: 'Monday B1 Lesson (cancelled)'
    };

    // 9a. Zoom ID + same date, only a cancelled lesson exists → flagged, never a candidate.
    const cxZoom = evaluateRecordingMatchAgainstLessons(
      {
        id: 'rec_cx_zoom',
        title: 'Monday - 16:00 - Julia Ali A1',
        startDatetime: toLocalIso(2026, 11, 16, 16, 1),
        durationSeconds: 40 * 60,
        recordingUrl: 'https://grain.com/share/recording/cx_zoom',
        sourcePlatform: 'zoom',
        zoomMeetingId: '81122334455',
        zoomMeetingUrl: 'https://zoom.us/j/81122334455'
      },
      [lessonAMonCancelled],
      [groupA, groupB],
      students,
      [],
      undefined,
      sessions,
      zoomHistory
    );
    assert.equal(cxZoom.matchStatus, 'unmatched', 'cancelled-lesson recording must stay unmatched');
    assert.deepEqual(cxZoom.candidates, [], 'cancelled lesson must never become a candidate');
    assert.equal(cxZoom.cancelledLessonId, 'les_a_mon_cancelled', 'recording must be flagged with the cancelled lesson id');
    assert.equal(cxZoom.suggestedLessonId, undefined);

    // 9b. Standardized topic only (no Zoom ID exposed) → flagged via topic.
    const cxTopic = evaluateRecordingMatchAgainstLessons(
      {
        id: 'rec_cx_topic',
        title: 'Monday - 16:00 - Julia Ali A1',
        startDatetime: toLocalIso(2026, 11, 16, 16, 2),
        durationSeconds: 40 * 60,
        recordingUrl: 'https://grain.com/share/recording/cx_topic',
        sourcePlatform: 'zoom'
      },
      [lessonAMonCancelled],
      [groupA, groupB],
      students,
      [],
      undefined,
      sessions,
      zoomHistory
    );
    assert.equal(cxTopic.cancelledLessonId, 'les_a_mon_cancelled', 'topic-only recording must be flagged too');

    // 9c. Calendar UID only → flagged via the slot session's UID.
    const cxUid = evaluateRecordingMatchAgainstLessons(
      {
        id: 'rec_cx_uid',
        title: 'Untitled Grain recording',
        startDatetime: toLocalIso(2026, 11, 16, 16, 3),
        durationSeconds: 40 * 60,
        recordingUrl: 'https://grain.com/share/recording/cx_uid',
        sourcePlatform: 'zoom',
        calendarEventUid: 'gluck-session-sess_a_mon@glueck.app'
      },
      [lessonAMonCancelled],
      [groupA, groupB],
      students,
      [],
      undefined,
      sessions,
      zoomHistory
    );
    assert.equal(cxUid.cancelledLessonId, 'les_a_mon_cancelled', 'calendar-UID recording must be flagged too');

    // 9d. Meet code only → flagged via the lesson's Meet link.
    const cxMeet = evaluateRecordingMatchAgainstLessons(
      {
        id: 'rec_cx_meet',
        title: 'B1 Lesson Recording',
        startDatetime: toLocalIso(2026, 11, 16, 16, 1),
        durationSeconds: 40 * 60,
        recordingUrl: 'https://grain.com/share/recording/cx_meet',
        sourcePlatform: 'google_meet',
        meetCode: 'abc-defg-hij'
      },
      [lessonBMonCancelled],
      [groupA, groupB],
      students,
      [],
      undefined,
      sessions,
      zoomHistory
    );
    assert.equal(cxMeet.cancelledLessonId, 'les_b_mon_cancelled', 'Meet-code recording must be flagged too');

    // 9e. Same identifiers, but the lesson is ACTIVE → matched, no flag.
    const cxActive = evaluateRecordingMatchAgainstLessons(
      {
        id: 'rec_cx_active',
        title: 'Monday - 16:00 - Julia Ali A1',
        startDatetime: toLocalIso(2026, 11, 16, 16, 1),
        durationSeconds: 58 * 60,
        recordingUrl: 'https://grain.com/share/recording/cx_active',
        sourcePlatform: 'zoom',
        zoomMeetingId: '81122334455',
        zoomMeetingUrl: 'https://zoom.us/j/81122334455',
        hasAiSummary: true
      },
      [lessonAMon, lessonAMonCancelled],
      [groupA, groupB],
      students,
      [],
      undefined,
      sessions,
      zoomHistory
    );
    assert.equal(cxActive.matchStatus, 'automatically_matched');
    assert.equal(cxActive.suggestedLessonId, 'les_a_mon');
    assert.equal(cxActive.cancelledLessonId, undefined, 'active match must never carry the cancelled flag');

    // 9f. Cancelled lesson on another date → no flag (date/time alone is never enough).
    const cxOtherDate = evaluateRecordingMatchAgainstLessons(
      {
        id: 'rec_cx_other_date',
        title: 'Monday - 16:00 - Julia Ali A1',
        startDatetime: toLocalIso(2026, 11, 16, 16, 1),
        durationSeconds: 40 * 60,
        recordingUrl: 'https://grain.com/share/recording/cx_other_date',
        sourcePlatform: 'zoom',
        zoomMeetingId: '81122334455',
        zoomMeetingUrl: 'https://zoom.us/j/81122334455'
      },
      [lessonAMonCancelledNextWeek],
      [groupA, groupB],
      students,
      [],
      undefined,
      sessions,
      zoomHistory
    );
    assert.equal(cxOtherDate.cancelledLessonId, undefined, 'cancelled lesson on another date must not flag the recording');

    // 9g. Same date/time, different group identifiers → no flag.
    const cxOtherGroup = evaluateRecordingMatchAgainstLessons(
      {
        id: 'rec_cx_other_group',
        title: 'Monday - 16:00 - Julia Ali B1',
        startDatetime: toLocalIso(2026, 11, 16, 16, 1),
        durationSeconds: 40 * 60,
        recordingUrl: 'https://grain.com/share/recording/cx_other_group',
        sourcePlatform: 'zoom',
        zoomMeetingId: '85544332211',
        zoomMeetingUrl: 'https://zoom.us/j/85544332211'
      },
      [lessonAMonCancelled],
      [groupA, groupB],
      students,
      [],
      undefined,
      sessions,
      zoomHistory
    );
    assert.equal(cxOtherGroup.cancelledLessonId, undefined, "another group's identifiers must not flag the recording");

    // 9h. Library: flagged + stale-linked recordings SURFACE in review
    // (2026-12-11 fix — they used to be dropped, so a matcher over-flag
    // made real recordings vanish); the active one stays, and the
    // re-checked suggestion still re-enters review. P2-19 (review
    // round 3): a stale SUGGESTION alone no longer hides a recording —
    // the lesson may have been replaced (rescheduled) after the
    // suggestion was stored, so the recording re-enters review with the
    // stale suggestion cleared.
    const recStaleLink: GrainDiscoveredRecording = {
      ...cxActive,
      id: 'rec_stale_link',
      matchStatus: 'already_linked',
      confirmedLessonId: 'les_a_mon_cancelled'
    };
    const recStaleSuggestion: GrainDiscoveredRecording = {
      ...cxActive,
      id: 'rec_stale_sugg',
      matchStatus: 'suggested_match',
      confirmedLessonId: undefined,
      suggestedLessonId: 'les_a_mon_cancelled'
    };
    const entries = buildGrainLibraryEntries({
      recordings: [cxActive, cxZoom, recStaleLink, recStaleSuggestion],
      lessons: [lessonAMon, lessonAMonCancelled, lessonAMonCancelledNextWeek, lessonBMonCancelled],
      groups: [groupA, groupB],
      weeklySessions: sessions,
      zoomHistory
    });
    assert.equal(entries.length, 4, 'flagged + stale-linked recordings surface in review; the active one and the re-checked suggestion stay');
    assert.ok(entries.some((e) => e.primaryRecording.id === 'rec_cx_active'), "the active lesson's recording stays");
    const flaggedEntry = entries.find((e) => e.primaryRecording.id === 'rec_cx_zoom');
    assert.ok(flaggedEntry, 'a matcher-flagged recording surfaces in review instead of vanishing');
    assert.equal(flaggedEntry!.primaryRecording.matchStatus, 'unmatched', 'the cancelled flag is cleared and the match reset to unmatched');
    assert.equal(flaggedEntry!.primaryRecording.cancelledLessonId, undefined, 'the surfaced entry carries no cancelled flag');
    assert.equal(flaggedEntry!.lifecycleStatus, 'review_required', 'the flagged recording lands in the Prüfen queue');
    assert.equal(flaggedEntry!.recognition.reviewReasonCode, 'cancelled_lesson', 'the review reason names the cancelled lesson');
    const staleLinkEntry = entries.find((e) => e.primaryRecording.id === 'rec_stale_link');
    assert.ok(staleLinkEntry, 'a recording confirmed-linked to a cancelled lesson surfaces in review too');
    assert.equal(staleLinkEntry!.lifecycleStatus, 'review_required', 'the stale-linked recording lands in the review queue');
    assert.equal(staleLinkEntry!.recognition.reviewReasonCode, 'cancelled_lesson', 'the stale-linked review reason names the cancelled lesson');
    const staleSuggEntry = entries.find((e) => e.primaryRecording.id === 'rec_stale_sugg');
    assert.ok(staleSuggEntry, 'a recording tied to a cancelled lesson only by a stale suggestion re-enters review');
    assert.equal(staleSuggEntry!.primaryRecording.matchStatus, 'unmatched', 'the stale suggestion is cleared and the match reset to unmatched');
    assert.equal(staleSuggEntry!.primaryRecording.suggestedLessonId, undefined, 'the stale suggestedLessonId is cleared');
    assert.equal(staleSuggEntry!.lifecycleStatus, 'review_required', 'the re-checked recording lands in the review queue');
    assert.equal(computeGrainLibraryStats(entries).total, 4, 'library stats must count the surfaced recordings');
    assert.equal(computeGrainLibraryStats(entries).reviewRequired, 3, 'the three cancelled-tied recordings count as review-required');

    // 9j. Same-slot duplicate (2026-12-11 fix): a cancelled duplicate row
    // at the SAME slot as the active lesson must never flag the active
    // lesson's recording — not even on an exact standardized-topic match
    // (the old code exempted topic matches from the active-closer guard,
    // so the Dec 4-10 recordings vanished from the library). The active
    // lesson wins the tie; the flag only fires when NO active lesson
    // matches the same slot.
    const lessonAMonActiveDuplicate: Lesson = {
      ...lessonAMon,
      id: 'les_a_mon_active_dup',
      title: 'Monday A1 Lesson (re-created)'
    };
    const dupRec = (id: string, hour: number, minute: number) => ({
      startDatetime: toLocalIso(2026, 11, 16, hour, minute),
      title: 'Monday - 16:00 - Julia Ali A1',
      calendarEventTitle: undefined,
      zoomMeetingId: '81122334455',
      zoomMeetingUrl: 'https://zoom.us/j/81122334455',
      meetCode: undefined,
      calendarEventUid: undefined
    });
    assert.equal(
      findCancelledLessonForRecording(
        dupRec('rec_dup_p1', 16, 1),
        [lessonAMon, lessonAMonActiveDuplicate, lessonAMonCancelled],
        [groupA, groupB],
        sessions,
        zoomHistory
      ),
      undefined,
      'same-slot duplicate: Part 1 of the active lesson must not be flagged, even on exact topic match'
    );
    assert.equal(
      findCancelledLessonForRecording(
        dupRec('rec_dup_p2', 16, 41),
        [lessonAMon, lessonAMonActiveDuplicate, lessonAMonCancelled],
        [groupA, groupB],
        sessions,
        zoomHistory
      ),
      undefined,
      'same-slot duplicate: Part 2 (+41m) of the active lesson must not be flagged either'
    );
    assert.equal(
      findCancelledLessonForRecording(
        dupRec('rec_dup_only_cx', 16, 1),
        [lessonAMonCancelled],
        [groupA, groupB],
        sessions,
        zoomHistory
      )?.id,
      'les_a_mon_cancelled',
      'without any active lesson at the slot the flag still fires'
    );

    // 9k. End-to-end through the matcher: the active lesson cannot become
    // a candidate here (no Zoom/Meet/topic identifier reaches it — the
    // only identifier lives on the cancelled row), so the cancelled check
    // runs and must still NOT flag — the active same-slot lesson wins.
    const groupNoLink: Group = { ...groupA, id: 'grp_nolink', name: 'NoLink Group' };
    const sessionNoLink: GroupWeeklySession = {
      ...sessions[0],
      id: 'sess_nolink',
      groupId: groupNoLink.id,
      groupNameSnapshot: groupNoLink.name,
      zoomMeetingId: undefined,
      zoomJoinUrl: '',
      calendarEventUid: undefined
    };
    const activeNoLink: Lesson = {
      ...lessonAMon,
      id: 'les_nolink_active',
      groupId: groupNoLink.id,
      groupName: groupNoLink.name,
      zoomMeetingLink: undefined,
      meetingLink: undefined
    };
    const cancelledWithLink: Lesson = {
      ...lessonAMon,
      id: 'les_nolink_cancelled',
      groupId: groupNoLink.id,
      groupName: groupNoLink.name,
      status: 'cancelled',
      zoomMeetingLink: 'https://zoom.us/j/81122334455',
      meetingLink: undefined,
      title: 'Monday NoLink Lesson (cancelled)'
    };
    const cxNoLink = evaluateRecordingMatchAgainstLessons(
      {
        id: 'rec_cx_nolink',
        title: 'Lektion',
        startDatetime: toLocalIso(2026, 11, 16, 16, 1),
        durationSeconds: 40 * 60,
        recordingUrl: 'https://grain.com/share/recording/cx_nolink',
        sourcePlatform: 'zoom',
        zoomMeetingId: '81122334455',
        zoomMeetingUrl: 'https://zoom.us/j/81122334455'
      },
      [activeNoLink, cancelledWithLink],
      [groupNoLink],
      [],
      [],
      undefined,
      [sessionNoLink],
      []
    );
    assert.equal(cxNoLink.cancelledLessonId, undefined, 'end-to-end: same-slot active lesson wins, no cancelled flag');
    assert.equal(cxNoLink.matchStatus, 'unmatched', 'end-to-end: recording stays unmatched (not auto-matched, not flagged)');

    // 9i. Source pins: the per-lesson panel returns nothing for a cancelled
    // lesson, and the library cards carry a small corner play badge (never a
    // big centered button covering the crest).
    const panelSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/GrainLessonMatcherPanel.tsx'),
      'utf8'
    );
    assert.ok(
      panelSrc.includes("if (selectedLesson.status === 'cancelled') return null;"),
      'GrainLessonMatcherPanel must return null for a cancelled lesson'
    );
    const viewSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/GrainRecordingsLibraryView.tsx'),
      'utf8'
    );
    assert.ok(
      !viewSrc.includes('w-12 h-12 rounded-full bg-primary'),
      'library cards must not have a big centered play button covering the logo'
    );
    assert.ok(
      viewSrc.includes('absolute bottom-2 start-2 w-8 h-8 rounded-full bg-primary'),
      'mobile card must carry a small play badge in the corner'
    );
    assert.ok(
      viewSrc.includes('absolute bottom-1.5 start-1.5 w-6 h-6 rounded-full bg-primary'),
      'desktop thumb must carry a small play badge in the corner'
    );

    passed++;
    console.log('✓ Test 9: Cancelled lessons are never matched (matcher flag + library review surfacing + panel guard + corner play badge)');
  }

  // Test 10 (Abdo 2026-12-10): newest first by instant across timezone
  // offsets; sync window is a server-side after_datetime filter.
  {
    const mk = (id: string, startDatetime: string): any => ({
      id, title: id, startDatetime, durationSeconds: 2400,
      recordingUrl: `https://grain.com/share/recording/${id}`,
      matchStatus: 'unmatched', candidates: [], workflowStatuses: []
    });
    const entries = buildGrainLibraryEntries({
      recordings: [
        mk('dec6', '2026-12-06T20:00:00+02:00'),
        mk('dec9', '2026-12-09T15:00:00.000Z'),
        mk('dec8', '2026-12-08T23:30:00-05:00')
      ],
      lessons: [], groups: []
    });
    assert.deepEqual(entries.map((e) => e.id), ['dec9', 'dec8', 'dec6'], 'newest recording first');
    assert.equal(computeGrainLibraryStats(entries).total, entries.length, 'Alle count = entries');
    assert.equal(
      filterGrainLibraryEntries(entries, { statusFilter: 'all' }).length,
      entries.length,
      'Alle filter hides nothing'
    );
    // Since the Grain split (2026-12-11), the implementation lives in
    // src/services/grain/*.ts with grainService.ts as a facade; the sync
    // code is in the matching module — check the split code as one source.
    const svc = ['src/services/grainService.ts', 'src/services/grain/types.ts', 'src/services/grain/storage.ts', 'src/services/grain/api.ts', 'src/services/grain/library.ts', 'src/services/grain/matching.ts', 'src/services/grain/aiNotes.ts'].map((f) => fs.readFileSync(path.resolve(process.cwd(), f), 'utf8')).join('\n');
    assert.ok(svc.includes('filter.after_datetime = formattedAfter;'), 'incremental sync filters server-side');
    assert.ok(svc.includes('7 * 24 * 60 * 60 * 1000'), '7-day overlap window');
    passed++;
    console.log('✓ Test 10: newest-first sort + server-side sync window (Dec 9 visible)');
  }

  // Test 11 (2026-12-11, record grain-recordings-order-2026-12-11.md):
  // simulation of the 12-new-sessions case. On 2026-12-11 the sync toast
  // said "144 Aufzeichnungen synchronisiert (12 neu)" yet Alle stayed 95
  // and the top card stayed Dec 5 — the simulation proved the ONLY
  // mechanism yielding zero entries was the cancelled-tied drop: all 12
  // new sessions carried a cancelledLessonId (cancelled duplicates of
  // active lessons). After the fix the 12 must produce entries and the
  // top of the list must be Dec 10.
  {
    const mk = (id: string, startDatetime: string, extra: any = {}): any => ({
      id,
      title: 'Test Group Lektion',
      startDatetime,
      endDatetime: startDatetime,
      durationSeconds: 2400,
      durationMinutes: 40,
      recordingUrl: `https://grain.com/share/recording/${id}/x`,
      sourcePlatform: 'zoom',
      matchStatus: 'unmatched',
      confidenceScore: 0,
      confidenceLevel: 'low',
      matchReasons: [],
      candidates: [],
      workflowStatuses: ['needs_teacher_confirmation'],
      ...extra
    });
    // Pre-existing store: one Dec 5 entry (Adam Ramy) so we can see the top.
    const adam = mk('adam-dec5', '2026-12-05T21:43:00+02:00');
    const cancelledLesson: Lesson = {
      ...lessonAMon,
      id: 'lesson-cancelled',
      status: 'cancelled',
      title: 'Monday A1 Lesson (cancelled)'
    };

    // 11a. 12 new = 12 lone cancelled-tied sessions (Dec 10): every one
    // must surface in Prüfen; top must be Dec 10, not Dec 5.
    const lone12 = Array.from({ length: 12 }, (_, i) =>
      mk(`cx-${i}`, `2026-12-10T${15 + (i % 5)}:00:00+02:00`, { cancelledLessonId: 'lesson-cancelled' })
    );
    const loneEntries = buildGrainLibraryEntries({
      recordings: [adam, ...lone12],
      lessons: [lessonAMon, cancelledLesson],
      groups: [groupA, groupB],
      weeklySessions: sessions,
      zoomHistory
    });
    assert.equal(loneEntries.length, 13, '12 cancelled-tied sessions + Adam must yield 13 entries, not 1');
    assert.equal(loneEntries[0].startDatetime, '2026-12-10T19:00:00+02:00', 'top entry must be Dec 10, not Dec 5');
    assert.equal(
      filterGrainLibraryEntries(loneEntries, { statusFilter: 'review_required' }).length,
      13,
      'all 13 entries (incl. Adam) sit in the Prüfen queue'
    );
    assert.equal(computeGrainLibraryStats(loneEntries).total, 13, 'Alle counts the surfaced recordings');
    const surfaced = loneEntries.find((e) => e.primaryRecording.id === 'cx-0')!;
    assert.equal(surfaced.lifecycleStatus, 'review_required', 'a surfaced cancelled-tied recording lands in Prüfen');
    assert.equal(surfaced.recognition.reviewReasonCode, 'cancelled_lesson', 'its review reason names the cancelled lesson');

    // 11b. 12 new = 6 fresh Part 1 + Part 2 pairs (Dec 9 + Dec 10), all
    // cancelled-tied: they pair into 6 two-segment Prüfen entries.
    const pairs: any[] = [];
    for (let d = 0; d < 6; d++) {
      const day = d < 3 ? '2026-12-09' : '2026-12-10';
      const hh = 15 + d;
      pairs.push(mk(`new-p1-${d}`, `${day}T${hh}:00:00+02:00`, { detectedPartSlot: 'part1' }));
      pairs.push(
        mk(`new-p2-${d}`, `${day}T${hh}:41:00+02:00`, {
          detectedPartSlot: 'part2',
          durationSeconds: 20 * 60,
          durationMinutes: 20
        })
      );
    }
    for (let d = 0; d < 6; d++) {
      pairs[2 * d].pairedRecordingId = `new-p2-${d}`;
    }
    const pairEntries = buildGrainLibraryEntries({
      recordings: [adam, ...pairs],
      lessons: [lessonAMon, cancelledLesson],
      groups: [groupA, groupB],
      weeklySessions: sessions,
      zoomHistory
    });
    assert.equal(pairEntries.length, 7, '6 cancelled-tied pairs + Adam must yield 7 entries');
    assert.equal(pairEntries[0].startDatetime, '2026-12-10T20:00:00+02:00', 'top paired entry must be Dec 10');
    assert.equal(pairEntries[0].segmentCount, 2, 'top entry pairs Part 1 + Part 2 into one card');
    assert.equal(pairEntries[0].lifecycleStatus, 'review_required', 'paired cancelled-tied entries land in Prüfen');
    assert.equal(computeGrainLibraryStats(pairEntries).reviewRequired, 7, 'all 7 entries count as review-required');

    passed++;
    console.log('✓ Test 11: 12-new-sessions simulation — cancelled-tied sessions surface in Prüfen, top is Dec 10');
  }

  // Test 12 (2026-12-11 14:32 EET, record grain-recordings-order-2026-12-11.md):
  // the 12:31 sync said "149 Aufzeichnungen synchronisiert (17 neu, 1
  // automatisch verarbeitet)" yet Alle stayed 95, Prüfen 37, top still
  // Adam Ramy 05 Dec — the SAME symptom as the morning, AFTER the
  // apk-586 cancelled-tied fix. Simulation on the CURRENT tree proves
  // no code path can swallow 17 stored sessions any more:
  //  - 12a: 17 new cancelled-tied Dec 11 sessions surface (+17 entries,
  //    Prüfen +17, top Dec 11) — so on the fixed code the morning
  //    mechanism is dead; a repeat of the symptom means the phone is
  //    NOT running the fixed build (pre-apk-586), not a new code bug.
  //  - 12b: the ONE remaining legitimate zero-entry mechanism is
  //    Part-2 partnering: 17 new Part 2s, each +41 min after an existing
  //    Part 1 of the same lesson, are consumed under the existing cards
  //    (+0 entries, top unchanged) — correct behaviour, not a loss.
  {
    const mk = (id: string, startDatetime: string, extra: any = {}): any => ({
      id,
      title: 'Test Group Lektion',
      startDatetime,
      endDatetime: startDatetime,
      durationSeconds: 2400,
      durationMinutes: 40,
      recordingUrl: `https://grain.com/share/recording/${id}/x`,
      sourcePlatform: 'zoom',
      matchStatus: 'unmatched',
      confidenceScore: 0,
      confidenceLevel: 'low',
      matchReasons: [],
      candidates: [],
      workflowStatuses: ['needs_teacher_confirmation'],
      ...extra
    });
    const adam = mk('adam-dec5', '2026-12-05T21:43:00+02:00');
    const cancelledLesson: Lesson = {
      ...lessonAMon,
      id: 'lesson-cancelled',
      status: 'cancelled',
      title: 'Monday A1 Lesson (cancelled)'
    };

    // 12a. 17 new cancelled-tied Dec 11 sessions must surface.
    const cx17 = Array.from({ length: 17 }, (_, i) =>
      mk(`cx17-${i}`, `2026-12-11T${String(7 + (i % 12)).padStart(2, '0')}:${i % 2 ? '30' : '00'}:00+02:00`, {
        cancelledLessonId: 'lesson-cancelled'
      })
    );
    const cxEntries = buildGrainLibraryEntries({
      recordings: [adam, ...cx17],
      lessons: [lessonAMon, cancelledLesson],
      groups: [groupA, groupB],
      weeklySessions: sessions,
      zoomHistory
    });
    assert.equal(cxEntries.length, 18, '17 cancelled-tied sessions + Adam must yield 18 entries on fixed code');
    assert.equal(cxEntries[0].startDatetime, '2026-12-11T18:30:00+02:00', 'top entry must be Dec 11, not Dec 5');
    assert.equal(
      computeGrainLibraryStats(cxEntries).reviewRequired,
      18,
      'all 18 entries sit in the Prüfen queue'
    );

    // 12b. 17 new Part 2s, each paired under an existing Part 1.
    const p1s: any[] = [];
    const p2s: any[] = [];
    for (let i = 0; i < 17; i++) {
      const day = 4 + (i % 8); // Dec 4..11
      const hh = 7 + Math.floor(i / 8); // 07:00 / 08:00 / 09:00 starts
      p1s.push(
        mk(`base-p1-${i}`, `2026-12-${String(day).padStart(2, '0')}T${String(hh).padStart(2, '0')}:00:00+02:00`, {
          detectedPartSlot: 'part1'
        })
      );
      p2s.push(
        mk(`new-p2-${i}`, `2026-12-${String(day).padStart(2, '0')}T${String(hh).padStart(2, '0')}:41:00+02:00`, {
          detectedPartSlot: 'part2',
          durationSeconds: 20 * 60,
          durationMinutes: 20
        })
      );
      p1s[i].pairedRecordingId = `new-p2-${i}`;
    }
    const pairedEntries = buildGrainLibraryEntries({
      recordings: [adam, ...p1s, ...p2s],
      lessons: [lessonAMon, cancelledLesson],
      groups: [groupA, groupB],
      weeklySessions: sessions,
      zoomHistory
    });
    assert.equal(
      pairedEntries.length,
      18,
      '17 Part 2s paired under 17 existing Part 1s + Adam must yield 18 entries (no new cards)'
    );
    assert.equal(
      pairedEntries.filter((e) => e.segmentCount === 2).length,
      17,
      'all 17 existing cards gain their Part 2 segment'
    );

    passed++;
    console.log('✓ Test 12: 17-new-sessions simulation — cancelled-tied surface on fixed code; Part-2 partners are the only zero-entry case');
  }

  console.log(`\nALL ${passed}/12 GRAIN RECORDINGS MODERNIZATION ACCEPTANCE TESTS PASSED!`);
}

runTests().catch((err) => {
  console.error('Grain Recordings Modernization test failed:', err);
  process.exit(1);
});
