import { useEffect, useState } from 'react';
import {
  peekCachedDuePaymentCycles,
  selectDuePaymentCycles,
} from '../utils/duePaymentCyclesSelector';
import type { DuePaymentCycle } from '../utils/paymentUtils';
import type { Group, Lesson, PaymentRecord, Student } from '../types';
import { scheduleIdle } from '../utils/idleSchedule';

/**
 * Hang hunt 2026-12-24 (home render / navigation / resume), fixed
 * Cue1 2026-12-25: this hook imported peekCachedDuePaymentCycles
 * from paymentUtils, where it never existed, so no render caller
 * could use it and BottomNav/DesktopSidebar/home cards all ran the
 * selector synchronously in render. The peek now lives on the
 * selector's own cache (duePaymentCyclesSelector).
 *
 * calculateDuePaymentCycles is the single most expensive home
 * derivation. It is identity-cached, but every data-identity change
 * — a sync merge landing on resume, any lesson/payment edit — used
 * to re-run it synchronously inside the render commit of BottomNav
 * (always mounted), DesktopSidebar, PaymentAlertsCard and
 * SmartDailySummary, i.e. inside the navigation tap itself.
 *
 * This hook paints first: a cache hit is returned synchronously
 * (tab switches and re-renders cost nothing); on a miss the
 * previous result stays on screen (empty on first mount — never a
 * fabricated zero once real dues were shown) and the derivation
 * runs once on idle through the shared selector cache, so all
 * consumers still compute once total, then badges/cards update
 * with the exact values the selector returns. Finance and every
 * money action keep calling the synchronous selector; nothing
 * here writes or approximates money.
 */
export function useDuePaymentCycles(
  students: Student[],
  groups: Group[],
  lessons: Lesson[],
  payments: PaymentRecord[],
): DuePaymentCycle[] {
  const cached = peekCachedDuePaymentCycles(students, groups, lessons, payments);
  const [computed, setComputed] = useState<DuePaymentCycle[]>([]);

  useEffect(() => {
    if (cached) return;
    let cancelled = false;
    const cancelIdle = scheduleIdle(() => {
      if (cancelled) return;
      try {
        // A sibling consumer (or Finance) may have filled the cache
        // while this idle slot waited — adopt it instead of
        // recomputing; otherwise the selector computes + caches.
        const hit = peekCachedDuePaymentCycles(students, groups, lessons, payments);
        setComputed(hit ?? selectDuePaymentCycles(students, groups, lessons, payments));
      } catch (err) {
        // Keep the previous result on screen; a derivation failure
        // must never blank the badge or crash the dock.
        console.warn('[dues] deferred derivation failed:', err);
      }
    }, 800);
    return () => {
      cancelled = true;
      cancelIdle();
    };
  }, [cached, students, groups, lessons, payments]);

  return cached ?? computed;
}
