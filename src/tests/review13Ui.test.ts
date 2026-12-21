/**
 * Review 13 — Grain/portal/homework-UI/games/WhatsApp stream:
 * problems 25-34 and 55-67.
 *
 * Behavioural where a pure seam exists (unlink patch, matcher,
 * snapshot publisher, morning/group reminder builders, attempt
 * recorder, merge engine, report-row merge); source pins for React
 * wiring (sheet reset/scroll, busy guards, edit preservation,
 * keyboard rows, copy honesty, child card, timer reset).
 *
 * Run: npx tsx src/tests/review13Ui.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildGrainRecordingUnlinkPatch,
  evaluateRecordingMatchAgainstLessons,
  loadRemovedGrainLibraryIds,
  removeGrainRecordingFromLocalLibrary,
  restoreRemovedGrainLibraryEntries,
  saveDiscoveredGrainRecordings,
  loadDiscoveredGrainRecordings,
  applyGrainRemovedLibraryState,
  loadGrainRemovedLibraryState,
  __resetGrainGroupLearningForTesting
} from '../services/grainService';
import { mergeTeacherSettings } from '../services/sync/mergeEngine';
import {
  buildParentPortalSnapshotForStudent,
  collectStudentSnapshotMirrorIds
} from '../services/parentPortalSnapshotPublisher';
import {
  buildGroupReminderMessage,
  buildMorningReminderMessage,
  isNoHomeworkReminderText
} from '../utils/whatsappQueueUtils';
import { createTemplateAttemptRecorder } from '../shared/components/games/useTemplateGameQuestions';
import { mergeReportRows } from '../components/ReportsView';
import type { Group, Lesson, Student, TeacherProfile } from '../types';

(globalThis as any).__TEST_ENV__ = true;

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const student = { id: 'stu_r13', name: 'Test', groupId: 'grp_r13', status: 'active' } as Student;
const group = {
  id: 'grp_r13', name: 'Gruppe R13', grade: 'Grade 5', type: 'online',
  sessionCount: 4, startingSessionNumber: 1, paymentCycle: 'monthly', paymentModel: 'package'
} as unknown as Group;
const lesson = (over: Record<string, unknown>): Lesson =>
  ({
    id: 'les_r13', groupId: 'grp_r13', groupName: 'Gruppe R13', title: 'Lektion R13',
    date: '2026-12-04', time: '09:00', durationMinutes: 60, type: 'online',
    status: 'completed', ...over
  }) as unknown as Lesson;

// --- 25: restore survives sync (per-id LWW, not union) --------------------
check('25: restored recording is not re-removed by peer legacy list or older state', () => {
  __resetGrainGroupLearningForTesting();
  saveDiscoveredGrainRecordings([
    { id: 'rec_r13', title: 'T', startDatetime: '2026-12-04T09:00:00.000Z', recordingUrl: 'https://grain.com/share/rec_r13' } as any
  ]);
  removeGrainRecordingFromLocalLibrary('rec_r13');
  assert.deepEqual(loadRemovedGrainLibraryIds(), ['rec_r13']);
  const restored = restoreRemovedGrainLibraryEntries();
  assert.equal(restored.length, 1);
  assert.deepEqual(loadRemovedGrainLibraryIds(), []);
  // Peer still holds the old removal (legacy list = at 0; state = older at).
  applyGrainRemovedLibraryState({ rec_r13: { removed: true, at: 0 } });
  assert.deepEqual(loadRemovedGrainLibraryIds(), [], 'legacy peer list must not undo restore');
  const state = loadGrainRemovedLibraryState();
  assert.equal(state.rec_r13.removed, false);
  assert.ok(state.rec_r13.at > 0, 'restore carries a timestamp');
  // A NEWER re-delete from the peer still wins.
  applyGrainRemovedLibraryState({ rec_r13: { removed: true, at: state.rec_r13.at + 1000 } });
  assert.deepEqual(loadRemovedGrainLibraryIds(), ['rec_r13']);
  __resetGrainGroupLearningForTesting();
  saveDiscoveredGrainRecordings([]);
});

check('25: mergeTeacherSettings LWW-merges removal state, derives id list', () => {
  const base: any = { id: 'singleton_teacher_settings', profile: {}, updatedAt: 1000 };
  const local = { ...base, grainRemovedLibraryState: { rec_a: { removed: false, at: 5000 }, rec_b: { removed: true, at: 4000 } } };
  const incoming = { ...base, updatedAt: 2000, grainRemovedLibraryIds: ['rec_a', 'rec_b'] };
  const merged: any = mergeTeacherSettings(local, incoming);
  assert.equal(merged.grainRemovedLibraryState.rec_a.removed, false, 'restore beats legacy union');
  assert.deepEqual(merged.grainRemovedLibraryIds, ['rec_b']);
});

// --- 26: unlink per-field --------------------------------------------------
check('26: report-only link cleared even when lesson link differs; manual link kept', () => {
  const grainUrl = 'https://grain.com/share/recording/abc';
  const manual = 'https://www.youtube.com/watch?v=manual12345';
  const l = lesson({
    recordingLink: manual,
    report: { recordingLink: grainUrl },
    grainMeta: { recordingId: 'rec1', recordingUrl: grainUrl, workflowStatuses: [] }
  });
  const patch: any = buildGrainRecordingUnlinkPatch(l, 'rec1', grainUrl);
  assert.ok(patch);
  assert.equal(patch.report.recordingLink, '', 'portal reads report first — must clear');
  assert.equal(patch.recordingLink, undefined, 'manual lesson link untouched');
  assert.equal(patch.grainMeta.recordingId, '');
  // Converse: id match alone must not wipe a manual link.
  const l2 = lesson({
    recordingLink: manual,
    report: { recordingLink: manual },
    grainMeta: { recordingId: 'rec1', recordingUrl: grainUrl, workflowStatuses: [] }
  });
  const patch2: any = buildGrainRecordingUnlinkPatch(l2, 'rec1');
  assert.equal(patch2.recordingLink, undefined);
  assert.equal(patch2.report.recordingLink, manual);
  // Distinct part1/part2: unlinking part 1 must not touch part 2
  // (meta-URL tautology regression).
  const both = lesson({
    recordingLink: grainUrl,
    recordingLink2: 'https://grain.com/share/recording/def',
    report: { recordingLink: grainUrl, recordingLink2: 'https://grain.com/share/recording/def' },
    grainMeta: {
      recordingId: 'rec1', recordingUrl: grainUrl,
      recordingIdPart2: 'rec2', recordingUrlPart2: 'https://grain.com/share/recording/def',
      workflowStatuses: []
    }
  });
  const patch3: any = buildGrainRecordingUnlinkPatch(both, 'rec1');
  assert.equal(patch3.recordingLink, '');
  assert.equal(patch3.recordingLink2, undefined);
  assert.equal(patch3.grainMeta.recordingIdPart2, 'rec2');
});

// --- 27/28: matcher time formats + slot-scoped UID -------------------------
check('27: Arabic-numeral / p.m. / seconds lesson times match their recording', () => {
  for (const time of ['٣:٠٠ م', '3:00 p.m.', '15:00:30']) {
    const l = lesson({ id: `les_${time}`, date: '2026-12-04', time, zoomMeetingLink: 'https://zoom.us/j/12345678901' });
    const start = new Date(2026, 11, 4, 15, 0, 0);
    const ev = evaluateRecordingMatchAgainstLessons(
      {
        id: 'rec_t', title: 'Gruppe R13', startDatetime: start.toISOString(),
        durationSeconds: 3600, recordingUrl: 'https://grain.com/share/rec_t',
        sourcePlatform: 'zoom', zoomMeetingUrl: 'https://zoom.us/j/12345678901', participantNames: []
      },
      [l], [group], [student]
    );
    assert.equal(ev.candidates.length, 1, `time ${time} must produce a candidate`);
    assert.equal(ev.candidates[0].evidence.timeDeltaMinutes, 0, `time ${time} parses as 15:00`);
  }
});

check('28: calendar UID evidence only for the slot-owning lesson', () => {
  const date = '2026-12-04';
  const weekday = new Date(`${date}T12:00:00`).getDay();
  const a = lesson({ id: 'les_a', date, time: '09:00' });
  const b = lesson({ id: 'les_b', date, time: '11:00' });
  const start = new Date(2026, 11, 4, 11, 0, 0);
  const ev = evaluateRecordingMatchAgainstLessons(
    {
      id: 'rec_uid', title: 'German Lesson', startDatetime: start.toISOString(),
      durationSeconds: 3600, recordingUrl: 'https://grain.com/share/rec_uid',
      sourcePlatform: 'zoom', calendarEventUid: 'uid-slot-a', participantNames: []
    },
    [a, b], [group], [student], undefined, undefined,
    [{ id: 'ws_a', groupId: 'grp_r13', weekday, startTime: '09:00', calendarEventUid: 'uid-slot-a' } as any,
     { id: 'ws_b', groupId: 'grp_r13', weekday, startTime: '11:00', calendarEventUid: 'uid-slot-b' } as any]
  );
  assert.ok(
    !ev.candidates.some((c) => c.lessonId === 'les_b' && c.matchTier === 'calendar_uid'),
    'second lesson must not inherit first slot UID evidence'
  );
});

// --- 29/55/58: resolve sheet wiring ---------------------------------------
check('29/55/58: resolve sheet resets per entry, filters targets, sheets scroll', () => {
  const src = read('src/components/GrainRecordingActionSheets.tsx');
  assert.ok(src.includes('if (entryId !== lastEntryId)'), 'render-phase reset on entry change');
  // Stale pin updated: type/date are normalized first
  // (normalizeModeToken / normalizeDateToISO) so variant spellings
  // and DD/MM/YYYY cannot slip an offline/future lesson in — stronger.
  assert.ok(src.includes("normalizeModeToken(l.type) !== 'offline'"), 'offline lessons are not targets');
  assert.ok(src.includes("<= entry.dateYmd"), 'future lessons are not targets');
  assert.ok(src.includes('confirmOverwrite'), 'overwrite needs a second tap');
  assert.equal((src.match(/max-h-\[88dvh\] overflow-y-auto/g) || []).length >= 3, true, 'all sheets capped + scrollable');
});

// --- 30/60: portal dates + child identity ---------------------------------
check('30: date-only portal dates cannot shift a day east of Cairo', () => {
  const src = read('src/pages/ParentPortalPage.tsx');
  assert.ok(src.includes("timeZone: parsed.dateOnly ? 'UTC' : 'Africa/Cairo'"));
  assert.ok(src.includes('Date.UTC(y, m - 1, d, 12)'));
  assert.ok(!src.includes("`${value}T00:00:00`"), 'no local-midnight parse left');
  // Behavioural core of the same arithmetic:
  const d = new Date(Date.UTC(2026, 11, 4, 12));
  assert.equal(
    d.toLocaleDateString('en-GB', { day: 'numeric', timeZone: 'UTC' }),
    '4'
  );
});

check('60: child card (identity + switch) renders on every tab', () => {
  const src = read('src/pages/ParentPortalPage.tsx');
  const headerIdx = src.indexOf('{header}');
  const homeIdx = src.indexOf("{activeTab === 'home'");
  const cardIdx = src.indexOf('{childCard}', headerIdx);
  assert.ok(cardIdx > headerIdx && cardIdx < homeIdx, 'childCard outside the home-only block');
});

// --- 31/32: publisher eligibility + payments ------------------------------
check('31: DD/MM/YYYY future lesson does not publish early', () => {
  const future = new Date(Date.now() + 30 * 24 * 3600 * 1000);
  const dd = String(future.getDate()).padStart(2, '0');
  const mm = String(future.getMonth() + 1).padStart(2, '0');
  const l = lesson({
    date: `${dd}/${mm}/${future.getFullYear()}`,
    report: {
      arabicHomeworkRequired: 'Seite 5 Übung 2',
      studentAttendance: { stu_r13: 'present' }
    }
  });
  const snap: any = buildParentPortalSnapshotForStudent(student, group, [l], [group], []);
  assert.equal(snap.openHomework.length, 0, 'future homework must not publish');
  assert.equal(snap.attendance.present, 0);
});

check('32: zero and cancelled-lesson payments are not payment history', () => {
  const cancelled = lesson({
    id: 'les_cancelled', status: 'cancelled',
    report: { studentPayments: { stu_r13: { status: 'paid', amount: 500 } } }
  });
  const zeroReport = lesson({
    id: 'les_zero', date: '2026-12-03',
    report: { studentPayments: { stu_r13: { status: 'paid', amount: 0 } } }
  });
  const real = lesson({
    id: 'les_real', date: '2026-12-02',
    report: { studentPayments: { stu_r13: { status: 'paid', amount: 300 } } }
  });
  const payments: any[] = [
    { id: 'pay_zero', studentId: 'stu_r13', status: 'paid', amount: 0, amountPaid: 0, paidDate: '2026-12-05', lessonIds: [] },
    { id: 'pay_cancelled', studentId: 'stu_r13', status: 'paid', amount: 500, amountPaid: 500, paidDate: '2026-12-06', lessonIds: ['les_cancelled'] }
  ];
  const snap: any = buildParentPortalSnapshotForStudent(
    student, group, [cancelled, zeroReport, real], [group], [], payments
  );
  assert.deepEqual(snap.paymentHistory.map((e: any) => e.amount), [300]);
  assert.deepEqual(snap.lastPayment, { date: '2026-12-02', amount: 300 });
});

// --- 33: homework per-question timer --------------------------------------
check('33: question timer resets on advance (incl. same-index retry)', () => {
  const src = read('src/pages/HomeworkPlayerPage.tsx');
  const advance = src.slice(src.indexOf('const advanceToNextQuestion'));
  assert.ok(advance.slice(0, 600).includes('setQuestionStartMs(Date.now())'));
  assert.ok(src.includes('}, [phase, currentIdx, currentQuestion?.id]);'), 'effect reset kept');
});

// --- 34/66/67: games --------------------------------------------------------
check('34/66: mode switch clears wrong/retry; Next label uses active list', () => {
  const src = read('src/shared/components/LernstudioGameRunner.tsx');
  const sw = src.slice(src.indexOf('const switchGameMode'), src.indexOf('const handleNextQuestion'));
  for (const needle of ['setWrongItems([])', 'setRetryDeck(null)', 'setRetryDone(false)', 'retryCorrectIdsRef.current = new Set()']) {
    assert.ok(sw.includes(needle), `switchGameMode: ${needle}`);
  }
  assert.ok(src.includes('currentIndex + 1 < activeListLength ?'));
  assert.ok(!src.includes('currentIndex + 1 < items.length ?'));
});

check('67: attempt recorder dedupes non-consecutive repeats', () => {
  const rec = createTemplateAttemptRecorder();
  assert.equal(rec.record(false, 'q1'), true);
  assert.equal(rec.record(true, 'q2'), true);
  assert.equal(rec.record(true, 'q1'), false, 'repeat key ignored even non-consecutively');
  assert.equal(rec.accuracy(), 50);
  rec.reset();
  assert.equal(rec.record(true, 'q1'), true, 'reset clears seen keys');
});

// --- 56/57: library mirror eviction + delete guard -------------------------
check('56/57: mirror map evicts withdrawn; delete is busy-guarded', () => {
  const src = read('src/components/GrainRecordingsLibraryView.tsx');
  assert.ok(src.includes('else next.delete(id);'), 'withdrawn mirrors evicted on re-read');
  assert.ok(src.includes('if (deletingRef.current) return;'));
  assert.ok(src.includes('isBusy={isDeleting}'));
  const sheets = read('src/components/GrainRecordingActionSheets.tsx');
  assert.ok(sheets.includes('disabled={isBusy}'));
});

// --- 59: mirror prefetch ----------------------------------------------------
check('59: prefetch collects beyond 20 ids and loads in batches', () => {
  const lessons = Array.from({ length: 30 }, (_, i) =>
    lesson({
      id: `les_m${i}`,
      date: `2026-11-${String(i + 1).padStart(2, '0')}`,
      report: { recordingLink: `https://grain.com/share/rec_m${i}` },
      grainMeta: { recordingId: `rec_m${i}`, recordingUrl: `https://grain.com/share/rec_m${i}` }
    })
  );
  assert.equal(collectStudentSnapshotMirrorIds(student, lessons).length, 20, 'default cap unchanged');
  assert.equal(collectStudentSnapshotMirrorIds(student, lessons, 100).length, 30, 'older ids reachable');
  const src = read('src/services/parentPortalSnapshotPublisher.ts');
  assert.ok(src.includes('collectStudentSnapshotMirrorIds(student, lessons || [], 100)'));
  assert.ok(src.includes('if (complete >= 20) break;'));
});

// --- 61: morning/group reminder homework -----------------------------------
check('61: reminder never tells parents to solve "no homework"', () => {
  assert.equal(isNoHomeworkReminderText('لا يوجد واجب'), true);
  assert.equal(isNoHomeworkReminderText('Seite 5'), false);
  const profile = { displayName: 'Herr Test' } as unknown as TeacherProfile;
  const l = lesson({
    date: '2026-12-04', time: '09:00',
    report: { arabicHomeworkRequired: 'لا يوجد واجب', homeworkStatus: 'none' }
  });
  const msg = buildMorningReminderMessage(
    [{ student, lesson: l, group, meetingLink: '' } as any], profile
  );
  assert.ok(!msg.includes('حل الواجب'), 'no solve-homework line');
  assert.ok(!msg.includes('لا يوجد واجب'));
  const groupMsg = buildGroupReminderMessage(
    [{ student, lesson: l, group, meetingLink: '' } as any], profile,
    { previousHomework: 'لا يوجد واجب سابق' }
  );
  assert.ok(!groupMsg.includes('واجب الحصة السابقة'), 'group reminder omits placeholder homework');
  const realMsg = buildGroupReminderMessage(
    [{ student, lesson: l, group, meetingLink: '' } as any], profile,
    { previousHomework: 'Seite 5 Übung 2' }
  );
  assert.ok(realMsg.includes('Seite 5 Übung 2'), 'real homework still shown');
});

// --- 62/63: dispatch queue ---------------------------------------------------
check('62/63: edited message preserved per key; student rows are buttons', () => {
  const src = read('src/components/WhatsAppDispatchQueueModal.tsx');
  assert.ok(src.includes('editedByKeyRef'));
  assert.ok(src.includes('editedByKeyRef.current.set(editedMessageKey, e.target.value)'));
  assert.ok(src.includes('const saved = editedByKeyRef.current.get(editedMessageKey);'));
  assert.ok(!src.includes("setEditedPreviewText('');\n  }, [currentIndex, templateType, recipientTarget]);"));
  assert.ok(src.includes('aria-current={isCurrent'));
  assert.ok(src.includes('focus-visible:ring-2'));
});

// --- 64: reminder modal honesty ---------------------------------------------
check('64: copied only on clipboard success; wrong group link not saved', () => {
  const src = read('src/components/LessonReminderModal.tsx');
  assert.ok(src.includes('await navigator.clipboard.writeText(activeMessage)'));
  assert.ok(src.includes('Copy failed'));
  assert.ok(src.includes('const validLink = resolveGroupInviteLink(whatsAppGroupLinkInput.trim());'));
  assert.ok(src.includes('Nothing was saved'));
});

// --- 65: reports view ---------------------------------------------------------
check('65: deleted rows drop, history-only rows keep, load failure unfreezes', () => {
  const prev = [{ id: 'a' }, { id: 'b' }, { id: 'old' }];
  const merged = mergeReportRows(prev, [{ id: 'a' }], new Set(['a', 'b']));
  assert.deepEqual(merged.map((r) => r.id), ['a', 'old'], 'b deleted, old history kept');
  const src = read('src/components/ReportsView.tsx');
  assert.ok(src.includes('.catch(() => {'));
  assert.ok(src.includes('.finally(() => {'));
});

console.log(`\nreview13Ui: ${passed} checks passed`);
