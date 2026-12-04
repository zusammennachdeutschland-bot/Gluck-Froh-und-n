import assert from 'node:assert/strict';
import {
  executeTeacherCommand,
  validateLearningSetInput,
  validateSetWordsInput,
  todayLocalDateStr,
} from '../services/teacherCommandExecutors';
import type { TeacherCommandServiceOverrides } from '../services/teacherCommandExecutors';
import type { TeacherCommandContext, TeacherCommandDoc, TeacherCommandStatus, TeacherCommandType } from '../shared/teacherCommands';
import type { Group, Lesson, PaymentRecord, Student } from '../types';
import type { HomeworkAssignment } from '../shared/homeworkTypes';
import type { LernstudioSet } from '../types/lernstudio';
import { enqueuePendingDispatchMessage, getPendingDispatchMessages } from '../utils/whatsappQueueUtils';
import {
  openCourseLevelForStudent,
  getOpenCourseLevelsForStudent,
} from '../shared/courseLevelUnlocks';
import { getGroupScheduleSlots, getDayNumber } from '../utils/scheduleUtils';
import {
  buildLessonSlotSet,
  makeLessonSlotKey,
  deduplicateLessonList,
  resequenceScheduledLessonsAfterChange,
} from '../utils/lessonUtils';
import type { GroupWeeklySession } from '../types';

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
  /** Full-payments seam writes (record ids after each call). */
  paymentsWrites: string[][];
  /** cancelTeacherCommand fake calls (target ids). */
  cancelCommands: string[];
  /** requestPortalRepublish calls. */
  republish: number[];
}

interface CtxBundle {
  ctx: TeacherCommandContext;
  spies: Spies;
  services: TeacherCommandServiceOverrides;
  sets: LernstudioSet[];
  assignments: HomeworkAssignment[];
  /** Current full payments list as the updateFullPaymentsStorage fake sees it. */
  paymentsStore: () => PaymentRecord[];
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
  /** Live statuses for the cancelTeacherCommand fake (id -> status). */
  cancelTargets?: Record<string, { status: TeacherCommandStatus }>;
  /** Build the ctx WITHOUT the updateFullPaymentsStorage seam. */
  noPaymentsSeam?: boolean;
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
    paymentsWrites: [],
    cancelCommands: [],
    republish: [],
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
    requestPortalRepublish: () => {
      spies.republish.push(1);
    },
    // Push 19: cancel fake mirrors the production Firestore read-then-write:
    // the target's live status is read from cancelTargets; only a
    // still-pending target is marked rejected.
    cancelTeacherCommand: async (targetCommandId: string) => {
      spies.cancelCommands.push(targetCommandId);
      const target = (opts?.cancelTargets ?? {})[targetCommandId];
      if (!target) return { ok: false, message: 'الأمر غير موجود.' };
      if (target.status !== 'pending') {
        const message =
          target.status === 'applied'
            ? 'الأمر المستهدف تم تنفيذه بالفعل.'
            : target.status === 'rejected'
              ? 'الأمر المستهدف مرفوض بالفعل.'
              : 'الأمر المستهدف منتهي الصلاحية.';
        return { ok: false, status: target.status, message };
      }
      target.status = 'rejected';
      return { ok: true, status: 'rejected' as TeacherCommandStatus };
    },
  };
  // Push 19: stateful fake for ctx.updateFullPaymentsStorage — applies the
  // updater to a local copy of the full payments list and returns it, so
  // the executors' writes (and the dedup-drop check) are observable.
  let fullPayments: PaymentRecord[] = payments.map((p) => ({ ...p }));
  const updateFullPaymentsStorage = opts?.noPaymentsSeam
    ? undefined
    : async (updater: (all: PaymentRecord[]) => PaymentRecord[]): Promise<PaymentRecord[]> => {
        fullPayments = updater(fullPayments.map((p) => ({ ...p })));
        spies.paymentsWrites.push(fullPayments.map((p) => p.id));
        return fullPayments.map((p) => ({ ...p }));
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
      const g = groups.find((x) => x.id === id);
      if (g) Object.assign(g, updates);
    },
    addLesson: () => [],
    updateLesson: (id: string, updates: Partial<Lesson>) => {
      spies.updateLesson.push({ id, updates });
      // Push 16: the executor verifies against ctx.lessons, so the spy
      // must apply the move — otherwise every moved lesson looks leftover.
      const l = lessons.find((x) => x.id === id);
      if (l) Object.assign(l, updates);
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
    updateFullPaymentsStorage,
    app: {
      teacherCommandServices: services,
      saveLernstudioSet: services.saveLernstudioSet,
      lernstudioSets: sets,
      profile: { displayNameAr: 'أ. عبد الرحمن' },
    },
  } as unknown as TeacherCommandContext;
  return { ctx, spies, services, sets, assignments, cycles, paymentsStore: () => fullPayments };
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

/* ---------------------------------- change_group_time: store harness (push 16)
 * Stateful fake store mirroring the real updateFullLessonsStorage queue
 * (serialized promise chain + real dedup/resequence) so the executor's
 * orchestration can be tested end-to-end without React. The fake
 * updateGroup/deleteFuture/generate use the REAL slot math
 * (getGroupScheduleSlots / buildLessonSlotSet) and the REAL modifiable
 * predicate (scheduled + no report attendance/notes), verbatim from
 * src/context/AppContext.tsx. */

function makeSession(partial: Partial<GroupWeeklySession> & { id: string }): GroupWeeklySession {
  return {
    groupId: 'g1',
    weekday: 5,
    weekdayName: 'Friday',
    startTime: '08:00',
    durationMinutes: 60,
    timezone: 'Africa/Cairo',
    recurrence: 'weekly',
    sessionCode: 'ABD-FRI-0800',
    standardizedTitle: 'Friday - 08:00 - Abdullah Ahmed',
    meetingSource: 'zoom_api',
    syncState: 'synced',
    zoomMeetingId: '123456789',
    zoomJoinUrl: 'https://zoom.us/j/123456789',
    calendarEventUid: 'gluck-session-sess1@glueck.app',
    googleCalendarEventId: 'cal-event-1',
    calendarSyncStatus: 'synced',
    ...partial,
  } as GroupWeeklySession;
}

function makePaidLesson(partial: Partial<Lesson> & { id: string }): Lesson {
  return makeLesson({
    amountDue: 200,
    amountPaid: 200,
    paymentStatus: 'paid',
    studentPayments: {
      s1: { studentId: 's1', studentName: 'عبد الله', paymentStatus: 'paid', amountPaid: 200, amountDue: 200 },
    } as never,
    ...partial,
  });
}

