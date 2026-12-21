import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  learnFromUserText, applyMemory, normalizeMemory, relevantMemory,
  inferMemoryKind, normalizeBoodySoul, buildAssistantPrompt,
  DEFAULT_BOODY_SOUL, BOODY_MEMORY_MAX_CHARS, type MemoryEntry,
} from '../utils/aiAssistant';
import { cosine, blendMemoryRank, semanticMemoryTexts } from '../services/boodySemanticMemory';

/**
 * Team 18/40 (2026-12-21) Boody memory/soul/semantic: false-success
 * learn/forget, question-as-memory, empty/oversized entries, cap
 * evicting standing preferences, blank soul, semantic races/cooldown/
 * vector pruning. Model download stays tap-only.
 */
let n = 0;
const ok = (v: unknown, m: string) => { assert.ok(v, m); n++; };
const eq = (a: unknown, b: unknown, m: string) => { assert.equal(a, b, m); n++; };

// --- learn parser: bare «إن», questions, negation variants
eq(learnFromUserText('افتكر إن'), null, 'bare افتكر إن saves nothing');
eq(learnFromUserText('انسى إن'), null, 'bare انسى إن forgets nothing');
eq(learnFromUserText('افتكر إن جودي عندها حصة امتى'), null, 'question without ؟ not memorised');
eq(learnFromUserText('افتكر جودي؟'), null, 'trailing ؟ is a question');
eq(learnFromUserText('ما تفتكرش إن كارما بتتأخر')?.kind, 'forget', 'ما تفتكرش forgets');
eq(learnFromUserText('ماتفتكرش كارما بتتأخر')?.kind, 'forget', 'ماتفتكرش forgets');
eq(learnFromUserText('افتكرلي إن الخميس إجازة')?.text, 'الخميس إجازة', 'افتكرلي remembers');
eq(learnFromUserText('قصدي إن الحصة الجمعة')?.text, 'تصحيح: الحصة الجمعة', 'correction strips إن');
eq(learnFromUserText('افتكر إن جودي بتتأخر')?.text, 'جودي بتتأخر', 'plain remember still works');

// --- applyMemory: no-op identity, caps, supersede scope
const base: MemoryEntry[] = [{ text: 'كارما بتتأخر دايمًا', at: 1, kind: 'fact' }];
eq(applyMemory(base, 'remember', '   '), base, 'empty remember is a no-op (same ref)');
eq(applyMemory(base, 'forget', 'جودي'), base, 'forget no-match is a no-op (same ref), caller must not claim نسيت');
eq(applyMemory(base, 'remember', 'كارما بتتأخر دايمًا'), base, 'duplicate remember is a no-op');
eq(applyMemory([], 'remember', 'x'.repeat(5000))[0].text.length, BOODY_MEMORY_MAX_CHARS, 'memory text capped');
const prefKept = applyMemory(
  [{ text: 'بحب حصة جودي تكون قصيرة', at: 1, kind: 'preference' }],
  'remember', 'تصحيح: حصة جودي الجمعة');
ok(prefKept.some(m => m.kind === 'preference'), 'correction does not delete a preference by overlap');
const factSuperseded = applyMemory(
  [{ text: 'جودي حسام حصتها 9 بالليل', at: 1, kind: 'fact' }],
  'remember', 'تصحيح: جودي حسام حصتها 10 بالليل');
eq(factSuperseded.length, 1, 'correction still supersedes the stale fact');
const many: MemoryEntry[] = Array.from({ length: 120 }, (_, i) => ({
  text: i === 0 ? 'بحب التقارير قصيرة جدًا' : `ذكرى رقم ${i} عن الحصص`,
  at: i, kind: i === 0 ? 'preference' as const : 'fact' as const,
}));
const capped = applyMemory(many, 'remember', 'ذكرى جديدة خالص عن السفر');
eq(capped.length, 120, 'cap holds at 120');
ok(capped.some(m => m.text.includes('التقارير')), 'cap evicts oldest fact, not the standing preference');

// --- normalizeMemory: corrupt rows, kind/at validation, norm dedupe
const normed = normalizeMemory([
  { text: 'أ'.repeat(900), at: 'x', kind: 'hacked' },
  { text: 'حصة الجمعة', at: Infinity },
  { text: 'حصه الجمعه', at: 2 },
  null, 42, { text: 123 }, { text: '   ' },
] as any);
eq(normed.length, 2, 'corrupt/duplicate rows dropped');
eq(normed[0].text.length, BOODY_MEMORY_MAX_CHARS, 'restored oversized memory capped');
eq(normed[0].at, 0, 'non-finite at normalised');
ok(['preference', 'decision', 'followup', 'correction', 'fact'].includes(normed[0].kind!), 'invalid kind re-inferred');
eq(inferMemoryKind('صحابي بييجوا الجمعة'), 'fact', 'صحابي is not a correction');
eq(inferMemoryKind('تصحيحات الواجب جاهزة'), 'fact', 'تصحيحات is not a correction');
eq(inferMemoryKind('تصحيح: جودي 10 بالليل'), 'correction', 'real correction still correction');

