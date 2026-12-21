// Review23 ROUND31 teaching/games/homework/sets/worship — 2026-12-21.
// NEW only (rounds 1-30 deduped): checkpoint duplicate questionId /
// corrupt response rows double-counting score+total (server grading
// is first-wins per questionId) and padded+clean pending twins both
// flushing (older body can land last); App permission gate still
// `masterEnabled !== false`; archived-set flag variants ('yes'/'on'/
// archivedAt) resurrecting in the homework picker; tombstoned items
// playable in sorting/memory/dictation/pool; Quran cache string/ISO
// cachedAt treated as fresh legacy forever; prayer city Arabic name
// + حنفي Asr + Arabic-digit day/minute/coords; grammar media strip
// missing imageData/audioData keys; seeded deck Arabic count + dup
// ids; race string p / Arabic azkar bits. Stale pins updated in
// review20Pages / review20Fix5Core / review23WorshipLogic.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round31TeachingWorship20261221.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildInProgressCheckpointSubmission, flushPendingExitCheckpoints,
  resetExitCheckpointDedupeForTesting, sendExitProgressCheckpointKeepalive,
} from '../shared/homeworkCheckpointSync';
import {
  buildSelectableHomeworkSets, isLiveLernstudioSet,
} from '../shared/lernstudioTranslations';
import {
  buildSeededSessionDeck, getSetPlayableItems, partitionSaveableSetItems,
} from '../shared/lernstudioVocabularyAdapter';
import {
  buildDynamicQuestionPool, extractSortingItems, generateMemoryCards,
} from '../shared/lernstudioQuestionAdapter';
import { buildDictationDeck } from '../shared/germanDictation';
import { stripHeavyGrammarMediaForSync } from '../shared/grammarEngine';
import { unwrapQuranCacheEntry } from '../services/worship/quranService';
import {
  addDaysToDateStr, cairoInstant, computePrayerTimes, getCityById,
} from '../services/worship/prayerTimes';
import { normalizeWorshipSettings } from '../services/worship/worshipSettings';
import { buildWeatherUrl } from '../services/worship/weather';
import {
  normalizeRaceStore, raceDayScore, raceMask, shiftDateKey,
} from '../services/worship/raceTracker';

const checks: Array<[string, () => void | Promise<void>]> = [];
const check = (name: string, fn: () => void | Promise<void>) => { checks.push([name, fn]); };

const installStorage = () => {
  const store = new Map<string, string>();
  (globalThis as any).window = {
    addEventListener: () => {}, dispatchEvent: () => {},
    location: { search: '', pathname: '/' },
  };
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() { return store.size; },
  };
  (globalThis as any).window.localStorage = (globalThis as any).localStorage;
  return store;
};
const uninstallStorage = () => {
  delete (globalThis as any).window;
  delete (globalThis as any).localStorage;
};

check('checkpoint: duplicate questionId + corrupt rows never double-count', () => {
  const built = buildInProgressCheckpointSubmission({
    id: 's1', assignmentId: 'a1', totalQuestions: 10,
    responses: [
      { questionId: ' q1 ', studentAnswer: 'Hund', isCorrect: true },
      { questionId: 'q1', studentAnswer: 'Hund', isCorrect: true },
      { questionId: 2, studentAnswer: 'Katze', isCorrect: false },
      { questionId: '2', studentAnswer: 'Katze', isCorrect: true },
      null, 'junk', 42,
      { studentAnswer: 'ghost', isCorrect: true },
      { questionId: '  ', studentAnswer: 'ghost', isCorrect: true },
    ],
  } as any);
  assert.equal(built.responses.length, 2, 'dup/corrupt rows kept in checkpoint payload');
  assert.equal(built.correctAnswersCount, 1, 'duplicate correct row inflated the score');
  assert.equal(built.scorePercentage, 10);
  // Corrupt rows must not inflate the denominator either.
  const noTotal = buildInProgressCheckpointSubmission({
    id: 's1', assignmentId: 'a1',
    responses: [
      { questionId: 'q1', isCorrect: true },
      { questionId: 'q1', isCorrect: true },
      null, { isCorrect: true },
    ],
  } as any);
  assert.equal(noTotal.totalQuestions, 1, 'dup/corrupt rows inflated totalQuestions');
  assert.equal(noTotal.scorePercentage, 100);
});

