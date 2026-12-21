/**
 * Review15 server/security batch: problems 5, 6, 7, 22, 23, 24, 25, 26, 27.
 * Run: NODE_ENV=test ./node_modules/.bin/tsx src/tests/review15Server.test.ts
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import expressApp, {
  __setEarlyIpRateLimitForTesting,
  __setTtsUpstreamTimeoutForTesting,
  isTeacherPublishAllowed,
  sanitizeSetForRequester,
  setGooglePublicCertsCacheForTesting
} from '../api/expressApp';
import {
  InMemoryAdminFirestore,
  listAuthoritativePublishedSets,
  resetAdminFirestoreForTesting,
  saveAuthoritativePublishedSet,
  setAdminFirestoreOverrideForTesting
} from '../server/firebaseAdmin';
import {
  __getGrainMapSizesForTesting,
  __resetGrainServerVaultForTesting,
  __setGrainMapCapsForTesting,
  __setGrainProxyRateLimitForTesting,
  __setGrainServerUpstreamFetchForTesting,
  __setGrainVaultPersistFailureForTesting,
  checkGrainProxyRateLimit,
  createLocalTeacherSessionToken,
  verifyLocalTeacherSessionToken
} from '../server/grainServerProxy';
import {
  __getZoomMapSizesForTesting,
  __resetZoomServerVaultForTesting,
  __setZoomMapCapsForTesting,
  __setZoomServerUpstreamFetchForTesting,
  __setZoomVaultPersistFailureForTesting,
  createLocalZoomSessionToken
} from '../server/zoomServerProxy';

const read = (p: string) => readFileSync(p, 'utf8');
let passed = 0;
async function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  await fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
setGooglePublicCertsCacheForTesting(
  { test_kid: publicKey.export({ type: 'spki', format: 'pem' }).toString() },
  Date.now() + 3600_000
);
function jwtFor(uid: string): string {
  const now = Math.floor(Date.now() / 1000);
  const head = Buffer.from(JSON.stringify({ alg: 'RS256', kid: 'test_kid', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify({
    aud: 'glueck-c8621',
    iss: 'https://securetoken.google.com/glueck-c8621',
    sub: uid, exp: now + 3600, iat: now, auth_time: now
  })).toString('base64url');
  const sig = crypto.createSign('RSA-SHA256').update(`${head}.${body}`).sign(privateKey, 'base64url');
  return `${head}.${body}.${sig}`;
}

const TEACHER = 'teacher_r15';
const ATTACKER = 'attacker_r15';

async function main(): Promise<void> {
  const db = new InMemoryAdminFirestore();
  setAdminFirestoreOverrideForTesting(db as any);
  const server = expressApp.listen(0);
  const baseUrl = `http://127.0.0.1:${(server.address() as any).port}`;
  const prevTeacherUid = process.env.MCP_TEACHER_UID;
  process.env.MCP_TEACHER_UID = TEACHER;
  const auth = (uid: string) => ({ Authorization: `Bearer ${jwtFor(uid)}` });
  const postJson = (path: string, uid: string | null, body: any) => fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(uid ? auth(uid) : {}) },
    body: JSON.stringify(body)
  });

  try {
    // ---- #5 published-set answer key must not leak to non-teacher
    await saveAuthoritativePublishedSet({
      id: 'set_r15_answers',
      title: 'Verben',
      published: true,
      items: [{ id: 'i1', german: 'Hund', arabic: 'كلب' }],
      customExercises: [{ id: 'e1', type: 'fill_blank', question: 'Ich ___ Lehrer.', correctAnswer: 'bin', acceptedAnswers: ['bin'] }],
      grammarContent: {
        lessonTitle: 'sein', grammarTopic: 'sein', explanationAr: 'شرح',
        rules: [{ id: 'r1', title: 'sein', correctAnswer: 'ist' }],
        examples: [{ german: 'Er ist da.', correctAnswer: 'ist' }],
        exercises: [{ id: 'g1', type: 'fill_blank', question: 'Er ___ da.', correctAnswer: 'ist' }]
      }
    }, TEACHER);

    await check('#5 attacker gets sanitized set (study items, no correctAnswer); teacher gets raw', async () => {
      for (const path of ['/api/homework/sets?setId=set_r15_answers', '/api/homework/sets/set_r15_answers']) {
        const res = await fetch(`${baseUrl}${path}`, { headers: auth(ATTACKER) });
        assert.equal(res.status, 200);
        const text = await res.text();
        assert.ok(!text.includes('correctAnswer'), `answer key leaked via ${path}`);
        assert.ok(!text.includes('acceptedAnswers'));
        const data = JSON.parse(text);
        assert.equal(data.set.items[0].german, 'Hund', 'study items still delivered');
        assert.equal(data.set.customExercises[0].question, 'Ich ___ Lehrer.');
      }
      const list = await fetch(`${baseUrl}/api/homework/sets?limit=100`, { headers: auth(ATTACKER) });
      const listText = await list.text();
      assert.ok(!listText.includes('correctAnswer'), 'answer key leaked via list');
      const teacherRes = await fetch(`${baseUrl}/api/homework/sets/set_r15_answers`, { headers: auth(TEACHER) });
      assert.ok((await teacherRes.text()).includes('correctAnswer'), 'teacher keeps raw set');
      // Owner keeps raw access to their own draft.
      const own: any = sanitizeSetForRequester(
        { id: 'd1', title: 'D', published: false, createdByUid: ATTACKER, items: [], customExercises: [{ id: 'e', correctAnswer: 'x' }] },
        ATTACKER
      );
      assert.equal(own.customExercises[0].correctAnswer, 'x');
    });

    await check('#5 rules pin raw lernstudio_sets reads to owner/teacher', () => {
      const rules = read('firestore.rules');
      const block = rules.slice(rules.indexOf('match /lernstudio_sets'), rules.indexOf('match /homework_assignments'));
      assert.match(block, /allow list: if isTeacher\(\);/);
      assert.ok(!/allow (get|list)[^;]*published == true/.test(block), 'published no longer grants raw read');
      assert.match(block, /resource\.data\.get\('createdByUid', ''\) == request\.auth\.uid/);
      // Teacher-only publishing preserved.
      assert.match(block, /incoming\(\)\.get\('published', false\) != true \|\| isTeacher\(\)/);
    });

    // ---- #6 stranger drafts must not crowd teacher sets out
    await check('#6 120 fresh stranger drafts do not crowd teacher sets (list + MCP window)', async () => {
      const setsMap = db.getSetsMap();
      const seed = (id: string, createdByUid: string, published: boolean, updatedAtIso: string) => {
        const payload = { id, title: id, published, createdByUid, items: [] };
        setsMap.set(id, { id, title: id, published, createdByUid, updatedAtIso, payloadJson: JSON.stringify(payload) });
      };
      seed('set_r15_teacher_pub', TEACHER, true, '2026-01-01T00:00:00.000Z');
      seed('set_r15_teacher_draft', TEACHER, false, '2026-01-02T00:00:00.000Z');
      for (let i = 0; i < 120; i += 1) {
        seed(`set_r15_stranger_${i}`, `stranger_${i}`, false, `2026-12-16T00:${String(i % 60).padStart(2, '0')}:00.000Z`);
      }
      const teacherPage = await listAuthoritativePublishedSets({ limit: 100, requesterUid: TEACHER });
      const teacherIds = teacherPage.sets.map((s: any) => s.id);
      assert.ok(teacherIds.includes('set_r15_teacher_pub'), 'teacher published set present');
      assert.ok(teacherIds.includes('set_r15_teacher_draft'), 'teacher draft present');
      assert.ok(!teacherIds.some((id: string) => id.includes('stranger')), 'no stranger drafts');
      // MCP search_sets window (no requester): published only, not crowded.
      const searchPage = await listAuthoritativePublishedSets({ limit: 100 });
      assert.ok(searchPage.sets.some((s: any) => s.id === 'set_r15_teacher_pub'));
      assert.ok(!searchPage.sets.some((s: any) => String(s.id).includes('stranger')));
      // Server list route for the teacher.
      const res = await fetch(`${baseUrl}/api/homework/sets?limit=100`, { headers: auth(TEACHER) });
      const data: any = await res.json();
      assert.ok(data.sets.some((s: any) => s.id === 'set_r15_teacher_draft'));
      // Cursor pagination over the merged published+own streams.
      const page1 = await listAuthoritativePublishedSets({ limit: 1, requesterUid: TEACHER });
      assert.equal(page1.sets.length, 1);
      assert.equal(page1.hasMore, true);
      const page2 = await listAuthoritativePublishedSets({ limit: 100, cursor: page1.nextCursor!, requesterUid: TEACHER });
      assert.ok(!page2.sets.some((s: any) => s.id === page1.sets[0].id), 'cursor excludes page 1');
      assert.ok(page2.sets.some((s: any) => s.id === 'set_r15_teacher_draft'));
      // MCP search/export windows use the same published-filtered query.
      assert.match(read('src/server/firebaseAdmin.ts'), /\.where\('published', '==', true\)/);
    });

    // ---- #7 early per-IP limit before body parsing
    await check('#7 workspace/TTS/Grain/Zoom/MCP are IP-limited before parsing; legit large sync still parses', async () => {
      __setEarlyIpRateLimitForTesting(2);
      try {
        const scopes: Array<[string, () => Promise<Response>]> = [
          ['workspace', () => fetch(`${baseUrl}/api/workspace/delta`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: 'Bearer fake' },
            body: JSON.stringify({ pad: 'a'.repeat(100_000) })
          })],
          ['grain', () => fetch(`${baseUrl}/api/grain/status`)],
          ['zoom', () => fetch(`${baseUrl}/api/zoom/status`)],
          ['mcp', () => fetch(`${baseUrl}/api/mcp`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}'
          })],
          ['tts', () => fetch(`${baseUrl}/api/tts?text=Hund`)],
        ];
        for (const [scope, call] of scopes) {
          assert.notEqual((await call()).status, 429, `${scope} first request limited early`);
          assert.notEqual((await call()).status, 429, `${scope} second request limited early`);
          assert.equal((await call()).status, 429, `${scope} third request must be early-limited`);
        }
      } finally {
        __setEarlyIpRateLimitForTesting(null);
      }
      // Legit large teacher payload still reaches the handler (400 for
      // missing chunks, not 413/429): the 25mb parser is intact.
      const large = await fetch(`${baseUrl}/api/workspace/delta`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...auth(TEACHER) },
        body: JSON.stringify({ pad: 'a'.repeat(3 * 1024 * 1024) })
      });
      assert.equal(large.status, 400);
    });

    // ---- #22 bundled-server production check in recording retract
    await check('#22 retract gate includes bundled server.cjs (shared publish gate)', async () => {
      assert.match(
        read('src/api/expressApp.ts'),
        /Review15 #22[\s\S]{0,400}isTeacherPublishAllowed\(ownerUid\)/
      );
      const saved = {
        argv1: process.argv[1],
        mcp: process.env.MCP_TEACHER_UID,
        teacher: process.env.TEACHER_UID,
        vercel: process.env.VERCEL,
        vercelEnv: process.env.VERCEL_ENV,
        nodeEnv: process.env.NODE_ENV
      };
      try {
        delete process.env.MCP_TEACHER_UID;
        delete process.env.TEACHER_UID;
        delete process.env.VERCEL;
        delete process.env.VERCEL_ENV;
        process.env.NODE_ENV = 'test';
        process.argv[1] = '/opt/gluck/server.cjs';
        assert.equal(isTeacherPublishAllowed(ATTACKER), false, 'bundled server enforces teacher-only');
        assert.equal(isTeacherPublishAllowed('oGDnAuh9HMYRklNcfTmlGpkyT3r1'), true);
      } finally {
        process.argv[1] = saved.argv1;
        if (saved.mcp === undefined) delete process.env.MCP_TEACHER_UID; else process.env.MCP_TEACHER_UID = saved.mcp;
        if (saved.teacher === undefined) delete process.env.TEACHER_UID; else process.env.TEACHER_UID = saved.teacher;
        if (saved.vercel === undefined) delete process.env.VERCEL; else process.env.VERCEL = saved.vercel;
        if (saved.vercelEnv === undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV = saved.vercelEnv;
        if (saved.nodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = saved.nodeEnv;
      }
      process.env.MCP_TEACHER_UID = TEACHER;
      assert.equal((await postJson('/api/teacher/recordings/rec_r15/retract', ATTACKER, { removed: true })).status, 403);
      assert.equal((await postJson('/api/teacher/recordings/rec_r15/retract', TEACHER, { removed: true })).status, 200);
    });

    // ---- #23 bounded Grain/Zoom maps + Grain connect IP limit
    await check('#23 Grain/Zoom session + rate-bucket maps are bounded', async () => {
      __resetGrainServerVaultForTesting();
      __setGrainMapCapsForTesting({ sessions: 3, rateBuckets: 3 });
      let lastToken = '';
      for (let i = 0; i < 6; i += 1) lastToken = createLocalTeacherSessionToken(`dev_${i}`);
      assert.ok(__getGrainMapSizesForTesting().sessions <= 3);
      assert.equal(verifyLocalTeacherSessionToken(lastToken).valid, true, 'newest session survives');
      for (let i = 0; i < 6; i += 1) checkGrainProxyRateLimit(`rot_${i}`);
      assert.ok(__getGrainMapSizesForTesting().rateBuckets <= 3);
      __resetGrainServerVaultForTesting();

      __resetZoomServerVaultForTesting();
      __setZoomMapCapsForTesting({ sessions: 3, rateBuckets: 3 });
      for (let i = 0; i < 6; i += 1) createLocalZoomSessionToken(`dev_${i}`);
      assert.ok(__getZoomMapSizesForTesting().sessions <= 3);
      for (let i = 0; i < 6; i += 1) {
        await fetch(`${baseUrl}/api/zoom/status`, { headers: auth(`zoom_rot_${i}`) });
      }
      assert.ok(__getZoomMapSizesForTesting().rateBuckets <= 3);
      __resetZoomServerVaultForTesting();
    });

    await check('#23 Grain connect per-IP ceiling + vault cap refuse new uid, allow existing', async () => {
      // Review18 #29: stranger uids now stop at the teacher gate (403)
      // before the IP ceiling. Unenforce the gate for this check only
      // (test env) so the ceiling/vault behaviour itself is exercised.
      const savedTeacher = process.env.MCP_TEACHER_UID;
      delete process.env.MCP_TEACHER_UID;
      try {
      // Review16 #41 verify-before-save: mock Grain token-info as OK.
      __setGrainServerUpstreamFetchForTesting(async () =>
        new Response(JSON.stringify({ ok: true }), { status: 200 }) as any
      );
      __resetGrainServerVaultForTesting();
      __setGrainProxyRateLimitForTesting(2);
      try {
        const connect = (uid: string) => postJson('/api/grain/connect', uid, { token: 'grain_pat_r15testtoken' });
        assert.notEqual((await connect('grain_rot_1')).status, 429);
        assert.notEqual((await connect('grain_rot_2')).status, 429);
        assert.equal((await connect('grain_rot_3')).status, 429, 'rotating uids hit Grain connect IP ceiling');
      } finally {
        __resetGrainServerVaultForTesting();
      }
      __setGrainMapCapsForTesting({ vault: 1 });
      try {
        assert.equal((await postJson('/api/grain/connect', 'grain_vault_a', { token: 'grain_pat_r15testtoken' })).status, 200);
        const full = await postJson('/api/grain/connect', 'grain_vault_b', { token: 'grain_pat_r15testtoken' });
        assert.equal(full.status, 503);
        assert.equal((await full.json()).code, 'VAULT_FULL');
        assert.equal((await postJson('/api/grain/connect', 'grain_vault_a', { token: 'grain_pat_r15testtoken2' })).status, 200, 'existing uid re-connect allowed');
      } finally {
        await postJson('/api/grain/disconnect', 'grain_vault_a', {});
        __resetGrainServerVaultForTesting();
      }
      } finally {
        __setGrainServerUpstreamFetchForTesting(null);
        if (savedTeacher === undefined) delete process.env.MCP_TEACHER_UID;
        else process.env.MCP_TEACHER_UID = savedTeacher;
      }
    });

    // ---- #24 disconnect honesty on persist failure (Grain + Zoom)
    await check('#24 Grain disconnect reports failure when vault delete is not persisted', async () => {
      __resetGrainServerVaultForTesting();
      __setGrainServerUpstreamFetchForTesting(async () =>
        new Response(JSON.stringify({ ok: true }), { status: 200 }) as any
      );
      assert.equal((await postJson('/api/grain/connect', TEACHER, { token: 'grain_pat_r15testtoken' })).status, 200);
      __setGrainVaultPersistFailureForTesting(true);
      try {
        const res = await postJson('/api/grain/disconnect', TEACHER, {});
        assert.equal(res.status, 503);
        const data: any = await res.json();
        assert.equal(data.disconnected, false);
        assert.equal(data.code, 'VAULT_PERSIST_FAILED');
      } finally {
        __setGrainVaultPersistFailureForTesting(false);
      }
      const status = await fetch(`${baseUrl}/api/grain/status`, { headers: auth(TEACHER) });
      assert.equal((await status.json()).hasToken, false, 'in-memory copy stays deleted');
      assert.equal((await postJson('/api/grain/disconnect', TEACHER, {})).status, 200);
      __setGrainServerUpstreamFetchForTesting(null);
      __resetGrainServerVaultForTesting();
    });

    await check('#24 Zoom disconnect reports failure when vault delete is not persisted; vault/cache bounded', async () => {
      __resetZoomServerVaultForTesting();
      __setZoomServerUpstreamFetchForTesting(async (url: string) => {
        if (url.startsWith('https://zoom.us/oauth/token')) {
          return new Response(JSON.stringify({ access_token: 'zoom_test_token', expires_in: 3600 }), { status: 200 }) as any;
        }
        return new Response(JSON.stringify({ id: 'host1', email: 't@example.com', type: 2 }), { status: 200 }) as any;
      });
      const creds = { accountId: 'account123', clientId: 'client123', clientSecret: 'secret12345' };
      try {
        assert.equal((await postJson('/api/zoom/connect', TEACHER, creds)).status, 200);
        __setZoomVaultPersistFailureForTesting(true);
        try {
          const res = await postJson('/api/zoom/disconnect', TEACHER, {});
          assert.equal(res.status, 503);
          const data: any = await res.json();
          assert.equal(data.disconnected, false);
          assert.equal(data.code, 'VAULT_PERSIST_FAILED');
        } finally {
          __setZoomVaultPersistFailureForTesting(false);
        }
        assert.equal((await postJson('/api/zoom/disconnect', TEACHER, {})).status, 200);

        // Vault cap + cached-token bound under rotating connects.
        // (Gate unenforced here — strangers stop at 403 in production.)
        const savedTeacher2 = process.env.MCP_TEACHER_UID;
        delete process.env.MCP_TEACHER_UID;
        try {
        __resetZoomServerVaultForTesting();
        __setZoomMapCapsForTesting({ vault: 1, cachedTokens: 2 });
        assert.equal((await postJson('/api/zoom/connect', 'zoom_vault_a', creds)).status, 200);
        const full = await postJson('/api/zoom/connect', 'zoom_vault_b', creds);
        assert.equal(full.status, 503);
        assert.equal((await full.json()).code, 'VAULT_FULL');
        await postJson('/api/zoom/connect', 'zoom_vault_c', creds);
        assert.ok(__getZoomMapSizesForTesting().cachedTokens <= 2);
        assert.ok(__getZoomMapSizesForTesting().vault <= 1);
        await postJson('/api/zoom/disconnect', 'zoom_vault_a', {});
        } finally {
          if (savedTeacher2 === undefined) delete process.env.MCP_TEACHER_UID;
          else process.env.MCP_TEACHER_UID = savedTeacher2;
        }
      } finally {
        __setZoomServerUpstreamFetchForTesting(null);
        __resetZoomServerVaultForTesting();
      }
    });

    // ---- #25 portal-token existence oracle in rules
    await check('#25 portal token get is teacher-only (no existence oracle)', () => {
      const rules = read('firestore.rules');
      const block = rules.slice(rules.indexOf('match /parent_portal_tokens'), rules.indexOf('match /parent_portal_snapshots'));
      assert.match(block, /allow get: if isTeacher\(\)/);
      assert.ok(!/allow get: if isSignedIn\(\)/.test(block), 'signed-in strangers cannot probe token existence');
      // Teacher collision check at creation still reads the doc.
      // Integrator: Team30 made creation transactional create-if-absent
      // (get-then-set could overwrite a doc created in between).
      assert.match(read('src/shared/parentPortalService.ts'), /const existing = await tx\.get\(ref\);/);
    });

    // ---- #26 TTS timeout + bounded response
    await check('#26 TTS upstream timeout (504) and oversize response (502)', async () => {
      const realFetch = globalThis.fetch;
      try {
        (globalThis as any).fetch = async (url: any, init: any) => {
          if (String(url).includes('translate.googleapis.com')) {
            return {
              ok: true, status: 200,
              headers: { get: () => null },
              body: null,
              arrayBuffer: async () => new ArrayBuffer(3 * 1024 * 1024)
            };
          }
          return realFetch(url, init);
        };
        const big = await realFetch(`${baseUrl}/api/tts?text=Hund&lang=de`, { headers: auth('tts_r15_big') });
        assert.equal(big.status, 502);

        __setTtsUpstreamTimeoutForTesting(50);
        (globalThis as any).fetch = async (url: any, init: any) => {
          if (String(url).includes('translate.googleapis.com')) {
            return new Promise((_resolve, reject) => {
              init.signal.addEventListener('abort', () => {
                const err: any = new Error('aborted');
                err.name = 'AbortError';
                reject(err);
              });
            });
          }
          return realFetch(url, init);
        };
        const slow = await realFetch(`${baseUrl}/api/tts?text=Hund&lang=de`, { headers: auth('tts_r15_slow') });
        assert.equal(slow.status, 504);
      } finally {
        (globalThis as any).fetch = realFetch;
        __setTtsUpstreamTimeoutForTesting(10_000);
      }
    });

    // ---- #27 open submission identity length caps
    await check('#27 overlong name/participantId/attemptSecret rejected; legit submission stored bounded', async () => {
      const hw = {
        id: 'hw_r15_open', ownerUid: TEACHER, title: 'Open HW', isActive: true,
        status: 'active', audienceMode: 'open',
        createdAt: new Date().toISOString(),
        setSnapshot: { id: 'set_r15_answers', items: [] }
      };
      db.getAssignmentsMap().set(hw.id, { ...hw, payloadJson: JSON.stringify(hw) });
      const submit = (over: any) => postJson('/api/homework/submit', null, {
        id: `sub_r15_${Math.random().toString(36).slice(2, 10)}`,
        assignmentId: hw.id,
        studentName: 'Kid',
        participantId: 'pid_kid_1',
        attemptSecret: 'secret123',
        responses: [],
        status: 'completed',
        completedAt: new Date().toISOString(),
        ...over
      });
      assert.equal((await submit({ studentName: 'x'.repeat(200_000) })).status, 400);
      assert.equal((await submit({ participantId: 'p'.repeat(200_000) })).status, 400);
      assert.equal((await submit({ attemptSecret: 's'.repeat(200_000) })).status, 400);
      const ok = await submit({});
      assert.equal(ok.status, 200, await ok.clone().text().catch(() => ''));
      const stored = [...db.getSubmissionsMap().values()].filter(
        (doc: any) => doc.assignmentId === hw.id && typeof doc.payloadJson === 'string'
      );
      assert.ok(stored.length > 0);
      for (const doc of stored) {
        const payload = JSON.parse(doc.payloadJson);
        assert.ok(String(payload.studentName || '').length <= 150);
        assert.ok(String(payload.participantId || '').length <= 128);
        assert.ok(String(payload.attemptSecret || '').length <= 120);
      }
    });
  } finally {
    if (prevTeacherUid === undefined) delete process.env.MCP_TEACHER_UID;
    else process.env.MCP_TEACHER_UID = prevTeacherUid;
    __resetGrainServerVaultForTesting();
    __resetZoomServerVaultForTesting();
    server.close();
    resetAdminFirestoreForTesting();
  }
  console.log(`\n${passed} checks passed`);
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  }
);
