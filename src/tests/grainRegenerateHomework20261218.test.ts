/**
 * Grain regenerate button «إعادة بناء الهومورك» (Abdo 2026-12-18):
 * sometimes the Stundenbericht title/homework options were built from
 * the first recording part only. Root causes covered here:
 *  1. Part 2 carrying only a standardized-session auto-confirm
 *     (matchedGroupId + matchedSessionId, no lesson id) was accepted
 *     as the trusted primary but never as the paired part, and only
 *     ONE paired part was ever collected (part 3+ dropped).
 *  2. A complete part-1-only card could be frozen in the card cache,
 *     and the in-memory composed-summary cache would return the same
 *     options even on a re-run — regenerate must bypass/overwrite both.
 * Covers: regenerate uses ALL parts, cache replaced on success only,
 * selections pruned/kept, hand-edited report text never overwritten,
 * failure/empty preserves old options + cache, loading always clears
 * (finally + disabled button), transcript bound keeps the homework
 * tail. Run: TZ=Africa/Cairo npx tsx src/tests/grainRegenerateHomework20261218.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');

const store = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
  setItem: (k: string, v: string) => store.set(k, String(v)),
  removeItem: (k: string) => store.delete(k)
};

import {
  findAllPairedGrainRecordings,
  findPairedGrainRecording,
  regenerateGrainCardOptions,
  pruneGrainSelections,
  shouldReapplyPrunedSelection
} from '../components/GrainTitlePicker';
import {
  putCachedGrainCard,
  getCachedGrainCard,
  clearGrainCardCache
} from '../services/grainCardCache';
import { boundLectureTranscript } from '../services/grainSummaryComposer';

let passed = 0;
const check = async (name: string, fn: () => void | Promise<void>) => {
  await fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

const lesson: any = { id: 'l1', groupId: 'g1', date: '2026-12-18', time: '09:00' };
// Part 1 confirmed to the lesson; part 2 only standardized-session
// auto-confirm (the missed case); part 3 chained off part 2.
const part1: any = {
  id: 'p1', confirmedLessonId: 'l1', matchStatus: 'already_linked',
  detectedPartSlot: 'part1', startDatetime: '2026-12-18T09:00:00'
};
const part2: any = {
  id: 'p2', matchStatus: 'automatically_matched', matchedGroupId: 'g1',
  matchedSessionId: 's1', detectedPartSlot: 'part2',
  startDatetime: '2026-12-18T09:45:00', pairedRecordingId: 'p3'
};
const part3: any = {
  id: 'p3', matchStatus: 'suggested_match', detectedPartSlot: undefined,
  startDatetime: '2026-12-18T10:15:00'
};
const otherLesson: any = {
  id: 'px', confirmedLessonId: 'l2', matchStatus: 'already_linked',
  detectedPartSlot: 'part2', startDatetime: '2026-12-18T09:45:00'
};

const draftWith = (titles: string[], homework: string[]): any => ({
  recordingId: 'p1',
  source: 'grain_ai_summary',
  composedSummary: {
    title: titles[0] || 'Titel', explainedAr: 'شرح الحصة',
    titlesDe: titles, homeworkOptionsAr: homework
  },
  lectureTitleOptionsDe: titles,
  lectureHomeworkOptionsAr: homework
});

async function main() {
  await check('all parts collected: standardized-session part 2 + chained part 3', () => {
    const parts = findAllPairedGrainRecordings([part1, part2, part3, otherLesson], part1, lesson);
    assert.deepEqual(parts.map((r: any) => r.id), ['p2', 'p3']);
    assert.equal(findPairedGrainRecording([part1, part2], part1, lesson)?.id, 'p2');
  });

  await check('regenerate uses all parts and replaces the cached card', async () => {
    clearGrainCardCache();
    // Stale part-1-only complete card.
    putCachedGrainCard({
      lessonId: 'l1', recordingIds: ['p1'],
      draft: draftWith(['Die Schulfächer'], []), complete: true
    });
    let generatedWith: string[] = [];
    const outcome = await regenerateGrainCardOptions({
      lesson,
      syncRecordings: async () => [part1, part2, part3],
      generateDraft: async (matched: any, others: any[]) => {
        generatedWith = [matched.id, ...others.map((r) => r.id)];
        return { success: true, draft: draftWith(['Die Schulfächer', 'Verben konjugieren'], ['حل تمارين صفحة 12']), pairedMaterialReady: true };
      },
      cacheCard: (recordingIds, draft, complete) =>
        putCachedGrainCard({ lessonId: 'l1', recordingIds, draft, complete })
    });
    assert.equal(outcome.kind, 'success');
    assert.deepEqual(generatedWith, ['p1', 'p2', 'p3']);
    const cached = getCachedGrainCard('l1', ['p1', 'p2', 'p3']);
    assert.deepEqual(cached?.homeworkOptionsAr, ['حل تمارين صفحة 12']);
    assert.equal(cached?.complete, true);
  });

  await check('failure preserves old options and cache', async () => {
    const before = getCachedGrainCard('l1', ['p1', 'p2', 'p3']);
    const outcome = await regenerateGrainCardOptions({
      lesson,
      syncRecordings: async () => [part1, part2, part3],
      generateDraft: async () => ({ success: false, error: 'quota' }),
      cacheCard: () => assert.fail('cache must not be written on failure')
    });
    assert.equal(outcome.kind, 'error');
    assert.deepEqual(getCachedGrainCard('l1', ['p1', 'p2', 'p3'])?.homeworkOptionsAr, before?.homeworkOptionsAr);
  });

  await check('empty result and sync throw preserve old options and cache', async () => {
    const empty = await regenerateGrainCardOptions({
      lesson,
      syncRecordings: async () => [part1, part2],
      generateDraft: async () => ({ success: true, draft: { ...draftWith([], []), composedSummary: null } }),
      cacheCard: () => assert.fail('cache must not be written on empty')
    });
    assert.equal(empty.kind, 'empty');
    const thrown = await regenerateGrainCardOptions({
      lesson,
      syncRecordings: async () => { throw new Error('network'); },
      generateDraft: async () => assert.fail('no AI call after sync failure'),
      cacheCard: () => assert.fail('cache must not be written on throw')
    });
    assert.equal(thrown.kind, 'error');
    assert.deepEqual(getCachedGrainCard('l1', ['p1', 'p2', 'p3'])?.homeworkOptionsAr, ['حل تمارين صفحة 12']);
  });

  await check('selections kept when they survive, pruned when gone', () => {
    assert.deepEqual(
      pruneGrainSelections(['Die Schulfächer', 'Alt'], ['Die Schulfächer', 'Neu']),
      ['Die Schulfächer']
    );
    assert.deepEqual(pruneGrainSelections([], ['Neu']), []);
  });

  await check('hand-edited report text is never overwritten by pruning', () => {
    // Field still holds exactly what the picker applied -> rewrite ok.
    assert.equal(shouldReapplyPrunedSelection('Die Schulfächer + Alt', 'Die Schulfächer + Alt'), true);
    // Teacher edited by hand -> never overwrite.
    assert.equal(shouldReapplyPrunedSelection('Mein eigener Text', 'Die Schulfächer + Alt'), false);
    // Nothing ever applied -> do not touch his text.
    assert.equal(shouldReapplyPrunedSelection('Mein eigener Text', null), false);
  });

  await check('transcript bound keeps head and homework tail', () => {
    const head = 'A'.repeat(50000);
    const tail = 'HAUSAUFGABE_SEITE_12';
    const bounded = boundLectureTranscript(head + 'B'.repeat(30000) + tail);
    assert.ok(bounded.length <= 60000);
    assert.ok(bounded.startsWith('AAA'));
    assert.ok(bounded.endsWith(tail));
    assert.equal(boundLectureTranscript('kurz'), 'kurz');
  });

  await check('button wiring: label, 44px, disabled+loading, finally clears', () => {
    const picker = read('src/components/GrainTitlePicker.tsx');
    assert.ok(picker.includes("إعادة بناء الهومورك"));
    assert.ok(picker.includes('disabled={regenerating}'));
    assert.ok(picker.includes('aria-busy={regenerating}'));
    assert.ok(picker.includes('min-h-[44px]'));
    // Loading clears on every path: finally around the whole handler.
    const handler = picker.slice(picker.indexOf('const handleRegenerate'));
    assert.ok(handler.includes('} finally {'));
    assert.ok(handler.includes('setRegenerating(false)'));
    // One AI generation, force-bypassing both caches, all parts.
    assert.ok(handler.includes('forceRegenerate: true'));
    assert.ok(handler.includes('additionalRecordings: otherParts.slice(1)'));
    // No retry loop in the regenerate path.
    assert.ok(!handler.slice(0, handler.indexOf('return (')).includes('setTimeout'));
  });

  await check('grainService: additional parts merged + forceRegenerate bypasses summary cache', () => {
    const svc = read('src/services/grainService.ts');
    assert.ok(svc.includes('additionalRecordings?: GrainDiscoveredRecording[]'));
    assert.ok(svc.includes('...(options?.additionalRecordings || [])'));
    assert.ok(svc.includes('options?.forceRegenerate'));
  });

  await check('modal passes current field texts for manual-edit protection', () => {
    const modal = read('src/components/LessonControlModal.tsx');
    assert.ok(modal.includes('currentLectureTitleText={lessonWhatWasTaught}'));
    assert.ok(modal.includes('currentLectureHomeworkText={lessonNextHomework}'));
  });

  clearGrainCardCache();
  console.log(`\n${passed} checks passed`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
