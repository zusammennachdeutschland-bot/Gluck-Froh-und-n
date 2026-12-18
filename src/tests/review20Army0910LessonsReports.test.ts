import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getProjectedLessonsForRange } from '../utils/scheduleUtils.js';
import { getBookedSlotsForDate, getFreePeriodsForDate, clipFreePeriodsFrom } from '../utils/timeUtils.js';
import { formatTimeTo12Hour } from '../components/LessonReminderModal.js';
import {
  getPendingDispatchMessages,
  getVisiblePendingDispatchMessages,
  getMorningSentForDate,
  getPaymentRemindersSentForDate,
  isStudentReportDispatched,
  isMorningCoverageComplete,
  recordStudentReportDispatched,
  clearReportDispatchedForStudents,
  PENDING_DISPATCH_STORAGE_KEY,
} from '../utils/whatsappQueueUtils.js';
import { Group, Lesson } from '../types/index.js';

console.log('--- Review20 Army09/10 lessons+reports ---');

// --- Army09 #2: completed makeup off-slot must not hide standing lesson ---
// 2026-12-19 is a Saturday.
const group = {
  id: 'grp_sat', name: 'Sat Group', grade: 'Grade 10', type: 'offline',
  monthlyPackagePrice: 400, sessionCount: 4, color: '#000',
  schedules: [{ day: 'Saturday', time: '17:00' }],
  scheduleDays: ['Saturday'], scheduleTime: '17:00',
} as unknown as Group;
const makeup = {
  id: 'manual_makeup', groupId: 'grp_sat', groupName: 'Sat Group',
  date: '2026-12-19', time: '10:00', durationMinutes: 60,
  type: 'offline', status: 'completed', sessionNumber: 1,
  totalSessionsInPackage: 4, amountDue: 100, amountPaid: 100,
} as unknown as Lesson;
{
  const out = getProjectedLessonsForRange('2026-12-19', '2026-12-19', [group], [makeup]);
  assert.ok(out.some(l => l.time === '17:00' && l.id.startsWith('l_auto_')),
    'standing 17:00 lesson must still project beside a completed 10:00 makeup');
  assert.ok(out.some(l => l.id === 'manual_makeup'), 'makeup itself stays');
}
{
  // Cancelled makeup off-slot: same.
  const cancelled = { ...makeup, id: 'manual_cancel', status: 'cancelled' } as unknown as Lesson;
  const out = getProjectedLessonsForRange('2026-12-19', '2026-12-19', [group], [cancelled]);
  assert.ok(out.some(l => l.time === '17:00'), 'cancelled makeup must not hide standing lesson');
}
{
  // Moved standing lesson (auto id embeds 1700, now 10:00, completed):
  // must NOT resurrect the 17:00 slot.
  const moved = { ...makeup, id: 'l_auto_grp_sat_2026-12-19_1700' } as unknown as Lesson;
  const out = getProjectedLessonsForRange('2026-12-19', '2026-12-19', [group], [moved]);
  assert.ok(!out.some(l => l.time === '17:00'), 'moved standing lesson must not duplicate at 17:00');
}
{
  // Completed ON slot: no duplicate projection.
  const onSlot = { ...makeup, id: 'manual_on', time: '17:00' } as unknown as Lesson;
  const out = getProjectedLessonsForRange('2026-12-19', '2026-12-19', [group], [onSlot]);
  assert.equal(out.filter(l => l.time === '17:00').length, 1, 'on-slot completed lesson only once');
}

// --- Army09 #3/#6: free-time booked slots + clipping ---
{
  const archived = { ...group, id: 'grp_arch', status: 'archived' } as unknown as Group;
  const lessons = [
    { id: 'a', groupId: 'grp_sat', date: '2026-12-19', time: '17:00', durationMinutes: 60, status: 'scheduled', deleted: true },
    { id: 'b', groupId: 'grp_arch', date: '2026-12-19', time: '18:00', durationMinutes: 60, status: 'scheduled' },
    { id: 'c', groupId: 'quick_group', date: '2026-12-19', time: '19:00', durationMinutes: 60, status: 'scheduled' },
    { id: 'd', groupId: 'grp_sat', date: '2026-12-19', time: '20:00', durationMinutes: 60, status: 'cancelled' },
  ] as unknown as Lesson[];
  const booked = getBookedSlotsForDate('2026-12-19', lessons, [group, archived]);
  assert.deepEqual(booked.map(b => b.startMin), [19 * 60],
    'only the live quick lesson blocks; deleted/archived/cancelled do not');
}
{
  // School ends 13:00, work 16:00-21:00 (Saturday index 6): free from 16:00.
  const profile = {
    schoolSettings: {
      presence: { '6': { active: true, departureTime: '13:00' } },
      schedule: {}, periodSettings: {},
    },
  } as any;
  const hours = { '6': { startTime: '16:00', endTime: '21:00', isOff: false } } as any;
  const free = getFreePeriodsForDate('2026-12-19', [], [group], hours, profile);
  assert.equal(free[0]?.startMin, 16 * 60, 'free time must not start before working hours');
}
{
  const clipped = clipFreePeriodsFrom([
    { start: '09:00', end: '12:00', startMin: 540, endMin: 720 },
    { start: '18:00', end: '21:00', startMin: 1080, endMin: 1260 },
  ], 20 * 60);
  assert.deepEqual(clipped.map(p => [p.startMin, p.endMin]), [[1200, 1260]],
    'past periods dropped, current period clipped at now');
}

