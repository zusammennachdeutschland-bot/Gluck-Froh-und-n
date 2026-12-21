// Review23 ROUND7 teaching/games+worship — 2026-12-21. Unwired on
// purpose: run directly with
// `tsx src/tests/review23Round7TeachingGamesWorship20261221.test.ts`.
import assert from 'node:assert/strict';
import { localizeOverallCategory, overallCategoryBandForScore } from '../utils/overallCategory';
import { normalizeWorshipSettings } from '../services/worship/worshipSettings';
import {
  formatHudTimer,
  restoreGamificationStateFromSnapshot
} from '../shared/homeworkGamification';
import {
  ALL_VERBS,
  buildSafeVerbConjugationOptions,
  calculateUnifiedHomeworkQuestionCount,
  getVerbById,
  getVerbByInfinitive
} from '../shared/verbEngine';
import { bestDictationAlternative, buildDictationDeck } from '../shared/germanDictation';
import {
  azkarCompletion,
  emptyAzkarProgress,
  resetAzkarProgress,
  setAzkarCount
} from '../services/worship/azkarProgress';
import { getAzkar, getZikr } from '../services/worship/azkarData';
import {
  isTasbihRoundDone,
  resetTasbihRound,
  setTasbihPhrase,
  setTasbihTarget,
  tasbihFeedsRace,
  tasbihPhrase
} from '../services/worship/tasbih';
import { approxPagesForAyahCount } from '../services/worship/quranService';
import { getStudentDisplayName, isLikelyFemaleStudent } from '../utils/genderUtils';
import { stableStringify } from '../utils/gradesNudge';

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

check('missing score never overrides stored category', () => {
  // Number(null)/Number('')/Number(false) === 0 read as a real zero.
  for (const missing of [null, '', '  ', false, [], undefined, NaN]) {
    assert.equal(overallCategoryBandForScore(missing), null);
    assert.equal(localizeOverallCategory('Excellent', missing, 'en'), 'Excellent');
  }
  assert.equal(localizeOverallCategory('جيد', 70, 'en'), 'Excellent');
  assert.equal(localizeOverallCategory('Excellent', '39', 'en'), 'Needs Improvement');
  assert.equal(localizeOverallCategory('Excellent', 0, 'en'), 'Needs Improvement');
});

check('worship settings null fields fall back to defaults', () => {
  const s = normalizeWorshipSettings({
    beforePrayerMinutes: null, azkarIntervalMinutes: null,
    sahoorMinutesBeforeFajr: null, azkarStartHour: null, azkarEndHour: ''
  } as any);
  assert.equal(s.beforePrayerMinutes, 10);
  assert.equal(s.azkarIntervalMinutes, 15);
  assert.equal(s.sahoorMinutesBeforeFajr, 45);
  assert.equal(s.azkarStartHour, 6); // was 0 -> window 0-0 = all day
  assert.equal(s.azkarEndHour, 22);
  const real = normalizeWorshipSettings({ azkarStartHour: 0, beforePrayerMinutes: 5 });
  assert.equal(real.azkarStartHour, 0);
  assert.equal(real.beforePrayerMinutes, 5);
});

check('gamification restore caps absurd snapshot + HUD finite', () => {
  const s = restoreGamificationStateFromSnapshot({
    points: 1e15, streak: 1e9, maxStreak: 1e9,
    timeRemainingSeconds: 1e12, initialTimerSeconds: 1e12,
    freezeRemainingSeconds: 1e12, slowMotionRemainingSeconds: 1e12
  } as any, 10);
  assert.ok(s.points <= 1000000);
  assert.ok(s.streak <= 10000 && s.maxStreak <= 10000);
  assert.ok(s.timeRemainingSeconds <= 86400);
  assert.ok(s.initialTimerSeconds <= 86400);
  assert.ok(s.freezeRemainingSeconds <= 86400);
  assert.ok(s.slowMotionRemainingSeconds <= 86400);
  assert.equal(formatHudTimer(Infinity), '00:00');
  assert.equal(formatHudTimer(NaN), '00:00');
  assert.equal(formatHudTimer(125), '02:05');
  assert.equal(formatHudTimer(1e9), '1440:00');
});

