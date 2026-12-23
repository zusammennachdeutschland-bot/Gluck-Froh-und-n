/**
 * Stale queued-tap guard (2026-12-22, Abdo: «بيهنج و بيفتح دا»).
 *
 * When the app hangs, Abdo taps several things. Those taps queue in
 * the browser while the main thread is blocked, then dispatch one
 * after another when it frees — by then the screen has changed, so a
 * queued tap lands on whatever is under those coordinates NOW. That
 * is how a tap meant for the prayer card ejected him to
 * open-meteo.com in Chrome (the card link itself is gone; see
 * weatherAttributionTap20261222). The same cascade can hit a WhatsApp
 * send, a Zoom join, a delete confirm, a payment button.
 *
 * Fix: a tap must be FRESH to act. A trusted click/pointerdown/
 * touchstart whose event.timeStamp is more than STALE_TAP_MS old
 * when it reaches us was queued through a hang, not aimed at the
 * current screen, so it is dropped (capture phase on window, before
 * React handlers and before anchor default navigation) and Abdo
 * taps again deliberately. Fresh taps are untouched: WhatsApp send,
 * Zoom join, portal/course open, maps and tel: all still open
 * immediately, with no confirm step added anywhere.
 *
 * Why a global suppressor is safe for legitimate slow interaction:
 * a click's timeStamp is the release/activation moment, not the
 * press. Thinking before tapping, pressing-and-holding (long-press),
 * dragging then releasing, keyboard/switch/voice activation — none
 * of these age the click; only time spent queued behind a blocked
 * main thread does. 1000ms is far above normal dispatch (a frame or
 * two, legacy 300ms double-tap delay included) and far below the
 * multi-second hangs that produce the cascade. A tap that took over
 * a second just to be dispatched is already hang territory: dropping
 * it with a "tap again" toast is the honest outcome.
 *
 * Stable-chrome exemption (2026-12-23, Abdo tapping the dock with
 * no response; countdown frozen, scroll alive): a frozen countdown
 * with working scroll is a main thread stalled in long tasks, so
 * EVERY tap queues past STALE_TAP_MS and this guard discarded dock
 * taps one after another — the dock could never respond while the
 * stall lasted, removing his escape hatch off the heavy screen.
 * Chrome marked data-stale-tap-exempt (the dock: fixed position,
 * same tabs on every screen, reversible navigation, no external or
 * destructive action) is therefore never dropped, press or click: a
 * queued dock tap still lands on the tab he aimed at, just late.
 * The exemption never covers a leaving-app anchor, even inside
 * exempt chrome, so the ejection this guard exists for stays
 * impossible. Only mark stable, reversible navigation chrome.
 *
 * Fail-open rules (guard must never break input on odd WebViews):
 * - Untrusted events (programmatic .click(): sheet-dismiss close,
 *   download anchors, label forwarding) are code, not queued taps —
 *   always allowed.
 * - timeStamp 0 / non-finite / epoch-based (old Safari) / ahead of
 *   performance.now() beyond clock-alignment slack: age cannot be
 *   judged, so the tap is allowed. On a WebView that stamps events
 *   at dispatch time the age is ~0 and the guard is simply inert.
 *
 * Deliberately NOT done:
 * - No window.open monkey-patching: print windows (window.open('')),
 *   async opens after a fetch, and Boody's portal open are not
 *   queued taps; tap-originated opens are already stopped here
 *   because the click never reaches their handler.
 * - No confirm-before-external: fresh deliberate external taps
 *   (Grain/YouTube recordings, WhatsApp, Zoom) must stay one tap.
 * - No preventDefault on pointerdown/touchstart (only
 *   stopPropagation): native scroll/long-press of a gesture still
 *   in progress must not be killed; the click that follows a stale
 *   gesture is suppressed separately.
 * - contextmenu is not guarded: its timeStamp semantics around
 *   long-press vary, and breaking long-press menus is worse.
 * - The href is never logged (portal links must not reach logs);
 *   only the age and whether the tap would have left the app.
 */
import { inAppToast } from './inAppDialog';

/** A trusted tap older than this at dispatch was queued, not aimed. */
export const STALE_TAP_MS = 1000;

/** Stable reversible navigation chrome (the dock) opts out with this. */
export const STALE_TAP_EXEMPT_SELECTOR = '[data-stale-tap-exempt]';

/** Clock-alignment slack: input timestamps can sit slightly ahead. */
const FUTURE_SLACK_MS = 250;

/** One "tap again" toast per burst, not one per queued tap. */
const NOTIFY_THROTTLE_MS = 4000;

/**
 * Age of an event in ms, or null when it cannot be judged
 * (missing/epoch/future timestamp) — null always means "allow".
 */
export function staleTapAgeMs(timeStamp: number, now: number): number | null {
  if (!Number.isFinite(timeStamp) || !Number.isFinite(now)) return null;
  if (timeStamp <= 0) return null;
  const age = now - timeStamp;
  // Epoch-based timeStamp (>> performance.now) or a clock we cannot
  // align: age is hugely negative. Slightly negative is alignment
  // slack and reads as fresh.
  if (age < -FUTURE_SLACK_MS) return null;
  return Math.max(0, age);
}

export interface TapEventLike {
  timeStamp: number;
  isTrusted?: boolean;
}

/** True only for a trusted tap provably queued past the threshold. */
export function isStaleTap(event: TapEventLike, now: number): boolean {
  if (event.isTrusted === false) return false;
  const age = staleTapAgeMs(event.timeStamp, now);
  return age !== null && age > STALE_TAP_MS;
}

