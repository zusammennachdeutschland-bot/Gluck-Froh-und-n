import React, { useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { useDuePaymentCycles } from '../hooks/useDuePaymentCycles';
import { computeStudentPaymentGains } from '../services/financeService';
import { useLocalDateKey } from '../utils/dailyLessonUtils';
import { getDashboardTodaySummary } from '../utils/dashboardStatsUtils';
import { useSyncedHomeworkData } from '../hooks/useSyncedHomeworkData';
import { buildSmartDailySummaryHomeworkInsights } from '../utils/lessonHomeworkLinkUtils';
import { parseHumanNumber, parseTime, isValidTimeString } from '../utils/timeUtils';

import {
  Sparkles,
  Clock,
  Users,
  BookOpen,
  AlertCircle,
  Wallet,
  ChevronDown,
  ChevronUp,
  FileText,
  CheckCircle2,
  ClipboardCheck
} from 'lucide-react';

// Review23 round26: grouped/Arabic-digit dues are real money,
// boolean/missing amountDue is 0 (never a late-payment notice),
// padded student ids are one student.
export function countLatePaymentStudents(dueCycles: any[]): number {
  const ids = new Set<string>();
  for (const c of dueCycles || []) {
    const due = parseHumanNumber(c?.amountDue);
    const id = typeof c?.studentId === 'string' ? c.studentId.trim() : '';
    if (id && Number.isFinite(due) && due > 0) ids.add(id);
  }
  return ids.size;
}

export const SmartDailySummaryWidget: React.FC = () => {
  const { lessons, getFullLessonsSnapshot, students, groups, groupWeeklySessions, payments, profile, language, t, _t, dismissedDashboardLessonIds = [] } = useApp();
  const { assignments: syncedAssignments, submissions: syncedSubmissions, currentOwnerUid } = useSyncedHomeworkData();
  const [isAlertsExpanded, setIsAlertsExpanded] = useState(false);

  const todayStr = useLocalDateKey(0);
  // Hang hunt 2026-12-24: dues derive on idle, not in the
  // navigation commit (useDuePaymentCycles).
  const dueCycles = useDuePaymentCycles(students, groups, lessons, payments);

  const summary = useMemo(() => {
    // Single source of truth shared identically with Header
    // (dashboardStatsUtils.getDashboardTodaySummary): active lessons exclude
    // cancelled and dismissed ones; students count respects biweekly weeks
    // and is 0 on a lesson-free day (no roster fallback).
    const todaySummary = getDashboardTodaySummary({
      todayStr,
      lessons: getFullLessonsSnapshot(),
      groups,
      groupWeeklySessions,
      students,
      dismissedDashboardLessonIds,
    });

    const todaysLessons = todaySummary.activeLessons;
    const todaysLessonsCount = todaySummary.lessonsCount;
    const todaysStudentsCount = todaySummary.studentsCount;

    // Revenue collected today — canonical gains (excludes deleted/
    // exemption/refund, includes partials + payment-history entries).
    const collectedToday = computeStudentPaymentGains(payments, todayStr).dailyTotal;

    // Overdue students count (dueCycles from useDuePaymentCycles)
    // Review23 round9: 0-amount (unpriced) cycles are not late
    // payment; a missing studentId is not a student either.
    const lateStudentsCount = countLatePaymentStudents(dueCycles);

    // Verified reports & Online Homework insights
    const hwInsights = buildSmartDailySummaryHomeworkInsights({
      todayStr,
      todaysLessons,
      allLessons: lessons,
      students,
      groups,
      assignments: syncedAssignments,
      submissions: syncedSubmissions,
      currentOwnerUid
    });

    // First lesson time today
    const firstLessonTime = todaySummary.firstLessonTime;

    const formatTime12h = (timeStr: string) => {
      if (!timeStr || typeof timeStr !== 'string' || !isValidTimeString(timeStr)) return timeStr || '';
      const mins = parseTime(timeStr);
      let h = Math.floor(mins / 60);
      const m = String(mins % 60).padStart(2, '0');
      if (language === 'ar') {
        const period = h >= 12 ? 'مساءً' : 'صباحاً';
        h = h % 12 || 12;
        return `${h}:${m} ${period}`;
      } else if (language === 'de') {
        return `${String(h).padStart(2, '0')}:${m} Uhr`;
      } else {
        const period = h >= 12 ? 'PM' : 'AM';
        h = h % 12 || 12;
        return `${h}:${m} ${period}`;
      }
    };

    const currency = profile.currency || (t('auto_egp'));

    let text = '';
    if (todaysLessonsCount === 0) {
      if (lateStudentsCount > 0) {
        if (language === 'ar') {
          text = `لا توجد حصص مجدولة لليوم. يوجد ${lateStudentsCount} طلاب متأخرون في الدفع.`;
        } else if (language === 'de') {
          text = `Keine Stunden für heute geplant. Es gibt ${lateStudentsCount} Schüler mit überfälligen Zahlungen.`;
        } else {
          text = `No lessons scheduled for today. There are ${lateStudentsCount} student(s) with overdue payments.`;
        }
      } else {
        text = t('smart_summary_no_lessons_regular');
      }
    } else {
      let lateText = '';
      if (lateStudentsCount > 0) {
        if (language === 'ar') lateText = `يوجد ${lateStudentsCount} طلاب متأخرون في الدفع.`;
        else if (language === 'de') lateText = `Es gibt ${lateStudentsCount} Schüler mit überfälligen Zahlungen.`;
        else lateText = `There are ${lateStudentsCount} student(s) with overdue payments.`;
      } else {
        if (language === 'ar') lateText = 'جميع الدفوعات منتظمة.';
        else if (language === 'de') lateText = 'Alle Zahlungen sind pünktlich.';
        else lateText = 'All payments are up to date.';
      }

      let firstText = '';
      if (firstLessonTime) {
        if (language === 'ar') firstText = `أول حصة تبدأ الساعة ${formatTime12h(firstLessonTime)}.`;
        else if (language === 'de') firstText = `Die erste Stunde beginnt um ${formatTime12h(firstLessonTime)}.`;
        else firstText = `First lesson starts at ${formatTime12h(firstLessonTime)}.`;
      }

      if (language === 'ar') {
        text = `لديك اليوم ${todaysLessonsCount} حصص، و ${todaysStudentsCount} طالبًا. تم تحصيل ${collectedToday.toLocaleString('en-US')} ${currency} اليوم. ${lateText} ${firstText}`;
      } else if (language === 'de') {
        text = `Sie haben heute ${todaysLessonsCount} Stunde(n) und ${todaysStudentsCount} Schüler. Heute eingenommen: ${collectedToday.toLocaleString('en-US')} ${currency}. ${lateText} ${firstText}`;
      } else {
        text = `You have ${todaysLessonsCount} lesson(s) today with ${todaysStudentsCount} student(s). Collected today: ${collectedToday.toLocaleString('en-US')} ${currency}. ${lateText} ${firstText}`;
      }
    }

    return {
      todaysLessonsCount,
      todaysStudentsCount,
      collectedToday,
      lateStudentsCount,
      firstLessonTime: firstLessonTime ? formatTime12h(firstLessonTime) : null,
      text,
      currency,
      hwInsights
    };
  }, [lessons, getFullLessonsSnapshot, students, groups, groupWeeklySessions, payments, profile, todayStr, language, t, syncedAssignments, syncedSubmissions, currentOwnerUid, dismissedDashboardLessonIds, dueCycles]);

  const { hwInsights } = summary;
  const hasAlerts = hwInsights.alerts.length > 0;
  const showHomeworkStrip =
    hwInsights.lessonsNeedingReportCount > 0 ||
    hwInsights.previousLinkedLessonsCount > 0 ||
    hasAlerts;

  return (
    <div className="relative overflow-hidden bg-surface border border-primary-border dark:border-primary-border rounded-xl p-2.5 shadow-2xs transition-all">
      {/* Subtle Background Glow Accent */}
      <div className="absolute top-0 right-0 w-32 h-32 bg-primary/5 dark:bg-primary/10 rounded-full blur-2xl pointer-events-none" />
      <div className="absolute bottom-0 left-0 w-32 h-32 bg-primary/5 dark:bg-primary/10 rounded-full blur-2xl pointer-events-none" />

      {/* Header */}
      <div className="flex items-center justify-between gap-2 mb-1.5 relative z-10">
        <div className="flex items-center gap-1.5 min-w-0">
          <div className="p-1 rounded-md bg-primary-soft text-primary border border-primary-border">
            <Sparkles className="w-3.5 h-3.5 text-primary dark:text-primary animate-pulse" />
          </div>
          <h3 className="text-xs font-black uppercase tracking-wider text-text-main truncate">
            {t('smart_summary_title')}
          </h3>
        </div>
        <span className="text-[9px] font-extrabold bg-primary-soft text-primary px-2 py-0.5 rounded-full border border-primary-border shrink-0 whitespace-nowrap">
          {t('smart_summary_badge')}
        </span>
      </div>

      {/* Narrative Card */}
      <div className="relative z-10 bg-surface-hover border border-surface-border rounded-lg p-1.5 sm:p-2 mb-1.5 transition-all">
        <p className="text-xs leading-relaxed text-text-main font-medium">
          {summary.text}
        </p>
      </div>

      {/* Primary Metrics Row */}
      <div className="relative z-10 grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2">
        {/* Lessons count */}
        <div className="flex items-center gap-1.5 bg-surface-hover border border-surface-border p-1.5 sm:p-2 rounded-lg transition-all">
          <div className="p-1 rounded-md bg-primary-soft text-primary shrink-0">
            <BookOpen className="w-3 h-3" />
          </div>
          <div className="min-w-0">
            <p className="text-[9px] text-text-muted font-bold truncate">
              {t('smart_summary_todays_lessons')}
            </p>
            <p className="text-xs font-extrabold text-text-main font-mono">
              {summary.todaysLessonsCount}
            </p>
          </div>
        </div>

        {/* Students count */}
        <div className="flex items-center gap-1.5 bg-surface-hover border border-surface-border p-1.5 sm:p-2 rounded-lg transition-all">
          <div className="p-1 rounded-md bg-primary-soft text-primary shrink-0">
            <Users className="w-3 h-3" />
          </div>
          <div className="min-w-0">
            <p className="text-[9px] text-text-muted font-bold truncate">
              {t('smart_summary_todays_students')}
            </p>
            <p className="text-xs font-extrabold text-text-main font-mono">
              {summary.todaysStudentsCount}
            </p>
          </div>
        </div>

        {/* Expected Income */}
        <div className="flex items-center gap-1.5 bg-surface-hover border border-surface-border p-1.5 sm:p-2 rounded-lg transition-all">
          <div className="p-1 rounded-md bg-primary-soft text-primary shrink-0">
            <Wallet className="w-3 h-3" />
          </div>
          <div className="min-w-0">
            <p className="text-[9px] text-text-muted font-bold truncate">
              {t('daily_stats_revenue_today')}
            </p>
            <p className="text-xs font-extrabold text-primary font-mono">
              {summary.collectedToday.toLocaleString('en-US')} <span className="text-[9px]">{summary.currency}</span>
            </p>
          </div>
        </div>

        {/* First Lesson / Overdue Alert */}
        <div className="flex items-center gap-1.5 bg-surface-hover border border-surface-border p-1.5 sm:p-2 rounded-lg transition-all">
          {summary.firstLessonTime ? (
            <>
              <div className="p-1 rounded-md bg-primary-soft text-primary shrink-0">
                <Clock className="w-3 h-3" />
              </div>
              <div className="min-w-0">
                <p className="text-[9px] text-text-muted font-bold truncate">
                  {t('smart_summary_first_lesson')}
                </p>
                <p className="text-xs font-extrabold text-text-main font-mono truncate">
                  {summary.firstLessonTime}
                </p>
              </div>
            </>
          ) : (
            <>
              <div className="p-1 rounded-md bg-primary-soft text-primary shrink-0">
                <AlertCircle className="w-3 h-3" />
              </div>
              <div className="min-w-0">
                <p className="text-[9px] text-text-muted font-bold truncate">
                  {t('smart_summary_overdue_students')}
                </p>
                <p className="text-xs font-extrabold text-primary font-mono">
                  {summary.lateStudentsCount}
                </p>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Compact Reports & Online Homework Counters + Expandable Action Alerts */}
      {showHomeworkStrip && (
        <div className="relative z-10 mt-1.5 pt-1.5 border-t border-surface-border/70 space-y-1.5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {/* Lessons Needing Report Today */}
            <div className="flex items-center gap-1.5 bg-surface-hover border border-surface-border px-2 py-1 rounded-lg">
              <FileText className="w-3 h-3 text-primary shrink-0" />
              <div className="min-w-0">
                <div className="text-[9px] font-bold text-text-muted truncate">
                  {_t('تحتاج تقرير اليوم', 'Need Report', 'Bericht offen')}
                </div>
                <div className="text-[11px] font-black font-mono text-text-main">
                  {hwInsights.lessonsNeedingReportCount}
                </div>
              </div>
            </div>

            {/* Previous Linked Online Homeworks */}
            <div className="flex items-center gap-1.5 bg-surface-hover border border-surface-border px-2 py-1 rounded-lg">
              <ClipboardCheck className="w-3 h-3 text-primary shrink-0" />
              <div className="min-w-0">
                <div className="text-[9px] font-bold text-text-muted truncate">
                  {_t('واجبات سابقة مرتبطة', 'Linked Prev HWs', 'Verknüpfte HA')}
                </div>
                <div className="text-[11px] font-black font-mono text-text-main">
                  {hwInsights.activeLinkedHomeworksCount}
                  {hwInsights.invalidLinkedHomeworksCount > 0 && (
                    <span className="text-[9px] text-red-500 ml-1">
                      (+{hwInsights.invalidLinkedHomeworksCount} {_t('ملغي', 'inv.', 'ung.')})
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Students Not Solved / Needing Follow-Up */}
            <div className="flex items-center gap-1.5 bg-surface-hover border border-surface-border px-2 py-1 rounded-lg">
              <AlertCircle className={`w-3 h-3 shrink-0 ${hwInsights.followUpStudentsCount > 0 ? 'text-amber-500' : 'text-text-muted'}`} />
              <div className="min-w-0">
                <div className="text-[9px] font-bold text-text-muted truncate">
                  {_t('متابعة / لم يحلوا', 'Follow-Up / Unsolved', 'Offen / Fokus')}
                </div>
                <div className="text-[11px] font-black font-mono text-text-main">
                  {hwInsights.followUpStudentsCount}
                  {hwInsights.unsubmittedStudentsCount > 0 && (
                    <span className="text-[9px] font-bold text-text-muted ml-1">
                      ({hwInsights.unsubmittedStudentsCount} {_t('لم يحل', 'unsub.', 'offen')})
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Confirmed Solved & Avg Accuracy */}
            <div className="flex items-center gap-1.5 bg-surface-hover border border-surface-border px-2 py-1 rounded-lg">
              <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
              <div className="min-w-0">
                <div className="text-[9px] font-bold text-text-muted truncate">
                  {_t('ملخص الحل والدقة', 'Solved & Avg', 'Erledigt & Ø')}
                </div>
                <div className="text-[11px] font-black font-mono text-emerald-700 dark:text-emerald-300">
                  {hwInsights.totalTrackedStudentsCount > 0
                    ? `${hwInsights.completedStudentsCount}/${hwInsights.totalTrackedStudentsCount}`
                    : '0'}
                  {hwInsights.confirmedAverageAccuracy !== null && (
                    <span className="text-[9.5px] ml-1">({hwInsights.confirmedAverageAccuracy}%)</span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {hasAlerts && (
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => setIsAlertsExpanded((prev) => !prev)}
                className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-amber-50/80 hover:bg-amber-100/70 dark:bg-amber-950/25 dark:hover:bg-amber-950/40 border border-amber-200/70 dark:border-amber-900/50 text-[11px] font-black text-amber-900 dark:text-amber-200 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span>
                    {_t(
                      `تنبيهات تحتاج انتباهك اليوم (${hwInsights.alerts.length})`,
                      `Action Alerts Needing Attention Today (${hwInsights.alerts.length})`,
                      `Wichtige Hinweise heute (${hwInsights.alerts.length})`
                    )}
                  </span>
                </span>
                {isAlertsExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>

              {isAlertsExpanded && (
                <div className="space-y-1 max-h-44 overflow-y-auto pt-0.5">
                  {hwInsights.alerts.map((al) => (
                    <div
                      key={al.id}
                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] flex flex-col gap-0.5 ${
                        al.severity === 'high'
                          ? 'bg-red-50/70 dark:bg-red-950/20 border-red-200/70 dark:border-red-900/40'
                          : 'bg-surface-hover border-surface-border'
                      }`}
                    >
                      <span className="font-black text-text-main">
                        {language === 'en' ? al.titleEn : language === 'de' ? al.titleDe : al.titleAr}
                      </span>
                      {(al.detailAr || al.detailEn || al.detailDe) && (
                        <span className="text-[10px] font-bold text-text-muted">
                          {language === 'en' ? al.detailEn : language === 'de' ? al.detailDe : al.detailAr}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
