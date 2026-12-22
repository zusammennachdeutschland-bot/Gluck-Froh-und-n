import { isPendingStatus } from "../utils/lessonUtils";
import { useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { sendSystemNotification, getNotificationPermission, requestNotificationPermission, instantLessonReminderNotificationId, getCairoNowParts } from '../services/notificationService';
import { parseTime, isValidTimeString } from '../utils/timeUtils';
import { getLessonsForDate } from '../utils/dailyLessonUtils';
// R38: مجدولة/قادمة lessons never reminded, مكالمة/فيديو labelled
// حضوري, ملغاة/تم الإلغاء past lessons rang as pending, and a
// string-flag archived student ('نعم'/1) still reminded.
const normRemTok = (v: unknown): string => {
  const t = typeof v === 'string' ? v.normalize('NFKC').trim().toLowerCase().replace(/[\u064B-\u0652\u0670\u0640\u200B-\u200F\uFEFF]/g, '').replace(/[\s-]+/g, '_').replace(/[.!؟?،,؛;:]+$/u, '').replace(/ة/g, 'ه').replace(/ى/g, 'ي') : ''; // R39 folding
  return ({ 'geplant': 'scheduled', 'المجدوله': 'scheduled', 'abgesagt': 'cancelled', 'ausgefallen': 'cancelled', 'stattgefunden': 'completed', 'abgeschlossen': 'completed', 'المكتمله': 'completed', /* R40 */ 'مجدولة': 'scheduled', 'مجدوله': 'scheduled', 'مجدول': 'scheduled', 'قادمة': 'scheduled', 'قادمه': 'scheduled', 'مقررة': 'scheduled', upcoming: 'scheduled', 'ملغاة': 'cancelled', 'ملغاه': 'cancelled', 'اتلغت': 'cancelled', 'تم_الإلغاء': 'cancelled', 'إلغاء': 'cancelled', 'ألغيت': 'cancelled', canceled: 'cancelled', 'مكتملة': 'completed', 'مكتمله': 'completed', 'اكتملت': 'completed', 'انتهت': 'completed', 'خلصت': 'completed', 'مؤرشف': 'archived', 'مؤرشفة': 'archived', 'مؤرشفه': 'archived', 'أونلاين': 'online', 'اونلاين': 'online', 'اون_لاين': 'online', 'مكالمة': 'online', 'مكالمه': 'online', 'فيديو': 'online', 'زوم': 'online', zoom: 'online', video: 'online', 'عن_بعد': 'online', 'حضوري': 'offline', 'حضورية': 'offline', 'محجوزة': 'scheduled', 'محجوزه': 'scheduled', 'محددة': 'scheduled', 'محدده': 'scheduled', 'مخططة': 'scheduled', booked: 'scheduled', planned: 'scheduled', 'لغيت': 'cancelled', 'لغيتها': 'cancelled', 'ألغيتها': 'cancelled', 'اتكنسلت': 'cancelled', 'كنسلت': 'cancelled', 'ملغيه': 'cancelled', 'الملغية': 'cancelled', 'تم_إلغاؤها': 'cancelled', 'خلصنا': 'completed', 'خلصنا_الحصه': 'completed', 'الحصه_خلصت': 'completed', 'منتهيه': 'completed', 'على_الزوم': 'online', 'عن_طريق_الزوم': 'online', teams: 'online', 'تيمز': 'online', skype: 'online', 'مكالمه_صوتيه': 'online', 'في_السنتر': 'offline', 'بالسنتر': 'offline', 'حضوريه': 'offline', 'مقرره': 'scheduled', 'مخططه': 'scheduled' } as Record<string, string>)[t] || t; // R39
};
const flagOn = (v: unknown): boolean => v === true || v === 1 || ['true','yes','on','y','1','نعم','ايوه','أيوه'].includes(String(v ?? '').trim().toLowerCase());

export const useLessonReminders = () => {
  const {
    lessons, profile, notificationSettings,
    triggerLessonAlarm, activeAlarmLesson, snoozedLessonAlarmMap,
    language, _t, groups, groupWeeklySessions, getFullLessonsSnapshot, students
  } = useApp();

  const lastTriggeredLessonIdRef = useRef<string | null>(null);
  // Review20 #30: serialize checks — overlapping 30s ticks / effect
  // restarts used to both pass the sessionStorage check before either
  // wrote it, sending the same reminder twice.
  const checkInFlightRef = useRef(false);
  // Team24: sessionStorage can be blocked/full (SecurityError /
  // QuotaExceededError). The bare getItem below threw into the outer
  // catch and aborted the whole reminder tick — every 30s, forever —
  // and a failed claim write would refire the same reminder each
  // tick. In-memory claim set is the fallback dedupe for the session.
  const memoryClaimedRef = useRef<Set<string>>(new Set());
  const readClaim = (key: string): string | null => {
    if (memoryClaimedRef.current.has(key)) return '1';
    try { return sessionStorage.getItem(key); } catch { return null; }
  };
  const writeClaim = (key: string, value: string): void => {
    const claims = memoryClaimedRef.current;
    claims.add(key);
    if (claims.size > 500) claims.delete(claims.values().next().value as string);
    try { sessionStorage.setItem(key, value); } catch { /* memory claim above still dedupes */ }
  };
  const releaseClaim = (key: string): void => {
    memoryClaimedRef.current.delete(key);
    try { sessionStorage.removeItem(key); } catch { /* already released in memory */ }
  };

  useEffect(() => {
    try {
      if (!profile || (profile.enableLessonAlerts === false && profile.enableBrowserPush === false && !notificationSettings.masterEnabled)) return;
      // S8-29: respect the notification switches — this immediate
      // reminder used to fire even with master/lessonReminder off.
      const lessonReminderEnabled =
        notificationSettings.masterEnabled !== false &&
        notificationSettings.lessonReminder?.enabled !== false;

      const checkReminders = async () => {
        if (checkInFlightRef.current) return;
        checkInFlightRef.current = true;
        try {
        if (typeof document !== 'undefined' && document.hidden) return;
        try {
          // R18-34: lesson wall times are Africa/Cairo, not the
          // device zone — a phone in another zone rang hours off.
          const { dateStr: todayStr, minutes: nowMins } = getCairoNowParts();
          // Team37: corrupt minutesBefore (negative/huge from sync or
          // restore) silenced the instant reminder or fired it hours
          // early; clamp to the settings UI range 1..720.
          const rawMinutesBefore = notificationSettings.lessonReminderMinutesBefore;
          const minutesBefore = Number.isFinite(rawMinutesBefore)
            ? Math.min(720, Math.max(1, Math.round(rawMinutesBefore))) : 15;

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
          // Team37: a lesson just after midnight reminded late —
          // at 23:55 only today's lessons were scanned, so a 00:10
          // lesson's 15-minute reminder never fired at 23:55.
          const tomorrowStr = (() => {
            const [y, m, d] = todayStr.split('-').map(Number);
            return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
          })();
          const scanLessons = nowMins + minutesBefore >= 1440
            ? [...todaysLessons, ...getLessonsForDate(
                tomorrowStr, getFullLessonsSnapshot(), groups,
                groupWeeklySessions,
                { defaultZoomLink: profile.defaultZoomLink, students: students || [] }
              )]
            : todaysLessons;
          const upcomingLessons = scanLessons.filter(l => {
            if (!l || l.deleted || !l.time || typeof l.time !== 'string') return false;
            if ((l.date !== todayStr && l.date !== tomorrowStr) || normRemTok(l.status) !== 'scheduled') return false;
            // R17-12: 12-hour/Arabic times ("5:00 PM") read as 05:00 /
            // NaN by the raw split parse, so no reminder ever fired.
            // Team37: corrupt "25:99" clamped to 23:59 and rang then.
            if (!isValidTimeString(l.time.trim())) return false;
            const lMins = parseTime(l.time) + (l.date === tomorrowStr ? 1440 : 0);
            const diff = lMins - nowMins;
            return diff >= 0 && diff <= minutesBefore;
          });

          for (const upcoming of lessonReminderEnabled ? upcomingLessons : []) {
            const notifKey = `rem_upcoming_${upcoming.id}_${upcoming.date}_${upcoming.time}`;
            const isNotified = readClaim(notifKey);

            // Send system/browser notification to pop up on device (Heads-up / Lockscreen / System Shade)
            if (!isNotified) {
              // Claim BEFORE any await. Pass4 learning #2: the claim is
              // released in `finally` unless the reminder was actually
              // sent — a throw from the permission/send calls used to
              // leak the claim and suppress this reminder all session.
              let sentOk = false;
              writeClaim(notifKey, 'claim');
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
                  ? `تبدأ الساعة ${upcoming.time} (${normRemTok(upcoming.type) === 'online' ? 'أونلاين' : 'حضوري'}).`
                  : language === 'de'
                  ? `Startet um ${upcoming.time} Uhr (${normRemTok(upcoming.type) === 'online' ? 'Online' : 'Präsenz'}).`
                  : `Starts at ${upcoming.time} (${normRemTok(upcoming.type) === 'online' ? 'Online' : 'Offline/In-person'}).`;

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
                  writeClaim(notifKey, '1');
                }
              }
              } catch (err) {
                // One lesson's failure must not starve the others (or
                // the past-pending alert) on every later tick.
                console.warn('Lesson reminder failed:', err);
              } finally {
                if (!sentOk) {
                  releaseClaim(notifKey);
                }
              }
            }
          }

          // 2. Pending past lessons reminder (once a day)
          // R17-34: the master switch must silence this too — it only
          // gated the upcoming-lesson reminders above, so turning
          // notifications off still left the daily pending alert firing.
          const archivedStudentIds = new Set(
            (students || []).filter(st => st && (flagOn(st.deleted) || normRemTok(st.status) === 'archived' || flagOn((st as any).archived))).map(st => st.id)
          );
          // Team37: non-urgent past-pending alert rang at any hour
          // the app was open (03:00 included). Quiet hours 21:30–
          // 06:30 Cairo (Abdo's proactive window); no claim is
          // written, so it surfaces in the morning instead.
          const inQuietHours = nowMins < 390 || nowMins >= 1290;
          const pastPending = inQuietHours ? [] : notificationSettings.masterEnabled === false ? [] : lessons?.filter(
            l => l && !flagOn(l.deleted) && normRemTok(l.status) !== 'cancelled' && normRemTok(l.status) !== 'completed' && l.date && l.date < todayStr && isPendingStatus(normRemTok(l.status) as any)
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
            if (!readClaim(notifKey)) {
              // Same claim discipline as the lesson reminder above
              // (pass4 learning #2): release on throw / not sent.
              let sentOk = false;
              writeClaim(notifKey, 'claim');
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
                  writeClaim(notifKey, '1');
                }
              }
              } catch (err) {
                console.warn('Past-pending reminder failed:', err);
              } finally {
                if (!sentOk) {
                  releaseClaim(notifKey);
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
  }, [lessons, profile, notificationSettings, triggerLessonAlarm, activeAlarmLesson, snoozedLessonAlarmMap, language, groups, groupWeeklySessions, getFullLessonsSnapshot, students]);
};

