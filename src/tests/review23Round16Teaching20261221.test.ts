// Review23 ROUND16 teaching/games/homework/sets/worship — 2026-12-21.
// NEW only (rounds 1-15 deduped): teach missing-sequence junk rng,
// NFD teach distractors/tiles, retry limit, game-setup pool/team
// junk, grammar-edit stale options/highlight/tips, kind-switch loss
// counts, translation whitespace, library search/recent/folder
// grade10, localized-title fallbacks, live-set status variants,
// grade-filter fail-open, classroom choices/merge/power-card,
// homework missing-id padding, worship id padding, tug junk mode.
// Unwired on purpose: run directly with
// `TZ=Africa/Cairo tsx src/tests/review23Round16Teaching20261221.test.ts`.
import assert from 'node:assert/strict';
import {
  applyWordCompleteChoice,
  dedupeTeachChoices,
  emptyWordCompleteProgress,
  isValidTeachDistractor,
  normalizeTeachSyllables,
  pickTeachMissingSequenceIndices,
  pickTeachRetryDistractors
} from '../shared/components/LernstudioTeachPage';
import {
  isQuestionTypePoolEmpty,
  resolveGameSetupTeamNames
} from '../shared/components/LernstudioGameSetupScreen';
import {
  applyGrammarExampleEdit,
  applyGrammarExerciseEdit,
  applyGrammarRuleEdit,
  describeKindSwitchLosses,
  resolveSetTranslationUpdates
} from '../shared/components/LernstudioSetEditorModal';
import {
  folderCreationContext,
  matchesLibrarySearchQuery,
  resolveRecentSets
} from '../shared/components/LernstudioView';
import {
  filterLernstudioSetsByQuery,
  getLocalizedSetDescription,
  getLocalizedSetTitle,
  getLocalizedSetTopic,
  isLiveLernstudioSet,
  matchesGradeFilter
} from '../shared/lernstudioTranslations';
import {
  buildChoicesForItem,
  cleanTeamDisplayName,
  getPowerCardLocalized,
  mergeClassroomTeamScores
} from '../shared/components/LernstudioClassroomBoard';
import { countMissingSelectedIds } from '../shared/components/LernstudioHomeworkModal';
import { getAzkar, getHisnCategory, getZikr } from '../services/worship/azkarData';
import { tugOfWarAnswerCountsTowardAccuracy } from '../shared/components/games/LernstudioTugOfWarGame';

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

check('teach missing sequence: junk rng / fractional length stay in-word', () => {
  for (const random of [() => -1, () => NaN, () => 2, () => Infinity]) {
    const idx = pickTeachMissingSequenceIndices('Hund', 2, random);
    assert.equal(idx.length, 2, `rng ${random()}`);
    assert.ok(idx.every((i) => Number.isInteger(i) && i >= 0 && i < 4));
    assert.equal(idx[1], idx[0] + 1);
  }
  assert.equal(pickTeachMissingSequenceIndices('Hund', 2.9, () => 0).length, 2);
  assert.deepEqual(pickTeachMissingSequenceIndices('Hund', NaN, () => 0), []);
});

check('teach NFD: syllables, distractor identity, word-complete tile', () => {
  assert.deepEqual(normalizeTeachSyllables(['scho\u0308n', '  ']), ['schön']);
  const target: any = { id: 't', german: 'schön', arabic: 'جميل' };
  const nfdTwin: any = { id: 'x', german: 'scho\u0308n', arabic: 'آخر' };
  assert.equal(isValidTeachDistractor(target, nfdTwin, 'ar'), false);
  const dupTarget: any = { id: 't', german: 'hässlich', arabic: 'قبيح' };
  const other: any = { id: 'y', german: 'groß', arabic: 'كبير' };
  assert.deepEqual(
    dedupeTeachChoices(target, [target, dupTarget, null as any, other], 'ar').map((i) => i.id),
    ['t', 'y']
  );
  const done = applyWordCompleteChoice(
    emptyWordCompleteProgress(),
    ['ö'],
    { id: 'c1', char: 'o\u0308' }
  );
  assert.equal(done.outcome, 'complete');
});

check('teach retry distractors: limit 0 picks none, NaN limit is bounded', () => {
  const target: any = { id: 't', german: 'der Hund', arabic: 'كلب' };
  const pool: any[] = Array.from({ length: 6 }, (_, i) => ({
    id: `i${i}`, german: `Wort${i}`, arabic: `معنى${i}`
  }));
  assert.deepEqual(pickTeachRetryDistractors(target, pool, 'ar', 0), []);
  assert.ok(pickTeachRetryDistractors(target, pool, 'ar', NaN).length <= 3);
  assert.equal(pickTeachRetryDistractors(target, pool, 'ar', 2.9).length, 2);
});

