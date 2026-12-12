import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  applyCycleExemptionToLesson,
  deriveGroupLessonPaymentStatus,
  computePaymentRemainingBalance
} from '../context/AppContext';
import {
  selectDueCycleForQuickPay,
  calculateDuePaymentCycles,
  getStudentAdvanceLessonCredits,
  removeStudentPaymentFromLessons,
  getStudentCyclePricing
} from '../utils/paymentUtils';
import {
  resolveFinanceAccountId,
  calculateAccountPerformance
} from '../services/financeService';
import type { FinanceAccount, FinanceTransaction, Group, Lesson, PaymentRecord, Student } from '../types';

// Ninth-pass fixes N9-F1, N9-F2, N9-F3, N9-F5, N9-F6, N9-F7, N9-F8, N9-F11, N9-F12.
// Pure-helper behaviour is asserted directly; callback wiring is pinned by
// source assertions (the established pattern in cyclePaymentFixes.test.ts /
// fifthPassW1Finance.test.ts — the useCallbacks themselves are not
// mounted). Run with:
//   npx tsx src/tests/ninthFFinance.test.ts

console.log('--- Running Ninth-Pass Finance Tests (N9-F1/F2/F3/F5/F6/F7/F8/F11/F12) ---');

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function read(rel: string): string {
  return readFileSync(join(root, rel), 'utf8');
}

function check(name: string, fn: () => void): void {
  fn();
  process.stdout.write(`✓ ${name}\n`);
}

/** Body of one AppContext useCallback, from its `const name` to the next top-level `const <name> = useCallback`. */
/** Body of one finance-domain impl, from its `export function nameImpl` to the next impl. */
function fnBody(src: string, name: string, nextName: string): string {
  const start = src.indexOf(`export function ${name}Impl(`);
  assert.ok(start >= 0, `${name} must exist`);
  const end = src.indexOf(`export function ${nextName}Impl(`, start);
  assert.ok(end > start, `${nextName} must follow ${name}`);
  return src.slice(start, end);
}

