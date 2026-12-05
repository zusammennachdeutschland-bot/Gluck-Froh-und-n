/**
 * Grain -> YouTube recording mirrors (2026-12-05).
 *
 * Pure-function + fixture tests for the mirror swap:
 *  - the shared resolver (portal snapshot, parent report, multi-lesson
 *    report all use the same rule),
 *  - the snapshot publisher's recordings swap (incl. part 2 + fallback),
 *  - the multi-lesson report builder's swap,
 *  - the one-shot Firestore lookup (fake reader — never touches Firestore),
 *  - the recordings-page per-segment status,
 *  - the firestore.rules block for recording_mirrors,
 *  - source pins for the wiring (modal, library view, republish trigger).
 *
 * Status rule (W1, 2026-12-05): ONLY status === 'complete' counts as a
 * mirror. The script writes 'uploaded' right after the insert and
 * upgrades to 'complete' only after processing AND playlisting succeed,
 * so 'uploaded' must still resolve to the Grain URL.
 *
 * Run: tsx src/tests/grainYoutubeMirrorApp.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildParentPortalSnapshotForStudent } from '../services/parentPortalSnapshotPublisher';
import { buildMultiLessonParentReportData } from '../services/grainService';
import {
  collectLessonGrainRecordingIds,
  getLessonSnapshotRecordingGrainId,
  getRecordingYoutubeStatus,
  hasAnyRecordingMirror,
  isCompleteRecordingMirror,
  loadRecordingMirrors,
  resolveRecordingUrlWithMirror,
  type RecordingMirror
} from '../shared/recordingMirrors';
import type { Group, Lesson, Student } from '../types';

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

console.log('--- Running Grain -> YouTube Mirror Unit Tests ---');

const GRAIN_P1 = 'https://grain.com/share/rec_p1_abc';
const GRAIN_P2 = 'https://grain.com/share/rec_p2_def';
const YT_P1 = 'https://www.youtube.com/watch?v=AAAAAAAAAAA';
const YT_P2 = 'https://www.youtube.com/watch?v=BBBBBBBBBBB';

const completeMirror = (id: string, url: string): RecordingMirror => ({
  grainRecordingId: id,
  youtubeVideoId: url.split('v=')[1] || '',
  youtubeUrl: url,
  status: 'complete'
});

const mirrorsP1 = new Map<string, RecordingMirror>([
  ['rec_p1', completeMirror('rec_p1', YT_P1)]
]);
const mirrorsBoth = new Map<string, RecordingMirror>([
  ['rec_p1', completeMirror('rec_p1', YT_P1)],
  ['rec_p2', completeMirror('rec_p2', YT_P2)]
]);

// --- 1. Completeness: ONLY status === 'complete' ---------------------------
check('only status complete counts as a mirror', () => {
  assert.equal(isCompleteRecordingMirror(completeMirror('rec_p1', YT_P1)), true);
  assert.equal(
    isCompleteRecordingMirror({ grainRecordingId: 'rec_p1', youtubeUrl: YT_P1, status: 'uploaded' }),
    false,
    "'uploaded' is NOT complete (processing/playlisting may still be pending)"
  );
  assert.equal(
    isCompleteRecordingMirror({ grainRecordingId: 'rec_p1', youtubeUrl: YT_P1, status: 'processing' }),
    false
  );
  assert.equal(
    isCompleteRecordingMirror({ grainRecordingId: 'rec_p1', youtubeUrl: YT_P1, status: 'failed' }),
    false
  );
  assert.equal(
    isCompleteRecordingMirror({ grainRecordingId: 'rec_p1', youtubeUrl: YT_P1 }),
    false,
    'missing status is NOT complete'
  );
  assert.equal(
    isCompleteRecordingMirror({ grainRecordingId: 'rec_p1', youtubeUrl: 'https://example.com/x', status: 'complete' }),
    false,
    'a complete mirror still needs a real YouTube URL'
  );
  assert.equal(isCompleteRecordingMirror(null), false);
  assert.equal(isCompleteRecordingMirror({ grainRecordingId: 'rec_p1', status: 'complete' }), false);
});

// --- 2. Pure resolver ------------------------------------------------------
check('complete mirror swaps the Grain URL for YouTube (part 1)', () => {
  assert.equal(
    resolveRecordingUrlWithMirror({
      currentUrl: GRAIN_P1,
      grainRecordingUrl: GRAIN_P1,
      grainRecordingId: 'rec_p1',
      mirrors: mirrorsP1
    }),
    YT_P1
  );
});

check('complete mirror swaps part 2', () => {
  assert.equal(
    resolveRecordingUrlWithMirror({
      currentUrl: GRAIN_P2,
      grainRecordingUrl: GRAIN_P2,
      grainRecordingId: 'rec_p2',
      mirrors: mirrorsBoth
    }),
    YT_P2
  );
});

check("'uploaded' mirror resolves to the Grain URL (W1 status pin)", () => {
  const uploaded = new Map<string, RecordingMirror>([
    ['rec_p1', { grainRecordingId: 'rec_p1', youtubeUrl: YT_P1, status: 'uploaded' }]
  ]);
  assert.equal(
    resolveRecordingUrlWithMirror({
      currentUrl: GRAIN_P1,
      grainRecordingUrl: GRAIN_P1,
      grainRecordingId: 'rec_p1',
      mirrors: uploaded
    }),
    GRAIN_P1,
    'an uploaded-but-not-processed video must never replace the Grain link'
  );
});

check('no mirror -> Grain fallback; other statuses -> Grain fallback', () => {
  const noMirror = new Map<string, RecordingMirror>();
  const args = {
    currentUrl: GRAIN_P1,
    grainRecordingUrl: GRAIN_P1,
    grainRecordingId: 'rec_p1'
  };
  assert.equal(resolveRecordingUrlWithMirror({ ...args, mirrors: noMirror }), GRAIN_P1);
  assert.equal(resolveRecordingUrlWithMirror({ ...args, mirrors: undefined }), GRAIN_P1);
  for (const status of ['processing', 'failed']) {
    const m = new Map<string, RecordingMirror>([
      ['rec_p1', { grainRecordingId: 'rec_p1', youtubeUrl: YT_P1, status }]
    ]);
    assert.equal(
      resolveRecordingUrlWithMirror({ ...args, mirrors: m }),
      GRAIN_P1,
      `status '${status}' must fall back to Grain`
    );
  }
});

check('a teacher-pasted YouTube link is never overwritten', () => {
  const pasted = 'https://www.youtube.com/watch?v=CCCCCCCCCCC';
  assert.equal(
    resolveRecordingUrlWithMirror({
      currentUrl: pasted,
      grainRecordingUrl: GRAIN_P1,
      grainRecordingId: 'rec_p1',
      mirrors: mirrorsP1
    }),
    pasted
  );
});

check('a different Grain URL pasted into the slot is never swapped', () => {
  const otherGrain = 'https://grain.com/share/rec_other_xyz';
  assert.equal(
    resolveRecordingUrlWithMirror({
      currentUrl: otherGrain,
      grainRecordingUrl: GRAIN_P1,
      grainRecordingId: 'rec_p1',
      mirrors: mirrorsP1
    }),
    otherGrain,
    'the mirror belongs to the slot recording id, not to any Grain URL'
  );
});

check('missing grain id / empty URL fall back safely', () => {
  assert.equal(
    resolveRecordingUrlWithMirror({
      currentUrl: GRAIN_P1,
      grainRecordingUrl: GRAIN_P1,
      grainRecordingId: '',
      mirrors: mirrorsP1
    }),
    GRAIN_P1
  );
  assert.equal(
    resolveRecordingUrlWithMirror({
      currentUrl: '',
      grainRecordingUrl: GRAIN_P1,
      grainRecordingId: 'rec_p1',
      mirrors: mirrorsP1
    }),
    ''
  );
});

// --- 3. Slot / id resolution ------------------------------------------------
check('snapshot slot id follows publisher precedence (report1 > report2 > lesson1)', () => {
  const base = {
    report: { recordingLink: GRAIN_P1, recordingLink2: GRAIN_P2 },
    recordingLink: GRAIN_P1,
    grainMeta: {
      recordingId: 'rec_p1',
      recordingUrl: GRAIN_P1,
      recordingIdPart2: 'rec_p2',
      recordingUrlPart2: GRAIN_P2
    }
  };
  assert.deepEqual(getLessonSnapshotRecordingGrainId(base), {
    grainRecordingId: 'rec_p1',
    grainRecordingUrl: GRAIN_P1,
    slot: 'part1'
  });
  assert.deepEqual(
    getLessonSnapshotRecordingGrainId({ ...base, report: { recordingLink: '', recordingLink2: GRAIN_P2 } }),
    { grainRecordingId: 'rec_p2', grainRecordingUrl: GRAIN_P2, slot: 'part2' }
  );
  assert.deepEqual(
    getLessonSnapshotRecordingGrainId({
      report: {},
      recordingLink: GRAIN_P1,
      grainMeta: { recordingId: 'rec_p1', recordingUrl: GRAIN_P1 }
    }),
    { grainRecordingId: 'rec_p1', grainRecordingUrl: GRAIN_P1, slot: 'part1' }
  );
  assert.equal(
    getLessonSnapshotRecordingGrainId({
      report: { recordingLink: GRAIN_P1 },
      grainMeta: { recordingUrl: GRAIN_P1 }
    }),
    null,
    'no stored id -> no swap possible'
  );
  assert.equal(getLessonSnapshotRecordingGrainId({ report: {}, grainMeta: {} }), null);
  assert.equal(getLessonSnapshotRecordingGrainId(null), null);
});

check('id collection dedupes and caps', () => {
  const lesson = {
    report: { recordingLink: GRAIN_P1 },
    grainMeta: { recordingId: 'rec_p1', recordingUrl: GRAIN_P1 }
  };
  assert.deepEqual(collectLessonGrainRecordingIds([lesson, lesson, lesson]), ['rec_p1']);
  assert.deepEqual(collectLessonGrainRecordingIds([lesson], 0), []);
  assert.deepEqual(collectLessonGrainRecordingIds([]), []);
});

// --- 4. One-shot lookup (fake reader — never touches Firestore) -------------
await check('loadRecordingMirrors returns only complete mirrors', async () => {
  const seen: string[] = [];
  const found = await loadRecordingMirrors(['rec_p1', 'rec_p2', 'rec_missing'], async (id) => {
    seen.push(id);
    if (id === 'rec_p1') return { youtubeUrl: YT_P1, status: 'complete', ownerUid: 'u1' };
    if (id === 'rec_p2') return { youtubeUrl: YT_P2, status: 'uploaded', ownerUid: 'u1' };
    return null;
  });
  assert.deepEqual(seen, ['rec_p1', 'rec_p2', 'rec_missing']);
  assert.equal(found.size, 1, 'uploaded + missing docs are not mirrors');
  assert.equal(found.get('rec_p1')?.youtubeUrl, YT_P1);
});

await check('loadRecordingMirrors tolerates reader errors and dedupes ids', async () => {
  const found = await loadRecordingMirrors(['rec_p1', 'rec_p1', 'rec_boom'], async (id) => {
    if (id === 'rec_boom') throw new Error('permission-denied');
    return { youtubeUrl: YT_P1, status: 'complete' };
  });
  assert.equal(found.size, 1);
  assert.equal(found.get('rec_p1')?.youtubeUrl, YT_P1);
  assert.deepEqual(await loadRecordingMirrors([]), new Map());
});

await check('hasAnyRecordingMirror is true only for a complete mirror', async () => {
  assert.equal(
    await hasAnyRecordingMirror(['rec_p1'], async () => ({ youtubeUrl: YT_P1, status: 'complete' })),
    true
  );
  assert.equal(
    await hasAnyRecordingMirror(['rec_p1'], async () => ({ youtubeUrl: YT_P1, status: 'uploaded' })),
    false
  );
  assert.equal(await hasAnyRecordingMirror(['rec_x'], async () => null), false);
  assert.equal(
    await hasAnyRecordingMirror(['rec_x'], async () => {
      throw new Error('offline');
    }),
    false
  );
});

// --- 5. Library-page segment status -----------------------------------------
check('segment YouTube status: uploaded vs pending', () => {
  assert.deepEqual(getRecordingYoutubeStatus('rec_p1', mirrorsP1), {
    status: 'uploaded',
    youtubeUrl: YT_P1
  });
  assert.deepEqual(getRecordingYoutubeStatus('rec_p2', mirrorsP1), {
    status: 'pending',
    youtubeUrl: null
  });
  assert.deepEqual(getRecordingYoutubeStatus('', mirrorsP1), { status: 'pending', youtubeUrl: null });
  assert.deepEqual(getRecordingYoutubeStatus('rec_p1', null), { status: 'pending', youtubeUrl: null });
  const uploadedOnly = new Map<string, RecordingMirror>([
    ['rec_p1', { grainRecordingId: 'rec_p1', youtubeUrl: YT_P1, status: 'uploaded' }]
  ]);
  assert.deepEqual(getRecordingYoutubeStatus('rec_p1', uploadedOnly), {
    status: 'pending',
    youtubeUrl: null
  });
});

// --- 6. Snapshot publisher swap ----------------------------------------------
const makeStudent = (overrides?: Partial<Student>): Student =>
  ({
    id: 'stu_mirror',
    name: 'Judy Test',
    groupId: 'grp_mirror',
    status: 'active',
    ...overrides
  }) as Student;

const makeGroup = (overrides?: Partial<Group>): Group =>
  ({
    id: 'grp_mirror',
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
    groupId: 'grp_mirror',
    groupName: 'Kinda und Judy',
    title: 'Kinda und Judy Lektion',
    time: '09:00',
    durationMinutes: 60,
    type: 'online',
    status: 'completed',
    ...overrides
  }) as Lesson;

check('snapshot swaps a mirrored recording to YouTube, Grain otherwise', () => {
  const student = makeStudent();
  const group = makeGroup();
  const lesson = makeLesson({
    id: 'l-mirror-1',
    date: '2026-12-04',
    report: { recordingLink: GRAIN_P1 } as any,
    grainMeta: {
      recordingId: 'rec_p1',
      recordingUrl: GRAIN_P1,
      recordingTitle: 'Freitag - 09:00 - Kinda und Judy',
      startTimestamp: '2026-12-04T09:00:00',
      durationMinutes: 40,
      matchingStatus: 'confirmed'
    } as any
  });
  const withMirror = buildParentPortalSnapshotForStudent(
    student,
    group,
    [lesson],
    [group],
    [],
    undefined,
    mirrorsP1
  );
  assert.equal(withMirror.recordings?.length, 1);
  assert.equal(withMirror.recordings?.[0]?.url, YT_P1);

  const withoutMirror = buildParentPortalSnapshotForStudent(student, group, [lesson], [group], []);
  assert.equal(withoutMirror.recordings?.length, 1);
  assert.equal(withoutMirror.recordings?.[0]?.url, GRAIN_P1, 'no map -> Grain fallback');
});

check('snapshot swaps part 2 when only part 2 is linked', () => {
  const student = makeStudent();
  const group = makeGroup();
  const lesson = makeLesson({
    id: 'l-mirror-2',
    date: '2026-12-04',
    report: { recordingLink2: GRAIN_P2 } as any,
    grainMeta: {
      recordingIdPart2: 'rec_p2',
      recordingUrlPart2: GRAIN_P2,
      recordingTitlePart2: 'Freitag - 09:00 - Kinda und Judy (2)',
      startTimestampPart2: '2026-12-04T09:40:00',
      durationMinutesPart2: 20,
      matchingStatus: 'confirmed'
    } as any
  });
  const snap = buildParentPortalSnapshotForStudent(
    student,
    group,
    [lesson],
    [group],
    [],
    undefined,
    mirrorsBoth
  );
  assert.equal(snap.recordings?.length, 1);
  assert.equal(snap.recordings?.[0]?.url, YT_P2);
});

check('snapshot keeps a teacher-pasted YouTube link and never shows a cancelled recording', () => {
  const student = makeStudent();
  const group = makeGroup();
  const pasted = 'https://www.youtube.com/watch?v=CCCCCCCCCCC';
  const lesson = makeLesson({
    id: 'l-mirror-3',
    date: '2026-12-04',
    report: { recordingLink: pasted } as any,
    grainMeta: { recordingId: 'rec_p1', recordingUrl: GRAIN_P1 } as any
  });
  const snap = buildParentPortalSnapshotForStudent(
    student,
    group,
    [lesson],
    [group],
    [],
    undefined,
    mirrorsP1
  );
  assert.equal(snap.recordings?.[0]?.url, pasted, 'pasted YouTube link is kept as-is');

  const cancelled = makeLesson({
    id: 'l-mirror-4',
    date: '2026-12-04',
    status: 'cancelled',
    report: { recordingLink: GRAIN_P1 } as any,
    grainMeta: { recordingId: 'rec_p1', recordingUrl: GRAIN_P1 } as any
  });
  const snap2 = buildParentPortalSnapshotForStudent(
    student,
    group,
    [cancelled],
    [group],
    [],
    undefined,
    mirrorsP1
  );
  assert.equal(snap2.recordings?.length, 0, 'cancelled lessons never reach parents');
});

// --- 7. Multi-lesson report builder swap -------------------------------------
check('multi-lesson report swaps a verified mirrored recording to YouTube', () => {
  const lesson = makeLesson({
    id: 'l-multi-1',
    date: '2026-12-04',
    report: { recordingLink: GRAIN_P1 } as any,
    grainMeta: {
      recordingId: 'rec_p1',
      recordingUrl: GRAIN_P1,
      shareAccessClassification: 'public_access_verified',
      matchingStatus: 'confirmed'
    } as any
  });
  const withMirror = buildMultiLessonParentReportData({
    lessons: [lesson],
    discoveredRecordings: [],
    language: 'ar',
    recordingMirrors: mirrorsP1
  });
  assert.equal(withMirror.entries.length, 1);
  assert.equal(withMirror.entries[0].verifiedPublicRecordingUrl, YT_P1);
  assert.ok(withMirror.formattedReportText.includes(YT_P1));
  assert.ok(!withMirror.formattedReportText.includes(GRAIN_P1));

  const withoutMirror = buildMultiLessonParentReportData({
    lessons: [lesson],
    discoveredRecordings: [],
    language: 'ar'
  });
  assert.equal(withoutMirror.entries[0].verifiedPublicRecordingUrl, GRAIN_P1);
});

check('multi-lesson report keeps a non-public Grain link excluded even with a mirror', () => {
  const lesson = makeLesson({
    id: 'l-multi-2',
    date: '2026-12-04',
    report: { recordingLink: GRAIN_P1 } as any,
    grainMeta: {
      recordingId: 'rec_p1',
      recordingUrl: GRAIN_P1,
      shareAccessClassification: 'workspace_only',
      matchingStatus: 'confirmed'
    } as any
  });
  const res = buildMultiLessonParentReportData({
    lessons: [lesson],
    discoveredRecordings: [],
    language: 'ar',
    recordingMirrors: mirrorsP1
  });
  assert.equal(res.entries[0].verifiedPublicRecordingUrl, undefined);
  assert.equal(res.excludedNonPublicCount, 1);
  assert.ok(!res.formattedReportText.includes(YT_P1));
  assert.ok(!res.formattedReportText.includes(GRAIN_P1));
});

// --- 8. firestore.rules: recording_mirrors -----------------------------------
check('firestore.rules has an owner-only get, no client writes, for recording_mirrors', () => {
  const rules = read('firestore.rules');
  const start = rules.indexOf('match /recording_mirrors/{grainId}');
  assert.ok(start >= 0, 'recording_mirrors rule block must exist');
  const block = rules.slice(start, rules.indexOf('}', rules.indexOf('allow get', start)) + 1);
  assert.ok(block.includes('allow get'), 'owner-only get must be allowed');
  assert.ok(block.includes('existing().ownerUid == request.auth.uid'), 'get must be owner-only');
  assert.ok(!block.includes('allow create'), 'no client create');
  assert.ok(!block.includes('allow update'), 'no client update');
  assert.ok(!block.includes('allow delete'), 'no client delete');
  assert.ok(!block.includes('allow list'), 'no list — the app never enumerates mirrors');
});

// --- 9. Wiring pins (source text) ----------------------------------------------
check('report modal resolves mirrors and the library view renders YouTube status', () => {
  const modalSrc = read('src/components/ArabicParentReportModal.tsx');
  assert.ok(modalSrc.includes('resolvedRecordingLink'), 'modal must use resolved recording links');
  assert.ok(modalSrc.includes('loadRecordingMirrors'), 'modal must load mirrors one-shot');
  assert.ok(
    modalSrc.includes('formatRecordingsByLang(\n        resolvedRecordingLink,'),
    'clean-style report must carry the recording line'
  );

  const viewSrc = read('src/components/GrainRecordingsLibraryView.tsx');
  assert.ok(viewSrc.includes('YoutubeStatusChips'), 'library must render per-segment YouTube chips');
  assert.ok(viewSrc.includes('getRecordingYoutubeStatus'), 'library must derive status from mirrors');
  assert.ok(viewSrc.includes('loadRecordingMirrors(ids)'), 'library must load mirrors one-shot');
  assert.ok(viewSrc.includes('<Youtube className='), 'library must use the Youtube icon');

  const appCtxSrc = read('src/context/AppContext.tsx');
  assert.ok(
    appCtxSrc.includes('hasAnyRecordingMirror'),
    'background Grain fetch must check mirrors before republishing'
  );

  const hookSrc = read('src/hooks/useParentPortalSnapshotPublisher.ts');
  assert.ok(
    hookSrc.includes('loadRecordingMirrorsForLessons'),
    'auto-publish hook must prefetch mirrors once per pass'
  );

  const publisherSrc = read('src/services/parentPortalSnapshotPublisher.ts');
  assert.ok(
    publisherSrc.includes('buildParentPortalSnapshotForStudentWithMirrors'),
    'one-shot publish must use the mirror-loading wrapper'
  );
  assert.ok(!publisherSrc.includes('onSnapshot('), 'publisher must not add a listener');
});

console.log(`✅ All Grain -> YouTube Mirror Unit Tests Passed Successfully! (${passed} checks)`);
