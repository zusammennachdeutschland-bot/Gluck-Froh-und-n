import assert from 'node:assert/strict';
import {
  diagFlipClear,
  diagFlipGetLines,
  diagFlipLog,
  diagFlipMergeDecisions,
  diagFlipRefAssign,
  diagFlipScanDuplicates,
  diagFlipShortId,
  diagFlipStorageOp
} from '../utils/diagFlipLog';
import { detectLostLessonSave } from '../utils/lessonUtils';

// DIAG-FLIP (temporary) — diagnostic logging for the lesson flip-back bug
// (2026-12-08). Abdo is on Build #854 (L-D1/L-D2/L-D3 dedup fix live) and
// the problem is STILL the same, so the twin is lost by something that is
// NOT same-id dedup and NOT caught by the L-D3 guard. This build only
// OBSERVES: every [diag-flip] line goes to console + a 300-line ring
// buffer Abdo exports from Settings → About & Version.
// These tests pin the helpers only: buffer cap + prefix, the one-time
// startup duplicate scan, ref-assignment drop detection, storage-op drop
// detection, merge-decision logging, robustness on junk input, and that
// the detectLostLessonSave wiring the L-D3 guard relies on still behaves.
// They do NOT test the save path itself — that is covered by
// lessonSaveDedupGuard.test.ts (T1a/T1b/T2/T3/T4).

console.log('--- Running Diag Flip Log Tests (temporary diagnostic build) ---');

function lesson(over: Record<string, unknown>): any {
  return {
    id: 'l_test_1',
    date: '2026-12-08',
    time: '15:00',
    status: 'scheduled',
    groupName: 'Hamza Ahmed',
    ...over
  };
}

