import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { executeTeacherCommand, todayLocalDateStr } from '../services/teacherCommandExecutors';
import {
  alignStudentRecurrenceForGroup,
  findStandingConflictedSlots,
  isDateMatchingGroupRecurrence,
} from '../utils/scheduleUtils';
import {
  checkOverlapIncludingSameGroup,
  findInvalidBiweeklyAutoLessons,
  isHistoricalOrLockedLesson,
  isSurvivingSameGroupLesson,
} from '../utils/lessonUtils';
import { isImageDimensionsTooLargeError } from '../utils/fileImportGuards';
import {
  extractionImageRejection,
  MAX_EXTRACTION_IMAGE_BYTES,
} from '../shared/components/LernstudioAiModal';
import {
  downscaleSchoolLogoDataUrl,
  probeDataUrlImageDimensions,
  schoolLogoDimensionsTooLargeMessage,
  validateSchoolLogoDimensions,
  validateSchoolLogoFile,
} from '../utils/schoolLogoUpload';
import { reconcileGroupWeeklySessions } from '../services/zoomSessionStandardizer';
import { buildZoomMigrationPreview } from '../services/zoomService';
import type { Group, GroupWeeklySession, Lesson, ScheduleRecurrence, Student } from '../types';
import type { TeacherCommandContext, TeacherCommandDoc } from '../shared/teacherCommands';

// Review20 pass9 core fixes (6):
// #1 manual makeup lessons exempt from BOTH group-edit sweeps.
// #2 manual add/reschedule same-group non-exact overlap refuses
//    (AddLessonModal + MCP add/reschedule; exact duplicate stays
//    refused, back-to-back allows).
// #3 locked definition = full biweekly-cleanup lock set; boot
//    stale purge adopts the shared helper.
// #4 trash restore aligns recurrence (student + group-linked +
//    re-linked) with a naming toast ar/en/de.
// #5 photo-to-set extraction byte+dimension bounds; school logo
//    byte+dimension bounds, resized decode both.
// #6 Zoom/Calendar deferral per-slot: free slots reconcile, the
//    conflicted slot defers, retry recomputes (never recreates a
//    still-conflicted series), toast names only the deferred slot.

