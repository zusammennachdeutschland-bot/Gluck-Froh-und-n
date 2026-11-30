import React, { useEffect, useMemo, useState } from 'react';
import { Sunrise } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { WhatsAppDispatchQueueModal } from './WhatsAppDispatchQueueModal';
import { getLocalDateStr } from '../utils/timeUtils';
import { getLessonsForDate } from '../utils/dailyLessonUtils';
import {
  filterMorningLessons,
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
  const todayStr = getLocalDateStr();

  useEffect(() => {
    const onSent = () => setSentTick((t) => t + 1);
    window.addEventListener('gluck_morning_reminder_sent', onSent);
    return () => window.removeEventListener('gluck_morning_reminder_sent', onSent);
  }, []);

  const done = useMemo(() => {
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
    return isMorningConfirmDone(eligible, students || [], sent);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lessons, groups, students, groupWeeklySessions, todayStr, sentTick]);

  if (done) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        style={{ backgroundColor: 'var(--primary)' }}
        className="w-full hover:brightness-110 text-white rounded-xl px-3 py-2.5 shadow-md font-sans flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-[0.98]"
      >
        <Sunrise className="w-5 h-5 shrink-0" />
        <span className="text-sm font-black">
          {_t('🌅 تأكيد مواعيد اليوم', '🌅 Confirm Today\'s Lessons', '🌅 Heutige Termine bestätigen')}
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
