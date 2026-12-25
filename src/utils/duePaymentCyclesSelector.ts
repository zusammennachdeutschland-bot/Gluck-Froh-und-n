/**
 * D16 #13: shared dues selector — one calculateDuePaymentCycles
 * computation per render data snapshot, shared by every render
 * caller (dock, sidebar, finance view/dashboard/student-payments,
 * payment alerts, daily summary, Boody view) instead of each
 * recomputing the full engine 4x in one render.
 *
 * Single-entry identity cache: AppContext replaces these arrays on
 * every data change, so identity equality means "same snapshot".
 * The calendar date is part of the key (due-ness is date-gated).
 * Inputs are treated as immutable snapshots — a caller that mutates
 * an array/object in place must pass a new array, exactly as React
 * state updates already do. Non-render callers (portal publisher,
 * FIFO allocation, cleanup, MCP) keep calling the engine directly
 * with their own scoped inputs. Financial result is identical to
 * calculateDuePaymentCycles for the same inputs.
 */
import type { Group, Lesson, PaymentRecord, Student } from '../types';
import { calculateDuePaymentCycles, type DuePaymentCycle } from './paymentUtils';
import { formatLocalDate } from './timeUtils';

interface DueCyclesCacheEntry {
  students: Student[];
  groups: Group[];
  lessons: Lesson[];
  payments: PaymentRecord[];
  /** Lengths guard the one in-place mutation React state should never
   * do but a stray push would otherwise read stale dues forever. */
  lengths: [number, number, number, number];
  date: string;
  result: DuePaymentCycle[];
}

let cache: DueCyclesCacheEntry | null = null;

/**
 * Cache-only read (Cue1, 2026-12-25): the deferred render hook
 * (useDuePaymentCycles) paints with this and derives on idle on a
 * miss, instead of running the full engine inside the render commit.
 * Returns null on any miss — never computes. (The hook previously
 * imported this name from paymentUtils, where it never existed, so
 * the hook was broken/unusable and every render caller computed
 * synchronously through the selector.)
 */
export function peekCachedDuePaymentCycles(
  students: Student[],
  groups: Group[],
  lessons: Lesson[],
  payments: PaymentRecord[]
): DuePaymentCycle[] | null {
  if (
    cache
    && cache.students === students
    && cache.groups === groups
    && cache.lessons === lessons
    && cache.payments === payments
    && cache.lengths[0] === students.length
    && cache.lengths[1] === groups.length
    && cache.lengths[2] === lessons.length
    && cache.lengths[3] === payments.length
    && cache.date === formatLocalDate()
  ) {
    return cache.result;
  }
  return null;
}

export function selectDuePaymentCycles(
  students: Student[],
  groups: Group[],
  lessons: Lesson[],
  payments: PaymentRecord[]
): DuePaymentCycle[] {
  const hit = peekCachedDuePaymentCycles(students, groups, lessons, payments);
  if (hit) return hit;
  const result = calculateDuePaymentCycles(students, groups, lessons, payments);
  cache = {
    students, groups, lessons, payments,
    lengths: [students.length, groups.length, lessons.length, payments.length],
    date: formatLocalDate(),
    result,
  };
  return result;
}
