/**
 * Review17 server/security/MCP/Zoom/Grain-vault batch: items 7-10, 22-29.
 * Run from a scratch cwd so Zoom/Grain vault files land in /tmp, never
 * in the repo:  (cd /tmp && NODE_ENV=test <repo>/node_modules/.bin/tsx
 * <repo>/src/tests/review17Server.test.ts)
 */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.MCP_TEACHER_UID = 'teacher_r17';
(globalThis as any).__TEST_ENV__ = true;

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p: string) => readFileSync(path.join(repoRoot, p), 'utf8');

const expressApp = (await import('../api/expressApp')).default;
const {
  __gradeServerHomeworkResponsesForTesting,
  emailToLegacyWorkspaceId,
  isHomeworkLinkAuthorized
} = await import('../api/expressApp');
const {
  __queueTeacherCommandForTesting,
  cairoMonthString,
  listLivePendingTeacherCommands
} = await import('../api/mcpServer');
const {
  InMemoryAdminFirestore,
  __resetDuplicateConflictThrottleForTesting,
  listAuthoritativeAssignmentsPage,
  listAuthoritativePublishedSets,
  listHomeworkSubmissionConflicts,
  recordDuplicateAttemptConflict,
  setAdminFirestoreOverrideForTesting
} = await import('../server/firebaseAdmin');
const { loadOrCreateMasterKeyFile } = await import('../server/grainServerProxy');
const {
  __resetZoomServerVaultForTesting,
  __setZoomServerUpstreamFetchForTesting
} = await import('../server/zoomServerProxy');
const { emailToWorkspaceId } = await import('../shared/firebaseCloudSync');

let passed = 0;
async function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  await fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

const db = new InMemoryAdminFirestore();
setAdminFirestoreOverrideForTesting(db as any);

