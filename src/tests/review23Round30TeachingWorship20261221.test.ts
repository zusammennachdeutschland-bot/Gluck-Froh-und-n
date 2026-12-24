// Review23 ROUND30 teaching/games/homework/sets/worship — 2026-12-21.
// NEW only (rounds 1-29 deduped): App.tsx coercing masterEnabled
// 'false' to true before the R29 worship parser; checkpoint keepalive
// payload/dedupe/flush carrying a padded submission id (server doc
// identity) + grouped totals + stage-2 variant fields; page-image
// bundle export passing images its own import skips, padded image
// ids, Arabic chunk sizes; AI JSON array-in-prose + Arabic digits;
// worksheet validation silent on junk/archived/B1; template-game
// passed:'false'/Arabic numerics/spoiler type variants; game-result
// numeric ids/percent/grouped/camel mode/seconds stamp; homework
// follow-up archived:'yes'/sentAt:'false'/numeric ids/window shapes/
// dismissed string stamps/mode variant; race pid/prev-name padding,
// resend NaN/future; countdown Arabic digits; copy-suffix/emoji
// Arabic forms; study-speech stale verb + numeric conjugation crash.
// Unwired on purpose: run directly with
// `TZ=Africa/Cairo npx tsx src/tests/review23Round30TeachingWorship20261221.test.ts`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  isWorshipMasterEnabled, setWorshipMasterEnabled,
} from '../services/worship/worshipSync';
import {
  buildInProgressCheckpointSubmission, flushPendingExitCheckpoints,
  resetExitCheckpointDedupeForTesting, sendExitProgressCheckpointKeepalive,
  serializeKeepaliveCheckpointBody,
} from '../shared/homeworkCheckpointSync';
import {
  assertPageImagesBundleExportable, computePageImageChecksum,
  deletePageImageRecord, getPageImageRecord, importPageImagesBundle,
  isValidPageImageBase64, listStoredPageImageIds, savePageImageRecord,
  splitPageImageIntoChunks,
} from '../shared/lernstudioPageImageStore';
import {
  safeParseLernstudioJsonString, validateLernstudioSetForWorksheet,
} from '../shared/lernstudioAiUtils';
import {
  buildTeamScoresMap, buildTemplateCompletionPayload,
  capUltimateTicTacToeScore, computeStreakArcadeMaxScore,
  computeTemplateGameAccuracy, createTemplateAttemptRecorder,
  decideHeartsOutGameEnd, decideTemplateGameEnd, handleGameKeyActivate,
  isPlayableTemplateQuestion, pickGameText, resolveMemoryPairCount,
  resolveNonSpoilerSpeakText, resolveTemplateTeamCount,
} from '../shared/components/games/useTemplateGameQuestions';
import { sanitizeLernstudioGameResult } from '../shared/lernstudioGameResults';
import {
  getHomeworkTrackingItemsByMode, getPendingHomeworkFollowUps,
  isHomeworkAssignmentWithinFollowUpWindow, isHomeworkFollowUpDismissed,
} from '../utils/homeworkFollowUpUtils';
import { preloadHomeworkLinkModule } from '../utils/lessonHomeworkLinkUtils';
await preloadHomeworkLinkModule(); // Bundle E: homework chunk on demand
import {
  deterministicRacePid, mergeRacePrevNames, sanitizeRacePrevNames,
  shouldSendRaceBody,
} from '../services/worship/raceTracker';
import { formatCountdownMinutes } from '../services/worship/prayerTimes';
import {
  normalizeDisplayEmoji, stripCopySuffix,
} from '../shared/lernstudioWorksheetBuilder';
import { ALL_VERBS, buildTeacherStudySpeechText } from '../shared/verbEngine';

const checks: Array<[string, () => void | Promise<void>]> = [];
const check = (name: string, fn: () => void | Promise<void>) => { checks.push([name, fn]); };

