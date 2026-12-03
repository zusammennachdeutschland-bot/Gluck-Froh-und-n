import assert from 'node:assert/strict';
import {
  executeTeacherCommand,
  validateLearningSetInput,
  todayLocalDateStr,
} from '../services/teacherCommandExecutors';
import type { TeacherCommandServiceOverrides } from '../services/teacherCommandExecutors';
import type { TeacherCommandContext, TeacherCommandDoc, TeacherCommandType } from '../shared/teacherCommands';
import type { Group, Lesson, PaymentRecord, Student } from '../types';
import type { HomeworkAssignment } from '../shared/homeworkTypes';
import type { LernstudioSet } from '../types/lernstudio';
import { enqueuePendingDispatchMessage, getPendingDispatchMessages } from '../utils/whatsappQueueUtils';
import {
  openCourseLevelForStudent,
  getOpenCourseLevelsForStudent,
} from '../shared/courseLevelUnlocks';

// Teacher command executors — all 17 commands, happy path + guards.
// Run with:
//   NODE_OPTIONS=--max-old-space-size=2048 ./node_modules/.bin/tsx src/tests/teacherCommandExecutors.test.ts
//
// The context is fully mocked (fake students/groups/lessons + spy actions);
// the real AppContext is never imported. Service overrides are injected via
// ctx.app.teacherCommandServices so no Firebase/DOM module is loaded.

console.log('--- Running Teacher Command Executors Unit Tests ---');

let passed = 0;
async function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  await fn();
  passed++;
  process.stdout.write(`✓ ${name}\n`);
}

function makeStudent(partial: Partial<Student> & { id: string }): Student {
  return {
    name: 'طالب',
    grade: 'Grade 6',
    groupId: 'g1',
    parentPhone: '01000000001',
    ...partial,
  } as Student;
}

function makeGroup(partial: Partial<Group> & { id: string }): Group {
  return {
    name: 'Freitag',
    grade: 'Grade 6',
    type: 'online',
    monthlyPackagePrice: 1600,
    sessionCount: 4,
    scheduleDays: ['Friday'],
    scheduleTime: '15:00',
    color: '#3366cc',
    ...partial,
  } as Group;
}

