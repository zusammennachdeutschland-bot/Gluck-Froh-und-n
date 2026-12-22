/**
 * Parent-portal payment presentation (W3, 2026-12-04) — pure logic behind
 * the cycle-progress bar + due-timing presentation on ParentPortalPage.
 *
 * The page reads two OPTIONAL fields from `dto.payment` (published by W2;
 * old snapshots carry neither):
 * - `dueTiming?: 'upfront' | 'on_completion'` — when the cycle fee is due.
 * - `cycleDue?: boolean` — whether anything is payable right now.
 * Missing fields default to the old behaviour, so an old snapshot renders
 * exactly as today: dueTiming defaults to 'on_completion' and cycleDue
 * defaults to (amountDue > 0 && status not paid/exempted).
 *
 * Presentations (group student, dto.cycle != null):
 * - 'upfront' → amount-due line + "I paid" button shown from cycle start,
 *   exactly as today, with the cycle bar underneath.
 * - 'on_completion' + cycle still running + nothing paid yet
 *   (cycleDue === false) → cycle bar + neutral line "payment at cycle
 *   end · N lessons left". NO amount line, NO "I paid" button, and the
 *   status label must NOT say "pending" — the header and the card share
 *   the one neutral label, so they always agree.
 * - Partial mid-cycle (status 'partial', or cycleDue === true with a
 *   remaining amount) → the remaining amount stays shown as today.
 * - Paid / exempted → unchanged (no amount, no button); the bar still
 *   shows the cycle position. Per-lesson (cycle == null) → unchanged:
 *   each lesson is its own cycle, so the neutral state never applies.
 *
 * NOTE on paymentHistory: it spans past cycles, so a history entry does
 * NOT signal a mid-cycle partial payment — only status 'partial' (or an
 * explicit cycleDue === true) does. The live Abdullah case has history
 * rows AND nothing due yet, and must still render neutral.
 */

import type { PaymentDueTiming } from './paymentDueTiming';

export type PortalPaymentLang = 'ar' | 'de' | 'en';

export interface PortalPaymentPresentationInput {
  status: string;
  amountDue: number;
  dueTiming?: PaymentDueTiming;
  cycleDue?: boolean;
  cycle?: { current: number; total: number } | null;
}

export interface PortalPaymentPresentation {
  dueTiming: PaymentDueTiming;
  /** Whether anything is payable right now (explicit flag, else old rule). */
  cycleDue: boolean;
  /** Cycle progress 0–100, null for per-lesson students (no cycle). */
  cyclePct: number | null;
  lessonsRemaining: number;
  /** On-completion cycle still running, nothing paid yet: show the bar +
   *  neutral line instead of the amount and the button. */
  nothingDueYet: boolean;
  /** Show the amount-due line (same condition gates the "I paid" button). */
  showAmountDue: boolean;
  showIPaidButton: boolean;
  /** Header + card status label must use the neutral "due at cycle end"
   *  text instead of the "pending" label. One flag drives both, so they
   *  always agree. */
  useNeutralLabel: boolean;
}

