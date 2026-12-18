/**
 * Review20 Mobile UI team 6 — homework + parent-portal screens.
 * Touch targets were below 44px on phones: portal-management button
 * system was h-9/w-9 (36px) incl. search input, homework follow-up
 * icon buttons were p-1/p-1.5 (~22-26px), its tabs/chips py-1..1.5,
 * the dashboard "عرض" widget button had no height at all, homework
 * player mode tabs h-9, Lernstudio homework segmented/alert buttons
 * py-1..1.5, portal language switch min-width 40px and .pp-btn ~38px.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p: string) => fs.readFileSync(path.join(rootDir, p), 'utf8');
const count = (s: string, re: RegExp) => (s.match(re) || []).length;

const mgmt = read('src/pages/ParentPortalManagementPage.tsx');
assert.ok(mgmt.includes("const btnBase = 'min-h-[44px] px-3"), 'portal mgmt btnBase must be 44px');
assert.equal(count(mgmt, /w-11 px-0/g), 2, 'portal mgmt icon buttons must be 44px wide');
assert.ok(!mgmt.includes('h-9'), 'no 36px h-9 targets left in portal mgmt');
assert.ok(mgmt.includes('ps-9 pe-3 h-11'), 'portal mgmt search input must be 44px');

const follow = read('src/components/HomeworkFollowUpModal.tsx');
assert.equal(count(follow, /w-11 h-11 flex items-center justify-center/g), 3,
  'follow-up icon buttons (resend/refresh/external) must be 44px');
assert.ok(!follow.includes('className="p-1 '), 'no p-1 icon buttons left in follow-up');
assert.equal(count(follow, /min-h-\[44px\] px-3 text-xs font-black rounded-md/g), 2,
  'follow-up list tabs must be 44px');

const widget = read('src/components/HomeworkFollowUpWidget.tsx');
assert.ok(widget.includes('min-h-[44px] min-w-[44px]'), 'widget عرض button must be 44px');

const portal = read('src/pages/ParentPortalPage.tsx');
assert.ok(portal.includes('.pp-lswitch button { min-width:44px; min-height:44px;'),
  'portal language switch must be 44px');
assert.ok(portal.includes('.pp-btn { display:inline-flex; align-items:center; justify-content:center; min-height:44px;'),
  'portal .pp-btn must be 44px');
assert.ok(portal.includes('.pp-bar button { min-height:44px;'), 'portal dock buttons must be 44px');

const player = read('src/pages/HomeworkPlayerPage.tsx');
assert.equal(count(player, /flex-1 min-h-\[44px\] rounded-xl/g), 2, 'player mode tabs must be 44px');

assert.ok(player.includes('inline-flex min-h-[44px] items-center gap-2 px-5'), 'player close-page button must be 44px');
assert.equal(count(player, /aria-label="إغلاق التنبيه" className="shrink-0 cursor-pointer w-11 h-11/g), 2, 'player error-dismiss buttons must be 44px');

const lh = read('src/shared/components/LernstudioHomeworkModal.tsx');
assert.equal(count(lh, /min-h-\[44px\] px-3 rounded-md text-xs font-bold/g), 2,
  'homework modal segmented buttons must be 44px');
assert.ok(lh.includes('min-h-[44px] px-3 rounded-lg bg-rose-600'), 'homework modal alert button 44px');

console.log('review20Mobile06Homework: ok');
