/** Review23 round36 LESSONS/MONEY.
 * Fresh: dailyLessonUtils bare normToken (ملغاة shown today, مكتملة
 * never pending-past, أسبوعي recurrence, includeCancelled نعم);
 * missingStanding raw cancelled (deleted ملغاة restored); TOK35 maps
 * missing feminine/underscore forms (مدفوعة re-billed, غائبة billed
 * + read present, تم الدفع/غير_مدفوع/قيد التنفيذ, space/hyphen
 * spellings); utils AR maps missing أونلاين/حضوري (offline lesson
 * never auto-paid); StudentProfile scores raw absent; DataHealth
 * raw type; trash future/seconds stamps + مدفوعة status; WhatsApp
 * report hw نعم/لا + string/Arabic grades + padded map keys; AI
 * import type=أونلاين/per-lesson rejected -> offline/monthly.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round36LessonsMoney20261221.test.ts
 * Deliberately NOT wired into package.json (collector wires). */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getLessonsForDate, getPendingPastLessons } from '../utils/dailyLessonUtils';
import { findMissingStandingLessons } from '../utils/missingStandingLessons';
import { resolveReportGroupPayTargets, reportCollectedAmount } from '../components/ReportsView';
import { resolveHistoryAttendance } from '../components/SessionHistoryView';
import { summarizeTimelineLessons, summarizeQuickCompletePayments } from '../components/TodaysProgressTimeline';
import { searchPaymentIsPaid } from '../components/GlobalSearchModal';
import { isEffectivelyOfflineLesson } from '../utils/lessonUtils';
import { formatTrashDeletedAt, trashPaymentMoneyDisplay } from '../components/RecentlyDeletedModal';
import { buildQueueMessageForStudent } from '../utils/whatsappQueueUtils';
import { parseAiImportText } from '../utils/aiImportParser';

let n = 0;
const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };
const deep = (a: any, b: any, m: string) => { assert.deepEqual(a, b, m); n++; };
const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

const group: any = { id: 'g1', name: 'G', type: 'online', scheduleDays: ['Sunday'], scheduleTime: '10:00', schedules: [{ day: 'Sunday', time: '10:00' }] };

// --- 1. Daily lessons: ملغاة hidden + slot suppressed, مكتملة is
// pending-past, مجدولة explicit stays, includeCancelled نعم shows.
deep(getLessonsForDate('2026-12-20', [{ id: 'l1', groupId: 'g1', date: '2026-12-20', time: '10:00', status: 'ملغاة' }] as any, [group]).map((l: any) => l.id), [], 'daily ملغاة hidden, no projected resurrection');
eq(getLessonsForDate('2026-12-20', [{ id: 'l1', groupId: 'g1', date: '2026-12-20', time: '10:00', status: 'ملغاة' }] as any, [group], undefined, { includeCancelled: 'نعم' } as any).length, 1, 'daily includeCancelled نعم');
eq(getPendingPastLessons([{ id: 'l1', groupId: 'g1', date: '2026-12-19', time: '10:00', status: 'مجدولة' }, { id: 'l2', groupId: 'g1', date: '2026-12-19', time: '10:00', status: 'مكتملة' }] as any, '2026-12-20').length, 0, 'pending-past مكتملة twin resolves');
eq(getPendingPastLessons([{ id: 'l1', groupId: 'g1', date: '2026-12-19', time: '10:00', status: 'ملغاة' }] as any, '2026-12-20').length, 0, 'pending-past ملغاة never');

// --- 2. Missing standing: deleted ملغاة is handled, never restored.
deep(findMissingStandingLessons([group], [{ id: 'l_auto_g1_2026-12-20_1000', groupId: 'g1', date: '2026-12-20', time: '10:00', status: 'ملغاة', deleted: true }], { today: '2026-12-20', horizonDays: 0 }), [], 'deleted ملغاة not restored');
deep(findMissingStandingLessons([group], [{ id: 'l_auto_g1_2026-12-20_1000', groupId: 'g1', date: '2026-12-20', time: '10:00', status: 'canceled', deleted: 'نعم' }], { today: '2026-12-20', horizonDays: 0 }), [], 'deleted canceled not restored');

