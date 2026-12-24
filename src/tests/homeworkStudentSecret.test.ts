import assert from 'node:assert/strict';
import expressApp, {
  resetHomeworkStoresForTesting,
  toPublicAssignmentDto,
  portalStudentHomeworkSecret
} from '../api/expressApp';
import {
  buildHomeworkShareUrl,
  buildHomeworkShareUrlForStudent,
  createHomeworkStudentSecret,
  ensureHomeworkStudentSecrets,
  validateHomeworkSubmissionIdentity
} from '../shared/homeworkStorageSync';
import { sanitizeShortLinkAssignmentSnapshot } from '../shared/shortLinkSanitizer';
import {
  isBuiltinLernstudioSetId,
  mergeMissingDefaultSets
} from '../shared/defaultLernstudioSetsLoader';
import { getInMemoryAdminFirestore } from '../server/firebaseAdmin';

(globalThis as any).__TEST_ENV__ = true;

const SECRET_A = 'a'.repeat(32);
const SECRET_B = 'b'.repeat(32);

function groupHw(overrides: any = {}): any {
  return {
    id: 'hw_secret_1',
    ownerUid: 'teacher_secret_uid',
    title: 'Secret Group HW',
    createdAt: new Date().toISOString(),
    isActive: true,
    audienceMode: 'group',
    groupId: 'grp_secret',
    groupName: 'Secret Group',
    assignedStudents: [
      { id: 'st_a', name: 'Ahmed', groupId: 'grp_secret', secret: SECRET_A },
      { id: 'st_b', name: 'Sara', groupId: 'grp_secret', secret: SECRET_B },
      { id: 'st_revoked', name: 'Omar', groupId: 'grp_secret', secretRevoked: true }
    ],
    ...overrides
  };
}

