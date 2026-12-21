import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  bestDictationAlternative,
  buildDictationDeck,
  classifyRecognitionError,
  decideDictationSupport,
  getSpeechRecognitionCtor,
  judgeDictationAttempt,
  levenshtein,
  normalizeGermanForDictation,
} from '../shared/germanDictation';

/**
 * Pronunciation/dictation for students (2026-12-21): every German
 * word pronounceable (existing device TTS), plus speak/type
 * dictation practice. These pins cover the judging logic, the
 * honest platform limits, and the no-spoiler rule in the four
 * games that had no pronunciation at all.
 */

// --- Normalization: umlaut digraphs, ß, punctuation, case. ---
assert.equal(normalizeGermanForDictation('  Schön! '), 'schoen');
assert.equal(normalizeGermanForDictation('die Straße'), 'die strasse');
assert.equal(normalizeGermanForDictation('Ich wohne in Kairo.'), 'ich wohne in kairo');
assert.equal(normalizeGermanForDictation(''), '');
assert.equal(levenshtein('hund', 'hund'), 0);
assert.equal(levenshtein('hund', 'hunt'), 1);

// --- Judging: exact, article rules, close, retry. ---
assert.equal(judgeDictationAttempt('der Hund', 'Der Hund').verdict, 'exact');
assert.equal(judgeDictationAttempt('schön', 'schoen').verdict, 'exact');
assert.equal(judgeDictationAttempt('die Straße', 'die Strasse').verdict, 'exact');
const articleMissing = judgeDictationAttempt('der Hund', 'Hund');
assert.equal(articleMissing.verdict, 'exact');
assert.equal(articleMissing.articleMissing, true);
const articleWrong = judgeDictationAttempt('der Hund', 'die Hund');
assert.equal(articleWrong.verdict, 'close', 'wrong article is never exact');
assert.equal(articleWrong.articleWrong, true);
assert.equal(judgeDictationAttempt('das Haus', 'das Maus').verdict, 'close');
assert.equal(judgeDictationAttempt('der Hund', 'die Katze').verdict, 'retry');
assert.equal(judgeDictationAttempt('Ich gehe zur Schule', 'Ich gehe zur Schule').verdict, 'exact');
assert.equal(judgeDictationAttempt('Ich gehe zur Schule', 'Ich gehe Schule').verdict, 'close');
assert.equal(judgeDictationAttempt('der Hund', '').verdict, 'retry');
assert.equal(judgeDictationAttempt('', 'Hund').verdict, 'retry');
// A bare noun expected, article added by the student: still exact-ish
// text differs, so it must not silently pass as exact.
assert.notEqual(judgeDictationAttempt('Hund', 'der Hund').verdict, 'retry');

// --- Recognition alternatives: best match wins, not the first. ---
const best = bestDictationAlternative('der Hund', ['die Hand', 'der Hund', 'Hund']);
assert.equal(best.heard, 'der Hund');
assert.equal(best.result.verdict, 'exact');
assert.equal(bestDictationAlternative('der Hund', []).result.verdict, 'retry');
assert.equal(bestDictationAlternative('der Hund', ['', '  ']).heard, '');

// --- Deck: dedupe, examples as sentences, order preserved, cap. ---
const deck = buildDictationDeck([
  { id: 'a', german: 'der Hund', arabic: 'الكلب', exampleSentenceGerman: 'Der Hund schläft.' },
  { id: 'b', german: 'Der Hund', arabic: 'تكرار' },
  { id: 'c', german: '  ', arabic: 'فارغ' },
  { id: 'd', german: 'gehen', english: 'to go' },
]);
assert.deepEqual(
  deck.map((d) => `${d.kind}:${d.german}`),
  ['word:der Hund', 'word:gehen', 'sentence:Der Hund schläft.'],
  'words first, example sentences after — cap never eats tail words',
);
assert.equal(deck[0].meaning, 'الكلب');
assert.equal(buildDictationDeck([{ german: 'der Hund', exampleSentenceGerman: 'Der Hund schläft.' }], { includeExamples: false }).length, 1);

