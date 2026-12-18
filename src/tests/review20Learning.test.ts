import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  evaluateRecordingMatchAgainstLessons,
  recordConfirmedGrainGroupLearning,
  loadGrainGroupLearningRecords,
  saveGrainGroupLearningRecords,
  evaluateGroupLearningBoostForCandidate
} from '../services/grainService';
import {
  findTrustedGrainRecordingForLesson,
  findPairedGrainRecording,
  isGrainPart2PossiblyPending,
  GRAIN_PART2_PENDING_WINDOW_MS
} from '../components/GrainTitlePicker';
import { isQuestionTypePoolEmpty } from '../shared/components/LernstudioGameSetupScreen';
import {
  applyGrammarExampleEdit,
  applyGrammarExerciseEdit,
  applyGrammarRuleEdit,
  applySetItemGermanEdit,
  describeKindSwitchLosses
} from '../shared/components/LernstudioSetEditorModal';
import { countMissingSelectedIds } from '../shared/components/LernstudioHomeworkModal';
import { isAcceptedExtractionImageFile } from '../shared/components/LernstudioAiModal';
import {
  isValidMissingLetterMask,
  extractMissingLetterChar
} from '../shared/lernstudioQuestionAdapter';
import { normalizeGrammarExercise } from '../shared/grammarEngine';
import { putCachedGrainCard, getCachedGrainCard, clearGrainCardCache } from '../services/grainCardCache';
import { dedupeLibrarySets, folderCreationContext, getLibraryDedupKey, matchesLibrarySearchQuery } from '../shared/components/LernstudioView';
import { buildDynamicQuestionPool, isPlayableDynamicQuestion } from '../shared/lernstudioQuestionAdapter';
import { buildSeededSessionDeck, buildMissingLetterMask } from '../shared/lernstudioVocabularyAdapter';
import { hasSentenceBuilderMaterial } from '../shared/components/LernstudioGameRunner';
import { validateAndParseLernstudioJson } from '../shared/lernstudioAiUtils';
import {
  resolveExtractionKind,
  isSupportedExtractionImageType,
  generateAiText,
  getTodayAiExtractionCount
} from '../services/aiLogicService';
import { computeExtractionImageSize } from '../shared/components/LernstudioAiModal';
import { formatHomeworkDeadlineAr } from '../pages/HomeworkPlayerPage';
import { generateMonthlySchoolScheduleIcsEvents, generateRecurringSchoolScheduleIcs, hodOwnCustomSessions } from '../utils/schoolScheduleIcsUtils';
import { getSchoolSettings } from '../utils/schoolUtils';

const read = (p: string) => fs.readFileSync(path.resolve(process.cwd(), p), 'utf8');
let passed = 0;
const check = (name: string, fn: () => void | Promise<void>) =>
  Promise.resolve()
    .then(fn)
    .then(() => { passed++; console.log(`  ✓ ${name}`); });

const group = (id: string, extra: any = {}): any => ({ id, name: `Group ${id}`, ...extra });
const lesson = (id: string, groupId: string, date: string, time: string, extra: any = {}): any => ({
  id, groupId, groupName: `Group ${groupId}`, title: id, date, time,
  durationMinutes: 60, type: 'online', status: 'scheduled', attendance: {}, ...extra
});

