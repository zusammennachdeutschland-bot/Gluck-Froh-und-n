// Real-scenario gap tests, Area 10: teaching sets / import (2026-12-22).
// Scenarios mirror Abdo's actual week: a Dabei! A1.2 photo page for
// Klasse 11, a Sonnenschein Grade-5 page, a Schritte Grade-10 page, a
// verb homework for a small group, dictation with a phone recognizer,
// and the same set deleted on the phone while the PC still holds it.
// Unwired (not in package.json test chain) per collect-only instructions.
import assert from 'node:assert/strict';
import {
  validateAndParseLernstudioJson,
  clampLernstudioLevel,
} from '../shared/lernstudioAiUtils';
import {
  partitionSaveableSetItems,
  getSetPlayableItems,
} from '../shared/lernstudioVocabularyAdapter';
import {
  SERIES_IDS, getSetSeriesKey, getSetEdition, matchesGradeFolder,
  stagesForBookInGrade, seriesExpectedInGrade, sanitizeSeriesEdition,
} from '../shared/seriesMeta';
import {
  getVerbByInfinitive, buildSafeVerbConjugationOptions,
  buildVerbSentenceGapExercise, buildLernstudioSetFromVerbs,
  calculateUnifiedHomeworkQuestionCount, filterVerbs,
} from '../shared/verbEngine';
import {
  judgeDictationAttempt, buildDictationDeck, bestDictationAlternative,
} from '../shared/germanDictation';
import { COMPLETE_CURRICULUM_SETS } from '../data/curriculum/index';
import { mergeEntities } from '../services/sync/mergeEngine';
import { buildDynamicQuestionPool } from '../shared/lernstudioQuestionAdapter';
import { extractLernstudioSetFromImages } from '../services/aiLogicService';

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn(); passed += 1; console.log(`ok - ${name}`);
};

// ---- 1. Dabei! A1.2 photo page (Klasse 11): nouns + separable verb +
// modal grammar box on one page => mixed set, A1 level, dabei/A1.2 folder.
const dabeiPage = JSON.stringify({
  title: 'Dabei! A1.2 Lektion 5 — Wohnen',
  topic: 'Wohnen', level: 'A1.2', grade: 'Klasse 11',
  series: 'dabei', edition: 'A1.2', setKind: 'mixed',
  items: [
    { german: 'die Wohnung', arabic: 'الشقة', article: 'die', plural: 'die Wohnungen', wordType: 'noun', exampleSentenceGerman: 'Die Wohnung ist groß.' },
    { german: 'das Zimmer', arabic: 'الغرفة', article: 'das', plural: 'die Zimmer', wordType: 'noun' },
    { german: 'aufstehen', arabic: 'يستيقظ', wordType: 'verb', separablePrefix: 'auf',
      conjugation: { ich: 'stehe auf', du: 'stehst auf', er_sie_es: 'steht auf', wir: 'stehen auf', ihr: 'steht auf', sie_Sie: 'stehen auf' } },
    { german: 'können', arabic: 'يستطيع', wordType: 'verb',
      conjugation: { ich: 'kann', du: 'kannst', er_sie_es: 'kann', wir: 'können', ihr: 'könnt', sie_Sie: 'können' } },
  ],
  grammarContent: {
    explanationAr: 'الأفعال الناقصة: الفعل الثاني في آخر الجملة بالمصدر.',
    rules: [{ title: 'Modalverben', explanationAr: 'können + Infinitiv' }],
    examples: [{ german: 'Ich kann gut schwimmen.', arabic: 'أستطيع السباحة جيداً.' }],
    exercises: [{ type: 'multiple_choice', question: 'Er ___ gut Fußball spielen.', options: ['kann', 'können', 'kannst'], correctAnswer: 'kann' }],
  },
});
check('Dabei A1.2 mixed photo page imports as mixed/A1/dabei-A1.2', () => {
  const r = validateAndParseLernstudioJson(dabeiPage);
  assert.equal(r.success, true, r.error);
  assert.equal(r.data!.setKind, 'mixed');
  assert.equal(r.data!.level, 'A1');
  assert.equal(getSetSeriesKey(r.data as any), 'dabei');
  assert.equal(getSetEdition(r.data as any), 'A1.2');
  assert.equal(matchesGradeFolder(r.data as any, 'klasse_11'), true);
  assert.equal(matchesGradeFolder(r.data as any, 'grade_10'), false);
  const verb = r.data!.items!.find((i) => i.german === 'aufstehen')!;
  assert.equal(verb.conjugation!.ich, 'stehe auf');
  assert.equal(verb.article, undefined, 'verb must not gain an article');
});