function makeLesson(partial: Partial<Lesson> & { id: string }): Lesson {
  return {
    groupId: 'g1',
    groupName: 'Freitag',
    title: 'حصة',
    date: '2026-12-04',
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

function makePayment(partial: Partial<PaymentRecord> & { id: string }): PaymentRecord {
  return {
    studentId: 's1',
    studentName: 'علي',
    groupId: 'g1',
    groupName: 'Freitag',
    amountDue: 1600,
    amountPaid: 0,
    dueDate: '2026-12-04',
    status: 'pending',
    ...partial,
  } as PaymentRecord;
}

interface Spies {
  updateStudent: Array<{ id: string; updates: Partial<Student> }>;
  updateGroup: Array<{ id: string; updates: Partial<Group> }>;
  deleteFuture: Array<{ groupId: string; fromDate: string }>;
  generate: Array<{ groupId: string; days: string[]; time: string; numWeeks?: number }>;
  markCycle: Array<Record<string, unknown>>;
  addPaymentRecord: PaymentRecord[];
  recordPayment: unknown[][];
  addStudent: Array<Record<string, unknown>>;
  moveStudent: Array<{ studentId: string; newGroupId: string }>;
  updateLesson: Array<{ id: string; updates: Partial<Lesson> }>;
  cancelLesson: Array<{ lessonId: string; notes?: string }>;
  saveLernstudioSet: LernstudioSet[];
  enqueue: Array<Record<string, unknown>>;
  downloadCert: Array<Record<string, unknown>>;
  regenToken: string[];
  saveAssignment: HomeworkAssignment[];
  saveLocal: HomeworkAssignment[];
  openLevel: Array<{ studentId: string; level: string }>;
  createdStudentId: string;
}

interface CtxBundle {
  ctx: TeacherCommandContext;
  spies: Spies;
  services: TeacherCommandServiceOverrides;
  sets: LernstudioSet[];
  assignments: HomeworkAssignment[];
  cycles: Array<{
    studentId: string;
    studentName: string;
    groupId: string;
    groupName: string;
    cycleLength: number;
    amountDue: number;
    lessonDates: string[];
    lessonIds: string[];
  }>;
}

function makeCtx(opts?: {
  students?: Student[];
  groups?: Group[];
  lessons?: Lesson[];
  payments?: PaymentRecord[];
  sets?: LernstudioSet[];
  assignments?: HomeworkAssignment[];
  cycles?: CtxBundle['cycles'];
}): CtxBundle {
  const spies: Spies = {
    updateStudent: [],
    updateGroup: [],
    deleteFuture: [],
    generate: [],
    markCycle: [],
    addPaymentRecord: [],
    recordPayment: [],
    addStudent: [],
    moveStudent: [],
    updateLesson: [],
    cancelLesson: [],
    saveLernstudioSet: [],
    enqueue: [],
    downloadCert: [],
    regenToken: [],
    saveAssignment: [],
    saveLocal: [],
    openLevel: [],
    createdStudentId: 's_new_1',
  };
  const students: Student[] =
    opts?.students ??
    [
      makeStudent({ id: 's1', name: 'علي', grade: 'Grade 6', groupId: 'g1', certificateName: 'Ali Ahmed' }),
      makeStudent({ id: 's2', name: 'سارة', grade: 'Grade 12', groupId: 'g1' }),
      makeStudent({ id: 's3', name: 'عمر', grade: 'A1', groupId: 'g1' }),
      makeStudent({ id: 's4', name: 'ليلى', grade: 'Klasse 5', groupId: 'g1' }),
      makeStudent({ id: 's5', name: 'يوسف', grade: 'Grade 11', groupId: 'g2' }),
    ];
  const groups: Group[] =
    opts?.groups ??
    [
      makeGroup({ id: 'g1', name: 'Freitag', level: 'A1.2' }),
      makeGroup({ id: 'g2', name: 'Samstag', grade: 'Grade 11', scheduleDays: ['Saturday'], scheduleTime: '10:00' }),
    ];
  const lessons: Lesson[] =
    opts?.lessons ??
    [
      makeLesson({ id: 'l1', date: '2026-12-04', groupId: 'g1', status: 'scheduled' }),
      makeLesson({
        id: 'l2',
        date: '2026-12-03',
        groupId: 'g1',
        status: 'completed',
        report: { studentAttendance: { s1: 'present' } } as never,
      }),
      makeLesson({ id: 'l3', date: '2026-12-02', groupId: 'g1', status: 'cancelled' }),
    ];
  const payments: PaymentRecord[] =
    opts?.payments ?? [makePayment({ id: 'p1', studentId: 's1', amountDue: 1600, status: 'pending', lessonIds: ['l1'], lessonDates: ['2026-12-04'] })];
  const sets: LernstudioSet[] =
    opts?.sets ??
    ([
      {
        id: 'set1',
        title: 'Katzen',
        level: 'A1',
        topic: 'Tiere',
        difficulty: 'easy',
        setKind: 'vocab',
        items: [
          { id: 'w1', german: 'die Katze', arabic: 'القطة', article: 'die' },
          { id: 'w2', german: 'der Hund', arabic: 'الكلب', article: 'der' },
        ],
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: 0,
      },
    ] as LernstudioSet[]);
  const assignments: HomeworkAssignment[] = opts?.assignments ?? [
    { id: 'hw1', title: 'واجب قديم', setSnapshot: {}, allowedGameModes: [], questionCount: 0, maxAttempts: 3, allowReplay: true, isActive: true, createdAt: '', createdBy: 'Teacher' } as HomeworkAssignment,
  ];
  const cycles: CtxBundle['cycles'] =
    opts?.cycles ?? [
      { studentId: 's1', studentName: 'علي', groupId: 'g1', groupName: 'Freitag', cycleLength: 4, amountDue: 1600, lessonDates: ['2026-12-04'], lessonIds: ['l1'] },
    ];
  let hwCounter = 0;
  const services: TeacherCommandServiceOverrides = {
    saveLernstudioSet: (set) => {
      spies.saveLernstudioSet.push(set);
    },
    getLernstudioSets: () => sets,
    getTeacherProfile: () => ({ displayNameAr: 'أ. عبد الرحمن', displayNameEn: 'Abdul-rahman' }) as never,
    createHomeworkIds: () => {
      hwCounter++;
      return { id: `hw_test_${hwCounter}`, shortId: 'ABC1234', shareToken: `token_${hwCounter}` };
    },
    saveAssignmentWithConfirmation: async (hw) => {
      spies.saveAssignment.push(hw);
      return { assignment: hw, cloudSynced: true };
    },
    saveLocalAssignment: (hw) => {
      spies.saveLocal.push(hw);
      return true;
    },
    getLocalAssignments: () => assignments,
    buildQueueMessageForStudent: (student, lesson) => `تقرير ${student.name} بتاريخ ${lesson.date}`,
    buildPaymentReminderMessage: (cycle) => `تذكير بالدفع: ${cycle.studentName} — ${cycle.amountDue} جنيه`,
    getDuePaymentReminders: () => cycles,
    enqueuePendingDispatchMessage: (entry) => {
      spies.enqueue.push(entry as unknown as Record<string, unknown>);
      return { ...entry, id: `pd_test_${spies.enqueue.length}`, createdAt: new Date().toISOString(), status: 'pending' };
    },
    downloadCertificatePDF: async (cert) => {
      spies.downloadCert.push(cert as unknown as Record<string, unknown>);
      return { success: true, path: '/certs/test.pdf' };
    },
    regenerateParentPortalToken: async (studentId) => {
      spies.regenToken.push(studentId);
      return 'SECRET_TOKEN_VALUE_DO_NOT_USE';
    },
    openCourseLevelForStudent: (studentId, level) => {
      spies.openLevel.push({ studentId, level });
    },
    findCourseLessonTitle: async () => 'Hallo! قابل آنا وبن',
  };
  const ctx = {
    students,
    groups,
    lessons,
    payments,
    addStudent: (data: Record<string, unknown>) => {
      spies.addStudent.push(data);
      return { ...data, id: spies.createdStudentId, documents: [], joinedDate: '2026-12-03' } as unknown as Student;
    },
    updateStudent: (id: string, updates: Partial<Student>) => {
      spies.updateStudent.push({ id, updates });
    },
    moveStudent: (studentId: string, newGroupId: string) => {
      spies.moveStudent.push({ studentId, newGroupId });
    },
    addGroup: (group: Omit<Group, 'id'>) => ({ ...group, id: 'g_new' }) as Group,
    updateGroup: (id: string, updates: Partial<Group>) => {
      spies.updateGroup.push({ id, updates });
    },
    addLesson: () => [],
    updateLesson: (id: string, updates: Partial<Lesson>) => {
      spies.updateLesson.push({ id, updates });
    },
    cancelLesson: (lessonId: string, notes?: string) => {
      spies.cancelLesson.push({ lessonId, notes });
    },
    deleteFutureGroupLessons: (groupId: string, fromDate: string) => {
      spies.deleteFuture.push({ groupId, fromDate });
    },
    generateGroupScheduleLessons: (groupId: string, days: string[], time: string, numWeeks?: number) => {
      spies.generate.push({ groupId, days, time, numWeeks });
    },
    recordPayment: (...args: unknown[]) => {
      spies.recordPayment.push(args);
    },
    addPaymentRecord: (record: Omit<PaymentRecord, 'id'>) => {
      spies.addPaymentRecord.push({ ...record, id: 'pay_new' } as PaymentRecord);
    },
    markCyclePaymentPaid: async (data: Record<string, unknown>) => {
      spies.markCycle.push(data);
      return { ok: true };
    },
    app: {
      teacherCommandServices: services,
      saveLernstudioSet: services.saveLernstudioSet,
      lernstudioSets: sets,
      profile: { displayNameAr: 'أ. عبد الرحمن' },
    },
  } as unknown as TeacherCommandContext;
  return { ctx, spies, services, sets, assignments, cycles };
}

function makeCmd(type: TeacherCommandType, payload: Record<string, unknown>): TeacherCommandDoc {
  return {
    id: `cmd_${type}`,
    type,
    payload,
    status: 'pending',
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    createdBy: 'mcp',
    ownerUid: 'teacher1',
  };
}

/* ---------------------------------------------------------- promote */
await check('promote: Grade 6→7, Grade 12 kept, CEFR skipped, Klasse 5 kept, except honored', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('promote_students', { exceptStudentIds: ['s5'] }), ctx);
  assert.equal(res.ok, true);
  assert.deepEqual(
    spies.updateStudent.map((c) => [c.id, c.updates.grade]),
    [['s1', 'Grade 7']],
  );
  assert.match(res.message, /تم ترقية 1/);
  assert.match(res.message, /CEFR/);
});

