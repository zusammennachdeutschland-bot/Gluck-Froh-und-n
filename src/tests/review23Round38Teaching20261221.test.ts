// Review23 ROUND38 teaching/games/homework/worship — 2026-12-21.
// Fresh variants: server submission isCorrect/maxAttempts/target counts,
// game audio config flags, race sanitize bits, countdown/weather flags,
// game-result passed/difficulty/mode/team/id, certificate attendance
// Arabic/numeric/fullwidth, A2 badge/validate/filter spellings,
// homework modal/view + cloud-sync raw flags, template attempt flag.
// ß never folded. Archived not assignable. sanitizeDocId collisions
// are a known partial, not re-counted.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round38Teaching20261221.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeRaceStore, raceDayScore, validateBoardResponse, mergeRaceBoardIntoStore, sanitizeRacePrevNames } from '../services/worship/raceTracker';
import { formatCountdown } from '../services/worship/prayerTimes';
import { parseWeather, weatherKind } from '../services/worship/weather';
import { sanitizeLernstudioGameResult } from '../shared/lernstudioGameResults';
import { countStudentAttendanceForCertificate } from '../utils/certificateUtils';
import { buildWorksheetData } from '../shared/lernstudioWorksheetBuilder';
import { validateLernstudioSetForWorksheet } from '../shared/lernstudioAiUtils';
import { filterVerbs, buildLernstudioSetFromVerbs, verbEntryToLernstudioItem, ALL_VERBS } from '../shared/verbEngine';
import { isRandomPickerCandidate } from '../shared/RandomStudentPickerModal';
import { isHomeworkSubmissionCompleted, isHomeworkSubmissionInProgress } from '../shared/homeworkStorageSync';
import { collectWrongWordsFromSubmissions, reviewListStorageKey, dismissedReviewKeysStorageKey } from '../utils/homeworkIdeas';
import { nonEmptyCertText, sanitizeCertificateFilename } from '../utils/certificateExportUtils';
import { matchesGradeFilter } from '../shared/lernstudioTranslations';
import { createTemplateAttemptRecorder } from '../shared/components/games/useTemplateGameQuestions';
import {
  InMemoryAdminFirestore, setAdminFirestoreOverrideForTesting,
  resetAdminFirestoreForTesting, saveAuthoritativeSubmission,
} from '../server/firebaseAdmin';

const checks: Array<[string, () => void | Promise<void>]> = [];
const check = (name: string, fn: () => void | Promise<void>) => { checks.push([name, fn]); };

check('server: isCorrect variants score, maxAttempts/target Arabic counts', async () => {
  const db = new InMemoryAdminFirestore();
  setAdminFirestoreOverrideForTesting(db as any);
  try {
    const parent: any = {
      id: 'hw38', ownerUid: 'teacher38', isActive: true, status: 'active',
      title: 'HW', maxAttempts: '١', targetQuestionCount: '٤',
    };
    const saved: any = (await saveAuthoritativeSubmission({
      id: 'sub38', assignmentId: 'hw38', studentId: 'st1', status: 'completed',
      attemptNumber: 1, totalQuestions: 4,
      responses: [
        { questionId: 'q1', isCorrect: 'false' },
        { questionId: 'q2', isCorrect: 'لا' },
        { questionId: 'q3', isCorrect: 'نعم' },
        { questionId: 'q4', isCorrect: 'ｔｒｕｅ' },
      ],
    } as any, parent)).submission;
    assert.equal(saved.correctAnswersCount, 2, `isCorrect variants scored ${saved.correctAnswersCount}`);
    assert.equal(saved.scorePercentage, 50);
    assert.equal(saved.goldEarned, 20);
    // maxAttempts:'١' = one completed attempt: a second completion rejects.
    await assert.rejects(
      saveAuthoritativeSubmission({
        id: 'sub38b', assignmentId: 'hw38', studentId: 'st1', status: 'completed',
        attemptNumber: 2, responses: [{ questionId: 'q1', isCorrect: true }],
      } as any, parent),
      (e: any) => e.status === 409 || /attempt/i.test(String(e.message)),
      "maxAttempts:'١' granted a second completed attempt");
  } finally {
    resetAdminFirestoreForTesting();
  }
});

