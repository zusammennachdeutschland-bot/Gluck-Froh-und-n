/**
 * Review20 Mobile UI team 5 — REPORTS / teilen (ReportsView,
 * ArabicParentReportModal, WhatsAppDispatchQueueModal). Mobile-width
 * defects fixed:
 * - ReportsView: share/PDF, filter pills and mark-paid were 18–28px
 *   targets; German filter labels could overflow the pill row.
 *   Cancelling the native share sheet overwrote the clipboard.
 * - Teilen: mode/attendance toggles were 44×40 with title-only labels;
 *   style segments, portal/group copy buttons (28px), confirm yes/no,
 *   recording link buttons and inputs were sub-44; the saved group-link
 *   label was shrink-0 and wider than a phone card (clipped in RTL).
 * - Queue: control-strip segments/selects, confirm/skip/copy/list,
 *   filter tabs, row copy and mark-all/reset were sub-44; session
 *   select could outgrow the card with a long group name; preview
 *   header and student-list header could squeeze/overflow in German.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (f: string) => fs.readFileSync(path.join(rootDir, 'src/components', f), 'utf8');
const reports = read('ReportsView.tsx');
const teilen = read('ArabicParentReportModal.tsx');
const queue = read('WhatsAppDispatchQueueModal.tsx');
const count = (s: string, re: RegExp) => (s.match(re) || []).length;

// --- ReportsView ---
assert.equal(count(reports, /min-h-\[44px\] rounded-lg transition-all flex items-center gap-1\.5 cursor-pointer shadow-2xs shrink-0/g), 2,
  'share/PDF buttons must be 44px');
assert.ok(reports.includes('flex flex-wrap items-center gap-1 bg-surface-hover/80'),
  'filter pill row must wrap (German labels)');
assert.equal(count(reports, /px-2\.5 py-0\.5 min-h-\[44px\] rounded transition-all cursor-pointer/g), 4,
  'all 4 filter pills must be 44px');
assert.ok(reports.includes('px-3 py-1 min-h-[44px] bg-primary'),
  'mark-paid must be 44px');
// Share-sheet cancel is a decision: no clipboard overwrite, no toast.
assert.ok(reports.includes("if ((err as { name?: string })?.name === 'AbortError') return;"),
  'share cancel must return before the copy fallback');

// --- Teilen (ArabicParentReportModal) ---
assert.ok(!teilen.includes('w-11 h-10 rounded-full'),
  'mode/attendance toggles must not stay 44x40');
assert.equal(count(teilen, /w-11 h-11 min-h-\[44px\] rounded-full/g), 3,
  'mode switch (2) + attendance (1) must be 44x44');
assert.ok(teilen.includes("aria-pressed={activeTab === 'individual'}")
  && teilen.includes("aria-pressed={activeTab === 'bulk'}")
  && teilen.includes('aria-pressed={currentStAtt === status}'),
  'icon toggles need aria-pressed, not title only');
assert.equal(count(teilen, /px-2\.5 py-0\.5 min-h-\[44px\] text-\[10px\] font-black rounded-md/g), 4,
  'report-style segments must be 44px');
assert.ok(teilen.includes('inline-flex flex-wrap items-center p-0.5 bg-surface border border-surface-border rounded-lg shadow-2xs max-w-full'),
  'style segment row must wrap inside the card');
// Saved-link rows: label wraps, link truncates, button is 44px.
assert.equal(count(teilen, /mt-2 flex flex-wrap items-center gap-2 bg-emerald-50/g), 2,
  'portal/group link rows must wrap');
assert.ok(!/emerald-800 dark:text-emerald-200 shrink-0/.test(teilen),
  'saved-link label must not be shrink-0 (wider than a phone card)');
assert.equal(count(teilen, /shrink-0 w-11 h-11 min-h-\[44px\] rounded-lg bg-surface/g), 2,
  'portal copy / group open buttons must be 44px');
// Recording inputs leave room for both 44px buttons; part 1 matches part 2.
assert.equal(count(teilen, /pr-\[6\.5rem\] py-2 min-h-\[48px\]/g), 2,
  'recording inputs must clear two 44px buttons');
assert.ok(!teilen.includes('className="p-1 text-primary hover:text-primary-hover'),
  'part-1 recording link button must not stay ~22px');
// Confirm yes/no is the send decision — 48px.
assert.ok(teilen.includes('flex-1 py-1.5 px-2 min-h-[48px] bg-primary'),
  'teilen confirm-yes must be 48px');

// --- Queue (WhatsAppDispatchQueueModal) ---
assert.equal(count(queue, /px-2\.5 py-0\.5 min-h-\[44px\] rounded-md cursor-pointer/g), 3,
  'date segments must be 44px');
assert.equal(count(queue, /min-h-\[44px\] min-w-0 max-w-full bg-surface-hover/g), 2,
  'session/template selects must be 44px and never outgrow the card');
assert.equal(count(queue, /min-h-\[52px\] rounded-xl text-xs sm:text-sm font-black/g), 2,
  'send + group-send must be 52px');
assert.equal(count(queue, /flex-1 py-1\.5 px-2 min-h-\[48px\]/g), 9, // 8 confirm + MCP send
  'all queue confirm yes/no pairs must be 48px');
assert.equal(count(queue, /px-2 py-0\.5 min-h-\[44px\] rounded-md cursor-pointer/g), 4,
  'student-list filter tabs must be 44px');
assert.ok(queue.includes('flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs font-bold text-text-muted'),
  'preview header must wrap (German labels)');
assert.ok(queue.includes('w-11 h-11 min-h-[44px] flex items-center justify-center rounded-md text-text-muted'),
  'row copy button must be 44px');
assert.ok(queue.includes('min-h-[44px] px-2'),
  'mark-all/reset/edit text buttons must be 44px');

console.log('review20Mobile05Reports: all checks passed');
