/**
 * Dock dead during hang (2026-12-23, Abdo tapping the bottom bar,
 * nothing responding; prayer countdown frozen, scroll still works).
 *
 * Frozen countdown + working scroll = main thread stalled in long
 * tasks (compositor scroll survives, JS timers/input do not). Every
 * dock tap therefore queues > STALE_TAP_MS and the stale-tap guard
 * (2026-12-22 hang fix) discarded it at dispatch — and the next tap,
 * and the next: while the stall lasts the dock can NEVER respond,
 * even though a queued dock tap is safe (fixed chrome, same tabs on
 * every screen, reversible navigation) and is his escape hatch off
 * a heavy screen. Pre-guard the tap executed late but correctly.
 *
 * Fix pinned here: stable navigation chrome marked
 * data-stale-tap-exempt (the dock wrapper in BottomNav) is never
 * dropped, press or click; everything else keeps the guard,
 * including a leaving-app anchor even inside an exempt container.
 * Also pins why Boody's peek cannot intercept dock touches: peek
 * button z-35 sits BEHIND the dock (z-40) and the z-41 hands layer
 * is pointer-events-none.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installStaleTapGuard } from '../shared/staleTapGuard';

let n = 0;
const check = (name: string, fn: () => void) => {
  fn();
  n += 1;
  console.log(`ok ${n} - ${name}`);
};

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
  listeners = new Map<string, Listener[]>();
  addEventListener(type: string, fn: Listener) {
    const arr = this.listeners.get(type) ?? [];
    arr.push(fn);
    this.listeners.set(type, arr);
  }
  removeEventListener(type: string, fn: Listener) {
    this.listeners.set(type, (this.listeners.get(type) ?? []).filter((l) => l !== fn));
  }
  dispatch(e: FakeEvent) {
    for (const fn of this.listeners.get(e.type) ?? []) fn(e);
    return e;
  }
}

// Element stand-ins: closest() answers like the real dock DOM —
// dock tab button inside [data-stale-tap-exempt], no anchor;
// page button with neither; external anchor inside exempt chrome.
const dockTabTarget = {
  closest: (s: string) => (s === '[data-stale-tap-exempt]' ? {} : null),
};
const pageButtonTarget = { closest: () => null };
const exemptExternalAnchorTarget = {
  closest: (s: string) =>
    s === '[data-stale-tap-exempt]'
      ? {}
      : s === 'a[href]'
        ? { href: 'https://open-meteo.com/', target: '_blank', hasAttribute: () => false }
        : null,
};

function setup() {
  const target = new FakeTarget();
  const toasts: string[] = [];
  const uninstall = installStaleTapGuard({
    target: target as never,
    now: () => 100_000,
    notify: (m) => toasts.push(m),
    lang: () => 'ar',
    origin: () => 'https://gluck.example',
  });
  return { target, toasts, uninstall };
}

// Queued 2.5s behind a stalled main thread: exactly Abdo's dock tap.
const QUEUED_AT = 100_000 - 2_500;

check('stale queued dock tap executes (escape hatch), no toast', () => {
  const { target, toasts, uninstall } = setup();
  const e = target.dispatch(new FakeEvent('click', QUEUED_AT, true, dockTabTarget));
  assert.equal(e.prevented, false, 'dock click not prevented');
  assert.equal(e.stopped, false, 'dock click reaches React handler');
  assert.equal(toasts.length, 0, 'no "old tap" toast for the dock');
  uninstall();
});

check('stale queued dock pointerdown/touchstart pass (long-press menu still arms)', () => {
  const { target, uninstall } = setup();
  for (const type of ['pointerdown', 'touchstart']) {
    const e = target.dispatch(new FakeEvent(type, QUEUED_AT, true, dockTabTarget));
    assert.equal(e.stopped, false, type);
    assert.equal(e.prevented, false, type);
  }
  uninstall();
});

check('repeated dock taps during a continuing stall all execute', () => {
  const { target, uninstall } = setup();
  for (let i = 0; i < 5; i += 1) {
    const e = target.dispatch(new FakeEvent('click', QUEUED_AT + i * 300, true, dockTabTarget));
    assert.equal(e.stopped, false, `tap ${i}`);
  }
  uninstall();
});

check('guard unchanged off the dock: stale page button still dropped', () => {
  const { target, toasts, uninstall } = setup();
  const e = target.dispatch(new FakeEvent('click', QUEUED_AT, true, pageButtonTarget));
  assert.equal(e.prevented && e.stopped, true);
  assert.equal(toasts.length, 1);
  uninstall();
});

check('exemption never covers a leaving-app anchor, even inside exempt chrome', () => {
  const { target, uninstall } = setup();
  const e = target.dispatch(new FakeEvent('click', QUEUED_AT, true, exemptExternalAnchorTarget));
  assert.equal(e.prevented && e.stopped, true, 'external ejection still impossible');
  uninstall();
});

check('wiring: BottomNav dock wrapper is exempt; Boody peek stays behind dock, hands pointer-none', () => {
  const nav = readFileSync(new URL('../components/BottomNav.tsx', import.meta.url), 'utf8');
  assert.ok(nav.includes('data-stale-tap-exempt'), 'dock wrapper marked exempt');
  const boody = readFileSync(new URL('../components/AiAssistantView.tsx', import.meta.url), 'utf8');
  assert.ok(boody.includes('fixed z-[35]'), 'peek button behind dock z-40');
  assert.ok(/z-\[41\][^"]*pointer-events-none/.test(boody), 'hands layer cannot intercept touches');
});

console.log(`dock stale-tap exempt ok (${n} checks)`);
