/**
 * Hang hunt team 3/5 (2026-12-24): portal publish + Boody snapshot.
 *
 * Portal: the auto-pass used to recompute calculateDuePaymentCycles
 * per student behind a fresh [student] array (defeating the identity
 * cache) and re-normalize the discovered-recordings list per build.
 * The hook now computes both ONCE per pass and passes them in; the
 * snapshot must be byte-identical to the per-student path or the
 * content-hash dedupe flip-flops (P7). Group members also share one
 * mirror cache per pass, chunks yield a frame on a time budget, and
 * debounced/retry passes start in an idle slot (flush stays instant).
 *
 * Boody: the snapshot rebuilt synchronously on every change to ~30
 * collections even with the chat closed (resume sync burst = several
 * full builds on the tap path). Closed rebuilds now coalesce into
 * one idle rebuild; open/ask/bg-check force fresh.
 *
 * Run: tsx src/tests/hangHuntPortalBoody20261224.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildParentPortalSnapshotForStudent } from '../services/parentPortalSnapshotPublisher';
import { calculateDuePaymentCycles } from '../utils/paymentUtils';
import { hashParentPortalSnapshot } from '../shared/parentPortalService';
import { gatedDueCycles } from '../utils/duePaymentCyclesSelector';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');

let passed = 0;
const check = (name: string, fn: () => void) => { fn(); passed += 1; console.log(`  ✓ ${name}`); };

// --- Fixture: 3 groups (cycle / per-lesson / cycle), 6 students ---
const groups: any[] = [
  { id: 'g1', name: 'Group One', type: 'online', lessonType: 'online', sessionCount: 4, startingSessionNumber: 1, pricePerSession: 150, studentIds: ['s1', 's2'] },
  { id: 'g2', name: 'Group Two', type: 'online', lessonType: 'online', sessionCount: 1, startingSessionNumber: 1, pricePerSession: 200, studentIds: ['s3'] },
  { id: 'g3', name: 'Group Three', type: 'offline', lessonType: 'offline', sessionCount: 8, startingSessionNumber: 1, pricePerSession: 100, studentIds: ['s4', 's5', 's6'] },
];
const students: any[] = [
  { id: 's1', name: 'One', groupId: 'g1', status: 'active', grade: 5 },
  { id: 's2', name: 'Two', groupId: 'g1', status: 'active', grade: 5 },
  { id: 's3', name: 'Three', groupId: 'g2', status: 'active', grade: 6 },
  { id: 's4', name: 'Four', groupId: 'g3', status: 'active', grade: 7 },
  { id: 's5', name: 'Five', groupId: 'g3', status: 'archived', archived: true, grade: 7 },
  { id: 's6', name: 'Six', groupId: 'g3', status: 'active', grade: 7, paymentDueTiming: 'upfront' },
];
const lessons: any[] = [];
for (const g of groups) {
  const members = students.filter((s) => s.groupId === g.id);
  for (let i = 0; i < 10; i++) {
    const date = `2026-11-${String(2 + i * 3).padStart(2, '0')}`;
    const att: any = {}; const done: any = {}; const grade: any = {}; const perf: any = {};
    for (const m of members) {
      att[m.id] = i === 3 && m.id === 's2' ? 'absent' : 'present';
      done[m.id] = 'yes'; grade[m.id] = 9;
      perf[m.id] = { level: 'good', generatedFeedback: { parent: 'أحسنت' } };
    }
    lessons.push({
      id: `l_${g.id}_${i}`, date, time: '10:00', groupId: g.id,
      title: `${g.name} Lektion`, type: g.lessonType, status: 'completed',
      report: {
        studentAttendance: att, studentHomeworkDone: done,
        studentHomeworkGrade: grade, studentPerformance: perf,
        arabicHomeworkRequired: 'Seite 12', arabicTopicsExplained: 'Präteritum',
        recordingLink: 'https://grain.com/share/abc123',
      },
      grainMeta: { recordingId: `gr_${g.id}_${i}`, recordingUrl: 'https://grain.com/share/abc123' },
    });
  }
}
const payments: any[] = [
  { id: 'p1', studentId: 's1', groupId: 'g1', status: 'paid', amountPaid: 600, amount: 600, paidDate: '2026-11-20', lessonIds: ['l_g1_0', 'l_g1_1', 'l_g1_2', 'l_g1_3'] },
  { id: 'p2', studentId: 's2', groupId: 'g1', status: 'partial', amountPaid: 200, amount: 600, paidDate: '2026-11-21', lessonIds: [] },
  { id: 'p4', studentId: 's4', groupId: 'g3', status: 'paid', amountPaid: 800, amount: 800, paidDate: '2026-11-22', lessonIds: [] },
];

check('dues once-for-all filtered per student == dues per [student]', () => {
  const all = calculateDuePaymentCycles(students, groups, lessons, payments);
  for (const st of students) {
    const one = calculateDuePaymentCycles([st], groups, lessons, payments)
      .filter((c: any) => c.studentId === st.id);
    const mine = all.filter((c: any) => c.studentId === st.id);
    assert.deepEqual(mine, one, `dues differ for ${st.id}`);
  }
});

check('precomputed snapshot is identical (incl. hash) to per-student build', () => {
  const precomputed = {
    dueCycles: calculateDuePaymentCycles(students, groups, lessons, payments),
    discoveredRecordings: [] as any[],
  };
  for (const st of students) {
    const group = groups.find((g) => g.id === st.groupId);
    const plain = buildParentPortalSnapshotForStudent(
      st, group, lessons, groups, [], payments, new Map(), 'youtube', undefined, []);
    const fast = buildParentPortalSnapshotForStudent(
      st, group, lessons, groups, [], payments, new Map(), 'youtube', undefined, [], precomputed);
    const strip = (s: any) => ({ ...s, lastUpdatedAt: '' });
    assert.deepEqual(strip(fast), strip(plain), `snapshot differs for ${st.id}`);
    assert.equal(
      hashParentPortalSnapshot(fast as any),
      hashParentPortalSnapshot(plain as any),
      `hash differs for ${st.id} — dedupe would flip-flop`);
    // No portal token ever rides the built snapshot (hook stamps it
    // only on the publish copy, after this build).
    assert.ok(!JSON.stringify(fast).includes('portalToken'), `token leak for ${st.id}`);
  }
});

check('hook computes dues/discovered once, shares mirror cache, yields on budget', () => {
  const hook = read('src/hooks/useParentPortalSnapshotPublisher.ts');
  assert.ok(hook.includes('getPrecomputed()'), 'builder receives pass precomputed');
  assert.ok(hook.includes('calculateDuePaymentCycles(\n              s || []'), 'dues for whole roster once');
  assert.ok(hook.includes('sharedMirrorCache'), 'mirror cache shared across pass');
  assert.ok(hook.includes('performance.now() - lastYieldAt > 12'), 'frame yield on time budget');
  assert.ok(!hook.includes('await new Promise((resolve) => setTimeout(resolve, 0))'), 'no back-to-back timer chunks');
});

check('debounced/retry passes idle-start; pagehide flush stays immediate', () => {
  const hook = read('src/hooks/useParentPortalSnapshotPublisher.ts');
  assert.ok(hook.includes('void runPublishPass(true);'), 'background passes idle-first');
  const flush = hook.slice(hook.indexOf('const flushPendingPass'));
  assert.ok(flush.slice(0, 700).includes('void runPublishPass();'), 'flush does not idle-wait');
  assert.ok(flush.slice(0, 700).includes('idleWake'), 'flush wakes an idle-waiting pass instead of losing it');
});

check('mirror loader honours the shared pass cache incl. known misses', () => {
  const pub = read('src/services/parentPortalSnapshotPublisher.ts');
  assert.ok(pub.includes('sharedCache?: Map<string, RecordingMirror | null>'));
  assert.ok(pub.includes('batchIds.filter((id) => !sharedCache.has(id))'), 'only uncached ids are read');
  assert.ok(pub.includes('sharedCache.set(id, batch.get(id) ?? null)'), 'misses cached for the pass');
});

check('Boody snapshot is lazy when closed, forced fresh on ask/bg-check', () => {
  const view = read('src/components/AiAssistantView.tsx');
  assert.ok(!view.includes('const snapshot=useMemo(()=>buildSnapRef.current()'), 'no sync rebuild on every change');
  assert.ok(view.includes('requestIdleCallback'), 'closed rebuild coalesces to idle');
  assert.ok(view.includes('snapshotStaleRef.current=true'), 'closed changes only mark stale');
  assert.ok(view.includes('useMemo(()=>open?computeDueCycles():[]'), 'dueCycles not computed while closed');
  assert.ok(view.includes('if(open){snapshotStaleRef.current=false;setSnapshot(buildSnapRef.current());return;}'), 'open rebuilds immediately');
  assert.ok(view.includes('!snapshotStaleRef.current)?snapshot:buildSnap'), 'ask never acts on stale snapshot');
  assert.ok(view.includes('snapshotRef.current?.today!==localDate(new Date())'), 'bg check forces fresh');
});

check('runtime spy: zero computeDueCycles while closed, computes when open', () => {
  let calls = 0;
  const spy = () => { calls += 1; return [1, 2]; };
  assert.deepEqual(gatedDueCycles(false, spy), []);
  assert.deepEqual(gatedDueCycles(false, spy), []);
  assert.equal(calls, 0, 'closed must never compute');
  assert.deepEqual(gatedDueCycles(true, spy), [1, 2]);
  assert.equal(calls, 1);
  const view = read('src/components/AiAssistantView.tsx');
  assert.ok(view.includes('gatedDueCycles(openRef.current'), 'all computeDueCycles paths gated');
  assert.ok(!view.includes('dueCycles:computeDueCycles()') || view.includes('gatedDueCycles(openRef.current'), 'snapshot builder gated');
});

console.log(`hangHuntPortalBoody20261224: ${passed} passed`);
