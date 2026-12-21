// Review23 ROUND12 teaching/games/homework/sets/worship — 2026-12-21.
// Fresh areas vs rounds 1-11: bulk publish runner, grades-nudge queue
// order, verb catalog builder, page-image chunks/bundle, Ultimate XO
// legality, sorting perfect score, AI set import fallbacks, review-list
// merge, adhan fingerprint, checkpoint payload cap.
// Unwired on purpose: run directly with
// `TZ=Africa/Cairo tsx src/tests/review23Round12Teaching20261221.test.ts`.
import assert from 'node:assert/strict';
import { runBulkPublish } from '../shared/bulkPublish';
import { createPendingPersistQueue } from '../utils/gradesNudge';
import {
  buildVerbEntryFromTuple,
  buildVerbListForLevel
} from '../shared/verbLibrary/verbCatalogBuilder';
import {
  PageImageChunkAssembler,
  computePageImageChecksum,
  importPageImagesBundle
} from '../shared/lernstudioPageImageStore';
import {
  evaluateGrid3x3,
  getLegalUltimateMoves,
  simulateMove
} from '../shared/components/games/LernstudioUltimateTicTacToeGame';
import { sortingPerfectScore } from '../shared/components/games/LernstudioSortingGame';
import { validateAndParseLernstudioJson } from '../shared/lernstudioAiUtils';
import { mergeReviewLists } from '../utils/homeworkIdeas';
import {
  invalidateNativeAlarmSchedule,
  nativeAlarmScheduleCovers,
  rememberNativeAlarmSchedule
} from '../services/worship/adhanNative';
import {
  MAX_KEEPALIVE_PAYLOAD_BYTES,
  serializeKeepaliveCheckpointBody
} from '../shared/homeworkCheckpointSync';

