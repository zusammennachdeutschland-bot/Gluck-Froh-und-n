/** Review23 round30 LESSONS/MONEY.
 * Leads: R29 partials — AI transfer cross-check let the balance/fee
 * amount (currency-adjacent) pass as the transfer amount and a
 * single-token sender name substring-match. Fresh: money-UI banner/
 * unpaid-singles/advance badge, lesson dedupe + cycle-collection
 * gate + effective-paid + missing-grades, finance today's-income/
 * settle-pending, homework follow-up window/dismissed stamps.
 * Variant must equal canonical; boolean/missing money is 0, never
 * paid/notice; archived/deleted = doesn't exist, deleted:'false'
 * is live; cycle collection on the last lesson only; offline
 * auto-paid unless explicitly unpaid; 0 never paid.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round30LessonsMoney20261221.test.ts
 * Deliberately NOT wired into package.json (collector wires). */
import assert from 'node:assert/strict';
import { validateAiTransferJson } from '../utils/transferMessageAiParser';
import { summarizeDueCyclesForBanner, selectUnpaidSingleLessons, getAdvanceBadgeInfo } from '../utils/moneyUi20261215';
import {
  deduplicateLessonsById, deduplicateLessonList, detectLostLessonSave,
  shouldShowLessonPaymentCollection, isLessonEffectivelyPaidForStudent,
  resolveEffectiveLessonPaid, findStudentsMissingGrades,
} from '../utils/lessonUtils';
import { calculateTodaysIncome, shouldSettlePendingCycleRecord } from '../services/financeService';
import {
  isHomeworkAssignmentWithinFollowUpWindow,
  markHomeworkFollowUpDismissed, isHomeworkFollowUpDismissed,
  HOMEWORK_FOLLOWUP_MAX_AGE_DAYS,
} from '../utils/homeworkFollowUpUtils';

let n = 0;
const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };
const deep = (a: any, b: any, m: string) => { assert.deepEqual(a, b, m); n++; };
const NOW = new Date(2026, 11, 21, 12, 0).getTime();

// 1. AI cross-check: balance/fee amount is not the transfer amount;
// sender name is whole words, one-word sender needs sender context.
// Real transfers (incl. balance == transfer, no-currency transfer
// amount, "من أحمد") still pass — confirmation card stays the guard.
const vfMsg = 'تم استلام مبلغ 300 جنيه من رقم 01000000001 المسجل بإسم أحمد محمد علي حسن على رقم محفظتك 01000000002. رصيدك الحالي: 1500.50 جنيه. رقم العملية: 012345678901';
const aiJson = (over: any = {}) => JSON.stringify({
  channel: 'vodafonecash', direction: 'inbound', amount: 300, currency: 'EGP',
  senderName: 'أحمد محمد علي حسن', senderPhone: '01000000001',
  walletNumber: '01000000002', reference: '012345678901',
  dateTime: '21-12-2026 11:42', ...over,
});
eq(validateAiTransferJson(aiJson(), 'VF-Cash', NOW, vfMsg)?.amount, 300, 'ai: real transfer passes');
eq(validateAiTransferJson(aiJson({ amount: 1500.5 }), 'VF-Cash', NOW, vfMsg), null,
  'ai: balance amount (رصيدك الحالي) is not the transfer amount');
eq(validateAiTransferJson(aiJson({ amount: 5 }), 'VF-Cash', NOW,
  vfMsg.replace('رصيدك الحالي: 1500.50 جنيه', 'رسوم العملية: 5 جنيه. رصيدك الحالي: 1500.50 جنيه')), null,
  'ai: fee amount (رسوم) is not the transfer amount');
eq(validateAiTransferJson(aiJson({ amount: 1500.5, senderName: 'Ahmed Mohamed' }), 'VF-Cash', NOW,
  'Received 300 EGP from Ahmed Mohamed phone 01000000001. Your balance is 1500.50 EGP. Ref 012345678901'), null,
  'ai EN: balance amount rejected');
eq(validateAiTransferJson(aiJson({ amount: 300 }), 'VF-Cash', NOW,
  vfMsg.replace('1500.50', '300'))?.amount, 300,
  'ai: balance coincidentally equal to transfer still passes');
