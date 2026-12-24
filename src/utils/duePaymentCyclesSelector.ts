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
  date: string;
  result: DuePaymentCycle[];
}

let cache: DueCyclesCacheEntry | null = null;

export function selectDuePaymentCycles(
  students: Student[],
  groups: Group[],
  lessons: Lesson[],
  payments: PaymentRecord[]
): DuePaymentCycle[] {
  const date = formatLocalDate();
  if (
    cache
    && cache.students === students
    && cache.groups === groups
    && cache.lessons === lessons
    && cache.payments === payments
    && cache.date === date
  ) {
    return cache.result;
  }
  const result = calculateDuePaymentCycles(students, groups, lessons, payments);
  cache = { students, groups, lessons, payments, date, result };
  return result;
}

/** Gate: never compute dues while the consumer is closed. */
export function gatedDueCycles<T>(isOpen: boolean, compute: () => T[]): T[] {
  return isOpen ? compute() : [];
}
