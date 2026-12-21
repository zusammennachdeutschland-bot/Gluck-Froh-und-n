// Review23 ROUND18 teaching/games/homework/sets/worship — 2026-12-21.
// NEW only (rounds 1-17 deduped): untouched exports of the question/
// vocabulary adapters, grammarEngine kind/type/localized/strip helpers,
// homework gamification tick/answer/bonus, translation interpolation,
// colour helpers, Hisn category lookup. Themes: NFD umlauts, padded/
// cased enum + locale variants, junk-typed synced fields, NaN.
// Unwired on purpose: run directly with
// `TZ=Africa/Cairo tsx src/tests/review23Round18Teaching20261221.test.ts`.
import assert from 'node:assert/strict';
import {
  buildGrammarExerciseOptions,
  chunkSentenceIntoBlocks,
  extractMissingLetterChar,
  getGameCompatibilityForSet,
  isPlayableDynamicQuestion
} from '../shared/lernstudioQuestionAdapter';
import {
  buildMissingLetterMask,
  getItemPromptText,
  getSetPlayableItems,
  isValidMeaningDistractor,
  partitionSaveableGrammarExercises,
  partitionSaveableSetItems
} from '../shared/lernstudioVocabularyAdapter';
import {
  evaluateNormalizedGrammarAnswer,
  getLocalizedGrammarField,
  hasGrammarContent,
  inferSetKind,
  isOrderingBankPieceUsed,
  isValidGrammarExerciseType,
  stripHeavyGrammarMediaForSync
} from '../shared/grammarEngine';
import {
  applyAnswerGamification,
  applyBonusCardSelection,
  createInitialGamificationState,
  tickGamificationTimer
} from '../shared/homeworkGamification';
import {
  cleanLegacyPlaceholderNote,
  interpolateTranslation
} from '../utils/translationParams';
import { getHisnCategory } from '../services/worship/azkarData';
import {
  hexToRgb,
  hsvToRgb,
  localizedShadeName,
  rgbToHex,
  rgbToHsv
} from '../utils/colorUtils';

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

check('missing letter: blank past word / double blank invents no letter', () => {
  assert.equal(extractMissingLetterChar('Hund', 'Hund_'), '');
  assert.equal(extractMissingLetterChar('Hund', 'H__d'), '');
  assert.equal(extractMissingLetterChar('der Hund', 'der H_nd'), 'u');
  assert.equal(buildMissingLetterMask(' der Hund'), 'Hu_d');
  // NFD schön is one word: mask is NFC and blanks a real consonant.
  const mask = buildMissingLetterMask('scho\u0308n');
  assert.equal(mask.normalize('NFC'), mask);
  assert.equal(mask.length, 'schön'.length);
  assert.equal((mask.match(/_/g) || []).length, 1);
});

check('chunk blocks: NaN/fractional maxBlocks never lose or over-split', () => {
  assert.deepEqual(
    chunkSentenceIntoBlocks('Ich gehe heute zur Schule', NaN).join(' '),
    'Ich gehe heute zur Schule'
  );
  assert.ok(chunkSentenceIntoBlocks('a b c d e f', 2.5).length <= 2);
  assert.deepEqual(chunkSentenceIntoBlocks('a b c', Infinity), ['a', 'b', 'c']);
});

check('grammar options: junk accepted, no correct, padded type', () => {
  const opts = buildGrammarExerciseOptions(
    { id: '1', type: 'multiple_choice', question: 'q', correctAnswer: 'war',
      options: ['war', 'ist'], acceptedAnswers: 'ist' as any } as any, []);
  assert.ok(opts?.includes('war'));
  // No correct answer = unwinnable choice question, never dealt.
  assert.equal(buildGrammarExerciseOptions(
    { id: '1', type: 'multiple_choice', question: 'q', correctAnswer: '',
      options: ['a', 'b'] } as any, []), undefined);
  assert.equal(buildGrammarExerciseOptions(
    { id: '1', type: ' Short_Answer ', question: 'q', correctAnswer: 'war',
      options: ['war', 'ist'] } as any, []), undefined);
  assert.equal(buildGrammarExerciseOptions(null as any, null as any), undefined);
});

