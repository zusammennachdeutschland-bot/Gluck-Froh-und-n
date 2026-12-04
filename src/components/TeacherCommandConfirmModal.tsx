/**
 * TeacherCommandConfirmModal — the confirmation card for one MCP teacher
 * command. Rendered via createPortal to document.body (same stacking
 * trap as WhatsAppDispatchQueueModal: a modal rendered inline inside the
 * mobile tab wrapper ends up trapped under the bottom nav).
 *
 * The modal itself NEVER executes anything — it only calls onApprove /
 * onReject, and the listener (useTeacherCommands) does the rest. Nothing
 * here is auto-applied, and the card shows the EXACT payload details so
 * the teacher can verify before tapping.
 *
 * Theme colours only (var(--primary) etc. via the app's surface/text
 * classes), no fixed colours, compact layout, 44px button targets.
 */
import React from 'react';
import { createPortal } from 'react-dom';
import {
  TYPE_LABELS_AR,
  getCreateLearningSetSummary,
  getSetCommandSummary,
  type SetResolver,
  type TeacherCommandContext,
  type TeacherCommandDoc,
} from '../shared/teacherCommands';
import { getDuePaymentReminders } from '../utils/paymentUtils';

export interface TeacherCommandConfirmModalProps {
  command: TeacherCommandDoc | null;
  onApprove: () => void;
  onReject: () => void;
  /** Optional ctx data for resolving ids to names (students/groups/lessons, sets via ctx.app). */
  ctx?: Pick<TeacherCommandContext, 'students' | 'groups' | 'lessons' | 'payments' | 'app'> | null;
  /** Total pending commands (shown only when > 1). */
  queueCount?: number;
}

const AR_WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

const SET_TYPE_LABELS_AR: Record<string, string> = {
  vocab: 'مفردات',
  verbs: 'أفعال',
  grammar: 'قواعد',
  mixed: 'متنوع',
};

export interface CommandDetailLine {
  label: string;
  value: string;
}

type ModalCtx = Pick<TeacherCommandContext, 'students' | 'groups' | 'lessons' | 'payments' | 'app'> | null | undefined;

/**
 * Set lookup for the set-command cards, from the ctx the modal already
 * receives: TeacherCommandContext.app is the whole AppContext value, which
 * carries lernstudioSets (App.tsx passes the full teacherCommandContext,
 * incl. app, as ctx). No new data flow. When the set is not on the device
 * the resolver returns undefined and the card falls back to the raw setId,
 * like the other id fallbacks in this file.
 */
function makeSetResolver(ctx: ModalCtx): SetResolver {
  const app = (ctx as { app?: unknown } | null | undefined)?.app as
    | { lernstudioSets?: unknown }
    | undefined;
  const sets = Array.isArray(app?.lernstudioSets) ? app.lernstudioSets : [];
  return (setId: string) => {
    const found = sets.find(
      (s): s is { id: string; title: string; items?: unknown } =>
        !!s && typeof s === 'object' && (s as { id?: unknown }).id === setId,
    );
    if (!found || typeof found.title !== 'string') return undefined;
    const items = Array.isArray(found.items) ? found.items : [];
    const words = items
      .filter(
        (w): w is { id: string; german: string; article?: string } =>
          !!w &&
          typeof w === 'object' &&
          typeof (w as { id?: unknown }).id === 'string' &&
          typeof (w as { german?: unknown }).german === 'string',
      )
      .map((w) => ({
        id: w.id,
        german: w.german,
        ...(typeof w.article === 'string' ? { article: w.article } : {}),
      }));
    return { title: found.title, wordCount: words.length, words };
  };
}

function studentName(ctx: ModalCtx, id: unknown): string {
  const found = typeof id === 'string' ? ctx?.students?.find((s) => s.id === id) : undefined;
  return found?.name || (typeof id === 'string' ? id : '—');
}

function groupName(ctx: ModalCtx, id: unknown): string {
  const found = typeof id === 'string' ? ctx?.groups?.find((g) => g.id === id) : undefined;
  return found?.name || (typeof id === 'string' ? id : '—');
}

