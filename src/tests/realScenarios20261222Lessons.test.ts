import assert from 'node:assert/strict';
import {
  checkOverlap, areDuplicateLessons, deduplicateLessonList,
  assignSessionNumberForNewLesson, getLessonSessionNumber,
  resequenceScheduledLessonsAfterChange, filterSelectableGroups,
} from '../utils/lessonUtils';
import {
  getProjectedLessonsForRange, projectStandingGroupSlotsForDate,
  getUpcomingGroupSchedule, pickUpcomingGroupLesson, getAlternatingWeek,
} from '../utils/scheduleUtils';
import { getLessonsForDate, getPendingPastLessons } from '../utils/dailyLessonUtils';
import { findMissingStandingLessons } from '../utils/missingStandingLessons';
import { getStudentsForGroup } from '../utils/groupScheduleUtils';
import { findDuplicateNameInGroup, selectGroupArchiveRestoreBatch, isArchivedRecord } from '../utils/studentGroupGuards';
import { toEnglishGroupName, englishizeGroupNames } from '../utils/nameUtils';

/**
 * REAL scenario matrix 2026-12-22 — lessons/calendar/groups/students.
 * Anchor week (Africa/Cairo): Mon 21, Tue 22 (today), Wed 23, Thu 24,
 * Fri 25, Sat 26, Mon 28 Dec 2026. Run:
 * TZ=Africa/Cairo npx tsx src/tests/realScenarios20261222Lessons.test.ts
 */
let passed = 0; const failures: string[] = [];
const check = (name: string, fn: () => void) => {
  try { fn(); passed++; console.log('ok -', name); }
  catch (e: any) { failures.push(`${name}: ${e.message}`); console.log('FAIL -', name, '::', e.message); }
};

const karma = { id: 'gKarma', name: 'Karma und Judy', type: 'online', scheduleDays: ['Monday'], scheduleTime: '17:00', sessionCount: 4, pricePerSession: 150 };
const taleen = { id: 'gTaleen', name: 'Taleen Private', type: 'online', schedules: [{ day: 'Saturday', time: '10:00' }, { day: 'Wednesday', time: '20:00' }], scheduleTime: '10:00', sessionCount: 8, pricePerSession: 240 };
const bana = { id: 'gBana', name: 'Bana und Arwa', type: 'online', scheduleDays: ['Thursday'], scheduleTime: '17:30', sessionCount: 4 };
const students: any[] = [
  { id: 'sKarma', name: 'Karma', groupId: 'gKarma', status: 'active' },
  { id: 'sJudy', name: 'Judy', groupId: 'gKarma', status: 'active' },
  { id: 'sTaleen', name: 'Taleen Ahmed', groupId: 'gTaleen', status: 'active' },
];
const L = (o: any) => ({ id: 'l_x', groupId: 'gKarma', date: '2026-12-21', time: '17:00', durationMinutes: 60, status: 'scheduled', sessionNumber: 1, totalSessionsInPackage: 4, ...o });
const autoId = (g: string, d: string, t: string) => `l_auto_${g}_${d}_${t.replace(':', '')}`;

