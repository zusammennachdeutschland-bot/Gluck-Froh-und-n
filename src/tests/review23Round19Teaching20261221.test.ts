// Review23 ROUND19 teaching/games/homework/sets/worship — 2026-12-21.
// NEW only (rounds 1-18 deduped): untouched exports — certificate
// default text, game-setup supported-types/timer/minimum, Ultimate XO
// simulate/decide, sorting streak points, sound-mute setter, homework
// review-list storage + linked recording, tasbih setters, azkar
// canonical period/id writes, race score/mask/toggle, weather kind/URL,
// Ramadan date-string guard, builtin set/verb/children integrity.
// Themes: prototype keys, padded/cased enums, junk-typed synced fields.
// Unwired on purpose: run directly with
// `TZ=Africa/Cairo tsx src/tests/review23Round19Teaching20261221.test.ts`.
import assert from 'node:assert/strict';
import { getCertificateDefaultText } from '../data/certificateTypes';
import { DEFAULT_LERNSTUDIO_SETS } from '../data/defaultLernstudioSets';
import {
  CHILDREN_LEVEL_CATEGORIES,
  CHILDREN_TOPICS_PRESETS
} from '../data/childrenTopicsPreset';
import {
  ALL_VERBS,
  BUILTIN_VERB_GROUPS,
  VERBS_BY_ID
} from '../shared/verbLibrary/verbGroups';
import {
  getMinPlayableItemsForGame,
  getSupportedQuestionTypes,
  isQuestionTimerSupported,
  resolveEffectiveQuestionType
} from '../shared/components/LernstudioGameSetupScreen';
import {
  decideUltimateTicTacToeMatchPassed,
  simulateMove
} from '../shared/components/games/LernstudioUltimateTicTacToeGame';
import { sortingPointsForStreak } from '../shared/components/games/LernstudioSortingGame';
import { isSoundMuted, setSoundMuted } from '../shared/lernstudioAudioUtils';
import {
  loadReviewList,
  reviewListStorageKey,
  reviewWordToLernstudioItem,
  saveReviewList,
  toLinkedRecording
} from '../utils/homeworkIdeas';
import {
  emptyTasbih,
  resetTasbihRound,
  setTasbihPhrase,
  setTasbihTarget
} from '../services/worship/tasbih';
import {
  azkarCount,
  incrementAzkar,
  resetAzkarProgress,
  setAzkarCount
} from '../services/worship/azkarProgress';
import {
  raceDayScore,
  raceMask,
  toggleRacePrayer
} from '../services/worship/raceTracker';
import { buildWeatherUrl, weatherKind } from '../services/worship/weather';
import { DEFAULT_CITY, isRamadanDateStr } from '../services/worship/prayerTimes';

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

check('certificate default text: prototype/padded type+lang never crash or leak objects', () => {
  for (const bad of ['__proto__', 'constructor', 'toString', ' achievement ', 'ACHIEVEMENT']) {
    const text = getCertificateDefaultText(bad as never, 'de');
    assert.equal(typeof text.title, 'string');
    assert.ok(text.title.length > 0);
  }
  const protoLang = getCertificateDefaultText('achievement', '__proto__' as never);
  assert.equal(typeof protoLang.title, 'string');
  const paddedAr = getCertificateDefaultText('achievement', ' AR ' as never);
  const ar = getCertificateDefaultText('achievement', 'ar');
  assert.deepEqual(paddedAr, ar);
});

check('game setup: padded/cased mode+type resolve like canonical', () => {
  assert.deepEqual(getSupportedQuestionTypes(' Race '), getSupportedQuestionTypes('race'));
  assert.equal(resolveEffectiveQuestionType('race', ' Grammar ' as never), 'grammar');
  assert.equal(resolveEffectiveQuestionType(' Sentence_Builder ', 'grammar' as never), 'mixed');
  assert.equal(isQuestionTimerSupported(' Bridge_Builder '), true);
  assert.equal(getMinPlayableItemsForGame(' grammar ' as never, false), 1);
  // Later rounds widened the flag reader to junk-typed truthy
  // spellings ('yes'/نعم/true/1) like every other stored flag, so a
  // mixed set with self-contained content keeps the 1-item minimum;
  // a falsy spelling still needs the full 4 (victory rule).
  assert.equal(getMinPlayableItemsForGame('mixed', 'yes' as never), 1);
  assert.equal(getMinPlayableItemsForGame('mixed', 'no' as never), 4);
});

