import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  boodyLessonPaidOrCompleted, boodyDeleteBlocker, boodySplitHeldNavigation,
  executeParityAction, isDangerousBoodyAction,
} from '../utils/boodyParity';

/** Team17 (2026-12-21) Boody executor / confirmation / undo /
 * false-success: AppContext mutations silently no-op on missing /
 * archived / deleted / paid targets (deleteLesson even resolves with
 * the lesson list), so Boody claimed «نفذت» / «رجعت في» for work that
 * never happened. These tests pin the honest-failure guards. */

// --- paid/completed predicate mirrors AppContext isPaidOrCompletedLesson
assert.equal(boodyLessonPaidOrCompleted(null), false);
assert.equal(boodyLessonPaidOrCompleted({ status: 'scheduled', amountPaid: 0 }), false, '0 is never paid');
assert.equal(boodyLessonPaidOrCompleted({ status: 'completed', amountPaid: 0 }), true);
assert.equal(boodyLessonPaidOrCompleted({ status: 'scheduled', amountPaid: 150 }), true);
assert.equal(boodyLessonPaidOrCompleted({
  status: 'scheduled', amountPaid: 0,
  studentPayments: { s1: { paymentStatus: 'paid', amountPaid: 100 } },
}), true, 'per-student paid entry blocks delete');
assert.equal(boodyLessonPaidOrCompleted({
  status: 'scheduled', amountPaid: 0,
  report: { studentPayments: { s1: { status: 'paid', amount: 0 } } },
}), false, 'paid label with 0 amount is not paid');

// --- delete blockers
assert.ok(boodyDeleteBlocker('lesson', undefined), 'missing lesson blocked');
assert.ok(boodyDeleteBlocker('lesson', { id: 'l1', deleted: true }), 'deleted lesson blocked');
assert.ok(boodyDeleteBlocker('lesson', { id: 'l1', status: 'completed' }), 'completed lesson blocked');
assert.equal(boodyDeleteBlocker('lesson', { id: 'l1', status: 'scheduled', amountPaid: 0 }), null);
assert.ok(boodyDeleteBlocker('student', { id: 's1', status: 'archived' }), 'archived student delete is a silent no-op in AppContext');
assert.ok(boodyDeleteBlocker('student', { id: 's1', archived: true }), 'archived flag blocked');
assert.equal(boodyDeleteBlocker('student', { id: 's1', status: 'active' }), null);
assert.ok(boodyDeleteBlocker('group', undefined));
assert.equal(boodyDeleteBlocker('group', { id: 'g1', status: 'archived' }), null, 'archived group may still be deleted');
assert.ok(boodyDeleteBlocker('set', { id: 'x', deleted: true }));

// --- navigation held behind a danger card
const batch = [{ type: 'navigate' }, { type: 'add_todo' }, { type: 'open_student' }];
const [run, held] = boodySplitHeldNavigation(batch, true);
assert.deepEqual(run.map((a: any) => a.type), ['add_todo'], 'nav must not close chat ahead of the card');
assert.deepEqual(held.map((a: any) => a.type), ['navigate', 'open_student']);
const [runAll, heldNone] = boodySplitHeldNavigation(batch, false);
assert.equal(runAll.length, 3); assert.equal(heldNone.length, 0);

// --- parity executor honest failures (mock app, no side effects)
const teacherCmd = async () => ({ ok: true });
const rejects = async (a: any, app: any, why: string) => {
  await assert.rejects(() => executeParityAction(a, app, teacherCmd, [], '2026-12-21'), undefined, why);
};