await check('promote: empty except list promotes Grade 11 too', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('promote_students', {}), ctx);
  assert.equal(res.ok, true);
  assert.deepEqual(
    spies.updateStudent.map((c) => [c.id, c.updates.grade]).sort(),
    [['s1', 'Grade 7'], ['s5', 'Grade 12']].sort(),
  );
});

/* ------------------------------------------------- change_group_time */
await check('change_group_time: updates slot, deletes future, regenerates 8 weeks', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('change_group_time', { groupId: 'g1', weekday: 5, time: '17:00' }), ctx);
  assert.equal(res.ok, true);
  assert.equal(spies.updateGroup.length, 1);
  const updates = spies.updateGroup[0].updates;
  assert.deepEqual(updates.schedules, [{ day: 'Friday', time: '17:00' }]);
  assert.deepEqual(updates.scheduleDays, ['Friday']);
  assert.deepEqual(updates.scheduleDayTimes, { Friday: '17:00' });
  assert.equal(updates.scheduleTime, '17:00');
  assert.deepEqual(spies.deleteFuture, [{ groupId: 'g1', fromDate: todayLocalDateStr() }]);
  assert.equal(spies.generate.length, 1);
  assert.deepEqual(spies.generate[0].days, ['Friday']);
  assert.equal(spies.generate[0].time, '17:00');
  assert.equal(spies.generate[0].numWeeks, 8);
  assert.match(res.message, /Freitag/);
  assert.match(res.message, /17:00/);
});

