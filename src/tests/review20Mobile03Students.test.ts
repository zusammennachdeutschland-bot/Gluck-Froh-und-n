/**
 * Review20 Mobile UI team 3 — students/groups/contacts screens.
 * Mobile-width defects fixed (390px/360px, light/dark/red):
 * - segment tabs ~26px, search input ~30px, filter selects ~30px,
 *   student select-checkbox 24px, kebab menus 36px, menu items ~34px,
 *   bulk-action bar buttons ~30px, group-chip button ~22px and the
 *   move/delete modal buttons were all sub-44px — now >=44px targets
 *   (min-h-[44px], plus min-w-[44px] on icon-only buttons).
 * - same sub-44px pattern across student/group profile, add-student,
 *   add-group, group form, contacts unification, new-group contacts,
 *   phone-sync, cascade-delete, quick-gender, random-picker and
 *   select-parent-call modals (close buttons, chips, inputs, selects,
 *   footer actions) — bumped to >=44px, class-only.
 * - search clear (X) buttons were top-2 inside a now-44px input and
 *   would hang below it — vertically centered, 44px hit area; the
 *   search icon is centered the same way.
 * - checkbox labels in random picker / add-group: 44px label rows,
 *   20px boxes.
 * Inline prose text-links (underline, no padding/bg) intentionally
 * left inline; modal footers were already opaque bg-surface with
 * safe-area bottom padding.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p: string) => fs.readFileSync(path.join(rootDir, p), 'utf8');
const count = (s: string, re: RegExp) => (s.match(re) || []).length;

// Every scope file carries the 44px floor on its interactive elements
// (counts are floors, not exact, so later additions don't break this).
const floors: Record<string, number> = {
  StudentsView: 55,
  StudentProfileModal: 55,
  GroupProfileModal: 35,
  AddStudentModal: 22,
  AddGroupModal: 11,
  GroupForm: 20,
  ContactsUnificationModal: 30,
  NewGroupContactsPromptModal: 6,
  StudentPhoneSyncModal: 15,
  CascadeDeleteGroupModal: 4,
  QuickGenderAssignModal: 8,
  RandomStudentPickerModal: 15,
  SelectParentCallModal: 5,
};
for (const [name, floor] of Object.entries(floors)) {
  const src = read(`src/components/${name}.tsx`);
  assert.ok(count(src, /min-h-\[44px\]/g) >= floor,
    `${name}: expected >=${floor} min-h-[44px] targets, got ${count(src, /min-h-\[44px\]/g)}`);
}

const students = read('src/components/StudentsView.tsx');
// Segment tabs (summary/students/groups/archive) are 44px tall.
assert.equal(count(students, /min-h-\[44px\] py-1 sm:py-1\.5 rounded-lg/g), 4,
  'segment tabs must be 44px');
// Select-checkbox + both kebab menus are 44px squares.
assert.ok(students.includes('min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-1 text-text-muted'),
  'student select checkbox must be a 44px target');
assert.equal(count(students, /min-h-\[44px\] min-w-\[44px\] inline-flex items-center justify-center p-2 rounded-lg/g), 2,
  'student/group kebab menus must be 44px');
// Search clear button centered in the 44px input, not hanging below.
assert.ok(students.includes('min-h-[44px] min-w-[44px] absolute right-0 top-1/2 -translate-y-1/2'),
  'search clear button must be centered with a 44px hit area');
assert.ok(!students.includes('absolute right-2 top-2 text-text-muted/70'),
  'old top-2 search clear positioning remains');
// Bulk-action bar + move modal actions are 44px.
assert.ok(count(students, /min-h-\[44px\] px-3 py-1\.5 bg-primary/g) >= 3,
  'bulk action buttons must be 44px');

const phoneSync = read('src/components/StudentPhoneSyncModal.tsx');
assert.ok(phoneSync.includes('min-h-[44px] min-w-[44px] absolute right-0 top-1/2 -translate-y-1/2'),
  'phone-sync search clear must be centered with a 44px hit area');
// Footer bar stays flush/opaque with safe-area padding.
assert.ok(phoneSync.includes('bg-surface border-t border-surface-border flex flex-wrap'),
  'phone-sync footer must stay opaque');

const contacts = read('src/components/ContactsUnificationModal.tsx');
assert.ok(contacts.includes('pb-[max(10px,env(safe-area-inset-bottom,10px))] sm:px-6 border-t border-surface-border bg-surface'),
  'contacts footer must stay opaque with safe-area padding');

const picker = read('src/components/RandomStudentPickerModal.tsx');
assert.ok(count(picker, /min-h-\[44px\] flex items-center gap-1\.5/g) >= 3,
  'random-picker checkbox labels must be 44px rows');

console.log('ok review20Mobile03Students');
