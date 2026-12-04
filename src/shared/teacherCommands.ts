/**
 * Teacher command inbox (MCP write path) — SHARED CONTRACT.
 *
 * Architecture (see ~/workspace/review/mcp-plan-ar.md):
 *   MCP server (Vercel, /api/mcp) --writes a doc--> Firestore `teacher_commands`
 *   Teacher app --onSnapshot--> validates --> confirmation card --> executes
 *   via existing services --> writes the result back. P2P sync then carries
 *   the change to the teacher's other device; there is NO second sync path.
 *
 * Rules that must never be broken:
 * - Only the 21 types in TEACHER_COMMAND_TYPES exist. Anything else is
 *   rejected twice: by the MCP server (tool does not exist) and by the app
 *   listener (type not in the whitelist).
 * - A command is single-use (status leaves 'pending' exactly once) and
 *   expires after TEACHER_COMMAND_TTL_MS.
 * - record_payment: a 0-amount lesson can NEVER be marked paid.
 * - prepare_parent_reports / send_payment_reminder only QUEUE messages;
 *   sending is always the teacher's own tap. generate_certificate only
 *   builds the PDF; sending is the teacher's own tap.
 * - who_paid_for_lesson is a READ tool, not a command — it has no inbox doc.
 */

import type { GradeLevel, Group, Lesson, PaymentRecord, Student } from '../types/index.js';

export const TEACHER_COMMANDS_COLLECTION = 'teacher_commands';

/** A command expires 24h after creation; the app marks expired ones failed. */
export const TEACHER_COMMAND_TTL_MS = 24 * 60 * 60 * 1000;

export const TEACHER_COMMAND_TYPES = [
  'promote_students',
  'change_group_time',
  'record_payment',
  'create_homework',
  'reschedule_lesson',
  'cancel_lesson',
  'add_student',
  'prepare_parent_reports',
  'generate_certificate',
  'move_student_to_group',
  'assign_course_lesson',
  'extend_homework_deadline',
  'open_level_for_student',
  'regenerate_portal_link',
  'send_payment_reminder',
  'block_date',
  'create_learning_set',
  'update_payment_record',
  'delete_payment_record',
  'update_student',
  'cancel_pending_command',
] as const;

export type TeacherCommandType = (typeof TEACHER_COMMAND_TYPES)[number];

export function isTeacherCommandType(value: unknown): value is TeacherCommandType {
  return typeof value === 'string' && (TEACHER_COMMAND_TYPES as readonly string[]).includes(value);
}

/** Arabic label shown on the confirmation card, one per whitelisted type. */
export const TYPE_LABELS_AR: Record<TeacherCommandType, string> = {
  promote_students: 'ترقية كل الطلبة للصف التالي',
  change_group_time: 'تغيير ميعاد مجموعة',
  record_payment: 'تسجيل دفعة',
  create_homework: 'إنشاء واجب',
  reschedule_lesson: 'تأجيل حصة',
  cancel_lesson: 'إلغاء حصة',
  add_student: 'إضافة طالب جديد',
  prepare_parent_reports: 'تجهيز تقارير أولياء الأمور',
  generate_certificate: 'إصدار شهادة',
  move_student_to_group: 'نقل طالب لمجموعة',
  assign_course_lesson: 'تكليف درس من الكورس كواجب',
  extend_homework_deadline: 'مدّ ميعاد تسليم واجب',
  open_level_for_student: 'فتح مستوى B1/B2 لطالب',
  regenerate_portal_link: 'تجديد لينك بورتال طالب',
  send_payment_reminder: 'تجهيز تذكير بالدفع',
  block_date: 'تسجيل يوم إجازة',
  create_learning_set: 'إضافة سيت تعليمي',
  update_payment_record: 'تعديل سجل دفع',
  delete_payment_record: 'حذف سجل دفع',
  update_student: 'تعديل بيانات طالب',
  cancel_pending_command: 'إلغاء أمر معلق',
};