function makeStoreCtx(opts: { group: Group; lessons: Lesson[]; sessions?: GroupWeeklySession[] }): {
  ctx: TeacherCommandContext;
  storeLessons: () => Lesson[];
  storeGroups: () => Group[];
  storeSessions: () => GroupWeeklySession[];
  spies: {
    updateLesson: Array<{ id: string; updates: Partial<Lesson> }>;
    deleteLesson: string[];
    updateGroup: Array<{ id: string; updates: Partial<Group> }>;
    deleteFuture: Array<{ groupId: string; fromDate: string }>;
    generate: Array<{ groupId: string; days: string[]; time: string; numWeeks?: number }>;
    patchZoom: Array<{ session: GroupWeeklySession; newDate: string; newTime: string; durationMinutes: number }>;
    applySessions: Array<GroupWeeklySession[]>;
    syncCalendar: Array<{ session: GroupWeeklySession; allSessions: GroupWeeklySession[] }>;
  };
} {
  const students: Student[] = [makeStudent({ id: 's1', name: 'عبد الله', grade: 'Grade 4', groupId: 'g1' })];
  let storeGroups: Group[] = [{ ...opts.group }];
  let storeLessons: Lesson[] = opts.lessons.map((l) => ({ ...l }));
  let storeSessions: GroupWeeklySession[] = (opts.sessions ?? []).map((s) => ({ ...s }));
  const spies = {
    updateLesson: [] as Array<{ id: string; updates: Partial<Lesson> }>,
    deleteLesson: [] as string[],
    updateGroup: [] as Array<{ id: string; updates: Partial<Group> }>,
    deleteFuture: [] as Array<{ groupId: string; fromDate: string }>,
    generate: [] as Array<{ groupId: string; days: string[]; time: string; numWeeks?: number }>,
    patchZoom: [] as Array<{ session: GroupWeeklySession; newDate: string; newTime: string; durationMinutes: number }>,
    applySessions: [] as Array<GroupWeeklySession[]>,
    syncCalendar: [] as Array<{ session: GroupWeeklySession; allSessions: GroupWeeklySession[] }>,
  };
  let queue: Promise<void> = Promise.resolve();
  const stamp = <T>(item: T): T => ({
    ...item,
    updatedAt: Date.now(),
    version: (((item as unknown as { version?: number }).version || 0) + 1),
  });
  const runOp = (updater: (all: Lesson[]) => Lesson[]): Promise<void> => {
    const op = queue.then(() => {
      const next = updater(storeLessons);
      const seen = new Set<string>();
      const byId: Lesson[] = [];
      for (let i = next.length - 1; i >= 0; i--) {
        const item = next[i];
        if (item && item.id && !seen.has(item.id)) {
          seen.add(item.id);
          byId.unshift(item);
        }
      }
      storeLessons = deduplicateLessonList(byId, students as never).deduplicated as Lesson[];
    });
    queue = op.catch(() => {});
    return op;
  };
  const groupOf = (id: string): Group | undefined => storeGroups.find((g) => g.id === id);
  const isModifiable = (l: Lesson): boolean =>
    l.status === 'scheduled' &&
    (!l.report || (!(l.report as { attendanceStatus?: unknown }).attendanceStatus && !(l.report as { teacherNotes?: unknown }).teacherNotes));
  const genLessons = (group: Group, days: string[], defaultTime: string, numWeeks: number, customDayTimes?: Record<string, string>): Lesson[] => {
    const effective: Group = {
      ...group,
      scheduleDays: days && days.length > 0 ? days : group.scheduleDays,
      scheduleTime: defaultTime || group.scheduleTime,
      scheduleDayTimes: customDayTimes || group.scheduleDayTimes,
    };
    const slots = getGroupScheduleSlots(effective);
    if (slots.length === 0) return [];
    const active = storeLessons.filter((l) => !l.deleted && l.status !== 'cancelled');
    const slotSet = buildLessonSlotSet(active as never);
    const count = active.filter((l) => l.groupId === group.id).length;
    const perSession = Math.round((group.monthlyPackagePrice || 0) / (group.sessionCount || 4));
    const out: Lesson[] = [];
    const today = new Date();
    for (let off = 0; off < numWeeks * 7; off++) {
      const d = new Date(today);
      d.setDate(today.getDate() + off);
      for (const s of slots) {
        if (getDayNumber(s.day) !== d.getDay()) continue;
        const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        const t = s.time || defaultTime || '17:00';
        const key = makeLessonSlotKey(group.id, dateStr, t);
        if (slotSet.has(key)) continue;
        slotSet.add(key);
        out.push(stamp({
          id: `l_auto_${group.id}_${dateStr}_${t.replace(':', '')}`,
          isAutoGenerated: true,
          groupId: group.id,
          groupName: group.name,
          title: `${group.name} Lektion`,
          date: dateStr,
          time: t,
          durationMinutes: group.lessonDurationMinutes || 60,
          type: group.type,
          grade: group.grade,
          sessionNumber: ((((group.startingSessionNumber || 1) - 1 + count + out.length) % (group.sessionCount || 4)) + 1),
          totalSessionsInPackage: group.sessionCount || 4,
          status: 'scheduled',
          paymentStatus: group.type === 'offline' ? undefined : 'pending',
          amountDue: perSession,
          amountPaid: 0,
        } as unknown as Lesson) as Lesson);
      }
    }
    return out;
  };
  const updateLesson = (id: string, updates: Partial<Lesson>): Promise<void> => {
    spies.updateLesson.push({ id, updates });
    return runOp((all) => {
      let target: Lesson | undefined;
      const updated = all.map((l) => {
        if (l.id !== id) return l;
        const next = stamp({
          ...l,
          ...updates,
          ...((updates.date !== undefined || updates.time !== undefined) ? { isAutoGenerated: false } : {}),
        }) as Lesson;
        target = next;
        return next;
      });
      if (target && (updates.date !== undefined || updates.time !== undefined)) {
        const grp = groupOf(target.groupId);
        return resequenceScheduledLessonsAfterChange(updated, target, {
          group: grp,
          students: students as never,
          wrapMutation: stamp,
        }) as Lesson[];
      }
      return updated;
    });
  };
  const deleteLesson = (id: string): Promise<void> => {
    spies.deleteLesson.push(id);
    return runOp((all) => {
      const target = all.find((l) => l.id === id);
      const updated = all.map((l) => (l.id === id ? ({ ...stamp(l), deleted: true }) as Lesson : l));
      if (target && target.status !== 'cancelled') {
        const grp = groupOf(target.groupId);
        return resequenceScheduledLessonsAfterChange(updated, { ...target, deleted: true }, {
          group: grp,
          students: students as never,
          wrapMutation: stamp,
        }) as Lesson[];
      }
      return updated;
    });
  };
  const updateGroup = (id: string, updates: Partial<Group>): Promise<void> => {
    spies.updateGroup.push({ id, updates });
    const g = groupOf(id);
    if (!g) return Promise.resolve();
    Object.assign(g, updates);
    const todayStr = todayLocalDateStr();
    const newSlots = getGroupScheduleSlots(g);
    return runOp((all) => {
      let updated = all.map((l) => {
        if (l.groupId !== id || l.deleted) return l;
        if (l.date < todayStr) return l;
        const dayNum = new Date(`${l.date}T00:00:00`).getDay();
        const matches = newSlots.some((s) => getDayNumber(s.day) === dayNum && (s.time || '') === (l.time || ''));
        if (matches) return l;
        // Real AppContext sweep skips locked lessons (paid / reported).
        if ((l as { studentPayments?: Record<string, unknown> }).studentPayments && Object.keys((l as { studentPayments: Record<string, unknown> }).studentPayments).length > 0) return l;
        if ((l.amountPaid || 0) > 0) return l;
        return isModifiable(l) ? ({ ...stamp(l), deleted: true }) as Lesson : l;
      });
      const fresh = genLessons(
        g,
        (updates.scheduleDays as string[]) || g.scheduleDays || [],
        (updates.scheduleTime as string) || g.scheduleTime || '17:00',
        2,
        (updates.scheduleDayTimes as Record<string, string>) || g.scheduleDayTimes,
      );
      if (fresh.length > 0) {
        const ids = new Set(updated.map((l) => l.id));
        const slotSet = buildLessonSlotSet(updated as never);
        const add = fresh.filter((nl) => !ids.has(nl.id) && !slotSet.has(makeLessonSlotKey(nl.groupId || '', nl.date, nl.time)));
        if (add.length > 0) {
          updated = [...updated, ...add];
          updated = resequenceScheduledLessonsAfterChange(updated, { groupId: g.id, groupName: g.name }, {
            group: g,
            students: students as never,
            wrapMutation: stamp,
          }) as Lesson[];
        }
      }
      return updated;
    });
  };
  const deleteFutureGroupLessons = (groupId: string, fromDate: string): Promise<void> => {
    spies.deleteFuture.push({ groupId, fromDate });
    return runOp((all) => all.map((l) => {
      if (l.groupId !== groupId || l.deleted) return l;
      if (!(l.date >= fromDate)) return l;
      return isModifiable(l) ? ({ ...stamp(l), deleted: true }) as Lesson : l;
    }));
  };
  const generateGroupScheduleLessons = (
    groupId: string,
    days: string[],
    time: string,
    numWeeks = 8,
    customDayTimes?: Record<string, string>,
    groupOverride?: Group,
  ): Promise<void> => {
    spies.generate.push({ groupId, days, time, numWeeks });
    const g = groupOverride ?? groupOf(groupId);
    if (!g) return Promise.resolve();
    const fresh = genLessons(g, days, time, numWeeks, customDayTimes);
    if (fresh.length === 0) return Promise.resolve();
    return runOp((prev) => {
      const ids = new Set(prev.map((l) => l.id));
      const slotSet = buildLessonSlotSet(prev as never);
      const add = fresh.filter((nl) => !ids.has(nl.id) && !slotSet.has(makeLessonSlotKey(nl.groupId || '', nl.date, nl.time)));
      if (add.length === 0) return prev;
      let combined = [...prev, ...add];
      combined = resequenceScheduledLessonsAfterChange(combined, { groupId: g.id, groupName: g.name }, {
        group: g,
        students: students as never,
        wrapMutation: stamp,
      }) as Lesson[];
      return combined;
    });
  };
  const storeServices = {
    getGroupWeeklySessions: () => storeSessions.map((s) => ({ ...s })),
    applyZoomWorkspaceSnapshot: async (snapshot: { sessions?: GroupWeeklySession[] }) => {
      if (snapshot.sessions) {
        storeSessions = snapshot.sessions.map((s) => ({ ...s }));
        spies.applySessions.push(storeSessions);
      }
      return { ok: true, verified: true };
    },
    patchZoomMeetingForReschedule: async (params: { session: GroupWeeklySession; newDate: string; newTime: string; durationMinutes: number }) => {
      spies.patchZoom.push(params);
      return { ok: true, zoomMeetingId: params.session.zoomMeetingId || '', joinUrl: params.session.zoomJoinUrl || '' };
    },
    syncSessionToGoogleCalendar: async (params: { session: GroupWeeklySession; allSessions: GroupWeeklySession[] }) => {
      spies.syncCalendar.push(params);
      return { ok: true, updated: true, sessions: storeSessions };
    },
  };
  const initialLessons = opts.lessons.map((l) => ({ ...l }));
  const ctx = {
    students,
    groups: storeGroups,
    lessons: initialLessons,
    payments: [],
    addStudent: () => ({ id: 's_new' }) as Student,
    updateStudent: () => {},
    moveStudent: () => {},
    addGroup: (group: Omit<Group, 'id'>) => ({ ...group, id: 'g_new' }) as Group,
    updateGroup,
    addLesson: () => [],
    updateLesson,
    deleteLesson,
    cancelLesson: () => {},
    deleteFutureGroupLessons,
    generateGroupScheduleLessons,
    recordPayment: () => {},
    addPaymentRecord: () => {},
    markCyclePaymentPaid: async () => ({ ok: true }),
    getFullLessonsSnapshot: () => storeLessons.map((l) => ({ ...l })),
    app: { teacherCommandServices: storeServices },
  } as unknown as TeacherCommandContext;
  return {
    ctx,
    storeLessons: () => storeLessons.map((l) => ({ ...l })),
    storeGroups: () => storeGroups.map((g) => ({ ...g })),
    storeSessions: () => storeSessions.map((s) => ({ ...s })),
    spies,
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
await check('change_group_time: updates slot, moves lessons in place, regenerates 8 weeks, never blanket-deletes', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('change_group_time', { groupId: 'g1', weekday: 5, time: '17:00' }), ctx);
  assert.equal(res.ok, true);
  assert.equal(spies.updateGroup.length, 1);
  const updates = spies.updateGroup[0].updates;
  assert.deepEqual(updates.schedules, [{ day: 'Friday', time: '17:00' }]);
  assert.deepEqual(updates.scheduleDays, ['Friday']);
  assert.deepEqual(updates.scheduleDayTimes, { Friday: '17:00' });
  assert.equal(updates.scheduleTime, '17:00');
  // G3: no blanket delete — unchanged weekdays must never be wiped.
  assert.deepEqual(spies.deleteFuture, []);
  assert.equal(spies.generate.length, 1);
  assert.deepEqual(spies.generate[0].days, ['Friday']);
  assert.equal(spies.generate[0].time, '17:00');
  assert.equal(spies.generate[0].numWeeks, 8);
  // The scheduled Friday lesson moved in place (same id, new time);
  // the completed Thursday lesson was never touched.
  assert.deepEqual(spies.updateLesson, [{ id: 'l1', updates: { time: '17:00' } }]);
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

/* ------------------------------------------- change_group_time: day-name bug (push 16)
 * Live bug 2026-12-03: the executor's local dayNameToNumber knew English
 * + German-full only, so 'Fr' (what the app stores) and 'الجمعة' both
 * mapped to -1 and the Friday slot was APPENDED instead of replaced —
 * the group then held both times and every regeneration recreated the
 * old-time lessons, so Abdo's manual deletes never stuck. */
await check('change_group_time: Arabic-day group (الجمعة) is REPLACED, not appended', async () => {
  const { ctx, spies } = makeCtx({
    groups: [
      makeGroup({
        id: 'g1',
        name: 'Yemna',
        schedules: [{ day: 'الجمعة', time: '16:00' }],
        scheduleDays: ['الجمعة'],
        scheduleDayTimes: { 'الجمعة': '16:00' },
        scheduleTime: '16:00',
      }),
      makeGroup({ id: 'g2', name: 'Samstag', grade: 'Grade 11', scheduleDays: ['Saturday'], scheduleTime: '10:00' }),
    ],
  });
  const res = await executeTeacherCommand(makeCmd('change_group_time', { groupId: 'g1', weekday: 5, time: '13:00' }), ctx);
  assert.equal(res.ok, true);
  assert.equal(spies.updateGroup.length, 1);
  const updates = spies.updateGroup[0].updates;
  assert.deepEqual(updates.schedules, [{ day: 'الجمعة', time: '13:00' }]);
  assert.deepEqual(updates.scheduleDays, ['الجمعة']);
  assert.deepEqual(updates.scheduleDayTimes, { 'الجمعة': '13:00' });
  assert.equal(updates.scheduleTime, '13:00');
});

await check('change_group_time: German-short group (Fr) is REPLACED, not appended', async () => {
  const { ctx, spies } = makeCtx({
    groups: [
      makeGroup({
        id: 'g1',
        name: 'Abdullah Ahmed',
        schedules: [{ day: 'Fr', time: '08:00' }],
        scheduleDays: ['Fr'],
        scheduleDayTimes: { Fr: '08:00' },
        scheduleTime: '08:00',
      }),
      makeGroup({ id: 'g2', name: 'Samstag', grade: 'Grade 11', scheduleDays: ['Saturday'], scheduleTime: '10:00' }),
    ],
  });
  const res = await executeTeacherCommand(makeCmd('change_group_time', { groupId: 'g1', weekday: 5, time: '07:30' }), ctx);
  assert.equal(res.ok, true);
  const updates = spies.updateGroup[0].updates;
  assert.deepEqual(updates.schedules, [{ day: 'Fr', time: '07:30' }]);
  assert.deepEqual(updates.scheduleDays, ['Fr']);
  assert.deepEqual(updates.scheduleDayTimes, { Fr: '07:30' });
  assert.equal(updates.scheduleTime, '07:30');
});

await check('change_group_time: moves Friday lessons in place — no 08:00 left, numbers 3/4 + 4/4 intact', async () => {
  const group = makeGroup({
    id: 'g1',
    name: 'Abdullah Ahmed',
    schedules: [{ day: 'Fr', time: '08:00' }],
    scheduleDays: ['Fr'],
    scheduleDayTimes: { Fr: '08:00' },
    scheduleTime: '08:00',
    monthlyPackagePrice: 800,
    sessionCount: 4,
    startingSessionNumber: 1,
  });
  const h = makeStoreCtx({
    group,
    lessons: [
      makeLesson({ id: 'l_p1', date: '2026-11-20', time: '08:00', status: 'completed', sessionNumber: 1 }),
      makeLesson({ id: 'l_p2', date: '2026-11-27', time: '08:00', status: 'completed', sessionNumber: 2 }),
      makePaidLesson({ id: 'l_f1', date: '2026-12-04', time: '08:00', status: 'scheduled', sessionNumber: 3 }),
      makePaidLesson({ id: 'l_f2', date: '2026-12-11', time: '08:00', status: 'scheduled', sessionNumber: 4 }),
    ],
    sessions: [makeSession({ id: 'sess1' })],
  });
  const res = await executeTeacherCommand(makeCmd('change_group_time', { groupId: 'g1', weekday: 5, time: '07:30' }), h.ctx);
  assert.equal(res.ok, true);
  const live = h.storeLessons().filter((l) => !l.deleted && l.status !== 'cancelled');
  // No old-time lesson survives on any future date.
  assert.equal(live.filter((l) => l.groupId === 'g1' && l.date >= '2026-12-03' && l.time === '08:00').length, 0);
  // Same records, moved in place — ids, payment stamps and numbers kept.
  const dec4 = live.find((l) => l.date === '2026-12-04');
  const dec11 = live.find((l) => l.date === '2026-12-11');
  assert.equal(dec4?.id, 'l_f1');
  assert.equal(dec4?.time, '07:30');
  assert.equal(dec4?.sessionNumber, 3);
  assert.equal(dec4?.amountPaid, 200);
  assert.ok((dec4?.studentPayments as Record<string, unknown>)?.s1);
  assert.equal(dec11?.id, 'l_f2');
  assert.equal(dec11?.time, '07:30');
  assert.equal(dec11?.sessionNumber, 4);
  // Exactly one lesson per Friday (no duplicates).
  assert.equal(live.filter((l) => l.date === '2026-12-04').length, 1);
  assert.equal(live.filter((l) => l.date === '2026-12-11').length, 1);
  // The group holds exactly one Friday slot now.
  assert.deepEqual(h.storeGroups()[0].schedules, [{ day: 'Fr', time: '07:30' }]);
  // Zoom: the recurring Friday meeting is patched once, same meeting.
  assert.equal(h.spies.patchZoom.length, 1);
  assert.equal(h.spies.patchZoom[0].newDate, '2026-12-04');
  assert.equal(h.spies.patchZoom[0].newTime, '07:30');
  assert.equal(h.spies.patchZoom[0].session.zoomMeetingId, '123456789');
  // Local session record moved too (new time + title), so Calendar sees it.
  const sess = h.storeSessions()[0];
  assert.equal(sess.startTime, '07:30');
  assert.equal(sess.standardizedTitle, 'Friday - 07:30 - Abdullah Ahmed');
  // Google Calendar: the existing event is updated once, never duplicated.
  assert.equal(h.spies.syncCalendar.length, 1);
  assert.equal(h.spies.syncCalendar[0].session.id, 'sess1');
  assert.match(res.message, /Zoom/);
  assert.match(res.message, /Google Calendar/);
});

await check('change_group_time: repair — already-broken group converges, originals kept, fresh dupes deleted', async () => {
  const group = makeGroup({
    id: 'g1',
    name: 'Abdullah Ahmed',
    schedules: [{ day: 'Fr', time: '08:00' }, { day: 'Friday', time: '07:30' }],
    scheduleDays: ['Fr', 'Friday'],
    scheduleDayTimes: { Fr: '08:00', Friday: '07:30' },
    scheduleTime: '08:00',
    monthlyPackagePrice: 800,
    sessionCount: 4,
    startingSessionNumber: 1,
  });
  const h = makeStoreCtx({
    group,
    lessons: [
      makeLesson({ id: 'l_p1', date: '2026-11-20', time: '08:00', status: 'completed', sessionNumber: 1 }),
      makeLesson({ id: 'l_p2', date: '2026-11-27', time: '08:00', status: 'completed', sessionNumber: 2 }),
      makeLesson({ id: 'l_n1', date: '2026-12-04', time: '07:30', status: 'scheduled', sessionNumber: 3, amountPaid: 0 }),
      makePaidLesson({ id: 'l_o1', date: '2026-12-04', time: '08:00', status: 'scheduled', sessionNumber: 4 }),
      makeLesson({ id: 'l_n2', date: '2026-12-11', time: '07:30', status: 'scheduled', sessionNumber: 1, amountPaid: 0 }),
      makePaidLesson({ id: 'l_o2', date: '2026-12-11', time: '08:00', status: 'scheduled', sessionNumber: 2 }),
    ],
    sessions: [makeSession({ id: 'sess1' })],
  });
  const res = await executeTeacherCommand(makeCmd('change_group_time', { groupId: 'g1', weekday: 5, time: '07:30' }), h.ctx);
  assert.equal(res.ok, true);
  // The stale slot is gone from the group itself.
  assert.deepEqual(h.storeGroups()[0].schedules, [{ day: 'Fr', time: '07:30' }]);
  assert.deepEqual(h.storeGroups()[0].scheduleDays, ['Fr']);
  const live = h.storeLessons().filter((l) => !l.deleted && l.status !== 'cancelled');
  assert.equal(live.filter((l) => l.groupId === 'g1' && l.date >= '2026-12-03' && l.time === '08:00').length, 0);
  assert.equal(live.filter((l) => l.date === '2026-12-04').length, 1);
  assert.equal(live.filter((l) => l.date === '2026-12-11').length, 1);
  const dec4 = live.find((l) => l.date === '2026-12-04');
  const dec11 = live.find((l) => l.date === '2026-12-11');
  // The ORIGINAL records survive (payment stamps intact), the fresh regen dupes are gone.
  assert.equal(dec4?.id, 'l_o1');
  assert.equal(dec4?.time, '07:30');
  assert.equal(dec4?.sessionNumber, 3);
  assert.equal(dec4?.amountPaid, 200);
  assert.equal(dec11?.id, 'l_o2');
  assert.equal(dec11?.time, '07:30');
  assert.equal(dec11?.sessionNumber, 4);
  assert.equal(dec11?.amountPaid, 200);
  assert.ok(h.spies.deleteLesson.includes('l_n1'));
  assert.ok(h.spies.deleteLesson.includes('l_n2'));
  assert.equal(h.spies.patchZoom.length, 1);
  assert.equal(h.spies.syncCalendar.length, 1);
});

await check('change_group_time: a deleted old lesson is NOT regenerated (slot is gone)', async () => {
  const group = makeGroup({
    id: 'g1',
    name: 'Abdullah Ahmed',
    schedules: [{ day: 'Fr', time: '08:00' }],
    scheduleDays: ['Fr'],
    scheduleDayTimes: { Fr: '08:00' },
    scheduleTime: '08:00',
    monthlyPackagePrice: 800,
    sessionCount: 4,
    startingSessionNumber: 1,
  });
  const h = makeStoreCtx({
    group,
    lessons: [
      makeLesson({ id: 'l_p1', date: '2026-11-20', time: '08:00', status: 'completed', sessionNumber: 1 }),
      makePaidLesson({ id: 'l_f1', date: '2026-12-04', time: '08:00', status: 'scheduled', sessionNumber: 3 }),
    ],
    sessions: [makeSession({ id: 'sess1' })],
  });
  const res = await executeTeacherCommand(makeCmd('change_group_time', { groupId: 'g1', weekday: 5, time: '07:30' }), h.ctx);
  assert.equal(res.ok, true);
  // Simulate the rolling-window regeneration pass twice: nothing at 08:00 may come back.
  await h.ctx.generateGroupScheduleLessons('g1', ['Fr'], '07:30', 2);
  await h.ctx.generateGroupScheduleLessons('g1', ['Fr'], '07:30', 2);
  const live = h.storeLessons().filter((l) => !l.deleted && l.status !== 'cancelled');
  assert.equal(live.filter((l) => l.groupId === 'g1' && l.time === '08:00' && l.date >= '2026-12-03').length, 0);
  assert.equal(live.filter((l) => l.date === '2026-12-04').length, 1);
  assert.equal(live.find((l) => l.date === '2026-12-04')?.time, '07:30');
});

await check('change_group_time: G3 — UNCHANGED weekday (Saturday) lessons survive untouched, no blanket delete', async () => {
  const group = makeGroup({
    id: 'g1',
    name: 'Abdullah Ahmed',
    schedules: [{ day: 'Fr', time: '08:00' }, { day: 'Sa', time: '10:00' }],
    scheduleDays: ['Fr', 'Sa'],
    scheduleDayTimes: { Fr: '08:00', Sa: '10:00' },
    monthlyPackagePrice: 800,
    sessionCount: 4,
    startingSessionNumber: 1,
  });
  const h = makeStoreCtx({
    group,
    lessons: [
      makeLesson({ id: 'l_p1', date: '2026-11-20', time: '08:00', status: 'completed', sessionNumber: 1 }),
      makeLesson({ id: 'l_p2', date: '2026-11-27', time: '08:00', status: 'completed', sessionNumber: 2 }),
      makePaidLesson({ id: 'l_f1', date: '2026-12-04', time: '08:00', status: 'scheduled', sessionNumber: 3 }),
      // Realistic auto-generated ids: in production Saturday lessons ARE
      // l_auto_<group>_<date>_<time> — exactly the ids the blanket
      // delete+regen collides with (tombstone id == regenerated id).
      makeLesson({ id: 'l_auto_g1_2026-12-05_1000', date: '2026-12-05', time: '10:00', status: 'scheduled', sessionNumber: 4, amountPaid: 0 }),
      makePaidLesson({ id: 'l_f2', date: '2026-12-11', time: '08:00', status: 'scheduled', sessionNumber: 1 }),
      makeLesson({ id: 'l_auto_g1_2026-12-12_1000', date: '2026-12-12', time: '10:00', status: 'scheduled', sessionNumber: 2, amountPaid: 0 }),
    ],
    sessions: [makeSession({ id: 'sess1' })],
  });
  const res = await executeTeacherCommand(makeCmd('change_group_time', { groupId: 'g1', weekday: 5, time: '07:30' }), h.ctx);
  assert.equal(res.ok, true);
  // G3: the blanket delete never runs — that is what used to wipe the
  // other weekdays (regenerated lessons collide on deterministic ids
  // with the just-soft-deleted tombstones and are filtered out).
  assert.deepEqual(h.spies.deleteFuture, []);
  const live = h.storeLessons().filter((l) => !l.deleted && l.status !== 'cancelled');
  // Saturday lessons: same records, same times, still there.
  const sat5 = live.find((l) => l.date === '2026-12-05');
  const sat12 = live.find((l) => l.date === '2026-12-12');
  assert.equal(sat5?.id, 'l_auto_g1_2026-12-05_1000');
  assert.equal(sat5?.time, '10:00');
  assert.equal(sat12?.id, 'l_auto_g1_2026-12-12_1000');
  assert.equal(sat12?.time, '10:00');
  assert.equal(live.filter((l) => l.date === '2026-12-05').length, 1);
  assert.equal(live.filter((l) => l.date === '2026-12-12').length, 1);
  // Friday lessons moved in place to the new time.
  assert.equal(live.find((l) => l.date === '2026-12-04')?.id, 'l_f1');
  assert.equal(live.find((l) => l.date === '2026-12-04')?.time, '07:30');
  assert.equal(live.find((l) => l.date === '2026-12-11')?.id, 'l_f2');
  assert.equal(live.find((l) => l.date === '2026-12-11')?.time, '07:30');
  // No old-time lesson survives anywhere.
  assert.equal(live.filter((l) => l.groupId === 'g1' && l.date >= '2026-12-03' && l.time === '08:00').length, 0);
  // Both weekdays still in the group.
  assert.deepEqual(h.storeGroups()[0].schedules, [
    { day: 'Fr', time: '07:30' },
    { day: 'Sa', time: '10:00' },
  ]);
  // Exactly one Zoom patch (Friday only) and one Calendar update.
  assert.equal(h.spies.patchZoom.length, 1);
  assert.equal(h.spies.syncCalendar.length, 1);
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

await check('record_payment: already-paid same amount TODAY refuses — no second record (push 17)', async () => {
  const today = todayLocalDateStr();
  const { ctx, spies } = makeCtx({
    payments: [makePayment({ id: 'p_paid', studentId: 's1', amountDue: 400, amountPaid: 400, status: 'paid', paidDate: today, lessonIds: ['l1'], lessonDates: ['2026-12-04'] })]
  });
  const res = await executeTeacherCommand(makeCmd('record_payment', { studentId: 's1', amount: 400 }), ctx);
  assert.equal(res.ok, false);
  assert.match(res.message || '', /مسجَّل بالفعل/);
  assert.equal(spies.addPaymentRecord.length, 0);
  assert.equal(spies.markCycle.length, 0);
  assert.equal(spies.recordPayment.length, 0);
});

await check('record_payment: same amount paid on ANOTHER day still creates a record (guard is same-day only)', async () => {
  const { ctx, spies } = makeCtx({
    payments: [makePayment({ id: 'p_paid', studentId: 's1', amountDue: 400, amountPaid: 400, status: 'paid', paidDate: '2026-11-30', lessonIds: ['l1'], lessonDates: ['2026-11-30'] })]
  });
  const res = await executeTeacherCommand(makeCmd('record_payment', { studentId: 's1', amount: 400 }), ctx);
  assert.equal(res.ok, true);
  assert.equal(spies.addPaymentRecord.length, 1);
});

await check('record_payment: different amount paid today still creates a record (guard is same-amount only)', async () => {
  const today = todayLocalDateStr();
  const { ctx, spies } = makeCtx({
    payments: [makePayment({ id: 'p_paid', studentId: 's1', amountDue: 400, amountPaid: 400, status: 'paid', paidDate: today, lessonIds: ['l1'], lessonDates: ['2026-12-04'] })]
  });
  const res = await executeTeacherCommand(makeCmd('record_payment', { studentId: 's1', amount: 500 }), ctx);
  assert.equal(res.ok, true);
  assert.equal(spies.addPaymentRecord.length, 1);
  assert.equal(spies.addPaymentRecord[0].amountPaid, 500);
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

/* ------------------------------------------- push 19: payment records */
function makePaidRecord(partial: Partial<PaymentRecord> & { id: string }): PaymentRecord {
  return makePayment({
    studentId: 's1',
    amountDue: 1600,
    amountPaid: 1600,
    status: 'paid',
    paidDate: '2026-11-30',
    lessonIds: ['l1'],
    lessonDates: ['2026-12-04'],
    ...partial,
  });
}

await check('update_payment_record: lowering a paid record → partial, remaining recomputed', async () => {
  const { ctx, paymentsStore } = makeCtx({ payments: [makePaidRecord({ id: 'p1' })] });
  const res = await executeTeacherCommand(
    makeCmd('update_payment_record', { recordId: 'p1', amount: 1200 }),
    ctx,
  );
  assert.equal(res.ok, true);
  assert.ok(res.message.includes('علي'), 'message names the student');
  assert.ok(res.message.includes('1600'), 'message shows the old amount');
  assert.ok(res.message.includes('1200'), 'message shows the new amount');
  assert.ok(res.message.includes('جزئي'), 'message states the partial consequence');
  const saved = paymentsStore().find((p) => p.id === 'p1')!;
  assert.equal(saved.amountPaid, 1200);
  assert.equal(saved.status, 'partial');
  assert.equal(saved.remainingBalance, 400);
  assert.equal(saved.paidDate, '2026-11-30');
});

await check('update_payment_record: amount 0 → pending + paidDate cleared (never paid on 0)', async () => {
  const { ctx, paymentsStore } = makeCtx({ payments: [makePaidRecord({ id: 'p1' })] });
  const res = await executeTeacherCommand(
    makeCmd('update_payment_record', { recordId: 'p1', amount: 0 }),
    ctx,
  );
  assert.equal(res.ok, true);
  assert.ok(res.message.includes('غير مدفوع'), 'message states the record is unpaid now');
  const saved = paymentsStore().find((p) => p.id === 'p1')!;
  assert.equal(saved.amountPaid, 0);
  assert.equal(saved.status, 'pending');
  assert.equal(saved.paidDate, undefined);
  assert.equal(saved.remainingBalance, 1600);
});

await check('update_payment_record: pending record raised to the full due → paid with today as date', async () => {
  const { ctx, paymentsStore } = makeCtx({
    payments: [makePayment({ id: 'p1', studentId: 's1', amountDue: 1600, amountPaid: 0, status: 'pending' })],
  });
  const res = await executeTeacherCommand(
    makeCmd('update_payment_record', { recordId: 'p1', amount: 1600 }),
    ctx,
  );
  assert.equal(res.ok, true);
  const saved = paymentsStore().find((p) => p.id === 'p1')!;
  assert.equal(saved.status, 'paid');
  assert.equal(saved.paidDate, todayLocalDateStr());
  assert.equal(saved.remainingBalance, 0);
});

await check('update_payment_record: date-only edit keeps amount and status', async () => {
  const { ctx, paymentsStore } = makeCtx({ payments: [makePaidRecord({ id: 'p1' })] });
  const res = await executeTeacherCommand(
    makeCmd('update_payment_record', { recordId: 'p1', paidDate: '2026-12-01' }),
    ctx,
  );
  assert.equal(res.ok, true);
  const saved = paymentsStore().find((p) => p.id === 'p1')!;
  assert.equal(saved.paidDate, '2026-12-01');
  assert.equal(saved.amountPaid, 1600);
  assert.equal(saved.status, 'paid');
});

await check('update_payment_record: invalid paidDate fails', async () => {
  const { ctx, spies } = makeCtx({ payments: [makePaidRecord({ id: 'p1' })] });
  const res = await executeTeacherCommand(
    makeCmd('update_payment_record', { recordId: 'p1', paidDate: '2026-13-40' }),
    ctx,
  );
  assert.equal(res.ok, false);
  assert.equal(spies.paymentsWrites.length, 0);
});

await check('update_payment_record: missing record fails', async () => {
  const { ctx, spies } = makeCtx({ payments: [makePaidRecord({ id: 'p1' })] });
  const res = await executeTeacherCommand(
    makeCmd('update_payment_record', { recordId: 'p-missing', amount: 100 }),
    ctx,
  );
  assert.equal(res.ok, false);
  assert.ok(res.message.includes('غير موجود'));
  assert.equal(spies.paymentsWrites.length, 0);
});

await check('update_payment_record: missing seam fails honestly', async () => {
  const { ctx } = makeCtx({ payments: [makePaidRecord({ id: 'p1' })], noPaymentsSeam: true });
  const res = await executeTeacherCommand(
    makeCmd('update_payment_record', { recordId: 'p1', amount: 1200 }),
    ctx,
  );
  assert.equal(res.ok, false);
  assert.ok(res.message.includes('مسار التعديل غير متاح'));
});

await check('delete_payment_record: soft-deletes, names lessons + unpaid consequence', async () => {
  const { ctx, paymentsStore } = makeCtx({ payments: [makePaidRecord({ id: 'p1' })] });
  const res = await executeTeacherCommand(makeCmd('delete_payment_record', { recordId: 'p1' }), ctx);
  assert.equal(res.ok, true);
  assert.ok(res.message.includes('علي'), 'message names the student');
  assert.ok(res.message.includes('1600'), 'message names the amount');
  assert.ok(res.message.includes('2026-11-30'), 'message names the date');
  assert.ok(res.message.includes('2026-12-04'), 'message names the affected lesson date');
  assert.ok(res.message.includes('غير مدفوعة'), 'message states the lessons are unpaid now');
  assert.ok(!res.message.includes('حتى إعادة حفظ التقرير'), 'no report caveat when the report does not say paid');
  const saved = paymentsStore().find((p) => p.id === 'p1')!;
  assert.equal(saved.deleted, true);
});

await check('delete_payment_record: report still says paid → portal caveat in the message', async () => {
  const lessons = [
    makeLesson({
      id: 'l2',
      date: '2026-12-03',
      groupId: 'g1',
      status: 'completed',
      report: { studentPayments: { s1: { status: 'paid', amount: 400 } } } as never,
    }),
  ];
  const { ctx } = makeCtx({
    lessons,
    payments: [makePaidRecord({ id: 'p1', lessonIds: ['l2'], lessonDates: ['2026-12-03'] })],
  });
  const res = await executeTeacherCommand(makeCmd('delete_payment_record', { recordId: 'p1' }), ctx);
  assert.equal(res.ok, true);
  assert.ok(res.message.includes('حتى إعادة حفظ التقرير'), 'message warns the portal may still show the payment');
});

await check('delete_payment_record: missing and already-deleted records fail', async () => {
  const { ctx } = makeCtx({
    payments: [makePaidRecord({ id: 'p1' }), makePaidRecord({ id: 'p2', deleted: true })],
  });
  const missing = await executeTeacherCommand(makeCmd('delete_payment_record', { recordId: 'p-nope' }), ctx);
  assert.equal(missing.ok, false);
  const gone = await executeTeacherCommand(makeCmd('delete_payment_record', { recordId: 'p2' }), ctx);
  assert.equal(gone.ok, false);
  assert.ok(gone.message.includes('محذوف'));
});

await check('delete_payment_record: missing seam fails honestly', async () => {
  const { ctx, paymentsStore } = makeCtx({ payments: [makePaidRecord({ id: 'p1' })], noPaymentsSeam: true });
  const res = await executeTeacherCommand(makeCmd('delete_payment_record', { recordId: 'p1' }), ctx);
  assert.equal(res.ok, false);
  assert.ok(res.message.includes('مسار التعديل غير متاح'));
  assert.equal(paymentsStore().find((p) => p.id === 'p1')!.deleted, undefined);
});

/* -------------------------------------------------- push 19: update_student */
await check('update_student: old → new per field, price maps to customBundlePrice, republish requested', async () => {
  const { ctx, spies } = makeCtx({
    students: [
      makeStudent({ id: 's1', name: 'علي', parentPhone: '01000000001', customBundlePrice: 1600, paymentPlan: '4_lessons', bundleSize: 4 }),
    ],
  });
  const res = await executeTeacherCommand(
    makeCmd('update_student', { studentId: 's1', name: 'علي أحمد', packagePrice: 1800, bundleSize: 8 }),
    ctx,
  );
  assert.equal(res.ok, true);
  assert.ok(res.message.includes('علي'), 'message names the student');
  assert.ok(res.message.includes('علي أحمد'), 'message shows the new name');
  assert.ok(res.message.includes('1600'), 'message shows the old price');
  assert.ok(res.message.includes('1800'), 'message shows the new price');
  assert.ok(res.message.includes('الدورات القادمة'), 'price change notes where it applies');
  assert.deepEqual(spies.updateStudent, [
    { id: 's1', updates: { name: 'علي أحمد', customBundlePrice: 1800, bundleSize: 8 } },
  ]);
  assert.equal(spies.republish.length, 1);
});

await check('update_student: paymentPlan + notes edit, missing student fails', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(
    makeCmd('update_student', { studentId: 's1', paymentPlan: '8_lessons', notes: 'يدفع نقدًا' }),
    ctx,
  );
  assert.equal(res.ok, true);
  assert.ok(res.message.includes('باقة 8 حصص'), 'message shows the new plan in Arabic');
  assert.deepEqual(spies.updateStudent, [
    { id: 's1', updates: { paymentPlan: '8_lessons', notes: 'يدفع نقدًا' } },
  ]);
  const missing = await executeTeacherCommand(
    makeCmd('update_student', { studentId: 's-nope', name: 'غائب' }),
    ctx,
  );
  assert.equal(missing.ok, false);
  assert.ok(missing.message.includes('غير موجود'));
});

/* --------------------------------------- push 19: cancel_pending_command */
await check('cancel_pending_command: pending target → rejected, message names type + student', async () => {
  const cancelTargets = { cmd_target_1: { status: 'pending' as TeacherCommandStatus } };
  const { ctx, spies } = makeCtx({ cancelTargets });
  const res = await executeTeacherCommand(
    makeCmd('cancel_pending_command', {
      targetCommandId: 'cmd_target_1',
      targetSummary: { type: 'record_payment', studentName: 'علي', createdAt: '2026-12-03T05:00:00.000Z' },
    }),
    ctx,
  );
  assert.equal(res.ok, true);
  assert.ok(res.message.includes('تسجيل دفع'), 'message names the target type in Arabic');
  assert.ok(res.message.includes('علي'), 'message names the target student');
  assert.deepEqual(spies.cancelCommands, ['cmd_target_1']);
  assert.equal(cancelTargets.cmd_target_1.status, 'rejected');
});

await check('cancel_pending_command: non-pending targets fail honestly naming the actual status', async () => {
  const cancelTargets: Record<string, { status: TeacherCommandStatus }> = {
    t_applied: { status: 'applied' },
    t_rejected: { status: 'rejected' },
    t_failed: { status: 'failed' },
  };
  const { ctx } = makeCtx({ cancelTargets });
  const applied = await executeTeacherCommand(
    makeCmd('cancel_pending_command', { targetCommandId: 't_applied' }),
    ctx,
  );
  assert.equal(applied.ok, false);
  assert.ok(applied.message.includes('تم تنفيذه بالفعل'));
  const rejected = await executeTeacherCommand(
    makeCmd('cancel_pending_command', { targetCommandId: 't_rejected' }),
    ctx,
  );
  assert.equal(rejected.ok, false);
  assert.ok(rejected.message.includes('مرفوض بالفعل'));
  const failed = await executeTeacherCommand(
    makeCmd('cancel_pending_command', { targetCommandId: 't_failed' }),
    ctx,
  );
  assert.equal(failed.ok, false);
  assert.ok(failed.message.includes('منتهي الصلاحية'));
  const missing = await executeTeacherCommand(
    makeCmd('cancel_pending_command', { targetCommandId: 't_missing' }),
    ctx,
  );
  assert.equal(missing.ok, false);
  assert.ok(missing.message.includes('غير موجود'));
});

await check('cancel_pending_command: self-cancel rejected + no-summary message falls back to the raw id', async () => {
  const cancelTargets = { cmd_target_1: { status: 'pending' as TeacherCommandStatus } };
  const { ctx, spies } = makeCtx({ cancelTargets });
  const self = await executeTeacherCommand(
    makeCmd('cancel_pending_command', { targetCommandId: 'cmd_cancel_pending_command' }),
    ctx,
  );
  assert.equal(self.ok, false);
  assert.ok(self.message.includes('نفسه'));
  assert.equal(spies.cancelCommands.length, 0);
  const noSummary = await executeTeacherCommand(
    makeCmd('cancel_pending_command', { targetCommandId: 'cmd_target_1' }),
    ctx,
  );
  assert.equal(noSummary.ok, true);
  assert.ok(noSummary.message.includes('cmd_target_1'), 'message falls back to the raw target id');
});

/* ------------------------------------------- W4: MCP sets CRUD tools */
function makeSetsCmd(type: string, payload: Record<string, unknown>): TeacherCommandDoc {
  return makeCmd(type as TeacherCommandType, payload);
}

/** ctx with NO set source at all (no overrides, no app set fields). */
function makeNoSourceCtx(bundle: CtxBundle): TeacherCommandContext {
  return { ...bundle.ctx, app: {} } as unknown as TeacherCommandContext;
}

await check('validateSetWordsInput: valid / >200 / denylist (de+ar) / empty german / non-array', () => {
  assert.equal(validateSetWordsInput([{ german: 'die Katze', arabic: 'القطة' }]).ok, true);
  assert.equal(validateSetWordsInput([]).ok, false);
  assert.equal(validateSetWordsInput('x').ok, false);
  const tooMany = validateSetWordsInput(Array.from({ length: 201 }, (_, i) => ({ german: `Wort${i}` })));
  assert.equal(tooMany.ok, false);
  assert.equal(validateSetWordsInput([{ german: 'Sex' }]).ok, false);
  assert.equal(validateSetWordsInput([{ german: 'die Schule', arabic: 'إباحية' }]).ok, false);
  assert.equal(validateSetWordsInput([{ german: '   ' }]).ok, false);
  assert.equal(validateSetWordsInput([{ arabic: 'قطة' }]).ok, false);
});

await check('create_set: school grade maps to grade + A1, message carries the new id', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(
    makeSetsCmd('create_set', { name: 'حيوانات', lesson: 'Tiere', grade: 'Grade 3' }),
    ctx,
  );
  assert.equal(res.ok, true);
  assert.equal(spies.saveLernstudioSet.length, 1);
  const set = spies.saveLernstudioSet[0];
  assert.equal(set.title, 'حيوانات');
  assert.equal(set.topic, 'Tiere');
  assert.equal(set.grade, 'Grade 3');
  assert.equal(set.level, 'A1');
  assert.equal(set.setKind, 'vocab');
  assert.equal(set.difficulty, 'easy');
  assert.equal(set.contentOrigin, 'teacher_created');
  assert.deepEqual(set.items, []);
  assert.ok(set.id.startsWith('set_mcp_'));
  assert.match(res.message, new RegExp(`\\(id: ${set.id}\\)`));
});

await check('create_set: CEFR A2 maps to level only, no grade field', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(
    makeSetsCmd('create_set', { name: 'ألوان', lesson: 'Farben', grade: 'A2' }),
    ctx,
  );
  assert.equal(res.ok, true);
  const set = spies.saveLernstudioSet[0];
  assert.equal(set.level, 'A2');
  assert.equal(set.grade, undefined);
});

await check('create_set: B1 rejected, unknown grade rejected, missing name rejected — nothing saved', async () => {
  const { ctx, spies } = makeCtx();
  const b1 = await executeTeacherCommand(makeSetsCmd('create_set', { name: 'X', lesson: 'Y', grade: 'B1' }), ctx);
  assert.equal(b1.ok, false);
  assert.ok(b1.message.includes('B1'));
  const unknown = await executeTeacherCommand(
    makeSetsCmd('create_set', { name: 'X', lesson: 'Y', grade: 'Grade 99' }),
    ctx,
  );
  assert.equal(unknown.ok, false);
  assert.ok(unknown.message.includes('غير معروف'));
  const noName = await executeTeacherCommand(makeSetsCmd('create_set', { name: '  ', lesson: 'Y', grade: 'A1' }), ctx);
  assert.equal(noName.ok, false);
  assert.equal(spies.saveLernstudioSet.length, 0);
});

await check('create_set: no saver available fails honestly', async () => {
  const bundle = makeCtx();
  const res = await executeTeacherCommand(
    makeSetsCmd('create_set', { name: 'X', lesson: 'Y', grade: 'A1' }),
    makeNoSourceCtx(bundle),
  );
  assert.equal(res.ok, false);
  assert.ok(res.message.includes('تعذر حفظ السيت'));
});

await check('update_set: rename + grade to A2 clears grade, message has title + word count', async () => {
  const { ctx, spies, sets } = makeCtx();
  sets[0].grade = 'Grade 6';
  const res = await executeTeacherCommand(
    makeSetsCmd('update_set', { setId: 'set1', name: 'حيوانات أليفة', grade: 'A2' }),
    ctx,
  );
  assert.equal(res.ok, true);
  assert.equal(spies.saveLernstudioSet.length, 1);
  const saved = spies.saveLernstudioSet[0];
  assert.equal(saved.title, 'حيوانات أليفة');
  assert.equal(saved.level, 'A2');
  assert.equal(saved.grade, undefined);
  assert.equal(saved.topic, 'Tiere');
  assert.equal(saved.items.length, 2);
  assert.ok(saved.updatedAt >= sets[0].updatedAt);
  assert.match(res.message, /تم تعديل السيت «حيوانات أليفة» \(2 كلمة\)/);
});

await check('update_set: no-change succeeds honestly without saving', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(
    makeSetsCmd('update_set', { setId: 'set1', name: 'Katzen', lesson: 'Tiere', grade: 'A1' }),
    ctx,
  );
  assert.equal(res.ok, true);
  assert.ok(res.message.includes('كما هو'));
  assert.equal(spies.saveLernstudioSet.length, 0);
});

await check('update_set: missing / deleted / archived set fails, B1 grade rejected', async () => {
  const { ctx, spies } = makeCtx({
    sets: [
      {
        id: 'setLive',
        title: 'حي',
        level: 'A1',
        topic: 'X',
        difficulty: 'easy',
        items: [],
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: 0,
      } as LernstudioSet,
      {
        id: 'setDel',
        title: 'محذوف',
        level: 'A1',
        topic: 'X',
        difficulty: 'easy',
        items: [],
        deleted: true,
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: 0,
      } as LernstudioSet,
      {
        id: 'setArch',
        title: 'مؤرشف',
        level: 'A1',
        topic: 'X',
        difficulty: 'easy',
        items: [],
        isArchived: true,
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: 0,
      } as LernstudioSet,
    ],
  });
  const missing = await executeTeacherCommand(makeSetsCmd('update_set', { setId: 'nope', name: 'X' }), ctx);
  assert.equal(missing.ok, false);
  assert.ok(missing.message.includes('السيت غير موجود'));
  const deleted = await executeTeacherCommand(makeSetsCmd('update_set', { setId: 'setDel', name: 'X' }), ctx);
  assert.equal(deleted.ok, false);
  assert.ok(deleted.message.includes('السيت غير موجود'));
  const archived = await executeTeacherCommand(makeSetsCmd('update_set', { setId: 'setArch', name: 'X' }), ctx);
  assert.equal(archived.ok, false);
  assert.ok(archived.message.includes('السيت غير موجود'));
  const b1 = await executeTeacherCommand(makeSetsCmd('update_set', { setId: 'setLive', grade: 'B1' }), ctx);
  assert.equal(b1.ok, false);
  assert.ok(b1.message.includes('B1'));
  assert.equal(spies.saveLernstudioSet.length, 0);
});

await check('update_set: no set source fails honestly', async () => {
  const bundle = makeCtx();
  const res = await executeTeacherCommand(
    makeSetsCmd('update_set', { setId: 'set1', name: 'X' }),
    makeNoSourceCtx(bundle),
  );
  assert.equal(res.ok, false);
  assert.ok(res.message.includes('تعذر الوصول للسيتات'));
});

await check('add_set_words: ids continue past items.length, article parse + explicit article win, message has first word', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(
    makeSetsCmd('add_set_words', {
      setId: 'set1',
      words: [
        { german: 'der Vogel', arabic: 'الطائر', sentence: 'Der Vogel singt.', emoji: '🐦' },
        { german: 'Apfel', arabic: 'تفاحة', article: 'der' },
      ],
    }),
    ctx,
  );
  assert.equal(res.ok, true);
  assert.equal(spies.saveLernstudioSet.length, 1);
  const saved = spies.saveLernstudioSet[0];
  assert.equal(saved.items.length, 4);
  assert.equal(saved.items[2].id, 'set1_it3');
  assert.equal(saved.items[2].german, 'Vogel');
  assert.equal(saved.items[2].article, 'der');
  assert.equal(saved.items[2].exampleSentenceGerman, 'Der Vogel singt.');
  assert.equal(saved.items[2].emoji, '🐦');
  assert.equal(saved.items[3].id, 'set1_it4');
  assert.equal(saved.items[3].german, 'Apfel');
  assert.equal(saved.items[3].article, 'der');
  assert.match(res.message, /تمت إضافة 2 كلمة إلى السيت «Katzen» — أول كلمة: Vogel\./);
});

await check('add_set_words: ids continue past the highest _itN suffix (never reused after a delete)', async () => {
  const { ctx, spies } = makeCtx({
    sets: [
      {
        id: 'set9',
        title: 'فواكه',
        level: 'A1',
        topic: 'Obst',
        difficulty: 'easy',
        items: [
          { id: 'set9_it1', german: 'Apfel', arabic: 'تفاحة' },
          { id: 'set9_it3', german: 'Banane', arabic: 'موزة' },
        ],
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: 0,
      } as LernstudioSet,
    ],
  });
  const res = await executeTeacherCommand(
    makeSetsCmd('add_set_words', { setId: 'set9', words: [{ german: 'Birne', arabic: 'كمثرى' }] }),
    ctx,
  );
  assert.equal(res.ok, true);
  const saved = spies.saveLernstudioSet[0];
  assert.equal(saved.items[2].id, 'set9_it4');
});

await check('add_set_words: missing set / denylist / >200 / empty german rejected, nothing saved', async () => {
  const { ctx, spies } = makeCtx();
  const missing = await executeTeacherCommand(
    makeSetsCmd('add_set_words', { setId: 'nope', words: [{ german: 'Apfel' }] }),
    ctx,
  );
  assert.equal(missing.ok, false);
  assert.ok(missing.message.includes('السيت غير موجود'));
  const denied = await executeTeacherCommand(
    makeSetsCmd('add_set_words', { setId: 'set1', words: [{ german: 'Sex', arabic: 'جنس' }] }),
    ctx,
  );
  assert.equal(denied.ok, false);
  assert.ok(denied.message.includes('غير مناسب'));
  const tooMany = await executeTeacherCommand(
    makeSetsCmd('add_set_words', {
      setId: 'set1',
      words: Array.from({ length: 201 }, (_, i) => ({ german: `Wort${i}` })),
    }),
    ctx,
  );
  assert.equal(tooMany.ok, false);
  assert.ok(tooMany.message.includes('200'));
  const empty = await executeTeacherCommand(
    makeSetsCmd('add_set_words', { setId: 'set1', words: [{ german: '   ' }] }),
    ctx,
  );
  assert.equal(empty.ok, false);
  assert.equal(spies.saveLernstudioSet.length, 0);
});

await check('update_set_word: partial fields only, german re-parses its article', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(
    makeSetsCmd('update_set_word', { setId: 'set1', wordId: 'w1', sentence: 'Die Katze schläft.', emoji: '🐱' }),
    ctx,
  );
  assert.equal(res.ok, true);
  let saved = spies.saveLernstudioSet[0];
  assert.equal(saved.items[0].german, 'die Katze');
  assert.equal(saved.items[0].arabic, 'القطة');
  assert.equal(saved.items[0].exampleSentenceGerman, 'Die Katze schläft.');
  assert.equal(saved.items[0].emoji, '🐱');
  assert.match(res.message, /تم تعديل الكلمة «die Katze» في السيت «Katzen»\./);
  const res2 = await executeTeacherCommand(
    makeSetsCmd('update_set_word', { setId: 'set1', wordId: 'w2', german: 'die Maus' }),
    ctx,
  );
  assert.equal(res2.ok, true);
  saved = spies.saveLernstudioSet[1];
  assert.equal(saved.items[1].german, 'Maus');
  assert.equal(saved.items[1].article, 'die');
});

