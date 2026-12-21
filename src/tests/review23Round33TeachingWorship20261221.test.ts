// Review23 ROUND33 teaching/games/homework/sets/worship — 2026-12-21.
// NEW only (rounds 1-32 deduped, fresh untouched exports):
// normalizeDateStr fullwidth/ZWSP/unicode-dash/slash/single-digit +
// prayer format/Hijri string input; race board merge variant
// keys/scores/name/pid; Quran Arabic-digit counts/daily date;
// grammar exercise-type hyphen/space/fullwidth/Arabic canonical;
// grammar content pageImageRefs dup/tombstone/mime/object/NaN +
// dup rule/example/exercise ids + title fallback + origin variant;
// setKind Arabic/fullwidth + pure-grammar tombstone-only items;
// A2 cap level spellings (B 1/fullwidth/Arabic digit) + custom verb
// junk synthesis; memory pairsCount Arabic/string + Arabic language
// names + ZWSP twin; worksheet image charset param / fake base64;
// homework deadline fullwidth/slash/single-digit; universal prompt
// teacher-name escape; tombstoned item Arabic flags/status.
// Rules: max A2, race بودا, archived old playable left alone.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round33TeachingWorship20261221.test.ts
import assert from 'node:assert/strict';
import {
  normalizeDateStr, cairoUtcOffsetHours, formatPrayerTime24,
  formatPrayerTimeAr, getHijriDate,
} from '../services/worship/prayerTimes';
import { mergeRaceBoardIntoStore, raceDayScore } from '../services/worship/raceTracker';
import {
  normalizeQuranReadingState, khatmaProgress, emptyQuranReadingState,
} from '../services/worship/quranService';
import {
  isValidGrammarExerciseType, normalizeGrammarExercise,
  normalizeGrammarContent, isPureGrammarSet, hasGrammarContent,
} from '../shared/grammarEngine';
import {
  resolveVerbFromLernstudioItem, verbEntryToLernstudioItem,
  resolveVerbsFromSelection,
} from '../shared/verbEngine';
import { generateMemoryCardsForSet } from '../shared/lernstudioQuestionAdapter';
import { isSafeWorksheetImageUrl } from '../shared/lernstudioWorksheetBuilder';
import { getHomeworkCloseAtMs, cairoEndOfDayMs } from '../shared/homeworkDeadline';
import { generateUniversalSmartLernstudioPrompt } from '../shared/lernstudioAiUtils';
import { isTombstonedLernstudioItem, getSetPlayableItems } from '../shared/lernstudioVocabularyAdapter';

const checks: Array<[string, () => void]> = [];
const check = (name: string, fn: () => void) => { checks.push([name, fn]); };

check('prayer date key: fullwidth/ZWSP/dash/slash/single-digit canonicalise', () => {
  assert.equal(normalizeDateStr('２０２６-１２-２１'), '2026-12-21');
  assert.equal(normalizeDateStr('2026\u200b-12-21'), '2026-12-21');
  assert.equal(normalizeDateStr('2026‑12‑21'), '2026-12-21');
  assert.equal(normalizeDateStr('2026/12/5'), '2026-12-05');
  assert.equal(normalizeDateStr('2026-2-5'), '2026-02-05');
  assert.equal(normalizeDateStr('2026.12.21'), '2026-12-21');
  assert.equal(normalizeDateStr('21-12-2026'), null, 'ambiguous DMY must not guess');
  assert.equal(normalizeDateStr('2026-02-31'), null);
  // Summer fullwidth key read winter offset (2) before: Asr/adhan an hour off.
  assert.equal(cairoUtcOffsetHours('２０２６-０７-０１' as any), 3);
  // String/epoch instants from synced JSON rendered 00:00 / fake today.
  assert.equal(formatPrayerTime24('2026-12-21T08:00:00Z' as any), '10:00');
  assert.equal(formatPrayerTimeAr('2026-12-21T08:00:00Z' as any), '١٠:٠٠ ص');
  const hijri = getHijriDate('2026-12-21T10:00:00Z' as any);
  assert.equal(hijri.month, 7);
  assert.equal(hijri.day, 12);
});