// ---------- A. Home/calendar visibility ----------
check('A1 standing Mon group projects on home Monday, not Tuesday', () => {
  assert.equal(getLessonsForDate('2026-12-21', [] as any, [karma] as any).length, 1);
  assert.equal(getLessonsForDate('2026-12-22', [] as any, [karma] as any).length, 0);
});
check('A2 twice-weekly 1:1 projects Wed 20:00 and Sat 10:00 only', () => {
  const wed = getLessonsForDate('2026-12-23', [] as any, [taleen] as any);
  assert.deepEqual(wed.map(l => l.time), ['20:00']);
  assert.deepEqual(getLessonsForDate('2026-12-26', [] as any, [taleen] as any).map(l => l.time), ['10:00']);
  assert.equal(getLessonsForDate('2026-12-24', [] as any, [taleen] as any).length, 0);
});
check('A3 explicit lesson replaces projection (no double row)', () => {
  const out = getLessonsForDate('2026-12-21', [L({ id: autoId('gKarma', '2026-12-21', '17:00') })] as any, [karma] as any);
  assert.equal(out.length, 1);
});
check('A4 cancelled standing lesson hidden on home, slot not re-projected', () => {
  const c = L({ id: autoId('gKarma', '2026-12-28', '17:00'), date: '2026-12-28', status: 'cancelled' });
  assert.equal(getLessonsForDate('2026-12-28', [c] as any, [karma] as any).length, 0);
});
check('A5 deleted standing lesson hidden, slot not re-projected', () => {
  const d = L({ id: autoId('gKarma', '2026-12-28', '17:00'), date: '2026-12-28', deleted: true, updatedAt: Date.now() });
  assert.equal(getLessonsForDate('2026-12-28', [d] as any, [karma] as any).length, 0);
});
check('A6 rescheduled lesson shows at new time only (old slot empty)', () => {
  const moved = L({ id: 'l_moved', date: '2026-12-21', time: '19:00' });
  const tomb = L({ id: `${autoId('gKarma', '2026-12-21', '17:00')}__slot_tombstone`, deleted: true });
  const out = getLessonsForDate('2026-12-21', [moved, tomb] as any, [karma] as any);
  assert.deepEqual(out.map(l => l.time), ['19:00']);
});
check('A7 quick 1:1 lesson (no group) shows on its day', () => {
  const q = L({ id: 'l_quick', groupId: 'quick_group', studentId: 'sJudy', studentName: 'Judy', date: '2026-12-22', time: '21:30' });
  const out = getLessonsForDate('2026-12-22', [q] as any, [karma] as any);
  assert.deepEqual(out.map(l => l.id), ['l_quick']);
});
check('A8 archived group projects nothing; its future scheduled lesson hidden', () => {
  const arch = { ...karma, status: 'archived' };
  assert.equal(getLessonsForDate('2026-12-28', [] as any, [arch] as any).length, 0);
  const fut = L({ id: 'l_fut', date: '2026-12-28' });
  assert.equal(getLessonsForDate('2026-12-28', [fut] as any, [arch] as any).length, 0);
});
check('A9 completed past lesson still visible on its day (history)', () => {
  const done = L({ id: 'l_done', status: 'completed', report: { attendanceStatus: 'present' } });
  assert.equal(getLessonsForDate('2026-12-21', [done] as any, [karma] as any).length, 1);
});
check('A10 two groups same evening both show, sorted by time', () => {
  const out = getLessonsForDate('2026-12-24', [] as any, [bana, { ...karma, id: 'gThu', name: 'Thu 16', scheduleDays: ['Thursday'], scheduleTime: '16:00' }] as any);
  assert.deepEqual(out.map(l => l.time), ['16:00', '17:30']);
});
check('A11 archived student 1:1 future lesson dropped when students passed', () => {
  const archSt = [{ id: 'sTaleen', name: 'Taleen Ahmed', groupId: 'gTaleen', status: 'archived', archived: true }];
  const fut = L({ id: 'l_t', groupId: 'gTaleen', studentId: 'sTaleen', date: '2026-12-23', time: '20:00', totalSessionsInPackage: 8 });
  const out = getLessonsForDate('2026-12-23', [fut] as any, [taleen] as any, undefined, { students: archSt as any });
  assert.equal(out.length, 0);
});
check('A12 pending-past: yesterday unmarked scheduled nags; completed/cancelled/future do not', () => {
  const rows = [
    L({ id: 'p1', date: '2026-12-21' }),
    L({ id: 'p2', groupId: 'gBana', date: '2026-12-17', time: '17:30', status: 'completed' }),
    L({ id: 'p3', groupId: 'gBana', date: '2026-12-10', time: '17:30', status: 'cancelled' }),
    L({ id: 'p4', date: '2026-12-28' }),
  ];
  assert.deepEqual(getPendingPastLessons(rows as any, '2026-12-22', [], students, [karma, bana] as any).map(l => l.id), ['p1']);
});

