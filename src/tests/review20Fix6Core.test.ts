import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { executeTeacherCommand, todayLocalDateStr } from '../services/teacherCommandExecutors';
import {
  getAlternatingWeek,
  isDateMatchingGroupRecurrence,
  weekdayMoveDeltaDays,
} from '../utils/scheduleUtils';
import { checkOverlap } from '../utils/lessonUtils';
import {
  isPageImagesBundleFileSizeValid,
  MAX_PAGE_IMAGES_BUNDLE_CHARS,
} from '../shared/lernstudioPageImageStore';
import type { Group, GroupWeeklySession, Lesson } from '../types';
import type { ScheduleRecurrence } from '../types';
import type { TeacherCommandContext, TeacherCommandDoc } from '../shared/teacherCommands';

// Review20 pass6 core fixes (3):
// #1 biweekly weekday move preserves Monday-anchored A/B parity
//    (delta adjusted -/+7, past-avoidance +14) for every weekday pair,
//    paid/report lessons move with the series, Zoom anchors on the
//    correct parity, wrong-parity leftovers are named, not hidden.
// #2 change_group_time cross-group conflict preflight (checkOverlap)
//    refuses atomically before mutating, naming the occupying group
//    ar/en/de.
// #3 page-images import file.size gate before readAsText on both
//    surfaces, localized ar/en/de refusal.

console.log('--- Running Review20 Fix6 Core Tests ---');
let passed = 0;
async function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  await fn();
  passed++;
  process.stdout.write(`✓ ${name}\n`);
}
const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

function addDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00`);
  d.setDate(d.getDate() + days);
  return todayLocalDateStr(d);
}
function weekdayOf(dateStr: string): number {
  return new Date(`${dateStr}T00:00:00`).getDay();
}
/** First date >= today+minOffset on `weekday` matching `recurrence`. */
function nextDate(weekday: number, recurrence: ScheduleRecurrence, minOffset = 0): string {
  let d = addDays(todayLocalDateStr(), minOffset);
  for (let i = 0; i < 60; i++) {
    if (weekdayOf(d) === weekday && isDateMatchingGroupRecurrence(recurrence, d)) return d;
    d = addDays(d, 1);
  }
  throw new Error('no date found');
}
const EN_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function makeGroup(partial: Partial<Group> & { id: string }): Group {
  return {
    name: 'Gruppe Eins',
    grade: 'Grade 6',
    type: 'online',
    monthlyPackagePrice: 1600,
    sessionCount: 4,
    scheduleDays: ['Sunday'],
    schedules: [{ day: 'Sunday', time: '15:00' }],
    scheduleTime: '15:00',
    scheduleDayTimes: { Sunday: '15:00' },
    lessonDurationMinutes: 60,
    color: '#3366cc',
    ...partial,
  } as Group;
}
function makeLesson(partial: Partial<Lesson> & { id: string }): Lesson {
  return {
    groupId: 'g1',
    groupName: 'Gruppe Eins',
    title: 'حصة',
    date: todayLocalDateStr(),
    time: '15:00',
    durationMinutes: 60,
    type: 'online',
    grade: 'Grade 6',
    sessionNumber: 1,
    totalSessionsInPackage: 4,
    status: 'scheduled',
    paymentStatus: 'pending',
    amountDue: 400,
    amountPaid: 0,
    ...partial,
  } as Lesson;
}
function makeSession(weekday: number): GroupWeeklySession {
  return {
    id: 'sess1',
    groupId: 'g1',
    weekday,
    weekdayName: EN_DAYS[weekday],
    startTime: '15:00',
    durationMinutes: 60,
    timezone: 'Africa/Cairo',
    recurrence: 'weekly',
    sessionCode: 'ABD-X-1500',
    standardizedTitle: `${EN_DAYS[weekday]} - 15:00 - Gruppe Eins`,
    meetingSource: 'zoom_api',
    syncState: 'synced',
    zoomMeetingId: '123456789',
    zoomJoinUrl: 'https://zoom.us/j/123456789',
    calendarEventUid: 'gluck-session-sess1@glueck.app',
    googleCalendarEventId: 'cal-event-1',
    calendarSyncStatus: 'synced',
  } as GroupWeeklySession;
}
function makeCmd(payload: Record<string, unknown>): TeacherCommandDoc {
  return {
    id: 'cmd_change_group_time',
    type: 'change_group_time',
    payload,
    status: 'pending',
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    createdBy: 'mcp',
    ownerUid: 'teacher1',
  } as TeacherCommandDoc;
}

/**
 * Stateful harness emulating the AppContext behaviours the pass6
 * report traced: updateGroup/generate recurrence sweeps soft-delete
 * future scheduled lessons that no longer match slot weekday/time or
 * A/B parity unless locked by report/studentPayments/amountPaid, and
 * generation fills only correct-parity dates avoiding other groups.
 */
function makeHarness(opts: { groups: Group[]; lessons: Lesson[]; sessions?: GroupWeeklySession[] }) {
  const groups = opts.groups.map((g) => ({ ...g }));
  const lessons = opts.lessons.map((l) => ({ ...l }));
  let sessions = (opts.sessions ?? []).map((s) => ({ ...s }));
  const spies = {
    updateLesson: [] as string[],
    deleteLesson: [] as string[],
    updateGroup: [] as string[],
    generate: 0,
    patchZoom: [] as Array<{ newDate: string; newTime: string; scope?: string }>,
    syncCalendar: 0,
  };
  const today = todayLocalDateStr();
  const isLocked = (l: Lesson): boolean => {
    const r = l.report as { attendanceStatus?: unknown; teacherNotes?: unknown; homeworkTitle?: unknown } | undefined;
    if (r && (r.attendanceStatus || r.teacherNotes || r.homeworkTitle)) return true;
    const sp = (l as { studentPayments?: Record<string, unknown> }).studentPayments;
    if (sp && Object.keys(sp).length > 0) return true;
    return (l.amountPaid || 0) > 0;
  };
  const sweep = (group: Group) => {
    const slots = (group.schedules ?? []).map((s) => ({
      weekday: EN_DAYS.indexOf(s.day),
      time: s.time,
    }));
    for (const l of lessons) {
      if (l.deleted || l.groupId !== group.id || l.status !== 'scheduled' || l.date < today) continue;
      const slotOk = slots.some((s) => s.weekday === weekdayOf(l.date) && s.time === l.time);
      const parityOk = isDateMatchingGroupRecurrence(group.scheduleRecurrence, l.date);
      if ((!slotOk || !parityOk) && !isLocked(l)) l.deleted = true;
    }
  };
  const ctx = {
    students: [],
    groups,
    lessons,
    payments: [],
    getFullLessonsSnapshot: () => lessons,
    updateLesson: async (id: string, updates: Partial<Lesson>) => {
      spies.updateLesson.push(id);
      const l = lessons.find((x) => x.id === id);
      if (l) Object.assign(l, updates);
    },
    deleteLesson: async (id: string) => {
      spies.deleteLesson.push(id);
      const l = lessons.find((x) => x.id === id);
      if (l) l.deleted = true;
    },
    updateGroup: async (id: string, updates: Partial<Group>) => {
      spies.updateGroup.push(id);
      const g = groups.find((x) => x.id === id);
      if (g) {
        Object.assign(g, updates);
        sweep(g);
      }
    },
    generateGroupScheduleLessons: async (
      groupId: string,
      _days: string[],
      _time: string,
      numWeeks = 8,
      _dayTimes?: Record<string, string>,
      groupOverride?: Group,
    ) => {
      spies.generate++;
      const group = groupOverride ?? groups.find((g) => g.id === groupId);
      if (!group) return;
      sweep(group);
      for (const slot of group.schedules ?? []) {
        const wd = EN_DAYS.indexOf(slot.day);
        for (let off = 0; off < numWeeks * 7; off++) {
          const date = addDays(today, off);
          if (weekdayOf(date) !== wd) continue;
          if (!isDateMatchingGroupRecurrence(group.scheduleRecurrence, date)) continue;
          if (lessons.some((l) => !l.deleted && l.groupId === groupId && l.date === date && l.time === slot.time)) continue;
          const probe = { id: 'gen', date, time: slot.time, durationMinutes: 60, groupId, status: 'scheduled' };
          if (lessons.some((l) => !l.deleted && l.groupId !== groupId && checkOverlap(probe, l))) continue;
          lessons.push(makeLesson({
            id: `l_auto_${groupId}_${date}_${slot.time.replace(':', '')}`,
            groupId,
            groupName: group.name,
            date,
            time: slot.time,
            isAutoGenerated: true,
          } as Partial<Lesson> & { id: string }));
        }
      }
    },
    app: {
      teacherCommandServices: {
        checkLessonOverlap: (a: unknown, b: unknown) => checkOverlap(a, b),
        getGroupWeeklySessions: () => sessions,
        applyZoomWorkspaceSnapshot: async (snap: { sessions?: GroupWeeklySession[] }) => {
          if (snap.sessions) sessions = snap.sessions;
          return { ok: true };
        },
        patchZoomMeetingForReschedule: async (params: { newDate: string; newTime: string; scope?: string }) => {
          spies.patchZoom.push(params);
          return { ok: true, zoomMeetingId: '123456789', joinUrl: 'https://zoom.us/j/123456789' };
        },
        syncSessionToGoogleCalendar: async () => {
          spies.syncCalendar++;
          return { ok: true, updated: true };
        },
      },
    },
  } as unknown as TeacherCommandContext;
  return { ctx, groups, lessons, spies, sessions: () => sessions };
}

/* ---------------------------------------------------------- #1 matrix */
await check('pass6 #1: parity delta matrix — all 42 weekday pairs x A/B preserve parity; weekly plain', () => {
  for (const recurrence of ['biweekly_a', 'biweekly_b'] as const) {
    for (let from = 0; from < 7; from++) {
      const base = nextDate(from, recurrence, 30);
      assert.equal(getAlternatingWeek(base), recurrence === 'biweekly_a' ? 'A' : 'B');
      for (let to = 0; to < 7; to++) {
        if (to === from) continue;
        const delta = weekdayMoveDeltaDays(from, to, recurrence);
        const target = addDays(base, delta);
        assert.equal(weekdayOf(target), to, `${recurrence} ${from}->${to} weekday`);
        assert.equal(getAlternatingWeek(target), getAlternatingWeek(base), `${recurrence} ${from}->${to} parity (delta ${delta})`);
        assert.ok(isDateMatchingGroupRecurrence(recurrence, target));
        // Past-avoidance: +14 keeps parity, +7 would flip it again.
        assert.equal(getAlternatingWeek(addDays(target, 14)), getAlternatingWeek(base));
        assert.notEqual(getAlternatingWeek(addDays(target, 7)), getAlternatingWeek(base));
      }
    }
  }
  for (let from = 0; from < 7; from++) {
    for (let to = 0; to < 7; to++) {
      assert.equal(weekdayMoveDeltaDays(from, to, 'weekly'), to - from);
      assert.equal(weekdayMoveDeltaDays(from, to, undefined), to - from);
      assert.equal(weekdayMoveDeltaDays(from, to, 'garbage' as never), to - from);
    }
  }
  // The report's flipping examples, pinned:
  assert.equal(weekdayMoveDeltaDays(0, 6, 'biweekly_a'), -1); // Sun->Sat, not +6
  assert.equal(weekdayMoveDeltaDays(1, 0, 'biweekly_a'), 6); // Mon->Sun, not -1
  assert.equal(weekdayMoveDeltaDays(0, 1, 'biweekly_b'), -6); // Sun->Mon, not +1
  assert.equal(weekdayMoveDeltaDays(6, 0, 'biweekly_b'), 1); // Sat->Sun, not -6
  assert.equal(weekdayMoveDeltaDays(5, 1, 'biweekly_a'), -4); // Fri->Mon same week
});

await check('pass6 #1: Sun->Sat biweekly_a move — lessons survive sweeps on same parity, paid/report intact, Zoom anchors parity', async () => {
  const first = nextDate(0, 'biweekly_a', 10);
  const lessons = [
    makeLesson({ id: 'l1', date: first, sessionNumber: 1, amountPaid: 400, paymentStatus: 'paid' }),
    makeLesson({
      id: 'l2', date: addDays(first, 14), sessionNumber: 2,
      report: { teacherNotes: 'Wohnen', homeworkTitle: 'S. 12' } as never,
    }),
    makeLesson({ id: 'l3', date: addDays(first, 28), sessionNumber: 3 }),
  ];
  const group = makeGroup({ id: 'g1', scheduleRecurrence: 'biweekly_a' });
  const h = makeHarness({ groups: [group], lessons, sessions: [makeSession(0)] });
  const res = await executeTeacherCommand(makeCmd({ groupId: 'g1', weekday: 6, time: '17:00' }), h.ctx);
  assert.equal(res.ok, true, res.message);
  for (const [id, orig] of [['l1', first], ['l2', addDays(first, 14)], ['l3', addDays(first, 28)]] as const) {
    const l = h.lessons.find((x) => x.id === id)!;
    assert.ok(!l.deleted, `${id} must not be sweep-deleted`);
    assert.equal(l.date, addDays(orig, -1), `${id} moves to same-week Saturday`);
    assert.equal(weekdayOf(l.date), 6);
    assert.equal(l.time, '17:00');
    assert.equal(getAlternatingWeek(l.date), 'A');
  }
  assert.equal(h.lessons.find((l) => l.id === 'l1')!.amountPaid, 400);
  assert.equal((h.lessons.find((l) => l.id === 'l2')!.report as { teacherNotes?: string }).teacherNotes, 'Wohnen');
  assert.deepEqual(h.lessons.filter((l) => ['l1', 'l2', 'l3'].includes(l.id)).map((l) => l.sessionNumber), [1, 2, 3]);
  // No future scheduled lesson on the opposite parity, no Sunday slot left.
  const future = h.lessons.filter((l) => !l.deleted && l.groupId === 'g1' && l.status === 'scheduled' && l.date >= todayLocalDateStr());
  assert.ok(future.every((l) => weekdayOf(l.date) === 6 && getAlternatingWeek(l.date) === 'A'), JSON.stringify(future.map((l) => l.date)));
  assert.equal(h.groups[0].scheduleRecurrence, 'biweekly_a', 'recurrence label never flips');
  assert.equal(h.spies.patchZoom.length, 1);
  assert.equal(h.spies.patchZoom[0].newDate, addDays(first, -1), 'Zoom anchors on first moved (parity-A) date');
  assert.equal(h.spies.patchZoom[0].scope, 'series');
  assert.ok(res.message.includes('أسبوع أ'), res.message);
});

await check('pass6 #1: Mon->Sun biweekly_b move lands same-week Sunday (+6), parity kept', async () => {
  const first = nextDate(1, 'biweekly_b', 10);
  const group = makeGroup({
    id: 'g1', scheduleRecurrence: 'biweekly_b',
    scheduleDays: ['Monday'], schedules: [{ day: 'Monday', time: '15:00' }],
    scheduleDayTimes: { Monday: '15:00' },
  });
  const h = makeHarness({
    groups: [group],
    lessons: [makeLesson({ id: 'l1', date: first }), makeLesson({ id: 'l2', date: addDays(first, 14), sessionNumber: 2 })],
    sessions: [makeSession(1)],
  });
  const res = await executeTeacherCommand(makeCmd({ groupId: 'g1', weekday: 0, time: '16:00' }), h.ctx);
  assert.equal(res.ok, true, res.message);
  const l1 = h.lessons.find((l) => l.id === 'l1')!;
  assert.ok(!l1.deleted);
  assert.equal(l1.date, addDays(first, 6));
  assert.equal(getAlternatingWeek(l1.date), 'B');
  assert.equal(h.spies.patchZoom[0]?.newDate, addDays(first, 6));
});

await check('pass6 #1: past-avoidance steps +14 (never +7) — lesson today moving to an earlier weekday stays on parity, never past', async () => {
  const today = todayLocalDateStr();
  const from = weekdayOf(today);
  const recurrence: ScheduleRecurrence = getAlternatingWeek(today) === 'A' ? 'biweekly_a' : 'biweekly_b';
  // Target Monday (earlier in the Monday-week unless today is Monday,
  // in which case Sunday +6 is the future same-week target).
  const to = from === 1 ? 0 : 1;
  const delta = weekdayMoveDeltaDays(from, to, recurrence);
  const group = makeGroup({
    id: 'g1', scheduleRecurrence: recurrence,
    scheduleDays: [EN_DAYS[from]], schedules: [{ day: EN_DAYS[from], time: '15:00' }],
    scheduleDayTimes: { [EN_DAYS[from]]: '15:00' },
  });
  const h = makeHarness({
    groups: [group],
    lessons: [makeLesson({ id: 'l1', date: today }), makeLesson({ id: 'l2', date: addDays(today, 14), sessionNumber: 2 })],
    sessions: [makeSession(from)],
  });
  const res = await executeTeacherCommand(makeCmd({ groupId: 'g1', weekday: to, time: '17:00' }), h.ctx);
  assert.equal(res.ok, true, res.message);
  const expectedDelta = addDays(today, delta) < today ? delta + 14 : delta;
  for (const id of ['l1', 'l2']) {
    const l = h.lessons.find((x) => x.id === id)!;
    assert.ok(!l.deleted, `${id} alive`);
    assert.ok(l.date >= today, `${id} not in the past: ${l.date}`);
    assert.equal(weekdayOf(l.date), to);
    assert.equal(getAlternatingWeek(l.date), getAlternatingWeek(today), `${id} parity preserved`);
  }
  assert.equal(h.lessons.find((l) => l.id === 'l1')!.date, addDays(today, expectedDelta));
  assert.equal(h.spies.patchZoom[0]?.newDate, addDays(today, expectedDelta), 'Zoom anchor = first moved date, correct parity');
});

await check('pass6 #1: biweekly time-only change keeps dates/parity; wrong-parity locked leftover is named, ok:false', async () => {
  const first = nextDate(5, 'biweekly_a', 10);
  const group = makeGroup({
    id: 'g1', scheduleRecurrence: 'biweekly_a',
    scheduleDays: ['Friday'], schedules: [{ day: 'Friday', time: '15:00' }],
    scheduleDayTimes: { Friday: '15:00' },
  });
  const h = makeHarness({
    groups: [group],
    lessons: [makeLesson({ id: 'l1', date: first }), makeLesson({ id: 'l2', date: addDays(first, 14), sessionNumber: 2 })],
    sessions: [makeSession(5)],
  });
  const res = await executeTeacherCommand(makeCmd({ groupId: 'g1', weekday: 5, time: '18:00' }), h.ctx);
  assert.equal(res.ok, true, res.message);
  assert.equal(h.lessons.find((l) => l.id === 'l1')!.date, first);
  assert.equal(h.lessons.find((l) => l.id === 'l1')!.time, '18:00');

  // Pre-existing paid lesson on the NEW weekday but opposite parity:
  // the move must not report clean while both parities coexist.
  const firstSun = nextDate(0, 'biweekly_a', 10);
  const wrongParitySat = addDays(firstSun, 6); // Saturday of next (B) week
  assert.equal(getAlternatingWeek(wrongParitySat), 'B');
  const h2 = makeHarness({
    groups: [makeGroup({ id: 'g1', scheduleRecurrence: 'biweekly_a' })],
    lessons: [
      makeLesson({ id: 'l1', date: firstSun }),
      makeLesson({ id: 'stray', date: wrongParitySat, time: '17:00', amountPaid: 400, paymentStatus: 'paid', sessionNumber: 2 }),
    ],
    sessions: [makeSession(0)],
  });
  const res2 = await executeTeacherCommand(makeCmd({ groupId: 'g1', weekday: 6, time: '17:00' }), h2.ctx);
  assert.equal(res2.ok, false, res2.message);
  assert.ok(res2.message.includes('الأسبوع المعاكس') && res2.message.includes(wrongParitySat), res2.message);
  assert.ok(!h2.lessons.find((l) => l.id === 'stray')!.deleted, 'paid stray is kept, only named');
  assert.equal(h2.lessons.find((l) => l.id === 'l1')!.date, addDays(firstSun, -1));
});

/* ---------------------------------------------------------- #2 cross-group */
function fridayGroup(): Group {
  return makeGroup({
    id: 'g1', name: 'Gruppe Eins',
    scheduleDays: ['Friday'], schedules: [{ day: 'Friday', time: '15:00' }],
    scheduleDayTimes: { Friday: '15:00' },
  });
}
function otherGroup(): Group {
  return makeGroup({
    id: 'g2', name: 'Gruppe Zwei',
    scheduleDays: ['Saturday'], schedules: [{ day: 'Saturday', time: '17:30' }],
    scheduleDayTimes: { Saturday: '17:30' },
  });
}

await check('pass6 #2: weekday move onto another group slot refuses atomically, naming it ar/en/de, zero mutations', async () => {
  const firstFri = nextDate(5, 'weekly', 7);
  const targetSat = addDays(firstFri, 1);
  const h = makeHarness({
    groups: [fridayGroup(), otherGroup()],
    lessons: [
      makeLesson({ id: 'l1', date: firstFri }),
      makeLesson({ id: 'l2', date: addDays(firstFri, 7), sessionNumber: 2 }),
      // Partial overlap: 17:30-18:30 vs planned 17:00-18:00.
      makeLesson({ id: 'other1', groupId: 'g2', groupName: 'Gruppe Zwei', date: targetSat, time: '17:30' }),
    ],
    sessions: [makeSession(5)],
  });
  const before = JSON.stringify(h.lessons);
  const res = await executeTeacherCommand(makeCmd({ groupId: 'g1', weekday: 6, time: '17:00' }), h.ctx);
  assert.equal(res.ok, false, res.message);
  assert.ok(res.message.includes('Gruppe Zwei'), 'names occupying group');
  assert.ok(res.message.includes(targetSat), 'names conflict date');
  assert.ok(res.message.includes('لم يتم تغيير أي شيء'), 'ar refusal');
  assert.ok(res.message.includes('Refused:') && res.message.includes('double-book'), 'en refusal');
  assert.ok(res.message.includes('Abgelehnt:'), 'de refusal');
  assert.equal(JSON.stringify(h.lessons), before, 'zero lesson mutations');
  assert.deepEqual(h.spies.updateLesson, []);
  assert.deepEqual(h.spies.deleteLesson, []);
  assert.deepEqual(h.spies.updateGroup, []);
  assert.equal(h.spies.generate, 0);
  assert.deepEqual(h.spies.patchZoom, []);
});

await check('pass6 #2: time-only change onto another group hour refuses atomically', async () => {
  const firstFri = nextDate(5, 'weekly', 7);
  const h = makeHarness({
    groups: [fridayGroup(), otherGroup()],
    lessons: [
      makeLesson({ id: 'l1', date: firstFri }),
      makeLesson({ id: 'other1', groupId: 'g2', groupName: 'Gruppe Zwei', date: firstFri, time: '17:00' }),
    ],
    sessions: [makeSession(5)],
  });
  const res = await executeTeacherCommand(makeCmd({ groupId: 'g1', weekday: 5, time: '17:00' }), h.ctx);
  assert.equal(res.ok, false, res.message);
  assert.ok(res.message.includes('Gruppe Zwei'));
  assert.equal(h.lessons.find((l) => l.id === 'l1')!.time, '15:00', 'lesson untouched');
  assert.deepEqual(h.spies.updateGroup, []);
  assert.equal(h.spies.generate, 0);
});

await check('pass6 #2: cancelled/completed/deleted/other-time occupants do not block the move', async () => {
  const firstFri = nextDate(5, 'weekly', 7);
  const targetSat = addDays(firstFri, 1);
  // Pass7 #3: otherGroup's standing Saturday 17:30 slot now rightly
  // blocks a Saturday 17:00 move on every later week, so this
  // fixture's occupant group stands on Sunday — only the
  // cancelled/completed/deleted/other-time rows sit on targetSat.
  const sundayOther = makeGroup({
    id: 'g2', name: 'Gruppe Zwei',
    scheduleDays: ['Sunday'], schedules: [{ day: 'Sunday', time: '17:30' }],
    scheduleDayTimes: { Sunday: '17:30' },
  });
  const h = makeHarness({
    groups: [fridayGroup(), sundayOther],
    lessons: [
      makeLesson({ id: 'l1', date: firstFri }),
      makeLesson({ id: 'c1', groupId: 'g2', groupName: 'Gruppe Zwei', date: targetSat, time: '17:00', status: 'cancelled' }),
      makeLesson({ id: 'c2', groupId: 'g2', groupName: 'Gruppe Zwei', date: targetSat, time: '17:00', status: 'completed' }),
      makeLesson({ id: 'c3', groupId: 'g2', groupName: 'Gruppe Zwei', date: targetSat, time: '17:00', deleted: true } as Partial<Lesson> & { id: string }),
      makeLesson({ id: 'c4', groupId: 'g2', groupName: 'Gruppe Zwei', date: targetSat, time: '19:00' }),
    ],
    sessions: [makeSession(5)],
  });
  const res = await executeTeacherCommand(makeCmd({ groupId: 'g1', weekday: 6, time: '17:00' }), h.ctx);
  assert.equal(res.ok, true, res.message);
  assert.equal(h.lessons.find((l) => l.id === 'l1')!.date, targetSat);
  assert.equal(h.lessons.find((l) => l.id === 'l1')!.time, '17:00');
});

/* ---------------------------------------------------------- #3 size gate */
await check('pass6 #3: file-size helper boundaries (cap inclusive, invalid refused)', () => {
  assert.equal(isPageImagesBundleFileSizeValid(0), true);
  assert.equal(isPageImagesBundleFileSizeValid(MAX_PAGE_IMAGES_BUNDLE_CHARS), true);
  assert.equal(isPageImagesBundleFileSizeValid(MAX_PAGE_IMAGES_BUNDLE_CHARS + 1), false);
  assert.equal(isPageImagesBundleFileSizeValid(500 * 1024 * 1024), false);
  assert.equal(isPageImagesBundleFileSizeValid(-1), false);
  assert.equal(isPageImagesBundleFileSizeValid(Number.NaN), false);
  assert.equal(isPageImagesBundleFileSizeValid(undefined), false);
  assert.equal(isPageImagesBundleFileSizeValid('1024'), false);
});

await check('pass6 #3: both import surfaces gate file.size before readAsText with ar/en/de refusal', () => {
  const surfaces: Array<[string, string]> = [
    ['SmartBackupCenter', read('src/components/SmartBackupCenter.tsx')],
    ['GrammarPageImagesPanel', read('src/shared/components/GrammarPageImagesPanel.tsx')],
  ];
  for (const [name, src] of surfaces) {
    assert.ok(src.includes('isPageImagesBundleFileSizeValid(file.size)'), `${name} gates on file.size`);
    const gateIdx = src.indexOf('isPageImagesBundleFileSizeValid(file.size)');
    // The page-images readAsText is the one after the gate (backup
    // imports earlier in SmartBackupCenter have their own gate).
    const readIdx = src.indexOf('reader.readAsText(file)', gateIdx);
    assert.ok(readIdx > gateIdx, `${name}: gate precedes its readAsText`);
    assert.ok(src.includes('لم يتم الاستيراد') && src.includes('Import refused') && src.includes('Import abgelehnt'), `${name} ar/en/de refusal`);
    assert.ok(src.includes('P2P'), `${name} points at P2P transfer`);
  }
  // Executor pins: parity delta + cross-group preflight wiring.
  const exec = read('src/services/teacherCommandExecutors.ts');
  assert.ok(exec.includes('weekdayMoveDeltaDays(moveFromWeekday, weekday, group.scheduleRecurrence)'));
  assert.ok(exec.includes('moveDeltaDays += isBiweekly ? 14 : 7'));
  assert.ok(exec.includes('const checkOverlap = await resolveCheckOverlap(ctx);'));
});

console.log(`✅ All Review20 Fix6 Core Tests Passed Successfully! (${passed} checks)`);