check('race merge: variant day keys/scores/name/pid import, بودا only', () => {
  const store = mergeRaceBoardIntoStore({}, {
    me: ' p1 ',
    players: [
      { pid: 'p1', name: ' بودا\u200b ', today: '٨', mask: '٢٥٥',
        days: { '2026-12-21': '٨', '٢٠٢٦-١٢-٢٠': 7, ' 2026-12-19 ': '٦',
          '2026/12/18': 5, '２０２６-１２-１７': '٤', '2026-12-16': 'junk' } },
      { pid: 'p2', name: 'غيره', today: 9, days: { '2026-12-21': 9 } },
    ],
  } as any, 'بودا', '2026-12-21');
  assert.equal(raceDayScore(store['2026-12-21'], '2026-12-21'), 8);
  assert.equal(raceDayScore(store['2026-12-20'], '2026-12-20'), 7);
  assert.equal(raceDayScore(store['2026-12-19'], '2026-12-19'), 6);
  assert.equal(raceDayScore(store['2026-12-18'], '2026-12-18'), 5);
  assert.equal(raceDayScore(store['2026-12-17'], '2026-12-17'), 4);
  assert.equal(store['2026-12-16'], undefined, 'junk score invented a day');
  // Padded board name row (no pid reported) still matches بودا.
  const byName = mergeRaceBoardIntoStore({}, {
    players: [{ name: ' بودا ', today: 3, days: { '2026-12-21': 3 } }],
  } as any, 'بودا', '2026-12-21');
  assert.equal(raceDayScore(byName['2026-12-21'], '2026-12-21'), 3);
});

check('quran: Arabic-digit position/khatmas/daily survive normalize', () => {
  const now = new Date('2026-12-21T10:00:00Z');
  const base = emptyQuranReadingState(now);
  const state = normalizeQuranReadingState({
    ...base, lastReadGlobal: '٦٢٣٦', khatmas: '٢',
    daily: { date: '٢٠٢٦-١２-٢١', count: '١٠' },
    updatedAt: '١٧٦٦٠٠٠٠٠٠٠٠٠',
  } as any, now);
  assert.equal(state.lastReadGlobal, 6236, 'khatma position reset to 0');
  assert.equal(state.khatmas, 2);
  assert.equal(state.daily.count, 10, 'daily wird reset');
  assert.ok(state.updatedAt, 'Arabic epoch updatedAt dropped');
  const progress = khatmaProgress(state, now);
  assert.equal(progress.percent, 100);
  assert.equal(progress.dailyCount, 10);
  // Boolean is not a count.
  assert.equal(normalizeQuranReadingState(
    { ...base, lastReadGlobal: true } as any, now).lastReadGlobal, 0);
});

check('grammar type: hyphen/space/fullwidth/Arabic canonicalise + stored', () => {
  for (const t of ['multiple-choice', 'fill blank', 'ＭＵＬＴＩＰＬＥ＿ＣＨＯＩＣＥ',
    'اختيار من متعدد', 'أكمل الفراغ', 'صحح الخطأ', 'ترتيب الجملة', 'إجابة قصيرة']) {
    assert.equal(isValidGrammarExerciseType(t), true, t);
  }
  assert.equal(normalizeGrammarExercise(
    { type: 'fill blank', question: 'Ich ___ gehe.', correctAnswer: 'x' })?.type,
    'fill_blank');
  assert.equal(normalizeGrammarExercise(
    { type: 'أكمل الفراغ', question: 'Ich ___ gehe.', correctAnswer: 'x' })?.type,
    'fill_blank');
  assert.equal(normalizeGrammarExercise(
    { type: 'ＭＵＬＴＩＰＬＥ＿ＣＨＯＩＣＥ', question: 'Q?', correctAnswer: 'a', options: ['b'] })?.type,
    'multiple_choice');
  assert.equal(hasGrammarContent({
    setKind: 'vocab', items: [{ id: '1', german: 'Hund', arabic: 'كلب' }],
    customExercises: [{ type: 'اختيار من متعدد' }],
  } as any), false, 'vocab set with items stays vocab (kind gate)');
  assert.equal(hasGrammarContent({
    items: [], customExercises: [{ type: 'fill blank' }],
  } as any), true);
});

