/**
 * Cards-to-pages conversion (2026-12-17): the 21 PAGE candidates from
 * cards-to-pages-inventory-20261217.md are dedicated drill-in pages
 * (DrillInPageShell: full-screen page, icon-only 44px back + title, no
 * modal backdrop/card), parent views stay mounted underneath, Android
 * back unwinds the page stack top-first. Prayer card stays
 * expand/long-press. Dead ParentSummaryModal removed. Worship wiring
 * leftovers: DISMISS_WORSHIP ignored, deep-link case 'worship',
 * worship_widget_data in WIDGET_PREFERENCE_KEYS, master-switch wiring.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  registerDrillInPage,
  getDrillInPageCount,
  requestBackStep,
  getDismissableOverlays,
} from '../shared/backNavigation';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(rootDir, rel), 'utf8');

// --- 1. Page stack: topmost page steps back first, one at a time --------
{
  const order: string[] = [];
  const offLesson = registerDrillInPage(() => order.push('lesson'));
  const offReport = registerDrillInPage(() => order.push('parent-report'));
  assert.equal(getDrillInPageCount(), 2);
  assert.equal(requestBackStep(), true, 'back handled by top page');
  assert.deepEqual(order, ['parent-report'], 'nested page unwinds before its parent page');
  offReport();
  assert.equal(requestBackStep(), true);
  assert.deepEqual(order, ['parent-report', 'lesson']);
  offLesson();
  assert.equal(getDrillInPageCount(), 0);
}

// --- 2. Pages are not dismissable overlays; inner modals still are -----
{
  const fakeEl = (attrs: string[], hasClose: boolean) => ({
    hasAttribute: (a: string) => attrs.includes(a),
    classList: { contains: () => false },
    querySelector: () => (hasClose ? {} : null),
  });
  const page = fakeEl(['data-drill-in-page'], true); // page with X buttons inside
  const innerModal = fakeEl([], true);
  const noClose = fakeEl([], false);
  const doc = { querySelectorAll: () => [page, innerModal, noClose] } as unknown as Document;
  const overlays = getDismissableOverlays(doc);
  assert.equal(overlays.length, 1, 'only the inner modal counts as a dismissable overlay');
  assert.equal(overlays[0], innerModal as unknown as Element);
}

// --- 3. All 21 candidates render a drill-in page -----------------------
const PAGES: Array<[string, string]> = [
  ['src/components/LessonControlModal.tsx', 'lesson-report'],
  ['src/components/ArabicParentReportModal.tsx', 'parent-report'],
  ['src/components/WhatsAppDispatchQueueModal.tsx', 'dispatch-queue'],
  ['src/components/HomeworkFollowUpModal.tsx', 'homework-followup'],
  ['src/components/StudentProfileModal.tsx', 'student-profile'],
  ['src/components/GroupProfileModal.tsx', 'group-profile'],
  ['src/components/AiImportModal.tsx', 'ai-import'],
  ['src/components/ContactsUnificationModal.tsx', 'contacts-unify'],
  ['src/components/StudentPhoneSyncModal.tsx', 'student-phone-sync'],
  ['src/components/TeacherAttendanceModal.tsx', 'teacher-attendance'],
  ['src/components/DetailedStaffAttendanceModal.tsx', 'staff-attendance-history'],
  ['src/components/finance/AutoPaymentDetectionCard.tsx', 'auto-payment-detection'],
  ['src/components/GrainRecordingDetailsSheet.tsx', 'recording-details'],
  ['src/shared/components/LernstudioHomeworkModal.tsx', 'lernstudio-homework'],
  ['src/shared/components/LernstudioSetEditorModal.tsx', 'lernstudio-set-editor'],
  ['src/shared/components/LernstudioAiModal.tsx', 'lernstudio-set-ai'],
  ['src/components/certificates/CreateCertificateModal.tsx', 'certificate-create'],
  ['src/components/certificates/AIBackgroundDesignerModal.tsx', 'certificate-backgrounds'],
  ['src/components/BackupModal.tsx', 'backup-restore'],
  ['src/components/DataHealthCenterModal.tsx', 'data-health'],
  ['src/components/sync/SyncCenterModal.tsx', 'sync-center'],
];
assert.equal(PAGES.length, 21, 'exactly the 21 inventory PAGE candidates');
for (const [file, pageId] of PAGES) {
  const src = read(file);
  assert.ok(src.includes('DrillInPageShell'), `${file} must use the page shell`);
  assert.ok(src.includes(`pageId="${pageId}"`), `${file} must render page ${pageId}`);
  assert.ok(src.includes('backLabel='), `${file} page back button needs a localized label`);
}
// Homework follow-up detail is its own page whose back returns to the list.
assert.ok(
  read('src/components/HomeworkFollowUpModal.tsx').includes('pageId="homework-followup-detail"'),
  'homework follow-up detail page (back -> list)'
);
// Guarded closes stay the page onBack (drafts never silently dropped).
assert.ok(read('src/components/ArabicParentReportModal.tsx').includes('onBack={() => void handleRequestClose()}'));
assert.ok(read('src/shared/components/LernstudioSetEditorModal.tsx').includes('onBack={() => void handleRequestClose()}'));
assert.ok(read('src/components/AiImportModal.tsx').includes('onBack={handleClose}'));

// --- 4. Shell contract ---------------------------------------------------
{
  const shell = read('src/shared/components/DrillInPageShell.tsx');
  assert.ok(shell.includes('data-drill-in-page={pageId}'), 'shell marks itself as a page');
  assert.ok(shell.includes('min-w-[44px] min-h-[44px]'), 'icon-only back button is 44px');
  assert.ok(shell.includes('registerDrillInPage'), 'shell registers Android back handling');
  assert.ok(shell.includes('z-[45]'), 'page covers dock (z-40), stays below global modals (z-50)');
  assert.ok(shell.includes('bg-background'), 'page uses theme background, not a backdrop');
  assert.ok(!shell.includes('backdrop-blur'), 'no modal backdrop');
  assert.ok(shell.includes('pt-[env(safe-area-inset-top,0px)]'), 'header clears the status bar');
}

// --- 5. App back handler + worship wiring leftovers ----------------------
{
  const app = read('src/App.tsx');
  assert.ok(app.includes("document.querySelectorAll('[data-drill-in-page]')"), 'back handler sees drill-in pages');
  assert.ok(app.includes('soleOverlay.contains(topPage)'), 'ancestor STAY modal does not pre-empt its page');
  assert.ok(app.includes("actionId === 'DISMISS_WORSHIP'"), 'DISMISS_WORSHIP explicitly ignored');
  assert.ok(app.includes("case 'worship':"), 'deep-link worship case');
  // R23 R30/R31: raw value to the worship parser — `!== false`
  // coerced a persisted 'false'/'off'/0 back ON.
  assert.ok(app.includes('setWorshipMasterEnabled(notificationSettings?.masterEnabled ?? null)'), 'master switch wired to worship');
  assert.ok(!app.includes('notificationSettings?.masterEnabled !== false'), 'no !== false coercion left');
  const widget = read('src/services/widgetService.ts');
  assert.ok(widget.includes("'worship_widget_data'"), 'worship widget key cleared on wipe');
}

// --- 6. Dead ParentSummaryModal removed; prayer card untouched -----------
{
  assert.ok(!fs.existsSync(path.join(rootDir, 'src/components/ParentSummaryModal.tsx')), 'dead modal file removed');
  assert.ok(!read('src/components/LessonControlModal.tsx').includes('ParentSummaryModal'), 'dead import/state removed');
  const prayer = read('src/components/PrayerHomeCard.tsx');
  assert.ok(prayer.includes("requestWorshipSection('tracker')"), 'prayer card long-press still opens worship tracker');
  assert.ok(prayer.includes('}, 500)'), 'prayer card long-press timing unchanged');
  assert.ok(!prayer.includes('DrillInPageShell'), 'prayer card stays a card');
}

console.log('✅ review20Pages: 21 drill-in pages, page-stack back order, overlay exclusion, worship wiring, dead modal removed, prayer card unchanged.');

// ---- Review20 pass2: shell Escape + isolation ----
{
  const shell = read('src/shared/components/DrillInPageShell.tsx');
  assert.ok(shell.includes("e.key === 'Escape'"), 'shell has no Escape');
  assert.ok(shell.includes('window.setTimeout'), 'Escape not deferred past guarded handlers');
  assert.ok(shell.includes('getDismissableOverlays(document).length > 0'),
    'Escape ignores modal/confirm over page');
  assert.ok(shell.includes('shellStack'), 'only top page must answer Escape');
  assert.ok(shell.includes('aria-modal="true"'), 'page not aria-modal');
  assert.ok(shell.includes('role="dialog"'), 'page has no role');
  assert.ok(!shell.includes('<h1'), 'shell title still an h1');
  assert.ok(shell.includes('inert = true'), 'background not inert');
  assert.ok(shell.includes("setAttribute('aria-hidden', 'true')"), 'background visible to SR');
  assert.ok(shell.includes('backBtnRef.current?.focus'), 'focus not moved into page');
  assert.ok(shell.includes('previouslyFocused.focus'), 'focus not restored');
  assert.ok(shell.includes("e.key === 'Tab'"), 'Tab not trapped in page');
  console.log('✅ review20Pages pass2: shell Escape (deferred, top-only), aria-modal, inert background, focus in/out, Tab trap, no shell h1.');
}
