// Review23 ROUND41 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R40: DMY/ISO deadline 12h PM/AM + ص/م markers (R40 was
// 24h only; month-name dates stay rejected per R6), game-result
// fullwidth/circled score+accuracy (resultNumber had no NFKC), grouped
// '١٬٠٠٠' counters in tasbih/quran/azkar/gamification (R30 grouped was
// checkpoint/game only), verb infinitive umlaut transliteration
// (searchVerbs already matched 'hoeren', getVerbByInfinitive did not),
// dictation soft-hyphen/word-joiner splits, worksheet ة/ه wordType +
// Arabic numeral word in the german field, tasbih phrase by Arabic
// text. ß never folded (strasse must NOT resolve to a ß verb).
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round41Teaching20261221.test.ts
import assert from 'node:assert/strict';
import { parseHomeworkDateMs, homeworkDeadlineToCairoDateInput } from '../shared/homeworkDeadline';
import { sanitizeLernstudioGameResult } from '../shared/lernstudioGameResults';
import { normalizeTasbih, setTasbihPhrase, tasbihPhrase } from '../services/worship/tasbih';
import { normalizeQuranReadingState } from '../services/worship/quranService';
import { normalizeAzkarProgress } from '../services/worship/azkarProgress';
import { restoreGamificationStateFromSnapshot } from '../shared/homeworkGamification';
import { getVerbByInfinitive } from '../shared/verbEngine';
import { normalizeGermanForDictation, judgeDictationAttempt } from '../shared/germanDictation';
import { detectWordType, extractNumeralForItem } from '../shared/lernstudioWorksheetBuilder';

const checks: Array<[string, () => void | Promise<void>]> = [];
const check = (name: string, fn: () => void | Promise<void>) => { checks.push([name, fn]); };

check('homework deadline: 12h PM/AM + ص/م markers close at the right hour', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs('21.12.2026 11:59 PM'), pm, 'DMY PM never closed');
  assert.equal(parseHomeworkDateMs('21.12.2026 ١١:٥٩ م'), pm, 'DMY م never closed');
  assert.equal(parseHomeworkDateMs('2026-12-21 11:59 pm'), pm, 'ISO PM never closed');
  const am = parseHomeworkDateMs('2026-12-21T11:59');
  assert.equal(parseHomeworkDateMs('21.12.2026 11:59 AM'), am);
  assert.equal(parseHomeworkDateMs('21.12.2026 ١١:٥٩ ص'), am, 'DMY ص read as PM/NaN');
  // 12 AM is midnight, 12 PM is noon — not 12/24.
  assert.equal(parseHomeworkDateMs('21.12.2026 12:00 AM'),
    parseHomeworkDateMs('2026-12-21T00:00'), '12 AM not midnight');
  assert.equal(parseHomeworkDateMs('21.12.2026 12:00 PM'),
    parseHomeworkDateMs('2026-12-21T12:00'), '12 PM not noon');
  // A 24h hour with a PM marker is corrupt, not +12.
  assert.ok(Number.isNaN(parseHomeworkDateMs('21.12.2026 23:59 PM')),
    '23:59 PM rolled into the next day');
  assert.equal(homeworkDeadlineToCairoDateInput('21.12.2026 11:59 PM'), '2026-12-21',
    'PM deadline prefilled blank — edit would clear the close');
});

check('game result: fullwidth/circled score+accuracy pass at >=60', () => {
  const fw = sanitizeLernstudioGameResult({
    id: 'g1', setId: 's1', score: '８', maxScore: '１０',
    accuracy: '８０', passed: 'نعم', playedAt: Date.now(),
  } as any);
  assert.equal(fw?.score, 8, 'fullwidth score zeroed');
  assert.equal(fw?.accuracy, 80, 'fullwidth accuracy zeroed');
  assert.equal(fw?.passed, true, 'fullwidth 80% marked failed');
  const circled = sanitizeLernstudioGameResult({
    id: 'g2', setId: 's1', score: 8, accuracy: '⑧⓪',
    passed: true, playedAt: Date.now(),
  } as any);
  assert.equal(circled?.accuracy, 80, 'circled accuracy zeroed');
  assert.equal(circled?.passed, true);
  // Small ms stamps are not epoch seconds; real seconds still convert.
  assert.equal(sanitizeLernstudioGameResult({
    id: 'g3', setId: 's1', score: 1, accuracy: 10, playedAt: 100,
  } as any)?.playedAt, 100, 'playedAt:100 multiplied as epoch seconds');
  assert.equal(sanitizeLernstudioGameResult({
    id: 'g4', setId: 's1', score: 1, accuracy: 10, playedAt: 1766000000,
  } as any)?.playedAt, 1766000000000, 'epoch-seconds playedAt not converted');
});

