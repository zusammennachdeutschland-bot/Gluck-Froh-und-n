import { isPendingStatus } from "../utils/lessonUtils";
import { useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { sendSystemNotification, getNotificationPermission, requestNotificationPermission, lessonReminderNotificationId } from '../services/notificationService';
import { formatLocalDate } from '../utils/timeUtils';
import { getLessonsForDate } from '../utils/dailyLessonUtils';

export const useLessonReminders = () => {
  const {
    lessons, profile, notificationSettings,
    triggerLessonAlarm, activeAlarmLesson, snoozedLessonAlarmMap,
    language, _t, groups, groupWeeklySessions, getFullLessonsSnapshot
  } = useApp();

  const lastTriggeredLessonIdRef = useRef<string | null>(null);

  useEffect(() => {
    try {
      if (!profile || (profile.enableLessonAlerts === false && profile.enableBrowserPush === false && !notificationSettings.masterEnabled)) return;
      // S8-29: respect the notification switches — this immediate
      // reminder used to fire even with master/lessonReminder off.
      const lessonReminderEnabled =
        notificationSettings.masterEnabled !== false &&
        notificationSettings.lessonReminder?.enabled !== false;

      const checkReminders = async () => {
        if (typeof document !== 'undefined' && document.hidden) return;
        try {
          const now = new Date();
          const todayStr = formatLocalDate(now);
          const nowMins = now.getHours() * 60 + now.getMinutes();
          const minutesBefore = notificationSettings.lessonReminderMinutesBefore ?? 15;

          // 1. All upcoming lessons starting soon (e.g. within minutesBefore)
          // S8-71: projected weekly lessons remind too, deleted never do.
          const todaysLessons = getLessonsForDate(
            todayStr,
            getFullLessonsSnapshot(),
            groups,
            groupWeeklySessions,
            { defaultZoomLink: profile.defaultZoomLink }
          );
          const upcomingLessons = todaysLessons.filter(l => {
            if (!l || l.deleted || !l.time || typeof l.time !== 'string') return false;
            if (l.date !== todayStr || l.status !== 'scheduled') return false;
            const parts = l.time.split(':').map(n => parseInt(n, 10));
            if (parts.length < 2 || isNaN(parts[0]) || isNaN(parts[1])) return false;
            const lMins = parts[0] * 60 + parts[1];
            const diff = lMins - nowMins;
            return diff >= 0 && diff <= minutesBefore;
          });

          for (const upcoming of lessonReminderEnabled ? upcomingLessons : []) {
            const notifKey = `rem_upcoming_${upcoming.id}_${todayStr}`;
            const isNotified = sessionStorage.getItem(notifKey);

            // Send system/browser notification to pop up on device (Heads-up / Lockscreen / System Shade)
            if (!isNotified) {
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
                  // S8-29: same id as the scheduled T-15 reminder, so
                  // this catch-up replaces it instead of duplicating.
                  { lessonId: upcoming.id, groupName: displayName, isAlarm: true, notificationId: lessonReminderNotificationId(upcoming.id) },
                  'LESSON_ALARM_ACTIONS'
                );
                if (sent) {
                  sessionStorage.setItem(notifKey, '1');
                }
              }
            }
          }

          // 2. Pending past lessons reminder (once a day)
          const pastPending = lessons?.filter(
            l => l && !l.deleted && l.status !== 'cancelled' && l.date && l.date < todayStr && isPendingStatus(l.status)
          ) || [];
          if (pastPending.length > 0) {
            const notifKey = `rem_past_pending_${todayStr}`;
            if (!sessionStorage.getItem(notifKey)) {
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
                  sessionStorage.setItem(notifKey, '1');
                }
              }
            }
          }
        } catch (err) {
          console.warn('Error checking reminders:', err);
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
  }, [lessons, profile, notificationSettings, triggerLessonAlarm, activeAlarmLesson, snoozedLessonAlarmMap, language, groups, groupWeeklySessions, getFullLessonsSnapshot]);
};

