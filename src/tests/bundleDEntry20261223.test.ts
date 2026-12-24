/**
 * Bundle team D entry reduction (2026-12-23).
 *
 * Pins the lazy boundaries so the heavy non-home modules cannot creep
 * back into the entry chunk through a static import, and pins the
 * shared status-token lookup against the per-consumer deltas of the
 * six ~44 KB dictionary copies it replaced (exact equivalence for
 * every key was verified at generation time against the originals).
 *
 * Run: tsx src/tests/bundleDEntry20261223.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  lookupPaymentAlertsToken,
  lookupTimelineCardToken,
  lookupTodaysTimelineToken,
  lookupDailyLessonToken,
  lookupDashboardStatsToken,
  lookupWidgetToken,
} from '../shared/statusTokenSynonymsD';

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
};
const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

check('token lookups: shared entries resolve for every consumer', () => {
  for (const lookup of [
    lookupPaymentAlertsToken,
    lookupTimelineCardToken,
    lookupTodaysTimelineToken,
    lookupDailyLessonToken,
    lookupDashboardStatsToken,
    lookupWidgetToken,
  ]) {
    assert.equal(lookup('تم_استلام_الكاش'), 'paid');
    assert.equal(lookup('money_is_in'), 'paid');
    assert.equal(lookup('bill_still_open'), 'not_paid');
    assert.equal(lookup('__definitely_unknown_token__'), undefined);
  }
});

check('token lookups: per-consumer deltas stay exact (absent key = identity)', () => {
  // Keys present in the PaymentAlerts copy but absent from a consumer's
  // own copy must NOT newly resolve for that consumer.
  assert.equal(lookupPaymentAlertsToken('نعم'), 'yes');
  assert.equal(lookupTimelineCardToken('نعم'), undefined);
  assert.equal(lookupWidgetToken('نعم'), undefined);
  assert.equal(lookupTodaysTimelineToken('نعم'), 'yes');
  assert.equal(lookupPaymentAlertsToken('استثمار'), 'investment');
  assert.equal(lookupTodaysTimelineToken('استثمار'), undefined);
  assert.equal(lookupDailyLessonToken('استثمار'), undefined);
  assert.equal(lookupTimelineCardToken('استثمار'), 'investment');
});

check('grainSummaryComposer loads aiLogicService dynamically only', () => {
  const s = src('services/grainSummaryComposer.ts');
  assert.ok(!/^import \{ generateAiText \} from '\.\/aiLogicService';/m.test(s));
  assert.ok(s.includes("await import('./aiLogicService')"));
});

check('portal publisher hook loads the snapshot builder dynamically only', () => {
  const s = src('hooks/useParentPortalSnapshotPublisher.ts');
  assert.ok(!s.includes("from '../services/parentPortalSnapshotPublisher'"));
  assert.ok(s.includes("await import('../services/parentPortalSnapshotPublisher')"));
});

check('App lazy-loads desktop chrome, OTA banner and teacher-command host', () => {
  const s = src('App.tsx');
  for (const mod of [
    './components/desktop/DesktopSidebar',
    './components/desktop/DesktopTopBar',
    './components/desktop/DesktopDashboard',
    './components/OtaApprovalBanner',
    './components/TeacherCommandHost',
  ]) {
    assert.ok(s.includes(`React.lazy(() => import('${mod}')`), mod);
    assert.ok(!new RegExp(`^import .* from '${mod.replace(/\//g, '\\/')}';`, 'm').test(s), mod);
  }
  assert.ok(!s.includes("from './services/teacherCommandListener'"));
  assert.ok(!s.includes("from './shared/appUpdate'"));
  assert.ok(!s.includes("from './services/migrationService'"));
});

check('tap-only modals are lazy in their home parents', () => {
  const cases: Array<[string, string]> = [
    ['components/Header.tsx', './NotificationsModal'],
    ['components/Header.tsx', './sync/SyncCenterModal'],
    ['components/BottomNav.tsx', './ReorderBottomNavModal'],
    ['components/TodaysProgressTimeline.tsx', './LessonReminderModal'],
    ['components/TodaysProgressTimeline.tsx', './SelectParentCallModal'],
    ['components/HomeworkFollowUpWidget.tsx', './HomeworkFollowUpModal'],
    ['components/SchoolTodayCard.tsx', './SchoolLessonNotesModal'],
  ];
  for (const [file, mod] of cases) {
    const s = src(file);
    assert.ok(s.includes(`React.lazy(() => import('${mod}')`), `${file} ${mod}`);
  }
  // Header pairing loads syncClient on demand.
  assert.ok(src('components/Header.tsx').includes("await import('../services/sync/syncClient')"));
});

check('the six token-table copies are gone from entry modules', () => {
  for (const file of [
    'components/PaymentAlertsCard.tsx',
    'components/TodaysProgressTimeline.tsx',
    'utils/timelineCardUtils.ts',
    'utils/dailyLessonUtils.ts',
    'utils/dashboardStatsUtils.ts',
    'services/widgetService.ts',
  ]) {
    const s = src(file);
    assert.ok(!s.includes('تم_استلام_الكاش'), file);
    assert.ok(s.includes('statusTokenSynonymsD'), file);
  }
});

console.log(`bundleDEntry20261223: ${passed} checks passed`);