// ---------- B. Overlap / duplicates ----------
check('B1 overlapping lessons different groups conflict; back-to-back free', () => {
  assert.equal(checkOverlap(L({ id: 'a' }), L({ id: 'b', groupId: 'gBana', time: '17:30' })), true);
  assert.equal(checkOverlap(L({ id: 'a' }), L({ id: 'b', groupId: 'gBana', time: '18:00' })), false);
  assert.equal(checkOverlap(L({ id: 'a', durationMinutes: 90 }), L({ id: 'b', groupId: 'gBana', time: '18:00' })), true);
});
check('B2 same group same slot = duplicate; different time = not', () => {
  assert.equal(areDuplicateLessons(L({ id: 'a' }), L({ id: 'b' })), true);
  assert.equal(areDuplicateLessons(L({ id: 'a' }), L({ id: 'b', time: '19:00' })), false);
  assert.equal(areDuplicateLessons(L({ id: 'a' }), L({ id: 'b', date: '2026-12-28' })), false);
});
check('B3 dedupe keeps the completed/report twin over bare scheduled twin', () => {
  const bare = L({ id: 'bare', updatedAt: 1000 });
  const done = L({ id: 'done', status: 'completed', report: { attendanceStatus: 'present' }, updatedAt: 2000 });
  const out = deduplicateLessonList([bare, done] as any).deduplicated;
  assert.equal(out.length, 1); assert.equal(out[0].id, 'done');
});
check('B4 cancelled twin does not eat a re-created lesson in dedupe', () => {
  const canc = L({ id: 'c', status: 'cancelled', updatedAt: 1000 });
  const rec = L({ id: 'r', updatedAt: 2000 });
  const out = deduplicateLessonList([canc, rec] as any).deduplicated;
  assert.ok(out.some((l: any) => l.id === 'r' && l.status === 'scheduled'));
});

// ---------- C. Cycle numbering ----------
const cycle = () => [1, 2, 3, 4].map(n => L({
  id: `c${n}`, date: ['2026-11-30', '2026-12-07', '2026-12-14', '2026-12-21'][n - 1],
  sessionNumber: n, status: n < 4 ? 'completed' : 'scheduled',
}));
check('C1 next lesson after 3 completed + 1 scheduled in 4-cycle is 1 of new cycle', () => {
  const n = assignSessionNumberForNewLesson(L({ id: 'new', date: '2026-12-28', sessionNumber: undefined }) as any, cycle() as any, { group: karma as any });
  assert.equal(n, 1);
});
check('C2 cancelled lesson frees its number for the next lesson', () => {
  const rows = cycle(); rows[3] = { ...rows[3], status: 'cancelled' };
  const n = assignSessionNumberForNewLesson(L({ id: 'new', date: '2026-12-28', sessionNumber: undefined }) as any, rows as any, { group: karma as any });
  assert.equal(n, 4);
});
check('C3 rescheduling (date move) does not renumber the moved lesson', () => {
  const rows = cycle(); const moved = { ...rows[3], date: '2026-12-23', time: '19:00' };
  const all = [...rows.slice(0, 3), moved];
  assert.equal(getLessonSessionNumber(moved as any, all as any, { group: karma as any }), 4);
});
check('C4 restoring a cancelled lesson keeps its original number', () => {
  const rows = cycle(); const restored = { ...rows[3], status: 'scheduled' };
  assert.equal(getLessonSessionNumber(restored as any, rows as any, { group: karma as any }), 4);
});
check('C5 8-cycle 1:1: lesson 8 then wrap to 1', () => {
  const rows = Array.from({ length: 7 }, (_, i) => L({
    id: `t${i + 1}`, groupId: 'gTaleen', studentId: 'sTaleen', totalSessionsInPackage: 8,
    date: `2026-11-${String(4 + i * 3).padStart(2, '0')}`, time: '20:00', sessionNumber: i + 1, status: 'completed',
  }));
  assert.equal(assignSessionNumberForNewLesson(
    L({ id: 't8', groupId: 'gTaleen', studentId: 'sTaleen', totalSessionsInPackage: 8, date: '2026-12-23', time: '20:00', sessionNumber: undefined }) as any,
    rows as any, { group: taleen as any }), 8);
});
check('C6 resequence after cancel does not renumber completed history', () => {
  const rows = cycle(); rows[3] = { ...rows[3], status: 'cancelled' };
  const out: any[] = resequenceScheduledLessonsAfterChange(rows as any, rows[3] as any, { group: karma as any }) as any;
  const list = Array.isArray(out) ? out : (out as any).lessons;
  for (const n of [1, 2, 3]) assert.equal(list.find((l: any) => l.id === `c${n}`)?.sessionNumber, n);
});