const installStorage = () => {
  const store = new Map<string, string>();
  (globalThis as any).window = {
    addEventListener: () => {}, dispatchEvent: () => {},
    location: { search: '', pathname: '/' },
  };
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() { return store.size; },
  };
  (globalThis as any).window.localStorage = (globalThis as any).localStorage;
  return store;
};
const uninstallStorage = () => {
  delete (globalThis as any).window;
  delete (globalThis as any).localStorage;
};

check('worship: App passes raw masterEnabled to the R29 parser', () => {
  const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
  assert.ok(
    app.includes('setWorshipMasterEnabled(notificationSettings?.masterEnabled ?? null)'),
    'App.tsx still coerces masterEnabled before the worship parser');
  assert.ok(!app.includes('setWorshipMasterEnabled(notificationSettings?.masterEnabled !== false)'),
    "masterEnabled:'false' coerced to true in App.tsx");
  const store = installStorage();
  try {
    store.set('dl_notification_settings', JSON.stringify({ masterEnabled: 'false' }));
    setWorshipMasterEnabled('false' as any);
    assert.equal(isWorshipMasterEnabled(), false);
    setWorshipMasterEnabled(null);
    assert.equal(isWorshipMasterEnabled(), false, 'null override must fall back to stored false');
  } finally {
    setWorshipMasterEnabled(null);
    uninstallStorage();
  }
});

check('checkpoint: canonical id in build/serialize, grouped totals, stage-2 variants', () => {
  const built = buildInProgressCheckpointSubmission({
    id: ' s1 ', assignmentId: ' a1 ', totalQuestions: '1,000',
    responses: [{ questionId: 'q1', isCorrect: true }],
  } as any);
  assert.equal(built.id, 's1', 'padded submission id reaches the server doc identity');
  assert.equal(built.assignmentId, 'a1');
  assert.equal(built.totalQuestions, 1000, "grouped total '1,000' collapsed to 1");
  const numeric = buildInProgressCheckpointSubmission({
    id: 123, assignmentId: 456, totalQuestions: '١٬٠٠٠', responses: [],
  } as any);
  assert.equal(numeric.id, '123');
  assert.equal(numeric.totalQuestions, 1000, 'Arabic grouped total collapsed');
  const small = JSON.parse(serializeKeepaliveCheckpointBody({
    id: ' s1 ', assignmentId: ' a1 ', ownerUid: ' u1 ', responses: [],
  }));
  assert.deepEqual([small.id, small.assignmentId, small.ownerUid], ['s1', 'a1', 'u1'],
    'small keepalive body sent padded identity verbatim');
  const big = 'x'.repeat(4000);
  const stage2 = JSON.parse(serializeKeepaliveCheckpointBody({
    id: ' s1 ',
    responses: Array.from({ length: 30 }, (_, i) => ({
      questionId: ` q${i} `, germanWord: big, studentAnswer: big,
      correctAnswer: big, isCorrect: true, timeSpentSeconds: 1,
      missingIndex: '٢', isVerbQuestion: 'false', verbId: ' v1 ',
    })),
  } as any));
  assert.equal(stage2.id, 's1');
  assert.equal(stage2.responses[0].questionId, 'q0');
  assert.equal(stage2.responses[0].missingIndex, 2, 'Arabic missingIndex dropped in compaction');
  assert.equal(stage2.responses[0].isVerbQuestion, undefined,
    "isVerbQuestion:'false' compacted to true");
  assert.equal(stage2.responses[0].verbId, 'v1');
});

