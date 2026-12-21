// Per-student payment timing: when a cycle/package fee is due.
// Single source of truth for the default, shared by the teacher UI
// (StudentProfileModal / AddStudentModal) and the parent-portal publisher.
// This module imports ONLY the type from '../types' (types/index.ts imports
// no app code), so it cannot create an import cycle.

import type { PaymentDueTiming, Student } from '../types/index.js';

export type { PaymentDueTiming };

/** Default when a student has no explicit value stored (all old students). */
export const DEFAULT_PAYMENT_DUE_TIMING: PaymentDueTiming = 'on_completion';

/**
 * Resolve the effective payment timing for a student.
 * Absent / null / undefined student or field → the default ('on_completion').
 * An explicit value is always kept as-is.
 */
export function resolvePaymentDueTiming(
  student: Pick<Student, 'paymentDueTiming'> | null | undefined
): PaymentDueTiming {
  // Team13 2026-12-21: a corrupt/imported value ('UPFRONT', junk) used
  // to pass through as-is — Finance read it as on_completion
  // (=== 'upfront' false) while the portal presentation read it as
  // NOT on_completion and showed the cycle due early. Only the two
  // recorded values are kept; anything else is the default.
  return student?.paymentDueTiming === 'upfront'
    || student?.paymentDueTiming === 'on_completion'
    ? student.paymentDueTiming
    : DEFAULT_PAYMENT_DUE_TIMING;
}