// ---------- D. Pull-to-refresh heal (missing standing lessons) ----------
const healBase = { today: '2026-12-22', horizonDays: 14 };
check('D1 auto-deleted standing lesson (audit evidence, no row) regenerates', () => {
  const id = autoId('gKarma', '2026-12-28', '17:00');
  const out = findMissingStandingLessons([karma], [], { ...healBase, automaticDeletedIds: new Set([id]) });
  assert.deepEqual(out.map(o => [o.action, o.date]), [['regenerate', '2026-12-28']]);
});
check('D2 teacher-deleted standing lesson never resurrects', () => {
  const id = autoId('gKarma', '2026-12-28', '17:00');
  const row = L({ id, date: '2026-12-28', deleted: true });
  assert.equal(findMissingStandingLessons([karma], [row], { ...healBase, teacherDeletedIds: new Set([id]) }).length, 0);
  assert.equal(findMissingStandingLessons([karma], [], { ...healBase, teacherDeletedIds: new Set([id]), automaticDeletedIds: new Set([id]) }).length, 0);
});
check('D3 purged lesson never resurrects even with auto evidence', () => {
  const id = autoId('gKarma', '2026-12-28', '17:00');
  assert.equal(findMissingStandingLessons([karma], [], { ...healBase, purgedLessonIds: new Set([id]), automaticDeletedIds: new Set([id]) }).length, 0);
});
check('D4 reschedule slot-tombstone blocks heal at old slot', () => {
  const tomb = L({ id: `${autoId('gKarma', '2026-12-28', '17:00')}__slot_tombstone`, date: '2026-12-28', deleted: true });
  const moved = L({ id: 'l_moved', date: '2026-12-28', time: '19:00' });
  assert.equal(findMissingStandingLessons([karma], [tomb, moved], { ...healBase, automaticDeletedIds: new Set([autoId('gKarma', '2026-12-28', '17:00')]) }).length, 0);
});
check('D5 deleted cancelled row is handled, not healed', () => {
  const row = L({ id: autoId('gKarma', '2026-12-28', '17:00'), date: '2026-12-28', status: 'cancelled', deleted: true });
  assert.equal(findMissingStandingLessons([karma], [row], healBase).length, 0);
});
check('D6 pre-audit deleted row (Judy case) restores', () => {
  const row = L({ id: autoId('gKarma', '2026-12-28', '17:00'), date: '2026-12-28', deleted: true });
  const out = findMissingStandingLessons([karma], [row], healBase);
  assert.deepEqual(out.map(o => o.action), ['restore']);
});
check('D7 live lesson present / archived group / no evidence = no heal', () => {
  assert.equal(findMissingStandingLessons([karma], [L({ id: 'x', date: '2026-12-28' })], healBase).length, 0);
  assert.equal(findMissingStandingLessons([{ ...karma, status: 'archived' }], [], { ...healBase, automaticDeletedIds: new Set([autoId('gKarma', '2026-12-28', '17:00')]) }).length, 0);
  assert.equal(findMissingStandingLessons([karma], [], healBase).length, 0);
});
check('D8 heal horizon covers next two Mondays but not beyond', () => {
  const ids = new Set([autoId('gKarma', '2026-12-28', '17:00'), autoId('gKarma', '2027-01-04', '17:00'), autoId('gKarma', '2027-01-11', '17:00')]);
  const out = findMissingStandingLessons([karma], [], { ...healBase, automaticDeletedIds: ids });
  assert.deepEqual(out.map(o => o.date), ['2026-12-28', '2027-01-04']);
});