// ---- 2. Sonnenschein Grade 5 page => grade_5 folder, only grade5 stage.
check('Sonnenschein grade-5 set lands in grade_5 / grade5 stage only', () => {
  const r = validateAndParseLernstudioJson(JSON.stringify({
    title: 'Sonnenschein 5 — Tiere', level: 'A2', grade: 'Grade 5',
    series: 'sonnenschein', edition: 'grade5', setKind: 'vocab',
    items: [{ german: 'der Elefant', arabic: 'الفيل', article: 'der', plural: 'die Elefanten', wordType: 'noun' }],
  }));
  assert.equal(r.success, true, r.error);
  assert.equal(matchesGradeFolder(r.data as any, 'grade_5'), true);
  assert.equal(matchesGradeFolder(r.data as any, 'grade_6'), false);
  assert.deepEqual(stagesForBookInGrade('sonnenschein', 'grade_5').map((s) => s.id), ['grade5']);
  assert.deepEqual(seriesExpectedInGrade('grade_5'), ['sonnenschein']);
});

// ---- 3. Schritte Grade 10 page the model labels B1 => capped A2,
// grade_10 folder, schritte expected there.
check('Schritte grade-10 B1-labelled page caps to A2 in grade_10', () => {
  const r = validateAndParseLernstudioJson(JSON.stringify({
    title: 'Schritte Lektion 3 — Schule', level: 'B1', grade: 'Grade 10',
    series: 'schritte', edition: 'grade10', setKind: 'vocab',
    items: [{ german: 'der Stundenplan', arabic: 'الجدول الدراسي', article: 'der', plural: 'die Stundenpläne', wordType: 'noun' }],
  }));
  assert.equal(r.success, true, r.error);
  assert.equal(r.data!.level, 'A2');
  assert.equal(matchesGradeFolder(r.data as any, 'grade_10'), true);
  assert.deepEqual(seriesExpectedInGrade('grade_10'), ['schritte']);
  assert.equal(clampLernstudioLevel('B2'), 'A2');
  assert.equal(clampLernstudioLevel('A2.2'), 'A2');
});

// ---- 4. Menschen is gone: not in registry, old menschen set falls back
// reachable (mine/general), no curriculum seed set carries the series.
check('Menschen seed absent; legacy menschen set stays reachable', () => {
  assert.ok(!(SERIES_IDS as string[]).includes('menschen'));
  assert.equal(sanitizeSeriesEdition('menschen', 'A1.1').series, 'general');
  assert.equal(getSetSeriesKey({ series: 'menschen', id: 'set_1' } as any), 'mine');
  assert.equal(getSetSeriesKey({ series: 'menschen', id: 'curric_x' } as any), 'general');
  assert.ok(COMPLETE_CURRICULUM_SETS.every((s) => (s as any).series !== 'menschen'));
  assert.ok(COMPLETE_CURRICULUM_SETS.every((s) => s.level === 'A1' || s.level === 'A2'),
    'every builtin seed set within A2 cap');
});

