/**
 * Stale queued-tap guard (2026-12-22): app hangs, Abdo taps many
 * things, queued taps dispatch after the screen changed and one
 * ejected him to open-meteo.com in Chrome. Pins:
 *  (1) trusted click older than 1000ms at dispatch is dropped in
 *      capture phase (preventDefault + stopPropagation) — external
 *      anchor, WhatsApp/Zoom/maps/tel anchor, and plain in-app
 *      button alike, so window.open handlers never run either;
 *  (2) fresh taps (incl. every deliberate external open) pass
 *      untouched — no confirm step anywhere;
 *  (3) long-press/drag/thinking do not age a click (timestamp is
 *      release time) — modelled as fresh timestamp, allowed;
 *  (4) fail-open: untrusted programmatic clicks, timeStamp 0,
 *      epoch timestamps, future timestamps all allowed;
 *  (5) stale pointerdown/touchstart stop handlers but never
 *      preventDefault (native scroll/long-press survives);
 *  (6) one throttled toast per burst, href never logged;
 *  (7) main.tsx installs the guard; no window.open patching.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  STALE_TAP_MS,
  installStaleTapGuard,
  isLeavingAppAnchor,
  isStaleTap,
  staleTapAgeMs,
} from '../shared/staleTapGuard';

let n = 0;
const check = (name: string, fn: () => void) => {
  fn();
  n += 1;
  console.log(`ok ${n} - ${name}`);
};

// --- age judgement -------------------------------------------------
check('age: fresh, boundary, stale', () => {
  assert.equal(staleTapAgeMs(10_000, 10_050), 50);
  assert.equal(isStaleTap({ timeStamp: 10_000, isTrusted: true }, 10_000 + STALE_TAP_MS), false, 'exactly at threshold allowed');
  assert.equal(isStaleTap({ timeStamp: 10_000, isTrusted: true }, 10_001 + STALE_TAP_MS), true);
  assert.equal(isStaleTap({ timeStamp: 10_000, isTrusted: true }, 25_000), true, 'multi-second hang queue dropped');
});

check('fail-open: untrusted, zero, epoch, future, non-finite', () => {
  assert.equal(isStaleTap({ timeStamp: 1_000, isTrusted: false }, 999_000), false, 'programmatic .click() exempt');
  assert.equal(staleTapAgeMs(0, 50_000), null);
  assert.equal(isStaleTap({ timeStamp: 0, isTrusted: true }, 50_000), false);
  // Epoch-based timeStamp (old Safari) vs performance.now()
  assert.equal(isStaleTap({ timeStamp: 1_767_000_000_000, isTrusted: true }, 50_000), false);
  assert.equal(staleTapAgeMs(10_100, 10_000), 0, 'small future skew = fresh');
  assert.equal(isStaleTap({ timeStamp: Number.NaN, isTrusted: true }, 50_000), false);
});

// --- leaving-app classification (log wording only) -----------------
check('leaving-app anchors: external, _blank, tel/whatsapp; not hash/blob', () => {
  const origin = 'https://gluck.example';
  assert.equal(isLeavingAppAnchor({ href: 'https://open-meteo.com/' }, origin), true);
  assert.equal(isLeavingAppAnchor({ href: 'https://wa.me/2010?text=x', target: '_blank' }, origin), true);
  assert.equal(isLeavingAppAnchor({ href: 'https://zoom.us/j/123', target: '_blank' }, origin), true);
  assert.equal(isLeavingAppAnchor({ href: 'tel:+2010' }, origin), true);
  assert.equal(isLeavingAppAnchor({ href: 'whatsapp://send?phone=2010' }, origin), true);
  assert.equal(isLeavingAppAnchor({ href: `${origin}/parent/x`, target: '_blank' }, origin), true, 'portal _blank leaves screen');
  assert.equal(isLeavingAppAnchor({ href: `${origin}/#/home` }, origin), false);
  assert.equal(isLeavingAppAnchor({ href: 'blob:https://gluck.example/abc' }, origin), false);
  assert.equal(isLeavingAppAnchor(null, origin), false);
});

// --- installed guard behaviour -------------------------------------
type Listener = (e: FakeEvent) => void;
class FakeEvent {
  prevented = false;
  stopped = false;
  constructor(
    public type: string,
    public timeStamp: number,
    public isTrusted = true,
    public target: unknown = null,
  ) {}
  preventDefault() { this.prevented = true; }
  stopPropagation() { this.stopped = true; }
}
class FakeTarget {
  listeners = new Map<string, Array<{ fn: Listener; capture: boolean; passive: boolean }>>();
  addEventListener(type: string, fn: Listener, opts?: AddEventListenerOptions) {
    const arr = this.listeners.get(type) ?? [];
    arr.push({ fn, capture: !!opts?.capture, passive: !!opts?.passive });
    this.listeners.set(type, arr);
  }
  removeEventListener(type: string, fn: Listener) {
    const arr = this.listeners.get(type) ?? [];
    this.listeners.set(type, arr.filter((l) => l.fn !== fn));
  }
  dispatch(e: FakeEvent) {
    for (const l of this.listeners.get(e.type) ?? []) l.fn(e);
    return e;
  }
}
const anchorTarget = (href: string, target = '_blank') => ({
  closest: (s: string) => (s === 'a[href]' ? { href, target, hasAttribute: () => false } : null),
});

function setup() {
  const target = new FakeTarget();
  const toasts: string[] = [];
  let now = 100_000;
  const uninstall = installStaleTapGuard({
    target: target as never,
    now: () => now,
    notify: (m) => toasts.push(m),
    lang: () => 'ar',
    origin: () => 'https://gluck.example',
  });
  return { target, toasts, uninstall, setNow: (v: number) => { now = v; } };
}

check('stale external-anchor click dropped before navigation', () => {
  const { target, toasts, uninstall } = setup();
  const e = target.dispatch(new FakeEvent('click', 100_000 - 4_000, true, anchorTarget('https://open-meteo.com/')));
  assert.equal(e.prevented, true, 'anchor default (Chrome ejection) prevented');
  assert.equal(e.stopped, true, 'React handlers never see it');
  assert.equal(toasts.length, 1);
  assert.match(toasts[0], /ضغطة قديمة/);
  uninstall();
});

check('stale WhatsApp/Zoom/maps/tel and plain button clicks dropped too', () => {
  const { target, uninstall } = setup();
  for (const href of ['https://wa.me/2010?text=hi', 'https://zoom.us/j/1', 'https://www.google.com/maps/search/?api=1&query=x', 'tel:+2010']) {
    const e = target.dispatch(new FakeEvent('click', 90_000, true, anchorTarget(href)));
    assert.equal(e.prevented && e.stopped, true, href);
  }
  // Plain button whose handler would window.open(WhatsApp): the
  // click never reaches the handler, so nothing opens.
  const btn = target.dispatch(new FakeEvent('click', 90_000, true, { closest: () => null }));
  assert.equal(btn.prevented && btn.stopped, true);
  uninstall();
});

check('fresh deliberate taps pass untouched (WhatsApp/Zoom/portal/maps/tel/button)', () => {
  const { target, toasts, uninstall } = setup();
  for (const href of ['https://wa.me/2010?text=hi', 'https://zoom.us/j/1', 'https://gluck.example/parent/x', 'https://www.google.com/maps', 'tel:+2010', 'https://open-meteo.com/']) {
    const e = target.dispatch(new FakeEvent('click', 100_000 - 120, true, anchorTarget(href)));
    assert.equal(e.prevented, false, href);
    assert.equal(e.stopped, false, href);
  }
  const btn = target.dispatch(new FakeEvent('click', 99_950, true, { closest: () => null }));
  assert.equal(btn.prevented || btn.stopped, false);
  assert.equal(toasts.length, 0, 'no toast, no confirm for fresh taps');
  uninstall();
});

check('long-press release / keyboard activation: fresh timestamp allowed', () => {
  const { target, uninstall } = setup();
  // Pressed 3s ago, released now: click timeStamp is release time.
  const e = target.dispatch(new FakeEvent('click', 100_000 - 30, true, { closest: () => null }));
  assert.equal(e.stopped, false);
  uninstall();
});

check('stale pointerdown/touchstart: handlers stopped, native gesture kept', () => {
  const { target, toasts, uninstall } = setup();
  for (const type of ['pointerdown', 'touchstart']) {
    const e = target.dispatch(new FakeEvent(type, 90_000, true, { closest: () => null }));
    assert.equal(e.stopped, true, type);
    assert.equal(e.prevented, false, `${type} must not kill scroll/long-press`);
    const reg = target.listeners.get(type)?.[0];
    assert.equal(reg?.capture, true);
    assert.equal(reg?.passive, true, `${type} passive: cannot block scrolling`);
  }
  assert.equal(toasts.length, 0, 'press suppression is silent; click toasts');
  const fresh = target.dispatch(new FakeEvent('pointerdown', 99_990, true, { closest: () => null }));
  assert.equal(fresh.stopped, false);
  uninstall();
});

check('burst of queued taps: all dropped, one toast; later burst toasts again', () => {
  const { target, toasts, setNow, uninstall } = setup();
  for (let i = 0; i < 6; i += 1) {
    const e = target.dispatch(new FakeEvent('click', 90_000 + i * 100, true, { closest: () => null }));
    assert.equal(e.stopped, true);
  }
  assert.equal(toasts.length, 1, 'throttled');
  setNow(100_000 + 5_000);
  target.dispatch(new FakeEvent('click', 90_000, true, { closest: () => null }));
  assert.equal(toasts.length, 2);
  uninstall();
});

check('uninstall removes every listener', () => {
  const { target, uninstall } = setup();
  uninstall();
  for (const arr of target.listeners.values()) assert.equal(arr.length, 0);
  const e = target.dispatch(new FakeEvent('click', 1, true, { closest: () => null }));
  assert.equal(e.stopped, false);
});

// --- wiring pins -----------------------------------------------------
check('main.tsx installs guard pre-mount; no window.open patch; href never logged', () => {
  const main = readFileSync(new URL('../main.tsx', import.meta.url), 'utf8');
  const guard = readFileSync(new URL('../shared/staleTapGuard.ts', import.meta.url), 'utf8');
  assert.ok(main.includes("installStaleTapGuard();"), 'installed in main.tsx');
  assert.ok(main.indexOf('installStaleTapGuard();') < main.indexOf('createRoot('), 'before React mounts');
  assert.ok(!/window\.open\s*=/.test(guard), 'window.open not monkey-patched');
  assert.ok(!/console\.\w+\([^)]*href/.test(guard), 'href (portal link) never logged');
  assert.ok(guard.includes("{ capture: true }"), 'capture phase');
});

console.log(`stale tap guard ok (${n} checks)`);
