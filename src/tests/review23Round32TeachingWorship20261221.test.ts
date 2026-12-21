// Review23 ROUND32 teaching/games/homework/sets/worship — 2026-12-21.
// NEW only (rounds 1-31 deduped): worshipSettings line243 tsc
// (trim on unknown) + Arabic toggle/الحنفية; answer grading
// fullwidth/ZWSP/Arabic punctuation+digits; vocab prompt leak via
// Strasse/Maedchen/ZWSP transliteration; isItemVerb padded/Arabic
// wordType + verb-group merge dup/override/tombstone/verbIds crash;
// homework link fullwidth/ZWSP/Arabic trailing punctuation;
// filterAndSortHomeworkSets archived assignable; AI prompt B1 level
// + Arabic/padded mode + Arabic/NaN count, clampLevel fullwidth;
// worksheet hint/sentence/article ZWSP/fullwidth/NFD; race
// invisible-only name, series grade5 folder; cairoEndOfDayMs
// Arabic digits. Rules: max A2, archived not assignable, race بودا.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round32TeachingWorship20261221.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  normalizeWorshipSettings, updateWorshipSettings,
} from '../services/worship/worshipSettings';
import { normalizeGermanGrammarAnswer } from '../shared/grammarEngine';
import {
  cleanGermanNoun, evaluateGameQuestionAnswer, extractGermanArticle,
} from '../shared/lernstudioQuestionAdapter';
import { getVocabPromptText } from '../shared/lernstudioVocabularyAdapter';
import { isItemVerb, mergeBuiltinAndCustomVerbGroups, BUILTIN_VERB_GROUPS } from '../shared/verbEngine';
import {
  extractShortIdFromPathname, parseManualHomeworkLinkInput,
} from '../shared/homeworkStorageSync';
import { filterAndSortHomeworkSets } from '../shared/lernstudioTranslations';
import {
  clampLernstudioLevel, generateLernstudioPrompt,
} from '../shared/lernstudioAiUtils';
import {
  isSentence4ElementsValid, normalizeArabicHint, rebuildSentence4Elements,
} from '../shared/lernstudioWorksheetBuilder';
import { forceRaceName, RACE_NAME } from '../services/worship/raceTracker';
import { matchesGradeFolder, seriesExpectedInGrade } from '../shared/seriesMeta';
import { cairoEndOfDayMs } from '../shared/homeworkDeadline';

const checks: Array<[string, () => void]> = [];
const check = (name: string, fn: () => void) => { checks.push([name, fn]); };

check('worshipSettings: no trim-on-unknown; Arabic toggle + الحنفية land', () => {
  const src = readFileSync(new URL('../services/worship/worshipSettings.ts', import.meta.url), 'utf8');
  assert.ok(!src.includes('c.id === v.trim()'), 'line243 tsc error still present');
  assert.equal(normalizeWorshipSettings({ adhanEnabled: 'لا', azkarEnabled: 'نعم' } as any).adhanEnabled, false);
  assert.equal(normalizeWorshipSettings({ azkarEnabled: 'نعم' } as any).azkarEnabled, true);
  assert.equal(normalizeWorshipSettings({ asrMethod: 'الحنفية' } as any).asrMethod, 'hanafi');
  // Patch path: Arabic city lands, junk keeps current, Arabic off lands.
  assert.equal(updateWorshipSettings({ cityId: 'الإسكندرية' } as any).cityId, 'alexandria');
  assert.equal(updateWorshipSettings({ cityId: 'junk-city' } as any).cityId, 'alexandria');
  assert.equal(updateWorshipSettings({ adhanEnabled: 'لا' } as any).adhanEnabled, false);
  assert.equal(updateWorshipSettings({ adhanEnabled: 'نعم', cityId: 'القاهرة' } as any).cityId, 'cairo');
});

check('grading: fullwidth/ZWSP/Arabic punctuation+digits grade equal', () => {
  assert.equal(evaluateGameQuestionAnswer('Ｈｕｎｄ', { correctAnswer: 'Hund' }), true);
  assert.equal(evaluateGameQuestionAnswer('Hu\u200bnd؟', { correctAnswer: 'Hund' }), true);
  assert.equal(normalizeGermanGrammarAnswer('٢١،'), '21');
  assert.equal(evaluateGameQuestionAnswer('schön', { correctAnswer: 'scho\u0308n' }), true);
  // No over-fold: a different word stays wrong.
  assert.equal(evaluateGameQuestionAnswer('Katze', { correctAnswer: 'Hund' }), false);
});

check('prompt leak: Strasse/Maedchen/ZWSP twin never shown as meaning', () => {
  const mk = (german: string, translation: string) => getVocabPromptText(
    { german, translation, originalItem: { german } } as any);
  assert.equal(mk('die Straße', 'Strasse'), '', 'ß transliteration leaked the answer');
  assert.equal(mk('das Mädchen', 'Maedchen'), '', 'ae transliteration leaked the answer');
  assert.equal(mk('der Hund', 'Hu\u200bnd'), '', 'ZWSP twin leaked the answer');
  assert.equal(mk('der Hund', 'كلب'), 'كلب');
});