check('worship counters: grouped ١٬٠٠٠ counts survive normalize', () => {
  const tasbih = normalizeTasbih(
    { count: '١٬٠٠٠', total: '١٬٠٠٠', date: '2026-12-21' } as any, '2026-12-21');
  assert.equal(tasbih.count, 1000, 'grouped tasbih count zeroed');
  assert.equal(tasbih.total, 1000);
  const quran = normalizeQuranReadingState(
    { lastReadGlobal: '٦٬٢٣٦', khatmas: '١' } as any);
  assert.equal(quran.lastReadGlobal, 6236, 'grouped khatma position reset to 0');
  const azkar = normalizeAzkarProgress(
    { date: '2026-12-21', morning: { 'm-al-ikhlas': '١٬٠٠٠' } } as any, '2026-12-21');
  assert.ok((azkar.morning['m-al-ikhlas'] ?? 0) > 0, 'grouped azkar count dropped');
});

check('gamification: grouped points survive snapshot restore', () => {
  assert.equal(
    restoreGamificationStateFromSnapshot({ points: '١٬٠٠٠', streak: '٥' } as any).points,
    1000, 'grouped points reset to 0');
  assert.equal(
    restoreGamificationStateFromSnapshot({ points: '1,000' } as any).points,
    1000, "'1,000' read as 1 (decimal-comma fold)");
});

check('verbs: infinitive umlaut transliteration resolves like search', () => {
  assert.equal(getVerbByInfinitive('hoeren')?.infinitive, 'hören',
    "'hoeren' found nothing while searchVerbs matched it");
  assert.equal(getVerbByInfinitive('HOEREN')?.infinitive, 'hören');
  // ß is never folded: a 'ss' spelling must not claim a ß infinitive.
  const sharp = getVerbByInfinitive('heissen');
  assert.notEqual(sharp?.infinitive, 'heißen', 'ß folded to ss');
});

check('dictation: soft hyphen / word joiner do not split words', () => {
  assert.equal(normalizeGermanForDictation('gu\u00adten Morgen'), 'guten morgen',
    'soft hyphen (PDF copy) split the word');
  assert.equal(normalizeGermanForDictation('guten\u2060Morgen'), 'gutenmorgen');
  assert.equal(judgeDictationAttempt('guten Morgen', 'gu\u00adten Morgen').verdict,
    'exact', 'soft-hyphen answer graded down');
});

check('worksheet: ة/ه wordType + Arabic numeral word badge', () => {
  const wt = (wordType: string) => detectWordType({ german: 'schön', wordType } as any);
  assert.equal(wt('صفه'), 'adjective', 'صفه (ه spelling) read as other');
  assert.equal(wt('عباره'), 'phrase', 'عباره (ه spelling) read as other');
  assert.equal(extractNumeralForItem({ german: 'عشرة', arabic: 'عشرة' } as any), '10',
    'Arabic numeral word in german field got no badge');
  assert.equal(extractNumeralForItem({ german: 'ثلاثة', arabic: 'ثلاثة' } as any), '3');
});

check('tasbih: phrase by Arabic text (plain + diacritic) selects it', () => {
  const base = normalizeTasbih({ date: '2026-12-21' } as any, '2026-12-21');
  assert.equal(setTasbihPhrase(base, 'الحمد لله' as any).phraseId, 'alhamdulillah',
    'Arabic phrase text fell back to default');
  assert.equal(setTasbihPhrase(base, 'الْحَمْدُ لِلَّه' as any).phraseId, 'alhamdulillah',
    'diacritic phrase text fell back to default');
  assert.equal(tasbihPhrase({ ...base, phraseId: 'الله أكبر' } as any).id, 'allahu-akbar',
    'stored Arabic phraseId displayed the default phrase');
});

let failed = 0;
for (const [name, fn] of checks) {
  try { await fn(); console.log(`ok - ${name}`); }
  catch (e) { failed++; console.log(`FAIL - ${name}: ${(e as Error).message}`); }
}
console.log(`${checks.length - failed}/${checks.length} passed`);
if (failed) process.exit(1);
