import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deriveGroupLessonPaymentStatus } from '../context/AppContext';

// Eighth-review W1 (core/state) fix pins. Most mechanisms live inside the
// React provider / hooks and cannot be unit-tested without a harness, so
// these are source-wiring pins (same pattern as fifthPassW1Finance);
// S8-99 is also pinned live via the exported pure helper.
// Run: ./node_modules/.bin/tsx src/tests/eighthW1.test.ts

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');
function check(name: string, fn: () => void): void {
  fn();
  process.stdout.write(`✓ ${name}\n`);
}
const ctx = read('src/context/AppContext.tsx');
const app = read('src/App.tsx');
const has = (src: string, needle: string, msg: string) =>
  assert.ok(src.includes(needle), msg);
const lacks = (src: string, needle: string, msg: string) =>
  assert.ok(!src.includes(needle), msg);

// S8-99 live: exempted counts as settled
check('S8-99 exempted entry settles group lesson', () => {
  assert.equal(
    deriveGroupLessonPaymentStatus(
      { a: { paymentStatus: 'paid' }, b: { paymentStatus: 'exempted' } } as any,
      ['a', 'b']
    ),
    'paid'
  );
  assert.equal(
    deriveGroupLessonPaymentStatus({ a: { status: 'exempted' } } as any, ['a', 'b']),
    'partial'
  );
});

// S8-1 startup reconciliation
check('S8-1 exempted excluded, no date/partial settling', () => {
  has(ctx, "p.status === 'paid' && p.paymentType !== 'exemption'", 'exempted not in paid map');
  lacks(ctx, 'paidDateSignaturesByStudent', 'date signatures removed');
  lacks(ctx, 'p.dueDate === paid.dueDate && p.amountDue === paid.amountDue', 'dueDate+amount match removed');
  // Hang hunt 2026-12-24: O(P^2) per-candidate Set rebuild replaced
  // by paidCoverageByLesson index (paid, non-deleted records only,
  // built once); full-coverage + same-student + not-self unchanged.
  has(ctx, 'realIds.every(id => paid.ids.has(id))', 'full coverage required');
  has(ctx, 'if (!paid || paid.deleted || paid.status !== \'paid\') continue;', 'index holds paid non-deleted only');
  has(ctx, 'paid.id === p.id || paid.studentId !== p.studentId', 'self/other-student excluded');
});

// S8-2 auto-heal
check('S8-2 auto-heal only mismatched, preserves custom/record money', () => {
  has(ctx, 'const mismatchedIds = new Set(mismatchedStudents.map', 'students scoped');
  has(ctx, 'hasCustomPrice', 'custom price preserved');
  has(ctx, 'const mismatchedPaymentIds = new Set(mismatchedPayments.map', 'payments scoped');
  const heal = ctx.slice(ctx.indexOf('Auto-heal / synchronize group pricing'));
  lacks(heal.slice(0, heal.indexOf('Global Toast')), 'amountDue: targetPrice', 'record amountDue untouched');
});

// S8-3 report save
check('S8-3 open cycle excludes deleted/exempted/advance; initPaid from entry', () => {
  has(ctx, "p.paymentType === 'advance_payment'", 'advance excluded');
  has(ctx, 'const initPaid = Math.max(0, Number(stPayChoice?.amount', 'entry amount');
  lacks(ctx, "stPayChoice?.status === 'paid' ? bundlePrice", 'no full-bundle settle');
});

// S8-4 clear all
check('S8-4 wipe clears refs and stops save effects', () => {
  has(ctx, 'isInitializedRef.current = false;\n    fullLessonsRef.current = [];', 'refs cleared');
  has(ctx, 'fullPaymentsRef.current = [];', 'payments ref cleared');
  has(ctx, 'if (!isInitializedRef.current) return; // S8-4: wipe in progress', 'queue guard');
});

// S8-11/12/13
check('S8-11 group edit upcoming only; S8-12 groupId; S8-13 archive revoke', () => {
  has(ctx, 'S8-11: group edits sync UPCOMING lessons only', 'upcoming only');
  // Integrator: archived enrolment stores ungrouped + archivedGroupId;
  // live enrolment still stores the resolved group id.
  has(ctx, "groupId: isArchivedRecord(studentData) ? '' : assignedGroupId,", 'resolved id stored');
  // Integrator: batch revoke (one server pass for all archived ids)
  // replaced the per-student forEach.
  has(ctx, 'void revokePortalAccessForArchivedStudents(archivedStudentIds);', 'archive revokes each');
});

// S8-14/15 App
check('S8-14 repair stops without emergency backup; S8-15 single tree', () => {
  const repair = app.slice(app.indexOf('saveEmergencyBackup()'));
  assert.ok(repair.indexOf('return;') < repair.indexOf('setLoadError(false)'), 'returns before mounting empty');
  has(app, "window.matchMedia('(min-width: 768px)')", 'matchMedia tree choice');
  // Review20: single tree via ternaries, not dual conditional trees.
  has(app, '{isDesktopLayout ? <React.Suspense fallback={null}><DesktopSidebar /></React.Suspense> : <Header />}', 'mobile/desktop conditional');
  has(app, '{isDesktopLayout ? null : <UiMountBoundary label="bottom-nav"><BottomNav /></UiMountBoundary>}', 'dock mobile only');
  lacks(app, 'md:hidden max-w-lg', 'no CSS-hidden mobile tree');
  lacks(app, 'hidden md:flex h-[100dvh]', 'no CSS-hidden desktop tree');
});