function lessonLabel(ctx: ModalCtx, id: unknown): string {
  const found = typeof id === 'string' ? ctx?.lessons?.find((l) => l.id === id) : undefined;
  if (!found) return typeof id === 'string' ? id : '—';
  const bits = [found.title || found.groupName || 'حصة'];
  if (found.date) bits.push(found.date);
  if (found.time) bits.push(found.time);
  return bits.join(' • ');
}

const PAYMENT_PLAN_LABELS_AR: Record<string, string> = {
  per_lesson: 'بالحصة',
  '4_lessons': 'باقة 4 حصص',
  '8_lessons': 'باقة 8 حصص',
  '12_lessons': 'باقة 12 حصة',
  custom_bundle: 'باقة مخصصة',
};

function paymentPlanLabel(plan: unknown): string {
  if (typeof plan !== 'string' || !plan) return 'غير محدد';
  return PAYMENT_PLAN_LABELS_AR[plan] || plan;
}

function findPaymentRecord(ctx: ModalCtx, id: unknown) {
  if (typeof id !== 'string') return undefined;
  return ctx?.payments?.find((p) => p.id === id && !p.deleted);
}

/**
 * Oldest due cycle for a student (record_payment R6 / reminder S4): the
 * app's own priced due-cycle computation, oldest first. The card shows
 * what the command will actually settle against — or that nothing is
 * due and the command will refuse.
 */
function oldestDueCycle(ctx: ModalCtx, studentId: unknown) {
  if (typeof studentId !== 'string' || !ctx?.students || !ctx?.groups || !ctx?.lessons || !ctx?.payments) {
    return undefined;
  }
  try {
    const due = getDuePaymentReminders(ctx.students, ctx.groups, ctx.lessons, ctx.payments).filter(
      (c) => c.studentId === studentId,
    );
    return due[0];
  } catch {
    return undefined;
  }
}

function paymentRecordAmount(p: { amountPaid?: number; amount?: number; amountDue?: number }): number {
  return Number(p.amountPaid ?? p.amount ?? p.amountDue ?? 0) || 0;
}

/** 'date (group)' labels for the lessons a payment record covers. */
function recordLessonLabels(ctx: ModalCtx, p: { lessonId?: string; lessonIds?: string[]; lessonDates?: string[] }): string[] {
  const ids = [...new Set([...(p.lessonIds || []).filter(Boolean), ...(p.lessonId ? [p.lessonId] : [])])];
  const labels = ids.map((id) => {
    const lesson = ctx?.lessons?.find((l) => l.id === id);
    if (!lesson) return null;
    return `${lesson.date}${lesson.groupName ? ` (${lesson.groupName})` : ''}`;
  }).filter((x): x is string => Boolean(x));
  if (labels.length > 0) return labels;
  return (p.lessonDates || []).filter(Boolean);
}

/**
 * Same caveat as the delete executor: a lesson REPORT that still says
 * 'paid' makes the payment re-appear in the portal snapshot (as a
 * report-derived entry) at the next publish, until the report is re-saved.
 */
function reportStillShowsPayment(
  ctx: ModalCtx,
  p: { studentId: string; lessonId?: string; lessonIds?: string[] },
): boolean {
  const ids = [...new Set([...(p.lessonIds || []).filter(Boolean), ...(p.lessonId ? [p.lessonId] : [])])];
  return ids.some((id) => {
    const lesson = ctx?.lessons?.find((l) => l.id === id);
    const detail = (lesson?.report as { studentPayments?: Record<string, { status?: unknown }> } | undefined)
      ?.studentPayments?.[p.studentId];
    return detail?.status === 'paid';
  });
}

function truncateNote(value: string, max = 60): string {
  const t = (value || '').trim();
  if (!t) return '—';
  return t.length > max ? `${t.slice(0, max)}…` : t;
}

/**
 * Exact payload details per command type, as label/value lines for the
 * card. Names are resolved from ctx when available; unknown ids fall back
 * to the raw id so nothing is ever hidden.
 */