// --- relevance: dedupe, limit clamp, 2-letter names
eq(relevantMemory(base, 'كارما', -1).length, 0, 'negative limit clamps to 0');
eq(relevantMemory([...base, ...base], 'كارما', 5).length, 1, 'duplicate memories ranked once');
eq(relevantMemory(
  [{ text: 'مي بتيجي بدري دايمًا', at: 1 }, { text: 'حاجة تانية خالص هنا', at: 2 }],
  'مي؟', 2)[0], 'مي بتيجي بدري دايمًا', '2-letter name matches');

// --- soul: blank/huge restored soul
eq(normalizeBoodySoul('   '), DEFAULT_BOODY_SOUL, 'blank soul falls back to default');
eq(normalizeBoodySoul(undefined), DEFAULT_BOODY_SOUL, 'missing soul falls back');
eq(normalizeBoodySoul('س'.repeat(5000)).length, 2000, 'oversized soul capped');
const snap = { now: 'x', today: '2026-12-21', todayWeekday: 'الاثنين', tomorrow: '2026-12-22', tomorrowWeekday: 'الثلاثاء', weekAhead: [], teacher: 'Abdo', counts: {}, insights: [], recordings: [], upcomingLessons: [], recentLessons: [], duePayments: [], todos: [], homework: [], studentProfiles: [], students: [], groups: [], sets: [], certificates: [], notifications: [], trash: [], financeRecurring: [], financeInstallments: [], schoolNotes: [], hod: {}, appearance: {}, sync: {} };
ok(buildAssistantPrompt('سلام', snap, [], [], '   ').includes('رفيق المعلم الذكي'),
  'prompt with blank soul uses default personality');

// --- semantic pure helpers
eq(cosine([1, 0], [1, 0, 0]), 0, 'dimension mismatch scores 0');
eq(cosine([NaN, 1], [1, 1]), 0, 'NaN vector scores 0');
eq(blendMemoryRank(base, 'كارما', null, -1).length, 0, 'blend negative limit clamps');
eq(blendMemoryRank([...base, ...base], 'كارما', null, 5).length, 1, 'blend dedupes');
eq(await semanticMemoryTexts([], 'سؤال'), null, 'empty memory -> keyword/null, vectors pruned');
eq(await semanticMemoryTexts(base, '   '), null, 'empty question -> null');
eq(await semanticMemoryTexts(base, 'مين بييجي متأخر؟'), null, 'not downloaded -> null (tap-only download)');

// --- source pins: races, cooldown, pruning, honest UI
const svc = readFileSync('src/services/boodySemanticMemory.ts', 'utf8');
ok(svc.includes("state.status === 'downloading') return false"), 'parallel model downloads refused');
ok(svc.includes('semanticCooldownUntil'), 'failure/timeout cooldown present');
ok(svc.includes('semantic-load-superseded'), 'remove-mid-load disposes + re-deletes cache');
ok(svc.includes('hadStale'), 'forgotten vectors pruned even with nothing new to embed');
ok(svc.includes('semantic-embed-shape'), 'embed shape validated before aligning vectors');
ok(svc.includes('flag-not-saved'), 'unpersistable ready-flag surfaced');
ok(!/downloadSemanticModel\(/.test(svc.replace('export async function downloadSemanticModel', '')),
  'service never self-downloads (tap-only)');
const view = readFileSync('src/components/AiAssistantView.tsx', 'utf8');
ok(view.includes('memoryRef.current'), 'batch memory actions read the ref, not stale closure');
ok(view.includes('مش لاقي ذكرى زي دي عندي أصلًا فممسحتش حاجة'), 'forget no-match told honestly');
ok(view.includes('model-cache-missing'), 'evicted model explained, not blamed on download');
ok(view.includes('maxLength={BOODY_MEMORY_MAX_CHARS}'), 'panel memory input capped');
ok(view.includes('semanticMemoryTexts(memoryRef.current,q)'), 'send path uses fresh memory');

console.log(`team18BoodyMemorySoulSemantic20261221: ok (${n} assertions)`);
