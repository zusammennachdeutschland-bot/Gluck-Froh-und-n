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
  type TeacherCommandContext,
  type TeacherCommandDoc,
} from '../shared/teacherCommands';

export interface TeacherCommandConfirmModalProps {
  command: TeacherCommandDoc | null;
  onApprove: () => void;
  onReject: () => void;
  /** Optional ctx data for resolving ids to names (students/groups/lessons). */
  ctx?: Pick<TeacherCommandContext, 'students' | 'groups' | 'lessons'> | null;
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

function studentName(ctx: Pick<TeacherCommandContext, 'students' | 'groups' | 'lessons'> | null | undefined, id: unknown): string {
  const found = typeof id === 'string' ? ctx?.students?.find((s) => s.id === id) : undefined;
  return found?.name || (typeof id === 'string' ? id : '—');
}

function groupName(ctx: Pick<TeacherCommandContext, 'students' | 'groups' | 'lessons'> | null | undefined, id: unknown): string {
  const found = typeof id === 'string' ? ctx?.groups?.find((g) => g.id === id) : undefined;
  return found?.name || (typeof id === 'string' ? id : '—');
}

function lessonLabel(ctx: Pick<TeacherCommandContext, 'students' | 'groups' | 'lessons'> | null | undefined, id: unknown): string {
  const found = typeof id === 'string' ? ctx?.lessons?.find((l) => l.id === id) : undefined;
  if (!found) return typeof id === 'string' ? id : '—';
  const bits = [found.title || found.groupName || 'حصة'];
  if (found.date) bits.push(found.date);
  if (found.time) bits.push(found.time);
  return bits.join(' • ');
}

/**
 * Exact payload details per command type, as label/value lines for the
 * card. Names are resolved from ctx when available; unknown ids fall back
 * to the raw id so nothing is ever hidden.
 */
export function buildTeacherCommandDetailLines(
  command: TeacherCommandDoc,
  ctx?: Pick<TeacherCommandContext, 'students' | 'groups' | 'lessons'> | null,
): CommandDetailLine[] {
  const p = (command.payload || {}) as Record<string, unknown>;
  const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '—' : String(v));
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
    case 'record_payment':
      return [
        { label: 'الطالب', value: studentName(ctx, p.studentId) },
        { label: 'المبلغ', value: `${str(p.amount)} جنيه` },
        ...(p.method ? [{ label: 'طريقة الدفع', value: str(p.method) }] : []),
        ...(p.notes ? [{ label: 'ملاحظات', value: str(p.notes) }] : []),
      ];
    case 'create_homework':
      return [
        { label: 'السيت', value: str(p.setId) },
        ...(p.groupId ? [{ label: 'المجموعة', value: groupName(ctx, p.groupId) }] : []),
        ...(Array.isArray(p.studentIds)
          ? [{ label: 'الطلبة', value: (p.studentIds as unknown[]).map((id) => studentName(ctx, id)).join('، ') }]
          : []),
        ...(p.dueDate ? [{ label: 'ميعاد التسليم', value: str(p.dueDate) }] : []),
        ...(p.title ? [{ label: 'العنوان', value: str(p.title) }] : []),
      ];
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
        { label: 'ملاحظة', value: 'إنشاء الـ PDF فقط — الإرسال بإيدك' },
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
      ];
    case 'extend_homework_deadline':
      return [
        { label: 'الواجب', value: str(p.assignmentId) },
        { label: 'ميعاد التسليم الجديد', value: str(p.newDueDate) },
      ];
    case 'open_level_for_student':
      return [
        { label: 'الطالب', value: studentName(ctx, p.studentId) },
        { label: 'المستوى', value: str(p.level) },
      ];
    case 'regenerate_portal_link':
      return [{ label: 'الطالب', value: studentName(ctx, p.studentId) }];
    case 'send_payment_reminder':
      return [
        { label: 'الطالب', value: studentName(ctx, p.studentId) },
        { label: 'ملاحظة', value: 'تجهيز في الطابور فقط — الإرسال بإيدك' },
      ];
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
