/**
 * Review16 server/security/homework/MCP batch: problems 12-15, 35-42.
 * Run: NODE_ENV=test ./node_modules/.bin/tsx src/tests/review16Server.test.ts
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import express from 'express';
import expressApp, {
  __gradeServerHomeworkResponsesForTesting,
  clampClientTimestampToAssignment,
  isPortalHomeworkRowStillVisible,
  pickClientSubmissionFields,
  setGooglePublicCertsCacheForTesting
} from '../api/expressApp';
import {
  __queueTeacherCommandForTesting,
  __stripCredentialKeysForTesting,
  __writeToolDefsForTesting
} from '../api/mcpServer';
import {
  InMemoryAdminFirestore,
  MAX_SERVER_PAYLOAD_JSON_BYTES,
  assertServerPayloadJsonSize,
  deleteAuthoritativeSubmissionsForStudent,
  listAssignmentsByGroup,
  listPortalTokensForExport,
  setAdminFirestoreOverrideForTesting
} from '../server/firebaseAdmin';
import {
  __resetGrainServerVaultForTesting,
  __setGrainServerUpstreamFetchForTesting,
  registerGrainServerRoutes
} from '../server/grainServerProxy';
import {
  __resetZoomServerVaultForTesting,
  __setZoomServerUpstreamFetchForTesting,
  registerZoomServerRoutes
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

const vocabHw = (questionTypes: string[]): any => ({
  id: 'hw_r16_vocab',
  ownerUid: 'teacher_r16',
  targetQuestionCount: 10,
  questionTypes,
  setSnapshot: {
    id: 'set_r16',
    items: [{ id: 'it1', german: 'der Hund', arabic: 'كلب', article: 'der' }],
    grammarContent: { exercises: [] }
  }
});

async function main(): Promise<void> {
  const db = new InMemoryAdminFirestore();
  setAdminFirestoreOverrideForTesting(db as any);

  // ---- #12 vocab stage substitution
  await check('#12 full_word homework cannot be answered as article_quiz', async () => {
    const forged = await __gradeServerHomeworkResponsesForTesting(
      vocabHw(['full_word']),
      [{ questionId: 'q1', itemId: 'it1', questionType: 'article_quiz', selectedAnswer: 'der' }],
      { requireKnownQuestion: true }
    );
    assert.equal(forged.valid, false, 'unlisted easiest stage rejected');
    const synonym = await __gradeServerHomeworkResponsesForTesting(
      vocabHw(['full_word']),
      [{ questionId: 'q1', itemId: 'it1', questionType: 'der_die_das', selectedAnswer: 'der' }],
      { requireKnownQuestion: true }
    );
    assert.equal(synonym.valid, false, 'synonym spelling of unlisted stage rejected');
    const redirected = await __gradeServerHomeworkResponsesForTesting(
      vocabHw(['full_word']),
      [{ questionId: 'q1', itemId: 'it1', questionType: 'full_word', expectedField: 'article', selectedAnswer: 'der' }],
      { requireKnownQuestion: true }
    );
    assert.equal(redirected.valid, true);
    assert.equal(redirected.verifiedResponses[0].isCorrect, false, 'expectedField cannot redirect full_word to article');
    const legit = await __gradeServerHomeworkResponsesForTesting(
      vocabHw(['full_word']),
      [{ questionId: 'q1', itemId: 'it1', questionType: 'full_word', selectedAnswer: 'der Hund' }],
      { requireKnownQuestion: true }
    );
    assert.equal(legit.valid, true);
    assert.equal(legit.verifiedResponses[0].isCorrect, true, 'assigned stage still grades');
    const legitArticle = await __gradeServerHomeworkResponsesForTesting(
      vocabHw(['article_quiz']),
      [{ questionId: 'q1', itemId: 'it1', questionType: 'article_quiz', selectedAnswer: 'der' }],
      { requireKnownQuestion: true }
    );
    assert.equal(legitArticle.verifiedResponses[0].isCorrect, true, 'assigned article stage still grades');
  });

  // ---- #35 same grammar exercise, two accepted answers
  await check('#35 two accepted answers to one exercise count once', async () => {
    const hw: any = {
      id: 'hw_r16_gram',
      ownerUid: 'teacher_r16',
      targetQuestionCount: 10,
      questionTypes: ['grammar_exercise'],
      setSnapshot: {
        id: 'set_r16g',
        items: [],
        grammarContent: {
          exercises: [{
            id: 'ex1', type: 'fill_blank', question: 'Ich ___ hier.',
            correctAnswer: 'bin', acceptedAnswers: ['Bin', 'bin.']
          }]
        }
      }
    };
    const resp = (qid: string, ans: string) => ({
      questionId: qid, exerciseId: 'ex1', questionType: 'grammar_exercise', selectedAnswer: ans
    });
    const forged = await __gradeServerHomeworkResponsesForTesting(
      hw, [resp('q1', 'bin'), resp('q2', 'Bin')], { requireKnownQuestion: true }
    );
    assert.equal(forged.valid, true);
    assert.equal(forged.verifiedResponses.length, 1, 'accepted variants are ONE correct answer');
    const legit = await __gradeServerHomeworkResponsesForTesting(
      hw, [resp('q1', 'bin'), resp('q2', 'bist')], { requireKnownQuestion: true }
    );
    assert.equal(legit.verifiedResponses.length, 2, 'different wrong answer still counts as repeat');
  });

  // ---- #13 portal token redaction secrets are real
  await check('#13 export redaction gets real portal token values', async () => {
    db.getPortalTokensMap().set('AbCdEfGh1234', {
      token: 'AbCdEfGh1234', studentId: 'stu1', ownerUid: 'teacher_r16',
      createdAt: '2026-12-01T00:00:00.000Z', revoked: false, lastSnapshotAt: null
    });
    const { tokenValues: values } = await listPortalTokensForExport('teacher_r16');
    assert.deepEqual(values, ['AbCdEfGh1234']);
    const stripped: any = __stripCredentialKeysForTesting(
      { note: 'link code AbCdEfGh1234 please', other: 'keep me' },
      values
    );
    assert.ok(!JSON.stringify(stripped).includes('AbCdEfGh1234'), 'bare token in note redacted');
    assert.equal(stripped.other, 'keep me');
    const src = read('src/api/mcpServer.ts');
    assert.ok(!src.includes("allTokens.map((t: any) => String(t?.token"), 'empty-secrets list gone');
    assert.match(src, /listPortalTokensForExport\(ownerUid\)/);
  });

  // ---- #14 delete student data past 1000
  await check('#14 erasure pages past first 1000 submissions', async () => {
    const assignments = db.getAssignmentsMap();
    const hw = { id: 'hw_r16_del', ownerUid: 'teacher_r16', title: 'T', createdAt: '2026-12-01T00:00:00.000Z', isActive: true };
    assignments.set(hw.id, { ...hw, payloadJson: JSON.stringify(hw) });
    const submissions = db.getSubmissionsMap();
    for (let i = 0; i < 1005; i += 1) {
      const sub = {
        id: `sub_r16_${i}`, ownerUid: 'teacher_r16', assignmentId: hw.id,
        studentId: i >= 1000 ? 'target_student' : `other_${i}`,
        studentName: 'K', score: 0, accuracyPercent: 0, status: 'completed',
        completedAt: `2026-12-01T00:${String(Math.floor(i / 60)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}.000Z`
      };
      submissions.set(sub.id, { ...sub, payloadJson: JSON.stringify(sub) });
    }
    const result = await deleteAuthoritativeSubmissionsForStudent('teacher_r16', hw.id, { studentId: 'target_student' });
    assert.equal(result.complete, true);
    assert.equal(result.deletedCount, 5, 'submissions past page 1 deleted');
    for (let i = 1000; i < 1005; i += 1) {
      assert.equal(submissions.has(`sub_r16_${i}`), false);
    }
    assert.equal(submissions.size, 1000, 'other students untouched');
  });

  // ---- #36 group homework past 50 newer others + dead link gate
  await check('#36 group homework survives 50 newer other-group assignments', async () => {
    const assignments = db.getAssignmentsMap();
    for (let i = 0; i < 60; i += 1) {
      const a = {
        id: `hw_r16_other_${i}`, ownerUid: 'teacher_r16g', title: 'Other', groupId: 'group_other',
        createdAt: `2026-12-10T00:00:${String(i).padStart(2, '0')}.000Z`, isActive: true
      };
      assignments.set(a.id, { ...a, payloadJson: JSON.stringify(a) });
    }
    const mine = {
      id: 'hw_r16_mine', ownerUid: 'teacher_r16g', title: 'Mine', groupId: 'group_mine',
      createdAt: '2026-12-01T00:00:00.000Z', isActive: true, shortId: 'AbC1234'
    };
    assignments.set(mine.id, { ...mine, payloadJson: JSON.stringify(mine) });
    const rows = await listAssignmentsByGroup('teacher_r16g', 'group_mine');
    assert.deepEqual(rows.map((r: any) => r.id), ['hw_r16_mine']);
    // Dead-link gate used by both portal row branches.
    assert.equal(isPortalHomeworkRowStillVisible(
      { ...mine, status: 'closed' }, 'stu1', 'teacher_r16g', 'group_mine'
    ), false);
    assert.match(read('src/api/expressApp.ts'), /shortId: isPortalHomeworkRowStillVisible\(a, studentId, ownerUid, groupId\)/);
  });

  // ---- #37 MCP dedupe sliding window + third repeat
  await check('#37 dedupe: young pending dedupes, decided/old chain, 3rd repeat queues', async () => {
    const prevUid = process.env.MCP_TEACHER_UID;
    process.env.MCP_TEACHER_UID = 'teacher_r16mcp';
    try {
      const payload = { studentId: 'stu_r16', amount: 100, method: 'cash' };
      const first: any = await __queueTeacherCommandForTesting('Muse' as any, 'record_payment' as any, { ...payload });
      const firstDoc = JSON.parse(first.content[0].text);
      assert.equal(firstDoc.status, 'pending');
      const retry: any = await __queueTeacherCommandForTesting('Muse' as any, 'record_payment' as any, { ...payload });
      const retryDoc = JSON.parse(retry.content[0].text);
      assert.equal(retryDoc.duplicate, true, 'young pending retry dedupes (no bucket boundary)');
      assert.equal(retryDoc.commandId, firstDoc.commandId);

      const commands = db.getTeacherCommandsMap();
      const decide = (id: string) => {
        const doc = commands.get(id);
        commands.set(id, { ...doc, status: 'applied' });
      };
      decide(firstDoc.commandId);
      const second: any = await __queueTeacherCommandForTesting('Muse' as any, 'record_payment' as any, { ...payload });
      const secondDoc = JSON.parse(second.content[0].text);
      assert.equal(secondDoc.status, 'pending');
      assert.notEqual(secondDoc.commandId, firstDoc.commandId);
      decide(secondDoc.commandId);
      const third: any = await __queueTeacherCommandForTesting('Muse' as any, 'record_payment' as any, { ...payload });
      const thirdDoc = JSON.parse(third.content[0].text);
      assert.equal(thirdDoc.status, 'pending', 'legitimate third identical command queues');
      assert.notEqual(thirdDoc.commandId, secondDoc.commandId);
      // Old pending (>10 min) no longer swallows a new identical action.
      const thirdStored = commands.get(thirdDoc.commandId);
      commands.set(thirdDoc.commandId, {
        ...thirdStored,
        createdAt: new Date(Date.now() - 11 * 60 * 1000).toISOString()
      });
      const fourth: any = await __queueTeacherCommandForTesting('Muse' as any, 'record_payment' as any, { ...payload });
      const fourthDoc = JSON.parse(fourth.content[0].text);
      assert.equal(fourthDoc.status, 'pending', 'identical action after window queues fresh');
      assert.notEqual(fourthDoc.commandId, thirdDoc.commandId);
    } finally {
      if (prevUid === undefined) delete process.env.MCP_TEACHER_UID;
      else process.env.MCP_TEACHER_UID = prevUid;
    }
  });

  // ---- #40 MCP schema bounds
  await check('#40 MCP schemas bound arrays, certificate name, time', () => {
    const byType = new Map(__writeToolDefsForTesting.map((d: any) => [d.type, d.inputSchema]));
    assert.equal(byType.get('promote_students').safeParse({
      exceptStudentIds: Array.from({ length: 501 }, (_, i) => `s${i}`)
    }).success, false);
    assert.equal(byType.get('promote_students').safeParse({ exceptStudentIds: ['s1'] }).success, true);
    assert.equal(byType.get('create_homework').safeParse({
      setId: 'set1', studentIds: Array.from({ length: 201 }, (_, i) => `s${i}`)
    }).success, false);
    assert.equal(byType.get('generate_certificate').safeParse({
      studentId: 's1', certificateName: 'x'.repeat(201)
    }).success, false);
    assert.equal(byType.get('generate_certificate').safeParse({
      studentId: 's1', certificateName: 'Ali Ahmed'
    }).success, true);
    assert.equal(byType.get('change_group_time').safeParse({
      groupId: 'g1', weekday: 1, time: '99:99'
    }).success, false, '99:99 rejected');
    assert.equal(byType.get('change_group_time').safeParse({
      groupId: 'g1', weekday: 1, time: '15:00'
    }).success, true);
  });

  // ---- #39 backdating floor + alt-path fields
  await check('#39 timestamps floored at assignment creation', () => {
    const created = '2026-12-10T10:00:00.000Z';
    assert.equal(
      clampClientTimestampToAssignment('2020-01-01T00:00:00.000Z', created),
      created,
      'backdate before assignment floored'
    );
    const picked = pickClientSubmissionFields(
      { id: 'sub1', startedAt: '2020-01-01T00:00:00.000Z', completedAt: '2020-01-02T00:00:00.000Z' },
      false,
      { createdAt: created }
    );
    assert.equal(picked.startedAt, created);
    assert.equal(picked.completedAt, created);
    const src = read('src/api/expressApp.ts');
    assert.match(src, /cleanSub\.serverReceivedAt = new Date\(\)\.toISOString\(\)/);
    assert.match(src, /serverReceivedAt: nowIso/);
    assert.match(src, /cleanSub\.assignmentTitle = String\(targetHw\.title\)/);
  });

  // ---- #42 payload cap aligned with rules
  await check('#42 server payload cap matches firestore.rules 500000', () => {
    assert.equal(MAX_SERVER_PAYLOAD_JSON_BYTES, 500_000);
    assert.throws(
      () => assertServerPayloadJsonSize('x'.repeat(500_001), 'Assignment'),
      /too large/
    );
    assert.equal(assertServerPayloadJsonSize('x'.repeat(500_000), 'Assignment').length, 500_000);
    const rules = read('firestore.rules');
    assert.ok(!rules.includes('900000'), 'rules unchanged at 500000');
    assert.ok((rules.match(/payloadJson\.size\(\) <= 500000/g) || []).length >= 4);
  });

  // ---- #38 relay honest counts / cursor / method (real route)
  const server = expressApp.listen(0);
  const baseUrl = `http://127.0.0.1:${(server.address() as any).port}`;
  try {
    await check('#38 relay storedCount counts retained, cursor/method honest', async () => {
      const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${jwtFor('relay_r16')}` };
      const chunk = {
        id: 'chunk_r16_1', categoryKey: 'cat', chunkIndex: 0, totalChunks: 1,
        updatedAtMs: Date.now(), updatedAtIso: new Date().toISOString(),
        deviceId: 'dev1', payloadChunk: 'hello'
      };
      const post = await fetch(`${baseUrl}/api/workspace/delta`, {
        method: 'POST', headers,
        body: JSON.stringify({ workspaceId: 'relay_r16', chunks: [chunk, chunk] })
      });
      const postBody: any = await post.json();
      assert.equal(post.status, 200);
      assert.equal(postBody.storedCount, 1, 'duplicate ids count once, not chunks.length');
      assert.equal(postBody.submittedCount, 1);
      const badCursor = await fetch(
        `${baseUrl}/api/workspace/delta?workspaceId=relay_r16&limit=10&cursor=nope_r16`,
        { headers }
      );
      assert.equal(badCursor.status, 410, 'unknown cursor does not silently restart');
      const put = await fetch(`${baseUrl}/api/workspace/delta`, { method: 'PUT', headers, body: '{}' });
      assert.equal(put.status, 405, 'unsupported method is not fake success');
      assert.match(read('src/api/expressApp.ts'), /RELAY_STORAGE_FULL/);
    });
  } finally {
    server.close();
  }

  // ---- #41 Grain connect verifies before saving; #15 Zoom race
  const app = express();
  app.use(express.json());
  const verifyOk = async () => ({ isValid: true, payload: { sub: 'teacher_r16vault', email: 't@example.com' } });
  registerGrainServerRoutes(app, verifyOk as any);
  registerZoomServerRoutes(app, verifyOk as any);
  const vaultServer = app.listen(0);
  const vaultBase = `http://127.0.0.1:${(vaultServer.address() as any).port}`;
  const vHeaders = { 'Content-Type': 'application/json', Authorization: 'Bearer test' };
  try {
    await check('#41 Grain connect rejects unverified token, saves verified', async () => {
      __resetGrainServerVaultForTesting();
      __setGrainServerUpstreamFetchForTesting(async () =>
        new Response(JSON.stringify({ error: 'bad token' }), { status: 401 }) as any
      );
      const bad = await fetch(`${vaultBase}/api/grain/connect`, {
        method: 'POST', headers: vHeaders, body: JSON.stringify({ token: 'grain_pat_fakefake123' })
      });
      assert.equal(bad.status, 401);
      assert.equal((await bad.json()).saved, false);
      const status1: any = await (await fetch(`${vaultBase}/api/grain/status`, { headers: vHeaders })).json();
      assert.equal(status1.hasToken, false, 'unverified token not stored / not connected');

      __setGrainServerUpstreamFetchForTesting(async () =>
        new Response(JSON.stringify({ ok: true }), { status: 503 }) as any
      );
      const down = await fetch(`${vaultBase}/api/grain/connect`, {
        method: 'POST', headers: vHeaders, body: JSON.stringify({ token: 'grain_pat_fakefake123' })
      });
      assert.equal(down.status, 502, 'unreachable Grain saves nothing');
      assert.equal((await down.json()).saved, false);

      __setGrainServerUpstreamFetchForTesting(async (url: string) => {
        assert.ok(String(url).includes('token-info'), 'verifies via token-info');
        return new Response(JSON.stringify({ ok: true }), { status: 200 }) as any;
      });
      const good = await fetch(`${vaultBase}/api/grain/connect`, {
        method: 'POST', headers: vHeaders, body: JSON.stringify({ token: 'grain_pat_fakefake123' })
      });
      assert.equal(good.status, 200);
      assert.equal((await good.json()).saved, true);
      await fetch(`${vaultBase}/api/grain/disconnect`, { method: 'POST', headers: vHeaders });
      __setGrainServerUpstreamFetchForTesting(null);
      __resetGrainServerVaultForTesting();
    });

    await check('#15 Zoom test-connection cannot resurrect disconnected credentials', async () => {
      __resetZoomServerVaultForTesting();
      let delayProfile = false;
      let releaseProfile: (() => void) | null = null;
      __setZoomServerUpstreamFetchForTesting(async (url: string) => {
        if (String(url).startsWith('https://zoom.us/oauth/token')) {
          return new Response(JSON.stringify({ access_token: 'fake_access', expires_in: 3600 }), { status: 200 }) as any;
        }
        if (String(url) === 'https://api.zoom.us/v2/users/me') {
          if (delayProfile) {
            await new Promise<void>((resolve) => { releaseProfile = resolve; });
          }
          return new Response(JSON.stringify({ id: 'host1', email: 't@example.com', type: 2 }), { status: 200 }) as any;
        }
        return new Response(JSON.stringify({ message: 'nf' }), { status: 404 }) as any;
      });
      const connect = await fetch(`${vaultBase}/api/zoom/connect`, {
        method: 'POST', headers: vHeaders,
        body: JSON.stringify({ accountId: 'acc_r16_123456', clientId: 'cid_r16_123456', clientSecret: 'fake_value_r16' })
      });
      assert.equal(connect.status, 200, await connect.clone().text().catch(() => ''));

      delayProfile = true;
      const testPromise = fetch(`${vaultBase}/api/zoom/test-connection`, { method: 'POST', headers: vHeaders });
      // Let the test request reach the delayed profile probe, then disconnect.
      for (let i = 0; i < 50 && !releaseProfile; i += 1) {
        await new Promise((r) => setTimeout(r, 20));
      }
      assert.ok(releaseProfile, 'profile probe in flight');
      const disconnect = await fetch(`${vaultBase}/api/zoom/disconnect`, { method: 'POST', headers: vHeaders });
      assert.equal(disconnect.status, 200);
      releaseProfile!();
      const testRes = await testPromise;
      assert.equal(testRes.status, 409, 'stale test does not resurrect credentials');
      delayProfile = false;
      const retest = await fetch(`${vaultBase}/api/zoom/test-connection`, { method: 'POST', headers: vHeaders });
      assert.equal(retest.status, 404, 'credentials stay deleted');
      __setZoomServerUpstreamFetchForTesting(null);
      __resetZoomServerVaultForTesting();
    });
  } finally {
    vaultServer.close();
  }

  console.log(`\nreview16Server: ${passed} checks passed`);
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  }
);