// --- 3. TOK35 feminine/underscore/space forms on money surfaces.
const lesson = (over: any = {}) => ({ id: 'l1', groupId: 'g1', date: '2026-12-20', status: 'completed', ...over });
const stu = (id: string) => ({ id, groupId: 'g1' });
deep(resolveReportGroupPayTargets(lesson({ studentPayments: { s1: { status: 'مدفوعة', amountPaid: 400 } } }) as any, [stu('s1')] as any, 400, null, '2026-12-21'), [], 'reports مدفوعة not re-billed');
deep(resolveReportGroupPayTargets(lesson({ studentPayments: { s1: { status: 'تم الدفع', amountPaid: 400 } } }) as any, [stu('s1')] as any, 400, null, '2026-12-21'), [], 'reports تم الدفع not re-billed');
deep(resolveReportGroupPayTargets(lesson({ studentPayments: { s1: { status: 'معفية' } } }) as any, [stu('s1')] as any, 400, null, '2026-12-21'), [], 'reports معفية not billed');
deep(resolveReportGroupPayTargets(lesson({ report: { studentAttendance: { s1: 'غائبة' } } }) as any, [stu('s1')] as any, 400, null, '2026-12-21'), [], 'reports غائبة not billed');
deep(resolveReportGroupPayTargets(lesson({ status: 'ملغي' }) as any, [stu('s1')] as any, 400, null, '2026-12-21'), [], 'reports ملغي bills nobody');
eq(reportCollectedAmount({ status: 'مدفوعة', amountDue: 400, discountAmount: 50 } as any), 350, 'collected مدفوعة fallback');
eq(reportCollectedAmount({ status: 'معفية', amountPaid: 400 } as any), 0, 'collected معفية not cash');
eq(resolveHistoryAttendance({ status: 'مكتمل', report: { attendanceStatus: 'غائبة' } } as any), 'absent', 'history غائبة not present');
eq(resolveHistoryAttendance({ status: 'تمت', report: { attendanceStatus: 'حاضرة' } } as any), 'present', 'history تمت/حاضرة');
eq(resolveHistoryAttendance({ status: 'مكتملة', report: { attendanceStatus: 'متأخرة' } } as any), 'late', 'history متأخرة');
const tl = summarizeTimelineLessons([
  { id: 'a', status: 'مكتمل', time: '10:00' },
  { id: 'b', status: 'ملغي', time: '11:00' },
  { id: 'c', status: 'قيد التنفيذ', time: '12:00' },
  { id: 'd', status: 'in progress', time: '13:00' },
] as any, 600);
eq(tl.completedCount, 1, 'timeline مكتمل');
eq(tl.cancelledCount, 1, 'timeline ملغي');
eq(tl.activeCount, 2, 'timeline قيد التنفيذ + in progress');
deep(summarizeQuickCompletePayments({ s1: { status: 'مدفوعة', amount: 400 } }), { paymentStatus: 'paid', amountPaid: 400 }, 'quick مدفوعة paid');
eq(searchPaymentIsPaid({ status: 'تم الدفع' }), true, 'search تم الدفع paid');
eq(searchPaymentIsPaid({ status: 'غير_مدفوع' }), false, 'search غير_مدفوع not paid');

// --- 4. Utils offline: حضوري lesson/group is offline (auto-paid
// basis), أونلاين is not.
eq(isEffectivelyOfflineLesson({ type: 'حضوري' }, null), true, 'offline حضوري lesson');
eq(isEffectivelyOfflineLesson({ type: 'online', groupId: 'g1' }, { type: 'حضوري' }), true, 'offline حضوري group');
eq(isEffectivelyOfflineLesson({ type: 'أونلاين' }, null), false, 'online أونلاين not offline');

