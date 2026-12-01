import React, { useEffect, useMemo, useState } from 'react';
import { Sunrise } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { WhatsAppDispatchQueueModal } from './WhatsAppDispatchQueueModal';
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
 * Colour: the app's own accent (var(--primary)) — same as every other
 * primary button in the program, blue by default, follows the teacher's
 * chosen accent and dark mode.
 *
 * Size (approved home-top redesign, 2026-12-01): SLIM — exactly 52px
 * tall, one line only (whitespace-nowrap + truncate), same colour and
 * same text as before. The old tall (~88px) button wrapped to two lines
 * and dominated the top of Home; the slim bar keeps the same behaviour
 * (opens the dispatch queue in morning mode, hides when all confirmed).
 *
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

  useEffect(() => {
    const id = window.setInterval(() => {
      const now = getLocalDateStr();
      setTodayStr((prev) => (prev === now ? prev : now));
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
    const todaysLessons = getLessonsForDate(
      todayStr,
      lessons || [],
      groups || [],
      groupWeeklySessions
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
  }, [lessons, groups, students, groupWeeklySessions, todayStr, sentTick]);

  if (done) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        style={{ backgroundColor: 'var(--primary)' }}
        className="w-full hover:brightness-110 text-white rounded-xl h-[52px] px-3 shadow-md font-sans flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-[0.98] whitespace-nowrap overflow-hidden"
      >
        <Sunrise className="w-5 h-5 shrink-0" />
        <span className="text-sm font-black truncate min-w-0">
          {_t(
            `🌅 تأكيد مواعيد اليوم • ${remaining} متبقية`,
            `🌅 Confirm Today's Lessons • ${remaining} remaining`,
            `🌅 Heutige Termine bestätigen • ${remaining} übrig`
          )}
        </span>
      </button>

      {isOpen && (
        <WhatsAppDispatchQueueModal
          isOpen={isOpen}
          onClose={() => setIsOpen(false)}
          morningMode
          defaultTemplate="reminder"
          initialDate={getLocalDateStr()}
          title={_t('تأكيد مواعيد اليوم', 'Today\'s Lessons', 'Heutige Termine')}
        />
      )}
    </>
  );
};
