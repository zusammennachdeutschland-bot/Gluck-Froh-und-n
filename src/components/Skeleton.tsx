import React from 'react';

/** Compact theme-coloured skeleton blocks with shimmer (no spinners). */
export const Skel: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div aria-hidden="true" className={`skeleton-shimmer rounded-lg bg-primary-soft ${className}`} />
);

export const SkeletonList: React.FC<{ rows?: number }> = ({ rows = 5 }) => (
  <div aria-busy="true" className="space-y-2 p-3">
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

/** Home layout skeleton: header, inspiration card, today timeline, widgets, stats, dock. */
export const HomeSkeleton: React.FC = () => (
  <div aria-busy="true" className="mx-auto flex h-[100dvh] max-w-lg flex-col bg-background">
    <div className="flex items-center gap-3 px-3 py-3">
      <Skel className="h-10 w-10 rounded-full" />
      <div className="flex-1 space-y-1.5"><Skel className="h-3.5 w-1/3" /><Skel className="h-2.5 w-1/4" /></div>
      <Skel className="h-9 w-9 rounded-full" /><Skel className="h-9 w-9 rounded-full" />
    </div>
    <div className="flex-1 space-y-2.5 overflow-hidden px-2.5 py-1">
      <div className="space-y-2 rounded-2xl border border-surface-border bg-surface p-3">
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
    <div className="mx-3 mb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] flex items-center justify-around rounded-full border border-surface-border bg-surface px-4 py-3">
      {[0, 1, 2, 3, 4].map((i) => <Skel key={i} className="h-6 w-6 rounded-full" />)}
    </div>
  </div>
);
