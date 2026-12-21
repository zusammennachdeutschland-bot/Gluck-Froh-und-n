import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calculateDuePaymentCycles, getReportUnpaidContributions } from '../utils/paymentUtils';
import { isPhantomLesson, getProjectedLessonsForRange } from '../utils/scheduleUtils';
import { isLessonCompatibleWithGroupSchedule, getLessonsForDate } from '../utils/dailyLessonUtils';
import { countUniqueStudentsForLessons } from '../utils/dashboardStatsUtils';
import { filterGroupsByDayAndTime, getStudentsForGroup, detectCurrentScheduledGroup } from '../utils/groupScheduleUtils';
import { isSelectableGroup } from '../utils/lessonUtils';
import { financeAccountTypeCurrencyLock } from '../services/financeService';
import { familyStudentsFor } from '../services/autoPaymentDetectionService';
import { selectUnpaidSingleLessons } from '../utils/moneyUi20261215';
import { getMorningRemainingCount } from '../utils/whatsappQueueUtils';

let n = 0; const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };

// Round10: legacy archived:true (status left 'active'/unset) is archived
// everywhere in lessons/money/dispatch — archived = does not exist.
// Rounds 6-9 fixed this form on scattered surfaces; the status-only
// filters below still resurrected such students/groups.

const grp: any = { id: 'g1', name: 'G1', sessionCount: 4, paymentCycle: 'monthly', monthlyPackagePrice: 1600, pricePerSession: 400, scheduleDays: ['Tuesday'], scheduleTime: '17:00', type: 'online' };
const stu: any = { id: 's1', name: 'S', groupId: 'g1', bundleSize: 4, paymentDueTiming: 'on_completion', parentPhone: '01000000000' };
const archStu: any = { ...stu, status: 'active', archived: true };
const archGrp: any = { ...grp, status: 'active', archived: true };
const lessons4 = [1, 2, 3, 4].map((i) => ({
  id: `l${i}`, date: `2026-11-0${i}`, time: '10:00', groupId: 'g1', status: 'completed', sessionNumber: i,
  totalSessionsInPackage: 4, studentPayments: { s1: { paymentStatus: 'pending', amountPaid: 0 } },
}));

// Money: no due cycle for a legacy-archived student; none via a
// legacy-archived group either; reports unpaid likewise.
eq(calculateDuePaymentCycles([archStu], [grp], lessons4 as any, []).length, 0, 'due: legacy-archived student owes nothing');
// An ACTIVE student in an archived group still owes for completed
// lessons (status-form parity: archived group only stops new lessons,
// pricing falls back to the recorded group price).
eq(calculateDuePaymentCycles([stu], [archGrp], lessons4 as any, []).reduce((s: number, c: any) => s + c.amountDue, 0),
  calculateDuePaymentCycles([stu], [{ ...grp, status: 'archived' }], lessons4 as any, []).reduce((s: number, c: any) => s + c.amountDue, 0),
  'due: legacy-archived group = status-archived group for active student debt');
const pend: any = { id: 'p1', studentId: 's1', status: 'pending', amountDue: 400, amountPaid: 0, lessonIds: [], lessonDates: ['2026-12-20'], dueDate: '2026-12-20' };
eq(getReportUnpaidContributions([pend], [archStu], '2026-12-21').length, 0, 'reports unpaid: legacy-archived student excluded');
eq(getReportUnpaidContributions([pend], [stu], '2026-12-21').length, 1, 'reports unpaid: active student still counts');

// Lessons: phantom / compatibility / projection / daily list.
eq(isPhantomLesson({ id: 'q1', groupId: 'quick_group', studentId: 's1', date: '2026-12-22', time: '17:00', status: 'scheduled' } as any, [archStu], [grp]), true, 'phantom: legacy-archived 1:1 student');
eq(isPhantomLesson({ id: 'q2', groupId: 'g1', date: '2026-12-22', time: '17:00', status: 'scheduled' } as any, [stu], [archGrp]), true, 'phantom: legacy-archived group');
eq(isPhantomLesson({ id: 'q3', groupId: 'g1', studentId: 's1', date: '2026-12-22', time: '17:00', status: 'scheduled' } as any,
  [archStu, { ...stu, id: 's2', archived: true, status: 'active' }], [grp]), true, 'phantom: only legacy-archived classmate remains');