check('games: audio config variant-false silences, no raw flag reads', () => {
  const audio = readFileSync('src/shared/lernstudioAudioUtils.ts', 'utf8');
  assert.ok(audio.includes('export function isGameAudioEnabled'),
    'shared game-audio flag helper missing');
  for (const file of [
    'src/shared/components/LernstudioGameRunner.tsx',
    'src/shared/components/games/useTemplateGameQuestions.ts',
    'src/shared/components/games/LernstudioBalloonPopGame.tsx',
    'src/shared/components/games/LernstudioWhackAMoleGame.tsx',
    'src/shared/components/games/LernstudioWhatsInTheBoxGame.tsx',
    'src/shared/components/games/LernstudioWordNinjaGame.tsx',
  ]) {
    const src = readFileSync(file, 'utf8');
    assert.ok(!/enable(Audio|SoundFx) !== false/.test(src), `${file} raw !==false audio flag`);
    assert.ok(!/enable(Audio|SoundFx) \?\? true/.test(src), `${file} raw ??true audio flag`);
    assert.ok(src.includes('isGameAudioEnabled'), `${file} must use shared helper`);
  }
});

check('race sanitize: نعم/fullwidth/on bits + Arabic suppressed survive', () => {
  const store = normalizeRaceStore({
    '2026-12-18': {
      p: ['نعم', 'true', 'ｔｒｕｅ', 1, 2], a: '٣',
      q: 'نعم', t: 'ｔｒｕｅ', k: 'on', f: 'yes', s: '٣',
    },
  } as any);
  const day: any = store['2026-12-18'];
  assert.deepEqual(day.p, [1, 1, 1, 1, 2], 'variant prayer bits sanitised to 0');
  assert.deepEqual([day.q, day.t, day.k, day.f], [1, 1, 1, 1]);
  assert.equal(day.s, 3, "suppressed:'٣' dropped");
  assert.equal(raceDayScore(day, '2026-12-18'), 10); // Friday: Kahf counts
  const off = normalizeRaceStore({
    '2026-12-18': { p: ['لا', 'false', 'off', 0, '٠'], q: 'لا', t: 'off' },
  } as any)['2026-12-18'] as any;
  assert.deepEqual(off.p, [0, 0, 0, 0, 0]);
  assert.deepEqual([off.q, off.t], [0, 0]);
});

check('worship: countdown short + weather is_day/city variants', () => {
  for (const v of ['نعم', '١', 'ｔｒｕｅ', 'on', 'yes', 'أيوه']) {
    assert.equal(formatCountdown(65000, v as any), '01:05', `short:${v}`);
  }
  assert.equal(formatCountdown(65000, 'لا' as any), '00:01:05');
  const payload = (is_day: any) => ({
    current: {
      temperature_2m: 25, apparent_temperature: 24, relative_humidity_2m: 40,
      wind_speed_10m: 10, weather_code: 0, is_day,
    },
    daily: { temperature_2m_max: [28], temperature_2m_min: [15] },
  });
  for (const v of ['on', 'أيوه', 'ايوه']) {
    assert.equal(parseWeather(payload(v), 'cairo')?.isDay, true, `is_day:${v}`);
    assert.equal(weatherKind(0, v as any), 'clear-day', `weatherKind isDay:${v}`);
  }
  assert.equal(parseWeather(payload(1), 'ｃａｉｒｏ')?.cityId, 'cairo',
    'fullwidth cityId stored unmatched');
});

check('game result: passed/difficulty/mode/team/id variants canonicalise', () => {
  for (const v of ['نعم', 'on', '١', 'ｔｒｕｅ']) {
    const r: any = sanitizeLernstudioGameResult({
      id: 'ｒ１', setId: 'ｓ１', gameMode: 'ｗｏｒｄ＿ｎｉｎｊａ',
      score: 8, maxScore: 10, accuracy: 80, passed: v,
      playedAt: Date.now(), difficulty: 'صعب',
      teamScores: { 'Ｈｕｎｄ': 5, 'Hu\u200bnd': 7 },
    } as any);
    assert.equal(r.passed, true, `passed:${v} at 80% failed`);
    assert.equal(r.id, 'r1');
    assert.equal(r.setId, 's1');
    assert.equal(r.gameMode, 'word_ninja');
    assert.equal(r.difficulty, 'hard', "difficulty:'صعب' kept raw");
    assert.deepEqual(r.teamScores, { Hund: 7 }, 'fullwidth/ZW team twins split');
  }
  const failed: any = sanitizeLernstudioGameResult({
    id: 'r2', setId: 's1', gameMode: 'quiz', score: 8, accuracy: 80,
    passed: 'لا', playedAt: Date.now(),
  } as any);
  assert.equal(failed.passed, false);
});

