import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  normalizeBoodyTasks, parseBoodyTaskRequest, addBoodyTask,
  boodyBackgroundCheck, boodyTaskFinding, buildAssistantSnapshot,
  isBoodyQuietTime,
} from '../utils/aiAssistant';
import { briefingSpeakDecision } from '../services/boodyWakeBriefing';

/** Team 19 (2026-12-21) Boody background tasks / alerts / quiet hours. */

// 1. Corrupt stored ids [x, x-2-2, x] hung normalize forever (the
// dedupe suffix never advanced) — Boody froze on mount.
const deduped = normalizeBoodyTasks([
  { id: 'x', text: 'a' }, { id: 'x-2-2', text: 'b' }, { id: 'x', text: 'c' },
]);
assert.equal(new Set(deduped.map(t => t.id)).size, 3, 'task ids unique, no hang');

// 2. Absurd horizon: dueAt past sane range was dropped by
// addBoodyTask and the remind silently never surfaced.
const noon = new Date(2026, 11, 21, 12, 0);
assert.equal(parseBoodyTaskRequest('فكرني بعد 999999 يوم أكلم ولي الأمر', noon), null,
  'absurd horizon is not silently accepted as a never-firing remind');
// 3. Text that is only a phone number scrubs to a placeholder.
assert.equal(parseBoodyTaskRequest('فكرني 01012345678', noon), null,
  'placeholder-only task text rejected');
// 4. Model add_task remind/think without dueAt never surfaced.
const modelRemind = addBoodyTask([], { text: 'أكلم ولي الأمر', kind: 'remind' }, noon.getTime());
assert.ok(modelRemind.task.dueAt && modelRemind.task.dueAt > noon.getTime(),
  'remind without dueAt gets the bare-«فكرني» default');
const modelThink = addBoodyTask([], { text: 'فكرة حصة', kind: 'think', dueAt: 9e15 }, noon.getTime());
assert.ok(modelThink.task.dueAt && modelThink.task.dueAt < noon.getTime() + 2 * 86400e3,
  'think with insane dueAt defaults instead of never surfacing');

// 5. Quiet hours fail closed everywhere, incl. spoken briefing.
assert.equal(isBoodyQuietTime(new Date(NaN)), true);
assert.equal(briefingSpeakDecision({ now: new Date(NaN) }).speak, false,
  'invalid clock must not auto-speak the briefing');
assert.equal(briefingSpeakDecision({ now: new Date('2026-12-21T04:29:00Z') }).speak, false, '06:29 Cairo quiet');
assert.equal(briefingSpeakDecision({ now: new Date('2026-12-21T04:30:00Z') }).speak, true, '06:30 Cairo speaks');
assert.equal(briefingSpeakDecision({ now: new Date('2026-12-21T19:30:00Z') }).speak, false, '21:30 Cairo quiet');

// 6. Named-group recording finding past the missingLessons cap (8):
// Beta's 3 missing sat behind Alpha's 9 and read «مربوطة».
const lessons = Array.from({ length: 12 }, (_, i) => ({
  id: 'l' + i, groupId: i < 9 ? 'g1' : 'g2', groupName: i < 9 ? 'Alpha' : 'Beta',
  date: '2026-12-20', time: '10:00', status: 'completed', type: 'online', report: {},
}));
const snapRec = buildAssistantSnapshot(
  { lessons, groups: [{ id: 'g1', name: 'Alpha' }, { id: 'g2', name: 'Beta' }], students: [], payments: [] },
  new Date(2026, 11, 21, 10, 0));
const watch = (text: string) => ({ id: 't', text, kind: 'watch' as const, createdAt: 1, status: 'active' as const });
assert.ok(boodyTaskFinding(watch('تابع تسجيلات Beta'), snapRec)?.includes('3 حصة'),
  'named group past cap counts real missing recordings');
assert.ok(boodyTaskFinding(watch('تابع تسجيلات Alpha'), snapRec)?.includes('9 حصة'),
  'named group count is uncapped, not the 8 cap');