check('grammar content: refs sanitised, dup ids reminted, title/origin variants', () => {
  const content = normalizeGrammarContent({
    lessonTitle: {}, lessonTitleAr: 'العنوان', origin: ' Builtin ',
    rules: [{ id: 'r1', title: 'A' }, { id: ' r1 ', title: 'B' }],
    examples: [
      { id: 'x1', german: 'Ich gehe.', arabic: 'أذهب' },
      { id: 'x1', german: 'Du gehst.', arabic: 'تذهب' },
    ],
    exercises: [
      { id: 'e1', type: 'multiple_choice', question: 'Q1?', correctAnswer: 'a', options: ['b'] },
      { id: 'e1', type: 'multiple_choice', question: 'Q2?', correctAnswer: 'x', options: ['y'] },
    ],
    pageImageRefs: [
      { id: ' a ', fileName: {}, mimeType: 'image/svg+xml', sizeBytes: NaN,
        width: -5, height: '٨٠٠', pageOrder: '٢', localStorageKey: {}, checksum: 123 },
      { id: 'a', mimeType: 'text/html', pageOrder: true },
      { id: 'b', deleted: true, mimeType: 'image/png' },
      { id: 'c', status: 'محذوف', mimeType: 'image/png' },
      { id: 123, mimeType: 'IMAGE/PNG; charset=x', pageOrder: 0 },
    ],
  })!;
  assert.equal(content.lessonTitle, 'العنوان', 'junk title hid the Arabic title');
  assert.equal(content.origin, 'builtin');
  const ruleIds = content.rules.map((r) => r.id);
  assert.equal(new Set(ruleIds).size, 2, `dup rule ids ${ruleIds}`);
  const exIds = content.examples.map((e) => e.id);
  assert.equal(new Set(exIds).size, 2, `dup example ids ${exIds}`);
  const exerciseIds = content.exercises.map((e) => e.id);
  assert.equal(new Set(exerciseIds).size, 2, `dup exercise ids ${exerciseIds}`);
  const refs = content.pageImageRefs!;
  assert.deepEqual(refs.map((r) => r.id), ['a', '123'],
    'dup/tombstoned refs kept');
  assert.equal(refs[0].mimeType, 'image/jpeg', 'svg mime persisted');
  assert.equal(refs[0].fileName, 'page_1.jpg');
  assert.equal(refs[0].sizeBytes, undefined, 'NaN size persisted');
  assert.equal(refs[0].width, undefined, 'negative width persisted');
  assert.equal(refs[0].height, 800, 'Arabic height dropped');
  assert.equal(refs[0].pageOrder, 2, 'Arabic pageOrder dropped');
  assert.equal(refs[0].localStorageKey, undefined);
  assert.equal(refs[1].mimeType, 'image/png');
  assert.ok(refs[1].pageOrder >= 1, 'pageOrder 0 persisted');
});

check('setKind: Arabic/fullwidth/German grammar; tombstone-only items are pure', () => {
  assert.equal(isPureGrammarSet({ setKind: 'قواعد', items: [] } as any), true);
  assert.equal(isPureGrammarSet({ setKind: 'ＧＲＡＭＭＡＲ', items: [] } as any), true);
  assert.equal(isPureGrammarSet({ setKind: 'Grammatik', items: [] } as any), true);
  assert.equal(isPureGrammarSet({
    setKind: 'grammar',
    items: [{ id: 'a', german: 'Hund', arabic: 'كلب', deleted: true }],
  } as any), true, 'only-tombstone items read as vocab content');
  assert.equal(isPureGrammarSet({
    setKind: 'grammar',
    items: [{ id: 'a', german: 'Hund', arabic: 'كلب' }],
  } as any), false);
});

check('verbs: A2 cap level spellings; custom junk synthesis sanitised', () => {
  const mk = (level: string) => ({
    id: `v_${level}`, infinitive: 'verhandeln', arabic: 'يتفاوض', level,
    praesens: { ich: 'a', du: 'b', er_sie_es: 'c', wir: 'd', ihr: 'e', sie_Sie: 'f' },
    classifications: [], topics: [], isSeparable: false, isReflexive: false,
    exampleGerman: '', exampleArabic: '',
    meta: { version: 'x', verified: true, source: 'x', conjugationPattern: 'regular' },
  });
  // Selection by explicit entries is not a public path; cap is proven
  // through verbEntryToLernstudioItem keeping the level visible and
  // resolve preserving a stored B1 level instead of relabelling A1.
  const item = verbEntryToLernstudioItem(mk('B 1') as any);
  assert.equal((item as any).verbEntry?.level, 'B 1',
    'above-A2 verb converted to an unmarked playable item');
  const custom = resolveVerbFromLernstudioItem({
    id: 'x', german: 'flurbn', arabic: {}, level: 'Ｂ１',
    separablePrefix: 'false', preposition: {}, classifications: 'x',
    conjugation: { ich: 123, du: null, er_sie_es: 'flurbt', wir: 'flurbn' },
  } as any)!;
  assert.equal(custom.level, 'B1', 'stored level relabelled A1 past the cap');
  assert.equal(custom.arabic, '');
  assert.equal(custom.isSeparable, false, "'false' prefix read separable");
  assert.equal(custom.separablePrefix, undefined);
  assert.equal(custom.preposition, undefined);
  assert.deepEqual(custom.classifications, ['regelmäßig']);
  assert.equal(custom.praesens.ich, '', 'numeric form persisted');
  assert.equal(custom.praesens.du, '');
  assert.equal(custom.praesens.er_sie_es, 'flurbt');
  // Junk topics/classifications must not crash or shred into chars.
  const junkItem = verbEntryToLernstudioItem({
    ...mk('A1'), topics: 'Schule', classifications: 'regelmäßig',
    praesens: { ich: 1 },
  } as any);
  assert.equal(junkItem.category, 'Alltag');
  assert.deepEqual(junkItem.classifications, []);
  void resolveVerbsFromSelection;
});

