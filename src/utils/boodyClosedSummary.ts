/**
 * Boody closed summary (hang 2026-12-24, Cue/Instinct/Manus hold):
 * the floating badge, today's briefing line and the background
 * alerts must stay correct while the chat is CLOSED, but the heavy
 * buildAssistantSnapshot (student profiles, rosters, sets, finance…)
 * must not run until Boody is opened / asked / executing.
 *
 * This is the lightweight half: canonical due cycles through the
 * identity-cached selector (shared with dock/finance, so usually a
 * cache hit), plus cheap lesson/todo/homework/recordings filters in
 * exactly the shape deriveInsights / proactiveBriefing /
 * boodyBackgroundCheck read. It never fabricates a zero: dues come
 * from the selector for the current inputs, and the view keeps the
 * previous summary (marked stale) until the idle refresh lands.
 */
import { selectDuePaymentCycles } from './duePaymentCyclesSelector';

const live = (x: any) => !!x && typeof x === 'object' && !x.deletedAt;
const archived = (x: any) => !!x && (x.archived === true || x.status === 'archived');
const arr = (v: any): any[] => (Array.isArray(v) ? v.filter(live) : []);

const WEEKDAYS_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const addDays = (date: string, n: number): string => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const weekdayAr = (date: string): string =>
  WEEKDAYS_AR[new Date(`${date}T12:00:00Z`).getUTCDay()] || '';

/** Canonical due totals, same filter buildAssistantSnapshot applies. */
export function dueTotalsFromCycles(cycles: any[]): { count: number; total: number; biggest: any } {
  const canon = (Array.isArray(cycles) ? cycles : [])
    .filter((c: any) => c && c.status === 'due' && (c.amountDue || 0) > 0);
  return {
    count: canon.length,
    total: canon.reduce((a: number, c: any) => a + (c.amountDue || 0), 0),
    biggest: [...canon].sort((a: any, b: any) => b.amountDue - a.amountDue)
      .slice(0, 1)
      .map((c: any) => ({ student: c.studentName, group: c.groupName, remaining: c.amountDue }))[0] || null,
  };
}

