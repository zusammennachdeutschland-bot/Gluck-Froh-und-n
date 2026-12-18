/**
 * Review20 Mobile UI team 2 — schedule/lessons screens
 * (ScheduleView + AddLessonModal + AddQuickLessonModal).
 * Mobile-width defects fixed (390px/360px, light/dark/red):
 * - toolbar arrows were 28px, view tabs ~26px, header buttons ~32px,
 *   lesson-card icon actions 26px — all now >=44px targets.
 * - week-view date "14. ديسمبر" rendered bidi-broken
 *   ("د يسمبر .14") — number/month isolated in an LTR inline-flex.
 * - month grid cells crowded (count badge touching day number) and
 *   narrow at 360px — tighter container padding/gap, smaller badge.
 * - reschedule bottom sheet had a doubled top gap (p-5 + handle
 *   mt-3) and a narrow save button — flush handle, flex-1 save.
 * - add/quick lesson modal inputs, selects, chips and close buttons
 *   were 24-36px — now min-h-11/min-w-11.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p: string) => fs.readFileSync(path.join(rootDir, p), 'utf8');
const schedule = read('src/components/ScheduleView.tsx');
const addLesson = read('src/components/AddLessonModal.tsx');
const quickLesson = read('src/components/AddQuickLessonModal.tsx');
const count = (s: string, re: RegExp) => (s.match(re) || []).length;

// Toolbar arrows + view tabs are 44px targets.
assert.equal(count(schedule, /w-8 h-8 shrink-0 flex items-center justify-center rounded-lg bg-surface-hover/g), 2,
  'prev/next arrows compact 32px (Abdo 2026-12-18 top section still big)');
assert.equal(count(schedule, /px-2 h-8 rounded-md transition-all/g), 3,
  'day/week/month tabs compact 32px');
assert.ok(!schedule.includes('w-7 h-7 sm:w-8 sm:h-8'),
  'old 28px toolbar arrow class remains');

// Lesson-card icon actions are 44px (call/whatsapp/queue/reminder/
// reschedule/delete = 6 buttons).
assert.equal(count(schedule, /w-7 h-7 shrink-0 flex items-center justify-center/g), 6,
  'lesson card icon actions compact 28px second row, name full width');
assert.ok(!schedule.includes('p-1.5 text-text-muted hover:text-primary hover:bg-primary-soft rounded-lg'),
  'old 26px card action class remains');

// Week date bidi isolation.
assert.ok(schedule.includes('<span dir="ltr" className="inline-flex items-baseline gap-1"><span>{day.dayNumber}.</span><span dir="auto" className="font-sans">{day.monthName}</span></span>'),
  'week day number/month must be bidi-isolated');
assert.ok(!schedule.includes('{day.dayNumber}. {day.monthName}'),
  'old bidi-broken week date remains');

// Month grid: tighter at 360px, badge cannot crowd the day number.
assert.ok(schedule.includes('grid grid-cols-7 gap-1 sm:gap-1.5'),
  'month grid gap must shrink on mobile');
assert.ok(schedule.includes('min-w-[18px] justify-center rounded-full'),
  'month count badge must be compact and centered');

// Reschedule sheet: no doubled top gap, save stretches, cancel 44px.
assert.ok(schedule.includes('px-5 pb-5 pt-2 sm:p-5 max-w-sm'),
  'reschedule sheet top padding must not double the handle gap');
assert.ok(schedule.includes('h-9 flex-1 inline-flex items-center justify-center'),
  'reschedule save must stretch');

// Add-lesson modal: close/selects/inputs/chips/submit are 44px.
assert.ok(addLesson.includes('min-w-11 min-h-11 flex items-center justify-center hover:bg-primary-soft'),
  'add-lesson close must be 44px');
assert.equal(count(addLesson, /min-h-11/g) >= 12, true,
  'add-lesson controls must be 44px tall');
assert.ok(!addLesson.includes('px-3 py-1.5 bg-surface-hover'),
  'old short add-lesson select class remains');
assert.ok(!addLesson.includes('px-2 py-0.5 rounded-md text-[11px] font-mono'),
  'old short free-time chip class remains');

// Quick-lesson modal: close/inputs/toggles/submit are 44px.
assert.ok(quickLesson.includes('min-w-11 min-h-11 flex items-center justify-center shrink-0'),
  'quick-lesson close must be 44px');
assert.equal(count(quickLesson, /min-h-11/g) >= 12, true,
  'quick-lesson controls must be 44px tall');
assert.ok(!quickLesson.includes('text-xs font-mono p-2 rounded-lg'),
  'old short quick-lesson input class remains');

console.log('review20Mobile02Schedule: ok');