async function main(): Promise<void> {
  // ---- #7 claimed command dedupes instead of a second card
  await check('#7 retry while claimed creates no second confirmation card', async () => {
    db.clear();
    const payload = { studentId: 's1', amount: 100, idempotencyKey: 'r17-claimed-test' };
    const first: any = await __queueTeacherCommandForTesting('muse' as any, 'record_payment' as any, payload);
    const firstData = JSON.parse(first.content[0].text);
    assert.ok(firstData.commandId);
    const map = db.getTeacherCommandsMap();
    assert.equal(map.size, 1);
    // Device claimed it and is executing.
    map.get(firstData.commandId).status = 'claimed';
    const retry: any = await __queueTeacherCommandForTesting('muse' as any, 'record_payment' as any, payload);
    const retryData = JSON.parse(retry.content[0].text);
    assert.equal(retryData.duplicate, true, 'claimed retry must dedupe');
    assert.equal(retryData.commandId, firstData.commandId);
    assert.equal(map.size, 1, 'no second card may be queued');
    // A decided command still allows a legit repeat.
    map.get(firstData.commandId).status = 'applied';
    const repeat: any = await __queueTeacherCommandForTesting('muse' as any, 'record_payment' as any, payload);
    const repeatData = JSON.parse(repeat.content[0].text);
    assert.notEqual(repeatData.commandId, firstData.commandId);
    assert.equal(map.size, 2);
  });

  // ---- #28 expired pending docs cannot hide live ones
  await check('#28 live pending command visible behind 250 expired', async () => {
    db.clear();
    const map = db.getTeacherCommandsMap();
    for (let i = 0; i < 250; i += 1) {
      map.set(`cmd_expired_${i}`, {
        id: `cmd_expired_${i}`, type: 'record_payment', payload: {},
        status: 'pending', ownerUid: 'teacher_r17',
        createdAt: '2026-01-01T00:00:00.000Z', expiresAt: '2026-01-01T01:00:00.000Z'
      });
    }
    map.set('cmd_live', {
      id: 'cmd_live', type: 'record_payment', payload: {},
      status: 'pending', ownerUid: 'teacher_r17',
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 3600_000).toISOString()
    });
    const live = await listLivePendingTeacherCommands('teacher_r17');
    assert.deepEqual(live.map((d: any) => d.id), ['cmd_live']);
  });

  // ---- #29 Cairo month
  await check('#29 finance default month is Africa/Cairo, not UTC', () => {
    // 22:30 UTC Dec 31 = 00:30 Cairo Jan 1 (UTC+2 winter).
    assert.equal(cairoMonthString(new Date('2026-12-31T22:30:00.000Z')), '2027-01');
    // 20:30 UTC Jun 30 = 23:30 Cairo Jun 30 (UTC+3 DST) — still June.
    assert.equal(cairoMonthString(new Date('2026-06-30T20:30:00.000Z')), '2026-06');
    // 21:30 UTC Jun 30 = 00:30 Cairo Jul 1.
    assert.equal(cairoMonthString(new Date('2026-06-30T21:30:00.000Z')), '2026-07');
    assert.match(read('src/api/mcpServer.ts'), /month \?\? cairoMonthString\(\)/);
  });

  // ---- #8 accepted-form / category inflation without stage counts
  const vocabHw = (questionTypes: string[]): any => ({
    id: 'hw_r17', ownerUid: 'teacher_r17', targetQuestionCount: 20,
    questionTypes,
    setSnapshot: {
      id: 'set_r17',
      items: [{ id: 'it1', german: 'der Hund', arabic: 'كلب', article: 'der', syllables: ['Hund'] }],
      grammarContent: { exercises: [] }
    }
  });
  const correctCount = (graded: any) =>
    graded.verifiedResponses.filter((r: any) => r.isCorrect).length;

  await check('#8 accepted forms of one answer count once per question', async () => {
    const graded = await __gradeServerHomeworkResponsesForTesting(
      vocabHw(['choice_2', 'full_word', 'missing_two_letters', 'syllables', 'article_quiz', 'mc_de_ar']),
      [
        // missing-two: letters / full word / word-only are all accepted forms
        { questionId: 'q1', itemId: 'it1', questionType: 'missing_two_letters', missingIndices: [0], selectedAnswer: 'H' },
        { questionId: 'q2', itemId: 'it1', questionType: 'missing_two_letters', missingIndices: [0], selectedAnswer: 'der Hund' },
        { questionId: 'q3', itemId: 'it1', questionType: 'missing_two_letters', missingIndices: [0], selectedAnswer: 'Hund' },
        // syllables: german / word-only
        { questionId: 'q4', itemId: 'it1', questionType: 'syllables', selectedAnswer: 'der Hund' },
        { questionId: 'q5', itemId: 'it1', questionType: 'syllables', selectedAnswer: 'Hund' },
        { questionId: 'q6', itemId: 'it1', questionType: 'article_quiz', selectedAnswer: 'der' },
        { questionId: 'q7', itemId: 'it1', questionType: 'full_word', selectedAnswer: 'der Hund' },
        { questionId: 'q8', itemId: 'it1', questionType: 'mc_de_ar', selectedAnswer: 'كلب' }
      ],
      { requireKnownQuestion: true }
    );
    assert.equal(graded.valid, true);
    assert.equal(correctCount(graded), 5, 'one per canonical question, not one per accepted form');
  });

  await check('#8 one word in every category cannot exceed the stage count', async () => {
    const graded = await __gradeServerHomeworkResponsesForTesting(
      vocabHw(['choice_2']),
      [
        { questionId: 'q1', itemId: 'it1', questionType: 'article_quiz', selectedAnswer: 'der' },
        { questionId: 'q2', itemId: 'it1', questionType: 'full_word', selectedAnswer: 'der Hund' },
        { questionId: 'q3', itemId: 'it1', questionType: 'mc_de_ar', selectedAnswer: 'كلب' },
        { questionId: 'q4', itemId: 'it1', questionType: 'syllables', selectedAnswer: 'Hund' }
      ],
      { requireKnownQuestion: true }
    );
    // Review16 #12 stage-reject (merged): stages not in questionTypes
    // make the submission invalid outright — stronger than capping to 1.
    assert.equal(graded.valid, false, 'unassigned stages are rejected, not capped');
  });

  await check('#8 exercise acceptedAnswers variants count once', async () => {
    const hw: any = {
      id: 'hw_r17_ex', ownerUid: 'teacher_r17', targetQuestionCount: 10,
      questionTypes: ['grammar_exercise'],
      setSnapshot: {
        id: 'set_r17_ex', items: [],
        grammarContent: {
          exercises: [{ id: 'ex1', question: 'Ich ___ hier.', correctAnswer: 'bin', acceptedAnswers: ['bin', 'bin hier'] }]
        }
      }
    };
    const graded = await __gradeServerHomeworkResponsesForTesting(
      hw,
      [
        { questionId: 'q1', exerciseId: 'ex1', questionType: 'grammar_exercise', selectedAnswer: 'bin' },
        { questionId: 'q2', exerciseId: 'ex1', questionType: 'grammar_exercise', selectedAnswer: 'bin hier' }
      ],
      { requireKnownQuestion: true }
    );
    assert.equal(graded.valid, true);
    assert.equal(correctCount(graded), 1);
  });

  // ---- #9 legacy no-shareToken assignment: assignmentId alone is not enough
  await check('#9 link authorization matrix', () => {
    const legacy = { shortId: 'AbC123x' };
    assert.equal(isHomeworkLinkAuthorized(legacy, '', ''), false, 'id alone rejected');
    assert.equal(isHomeworkLinkAuthorized(legacy, 'OldLink1', ''), false, 'rotated-away shortId rejected');
    assert.equal(isHomeworkLinkAuthorized(legacy, 'AbC123x', ''), true, 'current shortId accepted');
    const tokenHw = { shortId: 'AbC123x', shareToken: 'tok_r17' };
    assert.equal(isHomeworkLinkAuthorized(tokenHw, '', 'tok_r17'), true);
    assert.equal(isHomeworkLinkAuthorized(tokenHw, '', 'wrong'), false);
    assert.equal(isHomeworkLinkAuthorized(tokenHw, 'AbC123x', ''), true);
    assert.equal(isHomeworkLinkAuthorized({}, '', ''), true, 'no credential configured stays open');
    const src = read('src/api/expressApp.ts');
    assert.equal((src.match(/!isHomeworkLinkAuthorized\(/g) || []).length, 4, 'all four public routes enforce it');
  });

  await check('#9 info/submit routes reject assignmentId-only access after rotation', async () => {
    db.clear();
    await db.collection('homework_assignments').doc('hw_r17_legacy').set({
      id: 'hw_r17_legacy', ownerUid: 'teacher_r17', title: 'Legacy',
      createdAt: new Date().toISOString(), isActive: true, audienceMode: 'open',
      shortId: 'NewLink9',
      setSnapshot: { id: 'set_r17', items: [{ id: 'it1', german: 'der Hund', arabic: 'كلب' }] }
    });
    const server = expressApp.listen(0);
    try {
      const base = `http://127.0.0.1:${(server.address() as any).port}`;
      const byId = await fetch(`${base}/api/homework/info?id=hw_r17_legacy`);
      assert.equal(byId.status, 403, 'info by assignmentId alone must be refused');
      const submit = (extra: any) => fetch(`${base}/api/homework/submit`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: `sub_r17_${extra.shortId || 'none'}`, assignmentId: 'hw_r17_legacy',
          studentName: 'Kid', ...extra,
          responses: [{ questionId: 'q1', itemId: 'it1', questionType: 'full_word', selectedAnswer: 'der Hund' }]
        })
      });
      assert.equal((await submit({})).status, 403, 'submit by assignmentId alone must be refused');
      assert.equal((await submit({ shortId: 'OldLink1' })).status, 403, 'rotated-away shortId must be refused');
      assert.equal((await submit({ shortId: 'NewLink9' })).status, 200, 'current shortId submits');
    } finally {
      server.close();
    }
  });

  // ---- #10 corrupt vault key file is never overwritten
  await check('#10 corrupt master-key file returns null and stays untouched', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'r17-vault-'));
    const keyPath = path.join(dir, 'grain-vault-master.key');
    writeFileSync(keyPath, 'corrupt-not-hex');
    assert.equal(loadOrCreateMasterKeyFile(keyPath), null);
    assert.equal(readFileSync(keyPath, 'utf8'), 'corrupt-not-hex', 'corrupt file must not be overwritten');
    const freshPath = path.join(dir, 'zoom-vault-master.key');
    const created = loadOrCreateMasterKeyFile(freshPath);
    assert.ok(created && created.length === 32);
    assert.ok(existsSync(freshPath));
    const reloaded = loadOrCreateMasterKeyFile(freshPath);
    assert.ok(reloaded && reloaded.equals(created), 'valid key reloads identically');
    assert.match(read('src/server/zoomServerProxy.ts'), /loadOrCreateMasterKeyFile\(getZoomMasterKeyFilePath\(\)\)/);
  });

  // ---- #22 deleted pagination cursor terminates
  await check('#22 deleted cursor returns empty page, not page one', async () => {
    db.clear();
    const sets = db.getSetsMap();
    for (let i = 0; i < 3; i += 1) {
      sets.set(`set_r17_${i}`, {
        id: `set_r17_${i}`, title: `Set ${i}`, published: true,
        updatedAtIso: `2026-12-0${i + 1}T00:00:00.000Z`
      });
    }
    const page = await listAuthoritativePublishedSets({ limit: 2, cursor: 'set_deleted_r17' });
    assert.deepEqual(page, { sets: [], nextCursor: null, hasMore: false });
    const assignments = db.getAssignmentsMap();
    assignments.set('hw_r17_a', {
      id: 'hw_r17_a', ownerUid: 'teacher_r17', title: 'A',
      createdAt: '2026-12-01T00:00:00.000Z', isActive: true
    });
    const hwPage = await listAuthoritativeAssignmentsPage('teacher_r17', { limit: 2, cursor: 'hw_deleted_r17' });
    assert.deepEqual(hwPage, { assignments: [], nextCursor: null, hasMore: false });
    assert.match(read('src/api/expressApp.ts'), /cursorIndex < 0/, 'relay cursor terminates too');
  });

  // ---- #23 conflict doc collision + newest-first list
  await check('#23 conflict records do not collide and newest is listed first', async () => {
    db.clear();
    __resetDuplicateConflictThrottleForTesting();
    const base = {
      ownerUid: 'teacher_r17', attemptNumber: 1,
      conflictingSubmissionId: 'sub_x', studentName: 'Kid'
    };
    await recordDuplicateAttemptConflict({ ...base, assignmentId: 'hw/a', studentId: 'st_1' });
    await recordDuplicateAttemptConflict({ ...base, assignmentId: 'hw_a', studentId: 'st_1' });
    await recordDuplicateAttemptConflict({ ...base, ownerUid: 'other_teacher', assignmentId: 'hw/a', studentId: 'st_1' });
    assert.equal(db.getSubmissionConflictsMap().size, 3, 'distinct tuples keep distinct docs');
    // 150 older records must not hide the newest.
    const map = db.getSubmissionConflictsMap();
    for (let i = 0; i < 150; i += 1) {
      map.set(`old_${i}`, {
        ownerUid: 'teacher_r17', assignmentId: 'hw_old', studentId: `st_${i}`,
        rejectedAt: `2026-01-01T00:${String(i % 60).padStart(2, '0')}:00.000Z`
      });
    }
    map.set('newest', {
      ownerUid: 'teacher_r17', assignmentId: 'hw_new', studentId: 'st_new',
      rejectedAt: '2027-01-01T00:00:00.000Z'
    });
    const list = await listHomeworkSubmissionConflicts('teacher_r17', 50);
    assert.equal(list[0].id, 'newest');
  });

  // ---- #24 email workspace collision
  await check('#24 different emails never share a legacy workspace id', () => {
    const emails = [
      'a.b@example.com', 'a_b@example.com', 'a-b@example.com', 'a+b@example.com',
      'ab@example.com', 'a.b@example.com.evil.com',
      `${'x'.repeat(100)}a@example.com`, `${'x'.repeat(100)}b@example.com`
    ];
    const ids = emails.map((e) => emailToLegacyWorkspaceId(e));
    assert.equal(new Set(ids).size, ids.length, `collision in ${ids.join(', ')}`);
    for (const e of emails) {
      assert.equal(emailToWorkspaceId(e), emailToLegacyWorkspaceId(e), 'client/server derivations identical');
    }
    assert.equal(emailToLegacyWorkspaceId('  A.B@Example.COM '), emailToLegacyWorkspaceId('a.b@example.com'));
  });

  // ---- #25/#26/#27 Zoom proxy behaviour
  await check('#25/#26/#27 zoom patch presence, create no-retry, token race', async () => {
    __resetZoomServerVaultForTesting();
    const patchBodies: any[] = [];
    const meetingAuth: string[] = [];
    let createCalls = 0;
    let delayOldToken = false;
    __setZoomServerUpstreamFetchForTesting(async (url: string, init: any) => {
      const json = (status: number, obj: any) => new Response(JSON.stringify(obj), { status });
      if (url.startsWith('https://zoom.us/oauth/token')) {
        const account = decodeURIComponent(String(init.body).split('account_id=')[1] || '');
        if (account.startsWith('acc_old') && delayOldToken) {
          await new Promise((r) => setTimeout(r, 300));
        }
        return json(200, { access_token: `tok_${account}`, expires_in: 3600 });
      }
      if (url === 'https://api.zoom.us/v2/users/me') {
        return json(200, { id: 'host1', email: 't@example.com', type: 2 });
      }
      if (url === 'https://api.zoom.us/v2/users/me/meetings' && init.method === 'POST') {
        createCalls += 1;
        meetingAuth.push(String(init.headers.Authorization || ''));
        const body = JSON.parse(String(init.body || '{}'));
        if (body.topic === 'gateway-fail') return json(502, { message: 'Bad gateway' });
        return json(201, { id: 77000000009, topic: body.topic, join_url: 'https://zoom.us/j/77000000009' });
      }
      if (url.startsWith('https://api.zoom.us/v2/meetings/') && init.method === 'PATCH') {
        patchBodies.push(JSON.parse(String(init.body || '{}')));
        return new Response(null, { status: 204 });
      }
      return json(404, { message: 'not found' });
    });
    const server = expressApp.listen(0);
    try {
      const base = `http://127.0.0.1:${(server.address() as any).port}`;
      const sess = await (await fetch(`${base}/api/zoom/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Zoom-Local-Client': 'glueck-web' },
        body: JSON.stringify({ deviceId: 'local_teacher' })
      })).json() as any;
      const headers = {
        'Content-Type': 'application/json',
        'X-Zoom-Local-Client': 'glueck-web',
        'X-Zoom-Session-Token': sess.sessionToken
      };
      const connect = (accountId: string) => fetch(`${base}/api/zoom/connect`, {
        method: 'POST', headers,
        body: JSON.stringify({
          accountId, clientId: `cli_${accountId}`, clientSecret: `sec_${accountId}_long`,
          defaultTimezone: 'Africa/Cairo'
        })
      });
      assert.equal((await connect('acc_old_r17')).status, 200);

      // #25 topic-only PATCH sends nothing else upstream.
      const patchRes = await fetch(`${base}/api/zoom/meetings/77000000009`, {
        method: 'PATCH', headers, body: JSON.stringify({ topic: 'New title' })
      });
      assert.equal(patchRes.status, 200);
      assert.deepEqual(patchBodies[patchBodies.length - 1], { topic: 'New title' });

      // #26 gateway 502 on create is NOT retried.
      const before = createCalls;
      const failRes = await fetch(`${base}/api/zoom/meetings/create`, {
        method: 'POST', headers,
        body: JSON.stringify({ topic: 'gateway-fail', startTime: '2026-12-20T10:00:00', duration: 60, weeklyDay: 2 })
      });
      assert.equal(failRes.status, 502);
      assert.equal(createCalls, before + 1, 'create POST must not retry after 502');

      // #27 slow old-account test-connection finishing after new connect.
      delayOldToken = true;
      const testPromise = fetch(`${base}/api/zoom/test-connection`, {
        method: 'POST', headers, body: '{}'
      });
      await new Promise((r) => setTimeout(r, 50));
      assert.equal((await connect('acc_new_r17')).status, 200);
      await testPromise;
      delayOldToken = false;
      const createRes = await fetch(`${base}/api/zoom/meetings/create`, {
        method: 'POST', headers,
        body: JSON.stringify({ topic: 'After race', startTime: '2026-12-20T10:00:00', duration: 60, weeklyDay: 2 })
      });
      assert.equal(createRes.status, 200);
      const lastAuth = meetingAuth[meetingAuth.length - 1];
      assert.ok(lastAuth.includes('tok_acc_new_r17'), `meeting must use new account token, got ${lastAuth}`);
      assert.ok(!lastAuth.includes('acc_old'), 'old account token must not be reused');
      const status = await (await fetch(`${base}/api/zoom/status`, { headers })).json() as any;
      assert.ok(String(status.maskedAccountId || '').includes('acc'), 'status readable');
    } finally {
      server.close();
      __setZoomServerUpstreamFetchForTesting(null);
      __resetZoomServerVaultForTesting();
    }
    // Native/Electron twins carry the same three rules (source guard;
    // Java is not compiled in this environment).
    const java = read('android/app/src/main/java/com/glueck/app/ZoomSecureBridgePlugin.java');
    assert.match(java, /allowAmbiguousRetry/);
    assert.match(java, /cachedAccessTokenCredsKey/);
    assert.match(java, /hasWaitingRoom/);
    const electron = read('electron/main.cjs');
    assert.match(electron, /resp\.status >= 500 && allowAmbiguousRetry/);
    assert.match(electron, /credsKey/);
    assert.match(electron, /presence-based PATCH/);
  });

  console.log(`\nreview17Server: ${passed} checks passed`);
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  }
);
