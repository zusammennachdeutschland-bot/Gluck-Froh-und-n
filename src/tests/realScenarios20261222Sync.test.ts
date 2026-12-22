/**
 * REAL scenarios 2026-12-22 — Area 6: sync / storage / backup / OTA.
 * Abdo's actual flows: pair phone<->PC with ONE code/QR, edit on both
 * while offline, delete on one while the other still holds a copy,
 * localStorage essentially full (~5MB), backup to a new phone incl.
 * worship + Boody soul/memory, hostile backup file, OTA check on
 * mobile data with Wi-Fi-only on, stale manifest, rollback.
 * Unwired (not in package.json test chain).
 */
import assert from 'node:assert/strict';
import { createPairingPayload, parsePairingPayload } from '../services/sync/qrCodeService';
import { mergeEntities, mergePurgedTombstones, enforcePurgedTombstonesOnWorkspace } from '../services/sync/mergeEngine';
import { sanitizeIntegrationSyncState, mergeIntegrationSyncState } from '../services/integrationSyncState';
import { collectBackupLocalState, restoreBackupLocalState, sanitizeBackupLocalState, captureBackupLocalStateExact, restoreBackupLocalStateExact } from '../services/backupLocalState';
import { __setDexieCacheTestStore, dexieCacheAvailable, dexieCacheGet, dexieCachePut, dexieCachePutVerified, migrateLocalStorageJsonToDexie, safeLocalStorageWrite, safeLocalStorageRead, dexieCacheClearAll } from '../services/dexieCacheDb';
import { partitionBackupPayload } from '../services/firebaseWorkspaceSync';
import { shouldWaitForWifi, readWifiOnlyUpdateSetting, writeWifiOnlyUpdateSetting } from '../shared/appUpdateInstallerPlugin';
import { shouldApplyOta, isOtaDowngrade, isOtaUpToDateVerdictTrusted, chooseOtaManifestHit, nextOtaRollbackState, shouldCountOtaRollback, shouldThrottleOtaCheck, otaManifestCacheBustUrl, pickReadyBundleFromDevice } from '../shared/otaUpdate';

let n = 0;
const ok = (name: string) => { n++; console.log(`[PASS] ${name}`); };
const T = Date.now();

// --- Pairing: ONE action -------------------------------------------------
{
  // Phone shows QR, PC scans once: PIN + device ride inside, no second code.
  const qr = createPairingPayload('phone-1', 'Honor 600', '483920', 2, T);
  const parsed = parsePairingPayload(qr);
  assert.equal(parsed.valid, true);
  assert.equal(parsed.expired, false);
  assert.equal(parsed.payload?.pin, '483920');
  assert.equal(parsed.payload?.deviceId, 'phone-1');
  ok('pairing: one QR scan carries PIN+device (no code on both devices)');

  // Or he types the single 6-digit code shown on the other device.
  const typed = parsePairingPayload('483920');
  assert.equal(typed.valid, true);
  assert.equal(typed.payload?.pin, '483920');
  ok('pairing: single typed 6-digit code accepted');

  // Yesterday's screenshot of the QR must not pair today.
  const stale = parsePairingPayload(createPairingPayload('phone-1', 'Honor 600', '483920', 2, T - 60 * 60 * 1000));
  assert.equal(stale.expired, true);
  ok('pairing: hour-old QR is expired');

  // A QR from some other app never pairs.
  const foreign = parsePairingPayload(JSON.stringify({ app: 'other', pin: '123456', ts: T }));
  assert.equal(foreign.valid, false);
  ok('pairing: foreign-app QR rejected');
}

// --- Merge conflicts: newest wins ---------------------------------------
{
  // Edited price on PC (newer) vs phone copy (older): PC wins.
  const local: any[] = [{ id: 'g1', name: 'Klasse 5', pricePerSession: 150, updatedAt: T - 1000, originRevision: 3 }];
  const incoming: any[] = [{ id: 'g1', name: 'Klasse 5', pricePerSession: 200, updatedAt: T, originRevision: 4 }];
  const merged = mergeEntities(local, incoming, 'group').merged;
  assert.equal(merged.find((g: any) => g.id === 'g1')?.pricePerSession, 200);
  // And the reverse direction: stale incoming must not roll back the edit.
  const back = mergeEntities(incoming, local, 'group').merged;
  assert.equal(back.find((g: any) => g.id === 'g1')?.pricePerSession, 200);
  ok('merge: newest edit wins, stale copy cannot roll it back');
}