check('certificates: attendance Arabic/numeric/fullwidth variants count', () => {
  const lessons: any = [
    { id: 'l1', status: 'مكتملة', groupId: 'g1', report: { studentAttendance: { '42': 'متاخر' } } },
    { id: 'l2', status: 'completed', groupId: 'g1', report: { studentAttendance: { 42: 'غايب' } } },
    { id: 'l3', status: 'ｃｏｍｐｌｅｔｅｄ', groupId: 'g1', report: { studentAttendance: { '４２': 'حاضر' } } },
    { id: 'l4', status: 'ملغاة', groupId: 'g1', report: { studentAttendance: { '42': 'present' } } },
  ];
  for (const sid of ['42', 42, '４２']) {
    assert.deepEqual(
      countStudentAttendanceForCertificate(lessons, sid as any, 'g1', null, null),
      { presentCount: 1, lateCount: 1, absentCount: 1 },
      `studentId:${String(sid)} attendance miscounted`);
  }
});

check('A2 cap: badge/validate/filter/grade level spellings', () => {
  const set: any = {
    id: 's1', title: 'Tiere', level: 'Ａ２',
    items: [{ id: 'i1', german: 'der Hund', arabic: 'كلب', article: 'der' }],
  };
  assert.equal(buildWorksheetData(set, {} as any).level, 'A2',
    "level:'Ａ２' badge demoted to A1");
  assert.equal(buildWorksheetData({ ...set, level: 'Ｂ１' }, {} as any).level, 'A2',
    "level:'Ｂ１' badge not capped at A2");
  for (const lvl of ['Ｂ１', 'B١', 'B 1', 'Level B1']) {
    const warnings = validateLernstudioSetForWorksheet({ ...set, level: lvl }).warnings;
    assert.ok(warnings.some((w) => w.includes('A2')),
      `level:${lvl} validated without above-A2 warning`);
  }
  for (const lvl of ['ａ２', 'A٢', 'A 2']) {
    assert.ok(filterVerbs({ levels: [lvl] } as any).length > 0,
      `filterVerbs levels:['${lvl}'] matched nothing`);
    assert.ok(filterVerbs({ levels: [lvl] } as any).every((v) => v.level === 'A2'));
  }
  assert.equal(matchesGradeFilter({ level: 'Ａ２' } as any, 'level_a2'), true);
  assert.equal(matchesGradeFilter({ level: 'A٢' } as any, 'level_a2'), true);
  assert.equal(matchesGradeFilter({ level: 'Ｂ１' } as any, 'level_a2'), false);
});

check('homework surfaces: no raw isActive/status/allowReplay/cloud flags', () => {
  const modal = readFileSync('src/shared/components/LernstudioHomeworkModal.tsx', 'utf8');
  assert.ok(!modal.includes("isActive === false"), 'modal raw isActive compare');
  assert.ok(!modal.includes("status === 'closed'"), 'modal raw closed compare');
  assert.ok(!modal.includes('allowReplay === false'), 'modal raw allowReplay compare');
  assert.ok(!modal.includes('cloudSynced !== false'), 'modal raw cloudSynced compare');
  const view = readFileSync('src/shared/components/LernstudioView.tsx', 'utf8');
  assert.ok(!view.includes('hasArticles !== false'), "copy hasArticles:'false' enabled");
  assert.ok(!view.includes('sentenceBuilderSupported !== false'),
    "copy sentenceBuilderSupported:'false' enabled");
  const cloud = readFileSync('src/shared/firebaseCloudSync.ts', 'utf8');
  assert.ok(!cloud.includes('Boolean(r?.isCorrect)'), "cloud isCorrect:'false' correct");
  assert.ok(!cloud.includes('Boolean(submission.completedStudyPhase)'),
    "completedStudyPhase:'false' completed");
  assert.ok(!cloud.includes('Boolean(data.hasMore)'), "hasMore:'false' paginated forever");
});

