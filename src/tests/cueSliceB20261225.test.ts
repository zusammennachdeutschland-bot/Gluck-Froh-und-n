/**
 * Slice B Cue1-6 (2026-12-25): render/resume/backup/reminder/mirror
 * hang fixes.
 * 1. Deferred dues hook fixed (peek on selector cache) + used by
 *    BottomNav/DesktopSidebar/home cards; finance stays synchronous.
 * 2. resumeCoordinator preserves lastRunAt across unregister.
 * 3. Auto-backup idle-starts + defers the big stringify to idle.
 * 4. Lesson-reminder timers created once; data churn never resets
 *    them nor triggers an immediate check.
 * 5. Mirror pass cache never caches a failed read as null.
 * 6. Enriched-student identity reuse (AppContext rerender minimal).
 *
 * Run: tsx src/tests/cueSliceB20261225.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  peekCachedDuePaymentCycles,
  selectDuePaymentCycles,
} from '../utils/duePaymentCyclesSelector';
import { calculateDuePaymentCycles } from '../utils/paymentUtils';
import { createResumeCoordinator } from '../services/resumeCoordinator';
import { loadRecordingMirrorsDetailed } from '../shared/recordingMirrorCore';
import { reuseEnrichedStudent } from '../utils/enrichedStudentReuse';
import { scheduleIdle } from '../utils/idleSchedule';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');
let passed = 0;
const check = (name: string, fn: () => void | Promise<void>) => Promise.resolve()
  .then(fn)
  .then(() => { passed += 1; console.log(`  ✓ ${name}`); });

// --- Cue1: selector peek + deferred hook wiring -------------------
await check('Cue1 peek: null before compute, identical after, miss on fresh/length change', () => {
  const students: any[] = [{ id: 's1', name: 'One', groupId: 'g1', status: 'active' }];
  const groups: any[] = [{ id: 'g1', name: 'G1', sessionCount: 4, pricePerSession: 150, studentIds: ['s1'] }];
  const lessons: any[] = [0, 1, 2, 3].map((i) => ({
    id: `l${i}`, date: `2026-12-0${i + 1}`, time: '10:00', groupId: 'g1',
    status: 'completed', report: { studentAttendance: { s1: 'present' } },
  }));
  const payments: any[] = [];
  assert.equal(peekCachedDuePaymentCycles(students, groups, lessons, payments), null);
  const computed = selectDuePaymentCycles(students, groups, lessons, payments);
  assert.deepEqual(computed, calculateDuePaymentCycles(students, groups, lessons, payments));
  assert.equal(peekCachedDuePaymentCycles(students, groups, lessons, payments), computed);
  assert.equal(peekCachedDuePaymentCycles([...students], groups, lessons, payments), null);
  lessons.push({ id: 'lx', groupId: 'g1', date: '2026-12-09', status: 'completed' });
  assert.equal(peekCachedDuePaymentCycles(students, groups, lessons, payments), null,
    'in-place length change must miss');
});

await check('Cue1 hook fixed + nav/home cards deferred, finance synchronous', () => {
  const hook = read('src/hooks/useDuePaymentCycles.ts');
  assert.ok(hook.includes("from '../utils/duePaymentCyclesSelector'"), 'peek from selector');
  assert.ok(!hook.includes('peekCachedDuePaymentCycles,\n} from \'../utils/paymentUtils\''),
    'no broken paymentUtils peek import');
  assert.ok(hook.includes('scheduleIdle'), 'derives on idle');
  assert.ok(hook.includes('return cached ?? computed'), 'previous result stays on miss');
  for (const f of [
    'src/components/BottomNav.tsx',
    'src/components/desktop/DesktopSidebar.tsx',
    'src/components/PaymentAlertsCard.tsx',
    'src/components/SmartDailySummaryWidget.tsx',
  ]) {
    const src = read(f);
    assert.ok(src.includes('useDuePaymentCycles(students, groups, lessons, payments)'), `${f} deferred`);
    assert.ok(!src.includes('selectDuePaymentCycles(students'), `${f} no synchronous render compute`);
  }
  // Money surfaces keep the synchronous selector.
  assert.ok(read('src/components/finance/FinanceView.tsx').includes('selectDuePaymentCycles'),
    'finance stays synchronous');
});

// --- Cue2: resume lastRunAt across unregister ---------------------
await check('Cue2 resume throttle survives unregister/re-register', async () => {
  let now = 100000;
  const coordinator = createResumeCoordinator({
    scheduleIdle: (cb) => cb(),
    now: () => now,
    burstWindowMs: 0,
  });
  let runs = 0;
  const task = () => { runs += 1; };
  let unregister = coordinator.register('t', task, { minIntervalMs: 60000 });
  coordinator.notifyResume();
  await coordinator.whenIdle();
  assert.equal(runs, 1);
  unregister();
  now += 1000; // well inside the interval
  unregister = coordinator.register('t', task, { minIntervalMs: 60000 });
  coordinator.notifyResume();
  await coordinator.whenIdle();
  assert.equal(runs, 1, 're-registered task still throttled by preserved lastRunAt');
  now += 60000;
  coordinator.notifyResume();
  await coordinator.whenIdle();
  assert.equal(runs, 2, 'runs again after the interval');
  unregister();
});

// --- Cue3: backup idle --------------------------------------------
await check('Cue3 auto-backup idle-starts and defers stringify; manual immediate', () => {
  const hook = read('src/hooks/useAutomatedDailyBackup.ts');
  assert.ok(hook.includes('scheduleIdle'), 'check idle-scheduled');
  assert.ok(hook.includes('deferStringifyToIdle: true'), 'auto path defers stringify');
  assert.ok(!hook.includes('setInterval(runAutomatedBackupCheck'), 'periodic tick idle-wrapped');
  const ctx = read('src/context/AppContext.tsx');
  assert.ok(ctx.includes('if (options?.deferStringifyToIdle) await waitForIdle(10000);'),
    'stringify deferred only on opt-in');
});

await check('Cue3 scheduleIdle uses idle callback and cancels', () => {
  const g = globalThis as any;
  const prevRic = g.requestIdleCallback;
  const prevCic = g.cancelIdleCallback;
  let scheduled: (() => void) | null = null;
  let cancelledId: number | null = null;
  g.requestIdleCallback = (cb: () => void) => { scheduled = cb; return 42; };
  g.cancelIdleCallback = (id: number) => { cancelledId = id; };
  try {
    let ran = 0;
    const cancel = scheduleIdle(() => { ran += 1; }, 5000);
    assert.equal(ran, 0, 'not immediate');
    cancel();
    assert.equal(cancelledId, 42);
    scheduleIdle(() => { ran += 1; });
    scheduled!();
    assert.equal(ran, 1);
  } finally {
    g.requestIdleCallback = prevRic;
    g.cancelIdleCallback = prevCic;
  }
});

// --- Cue4: lesson reminders timers once ---------------------------
await check('Cue4 lesson-reminder timers never reset on data churn', () => {
  const src = read('src/hooks/useLessonReminders.ts');
  assert.ok(src.includes('inputsRef.current = {'), 'latest inputs in ref');
  assert.ok(src.includes('} = inputsRef.current || {};'), 'check reads ref');
  assert.ok(/\}, \[\]\);/.test(src), 'timer effect has empty deps');
  assert.ok(!src.includes('}, [lessons, profile, notificationSettings'),
    'data identity no longer an effect dep');
  assert.ok(src.includes('setInterval(checkReminders, 30 * 1000)'), '30s tick kept');
});

// --- Cue5: mirror failure not cached ------------------------------
await check('Cue5 detailed loader separates failed from missing', async () => {
  const readDoc = async (id: string) => {
    if (id === 'boom') throw new Error('network');
    if (id === 'absent') return null;
    return { youtubeUrl: 'https://youtu.be/abc123XYZ09', status: 'complete' };
  };
  const detailed = await loadRecordingMirrorsDetailed(['ok1', 'absent', 'boom'], readDoc as any);
  assert.deepEqual(detailed.failedIds, ['boom']);
  assert.deepEqual(detailed.missingIds, ['absent']);
  assert.ok(!detailed.mirrors.has('boom') && !detailed.mirrors.has('absent'));
  const pub = read('src/services/parentPortalSnapshotPublisher.ts');
  assert.ok(pub.includes('loadRecordingMirrorsDetailed(toLoad)'), 'publisher uses detailed');
  assert.ok(pub.includes('for (const id of missingIds) sharedCache.set(id, null)'),
    'only known misses cached as null');
  assert.ok(!pub.includes('sharedCache.set(id, batch.get(id) ?? null)'),
    'failed reads never cached as null');
});

// --- Cue6: enriched identity reuse --------------------------------
await check('Cue6 enriched student reused only when source+fields unchanged', () => {
  const cache = new Map();
  const st: any = { id: 's1', name: 'One' };
  const a = reuseEnrichedStudent(cache, st, 2, 4);
  assert.equal(reuseEnrichedStudent(cache, st, 2, 4), a, 'same identity reused');
  const b = reuseEnrichedStudent(cache, st, 3, 4);
  assert.notEqual(b, a, 'field change -> fresh object');
  assert.equal(b.packageProgress, 3);
  const st2: any = { id: 's1', name: 'One Renamed' };
  const c = reuseEnrichedStudent(cache, st2, 3, 4);
  assert.notEqual(c, b, 'source change -> fresh object');
  assert.equal(c.name, 'One Renamed');
  const ctx = read('src/context/AppContext.tsx');
  assert.ok(ctx.includes('reuseEnrichedStudent(enrichedStudentCacheRef.current'),
    'AppContext uses reuse');
  assert.ok(ctx.includes('enriched.every((st, i) => st === prev[i])'),
    'array identity preserved when nothing moved');
});

console.log(`\ncueSliceB20261225: ${passed} checks passed`);