// ---- 5. Grammar-only page (Präteritum haben/sein) with 2 anchor words
// stays grammar, not mixed.
check('grammar page with few anchor words stays grammar kind', () => {
  const r = validateAndParseLernstudioJson(JSON.stringify({
    title: 'Präteritum: haben und sein', level: 'A2', setKind: 'grammar',
    items: [
      { german: 'war', arabic: 'كان', wordType: 'other' },
      { german: 'hatte', arabic: 'كان عنده', wordType: 'other' },
    ],
    grammarContent: {
      explanationAr: 'الماضي البسيط من haben و sein.',
      exercises: [{ type: 'fill_blank', question: 'Gestern ___ ich krank. (sein)', correctAnswer: 'war' }],
    },
  }));
  assert.equal(r.success, true, r.error);
  assert.equal(r.data!.setKind, 'grammar');
});

// ---- 6. Editable word list before save: teacher blanks one meaning,
// deletes nothing else; homonyms der See / die See both survive;
// exact duplicate collapses and is counted for the warning.
check('editable list: blank-meaning row dropped+counted, homonyms kept', () => {
  const items = [
    { id: 'a', german: 'der See', arabic: 'البحيرة', article: 'der' },
    { id: 'b', german: 'die See', arabic: 'البحر', article: 'die' },
    { id: 'c', german: 'der See', arabic: 'البحيرة', article: 'der' },
    { id: 'd', german: 'der Berg', arabic: '  ' },
    { id: 'e', german: 'der Fluss', arabic: 'النهر', article: 'der' },
  ] as any[];
  const { validItems, droppedCount } = partitionSaveableSetItems(items);
  assert.deepEqual(validItems.map((i) => i.id), ['a', 'b', 'e']);
  assert.equal(droppedCount, 2);
});

// ---- 7. Verb homework assignment: 8 A1 verbs, conjugation+sentence+
// meaning stages => 48+8+8 questions; set built from verbs is verb_group.
check('verb set + homework question count for 8 verbs', () => {
  const infinitives = ['spielen', 'lernen', 'wohnen', 'machen', 'hören', 'kaufen', 'trinken', 'essen'];
  const verbs = infinitives.map((v) => getVerbByInfinitive(v)!);
  assert.ok(verbs.every(Boolean), 'all 8 verbs in library');
  const set = buildLernstudioSetFromVerbs({ id: 'set_v', title: 'Verben Lektion 4', verbs });
  assert.equal(set.setKind, 'verb_group');
  assert.equal(set.items.length, 8);
  const total = calculateUnifiedHomeworkQuestionCount({
    questionTypes: ['verb_conjugation', 'verb_sentence', 'meaning'] as any,
    vocabItemsCount: 0, verbCount: 8,
  });
  assert.equal(total, 64);
});

// ---- 8. Conjugation distractors: modal können/du and separable
// aufstehen/er — options unique, correct present, no duplicate homograph.
check('conjugation options unique for modal + separable verbs', () => {
  const koennen = getVerbByInfinitive('können')!;
  const a = buildSafeVerbConjugationOptions(koennen, 'du');
  assert.equal(a.correctAnswer, 'kannst');
  assert.equal(new Set(a.options.map((o) => o.toLowerCase())).size, a.options.length);
  assert.ok(a.options.includes('kannst'));
  const auf = getVerbByInfinitive('aufstehen')!;
  const b = buildSafeVerbConjugationOptions(auf, 'er_sie_es');
  assert.equal(b.correctAnswer, 'steht auf');
  assert.equal(new Set(b.options.map((o) => o.toLowerCase())).size, b.options.length);
});

// ---- 9. Sentence-gap distractors stay within A2 pool by default and
// the prompt never contains the answer form.
check('verb sentence gap: answer blanked, options include answer once', () => {
  const fahren = getVerbByInfinitive('fahren')!;
  const ex = buildVerbSentenceGapExercise(fahren);
  assert.ok(ex.sentenceWithBlank.includes('______'));
  assert.equal(ex.options.filter((o) => o === ex.correctAnswer).length, 1);
  assert.equal(new Set(ex.options.map((o) => o.toLowerCase())).size, ex.options.length);
});

// ---- 10. A2 cap in verb picker: B1 filter request returns no B1 verbs.
check('verb filter never returns above-A2 verbs', () => {
  const pool = filterVerbs({ levels: ['B1'] as any });
  assert.ok(pool.every((v) => v.level === 'A1' || v.level === 'A2'));
});