check('game setup: NaN/negative pools are empty; junk team count keeps teams', () => {
  const pools = { itemCount: 5, grammarExerciseCount: 2, hasVerbContent: true, isArticleSupported: true };
  assert.equal(isQuestionTypePoolEmpty('de_to_ar', { ...pools, itemCount: NaN }), true);
  assert.equal(isQuestionTypePoolEmpty('grammar', { ...pools, grammarExerciseCount: -1 }), true);
  assert.equal(isQuestionTypePoolEmpty('mixed', { ...pools, itemCount: NaN, grammarExerciseCount: NaN, hasVerbContent: false }), true);
  assert.equal(isQuestionTypePoolEmpty('junk' as any, pools), true);
  assert.deepEqual(
    resolveGameSetupTeamNames({ rosterMode: 'split_teams', groupStudentNames: [], teamNames: ['A', 'B'], activeTeamsCount: NaN }),
    ['A', 'B']
  );
  assert.deepEqual(
    resolveGameSetupTeamNames({ rosterMode: 'split_teams', groupStudentNames: [], teamNames: ['A', 'B', 'C'], activeTeamsCount: 2.9 }),
    ['A', 'B']
  );
  assert.deepEqual(
    resolveGameSetupTeamNames({ rosterMode: 'individual', groupStudentNames: ['  ', 'Ahmed', ''], teamNames: ['A'], activeTeamsCount: 1 }),
    ['Ahmed']
  );
});

check('grammar edit: answer change rewrites stale options; highlight is whole-word', () => {
  const ex: any = {
    id: 'e1', type: 'multiple_choice', question: 'Er ___ hier.',
    correctAnswer: 'ist', options: ['ist', 'sind', 'bin']
  };
  const edited = applyGrammarExerciseEdit(ex, { correctAnswer: 'war' });
  assert.ok(edited.options?.includes('war'), `options ${edited.options}`);
  assert.ok(!edited.options?.includes('ist'));
  assert.equal(edited.options?.length, 3);

  const example: any = { german: 'Das Haus ist neu.', arabic: 'البيت جديد', highlight: 'Haus' };
  assert.equal(
    applyGrammarExampleEdit(example, { german: 'Das Hausaufgabenheft ist neu.' }).highlight,
    undefined
  );
  assert.equal(
    applyGrammarExampleEdit(
      { ...example, german: 'Das Haus ist schön.', highlight: 'schön' },
      { german: 'Das Haus ist scho\u0308n.' }
    ).highlight,
    'schön'
  );

  const rule: any = {
    title: 'T', pattern: 'P', summaryAr: 'أ', summaryDe: 'alt', summaryEn: 'old',
    tipAr: 'ta', tipDe: 'td', tipEn: 'te'
  };
  const ruleEdited = applyGrammarRuleEdit(rule, { summaryDe: 'neu', summaryEn: 'new' });
  assert.equal(ruleEdited.tipDe, undefined);
  assert.equal(ruleEdited.tipEn, undefined);
  assert.equal(ruleEdited.tipAr, 'ta');
});

check('kind-switch losses + translation updates: junk counts, padded rename', () => {
  const losses = describeKindSwitchLosses({
    setKind: 'vocab', validItemCount: NaN, verbItemCount: 0,
    grammarExerciseCount: Infinity, grammarRuleCount: 2.7,
    grammarExampleCount: NaN, hasGrammarExplanation: false,
    customExerciseCount: 1.9, isRtl: false
  });
  assert.ok(!/NaN|Infinity/.test(losses.join(' ')), losses.join(' | '));
  assert.ok(!/2\.7|1\.9/.test(losses.join(' ')), losses.join(' | '));

  const setToEdit: any = {
    title: 'Tiere', topic: 'Natur', description: 'Wörter',
    titleTranslations: { ar: 'حيوانات' },
    topicTranslations: { ar: 'طبيعة' },
    descriptionTranslations: { ar: 'كلمات' }
  };
  assert.deepEqual(
    resolveSetTranslationUpdates(setToEdit, {
      title: '  Tiere ', topic: ' Natur', description: 'Wörter  ',
      isNonOwnedFork: false, copySuffix: ' (Copy)'
    }),
    {}
  );
});

check('library: search null rows, recent padded ids, grade10 folder', () => {
  const set: any = {
    id: 's1', title: 'Tiere', items: [null, { german: 'der Hund', arabic: 'كلب', english: 'dog' }]
  };
  assert.equal(matchesLibrarySearchQuery(set, 'dog', ''), true);
  assert.equal(matchesLibrarySearchQuery(set, 'katze', ''), false);
  assert.deepEqual(
    resolveRecentSets([' s1 ', 'gone'], [null as any, set]).map((s: any) => s.id),
    ['s1']
  );
  assert.equal(
    folderCreationContext({
      folderViewMode: 'book', selectedSeriesFolder: 'schritte',
      selectedStageFolder: 'grade10', selectedGradeFolder: null,
      selectedGradeBookFolder: null
    }).initialGrade,
    'جريد 10'
  );
  assert.equal(
    folderCreationContext({
      folderViewMode: 'grade', selectedSeriesFolder: null,
      selectedStageFolder: null, selectedGradeFolder: 'grade_4',
      selectedGradeBookFolder: 'mine'
    }).initialSeries,
    undefined
  );
});