check('checkpoint: keepalive dedupe/flush treat padded id as same submission', async () => {
  const store = installStorage();
  const bodies: string[] = [];
  const realFetch = globalThis.fetch;
  (globalThis as any).fetch = async (_url: string, init: any) => {
    bodies.push(String(init.body));
    return { ok: true, status: 200 };
  };
  try {
    resetExitCheckpointDedupeForTesting();
    const sub: any = {
      id: ' sub9 ', assignmentId: ' a9 ', status: 'in_progress',
      completedAt: 'false', totalQuestions: 10,
      responses: [{ questionId: 'q1', studentAnswer: 'Hund', isCorrect: true }],
    };
    assert.equal(await sendExitProgressCheckpointKeepalive(sub), true,
      "completedAt:'false' blocked the exit checkpoint");
    assert.equal(JSON.parse(bodies[0]).id, 'sub9', 'keepalive payload id padded');
    assert.equal(await sendExitProgressCheckpointKeepalive({ ...sub, id: 'sub9' }), false,
      'clean twin re-sent identical progress (dedupe split by padding)');
    assert.equal(bodies.length, 1);
    // Legacy pending entry: padded storage key + padded body id.
    store.set('gluck_hw_pending_checkpoint_ legacy1 ', JSON.stringify({
      bodyJson: JSON.stringify({ id: ' legacy1 ', assignmentId: ' a1 ', status: 'in_progress', responses: [] }),
      savedAt: new Date().toISOString(),
    }));
    assert.equal(await flushPendingExitCheckpoints(), 1, 'legacy padded pending never flushed');
    assert.equal(JSON.parse(bodies[bodies.length - 1]).id, 'legacy1',
      'flushed pending body kept padded id');
    assert.equal(store.size, 0, 'legacy padded pending key left behind to re-send forever');
  } finally {
    (globalThis as any).fetch = realFetch;
    resetExitCheckpointDedupeForTesting();
    uninstallStorage();
  }
});

check('page images: split canonicalises id/mime/numerics, Arabic chunk size', () => {
  const chunks = splitPageImageIntoChunks({
    id: ' img1 ', fileName: 'x', mimeType: 'image/svg+xml',
    base64Data: 'QUJD'.repeat(2000), sizeBytes: '٦٠٠٠',
    width: NaN, height: Infinity, createdAt: Date.now() + 864e5,
  } as any, '٥٠٠٠' as any);
  assert.ok(chunks.length >= 2, 'Arabic chunk size produced no chunks (image lost)');
  assert.equal(chunks[0].imageId, 'img1');
  assert.equal(chunks[0].mimeType, 'image/jpeg', 'script-bearing mime rode the chunk');
  assert.equal(chunks[0].sizeBytes, 6000);
  assert.equal(chunks[0].width, undefined);
  assert.equal(chunks[0].height, undefined);
  assert.ok(chunks[0].createdAt <= Date.now(), 'future createdAt rode the chunk');
  assert.equal(isValidPageImageBase64(null as any), false);
  assert.equal(isValidPageImageBase64('QUJD\nREVG'), true, 'line-wrapped base64 rejected');
});

check('page images: export gate refuses what import would skip', () => {
  const good = {
    id: 'a', fileName: 'x', mimeType: 'image/png', base64Data: 'QUJD',
    sizeBytes: 3, createdAt: 1, checksum: computePageImageChecksum('QUJD'),
  };
  for (const images of [
    [good, { ...good, id: ' a ' }],
    [{ ...good, base64Data: '!!!', checksum: computePageImageChecksum('!!!') }],
    [{ ...good, mimeType: 'image/svg+xml' }],
    [{ ...good, checksum: 'wrong' }],
    [{ ...good, id: '  ' }],
  ]) {
    assert.throws(
      () => assertPageImagesBundleExportable(
        { app: 'GlueckPageImages', version: '1', exportedAt: '', images } as any),
      'export passed a bundle import would partly skip');
  }
});

check('page images: padded id is one record; import numerics sane', async () => {
  await savePageImageRecord({
    id: ' pad30 ', fileName: 'x', mimeType: 'image/svg+xml',
    base64Data: 'QUJD', sizeBytes: 3, createdAt: 1,
  } as any);
  const rec = await getPageImageRecord('pad30');
  assert.equal(rec?.id, 'pad30', 'padded save / clean get split the record');
  assert.equal(rec?.mimeType, 'image/jpeg');
  assert.ok((await listStoredPageImageIds()).includes('pad30'));
  await deletePageImageRecord(' pad30 ');
  assert.equal(await getPageImageRecord('pad30'), null, 'padded delete missed');
  const res = await importPageImagesBundle({ images: [{
    id: 777001, fileName: 42, mimeType: 'image/png', base64Data: 'QUJD',
    sizeBytes: true, width: '٨٠٠', height: '600', createdAt: '٥٠٠٠',
  }] } as any);
  assert.equal(res.importedCount, 1);
  const imported = await getPageImageRecord('777001');
  assert.equal(imported?.sizeBytes, 3, 'boolean sizeBytes imported as 1 byte');
  assert.equal(imported?.width, 800, 'Arabic width dropped');
  assert.equal(imported?.createdAt, 5000, 'Arabic createdAt replaced with now');
  await deletePageImageRecord('777001');
});