export function resolvePortalPaymentPresentation(
  input: PortalPaymentPresentationInput
): PortalPaymentPresentation {
  // Team E 2026-12-21: a corrupt snapshot amount/cycle (NaN/Infinity
  // from a bad publish) must degrade to the honest fee-not-set state,
  // never NaN% progress or a NaN amount line for parents.
  // R38: a recorded string amount ('400', Arabic digits) read as
  // fee-not-set 0 for parents.
  const rawAmount = typeof input.amountDue === 'string'
    ? Number((input.amountDue as unknown as string).replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[,٬\s]/g, ''))
    : input.amountDue;
  const amountDue =
    typeof rawAmount === 'number' && Number.isFinite(rawAmount)
      ? Math.max(0, rawAmount)
      : 0;
  // Review23 round20: the server passes snapshot status through raw, so
  // ' Paid '/'PARTIAL' from a corrupt/legacy publish was unrecognized —
  // settled parents got an amount line + "I paid" button, and a partial
  // could render neutral. Normalize once for every comparison below.
  const rawStatus = typeof input.status === 'string' ? input.status.normalize('NFKC').trim().toLowerCase().replace(/[\u064B-\u0652\u0670\u0640\u200B-\u200F\uFEFF]/g, '').replace(/[\s-]+/g, '_').replace(/[.!؟?،,؛;:]+$/u, '').replace(/ة/g, 'ه').replace(/ى/g, 'ي') : ''; // R39
  // R38: مسددة/خالصة/مجاناً snapshot status showed settled parents
  // an amount + "I paid" button; جزئية could render neutral.
  const status = ({ 'مسددة': 'paid', 'مسدد': 'paid', 'مسدده': 'paid', 'خالصة': 'paid', 'خالص': 'paid', 'دفعها': 'paid', 'مدفوعة': 'paid', 'مدفوعه': 'paid', 'مدفوع': 'paid', settled: 'paid', 'مجاناً': 'exempted', 'مجانا': 'exempted', 'مجاني': 'exempted', 'معفاة': 'exempted', 'معفية': 'exempted', 'معفي': 'exempted', free: 'exempted', waived: 'exempted', 'جزئية': 'partial', 'جزئيه': 'partial', 'جزئي': 'partial', 'نصف_مدفوع': 'partial', 'غير_مسددة': 'pending', 'مستحقة': 'pending', 'آجل': 'pending', 'تم_التحصيل': 'paid', 'محصله': 'paid', 'قبضت': 'paid', 'مدفوع_بالكامل': 'paid', fully_paid: 'paid', payment_received: 'paid', prepaid: 'paid', 'معفيه': 'exempted', 'إعفاء_كامل': 'exempted', 'خصم_كامل': 'exempted', free_of_charge: 'exempted', no_charge: 'exempted', 'بدون_فلوس': 'exempted', 'على_حسابي': 'exempted', 'دفع_جزء': 'partial', 'جزء_مدفوع': 'partial', 'دفعه_جزئيه': 'partial', part_paid: 'partial', 'مش_دافع': 'pending', 'ما_دفعش': 'pending', 'مديون': 'pending', 'مديونه': 'pending', 'عليه_فلوس': 'pending', outstanding: 'pending', overdue: 'pending', 'خالصه': 'paid', 'معفاه': 'exempted', 'bezahlt': 'paid', 'vorausbezahlt': 'paid', 'unbezahlt': 'not_paid', 'nicht_bezahlt': 'not_paid', 'offen': 'not_paid', 'fällig': 'not_paid', 'faellig': 'not_paid', 'befreit': 'exempted', 'kostenlos': 'exempted', 'gratis': 'exempted', 'teilzahlung': 'partial', 'teilweise_bezahlt': 'partial', 'anzahlung': 'advance_payment', 'abgesagt': 'cancelled', 'ausgefallen': 'cancelled', 'stattgefunden': 'completed', 'abgeschlossen': 'completed', 'geplant': 'scheduled', 'anwesend': 'present', 'abwesend': 'absent', 'krank': 'absent', 'entschuldigt': 'absent', 'verspätet': 'late', 'präsenz': 'offline', 'praesenz': 'offline', 'المكتمله': 'completed', 'الحاضر': 'present', 'الحاضره': 'present', 'الغائبه': 'absent', 'المتأخر': 'late', 'المعلق': 'pending', 'المؤرشف': 'archived', 'المحذوف': 'deleted', 'النشط': 'active', 'المجدوله': 'scheduled', 'الجاريه': 'in_progress', 'الجزئي': 'partial', 'مدفوعين': 'paid', 'مسددين': 'paid', 'حاضرين': 'present', 'غائبين': 'absent', 'مكتملين': 'completed', 'ملغيين': 'cancelled', 'معفيين': 'exempted', 'متأخرين': 'late', 'استلمت': 'paid', 'وصلني': 'paid', 'تم_الاستلام': 'paid', 'وصل_المبلغ': 'paid', 'دفع_كامل': 'paid', 'سداد_كامل': 'paid', 'تم_الدفع_بنجاح': 'paid', 'خدت_الفلوس': 'paid', 'لسه_ما_دفعش': 'not_paid', 'لسا_مدفعش': 'not_paid', 'باقي_عليه': 'not_paid', 'عليه_مبلغ': 'not_paid', 'دفع_النص': 'partial', 'دفعت_النص': 'partial', 'دفع_نصف_المبلغ': 'partial', 'مجامله': 'exempted', 'دخل': 'income', 'إيراد': 'income', 'ايراد': 'income', 'أرباح': 'income', 'ارباح': 'income', 'einnahmen': 'income', 'einnahme': 'income', 'مصروف': 'expense', 'مصروفات': 'expense', 'مصاريف': 'expense', 'خساره': 'expense', 'ausgaben': 'expense', 'ausgabe': 'expense', 'تحويل': 'transfer', 'überweisung': 'transfer', 'ueberweisung': 'transfer', 'نقدي': 'cash', 'كاش': 'cash', 'bar': 'cash', 'بنك': 'bank', 'سنوي': 'yearly', 'يومي': 'daily', 'كل_شهر': 'monthly', 'كل_أسبوع': 'weekly', 'كل_اسبوع': 'weekly', 'كل_يوم': 'daily', 'كل_سنه': 'yearly', 'نصف_شهري': 'semimonthly', 'fortnightly': 'biweekly', 'every_two_weeks': 'biweekly', 'täglich': 'daily', 'wöchentlich': 'weekly', 'monatlich': 'monthly', 'jährlich': 'yearly', 'vierteljährlich': 'quarterly', 'halbjährlich': 'semiannual' } /* R39 folded */ as Record<string, string>)[rawStatus] || rawStatus;
  const isSettled = status === 'paid' || status === 'exempted';
  // Team13: only the two recorded timings are kept — a corrupt value
  // read as "not on_completion" here while Finance read it as
  // on_completion, showing parents a cycle due early.
  const dueTiming: PaymentDueTiming =
    input.dueTiming === 'upfront' || input.dueTiming === 'on_completion'
      ? input.dueTiming
      : 'on_completion';
  // Old snapshots carry neither field: fall back to the old behaviour —
  // anything with an amount that is not settled is due — so they render
  // exactly as today.
  // Review23 round20: a non-boolean cycleDue (string "false" from a
  // corrupt snapshot) is truthy and defeated the neutral on-completion
  // state; only a real boolean is trusted, else derive the old rule.
  const cycleDue =
    typeof input.cycleDue === 'boolean' ? input.cycleDue : amountDue > 0 && !isSettled;
  const rawCycle = input.cycle ?? null;
  const cycle =
    rawCycle &&
    Number.isFinite(rawCycle.current) &&
    Number.isFinite(rawCycle.total) &&
    Math.floor(rawCycle.total) > 0
      ? {
          // Review23 round20: fractional counts leaked into
          // lessonsRemaining (3.0000000000000004 lessons).
          current: Math.min(Math.floor(rawCycle.total), Math.max(0, Math.floor(rawCycle.current))),
          total: Math.floor(rawCycle.total)
        }
      : null;
  const cyclePct =
    cycle === null ? null : Math.min(100, Math.max(0, (cycle.current / cycle.total) * 100));
  const lessonsRemaining = cycle ? Math.max(0, cycle.total - cycle.current) : 0;
  // The fee-not-set case (amountDue 0, status pending/due) is NOT neutral:
  // it keeps its own honest "fee not set yet" state. A cycle that already
  // ran out (0 lessons left) is never neutral either — the fee is due.
  // A 'partial' status always keeps the remaining amount visible.
  const nothingDueYet =
    cycle !== null &&
    dueTiming === 'on_completion' &&
    !cycleDue &&
    !isSettled &&
    amountDue > 0 &&
    status !== 'partial' &&
    lessonsRemaining > 0;
  const showAmountDue = amountDue > 0 && !isSettled && !nothingDueYet;
  return {
    dueTiming,
    cycleDue,
    cyclePct,
    lessonsRemaining,
    nothingDueYet,
    showAmountDue,
    showIPaidButton: showAmountDue,
    useNeutralLabel: nothingDueYet
  };
}