// ---- 11. Dictation with a real recognizer: article dropped = exact,
// wrong article = close, schön heard as schon = close not exact,
// spoken number returned as digits = exact.
check('dictation judging: article, umlaut, digit-number cases', () => {
  const dropped = judgeDictationAttempt('der Hund', 'Hund');
  assert.equal(dropped.verdict, 'exact'); assert.equal(dropped.articleMissing, true);
  const wrong = judgeDictationAttempt('der Hund', 'die Hund');
  assert.equal(wrong.verdict, 'close'); assert.equal(wrong.articleWrong, true);
  assert.equal(judgeDictationAttempt('schön', 'schon').verdict, 'close');
  assert.equal(judgeDictationAttempt('einundzwanzig', '21').verdict, 'exact');
  assert.equal(judgeDictationAttempt('die Katze', 'die Katze').verdict, 'exact');
  assert.equal(judgeDictationAttempt('der Apfel', 'Banane').verdict, 'retry');
  const best = bestDictationAlternative('der Hund', ['der Hand', 'der Hund']);
  assert.equal(best.result.verdict, 'exact');
});

// ---- 12. Dictation deck from a set with article/bare twins dedupes.
check('dictation deck dedupes der Hund / Hund twins', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'der Hund', arabic: 'الكلب' },
    { id: '2', german: 'Hund', arabic: 'الكلب' },
    { id: '3', german: 'die Katze', arabic: 'القطة', exampleSentenceGerman: 'Die Katze schläft.' },
  ] as any);
  const words = deck.filter((d) => d.kind === 'word');
  assert.equal(words.length, 2);
});

// ---- 13. Malformed imports a teacher actually pastes: fenced JSON with
// trailing comma, prose around JSON, truncated JSON, items-as-object.
check('malformed pasted set JSON: fence/trailing-comma/prose repaired', () => {
  const fenced = '```json\n{"title":"Farben","level":"A1","items":[{"german":"rot","arabic":"أحمر",},]}\n```';
  const r1 = validateAndParseLernstudioJson(fenced);
  assert.equal(r1.success, true, r1.error);
  assert.equal(r1.data!.items![0].german, 'rot');
  const prose = 'Here is your set: {"title":"Farben","items":[{"german":"blau","arabic":"أزرق"}]} Hope it helps!';
  const r2 = validateAndParseLernstudioJson(prose);
  assert.equal(r2.success, true, r2.error);
});
check('malformed pasted set JSON: truncated / empty / no-items rejected', () => {
  assert.equal(validateAndParseLernstudioJson('{"title":"Farben","items":[{"german":"rot"').success, false);
  assert.equal(validateAndParseLernstudioJson('').success, false);
  assert.equal(validateAndParseLernstudioJson('{"title":"Farben","items":[]}').success, false);
  assert.equal(validateAndParseLernstudioJson('not json at all').success, false);
});

// ---- 14. Exercise whose correct answer is missing from options gets
// it inserted (homework must be answerable), capped at 8 options.
check('imported MC exercise always contains its correct answer', () => {
  const r = validateAndParseLernstudioJson(JSON.stringify({
    title: 'Artikel', level: 'A1',
    items: [{ german: 'der Tisch', arabic: 'الطاولة', article: 'der', wordType: 'noun' }],
    customExercises: [{
      type: 'multiple_choice', question: '___ Tisch ist groß.',
      options: ['die', 'das'], correctAnswer: 'der',
    }],
  }));
  assert.equal(r.success, true, r.error);
  const ex = r.data!.customExercises![0];
  assert.ok(ex.options!.includes('der'));
  assert.ok(ex.options!.length <= 8);
});