/** One function body (brace-matched) starting at the given marker. */
function extractFunction(src: string, startMarker: string): string {
  const start = src.indexOf(startMarker);
  assert.ok(start >= 0, `marker not found: ${startMarker}`);
  const brace = src.indexOf('{', start);
  assert.ok(brace >= 0, `no opening brace after: ${startMarker}`);
  let depth = 0;
  for (let i = brace; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') {
      depth--;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error(`unbalanced braces after ${startMarker}`);
}

// Since the AppContext split (2026-12-11), the finance handlers live in
// src/context/domains/finance.ts with AppContext.tsx as a thin wrapper root.
const appCtx = read('src/context/domains/finance.ts');
const appCtxRoot = read('src/context/AppContext.tsx');

// ---------------------------------------------------------------- N9-F1
const f1Group: Group = {
  id: 'grp_f1',
  name: 'F1 Group',
  paymentCycle: 'monthly',
  monthlyPackagePrice: 1200,
  sessionCount: 4
} as Group;
const f1StudentA = { id: 'stu_f1_a', name: 'Aya', groupId: 'grp_f1', status: 'active' } as Student;
const f1StudentB = { id: 'stu_f1_b', name: 'Bilal', groupId: 'grp_f1', status: 'active' } as Student;

const f1GroupLesson = (id: string, sessionNumber: number, date: string): Lesson => ({
  id,
  groupId: 'grp_f1',
  groupName: 'F1 Group',
  title: 'F1 Group Lektion',
  date,
  time: '09:00',
  sessionNumber,
  totalSessionsInPackage: 4,
  type: 'online',
  status: 'completed',
  paymentStatus: 'partial',
  amountDue: 600,
  amountPaid: 600,
  studentPayments: {
    stu_f1_a: { studentId: 'stu_f1_a', paymentStatus: 'paid', amountPaid: 600, amountDue: 600 },
    stu_f1_b: { studentId: 'stu_f1_b', paymentStatus: 'pending', amountPaid: 0, amountDue: 600 }
  },
  report: {
    paymentStatus: 'partial',
    amountPaid: 600,
    studentPayments: {
      stu_f1_a: { status: 'paid', amount: 600 },
      stu_f1_b: { status: 'pending', amount: 0 }
    }
  }
} as unknown as Lesson);

check('N9-F1: exempting one student of a group lesson exempts ONLY that student', () => {
  const lesson = f1GroupLesson('les_f1_1', 1, '2026-12-01');
  const out = applyCycleExemptionToLesson(lesson, 'stu_f1_a', ['stu_f1_a', 'stu_f1_b']);
  const aEntry: any = (out.studentPayments as any)?.stu_f1_a;
  const bEntry: any = (out.studentPayments as any)?.stu_f1_b;
  assert.equal(aEntry?.paymentStatus, 'exempted', 'target entry is exempted');
  assert.equal(aEntry?.amountPaid, 0, 'target entry amount is zeroed');
  assert.equal(aEntry?.amountDue, 0, 'target entry due is zeroed');
  assert.equal(bEntry?.paymentStatus, 'pending', 'other student entry is untouched');
  assert.equal(bEntry?.amountDue, 600, 'other student still owes their share');
  // The lesson-level amounts are NEVER zeroed for a shared lesson —
  // that was the bug (the whole lesson read exempted/0 for everyone).
  assert.equal(out.amountDue, 600, 'lesson-level amountDue survives');
  assert.equal(out.amountPaid, 600, 'lesson-level amountPaid survives');
  // One settled (exempted) + one pending => partial, not exempted.
  assert.equal(out.paymentStatus, 'partial');
  assert.equal(deriveGroupLessonPaymentStatus(out.studentPayments as any, ['stu_f1_a', 'stu_f1_b']), 'partial');
});

check('N9-F1: the other student still owes the cycle after the exemption', () => {
  const lessons = [1, 2, 3, 4].map((n) =>
    applyCycleExemptionToLesson(
      f1GroupLesson(`les_f1_${n}`, n, `2026-12-0${n}`),
      'stu_f1_a',
      ['stu_f1_a', 'stu_f1_b']
    )
  );
  // No payment records at all: B's four lessons must still form a due cycle.
  const cycles = calculateDuePaymentCycles([f1StudentB], [f1Group], lessons, []);
  assert.equal(cycles.length, 1, 'B still has exactly one due cycle');
  assert.equal(cycles[0].amountDue, 1200, 'B still owes the full cycle price');
  assert.deepEqual([...cycles[0].lessonIds].sort(), ['les_f1_1', 'les_f1_2', 'les_f1_3', 'les_f1_4']);
  // And A owes nothing for those lessons.
  const cyclesA = calculateDuePaymentCycles([f1StudentA], [f1Group], lessons, []);
  assert.equal(cyclesA.length, 0, 'exempted student has no due cycle for those lessons');
});

check('N9-F1: a solo lesson is still exempted wholesale', () => {
  const solo = {
    id: 'les_f1_solo',
    studentId: 'stu_f1_solo',
    studentName: 'Solo',
    title: 'Solo Lektion',
    date: '2026-12-01',
    time: '09:00',
    type: 'online',
    status: 'completed',
    paymentStatus: 'paid',
    amountDue: 600,
    amountPaid: 600,
    studentPayments: {
      stu_f1_solo: { studentId: 'stu_f1_solo', paymentStatus: 'paid', amountPaid: 600, amountDue: 600 }
    },
    report: {
      paymentStatus: 'paid',
      amountPaid: 600,
      studentPayments: { stu_f1_solo: { status: 'paid', amount: 600 } }
    }
  } as unknown as Lesson;
  const out = applyCycleExemptionToLesson(solo, 'stu_f1_solo', ['stu_f1_solo']);
  assert.equal(out.paymentStatus, 'exempted');
  assert.equal(out.amountDue, 0);
  assert.equal(out.amountPaid, 0);
});

check('N9-F1: exemptCyclePayment routes shared lessons through the helper', () => {
  const body = fnBody(appCtx, 'exemptCyclePayment', 'exemptSingleLesson');
  assert.ok(body.includes('applyCycleExemptionToLesson(l, data.studentId, groupStudentIds)'), 'step 1 must call the helper');
  assert.ok(!body.includes("paymentStatus: 'exempted' as PaymentStatus,"), 'step 1 must not zero the whole lesson inline anymore');
  // The callback deps live on the thin wrapper in AppContext (copied verbatim).
  assert.ok(appCtxRoot.includes('const exemptCyclePayment = useCallback((...args: any[]) => (exemptCyclePaymentImpl as any)(ctx, ...args), [[fullPaymentsRef, payments, reverseRecordIncomeTransactions, students,'), 'students must be a callback dep (group roster)');
});

// ---------------------------------------------------------------- N9-F2
check('N9-F2: selectDueCycleForQuickPay picks the current-group due cycle', () => {
  const cycles = [
    { id: 'due_hist_stu_qp_grp_old_les_old', studentId: 'stu_qp', groupId: 'grp_old', amountDue: 1000, lessonIds: ['les_old'], lessonDates: [], status: 'due' },
    { id: 'due_cycle_stu_qp_les_new_chunk_0', studentId: 'stu_qp', groupId: 'grp_qp', amountDue: 1200, lessonIds: ['les_new'], lessonDates: [], status: 'due' }
  ] as any;
  const picked = selectDueCycleForQuickPay(cycles, 'grp_qp');
  assert.equal(picked?.id, 'due_cycle_stu_qp_les_new_chunk_0', 'current group wins over the historical cycle listed first');
  assert.equal(picked?.amountDue, 1200, 'the cycle price — never monthlyFee — is what gets booked');
});

check('N9-F2: virtual-only and zero cycles are not billable', () => {
  assert.equal(selectDueCycleForQuickPay([
    { id: 'c1', studentId: 's', groupId: 'g', amountDue: 1200, lessonIds: ['virtual_s_sess_1'], lessonDates: [], status: 'due' }
  ] as any, 'g'), undefined, 'a cycle of estimated lessons only is not payable');
  assert.equal(selectDueCycleForQuickPay([
    { id: 'c2', studentId: 's', groupId: 'g', amountDue: 0, lessonIds: ['les_1'], lessonDates: [], status: 'due' }
  ] as any, 'g'), undefined, 'a zero cycle is not payable');
  assert.equal(selectDueCycleForQuickPay([], 'g'), undefined);
});

check('N9-F2: a due cycle exists for 4 completed group lessons (the toggle input)', () => {
  const student = { id: 'stu_qp', name: 'Quick Pay', groupId: 'grp_qp', status: 'active' } as Student;
  const group = {
    id: 'grp_qp', name: 'QP Group', paymentCycle: 'monthly', monthlyPackagePrice: 1200, sessionCount: 4
  } as Group;
  assert.equal(getStudentCyclePricing(student, group).amountDue, 1200, 'cycle price is 1200');
  const lessons = [1, 2, 3, 4].map((n) => ({
    id: `les_qp_${n}`,
    groupId: 'grp_qp',
    groupName: 'QP Group',
    title: 'QP Lektion',
    date: `2026-12-0${n}`,
    time: '09:00',
    sessionNumber: n,
    totalSessionsInPackage: 4,
    type: 'online',
    status: 'completed',
    paymentStatus: 'pending',
    amountDue: 300,
    amountPaid: 0,
    report: {}
  } as unknown as Lesson));
  const cycles = calculateDuePaymentCycles([student], [group], lessons, []);
  assert.equal(cycles.length, 1, 'one due cycle');
  assert.equal(cycles[0].amountDue, 1200, 'cycle amount is the group price, not monthlyFee');
  assert.equal(cycles[0].lessonIds.length, 4, 'all four lessons are attached');
  assert.equal(selectDueCycleForQuickPay(cycles, 'grp_qp')?.id, cycles[0].id);
});

check('N9-F2: toggleStudentPaymentStatus settles via markCyclePaymentPaid, refuses with no due cycle', () => {
  const fn = extractFunction(appCtx, 'export function toggleStudentPaymentStatusImpl(ctx: AppCtx,');
  assert.ok(fn.includes('selectDueCycleForQuickPay('), 'no-record branch must resolve the due cycle');
  assert.ok(fn.includes('markCyclePaymentPaid({'), 'no-record branch must settle through markCyclePaymentPaid');
  assert.ok(fn.includes('amountDue: dueCycle.amountDue'), 'the record is priced from the cycle');
  assert.ok(!fn.includes('amountDue: fee,'), 'the standalone monthlyFee paid record must be gone');
  assert.ok(fn.includes('لا توجد حصص مستحقة'), 'refusal toast for no due cycle must exist');
  const refuseAt = fn.indexOf('لا توجد حصص مستحقة');
  const markAt = fn.indexOf('markCyclePaymentPaid({');
  assert.ok(refuseAt > 0 && markAt > refuseAt, 'refusal precedes the settle call');
  // The 0-fee pending-record branch is unchanged (H9: never a paid 0-record).
  assert.ok(fn.includes("notes: 'Schnell-Buchung (1-Klick Status) — بلا سعر مسجّل'"), '0-fee branch still creates a pending record');
});

// ---------------------------------------------------------------- N9-F3
check('N9-F3: resolveFinanceAccountId prefers the default cash account over the first account', () => {
  const accounts = [
    { id: 'acc_bank', name: 'Bank', type: 'bank', currentBalance: 0, currency: 'EGP', createdAt: '2026-01-01' },
    { id: 'acc_main_cash', name: 'Cash', type: 'cash', currentBalance: 0, currency: 'EGP', createdAt: '2026-01-01' }
  ] as FinanceAccount[];
  assert.equal(resolveFinanceAccountId(undefined, accounts), 'acc_main_cash', 'bank first in the list must not win');
  assert.equal(resolveFinanceAccountId(undefined, accounts), 'acc_main_cash');
  const cashDeleted = [
    { id: 'acc_bank', name: 'Bank', type: 'bank', currentBalance: 0, currency: 'EGP', createdAt: '2026-01-01' },
    { id: 'acc_main_cash', name: 'Cash', type: 'cash', currentBalance: 0, currency: 'EGP', createdAt: '2026-01-01', deleted: true }
  ] as FinanceAccount[];
  assert.equal(resolveFinanceAccountId(undefined, cashDeleted), 'acc_bank', 'with no live cash account the first live account is the fallback');
  assert.equal(resolveFinanceAccountId('acc_bank', accounts), 'acc_bank', 'an explicit live account still wins');
});

check('N9-F3: modals default to resolveFinanceAccountId, not find-first-live', () => {
  const modal = read('src/components/LessonControlModal.tsx');
  assert.ok(!modal.includes("financeAccounts.find(a => !a.deleted)?.id || 'acc_main_cash'"), 'no first-account default may remain in LessonControlModal');
  assert.ok(modal.includes('resolveFinanceAccountId(undefined, financeAccounts)'), 'modal must use the M22 resolver');
  const finPay = read('src/components/finance/FinanceStudentPayments.tsx');
  assert.ok(!finPay.includes("financeAccounts.find(a => !a.deleted)?.id || 'acc_main_cash'"), 'no first-account default may remain in FinanceStudentPayments');
  assert.ok(finPay.includes('resolveFinanceAccountId(undefined, financeAccounts)'), 'finance list must use the M22 resolver');
  const modalCount = (modal.match(/resolveFinanceAccountId\(undefined, financeAccounts\)/g) || []).length;
  assert.ok(modalCount >= 5, `LessonControlModal must route all 5 default sites through the resolver (found ${modalCount})`);
});

// ---------------------------------------------------------------- N9-F5
check('N9-F5: un-pay keeps the discount out of the reopened debt', () => {
  assert.equal(computePaymentRemainingBalance(1000, 0, 200), 800, 'due 1000, paid 0, discount 200 => 800 remains, not 1000');
  assert.equal(computePaymentRemainingBalance(1000, 0, undefined), 1000);
  assert.equal(computePaymentRemainingBalance(1000, 400, 200), 400);
  const body = fnBody(appCtx, 'toggleQuickPaymentStatus', 'toggleStudentPaymentStatus');
  assert.ok(body.includes('remainingBalance: computePaymentRemainingBalance(p.amountDue, 0, p.discountAmount)'), 'un-pay branch must recompute with the discount');
  assert.ok(!body.includes('remainingBalance: p.amountDue,'), 'un-pay branch must not write the raw due');
});

// ---------------------------------------------------------------- N9-F6
check('N9-F6: refund clears only the refunded student entry', () => {
  const lesson = {
    id: 'les_f6_1',
    groupId: 'grp_f6',
    groupName: 'F6 Group',
    title: 'F6 Lektion',
    date: '2026-12-05',
    time: '09:00',
    type: 'online',
    status: 'completed',
    paymentStatus: 'paid',
    amountDue: 600,
    amountPaid: 1200,
    studentPayments: {
      stu_f6_a: { studentId: 'stu_f6_a', paymentStatus: 'paid', amountPaid: 600, amountDue: 600 },
      stu_f6_b: { studentId: 'stu_f6_b', paymentStatus: 'paid', amountPaid: 600, amountDue: 600 }
    },
    report: {
      paymentStatus: 'paid',
      amountPaid: 1200,
      studentPayments: {
        stu_f6_a: { status: 'paid', amount: 600 },
        stu_f6_b: { status: 'paid', amount: 600 }
      }
    }
  } as unknown as Lesson;
  const out = removeStudentPaymentFromLessons([lesson], {
    studentId: 'stu_f6_a',
    lessonIds: ['les_f6_1'],
    lessonDates: []
  });
  assert.equal((out[0].studentPayments as any)?.stu_f6_a, undefined, 'refunded entry is gone');
  assert.equal((out[0].studentPayments as any)?.stu_f6_b?.paymentStatus, 'paid', 'other student entry survives');
  assert.equal(out[0].paymentStatus, 'partial', 'lesson drops to partial, not pending');
  assert.equal(out[0].amountPaid, 600, 'amountPaid is the remaining entry only');
  // Solo refund: everything clears.
  const solo = {
    ...lesson,
    id: 'les_f6_solo',
    groupId: undefined,
    studentPayments: {
      stu_f6_a: { studentId: 'stu_f6_a', paymentStatus: 'paid', amountPaid: 600, amountDue: 600 }
    },
    report: {
      paymentStatus: 'paid',
      amountPaid: 600,
      studentPayments: { stu_f6_a: { status: 'paid', amount: 600 } }
    }
  } as unknown as Lesson;
  const outSolo = removeStudentPaymentFromLessons([solo], {
    studentId: 'stu_f6_a',
    lessonIds: ['les_f6_solo'],
    lessonDates: []
  });
  assert.equal(outSolo[0].paymentStatus, 'pending');
  assert.equal(outSolo[0].amountPaid, 0);
});

check('N9-F6: recordPayment refund routes through removeStudentPaymentFromLessons', () => {
  const body = fnBody(appCtx, 'recordPayment', 'addPaymentRecord');
  const refundAt = body.indexOf('refundUnmarksLessonIds.length > 0');
  assert.ok(refundAt >= 0, 'refund block must exist');
  const block = body.slice(refundAt);
  assert.ok(block.includes('removeStudentPaymentFromLessons(allLessons, {'), 'refund must clear entries via the helper');
  assert.ok(block.includes('studentId: linkStudentId'), 'refund clears the refunded student');
});

// ---------------------------------------------------------------- N9-F7
check('N9-F7: updateLessonPaymentStatus never matches an exempted record', () => {
  const fn = extractFunction(appCtx, 'export function updateLessonPaymentStatusImpl(ctx: AppCtx,');
  // Pre-match exclusion.
  assert.ok(
    fn.includes("if (p.status === 'exempted' || p.paymentType === 'exemption') return false;"),
    'preMatchedPayment must skip exempted records'
  );
  // Updater: the exempted early-return must come BEFORE matchedAny is set.
  const returnAt = fn.indexOf("if (p.status === 'exempted' || p.paymentType === 'exemption') return p;");
  const matchedAt = fn.indexOf('matchedAny = true;');
  assert.ok(returnAt >= 0, 'updater must return exempted records early');
  assert.ok(matchedAt > returnAt, 'matchedAny must only be set for non-exempted matches');
  // A fresh record is still created when only an exemption matched.
  assert.ok(fn.includes('if (matchedAny) {'), 'matchedAny gate must still exist');
  assert.ok(fn.includes('return [newRec, ...prevPayments];'), 'fresh single-lesson record must be minted');
});

// ---------------------------------------------------------------- N9-F8
check('N9-F8: advance-credit badge counts group lessons of the advance group', () => {
  const advance: PaymentRecord = {
    id: 'pay_adv_f8',
    studentId: 'stu_f8',
    studentName: 'Adv',
    groupId: 'grp_adv',
    groupName: 'Adv Group',
    status: 'paid',
    paymentType: 'advance_payment',
    bundleSize: 4,
    amountDue: 1200,
    amountPaid: 1200,
    paidDate: '2026-12-01',
    createdAt: '2026-12-01T00:00:00.000Z'
  } as PaymentRecord;
  const groupLesson = (id: string, groupId: string, date: string, extra: any = {}): Lesson => ({
    id,
    groupId,
    groupName: groupId,
    title: 'Lektion',
    date,
    time: '09:00',
    type: 'online',
    status: 'completed',
    paymentStatus: 'pending',
    amountDue: 300,
    amountPaid: 0,
    report: {},
    ...extra
  } as unknown as Lesson);
  const lessons = [
    groupLesson('les_f8_g1', 'grp_adv', '2026-12-05'),
    groupLesson('les_f8_g2', 'grp_adv', '2026-12-06'),
    // Solo lesson of the same student.
    { ...groupLesson('les_f8_solo', '', '2026-12-07'), studentId: 'stu_f8', studentName: 'Adv', groupId: undefined } as unknown as Lesson,
    // Another group's lesson: same shape, must NOT consume this credit.
    groupLesson('les_f8_other', 'grp_other', '2026-12-08'),
    // Absent from the group lesson: not attended, not consumed.
    groupLesson('les_f8_absent', 'grp_adv', '2026-12-09', {
      report: { studentAttendance: { stu_f8: 'absent' } }
    }),
    // Before the advance was bought: not covered.
    groupLesson('les_f8_early', 'grp_adv', '2026-11-20'),
    // Already paid by the student: not credit-consuming.
    groupLesson('les_f8_paid', 'grp_adv', '2026-12-10', {
      studentPayments: { stu_f8: { studentId: 'stu_f8', paymentStatus: 'paid', amountPaid: 300, amountDue: 300 } }
    })
  ];
  const credits = getStudentAdvanceLessonCredits('stu_f8', [advance], lessons, 'Adv');
  assert.equal(credits.totalAdvanceLessons, 4);
  assert.equal(credits.usedLessons, 3, '2 group lessons of the advance group + 1 solo lesson');
  assert.equal(credits.remainingAdvanceLessons, 1);
});

// ---------------------------------------------------------------- N9-F11
check('N9-F11: markCyclePaymentNotYet mints unique ids and dedupes in the updater', () => {
  const body = fnBody(appCtx, 'markCyclePaymentNotYet', 'recordAdvancePayment');
  assert.ok(body.includes('Math.random().toString(36).slice(2, 6)'), 'minted id must carry a random suffix');
  assert.ok(body.includes('if (dup) return prev;'), 'queued updater must skip the mint when a live record already covers the lessons');
  assert.ok(body.includes('p.status === \'paid\' || p.status === \'exempted\''), 'dedupe must ignore paid/exempted records');
});

// ---------------------------------------------------------------- N9-F12
check('N9-F12: calculateAccountPerformance mirrors credit accounts (G5)', () => {
  const cairoNow = new Date(new Date().toLocaleString('en-US', { timeZone: 'Africa/Cairo' }));
  const todayStr = `${cairoNow.getFullYear()}-${String(cairoNow.getMonth() + 1).padStart(2, '0')}-${String(cairoNow.getDate()).padStart(2, '0')}`;
  const tx = (id: string, type: string, amount: number, accountId: string, toAccountId?: string): FinanceTransaction => ({
    id, type, amount, accountId, ...(toAccountId ? { toAccountId } : {}),
    categoryId: 'Test', date: `${todayStr}T10:00:00.000Z`, createdAt: `${todayStr}T10:00:00.000Z`
  } as FinanceTransaction);
  const creditTxs = [
    tx('t1', 'income', 100, 'acc_credit'), // income TO a credit account reduces the owed balance
    tx('t2', 'expense', 50, 'acc_credit'), // spending on the card grows the debt
    tx('t3', 'transfer', 200, 'acc_bank', 'acc_credit'), // paying the bill: money INTO the credit account
    tx('t4', 'transfer', 100, 'acc_credit', 'acc_bank') // drawing from the card: money OUT of it
  ];
  const perf = calculateAccountPerformance('acc_credit', creditTxs, 'credit');
  // -100 + 50 - 200 + 100 = -150 (debt fell by 150). The old code reported +150.
  assert.equal(perf.todayChange, -150);
  assert.equal(perf.monthChange, -150);
  // Non-credit behaviour is unchanged (mirror = 1).
  const cashPerf = calculateAccountPerformance('acc_bank', creditTxs);
  assert.equal(cashPerf.todayChange, -100, 'bank side: -200 out (t3), +100 in (t4)');
  // Self-transfer stays a no-op even for credit accounts.
  const selfPerf = calculateAccountPerformance('acc_credit', [tx('t5', 'transfer', 500, 'acc_credit', 'acc_credit')], 'credit');
  assert.equal(selfPerf.todayChange, 0);
});

console.log('\nAll ninth-pass finance tests passed.');