await check('change_group_time: unknown group fails', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('change_group_time', { groupId: 'nope', weekday: 5, time: '17:00' }), ctx);
  assert.equal(res.ok, false);
  assert.equal(spies.updateGroup.length, 0);
  assert.equal(spies.generate.length, 0);
});

await check('change_group_time: bad time fails', async () => {
  const { ctx } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('change_group_time', { groupId: 'g1', weekday: 5, time: '25:00' }), ctx);
  assert.equal(res.ok, false);
});

/* ----------------------------------------------------- record_payment */
await check('record_payment: amount 0 fails and calls NO payment function', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('record_payment', { studentId: 's1', amount: 0 }), ctx);
  assert.equal(res.ok, false);
  assert.equal(res.message, 'مبلغ 0 لا يمكن تسجيله مدفوعاً أبداً');
  assert.equal(spies.markCycle.length, 0);
  assert.equal(spies.addPaymentRecord.length, 0);
  assert.equal(spies.recordPayment.length, 0);
});

await check('record_payment: NaN amount fails and calls NO payment function', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('record_payment', { studentId: 's1', amount: Number.NaN }), ctx);
  assert.equal(res.ok, false);
  assert.equal(spies.markCycle.length, 0);
  assert.equal(spies.addPaymentRecord.length, 0);
});

await check('record_payment: open cycle record settles via markCyclePaymentPaid', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('record_payment', { studentId: 's1', amount: 1600, method: 'cash' }), ctx);
  assert.equal(res.ok, true);
  assert.equal(spies.markCycle.length, 1);
  assert.equal(spies.markCycle[0].amountPaid, 1600);
  assert.equal(spies.markCycle[0].amountDue, 1600);
  assert.equal(spies.markCycle[0].existingPaymentRecordId, 'p1');
  assert.equal(spies.addPaymentRecord.length, 0);
  assert.equal(spies.recordPayment.length, 0);
  assert.match(res.message, /1600/);
});

await check('record_payment: no open record creates a standalone paid record', async () => {
  const { ctx, spies } = makeCtx({ payments: [] });
  const res = await executeTeacherCommand(makeCmd('record_payment', { studentId: 's1', amount: 400 }), ctx);
  assert.equal(res.ok, true);
  assert.equal(spies.addPaymentRecord.length, 1);
  assert.equal(spies.addPaymentRecord[0].status, 'paid');
  assert.equal(spies.addPaymentRecord[0].amountPaid, 400);
  assert.equal(spies.addPaymentRecord[0].amountDue, 400);
  assert.equal(spies.markCycle.length, 0);
});

