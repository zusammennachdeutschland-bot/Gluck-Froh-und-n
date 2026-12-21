import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  collectBackupLocalState,
  restoreBackupLocalState,
  sanitizeBackupLocalState,
  BACKUP_LOCAL_STATE_KEYS,
} from '../services/backupLocalState';

/**
 * Discovery D 2026-12-21 (sync/OTA/storage/backup/P2P), unwired.
 * Backup carried core collections but not worship progress/settings
 * or Boody soul/memory/tasks: restore on a new phone silently reset
 * them. Whitelist backup-only (not sync, no device identity/secrets).
 */
const store = new Map<string, string>([
  ['gluck_assistant_soul', 'soul'],
  ['gluck_assistant_memory', '[]'],
  ['gluck.worship.raceTrack.v1', '{}'],
  ['gluck.worship.racePid.v1', 'device-id-must-not-travel'],
  ['dl_parent_portal_tokens', 'secret-must-not-travel'],
]);
const fake = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { store.set(k, v); },
};
const collected = collectBackupLocalState(fake as any);
assert.equal(collected['gluck_assistant_soul'], 'soul');
assert.ok(!('gluck.worship.racePid.v1' in collected), 'device identity excluded');
assert.ok(!('dl_parent_portal_tokens' in collected), 'portal tokens excluded');
assert.ok(BACKUP_LOCAL_STATE_KEYS.every((k) => !/token|secret|pid|cache|history|pending/i.test(k)));

const target = new Map<string, string>();
const written = restoreBackupLocalState(
  { ...collected, evil_key: 'x', gluck_assistant_tasks: 42 },
  { getItem: (k: string) => target.get(k) ?? null, setItem: (k: string, v: string) => { target.set(k, v); } } as any,
);
assert.ok(written.includes('gluck_assistant_soul'));
assert.ok(!target.has('evil_key'), 'hostile backup cannot smuggle keys');
assert.equal(sanitizeBackupLocalState({ evil: 'x' }), undefined);
assert.equal(sanitizeBackupLocalState(null), undefined);

// Wiring: backup writes it, validator keeps it, restore applies it.
const ctx = readFileSync('src/context/AppContext.tsx', 'utf8');
assert.ok(ctx.includes('localState: collectBackupLocalState()'), 'performBackup carries localState');
assert.ok(ctx.includes('restoreBackupLocalState((data as any).localState)'), 'import restores localState');
const engine = readFileSync('src/utils/backupEngine.ts', 'utf8');
assert.ok(engine.includes('sanitizeBackupLocalState((data as any).localState)'), 'validator keeps sanitized localState');

console.log('discoveryDBackupLocalState20261221: all assertions passed');