eq(isLessonCompatibleWithGroupSchedule({ id: 'q4', groupId: 'g1', date: '2026-12-22', time: '17:00', status: 'scheduled' } as any, archGrp), false, 'compat: legacy-archived group');
eq(getProjectedLessonsForRange('2026-12-22', '2026-12-22', [archGrp], []).length, 0, 'projection: legacy-archived group projects nothing');
eq(getLessonsForDate('2026-12-22', [], [archGrp]).length, 0, 'daily: legacy-archived group projects nothing');
eq(countUniqueStudentsForLessons([{ id: 'q5', groupId: 'g1', date: '2026-12-22', time: '17:00', status: 'scheduled' }] as any, [grp], [archStu]), 0, 'count: legacy-archived student not counted');
eq(countUniqueStudentsForLessons([{ id: 'q6', groupId: 'quick_group', studentId: 's1', date: '2026-12-22', time: '17:00', status: 'scheduled' }] as any, [grp], [archStu]), 0, 'count: legacy-archived 1:1 student not counted');

// Name-only lesson: known archived/deleted namesake (no active one)
// is not counted; unknown name still counts.
for (const s of [archStu, { ...stu, status: 'archived' }, { ...stu, deleted: true }]) {
  eq(countUniqueStudentsForLessons([{ id: 'q7', date: '2026-12-22', time: '17:00', status: 'scheduled', studentName: 'S' }] as any, [], [s]), 0, 'count: name-only archived/deleted student not counted');
}
eq(countUniqueStudentsForLessons([{ id: 'q7', date: '2026-12-22', time: '17:00', status: 'scheduled', studentName: 'S' }] as any, [], []), 1, 'count: unknown name still counted');
eq(countUniqueStudentsForLessons([{ id: 'q7', date: '2026-12-22', time: '17:00', status: 'scheduled', studentName: 'S' }] as any, [], [archStu, { ...stu, id: 's2' }]), 1, 'count: active namesake still counted');

// Schedule/group helpers.
eq(filterGroupsByDayAndTime([archGrp], 'all', 'all').length, 0, 'filterGroups: legacy-archived group out');
eq(getStudentsForGroup([archStu], 'g1').length, 0, 'getStudentsForGroup: legacy-archived student out');
eq(isSelectableGroup(archGrp), false, 'isSelectableGroup: legacy-archived group out');
const tue17 = new Date(2026, 11, 22, 17, 5); // Tuesday 2026-12-22 local
eq(detectCurrentScheduledGroup([archGrp], tue17).group, null, 'detectCurrent: legacy-archived group is not current');

// Finance/dispatch-adjacent services.
eq(financeAccountTypeCurrencyLock('acc1', [], [], [], 'other', [{ defaultFinanceAccountId: 'acc1', status: 'active', archived: true } as any]).groupCount, 0, 'finance lock: legacy-archived group does not lock account');
eq(familyStudentsFor('s1', [archStu, { ...stu, id: 's2', name: 'Sib' }]).some((s: any) => s.id === 's1'), false, 'family: legacy-archived student excluded');
// Alone (no active sibling) the [self] fallback resurrected them.
for (const s of [archStu, { ...stu, status: 'archived' }, { ...stu, deleted: true }, { ...archStu, parentPhone: '' }]) {
  eq(familyStudentsFor('s1', [s]).length, 0, 'family: archived/deleted self alone is nobody');
}
eq(familyStudentsFor('s1', [{ ...stu, parentPhone: '' }]).length, 1, 'family: active self without phone still self');

// Unpaid singles: an archived/deleted student's groupless lesson is
// not payable (due/reminders already exclude them; this list did not).
const single: any = { id: 'x1', date: '2026-11-01', time: '10:00', status: 'completed', studentId: 's1', amountDue: 400, amountPaid: 0, paymentStatus: 'pending' };
for (const s of [archStu, { ...stu, status: 'archived' }, { ...stu, deleted: true }]) {
  eq(selectUnpaidSingleLessons({ lessons: [single], payments: [], groups: [grp], students: [s], todayStr: '2026-12-21' }).length, 0,
    `singles: archived/deleted student excluded (${JSON.stringify(s.status)}/${s.archived}/${s.deleted})`);
}
eq(selectUnpaidSingleLessons({ lessons: [single], payments: [], groups: [grp], students: [stu], todayStr: '2026-12-21' }).length, 1, 'singles: active student still listed');
eq(selectUnpaidSingleLessons({ lessons: [single], payments: [], groups: [grp], todayStr: '2026-12-21' }).length, 1, 'singles: unknown student (no list) still listed');
// Name-only single of a legacy-archived student likewise.
eq(selectUnpaidSingleLessons({ lessons: [{ ...single, studentId: undefined, studentName: 'S' }], payments: [], groups: [grp], students: [archStu], todayStr: '2026-12-21' }).length, 0, 'singles: name-resolved legacy-archived excluded');

