import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  applyLessonPaymentToRecord,
  derivePaymentRecordStatus,
  computePaymentRemainingBalance,
  planIncomeReversal
} from '../context/AppContext';
import { normalizeStudentPaymentsForLesson } from '../services/lessonPersistenceEngine';
import { resolveHistoricalLessonFeeForStudent } from '../utils/paymentUtils';

// OLD-17 / F-P2-8 / F-P2-10 / F-P2-11 / F-P2-12 / F-P2-18 — AppContext
// old-review fixes regression tests.
// Run with:
//   npx tsx src/tests/oldAppContextFixes.test.ts

console.log('--- Running Old AppContext Fixes Tests (OLD-17, F-P2-8/10/11/12/18) ---');

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function read(rel: string): string {
  return readFileSync(join(root, rel), 'utf8');
}

const appContext = read('src/context/AppContext.tsx');
const finance = read('src/components/finance/FinanceStudentPayments.tsx');
const engine = read('src/services/lessonPersistenceEngine.ts');

function check(name: string, fn: () => void): void {
  fn();
  process.stdout.write(`✓ ${name}\n`);
}

const students: any[] = [{ id: 'st_1', name: 'Ahmed' }];

// ---------------------------------------------------------------- F-P2-10
check('F-P2-10: normalizer never invents 200 — unknown amountDue is 0', () => {
  const normalized = normalizeStudentPaymentsForLesson(
    { st_1: { status: 'paid', amount: 250 } },
    students as any
  );
  assert.equal(normalized?.st_1.amountDue, 0);
  assert.equal(normalized?.st_1.amountPaid, 250);
  assert.equal(normalized?.st_1.paymentStatus, 'paid');
});

check('F-P2-10: explicit amountDue is kept, fallback only fills the gap', () => {
  const normalized = normalizeStudentPaymentsForLesson(
    { st_1: { status: 'paid', amount: 250, amountDue: 300 } },
    students as any,
    0
  );
  assert.equal(normalized?.st_1.amountDue, 300);
});

check('F-P2-10: a 0 amountDue is not treated as a real historical fee', () => {
  const lesson: any = {
    id: 'l1',
    date: '2026-12-01',
    studentPayments: { st_1: { studentId: 'st_1', paymentStatus: 'paid', amountPaid: 250, amountDue: 0 } }
  };
  const resolved = resolveHistoricalLessonFeeForStudent(lesson, { id: 'st_1' } as any);
  assert.equal(resolved.fee, null);
});

check('F-P2-10: no || 200 remains in the save-report path', () => {
  assert.ok(!appContext.includes('targetLesson.amountDue || 200'), 'saveLessonReport still passes || 200');
  assert.ok(!engine.includes('targetLesson.amountDue || 200'), 'persistence engine still passes || 200');
  assert.ok(engine.includes('fallbackAmountDue = 0'), 'normalizer default must be 0');
  assert.ok(!appContext.includes('l.amountPaid || l.amountDue || 200'), 'startup reconciliation still invents 200');
  assert.ok(!appContext.includes('l.report.amountPaid || l.amountPaid || l.amountDue || 200'), 'recordPayment marking still invents 200');
});

// ---------------------------------------------------------------- F-P2-11
check('F-P2-11: Finance-paid partial is accumulated, not replaced', () => {
  // Cycle 2400, Finance already collected 1200; this report marks the
  // lesson paid with 600 and the lesson was not in the record yet.
  const curPaid = applyLessonPaymentToRecord(1200, 0, 600);
  assert.equal(curPaid, 1800);
  assert.equal(derivePaymentRecordStatus(curPaid, 2400, 0), 'partial');
  assert.equal(computePaymentRemainingBalance(2400, curPaid, 0), 600);
});

check('F-P2-11: re-saving the same report is a no-op (no double count)', () => {
  // The lesson's 600 share is already inside the 1800 total.
  const curPaid = applyLessonPaymentToRecord(1800, 600, 600);
  assert.equal(curPaid, 1800);
});

check('F-P2-11: un-marking in the report takes only this lesson share out', () => {
  const curPaid = applyLessonPaymentToRecord(1800, 600, 0);
  assert.equal(curPaid, 1200);
  assert.equal(derivePaymentRecordStatus(curPaid, 2400, 0), 'partial');
});

check('F-P2-11: open-cycle branch uses swap semantics + derived status', () => {
  assert.ok(!appContext.includes('stPayChoice?.amount !== undefined ? stPayChoice.amount : currentRec.amountPaid'), 'old replace line must be gone');
  assert.ok(appContext.includes('applyLessonPaymentToRecord(currentRec.amountPaid || 0, prevLessonContribution, newLessonAmount)'), 'branch must swap via applyLessonPaymentToRecord');
  assert.ok(appContext.includes('derivePaymentRecordStatus(curPaid, recDue, recDiscount)'), 'status must be derived from amounts');
  assert.ok(appContext.includes("currentRec.status === 'exempted'"), 'exempted records must be guarded');
});

// ---------------------------------------------------------------- F-P2-12
check('F-P2-12: refund path clamps at zero, un-marks lessons, reverses income', () => {
  assert.ok(appContext.includes('Math.max(0, (p.amountPaid || 0) + paidAmount + advanceAmount - refundAmount)'), 'newPaid must be clamped at zero');
  assert.ok(appContext.includes('refundUnmarksLessonIds'), 'refund must collect lessons to un-mark');
  assert.ok(appContext.includes('reverseRecordIncomeTransactions(paymentId, refundedAmount)'), 'refund must reverse the linked income');
  assert.ok(appContext.includes('paymentsPromise.then('), 'lesson/reversal steps must run after the storage write resolves');
});

