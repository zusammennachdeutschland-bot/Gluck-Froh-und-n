/**
 * Device video 2026-12-23: prayer countdown «in 02:30:48» frozen for
 * 10s while native scroll worked. Root cause: PrayerCountdownText's
 * 1s interval early-returned on `document.hidden`, and its only
 * resume path (visibilitychange) was gated on `!document.hidden`
 * too. Android WebView can keep reporting hidden while the app is
 * visibly in the foreground (returning from an overlay / adhan /
 * external activity) without ever re-firing visibilitychange, so
 * the guard froze the countdown indefinitely even though JS timers
 * were running. The browser already throttles intervals in a truly
 * hidden page, and the tick re-renders one text node recomputed
 * from Date.now(), so the tick must be unconditional and resume
 * signals (visibility / pageshow / focus / Capacitor appStateChange)
 * must tick without consulting document.hidden.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const card = readFileSync(
  new URL('../components/PrayerHomeCard.tsx', import.meta.url), 'utf8');

const start = card.indexOf('const PrayerCountdownText');
const end = card.indexOf('export const PrayerHomeCard');
assert.ok(start >= 0 && end > start, 'PrayerCountdownText block found');
const countdown = card.slice(start, end);

// The freeze: no document.hidden gate anywhere in the countdown tick
// or its resume handlers.
assert.ok(!countdown.includes('document.hidden'),
  'countdown tick/resume must not consult document.hidden (stuck-hidden WebView froze it)');

// 1s interval still isolated in the child, deps only the primitive
// targetMs (parent re-renders / new onRollover closure must not
// reset the interval).
assert.ok(countdown.includes('window.setInterval'), 'countdown interval present');
assert.ok(countdown.includes('window.setInterval(tick, 1000)'),
  'countdown ticks every second');
assert.ok(countdown.includes('}, [targetMs]);'),
  'interval effect deps are [targetMs] only');
assert.ok(card.includes('targetMs={next.time.getTime()}'),
  'targetMs is a stable primitive, not a fresh Date/object identity');

// Resume catch-up from every signal, none gated on visibility state.
for (const signal of ['visibilitychange', 'pageshow', 'focus', 'appStateChange']) {
  assert.ok(countdown.includes(signal), `countdown resumes on ${signal}`);
}
assert.ok(countdown.includes('isActive'),
  'Capacitor resume only ticks when the app becomes active');

// Render recomputes from the wall clock, so any stall self-corrects
// on the next tick instead of drifting.
assert.ok(countdown.includes(
  'formatCountdown(Math.max(0, targetMs - Date.now()))'),
  'countdown text recomputed from Date.now()');

// Parent 30s refresh: same stuck-hidden root cause would leave the
// prayer name/scene stale; its interval/resume are unconditional too
// (weather fetch keeps its own hidden guard — network, not display).
const parentTick = card.slice(card.indexOf('Perf 2026-12-22: countdown seconds tick'));
const parentBlock = parentTick.slice(0, parentTick.indexOf('const now = new Date();'));
assert.ok(!parentBlock.includes('document.hidden'),
  'parent 30s refresh must not consult document.hidden');

console.log('prayerCountdownFrozen20261223: all assertions passed');