// --- 5. Trash stamps/status: future poison unknown, seconds-epoch
// real date, مدفوعة canonical, boolean money never 1.
eq(formatTrashDeletedAt(Date.parse('2999-01-01T00:00:00Z'), 'unknown'), 'unknown', 'trash future stamp unknown');
eq(formatTrashDeletedAt('2999-01-01', 'unknown'), 'unknown', 'trash future string unknown');
eq(formatTrashDeletedAt(1766000000, 'unknown').includes('1970'), false, 'trash seconds-epoch not 1970');
eq(trashPaymentMoneyDisplay({ status: 'مدفوعة', amountPaid: 400, amountDue: 400 }).status, 'paid', 'trash مدفوعة canonical');
eq(trashPaymentMoneyDisplay({ status: 'paid', amountPaid: true, amountDue: true }).paid, 0, 'trash boolean never 1 EGP');

// --- 6. WhatsApp report: hw نعم + Arabic/string grades + padded keys.
const msg = buildQueueMessageForStudent(
  { id: 's1', name: 'Judy', groupId: 'g1' } as any,
  { id: 'l1', groupId: 'g1', date: '2026-12-20', time: '10:00', status: 'completed', report: {
    studentAttendance: { ' s1 ': 'حاضرة' }, studentHomeworkDone: { ' s1 ': 'نعم' },
    studentDictationGrade: { ' s1 ': '٨' }, studentExamGrade: { s1: '9' },
    topicCovered: 'Wohnen', homeworkTitle: 'Seite 5',
  } } as any,
  { name: 'Abdo' } as any, { templateType: 'standard' } as any);
eq(msg.includes('الواجب السابق'), true, 'whatsapp hw نعم shown');
eq(msg.includes('8/10'), true, 'whatsapp Arabic grade ٨ shown');
eq(msg.includes('9/10'), true, 'whatsapp string grade shown');
const msgNo = buildQueueMessageForStudent(
  { id: 's1', name: 'Judy', groupId: 'g1' } as any,
  { id: 'l1', groupId: 'g1', date: '2026-12-20', time: '10:00', status: 'completed', report: {
    studentAttendance: { s1: 'غائبة' }, studentHomeworkDone: { s1: 'لا' }, topicCovered: 'Wohnen',
  } } as any,
  { name: 'Abdo' } as any, { templateType: 'standard' } as any);
eq(msgNo.includes('غياب عن الحصة'), true, 'whatsapp غائبة absent warning');

// --- 7. AI import: أونلاين + per-lesson + حضوري/باقة canonical.
const imp = parseAiImportText('[GROUP]\nname=Test\ngrade=Grade 5\ntype=أونلاين\npayment_type=per-lesson\npayment_amount=400\nzoom_link=https://zoom.us/j/123456789\nschedule=Sunday@10:00\n[STUDENTS]\nAhmed|01001234567');
eq(imp.groups[0]?.group.type, 'online', 'import أونلاين online');
eq(imp.groups[0]?.group.payment_type, 'per_lesson', 'import per-lesson');
eq(imp.isValid, true, 'import أونلاين/per-lesson valid');
const imp2 = parseAiImportText('[GROUP]\nname=Test\ngrade=Grade 5\ntype=حضوري\npayment_type=باقة\npayment_amount=1600\naddress=Cairo\nschedule=Sunday@10:00\n[STUDENTS]\nAhmed|01001234567');
eq(imp2.groups[0]?.group.type, 'offline', 'import حضوري offline');
eq(imp2.groups[0]?.group.payment_type, 'monthly', 'import باقة monthly');

// --- 8. JSX-only raw compares gone (scores absent, data-health type,
// Arabic report hw).
eq(/attendanceStatus === 'absent'/.test(src('components/StudentProfileModal.tsx')), false, 'profile scores raw absent gone');
eq(/g\.type === 'online'/.test(src('components/DataHealthCenterModal.tsx')), false, 'data-health raw type gone');
eq(src('components/ArabicParentReportModal.tsx').includes('hwDoneRaw36'), true, 'arabic report hw نعم normalized');

console.log(`review23Round36LessonsMoney: ${n} assertions passed`);
