/** Review23 round37 LESSONS/MONEY.
 * Fresh: ة->ه / hamza-less / definite-article / Egyptian orthographic
 * tokens (مدفوعه re-billed, ملغاه shown+billed, غايبة billed,
 * متاخر unrecorded, حضوريه/in-person never auto-paid basis,
 * عن بعد/remote read offline); unpaid/waived/غير مدفوعة/لم يدفع;
 * ArabicParentReport hw completion raw نعم/لا + lexical 9:00>10:00
 * + padded keys (and its TS2322 lead); timeUtils booked slots raw
 * deleted/cancelled; nameUtils duplicate raw deleted/archived;
 * StudentsView hw نعم + padded map keys + duplicate lesson rows;
 * LessonControl/StudentProfile hw نعم read as none/not-done;
 * dock/sidebar due badge Number(amountDue) boolean=1/Arabic=0/dup ids.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round37LessonsMoney20261221.test.ts
 * Deliberately NOT wired into package.json (collector wires). */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolveReportGroupPayTargets, reportCollectedAmount } from '../components/ReportsView';
import { isEffectivelyOfflineLesson, isEffectivelyOnlineLesson, calculateOverallAttendance, resolveStudentReportAttendance, resolvePreviousHomeworkStatusText } from '../utils/lessonUtils';
import { getLessonsForDate, getPendingPastLessons } from '../utils/dailyLessonUtils';
import { searchPaymentIsPaid } from '../components/GlobalSearchModal';
import { getBookedSlotsForDate } from '../utils/timeUtils';
import { findDuplicateStudentByName } from '../utils/nameUtils';
import { computeStudentListStats } from '../components/StudentsView';

let n = 0;
const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };
const deep = (a: any, b: any, m: string) => { assert.deepEqual(a, b, m); n++; };
const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const stu = (id: string) => ({ id, groupId: 'g1' } as any);
const lesson = (o: any = {}) => ({ id: 'l1', groupId: 'g1', date: '2026-12-20', status: 'completed', ...o } as any);
const group: any = { id: 'g1', type: 'online', scheduleDays: ['Sunday'], scheduleTime: '10:00', schedules: [{ day: 'Sunday', time: '10:00' }] };

// --- 1. Orthographic payment tokens: paid/exempted never re-billed,
// unpaid never read paid, partial-full tops up nothing.
for (const s of ['مدفوعه', 'المدفوع', 'paid_off', 'معفاه', 'المعفي', 'waived'])
  deep(resolveReportGroupPayTargets(lesson({ studentPayments: { s1: { status: s, amountPaid: 400 } } }), [stu('s1')], 400, null, '2026-12-21'), [], `payTargets ${s} settled`);