check('verbs: isItemVerb variants; group merge dedupes/overrides/tombstones', () => {
  assert.equal(isItemVerb({ wordType: ' Verb ' } as any), true);
  assert.equal(isItemVerb({ wordType: 'فعل' } as any), true);
  assert.equal(isItemVerb({ wordType: 'noun', verbId: '  ' } as any), false, 'blank verbId made a noun a verb');
  assert.equal(isItemVerb({ conjugation: 'abc' } as any), false, 'string conjugation made a verb');
  const builtinId = BUILTIN_VERB_GROUPS[0].id;
  const merged = mergeBuiltinAndCustomVerbGroups([
    { id: 'x', titleDe: 'A', verbIds: ['a', 'a', ' a ', ''] },
    { id: ' x ', titleDe: 'B', verbIds: ['b'] },
    { id: builtinId, titleDe: 'Override', verbIds: ['c'] },
    { id: 'dead', titleDe: 'D', verbIds: [], deleted: 'yes' },
    { id: 'arch', titleDe: 'E', verbIds: null, archived: true },
    { id: 'novids', titleDe: 'F', verbIds: null },
  ] as any);
  const ids = merged.allGroups.map((g) => String(g.id).trim());
  assert.equal(ids.filter((i) => i === 'x').length, 1, 'padded duplicate group dealt twice');
  assert.equal(ids.filter((i) => i === builtinId).length, 1, 'builtin + override both listed');
  assert.equal(merged.allGroups.find((g) => g.id === builtinId)?.titleDe, 'Override');
  assert.ok(!ids.includes('dead') && !ids.includes('arch'), 'tombstoned verb group resurfaced');
  assert.deepEqual(merged.allGroups.find((g) => String(g.id).trim() === 'x')?.verbIds, ['b']);
  assert.deepEqual(merged.allGroups.find((g) => g.id === 'novids')?.verbIds, []);
});

check('homework link: fullwidth/ZWSP/Arabic punctuation pastes parse', () => {
  assert.equal(parseManualHomeworkLinkInput(
    'الواجب: https://x/Herr-Abdul-rahman/ａｂｃ１２３؟').shortId, 'abc123');
  assert.equal(parseManualHomeworkLinkInput(
    'https://x/homework/hw123،').assignmentId, 'hw123');
  assert.equal(parseManualHomeworkLinkInput('ａｂｃ１２３').shortId, 'abc123');
  assert.equal(extractShortIdFromPathname('/Herr-Abdul-rahman/abc\u200b123'), 'abc123');
  assert.equal(extractShortIdFromPathname('/Herr-Abdul-rahman/ａｂｃ１２３'), 'abc123');
});

check('sets: archived set never in homework picker list', () => {
  const live = { id: 'live', title: 'Live', setKind: 'vocab', items: [] };
  const out = filterAndSortHomeworkSets([
    live,
    { ...live, id: 'arch', archived: 'yes' },
    { ...live, id: 'del', deletedAt: '2026-12-20T00:00:00.000Z' },
  ] as any, '', 'all');
  assert.deepEqual(out.map((s: any) => s.id), ['live'], 'archived set assignable via filterAndSort');
});

check('ai prompt: level capped A2, Arabic mode, Arabic/NaN count', () => {
  const grammar = generateLernstudioPrompt({
    topic: 'T', level: 'B1', difficulty: 'easy', itemCount: '١٢', setMode: ' قواعد ',
  } as any);
  assert.ok(grammar.includes('Grammatik-Lern-Set'), 'Arabic/padded mode fell into vocab prompt');
  assert.ok(!/Niveau[^\n]*B1/.test(grammar), 'B1 level printed above the A2 cap');
  assert.ok(grammar.includes('A2'), 'capped level missing');
  const vocab = generateLernstudioPrompt({
    topic: 'T', level: 'C1', difficulty: 'easy', itemCount: '١٢', setMode: 'vocab',
  } as any);
  assert.ok(vocab.includes('genau 12'), 'Arabic-digit count not in prompt');
  assert.ok(!/Niveau[^\n]*C1/.test(vocab));
  const nan = generateLernstudioPrompt({
    topic: 'T', level: 'A2', difficulty: 'easy', itemCount: NaN, setMode: 'vocab',
  } as any);
  assert.ok(!nan.includes('NaN'), 'NaN count printed into prompt');
  assert.equal(clampLernstudioLevel('Ａ２'), 'A2', 'fullwidth level demoted to A1');
  assert.equal(clampLernstudioLevel('B1'), 'A2');
});

check('worksheet: hint/sentence/article survive ZWSP/fullwidth/NFD', () => {
  assert.equal(normalizeArabicHint(123 as any), '');
  assert.equal(normalizeArabicHint('（كلب）'), 'كلب');
  assert.equal(normalizeArabicHint('\u200b(كلب)\u200b'), 'كلب');
  assert.equal(isSentence4ElementsValid('Ich bin schön؟', ['Ich', 'bin', 'scho\u0308n', '']), true);
  assert.equal(isSentence4ElementsValid(123 as any, ['1', '2', '3', '']), false);
  assert.equal(rebuildSentence4Elements(null as any), null);
  assert.equal(cleanGermanNoun('\u200bder Hund'), 'Hund');
  assert.equal(extractGermanArticle('\u200bder Hund'), 'der');
});

check('race/series: invisible name is no name; grade5 folder resolves', () => {
  assert.equal(RACE_NAME, 'بودا');
  assert.equal(forceRaceName('\u200b'), '', 'invisible name created a بودا board row');
  assert.equal(forceRaceName('ـ'), '');
  assert.equal(forceRaceName('أي اسم'), 'بودا');
  assert.deepEqual(seriesExpectedInGrade('grade5'), ['sonnenschein']);
  assert.equal(matchesGradeFolder({ grade: 'Grade 5', title: 'T' } as any, 'grade5'), true);
});

check('deadline: cairoEndOfDayMs reads Arabic-digit date', () => {
  assert.equal(cairoEndOfDayMs('٢٠٢٦-١٢-٢١'), cairoEndOfDayMs('2026-12-21'));
  assert.ok(Number.isNaN(cairoEndOfDayMs('2026-02-31')));
});

let passed = 0;
for (const [name, fn] of checks) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}
console.log(`review23Round32TeachingWorship: ${passed}/${checks.length} passed`);
