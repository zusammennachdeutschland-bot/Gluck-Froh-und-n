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
import { mergeRecentlyDeleted } from '../services/sync/mergeEngine';

// OLD-17 / F-P2-8 / F-P2-10 / F-P2-11 / F-P2-12 / F-P2-18 — AppContext
// old-review fixes regression tests.
// Run with:
//   npx tsx src/tests/oldAppContextFixes.test.ts

console.log('--- Running Old AppContext Fixes Tests (OLD-17, F-P2-8/10/11/12/18) ---');

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function read(rel: string): string {
  return readFileSync(join(root, rel), 'utf8');
}

// Since the AppContext split (2026-12-11), the provider code lives in
// src/context/domains/*.ts with AppContext.tsx as a thin composition root.
// These pins check the split code as one combined source, so a pin keeps
// working whichever domain file now holds the mechanism.
const appContext = [
  'src/context/AppContext.tsx',
  'src/context/domains/core.ts',
  'src/context/domains/lessons.ts',
  'src/context/domains/finance.ts',
  'src/context/domains/sync.ts',
  'src/context/domains/grain.ts',
  'src/context/domains/portal.ts',
  'src/context/domains/financeMath.ts',
  'src/context/domains/shared.ts',
  'src/context/domains/ctx.ts',
].map((f) => read(f)).join('\n');
const finance = read('src/components/finance/FinanceStudentPayments.tsx');
const engine = read('src/services/lessonPersistenceEngine.ts');
const recentlyDeletedModal = read('src/components/RecentlyDeletedModal.tsx');
const mergeEngineSrc = read('src/services/sync/mergeEngine.ts');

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
  // The memo lives in the sync domain now (syncDataSourceImpl); AppContext
  // keeps a thin useMemo wrapper over it (deps copied verbatim).
  const syncSrc = read('src/context/domains/sync.ts');
  assert.ok(syncSrc.includes('export function syncDataSourceImpl(ctx: AppCtx): SyncDataSource {'), 'syncDataSource impl must exist in the sync domain');
  assert.ok(appContext.includes('const syncDataSource: SyncDataSource = useMemo(() => syncDataSourceImpl(ctx),'), 'syncDataSource must be useMemo');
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

// ------------------------------------------------------------------ M42
// Deleting a learning set must be a soft delete into Recently Deleted
// (restorable), never a hard delete with a purge tombstone.
// The delete impl lives in the lessons domain now; slice its body there.
const lessonsSrc = read('src/context/domains/lessons.ts');
const delSetStart = lessonsSrc.indexOf('export function deleteLernstudioSetImpl');
const delSetEnd = lessonsSrc.indexOf('export function', delSetStart + 10);
const delSetBody = lessonsSrc.slice(delSetStart, delSetEnd);

check('M42: deleteLernstudioSet soft-deletes into the trash, no purge tombstone', () => {
  assert.ok(delSetStart >= 0 && delSetEnd > delSetStart, 'deleteLernstudioSet impl must exist in the lessons domain');
  assert.ok(delSetBody.includes('sets: [{ item: target, deletedAt:'), 'must add the set to recentlyDeleted.sets');
  assert.ok(delSetBody.includes('prev.map(s => s.id === setId ? ctx.wrapDeletion(s) : s)'), 'must mark the set deleted:true via wrapDeletion, not filter it out');
  assert.ok(!delSetBody.includes('PurgedRecordTombstone'), 'must not create a purge tombstone on delete');
  assert.ok(!delSetBody.includes('applyCascadePurgeTombstonesToAppState'), 'must not purge on delete');
  assert.ok(!delSetBody.includes('.filter(s => s.id !== setId)'), 'must not hard-filter the set out of state');
});