console.log('--- Running Review20 Fix9 Core Tests ---');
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
function nextDate(weekday: number, recurrence: ScheduleRecurrence = 'weekly', minOffset = 0): string {
  let d = addDays(todayLocalDateStr(), minOffset);
  for (let i = 0; i < 90; i++) {
    if (new Date(`${d}T00:00:00`).getDay() === weekday && isDateMatchingGroupRecurrence(recurrence, d)) return d;
    d = addDays(d, 1);
  }
  throw new Error('no date found');
}
function makeGroup(partial: Partial<Group> & { id: string }): Group {
  return {
    name: 'Gruppe Eins',
    grade: 'Grade 6',
    type: 'online',
    monthlyPackagePrice: 1600,
    sessionCount: 4,
    scheduleDays: ['Monday'],
    schedules: [{ day: 'Monday', time: '15:00' }],
    scheduleTime: '15:00',
    scheduleDayTimes: { Monday: '15:00' },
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
function makeCmd(type: string, payload: Record<string, unknown>): TeacherCommandDoc {
  return {
    id: `cmd_${type}`,
    type,
    payload,
    status: 'pending',
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    createdBy: 'mcp',
    ownerUid: 'teacher1',
  } as unknown as TeacherCommandDoc;
}
function makeHarness(opts: { groups: Group[]; fullLessons?: Lesson[] }) {
  const groups = opts.groups.map((g) => ({ ...g }));
  const fullLessons = (opts.fullLessons ?? []).map((l) => ({ ...l }));
  const spies = { updateLesson: [] as string[], addLesson: 0 };
  const ctx = {
    students: [] as Student[],
    groups,
    lessons: fullLessons,
    payments: [],
    getFullLessonsSnapshot: () => fullLessons,
    updateLesson: async (id: string, updates: Partial<Lesson>) => {
      spies.updateLesson.push(id);
      const l = fullLessons.find((x) => x.id === id);
      if (l) Object.assign(l, updates);
    },
    updateGroup: async () => {},
    generateGroupScheduleLessons: async () => {},
    addLesson: (data: Partial<Lesson>) => {
      spies.addLesson++;
      const created = makeLesson({ id: `new_${spies.addLesson}`, ...data } as Partial<Lesson> & { id: string });
      fullLessons.push(created);
      return [created];
    },
    app: { teacherCommandServices: { getGroupWeeklySessions: () => [] } },
  } as unknown as TeacherCommandContext;
  return { ctx, spies };
}
function pngHeader(width: number, height: number): Uint8Array {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  b.set([0, 0, 0, 13], 8);
  b.set([0x49, 0x48, 0x44, 0x52], 12);
  const dv = new DataView(b.buffer);
  dv.setUint32(16, width);
  dv.setUint32(20, height);
  return b;
}

/* ---------------------------------------------------------- #1 sweeps */
await check('pass9 #1: manual makeup exempt from BOTH sweeps (updateGroup + generator recurrence)', () => {
  const app = read('src/context/AppContext.tsx');
  const updateGroup = app.slice(app.indexOf('const updateGroup = useCallback'), app.indexOf('const deleteGroup'));
  // FIX165-A: manual exempt unless a poisoned series row.
  assert.ok(updateGroup.includes('if (!isPoisonedSeriesRow(l)) return l;'), 'updateGroup sweep exempts manual');
  assert.ok(
    updateGroup.indexOf('if (!isPoisonedSeriesRow(l)) return l;') < updateGroup.indexOf('if (!matchesSlot) { scheduleSwept.push(l); return wrapDeletion(l); }'),
    'exemption before slot sweep deletion',
  );
  // Generation occupant probe sees the surviving manual makeup.
  assert.ok(updateGroup.includes('isSurvivingSameGroupLesson(l, todayStr,'), 'updateGroup probe surviving rule');
  const generate = app.slice(app.indexOf('const generateGroupScheduleLessons'), app.indexOf('// F-P2-12'));
  assert.ok(generate.includes('if (!l.isAutoGenerated) return l;'), 'generator recurrence sweep exempts manual');
  assert.ok(
    generate.indexOf('if (!l.isAutoGenerated) return l;') <
      generate.indexOf('if (!onSlot && !isDateMatchingGroupRecurrence(targetGroup.scheduleRecurrence, l.date))'),
    'exemption before parity sweep deletion (price-only save path)',
  );
  // The surviving rule itself: manual opposite-parity / non-slot survives.
  const today = todayLocalDateStr();
  const makeup = makeLesson({ id: 'mk', date: addDays(today, 7), time: '19:30', isAutoGenerated: false });
  assert.equal(isSurvivingSameGroupLesson(makeup, today, false), true);
  assert.equal(isSurvivingSameGroupLesson({ ...makeup, isAutoGenerated: undefined }, today, false), true);
  assert.equal(isSurvivingSameGroupLesson({ ...makeup, isAutoGenerated: true }, today, false), false, 'stale auto still sweepable');
});

/* ---------------------------------------------------------- #2 manual overlap */
await check('pass9 #2: MCP add/reschedule same-group non-exact overlap refuses; exact refuses; back-to-back allows', async () => {
  const sat = nextDate(6, 'weekly', 7);
  const mine = makeGroup({ id: 'g1', name: 'Mine', schedules: [{ day: 'Saturday', time: '17:00' }], scheduleDays: ['Saturday'], scheduleTime: '17:00' });
  const standing = makeLesson({ id: 'st', date: sat, time: '17:00' });

  // Add 17:30 over own group's 17:00-18:00.
  const h1 = makeHarness({ groups: [mine], fullLessons: [standing] });
  const refusedAdd = await executeTeacherCommand(makeCmd('add_lesson', { groupId: 'g1', date: sat, time: '17:30' }), h1.ctx);
  assert.equal(refusedAdd.ok, false, refusedAdd.message);
  assert.equal(h1.spies.addLesson, 0);

  // Add exact duplicate still refuses; back-to-back 18:00 allows.
  const h2 = makeHarness({ groups: [mine], fullLessons: [standing] });
  const refusedExact = await executeTeacherCommand(makeCmd('add_lesson', { groupId: 'g1', date: sat, time: '17:00' }), h2.ctx);
  assert.equal(refusedExact.ok, false, refusedExact.message);
  const h3 = makeHarness({ groups: [mine], fullLessons: [standing] });
  const allowed = await executeTeacherCommand(makeCmd('add_lesson', { groupId: 'g1', date: sat, time: '18:00' }), h3.ctx);
  assert.equal(allowed.ok, true, allowed.message);

  // Reschedule a makeup onto 17:30 over the same group's standing.
  const makeup = makeLesson({ id: 'mk', date: addDays(sat, 1), time: '19:00', isAutoGenerated: false });
  const h4 = makeHarness({ groups: [mine], fullLessons: [standing, makeup] });
  const refusedMove = await executeTeacherCommand(
    makeCmd('reschedule_lesson', { lessonId: 'mk', newDate: sat, newTime: '17:30' }),
    h4.ctx,
  );
  assert.equal(refusedMove.ok, false, refusedMove.message);
  assert.deepEqual(h4.spies.updateLesson, []);

  const h5 = makeHarness({ groups: [mine], fullLessons: [standing, makeup] });
  const allowedMove = await executeTeacherCommand(
    makeCmd('reschedule_lesson', { lessonId: 'mk', newDate: sat, newTime: '18:00' }),
    h5.ctx,
  );
  assert.equal(allowedMove.ok, true, allowedMove.message);

  // Helper sanity + AddLessonModal wiring.
  assert.equal(
    checkOverlapIncludingSameGroup(
      { id: 'p', groupId: 'g1', date: sat, time: '17:30', durationMinutes: 60, status: 'scheduled' },
      standing,
    ),
    true,
  );
  const modal = read('src/components/AddLessonModal.tsx');
  assert.equal((modal.match(/checkOverlapIncludingSameGroup\(dummyLesson, l\)/g) || []).length, 2, 'both add paths including-same-group');
  assert.ok(!modal.includes('checkOverlap(dummyLesson'), 'no plain same-group-blind probe left');
});

/* ---------------------------------------------------------- #3 locked unify */
await check('pass9 #3: locked definition covers exempted/report-paid/exam/homework-desc/quick-notes; boot purge adopts it', () => {
  const today = todayLocalDateStr();
  const future = addDays(today, 7);
  const base = makeLesson({ id: 'x', date: future, isAutoGenerated: true });
  assert.equal(isHistoricalOrLockedLesson(base, today), false, 'plain future auto still sweepable');
  assert.equal(isHistoricalOrLockedLesson({ ...base, paymentStatus: 'exempted' }, today), true, 'exempted locks');
  assert.equal(isHistoricalOrLockedLesson({ ...base, report: { paymentStatus: 'paid' } }, today), true, 'report-paid locks');
  assert.equal(isHistoricalOrLockedLesson({ ...base, report: { paymentStatus: 'exempted' } }, today), true, 'report-exempted locks');
  assert.equal(isHistoricalOrLockedLesson({ ...base, report: { examScore: 9 } }, today), true, 'examScore locks');
  assert.equal(isHistoricalOrLockedLesson({ ...base, report: { homeworkDescription: 'S. 12' } }, today), true, 'homeworkDescription locks');
  assert.equal(isHistoricalOrLockedLesson({ ...base, quickNotes: 'note' }, today), true, 'quickNotes locks');
  assert.equal(isHistoricalOrLockedLesson({ ...base, quickNotes: '   ' }, today), false, 'blank quickNotes does not lock');
  assert.equal(
    isHistoricalOrLockedLesson({ ...base, report: { studentAttendance: { s1: 'present' } } }, today),
    true,
    'studentAttendance locks (boot purge missed it)',
  );

  // Equivalence with the biweekly-cleanup finder: every locked shape
  // is excluded from its invalid list too.
  const groupB = makeGroup({ id: 'g1', scheduleRecurrence: 'biweekly_b' });
  const wrongParity = nextDate(1, 'biweekly_a', 7);
  const invalidBase = makeLesson({ id: 'l_auto_x', date: wrongParity, isAutoGenerated: true });
  assert.equal(findInvalidBiweeklyAutoLessons([invalidBase], [groupB]).length, 1, 'unlocked wrong-parity is invalid');
  for (const locked of [
    { ...invalidBase, paymentStatus: 'exempted' as const },
    { ...invalidBase, report: { paymentStatus: 'paid' as const } },
    { ...invalidBase, report: { examScore: 5 } },
    { ...invalidBase, report: { homeworkDescription: 'hw' } },
    { ...invalidBase, quickNotes: 'n' },
  ]) {
    assert.equal(findInvalidBiweeklyAutoLessons([locked], [groupB]).length, 0);
    assert.equal(isHistoricalOrLockedLesson(locked, today), true);
  }

  const app = read('src/context/AppContext.tsx');
  const refresh = app.slice(app.indexOf('const refreshCalendarAndDashboard'), app.indexOf('const addGroup = useCallback'));
  assert.ok(refresh.includes('!isHistoricalOrLockedLesson(lesson, todayStr)'), 'boot purge shared lock');
  assert.ok(!refresh.includes('lesson.report.quizScore === undefined'), 'narrow inline lock gone');
});

/* ---------------------------------------------------------- #4 trash restore */
await check('pass9 #4: trash restore aligns student + group-linked + re-linked, naming toast ar/en/de', () => {
  // delete -> flip group A->B -> restore: alignment picks B.
  assert.deepEqual(alignStudentRecurrenceForGroup('biweekly_a', 'biweekly_b'), {
    recurrence: 'biweekly_b',
    aligned: true,
  });
  const app = read('src/context/AppContext.tsx');
  const restore = app.slice(app.indexOf('const restoreItem = useCallback'), app.indexOf('const permanentlyDeleteItem'));
  assert.ok(restore.includes('alignRestoredStudent'), 'restore alignment helper');
  assert.ok(restore.includes('toastRestoreAlignment([target.item.name], liveGroup.name)'), 'single student restore aligns + names');
  assert.ok(restore.includes('groupRestoreAlignedNames'), 'group restore collects aligned names');
  assert.ok(
    (restore.match(/alignRestoredStudent\(/g) || []).length >= 5,
    'linked + re-linked restores align too',
  );
  assert.ok(
    restore.includes('بعد الاستعادة من المحذوفات') &&
      restore.includes('after restore from trash') &&
      restore.includes('Wiederherstellung'),
    'restore alignment surfaced ar/en/de',
  );
  assert.ok(!restore.includes('{ ...target.item, deleted: false } as any) : s)'), 'no verbatim student restore left');
});

/* ---------------------------------------------------------- #5 dimensions */
await check('pass9 #5: extraction byte+dimension gate before decode, ar/en/de', async () => {
  const pano = new File([pngHeader(20000, 5000) as BlobPart], 'pano.png', { type: 'image/png' });
  const panoRejection = await extractionImageRejection(pano);
  assert.ok(panoRejection.error?.includes('أبعاد الصورة'), panoRejection.error || '');
  assert.ok(panoRejection.error?.includes('dimensions too large'), panoRejection.error || '');
  assert.ok(panoRejection.error?.includes('zu groß'), panoRejection.error || '');
  assert.deepEqual(panoRejection.dims, { width: 20000, height: 5000 });

  const huge = new File([new Uint8Array(MAX_EXTRACTION_IMAGE_BYTES + 1) as BlobPart], 'huge.jpg', { type: 'image/jpeg' });
  const hugeRejection = await extractionImageRejection(huge);
  assert.ok(hugeRejection.error?.includes('كبيرة جدًا'), hugeRejection.error || '');
  assert.ok(hugeRejection.error?.includes('too large'), hugeRejection.error || '');
  assert.ok(hugeRejection.error?.includes('zu groß'), hugeRejection.error || '');

  const normal = new File([pngHeader(4032, 3024) as BlobPart], 'page.png', { type: 'image/png' });
  const okRejection = await extractionImageRejection(normal);
  assert.equal(okRejection.error, null);
  assert.deepEqual(okRejection.dims, { width: 4032, height: 3024 });

  const modal = read('src/shared/components/LernstudioAiModal.tsx');
  assert.ok(modal.indexOf('extractionImageRejection(file)') < modal.indexOf('createImageBitmap(file'), 'gate before decode');
  assert.ok(modal.includes('resizeWidth:'), 'resized decode');
});

await check('pass9 #5: school logo byte+dimension bounds — tiny panorama refused, never stored/decoded', async () => {
  const pano = new File([pngHeader(20000, 5000) as BlobPart], 'logo.png', { type: 'image/png' });
  assert.equal(validateSchoolLogoFile(pano).ok, true, 'byte cap alone passes the panorama');
  const dimCheck = await validateSchoolLogoDimensions(pano);
  assert.equal(dimCheck.ok, false);
  assert.equal(dimCheck.reason, 'dimensions');
  assert.equal(dimCheck.width, 20000);

  const panoDataUrl = `data:image/png;base64,${Buffer.from(pngHeader(20000, 5000)).toString('base64')}`;
  assert.deepEqual(probeDataUrlImageDimensions(panoDataUrl), { width: 20000, height: 5000 });
  let thrown: unknown = null;
  try {
    await downscaleSchoolLogoDataUrl(panoDataUrl, 'image/png');
  } catch (err) {
    thrown = err;
  }
  assert.ok(isImageDimensionsTooLargeError(thrown), 'small panorama data URL refused before small-enough return');

  const msg = schoolLogoDimensionsTooLargeMessage({ width: 20000, height: 5000 });
  assert.ok(msg.includes('أبعاد صورة الشعار كبيرة جدًا') && msg.includes('dimensions too large') && msg.includes('zu groß'), msg);

  const normalDataUrl = `data:image/png;base64,${Buffer.from(pngHeader(512, 512)).toString('base64')}`;
  assert.equal(await downscaleSchoolLogoDataUrl(normalDataUrl, 'image/png'), normalDataUrl, 'normal small logo unchanged');

  const logo = read('src/utils/schoolLogoUpload.ts');
  assert.ok(logo.indexOf('probeDataUrlImageDimensions(dataUrl)') < logo.indexOf('SCHOOL_LOGO_DOWNSCALE_BYTES) return'), 'probe before early return');
  assert.ok(logo.includes('resizeWidth: target.width'), 'resized decode');
});

/* ---------------------------------------------------------- #6 per-slot defer */
await check('pass9 #6: standing-conflict detection is per-slot with parity rules', () => {
  const mine = makeGroup({
    id: 'g1', name: 'Mine',
    schedules: [{ day: 'Saturday', time: '17:00' }, { day: 'Sunday', time: '17:00' }],
    scheduleDays: ['Saturday', 'Sunday'],
  });
  const occupant = makeGroup({
    id: 'g2', name: 'Occupant',
    schedules: [{ day: 'Saturday', time: '17:30' }], scheduleDays: ['Saturday'], scheduleTime: '17:30',
  });
  const conflicted = findStandingConflictedSlots(mine, [mine, occupant]);
  assert.equal(conflicted.length, 1, 'only Saturday deferred, Sunday free');
  assert.equal(conflicted[0].weekday, 6);
  assert.equal(conflicted[0].occupantName, 'Occupant');

  // Back-to-back is not a conflict.
  const backToBack = makeGroup({ id: 'g3', name: 'Next', schedules: [{ day: 'Saturday', time: '18:00' }], scheduleDays: ['Saturday'] });
  assert.equal(findStandingConflictedSlots(mine, [mine, backToBack]).length, 0);

  // Biweekly A vs B never meet; weekly vs biweekly does.
  const groupA = makeGroup({ id: 'gA', name: 'A', scheduleRecurrence: 'biweekly_a', schedules: [{ day: 'Saturday', time: '17:00' }], scheduleDays: ['Saturday'] });
  const groupB = makeGroup({ id: 'gB', name: 'B', scheduleRecurrence: 'biweekly_b', schedules: [{ day: 'Saturday', time: '17:00' }], scheduleDays: ['Saturday'] });
  assert.equal(findStandingConflictedSlots(groupA, [groupA, groupB]).length, 0, 'A vs B no deferral');
  assert.equal(findStandingConflictedSlots(mine, [mine, groupB]).length, 1, 'weekly vs biweekly defers');

  // Archived/deleted occupants do not defer.
  assert.equal(findStandingConflictedSlots(mine, [mine, { ...occupant, status: 'archived' }]).length, 0);
});

await check('pass9 #6: reconcile defers only the conflicted slot; existing deferred session preserved untouched', () => {
  const mine = makeGroup({
    id: 'g1', name: 'Mine',
    schedules: [{ day: 'Saturday', time: '17:00' }, { day: 'Sunday', time: '17:00' }],
    scheduleDays: ['Saturday', 'Sunday'],
  });
  const deferred = [{ weekday: 6, startTime: '17:00' }];
  const rec = reconcileGroupWeeklySessions({ group: mine, existingSessions: [], deferredSlots: deferred });
  const active = rec.sessions.filter((s) => !s.deleted && s.groupId === 'g1');
  assert.equal(active.length, 1, 'free Sunday session created, deferred Saturday none');
  assert.equal(active[0].weekday, 0);

  // Existing Saturday session at the OLD time (15:00) + Sunday
  // session: editing Saturday onto the conflicted 17:00 must not
  // move/archive the Saturday session, Sunday still reconciles.
  const before = reconcileGroupWeeklySessions({
    group: { ...mine, schedules: [{ day: 'Saturday', time: '15:00' }, { day: 'Sunday', time: '17:00' }] },
    existingSessions: [],
  }).sessions;
  const satBefore = before.find((s) => s.weekday === 6)!;
  const rec2 = reconcileGroupWeeklySessions({ group: mine, existingSessions: before, deferredSlots: deferred });
  const satAfter = rec2.sessions.find((s) => s.id === satBefore.id)!;
  assert.equal(satAfter.deleted, false, 'deferred session not archived');
  assert.equal(satAfter.startTime, '15:00', 'deferred session not moved onto conflicted slot');
  assert.equal(satAfter.updatedAt, satBefore.updatedAt, 'deferred session untouched');
  assert.ok(rec2.sessions.some((s) => !s.deleted && s.weekday === 0), 'free slot still present');

  // Retry after occupant moves: no deferral -> Saturday reconciles.
  const rec3 = reconcileGroupWeeklySessions({ group: mine, existingSessions: rec2.sessions, deferredSlots: [] });
  const satRetry = rec3.sessions.find((s) => !s.deleted && s.weekday === 6)!;
  assert.equal(satRetry.startTime, '17:00', 'freed slot reconciles on retry');
});

await check('pass9 #6: auto-sync preview never recreates the deferred series; AppContext recomputes per edit', () => {
  const mine = makeGroup({
    id: 'g1', name: 'Mine',
    schedules: [{ day: 'Saturday', time: '17:00' }, { day: 'Sunday', time: '17:00' }],
    scheduleDays: ['Saturday', 'Sunday'],
  });
  const occupant = makeGroup({
    id: 'g2', name: 'Occupant',
    schedules: [{ day: 'Saturday', time: '17:00' }], scheduleDays: ['Saturday'], scheduleTime: '17:00',
  });
  const pendingSat = {
    id: 'gws_g1_6_1700', groupId: 'g1', groupNameSnapshot: 'Mine',
    weekday: 6, weekdayName: 'Saturday', startTime: '17:00', durationMinutes: 60,
    timezone: 'Africa/Cairo', recurrence: 'weekly', sessionCode: 'MINE-SAT',
    standardizedTitle: 'Mine Saturday', sessionMode: 'online',
    meetingSource: 'zoom_api', syncState: 'pending',
    calendarSyncStatus: 'not_synced', updatedAt: 1, deleted: false,
  } as unknown as GroupWeeklySession;
  const preview = buildZoomMigrationPreview({
    groups: [mine],
    existingSessions: [pendingSat],
    conflictCheckGroups: [mine, occupant],
  });
  assert.ok(!preview.items.some((i) => i.sessionId === pendingSat.id), 'pending deferred session not actionable');
  assert.ok(preview.items.some((i) => i.weekdayName === 'Sunday'), 'free Sunday session actionable');
  assert.ok(
    preview.reconciledSessions.some((s) => s.id === pendingSat.id && !s.deleted),
    'deferred session preserved in reconciled set',
  );

  const app = read('src/context/AppContext.tsx');
  assert.ok(app.includes('computeDeferredExternalSlots'), 'deferral recomputed in AppContext');
  assert.ok(!app.includes('fullySkippedSlot'), 'all-or-nothing deferral gone');
  const updateGroup = app.slice(app.indexOf('const updateGroup = useCallback'), app.indexOf('const deleteGroup'));
  assert.ok(updateGroup.includes('reconcileGroupSessionsState(updatedGroup, { deferredSlots: deferredSlotArgs })'), 'updateGroup per-slot reconcile');
  assert.ok(updateGroup.includes('computeDeferredExternalSlots(updatedGroup,'), 'retry edit recomputes deferral');
  assert.ok(
    updateGroup.includes('لم يُحدَّث اجتماع Zoom/التقويم لميعاد') &&
      updateGroup.includes('Zoom/Calendar series for the') &&
      updateGroup.includes('Zoom-/Kalenderserie für den Termin'),
    'deferred slot named ar/en/de',
  );
  assert.ok(updateGroup.includes('باقي المواعيد حُدِّثت عاديًا'), 'truthful partial-update note');
  const addGroup = app.slice(app.indexOf('const addGroup = useCallback'), app.indexOf('const duplicateGroup'));
  assert.ok(addGroup.includes('reconcileGroupSessionsState(newGroup, { deferredSlots: deferredSlotArgs })'), 'addGroup per-slot reconcile');
  assert.ok(addGroup.includes('باقي المواعيد وحصصها تُنشأ عاديًا'), 'truthful partial-create note');
  assert.ok(!addGroup.includes('فلم تُنشأ حصصها'), 'no false all-lessons-not-created claim');
});

console.log(`\nReview20 Fix9 Core: ${passed} checks passed.`);
