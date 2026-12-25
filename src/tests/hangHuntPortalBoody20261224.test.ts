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
import { buildBoodyClosedSummary, createClosedSummaryRefresher } from '../utils/boodyClosedSummary';
import { selectDuePaymentCycles } from '../utils/duePaymentCyclesSelector';
import { proactiveBriefing, boodyBackgroundCheck } from '../utils/aiAssistant';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppContext } from '../context/AppContext';
import { AiAssistantView } from '../components/AiAssistantView';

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
  assert.ok(pub.includes('for (const id of missingIds) sharedCache.set(id, null)'), 'known misses cached for the pass');
  assert.ok(!pub.includes('sharedCache.set(id, batch.get(id) ?? null)'), 'Cue5: failures never cached as null');
});

check('Boody snapshot builds only open/ask/execute; closed reads closed summary', () => {
  const view = read('src/components/AiAssistantView.tsx');
  // No snapshot build at mount / while closed: placeholder only.
  assert.ok(view.includes("useState<any>(()=>({today:localDate(new Date())}))"), 'snapshot placeholder at mount');
  assert.ok(!view.includes('useState<any>(()=>buildSnapRef.current())'), 'no snapshot build in initializer');
  assert.ok(!view.includes('gatedDueCycles'), 'dues are not tied to open (hang4 zeroing)');
  assert.ok(!view.includes('const dueCycles=useMemo'), 'dead dueCycles useMemo removed (double rebuild)');
  // Closed changes: mark stale (previous summary stays, visible
  // updating indicator), idle refresh via the refresher controller.
  assert.ok(view.includes('snapshotStaleRef.current=true;\n  scheduleClosedIdle();'), 'closed changes mark stale');
  assert.ok(view.includes('createClosedSummaryRefresher({'), 'view uses the refresher controller');
  assert.ok(view.includes('const [closedStale,setClosedStale]=useState(()=>closedSummary==null);'), 'stale mirrored into state, mount failure stale from first paint');
  assert.ok(view.includes("{closedStale&&<span aria-hidden=\"true\" title=\"الأرقام بتتحدث\""), 'visible updating indicator');
  assert.ok(view.includes("closedStale?'، الأرقام بتتحدث':''"), 'aria-label marks updating');
  assert.ok(!view.includes('if(!openRef.current||!snapshotStaleRef.current)return'), 'idle callback not gated on open');
  // Open / ask build the snapshot; bg check closed defers to idle
  // summary refresh instead of building the snapshot or swallowing.
  assert.ok(view.includes('if(open){cancelClosedIdle();setClosedStale(false);snapshotStaleRef.current=false;setSnapshot(buildSnapRef.current());return;}'), 'open builds snapshot and clears the UI stale mark');
  assert.ok(view.includes('!snapshotStaleRef.current)?snapshot:buildSnap'), 'ask never acts on stale snapshot');
  assert.ok(view.includes("scheduleClosedIdle(()=>runBgCheckRef.current(force),'bg-check')"), 'closed bg check waits, keyed dedupe');
  assert.ok(view.includes('},[app.students,app.groups,app.lessons,app.payments,app.todos,app.homeworkAssignments,app.notifications]);'), 'closed deps narrowed');
  assert.ok(view.includes('Date.now()-lastBgCheckAtRef.current<3000'), 'tab-return bg checks coalesced');
  assert.ok(view.includes('const source=(open&&Array.isArray(snapshot?.upcomingLessons))?snapshot:closedSummary;'), 'briefing source split');
});

// One completed 4-lesson cycle at 150 = 600 due, nothing paid.
const dueApp = (paymentsIn: any[]) => ({
  students: [{ id: 's1', name: 'One', groupId: 'g1', status: 'active', grade: 5 }],
  groups: [{ id: 'g1', name: 'Group One', type: 'online', sessionCount: 4, startingSessionNumber: 1, pricePerSession: 150, studentIds: ['s1'] }],
  lessons: [0, 1, 2, 3].map((i) => ({
    id: `l${i}`, date: `2026-12-0${i + 1}`, time: '10:00', groupId: 'g1', type: 'online',
    status: 'completed', report: { studentAttendance: { s1: 'present' }, recordingLink: 'https://grain.com/share/x' },
  })),
  payments: paymentsIn, todos: [], homeworkAssignments: [], notifications: [],
});

check('closed summary dues are canonical, brief + bg alert carry them', () => {
  const s = buildBoodyClosedSummary(dueApp([]), '2026-12-24');
  assert.deepEqual(s.dueTotals, { count: 1, total: 600, biggest: { student: 'One', group: 'Group One', remaining: 600 } });
  assert.ok(proactiveBriefing(s).some((l) => l.includes('1 دفعة مستحقة بإجمالي 600')), 'due line in closed briefing');
  const bg = boodyBackgroundCheck(s, [], { now: new Date('2026-12-24T10:00:00') });
  assert.ok(bg.alerts.some((a: any) => a.key === 'due:1:600'), 'due alert from closed summary');
});

check('closed summary follows input change (paid cycle -> zero, not stale)', () => {
  const paid = dueApp([{ id: 'p1', studentId: 's1', groupId: 'g1', status: 'paid', amountPaid: 600, amount: 600, paidDate: '2026-12-10', lessonIds: ['l0', 'l1', 'l2', 'l3'] }]);
  const s = buildBoodyClosedSummary(paid, '2026-12-24');
  assert.deepEqual(s.dueTotals, { count: 0, total: 0, biggest: null });
  assert.ok(!proactiveBriefing(s).some((l) => l.includes('دفعة مستحقة')), 'no due line once paid');
});