// --- Tombstones prevent resurrection ------------------------------------
{
  // Lesson deleted on phone; PC was offline with an older live copy.
  const local: any[] = [{ id: 'l1', groupId: 'g1', updatedAt: T, originRevision: 5, deleted: true }];
  const incoming: any[] = [{ id: 'l1', groupId: 'g1', updatedAt: T - 86400000, originRevision: 2 }];
  const merged = mergeEntities(local, incoming, 'lesson').merged;
  assert.equal(merged.find((l: any) => l.id === 'l1')?.deleted, true);
  ok('tombstone: deleted lesson not resurrected by older live copy');

  // Purged (permanent) tombstones sweep lesson/student/group/set copies
  // that arrive later from the other device.
  const purged = mergePurgedTombstones([], [
    { id: 'l9', type: 'lesson', purgedAt: new Date(T).toISOString(), updatedAt: T, originRevision: 9 } as any,
    { id: 's9', type: 'student', purgedAt: new Date(T).toISOString(), updatedAt: T, originRevision: 9 } as any,
    { id: 'g9', type: 'group', purgedAt: new Date(T).toISOString(), updatedAt: T, originRevision: 9 } as any,
    { id: 'set9', type: 'lernstudioSet', purgedAt: new Date(T).toISOString(), updatedAt: T, originRevision: 9 } as any,
  ]);
  const ws: any = {
    lessons: [{ id: 'l9', groupId: 'g1', updatedAt: T - 1000 }, { id: 'l10', groupId: 'g1', updatedAt: T - 1000 }],
    students: [{ id: 's9', groupId: 'g1', updatedAt: T - 1000 }],
    groups: [{ id: 'g9', updatedAt: T - 1000 }],
    lernstudioSets: [{ id: 'set9', updatedAt: T - 1000 }],
    recentlyDeleted: { students: [], groups: [], lessons: [], purgedRecords: purged },
  };
  enforcePurgedTombstonesOnWorkspace(ws);
  assert.deepEqual(ws.lessons.map((l: any) => l.id), ['l10']);
  assert.equal(ws.students.length, 0);
  assert.equal(ws.groups.length, 0);
  assert.equal(ws.lernstudioSets.length, 0);
  ok('tombstone: purged lesson/student/group/set swept, live lesson kept');
}

// --- Teacher sets: P2P only, never Firestore ----------------------------
{
  const cats = partitionBackupPayload({
    lernstudioSets: [{ id: 'set1', name: 'Wohnen', words: [{ german: 'das Haus' }] }],
    homeworkAssignments: [],
    students: [{ id: 's1' }],
  }, 'uid-1');
  assert.deepEqual((cats as any).lernstudio_data.lernstudioSets, []);
  assert.ok(!JSON.stringify(cats).includes('das Haus'));
  ok('teacher sets: Firestore workspace payload carries zero teacher sets');
}

// --- Integration sync: non-secret only ----------------------------------
{
  const dirty = sanitizeIntegrationSyncState({
    zoom: {
      connected: true, hasCredentials: true, hostEmail: 'a@b.c', planType: 'licensed',
      maskedAccountId: 'abc••••••••wxyz', updatedAt: T,
      clientSecret: 'SUPER-SECRET', apiKey: 'KEY-123', accessToken: 'tok',
    },
    grain: {
      connected: true, hasToken: true, maskedToken: 'grain_pat_••••••••wxyz', updatedAt: T,
      token: 'grain_pat_FULLSECRETVALUE', apiToken: 'FULL',
    },
    googleCalendar: {
      connected: true, accountEmail: 'a@b.c', calendarId: 'primary', updatedAt: T,
      refreshToken: 'REFRESH-SECRET', accessToken: 'ACCESS-SECRET',
    },
  });
  const json = JSON.stringify(dirty);
  for (const secret of ['SUPER-SECRET', 'KEY-123', 'FULLSECRETVALUE', 'REFRESH-SECRET', 'ACCESS-SECRET']) {
    assert.ok(!json.includes(secret), `secret leaked: ${secret}`);
  }
  assert.equal(dirty?.zoom?.hostEmail, 'a@b.c');
  ok('integration sync: Zoom/Grain/Google secrets never enter the synced record');

  // An unmasked id is a secret in disguise: dropped, not synced.
  const unmasked = sanitizeIntegrationSyncState({
    zoom: { connected: true, maskedAccountId: 'fullaccountid123456', updatedAt: T },
  });
  assert.equal(unmasked?.zoom?.maskedAccountId, undefined);
  ok('integration sync: unmasked account id dropped');

  // Disconnect on phone propagates; PC identity does not resurrect.
  const merged = mergeIntegrationSyncState(
    { zoom: { connected: true, hostEmail: 'a@b.c', hasCredentials: true, updatedAt: T - 1000 } } as any,
    { zoom: { connected: false, disconnectedAt: T, updatedAt: T } } as any,
  );
  assert.equal(merged?.zoom?.connected, false);
  assert.equal(merged?.zoom?.hostEmail, undefined);
  ok('integration sync: disconnect tombstone clears identity on the peer');
}

