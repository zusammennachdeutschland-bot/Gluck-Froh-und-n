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
  buildDailymotionEmbedUrl,
  collectLessonGrainRecordingIds,
  getCompleteProviderUrls,
  getLessonSnapshotRecordingGrainId,
  getProviderMirror,
  getRecordingDailymotionStatus,
  getRecordingProviderStatus,
  getRecordingTelegramStatus,
  getRecordingYoutubeStatus,
  hasAnyCompleteMirror,
  hasAnyRecordingMirror,
  isCompleteProviderMirror,
  isCompleteRecordingMirror,
  isDailymotionVideoUrl,
  loadRecordingMirrors,
  parseRecordingMirrorDoc,
  resolveMirrorPrimaryProvider,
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

// --- F15: Telegram-only complete mirror is the last-resort single URL ---
const TG_P1 = 'https://t.me/c/1234567890/5';
const tgOnlyMirror = (id: string, url: string, status = 'complete'): RecordingMirror => ({
  grainRecordingId: id,
  providers: { telegram: { status, url, messageId: 5 } }
});

check('Telegram-only complete mirror replaces the Grain URL (F15)', () => {
  const tgOnly = new Map<string, RecordingMirror>([
    ['rec_p1', tgOnlyMirror('rec_p1', TG_P1)]
  ]);
  assert.equal(
    resolveRecordingUrlWithMirror({
      currentUrl: GRAIN_P1,
      grainRecordingUrl: GRAIN_P1,
      grainRecordingId: 'rec_p1',
      mirrors: tgOnly
    }),
    TG_P1
  );
});

check('Telegram fallback loses to YouTube and Dailymotion (F15)', () => {
  const withTg = new Map<string, RecordingMirror>([
    ['rec_p1', { ...completeMirror('rec_p1', YT_P1), providers: { telegram: { status: 'complete', url: TG_P1, messageId: 5 } } }]
  ]);
  assert.equal(
    resolveRecordingUrlWithMirror({
      currentUrl: GRAIN_P1,
      grainRecordingUrl: GRAIN_P1,
      grainRecordingId: 'rec_p1',
      mirrors: withTg
    }),
    YT_P1,
    'a complete YouTube mirror still wins over Telegram'
  );
});