check('memory: Arabic/string pairsCount, Arabic language, ZWSP twin deduped', () => {
  const items = Array.from({ length: 10 }, (_, i) => ({
    id: String(i), german: `Wort${i}`, arabic: `معنى${i}`, english: `word${i}`,
  }));
  const set = { id: 's', items } as any;
  assert.equal(generateMemoryCardsForSet(set, '٣' as any, 'ar', () => 0.5).length, 6);
  assert.equal(generateMemoryCardsForSet(set, '3' as any, 'ar', () => 0.5).length, 6);
  assert.equal(generateMemoryCardsForSet(set, true as any, 'ar', () => 0.5).length, 12,
    'boolean pairsCount invented a count');
  const english = generateMemoryCardsForSet(set, 2, 'إنجليزي' as any, () => 0.5);
  assert.ok(english.some((c) => /^word\d$/.test(c.content)),
    `Arabic language name fell back to Arabic: ${english.map((c) => c.content)}`);
  const twins = generateMemoryCardsForSet({ id: 's', items: [
    { id: '1', german: 'der Hund', arabic: 'كلب' },
    { id: '2', german: 'Hu\u200bnd', arabic: 'كلب آخر' },
    { id: '3', german: 'die Katze', arabic: 'قطة' },
  ] } as any, 3, 'ar', () => 0.5);
  assert.equal(twins.length, 4, 'ZWSP twin dealt as a second pair');
});

check('worksheet image: charset param ok, fake base64 rejected', () => {
  assert.equal(isSafeWorksheetImageUrl(
    'data:image/png;charset=utf-8;base64,iVBORw0KGgo='), true);
  assert.equal(isSafeWorksheetImageUrl('data:image/png;base64,===='), false);
  assert.equal(isSafeWorksheetImageUrl('data:image/png;base64,abc'), false,
    'unpadded short base64 accepted');
  assert.equal(isSafeWorksheetImageUrl('data:image/png;base64,iVBORw0KGgo='), true);
  assert.equal(isSafeWorksheetImageUrl(
    'data:image/svg+xml;base64,PHN2Zz4='), false);
});

check('homework deadline: fullwidth/slash/single-digit/ZWSP dates close', () => {
  const canonical = getHomeworkCloseAtMs({ deadline: '2026-12-21' });
  assert.ok(canonical);
  assert.equal(getHomeworkCloseAtMs({ deadline: '２０２６-１２-２１' }), canonical);
  assert.equal(getHomeworkCloseAtMs({ deadline: '2026/12/21' }), canonical);
  assert.equal(getHomeworkCloseAtMs({ deadline: '2026-12-5' }),
    getHomeworkCloseAtMs({ deadline: '2026-12-05' }));
  assert.equal(getHomeworkCloseAtMs({ deadline: '2026\u200b-12-21' }), canonical);
  assert.equal(cairoEndOfDayMs('２０２６-１２-２１'), cairoEndOfDayMs('2026-12-21'));
  assert.equal(getHomeworkCloseAtMs({ deadline: '2026-02-31' }), null);
});

check('universal prompt: teacher name cannot break the JSON template', () => {
  const prompt = generateUniversalSmartLernstudioPrompt(
    'Herr \\Test\n"level": "B1' as any);
  assert.ok(!prompt.includes('Herr \\Test\n'), 'raw backslash/newline in template');
  assert.ok(prompt.includes('level: A1 أو A2'), 'A2 cap line lost');
});

check('tombstone item: Arabic flags/status excluded from playable', () => {
  for (const item of [
    { id: '1', german: 'Hund', arabic: 'كلب', deleted: 'نعم' },
    { id: '2', german: 'Katze', arabic: 'قطة', archived: 'أيوه' },
    { id: '3', german: 'Haus', arabic: 'بيت', status: 'محذوف' },
    { id: '4', german: 'Vogel', arabic: 'طائر', status: 'مؤرشف' },
    { id: '5', german: 'Fisch', arabic: 'سمكة', deleted: 'ｔｒｕｅ' },
  ]) {
    assert.equal(isTombstonedLernstudioItem(item as any), true, JSON.stringify(item));
  }
  const playable = getSetPlayableItems({ items: [
    { id: '1', german: 'Hund', arabic: 'كلب', deleted: 'نعم' },
    { id: '2', german: 'Katze', arabic: 'قطة', deleted: 'لا' },
  ] } as any);
  assert.deepEqual(playable.map((i) => i.id), ['2']);
});

let failed = 0;
for (const [name, fn] of checks) {
  try { fn(); console.log(`ok - ${name}`); }
  catch (err) { failed++; console.error(`FAIL - ${name}\n  ${(err as Error).message}`); }
}
console.log(`${checks.length - failed}/${checks.length} checks passed`);
if (failed > 0) process.exit(1);
