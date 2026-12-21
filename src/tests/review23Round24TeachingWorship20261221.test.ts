// Review23 ROUND24 teaching/games/homework/sets/worship — 2026-12-21.
// NEW only (rounds 1-23 deduped): padded/cased verb-group kind+id
// bypassing the A2 cap hydration and homework kind/source/filter
// chips, certificate form 'false'-string editing bypass + junk-field
// crashes, azkar padded-id/string-count loss + tasbih string target/
// padded date/cased phrase reset, NFD/padded number+greeting
// classification, padded wordType verb gaining an article + padded-id
// distractor, localized title/topic/grade junk crashes, numeric-string
// manualReopenedAt ignored, NFD verb-infinitive lookup + review key.
// Unwired on purpose: run directly with
// `TZ=Africa/Cairo npx tsx src/tests/review23Round24TeachingWorship20261221.test.ts`.
import assert from 'node:assert/strict';
import { isVerbGroupSet, hydrateVerbGroupSet } from '../shared/verbGroupSync';
import { ALL_VERBS } from '../shared/verbLibrary/verbGroups';
import {
  resolveHomeworkSetKind,
  buildSelectableHomeworkSets,
  filterAndSortHomeworkSets,
  getLocalizedSetTitle,
  getLocalizedSetTopic,
  getLocalizedGrade,
} from '../shared/lernstudioTranslations';
import {
  validateCertificateForm,
  resolveCertificateRecipientName,
} from '../utils/certificateUtils';
import { normalizeAzkarProgress, azkarCount } from '../services/worship/azkarProgress';
import { MORNING_AZKAR } from '../services/worship/azkarData';
import { normalizeTasbih } from '../services/worship/tasbih';
import { isGermanNumberWord, isGreetingOrPoliteTerm } from '../shared/lernstudioDistractors';
import { getSetVocabularyItems, getDistractorChoices } from '../shared/lernstudioVocabularyAdapter';
import { isHomeworkClosedByDate } from '../shared/homeworkDeadline';
import { getVerbByInfinitive } from '../shared/verbEngine';
import { normalizeReviewWordKey } from '../utils/homeworkIdeas';

const checks: Array<[string, () => void]> = [];
const check = (name: string, fn: () => void) => { checks.push([name, fn]); };

check('verb-group kind/id variants still hydrate under the A2 cap', () => {
  assert.equal(isVerbGroupSet({ setKind: ' Verb_Group ' } as any), true);
  assert.equal(isVerbGroupSet({ id: ' vgrp_custom' } as any), true);
  const b1 = ALL_VERBS.find((v) => v.level === 'B1')!;
  const a2 = ALL_VERBS.find((v) => v.level === 'A2')!;
  const hydrated = hydrateVerbGroupSet({
    id: 'synced-1', setKind: ' Verb_Group ', title: 'X', level: 'A2',
    verbIds: [b1.id, a2.id],
    items: [{ id: b1.id, verbId: b1.id, german: b1.infinitive, arabic: 'x' }],
  } as any);
  assert.ok(!hydrated.items.some((it: any) => it.verbId === b1.id || it.id === b1.id),
    'B1 verb survived hydration via padded setKind');
  assert.ok(!(hydrated.verbIds || []).includes(b1.id));
});

check('homework kind/source/filter variants resolve canonically', () => {
  assert.equal(resolveHomeworkSetKind({ setKind: ' Verb_Group ', items: [] } as any), 'verb_group');
  assert.equal(resolveHomeworkSetKind({
    setKind: ' Vocab ', items: [{ id: '1', german: 'der Hund' }],
    grammarContent: { exercises: [{ id: 'e' }] },
  } as any), 'vocab');
  const sets = [
    { id: 'g', setKind: 'grammar', items: [], createdAt: '2026-01-01' },
    { id: 'v', setKind: 'vocab', items: [{ id: '1', german: 'der Hund' }], createdAt: '2026-01-02' },
  ] as any;
  assert.deepEqual(
    buildSelectableHomeworkSets(sets, ' Grammar ' as any).map((s: any) => s.id), ['g']);
  assert.deepEqual(
    filterAndSortHomeworkSets(sets, '', ' Grammar ' as any).map((s: any) => s.id), ['g']);
});

