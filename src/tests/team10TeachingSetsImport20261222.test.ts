/**
 * Team 10/12 (2026-12-22): teaching sets / import — real scenarios.
 * Silent import losses must warn: words split across items+words,
 * B1+ level clamped to the A2 cap, >8 exercise options, dropped word
 * images, >6 page photos, legacy edition stage folders, pattern-only
 * grammar rules, and dictionary notation read aloud by TTS.
 * Collect-only: not wired into package.json.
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

import { validateAndParseLernstudioJson } from '../shared/lernstudioAiUtils';
import { getSetEdition } from '../shared/seriesMeta';
import { cleanGermanSpeechText } from '../shared/audioSpeechUtils';

const src = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const item = { german: 'der Hund', arabic: 'الكلب' };
const warnText = (r: any) => (r.warnings || []).join(' | ');

// 1. Words split across items + words: second list named, not silent.
const split = validateAndParseLernstudioJson(JSON.stringify({
  title: 'Tiere', level: 'A1',
  items: [item],
  words: [{ german: 'die Katze', arabic: 'القطة' }, { german: 'das Haus', arabic: 'البيت' }]
}));
assert.equal(split.success, true);
assert.equal(split.data?.items?.length, 1);
assert.match(warnText(split), /2 كلمة/);
assert.match(warnText(split), /words/);
console.log('[PASS] 1. items+words split warns about the ignored list');

// 2. B1 page clamps to A2 WITH a warning; junk level warns; A2.1 quiet.
const b1 = validateAndParseLernstudioJson(JSON.stringify({ title: 'T', level: 'B1.1', items: [item] }));
assert.equal(b1.data?.level, 'A2');
assert.match(warnText(b1), /B1/);
assert.match(warnText(b1), /A2/);
const junkLevel = validateAndParseLernstudioJson(JSON.stringify({ title: 'T', level: 'banana', items: [item] }));
assert.equal(junkLevel.data?.level, 'A1');
assert.match(warnText(junkLevel), /banana/);
const a21 = validateAndParseLernstudioJson(JSON.stringify({ title: 'T', level: 'A2.1', items: [item] }));
assert.equal(a21.data?.level, 'A2');
assert.doesNotMatch(warnText(a21), /المستوى/);
console.log('[PASS] 2. A2 cap clamp is never silent');

// 3. >8 options and a data: word image drop with warnings.
const opts = validateAndParseLernstudioJson(JSON.stringify({
  title: 'T', level: 'A1',
  items: [{ ...item, imageUrl: 'data:image/png;base64,AAAA' }],
  customExercises: [{
    type: 'multiple_choice', question: 'Wie heißt das Tier?', correctAnswer: 'der Hund',
    options: ['der Hund', 'die Katze', 'das Haus', 'der Vogel', 'die Maus', 'das Pferd', 'der Fisch', 'die Ente', 'das Schwein', 'der Bär']
  }]
}));
assert.equal(opts.success, true);
assert.equal(opts.data?.customExercises?.[0].options?.length, 8);
assert.match(warnText(opts), /2 اختيار زيادة/);
assert.match(warnText(opts), /1 صورة كلمة/);
assert.equal(opts.data?.items?.[0].imageUrl, undefined);
console.log('[PASS] 3. option cap + dropped word image warn');

// 4. Legacy edition spellings resolve to their stage folder id.
assert.equal(getSetEdition({ edition: 'a1.1' } as any), 'A1.1');
assert.equal(getSetEdition({ edition: 'grade 3' } as any), 'grade3');
assert.equal(getSetEdition({ edition: 'VOL 2' } as any), 'vol2');
assert.equal(getSetEdition({ edition: 'A2' } as any), 'A2');
assert.equal(getSetEdition({ edition: 'Band 2' } as any), 'Band 2');
console.log('[PASS] 4. legacy edition canonicalises to stage id');

// 5. TTS speaks the headword, not dictionary notation; sentences intact.
assert.equal(cleanGermanSpeechText('der Hund, -e'), 'der Hund');
assert.equal(cleanGermanSpeechText('das Haus (Pl. Häuser)'), 'das Haus');
assert.equal(cleanGermanSpeechText('auf|stehen'), 'aufstehen');
assert.equal(cleanGermanSpeechText('gehen / ging / gegangen'), 'gehen');
assert.equal(cleanGermanSpeechText('Hund, der'), 'Hund');
assert.equal(cleanGermanSpeechText('ja, bitte'), 'ja, bitte');
assert.equal(
  cleanGermanSpeechText('Die Katze schläft auf dem Sofa.'),
  'Die Katze schläft auf dem Sofa.'
);
console.log('[PASS] 5. pronunciation strips dictionary notation only');

// 6. Photo picker >6 and editor rule/example drops confirm (source pins:
// both are component handlers with no pure seam).
const aiModal = src('../shared/components/LernstudioAiModal.tsx');
assert.match(aiModal, /droppedFiles/);
assert.match(aiModal, /الاستخراج بياخد 6 صور بالكتير/);
const editor = src('../shared/components/LernstudioSetEditorModal.tsx');
assert.match(editor, /droppedRuleCount/);
assert.match(editor, /قاعدة ناقصة \(من غير عنوان أو شرح عربي\)/);
console.log('[PASS] 6. >6 photos + incomplete rules/examples surface');

console.log('team10TeachingSetsImport20261222: all passed');
