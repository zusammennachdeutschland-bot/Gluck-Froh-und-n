/**
 * Fifth-pass fix batch (W3 — mirrors / portal, 2026-12-07): P7, P8, P9.
 *
 * P6 is pinned by the runner tests instead (grainYoutubeMirror.test.ts,
 * dailymotionMirror.test.ts, test_telegram_mirror.py) — the seed lives in
 * the .mjs/.py runners, not in app code.
 *
 * - P7: collectStudentSnapshotMirrorIds is per student (the auto-pass
 *   hook prefetches one read set per tokened student, the same set the
 *   one-shot publish reads — the old shared 60-read prefetch starved
 *   older recordings and the snapshot hash flip-flopped).
 * - P8: the snapshot publisher applies the same Grain public-access gate
 *   as the parent report — an unmirrored Grain link reaches parents ONLY
 *   when its share classification is 'public_access_verified'.
 * - P9: a removed mirror doc parses to null (retracted = no mirror for
 *   every app reader), and POST /api/teacher/recordings/:grainId/retract
 *   records the removal where the runners can see it.
 *
 * Run: tsx src/tests/fifthPassW3MirrorPortal.test.ts
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import expressApp, {
  setGooglePublicCertsCacheForTesting
} from '../api/expressApp';
import {
  getInMemoryAdminFirestore,
  resetAdminFirestoreForTesting,
  setAdminFirestoreOverrideForTesting
} from '../server/firebaseAdmin';
import {
  buildParentPortalSnapshotForStudent,
  collectStudentSnapshotMirrorIds,
  preloadParentPortalPublisherModules
} from '../services/parentPortalSnapshotPublisher';
await preloadParentPortalPublisherModules(); // Bundle E: grain/portal chunks on demand
import {
  parseRecordingMirrorDoc,
  type RecordingMirror
} from '../shared/recordingMirrors';
import type { Group, Lesson, Student } from '../types';

// Set test environment flag for the test runner
(globalThis as any).__TEST_ENV__ = true;

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');

let passed = 0;
function check(name: string, fn: () => void | Promise<void>): Promise<void> | void {
  const r = fn();
  if (r && typeof (r as Promise<void>).then === 'function') {
    return (r as Promise<void>).then(() => {
      passed += 1;
      console.log(`  ✓ ${name}`);
    });
  }
  passed += 1;
  console.log(`  ✓ ${name}`);
}

console.log('--- Running Fifth-Pass W3 Mirror/Portal Tests (P7, P8, P9) ---');

const GRAIN_P1 = 'https://grain.com/share/rec_p1_abc';
const GRAIN_P2 = 'https://grain.com/share/rec_p2_def';
const DM_P1 = 'https://www.dailymotion.com/video/k8testid';
const YT_PASTED = 'https://www.youtube.com/watch?v=CCCCCCCCCCC';

const makeStudent = (overrides?: Partial<Student>): Student =>
  ({
    id: 'stu_w3',
    name: 'Judy Test',
    groupId: 'grp_w3',
    status: 'active',
    ...overrides
  }) as Student;

const makeGroup = (overrides?: Partial<Group>): Group =>
  ({
    id: 'grp_w3',
    name: 'Kinda und Judy',
    grade: 'Grade 5',
    type: 'online',
    sessionCount: 4,
    startingSessionNumber: 1,
    paymentCycle: 'monthly',
    paymentModel: 'package',
    ...overrides
  }) as Group;

const makeLesson = (overrides: Partial<Lesson> & { id: string; date: string }): Lesson =>
  ({
    groupId: 'grp_w3',
    groupName: 'Kinda und Judy',
    title: 'Kinda und Judy Lektion',
    time: '09:00',
    durationMinutes: 60,
    type: 'online',
    status: 'completed',
    ...overrides
  }) as Lesson;

const grainLesson = (
  id: string,
  date: string,
  grainMeta: Record<string, unknown>,
  report: Record<string, unknown>
): Lesson =>
  makeLesson({ id, date, report: report as any, grainMeta: grainMeta as any });

const dmCompleteMirror = (id: string): RecordingMirror =>
  parseRecordingMirrorDoc(id, {
    providers: { dailymotion: { url: DM_P1, status: 'complete' } }
  })!;

// --- P7: per-student mirror-id collection ----------------------------------

check('P7: each student gets their OWN newest 20 ids, not the global newest 20', () => {
  const studentA = makeStudent({ id: 'stu_a', groupId: 'grp_a' });
  const studentB = makeStudent({ id: 'stu_b', groupId: 'grp_b' });
  const lessons: Lesson[] = [];
  for (let day = 1; day <= 30; day++) {
    const date = `2026-11-${String(day).padStart(2, '0')}`;
    const rid = `rec_a_11${String(day).padStart(2, '0')}`;
    lessons.push(
      makeLesson({
        id: `l-a-${day}`,
        date,
        groupId: 'grp_a',
        report: { recordingLink: `https://grain.com/share/${rid}` } as any,
        grainMeta: { recordingId: rid, recordingUrl: `https://grain.com/share/${rid}` } as any
      })
    );
    const ridB = `rec_b_11${String(day).padStart(2, '0')}`;
    lessons.push(
      makeLesson({
        id: `l-b-${day}`,
        date,
        groupId: 'grp_b',
        report: { recordingLink: `https://grain.com/share/${ridB}` } as any,
        grainMeta: { recordingId: ridB, recordingUrl: `https://grain.com/share/${ridB}` } as any
      })
    );
  }
  // 60 lessons total, newest-first global order interleaves A and B.
  // Under the OLD shared 60-read prefetch the auto-pass would read all
  // 60 ids at once (or starve); under the per-student rule each student
  // gets exactly their own 20 newest — including A's Nov 11 recording,
  // which a global cap over the 40 newest lessons would have dropped.
  const idsA = collectStudentSnapshotMirrorIds(studentA, lessons);
  assert.equal(idsA.length, 20, 'exactly 20 ids per student');
  assert.ok(idsA.every((id) => id.startsWith('rec_a_')), 'only student A ids');
  assert.ok(idsA.includes('rec_a_1111'), "A's 20th-newest (Nov 11) is included");
  assert.ok(!idsA.includes('rec_a_1110'), "A's 21st-newest (Nov 10) is out");
  assert.equal(idsA[0], 'rec_a_1130', 'newest first');

  const idsB = collectStudentSnapshotMirrorIds(studentB, lessons);
  assert.equal(idsB.length, 20);
  assert.ok(idsB.every((id) => id.startsWith('rec_b_')), 'only student B ids');
  assert.deepEqual(
    idsA.filter((id) => idsB.includes(id)),
    [],
    'the two students share no ids'
  );
});

check('P7: part 2 ids are collected for the same lesson', () => {
  const student = makeStudent();
  const lesson = makeLesson({
    id: 'l-parts',
    date: '2026-12-04',
    report: { recordingLink: GRAIN_P1, recordingLink2: GRAIN_P2 } as any,
    grainMeta: {
      recordingId: 'rec_p1',
      recordingUrl: GRAIN_P1,
      recordingIdPart2: 'rec_p2',
      recordingUrlPart2: GRAIN_P2
    } as any
  });
  const ids = collectStudentSnapshotMirrorIds(student, [lesson]);
  assert.deepEqual(ids, ['rec_p1', 'rec_p2']);
});

check('P7: cancelled lessons and lessons without a recording do not consume the 20 slots', () => {
  const student = makeStudent();
  const lessons: Lesson[] = [];
  for (let day = 1; day <= 5; day++) {
    lessons.push(
      makeLesson({
        id: `l-cancel-${day}`,
        date: `2026-12-${String(day).padStart(2, '0')}`,
        status: 'cancelled',
        report: { recordingLink: GRAIN_P1 } as any,
        grainMeta: { recordingId: `rec_cancel_${day}`, recordingUrl: GRAIN_P1 } as any
      })
    );
  }
  for (let day = 6; day <= 25; day++) {
    const rid = `rec_ok_${day}`;
    lessons.push(
      makeLesson({
        id: `l-ok-${day}`,
        date: `2026-12-${String(day).padStart(2, '0')}`,
        report: { recordingLink: `https://grain.com/share/${rid}` } as any,
        grainMeta: { recordingId: rid, recordingUrl: `https://grain.com/share/${rid}` } as any
      })
    );
  }
  const ids = collectStudentSnapshotMirrorIds(student, lessons);
  assert.equal(ids.length, 20, 'all 20 valid lessons are collected despite 5 newer cancelled ones');
  assert.ok(!ids.some((id) => id.startsWith('rec_cancel_')), 'cancelled ids never collected');
});

// --- P8: Grain public-access gate in the snapshot publisher ----------------

check('P8: an unmirrored Grain link with classification unknown is dropped', () => {
  const student = makeStudent();
  const group = makeGroup();
  const lesson = grainLesson(
    'l-p8-unknown',
    '2026-12-04',
    {
      recordingId: 'rec_p1',
      recordingUrl: GRAIN_P1,
      shareAccessClassification: 'unknown',
      matchingStatus: 'confirmed'
    },
    { recordingLink: GRAIN_P1 }
  );
  const snap = buildParentPortalSnapshotForStudent(student, group, [lesson], [group], []);
  assert.equal(snap.recordings?.length, 0, 'unknown share state is NOT parent-ready');
});

check('P8: an unmirrored Grain link with NO classification is dropped too', () => {
  const student = makeStudent();
  const group = makeGroup();
  const lesson = grainLesson(
    'l-p8-noclass',
    '2026-12-04',
    { recordingId: 'rec_p1', recordingUrl: GRAIN_P1, matchingStatus: 'confirmed' },
    { recordingLink: GRAIN_P1 }
  );
  const snap = buildParentPortalSnapshotForStudent(student, group, [lesson], [group], []);
  assert.equal(snap.recordings?.length, 0, 'missing classification reads unknown, never assumed public');
});

check('P8: a verified-public Grain link is published with the Grain URL', () => {
  const student = makeStudent();
  const group = makeGroup();
  const lesson = grainLesson(
    'l-p8-public',
    '2026-12-04',
    {
      recordingId: 'rec_p1',
      recordingUrl: GRAIN_P1,
      shareAccessClassification: 'public_access_verified',
      matchingStatus: 'confirmed'
    },
    { recordingLink: GRAIN_P1 }
  );
  const snap = buildParentPortalSnapshotForStudent(student, group, [lesson], [group], []);
  assert.equal(snap.recordings?.length, 1);
  assert.equal(snap.recordings?.[0]?.url, GRAIN_P1);
});

check('P8: a complete mirror bypasses the gate even for an unknown Grain link', () => {
  const student = makeStudent();
  const group = makeGroup();
  const lesson = grainLesson(
    'l-p8-mirror',
    '2026-12-04',
    {
      recordingId: 'rec_p1',
      recordingUrl: GRAIN_P1,
      shareAccessClassification: 'unknown',
      matchingStatus: 'confirmed'
    },
    { recordingLink: GRAIN_P1 }
  );
  const mirrors = new Map<string, RecordingMirror>([['rec_p1', dmCompleteMirror('rec_p1')]]);
  const snap = buildParentPortalSnapshotForStudent(student, group, [lesson], [group], [], undefined, mirrors);
  assert.equal(snap.recordings?.length, 1);
  assert.equal(snap.recordings?.[0]?.url, DM_P1, 'provider URL is parent-accessible without any Grain login');
});

check('P8: a teacher-pasted non-Grain link is untouched by the gate', () => {
  const student = makeStudent();
  const group = makeGroup();
  const lesson = grainLesson(
    'l-p8-pasted',
    '2026-12-04',
    { recordingId: 'rec_p1', recordingUrl: GRAIN_P1, matchingStatus: 'confirmed' },
    { recordingLink: YT_PASTED }
  );
  const snap = buildParentPortalSnapshotForStudent(student, group, [lesson], [group], []);
  assert.equal(snap.recordings?.length, 1);
  assert.equal(snap.recordings?.[0]?.url, YT_PASTED);
});

check('P8: part 2 is gated independently of part 1', () => {
  const student = makeStudent();
  const group = makeGroup();
  const lesson = grainLesson(
    'l-p8-parts',
    '2026-12-04',
    {
      recordingId: 'rec_p1',
      recordingUrl: GRAIN_P1,
      shareAccessClassification: 'unknown',
      recordingIdPart2: 'rec_p2',
      recordingUrlPart2: GRAIN_P2,
      shareAccessClassificationPart2: 'public_access_verified',
      matchingStatus: 'confirmed'
    },
    { recordingLink: GRAIN_P1, recordingLink2: GRAIN_P2 }
  );
  const snap = buildParentPortalSnapshotForStudent(student, group, [lesson], [group], []);
  assert.equal(snap.recordings?.length, 1, 'only the verified-public part 2 survives');
  assert.equal(snap.recordings?.[0]?.grainRecordingId, 'rec_p2');
  assert.equal(snap.recordings?.[0]?.url, GRAIN_P2);
});

// --- P9: removed mirror docs parse to null ---------------------------------

check('P9: a removed mirror doc parses to null (retracted = no mirror)', () => {
  assert.equal(
    parseRecordingMirrorDoc('rec_p1', {
      removed: true,
      providers: {
        youtube: {
          videoId: 'AAAAAAAAAAA',
          url: 'https://www.youtube.com/watch?v=AAAAAAAAAAA',
          status: 'complete'
        }
      }
    }),
    null,
    'every app reader must stop resolving a retracted mirror'
  );
  assert.equal(
    parseRecordingMirrorDoc('rec_p1', {
      removed: false,
      providers: {
        youtube: {
          videoId: 'AAAAAAAAAAA',
          url: 'https://www.youtube.com/watch?v=AAAAAAAAAAA',
          status: 'complete'
        }
      }
    })?.grainRecordingId,
    'rec_p1',
    'removed:false is a normal doc'
  );
  assert.equal(
    parseRecordingMirrorDoc('rec_p1', {
      providers: {
        youtube: {
          videoId: 'AAAAAAAAAAA',
          url: 'https://www.youtube.com/watch?v=AAAAAAAAAAA',
          status: 'complete'
        }
      }
    })?.grainRecordingId,
    'rec_p1',
    'docs without the flag are unchanged'
  );
});

// --- P9: retract endpoint ----------------------------------------------------
// Forged teacher Bearer token (same pattern as portalPaymentNotice.test.ts).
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

async function runRetractEndpointTests() {
  const server = expressApp.listen(0);
  const address = server.address() as any;
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const inMemDb = getInMemoryAdminFirestore();
  resetAdminFirestoreForTesting();
  setAdminFirestoreOverrideForTesting(inMemDb as any);

  const teacherToken = makeTestBearerToken('teacher_1');
  const otherToken = makeTestBearerToken('teacher_2');

  const post = async (grainId: string, body: unknown, token?: string) => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${baseUrl}/api/teacher/recordings/${encodeURIComponent(grainId)}/retract`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body)
    });
    return { status: res.status, json: (await res.json()) as any };
  };
  const readDoc = async (grainId: string) => {
    const snap = await inMemDb.collection('recording_mirrors').doc(grainId).get();
    return snap.exists ? (snap.data() as any) : null;
  };

  try {
    await check('P9 endpoint: 401 without a Bearer token', async () => {
      const r = await post('rec_x', { removed: true });
      assert.equal(r.status, 401);
      assert.equal(r.json.success, false);
    });

    await check('P9 endpoint: 400 when removed is not a boolean', async () => {
      const r = await post('rec_x', { removed: 'yes' }, teacherToken);
      assert.equal(r.status, 400);
      assert.equal(r.json.success, false);
    });

    await check('P9 endpoint: creates the doc when missing (stops a later upload)', async () => {
      const r = await post(
        'rec_new',
        { removed: true, title: 'Freitag - 09:00 - Kinda und Judy', startDatetime: '2026-12-04T09:00:00Z' },
        teacherToken
      );
      assert.equal(r.status, 200);
      assert.equal(r.json.success, true);
      assert.equal(r.json.removed, true);
      const doc = await readDoc('rec_new');
      assert.equal(doc?.removed, true);
      assert.equal(doc?.ownerUid, 'teacher_1');
      assert.equal(doc?.title, 'Freitag - 09:00 - Kinda und Judy');
      assert.equal(doc?.startDatetime, '2026-12-04T09:00:00.000Z'); // Round31 canonical ISO
    });

    await check('P9 endpoint: sets removed on an existing doc, preserving providers', async () => {
      await inMemDb.collection('recording_mirrors').doc('rec_keep').set({
        grainRecordingId: 'rec_keep',
        ownerUid: 'teacher_1',
        removed: false,
        providers: { youtube: { videoId: 'AAAAAAAAAAA', status: 'complete' } }
      });
      const r = await post('rec_keep', { removed: true }, teacherToken);
      assert.equal(r.status, 200);
      const doc = await readDoc('rec_keep');
      assert.equal(doc?.removed, true);
      assert.equal(doc?.providers?.youtube?.videoId, 'AAAAAAAAAAA', 'provider entry survives — the runner deletes the video, not the record');
    });

    await check("P9 endpoint: 403 for another teacher's doc", async () => {
      await inMemDb.collection('recording_mirrors').doc('rec_other').set({
        grainRecordingId: 'rec_other',
        ownerUid: 'teacher_2',
        removed: false
      });
      const r = await post('rec_other', { removed: true }, teacherToken);
      assert.equal(r.status, 403);
      const doc = await readDoc('rec_other');
      assert.equal(doc?.removed, false, 'doc unchanged');
    });

    await check('P9 endpoint: removed:false clears the flag (restore path)', async () => {
      await inMemDb.collection('recording_mirrors').doc('rec_restore').set({
        grainRecordingId: 'rec_restore',
        ownerUid: 'teacher_1',
        removed: true,
        removedAt: '2026-12-07T10:00:00.000Z'
      });
      const r = await post('rec_restore', { removed: false }, teacherToken);
      assert.equal(r.status, 200);
      assert.equal(r.json.removed, false);
      const doc = await readDoc('rec_restore');
      assert.equal(doc?.removed, false);
    });

    await check('P9 endpoint: a doc without ownerUid is claimable by the caller', async () => {
      // Telegram-only docs carry no ownerUid (the TG seed writes none).
      await inMemDb.collection('recording_mirrors').doc('rec_tg').set({
        grainRecordingId: 'rec_tg',
        providers: { telegram: { status: 'complete', channelId: -1001, messageId: 7 } }
      });
      const r = await post('rec_tg', { removed: true }, otherToken);
      assert.equal(r.status, 200);
      const doc = await readDoc('rec_tg');
      assert.equal(doc?.removed, true);
      assert.equal(doc?.ownerUid, 'teacher_2');
    });
  } finally {
    server.close();
  }
}

// --- P9: library-view wiring (source pins) -----------------------------------

check('P9: Grain library delete calls setRecordingMirrorRemoved', () => {
  const lib = read('src/components/GrainRecordingsLibraryView.tsx');
  assert.ok(lib.includes('setRecordingMirrorRemoved'), 'library view imports the retract helper');
  assert.ok(
    lib.includes('setRecordingMirrorRemoved(seg.recordingId, true'),
    'delete confirms retract the mirrors for every segment'
  );
  assert.ok(
    lib.includes('setRecordingMirrorRemoved(id, false)'),
    'restore clears the flag so a restored recording can be mirrored again'
  );
  const service = read('src/shared/parentPortalService.ts');
  assert.ok(
    service.includes('export') && service.includes('setRecordingMirrorRemoved'),
    'parentPortalService exports setRecordingMirrorRemoved'
  );
  assert.ok(
    service.includes('/api/teacher/recordings/') && service.includes('/retract'),
    'the helper hits the retract endpoint'
  );
});

await runRetractEndpointTests();

console.log(`\n=== Fifth-Pass W3 Mirror/Portal Tests Passed: ${passed} checks ===`);