await check('record_payment: unknown student fails', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('record_payment', { studentId: 'ghost', amount: 100 }), ctx);
  assert.equal(res.ok, false);
  assert.equal(spies.markCycle.length, 0);
  assert.equal(spies.addPaymentRecord.length, 0);
});

/* ----------------------------------------------------- create_homework */
await check('create_homework: group assignment via the app save path', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(
    makeCmd('create_homework', { groupId: 'g1', setId: 'set1', dueDate: '2026-12-10', title: 'واجب الكلمات' }),
    ctx,
  );
  assert.equal(res.ok, true);
  assert.equal(spies.saveAssignment.length, 1);
  const hw = spies.saveAssignment[0];
  assert.equal(hw.setId, 'set1');
  assert.equal(hw.groupId, 'g1');
  assert.equal(hw.dueDate, '2026-12-10');
  assert.equal(hw.assignedStudents?.length, 4);
  assert.equal(hw.contentSource, 'vocab');
  assert.match(res.message, /hw_test_1/);
});

await check('create_homework: unknown set fails with zero saves', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('create_homework', { groupId: 'g1', setId: 'ghost' }), ctx);
  assert.equal(res.ok, false);
  assert.equal(spies.saveAssignment.length, 0);
});

await check('create_homework: no target fails', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('create_homework', { setId: 'set1' }), ctx);
  assert.equal(res.ok, false);
  assert.equal(spies.saveAssignment.length, 0);
});

/* ------------------------------------------- reschedule / cancel lesson */
await check('reschedule_lesson: date moves, time untouched', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('reschedule_lesson', { lessonId: 'l1', newDate: '2026-12-05' }), ctx);
  assert.equal(res.ok, true);
  assert.deepEqual(spies.updateLesson, [{ id: 'l1', updates: { date: '2026-12-05' } }]);
  assert.match(res.message, /2026-12-05/);
});

await check('reschedule_lesson: completed lesson fails', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('reschedule_lesson', { lessonId: 'l2', newDate: '2026-12-05' }), ctx);
  assert.equal(res.ok, false);
  assert.equal(spies.updateLesson.length, 0);
});

await check('reschedule_lesson: cancelled lesson fails', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('reschedule_lesson', { lessonId: 'l3', newDate: '2026-12-05' }), ctx);
  assert.equal(res.ok, false);
});

await check('cancel_lesson: cancels a scheduled lesson', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('cancel_lesson', { lessonId: 'l1', notes: 'مريض' }), ctx);
  assert.equal(res.ok, true);
  assert.deepEqual(spies.cancelLesson, [{ lessonId: 'l1', notes: 'مريض' }]);
});

await check('cancel_lesson: already-cancelled fails with zero calls', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('cancel_lesson', { lessonId: 'l3' }), ctx);
  assert.equal(res.ok, false);
  assert.equal(spies.cancelLesson.length, 0);
});

/* ---------------------------------------------------------- add_student */
await check('add_student: creates with parent phone, id in message', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(
    makeCmd('add_student', { name: 'جديد', grade: 'Grade 3', groupId: 'g1', parentPhone: '01011111111' }),
    ctx,
  );
  assert.equal(res.ok, true);
  assert.equal(spies.addStudent.length, 1);
  assert.equal(spies.addStudent[0].name, 'جديد');
  assert.equal(spies.addStudent[0].parentPhone, '01011111111');
  // Required Student fields with no MCP payload source default to ''.
  assert.equal(spies.addStudent[0].parentName, '');
  assert.equal(spies.addStudent[0].studentPhone, '');
  assert.match(res.message, /s_new_1/);
});

await check('add_student: missing parentPhone fails with zero calls', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('add_student', { name: 'جديد', grade: 'Grade 3', parentPhone: '' }), ctx);
  assert.equal(res.ok, false);
  assert.equal(spies.addStudent.length, 0);
});

await check('add_student: duplicate name fails', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('add_student', { name: 'علي', grade: 'Grade 3', parentPhone: '01011111111' }), ctx);
  assert.equal(res.ok, false);
  assert.equal(spies.addStudent.length, 0);
});