/**
 * Remaining-lessons fragment for the neutral line, with Arabic
 * pluralization following the codebase pattern (CANCELLED_LABEL in
 * ParentPortalPage): 1 → singular, no numeral; 2 → dual; 3+ → numeral +
 * plural. German/English use the numeral in all forms.
 * ar: 'باقي حصة' / 'باقي حصتين' / 'باقي 3 حصص'
 * de: 'noch 1 Stunde' / 'noch 2 Stunden'
 * en: '1 lesson left' / '2 lessons left'
 */
export function formatRemainingLessons(n: number, lang: PortalPaymentLang): string {
  // Review23 round20: NaN/Infinity rendered "باقي NaN حصص" for parents.
  const remaining = Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
  if (lang === 'ar') {
    if (remaining === 1) return 'باقي حصة';
    if (remaining === 2) return 'باقي حصتين';
    return `باقي ${remaining} حصص`;
  }
  if (lang === 'de') {
    return remaining === 1 ? 'noch 1 Stunde' : `noch ${remaining} Stunden`;
  }
  return remaining === 1 ? '1 lesson left' : `${remaining} lessons left`;
}

/**
 * Review20 army18: classify POST /api/parent/confirm-payment.
 * 200 {success:true} → 'sent'. 409 {code:'nothing_due'} → the amount
 * is no longer due (teacher already recorded it, or the cycle is not
 * due yet): retrying can never succeed, so the page shows that and
 * refreshes instead of a generic "try again" error. Anything else
 * (network, 5xx, malformed body) → 'error' (retryable).
 */
export function classifyParentConfirmPaymentResponse(
  status: number,
  body: unknown
): 'sent' | 'nothing_due' | 'error' {
  const b = body && typeof body === 'object' ? (body as Record<string, unknown>) : null;
  if (status === 409 && b?.code === 'nothing_due') return 'nothing_due';
  if (status >= 200 && status < 300 && b?.success === true) return 'sent';
  return 'error';
}