/**
 * Pure validation of one inbox doc, run by the app listener on receipt
 * (and unit-tested in src/tests/teacherCommands.test.ts). Reasons are
 * stable machine strings; the listener maps 'expired' to a failed write
 * with message 'expired' and every other failure to 'invalid command: <reason>'.
 *
 * Checks, in order: doc is an object; id / ownerUid / createdBy present;
 * type in the whitelist; status still 'pending'; payload a non-null object;
 * createdAt/expiresAt parse and expiresAt is in the future; then the cheap
 * per-type required-field checks below. Anything failing here is NEVER
 * executed and NEVER shown on a confirmation card.
 */
export type TeacherCommandValidation = { ok: boolean; reason?: string };

const CREATE_LEARNING_SET_TYPES = ['vocab', 'verbs', 'grammar', 'mixed'] as const;

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export function validateTeacherCommand(doc: unknown): TeacherCommandValidation {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    return { ok: false, reason: 'invalid_document' };
  }
  const d = doc as Record<string, unknown>;
  if (!isNonEmptyString(d.id)) return { ok: false, reason: 'missing_id' };
  if (!isTeacherCommandType(d.type)) return { ok: false, reason: 'unknown_type' };
  if (!isNonEmptyString(d.ownerUid)) return { ok: false, reason: 'missing_owner' };
  if (!isNonEmptyString(d.createdBy)) return { ok: false, reason: 'missing_created_by' };
  if (d.status !== 'pending') return { ok: false, reason: 'not_pending' };
  if (!d.payload || typeof d.payload !== 'object' || Array.isArray(d.payload)) {
    return { ok: false, reason: 'invalid_payload' };
  }
  const createdMs = Date.parse(String(d.createdAt ?? ''));
  const expiresMs = Date.parse(String(d.expiresAt ?? ''));
  if (!Number.isFinite(createdMs) || !Number.isFinite(expiresMs)) {
    return { ok: false, reason: 'invalid_dates' };
  }
  if (expiresMs <= Date.now()) return { ok: false, reason: 'expired' };

  const p = d.payload as Record<string, unknown>;
  const missing = (field: string): TeacherCommandValidation => ({ ok: false, reason: `missing_field:${field}` });
  const needStr = (field: string): TeacherCommandValidation | null =>
    isNonEmptyString(p[field]) ? null : missing(field);

  switch (d.type as TeacherCommandType) {
    case 'promote_students': {
      if (p.exceptStudentIds !== undefined && !Array.isArray(p.exceptStudentIds)) {
        return { ok: false, reason: 'missing_field:exceptStudentIds' };
      }
      return { ok: true };
    }
    case 'change_group_time': {
      return (
        needStr('groupId') ??
        (typeof p.weekday !== 'number' || !Number.isInteger(p.weekday) || p.weekday < 0 || p.weekday > 6
          ? missing('weekday')
          : null) ??
        needStr('time') ??
        { ok: true }
      );
    }
    case 'record_payment': {
      const badStudent = needStr('studentId');
      if (badStudent) return badStudent;
      if (typeof p.amount !== 'number' || !Number.isFinite(p.amount)) return missing('amount');
      // Standing rule: a 0-amount lesson can NEVER be marked paid.
      if (p.amount <= 0) return { ok: false, reason: 'zero_amount_never_paid' };
      return { ok: true };
    }
    case 'create_homework':
      return needStr('setId') ?? { ok: true };
    case 'reschedule_lesson':
      return needStr('lessonId') ?? needStr('newDate') ?? { ok: true };
    case 'cancel_lesson':
      return needStr('lessonId') ?? { ok: true };
    case 'add_student':
      return needStr('name') ?? needStr('grade') ?? needStr('parentPhone') ?? { ok: true };
    case 'prepare_parent_reports':
      return { ok: true };
    case 'generate_certificate':
      return needStr('studentId') ?? { ok: true };
    case 'move_student_to_group':
      return needStr('studentId') ?? needStr('toGroupId') ?? { ok: true };
    case 'assign_course_lesson':
      return needStr('lessonId') ?? { ok: true };
    case 'extend_homework_deadline':
      return needStr('assignmentId') ?? needStr('newDueDate') ?? { ok: true };
    case 'open_level_for_student': {
      const bad = needStr('studentId');
      if (bad) return bad;
      if (p.level !== 'B1' && p.level !== 'B2') return missing('level');
      return { ok: true };
    }
    case 'regenerate_portal_link':
      return needStr('studentId') ?? { ok: true };
    case 'send_payment_reminder':
      return needStr('studentId') ?? { ok: true };
    case 'block_date':
      return needStr('date') ?? { ok: true };
    case 'create_learning_set': {
      const bad =
        needStr('title') ??
        (!(CREATE_LEARNING_SET_TYPES as readonly string[]).includes(String(p.type)) ? missing('type') : null) ??
        // The course/app scope is max A2 for kids — a set above A2 is rejected.
        (p.level !== 'A1' && p.level !== 'A2' ? missing('level') : null);
      if (bad) return bad;
      if (!Array.isArray(p.words) || p.words.length < 1 || p.words.length > 200) {
        return { ok: false, reason: 'missing_field:words' };
      }
      for (const w of p.words as unknown[]) {
        if (!w || typeof w !== 'object' || !isNonEmptyString((w as Record<string, unknown>).de)) {
          return { ok: false, reason: 'missing_field:words.de' };
        }
      }
      return { ok: true };
    }
    case 'update_payment_record': {
      const badId = needStr('recordId');
      if (badId) return badId;
      const hasAmount = p.amount !== undefined;
      const hasDate = p.paidDate !== undefined;
      if (!hasAmount && !hasDate) return { ok: false, reason: 'missing_field:amount_or_paidDate' };
      if (hasAmount && (typeof p.amount !== 'number' || !Number.isFinite(p.amount) || p.amount < 0)) {
        return { ok: false, reason: 'missing_field:amount' };
      }
      if (hasDate && (typeof p.paidDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(p.paidDate))) {
        return { ok: false, reason: 'missing_field:paidDate' };
      }
      return { ok: true };
    }
    case 'delete_payment_record':
      return needStr('recordId') ?? { ok: true };
    case 'update_student': {
      const badId = needStr('studentId');
      if (badId) return badId;
      const fields = ['name', 'parentPhone', 'packagePrice', 'paymentPlan', 'bundleSize', 'notes'];
      if (!fields.some((f) => p[f] !== undefined)) {
        return { ok: false, reason: 'missing_field:updates' };
      }
      if (p.name !== undefined && !isNonEmptyString(p.name)) return missing('name');
      if (p.parentPhone !== undefined && !isNonEmptyString(p.parentPhone)) return missing('parentPhone');
      if (p.packagePrice !== undefined && (typeof p.packagePrice !== 'number' || !Number.isFinite(p.packagePrice) || p.packagePrice < 0)) {
        return missing('packagePrice');
      }
      if (
        p.paymentPlan !== undefined &&
        !['per_lesson', '4_lessons', '8_lessons', '12_lessons', 'custom_bundle'].includes(String(p.paymentPlan))
      ) {
        return missing('paymentPlan');
      }
      if (p.bundleSize !== undefined && (typeof p.bundleSize !== 'number' || !Number.isInteger(p.bundleSize) || p.bundleSize < 1)) {
        return missing('bundleSize');
      }
      if (p.notes !== undefined && typeof p.notes !== 'string') return missing('notes');
      return { ok: true };
    }
    case 'cancel_pending_command': {
      const badTarget = needStr('targetCommandId');
      if (badTarget) return badTarget;
      if (p.targetCommandId === d.id) return { ok: false, reason: 'self_cancel' };
      return { ok: true };
    }
  }
}

