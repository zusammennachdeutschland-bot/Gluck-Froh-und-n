import React from 'react';
import { HomeSkeleton, SkeletonList } from './Skeleton';

interface LoadingScreenProps {
  message?: string;
  fullScreen?: boolean;
}

/** Skeleton-only loading (no spinner anywhere on home). */
export const LoadingScreen: React.FC<LoadingScreenProps> = ({ fullScreen = false }) => {
  if (fullScreen) {
    return (
      <div id="app-loading-screen" data-loading-screen="true" className="fixed inset-0 z-50 bg-background">
        <HomeSkeleton />
      </div>
    );
  }
  return (
    <div data-loading-screen="true" className="w-full animate-fade-in">
      {/* Fill the visible area (clipped) so content below does not jump
          up when the lazy page lands; 12 rows cover a phone viewport. */}
      <SkeletonList rows={12} className="h-[calc(100dvh-9rem)] overflow-hidden" />
    </div>
  );
};

export default LoadingScreen;
