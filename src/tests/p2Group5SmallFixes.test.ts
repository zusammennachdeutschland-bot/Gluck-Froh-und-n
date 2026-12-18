import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  pruneAutoBackupSnapshots,
  isExternalBackupExportOverdue,
  AUTO_BACKUP_MAX_TOTAL_BYTES
} from '../hooks/useAutomatedDailyBackup';

// P2 group 5 (review 2026-12-02): P2-7 portal fee-not-set state, P2-13
// send dying silently on phone-save failure, P2-14 games sweep, P2-20
// cleanup "continue anyway", P2-21 auto-backup size cap, P2-22 bottom-nav
// 44px targets. (P2-23 exit-checkpoint retry has behavioural tests in
// smartOptimizationAndReliability.test.ts, which owns the fetch/localStorage
// harness.) Run with:
//   npx tsx src/tests/p2Group5SmallFixes.test.ts

console.log('--- Running P2 Group 5 Small Fixes Tests ---');

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function read(rel: string): string {
  return readFileSync(join(root, rel), 'utf8');
}

function check(name: string, fn: () => void): void {
  fn();
  process.stdout.write(`✓ ${name}\n`);
}

// P2-7: an old stored portal snapshot may lack amountDue entirely —
// `undefined <= 0` is false, which hid the honest "fee not set yet" state.
check('P2-7: portal normalizes a missing amountDue to 0', () => {
  const src = read('src/pages/ParentPortalPage.tsx');
  assert.ok(src.includes('dto.payment.amountDue ?? 0'), 'must normalize amountDue with ?? 0');
  assert.ok(!src.includes('dto.payment.amountDue <= 0'), 'no bare amountDue <= 0 comparison may remain');
  assert.ok(src.includes('paymentAmountDue <= 0'), 'fee-not-set guard must use the normalized value');
});

// P2-13: a failed phone-subfolder save used to escape the send handler
// with no toast — the teacher tapped "send" and nothing happened.
check('P2-13: phone-save failures in the send flow warn and continue', () => {
  const src = read('src/components/ArabicParentReportModal.tsx');
  assert.ok(src.includes("import { Toast } from '@capacitor/toast'"), 'modal must import Capacitor Toast');
  const warnCount = (src.match(/Saving the report copy to the phone failed/g) || []).length;
  assert.equal(warnCount, 3, 'all three send branches (student/group/parent) must warn on save failure');
  assert.ok(src.includes('تعذّر حفظ نسخة التقرير على الهاتف'), 'failure toast text must be present');
});

// P2-20: the confirm() promised an override executeLessonCleanup can
// never honour — it throws outright when invariance fails.
check('P2-20: cleanup has no unfulfillable "continue anyway" override', () => {
  const src = read('src/components/SmartDataCleanupCard.tsx');
  assert.ok(!src.includes('هل أنت متأكد من المتابعة؟'), 'the override confirm must be gone');
  assert.ok(!src.includes('Trotzdem fortfahren?'), 'the override confirm must be gone (de)');
  assert.ok(src.includes('التنظيف موقوف'), 'the block must be shown as a block with a reason');
  assert.ok(src.includes('التحقق المالي فاشل'), 'the 100% badge must not show when verification fails');
});

// P2-21: retention was capped by COUNT only — 10 full snapshots, no size
// cap, all on the same device.
const snap = (date: string, bytes: number) => ({
  date,
  timestamp: `${date}T00:00:00.000Z`,
  data: 'x'.repeat(bytes)
});

check('P2-21: prune keeps the newest N snapshots', () => {
  const kept = pruneAutoBackupSnapshots(
    [snap('2026-12-01', 100), snap('2026-11-30', 100), snap('2026-11-29', 100), snap('2026-11-28', 100)],
    3
  );
  assert.deepEqual(
    kept.map((s) => s.date),
    ['2026-12-01', '2026-11-30', '2026-11-29']
  );
});

check('P2-21: prune enforces the 20 MB total cap, oldest first, keeps at least one', () => {
  const mb = 1024 * 1024;
  assert.equal(AUTO_BACKUP_MAX_TOTAL_BYTES, 20 * mb);
  const kept = pruneAutoBackupSnapshots(
    [snap('2026-12-03', 12 * mb), snap('2026-12-02', 12 * mb), snap('2026-12-01', 1 * mb)],
    10
  );
  assert.deepEqual(
    kept.map((s) => s.date),
    ['2026-12-03']
  );
  const single = pruneAutoBackupSnapshots([snap('2026-12-03', 25 * mb)], 10);
  assert.equal(single.length, 1, 'a single snapshot is always kept even over the cap');
});

check('P2-21: external-export reminder is overdue without an export or after 30 days', () => {
  const now = Date.parse('2026-12-02T00:00:00.000Z');
  assert.equal(isExternalBackupExportOverdue(null, now), true);
  assert.equal(isExternalBackupExportOverdue('not-a-date', now), true);
  assert.equal(isExternalBackupExportOverdue('2026-10-01T00:00:00.000Z', now), true);
  assert.equal(isExternalBackupExportOverdue('2026-11-25T00:00:00.000Z', now), false);
});