// --- localStorage full (~5MB): writes guarded ---------------------------
{
  const fullStore = {
    getItem: (_k: string) => null,
    setItem: (_k: string, _v: string) => { const e: any = new Error('quota'); e.name = 'QuotaExceededError'; throw e; },
    removeItem: (_k: string) => {},
  };
  // Backup restore onto a full store: no throw, honest written-list.
  const written = restoreBackupLocalState({ gluck_assistant_soul: 'روح بودي' }, fullStore as any);
  assert.deepEqual(written, []);
  ok('storage full: backup restore skips quota failures, reports none written');

  // Exact rollback onto full store reports failures, never throws.
  const failures = restoreBackupLocalStateExact({ gluck_assistant_soul: 'x' }, fullStore as any);
  assert.deepEqual(failures, ['gluck_assistant_soul']);
  ok('storage full: exact rollback names the failed key');

  // Wi-Fi-only toggle on full storage: session value still honoured
  // (card and OTA agree), persistence failure reported honestly.
  const persisted = writeWifiOnlyUpdateSetting(true, fullStore as any);
  assert.equal(persisted, false);
  assert.equal(readWifiOnlyUpdateSetting(fullStore as any), true);
  writeWifiOnlyUpdateSetting(false, fullStore as any);
  assert.equal(readWifiOnlyUpdateSetting(fullStore as any), false);
  ok('storage full: Wi-Fi-only toggle honoured in-session, failure reported');
}

// --- Dexie migration + IndexedDB-unavailable fallback -------------------
async function dexieScenarios() {
  // IndexedDB unavailable (node / blocked WebView): every op degrades.
  __setDexieCacheTestStore(null);
  assert.equal(dexieCacheAvailable(), false);
  assert.equal(await dexieCacheGet('k'), null);
  assert.equal(await dexieCachePut('k', { a: 1 }), false);
  assert.equal(await dexieCacheClearAll(), 'unavailable');
  ok('dexie: IndexedDB unavailable degrades to null/false, never throws');

  // Migration keeps the legacy localStorage copy when Dexie is down.
  const backing = new Map<string, string>([['grain_rules', JSON.stringify([{ id: 1 }])]]);
  (globalThis as any).localStorage = {
    getItem: (k: string) => backing.get(k) ?? null,
    setItem: (k: string, v: string) => { backing.set(k, v); },
    removeItem: (k: string) => { backing.delete(k); },
  };
  const kept = await migrateLocalStorageJsonToDexie('grain_rules');
  assert.equal(kept.result, 'kept-legacy');
  assert.ok(backing.has('grain_rules'));
  ok('dexie: migration with Dexie down keeps legacy copy (sole copy safe)');

  // With Dexie up: verified put, migration moves + removes legacy.
  __setDexieCacheTestStore(new Map());
  assert.equal(await dexieCachePutVerified('k2', { v: 2 }), true);
  assert.deepEqual(await dexieCacheGet('k2'), { v: 2 });
  const moved = await migrateLocalStorageJsonToDexie('grain_rules');
  assert.equal(moved.result, 'migrated');
  assert.ok(!backing.has('grain_rules'));
  assert.deepEqual(await dexieCacheGet('grain_rules'), [{ id: 1 }]);
  ok('dexie: verified migration moves value and drops legacy copy');
  __setDexieCacheTestStore(null);
  delete (globalThis as any).localStorage;
}

