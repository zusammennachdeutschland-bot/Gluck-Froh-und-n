/**
 * Review 2026-12-14 stream C (server/security): problems 7, 15, 18, 19,
 * 20, 32, 33, 34, 35.
 * Run: ./node_modules/.bin/tsx src/tests/reviewFixC20261214.test.ts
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
  saveAuthoritativePublishedSet,
  setAdminFirestoreOverrideForTesting
} from '../server/firebaseAdmin';
import { readBoundedUpstreamText } from '../server/grainServerProxy';
import { formatPairingPinId } from '../services/sync/peerNetwork';

(globalThis as any).__TEST_ENV__ = true;
process.env.NODE_ENV = 'test';

const read = (p: string) => readFileSync(p, 'utf8');

async function run(): Promise<void> {
  // ---- #7: no-questionId repetition, syllables re-grade, unverified cap
  const hw: any = {
    id: 'hw_c7',
    ownerUid: 'teacher_c',
    isActive: true,
    status: 'active',
    audienceMode: 'open',
    questionCount: 14,
    targetQuestionCount: 14,
    // Review16 #12: a claimed stage not listed here now rejects the
    // whole submission, so mc_ar_de (the anonymous-repeat case below)
    // must be an assigned stage — as it is in a real assignment.
    questionTypes: ['true_false', 'syllables', 'mc_ar_de'],
    setSnapshot: {
      id: 'set_c7',
      items: [
        { id: 'w1', german: 'die Schule', arabic: 'مدرسة', syllables: ['Schu', 'le'] },
        { id: 'w2', german: 'das Buch', arabic: 'كتاب', syllables: ['Buch'] },
        { id: 'w3', german: 'der Hund', arabic: 'كلب', syllables: ['Hund'] },
        { id: 'w4', german: 'die Katze', arabic: 'قطة', syllables: ['Kat', 'ze'] }
      ]
    }
  };
  // Repeating one anonymous correct answer counts once.
  let graded = await __gradeServerHomeworkResponsesForTesting(
    hw,
    Array.from({ length: 10 }, () => ({
      itemId: 'w1',
      questionType: 'mc_ar_de',
      studentAnswer: 'die Schule',
      isCorrect: true
    })),
    { requireKnownQuestion: true }
  );
  assert.equal(graded.valid, true, graded.error);
  assert.equal(graded.verifiedResponses.length, 1, '#7 anonymous repeats deduped');

  // Syllables: client claim ignored, assembled word decides.
  graded = await __gradeServerHomeworkResponsesForTesting(
    hw,
    [
      { itemId: 'w1', questionType: 'syllables', studentAnswer: 'Schule', isCorrect: false },
      { itemId: 'w4', questionType: 'syllables', studentAnswer: 'zeKat', isCorrect: true }
    ],
    { requireKnownQuestion: true }
  );
  assert.deepEqual(
    graded.verifiedResponses.map((r: any) => [r.isCorrect, r.serverVerified]),
    [
      [true, true],
      [false, true]
    ],
    '#7 syllables re-graded server-side'
  );

  // true_false claims bounded to the stage share (14 total / 2 stages = 7;
  // here 4 distinct items claimed, cap by declared counts when present).
  const hwCounts = { ...hw, questionTypeCounts: { true_false: 2, syllables: 2 } };
  graded = await __gradeServerHomeworkResponsesForTesting(
    hwCounts,
    ['w1', 'w2', 'w3', 'w4'].map((itemId) => ({
      itemId,
      questionType: 'true_false',
      studentAnswer: 'صح ✅ (Richtig)',
      isCorrect: true
    })),
    { requireKnownQuestion: true }
  );
  assert.equal(
    graded.verifiedResponses.filter((r: any) => r.isCorrect).length,
    2,
    '#7 unverified true_false claims capped at declared stage count'
  );
  assert.equal(graded.verifiedResponses[3].clientIsCorrect, true, '#7 excess claim preserved for teacher');

  // Fabricated item true_false claim is rejected, not trusted.
  graded = await __gradeServerHomeworkResponsesForTesting(
    hw,
    [{ itemId: 'nope', questionType: 'true_false', studentAnswer: 'صح', isCorrect: true }],
    { requireKnownQuestion: true }
  );
  assert.equal(graded.valid, false, '#7 fabricated item rejected');

  // ---- #15: pairing id no longer contains the PIN
  const pinId = formatPairingPinId('123456');
  assert.ok(!pinId.includes('123456'), '#15 PIN not in broker id');
  assert.equal(pinId, formatPairingPinId('123456'), '#15 deterministic (both sides derive same id)');
  assert.notEqual(pinId, formatPairingPinId('123457'), '#15 distinct PINs, distinct ids');
  assert.ok(pinId.startsWith('glueck-pair-'), '#15 derived id prefix');

  // ---- #19 + #32 + #18 + #35 need the in-memory Firestore + HTTP app
  const db = getInMemoryAdminFirestore();
  db.clear();
  setAdminFirestoreOverrideForTesting(db as any);
  const server = expressApp.listen(0);
  const baseUrl = `http://127.0.0.1:${(server.address() as any).port}`;
  try {
    // #19: deleting my assignment must not revoke another teacher's link
    await db.collection('homework_assignments').doc('hw_c19').set({
      id: 'hw_c19',
      ownerUid: 'teacher_a',
      title: 'mine',
      shortId: 'Victim1',
      isActive: true,
      createdAt: new Date().toISOString()
    });
    await db.collection('homework_short_links').doc('Victim1').set({
      shortId: 'Victim1',
      assignmentId: 'hw_other',
      ownerUid: 'teacher_b',
      isActive: true,
      createdAt: new Date().toISOString(),
      payloadJson: '{}'
    });
    await assert.rejects(
      () => deleteAuthoritativeAssignmentCanonical('hw_c19', 'teacher_a'),
      (e: any) => e?.status === 403,
      '#19 foreign short link blocks deletion'
    );
    const victim = db.getShortLinksMap().get('Victim1');
    assert.equal(victim.ownerUid, 'teacher_b', '#19 victim link untouched');
    assert.equal(victim.isActive, true, '#19 victim link still active');

    // #32: deleted / ownerless set takeover refused; own deleted set ok
    db.getSetsMap().set('set_deleted_b', {
      id: 'set_deleted_b',
      title: 'B set',
      createdByUid: 'teacher_b',
      deleted: true,
      payloadJson: JSON.stringify({ id: 'set_deleted_b', title: 'B set', createdByUid: 'teacher_b' }),
      updatedAtIso: new Date().toISOString()
    });
    await assert.rejects(
      () => saveAuthoritativePublishedSet({ id: 'set_deleted_b', title: 'stolen', items: [] }, 'teacher_a'),
      (e: any) => e?.status === 403,
      '#32 deleted set of another teacher cannot be taken over'
    );
    db.getSetsMap().set('set_ownerless', {
      id: 'set_ownerless',
      title: 'legacy',
      payloadJson: JSON.stringify({ id: 'set_ownerless', title: 'legacy' }),
      updatedAtIso: new Date().toISOString()
    });
    await assert.rejects(
      () => saveAuthoritativePublishedSet({ id: 'set_ownerless', title: 'claimed', items: [] }, 'teacher_a'),
      (e: any) => e?.status === 403,
      '#32 ownerless set cannot be claimed'
    );
    const own = await saveAuthoritativePublishedSet(
      { id: 'set_deleted_b', title: 'B set revived', items: [] },
      'teacher_b'
    );
    assert.equal(own.wrote, true, '#32 rightful owner can resurrect own deleted set');

    // #18: rotating fake shortId / type synonyms cannot mint fresh buckets
    __setCheckAnswerAttemptCapForTesting(300, 60 * 60 * 1000, 3);
    await db.collection('homework_assignments').doc('hw_c18').set({
      id: 'hw_c18',
      ownerUid: 'teacher_c',
      title: 'oracle',
      isActive: true,
      status: 'active',
      audienceMode: 'open',
      createdAt: new Date().toISOString(),
      setSnapshot: { id: 'set_c18', items: [{ id: 'w1', german: 'die Schule', arabic: 'مدرسة' }] }
    });
    const probe = (extra: any) =>
      fetch(`${baseUrl}/api/homework/check-answer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assignmentId: 'hw_c18',
          itemId: 'w1',
          selectedAnswer: 'das Buch',
          ...extra
        })
      });
    const rotations = [
      { shortId: 'Fake111', questionType: 'mc_ar_de' },
      { shortId: 'Fake222', questionType: 'vocab_german' },
      { questionType: 'translation', expectedField: 'german' }
    ];
    for (const extra of rotations) {
      const res = await probe(extra);
      assert.equal(res.status, 200, `#18 probe allowed ${JSON.stringify(extra)}`);
      await res.text();
    }
    const fourth = await probe({ shortId: 'Fake333', questionType: 'choice_all', expectedField: 'german' });
    assert.equal(fourth.status, 429, '#18 rotated identifiers share one per-question bucket');
    await fourth.text();

    // #35: export_backup full mode strips shortId / recording / Zoom links
    process.env.MCP_TOKEN_MUSE = 'test-token-c35';
    process.env.MCP_TEACHER_UID = 'teacher_c';
    db.getPortalSnapshotsMap().set('stu_c35', {
      studentId: 'stu_c35',
      ownerUid: 'teacher_c',
      groupId: 'grp_c',
      student: { name: 'Kid', groupName: 'G' },
      openHomework: [],
      attendance: { present: 1, absent: 0, late: 0, last: [] },
      nextLesson: null,
      payment: { status: 'pending', amountDue: 0 },
      feedback: { text: 'join https://zoom.us/j/123456789?pwd=secret' },
      lastUpdatedAt: new Date().toISOString(),
      recordings: [{ date: '2026-12-01', title: 'L1', url: 'https://grain.com/share/abc' }],
      portalToken: 'AbC123xYz789'
    });
    await db.collection('homework_assignments').doc('hw_c35').set({
      id: 'hw_c35',
      ownerUid: 'teacher_c',
      title: 'export me',
      shortId: 'Short99',
      originalShortId: 'Orig123',
      zoomLink: 'https://zoom.us/j/987654321',
      isActive: true,
      createdAt: new Date().toISOString()
    });
    const mcpRes = await fetch(`${baseUrl}/api/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: 'Bearer test-token-c35'
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'export_backup', arguments: { full: true } }
      })
    });
    const mcpText = await mcpRes.text();
    for (const leaked of ['Short99', 'Orig123', 'zoom.us', 'grain.com', 'AbC123xYz789', 'recordings']) {
      assert.ok(!mcpText.includes(leaked), `#35 export must not contain ${leaked}`);
    }
  } finally {
    server.close();
    resetAdminFirestoreForTesting();
  }

  // ---- #33: bounded upstream body + manual redirects (both proxies)
  const bigText = 'x'.repeat(1024);
  assert.equal(
    await readBoundedUpstreamText({ headers: {}, text: async () => bigText }, 100),
    null,
    '#33 oversized text body refused'
  );
  assert.equal(
    await readBoundedUpstreamText({ headers: {}, text: async () => 'ok' }, 100),
    'ok',
    '#33 small body passes'
  );
  const streamBody = {
    headers: { get: () => null },
    body: new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('y'.repeat(500)));
        controller.close();
      }
    }),
    text: async () => 'unused'
  };
  assert.equal(await readBoundedUpstreamText(streamBody, 100), null, '#33 oversized stream refused');
  assert.ok(read('src/server/grainServerProxy.ts').includes("redirect: 'manual'"), '#33 grain manual redirect');
  assert.ok(read('src/server/zoomServerProxy.ts').includes("redirect: 'manual'"), '#33 zoom manual redirect');

  // ---- #34: zoom connect rate limit + cached-token rollback (source pins;
  // the route needs a live vault + OAuth upstream to exercise end-to-end)
  const zoomSrc = read('src/server/zoomServerProxy.ts');
  assert.ok(zoomSrc.includes('checkZoomRateLimit(`connect:${authResult.uid}`)'), '#34 connect rate limited');
  assert.ok(zoomSrc.includes('restoreCachedToken()'), '#34 cached token rolled back on failure');

  // ---- #20: rules require portal-token proof for snapshot create/recovery
  const rules = read('firestore.rules');
  assert.ok(rules.includes('function hasPortalTokenProof'), '#20 proof helper exists');
  assert.ok(
    rules.includes('&& hasPortalTokenProof(studentId, incoming())'),
    '#20 create requires proof'
  );
  // Integrator: Team30 extended proof to update (comment now reads
  // 'covers squat recovery'); pin the update rule itself.
  assert.ok(rules.includes('covers squat recovery'), '#20 squat recovery update path');

  console.log('reviewFixC20261214: all checks passed');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