check('ai json: array in prose, Arabic digits outside strings', () => {
  assert.deepEqual(
    safeParseLernstudioJsonString('Here is it: [{"german":"Hund"}] done'),
    [{ german: 'Hund' }], 'array payload unwrapped to its first object');
  const parsed = safeParseLernstudioJsonString('{"count": ٥, "label": "٥ كلمات"}');
  assert.equal(parsed.count, 5, 'Arabic-digit JSON number threw');
  assert.equal(parsed.label, '٥ كلمات', 'Arabic digits inside a string were rewritten');
  assert.throws(() => safeParseLernstudioJsonString(42 as any), /فارغ/);
});

check('worksheet validation: junk/archived/B1/article variants warn', () => {
  const res = validateLernstudioSetForWorksheet({
    level: 'B1', archived: true,
    items: [
      null, { german: 42 },
      { german: 'Hund', article: ' Der ', plural: ' ' },
      { german: 'Katze', article: 'die', plural: 'Katzen' },
      { german: 'Vogel', article: 'der', plural: 'Vögel' },
    ],
  } as any);
  assert.ok(res.warnings.length >= 3,
    `junk/archived/B1 set validated clean: ${JSON.stringify(res.warnings)}`);
  assert.equal(res.repairedSet.items?.length, 3, 'junk items kept in repaired set');
  assert.equal((res.repairedSet.items?.[0] as any)?.article, 'der');
});

check('template games: Arabic/string numerics and false-string flags', () => {
  assert.equal(computeTemplateGameAccuracy('٦' as any, '١٠' as any), 60);
  const rec = createTemplateAttemptRecorder();
  rec.record('false' as any, ' 1 ');
  rec.record(true, 1);
  rec.record(true, null as any);
  rec.record(false, null as any);
  assert.deepEqual(rec.counts(), { correct: 1, total: 3 },
    "isCorrect:'false' counted correct / padded+null keys split attempts");
  assert.equal(resolveTemplateTeamCount(
    { rosterMode: 'individual_roster', teamNames: ['A', 'B', 'C'] } as any), 3);
  assert.equal(resolveTemplateTeamCount({ gameMode: 'pvp-4teams' } as any), 4);
  assert.equal(resolveTemplateTeamCount({ gameMode: 'pvp_٤teams' } as any), 4);
  assert.deepEqual(buildTeamScoresMap(['A', 'B'], ['٥٠' as any, '1,000' as any]),
    { A: 50, B: 1000 });
  const payload = buildTemplateCompletionPayload(
    { score: '٨٠', maxScore: '١٠٠', passed: 'false',
      teamScores: { A: '٥٠' } } as any, 80);
  assert.equal(payload.passed, false, "passed:'false' passed at 80%");
  assert.deepEqual([payload.score, payload.maxScore, payload.teamScores?.A], [80, 100, 50]);
  assert.equal(decideTemplateGameEnd('٨٠' as any).showVictory, true);
  assert.equal(decideHeartsOutGameEnd('7' as any, '10' as any).passed, true);
  assert.ok(computeStreakArcadeMaxScore('١٠' as any) > 0);
  assert.equal(capUltimateTicTacToeScore('٥٠٠' as any), 400);
  assert.equal(resolveMemoryPairCount('١٠' as any, 'صعب'), 10);
  assert.equal(pickGameText('arabic', 'ar', 'en', 'de'), 'ar');
  assert.equal(pickGameText('deutsch', 'ar', 'en', 'de'), 'de');
  let activations = 0;
  handleGameKeyActivate({ key: 'Spacebar', preventDefault: () => {} } as any, () => { activations++; });
  handleGameKeyActivate({ key: 'enter', preventDefault: () => {} } as any, () => { activations++; });
  assert.equal(activations, 2, 'legacy/lowercase activation keys dead');
  assert.equal(isPlayableTemplateQuestion(
    { choices: [{ isCorrect: 'false' }, { isCorrect: false }] } as any), false,
    "isCorrect:'false' made an unwinnable question playable");
});

