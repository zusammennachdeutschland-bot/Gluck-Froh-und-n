import React from 'react';

/** Compact theme-coloured skeleton blocks with shimmer (no spinners). */
export const Skel: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div aria-hidden="true" className={`skeleton-shimmer rounded-lg bg-primary-soft ${className}`} />
);

export const SkeletonList: React.FC<{ rows?: number; className?: string }> = ({ rows = 5, className = '' }) => (
  <div aria-busy="true" className={`space-y-2 p-3 ${className}`}>
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="flex items-center gap-3 rounded-xl border border-surface-border bg-surface px-3 py-2.5">
        <Skel className="h-9 w-9 shrink-0 rounded-xl" />
        <div className="flex-1 space-y-1.5">
          <Skel className="h-3 w-2/3" />
          <Skel className="h-2.5 w-1/3" />
        </div>
        <Skel className="h-6 w-12 shrink-0 rounded-full" />
      </div>
    ))}
  </div>
);

/**
 * Recordings skeleton: one grey row per real row on the page, each as tall
 * as the real row (mobile article / desktop table row), so the pager below
 * does not jump when the recordings land. Heights mirror
 * MobileRecordingItem (44 play + date + 44 mirror chips + pipeline +
 * 44 actions, py-2.5, space-y-1.5 = 212px) and DesktopRecordingRow
 * (38 title + 44 mirror chips inside py-3 cells = 112px) in
 * GrainRecordingsLibraryView.
 */
export const RecordingSkeletonList: React.FC<{ rows: number }> = ({ rows }) => (
  <div aria-busy="true">
    {/* Mobile (< md): same article box as MobileRecordingItem */}
    <div className="md:hidden divide-y divide-surface-border">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="px-3 py-2.5 space-y-1.5">
          <div className="flex h-11 items-center gap-2.5">
            <Skel className="h-11 w-11 shrink-0 rounded-full" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <Skel className="h-3.5 w-2/3" />
              <Skel className="h-3 w-1/3" />
            </div>
            <Skel className="h-4 w-16 shrink-0 rounded-full" />
          </div>
          <div className="flex h-4 items-center"><Skel className="h-3 w-1/2" /></div>
          <div className="flex h-11 items-center gap-1">
            <Skel className="h-6 w-28 rounded-full" />
            <Skel className="h-11 w-11 rounded-full" />
            <Skel className="h-6 w-24 rounded-full" />
          </div>
          <div className="flex h-4 items-center"><Skel className="h-3 w-3/5" /></div>
          <div className="flex items-center justify-between gap-2 pt-1">
            <Skel className="h-11 w-28 rounded-xl" />
            <Skel className="h-11 w-11 rounded-xl" />
          </div>
        </div>
      ))}
    </div>
    {/* Desktop (>= md): same table + header as the real list */}
    <div className="hidden md:block overflow-x-auto">
      <table className="w-full text-start border-collapse">
        <thead>
          <tr className="border-b border-surface-border bg-background/60">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <th scope="col" key={i} className="py-2.5 px-3"><Skel className="h-4 w-16" /></th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-surface-border">
          {Array.from({ length: rows }).map((_, i) => (
            <tr key={i}>
              <td className="py-3 px-4 align-top">
                <div className="flex h-[38px] items-center gap-2.5">
                  <Skel className="h-[38px] w-[38px] shrink-0 rounded-full" />
                  <Skel className="h-3.5 w-2/3" />
                </div>
                <div className="mt-1.5 flex h-11 items-center gap-1">
                  <Skel className="h-6 w-28 rounded-full" />
                  <Skel className="h-11 w-11 rounded-full" />
                </div>
              </td>
              <td className="py-3 px-3 align-top"><Skel className="h-4 w-20" /><Skel className="mt-2 h-3 w-12" /></td>
              <td className="py-3 px-3 align-top"><Skel className="h-4 w-16" /></td>
              <td className="py-3 px-3 align-top"><Skel className="h-4 w-24" /><Skel className="mt-2 h-3 w-16" /></td>
              <td className="py-3 px-3 align-top"><Skel className="h-4 w-20" /><Skel className="mt-2 h-3 w-28" /></td>
              <td className="py-3 px-4 align-top">
                <div className="flex items-center justify-end gap-1.5">
                  <Skel className="h-[38px] w-24 rounded-lg" />
                  <Skel className="h-[38px] w-[38px] rounded-lg" />
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </div>
);

/** Home layout skeleton: header, inspiration card, today timeline, widgets, stats, dock. */
export const HomeSkeleton: React.FC = () => (
  <div aria-busy="true" className="mx-auto flex h-[100dvh] max-w-lg md:max-w-3xl flex-col bg-background">
    <div className="flex items-center gap-3 px-3 py-3">
      <Skel className="h-10 w-10 rounded-full" />
      <div className="flex-1 space-y-1.5"><Skel className="h-3.5 w-1/3" /><Skel className="h-2.5 w-1/4" /></div>
      <Skel className="h-9 w-9 rounded-full" /><Skel className="h-9 w-9 rounded-full" />
    </div>
    <div className="flex-1 space-y-2.5 overflow-hidden px-2.5 py-1">
      {/* Prayer-card slot: reserve the collapsed card's height
          (~104px) so the cards below do not jump up into its area
          on the skeleton→home swap (home-overlap hunt 2026-12-23;
          this block was ~76px). */}
      <div className="min-h-[104px] space-y-2 rounded-2xl border border-surface-border bg-surface p-3">
        <Skel className="h-3 w-1/4" /><Skel className="h-4 w-5/6" /><Skel className="h-3 w-2/3" />
      </div>
      <div className="space-y-2 rounded-2xl border border-surface-border bg-surface p-3">
        <div className="flex justify-between"><Skel className="h-3.5 w-1/3" /><Skel className="h-6 w-14 rounded-full" /></div>
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center gap-3 py-1">
            <Skel className="h-8 w-12 shrink-0" />
            <div className="flex-1 space-y-1.5"><Skel className="h-3 w-3/5" /><Skel className="h-2.5 w-2/5" /></div>
            <Skel className="h-7 w-7 shrink-0 rounded-full" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="space-y-2 rounded-2xl border border-surface-border bg-surface p-3">
            <Skel className="h-3 w-1/2" /><Skel className="h-6 w-1/3" />
          </div>
        ))}
      </div>
      <div className="space-y-2 rounded-2xl border border-surface-border bg-surface p-3">
        <Skel className="h-3.5 w-1/3" /><Skel className="h-3 w-full" /><Skel className="h-3 w-4/5" />
      </div>
    </div>
    <div className="mx-3 mb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] flex md:hidden items-center justify-around rounded-full border border-surface-border bg-surface px-4 py-3">
      {[0, 1, 2, 3, 4].map((i) => <Skel key={i} className="h-6 w-6 rounded-full" />)}
    </div>
  </div>
);
