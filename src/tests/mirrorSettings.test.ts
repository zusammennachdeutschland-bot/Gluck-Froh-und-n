/**
 * Unit tests for the recording-mirror provider settings
 * (src/shared/mirrorSettings.ts). Pure logic + injected readers/writers —
 * no secrets, no network, no Firebase SDK import.
 *
 * Covers: parse defaults / invalid values / unknown provider strings,
 * load with an injected reader (missing doc → default; valid doc → its
 * provider + player id; reader failure → default), and the save payload
 * shape via the injected writer (provider only + ownerUid + updatedAt,
 * ownerUid omitted when signed out, merge-safe). The live Firestore
 * write itself (default writer path) is covered by manual verification
 * in the app — no established Firestore-write mock exists in this repo.
 *
 * Run: ./node_modules/.bin/tsx src/tests/mirrorSettings.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_MIRROR_PROVIDER,
  MIRROR_SETTINGS_COLLECTION,
  MIRROR_SETTINGS_DOC,
  buildMirrorProviderSavePayload,
  loadMirrorProvider,
  parseMirrorSettings,
  saveMirrorProvider,
  type MirrorProviderSavePayload
} from '../shared/mirrorSettings';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');

let passed = 0;
function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  return Promise.resolve()
    .then(fn)
    .then(() => {
      passed += 1;
      console.log(`ok - ${name}`);
    })
    .catch((err) => {
      console.error(`FAIL - ${name}`);
      throw err;
    });
}

async function main(): Promise<void> {
  // --- constants -------------------------------------------------------
  await check('collection/doc ids are mirror_settings/provider', () => {
    assert.equal(MIRROR_SETTINGS_COLLECTION, 'mirror_settings');
    assert.equal(MIRROR_SETTINGS_DOC, 'provider');
    // S4 (sixth-pass 2026-12-07): the default is YouTube (Server 1) —
    // Dailymotion has been account-blocked with 403 since 2026-12-05.
    assert.equal(DEFAULT_MIRROR_PROVIDER, 'youtube');
  });

  // --- parseMirrorSettings: defaults -----------------------------------
  await check('parse: null → default youtube', () => {
    assert.deepEqual(parseMirrorSettings(null), { provider: 'youtube' });
  });
  await check('parse: undefined → default youtube', () => {
    assert.deepEqual(parseMirrorSettings(undefined), { provider: 'youtube' });
  });
  await check('parse: non-object (string/number/array) → default', () => {
    assert.deepEqual(parseMirrorSettings('youtube'), { provider: 'youtube' });
    assert.deepEqual(parseMirrorSettings(42), { provider: 'youtube' });
    assert.deepEqual(parseMirrorSettings(['youtube']), { provider: 'youtube' });
  });
  await check('parse: {} (missing provider) → default', () => {
    assert.deepEqual(parseMirrorSettings({}), { provider: 'youtube' });
  });
  await check('parse: unknown provider string → default', () => {
    assert.deepEqual(parseMirrorSettings({ provider: 'vimeo' }), { provider: 'youtube' });
    assert.deepEqual(parseMirrorSettings({ provider: 'YOUTUBE' }), { provider: 'youtube' });
    assert.deepEqual(parseMirrorSettings({ provider: '' }), { provider: 'youtube' });
    assert.deepEqual(parseMirrorSettings({ provider: 1 }), { provider: 'youtube' });
  });

  // --- parseMirrorSettings: valid docs ----------------------------------
  await check('parse: youtube doc keeps provider', () => {
    assert.deepEqual(parseMirrorSettings({ provider: 'youtube' }), { provider: 'youtube' });
  });
  await check('parse: dailymotion doc keeps provider', () => {
    assert.deepEqual(parseMirrorSettings({ provider: 'dailymotion' }), {
      provider: 'dailymotion'
    });
  });
  await check('parse: both doc keeps provider', () => {
    assert.deepEqual(parseMirrorSettings({ provider: 'both' }), { provider: 'both' });
  });
  await check('parse: valid doc keeps player id + ownerUid + updatedAt', () => {
    const stamp = { seconds: 123 };
    assert.deepEqual(
      parseMirrorSettings({
        provider: 'dailymotion',
        dailymotionPlayerId: 'x9abc',
        ownerUid: 'uid-1',
        updatedAt: stamp
      }),
      { provider: 'dailymotion', dailymotionPlayerId: 'x9abc', ownerUid: 'uid-1', updatedAt: stamp }
    );
  });
  await check('parse: blank player id / ownerUid are dropped', () => {
    assert.deepEqual(
      parseMirrorSettings({ provider: 'youtube', dailymotionPlayerId: '  ', ownerUid: '' }),
      { provider: 'youtube' }
    );
  });
  await check('parse: unknown provider still keeps player id (runner-owned field survives)', () => {
    assert.deepEqual(parseMirrorSettings({ provider: 'vimeo', dailymotionPlayerId: 'x9abc' }), {
      provider: 'youtube',
      dailymotionPlayerId: 'x9abc'
    });
  });

  // --- loadMirrorProvider: injected reader -------------------------------
  await check('load: missing doc (null) → default', async () => {
    assert.deepEqual(await loadMirrorProvider(async () => null), {
      provider: 'youtube'
    });
  });
  await check('load: valid doc → its provider + player id', async () => {
    assert.deepEqual(
      await loadMirrorProvider(async () => ({
        provider: 'youtube',
        dailymotionPlayerId: 'x9abc',
        ownerUid: 'uid-1'
      })),
      { provider: 'youtube', dailymotionPlayerId: 'x9abc', ownerUid: 'uid-1' }
    );
  });
  await check('load: invalid doc → default', async () => {
    assert.deepEqual(await loadMirrorProvider(async () => ({ provider: 'vimeo' })), {
      provider: 'youtube'
    });
  });
  await check('load: reader throws → default, never throws', async () => {
    assert.deepEqual(
      await loadMirrorProvider(async () => {
        throw new Error('permission-denied');
      }),
      { provider: 'youtube' }
    );
  });

  // --- buildMirrorProviderSavePayload ------------------------------------
  await check('payload: provider + ownerUid + updatedAt', () => {
    assert.deepEqual(buildMirrorProviderSavePayload('youtube', 'uid-1', 'TS'), {
      provider: 'youtube',
      ownerUid: 'uid-1',
      updatedAt: 'TS'
    });
  });
  await check('payload: signed out (null uid) → ownerUid key omitted, never undefined', () => {
    const payload = buildMirrorProviderSavePayload('dailymotion', null, 'TS');
    assert.deepEqual(payload, { provider: 'dailymotion', updatedAt: 'TS' });
    assert.equal('ownerUid' in payload, false);
  });
  await check('payload: blank uid → omitted; never carries dailymotionPlayerId', () => {
    const payload = buildMirrorProviderSavePayload('both', '   ', 'TS');
    assert.deepEqual(payload, { provider: 'both', updatedAt: 'TS' });
    assert.equal('dailymotionPlayerId' in payload, false);
  });

  // --- saveMirrorProvider: injected writer -------------------------------
  await check('save: injected writer receives exact payload (youtube, signed in)', async () => {
    const seen: MirrorProviderSavePayload[] = [];
    await saveMirrorProvider('youtube', {
      ownerUid: 'uid-1',
      updatedAt: 'TS',
      writeDoc: async (payload) => {
        seen.push(payload);
      }
    });
    assert.deepEqual(seen, [{ provider: 'youtube', ownerUid: 'uid-1', updatedAt: 'TS' }]);
  });
  await check('save: injected writer receives payload without ownerUid when signed out', async () => {
    const seen: MirrorProviderSavePayload[] = [];
    await saveMirrorProvider('dailymotion', {
      ownerUid: null,
      updatedAt: 'TS',
      writeDoc: async (payload) => {
        seen.push(payload);
      }
    });
    assert.deepEqual(seen, [{ provider: 'dailymotion', updatedAt: 'TS' }]);
    assert.equal('ownerUid' in seen[0], false);
  });
  await check('save: writer failure propagates (caller toasts + reverts)', async () => {
    await assert.rejects(
      saveMirrorProvider('both', {
        ownerUid: 'uid-1',
        updatedAt: 'TS',
        writeDoc: async () => {
          throw new Error('unavailable');
        }
      }),
      /unavailable/
    );
  });

  // Split 2026-12-06: w4's R1-2 pulled mirrorSettings into the server
  // graph and its lazy import('./firebaseCloudSync') broke the Vercel
  // NodeNext compile (TS2835) and the bundle-isolation guard. The core
  // must stay free of any browser Firebase reference, and the server
  // must import the core, never the client wrapper.
  await check('server imports the browser-free settings core, never the wrapper (source pin)', () => {
    const coreSrc = read('src/shared/mirrorSettingsCore.ts');
    assert.ok(!coreSrc.includes('firebaseCloudSync'), 'core must never reference the browser Firebase sync module');
    assert.ok(!coreSrc.includes('import('), 'core must have no dynamic imports (NodeNext TS2835)');
    const serverSrc = read('src/api/expressApp.ts');
    assert.ok(serverSrc.includes("from '../shared/mirrorSettingsCore.js'"), 'server must import the settings core');
    assert.ok(!serverSrc.includes("from '../shared/mirrorSettings.js'"), 'server must NOT import the browser wrapper');
  });

  // --- F4 pin (fourth-pass review 2026-12-07) -------------------------
  // The L23 key pin denied every Settings provider switch once the
  // runner had merged dailymotionPlayerId into mirror_settings/provider:
  // the post-write doc has four keys, hasOnly(['provider','ownerUid',
  // 'updatedAt']) fails, PERMISSION_DENIED — the escape hatch off dead
  // Dailymotion was the switch that was broken. The fix allows the
  // runner-owned key in the post-write doc but forbids the client from
  // ever adding/changing/deleting it, via the diff guard
  // `request.resource.data.diff(resource.data).affectedKeys()
  //  .hasOnly(['provider','ownerUid','updatedAt'])`.
  //
  // No Firestore emulator exists in this repo, so the pin is twofold:
  // (a) a source pin asserting the rule text carries both the key and
  // the guard, and (b) a JS mirror of the rule's key logic (same
  // semantics: post-write keys + affected-keys set) exercised over the
  // exact save-over-a-doc-that-already-carries-the-player-id case plus
  // the tamper cases. If the rule text drifts, (a) fails; if the
  // intended semantics change, (b) must be updated with it.
  await check('F4: rules update allows dailymotionPlayerId in post-write keys + diff guard (source pin)', () => {
    const rulesSrc = read('firestore.rules');
    const updateBlock = rulesSrc.match(
      /match \/mirror_settings\/\{docId\} \{[\s\S]*?allow update: if isSignedIn\(\)([\s\S]*?);/
    );
    assert.ok(updateBlock, 'firestore.rules must have a mirror_settings update rule');
    const rule = updateBlock![1];
    assert.ok(
      rule.includes("incoming().keys().hasOnly(['provider', 'ownerUid', 'updatedAt', 'dailymotionPlayerId', 'telegramEnabled'])"),
      'update rule must allow dailymotionPlayerId in the post-write key set'
    );
    assert.ok(
      rule.includes("request.resource.data.diff(resource.data).affectedKeys().hasOnly(['provider', 'ownerUid', 'updatedAt'])"),
      'update rule must pin the diff guard so the client can never add/change/delete dailymotionPlayerId'
    );
    // The create rule must NOT allow the key: the client never creates
    // the doc carrying a player id (the runner merges it later).
    const createBlock = rulesSrc.match(
      /match \/mirror_settings\/\{docId\} \{[\s\S]*?allow create: if isSignedIn\(\)([\s\S]*?);/
    );
    assert.ok(createBlock, 'firestore.rules must have a mirror_settings create rule');
    assert.ok(
      createBlock![1].includes("incoming().keys().hasOnly(['provider', 'ownerUid', 'updatedAt'])"),
      'create rule must still pin keys to provider/ownerUid/updatedAt only'
    );
    assert.ok(
      !createBlock![1].includes('dailymotionPlayerId'),
      'create rule must never mention dailymotionPlayerId'
    );
  });

  await check('F4: save provider over a doc already carrying dailymotionPlayerId is allowed (rule mirror)', () => {
    // JS mirror of the mirror_settings update rule's key logic:
    // incoming keys must be within the 4 allowed keys, and the set of
    // keys whose value differs from the existing doc (added/removed/
    // changed) must be within provider/ownerUid/updatedAt.
    const updateAllowed = (existing: Record<string, unknown>, incoming: Record<string, unknown>): boolean => {
      const allowedKeys = ['provider', 'ownerUid', 'updatedAt', 'dailymotionPlayerId'];
      if (!Object.keys(incoming).every((k) => allowedKeys.includes(k))) return false;
      const allKeys = new Set([...Object.keys(existing), ...Object.keys(incoming)]);
      const affected = [...allKeys].filter((k) => existing[k] !== incoming[k]);
      return affected.every((k) => ['provider', 'ownerUid', 'updatedAt'].includes(k));
    };
    const existing = {
      provider: 'dailymotion',
      ownerUid: 'uid-1',
      updatedAt: 'T1',
      dailymotionPlayerId: 'x9abc'
    };
    // The live F4 case: app saves { provider, ownerUid, updatedAt }
    // with merge over the doc above — the merged doc keeps the player
    // id untouched, only provider/updatedAt change.
    const merged = { ...existing, provider: 'youtube', updatedAt: 'T2' };
    assert.equal(updateAllowed(existing, merged), true, 'provider switch over a doc carrying dailymotionPlayerId must be allowed');
    // Same switch on a doc that never had a player id (pre-runner).
    const fresh = { provider: 'dailymotion', ownerUid: 'uid-1', updatedAt: 'T1' };
    assert.equal(
      updateAllowed(fresh, { ...fresh, provider: 'both', updatedAt: 'T2' }),
      true,
      'provider switch on a doc without dailymotionPlayerId must be allowed'
    );
    // Tamper cases — the client must never touch the runner-owned key.
    assert.equal(
      updateAllowed(existing, { ...merged, dailymotionPlayerId: 'forged' }),
      false,
      'client changing dailymotionPlayerId must be denied'
    );
    const { dailymotionPlayerId: _dropped, ...deleted } = merged;
    assert.equal(updateAllowed(existing, deleted), false, 'client deleting dailymotionPlayerId must be denied');
    assert.equal(
      updateAllowed(fresh, { ...fresh, provider: 'youtube', updatedAt: 'T2', dailymotionPlayerId: 'x9abc' }),
      false,
      'client adding dailymotionPlayerId must be denied'
    );
    assert.equal(
      updateAllowed(existing, { ...merged, evil: 1 }),
      false,
      'client adding an unrelated key must be denied'
    );
  });

  await check('F4: saveMirrorProvider payload never carries dailymotionPlayerId (merge-safe by construction)', () => {
    // The app payload is only { provider, ownerUid?, updatedAt } — the
    // merge preserves the runner-owned key server-side; the client
    // never writes it. (Also covered above; repeated here so the F4
    // regression is visible in this file's own save-path checks.)
    const payload = buildMirrorProviderSavePayload('youtube', 'uid-1', 'TS');
    assert.equal('dailymotionPlayerId' in payload, false);
  });

  // --- Orphan doc claim (2026-12-09 live failure) ---------------------
  // The runner's player-id merge created mirror_settings/provider with
  // ONLY { dailymotionPlayerId, updatedAt } (no provider, no ownerUid)
  // before the teacher ever saved a provider. The old rules then denied
  // every client get/update (existing().ownerUid errors when absent),
  // load fell back to default 'youtube' in the UI while the runner
  // resolved the missing provider to 'dailymotion', and the Settings
  // switch toasted "could not be saved". The rules must let a signed-in
  // teacher CLAIM an ownerless doc (writing their own uid), and must
  // tolerate the runner-owned telegramEnabled kill-switch key being
  // present (diff guard still forbids the client touching it).
  await check('orphan doc: rules allow claiming ownerless mirror_settings + telegramEnabled present (source pin)', () => {
    const rulesSrc = read('firestore.rules');
    const block = rulesSrc.match(/match \/mirror_settings\/\{docId\} \{([\s\S]*?)\n    \}/);
    assert.ok(block, 'firestore.rules must have a mirror_settings block');
    const rule = block![1];
    // S8-53 supersedes the any-signed-in claim: get/create/update are
    // pinned to the teacher uid, who may read/reclaim the doc in every
    // state (missing, ownerless orphan, own, or occupied).
    assert.ok(
      rule.includes("request.auth.uid == 'oGDnAuh9HMYRklNcfTmlGpkyT3r1'"),
      'mirror_settings must be pinned to the teacher uid (S8-53)'
    );
    assert.ok(
      rule.includes("incoming().keys().hasOnly(['provider', 'ownerUid', 'updatedAt', 'dailymotionPlayerId', 'telegramEnabled'])"),
      'update rule must allow runner-owned telegramEnabled in the post-write key set'
    );
    assert.ok(
      rule.includes("request.resource.data.diff(resource.data).affectedKeys().hasOnly(['provider', 'ownerUid', 'updatedAt'])"),
      'diff guard must still forbid client touching runner-owned keys'
    );
  });

  console.log(`\nAll ${passed} mirrorSettings checks passed.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
