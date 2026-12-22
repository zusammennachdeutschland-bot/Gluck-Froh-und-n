// Review23 ROUND43 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R42: deadline German/Arabic daypart words (abends/
// nachts/morgens, ليلاً/ظهراً — R41/R42 were PM/ص/م/مساءً/صباحاً) +
// '23 Uhr 59'/'23:59 Uhr'/'23h59'; game '8 von 10'/'8 Punkte' score +
// '80 Prozent' accuracy (R42 was 8/10, ٨ من ١٠, بالمئة); German
// dot-grouped counters '1.000' read as 1 (tasbih/quran/azkar/
// gamification/game/checkpoint — R41/R42 grouped was ٬/comma/space/
// apostrophe); separable zu-infinitive 'aufzustehen'/'einzukaufen'
// + dictionary 'freuen, sich' + German quotes „hören“; Drive copy
// PREFIXES 'Copy of'/'Kopie von'/'نسخة من' (R42 was suffixes);
// compound German numerals einundzwanzig/zweihundert + Arabic
// numeral word in the arabic field. ß never folded.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round43Teaching20261221.test.ts
import assert from 'node:assert/strict';
import { parseHomeworkDateMs, homeworkDeadlineToCairoDateInput } from '../shared/homeworkDeadline';
import { sanitizeLernstudioGameResult } from '../shared/lernstudioGameResults';
import { normalizeTasbih } from '../services/worship/tasbih';
import { normalizeQuranReadingState } from '../services/worship/quranService';
import { normalizeAzkarProgress } from '../services/worship/azkarProgress';
import { restoreGamificationStateFromSnapshot } from '../shared/homeworkGamification';
import { shouldSendProgressCheckpoint } from '../shared/homeworkCheckpointSync';
import { getVerbByInfinitive } from '../shared/verbEngine';
import { conjugateGermanVerb, extractNumeralForItem, stripCopySuffix } from '../shared/lernstudioWorksheetBuilder';

const checks: Array<[string, () => void]> = [];
const check = (name: string, fn: () => void) => { checks.push([name, fn]); };

check('deadline: abends/nachts/morgens + ليلاً/ظهراً + Uhr/h close', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs('21.12.2026 11:59 abends'), pm, 'abends never closed');
  assert.equal(parseHomeworkDateMs('21.12.2026 11:59 nachts'), pm, 'nachts never closed');
  assert.equal(parseHomeworkDateMs('21.12.2026 ١١:٥٩ ليلاً'), pm, 'ليلاً never closed');
  assert.equal(parseHomeworkDateMs('21.12.2026 23 Uhr 59'), pm, "'23 Uhr 59' never closed");
  assert.equal(parseHomeworkDateMs('21.12.2026 23:59 Uhr'), pm, "'23:59 Uhr' never closed");
  assert.equal(parseHomeworkDateMs('21.12.2026 23h59'), pm, "'23h59' never closed");
  const am = parseHomeworkDateMs('2026-12-21T11:59');
  assert.equal(parseHomeworkDateMs('21.12.2026 11:59 morgens'), am, 'morgens read PM/NaN');
  // ظهراً: 12 is noon (not midnight), 1 ظهراً is 13:00.
  assert.equal(parseHomeworkDateMs('21.12.2026 12:00 ظهراً'),
    parseHomeworkDateMs('2026-12-21T12:00'), '12 ظهراً not noon');
  assert.equal(parseHomeworkDateMs('21.12.2026 1:00 ظهراً'),
    parseHomeworkDateMs('2026-12-21T13:00'), '1 ظهراً not 13:00');
  // A 24h hour with a daypart word is corrupt, not +12.
  assert.ok(Number.isNaN(parseHomeworkDateMs('21.12.2026 23:59 abends')),
    '23:59 abends rolled into the next day');
  assert.equal(homeworkDeadlineToCairoDateInput('21.12.2026 11:59 abends'), '2026-12-21',
    'abends deadline prefilled blank — edit would clear the close');
});

check('game result: von/Punkte score + Prozent accuracy pass', () => {
  const von = sanitizeLernstudioGameResult({
    id: 'g1', setId: 's1', score: '8 von 10', accuracy: '80 Prozent',
    passed: true, playedAt: Date.now(),
  } as any);
  assert.equal(von?.score, 8, "'8 von 10' score zeroed");
  assert.equal(von?.maxScore, 10, "'8 von 10' maxScore lost");
  assert.equal(von?.accuracy, 80, "'80 Prozent' accuracy zeroed");
  assert.equal(von?.passed, true, 'von/Prozent 80% marked failed');
  const punkte = sanitizeLernstudioGameResult({
    id: 'g2', setId: 's1', score: '8 Punkte', maxScore: '10 Punkte',
    accuracy: 80, passed: true, playedAt: Date.now(),
  } as any);
  assert.equal(punkte?.score, 8, "'8 Punkte' score zeroed");
  assert.equal(punkte?.maxScore, 10, "'10 Punkte' maxScore lost");
  const fracPunkte = sanitizeLernstudioGameResult({
    id: 'g3', setId: 's1', score: '8/10 Punkte', accuracy: 80,
    passed: true, playedAt: Date.now(),
  } as any);
  assert.equal(fracPunkte?.score, 8, "'8/10 Punkte' score zeroed");
  assert.equal(fracPunkte?.maxScore, 10);
});

