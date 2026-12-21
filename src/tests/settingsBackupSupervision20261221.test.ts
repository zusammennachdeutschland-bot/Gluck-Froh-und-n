import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  assertUsableAutoBackupSnapshot,
  pruneAutoBackupSnapshots,
} from '../hooks/useAutomatedDailyBackup';

/**
 * Settings/Backup/Supervision discovery fixes (2026-12-21).
 * Own test file, intentionally NOT wired into package.json.
 * Run: npx tsx src/tests/settingsBackupSupervision20261221.test.ts
 */
const read = (p: string) => readFileSync(p, 'utf8');

// 1) Empty/unusable auto-backup payloads must throw (failure flag +
// retry), never fall through to the success marker.
for (const bad of ['', '   ', 'null', '{}', '[]', '"x"', '42', '{broken']) {
  assert.throws(() => assertUsableAutoBackupSnapshot(bad), /Auto-backup/, `rejects ${JSON.stringify(bad)}`);
}
assertUsableAutoBackupSnapshot(JSON.stringify({ students: [], lessons: [] }));

// Wiring: the guard runs before saveAutoBackupSnapshot and before the
// last-backup-date success marker in the hook.
const hook = read('src/hooks/useAutomatedDailyBackup.ts');
const guardAt = hook.indexOf('assertUsableAutoBackupSnapshot(dataStr)');
assert.ok(guardAt > -1, 'guard wired in hook');
assert.ok(guardAt < hook.indexOf('await saveAutoBackupSnapshot({'), 'guard before save');
assert.ok(guardAt < hook.indexOf("storage.setItem('dl_last_auto_backup_date'"), 'guard before success marker');
assert.ok(!hook.includes('if (snapshotJson) {'), 'empty payload no longer skips to success');

// 2) Legacy prune twin: NaN/Infinity inputs must not drop everything
// or disable the size cap (metadata twin was fixed in R20-syncfix).
const snap = (date: string, bytes: number) => ({ date, timestamp: '', data: 'x'.repeat(bytes) });
const three = [snap('2026-12-21', 10), snap('2026-12-20', 10), snap('2026-12-19', 10)];
assert.equal(pruneAutoBackupSnapshots(three, Number.NaN).length, 1, 'NaN count keeps newest one, not zero');
assert.equal(pruneAutoBackupSnapshots(three, Number.POSITIVE_INFINITY).length, 1, 'Infinity count sanitized');
assert.equal(pruneAutoBackupSnapshots(three, 10, Number.NaN).length, 3, 'NaN byte cap falls back to default cap');
assert.equal(pruneAutoBackupSnapshots(three, 10, 15).length, 1, 'real byte cap still prunes oldest');

// 3) Verified save: snapshot data must read back byte-identical before
// the index points at it.
const snapshotsSvc = read('src/services/autoBackupSnapshots.ts');
const verifyAt = snapshotsSvc.indexOf('did not read back intact');
assert.ok(verifyAt > -1, 'read-back verification present');
assert.ok(
  verifyAt < snapshotsSvc.indexOf('await storage.setItem(AUTO_BACKUP_HISTORY_INDEX_KEY, JSON.stringify(keptMetas))'),
  'verification before index write'
);

// 4) Corrupt-but-parseable restore history must not crash render/log.
const center = read('src/components/SmartBackupCenter.tsx');
assert.ok(center.includes('Array.isArray(parsedHist)'), 'history parse guarded to arrays');
assert.ok(!center.includes('setHistoryLogs(JSON.parse(histStr))'), 'bare history parse removed');

// 5) Hidden-screens gate: dock reorder + setup wizard stay kept
// (Abdo's word), settings/backup/supervision gates stay in place.
assert.ok(!read('src/components/ReorderBottomNavModal.tsx').includes('isRedundantScreenHidden'), 'dock reorder kept');
assert.ok(!read('src/components/SetupWizard.tsx').includes('isRedundantScreenHidden'), 'setup wizard kept');
assert.ok(read('src/components/SettingsView.tsx').includes("isRedundantScreenHidden('data_health')"), 'settings gate kept');
assert.ok(center.includes("isRedundantScreenHidden('smart_data_cleanup')"), 'backup gate kept');
assert.ok(read('src/components/HodHubView.tsx').includes("isRedundantScreenHidden('export_screens')"), 'supervision gate kept');

console.log('settings/backup/supervision 2026-12-21 ok');
