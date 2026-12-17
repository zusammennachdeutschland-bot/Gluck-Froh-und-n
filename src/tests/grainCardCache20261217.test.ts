/**
 * Grain AI lesson-card cache (Abdo 2026-12-17): reopening the lesson
 * report for the same lesson + same recording(s) must reuse the
 * already-generated AI title/homework options instead of re-syncing
 * Grain, re-fetching detail/transcript and re-calling the AI.
 *
 * Covers:
 *  1. Identity key: lesson + sorted recording set (order-independent);
 *     a different lesson, a re-matched recording, or part 2 landing
 *     (set grows) all miss and regenerate.
 *  2. Roundtrip + restart: options survive in memory and in the tiny
 *     persisted payload (simulated app restart via memory reset).
 *  3. Storage discipline: max 8 entries LRU, 14-day TTL, length caps,
 *     serialized-size cap, quota/corrupt storage never throws and
 *     never breaks the in-memory copy. No transcript/summary fields
 *     are ever persisted — only the card options.
 *  4. Only composed drafts are cacheable; incomplete (part-2 pending)
 *     entries roundtrip with complete=false so the picker renders
 *     them instantly but still re-checks Grain.
 *  5. Wiring: the picker checks the cache (local trusted match)
 *     BEFORE any Grain sync, serves complete hits before draft
 *     generation, stores after a composed draft with the part-2
 *     completeness rule, and Grain disconnect clears the cache.
 * Run: TZ=Africa/Cairo npx tsx src/tests/grainCardCache20261217.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');

// In-memory localStorage stand-in (the cache module reads
// globalThis.localStorage, guarded, so Node tests can drive it).
const store = new Map<string, string>();
let quotaThrows = false;
(globalThis as any).localStorage = {
  getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
  setItem: (k: string, v: string) => {
    if (quotaThrows) throw new Error('QuotaExceededError');
    store.set(k, String(v));
  },
  removeItem: (k: string) => {
    store.delete(k);
  }
};

import {
  buildGrainCardCacheKey,
  getCachedGrainCard,
  putCachedGrainCard,
  grainCardCacheEntryToDraft,
  clearGrainCardCache,
  getGrainCardCacheSizeForTesting,
  __resetGrainCardCacheMemoryForTesting,
  GRAIN_CARD_CACHE_STORAGE_KEY,
  GRAIN_CARD_CACHE_MAX_ENTRIES,
  GRAIN_CARD_CACHE_TTL_MS
} from '../services/grainCardCache';

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const NOW = Date.now();
const draftFor = (recordingId: string, titles: string[], homework: string[]): any => ({
  recordingId,
  generatedAt: new Date(NOW).toISOString(),
  source: 'grain_ai_summary',
  status: 'teacher_review_required',
  whatWasCoveredAr: 'شرح',
  mainLearningObjectives: ['Wohnen'],
  importantExamples: [],
  topicsNeedingRevision: [],
  vocabulary: [],
  grammar: [],
  homework: [],
  composedSummary: {
    title: 'Wohnen und Möbel',
    explainedAr: 'شرح المعلم مفردات السكن والأثاث وتدرّب الطلاب على وصف الغرف.',
    homeworkAr: homework.join('؛ ') || null,
    homeworkOptionsAr: homework,
    titlesDe: titles
  },
  composedSummarySource: 'ai',
  lectureTitleOptionsDe: titles,
  lectureHomeworkOptionsAr: homework
});

const resetAll = () => {
  store.clear();
  quotaThrows = false;
  __resetGrainCardCacheMemoryForTesting();
};

check('key is lesson + sorted recording set, order-independent', () => {
  assert.equal(
    buildGrainCardCacheKey('les1', ['recB', 'recA']),
    buildGrainCardCacheKey('les1', ['recA', 'recB'])
  );
  assert.notEqual(
    buildGrainCardCacheKey('les1', ['recA']),
    buildGrainCardCacheKey('les2', ['recA']),
    'different lesson, different key'
  );
  assert.notEqual(
    buildGrainCardCacheKey('les1', ['recA']),
    buildGrainCardCacheKey('les1', ['recA', 'recB']),
    'part 2 landing grows the set and invalidates'
  );
  assert.equal(buildGrainCardCacheKey.length, 2, 'key takes only lesson + recordings (no evaluations)');
});

check('put/get roundtrip; different lesson or recording set misses', () => {
  resetAll();
  const put = putCachedGrainCard({
    lessonId: 'les1',
    recordingIds: ['recA', 'recB'],
    draft: draftFor('recA', ['Das Wohnen', 'Die Möbel'], ['حل صفحة 12']),
    complete: true,
    nowMs: NOW
  });
  assert.ok(put && put.complete);
  const hit = getCachedGrainCard('les1', ['recB', 'recA'], NOW);
  assert.deepEqual(hit?.titlesDe, ['Das Wohnen', 'Die Möbel']);
  assert.deepEqual(hit?.homeworkOptionsAr, ['حل صفحة 12']);
  assert.equal(hit?.primaryRecordingId, 'recA');
  assert.equal(getCachedGrainCard('les2', ['recA', 'recB'], NOW), null, 'other lesson misses');
  assert.equal(getCachedGrainCard('les1', ['recA'], NOW), null, 'part-1-only set misses the pair entry');
  assert.equal(getCachedGrainCard('les1', ['recC', 'recB'], NOW), null, 're-matched recording misses');
});

check('options survive a simulated app restart via the tiny persisted payload', () => {
  __resetGrainCardCacheMemoryForTesting();
  const hit = getCachedGrainCard('les1', ['recA', 'recB'], NOW);
  assert.deepEqual(hit?.titlesDe, ['Das Wohnen', 'Die Möbel'], 'persisted options reload after restart');
  const persisted = JSON.parse(store.get(GRAIN_CARD_CACHE_STORAGE_KEY)!);
  assert.equal(persisted.length, 1);
  assert.deepEqual(
    Object.keys(persisted[0]).sort(),
    [
      'cachedAtMs', 'complete', 'explainedAr', 'homeworkOptionsAr', 'key', 'lessonId',
      'primaryRecordingId', 'recordingIds', 'source', 'title', 'titlesDe'
    ],
    'only card options persist — no transcript, no AI summary, no sections'
  );
});

check('cached entry rebuilds the picker draft shape', () => {
  const hit = getCachedGrainCard('les1', ['recA', 'recB'], NOW)!;
  const draft = grainCardCacheEntryToDraft(hit);
  assert.equal(draft.recordingId, 'recA');
  assert.ok(draft.composedSummary, 'composed summary present (ready gate)');
  assert.deepEqual(draft.lectureTitleOptionsDe, ['Das Wohnen', 'Die Möbel']);
  assert.deepEqual(draft.lectureHomeworkOptionsAr, ['حل صفحة 12']);
  assert.equal(draft.composedSummary?.homeworkAr, 'حل صفحة 12');
});

check('only composed drafts are cacheable; incomplete entries keep complete=false', () => {
  resetAll();
  const noSummary: any = { ...draftFor('recA', [], []), composedSummary: null };
  assert.equal(
    putCachedGrainCard({ lessonId: 'les1', recordingIds: ['recA'], draft: noSummary, complete: true, nowMs: NOW }),
    null,
    'a not-ready/failed draft is never cached'
  );
  assert.equal(getCachedGrainCard('les1', ['recA'], NOW), null);
  putCachedGrainCard({
    lessonId: 'les1',
    recordingIds: ['recA'],
    draft: draftFor('recA', ['Das Wohnen'], []),
    complete: false,
    nowMs: NOW
  });
  const hit = getCachedGrainCard('les1', ['recA'], NOW);
  assert.equal(hit?.complete, false, 'part-2-pending entry renders instantly but is not final');
  assert.deepEqual(hit?.homeworkOptionsAr, [], 'honest no-homework state caches too');
});

check('bounded LRU: max entries, touched entry survives eviction', () => {
  resetAll();
  for (let i = 0; i < GRAIN_CARD_CACHE_MAX_ENTRIES; i++) {
    putCachedGrainCard({
      lessonId: `les${i}`,
      recordingIds: [`rec${i}`],
      draft: draftFor(`rec${i}`, [`Titel ${i}`], []),
      complete: true,
      nowMs: NOW + i
    });
  }
  assert.equal(getGrainCardCacheSizeForTesting(NOW), GRAIN_CARD_CACHE_MAX_ENTRIES);
  assert.ok(getCachedGrainCard('les0', ['rec0'], NOW), 'touch the oldest');
  putCachedGrainCard({
    lessonId: 'lesNew',
    recordingIds: ['recNew'],
    draft: draftFor('recNew', ['Neu'], []),
    complete: true,
    nowMs: NOW + 100
  });
  assert.equal(getGrainCardCacheSizeForTesting(NOW), GRAIN_CARD_CACHE_MAX_ENTRIES, 'still bounded');
  assert.ok(getCachedGrainCard('les0', ['rec0'], NOW), 'touched entry survives');
  assert.equal(getCachedGrainCard('les1', ['rec1'], NOW), null, 'least-recently-used evicted');
});

check('TTL: entries older than 14 days miss and are pruned', () => {
  resetAll();
  putCachedGrainCard({
    lessonId: 'les1',
    recordingIds: ['recA'],
    draft: draftFor('recA', ['Das Wohnen'], []),
    complete: true,
    nowMs: NOW
  });
  assert.ok(getCachedGrainCard('les1', ['recA'], NOW + GRAIN_CARD_CACHE_TTL_MS - 1000));
  assert.equal(getCachedGrainCard('les1', ['recA'], NOW + GRAIN_CARD_CACHE_TTL_MS + 1000), null);
  __resetGrainCardCacheMemoryForTesting();
  assert.equal(
    getCachedGrainCard('les1', ['recA'], NOW + GRAIN_CARD_CACHE_TTL_MS + 1000),
    null,
    'expired persisted entry is dropped on load too'
  );
});

check('length caps and serialized-size cap keep the payload tiny', () => {
  resetAll();
  const long = 'x'.repeat(5000);
  for (let i = 0; i < GRAIN_CARD_CACHE_MAX_ENTRIES; i++) {
    const draft = draftFor(`rec${i}`, Array.from({ length: 20 }, () => long), Array.from({ length: 20 }, () => long));
    draft.composedSummary.title = long;
    draft.composedSummary.explainedAr = long;
    putCachedGrainCard({ lessonId: `les${i}`, recordingIds: [`rec${i}`], draft, complete: true, nowMs: NOW + i });
  }
  const hit = getCachedGrainCard('les7', ['rec7'], NOW)!;
  assert.ok(hit.titlesDe.length <= 8 && hit.titlesDe.every((t) => t.length <= 200));
  assert.ok(hit.homeworkOptionsAr.length <= 8 && hit.homeworkOptionsAr.every((h) => h.length <= 200));
  assert.ok(hit.title.length <= 120 && hit.explainedAr.length <= 600);
  const serialized = store.get(GRAIN_CARD_CACHE_STORAGE_KEY) || '';
  assert.ok(serialized.length <= 16 * 1024, `persisted payload capped (got ${serialized.length})`);
});

check('quota-full storage never throws; in-memory copy still serves', () => {
  resetAll();
  quotaThrows = true;
  const put = putCachedGrainCard({
    lessonId: 'les1',
    recordingIds: ['recA'],
    draft: draftFor('recA', ['Das Wohnen'], []),
    complete: true,
    nowMs: NOW
  });
  assert.ok(put, 'put succeeds in memory despite quota');
  assert.ok(getCachedGrainCard('les1', ['recA'], NOW), 'same-session reopen hits memory');
  quotaThrows = false;
});

check('corrupt persisted payload is ignored, never throws', () => {
  resetAll();
  store.set(GRAIN_CARD_CACHE_STORAGE_KEY, '{not json');
  assert.equal(getCachedGrainCard('les1', ['recA'], NOW), null);
  store.set(GRAIN_CARD_CACHE_STORAGE_KEY, JSON.stringify([{ lessonId: 42 }, null, 'x']));
  __resetGrainCardCacheMemoryForTesting();
  assert.equal(getCachedGrainCard('les1', ['recA'], NOW), null);
});

check('clear drops one lesson or everything', () => {
  resetAll();
  putCachedGrainCard({ lessonId: 'les1', recordingIds: ['recA'], draft: draftFor('recA', ['A'], []), complete: true, nowMs: NOW });
  putCachedGrainCard({ lessonId: 'les2', recordingIds: ['recB'], draft: draftFor('recB', ['B'], []), complete: true, nowMs: NOW });
  clearGrainCardCache('les1');
  assert.equal(getCachedGrainCard('les1', ['recA'], NOW), null);
  assert.ok(getCachedGrainCard('les2', ['recB'], NOW));
  clearGrainCardCache();
  assert.equal(getCachedGrainCard('les2', ['recB'], NOW), null);
  assert.equal(store.has(GRAIN_CARD_CACHE_STORAGE_KEY), false, 'persisted payload removed');
});

check('wiring: picker serves cache before Grain sync / draft generation', () => {
  const picker = read('src/components/GrainTitlePicker.tsx');
  const localHit = picker.indexOf('const localCard = getCachedGrainCard(selectedLesson.id');
  // runAttempt is DEFINED above the cache block but only EXECUTED by
  // this IIFE below it — execution order is what must be cache-first.
  const firstAttempt = picker.indexOf('const outcome = await runAttempt(false)');
  const generate = picker.indexOf('await generateEducationalDraftForRecording(matched');
  assert.ok(localHit > -1 && firstAttempt > -1 && localHit < firstAttempt,
    'local cache check executes before the first Grain sync attempt');
  assert.ok(picker.includes('findTrustedGrainRecordingForLesson(localRecs, selectedLesson)'),
    'cache serve still requires the identifier-backed trusted match');
  assert.ok(picker.includes('servedCompleteFromCache'), 'complete hit skips the fetch attempt');
  const completeServe = picker.indexOf('if (cachedCard?.complete)');
  assert.ok(completeServe > -1 && completeServe < generate,
    'complete hit after matching returns before detail/transcript fetch + AI');
  const put = picker.indexOf('putCachedGrainCard({');
  const composedGate = picker.indexOf('if (!res.draft.composedSummary)');
  assert.ok(put > composedGate, 'only composed drafts are stored');
  assert.ok(picker.includes('part2MaterialMissing'), 'part-2 completeness rule present');
  assert.ok(picker.includes('res.pairedMaterialReady !== false'), 'paired material readiness gates completeness');
});

check('wiring: Grain disconnect clears the card cache; cache module fetches nothing', () => {
  const service = read('src/services/grainService.ts');
  const disconnect = service.indexOf('export async function disconnectGrainAccount');
  const clear = service.indexOf('clearGrainCardCache()', disconnect);
  assert.ok(disconnect > -1 && clear > disconnect, 'disconnect wipes cached card options');
  const cacheModule = read('src/services/grainCardCache.ts');
  assert.ok(!cacheModule.includes('syncGrain') && !cacheModule.includes('fetch('),
    'cache module is pure storage — no Grain/AI calls of its own');
});

console.log(`\nGrain card cache tests: ${passed} passed.`);