// ---------- E. Standing projection / time change / recurrence ----------
check('E1 group time change 17:00->13:00: future projection at 13:00 only', () => {
  const changed = { ...karma, scheduleTime: '13:00' };
  const rows = projectStandingGroupSlotsForDate([changed] as any, '2026-12-28');
  assert.deepEqual(rows.map((r: any) => r.time), ['13:00']);
});
check('E2 biweekly group projects only on its week', () => {
  const wk = getAlternatingWeek('2026-12-21');
  const grp = { ...karma, scheduleRecurrence: wk === 'A' ? 'biweekly_a' : 'biweekly_b' };
  assert.equal(projectStandingGroupSlotsForDate([grp] as any, '2026-12-21').length, 1);
  assert.equal(projectStandingGroupSlotsForDate([grp] as any, '2026-12-28').length, 0);
  assert.equal(projectStandingGroupSlotsForDate([grp] as any, '2027-01-04').length, 1);
});
check('E3 range projection: Mon group over 2 weeks = 2 rows, no dup with explicit', () => {
  const explicit = L({ id: autoId('gKarma', '2026-12-21', '17:00') });
  const out = getProjectedLessonsForRange('2026-12-21', '2027-01-03', [karma] as any, [explicit] as any, undefined, [], [explicit] as any);
  assert.deepEqual(out.map((l: any) => l.date).sort(), ['2026-12-21', '2026-12-28']);
});
check('E4 upcoming: before today lesson -> today; after -> next week', () => {
  assert.equal(getUpcomingGroupSchedule(karma as any, new Date('2026-12-21T09:00:00'))?.date, '2026-12-21');
  assert.equal(getUpcomingGroupSchedule(karma as any, new Date('2026-12-21T18:30:00'))?.date, '2026-12-28');
});
check('E5 pickUpcoming skips cancelled/completed, takes next scheduled', () => {
  const rows = [L({ id: 'a', date: '2026-12-21', status: 'completed' }), L({ id: 'b', date: '2026-12-28', status: 'cancelled' }), L({ id: 'c', date: '2027-01-04' })];
  assert.equal(pickUpcomingGroupLesson(rows as any, 'gKarma', '2026-12-22')?.id, 'c');
});