/* ---------------------------------------------- prepare_parent_reports */
await check('prepare_parent_reports: queues one report per student, sends nothing', async () => {
  const { ctx, spies } = makeCtx({
    lessons: [
      makeLesson({ id: 'l1', date: '2026-12-04', groupId: 'g1', status: 'scheduled' }),
      makeLesson({ id: 'l4', date: '2026-12-04', groupId: 'g1', status: 'scheduled', time: '17:00' }),
    ],
  });
  const res = await executeTeacherCommand(makeCmd('prepare_parent_reports', { groupId: 'g1', date: '2026-12-04' }), ctx);
  assert.equal(res.ok, true);
  // Dedupe: same 4 students across 2 lessons on the same day -> 4 entries.
  assert.equal(spies.enqueue.length, 4);
  assert.equal(spies.enqueue[0].kind, 'parent_report');
  assert.match(res.message, /4/);
  assert.match(res.message, /لم يُرسل/);
});

await check('prepare_parent_reports: no lessons on the date fails', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('prepare_parent_reports', { date: '2026-12-25' }), ctx);
  assert.equal(res.ok, false);
  assert.equal(spies.enqueue.length, 0);
});

/* ------------------------------------------------- generate_certificate */
await check('generate_certificate: builds PDF only, perfect attendance picked', async () => {
  const { ctx, spies } = makeCtx({
    lessons: [
      makeLesson({ id: 'l2', date: '2026-12-03', groupId: 'g1', status: 'completed', report: { studentAttendance: { s1: 'present' } } as never }),
      makeLesson({ id: 'l2b', date: '2026-12-01', groupId: 'g1', status: 'completed', report: { studentAttendance: { s1: 'present' } } as never }),
    ],
  });
  const res = await executeTeacherCommand(makeCmd('generate_certificate', { studentId: 's1' }), ctx);
  assert.equal(res.ok, true);
  assert.equal(spies.downloadCert.length, 1);
  const cert = spies.downloadCert[0];
  assert.equal(cert.studentId, 's1');
  assert.equal(cert.certificateType, 'perfect_attendance');
  assert.equal(cert.language, 'de');
  assert.equal(cert.recipientName, 'Ali Ahmed');
  assert.equal(cert.courseOrLevelTitle, 'Deutschkurs A1.2');
  assert.match(res.message, /لم تُرسل/);
});

await check('generate_certificate: unknown student fails', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('generate_certificate', { studentId: 'ghost' }), ctx);
  assert.equal(res.ok, false);
  assert.equal(spies.downloadCert.length, 0);
});

/* ------------------------------------------------- move_student_to_group */
await check('move_student_to_group: moves and names both sides', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('move_student_to_group', { studentId: 's1', toGroupId: 'g2' }), ctx);
  assert.equal(res.ok, true);
  assert.deepEqual(spies.moveStudent, [{ studentId: 's1', newGroupId: 'g2' }]);
  assert.match(res.message, /Samstag/);
});

await check('move_student_to_group: unknown ids fail', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('move_student_to_group', { studentId: 's1', toGroupId: 'ghost' }), ctx);
  assert.equal(res.ok, false);
  assert.equal(spies.moveStudent.length, 0);
  const res2 = await executeTeacherCommand(makeCmd('move_student_to_group', { studentId: 'ghost', toGroupId: 'g2' }), ctx);
  assert.equal(res2.ok, false);
});

/* -------------------------------------------------- assign_course_lesson */
await check('assign_course_lesson: creates a course_lesson assignment', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('assign_course_lesson', { groupId: 'g1', lessonId: 'l351' }), ctx);
  assert.equal(res.ok, true);
  assert.equal(spies.saveAssignment.length, 1);
  const hw = spies.saveAssignment[0];
  assert.equal(hw.contentSource, 'course_lesson');
  assert.equal(hw.courseLessonId, 'l351');
  assert.match(hw.title, /Hallo/);
  assert.match(res.message, /hw_test_1/);
});

await check('assign_course_lesson: bad lesson id fails', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('assign_course_lesson', { groupId: 'g1', lessonId: 'xyz' }), ctx);
  assert.equal(res.ok, false);
  assert.equal(spies.saveAssignment.length, 0);
});

await check('assign_course_lesson: no student or group fails', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('assign_course_lesson', { lessonId: 'l351' }), ctx);
  assert.equal(res.ok, false);
  assert.equal(spies.saveAssignment.length, 0);
});