// ---- 15. Set deleted on phone (tombstone) while PC holds older live
// copy: merge must not resurrect it; builtin curriculum set survives
// an incoming deletion tombstone.
check('set delete tombstone beats older live copy; builtin protected', () => {
  const live = { id: 'set_mine_1', title: 'Wohnen', items: [], updatedAt: 1000 };
  const tomb = { id: 'set_mine_1', title: 'Wohnen', items: [], updatedAt: 2000, deleted: true, deletedAt: 2000 };
  const res = mergeEntities([live] as any, [tomb] as any, 'lernstudioSet');
  const kept = (res as any).merged ?? (res as any).entities ?? (res as any).items;
  assert.ok(Array.isArray(kept), 'merge result carries entity list');
  const rec = kept.find((s: any) => s.id === 'set_mine_1');
  assert.ok(!rec || rec.deleted === true || rec.deletedAt, 'deleted set not resurrected live');
  const builtinLive = { id: 'curric_animals', title: 'Tiere', items: [], updatedAt: 1000 };
  const builtinTomb = { ...builtinLive, updatedAt: 2000, deleted: true, deletedAt: 2000 };
  const res2 = mergeEntities([builtinLive] as any, [builtinTomb] as any, 'lernstudioSet');
  const kept2 = (res2 as any).merged ?? (res2 as any).entities ?? (res2 as any).items;
  const rec2 = kept2.find((s: any) => s.id === 'curric_animals');
  assert.ok(rec2 && !rec2.deleted, 'builtin set not deleted by tombstone');
});

// ---- 16. Duplicate set handling at merge: same set id arriving twice
// (phone + PC copies) collapses to one, newer edit wins.
check('duplicate set copies collapse to one, newer wins', () => {
  const older = { id: 'set_dup', title: 'Farben', items: [{ id: 'i1', german: 'rot', arabic: 'أحمر' }], updatedAt: 1000 };
  const newer = { id: 'set_dup', title: 'Farben und Zahlen', items: older.items, updatedAt: 3000 };
  const res = mergeEntities([older] as any, [newer] as any, 'lernstudioSet');
  const kept = (res as any).merged ?? (res as any).entities ?? (res as any).items;
  const copies = kept.filter((s: any) => s.id === 'set_dup');
  assert.equal(copies.length, 1);
  assert.equal(copies[0].title, 'Farben und Zahlen');
});

// ---- 17. Playable items: tombstoned item inside a live set is not
// dealt to games/homework.
check('tombstoned item inside set is not playable', () => {
  const playable = getSetPlayableItems({
    items: [
      { id: '1', german: 'der Hund', arabic: 'الكلب' },
      { id: '2', german: 'die Katze', arabic: 'القطة', deleted: true },
    ],
  } as any);
  assert.deepEqual(playable.map((i) => i.id), ['1']);
});

// ---- 18. Silent-loss warnings (fixed 2026-12-22): article printed in
// the German text contradicting the article field, unknown series
// (old Menschen export), non-stage edition — all flagged, none silent.
check('article contradiction / unknown series / bad edition warn', () => {
  const contra = validateAndParseLernstudioJson(JSON.stringify({
    title: 'Tiere', items: [{ german: 'die Hund', arabic: 'الكلب', article: 'der', wordType: 'noun' }],
  }));
  assert.equal(contra.success, true);
  assert.ok((contra.warnings || []).some((w) => w.includes('الأرتيكل')), 'article warning present');
  const old = validateAndParseLernstudioJson(JSON.stringify({
    title: 'Menschen A1.1 Lektion 1', series: 'menschen', edition: 'A1.1',
    items: [{ german: 'der Name', arabic: 'الاسم', article: 'der', wordType: 'noun' }],
  }));
  assert.equal(old.success, true);
  assert.equal(old.data!.series, 'general');
  assert.ok((old.warnings || []).length >= 1, 'unknown-series warning present');
  const badEd = validateAndParseLernstudioJson(JSON.stringify({
    title: 'Dabei Lektion 1', series: 'dabei', edition: 'Band 2',
    items: [{ german: 'rot', arabic: 'أحمر' }],
  }));
  assert.equal(badEd.success, true);
  assert.equal((badEd.data as any).edition, undefined);
  assert.ok((badEd.warnings || []).some((w) => w.includes('المرحلة')), 'edition warning present');
  // A clean Dabei import must NOT warn about series/edition.
  const clean = validateAndParseLernstudioJson(dabeiPage);
  assert.ok(!(clean.warnings || []).some((w) => w.includes('المرحلة') || w.includes('الكتاب المذكور')));
});