check('playable question: NFD correct counts, junk options/pieces safe', () => {
  assert.equal(isPlayableDynamicQuestion(
    { correctAnswer: 'scho\u0308n', options: ['schön', 'gut'] } as any), true);
  assert.equal(isPlayableDynamicQuestion(
    { correctAnswer: 'a', options: 'ab' as any } as any), false);
  assert.equal(isPlayableDynamicQuestion(
    { correctAnswer: 'a b', type: 'sentence_builder', sentencePieces: 'ab' as any } as any), false);
});

check('meaning prompt/distractor: NFD leak, blank or NFD-dupe distractor', () => {
  assert.equal(getItemPromptText({ german: 'scho\u0308n', arabic: 'schön' } as any), '');
  assert.equal(isValidMeaningDistractor(
    { id: '1', german: 'Hund', arabic: 'كلب' } as any,
    { id: '2', german: '  ', arabic: 'قط' } as any), false);
  assert.equal(isValidMeaningDistractor(
    { id: '1', german: 'schön', arabic: 'جميل' } as any,
    { id: '2', german: 'scho\u0308n', arabic: 'حلو' } as any), false);
});

check('save partitions: junk-typed fields, NFD dupes, accepted variants kept', () => {
  const items = partitionSaveableSetItems([
    { german: 123, arabic: 'x' } as any,
    { german: 'schön', arabic: 'جميل' } as any,
    { german: 'scho\u0308n', arabic: 'جميل' } as any,
    { german: 'der  Hund', arabic: 'كلب' } as any,
    { german: 'Hund', article: 'der', arabic: 'كلب' } as any
  ]);
  assert.equal(items.validItems.length, 2);
  assert.equal(items.droppedCount, 3);
  const ex = partitionSaveableGrammarExercises([
    { type: 'fill_blank', question: 'q', correctAnswer: 'war', options: ['war'], acceptedAnswers: ['gewesen'] },
    { type: 'fill_blank', question: 'q', correctAnswer: 'war', options: ['war'], acceptedAnswers: ['ist'] },
    { type: 'fill_blank', question: 7, correctAnswer: 'war' } as any
  ] as any);
  assert.equal(ex.validExercises.length, 2);
});

check('compatibility: padded game id, locale reason, blank items not playable', () => {
  const grammarSet: any = {
    setKind: 'grammar', items: [{ german: 'Hund' }],
    grammarContent: { exercises: [{ id: 'e', type: 'fill_blank', question: 'q', correctAnswer: 'a' }] }
  };
  const compat = getGameCompatibilityForSet(' Memory ' as any, grammarSet, 'de-DE');
  assert.equal(compat.isPlayable, false);
  assert.equal(compat.localizedReason, compat.reasonDe);
  assert.equal(getSetPlayableItems(
    { items: [null, { german: ' ' }, { german: 'Hund' }] } as any).length, 1);
  assert.equal(getGameCompatibilityForSet('classroom',
    { items: [{ german: ' ' }, { german: '' }] } as any).isPlayable, false);
});

check('grammar kind/type: padded/cased enums, junk grammarContent safe', () => {
  assert.equal(isValidGrammarExerciseType(' Multiple_Choice '), true);
  assert.equal(inferSetKind({ setKind: ' Grammar ', items: [] } as any), 'grammar');
  assert.equal(hasGrammarContent({ grammarContent: { explanationAr: 123 } } as any), false);
  assert.equal(hasGrammarContent({ grammarContent: { rules: 'abc' } } as any), false);
});

check('answer grading: accepted string is not chars, NFD equals NFC', () => {
  assert.equal(evaluateNormalizedGrammarAnswer('i',
    { correctAnswer: 'war', acceptedAnswers: 'ist' as any }), false);
  assert.equal(evaluateNormalizedGrammarAnswer('scho\u0308n',
    { correctAnswer: 'schön' }), true);
  assert.equal(evaluateNormalizedGrammarAnswer('war', null as any), false);
  assert.equal(isOrderingBankPieceUsed(['schön', 'gut'], 0, ['scho\u0308n']), true);
  assert.equal(isOrderingBankPieceUsed(null as any, 0, []), true);
});

