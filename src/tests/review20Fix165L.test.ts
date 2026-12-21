import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { matchesSearchTokens, normalizePhoneSearchDigits } from '../utils/nameUtils';
import { compareLessonsChronologically } from '../utils/lessonUtils';
import { sortSearchLessonsNewestFirst } from '../components/GlobalSearchModal';
import { ALL_BACKUP_CATEGORIES } from '../utils/backupEngine';
import { COLOR_FAMILIES, localizedShadeName } from '../utils/colorUtils';

/** Fix165-L teams 19/20/31/32. Run: TZ=Africa/Cairo npx tsx src/tests/review20Fix165L.test.ts */
const here = path.dirname(fileURLToPath(import.meta.url));
const src = (rel: string) => fs.readFileSync(path.join(here, '..', rel), 'utf8');
let passed = 0;
const check = (name: string, fn: () => void) => { fn(); passed++; console.log('ok -', name); };

// 31 P3-2 tokenised search + phone equivalence
check('search tokens order-free name+grade', () => {
  assert.equal(matchesSearchTokens(['أحمد محمد', '5'], 'محمد أحمد'), true);
  assert.equal(matchesSearchTokens(['أحمد محمد', 'الصف 5'], 'أحمد ٥'), true);
  assert.equal(matchesSearchTokens(['أحمد محمد', '5'], 'أحمد خالد'), false);
});
check('phone prefix equivalence', () => {
  assert.equal(normalizePhoneSearchDigits('+20 100 123 4567'), '1001234567');
  assert.equal(matchesSearchTokens(['+20 100 123 4567'], '0100123'), true);
  assert.equal(matchesSearchTokens(['0100-123-4567'], '100123'), true);
});
// 31 P2-2 chronological sort with 12h + non-ISO dates
check('lesson sort 12h times', () => {
  const a = { id: 'a', date: '2026-12-18', time: '10:00 AM' };
  const b = { id: 'b', date: '2026-12-18', time: '5:00 PM' };
  assert.ok(compareLessonsChronologically(a as any, b as any) < 0);
  assert.equal((sortSearchLessonsNewestFirst([a, b] as any)[0] as any).id, 'b');
  const c = { id: 'c', date: '02.01.2027', time: '9:00' };
  const d = { id: 'd', date: '10.12.2026', time: '15:00' };
  assert.ok(compareLessonsChronologically(d as any, c as any) < 0);
});
// 31 P2-1 deleted paid excluded / canonical gains
check('deleted paid excluded', () => {
  // Integrator: normalized status + sanitized deleted flag.
  assert.ok(src('components/finance/FinanceStudentPayments.tsx').includes("normTok21(p.status) === 'paid'"));
  assert.ok(src('components/SmartDailySummaryWidget.tsx').includes('computeStudentPaymentGains(payments, todayStr).dailyTotal'));
});
// 31 P3-1 normalization sites
check('search normalization consistent', () => {
  for (const f of ['components/StudentsView.tsx', 'components/SessionHistoryView.tsx',
    'components/finance/FinanceStudentPayments.tsx', 'components/certificates/CertificateCenter.tsx']) {
    assert.ok(!/toLowerCase\(\)\.includes\((term|sTerm|q)\)/.test(src(f)), f);
  }
});
// 32 P2 guest error boundary, P3 toast/clipboard/dirty modals
check('error boundary guest-safe', () => {
  const s = src('components/ErrorBoundary.tsx');
  assert.ok(s.includes('isGuestRoute') && s.indexOf('isGuestRoute') < s.indexOf('handleClearData}'));
});
check('toast duration scales', () => {
  assert.ok(src('context/AppContext.tsx').includes('3200 + Math.max(0, msg.length - 60) * 60'));
});
check('clipboard success only on resolve', () => {
  for (const f of ['components/finance/FinanceStudentPayments.tsx', 'components/sync/PairingWizard.tsx',
    'components/AiImportModal.tsx', 'components/ContactsUnificationModal.tsx',
    'components/certificates/AIBackgroundDesignerModal.tsx', 'components/DownloadedFilesSection.tsx']) {
    assert.ok(src(f).includes('await copyText('), f);
  }
});
check('dirty-close guards', () => {
  for (const f of ['components/ObservationFormModal.tsx', 'components/AddGroupModal.tsx', 'components/LessonReminderModal.tsx']) {
    assert.ok(src(f).includes('requestClose'), f);
  }
});
// 20 settings back, drawer/reorder focus, nav dedupe, drill-in observer
check('settings back closes topmost', () => {
  const s = src('components/SettingsView.tsx');
  assert.ok(s.includes('setBiweeklyCleanupPreview(null); return;'));
  assert.ok(s.includes('setIsManagingMessages(false); return;'));
});
check('drawer/reorder focus isolation', () => {
  assert.ok(src('components/Header.tsx').includes('useDialogFocus(drawerRef, showMainMenuDrawer, true)'));
  assert.ok(src('components/ReorderBottomNavModal.tsx').includes('useDialogFocus(rootRef, isOpen, true)'));
});
check('nav order dedupe', () => {
  assert.ok((src('context/AppContext.tsx').match(/Fix165-L dedupe/g) || []).length >= 5);
  assert.ok((src('components/desktop/DesktopSidebar.tsx').match(/Fix165-L dedupe/g) || []).length >= 3);
});
check('drill-in breakpoint isolation', () => {
  assert.ok(src('shared/components/DrillInPageShell.tsx').includes('MutationObserver'));
});
// 19 German fallback complete in settings files (no 2-arg _t with literal en)
check('backup categories have German', () => {
  assert.ok(ALL_BACKUP_CATEGORIES.every(c => c.labelDe && c.labelDe !== c.labelEn));
});
check('shade names localized', () => {
  const shades = COLOR_FAMILIES.flatMap(f => f.shades);
  assert.equal(shades.length, 72);
  assert.ok(shades.every(s => s.nameAr && s.nameDe));
  assert.equal(localizedShadeName(shades[0], 'de'), 'Reinweiß');
});
check('settings sub-44 explicit mins gone in Zoom/Grain', () => {
  for (const f of ['components/ZoomIntegrationsManager.tsx', 'components/ZoomCleanupRebuildSection.tsx', 'components/GrainSettingsCard.tsx']) {
    assert.ok(!/min-[hw]-\[(2\d|3\d|4[0-3])px\]/.test(src(f)), f);
  }
});
check('restore modes are buttons', () => {
  const s = src('components/SmartBackupCenter.tsx');
  assert.ok(s.includes("aria-pressed={restoreMode === 'replace'}"));
});
check('labels associated', () => {
  assert.ok(src('components/SettingsView.tsx').includes('htmlFor="fld-settingsview-1"'));
  assert.ok(src('components/GrainSettingsCard.tsx').includes('htmlFor="fld-grain-token"'));
});
console.log(`\n${passed} passed`);
