import { Preferences as CapacitorPreferences } from '@capacitor/preferences';
import { lookupWidgetToken } from '../shared/statusTokenSynonymsD'; // bundle D: shared packed token table
import { registerPlugin } from '@capacitor/core';
import { Lesson, Student, PaymentRecord, TodoItem, Group, TeacherProfile, FinanceInstallment, FinanceRecurring } from '../types';
import { formatLocalDate, formatTime, formatTimeDisplay, parseLocalDate, normalizeDateToISO, parseTimeForSort, parseHumanNumber } from '../utils/timeUtils';
// R34: Arabic/variant tokens + gone spellings + human money —
// مجدولة lessons got no reminder, ملغاة counted in the summary,
// مؤرشف students nagged for payment, deleted:'false' hid live rows.
const tok34 = (v: unknown): string => {
  const t = String(v ?? '').normalize('NFKC').trim().toLowerCase().replace(/[\u064B-\u0652\u0670\u0640\u200B-\u200F\uFEFF]/g, '').replace(/[\s-]+/g, '_').replace(/^[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+/u, '').replace(/[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+$/u, '').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
  return lookupWidgetToken(t) || t;
};
const trimId34 = (v: unknown): string => typeof v === 'string' ? v.trim()
  : (typeof v === 'number' && Number.isFinite(v) ? String(v) : '');
const money34 = (v: unknown): number => { const n = parseHumanNumber(v); return Number.isFinite(n) ? n : 0; };
const trueFlag34 = (v: unknown): boolean => v === true || v === 1
  || (typeof v === 'string' && ['true', 'yes', 'on', 'y', '1', 'نعم'].includes(v.trim().toLowerCase()));
import { calculateDuePaymentCycles } from '../utils/paymentUtils';
import { summarizeDueCyclesForBanner } from '../utils/moneyUi20261215';
import { calculateOverallAttendance, isGoneLessonRow, isGoneEntityRow } from '../utils/lessonUtils'; // R34
import { buildWhatsAppUrl, formatWhatsAppPhone } from '../utils/phoneUtils';
import { isPhantomLesson } from '../utils/scheduleUtils';
import { clearPrayerWidgetData } from './worship/adhanNative';
import { resolveInstallmentRemainingAmount, isFinanceRecurringActive, financeRecurringType, isFinanceRecurringEnded, computeStudentPaymentGains } from './financeService';

export interface WidgetManagerPlugin {
  updateWidget(): Promise<void>;
}

const WidgetManager = registerPlugin<WidgetManagerPlugin>('WidgetManager');

/**
 * R15-33: widget writes are generation-guarded and serialized.
 * clearAllWidgetData bumps the generation BEFORE removing keys; a
 * sync that started before the wipe/logout has its writes either
 * already queued ahead of the removes (so they are removed) or
 * refused by the generation check inside the queue — an in-flight
 * sync can no longer restore names/phones/finances after the wipe.
 * All sub-syncs enqueue their Preferences.set synchronously (no
 * await before it), so capturing the generation at enqueue time is
 * capturing it at sync start. Keep it that way: an await before a
 * set would need the generation captured at function entry.
 */
let widgetSyncGeneration = 0;
let widgetOpChain: Promise<void> = Promise.resolve();
function enqueueWidgetOp(op: () => Promise<void>): Promise<void> {
  const run = widgetOpChain.then(op, op);
  widgetOpChain = run.catch(() => {});
  return run;
}
const Preferences = {
  set(options: { key: string; value: string }): Promise<void> {
    const generationAtEnqueue = widgetSyncGeneration;
    return enqueueWidgetOp(async () => {
      if (generationAtEnqueue !== widgetSyncGeneration) return;
      await CapacitorPreferences.set(options);
    });
  },
  remove(options: { key: string }): Promise<void> {
    return enqueueWidgetOp(async () => {
      await CapacitorPreferences.remove(options);
    });
  }
};
export function __getWidgetSyncGenerationForTests(): number {
  return widgetSyncGeneration;
}

/**
 * M16: every SharedPreferences key the widget sync writes. Children's
 * names and raw parent phone numbers live here in plain XML — the native
 * widgets read them directly, so they cannot be encrypted away — which
 * makes CLEARING them on wipe/sign-out the fix: clearAllData and the
 * device wipe must remove every one of these keys, or the PII survives
 * the danger-zone wipe and sign-out.
 */
export const WIDGET_PREFERENCE_KEYS = [
  'widget_today_lessons',
  'widget_active_session',
  'widget_payments_due',
  'widget_todos',
  'widget_revenue',
  'widget_mini_dashboard',
  'widget_upcoming_lessons',
  'widget_contact_reminders',
  'widget_all_schedule_lessons',
  'widget_finance_details',
  'worship_widget_data'
] as const;

/**
 * Removes every widget SharedPreferences key (M16). Best-effort per key:
 * one failing remove must not leave the rest behind.
 */
export const clearAllWidgetData = async (): Promise<void> => {
  // R15-33: bump FIRST — any sync write enqueued from now on with
  // pre-wipe data is refused; writes already queued run before
  // these removes on the serialized chain and are wiped by them.
  widgetSyncGeneration++;
  await Promise.all(
    WIDGET_PREFERENCE_KEYS.map(async (key) => {
      try {
        await Preferences.remove({ key });
      } catch (e) {
        console.warn(`Clear widget key ${key} failed`, e);
      }
    })
  );
  // Review21: the prayer widget reads worship_widget_data from
  // DEVICE-PROTECTED prefs (WorshipPlugin.prefs, directBootAware),
  // not the Capacitor CE store removed above — the wipe left the
  // next prayer/city rendered on the home screen. Clear the DE
  // copy through the native bridge too (it also refreshes).
  await clearPrayerWidgetData();
  // R14-19: refresh the home-screen widgets NOW — clearing the keys
  // alone left names/finances rendered until the next periodic update.
  try {
    await WidgetManager.updateWidget();
  } catch { /* web / older APK: nothing to refresh */ }
};

// R17-32: a stored 12-hour time ("3:00 PM") used to come out mangled
// ("3:00 PM AM" — evening flipped to AM) and Arabic numerals passed
// through raw. Go through parseTime like every other display path.
export const formatTime12h = (timeStr: string) => {
  if (!timeStr) return '';
  return formatTimeDisplay(timeStr, 'en');
};

/** Chronological compare that honours 12-hour/Arabic stored times.
 * Review23 round5: raw date text sorted a variant "21.12.2026"
 * before November ISO rows, and parseTime clamped a corrupt
 * "25:00" to 23:00 (after every real evening lesson). */
const byDateTime = (a: Lesson, b: Lesson) =>
  (normalizeDateToISO(a.date || '') || a.date || '').localeCompare(normalizeDateToISO(b.date || '') || b.date || '')
  || parseTimeForSort(a.time || '') - parseTimeForSort(b.time || '');

/**
 * Helper to calculate today's revenue from genuinely paid payment records.
 */
const getTodayRevenue = (payments: PaymentRecord[]): number => {
  // Review23 round5: raw prefix + raw sum diverged from Finance —
  // a variant paidDate ("21.12.2026") missed, a partial collection
  // on a due record missed, Infinity/string amountPaid poisoned or
  // concatenated, duplicate rows double-counted. One gains rule.
  return computeStudentPaymentGains(payments || [], formatLocalDate()).dailyTotal;
};

/**
 * Helper to calculate current week's revenue (Friday to Thursday) from genuinely paid payment records.
 */
const getWeeklyRevenue = (payments: PaymentRecord[]): number => {
  const now = new Date();
  const day = now.getDay(); // 0 = Sun, 1 = Mon, ..., 5 = Fri, 6 = Sat
  const daysSinceFriday = (day + 2) % 7;

  const friday = new Date(now);
  friday.setDate(now.getDate() - daysSinceFriday);
  friday.setHours(0, 0, 0, 0);

  const thursday = new Date(friday);
  thursday.setDate(friday.getDate() + 6);
  thursday.setHours(23, 59, 59, 999);

  const thuStr = formatLocalDate(thursday);
  // Review23 round5: same divergence as today's revenue (variant
  // dates missed, partials missed, Infinity/string poisoned,
  // duplicates doubled). Gains' weekly window ending Thursday IS
  // Friday..Thursday, so delegate with Thursday as "today".
  void friday;
  return computeStudentPaymentGains(payments || [], thuStr).weeklyTotal;
};

/**
 * Helper to calculate current month's revenue from genuinely paid payment records.
 */
const getMonthlyRevenue = (payments: PaymentRecord[]): number =>
  // Review23 round5: delegate to the one gains rule (see today).
  computeStudentPaymentGains(payments || [], formatLocalDate()).monthlyTotal;

/**
 * Helper to calculate attendance percentage from completed lessons and attendance reports.
 */
const getAttendanceRate = (lessons: Lesson[], students: Student[]): number => {
  const { presentCount, lateCount, absentCount } = calculateOverallAttendance(lessons, students);
  const total = presentCount + lateCount + absentCount;
  if (total === 0) return 0;
  return Math.round(((presentCount + lateCount) / total) * 100);
};

/**
 * 1. Sync Today's Lessons to SharedPreferences ('widget_today_lessons')
 */
export const syncTodayLessonsToWidget = async (lessons: Lesson[], students: Student[] = [], groups: Group[] = []) => {
  try {
    const todayStr = formatLocalDate();
    const todaysLessons = lessons
      // CROSS165-X1: phantom lessons never reach the home widget.
      // Review23 round5: a variant stored date never matched today.
      .filter(l => normalizeDateToISO(l.date || '') === todayStr && !isGoneLessonRow(l) && tok34(l.status) !== 'cancelled' && !isPhantomLesson(l, students, groups)) // R34
      .sort(byDateTime)
      .map(l => ({
        id: l.id,
        // S8-33: date stamp lets the native widget drop yesterday's
        // lessons on its periodic update without the app opening.
        date: todayStr,
        time: formatTime12h(l.time),
        title: l.title || l.studentName || l.groupName || 'Lesson',
        status: l.status
      }));

    await Preferences.set({
      key: 'widget_today_lessons',
      value: JSON.stringify(todaysLessons)
    });
  } catch (e) {
    console.warn('Sync Today Lessons failed', e);
  }
};

/**
 * 3. Sync Active Live Lesson state ('widget_active_session')
 */
export const syncActiveSessionToWidget = async (activeSession: {
  id: string;
  groupName: string;
  startTime: number;
  attendanceCount: number;
} | null) => {
  try {
    await Preferences.set({
      key: 'widget_active_session',
      value: JSON.stringify(activeSession ? {
        isActive: true,
        ...activeSession
      } : { isActive: false })
    });
  } catch (e) {
    console.warn('Sync Active Session failed', e);
  }
};

/**
 * 4. Sync Overdue Payments ('widget_payments_due')
 */
export const syncPaymentsDueToWidget = async (
  students: Student[],
  groups: Group[] = [],
  lessons: Lesson[] = [],
  payments: PaymentRecord[] = []
) => {
  try {
    const dueCycles = calculateDuePaymentCycles(students, groups, lessons, payments);
    const collectableCycles = dueCycles.filter(c => money34(c.amountDue) > 0); // R34 Arabic/boolean money
    const overdueCount = new Set(collectableCycles.map(c => c.studentId).filter(Boolean)).size || collectableCycles.length;

    // Review23 round9: raw sum double-counted partially-overlapping
    // pending cycles (and duplicate rows) vs the Finance banner,
    // which prorates by fresh lessons and dedupes by id.
    const totalOutstanding = summarizeDueCyclesForBanner(dueCycles).total;

    await Preferences.set({
      key: 'widget_payments_due',
      value: JSON.stringify({
        overdueCount,
        totalOutstanding
      })
    });
  } catch (e) {
    console.warn('Sync Payments Due failed', e);
  }
};

/**
 * 5. Sync To-Do Tasks ('widget_todos')
 */
/**
 * R16-30: only open tasks belong in the widget. Completed/deleted
 * todos used to stay listed forever, and tapping one did nothing
 * (the deep-link handler rightly refuses to re-complete a done task).
 */
export const selectWidgetTodos = (todos: TodoItem[]): { id: string; text: string }[] =>
  (Array.isArray(todos) ? todos : [])
    .filter(t => t && !trueFlag34(t.completed) && !isGoneEntityRow(t)) // R34 completed:'false' open
    .map(t => ({ id: t.id, text: t.text }));

export const syncTodosToWidget = async (todos: TodoItem[]) => {
  try {
    const items = selectWidgetTodos(todos);
    await Preferences.set({
      key: 'widget_todos',
      value: JSON.stringify(items)
    });
  } catch (e) {
    console.warn('Sync Todos failed', e);
  }
};

/**
 * 6. Sync Revenue & Monthly Goal ('widget_revenue')
 */
export const syncRevenueToWidget = async (payments: PaymentRecord[], profile?: TeacherProfile) => {
  try {
    const todayRevenue = getTodayRevenue(payments);
    const weeklyRevenue = getWeeklyRevenue(payments);
    const monthlyRevenue = getMonthlyRevenue(payments);

    await Preferences.set({
      key: 'widget_revenue',
      value: JSON.stringify({
        today: todayRevenue,
        week: weeklyRevenue,
        month: monthlyRevenue,
        goal: profile?.monthlyIncomeGoal || 0,
        weeklyGoal: profile?.weeklyIncomeGoal || 0
      })
    });
  } catch (e) {
    console.warn('Sync Revenue failed', e);
  }
};

/**
 * 7. Sync Mini Dashboard stats ('widget_mini_dashboard')
 */
export const syncMiniDashboardToWidget = async (
  lessonsCountToday: number,
  totalStudents: number,
  attendanceRate: number,
  monthlyRev: number,
  overdueCount: number
) => {
  try {
    await Preferences.set({
      key: 'widget_mini_dashboard',
      value: JSON.stringify({
        lessonsToday: lessonsCountToday,
        totalStudents,
        attendanceRate,
        monthlyRev,
        overdueCount
      })
    });
  } catch (e) {
    console.warn('Sync Mini Dashboard failed', e);
  }
};

/**
 * 8. Sync Upcoming Lessons ('widget_upcoming_lessons')
 */
// R17-31: store a deeper bench than the widget displays. The old
// slice(0, 5) kept today's already-ended lessons crowding out
// tomorrow, and once those five passed without the app opening the
// widget went empty despite future lessons existing. The native
// factory drops entries whose endAt has passed and shows the first
// few survivors, so the bench refills itself between app opens.
export const WIDGET_UPCOMING_STORED_MAX = 30;

export const syncUpcomingLessonsToWidget = async (lessons: Lesson[], students: Student[], now: Date = new Date(), groups: Group[] = []) => {
  try {
    const todayStr = formatLocalDate(now);
    const upcoming = lessons
      // Review23 round5: variant stored dates never reached the
      // widget; a corrupt time clamped to 23:00 kept a finished
      // lesson "upcoming" all evening; Infinity/negative durations
      // made endAt Infinity/past. Same rules as overlap/booked.
      .filter(l => (normalizeDateToISO(l.date || '') || '') >= todayStr && normalizeDateToISO(l.date || '') && tok34(l.status) === 'scheduled' && !isGoneLessonRow(l) && !isPhantomLesson(l, students, groups)) // R34 مجدولة
      .map(l => {
        const start = parseLocalDate(normalizeDateToISO(l.date || '') || l.date);
        start.setMinutes(parseTimeForSort(l.time || ''), 0, 0);
        const durRaw = money34(l.durationMinutes) || 60; // R34 Arabic/boolean duration
        const dur = Number.isFinite(durRaw) && durRaw > 0 ? Math.min(720, durRaw) : 60;
        return { l, endAt: start.getTime() + dur * 60 * 1000 };
      })
      .filter(({ endAt }) => endAt > now.getTime())
      .sort((a, b) => byDateTime(a.l, b.l))
      .slice(0, WIDGET_UPCOMING_STORED_MAX)
      .map(({ l, endAt }) => ({
        id: l.id,
        time: formatTime12h(l.time),
        date: normalizeDateToISO(l.date || '') || l.date,
        endAt,
        title: l.title || l.groupName || l.studentName || 'Lektion',
        studentCount: l.groupId ? students.filter(s => trimId34(s.groupId) === trimId34(l.groupId) && !isGoneEntityRow(s)).length : 1 // R34
      }));

    await Preferences.set({
      key: 'widget_upcoming_lessons',
      value: JSON.stringify(upcoming)
    });
  } catch (e) {
    console.warn('Sync Upcoming Lessons failed', e);
  }
};

/**
 * 9. Sync Contact & Reminders ('widget_contact_reminders')
 */
export const syncContactRemindersToWidget = async (
  lessons: Lesson[],
  students: Student[],
  groups: Group[] = []
) => {
  try {
    const todayStr = formatLocalDate();
    const todayLessons = lessons
      .filter(l => normalizeDateToISO(l.date || '') === todayStr && !isGoneLessonRow(l) && tok34(l.status) !== 'cancelled' && !isPhantomLesson(l, students, groups)) // R34
      .sort(byDateTime);

    const contactItems: Array<{
      id: string;
      date: string;
      studentId: string;
      studentName: string;
      groupName: string;
      time: string;
      phone: string;
      whatsappUrl: string;
    }> = [];

    todayLessons.forEach(l => {
      const formattedTime = formatTime12h(l.time);
      if (l.studentId) {
        const student = students.find(s => trimId34(s.id) === trimId34(l.studentId)); // R34 padded
        // Review23 round10: archived/deleted = does not exist — no
        // contact reminder even when today's lesson already completed
        // (phantom filter only drops unstarted scheduled lessons).
        if (student && isGoneEntityRow(student)) return; // R34
        const rawPhone = student?.studentPhone || student?.phone || student?.parentPhone || '';
        const whatsappUrl = rawPhone ? buildWhatsAppUrl(rawPhone, `مرحباً، أذكرك بحصتك اليوم في الساعة ${formattedTime}`) : '';
        contactItems.push({
          id: l.id,
          date: todayStr,
          studentId: l.studentId,
          studentName: student?.name || l.studentName || 'طالب',
          groupName: l.groupName || '',
          time: formattedTime,
          phone: rawPhone,
          whatsappUrl
        });
      } else if (l.groupId) {
        const group = groups.find(g => g.id === l.groupId);
        // CROSS165-X1: archived students get no contact reminder.
        const groupStudents = students.filter(s => trimId34(s.groupId) === trimId34(l.groupId) && !isGoneEntityRow(s)); // R34
        if (groupStudents.length > 0) {
          groupStudents.forEach(s => {
            const rawPhone = s.studentPhone || s.phone || s.parentPhone || '';
            const whatsappUrl = rawPhone ? buildWhatsAppUrl(rawPhone, `مرحباً ${s.name}، أذكرك بحصة ${group?.name || 'المجموعة'} اليوم في الساعة ${formattedTime}`) : '';
            contactItems.push({
              id: l.id,
              date: todayStr,
              studentId: s.id,
              studentName: s.name,
              groupName: group?.name || l.groupName || 'مجموعة',
              time: formattedTime,
              phone: rawPhone,
              whatsappUrl
            });
          });
        } else {
          contactItems.push({
            id: l.id,
            date: todayStr,
            studentId: '',
            studentName: group?.name || l.groupName || 'مجموعة',
            groupName: '',
            time: formattedTime,
            phone: '',
            whatsappUrl: ''
          });
        }
      }
    });

    await Preferences.set({
      key: 'widget_contact_reminders',
      value: JSON.stringify(contactItems)
    });
  } catch (e) {
    console.warn('Sync Contact Reminders failed', e);
  }
};

/**
 * N40: the interactive-schedule sync is bounded — every other widget sync
 * filters or slices, but this one serialized the entire lesson history
 * into one SharedPreferences value. Window: today ± 60 days (the
 * active-lesson window), capped at 300 entries, sorted chronologically
 * by date/time.
 */
export const WIDGET_SCHEDULE_WINDOW_DAYS = 60;
export const WIDGET_SCHEDULE_MAX_ENTRIES = 300;

/**
 * R16-10: choose which in-window lessons fit the cap. Sorting the
 * whole ±60d window ascending and slicing kept the 300 OLDEST —
 * with a busy schedule the future (the part the widget exists for)
 * was truncated away entirely. Today/future lessons win the slots
 * first (nearest first); any remaining slots fill with the most
 * recent past lessons. Result stays chronological for display.
 */
export const selectWidgetScheduleLessons = (
  lessons: Lesson[],
  startStr: string,
  endStr: string,
  todayStr: string,
  maxEntries: number = WIDGET_SCHEDULE_MAX_ENTRIES
): Lesson[] => {
  // R19-21: chronological, not textual — "10:00 AM" < "3:00 PM"
  // as strings is false ("1" < "3" puts 3 PM first), so the cap
  // kept/dropped the wrong lessons. parseTime honours 12h/Arabic.
  // Review23 round5: variant stored dates fell out of the window /
  // sorted textually (see the module-level byDateTime).
  const isoOf = (l: Lesson) => normalizeDateToISO(l?.date || '') || '';
  const startIso = normalizeDateToISO(startStr) || startStr;
  const endIso = normalizeDateToISO(endStr) || endStr;
  const todayIso = normalizeDateToISO(todayStr) || todayStr;
  const inWindow = (Array.isArray(lessons) ? lessons : [])
    .filter((l) => l && isoOf(l) >= startIso && isoOf(l) <= endIso && isoOf(l) && !isGoneLessonRow(l) && tok34(l.status) !== 'cancelled') // R34
    .sort(byDateTime);
  if (inWindow.length <= maxEntries) return inWindow;
  const upcoming = inWindow.filter((l) => isoOf(l) >= todayIso);
  const past = inWindow.filter((l) => isoOf(l) < todayIso);
  const keptUpcoming = upcoming.slice(0, maxEntries);
  const keptPast = past.slice(Math.max(0, past.length - (maxEntries - keptUpcoming.length)));
  return [...keptPast, ...keptUpcoming].sort(byDateTime);
};

/**
 * 10. Sync Interactive Full Schedule ('widget_all_schedule_lessons')
 */
export const syncInteractiveScheduleToWidget = async (
  lessons: Lesson[],
  groups: Group[] = [],
  students: Student[] = []
) => {
  try {
    const today = new Date();
    const start = new Date(today);
    start.setDate(start.getDate() - WIDGET_SCHEDULE_WINDOW_DAYS);
    const end = new Date(today);
    end.setDate(end.getDate() + WIDGET_SCHEDULE_WINDOW_DAYS);
    const startStr = formatLocalDate(start);
    const endStr = formatLocalDate(end);
    // selectWidgetScheduleLessons applies the deleted/cancelled filter
    // and, when truncating, keeps upcoming lessons instead of the
    // oldest ones in the window.
    const scheduleItems = selectWidgetScheduleLessons(
      lessons.filter(l => !isPhantomLesson(l, students, groups)), startStr, endStr, formatLocalDate(today)
    ).map(l => {
      let details = l.notes || l.grade || '';
      if (!details) {
        if (l.groupId) {
          const g = groups.find(grp => grp.id === l.groupId);
          details = g ? `${g.grade || ''} (${g.name})` : (l.groupName || '');
        } else if (l.studentId) {
          const s = students.find(stu => stu.id === l.studentId);
          details = s?.grade || 'حصة خاصة';
        }
      }
      return {
        id: l.id,
        date: l.date,
        time: formatTime12h(l.time),
        // R19-21: canonical 24h sort key — the native widget sorted
        // rawTime as text, so 12h times ordered wrong on device.
        rawTime: formatTime(parseTimeForSort(l.time || '')), // Review23 round5: corrupt time sorted at clamped 23:00
        title: l.title || l.studentName || l.groupName || 'حصة',
        status: l.status,
        details: details.trim()
      };
    });

    await Preferences.set({
      key: 'widget_all_schedule_lessons',
      value: JSON.stringify(scheduleItems)
    });
  } catch (e) {
    console.warn('Sync Interactive Schedule failed', e);
  }
};

/**
 * 11. Sync Installments & Recurring & Due Payments ('widget_finance_details')
 */
export const syncFinanceTrackerToWidget = async (
  students: Student[],
  groups: Group[] = [],
  lessons: Lesson[] = [],
  payments: PaymentRecord[] = [],
  financeInstallments: FinanceInstallment[] = [],
  financeRecurring: FinanceRecurring[] = []
) => {
  try {
    // 1. Due Installments — Team14: remaining debt decides, not the
    // stored status (a completed plan edited up hid its debt), and
    // the shared resolver clamps stale/negative remainders.
    const activeInstallments = financeInstallments.filter(
      i => !isGoneEntityRow(i) && resolveInstallmentRemainingAmount(i) > 0 // R34
    );
    const dueInstallmentsCount = activeInstallments.length;
    const dueInstallmentsTotal = activeInstallments.reduce(
      (sum, i) => sum + resolveInstallmentRemainingAmount(i), 0
    );

    // 2. Due Recurring — Team14: expense bills only (income counted
    // as money due), ended bills excluded, amounts coerced.
    const activeRecurring = financeRecurring.filter(
      r => isFinanceRecurringActive(r) && financeRecurringType(r) === 'expense' && !isFinanceRecurringEnded(r)
    );
    const dueRecurringCount = activeRecurring.length;
    const dueRecurringTotal = activeRecurring.reduce((sum, r) => sum + Math.max(0, money34(r.amount)), 0); // R34 Arabic/boolean

    // 3. Due Students
    const dueCycles = calculateDuePaymentCycles(students, groups, lessons, payments);
    const collectableCycles = dueCycles.filter(c => money34(c.amountDue) > 0); // R34 Arabic/boolean money
    const dueStudentsCount = new Set(collectableCycles.map(c => c.studentId).filter(Boolean)).size || collectableCycles.length;
    const dueStudentsTotal = summarizeDueCyclesForBanner(dueCycles).total; // Review23 round9: banner rule, not raw sum

    await Preferences.set({
      key: 'widget_finance_details',
      value: JSON.stringify({
        dueInstallmentsCount,
        dueInstallmentsTotal,
        dueRecurringCount,
        dueRecurringTotal,
        dueStudentsCount,
        dueStudentsTotal
      })
    });
  } catch (e) {
    console.warn('Sync Finance Tracker failed', e);
  }
};

/** R18-36: mini-dashboard total counts ACTIVE students only —
 * archived/deleted students inflated the home-screen total. */
export const countActiveStudentsForWidget = (students: Student[]): number =>
  new Set((Array.isArray(students) ? students : [])
    .filter((s) => s && !isGoneEntityRow(s)) // R34
    .map((s) => trimId34(s.id) || s)).size; // R34 padded dup

/**
 * Master Sync All Widgets & Trigger Native Android Refresh Broadcast
 */
export const syncAllWidgetsToNative = async (data: {
  lessons: Lesson[];
  students: Student[];
  payments: PaymentRecord[];
  todos: TodoItem[];
  groups?: Group[];
  profile?: TeacherProfile;
  activeSession?: { id: string; groupName: string; startTime: number; attendanceCount: number } | null;
  financeInstallments?: FinanceInstallment[];
  financeRecurring?: FinanceRecurring[];
}) => {
  try {
    const {
      lessons,
      students,
      payments,
      todos,
      groups = [],
      profile,
      activeSession,
      financeInstallments = [],
      financeRecurring = []
    } = data;
    const todayStr = formatLocalDate();
    const todayLessons = lessons.filter(l => normalizeDateToISO(l.date || '') === todayStr && !isGoneLessonRow(l) && tok34(l.status) !== 'cancelled' && !isPhantomLesson(l, students, groups)) // R34;

    const monthlyRev = getMonthlyRevenue(payments);
    const attendanceRate = getAttendanceRate(lessons, students);
    const dueCycles = calculateDuePaymentCycles(students, groups, lessons, payments);
    const collectableCycles = dueCycles.filter(c => money34(c.amountDue) > 0); // R34 Arabic/boolean money
    const overdueCount = new Set(collectableCycles.map(c => c.studentId).filter(Boolean)).size || collectableCycles.length;

    await Promise.all([
      syncTodayLessonsToWidget(lessons, students, groups),
      syncActiveSessionToWidget(activeSession || null),
      syncPaymentsDueToWidget(students, groups, lessons, payments),
      syncTodosToWidget(todos),
      syncRevenueToWidget(payments, profile),
      syncMiniDashboardToWidget(todayLessons.length, countActiveStudentsForWidget(students), attendanceRate, monthlyRev, overdueCount),
      syncUpcomingLessonsToWidget(lessons, students, new Date(), groups),
      syncContactRemindersToWidget(lessons, students, groups),
      syncInteractiveScheduleToWidget(lessons, groups, students),
      syncFinanceTrackerToWidget(students, groups, lessons, payments, financeInstallments, financeRecurring)
    ]);

    // Trigger native Android widget broadcast update
    if (WidgetManager && WidgetManager.updateWidget) {
      await WidgetManager.updateWidget().catch(() => {});
    }
    // (A wipe during the sync already refreshed the widgets after
    // clearing; this refresh only re-renders whatever keys remain.)
  } catch (error) {
    console.warn('Failed master widget sync:', error);
  }
};