export interface CreateLearningSetSummary {
  title: string;
  type: string;
  level: string;
  wordCount: number;
  /** German headwords of the first 5 words (article-prefixed when present). */
  firstWords: string[];
}

/**
 * Confirmation-card summary for a create_learning_set payload: name, type,
 * level, word count and the FIRST 5 words only. Returns null for a payload
 * that is not a create_learning_set shape at all.
 */
export function getCreateLearningSetSummary(payload: unknown): CreateLearningSetSummary | null {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  const p = payload as Record<string, unknown>;
  if (!isNonEmptyString(p.title) || !Array.isArray(p.words)) return null;
  const words = p.words as CreateLearningSetWord[];
  const firstWords = words.slice(0, 5).map((w) => {
    const de = typeof w?.de === 'string' ? w.de.trim() : '';
    const article = typeof w?.article === 'string' ? w.article.trim() : '';
    return article ? `${article} ${de}` : de;
  });
  return {
    title: p.title as string,
    type: typeof p.type === 'string' ? p.type : '',
    level: typeof p.level === 'string' ? p.level : '',
    wordCount: words.length,
    firstWords,
  };
}

export type TeacherCommandStatus = 'pending' | 'applied' | 'rejected' | 'failed';

export interface TeacherCommandResult {
  ok: boolean;
  message: string;
}

