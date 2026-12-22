// Review23 ROUND48 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R47: deadline 'bis/Abgabe:/Fällig am/آخر موعد' prefix,
// '(23:59)' paren time, '21-Dec-2026', zone suffixes (EET/UTC+2/CET),
// hour-only offset '+02', compact '2359'; game '8,5/10' decimal-comma
// fraction/'4/5 Sterne'/'8 Pkt.' + passed Sieg/geschafft/wahr/⭐/👍
// + durations نصف ساعة/ربع ساعة/ساعة ونصف/دقيقتان ونصف/'eine Stunde'/
// 'zwei Minuten'/'PT2M30S'/'150000ms'; counters '1000 يومياً'/ألف/
// 'ألف مرة' across tasbih/quran/azkar/gamification/game/checkpoint;
// verbs dative/accusative abbreviations jmdm./jmdn. incl. double
// placeholder 'gratulieren jmdm. zu etw.'/'bitten jmdn. um etw.';
// numerals grouped '1.000'/'10.000', einhunderteinunddreißig,
// zweitausendfünfhundert, einundzwanzigtausend; copy 'Duplicate Set'/
// 'Copy 2 - Set'/'نسخة ٢ - Set'/'Copy_of_Set'/'Set__Copy'; dictation
// separable principal parts with spaces + parenthesised parts.
// ß never folded.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round48Teaching20261221.test.ts
import assert from 'node:assert/strict';
import { parseHomeworkDateMs, homeworkDeadlineToCairoDateInput, cairoEndOfDayMs } from '../shared/homeworkDeadline';
import { sanitizeLernstudioGameResult } from '../shared/lernstudioGameResults';
import { normalizeTasbih } from '../services/worship/tasbih';
import { normalizeQuranReadingState } from '../services/worship/quranService';
import { normalizeAzkarProgress } from '../services/worship/azkarProgress';
import { restoreGamificationStateFromSnapshot } from '../shared/homeworkGamification';
import { shouldSendProgressCheckpoint } from '../shared/homeworkCheckpointSync';
import { getVerbByInfinitive } from '../shared/verbEngine';
import { buildDictationDeck } from '../shared/germanDictation';
import { conjugateGermanVerb, extractNumeralForItem, stripCopySuffix } from '../shared/lernstudioWorksheetBuilder';

const checks: Array<[string, () => void]> = [];
const check = (name: string, fn: () => void) => { checks.push([name, fn]); };

check('deadline: bis/Abgabe/Fällig/آخر موعد prefix, paren time, zone, compact', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs('bis 21.12.2026 23:59'), pm, "'bis …' never closed");
  assert.equal(parseHomeworkDateMs('Abgabe: 21.12.2026 23:59'), pm, "'Abgabe:' never closed");
  assert.equal(parseHomeworkDateMs('Fällig am 21.12.2026 23:59'), pm, "'Fällig am' never closed");
  assert.equal(parseHomeworkDateMs('آخر موعد 21.12.2026 23:59'), pm, "'آخر موعد' (no colon) never closed");
  assert.equal(parseHomeworkDateMs('21.12.2026 (23:59)'), pm, "paren time never closed");
  assert.equal(parseHomeworkDateMs('21-Dec-2026 23:59'), pm, "'21-Dec-2026' never closed");
  assert.equal(parseHomeworkDateMs('21.12.2026 23:59 EET'), pm, "'EET' zone never closed");
  assert.equal(parseHomeworkDateMs('21.12.2026 23:59 UTC+2'), pm, "'UTC+2' never closed");
  assert.equal(parseHomeworkDateMs('21.12.2026 23:59 CET'), pm + 3600_000,
    "'CET' must convert (+1), not read as Cairo");
  assert.equal(parseHomeworkDateMs('2026-12-21 23:59+02'), pm, "hour-only offset '+02' never closed");
  assert.equal(parseHomeworkDateMs('21.12.2026 2359'), pm, "compact '2359' never closed");
  assert.equal(homeworkDeadlineToCairoDateInput('bis 21.12.2026'), '2026-12-21',
    "'bis …' prefilled blank — edit would clear the close");
  assert.ok(Number.isNaN(parseHomeworkDateMs('bis 31.02.2026 23:59')),
    'impossible prefixed date rolled over');
  assert.equal(cairoEndOfDayMs('2026-12-21') > pm, true);
});