check('template attempts: نعم/fullwidth correct, لا wrong', () => {
  const rec = createTemplateAttemptRecorder();
  rec.record('نعم' as any, 'q1');
  rec.record('ｔｒｕｅ' as any, 'q2');
  rec.record('لا' as any, 'q3');
  assert.deepEqual(rec.counts(), { correct: 2, total: 3 });
});

check('verb set build: A1/setKind/flag spellings canonical, compact لا full', () => {
  const verb: any = ALL_VERBS.find((v: any) => v.level === 'A1');
  for (const lvl of ['Ａ１', 'a١', 'A 1', 'Level A1']) {
    const set: any = buildLernstudioSetFromVerbs({ id: 's', title: 'T', verbs: [verb], level: lvl } as any);
    assert.equal(set.level, 'A1', `level:${lvl} promoted to A2`);
    assert.equal(set.difficulty, 'easy');
  }
  for (const [kind, want] of [['verb-group', 'verb_group'], ['Verb_Group', 'verb_group'], ['أفعال', 'verb_group'], [' mixed ', 'mixed'], ['مختلط', 'mixed']] as const) {
    const set: any = buildLernstudioSetFromVerbs({ id: 's', title: 'T', verbs: [verb], setKind: kind } as any);
    assert.equal(set.setKind, want, `setKind:${kind} kept raw`);
  }
  for (const f of ['false', 'لا', 'off']) {
    const set: any = buildLernstudioSetFromVerbs({ id: 's', title: 'T', verbs: [verb], includeEntriesSnapshot: f, compactItems: f } as any);
    assert.equal(set.verbEntriesSnapshot, undefined, `snapshot:${f} attached`);
    assert.ok(set.items[0].conjugation, `compact:${f} dropped conjugation`);
  }
  const full: any = verbEntryToLernstudioItem(verb, { compact: 'لا', includeVerbEntry: 'لا' } as any);
  assert.ok(full.conjugation && !full.verbEntry, 'compact/include لا read truthy');
});

check('random picker: archived variants out, deleted لا stays in', () => {
  for (const s of [
    { name: 'A', status: ' مؤرشف ' }, { name: 'B', status: 'ARCHIVED' },
    { name: 'C', archived: 'نعم' }, { name: 'D', isArchived: 'ｔｒｕｅ' },
    { name: 'E', deleted: 'محذوف' }, { name: 'F', deletedAt: '2026-12-01' },
    { name: 'G', status: 'gelöscht' },
  ]) assert.equal(isRandomPickerCandidate(s as any), false, `${s.name} resurfaced in picker`);
  for (const s of [
    { name: 'H', deleted: 'لا' }, { name: 'I', archived: 'false' },
    { name: 'J', status: 'نشط' }, { name: 'K' },
  ]) assert.equal(isRandomPickerCandidate(s as any), true, `${s.name} wrongly excluded`);
  assert.equal(isRandomPickerCandidate({ name: ' \u200b ' } as any), false);
});

check('homework submission status: completed/in-progress variants, لا stamp', () => {
  for (const st of ['مكتملة', ' Completed ', 'ｃｏｍｐｌｅｔｅｄ', 'abgeschlossen', 'done']) {
    assert.equal(isHomeworkSubmissionCompleted({ status: st } as any), true, `status:${st}`);
  }
  assert.equal(isHomeworkSubmissionCompleted({ completedAt: '2026-12-20' } as any), true);
  assert.equal(isHomeworkSubmissionCompleted({ status: 'in_progress', completedAt: 'لا' } as any), false);
  assert.equal(isHomeworkSubmissionCompleted({ completedAt: 'false' } as any), false);
  for (const st of ['جارية', ' In Progress ', 'ｉｎ＿ｐｒｏｇｒｅｓｓ', 'in-progress']) {
    assert.equal(isHomeworkSubmissionInProgress({ status: st } as any), true, `status:${st}`);
  }
  for (const file of [
    'src/shared/homeworkStorageSync.ts', 'src/shared/firebaseCloudSync.ts',
    'src/shared/components/LernstudioHomeworkModal.tsx',
  ]) {
    const src = readFileSync(file, 'utf8');
    assert.ok(!/\.status === '(completed|in_progress)'/.test(src), `${file} raw submission status`);
    assert.ok(!/Boolean\([^)]*\.completedAt\)/.test(src), `${file} Boolean(completedAt)`);
  }
});