eq(validateAiTransferJson(aiJson({ amount: 1500.5 }), 'VF-Cash', NOW,
  vfMsg.replace('مبلغ 300 جنيه', 'مبلغ 300')), null,
  'ai: no-currency transfer + balance currency, model picks balance');
eq(validateAiTransferJson(aiJson({ amount: 300 }), 'VF-Cash', NOW,
  vfMsg.replace('مبلغ 300 جنيه', 'مبلغ 300'))?.amount, 300,
  'ai: no-currency transfer amount still passes beside balance');
eq(validateAiTransferJson(aiJson({ senderName: 'محمد' }), 'VF-Cash', NOW, vfMsg), null,
  'ai: single-token sender from inside full name, no sender context');
eq(validateAiTransferJson(aiJson({ senderName: 'حمد' }), 'VF-Cash', NOW, vfMsg), null,
  'ai: sender substring inside a longer word');
eq(validateAiTransferJson(aiJson({ senderName: 'أحمد' }), 'VF-Cash', NOW,
  'تم استلام مبلغ 300 جنيه من أحمد رقم العملية 012345678901 من رقم 01000000001')?.senderName, 'أحمد',
  'ai: real one-word sender (من أحمد) passes');
eq(validateAiTransferJson(aiJson({ senderName: 'Ahmed' }), 'VF-Cash', NOW,
  'Received 300 EGP from Ahmed phone 01000000001. Ref 012345678901')?.senderName, 'Ahmed',
  'ai EN: real one-word sender (from Ahmed) passes');

// 2. Money-UI banner / unpaid singles / advance badge variant rows.
deep(summarizeDueCyclesForBanner([
  { id: 'c1', studentId: 's1', amountDue: '1,600', lessonIds: ['l1', 'l2'] },
  { id: ' c1 ', studentId: ' s1 ', amountDue: '١٦٠٠', lessonIds: [' l1 ', 'l2'] },
  { id: 'c2', studentId: 's2', amountDue: true, lessonIds: [] },
  { id: 7, studentId: 's3', amountDue: '٤٠٠', lessonIds: [] },
  { id: '7', studentId: 's3', amountDue: 400, lessonIds: [] },
] as any), { count: 2, total: 2000 },
  'banner: grouped/Arabic money counts, boolean is 0, padded/numeric dup cycle once');
{
  const base = { groups: [] as any, todayStr: '2026-12-21' };
  const lesson = (over: any = {}) => ({
    id: 'l1', studentId: 's1', status: 'completed', paymentStatus: 'pending',
    amountDue: 400, date: '2026-12-20', ...over,
  });
  deep(selectUnpaidSingleLessons({ ...base, lessons: [lesson()], payments: [
    { id: 'p1', studentId: 's1', status: 'paid', deleted: 'false', lessonIds: [' l1 '], amountPaid: 400 },
  ], students: [{ id: 's1', name: 'A' }] } as any).map((l: any) => l.id), [],
    'unpaid: deleted:false paid record settles its lesson (no double collect)');
  deep(selectUnpaidSingleLessons({ ...base, lessons: [lesson({ amountDue: '1,600', deleted: 'false' })],
    payments: [], students: [{ id: ' s1 ', name: 'A', deleted: 'false', archived: 'false' }] } as any)
    .map((l: any) => l.id), ['l1'],
    'unpaid: live deleted:false lesson + grouped due + live student listed');
  deep(selectUnpaidSingleLessons({ ...base, lessons: [lesson()], payments: [],
    students: [{ id: 's1', name: 'A', archived: 'true' }] } as any).map((l: any) => l.id), [],
    'unpaid: archived:true student does not exist');
  deep(selectUnpaidSingleLessons({ ...base, lessons: [lesson()], payments: [],
    students: [{ id: 's1', name: 'A', status: 'مؤرشف' }] } as any).map((l: any) => l.id), [],
    'unpaid: مؤرشف student does not exist');
  deep(selectUnpaidSingleLessons({ ...base, lessons: [lesson({ amountDue: true })], payments: [],
    students: [{ id: 's1', name: 'A' }] } as any).map((l: any) => l.id), [],
    'unpaid: boolean amountDue is 0, never a notice');
  deep(selectUnpaidSingleLessons({ ...base, lessons: [lesson(), lesson({ id: ' l1 ' })], payments: [],
    students: [{ id: 's1', name: 'A' }] } as any).map((l: any) => l.id), ['l1'],
    'unpaid: padded duplicate lesson listed once');
}
eq(getAdvanceBadgeInfo({ id: 's1', groupId: ' g1 ' } as any, ' s1 ', [
  { id: 'p1', studentId: 's1', groupId: 'g1', status: 'paid', paymentType: 'advance_payment', amountPaid: 1600, bundleSize: 4, lessonIds: [] },
] as any, [], undefined, [{ id: 'g1', pricePerSession: 400, sessionCount: 4 }] as any)
  .totalAdvanceLessons, 4, 'advance badge: padded student/group id finds the credit');

