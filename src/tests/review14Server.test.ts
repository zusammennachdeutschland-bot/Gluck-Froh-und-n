/**
 * Review14 server/security batch (stream B): problems 7, 8, 9, 27-40.
 * Run: NODE_ENV=test ./node_modules/.bin/tsx src/tests/review14Server.test.ts
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import expressApp, {
  __setCheckAnswerAttemptCapForTesting,
  __setTtsRateLimitForTesting,
  __setWorkspaceRelayRateLimitForTesting,
  buildParentPaymentNotice,
  isPortalHomeworkRowStillVisible,
  isTeacherPublishAllowed,
  normalizeParentPaymentNotice,
  sanitizePublicSetSnapshot,
  setGooglePublicCertsCacheForTesting,
  shouldTrustProxy
} from '../api/expressApp';
import { __redactLiveLinksFromTextForTesting, __stripCredentialKeysForTesting } from '../api/mcpServer';
import {
  InMemoryAdminFirestore,
  __stableCanonicalStringifyForTesting,
  cleanForFirestore,
  getAuthoritativeAssignment,
  isSafeFirestoreDocId,
  listAuthoritativeAssignments,
  listAuthoritativeSubmissions,
  resetAdminFirestoreForTesting,
  sanitizeSetIdForStorage,
  saveAuthoritativeAssignment,
  saveAuthoritativePublishedSet,
  saveAuthoritativeSubmission,
  setAdminFirestoreOverrideForTesting
} from '../server/firebaseAdmin';
import { listAllParentPaymentNoticesForOwner } from '../api/expressApp';
import {
  buildWhitelistedGrainTarget,
  decryptGrainTokenFromVault,
  encryptGrainTokenForVault,
  isGrainVercelMissingEnvKey,
  sanitizeGrainRecordingFilter,
  sanitizeGrainRecordingInclude
} from '../server/grainServerProxy';
import { sanitizeShortLinkAssignmentSnapshot } from '../shared/shortLinkSanitizer';

const read = (p: string) => readFileSync(p, 'utf8');
let passed = 0;
async function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  await fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

// --- test JWTs (RS256, cert cache seeded with our public key) ---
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

async function main(): Promise<void> {
  const db = new InMemoryAdminFirestore();
  setAdminFirestoreOverrideForTesting(db as any);
  const server = expressApp.listen(0);
  const baseUrl = `http://127.0.0.1:${(server.address() as any).port}`;
  const prevTeacherUid = process.env.MCP_TEACHER_UID;
  try {
    // ---- #7 teacher-only publishing
    await check('#7 rules pin homework/short-link create + set publish to teacher', () => {
      const rules = read('firestore.rules');
      assert.match(rules, /allow create: if isTeacher\(\)\s*\n\s*&& isValidId\(assignmentId\)/);
      assert.match(rules, /allow create: if isTeacher\(\)\s*\n\s*&& isValidShortId\(shortId\)/);
      assert.match(rules, /incoming\(\)\.get\('published', false\) != true \|\| isTeacher\(\)/);
    });
    await check('#7 server publish guard + routes reject self-registered account', async () => {
      process.env.MCP_TEACHER_UID = 'teacher_r14';
      assert.equal(isTeacherPublishAllowed('teacher_r14'), true);
      assert.equal(isTeacherPublishAllowed('attacker_r14'), false);
      const post = (path: string, uid: string, body: any) => fetch(`${baseUrl}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwtFor(uid)}` },
        body: JSON.stringify(body)
      });
      const hw = { id: 'hw_r14_pub', title: 'HW', audienceMode: 'open', isActive: true, setSnapshot: { id: 's1', items: [] } };
      assert.equal((await post('/api/teacher/assignments', 'attacker_r14', hw)).status, 403);
      assert.equal((await post('/api/teacher/assignments', 'teacher_r14', hw)).status, 200);
      const set = { id: 'set_r14_pub', title: 'Set', items: [], published: true, createdByTeacherName: 'Herr Fake' };
      assert.equal((await post('/api/homework/sets', 'attacker_r14', { set })).status, 403);
      // CROSS165-X10: drafts are teacher-only too (FIX165-J pinned them
      // in rules; the Admin-SDK route must not bypass that pin).
      assert.equal((await post('/api/homework/sets', 'attacker_r14', { set: { ...set, id: 'set_r14_draft', published: false } })).status, 403);
      assert.equal((await post('/api/homework/sets', 'teacher_r14', { set })).status, 200);
    });

    // ---- #8 short-link allowlist
    await check('#8 public short-link snapshot is allowlist (no originalShortId/recording/future)', () => {
      const clean: any = sanitizeShortLinkAssignmentSnapshot({
        id: 'hw1', shortId: 'AbC1234', originalShortId: 'Orig123', title: 'T',
        shareToken: 'tok', ownerEmail: 'a@b.c', linkedRecording: { url: 'https://grain.com/x' },
        futureSecretField: 'nope', isActive: true, createdAt: '2026-12-16T00:00:00Z', createdBy: 't',
        assignedStudents: [{ id: 's1', name: 'Kid', code: 'SECRET', phone: '0100' }],
        setSnapshot: {
          id: 'set1', title: 'S', ownerUid: 'x', futureField: 1,
          items: [{ id: 'i1', german: 'Hund', arabic: 'كلب', imageUrl: 'https://evil.example/track.png', secret: 1 }],
          customExercises: [{ id: 'e1', type: 'fill_blank', question: '___', correctAnswer: 'bin', future: 2 }]
        }
      } as any, 'teacher_r14');
      const json = JSON.stringify(clean);
      for (const needle of ['originalShortId', 'Orig123', 'linkedRecording', 'shareToken', 'ownerEmail', 'futureSecretField', 'futureField', 'SECRET', 'evil.example', 'correctAnswer']) {
        assert.ok(!json.includes(needle), `leaked ${needle}`);
      }
      assert.equal(clean.title, 'T');
      assert.equal(clean.setSnapshot.items[0].german, 'Hund');
      assert.deepEqual(Object.keys(clean.assignedStudents[0]).sort(), ['id', 'name']);
    });

    // ---- #9 bounded lists
    await check('#9 assignment/submission/notice lists are capped at 500', async () => {
      const assignments = db.getAssignmentsMap();
      const submissions = db.getSubmissionsMap();
      for (let i = 0; i < 510; i += 1) {
        const a = { id: `hw_cap_${i}`, ownerUid: 'cap_teacher', title: 'T', createdAt: `2026-01-01T00:00:${String(i % 60).padStart(2, '0')}.000Z` };
        assignments.set(a.id, { ...a, isActive: true, payloadJson: JSON.stringify(a) });
        const sub = { id: `sub_cap_${i}`, ownerUid: 'cap_teacher', assignmentId: 'hw_cap_0', completedAt: a.createdAt, status: 'completed' };
        submissions.set(sub.id, { ...sub, studentName: 'K', score: 0, accuracyPercent: 0, payloadJson: JSON.stringify(sub) });
      }
      assert.equal((await listAuthoritativeAssignments('cap_teacher')).length, 500);
      assert.equal((await listAuthoritativeSubmissions('cap_teacher')).length, 500);
      const noticeDb = new InMemoryAdminFirestore();
      setAdminFirestoreOverrideForTesting(noticeDb as any);
      try {
        for (let i = 0; i < 510; i += 1) {
          await (noticeDb as any).collection('parent_payment_notices').doc(`ppn_${i}`).set({ ownerUid: 'cap_teacher' });
        }
        assert.equal((await listAllParentPaymentNoticesForOwner('cap_teacher')).length, 500);
      } finally {
        setAdminFirestoreOverrideForTesting(db as any);
      }
    });

    // ---- #27 relay read/delete rate limits
    await check('#27 workspace relay GET and DELETE are rate limited', async () => {
      __setWorkspaceRelayRateLimitForTesting(120, 2);
      const headers = { Authorization: `Bearer ${jwtFor('relay_user')}` };
      const get = () => fetch(`${baseUrl}/api/workspace/delta?workspaceId=relay_user`, { headers });
      assert.equal((await get()).status, 200);
      assert.equal((await get()).status, 200);
      assert.equal((await get()).status, 429);
      const del = () => fetch(`${baseUrl}/api/workspace/delta?workspaceId=relay_user`, { method: 'DELETE', headers });
      assert.equal((await del()).status, 200);
      assert.equal((await del()).status, 200);
      assert.equal((await del()).status, 429);
      __setWorkspaceRelayRateLimitForTesting(120, 60);
    });

    // ---- #28 notice token never stored/returned
    await check('#28 payment notice carries no portal token', () => {
      const n: any = buildParentPaymentNotice({
        id: 'ppn_1', ownerUid: 't', studentId: 's', studentName: 'Kid',
        amountDue: 100, paymentStatus: 'pending'
      } as any);
      assert.ok(!('token' in n));
      const legacy: any = normalizeParentPaymentNotice({ ...n, token: 'AbC123456789' });
      assert.ok(legacy && !('token' in legacy));
      assert.ok(!read('src/shared/parentPortalService.ts').includes('token: string;\n  ownerUid'));
    });

    // ---- #29 no-store + TTS private
    await check('#29 authenticated responses no-store, TTS private not public', async () => {
      const res = await fetch(`${baseUrl}/api/teacher/assignments`);
      assert.match(res.headers.get('cache-control') || '', /no-store/);
      assert.ok(!read('src/api/expressApp.ts').includes("'public, max-age=86400'"));
    });

    // ---- #30 trust proxy gating
    await check('#30 trust proxy only on Vercel / explicit opt-in', () => {
      assert.equal(shouldTrustProxy({} as any), false);
      assert.equal(shouldTrustProxy({ NODE_ENV: 'production' } as any), false);
      assert.equal(shouldTrustProxy({ NODE_ENV: 'test' } as any), true);
      assert.equal(shouldTrustProxy({ VERCEL: '1' } as any), true);
      assert.equal(shouldTrustProxy({ TRUST_PROXY: '1' } as any), true);
    });

    // ---- #31 slash ids
    await check('#31 slash ids never reach Firestore doc paths', async () => {
      assert.equal(isSafeFirestoreDocId('hw_1'), true);
      assert.equal(isSafeFirestoreDocId('a/b'), false);
      assert.equal(isSafeFirestoreDocId('..'), false);
      assert.equal(await getAuthoritativeAssignment('a/b'), null);
      await assert.rejects(
        saveAuthoritativeAssignment({ id: 'a/b', title: 'x' }, 'teacher_r14'),
        (e: any) => e.status === 400
      );
      await assert.rejects(
        saveAuthoritativeSubmission(
          { id: 'a/b', status: 'completed', responses: [] },
          { id: 'hw1', ownerUid: 'teacher_r14', isActive: true }
        ),
        (e: any) => e.status === 400
      );
    });

    // ---- #32 deep nesting
    await check('#32 deeply nested payloads rejected, not stack overflow', async () => {
      let deep: any = { leaf: 1 };
      for (let i = 0; i < 200; i += 1) deep = { next: deep };
      assert.throws(() => __stableCanonicalStringifyForTesting(deep), (e: any) => e.status === 400);
      assert.throws(() => cleanForFirestore(deep), (e: any) => e.status === 400);
      await assert.rejects(
        saveAuthoritativePublishedSet({ id: 'set_deep', title: 'x', items: [], nested: deep }, 'teacher_r14'),
        (e: any) => e.status === 400
      );
    });

    // ---- #33 verb_sentence category toggle
    await check('#33 isVerbQuestion toggle does not mint a new probe bucket', async () => {
      __setCheckAnswerAttemptCapForTesting(300, 60 * 60 * 1000, 3);
      await (db as any).collection('homework_assignments').doc('hw_verb_r14').set({
        id: 'hw_verb_r14', ownerUid: 'teacher_r14', title: 'Verben', isActive: true,
        status: 'active', audienceMode: 'open', contentSource: 'verbs',
        questionTypes: ['verb_sentence'], createdAt: new Date().toISOString(),
        verbSnapshot: [{
          id: 'verb_spielen', infinitive: 'spielen',
          praesens: { ich: 'spiele', du: 'spielst', er_sie_es: 'spielt', wir: 'spielen', ihr: 'spielt', sie_Sie: 'spielen' },
          exampleGerman: 'Ich spiele Fußball.'
        }],
        setSnapshot: { id: 'set_verb', items: [] }
      });
      const subjects = ['ich', 'du', 'wir', 'ihr', 'ich', 'du'];
      let ok = 0;
      let blocked = 0;
      for (let i = 0; i < 6; i += 1) {
        const res = await fetch(`${baseUrl}/api/homework/check-answer`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            assignmentId: 'hw_verb_r14', verbId: 'verb_spielen', infinitive: 'spielen',
            questionType: 'verb_sentence', isVerbQuestion: i % 2 === 0,
            subject: subjects[i], selectedAnswer: `guess${i}`
          })
        });
        if (res.status === 200) ok += 1;
        else if (res.status === 429) blocked += 1;
        else assert.fail(`unexpected status ${res.status}: ${await res.text()}`);
      }
      assert.equal(ok, 3);
      assert.equal(blocked, 3);
    });

    // ---- #34 TTS + Zoom connect per-IP
    await check('#34 TTS per-IP ceiling binds across rotating uids', async () => {
      __setTtsRateLimitForTesting(1); // uid cap 1, IP cap 2
      const realFetch = globalThis.fetch;
      (globalThis as any).fetch = async (url: any, init: any) => {
        if (String(url).includes('translate.googleapis.com')) {
          return { ok: true, status: 200, arrayBuffer: async () => new TextEncoder().encode('mp3').buffer };
        }
        return realFetch(url, init);
      };
      try {
        const tts = (uid: string) => realFetch(`${baseUrl}/api/tts?text=Hund&lang=de`, {
          headers: { Authorization: `Bearer ${jwtFor(uid)}` }
        });
        const r1 = await tts('tts_user_1');
        assert.equal(r1.status, 200);
        assert.match(r1.headers.get('cache-control') || '', /private/);
        assert.equal((await tts('tts_user_2')).status, 200);
        assert.equal((await tts('tts_user_3')).status, 429, 'third rotating uid hits the IP ceiling');
      } finally {
        (globalThis as any).fetch = realFetch;
        __setTtsRateLimitForTesting(240);
      }
    });
    await check('#34 Zoom connect per-IP ceiling binds across rotating uids', async () => {
      // Review18 #29: stranger uids now stop at the teacher-only gate
      // (403) before the IP ceiling — assert that first, then unenforce
      // the gate for this check only (same pattern as review15Server
      // #23) so the ceiling behaviour itself is exercised.
      const gated = await fetch(`${baseUrl}/api/zoom/connect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwtFor('zoom_rot_gate')}` },
        body: JSON.stringify({ accountId: 'x', clientId: 'y', clientSecret: 'z' })
      });
      assert.equal(gated.status, 403, 'stranger stopped by teacher-only gate');
      const savedTeacher = process.env.MCP_TEACHER_UID;
      delete process.env.MCP_TEACHER_UID;
      try {
        let lastStatus = 0;
        for (let i = 0; i < 41; i += 1) {
          const res = await fetch(`${baseUrl}/api/zoom/connect`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwtFor(`zoom_rot_${i}`)}` },
            body: JSON.stringify({ accountId: 'x', clientId: 'y', clientSecret: 'z' })
          });
          lastStatus = res.status;
          if (i < 40) assert.notEqual(res.status, 429, `request ${i} limited early`);
        }
        assert.equal(lastStatus, 429);
      } finally {
        if (savedTeacher === undefined) delete process.env.MCP_TEACHER_UID;
        else process.env.MCP_TEACHER_UID = savedTeacher;
      }
    });

    // ---- #35 Grain field caps
    await check('#35 Grain free fields bounded before upstream', () => {
      const filter = sanitizeGrainRecordingFilter({ title_search: 'x'.repeat(500) });
      assert.equal(filter?.title_search.length, 200);
      // R43 dedupes identical sections, so use distinct ones to pin
      // the 20-count cap itself (50 identical now correctly -> 1).
      const include = sanitizeGrainRecordingInclude({
        ai_template_sections: { allowed_sections: Array.from({ length: 50 }, (_, i) => `${String(i).padStart(3, '0')}${'y'.repeat(300)}`) }
      });
      assert.equal(include?.ai_template_sections.allowed_sections.length, 20);
      assert.equal(include?.ai_template_sections.allowed_sections[0].length, 100);
      const dupes = sanitizeGrainRecordingInclude({
        ai_template_sections: { allowed_sections: Array.from({ length: 50 }, () => 'y'.repeat(300)) }
      });
      assert.equal(dupes?.ai_template_sections.allowed_sections.length, 1, 'identical sections dedupe');
      const target = buildWhitelistedGrainTarget({
        operation: 'list_recordings',
        bodyPayload: { cursor: 'c'.repeat(600) },
        rawRequestBody: {}
      });
      assert.equal(target.valid, false);
    });

    // ---- #36 vault AAD + weak env key (session secret already random: source pin)
    await check('#36 vault entries owner-bound; weak env key refused; session secret random', () => {
      const entry = encryptGrainTokenForVault('grain_pat_testvalue123', 'owner_a');
      assert.equal(decryptGrainTokenFromVault(entry, 'owner_a'), 'grain_pat_testvalue123');
      assert.equal(decryptGrainTokenFromVault(entry, 'owner_b'), null, 'swapped entry must not decrypt');
      const prevVercel = process.env.VERCEL;
      const prevKey = process.env.GRAIN_VAULT_MASTER_KEY;
      process.env.VERCEL = '1';
      try {
        process.env.GRAIN_VAULT_MASTER_KEY = 'weak-passphrase';
        assert.equal(isGrainVercelMissingEnvKey(), true);
        process.env.GRAIN_VAULT_MASTER_KEY = 'a'.repeat(64);
        assert.equal(isGrainVercelMissingEnvKey(), false);
      } finally {
        if (prevVercel === undefined) delete process.env.VERCEL; else process.env.VERCEL = prevVercel;
        if (prevKey === undefined) delete process.env.GRAIN_VAULT_MASTER_KEY; else process.env.GRAIN_VAULT_MASTER_KEY = prevKey;
      }
      assert.match(read('src/server/grainServerProxy.ts'), /LOCAL_SESSION_HMAC_SECRET = crypto\.randomBytes\(32\)/);
      assert.match(read('src/server/zoomServerProxy.ts'), /LOCAL_ZOOM_SESSION_HMAC_SECRET = crypto\.randomBytes\(32\)/);
    });

    // ---- #37 set id collisions
    await check('#37 sanitized/truncated set ids do not collide', async () => {
      const a = sanitizeSetIdForStorage(`${'x'.repeat(130)}A`);
      const b = sanitizeSetIdForStorage(`${'x'.repeat(130)}B`);
      assert.notEqual(a, b);
      assert.ok(a.length <= 120 && b.length <= 120);
      assert.notEqual(sanitizeSetIdForStorage('set/a'), sanitizeSetIdForStorage('set_a'));
      assert.equal(sanitizeSetIdForStorage('set_plain-1'), 'set_plain-1');
      await saveAuthoritativePublishedSet({ id: `${'y'.repeat(130)}A`, title: 'A', items: [] }, 'teacher_r14');
      await saveAuthoritativePublishedSet({ id: `${'y'.repeat(130)}B`, title: 'B', items: [] }, 'teacher_r14');
      const titles = [...db.getSetsMap().values()].map((d: any) => d.title);
      assert.ok(titles.includes('A') && titles.includes('B'), 'both sets stored');
    });

    // ---- #38 external images in DTOs
    await check('#38 external image URLs dropped from homework DTO', () => {
      const snap = sanitizePublicSetSnapshot({
        id: 's', title: 'S',
        items: [
          { id: '1', german: 'Hund', arabic: 'كلب', imageUrl: 'https://evil.example/x.png' },
          { id: '2', german: 'Katze', arabic: 'قطة', imageUrl: 'data:image/png;base64,AAAA' }
        ],
        grammarContent: { exercises: [], pageImageRefs: [{ id: 'p1', url: 'https://evil.example/y.png', dataUrl: 'data:image/png;base64,BBBB' }] }
      });
      assert.equal(snap.items[0].imageUrl, undefined);
      assert.ok(String(snap.items[1].imageUrl).startsWith('data:image/'));
      assert.deepEqual(snap.grammarContent.pageImageRefs, [{ id: 'p1' }]);
    });

    // ---- #39 MCP bare tokens
    await check('#39 MCP export redacts bare tokens in free text', () => {
      const out: any = __stripCredentialKeysForTesting(
        {
          note: 'portal code is AbC123456789 and grain_pat_abc123XYZ here',
          other: 'token: hunter2secret, Bearer abcdefgh12345678'
        },
        ['AbC123456789']
      );
      const json = JSON.stringify(out);
      for (const needle of ['AbC123456789', 'grain_pat_abc123XYZ', 'hunter2secret', 'abcdefgh12345678']) {
        assert.ok(!json.includes(needle), `leaked ${needle}`);
      }
      assert.ok(!__redactLiveLinksFromTextForTesting('see eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.signaturepart123').includes('eyJ'));
    });

    // ---- #40 portal row roster re-check
    await check('#40 portal homework link hidden when student left the roster', async () => {
      assert.equal(isPortalHomeworkRowStillVisible(
        { ownerUid: 'teacher_r14', groupId: 'g1', assignedStudents: [{ id: 'other' }] },
        'kid1', 'teacher_r14', 'g1'
      ), false);
      assert.equal(isPortalHomeworkRowStillVisible(
        { ownerUid: 'teacher_r14', groupId: 'g1', assignedStudents: [{ id: 'kid1' }] },
        'kid1', 'teacher_r14', 'g1'
      ), true);
      // Integration: snapshot row for an assignment in another group
      // whose roster excludes the student -> row keeps text, loses link.
      const token = 'ABCDEFGHJKLM';
      db.getPortalTokensMap().set(token, {
        token, studentId: 'kid1', ownerUid: 'teacher_r14',
        createdAt: new Date().toISOString(), revoked: false
      });
      db.getPortalSnapshotsMap().set('kid1', {
        studentId: 'kid1', ownerUid: 'teacher_r14', groupId: 'g_current',
        student: { name: 'Kid', groupName: 'G' },
        openHomework: [{
          assignmentId: 'hw_left_roster', title: 'Old HW', writtenText: 'do it',
          date: '2026-12-10', deadline: null, done: false, shortId: 'Left123'
        }],
        attendance: { present: 0, absent: 0, late: 0, last: [] },
        nextLesson: null, payment: { status: 'paid', amountDue: 0 },
        feedback: null, lastUpdatedAt: new Date().toISOString()
      });
      const hw = {
        id: 'hw_left_roster', ownerUid: 'teacher_r14', title: 'Old HW', isActive: true,
        groupId: 'g_old', shortId: 'Left123', assignedStudents: [{ id: 'other', name: 'Other' }],
        createdAt: '2026-12-10T00:00:00.000Z'
      };
      db.getAssignmentsMap().set(hw.id, { ...hw, payloadJson: JSON.stringify(hw) });
      const res = await fetch(`${baseUrl}/api/parent/resolve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token })
      });
      assert.equal(res.status, 200);
      const dto: any = await res.json();
      const row = (dto.homework || []).find((r: any) => r.assignmentId === 'hw_left_roster');
      assert.ok(row, 'row still shown');
      assert.equal(row.shortId, null, 'link withdrawn');
    });
  } finally {
    if (prevTeacherUid === undefined) delete process.env.MCP_TEACHER_UID;
    else process.env.MCP_TEACHER_UID = prevTeacherUid;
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