// ---- 19. Homework pool from the mixed Dabei set: grammar exercise and
// vocab questions both dealt, every MC question answerable exactly once.
check('mixed set homework pool: grammar + vocab, answerable options', () => {
  const set = validateAndParseLernstudioJson(dabeiPage).data as any;
  const pool = buildDynamicQuestionPool(set, 'ar');
  assert.ok(pool.length > 0);
  assert.ok(pool.some((q: any) => q.type === 'grammar_exercise'));
  for (const q of pool as any[]) {
    if (Array.isArray(q.options) && q.options.length > 0 && q.correctAnswer) {
      assert.ok(q.options.includes(q.correctAnswer), `options contain answer: ${q.prompt}`);
    }
  }
});

// ---- 20. Set assigned to a group on the phone; PC copy (older, no
// assignment) syncs in — assignment must not be wiped.
check('assignedGroupId survives sync from unassigned copy', () => {
  const phone = { id: 'set_assign', title: 'Wohnen', items: [], assignedGroupId: 'grp_klasse11', updatedAt: 1000 };
  const pc = { id: 'set_assign', title: 'Wohnen', items: [], updatedAt: 2000 };
  const res = mergeEntities([phone] as any, [pc] as any, 'lernstudioSet');
  const kept = (res as any).merged ?? (res as any).entities ?? (res as any).items;
  assert.equal(kept.find((s: any) => s.id === 'set_assign').assignedGroupId, 'grp_klasse11');
});

// ---- 21. Photo extraction end-to-end (mock model): teacher asked for
// vocab, page also has a grammar box => mixed draft + warning, items
// editable; HEIC photo rejected before any model call; 7 pages capped
// at 6 with a warning.
const mockModel = (text: string) => {
  const calls = { count: 0 };
  return {
    calls,
    model: {
      generateContent: async () => {
        calls.count += 1;
        return { response: { text: () => text } };
      },
    },
  };
};
(async () => {
  const page = { mimeType: 'image/jpeg', base64Data: 'PAGE' };
  const { model, calls } = mockModel(dabeiPage);
  const res = await extractLernstudioSetFromImages(
    [page], 'extract', { setKind: 'vocab', title: 'Wohnen — Klasse 11' },
    { model: model as never },
  );
  assert.equal(calls.count, 1);
  assert.equal(res.draft.setKind, 'mixed');
  assert.equal(res.draft.title, 'Wohnen — Klasse 11', 'teacher title wins over model');
  assert.ok(res.draft.items.length >= 4 && res.draft.grammarContent, 'words + grammar kept');
  assert.ok(res.warnings.length >= 1, 'kind upgrade warned');
  passed += 1; console.log('ok - photo extraction vocab-request upgrades to mixed with warning');

  const heic = mockModel(dabeiPage);
  await assert.rejects(
    extractLernstudioSetFromImages(
      [{ mimeType: 'image/heic', base64Data: 'PAGE' }], 'extract', {},
      { model: heic.model as never },
    ),
  );
  assert.equal(heic.calls.count, 0, 'HEIC rejected before model call');
  passed += 1; console.log('ok - HEIC photo rejected before model call');

  const seven = mockModel(dabeiPage);
  const res7 = await extractLernstudioSetFromImages(
    Array.from({ length: 7 }, () => ({ ...page })), 'extract', {},
    { model: seven.model as never },
  );
  assert.ok(res7.warnings.some((w) => w.includes('6')), 'page-cap warning present');
  passed += 1; console.log('ok - 7 photo pages capped at 6 with warning');

  console.log(`realScenarios20261222Teaching: ${passed} checks passed`);
})().catch((err) => { console.error(err); process.exit(1); });