// ---------- F. Groups/students lifecycle ----------
check('F1 English names: Arabic group name converts via students, English untouched', () => {
  const out = toEnglishGroupName('كارما وجودي', [{ name: 'Karma', nameAr: 'كارما' }, { name: 'Judy', nameAr: 'جودي' }]);
  assert.ok(!/[؀-ۿ]/.test(out), out); assert.ok(/Karma/.test(out) && /Judy/.test(out), out);
  assert.equal(toEnglishGroupName('Karma und Judy'), 'Karma und Judy');
});
check('F2 englishize collision gets (2), ids preserved, no merge', () => {
  const groups = [
    { id: 'g1', name: 'Karma und Judy' },
    { id: 'g2', name: 'كارما وجودي' },
  ];
  const { groups: out } = englishizeGroupNames(groups as any, [{ name: 'Karma', nameAr: 'كارما' }, { name: 'Judy', nameAr: 'جودي' }]);
  assert.equal(out.length, 2); assert.equal(out[0].name, 'Karma und Judy');
  assert.ok(/\(2\)$/.test(out[1].name), out[1].name); assert.equal(out[1].id, 'g2');
});
check('F3 selectable groups exclude archived/deleted', () => {
  const out = filterSelectableGroups([karma, { ...bana, status: 'archived' }, { ...taleen, deleted: true }] as any);
  assert.deepEqual(out.map((g: any) => g.id), ['gKarma']);
});
check('F4 group roster excludes archived/deleted students, dedupes rows', () => {
  const rows = [...students,
    { id: 'sOld', name: 'Old', groupId: 'gKarma', status: 'archived', archived: true },
    { id: 'sKarma', name: 'Karma', groupId: 'gKarma', status: 'active' }];
  assert.deepEqual(getStudentsForGroup(rows as any, 'gKarma').map(s => s.id).sort(), ['sJudy', 'sKarma']);
});
check('F5 duplicate student name in same group flagged; other group fine', () => {
  assert.ok(findDuplicateNameInGroup(students as any, 'Karma', 'gKarma'));
  assert.ok(!findDuplicateNameInGroup(students as any, 'Karma', 'gBana'));
  assert.ok(!findDuplicateNameInGroup(students as any, 'New Kid', 'gKarma'));
});
check('F6 group archive/restore batch revives only batch members', () => {
  const rows = [
    { id: 'a', name: 'A', groupId: 'gKarma', status: 'archived', archived: true, archivedGroupId: 'gKarma', archivedWithGroupId: 'gKarma', archivedWithGroupAt: 5000 },
    { id: 'b', name: 'B', groupId: 'gKarma', status: 'archived', archived: true, archivedGroupId: 'gKarma', archivedWithGroupId: 'gKarma', archivedWithGroupAt: 4000 },
    { id: 'c', name: 'C', groupId: 'gBana', status: 'active' },
  ];
  assert.deepEqual(selectGroupArchiveRestoreBatch(rows as any, { id: 'gKarma', archivedBatchAt: 5000 }).map(s => s.id), ['a']);
});
check('F7 archived record detection: status/flag/stamp, active is not', () => {
  assert.equal(isArchivedRecord({ status: 'archived' } as any), true);
  assert.equal(isArchivedRecord({ status: 'active', archived: true } as any), true);
  assert.equal(isArchivedRecord({ status: 'active' } as any), false);
});

