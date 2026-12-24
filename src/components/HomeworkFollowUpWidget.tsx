import React, { useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { BookOpen, ChevronRight } from 'lucide-react';
import { buildSeparatedHomeworkTrackingLists } from '../utils/homeworkFollowUpUtils';
// Bundle D (2026-12-23): tap-only modal (87 KB) lazy-loads on open.
const HomeworkFollowUpModal = React.lazy(() => import('./HomeworkFollowUpModal').then(m => ({ default: m.HomeworkFollowUpModal })));
import { useSyncedHomeworkData } from '../hooks/useSyncedHomeworkData';

/**
 * Homework follow-up card on Home.
 *
 * Approved home-top redesign (2026-12-01): NO Offline/Online filter
 * at all. The card shows only the full name (HAUSAUFGABEN — the h3 is
 * uppercased by CSS), the total count of all pending follow-ups
 * (offline + online), and the Öffnen button. Removing the filter pill
 * also frees the room the title needs to display in full instead of
 * truncating to "HAUSAU…".
 *
 * The modal itself keeps its own internal Normal/Online toggle
 * (separatedLists is still passed through), so nothing is lost inside
 * the follow-up screen — only the Home card loses the filter.
 */
export const HomeworkFollowUpWidget: React.FC = () => {
  const { lessons, groups, students, _t, isRtl } = useApp();
  const { assignments, submissions, currentOwnerUid } = useSyncedHomeworkData();
  const [isModalOpen, setIsModalOpen] = useState(false);

  const separatedLists = useMemo(
    () =>
      buildSeparatedHomeworkTrackingLists({
        lessons,
        groups,
        students,
        assignments,
        submissions,
        currentOwnerUid
      }),
    [lessons, groups, students, assignments, submissions, currentOwnerUid]
  );

  const totalCount = separatedLists.normalFollowUps.length + separatedLists.onlineFollowUps.length;

  if (totalCount === 0) return null;

  return (
    <>
      <div className="bg-surface border border-surface-border rounded-xl px-2 py-1 shadow-2xs font-sans flex items-center justify-between gap-2">
        {/* Left: Icon, Title & Badge */}
        <div
          onClick={() => setIsModalOpen(true)}
          className="flex items-center gap-2 min-w-0 cursor-pointer group flex-1"
        >
          <div className="w-6 h-6 rounded-md bg-primary-soft text-primary border border-primary-border flex items-center justify-center shrink-0">
            <BookOpen className="w-3.5 h-3.5" />
          </div>
          <div className="flex items-center gap-1.5 min-w-0">
            <h3 className="text-xs font-black uppercase tracking-wider text-text-main truncate">
              {_t('متابعة الواجبات', 'Homework Follow-Up', 'Hausaufgaben')}
            </h3>
            <span className="text-[10px] font-extrabold bg-primary-soft text-primary px-1.5 py-0.2 rounded-full font-mono shrink-0">
              {totalCount}
            </span>
          </div>
        </div>

        {/* Right: Open / View Button */}
        <button
          type="button"
          onClick={() => setIsModalOpen(true)}
          className="flex items-center justify-center gap-0.5 text-[11px] font-bold text-primary hover:underline shrink-0 px-2"
        >
          <span>{_t('عرض', 'View', 'Öffnen')}</span>
          <ChevronRight className={`w-3.5 h-3.5 ${isRtl ? 'rotate-180' : ''}`} />
        </button>
      </div>

      {isModalOpen && (
        <React.Suspense fallback={null}>
        <HomeworkFollowUpModal
          pendingFollowUps={[...separatedLists.normalFollowUps, ...separatedLists.onlineFollowUps]}
          separatedLists={separatedLists}
          onClose={() => setIsModalOpen(false)}
        />
        </React.Suspense>
      )}
    </>
  );
};