export function buildTeacherCommandDetailLines(
  command: TeacherCommandDoc,
  ctx?: ModalCtx,
): CommandDetailLine[] {
  const p = (command.payload || {}) as Record<string, unknown>;
  const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '—' : String(v));
  const resolveSet = makeSetResolver(ctx);
  switch (command.type) {
    case 'promote_students': {
      const exceptIds = Array.isArray(p.exceptStudentIds) ? (p.exceptStudentIds as unknown[]) : [];
      const total = ctx?.students ? ctx.students.filter((s) => !s.deleted && s.status !== 'archived').length : null;
      const lines: CommandDetailLine[] = [
        { label: 'النطاق', value: total != null ? `كل الطلبة (${total} طالب)` : 'كل الطلبة' },
      ];
      if (exceptIds.length > 0) {
        lines.push({
          label: 'مستثنى',
          value: exceptIds.map((id) => studentName(ctx, id)).join('، '),
        });
      }
      return lines;
    }
    case 'change_group_time':
      return [
        { label: 'المجموعة', value: groupName(ctx, p.groupId) },
        {
          label: 'اليوم الجديد',
          value: typeof p.weekday === 'number' ? AR_WEEKDAYS[p.weekday] || str(p.weekday) : '—',
        },
        { label: 'الوقت الجديد', value: str(p.time) },
      ];
    case 'record_payment': {
      const due = oldestDueCycle(ctx, p.studentId);
      return [
        { label: 'الطالب', value: studentName(ctx, p.studentId) },
        { label: 'المبلغ', value: `${str(p.amount)} جنيه` },
        ...(p.method ? [{ label: 'طريقة الدفع', value: str(p.method) }] : []),
        ...(p.notes ? [{ label: 'ملاحظات', value: str(p.notes) }] : []),
        // R6 — what the payment settles against (FIFO, oldest first).
        ...(due
          ? [
              {
                label: 'أقدم دورة مستحقة',
                value: `${due.amountDue} جنيه (${due.cycleLength} حصص) — يُسدَّد من الأقدم أولاً`,
              },
            ]
          : [{ label: 'المستحق', value: 'لا يوجد مبلغ مستحق — سيرفض الأمر' }]),
      ];
    }
    case 'create_homework': {
      const set = typeof p.setId === 'string' ? makeSetResolver(ctx)(p.setId) : undefined;
      return [
        { label: 'السيت', value: set?.title || str(p.setId) },
        ...(p.groupId ? [{ label: 'المجموعة', value: groupName(ctx, p.groupId) }] : []),
        ...(Array.isArray(p.studentIds)
          ? [{ label: 'الطلبة', value: (p.studentIds as unknown[]).map((id) => studentName(ctx, id)).join('، ') }]
          : []),
        // The executor creates MCP homework WITHOUT a deadline; a dueDate
        // in the payload is refused, never applied.
        ...(p.dueDate
          ? [{ label: 'ميعاد التسليم', value: 'لن يُطبَّق — الواجب يُنشأ بدون ميعاد' }]
          : []),
        ...(p.title ? [{ label: 'العنوان', value: str(p.title) }] : []),
      ];
    }
    case 'reschedule_lesson':
      return [
        { label: 'الحصة', value: lessonLabel(ctx, p.lessonId) },
        { label: 'التاريخ الجديد', value: str(p.newDate) },
      ];
    case 'cancel_lesson':
      return [
        { label: 'الحصة', value: lessonLabel(ctx, p.lessonId) },
        ...(p.notes ? [{ label: 'ملاحظات', value: str(p.notes) }] : []),
      ];
    case 'add_student':
      return [
        { label: 'الاسم', value: str(p.name) },
        { label: 'الصف', value: str(p.grade) },
        { label: 'هاتف ولي الأمر', value: str(p.parentPhone) },
        ...(p.groupId ? [{ label: 'المجموعة', value: groupName(ctx, p.groupId) }] : []),
        ...(p.phone ? [{ label: 'هاتف الطالب', value: str(p.phone) }] : []),
      ];
    case 'prepare_parent_reports':
      return [
        { label: 'المجموعة', value: p.groupId ? groupName(ctx, p.groupId) : 'كل المجموعات' },
        ...(p.date ? [{ label: 'التاريخ', value: str(p.date) }] : []),
        { label: 'ملاحظة', value: 'تجهيز في الطابور فقط — الإرسال بإيدك' },
      ];
    case 'generate_certificate':
      return [
        { label: 'الطالب', value: studentName(ctx, p.studentId) },
        { label: 'ملاحظة', value: 'إنشاء الـ PDF فقط + حفظ الشهادة في سجل الشهادات — الإرسال بإيدك' },
      ];
    case 'move_student_to_group':
      return [
        { label: 'الطالب', value: studentName(ctx, p.studentId) },
        { label: 'إلى مجموعة', value: groupName(ctx, p.toGroupId) },
      ];
    case 'assign_course_lesson':
      return [
        { label: 'الدرس', value: str(p.lessonId) },
        ...(p.studentId ? [{ label: 'الطالب', value: studentName(ctx, p.studentId) }] : []),
        ...(p.groupId ? [{ label: 'المجموعة', value: groupName(ctx, p.groupId) }] : []),
        // DISABLED (item 4): the executor refuses this command outright.
        { label: 'تنبيه', value: 'هذا الأمر موقوف مؤقتاً — لن يُنفَّذ' },
      ];
    case 'extend_homework_deadline':
      return [
        { label: 'الواجب', value: str(p.assignmentId) },
        { label: 'ميعاد التسليم الجديد', value: str(p.newDueDate) },
        // DISABLED (item 4): the executor refuses this command outright.
        { label: 'تنبيه', value: 'هذا الأمر موقوف مؤقتاً — لن يُنفَّذ' },
      ];
    case 'open_level_for_student':
      return [
        { label: 'الطالب', value: studentName(ctx, p.studentId) },
        { label: 'المستوى', value: str(p.level) },
        // G4-B — the host contract is a single boolean: opening B1 also
        // opens B2 in the course UI.
        ...(p.level === 'B1'
          ? [{ label: 'تنبيه', value: 'فتح B1 يفتح B2 أيضاً في الكورس' }]
          : []),
      ];
    case 'regenerate_portal_link':
      return [{ label: 'الطالب', value: studentName(ctx, p.studentId) }];
    case 'send_payment_reminder': {
      const due = oldestDueCycle(ctx, p.studentId);
      return [
        { label: 'الطالب', value: studentName(ctx, p.studentId) },
        // S4 — the amount the reminder is about (oldest due cycle).
        ...(due
          ? [{ label: 'المبلغ المستحق', value: `${due.amountDue} جنيه` }]
          : [{ label: 'المستحق', value: 'لا يوجد مبلغ مستحق — سيرفض الأمر' }]),
        { label: 'ملاحظة', value: 'تجهيز في الطابور فقط — الإرسال بإيدك' },
      ];
    }
    case 'block_date':
      return [
        { label: 'التاريخ', value: str(p.date) },
        ...(p.reason ? [{ label: 'السبب', value: str(p.reason) }] : []),
      ];
    case 'create_learning_set': {
      const summary = getCreateLearningSetSummary(p);
      if (!summary) return [{ label: 'السيت', value: '—' }];
      return [
        { label: 'الاسم', value: summary.title },
        { label: 'النوع', value: SET_TYPE_LABELS_AR[summary.type] || summary.type },
        { label: 'المستوى', value: summary.level },
        { label: 'عدد الكلمات', value: String(summary.wordCount) },
        { label: 'أول 5 كلمات', value: summary.firstWords.join('، ') || '—' },
      ];
    }
    case 'create_set': {
      const summary = getSetCommandSummary('create_set', p);
      if (!summary) return [{ label: 'السيت', value: '—' }];
      return [
        { label: 'الاسم', value: summary.setName },
        { label: 'الصف', value: str(p.grade) },
        { label: 'الدرس', value: str(p.lesson) },
        { label: 'عدد الكلمات', value: String(summary.wordCount ?? 0) },
        { label: 'أول كلمة', value: summary.firstWord ?? '—' },
      ];
    }
    case 'update_set': {
      const summary = getSetCommandSummary('update_set', p, resolveSet);
      if (!summary) return [{ label: 'السيت', value: str(p.setId) }];
      const lines: CommandDetailLine[] = [{ label: 'السيت', value: summary.setName }];
      if (!summary.resolved) {
        lines.push({ label: 'ملاحظة', value: 'السيت غير موجود في بيانات الجهاز' });
      } else {
        lines.push({ label: 'عدد الكلمات', value: String(summary.wordCount ?? 0) });
        lines.push({ label: 'أول كلمة', value: summary.firstWord ?? '—' });
      }
      if (summary.updates?.name) lines.push({ label: 'الاسم الجديد', value: summary.updates.name });
      if (summary.updates?.grade) lines.push({ label: 'الصف الجديد', value: summary.updates.grade });
      if (summary.updates?.lesson) lines.push({ label: 'الدرس الجديد', value: summary.updates.lesson });
      return lines;
    }
    case 'add_set_words': {
      const summary = getSetCommandSummary('add_set_words', p, resolveSet);
      if (!summary) return [{ label: 'السيت', value: str(p.setId) }];
      const lines: CommandDetailLine[] = [{ label: 'السيت', value: summary.setName }];
      lines.push({ label: 'كلمات مضافة', value: String(summary.addedCount ?? 0) });
      if (summary.resolved && summary.wordCount != null) {
        lines.push({ label: 'العدد بعد الإضافة', value: String(summary.wordCount) });
      } else {
        lines.push({ label: 'ملاحظة', value: 'السيت غير موجود في بيانات الجهاز' });
      }
      lines.push({ label: 'أول كلمة مضافة', value: summary.firstWord ?? '—' });
      return lines;
    }
    case 'update_set_word': {
      const summary = getSetCommandSummary('update_set_word', p, resolveSet);
      if (!summary) return [{ label: 'السيت', value: str(p.setId) }];
      const lines: CommandDetailLine[] = [{ label: 'السيت', value: summary.setName }];
      if (!summary.resolved) {
        lines.push({ label: 'ملاحظة', value: 'السيت غير موجود في بيانات الجهاز' });
      } else {
        lines.push({ label: 'عدد الكلمات', value: String(summary.wordCount ?? 0) });
        lines.push({ label: 'أول كلمة', value: summary.firstWord ?? '—' });
      }
      lines.push({
        label: typeof p.german === 'string' ? 'الكلمة الجديدة' : 'الكلمة',
        value: summary.word ?? str(p.wordId),
      });
      if (typeof p.arabic === 'string') lines.push({ label: 'الترجمة الجديدة', value: p.arabic });
      if (typeof p.sentence === 'string') lines.push({ label: 'الجملة الجديدة', value: p.sentence });
      if (typeof p.emoji === 'string') lines.push({ label: 'الإيموجي الجديد', value: p.emoji });
      return lines;
    }
    case 'delete_set_word': {
      const summary = getSetCommandSummary('delete_set_word', p, resolveSet);
      if (!summary) return [{ label: 'السيت', value: str(p.setId) }];
      const lines: CommandDetailLine[] = [{ label: 'السيت', value: summary.setName }];
      if (!summary.resolved) {
        lines.push({ label: 'ملاحظة', value: 'السيت غير موجود في بيانات الجهاز' });
      } else {
        lines.push({ label: 'عدد الكلمات', value: String(summary.wordCount ?? 0) });
        lines.push({ label: 'أول كلمة', value: summary.firstWord ?? '—' });
      }
      lines.push({ label: 'الكلمة المحذوفة', value: summary.word ?? str(p.wordId) });
      return lines;
    }
    case 'update_payment_record': {
      const rec = findPaymentRecord(ctx, p.recordId);
      if (!rec) {
        return [
          { label: 'سجل الدفع', value: str(p.recordId) },
          { label: 'ملاحظة', value: 'السجل غير موجود في بيانات الجهاز' },
        ];
      }
      const oldAmount = paymentRecordAmount(rec);
      const oldDate = rec.paidDate ?? rec.dueDate ?? '—';
      const lines: CommandDetailLine[] = [
        { label: 'الطالب', value: rec.studentName || studentName(ctx, rec.studentId) },
        { label: 'السجل الحالي', value: `${oldAmount} جنيه • ${oldDate}` },
      ];
      if (typeof p.amount === 'number') {
        lines.push({ label: 'المبلغ الجديد', value: `من ${oldAmount} إلى ${p.amount} جنيه` });
        if (p.amount === 0) {
          lines.push({ label: 'النتيجة', value: 'الحصة تصبح غير مدفوعة بالكامل' });
        } else if (p.amount < (rec.amountDue ?? 0)) {
          lines.push({
            label: 'النتيجة',
            value: `الحصة تصبح مدفوعة جزئيًا — المتبقي ${Math.max(0, (rec.amountDue ?? 0) - p.amount)} جنيه`,
          });
        } else if (rec.status !== 'paid') {
          lines.push({ label: 'النتيجة', value: 'الحصة تصبح مدفوعة بالكامل' });
        }
      }
      if (typeof p.paidDate === 'string') {
        lines.push({ label: 'التاريخ الجديد', value: `من ${oldDate} إلى ${p.paidDate}` });
      }
      return lines;
    }
    case 'delete_payment_record': {
      const rec = findPaymentRecord(ctx, p.recordId);
      if (!rec) {
        return [
          { label: 'سجل الدفع', value: str(p.recordId) },
          { label: 'ملاحظة', value: 'السجل غير موجود في بيانات الجهاز' },
        ];
      }
      const lines: CommandDetailLine[] = [
        { label: 'الطالب', value: rec.studentName || studentName(ctx, rec.studentId) },
        { label: 'المبلغ', value: `${paymentRecordAmount(rec)} جنيه` },
        { label: 'التاريخ', value: rec.paidDate ?? rec.dueDate ?? '—' },
      ];
      const lessons = recordLessonLabels(ctx, rec);
      if (lessons.length > 0) lines.push({ label: 'الحصص المرتبطة', value: lessons.join('، ') });
      lines.push({ label: 'النتيجة', value: 'الحصص المرتبطة تصبح غير مدفوعة' });
      if (reportStillShowsPayment(ctx, rec)) {
        lines.push({
          label: 'ملاحظة',
          value: 'تقرير الحصة ما زال يقول إن الدفع تم — قد يظهر الدفع في البورتال حتى إعادة حفظ التقرير',
        });
      }
      return lines;
    }
    case 'update_student': {
      const student = typeof p.studentId === 'string' ? ctx?.students?.find((s) => s.id === p.studentId) : undefined;
      const lines: CommandDetailLine[] = [
        { label: 'الطالب', value: student?.name || studentName(ctx, p.studentId) },
      ];
      const oldNew = (label: string, oldV: string, newV: string, note?: string) =>
        lines.push({ label, value: `من ${oldV} إلى ${newV}${note ? ` — ${note}` : ''}` });
      if (typeof p.name === 'string') oldNew('الاسم', student?.name ?? '—', p.name);
      if (typeof p.parentPhone === 'string') oldNew('هاتف ولي الأمر', student?.parentPhone ?? '—', p.parentPhone);
      if (typeof p.packagePrice === 'number') {
        oldNew(
          'سعر الباقة',
          student?.customBundlePrice != null ? `${student.customBundlePrice} جنيه` : 'غير محدد',
          `${p.packagePrice} جنيه`,
          'يسري على الدورات القادمة والبورتال والتذكيرات',
        );
      }
      if (typeof p.paymentPlan === 'string') {
        oldNew('خطة الدفع', paymentPlanLabel(student?.paymentPlan), paymentPlanLabel(p.paymentPlan));
      }
      if (typeof p.bundleSize === 'number') {
        oldNew('عدد حصص الباقة', student?.bundleSize != null ? String(student.bundleSize) : 'غير محدد', String(p.bundleSize));
      }
      if (typeof p.notes === 'string') {
        oldNew('ملاحظات', truncateNote(student?.notes ?? ''), truncateNote(p.notes));
      }
      return lines;
    }
    case 'cancel_pending_command': {
      const summary = (p.targetSummary || {}) as Record<string, unknown>;
      const lines: CommandDetailLine[] = [];
      if (typeof summary.type === 'string' && summary.type) {
        lines.push({
          label: 'الأمر المستهدف',
          value: TYPE_LABELS_AR[summary.type as keyof typeof TYPE_LABELS_AR] || summary.type,
        });
      }
      if (typeof summary.studentName === 'string' && summary.studentName) {
        lines.push({ label: 'الطالب', value: summary.studentName });
      }
      if (typeof summary.createdAt === 'string' && summary.createdAt) {
        lines.push({ label: 'أُنشئ في', value: summary.createdAt });
      }
      // No summary embedded at queue time: fall back to the raw id so
      // nothing is ever hidden (the executor still re-reads live status).
      if (lines.length === 0) lines.push({ label: 'الأمر المستهدف', value: str(p.targetCommandId) });
      return lines;
    }
    case 'complete_lesson': {
      const lines: CommandDetailLine[] = [{ label: 'الحصة', value: lessonLabel(ctx, p.lessonId) }];
      const lesson = typeof p.lessonId === 'string' ? ctx?.lessons?.find((l) => l.id === p.lessonId) : undefined;
      const roster = lesson
        ? (ctx?.students || []).filter(
            (s) => !s.deleted && s.status !== 'archived' && (s.groupId === lesson.groupId || s.id === lesson.studentId),
          )
        : [];
      const attendance = (p.attendance || {}) as Record<string, string>;
      const absent = roster.filter((s) => attendance[s.id] === 'absent');
      const late = roster.filter((s) => attendance[s.id] === 'late');
      const present = roster.length - absent.length - late.length;
      lines.push({ label: 'الحضور', value: `${present} حاضر${absent.length > 0 ? ` • الغائب: ${absent.map((s) => s.name).join('، ')}` : ''}${late.length > 0 ? ` • المتأخر: ${late.map((s) => s.name).join('، ')}` : ''}` });
      if (typeof p.taught === 'string' && p.taught.trim()) lines.push({ label: 'ما تم شرحه', value: truncateNote(p.taught) });
      if (typeof p.homework === 'string' && p.homework.trim()) lines.push({ label: 'الواجب', value: truncateNote(p.homework) });
      if (typeof p.recordingLink === 'string' && p.recordingLink.trim()) lines.push({ label: 'لينك التسجيل', value: truncateNote(p.recordingLink) });
      lines.push({ label: 'ملاحظة', value: 'الدفع لا يتأثر — سجّل الدفع بأمر منفصل إن دُفع' });
      return lines;
    }
    case 'publish_portal_snapshot':
      return [
        {
          label: 'النطاق',
          value: p.all === true ? 'كل الطلبة اللي ليهم لينك بورتال' : studentName(ctx, p.studentId),
        },
        { label: 'ملاحظة', value: 'تحديث بيانات البورتال من بيانات الجهاز الآن' },
      ];
    case 'add_lesson': {
      const lines: CommandDetailLine[] = [
        { label: 'المجموعة', value: groupName(ctx, p.groupId) },
        { label: 'التاريخ', value: str(p.date) },
        { label: 'الوقت', value: str(p.time) },
        { label: 'النوع', value: p.type === 'offline' ? 'حضوري' : 'أونلاين' },
      ];
      if (typeof p.durationMinutes === 'number') lines.push({ label: 'المدة', value: `${p.durationMinutes} دقيقة` });
      if (typeof p.studentId === 'string') lines.push({ label: 'الطالب', value: studentName(ctx, p.studentId) });
      if (typeof p.title === 'string' && p.title.trim()) lines.push({ label: 'العنوان', value: str(p.title) });
      return lines;
    }
    case 'delete_lesson': {
      const lesson = typeof p.lessonId === 'string' ? ctx?.lessons?.find((l) => l.id === p.lessonId) : undefined;
      const lines: CommandDetailLine[] = [{ label: 'الحصة', value: lessonLabel(ctx, p.lessonId) }];
      const hadReport = Boolean(lesson?.report && (lesson.report.attendanceStatus || lesson.report.teacherNotes || lesson.report.homeworkTitle));
      const paidAmount = typeof lesson?.amountPaid === 'number' ? lesson.amountPaid : 0;
      const hasPaidRecord = paidAmount > 0 || (lesson?.report?.studentPayments
        ? Object.values(lesson.report.studentPayments).some((e) => (e as { status?: unknown; amount?: unknown })?.status === 'paid' && Number((e as { amount?: unknown }).amount || 0) > 0)
        : false);
      if (hasPaidRecord) {
        lines.push({ label: 'تنبيه', value: 'حصة مدفوعة — سيرفض الأمر، احذفها من التطبيق إن لزم الأمر' });
      }
      if (hadReport) {
        lines.push({ label: 'التقرير', value: 'تقريرها وحضورها يتحذفوا معها — يمكن التراجع من "المحذوفة مؤخراً"' });
      }
      lines.push({ label: 'ملاحظة', value: 'حذف ناعم — يمكن التراجع عنه • اجتماع زوم لن يُحذف' });
      return lines;
    }
    case 'edit_group': {
      const group = typeof p.groupId === 'string' ? ctx?.groups?.find((g) => g.id === p.groupId) : undefined;
      const lines: CommandDetailLine[] = [{ label: 'المجموعة', value: group?.name || groupName(ctx, p.groupId) }];
      const oldNew = (label: string, oldV: string, newV: string, note?: string) =>
        lines.push({ label, value: `من ${oldV} إلى ${newV}${note ? ` — ${note}` : ''}` });
      if (typeof p.name === 'string') oldNew('الاسم', group?.name ?? '—', p.name);
      if (typeof p.sessionCount === 'number') {
        const oldCount = group?.sessionCount ?? 4;
        oldNew(
          'عدد حصص الدورة',
          String(oldCount),
          String(p.sessionCount),
          p.sessionCount === 1 && oldCount > 1
            ? 'المجموعة تصبح بالحصة بدل الباقة'
            : p.sessionCount > 1 && oldCount <= 1
              ? 'المجموعة تصبح باقة بدل الدفع بالحصة'
              : undefined,
        );
      }
      if (typeof p.monthlyPackagePrice === 'number') {
        oldNew(
          'سعر الباقة',
          group?.monthlyPackagePrice != null ? `${group.monthlyPackagePrice} جنيه` : 'غير محدد',
          `${p.monthlyPackagePrice} جنيه`,
          'يسري على الدورات القادمة والبورتال والتذكيرات',
        );
      }
      if (typeof p.pricePerSession === 'number') {
        oldNew(
          'سعر الحصة',
          group?.pricePerSession != null ? `${group.pricePerSession} جنيه` : 'غير محدد',
          `${p.pricePerSession} جنيه`,
        );
      }
      if (typeof p.lessonDurationMinutes === 'number') {
        oldNew('مدة الحصة', group?.lessonDurationMinutes != null ? `${group.lessonDurationMinutes} دقيقة` : '60 دقيقة', `${p.lessonDurationMinutes} دقيقة`);
      }
      if (typeof p.zoomLink === 'string') lines.push({ label: 'لينك زوم', value: p.zoomLink.trim() ? 'يتم تحديثه' : 'يتم مسحه' });
      if (typeof p.meetLink === 'string') lines.push({ label: 'لينك Meet', value: p.meetLink.trim() ? 'يتم تحديثه' : 'يتم مسحه' });
      return lines;
    }
    default:
      return [{ label: 'الأمر', value: command.type }];
  }
}

