import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  HIDDEN_REDUNDANT_SCREEN_IDS,
  RESTORED_STUDENTS_SCREEN_IDS,
  SHOW_REDUNDANT_SCREENS,
  isRedundantScreenHidden,
} from '../utils/boodyFeatureRegistry';

/**
 * Redundant screens hidden behind Boody (Abdo, 2026-12-20).
 * Entry points hidden, code kept as fallback, one flip restores all.
 * Dock reorder («لا عادي سيبها») and setup wizard («لا خليه») stay.
 */
const read = (p: string) => readFileSync(p, 'utf8');

assert.equal(SHOW_REDUNDANT_SCREENS, false, 'redundant screens hidden by default');
for (const id of HIDDEN_REDUNDANT_SCREEN_IDS) {
  assert.equal(isRedundantScreenHidden(id), true, `${id} hidden`);
}
assert.ok(!(HIDDEN_REDUNDANT_SCREEN_IDS as readonly string[]).includes('reorder_nav'));
assert.ok(!(HIDDEN_REDUNDANT_SCREEN_IDS as readonly string[]).includes('setup_wizard'));

// Restored 2026-12-25 (Abdo: «فين باقي الحاجات و الازرار إللي كانت فوق»):
// the five Schüler top-row buttons are visible again, modals still mounted.
for (const id of RESTORED_STUDENTS_SCREEN_IDS) {
  assert.equal(isRedundantScreenHidden(id), false, `${id} restored`);
  assert.ok(!(HIDDEN_REDUNDANT_SCREEN_IDS as readonly string[]).includes(id), `${id} not hidden`);
}
const studentsView = read('src/components/StudentsView.tsx');
for (const modal of ['<AiImportModal', '<QuickGenderAssignModal', '<StudentPhoneSyncModal', '<ContactsUnificationModal', '<GroupAnalyticsModal']) {
  assert.ok(studentsView.includes(modal), `${modal} still mounted in StudentsView`);
}

// Kept by Abdo's word — no gate in either file.
assert.ok(!read('src/components/ReorderBottomNavModal.tsx').includes('isRedundantScreenHidden'), 'dock reorder kept');
assert.ok(!read('src/components/SetupWizard.tsx').includes('isRedundantScreenHidden'), 'setup wizard kept');

// Functional picker stays (who-to-message in the lesson card).
assert.ok(read('src/components/ScheduleView.tsx').includes('<SelectParentCallModal'), 'parent-call picker kept');

// Every hidden id is actually gated at an entry point.
const gatedSources = [
  'src/components/certificates/CertificateCenter.tsx',
  'src/components/StudentsView.tsx',
  'src/components/AddGroupModal.tsx',
  'src/components/SettingsView.tsx',
  'src/components/SmartBackupCenter.tsx',
  'src/components/ScheduleView.tsx',
  'src/components/HodHubView.tsx',
  'src/components/ZoomIntegrationsManager.tsx',
  'src/components/LessonControlModal.tsx',
  'src/components/BottomNav.tsx',
  'src/components/Header.tsx',
  'src/components/desktop/DesktopSidebar.tsx',
  'src/components/desktop/DesktopTopBar.tsx',
].map(read).join('\n');
for (const id of HIDDEN_REDUNDANT_SCREEN_IDS) {
  assert.ok(gatedSources.includes(`isRedundantScreenHidden('${id}')`), `${id} gated at an entry point`);
}

// Fallbacks stay reachable: free-time route + global search modal
// (Ctrl+K / Boody) are still mounted, only nav/search buttons hid.
assert.ok(read('src/App.tsx').includes("activeTab === 'freeTime'"), 'free-time route kept for Boody');
assert.ok(read('src/App.tsx').includes('<GlobalSearchModal />'), 'global search kept for Ctrl+K/Boody');
// Grain panel still mounts inside collapsed details (auto-match runs).
const lesson = read('src/components/LessonControlModal.tsx');
assert.ok(lesson.includes("open={!isRedundantScreenHidden('grain_matcher')}"), 'grain matcher collapsed, still mounted');

console.log('hidden redundant screens ok');