// Morning dispatch: legacy-archived student is no parent to confirm.
eq(getMorningRemainingCount([{ id: 'm1', groupId: 'quick_group', studentId: 's1', date: '2026-12-22', time: '17:00', status: 'scheduled' }] as any, [archStu], {}), 0, 'morning: legacy-archived 1:1 excluded');
eq(getMorningRemainingCount([{ id: 'm2', groupId: 'g1', date: '2026-12-22', time: '17:00', status: 'scheduled' }] as any, [archStu], {}), 0, 'morning: legacy-archived group member excluded');

// Widget contact reminders: a completed lesson today must not put an
// archived/deleted student on the contact widget (group branch already
// excludes them; the 1:1 branch never checked).
{
  if (typeof (globalThis as any).localStorage === 'undefined') {
    const mem = new Map<string, string>();
    (globalThis as any).localStorage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => { mem.set(k, String(v)); },
      removeItem: (k: string) => { mem.delete(k); },
      clear: () => mem.clear(),
      get length() { return mem.size; },
      key: (i: number) => Array.from(mem.keys())[i] ?? null,
    };
  }
  if (typeof (globalThis as any).window === 'undefined') (globalThis as any).window = globalThis;
  const { Preferences } = await import('@capacitor/preferences');
  const widget = await import('../services/widgetService');
  const { formatLocalDate } = await import('../utils/timeUtils');
  const today = formatLocalDate();
  for (const s of [archStu, { ...stu, status: 'archived' }, { ...stu, deleted: true }]) {
    await widget.syncContactRemindersToWidget(
      [{ id: 'wl1', groupId: 'g1', studentId: 's1', date: today, time: '17:00', status: 'completed' }] as any,
      [s] as any, [grp] as any);
    const contacts = JSON.parse((await Preferences.get({ key: 'widget_contact_reminders' })).value || '[]');
    eq(contacts.some((c: any) => c.studentId === 's1'), false, 'widget contacts: archived/deleted student excluded');
  }
  await widget.syncContactRemindersToWidget(
    [{ id: 'wl1', groupId: 'g1', studentId: 's1', date: today, time: '17:00', status: 'completed' }] as any,
    [stu] as any, [grp] as any);
  const contacts = JSON.parse((await Preferences.get({ key: 'widget_contact_reminders' })).value || '[]');
  eq(contacts.some((c: any) => c.studentId === 's1'), true, 'widget contacts: active student still listed');
}

// Source sweep: no status-only archived filter remains in the
// lessons/money/dispatch files this round owns.
const owned = [
  'components/AddLessonModal.tsx', 'components/LessonControlModal.tsx', 'components/LessonReminderModal.tsx',
  'components/ReportsView.tsx', 'components/ScheduleView.tsx', 'components/WhatsAppDispatchQueueModal.tsx',
  'components/TodaysProgressTimeline.tsx', 'components/StartLessonNowModal.tsx', 'components/GroupWeeklySessionsPanel.tsx',
  'components/ExportMonthlyCalendarModal.tsx', 'components/ArabicParentReportModal.tsx',
  'components/finance/AutoPaymentDetectionCard.tsx', 'components/finance/FinanceStudentPayments.tsx',
  'hooks/useLessonReminders.ts',
  'services/autoPaymentDetectionService.ts', 'services/financeService.ts', 'services/lessonCleanupService.ts',
  'services/notificationService.ts', 'services/widgetService.ts',
  'utils/dailyLessonUtils.ts', 'utils/dashboardStatsUtils.ts', 'utils/groupScheduleUtils.ts',
  'utils/lessonHomeworkLinkUtils.ts', 'utils/lessonUtils.ts', 'utils/missingStandingLessons.ts',
  'utils/paymentUtils.ts', 'utils/scheduleUtils.ts', 'utils/timeUtils.ts', 'utils/timelineCardUtils.ts',
  'utils/whatsappQueueUtils.ts', 'utils/moneyUi20261215.ts',
];
for (const rel of owned) {
  const src = readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
  const bad = src.split('\n').filter((l) =>
    /status\s*[!=]==?\s*'archived'/.test(l) && !/\.archived\s*[!=]==?\s*true/.test(l));
  eq(bad.length, 0, `${rel}: status-only archived filters left: ${bad.join(' | ')}`);
}

console.log(`review23Round10LessonsMoney: ${n} checks passed`);