async function main() {
  // 1: multi-slot learning preserved
  await check('#1 confirming one slot keeps other slot + correction', () => {
    saveGrainGroupLearningRecords([], [group('g1')]);
    const sat = lesson('l_sat', 'g1', '2026-12-19', '12:00'); // Saturday
    const tue = lesson('l_tue', 'g1', '2026-12-22', '18:00'); // Tuesday
    const rec = (id: string, dt: string): any => ({
      id, title: 'Unterricht', startDatetime: dt, durationSeconds: 3600, durationMinutes: 60,
      recordingUrl: `https://grain.com/share/recording/${id}`, sourcePlatform: 'zoom', participantNames: []
    });
    recordConfirmedGrainGroupLearning({ lesson: sat, groups: [group('g1')], students: [], recording: rec('r_sat', '2026-12-19T10:00:00.000Z') });
    recordConfirmedGrainGroupLearning({ lesson: tue, groups: [group('g1')], students: [], recording: rec('r_tue', '2026-12-22T16:00:00.000Z') });
    recordConfirmedGrainGroupLearning({ lesson: tue, groups: [group('g1')], students: [], recording: rec('r_tue2', '2026-12-22T16:00:00.000Z') });
    const records = loadGrainGroupLearningRecords([group('g1')]).filter((r) => r.groupId === 'g1');
    const slots = new Set(records.map((r) => `${r.lessonWeekday}@${r.lessonScheduledStartTime}`));
    assert.ok(slots.size >= 2, `both slots retained, got ${[...slots]}`);
    assert.ok(records.some((r) => r.lessonScheduledStartTime === '12:00'), 'Saturday slot not overwritten');
    // correction at Tue slot survives a later Sat confirmation (slot-specific)
    const boost = evaluateGroupLearningBoostForCandidate({
      groupId: 'g1', recordingDayOfWeek: 2, recordingMinutesOfDay: 18 * 60,
      recordingDurationMinutes: 60, lessonWeekday: 2, lessonMinutesOfDay: 18 * 60,
      normalizedTitle: '', normalizedParticipants: [],
      learningRecords: [
        { id: 'a', groupId: 'g1', teacherConfirmed: true, lessonWeekday: 6, recordingDayOfWeek: 6, lessonScheduledStartTime: '12:00', recordingStartTime: '12:00', confirmedAt: '2026-12-20T00:00:00Z', updatedAt: '2026-12-20T00:00:00Z', correctionHistory: [{ correctedAt: '2026-12-19T00:00:00Z', previousSuggestedGroupId: 'g1', chosenGroupId: 'g2' }] } as any,
        { id: 'b', groupId: 'g1', teacherConfirmed: true, lessonWeekday: 2, recordingDayOfWeek: 2, lessonScheduledStartTime: '18:00', recordingStartTime: '18:00', confirmedAt: '2026-12-18T00:00:00Z', updatedAt: '2026-12-18T00:00:00Z', correctionHistory: [{ correctedAt: '2026-12-19T00:00:00Z', previousSuggestedGroupId: 'g1', chosenGroupId: 'g2' }] } as any
      ],
      activeGroups: [group('g1')]
    });
    assert.equal(boost.wasCorrectedAway, true, 'later other-slot confirmation does not revive corrected slot');
  });

  // 2: cancelled-linked recording blocked; picker distrusts stale confirmed
  await check('#2 cancelled-linked recording never re-matches', () => {
    const cancelled = lesson('l_a', 'g1', '2026-12-19', '12:00', {
      status: 'cancelled', recordingLink: 'https://grain.com/share/recording/r1'
    });
    const active = lesson('l_b', 'g1', '2026-12-19', '12:00', {
      zoomMeetingLink: 'https://zoom.us/j/123456789'
    });
    const out = evaluateRecordingMatchAgainstLessons(
      { id: 'r1', title: 'Saturday - 12:00 - Group g1', startDatetime: '2026-12-19T10:00:00.000Z', durationSeconds: 3600, recordingUrl: 'https://grain.com/share/recording/r1', sourcePlatform: 'zoom', zoomMeetingId: '123456789' } as any,
      [cancelled, active], [group('g1')], [], []
    );
    assert.equal(out.matchStatus, 'unmatched');
    assert.equal(out.cancelledLessonId, 'l_a');
    assert.equal(out.confirmedLessonId, undefined);
    assert.equal(out.suggestedLessonId, undefined);
    const stale: any = [{ id: 'r1', confirmedLessonId: 'l_b', cancelledLessonId: 'l_a', matchStatus: 'unmatched' }];
    assert.equal(findTrustedGrainRecordingForLesson(stale, active), undefined);
  });

  // 3: archived group no auto match
  await check('#3 archived group gets no candidates', () => {
    const l = lesson('l_arch', 'garch', '2026-12-19', '12:00', { zoomMeetingLink: 'https://zoom.us/j/987654321' });
    const out = evaluateRecordingMatchAgainstLessons(
      { id: 'r_arch', title: 'Saturday - 12:00 - Group garch', startDatetime: '2026-12-19T10:00:00.000Z', durationSeconds: 3600, recordingUrl: 'https://grain.com/share/recording/r_arch', sourcePlatform: 'zoom', zoomMeetingId: '987654321' } as any,
      [l], [group('garch', { status: 'archived' })], [], []
    );
    assert.notEqual(out.matchStatus, 'automatically_matched');
    assert.equal(out.candidates.length, 0);
  });

  // 4: stale pair rejected
  await check('#4 explicit pair belonging elsewhere rejected', () => {
    const matched: any = { id: 'p1', pairedRecordingId: 'p2', confirmedLessonId: 'l_b', matchStatus: 'already_linked' };
    const stalePair: any = { id: 'p2', confirmedLessonId: 'l_a', matchStatus: 'already_linked' };
    assert.equal(findPairedGrainRecording([matched, stalePair], matched, { id: 'l_b' }), undefined);
    const goodPair: any = { id: 'p2', confirmedLessonId: 'l_b', matchStatus: 'already_linked', detectedPartSlot: 'part2' };
    assert.equal(findPairedGrainRecording([matched, goodPair], matched, { id: 'l_b' })?.id, 'p2');
  });

  // 5: zero titles never complete
  await check('#5 zero-title card cached incomplete', () => {
    clearGrainCardCache();
    const draft: any = {
      recordingId: 'r1', source: 'grain_ai_summary',
      composedSummary: { title: 'Wohnen', explainedAr: 'شرح', titlesDe: [], homeworkOptionsAr: [] },
      lectureTitleOptionsDe: [], lectureHomeworkOptionsAr: []
    };
    const put = putCachedGrainCard({ lessonId: 'l1', recordingIds: ['r1'], draft, complete: true });
    assert.equal(put?.complete, false);
    assert.equal(getCachedGrainCard('l1', ['r1'])?.complete, false);
    draft.composedSummary.titlesDe = ['Das Wohnen'];
    draft.lectureTitleOptionsDe = ['Das Wohnen'];
    assert.equal(putCachedGrainCard({ lessonId: 'l1', recordingIds: ['r1'], draft, complete: true })?.complete, true);
    clearGrainCardCache();
  });

  // 6: part2 pending on unknown/short duration
  await check('#6 part2 pending unless ruled out', () => {
    assert.equal(isGrainPart2PossiblyPending({ lessonDurationMinutes: undefined, recordingDurationMinutes: 30, part2Known: false }), true);
    assert.equal(isGrainPart2PossiblyPending({ lessonDurationMinutes: 45, recordingDurationMinutes: 44, part2Known: false }), true);
    assert.equal(isGrainPart2PossiblyPending({ lessonDurationMinutes: 45, recordingDurationMinutes: 30, part2Known: false }), false);
    assert.equal(isGrainPart2PossiblyPending({ lessonDurationMinutes: 60, recordingDurationMinutes: 30, part2Known: true }), false);
  });

  // 7+8 homework modal source pins
  await check('#7/#8 retry identity + stale selection source', () => {
    const modal = read('src/shared/components/LernstudioHomeworkModal.tsx');
    for (const k of ['includeGrammarStudy,', 'verbSubjectPoolMode,', 'selectedVerbGroupIds:', 'contentHash:'])
      assert.ok(modal.includes(k), `retryKey includes ${k}`);
    assert.ok(!modal.includes('[...(currentSet?.items || []), ...addedReviewItems]'), 'no whole-set fallback');
    assert.ok(!modal.includes('filtered.length > 0 ? filtered : currentGrammarExercises'), 'no grammar resurrection');
    const player = read('src/pages/HomeworkPlayerPage.tsx');
    assert.ok(player.includes('stale selected ids yield NO exercises'));
  });

  // 9 fingerprint
  await check('#9 grammar sets with different exercises both show', () => {
    const mk = (id: string, q: string): any => ({
      id, title: 'Akkusativ', level: 'A1', grade: '5', topic: 'grammar', setKind: 'grammar',
      createdByTeacherName: 'Herr', items: [],
      grammarContent: { grammarTopic: 'Akkusativ', lessonTitle: 'Akkusativ', explanationAr: 'شرح', rules: [], examples: [], exercises: [{ id: `${id}x`, question: q, correctAnswer: 'den', options: ['den', 'der'] }] }
    });
    assert.notEqual(getLibraryDedupKey(mk('a', 'Q1'), 'Herr'), getLibraryDedupKey(mk('b', 'Q2'), 'Herr'));
    assert.equal(dedupeLibrarySets([mk('a', 'Q1'), mk('b', 'Q2')], () => 'Herr').length, 2);
    assert.equal(dedupeLibrarySets([mk('a', 'Q1'), mk('a2', 'Q1')], () => 'Herr').length, 1, 'true duplicate collapses');
  });

  // 10 editor source
  await check('#10 kind switch cleans content source', () => {
    const ed = read('src/shared/components/LernstudioSetEditorModal.tsx');
    assert.ok(ed.includes("const showGrammarEditor = setKind === 'grammar' || setKind === 'mixed';"));
    // FIX165 #12: grammar kind keeps anchor vocabulary (was deleted).
    assert.ok(ed.includes('grammar kind keeps its (optional) anchor vocabulary'));
    assert.ok(!ed.includes("setKind === 'grammar'\n        ? []"));
    assert.ok(ed.includes('customExercises: undefined'));
  });

  // 11+12 view source
  await check('#11/#12 fresh seed + merged grammar/id source', () => {
    const view = read('src/shared/components/LernstudioView.tsx');
    assert.ok(!view.includes('_12345'), 'fixed seed gone');
    assert.ok(view.includes('grammarContent: workingSet.grammarContent'));
    assert.ok(view.includes('id: workingSet.id'));
  });

  // 13+14 pool
  await check('#13/#14 single-option dropped, filter does not leak', () => {
    const tiny: any = {
      id: 's1', title: 'Tiny', level: 'A1', topic: 'x', setKind: 'mixed',
      items: [
        { id: 'i1', german: 'die Katze', arabic: 'قطة', article: 'die', wordType: 'noun' },
        { id: 'i2', german: 'spielen', arabic: 'يلعب', wordType: 'verb', conjugation: { ich: 'spiele', du: 'spielst', er_sie_es: 'spielt', wir: 'spielen', ihr: 'spielt', sie_Sie: 'spielen' } }
      ],
      grammarContent: { grammarTopic: 'T', lessonTitle: 'T', explanationAr: 'شرح فقط', rules: [], examples: [], exercises: [] },
      customExercises: [{ id: 'c1', type: 'multiple_choice', question: 'Custom?', options: ['a', 'b'], correctAnswer: 'a' }]
    };
    const mixed = buildDynamicQuestionPool(tiny, 'ar', { questionModeFilter: 'mixed', seed: 1 });
    assert.ok(mixed.every(isPlayableDynamicQuestion), 'all mixed questions playable');
    assert.ok(mixed.every((q) => !q.options || new Set(q.options.map((o) => o.toLowerCase())).size >= 2));
    assert.equal(buildDynamicQuestionPool({ ...tiny, customExercises: [] }, 'ar', { questionModeFilter: 'grammar', seed: 1 }).length, 0, 'grammar filter empty, no mixed leak');
    const conj = buildDynamicQuestionPool(tiny, 'ar', { questionModeFilter: 'verb_conjugation', seed: 1 });
    assert.ok(conj.every((q) => q.id !== 'c1'), 'custom exercise does not leak into conjugation');
  });

  // 15+21+22 runner
  await check('#15/#21/#22 sentence material, grammar retry, mask', () => {
    assert.equal(hasSentenceBuilderMaterial({ id: '1', german: 'spielen', arabic: 'يلعب' } as any), false);
    assert.equal(hasSentenceBuilderMaterial({ id: '1', german: 'die Katze', arabic: 'قطة', exampleSentenceGerman: 'Die Katze schläft hier.' } as any), true);
    const runner = read('src/shared/components/LernstudioGameRunner.tsx');
    assert.ok(!runner.includes("'ist', 'sehr', 'schön'"), 'invented sentence gone');
    assert.ok(runner.includes('retryGrammarDeck'), 'grammar retry deck');
    assert.equal(buildMissingLetterMask('Typ'), 'T_p');
    assert.equal(buildMissingLetterMask('Sylt'), 'Sy_t');
    assert.equal(buildMissingLetterMask('die Katze'), 'Ka_ze');
    assert.equal(buildMissingLetterMask('Ei'), '');
  });

  // 16 image guards
  await check('#16 image type/size guards + compression size', () => {
    assert.equal(isSupportedExtractionImageType('image/jpeg'), true);
    assert.equal(isSupportedExtractionImageType('image/heic'), false);
    assert.equal(isSupportedExtractionImageType('image/svg+xml'), false);
    assert.deepEqual(computeExtractionImageSize(4000, 3000), { width: 1600, height: 1200 });
    assert.deepEqual(computeExtractionImageSize(800, 600), { width: 800, height: 600 });
    const modal = read('src/shared/components/LernstudioAiModal.tsx');
    assert.ok(modal.includes('createImageBitmap') && modal.includes('toDataURL'));
    assert.ok(!modal.includes('accept="image/*"'));
  });

  // 17+19 kind/level
  await check('#17/#19 kind contract + level source', () => {
    assert.equal(resolveExtractionKind('grammar', true, false).kind, 'vocab');
    assert.ok(resolveExtractionKind('grammar', true, false).warning);
    assert.equal(resolveExtractionKind('vocab', false, true).kind, 'grammar');
    assert.equal(resolveExtractionKind('mixed', true, false).kind, 'vocab');
    assert.equal(resolveExtractionKind('mixed', true, true).kind, 'mixed');
    // Pass2 #9: items+grammar upgrades to mixed (grammar not deleted).
    assert.equal(resolveExtractionKind('verb_group', true, true).kind, 'mixed');
    const svc = read('src/services/aiLogicService.ts');
    assert.ok(svc.includes('clampLernstudioLevel(context.level || parsed.data.level'));
  });

  // 18+20 pasted JSON
  await check('#18/#20 caps, dedupe, sanitize, derivatives', () => {
    const items = Array.from({ length: 600 }, (_, i) => ({ german: `Wort${i}`, arabic: `معنى${i}` }));
    items.push({ german: 'Wort0', arabic: 'معنى0' });
    const out = validateAndParseLernstudioJson(JSON.stringify({
      title: 'T'.repeat(500), items,
      titleTranslations: { ar: 'عنوان', evil: { x: 1 } },
      verbIds: ['v1', 42, null, 'v1'],
      customExercises: Array.from({ length: 300 }, (_, i) => ({ question: `Q${i}`, correctAnswer: 'a', options: ['a', 'b'] }))
    }));
    assert.equal(out.success, true);
    assert.ok((out.data!.items || []).length <= 500);
    assert.equal(new Set((out.data!.items || []).map((i) => i.german)).size, (out.data!.items || []).length, 'deduped');
    assert.ok((out.data!.title || '').length <= 200);
    assert.deepEqual(out.data!.verbIds, ['v1']);
    assert.deepEqual(out.data!.titleTranslations, { ar: 'عنوان' });
    assert.ok((out.data!.customExercises || []).length <= 200);
    assert.equal(validateAndParseLernstudioJson('x'.repeat(1_000_001)).success, false);
    const deriv = validateAndParseLernstudioJson(JSON.stringify({
      title: 'T',
      items: [
        { german: 'die Katze', arabic: 'قطة', wordType: 'noun' },
        { german: 'spielen', arabic: 'يلعب', wordType: 'verb' },
        { german: 'guten Morgen', arabic: 'صباح الخير', wordType: 'phrase' }
      ]
    }));
    const byGerman = new Map((deriv.data!.items || []).map((i) => [i.german, i]));
    assert.deepEqual(byGerman.get('die Katze')!.sentence4Elements, ['Das', 'Wort', 'heißt', 'die Katze']);
    assert.equal(byGerman.get('spielen')!.sentence4Elements, undefined);
    assert.equal(byGerman.get('guten Morgen')!.sentence4Elements, undefined);
    assert.equal(byGerman.get('die Katze')!.missingLetterWord, 'Ka_ze', 'consonant mask');
  });

  // 23 deck boundary
  await check('#23 no immediate repeat at pass boundary', () => {
    for (let seed = 0; seed < 50; seed++) {
      const deck = buildSeededSessionDeck(['a', 'b', 'c'], 12, `seed-${seed}`);
      for (let i = 1; i < deck.length; i++) assert.notEqual(deck[i], deck[i - 1], `seed ${seed} idx ${i}`);
    }
  });

  // 24 deadline
  await check('#24 date-only deadline is local calendar day', () => {
    const expected = new Date(2026, 11, 20).toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' });
    assert.equal(formatHomeworkDeadlineAr('2026-12-20'), expected);
  });

  // 25 counter
  await check('#25 general text does not count as extraction', async () => {
    const before = getTodayAiExtractionCount();
    const model = { generateContent: async () => ({ response: { text: () => 'ok' } }) };
    await generateAiText('hello', { model: model as any });
    assert.equal(getTodayAiExtractionCount(), before);
  });

  // visual clipping pins
  await check('visual tabs/filters clipping pins', () => {
    const view = read('src/shared/components/LernstudioView.tsx');
    assert.ok(view.includes('grid grid-cols-2 lg:grid-cols-5'), 'filters wrap 2-col mobile');
    assert.ok(!view.includes('sm:w-auto px-2.5 py-1.5 bg-surface-hover/70'), 'selects full width');
    assert.ok(view.includes('scroll-px-2'), 'chip rows scroll padding');
    assert.ok(view.includes('leading-tight text-center whitespace-nowrap min-w-0'), 'hub tabs compact nowrap (device compact revert)');
  });


  // ---- Review20 pass2 ----
  await check('pass2 #1 pure-grammar set: vocab types empty, grammar/mixed not', () => {
    const pools = { itemCount: 0, grammarExerciseCount: 6, hasVerbContent: false, isArticleSupported: false };
    assert.equal(isQuestionTypePoolEmpty('de_to_ar', pools), true);
    assert.equal(isQuestionTypePoolEmpty('ar_to_de', pools), true);
    assert.equal(isQuestionTypePoolEmpty('audio', pools), true);
    assert.equal(isQuestionTypePoolEmpty('grammar', pools), false);
    assert.equal(isQuestionTypePoolEmpty('mixed', pools), false);
    assert.equal(isQuestionTypePoolEmpty('verb_conjugation', pools), true);
    assert.equal(isQuestionTypePoolEmpty('article', pools), true);
    assert.equal(isQuestionTypePoolEmpty('mixed', { itemCount: 0, grammarExerciseCount: 0, hasVerbContent: false, isArticleSupported: false }), true);
    assert.equal(isQuestionTypePoolEmpty('de_to_ar', { ...pools, itemCount: 5 }), false);
    const race = read('src/shared/components/games/LernstudioRaceGame.tsx');
    assert.ok(race.includes('if (!currentQuestion)'), 'Race empty-pool guard');
    const setup = read('src/shared/components/LernstudioGameSetupScreen.tsx');
    assert.ok(setup.includes('disabled: totalItemsCount === 0'), 'vocab options disabled with no words');
  });

  await check('pass2 #3 stale confirmed cleared in inaccessible/unmatched/standardized exits', () => {
    const stale = {
      id: 'r_stale', title: 'Saturday - 12:00 - Group g1',
      startDatetime: '2026-12-19T10:00:00.000Z', durationSeconds: 3600,
      confirmedLessonId: 'l_old', suggestedLessonId: 'l_old', sourcePlatform: 'zoom'
    } as any;
    const inaccessible = evaluateRecordingMatchAgainstLessons(
      { ...stale, recordingUrl: '' }, [], [group('g1')], [], []
    );
    assert.equal(inaccessible.matchStatus, 'inaccessible');
    assert.equal(inaccessible.confirmedLessonId, undefined);
    assert.equal(inaccessible.suggestedLessonId, undefined);
    const unmatched = evaluateRecordingMatchAgainstLessons(
      { ...stale, title: 'Random call', recordingUrl: 'https://grain.com/share/recording/r_stale' },
      [], [group('g1')], [], []
    );
    assert.equal(unmatched.matchStatus, 'unmatched');
    assert.equal(unmatched.confirmedLessonId, undefined);
    assert.equal(unmatched.suggestedLessonId, undefined);
    const session: any = {
      id: 'sess1', groupId: 'g1', weekday: 6, weekdayName: 'Saturday',
      startTime: '12:00', durationMinutes: 60, timezone: 'Africa/Cairo',
      recurrence: 'weekly', sessionCode: 'G1-SAT-1200',
      standardizedTitle: 'Saturday - 12:00 - Group g1',
      calendarEventUid: 'uid-1', sessionMode: 'online'
    };
    const standardized = evaluateRecordingMatchAgainstLessons(
      {
        ...stale,
        // Local noon on the Saturday slot (VM timezone is not Cairo).
        startDatetime: new Date(2026, 11, 19, 12, 0).toISOString(),
        recordingUrl: 'https://grain.com/share/recording/r_stale'
      },
      [], [group('g1')], [], [], undefined, [session]
    );
    assert.equal(standardized.matchStatus, 'automatically_matched', JSON.stringify(standardized.matchReasons));
    assert.equal(standardized.confirmedLessonId, undefined, 'no stale confirmed on standardized match');
    assert.equal(standardized.suggestedLessonId, undefined);
    // Picker must not trust it for a DIFFERENT lesson (other slot);
    // the same-slot lesson matches via the session path, not stale ids.
    assert.equal(findTrustedGrainRecordingForLesson([standardized as any], lesson('l_other', 'g1', '2026-12-19', '18:00')), undefined);
  });

  await check('pass2 #4 kind-switch losses named', () => {
    const base = { validItemCount: 40, verbItemCount: 5, grammarExerciseCount: 3, grammarRuleCount: 2, grammarExampleCount: 1, hasGrammarExplanation: true, customExerciseCount: 4, isRtl: false };
    assert.deepEqual(describeKindSwitchLosses({ ...base, setKind: 'grammar' }), [], 'FIX165: grammar keeps anchor vocab');
    assert.equal(describeKindSwitchLosses({ ...base, setKind: 'vocab' }).length, 2, 'grammar + custom');
    assert.equal(describeKindSwitchLosses({ ...base, setKind: 'verb_group' }).length, 3, 'non-verbs + grammar + custom');
    assert.deepEqual(describeKindSwitchLosses({ ...base, setKind: 'mixed' }), []);
    assert.deepEqual(
      describeKindSwitchLosses({ ...base, setKind: 'grammar', validItemCount: 0 }),
      [],
      'pure grammar save loses nothing'
    );
    const ed = read('src/shared/components/LernstudioSetEditorModal.tsx');
    assert.ok(ed.includes('describeKindSwitchLosses({'), 'save path confirms losses');
  });

  await check('pass2 #5 part2 pending expires after window', () => {
    const start = new Date(2026, 11, 19, 12, 0).getTime();
    const end = start + 45 * 60000;
    assert.equal(isGrainPart2PossiblyPending({
      lessonDurationMinutes: 45, recordingDurationMinutes: 42, part2Known: false,
      lessonStartMs: start, nowMs: end + 30 * 60000
    }), true, 'still pending shortly after lesson');
    assert.equal(isGrainPart2PossiblyPending({
      lessonDurationMinutes: 45, recordingDurationMinutes: 42, part2Known: false,
      lessonStartMs: start, nowMs: end + GRAIN_PART2_PENDING_WINDOW_MS + 1
    }), false, 'expired: card may complete');
    assert.equal(isGrainPart2PossiblyPending({
      lessonDurationMinutes: undefined, recordingDurationMinutes: undefined, part2Known: false,
      recordingStartMs: start, nowMs: start + 24 * 3600000
    }), false, 'unknown durations also expire');
  });

  await check('pass2 #7 partial stale selection counted + player verb fallback closed', () => {
    assert.equal(countMissingSelectedIds(['a', 'b', 'c', 'd'], ['a', 'c']), 2);
    assert.equal(countMissingSelectedIds([], ['a']), 0);
    assert.equal(countMissingSelectedIds(['a', 'a', 'x'], ['a']), 1);
    const modal = read('src/shared/components/LernstudioHomeworkModal.tsx');
    assert.ok(modal.includes('missingParts'), 'modal confirms partial stale');
    const player = read('src/pages/HomeworkPlayerPage.tsx');
    assert.ok(player.includes('staleSelectionCount'), 'player names stale count');
    assert.ok(!player.includes('if (fromIds.length > 0) return fromIds;'), 'no snapshot-verb resurrection');
  });

  await check('pass2 #8 truncation warnings, homonym article, option cap, inner caps', () => {
    const items = Array.from({ length: 600 }, (_, i) => ({ german: `Wort${i}`, arabic: `معنى${i}` }));
    const out = validateAndParseLernstudioJson(JSON.stringify({ title: 'T', items }));
    assert.equal(out.success, true);
    assert.ok((out.warnings || []).some((w) => w.includes('100')), 'dropped 100 named');
    const hom = validateAndParseLernstudioJson(JSON.stringify({
      title: 'T',
      items: [
        { german: 'See', article: 'der', arabic: 'بحيرة/بحر', wordType: 'noun' },
        { german: 'See', article: 'die', arabic: 'بحيرة/بحر', wordType: 'noun' }
      ]
    }));
    assert.equal((hom.data!.items || []).length, 2, 'homonyms with different articles both kept');
    const ex = validateAndParseLernstudioJson(JSON.stringify({
      title: 'T',
      items: [{ german: 'die Katze', arabic: 'قطة' }],
      customExercises: [{
        type: 'custom_type', question: 'Q'.repeat(5000),
        correctAnswer: 'A'.repeat(900),
        options: Array.from({ length: 20 }, (_, i) => `opt${i}`)
      }]
    }));
    const cex = (ex.data!.customExercises || [])[0] as any;
    assert.ok(cex.options.length <= 8, `options capped after unshift, got ${cex.options.length}`);
    assert.ok(cex.correctAnswer.length <= 500);
    assert.ok(cex.question.length <= 2000);
    const gex = normalizeGrammarExercise({
      type: 'multiple_choice', question: 'Q'.repeat(9000),
      correctAnswer: 'den', options: Array.from({ length: 30 }, (_, i) => `o${i}`),
      tokens: Array.from({ length: 60 }, (_, i) => `t${i}`),
      acceptedAnswers: Array.from({ length: 30 }, (_, i) => `a${i}`)
    });
    assert.ok(gex && gex.question.length <= 2000 && (gex.options || []).length <= 8);
    assert.ok(gex && (gex.tokens || []).length <= 30 && (gex.acceptedAnswers || []).length <= 10);
  });

  await check('pass2 #9 extraction kind both-sides + verb check', () => {
    assert.equal(resolveExtractionKind('vocab', true, true).kind, 'mixed');
    assert.ok(resolveExtractionKind('vocab', true, true).warning);
    assert.equal(resolveExtractionKind('grammar', true, true).kind, 'mixed');
    assert.equal(
      resolveExtractionKind('verb_group', true, false, { verbCount: 0, itemCount: 8 }).kind,
      'vocab'
    );
    const partial = resolveExtractionKind('verb_group', true, false, { verbCount: 6, itemCount: 8 });
    assert.equal(partial.kind, 'verb_group');
    assert.ok(partial.warning?.includes('2'));
    assert.equal(
      resolveExtractionKind('verb_group', true, false, { verbCount: 8, itemCount: 8 }).warning,
      undefined
    );
  });

  await check('pass2 #10 image/jpg + empty type accepted, heic rejected', () => {
    assert.equal(isSupportedExtractionImageType('image/jpg'), true);
    assert.equal(isAcceptedExtractionImageFile({ name: 'a.jpg', type: 'image/jpg' }), true);
    assert.equal(isAcceptedExtractionImageFile({ name: 'a.JPG', type: '' }), true);
    assert.equal(isAcceptedExtractionImageFile({ name: 'a.heic', type: 'image/heic' }), false);
    assert.equal(isAcceptedExtractionImageFile({ name: 'a.heic', type: '' }), false);
    const modal = read('src/shared/components/LernstudioAiModal.tsx');
    assert.ok(modal.includes('const errors: string[] = []'), 'per-file errors collected');
  });

  await check('pass2 #11 mask: phrases/Ei skipped, no invented letter', () => {
    assert.equal(buildMissingLetterMask('guten Morgen'), '');
    assert.equal(buildMissingLetterMask('Ei'), '');
    assert.equal(isValidMissingLetterMask('guten Morgen', 'guten Mo_gen'), false);
    assert.equal(isValidMissingLetterMask('die Katze', 'K_tze'), false, 'vowel mask invalid');
    assert.equal(isValidMissingLetterMask('die Katze', 'Ka_ze'), true);
    assert.equal(extractMissingLetterChar('Ei', ''), '');
    assert.equal(extractMissingLetterChar('die Katze', 'Ka_ze'), 't');
    const runner = read('src/shared/components/LernstudioGameRunner.tsx');
    assert.ok(runner.includes('missingLetterDeck'), 'runner deck filtered');
  });

  await check('pass2 #12 fingerprint table/type + empty builtin collapse', () => {
    const mk = (id: string, extra: any): any => ({
      id, title: 'Akkusativ', level: 'A1', grade: '5', topic: 'grammar', setKind: 'grammar',
      items: [],
      grammarContent: {
        grammarTopic: 'Akkusativ', lessonTitle: 'Akkusativ', explanationAr: 'شرح',
        rules: [{ id: 'r1', title: 'R', summaryAr: 'S', ...extra.rule }],
        examples: [],
        exercises: [{ id: 'x1', type: 'multiple_choice', question: 'Q', correctAnswer: 'den', options: ['den', 'der'], ...extra.ex }]
      }
    });
    assert.notEqual(
      getLibraryDedupKey(mk('a', { rule: { table: { headers: ['A'], rows: [['1']] } }, ex: {} }), 'Herr'),
      getLibraryDedupKey(mk('b', { rule: { table: { headers: ['A'], rows: [['2']] } }, ex: {} }), 'Herr'),
      'rule table differs'
    );
    assert.notEqual(
      getLibraryDedupKey(mk('a', { rule: {}, ex: { type: 'short_answer' } }), 'Herr'),
      getLibraryDedupKey(mk('b', { rule: {}, ex: { acceptedAnswers: ['den', 'dem'] } }), 'Herr'),
      'exercise type/accepted answers differ'
    );
    const emptyBuiltin = (id: string): any => ({
      id, title: 'Leer', level: 'A1', topic: 'x', setKind: 'grammar', items: [],
      contentOrigin: 'builtin'
    });
    assert.equal(
      dedupeLibrarySets([emptyBuiltin('curric_a'), emptyBuiltin('curric_b')], () => 'Herr').length,
      1,
      'empty builtin copies collapse'
    );
  });

  await check('pass2 #13 seed frozen per game start (source)', () => {
    const view = read('src/shared/components/LernstudioView.tsx');
    assert.ok(view.includes('gameSeedRef'), 'seed ref exists');
    assert.ok(!view.includes('`${workingSet.id}_${Date.now()}'), 'no per-memo seed');
  });


  await check('pass3 learning #1: ICS exports only HOD-own custom sessions (monthly + recurring)', () => {
    const base: any = getSchoolSettings(null);
    const presence: any = {};
    for (let d = 0; d < 7; d++) presence[String(d)] = { active: true, arrivalTime: '07:30', departureTime: '14:30' };
    const settings: any = {
      ...base, presence, schedule: {}, hodName: 'Abdo',
      teachers: [{ id: 'staff1', name: 'Colleague' }],
      customTimedSessions: [
        { id: 'own1', teacherId: 'hod', dayKey: '5', subjectName: 'Mine', className: '5C', startTime: '15:00', endTime: '16:00' },
        { id: 'legacy1', teacherId: 'profile-123', dayKey: '5', subjectName: 'LegacyMine', className: '6C', startTime: '16:00', endTime: '17:00' },
        { id: 'staffSess', teacherId: 'staff1', teacherName: 'Colleague', dayKey: '5', subjectName: 'ColleagueLesson', className: '7C', startTime: '15:00', endTime: '16:00' },
        { id: 'unknownSess', teacherId: 'deleted-teacher', dayKey: '5', subjectName: 'UnknownLesson', className: '8C', startTime: '15:00', endTime: '16:00' },
      ],
    };
    const profile: any = { id: 'profile-123', displayName: 'Abdo' };
    assert.deepEqual(hodOwnCustomSessions(settings, profile).map((c: any) => c.id), ['own1', 'legacy1']);
    const monthly = generateMonthlySchoolScheduleIcsEvents(settings, 2026, 11, { profile });
    const monthlyText = monthly.icsLines.join('\n');
    assert.ok(monthlyText.includes('Mine') && monthlyText.includes('LegacyMine'));
    assert.ok(!monthlyText.includes('ColleagueLesson'), 'staff session not in personal ICS');
    assert.ok(!monthlyText.includes('UnknownLesson'), 'unknown-teacher session not in personal ICS');
    const recurring = generateRecurringSchoolScheduleIcs(settings, profile, { language: 'en' });
    assert.ok(recurring.icsContent.includes('Mine'));
    assert.ok(!recurring.icsContent.includes('ColleagueLesson'));
    assert.equal(recurring.periodsCount, 2, 'only own customs counted');
  });

  await check('pass3 learning #1/#2 source guards: school copy/clear/reset own-only, cert never sanitizes live doc', () => {
    const view = read('src/components/SchoolScheduleView.tsx');
    assert.ok(view.includes('isOwnCustomSession'), 'ownership helper used');
    assert.ok(view.includes("filter(s => !(s.dayKey === targetDayKey && isOwnCustomSession(s)))"), 'copy preserves staff on target');
    assert.ok(view.includes("filter(s => !(s.dayKey === selectedDay && isOwnCustomSession(s)))"), 'clear preserves staff');
    assert.ok(view.includes('customTimedSessions: (currentSettings.customTimedSessions || []).filter(cs => !isOwnCustomSession(cs))'), 'reset removes own only');
    const modal = read('src/components/ExportMonthlyCalendarModal.tsx');
    assert.ok(modal.includes('hodOwnCustomSessions(schoolSettings, profile)'), 'export count own-only');
    const cert = read('src/utils/certificateExportUtils.ts');
    assert.ok(!cert.includes('sanitizeClonedDocument(document'), 'live document never sanitized');
    assert.ok(cert.includes('sanitizeClonedDocument(clonedDoc'), 'clone still sanitized via onclone');
  });


  await check('FIX165-H games: ninja no auto-speak, team retry re-speaks', () => {
    const ninja = read('src/shared/components/games/LernstudioWordNinjaGame.tsx');
    assert.ok(!ninja.includes('Pronounce current target when it appears'), 'auto-speak effect removed');
    assert.ok(ninja.includes('onClick={() => speakGermanText(targetItem.german)}'), 'manual speaker kept');
    for (const f of ['IslandCrossing','PitStop','PuzzleMasters','SpaceFleet','TargetAttack','TeamAuction','TowerArchitects']) {
      const src = read(`src/shared/components/games/Lernstudio${f}Game.tsx`);
      assert.ok(src.includes('safeSpeak, isAnswerSubmitted]'), `${f} retry token dep`);
      assert.ok(src.includes('!isAnswerSubmitted) {'), `${f} speak guard`);
    }
  });

  await check('FIX165-H #5/#6 stale hidden fields cleared on edit', () => {
    const ex: any = { id: 'e1', type: 'sentence_ordering', question: 'old?', correctAnswer: 'Ich gehe heute.', tokens: ['heute.', 'Ich', 'gehe'], acceptedAnswers: ['Ich gehe heute.'], sentenceWithBlank: 'Ich ___ heute.', faultySentence: 'Ich heute gehe.', prompt: 'old prompt', source: 'original' };
    const edited = applyGrammarExerciseEdit(ex, { correctAnswer: 'Sie liest viel.' });
    assert.deepEqual(edited.tokens, ['Sie', 'liest', 'viel.'], 'tokens rebuilt for new answer');
    assert.equal(edited.acceptedAnswers, undefined);
    const qEdited = applyGrammarExerciseEdit(ex, { question: 'new?' });
    assert.equal(qEdited.sentenceWithBlank, undefined);
    assert.equal(qEdited.faultySentence, undefined);
    assert.equal(qEdited.prompt, undefined);
    const rule: any = { id: 'r1', title: 'Old', titleAr: 'قديم', pattern: 'A+B', summaryAr: 'شرح', table: { headers: ['a'], rows: [['b']] }, tipAr: 'نصيحة' };
    const ruleEdited = applyGrammarRuleEdit(rule, { title: 'New' });
    assert.equal(ruleEdited.titleAr, undefined);
    assert.equal(applyGrammarRuleEdit(rule, { pattern: 'C+D' }).table, undefined);
    const example: any = { id: 'x1', german: 'Die Katze schläft.', arabic: 'القطة تنام', highlight: 'Katze', english: 'The cat sleeps', noteAr: 'ملحوظة' };
    const exEdited = applyGrammarExampleEdit(example, { german: 'Der Hund läuft.' });
    assert.equal(exEdited.highlight, undefined);
    assert.equal(exEdited.english, undefined);
    assert.equal(exEdited.noteAr, undefined);
    const norm = normalizeGrammarExercise({ ...ex, correctAnswer: 'Sie liest viel.' }, 0);
    assert.deepEqual([...(norm?.tokens || [])].sort(), ['Sie', 'liest', 'viel.'].sort(), 'normalize rebuilds stale tokens');
    const item: any = { id: 'i1', german: 'die Katze', arabic: 'القطة', english: 'cat', imageUrl: 'https://x/cat.png', category: 'Tiere', wordType: 'noun' };
    const hund = applySetItemGermanEdit(item, { german: 'der Hund' });
    assert.equal(hund.english, undefined);
    assert.equal(hund.imageUrl, undefined);
    assert.equal(hund.category, undefined);
    const verb: any = { id: 'i2', german: 'spielen', arabic: 'يلعب', wordType: 'verb', verbId: 'v_spielen', conjugation: { ich: 'spiele' }, classifications: ['regular'], separablePrefix: 'mit', preposition: 'mit', prepositionCase: 'Dativ' };
    const noun = applySetItemGermanEdit(verb, { wordType: 'noun' });
    assert.equal(noun.verbId, undefined);
    assert.equal(noun.conjugation, undefined);
    assert.equal(noun.classifications, undefined);
    assert.equal(noun.separablePrefix, undefined);
  });

  await check('FIX165-H #9/#12 fingerprint, search, folder context', () => {
    const baseSet: any = { id: 's1', title: 'Tiere', level: 'A1', topic: 'Tiere', difficulty: 'easy', items: [{ id: 'a', german: 'die Katze', arabic: 'القطة', plural: 'die Katzen' }] };
    const diffPlural: any = { ...baseSet, id: 's2', items: [{ id: 'b', german: 'die Katze', arabic: 'القطة', plural: 'die Katze' }] };
    assert.notEqual(getLibraryDedupKey(baseSet, 'T'), getLibraryDedupKey(diffPlural, 'T'), 'plural-only diff is a different set');
    const diffGroup: any = { ...baseSet, id: 's3', assignedGroupId: 'g9' };
    assert.notEqual(getLibraryDedupKey(baseSet, 'T'), getLibraryDedupKey(diffGroup, 'T'));
    const grammarSet: any = { id: 's4', title: 'Grammatik', topic: 'x', description: 'Akkusativ Übungen', items: [{ id: 'a', german: 'der Hund', arabic: 'الكلب', english: 'dog', plural: 'die Hunde', category: 'Tiere' }], grammarContent: { lessonTitle: 'Der Akkusativ', grammarTopic: 'Akkusativ' } };
    assert.equal(matchesLibrarySearchQuery(grammarSet, 'akkusativ', ''), true, 'grammarTopic searchable');
    assert.equal(matchesLibrarySearchQuery(grammarSet, 'dog', ''), true, 'english searchable');
    assert.equal(matchesLibrarySearchQuery(grammarSet, 'hunde', ''), true, 'plural searchable');
    assert.deepEqual(
      folderCreationContext({ folderViewMode: 'book', selectedSeriesFolder: 'sonnenschein', selectedStageFolder: 'grade4', selectedGradeFolder: null, selectedGradeBookFolder: null }).initialSeries,
      'sonnenschein'
    );
    assert.equal(
      folderCreationContext({ folderViewMode: 'book', selectedSeriesFolder: 'mine', selectedStageFolder: null, selectedGradeFolder: null, selectedGradeBookFolder: null }).initialSeries,
      undefined
    );
    assert.equal(
      folderCreationContext({ folderViewMode: 'grade', selectedSeriesFolder: null, selectedStageFolder: null, selectedGradeFolder: 'grade_10', selectedGradeBookFolder: 'schritte' }).initialGrade,
      'جريد 10'
    );
  });

  await check('FIX165-H #10/#14 import counts, english-only, imageUrl', () => {
    const out = validateAndParseLernstudioJson(JSON.stringify({
      title: 'T',
      items: [
        { german: 'der Hund', english: 'dog', imageUrl: 'https://example.com/hund.png' },
        { german: 'der Hund', english: 'dog' },
        { german: '', arabic: 'x' },
        { german: 'die Katze', arabic: 'القطة', imageUrl: 'data:image/png;base64,AAAA' }
      ],
      customExercises: [{ type: 'multiple_choice', question: 'Q?' }],
      grammarContent: {
        lessonTitle: 'L', grammarTopic: 'G', explanationAr: 'شرح',
        exercises: [{ type: 'multiple_choice', question: 'Q2?' }],
        rules: [{}],
        examples: [{ arabic: 'بدون ألماني' }]
      }
    }));
    assert.equal(out.success, true, JSON.stringify(out));
    assert.equal(out.data?.items?.length, 2, 'english-only kept, dup+incomplete dropped');
    assert.equal(out.data?.items?.[0]?.imageUrl, 'https://example.com/hund.png');
    assert.equal(out.data?.items?.[1]?.imageUrl, undefined, 'data: image not imported');
    const warnings = (out.warnings || []).join(' | ');
    assert.ok(warnings.includes('1 كلمة ناقصة'), warnings);
    assert.ok(warnings.includes('1 كلمة مكررة'), warnings);
    assert.ok(warnings.includes('1 تمرين إضافي ناقص'), warnings);
    assert.ok(warnings.includes('1 تمرين قواعد ناقص'), warnings);
  });

  await check('FIX165-H source guards: warnings render, pipe raw, mine, verb editor, export, schema', () => {
    const ai = read('src/shared/components/LernstudioAiModal.tsx');
    assert.ok(ai.includes('validationInfo.warnings.map'), '#1 warnings rendered');
    assert.ok(ai.includes('draftPipeText'), '#3 raw pipe text');
    assert.ok(!ai.includes("value={(ex.options || []).join(' | ')}"), '#3 no join-controlled options');
    assert.ok(ai.includes('droppedGrammarBits'), '#11 grammar drop confirm');
    assert.ok(ai.includes('extractedDraft.grammarContent && hasGrammarContent'), '#11 phantom gate');
    const view = read('src/shared/components/LernstudioView.tsx');
    assert.ok(view.includes('selectedSeriesFolder === MINE_FOLDER_ID'), '#2 mine filter');
    assert.ok(view.includes("(['A1', 'A2'] as VerbLevel[])"), '#13 A2 cap');
    assert.ok(view.includes('handleCloseVerbGroupEditor'), '#13 dirty confirm');
    assert.ok(view.includes('ls-vw-desc'), '#13 description input');
    assert.ok(view.includes('localStorageKey: _localKey'), '#14 export strips local keys');
    assert.ok(view.includes('imageUrl: it.imageUrl'), '#14 export imageUrl');
    const svc = read('src/services/aiLogicService.ts');
    assert.ok(svc.includes('customExercises: Schema.array'), '#7 schema customExercises');
    assert.ok(svc.includes('isUncertain: Schema.boolean()'), '#7 schema uncertainty');
    assert.ok(svc.includes('context.title?.trim() || parsed.data.title'), '#8 teacher title wins');
    const ed = read('src/shared/components/LernstudioSetEditorModal.tsx');
    assert.ok(ed.includes('initialSeries'), '#12 editor folder props');
  });

  await check('CROSS165-X9 stale emoji + hidden explanations cleared', () => {
    const cat: any = { id: 'i9', german: 'die Katze', arabic: 'القطة', emoji: '🐱', wordType: 'noun' };
    assert.equal(applySetItemGermanEdit(cat, { german: 'der Hund' }).emoji, '📚', 'cat emoji must not clue Hund');
    assert.equal(applySetItemGermanEdit(cat, { german: 'die Katze ' }).emoji, '🐱', 'typo-only fix keeps emoji');
    assert.equal(applySetItemGermanEdit(cat, { german: 'der Hund', emoji: '🐶' }).emoji, '🐶', 'explicit emoji wins');
    const ex: any = { id: 'e9', type: 'multiple_choice', question: 'old?', correctAnswer: 'habe', explanation: 'old why', explanationAr: 'شرح ظاهر', explanationDe: 'alt', explanationEn: 'old', source: 'original' };
    const edited = applyGrammarExerciseEdit(ex, { correctAnswer: 'hat' });
    assert.equal(edited.explanation, undefined);
    assert.equal(edited.explanationDe, undefined);
    assert.equal(edited.explanationEn, undefined);
    assert.equal(edited.explanationAr, 'شرح ظاهر', 'visible Arabic explanation kept for teacher to edit');
    assert.equal(applyGrammarExerciseEdit(ex, { question: 'new?' }).explanation, undefined);
    assert.equal(applyGrammarExerciseEdit(ex, { correctAnswer: 'hat', explanation: 'new why' }).explanation, 'new why', 'explicit explanation wins');
  });

  console.log(`\nreview20Learning: ${passed} checks passed`);
}

main().catch((err) => { console.error(err); process.exit(1); });