let passed = 0;
const check = async (name: string, fn: () => void | Promise<void>) => {
  await fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

const main = async () => {
  await check('bulk publish: end failures not early, junk options, real first error', async () => {
    const end = await runBulkPublish([1, 2, 3], async () => false, { pauseMs: 0 });
    assert.equal(end.stoppedEarly, false); // nothing left to stop
    assert.equal(end.failed, 3);
    const junkMax = await runBulkPublish([1, 2], async () => true, {
      pauseMs: 0, maxConsecutiveFailures: 0
    });
    assert.deepEqual([junkMax.done, junkMax.stoppedEarly], [2, false]);
    const errs = await runBulkPublish([1, 2], async (i, onErr) => {
      onErr(new Error(i === 1 ? '' : 'real reason'));
      return false;
    }, { pauseMs: 0 });
    assert.equal(errs.firstError, 'real reason');
    const sleepBoom = await runBulkPublish([1, 2], async () => true, {
      pauseMs: 1, sleep: async () => { throw new Error('sleep boom'); }
    });
    assert.equal(sleepBoom.done, 2);
  });

  await check('grades queue: re-deferred kind drains in latest deferral order', () => {
    const q = createPendingPersistQueue();
    q.defer({ kind: 'explanation', currentText: 'old' }, 1);
    q.defer({ kind: 'attendance', currentText: 'att' }, 2);
    q.defer({ kind: 'explanation', currentText: 'new' }, 3);
    assert.deepEqual(
      q.drain(0).map((e) => `${e.kind}:${e.currentText}`),
      ['attendance:att', 'explanation:new']
    );
    const q2 = createPendingPersistQueue();
    q2.defer({ kind: 'attendance' }, Number.NaN);
    assert.equal(q2.drain(Number.NaN).length, 1);
  });

  await check('verb builder: prep variants distinct, unknown case, T needs prefix', () => {
    const t = (prep: string) =>
      ['warten', 'ينتظر', 'wait', '', prep, ['Alltag'], 'Ich warte.', 'أنتظر'] as any;
    const variants = buildVerbListForLevel([t('auf+Akk'), t('mit+Dat')], 'A2');
    assert.equal(variants.length, 2);
    assert.notEqual(variants[0].id, variants[1].id);
    assert.equal(variants[0].id, 'v_a2_warten'); // saved verbIds stay stable
    assert.equal(buildVerbEntryFromTuple(t('auf+Foo'), 'A2').prepositionCase, undefined);
    const noPrefix = buildVerbEntryFromTuple(
      ['aufstehen', 'يستيقظ', 'get up', 'T', '', ['Alltag'], 'Ich stehe auf.', 'أستيقظ'] as any,
      'A1'
    );
    assert.equal(noPrefix.isSeparable, false);
    assert.ok(!noPrefix.classifications.includes('trennbar'));
  });

  await check('page images: checksum required, junk chunk/mime/base64 refused', async () => {
    const asm = new PageImageChunkAssembler({
      imageId: 'x', fileName: 'x.jpg', mimeType: 'image/jpeg',
      sizeBytes: 4, checksum: '', totalChunks: 1
    });
    asm.addChunk({ imageId: 'x', totalChunks: 1, checksum: '', chunkIndex: 0, dataChunk: 'AAAA' } as any);
    assert.equal(asm.finalizeRecord().ok, false);
    const asm2 = new PageImageChunkAssembler({
      imageId: 'y', fileName: 'y.jpg', mimeType: 'text/html',
      sizeBytes: -5, checksum: computePageImageChecksum('AAAA'), totalChunks: 1
    });
    assert.equal(
      asm2.addChunk({ imageId: 'y', totalChunks: 1, checksum: '', chunkIndex: 0, dataChunk: {} } as any).accepted,
      false
    );
    asm2.addChunk({ imageId: 'y', totalChunks: 1, checksum: '', chunkIndex: 0, dataChunk: 'AAAA' } as any);
    const fin = asm2.finalizeRecord();
    assert.equal(fin.ok, true);
    if (fin.ok) {
      assert.equal(fin.record.mimeType, 'image/jpeg');
      assert.ok(fin.record.sizeBytes > 0);
    }
    const junk = await importPageImagesBundle({
      images: [{ id: 'r12-junk', base64Data: '!!!not-base64!!!', mimeType: 'image/svg+xml', sizeBytes: -9 }]
    });
    assert.deepEqual([junk.importedCount, junk.invalidCount], [0, 1]);
  });

  await check('ultimate XO: full target board frees move, short grid, no overwrite', () => {
    const subs = Array.from({ length: 9 }, () => Array(9).fill(null));
    subs[4] = Array(9).fill('X');
    assert.ok(getLegalUltimateMoves(subs as any, Array(9).fill(null), 4).length > 0);
    assert.equal(evaluateGrid3x3(['X', 'O'] as any).winner, null);
    assert.equal(evaluateGrid3x3([] as any).winner, null);
    const s2 = Array.from({ length: 9 }, () => Array(9).fill(null));
    s2[0][0] = 'X';
    assert.equal(
      simulateMove(s2 as any, Array(9).fill(null), { boardIdx: 0, cellIdx: 0 }, 'O')
        .nextSubBoards[0][0],
      'X'
    );
  });

  await check('sorting perfect score: finite for absurd counts', () => {
    assert.equal(sortingPerfectScore(10), 1200);
    assert.ok(Number.isFinite(sortingPerfectScore(Number.POSITIVE_INFINITY)));
    assert.equal(sortingPerfectScore(Number.NaN), 1);
  });

  await check('AI import: empty items falls back to words, junk answer/conjugation dropped', () => {
    const fallback = validateAndParseLernstudioJson(JSON.stringify({
      title: 'T', items: [], words: [{ german: 'der Hund', arabic: 'كلب' }]
    }));
    assert.equal(fallback.success, true);
    assert.equal(fallback.data?.items?.length, 1);
    const ex = validateAndParseLernstudioJson(JSON.stringify({
      title: 'T',
      items: [{ german: 'der Hund', arabic: 'كلب' }],
      customExercises: [{ type: 'multiple_choice', question: 'Q?', correctAnswer: { x: 1 }, options: ['a', 'b'] }]
    }));
    assert.equal(ex.data?.customExercises?.length ?? 0, 0);
    const conj = validateAndParseLernstudioJson(JSON.stringify({
      title: 'T',
      items: [{
        german: 'machen', arabic: 'يفعل', wordType: 'verb',
        conjugation: { ich: {}, du: {}, er_sie_es: {}, wir: {}, ihr: {}, sie_Sie: {} }
      }]
    }));
    const forms = conj.data?.items?.[0]?.conjugation;
    assert.ok(forms && Object.values(forms).every((v) => typeof v === 'string' && v.length > 0));
  });

  await check('review merge: normalized key, zero-count and future rows tamed', () => {
    const merged = mergeReviewLists([
      { key: 'Hund', germanWord: 'Hund', incorrectCount: 0, lastWrongAt: '2999-01-01T00:00:00.000Z', studentIds: [] },
      { key: 'hund', germanWord: 'hund', incorrectCount: 2, studentIds: [] }
    ] as any);
    assert.equal(merged.length, 1);
    assert.equal(merged[0].incorrectCount, 2);
    assert.ok(!merged[0].lastWrongAt || Date.parse(merged[0].lastWrongAt) <= Date.now());
  });

  await check('adhan fingerprint: wanted must be a positive finite count', () => {
    invalidateNativeAlarmSchedule();
    rememberNativeAlarmSchedule('fp', 5);
    assert.equal(nativeAlarmScheduleCovers('fp', 5), true);
    assert.equal(nativeAlarmScheduleCovers('fp', 0), false);
    assert.equal(nativeAlarmScheduleCovers('fp', -1), false);
    assert.equal(nativeAlarmScheduleCovers('fp', Number.NaN), false);
    invalidateNativeAlarmSchedule();
  });

  await check('checkpoint body: verbose top-level field cannot bust keepalive cap', () => {
    const body = serializeKeepaliveCheckpointBody({
      id: 's1', assignmentId: 'a1', note: 'x'.repeat(200_000),
      responses: [{ questionId: 'q1', studentAnswer: 'Hund', isCorrect: true, promptText: 'y'.repeat(1000) }]
    });
    assert.ok(new TextEncoder().encode(body).length <= MAX_KEEPALIVE_PAYLOAD_BYTES);
    assert.equal(JSON.parse(body).responses[0].studentAnswer, 'Hund');
  });

  console.log(`\n${passed} checks passed`);
};

void main();