check('homework review ids: Arabic/fullwidth student id one list, filter matches', () => {
  assert.equal(reviewListStorageKey(' ٤٢ '), reviewListStorageKey('42'));
  assert.equal(reviewListStorageKey('４２'), reviewListStorageKey('42'));
  assert.equal(dismissedReviewKeysStorageKey('42\u200b'), dismissedReviewKeysStorageKey('42'));
  const wrong = collectWrongWordsFromSubmissions([
    { studentId: '٤٢', responses: [{ germanWord: 'der Hund', isCorrect: 'لا' }] },
  ] as any, { studentIds: ['42'] });
  assert.equal(wrong.length, 1, 'Arabic-digit student id filtered out of review');
});

check('certificates: fullwidth filename/ext, invisible-only text falls back', () => {
  assert.equal(sanitizeCertificateFilename('Ａｌｉ', 'ＰＤＦ'), 'Ali.pdf');
  assert.equal(sanitizeCertificateFilename('Ali', '.ｐｎｇ'), 'Ali.png');
  assert.equal(nonEmptyCertText(' \u200b\u0640 ', 'Herr Abdul-rahman'), 'Herr Abdul-rahman');
  assert.equal(nonEmptyCertText('بودا', 'FB'), 'بودا');
});

check('games surfaces: disabled/requiresArticles/hasArticles/difficulty not raw', () => {
  const portal = readFileSync('src/shared/components/LernstudioGamesPortalView.tsx', 'utf8');
  assert.ok(!portal.includes('Boolean(game.requiresArticles'), "requiresArticles:'false' disabled game");
  const setup = readFileSync('src/shared/components/LernstudioGameSetupScreen.tsx', 'utf8');
  assert.ok(!setup.includes('Boolean(item.disabled)'), "disabled:'false' disabled option");
  assert.ok(!setup.includes("set.difficulty === 'easy'"), "difficulty:'صعب'/fullwidth reset to medium");
  assert.ok(!setup.includes('hasSelfContainedContent === true'), "hasSelfContained:'نعم' raised minimum");
  const editor = readFileSync('src/shared/components/LernstudioSetEditorModal.tsx', 'utf8');
  assert.ok(!editor.includes('setToEdit?.hasArticles ?? true'), "hasArticles:'false' edited as true");
});

check('race: tatweel/diacritic بودا board row merges, prev dedupes', () => {
  const board = validateBoardResponse({
    show: true,
    players: [{ pid: 'p1', name: 'بـُودا', today: 3, week: 3, total: 3, seen: 0, days: { '2026-12-21': 3 } }],
  });
  assert.equal(board.players[0]?.name, 'بودا', 'board name not exactly بودا');
  const merged = mergeRaceBoardIntoStore({}, board, 'بودا', '2026-12-21');
  assert.equal(raceDayScore(merged['2026-12-21'], '2026-12-21'), 3, 'tatweel row did not merge');
  assert.deepEqual(sanitizeRacePrevNames(['بـودا', 'بودا\u200b', 'عماد']), ['بودا', 'عماد']);
});

check('homework sync flags: cloudSynced/includeGrammarStudy/maxAttempts not raw', () => {
  const sync = readFileSync('src/shared/homeworkStorageSync.ts', 'utf8');
  assert.ok(!/\.cloudSynced === false|\.cloudSynced !== false/.test(sync),
    "cloudSynced:'false' never retried / counted synced");
  assert.ok(!sync.includes('includeGrammarStudy === false'),
    "includeGrammarStudy:'لا' still sent grammar study");
  const modal = readFileSync('src/shared/components/LernstudioHomeworkModal.tsx', 'utf8');
  assert.ok(!modal.includes('Boolean(confirmRes.cloudSynced'), "cloudSynced:'false' showed synced");
  assert.ok(!modal.includes('Boolean(retryRes.cloudSynced'), "retry cloudSynced:'false' showed synced");
  assert.ok(!modal.includes('cloudSyncOk === false'), "cloudSyncOk:'لا' hid sync error");
  assert.ok(!modal.includes('maxAttempts === 1'), "maxAttempts:'١' replay shown allowed");
});


let failed = 0;
for (const [name, fn] of checks) {
  try { await fn(); console.log(`ok - ${name}`); }
  catch (e) { failed++; console.log(`FAIL - ${name}: ${(e as Error).message}`); }
}
console.log(`${checks.length - failed}/${checks.length} passed`);
if (failed) process.exit(1);