// 7. Named-student money finding past the duePayments cap (40) and
// uncapped due totals when no canonical cycles are supplied.
const payments = Array.from({ length: 45 }, (_, i) => ({
  id: 'p' + i, studentId: 's' + i, studentName: 'Stu' + i,
  amountDue: 100, amountPaid: 0, status: 'pending',
}));
const students = Array.from({ length: 45 }, (_, i) => ({ id: 's' + i, name: 'Stu' + i, groupId: 'g1' }));
const snapDue = buildAssistantSnapshot(
  { lessons: [], groups: [{ id: 'g1', name: 'Alpha' }], students, payments },
  new Date(2026, 11, 21, 10, 0));
assert.equal(snapDue.insights.dueCount, 45, 'due count uncapped');
assert.equal(snapDue.insights.dueTotal, 4500, 'due total uncapped');
assert.ok(boodyTaskFinding(watch('تابع فلوس Stu44'), snapDue)?.includes('100'),
  'named student past cap still shows real due, never false «مفيش مستحق»');

// 8. Overdue homework past the 30 cap, unsorted input: alert and
// finding quote the real count.
const homeworkAssignments = [
  ...Array.from({ length: 30 }, (_, i) => ({
    id: 'f' + i, title: 'future' + i, groupName: 'Alpha', dueDate: '2027-01-10',
    isActive: true, assignedStudents: ['s1'], submissions: {},
  })),
  ...Array.from({ length: 5 }, (_, i) => ({
    id: 'o' + i, title: 'overdue' + i, groupName: 'Alpha', dueDate: '2026-12-19',
    isActive: true, assignedStudents: ['s1'], submissions: {},
  })),
];
const snapHw = buildAssistantSnapshot(
  { lessons: [], groups: [{ id: 'g1', name: 'Alpha' }], students: [], payments: [], homeworkAssignments },
  new Date(2026, 11, 21, 10, 0));
assert.equal(snapHw.homeworkOverdueCount, 5);
assert.ok(boodyTaskFinding(watch('تابع الواجب'), snapHw)?.includes('5 واجب'),
  'homework finding uncapped');
const hwCheck = boodyBackgroundCheck(snapHw, [], { now: new Date('2026-12-21T08:00:00Z') });
assert.ok(hwCheck.fresh.some(a => a.key.startsWith('hw-overdue:5:')),
  'overdue homework alert quotes real count');

// 9. Pending confirmations: negative/fractional never alert.
for (const bad of [-1, 0.5, NaN]) {
  const r = boodyBackgroundCheck(snapHw, [], { now: new Date('2026-12-21T08:00:00Z'), pendingConfirmations: bad });
  assert.ok(!r.alerts.some(a => a.key.startsWith('pending:')), `pending ${bad} no alert`);
}
// 10. Invalid clock / corrupt snapshot: no crash, nothing advances.
const badClock = boodyBackgroundCheck(snapHw, [watch('تابع الواجب')],
  { now: new Date(NaN), seenKeys: ['k1'] });
assert.equal(badClock.quiet, true);
assert.equal(badClock.fresh.length, 0);
assert.deepEqual(badClock.seenKeys, ['k1']);
assert.equal(badClock.tasks[0].lastCheckedAt, undefined, 'no NaN lastCheckedAt persisted');
assert.doesNotThrow(() => boodyBackgroundCheck(null, null as any,
  { now: new Date('2026-12-21T08:00:00Z') }), 'corrupt snapshot/tasks do not crash bg pass');

// 11. View wiring (source pins): opening Boody/brief must not erase
// unread alerts before he reads them; no number badge on Boody;
// seen keys survive a failed localStorage write.
const view = readFileSync(new URL('../components/AiAssistantView.tsx', import.meta.url), 'utf8');
assert.ok(!view.includes('markBriefRead();setBgAlerts([]);setOpen(true)'),
  'opening Boody keeps alert text in the brief');
assert.ok(!view.includes('if(next){setBriefKept(true);markBriefRead();setBgAlerts([]);}'),
  'opening the brief keeps alert text');
assert.ok(view.includes('setBgAlertsRead(true)'), 'read state separate from erase');
assert.ok(!view.includes('badgeCount') && !view.includes('boody-badge-pulse'),
  'no number badge on Boody at all (Abdo 2026-12-26)');
assert.ok(view.includes('bgSeenRef'), 'in-memory seen keys survive storage-full write failure');
assert.ok(view.includes('Date.now()-bgLastRunRef.current<60000'),
  'visibility+focus+online triple-fire collapses to one check');

console.log('team19 boody background ok');
