/**
 * Team 32/40 (2026-12-21): learning-set import / photo / AI extraction.
 * Sets stay P2P-only; the import validator must not silently keep
 * junk, swapped fields, garbage grades or duplicate exercises, and
 * JSON repair must not corrupt string values.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

(globalThis as any).__TEST_ENV__ = true;
if (typeof (globalThis as any).localStorage === 'undefined') {
  const mem = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
    setItem: (k: string, v: string) => { mem.set(k, String(v)); },
    removeItem: (k: string) => { mem.delete(k); },
    clear: () => mem.clear(),
    key: (i: number) => Array.from(mem.keys())[i] ?? null,
    get length() { return mem.size; }
  };
}

import {
  safeParseLernstudioJsonString,
  sanitizeImportedSetGrade,
  validateAndParseLernstudioJson
} from '../shared/lernstudioAiUtils';
import { extractLernstudioSetFromImages } from '../services/aiLogicService';

const src = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const item = { german: 'der Hund', arabic: 'الكلب' };

async function run() {
  // 1. JSON repair is string-aware: // and /* */ and ",}" inside
  // string values survive a trailing-comma repair.
  const repaired = safeParseLernstudioJsonString(
    '{"title":"a // b /* c */ ,}","items":[{"german":"der Hund","arabic":"الكلب",}]}'
  );
  assert.equal(repaired.title, 'a // b /* c */ ,}');
  assert.equal(repaired.items.length, 1);
  const withComment = safeParseLernstudioJsonString(
    '{"title":"T", // note\n"items":[{"german":"der Hund","arabic":"الكلب"}]}'
  );
  assert.equal(withComment.title, 'T');
  console.log('[PASS] 1. string-aware JSON repair');

  // 2. Array-wrapped and {set:{...}} model output unwraps.
  const wrapped = validateAndParseLernstudioJson(JSON.stringify([{ title: 'T', items: [item] }]));
  assert.equal(wrapped.success, true);
  assert.equal(wrapped.data?.items?.length, 1);
  const enveloped = validateAndParseLernstudioJson(JSON.stringify({ set: { title: 'T', items: [item] } }));
  assert.equal(enveloped.success, true);
  console.log('[PASS] 2. wrapped model output unwraps');

  // 3. Garbage grade dropped + warned; real grades kept.
  assert.equal(sanitizeImportedSetGrade('Grade 99'), undefined);
  assert.equal(sanitizeImportedSetGrade('banana'), undefined);
  assert.equal(sanitizeImportedSetGrade('جريد 4'), 'جريد 4');
  assert.equal(sanitizeImportedSetGrade('Grade 10'), 'Grade 10');
  assert.equal(sanitizeImportedSetGrade('روضة أطفال'), 'روضة أطفال');
  const badGrade = validateAndParseLernstudioJson(
    JSON.stringify({ title: 'T', grade: 'Grade 99', items: [item] })
  );
  assert.equal(badGrade.data?.grade, undefined);
  assert.ok(badGrade.warnings?.some((w) => w.includes('Grade 99')), 'grade warning names the value');
  console.log('[PASS] 3. garbage grade dropped with warning');

  // 4. Junk items dropped; swapped Arabic/German fields swapped back.
  const junk = validateAndParseLernstudioJson(JSON.stringify({
    title: 'T',
    items: [{ german: '123', arabic: 'x' }, { german: '...', arabic: 'y' }, item]
  }));
  assert.deepEqual(junk.data?.items?.map((i) => i.german), ['der Hund']);
  const swapped = validateAndParseLernstudioJson(JSON.stringify({
    title: 'T',
    items: [{ german: 'الكلب', arabic: 'der Hund' }]
  }));
  assert.equal(swapped.data?.items?.[0].german, 'der Hund');
  assert.equal(swapped.data?.items?.[0].arabic, 'الكلب');
  assert.equal(swapped.data?.items?.[0].article, 'der');
  assert.ok(swapped.warnings?.some((w) => w.includes('متبدلين')), 'swap is warned');
  console.log('[PASS] 4. junk dropped, swapped fields fixed + warned');

  // 5. Duplicate exercises collapse (custom + grammar); thin choice /
  // ordering / blank-less fill questions warn instead of vanishing.
  const dup = validateAndParseLernstudioJson(JSON.stringify({
    title: 'T',
    items: [item],
    customExercises: [
      { type: 'multiple_choice', question: 'Q?', options: ['a', 'b'], correctAnswer: 'a' },
      { type: 'multiple_choice', question: 'Q?', options: ['a', 'b'], correctAnswer: 'a' },
      { type: 'multiple_choice', question: 'Thin?', options: ['a'], correctAnswer: 'a' }
    ],
    grammarContent: {
      lessonTitle: 'L', explanationAr: 'شرح',
      exercises: [
        { type: 'fill_blank', question: 'Ich bin Ahmed.', correctAnswer: 'bin', options: ['bin', 'ist'] },
        { type: 'fill_blank', question: 'Ich bin Ahmed.', correctAnswer: 'bin', options: ['bin', 'ist'] },
        { type: 'sentence_ordering', question: 'رتب', correctAnswer: 'Hallo', tokens: ['Hallo'] }
      ]
    }
  }));
  assert.equal(dup.data?.customExercises?.length, 2, 'custom dup collapsed');
  assert.equal(dup.data?.grammarContent?.exercises.length, 2, 'grammar dup collapsed');
  const w = (dup.warnings || []).join(' ');
  assert.match(w, /مكرر بالضبط/);
  assert.match(w, /أقل من اختيارين/);
  assert.match(w, /أقل من كلمتين/);
  assert.match(w, /من غير فراغ واضح/);
  console.log('[PASS] 5. exercise dedupe + shape warnings');

  // 6. Extraction: >6 pages warns (never silent), empty entries do
  // not eat slots, draft keeps category/translations/teacher name.
  let seenParts = 0;
  const mockModel: any = {
    generateContent: async (parts: unknown[]) => {
      seenParts = parts.length;
      return {
        response: {
          text: () => JSON.stringify({
            title: 'Tiere', topic: 'Tiere', level: 'A1', setKind: 'vocab',
            category: 'animals',
            titleTranslations: { ar: 'الحيوانات' },
            createdByTeacherName: 'Herr Abdo',
            items: [item]
          })
        }
      };
    }
  };
  const pages = [
    { mimeType: 'image/jpeg', base64Data: '' },
    ...Array.from({ length: 8 }, () => ({ mimeType: 'image/jpeg', base64Data: 'aGVsbG8=' }))
  ];
  const { draft, warnings } = await extractLernstudioSetFromImages(pages, 'prompt', {}, { model: mockModel });
  assert.equal(seenParts, 7, '6 pages + prompt in ONE call');
  assert.ok(warnings.some((x) => x.includes('أول 6 صور')), 'overflow pages warned');
  assert.equal((draft as any).category, 'animals');
  assert.equal((draft as any).titleTranslations?.ar, 'الحيوانات');
  assert.equal(draft.createdByTeacherName, 'Herr Abdo');
  assert.equal(draft.contentOrigin, 'teacher_created');
  console.log('[PASS] 6. extraction page cap warned, draft fields preserved');

  // 7. P2P only: no set-publishing call in the import/photo surfaces.
  for (const p of [
    '../shared/components/LernstudioAiModal.tsx',
    '../shared/components/LernstudioView.tsx',
    '../shared/components/LernstudioSetEditorModal.tsx',
    '../shared/components/LernstudioHomeworkModal.tsx'
  ]) {
    const s = src(p);
    assert.doesNotMatch(
      s,
      /publishCustomLernstudioSetOnce|saveLernstudioSetToFirestore|fetchPublishedCustomLernstudioSetsFromFirestore/,
      `${p}: teacher sets are P2P only, never Firestore-published`
    );
  }
  console.log('[PASS] 7. P2P-only guards');

  console.log('team32SetsImport20261221: all passed');
}
run().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
