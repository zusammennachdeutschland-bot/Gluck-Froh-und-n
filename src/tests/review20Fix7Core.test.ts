import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { executeTeacherCommand, todayLocalDateStr } from '../services/teacherCommandExecutors';
import {
  alignStudentRecurrenceForGroup,
  isDateMatchingGroupRecurrence,
  isStudentMatchingLessonWeek,
  projectStandingGroupSlotsForDate,
  syncStudentRecurrenceOnGroupFlip,
} from '../utils/scheduleUtils';
import { buildMovedStudentRecord } from '../utils/paymentUtils';
import {
  CERTIFICATE_BACKGROUND_MAX_RAW_BYTES,
  CERTIFICATE_BACKGROUND_MAX_STORED_BYTES,
  QR_IMAGE_MAX_BYTES,
  STUDENT_DOCUMENT_IMAGE_MAX_RAW_BYTES,
  dataUrlApproxBytes,
  isCertificateBackgroundFileSizeValid,
  isCertificateBackgroundStoredSizeValid,
  isQrImageFileSizeValid,
  isStudentDocumentImageRawSizeValid,
  scaledDimensions,
} from '../utils/fileImportGuards';
import { saveAIBackground, validateCertificateBackgroundFile } from '../utils/aiBackgroundUtils';
import { scanQrFromSource } from '../services/sync/qrCodeService';
import type { Group, Lesson, ScheduleRecurrence, Student } from '../types';
import type { TeacherCommandContext, TeacherCommandDoc } from '../shared/teacherCommands';

// Review20 pass7 core fixes (5):
// #1 14-day auto-generation (boot + updateGroup) cross-group overlap
//    guard, skip + honest surfacing, paid/report never deleted.
// #2 recurrence flip/move student-label propagation + stranded warn.
// #3 MCP overlap checks see projected standing slots (add/reschedule/
//    change_group_time), like the UI.
// #4 duration-extension overlap preflight (MCP edit_group refuses
//    atomically; UI updateGroup keeps old duration + warns).
// #5 file-import pre-read size gates: certificate background
//    cap+downscale+storage bound, student-doc image raw pre-cap,
//    QR decode bound; honest ar/en/de refusals.

console.log('--- Running Review20 Fix7 Core Tests ---');
let passed = 0;
async function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  await fn();
  passed++;
  process.stdout.write(`✓ ${name}\n`);
}
const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

function addDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00`);
  d.setDate(d.getDate() + days);
  return todayLocalDateStr(d);
}
function weekdayOf(dateStr: string): number {
  return new Date(`${dateStr}T00:00:00`).getDay();
}
function nextDate(weekday: number, recurrence: ScheduleRecurrence = 'weekly', minOffset = 0): string {
  let d = addDays(todayLocalDateStr(), minOffset);
  for (let i = 0; i < 90; i++) {
    if (weekdayOf(d) === weekday && isDateMatchingGroupRecurrence(recurrence, d)) return d;
    d = addDays(d, 1);
  }
  throw new Error('no date found');
}
const EN_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function makeGroup(partial: Partial<Group> & { id: string }): Group {
  return {
    name: 'Gruppe Eins',
    grade: 'Grade 6',
    type: 'online',
    monthlyPackagePrice: 1600,
    sessionCount: 4,
    scheduleDays: ['Monday'],
    schedules: [{ day: 'Monday', time: '15:00' }],
    scheduleTime: '15:00',
    scheduleDayTimes: { Monday: '15:00' },
    lessonDurationMinutes: 60,
    color: '#3366cc',
    ...partial,
  } as Group;
}
function makeLesson(partial: Partial<Lesson> & { id: string }): Lesson {
  return {
    groupId: 'g1',
    groupName: 'Gruppe Eins',
    title: 'حصة',
    date: todayLocalDateStr(),
    time: '15:00',
    durationMinutes: 60,
    type: 'online',
    grade: 'Grade 6',
    sessionNumber: 1,
    totalSessionsInPackage: 4,
    status: 'scheduled',
    paymentStatus: 'pending',
    amountDue: 400,
    amountPaid: 0,
    ...partial,
  } as Lesson;
}
function makeStudent(partial: Partial<Student> & { id: string }): Student {
  return {
    name: 'طالب',
    groupId: 'g1',
    grade: 'Grade 6',
    scheduleRecurrence: 'weekly',
    ...partial,
  } as Student;
}
function makeCmd(type: string, payload: Record<string, unknown>): TeacherCommandDoc {
  return {
    id: `cmd_${type}`,
    type,
    payload,
    status: 'pending',
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    createdBy: 'mcp',
    ownerUid: 'teacher1',
  } as unknown as TeacherCommandDoc;
}

interface Harness {
  ctx: TeacherCommandContext;
  groups: Group[];
  lessons: Lesson[];
  students: Student[];
  spies: { updateLesson: string[]; updateGroup: Array<{ id: string; updates: Partial<Group> }>; addLesson: number; moveStudent: string[]; generate: number };
}
function makeHarness(opts: { groups: Group[]; lessons?: Lesson[]; students?: Student[] }): Harness {
  const groups = opts.groups.map((g) => ({ ...g }));
  const lessons = (opts.lessons ?? []).map((l) => ({ ...l }));
  const students = (opts.students ?? []).map((s) => ({ ...s }));
  const spies: Harness['spies'] = { updateLesson: [], updateGroup: [], addLesson: 0, moveStudent: [], generate: 0 };
  const ctx = {
    students,
    groups,
    lessons,
    payments: [],
    getFullLessonsSnapshot: () => lessons,
    updateLesson: async (id: string, updates: Partial<Lesson>) => {
      spies.updateLesson.push(id);
      const l = lessons.find((x) => x.id === id);
      if (l) Object.assign(l, updates);
    },
    deleteLesson: async (id: string) => {
      const l = lessons.find((x) => x.id === id);
      if (l) l.deleted = true;
    },
    updateGroup: async (id: string, updates: Partial<Group>) => {
      spies.updateGroup.push({ id, updates });
      const g = groups.find((x) => x.id === id);
      if (g) Object.assign(g, updates);
    },
    generateGroupScheduleLessons: async () => { spies.generate++; },
    addLesson: (data: Partial<Lesson>) => {
      spies.addLesson++;
      const created = makeLesson({ id: `new_${spies.addLesson}`, ...data } as Partial<Lesson> & { id: string });
      lessons.push(created);
      return [created];
    },
    moveStudent: (studentId: string, newGroupId: string) => {
      spies.moveStudent.push(studentId);
      const idx = students.findIndex((s) => s.id === studentId);
      if (idx >= 0) {
        const oldGroup = groups.find((g) => g.id === students[idx].groupId);
        const newGroup = groups.find((g) => g.id === newGroupId);
        students[idx] = buildMovedStudentRecord(students[idx], oldGroup, newGroup, todayLocalDateStr());
      }
    },
    app: { teacherCommandServices: { getGroupWeeklySessions: () => [] } },
  } as unknown as TeacherCommandContext;
  return { ctx, groups, lessons, students, spies };
}

/* ---------------------------------------------------------- #3 projection */
await check('pass7 #3: standing-slot projection is recurrence-aware, suppresses explicit/cancelled slots, skips archived', () => {
  const weekly = makeGroup({ id: 'gw', name: 'Weekly', schedules: [{ day: 'Tuesday', time: '17:00' }], scheduleDays: ['Tuesday'], scheduleTime: '17:00', lessonDurationMinutes: 90 });
  const biweeklyB = makeGroup({ id: 'gb', name: 'BiB', scheduleRecurrence: 'biweekly_b', schedules: [{ day: 'Tuesday', time: '18:00' }], scheduleDays: ['Tuesday'], scheduleTime: '18:00' });
  const archived = makeGroup({ id: 'ga', name: 'Archived', status: 'archived', schedules: [{ day: 'Tuesday', time: '19:00' }], scheduleDays: ['Tuesday'], scheduleTime: '19:00' } as Partial<Group> & { id: string });
  const tueB = nextDate(2, 'biweekly_b', 30);
  const tueA = nextDate(2, 'biweekly_a', 30);

  const onB = projectStandingGroupSlotsForDate([weekly, biweeklyB, archived], tueB);
  assert.deepEqual(onB.map((l) => l.groupId).sort(), ['gb', 'gw']);
  assert.equal(onB.find((l) => l.groupId === 'gw')!.durationMinutes, 90, 'real group duration');
  assert.equal(onB.find((l) => l.groupId === 'gw')!.time, '17:00');

  const onA = projectStandingGroupSlotsForDate([weekly, biweeklyB], tueA);
  assert.deepEqual(onA.map((l) => l.groupId), ['gw'], 'biweekly_b does not project onto an A week');

  // Cancelled materialized slot that date = genuinely free.
  const cancelled = makeLesson({ id: 'c1', groupId: 'gw', date: tueB, time: '17:00', status: 'cancelled' });
  const afterCancel = projectStandingGroupSlotsForDate([weekly, biweeklyB], tueB, { explicitLessons: [cancelled] });
  assert.deepEqual(afterCancel.map((l) => l.groupId), ['gb']);

  // Scheduled materialized slot = no duplicate projection.
  const scheduled = makeLesson({ id: 's1', groupId: 'gw', date: tueB, time: '17:00' });
  const afterScheduled = projectStandingGroupSlotsForDate([weekly], tueB, { explicitLessons: [scheduled] });
  assert.equal(afterScheduled.length, 0);

  // Exclude-group (the probe's own group) never self-projects.
  assert.equal(projectStandingGroupSlotsForDate([weekly], tueB, { excludeGroupId: 'gw' }).length, 0);
  // Wrong weekday / invalid date project nothing.
  assert.equal(projectStandingGroupSlotsForDate([weekly], nextDate(3, 'weekly', 30)).length, 0);
  assert.equal(projectStandingGroupSlotsForDate([weekly], 'not-a-date').length, 0);
});

await check('pass7 #3: MCP add_lesson far out onto a standing slot refuses; opposite parity and cancelled slot allow', async () => {
  const farTueB = nextDate(2, 'biweekly_b', 120);
  const farTueA = nextDate(2, 'biweekly_a', 120);
  const mine = makeGroup({ id: 'g1', name: 'Mine', schedules: [{ day: 'Wednesday', time: '15:00' }], scheduleDays: ['Wednesday'] });
  const occupant = makeGroup({ id: 'g2', name: 'Occupant', scheduleRecurrence: 'biweekly_b', schedules: [{ day: 'Tuesday', time: '17:00' }], scheduleDays: ['Tuesday'], scheduleTime: '17:00' });

  const h1 = makeHarness({ groups: [mine, occupant] });
  const refused = await executeTeacherCommand(makeCmd('add_lesson', { groupId: 'g1', date: farTueB, time: '17:30' }), h1.ctx);
  assert.equal(refused.ok, false, refused.message);
  assert.ok(refused.message.includes('Occupant'), refused.message);
  assert.equal(h1.spies.addLesson, 0, 'nothing created');

  const h2 = makeHarness({ groups: [mine, occupant] });
  const allowedParity = await executeTeacherCommand(makeCmd('add_lesson', { groupId: 'g1', date: farTueA, time: '17:30' }), h2.ctx);
  assert.equal(allowedParity.ok, true, allowedParity.message);

  const cancelled = makeLesson({ id: 'c1', groupId: 'g2', groupName: 'Occupant', date: farTueB, time: '17:00', status: 'cancelled' });
  const h3 = makeHarness({ groups: [mine, occupant], lessons: [cancelled] });
  const allowedCancelled = await executeTeacherCommand(makeCmd('add_lesson', { groupId: 'g1', date: farTueB, time: '17:00' }), h3.ctx);
  assert.equal(allowedCancelled.ok, true, allowedCancelled.message);

  // Own group's projected slot far out is an exact duplicate.
  const h4 = makeHarness({ groups: [mine, occupant] });
  const ownWed = nextDate(3, 'weekly', 120);
  const dup = await executeTeacherCommand(makeCmd('add_lesson', { groupId: 'g1', date: ownWed, time: '15:00' }), h4.ctx);
  assert.equal(dup.ok, false, dup.message);
  assert.equal(h4.spies.addLesson, 0);
});

await check('pass7 #3: MCP reschedule far out onto a standing slot refuses; no-op reschedule of own standing lesson allows', async () => {
  const farTue = nextDate(2, 'weekly', 120);
  const mine = makeGroup({ id: 'g1', name: 'Mine' });
  const occupant = makeGroup({ id: 'g2', name: 'Occupant', schedules: [{ day: 'Tuesday', time: '17:00' }], scheduleDays: ['Tuesday'], scheduleTime: '17:00' });
  const lesson = makeLesson({ id: 'l1', date: nextDate(1, 'weekly', 7), time: '15:00' });
  const h1 = makeHarness({ groups: [mine, occupant], lessons: [lesson] });
  const refused = await executeTeacherCommand(makeCmd('reschedule_lesson', { lessonId: 'l1', newDate: farTue, newTime: '17:15' }), h1.ctx);
  assert.equal(refused.ok, false, refused.message);
  assert.ok(refused.message.includes('Occupant'), refused.message);
  assert.equal(h1.spies.updateLesson.length, 0, 'lesson not moved');

  // Own standing lesson rescheduled onto its own date/time: its
  // materialized row suppresses the projection, no self-conflict.
  const ownDate = nextDate(1, 'weekly', 7);
  const own = makeLesson({ id: 'l2', date: ownDate, time: '15:00' });
  const h2 = makeHarness({ groups: [mine, occupant], lessons: [own] });
  const noop = await executeTeacherCommand(makeCmd('reschedule_lesson', { lessonId: 'l2', newDate: ownDate, newTime: '15:00' }), h2.ctx);
  assert.equal(noop.ok, true, noop.message);
});

await check('pass7 #3: change_group_time onto a standing-only slot refuses atomically; biweekly A vs B same time allows', async () => {
  const mon1 = nextDate(1, 'weekly', 7);
  const mine = makeGroup({ id: 'g1', name: 'Mine' });
  const occupant = makeGroup({ id: 'g2', name: 'Occupant', schedules: [{ day: 'Tuesday', time: '15:00' }], scheduleDays: ['Tuesday'], scheduleTime: '15:00' });
  const lessons = [makeLesson({ id: 'l1', date: mon1 }), makeLesson({ id: 'l2', date: addDays(mon1, 7), sessionNumber: 2 })];
  const h1 = makeHarness({ groups: [mine, occupant], lessons });
  const refused = await executeTeacherCommand(makeCmd('change_group_time', { groupId: 'g1', weekday: 2, time: '15:00' }), h1.ctx);
  assert.equal(refused.ok, false, refused.message);
  assert.ok(refused.message.includes('Occupant'), refused.message);
  assert.ok(refused.message.includes('Refused') && refused.message.includes('Abgelehnt'), 'trilingual refusal');
  assert.equal(h1.spies.updateLesson.length, 0, 'no lesson moved');
  assert.equal(h1.spies.updateGroup.length, 0, 'schedule not persisted');
  assert.equal(h1.spies.generate, 0);

  // A-parity group moving onto a B-parity group's slot: never shares a date.
  const monA = nextDate(1, 'biweekly_a', 7);
  const mineA = makeGroup({ id: 'g1', name: 'MineA', scheduleRecurrence: 'biweekly_a' });
  const occupantB = makeGroup({ id: 'g2', name: 'OccupantB', scheduleRecurrence: 'biweekly_b', schedules: [{ day: 'Tuesday', time: '15:00' }], scheduleDays: ['Tuesday'], scheduleTime: '15:00' });
  const h2 = makeHarness({ groups: [mineA, occupantB], lessons: [makeLesson({ id: 'l1', date: monA })] });
  const allowed = await executeTeacherCommand(makeCmd('change_group_time', { groupId: 'g1', weekday: 2, time: '15:00' }), h2.ctx);
  assert.equal(allowed.ok, true, allowed.message);

  // A pre-existing standing collision on an UNCHANGED weekday does
  // not block fixing another weekday's time.
  const twoDay = makeGroup({
    id: 'g1', name: 'TwoDay',
    scheduleDays: ['Monday', 'Friday'],
    schedules: [{ day: 'Monday', time: '15:00' }, { day: 'Friday', time: '15:00' }],
    scheduleDayTimes: { Monday: '15:00', Friday: '15:00' },
  });
  const mondayOccupant = makeGroup({ id: 'g2', name: 'MondayOccupant', schedules: [{ day: 'Monday', time: '15:00' }], scheduleDays: ['Monday'], scheduleTime: '15:00' });
  const fri = nextDate(5, 'weekly', 7);
  const h3 = makeHarness({ groups: [twoDay, mondayOccupant], lessons: [makeLesson({ id: 'f1', date: fri, time: '15:00' })] });
  const unrelatedFix = await executeTeacherCommand(makeCmd('change_group_time', { groupId: 'g1', weekday: 5, time: '16:00' }), h3.ctx);
  assert.equal(unrelatedFix.ok, true, unrelatedFix.message);
});

/* ---------------------------------------------------------- #4 duration */
await check('pass7 #4: MCP edit_group duration extension into the next group refuses atomically; safe extension allows', async () => {
  const mine = makeGroup({ id: 'g1', name: 'Mine', schedules: [{ day: 'Monday', time: '17:00' }], scheduleTime: '17:00', scheduleDayTimes: { Monday: '17:00' } });
  const next = makeGroup({ id: 'g2', name: 'NextGroup', schedules: [{ day: 'Monday', time: '18:00' }], scheduleTime: '18:00', scheduleDayTimes: { Monday: '18:00' } });
  const h1 = makeHarness({ groups: [mine, next] });
  const refused = await executeTeacherCommand(makeCmd('edit_group', { groupId: 'g1', lessonDurationMinutes: 120 }), h1.ctx);
  assert.equal(refused.ok, false, refused.message);
  assert.ok(refused.message.includes('NextGroup'), refused.message);
  assert.ok(refused.message.includes('Refused') && refused.message.includes('Abgelehnt'), 'trilingual refusal');
  assert.equal(h1.spies.updateGroup.length, 0, 'nothing mutated');

  // Back-to-back exactly (17:00 + 60 = 18:00) is not an overlap;
  // a shorter/same duration never preflights.
  const h2 = makeHarness({ groups: [mine, next] });
  const same = await executeTeacherCommand(makeCmd('edit_group', { groupId: 'g1', lessonDurationMinutes: 60 }), h2.ctx);
  assert.equal(same.ok, true, same.message);

  const farNext = makeGroup({ id: 'g2', name: 'FarGroup', schedules: [{ day: 'Monday', time: '19:00' }], scheduleTime: '19:00', scheduleDayTimes: { Monday: '19:00' } });
  const h3 = makeHarness({ groups: [mine, farNext] });
  const allowed = await executeTeacherCommand(makeCmd('edit_group', { groupId: 'g1', lessonDurationMinutes: 120 }), h3.ctx);
  assert.equal(allowed.ok, true, allowed.message);
  assert.equal(h3.spies.updateGroup[0].updates.lessonDurationMinutes, 120);

  // Materialized upcoming lesson at a non-slot time also blocks.
  const mon = nextDate(1, 'weekly', 7);
  const makeup = makeLesson({ id: 'm1', date: mon, time: '17:00' });
  const oneOff = makeLesson({ id: 'o1', groupId: 'g2', groupName: 'NextGroup', date: mon, time: '18:30' });
  const noSlotMine = makeGroup({ id: 'g1', name: 'Mine', schedules: [], scheduleDays: [] });
  const h4 = makeHarness({ groups: [noSlotMine, next], lessons: [makeup, oneOff] });
  const refusedMaterialized = await executeTeacherCommand(makeCmd('edit_group', { groupId: 'g1', lessonDurationMinutes: 120 }), h4.ctx);
  assert.equal(refusedMaterialized.ok, false, refusedMaterialized.message);
  assert.equal(h4.spies.updateGroup.length, 0);
});

/* ---------------------------------------------------------- #2 recurrence */
await check('pass7 #2: group-flip student sync matrix (follow inherited, keep deliberate, flag stranded)', () => {
  // A -> B: inherited A follows; deliberate B now matches; weekly kept.
  assert.deepEqual(syncStudentRecurrenceOnGroupFlip('biweekly_a', 'biweekly_a', 'biweekly_b'), { recurrence: 'biweekly_b', followed: true, stranded: false });
  assert.deepEqual(syncStudentRecurrenceOnGroupFlip('biweekly_b', 'biweekly_a', 'biweekly_b'), { recurrence: 'biweekly_b', followed: false, stranded: false });
  assert.deepEqual(syncStudentRecurrenceOnGroupFlip('weekly', 'biweekly_a', 'biweekly_b'), { recurrence: 'weekly', followed: false, stranded: false });
  // biweekly -> weekly: inherited follows to weekly; opposite kept, visible.
  assert.deepEqual(syncStudentRecurrenceOnGroupFlip('biweekly_a', 'biweekly_a', 'weekly'), { recurrence: 'weekly', followed: true, stranded: false });
  assert.deepEqual(syncStudentRecurrenceOnGroupFlip('biweekly_b', 'biweekly_a', 'weekly'), { recurrence: 'biweekly_b', followed: false, stranded: false });
  // weekly -> A: inherited weekly follows; deliberate B is now stranded.
  assert.deepEqual(syncStudentRecurrenceOnGroupFlip('weekly', 'weekly', 'biweekly_a'), { recurrence: 'biweekly_a', followed: true, stranded: false });
  assert.deepEqual(syncStudentRecurrenceOnGroupFlip(undefined, 'weekly', 'biweekly_a'), { recurrence: 'biweekly_a', followed: true, stranded: false });
  assert.deepEqual(syncStudentRecurrenceOnGroupFlip('biweekly_b', 'weekly', 'biweekly_a'), { recurrence: 'biweekly_b', followed: false, stranded: true });
  // No flip: nothing moves.
  assert.deepEqual(syncStudentRecurrenceOnGroupFlip('biweekly_a', 'biweekly_a', 'biweekly_a'), { recurrence: 'biweekly_a', followed: false, stranded: false });
});

await check('pass7 #2: student move aligns opposite/weekly label to biweekly target, keeps biweekly in weekly group', async () => {
  assert.deepEqual(alignStudentRecurrenceForGroup('biweekly_a', 'biweekly_b'), { recurrence: 'biweekly_b', aligned: true });
  assert.deepEqual(alignStudentRecurrenceForGroup('weekly', 'biweekly_b'), { recurrence: 'biweekly_b', aligned: true });
  assert.deepEqual(alignStudentRecurrenceForGroup('biweekly_b', 'biweekly_b'), { recurrence: 'biweekly_b', aligned: false });
  assert.deepEqual(alignStudentRecurrenceForGroup('biweekly_b', 'weekly'), { recurrence: 'biweekly_b', aligned: false });
  assert.deepEqual(alignStudentRecurrenceForGroup('biweekly_b', undefined), { recurrence: 'biweekly_b', aligned: false });

  const groupA = makeGroup({ id: 'gA', name: 'GroupA', scheduleRecurrence: 'biweekly_a' });
  const groupB = makeGroup({ id: 'gB', name: 'GroupB', scheduleRecurrence: 'biweekly_b' });
  const student = makeStudent({ id: 's1', name: 'Layla', groupId: 'gA', scheduleRecurrence: 'biweekly_a' });
  const moved = buildMovedStudentRecord(student, groupA, groupB, todayLocalDateStr());
  assert.equal(moved.groupId, 'gB');
  assert.equal(moved.scheduleRecurrence, 'biweekly_b');
  const bDate = nextDate(1, 'biweekly_b', 7);
  assert.ok(isStudentMatchingLessonWeek(moved.scheduleRecurrence, bDate), 'visible in a B lesson roster');
  assert.ok(!isStudentMatchingLessonWeek(student.scheduleRecurrence, bDate), 'old label would have stranded her');

  const weeklyGroup = makeGroup({ id: 'gW', name: 'WeeklyGroup' });
  const movedToWeekly = buildMovedStudentRecord(moved, groupB, weeklyGroup, todayLocalDateStr());
  assert.equal(movedToWeekly.scheduleRecurrence, 'biweekly_b', 'deliberate alternate-week label kept in weekly group');

  // MCP move names the alignment instead of silently rewriting it.
  const h = makeHarness({ groups: [groupA, groupB], students: [student] });
  const res = await executeTeacherCommand(makeCmd('move_student_to_group', { studentId: 's1', toGroupId: 'gB' }), h.ctx);
  assert.equal(res.ok, true, res.message);
  assert.ok(res.message.includes('أسبوع وأسبوع (ب)'), res.message);
  assert.equal(h.students[0].scheduleRecurrence, 'biweekly_b');
});

/* ---------------------------------------------------------- #5 imports */
await check('pass7 #5: import size caps are finite/inclusive; data-url bytes and downscale math bounded', () => {
  for (const [fn, cap] of [
    [isCertificateBackgroundFileSizeValid, CERTIFICATE_BACKGROUND_MAX_RAW_BYTES],
    [isStudentDocumentImageRawSizeValid, STUDENT_DOCUMENT_IMAGE_MAX_RAW_BYTES],
    [isQrImageFileSizeValid, QR_IMAGE_MAX_BYTES],
  ] as const) {
    assert.equal(fn(0), true);
    assert.equal(fn(cap), true, 'cap inclusive');
    assert.equal(fn(cap + 1), false);
    assert.equal(fn(-1), false);
    assert.equal(fn(Number.NaN), false);
    assert.equal(fn(Number.POSITIVE_INFINITY), false);
    assert.equal(fn('123' as never), false);
    assert.equal(fn(undefined), false);
  }
  assert.equal(dataUrlApproxBytes('data:image/jpeg;base64,' + 'A'.repeat(400)), 300);
  assert.equal(dataUrlApproxBytes('https://example.com/bg.jpg'), 0);
  assert.equal(isCertificateBackgroundStoredSizeValid('https://example.com/bg.jpg'), true, 'remote URL stores nothing locally');
  const oversized = 'data:image/png;base64,' + 'A'.repeat(Math.ceil(((CERTIFICATE_BACKGROUND_MAX_STORED_BYTES + 3) * 4) / 3));
  assert.equal(isCertificateBackgroundStoredSizeValid(oversized), false);
  assert.deepEqual(scaledDimensions(3840, 2160, 1920), { width: 1920, height: 1080, scaled: true });
  assert.deepEqual(scaledDimensions(800, 600, 1920), { width: 800, height: 600, scaled: false });
  assert.deepEqual(scaledDimensions(0, 600, 1920), { width: 0, height: 600, scaled: false });
});

await check('pass7 #5: certificate background oversized/type refusals are trilingual and pre-read; save bound throws', async () => {
  const oversized = { type: 'image/png', size: CERTIFICATE_BACKGROUND_MAX_RAW_BYTES + 1 } as File;
  const refused = await validateCertificateBackgroundFile(oversized);
  assert.equal(refused.isValid, false);
  assert.ok(refused.errorMessage!.includes('كبيرة'), refused.errorMessage);
  assert.ok(refused.errorMessage!.includes('too large'), refused.errorMessage);
  assert.ok(refused.errorMessage!.includes('zu groß'), refused.errorMessage);
  assert.equal(refused.dataUrl, '');

  const wrongType = { type: 'video/mp4', size: 1000 } as File;
  const typeRefused = await validateCertificateBackgroundFile(wrongType);
  assert.equal(typeRefused.isValid, false);
  assert.ok(typeRefused.errorMessage!.includes('Unsupported'), typeRefused.errorMessage);
  assert.ok(typeRefused.errorMessage!.includes('Nicht unterstützter'), typeRefused.errorMessage);

  const hugeDataUrl = 'data:image/png;base64,' + 'A'.repeat(Math.ceil(((CERTIFICATE_BACKGROUND_MAX_STORED_BYTES + 3) * 4) / 3));
  await assert.rejects(
    () => saveAIBackground({ name: 'huge', imageUrl: hugeDataUrl } as never),
    /too large/,
  );
});

await check('pass7 #5: QR scan refuses an oversized blob before decode', async () => {
  const huge = new Blob([new Uint8Array(QR_IMAGE_MAX_BYTES + 1)], { type: 'image/png' });
  assert.equal(await scanQrFromSource(huge), null);
});

/* ---------------------------------------------------------- #1/#2/#4/#5 source pins */
await check('pass7 #1: both 14-day generators guard cross-group overlap and surface skips; paid/report locks intact', () => {
  const app = read('src/context/AppContext.tsx');
  const boot = app.slice(app.indexOf('Auto-sync recurring group schedules'), app.indexOf('const updateProfile'));
  assert.ok(boot.includes('projectStandingGroupSlotsForDate(groups, dateStr'), 'boot generator sees projected slots');
  assert.ok(boot.includes('checkOverlap(overlapProbe, l)'), 'boot generator overlap guard');
  assert.ok(boot.includes('skippedConflicts.push'), 'boot generator records skips');
  assert.ok(boot.includes('surfacedAutoGenConflictsRef'), 'skip surfacing deduped per session');
  assert.ok(boot.includes('لم تُنشأ حصة') && boot.includes('was not created') && boot.includes('wurde nicht erstellt'), 'boot skip surfaced ar/en/de');

  const updateGroup = app.slice(app.indexOf('const updateGroup = useCallback'), app.indexOf('const deleteGroup'));
  assert.ok(updateGroup.includes('skippedUpdateGroupConflicts.push'), 'updateGroup generator records skips');
  assert.ok(updateGroup.includes('projectStandingGroupSlotsForDate(groups, dateStr, { excludeGroupId: id'), 'updateGroup generator sees projected slots');
  assert.ok(updateGroup.includes('isHistoricalOrLocked'), 'paid/report sweep lock kept');
  assert.ok(updateGroup.includes('updateGroupWarnings'), 'honest surfacing collected');
  assert.ok(updateGroup.includes('triggerToast(updateGroupWarnings.join'), 'warnings toasted, never silent');

  const generate = app.slice(app.indexOf('const generateGroupScheduleLessons'), app.indexOf('// F-P2-12'));
  assert.ok(generate.includes('projectedFor(dateStr)'), 'explicit generator sees projected slots');
  assert.ok(!generate.includes('const checkOverlap = (l1'), 'local shadow checkOverlap removed, shared seam used');
  // Pass8 #4: the sweep lock is the shared isHistoricalOrLockedLesson
  // (paymentStatus/studentPayments/attendance/quiz locks inside it).
  assert.ok(generate.includes('isHistoricalOrLockedLesson(l, todayIso)'), 'generate sweep never deletes locked lessons');
});

await check('pass7 #2/#4: updateGroup syncs student recurrence (incl. custom plans) and preflights duration; move warns', () => {
  const app = read('src/context/AppContext.tsx');
  const updateGroup = app.slice(app.indexOf('const updateGroup = useCallback'), app.indexOf('const deleteGroup'));
  assert.ok(updateGroup.includes('syncStudentRecurrenceOnGroupFlip'), 'flip propagation wired');
  assert.ok(updateGroup.includes('recurrenceSync?.followed'), 'followed students written');
  const customBranch = updateGroup.slice(updateGroup.indexOf('if (hasCustomPaymentPlan)'), updateGroup.indexOf('groupStudentIds.add'));
  assert.ok(customBranch.includes('scheduleRecurrence: recurrenceSync.recurrence'), 'custom payment plan does not skip recurrence sync');
  assert.ok(updateGroup.includes('لن يظهروا في حصصها'), 'stranded students warned by name');
  assert.ok(updateGroup.includes('duration_extension_probe'), 'duration preflight probes candidate slots');
  assert.ok(updateGroup.includes('blockedDurationExtensionsRef'), 'refused extension cannot sneak back via generate override');
  assert.ok(updateGroup.includes('لم تُطَل مدة حصة') && updateGroup.includes('was not lengthened') && updateGroup.includes('wurde nicht auf'), 'duration refusal ar/en/de');

  const move = app.slice(app.indexOf('const moveStudent = useCallback'), app.indexOf('const archiveStudent'));
  assert.ok(move.includes('alignStudentRecurrenceForGroup'), 'move alignment checked');
  assert.ok(move.includes('تم ضبط نظام حضور'), 'move alignment warned');
});

await check('pass7 #5: import gates run before read/decode on every surface', () => {
  const app = read('src/context/AppContext.tsx');
  const upload = app.slice(app.indexOf('const uploadStudentDocument'), app.indexOf('const deleteStudentDocument'));
  assert.ok(upload.indexOf('isStudentDocumentImageRawSizeValid(file.size)') >= 0, 'student image raw gate present');
  assert.ok(
    upload.indexOf('isStudentDocumentImageRawSizeValid(file.size)') < upload.indexOf('compressPageImageFile(file'),
    'student image gate before compression reads the file',
  );
  assert.ok(upload.includes('قبل الضغط') && upload.includes('before compression') && upload.includes('vor der Komprimierung'), 'student refusal ar/en/de');

  const cert = read('src/utils/aiBackgroundUtils.ts');
  assert.ok(
    cert.indexOf('isCertificateBackgroundFileSizeValid(file.size)') < cert.indexOf('reader.readAsDataURL(file)'),
    'certificate gate before readAsDataURL',
  );
  assert.ok(cert.includes('downscaleCertificateBackground(source, dataUrl, width, height)'), 'certificate downscaled before storage');
  assert.ok(cert.includes('isCertificateBackgroundStoredSizeValid(bg.imageUrl)'), 'save storage bound');
  assert.ok(cert.includes('isCertificateBackgroundStoredSizeValid(updates.imageUrl)'), 'update storage bound');

  const wizard = read('src/components/sync/PairingWizard.tsx');
  assert.ok(
    wizard.indexOf('isQrImageFileSizeValid(file.size)') < wizard.indexOf('scanQrFromSource(file)'),
    'QR gate before decode',
  );
  assert.ok(wizard.includes('الصورة كبيرة جدًا') && wizard.includes('Image too large') && wizard.includes('Bild zu groß'), 'QR refusal ar/en/de');

  const qr = read('src/services/sync/qrCodeService.ts');
  assert.ok(qr.includes('drawBoundedCanvas'), 'QR decode canvas bounded');
  assert.ok(qr.includes('QR_IMAGE_MAX_DIMENSION_PX'), 'QR dimension cap applied');
  assert.ok(!qr.includes('canvas.width = bmp.width'), 'no full-res bitmap canvas');
});

console.log(`\nReview20 Fix7 Core: ${passed} checks passed.`);