/* -------------------------------------------- extend_homework_deadline */
await check('extend_homework_deadline: updates due date via the save path', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('extend_homework_deadline', { assignmentId: 'hw1', newDueDate: '2026-12-20' }), ctx);
  assert.equal(res.ok, true);
  assert.equal(spies.saveLocal.length, 1);
  assert.equal(spies.saveLocal[0].dueDate, '2026-12-20');
  assert.match(res.message, /2026-12-20/);
});

await check('extend_homework_deadline: unknown assignment fails', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('extend_homework_deadline', { assignmentId: 'ghost', newDueDate: '2026-12-20' }), ctx);
  assert.equal(res.ok, false);
  assert.equal(spies.saveLocal.length, 0);
});

/* ------------------------------------------------ open_level_for_student */
await check('open_level_for_student: opens B1 for the student', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('open_level_for_student', { studentId: 's1', level: 'B1' }), ctx);
  assert.equal(res.ok, true);
  assert.deepEqual(spies.openLevel, [{ studentId: 's1', level: 'B1' }]);
  assert.match(res.message, /B1/);
});

await check('open_level_for_student: other levels fail', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(
    makeCmd('open_level_for_student', { studentId: 's1', level: 'A2' }) as never,
    ctx,
  );
  assert.equal(res.ok, false);
  assert.equal(spies.openLevel.length, 0);
});

/* ------------------------------------------------ regenerate_portal_link */
await check('regenerate_portal_link: regenerates but never leaks the token', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('regenerate_portal_link', { studentId: 's1' }), ctx);
  assert.equal(res.ok, true);
  assert.deepEqual(spies.regenToken, ['s1']);
  assert.match(res.message, /تم تجديد الرابط/);
  assert.doesNotMatch(res.message, /SECRET_TOKEN_VALUE_DO_NOT_USE/);
});

/* ------------------------------------------------ send_payment_reminder */
await check('send_payment_reminder: queues a reminder, sends nothing', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('send_payment_reminder', { studentId: 's1' }), ctx);
  assert.equal(res.ok, true);
  assert.equal(spies.enqueue.length, 1);
  assert.equal(spies.enqueue[0].kind, 'payment_reminder');
  assert.match(String(spies.enqueue[0].message), /1600/);
  assert.match(res.message, /لم يُرسل/);
});

await check('send_payment_reminder: no amount due fails with zero enqueues', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('send_payment_reminder', { studentId: 's3' }), ctx);
  assert.equal(res.ok, false);
  assert.equal(spies.enqueue.length, 0);
});

/* ------------------------------------------------------------- block_date */
await check('block_date: cancels scheduled lessons only, keeps completed', async () => {
  const { ctx, spies } = makeCtx({
    lessons: [
      makeLesson({ id: 'l1', date: '2026-12-25', groupId: 'g1', status: 'scheduled' }),
      makeLesson({ id: 'l2', date: '2026-12-25', groupId: 'g1', status: 'completed', report: {} as never }),
      makeLesson({ id: 'l3', date: '2026-12-25', groupId: 'g1', status: 'cancelled' }),
    ],
  });
  const res = await executeTeacherCommand(makeCmd('block_date', { date: '2026-12-25', reason: 'إجازة رسمية' }), ctx);
  assert.equal(res.ok, true);
  assert.deepEqual(spies.cancelLesson, [{ lessonId: 'l1', notes: 'إجازة رسمية' }]);
  assert.match(res.message, /1/);
  assert.match(res.message, /مكتملة/);
});

await check('block_date: empty day is ok with zero cancels', async () => {
  const { ctx, spies } = makeCtx({ lessons: [] });
  const res = await executeTeacherCommand(makeCmd('block_date', { date: '2026-12-25' }), ctx);
  assert.equal(res.ok, true);
  assert.equal(spies.cancelLesson.length, 0);
});

/* ---------------------------------------------------- create_learning_set */
await check('create_learning_set: B1 level rejected', () => {
  const res = validateLearningSetInput({
    title: 'Test',
    type: 'vocab',
    level: 'B1',
    words: [{ de: 'die Katze', ar: 'القطة' }],
  });
  assert.equal(res.ok, false);
});

