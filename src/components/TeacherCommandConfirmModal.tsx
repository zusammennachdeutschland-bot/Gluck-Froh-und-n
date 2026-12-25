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
  countKnownCurriculumWords,
  getCreateLearningSetSummary,
  getSetCommandSummary,
  type SetResolver,
  type TeacherCommandContext,
  type TeacherCommandDoc,
} from '../shared/teacherCommands';
import { getDuePaymentRemindersUi } from '../utils/moneyUi20261215';
import { toEnglishGroupName } from '../utils/nameUtils';
import { listLocalParentPortalTokens } from '../shared/parentPortalService';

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

const SCHEDULE_RECURRENCE_LABELS_AR: Record<string, string> = {
  weekly: 'أسبوعي',
  biweekly_a: 'كل أسبوعين (أسبوع أ)',
  biweekly_b: 'كل أسبوعين (أسبوع ب)',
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

/** Live sets from ctx (same source as makeSetResolver) for the coverage line. */
function ctxLernstudioSets(ctx: ModalCtx): Array<{ level?: string; items?: Array<{ german?: string }> }> {
  const app = (ctx as { app?: unknown } | null | undefined)?.app as
    | { lernstudioSets?: unknown }
    | undefined;
  return Array.isArray(app?.lernstudioSets)
    ? (app.lernstudioSets as Array<{ level?: string; items?: Array<{ german?: string }> }>)
    : [];
}

/** Students in the command's scope without a parent phone (G1-D warning). */
function studentsWithoutParentPhone(ctx: ModalCtx, groupId: unknown): string[] {
  const inScope = (ctx?.students || []).filter(
    (s) =>
      !s.deleted &&
      s.status !== 'archived' &&
      (typeof groupId !== 'string' || !groupId || s.groupId === groupId),
  );
  return inScope.filter((s) => !(s.parentPhone || '').trim()).map((s) => s.name);
}

function groupName(ctx: ModalCtx, id: unknown): string {
  const found = typeof id === 'string' ? ctx?.groups?.find((g) => g.id === id) : undefined;
  return found?.name || (typeof id === 'string' ? id : '—');
}

/** Student.school as stored on this device ('' when unset / pre-field student). */
function studentSchool(ctx: ModalCtx, id: unknown): string {
  const found = typeof id === 'string' ? ctx?.students?.find((s) => s.id === id) : undefined;
  const school = (found as { school?: unknown } | undefined)?.school;
  return typeof school === 'string' ? school.trim() : '';
}

/** Student.curriculumType as stored on this device ('' when unset / pre-field student). */
function studentCurriculumType(ctx: ModalCtx, id: unknown): string {
  const found = typeof id === 'string' ? ctx?.students?.find((s) => s.id === id) : undefined;
  const curriculumType = (found as { curriculumType?: unknown } | undefined)?.curriculumType;
  return typeof curriculumType === 'string' ? curriculumType.trim() : '';
}

function studentGrade(ctx: ModalCtx, id: unknown): string | undefined {
  const found = typeof id === 'string' ? ctx?.students?.find((s) => s.id === id) : undefined;
  return typeof found?.grade === 'string' && found.grade ? found.grade : undefined;
}

function groupGrade(ctx: ModalCtx, id: unknown): string | undefined {
  const found = typeof id === 'string' ? ctx?.groups?.find((g) => g.id === id) : undefined;
  return typeof found?.grade === 'string' && found.grade ? found.grade : undefined;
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
    const due = getDuePaymentRemindersUi(ctx.students, ctx.groups, ctx.lessons, ctx.payments).filter(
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

/**
 * Fix #2 (Abdo 2026-12-04): income linked to a payment record, from the
 * ctx the modal receives (ctx.app is the whole AppContext value, which
 * carries financeTransactions) — same pattern as makeSetResolver. Same
 * link as the executor: relatedPaymentId is the record id, or the legacy
 * per-lesson id `pay_l_<lessonId>`.
 */
function linkedRecordIncome(
  ctx: ModalCtx,
  p: { id?: string; lessonId?: string; lessonIds?: string[] },
): { count: number; total: number } {
  const app = (ctx as { app?: unknown } | null | undefined)?.app as
    | { financeTransactions?: unknown }
    | undefined;
  const all = Array.isArray(app?.financeTransactions)
    ? (app.financeTransactions as Array<Record<string, unknown>>)
    : [];
  const legacy = new Set(
    [...(p.lessonIds || []), ...(p.lessonId ? [p.lessonId] : [])]
      .filter(Boolean)
      .map((id) => `pay_l_${id}`),
  );
  const linked = all.filter((tx) => {
    if (!tx || typeof tx !== 'object') return false;
    if (tx.deleted === true || tx.type !== 'income') return false;
    const rel = tx.relatedPaymentId;
    return rel === p.id || (typeof rel === 'string' && legacy.has(rel));
  });
  return {
    count: linked.length,
    total: linked.reduce((sum, tx) => sum + (typeof tx.amount === 'number' ? tx.amount : 0), 0),
  };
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

// Review13 #9/#15: show the FULL text the teacher is approving (payload
// strings are capped in validateTeacherCommand and the card scrolls) —
// a 60-char truncation hid exactly the part that mattered.
function truncateNote(value: string): string {
  const t = (value || '').trim();
  return t || '—';
}

const PERFORMANCE_LABELS_AR: Record<string, string> = {
  needs_support: 'يحتاج دعم',
  developing: 'في تطور',
  good: 'جيد',
  very_good: 'جيد جداً',
  excellent: 'ممتاز',
};

/**
 * MCP8 portal (G3-A/G3-B): what kind of portal link this student has,
 * from the LOCAL token map only (the card is synchronous — the executor
 * re-checks the server token doc before it acts, so the card is the
 * heads-up and the executor is the guard). Siblings sharing the same
 * token value are a merged family link. No map entry on this device
 * means the kind is unknown here, never "solo" by assumption.
 */
function portalLinkKind(
  ctx: ModalCtx,
  studentId: unknown,
): { kind: 'solo' | 'family' | 'unknown'; siblings: string[] } {
  const unknown: { kind: 'unknown'; siblings: string[] } = { kind: 'unknown', siblings: [] };
  if (typeof studentId !== 'string') return unknown;
  let map: Record<string, string> = {};
  try {
    map = listLocalParentPortalTokens();
  } catch {
    return unknown;
  }
  const token = map[studentId];
  if (!token) return unknown;
  const siblings = Object.entries(map)
    .filter(([id, t]) => id !== studentId && t === token)
    .map(([id]) => studentName(ctx, id));
  return siblings.length > 0
    ? { kind: 'family', siblings }
    : { kind: 'solo', siblings: [] };
}

/** Grammar explanation/exercises as card lines (Review13 #40). */
function grammarContentLines(grammar: unknown): CommandDetailLine[] {
  if (!grammar || typeof grammar !== 'object' || Array.isArray(grammar)) return [];
  const g = grammar as Record<string, unknown>;
  const lines: CommandDetailLine[] = [];
  if (typeof g.explanation === 'string' && g.explanation.trim()) {
    lines.push({ label: 'شرح القواعد', value: g.explanation.trim() });
  }
  if (Array.isArray(g.exercises)) {
    g.exercises.forEach((ex, i) => {
      if (!ex || typeof ex !== 'object') return;
      const e = ex as Record<string, unknown>;
      const q = typeof e.question === 'string' ? e.question.trim() : '';
      const a = typeof e.correctAnswer === 'string' ? e.correctAnswer.trim() : '';
      const opts = Array.isArray(e.options) ? e.options.map(String).join(' / ') : '';
      if (q || a) lines.push({ label: `تمرين ${i + 1}`, value: `${q} ← ${a}${opts ? ` (${opts})` : ''}` });
    });
  }
  return lines;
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
        // S1 — the portal snapshot is built from lesson reports, so this
        // homework only shows there after the teacher links it to a
        // lesson report in the app.
        { label: 'البورتال', value: 'يظهر بعد ربطه بتقرير حصة من التطبيق' },
      ];
    }
    case 'reschedule_lesson':
      return [
        { label: 'الحصة', value: lessonLabel(ctx, p.lessonId) },
        { label: 'التاريخ الجديد', value: str(p.newDate) },
        // MCP8 (G5 date-only note): the time moves too — show it when given.
        ...(typeof p.newTime === 'string' && p.newTime
          ? [{ label: 'الوقت الجديد', value: str(p.newTime) }]
          : [{ label: 'الوقت الجديد', value: 'كما هو' }]),
        // MCP8 (G5/G6): the Zoom meeting is patched with the lesson and a
        // conflicting target is refused — the card states both.
        { label: 'ملاحظة', value: 'اجتماع Zoom يُنقَل بنفس الرابط؛ الميعاد المتعارض يُرفَض' },
      ];
    case 'cancel_lesson':
      return [
        { label: 'الحصة', value: lessonLabel(ctx, p.lessonId) },
        ...(p.notes ? [{ label: 'ملاحظات', value: str(p.notes) }] : []),
      ];
    case 'add_student':
      return [
        { label: 'الاسم', value: str(p.name) },
        { label: 'اسم الشهادة', value: str(p.certificateName) },
        { label: 'الصف', value: str(p.grade) },
        { label: 'هاتف ولي الأمر', value: str(p.parentPhone) },
        { label: 'المجموعة', value: groupName(ctx, p.groupId) },
        ...(p.parentName ? [{ label: 'اسم ولي الأمر', value: str(p.parentName) }] : []),
        ...(p.gender
          ? [{ label: 'النوع', value: p.gender === 'male' ? 'ولد' : p.gender === 'female' ? 'بنت' : str(p.gender) }]
          : []),
        ...(p.scheduleRecurrence
          ? [
              {
                label: 'تكرار الحصص',
                value: SCHEDULE_RECURRENCE_LABELS_AR[str(p.scheduleRecurrence)] || str(p.scheduleRecurrence),
              },
            ]
          : []),
        ...(p.phone ? [{ label: 'هاتف الطالب', value: str(p.phone) }] : []),
        ...(p.school ? [{ label: 'المدرسة', value: str(p.school) }] : []),
        ...(p.curriculumType ? [{ label: 'نوع المنهج', value: str(p.curriculumType) }] : []),
        ...(p.notes ? [{ label: 'ملاحظات', value: truncateNote(str(p.notes)) }] : []),
      ];
    case 'prepare_parent_reports': {
      const noPhone = studentsWithoutParentPhone(ctx, p.groupId);
      const shown = noPhone.slice(0, 3).join('، ');
      return [
        { label: 'المجموعة', value: p.groupId ? groupName(ctx, p.groupId) : 'كل المجموعات' },
        ...(p.date ? [{ label: 'التاريخ', value: str(p.date) }] : []),
        { label: 'ملاحظة', value: 'تجهيز في الطابور فقط — الإرسال بإيدك' },
        // G1-C — completed lessons with no report are skipped, never
        // queued as empty reports.
        { label: 'تقارير فارغة', value: 'حصص مكتملة بلا تقرير تُتخطَّى ولا تُجهَّز' },
        // G1-D — students without a parent phone can never receive it.
        ...(noPhone.length > 0
          ? [
              {
                label: 'تنبيه',
                value: `بلا رقم ولي أمر (${noPhone.length}): ${shown}${noPhone.length > 3 ? ` و${noPhone.length - 3} آخرون` : ''} — لن يصلهم التقرير`,
              },
            ]
          : []),
      ];
    }
    case 'generate_certificate':
      return [
        { label: 'الطالب', value: studentName(ctx, p.studentId) },
        // MCP8 (G2-D): language + Latin name shown when given; the
        // executor refuses de/en without a Latin name.
        ...(typeof p.certificateName === 'string' && p.certificateName
          ? [{ label: 'الاسم باللاتينية', value: str(p.certificateName) }]
          : []),
        ...(typeof p.language === 'string' && p.language
          ? [{ label: 'اللغة', value: str(p.language) }]
          : [{ label: 'اللغة', value: 'de (افتراضي)' }]),
        { label: 'ملاحظة', value: 'إنشاء الـ PDF فقط + حفظ الشهادة في سجل الشهادات — الإرسال بإيدك؛ تُمنح عند إكمال الدورة فقط' },
      ];
    case 'move_student_to_group': {
      const lines: CommandDetailLine[] = [
        { label: 'الطالب', value: studentName(ctx, p.studentId) },
        { label: 'إلى مجموعة', value: groupName(ctx, p.toGroupId) },
      ];
      // M1: the move overwrites the student's grade with the new group's
      // grade (buildMovedStudentRecord) — show it so the teacher approves
      // knowing the grade change, not just the group change.
      const newGrade = groupGrade(ctx, p.toGroupId);
      const oldGrade = studentGrade(ctx, p.studentId);
      if (newGrade) {
        lines.push({
          label: 'الصف بعد النقل',
          value:
            oldGrade && oldGrade !== newGrade
              ? `سيتغيّر من ${oldGrade} إلى ${newGrade} (صف المجموعة الجديدة سيُكتب فوق صف الطالب)`
              : `${newGrade} (صف المجموعة الجديدة)`,
        });
      } else {
        lines.push({ label: 'تنبيه', value: 'سيتم تغيير صف الطالب إلى صف المجموعة الجديدة' });
      }
      return lines;
    }
    case 'extend_homework_deadline':
      return [
        { label: 'الواجب', value: str(p.assignmentId) },
        { label: 'ميعاد التسليم الجديد', value: str(p.newDueDate) },
        // DISABLED (item 4): the executor refuses this command outright.
        { label: 'تنبيه', value: 'هذا الأمر موقوف مؤقتاً — لن يُنفَّذ' },
      ];
    case 'regenerate_portal_link': {
      // G3-A/G3-B — the card must show the link kind (solo vs family)
      // and what happens to the old link; the executor refuses family
      // links outright and the new link only reaches the parent when
      // Abdo sends it (the tool never returns it).
      const lines: CommandDetailLine[] = [{ label: 'الطالب', value: studentName(ctx, p.studentId) }];
      const linkKind = portalLinkKind(ctx, p.studentId);
      if (linkKind.kind === 'family') {
        lines.push({ label: 'نوع الرابط', value: `عائلي مشترك مع: ${linkKind.siblings.join('، ')}` });
        lines.push({
          label: 'تنبيه',
          value: 'سيُرفَض هذا الأمر — جدّد الرابط العائلي من صفحة إدارة البورتال في التطبيق',
        });
      } else if (linkKind.kind === 'solo') {
        lines.push({ label: 'نوع الرابط', value: 'منفرد (خاص بهذا الطالب فقط)' });
      } else {
        lines.push({
          label: 'نوع الرابط',
          value: 'غير معروف على هذا الجهاز — سيتحقق التنفيذ من نوع الرابط قبل التجديد',
        });
      }
      lines.push({
        label: 'تنبيه',
        value: 'الرابط القديم سيتوقف فوراً — أرسل الرابط الجديد لولي الأمر',
      });
      return lines;
    }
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
        // DISABLED (MCP8, audit G8/G9): the executor refuses this command outright.
        { label: 'تنبيه', value: 'هذا الأمر موقوف مؤقتاً — لن يُنفَّذ' },
      ];
    case 'create_learning_set': {
      const summary = getCreateLearningSetSummary(p);
      if (!summary) return [{ label: 'السيت', value: '—' }];
      // Gap 5 — the card shows the TOTAL count + a coverage summary, not
      // a misleading 5-word sample of up to 200 words. The known-words
      // line uses the device's own A1/A2 sets (same helper as the executor).
      const sets = ctxLernstudioSets(ctx);
      const coverage =
        sets.length > 0 && Array.isArray(p.words)
          ? countKnownCurriculumWords(
              p.words as Array<{ de?: unknown; ar?: unknown; article?: unknown; wordType?: unknown; verbId?: unknown; conjugation?: unknown }>,
              sets,
            )
          : null;
      const requestedKind =
        summary.type === 'verbs' ? 'verb_group' : summary.type === 'vocab' ? 'vocab' : summary.type === 'grammar' ? 'grammar' : 'mixed';
      const KIND_LABELS_AR: Record<string, string> = { vocab: 'مفردات', verb_group: 'أفعال', grammar: 'قواعد', mixed: 'متنوع' };
      const noArabic = summary.wordCount - summary.withArabicCount;
      return [
        { label: 'الاسم', value: summary.title },
        { label: 'النوع', value: SET_TYPE_LABELS_AR[summary.type] || summary.type },
        ...(summary.derivedType !== requestedKind
          ? [{ label: 'النوع المشتق', value: `${KIND_LABELS_AR[summary.derivedType] || summary.derivedType} (من المحتوى)` }]
          : []),
        { label: 'المستوى', value: summary.level },
        ...(summary.series ? [{ label: 'السلسلة', value: summary.series }] : []),
        ...(summary.edition ? [{ label: 'المرحلة', value: summary.edition }] : []),
        { label: 'عدد الكلمات', value: String(summary.wordCount) },
        {
          label: 'التغطية',
          value: `أسماء بمقالات: ${summary.articleCount} • أفعال: ${summary.verbLikeCount} • بدون ترجمة عربية: ${noArabic}`,
        },
        ...(coverage
          ? [{ label: 'مفردات A1/A2', value: `${coverage.known} من ${coverage.total} كلمة معروفة في منهج الجهاز` }]
          : []),
        // Review13 #40: grammar content is child-facing too — show it.
        ...grammarContentLines(p.grammar),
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
      // Review13 #40: example sentences are child-facing — show them all.
      if (Array.isArray(p.words)) {
        for (const w of p.words as Array<Record<string, unknown>>) {
          if (w && typeof w.sentence === 'string' && w.sentence.trim()) {
            lines.push({ label: `جملة ${typeof w.german === 'string' ? w.german : ''}`, value: w.sentence.trim() });
          }
        }
      }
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
        // Fix #2: the card states that Finance changes with the record.
        if (p.amount !== oldAmount) {
          const fin = linkedRecordIncome(ctx, rec);
          if (fin.count > 0) {
            lines.push({
              label: 'المالية',
              value:
                p.amount < oldAmount
                  ? `معاملة الإيراد المرتبطة هتنقص ${oldAmount - p.amount} جنيه مع التعديل`
                  : `معاملة الإيراد المرتبطة هتزيد ${p.amount - oldAmount} جنيه مع التعديل`,
            });
          } else {
            lines.push({ label: 'المالية', value: 'لا توجد معاملة إيراد مرتبطة بهذا السجل في المالية' });
          }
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
      // Fix #2: the card states that Finance changes with the record.
      const fin = linkedRecordIncome(ctx, rec);
      if (fin.count > 0) {
        lines.push({
          label: 'المالية',
          value: `معاملة الإيراد المرتبطة هتنقص ${paymentRecordAmount(rec)} جنيه مع حذف السجل`,
        });
      } else {
        lines.push({ label: 'المالية', value: 'لا توجد معاملة إيراد مرتبطة بهذا السجل في المالية' });
      }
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
      if (typeof p.school === 'string') {
        oldNew(
          'المدرسة',
          studentSchool(ctx, p.studentId) || 'غير محددة',
          p.school.trim() || '— (تم المسح)',
        );
      }
      if (typeof p.curriculumType === 'string') {
        oldNew(
          'نوع المنهج',
          studentCurriculumType(ctx, p.studentId) || 'غير محدد',
          p.curriculumType.trim() || '— (تم المسح)',
        );
      }
      if (typeof p.notes === 'string') {
        oldNew('ملاحظات', truncateNote(student?.notes ?? ''), truncateNote(p.notes));
      }
      return lines;
    }
    case 'set_student_schools': {
      // One line per student, numbered (labels double as React keys, so
      // they must stay unique even for same-named students): name as the
      // label, old school -> new school as the value. An unknown or
      // archived student is called out on its own line — the executor
      // refuses the WHOLE batch for either, and the card must say so
      // before the teacher taps approve.
      const entries = Array.isArray(p.entries) ? (p.entries as Array<Record<string, unknown>>) : [];
      const lines: CommandDetailLine[] = [
        { label: 'عدد الطلبة', value: `${entries.length} طالب في دفعة واحدة` },
      ];
      entries.forEach((entry, i) => {
        const student =
          typeof entry?.studentId === 'string'
            ? ctx?.students?.find((st) => st.id === entry.studentId && !st.deleted)
            : undefined;
        const newSchool = typeof entry?.school === 'string' ? entry.school.trim() : '';
        const warning = !student
          ? ' — طالب غير موجود: سيُرفض الأمر كله'
          : student.status === 'archived'
            ? ' — طالب مؤرشف: سيُرفض الأمر كله'
            : '';
        lines.push({
          label: `${i + 1}. ${student?.name || str(entry?.studentId)}`,
          value: `من ${studentSchool(ctx, entry?.studentId) || 'غير محددة'} إلى ${newSchool || '—'}${warning}`,
        });
      });
      return lines;
    }
    case 'set_student_curriculums': {
      // One line per student, numbered (labels double as React keys, so
      // they must stay unique even for same-named students): name as the
      // label, old curriculum type -> new curriculum type as the value.
      // An unknown or archived student is called out on its own line —
      // the executor refuses the WHOLE batch for either, and the card
      // must say so before the teacher taps approve.
      const entries = Array.isArray(p.entries) ? (p.entries as Array<Record<string, unknown>>) : [];
      const lines: CommandDetailLine[] = [
        { label: 'عدد الطلبة', value: `${entries.length} طالب في دفعة واحدة` },
      ];
      entries.forEach((entry, i) => {
        const student =
          typeof entry?.studentId === 'string'
            ? ctx?.students?.find((st) => st.id === entry.studentId && !st.deleted)
            : undefined;
        const newCurriculumType =
          typeof entry?.curriculumType === 'string' ? entry.curriculumType.trim() : '';
        const warning = !student
          ? ' — طالب غير موجود: سيُرفض الأمر كله'
          : student.status === 'archived'
            ? ' — طالب مؤرشف: سيُرفض الأمر كله'
            : '';
        lines.push({
          label: `${i + 1}. ${student?.name || str(entry?.studentId)}`,
          value: `من ${studentCurriculumType(ctx, entry?.studentId) || 'غير محدد'} إلى ${newCurriculumType || '—'}${warning}`,
        });
      });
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
      if (typeof p.recordingLink === 'string' && p.recordingLink.trim()) lines.push({ label: 'لينك التسجيل', value: p.recordingLink.trim() });
      // Review13 #9: performance levels were applied unseen — show each.
      if (p.performance && typeof p.performance === 'object' && !Array.isArray(p.performance)) {
        for (const [studentId, v] of Object.entries(p.performance as Record<string, unknown>)) {
          const level = v && typeof v === 'object' ? (v as Record<string, unknown>).level : undefined;
          if (typeof level === 'string' && level) {
            lines.push({ label: `أداء ${studentName(ctx, studentId)}`, value: PERFORMANCE_LABELS_AR[level] || level });
          }
        }
      }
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
      // army22 #8: resolve the SAME defaults the executor uses
      // (execAddLesson: type = payload ?? group.type ?? 'online',
      // duration = payload ?? group.lessonDurationMinutes ?? 60,
      // amountDue from the group's pricing) and label defaulted
      // values — the old card said أونلاين for an offline group and
      // hid duration/price entirely.
      const group = typeof p.groupId === 'string' ? ctx?.groups?.find((g) => g.id === p.groupId) : undefined;
      const resolvedType = p.type === 'offline' || p.type === 'online' ? p.type : group?.type ?? 'online';
      const typeDefaulted = p.type !== 'offline' && p.type !== 'online';
      const resolvedDuration = typeof p.durationMinutes === 'number'
        ? p.durationMinutes
        : group?.lessonDurationMinutes ?? 60;
      const perLesson = group
        ? group.paymentCycle === 'per_lesson' || group.paymentModel === 'per_session' || (group.sessionCount ?? 4) <= 1
        : false;
      const amountDue = group
        ? perLesson
          ? group.pricePerSession || 0
          : Math.round((group.monthlyPackagePrice || 0) / (group.sessionCount || 4))
        : null;
      const lines: CommandDetailLine[] = [
        { label: 'المجموعة', value: groupName(ctx, p.groupId) },
        { label: 'التاريخ', value: str(p.date) },
        { label: 'الوقت', value: str(p.time) },
        {
          label: 'النوع',
          value: `${resolvedType === 'offline' ? 'حضوري' : 'أونلاين'}${typeDefaulted ? ' (من إعدادات المجموعة)' : ''}`,
        },
        {
          label: 'المدة',
          value: `${resolvedDuration} دقيقة${typeof p.durationMinutes !== 'number' ? ' (من إعدادات المجموعة)' : ''}`,
        },
      ];
      if (amountDue !== null) {
        lines.push({
          label: 'المبلغ المستحق',
          value: amountDue > 0 ? `${amountDue} جنيه` : '0 جنيه (لا سعر محدد للمجموعة)',
        });
      }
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
      if (typeof p.name === 'string') oldNew('الاسم', group?.name ?? '—', toEnglishGroupName(p.name, (ctx?.students || []).filter((st: any) => st.groupId === p.groupId)));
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
      // Review13 #9: show the exact destination, never just "updated".
      if (typeof p.zoomLink === 'string') {
        lines.push({ label: 'لينك زوم', value: p.zoomLink.trim() ? `من ${group?.zoomLink || '—'} إلى ${p.zoomLink.trim()}` : 'يتم مسحه' });
      }
      if (typeof p.meetLink === 'string') {
        lines.push({ label: 'لينك Meet', value: p.meetLink.trim() ? `من ${group?.meetLink || '—'} إلى ${p.meetLink.trim()}` : 'يتم مسحه' });
      }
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
      <div className="bg-surface border border-surface-border w-full max-w-md max-h-[88dvh] flex flex-col rounded-2xl shadow-2xl overflow-hidden animate-scale-up">
        <div className="px-4 py-3 border-b border-surface-border">
          <h2 className="text-sm font-black text-text-main">طلب من المساعد الذكي</h2>
          <p className="text-xs font-bold text-primary mt-0.5">{label}</p>
          {typeof queueCount === 'number' && queueCount > 1 && (
            <p className="text-[11px] text-text-muted mt-0.5">في {queueCount} أوامر منتظرة — ده أول واحد</p>
          )}
        </div>

        <div className="px-4 py-3 space-y-2 overflow-y-auto min-h-0">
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

        <div className="px-4 py-3 flex gap-2 shrink-0">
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
