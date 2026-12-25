/**
 * Slice A (2026-12-25, Gemini 1-5 + Muse 6,7) on hang7+school:
 *  - payments saveMergedData: queued on paymentSyncQueue, rollback
 *    guarded by identity, previous list captured inside the queue.
 *  - boodyClosedSummary refresher: maxWait cap (repeated changes
 *    cannot starve the idle refresh) + failure backoff retry.
 *  - AiAssistantView: mount build failure is stale from first paint;
 *    opening clears the UI stale mark (refresher stays stale so
 *    closing refreshes).
 *  - closed summary recordings window/order matches the open
 *    snapshot; frequent-absence line present while closed.
 *  - aiAssistant scrub: ?sid=&sk= homework secret links scrubbed;
 *    school/curriculum scrubbed in snapshot + local extraction.
 *
 * Run: tsx src/tests/sliceA20261225.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildBoodyClosedSummary, createClosedSummaryRefresher } from '../utils/boodyClosedSummary';
import { buildAssistantSnapshot, proactiveBriefing, scrubPortalUrls, sanitizeAssistantText } from '../utils/aiAssistant';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');

let passed = 0;
const check = (name: string, fn: () => void) => { fn(); passed += 1; console.log(`  ✓ ${name}`); };

// --- payments queue + guarded rollback (source contract) ---
check('saveMergedData payments queued, rollback identity-guarded', () => {
  const ctx = read('src/context/AppContext.tsx');
  const seg = ctx.slice(ctx.indexOf("case 'payments': {", ctx.indexOf('saveMergedData')));
  const body = seg.slice(0, seg.indexOf("case 'notifications'"));
  assert.ok(body.includes('const nextOp = paymentSyncQueue.then(async () => {'), 'runs on paymentSyncQueue');
  assert.ok(body.includes('paymentSyncQueue = nextOp.catch('), 'queue chain stays alive, caller rejects');
  assert.ok(body.includes("console.error('Cloud payments merge error:', err);"), 'reject path logged');
  assert.ok(body.includes('if (fullPaymentsRef.current === deduped) {'), 'rollback only if ref still ours');
  assert.ok(
    body.indexOf('const previousFullPayments = fullPaymentsRef.current;')
      > body.indexOf('paymentSyncQueue.then'),
    'previous list captured inside the queue, not at call time');
  assert.ok(!body.includes('fullPaymentsRef.current = previousFullPayments;\n            throw'),
    'old unguarded rollback gone');
});

// --- refresher maxWait + backoff ---
const fakeTimers = () => {
  const timers: { run: () => void; ms: number; cancelled: boolean }[] = [];
  const setTimer = (run: () => void, ms: number) => {
    const t = { run, ms, cancelled: false };
    timers.push(t);
    return () => { t.cancelled = true; };
  };
  return { timers, setTimer };
};

check('refresher maxWait: idle starvation capped, late idle is no-op', () => {
  let idleRun: (() => void) | null = null;
  let idleCancels = 0;
  const { timers, setTimer } = fakeTimers();
  let builds = 0;
  const refresher = createClosedSummaryRefresher({
    build: () => { builds += 1; return { n: builds }; },
    onValue: () => {},
    schedule: (run) => { idleRun = run; return () => { idleCancels += 1; }; },
    maxWaitMs: 2000,
    setTimer,
  });
  refresher.markStale();
  refresher.markStale(); // repeated changes must not push the deadline
  refresher.markStale();
  assert.equal(timers.length, 1, 'one maxWait timer armed');
  assert.equal(timers[0].ms, 2000);
  assert.equal(idleCancels, 0, 'idle slot never rescheduled');
  timers[0].run(); // maxWait fires first
  assert.equal(builds, 1, 'built at maxWait');
  assert.equal(refresher.isStale(), false);
  assert.equal(idleCancels, 1, 'idle slot cancelled after maxWait run');
  idleRun!(); // late idle fire
  assert.equal(builds, 1, 'late idle fire does not rebuild');
});

check('refresher backoff: failure retries 1s/2s/4s, callbacks after success', () => {
  let idleRun: (() => void) | null = null;
  const { timers, setTimer } = fakeTimers();
  let fail = true;
  let value: any = { total: 600 };
  const refresher = createClosedSummaryRefresher({
    build: () => { if (fail) throw new Error('boom'); return { total: 0 }; },
    onValue: (v: any) => { value = v; },
    schedule: (run) => { idleRun = run; return () => {}; },
    setTimer,
  });
  let bgRuns = 0;
  refresher.markStale(() => { bgRuns += 1; }, 'bg-check');
  idleRun!(); // build fails
  assert.equal(refresher.isStale(), true);
  assert.equal(value.total, 600, 'old value kept');
  assert.equal(bgRuns, 0, 'callback held during backoff');
  const retryDelays = () => timers.filter((t) => !t.cancelled).map((t) => t.ms);
  // timers: [maxWait 2000 (cancelled by run), retry 1000]
  assert.deepEqual(retryDelays(), [1000], 'first retry after 1s');
  timers[timers.length - 1].run(); // retry fails again
  assert.deepEqual(retryDelays(), [2000], 'second retry after 2s');
  timers[timers.length - 1].run();
  assert.deepEqual(retryDelays(), [4000], 'third retry after 4s');
  fail = false;
  timers[timers.length - 1].run();
  assert.equal(refresher.isStale(), false, 'recovered on retry');
  assert.equal(value.total, 0);
  assert.equal(bgRuns, 1, 'deferred callback ran once after recovery');
});

check('refresher backoff: new change expedites retry; cancel clears timers', () => {
  let idleRun: (() => void) | null = null;
  const { timers, setTimer } = fakeTimers();
  let fail = true;
  const refresher = createClosedSummaryRefresher({
    build: () => { if (fail) return null; return { ok: true }; },
    onValue: () => {},
    schedule: (run) => { idleRun = run; return () => {}; },
    setTimer,
  });
  refresher.markStale();
  idleRun!(); // fails, retry armed
  const retry = timers[timers.length - 1];
  assert.equal(retry.ms, 1000);
  fail = false;
  refresher.markStale(); // new data: do not wait out the backoff
  assert.equal(retry.cancelled, true, 'backoff timer cancelled on new change');
  idleRun!();
  assert.equal(refresher.isStale(), false);
  // Cancel clears the maxWait timer too.
  refresher.markStale();
  const armed = timers[timers.length - 1];
  refresher.cancel();
  assert.equal(armed.cancelled, true, 'maxWait cancelled on cancel()');
});

// --- AiAssistantView mount fail / stale clear (source contract) ---
check('AiAssistantView mount failure stale; open clears UI stale only', () => {
  const view = read('src/components/AiAssistantView.tsx');
  assert.ok(view.includes('useState(()=>closedSummary==null)'), 'mount failure stale from first paint');
  assert.ok(view.includes('if(closedSummary==null)closedRefresherRef.current.setStale(true);'),
    'refresher seeded stale on mount failure');
  assert.ok(view.includes('if(open){cancelClosedIdle();setClosedStale(false);'),
    'open clears UI stale mark');
  assert.ok(view.includes("closedRefresherRef.current?.setStale(true);setClosedStale(false);"),
    'dep change while open: refresher stale for close, UI not stale');
});

// --- closed summary recordings window + absent line ---
const baseApp = (lessons: any[]) => ({
  students: [
    { id: 's1', name: 'One', nameAr: 'واحد', groupId: 'g1', status: 'active', grade: 5 },
    { id: 's2', name: 'Two', groupId: 'g1', status: 'active', grade: 5 },
  ],
  groups: [{ id: 'g1', name: 'Group One', type: 'online', sessionCount: 4, startingSessionNumber: 1, pricePerSession: 150, studentIds: ['s1', 's2'] }],
  lessons, payments: [], todos: [], homeworkAssignments: [], notifications: [],
});

check('closed recordings window matches open snapshot (recent-40 first)', () => {
  // 45 past lessons: the 5 OLDEST are completed without recording,
  // the 40 newest are cancelled. Snapshot window (recent 40) sees no
  // completed lesson; the old closed filter saw all 5 missing.
  const lessons: any[] = [];
  for (let i = 0; i < 45; i++) {
    const date = `2026-${String(1 + Math.floor(i / 28)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}`;
    lessons.push({
      id: `l${i}`, date, time: '10:00', groupId: 'g1', type: 'online',
      status: i < 5 ? 'completed' : 'cancelled',
      report: { studentAttendance: { s1: 'present' } },
    });
  }
  const closed = buildBoodyClosedSummary(baseApp(lessons), '2026-12-24');
  const open = buildAssistantSnapshot({ ...baseApp(lessons), dueCycles: [] }, new Date('2026-12-24T10:00:00'));
  assert.deepEqual(closed.recordings, {
    recentCompleted: open.recordings.recentCompleted,
    withRecording: open.recordings.withRecording,
    missing: open.recordings.missing,
  }, 'closed recordings == open recordings');
  assert.equal(closed.recordings.missing.length, 0, 'old completed lessons outside window not counted');
});

check('closed summary carries frequent-absence line', () => {
  const lessons = [1, 2, 3].map((i) => ({
    id: `l${i}`, date: `2026-12-0${i}`, time: '10:00', groupId: 'g1', type: 'online',
    status: 'completed',
    report: { studentAttendance: { s1: 'absent', s2: 'present' }, recordingLink: 'https://grain.com/share/x' },
  }));
  const closed = buildBoodyClosedSummary(baseApp(lessons), '2026-12-24');
  assert.equal(closed.studentProfiles[0].attendance.absent, 3);
  assert.ok(proactiveBriefing(closed).some((l) => l.includes('غياب متكرر') && l.includes('واحد')),
    'absent line in closed briefing');
});

// --- aiAssistant sk/sid + school sanitize ---
check('scrub removes sid/sk homework secret links everywhere', () => {
  const url = 'https://example.com/homework?sid=student-123&sk=SECRETVALUE456';
  const scrubbed = scrubPortalUrls(`رابط الواجب ${url} خلاص`);
  assert.ok(!scrubbed.includes('SECRETVALUE456'), 'sk value scrubbed');
  assert.ok(!scrubbed.includes('student-123'), 'sid value scrubbed');
  assert.ok(scrubbed.includes('sk=[محجوب]') && scrubbed.includes('sid=[محجوب]'));
  assert.ok(!scrubPortalUrls('sk=SECRETVALUE456').includes('SECRETVALUE456'), 'bare sk= scrubbed');
  assert.ok(!scrubPortalUrls('sid: student-123').includes('student-123'), 'bare sid: scrubbed');
  assert.ok(!sanitizeAssistantText(`الرابط ${url}`).includes('SECRETVALUE456'),
    'assistant text never carries the secret');
  // Ordinary words containing sk/sid survive.
  assert.equal(scrubPortalUrls('ask the student'), 'ask the student');
});

check('snapshot school/curriculum scrubbed; local extraction cleaned', () => {
  const snap = buildAssistantSnapshot({
    students: [{ id: 's1', name: 'One', groupId: 'g1', status: 'active', school: 'مدرسة 01001234567', curriculumType: 'Dabei ?sk=SECRETVALUE456' }],
    groups: [{ id: 'g1', name: 'Group One' }], lessons: [], payments: [], dueCycles: [],
  }, new Date('2026-12-24T10:00:00'));
  assert.ok(!JSON.stringify(snap.students).includes('01001234567'), 'phone out of school');
  assert.ok(!JSON.stringify(snap).includes('SECRETVALUE456'), 'secret out of curriculum');
  const ai = read('src/utils/aiAssistant.ts');
  assert.ok(ai.includes('const school=cleanSchool(restIdx.map(i=>words[i]).join(\' \'));'),
    'local school value cleaned');
  assert.ok(ai.includes('const curriculumType=cleanCurriculumType(restIdx.map(i=>words[i]).join(\' \'));'),
    'local curriculum value cleaned');
});

console.log(`sliceA20261225: ${passed} passed`);