await check('create_learning_set: 201 words rejected', () => {
  const words = Array.from({ length: 201 }, (_, i) => ({ de: `Wort${i}`, ar: 'كلمة' }));
  const res = validateLearningSetInput({ title: 'Test', type: 'vocab', level: 'A1', words });
  assert.equal(res.ok, false);
});

await check('create_learning_set: empty words rejected', () => {
  const res = validateLearningSetInput({ title: 'Test', type: 'vocab', level: 'A1', words: [] });
  assert.equal(res.ok, false);
});

await check('create_learning_set: denylist hit rejected (de + ar)', () => {
  const resDe = validateLearningSetInput({
    title: 'Test',
    type: 'vocab',
    level: 'A1',
    words: [{ de: 'Sex', ar: 'جنس' }],
  });
  assert.equal(resDe.ok, false);
  const resAr = validateLearningSetInput({
    title: 'Test',
    type: 'vocab',
    level: 'A1',
    words: [{ de: 'die Schule', ar: 'إباحية' }],
  });
  assert.equal(resAr.ok, false);
});

await check('create_learning_set: title over 300 chars rejected', () => {
  const res = validateLearningSetInput({
    title: 'x'.repeat(301),
    type: 'vocab',
    level: 'A1',
    words: [{ de: 'die Katze' }],
  });
  assert.equal(res.ok, false);
});

await check('create_learning_set: valid verbs set maps kind + saves once', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(
    makeCmd('create_learning_set', {
      title: 'أفعال جديدة',
      type: 'verbs',
      level: 'Grade 6',
      series: 'dabei',
      words: [
        { de: 'spielen', ar: 'يلعب' },
        { de: 'die Katze', ar: 'القطة' },
      ],
    }),
    ctx,
  );
  assert.equal(res.ok, true);
  assert.equal(spies.saveLernstudioSet.length, 1);
  const set = spies.saveLernstudioSet[0];
  assert.equal(set.setKind, 'verb_group');
  assert.equal(set.title, 'أفعال جديدة');
  assert.equal(set.items.length, 2);
  assert.equal(set.grade, 'Grade 6');
  assert.equal(set.level, 'A1');
  assert.equal(set.series, 'dabei');
  assert.equal(set.contentOrigin, 'teacher_created');
  assert.equal(set.items[1].article, 'die');
  assert.equal(set.items[1].german, 'Katze');
  assert.match(res.message, /2 كلمة/);
});

await check('create_learning_set: executor rejects invalid input without saving', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(
    makeCmd('create_learning_set', { title: 'Test', type: 'vocab', level: 'B2', words: [{ de: 'die Katze' }] }),
    ctx,
  );
  assert.equal(res.ok, false);
  assert.equal(spies.saveLernstudioSet.length, 0);
});

/* ------------------------------------------------------- unknown + stores */
await check('unknown command type fails defensively', async () => {
  const { ctx } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('explode_everything' as TeacherCommandType, {}), ctx);
  assert.equal(res.ok, false);
  assert.equal(res.message, 'unknown command type');
});

await check('course level unlock store (real): open is idempotent + per-student', () => {
  const studentId = `test_student_${Date.now()}`;
  assert.deepEqual(getOpenCourseLevelsForStudent(studentId), []);
  openCourseLevelForStudent(studentId, 'B1');
  openCourseLevelForStudent(studentId, 'B1');
  assert.deepEqual(getOpenCourseLevelsForStudent(studentId), ['B1']);
  openCourseLevelForStudent(studentId, 'B2');
  assert.deepEqual(getOpenCourseLevelsForStudent(studentId), ['B1', 'B2']);
});

await check('pending dispatch outbox (real): enqueue returns a pending record', () => {
  const before = getPendingDispatchMessages().length;
  const record = enqueuePendingDispatchMessage({
    kind: 'parent_report',
    studentId: 's1',
    studentName: 'علي',
    dateStr: '2026-12-04',
    message: 'تقرير تجريبي',
  });
  assert.equal(record.status, 'pending');
  assert.equal(record.message, 'تقرير تجريبي');
  assert.ok(record.id.startsWith('pd_'));
  assert.equal(getPendingDispatchMessages().length, before + 1);
});

console.log(`✅ All Teacher Command Executors Unit Tests Passed Successfully! (${passed} checks)`);
