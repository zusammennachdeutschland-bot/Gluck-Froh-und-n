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
    assert.equal(DEFAULT_MIRROR_PROVIDER, 'dailymotion');
  });

  // --- parseMirrorSettings: defaults -----------------------------------
  await check('parse: null → default dailymotion', () => {
    assert.deepEqual(parseMirrorSettings(null), { provider: 'dailymotion' });
  });
  await check('parse: undefined → default dailymotion', () => {
    assert.deepEqual(parseMirrorSettings(undefined), { provider: 'dailymotion' });
  });
  await check('parse: non-object (string/number/array) → default', () => {
    assert.deepEqual(parseMirrorSettings('youtube'), { provider: 'dailymotion' });
    assert.deepEqual(parseMirrorSettings(42), { provider: 'dailymotion' });
    assert.deepEqual(parseMirrorSettings(['youtube']), { provider: 'dailymotion' });
  });
  await check('parse: {} (missing provider) → default', () => {
    assert.deepEqual(parseMirrorSettings({}), { provider: 'dailymotion' });
  });
  await check('parse: unknown provider string → default', () => {
    assert.deepEqual(parseMirrorSettings({ provider: 'vimeo' }), { provider: 'dailymotion' });
    assert.deepEqual(parseMirrorSettings({ provider: 'YOUTUBE' }), { provider: 'dailymotion' });
    assert.deepEqual(parseMirrorSettings({ provider: '' }), { provider: 'dailymotion' });
    assert.deepEqual(parseMirrorSettings({ provider: 1 }), { provider: 'dailymotion' });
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
      provider: 'dailymotion',
      dailymotionPlayerId: 'x9abc'
    });
  });

  // --- loadMirrorProvider: injected reader -------------------------------
  await check('load: missing doc (null) → default', async () => {
    assert.deepEqual(await loadMirrorProvider(async () => null), {
      provider: 'dailymotion'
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
      provider: 'dailymotion'
    });
  });
  await check('load: reader throws → default, never throws', async () => {
    assert.deepEqual(
      await loadMirrorProvider(async () => {
        throw new Error('permission-denied');
      }),
      { provider: 'dailymotion' }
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

  console.log(`\nAll ${passed} mirrorSettings checks passed.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
