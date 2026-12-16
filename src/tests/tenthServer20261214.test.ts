/**
 * Tenth review 2026-12-14, stream B (server/security): P1 #6-#11 + P2/P3
 * server residuals. Run: ./node_modules/.bin/tsx src/tests/tenthServer20261214.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import expressApp, {
  __gradeServerHomeworkResponsesForTesting,
  __setCheckAnswerAttemptCapForTesting
} from '../api/expressApp';
import {
  deleteAuthoritativeAssignmentCanonical,
  getInMemoryAdminFirestore,
  resetAdminFirestoreForTesting,
  saveAuthoritativeSubmission,
  setAdminFirestoreOverrideForTesting,
  studentDataTombstoneId
} from '../server/firebaseAdmin';

(globalThis as any).__TEST_ENV__ = true;
process.env.NODE_ENV = 'test';
const read = (p: string) => readFileSync(p, 'utf8');

async function run(): Promise<void> {
  // ---- #6: rotating fabricated questionIds cannot repeat one answer
  const hw: any = {
    id: 'hw_t6',
    ownerUid: 'teacher_t',
    isActive: true,
    status: 'active',
    audienceMode: 'open',
    questionCount: 10,
    targetQuestionCount: 10,
    // Review16 #12: a claimed stage not listed here now rejects the
    // whole submission, so the distinct-fields case below (mc_de_ar)
    // must be an assigned stage — as it is in a real assignment.
    questionTypes: ['mc_ar_de', 'mc_de_ar'],
    setSnapshot: {
      id: 'set_t6',
      items: [
        { id: 'w1', german: 'die Schule', arabic: 'مدرسة' },
        { id: 'w2', german: 'das Buch', arabic: 'كتاب' }
      ]
    }
  };
  let graded = await __gradeServerHomeworkResponsesForTesting(
    hw,
    Array.from({ length: 10 }, (_, i) => ({
      questionId: `fabricated_${i}`,
      itemId: 'w1',
      questionType: 'mc_ar_de',
      studentAnswer: 'die Schule',
      isCorrect: true
    })),
    { requireKnownQuestion: true }
  );
  assert.equal(graded.valid, true, graded.error);
  assert.equal(graded.verifiedResponses.length, 1, '#6 rotating questionId deduped canonically');

  // Type synonyms deriving the same answer are one question too.
  graded = await __gradeServerHomeworkResponsesForTesting(
    hw,
    ['mc_ar_de', 'choice_2', 'full_word', 'vocab_german'].map((questionType, i) => ({
      questionId: `q${i}`,
      itemId: 'w1',
      questionType,
      studentAnswer: 'die Schule',
      isCorrect: true
    })),
    { requireKnownQuestion: true }
  );
  assert.equal(graded.verifiedResponses.length, 1, '#6 type synonyms deduped');

  // Distinct items / answer fields still count.
  graded = await __gradeServerHomeworkResponsesForTesting(
    hw,
    [
      { questionId: 'a', itemId: 'w1', questionType: 'mc_ar_de', studentAnswer: 'die Schule' },
      { questionId: 'b', itemId: 'w2', questionType: 'mc_ar_de', studentAnswer: 'das Buch' },
      { questionId: 'c', itemId: 'w1', questionType: 'mc_de_ar', studentAnswer: 'مدرسة' }
    ],
    { requireKnownQuestion: true }
  );
  assert.equal(graded.verifiedResponses.length, 3, '#6 distinct questions kept');
  assert.equal(graded.verifiedResponses.filter((r: any) => r.isCorrect).length, 3);

  const db = getInMemoryAdminFirestore();
  db.clear();
  setAdminFirestoreOverrideForTesting(db as any);
  const server = expressApp.listen(0);
  const baseUrl = `http://127.0.0.1:${(server.address() as any).port}`;
  try {
    // ---- #7: rotating subject/sentence cannot mint check-answer buckets
    __setCheckAnswerAttemptCapForTesting(300, 60 * 60 * 1000, 3);
    await db.collection('homework_assignments').doc('hw_t7').set({
      id: 'hw_t7',
      ownerUid: 'teacher_t',
      title: 'oracle',
      isActive: true,
      status: 'active',
      audienceMode: 'open',
      createdAt: new Date().toISOString(),
      setSnapshot: { id: 'set_t7', items: [{ id: 'w1', german: 'die Schule', arabic: 'مدرسة' }] }
    });
    const probe = (extra: any) =>
      fetch(`${baseUrl}/api/homework/check-answer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assignmentId: 'hw_t7',
          itemId: 'w1',
          questionType: 'mc_ar_de',
          selectedAnswer: 'das Buch',
          ...extra
        })
      });
    for (const extra of [
      { subject: 'ich', sentence: 'eins' },
      { subject: 'du', sentence: 'zwei' },
      { subject: 'er', sentence: 'drei' }
    ]) {
      const res = await probe(extra);
      assert.equal(res.status, 200, `#7 probe allowed ${JSON.stringify(extra)}`);
      await res.text();
    }
    const fourth = await probe({ subject: 'wir', sentence: 'vier' });
    assert.equal(fourth.status, 429, '#7 rotating subject/sentence shares one bucket');
    await fourth.text();

    // ---- #10: foreign short-link squat does not block owner deletion
    await db.collection('homework_assignments').doc('hw_t10').set({
      id: 'hw_t10',
      ownerUid: 'teacher_a',
      title: 'mine',
      shortId: 'Mine123',
      isActive: true,
      createdAt: new Date().toISOString()
    });
    await db.collection('homework_short_links').doc('Mine123').set({
      shortId: 'Mine123', assignmentId: 'hw_t10', ownerUid: 'teacher_a',
      isActive: true, createdAt: new Date().toISOString(), payloadJson: '{}'
    });
    await db.collection('homework_short_links').doc('Squat99').set({
      shortId: 'Squat99', assignmentId: 'hw_t10', ownerUid: 'teacher_b',
      isActive: true, createdAt: new Date().toISOString(), payloadJson: '{}'
    });
    const deleted = await deleteAuthoritativeAssignmentCanonical('hw_t10', 'teacher_a');
    assert.equal(deleted.deleted, true, '#10 deletion proceeds despite squat');
    assert.equal(db.getShortLinksMap().get('Squat99').ownerUid, 'teacher_b', '#10 squat untouched');
    assert.equal(db.getShortLinksMap().get('Mine123').isActive, false, '#10 own link revoked');

    // ---- #9 + export redaction: get_student / export_backup never leak
    process.env.MCP_TOKEN_MUSE = 'test-token-tenth';
    process.env.MCP_TEACHER_UID = 'teacher_t';
    db.getPortalSnapshotsMap().set('stu_t9', {
      studentId: 'stu_t9',
      ownerUid: 'teacher_t',
      groupId: 'grp_t',
      student: { name: 'Kid', groupName: 'G' },
      openHomework: [],
      attendance: { present: 1, absent: 0, late: 0, last: [] },
      nextLesson: null,
      payment: { status: 'pending', amountDue: 0 },
      feedback: {
        text: 'watch https://www.youtube.com/watch?v=secretvid and https://t.me/+invitehash and Herr-Abdul-rahman/AbC1234'
      },
      feedbackHistory: [{ text: 'old note https://youtu.be/secretvid2' }],
      lastUpdatedAt: new Date().toISOString(),
      recordings: [{ date: '2026-12-01', title: 'L1', url: 'https://youtu.be/secretvid' }],
      portalToken: 'AbC123xYz789',
      youtubeUrl: 'https://youtube.com/watch?v=secretvid'
    });
    const callMcp = async (name: string, args: any) => {
      const res = await fetch(`${baseUrl}/api/mcp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          Authorization: 'Bearer test-token-tenth'
        },
        body: JSON.stringify({
          jsonrpc: '2.0', id: 1, method: 'tools/call',
          params: { name, arguments: args }
        })
      });
      return res.text();
    };
    const studentText = await callMcp('get_student', { studentId: 'stu_t9' });
    for (const leaked of ['AbC123xYz789', 'secretvid', 't.me', 'AbC1234', 'recordings']) {
      assert.ok(!studentText.includes(leaked), `#9 get_student must not contain ${leaked}`);
    }
    const summaryText = await callMcp('export_backup', {});
    for (const leaked of ['AbC123xYz789', 'secretvid', 'feedbackHistory', 'old note']) {
      assert.ok(!summaryText.includes(leaked), `export summary must not contain ${leaked}`);
    }
    const fullText = await callMcp('export_backup', { full: true });
    for (const leaked of ['secretvid', 't.me/+invitehash', 'Herr-Abdul-rahman/AbC1234']) {
      assert.ok(!fullText.includes(leaked), `export full must redact ${leaked}`);
    }

    // ---- MCP write queue: pending cap + decided repeat re-queues
    const writeArgs = { studentId: 'stu_t9', amount: 100 };
    const first = await callMcp('record_payment', writeArgs);
    assert.ok(first.includes('pending'), 'first payment queued');
    const dup = await callMcp('record_payment', writeArgs);
    assert.ok(dup.includes('duplicate'), 'pending repeat deduped');
    // Decide it, then the identical legit repeat must queue fresh.
    for (const doc of db.getTeacherCommandsMap().values()) doc.status = 'applied';
    const again = await callMcp('record_payment', writeArgs);
    assert.ok(!again.includes('duplicate'), 'decided repeat re-queues');
    // Fill to the pending cap; the next distinct command is refused.
    for (let i = db.getTeacherCommandsMap().size; i < 60; i += 1) {
      db.getTeacherCommandsMap().set(`cmd_fill_${i}`, {
        id: `cmd_fill_${i}`, type: 'record_payment', payload: {},
        status: 'pending', ownerUid: 'teacher_t',
        createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 86400000).toISOString(),
        createdBy: 'muse'
      });
    }
    const capped = await callMcp('record_payment', { studentId: 'stu_t9', amount: 999 });
    assert.ok(capped.includes('waiting for the teacher'), 'pending cap refuses new command');

    // ---- Legacy name-only submissions obey attempt checks
    const cappedHw: any = {
      id: 'hw_tcap', ownerUid: 'teacher_t', isActive: true, status: 'active',
      maxAttempts: 1, audienceMode: 'open'
    };
    const nameSub = (id: string): any => ({
      id, assignmentId: 'hw_tcap', ownerUid: 'teacher_t', studentName: 'Legacy Kid',
      attemptNumber: 1, status: 'completed',
      startedAt: '2026-12-09T00:00:00.000Z', completedAt: '2026-12-09T01:00:00.000Z',
      totalQuestions: 1, responses: [{ questionId: 'q1', isCorrect: true }]
    });
    await saveAuthoritativeSubmission(nameSub('sub_legacy_1'), cappedHw);
    await assert.rejects(
      () => saveAuthoritativeSubmission(nameSub('sub_legacy_2'), cappedHw),
      (e: any) => e?.status === 409 || e?.status === 403,
      'legacy name-only duplicate attempt rejected'
    );

    // ---- Erasure tombstone: future startedAt cannot resurrect
    const tombHw: any = {
      id: 'hw_ttomb', ownerUid: 'teacher_t', isActive: true, status: 'active', audienceMode: 'open'
    };
    await db
      .collection('homework_student_data_tombstones')
      .doc(studentDataTombstoneId('teacher_t', 'hw_ttomb', 'studentId', 'stu_gone'))
      .set({ ownerUid: 'teacher_t', assignmentId: 'hw_ttomb', kind: 'studentId', deletedAtMs: Date.now() });
    await assert.rejects(
      () =>
        saveAuthoritativeSubmission(
          {
            id: 'sub_future', assignmentId: 'hw_ttomb', ownerUid: 'teacher_t',
            studentId: 'stu_gone', studentName: 'Gone', attemptNumber: 1, status: 'completed',
            startedAt: new Date(Date.now() + 7 * 86400000).toISOString(),
            completedAt: new Date(Date.now() + 7 * 86400000).toISOString(),
            totalQuestions: 1, responses: [{ questionId: 'q1', isCorrect: true }]
          },
          tombHw
        ),
      (e: any) => e?.status === 410,
      'future startedAt does not bypass erasure tombstone'
    );

    // ---- Body parsing before auth: tokenless teacher request 401s
    const noAuth = await fetch(`${baseUrl}/api/teacher/assignments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ big: 'x'.repeat(100000) })
    });
    assert.equal(noAuth.status, 401, 'tokenless large-body teacher request rejected pre-parse');
    await noAuth.text();
  } finally {
    server.close();
    resetAdminFirestoreForTesting();
  }

  // ---- Source pins: #8 verified email, #11 rules, #10 rules, PeerJS, proxies
  const expressSrc = read('src/api/expressApp.ts');
  assert.ok(
    expressSrc.includes('verification.payload.email_verified === true'),
    '#8 legacy workspace requires verified email'
  );
  const rules = read('firestore.rules');
  assert.ok(rules.includes('request.auth.token.email_verified == true'), '#11 orphan claim verified email');
  assert.ok(
    rules.includes("homework_assignments/$(incoming().assignmentId)).data.ownerUid == request.auth.uid"),
    '#10 short-link create pinned to own assignment'
  );
  const localSrc = read('src/services/sync/localServer.ts');
  assert.ok(localSrc.includes('if (!matched.pairingToken || !token'), 'PeerJS tokenless peer rejected');
  assert.ok(localSrc.includes('lastPairAttemptAtMs'), 'pair flood bound');
  const pingBlock = localSrc.slice(localSrc.indexOf("route === '/api/sync/ping'"), localSrc.indexOf("route === '/api/sync/pair'"));
  assert.ok(pingBlock.includes('...(paired'), 'ping identity only for paired caller');
  const zoomSrc = read('src/server/zoomServerProxy.ts');
  for (const scope of ['status', 'test', 'settings', 'disconnect', 'meetings-list', 'meetings-get', 'meetings-delete']) {
    assert.ok(zoomSrc.includes(`zoomRateLimited(res, authResult.uid, '${scope}')`), `zoom ${scope} rate limited`);
  }
  assert.ok(zoomSrc.includes('clientSecret.length > 500'), 'zoom vault input bounded');
  const grainSrc = read('src/server/grainServerProxy.ts');
  assert.ok(grainSrc.includes("checkGrainProxyRateLimit(`status:${authResult.uid}`)"), 'grain status rate limited');
  assert.ok(grainSrc.includes("checkGrainProxyRateLimit(`disconnect:${authResult.uid}`)"), 'grain disconnect rate limited');
  assert.ok(grainSrc.includes('rawToken.length > 500'), 'grain vault input bounded');

  console.log('tenthServer20261214: all checks passed');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
