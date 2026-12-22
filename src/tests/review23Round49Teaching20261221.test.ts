// Review23 ROUND49 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R48: deadline 'spätestens/Einsendeschluss/Abgabefrist/
// fällig:/bis zum/يُغلق في' prefixes, zone 'MEZ/MESZ', 'Uhr (Kairo)';
// game word fraction 'acht von zehn', passed أحسنت/knapp bestanden,
// durations eineinhalb/zweieinhalb/anderthalb + ثلاث/خمس/عشر دقائق;
// counters مئة/خمسمائة/ألفان/ثلاثة آلاف/tausend/hundert/fünfhundert
// across every duplicated parser; verbs placeholder-first
// ('jmdm. helfen'), prep-first ('auf jmdn. warten'), 'sich mit jmdm.
// treffen', 'Angst haben vor jmdm.' + searchVerbs placeholder query;
// numerals ordinals erste…einundzwanzigste + decimal '1,5' /
// 'eins Komma fünf'; copy 'Kopie (2) von'/'Copy (2) of'/'نسخة (٢) من';
// dictation dash/slash principal parts + bare plural 'Haus, Häuser'.
// ß never folded.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round49Teaching20261221.test.ts
import assert from 'node:assert/strict';
import { parseHomeworkDateMs, homeworkDeadlineToCairoDateInput } from '../shared/homeworkDeadline';
import { sanitizeLernstudioGameResult } from '../shared/lernstudioGameResults';
import { normalizeTasbih } from '../services/worship/tasbih';
import { normalizeQuranReadingState } from '../services/worship/quranService';
import { normalizeAzkarProgress } from '../services/worship/azkarProgress';
import { restoreGamificationStateFromSnapshot } from '../shared/homeworkGamification';
import { shouldSendProgressCheckpoint } from '../shared/homeworkCheckpointSync';
import { getVerbByInfinitive, searchVerbs } from '../shared/verbEngine';
import { buildDictationDeck } from '../shared/germanDictation';
import { conjugateGermanVerb, extractNumeralForItem, stripCopySuffix } from '../shared/lernstudioWorksheetBuilder';

const checks: Array<[string, () => void]> = [];
const check = (name: string, fn: () => void) => { checks.push([name, fn]); };

check('deadline: spätestens/Einsendeschluss/يُغلق في prefixes, MEZ/MESZ, (Kairo)', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  for (const s of [
    'spätestens 21.12.2026 23:59', 'Einsendeschluss: 21.12.2026 23:59',
    'Abgabefrist 21.12.2026 23:59', 'fällig: 21.12.2026 23:59',
    'bis zum 21.12.2026 23:59', 'يُغلق في 21.12.2026 23:59',
    '21.12.2026 23:59 Uhr (Kairo)', '21.12.2026 23:59 MESZ',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(parseHomeworkDateMs('21.12.2026 23:59 MEZ'), pm + 3600_000,
    "'MEZ' must convert (+1), not read as Cairo");
  assert.equal(homeworkDeadlineToCairoDateInput('spätestens 21.12.2026'), '2026-12-21',
    "'spätestens …' prefilled blank — edit would clear the close");
  assert.ok(Number.isNaN(parseHomeworkDateMs('spätestens 31.02.2026 23:59')),
    'impossible prefixed date rolled over');
});

check('game result: word fraction, أحسنت/knapp bestanden, half/word durations', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const frac = sanitizeLernstudioGameResult({ ...base, score: 'acht von zehn' } as any);
  assert.equal(frac?.score, 8, "'acht von zehn' score zeroed");
  assert.equal(frac?.maxScore, 10, "'acht von zehn' maxScore lost");
  const arFrac = sanitizeLernstudioGameResult({ ...base, score: '٨ من عشرة' } as any);
  assert.equal(arFrac?.score, 8);
  assert.equal(arFrac?.maxScore, 10, "'٨ من عشرة' maxScore lost");
  for (const passed of ['أحسنت', 'knapp bestanden', 'gut gemacht']) {
    const r = sanitizeLernstudioGameResult({ ...base, score: 8, maxScore: 10, passed } as any);
    assert.equal(r?.passed, true, `'${passed}' marked failed`);
  }
  for (const passed of ['nicht gut gemacht', 'knapp durchgefallen']) {
    const r = sanitizeLernstudioGameResult({ ...base, score: 8, maxScore: 10, passed } as any);
    assert.equal(r?.passed, false, `'${passed}' passed`);
  }
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('eineinhalb Minuten'), 90, "'eineinhalb Minuten' dropped");
  assert.equal(dur('zweieinhalb Minuten'), 150, "'zweieinhalb Minuten' dropped");
  assert.equal(dur('anderthalb Stunden'), 5400, "'anderthalb Stunden' dropped");
  assert.equal(dur('ثلاث دقائق'), 180, "'ثلاث دقائق' dropped");
  assert.equal(dur('خمس دقائق'), 300, "'خمس دقائق' dropped");
  assert.equal(dur('عشر دقائق'), 600, "'عشر دقائق' dropped");
});