check('localized set fields: blank translations fall back, padded topic translates', () => {
  assert.equal(
    getLocalizedSetTitle({ title: 'Tiere', titleTranslations: { en: '   ' } } as any, 'en'),
    'Tiere'
  );
  assert.equal(getLocalizedSetTopic({ topic: '  Farben ' } as any, 'en'), 'Colors');
  assert.equal(getLocalizedSetTopic({ topic: 'Begru\u0308ßungen und Verabschiedungen' } as any, 'en'), 'Greetings & Farewells');
  assert.equal(
    getLocalizedSetDescription(
      { description: '', descriptionTranslations: { en: 'Animals for kids' } } as any,
      'en'
    ),
    'Animals for kids'
  );
});

check('sets: padded/cased dead status stays dead; grade filter fails closed', () => {
  assert.equal(isLiveLernstudioSet({ id: 'a', status: ' Deleted ' } as any), false);
  assert.equal(isLiveLernstudioSet({ id: 'a', status: 'ARCHIVED' } as any), false);
  assert.equal(isLiveLernstudioSet({ id: 'a', archived: 'true' } as any), false);
  assert.equal(isLiveLernstudioSet({ id: 'a', status: 'published' } as any), true);
  assert.equal(matchesGradeFilter({ grade: 'Grade 4' } as any, 'junk_filter'), false);
  assert.equal(matchesGradeFilter({ grade: 'جريد ١' } as any, 'grade_1'), true);
  assert.equal(matchesGradeFilter({ grade: 'Grade 1' } as any, ' grade_1 '), true);
  const sets: any[] = [
    { id: 's1', title: 'Tiere', items: [{ german: 'der Hund', arabic: 'كلب', english: 'dog', plural: 'die Hunde' }] }
  ];
  assert.equal(filterLernstudioSetsByQuery(sets, 'dog').length, 1);
  assert.equal(filterLernstudioSetsByQuery(sets, 'hunde').length, 1);
});

check('classroom: NFD choice dupe, NaN merge scores, junk power card, team name', () => {
  const target: any = { id: 't', german: 'schön', arabic: 'جميل', emoji: '✨' };
  const pool: any[] = [
    target,
    { id: 'x', german: 'scho\u0308n', arabic: 'آخر' },
    { id: 'y', german: 'groß', arabic: 'كبير' },
    { id: 'z', german: 'klein', arabic: 'صغير' },
    { id: 'w', german: 'neu', arabic: 'جديد' }
  ];
  const options = buildChoicesForItem(target, pool, 'ar_to_de', 'ar', () => 0.5);
  const labels = options.map((o) => o.label.normalize('NFC').toLowerCase());
  assert.equal(new Set(labels).size, labels.length, labels.join(','));
  assert.equal(options.filter((o) => o.isCorrect).length, 1);

  const merged = mergeClassroomTeamScores(
    [{ id: 'a', name: 'A', score: NaN, streak: -3 }],
    [{ id: 'a', name: 'A2', score: 0, streak: 0 }]
  );
  assert.equal(merged[0].score, 0);
  assert.equal(merged[0].streak, 0);

  const card = getPowerCardLocalized('junk_card' as any, {} as any);
  assert.ok(card && card.title && card.emoji && card.bg);
  assert.equal(cleanTeamDisplayName('الفريق الأحمر (🔴)  '), '🔴');
});

check('homework missing ids + worship ids + tug junk mode', () => {
  assert.equal(countMissingSelectedIds([' a ', 'b', '', '  '], ['a']), 1);
  assert.equal(countMissingSelectedIds(['a'], [' a ']), 0);
  const morning = getAzkar('morning');
  assert.ok(morning.length > 0);
  assert.equal(getAzkar(' morning ' as any).length, morning.length);
  assert.equal(getZikr('morning', ` ${morning[0].id} `)?.id, morning[0].id);
  assert.equal(getHisnCategory(' waking ')?.id, 'waking');
  assert.equal(tugOfWarAnswerCountsTowardAccuracy('teams', 2), true);
  assert.equal(tugOfWarAnswerCountsTowardAccuracy('vs_bot', 2), false);
  assert.equal(tugOfWarAnswerCountsTowardAccuracy('junk' as any, 2), false);
  assert.equal(tugOfWarAnswerCountsTowardAccuracy('teams', 3 as any), false);
});

check('teach missing sequence: Infinity length terminates in-word', () => {
  const idx = pickTeachMissingSequenceIndices('Hund', Infinity, () => 0);
  assert.ok(idx.length >= 1 && idx.length <= 4);
  assert.ok(idx.every((i) => i >= 0 && i < 4));
});

console.log(`\n${passed} checks passed`);