check('game result: decimal-comma fraction/Sterne/Pkt + Sieg/geschafft + word durations', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const frac = sanitizeLernstudioGameResult({ ...base, score: '8,5/10' } as any);
  assert.equal(frac?.score, 8.5, "'8,5/10' score zeroed");
  assert.equal(frac?.maxScore, 10, "'8,5/10' maxScore lost");
  const sterne = sanitizeLernstudioGameResult({ ...base, score: '4/5 Sterne' } as any);
  assert.equal(sterne?.score, 4, "'4/5 Sterne' score zeroed");
  assert.equal(sterne?.maxScore, 5);
  assert.equal(sanitizeLernstudioGameResult({ ...base, score: '8 Pkt.' } as any)?.score, 8,
    "'8 Pkt.' score zeroed");
  for (const passed of ['Sieg', 'geschafft', 'wahr', '⭐', '👍']) {
    const r = sanitizeLernstudioGameResult({ ...base, score: 8, maxScore: 10, passed } as any);
    assert.equal(r?.passed, true, `'${passed}' marked failed`);
  }
  for (const passed of ['👎', 'nicht geschafft', 'kein Sieg', 'falsch']) {
    const r = sanitizeLernstudioGameResult({ ...base, score: 8, maxScore: 10, passed } as any);
    assert.equal(r?.passed, false, `'${passed}' passed`);
  }
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('نصف ساعة'), 1800, "'نصف ساعة' duration dropped");
  assert.equal(dur('ربع ساعة'), 900, "'ربع ساعة' duration dropped");
  assert.equal(dur('ساعة ونصف'), 5400, "'ساعة ونصف' duration dropped");
  assert.equal(dur('دقيقتان ونصف'), 150, "'دقيقتان ونصف' duration dropped");
  assert.equal(dur('eine Stunde'), 3600, "'eine Stunde' duration dropped");
  assert.equal(dur('zwei Minuten'), 120, "'zwei Minuten' duration dropped");
  assert.equal(dur('PT2M30S'), 150, "'PT2M30S' duration dropped");
  assert.equal(dur('150000ms'), 150, "'150000ms' duration dropped");
});

check('counters: يومياً/ألف survive every duplicated parser', () => {
  for (const form of ['1000 يومياً', '1000 يوميا', 'ألف', 'ألف مرة']) {
    assert.equal(normalizeTasbih(
      { count: form, total: form, date: '2026-12-21' } as any, '2026-12-21').count,
      1000, `tasbih ${form} zeroed`);
    assert.equal(restoreGamificationStateFromSnapshot(
      { points: form } as any, 10).points, 1000, `points ${form} reset`);
    assert.equal(sanitizeLernstudioGameResult({
      id: 'g', setId: 's', score: form, accuracy: 80,
      passed: true, playedAt: Date.now(),
    } as any)?.score, 1000, `game score ${form} zeroed`);
    assert.equal(normalizeQuranReadingState(
      { lastReadGlobal: form } as any).lastReadGlobal, 1000,
      `quran ${form} reset — khatma position lost`);
  }
  const azkar = normalizeAzkarProgress(
    { date: '2026-12-21', morning: { 'm-al-ikhlas': 'ألف' } } as any, '2026-12-21');
  assert.ok((azkar.morning['m-al-ikhlas'] ?? 0) > 1, "azkar 'ألف' dropped");
  assert.equal(shouldSendProgressCheckpoint({
    answeredCount: 10, totalQuestions: 'ألف' as any, lastSyncedAnsweredCount: 0,
  }), true, "checkpoint total 'ألف' collapsed");
});