// --- Backup round-trip incl. worship/Boody + hostile keys ---------------
{
  const phone = new Map<string, string>([
    ['dl_worship_settings_v1', JSON.stringify({ method: 'egyptian' })],
    ['gluck.worship.azkarProgress.v1', JSON.stringify({ morning: 12 })],
    ['gluck_assistant_soul', 'أنا بودي، مساعد هير عبد الرحمن'],
    ['gluck_assistant_memory', JSON.stringify(['جودي حصتها الجمعة'])],
    ['gluck_assistant_tasks', JSON.stringify([{ title: 'راجع الواجب' }])],
    ['gluck.worship.racePid', 'device-secret-id'],
    ['some_portal_token', 'tok-secret'],
  ]);
  const phoneStore = { getItem: (k: string) => phone.get(k) ?? null, setItem: (k: string, v: string) => { phone.set(k, v); } };
  const exported = collectBackupLocalState(phoneStore as any);
  assert.equal(exported['gluck_assistant_soul'], 'أنا بودي، مساعد هير عبد الرحمن');
  assert.ok(exported['dl_worship_settings_v1']);
  assert.ok(!('gluck.worship.racePid' in exported));
  assert.ok(!('some_portal_token' in exported));
  ok('backup: worship + Boody soul/memory/tasks exported, identity/tokens excluded');

  // New phone restore round-trip.
  const newPhone = new Map<string, string>();
  const newStore = { getItem: (k: string) => newPhone.get(k) ?? null, setItem: (k: string, v: string) => { newPhone.set(k, v); } };
  const written = restoreBackupLocalState(exported, newStore as any);
  assert.equal(written.length, Object.keys(exported).length);
  assert.equal(newPhone.get('gluck_assistant_memory'), JSON.stringify(['جودي حصتها الجمعة']));
  ok('backup: restore on new phone brings worship + Boody back');

  // Hostile backup file: prototype pollution + secret keys + oversize.
  const hostile = JSON.parse('{"__proto__":{"polluted":true},"constructor":"x","gluck_assistant_soul":"ok","zoom_secret":"leak","dl_worship_settings_v1":123}');
  const clean = sanitizeBackupLocalState(hostile);
  assert.deepEqual(clean, { gluck_assistant_soul: 'ok' });
  assert.equal(({} as any).polluted, undefined);
  const writtenHostile = restoreBackupLocalState(hostile, newStore as any);
  assert.deepEqual(writtenHostile, ['gluck_assistant_soul']);
  assert.equal(({} as any).polluted, undefined);
  ok('backup: hostile keys (__proto__/secrets/non-string) dropped, no pollution');

  // Exact capture/rollback: undo a restore removes keys it added.
  const before = captureBackupLocalStateExact({ getItem: () => null, setItem: () => {} } as any);
  const store2 = new Map<string, string>([['gluck_assistant_soul', 'restored']]);
  const failures = restoreBackupLocalStateExact(before, {
    getItem: (k: string) => store2.get(k) ?? null,
    setItem: (k: string, v: string) => { store2.set(k, v); },
    removeItem: (k: string) => { store2.delete(k); },
  } as any);
  assert.deepEqual(failures, []);
  assert.ok(!store2.has('gluck_assistant_soul'));
  ok('backup: exact rollback removes keys the restore added');
}