async function run() {
  console.log('HOMEWORK PER-STUDENT SECRET + LAZY CURRICULUM LOADER TESTS');

  // --- minting rules ---
  const legacy = groupHw({
    assignedStudents: [{ id: 'st_a', name: 'Ahmed' }, { id: 'st_b', name: 'Sara' }]
  });
  const legacyUnchanged = ensureHomeworkStudentSecrets(legacy, { mintForNewAssignment: false });
  assert.equal(legacyUnchanged, legacy, 'legacy roster untouched when not minting');
  assert.ok(!legacyUnchanged.assignedStudents[0].secret);

  const minted = ensureHomeworkStudentSecrets(legacy, { mintForNewAssignment: true });
  assert.ok(minted.assignedStudents[0].secret, 'new assignment mints secret');
  assert.notEqual(
    minted.assignedStudents[0].secret,
    minted.assignedStudents[1].secret,
    'secrets differ per student'
  );
  assert.match(createHomeworkStudentSecret(), /^[0-9a-f]{32}$/);

  const partiallySecreted = groupHw({
    assignedStudents: [
      { id: 'st_a', name: 'Ahmed', secret: SECRET_A },
      { id: 'st_new', name: 'New Kid' },
      { id: 'st_revoked', name: 'Omar', secretRevoked: true }
    ]
  });
  const topped = ensureHomeworkStudentSecrets(partiallySecreted, { mintForNewAssignment: false });
  assert.equal(topped.assignedStudents[0].secret, SECRET_A, 'existing secret kept');
  assert.ok(topped.assignedStudents[1].secret, 'late joiner to secreted roster mints');
  assert.ok(!topped.assignedStudents[2].secret, 'revoked entry never re-minted');
  console.log('✅ minting: new-only, late joiner, revoked never re-minted, legacy untouched');

  // --- links ---
  const hw = groupHw({ shortId: 'AbC123', shareToken: 'tok123' });
  const personal = buildHomeworkShareUrlForStudent(hw, 'st_a', 'https://glueck.example.com');
  const personalUrl = new URL(personal);
  assert.equal(personalUrl.searchParams.get('sid'), 'st_a');
  assert.equal(personalUrl.searchParams.get('sk'), SECRET_A);
  const generic = buildHomeworkShareUrl(hw, 'https://glueck.example.com');
  assert.ok(!generic.includes(SECRET_A), 'generic link carries no secret');
  assert.ok(!generic.includes('sk='), 'generic link has no sk param');
  const revokedLink = buildHomeworkShareUrlForStudent(hw, 'st_revoked', 'https://glueck.example.com');
  assert.ok(!revokedLink.includes('sk='), 'revoked student gets no secret link');
  console.log('✅ links: personal carries sid/sk, generic + revoked do not');

  // --- public surfaces never leak secret values ---
  const dto = toPublicAssignmentDto(hw);
  const dtoJson = JSON.stringify(dto);
  assert.ok(!dtoJson.includes(SECRET_A) && !dtoJson.includes(SECRET_B), 'DTO has no secret values');
  const dtoA = dto.assignedStudents.find((s: any) => s.id === 'st_a');
  assert.equal(dtoA.requiresSecret, true);
  const dtoRevoked = dto.assignedStudents.find((s: any) => s.id === 'st_revoked');
  assert.equal(dtoRevoked.secretRevoked, true);

  const snapshot = sanitizeShortLinkAssignmentSnapshot(hw, 'teacher_secret_uid');
  const snapJson = JSON.stringify(snapshot);
  assert.ok(!snapJson.includes(SECRET_A), 'short-link snapshot has no secret values');
  assert.equal(
    (snapshot.assignedStudents as any[]).find((s) => s.id === 'st_a').requiresSecret,
    true
  );
  console.log('✅ DTO + short-link snapshot expose requiresSecret boolean only');

  // --- portal secret: own child only ---
  assert.equal(portalStudentHomeworkSecret(hw, 'st_a'), SECRET_A);
  assert.equal(portalStudentHomeworkSecret(hw, 'st_revoked'), null);
  assert.equal(portalStudentHomeworkSecret(hw, 'st_unknown'), null);
  console.log('✅ portal secret resolves own student, null for revoked/unknown');

  // --- client identity validation ---
  const sub = (extra: any = {}) => ({
    assignmentId: hw.id,
    studentId: 'st_a',
    studentName: 'Ahmed',
    ...extra
  });
  assert.equal(
    validateHomeworkSubmissionIdentity(hw, sub(), { requireStudentSecret: true }).valid,
    false,
    'missing secret rejected client-side'
  );
  assert.equal(
    validateHomeworkSubmissionIdentity(hw, sub({ studentSecret: 'wrong' }), {
      requireStudentSecret: true
    }).valid,
    false,
    'wrong secret rejected client-side'
  );
  assert.equal(
    validateHomeworkSubmissionIdentity(hw, sub({ studentSecret: SECRET_A }), {
      requireStudentSecret: true
    }).valid,
    true,
    'correct secret accepted client-side'
  );
  // Teacher ingestion of server-pulled submissions (no secret stored
  // server-side) must not be blocked: enforcement is opt-in.
  assert.equal(validateHomeworkSubmissionIdentity(hw, sub()).valid, true);
  assert.equal(
    validateHomeworkSubmissionIdentity(
      hw,
      { assignmentId: hw.id, studentId: 'st_revoked', studentName: 'Omar', studentSecret: SECRET_A },
      { requireStudentSecret: true }
    ).valid,
    false,
    'revoked student rejected even with a secret'
  );
  const legacyHw = groupHw({
    assignedStudents: [{ id: 'st_a', name: 'Ahmed' }]
  });
  assert.equal(
    validateHomeworkSubmissionIdentity(legacyHw, sub(), { requireStudentSecret: true }).valid,
    true,
    'legacy secret-less roster still accepts (old links)'
  );
  console.log('✅ client validation: exact match, opt-in enforcement, revoked, legacy');

  // --- server submission enforcement ---
  const server = expressApp.listen(0);
  const baseUrl = `http://127.0.0.1:${(server.address() as any).port}`;
  const inMemDb = getInMemoryAdminFirestore();
  try {
    resetHomeworkStoresForTesting();
    const { shareToken: _omit, shortId: _omit2, ...serverHw } = hw;
    await inMemDb.collection('homework_assignments').doc(hw.id).set(serverHw);
    await inMemDb
      .collection('homework_assignments')
      .doc('hw_legacy_1')
      .set({ ...legacyHw, id: 'hw_legacy_1' });

    const submit = async (body: any) => {
      const res = await fetch(`${baseUrl}/api/homework/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      return { status: res.status, data: (await res.json().catch(() => ({}))) as any };
    };
    const base = {
      assignmentId: hw.id,
      studentId: 'st_a',
      studentName: 'Ahmed',
      attemptNumber: 1,
      status: 'completed',
      startedAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
      responses: [],
      totalQuestions: 0,
      correctAnswersCount: 0,
      scorePercentage: 0
    };

    let r = await submit({ ...base, id: 'sub_no_secret' });
    assert.equal(r.status, 403, 'server rejects missing secret');
    r = await submit({ ...base, id: 'sub_wrong_secret', studentSecret: SECRET_B });
    assert.equal(r.status, 403, "server rejects classmate's secret (impersonation)");
    r = await submit({ ...base, id: 'sub_ok_secret', studentSecret: SECRET_A });
    assert.equal(r.status, 200, 'server accepts correct secret');
    assert.ok(
      !JSON.stringify(r.data).includes(SECRET_A),
      'secret not echoed/stored on submission'
    );
    r = await submit({
      ...base,
      id: 'sub_revoked',
      studentId: 'st_revoked',
      studentName: 'Omar',
      studentSecret: SECRET_A
    });
    assert.equal(r.status, 403, 'server rejects revoked (archived) student');
    r = await submit({ ...base, id: 'sub_legacy', assignmentId: 'hw_legacy_1' });
    assert.equal(r.status, 200, 'legacy secret-less assignment still accepts old link');
    console.log('✅ server: missing/wrong/classmate/revoked 403, correct + legacy 200');
  } finally {
    server.close();
  }

  // --- lazy curriculum loader helpers ---
  assert.equal(isBuiltinLernstudioSetId('curric_grammar_1'), true);
  assert.equal(isBuiltinLernstudioSetId('set_def_1'), true);
  assert.equal(isBuiltinLernstudioSetId('custom_1'), false);
  const merged = mergeMissingDefaultSets(
    [{ id: 'curric_1', title: 'Edited' }, { id: 'custom_1' }],
    [{ id: 'curric_1', title: 'Pristine' }, { id: 'curric_2' }, { id: 'curric_3' }],
    new Set(['curric_3'])
  );
  assert.deepEqual(
    merged.map((s) => s.id),
    ['curric_1', 'custom_1', 'curric_2'],
    'merge appends missing defaults, keeps edits, skips purged'
  );
  assert.equal((merged[0] as any).title, 'Edited');
  console.log('✅ lazy loader helpers: prefix ids + merge semantics');

  console.log('🎉 ALL HOMEWORK STUDENT SECRET TESTS PASSED');
  process.exit(0);
}

run().catch((err) => {
  console.error('Homework student secret tests failed:', err);
  process.exit(1);
});
