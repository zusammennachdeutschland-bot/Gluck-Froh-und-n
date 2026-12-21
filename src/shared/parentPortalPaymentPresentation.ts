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
  const amountDue =
    typeof input.amountDue === 'number' && Number.isFinite(input.amountDue)
      ? Math.max(0, input.amountDue)
      : 0;
  // Review23 round20: the server passes snapshot status through raw, so
  // ' Paid '/'PARTIAL' from a corrupt/legacy publish was unrecognized —
  // settled parents got an amount line + "I paid" button, and a partial
  // could render neutral. Normalize once for every comparison below.
  const status = typeof input.status === 'string' ? input.status.trim().toLowerCase() : '';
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