check('counters: مئة/ألفان/ثلاثة آلاف/tausend survive every duplicated parser', () => {
  const forms: Array<[string, number]> = [
    ['مئة', 100], ['مائة', 100], ['خمسمائة', 500], ['ألفان', 2000],
    ['ألفين', 2000], ['ثلاثة آلاف', 3000],
    ['hundert', 100], ['fünfhundert', 500], ['tausend', 1000],
  ];
  for (const [form, want] of forms) {
    assert.equal(normalizeTasbih(
      { count: form, total: form, date: '2026-12-21' } as any, '2026-12-21').count,
      want, `tasbih ${form} zeroed`);
    assert.equal(restoreGamificationStateFromSnapshot(
      { points: form } as any, 10).points, want, `points ${form} reset`);
    assert.equal(sanitizeLernstudioGameResult({
      id: 'g', setId: 's', score: form, accuracy: 80,
      passed: true, playedAt: Date.now(),
    } as any)?.score, want, `game score ${form} zeroed`);
    assert.equal(normalizeQuranReadingState(
      { lastReadGlobal: form } as any).lastReadGlobal, want,
      `quran ${form} reset — khatma position lost`);
    const azkar = normalizeAzkarProgress(
      { date: '2026-12-21', morning: { 'm-al-ikhlas': form } } as any, '2026-12-21');
    assert.ok((azkar.morning['m-al-ikhlas'] ?? 0) > 1, `azkar ${form} dropped`);
    assert.equal(shouldSendProgressCheckpoint({
      answeredCount: 10, totalQuestions: form as any, lastSyncedAnsweredCount: 0,
    }), true, `checkpoint total ${form} collapsed`);
  }
});

check('verbs: placeholder-first/prep-first/sich-mit/Angst-haben resolve + search', () => {
  assert.equal(getVerbByInfinitive('jmdm. helfen')?.infinitive, 'helfen',
    "'jmdm. helfen' found nothing");
  assert.equal(getVerbByInfinitive('jmdn. anrufen')?.infinitive, 'anrufen');
  assert.equal(getVerbByInfinitive('etw. kaufen')?.infinitive, 'kaufen');
  assert.equal(getVerbByInfinitive('auf jmdn. warten')?.infinitive, 'warten',
    "'auf jmdn. warten' found nothing");
  assert.equal(getVerbByInfinitive('von jmdm. träumen')?.infinitive, 'träumen');
  assert.equal(getVerbByInfinitive('sich mit jmdm. treffen')?.infinitive, 'sich treffen',
    "'sich mit jmdm. treffen' found nothing");
  assert.equal(getVerbByInfinitive('Angst haben vor jmdm.')?.infinitive, 'haben');
  assert.equal(conjugateGermanVerb('jmdm. helfen')?.ich, 'helfe');
  assert.equal(conjugateGermanVerb('auf jmdn. warten')?.ich, 'warte');
  assert.equal(conjugateGermanVerb('sich mit jmdm. treffen')?.ich, 'treffe mich');
  assert.ok(searchVerbs('sprechen mit jmdm.').some((v) => v.infinitive === 'sprechen'),
    "search 'sprechen mit jmdm.' empty");
  assert.ok(searchVerbs('jmdm. helfen').some((v) => v.infinitive === 'helfen'),
    "search 'jmdm. helfen' empty");
  // ß is never folded.
  assert.notEqual(getVerbByInfinitive('heissen')?.infinitive, 'heißen', 'ß folded to ss');
});

check('worksheet numeral: ordinals + decimal comma / Komma word', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('erste'), '1.', "'erste' got no badge");
  assert.equal(num('zweite'), '2.');
  assert.equal(num('dritte'), '3.');
  assert.equal(num('siebte'), '7.');
  assert.equal(num('zwölfte'), '12.');
  assert.equal(num('zwanzigste'), '20.');
  assert.equal(num('einundzwanzigste'), '21.',
    'einundzwanzigste got no badge');
  assert.equal(num('1,5'), '1,5', "'1,5' got no badge");
  assert.equal(num('eins Komma fünf'), '1,5',
    "'eins Komma fünf' got no badge");
  assert.equal(num('zwei Komma fünf'), '2,5');
  assert.equal(num('erste Hilfe'), undefined);
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: numbered-paren copy prefixes stripped', () => {
  assert.equal(stripCopySuffix('Kopie (2) von Set'), 'Set');
  assert.equal(stripCopySuffix('Copy (2) of Set'), 'Set');
  assert.equal(stripCopySuffix('نسخة (٢) من Set'), 'Set');
  assert.equal(stripCopySuffix('Kopie von Set'), 'Set');
});

check('dictation deck: dash/slash principal parts + bare plural once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'aufstehen', arabic: 'يستيقظ' },
    { id: '2', german: 'aufstehen – stand auf – aufgestanden', arabic: 'يستيقظ' },
    { id: '3', german: 'gehen', arabic: 'يذهب' },
    { id: '4', german: 'gehen/ ging/ gegangen', arabic: 'يذهب' },
    { id: '5', german: 'das Haus', arabic: 'بيت' },
    { id: '6', german: 'Haus, Häuser', arabic: 'بيت' },
    { id: '7', german: 'die Katze', arabic: 'قطة' },
    { id: '8', german: 'Katze, Katzen', arabic: 'قطة' },
    { id: '9', german: 'schön', arabic: 'جميل' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['aufstehen', 'gehen', 'das Haus', 'die Katze', 'schön'],
    'same word dealt again with principal parts/plural');
});

let failed = 0;
for (const [name, fn] of checks) {
  try { fn(); console.log(`ok - ${name}`); }
  catch (e) { failed++; console.log(`FAIL - ${name}: ${(e as Error).message}`); }
}
console.log(`${checks.length - failed}/${checks.length} passed`);
if (failed) process.exit(1);