/**
 * One command document in `teacher_commands`.
 * Written ONLY by the MCP server via the Firebase Admin SDK (Firestore rules
 * deny all client writes). Read ONLY by the owning teacher (ownerUid).
 */
export interface TeacherCommandDoc {
  id: string;
  type: TeacherCommandType;
  /** Validated per-type payload (see TeacherCommandPayloads). */
  payload: Record<string, unknown>;
  status: TeacherCommandStatus;
  createdAt: string;
  expiresAt: string;
  createdBy: string;
  ownerUid: string;
  result?: TeacherCommandResult;
}

export interface CreateLearningSetWord {
  de: string;
  ar?: string;
  article?: string;
}

export interface TeacherCommandPayloads {
  promote_students: { exceptStudentIds?: string[] };
  change_group_time: { groupId: string; weekday: number; time: string };
  record_payment: { studentId: string; amount: number; method?: string; notes?: string };
  create_homework: { groupId?: string; studentIds?: string[]; setId: string; dueDate?: string; title?: string };
  reschedule_lesson: { lessonId: string; newDate: string };
  cancel_lesson: { lessonId: string; notes?: string };
  add_student: { name: string; grade: GradeLevel; groupId?: string; parentPhone: string; phone?: string };
  prepare_parent_reports: { groupId?: string; date?: string };
  generate_certificate: { studentId: string };
  move_student_to_group: { studentId: string; toGroupId: string };
  assign_course_lesson: { studentId?: string; groupId?: string; lessonId: string };
  extend_homework_deadline: { assignmentId: string; newDueDate: string };
  open_level_for_student: { studentId: string; level: 'B1' | 'B2' };
  regenerate_portal_link: { studentId: string };
  send_payment_reminder: { studentId: string };
  block_date: { date: string; reason?: string };
  create_learning_set: {
    title: string;
    type: 'vocab' | 'verbs' | 'grammar' | 'mixed';
    level: GradeLevel;
    series?: string;
    grade?: GradeLevel;
    words: CreateLearningSetWord[];
  };
  /** Push 19: edit amount and/or date of one existing payment record. */
  update_payment_record: { recordId: string; amount?: number; paidDate?: string };
  /** Push 19: soft-delete one payment record (its lessons become unpaid). */
  delete_payment_record: { recordId: string };
  /**
   * Push 19: edit student data. packagePrice maps to the student's
   * customBundlePrice (package price); paymentPlan is one of the app's
   * PaymentPlanType values; bundleSize is lessons per package.
   */
  update_student: {
    studentId: string;
    name?: string;
    parentPhone?: string;
    packagePrice?: number;
    paymentPlan?: 'per_lesson' | '4_lessons' | '8_lessons' | '12_lessons' | 'custom_bundle';
    bundleSize?: number;
    notes?: string;
  };
  /** Push 19: cancel a still-pending command before it is confirmed. */
  cancel_pending_command: { targetCommandId: string };
}