check('checkpoint: dup rows do not fake completion; pending twins flush newest once', async () => {
  const store = installStorage();
  const bodies: string[] = [];
  const realFetch = globalThis.fetch;
  (globalThis as any).fetch = async (_url: string, init: any) => {
    bodies.push(String(init.body));
    return { ok: true, status: 200 };
  };
  try {
    resetExitCheckpointDedupeForTesting();
    // 2 unique answers of 3, padded with duplicates/corrupt rows:
    // the exit checkpoint must still send (not "all answered").
    const sent = await sendExitProgressCheckpointKeepalive({
      id: 'sub31', assignmentId: 'a1', status: 'in_progress', totalQuestions: 3,
      responses: [
        { questionId: 'q1', studentAnswer: 'Hund', isCorrect: true },
        { questionId: 'q1', studentAnswer: 'Hund', isCorrect: true },
        { questionId: 'q2', studentAnswer: 'Katze', isCorrect: true },
        null,
      ],
    } as any);
    assert.equal(sent, true, 'duplicate rows faked completion and dropped the checkpoint');
    assert.equal(JSON.parse(bodies[0]).responses.length, 2);
    // Padded (older) + clean (newer) pending twins: only the newest
    // body may be sent, once, and both keys cleared.
    bodies.length = 0;
    store.set('gluck_hw_pending_checkpoint_ twin1 ', JSON.stringify({
      bodyJson: JSON.stringify({ id: ' twin1 ', assignmentId: 'a1', status: 'in_progress', responses: [{ questionId: 'q1' }] }),
      savedAt: '2026-12-21T10:00:00.000Z',
    }));
    store.set('gluck_hw_pending_checkpoint_twin1', JSON.stringify({
      bodyJson: JSON.stringify({ id: 'twin1', assignmentId: 'a1', status: 'in_progress', responses: [{ questionId: 'q1' }, { questionId: 'q2' }] }),
      savedAt: '2026-12-21T11:00:00.000Z',
    }));
    assert.equal(await flushPendingExitCheckpoints(), 1, 'pending twins flushed twice');
    assert.equal(bodies.length, 1, 'older padded twin also sent (can land last and regress)');
    assert.equal(JSON.parse(bodies[0]).responses.length, 2, 'older twin body won the flush');
    assert.equal(store.size, 0, 'a pending twin key survived to re-send');
  } finally {
    (globalThis as any).fetch = realFetch;
    resetExitCheckpointDedupeForTesting();
    uninstallStorage();
  }
});

check('worship: App permission gate honours masterEnabled string-off', () => {
  const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
  assert.ok(!app.includes("notificationSettings?.masterEnabled !== false"),
    "masterEnabled:'false'/'off' still requests notification permission");
});

check('sets: archived flag variants never assignable as homework', () => {
  const live = { id: 'live', title: 'Live', setKind: 'vocab', items: [{ id: 'i1', german: 'Hund', arabic: 'كلب' }] };
  for (const dead of [
    { ...live, id: 'd1', archived: 'yes' },
    { ...live, id: 'd2', isArchived: 'on' },
    { ...live, id: 'd3', deleted: '1' },
    { ...live, id: 'd4', archivedAt: 1766000000000 },
    { ...live, id: 'd5', deletedAt: '2026-12-20T00:00:00.000Z' },
    { ...live, id: 'd6', status: 'is_archived' },
  ]) {
    assert.equal(isLiveLernstudioSet(dead as any), false, `${dead.id} read as live`);
  }
  // False-ish stamps/flags stay live (no overkill).
  assert.equal(isLiveLernstudioSet({ ...live, archivedAt: 'false', archived: 'no' } as any), true);
  const picked = buildSelectableHomeworkSets(
    [live, { ...live, id: 'd1', archived: 'yes' }] as any, 'vocab' as any);
  assert.deepEqual(picked.map((s: any) => s.id), ['live'], 'archived set assignable');
});

check('games: tombstoned items are not playable anywhere', () => {
  const items = [
    { id: '1', german: 'der Hund', arabic: 'كلب' },
    { id: '2', german: 'die Katze', arabic: 'قطة', archived: true },
    { id: '3', german: 'das Haus', arabic: 'بيت', deletedAt: 1766000000000 },
    { id: '4', german: 'der Vogel', arabic: 'طائر', status: 'deleted' },
    { id: '5', german: 'die Blume', arabic: 'زهرة', archived: 'yes' },
  ] as any;
  assert.deepEqual(getSetPlayableItems({ items } as any).map((i) => i.id), ['1'],
    'tombstoned items counted playable');
  assert.deepEqual(extractSortingItems(items).map((i) => i.id), ['1'],
    'archived noun dealt into sorting game');
  assert.deepEqual(buildDictationDeck(items).map((i) => i.id), ['1'],
    'archived word dealt into dictation');
  const cards = generateMemoryCards(items, 6, 'ar', () => 0.5);
  assert.ok(cards.every((c) => !['Katze', 'Haus', 'Vogel', 'Blume'].includes(c.content)),
    'archived word dealt into memory game');
  const pool = buildDynamicQuestionPool({ items } as any, 'ar');
  assert.ok(pool.every((q: any) => !/Katze|Haus|Vogel|Blume/.test(JSON.stringify(q))),
    'archived word dealt into question pool');
  const part = partitionSaveableSetItems(items);
  assert.deepEqual(part.validItems.map((i) => i.id), ['1'],
    'tombstoned item re-saved as live');
  assert.equal(part.droppedCount, 4);
});