await check('update_set_word: missing set / missing word / denylist rejected, nothing saved', async () => {
  const { ctx, spies } = makeCtx();
  const missingSet = await executeTeacherCommand(
    makeSetsCmd('update_set_word', { setId: 'nope', wordId: 'w1', german: 'Apfel' }),
    ctx,
  );
  assert.equal(missingSet.ok, false);
  assert.ok(missingSet.message.includes('السيت غير موجود'));
  const missingWord = await executeTeacherCommand(
    makeSetsCmd('update_set_word', { setId: 'set1', wordId: 'wX', german: 'Apfel' }),
    ctx,
  );
  assert.equal(missingWord.ok, false);
  assert.ok(missingWord.message.includes('الكلمة غير موجودة'));
  const denied = await executeTeacherCommand(
    makeSetsCmd('update_set_word', { setId: 'set1', wordId: 'w1', german: 'Sex' }),
    ctx,
  );
  assert.equal(denied.ok, false);
  assert.ok(denied.message.includes('غير مناسب'));
  assert.equal(spies.saveLernstudioSet.length, 0);
});

await check('delete_set_word: shrinks the list, message has remaining count', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeSetsCmd('delete_set_word', { setId: 'set1', wordId: 'w1' }), ctx);
  assert.equal(res.ok, true);
  assert.equal(spies.saveLernstudioSet.length, 1);
  const saved = spies.saveLernstudioSet[0];
  assert.equal(saved.items.length, 1);
  assert.equal(saved.items[0].id, 'w2');
  assert.match(res.message, /تم حذف الكلمة «die Katze» من السيت «Katzen» \(بقي 1 كلمة\)\./);
});

await check('delete_set_word: missing set / missing word rejected, nothing saved', async () => {
  const { ctx, spies } = makeCtx();
  const missingSet = await executeTeacherCommand(makeSetsCmd('delete_set_word', { setId: 'nope', wordId: 'w1' }), ctx);
  assert.equal(missingSet.ok, false);
  assert.ok(missingSet.message.includes('السيت غير موجود'));
  const missingWord = await executeTeacherCommand(makeSetsCmd('delete_set_word', { setId: 'set1', wordId: 'wX' }), ctx);
  assert.equal(missingWord.ok, false);
  assert.ok(missingWord.message.includes('الكلمة غير موجودة'));
  assert.equal(spies.saveLernstudioSet.length, 0);
});

console.log(`✅ All Teacher Command Executors Unit Tests Passed Successfully! (${passed} checks)`);
