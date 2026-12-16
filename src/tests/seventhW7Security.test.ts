/**
 * Seventh-pass W7 security/settings: S7-64..S7-68.
 * Run: ./node_modules/.bin/tsx src/tests/seventhW7Security.test.ts
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.MCP_TEACHER_UID = 'teacher_1';
delete process.env.ALLOW_TRUSTED_PREVIEW_SESSIONS;

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

let passed = 0;
async function check(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

const grainProxy: any = await import('../server/grainServerProxy.js');
const zoomProxy: any = await import('../server/zoomServerProxy.js');
const expressMod: any = await import('../api/expressApp.js');
const expressApp = expressMod.default;
const adminMod: any = await import('../server/firebaseAdmin.js');
const mirrorCommon: any = await import('../../scripts/grainMirrorCommon.mjs');

// --- S7-64: trusted-preview branch must be env-gated, non-production, origin-required
function fakeReq(headers: Record<string, string>, remoteAddress = '203.0.113.9') {
  return { headers, socket: { remoteAddress } } as any;
}
await check('S7-64 grain preview: no env flag => header+run.app origin rejected', () => {
  assert.equal(typeof grainProxy.isTrustedPreviewContainerRequest, 'function', 'exported for test');
  assert.equal(
    grainProxy.isTrustedPreviewContainerRequest(
      fakeReq({ 'x-grain-local-client': 'glueck-web', origin: 'https://x.run.app' })
    ),
    false
  );
});
await check('S7-64 grain preview: curl shape (header, no Origin) rejected even with flag', () => {
  process.env.ALLOW_TRUSTED_PREVIEW_SESSIONS = '1';
  process.env.NODE_ENV = 'development';
  try {
    assert.equal(
      grainProxy.isTrustedPreviewContainerRequest(fakeReq({ 'x-grain-local-client': 'glueck-web' })),
      false
    );
    assert.equal(
      grainProxy.isTrustedPreviewContainerRequest(
        fakeReq({ 'x-grain-local-client': 'glueck-web', origin: 'https://x.run.app' })
      ),
      true,
      'explicit non-prod preview opt-in still works'
    );
    process.env.NODE_ENV = 'production';
    assert.equal(
      grainProxy.isTrustedPreviewContainerRequest(
        fakeReq({ 'x-grain-local-client': 'glueck-web', origin: 'https://x.run.app' })
      ),
      false,
      'production ignores the preview flag'
    );
  } finally {
    delete process.env.ALLOW_TRUSTED_PREVIEW_SESSIONS;
    process.env.NODE_ENV = 'test';
  }
});
await check('S7-64 zoom preview: same gating', () => {
  assert.equal(typeof zoomProxy.isTrustedZoomPreviewRequest, 'function', 'exported for test');
  assert.equal(
    zoomProxy.isTrustedZoomPreviewRequest(
      fakeReq({ 'x-zoom-local-client': 'glueck-web', origin: 'https://x.run.app' })
    ),
    false
  );
  process.env.ALLOW_TRUSTED_PREVIEW_SESSIONS = '1';
  process.env.NODE_ENV = 'development';
  try {
    assert.equal(
      zoomProxy.isTrustedZoomPreviewRequest(fakeReq({ 'x-zoom-local-client': 'glueck-web' })),
      false
    );
    assert.equal(
      zoomProxy.isTrustedZoomPreviewRequest(
        fakeReq({ 'x-zoom-local-client': 'glueck-web', origin: 'https://x.run.app' })
      ),
      true
    );
  } finally {
    delete process.env.ALLOW_TRUSTED_PREVIEW_SESSIONS;
    process.env.NODE_ENV = 'test';
  }
});
await check('S7-64 client device ids are random+persisted, not predictable constants', () => {
  const grainSvc = read('src/services/grainService.ts');
  const zoomSvc = read('src/services/zoomService.ts');
  assert.ok(!grainSvc.includes("deviceId: 'web_teacher'"), 'grain no fixed web_teacher');
  assert.ok(!zoomSvc.includes("deviceId: 'local_teacher'"), 'zoom no fixed local_teacher');
  assert.ok(grainSvc.includes('randomUUID'), 'grain random device id');
  assert.ok(zoomSvc.includes('randomUUID'), 'zoom random device id');
});
await check('S7-64 legacy local_* vault migration is teacher-gated (source pin, both proxies)', () => {
  for (const f of ['src/server/grainServerProxy.ts', 'src/server/zoomServerProxy.ts']) {
    const src = read(f);
    assert.ok(src.includes('migrateLegacyLocal'), `${f} has legacy migration`);
    assert.ok(
      (src.includes('local_web_teacher') && src.includes('local_local_teacher')) ||
        src.includes('LEGACY_LOCAL_VAULT_UIDS'),
      `${f} knows legacy keys`
    );
    assert.ok(/MCP_TEACHER_UID|TEACHER_UID|resolveTeacherUid/.test(src), `${f} gates migration on teacher uid`);
  }
});

// --- S7-65: runner query filters by owner before limit; rules pin teacher uid
await check('S7-65 runner upload-request query filters ownerUid before limit', async () => {
  const calls: any[] = [];
  const chain: any = {
    where: (field: string, op: string, value: any) => {
      calls.push(['where', field, op, value]);
      return chain;
    },
    limit: (n: number) => {
      calls.push(['limit', n]);
      return chain;
    },
    get: async () => ({ docs: [] })
  };
  const db = { collection: () => chain };
  await mirrorCommon.listPendingYoutubeUploadRequests(db);
  const ownerWhere = calls.findIndex((c) => c[0] === 'where' && c[1] === 'ownerUid');
  const limitAt = calls.findIndex((c) => c[0] === 'limit');
  assert.ok(ownerWhere >= 0, `ownerUid where present: ${JSON.stringify(calls)}`);
  assert.equal(calls[ownerWhere][3], mirrorCommon.OWNER_UID);
  assert.ok(limitAt > ownerWhere, 'limit after owner filter');
});
await check('S7-65 rules: mirror_upload_requests create pinned to teacher uid', () => {
  const rules = read('firestore.rules');
  const block = rules.slice(rules.indexOf('match /mirror_upload_requests/{grainId}'));
  const createPart = block.slice(0, block.indexOf('allow update'));
  assert.ok(createPart.includes(mirrorCommon.OWNER_UID), 'create requires teacher uid literal');
});

// --- S7-67: MCP snapshot reads owner-scoped + limited, single read owner-checked
await check('S7-67 listAllSnapshots is owner-filtered and limited; loadSnapshot owner-checked', () => {
  const src = read('src/api/mcpServer.ts');
  const listFn = src.slice(src.indexOf('async function listAllSnapshots'));
  const listBody = listFn.slice(0, listFn.indexOf('\n}\n'));
  assert.ok(listBody.includes("where('ownerUid'"), 'where ownerUid');
  assert.ok(listBody.includes('.limit('), 'bounded limit');
  assert.ok(listBody.includes('MCP_TEACHER_UID') || listBody.includes('getOwnerUidOrError'), 'teacher uid source');
  const loadFn = src.slice(src.indexOf('async function loadSnapshotOrError'));
  const loadBody = loadFn.slice(0, loadFn.indexOf('\n}\n'));
  assert.ok(loadBody.includes('ownerUid'), 'single snapshot owner check');
});

// --- HTTP behaviour: S7-64 migration, S7-66 retract, S7-68 limits
const keyPair = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
});
expressMod.setGooglePublicCertsCacheForTesting(
  { w7_kid: keyPair.publicKey },
  Date.now() + 86400000
);
function bearer(uid: string): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = { alg: 'RS256', kid: 'w7_kid', typ: 'JWT' };
  const payload = {
    iss: 'https://securetoken.google.com/glueck-c8621',
    aud: 'glueck-c8621',
    sub: uid,
    email: 't@glueck.de',
    iat: nowSec - 10,
    auth_time: nowSec - 10,
    exp: nowSec + 3600
  };
  const unsigned = `${Buffer.from(JSON.stringify(header)).toString('base64url')}.${Buffer.from(
    JSON.stringify(payload)
  ).toString('base64url')}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsigned);
  return `${unsigned}.${signer.sign(keyPair.privateKey, 'base64url')}`;
}

const server = expressApp.listen(0);
const baseUrl = `http://127.0.0.1:${(server.address() as any).port}`;
const inMemDb = adminMod.getInMemoryAdminFirestore();
adminMod.resetAdminFirestoreForTesting();
adminMod.setAdminFirestoreOverrideForTesting(inMemDb);

try {
  await check('S7-64 remote-style session mint rejected without loopback/preview gate (source+loopback sanity)', async () => {
    // Real socket here is loopback, so minting works locally; the remote
    // rejection is covered by the isTrusted* unit checks above + strict
    // loopback. Assert loopback mint still works for local dev.
    const res = await fetch(`${baseUrl}/api/grain/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Grain-Local-Client': 'glueck-web' },
      body: JSON.stringify({ deviceId: 'web_teacher' })
    });
    assert.equal(res.status, 200);
    const data: any = await res.json();
    assert.ok(data.sessionToken);
    (globalThis as any).__w7GrainSession = data.sessionToken;
  });

  await check('S7-64 legacy vault: other Firebase user cannot claim, teacher migrates, legacy purged', async () => {
    const session = (globalThis as any).__w7GrainSession;
    // Review16 #41: connect verifies the token with Grain first —
    // stub the upstream token-info call for this fake token.
    grainProxy.__setGrainServerUpstreamFetchForTesting(async () =>
      new Response(JSON.stringify({ ok: true }), { status: 200 })
    );
    const connect = await fetch(`${baseUrl}/api/grain/connect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Grain-Session-Token': session },
      body: JSON.stringify({ token: 'grain_pat_w7testtoken123' })
    });
    assert.equal(connect.status, 200, await connect.clone().text().catch(() => ''));

    const other = await fetch(`${baseUrl}/api/grain/status`, {
      headers: { Authorization: `Bearer ${bearer('teacher_2')}` }
    });
    // Review18 #29: teacher-only proxy gate — a stranger is refused
    // outright (403, no hasToken field at all), which is strictly
    // stronger than the old hasToken:false. Never assert it away.
    assert.equal(other.status, 403, 'stranger refused by teacher-only gate');
    assert.notEqual((await other.json()).hasToken, true, 'stranger does not inherit legacy token');

    const teacher = await fetch(`${baseUrl}/api/grain/status`, {
      headers: { Authorization: `Bearer ${bearer('teacher_1')}` }
    });
    assert.equal((await teacher.json()).hasToken, true, 'teacher inherits legacy local_web_teacher token');

    const legacy = await fetch(`${baseUrl}/api/grain/status`, {
      headers: { 'X-Grain-Session-Token': session }
    });
    assert.equal((await legacy.json()).hasToken, false, 'legacy local_* entry purged after migration');

    await fetch(`${baseUrl}/api/grain/disconnect`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${bearer('teacher_1')}` }
    });
    grainProxy.__setGrainServerUpstreamFetchForTesting(null);
  });

  await check('S7-66 retract: non-teacher cannot pre-claim a mirror doc; teacher can', async () => {
    const post = (uid: string, id: string) =>
      fetch(`${baseUrl}/api/teacher/recordings/${id}/retract`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bearer(uid)}` },
        body: JSON.stringify({ removed: true })
      });
    const stranger = await post('teacher_2', 'rec_w7_claim');
    assert.equal(stranger.status, 403);
    const snap = await inMemDb.collection('recording_mirrors').doc('rec_w7_claim').get();
    assert.equal(snap.exists, false, 'no poison doc created');
    const teacher = await post('teacher_1', 'rec_w7_claim');
    assert.equal(teacher.status, 200);
  });

  await check('S7-68 body limit: 3MB to public route is 413, large-body route still parses', async () => {
    const big = JSON.stringify({ token: 'x', pad: 'a'.repeat(3 * 1024 * 1024) });
    const pub = await fetch(`${baseUrl}/api/parent/resolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: big
    });
    assert.equal(pub.status, 413);
    const large = await fetch(`${baseUrl}/api/workspace/delta`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: big
    });
    assert.equal(large.status, 401, 'workspace delta parsed (auth rejects, not size)');
  });

  await check('S7-68 TTS per-uid rate limit', async () => {
    assert.equal(typeof expressMod.__setTtsRateLimitForTesting, 'function');
    expressMod.__setTtsRateLimitForTesting(2);
    try {
      const get = () =>
        fetch(`${baseUrl}/api/tts?text=Hallo&lang=xx`, {
          headers: { Authorization: `Bearer ${bearer('teacher_1')}` }
        });
      assert.notEqual((await get()).status, 429);
      assert.notEqual((await get()).status, 429);
      assert.equal((await get()).status, 429);
    } finally {
      expressMod.__setTtsRateLimitForTesting(240);
    }
  });

  await check('S7-68 teacher routes IP rate limit', async () => {
    assert.equal(typeof expressMod.__setTeacherRateLimitForTesting, 'function');
    expressMod.__setTeacherRateLimitForTesting(2);
    try {
      const get = () => fetch(`${baseUrl}/api/teacher/assignments`);
      assert.notEqual((await get()).status, 429);
      assert.notEqual((await get()).status, 429);
      assert.equal((await get()).status, 429);
    } finally {
      expressMod.__setTeacherRateLimitForTesting(300);
    }
  });
} finally {
  server.close();
}

console.log(`seventhW7Security: ${passed} checks passed`);