export interface AnchorLike {
  href: string;
  target?: string;
  download?: boolean;
}

/**
 * Would this anchor leave the app (new tab/context or another app)?
 * Used only to word the log line — stale taps are dropped either
 * way, fresh ones open either way. Same-origin _blank (portal,
 * course) counts: it still leaves the current screen. blob:/data:
 * downloads and in-page hash links do not.
 */
export function isLeavingAppAnchor(anchor: AnchorLike | null, origin: string): boolean {
  if (!anchor || !anchor.href) return false;
  let url: URL;
  try {
    url = new URL(anchor.href, origin || undefined);
  } catch {
    return false;
  }
  if (url.protocol === 'blob:' || url.protocol === 'data:' || url.protocol === 'javascript:') {
    return false;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return true; // tel:, whatsapp:, mailto:, sms:, geo:, …
  if (anchor.target === '_blank') return true;
  return !!origin && url.origin !== origin;
}

function staleTapMessage(lang: string): string {
  if (lang === 'en') return 'Ignored an old tap from while the app was frozen — tap what you see now.';
  if (lang === 'de') return 'Altes Tippen während des Hängens ignoriert — bitte jetzt erneut tippen.';
  return 'تجاهلنا ضغطة قديمة من وقت التهنيج — دوس تاني على اللي قدامك دلوقتي.';
}

interface GuardEvent extends TapEventLike {
  type: string;
  target?: unknown;
  preventDefault: () => void;
  stopPropagation: () => void;
}

interface EventTargetLike {
  addEventListener: (type: string, listener: (e: GuardEvent) => void, options?: AddEventListenerOptions) => void;
  removeEventListener: (type: string, listener: (e: GuardEvent) => void, options?: AddEventListenerOptions) => void;
}

export interface StaleTapGuardOptions {
  /** Defaults to window; injectable for tests. */
  target?: EventTargetLike;
  now?: () => number;
  notify?: (message: string) => void;
  lang?: () => string;
  origin?: () => string;
}

const CLICK_TYPES = ['click', 'dblclick', 'auxclick'];
const PRESS_TYPES = ['pointerdown', 'touchstart'];

let installedOnWindow = false;

/**
 * Install the capture-phase guard. Idempotent on window; returns an
 * uninstaller (used by tests with an injected target).
 */
export function installStaleTapGuard(options: StaleTapGuardOptions = {}): () => void {
  const target = options.target
    ?? (typeof window !== 'undefined' ? (window as unknown as EventTargetLike) : undefined);
  if (!target) return () => {};
  if (!options.target) {
    if (installedOnWindow) return () => {};
    installedOnWindow = true;
  }
  const now = options.now ?? (() => performance.now());
  const notify = options.notify ?? ((message: string) => inAppToast(message, 3500));
  const lang = options.lang ?? (() => {
    try {
      return document.documentElement.getAttribute('lang') || 'ar';
    } catch {
      return 'ar';
    }
  });
  const origin = options.origin ?? (() => {
    try {
      return window.location.origin;
    } catch {
      return '';
    }
  });

  let lastNotifyAt = -Infinity;

  const handler = (event: GuardEvent) => {
    const at = now();
    if (!isStaleTap(event, at)) return;
    const isClick = CLICK_TYPES.includes(event.type);
    const targetEl = event.target as { closest?: (s: string) => unknown } | null;
    let anchorEl: { href?: string; target?: string; hasAttribute?: (n: string) => boolean } | null | undefined;
    let exemptChrome = false;
    try {
      anchorEl = targetEl?.closest?.('a[href]') as typeof anchorEl;
      exemptChrome = !!targetEl?.closest?.(STALE_TAP_EXEMPT_SELECTOR);
    } catch {
      // Odd target (document/text node): not exempt, guard as before.
      anchorEl = undefined;
      exemptChrome = false;
    }
    const leaving = isLeavingAppAnchor(
      anchorEl ? { href: anchorEl.href || '', target: anchorEl.target, download: anchorEl.hasAttribute?.('download') } : null,
      origin(),
    );
    // Dock/stable chrome: queued tap still hits the tab he aimed at
    // and is his way off a stalled screen — never drop it. A
    // leaving-app anchor is dropped even inside exempt chrome.
    if (exemptChrome && !leaving) return;
    // Click default is the navigation/form activation itself — stop
    // it. Press events: stop handlers only, never the native
    // gesture (scroll/long-press may still be in progress).
    if (isClick) event.preventDefault();
    event.stopPropagation();
    if (!isClick) return;
    // Age + leaving only — never the href (portal links stay private).
    console.warn(`[stale-tap] dropped queued ${event.type} age=${Math.round(staleTapAgeMs(event.timeStamp, at) ?? 0)}ms leavingApp=${leaving}`);
    if (at - lastNotifyAt >= NOTIFY_THROTTLE_MS) {
      lastNotifyAt = at;
      notify(staleTapMessage(lang()));
    }
  };

  for (const type of CLICK_TYPES) target.addEventListener(type, handler, { capture: true });
  for (const type of PRESS_TYPES) target.addEventListener(type, handler, { capture: true, passive: true });

  return () => {
    for (const type of CLICK_TYPES) target.removeEventListener(type, handler, { capture: true });
    for (const type of PRESS_TYPES) target.removeEventListener(type, handler, { capture: true, passive: true });
    if (!options.target) installedOnWindow = false;
  };
}
