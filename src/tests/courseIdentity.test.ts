/**
 * Course identity tests — POST /api/parent/course-identity (Phase 1).
 * The portal "تعلّم" page calls this with the same parent token to learn
 * WHO the child is before loading the course. Mirrors the
 * parentPortalResolve.test.ts mocking pattern exactly (in-memory Admin
 * Firestore override + live HTTP server on port 0).
 *
 * Run: ./node_modules/.bin/tsx src/tests/courseIdentity.test.ts
 */
import assert from 'node:assert/strict';
import expressApp from '../api/expressApp';
import {
  getInMemoryAdminFirestore,
  resetAdminFirestoreForTesting,
  setAdminFirestoreOverrideForTesting
} from '../server/firebaseAdmin';
import { buildParentPortalSnapshotForStudent } from '../services/parentPortalSnapshotPublisher';
import type { Group, Student } from '../types';

// Set test environment flag for the test runner
(globalThis as any).__TEST_ENV__ = true;

const VALID_TOKEN = 'AbCdEfGhJjKm';
const REVOKED_TOKEN = 'ZzYyXxWwVvUu';
const UNKNOWN_TOKEN = 'QqWwEeRrTtYy';
const NO_SNAPSHOT_TOKEN = 'MmNnBbVvCcXx';
const FAMILY_TOKEN = 'QaWsEdRfTgYh'; // 12 chars, valid portal-token alphabet — covers stu_1 + stu_3
const CEFR_TOKEN = 'CeFrGrAdE234'; // stu_cefr: CEFR grade 'B1' + snapshot level 'good'
const NO_GRADE_TOKEN = 'NoGrAdE23456'; // stu_nograde: no grade, no snapshot level
const SCHOOL_NO_LEVEL_TOKEN = 'ScHnLeV23456'; // stu_school: school grade, no snapshot level

