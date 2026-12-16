import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import expressApp, {
  buildParentPaymentNotice,
  normalizeParentPaymentNotice,
  sanitizePortalLinkedRecording,
  setGooglePublicCertsCacheForTesting,
  sortParentPaymentNotices
} from '../api/expressApp';
import {
  getInMemoryAdminFirestore,
  resetAdminFirestoreForTesting,
  setAdminFirestoreOverrideForTesting
} from '../server/firebaseAdmin';

// Set test environment flag for the test runner
(globalThis as any).__TEST_ENV__ = true;

// --- Forged teacher Bearer tokens (same pattern as homeworkAccountIsolation.test.ts) ---
const testRsaKeyPair = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
});

setGooglePublicCertsCacheForTesting(
  { valid_test_kid_001: testRsaKeyPair.publicKey },
  Date.now() + 86400000
);

function makeTestBearerToken(uid: string, email?: string): string {
  const header = { alg: 'RS256', kid: 'valid_test_kid_001', typ: 'JWT' };
  const nowSec = Math.floor(Date.now() / 1000);
  const payload = {
    iss: 'https://securetoken.google.com/glueck-c8621',
    aud: 'glueck-c8621',
    sub: uid,
    email: email || 'teacher@glueck.de',
    iat: nowSec - 10,
    auth_time: nowSec - 10,
    exp: nowSec + 3600
  };
  const b64Header = Buffer.from(JSON.stringify(header)).toString('base64url');
  const b64Payload = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const unsigned = `${b64Header}.${b64Payload}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsigned);
  const signature = signer.sign(testRsaKeyPair.privateKey, 'base64url');
  return `${unsigned}.${signature}`;
}

const VALID_TOKEN = 'AbCdEfGhJjKm';
const REVOKED_TOKEN = 'ZzYyXxWwVvUu';
const UNKNOWN_TOKEN = 'QqWwEeRrTtYy';
const FAMILY_TOKEN = 'QaWsEdRfTgYh'; // 12 chars — covers stu_1 + stu_3

async function runPortalPaymentNoticeTests() {
  console.log('================================================================================');
  console.log('PORTAL PAYMENT NOTICE TEST SUITE: B6 "I paid" + B7 DTO linkedRecording');
  console.log('================================================================================');

  const server = expressApp.listen(0);
  const address = server.address() as any;
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const inMemDb = getInMemoryAdminFirestore();
  inMemDb.clear();
  setAdminFirestoreOverrideForTesting(inMemDb as any);

  try {
    // --- Seed: token docs -------------------------------------------------
    inMemDb.getPortalTokensMap().set(VALID_TOKEN, {
      token: VALID_TOKEN,
      studentId: 'stu_1',
      ownerUid: 'teacher_1',
      createdAt: '2026-11-28T10:00:00.000Z',
      revoked: false,
      lastSnapshotAt: '2026-11-28T10:05:00.000Z'
    });
    inMemDb.getPortalTokensMap().set(REVOKED_TOKEN, {
      token: REVOKED_TOKEN,
      studentId: 'stu_1',
      ownerUid: 'teacher_1',
      createdAt: '2026-11-28T10:00:00.000Z',
      revoked: true,
      lastSnapshotAt: null
    });
    inMemDb.getPortalTokensMap().set(FAMILY_TOKEN, {
      token: FAMILY_TOKEN,
      studentId: 'stu_1',
      studentIds: ['stu_1', 'stu_3'],
      ownerUid: 'teacher_1',
      createdAt: '2026-11-28T10:00:00.000Z',
      revoked: false,
      lastSnapshotAt: '2026-11-28T10:05:00.000Z'
    });

    // --- Seed: snapshots ---------------------------------------------------
    inMemDb.getPortalSnapshotsMap().set('stu_1', {
      studentId: 'stu_1',
      ownerUid: 'teacher_1',
      groupId: 'grp_1',
      student: { name: 'Judy Hossam', groupName: 'Kinda and Judy' },
      openHomework: [
        {
          assignmentId: 'hw_1',
          title: 'Hausaufgabe 1',
          writtenText: 'احفظ الكلمات الجديدة',
          date: '2026-11-27',
          deadline: null,
          shortId: 'AbC1234',
          done: false
        }
      ],
      attendance: { present: 5, absent: 1, late: 0, cancelled: 0, last: [] },
      nextLesson: null,
      payment: { status: 'pending', amountDue: 200 },
      feedback: null,
      lastUpdatedAt: '2026-11-28T10:05:00.000Z'
    });
    inMemDb.getPortalSnapshotsMap().set('stu_3', {
      studentId: 'stu_3',
      ownerUid: 'teacher_1',
      groupId: 'grp_1',
      student: { name: 'Adam Ramy', groupName: 'Adam Group' },
      openHomework: [],
      attendance: { present: 2, absent: 0, late: 0, cancelled: 0, last: [] },
      nextLesson: null,
      // S7-22: a real amount due — a paid/0 snapshot must NOT file a notice.
      payment: { status: 'pending', amountDue: 150 },
      feedback: null,
      lastUpdatedAt: '2026-11-28T10:05:00.000Z'
    });

    // --- Seed: group assignments (decoded form lives inside payloadJson) ---
    // hw_1: snapshot-linked row (enrichment branch) with a FULL recording +
    // junk fields that must NOT leak into the DTO.
    inMemDb.getAssignmentsMap().set('hw_1', {
      id: 'hw_1',
      ownerUid: 'teacher_1',
      title: 'Hausaufgabe 1',
      createdAt: '2026-11-27T10:00:00.000Z',
      isActive: true,
      payloadJson: JSON.stringify({
        id: 'hw_1',
        ownerUid: 'teacher_1',
        groupId: 'grp_1',
        title: 'Hausaufgabe 1',
        deadline: '2026-12-01',
        shortId: 'AbC1234',
        linkedRecording: {
          id: 'grain_1',
          url: 'https://grain.example.com/rec/1',
          title: 'Lektion 15',
          recordedAt: '2026-11-27T16:00:00.000Z',
          sourcePlatform: 'zoom',
          secretNote: 'must-not-leak',
          internalId: 'int_999'
        },
        setSnapshot: { items: [{ id: 'w1', german: 'der Apfel' }] }
      })
    });
    // hw_2: NOT in the snapshot (unlinked-row branch) with a MINIMAL recording.
    inMemDb.getAssignmentsMap().set('hw_2', {
      id: 'hw_2',
      ownerUid: 'teacher_1',
      title: 'Hausaufgabe 2',
      createdAt: '2026-11-27T11:00:00.000Z',
      isActive: true,
      payloadJson: JSON.stringify({
        id: 'hw_2',
        ownerUid: 'teacher_1',
        groupId: 'grp_1',
        title: 'Hausaufgabe 2',
        deadline: '2026-12-03',
        shortId: 'XyZ9876',
        linkedRecording: {
          id: 'grain_2',
          url: 'https://grain.example.com/rec/2'
        }
      })
    });
    // hw_3: in the group, NO recording — the row must carry none.
    inMemDb.getAssignmentsMap().set('hw_3', {
      id: 'hw_3',
      ownerUid: 'teacher_1',
      title: 'Hausaufgabe 3',
      createdAt: '2026-11-27T12:00:00.000Z',
      isActive: true,
      payloadJson: JSON.stringify({
        id: 'hw_3',
        ownerUid: 'teacher_1',
        groupId: 'grp_1',
        title: 'Hausaufgabe 3'
      })
    });

    // --- Seed: one submission (hw_1 done for stu_1) ------------------------
    inMemDb.getSubmissionsMap().set('sub_1', {
      id: 'sub_1',
      assignmentId: 'hw_1',
      ownerUid: 'teacher_1',
      studentName: 'Judy Hossam',
      score: 90,
      accuracyPercent: 90,
      completedAt: '2026-11-28T09:00:00.000Z',
      status: 'completed',
      payloadJson: JSON.stringify({
        id: 'sub_1',
        assignmentId: 'hw_1',
        ownerUid: 'teacher_1',
        studentId: 'stu_1',
        studentName: 'Judy Hossam',
        score: 90,
        accuracyPercent: 90,
        attemptNumber: 1,
        completedAt: '2026-11-28T09:00:00.000Z',
        status: 'completed',
        responses: []
      })
    });

    const postJson = async (path: string, body: any, bearer?: string) =>
      fetch(`${baseUrl}${path}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(bearer ? { Authorization: `Bearer ${bearer}` } : {})
        },
        body: JSON.stringify(body)
      });
    const getNotices = async (bearer?: string) =>
      fetch(`${baseUrl}/api/parent/payment-notices`, {
        headers: bearer ? { Authorization: `Bearer ${bearer}` } : {}
      });
    const listNoticesForTeacher1 = async () => {
      const res = await getNotices(makeTestBearerToken('teacher_1'));
      assert.equal(res.status, 200);
      const body: any = await res.json();
      return body.notices as any[];
    };

    // ======================================================================
    // A. Pure helpers
    // ======================================================================
    console.log('Testing [B6-A1] sanitizePortalLinkedRecording allowlists 5 fields only...');
    {
      const full = sanitizePortalLinkedRecording({
        id: 'grain_1',
        url: 'https://grain.example.com/rec/1',
        title: 'Lektion 15',
        recordedAt: '2026-11-27T16:00:00.000Z',
        sourcePlatform: 'zoom',
        secretNote: 'must-not-leak',
        internalId: 'int_999'
      });
      assert.deepEqual(full, {
        id: 'grain_1',
        url: 'https://grain.example.com/rec/1',
        title: 'Lektion 15',
        recordedAt: '2026-11-27T16:00:00.000Z',
        sourcePlatform: 'zoom'
      });
      assert.equal(sanitizePortalLinkedRecording({ id: 'x', url: 'ftp://evil.example.com/r' }), undefined, 'non-http(s) URL is dropped');
      assert.equal(sanitizePortalLinkedRecording({ id: 'x' }), undefined, 'missing URL is dropped');
      assert.equal(sanitizePortalLinkedRecording(null), undefined, 'null is dropped');
      assert.equal(sanitizePortalLinkedRecording('https://x.example.com'), undefined, 'non-object is dropped');
      assert.deepEqual(sanitizePortalLinkedRecording({ id: 'g2', url: 'https://grain.example.com/rec/2' }), {
        id: 'g2',
        url: 'https://grain.example.com/rec/2'
      });
      console.log('✅ [B6-A1] sanitizePortalLinkedRecording allowlists 5 fields only');
    }

    console.log('Testing [B6-A2] buildParentPaymentNotice defaults + clamps...');
    {
      const n = buildParentPaymentNotice({
        id: 'ppn_1',
        ownerUid: 'teacher_1',
        studentId: 'stu_1',
        studentName: 'Judy Hossam',
        amountDue: -50,
        paymentStatus: 'pending'
      });
      assert.equal(n.handled, false);
      assert.equal(n.handledAt, null);
      assert.equal(n.parentName, null, 'parent name is unknown from the snapshot');
      assert.equal(n.amountDue, 0, 'negative amount clamps to 0');
      assert.ok(n.createdAt, 'createdAt defaults to now');
      console.log('✅ [B6-A2] buildParentPaymentNotice defaults + clamps');
    }

    console.log('Testing [B6-A3] normalizeParentPaymentNotice rejects junk, sort is unhandled-first newest-first...');
    {
      assert.equal(normalizeParentPaymentNotice(null), null);
      assert.equal(normalizeParentPaymentNotice({ studentId: 'stu_1', ownerUid: 'teacher_1' }), null, 'missing id is rejected');
      assert.equal(normalizeParentPaymentNotice({ id: 'x', studentId: 'stu_1' }), null, 'missing ownerUid is rejected');
      const sorted = sortParentPaymentNotices([
        { id: 'old-handled', createdAt: '2026-11-27T10:00:00.000Z', handled: true } as any,
        { id: 'old-open', createdAt: '2026-11-27T10:00:00.000Z', handled: false } as any,
        { id: 'new-open', createdAt: '2026-11-28T10:00:00.000Z', handled: false } as any
      ]);
      assert.deepEqual(
        sorted.map((n) => n.id),
        ['new-open', 'old-open', 'old-handled'],
        'unhandled first, newest first within each group'
      );
      console.log('✅ [B6-A3] normalize + sort behave');
    }

    // ======================================================================
    // B. B7 DTO — linkedRecording reaches the portal in BOTH branches
    // (NOTE: runs BEFORE any confirm-payment test creates notices, so the
    // in-memory submissions store holds submissions only here.)
    // ======================================================================
    console.log('Testing [B7-01] DTO carries linkedRecording on the snapshot-linked row...');
    {
      const res = await postJson('/api/parent/resolve', { token: VALID_TOKEN });
      assert.equal(res.status, 200);
      const dto: any = await res.json();
      const hw1 = dto.homework.find((h: any) => h.assignmentId === 'hw_1');
      assert.ok(hw1, 'hw_1 row must exist');
      assert.deepEqual(hw1.linkedRecording, {
        id: 'grain_1',
        url: 'https://grain.example.com/rec/1',
        title: 'Lektion 15',
        recordedAt: '2026-11-27T16:00:00.000Z',
        sourcePlatform: 'zoom'
      });
      assert.equal(hw1.done, true, 'submission enrichment still works alongside the recording');
      assert.equal(hw1.scorePercent, 90);
      const raw = JSON.stringify(dto);
      assert.equal(raw.includes('must-not-leak'), false, 'recording junk fields must not leak');
      assert.equal(raw.includes('int_999'), false, 'recording internal ids must not leak');
      console.log('✅ [B7-01] DTO carries linkedRecording on the snapshot-linked row');
    }

    console.log('Testing [B7-02] DTO carries linkedRecording on the unlinked row, none without it...');
    {
      const res = await postJson('/api/parent/resolve', { token: VALID_TOKEN });
      assert.equal(res.status, 200);
      const dto: any = await res.json();
      const hw2 = dto.homework.find((h: any) => h.assignmentId === 'hw_2');
      assert.ok(hw2, 'hw_2 row must exist (group source of truth)');
      assert.deepEqual(hw2.linkedRecording, {
        id: 'grain_2',
        url: 'https://grain.example.com/rec/2'
      });
      const hw3 = dto.homework.find((h: any) => h.assignmentId === 'hw_3');
      assert.ok(hw3, 'hw_3 row must exist');
      assert.equal(hw3.linkedRecording, undefined, 'no recording on the assignment means none on the row');
      console.log('✅ [B7-02] DTO carries linkedRecording on the unlinked row, none without it');
    }

    // ======================================================================
    // C. Confirm-payment — rejection cases file NO notice
    // ======================================================================
    console.log('Testing [B6-C1] Unknown / revoked token → uniform 404, no notice...');
    {
      for (const bad of [{ token: UNKNOWN_TOKEN }, { token: REVOKED_TOKEN }, { token: 'short' }, {}]) {
        const res = await postJson('/api/parent/confirm-payment', bad);
        assert.equal(res.status, 404, `expected 404 for ${JSON.stringify(bad)}`);
        const body: any = await res.json();
        assert.equal(body.status, 'not_found');
      }
      assert.deepEqual(await listNoticesForTeacher1(), [], 'rejected confirms must not file a notice');
      console.log('✅ [B6-C1] Unknown / revoked token → uniform 404, no notice');
    }

    console.log('Testing [B6-C2] Family token without studentId → 400; foreign studentId → 404...');
    {
      const noChild = await postJson('/api/parent/confirm-payment', { token: FAMILY_TOKEN });
      assert.equal(noChild.status, 400);
      const noChildBody: any = await noChild.json();
      assert.equal(noChildBody.success, false);
      const foreign = await postJson('/api/parent/confirm-payment', {
        token: FAMILY_TOKEN,
        studentId: 'stu_9'
      });
      assert.equal(foreign.status, 404);
      assert.deepEqual(await listNoticesForTeacher1(), [], 'family misuse must not file a notice');
      console.log('✅ [B6-C2] Family token without studentId → 400; foreign studentId → 404');
    }

    // ======================================================================
    // D. Confirm-payment — success path
    // ======================================================================
    console.log('Testing [B6-D1] Valid confirm files ONE notice, changes no record, minimal response...');
    {
      const snapshotBefore = JSON.stringify(inMemDb.getPortalSnapshotsMap().get('stu_1'));
      const assignmentsBefore = inMemDb.getAssignmentsMap().size;
      const res = await postJson('/api/parent/confirm-payment', { token: VALID_TOKEN });
      assert.equal(res.status, 200);
      const body: any = await res.json();
      assert.deepEqual(body, { success: true }, 'response must carry no student or finance data');
      const notices = await listNoticesForTeacher1();
      assert.equal(notices.length, 1, 'exactly one notice');
      const n = notices[0];
      assert.equal(n.studentId, 'stu_1');
      assert.equal(n.studentName, 'Judy Hossam');
      assert.equal(n.ownerUid, 'teacher_1');
      assert.ok(!('token' in n), 'review14 #28: raw portal token never stored/returned');
      assert.equal(n.amountDue, 200, 'amount shown on the portal at confirm time');
      assert.equal(n.paymentStatus, 'pending');
      assert.equal(n.parentName, null);
      assert.equal(n.handled, false);
      assert.equal(n.handledAt, null);
      assert.ok(n.createdAt, 'notice has a createdAt');
      assert.ok(String(n.id).startsWith('ppn_'), 'notice id is namespaced');
      // NOTHING else changed: snapshot (payment status/amount) untouched,
      // no assignment touched.
      assert.equal(
        JSON.stringify(inMemDb.getPortalSnapshotsMap().get('stu_1')),
        snapshotBefore,
        'the snapshot (payment status + amount) must be untouched by the confirm'
      );
      assert.equal(inMemDb.getAssignmentsMap().size, assignmentsBefore);
      console.log('✅ [B6-D1] Valid confirm files ONE notice, changes no record, minimal response');
    }

    console.log('Testing [B6-D2] Repeat confirm is idempotent — still one unhandled notice...');
    {
      const res = await postJson('/api/parent/confirm-payment', { token: VALID_TOKEN });
      assert.equal(res.status, 200);
      const body: any = await res.json();
      assert.deepEqual(body, { success: true });
      const notices = await listNoticesForTeacher1();
      assert.equal(notices.filter((x: any) => !x.handled).length, 1, 'double-tap must not file a second notice');
      console.log('✅ [B6-D2] Repeat confirm is idempotent');
    }

    console.log('Testing [B6-D3] Family confirm files the notice for the RIGHT child...');
    {
      const res = await postJson('/api/parent/confirm-payment', {
        token: FAMILY_TOKEN,
        studentId: 'stu_3'
      });
      assert.equal(res.status, 200);
      const notices = await listNoticesForTeacher1();
      assert.equal(notices.filter((x: any) => !x.handled).length, 2, 'stu_3 confirm adds its own notice');
      const adam = notices.find((x: any) => x.studentId === 'stu_3');
      assert.ok(adam, 'stu_3 notice must exist');
      assert.equal(adam.studentName, 'Adam Ramy');
      assert.equal(adam.amountDue, 150, 'stu_3 showed 150 due');
      assert.equal(adam.paymentStatus, 'pending');
      console.log('✅ [B6-D3] Family confirm files the notice for the RIGHT child');
    }

    // ======================================================================
    // E. Teacher list / handle — auth + isolation + dismiss-only
    // ======================================================================
    console.log('Testing [B6-E1] Teacher list needs a Bearer token, is owner-scoped...');
    {
      const noAuth = await getNotices();
      assert.equal(noAuth.status, 401);
      const otherTeacher = await getNotices(makeTestBearerToken('teacher_2'));
      assert.equal(otherTeacher.status, 200);
      const otherBody: any = await otherTeacher.json();
      assert.deepEqual(otherBody.notices, [], 'another teacher sees none of teacher_1 notices');
      const mine = await getNotices(makeTestBearerToken('teacher_1'));
      assert.equal(mine.status, 200);
      const mineBody: any = await mine.json();
      assert.equal(mineBody.notices.filter((x: any) => !x.handled).length, 2);
      console.log('✅ [B6-E1] Teacher list needs a Bearer token, is owner-scoped');
    }

    console.log('Testing [B6-E2] Handle dismisses only — other teacher 403, unknown id 404...');
    {
      const notices = await listNoticesForTeacher1();
      const judy = notices.find((x: any) => x.studentId === 'stu_1');
      assert.ok(judy, 'stu_1 notice must exist to handle');
      const snapshotBefore = JSON.stringify(inMemDb.getPortalSnapshotsMap().get('stu_1'));
      const forbidden = await postJson(
        `/api/parent/payment-notices/${encodeURIComponent(judy.id)}/handle`,
        {},
        makeTestBearerToken('teacher_2')
      );
      assert.equal(forbidden.status, 403, 'another teacher must not dismiss the notice');
      const unknown = await postJson(
        '/api/parent/payment-notices/ppn_does-not-exist/handle',
        {},
        makeTestBearerToken('teacher_1')
      );
      assert.equal(unknown.status, 404);
      const noAuth = await postJson(
        `/api/parent/payment-notices/${encodeURIComponent(judy.id)}/handle`,
        {}
      );
      assert.equal(noAuth.status, 401);
      const ok = await postJson(
        `/api/parent/payment-notices/${encodeURIComponent(judy.id)}/handle`,
        {},
        makeTestBearerToken('teacher_1')
      );
      assert.equal(ok.status, 200);
      const okBody: any = await ok.json();
      assert.deepEqual(okBody, { success: true, id: judy.id });
      // Dismiss ONLY: the snapshot (payment record) is still untouched.
      assert.equal(
        JSON.stringify(inMemDb.getPortalSnapshotsMap().get('stu_1')),
        snapshotBefore,
        'marking handled must not touch any payment record'
      );
      const after = await listNoticesForTeacher1();
      // M30 (2026-12-06): a handled notice is DELETED, not kept — the
      // teacher UI shows unhandled only, and kept handled docs used to
      // accumulate until the list cap crowded live notices out.
      const handled = after.find((x: any) => x.id === judy.id);
      assert.equal(handled, undefined, 'M30: a handled notice is deleted from the list, not kept as handled=true');
      assert.equal(after.filter((x: any) => !x.handled).length, 1, 'only the stu_3 notice is still open');
      console.log('✅ [B6-E2] Handle dismisses only — other teacher 403, unknown id 404');
    }

    console.log('Testing [B6-E3] Re-confirm after handling files a fresh notice...');
    {
      const res = await postJson('/api/parent/confirm-payment', { token: VALID_TOKEN });
      assert.equal(res.status, 200);
      const notices = await listNoticesForTeacher1();
      assert.equal(notices.filter((x: any) => !x.handled).length, 2, 'a handled notice does not block a new confirm');
      // M30: the handled one was deleted, so only 2 docs remain (one open
      // stu_1 notice + one stu_3 notice) — not 3.
      assert.equal(notices.length, 2, 'M30: handled notice deleted; one open stu_1 + one stu_3 remain');
      console.log('✅ [B6-E3] Re-confirm after handling files a fresh notice');
    }

    console.log('Testing [M30] Teacher list paginates past 100 docs — no notice is crowded out...');
    {
      // Fresh owner, isolated from the teacher_1 notices above. Seed 149
      // handled docs first, then ONE unhandled notice last: under the old
      // .limit(100) the list stopped at 100 docs and never saw it.
      const owner = 'teacher_m30';
      const coll = inMemDb.collection('parent_payment_notices');
      for (let i = 0; i < 149; i++) {
        await coll.doc(`m30_handled_${String(i).padStart(3, '0')}`).set({
          ownerUid: owner,
          studentId: 'stu_m30',
          studentName: 'M30 Student',
          parentName: 'Parent',
          amountDue: 0,
          paymentStatus: 'pending',
          createdAt: '2026-11-28T10:00:00.000Z',
          handled: true,
          handledAt: '2026-11-28T11:00:00.000Z'
        });
      }
      await coll.doc('m30_live_zzz').set({
        ownerUid: owner,
        studentId: 'stu_m30',
        studentName: 'M30 Student',
        parentName: 'Parent',
        amountDue: 200,
        paymentStatus: 'pending',
        createdAt: '2026-11-28T12:00:00.000Z',
        handled: false,
        handledAt: null
      });
      const listRes = await getNotices(makeTestBearerToken(owner));
      assert.equal(listRes.status, 200);
      const body: any = await listRes.json();
      assert.equal(body.notices.length, 150, 'M30: the list must return all 150 docs, not the first 100');
      const live = body.notices.find((x: any) => x.id === 'm30_live_zzz');
      assert.ok(live, 'M30: the unhandled notice seeded last must be visible');
      assert.equal(live.handled, false);
      // Unhandled-first sort still holds with the full set.
      assert.equal(body.notices[0].id, 'm30_live_zzz', 'M30: the unhandled notice sorts first');
      console.log('✅ [M30] Teacher list paginates past 100 docs — no notice is crowded out');
    }

    console.log('\n🎉 ALL PORTAL PAYMENT NOTICE TESTS PASSED!');
  } finally {
    resetAdminFirestoreForTesting();
    inMemDb.clear();
    server.close();
  }
}

runPortalPaymentNoticeTests().catch((err) => {
  console.error('❌ Portal Payment Notice Test Failed:', err);
  process.exit(1);
});