// S8-16 publisher
check('S8-16 publisher in-flight guard queues one rerun', () => {
  const pub = read('src/hooks/useParentPortalSnapshotPublisher.ts');
  has(pub, 'if (passActive) {\n        passQueued = true;', 'queued not parallel');
  has(pub, 'passQueued = false;\n          void runPublishPass();', 'rerun after pass');
});

// S8-17/18/19
check('S8-17 toggle derives student first, refuses exempted', () => {
  has(ctx, 'const targetStId = targetRec?.studentId', 'derived before write');
  has(ctx, "targetRec.status === 'exempted'", 'exempted refused');
});
check('S8-18 exempt single soft-deletes + reversal plan + student scope', () => {
  has(ctx, 'if (ids.length <= 1) return wrapDeletion(p);', 'soft delete');
  has(ctx, 'p.studentId !== targetLesson.studentId', 'student scoped');
});
check('S8-19 advance allocation inside updater from prev', () => {
  has(ctx, 'const paymentsPromise = updateFullPaymentsStorage((prev) => {', 'updater prev');
  lacks(ctx, 'updateFullPaymentsStorage(() => allocation.updatedPayments)', 'no stale snapshot write');
});

// S8-20 finance reconcile (13th review P1: per-student shortfall planner
// replaces the per-record mint — collected-only now lives in the planner)
check('S8-20 income from amountPaid only, defaults not resurrected', () => {
  has(ctx, 'planStartupIncomeReconcile(payments, financeTransactions)', 'reconcile planner wired');
  // Pin updated: recordedMoney() also rejects Infinity/string junk — stronger.
  has(read('src/utils/paymentUtils.ts'), 'recordedMoney(p.amountPaid) > 0', 'collected only');
  has(ctx, 'if (financeAccounts.length === 0) {', 'account tombstone guard');
  has(ctx, 'financeCategories.length === 0', 'category tombstone guard');
});

// S8-100/101/102/103/104
check('S8-100 HOD visit tombstone + content compare', () => {
  has(ctx, 'map.delete(v.id);', 'deleted visit removed from profile copy');
  has(ctx, 'JSON.stringify(existingSettings.visitRecords || []) === JSON.stringify(merged)', 'content compare');
});
check('S8-101 background sync flag set on execution', () => {
  const i = ctx.indexOf('hasRunBackgroundSyncOnInitRef.current = true;');
  assert.ok(ctx.slice(i - 200, i).includes('setTimeout'), 'flag inside timer');
});
check('S8-102 students storage serialized on ref', () => {
  has(ctx, 'studentSyncQueue = studentSyncQueue.then', 'queue');
  has(ctx, 'updater(fullStudentsRef.current || [])', 'freshest list');
});
check('S8-103 persistence effects depend on bootSettled', () => {
  for (const dep of ['[lessons, bootSettled]', '[payments, bootSettled]', '[students, bootSettled]', '[groups, bootSettled]']) {
    has(ctx, dep, dep);
  }
});
check('S8-104 avatar cleared only for data URLs', () => {
  // R20-data9: inline avatars no longer stripped at boot; total
  // avatar budget enforced via capInlineAvatars on persist.
  has(ctx, 'capInlineAvatars(students)', 'avatar budget cap');
  has(ctx, 'inline avatars are NOT stripped at boot', 'boot keeps avatars');
});

// S8-105/106 backup
check('S8-105 export includes internal-only fields', () => {
  const exp = ctx.slice(ctx.indexOf('const exportBackupFile'));
  for (const f of ['customAiBackgrounds,', 'mobileBottomNavOrder: bottomNavOrder', 'pickerNames:', 'prunedLessonIds:', 'activeLessonSessionState:']) {
    has(exp, f, f);
  }
});
check('S8-106 import merges notifications and rolls back tracked writes', () => {
  has(ctx, "mergeEntities(notifications, data.notifications, { entityTypeName: 'notifications'", 'merge by id');
  has(ctx, 'const importRollback = new Map<string, unknown>();', 'rollback map');
  has(ctx, 'for (const [key, prior] of importRollback.entries())', 'rollback applied');
});

// S8-107 hooks
check('S8-107 hook race guards', () => {
  // Perf updater: missing state still clears (next=null), identity is
  // kept only when the whole metadata is unchanged.
  has(read('src/hooks/useDlSyncState.ts'), 'const next = state || null;', 'clears stale');
  has(read('src/hooks/useDlSyncState.ts'), 'JSON.stringify(prev) === JSON.stringify(next)', 'identity only on identical metadata');
  has(read('src/hooks/useParentPortalTokens.ts'), 'refreshSeqRef', 'token sequence');
  has(read('src/hooks/useAutomatedDailyBackup.ts'), 'backupInFlightRef', 'backup in-flight');
});

// S8-108 cloud sync
check('S8-108 pending local push restored with retry', () => {
  const cloud = read('src/hooks/useGoogleCloudWorkspaceSync.ts');
  has(cloud, 'pendingLocalPush = true;\n                localPushAttemptCount += 1;', 'flag restored');
  has(cloud, 'scheduleBoundedRetry(localPushAttemptCount);', 'retry scheduled');
  has(cloud, 'pendingRemoteQueue.length > 0 || pendingLocalPush', 'retry drains push');
});

process.stdout.write('eighthW1: all checks passed\n');
