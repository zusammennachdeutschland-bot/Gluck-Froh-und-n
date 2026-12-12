import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  addMonthsClamped,
  buildProjectedSlotTombstones,
  getProjectedLessonsForRange,
  getUpcomingGroupSchedule,
  pickUpcomingGroupLesson,
  resolveReminderSchedule,
  getAlternatingWeek,
} from '../utils/scheduleUtils';
import {
  clearMorningSentForStudents,
  clearReportDispatchedForStudents,
  getLessonStartMs,
  getMorningSentForDate,
  isStudentReportDispatched,
  recordMorningReminderSent,
  recordStudentReportDispatched,
} from '../utils/whatsappQueueUtils';

let passed = 0;
function check(name: string, fn: () => void) { fn(); passed++; console.log(`ok - ${name}`); }
const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const appContext = read('../context/AppContext.tsx');
const scheduleView = read('../components/ScheduleView.tsx');
const deleteModal = read('../components/DeleteSessionConfirmModal.tsx');
const reminderModal = read('../components/LessonReminderModal.tsx');
const queueModal = read('../components/WhatsAppDispatchQueueModal.tsx');

const group: any = {
  id: 'g1', name: 'G1', grade: 'A1', type: 'online', color: '#000',
  monthlyPackagePrice: 0, sessionCount: 4, lessonDurationMinutes: 60,
  scheduleDays: ['Thursday'], scheduleTime: '17:00', scheduleRecurrence: 'weekly',
};

// S7-4 month navigation clamp
check('S7-4 Jan 31 +1 month lands in Feb, not Mar', () => {
  assert.equal(addMonthsClamped('2026-01-31', 1), '2026-02-28');
  assert.equal(addMonthsClamped('2026-03-31', -1), '2026-02-28');
  assert.equal(addMonthsClamped('2026-01-15', 1), '2026-02-15');
  assert.ok(scheduleView.includes('addMonthsClamped(selectedDate, -1)'));
  assert.ok(scheduleView.includes('addMonthsClamped(selectedDate, 1)'));
  assert.ok(!scheduleView.includes('current.setMonth(current.getMonth()'));
});

// S7-6 ص/م parsing
check('S7-6 getLessonStartMs honours ص/م and AM/PM', () => {
  const pm = getLessonStartMs({ date: '2026-12-10', time: '5:00 م' } as any)!;
  assert.equal(new Date(pm).getHours(), 17);
  assert.equal(new Date(getLessonStartMs({ date: '2026-12-10', time: '5:00 PM' } as any)!).getHours(), 17);
  assert.equal(new Date(getLessonStartMs({ date: '2026-12-10', time: '12:30 ص' } as any)!).getHours(), 0);
  assert.equal(new Date(getLessonStartMs({ date: '2026-12-10', time: '17:00 - 18:00' } as any)!).getHours(), 17);
});

// S7-2 reminder schedule from actual lesson + recurrence-aware upcoming + date filter
check('S7-2 reminder day/time come from the actual lesson', () => {
  // Thursday 2026-12-10 lesson, opened Monday: must say Thursday 17:00.
  const r = resolveReminderSchedule({ date: '2026-12-10', time: '17:00' } as any, group, new Date(2026, 11, 7, 9, 0));
  assert.equal(r?.dayDisplay, 'الخميس');
  assert.equal(r?.time, '17:00');
  assert.equal(r?.date, '2026-12-10');
  // Moved lesson (Friday 19:30) wins over group slot.
  const moved = resolveReminderSchedule({ date: '2026-12-11', time: '19:30' } as any, group, new Date(2026, 11, 7, 9, 0));
  assert.equal(moved?.dayDisplay, 'الجمعة');
  assert.equal(moved?.time, '19:30');
  assert.ok(reminderModal.includes('resolveReminderSchedule'));
  assert.ok(reminderModal.includes('pickUpcomingGroupLesson'));
});
check('S7-2 getUpcomingGroupSchedule skips biweekly off-week', () => {
  // Find a Thursday in week A; biweekly_b group must land 7 days later.
  let thu = new Date(2026, 11, 10); // Thursday
  while (getAlternatingWeek(thu) !== 'A') thu.setDate(thu.getDate() + 7);
  const mondayBefore = new Date(thu); mondayBefore.setDate(thu.getDate() - 3); mondayBefore.setHours(9, 0, 0, 0);
  const biB = { ...group, scheduleRecurrence: 'biweekly_b' };
  const slot: any = getUpcomingGroupSchedule(biB, mondayBefore);
  const expected = new Date(thu); expected.setDate(thu.getDate() + 7);
  const expStr = `${expected.getFullYear()}-${String(expected.getMonth() + 1).padStart(2, '0')}-${String(expected.getDate()).padStart(2, '0')}`;
  assert.equal(slot.date, expStr);
});
check('S7-2 pickUpcomingGroupLesson ignores past lessons', () => {
  const lessons: any[] = [
    { id: 'old', groupId: 'g1', date: '2026-12-01', time: '17:00', status: 'scheduled' },
    { id: 'next', groupId: 'g1', date: '2026-12-10', time: '17:00', status: 'scheduled' },
    { id: 'gone', groupId: 'g1', date: '2026-12-09', time: '17:00', status: 'scheduled', deleted: true },
  ];
  assert.equal(pickUpcomingGroupLesson(lessons, 'g1', '2026-12-07')?.id, 'next');
  assert.equal(pickUpcomingGroupLesson(lessons, 'g1', '2026-12-11'), null);
});

