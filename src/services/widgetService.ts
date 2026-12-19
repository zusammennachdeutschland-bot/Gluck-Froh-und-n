import { Preferences as CapacitorPreferences } from '@capacitor/preferences';
import { registerPlugin } from '@capacitor/core';
import { Lesson, Student, PaymentRecord, TodoItem, Group, TeacherProfile, FinanceInstallment, FinanceRecurring } from '../types';
import { formatLocalDate, parseTime, formatTime, formatTimeDisplay, parseLocalDate } from '../utils/timeUtils';
import { calculateDuePaymentCycles } from '../utils/paymentUtils';
import { calculateOverallAttendance } from '../utils/lessonUtils';
import { buildWhatsAppUrl, formatWhatsAppPhone } from '../utils/phoneUtils';
import { isPhantomLesson } from '../utils/scheduleUtils';
import { clearPrayerWidgetData } from './worship/adhanNative';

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

/** Chronological compare that honours 12-hour/Arabic stored times. */
const byDateTime = (a: Lesson, b: Lesson) =>
  a.date.localeCompare(b.date) || parseTime(a.time || '') - parseTime(b.time || '');

/**
 * Helper to calculate today's revenue from genuinely paid payment records.
 */
const getTodayRevenue = (payments: PaymentRecord[]): number => {
  const todayStr = formatLocalDate();
  const paidOnly = payments.filter(p => p.status === 'paid');
  const dailyPayments = paidOnly.filter(p => {
    const d = p.paidDate || p.dueDate;
    return d && d.startsWith(todayStr);
  });
  return dailyPayments.reduce((sum, p) => sum + (p.amountPaid || 0), 0);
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

  const friStr = formatLocalDate(friday);
  const thuStr = formatLocalDate(thursday);

  const paidOnly = payments.filter(p => p.status === 'paid');
  const weeklyPayments = paidOnly.filter(p => {
    const d = p.paidDate || p.dueDate;
    if (!d) return false;
    const dateOnly = d.substring(0, 10);
    return dateOnly >= friStr && dateOnly <= thuStr;
  });
  return weeklyPayments.reduce((sum, p) => sum + (p.amountPaid || 0), 0);
};

/**
 * Helper to calculate current month's revenue from genuinely paid payment records.
 */
const getMonthlyRevenue = (payments: PaymentRecord[]): number => {
  const now = new Date();
  const currentMonthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const paidOnly = payments.filter(p => p.status === 'paid');
  const monthlyPayments = paidOnly.filter(p => {
    const d = p.paidDate || p.dueDate;
    return d && d.startsWith(currentMonthPrefix);
  });
  return monthlyPayments.reduce((sum, p) => sum + (p.amountPaid || 0), 0);
};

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
      .filter(l => l.date === todayStr && !l.deleted && l.status !== 'cancelled' && !isPhantomLesson(l, students, groups))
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
    const collectableCycles = dueCycles.filter(c => (Number(c.amountDue) || 0) > 0); // Review20 money P1
    const overdueCount = new Set(collectableCycles.map(c => c.studentId).filter(Boolean)).size || collectableCycles.length;

    const totalOutstanding = dueCycles.reduce((sum, item) => {
      return sum + Math.max(0, item.amountDue || 0);
    }, 0);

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
    .filter(t => t && !t.completed && !t.deleted)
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
      .filter(l => l.date >= todayStr && l.status === 'scheduled' && !l.deleted && !isPhantomLesson(l, students, groups))
      .map(l => {
        const start = parseLocalDate(l.date);
        start.setMinutes(parseTime(l.time || '00:00'), 0, 0);
        return { l, endAt: start.getTime() + (l.durationMinutes || 60) * 60 * 1000 };
      })
      .filter(({ endAt }) => endAt > now.getTime())
      .sort((a, b) => byDateTime(a.l, b.l))
      .slice(0, WIDGET_UPCOMING_STORED_MAX)
      .map(({ l, endAt }) => ({
        id: l.id,
        time: formatTime12h(l.time),
        date: l.date,
        endAt,
        title: l.title || l.groupName || l.studentName || 'Lektion',
        studentCount: l.groupId ? students.filter(s => s.groupId === l.groupId && !s.deleted && s.status !== 'archived').length : 1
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
      .filter(l => l.date === todayStr && !l.deleted && l.status !== 'cancelled' && !isPhantomLesson(l, students, groups))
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
        const student = students.find(s => s.id === l.studentId);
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
        const groupStudents = students.filter(s => s.groupId === l.groupId && !s.deleted && s.status !== 'archived');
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
  const byDateTime = (a: Lesson, b: Lesson) =>
    a.date.localeCompare(b.date) || parseTime(a.time || '') - parseTime(b.time || '');
  const inWindow = (Array.isArray(lessons) ? lessons : [])
    .filter((l) => l && l.date >= startStr && l.date <= endStr && !l.deleted && l.status !== 'cancelled')
    .sort(byDateTime);
  if (inWindow.length <= maxEntries) return inWindow;
  const upcoming = inWindow.filter((l) => l.date >= todayStr);
  const past = inWindow.filter((l) => l.date < todayStr);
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
        rawTime: formatTime(parseTime(l.time || '')),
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
    // 1. Due Installments
    const activeInstallments = financeInstallments.filter(i => !i.deleted && i.status !== 'completed');
    const dueInstallmentsCount = activeInstallments.length;
    const dueInstallmentsTotal = activeInstallments.reduce((sum, i) => {
      const remaining = typeof i.remainingAmount === 'number'
        ? i.remainingAmount
        : Math.max(0, (i.originalAmount || 0) - ((i.paidInstallments || 0) * (i.installmentAmount || 0) + (i.downPayment || 0)));
      return sum + remaining;
    }, 0);

    // 2. Due Recurring
    const activeRecurring = financeRecurring.filter(r => !r.deleted && r.isActive !== false);
    const dueRecurringCount = activeRecurring.length;
    const dueRecurringTotal = activeRecurring.reduce((sum, r) => sum + (r.amount || 0), 0);

    // 3. Due Students
    const dueCycles = calculateDuePaymentCycles(students, groups, lessons, payments);
    const collectableCycles = dueCycles.filter(c => (Number(c.amountDue) || 0) > 0); // Review20 money P1
    const dueStudentsCount = new Set(collectableCycles.map(c => c.studentId).filter(Boolean)).size || collectableCycles.length;
    const dueStudentsTotal = dueCycles.reduce((sum, item) => {
      return sum + Math.max(0, item.amountDue || 0);
    }, 0);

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
  (Array.isArray(students) ? students : []).filter(
    (s) => s && !s.deleted && s.status !== 'archived'
  ).length;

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
    const todayLessons = lessons.filter(l => l.date === todayStr && !l.deleted && l.status !== 'cancelled' && !isPhantomLesson(l, students, groups));

    const monthlyRev = getMonthlyRevenue(payments);
    const attendanceRate = getAttendanceRate(lessons, students);
    const dueCycles = calculateDuePaymentCycles(students, groups, lessons, payments);
    const collectableCycles = dueCycles.filter(c => (Number(c.amountDue) || 0) > 0); // Review20 money P1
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
