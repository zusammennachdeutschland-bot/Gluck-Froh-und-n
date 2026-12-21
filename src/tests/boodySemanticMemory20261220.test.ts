import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cosine, blendMemoryRank, SEMANTIC_MODELS, semanticMemoryTexts } from '../services/boodySemanticMemory';
import { buildAssistantPrompt, type MemoryEntry } from '../utils/aiAssistant';

/**
 * Boody semantic memory (Transformers.js, Abdo 2026-12-20): model
 * downloads in-app and is stored on the phone, never in the APK.
 * Pins: no bundled dependency, runtime CDN load, Dexie vectors,
 * keyword fallback, blended ranking, prompt override, CSP openings.
 */
const read = (p: string) => readFileSync(p, 'utf8');
const pkg = JSON.parse(read('package.json'));
assert.ok(!pkg.dependencies['@huggingface/transformers'], 'transformers NOT bundled (APK size)');
assert.ok(!JSON.stringify(pkg).includes('onnxruntime'), 'no onnx runtime bundled');

const svc = read('src/services/boodySemanticMemory.ts');
assert.ok(svc.includes('cdn.jsdelivr.net/npm/@huggingface/transformers'), 'library loads at runtime');
assert.ok(svc.includes('@vite-ignore'), 'runtime import stays outside the bundle');
assert.ok(svc.includes('useBrowserCache = true'), 'model cached on the phone');
assert.ok(svc.includes('dexieCachePut') && svc.includes('boody-memory-embeddings'), 'vectors in Dexie');
assert.ok(svc.includes('downloadSemanticModel') && svc.includes('removeSemanticModel'), 'in-app download + remove');
assert.ok(svc.includes('modelCachePresent') && svc.includes('model-cache-missing'),
  'evicted model cache never silently re-downloads');
assert.ok(svc.includes('extractorCache?.model === model'), 'extractor keyed by model');
assert.ok(svc.includes('generation'), 'download/remove races guarded');
assert.ok(svc.includes('dispose'), 'remove disposes the WASM session');
assert.equal(SEMANTIC_MODELS.length, 2, 'small + Arabic-strong choice');
assert.ok(SEMANTIC_MODELS[0].sizeMb <= 25 && SEMANTIC_MODELS[1].arabic, 'sizes honest');

// Cosine + blend: semantic hit beats unrelated keyword noise.
assert.ok(Math.abs(cosine([1, 0], [1, 0]) - 1) < 1e-9);
assert.equal(cosine([1, 0], [0, 1]), 0);
const memory: MemoryEntry[] = [
  { text: 'كارما بتتأخر دايمًا عن الحصة', at: 1, kind: 'fact' },
  { text: 'بحب التقارير قصيرة', at: 2, kind: 'preference' },
  { text: 'الخميس إجازة', at: 3, kind: 'fact' },
];
const scores = new Map([[memory[0].text, 0.92], [memory[1].text, 0.1], [memory[2].text, 0.05]]);
const ranked = blendMemoryRank(memory, 'مين بييجي متأخر؟', scores, 3);
assert.equal(ranked[0], memory[0].text, 'meaning match wins without shared words');
const kwOnly = blendMemoryRank(memory, 'التقارير', null, 3);
assert.equal(kwOnly[0], memory[1].text, 'keyword fallback still works');
// Negative semantic similarity must not bury an exact keyword match.
const negScores = new Map([[memory[0].text, 0.1], [memory[1].text, -0.9], [memory[2].text, 0.1]]);
assert.equal(blendMemoryRank(memory, 'التقارير', negScores, 3)[0], memory[1].text,
  'keyword match survives negative semantic score');

// Not downloaded -> null (keyword path), never throws/hangs.
assert.equal(await semanticMemoryTexts(memory, 'مين بييجي متأخر؟'), null);

// Prompt override actually reaches Boody.
const snap = { now: 'x', today: '2026-12-20', todayWeekday: 'الأحد', tomorrow: '2026-12-21', tomorrowWeekday: 'الاثنين', weekAhead: [], teacher: 'Abdo', counts: {}, insights: [], recordings: [], upcomingLessons: [], recentLessons: [], duePayments: [], todos: [], homework: [], studentProfiles: [], students: [], groups: [], sets: [], certificates: [], notifications: [], trash: [], financeRecurring: [], financeInstallments: [], schoolNotes: [], hod: {}, appearance: {}, sync: {} };
const prompt = buildAssistantPrompt('مين بييجي متأخر؟', snap, memory, [], undefined, [memory[0].text]);
assert.ok(prompt.includes('كارما بتتأخر'), 'semantic memory in prompt');

// CSP openings in both surfaces, scoped to the download hosts.
for (const f of ['vite.config.ts', 'vercel.json']) {
  const c = read(f);
  assert.ok(c.includes('https://cdn.jsdelivr.net/npm/'), `${f} allows library CDN (npm path only)`);
  assert.ok(!c.includes('cdn.jsdelivr.net '), `${f} jsDelivr opening narrowed`);
  assert.ok(c.includes('https://huggingface.co'), `${f} allows model host`);
  assert.ok(c.includes("'wasm-unsafe-eval'"), `${f} allows wasm compile`);
  assert.ok(c.includes("worker-src 'self' blob:"), `${f} allows onnx worker`);
}

// UI wiring: download choice + progress + remove in soul/memory panel.
const view = read('src/components/AiAssistantView.tsx');
assert.ok(view.includes('ذاكرة بودي الذكية'), 'panel section');
assert.ok(view.includes('downloadSemanticModel') && view.includes('removeSemanticModel'), 'download/remove wired');
assert.ok(view.includes('semanticMemoryTexts(memoryRef.current,q)'), 'send path uses semantic recall');

console.log('boodySemanticMemory20261220: ok');