check('quran: string/ISO cachedAt expires instead of fresh-legacy forever', () => {
  const now = Date.now();
  const old = now - 200 * 86400000;
  for (const cachedAt of [String(old), new Date(old).toISOString(), '١٧٨٠٠٠٠٠٠٠٠٠٠']) {
    const un = unwrapQuranCacheEntry({ cachedAt, payload: { x: 1 } }, now);
    assert.ok(un && !un.legacy, `cachedAt ${cachedAt} read as legacy`);
    assert.deepEqual(un!.payload, { x: 1 }, 'wrapper nested as payload');
    assert.equal(un!.fresh, false, 'stale Quran cache read fresh');
  }
  const fresh = unwrapQuranCacheEntry({ cachedAt: String(now - 1000), payload: { x: 2 } }, now);
  assert.equal(fresh?.fresh, true);
});

check('prayer: Arabic city name, حنفي Asr, Arabic-digit numerics', () => {
  assert.equal(getCityById('الإسكندرية' as any).id, 'alexandria');
  assert.equal(getCityById('اسكندرية' as any).id, 'alexandria');
  assert.equal(getCityById(' الأقصر ' as any).id, 'luxor');
  const day = computePrayerTimes('2026-12-21', { cityId: 'الإسكندرية', asrMethod: 'حنفي' } as any);
  assert.equal(day.city.id, 'alexandria', 'Arabic city fell back to Cairo times');
  assert.equal(day.asrMethod, 'hanafi', 'حنفي fell back to Shafi Asr');
  assert.equal(normalizeWorshipSettings({ cityId: 'الإسكندرية', asrMethod: 'حنفي' } as any).cityId, 'alexandria');
  assert.equal(normalizeWorshipSettings({ asrMethod: 'حنفي' } as any).asrMethod, 'hanafi');
  assert.equal(addDaysToDateStr('2026-12-21', '٣' as any), '2026-12-24');
  assert.equal(cairoInstant('2026-12-21', '٧٢٠' as any).getTime(),
    cairoInstant('2026-12-21', 720).getTime(), 'Arabic minutes read as midnight');
  const coords = computePrayerTimes('2026-12-21',
    { latitude: '٣١.٢٠٠١', longitude: '٢٩.٩١٨٧' } as any);
  assert.ok(Math.abs(coords.latitude - 31.2001) < 1e-9, 'Arabic coords fell back to Cairo');
  const url = buildWeatherUrl({ id: 'alexandria', latitude: '٣١.٢٠٠١', longitude: '٢٩.٩١٨٧' } as any);
  assert.ok(url.includes('latitude=31.2001'), 'weather Arabic coords fell back to Cairo');
});

check('grammar: media strip removes imageData/audioData blobs', () => {
  const blob = 'x'.repeat(600);
  const stripped: any = stripHeavyGrammarMediaForSync({
    imageData: blob,
    items: [{ id: '1', german: 'Hund', imageData: blob, audioData: blob }],
    grammarContent: { exercises: [{ id: 'e1', imageData: blob, audioDataUrl: `data:audio/mp3;base64,${blob}` }] },
  } as any);
  assert.equal(stripped.imageData, undefined, 'top-level imageData survived sync strip');
  assert.equal(stripped.items[0].imageData, undefined);
  assert.equal(stripped.items[0].audioData, undefined);
  assert.equal(stripped.grammarContent.exercises[0].imageData, undefined);
  assert.equal(stripped.items[0].german, 'Hund');
});

check('games: seeded deck Arabic count + duplicate ids dealt once', () => {
  const items = [{ id: '1' }, { id: '1' }, { id: '2' }, { id: ' 2 ' }, { id: '3' }] as any;
  const deck = buildSeededSessionDeck(items, '٣' as any, 'seed31');
  assert.equal(deck.length, 3, 'Arabic-digit deck count dealt an empty deck');
  assert.deepEqual([...new Set(deck.map((i: any) => String(i.id).trim()))].sort(), ['1', '2', '3'],
    'duplicate item ids dealt twice in one pass');
});

check('race: string prayer bits + Arabic azkar survive normalize/score', () => {
  const store = normalizeRaceStore({
    '2026-12-21': { p: '11111', a: '٣', q: '١', t: 1, k: 0, f: 0 },
    '2026-12-20': { p: '١١٠٠٠', a: 0, q: 0, t: 0, k: 0, f: 0 },
  });
  assert.deepEqual(store['2026-12-21'].p, [1, 1, 1, 1, 1], 'string p wiped the prayers');
  assert.equal(raceDayScore(store['2026-12-21'], '2026-12-21'), 9);
  assert.deepEqual(store['2026-12-20'].p, [1, 1, 0, 0, 0]);
  assert.equal(raceDayScore({ p: '11111', a: '٣', q: '١', t: 1 } as any, '2026-12-21'), 9,
    'direct score read string day as 0');
  assert.equal(raceMask({ p: '11111', a: 3, q: 1, t: 1 } as any), 0b111111111);
  assert.equal(shiftDateKey('2026-12-21', '٣' as any), '2026-12-24');
  // Race name stays exactly «بودا» (standing rule, guard only).
  assert.equal(raceDayScore({ p: [0, 0, 0, 0, 0], a: 0, q: 0, t: 0, k: 0, f: 0 }), 0);
});

let passed = 0;
for (const [name, fn] of checks) {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}
console.log(`review23Round31TeachingWorship: ${passed}/${checks.length} passed`);
