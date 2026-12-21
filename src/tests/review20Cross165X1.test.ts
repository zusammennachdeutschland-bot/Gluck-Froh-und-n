/**
 * CROSS165 X1 — finished-team cross-review of FIX165-A neighbours
 * (lesson generation/calendar/reminders/dashboard adjacent, MCP
 * lesson commands adjacent). Run:
 *   TZ=Africa/Cairo NODE_ENV=test ./node_modules/.bin/tsx src/tests/review20Cross165X1.test.ts
 * (Not yet in package.json — parent adds it; X1 must not edit it.)
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { isPhantomLesson } from '../utils/scheduleUtils';
import { getLessonsForDate } from '../utils/dailyLessonUtils';
import { getDashboardLessonsForRange } from '../utils/dashboardStatsUtils';
import { executeTeacherCommand } from '../services/teacherCommandExecutors';
import { checkOverlapIncludingSameGroup } from '../utils/lessonUtils';

// Capacitor Preferences web impl needs window/localStorage in Node.
const memStorage = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (memStorage.has(k) ? memStorage.get(k)! : null),
  setItem: (k: string, v: string) => { memStorage.set(k, String(v)); },
  removeItem: (k: string) => { memStorage.delete(k); },
  clear: () => memStorage.clear(),
  key: (i: number) => Array.from(memStorage.keys())[i] ?? null,
  get length() { return memStorage.size; },
};
(globalThis as any).window = {
  localStorage: (globalThis as any).localStorage,
  addEventListener: () => {}, removeEventListener: () => {},
  dispatchEvent: () => true, location: { reload: () => {} },
};

let passed = 0;
async function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  await fn();
  passed += 1;
  console.log(`ok - ${name}`);
}
const read = (p: string) => fs.readFileSync(p, 'utf8');
const fmt = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (s: string, n: number) => {
  const d = new Date(`${s}T00:00:00`);
  d.setDate(d.getDate() + n);
  return fmt(d);
};
const today = fmt(new Date());
const future = addDays(today, 3);

const archivedStudent: any = { id: 's_arch', name: 'Archived', status: 'archived', groupId: '' };
const activeStudent: any = { id: 's_act', name: 'Active', status: 'active', groupId: 'g_solo' };
const soloGroup: any = {
  id: 'g_solo', name: 'Solo', grade: 'A1', type: 'offline', status: 'active',
  sessionCount: 4, lessonDurationMinutes: 60,
  schedules: [], scheduleDays: [], scheduleDayTimes: {},
};
// 1:1 lesson inside its own group: studentId+groupId (archiveStudent
// cleared the student's groupId, the lesson kept both).
const soloPhantom: any = {
  id: 'l_solo', groupId: 'g_solo', groupName: 'Solo', studentId: 's_arch',
  date: future, time: '16:00', durationMinutes: 60, type: 'offline',
  status: 'scheduled', amountPaid: 0,
};

async function main(): Promise<void> {
  await check('X1-1 predicate: sole-student-group 1:1 of archived student is phantom; classmate/history/active are not', () => {
    assert.equal(isPhantomLesson(soloPhantom, [archivedStudent], [soloGroup]), true);
    // Active classmate remains in the group -> group lesson stays real.
    assert.equal(isPhantomLesson(soloPhantom, [archivedStudent, activeStudent], [soloGroup]), false);
    // History: paid or reported lessons are never phantoms.
    assert.equal(isPhantomLesson({ ...soloPhantom, amountPaid: 200 }, [archivedStudent], [soloGroup]), false);
    assert.equal(isPhantomLesson({ ...soloPhantom, report: { attendanceStatus: 'present' } }, [archivedStudent], [soloGroup]), false);
    assert.equal(isPhantomLesson({ ...soloPhantom, status: 'completed' }, [archivedStudent], [soloGroup]), false);
    // Quick 1:1 + archived group + unknown student.
    assert.equal(isPhantomLesson({ ...soloPhantom, groupId: 'quick_group' }, [archivedStudent], []), true);
    assert.equal(isPhantomLesson({ ...soloPhantom, studentId: undefined }, [archivedStudent], [{ ...soloGroup, status: 'archived' }]), true);
    assert.equal(isPhantomLesson({ ...soloPhantom, studentId: 's_unknown' }, [archivedStudent], [soloGroup]), false);
    // No lists passed -> no rule fires (caller honesty).
    assert.equal(isPhantomLesson(soloPhantom), false);
  });

  await check('X1-1 resolver+range: sole-student phantom dropped, paid history kept', () => {
    const paidHistory = { ...soloPhantom, id: 'l_paid', date: addDays(future, 1), amountPaid: 200 };
    const day = getLessonsForDate(future, [soloPhantom], [soloGroup], [], { students: [archivedStudent] });
    assert.equal(day.some((l: any) => l.id === 'l_solo'), false);
    const range = getDashboardLessonsForRange({
      startDateStr: today, endDateStr: addDays(today, 7), todayStr: today,
      lessons: [soloPhantom, paidHistory], groups: [soloGroup], students: [archivedStudent],
    });
    assert.equal(range.some((l: any) => l.id === 'l_solo'), false);
    assert.equal(range.some((l: any) => l.id === 'l_paid'), true);
  });

  await check('X1-1 MCP add/reschedule: phantom slot is free to book', async () => {
    const group: any = { ...soloGroup, id: 'g_new', name: 'NewGroup' };
    let lessons: any[] = [soloPhantom];
    const added: any[] = [];
    const ctx: any = {
      students: [archivedStudent], groups: [soloGroup, group], lessons, payments: [],
      getFullLessonsSnapshot: () => lessons.map((l) => ({ ...l })),
      checkLessonOverlap: checkOverlapIncludingSameGroup,
      addLesson: (l: any) => { const row = { ...l, id: 'l_added', sessionNumber: 1 }; added.push(row); lessons = [...lessons, row]; return [row]; },
      updateLesson: async (id: string, updates: any) => {
        lessons = lessons.map((l) => (l.id === id ? { ...l, ...updates } : l));
        ctx.lessons = lessons;
      },
    };
    const mk = (type: string, payload: any): any => ({
      id: `cmd_${type}`, type, payload, status: 'pending',
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 86400000).toISOString(),
      createdBy: 'mcp', ownerUid: 'teacher1',
    });
    // add_lesson exactly onto the phantom's slot must not false-refuse.
    const add = await executeTeacherCommand(
      mk('add_lesson', { groupId: 'g_new', date: future, time: '16:00' }), ctx);
    assert.equal(add.ok, true, `add onto phantom slot: ${add.message || ''}`);
    assert.equal(added.length, 1);
    // reschedule another lesson onto a phantom slot (different day).
    const phantom2 = { ...soloPhantom, id: 'l_solo2', date: addDays(future, 2), time: '18:00' };
    const mover = { id: 'l_mover', groupId: 'g_new', groupName: 'NewGroup', date: addDays(future, 1), time: '10:00', durationMinutes: 60, type: 'offline', status: 'scheduled', amountPaid: 0 };
    lessons = [...lessons, phantom2, mover]; ctx.lessons = lessons;
    const res = await executeTeacherCommand(
      mk('reschedule_lesson', { lessonId: 'l_mover', newDate: phantom2.date, newTime: '18:00' }), ctx);
    assert.equal(res.ok, true, `reschedule onto phantom slot: ${res.message || ''}`);
  });

  await check('X1-2 MCP no-op reschedule (incl. legacy 12h time) writes no time change', async () => {
    const lesson: any = {
      id: 'l_auto_g_new_x_1600', groupId: 'g_new', groupName: 'NewGroup',
      date: future, time: '4:00 PM', durationMinutes: 60, type: 'offline',
      status: 'scheduled', isAutoGenerated: true, amountPaid: 0,
    };
    const writes: any[] = [];
    const ctx: any = {
      students: [], groups: [{ ...soloGroup, id: 'g_new', name: 'NewGroup' }],
      lessons: [lesson], payments: [],
      getFullLessonsSnapshot: () => [{ ...lesson }],
      checkLessonOverlap: checkOverlapIncludingSameGroup,
      updateLesson: async (_id: string, updates: any) => { writes.push(updates); },
    };
    const res = await executeTeacherCommand({
      id: 'cmd_noop', type: 'reschedule_lesson',
      payload: { lessonId: lesson.id, newDate: future, newTime: '16:00' },
      status: 'pending', createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 86400000).toISOString(),
      createdBy: 'mcp', ownerUid: 'teacher1',
    } as any, ctx);
    assert.equal(res.ok, true, res.message || '');
    assert.equal(writes.length, 1);
    assert.equal('time' in writes[0], false, 'same instant in another format is not a time edit');
  });

  await check('X1-1 widget syncs: phantom excluded from upcoming + contact reminders', async () => {
    const widget = await import('../services/widgetService');
    const { Preferences } = await import('@capacitor/preferences');
    const now = new Date();
    // Archived student is sole member of g_solo here (active student
    // belongs to another group) so the lesson is a true phantom.
    const phantomToday = { ...soloPhantom, id: 'l_phantom_today', date: today, time: '23:00' };
    const activeElsewhere = { ...activeStudent, groupId: 'g_other' };
    const realToday = { id: 'l_real_today', groupId: 'g_solo', groupName: 'Solo', studentId: 's_act', date: today, time: '23:30', durationMinutes: 30, status: 'scheduled', title: 'Real' };
    await widget.syncUpcomingLessonsToWidget(
      [phantomToday, realToday] as any, [archivedStudent, activeElsewhere] as any, now, [soloGroup] as any);
    const upcoming = JSON.parse((await Preferences.get({ key: 'widget_upcoming_lessons' })).value || '[]');
    assert.equal(upcoming.some((l: any) => l.id === 'l_phantom_today'), false);
    await widget.syncContactRemindersToWidget(
      [phantomToday, realToday] as any, [archivedStudent, activeElsewhere] as any, [soloGroup] as any);
    const contacts = JSON.parse((await Preferences.get({ key: 'widget_contact_reminders' })).value || '[]');
    assert.equal(contacts.some((c: any) => c.studentId === 's_arch'), false, 'archived student gets no contact reminder');
    assert.equal(contacts.some((c: any) => c.studentId === 's_act'), true);
  });

  await check('X1 wiring guards: calendar/modals/reminders/updateLesson value-aware', () => {
    const schedule = read('src/components/ScheduleView.tsx');
    assert.ok(schedule.includes('isPhantomLesson(l, students, groups)'), 'calendar drops phantoms');
    for (const f of ['AddLessonModal', 'AddQuickLessonModal', 'FreeTimeSlotsView', 'StartLessonNowModal']) {
      assert.ok(read(`src/components/${f}.tsx`).includes('students,'), `${f} passes students to resolver`);
    }
    assert.ok(read('src/components/ExportMonthlyCalendarModal.tsx').includes('isPhantomLesson(l, students, groups)'),
      'ICS export skips phantoms');
    // Integrator: reminders pass sanitized safeStudents/safeGroups.
    assert.ok(read('src/services/notificationService.ts').includes('isPhantomLesson(l, safeStudents, safeGroups)'),
      'native reminders skip phantoms');
    const app = read('src/context/AppContext.tsx');
    assert.ok(app.includes('isExplicitFieldEditFor'), 'updateLesson explicit-edit is value-aware');
    // Review21 integrator (CrossA): canonical comparison supersedes
    // the raw !== pins — format-variant same values are no-ops too.
    assert.ok(app.includes('dateChanged(prev.date)'), 'same-date write does not flip manual');
    assert.ok(app.includes('timeChanged(prev.time)'), 'same-time write does not flip manual');
  });

  console.log(`\n🎉 ALL CROSS165 X1 TESTS PASSED (${passed} checks)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
