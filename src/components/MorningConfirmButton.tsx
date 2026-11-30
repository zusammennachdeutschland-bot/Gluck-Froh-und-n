import React, { useState } from 'react';
import { Sunrise } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { WhatsAppDispatchQueueModal } from './WhatsAppDispatchQueueModal';
import { getLocalDateStr } from '../utils/timeUtils';

/**
 * Morning button ("زرار صباحي") — the first thing the teacher taps in the
 * morning. Opens the WhatsApp dispatch queue pre-locked to today + the
 * lesson-reminder template, so he can confirm today's lesson time with
 * every parent (one merged message per parent contact).
 * Rendered on the Home tab, directly above the day timeline.
 */
export const MorningConfirmButton: React.FC = () => {
  const { _t } = useApp();
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="w-full bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl px-3 py-2.5 shadow-md font-sans flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-[0.98]"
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