// 3. Lesson dedupe / cycle-collection gate / effective-paid / grades.
eq(deduplicateLessonsById([
  { id: ' l1 ', status: 'scheduled' }, { id: 'l1', status: 'completed' },
  { id: 123 as any, status: 'completed' }, { id: '123', status: 'scheduled' },
] as any).length, 2, 'dedupeById: padded/numeric id is one lesson');
{
  const out = deduplicateLessonList([
    { id: 'l1', deleted: 'false', date: '2026-12-20', status: 'completed', groupId: 'g1' },
    { id: 'l2', isDeleted: 'true', date: '2026-12-20', status: 'completed', groupId: 'g1' },
  ], []);
  deep(out.deduplicated.map((l: any) => l.id), ['l1', 'l2'], 'dedupeList: both rows kept, none duplicated');
  eq(out.deduplicated[0].deleted, 'false', 'dedupeList: deleted:false lesson stays active');
}
deep(detectLostLessonSave([{ id: ' l1 ', status: 'completed', report: {} }], 'l1'), [],
  'lost-save: padded id is the saved lesson');
eq(shouldShowLessonPaymentCollection({ isQuick: 'false' as any, currentSessionNumber: 2, cycleTotalSessions: 4 }),
  false, 'collection: isQuick:false mid-cycle shows nothing (last lesson only)');
eq(shouldShowLessonPaymentCollection({ isPerLessonGroup: 'false' as any, currentSessionNumber: 4, cycleTotalSessions: 4 }),
  true, 'collection: last cycle lesson shows');
eq(shouldShowLessonPaymentCollection({ currentSessionNumber: 2, cycleTotalSessions: true as any }),
  false, 'collection: boolean total is not a 1-lesson cycle');
eq(shouldShowLessonPaymentCollection({ currentSessionNumber: '٤' as any, cycleTotalSessions: '٤' as any }),
  true, 'collection: Arabic counts, last lesson');
eq(shouldShowLessonPaymentCollection({ currentSessionNumber: '٣' as any, cycleTotalSessions: '٤' as any }),
  false, 'collection: Arabic counts, mid-cycle');
eq(isLessonEffectivelyPaidForStudent(
  { deleted: 'false', type: 'offline', amountDue: 400, status: 'completed' }, 's1'), true,
  'effPaid: deleted:false offline lesson auto-paid');
eq(isLessonEffectivelyPaidForStudent(
  { paymentStatus: 'paid', amountPaid: '1,600', status: 'completed' }, 's1'), true,
  'effPaid: grouped amountPaid is money behind the paid stamp');
eq(isLessonEffectivelyPaidForStudent(
  { paymentStatus: 'paid', amountPaid: true, status: 'completed' }, 's1'), false,
  'effPaid: boolean amountPaid is 0 — paid-on-0 settles nothing');
eq(isLessonEffectivelyPaidForStudent(
  { type: 'offline', amountDue: '٤٠٠', status: 'completed' }, 's1'), true,
  'effPaid: Arabic amountDue is a price, offline auto-paid');
eq(isLessonEffectivelyPaidForStudent(
  { type: 'offline', amountDue: 400, status: 'completed',
    studentPayments: { ' s1 ': { status: 'pending' } } }, 's1'), false,
  'effPaid: padded-key explicit unpaid entry beats offline default');
eq(resolveEffectiveLessonPaid(
  { deleted: 'false', type: 'offline', paymentStatus: 'paid', amountPaid: '٤٠٠' } as any, [' s1 ', 's1'], true), true,
  'resolveEff: deleted:false + padded duplicate student id');
