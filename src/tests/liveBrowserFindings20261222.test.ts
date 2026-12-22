import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sanitizeInitialData } from '../services/dataSanitizer.js';
import { interpolateTranslation } from '../utils/translationParams.js';
import { translations } from '../i18n/translations.js';

// Live-browser findings 2026-12-22 (PC, fresh profile, signed out).
const here = dirname(fileURLToPath(import.meta.url));
const src = (rel: string) => readFileSync(join(here, '..', rel), 'utf8');

// #2 fresh profile: missing Lernstudio sets must stay null (not []),
// otherwise AppContext reads [] as corrupt and toasts on first load.
assert.equal(sanitizeInitialData({})['dl_lernstudio_sets'], null,
  'fresh profile: missing sets key must sanitize to null, not []');
// #2 real corrupt value: raw bytes preserved for quarantine, not [].
assert.equal(
  sanitizeInitialData({ dl_lernstudio_sets: 'not-json{{{' })['dl_lernstudio_sets'],
  'not-json{{{', 'corrupt sets raw value must survive sanitize for quarantine');
// #2 valid empty array stays an array (teacher deleted everything).
assert.deepEqual(sanitizeInitialData({ dl_lernstudio_sets: [] })['dl_lernstudio_sets'], []);

// #6 history count: interpolation with params renders the number, and the
// call site must pass params (t() strips {count} when params are omitted).
assert.equal(
  interpolateTranslation(translations.ar.history_results_count, { count: 7 }),
  'نتائج السجل (7 حصة)');
assert.ok(src('components/SessionHistoryView.tsx')
  .includes("t('history_results_count', { count: filteredLessons.length })"),
  'history count call site must pass {count} params');

// #1 web Google sign-in: signInWithPopup must not be preceded by an awaited
// setPersistence (breaks the user-gesture popup allowance -> popup-blocked).
const cloud = src('shared/firebaseCloudSync.ts');
const webBranch = cloud.slice(cloud.indexOf('// 2. WEB & ELECTRON'));
assert.ok(!/await setPersistence\(auth, indexedDBLocalPersistence\)/.test(
  webBranch.slice(0, webBranch.indexOf('signInWithPopup'))),
  'no awaited setPersistence before signInWithPopup');
// #1 popup-blocked gets its own honest message, not the generic failure.
assert.ok(src('components/GoogleCloudSyncCard.tsx').includes('auth/popup-blocked'));
assert.ok(src('components/SetupWizard.tsx').includes('auth/popup-blocked'));
// #1 sidebar tooltip must reflect auth, like the panel does.
const syncBtn = src('components/sync/SyncHeaderButton.tsx');
assert.ok(syncBtn.includes('subscribeTeacherAuth'), 'sidebar status subscribes to auth');
assert.ok(syncBtn.includes('سحابة الواجبات غير متصلة'), 'signed-out label matches panel');

// #2 toast cannot clip: inset-x centering + shrinkable wrapping text.
const toast = src('shared/components/GlobalToast.tsx');
assert.ok(toast.includes('inset-x-4') && toast.includes('min-w-0'),
  'toast uses inset-x centering with min-w-0 text');
// #3 Boody anchors to the corner on desktop, not center-bottom.
assert.ok(src('components/AiAssistantView.tsx').includes('md:[inset-inline-end:1.5rem]'),
  'Boody desktop corner anchor');
// #4 quick actions always visible in sidebar footer, not buried in nav scroll.
const sidebar = src('components/desktop/DesktopSidebar.tsx');
assert.ok(sidebar.indexOf('إجراءات سريعة') > sidebar.indexOf('Footer Controls'),
  'quick actions live in the always-visible footer');
// #7 HOD header derives period range from actual timings.
assert.ok(src('components/HodHubView.tsx').includes('P1 - P\${timings.length}'),
  'HOD timetable header is dynamic');
// #8 worship section grid compacts on desktop; homework follow-up not narrow.
assert.ok(src('components/WorshipView.tsx').includes('xl:grid-cols-6'));
assert.ok(src('components/HomeworkFollowUpModal.tsx').includes('width="wide"'));

console.log('✅ liveBrowserFindings20261222: all checks passed');