check('verb options/count/lookup junk-safe', () => {
  const verb = ALL_VERBS[0];
  const nan = buildSafeVerbConjugationOptions(verb, 'ich', NaN);
  assert.ok(nan.options.length >= 2, 'NaN maxOptions dealt answer-only');
  assert.ok(nan.options.includes(nan.correctAnswer));
  assert.equal(new Set(nan.options.map((o) => o.toLowerCase())).size, nan.options.length);
  assert.ok(buildSafeVerbConjugationOptions(verb, 'ich', Infinity).options.length <= 10);
  assert.equal(getVerbById(42 as any), undefined);
  assert.equal(getVerbByInfinitive(null as any), undefined);
  const total = calculateUnifiedHomeworkQuestionCount({
    questionTypes: ['verb_conjugation', 'verb_sentence'] as any,
    vocabItemsCount: NaN, verbCount: Infinity, grammarExercisesCount: NaN
  });
  assert.ok(Number.isFinite(total));
  assert.equal(calculateUnifiedHomeworkQuestionCount({
    questionTypes: ['verb_conjugation'] as any, vocabItemsCount: 0, verbCount: 20
  }), 120);
});

check('dictation deck/alternatives survive junk rows', () => {
  const deck = buildDictationDeck([
    null, 'junk', { id: 7, german: 'der Hund', arabic: 42 },
    { id: 'b', german: 42 }, { id: 'c', german: 'die Katze', arabic: 'قطة' }
  ] as any);
  assert.deepEqual(deck.map((d) => d.german), ['der Hund', 'die Katze']);
  assert.equal(deck[0].meaning, undefined);
  assert.equal(deck[1].meaning, 'قطة');
  assert.deepEqual(buildDictationDeck(null as any), []);
  assert.equal(bestDictationAlternative('Hund', null as any).heard, '');
});

check('azkar/tasbih junk period and null state safe', () => {
  assert.deepEqual(getAzkar('noon' as any), []);
  assert.equal(getZikr('noon' as any, 'x'), undefined);
  const progress = emptyAzkarProgress('2026-12-21');
  assert.equal(azkarCompletion(progress, 'noon' as any).total, 0);
  assert.equal(setAzkarCount(progress, 'noon' as any, 'x', 3), progress);
  assert.equal(resetAzkarProgress(progress, 'noon' as any), progress);
  assert.ok(!('noon' in resetAzkarProgress(progress, 'noon' as any)));
  assert.equal(tasbihPhrase(null as any).id, 'subhanallah');
  assert.equal(isTasbihRoundDone(null as any), false);
  assert.equal(tasbihFeedsRace(null as any), false);
  assert.equal(setTasbihPhrase(null as any, 'alhamdulillah').phraseId, 'alhamdulillah');
  assert.equal(setTasbihTarget(null as any, 100).target, 100);
  assert.equal(resetTasbihRound(null as any).count, 0);
});

check('quran pages capped, gender junk-safe, stableStringify honest', () => {
  assert.equal(approxPagesForAyahCount(1e9), 604);
  assert.ok(approxPagesForAyahCount(6236) <= 604);
  assert.equal(isLikelyFemaleStudent(42 as any), false);
  assert.equal(getStudentDisplayName({ name: 'X', certificateName: 42 } as any, 'en'), 'X');
  assert.equal(getStudentDisplayName({ name: 42 } as any, 'ar'), '');
  assert.notEqual(stableStringify({ d: new Date(0) }), stableStringify({ d: new Date(9999) }));
  assert.equal(stableStringify({ a: undefined, b: 1 }), stableStringify({ b: 1 }));
  const circular: any = { a: 1 };
  circular.self = circular;
  assert.ok(stableStringify(circular).includes('[Circular]'));
  assert.equal(stableStringify({ n: 10n }), '{"n":"10n"}');
  // Shared (non-circular) references still fingerprint by value.
  const shared = { x: 1 };
  assert.equal(stableStringify({ p: shared, q: shared }), '{"p":{"x":1},"q":{"x":1}}');
});

console.log(`\n${passed} checks passed`);