check('Telegram held/uploaded mirror does not replace the Grain URL (F15)', () => {
  for (const status of ['uploaded', 'held', 'failed']) {
    const m = new Map<string, RecordingMirror>([
      ['rec_p1', tgOnlyMirror('rec_p1', TG_P1, status)]
    ]);
    assert.equal(
      resolveRecordingUrlWithMirror({
        currentUrl: GRAIN_P1,
        grainRecordingUrl: GRAIN_P1,
        grainRecordingId: 'rec_p1',
        mirrors: m
      }),
      GRAIN_P1,
      `Telegram status '${status}' must fall back to Grain`
    );
  }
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
  // 2026-12-10: empty field + recognized Grain recording must surface
  // the recording (its complete mirror) in the sent report — the old
  // '' pin was exactly Abdo's "recognized but not in the report" bug.
  assert.equal(
    resolveRecordingUrlWithMirror({
      currentUrl: '',
      grainRecordingUrl: GRAIN_P1,
      grainRecordingId: 'rec_p1',
      mirrors: mirrorsP1
    }),
    'https://www.youtube.com/watch?v=AAAAAAAAAAA'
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
// TG-APP-STATUS: the map also carries docs whose ONLY entry is a
// Telegram status ('held' / 'uploading' / 'failed') — the recordings
// page needs that state even with no complete provider. hasAny*
// still means "a complete mirror exists".
await check('loadRecordingMirrors returns complete mirrors (+ Telegram-status docs)', async () => {
  const seen: string[] = [];
  const found = await loadRecordingMirrors(['rec_p1', 'rec_p2', 'rec_tg_held', 'rec_missing'], async (id) => {
    seen.push(id);
    if (id === 'rec_p1') return { youtubeUrl: YT_P1, status: 'complete', ownerUid: 'u1' };
    if (id === 'rec_p2') return { youtubeUrl: YT_P2, status: 'uploaded', ownerUid: 'u1' };
    if (id === 'rec_tg_held')
      return {
        ownerUid: 'u1',
        providers: { telegram: { status: 'held', reason: 'session unconfirmed' } }
      };
    return null;
  });
  assert.deepEqual(seen, ['rec_p1', 'rec_p2', 'rec_tg_held', 'rec_missing']);
  // army20 #3: YouTube/Dailymotion status docs parse like Telegram
  // ones — 'uploaded' (not complete) is status-only, never usable.
  assert.equal(found.size, 3, 'uploaded status doc + held Telegram doc parse; missing does not');
  assert.equal(found.get('rec_p2')?.youtubeStatus?.status, 'uploaded');
  assert.equal(found.get('rec_p2')?.providers?.youtube, undefined, 'uploaded is not a usable mirror');
  assert.equal(found.get('rec_p1')?.youtubeUrl, YT_P1);
  assert.equal(found.get('rec_tg_held')?.telegramStatus?.status, 'held');
  assert.equal(found.get('rec_tg_held')?.telegramStatus?.reason, 'session unconfirmed');
  assert.equal(
    found.get('rec_tg_held')?.providers?.telegram,
    undefined,
    'a held Telegram entry is status only — never a usable provider mirror'
  );
  assert.equal(hasAnyCompleteMirror(found.get('rec_tg_held')!), false);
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
  // TG-APP-STATUS: a held-only Telegram doc is in the map but is NOT a
  // complete mirror — it must not trigger a portal republish.
  assert.equal(
    await hasAnyRecordingMirror(['rec_tg_held'], async () => ({
      providers: { telegram: { status: 'held', reason: 'session unconfirmed' } }
    })),
    false,
    'held Telegram only must not count as a complete mirror'
  );
  assert.equal(
    await hasAnyRecordingMirror(['rec_tg_done'], async () => ({
      providers: {
        telegram: { status: 'complete', url: 'https://t.me/c/1234567890/5', messageId: 5 }
      }
    })),
    true,
    'a complete Telegram mirror IS a complete mirror'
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
      // P8 (fifth-pass review 2026-12-07): the Grain fallback only
      // applies to a verified-public link — without this the entry is
      // dropped by the publisher gate, not published with the Grain URL.
      shareAccessClassification: 'public_access_verified',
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

check('multi-lesson report: complete mirror satisfies inclusion for a non-public Grain link (army20 #1)', () => {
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
  assert.equal(res.entries[0].verifiedPublicRecordingUrl, YT_P1);
  assert.equal(res.excludedNonPublicCount, 0, 'no non-public warning when the mirror carries it');
  assert.ok(res.formattedReportText.includes(YT_P1));
  assert.ok(!res.formattedReportText.includes(GRAIN_P1));

  // Without a complete mirror the non-public Grain link stays excluded.
  const noMirror = buildMultiLessonParentReportData({
    lessons: [lesson],
    discoveredRecordings: [],
    language: 'ar'
  });
  assert.equal(noMirror.entries[0].verifiedPublicRecordingUrl, undefined);
  assert.equal(noMirror.excludedNonPublicCount, 1);
  assert.ok(!noMirror.formattedReportText.includes(GRAIN_P1));

  // Slot known only by grainMeta.recordingId (no URL anywhere).
  const idOnly = makeLesson({
    id: 'l-multi-3',
    date: '2026-12-04',
    grainMeta: { recordingId: 'rec_p1', matchingStatus: 'confirmed' } as any
  });
  const idOnlyRes = buildMultiLessonParentReportData({
    lessons: [idOnly],
    discoveredRecordings: [],
    language: 'ar',
    recordingMirrors: mirrorsP1
  });
  assert.equal(idOnlyRes.entries[0].verifiedPublicRecordingUrl, YT_P1);
  assert.equal(idOnlyRes.excludedNonPublicCount, 0);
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
  assert.ok(
    viewSrc.includes('MirrorStatusChips') || viewSrc.includes('YoutubeStatusChips'),
    'library must render per-segment mirror chips (MirrorStatusChips in the DM tree, YoutubeStatusChips before it)'
  );
  assert.ok(viewSrc.includes('getRecordingYoutubeStatus'), 'library must derive status from mirrors');
  assert.ok(
    viewSrc.includes('getRecordingDailymotionStatus'),
    'library must derive Dailymotion status from mirrors'
  );
  assert.ok(
    viewSrc.includes('getRecordingTelegramStatus'),
    'library must derive Telegram status from mirrors (TG-APP-STATUS)'
  );
  assert.ok(viewSrc.includes('<Send className='), 'library must use the Send icon for the Telegram chip');
  assert.ok(viewSrc.includes('loadRecordingMirrors(ids)'), 'library must load mirrors one-shot');
  assert.ok(viewSrc.includes('<Youtube className='), 'library must use the Youtube icon');

  const appCtxSrc = read('src/context/AppContext.tsx');
  assert.ok(
    appCtxSrc.includes('hasAnyRecordingMirror'),
    'background Grain fetch must check mirrors before republishing'
  );

  const hookSrc = read('src/hooks/useParentPortalSnapshotPublisher.ts');
  assert.ok(
    hookSrc.includes('loadStudentSnapshotMirrors'),
    'auto-publish hook must prefetch mirrors per student (P7: one read set per tokened student, same as the one-shot publish)'
  );
  assert.ok(
    !hookSrc.includes('loadRecordingMirrorsForLessons'),
    'auto-publish hook must NOT use the old shared 60-read prefetch (P7: its global cap starved older recordings)'
  );

  const publisherSrc = read('src/services/parentPortalSnapshotPublisher.ts');
  assert.ok(
    publisherSrc.includes('buildParentPortalSnapshotForStudentWithMirrors'),
    'one-shot publish must use the mirror-loading wrapper'
  );
  assert.ok(!publisherSrc.includes('onSnapshot('), 'publisher must not add a listener');
});


// --- 10. Dailymotion mirror (v2 providers shape, 2026-12-05) ----------------
// A provider mirror is complete ONLY when status === 'complete' AND its
// url is a real watch URL for that provider. The resolver returns the
// PRIMARY provider's URL (per mirror_settings, default 'dailymotion'),
// else the OTHER provider's URL, else the Grain URL.
const DM_P1 = 'https://www.dailymotion.com/video/kAbC123x';
const DM_P2 = 'https://www.dailymotion.com/video/kDeF456y';
const DM_PLAYER_ID = 'x9ab12c';
const DM_EMBED_P1 = `https://geo.dailymotion.com/player/${DM_PLAYER_ID}.html?video=kAbC123x`;

const v2BothDoc = {
  ownerUid: 'u1',
  grainRecordingId: 'rec_p1',
  title: 'Kinda und Judy — 2026-12-04',
  startDatetime: '2026-12-04T09:00:00',
  durationSeconds: 2400,
  mediaType: 'video',
  part: 1,
  providers: {
    youtube: {
      videoId: 'AAAAAAAAAAA',
      url: YT_P1,
      playlistTitle: 'Kinda und Judy',
      status: 'complete'
    },
    dailymotion: {
      videoId: 'kAbC123x',
      url: DM_P1,
      privateId: 'kAbC123x',
      playlistTitle: 'Kinda und Judy',
      status: 'complete'
    }
  },
  status: 'complete'
};

const v2DmOnlyDoc = {
  ownerUid: 'u1',
  grainRecordingId: 'rec_p1',
  part: 1,
  providers: {
    dailymotion: { videoId: 'kAbC123x', url: DM_P1, privateId: 'kAbC123x', status: 'complete' }
  }
};

check('parse accepts the nested v2 shape (both providers)', () => {
  const parsed = parseRecordingMirrorDoc('rec_p1', v2BothDoc);
  assert.ok(parsed, 'v2 doc with complete providers must parse');
  assert.equal(parsed.providers?.youtube?.url, YT_P1);
  assert.equal(parsed.providers?.dailymotion?.url, DM_P1);
  assert.equal(parsed.providers?.dailymotion?.privateId, 'kAbC123x');
  assert.equal(parsed.providers?.youtube?.playlistTitle, 'Kinda und Judy');
  assert.equal(parsed.youtubeUrl, YT_P1, 'flat YouTube fields are populated from providers.youtube');
  assert.equal(parsed.youtubeVideoId, 'AAAAAAAAAAA');
  assert.equal(parsed.part, 1);
  assert.equal(parsed.status, 'complete');
  assert.equal(isCompleteRecordingMirror(parsed), true, 'legacy YT check still true for a v2 YT mirror');
  assert.equal(hasAnyCompleteMirror(parsed), true);
  assert.deepEqual(getCompleteProviderUrls(parsed), { youtube: YT_P1, dailymotion: DM_P1 });
});

check('parse accepts a DM-only v2 doc (no flat YouTube fields)', () => {
  const parsed = parseRecordingMirrorDoc('rec_p1', v2DmOnlyDoc);
  assert.ok(parsed, 'DM-only v2 doc must parse');
  assert.equal(parsed.providers?.dailymotion?.url, DM_P1);
  assert.equal(parsed.providers?.youtube, undefined);
  assert.equal(parsed.youtubeUrl, undefined, 'no flat YouTube URL on a DM-only doc');
  assert.equal(
    isCompleteRecordingMirror(parsed),
    false,
    'legacy YT check stays false — a DM mirror is not a YouTube mirror'
  );
  assert.equal(hasAnyCompleteMirror(parsed), true);
  assert.deepEqual(getCompleteProviderUrls(parsed), { dailymotion: DM_P1 });
  assert.deepEqual(getRecordingYoutubeStatus('rec_p1', new Map([['rec_p1', parsed]])), {
    status: 'pending',
    youtubeUrl: null
  });
  assert.deepEqual(getRecordingDailymotionStatus('rec_p1', new Map([['rec_p1', parsed]])), {
    status: 'uploaded',
    dailymotionUrl: DM_P1
  });
});

check('parse accepts the legacy flat shape and derives providers.youtube', () => {
  const parsed = parseRecordingMirrorDoc('rec_p1', {
    grainRecordingId: 'rec_p1',
    youtubeVideoId: 'AAAAAAAAAAA',
    youtubeUrl: YT_P1,
    title: 'Kinda und Judy',
    status: 'complete'
  });
  assert.ok(parsed, 'legacy flat doc must parse');
  assert.equal(parsed.youtubeUrl, YT_P1, 'flat fields are kept on the returned object');
  assert.equal(parsed.providers?.youtube?.url, YT_P1);
  assert.equal(parsed.providers?.youtube?.status, 'complete');
  assert.equal(parsed.providers?.dailymotion, undefined);
  assert.equal(isCompleteRecordingMirror(parsed), true);
});

check('parse keeps status-only docs when no provider is complete (army20 #3)', () => {
  const statusOnly = parseRecordingMirrorDoc('rec_p1', {
    providers: {
      youtube: { url: YT_P1, status: 'uploaded' },
      dailymotion: { url: DM_P1, privateId: 'kAbC123x', status: 'processing' }
    }
  });
  assert.ok(statusOnly, 'status doc parses for the library chips');
  assert.equal(isCompleteRecordingMirror(statusOnly), false, 'not a usable mirror');
  assert.equal(statusOnly.providers?.youtube, undefined);
  assert.equal(statusOnly.youtubeStatus?.status, 'uploaded');
  assert.equal(statusOnly.dailymotionStatus?.status, 'processing');
  assert.equal(
    parseRecordingMirrorDoc('rec_p1', {
      providers: { youtube: { url: YT_P1, status: 'uploaded' } }
    })?.youtubeStatus?.status,
    'uploaded'
  );
  assert.equal(
    parseRecordingMirrorDoc('rec_p1', { youtubeUrl: YT_P1, status: 'uploaded' })?.youtubeStatus?.status,
    'uploaded'
  );
  assert.equal(parseRecordingMirrorDoc('rec_p1', null), null);
  // A v2 doc with YouTube 'uploaded' but Dailymotion 'complete' parses —
  // only the complete provider is kept.
  const mixed = parseRecordingMirrorDoc('rec_p1', {
    providers: {
      youtube: { url: YT_P1, status: 'uploaded' },
      dailymotion: { url: DM_P1, privateId: 'kAbC123x', status: 'complete' }
    }
  });
  assert.ok(mixed);
  assert.equal(mixed.providers?.youtube, undefined);
  assert.equal(mixed.providers?.dailymotion?.url, DM_P1);
  assert.equal(mixed.youtubeUrl, undefined);
});

check('per-provider completeness needs a real watch URL for that provider', () => {
  assert.equal(isCompleteProviderMirror({ url: DM_P1, status: 'complete' }, 'dailymotion'), true);
  assert.equal(isCompleteProviderMirror({ url: YT_P1, status: 'complete' }, 'youtube'), true);
  assert.equal(
    isCompleteProviderMirror({ url: YT_P1, status: 'complete' }, 'dailymotion'),
    false,
    'a YouTube URL is not a Dailymotion mirror'
  );
  assert.equal(
    isCompleteProviderMirror({ url: DM_P1, status: 'complete' }, 'youtube'),
    false,
    'a Dailymotion URL is not a YouTube mirror'
  );
  assert.equal(isCompleteProviderMirror({ url: DM_P1, status: 'uploaded' }, 'dailymotion'), false);
  assert.equal(isCompleteProviderMirror({ url: '', status: 'complete' }, 'dailymotion'), false);
  assert.equal(isCompleteProviderMirror(null, 'dailymotion'), false);
  assert.equal(isDailymotionVideoUrl(DM_P1), true);
  assert.equal(isDailymotionVideoUrl('https://www.dailymotion.com/video/AbC123x'), false, 'no k-prefix');
  assert.equal(isDailymotionVideoUrl(YT_P1), false);
  assert.equal(isDailymotionVideoUrl('not a url'), false);
});

check('getProviderMirror reads nested v2 and legacy flat shapes (complete only)', () => {
  const v2 = parseRecordingMirrorDoc('rec_p1', v2BothDoc)!;
  assert.equal(getProviderMirror(v2, 'youtube')?.url, YT_P1);
  assert.equal(getProviderMirror(v2, 'dailymotion')?.url, DM_P1);
  assert.equal(getProviderMirror(null, 'youtube'), null);
  assert.equal(getProviderMirror(undefined, 'dailymotion'), null);
  assert.equal(
    getProviderMirror(completeMirror('rec_p1', YT_P1), 'youtube')?.url,
    YT_P1,
    'legacy flat mirror still resolves as a YouTube provider mirror'
  );
  assert.equal(getProviderMirror(completeMirror('rec_p1', YT_P1), 'dailymotion'), null);
  assert.equal(
    getProviderMirror({ grainRecordingId: 'rec_p1', youtubeUrl: YT_P1, status: 'uploaded' }, 'youtube'),
    null,
    "'uploaded' flat mirror is not complete"
  );
  assert.equal(hasAnyCompleteMirror(null), false);
  assert.deepEqual(getCompleteProviderUrls(null), {});
});

check('resolver: primary complete -> primary; else other; else Grain', () => {
  const both = new Map<string, RecordingMirror>([
    ['rec_p1', parseRecordingMirrorDoc('rec_p1', v2BothDoc)!]
  ]);
  const args = {
    currentUrl: GRAIN_P1,
    grainRecordingUrl: GRAIN_P1,
    grainRecordingId: 'rec_p1',
    mirrors: both
  };
  assert.equal(
    resolveRecordingUrlWithMirror(args),
    YT_P1,
    'no primaryProvider given -> default primary is YouTube (S4, sixth-pass 2026-12-07)'
  );
  assert.equal(resolveRecordingUrlWithMirror({ ...args, primaryProvider: 'dailymotion' }), DM_P1);
  assert.equal(resolveRecordingUrlWithMirror({ ...args, primaryProvider: 'youtube' }), YT_P1);

  const dmOnly = new Map<string, RecordingMirror>([
    ['rec_p1', parseRecordingMirrorDoc('rec_p1', v2DmOnlyDoc)!]
  ]);
  assert.equal(
    resolveRecordingUrlWithMirror({ ...args, mirrors: dmOnly, primaryProvider: 'youtube' }),
    DM_P1,
    'primary YouTube missing -> fall back to the complete Dailymotion mirror'
  );
  assert.equal(
    resolveRecordingUrlWithMirror({ ...args, mirrors: mirrorsP1, primaryProvider: 'dailymotion' }),
    YT_P1,
    'primary Dailymotion missing -> fall back to the complete YouTube mirror'
  );
  const uploadedOnly = new Map<string, RecordingMirror>([
    [
      'rec_p1',
      {
        grainRecordingId: 'rec_p1',
        providers: {
          youtube: { url: YT_P1, status: 'uploaded' },
          dailymotion: { url: DM_P1, privateId: 'kAbC123x', status: 'uploaded' }
        }
      }
    ]
  ]);
  assert.equal(
    resolveRecordingUrlWithMirror({ ...args, mirrors: uploadedOnly }),
    GRAIN_P1,
    'no complete provider -> Grain fallback'
  );
});

check('resolver keeps a teacher-pasted YouTube link and a foreign Grain URL (both providers)', () => {
  const both = new Map<string, RecordingMirror>([
    ['rec_p1', parseRecordingMirrorDoc('rec_p1', v2BothDoc)!]
  ]);
  const pasted = 'https://www.youtube.com/watch?v=CCCCCCCCCCC';
  assert.equal(
    resolveRecordingUrlWithMirror({
      currentUrl: pasted,
      grainRecordingUrl: GRAIN_P1,
      grainRecordingId: 'rec_p1',
      mirrors: both,
      primaryProvider: 'dailymotion'
    }),
    pasted
  );
  const otherGrain = 'https://grain.com/share/rec_other_xyz';
  assert.equal(
    resolveRecordingUrlWithMirror({
      currentUrl: otherGrain,
      grainRecordingUrl: GRAIN_P1,
      grainRecordingId: 'rec_p1',
      mirrors: both,
      primaryProvider: 'dailymotion'
    }),
    otherGrain
  );
});

check('primary provider mapping: explicit dailymotion stays, everything else -> youtube (S4, sixth-pass 2026-12-07)', () => {
  assert.equal(resolveMirrorPrimaryProvider('youtube'), 'youtube');
  assert.equal(resolveMirrorPrimaryProvider('dailymotion'), 'dailymotion');
  assert.equal(resolveMirrorPrimaryProvider('both'), 'youtube');
  assert.equal(resolveMirrorPrimaryProvider(undefined), 'youtube');
  assert.equal(resolveMirrorPrimaryProvider(null), 'youtube');
  assert.equal(resolveMirrorPrimaryProvider('vimeo'), 'youtube');
});

check('Dailymotion embed URL builder: valid + missing/invalid inputs', () => {
  assert.equal(buildDailymotionEmbedUrl(DM_PLAYER_ID, 'kAbC123x'), DM_EMBED_P1);
  assert.equal(buildDailymotionEmbedUrl('', 'kAbC123x'), '', 'missing player id');
  assert.equal(buildDailymotionEmbedUrl(null, 'kAbC123x'), '');
  assert.equal(buildDailymotionEmbedUrl(DM_PLAYER_ID, ''), '', 'missing private id');
  assert.equal(buildDailymotionEmbedUrl(DM_PLAYER_ID, null), '');
  assert.equal(buildDailymotionEmbedUrl(DM_PLAYER_ID, 'AbC123x'), '', 'private id must start with k');
  assert.equal(buildDailymotionEmbedUrl(DM_PLAYER_ID, 'k'), '', 'bare k is not an id');
  assert.equal(buildDailymotionEmbedUrl('x9 ab12c', 'kAbC123x'), '', 'player id with a space is invalid');
  assert.equal(buildDailymotionEmbedUrl('x9/ab12c', 'kAbC123x'), '', 'player id with a slash is invalid');
  assert.equal(buildDailymotionEmbedUrl('  x9ab12c  ', '  kAbC123x  '), DM_EMBED_P1, 'inputs are trimmed');
});

check('per-provider status: generic + Dailymotion shape', () => {
  const v2 = parseRecordingMirrorDoc('rec_p1', v2BothDoc)!;
  assert.deepEqual(getRecordingProviderStatus(v2, 'youtube'), { status: 'uploaded', url: YT_P1 });
  assert.deepEqual(getRecordingProviderStatus(v2, 'dailymotion'), { status: 'uploaded', url: DM_P1 });
  assert.deepEqual(getRecordingProviderStatus(null, 'youtube'), { status: 'pending', url: null });
  assert.deepEqual(getRecordingProviderStatus(undefined, 'dailymotion'), {
    status: 'pending',
    url: null
  });
  const dmOnly = parseRecordingMirrorDoc('rec_p1', v2DmOnlyDoc)!;
  assert.deepEqual(getRecordingDailymotionStatus('rec_p1', new Map([['rec_p1', dmOnly]])), {
    status: 'uploaded',
    dailymotionUrl: DM_P1
  });
  assert.deepEqual(getRecordingDailymotionStatus('rec_p2', new Map([['rec_p1', dmOnly]])), {
    status: 'pending',
    dailymotionUrl: null
  });
  assert.deepEqual(getRecordingDailymotionStatus('', null), { status: 'pending', dailymotionUrl: null });
  assert.deepEqual(getRecordingDailymotionStatus('rec_p1', null), {
    status: 'pending',
    dailymotionUrl: null
  });
});

await check('loadRecordingMirrors + hasAnyRecordingMirror accept a DM-only v2 doc', async () => {
  const found = await loadRecordingMirrors(['rec_p1'], async () => v2DmOnlyDoc);
  assert.equal(found.size, 1, 'a complete DM mirror is a mirror');
  assert.equal(found.get('rec_p1')?.providers?.dailymotion?.url, DM_P1);
  assert.equal(await hasAnyRecordingMirror(['rec_p1'], async () => v2DmOnlyDoc), true);
  assert.equal(
    await hasAnyRecordingMirror(['rec_p1'], async () => ({
      providers: { dailymotion: { url: DM_P1, privateId: 'kAbC123x', status: 'uploaded' } }
    })),
    false,
    "'uploaded' DM mirror is not complete"
  );
});

// --- 10b. Snapshot publisher entries carry per-provider URLs ---------------
check('snapshot entry carries both provider URLs + embed URL + grainUrl (YouTube portal primary)', () => {
  const student = makeStudent();
  const group = makeGroup();
  const lesson = makeLesson({
    id: 'l-dm-1',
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
  const mirrorsV2 = new Map<string, RecordingMirror>([
    ['rec_p1', parseRecordingMirrorDoc('rec_p1', v2BothDoc)!]
  ]);
  const snap = buildParentPortalSnapshotForStudent(
    student,
    group,
    [lesson],
    [group],
    [],
    undefined,
    mirrorsV2,
    'dailymotion',
    DM_PLAYER_ID
  );
  assert.equal(snap.recordings?.length, 1);
  const entry = snap.recordings?.[0];
  // 2026-12-09: YouTube is the portal primary/default even when the
  // Settings provider passed in is Dailymotion; DM stays an option.
  assert.equal(entry?.url, YT_P1, 'YouTube wins the single portal url');
  assert.equal(entry?.youtubeUrl, YT_P1);
  assert.equal(entry?.dailymotionUrl, DM_P1);
  assert.equal(entry?.dailymotionEmbedUrl, DM_EMBED_P1);
  assert.equal(entry?.grainUrl, GRAIN_P1);

  const snapYt = buildParentPortalSnapshotForStudent(
    student,
    group,
    [lesson],
    [group],
    [],
    undefined,
    mirrorsV2,
    'youtube',
    DM_PLAYER_ID
  );
  assert.equal(snapYt.recordings?.[0]?.url, YT_P1, 'primary YouTube wins when picked');
  assert.equal(snapYt.recordings?.[0]?.dailymotionEmbedUrl, DM_EMBED_P1, 'embed URL is provider-independent');
});

check('snapshot entry without a player id has no embed URL; without mirrors only Grain', () => {
  const student = makeStudent();
  const group = makeGroup();
  const lesson = makeLesson({
    id: 'l-dm-2',
    date: '2026-12-04',
    report: { recordingLink: GRAIN_P1 } as any,
    grainMeta: {
      recordingId: 'rec_p1',
      recordingUrl: GRAIN_P1,
      // P8: the no-mirror Grain fallback below needs a verified-public link.
      shareAccessClassification: 'public_access_verified',
      matchingStatus: 'confirmed'
    } as any
  });
  const mirrorsV2 = new Map<string, RecordingMirror>([
    ['rec_p1', parseRecordingMirrorDoc('rec_p1', v2BothDoc)!]
  ]);
  const noPlayer = buildParentPortalSnapshotForStudent(
    student,
    group,
    [lesson],
    [group],
    [],
    undefined,
    mirrorsV2,
    'dailymotion'
  );
  assert.equal(noPlayer.recordings?.[0]?.url, YT_P1, 'YouTube portal primary (2026-12-09)');
  assert.equal(noPlayer.recordings?.[0]?.dailymotionUrl, DM_P1);
  assert.equal(noPlayer.recordings?.[0]?.dailymotionEmbedUrl, undefined, 'no player id -> no embed URL');
  assert.equal(noPlayer.recordings?.[0]?.grainUrl, GRAIN_P1);

  const noMirrors = buildParentPortalSnapshotForStudent(student, group, [lesson], [group], []);
  assert.equal(noMirrors.recordings?.[0]?.url, GRAIN_P1);
  assert.equal(noMirrors.recordings?.[0]?.grainUrl, GRAIN_P1);
  assert.equal(noMirrors.recordings?.[0]?.youtubeUrl, undefined);
  assert.equal(noMirrors.recordings?.[0]?.dailymotionUrl, undefined);
  assert.equal(noMirrors.recordings?.[0]?.dailymotionEmbedUrl, undefined);
});

check('snapshot derives the DM private id from the watch URL when privateId is missing', () => {
  const student = makeStudent();
  const group = makeGroup();
  const lesson = makeLesson({
    id: 'l-dm-3',
    date: '2026-12-04',
    report: { recordingLink: GRAIN_P1 } as any,
    grainMeta: { recordingId: 'rec_p1', recordingUrl: GRAIN_P1, matchingStatus: 'confirmed' } as any
  });
  const noPrivateId = parseRecordingMirrorDoc('rec_p1', {
    providers: { dailymotion: { url: DM_P1, status: 'complete' } }
  })!;
  assert.equal(noPrivateId.providers?.dailymotion?.privateId, undefined);
  const snap = buildParentPortalSnapshotForStudent(
    student,
    group,
    [lesson],
    [group],
    [],
    undefined,
    new Map([['rec_p1', noPrivateId]]),
    'dailymotion',
    DM_PLAYER_ID
  );
  assert.equal(snap.recordings?.[0]?.dailymotionEmbedUrl, DM_EMBED_P1);
});

// --- 10c. firestore.rules: mirror_settings -----------------------------------
check('firestore.rules has owner-only get + guarded create/update for mirror_settings', () => {
  const rules = read('firestore.rules');
  const start = rules.indexOf('match /mirror_settings/{docId}');
  assert.ok(start >= 0, 'mirror_settings rule block must exist');
  const end = rules.indexOf('match /', start + 1);
  const block = rules.slice(start, end >= 0 ? end : undefined);
  assert.ok(block.includes('allow get'), 'owner-only get must be allowed');
  // S8-53: pinned to the teacher uid (reclaim allowed), not any owner.
  assert.ok(block.includes("request.auth.uid == 'oGDnAuh9HMYRklNcfTmlGpkyT3r1'"), 'get/create/update must be teacher-pinned');
  assert.ok(block.includes('allow create'), 'owner create must be allowed');
  assert.ok(block.includes('allow update'), 'owner update must be allowed');
  assert.ok(
    block.includes("incoming().provider in ['youtube', 'dailymotion', 'both']"),
    'provider must be restricted to the allowed set'
  );
  assert.ok(
    block.includes('incoming().ownerUid == request.auth.uid'),
    'create must require an ownerUid match'
  );
  assert.ok(!block.includes('allow delete'), 'no delete');
  assert.ok(!block.includes('allow list'), 'no list — single doc, read by id');
  const mirrorsComment = rules.slice(
    rules.indexOf('// Grain -> YouTube / Dailymotion recording mirrors'),
    rules.indexOf('match /recording_mirrors/{grainId}')
  );
  assert.ok(mirrorsComment.includes('providers:'), 'recording_mirrors comment must mention the providers shape');
});

// --- 10d. Wiring pins (source text) -------------------------------------------
check('modal + publisher load the mirror provider from mirror_settings', () => {
  const modalSrc = read('src/components/ArabicParentReportModal.tsx');
  assert.ok(modalSrc.includes('loadMirrorProvider'), 'modal must load the mirror provider once on mount');
  assert.ok(modalSrc.includes('mirrorPrimaryProvider'), 'modal must thread the primary provider');
  assert.ok(
    modalSrc.includes('primaryProvider: mirrorPrimaryProvider'),
    'modal must pass primaryProvider to the resolver'
  );

  const publisherSrc = read('src/services/parentPortalSnapshotPublisher.ts');
  assert.ok(publisherSrc.includes('loadMirrorProvider'), 'publisher wrapper must load the provider');
  assert.ok(publisherSrc.includes('getCompleteProviderUrls'), 'publisher must read per-provider URLs');
  assert.ok(publisherSrc.includes('buildDailymotionEmbedUrl'), 'publisher must build the DM embed URL');
  // 2026-12-09: the portal default is always YouTube, so the publisher
  // resolves with primaryProvider 'youtube' regardless of Settings.
  assert.ok(publisherSrc.includes("primaryProvider: 'youtube'"), 'publisher defaults portal url to YouTube');
});

// --- 11. Telegram upload status (TG-APP-STATUS, 2026-12-06) --------------
// The runner (scripts/telegram-mirror.py — NOT touched here) writes one
// providers.telegram entry per recording: 'complete' (+ the t.me/c
// message link), 'uploading', 'held' (schedule unconfirmed), 'failed'
// (+ sanitised reason), 'blocked' (flood-wait). The teacher app shows
// that state per recording segment on the recordings page, from the
// SAME one-shot recording_mirrors read as YouTube/Dailymotion — no new
// data source, no runner change. Live example: da89a7db (Adam Ramy,
// Sat Dec 5 21:00) was the first real upload — its doc carries a
// complete providers.telegram entry like TG_COMPLETE below.
const TG_LINK = 'https://t.me/c/1234567890/5';
const tgDoc = (status: string, extra: Record<string, unknown> = {}) => ({
  ownerUid: 'u1',
  grainRecordingId: 'rec_tg',
  providers: { telegram: { status, ...extra } }
});

check('parse keeps the Telegram status for every runner state (not just complete)', () => {
  const done = parseRecordingMirrorDoc('rec_tg', tgDoc('complete', { url: TG_LINK, messageId: 5 }));
  assert.ok(done, 'complete Telegram doc must parse');
  assert.equal(done.providers?.telegram?.url, TG_LINK, 'complete Telegram IS a usable provider mirror');
  assert.deepEqual(done.telegramStatus, { status: 'complete', url: TG_LINK });
  assert.deepEqual(getCompleteProviderUrls(done), { telegram: TG_LINK });
  assert.equal(hasAnyCompleteMirror(done), true);

  const held = parseRecordingMirrorDoc('rec_tg', tgDoc('held', { reason: 'session unconfirmed' }));
  assert.ok(held, 'a held-only Telegram doc must parse — it is the common case right now');
  assert.equal(held.providers?.telegram, undefined, 'held is status only, never a provider mirror');
  assert.deepEqual(held.telegramStatus, { status: 'held', reason: 'session unconfirmed' });
  assert.deepEqual(getCompleteProviderUrls(held), {}, 'no URL leaks into the portal swap from a held doc');
  assert.equal(hasAnyCompleteMirror(held), false);

  const uploading = parseRecordingMirrorDoc('rec_tg', tgDoc('uploading', { channelId: -1001234567890 }));
  assert.ok(uploading);
  assert.equal(uploading.telegramStatus?.status, 'uploading');

  const failed = parseRecordingMirrorDoc('rec_tg', tgDoc('failed', { reason: 'FloodWait 123s' }));
  assert.ok(failed);
  assert.deepEqual(failed.telegramStatus, { status: 'failed', reason: 'FloodWait 123s' });

  const blocked = parseRecordingMirrorDoc('rec_tg', tgDoc('blocked', { reason: 'flood-wait' }));
  assert.ok(blocked);
  assert.equal(blocked.telegramStatus?.status, 'blocked');

  // A complete Telegram entry next to an incomplete YouTube entry: the
  // YouTube side stays dropped, the Telegram side stays usable.
  const mixed = parseRecordingMirrorDoc('rec_tg', {
    providers: {
      youtube: { url: YT_P1, status: 'uploaded' },
      telegram: { status: 'complete', url: TG_LINK }
    }
  });
  assert.ok(mixed);
  assert.equal(mixed.providers?.youtube, undefined);
  assert.equal(mixed.providers?.telegram?.url, TG_LINK);

  // Unknown / missing Telegram status is not a status — and with no
  // complete provider the doc is still null.
  assert.equal(
    parseRecordingMirrorDoc('rec_tg', tgDoc('processing', {})),
    null,
    "an unknown Telegram status ('processing') is not a mirror and not a status"
  );
  assert.equal(parseRecordingMirrorDoc('rec_tg', { providers: { telegram: {} } }), null);
});

check('per-recording Telegram status: uploaded / uploading / held / failed / pending / ignored', () => {
  const mapFor = (doc: unknown) => {
    const parsed = parseRecordingMirrorDoc('rec_tg', doc);
    return new Map<string, RecordingMirror>(parsed ? [['rec_tg', parsed]] : []);
  };
  assert.deepEqual(getRecordingTelegramStatus('rec_tg', mapFor(tgDoc('complete', { url: TG_LINK }))), {
    status: 'uploaded',
    telegramUrl: TG_LINK
  });
  assert.deepEqual(getRecordingTelegramStatus('rec_tg', mapFor(tgDoc('uploading', {}))), {
    status: 'uploading',
    telegramUrl: null
  });
  assert.deepEqual(
    getRecordingTelegramStatus('rec_tg', mapFor(tgDoc('held', { reason: 'session unconfirmed' }))),
    { status: 'held', telegramUrl: null, reason: 'session unconfirmed' }
  );
  assert.deepEqual(
    getRecordingTelegramStatus('rec_tg', mapFor(tgDoc('failed', { reason: 'download failed' }))),
    { status: 'failed', telegramUrl: null, reason: 'download failed' }
  );
  assert.deepEqual(
    getRecordingTelegramStatus('rec_tg', mapFor(tgDoc('ignored', { reason: 'nonstandard-title' }))),
    { status: 'ignored', telegramUrl: null, reason: 'nonstandard-title' }
  );
  // Flood-wait ('blocked') reads as held: not uploaded yet, retried later.
  assert.deepEqual(
    getRecordingTelegramStatus('rec_tg', mapFor(tgDoc('blocked', { reason: 'flood-wait' }))),
    { status: 'held', telegramUrl: null, reason: 'flood-wait' }
  );
  // A 'complete' entry whose url is not a real t.me/c link is never an
  // uploaded link.
  assert.deepEqual(
    getRecordingTelegramStatus('rec_tg', mapFor(tgDoc('complete', { url: 'https://example.com/x' }))),
    { status: 'pending', telegramUrl: null }
  );
  assert.deepEqual(getRecordingTelegramStatus('rec_other', mapFor(tgDoc('complete', { url: TG_LINK }))), {
    status: 'pending',
    telegramUrl: null
  });
  assert.deepEqual(getRecordingTelegramStatus('', new Map()), { status: 'pending', telegramUrl: null });
  assert.deepEqual(getRecordingTelegramStatus('rec_tg', null), { status: 'pending', telegramUrl: null });
});

check('library renders the Telegram chip per segment (source pin)', () => {
  const viewSrc = read('src/components/GrainRecordingsLibraryView.tsx');
  assert.ok(viewSrc.includes('getRecordingTelegramStatus(seg.recordingId, mirrors)'), 'chips must read Telegram status per segment');
  assert.ok(viewSrc.includes('tgStatus.status === \'uploaded\''), 'uploaded Telegram must be a link chip');
  assert.ok(viewSrc.includes('بانتظار تيليجرام'), 'pending Telegram chip must exist');
  assert.ok(viewSrc.includes('يُرفع إلى تيليجرام'), 'uploading Telegram chip must exist');
  assert.ok(viewSrc.includes('تيليجرام مؤجل'), 'held Telegram chip must exist');
  assert.ok(viewSrc.includes('فشل تيليجرام'), 'failed Telegram chip must exist');
  assert.ok(!viewSrc.includes('youtubeMirrors'), 'the mirrors map is no longer YouTube-only in name');
});

check('server imports the browser-free mirror core, never the wrapper (source pin)', () => {
  // Split 2026-12-06: w4's R1-2 pulled recordingMirrors into the server
  // graph and its lazy import('./firebaseCloudSync') broke the Vercel
  // NodeNext compile (TS2835) and the bundle-isolation guard. The core
  // must stay free of any browser Firebase reference, and the server
  // must import the core, never the client wrapper.
  const coreSrc = read('src/shared/recordingMirrorCore.ts');
  assert.ok(!coreSrc.includes('firebaseCloudSync'), 'core must never reference the browser Firebase sync module');
  assert.ok(!coreSrc.includes('import('), 'core must have no dynamic imports (NodeNext TS2835)');
  const serverSrc = read('src/api/expressApp.ts');
  assert.ok(serverSrc.includes("from '../shared/recordingMirrorCore.js'"), 'server must import the mirror core');
  assert.ok(!serverSrc.includes("from '../shared/recordingMirrors.js'"), 'server must NOT import the browser wrapper');
});

console.log(`✅ All Grain -> YouTube Mirror Unit Tests Passed Successfully! (${passed} checks)`);
