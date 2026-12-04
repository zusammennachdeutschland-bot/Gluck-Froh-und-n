/**
 * MCP unlock sync tests (W5) — per-student B1/B2 unlocks must REACH the
 * parent's browser, not just the teacher's phone.
 *
 * The bug: `open_level_for_student` writes unlocks to the
 * courseLevelUnlocks store, a localStorage map on the TEACHER's device.
 * The Learn page runs in the PARENT's browser — a different device with
 * different localStorage — so the W4 gate (local store only) did nothing
 * for real parents. The fix carries the unlocks through the established
 * teacher→parent channel: snapshot → course-identity → Learn gate.
 *
 * Covered here (node:assert/strict, tsx):
 * - US-P1..P2: the snapshot publisher DTO carries a student's unlocks
 *   (and [] when the student has none).
 * - US-I1..I3: POST /api/parent/course-identity returns them (live HTTP
 *   server + in-memory Admin Firestore, same pattern as
 *   courseIdentity.test.ts); an old snapshot without the field → [];
 *   junk values in the stored field are dropped.
 * - US-F1: fetchCourseIdentity passes openCourseLevels through to the
 *   Learn page (mocked fetch, same body-reader pattern as
 *   courseLearnPage.test.ts).
 * - US-G1..G4: the Learn gate prefers the identity value over the local
 *   store (including an empty identity list winning over a local
 *   unlock) and falls back to the local store when the identity does
 *   not carry the field.
 * - US-E1..E3: the `open_level_for_student` executor triggers a snapshot
 *   republish on success, and a failing republish never fails the
 *   command (the unlock is kept; the message says so).
 *
 * Run:
 *   NODE_OPTIONS=--max-old-space-size=2048 ./node_modules/.bin/tsx src/tests/mcpUnlockSync.test.ts
 */
import assert from 'node:assert/strict';
import expressApp from '../api/expressApp';
import {
  getInMemoryAdminFirestore,
  resetAdminFirestoreForTesting,
  setAdminFirestoreOverrideForTesting
} from '../server/firebaseAdmin';
import { buildParentPortalSnapshotForStudent } from '../services/parentPortalSnapshotPublisher';
import {
  openCourseLevelForStudent,
  getOpenCourseLevelsForStudent
} from '../shared/courseLevelUnlocks';
import { generateParentPortalToken } from '../shared/parentPortalToken';
import {
  fetchCourseIdentity,
  resolveCourseB1B2Open,
  resolveOpenCourseLevelsForStudent
} from '../pages/CourseLearnPage';
import { executeTeacherCommand } from '../services/teacherCommandExecutors';
import type { TeacherCommandServiceOverrides } from '../services/teacherCommandExecutors';
import type {
  TeacherCommandContext,
  TeacherCommandDoc,
  TeacherCommandType
} from '../shared/teacherCommands';
import type { Group, Student } from '../types';

// Set test environment flag for the test runner (same as courseIdentity.test.ts).
(globalThis as any).__TEST_ENV__ = true;

let passed = 0;
async function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const makeStudent = (overrides?: Partial<Student>): Student =>
  ({
    id: 'us_pub_1',
    name: 'Unlock Kid',
    groupId: 'us_grp',
    status: 'active',
    ...overrides
  }) as Student;

const makeGroup = (overrides?: Partial<Group>): Group =>
  ({
    id: 'us_grp',
    name: 'Unlock Group',
    grade: 'Grade 5',
    type: 'online',
    sessionCount: 4,
    startingSessionNumber: 1,
    paymentCycle: 'monthly',
    paymentModel: 'package',
    ...overrides
  }) as Group;