check('verbs: jmdm./jmdn. placeholders incl. double placeholder resolve', () => {
  assert.equal(getVerbByInfinitive('sprechen mit jmdm.')?.infinitive, 'sprechen',
    "'sprechen mit jmdm.' found nothing");
  assert.equal(getVerbByInfinitive('warten auf jmdn.')?.infinitive, 'warten');
  assert.equal(getVerbByInfinitive('helfen jmdm.')?.infinitive, 'helfen',
    "bare dative placeholder 'helfen jmdm.' found nothing");
  assert.equal(getVerbByInfinitive('sich freuen über jmdn.')?.infinitive, 'sich freuen');
  assert.equal(getVerbByInfinitive('gratulieren jmdm. zu etw.')?.infinitive, 'gratulieren',
    "double placeholder 'gratulieren jmdm. zu etw.' found nothing");
  assert.equal(getVerbByInfinitive('bitten jmdn. um etw.')?.infinitive, 'bitten');
  assert.equal(getVerbByInfinitive('sich bedanken bei jmdm.')?.infinitive, 'sich bedanken');
  assert.equal(conjugateGermanVerb('sprechen mit jmdm.')?.ich, 'spreche');
  assert.equal(conjugateGermanVerb('gratulieren jmdm. zu etw.')?.ich, 'gratuliere');
  // ß is never folded.
  assert.notEqual(getVerbByInfinitive('heissen')?.infinitive, 'heißen', 'ß folded to ss');
});

check('worksheet numeral: grouped digits + hundred/thousand compounds', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('1.000'), '1000', "'1.000' got no badge");
  assert.equal(num('10.000'), '10000');
  assert.equal(num('1.000.000'), '1000000');
  assert.equal(num('einhunderteinunddreißig'), '131',
    'einhunderteinunddreißig got no badge');
  assert.equal(num('zweitausendfünfhundert'), '2500',
    'zweitausendfünfhundert got no badge');
  assert.equal(num('einundzwanzigtausend'), '21000',
    'einundzwanzigtausend got no badge');
  assert.equal(num('fünfundzwanzigtausend'), '25000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Duplicate/numbered-dash/underscore copy prefixes stripped', () => {
  assert.equal(stripCopySuffix('Duplicate Set'), 'Set');
  assert.equal(stripCopySuffix('Copy 2 - Set'), 'Set');
  assert.equal(stripCopySuffix('نسخة ٢ - Set'), 'Set');
  assert.equal(stripCopySuffix('Copy_of_Set'), 'Set');
  assert.equal(stripCopySuffix('Set__Copy'), 'Set');
  assert.equal(stripCopySuffix('Duplicate the words'), 'Duplicate the words');
});

check('dictation deck: separable/sich principal parts + parenthesised parts once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'aufstehen', arabic: 'يستيقظ' },
    { id: '2', german: 'aufstehen, stand auf, aufgestanden', arabic: 'يستيقظ' },
    { id: '3', german: 'gehen', arabic: 'يذهب' },
    { id: '4', german: 'gehen (ging, gegangen)', arabic: 'يذهب' },
    { id: '5', german: 'sich freuen', arabic: 'يفرح' },
    { id: '6', german: 'sich freuen, freute sich, gefreut', arabic: 'يفرح' },
    { id: '7', german: 'schön', arabic: 'جميل' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['aufstehen', 'gehen', 'sich freuen', 'schön'],
    'same verb dealt again with principal parts');
});

let failed = 0;
for (const [name, fn] of checks) {
  try { fn(); console.log(`ok - ${name}`); }
  catch (e) { failed++; console.log(`FAIL - ${name}: ${(e as Error).message}`); }
}
console.log(`${checks.length - failed}/${checks.length} passed`);
if (failed) process.exit(1);