check('ultimate XO: closed board immutable, junk boards safe, padded decide', () => {
  const sub = Array.from({ length: 9 }, () => Array(9).fill(null));
  const macro = Array(9).fill(null) as never[];
  (macro as unknown[])[0] = 'X';
  const closed = simulateMove(sub as never, macro as never, { boardIdx: 0, cellIdx: 4 }, 'O');
  assert.equal(closed.nextSubBoards[0][4], null);
  assert.equal(closed.nextMacroBoard[0], 'X');
  const junk = simulateMove(null as never, null as never, { boardIdx: 0, cellIdx: 0 }, 'X');
  assert.equal(junk.macroOutcome.winner, null);
  assert.equal(
    decideUltimateTicTacToeMatchPassed({
      matchWinner: 'O', opponentMode: ' PVP ' as never, accuracy: 100
    }),
    true
  );
  assert.equal(
    decideUltimateTicTacToeMatchPassed({
      matchWinner: 'x' as never, opponentMode: 'ai' as never, accuracy: 100
    }),
    true
  );
});

check('sorting streak points: junk streak is base points, real streak ramps', () => {
  assert.equal(sortingPointsForStreak('5' as never), 50);
  assert.equal(sortingPointsForStreak(NaN), 50);
  assert.equal(sortingPointsForStreak(-3), 50);
  assert.equal(sortingPointsForStreak(2), 50);
  assert.equal(sortingPointsForStreak(3), 100);
  assert.equal(sortingPointsForStreak(5), 150);
});

check('sound mute: junk-typed value never mutes or returns non-boolean', () => {
  setSoundMuted('false' as never);
  assert.equal(isSoundMuted(), false);
  setSoundMuted(0 as never);
  assert.equal(isSoundMuted(), false);
  setSoundMuted(true);
  assert.equal(isSoundMuted(), true);
  setSoundMuted(false);
  assert.equal(isSoundMuted(), false);
});

check('homework review storage: padded id, whitespace/dup/other-student rows tamed', () => {
  const store = new Map<string, string>();
  (globalThis as Record<string, unknown>).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); }
  };
  try {
    assert.equal(reviewListStorageKey(' s1 '), reviewListStorageKey('s1'));
    saveReviewList(' s1 ', [
      { key: ' Hund ', germanWord: ' der Hund ', arabic: ' كلب ', incorrectCount: 2, studentIds: ['other'] },
      { key: 'hund', germanWord: 'der Hund', incorrectCount: 1, studentIds: ['s1'] },
      { key: ' ', germanWord: ' ', incorrectCount: 9, studentIds: ['s1'] }
    ] as never);
    const loaded = loadReviewList('s1');
    assert.equal(loaded.length, 1);
    assert.equal(loaded[0].key, 'hund');
    assert.equal(loaded[0].germanWord, 'der Hund');
    assert.deepEqual(loaded[0].studentIds, ['s1']);
    assert.deepEqual(
      reviewWordToLernstudioItem({ key: ' Hund ', germanWord: ' der Hund ', arabic: ' كلب ' } as never),
      { id: 'review:hund', german: 'der Hund', arabic: 'كلب' } // stale pin: R28 canonical key lowercases, so ' Hund '/'hund' mint ONE item id
    );
    const linked = toLinkedRecording({
      id: ' r1 ', recordingUrl: ' javascript:alert(1) ', title: ' T '
    } as never);
    assert.equal(linked.id, 'r1');
    assert.equal(linked.url, '');
    assert.equal(linked.title, 'T');
    const ok = toLinkedRecording({
      id: 'r2', recordingUrl: ' https://example.com/v ', title: 'T'
    } as never);
    assert.equal(ok.url, 'https://example.com/v');
  } finally {
    delete (globalThis as Record<string, unknown>).localStorage;
  }
});