function todayKey(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// D1. Buffer: [diag-flip] +Nms prefix, capped at 300 lines (oldest dropped).
diagFlipClear();
diagFlipLog('hello');
let lines = diagFlipGetLines();
assert.equal(lines.length, 1);
assert.match(lines[0], /^\[diag-flip\] \+\d+ms hello$/);
for (let i = 0; i < 305; i++) diagFlipLog(`line-${i}`);
lines = diagFlipGetLines();
assert.equal(lines.length, 300, 'ring buffer caps at 300 lines');
assert.ok(lines[0].endsWith('line-5'), 'oldest lines are dropped first');
assert.ok(lines[lines.length - 1].endsWith('line-304'));
console.log('D1. Ring buffer: prefix format + 300-line cap... ok');

// D2. Startup duplicate scan: finds dup ids with order + statuses, once only.
diagFlipClear();
const raw = [
  lesson({ id: 'l_dup', status: 'completed', report: { attendanceStatus: 'present' } }),
  lesson({ id: 'l_ok', status: 'scheduled' }),
  lesson({ id: 'l_dup', status: 'scheduled' }),
  lesson({ id: 'l_dup2', status: 'cancelled' }),
  lesson({ id: 'l_dup2', status: 'scheduled' })
];
diagFlipScanDuplicates(raw);
lines = diagFlipGetLines();
assert.equal(lines.length, 3, 'one line per dup id + one summary line');
assert.ok(lines.some((l) => l.includes('l_dup') && l.includes('[0]completed+report') && l.includes('[1]scheduled')));
assert.ok(lines.some((l) => l.includes('l_dup2') && l.includes('[0]cancelled') && l.includes('[1]scheduled')));
assert.ok(lines.some((l) => l.includes('SCAN startup') && l.includes('n=5') && l.includes('dupIds=2')));
const beforeSecondScan = diagFlipGetLines().length;
diagFlipScanDuplicates(raw);
assert.equal(diagFlipGetLines().length, beforeSecondScan, 'scan runs once per launch');
console.log('D2. Startup duplicate scan: dup ids + order + statuses, once-only... ok');

// D2b. Clean list: no duplicates reported.
diagFlipClear();
diagFlipScanDuplicates([lesson({ id: 'a' }), lesson({ id: 'b' })]);
lines = diagFlipGetLines();
assert.equal(lines.length, 1);
assert.ok(lines[0].includes('dupIds=0') && lines[0].includes('no-duplicates'));
console.log('D2b. Startup duplicate scan: clean list reports no-duplicates... ok');

// D3. Ref-assign drop detection: completed -> missing and completed -> scheduled.
diagFlipClear();
const t = todayKey();
const completed = lesson({ id: 'l_today_1', date: t, status: 'completed' });
diagFlipRefAssign('storage:saveLessonReport', [completed, lesson({ id: 'l_today_2', date: t, status: 'scheduled', time: '16:00' })]);
lines = diagFlipGetLines();
assert.equal(lines.length, 1, 'first assignment logs only the summary line');
assert.ok(lines[0].includes('REF storage:saveLessonReport') && lines[0].includes('n=2'));
diagFlipRefAssign('lessons-effect', [lesson({ id: 'l_today_2', date: t, status: 'scheduled', time: '16:00' })]);
lines = diagFlipGetLines();
assert.ok(
  lines.some((l) => l.includes('DROP') && l.includes('was=completed') && l.includes('now=MISSING')),
  'completed lesson gone at the next assignment is a DROP'
);
diagFlipClear();
diagFlipRefAssign('storage:saveLessonReport', [completed]);
diagFlipRefAssign('lessons-effect', [lesson({ id: 'l_today_1', date: t, status: 'scheduled' })]);
lines = diagFlipGetLines();
assert.ok(
  lines.some((l) => l.includes('DROP') && l.includes('was=completed') && l.includes('now=scheduled')),
  'completed -> scheduled is a DROP'
);
console.log('D3. Ref-assign drop detection: completed -> missing/scheduled... ok');

// D4. Storage-op drop detection: downgrade, report loss, and the ok path.
diagFlipClear();
diagFlipStorageOp(
  'saveLessonReport',
  [lesson({ id: 'l_a', status: 'completed', report: { attendanceStatus: 'present' } }), lesson({ id: 'l_b', status: 'scheduled' })],
  [lesson({ id: 'l_a', status: 'scheduled', report: { attendanceStatus: 'present' } }), lesson({ id: 'l_b', status: 'scheduled' })]
);
lines = diagFlipGetLines();
assert.equal(lines.length, 1);
assert.ok(lines[0].includes('WRITE saveLessonReport') && lines[0].includes('DROPS') && lines[0].includes('completed->scheduled'));
diagFlipClear();
diagFlipStorageOp(
  'cancelLesson',
  [lesson({ id: 'l_a', status: 'completed', report: { attendanceStatus: 'present' } })],
  [lesson({ id: 'l_a', status: 'completed' })]
);
lines = diagFlipGetLines();
assert.ok(lines[0].includes('report-lost'), 'report dropped by the op is reported');
diagFlipClear();
diagFlipStorageOp('saveLessonReport', [lesson({ id: 'l_a', status: 'completed' })], [lesson({ id: 'l_a', status: 'completed' })]);
lines = diagFlipGetLines();
assert.ok(lines[0].includes(' ok'), 'unchanged op logs ok, no DROPS');
console.log('D4. Storage-op drop detection: downgrade + report-lost + ok... ok');

// D5. Merge decisions: incoming-newer downgrade is flagged; existing-newer is not.
// Hang hunt 2026-12-24: aggregated — a downgrade gets its detail line
// PLUS one summary line; a non-downgrade interesting merge gets only
// the summary (no per-lesson detail line).
diagFlipClear();
const ex = lesson({ id: 'l_m', status: 'completed', updatedAt: 1000, report: { attendanceStatus: 'present' } });
const incNewer = lesson({ id: 'l_m', status: 'scheduled', updatedAt: 2000 });
const mergedDowngraded = lesson({ id: 'l_m', status: 'scheduled', updatedAt: 2000 });
diagFlipMergeDecisions([ex], [incNewer], [mergedDowngraded], 'react_sync');
lines = diagFlipGetLines();
assert.equal(lines.length, 2, 'downgrade detail line + summary line');
assert.ok(lines[0].includes('MERGE react_sync') && lines[0].includes('branch=incoming-newer'));
assert.ok(lines[0].includes('ex=completed@1000') && lines[0].includes('inc=scheduled@2000'));
assert.ok(lines[0].includes('DOWNGRADE->scheduled'), 'incoming-newer downgrade is flagged');
assert.ok(lines[1].includes('MERGE react_sync summary interesting=1 downgrades=1'), 'summary counts the downgrade');
diagFlipClear();
const incOlder = lesson({ id: 'l_m', status: 'scheduled', updatedAt: 500 });
diagFlipMergeDecisions([ex], [incOlder], [ex], 'react_sync');
lines = diagFlipGetLines();
assert.equal(lines.length, 1, 'existing-newer: summary only, no detail line');
assert.ok(lines[0].includes('MERGE react_sync summary interesting=1 downgrades=0') && !lines[0].includes('DOWNGRADE'));
diagFlipClear();
diagFlipMergeDecisions(
  [lesson({ id: 'l_s', status: 'scheduled', updatedAt: 1000 })],
  [lesson({ id: 'l_s', status: 'scheduled', updatedAt: 1000 })],
  [lesson({ id: 'l_s', status: 'scheduled', updatedAt: 1000 })],
  'react_sync'
);
assert.equal(diagFlipGetLines().length, 0, 'scheduled-vs-scheduled merges stay silent');
console.log('D5. Merge decisions: branch + downgrade flag, silent on scheduled/scheduled... ok');

// D6. Robustness: junk input never throws (logging must never break the app).
diagFlipClear();
diagFlipRefAssign('storage:update', null as any);
diagFlipRefAssign('storage:update', undefined as any);
diagFlipStorageOp('x', null as any, undefined as any);
diagFlipMergeDecisions(null as any, undefined as any, null as any, 'react_sync');
diagFlipScanDuplicates(null as any);
diagFlipScanDuplicates([{ noId: true }] as any);
assert.equal(diagFlipShortId(undefined), '?');
assert.equal(diagFlipShortId(''), '?');
console.log('D6. Robustness: null/undefined/empty input never throws... ok');

// D7. L-D3 guard wiring the diag relies on still behaves.
assert.deepEqual(detectLostLessonSave([lesson({ id: 'l_g', status: 'completed', report: { attendanceStatus: 'present' } })], 'l_g'), []);
assert.deepEqual(detectLostLessonSave([lesson({ id: 'l_g', status: 'scheduled' })], 'l_g'), ['status:scheduled', 'report-missing']);
assert.deepEqual(detectLostLessonSave([], 'l_g'), ['lesson-missing']);
console.log('D7. detectLostLessonSave wiring (L-D3 guard input)... ok');

console.log('✅ All Diag Flip Log Tests Passed!');