// --- OTA states ----------------------------------------------------------
{
  const sha = 'a'.repeat(64);
  const manifest: any = { version: 'abc1234', checksum: sha, builtAt: new Date(T).toISOString(), size: 5_000_000 };
  assert.equal(shouldApplyOta(manifest, 'def5678', null), true);
  assert.equal(shouldApplyOta(manifest, 'abc1234', null), false); // already running
  assert.equal(shouldApplyOta(manifest, 'def5678', 'abc1234'), false); // failed before
  assert.equal(shouldApplyOta({ version: 'abc1234' }, 'def5678', null), false); // no checksum
  ok('ota: apply only a checksummed, different, not-previously-failed version');

  // Wi-Fi-only ON (default) blocks mobile data; Wi-Fi/ethernet pass.
  assert.equal(shouldWaitForWifi(true, 'cellular' as any), true);
  assert.equal(shouldWaitForWifi(true, 'unknown' as any), true);
  assert.equal(shouldWaitForWifi(true, 'wifi' as any), false);
  assert.equal(shouldWaitForWifi(true, 'ethernet' as any), false);
  assert.equal(shouldWaitForWifi(false, 'cellular' as any), false);
  ok('ota: Wi-Fi-only blocks cellular/unknown, allows wifi/ethernet');

  // Stale cached manifest naming the running version must not read
  // as "latest" when a fresher different-version hit exists.
  const staleHit: any = { manifest: { version: 'old1111', checksum: sha, builtAt: new Date(T - 86400000).toISOString() }, bundleUrl: 'x', sizeBytes: 1, source: 'github' };
  const freshHit: any = { manifest: { version: 'new2222', checksum: sha, builtAt: new Date(T).toISOString() }, bundleUrl: 'y', sizeBytes: 1, source: 'vercel' };
  assert.equal(chooseOtaManifestHit([staleHit, freshHit], 'old1111', T)?.manifest.version, 'new2222');
  ok('ota: stale cached manifest does not hide a published update');

  // Lagging Vercel manifest older than running build = downgrade.
  const lagging: any = { version: 'old9999', checksum: sha, builtAt: new Date(T - 86400000).toISOString() };
  assert.equal(isOtaDowngrade(lagging, 'vercel', null, T), true);
  assert.equal(isOtaUpToDateVerdictTrusted({ ...lagging, version: 'run1111' }, 'vercel', 'run1111', null, T, T), false);
  ok('ota: lagging fallback manifest is a downgrade, never "up to date"');

  // Cache-bust actually changes the URL each check.
  assert.ok(otaManifestCacheBustUrl('https://x/manifest.json', T).includes(`t=${T}`));
  ok('ota: manifest fetch is cache-busted');

  // Auto-check throttle: boot spam throttled, manual always runs.
  assert.equal(shouldThrottleOtaCheck(false, T - 60_000, T), true);
  assert.equal(shouldThrottleOtaCheck(true, T - 60_000, T), false);
  assert.equal(shouldThrottleOtaCheck(false, T - 10 * 60_000, T), false);
  ok('ota: auto-check throttled 5min, manual check always runs');

  // Rollback recognition: pending != running counts; cap marks failed;
  // same attempt not double-counted across restarts.
  const first = nextOtaRollbackState(null, 'bad1111', 'good2222');
  assert.equal(first.rolledBack, true);
  assert.equal(first.failedVersion, null);
  const second = nextOtaRollbackState(first.attempts, 'bad1111', 'good2222');
  assert.equal(second.failedVersion, 'bad1111');
  assert.equal(nextOtaRollbackState(null, 'good2222', 'good2222').rolledBack, false);
  assert.equal(shouldCountOtaRollback({ version: 'bad1111', id: 'a1', counted: true }, 'bad1111'), false);
  assert.equal(shouldApplyOta({ version: 'bad1111', checksum: sha }, 'good2222', second.failedVersion), false);
  ok('ota: rollback counted once per attempt, capped version never re-offered');

  // Ready bundle on device picked; deleted/downloading ones ignored.
  const ready = pickReadyBundleFromDevice([
    { id: 'b1', version: 'old1111', status: 'deleted', downloaded: T },
    { id: 'b2', version: 'new2222', status: 'pending', downloaded: T },
  ] as any, 'run0000');
  assert.equal((ready as any)?.version, 'new2222');
  ok('ota: ready bundle picked from device, deleted one ignored');
}

// --- Silent-fail store: write must not claim success ---------------------
{
  // Blocked/full WebView store that silently drops writes (the same
  // failure backupLocalState Round8 guards): caller (Grain learning
  // fallback) clears its delete-tombstone on a true return, so a
  // false success loses the records AND the tombstone.
  (globalThis as any).localStorage = {
    getItem: (_k: string) => null,
    setItem: (_k: string, _v: string) => { /* silently dropped */ },
    removeItem: (_k: string) => {},
  };
  assert.equal(safeLocalStorageWrite('grain_rules', '[]'), false);
  assert.equal(safeLocalStorageRead('grain_rules'), null);
  delete (globalThis as any).localStorage;
  ok('storage: silently-dropped write reported as failure, not success');
}

await dexieScenarios();
console.log(`\nrealScenarios20261222Sync: ${n} scenarios passed`);
