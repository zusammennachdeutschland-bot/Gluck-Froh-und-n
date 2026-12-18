/**
 * Review20 Mobile UI team 10 — Settings (SettingsView +
 * TeacherProfileSection + NotificationSettingsSection).
 * Mobile-width defects fixed:
 * - sub-44px targets everywhere in settings subpages (36px family
 *   tabs / preview + dev-contact buttons, 34px payment copy, 36px
 *   message tabs, ~24px copy/filter/placeholder chips, 26px
 *   inspiration icon buttons, 28px profile/notification back
 *   buttons, 20px/16px switches, 16px category checkboxes,
 *   ~20px tone-test / queue-delete buttons).
 * - switches had no switch semantics; shade/family/language/theme
 *   selection was colour-only on mobile.
 * - shade names truncated at 10px; family tabs used emoji icons.
 * - profile header (back+title+save) and working-hours rows, and
 *   the notification master row, could squeeze/overflow at 360px.
 * - inspiration message list was a nested 50vh scroller on phones.
 * - settings inputs were 12px/~34px tall on phones.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (f: string) => fs.readFileSync(path.join(rootDir, 'src/components', f), 'utf8');
const settings = read('SettingsView.tsx');
const profile = read('TeacherProfileSection.tsx');
const notif = read('NotificationSettingsSection.tsx');
const count = (s: string, re: RegExp) => (s.match(re) || []).length;

// No sub-44px min-height remains in the three owned files.
for (const [name, src] of [['SettingsView', settings], ['TeacherProfileSection', profile], ['NotificationSettingsSection', notif]] as const) {
  assert.equal(count(src, /min-h-\[(?:[0-9]|[0-3][0-9]|4[0-3])px\]/g), 0, `${name}: sub-44px min-h remains`);
  assert.ok(!/p-1\.5 rounded-lg[^"`]*cursor-pointer/.test(src), `${name}: 26-28px p-1.5 button remains`);
}

// Appearance: 44px family tabs with colour dots, not emoji.
assert.equal(count(settings, /w-11 h-11 rounded-xl text-sm/g), 2, 'family tabs must be 44px');
assert.ok(!settings.includes('🎨') && !settings.includes('{fam.icon}'), 'emoji family icons remain');
assert.ok(settings.includes('fam.shades[2]?.hex'), 'family dot colour missing');
assert.ok(settings.includes('aria-pressed={isActive}'), 'family tab pressed state missing');
// Shade names wrap at 11px instead of truncating at 10px.
assert.ok(settings.includes('text-[11px] leading-tight text-text-muted w-full text-center font-medium group-hover:text-text-main break-words'),
  'shade label must wrap');
assert.ok(settings.includes('aria-pressed={isSelected}'), 'shade/language/theme pressed state missing');
// Preview switch: 44px target + switch semantics.
assert.ok(settings.includes('role="switch"') && settings.includes('aria-checked={previewSwitchOn}'),
  'preview switch semantics missing');
assert.ok(!settings.includes('w-10 h-5 rounded-full relative'), '20px preview switch remains');

// Messages/inspiration chips and icon buttons are 44px.
assert.ok(settings.includes('min-h-[44px] bg-surface hover:bg-primary hover:text-primary-fg px-2.5'),
  'placeholder chips must be 44px');
assert.equal(count(settings, /min-h-\[44px\] min-w-\[44px\] flex items-center justify-center rounded-lg/g), 3,
  'inspiration icon buttons must be 44px');
assert.ok(settings.includes('sm:max-h-[50vh] sm:overflow-y-auto'), 'nested mobile scroller remains');
// Phone inputs: 44px + 14px (desktop keeps 12px).
assert.equal(count(settings, /min-h-\[44px\] px-3 py-2 bg-surface border border-surface-border rounded-xl text-sm sm:text-xs font-mono/g), 6,
  'payment inputs must be 44px/14px on phones');

// Profile: wrapping header, full-width mobile save, 44px back/inputs.
assert.ok(profile.includes('flex flex-wrap items-center justify-between gap-2 pb-2.5'),
  'profile header must wrap');
assert.ok(profile.includes('w-full sm:w-auto min-h-[44px] px-4 py-2 rounded-xl bg-primary'),
  'profile save must be full-width 44px on phones');
assert.equal(count(profile, /w-full min-h-\[44px\] px-3 py-2 bg-surface-hover/g), 6,
  'profile inputs must be 44px');
assert.ok(profile.includes('flex flex-wrap items-center justify-between gap-x-2 gap-y-1 min-h-[44px] p-2'),
  'working-hours rows must wrap');
assert.equal(count(profile, /min-h-\[44px\] min-w-0 px-2 py-1 rounded-lg/g), 2,
  'working-hours time inputs must be 44px');
assert.ok(!profile.includes('text-[9px]'), '9px profile badge remains');

// Notifications: real switches, 44px chips/checkbox targets.
assert.equal(count(notif, /role="switch"/g), 2, 'both notification switches need semantics');
assert.ok(!notif.includes('h-5 w-10') && !notif.includes('h-4 w-8'), 'tiny switch track remains');
assert.equal(count(notif, /min-h-\[44px\] min-w-\[44px\] -me-2 flex items-center justify-center cursor-pointer shrink-0/g), 6,
  'category checkboxes need 44px label targets');
assert.ok(!notif.includes('w-4 h-4 cursor-pointer'), '16px checkbox remains');
assert.ok(notif.includes('min-w-0 flex-1">\n                        <span className="font-semibold text-text-main block truncate"'),
  'queue item title must be shrinkable');
for (const src of [profile, notif]) {
  assert.ok(src.includes("aria-label={_t('العودة للإعدادات'"), 'back button needs a name');
  assert.ok(src.includes('min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl'),
    'back button must be 44px');
}

console.log('review20Mobile10Settings: all checks passed');
