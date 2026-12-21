import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeSearchText } from '../utils/nameUtils';
import { normalizeTime } from '../utils/lessonUtils';

/** CROSS165 X7 neighbours of L. Run: TZ=Africa/Cairo npx tsx src/tests/review20Cross165X7.test.ts */
const here = path.dirname(fileURLToPath(import.meta.url));
const src = (rel: string) => fs.readFileSync(path.join(here, '..', rel), 'utf8');
let passed = 0;
const check = (name: string, fn: () => void) => { fn(); passed++; console.log('ok -', name); };

check('arabic search normalization used by neighbour pickers', () => {
  assert.ok(normalizeSearchText('أحمد').includes(normalizeSearchText('احمد')));
  assert.ok(normalizeSearchText('فاطمة').includes(normalizeSearchText('فاطمه')));
  for (const f of ['components/GroupProfileModal.tsx', 'components/SchoolLessonNotesModal.tsx', 'components/sync/SyncHistoryTimeline.tsx', 'components/ZoomIntegrationsManager.tsx'])
    assert.ok(src(f).includes('normalizeSearchText'), f);
});
check('12h time sort normalized at neighbour sites', () => {
  assert.ok((normalizeTime('10:00 AM') || '') < (normalizeTime('5:00 PM') || ''));
  // Integrator: timeline sorting moved into the shared
  // getLessonsForDate/getPendingPastLessons helpers (they normalize
  // dates/times); the component no longer sorts raw times itself.
  assert.ok(src('components/TodaysProgressTimeline.tsx').includes('getPendingPastLessons'));
  assert.ok(src('components/ZoomIntegrationsManager.tsx').includes('(normalizeTime(a.startTime) || a.startTime)'));
  assert.ok(src('components/GroupWeeklySessionsPanel.tsx').includes('(normalizeTime(a.startTime) || a.startTime)'));
});
check('clipboard copied state only after copyText success', () => {
  for (const f of ['components/SettingsView.tsx', 'components/GoogleCloudSyncCard.tsx', 'components/SetupWizard.tsx', 'components/SchoolScheduleView.tsx', 'components/TomorrowsLessonsWidget.tsx']) {
    const t = src(f);
    assert.ok(t.includes("from '../shared/clipboard'"), f);
    assert.ok(t.includes('await copyText('), f);
  }
  // the three fixed Settings sites no longer fire-and-forget (payment-details site untouched: finance-adjacent)
  assert.equal((src('components/SettingsView.tsx').match(/navigator\.clipboard\.writeText/g) || []).length, 0); // payment site migrated too (2026-12-20)
  assert.ok(!src('components/GoogleCloudSyncCard.tsx').includes('navigator.clipboard'));
  assert.ok(!src('components/SetupWizard.tsx').includes('navigator.clipboard'));
});
check('german third arg in small neighbour files', () => {
  const twoArg = /_t\(\s*('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`)\s*,\s*('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`)\s*\)/g;
  for (const f of ['components/ScheduleView.tsx', 'components/LessonControlModal.tsx', 'components/TodaysProgressTimeline.tsx', 'components/LessonReminderModal.tsx', 'components/AddGroupModal.tsx', 'components/AddStudentModal.tsx', 'components/InspirationCardWidget.tsx'])
    assert.equal((src(f).match(twoArg) || []).length, 0, f);
});
console.log(`${passed} passed`);
