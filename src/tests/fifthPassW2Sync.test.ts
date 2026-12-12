import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// P3 (fifth-pass 2026-12-07) — a runSyncMigration() throw silently killed
// the whole sync init, including the subscribeTeacherAuth registration
// that feeds the N15 finance-snapshot trigger (homeworkOwnerUid), while
// the finally still reported sync ready.
//
// initSync lives inside a React component effect and cannot be executed
// in this harness (AppContext pulls in Firebase/DOM), so this pins the
// structure instead — the same source-text style oldAppContextFixes
// already uses for AppContext fixes:
//   1. runSyncMigration() runs in its OWN try/catch that logs and
//      continues, so a migration throw cannot skip the rest of init.
//   2. isSyncReady is set ONLY when the init body completes without
//      throwing (no unconditional set in a finally).
// Run with:
//   ./node_modules/.bin/tsx src/tests/fifthPassW2Sync.test.ts

console.log('--- Running Fifth-Pass W2 Sync Tests (P3) ---');

// initSync is a nested function inside the sync-init effect, which lives
// in the sync domain since the AppContext split (2026-12-11).
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const syncSrc = readFileSync(join(root, 'src/context/domains/sync.ts'), 'utf8');

const initSyncStart = syncSrc.indexOf('async function initSync()');
assert.ok(initSyncStart >= 0, 'initSync must exist in AppContext');
const initSyncEnd = syncSrc.indexOf('void initSync();', initSyncStart);
assert.ok(initSyncEnd > initSyncStart, 'initSync body must be findable');
const initSync = syncSrc.slice(initSyncStart, initSyncEnd);

// 1. The migration call is wrapped in its own inner try/catch.
assert.ok(
  initSync.includes('catch (migrationErr)'),
  'runSyncMigration must run inside its own try/catch (migrationErr) so a throw cannot abort initSync',
);
assert.ok(
  initSync.indexOf('await runSyncMigration();') < initSync.indexOf('catch (migrationErr)'),
  'the migration call must come before its own catch',
);
assert.ok(
  initSync.includes('subscribeTeacherAuth((u)'),
  'the auth subscription (N15 snapshot trigger) must still be registered in initSync',
);
assert.ok(
  initSync.indexOf('catch (migrationErr)') < initSync.indexOf('subscribeTeacherAuth((u)'),
  'the auth subscription must be registered AFTER the migration try/catch, i.e. it runs even when migration throws',
);

// 2. Sync ready is reported only on real success.
assert.ok(
  initSync.includes('let initSucceeded = false'),
  'initSync must track whether init actually succeeded',
);
assert.ok(
  initSync.includes('initSucceeded = true;'),
  'initSync must mark success only after the init body completes',
);
assert.ok(
  initSync.includes('if (initSucceeded) ctx.setIsSyncReady(true);'),
  'setIsSyncReady(true) must be gated on init success — never set unconditionally in a finally',
);
assert.ok(
  !initSync.includes('finally {\n        ctx.setIsSyncReady(true);'),
  'the old unconditional finally setIsSyncReady(true) must be gone',
);

console.log('--- All fifth-pass W2 sync tests passed (P3) ---');