for (const s of ['unpaid', 'غير مدفوعة', 'لم يدفع', 'غير_مدفوعة'])
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} not paid`);
eq(searchPaymentIsPaid({ status: 'مدفوعه' }), true, 'search مدفوعه paid');
eq(reportCollectedAmount({ status: 'معفاه', amountPaid: 400 } as any), 0, 'collected معفاه not cash');
deep(resolveReportGroupPayTargets(lesson({ studentPayments: { s1: { status: 'جزئياً', amountPaid: 400 } } }), [stu('s1')], 400, null, '2026-12-21'), [], 'partial جزئياً full paid no top-up');
deep(resolveReportGroupPayTargets(lesson({ report: { studentAttendance: { s1: 'غايبة' } } }), [stu('s1')], 400, null, '2026-12-21'), [], 'غايبة absent not billed');

// --- 2. Orthographic lesson status: cancelled hidden/never pending/
// bills nobody; completed never pending-past.
for (const s of ['ملغاه', 'الملغاة', 'اتلغت']) {
  deep(getLessonsForDate('2026-12-20', [{ id: 'l1', groupId: 'g1', date: '2026-12-20', time: '10:00', status: s } as any], [group]).map((l: any) => l.id), [], `daily ${s} hidden`);
  eq(getPendingPastLessons([{ id: 'l1', groupId: 'g1', date: '2026-12-19', time: '10:00', status: s } as any], '2026-12-20').length, 0, `pendingPast ${s} never`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['مكتمله', 'انتهت', 'منتهية', 'خلصت', 'finished'])
  eq(getPendingPastLessons([{ id: 'l1', groupId: 'g1', date: '2026-12-19', time: '10:00', status: s } as any], '2026-12-20').length, 0, `pendingPast ${s} done`);

// --- 3. Type tokens: offline spellings auto-paid basis, online
// spellings never offline.
for (const t of ['حضوريه', 'وجها لوجه', 'in-person', 'in_person', 'onsite', 'face_to_face', 'حضور شخصي'])
  eq(isEffectivelyOfflineLesson({ type: t }, null), true, `offline ${t}`);
for (const t of ['عن بعد', 'remote', 'virtual', 'اونلاين'])
  eq(isEffectivelyOnlineLesson({ type: t }, null), true, `online ${t}`);
eq(isEffectivelyOfflineLesson({ type: 'عن بعد' }, null), false, 'عن بعد not offline');

// --- 4. Attendance orthography.
eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: 'غايبة' } } }), {}, null, true), 'absent', 'att غايبة');
eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: 'متاخر' } } }), {}, null, true), 'late', 'att متاخر');
eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: 'حاضره' } } }), {}, null, true), 'present', 'att حاضره');
eq(calculateOverallAttendance([lesson({ report: { studentAttendance: { s1: 'غايب' } } })], [stu('s1')]).absentCount, 1, 'overall غايب');

// --- 5. Booked slots: ملغاة/deleted variants never block, live
// deleted:'false' blocks, archived-group lesson never blocks.
const slot = (o: any) => getBookedSlotsForDate('2026-12-20', [{ id: 'l1', groupId: 'g1', date: '2026-12-20', time: '10:00', durationMinutes: 60, status: 'scheduled', ...o } as any], [group]).length;
eq(slot({ status: 'ملغاه' }), 0, 'booked ملغاه free');
eq(slot({ deleted: 'نعم' }), 0, 'booked deleted نعم free');
eq(slot({ deleted: 'false' }), 1, 'booked deleted:false live blocks');
eq(slot({ isDeleted: true }), 0, 'booked isDeleted free');
eq(getBookedSlotsForDate('2026-12-20', [{ id: 'l1', groupId: 'g1', date: '2026-12-20', time: '10:00', durationMinutes: 60, status: 'scheduled' } as any], [{ ...group, status: 'مؤرشف' }]).length, 0, 'booked archived-group free');
eq(getBookedSlotsForDate('2026-12-20', [{ id: 'l1', groupId: 'g1', date: '2026-12-20', time: '10:00', durationMinutes: 60, status: 'scheduled' } as any], [{ ...group, deleted: 'false' }]).length, 1, 'booked live-group blocks');

// --- 6. Duplicate-name guard: live deleted:'false' is a duplicate,
// archived مؤرشف / archived:'نعم' is not.
eq(findDuplicateStudentByName([{ id: 's1', name: 'Judy', deleted: 'false' } as any], 'Judy')?.id, 's1', 'dup live deleted:false');
eq(findDuplicateStudentByName([{ id: 's1', name: 'Judy', status: 'مؤرشف' } as any], 'Judy'), undefined, 'dup مؤرشف ignored');
eq(findDuplicateStudentByName([{ id: 's1', name: 'Judy', archived: 'نعم' } as any], 'Judy'), undefined, 'dup archived نعم ignored');
eq(findDuplicateStudentByName([{ id: 's1', name: 'Judy', deleted: 'نعم' } as any], 'Judy'), undefined, 'dup deleted نعم ignored');

// --- 7. StudentsView stats: hw نعم/لا, padded keys, dup lesson row.
const stats = computeStudentListStats([stu('s1')], [
  lesson({ id: 'l1', report: { studentAttendance: { ' s1 ': 'حاضره' }, studentHomeworkDone: { ' s1 ': 'نعم' }, studentDictationGrade: { ' s1 ': '٨' } } }),
  lesson({ id: 'l1', report: { studentAttendance: { s1: 'غايبة' }, studentHomeworkDone: { s1: 'لا' } } }),
  lesson({ id: 'l2', date: '2026-12-13', report: { studentAttendance: { s1: 'present' }, studentHomeworkDone: { s1: 'لا' } } }),
]);
eq(stats.get('s1')?.homeworkRate, 50, 'stats hw نعم/لا + dup row once');
eq(stats.get('s1')?.attendanceRate, 100, 'stats att حاضره padded key');
eq(stats.get('s1')?.avgDictation, 8, 'stats grade padded key');

// --- 8. Homework text tokens.
eq(resolvePreviousHomeworkStatusText('تم' as any, 'ar').includes('تم الحل'), true, 'hw تم done');
eq(resolvePreviousHomeworkStatusText('لم يتم' as any, 'ar').includes('لم يتم'), true, 'hw لم يتم not done');

// --- 9. JSX-only surfaces normalized (source pins).
eq(src('components/ArabicParentReportModal.tsx').includes('hwTok37'), true, 'arabic report hw completion normalized+padded+time');
eq(/let v = l\.report\?\.studentHomeworkDone/.test(src('components/ArabicParentReportModal.tsx')), false, 'arabic report raw hw loop gone (TS2322 lead)');
eq(src('components/LessonControlModal.tsx').includes('hwTok37'), true, 'lesson control hw نعم');
eq(src('components/StudentProfileModal.tsx').includes('hwTok37'), true, 'profile hw نعم');
eq(/(?<![A-Za-z])Number\(c\.amountDue\)/.test(src('components/BottomNav.tsx')), false, 'dock due boolean/Arabic money');
eq(/(?<![A-Za-z])Number\(c\.amountDue\)/.test(src('components/desktop/DesktopSidebar.tsx')), false, 'sidebar due boolean/Arabic money');

console.log(`review23Round37LessonsMoney: ${n} assertions passed`);