eq(resolveEffectiveLessonPaid(
  { paymentStatus: 'paid', amountPaid: true } as any, ['s1'], true), false,
  'resolveEff: boolean money is paid-on-0');
deep(findStudentsMissingGrades(
  [{ id: 's1', name: 'A' }, { id: ' s1 ', name: 'A' }, { id: 's2', name: 'B' }, { id: 's3', name: 'C' }],
  { s2: 'غائب' }, { s1: '٨' as any }, {}, {}), [{ studentId: 's3', studentName: 'C' }],
  'missingGrades: Arabic string grade recorded, غائب absent, padded dup once');

// 4. Finance today's income / settle-pending variant rows.
{
  const cairo = new Date(new Date().toLocaleString('en-US', { timeZone: 'Africa/Cairo' }));
  const iso = `${cairo.getFullYear()}-${String(cairo.getMonth() + 1).padStart(2, '0')}-${String(cairo.getDate()).padStart(2, '0')}`;
  eq(calculateTodaysIncome([
    { id: 't1', accountId: ' a1 ', type: 'income', amount: 300, date: iso },
    { id: ' t1 ', accountId: 'a1', type: 'income', amount: 300, date: iso },
    { id: 't2', accountId: 'a1', type: 'income', amount: true, date: iso },
    { id: 't3', accountId: 'a1', type: ' Income ', amount: '٢٠٠', date: iso, deleted: 'false' },
  ] as any, [{ id: 'a1', currency: 'EGP' }] as any), 500,
    'todayIncome: duplicate tx once, boolean 0, Arabic amount, deleted:false live');
}
eq(shouldSettlePendingCycleRecord(
  { studentId: ' s1 ', status: 'pending', lessonIds: [' l1 '] } as any,
  { studentId: 's1', lessonIds: ['l1'] }), true, 'settle: padded ids settle');
eq(shouldSettlePendingCycleRecord(
  { studentId: 's1', status: 'pending', deleted: 'true', lessonIds: ['l1'] } as any,
  { studentId: 's1', lessonIds: ['l1'] }), false, 'settle: deleted record never settles');
eq(shouldSettlePendingCycleRecord(
  { studentId: 's1', status: 'pending', lessonIds: [' virtual_l1 '] } as any,
  { studentId: 's1', lessonIds: ['virtual_l1'] }), false, 'settle: padded virtual id is not a real lesson');

// 5. Homework follow-up window / dismissed stamps.
{
  const old = Date.now() - 30 * 24 * 60 * 60 * 1000;
  eq(isHomeworkAssignmentWithinFollowUpWindow({ createdAt: old } as any, Date.now()), false,
    'hw window: epoch-ms old assignment ages out');
  eq(isHomeworkAssignmentWithinFollowUpWindow({ createdAt: String(old) } as any, Date.now()), false,
    'hw window: epoch-string old assignment ages out');
  eq(isHomeworkAssignmentWithinFollowUpWindow({ createdAt: { seconds: old / 1000 } } as any, Date.now()), false,
    'hw window: Firestore {seconds} old assignment ages out');
  eq(isHomeworkAssignmentWithinFollowUpWindow({ createdAt: new Date().toISOString() }, NaN), true,
    'hw window: NaN now does not hide everything');
  eq(isHomeworkAssignmentWithinFollowUpWindow({ createdAt: 'junk' } as any, Date.now()), true,
    'hw window: invalid createdAt stays visible (never hide on bad data)');
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
  };
  try {
    // Seed a numeric-string stamp under a padded key, then read.
    eq(HOMEWORK_FOLLOWUP_MAX_AGE_DAYS, 8, 'hw window: max age unchanged');
    markHomeworkFollowUpDismissed(' hw1 ');
    eq(isHomeworkFollowUpDismissed('hw1'), true, 'dismissed: padded id round-trips');
    const key = [...store.keys()][0];
    const parsed = JSON.parse(store.get(key)!);
    for (const k of Object.keys(parsed)) parsed[k] = String(parsed[k]);
    store.set(key, JSON.stringify(parsed));
    eq(isHomeworkFollowUpDismissed('hw1'), true, 'dismissed: numeric-string stamp still dismissed');
  } finally {
    delete (globalThis as any).localStorage;
  }
}

console.log(`review23Round30LessonsMoney: ${n} checks passed`);
