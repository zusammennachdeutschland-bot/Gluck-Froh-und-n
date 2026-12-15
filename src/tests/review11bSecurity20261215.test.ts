/**
 * Review 2026-12-15 server/security batch (P1-1..P1-3, P2-22, P2-23,
 * P3-40, P3-41). Run:
 *   NODE_OPTIONS=--max-old-space-size=1024 ./node_modules/.bin/tsx src/tests/review11bSecurity20261215.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import expressApp, {
  __gradeServerHomeworkResponsesForTesting,
  __setCheckAnswerAttemptCapForTesting,
  canonicalCheckAnswerProbeId
} from '../api/expressApp';
import {
  InMemoryAdminFirestore,
  resetAdminFirestoreForTesting,
  saveAuthoritativeAssignment,
  saveAuthoritativeSubmission,
  setAdminFirestoreOverrideForTesting
} from '../server/firebaseAdmin';
import {
  __redactLiveLinksFromTextForTesting,
  __redactPhonesFromTextForTesting
} from '../api/mcpServer';
import { peerNetwork } from '../services/sync/peerNetwork';
import { authenticateResponder, exchangeDeltas, pairWithPeer } from '../services/sync/syncClient';
import {
  computePeerAuthProof,
  generatePeerAuthNonce,
  verifyPeerAuthProof
} from '../services/sync/peerAuth';

const read = (p: string) => readFileSync(p, 'utf8');
let passed = 0;
async function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  await fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

async function main(): Promise<void> {
  // ---- P1-1: portal token/snapshot writes are teacher-pinned in rules
  await check('P1-1 rules: portal token+snapshot create/update/delete require isTeacher()', () => {
    const rules = read('firestore.rules');
    assert.match(rules, /function isTeacher\(\) \{\s*return isSignedIn\(\) && request\.auth\.uid == 'oGDnAuh9HMYRklNcfTmlGpkyT3r1';/);
    for (const coll of ['parent_portal_tokens', 'parent_portal_snapshots']) {
      const start = rules.indexOf(`match /${coll}/`);
      assert.ok(start >= 0, `${coll} block exists`);
      const block = rules.slice(start, rules.indexOf('\n    }', start));
      for (const op of ['create', 'update', 'delete']) {
        assert.match(
          block,
          new RegExp(`allow ${op}: if isTeacher\\(\\)`),
          `${coll} ${op} must be teacher-pinned (any signed-in account could self-mint/overwrite)`
        );
        assert.doesNotMatch(block, new RegExp(`allow ${op}: if isSignedIn\\(\\)`));
      }
    }
  });

  // ---- P1-2: punctuation variants of one grammar answer dedupe to one
  await check('P1-2 dedupe: bin/bin./bin! count once, a different answer still counts', async () => {
    const hw: any = {
      id: 'hw_p12',
      ownerUid: 'teacher_p12',
      targetQuestionCount: 10,
      setSnapshot: {
        id: 'set_p12',
        items: [],
        grammarContent: {
          exercises: [{ id: 'ex1', type: 'fill_blank', question: 'Ich ___ hier.', correctAnswer: 'bin' }]
        }
      }
    };
    const resp = (qid: string, ans: string) => ({
      questionId: qid,
      exerciseId: 'ex1',
      questionType: 'grammar_exercise',
      selectedAnswer: ans
    });
    const forged = await __gradeServerHomeworkResponsesForTesting(
      hw,
      [resp('q1', 'bin'), resp('q2', 'bin.'), resp('q3', 'bin!'), resp('q4', ' BIN, ')],
      { requireKnownQuestion: true }
    );
    assert.equal(forged.valid, true);
    assert.equal(forged.verifiedResponses.length, 1, 'punctuation variants are ONE correct answer');
    assert.equal(forged.verifiedResponses[0].isCorrect, true);

    const legit = await __gradeServerHomeworkResponsesForTesting(
      hw,
      [resp('q1', 'bin'), resp('q2', 'bist')],
      { requireKnownQuestion: true }
    );
    assert.equal(legit.verifiedResponses.length, 2, 'a genuinely different answer still counts');
  });

  // ---- P2-22: canonical probe identity
  await check('P2-22 canonicalCheckAnswerProbeId collapses gram aliases + casing', () => {
    const known = ['ex_1', 'ex_1_a'];
    assert.equal(canonicalCheckAnswerProbeId('gram_ex_1_a', known), 'ex_1_a', 'longest known id wins');
    assert.equal(canonicalCheckAnswerProbeId('gram_ex_1_b', known), 'ex_1');
    assert.equal(canonicalCheckAnswerProbeId('gram_ex_1_0_1', known), 'ex_1');
    assert.equal(canonicalCheckAnswerProbeId('gram_ex9_a'), canonicalCheckAnswerProbeId('gram_ex9_b'));
    assert.equal(canonicalCheckAnswerProbeId('Sein'), canonicalCheckAnswerProbeId('SEIN'));
    assert.equal(canonicalCheckAnswerProbeId('sein'), 'sein');
  });

  const db = new InMemoryAdminFirestore();
  setAdminFirestoreOverrideForTesting(db as any);
  const server = expressApp.listen(0);
  const baseUrl = `http://127.0.0.1:${(server.address() as any).port}`;
  try {
    await check('P2-22 HTTP: gram_<id>_a/_b/_c share the per-question cap', async () => {
      __setCheckAnswerAttemptCapForTesting(300, 60 * 60 * 1000, 3);
      await (db as any).collection('homework_assignments').doc('hw_p222').set({
        id: 'hw_p222',
        ownerUid: 'teacher_p222',
        title: 'oracle',
        isActive: true,
        status: 'active',
        audienceMode: 'open',
        createdAt: new Date().toISOString(),
        setSnapshot: {
          id: 'set_p222',
          items: [],
          grammarContent: {
            exercises: [{ id: 'ex1', type: 'fill_blank', question: 'Ich ___ hier.', correctAnswer: 'bin' }]
          }
        }
      });
      const probe = (questionId: string) =>
        fetch(`${baseUrl}/api/homework/check-answer`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            assignmentId: 'hw_p222',
            questionId,
            questionType: 'grammar_exercise',
            selectedAnswer: 'bist'
          })
        });
      for (const qid of ['gram_ex1_a', 'gram_ex1_b', 'gram_ex1_c']) {
        const res = await probe(qid);
        assert.equal(res.status, 200, `${qid} probe allowed`);
        await res.text();
      }
      const fourth = await probe('gram_ex1_d');
      assert.equal(fourth.status, 429, 'alias rotation must not mint a fresh bucket');
      await fourth.text();
    });

    // ---- P2-23: in-progress submission cap
    await check('P2-23: new in-progress docs capped per student; updates/completion unaffected', async () => {
      const hw = await saveAuthoritativeAssignment(
        {
          id: 'hw_p223',
          ownerUid: 'teacher_p223',
          shortId: 'P223Ab1',
          title: 'cap',
          createdAt: new Date().toISOString(),
          isActive: true,
          status: 'active',
          audienceMode: 'open',
          setSnapshot: { id: 'set_p223', items: [{ id: 'w1', german: 'die Schule', arabic: 'مدرسة' }] }
        } as any,
        'teacher_p223'
      );
      const sub = (id: string, extra: any = {}): any => ({
        id,
        assignmentId: hw.id,
        ownerUid: 'teacher_p223',
        studentId: 'stu_cap',
        studentName: 'Cap',
        attemptNumber: 1,
        status: 'in_progress',
        startedAt: new Date().toISOString(),
        completedAt: '',
        totalQuestions: 1,
        responses: [],
        ...extra
      });
      for (let i = 0; i < 5; i++) {
        await saveAuthoritativeSubmission(sub(`sub_cap_${i}`), hw);
      }
      await assert.rejects(
        () => saveAuthoritativeSubmission(sub('sub_cap_6th'), hw),
        (e: any) => e?.status === 429 && e?.code === 'IN_PROGRESS_LIMIT_REACHED',
        '6th new in-progress doc for the same student is rejected'
      );
      // Updating an existing checkpoint still works at the cap.
      await saveAuthoritativeSubmission(sub('sub_cap_0', { responses: [{ questionId: 'q1', isCorrect: true }] }), hw);
      // A different student is not blocked by this student's cap.
      await saveAuthoritativeSubmission(sub('sub_cap_other', { studentId: 'stu_other', studentName: 'Other' }), hw);
      // Transitioning a checkpoint to completed still works.
      await saveAuthoritativeSubmission(
        sub('sub_cap_1', { status: 'completed', completedAt: new Date().toISOString() }),
        hw
      );
    });
  } finally {
    server.close();
    resetAdminFirestoreForTesting();
  }

  // ---- P3-40: MCP redaction
  await check('P3-40 phones: spaced/dashed/+20/Arabic-Indic redacted, ids untouched', () => {
    for (const raw of [
      'call 01001234567 now',
      'call 0100 123 4567 now',
      'call 0100-123-4567 now',
      'call +20 100 123 4567 now',
      'call 0020 100-123-4567 now',
      'call ٠١٠٠١٢٣٤٥٦٧ now',
      'wa.me/201001234567'
    ]) {
      const out = __redactPhonesFromTextForTesting(raw);
      assert.ok(out.includes('[phone-redacted]'), `${raw} -> ${out}`);
      assert.ok(!/[0-9]{4}/.test(out.replace('[phone-redacted]', '')), `${raw} digits survive: ${out}`);
    }
    assert.equal(
      __redactPhonesFromTextForTesting('lesson 2026-12-15 at 17:30, id 1234567890123'),
      'lesson 2026-12-15 at 17:30, id 1234567890123',
      'dates/times/long ids are not phones'
    );
  });

  await check('P3-40 links: scheme-less live links redacted', () => {
    for (const raw of [
      'see youtube.com/watch?v=abc123',
      'see youtu.be/abc123',
      'see t.me/+inviteHash',
      'see grain.com/share/recording/abc',
      'see meet.google.com/abc-defg-hij',
      'see dailymotion.com/video/x123',
      'see dai.ly/x123',
      'see zoom.us/j/123456789',
      'see example.com/parent?token=AbC123xYz9',
      'see example.com/Herr-Abdul-rahman/AbC1234',
      'see https://youtube.com/watch?v=abc123'
    ]) {
      const out = __redactLiveLinksFromTextForTesting(raw);
      assert.equal(out, 'see [link-redacted]', `${raw} -> ${out}`);
    }
    assert.equal(
      __redactLiveLinksFromTextForTesting('the portal page and youtube channel name'),
      'the portal page and youtube channel name',
      'plain words are not links'
    );
  });

  // ---- P3-41: wipe clears Firestore cache (source pin; native run is on-device)
  await check('P3-41 wipe: clearAllData clears the Firestore persistent cache', () => {
    const cloud = read('src/shared/firebaseCloudSync.ts');
    assert.match(cloud, /export async function clearFirestoreLocalCacheForWipe/);
    assert.match(cloud, /await terminate\(db\);\s*await clearIndexedDbPersistence\(db\);/);
    const ctx = read('src/context/AppContext.tsx');
    const wipe = ctx.slice(ctx.indexOf('const clearAllData'), ctx.indexOf('const importBackupFile'));
    assert.ok(wipe.includes('clearFirestoreLocalCacheForWipe()'), 'clearAllData must clear the Firestore cache');
  });

  // ---- P1-3: peer responder authentication
  await check('P1-3 peerAuth: proof verifies only for the right token/nonce/devices', async () => {
    const nonce = generatePeerAuthNonce();
    const proof = await computePeerAuthProof({
      pairingToken: 'glk_secret',
      nonce,
      responderDeviceId: 'dev_B',
      initiatorDeviceId: 'dev_A'
    });
    assert.equal(
      await verifyPeerAuthProof({ pairingToken: 'glk_secret', nonce, responderDeviceId: 'dev_B', initiatorDeviceId: 'dev_A', proof }),
      true
    );
    assert.equal(
      await verifyPeerAuthProof({ pairingToken: 'glk_wrong', nonce, responderDeviceId: 'dev_B', initiatorDeviceId: 'dev_A', proof }),
      false,
      'squatter without the token cannot forge'
    );
    assert.equal(
      await verifyPeerAuthProof({ pairingToken: 'glk_secret', nonce: generatePeerAuthNonce(), responderDeviceId: 'dev_B', initiatorDeviceId: 'dev_A', proof }),
      false,
      'captured proof cannot replay against a fresh nonce'
    );
  });

  await check('P1-3 exchange: squatter proof rejected, token/delta never sent', async () => {
    const origFetch = peerNetwork.fetch;
    const origMark = peerNetwork.markConnectionAuthenticated;
    const routes: string[] = [];
    (peerNetwork as any).fetch = async (_t: string, route: string, _data: any) => {
      routes.push(route);
      if (route === '/api/sync/auth-challenge') return { ok: true, deviceId: 'dev_B', proof: 'f'.repeat(64) };
      return { delta: { senderDeviceId: 'dev_B', records: {} } };
    };
    (peerNetwork as any).markConnectionAuthenticated = () => true;
    try {
      const res = await exchangeDeltas(
        { deviceId: 'dev_B', deviceName: 'B', pairingToken: 'glk_secret' } as any,
        { senderDeviceId: 'dev_A', senderDeviceName: 'A', peerWatermarks: {}, records: { lessons: [] } } as any
      );
      assert.equal(res.ok, false);
      assert.equal(res.errorCode, 'UNAUTHORIZED_DEVICE');
      assert.deepEqual(routes, ['/api/sync/auth-challenge'], 'exchange route must never be reached');
    } finally {
      (peerNetwork as any).fetch = origFetch;
      (peerNetwork as any).markConnectionAuthenticated = origMark;
    }
  });

  await check('P1-3 exchange: genuine proof unlocks the exchange on the bound connection', async () => {
    const origFetch = peerNetwork.fetch;
    const origMark = peerNetwork.markConnectionAuthenticated;
    const calls: Array<{ route: string; opts: any }> = [];
    (peerNetwork as any).fetch = async (_t: string, route: string, data: any, _to: number, opts: any) => {
      calls.push({ route, opts });
      if (route === '/api/sync/auth-challenge') {
        const proof = await computePeerAuthProof({
          pairingToken: 'glk_secret',
          nonce: data.nonce,
          responderDeviceId: 'dev_B',
          initiatorDeviceId: data.deviceId
        });
        return { ok: true, deviceId: 'dev_B', proof };
      }
      return { delta: { senderDeviceId: 'dev_B', senderDeviceName: 'B', peerWatermarks: {}, records: { lessons: [] } } };
    };
    (peerNetwork as any).markConnectionAuthenticated = () => true;
    try {
      const res = await exchangeDeltas(
        { deviceId: 'dev_B', deviceName: 'B', pairingToken: 'glk_secret' } as any,
        { senderDeviceId: 'dev_A', senderDeviceName: 'A', peerWatermarks: {}, records: { lessons: [] } } as any
      );
      assert.equal(res.ok, true);
      assert.deepEqual(calls.map((c) => c.route), ['/api/sync/auth-challenge', '/api/sync/exchange']);
      assert.equal(calls[1].opts?.requireAuthenticatedConnection, true);
    } finally {
      (peerNetwork as any).fetch = origFetch;
      (peerNetwork as any).markConnectionAuthenticated = origMark;
    }
  });

  await check('P1-3 pairing: PIN is sent only to the PIN-derived id, never the device id', async () => {
    const origFetch = peerNetwork.fetch;
    const targets: string[] = [];
    (peerNetwork as any).fetch = async (target: string) => {
      targets.push(target);
      return { ok: true, deviceId: 'dev_B', deviceName: 'B', authToken: 'glk_new' };
    };
    try {
      const res = await pairWithPeer('dev_B', '123456', { deviceId: 'dev_A', deviceName: 'A' });
      assert.equal(res.ok, true);
      assert.deepEqual(targets, ['123456'], 'pairing must not address the squattable device id');
    } finally {
      (peerNetwork as any).fetch = origFetch;
    }
  });

  await check('P1-3 responder route exists and is token-keyed (source pin)', () => {
    const server = read('src/services/sync/localServer.ts');
    assert.ok(server.includes("route === '/api/sync/auth-challenge'"));
    assert.ok(server.includes('computePeerAuthProof'));
    // authenticateResponder fails closed on an old-build responder.
    return assert.rejects(async () => {
      const origFetch = peerNetwork.fetch;
      (peerNetwork as any).fetch = async () => {
        const err: any = new Error('Unsupported P2P sync route: /api/sync/auth-challenge');
        err.errorCode = 'PEER_OFFLINE';
        throw err;
      };
      try {
        await authenticateResponder({ targetDeviceId: 'dev_B', myDeviceId: 'dev_A', pairingToken: 'glk_secret' });
      } finally {
        (peerNetwork as any).fetch = origFetch;
      }
    }, /did not prove its identity/);
  });

  console.log(`✅ review11b security tests passed (${passed} checks)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