async function runUnlockSyncTests(): Promise<void> {
  console.log('================================================================================');
  console.log('MCP UNLOCK SYNC TEST SUITE (W5): store → snapshot → identity → Learn gate');
  console.log('================================================================================');

  // --- 1. Snapshot publisher carries the unlocks ---------------------------
  await check('US-P1: publisher DTO carries B1+B2 for a student with unlocks', () => {
    openCourseLevelForStudent('us_pub_1', 'B1');
    openCourseLevelForStudent('us_pub_1', 'B2');
    assert.deepEqual(getOpenCourseLevelsForStudent('us_pub_1'), ['B1', 'B2']);
    const group = makeGroup();
    const snap = buildParentPortalSnapshotForStudent(
      makeStudent({ id: 'us_pub_1' }),
      group,
      [],
      [group],
      []
    );
    assert.deepEqual(snap.openCourseLevels, ['B1', 'B2']);
  });

  await check('US-P2: publisher DTO carries [] for a student with no unlocks', () => {
    const group = makeGroup();
    const snap = buildParentPortalSnapshotForStudent(
      makeStudent({ id: 'us_pub_none' }),
      group,
      [],
      [group],
      []
    );
    assert.deepEqual(snap.openCourseLevels, []);
  });

  // --- 2. Identity endpoint returns them (live server) ----------------------
  const server = expressApp.listen(0);
  const address = server.address() as any;
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const inMemDb = getInMemoryAdminFirestore();
  inMemDb.clear();
  setAdminFirestoreOverrideForTesting(inMemDb as any);

  try {
    const tokenUnlocked = generateParentPortalToken();
    const tokenLocked = generateParentPortalToken();
    const tokenOld = generateParentPortalToken();
    const tokenJunk = generateParentPortalToken();
    const seedToken = (token: string, studentId: string) =>
      inMemDb.getPortalTokensMap().set(token, {
        token,
        studentId,
        ownerUid: 'teacher_1',
        createdAt: '2026-12-03T10:00:00.000Z',
        revoked: false,
        lastSnapshotAt: '2026-12-03T10:05:00.000Z'
      });
    seedToken(tokenUnlocked, 'us_id_1');
    seedToken(tokenLocked, 'us_id_2');
    seedToken(tokenOld, 'us_id_3');
    seedToken(tokenJunk, 'us_id_4');

    const minimalSnapshot = (studentId: string, student: any, extra: any = {}) => ({
      studentId,
      ownerUid: 'teacher_1',
      groupId: 'us_grp',
      student,
      openHomework: [],
      attendance: { present: 1, absent: 0, late: 0, cancelled: 0, last: [] },
      nextLesson: null,
      payment: { status: 'pending', amountDue: 0 },
      feedback: null,
      lastUpdatedAt: '2026-12-03T10:05:00.000Z',
      ...extra
    });
    inMemDb.getPortalSnapshotsMap().set(
      'us_id_1',
      minimalSnapshot('us_id_1', { name: 'Unlocked Kid', groupName: 'Unlock Group', grade: 'Grade 5' }, { openCourseLevels: ['B1'] })
    );
    inMemDb.getPortalSnapshotsMap().set(
      'us_id_2',
      minimalSnapshot('us_id_2', { name: 'Locked Kid', groupName: 'Unlock Group', grade: 'Grade 5' }, { openCourseLevels: [] })
    );
    // Old snapshot shape: no openCourseLevels field at all.
    inMemDb.getPortalSnapshotsMap().set(
      'us_id_3',
      minimalSnapshot('us_id_3', { name: 'Old Kid', groupName: 'Unlock Group', grade: 'Grade 5' })
    );
    // Junk in the stored field: only real levels survive.
    inMemDb.getPortalSnapshotsMap().set(
      'us_id_4',
      minimalSnapshot('us_id_4', { name: 'Junk Kid', groupName: 'Unlock Group', grade: 'Grade 5' }, { openCourseLevels: ['B2', 'A1', 'C2', 42, null] })
    );

    const postIdentity = async (body: any) =>
      fetch(`${baseUrl}/api/parent/course-identity`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });

    await check('US-I1: identity returns [B1] for an unlocked student', async () => {
      const res = await postIdentity({ token: tokenUnlocked });
      assert.equal(res.status, 200);
      const body: any = await res.json();
      assert.deepEqual(body.openCourseLevels, ['B1']);
      assert.equal(body.studentId, 'us_id_1');
    });

    await check('US-I2: identity returns [] for a locked student and for an old snapshot', async () => {
      const locked = await postIdentity({ token: tokenLocked });
      assert.equal(locked.status, 200);
      assert.deepEqual((await locked.json() as any).openCourseLevels, []);
      const old = await postIdentity({ token: tokenOld });
      assert.equal(old.status, 200);
      assert.deepEqual((await old.json() as any).openCourseLevels, []);
    });

    await check('US-I3: identity drops junk values, keeps only B1/B2', async () => {
      const res = await postIdentity({ token: tokenJunk });
      assert.equal(res.status, 200);
      assert.deepEqual((await res.json() as any).openCourseLevels, ['B2']);
    });
  } finally {
    resetAdminFirestoreForTesting();
    inMemDb.clear();
    server.close();
  }

  // --- 3. fetchCourseIdentity passes the field through ----------------------
  // Mock the global fetch the portal's API helper calls (same body-reader
  // pattern as courseLearnPage.test.ts: every mock must carry all five
  // body readers + body:null or the helper's wrap throws).
  await check('US-F1: fetchCourseIdentity returns openCourseLevels from the server', async () => {
    const prev = (globalThis as any).fetch;
    (globalThis as any).fetch = async () => ({
      status: 200,
      ok: true,
      body: null,
      text: async () => '',
      arrayBuffer: async () => new ArrayBuffer(0),
      blob: async () => new Blob(),
      formData: async () => new FormData(),
      json: async () => ({
        studentId: 'us_fetch_1',
        studentName: 'Fetch Kid',
        grade: 'Grade 5',
        level: 'A1',
        openCourseLevels: ['B1', 'B2']
      })
    });
    try {
      const id = await fetchCourseIdentity('AbCdEfGhJjKm', 'us_fetch_1');
      assert.deepEqual(id.openCourseLevels, ['B1', 'B2']);
      assert.equal(id.studentId, 'us_fetch_1');
    } finally {
      (globalThis as any).fetch = prev;
    }
  });

  // --- 4. Learn gate: identity wins, local store is the fallback ------------
  await check('US-G1: identity [B1] opens the gate even with an empty local store', () => {
    // us_gate_1 never touched the local store: the parent's browser has
    // no unlock locally, the snapshot says B1 is open → open.
    assert.deepEqual(getOpenCourseLevelsForStudent('us_gate_1'), []);
    assert.equal(resolveCourseB1B2Open('us_gate_1', false, ['B1']), true);
    assert.deepEqual(resolveOpenCourseLevelsForStudent('us_gate_1', false, ['B1']), ['A1', 'A2', 'B1']);
  });

  await check('US-G2: identity [] closes the gate even with a local unlock', () => {
    // Same-device stale entry: the teacher's phone has a local unlock
    // for this student, but the snapshot (source of truth) says none →
    // closed. The identity value wins, including when empty.
    openCourseLevelForStudent('us_gate_2', 'B1');
    assert.deepEqual(getOpenCourseLevelsForStudent('us_gate_2'), ['B1']);
    assert.equal(resolveCourseB1B2Open('us_gate_2', false, []), false);
    assert.deepEqual(resolveOpenCourseLevelsForStudent('us_gate_2', false, []), ['A1', 'A2']);
  });

  await check('US-G3: no identity field → fallback to the local store (same-device case)', () => {
    // Old snapshot predates the field (identity undefined): Abdo testing
    // the portal on his own phone still opens via his local store.
    openCourseLevelForStudent('us_gate_3', 'B2');
    assert.equal(resolveCourseB1B2Open('us_gate_3'), true);
    assert.equal(resolveCourseB1B2Open('us_gate_3', false, undefined), true);
    assert.equal(resolveCourseB1B2Open('us_gate_3', false, null), true);
    assert.deepEqual(resolveOpenCourseLevelsForStudent('us_gate_3'), ['A1', 'A2', 'B2']);
    // And a student with neither identity nor a local unlock stays locked.
    assert.equal(resolveCourseB1B2Open('us_gate_3b'), false);
    assert.deepEqual(resolveOpenCourseLevelsForStudent('us_gate_3b'), ['A1', 'A2']);
  });

  await check('US-G4: global gate still opens everything, identity or not', () => {
    assert.equal(resolveCourseB1B2Open('us_gate_4', true, []), true);
    assert.deepEqual(resolveOpenCourseLevelsForStudent('us_gate_4', true, []), ['A1', 'A2', 'B1', 'B2']);
  });

  // --- 5. Executor triggers a snapshot republish on success -----------------
  const makeExecCtx = (services: TeacherCommandServiceOverrides): TeacherCommandContext => {
    const student = makeStudent({ id: 'us_exec_1', name: 'Exec Kid' });
    return {
      students: [student],
      groups: [makeGroup()],
      lessons: [],
      payments: [],
      addStudent: () => student,
      updateStudent: () => {},
      moveStudent: () => {},
      addGroup: () => makeGroup(),
      updateGroup: () => {},
      addLesson: () => [],
      updateLesson: () => {},
      cancelLesson: () => {},
      deleteFutureGroupLessons: () => {},
      generateGroupScheduleLessons: () => {},
      app: { teacherCommandServices: services }
    } as unknown as TeacherCommandContext;
  };
  const makeCmd = (type: TeacherCommandType, payload: Record<string, unknown>): TeacherCommandDoc => ({
    id: `cmd_${type}`,
    type,
    payload,
    status: 'pending',
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    createdBy: 'mcp',
    ownerUid: 'teacher1'
  });

  await check('US-E1: executor opens the level AND requests a snapshot republish', async () => {
    const republishCalls: string[] = [];
    const opened: Array<{ studentId: string; level: 'B1' | 'B2' }> = [];
    const ctx = makeExecCtx({
      openCourseLevelForStudent: (studentId, level) => {
        opened.push({ studentId, level });
      },
      // G4 read-back: the fake writer above records into `opened`, so the
      // read-back must read from the same place (the real store is never
      // written by this fake).
      getOpenCourseLevelsForStudent: (studentId) =>
        opened.filter((o) => o.studentId === studentId).map((o) => o.level),
      requestPortalRepublish: () => {
        republishCalls.push('republish');
      }
    });
    const res = await executeTeacherCommand(
      makeCmd('open_level_for_student', { studentId: 'us_exec_1', level: 'B1' }),
      ctx
    );
    assert.equal(res.ok, true);
    assert.deepEqual(opened, [{ studentId: 'us_exec_1', level: 'B1' }]);
    assert.equal(republishCalls.length, 1);
    assert.match(res.message, /B1/);
  });

  await check('US-E2: a failing republish never fails the command (unlock kept, noted)', async () => {
    const openedLevels: Array<'B1' | 'B2'> = [];
    const ctx = makeExecCtx({
      openCourseLevelForStudent: (_studentId, level) => {
        openedLevels.push(level);
      },
      // G4 read-back from the same fake store as the writer above.
      getOpenCourseLevelsForStudent: () => openedLevels,
      requestPortalRepublish: () => {
        throw new Error('publish offline');
      }
    });
    const res = await executeTeacherCommand(
      makeCmd('open_level_for_student', { studentId: 'us_exec_1', level: 'B2' }),
      ctx
    );
    assert.equal(res.ok, true);
    assert.match(res.message, /B2/);
    assert.match(res.message, /تحديث البيانات التالي/);
  });

  await check('US-E3: a failed unlock (bad level / unknown student) requests no republish', async () => {
    const republishCalls: string[] = [];
    const ctx = makeExecCtx({
      openCourseLevelForStudent: () => {},
      requestPortalRepublish: () => {
        republishCalls.push('republish');
      }
    });
    const badLevel = await executeTeacherCommand(
      makeCmd('open_level_for_student', { studentId: 'us_exec_1', level: 'A2' }) as never,
      ctx
    );
    assert.equal(badLevel.ok, false);
    const unknownStudent = await executeTeacherCommand(
      makeCmd('open_level_for_student', { studentId: 'us_exec_ghost', level: 'B1' }),
      ctx
    );
    assert.equal(unknownStudent.ok, false);
    assert.equal(republishCalls.length, 0);
  });

  console.log(`\n🎉 ALL MCP UNLOCK SYNC TESTS PASSED (${passed} checks)!`);
}

runUnlockSyncTests().catch((err) => {
  console.error('❌ MCP Unlock Sync Test Failed:', err);
  process.exit(1);
});