export function buildBoodyClosedSummary(app: any, today: string): any {
  const students = arr(app?.students);
  const groups = arr(app?.groups);
  const lessons = arr(app?.lessons);
  const payments = arr(app?.payments);

  // Pass the ORIGINAL array references to the selector: its cache is
  // keyed by identity and shared with Dock/Finance — filtered copies
  // would miss the cache and evict theirs, forcing recomputes.
  // A selector throw propagates: the refresher keeps the previous
  // summary marked stale instead of fabricating zero dues.
  const raw = (v: any): any[] => (Array.isArray(v) ? v : []);
  const cycles: any[] = selectDuePaymentCycles(
    raw(app?.students), raw(app?.groups), raw(app?.lessons), raw(app?.payments));
  const dueTotals = dueTotalsFromCycles(cycles);
  const canonDue = cycles.filter((c: any) => c && c.status === 'due' && (c.amountDue || 0) > 0);

  const groupName = new Map(groups.map((g: any) => [g.id, g.name]));
  const archivedGroupIds = new Set(groups.filter(archived).map((g: any) => g.id));
  const archivedStudentIds = new Set(students.filter(archived).map((s: any) => s.id));
  const visible = (l: any) =>
    !archivedGroupIds.has(l.groupId) && !(l.studentId && archivedStudentIds.has(l.studentId));
  const byWhen = (a: any, b: any) => `${a.date} ${a.time || ''}`.localeCompare(`${b.date} ${b.time || ''}`);
  const lessonView = (l: any) => ({
    id: l.id, group: l.groupName || groupName.get(l.groupId) || '', groupId: l.groupId,
    studentId: l.studentId, date: l.date, time: l.time, weekday: weekdayAr(l.date),
    duration: l.durationMinutes ?? l.duration, status: l.status, type: l.type,
    report: !!l.report,
  });
  const upcomingLessons = lessons
    .filter((l: any) => l.date >= today && l.status !== 'cancelled' && visible(l))
    .sort(byWhen).slice(0, 60).map(lessonView);
  const recentLessons = lessons
    .filter((l: any) => l.date < today && visible(l))
    .sort((a: any, b: any) => byWhen(b, a)).slice(0, 40).map(lessonView);

  // Recordings missing, mirroring buildAssistantSnapshot's rule AND
  // its window/order (slice A 2026-12-25): the snapshot takes the 40
  // most recent past lessons (any status) first, THEN filters to
  // completed online ones. Filtering completed first here counted
  // older lessons the open snapshot never sees, so the closed badge
  // disagreed with the opened briefing.
  const hasRec = (l: any) => !!(l.report?.recordingLink || l.recordingLink || l.report?.grainMeta || l.grainMeta);
  const recLessons = lessons
    .filter((l: any) => l.date < today && visible(l))
    .sort((a: any, b: any) => byWhen(b, a)).slice(0, 40)
    .filter((l: any) => l.status === 'completed'
      && (!['offline', 'in_person', 'in-person'].includes(l.type) || l.zoomLink || l.report?.recordingLink || l.recordingLink));
  const missingRec = recLessons.filter((l: any) => !hasRec(l));

  // Cheap student profiles so deriveInsights' frequent-absence line
  // (and studentsWithDue) work while closed too — studentProfiles
  // used to be [], so the absent line silently vanished closed and
  // reappeared on open. Absence counts mirror the snapshot's
  // attendance read; dueRemaining comes from the canonical cycles.
  const absentByStudent = new Map<string, number>();
  for (const l of lessons) {
    const marked = l.report?.studentAttendance || l.attendance;
    if (!marked || typeof marked !== 'object') continue;
    for (const [sid, v] of Object.entries(marked)) {
      const status = typeof v === 'string' ? v : (v as any)?.status;
      if (status === 'absent') absentByStudent.set(sid, (absentByStudent.get(sid) || 0) + 1);
    }
  }
  const dueByStudent = new Map<string, number>();
  for (const c of canonDue) {
    if (c.studentId) dueByStudent.set(c.studentId, (dueByStudent.get(c.studentId) || 0) + (c.amountDue || 0));
  }
  const studentProfiles = students
    .filter((st: any) => !archived(st)).slice(0, 60)
    .map((st: any) => ({
      name: st.nameAr || st.name,
      dueRemaining: dueByStudent.get(st.id) || 0,
      attendance: { absent: absentByStudent.get(st.id) || 0 },
    }));

  return {
    today,
    tomorrow: addDays(today, 1),
    todayWeekday: weekdayAr(today),
    weekAhead: Array.from({ length: 7 }, (_, i) => {
      const date = addDays(today, i);
      return { date, weekday: weekdayAr(date) };
    }),
    dueTotals,
    duePayments: canonDue.slice(0, 40).map((c: any) => ({
      id: c.id, studentId: c.studentId, student: c.studentName, group: c.groupName,
      due: c.amountDue, paid: c.amountPaid, remaining: c.amountDue, status: c.status,
    })),
    upcomingLessons,
    recentLessons,
    todos: arr(app?.todos)
      .filter((t: any) => !t.completed)
      .sort((a: any, b: any) => String(a.dueDate || '9999').localeCompare(String(b.dueDate || '9999')))
      .slice(0, 30)
      .map((t: any) => ({ id: t.id, text: t.text, dueDate: t.dueDate, overdue: !!t.dueDate && t.dueDate < today })),
    homework: arr(app?.homeworkAssignments)
      .filter((h: any) => h.isActive !== false && h.status !== 'closed')
      .slice(0, 30)
      .map((h: any) => ({ id: h.id, title: h.title, group: h.groupName, dueDate: h.dueDate || h.deadline })),
    recordings: {
      recentCompleted: recLessons.length,
      withRecording: recLessons.length - missingRec.length,
      missing: missingRec.slice(0, 8).map((l: any) => `${l.groupName || groupName.get(l.groupId) || ''} ${l.date}`),
    },
    notificationsUnread: arr(app?.notifications).filter((n: any) => !n.read).length,
    students: students.map((s: any) => ({
      id: s.id, name: s.nameAr || s.name, nameEn: s.nameEn || s.name, archived: archived(s),
    })),
    groups: groups.map((g: any) => ({ id: g.id, name: g.name, archived: archived(g) })),
    studentProfiles,
    financeTransactions: [],
  };
}

/**
 * Idle refresher for the closed summary (hang5 hold, Manus): while
 * stale, the previous summary stays on screen WITH a visible
 * updating indicator (the view mirrors isStale into state); one
 * coalesced idle run rebuilds it, capped by maxWait so repeated
 * changes cannot starve it, and a failed build retries on backoff
 * instead of waiting for the next change. Callers that must judge fresh
 * data (background check) pass onDone and are deferred until the
 * refresh lands — never dropped, never run on stale data.
 * The scheduler is injectable so the lifecycle is testable without
 * a DOM: mark stale -> old value + stale flag -> idle -> new value.
 */
export type IdleScheduler = (run: () => void) => () => void;