check('template games: spoiler guard type variants + junk candidate', () => {
  assert.equal(resolveNonSpoilerSpeakText(
    { type: 'missing-letter', correctAnswer: 'Hund', itemRef: { german: 'Hund' } }), '',
    'missing-letter variant spoke the unmasked word');
  assert.equal(resolveNonSpoilerSpeakText(
    { type: 'article', correctAnswer: 'der', itemRef: { german: 'der Hund' } }), 'Hund',
    'article variant spoke the asked article');
  assert.equal(resolveNonSpoilerSpeakText(
    { type: 'de_to_ar', correctAnswer: 'x', itemRef: { german: 42 as any } }), '');
});

check('game results: numeric ids, percent/grouped, camel mode, seconds stamp', () => {
  const r = sanitizeLernstudioGameResult({
    id: 123, setId: 456, gameMode: 'wordNinja', score: '1,000',
    maxScore: '١٬٠٠٠', accuracy: '60%', passed: 'yes',
    playedAt: 1766000000, durationSeconds: '٩٠',
    teamScores: { A: true, B: '1,000' },
  } as any);
  assert.ok(r, 'numeric-id result dropped');
  assert.deepEqual([r!.id, r!.setId, r!.gameMode], ['123', '456', 'word_ninja']);
  assert.deepEqual([r!.score, r!.accuracy, r!.passed], [1000, 60, true]);
  assert.equal(r!.playedAt, 1766000000000, 'seconds playedAt read as 1970 ms');
  assert.deepEqual(r!.teamScores, { A: 0, B: 1000 });
});

check('follow-up: archived-yes/tombstone, sentAt false, numeric ids', () => {
  const now = new Date('2026-12-21T10:00:00');
  const lessons: any[] = [
    { id: 'l1', groupId: 'g1', date: '2026-12-20', time: '10:00',
      status: 'completed', homeworkFollowUpSentAt: 'false', report: {} },
    { id: 'l2', groupId: 'g1', date: '2026-12-22', time: '10:00', status: 'scheduled' },
  ];
  assert.equal(getPendingHomeworkFollowUps(lessons, [{ id: 'g1', name: 'G' }] as any, now).length, 1,
    "homeworkFollowUpSentAt:'false' suppressed the follow-up");
  for (const gone of [{ archived: 'yes' }, { isArchived: true }, { deletedAt: '2026-12-01' }]) {
    assert.equal(getPendingHomeworkFollowUps(
      lessons, [{ id: 'g1', name: 'G', ...gone }] as any, now).length, 0,
      `tombstone ${JSON.stringify(gone)} still got a follow-up`);
  }
  const numericLessons = lessons.map((l) => ({ ...l, groupId: 123, homeworkFollowUpSentAt: undefined }));
  assert.equal(getPendingHomeworkFollowUps(
    numericLessons, [{ id: '123', name: 'G' }] as any, now).length, 1,
    'numeric groupId never matched its string group');
});

