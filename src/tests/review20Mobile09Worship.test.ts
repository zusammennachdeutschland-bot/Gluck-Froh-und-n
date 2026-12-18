/**
 * Review20 Mobile UI team 9 — worship pages (WorshipView only;
 * PrayerHomeCard is another team's). Mobile-width defects:
 * - settings label+select+toggle rows overflowed the card and the
 *   toggle clipped under page overflow-x-hidden (RTL) — rows and
 *   control groups wrap, selects can shrink.
 * - race board long names squeezed the score — truncate + shrink-0.
 * - checklist cells had no padding (wrapped Arabic touched borders).
 * - hisn repeat-tap counter was a bare 44px target with no feedback.
 * - quran ayah buttons were inline-block boxes, breaking mushaf
 *   justification/flow for long ayahs — now inline text.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const view = fs.readFileSync(path.join(rootDir, 'src/components/WorshipView.tsx'), 'utf8');
const count = (re: RegExp) => (view.match(re) || []).length;

// Settings rows wrap; label can shrink.
assert.ok(view.includes('flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 min-h-[44px]'),
  'settings Row must wrap on narrow phones');
assert.ok(view.includes('text-sm font-bold text-text-main min-w-0'),
  'settings Row label must be shrinkable');
// Every worship select can shrink inside its row (5 settings + surah).
assert.equal(count(/min-w-0 max-w-full rounded-lg border border-surface-border bg-surface px-2 text-sm/g), 6,
  'all px-2 worship selects need min-w-0 max-w-full');
assert.equal(count(/min-w-0 max-w-full min-h-\[44px\] rounded-lg border border-surface-border bg-surface px-1/g), 2,
  'azkar hour selects need min-w-0 max-w-full');
// Select+toggle groups wrap as a unit, end-aligned.
assert.equal(count(/flex flex-wrap items-center justify-end gap-2 min-w-0/g), 3,
  'before-prayer / azkar-interval / sahoor groups must wrap');
// No bare non-wrapping settings row remains.
assert.ok(!view.includes('flex items-center justify-between gap-3 py-2 min-h-[44px]'),
  'old non-wrapping Row class remains');

// Race board: name truncates, rank + score never squeeze.
assert.ok(view.includes('flex-1 min-w-0 truncate font-black text-text-main'),
  'race board name must truncate');
assert.ok(view.includes('font-black text-primary shrink-0'),
  'race board score must not squeeze');
assert.ok(view.includes('flex-1 min-w-0 min-h-[44px] rounded-lg'),
  'race rename input must be shrinkable');

// Checklist cells padded + tap feedback (items + Kahf + fasting).
assert.equal(count(/px-1\.5 py-2 leading-tight rounded-xl border text-xs font-bold cursor-pointer/g), 3,
  'checklist/Kahf/fasting cells need padding');
assert.ok(count(/active:scale-\[0\.98\] transition-transform/g) >= 3,
  'checklist cells need tap feedback');

// Hisn counter: 56px repeat-tap target with feedback, done stays inert.
assert.ok(view.includes('w-full min-h-[56px] rounded-xl font-black'),
  'hisn counter target must be 56px');
assert.ok(view.includes("cursor-pointer active:scale-[0.99] transition-transform"),
  'hisn counter needs tap feedback');

// Quran ayahs flow inline like mushaf text.
assert.ok(view.includes('className="inline cursor-pointer hover:bg-primary-soft rounded px-0.5"'),
  'ayah buttons must be inline, not inline-block boxes');

// Quiet duration buttons keep padding when labels wrap to two lines.
assert.ok(view.includes('flex-1 px-1 py-1.5 leading-tight text-xs font-bold'),
  'quiet duration buttons need wrap padding');

console.log('review20Mobile09Worship: all checks passed');
