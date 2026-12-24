import { useEffect, useState } from 'react';
import {
  calculateDuePaymentCycles,
  peekCachedDuePaymentCycles,
  type DuePaymentCycle,
} from '../utils/paymentUtils';
import type { Group, Lesson, PaymentRecord, Student } from '../types';

/**
 * Hang hunt 2026-12-24 (home render / navigation / resume).
 *
 * calculateDuePaymentCycles is the single most expensive home
 * derivation (~76 ms on desktop CPU with 71 students / 1800
 * lessons / 600 payments; several times that on Abdo's phone). It
 * is identity-cached, but every data-identity change — a sync
 * merge landing on resume, any lesson/payment edit — re-ran it
 * synchronously inside the render commit of BottomNav (always
 * mounted), PaymentAlertsCard and SmartDailySummary, i.e. inside
 * the navigation tap itself: cards untappable while scroll lives.
 *
 * This hook paints first: a cache hit is returned synchronously
 * (tab switches and re-renders cost nothing, exactly as before);
 * on a miss the previous result stays on screen (empty on first
 * mount) and the derivation runs once on idle — shared through
 * the same identity cache, so the three consumers still compute
 * once total — then the badge/card/summary update with the exact
 * same values calculateDuePaymentCycles would have returned.
 * Finance and every money action keep calling the synchronous
 * function; nothing here writes or approximates money.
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
    const run = () => {
      if (cancelled) return;
      // A sibling consumer (or Finance) may have filled the cache
      // while this idle slot waited — adopt it instead of
      // recomputing.
      const hit = peekCachedDuePaymentCycles(students, groups, lessons, payments);
      setComputed(hit ?? calculateDuePaymentCycles(students, groups, lessons, payments));
    };
    const ric = (window as any).requestIdleCallback as
      | ((cb: () => void, opts?: { timeout: number }) => number) | undefined;
    let idleId: number | undefined;
    let timer: number | undefined;
    if (typeof ric === 'function') idleId = ric(run, { timeout: 800 });
    else timer = window.setTimeout(run, 50);
    return () => {
      cancelled = true;
      if (idleId !== undefined) (window as any).cancelIdleCallback?.(idleId);
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [cached, students, groups, lessons, payments]);

  return cached ?? computed;
}
