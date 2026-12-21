import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sanitizeIntegrationSyncState } from '../services/integrationSyncState';
import { dexieCacheClearAll, dexieCacheClose } from '../services/dexieCacheDb';

/**
 * Team 6/10 SYNC/OTA/STORAGE (2026-12-21), unwired targeted test.
 * 1) Dexie cache DB (Grain recordings + Boody vectors) must be wiped
 *    by storage.clear() — it survived the danger-zone/restore wipe.
 * 2) A peer-synced vercelDomain becomes the homework-API origin that
 *    receives the Firebase ID token: only this app's own Vercel
 *    project origin may travel through integration sync (round2:
 *    *.vercel.app is deployable by anyone).
 */
const read = (p: string) => readFileSync(p, 'utf8');

// --- 2) vercelDomain whitelist ---
const base = { connected: true, updatedAt: 100 };
const ok = sanitizeIntegrationSyncState({
  googleCalendar: { ...base, vercelDomain: 'https://gluck-froh-und-n-br5l.vercel.app/' }
})!;
assert.equal(ok.googleCalendar?.vercelDomain, 'https://gluck-froh-und-n-br5l.vercel.app');

for (const evil of [
  'https://attacker.example.com',
  'http://gluck-froh-und-n-br5l.vercel.app',
  'https://vercel.app.attacker.example.com',
  'https://user:pass@x.vercel.app@attacker.example.com',
  'javascript:alert(1)',
  'https://x.vercel.app.evil.com/path?token=1',
  'https://evil.vercel.app',
  'https://vercel.app'
]) {
  const out = sanitizeIntegrationSyncState({ googleCalendar: { ...base, vercelDomain: evil } })!;
  assert.equal(out.googleCalendar?.vercelDomain, undefined, `must drop ${evil}`);
}
// Path/query on a legit host are stripped to the bare origin.
const stripped = sanitizeIntegrationSyncState({
  googleCalendar: { ...base, vercelDomain: 'https://gluck-froh-und-n-br5l.vercel.app/some/path?x=1' }
})!;
assert.equal(stripped.googleCalendar?.vercelDomain, 'https://gluck-froh-und-n-br5l.vercel.app');

// --- 1) Dexie wipe wiring (node has no IndexedDB: unavailable, no throw) ---
assert.equal(await dexieCacheClearAll(), 'unavailable');
dexieCacheClose(); // must not throw with no open DB

const storageSrc = read('src/services/storageService.ts');
assert.match(storageSrc, /dexieCacheClearAll/, 'storage.clearNow must clear the Dexie cache DB');
assert.match(storageSrc, /Dexie cache clear failed/, 'a failed Dexie clear must fail the wipe loudly');

const cloudSrc = read('src/shared/firebaseCloudSync.ts');
assert.match(cloudSrc, /dexieCacheClose/, 'device wipe must close Dexie before deleteDatabase');

console.log('syncOtaStorageTeam6_20261221: all assertions passed');