export const defaultIdleScheduler: IdleScheduler = (run) => {
  const ric = (globalThis as any).requestIdleCallback;
  if (typeof ric === 'function') {
    const id = ric.call(globalThis, run, { timeout: 2000 });
    return () => { try { (globalThis as any).cancelIdleCallback?.(id); } catch { /* noop */ } };
  }
  const id = setTimeout(run, 300);
  return () => clearTimeout(id);
};

export interface ClosedSummaryRefresher {
  markStale: (onDone?: () => void, key?: string) => void;
  setStale: (stale: boolean) => void;
  cancel: () => void;
  isStale: () => boolean;
}

export type TimerScheduler = (run: () => void, ms: number) => () => void;

const defaultTimerScheduler: TimerScheduler = (run, ms) => {
  const id = setTimeout(run, ms);
  return () => clearTimeout(id);
};

export function createClosedSummaryRefresher<T>(opts: {
  build: () => T | null;
  onValue: (value: T) => void;
  schedule?: IdleScheduler;
  /** Hard cap on staleness: if the idle slot has not fired within
   *  this long (busy main thread, repeated changes), run anyway. */
  maxWaitMs?: number;
  /** First failure-retry delay; doubles per consecutive failure. */
  retryBaseMs?: number;
  retryMaxMs?: number;
  setTimer?: TimerScheduler;
}): ClosedSummaryRefresher {
  const maxWaitMs = opts.maxWaitMs ?? 2000;
  const retryBaseMs = opts.retryBaseMs ?? 1000;
  const retryMaxMs = opts.retryMaxMs ?? 30000;
  const setTimer = opts.setTimer || defaultTimerScheduler;
  let stale = false;
  let failures = 0;
  // One pending run at a time, token-guarded: whichever of the idle
  // slot / maxWait timer / retry timer fires first wins, the others
  // are cancelled and a late fire is a no-op.
  let pendingToken = 0;
  let cancelPending: (() => void) | null = null;
  let pendingKind: 'idle' | 'retry' | null = null;
  const doneCallbacks = new Map<string, () => void>();
  let anonSeq = 0;

  const clearPending = () => {
    if (cancelPending) cancelPending();
    cancelPending = null;
    pendingKind = null;
  };

  const run = (token: number) => {
    if (token !== pendingToken) return; // superseded / already fired
    pendingToken += 1;
    clearPending();
    if (stale) {
      let value: T | null = null;
      try { value = opts.build(); } catch { value = null; }
      if (value != null) {
        stale = false;
        failures = 0;
        opts.onValue(value);
      } else {
        // Build failed: stay stale, KEEP the deferred callbacks
        // queued (keyed, so re-registering replaces, never piles
        // up), and retry on a backoff timer (slice A 2026-12-25).
        // Before this, a failed build waited for the NEXT data
        // change — with none, the badge stayed stale-marked forever
        // and deferred background checks never ran. Running the
        // callbacks here instead would make runBgCheck reschedule
        // idle in a loop, so they still wait for a real success.
        failures += 1;
        const delay = Math.min(retryBaseMs * 2 ** (failures - 1), retryMaxMs);
        const retryToken = ++pendingToken;
        pendingKind = 'retry';
        cancelPending = setTimer(() => run(retryToken), delay);
        return;
      }
    }
    const callbacks = [...doneCallbacks.values()];
    doneCallbacks.clear();
    callbacks.forEach((cb) => { try { cb(); } catch { /* caller guards */ } });
  };

  const scheduleRun = () => {
    const token = ++pendingToken;
    pendingKind = 'idle';
    const cancelIdle = (opts.schedule || defaultIdleScheduler)(() => run(token));
    // maxWait (slice A 2026-12-25): repeated markStale calls used to
    // cancel + reschedule the idle slot every change, so a steady
    // stream of changes could starve the refresh indefinitely (and
    // the setTimeout fallback has no idle timeout at all). Now the
    // first schedule wins and this timer caps the wait.
    const cancelMaxWait = maxWaitMs > 0
      ? setTimer(() => run(token), maxWaitMs)
      : () => {};
    cancelPending = () => { cancelIdle(); cancelMaxWait(); };
  };

  return {
    markStale(onDone, key) {
      stale = true;
      if (onDone) doneCallbacks.set(key || `anon-${++anonSeq}`, onDone);
      if (pendingKind === 'idle') return; // first schedule wins (maxWait caps it)
      if (pendingKind === 'retry') clearPending(); // new data: retry now, not after backoff
      scheduleRun();
    },
    setStale(value) { stale = value; },
    cancel() {
      pendingToken += 1;
      clearPending();
      failures = 0;
      // Deferred callbacks are dropped on cancel (open/unmount):
      // the open path judges the snapshot, so nothing is owed.
      doneCallbacks.clear();
    },
    isStale: () => stale,
  };
}