check('certificate form: false-string editing does not bypass archived gate; junk fields do not crash', () => {
  const base = {
    language: 'ar', recipientName: 'جودي', issueDate: '2026-12-01', today: '2026-12-21',
  } as any;
  assert.equal(validateCertificateForm({
    ...base, student: { status: 'archived' }, isEditingExisting: 'false',
  }), 'student_archived');
  assert.equal(validateCertificateForm({
    ...base, student: { status: 'active' }, recipientName: 123,
  }), 'recipient_name_required');
  assert.equal(validateCertificateForm({
    ...base, student: { status: 'active' }, today: ' 2026-12-21 ',
  }), null);
  assert.equal(resolveCertificateRecipientName('de' as any,
    { certificateName: 123 } as any).isMissing, true);
  assert.equal(resolveCertificateRecipientName('de' as any,
    { certificateName: 'Judy' } as any, 123 as any).name, 'Judy');
});

check('azkar/tasbih stored variants keep counts', () => {
  const zikr = MORNING_AZKAR.find((z) => z.repeat > 1)!;
  const progress = normalizeAzkarProgress({
    date: '2026-12-21',
    morning: { [` ${zikr.id} `]: '2' },
    evening: {},
  }, '2026-12-21');
  assert.equal(azkarCount(progress, 'morning', zikr.id), 2);
  const tasbih = normalizeTasbih({
    date: ' 2026-12-21 ', phraseId: 'Alhamdulillah', target: '100', count: 5, total: 5,
  } as any, '2026-12-21');
  assert.deepEqual(
    { phraseId: tasbih.phraseId, target: tasbih.target, count: tasbih.count },
    { phraseId: 'alhamdulillah', target: 100, count: 5 });
});

check('number/greeting classification folds NFD and padding', () => {
  assert.equal(isGermanNumberWord('fu\u0308nf'), true);
  assert.equal(isGermanNumberWord(' die fünf '), true);
  assert.equal(isGermanNumberWord('einhunderteins'), true);
  assert.equal(isGermanNumberWord('der Hund'), false);
  assert.equal(isGreetingOrPoliteTerm('tschu\u0308ss'), true);
  assert.equal(isGreetingOrPoliteTerm('«Hallo»'), true);
});

check('vocab adapter: padded verb wordType gains no article; padded-id distractor not dealt', () => {
  const items = getSetVocabularyItems({
    id: 's', items: [{ id: '1', german: 'der Hund', arabic: 'كلب', wordType: ' Verb ' }],
  } as any, 'ar');
  assert.equal(items[0].article, undefined);
  const choices = getDistractorChoices(
    { id: '1', german: 'der Hund', translation: 'كلب' } as any,
    [{ id: ' 1 ', german: 'die Katze', translation: 'قطة' }] as any, 3, () => 0.5);
  assert.deepEqual(choices.map((c: any) => c.german), ['der Hund']);
});

check('localized title/topic/grade junk fields do not crash the picker', () => {
  assert.equal(getLocalizedSetTitle({ title: ' ', topic: 123 } as any, 'en'), '');
  assert.equal(getLocalizedSetTopic({ topic: 123, title: 'Tiere' } as any, 'en'), 'Animals');
  assert.equal(getLocalizedGrade(123 as any, 'en'), '');
});

check('homework numeric-string manualReopenedAt reopens', () => {
  const now = Date.parse('2026-12-21T10:00:00Z');
  assert.equal(isHomeworkClosedByDate(
    { deadline: '2020-01-01', manualReopenedAt: String(now - 1000) } as any, now), false);
  assert.equal(isHomeworkClosedByDate(
    { deadline: '2020-01-01', manualReopenedAt: String(now + 60_000) } as any, now), true);
});

check('NFD verb infinitive lookup and review key canonicalise', () => {
  assert.equal(getVerbByInfinitive('mo\u0308gen')?.infinitive, 'mögen');
  assert.equal(normalizeReviewWordKey('die Scho\u0308nheit'),
    normalizeReviewWordKey('die Schönheit'));
});

let failed = 0;
for (const [name, fn] of checks) {
  try { fn(); console.log(`ok - ${name}`); }
  catch (err) { failed += 1; console.error(`FAIL - ${name}`); console.error(err); }
}
if (failed) { console.error(`${failed}/${checks.length} checks failed`); process.exit(1); }
console.log(`${checks.length}/${checks.length} checks passed`);
