import { isPendingStatus } from "../utils/lessonUtils";
import { useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { sendSystemNotification, getNotificationPermission, requestNotificationPermission, instantLessonReminderNotificationId, getCairoNowParts } from '../services/notificationService';
import { parseTime } from '../utils/timeUtils';
import { normalizeDigits } from '../utils/phoneUtils';
import { getLessonsForDate } from '../utils/dailyLessonUtils';

export const useLessonReminders = () => {
  const {
    lessons, profile, notificationSettings,
    triggerLessonAlarm, activeAlarmLesson, snoozedLessonAlarmMap,
    language, _t, groups, groupWeeklySessions, getFullLessonsSnapshot, students
  } = useApp();

  // Cue4 (2026-12-25): latest inputs in a ref so the timers below
  // are created ONCE. The effect used to depend on lessons/profile/
  // settings identity, so every sync merge or edit tore down and
  // recreated the 3.5s initial timer + 30s interval — under steady
  // data churn the check kept resetting and could starve, and each
  // reset re-armed an "immediate-ish" check. Now data changes never
  // reset the timers and never trigger an immediate check; the next
  // regular tick (<=30s) reads the freshest inputs from the ref.
  const inputsRef = useRef<any>(null);
  inputsRef.current = {
    lessons, profile, notificationSettings,
    triggerLessonAlarm, activeAlarmLesson, snoozedLessonAlarmMap,
    language, _t, groups, groupWeeklySessions, getFullLessonsSnapshot, students,
  };

  const lastTriggeredLessonIdRef = useRef<string | null>(null);
  // Review20 #30: serialize checks — overlapping 30s ticks / effect
  // restarts used to both pass the sessionStorage check before either
  // wrote it, sending the same reminder twice.
  const checkInFlightRef = useRef(false);

  useEffect(() => {
    try {
      const checkReminders = async () => {
        if (checkInFlightRef.current) return;
        checkInFlightRef.current = true;
        try {
        const {
          lessons, profile, notificationSettings,
          language, groups, groupWeeklySessions, getFullLessonsSnapshot, students,
        } = inputsRef.current || {};
        if (!profile || !notificationSettings
          || (profile.enableLessonAlerts === false && profile.enableBrowserPush === false && !notificationSettings.masterEnabled)) return;
        // S8-29: respect the notification switches — this immediate
        // reminder used to fire even with master/lessonReminder off.
        const lessonReminderEnabled =
          notificationSettings.masterEnabled !== false &&
          notificationSettings.lessonReminder?.enabled !== false;
        if (typeof document !== 'undefined' && document.hidden) return;
        try {
          // R18-34: lesson wall times are Africa/Cairo, not the
          // device zone — a phone in another zone rang hours off.
          const { dateStr: todayStr, minutes: nowMins } = getCairoNowParts();
          const minutesBefore = notificationSettings.lessonReminderMinutesBefore ?? 15;

          // 1. All upcoming lessons starting soon (e.g. within minutesBefore)
          // S8-71: projected weekly lessons remind too, deleted never do.
          const todaysLessons = getLessonsForDate(
            todayStr,
            getFullLessonsSnapshot(),
            groups,
            groupWeeklySessions,
            // FIX165-A: archived/deleted student's unstarted 1:1 lesson
            // must not fire a reminder (student no longer exists).
            { defaultZoomLink: profile.defaultZoomLink, students: students || [] }
          );
          const upcomingLessons = todaysLessons.filter(l => {
            if (!l || l.deleted || !l.time || typeof l.time !== 'string') return false;
            if (l.date !== todayStr || l.status !== 'scheduled') return false;
            // R17-12: 12-hour/Arabic times ("5:00 PM") read as 05:00 /
            // NaN by the raw split parse, so no reminder ever fired.
            if (!/^\d/.test(normalizeDigits(l.time.trim()))) return false;
            const lMins = parseTime(l.time);
            const diff = lMins - nowMins;
            return diff >= 0 && diff <= minutesBefore;
          });

          for (const upcoming of lessonReminderEnabled ? upcomingLessons : []) {
            const notifKey = `rem_upcoming_${upcoming.id}_${todayStr}_${upcoming.time}`;
            const isNotified = sessionStorage.getItem(notifKey);

            // Send system/browser notification to pop up on device (Heads-up / Lockscreen / System Shade)
            if (!isNotified) {
              // Claim BEFORE any await. Pass4 learning #2: the claim is
              // released in `finally` unless the reminder was actually
              // sent — a throw from the permission/send calls used to
              // leak the claim and suppress this reminder all session.
              let sentOk = false;
              try { sessionStorage.setItem(notifKey, 'claim'); } catch {}
              try {
              let perm = await getNotificationPermission();
              if (perm !== 'granted' && perm !== 'denied') {
                const granted = await requestNotificationPermission();
                perm = granted ? 'granted' : 'denied';
              }
              if (perm === 'granted') {
                const displayName = upcoming.groupName || upcoming.studentName || upcoming.title || (language === 'ar' ? 'الحصة' : language === 'de' ? 'Lektion' : 'Lesson');
                const title = language === 'ar'
                  ? `⏰ تذكير بموعد الحصة: ${displayName}`
                  : language === 'de'
                  ? `⏰ Nächste Lektion in Kürze: ${displayName}`
                  : `⏰ Upcoming Lesson Reminder: ${displayName}`;
                const body = language === 'ar'
                  ? `تبدأ الساعة ${upcoming.time} (${upcoming.type === 'online' ? 'أونلاين' : 'حضوري'}).`
                  : language === 'de'
                  ? `Startet um ${upcoming.time} Uhr (${upcoming.type === 'online' ? 'Online' : 'Präsenz'}).`
                  : `Starts at ${upcoming.time} (${upcoming.type === 'online' ? 'Online' : 'Offline/In-person'}).`;

                const sent = await sendSystemNotification(
                  title,
                  body,
                  `upcoming-${upcoming.id}`,
                  // R18-34: own id — sharing the scheduled reminder's
                  // id consumed it, so it never rang at its own time.
                  { lessonId: upcoming.id, groupName: displayName, isAlarm: true, notificationId: instantLessonReminderNotificationId(upcoming.id) },
                  'LESSON_ALARM_ACTIONS'
                );
                if (sent) {
                  // Mark before the flag write: if that write throws,
                  // the claim stays and no duplicate reminder fires.
                  sentOk = true;
                  sessionStorage.setItem(notifKey, '1');
                }
              }
              } catch (err) {
                // One lesson's failure must not starve the others (or
                // the past-pending alert) on every later tick.
                console.warn('Lesson reminder failed:', err);
              } finally {
                if (!sentOk) {
                  try { sessionStorage.removeItem(notifKey); } catch {}
                }
              }
            }
          }

          // 2. Pending past lessons reminder (once a day)
          // R17-34: the master switch must silence this too — it only
          // gated the upcoming-lesson reminders above, so turning
          // notifications off still left the daily pending alert firing.
          const archivedStudentIds = new Set(
            (students || []).filter(st => st && (st.deleted || st.status === 'archived')).map(st => st.id)
          );
          const pastPending = notificationSettings.masterEnabled === false ? [] : lessons?.filter(
            l => l && !l.deleted && l.status !== 'cancelled' && l.date && l.date < todayStr && isPendingStatus(l.status)
              // FIX165-A: same phantom rule — an archived student's
              // unstarted 1:1 lesson is not a report owed.
              && !(l.studentId && archivedStudentIds.has(l.studentId)
                && (!l.groupId || l.groupId === 'quick_group')
                && (!l.report || (!l.report.attendanceStatus && !l.report.teacherNotes && !l.report.homeworkTitle && l.report.quizScore === undefined))
                && (!l.studentPayments || Object.keys(l.studentPayments).length === 0)
                && (!l.amountPaid || l.amountPaid === 0))
          ) || [];
          if (pastPending.length > 0) {
            const notifKey = `rem_past_pending_${todayStr}`;
            if (!sessionStorage.getItem(notifKey)) {
              // Same claim discipline as the lesson reminder above
              // (pass4 learning #2): release on throw / not sent.
              let sentOk = false;
              try { sessionStorage.setItem(notifKey, 'claim'); } catch {}
              try {
              const perm = await getNotificationPermission();
              if (perm === 'granted') {
                const sent = await sendSystemNotification(
                  language === 'ar' 
                    ? `⚠️ حصص سابقة معلقة تتطلب تقريراً` 
                    : language === 'de' 
                    ? `⚠️ Offene Lektionen erfordern Bericht` 
                    : `⚠️ Pending Past Lessons Require Report`,
                  language === 'ar' 
                    ? `لديك ${pastPending.length} حصص ماضية لا تزال معلقة بحاجة للإكمال أو التقرير.` 
                    : language === 'de' 
                    ? `Sie haben ${pastPending.length} vergangene Lektionen, die noch als ausstehend markiert sind.` 
                    : `You have ${pastPending.length} past lessons pending completion or report.`,
                  'past-pending'
                );
                if (sent) {
                  sentOk = true;
                  sessionStorage.setItem(notifKey, '1');
                }
              }
              } catch (err) {
                console.warn('Past-pending reminder failed:', err);
              } finally {
                if (!sentOk) {
                  try { sessionStorage.removeItem(notifKey); } catch {}
                }
              }
            }
          }
        } catch (err) {
          console.warn('Error checking reminders:', err);
        }
        } finally {
          checkInFlightRef.current = false;
        }
      };

      // Defer initial check slightly so startup animation & data hydration complete cleanly
      const initialTimer = setTimeout(() => {
        checkReminders();
      }, 3500);

      // Check every 30 seconds to catch exact reminder minutes reliably
      const interval = setInterval(checkReminders, 30 * 1000);

      return () => {
        clearTimeout(initialTimer);
        clearInterval(interval);
      };
    } catch (err) {
      console.warn('useLessonReminders effect error:', err);
    }
  // Timers once (Cue4): inputs come from inputsRef, never deps.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
};