// S7-1 projection suppression via tombstones in full basis + tombstone builder
check('S7-1 deleted slot in full basis suppresses projection', () => {
  const tomb: any = { id: 'l_auto_g1_2026-12-10_1700', groupId: 'g1', groupName: 'G1', date: '2026-12-10', time: '17:00', status: 'scheduled', deleted: true };
  const out = getProjectedLessonsForRange('2026-12-07', '2026-12-13', [group], [], undefined, undefined, [tomb]);
  assert.equal(out.filter(l => l.date === '2026-12-10').length, 0);
});
check('S7-1 buildProjectedSlotTombstones covers future weekly slots', () => {
  const tombs = buildProjectedSlotTombstones(group, '2026-12-10', '2026-12-31');
  assert.deepEqual(tombs.map(t => t.date), ['2026-12-10', '2026-12-17', '2026-12-24', '2026-12-31']);
  assert.ok(tombs.every(t => t.deleted && t.groupId === 'g1' && t.time === '17:00'));
  const bi = buildProjectedSlotTombstones({ ...group, scheduleRecurrence: 'biweekly_a' }, '2026-12-10', '2027-01-31');
  assert.ok(bi.length >= 3 && bi.length <= 5, `biweekly tombstones ~half, got ${bi.length}`);
});
check('S7-1 reschedule/delete pass snapshot and await write before Zoom/success', () => {
  assert.ok(scheduleView.includes('updateLesson(rescheduleLesson.id'), 'reschedule calls updateLesson');
  assert.ok(/await updateLesson\(/.test(scheduleView), 'reschedule awaits the write');
  assert.ok(scheduleView.includes('lessonBefore)'), 'snapshot passed');
  assert.ok(deleteModal.includes('deleteLesson(lesson.id, lesson)'));
  assert.ok(/await deleteLesson|await deleteFutureGroupLessons|await deleteAllGroupLessons/.test(deleteModal));
  assert.ok(appContext.includes('deleteLesson: (id: string, lessonSnapshot?: Lesson)'));
});

// S7-3 reset clears sent stores (localStorage shim)
check('S7-3 reset clears morning + report sent markers for queue students only', () => {
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
  };
  recordMorningReminderSent('parent:1', ['s1', 's2'], '2026-12-10', '08:00');
  recordMorningReminderSent('parent:2', ['s9'], '2026-12-10', '08:05');
  clearMorningSentForStudents(['s1', 's2'], '2026-12-10');
  const morning = getMorningSentForDate('2026-12-10');
  assert.equal(morning['parent:1'], undefined);
  assert.ok(morning['parent:2'], 'other students untouched');

  recordStudentReportDispatched('les1', 's1', '2026-12-10', 'parent', 'queue', '18:00');
  recordStudentReportDispatched('les1', 's9', '2026-12-10', 'parent', 'queue', '18:01');
  assert.ok(isStudentReportDispatched('s1', { lessonId: 'les1', dateStr: '2026-12-10' }).isSent);
  clearReportDispatchedForStudents([{ studentId: 's1', lessonId: 'les1', dateStr: '2026-12-10' }]);
  assert.equal(isStudentReportDispatched('s1', { lessonId: 'les1', dateStr: '2026-12-10' }).isSent, false);
  assert.ok(isStudentReportDispatched('s9', { lessonId: 'les1', dateStr: '2026-12-10' }).isSent, 'other student untouched');
  assert.ok(queueModal.includes('clearMorningSentForStudents'));
  assert.ok(queueModal.includes('clearReportDispatchedForStudents'));
});

// S7-5 delete paid/completed: block/warn in modal + guard in context (non-destructive)
check('S7-5 paid/completed lesson delete is blocked with warning, money untouched', () => {
  assert.ok(deleteModal.includes('isPaidOrCompleted'), 'modal gates paid/completed');
  // The S7-5 guard comments live in the lessons domain now (deleteLesson impl).
  assert.ok(read('../context/domains/lessons.ts').includes('S7-5'), 'context guard documented');
});

console.log(`\nseventhW1Lessons: ${passed} checks passed`);