// --- Army09 #5: AM/PM flip ---
assert.equal(formatTimeTo12Hour('5:00 PM'), '5:00 PM');
assert.equal(formatTimeTo12Hour('5:00 AM'), '5:00 AM');
assert.equal(formatTimeTo12Hour('١٧:٠٠'), '5:00 PM');
assert.equal(formatTimeTo12Hour('٥:٠٠ م', 'ar'), '5:00 م');
assert.equal(formatTimeTo12Hour('17:00 - 18:00'), '5:00 PM');
assert.equal(formatTimeTo12Hour('09:30'), '9:30 AM');
assert.equal(formatTimeTo12Hour('12:00'), '12:00 PM');
assert.equal(formatTimeTo12Hour('00:15'), '12:15 AM');

// --- Army10: corrupt outbox / stores never crash, read as empty ---
{
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, String(v)); },
    removeItem: (k: string) => { store.delete(k); },
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() { return store.size; },
  };
  const nowIso = new Date().toISOString();
  const today = nowIso.slice(0, 10);
  store.set(PENDING_DISPATCH_STORAGE_KEY, JSON.stringify([
    null, 'junk', 42, { id: 'x' },
    { id: 'pd_ok', kind: 'parent_report', studentId: 'st1', studentName: 'A',
      dateStr: today, message: 'hi', createdAt: nowIso, status: 'pending' },
  ]));
  const pending = getPendingDispatchMessages();
  assert.deepEqual(pending.map(m => m.id), ['pd_ok'], 'corrupt outbox entries filtered, valid kept');
  assert.equal(getVisiblePendingDispatchMessages([null, 'x'] as any, { dateStr: 'all' }).length, 0);

  store.set(`gluck_morning_date_${today}`, JSON.stringify([1, 2, 3]));
  assert.deepEqual(getMorningSentForDate(today), {});
  store.set(`gluck_morning_date_${today}`, JSON.stringify({ k: null, j: 'x', ok: { time: '08:00', studentIds: ['s1'], timestamp: 1 } }));
  assert.deepEqual(Object.keys(getMorningSentForDate(today)), ['ok']);
  assert.equal(isMorningCoverageComplete({ k: null, j: { lessonKeys: 'nope' } } as any, ['s1::l1']), false);

  store.set(`gluck_payment_reminder_${today}`, '"corrupt"');
  assert.deepEqual(getPaymentRemindersSentForDate(today), {});

  // Corrupt dispatched maps: not "sent", and recording over them works.
  store.set('gluck_lesson_dispatched_les1', JSON.stringify({ st1: 'yes' }));
  store.set(`gluck_date_dispatched_${today}`, 'not json');
  assert.equal(isStudentReportDispatched('st1', { lessonId: 'les1', dateStr: today }).isSent, false);
  recordStudentReportDispatched('les1', 'st1', today, 'parent', 'queue', '10:00', 'streamlined');
  assert.equal(isStudentReportDispatched('st1', { lessonId: 'les1', dateStr: today, target: 'parent', templateType: 'streamlined' }).isSent, true);
  assert.equal(isStudentReportDispatched('st1', { lessonId: 'les1', dateStr: today, target: 'parent', templateType: 'egyptian' }).isSent, false,
    'template scope still honoured');
  // Reset clears streamlined progress too (old key list missed it).
  clearReportDispatchedForStudents([{ studentId: 'st1', lessonId: 'les1', dateStr: today }]);
  assert.equal(isStudentReportDispatched('st1', { lessonId: 'les1', dateStr: today, target: 'parent', templateType: 'streamlined' }).isSent, false);
}

// --- Source pins: modal/context wiring that has no pure helper ---
const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const dispatch = read('components/WhatsAppDispatchQueueModal.tsx');
const ctx = read('context/AppContext.tsx');
const delModal = read('components/DeleteSessionConfirmModal.tsx');
const exportModal = read('components/ExportMonthlyCalendarModal.tsx');
const freeView = read('components/FreeTimeSlotsView.tsx');
const avail = read('components/AvailableTodayWidget.tsx');
const arabic = read('components/ArabicParentReportModal.tsx');

assert.ok(delModal.includes("lesson.groupId === 'quick_group'") && delModal.includes('isSingleOnly'),
  'quick delete: future/all hidden');
assert.equal((ctx.match(/groupId === 'quick_group'\) return Promise\.resolve/g) || []).length, 2,
  'quick delete: authoritative guard in both context functions');
assert.ok(exportModal.includes("l.groupId !== 'quick_group'"), 'ICS monthly includes quick lessons');
assert.ok(freeView.includes('getLessonsForDate') && avail.includes('getLessonsForDate'),
  'free-time surfaces see projected lessons');
assert.ok(avail.includes('clipFreePeriodsFrom'), 'available-today clips past periods');
// Calendar #4/#9 + army10 dispatch guards
assert.ok(dispatch.includes('morningStudentIds') && dispatch.includes('pendingSendConfirm.morningParentKey'),
  'morning confirm uses captured group');
assert.ok(dispatch.includes('const anySendBusy'), 'shared cross-send guard exists');
assert.equal((dispatch.match(/if \(anySendBusy\(\)\) return;/g) || []).length >= 8, true,
  'all send/copy/skip/reset paths use the shared guard');
assert.ok(dispatch.includes('if (e.repeat) return;'), 'Ctrl+Enter key-repeat ignored');
assert.ok(dispatch.includes('firstUnsentLesson') && dispatch.includes('remainingLessons'),
  'two-lessons-today queue offers each lesson');
assert.ok(dispatch.includes('detail.templateType') && dispatch.includes('allLessonsDispatched(st)'),
  'external dispatch scoped to this queue');
assert.ok(dispatch.includes('groupCopyOk') && arabic.includes('groupCopyOk'),
  'group paste sends stop on clipboard failure');

console.log('review20Army0910LessonsReports: all passed');