check('tasbih setters: junk state normalized, padded phrase id works', () => {
  const junk = {
    date: '2026-12-21', phraseId: 'junk', target: 999, count: NaN, total: -5
  } as never;
  const switched = setTasbihPhrase(junk, ' alhamdulillah ');
  assert.equal(switched.phraseId, 'alhamdulillah');
  assert.equal(switched.target, 33);
  assert.equal(switched.total, 0);
  const retargeted = setTasbihTarget(junk, 100);
  assert.equal(retargeted.target, 100);
  assert.equal(retargeted.phraseId, 'subhanallah');
  const reset = resetTasbihRound(junk);
  assert.equal(reset.count, 0);
  assert.equal(reset.total, 0);
  assert.equal(reset.target, 33);
  const empty = emptyTasbih('junk', 'junk', 999 as never);
  assert.match(empty.date, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(empty.phraseId, 'subhanallah');
  assert.equal(empty.target, 33);
});

check('azkar writes: canonical period/id keys, null progress safe, count capped', () => {
  const base = { date: '2026-12-21', morning: {}, evening: {} };
  const next = incrementAzkar(base as never, ' Morning ' as never, ' m-ayat-al-kursi ');
  assert.deepEqual(Object.keys(next).sort(), ['date', 'evening', 'morning']);
  assert.equal(azkarCount(next, 'morning', 'm-ayat-al-kursi'), 1);
  assert.equal(azkarCount(next, ' Morning ' as never, ' m-ayat-al-kursi '), 1);
  const fromNull = setAzkarCount(null as never, 'morning', 'm-ayat-al-kursi', 1);
  assert.equal(azkarCount(fromNull, 'morning', 'm-ayat-al-kursi'), 1);
  const cleared = resetAzkarProgress(next, ' Morning ' as never);
  assert.deepEqual(cleared.morning, {});
  const over = { date: '2026-12-21', morning: { 'm-ayat-al-kursi': 999 }, evening: {} };
  assert.ok(azkarCount(over as never, 'morning', 'm-ayat-al-kursi') <= 1);
});

check('race score/mask/toggle: negative azkar bits and string flags earn nothing', () => {
  const corrupt = { p: [0, 0, 0, 0, 0], a: -1, q: 'false', t: '0', k: 0, f: 0 } as never;
  assert.equal(raceDayScore(corrupt), 0);
  assert.equal(raceMask(corrupt), 0);
  const toggled = toggleRacePrayer({}, '2026-12-20', ' Fajr ');
  assert.equal(toggled?.['2026-12-20']?.p[0], 1);
});

check('weather kind/url: junk code/isDay and junk city fall back safely', () => {
  assert.equal(weatherKind('0' as never, true), 'clear-day');
  assert.equal(weatherKind(0, 'false' as never), 'clear-night');
  for (const badCity of [null, { latitude: NaN, longitude: 999 }, { latitude: 999, longitude: -999 }]) {
    const url = buildWeatherUrl(badCity as never);
    assert.ok(url.includes(`latitude=${DEFAULT_CITY.latitude}`), url);
    assert.ok(url.includes(`longitude=${DEFAULT_CITY.longitude}`), url);
  }
});

check('ramadan date string: junk/impossible dates are not Ramadan', () => {
  assert.equal(isRamadanDateStr('junk'), false);
  assert.equal(isRamadanDateStr('2026-02-30'), false);
  assert.equal(isRamadanDateStr('2026-12-21'), false);
});

check('builtin data integrity: sets, verbs, children presets', () => {
  const ids = DEFAULT_LERNSTUDIO_SETS.map((s) => s.id);
  assert.equal(ids.length, new Set(ids).size);
  for (const set of DEFAULT_LERNSTUDIO_SETS) {
    const exercises = [
      ...((set as { customExercises?: unknown[] }).customExercises ?? []),
      ...((set.grammarContent?.exercises as unknown[] | undefined) ?? [])
    ] as { options?: string[]; correctAnswer?: string }[];
    for (const ex of exercises) {
      if (ex.options?.length && ex.correctAnswer) {
        assert.ok(ex.options.includes(ex.correctAnswer), `${set.id} correct in options`);
      }
    }
  }
  assert.equal(ALL_VERBS.length, VERBS_BY_ID.size);
  for (const group of BUILTIN_VERB_GROUPS) {
    assert.ok(group.verbIds.length > 0, group.id);
    for (const id of group.verbIds) assert.ok(VERBS_BY_ID.has(id), `${group.id}:${id}`);
  }
  const titles = CHILDREN_TOPICS_PRESETS.map((p) => p.topicTitle.toLowerCase());
  assert.equal(titles.length, new Set(titles).size);
  for (const preset of CHILDREN_TOPICS_PRESETS) {
    assert.ok(CHILDREN_LEVEL_CATEGORIES.includes(preset.levelCategory));
    assert.ok(preset.wordCount > 0);
    assert.ok(preset.cefrLevel === 'A1' || preset.cefrLevel === 'A2');
  }
});

console.log(`\n${passed} checks passed`);