/**
 * What the app hands to the executors. Named actions use the exact
 * AppContext signatures (verified 2026-12-03). `app` is the whole AppContext
 * value as an escape hatch for operations whose entry point lives elsewhere
 * (homework, sets, certificates, dispatch queue) — executors prefer the
 * named fields and fall back to service imports, not to `app`, where a
 * service-level entry point exists.
 */
export interface TeacherCommandContext {
  students: Student[];
  groups: Group[];
  lessons: Lesson[];
  payments: PaymentRecord[];
  addStudent: (student: Omit<Student, 'id' | 'documents' | 'joinedDate'>, opts?: { silent?: boolean }) => Student;
  updateStudent: (id: string, updates: Partial<Student>) => void;
  moveStudent: (studentId: string, newGroupId: string) => void;
  addGroup: (group: Omit<Group, 'id'>, opts?: { silent?: boolean }) => Group;
  updateGroup: (id: string, updates: Partial<Group>) => void | Promise<void>;
  addLesson: (
    lesson: Omit<Lesson, 'id' | 'sessionNumber' | 'totalSessionsInPackage'> & { id?: string },
    repeatWeeks?: number,
    opts?: { silent?: boolean },
  ) => Lesson[];
  updateLesson: (id: string, updates: Partial<Lesson>, lessonSnapshot?: Lesson) => void | Promise<void>;
  deleteLesson?: (id: string) => void | Promise<void>;
  cancelLesson: (lessonId: string, notes?: string) => void;
  deleteFutureGroupLessons: (groupId: string, fromDate: string, currentLessonId?: string) => void | Promise<void>;
  generateGroupScheduleLessons: (
    groupId: string,
    days: string[],
    time: string,
    numWeeks?: number,
    customDayTimes?: Record<string, string>,
    groupOverride?: Group,
  ) => void | Promise<void>;
  /** Authoritative lesson list (full storage, incl. deleted) for verification. Falls back to `lessons` when absent. */
  getFullLessonsSnapshot?: () => Lesson[];
  recordPayment: (
    paymentId: string,
    paidAmount: number,
    method: 'cash' | 'vodafone_cash' | 'bank_transfer' | 'instapay' | 'paypal',
    notes?: string,
    discountAmount?: number,
    advanceAmount?: number,
    refundAmount?: number,
    accountId?: string,
  ) => void;
  addPaymentRecord: (record: Omit<PaymentRecord, 'id'>) => void;
  markCyclePaymentPaid: (data: {
    studentId: string;
    studentName: string;
    groupId: string;
    groupName: string;
    amountDue: number;
    amountPaid: number;
    lessonDates: string[];
    lessonIds: string[];
    existingPaymentRecordId?: string;
    notes?: string;
    accountId?: string;
  }) => Promise<{ ok: boolean; error?: unknown }>;
  /**
   * Push 19: the app's own full-payments storage writer (AppContext
   * updateFullPaymentsStorage — dedupe + persist + P2P notify). The
   * payment-record executors (update/delete) reuse it instead of raw
   * array edits. Optional: executors fail honestly when it is absent.
   */
  updateFullPaymentsStorage?: (
    updater: (allPayments: PaymentRecord[]) => PaymentRecord[],
  ) => Promise<PaymentRecord[]>;
  /** Escape hatch: the whole AppContext value (typed as unknown here so this
   *  shared module never imports the context). */
  app: unknown;
}
