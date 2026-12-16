/**
 * Review18 lane B (server/security/MCP/homework-server): items
 * 5, 6, 23-30 plus the five merge-conflict resolutions.
 * Run from a scratch cwd so Grain/Zoom vault files land in /tmp:
 *   (cd /tmp && NODE_ENV=test <repo>/node_modules/.bin/tsx \
 *     <repo>/src/tests/review18Server.test.ts)
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';

process.env.MCP_TEACHER_UID = 'teacher_r18';
(globalThis as any).__TEST_ENV__ = true;

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p: string) => readFileSync(path.join(repoRoot, p), 'utf8');

const expressApp = (await import('../api/expressApp')).default;
const {
  __gradeServerHomeworkResponsesForTesting,
  resolveCanonicalCheckAnswerProbeIds,
  setGooglePublicCertsCacheForTesting
} = await import('../api/expressApp');
const {
  __queueTeacherCommandForTesting,
  __stripCredentialKeysForTesting,
  redactPendingCommandDetails
} = await import('../api/mcpServer');
const {
  InMemoryAdminFirestore,
  SET_CACHE_TTL_MS,
  getAuthoritativePublishedSet,
  getAuthoritativeShortLink,
  listAllSubmissionsByOwner,
  listAuthoritativeAssignmentsDetailed,
  listAuthoritativePublishedSets,
  listAuthoritativeSubmissionsDetailed,
  listPortalTokensByOwnerDetailed,
  listPortalTokensForExport,
  saveAuthoritativePublishedSet,
  setAdminFirestoreOverrideForTesting
} = await import('../server/firebaseAdmin');
const { isTeacherProxyAllowed, registerGrainServerRoutes } =
  await import('../server/grainServerProxy');
const { registerZoomServerRoutes } = await import('../server/zoomServerProxy');

let passed = 0;
async function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  await fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

const db = new InMemoryAdminFirestore();
setAdminFirestoreOverrideForTesting(db as any);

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

const vocabHw = (extra: any = {}): any => ({
  id: 'hw_r18', ownerUid: 'teacher_r18', targetQuestionCount: 2,
  questionTypes: ['full_word', 'article_quiz'],
  questionTypeCounts: { full_word: 2, article_quiz: 0 },
  setSnapshot: {
    id: 'set_r18',
    items: [
      { id: 'it1', german: 'der Hund', arabic: 'كلب', article: 'der' },
      { id: 'it2', german: 'die Katze', arabic: 'قطة', article: 'die' }
    ],
    grammarContent: { exercises: [] }
  },
  ...extra
});
const correctCount = (graded: any) =>
  graded.verifiedResponses.filter((r: any) => r.isCorrect).length;

async function main(): Promise<void> {
  // ---- merge conflicts: no markers left in lane-B files
  await check('merge: no conflict markers in lane-B files', () => {
    for (const f of [
      'src/api/expressApp.ts', 'src/api/mcpServer.ts', 'src/server/firebaseAdmin.ts',
      'src/server/grainServerProxy.ts', 'src/server/zoomServerProxy.ts'
    ]) {
      assert.ok(!read(f).includes('<<<<<<<'), `${f} still has conflict markers`);
      assert.ok(!read(f).includes('>>>>>>>'), `${f} still has conflict markers`);
    }
    // Relay cursor keeps the explicit 410 (review16) — no silent restart (review17).
    assert.match(read('src/api/expressApp.ts'), /CURSOR_EXPIRED/);
    // Zoom imports union both batches.
    const zoom = read('src/server/zoomServerProxy.ts');
    assert.match(zoom, /loadOrCreateMasterKeyFile/);
    assert.match(zoom, /pruneBoundedProxyMap/);
  });

  await check('merge: claimed dedupes (r17) and old pending chains (r16)', async () => {
    db.clear();
    const payload = { studentId: 's1', amount: 100, idempotencyKey: 'r18-merge' };
    const first: any = await __queueTeacherCommandForTesting('muse' as any, 'record_payment' as any, payload);
    const firstId = JSON.parse(first.content[0].text).commandId;
    const map = db.getTeacherCommandsMap();
    map.get(firstId).status = 'claimed';
    const retry: any = await __queueTeacherCommandForTesting('muse' as any, 'record_payment' as any, payload);
    assert.equal(JSON.parse(retry.content[0].text).duplicate, true, 'claimed retry dedupes');
    assert.equal(map.size, 1);
    // Old pending (>10 min) no longer swallows a new identical action.
    map.get(firstId).status = 'pending';
    map.get(firstId).createdAt = new Date(Date.now() - 11 * 60 * 1000).toISOString();
    const later: any = await __queueTeacherCommandForTesting('muse' as any, 'record_payment' as any, payload);
    const laterData = JSON.parse(later.content[0].text);
    assert.equal(laterData.status, 'pending');
    assert.notEqual(laterData.commandId, firstId);
  });

  await check('merge: deleted sets cursor terminates (r17) in tuple listing (r15)', async () => {
    db.clear();
    const page = await listAuthoritativePublishedSets({ limit: 2, cursor: 'set_gone_r18' });
    assert.deepEqual(page, { sets: [], nextCursor: null, hasMore: false });
  });

  // ---- #5 stage-count bypass via expectedField / type spelling
  await check('#5 full_word + expectedField=article grades the word, not der/die/das', async () => {
    const graded = await __gradeServerHomeworkResponsesForTesting(vocabHw(), [
      { questionId: 'q1', itemId: 'it1', questionType: 'full_word', expectedField: 'article', selectedAnswer: 'der' },
      { questionId: 'q2', itemId: 'it2', questionType: ' full_word ', expectedField: 'article', selectedAnswer: 'die' }
    ], { requireKnownQuestion: true });
    assert.equal(graded.valid, true);
    assert.equal(correctCount(graded), 0, 'article answers never credit the full_word stage');
  });

  await check('#5 type/questionType mismatch cannot consume another stage count', async () => {
    // Grading reads r.type (article_quiz, declared count 0); the cap
    // used to read r.questionType (full_word, count 2).
    const graded = await __gradeServerHomeworkResponsesForTesting(vocabHw(), [
      { questionId: 'q1', itemId: 'it1', type: 'article_quiz', questionType: 'full_word', selectedAnswer: 'der' },
      { questionId: 'q2', itemId: 'it2', questionType: 'full_word', selectedAnswer: 'die Katze' }
    ], { requireKnownQuestion: true });
    assert.equal(graded.valid, true);
    assert.equal(correctCount(graded), 1, 'only the genuine full_word answer counts');
  });

  // ---- #6 missing-letter without index
  await check('#6 index-less missing-letter claims never count correct', async () => {
    const hw = vocabHw({
      questionTypes: ['missing_letter'],
      questionTypeCounts: { missing_letter: 2 }
    });
    const claimed = await __gradeServerHomeworkResponsesForTesting(hw, [
      { questionId: 'q1', itemId: 'it1', questionType: 'missing_letter', isCorrect: true, selectedAnswer: 'H' },
      { questionId: 'q2', itemId: 'it2', questionType: 'missing_letter', isCorrect: true, selectedAnswer: 'K' }
    ], { requireKnownQuestion: true });
    assert.equal(claimed.valid, true);
    assert.equal(correctCount(claimed), 0, 'deleted index cannot mint 100%');
    assert.equal(claimed.verifiedResponses[0].clientIsCorrect, true, 'client claim preserved for teacher');
    const indexed = await __gradeServerHomeworkResponsesForTesting(hw, [
      { questionId: 'q1', itemId: 'it1', questionType: 'missing_letter', missingIndex: 0, selectedAnswer: 'H' },
      { questionId: 'q2', itemId: 'it2', questionType: 'missing_letter', missingIndex: 0, selectedAnswer: 'X' }
    ], { requireKnownQuestion: true });
    assert.equal(correctCount(indexed), 1, 'indexed answers still server-verify');
  });

  // ---- #23 short link serves fresh parent, not stale snapshot
  await check('#23 short link reflects parent-only update', async () => {
    db.clear();
    const freshDeadline = new Date(Date.now() + 7 * 86400_000).toISOString();
    db.getAssignmentsMap().set('hw_r18_link', {
      id: 'hw_r18_link', ownerUid: 'teacher_r18', title: 'Fresh title',
      shortId: 'LinkR18', shareToken: 'tok_r18', isActive: true,
      deadline: freshDeadline,
      assignedStudents: [{ id: 'stu_keep', name: 'Keep' }],
      setSnapshot: {
        id: 'set_r18',
        items: [{ id: 'it_new', german: 'das Haus', arabic: 'بيت' }],
        grammarContent: { exercises: [{ id: 'ex1', question: 'Q?', correctAnswer: 'secret-answer' }] }
      }
    });
    const staleSnapshot = {
      id: 'hw_r18_link', title: 'Stale title', shortId: 'LinkR18',
      deadline: new Date(Date.now() + 86400_000).toISOString(),
      assignedStudents: [{ id: 'stu_keep', name: 'Keep' }, { id: 'stu_removed', name: 'Removed' }],
      setSnapshot: {
        id: 'set_r18',
        items: [{ id: 'it_old', german: 'der Hund', arabic: 'كلب' }],
        grammarContent: { exercises: [] }
      }
    };
    db.getShortLinksMap().set('LinkR18', {
      shortId: 'LinkR18', assignmentId: 'hw_r18_link', ownerUid: 'teacher_r18',
      isActive: true, payloadJson: JSON.stringify(staleSnapshot)
    });
    const resolved = await getAuthoritativeShortLink('LinkR18');
    assert.equal(resolved.status, 'resolved');
    assert.equal(resolved.assignment.title, 'Fresh title');
    assert.equal(resolved.assignment.deadline, freshDeadline, 'moved deadline is live');
    assert.deepEqual(
      resolved.assignment.assignedStudents.map((s: any) => s.id),
      ['stu_keep'],
      'removed student is gone'
    );
    assert.equal(resolved.assignment.setSnapshot.items[0].id, 'it_new', 'fresh questions');
    assert.ok(
      !JSON.stringify(resolved.assignment).includes('secret-answer'),
      'answer key still stripped by the public sanitizer'
    );
    assert.equal(resolved.assignment.shareToken, 'tok_r18', 'internal token check still works');
  });

  // ---- #24 pending command details redaction
  await check('#24 pending details leak no free links or correct answers', () => {
    const payload = {
      studentId: 'stu1',
      note: 'join https://zoom.us/j/123456789?pwd=abc or portal https://example.com/parent?token=tok123',
      shortId: 'LinkR18',
      set: {
        title: 'Tiere',
        exercises: [{ id: 'ex1', question: 'Ich ___ hier', correctAnswer: 'bin', acceptedAnswers: ['bin'] }]
      },
      homework: { correctAnswer: 'der Hund' }
    };
    const details: any = redactPendingCommandDetails(
      __stripCredentialKeysForTesting(JSON.parse(JSON.stringify(payload)))
    );
    const text = JSON.stringify(details);
    assert.ok(!text.includes('zoom.us'), 'free-text Zoom link redacted');
    assert.ok(!text.includes('tok123'), 'free-text portal token redacted');
    assert.ok(!text.includes('LinkR18'), 'shortId redacted');
    assert.ok(!text.includes('der Hund'), 'correct answer redacted');
    assert.ok(!text.includes('"bin"'), 'exercise correctAnswer redacted');
    assert.equal(details.studentId, 'stu1', 'identifying fields survive');
    // Function alone (no strip pass) also redacts keys + free links.
    const direct = JSON.stringify(redactPendingCommandDetails(payload));
    assert.ok(!direct.includes('zoom.us'));
    assert.ok(!direct.includes('der Hund'));
  });

  // ---- #25 published-set cache staleness bound
  await check('#25 set cache TTL is 45s and unpublish refreshes immediately', async () => {
    assert.equal(SET_CACHE_TTL_MS, 45_000);
    db.clear();
    const setDoc = {
      id: 'set_r18_cache', title: 'Cache', published: true,
      createdByUid: 'teacher_r18', updatedAtIso: new Date().toISOString(),
      payloadJson: JSON.stringify({
        id: 'set_r18_cache', title: 'Cache', published: true,
        createdByUid: 'teacher_r18', items: [{ id: 'i1', german: 'der Hund' }]
      })
    };
    db.getSetsMap().set('set_r18_cache', { ...setDoc });
    const first = await getAuthoritativePublishedSet('set_r18_cache');
    assert.equal(first.title, 'Cache');
    // Deleted behind the cache's back: still served inside the TTL…
    db.getSetsMap().set('set_r18_cache', { ...setDoc, deleted: true, published: false });
    const realNow = Date.now;
    try {
      Date.now = () => realNow() + SET_CACHE_TTL_MS + 1000;
      const after = await getAuthoritativePublishedSet('set_r18_cache');
      assert.equal(after, null, 'past the 45s bound the pulled set is gone');
    } finally {
      Date.now = realNow;
    }
    // Unpublish through the server refreshes the entry at once.
    db.getSetsMap().set('set_r18_cache', { ...setDoc });
    await getAuthoritativePublishedSet('set_r18_cache');
    await saveAuthoritativePublishedSet(
      { id: 'set_r18_cache', title: 'Cache', published: false, items: [{ id: 'i1', german: 'der Hund' }] },
      'teacher_r18'
    );
    assert.equal(
      await getAuthoritativePublishedSet('set_r18_cache'),
      null,
      'same-instance unpublish is immediate, no TTL wait'
    );
  });

  // ---- #26 portal token truncation marker
  await check('#26 portal token list declares truncation past 500', async () => {
    db.clear();
    const map = db.getPortalTokensMap();
    for (let i = 0; i < 501; i += 1) {
      map.set(`tok_r18_${i}`, {
        studentId: `stu_${i}`, ownerUid: 'teacher_r18',
        createdAt: '2026-01-01T00:00:00.000Z', revoked: i < 490
      });
    }
    const detailed = await listPortalTokensByOwnerDetailed('teacher_r18');
    assert.equal(detailed.tokens.length, 500);
    assert.equal(detailed.truncated, true);
    assert.equal(detailed.docsRead, 501);
    const exported = await listPortalTokensForExport('teacher_r18');
    assert.equal(exported.truncated, true, 'export carries the marker too');
    db.clear();
    map.set('tok_only', { studentId: 'stu_1', ownerUid: 'teacher_r18', createdAt: '', revoked: false });
    const small = await listPortalTokensByOwnerDetailed('teacher_r18');
    assert.equal(small.truncated, false);
    assert.equal(small.tokens.length, 1);
  });

  // ---- #27/#28 truncation markers + newest-first MCP submissions
  await check('#27/#28 lists declare truncation; MCP submissions are newest-first', async () => {
    db.clear();
    const assignments = db.getAssignmentsMap();
    for (let i = 0; i < 501; i += 1) {
      assignments.set(`hw_r18_${i}`, {
        id: `hw_r18_${i}`, ownerUid: 'teacher_r18', title: `HW ${i}`,
        createdAt: new Date(Date.UTC(2026, 0, 1) + i * 60_000).toISOString()
      });
    }
    const aDetailed = await listAuthoritativeAssignmentsDetailed('teacher_r18');
    assert.equal(aDetailed.assignments.length, 500);
    assert.equal(aDetailed.truncated, true);
    assert.equal(aDetailed.assignments[0].id, 'hw_r18_500', 'newest first');
    assert.equal(aDetailed.nextCursor, 'hw_r18_1', 'cursor continues past the cap');

    const submissions = db.getSubmissionsMap();
    for (let i = 0; i < 501; i += 1) {
      submissions.set(`sub_r18_${i}`, {
        id: `sub_r18_${i}`, ownerUid: 'teacher_r18', assignmentId: 'hw_r18_500',
        status: 'completed',
        completedAt: new Date(Date.UTC(2026, 0, 1) + i * 60_000).toISOString()
      });
    }
    const sDetailed = await listAuthoritativeSubmissionsDetailed('teacher_r18');
    assert.equal(sDetailed.truncated, true);
    assert.equal(sDetailed.submissions[0].id, 'sub_r18_500');
    const mcp = await listAllSubmissionsByOwner('teacher_r18', 500);
    assert.equal(mcp.truncated, true);
    assert.equal(mcp.submissions.length, 500);
    assert.equal(mcp.submissions[0].id, 'sub_r18_500', 'newest submission kept');
    assert.ok(
      !mcp.submissions.some((s: any) => s.id === 'sub_r18_0'),
      'the OLDEST is dropped by the cap, not a random one'
    );
  });

  await check('#27 unpaginated HTTP lists carry truncated/hasMore/nextCursor', async () => {
    // Seeded by the previous check (501 assignments + 501 submissions).
    const server = expressApp.listen(0);
    try {
      const base = `http://127.0.0.1:${(server.address() as any).port}`;
      const headers = { Authorization: `Bearer ${jwtFor('teacher_r18')}` };
      const aRes = await fetch(`${base}/api/teacher/assignments`, { headers });
      assert.equal(aRes.status, 200);
      const aBody: any = await aRes.json();
      assert.equal(aBody.assignments.length, 500);
      assert.equal(aBody.truncated, true);
      assert.equal(aBody.hasMore, true);
      assert.ok(aBody.nextCursor);
      const sRes = await fetch(`${base}/api/homework/submissions`, { headers });
      assert.equal(sRes.status, 200);
      const sBody: any = await sRes.json();
      assert.equal(sBody.submissions.length, 500);
      assert.equal(sBody.truncated, true);
      assert.ok(sBody.nextCursor);
    } finally {
      server.close();
    }
  });

  // ---- #29 teacher-only Grain/Zoom proxy
  await check('#29 stranger account is refused by both proxies; teacher passes', async () => {
    assert.equal(isTeacherProxyAllowed('teacher_r18'), true);
    assert.equal(isTeacherProxyAllowed('stranger_r18'), false);
    assert.equal(isTeacherProxyAllowed('local_device1'), true, 'loopback device flow unchanged');
    assert.equal(isTeacherProxyAllowed(''), false);

    const app = express();
    app.use(express.json());
    let currentUid = 'stranger_r18';
    const verify = async () => ({ isValid: true, payload: { sub: currentUid } });
    registerGrainServerRoutes(app, verify as any);
    registerZoomServerRoutes(app, verify as any);
    const server = app.listen(0);
    try {
      const base = `http://127.0.0.1:${(server.address() as any).port}`;
      const headers = { Authorization: 'Bearer test-token', 'Content-Type': 'application/json' };
      assert.equal((await fetch(`${base}/api/grain/status`, { headers })).status, 403);
      assert.equal((await fetch(`${base}/api/zoom/status`, { headers })).status, 403);
      assert.equal(
        (await fetch(`${base}/api/grain/connect`, {
          method: 'POST', headers, body: JSON.stringify({ token: 'grain_pat_fakefake123' })
        })).status,
        403,
        'stranger cannot store vault credentials'
      );
      currentUid = 'teacher_r18';
      assert.equal((await fetch(`${base}/api/grain/status`, { headers })).status, 200, 'teacher flow intact');
      assert.equal((await fetch(`${base}/api/zoom/status`, { headers })).status, 200, 'teacher flow intact');
    } finally {
      server.close();
    }
  });

  // ---- #30 probe identity collapse
  await check('#30 itemId/germanWord and verbId/infinitive share one probe bucket', () => {
    const snapshot = { items: [{ id: 'it1', german: 'der Hund', arabic: 'كلب' }] };
    const verbs = [{ id: 'v1', infinitive: 'sein', praesens: { ich: 'bin' } }];
    assert.deepEqual(resolveCanonicalCheckAnswerProbeIds({ itemId: 'it1' }, snapshot, verbs), ['it1']);
    assert.deepEqual(resolveCanonicalCheckAnswerProbeIds({ germanWord: 'Hund' }, snapshot, verbs), ['it1']);
    assert.deepEqual(resolveCanonicalCheckAnswerProbeIds({ germanWord: 'der Hund' }, snapshot, verbs), ['it1']);
    assert.deepEqual(resolveCanonicalCheckAnswerProbeIds({ verbId: 'v1' }, snapshot, verbs), ['v1']);
    assert.deepEqual(resolveCanonicalCheckAnswerProbeIds({ infinitive: 'Sein' }, snapshot, verbs), ['v1']);
  });

  await check('#30 swapping itemId for germanWord does not reset the probe cap', async () => {
    db.clear();
    db.getAssignmentsMap().set('hw_r18_probe', {
      id: 'hw_r18_probe', ownerUid: 'teacher_r18', title: 'Probe',
      createdAt: new Date().toISOString(), isActive: true, audienceMode: 'open',
      shortId: 'ProbeR18', shareToken: 'tok_probe_r18',
      deadline: new Date(Date.now() + 86400_000).toISOString(),
      questionTypes: ['full_word'],
      setSnapshot: {
        id: 'set_r18', items: [{ id: 'it1', german: 'der Hund', arabic: 'كلب', article: 'der' }],
        grammarContent: { exercises: [] }
      }
    });
    const server = expressApp.listen(0);
    try {
      const base = `http://127.0.0.1:${(server.address() as any).port}`;
      const probe = (extra: any) => fetch(`${base}/api/homework/check-answer`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assignmentId: 'hw_r18_probe', token: 'tok_probe_r18',
          questionType: 'full_word', selectedAnswer: 'die Katze', ...extra
        })
      });
      for (let i = 0; i < 3; i += 1) {
        assert.equal((await probe({ itemId: 'it1' })).status, 200, `probe ${i + 1} by itemId`);
      }
      assert.equal(
        (await probe({ germanWord: 'der Hund' })).status,
        429,
        'fourth probe by germanWord hits the same cap'
      );
      assert.equal(
        (await probe({ itemId: 'it1', expectedField: 'article' })).status,
        429,
        'expectedField swap does not mint a fresh bucket either'
      );
    } finally {
      server.close();
    }
  });

  console.log(`\nreview18Server: ${passed} checks passed`);
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  }
);