check('follow-up: window shapes, dismissed stamps, mode variant', () => {
  const old = Date.now() - 30 * 864e5;
  assert.equal(isHomeworkAssignmentWithinFollowUpWindow({ createdAt: old } as any), false,
    'numeric epoch createdAt stayed in the window forever');
  assert.equal(isHomeworkAssignmentWithinFollowUpWindow(
    { createdAt: { seconds: Math.floor(old / 1000) } } as any), false,
    'Firestore-seconds createdAt stayed in the window forever');
  assert.equal(isHomeworkAssignmentWithinFollowUpWindow(
    { createdAt: new Date().toISOString() }, NaN), true, 'NaN now hid every follow-up');
  const store = installStorage();
  try {
    store.set('glueck_hw_followup_dismissed_v1', JSON.stringify({
      ' a1 ': String(Date.now()), a2: Date.now(),
    }));
    assert.equal(isHomeworkFollowUpDismissed('a1'), true, 'padded dismissed key missed');
    assert.equal(isHomeworkFollowUpDismissed('a2'), true, 'string dismissed stamp dropped');
  } finally { uninstallStorage(); }
  const hw: any = {
    id: 'hw1', title: 'HW', status: 'active', groupId: 'g1',
    audienceMode: 'group', questionCount: 10,
    createdAt: '2026-12-20T10:00:00.000Z',
    rosterSnapshot: [{ studentId: 's1', studentName: 'A' }],
  };
  const items = getHomeworkTrackingItemsByMode({
    lessons: [], groups: [{ id: 'g1', name: 'G' }],
    students: [{ id: 's1', name: 'A', groupId: 'g1' }],
    assignments: [hw], submissions: [],
    now: new Date('2026-12-21T10:00:00'),
  } as any, ' Online ' as any);
  assert.equal(items.length, 1, "mode ' Online ' returned the normal list");
  assert.equal(items[0].hasOnlineHomework, true);
});

check('race: pid/prev-name canonical, resend NaN/future', () => {
  assert.equal(deterministicRacePid(' بودا '), deterministicRacePid('بودا'),
    'padded race name minted a second board pid');
  assert.equal(deterministicRacePid('بو\u200dدا'), deterministicRacePid('بودا'));
  assert.deepEqual(sanitizeRacePrevNames(['بودا', ' بودا ', 'بو\u200dدا']), ['بودا']);
  assert.deepEqual(
    mergeRacePrevNames([' بودا ', null, 42] as any, ['بودا', 'أحمد', ' أحمد '], 'بودا'),
    ['أحمد'], 'merge kept padded/junk prev names (current name resurrected)');
  assert.equal(shouldSendRaceBody('a', 'a', NaN, Date.now()), true,
    'NaN last-send stamp wedged race resend off');
  assert.equal(shouldSendRaceBody('a', 'a', Date.now() + 864e5, Date.now()), true,
    'future last-send stamp wedged race resend off');
  assert.equal(shouldSendRaceBody('a', 'a', Date.now(), Date.now()), false);
});

check('worship/worksheet text: countdown + copy suffix + emoji Arabic forms', () => {
  assert.equal(formatCountdownMinutes('٥٤٠٠٠٠٠' as any), '01:30');
  assert.equal(formatCountdownMinutes('5,400,000' as any), '01:30');
  assert.deepEqual(
    ['Wohnen (Copy 2)', 'Wohnen (نسخة ٢)', 'Wohnen (٢)', 'Wohnen (Kopie 2)']
      .map((x) => stripCopySuffix(x)),
    ['Wohnen', 'Wohnen', 'Wohnen', 'Wohnen']);
  assert.deepEqual(normalizeDisplayEmoji('٢٠'), { text: '20', isNumberBadge: true });
});

check('study speech: stale explicit verb ignored, numeric conjugation safe', () => {
  const gehen = ALL_VERBS.find((v) => v.infinitive === 'gehen')!;
  assert.equal(buildTeacherStudySpeechText({ german: 'Hund' } as any, gehen as any), 'Hund',
    'stale explicit verb spoke its conjugation for another item');
  const spoken = buildTeacherStudySpeechText(
    { german: 'xyzabc', conjugation: { ich: 42, du: 'x' } } as any);
  assert.ok(spoken.includes('du x'), `numeric conjugation crashed/lost: ${spoken}`);
});

let failed = 0;
for (const [name, fn] of checks) {
  try {
    await fn();
    console.log(`ok - ${name}`);
  } catch (err) {
    failed++;
    console.error(`FAIL - ${name}: ${(err as Error).message}`);
  }
}
console.log(`${checks.length - failed}/${checks.length} checks passed`);
if (failed > 0) process.exit(1);
