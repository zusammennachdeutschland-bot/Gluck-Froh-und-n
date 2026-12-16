/**
 * Fifth-pass W4 fixes (2026-12-07) — regression pins for P2, P10, P17, P19.
 *
 * What each pin does — and does NOT — prove:
 * - P2: a SOURCE pin. The race itself (queued addLesson write vs the
 *   synchronous saveLessonReport in the same tick) lives in AppContext's
 *   lessonSyncQueue and cannot be driven from a tsx test without the
 *   React context. The pin asserts the record_completed branch of
 *   StartLessonNowModal passes the just-created lesson as saveLessonReport's
 *   5th `lessonSnapshot` argument — the argument whose `!found` branch in
 *   AppContext's reportUpdater re-adds the lesson as completed.
 * - P10: a SOURCE pin (the end-session updateLesson call no longer carries
 *   `report: reportData`) plus a BEHAVIOUR pin on the conversion the choke
 *   point applies (convertPaidOnZeroEntriesToPending on the exact
 *   single-student pre-fill shape). Together they pin the stored report
 *   being the converted one; no pin renders LessonControlModal.
 * - P17: BEHAVIOUR pins on the pure pieces — collect / merge / restore /
 *   prune / backup sanitizer / prefix migration. The full AppContext
 *   round-trip (performBackup -> validate -> restore) is NOT tested here:
 *   AppContext is a React context and is not importable under tsx.
 * - P19: BEHAVIOUR pins on pickRecordingLinkFromMessageText.
 *
 * Run: ./node_modules/.bin/tsx src/tests/fifthPassW4.test.ts
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  collectDispatchedSentState,
  mergeDispatchedSentState,
  restoreDispatchedSentState,
  pruneStaleDispatchedSentState,
  isDispatchedSentKey
} from '../utils/whatsappQueueUtils.js';
import { convertPaidOnZeroEntriesToPending } from '../utils/paymentUtils.js';
import {
  pickRecordingLinkFromMessageText,
  isRecordingLinkUrl
} from '../utils/recordingLinkUtils.js';
import {
  storage,
  __setSimulatePrimaryDbForTests,
  __getSimulatedPrimaryDbValueForTests
} from '../services/storageService';
import { migrateFromLocalStorageToIndexedDB } from '../services/migrationService';
import { validateAndSanitizeBackupPayload } from '../utils/backupEngine';

console.log('--- Running Fifth-Pass W4 Fixes (P2 / P10 / P17 / P19) Unit Tests ---');

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

// ---------------------------------------------------------------------------
// In-memory localStorage mock (same shape as migrationService.test.ts).
// Installed before any test touches localStorage; whatsappQueueUtils and
// migrationService read localStorage only inside functions, so the
// hoisted imports above are safe.
// ---------------------------------------------------------------------------
const memoryLocalStorage = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (memoryLocalStorage.has(k) ? memoryLocalStorage.get(k)! : null),
  setItem: (k: string, v: string) => {
    memoryLocalStorage.set(k, String(v));
  },
  removeItem: (k: string) => {
    memoryLocalStorage.delete(k);
  },
  clear: () => {
    memoryLocalStorage.clear();
  },
  key: (i: number) => Array.from(memoryLocalStorage.keys())[i] ?? null,
  get length() {
    return memoryLocalStorage.size;
  }
};
(globalThis as any).window = globalThis;

const testDir = path.dirname(fileURLToPath(import.meta.url));
const readSrc = (rel: string): string =>
  fs.readFileSync(path.join(testDir, '..', rel), 'utf8');

// ===========================================================================
// P2 — StartLessonNowModal passes the just-created lesson as snapshot
// ===========================================================================
const startLessonNowSrc = readSrc('components/StartLessonNowModal.tsx');

check('P2.0: record_completed save passes addedLesson as the 5th (snapshot) argument', () => {
  const matches = startLessonNowSrc.match(/saveLessonReport\(addedLesson\.id,/g) || [];
  assert.equal(matches.length, 1, 'exactly one saveLessonReport call for the new lesson must exist');
  assert.ok(
    /saveLessonReport\(addedLesson\.id,\s*\{[\s\S]*?\},\s*undefined,\s*undefined,\s*addedLesson\)/.test(startLessonNowSrc),
    'the new-lesson save must pass (id, report, undefined, undefined, addedLesson) — the snapshot is what lets saveLessonReport find the lesson before the queued addLesson write lands'
  );
});

check('P2.1: the existing-lesson branch is untouched (lesson already in the ref)', () => {
  assert.ok(
    /saveLessonReport\(existingLesson\.id, \{/.test(startLessonNowSrc),
    'the existing-lesson save still exists with its two-argument call'
  );
});

// ===========================================================================
// P10 — LessonControlModal no longer overwrites the converted report
// ===========================================================================
const lessonControlSrc = readSrc('components/LessonControlModal.tsx');

check('P10.0: end-session updateLesson no longer passes report: reportData', () => {
  const saveIdx = lessonControlSrc.indexOf(
    'saveLessonReport(selectedLesson.id, reportData, cycleTotalSessions, currentSessionNumber, selectedLesson);'
  );
  assert.ok(saveIdx >= 0, 'the end-session saveLessonReport call must exist');
  const updateIdx = lessonControlSrc.indexOf('updateLesson(selectedLesson.id, {', saveIdx);
  assert.ok(updateIdx > saveIdx, 'an updateLesson call must follow the save');
  const updateEnd = lessonControlSrc.indexOf('}, selectedLesson);', updateIdx);
  assert.ok(updateEnd > updateIdx, 'the updateLesson call must close');
  const updateBlock = lessonControlSrc.slice(updateIdx, updateEnd);
  assert.ok(!updateBlock.includes('report:'), 'the second write must not carry a report field — it would overwrite saveLessonReport\'s converted report map with the raw one');
  assert.ok(updateBlock.includes("status: 'completed'"), 'the second write still marks the lesson completed');
  assert.ok(updateBlock.includes('paymentStatus: reportData.paymentStatus'), 'the second write still carries the top-level payment fields saveLessonReport wrote');
});

check('P10.1: the choke-point conversion fires on the exact single-student pre-fill shape', () => {
  // buildInitialStudentPayments writes { status: 'paid', amount: 0 } for
  // an offline lesson with a fee — no amountDue key on the entry.
  const { map, convertedIds } = convertPaidOnZeroEntriesToPending(
    { stu_1: { status: 'paid', amount: 0 } } as any,
    false
  );
  assert.deepEqual(convertedIds, ['stu_1']);
  assert.deepEqual(map, { stu_1: { status: 'pending', amount: 0 } });
});

check('P10.2: conversion leaves real payments and exempted lessons alone', () => {
  const paid = convertPaidOnZeroEntriesToPending(
    { stu_1: { status: 'paid', amount: 400 } } as any,
    false
  );
  assert.deepEqual(paid.convertedIds, []);
  assert.deepEqual(paid.map, { stu_1: { status: 'paid', amount: 400 } });
  const priced = convertPaidOnZeroEntriesToPending(
    { stu_1: { status: 'paid', amount: 0, amountDue: 400 } } as any,
    false
  );
  assert.deepEqual(priced.convertedIds, []);
  const exempted = convertPaidOnZeroEntriesToPending(
    { stu_1: { status: 'paid', amount: 0 } } as any,
    true
  );
  assert.deepEqual(exempted.convertedIds, []);
});

// ===========================================================================
// P19 — only recording-host URLs are harvested as the recording link
// ===========================================================================
check('P19.0: every recording host is accepted', () => {
  assert.equal(pickRecordingLinkFromMessageText('رابط التسجيل https://grain.co/share/abc'), 'https://grain.co/share/abc');
  assert.equal(pickRecordingLinkFromMessageText('https://app.grain.com/share/x'), 'https://app.grain.com/share/x');
  // Review12 #15: a Zoom JOIN link is not a recording — only /rec/ links harvest.
  assert.equal(pickRecordingLinkFromMessageText('https://us02web.zoom.us/j/123456'), undefined);
  assert.equal(pickRecordingLinkFromMessageText('https://us02web.zoom.us/rec/share/abc'), 'https://us02web.zoom.us/rec/share/abc');
  assert.equal(pickRecordingLinkFromMessageText('https://www.youtube.com/watch?v=xyz'), 'https://www.youtube.com/watch?v=xyz');
  assert.equal(pickRecordingLinkFromMessageText('https://youtu.be/xyz'), 'https://youtu.be/xyz');
  assert.equal(pickRecordingLinkFromMessageText('https://www.loom.com/share/xyz'), 'https://www.loom.com/share/xyz');
  assert.equal(pickRecordingLinkFromMessageText('https://vimeo.com/123456'), 'https://vimeo.com/123456');
});

check('P19.1: a material link first does not win — the recording link later in the text does', () => {
  assert.equal(
    pickRecordingLinkFromMessageText('الواجب https://learningapps.org/watch?v=1 والتسجيل https://youtu.be/abc'),
    'https://youtu.be/abc'
  );
});

check('P19.2: material / chat links are never harvested as a recording', () => {
  assert.equal(pickRecordingLinkFromMessageText('الواجب https://learningapps.org/watch?v=1'), undefined);
  assert.equal(pickRecordingLinkFromMessageText('ورقة العمل https://docs.google.com/document/d/xyz'), undefined);
  // P19 decision: drive.google is a material host, not a recording host.
  assert.equal(pickRecordingLinkFromMessageText('الملف https://drive.google.com/file/d/xyz/view'), undefined);
  assert.equal(pickRecordingLinkFromMessageText('راسلني https://wa.me/201001234567'), undefined);
  assert.equal(pickRecordingLinkFromMessageText('https://example.com/lesson.pdf'), undefined);
  assert.equal(pickRecordingLinkFromMessageText('لا يوجد رابط هنا'), undefined);
  assert.equal(pickRecordingLinkFromMessageText(undefined), undefined);
  assert.equal(pickRecordingLinkFromMessageText(''), undefined);
});

check('P19.3: hostname matching — lookalike hosts do not pass', () => {
  assert.equal(isRecordingLinkUrl('https://app.grain.co/share/x'), true);
  assert.equal(isRecordingLinkUrl('https://notgrain.co/share/x'), false);
  // Substring matching would have passed this; hostname matching must not.
  assert.equal(isRecordingLinkUrl('https://grain.co.evil.com/share/x'), false);
  assert.equal(isRecordingLinkUrl('https://fakeyoutube.com/watch?v=1'), false);
  assert.equal(isRecordingLinkUrl('not a url'), false);
});

// ===========================================================================
// P17 — dispatched / morning sent state: collect / merge / restore / prune
// ===========================================================================
const OLD_DATE = '2026-08-15';
const CUTOFF_DATE = '2026-09-08';
const RECENT_DATE = '2026-12-01';
// Local noon 2026-12-07 -> 90-day cutoff is local 2026-09-08.
const PRUNE_NOW = new Date(2026, 11, 7, 12, 0, 0);

const seedDispatched = (): void => {
  memoryLocalStorage.clear();
  memoryLocalStorage.set(
    `gluck_date_dispatched_${OLD_DATE}`,
    JSON.stringify({ 'stu_1|les_old': { time: '10:00', lessonId: 'les_old', dateStr: OLD_DATE, target: 'parent', source: 'queue', timestamp: 1000 } })
  );
  memoryLocalStorage.set(
    `gluck_date_dispatched_${RECENT_DATE}`,
    JSON.stringify({ 'stu_1|les_new': { time: '10:00', lessonId: 'les_new', dateStr: RECENT_DATE, target: 'parent', source: 'queue', timestamp: 2000 } })
  );
  memoryLocalStorage.set(
    `gluck_dispatched_student_stu_1_${OLD_DATE}`,
    JSON.stringify({ time: '10:00', lessonId: 'les_old', dateStr: OLD_DATE, target: 'parent', source: 'session_modal', timestamp: 1000 })
  );
  memoryLocalStorage.set(
    `gluck_morning_date_${OLD_DATE}`,
    JSON.stringify({ parent_1: { time: '08:00', studentIds: ['stu_1'], timestamp: 1000 } })
  );
  memoryLocalStorage.set(
    `gluck_payment_reminder_${OLD_DATE}`,
    JSON.stringify({ cyc_1: { time: '12:00', studentId: 'stu_1', timestamp: 1000 } })
  );
  memoryLocalStorage.set(
    'gluck_lesson_dispatched_les_mixed',
    JSON.stringify({
      stu_old: { time: '10:00', lessonId: 'les_mixed', dateStr: OLD_DATE, target: 'parent', source: 'queue', timestamp: 1000 },
      stu_new: { time: '10:00', lessonId: 'les_mixed', dateStr: RECENT_DATE, target: 'parent', source: 'queue', timestamp: 2000 },
      stu_nodate: { time: '10:00', lessonId: 'les_mixed', target: 'parent', source: 'queue' },
      stu_old_ts: { time: '10:00', lessonId: 'les_mixed', target: 'parent', source: 'queue', timestamp: new Date(2026, 7, 10, 10, 0, 0).getTime() }
    })
  );
  memoryLocalStorage.set(
    'gluck_queue_les_1',
    JSON.stringify({ sentStudentIds: ['stu_1'], skippedStudentIds: [], timestamps: { stu_1: '10:00' } })
  );
  memoryLocalStorage.set('dl_theme', 'dark');
};

check('P17.0: isDispatchedSentKey covers exactly the sent-state key space', () => {
  for (const prefix of [
    'gluck_dispatched_student_', 'gluck_date_dispatched_', 'gluck_lesson_dispatched_',
    'gluck_morning_date_', 'gluck_payment_reminder_', 'gluck_queue_'
  ]) {
    assert.equal(isDispatchedSentKey(`${prefix}x`), true, prefix);
  }
  assert.equal(isDispatchedSentKey('gluck_pending_dispatch_v1'), false);
  assert.equal(isDispatchedSentKey('dl_lessons'), false);
  assert.equal(isDispatchedSentKey(''), false);
});

check('P17.1: collect gathers only sent-state keys, verbatim', () => {
  seedDispatched();
  const collected = collectDispatchedSentState();
  assert.deepEqual(Object.keys(collected).sort(), [
    `gluck_date_dispatched_${OLD_DATE}`,
    `gluck_date_dispatched_${RECENT_DATE}`,
    `gluck_dispatched_student_stu_1_${OLD_DATE}`,
    'gluck_lesson_dispatched_les_mixed',
    `gluck_morning_date_${OLD_DATE}`,
    `gluck_payment_reminder_${OLD_DATE}`,
    'gluck_queue_les_1'
  ].sort());
  assert.equal(collected[`gluck_date_dispatched_${RECENT_DATE}`], memoryLocalStorage.get(`gluck_date_dispatched_${RECENT_DATE}`));
  assert.equal(('dl_theme' in collected), false);
});

check('P17.2: merge adds missing keys and never downgrades a newer local marker', () => {
  const current = {
    [`gluck_date_dispatched_${RECENT_DATE}`]: JSON.stringify({
      'stu_1|les_new': { time: '10:00', lessonId: 'les_new', dateStr: RECENT_DATE, target: 'parent', source: 'queue', timestamp: 2000 }
    }),
    [`gluck_dispatched_student_stu_1_${RECENT_DATE}`]: JSON.stringify({ time: '10:00', lessonId: 'les_new', dateStr: RECENT_DATE, target: 'parent', source: 'queue', timestamp: 2000 })
  };
  const incoming = {
    [`gluck_date_dispatched_${RECENT_DATE}`]: JSON.stringify({
      // Older duplicate of the same entry — local (newer) must win.
      'stu_1|les_new': { time: '09:00', lessonId: 'les_new', dateStr: RECENT_DATE, target: 'parent', source: 'queue', timestamp: 1000 },
      // Entry the local store lacks — must be added.
      'stu_2|les_new': { time: '09:30', lessonId: 'les_new', dateStr: RECENT_DATE, target: 'parent', source: 'queue', timestamp: 1500 }
    }),
    // Older single record — local (newer) must win.
    [`gluck_dispatched_student_stu_1_${RECENT_DATE}`]: JSON.stringify({ time: '09:00', lessonId: 'les_new', dateStr: RECENT_DATE, target: 'parent', source: 'queue', timestamp: 1000 }),
    // Wholly new key — must be added; malformed values must be skipped.
    [`gluck_morning_date_${OLD_DATE}`]: JSON.stringify({ parent_1: { time: '08:00', studentIds: ['stu_1'], timestamp: 1000 } }),
    'dl_theme': 'dark',
    [`gluck_date_dispatched_2026-01-01`]: 'not-json{'
  };
  const merged = mergeDispatchedSentState(incoming, current);
  const dateMap = JSON.parse(merged[`gluck_date_dispatched_${RECENT_DATE}`]);
  assert.equal(dateMap['stu_1|les_new'].timestamp, 2000, 'older incoming entry must not overwrite the newer local one');
  assert.equal(dateMap['stu_2|les_new'].timestamp, 1500, 'missing entry must be added');
  assert.equal(
    JSON.parse(merged[`gluck_dispatched_student_stu_1_${RECENT_DATE}`]).timestamp,
    2000,
    'older incoming single record must not overwrite the newer local one'
  );
  assert.ok(`gluck_morning_date_${OLD_DATE}` in merged, 'new key must be added');
  assert.equal('dl_theme' in merged, false, 'non-sent keys must never enter the merge');
  assert.equal(`gluck_date_dispatched_2026-01-01` in merged, false, 'unparseable incoming values must be skipped');
});

check('P17.3: merge unions queue progress instead of replacing it', () => {
  const merged = mergeDispatchedSentState(
    { gluck_queue_les_1: JSON.stringify({ sentStudentIds: ['stu_2'], skippedStudentIds: ['stu_3'], timestamps: { stu_2: '11:00' } }) },
    { gluck_queue_les_1: JSON.stringify({ sentStudentIds: ['stu_1'], skippedStudentIds: ['stu_3'], timestamps: { stu_1: '10:00' } }) }
  );
  const q = JSON.parse(merged.gluck_queue_les_1);
  assert.deepEqual(q.sentStudentIds.sort(), ['stu_1', 'stu_2']);
  assert.deepEqual(q.skippedStudentIds, ['stu_3'], 'skipped on both sides and sent on neither stays skipped');
  assert.deepEqual(q.timestamps, { stu_1: '10:00', stu_2: '11:00' });
});

check('P17.4: restore writes the merged markers and reports the written keys', () => {
  seedDispatched();
  const written = restoreDispatchedSentState({
    [`gluck_date_dispatched_${RECENT_DATE}`]: JSON.stringify({
      'stu_9|les_new': { time: '09:00', lessonId: 'les_new', dateStr: RECENT_DATE, target: 'parent', source: 'queue', timestamp: 3000 }
    })
  });
  assert.deepEqual(written, [`gluck_date_dispatched_${RECENT_DATE}`]);
  const after = JSON.parse(memoryLocalStorage.get(`gluck_date_dispatched_${RECENT_DATE}`)!);
  assert.equal(after['stu_1|les_new'].timestamp, 2000, 'pre-existing local entry survives the restore');
  assert.equal(after['stu_9|les_new'].timestamp, 3000, 'incoming entry is restored');
});

check('P17.5: prune drops per-date keys older than 90 days and keeps the rest', () => {
  seedDispatched();
  memoryLocalStorage.set(`gluck_date_dispatched_${CUTOFF_DATE}`, JSON.stringify({}));
  const result = pruneStaleDispatchedSentState(90, PRUNE_NOW);
  assert.ok(result.removedKeys.includes(`gluck_date_dispatched_${OLD_DATE}`), 'old date map removed');
  assert.ok(result.removedKeys.includes(`gluck_dispatched_student_stu_1_${OLD_DATE}`), 'old per-student key removed');
  assert.ok(result.removedKeys.includes(`gluck_morning_date_${OLD_DATE}`), 'old morning key removed');
  assert.ok(result.removedKeys.includes(`gluck_payment_reminder_${OLD_DATE}`), 'old payment-reminder key removed');
  assert.ok(!result.removedKeys.includes(`gluck_date_dispatched_${CUTOFF_DATE}`), 'key exactly on the cutoff is kept');
  assert.ok(!result.removedKeys.includes(`gluck_date_dispatched_${RECENT_DATE}`), 'recent key is kept');
  assert.ok(!result.removedKeys.includes('gluck_queue_les_1'), 'queue progress has no date and is never pruned');
  assert.ok(memoryLocalStorage.has('gluck_queue_les_1'), 'queue progress still present');
  const lessonMap = JSON.parse(memoryLocalStorage.get('gluck_lesson_dispatched_les_mixed')!);
  assert.deepEqual(Object.keys(lessonMap).sort(), ['stu_new', 'stu_nodate'].sort(), 'old dated + old timestamp-only entries pruned, recent + undatable kept');
  assert.ok(result.prunedEntries >= 2, 'pruned entries are counted');
});

check('P17.6: backup sanitizer keeps only valid sent-state entries', () => {
  const validation = validateAndSanitizeBackupPayload({
    version: '2.0.0',
    data: {
      groups: [],
      students: [],
      lessons: [],
      payments: [],
      notifications: [],
      dispatchedSentState: {
        [`gluck_date_dispatched_${RECENT_DATE}`]: JSON.stringify({ a: { timestamp: 1 } }),
        'dl_theme': 'dark',
        [`gluck_morning_date_${RECENT_DATE}`]: 42,
        [`gluck_queue_les_1`]: 'not-json{',
        [`gluck_date_dispatched_2026-01-01`]: JSON.stringify([1, 2, 3])
      }
    }
  });
  assert.equal(validation.isValid, true);
  assert.deepEqual(validation.data.dispatchedSentState, {
    [`gluck_date_dispatched_${RECENT_DATE}`]: JSON.stringify({ a: { timestamp: 1 } })
  });
});

// ===========================================================================
// P17 — migration copies dynamic sent-state keys into IndexedDB
// (runs last: it enables the simulated primary DB)
// ===========================================================================
async function runMigrationFast(): Promise<void> {
  let done = false;
  let error: unknown = null;
  const p = migrateFromLocalStorageToIndexedDB()
    .then(() => {
      done = true;
    })
    .catch((e) => {
      error = e;
      done = true;
    });
  while (!done) {
    await storage.flushPendingWrites();
    await new Promise((r) => setTimeout(r, 5));
  }
  await p;
  if (error) throw error;
}

async function runTests(): Promise<void> {
  __setSimulatePrimaryDbForTests(true);
  memoryLocalStorage.clear();
  const dateMapValue = { 'stu_1|les_new': { time: '10:00', lessonId: 'les_new', dateStr: RECENT_DATE, target: 'parent', source: 'queue', timestamp: 2000 } };
  memoryLocalStorage.set(`gluck_date_dispatched_${RECENT_DATE}`, JSON.stringify(dateMapValue));
  memoryLocalStorage.set('gluck_queue_les_9', JSON.stringify({ sentStudentIds: ['stu_1'], skippedStudentIds: [], timestamps: {} }));
  memoryLocalStorage.set('dl_theme', 'dark');

  await runMigrationFast();

  assert.deepEqual(
    __getSimulatedPrimaryDbValueForTests(`gluck_date_dispatched_${RECENT_DATE}`),
    dateMapValue,
    'P17.7: a dynamic per-date sent key migrates into IndexedDB'
  );
  assert.deepEqual(
    __getSimulatedPrimaryDbValueForTests('gluck_queue_les_9'),
    { sentStudentIds: ['stu_1'], skippedStudentIds: [], timestamps: {} },
    'P17.7: a dynamic queue-progress key migrates into IndexedDB'
  );
  assert.equal(
    await storage.getItem('dl_migrated_v2'),
    true,
    'P17.7: migration completes with the dynamic keys included'
  );
  console.log('  ✓ P17.7: migration copies dynamic sent-state keys into IndexedDB');
  passed += 1;

  __setSimulatePrimaryDbForTests(false);
  console.log(`✅ All Fifth-Pass W4 Fixes Unit Tests Passed (${passed} checks)!`);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