async function runCourseIdentityTests() {
  console.log('================================================================================');
  console.log('COURSE IDENTITY TEST SUITE: POST /api/parent/course-identity');
  console.log('================================================================================');

  const server = expressApp.listen(0);
  const address = server.address() as any;
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const inMemDb = getInMemoryAdminFirestore();
  inMemDb.clear();
  setAdminFirestoreOverrideForTesting(inMemDb as any);

  try {
    // --- Seed: token docs -------------------------------------------------
    const seedToken = (token: string, studentId: string, studentIds?: string[]) =>
      inMemDb.getPortalTokensMap().set(token, {
        token,
        studentId,
        ...(studentIds ? { studentIds } : {}),
        ownerUid: 'teacher_1',
        createdAt: '2026-11-28T10:00:00.000Z',
        revoked: false,
        lastSnapshotAt: '2026-11-28T10:05:00.000Z'
      });
    seedToken(VALID_TOKEN, 'stu_1');
    inMemDb.getPortalTokensMap().set(REVOKED_TOKEN, {
      token: REVOKED_TOKEN,
      studentId: 'stu_1',
      ownerUid: 'teacher_1',
      createdAt: '2026-11-28T10:00:00.000Z',
      revoked: true,
      lastSnapshotAt: null
    });
    seedToken(NO_SNAPSHOT_TOKEN, 'stu_2');
    seedToken(FAMILY_TOKEN, 'stu_1', ['stu_1', 'stu_3']);
    seedToken(CEFR_TOKEN, 'stu_cefr');
    seedToken(NO_GRADE_TOKEN, 'stu_nograde');
    seedToken(SCHOOL_NO_LEVEL_TOKEN, 'stu_school');

    // --- Seed: snapshots ---------------------------------------------------
    const minimalSnapshot = (studentId: string, student: any, extra: any = {}) => ({
      studentId,
      ownerUid: 'teacher_1',
      groupId: 'grp_1',
      student,
      openHomework: [],
      attendance: { present: 1, absent: 0, late: 0, cancelled: 0, last: [] },
      nextLesson: null,
      payment: { status: 'pending', amountDue: 0 },
      feedback: null,
      lastUpdatedAt: '2026-11-28T10:05:00.000Z',
      ...extra
    });
    // stu_1: school grade + snapshot level (the task's example case).
    inMemDb.getPortalSnapshotsMap().set(
      'stu_1',
      minimalSnapshot(
        'stu_1',
        { name: 'Judy Hossam', groupName: 'Kinda and Judy', grade: 'Grade 3' },
        { level: { current: 'A1', date: '2026-11-28', trend: [3, 4, 4, 5] } }
      )
    );
    // stu_3: CEFR grade — has NO school grade.
    inMemDb.getPortalSnapshotsMap().set(
      'stu_3',
      minimalSnapshot('stu_3', { name: 'Adam Ramy', groupName: 'Adam Group', grade: 'A2' })
    );
    // stu_cefr: CEFR grade + a snapshot level — the CEFR grade must win.
    inMemDb.getPortalSnapshotsMap().set(
      'stu_cefr',
      minimalSnapshot(
        'stu_cefr',
        { name: 'Cefr Kid', groupName: 'Cefr Group', grade: 'B1' },
        { level: { current: 'good', date: '2026-11-28', trend: [4, 4, 4, 4] } }
      )
    );
    // stu_nograde: old snapshot shape — no grade, no level at all.
    inMemDb.getPortalSnapshotsMap().set(
      'stu_nograde',
      minimalSnapshot('stu_nograde', { name: 'No Grade', groupName: 'No Grade Group' })
    );
    // stu_school: school grade but no snapshot level.
    inMemDb.getPortalSnapshotsMap().set(
      'stu_school',
      minimalSnapshot('stu_school', { name: 'School Kid', groupName: 'School Group', grade: 'Grade 5' })
    );
    // NOTE: stu_2 deliberately has NO snapshot (NO_SNAPSHOT_TOKEN).

    const postIdentity = async (body: any) =>
      fetch(`${baseUrl}/api/parent/course-identity`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });

    // Test 1: valid token → exact identity shape, nothing else.
    console.log('Testing [CI-01] Valid token returns exactly {studentId, studentName, grade, level}...');
    {
      const res = await postIdentity({ token: VALID_TOKEN });
      assert.equal(res.status, 200);
      const body: any = await res.json();
      assert.deepEqual(Object.keys(body).sort(), ['grade', 'level', 'openCourseLevels', 'studentId', 'studentName']);
      assert.deepEqual(body, {
        studentId: 'stu_1',
        studentName: 'Judy Hossam',
        grade: 'Grade 3',
        level: 'A1',
        openCourseLevels: []
      });
      // Allowlist: no token, no phones, no finance, no meeting links.
      const raw = JSON.stringify(body);
      for (const forbidden of ['token', 'parentPhone', 'studentPhone', 'amountDue', 'zoom', 'Zoom', 'payment', 'groupName']) {
        assert.equal(raw.includes(forbidden), false, `identity must not contain ${forbidden}`);
      }
      console.log('✅ [CI-01] Valid token returns exactly {studentId, studentName, grade, level}');
    }

    // Test 2: unknown token → uniform 404.
    console.log('Testing [CI-02] Unknown token returns uniform 404...');
    {
      const res = await postIdentity({ token: UNKNOWN_TOKEN });
      assert.equal(res.status, 404);
      const body: any = await res.json();
      assert.equal(body.status, 'not_found');
      assert.equal(body.error, 'الرابط غير موجود أو تم إيقافه.');
      console.log('✅ [CI-02] Unknown token returns uniform 404');
    }

    // Test 3: revoked token → SAME uniform 404 (no oracle).
    console.log('Testing [CI-03] Revoked token returns the same uniform 404...');
    {
      const res = await postIdentity({ token: REVOKED_TOKEN });
      assert.equal(res.status, 404);
      const body: any = await res.json();
      assert.equal(body.status, 'not_found');
      assert.equal(body.error, 'الرابط غير موجود أو تم إيقافه.');
      console.log('✅ [CI-03] Revoked token returns the same uniform 404');
    }

    // Test 4: malformed token → same uniform 404.
    console.log('Testing [CI-04] Malformed token returns uniform 404...');
    {
      const res = await postIdentity({ token: 'short' });
      assert.equal(res.status, 404);
      const body: any = await res.json();
      assert.equal(body.status, 'not_found');
      console.log('✅ [CI-04] Malformed token returns uniform 404');
    }

    // Test 5: missing / non-string token → 404.
    console.log('Testing [CI-05] Missing token returns 404...');
    {
      const resMissing = await postIdentity({});
      assert.equal(resMissing.status, 404);
      const resNonString = await postIdentity({ token: 123 });
      assert.equal(resNonString.status, 404);
      console.log('✅ [CI-05] Missing token returns 404');
    }

    // Test 6: family studentId NOT on the token → same uniform 404.
    console.log('Testing [CI-06] Family token with a foreign studentId returns 404...');
    {
      const res = await postIdentity({ token: FAMILY_TOKEN, studentId: 'stu_9' });
      assert.equal(res.status, 404);
      const body: any = await res.json();
      assert.equal(body.status, 'not_found');
      console.log('✅ [CI-06] Family token with a foreign studentId returns 404');
    }

    // Test 7: family studentId ON the token → that child's identity.
    console.log('Testing [CI-07] Family token with studentId resolves that child...');
    {
      const res = await postIdentity({ token: FAMILY_TOKEN, studentId: 'stu_3' });
      assert.equal(res.status, 200);
      const body: any = await res.json();
      assert.deepEqual(body, {
        studentId: 'stu_3',
        studentName: 'Adam Ramy',
        grade: null,
        level: 'A2',
        openCourseLevels: []
      });
      console.log('✅ [CI-07] Family token with studentId resolves that child');
    }

    // Test 8: CEFR grade 'B1' → { level: 'B1', grade: null } — and the CEFR
    // grade wins over the snapshot's recorded level ('good').
    console.log("Testing [CI-08] CEFR grade 'B1' becomes level, grade null...");
    {
      const res = await postIdentity({ token: CEFR_TOKEN });
      assert.equal(res.status, 200);
      const body: any = await res.json();
      assert.deepEqual(body, {
        studentId: 'stu_cefr',
        studentName: 'Cefr Kid',
        grade: null,
        level: 'B1',
        openCourseLevels: []
      });
      console.log("✅ [CI-08] CEFR grade 'B1' becomes level, grade null");
    }

    // Test 9: school grade 'Grade 3' + snapshot level 'A1' → both pass through.
    console.log("Testing [CI-09] School grade 'Grade 3' + snapshot level 'A1'...");
    {
      const res = await postIdentity({ token: VALID_TOKEN });
      assert.equal(res.status, 200);
      const body: any = await res.json();
      assert.equal(body.grade, 'Grade 3');
      assert.equal(body.level, 'A1');
      console.log("✅ [CI-09] School grade 'Grade 3' + snapshot level 'A1'");
    }

    // Test 10: missing snapshot → uniform 404 (unlike resolve's empty DTO:
    // identity without a snapshot has no name or grade to identify the
    // child with, so there is nothing useful to return).
    console.log('Testing [CI-10] Missing snapshot returns uniform 404...');
    {
      const res = await postIdentity({ token: NO_SNAPSHOT_TOKEN });
      assert.equal(res.status, 404);
      const body: any = await res.json();
      assert.equal(body.status, 'not_found');
      assert.equal(body.error, 'الرابط غير موجود أو تم إيقافه.');
      console.log('✅ [CI-10] Missing snapshot returns uniform 404');
    }

    // Test 11: old snapshot without grade or level → grade null, level null.
    console.log('Testing [CI-11] No grade and no snapshot level → both null...');
    {
      const res = await postIdentity({ token: NO_GRADE_TOKEN });
      assert.equal(res.status, 200);
      const body: any = await res.json();
      assert.deepEqual(body, {
        studentId: 'stu_nograde',
        studentName: 'No Grade',
        grade: null,
        level: null,
        openCourseLevels: []
      });
      console.log('✅ [CI-11] No grade and no snapshot level → both null');
    }

    // Test 12: school grade but no snapshot level → grade as-is, level null.
    console.log("Testing [CI-12] School grade without snapshot level → level null...");
    {
      const res = await postIdentity({ token: SCHOOL_NO_LEVEL_TOKEN });
      assert.equal(res.status, 200);
      const body: any = await res.json();
      assert.deepEqual(body, {
        studentId: 'stu_school',
        studentName: 'School Kid',
        grade: 'Grade 5',
        level: null,
        openCourseLevels: []
      });
      console.log('✅ [CI-12] School grade without snapshot level → level null');
    }

    // Test 13 (publisher): the snapshot publisher carries Student.grade
    // into snapshot.student.grade — the field the endpoint reads.
    console.log('Testing [CI-13] Snapshot publisher includes student grade...');
    {
      const makeStudent = (overrides?: Partial<Student>): Student =>
        ({
          id: 'stu_pub',
          name: 'Pub Kid',
          groupId: 'grp_pub',
          status: 'active',
          ...overrides
        }) as Student;
      const makeGroup = (overrides?: Partial<Group>): Group =>
        ({
          id: 'grp_pub',
          name: 'Pub Group',
          grade: 'Grade 5',
          type: 'online',
          sessionCount: 4,
          startingSessionNumber: 1,
          paymentCycle: 'monthly',
          paymentModel: 'package',
          ...overrides
        }) as Group;
      const group = makeGroup();
      const withGrade = buildParentPortalSnapshotForStudent(
        makeStudent({ grade: 'Grade 5' as any }),
        group,
        [],
        [group],
        []
      );
      assert.equal(withGrade.student.grade, 'Grade 5');
      assert.equal(withGrade.student.name, 'Pub Kid');
      const withoutGrade = buildParentPortalSnapshotForStudent(
        makeStudent(),
        group,
        [],
        [group],
        []
      );
      assert.equal(withoutGrade.student.grade, null);
      console.log('✅ [CI-13] Snapshot publisher includes student grade');
    }

    console.log('\n🎉 ALL COURSE IDENTITY TESTS PASSED!');
  } finally {
    resetAdminFirestoreForTesting();
    inMemDb.clear();
    server.close();
  }
}

runCourseIdentityTests().catch((err) => {
  console.error('❌ Course Identity Test Failed:', err);
  process.exit(1);
});