check('P2-21: backup failure is recorded and surfaced in the health center', () => {
  const hookSrc = read('src/hooks/useAutomatedDailyBackup.ts');
  assert.ok(hookSrc.includes('dl_auto_backup_last_failure'), 'hook must record the failure flag');
  // Review20 backup: storage moved to services/autoBackupSnapshots;
  // the hook delegates with retentionCount and the service prunes.
  assert.ok(hookSrc.includes('await saveAutoBackupSnapshot({'), 'hook must delegate snapshot storage');
  const svcSrc = read('src/services/autoBackupSnapshots.ts');
  assert.ok(
    svcSrc.includes('pruneAutoBackupSnapshotMetas(mergedMetas, params.retentionCount)'),
    'service must apply the size cap'
  );
  assert.ok(hookSrc.includes('dl_backup_export_reminder_due'), 'hook must flag the export reminder');
  const healthSrc = read('src/components/DataHealthCenterModal.tsx');
  assert.ok(healthSrc.includes('dl_auto_backup_last_failure'), 'health center must read the failure flag');
  const centerSrc = read('src/components/SmartBackupCenter.tsx');
  assert.ok(
    centerSrc.includes('AUTO_BACKUP_LAST_EXTERNAL_EXPORT_KEY'),
    'backup center must record off-device exports (via the hook key constant)'
  );
});

// P2-22: touch targets were ~30px in an 8-tab row; icons stay
// label-free (decision D1) — only the target size and a11y change.
check('P2-22: bottom-nav tabs are 44px targets with labels for assistive tech', () => {
  const src = read('src/components/BottomNav.tsx');
  assert.ok(src.includes('min-h-[44px]'), 'tab buttons must be at least 44px tall');
  assert.ok(src.includes('flex-1') && src.includes('min-w-0'), 'S7-72: tabs flex so all 8 fit 320px (44px at >=~380px)');
  assert.ok(src.includes('aria-label={(tab as any).badge ? `${tab.label} (${(tab as any).badge})` : tab.label}'), 'tabs need an aria-label (badge folded in, mobile12)');
  assert.ok(src.includes("aria-current={isActive ? 'page' : undefined}"), 'the active tab needs aria-current');
  assert.ok(src.includes('focus-visible:ring-2'), 'focus must be visible via a focus-visible ring');
  assert.ok(src.includes('text-[10px]'), 'the count badge must be at least 10px');
  assert.ok(!src.includes('text-[8px]'), 'no 8px badge text may remain');
});

// Dock pill (2026-12-03 rework; filled alternative A picked 2026-12-12):
// the user rejected the 480 ms travelling pill (squash + overshoot +
// trail). ONE shared theme-filled pill shifts between tabs with a very
// light, very quick motion (140 ms, translateX only, ease-out) — no
// glide, no scale games, no trail. P2-22 pins still apply.
check('Filled pill: one shared pill shifts lightly between tabs', () => {
  const src = read('src/components/BottomNav.tsx');
  // Exactly one shared pill, no trail, no per-tab pills left.
  assert.equal((src.match(/liquid-glass-pill/g) || []).length, 1, 'exactly one shared liquid-glass pill');
  assert.equal((src.match(/liquid-glass-trail/g) || []).length, 0, 'no trail may remain');
  assert.ok(!src.includes('bg-primary/10'), 'no per-tab fading pill may remain');
  assert.ok(
    src.indexOf('liquid-glass-pill') < src.indexOf('dockTabs.map'),
    'shared pill is a first child of the dock container, before the tab row'
  );
  // Position is percentage geometry (2026-12-12 overhaul): centred on
  // the tab for every count, no DOM measuring / per-frame re-seating.
  assert.ok(src.includes('dockPillGeometry'), 'pill uses percentage geometry');
  assert.ok(!src.includes('getBoundingClientRect'), 'no rect measuring');
  assert.ok(src.includes("'left 180ms ease-out"), 'shift lasts 180 ms');
  assert.ok(!src.includes('stretch'), 'no squash-stretch may remain');
  assert.ok(!src.includes('duration: 480'), 'no 480 ms travel may remain');
  assert.ok(!src.includes('overshoot'), 'no overshoot may remain');
  // No trail styles in index.css; the filled pill style lives there.
  const css = read('src/index.css');
  assert.ok(!css.includes('.liquid-glass-trail'), 'no trail style may remain');
  assert.ok(css.includes('.liquid-glass-pill'), 'pill style lives in index.css');
  assert.ok(css.includes('background: var(--primary);'), 'pill is theme-filled (A)');
  // Icon pop is a quick subtle pulse now, not the old 420 ms spring.
  assert.ok(src.includes('duration: 200'), 'icon pulse lasts 200 ms');
  assert.ok(!src.includes('scale(1.32)'), 'no spring pop may remain');
  // Reduced motion: instant switch, no shift, no icon pop.
  assert.ok(src.includes('prefers-reduced-motion'), 'reduced-motion is respected');
  // Percentage geometry seats the pill correctly on first render too.
  assert.ok(src.includes('pillShown.leftPercent'), 'pill left from geometry (army30 #13 last-visible)');
});

console.log('--- All P2 Group 5 Small Fixes Tests passed ---');