check('refresher lifecycle: stale keeps old value, idle updates, bg deferred', () => {
  // Fake idle scheduler: captures the run callback, test fires it.
  let pendingRun: (() => void) | null = null;
  let cancels = 0;
  const schedule = (run: () => void) => { pendingRun = run; return () => { cancels += 1; if (pendingRun === run) pendingRun = null; }; };
  let inputs = dueApp([]);
  let value: any = buildBoodyClosedSummary(inputs, '2026-12-24');
  const refresher = createClosedSummaryRefresher({
    build: () => buildBoodyClosedSummary(inputs, '2026-12-24'),
    onValue: (v: any) => { value = v; },
    schedule,
  });
  assert.equal(refresher.isStale(), false);
  assert.equal(value.dueTotals.total, 600);
  // Inputs change (cycle paid) while closed: stale marked, old value
  // stays on screen, background check deferred until refresh.
  inputs = dueApp([{ id: 'p1', studentId: 's1', groupId: 'g1', status: 'paid', amountPaid: 600, amount: 600, paidDate: '2026-12-10', lessonIds: ['l0', 'l1', 'l2', 'l3'] }]);
  let bgRuns = 0;
  refresher.markStale(() => { bgRuns += 1; });
  assert.equal(refresher.isStale(), true, 'stale flag on (indicator)');
  assert.equal(value.dueTotals.total, 600, 'old value kept, never zeroed early');
  assert.equal(bgRuns, 0, 'background check deferred');
  // A second change coalesces WITHOUT rescheduling (slice A maxWait):
  // the first idle slot stands, so repeated changes cannot starve it.
  refresher.markStale();
  assert.equal(cancels, 0, 'first schedule wins, no starvation reschedule');
  assert.ok(pendingRun, 'idle run scheduled');
  pendingRun!();
  assert.equal(refresher.isStale(), false, 'stale cleared after idle');
  assert.equal(value.dueTotals.total, 0, 'value updated after idle');
  assert.equal(bgRuns, 1, 'deferred background check ran once');
});

check('refresher failure: callbacks held keyed, no loop; cancel clears', () => {
  let pendingRun: (() => void) | null = null;
  const schedule = (run: () => void) => { pendingRun = run; return () => { if (pendingRun === run) pendingRun = null; }; };
  let fail = true;
  let value: any = { dueTotals: { total: 600 } };
  const refresher = createClosedSummaryRefresher({
    build: () => { if (fail) throw new Error('boom'); return { dueTotals: { total: 0 } }; },
    onValue: (v: any) => { value = v; },
    schedule,
  });
  let bgRuns = 0;
  refresher.markStale(() => { bgRuns += 1; }, 'bg-check');
  pendingRun!();
  assert.equal(refresher.isStale(), true, 'still stale after failed build');
  assert.equal(bgRuns, 0, 'callback not run on failure (no reschedule loop)');
  assert.equal(value.dueTotals.total, 600, 'old value kept on failure');
  // Re-registering the same key replaces, never piles up.
  refresher.markStale(() => { bgRuns += 1; }, 'bg-check');
  fail = false;
  pendingRun!();
  assert.equal(bgRuns, 1, 'deferred callback ran once after recovery');
  assert.equal(value.dueTotals.total, 0);
  // Cancel drops deferred callbacks.
  refresher.markStale(() => { bgRuns += 10; }, 'bg-check');
  refresher.cancel();
  assert.equal(pendingRun, null, 'pending idle cancelled');
  assert.equal(bgRuns, 1, 'cancelled callback never ran');
});

check('closed summary preserves selector identity cache for other callers', () => {
  const app = dueApp([]);
  const before = selectDuePaymentCycles(app.students as any, app.groups as any, app.lessons as any, app.payments as any);
  buildBoodyClosedSummary(app, '2026-12-24');
  const after = selectDuePaymentCycles(app.students as any, app.groups as any, app.lessons as any, app.payments as any);
  assert.equal(after, before, 'same cached array: summary did not evict the shared cache');
});

check('render AiAssistantView closed: badge shows due alert, paid inputs clear it', () => {
  (globalThis as any).localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  (globalThis as any).window = globalThis;
  const renderClosed = (paymentsIn: any[]) => {
    const app: any = {
      ...dueApp(paymentsIn), financeAccounts: [], financeTransactions: [], lernstudioSets: [],
      certificates: [], recentlyDeleted: {}, financeRecurring: [], financeInstallments: [],
      schoolNotes: [], hodStudents: [], hodComplaints: [], hodActionPlans: [], hodVisits: [],
    };
    return renderToStaticMarkup(
      React.createElement(AppContext.Provider, { value: app }, React.createElement(AiAssistantView)));
  };
  // SSR render is the closed first paint (effects/idle do not run):
  // the badge must already carry the due briefing line, proving the
  // closed summary — not a snapshot build — feeds it.
  assert.ok(renderClosed([]).includes('aria-label="بودي، 1 تنبيه"'), 'closed badge counts due line');
  const paidHtml = renderClosed([{ id: 'p1', studentId: 's1', groupId: 'g1', status: 'paid', amountPaid: 600, amount: 600, paidDate: '2026-12-10', lessonIds: ['l0', 'l1', 'l2', 'l3'] }]);
  assert.ok(paidHtml.includes('aria-label="بودي"'), 'paid inputs clear closed badge');
});

console.log(`hangHuntPortalBoody20261224: ${passed} passed`);