// ---------- G. Deeper real-use probes ----------
check('G1 edit auto-lesson time 17->19 same day, no tombstone: home shows ONE lesson', () => {
  const edited = L({ id: autoId('gKarma', '2026-12-28', '17:00'), date: '2026-12-28', time: '19:00', isAutoGenerated: true });
  const out = getLessonsForDate('2026-12-28', [edited] as any, [karma] as any);
  assert.deepEqual(out.map(l => l.time), ['19:00']);
});
check('G2 group day change Mon->Tue: projection moves to Tuesday', () => {
  const changed = { ...karma, scheduleDays: ['Tuesday'] };
  assert.equal(getLessonsForDate('2026-12-28', [] as any, [changed] as any).length, 0);
  assert.equal(getLessonsForDate('2026-12-29', [] as any, [changed] as any).length, 1);
});
check('G3 archived student: past completed lesson history stays visible', () => {
  const archSt = [{ id: 'sTaleen', name: 'Taleen Ahmed', groupId: 'gTaleen', status: 'archived', archived: true }];
  const done = L({ id: 'l_tdone', groupId: 'gTaleen', studentId: 'sTaleen', date: '2026-12-19', time: '10:00', status: 'completed', totalSessionsInPackage: 8, report: { attendanceStatus: 'present' } });
  const out = getLessonsForDate('2026-12-19', [done] as any, [taleen] as any, undefined, { students: archSt as any });
  assert.equal(out.length, 1);
});
check('G4 Taleen interleaving: Sat#1 Wed#2 -> next Sat is #3 of 8', () => {
  const rows = [
    L({ id: 't1', groupId: 'gTaleen', studentId: 'sTaleen', date: '2026-12-19', time: '10:00', sessionNumber: 1, status: 'completed', totalSessionsInPackage: 8 }),
    L({ id: 't2', groupId: 'gTaleen', studentId: 'sTaleen', date: '2026-12-23', time: '20:00', sessionNumber: 2, status: 'scheduled', totalSessionsInPackage: 8 }),
  ];
  assert.equal(assignSessionNumberForNewLesson(
    L({ id: 't3', groupId: 'gTaleen', studentId: 'sTaleen', date: '2026-12-26', time: '10:00', sessionNumber: undefined, totalSessionsInPackage: 8 }) as any,
    rows as any, { group: taleen as any }), 3);
});
check('G5 cancel #2 mid-cycle with #3/#4 scheduled: new lesson after #4 wraps or fills?', () => {
  const rows = [1, 2, 3, 4].map(n => L({
    id: `m${n}`, date: ['2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28'][n - 1],
    sessionNumber: n, status: n === 1 ? 'completed' : n === 2 ? 'cancelled' : 'scheduled',
  }));
  // Real flow: cancel triggers resequence (tail compacts 3->2, 4->3),
  // then the next new lesson takes the freed tail number 4.
  const out: any = resequenceScheduledLessonsAfterChange(rows as any, rows[1] as any, { group: karma as any });
  const list = Array.isArray(out) ? out : out.lessons;
  assert.equal(list.find((l: any) => l.id === 'm3')?.sessionNumber, 2);
  assert.equal(list.find((l: any) => l.id === 'm4')?.sessionNumber, 3);
  assert.equal(assignSessionNumberForNewLesson(
    L({ id: 'm5', date: '2027-01-04', sessionNumber: undefined }) as any, list, { group: karma as any }), 4);
});
check('G6 extra same-group lesson same day (makeup) shows alongside standing', () => {
  const makeup = L({ id: 'l_makeup', date: '2026-12-21', time: '19:00' });
  const out = getLessonsForDate('2026-12-21', [makeup] as any, [karma] as any);
  assert.deepEqual(out.map(l => l.time), ['17:00', '19:00']);
});
check('G7 late lesson Fri 22:00 (Judy) projects and is upcoming that evening', () => {
  const judy = { id: 'gJudy', name: 'Judy Private', type: 'online', scheduleDays: ['Friday'], scheduleTime: '22:00', sessionCount: 4 };
  assert.deepEqual(getLessonsForDate('2026-12-25', [] as any, [judy] as any).map(l => l.time), ['22:00']);
  assert.equal(getUpcomingGroupSchedule(judy as any, new Date('2026-12-25T21:00:00'))?.date, '2026-12-25');
});
check('G8 restored-from-trash lesson visible again on home', () => {
  const restored = L({ id: 'l_rest', date: '2026-12-22', time: '18:00', groupId: 'quick_group', studentId: 'sJudy', deleted: false });
  assert.equal(getLessonsForDate('2026-12-22', [restored] as any, [karma] as any).length, 1);
});
check('G9 student moved to another group: roster updates both sides', () => {
  const moved = students.map(s => s.id === 'sJudy' ? { ...s, groupId: 'gBana' } : s);
  assert.deepEqual(getStudentsForGroup(moved as any, 'gKarma').map(s => s.id), ['sKarma']);
  assert.deepEqual(getStudentsForGroup(moved as any, 'gBana').map(s => s.id), ['sJudy']);
});
check('G10 duplicate group rows (sync twin) project once', () => {
  const out = getLessonsForDate('2026-12-21', [] as any, [karma, { ...karma }] as any);
  assert.equal(out.length, 1);
});
check('G11 offline group lesson + online overlapping still conflict (teacher is one person)', () => {
  assert.equal(checkOverlap(L({ id: 'a', type: 'offline' }), L({ id: 'b', groupId: 'gBana', time: '17:30', type: 'online' })), true);
});
check('G12 cancel then re-create same slot: new lesson visible, cancelled hidden', () => {
  const canc = L({ id: 'c1', date: '2026-12-28', status: 'cancelled', updatedAt: 1000 });
  const rec = L({ id: 'c2', date: '2026-12-28', updatedAt: 2000 });
  const out = getLessonsForDate('2026-12-28', [canc, rec] as any, [karma] as any);
  assert.deepEqual(out.map(l => l.id), ['c2']);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) { console.log(failures.join('\n')); process.exit(1); }
