import assert from 'node:assert/strict';
import expressApp, {
  __setInMemoryMapCapsForTesting,
  __getInMemoryMapSizesForTesting
} from '../api/expressApp';
import {
  getInMemoryAdminFirestore,
  resetAdminFirestoreForTesting,
  setAdminFirestoreOverrideForTesting
} from '../server/firebaseAdmin';

// Set test environment flag for the test runner
(globalThis as any).__TEST_ENV__ = true;

const VALID_TOKEN = 'AbCdEfGhJjKm';
const REVOKED_TOKEN = 'ZzYyXxWwVvUu';
const UNKNOWN_TOKEN = 'QqWwEeRrTtYy';
const NO_SNAPSHOT_TOKEN = 'MmNnBbVvCcXx';
const FAMILY_TOKEN = 'QaWsEdRfTgYh';
const FAMILY_REMOVED_TOKEN = 'AaSsDdFfGgHh'; // 12 chars, valid portal-token alphabet — covers stu_1 + stu_2

async function runParentPortalResolveTests() {
  console.log('================================================================================');
  console.log('PARENT PORTAL TEST SUITE: POST /api/parent/resolve');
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
    inMemDb.getPortalTokensMap().set(NO_SNAPSHOT_TOKEN, {
      token: NO_SNAPSHOT_TOKEN,
      studentId: 'stu_2',
      ownerUid: 'teacher_1',
      createdAt: '2026-11-28T10:00:00.000Z',
      revoked: false,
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
    // PP-26 (review #26): the same family link AFTER stu_3 was archived —
    // the app removed stu_3 from studentIds (stu_1 stays the primary).
    // stu_3's snapshot is deliberately still seeded below: the 404 must
    // come from the token membership, not from a missing snapshot.
    inMemDb.getPortalTokensMap().set(FAMILY_REMOVED_TOKEN, {
      token: FAMILY_REMOVED_TOKEN,
      studentId: 'stu_1',
      studentIds: ['stu_1'],
      ownerUid: 'teacher_1',
      createdAt: '2026-11-28T10:00:00.000Z',
      revoked: false,
      lastSnapshotAt: '2026-11-28T10:05:00.000Z'
    });

    // --- Seed: snapshot for stu_1 ------------------------------------------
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
      attendance: {
        present: 5,
        absent: 1,
        late: 0,
        cancelled: 2,
        last: [{ date: '2026-11-27', title: 'Lektion 15', status: 'present' }]
      },
      // FIX165 integrator: relative future date — FIX165-G drops stale
      // past nextLessons, so a fixed 2026-11-30 fixture time-bombed.
      nextLesson: { date: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10), time: '08:00', type: 'online', title: 'Lektion 16' },
      payment: { status: 'pending', amountDue: 200 },
      // Idea 4: 7 seeded entries — the DTO must cap at 5 and drop the
      // invalid (negative-amount) entry inside the window.
      paymentHistory: [
        { date: '2026-11-28', amount: 100 },
        { date: '2026-11-21', amount: 100 },
        { date: '2026-11-14', amount: -50 },
        { date: '2026-11-07', amount: 200 },
        { date: '2026-10-31', amount: 150 },
        { date: '2026-10-24', amount: 100 },
        { date: '2026-10-17', amount: 100 }
      ],
      feedback: { text: 'كانت شاطرة معايا النهاردة' },
      lastUpdatedAt: '2026-11-28T10:05:00.000Z'
    });

    inMemDb.getPortalSnapshotsMap().set('stu_3', {
      studentId: 'stu_3',
      ownerUid: 'teacher_1',
      groupId: 'grp_1',
      student: { name: 'Adam Ramy', groupName: 'Adam Group' },
      openHomework: [],
      attendance: {
        present: 2,
        absent: 0,
        late: 0,
        cancelled: 0,
        last: []
      },
      nextLesson: null,
      payment: { status: 'paid', amountDue: 0 },
      feedback: null,
      lastUpdatedAt: '2026-11-28T10:05:00.000Z'
    });

    // --- Seed: group assignments (encoded form, groupId inside payloadJson) -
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
        setSnapshot: { items: [{ id: 'w1', german: 'der Apfel' }] }
      })
    });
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
        shortId: 'XyZ9876'
      })
    });

    // --- Seed: submissions --------------------------------------------------
    inMemDb.getSubmissionsMap().set('sub_1', {
      id: 'sub_1',
      assignmentId: 'hw_1',
      ownerUid: 'teacher_1',
      studentName: 'Judy Hossam',
      score: 90,
      accuracyPercent: 90,
      completedAt: '2026-11-28T09:00:00.000Z',
      status: 'completed',
      attemptSecret: 'secret-should-never-leak',
      payloadJson: JSON.stringify({
        id: 'sub_1',
        assignmentId: 'hw_1',
        ownerUid: 'teacher_1',
        studentId: 'stu_1',
        studentName: 'Judy Hossam',
        score: 90,
        accuracyPercent: 90,
        attemptNumber: 2,
        completedAt: '2026-11-28T09:00:00.000Z',
        status: 'completed',
        responses: [{ questionId: 'q1', answer: 'der Apfel', isCorrect: true }]
      })
    });
    // Submission from ANOTHER teacher for hw_2 — must never leak into stu_1's DTO.
    inMemDb.getSubmissionsMap().set('sub_2', {
      id: 'sub_2',
      assignmentId: 'hw_2',
      ownerUid: 'teacher_2',
      studentName: 'Judy Hossam',
      score: 100,
      accuracyPercent: 100,
      completedAt: '2026-11-28T09:30:00.000Z',
      status: 'completed',
      attemptSecret: 'other-secret',
      payloadJson: JSON.stringify({
        id: 'sub_2',
        assignmentId: 'hw_2',
        ownerUid: 'teacher_2',
        studentId: 'stu_1',
        studentName: 'Judy Hossam',
        score: 100,
        accuracyPercent: 100,
        attemptNumber: 1,
        completedAt: '2026-11-28T09:30:00.000Z',
        status: 'completed',
        responses: []
      })
    });

    const postResolve = async (body: any) =>
      fetch(`${baseUrl}/api/parent/resolve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });

    // Test 1: success path — snapshot + live assignment + live submission merged.
    console.log('Testing [PP-01] Success path merges snapshot, assignment and submission...');
    {
      const res = await postResolve({ token: VALID_TOKEN });
      assert.equal(res.status, 200);
      const dto: any = await res.json();
      assert.equal(dto.student.name, 'Judy Hossam');
      assert.equal(dto.student.groupName, 'Kinda and Judy');
      assert.equal(dto.attendance.present, 5);
      assert.equal(dto.attendance.absent, 1);
      assert.equal(dto.attendance.cancelled, 2, 'cancelled count passes through the DTO');
      assert.equal(dto.nextLesson.title, 'Lektion 16');
      assert.equal(dto.payment.amountDue, 200);
      // Idea 4: payment history passes through capped at 5, newest first,
      // with the invalid (negative) entry dropped.
      assert.deepEqual(dto.paymentHistory, [
        { date: '2026-11-28', amount: 100 },
        { date: '2026-11-21', amount: 100 },
        { date: '2026-11-07', amount: 200 },
        { date: '2026-10-31', amount: 150 }
      ]);
      assert.equal(dto.feedback.text, 'كانت شاطرة معايا النهاردة');
      const hw1 = dto.homework.find((h: any) => h.assignmentId === 'hw_1');
      assert.ok(hw1, 'hw_1 row must exist');
      assert.equal(hw1.writtenText, 'احفظ الكلمات الجديدة');
      assert.equal(hw1.deadline, '2026-12-01');
      assert.equal(hw1.shortId, 'AbC1234');
      assert.equal(hw1.done, true);
      assert.equal(hw1.scorePercent, 90);
      assert.equal(hw1.attempts, 2);
      assert.equal(hw1.completedAt, '2026-11-28T09:00:00.000Z');
      // Unlinked group assignment appears with live data, but the OTHER
      // teacher's submission must not mark it done.
      const hw2 = dto.homework.find((h: any) => h.assignmentId === 'hw_2');
      assert.ok(hw2, 'hw_2 row must exist (group source of truth)');
      assert.equal(hw2.done, false);
      assert.equal(hw2.scorePercent, null);
      // Allowlist: no answers, no set snapshot, no phones, no secrets, no Zoom.
      const raw = JSON.stringify(dto);
      for (const forbidden of [
        'responses',
        'setSnapshot',
        'parentPhone',
        'studentPhone',
        'attemptSecret',
        'secret-should-never-leak',
        'zoom',
        'Zoom'
      ]) {
        assert.equal(raw.includes(forbidden), false, `DTO must not contain ${forbidden}`);
      }
      console.log('✅ [PP-01] Success path merges snapshot, assignment and submission');
    }

    // Test 2: unknown token → uniform 404.
    console.log('Testing [PP-02] Unknown token returns uniform 404...');
    {
      const res = await postResolve({ token: UNKNOWN_TOKEN });
      assert.equal(res.status, 404);
      const body: any = await res.json();
      assert.equal(body.status, 'not_found');
      console.log('✅ [PP-02] Unknown token returns uniform 404');
    }

    // Test 3: revoked token → SAME uniform 404 (no oracle).
    console.log('Testing [PP-03] Revoked token returns the same uniform 404...');
    {
      const res = await postResolve({ token: REVOKED_TOKEN });
      assert.equal(res.status, 404);
      const body: any = await res.json();
      assert.equal(body.status, 'not_found');
      console.log('✅ [PP-03] Revoked token returns the same uniform 404');
    }

    // Test 4: invalid-format token → same uniform 404.
    console.log('Testing [PP-04] Invalid-format token returns uniform 404...');
    {
      const res = await postResolve({ token: 'short' });
      assert.equal(res.status, 404);
      const body: any = await res.json();
      assert.equal(body.status, 'not_found');
      console.log('✅ [PP-04] Invalid-format token returns uniform 404');
    }

    // Test 5: missing token → 404.
    console.log('Testing [PP-05] Missing token returns 404...');
    {
      const res = await postResolve({});
      assert.equal(res.status, 404);
      console.log('✅ [PP-05] Missing token returns 404');
    }

    // Test 6: valid token, no snapshot yet → 200 with EMPTY fields (not 404).
    console.log('Testing [PP-06] Valid token without snapshot returns empty DTO, not 404...');
    {
      const res = await postResolve({ token: NO_SNAPSHOT_TOKEN });
      assert.equal(res.status, 200);
      const dto: any = await res.json();
      assert.equal(dto.student.name, '');
      assert.deepEqual(dto.homework, []);
      assert.equal(dto.nextLesson, null);
      assert.equal(dto.feedback, null);
      // F-P2-9: no snapshot published yet — no "last updated" to report;
      // the DTO must carry an empty stamp, never a stamped "now".
      assert.equal(dto.lastUpdatedAt, '');
      console.log('✅ [PP-06] Valid token without snapshot returns empty DTO, not 404');
    }

    // Test PP-P1: family token without studentId returns the child picker
    // (name + group only), never a DTO.
    console.log('Testing [PP-P1] Family token returns a lightweight child picker list...');
    {
      const res = await postResolve({ token: FAMILY_TOKEN });
      assert.equal(res.status, 200);
      const body: any = await res.json();
      assert.deepEqual(body.students, [
        { studentId: 'stu_1', name: 'Judy Hossam', groupName: 'Kinda and Judy' },
        { studentId: 'stu_3', name: 'Adam Ramy', groupName: 'Adam Group' }
      ]);
      assert.equal(body.homework, undefined, 'picker must not leak DTO fields');
      assert.equal(body.student, undefined, 'picker must not leak DTO fields');
      console.log('✅ [PP-P1] Family token returns a lightweight child picker list');
    }

    // Test PP-P2: family token + studentId resolves that child's DTO.
    console.log('Testing [PP-P2] Family token with studentId resolves that child...');
    {
      const resAdam = await postResolve({ token: FAMILY_TOKEN, studentId: 'stu_3' });
      assert.equal(resAdam.status, 200);
      const dtoAdam: any = await resAdam.json();
      assert.equal(dtoAdam.student.name, 'Adam Ramy');
      assert.equal(dtoAdam.student.groupName, 'Adam Group');
      assert.equal(dtoAdam.payment.status, 'paid');
      // Idea 4: old snapshot without paymentHistory → empty array;
      // the page falls back to the single lastPayment line.
      assert.deepEqual(dtoAdam.paymentHistory, []);
      const resJudy = await postResolve({ token: FAMILY_TOKEN, studentId: 'stu_1' });
      assert.equal(resJudy.status, 200);
      const dtoJudy: any = await resJudy.json();
      assert.equal(dtoJudy.student.name, 'Judy Hossam');
      console.log('✅ [PP-P2] Family token with studentId resolves that child');
    }

    // Test PP-P3: studentId NOT on the family token → same uniform 404.
    console.log('Testing [PP-P3] Family token with a foreign studentId returns 404...');
    {
      const res = await postResolve({ token: FAMILY_TOKEN, studentId: 'stu_9' });
      assert.equal(res.status, 404);
      const body: any = await res.json();
      assert.equal(body.status, 'not_found');
      console.log('✅ [PP-P3] Family token with a foreign studentId returns 404');
    }

    // Test PP-26 (review #26, 2026-12-06): a child REMOVED from a family
    // token (archived — the app drops them from studentIds) resolves to
    // the same uniform 404, even though their snapshot still exists; the
    // remaining sibling still resolves, and a bare resolve serves the
    // sibling (one child left = solo behaviour, no picker).
    console.log('Testing [PP-26] Removed family child returns 404, sibling still resolves...');
    {
      const resRemoved = await postResolve({ token: FAMILY_REMOVED_TOKEN, studentId: 'stu_3' });
      assert.equal(resRemoved.status, 404);
      const bodyRemoved: any = await resRemoved.json();
      assert.equal(bodyRemoved.status, 'not_found');
      const resBare = await postResolve({ token: FAMILY_REMOVED_TOKEN });
      assert.equal(resBare.status, 200);
      const dtoBare: any = await resBare.json();
      assert.equal(dtoBare.student.name, 'Judy Hossam');
      const resSibling = await postResolve({ token: FAMILY_REMOVED_TOKEN, studentId: 'stu_1' });
      assert.equal(resSibling.status, 200);
      const dtoSibling: any = await resSibling.json();
      assert.equal(dtoSibling.student.name, 'Judy Hossam');
      console.log('✅ [PP-26] Removed family child returns 404, sibling still resolves');
    }

    // Test PP-P4: every homework row carries a date — snapshot rows from
    // the publisher, live-only rows from the assignment createdAt.
    console.log('Testing [PP-P4] Homework rows carry a date...');
    {
      const res = await postResolve({ token: VALID_TOKEN });
      assert.equal(res.status, 200);
      const dto: any = await res.json();
      const hw1 = dto.homework.find((h: any) => h.assignmentId === 'hw_1');
      assert.ok(hw1, 'hw_1 row must exist');
      assert.equal(hw1.date, '2026-11-27', 'snapshot row date passes through');
      const hw2 = dto.homework.find((h: any) => h.assignmentId === 'hw_2');
      assert.ok(hw2, 'hw_2 row must exist');
      assert.equal(hw2.date, '2026-11-27', 'live-only row date comes from assignment createdAt');
      console.log('✅ [PP-P4] Homework rows carry a date');
    }

    // Test PP-XP2-1 (X-P2-1): two completed attempts on hw_1 — the portal
    // must show the LATEST attempt's score (90%), not the oldest (40%).
    // sub_1 (seeded above) is attempt 2, 90%, 2026-11-28; sub_3 below is
    // attempt 1, 40%, 2026-11-27. A SECOND token for stu_1 is used here:
    // the resolve endpoint caches DTOs per token for 45s, and PP-01 already
    // cached VALID_TOKEN's DTO (built before sub_3 existed), so resolving
    // with VALID_TOKEN again would return the stale cached DTO and the test
    // would pass vacuously.
    console.log('Testing [PP-XP2-1] Latest homework attempt wins the portal score...');
    {
      const XP2_TOKEN = 'ZxCvBnMkLpQw';
      inMemDb.getPortalTokensMap().set(XP2_TOKEN, {
        token: XP2_TOKEN,
        studentId: 'stu_1',
        ownerUid: 'teacher_1',
        createdAt: '2026-11-28T10:00:00.000Z',
        revoked: false,
        lastSnapshotAt: '2026-11-28T10:05:00.000Z'
      });
      inMemDb.getSubmissionsMap().set('sub_3', {
        id: 'sub_3',
        assignmentId: 'hw_1',
        ownerUid: 'teacher_1',
        studentName: 'Judy Hossam',
        score: 40,
        accuracyPercent: 40,
        completedAt: '2026-11-27T09:00:00.000Z',
        status: 'completed',
        payloadJson: JSON.stringify({
          id: 'sub_3',
          assignmentId: 'hw_1',
          ownerUid: 'teacher_1',
          studentId: 'stu_1',
          studentName: 'Judy Hossam',
          score: 40,
          accuracyPercent: 40,
          attemptNumber: 1,
          completedAt: '2026-11-27T09:00:00.000Z',
          status: 'completed',
          responses: []
        })
      });
      const res = await postResolve({ token: XP2_TOKEN });
      assert.equal(res.status, 200);
      const dto: any = await res.json();
      const hw1 = dto.homework.find((h: any) => h.assignmentId === 'hw_1');
      assert.ok(hw1, 'hw_1 row must exist');
      assert.equal(hw1.scorePercent, 90, 'latest attempt (90%) wins, not the oldest (40%)');
      assert.equal(hw1.completedAt, '2026-11-28T09:00:00.000Z');
      assert.equal(hw1.attempts, 2);
      console.log('✅ [PP-XP2-1] Latest homework attempt wins the portal score');
    }

    // Test [PP-P2-11] (re-review P2-11): a scoreless NEWEST completed attempt
    // must not hide an older scored attempt — the portal falls back to the
    // newest SCORED attempt (90%), not null. sub_4 below is attempt 3, the
    // newest (2026-11-29), with NO score at all (neither accuracyPercent
    // nor score, top-level or payload — a legacy doc shape).
    // Fresh token again: the resolve endpoint caches DTOs per token for 45s.
    console.log('Testing [PP-P2-11] Scoreless newest attempt falls back to the newest scored one...');
    {
const P211_TOKEN = 'gy6LPe8gp3C4';
      inMemDb.getPortalTokensMap().set(P211_TOKEN, {
token: P211_TOKEN,
        studentId: 'stu_1',
        ownerUid: 'teacher_1',
        createdAt: '2026-11-28T10:00:00.000Z',
        revoked: false,
        lastSnapshotAt: '2026-11-28T10:05:00.000Z'
      });
      inMemDb.getSubmissionsMap().set('sub_4', {
        id: 'sub_4',
        assignmentId: 'hw_1',
        ownerUid: 'teacher_1',
        studentName: 'Judy Hossam',
        completedAt: '2026-11-29T09:00:00.000Z',
        status: 'completed',
        payloadJson: JSON.stringify({
          id: 'sub_4',
          assignmentId: 'hw_1',
          ownerUid: 'teacher_1',
          studentId: 'stu_1',
          studentName: 'Judy Hossam',
          attemptNumber: 3,
          completedAt: '2026-11-29T09:00:00.000Z',
          status: 'completed',
          responses: []
        })
      });
      const res = await postResolve({ token: P211_TOKEN });
      assert.equal(res.status, 200);
      const dto: any = await res.json();
      const hw1 = dto.homework.find((h: any) => h.assignmentId === 'hw_1');
      assert.ok(hw1, 'hw_1 row must exist');
      assert.equal(hw1.scorePercent, 90, 'scoreless newest attempt must not hide the older 90%');
      assert.equal(hw1.completedAt, '2026-11-28T09:00:00.000Z', 'completedAt follows the scored attempt');
      assert.equal(hw1.attempts, 3, 'all three completed attempts count');
      console.log('✅ [PP-P2-11] Scoreless newest attempt falls back to the newest scored one');
    }

    // Test [PP-P2-14] (re-review P2-14): the 100-doc owner-wide cap must not
    // crowd out this student's newest attempt. 105 other students'
    // submissions (all newer than stu_1's hw_2 attempt) push it past the
    // first page — without paging the portal would show no score for hw_2.
    // Fresh token again (45s DTO cache per token).
    console.log('Testing [PP-P2-14] Newest attempt survives the 100-doc owner-wide cap...');
    {
const P214_TOKEN = 'TGNDQhFKbeoK';
      inMemDb.getPortalTokensMap().set(P214_TOKEN, {
token: P214_TOKEN,
        studentId: 'stu_1',
        ownerUid: 'teacher_1',
        createdAt: '2026-11-28T10:00:00.000Z',
        revoked: false,
        lastSnapshotAt: '2026-11-28T10:05:00.000Z'
      });
      inMemDb.getSubmissionsMap().set('sub_hw2', {
        id: 'sub_hw2',
        assignmentId: 'hw_2',
        ownerUid: 'teacher_1',
        studentName: 'Judy Hossam',
        score: 75,
        accuracyPercent: 75,
        completedAt: '2026-11-28T08:00:00.000Z',
        status: 'completed',
        payloadJson: JSON.stringify({
          id: 'sub_hw2',
          assignmentId: 'hw_2',
          ownerUid: 'teacher_1',
          studentId: 'stu_1',
          studentName: 'Judy Hossam',
          score: 75,
          accuracyPercent: 75,
          attemptNumber: 1,
          completedAt: '2026-11-28T08:00:00.000Z',
          status: 'completed',
          responses: []
        })
      });
      for (let i = 0; i < 105; i++) {
        inMemDb.getSubmissionsMap().set(`sub_other_${i}`, {
          id: `sub_other_${i}`,
          assignmentId: 'hw_1',
          ownerUid: 'teacher_1',
          studentName: 'Other Student',
          score: 50,
          accuracyPercent: 50,
          completedAt: '2026-11-28T09:00:00.000Z',
          status: 'completed',
          payloadJson: JSON.stringify({
            id: `sub_other_${i}`,
            assignmentId: 'hw_1',
            ownerUid: 'teacher_1',
            studentId: 'stu_other',
            studentName: 'Other Student',
            score: 50,
            accuracyPercent: 50,
            attemptNumber: 1,
            completedAt: '2026-11-28T09:00:00.000Z',
            status: 'completed',
            responses: []
          })
        });
      }
      const res = await postResolve({ token: P214_TOKEN });
      assert.equal(res.status, 200);
      const dto: any = await res.json();
      const hw2 = dto.homework.find((h: any) => h.assignmentId === 'hw_2');
      assert.ok(hw2, 'hw_2 row must exist');
      assert.equal(hw2.scorePercent, 75, 'hw_2 attempt past the 100-doc cap must still be found');
      assert.equal(hw2.completedAt, '2026-11-28T08:00:00.000Z');
      assert.equal(hw2.attempts, 1);
      console.log('✅ [PP-P2-14] Newest attempt survives the 100-doc owner-wide cap');
    }

    // Test [PP-FP29] (F-P2-9): an old/migrated snapshot WITHOUT lastUpdatedAt
    // (or with an unparseable one) must NOT be stamped "now" — the DTO
    // keeps an empty stamp so the page can show the ">48h" stale badge.
    // Fresh tokens per case: the resolve endpoint caches DTOs per token
    // for 45s, so reusing VALID_TOKEN would return its cached DTO.
    console.log('Testing [PP-FP29] Snapshot without a stamp keeps an empty lastUpdatedAt...');
    {
      const NO_STAMP_TOKEN = 'Fp29NoStampX';
      const BAD_STAMP_TOKEN = 'Fp29BadStamp';
      inMemDb.getPortalTokensMap().set(NO_STAMP_TOKEN, {
        token: NO_STAMP_TOKEN,
        studentId: 'stu_4',
        ownerUid: 'teacher_1',
        createdAt: '2026-11-28T10:00:00.000Z',
        revoked: false,
        lastSnapshotAt: null
      });
      inMemDb.getPortalTokensMap().set(BAD_STAMP_TOKEN, {
        token: BAD_STAMP_TOKEN,
        studentId: 'stu_5',
        ownerUid: 'teacher_1',
        createdAt: '2026-11-28T10:00:00.000Z',
        revoked: false,
        lastSnapshotAt: null
      });
      const minimalSnapshot = (studentId: string, name: string, stamp: any) => ({
        studentId,
        ownerUid: 'teacher_1',
        groupId: 'grp_1',
        student: { name, groupName: 'Kinda and Judy' },
        openHomework: [],
        attendance: { present: 1, absent: 0, late: 0, cancelled: 0, last: [] },
        nextLesson: null,
        payment: { status: 'pending', amountDue: 200 },
        feedback: null,
        ...(stamp === undefined ? {} : { lastUpdatedAt: stamp })
      });
      inMemDb
        .getPortalSnapshotsMap()
        .set('stu_4', minimalSnapshot('stu_4', 'No Stamp', undefined));
      inMemDb
        .getPortalSnapshotsMap()
        .set('stu_5', minimalSnapshot('stu_5', 'Bad Stamp', 'not-a-date'));

      const resNoStamp = await postResolve({ token: NO_STAMP_TOKEN });
      assert.equal(resNoStamp.status, 200);
      const dtoNoStamp: any = await resNoStamp.json();
      assert.equal(dtoNoStamp.student.name, 'No Stamp');
      assert.equal(
        dtoNoStamp.lastUpdatedAt,
        '',
        'missing stamp must stay empty, never stamped "now"'
      );

      const resBadStamp = await postResolve({ token: BAD_STAMP_TOKEN });
      assert.equal(resBadStamp.status, 200);
      const dtoBadStamp: any = await resBadStamp.json();
      assert.equal(dtoBadStamp.student.name, 'Bad Stamp');
      assert.equal(
        dtoBadStamp.lastUpdatedAt,
        '',
        'unparseable stamp must stay empty, never stamped "now"'
      );
      console.log('✅ [PP-FP29] Snapshot without a stamp keeps an empty lastUpdatedAt');
    }

    // L22: the in-memory rate-limit maps must stay bounded — an attacker
    // must not be able to grow them without limit by rotating client IPs.
    // (The DTO cache is covered by the same cap hooks; its eviction runs
    // before each insert, so it never exceeds its cap either.)
    {
      __setInMemoryMapCapsForTesting(5, 2);
      const sizes0 = __getInMemoryMapSizesForTesting();
      assert.equal(sizes0.homeworkRateLimitBuckets, 0, 'L22: test hook must start from an empty homework bucket map');
      for (let i = 0; i < 20; i++) {
        // Distinct X-Forwarded-For IPs (trust proxy 1 -> req.ip is the
        // forwarded address); the route 404s, but the limiter middleware
        // runs first and creates a bucket per IP.
        await fetch(`${baseUrl}/api/homework/ping`, { headers: { 'X-Forwarded-For': `203.0.113.${i + 1}` } });
      }
      const sizes = __getInMemoryMapSizesForTesting();
      assert.ok(
        sizes.homeworkRateLimitBuckets <= 5,
        `L22: homework bucket map must stay at the cap (got ${sizes.homeworkRateLimitBuckets} after 20 distinct IPs)`
      );
      assert.ok(sizes.homeworkRateLimitBuckets > 0, 'L22: buckets must still be recorded (eviction must not disable limiting)');
      // DTO cache: same bound, via two successful resolves with a cap of 1.
      __setInMemoryMapCapsForTesting(5000, 1);
      const r1 = await postResolve({ token: VALID_TOKEN });
      assert.equal(r1.status, 200);
      const r2 = await postResolve({ token: FAMILY_TOKEN });
      assert.equal(r2.status, 200);
      const dtoSizes = __getInMemoryMapSizesForTesting();
      assert.equal(
        dtoSizes.parentPortalDtoCache,
        1,
        `L22: DTO cache must hold exactly 1 entry after 2 distinct resolves (cap 1) — caching happens and eviction bounds it (got ${dtoSizes.parentPortalDtoCache})`
      );
      __setInMemoryMapCapsForTesting(5000, 1000);
      console.log(`✅ [L22] Rate-limit bucket map stayed bounded at ${sizes.homeworkRateLimitBuckets} entries after 20 distinct IPs (cap 5); DTO cache stayed at ${dtoSizes.parentPortalDtoCache} after 2 resolves (cap 1)`);
    }

    console.log('\n🎉 ALL PARENT PORTAL RESOLVE TESTS PASSED!');
  } finally {
    resetAdminFirestoreForTesting();
    inMemDb.clear();
    server.close();
  }
}

runParentPortalResolveTests().catch((err) => {
  console.error('❌ Parent Portal Resolve Test Failed:', err);
  process.exit(1);
});
