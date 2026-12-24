import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { Clock, ChevronRight, CheckCircle2, Calendar } from 'lucide-react';
import { getFreePeriodsForDate, getBookableSlots, clipFreePeriodsFrom } from '../utils/timeUtils';
import { getLessonsForDate, useLocalDateKey } from '../utils/dailyLessonUtils';

export const AvailableTodayWidget: React.FC = () => {
  const { language, profile, lessons, groups, setActiveTab, t, groupWeeklySessions, getFullLessonsSnapshot, students } = useApp();
  

  // FIX165-A (final review 21 P3): was frozen at mount — todayStr
  // never rolled over and the memo had no time dependency, so free
  // hours/next-slot went stale (next slot in the past) while Home
  // sat idle. useLocalDateKey rolls at midnight; the 60s tick
  // re-clips free periods from "now" like sibling widgets.
  const todayStr = useLocalDateKey(0);
  // Hang hunt 2026-12-24 (resume): the tick incremented
  // unconditionally, so the catch-up interval after returning from
  // another app forced a memo recompute + re-render even inside
  // the same minute. Tick only on a real minute flip, skip hidden
  // (same rule as TodaysProgressTimeline / SchoolTodayCard).
  const [minuteTick, setMinuteTick] = useState(() => Math.floor(Date.now() / 60_000));
  useEffect(() => {
    const tick = () => {
      if (document.hidden) return;
      setMinuteTick((prev) => {
        const next = Math.floor(Date.now() / 60_000);
        return next === prev ? prev : next;
      });
    };
    const id = window.setInterval(tick, 60_000);
    // Resume: refresh at once if the minute moved while away
    // (the old unconditional interval caught up the same way).
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);

  const { totalHours, slotsCount, nextSlot } = useMemo(() => {
    if (!profile.weeklyWorkingHours) return { totalHours: '0h 0m', slotsCount: 0, nextSlot: null };

    // Army09 #3/#6: projected standing lessons block time, and periods
    // already past today count for nothing.
    void minuteTick; // time dependency: re-clip from "now" each minute
    const lessonsToday = getLessonsForDate(todayStr, getFullLessonsSnapshot(), groups, groupWeeklySessions, {
      defaultZoomLink: profile.defaultZoomLink,
      // FIX165-A: archived student's unstarted 1:1 lesson is not busy time.
      students: students || [],
    });
    const now0 = new Date();
    const freePeriods = clipFreePeriodsFrom(
      getFreePeriodsForDate(todayStr, lessonsToday, groups, profile.weeklyWorkingHours, profile),
      now0.getHours() * 60 + now0.getMinutes()
    );

    let totalMins = 0;
    freePeriods.forEach(p => {
      totalMins += (p.endMin - p.startMin);
    });
    
    const h = Math.floor(totalMins / 60);
    const m = totalMins % 60;
    
    // Default 60 min slots for dashboard
    const bookable = getBookableSlots(freePeriods, 60);
    
    // Find next slot from now
    const now = new Date();
    const currentMin = now.getHours() * 60 + now.getMinutes();
    const futureSlots = bookable.filter(s => s.startMin >= currentMin);
    
    return {
      totalHours: `${h}h ${m}m`,
      slotsCount: bookable.length,
      nextSlot: futureSlots.length > 0 ? futureSlots[0] : null
    };
  }, [profile.weeklyWorkingHours, profile, lessons, groups, todayStr, groupWeeklySessions, getFullLessonsSnapshot, students, minuteTick]);

  if (!profile.weeklyWorkingHours) return null;

  return (
    <div 
      onClick={() => setActiveTab('freeTime')}
      className="bg-surface border border-surface-border rounded-xl p-2.5 shadow-2xs transition-all cursor-pointer hover:bg-surface-hover"
    >
      {/* Header */}
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <div className="p-1 rounded-md bg-primary-soft text-primary border border-primary-border">
            <CheckCircle2 className="w-3.5 h-3.5" />
          </div>
          <h3 className="text-xs font-black text-text-main tracking-wider">
            {t('free_time_available_today')}
          </h3>
        </div>
        <ChevronRight className="w-3.5 h-3.5 text-text-muted transition-colors" />
      </div>

      {/* Stats */}
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1.15fr)] gap-2">
        <div className="flex flex-col gap-0.5 min-w-0">
          <span className="text-[9px] font-bold text-text-muted uppercase tracking-wider truncate">{t('auto_free_hours')}</span>
          <span dir="ltr" className="text-xs sm:text-sm font-black text-primary font-mono whitespace-nowrap text-start">{totalHours}</span>
        </div>
        
        <div className="flex flex-col gap-0.5 min-w-0 border-inline-start border-surface-border ps-2">
          <span className="text-[9px] font-bold text-text-muted uppercase tracking-wider truncate">{t('auto_slots')}</span>
          <span className="text-xs sm:text-sm font-black text-primary font-mono">{slotsCount}</span>
        </div>

        <div className="flex flex-col gap-0.5 min-w-0 border-inline-start border-surface-border ps-2">
          <span className="text-[9px] font-bold text-text-muted uppercase tracking-wider truncate">{t('auto_next_slot')}</span>
          <span className={`text-[11px] sm:text-xs font-black text-text-main truncate ${nextSlot ? 'font-mono' : ''}`}>
            {nextSlot ? `${nextSlot.start}` : t('auto_none')}
          </span>
        </div>
      </div>
    </div>
  );
};