export const TeacherCommandConfirmModal: React.FC<TeacherCommandConfirmModalProps> = ({
  command,
  onApprove,
  onReject,
  ctx,
  queueCount,
}) => {
  if (!command) return null;
  const lines = buildTeacherCommandDetailLines(command, ctx);
  const label = TYPE_LABELS_AR[command.type] || command.type;

  return createPortal(
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label={label}
      dir="rtl"
    >
      <div className="bg-surface border border-surface-border w-full max-w-md rounded-2xl shadow-2xl overflow-hidden animate-scale-up">
        <div className="px-4 py-3 border-b border-surface-border">
          <h2 className="text-sm font-black text-text-main">طلب من المساعد الذكي</h2>
          <p className="text-xs font-bold text-primary mt-0.5">{label}</p>
          {typeof queueCount === 'number' && queueCount > 1 && (
            <p className="text-[11px] text-text-muted mt-0.5">في {queueCount} أوامر منتظرة — ده أول واحد</p>
          )}
        </div>

        <div className="px-4 py-3 space-y-2">
          {lines.map((line) => (
            <div key={line.label} className="flex items-start justify-between gap-3 text-xs">
              <span className="text-text-muted font-bold shrink-0">{line.label}</span>
              <span className="text-text-main font-bold text-left break-words">{line.value}</span>
            </div>
          ))}
        </div>

        <p className="px-4 pb-1 text-[11px] font-bold text-text-muted">
          يتنفذ بعد موافقتك فقط — لن يتم تنفيذ أي شيء تلقائيًا.
        </p>

        <div className="px-4 py-3 flex gap-2">
          <button
            type="button"
            onClick={onApprove}
            className="flex-1 min-h-[44px] rounded-xl bg-primary hover:bg-primary-hover text-white font-black text-sm cursor-pointer active:scale-95 transition-all"
          >
            موافق — نفّذ
          </button>
          <button
            type="button"
            onClick={onReject}
            className="flex-1 min-h-[44px] rounded-xl bg-surface border border-surface-border text-text-main font-black text-sm cursor-pointer active:scale-95 transition-all"
          >
            رفض
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};