await rejects({ op: 'bulk_delete_students', studentIds: ['s1'] },
  { students: [{ id: 's1', status: 'archived' }], deleteStudentsBulk: () => { throw new Error('must not run'); } },
  'bulk delete of only archived students must not claim success');
{
  const notes: string[] = []; let deleted: string[] = [];
  await executeParityAction({ op: 'bulk_delete_students', studentIds: ['s1', 's2'] },
    { students: [{ id: 's1', status: 'active' }, { id: 's2', status: 'archived' }],
      deleteStudentsBulk: (ids: string[]) => { deleted = ids; } }, teacherCmd, notes, '2026-12-21');
  assert.deepEqual(deleted, ['s1'], 'only live students deleted');
  assert.ok(notes.some(n => n.includes('1 من 2')), 'partial bulk delete said out loud');
}
await rejects({ op: 'cascade_delete_group', groupId: 'ghost' },
  { groups: [], cascadeDeleteGroup: async () => {} }, 'cascade on missing group fails honestly');
{
  let done = false;
  await executeParityAction({ op: 'cascade_delete_group', groupId: 'g1' },
    { groups: [{ id: 'g1' }], cascadeDeleteGroup: async () => { await new Promise(r => setTimeout(r, 5)); done = true; } },
    teacherCmd, [], '2026-12-21');
  assert.equal(done, true, 'cascade is awaited before success is claimed');
}
await rejects({ op: 'delete_future_group_lessons', groupId: 'quick_group', date: '2026-12-22' },
  { groups: [{ id: 'quick_group' }], lessons: [], deleteFutureGroupLessons: async () => {} },
  'quick_group future-delete refused');
{
  const notes: string[] = [];
  await executeParityAction({ op: 'delete_future_group_lessons', groupId: 'g1', date: '2026-12-22' },
    { groups: [{ id: 'g1' }],
      lessons: [
        { id: 'l1', groupId: 'g1', date: '2026-12-23', status: 'scheduled', amountPaid: 0 },
        { id: 'l2', groupId: 'g1', date: '2026-12-24', status: 'completed', amountPaid: 150 },
      ],
      deleteFutureGroupLessons: async () => {} }, teacherCmd, notes, '2026-12-21');
  assert.ok(notes.some(n => n.includes('فضل 1')), 'kept paid/completed lessons disclosed');
}
await rejects({ op: 'permanent_delete', itemType: 'student', itemId: 's1' },
  { recentlyDeleted: { students: [] }, permanentlyDeleteItem: () => {} }, 'permanent delete outside trash fails');
await rejects({ op: 'clear_trash' },
  { recentlyDeleted: { students: [], groups: [] }, clearRecentlyDeleted: () => {} }, 'clearing empty trash fails');
await rejects({ op: 'add_quick_lesson', name: 'X', date: '2026-12-22', time: '10:00' },
  { addQuickLesson: () => undefined }, 'quick lesson without created id fails');
await rejects({ op: 'toggle_student_payment', studentId: 'ghost' },
  { students: [], toggleStudentPaymentStatus: () => {} }, 'payment toggle on ghost fails');
await rejects({ op: 'update_lesson_payment', lessonId: 'ghost', status: 'paid' },
  { lessons: [], updateLessonPaymentStatus: () => {} }, 'lesson payment on ghost fails');
await rejects({ op: 'generate_group_lessons', groupId: 'g1' },
  { groups: [{ id: 'g1', status: 'archived', scheduleDays: [] }], generateGroupScheduleLessons: async () => {} },
  'archived group generates nothing and must say so');
await rejects({ op: 'hod_delete_visit', visitId: 'ghost' },
  { hodVisits: [], setHodVisits: () => {} }, 'hod delete of missing record fails');
await rejects({ op: 'sync_op', syncOp: 'unpair', peerId: 'p1' },
  {}, 'unpair without the app seam fails instead of claiming success');
await rejects({ op: 'cancel_scheduled_notifications' },
  {}, 'cancel-all notifications without the seam fails');

// --- danger classification unchanged for money/delete/unknown
assert.equal(isDangerousBoodyAction({ type: 'delete_lesson' }), true);
assert.equal(isDangerousBoodyAction({ type: 'record_payment' }), true);
assert.equal(isDangerousBoodyAction({ type: 'app_command', op: 'cascade_delete_group' }), true);
assert.equal(isDangerousBoodyAction(null), true, 'unknown fails closed');

// --- view wiring: guards + honest undo + held navigation
const view = readFileSync(new URL('../components/AiAssistantView.tsx', import.meta.url), 'utf8');
assert.ok(view.includes('boodyDeleteBlocker'), 'executor pre-checks delete targets');
assert.ok(view.includes('boodySplitHeldNavigation'), 'navigation held behind danger card');
assert.ok(view.includes("kind:'restore_set_item'"), 'delete_set undo restores from trash');
assert.ok(!/undoLast=\(\)=>\{/.test(view), 'undo is async/awaited, not fire-and-forget');
assert.ok(view.includes('التنفيذ لسه زي ما هو'), 'failed undo keeps the log entry and says so');
assert.ok(!view.includes("if(dl===false)throw new Error('الحصة دي ما اتمسحتش — ممكن تكون مدفوعة"),
  'dead dl===false paid-lesson check replaced by the pre-check blocker');

console.log('team17BoodyExecutor20261221: all assertions passed');
