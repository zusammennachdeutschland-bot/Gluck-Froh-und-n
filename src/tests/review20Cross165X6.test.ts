import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// CROSS165 X6: neighbours of FIX165 M/N mobile layout (adjacent sheets /
// bottom bars / targets). Layout-only guards; no package.json wiring here
// (integrator adds: tsx src/tests/review20Cross165X6.test.ts).
const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const del = src('../components/DeleteSessionConfirmModal.tsx');
const notif = src('../components/NotificationsModal.tsx');
const weekly = src('../components/GroupWeeklySessionsPanel.tsx');
const start = src('../components/StartLessonNowModal.tsx');
const deleted = src('../components/RecentlyDeletedModal.tsx');
const lesson = src('../components/LessonControlModal.tsx');

const sub44 = /min-[hw]-\[(?:28|30|32|34|36|38|40|42)px\]/;

// Delete-session sheet footer: flush, opaque, safe-area, 44px buttons
assert.match(del, /px-4 pt-4 pb-safe-bottom border-t border-surface-border bg-surface flex/);
assert.doesNotMatch(del, /bg-slate-50\/50 dark:bg-slate-900\/30/);
assert.equal((del.match(/min-h-\[44px\] px-[45] py-2/g) || []).length, 2);

// Notifications actions bar: text-only ~16px targets -> 44px
assert.equal((notif.match(/min-h-\[44px\] px-2 -mx-2/g) || []).length, 2);

// Group weekly sessions: all 3 bottom sheets capped + internally scrollable
assert.equal((weekly.match(/max-h-\[92dvh\] overflow-y-auto overscroll-contain/g) || []).length, 2);
assert.match(weekly, /max-h-\[88dvh\] overflow-y-auto overscroll-contain flex flex-col/);
assert.doesNotMatch(weekly, sub44);

// Start-lesson-now sheet: no explicit sub-44 targets remain
assert.doesNotMatch(start, sub44);
assert.ok((start.match(/min-h-\[44px\]/g) || []).length >= 10);

// Recently deleted: header action, 6 filter chips, restore + delete rows 44px
assert.equal((deleted.match(/min-h-\[44px\] inline-flex items-center px-3 py-1\.5 rounded-lg/g) || []).length, 6);
assert.equal((deleted.match(/min-h-\[44px\] px-3 py-1\.5 bg-primary-soft/g) || []).length, 5);
assert.equal((deleted.match(/min-h-\[44px\] min-w-\[44px\] inline-flex items-center justify-center p-1\.5/g) || []).length, 5);

// Lesson control neighbours: cycle pencil/pills + call link 44px,
// certificate floating panel clears the gesture/safe area
assert.match(lesson, /ml-auto min-h-\[44px\] min-w-\[44px\] inline-flex/);
assert.match(lesson, /min-w-\[44px\] min-h-\[44px\] text-xs font-black rounded-lg/);
assert.doesNotMatch(lesson, /w-\[30px\] h-\[30px\]/);
assert.match(lesson, /fixed bottom-\[max\(1rem,env\(safe-area-inset-bottom,0px\)\)\] inset-x-4/);

console.log('review20Cross165X6: all checks passed');