// --- Honest platform limits. ---
assert.deepEqual(
  decideDictationSupport({ hasRecognitionCtor: true, isNativePlatform: true, isSecureContext: true }),
  { speakAvailable: false, reason: 'native-webview' },
  'APK WebView has no SpeechRecognition even though Android Chrome does',
);
assert.equal(
  decideDictationSupport({ hasRecognitionCtor: false, isNativePlatform: false, isSecureContext: true }).reason,
  'unsupported-browser',
);
assert.equal(
  decideDictationSupport({ hasRecognitionCtor: true, isNativePlatform: false, isSecureContext: false }).reason,
  'insecure-context',
);
assert.equal(
  decideDictationSupport({ hasRecognitionCtor: true, isNativePlatform: false, isSecureContext: true }).speakAvailable,
  true,
);
assert.equal(classifyRecognitionError('not-allowed'), 'permission');
assert.equal(classifyRecognitionError('no-speech'), 'no-speech');
assert.equal(classifyRecognitionError('network'), 'network');
assert.equal(classifyRecognitionError('whatever'), 'unknown');
assert.equal(getSpeechRecognitionCtor({ webkitSpeechRecognition: class {} }) !== null, true);
assert.equal(getSpeechRecognitionCtor({}), null);
assert.equal(getSpeechRecognitionCtor(null), null);

// --- Wiring pins: practice mounted for students, no storage. ---
const read = (p: string) => readFileSync(p, 'utf8');
const practice = read('src/shared/components/GermanDictationPractice.tsx');
assert.ok(practice.includes("recognition.lang = 'de-DE'"), 'recognition pinned to German');
assert.ok(!/localStorage|sessionStorage|indexedDB/.test(practice), 'no recording/transcript stored');
assert.ok(practice.includes('مش بيتسجل ولا بيتحفظ'), 'privacy honesty line shown to the student');
assert.ok(read('src/shared/components/LernstudioWordsModal.tsx').includes('<GermanDictationPractice'));
assert.ok(read('src/pages/HomeworkPlayerPage.tsx').includes('<GermanDictationPractice'));
assert.ok(
  read('src/pages/HomeworkPlayerPage.tsx').includes('items={studyItems}'),
  'portal/homework guest studies the same items the dictation trains',
);

// --- The four games that had no pronunciation now speak, without
// revealing the answer being asked. ---
const memory = read('src/shared/components/games/LernstudioMemoryGame.tsx');
assert.ok(memory.includes("liveCard.type === 'word'"), 'memory speaks German cards only, never the Arabic meaning');
const sorting = read('src/shared/components/games/LernstudioSortingGame.tsx');
assert.ok(sorting.includes('speakGermanText(currentItem.nounOnly)'), 'sorting pronounces the noun only pre-answer');
assert.ok(
  sorting.indexOf('setFeedback({ isCorrect, selectedArticle: article })') <
    sorting.indexOf('const fullForm = `${currentItem.article} ${currentItem.nounOnly}`'),
  'sorting speaks article+noun only after answering',
);
for (const game of ['LernstudioRaceGame', 'LernstudioWheelGame']) {
  const src = read(`src/shared/components/games/${game}.tsx`);
  assert.ok(src.includes('resolveNonSpoilerSpeakText'), `${game} pronounces non-spoiler text only`);
  assert.ok(src.includes('stopGermanSpeech'), `${game} stops speech on unmount`);
}

// --- Boody standing rule: registered with the integration note. ---
const registry = read('src/utils/boodyFeatureRegistry.ts');
assert.ok(registry.includes("'src/shared/germanDictation.ts'"));
assert.ok(registry.includes("'src/shared/components/GermanDictationPractice.tsx'"));
assert.ok(registry.includes('open_dictation_practice'), 'precise Boody integration note for Team 1');

console.log('pronunciationDictation20261221: ok');
