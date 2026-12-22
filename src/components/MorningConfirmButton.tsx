import React, { useEffect, useMemo, useState } from 'react';
import { Send } from 'lucide-react';
import { useApp } from '../context/AppContext';
const WhatsAppDispatchQueueModal = React.lazy(() => import('./WhatsAppDispatchQueueModal').then(m => ({ default: m.WhatsAppDispatchQueueModal }))); // perf: conditional modal
import { getLocalDateStr } from '../utils/timeUtils';
import { getLessonsForDate } from '../utils/dailyLessonUtils';
import {
  filterMorningLessons,
  getMorningRemainingCount,
  getMorningSentForDate,
  isMorningConfirmDone,
} from '../utils/whatsappQueueUtils';

/**
 * Morning button ("زرار صباحي") — the first thing the teacher taps in the
 * morning. Opens the WhatsApp dispatch queue pre-locked to today + the
 * lesson-reminder template, so he can confirm today's lesson time with
 * every parent (one merged message per parent contact).
 * Rendered on the Home tab, directly above the day timeline.
 *
 * Colour: hollow/outline in the app's own accent (Abdo 2026-12-12:
 * smaller, theme-coloured, مفرغ — outlined, not filled blue).
 *
 * Size (Abdo 2026-12-05, shrunk again 2026-12-12): ICON-ONLY — a single 32px button that
 * lives in the "HEUTIGE LEKTIONEN" card header, top-right
 * (TodaysProgressTimeline renders it there; App.tsx / DesktopDashboard no
 * longer render the old full-width bar). Paper-plane (Send) icon, app accent
 * background, with a small red count badge showing how many confirmations
 * remain. Icons-only per his design rule — no text label on the button
 * (aria-label + title carry the meaning for screen readers / hover).
 * The old slim full-width bar (52px, 2026-12-01) is gone; the 44px size
 * (2026-12-04) was shrunk to 36px on 2026-12-05 at his request. 36px is
 * below his usual 44px touch-target rule — his call, he asked for smaller.
 * Visibility: the button hides itself for the rest of the day once there
 * is nothing left to confirm — every sendable parent has a morning
 * confirmation recorded, or no confirmable lesson is left today
 * (all sent, cancelled, completed, or already past). It re-checks live
 * on every morning send (gluck_morning_reminder_sent), so it disappears
 * right after the last message goes out, without a refresh.
 */
export const MorningConfirmButton: React.FC = () => {
  const { _t, lessons, groups, students, groupWeeklySessions } = useApp();
  const [isOpen, setIsOpen] = useState(false);
  // Bumped on every morning send so the visibility check below re-runs.
  const [sentTick, setSentTick] = useState(0);
  // F-P2-4 — midnight rollover: todayStr is state, not a per-render
  // constant. A 30s interval re-reads the local date and bumps state
  // only when it actually changed, so an app left open past midnight
  // follows the new day (fresh lessons, fresh sent map, fresh hide
  // check) without waiting for a data-driven re-render. The interval
  // is cheap (one date-string compare) and cleared on unmount.
  const [todayStr, setTodayStr] = useState(() => getLocalDateStr());
  // FIX165-A (final review 21 P3): eligibility is time-dependent
  // (filterMorningLessons drops lessons past start+grace), but the
  // memo below had no time dependency — the button/badge never aged
  // out while Home sat idle. Bump a tick on the same 30s interval.
  const [minuteTick, setMinuteTick] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      const now = getLocalDateStr();
      setTodayStr((prev) => (prev === now ? prev : now));
      setMinuteTick((v) => v + 1);
    }, 30_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const onSent = () => setSentTick((t) => t + 1);
    window.addEventListener('gluck_morning_reminder_sent', onSent);
    return () => window.removeEventListener('gluck_morning_reminder_sent', onSent);
  }, []);

  const { done, remaining } = useMemo(() => {
    // sentTick is read only through the dependency list: each morning send
    // forces this memo to recompute from the fresh sent record.
    void sentTick;
    void minuteTick; // FIX165-A: re-check eligibility as time passes
    const todaysLessons = getLessonsForDate(
      todayStr,
      lessons || [],
      groups || [],
      groupWeeklySessions,
      {
        // Review #26 (2026-12-06): unstarted 1:1 lessons of archived
        // students are dropped by the resolver (see dailyLessonUtils).
        students: students || []
      }
    );
    const eligible = filterMorningLessons(todaysLessons);
    const sent = getMorningSentForDate(todayStr);
    // done and remaining come from the same eligible list and sent map, so
    // the label can never disagree with the hide behaviour (done ⟺ 0 left).
    return {
      done: isMorningConfirmDone(eligible, students || [], sent),
      remaining: getMorningRemainingCount(eligible, students || [], sent),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lessons, groups, students, groupWeeklySessions, todayStr, sentTick, minuteTick]);

  if (done) return null;

  // Icon-only: the label lives in aria-label + title (screen readers /
  // hover) — no visible text on the button, per the icons-only rule.
  const label = _t(
    `تأكيد مواعيد اليوم • ${remaining} متبقية`,
    `Confirm Today's Lessons • ${remaining} remaining`,
    `Heutige Termine bestätigen • ${remaining} übrig`
  );

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="relative w-8 h-8 shrink-0 rounded-lg bg-transparent border border-primary text-primary hover:bg-primary-soft flex items-center justify-center cursor-pointer transition-all active:scale-95"
        title={label}
        aria-label={label}
      >
        <Send className="w-3.5 h-3.5 shrink-0" />
        <span className="absolute -top-1 -end-1 min-w-4 h-4 px-0.5 rounded-full bg-red-500 text-white text-[10px] leading-none font-black flex items-center justify-center shadow">
          {remaining}
        </span>
      </button>

      {isOpen && (
        <React.Suspense fallback={null}>
        <WhatsAppDispatchQueueModal
          isOpen={isOpen}
          onClose={() => setIsOpen(false)}
          morningMode
          defaultTemplate="reminder"
          initialDate={getLocalDateStr()}
          title={_t('تأكيد مواعيد اليوم', 'Today\'s Lessons', 'Heutige Termine')}
        />
        </React.Suspense>
      )}
    </>
  );
};