check('F-P2-12: planIncomeReversal consumes a full refund by deleting the tx', () => {
  const actions = planIncomeReversal([{ id: 'tx1', amount: 600 }], 600);
  assert.deepEqual(actions, [{ id: 'tx1', action: 'delete' }]);
});

// ------------------------------------------------------------------ F-P2-8
check('F-P2-8: cancel strips grades/performance/homework/attendance from the report', () => {
  const stripStart = appContext.indexOf('const CANCELLED_LESSON_REPORT_STRIP');
  assert.ok(stripStart >= 0, 'strip constant must exist');
  const stripEnd = appContext.indexOf('};', stripStart);
  const strip = appContext.slice(stripStart, stripEnd);
  for (const field of [
    'quizScore', 'examScore', 'participationScore', 'dictationScore',
    'arabicExamScore', 'arabicPerformance', 'studentDictationGrade',
    'studentExamGrade', 'studentHomeworkGrade', 'studentPerformance',
    'studentNotes', 'homeworkTitle', 'homeworkDescription',
    'studentHomeworkDone', 'onlineHomeworkAssignmentId',
    'studentAttendance', 'studentPayments'
  ]) {
    assert.ok(strip.includes(`${field}: undefined`) || strip.includes(`${field}: 'not_completed'`) || strip.includes(`${field}: 'pending'`), `strip must clear ${field}`);
  }
  assert.ok(strip.includes("homeworkStatus: 'not_completed'"), 'strip must reset homeworkStatus');
  const uses = appContext.split('...CANCELLED_LESSON_REPORT_STRIP').length - 1;
  assert.ok(uses >= 2, `cancelLesson must spread the strip in both branches (found ${uses})`);
});

// ----------------------------------------------------------------- F-P2-18
check('F-P2-18: markCyclePaymentPaid resolves with the real storage outcome', () => {
  assert.ok(appContext.includes('Promise.all([paymentsPromise, lessonsPromise])'), 'must await both storage writes');
  assert.ok(appContext.includes('}) => Promise<{ ok: boolean; error?: unknown }>'), 'markCyclePaymentPaid must return the outcome promise');
});

check('F-P2-18: bulk handler awaits each item and counts res.ok', () => {
  assert.ok(finance.includes('await handleMarkPaid(item)'), 'bulk handler must await each item');
  assert.ok(finance.includes('if (res.ok)'), 'bulk handler must count the real outcome');
  assert.ok(finance.includes('return markCyclePaymentPaid({'), 'handleMarkPaid must return the outcome promise');
});

// ------------------------------------------------------------------ OLD-17
const PLAIN_FUNCTIONS = [
  'deleteLernstudioSet',
  'deleteCertificate',
  'cancelLesson',
  'saveLessonReport',
  'updateStudentPaymentPlan',
  'updateLessonPaymentStatus',
  'performBackup',
  'importBackupFile'
];

check('OLD-17: all 8 former plain functions are useCallback now', () => {
  for (const name of PLAIN_FUNCTIONS) {
    assert.ok(appContext.includes(`const ${name} = useCallback(`), `${name} must be useCallback`);
    assert.ok(!appContext.includes(`const ${name} = (`), `${name} must not remain a plain function`);
    assert.ok(!appContext.includes(`const ${name} = async (`), `${name} must not remain a plain async function`);
  }
});

check('OLD-17: syncDataSource is memoized, not a fresh object literal', () => {
  assert.ok(appContext.includes('const syncDataSource: SyncDataSource = useMemo(() => ({'), 'syncDataSource must be useMemo');
  assert.ok(!appContext.includes('const syncDataSource: SyncDataSource = {'), 'plain syncDataSource literal must be gone');
});

check('OLD-17: moved declarations precede their first useCallback dep use', () => {
  const closeIdx = appContext.indexOf('const closeLessonControl = useCallback');
  const saveIdx = appContext.indexOf('const saveLessonReport = useCallback');
  assert.ok(closeIdx >= 0 && saveIdx >= 0 && closeIdx < saveIdx, 'closeLessonControl must be declared before saveLessonReport');
  const sessionIdx = appContext.indexOf('const [activeLessonSession, setActiveLessonSession]');
  assert.ok(sessionIdx >= 0 && sessionIdx < saveIdx, 'activeLessonSession state must be declared before saveLessonReport');
  const cascadeIdx = appContext.indexOf('const applyCascadePurgeTombstonesToAppState = useCallback');
  const delSetIdx = appContext.indexOf('const deleteLernstudioSet = useCallback');
  const delCertIdx = appContext.indexOf('const deleteCertificate = useCallback');
  assert.ok(cascadeIdx >= 0 && cascadeIdx < delSetIdx, 'deleteLernstudioSet must come after applyCascadePurgeTombstonesToAppState');
  assert.ok(cascadeIdx >= 0 && cascadeIdx < delCertIdx, 'deleteCertificate must come after applyCascadePurgeTombstonesToAppState');
});

check('OLD-17: reverseRecordIncomeTransactions is memoized (dep of 3 callbacks)', () => {
  assert.ok(appContext.includes('const reverseRecordIncomeTransactions = useCallback('), 'reverseRecordIncomeTransactions must be useCallback');
});

console.log('ALL OLD APPCONTEXT FIXES TESTS PASSED!');