check('M42: restoreItem / permanentlyDeleteItem / clearRecentlyDeleted handle sets', () => {
  // Merge note (2026-12-06): w2's H12 added 'payment' to the same unions,
  // so the merged tree carries both 'payment' and 'set' — the pin asserts
  // the full merged union, not w5's copy alone.
  assert.ok(appContext.includes("restoreItem: (type: 'student' | 'group' | 'lesson' | 'payment' | 'set'"), 'restoreItem type union must include set');
  assert.ok(appContext.includes("permanentlyDeleteItem: (type: 'student' | 'group' | 'lesson' | 'payment' | 'set'"), 'permanentlyDeleteItem type union must include set');
  assert.ok(appContext.includes("} else if (type === 'set') {"), 'restoreItem must have a set branch');
  assert.ok(appContext.includes("const tombstoneType: PurgedRecordTombstone['type'] = type === 'set' ? 'lernstudioSet' : type;"), 'permanent delete must purge a set as a lernstudioSet tombstone');
  assert.ok(appContext.includes('setIdsBeingPurged'), 'clearRecentlyDeleted must purge trashed sets');
});

check('M42: provider exposes active-only sets, trash state initialises sets', () => {
  // The memo impl lives in the lessons domain now; AppContext keeps a thin
  // useMemo wrapper over it and the provider value still exposes it.
  assert.ok(lessonsSrc.includes('export function activeLernstudioSetsImpl(ctx: AppCtx) {'), 'active sets memo impl must exist in the lessons domain');
  assert.ok(lessonsSrc.includes('return (getActiveRecords(ctx.lernstudioSets));'), 'must memo active sets via getActiveRecords');
  assert.ok(appContext.includes('lernstudioSets: activeLernstudioSets,'), 'provider value must expose the filtered sets');
  assert.ok(appContext.includes("sets: (saved && Array.isArray(saved.sets)) ? saved.sets : [],"), 'initial trash state must read saved sets');
});

check('M42: RecentlyDeletedModal has a sets tab with restore / permanent delete', () => {
  assert.ok(recentlyDeletedModal.includes("'sets'"), 'modal filter must include sets');
  assert.ok(recentlyDeletedModal.includes("restoreItem('set', item.id)"), 'modal must restore sets');
  // S8-162: permanent delete now goes through the confirm wrapper.
  assert.ok(recentlyDeletedModal.includes("confirmPermanentDelete('set', item.id"), 'modal must permanently delete sets (after confirm)');
  assert.ok(recentlyDeletedModal.includes('(recentlyDeleted.sets || []).length'), 'modal count must include sets');
});

check('M42: mergeRecentlyDeleted merges sets and honours set tombstones', () => {
  assert.ok(mergeEngineSrc.includes('const mergedSets = mergeDeletedItems(local.sets, incoming.sets);'), 'merge must union trash sets');
  assert.ok(mergeEngineSrc.includes('sets: filterSoftDeleted(mergedSets),'), 'merge must return filtered sets');
  const setA: any = { id: 'set_a', title: 'A', level: 'A1', topic: 'T', difficulty: 'easy', items: [] };
  const setB: any = { id: 'set_b', title: 'B', level: 'A1', topic: 'T', difficulty: 'easy', items: [] };
  const merged = mergeRecentlyDeleted(
    { students: [], groups: [], lessons: [], sets: [{ item: setA, deletedAt: '2026-12-06T10:00:00.000Z' }], purgedRecords: [] },
    { students: [], groups: [], lessons: [], sets: [{ item: setB, deletedAt: '2026-12-06T11:00:00.000Z' }], purgedRecords: [] }
  );
  assert.deepEqual((merged.sets || []).map(d => d.item.id).sort(), ['set_a', 'set_b']);
  // A purged set never re-enters the trash, and old trash data without a
  // sets key still merges without crashing.
  const purged = mergeRecentlyDeleted(
    { students: [], groups: [], lessons: [], sets: [{ item: setA, deletedAt: '2026-12-06T10:00:00.000Z' }], purgedRecords: [] },
    { students: [], groups: [], lessons: [], purgedRecords: [{ id: 'set_a', type: 'lernstudioSet', purgedAt: '2026-12-06T12:00:00.000Z', updatedAt: 1 }] }
  );
  assert.deepEqual(purged.sets || [], []);
  const legacy = mergeRecentlyDeleted(
    { students: [], groups: [], lessons: [], purgedRecords: [] } as any,
    { students: [], groups: [], lessons: [], sets: [{ item: setB, deletedAt: '2026-12-06T11:00:00.000Z' }], purgedRecords: [] }
  );
  assert.deepEqual((legacy.sets || []).map(d => d.item.id), ['set_b']);
});

console.log('ALL OLD APPCONTEXT FIXES TESTS PASSED!');