check('localized field + sync strip: locale variants, DATA: blobs', () => {
  const obj = { explanationAr: 'ع', explanationDe: 'de', explanationEn: 'en' };
  assert.equal(getLocalizedGrammarField(obj, 'explanation', 'de-DE'), 'de');
  assert.equal(getLocalizedGrammarField(obj, 'explanation', ' EN '), 'en');
  const stripped: any = stripHeavyGrammarMediaForSync({
    imageUrl: 'data:image/png;base64,xxx',
    items: [{ imageUrl: ' DATA:image/png;base64,xxx', german: 'Hund' }]
  } as any);
  assert.equal(stripped.imageUrl, undefined);
  assert.equal(stripped.items[0].imageUrl, undefined);
  assert.equal(stripped.items[0].german, 'Hund');
});

check('gamification: NaN tick/parity, padded question id, NaN bonus card', () => {
  const base = createInitialGamificationState(10);
  const ticked = tickGamificationTimer({ ...base, timeRemainingSeconds: NaN });
  assert.ok(Number.isFinite(ticked.timeRemainingSeconds));
  const slow = tickGamificationTimer(
    { ...base, slowMotionRemainingSeconds: 5, slowMotionTickParity: NaN });
  assert.ok(Number.isFinite(slow.slowMotionTickParity));
  const first = applyAnswerGamification(base,
    { questionId: ' q1 ', questionIndex: 0, isCorrect: true });
  const dupe = applyAnswerGamification(first.nextState,
    { questionId: 'q1', questionIndex: 0, isCorrect: true });
  assert.equal(dupe.ignoredDuplicate, true);
  assert.equal(dupe.nextState.points, first.nextState.points);
  const bonus = applyBonusCardSelection({
    ...base,
    pendingBonusRound: {
      roundId: 'r', triggerQuestionId: 'q', triggerQuestionIndex: 0,
      cards: [{ instanceId: 'c', pointsDelta: NaN, timeDeltaSeconds: NaN,
        type: 'x', titleEn: '', titleAr: '', effectBadgeAr: '' } as any]
    }
  }, 'c');
  assert.ok(Number.isFinite(bonus.nextState.points));
  assert.ok(Number.isFinite(bonus.nextState.timeRemainingSeconds));
});

check('translation: prototype params never leak code, NaN/junk safe', () => {
  assert.equal(interpolateTranslation('x {toString} {constructor} y', {}), 'x y');
  assert.equal(interpolateTranslation('n={n}', { n: NaN }), 'n=');
  assert.equal(interpolateTranslation(null as any), '');
  assert.deepEqual(cleanLegacyPlaceholderNote({ notes: 123 as any }), { notes: 123 });
});

check('worship + colour: Hisn case, NaN colour math, locale shade', () => {
  assert.equal(getHisnCategory(' Morning ')?.id, 'morning');
  assert.match(rgbToHex(NaN, 0, 0), /^#[0-9a-f]{6}$/);
  const hsv = hsvToRgb(NaN, 50, 50);
  assert.ok([hsv.r, hsv.g, hsv.b].every(Number.isFinite));
  const back = rgbToHsv(510, -10, 0);
  assert.ok(back.s >= 0 && back.s <= 100 && back.v >= 0 && back.v <= 100);
  assert.equal(localizedShadeName(
    { name: 'Red', nameAr: 'أحمر', nameDe: 'Rot', hex: '#f00' }, 'ar-EG'), 'أحمر');
  assert.deepEqual(hexToRgb(null as any), { r: 59, g: 130, b: 246 });
  assert.deepEqual(hexToRgb('#ff000080'), { r: 255, g: 0, b: 0 });
});

console.log(`\n${passed} checks passed`);
