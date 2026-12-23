import './shared/otaReady';
import { confirmOtaReadyAfterFirstRender } from './shared/otaReady';
// Register notification service worker for background and outside-the-app alerts
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => {
      console.warn('Notification Service Worker registration failed:', err);
    });
  });
}

// Global safety shim: Protect CanvasGradient against non-finite values (e.g. from html2canvas parsing CSS gradients)
if (typeof window !== 'undefined') {
  if (typeof CanvasGradient !== 'undefined' && CanvasGradient.prototype) {
    const cgProto = CanvasGradient.prototype as any;
    if (!cgProto._safeAddColorStopPatched) {
      const origAddColorStop = cgProto.addColorStop;
      cgProto.addColorStop = function (offset: number, color: string) {
        let safeOffset = offset;
        if (typeof safeOffset !== 'number' || !Number.isFinite(safeOffset) || Number.isNaN(safeOffset)) {
          safeOffset = 0;
        } else if (safeOffset < 0) {
          safeOffset = 0;
        } else if (safeOffset > 1) {
          safeOffset = 1;
        }
        try {
          return origAddColorStop.call(this, safeOffset, color);
        } catch {
          try {
            return origAddColorStop.call(this, safeOffset, 'rgba(0,0,0,0)');
          } catch {
            // Ignore non-recoverable error
          }
        }
      };
      cgProto._safeAddColorStopPatched = true;
    }
  }

  if (typeof CanvasRenderingContext2D !== 'undefined' && CanvasRenderingContext2D.prototype) {
    const ctxProto = CanvasRenderingContext2D.prototype as any;
    if (!ctxProto._safeCanvasGradientPatched) {
      const origLinear = ctxProto.createLinearGradient;
      ctxProto.createLinearGradient = function (x0: number, y0: number, x1: number, y1: number) {
        const safeX0 = Number.isFinite(x0) ? x0 : 0;
        const safeY0 = Number.isFinite(y0) ? y0 : 0;
        const safeX1 = Number.isFinite(x1) ? x1 : 0;
        const safeY1 = Number.isFinite(y1) ? y1 : 0;
        return origLinear.call(this, safeX0, safeY0, safeX1, safeY1);
      };

      const origRadial = ctxProto.createRadialGradient;
      ctxProto.createRadialGradient = function (x0: number, y0: number, r0: number, x1: number, y1: number, r1: number) {
        const safeX0 = Number.isFinite(x0) ? x0 : 0;
        const safeY0 = Number.isFinite(y0) ? y0 : 0;
        const safeR0 = Number.isFinite(r0) ? Math.max(0, r0) : 0;
        const safeX1 = Number.isFinite(x1) ? x1 : 0;
        const safeY1 = Number.isFinite(y1) ? y1 : 0;
        const safeR1 = Number.isFinite(r1) ? Math.max(0, r1) : 0;
        return origRadial.call(this, safeX0, safeY0, safeR0, safeX1, safeY1, safeR1);
      };
      ctxProto._safeCanvasGradientPatched = true;
    }
  }
}

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary';
import './index.css';
import { installSheetDragDismiss } from './shared/sheetDragDismiss';
import { installStaleTapGuard } from './shared/staleTapGuard';

// S7-76: bottom-sheet handles (data-sheet-handle) drag to dismiss.
installSheetDragDismiss();

// 2026-12-22: taps queued during a hang must not fire on the screen
// that replaced the one Abdo aimed at (external-link ejection).
// Capture-phase, before React mounts; fresh taps untouched.
installStaleTapGuard();

// Vercel OTA live updates (native only; no-op on web).
import('./shared/otaUpdate').then((m) => m.initOtaUpdates()).catch(() => {});

// Area 9 (2026-12-22): bundle mismatch — a new deploy/OTA bundle
// replaced the hashed chunks while this page still references the
// old ones, so a lazy chunk (Boody, notifications, a tab) 404s.
// Vite surfaces that as vite:preloadError; one reload fetches the
// matching index+bundle. Guarded to once per session so a chunk
// genuinely missing from the bundle cannot reload-loop (the mount
// boundary then just hides that piece, and OTA rollback stays armed
// via otaReady). sessionStorage may itself throw when full/blocked.
if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    try {
      if (sessionStorage.getItem('dl_chunk_reload_once') === '1') return;
      sessionStorage.setItem('dl_chunk_reload_once', '1');
    } catch {
      return; // cannot guard against a loop: do not reload
    }
    event.preventDefault();
    window.location.reload();
  });
}

// Global error catcher to prevent Android WebView unexpected termination
if (typeof window !== 'undefined') {
  window.addEventListener('error', (event) => {
    console.warn('[Global window error caught]:', event.error || event.message);
  });
  window.addEventListener('unhandledrejection', (event) => {
    console.warn('[Global unhandled rejection caught]:', event.reason);
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);

// Problem 4 (2026-12-14): confirm OTA readiness only AFTER the first
// render paints (see otaReady.ts) — confirming at import time marked
// crash-on-boot bundles ready and defeated plugin rollback.
void confirmOtaReadyAfterFirstRender();

// Idle tab prefetch (2026-12-23): main-tab chunks are React.lazy and
// nothing prefetched them, so first entry into each tab paid the full
// chunk fetch+parse behind the loading screen. The scheduler waits
// past first paint, then loads dock-tab chunks one per idle slot
// (network-gated on web, local files on native, no localStorage
// writes). Dynamic import keeps it out of the entry graph.
import('./shared/idleTabPrefetch')
  .then((m) => m.scheduleIdleTabPrefetch())
  .catch(() => {});

// Problem 37 (2026-12-14): pinch-zoom stays locked in the teacher app
// (Abdo's decision), but parent-portal / homework routes must allow
// zoom. index.html applies this before first paint for direct entry;
// this covers in-app hash navigation into those routes.
function applyRouteViewportZoom(): void {
  try {
    const hash = (window.location.hash || '').replace(/^#/, '');
    const pathname = window.location.pathname || '/';
    const zoomable =
      hash.startsWith('/parent/') || pathname.startsWith('/parent/') ||
      hash.startsWith('/homework/') || pathname.startsWith('/homework/') ||
      /(?:^|\/)Herr-Abdul-rahman(\/|$)/i.test(pathname) ||
      /(?:^|\/)Herr-Abdul-rahman(\/|$)/i.test(hash) ||
      new URLSearchParams(window.location.search || '').has('shortId');
    const meta = document.querySelector('meta[name="viewport"]');
    if (!meta) return;
    meta.setAttribute('content', zoomable
      ? 'width=device-width, initial-scale=1.0, viewport-fit=cover'
      : 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover');
  } catch { /* viewport stays as index.html set it */ }
}
if (typeof window !== 'undefined') {
  applyRouteViewportZoom();
  window.addEventListener('hashchange', applyRouteViewportZoom);
}