check('counters: German dot-grouped 1.000 not read as 1', () => {
  assert.equal(normalizeTasbih(
    { count: '1.000', total: '1.000.000', date: '2026-12-21' } as any, '2026-12-21').count,
    1000, "tasbih '1.000' read as 1");
  assert.equal(normalizeQuranReadingState(
    { lastReadGlobal: '6.236', khatmas: '1' } as any).lastReadGlobal, 6236,
    "quran '6.236' read as 6 — khatma position lost");
  const azkar = normalizeAzkarProgress(
    { date: '2026-12-21', morning: { 'm-al-ikhlas': '1.000' } } as any, '2026-12-21');
  assert.ok((azkar.morning['m-al-ikhlas'] ?? 0) > 1, "azkar '1.000' read as 1/dropped");
  assert.equal(restoreGamificationStateFromSnapshot(
    { points: '1.000' } as any).points, 1000, "points '1.000' read as 1");
  assert.equal(sanitizeLernstudioGameResult({
    id: 'g', setId: 's', score: '1.000', accuracy: 80,
    passed: true, playedAt: Date.now(),
  } as any)?.score, 1000, "game score '1.000' read as 1");
  // Checkpoint totals: dot- AND space-grouped (R42 space missed here).
  assert.equal(shouldSendProgressCheckpoint({
    answeredCount: 10, totalQuestions: '1.000' as any, lastSyncedAnsweredCount: 0,
  }), true, "checkpoint total '1.000' collapsed to 1");
  assert.equal(shouldSendProgressCheckpoint({
    answeredCount: 10, totalQuestions: '1 000' as any, lastSyncedAnsweredCount: 0,
  }), true, "checkpoint total '1 000' read NaN");
  // A real decimal is not grouping.
  assert.equal(restoreGamificationStateFromSnapshot(
    { points: '1.5' } as any).points, 1.5, "'1.5' invented 15/1500");
});

check('verbs: separable zu-infinitive + freuen, sich + quotes resolve', () => {
  assert.equal(getVerbByInfinitive('aufzustehen')?.infinitive, 'aufstehen',
    "'aufzustehen' found nothing");
  assert.equal(getVerbByInfinitive('einzukaufen')?.infinitive, 'einkaufen');
  assert.equal(getVerbByInfinitive('fernzusehen')?.infinitive, 'fernsehen');
  assert.equal(getVerbByInfinitive('anzurufen')?.infinitive, 'anrufen');
  assert.equal(getVerbByInfinitive('freuen, sich')?.infinitive, 'sich freuen',
    "dictionary 'freuen, sich' found nothing");
  assert.equal(getVerbByInfinitive('„hören“')?.infinitive, 'hören',
    'German-quoted infinitive found nothing');
  assert.equal(conjugateGermanVerb('aufzustehen')?.ich, 'stehe auf',
    "worksheet printed 'aufzustehe'");
  assert.equal(conjugateGermanVerb('freuen, sich')?.ich, 'freue mich');
  // ß is never folded.
  assert.notEqual(getVerbByInfinitive('heissen')?.infinitive, 'heißen', 'ß folded to ss');
});

check('worksheet title: copy prefixes stripped, real titles kept', () => {
  assert.equal(stripCopySuffix('Copy of Set'), 'Set');
  assert.equal(stripCopySuffix('Kopie von Set'), 'Set');
  assert.equal(stripCopySuffix('نسخة من مجموعة'), 'مجموعة');
  assert.equal(stripCopySuffix('Set copy 2'), 'Set');
  // A real title starting with the word is untouched.
  assert.equal(stripCopySuffix('Copy the words'), 'Copy the words');
  assert.equal(stripCopySuffix('Kopie und Original'), 'Kopie und Original');
});

check('worksheet numeral: compound German + Arabic word in arabic field', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('einundzwanzig'), '21', 'einundzwanzig got no badge');
  assert.equal(num('fünfundzwanzig'), '25');
  assert.equal(num('einunddreißig'), '31');
  assert.equal(num('neunundneunzig'), '99');
  assert.equal(num('zweihundert'), '200', 'zweihundert got no badge');
  assert.equal(num('Zahl', 'عشرون'), '20', 'عشرون in arabic field got no badge');
  assert.equal(num('Zahl', 'عشرة'), '10', 'عشرة in arabic field got no badge');
  // Not a numeral: und-compound of non-numbers stays badgeless.
  assert.equal(num('Hundundkatze'), undefined);
});

let failed = 0;
for (const [name, fn] of checks) {
  try { fn(); console.log(`ok - ${name}`); }
  catch (e) { failed++; console.log(`FAIL - ${name}: ${(e as Error).message}`); }
}
console.log(`${checks.length - failed}/${checks.length} passed`);
if (failed) process.exit(1);
