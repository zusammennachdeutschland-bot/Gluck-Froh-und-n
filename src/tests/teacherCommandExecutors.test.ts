import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  executeTeacherCommand,
  validateLearningSetInput,
  validateSetWordsInput,
  todayLocalDateStr,
} from '../services/teacherCommandExecutors';
import type { TeacherCommandServiceOverrides } from '../services/teacherCommandExecutors';
import type { TeacherCommandContext, TeacherCommandDoc, TeacherCommandStatus, TeacherCommandType } from '../shared/teacherCommands';
import { validateTeacherCommand, getCreateLearningSetSummary } from '../shared/teacherCommands';
import { preloadHomeworkLinkModule } from '../utils/lessonHomeworkLinkUtils';
await preloadHomeworkLinkModule(); // Bundle E: homework chunk on demand
import type { Group, Lesson, PaymentRecord, Student } from '../types';
import type { FinanceTransaction } from '../types';
import type { CertificateRecord } from '../types';
import type { HomeworkAssignment, HomeworkSubmission } from '../shared/homeworkTypes';
import type { LernstudioSet } from '../types/lernstudio';
import { enqueuePendingDispatchMessage, getPendingDispatchMessages } from '../utils/whatsappQueueUtils';
import { getGroupScheduleSlots, getDayNumber } from '../utils/scheduleUtils';
import {
  buildLessonSlotSet,
  checkOverlap,
  makeLessonSlotKey,
  deduplicateLessonList,
  resequenceScheduledLessonsAfterChange,
} from '../utils/lessonUtils';
import type { GroupWeeklySession } from '../types';
import {
  allocateAdvancePaymentFifo,
  type AdvanceFifoAllocationResult,
} from '../utils/paymentUtils';
import {
  calculateTotalHomeworkQuestions,
  buildHomeworkShareUrl,
} from '../shared/homeworkStorageSync';
import { buildTeacherCommandDetailLines } from '../components/TeacherCommandConfirmModal';

// Teacher command executors — all write commands, happy path + guards.
// Run with:
//   NODE_OPTIONS=--max-old-space-size=2048 ./node_modules/.bin/tsx src/tests/teacherCommandExecutors.test.ts
//
// The context is fully mocked (fake students/groups/lessons + spy actions);
// the real AppContext is never imported statically. Service overrides are
// injected via ctx.app.teacherCommandServices so no Firebase/DOM module is
// loaded. One exception (Fix #2): the executor lazily imports AppContext's
// planIncomeReversal only on the payment-record Finance decrease path,
// when linked income exists — the same pure function the app itself uses
// (cyclePaymentFixes.test.ts already imports it statically).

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
  createdStudentId: string;
  /** Full-payments seam writes (record ids after each call). */
  paymentsWrites: string[][];
  /** cancelTeacherCommand fake calls (target ids). */
  cancelCommands: string[];
  /** requestPortalRepublish calls. */
  republish: number[];
  /** recordAdvancePayment delegation calls (record_payment FIFO path). */
  recordAdvance: Array<Record<string, unknown>>;
  /** Allocations computed by the recordAdvancePayment fake (real allocator). */
  recordAdvanceAllocation: AdvanceFifoAllocationResult[];
  /** Certificates saved via the addCertificate fake (generate_certificate). */
  savedCerts: CertificateRecord[];
  /** Options passed to buildQueueMessageForStudent (prepare_parent_reports G1-B). */
  queueMessageOptions: Array<Record<string, unknown>>;
  /** (cycle, profile) passed to buildPaymentReminderMessage (reminder S1). */
  reminderMessages: Array<{ cycle: unknown; profile: unknown }>;
  /** Reports saved via the saveLessonReport fake (complete_lesson). */
  savedReports: Array<{ lessonId: string; report: Record<string, unknown> }>;
  /** Lessons created via the addLesson fake (add_lesson). */
  addedLessons: Lesson[];
  /** Lesson ids passed to the deleteLesson fake (delete_lesson). */
  deletedLessons: string[];
  /** Students passed to the snapshot-publish fake (publish_portal_snapshot). */
  publishedSnapshots: Array<{ studentId: string; ownerUid: string }>;
  /** Finance transaction ids passed to the deleteFinanceTransaction fake. */
  financeDeleted: string[];
  /** Finance transaction updates via the updateFinanceTransaction fake. */
  financeUpdated: Array<{ id: string; updates: Partial<FinanceTransaction> }>;
  /** Finance transactions created via the addFinanceTransaction fake. */
  financeAdded: FinanceTransaction[];
}

interface CtxBundle {
  ctx: TeacherCommandContext;
  spies: Spies;
  services: TeacherCommandServiceOverrides;
  sets: LernstudioSet[];
  assignments: HomeworkAssignment[];
  /** Current full payments list as the updateFullPaymentsStorage fake sees it. */
  paymentsStore: () => PaymentRecord[];
  /** Current Finance transactions as the Finance fakes see them. */
  financeStore: () => FinanceTransaction[];
  cycles: Array<{
    id: string;
    studentId: string;
    studentName: string;
    groupId: string;
    groupName: string;
    cycleLength: number;
    amountDue: number;
    lessonDates: string[];
    lessonIds: string[];
    status: 'due' | 'not_yet';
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
  /** Build the ctx WITHOUT the recordAdvancePayment seam (app field). */
  noRecordAdvanceSeam?: boolean;
  /** Build the ctx WITHOUT the addCertificate seam. */
  noCertificateSeam?: boolean;
  /** Make the downloadCertificatePDF fake report failure. */
  certPdfFails?: boolean;
  /** Local homework submissions (prepare_parent_reports G1-B). */
  submissions?: HomeworkSubmission[];
  /** Pending outbox entries for dedup (prepare/reminder). */
  pendingOutbox?: Array<{ kind: string; studentId: string; lessonId?: string; dateStr: string; message: string; status: string }>;
  /** Cycle ids already sent today (reminder S2). */
  sentReminderCycleIds?: string[];
  /** Build the ctx WITHOUT the saveLessonReport seam (complete_lesson). */
  noSaveReportSeam?: boolean;
  /** Make the snapshot-publish fake report failure. */
  publishFails?: boolean;
  /** Student ids whose local portal token is missing (publish all: skipped). */
  tokenlessStudentIds?: string[];
  /** Initial Finance transactions (Fix #2: linked income for payment records). */
  finance?: FinanceTransaction[];
  /** Build the ctx WITHOUT the Finance seams (Fix #2 honest failure). */
  noFinanceSeam?: boolean;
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
    createdStudentId: 's_new_1',
    paymentsWrites: [],
    cancelCommands: [],
    republish: [],
    recordAdvance: [],
    recordAdvanceAllocation: [],
    savedCerts: [],
    queueMessageOptions: [],
    reminderMessages: [],
    savedReports: [],
    addedLessons: [],
    deletedLessons: [],
    publishedSnapshots: [],
    financeDeleted: [],
    financeUpdated: [],
    financeAdded: [],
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
      { id: 'cyc_1', studentId: 's1', studentName: 'علي', groupId: 'g1', groupName: 'Freitag', cycleLength: 4, amountDue: 1600, lessonDates: ['2026-12-04'], lessonIds: ['l1'], status: 'due' },
    ];
  const submissions: HomeworkSubmission[] = opts?.submissions ?? [];
  const pendingOutbox = opts?.pendingOutbox ?? [];
  const sentReminderCycleIds = new Set(opts?.sentReminderCycleIds ?? []);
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
    getLocalSubmissions: () => submissions,
    buildQueueMessageForStudent: (student, lesson, _profile, options) => {
      spies.queueMessageOptions.push({ studentId: student.id, lessonId: lesson.id, ...(options as Record<string, unknown>) });
      return `تقرير ${student.name} بتاريخ ${lesson.date}`;
    },
    buildPaymentReminderMessage: (cycle, profile) => {
      spies.reminderMessages.push({ cycle, profile });
      return `تذكير بالدفع: ${cycle.studentName} — ${cycle.amountDue} جنيه`;
    },
    getPendingDispatchMessages: () => pendingOutbox,
    isPaymentReminderSent: (cycleId) => ({ isSent: sentReminderCycleIds.has(cycleId) }),
    getDuePaymentReminders: () => cycles,
    // record_payment: the REAL FIFO allocator, so the executor's preview and
    // the delegation fake compute exactly what the app computes.
    allocateAdvancePaymentFifo: (input, payments, students, groups, lessons) =>
      allocateAdvancePaymentFifo(input, payments, students, groups, lessons),
    // create_homework: the REAL question-count calculator + share-link
    // builder, so the executor's counts/links match the app exactly.
    calculateTotalHomeworkQuestions: (wordsCount, questionTypes, questionTypeCounts, verbCount, grammarCount) =>
      calculateTotalHomeworkQuestions(wordsCount, questionTypes, questionTypeCounts, verbCount, grammarCount),
    buildHomeworkShareUrl: (hw) => buildHomeworkShareUrl(hw),
    enqueuePendingDispatchMessage: (entry) => {
      spies.enqueue.push(entry as unknown as Record<string, unknown>);
      return { ...entry, id: `pd_test_${spies.enqueue.length}`, createdAt: new Date().toISOString(), status: 'pending' };
    },
    downloadCertificatePDF: async (cert) => {
      spies.downloadCert.push(cert as unknown as Record<string, unknown>);
      if (opts?.certPdfFails) return { success: false };
      return { success: true, path: '/certs/test.pdf' };
    },
    regenerateParentPortalToken: async (studentId) => {
      spies.regenToken.push(studentId);
      return 'SECRET_TOKEN_VALUE_DO_NOT_USE';
    },
    getLocalParentPortalToken: (studentId) =>
      (opts?.tokenlessStudentIds ?? []).includes(studentId) ? null : 'tok_test_123456',
    requestPortalRepublish: () => {
      spies.republish.push(1);
    },
    // Coverage expansion 2: the snapshot-publish fake records the call
    // and reports success unless publishFails is set; the bulk fake
    // loops without pacing (the real runner sleeps ~300ms between
    // students — the fake must not).
    publishParentPortalSnapshotForStudentNow: async (student, _group, _lessons, _groups, _sessions, ownerUid) => {
      spies.publishedSnapshots.push({ studentId: student.id, ownerUid });
      return !opts?.publishFails;
    },
    runBulkPublish: async (items, publishOne) => {
      let done = 0;
      let failed = 0;
      for (const item of items) {
        const ok = await publishOne(item, () => {});
        if (ok) done++;
        else failed++;
      }
      return { done, failed, stoppedEarly: false, firstError: null };
    },
    // Coverage expansion 3: the REAL overlap check, so add_lesson
    // conflicts behave exactly like the app.
    checkLessonOverlap: (a, b) => checkOverlap(a, b),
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
  // Fix #2: stateful Finance fakes — the executor's linked-income
  // adjustment reads ctx.app.financeTransactions and calls the three
  // Finance functions, mirroring the AppContext value. Mutations apply
  // in place so the executor's reads always see the current list.
  let financeTxs: FinanceTransaction[] = (opts?.finance ?? []).map((t) => ({ ...t }));
  let financeCounter = 0;
  const financeSeams = opts?.noFinanceSeam
    ? {}
    : {
        financeTransactions: financeTxs,
        financeAccounts: [{ id: 'acc_main_cash' }],
        addFinanceTransaction: (
          data: Omit<
            FinanceTransaction,
            'id' | 'createdAt' | 'updatedAt' | 'originRevision' | 'originDeviceId' | 'updatedByDeviceId' | 'deleted' | 'version'
          >,
        ): FinanceTransaction => {
          financeCounter++;
          const created = {
            ...data,
            id: `tx_test_${financeCounter}`,
            createdAt: '2026-12-04T00:00:00.000Z',
            updatedAt: Date.now(),
            deleted: false,
            version: 1,
          } as FinanceTransaction;
          financeTxs.push(created);
          spies.financeAdded.push(created);
          return created;
        },
        updateFinanceTransaction: (id: string, updates: Partial<FinanceTransaction>) => {
          spies.financeUpdated.push({ id, updates });
          const tx = financeTxs.find((t) => t.id === id);
          if (tx) Object.assign(tx, updates);
        },
        deleteFinanceTransaction: (id: string) => {
          spies.financeDeleted.push(id);
          const tx = financeTxs.find((t) => t.id === id);
          if (tx) tx.deleted = true;
        },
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
    addLesson: (data: Omit<Lesson, 'id' | 'sessionNumber' | 'totalSessionsInPackage'> & { id?: string }) => {
      // Coverage expansion 3: the fake mirrors the app's addLesson —
      // it materializes the lesson (id + session number) and appends it
      // to the live list, so a second identical add conflicts.
      const created = {
        ...data,
        id: data.id ?? `l_new_${spies.addedLessons.length + 1}`,
        sessionNumber: 1,
        totalSessionsInPackage: 4,
      } as Lesson;
      spies.addedLessons.push(created);
      lessons.push(created);
      return [created];
    },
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
    deleteLesson: (id: string) => {
      // Coverage expansion 4: soft-delete mirror — marks the lesson
      // deleted so findLesson (which excludes deleted) no longer sees it.
      spies.deletedLessons.push(id);
      const l = lessons.find((x) => x.id === id);
      if (l) (l as Lesson).deleted = true;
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
    ...(opts?.noCertificateSeam
      ? {}
      : {
          addCertificate: (cert: Omit<CertificateRecord, 'id' | 'createdAt'>) => {
            const rec = { ...cert, id: `cert_test_${spies.savedCerts.length + 1}`, createdAt: Date.now() } as CertificateRecord;
            spies.savedCerts.push(rec);
            return rec;
          },
        }),
    app: {
      teacherCommandServices: services,
      saveLernstudioSet: services.saveLernstudioSet,
      lernstudioSets: sets,
      profile: { displayNameAr: 'أ. عبد الرحمن' },
      // F11: live certificates for the M2 reuse lookup — the SAME array
      // the addCertificate fake appends to, mirroring the AppContext
      // value (activeCertificates) the production executor reads.
      certificates: spies.savedCerts,
      // Fix #2: Finance seams (omitted when noFinanceSeam is set).
      ...financeSeams,
      // Coverage expansion 1: the saveLessonReport fake records the
      // report and applies the app's visible effect (completed + report).
      ...(opts?.noSaveReportSeam
        ? {}
        : {
            saveLessonReport: (lessonId: string, report: Record<string, unknown>) => {
              spies.savedReports.push({ lessonId, report });
              const l = lessons.find((x) => x.id === lessonId);
              if (l) {
                l.status = 'completed';
                l.report = report as never;
              }
            },
          }),
    },
  } as unknown as TeacherCommandContext;
  if (!opts?.noRecordAdvanceSeam) {
    // record_payment delegation fake — mirrors AppContext.recordAdvancePayment:
    // runs the REAL FIFO allocator, persists via the stateful
    // updateFullPaymentsStorage fake, and marks fully-settled lessons paid
    // (studentPayments entry + all-group-students-paid rule, same shape as
    // production). The treasury transaction has no observable seam here.
    (ctx.app as Record<string, unknown>).recordAdvancePayment = (data: {
      studentId: string;
      studentName: string;
      groupId: string;
      groupName: string;
      numberOfLessons: number;
      amount: number;
      accountId?: string;
      notes?: string;
    }) => {
      spies.recordAdvance.push({ ...data });
      const allocation = allocateAdvancePaymentFifo(
        { ...data, todayStr: todayLocalDateStr() },
        fullPayments.map((p) => ({ ...p })),
        students,
        groups,
        lessons,
      );
      spies.recordAdvanceAllocation.push(allocation);
      void updateFullPaymentsStorage(() => allocation.updatedPayments);
      for (const lessonId of allocation.fullySettledLessonIds) {
        const lesson = lessons.find((l) => l.id === lessonId);
        if (!lesson) continue;
        const existingSp = (lesson.studentPayments as Record<string, { amountDue?: number } | undefined> | undefined)?.[data.studentId];
        const updatedStudentPayments = {
          ...(lesson.studentPayments || {}),
          [data.studentId]: {
            studentId: data.studentId,
            studentName: data.studentName,
            paymentStatus: 'paid' as const,
            amountPaid: existingSp?.amountDue || lesson.amountDue || 0,
            amountDue: existingSp?.amountDue || lesson.amountDue || 0,
          },
        };
        const groupSts = students.filter(
          (s) => s.groupId === lesson.groupId && !s.deleted && (s as Student).status !== 'archived',
        );
        const allPaid =
          !lesson.groupId ||
          (groupSts.length > 0 &&
            groupSts.every(
              (gst) =>
                (updatedStudentPayments as Record<string, { paymentStatus?: string }>)[gst.id]?.paymentStatus === 'paid',
            ));
        ctx.updateLesson(lesson.id, {
          paymentStatus: lesson.groupId ? (allPaid ? 'paid' : 'partial') : 'paid',
          studentPayments: updatedStudentPayments,
        } as Partial<Lesson>);
      }
    };
  }
  return { ctx, spies, services, sets, assignments, cycles, paymentsStore: () => fullPayments, financeStore: () => financeTxs };
}

function makeCmd(type: TeacherCommandType, payload: Record<string, unknown>): TeacherCommandDoc {
  return {
    id: `cmd_${type}`,
    type,
    payload,
    status: 'pending',
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    createdBy: 'muse',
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
    patchZoom: Array<{ session: GroupWeeklySession; newDate: string; newTime: string; durationMinutes: number; scope?: string; originalDate?: string; originalTime?: string }>;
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
    patchZoom: [] as Array<{ session: GroupWeeklySession; newDate: string; newTime: string; durationMinutes: number; scope?: string; originalDate?: string; originalTime?: string }>,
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
    patchZoomMeetingForReschedule: async (params: { session: GroupWeeklySession; newDate: string; newTime: string; durationMinutes: number; scope?: 'occurrence' | 'series'; originalDate?: string; originalTime?: string }) => {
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
/* Dates relative to today: execChangeGroupTime only moves lessons with
 * date >= today, so a fixed 2026-12-04 Friday fixture goes stale the
 * day after it is written (first broke 2026-12-05). */
function fmtLocalDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function addDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00`);
  d.setDate(d.getDate() + days);
  return fmtLocalDate(d);
}
function nextFriday(): string {
  const d = new Date();
  d.setDate(d.getDate() + ((5 - d.getDay() + 7) % 7));
  return fmtLocalDate(d);
}
function tomorrow(): string {
  return addDays(fmtLocalDate(new Date()), 1);
}
await check('change_group_time: updates slot, moves lessons in place, regenerates 8 weeks, never blanket-deletes', async () => {
  // Friday fixture is the NEXT Friday on/after today (see note above the
  // change_group_time section): the old fixed 2026-12-04 date went stale
  // on 2026-12-05 and the executor skips past lessons.
  const friday = nextFriday();
  const { ctx, spies } = makeCtx({
    lessons: [
      makeLesson({ id: 'l1', date: friday, groupId: 'g1', status: 'scheduled' }),
      makeLesson({
        id: 'l2',
        date: addDays(friday, -1),
        groupId: 'g1',
        status: 'completed',
        report: { studentAttendance: { s1: 'present' } } as never,
      }),
      makeLesson({ id: 'l3', date: addDays(friday, -2), groupId: 'g1', status: 'cancelled' }),
    ],
  });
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
  // Future Fridays relative to today (see note above the section): the
  // old fixed 2026-12-04 / 2026-12-11 dates went stale on 2026-12-05.
  const fri1 = nextFriday();
  const fri2 = addDays(fri1, 7);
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
      makePaidLesson({ id: 'l_f1', date: fri1, time: '08:00', status: 'scheduled', sessionNumber: 3 }),
      makePaidLesson({ id: 'l_f2', date: fri2, time: '08:00', status: 'scheduled', sessionNumber: 4 }),
    ],
    sessions: [makeSession({ id: 'sess1' })],
  });
  const res = await executeTeacherCommand(makeCmd('change_group_time', { groupId: 'g1', weekday: 5, time: '07:30' }), h.ctx);
  assert.equal(res.ok, true);
  const live = h.storeLessons().filter((l) => !l.deleted && l.status !== 'cancelled');
  // No old-time lesson survives on any future date.
  assert.equal(live.filter((l) => l.groupId === 'g1' && l.date >= addDays(fri1, -1) && l.time === '08:00').length, 0);
  // Same records, moved in place — ids, payment stamps and numbers kept.
  const dec4 = live.find((l) => l.date === fri1);
  const dec11 = live.find((l) => l.date === fri2);
  assert.equal(dec4?.id, 'l_f1');
  assert.equal(dec4?.time, '07:30');
  assert.equal(dec4?.sessionNumber, 3);
  assert.equal(dec4?.amountPaid, 200);
  assert.ok((dec4?.studentPayments as Record<string, unknown>)?.s1);
  assert.equal(dec11?.id, 'l_f2');
  assert.equal(dec11?.time, '07:30');
  assert.equal(dec11?.sessionNumber, 4);
  // Exactly one lesson per Friday (no duplicates).
  assert.equal(live.filter((l) => l.date === fri1).length, 1);
  assert.equal(live.filter((l) => l.date === fri2).length, 1);
  // The group holds exactly one Friday slot now.
  assert.deepEqual(h.storeGroups()[0].schedules, [{ day: 'Fr', time: '07:30' }]);
  // Zoom: the recurring Friday meeting is patched once, same meeting.
  assert.equal(h.spies.patchZoom.length, 1);
  assert.equal(h.spies.patchZoom[0].newDate, fri1);
  assert.equal(h.spies.patchZoom[0].newTime, '07:30');
  assert.equal(h.spies.patchZoom[0].session.zoomMeetingId, '123456789');
  // Pass4 learning #1: a permanent slot change is an explicit SERIES
  // move — never an occurrence move missing its originalDate (which
  // the fail-closed selector rightly refuses).
  assert.equal(h.spies.patchZoom[0].scope, 'series');
  assert.equal(h.spies.patchZoom[0].originalDate, undefined);
  assert.equal(h.spies.patchZoom[0].session.weekday, 5);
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
  // Future Fridays relative to today (see note above the section).
  const fri1 = nextFriday();
  const fri2 = addDays(fri1, 7);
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
      makeLesson({ id: 'l_n1', date: fri1, time: '07:30', status: 'scheduled', sessionNumber: 3, amountPaid: 0 }),
      makePaidLesson({ id: 'l_o1', date: fri1, time: '08:00', status: 'scheduled', sessionNumber: 4 }),
      makeLesson({ id: 'l_n2', date: fri2, time: '07:30', status: 'scheduled', sessionNumber: 1, amountPaid: 0 }),
      makePaidLesson({ id: 'l_o2', date: fri2, time: '08:00', status: 'scheduled', sessionNumber: 2 }),
    ],
    sessions: [makeSession({ id: 'sess1' })],
  });
  const res = await executeTeacherCommand(makeCmd('change_group_time', { groupId: 'g1', weekday: 5, time: '07:30' }), h.ctx);
  assert.equal(res.ok, true);
  // The stale slot is gone from the group itself.
  assert.deepEqual(h.storeGroups()[0].schedules, [{ day: 'Fr', time: '07:30' }]);
  assert.deepEqual(h.storeGroups()[0].scheduleDays, ['Fr']);
  const live = h.storeLessons().filter((l) => !l.deleted && l.status !== 'cancelled');
  assert.equal(live.filter((l) => l.groupId === 'g1' && l.date >= addDays(fri1, -1) && l.time === '08:00').length, 0);
  assert.equal(live.filter((l) => l.date === fri1).length, 1);
  assert.equal(live.filter((l) => l.date === fri2).length, 1);
  const dec4 = live.find((l) => l.date === fri1);
  const dec11 = live.find((l) => l.date === fri2);
  // The ORIGINAL records survive (payment stamps intact), the fresh regen dupes are gone.
  assert.equal(dec4?.id, 'l_o1');
  assert.equal(dec4?.time, '07:30');
  // UNIFIED numbering (2026-12-11): the repair keeps the originals' STORED
  // numbers (l_o1 was 4, l_o2 was 2) instead of resequencing them to 3/4.
  assert.equal(dec4?.sessionNumber, 4);
  assert.equal(dec4?.amountPaid, 200);
  assert.equal(dec11?.id, 'l_o2');
  assert.equal(dec11?.time, '07:30');
  assert.equal(dec11?.sessionNumber, 2);
  assert.equal(dec11?.amountPaid, 200);
  assert.ok(h.spies.deleteLesson.includes('l_n1'));
  assert.ok(h.spies.deleteLesson.includes('l_n2'));
  assert.equal(h.spies.patchZoom.length, 1);
  assert.equal(h.spies.syncCalendar.length, 1);
});

await check('change_group_time: a deleted old lesson is NOT regenerated (slot is gone)', async () => {
  // Future Friday relative to today (see note above the section).
  const fri1 = nextFriday();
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
      makePaidLesson({ id: 'l_f1', date: fri1, time: '08:00', status: 'scheduled', sessionNumber: 3 }),
    ],
    sessions: [makeSession({ id: 'sess1' })],
  });
  const res = await executeTeacherCommand(makeCmd('change_group_time', { groupId: 'g1', weekday: 5, time: '07:30' }), h.ctx);
  assert.equal(res.ok, true);
  // Simulate the rolling-window regeneration pass twice: nothing at 08:00 may come back.
  await h.ctx.generateGroupScheduleLessons('g1', ['Fr'], '07:30', 2);
  await h.ctx.generateGroupScheduleLessons('g1', ['Fr'], '07:30', 2);
  const live = h.storeLessons().filter((l) => !l.deleted && l.status !== 'cancelled');
  assert.equal(live.filter((l) => l.groupId === 'g1' && l.time === '08:00' && l.date >= addDays(fri1, -1)).length, 0);
  assert.equal(live.filter((l) => l.date === fri1).length, 1);
  assert.equal(live.find((l) => l.date === fri1)?.time, '07:30');
});

await check('change_group_time: G3 — UNCHANGED weekday (Saturday) lessons survive untouched, no blanket delete', async () => {
  // Future Fridays/Saturdays relative to today (see note above the
  // section): the old fixed 2026-12-04/05/11/12 dates went stale.
  const fri1 = nextFriday();
  const fri2 = addDays(fri1, 7);
  const sat1 = addDays(fri1, 1);
  const sat2 = addDays(fri1, 8);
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
      makePaidLesson({ id: 'l_f1', date: fri1, time: '08:00', status: 'scheduled', sessionNumber: 3 }),
      // Realistic auto-generated ids: in production Saturday lessons ARE
      // l_auto_<group>_<date>_<time> — exactly the ids the blanket
      // delete+regen collides with (tombstone id == regenerated id).
      makeLesson({ id: `l_auto_g1_${sat1}_1000`, date: sat1, time: '10:00', status: 'scheduled', sessionNumber: 4, amountPaid: 0 }),
      makePaidLesson({ id: 'l_f2', date: fri2, time: '08:00', status: 'scheduled', sessionNumber: 1 }),
      makeLesson({ id: `l_auto_g1_${sat2}_1000`, date: sat2, time: '10:00', status: 'scheduled', sessionNumber: 2, amountPaid: 0 }),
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
  const sat5 = live.find((l) => l.date === sat1);
  const sat12 = live.find((l) => l.date === sat2);
  assert.equal(sat5?.id, `l_auto_g1_${sat1}_1000`);
  assert.equal(sat5?.time, '10:00');
  assert.equal(sat12?.id, `l_auto_g1_${sat2}_1000`);
  assert.equal(sat12?.time, '10:00');
  assert.equal(live.filter((l) => l.date === sat1).length, 1);
  assert.equal(live.filter((l) => l.date === sat2).length, 1);
  // Friday lessons moved in place to the new time.
  assert.equal(live.find((l) => l.date === fri1)?.id, 'l_f1');
  assert.equal(live.find((l) => l.date === fri1)?.time, '07:30');
  assert.equal(live.find((l) => l.date === fri2)?.id, 'l_f2');
  assert.equal(live.find((l) => l.date === fri2)?.time, '07:30');
  // No old-time lesson survives anywhere.
  assert.equal(live.filter((l) => l.groupId === 'g1' && l.date >= addDays(fri1, -1) && l.time === '08:00').length, 0);
  // Both weekdays still in the group.
  assert.deepEqual(h.storeGroups()[0].schedules, [
    { day: 'Fr', time: '07:30' },
    { day: 'Sa', time: '10:00' },
  ]);
  // Exactly one Zoom patch (Friday only) and one Calendar update.
  assert.equal(h.spies.patchZoom.length, 1);
  assert.equal(h.spies.syncCalendar.length, 1);
});


/* --------------------------------- change_group_time: weekday MOVE (pass5 core #1)
 * A payload weekday the group does not have is a MOVE, not an addition:
 * single-day group Fri -> Sat removes Friday, shifts future lessons
 * +1 day in place (ids/numbers/payment kept), and moves the Friday
 * Zoom/Calendar series (same link). Multi-day -> new weekday refuses
 * (source day ambiguous). Session resolution is strictly same-weekday:
 * another day's series is never hijacked. */
await check('change_group_time MOVE: Friday-only group to Saturday — Friday slot gone, lessons shift +1 day, Zoom series follows', async () => {
  const fri1 = nextFriday();
  const fri2 = addDays(fri1, 7);
  const sat1 = addDays(fri1, 1);
  const sat2 = addDays(fri1, 8);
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
      makePaidLesson({ id: 'l_f1', date: fri1, time: '08:00', status: 'scheduled', sessionNumber: 3 }),
      makePaidLesson({ id: 'l_f2', date: fri2, time: '08:00', status: 'scheduled', sessionNumber: 4 }),
    ],
    sessions: [makeSession({ id: 'sess1' })],
  });
  const res = await executeTeacherCommand(makeCmd('change_group_time', { groupId: 'g1', weekday: 6, time: '10:00' }), h.ctx);
  assert.equal(res.ok, true, res.message);
  // Exactly ONE slot, on Saturday — Friday is gone, not kept alongside.
  assert.deepEqual(h.storeGroups()[0].schedules, [{ day: 'Saturday', time: '10:00' }]);
  assert.deepEqual(h.storeGroups()[0].scheduleDays, ['Saturday']);
  assert.equal(h.storeGroups()[0].scheduleTime, '10:00');
  const live = h.storeLessons().filter((l) => !l.deleted && l.status !== 'cancelled');
  const today = fmtLocalDate(new Date());
  // No future Friday lessons remain.
  assert.equal(
    live.filter((l) => l.groupId === 'g1' && l.status === 'scheduled' && l.date >= today && new Date(`${l.date}T00:00:00`).getDay() === 5).length,
    0,
  );
  // Same records on the Saturdays, numbers + payment stamps intact.
  const s1 = live.find((l) => l.date === sat1);
  const s2 = live.find((l) => l.date === sat2);
  assert.equal(s1?.id, 'l_f1');
  assert.equal(s1?.time, '10:00');
  assert.equal(s1?.sessionNumber, 3);
  assert.equal(s1?.amountPaid, 200);
  assert.equal(s2?.id, 'l_f2');
  assert.equal(s2?.sessionNumber, 4);
  assert.equal(live.filter((l) => l.date === sat1).length, 1);
  assert.equal(live.filter((l) => l.date === sat2).length, 1);
  // The Friday Zoom series moved to Saturday: same meeting/link, series scope.
  assert.equal(h.spies.patchZoom.length, 1);
  assert.equal(h.spies.patchZoom[0].scope, 'series');
  assert.equal(h.spies.patchZoom[0].newDate, sat1);
  assert.equal(h.spies.patchZoom[0].newTime, '10:00');
  assert.equal(h.spies.patchZoom[0].session.zoomMeetingId, '123456789');
  assert.equal(h.spies.patchZoom[0].session.zoomJoinUrl, 'https://zoom.us/j/123456789');
  const sess = h.storeSessions()[0];
  assert.equal(sess.weekday, 6);
  assert.equal(sess.startTime, '10:00');
  assert.equal(sess.standardizedTitle, 'Saturday - 10:00 - Abdullah Ahmed');
  assert.equal(h.spies.syncCalendar.length, 1);
  assert.match(res.message, /من يوم الجمعة إلى يوم السبت/);
});

await check('change_group_time MOVE: Saturday-only group to Friday shifts lessons -1 day (never into the past)', async () => {
  const fri1 = nextFriday();
  const sat1 = addDays(fri1, 1);
  const sat2 = addDays(fri1, 8);
  const group = makeGroup({
    id: 'g1',
    name: 'Abdullah Ahmed',
    schedules: [{ day: 'Sa', time: '10:00' }],
    scheduleDays: ['Sa'],
    scheduleDayTimes: { Sa: '10:00' },
    scheduleTime: '10:00',
    monthlyPackagePrice: 800,
    sessionCount: 4,
    startingSessionNumber: 1,
  });
  const h = makeStoreCtx({
    group,
    lessons: [
      makePaidLesson({ id: 'l_s1', date: sat1, time: '10:00', status: 'scheduled', sessionNumber: 3 }),
      makePaidLesson({ id: 'l_s2', date: sat2, time: '10:00', status: 'scheduled', sessionNumber: 4 }),
    ],
    sessions: [makeSession({ id: 'sess1', weekday: 6, weekdayName: 'Saturday', startTime: '10:00', standardizedTitle: 'Saturday - 10:00 - Abdullah Ahmed' })],
  });
  const res = await executeTeacherCommand(makeCmd('change_group_time', { groupId: 'g1', weekday: 5, time: '08:00' }), h.ctx);
  assert.equal(res.ok, true, res.message);
  assert.deepEqual(h.storeGroups()[0].schedules, [{ day: 'Friday', time: '08:00' }]);
  const live = h.storeLessons().filter((l) => !l.deleted && l.status !== 'cancelled');
  const today = fmtLocalDate(new Date());
  // Moved lessons land on Fridays on/after today, same records/numbers.
  const moved1 = live.find((l) => l.id === 'l_s1');
  const moved2 = live.find((l) => l.id === 'l_s2');
  assert.ok(moved1 && moved1.date >= today && new Date(`${moved1.date}T00:00:00`).getDay() === 5);
  assert.ok(moved2 && new Date(`${moved2.date}T00:00:00`).getDay() === 5);
  assert.equal(moved1?.sessionNumber, 3);
  assert.equal(moved2?.sessionNumber, 4);
  // Uniform delta: the two moved lessons stay exactly one week apart.
  assert.equal(moved2?.date, addDays(moved1?.date as string, 7));
  assert.equal(h.storeSessions()[0].weekday, 5);
  assert.equal(h.spies.patchZoom.length, 1);
  assert.equal(h.spies.patchZoom[0].newDate, moved1?.date);
});

await check('change_group_time: multi-day group to a NEW weekday refuses honestly, changes nothing', async () => {
  const fri1 = nextFriday();
  const sat1 = addDays(fri1, 1);
  const group = makeGroup({
    id: 'g1',
    name: 'Abdullah Ahmed',
    schedules: [{ day: 'Fr', time: '08:00' }, { day: 'Sa', time: '10:00' }],
    scheduleDays: ['Fr', 'Sa'],
    scheduleDayTimes: { Fr: '08:00', Sa: '10:00' },
    monthlyPackagePrice: 800,
    sessionCount: 4,
  });
  const h = makeStoreCtx({
    group,
    lessons: [
      makePaidLesson({ id: 'l_f1', date: fri1, time: '08:00', status: 'scheduled', sessionNumber: 3 }),
      makeLesson({ id: 'l_s1', date: sat1, time: '10:00', status: 'scheduled', sessionNumber: 4, amountPaid: 0 }),
    ],
    sessions: [
      makeSession({ id: 'sessFri' }),
      makeSession({ id: 'sessSat', weekday: 6, weekdayName: 'Saturday', startTime: '10:00', zoomMeetingId: '987654321', standardizedTitle: 'Saturday - 10:00 - Abdullah Ahmed', updatedAt: Date.now() + 1000 }),
    ],
  });
  const res = await executeTeacherCommand(makeCmd('change_group_time', { groupId: 'g1', weekday: 0, time: '12:00' }), h.ctx);
  assert.equal(res.ok, false);
  assert.match(res.message, /أكثر من يوم/);
  assert.match(res.message, /لم يتم تغيير أي شيء/);
  // Nothing mutated: no group/lesson writes, no generation, no Zoom patch.
  assert.equal(h.spies.updateGroup.length, 0);
  assert.equal(h.spies.updateLesson.length, 0);
  assert.equal(h.spies.generate.length, 0);
  assert.equal(h.spies.patchZoom.length, 0);
  assert.equal(h.spies.syncCalendar.length, 0);
  assert.deepEqual(h.storeGroups()[0].schedules, [{ day: 'Fr', time: '08:00' }, { day: 'Sa', time: '10:00' }]);
  assert.equal(h.storeSessions().find((x) => x.id === 'sessSat')?.weekday, 6);
  assert.equal(h.storeSessions().find((x) => x.id === 'sessFri')?.weekday, 5);
});

await check('change_group_time: strict session resolution — changing Friday time never hijacks the Saturday series', async () => {
  const fri1 = nextFriday();
  const sat1 = addDays(fri1, 1);
  const group = makeGroup({
    id: 'g1',
    name: 'Abdullah Ahmed',
    schedules: [{ day: 'Fr', time: '08:00' }, { day: 'Sa', time: '10:00' }],
    scheduleDays: ['Fr', 'Sa'],
    scheduleDayTimes: { Fr: '08:00', Sa: '10:00' },
    monthlyPackagePrice: 800,
    sessionCount: 4,
  });
  const h = makeStoreCtx({
    group,
    lessons: [
      makePaidLesson({ id: 'l_f1', date: fri1, time: '08:00', status: 'scheduled', sessionNumber: 3 }),
      makeLesson({ id: 'l_s1', date: sat1, time: '10:00', status: 'scheduled', sessionNumber: 4, amountPaid: 0 }),
    ],
    // Only a Saturday Zoom session exists — the old canonical fallback
    // would have moved IT to Friday 07:30.
    sessions: [makeSession({ id: 'sessSat', weekday: 6, weekdayName: 'Saturday', startTime: '10:00', standardizedTitle: 'Saturday - 10:00 - Abdullah Ahmed' })],
  });
  const res = await executeTeacherCommand(makeCmd('change_group_time', { groupId: 'g1', weekday: 5, time: '07:30' }), h.ctx);
  assert.equal(res.ok, true, res.message);
  assert.equal(h.spies.patchZoom.length, 0);
  assert.equal(h.spies.syncCalendar.length, 0);
  const sess = h.storeSessions()[0];
  assert.equal(sess.weekday, 6);
  assert.equal(sess.startTime, '10:00');
  assert.match(res.message, /لا يوجد اجتماع Zoom مرتبط بيوم الجمعة/);
  // Friday lesson still moved to the new time; Saturday untouched.
  const live = h.storeLessons().filter((l) => !l.deleted && l.status !== 'cancelled');
  assert.equal(live.find((l) => l.id === 'l_f1')?.time, '07:30');
  assert.equal(live.find((l) => l.id === 'l_s1')?.time, '10:00');
});


await check('change_group_time MOVE: target occupied by a paid lesson refuses atomically, nothing changes', async () => {
  const fri1 = nextFriday();
  const sat1 = addDays(fri1, 1);
  const group = makeGroup({
    id: 'g1',
    name: 'Abdullah Ahmed',
    schedules: [{ day: 'Fr', time: '08:00' }],
    scheduleDays: ['Fr'],
    scheduleDayTimes: { Fr: '08:00' },
    scheduleTime: '08:00',
    monthlyPackagePrice: 800,
    sessionCount: 4,
  });
  const h = makeStoreCtx({
    group,
    lessons: [
      makePaidLesson({ id: 'l_f1', date: fri1, time: '08:00', status: 'scheduled', sessionNumber: 3 }),
      // A paid lesson already sits on the Saturday target slot.
      makePaidLesson({ id: 'l_sat_paid', date: sat1, time: '10:00', status: 'scheduled', sessionNumber: 4 }),
    ],
    sessions: [makeSession({ id: 'sess1' })],
  });
  const res = await executeTeacherCommand(makeCmd('change_group_time', { groupId: 'g1', weekday: 6, time: '10:00' }), h.ctx);
  assert.equal(res.ok, false);
  assert.match(res.message, /محجوز/);
  assert.match(res.message, /لم يتم تغيير أي شيء/);
  assert.equal(h.spies.updateGroup.length, 0);
  assert.equal(h.spies.updateLesson.length, 0);
  assert.equal(h.spies.deleteLesson.length, 0);
  assert.equal(h.spies.generate.length, 0);
  assert.equal(h.spies.patchZoom.length, 0);
  assert.deepEqual(h.storeGroups()[0].schedules, [{ day: 'Fr', time: '08:00' }]);
  assert.equal(h.storeSessions()[0].weekday, 5);
});

/* ----------------------------------------------------- record_payment */

// Four completed lessons = one full 4-lesson cycle for s1. The REAL
// calculateDuePaymentCycles (used by the recordAdvancePayment fake) only
// emits a due cycle for a COMPLETE cycle — a single completed lesson
// emits nothing — so delegation tests need real cycle fixtures, not just
// the getDuePaymentReminders fake.
function makeCycleLessons(): Lesson[] {
  const dates = ['2026-11-06', '2026-11-13', '2026-11-20', '2026-11-27'];
  return dates.map((date, i) =>
    makeLesson({
      id: `c${i + 1}`,
      date,
      groupId: 'g1',
      status: 'completed',
      sessionNumber: i + 1,
      totalSessionsInPackage: 4,
      report: { studentAttendance: { s1: 'present' } } as never,
    }),
  );
}
function makeTwoCycleLessons(): Lesson[] {
  const dates = ['2026-10-02', '2026-10-09', '2026-10-16', '2026-10-23', '2026-10-30', '2026-11-06', '2026-11-13', '2026-11-20'];
  return dates.map((date, i) =>
    makeLesson({
      id: `c${i + 1}`,
      date,
      groupId: 'g1',
      status: 'completed',
      sessionNumber: i + 1,
      totalSessionsInPackage: 4,
      report: { studentAttendance: { s1: 'present' } } as never,
    }),
  );
}
function cycleFake(lessonIds: string[], amountDue = 1600, id = 'cyc_1') {
  return [
    {
      id,
      studentId: 's1',
      studentName: 'علي',
      groupId: 'g1',
      groupName: 'Freitag',
      cycleLength: 4,
      amountDue,
      lessonDates: ['2026-11-06', '2026-11-13', '2026-11-20', '2026-11-27'],
      lessonIds,
      status: 'due' as const,
    },
  ];
}

await check('record_payment: amount 0 fails and calls NO payment function', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('record_payment', { studentId: 's1', amount: 0 }), ctx);
  assert.equal(res.ok, false);
  assert.equal(res.message, 'مبلغ 0 لا يمكن تسجيله مدفوعاً أبداً');
  assert.equal(spies.markCycle.length, 0);
  assert.equal(spies.addPaymentRecord.length, 0);
  assert.equal(spies.recordPayment.length, 0);
  assert.equal(spies.recordAdvance.length, 0);
  assert.equal(spies.paymentsWrites.length, 0);
});

await check('record_payment: NaN amount fails and calls NO payment function', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('record_payment', { studentId: 's1', amount: Number.NaN }), ctx);
  assert.equal(res.ok, false);
  assert.equal(spies.markCycle.length, 0);
  assert.equal(spies.addPaymentRecord.length, 0);
  assert.equal(spies.recordAdvance.length, 0);
});

await check('record_payment: open cycle record settles FIFO via recordAdvancePayment (R2/R3)', async () => {
  const { ctx, spies, paymentsStore } = makeCtx({
    lessons: makeCycleLessons(),
    payments: [makePayment({ id: 'p1', studentId: 's1', amountDue: 1600, status: 'pending', lessonIds: ['c1', 'c2', 'c3', 'c4'], lessonDates: ['2026-11-06'] })],
    cycles: cycleFake(['c1', 'c2', 'c3', 'c4']),
  });
  const res = await executeTeacherCommand(makeCmd('record_payment', { studentId: 's1', amount: 1600, method: 'cash' }), ctx);
  assert.equal(res.ok, true);
  assert.equal(spies.recordAdvance.length, 1);
  assert.equal(spies.recordAdvance[0].amount, 1600);
  assert.equal(spies.recordAdvance[0].numberOfLessons, 0);
  assert.equal(spies.recordAdvanceAllocation[0].allocatedToDebtAmount, 1600);
  assert.equal(spies.recordAdvanceAllocation[0].excessAdvanceAmount, 0);
  const stored = paymentsStore();
  assert.equal(stored.length, 1);
  assert.equal(stored[0].status, 'paid');
  assert.equal(stored[0].amountPaid, 1600);
  assert.equal(stored[0].remainingBalance, 0);
  assert.equal(spies.markCycle.length, 0);
  assert.equal(spies.addPaymentRecord.length, 0);
  assert.equal(spies.recordPayment.length, 0);
  assert.match(res.message, /سدّد 1600/);
});

await check('record_payment: no open record but a due cycle exists — FIFO materializes it, no orphan record (R1)', async () => {
  const { ctx, spies, paymentsStore } = makeCtx({
    lessons: makeCycleLessons(),
    payments: [],
    cycles: cycleFake(['c1', 'c2', 'c3', 'c4']),
  });
  const res = await executeTeacherCommand(makeCmd('record_payment', { studentId: 's1', amount: 400 }), ctx);
  assert.equal(res.ok, true);
  assert.equal(spies.recordAdvance.length, 1);
  const stored = paymentsStore();
  assert.equal(stored.length, 1);
  assert.equal(stored[0].status, 'partial');
  assert.equal(stored[0].amountPaid, 400);
  assert.equal(stored[0].amountDue, 1600);
  assert.deepEqual(stored[0].lessonIds, ['c1', 'c2', 'c3', 'c4']);
  // No orphan: no paid record with no lessons and an invented amountDue.
  assert.equal(stored.filter((p) => (p.lessonIds?.length ?? 0) === 0 && p.status === 'paid').length, 0);
  assert.equal(spies.addPaymentRecord.length, 0);
});

await check('record_payment: no due cycle and no open debt refuses — nothing recorded (R1)', async () => {
  const { ctx, spies } = makeCtx({ payments: [], cycles: [] });
  const res = await executeTeacherCommand(makeCmd('record_payment', { studentId: 's1', amount: 400 }), ctx);
  assert.equal(res.ok, false);
  assert.match(res.message || '', /لا يوجد مبلغ مستحق/);
  assert.equal(spies.recordAdvance.length, 0);
  assert.equal(spies.paymentsWrites.length, 0);
  assert.equal(spies.addPaymentRecord.length, 0);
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
  assert.equal(spies.recordAdvance.length, 0);
});

// P4 (fifth-pass 2026-12-07): the same-day guard matched only 'paid'
// records, but a partial payment genuinely produces a 'partial' record
// (allocateAdvancePaymentFifo) — and the no-debt refusal does NOT save
// it, because the cycle still has 800 due. Re-running the same 800
// partial used to record a second 800 and flip the cycle to paid.
await check('record_payment: already-PARTIAL same amount TODAY refuses — no second record (P4)', async () => {
  const today = todayLocalDateStr();
  const { ctx, spies } = makeCtx({
    lessons: makeCycleLessons(),
    payments: [
      makePayment({ id: 'p_part', studentId: 's1', amountDue: 1600, amountPaid: 800, status: 'partial', paidDate: today, lessonIds: ['c1', 'c2', 'c3', 'c4'], lessonDates: ['2026-11-06'] }),
    ],
    cycles: cycleFake(['c1', 'c2', 'c3', 'c4']),
  });
  const res = await executeTeacherCommand(makeCmd('record_payment', { studentId: 's1', amount: 800 }), ctx);
  assert.equal(res.ok, false);
  assert.match(res.message || '', /مسجَّل بالفعل/);
  assert.equal(spies.addPaymentRecord.length, 0);
  assert.equal(spies.markCycle.length, 0);
  assert.equal(spies.recordPayment.length, 0);
  assert.equal(spies.recordAdvance.length, 0);
  assert.equal(spies.paymentsWrites.length, 0);
});

// P4 control: a partial from ANOTHER day does not trip the guard —
// paying the remaining 800 still settles the cycle.
await check('record_payment: partial paid on ANOTHER day still settles the remaining debt (P4)', async () => {
  const { ctx, spies, paymentsStore } = makeCtx({
    lessons: makeCycleLessons(),
    payments: [
      makePayment({ id: 'p_part', studentId: 's1', amountDue: 1600, amountPaid: 800, status: 'partial', paidDate: '2026-11-30', lessonIds: ['c1', 'c2', 'c3', 'c4'], lessonDates: ['2026-11-06'] }),
    ],
    cycles: cycleFake(['c1', 'c2', 'c3', 'c4']),
  });
  const res = await executeTeacherCommand(makeCmd('record_payment', { studentId: 's1', amount: 800 }), ctx);
  assert.equal(res.ok, true);
  assert.equal(spies.recordAdvance.length, 1);
  const stored = paymentsStore().find((p) => p.id === 'p_part')!;
  assert.equal(stored.status, 'paid');
  assert.equal(stored.amountPaid, 1600);
  assert.equal(spies.addPaymentRecord.length, 0);
});

await check('record_payment: same amount paid on ANOTHER day still settles the due cycle', async () => {
  const { ctx, spies, paymentsStore } = makeCtx({
    lessons: makeCycleLessons(),
    payments: [
      makePayment({ id: 'p_paid', studentId: 's1', amountDue: 400, amountPaid: 400, status: 'paid', paidDate: '2026-11-30', lessonIds: ['l1'], lessonDates: ['2026-11-30'] }),
      makePayment({ id: 'p1', studentId: 's1', amountDue: 1600, status: 'pending', lessonIds: ['c1', 'c2', 'c3', 'c4'], lessonDates: ['2026-11-06'] }),
    ],
    cycles: cycleFake(['c1', 'c2', 'c3', 'c4']),
  });
  const res = await executeTeacherCommand(makeCmd('record_payment', { studentId: 's1', amount: 400 }), ctx);
  assert.equal(res.ok, true);
  assert.equal(spies.recordAdvance.length, 1);
  assert.equal(spies.recordAdvanceAllocation[0].allocatedToDebtAmount, 400);
  const stored = paymentsStore().find((p) => p.id === 'p1')!;
  assert.equal(stored.status, 'partial');
  assert.equal(stored.amountPaid, 400);
  assert.equal(spies.addPaymentRecord.length, 0);
});

await check('record_payment: different amount paid today still settles (guard is same-amount only)', async () => {
  const today = todayLocalDateStr();
  const { ctx, spies, paymentsStore } = makeCtx({
    lessons: makeCycleLessons(),
    payments: [
      makePayment({ id: 'p_paid', studentId: 's1', amountDue: 400, amountPaid: 400, status: 'paid', paidDate: today, lessonIds: ['l1'], lessonDates: ['2026-12-04'] }),
      makePayment({ id: 'p1', studentId: 's1', amountDue: 1600, status: 'pending', lessonIds: ['c1', 'c2', 'c3', 'c4'], lessonDates: ['2026-11-06'] }),
    ],
    cycles: cycleFake(['c1', 'c2', 'c3', 'c4']),
  });
  const res = await executeTeacherCommand(makeCmd('record_payment', { studentId: 's1', amount: 500 }), ctx);
  assert.equal(res.ok, true);
  assert.equal(spies.recordAdvance.length, 1);
  const stored = paymentsStore().find((p) => p.id === 'p1')!;
  assert.equal(stored.status, 'partial');
  assert.equal(stored.amountPaid, 500);
  assert.equal(spies.addPaymentRecord.length, 0);
});

await check('record_payment: overpayment settles oldest first, excess becomes advance credit (R2)', async () => {
  const { ctx, spies, paymentsStore } = makeCtx({
    lessons: makeTwoCycleLessons(),
    payments: [
      makePayment({ id: 'p_old', studentId: 's1', amountDue: 1600, status: 'pending', dueDate: '2026-10-02', lessonIds: ['c1', 'c2', 'c3', 'c4'], lessonDates: ['2026-10-02'] }),
      makePayment({ id: 'p_new', studentId: 's1', amountDue: 1600, status: 'pending', dueDate: '2026-11-06', lessonIds: ['c5', 'c6', 'c7', 'c8'], lessonDates: ['2026-11-06'] }),
    ],
    cycles: [
      ...cycleFake(['c1', 'c2', 'c3', 'c4']),
      {
        id: 'cyc_2',
        studentId: 's1',
        studentName: 'علي',
        groupId: 'g1',
        groupName: 'Freitag',
        cycleLength: 4,
        amountDue: 1600,
        lessonDates: ['2026-10-30', '2026-11-06', '2026-11-13', '2026-11-20'],
        lessonIds: ['c5', 'c6', 'c7', 'c8'],
        status: 'due' as const,
      },
    ],
  });
  const res = await executeTeacherCommand(makeCmd('record_payment', { studentId: 's1', amount: 3600 }), ctx);
  assert.equal(res.ok, true);
  assert.equal(spies.recordAdvance.length, 1);
  assert.equal(spies.recordAdvanceAllocation[0].allocatedToDebtAmount, 3200);
  assert.equal(spies.recordAdvanceAllocation[0].excessAdvanceAmount, 400);
  assert.equal(spies.recordAdvanceAllocation[0].excessAdvanceLessons, 1);
  const stored = paymentsStore();
  assert.equal(stored.find((p) => p.id === 'p_old')?.status, 'paid');
  assert.equal(stored.find((p) => p.id === 'p_new')?.status, 'paid');
  const advance = stored.find((p) => p.paymentType === 'advance_payment');
  assert.ok(advance);
  assert.equal(advance!.amountPaid, 400);
  assert.equal(advance!.bundleSize, 1);
  assert.match(res.message, /رصيد مقدّم/);
  assert.match(res.message, /400/);
});

await check('record_payment: partial on a pending record is preserved, never zeroed (R7)', async () => {
  const { ctx, spies, paymentsStore } = makeCtx({
    lessons: makeCycleLessons(),
    payments: [makePayment({ id: 'p1', studentId: 's1', amountDue: 1600, amountPaid: 500, status: 'pending', lessonIds: ['c1', 'c2', 'c3', 'c4'], lessonDates: ['2026-11-06'] })],
    cycles: cycleFake(['c1', 'c2', 'c3', 'c4']),
  });
  const res = await executeTeacherCommand(makeCmd('record_payment', { studentId: 's1', amount: 1100 }), ctx);
  assert.equal(res.ok, true);
  const stored = paymentsStore().find((p) => p.id === 'p1')!;
  assert.equal(stored.amountPaid, 1600);
  assert.equal(stored.status, 'paid');
  assert.equal(stored.remainingBalance, 0);
  assert.equal(spies.recordAdvance.length, 1);
});

await check('record_payment: archived student refuses', async () => {
  const { ctx, spies } = makeCtx({
    students: [makeStudent({ id: 's1', name: 'علي', grade: 'Grade 6', groupId: 'g1', status: 'archived' })],
  });
  const res = await executeTeacherCommand(makeCmd('record_payment', { studentId: 's1', amount: 100 }), ctx);
  assert.equal(res.ok, false);
  assert.match(res.message || '', /مؤرشف/);
  assert.equal(spies.recordAdvance.length, 0);
});

await check('record_payment: recordAdvancePayment seam absent fails honestly', async () => {
  const { ctx, spies } = makeCtx({
    noRecordAdvanceSeam: true,
    lessons: makeCycleLessons(),
    payments: [makePayment({ id: 'p1', studentId: 's1', amountDue: 1600, status: 'pending', lessonIds: ['c1', 'c2', 'c3', 'c4'], lessonDates: ['2026-11-06'] })],
    cycles: cycleFake(['c1', 'c2', 'c3', 'c4']),
  });
  const res = await executeTeacherCommand(makeCmd('record_payment', { studentId: 's1', amount: 1600 }), ctx);
  assert.equal(res.ok, false);
  assert.match(res.message || '', /غير متاح/);
  assert.equal(spies.paymentsWrites.length, 0);
});

await check('record_payment: unknown student fails', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('record_payment', { studentId: 'ghost', amount: 100 }), ctx);
  assert.equal(res.ok, false);
  assert.equal(spies.markCycle.length, 0);
  assert.equal(spies.addPaymentRecord.length, 0);
  assert.equal(spies.recordAdvance.length, 0);
});

/* ----------------------------------------------------- create_homework */
await check('create_homework: group assignment via the app save path (G4/G5/G8)', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(
    makeCmd('create_homework', { groupId: 'g1', setId: 'set1', title: 'واجب الكلمات' }),
    ctx,
  );
  assert.equal(res.ok, true);
  assert.equal(spies.saveAssignment.length, 1);
  const hw = spies.saveAssignment[0];
  assert.equal(hw.setId, 'set1');
  assert.equal(hw.groupId, 'g1');
  assert.equal(hw.assignedStudents?.length, 4);
  assert.equal(hw.contentSource, 'vocab');
  // G4: 2 words × 7 default question types = 14, not the item count (2).
  assert.equal(hw.questionCount, 14);
  assert.equal(hw.targetQuestionCount, 14);
  // G5: the app default is unlimited attempts (0), not 3.
  assert.equal(hw.maxAttempts, 0);
  // G1: no dueDate, no deadline — the homework stays open.
  assert.equal(hw.dueDate, undefined);
  assert.equal(hw.deadline, undefined);
  // G8: the share link comes back in the message.
  assert.match(res.message, /Herr-Abdul-rahman\/ABC1234/);
});

await check('create_homework: dueDate is refused — MCP homework has no deadline (G1/G7)', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(
    makeCmd('create_homework', { groupId: 'g1', setId: 'set1', dueDate: '2026-12-10', title: 'واجب الكلمات' }),
    ctx,
  );
  assert.equal(res.ok, false);
  assert.match(res.message || '', /بدون ميعاد تسليم/);
  assert.equal(spies.saveAssignment.length, 0);
});

await check('create_homework: grammar set refused (G2)', async () => {
  const { ctx, spies } = makeCtx({
    sets: [{ id: 'setG', title: 'قواعد', level: 'A1', setKind: 'grammar', items: [{ id: 'w1', german: 'der', arabic: 'ال' }] } as never],
  });
  const res = await executeTeacherCommand(makeCmd('create_homework', { groupId: 'g1', setId: 'setG' }), ctx);
  assert.equal(res.ok, false);
  assert.match(res.message || '', /قواعد/);
  assert.equal(spies.saveAssignment.length, 0);
});

await check('create_homework: verb set refused (G3)', async () => {
  const { ctx, spies } = makeCtx({
    sets: [{ id: 'setV', title: 'أفعال', level: 'A1', setKind: 'verb_group', items: [{ id: 'w1', german: 'sein', arabic: 'يكون' }] } as never],
  });
  const res = await executeTeacherCommand(makeCmd('create_homework', { groupId: 'g1', setId: 'setV' }), ctx);
  assert.equal(res.ok, false);
  assert.match(res.message || '', /أفعال/);
  assert.equal(spies.saveAssignment.length, 0);
});

await check('create_homework: empty set refused — no 0-question homework', async () => {
  const { ctx, spies } = makeCtx({
    sets: [{ id: 'setE', title: 'فارغ', level: 'A1', setKind: 'vocab', items: [] } as never],
  });
  const res = await executeTeacherCommand(makeCmd('create_homework', { groupId: 'g1', setId: 'setE' }), ctx);
  assert.equal(res.ok, false);
  assert.match(res.message || '', /فارغ/);
  assert.equal(spies.saveAssignment.length, 0);
});

await check('create_homework: studentIds from different groups refused (G6)', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('create_homework', { studentIds: ['s1', 's5'], setId: 'set1' }), ctx);
  assert.equal(res.ok, false);
  assert.match(res.message || '', /مجموعات مختلفة/);
  assert.equal(spies.saveAssignment.length, 0);
});

await check('create_homework: archived student excluded from a group audience (G6)', async () => {
  const { ctx, spies } = makeCtx({
    students: [
      makeStudent({ id: 's1', name: 'علي', grade: 'Grade 6', groupId: 'g1', status: 'archived' }),
      makeStudent({ id: 's2', name: 'سارة', grade: 'Grade 12', groupId: 'g1' }),
      makeStudent({ id: 's3', name: 'عمر', grade: 'A1', groupId: 'g1' }),
      makeStudent({ id: 's4', name: 'ليلى', grade: 'Klasse 5', groupId: 'g1' }),
    ],
  });
  const res = await executeTeacherCommand(makeCmd('create_homework', { groupId: 'g1', setId: 'set1' }), ctx);
  assert.equal(res.ok, true);
  assert.equal(spies.saveAssignment.length, 1);
  assert.equal(spies.saveAssignment[0].assignedStudents?.length, 3);
  assert.equal(spies.saveAssignment[0].assignedStudents?.some((s: { id: string }) => s.id === 's1'), false);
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
  // calendar #11 past-guard: fixed 2026-12-05 went stale; target the
  // Saturday after next Friday (future, off the Friday standing slot).
  const newDate = addDays(nextFriday(), 1);
  const res = await executeTeacherCommand(makeCmd('reschedule_lesson', { lessonId: 'l1', newDate }), ctx);
  assert.equal(res.ok, true);
  assert.deepEqual(spies.updateLesson, [{ id: 'l1', updates: { date: newDate } }]);
  assert.ok(res.message.includes(newDate));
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

await check('cancel_lesson: completed lesson fails with zero calls (G7)', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('cancel_lesson', { lessonId: 'l2' }), ctx);
  assert.equal(res.ok, false);
  assert.equal(spies.cancelLesson.length, 0);
});

/* ---------------------------------------------------------- add_student */
await check('add_student: creates with parent phone, id in message', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(
    // MCP8 A1/A2: groupId + certificateName are now required fields.
    makeCmd('add_student', { name: 'جديد', grade: 'Grade 3', groupId: 'g1', certificateName: 'New Kid', parentPhone: '01011111111' }),
    ctx,
  );
  assert.equal(res.ok, true);
  assert.equal(spies.addStudent.length, 1);
  assert.equal(spies.addStudent[0].name, 'جديد');
  // MCP8 A3: the phone is stored normalized (+20…), never raw.
  assert.equal(spies.addStudent[0].parentPhone, '+201011111111');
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
  // M3 (2026-12-06): same 4 students across 2 lessons on the same day ->
  // 8 entries (one report PER lesson, not one per student per day).
  assert.equal(spies.enqueue.length, 8);
  assert.equal(spies.enqueue[0].kind, 'parent_report');
  assert.match(res.message, /8/);
  assert.match(res.message, /لم يُرسل/);
});

await check('prepare_parent_reports: a student with two lessons the same day gets both reports (M3)', async () => {
  const { ctx, spies } = makeCtx({
    lessons: [
      makeLesson({ id: 'l1', date: '2026-12-04', groupId: 'g1', status: 'scheduled' }),
      makeLesson({ id: 'l4', date: '2026-12-04', groupId: 'g1', status: 'scheduled', time: '17:00' }),
    ],
  });
  const res = await executeTeacherCommand(makeCmd('prepare_parent_reports', { groupId: 'g1', date: '2026-12-04' }), ctx);
  assert.equal(res.ok, true);
  const s1Entries = spies.enqueue.filter((e) => e.studentId === 's1');
  assert.equal(s1Entries.length, 2, 'M3: student s1 must get a report for each of the two lessons');
  assert.deepEqual(
    s1Entries.map((e) => e.lessonId).sort(),
    ['l1', 'l4'],
    'M3: the two reports are for the two different lessons'
  );
});

await check('prepare_parent_reports: already-queued reports are skipped, not re-queued (G1-A)', async () => {
  const { ctx, spies } = makeCtx({
    lessons: [
      makeLesson({ id: 'l1', date: '2026-12-04', groupId: 'g1', status: 'scheduled' }),
      makeLesson({ id: 'l4', date: '2026-12-04', groupId: 'g1', status: 'scheduled', time: '17:00' }),
    ],
    pendingOutbox: [
      { kind: 'parent_report', studentId: 's1', lessonId: 'l1', dateStr: '2026-12-04', message: 'تقرير علي', status: 'pending' },
      { kind: 'parent_report', studentId: 's2', lessonId: 'l1', dateStr: '2026-12-04', message: 'تقرير سارة', status: 'pending' },
    ],
  });
  const res = await executeTeacherCommand(makeCmd('prepare_parent_reports', { groupId: 'g1', date: '2026-12-04' }), ctx);
  assert.equal(res.ok, true);
  // M3: the two already-queued (s1/l1, s2/l1) are skipped, but s1/s2 still
  // get their l4 reports and s3/s4 get both lessons' reports -> 6 new.
  assert.equal(spies.enqueue.length, 6);
  assert.deepEqual(spies.enqueue.map((e) => e.studentId).sort(), ['s1', 's2', 's3', 's3', 's4', 's4']);
  assert.match(res.message, /تم تخطي 2 تقريراً/);
});

await check('prepare_parent_reports: all reports already queued — nothing new, honest message (G1-A)', async () => {
  const { ctx, spies } = makeCtx({
    lessons: [makeLesson({ id: 'l1', date: '2026-12-04', groupId: 'g1', status: 'scheduled' })],
    pendingOutbox: [
      { kind: 'parent_report', studentId: 's1', lessonId: 'l1', dateStr: '2026-12-04', message: 'تقرير علي', status: 'pending' },
      { kind: 'parent_report', studentId: 's2', lessonId: 'l1', dateStr: '2026-12-04', message: 'تقرير سارة', status: 'pending' },
      { kind: 'parent_report', studentId: 's3', lessonId: 'l1', dateStr: '2026-12-04', message: 'تقرير عمر', status: 'pending' },
      { kind: 'parent_report', studentId: 's4', lessonId: 'l1', dateStr: '2026-12-04', message: 'تقرير ليلى', status: 'pending' },
    ],
  });
  const res = await executeTeacherCommand(makeCmd('prepare_parent_reports', { groupId: 'g1', date: '2026-12-04' }), ctx);
  assert.equal(res.ok, true);
  assert.equal(spies.enqueue.length, 0);
  assert.match(res.message, /موجودة في طابور الإرسال بالفعل/);
});

await check('prepare_parent_reports: report carries the online homework link + previous results (G1-B)', async () => {
  const { ctx, spies } = makeCtx({
    lessons: [
      makeLesson({
        id: 'l1',
        date: '2026-12-04',
        groupId: 'g1',
        status: 'completed',
        report: { studentAttendance: { s1: 'present' }, onlineHomeworkAssignmentId: 'hw_cur', onlineHomeworkTitle: 'واجب الحروف' } as never,
      }),
      makeLesson({
        id: 'l0',
        date: '2026-11-27',
        groupId: 'g1',
        status: 'completed',
        report: { studentAttendance: { s1: 'present' }, onlineHomeworkAssignmentId: 'hw_prev', onlineHomeworkTitle: 'واجب الأرقام' } as never,
      }),
    ],
    assignments: [
      { id: 'hw_cur', title: 'واجب الحروف', shortId: 'ABC1234', shareToken: 'tok_cur', groupId: 'g1', setSnapshot: {}, allowedGameModes: [], questionCount: 14, maxAttempts: 0, allowReplay: true, isActive: true, createdAt: '', createdBy: 'Teacher' } as HomeworkAssignment,
      { id: 'hw_prev', title: 'واجب الأرقام', shortId: 'DEF5678', shareToken: 'tok_prev', groupId: 'g1', setSnapshot: {}, allowedGameModes: [], questionCount: 14, maxAttempts: 0, allowReplay: true, isActive: true, createdAt: '', createdBy: 'Teacher' } as HomeworkAssignment,
    ],
    submissions: [
      { id: 'sub1', assignmentId: 'hw_prev', studentId: 's1', studentName: 'علي', status: 'completed', correctAnswersCount: 8, totalQuestions: 10, updatedAt: '2026-11-27T18:00:00.000Z' } as HomeworkSubmission,
    ],
  });
  const res = await executeTeacherCommand(makeCmd('prepare_parent_reports', { groupId: 'g1', date: '2026-12-04' }), ctx);
  assert.equal(res.ok, true);
  assert.equal(spies.enqueue.length, 4);
  const s1Options = spies.queueMessageOptions.find((o) => o.studentId === 's1');
  assert.ok(s1Options);
  assert.equal(s1Options.onlineHomeworkTitle, 'واجب الحروف');
  assert.match(String(s1Options.onlineHomeworkShareUrl || ''), /ABC1234/);
  assert.ok(Array.isArray(s1Options.previousOnlineResultLines));
  assert.ok((s1Options.previousOnlineResultLines as string[]).length > 0);
});

await check('prepare_parent_reports: no lessons on the date fails', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('prepare_parent_reports', { date: '2026-12-25' }), ctx);
  assert.equal(res.ok, false);
  assert.equal(spies.enqueue.length, 0);
});

/* ------------------------------------------------- generate_certificate */
await check('generate_certificate: saves the record FIRST, then builds the PDF from it (G2-A)', async () => {
  const { ctx, spies } = makeCtx({
    // MCP8 (G2-C): the cycle gate requires the latest completed lesson to
    // be the last session of its cycle, so the fixture is 4 completed
    // lessons (latest = 4 of 4) with s1 present throughout.
    lessons: fourCompletedLessons(),
  });
  const res = await executeTeacherCommand(makeCmd('generate_certificate', { studentId: 's1' }), ctx);
  assert.equal(res.ok, true);
  assert.equal(spies.savedCerts.length, 1);
  assert.equal(spies.downloadCert.length, 1);
  const saved = spies.savedCerts[0];
  assert.equal(saved.studentId, 's1');
  assert.equal(saved.certificateType, 'perfect_attendance');
  assert.equal(saved.language, 'de');
  assert.equal(saved.recipientName, 'Ali Ahmed');
  assert.equal(saved.courseOrLevelTitle, 'Deutschkurs A1.2');
  assert.ok(saved.id);
  // The PDF is exported from the SAVED record, not from an unsaved draft.
  assert.equal(spies.downloadCert[0].id, saved.id);
  assert.match(res.message, /حُفظت في سجل الشهادات/);
  assert.match(res.message, /لم تُرسل/);
});

/* F11 (fourth pass, M2): re-approving the SAME generate_certificate
 * command reuses the stamped certificate — no duplicate record, the PDF
 * is re-exported from the saved one. A DIFFERENT command id mints a
 * second certificate (the teacher asked twice on purpose). */
await check('generate_certificate: double-execution of the same command reuses the saved certificate (F11)', async () => {
  const { ctx, spies } = makeCtx({ lessons: fourCompletedLessons() });
  const cmd = makeCmd('generate_certificate', { studentId: 's1' });
  const first = await executeTeacherCommand(cmd, ctx);
  assert.equal(first.ok, true);
  assert.equal(spies.savedCerts.length, 1);
  assert.equal(spies.savedCerts[0].createdByCommandId, cmd.id);
  const second = await executeTeacherCommand(cmd, ctx);
  assert.equal(second.ok, true);
  assert.equal(spies.savedCerts.length, 1, 're-run must not mint a second certificate');
  assert.equal(spies.downloadCert.length, 2, 'the PDF is re-exported from the saved record');
  assert.equal(spies.downloadCert[1].id, spies.savedCerts[0].id);
  assert.match(second.message, /لم تُنشأ شهادة مكررة/);
  // A different command id is a genuinely new request — it mints again.
  // (makeCmd derives the id from the type, so override it explicitly.)
  const otherCmd = { ...makeCmd('generate_certificate', { studentId: 's1' }), id: 'cmd_generate_certificate_second' };
  const other = await executeTeacherCommand(otherCmd, ctx);
  assert.equal(other.ok, true);
  assert.equal(spies.savedCerts.length, 2);
});

await check('generate_certificate: student missing from a lesson map is NOT counted present (G2-B)', async () => {
  const { ctx, spies } = makeCtx({
    lessons: [
      // MCP8 (G2-C): 4 completed lessons so the latest (l2, 2026-12-03)
      // resolves to 4 of 4 and passes the cycle gate. s1 is missing from
      // l2's map (joined the group later) — the old inline formula counted
      // it present via the lesson-wide fallback; the shared counter
      // excludes that lesson from s1's denominator entirely.
      makeLesson({ id: 'c1', date: '2026-11-24', groupId: 'g1', status: 'completed', sessionNumber: 1, report: { studentAttendance: { s1: 'present' } } as never }),
      makeLesson({ id: 'c2', date: '2026-11-26', groupId: 'g1', status: 'completed', sessionNumber: 2, report: { studentAttendance: { s1: 'present' } } as never }),
      makeLesson({ id: 'l2b', date: '2026-12-01', groupId: 'g1', status: 'completed', sessionNumber: 3, report: { studentAttendance: { s1: 'absent' } } as never }),
      makeLesson({ id: 'l2', date: '2026-12-03', groupId: 'g1', status: 'completed', sessionNumber: 4, report: { studentAttendance: { s2: 'present' } } as never }),
    ],
  });
  const res = await executeTeacherCommand(makeCmd('generate_certificate', { studentId: 's1' }), ctx);
  assert.equal(res.ok, true);
  assert.equal(spies.savedCerts.length, 1);
  // Only the lessons that name s1 count: 2 attended of 3 (the lesson whose
  // map omits s1 is excluded, not counted present as the old code did).
  assert.equal(spies.savedCerts[0].gradeOrScore, '67% (2/3)');
  assert.equal(spies.savedCerts[0].certificateType, 'achievement');
});

await check('generate_certificate: no addCertificate seam fails honestly, no PDF built', async () => {
  const { ctx, spies } = makeCtx({ noCertificateSeam: true });
  const res = await executeTeacherCommand(makeCmd('generate_certificate', { studentId: 's1' }), ctx);
  assert.equal(res.ok, false);
  assert.match(res.message || '', /غير متاح/);
  assert.equal(spies.downloadCert.length, 0);
  assert.equal(spies.savedCerts.length, 0);
});

await check('generate_certificate: PDF export fails after save — record kept, honest message', async () => {
  const { ctx, spies } = makeCtx({ certPdfFails: true, lessons: fourCompletedLessons() });
  const res = await executeTeacherCommand(makeCmd('generate_certificate', { studentId: 's1' }), ctx);
  assert.equal(res.ok, false);
  assert.match(res.message || '', /تم حفظ الشهادة في سجل الشهادات/);
  assert.match(res.message || '', /تعذّر إنشاء ملف PDF/);
  assert.equal(spies.savedCerts.length, 1);
  assert.equal(spies.downloadCert.length, 1);
});

await check('generate_certificate: unknown student fails', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('generate_certificate', { studentId: 'ghost' }), ctx);
  assert.equal(res.ok, false);
  assert.equal(spies.downloadCert.length, 0);
  assert.equal(spies.savedCerts.length, 0);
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

// homework on its due day while reporting success.
await check('extend_homework_deadline: DISABLED — refuses, nothing saved', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('extend_homework_deadline', { assignmentId: 'hw1', newDueDate: '2026-12-20' }), ctx);
  assert.equal(res.ok, false);
  assert.match(res.message || '', /موقوف مؤقتاً/);
  assert.equal(spies.saveLocal.length, 0);
});

await check('extend_homework_deadline: DISABLED — refuses an unknown assignment too', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('extend_homework_deadline', { assignmentId: 'ghost', newDueDate: '2026-12-20' }), ctx);
  assert.equal(res.ok, false);
  assert.match(res.message || '', /موقوف مؤقتاً/);
  assert.equal(spies.saveLocal.length, 0);
});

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

await check('send_payment_reminder: full cycle + profile reach the message builder (S1)', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('send_payment_reminder', { studentId: 's1' }), ctx);
  assert.equal(res.ok, true);
  assert.equal(spies.reminderMessages.length, 1);
  const { cycle, profile } = spies.reminderMessages[0] as { cycle: Record<string, unknown>; profile: Record<string, unknown> };
  assert.equal(cycle.id, 'cyc_1');
  assert.equal(cycle.amountDue, 1600);
  assert.deepEqual(cycle.lessonIds, ['l1']);
  assert.equal(cycle.status, 'due');
  assert.equal(profile.displayNameAr, 'أ. عبد الرحمن');
});

await check('send_payment_reminder: ALL due cycles queue, not just the first (S2)', async () => {
  const { ctx, spies } = makeCtx({
    cycles: [
      { id: 'cyc_1', studentId: 's1', studentName: 'علي', groupId: 'g1', groupName: 'Freitag', cycleLength: 4, amountDue: 1600, lessonDates: ['2026-11-06'], lessonIds: ['c1'], status: 'due' },
      { id: 'cyc_2', studentId: 's1', studentName: 'علي', groupId: 'g1', groupName: 'Freitag', cycleLength: 4, amountDue: 800, lessonDates: ['2026-10-02'], lessonIds: ['c5'], status: 'due' },
    ],
  });
  const res = await executeTeacherCommand(makeCmd('send_payment_reminder', { studentId: 's1' }), ctx);
  assert.equal(res.ok, true);
  assert.equal(spies.enqueue.length, 2);
  assert.equal(spies.reminderMessages.length, 2);
  assert.match(res.message, /1600 جنيه \+ 800 جنيه/);
});

await check('send_payment_reminder: cycle already sent today is skipped, the other queues (S2)', async () => {
  const { ctx, spies } = makeCtx({
    cycles: [
      { id: 'cyc_1', studentId: 's1', studentName: 'علي', groupId: 'g1', groupName: 'Freitag', cycleLength: 4, amountDue: 1600, lessonDates: ['2026-11-06'], lessonIds: ['c1'], status: 'due' },
      { id: 'cyc_2', studentId: 's1', studentName: 'علي', groupId: 'g1', groupName: 'Freitag', cycleLength: 4, amountDue: 800, lessonDates: ['2026-10-02'], lessonIds: ['c5'], status: 'due' },
    ],
    sentReminderCycleIds: ['cyc_1'],
  });
  const res = await executeTeacherCommand(makeCmd('send_payment_reminder', { studentId: 's1' }), ctx);
  assert.equal(res.ok, true);
  assert.equal(spies.enqueue.length, 1);
  assert.match(String(spies.enqueue[0].message), /800/);
  assert.match(res.message, /تم تخطي 1 تذكيراً مكرراً/);
});

await check('send_payment_reminder: identical pending message is skipped, not re-queued (S2)', async () => {
  const { ctx, spies } = makeCtx({
    pendingOutbox: [
      { kind: 'payment_reminder', studentId: 's1', dateStr: todayLocalDateStr(), message: 'تذكير بالدفع: علي — 1600 جنيه', status: 'pending' },
    ],
  });
  const res = await executeTeacherCommand(makeCmd('send_payment_reminder', { studentId: 's1' }), ctx);
  assert.equal(res.ok, false);
  assert.match(res.message || '', /موجود بالفعل اليوم/);
  assert.equal(spies.enqueue.length, 0);
});

/* ------------------------------------------------------------- block_date */
/* MCP8 (G8/G9): block_date is DISABLED — there is no holidays store in the
   app, so the old mass-cancel behaviour was removed (see the MCP8
   block_date disabled-refusal check at the end of this file). */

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

// S3 (sixth-pass 2026-12-07): the course level unlock store
// (src/shared/courseLevelUnlocks.ts) is deleted with the removed
// feature — the 'course level unlock store (real)' check that lived
// here was removed with it. The removal itself is guarded in
// mcpUnlockSync.test.ts (command types stay removed) and in
// sixthPassW1SyncGaps.test.ts (module + DTO field stay gone).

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

/** Fix #2: an income transaction linked to a payment record. */
function makeFinanceTx(partial: Partial<FinanceTransaction> & { id: string }): FinanceTransaction {
  return {
    type: 'income',
    amount: 1600,
    accountId: 'acc_main_cash',
    categoryId: 'cat_student_fees',
    date: '2026-11-30',
    relatedStudentId: 's1',
    relatedPaymentId: 'p1',
    createdAt: '2026-11-30T00:00:00.000Z',
    ...partial,
  } as FinanceTransaction;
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

/* ------------------------------------------- Fix #2: payment records also adjust Finance */
await check('Fix #2 delete: linked income transaction is deleted with the record', async () => {
  const { ctx, paymentsStore, financeStore, spies } = makeCtx({
    payments: [makePaidRecord({ id: 'p1' })],
    finance: [makeFinanceTx({ id: 'tx1', amount: 1600, relatedPaymentId: 'p1' })],
  });
  const res = await executeTeacherCommand(makeCmd('delete_payment_record', { recordId: 'p1' }), ctx);
  assert.equal(res.ok, true);
  assert.equal(paymentsStore().find((p) => p.id === 'p1')!.deleted, true);
  assert.equal(financeStore().find((t) => t.id === 'tx1')!.deleted, true);
  assert.deepEqual(spies.financeDeleted, ['tx1']);
  assert.ok(res.message.includes('المالية'), 'message states the Finance change');
  assert.ok(res.message.includes('1600'), 'message names the reversed amount');
});

await check('Fix #2 delete: no linked transaction → honest message, no crash', async () => {
  const { ctx, paymentsStore, spies } = makeCtx({ payments: [makePaidRecord({ id: 'p1' })], finance: [] });
  const res = await executeTeacherCommand(makeCmd('delete_payment_record', { recordId: 'p1' }), ctx);
  assert.equal(res.ok, true);
  assert.equal(paymentsStore().find((p) => p.id === 'p1')!.deleted, true);
  assert.equal(spies.financeDeleted.length, 0);
  assert.equal(spies.financeUpdated.length, 0);
  assert.ok(res.message.includes('لا توجد معاملة إيراد مرتبطة'), 'message says no linked transaction');
});

await check('Fix #2 delete: linked income bigger than the record (FIFO excess) → shrunk by exactly the record amount', async () => {
  const { ctx, financeStore, spies } = makeCtx({
    payments: [makePaidRecord({ id: 'p1' })],
    finance: [makeFinanceTx({ id: 'tx1', amount: 2400, relatedPaymentId: 'p1' })],
  });
  const res = await executeTeacherCommand(makeCmd('delete_payment_record', { recordId: 'p1' }), ctx);
  assert.equal(res.ok, true);
  const tx = financeStore().find((t) => t.id === 'tx1')!;
  assert.equal(tx.deleted, undefined);
  assert.equal(tx.amount, 800);
  assert.deepEqual(spies.financeDeleted, []);
  assert.equal(spies.financeUpdated.length, 1);
  assert.ok(res.message.includes('1600'), 'message names the reversed amount');
});

await check('Fix #2 delete: legacy pay_l_ link is reversed too', async () => {
  const { ctx, financeStore } = makeCtx({
    payments: [makePaidRecord({ id: 'p1', lessonIds: ['l1'] })],
    finance: [makeFinanceTx({ id: 'tx1', amount: 1600, relatedPaymentId: 'pay_l_l1' })],
  });
  const res = await executeTeacherCommand(makeCmd('delete_payment_record', { recordId: 'p1' }), ctx);
  assert.equal(res.ok, true);
  assert.equal(financeStore().find((t) => t.id === 'tx1')!.deleted, true);
});

await check('Fix #2 update: lowering the amount shrinks the linked income by the delta', async () => {
  const { ctx, financeStore } = makeCtx({
    payments: [makePaidRecord({ id: 'p1' })],
    finance: [makeFinanceTx({ id: 'tx1', amount: 1600, relatedPaymentId: 'p1' })],
  });
  const res = await executeTeacherCommand(makeCmd('update_payment_record', { recordId: 'p1', amount: 1200 }), ctx);
  assert.equal(res.ok, true);
  assert.equal(financeStore().find((t) => t.id === 'tx1')!.amount, 1200);
  assert.ok(res.message.includes('المالية'), 'message states the Finance change');
  assert.ok(res.message.includes('400'), 'message names the delta');
});

await check('Fix #2 update: raising the amount grows the linked income by the delta', async () => {
  const { ctx, financeStore } = makeCtx({
    payments: [makePaidRecord({ id: 'p1', amountPaid: 1200, amountDue: 1600, status: 'partial' })],
    finance: [makeFinanceTx({ id: 'tx1', amount: 1200, relatedPaymentId: 'p1' })],
  });
  const res = await executeTeacherCommand(makeCmd('update_payment_record', { recordId: 'p1', amount: 1600 }), ctx);
  assert.equal(res.ok, true);
  assert.equal(financeStore().find((t) => t.id === 'tx1')!.amount, 1600);
  assert.ok(res.message.includes('المالية'), 'message states the Finance change');
});

await check('Fix #2 update: raising with no linked transaction creates one for the full new amount', async () => {
  const { ctx, spies } = makeCtx({
    payments: [makePaidRecord({ id: 'p1', amountPaid: 1200, amountDue: 1600, status: 'partial' })],
    finance: [],
  });
  const res = await executeTeacherCommand(makeCmd('update_payment_record', { recordId: 'p1', amount: 1600 }), ctx);
  assert.equal(res.ok, true);
  assert.equal(spies.financeAdded.length, 1);
  assert.equal(spies.financeAdded[0].amount, 1600);
  assert.equal(spies.financeAdded[0].relatedPaymentId, 'p1');
  assert.equal(spies.financeAdded[0].type, 'income');
  assert.ok(res.message.includes('أُنشئت معاملة إيراد'), 'message states a new income transaction was created');
});

await check('Fix #2 update: amount 0 reverses the full linked income', async () => {
  const { ctx, financeStore } = makeCtx({
    payments: [makePaidRecord({ id: 'p1' })],
    finance: [makeFinanceTx({ id: 'tx1', amount: 1600, relatedPaymentId: 'p1' })],
  });
  const res = await executeTeacherCommand(makeCmd('update_payment_record', { recordId: 'p1', amount: 0 }), ctx);
  assert.equal(res.ok, true);
  assert.equal(financeStore().find((t) => t.id === 'tx1')!.deleted, true);
  assert.ok(res.message.includes('غير مدفوع'), 'message states the record is unpaid now');
});

await check('Fix #2 update: missing Finance seam fails honestly before any write', async () => {
  const { ctx, spies } = makeCtx({ payments: [makePaidRecord({ id: 'p1' })], noFinanceSeam: true });
  const res = await executeTeacherCommand(makeCmd('update_payment_record', { recordId: 'p1', amount: 1200 }), ctx);
  assert.equal(res.ok, false);
  assert.ok(res.message.includes('المالية'), 'message names Finance');
  assert.equal(spies.paymentsWrites.length, 0);
});

await check('Fix #2 delete: missing Finance seam fails honestly before any write', async () => {
  const { ctx, paymentsStore } = makeCtx({ payments: [makePaidRecord({ id: 'p1' })], noFinanceSeam: true });
  const res = await executeTeacherCommand(makeCmd('delete_payment_record', { recordId: 'p1' }), ctx);
  assert.equal(res.ok, false);
  assert.ok(res.message.includes('المالية'), 'message names Finance');
  assert.equal(paymentsStore().find((p) => p.id === 'p1')!.deleted, undefined);
});

await check('Fix #2 update: date-only edit needs no Finance seam', async () => {
  const { ctx, paymentsStore } = makeCtx({ payments: [makePaidRecord({ id: 'p1' })], noFinanceSeam: true });
  const res = await executeTeacherCommand(makeCmd('update_payment_record', { recordId: 'p1', paidDate: '2026-12-01' }), ctx);
  assert.equal(res.ok, true);
  assert.equal(paymentsStore().find((p) => p.id === 'p1')!.paidDate, '2026-12-01');
});

await check('Fix #2 card: update shows the Finance change (decrease)', async () => {
  const ctx = {
    students: [{ id: 's1', name: 'علي' }],
    groups: [],
    lessons: [],
    payments: [makePaidRecord({ id: 'p1' })],
    app: { financeTransactions: [makeFinanceTx({ id: 'tx1', amount: 1600, relatedPaymentId: 'p1' })] },
  } as unknown as Parameters<typeof buildTeacherCommandDetailLines>[1];
  const lines = buildTeacherCommandDetailLines(
    { type: 'update_payment_record', payload: { recordId: 'p1', amount: 1200 } } as never,
    ctx,
  );
  const text = lines.map((l) => `${l.label}:${l.value}`).join(' | ');
  assert.ok(text.includes('المالية'), 'Finance line shown');
  assert.ok(text.includes('400'), 'delta shown');
});

await check('Fix #2 card: delete shows the Finance change; no linked tx says so', async () => {
  const withTx = {
    students: [{ id: 's1', name: 'علي' }],
    groups: [],
    lessons: [],
    payments: [makePaidRecord({ id: 'p1' })],
    app: { financeTransactions: [makeFinanceTx({ id: 'tx1', amount: 1600, relatedPaymentId: 'p1' })] },
  } as unknown as Parameters<typeof buildTeacherCommandDetailLines>[1];
  const lines = buildTeacherCommandDetailLines(
    { type: 'delete_payment_record', payload: { recordId: 'p1' } } as never,
    withTx,
  );
  const text = lines.map((l) => `${l.label}:${l.value}`).join(' | ');
  assert.ok(text.includes('المالية'), 'Finance line shown');
  assert.ok(text.includes('1600'), 'amount shown');
  const withoutTx = {
    students: [{ id: 's1', name: 'علي' }],
    groups: [],
    lessons: [],
    payments: [makePaidRecord({ id: 'p1' })],
    app: { financeTransactions: [] },
  } as unknown as Parameters<typeof buildTeacherCommandDetailLines>[1];
  const lines2 = buildTeacherCommandDetailLines(
    { type: 'delete_payment_record', payload: { recordId: 'p1' } } as never,
    withoutTx,
  );
  const text2 = lines2.map((l) => `${l.label}:${l.value}`).join(' | ');
  assert.ok(text2.includes('لا توجد معاملة إيراد مرتبطة'), 'no-linked note shown');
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

/* ------------------------------------------------------------------ */
/* Coverage expansion (audit gaps 1/2/3/5/7, 2026-12-04)              */
/* ------------------------------------------------------------------ */

await check('complete_lesson: saves the report via the app save, absent named, payment untouched', async () => {
  const { ctx, spies } = makeCtx();
  const lessons = ctx.lessons;
  const res = await executeTeacherCommand(
    makeCmd('complete_lesson', {
      lessonId: 'l1',
      attendance: { s1: 'absent' },
      taught: 'الأكل والشرب',
      homework: 'راجع الكلمات',
      recordingLink: 'https://grain.example/r1',
      performance: { s2: { level: 'excellent' } },
    }),
    ctx,
  );
  assert.equal(res.ok, true);
  assert.match(res.message, /تم إكمال حصة 2026-12-04 الساعة 15:00/);
  assert.match(res.message, /الغائب: علي/);
  assert.equal(spies.savedReports.length, 1);
  const report = spies.savedReports[0].report;
  assert.deepEqual(report.studentAttendance, { s1: 'absent', s2: 'present', s3: 'present', s4: 'present' });
  assert.equal(report.attendanceStatus, 'present');
  assert.equal(report.arabicTopicsExplained, 'الأكل والشرب');
  assert.equal(report.homeworkDescription, 'راجع الكلمات');
  assert.equal(report.recordingLink, 'https://grain.example/r1');
  assert.equal((report.studentPerformance as Record<string, { level: string }>).s2.level, 'excellent');
  assert.equal('studentPayments' in report, false);
  assert.equal('paymentStatus' in report, false);
  assert.equal(lessons.find((l) => l.id === 'l1')?.status, 'completed');
});

await check('complete_lesson: unknown student / cancelled lesson refused, nothing saved', async () => {
  const { ctx, spies } = makeCtx();
  const unknown = await executeTeacherCommand(
    makeCmd('complete_lesson', { lessonId: 'l1', attendance: { sX: 'absent' } }),
    ctx,
  );
  assert.equal(unknown.ok, false);
  assert.ok(unknown.message.includes('ليس من طلبة هذه الحصة'));
  const cancelled = await executeTeacherCommand(
    makeCmd('complete_lesson', { lessonId: 'l3', attendance: { s1: 'present' } }),
    ctx,
  );
  assert.equal(cancelled.ok, false);
  assert.ok(cancelled.message.includes('ملغاة'));
  assert.equal(spies.savedReports.length, 0);
});

await check('complete_lesson: re-saving a completed lesson updates the report', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(
    makeCmd('complete_lesson', { lessonId: 'l2', attendance: { s1: 'present' } }),
    ctx,
  );
  assert.equal(res.ok, true);
  assert.match(res.message, /تحديث تقرير/);
  assert.equal(spies.savedReports.length, 1);
});

await check('complete_lesson: missing save seam fails honestly', async () => {
  const { ctx, spies } = makeCtx({ noSaveReportSeam: true });
  const res = await executeTeacherCommand(
    makeCmd('complete_lesson', { lessonId: 'l1', attendance: { s1: 'present' } }),
    ctx,
  );
  assert.equal(res.ok, false);
  assert.ok(res.message.includes('غير متاحة'));
  assert.equal(spies.savedReports.length, 0);
});

await check('publish_portal_snapshot: one student publishes with the command ownerUid', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('publish_portal_snapshot', { studentId: 's1' }), ctx);
  assert.equal(res.ok, true);
  assert.deepEqual(spies.publishedSnapshots, [{ studentId: 's1', ownerUid: 'teacher1' }]);
  assert.match(res.message, /تم تحديث بيانات بوابة علي/);
});

await check('publish_portal_snapshot: publish failure is honest, unknown student refused', async () => {
  const { ctx, spies } = makeCtx({ publishFails: true });
  const failed = await executeTeacherCommand(makeCmd('publish_portal_snapshot', { studentId: 's1' }), ctx);
  assert.equal(failed.ok, false);
  assert.ok(failed.message.includes('تعذّر'));
  assert.equal(spies.publishedSnapshots.length, 1);
  // R1-19: the failure message promises an automatic retry — the retry
  // must actually be requested (publisher hook pass + its 60s retry).
  assert.equal(spies.republish.length, 1, 'R1-19: a failed single publish must request a republish pass');
  assert.ok(failed.message.includes('سيُعاد تلقائياً'), 'R1-19: the message still promises the retry');
  const unknown = await executeTeacherCommand(makeCmd('publish_portal_snapshot', { studentId: 'ghost' }), ctx);
  assert.equal(unknown.ok, false);
  assert.ok(unknown.message.includes('غير موجود'));
  // No republish for a refusal (nothing to retry — the student does not exist).
  assert.equal(spies.republish.length, 1, 'R1-19: an unknown-student refusal must not request a republish');
});

await check('publish_portal_snapshot: success requests NO republish; bulk failure does (R1-19)', async () => {
  const { ctx, spies } = makeCtx();
  const ok = await executeTeacherCommand(makeCmd('publish_portal_snapshot', { studentId: 's1' }), ctx);
  assert.equal(ok.ok, true);
  assert.equal(spies.republish.length, 0, 'R1-19: a successful publish needs no retry pass');
  const { ctx: ctx2, spies: spies2 } = makeCtx({ publishFails: true });
  const bulkFailed = await executeTeacherCommand(makeCmd('publish_portal_snapshot', { all: true }), ctx2);
  assert.equal(bulkFailed.ok, false);
  assert.equal(spies2.republish.length, 1, 'R1-19: a failed bulk publish must request a republish pass');
});

await check('publish_portal_snapshot: the UI sites request the retry they promise (R1-19)', async () => {
  // Source pins: each manual publish flow that tells the teacher the
  // publish "will retry automatically" must actually call
  // requestPortalRepublish() on failure — otherwise the promise is false.
  const profileSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'components', 'StudentProfileModal.tsx'), 'utf8');
  assert.ok(
    profileSrc.includes("if (!published) requestPortalRepublish();"),
    'R1-19: StudentProfileModal create-link failure must request a republish'
  );
  assert.ok(
    profileSrc.includes("if (!ok) requestPortalRepublish();"),
    'R1-19: StudentProfileModal update-now failure must request a republish'
  );
  const mgmtSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'pages', 'ParentPortalManagementPage.tsx'), 'utf8');
  assert.ok(
    mgmtSrc.includes("if (!ok) requestPortalRepublish();"),
    'R1-19: management-page single update failure must request a republish'
  );
  assert.ok(
    mgmtSrc.includes("if (result.failed > 0 || result.stoppedEarly) requestPortalRepublish();"),
    'R1-19: management-page bulk failure must request a republish'
  );
});

await check('publish_portal_snapshot: all publishes every linked student, skips the token-less', async () => {
  const { ctx, spies } = makeCtx({ tokenlessStudentIds: ['s5'] });
  const res = await executeTeacherCommand(makeCmd('publish_portal_snapshot', { all: true }), ctx);
  assert.equal(res.ok, true);
  assert.match(res.message, /تم تحديث 4 بوابة/);
  assert.match(res.message, /بلا لينك تم تخطيهم/);
  assert.equal(spies.publishedSnapshots.length, 4);
  assert.equal(spies.publishedSnapshots.some((p) => p.studentId === 's5'), false);
});

await check('add_lesson: one-off lesson mirrors the app modal (price from the group, never invented)', async () => {
  // Tomorrow, so the date stays valid no matter when the suite runs.
  const d = tomorrow();
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(
    makeCmd('add_lesson', { groupId: 'g1', date: d, time: '17:00' }),
    ctx,
  );
  assert.equal(res.ok, true);
  assert.match(res.message, new RegExp(`تمت إضافة حصة Freitag يوم ${d} الساعة 17:00`));
  assert.equal(spies.addedLessons.length, 1);
  const created = spies.addedLessons[0];
  assert.equal(created.groupId, 'g1');
  assert.equal(created.date, d);
  assert.equal(created.time, '17:00');
  assert.equal(created.durationMinutes, 60);
  assert.equal(created.type, 'online');
  assert.equal(created.status, 'scheduled');
  assert.equal(created.amountDue, 400);
  assert.equal(created.paymentStatus, 'pending');
});

await check('add_lesson: duplicate slot and cross-group overlap refused', async () => {
  // Tomorrow, so the dates stay valid; l1 sits tomorrow 15:00–16:00 so
  // the g2 15:30 lesson overlaps it (the old fixed 2026-12-04 date went
  // stale on 2026-12-05 and the executor refused it as past instead).
  const d = tomorrow();
  const { ctx, spies } = makeCtx({
    lessons: [
      makeLesson({ id: 'l1', date: d, groupId: 'g1', status: 'scheduled' }),
      makeLesson({ id: 'l2', date: addDays(d, -1), groupId: 'g1', status: 'completed', report: { studentAttendance: { s1: 'present' } } as never }),
      makeLesson({ id: 'l3', date: addDays(d, -2), groupId: 'g1', status: 'cancelled' }),
    ],
  });
  const first = await executeTeacherCommand(
    makeCmd('add_lesson', { groupId: 'g1', date: d, time: '17:00' }),
    ctx,
  );
  assert.equal(first.ok, true);
  const dup = await executeTeacherCommand(
    makeCmd('add_lesson', { groupId: 'g1', date: d, time: '17:00' }),
    ctx,
  );
  assert.equal(dup.ok, false);
  assert.ok(dup.message.includes('يتعارض'));
  // l1 is g1 tomorrow 15:00–16:00; a g2 lesson at 15:30 overlaps it.
  const overlap = await executeTeacherCommand(
    makeCmd('add_lesson', { groupId: 'g2', date: d, time: '15:30' }),
    ctx,
  );
  assert.equal(overlap.ok, false);
  assert.ok(overlap.message.includes('يتعارض'));
  assert.equal(spies.addedLessons.length, 1);
});

await check('add_lesson: past date / unknown group / student from another group refused', async () => {
  // Past = two days ago, valid = tomorrow — both stay true over time.
  const d = tomorrow();
  const pastDate = addDays(fmtLocalDate(new Date()), -2);
  const { ctx, spies } = makeCtx();
  const past = await executeTeacherCommand(
    makeCmd('add_lesson', { groupId: 'g1', date: pastDate, time: '17:00' }),
    ctx,
  );
  assert.equal(past.ok, false);
  assert.ok(past.message.includes('ماضٍ'));
  const noGroup = await executeTeacherCommand(
    makeCmd('add_lesson', { groupId: 'gX', date: d, time: '17:00' }),
    ctx,
  );
  assert.equal(noGroup.ok, false);
  assert.ok(noGroup.message.includes('غير موجودة'));
  const wrongStudent = await executeTeacherCommand(
    makeCmd('add_lesson', { groupId: 'g1', date: d, time: '17:00', studentId: 's5' }),
    ctx,
  );
  assert.equal(wrongStudent.ok, false);
  assert.ok(wrongStudent.message.includes('ليس في مجموعة'));
  assert.equal(spies.addedLessons.length, 0);
});

await check('delete_lesson: soft-deletes one scheduled lesson, message names undo + Zoom', async () => {
  const { ctx, spies } = makeCtx();
  const lessons = ctx.lessons;
  const res = await executeTeacherCommand(makeCmd('delete_lesson', { lessonId: 'l1' }), ctx);
  assert.equal(res.ok, true);
  assert.deepEqual(spies.deletedLessons, ['l1']);
  assert.match(res.message, /المحذوفة مؤخراً/);
  assert.match(res.message, /زوم/);
  assert.equal(lessons.find((l) => l.id === 'l1')?.deleted, true);
});

await check('delete_lesson: paid / cancelled / unknown lessons refused', async () => {
  const paidLesson = makeLesson({ id: 'lPaid', date: '2026-12-04', groupId: 'g1', status: 'completed', amountPaid: 400 });
  const { ctx, spies } = makeCtx({ lessons: [paidLesson, makeLesson({ id: 'l3', date: '2026-12-02', groupId: 'g1', status: 'cancelled' })] });
  const paid = await executeTeacherCommand(makeCmd('delete_lesson', { lessonId: 'lPaid' }), ctx);
  assert.equal(paid.ok, false);
  assert.ok(paid.message.includes('مدفوعة'));
  const cancelled = await executeTeacherCommand(makeCmd('delete_lesson', { lessonId: 'l3' }), ctx);
  assert.equal(cancelled.ok, false);
  assert.ok(cancelled.message.includes('ملغاة بالفعل'));
  const unknown = await executeTeacherCommand(makeCmd('delete_lesson', { lessonId: 'ghost' }), ctx);
  assert.equal(unknown.ok, false);
  assert.ok(unknown.message.includes('غير موجودة'));
  assert.equal(spies.deletedLessons.length, 0);
});

await check('edit_group: sessionCount 4→8 (Taleen case) shows old → new', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('edit_group', { groupId: 'g1', sessionCount: 8 }), ctx);
  assert.equal(res.ok, true);
  assert.equal(spies.updateGroup.length, 1);
  assert.equal(spies.updateGroup[0].updates.sessionCount, 8);
  assert.match(res.message, /عدد الحصص في الدورة: 4 ← 8/);
});

await check('edit_group: sessionCount 1 warns about the per-lesson flip; price shows old → new', async () => {
  const { ctx, spies } = makeCtx();
  const flip = await executeTeacherCommand(makeCmd('edit_group', { groupId: 'g1', sessionCount: 1 }), ctx);
  assert.equal(flip.ok, true);
  assert.match(flip.message, /بالحصة \(per-lesson\)/);
  const price = await executeTeacherCommand(
    makeCmd('edit_group', { groupId: 'g1', monthlyPackagePrice: 2000 }),
    ctx,
  );
  assert.equal(price.ok, true);
  assert.match(price.message, /سعر الباقة: 1600 جنيه ← 2000 جنيه/);
  assert.equal(spies.updateGroup.length, 2);
});

await check('edit_group: unknown / archived group refused', async () => {
  const archived = makeGroup({ id: 'gArch', name: 'قديمة', status: 'archived' });
  const { ctx, spies } = makeCtx({ groups: [archived] });
  const unknown = await executeTeacherCommand(makeCmd('edit_group', { groupId: 'gX', sessionCount: 8 }), ctx);
  assert.equal(unknown.ok, false);
  assert.ok(unknown.message.includes('غير موجودة'));
  const arch = await executeTeacherCommand(makeCmd('edit_group', { groupId: 'gArch', sessionCount: 8 }), ctx);
  assert.equal(arch.ok, false);
  assert.ok(arch.message.includes('مؤرشفة'));
  assert.equal(spies.updateGroup.length, 0);
});

/* -------------------------------- MCP8 (item 8): promote / move / add_student */
await check('MCP8 promote: archived students are skipped, never promoted, and counted honestly', async () => {
  const { ctx, spies } = makeCtx({
    students: [
      makeStudent({ id: 's1', name: 'علي', grade: 'Grade 6', groupId: 'g1' }),
      makeStudent({ id: 'sA', name: 'مؤرشف', grade: 'Grade 6', groupId: 'g1', status: 'archived' }),
      makeStudent({ id: 's5', name: 'يوسف', grade: 'Grade 11', groupId: 'g2' }),
    ],
  });
  const res = await executeTeacherCommand(makeCmd('promote_students', {}), ctx);
  assert.equal(res.ok, true);
  // The archived student is never touched…
  assert.ok(!spies.updateStudent.some((c) => c.id === 'sA'), 'archived student must not be promoted');
  // …and the message says so honestly (promoted 2, skipped 1 archived).
  assert.match(res.message, /تم ترقية 2/);
  assert.match(res.message, /1 طالب مؤرشف/);
});

await check('MCP8 promote: group grade follows its promoted students via updateGroup', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('promote_students', {}), ctx);
  assert.equal(res.ok, true);
  // g1 (Grade 6) -> Grade 7, g2 (Grade 11) -> Grade 12, via the app's own updateGroup.
  assert.deepEqual(
    spies.updateGroup.map((c) => [c.id, c.updates.grade]).sort(),
    [['g1', 'Grade 7'], ['g2', 'Grade 12']].sort(),
  );
  assert.match(res.message, /تحديث صف/);
});

await check('MCP8 promote: group grade untouched when already at the next grade or mixed', async () => {
  // Group already on the next grade: no updateGroup call for it.
  const already = makeCtx({
    students: [makeStudent({ id: 's1', name: 'علي', grade: 'Grade 6', groupId: 'g1' })],
    groups: [makeGroup({ id: 'g1', name: 'Freitag', grade: 'Grade 7' })],
  });
  const res1 = await executeTeacherCommand(makeCmd('promote_students', {}), already.ctx);
  assert.equal(res1.ok, true);
  assert.equal(already.spies.updateGroup.length, 0);
  // Mixed-grade group (students promote to different next grades): the
  // group grade is left alone rather than guessed.
  const mixed = makeCtx({
    students: [
      makeStudent({ id: 's1', name: 'علي', grade: 'Grade 6', groupId: 'g1' }),
      makeStudent({ id: 's2', name: 'سارة', grade: 'Grade 8', groupId: 'g1' }),
    ],
    groups: [makeGroup({ id: 'g1', name: 'Freitag', grade: 'Grade 6' })],
  });
  const res2 = await executeTeacherCommand(makeCmd('promote_students', {}), mixed.ctx);
  assert.equal(res2.ok, true);
  assert.equal(mixed.spies.updateGroup.length, 0);
  assert.match(res2.message, /مختلفة/);
});

await check('MCP8 move: archived student refused, nothing moved', async () => {
  const { ctx, spies } = makeCtx({
    students: [makeStudent({ id: 'sA', name: 'مؤرشف', grade: 'Grade 6', groupId: 'g1', status: 'archived' })],
  });
  const res = await executeTeacherCommand(
    makeCmd('move_student_to_group', { studentId: 'sA', toGroupId: 'g2' }),
    ctx,
  );
  assert.equal(res.ok, false);
  assert.ok(res.message.includes('مؤرشف'));
  assert.equal(spies.moveStudent.length, 0);
});

await check('MCP8 move card: shows the grade overwrite (old → new group grade)', async () => {
  const ctx = {
    students: [{ id: 's1', name: 'علي', grade: 'Grade 5' }],
    groups: [{ id: 'g2', name: 'Samstag', grade: 'Grade 11' }],
  } as unknown as Parameters<typeof buildTeacherCommandDetailLines>[1];
  const lines = buildTeacherCommandDetailLines(
    { type: 'move_student_to_group', payload: { studentId: 's1', toGroupId: 'g2' } } as never,
    ctx,
  );
  const text = lines.map((l) => `${l.label}:${l.value}`).join(' | ');
  assert.ok(text.includes('Grade 5'), 'old grade shown');
  assert.ok(text.includes('Grade 11'), 'new group grade shown');
  assert.ok(text.includes('المجموعة الجديدة'), 'overwrite warning shown');
});

await check('MCP8 add_student: missing groupId refused, nothing stored', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(
    makeCmd('add_student', { name: 'جديد', grade: 'Grade 3', certificateName: 'New Kid', parentPhone: '01011111111' }),
    ctx,
  );
  assert.equal(res.ok, false);
  assert.ok(res.message.includes('المجموعة'));
  assert.equal(spies.addStudent.length, 0);
});

await check('MCP8 add_student: unknown groupId refused, nothing stored', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(
    makeCmd('add_student', { name: 'جديد', grade: 'Grade 3', groupId: 'ghost', certificateName: 'New Kid', parentPhone: '01011111111' }),
    ctx,
  );
  assert.equal(res.ok, false);
  assert.equal(spies.addStudent.length, 0);
});

await check('MCP8 add_student: missing certificateName refused, nothing stored', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(
    makeCmd('add_student', { name: 'جديد', grade: 'Grade 3', groupId: 'g1', parentPhone: '01011111111' }),
    ctx,
  );
  assert.equal(res.ok, false);
  assert.ok(res.message.includes('للشهادات'));
  assert.equal(spies.addStudent.length, 0);
});

await check('MCP8 add_student: phones normalized to +20 before storing, username kept as @user', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(
    makeCmd('add_student', {
      name: 'جديد',
      grade: 'Grade 3',
      groupId: 'g1',
      certificateName: 'New Kid',
      parentPhone: '01011111111',
      phone: '01122222222',
    }),
    ctx,
  );
  assert.equal(res.ok, true);
  assert.equal(spies.addStudent[0].parentPhone, '+201011111111');
  assert.equal(spies.addStudent[0].studentPhone, '+201122222222');
  assert.equal(spies.addStudent[0].phone, '+201122222222');
  // A WhatsApp username is stored as @user, never mangled into a phone.
  const res2 = await executeTeacherCommand(
    makeCmd('add_student', {
      name: 'جديد2',
      grade: 'Grade 3',
      groupId: 'g1',
      certificateName: 'New Kid 2',
      parentPhone: '@parentuser',
    }),
    ctx,
  );
  assert.equal(res2.ok, true);
  assert.equal(spies.addStudent[1].parentPhone, '@parentuser');
});

await check('MCP8 add_student: garbage phone refused, nothing stored', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(
    makeCmd('add_student', {
      name: 'جديد',
      grade: 'Grade 3',
      groupId: 'g1',
      certificateName: 'New Kid',
      // '---' is neither a phone (normalizes to '') nor a username
      // (no letters, no @) — the app's own rule rejects it too.
      parentPhone: '---',
    }),
    ctx,
  );
  assert.equal(res.ok, false);
  assert.equal(spies.addStudent.length, 0);
});

await check('MCP8 add_student: parentName, gender, scheduleRecurrence, notes passed through', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(
    makeCmd('add_student', {
      name: 'جديد',
      grade: 'Grade 3',
      groupId: 'g1',
      certificateName: 'New Kid',
      parentPhone: '01011111111',
      parentName: 'أبو جديد',
      gender: 'male',
      scheduleRecurrence: 'biweekly_a',
      notes: 'ملاحظة للمعلم',
    }),
    ctx,
  );
  assert.equal(res.ok, true);
  assert.equal(spies.addStudent[0].parentName, 'أبو جديد');
  assert.equal(spies.addStudent[0].gender, 'male');
  assert.equal(spies.addStudent[0].scheduleRecurrence, 'biweekly_a');
  assert.equal(spies.addStudent[0].notes, 'ملاحظة للمعلم');
  assert.equal(spies.addStudent[0].certificateName, 'New Kid');
});

await check('MCP8 add_student card: shows certificate name, group, parent name, gender, recurrence, notes', async () => {
  const ctx = {
    students: [],
    groups: [{ id: 'g1', name: 'Freitag' }],
  } as unknown as Parameters<typeof buildTeacherCommandDetailLines>[1];
  const lines = buildTeacherCommandDetailLines(
    {
      type: 'add_student',
      payload: {
        name: 'جديد',
        grade: 'Grade 3',
        groupId: 'g1',
        certificateName: 'New Kid',
        parentPhone: '01011111111',
        parentName: 'أبو جديد',
        gender: 'male',
        scheduleRecurrence: 'biweekly_a',
        notes: 'ملاحظة للمعلم',
      },
    } as never,
    ctx,
  );
  const text = lines.map((l) => `${l.label}:${l.value}`).join(' | ');
  assert.ok(text.includes('New Kid'), 'certificate name shown');
  assert.ok(text.includes('Freitag'), 'group name shown');
  assert.ok(text.includes('أبو جديد'), 'parent name shown');
  assert.ok(text.includes('ولد'), 'gender shown');
  assert.ok(text.includes('أسبوع أ'), 'recurrence shown');
  assert.ok(text.includes('ملاحظة للمعلم'), 'notes shown');
});

/* ------------------------------------------------------- MCP8 portal
 * regenerate_portal_link G3-A (family kill) + G3-B (new link must reach
 * the parent) + G10a (fresh-token reuse on a duplicate run). These checks
 * inject the portal-token seams post-hoc: makeCtx returns `services`
 * (the same object as ctx.app.teacherCommandServices), so the fakes
 * below replace the defaults for one check only.
 */
const MCP8_FAMILY_TOKEN = 'AbCdEfGhJkMn';
const MCP8_SOLO_TOKEN = 'NpQrStUvWxYz';

/** Portal-token fakes for one MCP8 check: local map + token docs. */
function mcp8PortalServices(
  services: TeacherCommandServiceOverrides,
  opts: {
    localTokens?: Record<string, string>;
    docs?: Record<string, Record<string, unknown>>;
    listThrows?: boolean;
    ownerUid?: string | null;
  },
): void {
  const localTokens = opts.localTokens ?? {};
  const docs = opts.docs ?? {};
  services.getLocalParentPortalToken = (studentId: string) => localTokens[studentId] ?? null;
  services.listLocalParentPortalTokens = () => ({ ...localTokens });
  services.getParentPortalTokenDoc = async (token: string) => (docs[token] ?? null) as never;
  services.listParentPortalTokens = async (_ownerUid: string) => {
    if (opts.listThrows) throw new Error('offline');
    return Object.values(docs) as never;
  };
  services.getCurrentHomeworkOwnerUid = () =>
    opts.ownerUid === undefined ? 'teacher_1' : opts.ownerUid;
}

function mcp8TokenDoc(
  token: string,
  studentId: string,
  studentIds: string[],
  createdAt: string,
): Record<string, unknown> {
  return {
    token,
    studentId,
    studentIds,
    ownerUid: 'teacher_1',
    createdAt,
    revoked: false,
    lastSnapshotAt: null,
  };
}

await check('MCP8 portal: family-shared token refuses regeneration and mints nothing (G3-A)', async () => {
  const { ctx, spies, services } = makeCtx();
  mcp8PortalServices(services, {
    localTokens: { s1: MCP8_FAMILY_TOKEN, s2: MCP8_FAMILY_TOKEN },
    docs: {
      [MCP8_FAMILY_TOKEN]: mcp8TokenDoc(MCP8_FAMILY_TOKEN, 's1', ['s1', 's2'], '2026-12-01T09:00:00.000Z'),
    },
  });
  const res = await executeTeacherCommand(makeCmd('regenerate_portal_link', { studentId: 's1' }), ctx);
  assert.equal(res.ok, false);
  assert.match(res.message, /عائلي/);
  assert.match(res.message, /سارة/);
  assert.match(res.message, /إدارة البورتال/);
  assert.deepEqual(spies.regenToken, []);
});

await check('MCP8 portal: solo token regenerates and the result tells Abdo to send the new link (G3-B)', async () => {
  const { ctx, spies, services } = makeCtx();
  mcp8PortalServices(services, {
    localTokens: { s1: MCP8_SOLO_TOKEN },
    docs: {
      [MCP8_SOLO_TOKEN]: mcp8TokenDoc(MCP8_SOLO_TOKEN, 's1', ['s1'], '2026-12-01T09:00:00.000Z'),
    },
  });
  const res = await executeTeacherCommand(makeCmd('regenerate_portal_link', { studentId: 's1' }), ctx);
  assert.equal(res.ok, true);
  assert.deepEqual(spies.regenToken, ['s1']);
  assert.match(res.message, /تم تجديد الرابط/);
  assert.match(res.message, /أرسل الرابط الجديد لولي الأمر/);
  assert.match(res.message, /الرابط القديم توقف/);
  assert.doesNotMatch(res.message, /SECRET_TOKEN_VALUE_DO_NOT_USE/);
});

await check('MCP8 portal: fresh token from a duplicate run is reused, not re-minted (G10a)', async () => {
  const { ctx, spies, services } = makeCtx();
  mcp8PortalServices(services, {
    localTokens: { s1: MCP8_SOLO_TOKEN },
    docs: {
      [MCP8_SOLO_TOKEN]: mcp8TokenDoc(MCP8_SOLO_TOKEN, 's1', ['s1'], new Date().toISOString()),
    },
  });
  const res = await executeTeacherCommand(makeCmd('regenerate_portal_link', { studentId: 's1' }), ctx);
  assert.equal(res.ok, true);
  assert.deepEqual(spies.regenToken, []);
  assert.match(res.message, /منذ لحظات/);
  assert.match(res.message, /لم يُنشأ رابط جديد/);
  assert.match(res.message, /أرسل الرابط الجديد لولي الأمر/);
});

await check('MCP8 portal: no local token falls back to the server list and refuses a family doc (G3-A)', async () => {
  const { ctx, spies, services } = makeCtx();
  mcp8PortalServices(services, {
    localTokens: {},
    docs: {
      [MCP8_FAMILY_TOKEN]: mcp8TokenDoc(MCP8_FAMILY_TOKEN, 's1', ['s1', 's2'], '2026-12-01T09:00:00.000Z'),
    },
  });
  const res = await executeTeacherCommand(makeCmd('regenerate_portal_link', { studentId: 's1' }), ctx);
  assert.equal(res.ok, false);
  assert.match(res.message, /عائلي/);
  assert.deepEqual(spies.regenToken, []);
});

await check('MCP8 portal: no local token and an unreachable server list fails honestly, mints nothing', async () => {
  const { ctx, spies, services } = makeCtx();
  mcp8PortalServices(services, { localTokens: {}, docs: {}, listThrows: true });
  const res = await executeTeacherCommand(makeCmd('regenerate_portal_link', { studentId: 's1' }), ctx);
  assert.equal(res.ok, false);
  assert.match(res.message, /تعذّر التحقق/);
  assert.deepEqual(spies.regenToken, []);
});

await check('MCP8 portal: stale solo token regenerates normally', async () => {
  const { ctx, spies, services } = makeCtx();
  mcp8PortalServices(services, {
    localTokens: { s1: MCP8_SOLO_TOKEN },
    docs: {
      [MCP8_SOLO_TOKEN]: mcp8TokenDoc(
        MCP8_SOLO_TOKEN,
        's1',
        ['s1'],
        new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
      ),
    },
  });
  const res = await executeTeacherCommand(makeCmd('regenerate_portal_link', { studentId: 's1' }), ctx);
  assert.equal(res.ok, true);
  assert.deepEqual(spies.regenToken, ['s1']);
  assert.match(res.message, /أرسل الرابط الجديد لولي الأمر/);
});

await check('MCP8 portal: confirm card shows link kind and the send-new-link note', async () => {
  const { buildTeacherCommandDetailLines } = await import('../components/TeacherCommandConfirmModal');
  const { ctx } = makeCtx();
  const store: Record<string, string> = {
    dl_parent_portal_tokens: JSON.stringify({ s1: MCP8_FAMILY_TOKEN, s2: MCP8_FAMILY_TOKEN }),
  };
  const prevWindow = (globalThis as unknown as Record<string, unknown>).window;
  const prevLocalStorage = (globalThis as unknown as Record<string, unknown>).localStorage;
  (globalThis as unknown as Record<string, unknown>).window = {};
  (globalThis as unknown as Record<string, unknown>).localStorage = {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => {
      store[k] = v;
    },
    removeItem: (k: string) => {
      delete store[k];
    },
  };
  try {
    const lines = buildTeacherCommandDetailLines(
      makeCmd('regenerate_portal_link', { studentId: 's1' }),
      ctx as unknown as Parameters<typeof buildTeacherCommandDetailLines>[1],
    );
    const text = lines.map((l) => `${l.label}: ${l.value}`).join(' | ');
    assert.match(text, /علي/);
    assert.match(text, /عائلي مشترك مع: سارة/);
    assert.match(text, /سيُرفَض/);
    assert.match(text, /أرسل الرابط الجديد لولي الأمر/);
    assert.match(text, /الرابط القديم سيتوقف/);
  } finally {
    if (prevWindow === undefined) delete (globalThis as unknown as Record<string, unknown>).window;
    else (globalThis as unknown as Record<string, unknown>).window = prevWindow;
    if (prevLocalStorage === undefined) delete (globalThis as unknown as Record<string, unknown>).localStorage;
    else (globalThis as unknown as Record<string, unknown>).localStorage = prevLocalStorage;
  }
});

/* ------------------------------------------------------------ MCP8 content
 * create_learning_set Gaps 1-5, 7-10 + create_homework S1/S3 +
 * prepare_parent_reports G1-C/G1-D (audit 2026-12-03 §§10, 15, 17).
 * Gap 6 (Arabic translation optional) is OUT OF SCOPE for this batch. */
await check('MCP8 Gap1: validator accepts school grades, rejects B1+ with level_above_a2, rejects >300-char titles', () => {
  const base = {
    title: 'Tiere',
    type: 'vocab',
    level: 'A1',
    words: [{ de: 'Hund', ar: 'كلب' }],
  };
  assert.deepEqual(validateTeacherCommand(makeCmd('create_learning_set', { ...base, level: 'Grade 5' })), { ok: true });
  assert.deepEqual(validateTeacherCommand(makeCmd('create_learning_set', { ...base, level: 'Klasse 5' })), { ok: true });
  const b1 = validateTeacherCommand(makeCmd('create_learning_set', { ...base, level: 'B1' }));
  assert.equal(b1.ok, false);
  assert.equal((b1 as { reason: string }).reason, 'level_above_a2');
  const long = validateTeacherCommand(makeCmd('create_learning_set', { ...base, title: 'x'.repeat(301) }));
  assert.equal(long.ok, false);
});

await check('MCP8 Gap1+Gap2+Gap3: Grade 5 Sonnenschein set saves with level A1, grade, series id + derived edition', async () => {
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(
    makeCmd('create_learning_set', {
      title: 'Sonnenschein 5',
      type: 'vocab',
      level: 'Grade 5',
      series: 'Sonnenschein',
      words: [{ de: 'die Katze', ar: 'القطة' }],
    }),
    ctx,
  );
  assert.equal(res.ok, true);
  assert.equal(spies.saveLernstudioSet.length, 1);
  const set = spies.saveLernstudioSet[0];
  assert.equal(set.level, 'A1');
  assert.equal(set.grade, 'Grade 5');
  assert.equal(set.series, 'sonnenschein');
  assert.equal(set.edition, 'grade5');
});

await check('MCP8 Gap2: series display names normalize, unknown series rejected', async () => {
  const { ctx, spies } = makeCtx();
  const dabei = await executeTeacherCommand(
    makeCmd('create_learning_set', {
      title: 'Dabei Test',
      type: 'vocab',
      level: 'A1',
      series: 'Dabei!',
      words: [{ de: 'die Katze', ar: 'القطة' }],
    }),
    ctx,
  );
  assert.equal(dabei.ok, true);
  assert.equal(spies.saveLernstudioSet[0].series, 'dabei');
  const unknown = await executeTeacherCommand(
    makeCmd('create_learning_set', {
      title: 'X',
      type: 'vocab',
      level: 'A1',
      series: 'UnknownBook',
      words: [{ de: 'die Katze' }],
    }),
    ctx,
  );
  assert.equal(unknown.ok, false);
  assert.ok(unknown.message.includes('سلسلة'));
  assert.equal(spies.saveLernstudioSet.length, 1);
});

await check('MCP8 Gap3: explicit edition stored, edition without series rejected, wrong-stage edition rejected', async () => {
  const { ctx, spies } = makeCtx();
  const ok = await executeTeacherCommand(
    makeCmd('create_learning_set', {
      title: 'Sonnenschein 3',
      type: 'vocab',
      level: 'Grade 3',
      series: 'sonnenschein',
      edition: 'grade3',
      words: [{ de: 'die Katze', ar: 'القطة' }],
    }),
    ctx,
  );
  assert.equal(ok.ok, true);
  assert.equal(spies.saveLernstudioSet[0].edition, 'grade3');
  const noSeries = await executeTeacherCommand(
    makeCmd('create_learning_set', {
      title: 'X',
      type: 'vocab',
      level: 'A1',
      edition: 'grade3',
      words: [{ de: 'die Katze' }],
    }),
    ctx,
  );
  assert.equal(noSeries.ok, false);
  const wrongStage = await executeTeacherCommand(
    makeCmd('create_learning_set', {
      title: 'X',
      type: 'vocab',
      level: 'Grade 3',
      series: 'sonnenschein',
      edition: 'A1.1',
      words: [{ de: 'die Katze' }],
    }),
    ctx,
  );
  assert.equal(wrongStage.ok, false);
  assert.equal(spies.saveLernstudioSet.length, 1);
});

await check('MCP8 Gap4: grammar type without grammar content refused; with explanation saved with grammarContent', async () => {
  const { ctx, spies } = makeCtx();
  const bare = await executeTeacherCommand(
    makeCmd('create_learning_set', {
      title: 'قاعدة',
      type: 'grammar',
      level: 'A1',
      words: [{ de: 'der Artikel', ar: 'أداة التعريف' }],
    }),
    ctx,
  );
  assert.equal(bare.ok, false);
  assert.ok(bare.message.includes('شرح'));
  const withExplanation = await executeTeacherCommand(
    makeCmd('create_learning_set', {
      title: 'قاعدة',
      type: 'grammar',
      level: 'A1',
      grammar: { explanation: 'أداة التعريف der/die/das حسب جنس الاسم.' },
      words: [{ de: 'der Artikel', ar: 'أداة التعريف' }],
    }),
    ctx,
  );
  assert.equal(withExplanation.ok, true);
  assert.equal(spies.saveLernstudioSet.length, 1);
  assert.ok(spies.saveLernstudioSet[0].grammarContent);
  assert.match(spies.saveLernstudioSet[0].grammarContent!.explanationAr, /أداة التعريف/);
});

await check('MCP8 Gap5: summary carries total + coverage counts (articles / verbs / Arabic)', () => {
  const summary = getCreateLearningSetSummary({
    title: 'Mix',
    type: 'mixed',
    level: 'A1',
    words: [
      { de: 'der Hund', ar: 'كلب' },
      { de: 'spielen', ar: 'يلعب' },
      { de: 'das Haus' },
    ],
  });
  assert.ok(summary);
  assert.equal(summary.wordCount, 3);
  assert.equal(summary.articleCount, 2);
  assert.equal(summary.verbLikeCount, 1);
  assert.equal(summary.withArabicCount, 2);
});

await check('MCP8 Gap5: executor warns on words missing from the on-device A1/A2 vocabulary, silent when all known', async () => {
  const { ctx } = makeCtx();
  const mixed = await executeTeacherCommand(
    makeCmd('create_learning_set', {
      title: 'Mix',
      type: 'vocab',
      level: 'A1',
      words: [
        { de: 'die Katze', ar: 'القطة' },
        { de: 'das Känguru', ar: 'الكنغر' },
      ],
    }),
    ctx,
  );
  assert.equal(mixed.ok, true);
  assert.match(mixed.message, /غير موجودة في مفردات/);
  const known = await executeTeacherCommand(
    makeCmd('create_learning_set', {
      title: 'Known',
      type: 'vocab',
      level: 'A1',
      words: [
        { de: 'die Katze', ar: 'القطة' },
        { de: 'der Hund', ar: 'الكلب' },
      ],
    }),
    ctx,
  );
  assert.equal(known.ok, true);
  assert.doesNotMatch(known.message, /غير موجودة في مفردات/);
});

await check('MCP8 Gap7: kind derived from content — nouns-only verbs request becomes vocab, verbs-only vocab request becomes verbs', async () => {
  const { ctx, spies } = makeCtx();
  const nounsAsVerbs = await executeTeacherCommand(
    makeCmd('create_learning_set', {
      title: 'أسماء',
      type: 'verbs',
      level: 'A1',
      words: [
        { de: 'die Katze', ar: 'القطة' },
        { de: 'der Hund', ar: 'الكلب' },
      ],
    }),
    ctx,
  );
  assert.equal(nounsAsVerbs.ok, true);
  assert.equal(spies.saveLernstudioSet[0].setKind, 'vocab');
  const verbsAsVocab = await executeTeacherCommand(
    makeCmd('create_learning_set', {
      title: 'أفعال',
      type: 'vocab',
      level: 'A1',
      words: [
        { de: 'spielen', ar: 'يلعب' },
        { de: 'laufen', ar: 'يجري' },
      ],
    }),
    ctx,
  );
  assert.equal(verbsAsVocab.ok, true);
  assert.equal(spies.saveLernstudioSet[1].setKind, 'verb_group');
  assert.equal(spies.saveLernstudioSet[1].items[0].wordType, 'verb');
  // Pinned behaviour: a verbs request with at least one verb keeps verb_group
  // even with an anchor noun (existing 'valid verbs set' check).
  const mixed = await executeTeacherCommand(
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
  assert.equal(mixed.ok, true);
  assert.equal(spies.saveLernstudioSet[2].setKind, 'verb_group');
});

await check('MCP8 Gap7: grammar content + words derives grammar (<6 words) / mixed (>=6 words)', async () => {
  const { ctx, spies } = makeCtx();
  const small = await executeTeacherCommand(
    makeCmd('create_learning_set', {
      title: 'قاعدة صغيرة',
      type: 'grammar',
      level: 'A1',
      grammar: { explanation: 'شرح مختصر.' },
      words: [{ de: 'der Artikel', ar: 'أداة' }],
    }),
    ctx,
  );
  assert.equal(small.ok, true);
  assert.equal(spies.saveLernstudioSet[0].setKind, 'grammar');
  const big = await executeTeacherCommand(
    makeCmd('create_learning_set', {
      title: 'قاعدة كبيرة',
      type: 'grammar',
      level: 'A1',
      grammar: { explanation: 'شرح مختصر.' },
      words: Array.from({ length: 6 }, (_, i) => ({ de: `die Sache${i}`, ar: 'شيء' })),
    }),
    ctx,
  );
  assert.equal(big.ok, true);
  assert.equal(spies.saveLernstudioSet[1].setKind, 'mixed');
});

await check('MCP8 Gap8: denylist is token-based — الجنسية passes, إباحية/ficken/Sex rejected', () => {
  assert.equal(
    validateLearningSetInput({
      title: 'Test',
      type: 'vocab',
      level: 'A1',
      words: [{ de: 'die Nationalität', ar: 'الجنسية' }],
    }).ok,
    true,
  );
  assert.equal(
    validateLearningSetInput({
      title: 'Test',
      type: 'vocab',
      level: 'A1',
      words: [{ de: 'die Schule', ar: 'إباحية' }],
    }).ok,
    false,
  );
  assert.equal(
    validateLearningSetInput({
      title: 'Test',
      type: 'vocab',
      level: 'A1',
      words: [{ de: 'ficken', ar: '—' }],
    }).ok,
    false,
  );
  assert.equal(
    validateLearningSetInput({
      title: 'Test',
      type: 'vocab',
      level: 'A1',
      words: [{ de: 'Sex', ar: 'جنس' }],
    }).ok,
    false,
  );
});

await check('MCP8 Gap9: id uses the app scheme (set_…) and a collision is regenerated, never overwritten', async () => {
  const FIXED_NOW = 1780000000000;
  const origNow = Date.now;
  const origRandom = Math.random;
  try {
    Date.now = () => FIXED_NOW;
    // First attempt collides with the seeded set; second attempt is free.
    const seq = [0.1, 0.2];
    Math.random = () => seq.shift() ?? 0.5;
    const collidingId = `set_${FIXED_NOW}_${(0.1).toString(36).substring(2, 7)}`;
    const freeId = `set_${FIXED_NOW}_${(0.2).toString(36).substring(2, 7)}`;
    const seeded = {
      id: collidingId,
      title: 'قديم',
      level: 'A1',
      topic: 'X',
      difficulty: 'easy',
      items: [],
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: 0,
    } as LernstudioSet;
    const { ctx, spies, sets } = makeCtx({ sets: [seeded] });
    const res = await executeTeacherCommand(
      makeCmd('create_learning_set', {
        title: 'جديد',
        type: 'vocab',
        level: 'A1',
        words: [{ de: 'die Katze', ar: 'القطة' }],
      }),
      ctx,
    );
    assert.equal(res.ok, true);
    assert.equal(spies.saveLernstudioSet.length, 1);
    assert.equal(spies.saveLernstudioSet[0].id, freeId);
    assert.ok(spies.saveLernstudioSet[0].id.startsWith('set_'));
    assert.ok(!spies.saveLernstudioSet[0].id.startsWith('set_mcp_'));
    assert.equal(sets.length, 1);
    assert.equal(sets[0].title, 'قديم');
  } finally {
    Date.now = origNow;
    Math.random = origRandom;
  }
});

await check('MCP8 Gap9: unresolvable id collision fails honestly and saves nothing', async () => {
  const FIXED_NOW = 1780000000000;
  const origNow = Date.now;
  const origRandom = Math.random;
  try {
    Date.now = () => FIXED_NOW;
    Math.random = () => 0.1;
    const collidingId = `set_${FIXED_NOW}_${(0.1).toString(36).substring(2, 7)}`;
    const seeded = {
      id: collidingId,
      title: 'قديم',
      level: 'A1',
      topic: 'X',
      difficulty: 'easy',
      items: [],
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: 0,
    } as LernstudioSet;
    const { ctx, spies } = makeCtx({ sets: [seeded] });
    const res = await executeTeacherCommand(
      makeCmd('create_learning_set', {
        title: 'جديد',
        type: 'vocab',
        level: 'A1',
        words: [{ de: 'die Katze', ar: 'القطة' }],
      }),
      ctx,
    );
    assert.equal(res.ok, false);
    assert.match(res.message, /متصادم/);
    assert.equal(spies.saveLernstudioSet.length, 0);
  } finally {
    Date.now = origNow;
    Math.random = origRandom;
  }
});

await check('MCP8 S1: create_homework success message says the portal needs a lesson-report link', async () => {
  const { ctx } = makeCtx();
  const res = await executeTeacherCommand(
    makeCmd('create_homework', { setId: 'set1', groupId: 'g1' }),
    ctx,
  );
  assert.equal(res.ok, true);
  assert.match(res.message, /البورتال/);
  assert.match(res.message, /تقرير حصة/);
});

await check('MCP8 G1-C: completed lessons with no/empty report are skipped, scheduled lessons still queue', async () => {
  const { ctx, spies } = makeCtx({
    lessons: [
      makeLesson({ id: 'lDone', date: '2026-12-04', groupId: 'g1', status: 'completed' }),
      makeLesson({
        id: 'lEmpty',
        date: '2026-12-04',
        groupId: 'g1',
        status: 'completed',
        report: {} as never,
      }),
      makeLesson({ id: 'lSched', date: '2026-12-04', groupId: 'g1', status: 'scheduled' }),
    ],
  });
  const res = await executeTeacherCommand(makeCmd('prepare_parent_reports', { groupId: 'g1', date: '2026-12-04' }), ctx);
  assert.equal(res.ok, true);
  // Only the scheduled lesson's students are queued (4 students, deduped).
  assert.equal(spies.enqueue.length, 4);
  assert.match(res.message, /بلا تقرير/);
  assert.match(res.message, /2/);
});

await check('MCP8 G1-C: all lessons report-less — nothing queued, honest ok message', async () => {
  const { ctx, spies } = makeCtx({
    lessons: [makeLesson({ id: 'lDone', date: '2026-12-04', groupId: 'g1', status: 'completed' })],
  });
  const res = await executeTeacherCommand(makeCmd('prepare_parent_reports', { groupId: 'g1', date: '2026-12-04' }), ctx);
  assert.equal(res.ok, true);
  assert.equal(spies.enqueue.length, 0);
  assert.match(res.message, /بلا تقرير/);
  assert.match(res.message, /لم يُجهَّز/);
});

await check('MCP8 G1-D: students without a parent phone are warned by name in the result', async () => {
  const { ctx, spies } = makeCtx({
    students: [
      makeStudent({ id: 's1', name: 'علي', grade: 'Grade 6', groupId: 'g1', parentPhone: '' }),
      makeStudent({ id: 's2', name: 'سارة', grade: 'Grade 12', groupId: 'g1', parentPhone: '01000000002' }),
    ],
    lessons: [makeLesson({ id: 'l1', date: '2026-12-04', groupId: 'g1', status: 'scheduled' })],
  });
  const res = await executeTeacherCommand(makeCmd('prepare_parent_reports', { groupId: 'g1', date: '2026-12-04' }), ctx);
  assert.equal(res.ok, true);
  assert.equal(spies.enqueue.length, 2);
  assert.match(res.message, /بلا رقم ولي أمر/);
  assert.match(res.message, /علي/);
});

/* ------------------------------------------- MCP8: reschedule / block_date / certificate */
function makeZoomSession(partial?: Partial<GroupWeeklySession>): GroupWeeklySession {
  return {
    id: 'sess_g1_fri',
    groupId: 'g1',
    groupNameSnapshot: 'Freitag',
    weekday: 5,
    weekdayName: 'Friday',
    startTime: '15:00',
    durationMinutes: 60,
    timezone: 'Africa/Cairo',
    recurrence: 'weekly',
    sessionCode: 'G1-FRI-1500',
    standardizedTitle: 'Friday - 15:00 - Freitag',
    zoomMeetingId: '123456789',
    zoomJoinUrl: 'https://zoom.us/j/123456789',
    meetingSource: 'zoom_api',
    syncState: 'synced',
    calendarEventUid: 'gluck-session-sess_g1_fri@glueck.app',
    createdAt: 0,
    updatedAt: 0,
    ...partial,
  } as unknown as GroupWeeklySession;
}

function fourCompletedLessons(): Lesson[] {
  // UNIFIED numbering (2026-12-11): real lessons carry stored numbers, so
  // the fixture does too — the certificate gate reads the stored number of
  // the last completed lesson (c4 = 4 of 4).
  return [
    makeLesson({ id: 'c1', date: '2026-11-24', groupId: 'g1', status: 'completed', sessionNumber: 1, report: { studentAttendance: { s1: 'present', s2: 'present' } } as never }),
    makeLesson({ id: 'c2', date: '2026-11-26', groupId: 'g1', status: 'completed', sessionNumber: 2, report: { studentAttendance: { s1: 'present', s2: 'present' } } as never }),
    makeLesson({ id: 'c3', date: '2026-12-01', groupId: 'g1', status: 'completed', sessionNumber: 3, report: { studentAttendance: { s1: 'present', s2: 'present' } } as never }),
    makeLesson({ id: 'c4', date: '2026-12-03', groupId: 'g1', status: 'completed', sessionNumber: 4, report: { studentAttendance: { s1: 'present', s2: 'present' } } as never }),
  ];
}

await check('MCP8 reschedule: newTime moves date AND time (G5 date-only note)', async () => {
  const d = tomorrow();
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(
    makeCmd('reschedule_lesson', { lessonId: 'l1', newDate: d, newTime: '17:30' }),
    ctx,
  );
  assert.equal(res.ok, true);
  assert.equal(spies.updateLesson.length, 1);
  assert.deepEqual(spies.updateLesson[0].updates, { date: d, time: '17:30' });
  assert.match(res.message, /17:30/);
});

await check('MCP8 reschedule: absent newTime keeps the lesson current time', async () => {
  const d = tomorrow();
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(makeCmd('reschedule_lesson', { lessonId: 'l1', newDate: d }), ctx);
  assert.equal(res.ok, true);
  assert.equal(spies.updateLesson.length, 1);
  // Only the date is written (time untouched); the applied lesson keeps 15:00.
  assert.deepEqual(spies.updateLesson[0].updates, { date: d });
  assert.equal(ctx.lessons.find((l) => l.id === 'l1')?.time, '15:00');
  assert.equal(ctx.lessons.find((l) => l.id === 'l1')?.date, d);
});

await check('MCP8 reschedule: bad newTime refused, nothing moves', async () => {
  const d = tomorrow();
  const { ctx, spies } = makeCtx();
  const res = await executeTeacherCommand(
    makeCmd('reschedule_lesson', { lessonId: 'l1', newDate: d, newTime: '25:00' }),
    ctx,
  );
  assert.equal(res.ok, false);
  assert.equal(spies.updateLesson.length, 0);
});

await check('MCP8 reschedule: conflicting target refused, nothing moves (G6)', async () => {
  const d = tomorrow();
  const { ctx, spies } = makeCtx({
    lessons: [
      makeLesson({ id: 'l1', date: '2026-12-04', groupId: 'g1', status: 'scheduled' }),
      makeLesson({ id: 'lx', date: d, time: '15:30', groupId: 'g2', groupName: 'Samstag', status: 'scheduled' }),
    ],
  });
  const res = await executeTeacherCommand(
    makeCmd('reschedule_lesson', { lessonId: 'l1', newDate: d, newTime: '15:00' }),
    ctx,
  );
  assert.equal(res.ok, false);
  assert.match(res.message, /يتعارض/);
  assert.equal(spies.updateLesson.length, 0);
});

await check('MCP8 reschedule: same-group duplicate slot refused (G6)', async () => {
  const d = tomorrow();
  const { ctx, spies } = makeCtx({
    lessons: [
      makeLesson({ id: 'l1', date: '2026-12-04', groupId: 'g1', status: 'scheduled' }),
      makeLesson({ id: 'l9', date: d, time: '15:00', groupId: 'g1', status: 'scheduled' }),
    ],
  });
  const res = await executeTeacherCommand(
    makeCmd('reschedule_lesson', { lessonId: 'l1', newDate: d, newTime: '15:00' }),
    ctx,
  );
  assert.equal(res.ok, false);
  assert.match(res.message, /يتعارض/);
  assert.equal(spies.updateLesson.length, 0);
});

await check('MCP8 reschedule: online lesson PATCHes the same Zoom meeting (G5)', async () => {
  const d = tomorrow();
  const { ctx, spies, services } = makeCtx();
  const zoomCalls: Array<Record<string, unknown>> = [];
  services.getGroupWeeklySessions = () => [makeZoomSession()];
  services.patchZoomMeetingForReschedule = async (params) => {
    zoomCalls.push(params as unknown as Record<string, unknown>);
    return { ok: true, zoomMeetingId: '123456789', joinUrl: 'https://zoom.us/j/123456789' };
  };
  const res = await executeTeacherCommand(
    makeCmd('reschedule_lesson', { lessonId: 'l1', newDate: d, newTime: '17:00' }),
    ctx,
  );
  assert.equal(res.ok, true);
  assert.equal(zoomCalls.length, 1);
  assert.equal(zoomCalls[0].newDate, d);
  assert.equal(zoomCalls[0].newTime, '17:00');
  // Pass4 learning #1: one-lesson reschedule stays an explicit
  // occurrence move carrying the lesson's original date/time.
  assert.equal(zoomCalls[0].scope, 'occurrence');
  assert.equal(zoomCalls[0].originalDate, '2026-12-04');
  assert.equal(zoomCalls[0].originalTime, '15:00');
  assert.equal(spies.updateLesson.length, 1);
  assert.match(res.message, /Zoom/);
});

await check('MCP8 reschedule: Zoom patch failure fails honestly, lesson does not move (G5)', async () => {
  const d = tomorrow();
  const { ctx, spies, services } = makeCtx();
  services.getGroupWeeklySessions = () => [makeZoomSession()];
  services.patchZoomMeetingForReschedule = async () => ({
    ok: false,
    zoomMeetingId: '123456789',
    joinUrl: 'https://zoom.us/j/123456789',
    error: 'Zoom API error',
  });
  const res = await executeTeacherCommand(
    makeCmd('reschedule_lesson', { lessonId: 'l1', newDate: d, newTime: '17:00' }),
    ctx,
  );
  assert.equal(res.ok, false);
  assert.match(res.message, /Zoom/);
  assert.equal(spies.updateLesson.length, 0);
});

await check('MCP8 reschedule: skipped Zoom patch (not API-managed) still moves locally (G5)', async () => {
  const d = tomorrow();
  const { ctx, spies, services } = makeCtx();
  services.getGroupWeeklySessions = () => [makeZoomSession()];
  services.patchZoomMeetingForReschedule = async () => ({
    ok: false,
    zoomMeetingId: '',
    joinUrl: '',
    skipped: 'not_api_managed' as const,
    error: 'No API-managed Zoom meeting is linked to this lesson.',
  });
  const res = await executeTeacherCommand(
    makeCmd('reschedule_lesson', { lessonId: 'l1', newDate: d, newTime: '17:00' }),
    ctx,
  );
  assert.equal(res.ok, true);
  assert.equal(spies.updateLesson.length, 1);
});

await check('MCP8 block_date: DISABLED — refuses without cancelling anything (G8/G9)', async () => {
  const { ctx, spies } = makeCtx({
    lessons: [makeLesson({ id: 'l1', date: '2026-12-25', groupId: 'g1', status: 'scheduled' })],
  });
  const res = await executeTeacherCommand(makeCmd('block_date', { date: '2026-12-25', reason: 'إجازة رسمية' }), ctx);
  assert.equal(res.ok, false);
  assert.match(res.message, /موقوف/);
  assert.equal(spies.cancelLesson.length, 0);
});

await check('MCP8 certificate: mid-cycle student refused, nothing saved (G2-C)', async () => {
  const { ctx, spies } = makeCtx({
    lessons: [
      makeLesson({ id: 'l2', date: '2026-12-03', groupId: 'g1', status: 'completed', report: { studentAttendance: { s1: 'present' } } as never }),
      makeLesson({ id: 'l2b', date: '2026-12-01', groupId: 'g1', status: 'completed', report: { studentAttendance: { s1: 'present' } } as never }),
    ],
  });
  const res = await executeTeacherCommand(makeCmd('generate_certificate', { studentId: 's1' }), ctx);
  assert.equal(res.ok, false);
  assert.match(res.message, /الدورة/);
  assert.equal(spies.savedCerts.length, 0);
  assert.equal(spies.downloadCert.length, 0);
});

await check('MCP8 certificate: cycle-complete student allowed (G2-C)', async () => {
  const { ctx, spies } = makeCtx({ lessons: fourCompletedLessons() });
  const res = await executeTeacherCommand(makeCmd('generate_certificate', { studentId: 's1' }), ctx);
  assert.equal(res.ok, true);
  assert.equal(spies.savedCerts.length, 1);
  assert.equal(spies.savedCerts[0].certificateType, 'perfect_attendance');
  assert.equal(spies.downloadCert.length, 1);
});

await check('MCP8 certificate: per-lesson group refused — no cycle to complete (G2-C)', async () => {
  const { ctx, spies } = makeCtx({
    groups: [makeGroup({ id: 'g1', name: 'Freitag', sessionCount: 1 })],
    lessons: [
      makeLesson({ id: 'l2', date: '2026-12-03', groupId: 'g1', status: 'completed', report: { studentAttendance: { s1: 'present' } } as never }),
    ],
  });
  const res = await executeTeacherCommand(makeCmd('generate_certificate', { studentId: 's1' }), ctx);
  assert.equal(res.ok, false);
  assert.match(res.message, /دورة/);
  assert.equal(spies.savedCerts.length, 0);
});

await check('MCP8 certificate: student with no completed lessons refused (G2-C)', async () => {
  const { ctx, spies } = makeCtx({
    lessons: [makeLesson({ id: 'l1', date: '2026-12-04', groupId: 'g1', status: 'scheduled' })],
  });
  const res = await executeTeacherCommand(makeCmd('generate_certificate', { studentId: 's1' }), ctx);
  assert.equal(res.ok, false);
  assert.match(res.message, /دورة/);
  assert.equal(spies.savedCerts.length, 0);
});

await check('MCP8 certificate: de without a Latin name refused (G2-D)', async () => {
  const { ctx, spies } = makeCtx({ lessons: fourCompletedLessons() });
  const res = await executeTeacherCommand(makeCmd('generate_certificate', { studentId: 's2' }), ctx);
  assert.equal(res.ok, false);
  assert.match(res.message, /لاتينية|certificateName/);
  assert.equal(spies.savedCerts.length, 0);
});

await check('MCP8 certificate: en without a Latin name refused (G2-D)', async () => {
  const { ctx, spies } = makeCtx({ lessons: fourCompletedLessons() });
  const res = await executeTeacherCommand(makeCmd('generate_certificate', { studentId: 's2', language: 'en' }), ctx);
  assert.equal(res.ok, false);
  assert.match(res.message, /لاتينية|certificateName/);
  assert.equal(spies.savedCerts.length, 0);
});

await check('MCP8 certificate: ar proceeds in Arabic without a Latin name (G2-D)', async () => {
  const { ctx, spies } = makeCtx({ lessons: fourCompletedLessons() });
  const res = await executeTeacherCommand(makeCmd('generate_certificate', { studentId: 's2', language: 'ar' }), ctx);
  assert.equal(res.ok, true);
  assert.equal(spies.savedCerts.length, 1);
  assert.equal(spies.savedCerts[0].language, 'ar');
  assert.equal(spies.savedCerts[0].recipientName, 'سارة');
});

await check('MCP8 certificate: supplied certificateName is used and saved on the student (G2-D)', async () => {
  const { ctx, spies } = makeCtx({ lessons: fourCompletedLessons() });
  const res = await executeTeacherCommand(
    makeCmd('generate_certificate', { studentId: 's2', certificateName: 'Sara Ali' }),
    ctx,
  );
  assert.equal(res.ok, true);
  assert.equal(spies.savedCerts.length, 1);
  assert.equal(spies.savedCerts[0].language, 'de');
  assert.equal(spies.savedCerts[0].recipientName, 'Sara Ali');
  assert.ok(
    spies.updateStudent.some((u) => u.id === 's2' && (u.updates as { certificateName?: string }).certificateName === 'Sara Ali'),
  );
});

// M2: double-approve must not create a duplicate set. A re-run of the
// same command reuses the set it already created (found via the
// createdByCommandId stamp), so the real saver (upsert by id) stores one
// set. The id itself stays the app's own random scheme (Gap 9) — the
// test fake does not upsert into `sets`, so the saved set is pushed in
// manually to simulate the real saver's upsert before the re-run.
await check('M2: create_learning_set executed twice with the same command id saves one set id', async () => {
  const { ctx, spies, sets } = makeCtx({});
  const payload = { title: 'Test', type: 'vocab', level: 'A1', words: [{ de: 'die Katze', ar: 'القطة' }] };
  const res1 = await executeTeacherCommand(makeCmd('create_learning_set', payload), ctx);
  assert.equal(res1.ok, true);
  assert.equal(spies.saveLernstudioSet.length, 1);
  assert.equal(spies.saveLernstudioSet[0].createdByCommandId, 'cmd_create_learning_set');
  assert.ok(spies.saveLernstudioSet[0].id.startsWith('set_'));
  assert.ok(!spies.saveLernstudioSet[0].id.startsWith('set_mcp_'));
  sets.push(spies.saveLernstudioSet[0]);
  const res2 = await executeTeacherCommand(makeCmd('create_learning_set', payload), ctx);
  assert.equal(res2.ok, true);
  assert.equal(spies.saveLernstudioSet.length, 2, 'both executions save');
  assert.equal(spies.saveLernstudioSet[0].id, spies.saveLernstudioSet[1].id, 'M2: same command id must reuse the set it already created');
});

await check('M2: create_set executed twice with the same command id saves one set id', async () => {
  const { ctx, spies, sets } = makeCtx({});
  const payload = { name: 'حيوانات', lesson: 'Tiere', grade: 'Grade 3' };
  const res1 = await executeTeacherCommand(makeCmd('create_set', payload), ctx);
  assert.equal(res1.ok, true);
  assert.equal(spies.saveLernstudioSet.length, 1);
  assert.equal(spies.saveLernstudioSet[0].createdByCommandId, 'cmd_create_set');
  sets.push(spies.saveLernstudioSet[0]);
  const res2 = await executeTeacherCommand(makeCmd('create_set', payload), ctx);
  assert.equal(res2.ok, true);
  assert.equal(spies.saveLernstudioSet.length, 2, 'both executions save');
  assert.equal(spies.saveLernstudioSet[0].id, spies.saveLernstudioSet[1].id, 'M2: same command id must reuse the set it already created');
});


/* ---- Review20 pass3 core #1/#2/#3/#5 ---- */

await check('pass3 core #1: re-complete MERGES into existing report (grades/homework/link survive)', async () => {
  const richReport = {
    studentAttendance: { s1: 'present', s2: 'late' },
    studentDictationGrade: { s1: 9 },
    studentExamGrade: { s1: 18 },
    studentHomeworkDone: { s1: 'yes' },
    studentNotes: { s1: 'note' },
    studentPerformance: { s1: { level: 'good', speaking: 8 } },
    onlineHomeworkAssignmentId: 'hw9', onlineHomeworkShortId: 'ABC', onlineHomeworkTitle: 'HW',
    recordingLink2: 'https://grain.example/part2',
    grainMeta: { recordingId: 'gr1' },
    studentPayments: { s1: { status: 'paid', amount: 400 } },
    homeworkDescription: 'old homework',
  };
  const { ctx, spies } = makeCtx({
    lessons: [makeLesson({ id: 'l2', date: '2026-12-03', groupId: 'g1', status: 'completed', report: richReport as never })],
  });
  const res = await executeTeacherCommand(
    makeCmd('complete_lesson', { lessonId: 'l2', attendance: { s1: 'absent' }, performance: { s1: { level: 'excellent' } } }),
    ctx,
  );
  assert.equal(res.ok, true);
  const report: any = spies.savedReports[0].report;
  assert.equal(report.studentAttendance.s1, 'absent', 'payload attendance overlays');
  assert.equal(report.studentAttendance.s2, 'late', 'unlisted keeps existing mark, not defaulted present');
  assert.equal(report.studentDictationGrade.s1, 9);
  assert.equal(report.studentExamGrade.s1, 18);
  assert.equal(report.studentHomeworkDone.s1, 'yes');
  assert.equal(report.studentNotes.s1, 'note');
  assert.equal(report.studentPerformance.s1.level, 'excellent');
  assert.equal(report.studentPerformance.s1.speaking, 8, 'skill scores survive level overlay');
  assert.equal(report.onlineHomeworkAssignmentId, 'hw9');
  assert.equal(report.recordingLink2, 'https://grain.example/part2');
  assert.deepEqual(report.grainMeta, { recordingId: 'gr1' });
  assert.deepEqual(report.studentPayments, { s1: { status: 'paid', amount: 400 } });
  assert.equal(report.homeworkDescription, 'old homework', 'absent payload homework does not clear');
});

await check('pass3 core #2: complete_lesson refuses a future lesson, nothing saved', async () => {
  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
  const { ctx, spies } = makeCtx({
    lessons: [makeLesson({ id: 'lf', date: todayLocalDateStr(tomorrow), groupId: 'g1', status: 'scheduled' })],
  });
  const res = await executeTeacherCommand(makeCmd('complete_lesson', { lessonId: 'lf', attendance: { s1: 'present' } }), ctx);
  assert.equal(res.ok, false);
  assert.ok(res.message.includes('مستقبلية'));
  assert.equal(spies.savedReports.length, 0);
});

await check('pass3 core #3: add/move/change-time refuse an archived group', async () => {
  const archived = makeGroup({ id: 'gArch', name: 'Old', status: 'archived' as never });
  const a = makeCtx({ groups: [makeGroup({ id: 'g1' }), archived] });
  const add = await executeTeacherCommand(
    makeCmd('add_student', { name: 'جديد', grade: 'Grade 3', groupId: 'gArch', certificateName: 'New Kid', parentPhone: '01011111111' }), a.ctx);
  assert.equal(add.ok, false); assert.ok(add.message.includes('مؤرشفة'));
  assert.equal(a.spies.addStudent.length, 0);
  const move = await executeTeacherCommand(makeCmd('move_student_to_group', { studentId: 's1', toGroupId: 'gArch' }), a.ctx);
  assert.equal(move.ok, false); assert.ok(move.message.includes('مؤرشفة'));
  assert.equal(a.spies.moveStudent.length, 0);
  const time = await executeTeacherCommand(makeCmd('change_group_time', { groupId: 'gArch', weekday: 5, time: '17:00' }), a.ctx);
  assert.equal(time.ok, false); assert.ok(time.message.includes('مؤرشفة'));
  assert.equal(a.spies.updateGroup.length, 0);
  assert.equal(a.spies.generate.length, 0, 'no schedule regeneration for archived group');
});

await check('pass3 core #5: date edit moves newest history entry + linked income date only', async () => {
  const record = {
    ...makePaidRecord({ id: 'p1' }),
    paymentHistory: [{ date: '2026-11-20', amount: 600 }, { date: '2026-11-30', amount: 1000 }],
  } as never;
  const { ctx, spies, paymentsStore } = makeCtx({
    payments: [record],
    finance: [
      makeFinanceTx({ id: 'txNew', amount: 1000, date: '2026-11-30' }),
      makeFinanceTx({ id: 'txOld', amount: 600, date: '2026-11-20' }),
    ],
  });
  const res = await executeTeacherCommand(makeCmd('update_payment_record', { recordId: 'p1', paidDate: '2026-12-01' }), ctx);
  assert.equal(res.ok, true);
  const saved: any = paymentsStore().find((p) => p.id === 'p1')!;
  assert.equal(saved.paidDate, '2026-12-01');
  assert.deepEqual(saved.paymentHistory, [
    { date: '2026-11-20', amount: 600 },
    { date: '2026-12-01', amount: 1000 },
  ], 'earlier instalment keeps its real date; newest moves');
  assert.deepEqual(spies.financeUpdated, [{ id: 'txNew', updates: { date: '2026-12-01' } }],
    'only the income dated on the old paidDate moves');
});

await check('pass4 core #3: amount increase appends delta on correction day, old entries keep dates', async () => {
  const record = {
    ...makePaidRecord({ id: 'p1', amountDue: 2000 }),
    paymentHistory: [{ date: '2026-11-20', amount: 600 }, { date: '2026-11-30', amount: 1000 }],
  } as never;
  const { ctx, paymentsStore } = makeCtx({ payments: [record], finance: [makeFinanceTx({ id: 'tx1' })] });
  const res = await executeTeacherCommand(makeCmd('update_payment_record', { recordId: 'p1', amount: 2000 }), ctx);
  assert.equal(res.ok, true);
  const saved: any = paymentsStore().find((p) => p.id === 'p1')!;
  assert.deepEqual(saved.paymentHistory, [
    { date: '2026-11-20', amount: 600 },
    { date: '2026-11-30', amount: 1000 },
    { date: todayLocalDateStr(), amount: 400 },
  ], 'increase delta lands today, not seeded on the old paidDate');
});

await check('pass4 core #3: amount decrease trims newest history; zeroing empties it', async () => {
  const mk = () => ({
    ...makePaidRecord({ id: 'p1' }),
    paymentHistory: [{ date: '2026-11-20', amount: 600 }, { date: '2026-11-30', amount: 1000 }],
  }) as never;
  const a = makeCtx({ payments: [mk()], finance: [makeFinanceTx({ id: 'tx1' })] });
  const resA = await executeTeacherCommand(makeCmd('update_payment_record', { recordId: 'p1', amount: 1200 }), a.ctx);
  assert.equal(resA.ok, true);
  assert.deepEqual((a.paymentsStore().find((p) => p.id === 'p1') as any).paymentHistory, [
    { date: '2026-11-20', amount: 600 },
    { date: '2026-11-30', amount: 600 },
  ], 'decrease reverses the newest collection first; history sums to amountPaid');
  const b = makeCtx({ payments: [mk()], finance: [makeFinanceTx({ id: 'tx1' })] });
  const resB = await executeTeacherCommand(makeCmd('update_payment_record', { recordId: 'p1', amount: 0 }), b.ctx);
  assert.equal(resB.ok, true);
  const savedB: any = b.paymentsStore().find((p) => p.id === 'p1')!;
  assert.deepEqual(savedB.paymentHistory, [], '0 amount: no collection history (never paid on 0)');
  assert.equal(savedB.status, 'pending');
});

await check('pass4 core #3: amount+date edit — delta and newest entry both on the new date', async () => {
  const record = {
    ...makePaidRecord({ id: 'p1', amountDue: 2000 }),
    paymentHistory: [{ date: '2026-11-20', amount: 600 }, { date: '2026-11-30', amount: 1000 }],
  } as never;
  const { ctx, paymentsStore } = makeCtx({ payments: [record], finance: [makeFinanceTx({ id: 'tx1' })] });
  const res = await executeTeacherCommand(
    makeCmd('update_payment_record', { recordId: 'p1', amount: 2000, paidDate: '2026-12-01' }), ctx);
  assert.equal(res.ok, true);
  assert.deepEqual((paymentsStore().find((p) => p.id === 'p1') as any).paymentHistory, [
    { date: '2026-11-20', amount: 600 },
    { date: '2026-12-01', amount: 1000 },
    { date: '2026-12-01', amount: 400 },
  ]);
  // Decrease + date: the redated newest entry is fully trimmed, so the
  // newest REMAINING entry takes the edited date (gains agree with portal).
  const b = makeCtx({
    payments: [{
      ...makePaidRecord({ id: 'p1' }),
      paymentHistory: [{ date: '2026-11-20', amount: 600 }, { date: '2026-11-30', amount: 1000 }],
    } as never],
    finance: [makeFinanceTx({ id: 'tx1' })],
  });
  const resB = await executeTeacherCommand(
    makeCmd('update_payment_record', { recordId: 'p1', amount: 600, paidDate: '2026-12-01' }), b.ctx);
  assert.equal(resB.ok, true);
  assert.deepEqual((b.paymentsStore().find((p) => p.id === 'p1') as any).paymentHistory,
    [{ date: '2026-12-01', amount: 600 }]);
});

console.log(`✅ All Teacher Command Executors Unit Tests Passed Successfully! (${passed} checks)`);
