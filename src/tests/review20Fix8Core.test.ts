import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { executeTeacherCommand, todayLocalDateStr } from '../services/teacherCommandExecutors';
import {
  alignStudentRecurrenceForGroup,
  isDateMatchingGroupRecurrence,
} from '../utils/scheduleUtils';
import {
  checkOverlap,
  checkOverlapIncludingSameGroup,
  isHistoricalOrLockedLesson,
  isSurvivingSameGroupLesson,
} from '../utils/lessonUtils';
import {
  IMAGE_DECODE_MAX_EDGE_PX,
  IMAGE_DECODE_MAX_PIXELS,
  isImageDimensionWithinDecodeCap,
  isImageDimensionsTooLargeError,
  probeImageDimensions,
} from '../utils/fileImportGuards';
import { validateCertificateBackgroundFile } from '../utils/aiBackgroundUtils';
import { scanQrFromSource } from '../services/sync/qrCodeService';
import { compressPageImageFile } from '../shared/lernstudioPageImageStore';
import type { Group, Lesson, ScheduleRecurrence, Student } from '../types';
import type { TeacherCommandContext, TeacherCommandDoc } from '../shared/teacherCommands';

// Review20 pass8 core fixes (6):
// #1 same-group locked/makeup lessons visible to generation +
//    duration overlap guards (exact same slot exempt).
// #2 MCP add/reschedule projection suppression reads the full
//    snapshot incl. deleted tombstones, not the RAM window.
// #3 recurrence entry/restore paths align (MCP add, core addStudent
//    incl. just-created group, restore-after-flip).
// #4 one shared locked-lesson definition (in-progress, quiz /
//    attendance-only, paymentStatus paid).
// #5 decoded-dimension bounds: header probe + pixel/edge cap +
//    createImageBitmap resize decode on cert/QR/student-doc.
// #6 occupied-slot create/edit defers Zoom/Calendar reconciliation.

console.log('--- Running Review20 Fix8 Core Tests ---');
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

interface Harness {
  ctx: TeacherCommandContext;
  spies: {
    updateLesson: string[];
    updateGroup: Array<{ id: string; updates: Partial<Group> }>;
    addLesson: number;
    addStudentData: Array<Record<string, unknown>>;
  };
}
function makeHarness(opts: {
  groups: Group[];
  ramLessons?: Lesson[];
  fullLessons?: Lesson[];
  students?: Student[];
}): Harness {
  const groups = opts.groups.map((g) => ({ ...g }));
  const ramLessons = (opts.ramLessons ?? []).map((l) => ({ ...l }));
  const fullLessons = (opts.fullLessons ?? opts.ramLessons ?? []).map((l) => ({ ...l }));
  const students = (opts.students ?? []).map((s) => ({ ...s }));
  const spies: Harness['spies'] = { updateLesson: [], updateGroup: [], addLesson: 0, addStudentData: [] };
  const ctx = {
    students,
    groups,
    lessons: ramLessons,
    payments: [],
    getFullLessonsSnapshot: () => fullLessons,
    updateLesson: async (id: string, updates: Partial<Lesson>) => {
      spies.updateLesson.push(id);
      const l = fullLessons.find((x) => x.id === id);
      if (l) Object.assign(l, updates);
    },
    updateGroup: async (id: string, updates: Partial<Group>) => {
      spies.updateGroup.push({ id, updates });
      const g = groups.find((x) => x.id === id);
      if (g) Object.assign(g, updates);
    },
    generateGroupScheduleLessons: async () => {},
    addLesson: (data: Partial<Lesson>) => {
      spies.addLesson++;
      const created = makeLesson({ id: `new_${spies.addLesson}`, ...data } as Partial<Lesson> & { id: string });
      fullLessons.push(created);
      return [created];
    },
    addStudent: (data: Record<string, unknown>) => {
      spies.addStudentData.push(data);
      return { id: 's_new', ...data } as unknown as Student;
    },
    app: { teacherCommandServices: { getGroupWeeklySessions: () => [] } },
  } as unknown as TeacherCommandContext;
  return { ctx, spies };
}

/* ---------------------------------------------------------- #1/#4 helpers */
await check('pass8 #1: including-same-group overlap sees locked/makeup neighbours, exact slot exempt', () => {
  const sat = nextDate(6, 'weekly', 7);
  const probe = { id: 'probe', groupId: 'g1', date: sat, time: '17:30', durationMinutes: 60, status: 'scheduled' };
  const paidSameGroup = makeLesson({ id: 'paid', date: sat, time: '17:00', amountPaid: 400, paymentStatus: 'paid' });
  // The pass7 seam is blind to it; the pass8 seam is not.
  assert.equal(checkOverlap(probe, paidSameGroup), false, 'old seam same-group blind');
  assert.equal(checkOverlapIncludingSameGroup(probe, paidSameGroup), true, 'paid 17:00 blocks generated 17:30');
  // Exact same slot = duplicate record, exempt.
  assert.equal(checkOverlapIncludingSameGroup({ ...probe, time: '17:00' }, paidSameGroup), false);
  // Back-to-back is not an overlap.
  assert.equal(checkOverlapIncludingSameGroup({ ...probe, time: '18:00' }, paidSameGroup), false);
  // Deleted/completed/cancelled never block; other groups still do.
  assert.equal(checkOverlapIncludingSameGroup(probe, { ...paidSameGroup, deleted: true }), false);
  assert.equal(checkOverlapIncludingSameGroup(probe, { ...paidSameGroup, status: 'completed' }), false);
  assert.equal(checkOverlapIncludingSameGroup(probe, { ...paidSameGroup, groupId: 'g2' }), true);
  // Duration shape: standing 17:00 lengthened to 120 into makeup 18:00.
  const lengthened = { id: 'l1', groupId: 'g1', date: sat, time: '17:00', durationMinutes: 120, status: 'scheduled' };
  const makeup = makeLesson({ id: 'mk', date: sat, time: '18:00' });
  assert.equal(checkOverlapIncludingSameGroup(lengthened, makeup), true);
  assert.equal(checkOverlapIncludingSameGroup({ ...lengthened, durationMinutes: 60 }, makeup), false);
});

await check('pass8 #4: one locked definition — in-progress, quiz/attendance-only, paid-status all lock', () => {
  const today = todayLocalDateStr();
  const future = addDays(today, 7);
  const base = makeLesson({ id: 'x', date: future });
  assert.equal(isHistoricalOrLockedLesson(base, today), false, 'plain future scheduled is sweepable');
  assert.equal(isHistoricalOrLockedLesson({ ...base, status: 'in_progress', date: today }, today), true, 'in-progress locks');
  assert.equal(isHistoricalOrLockedLesson({ ...base, report: { quizScore: 8 } }, today), true, 'quiz-only locks');
  assert.equal(
    isHistoricalOrLockedLesson({ ...base, report: { studentAttendance: { s1: 'present' } } }, today),
    true,
    'attendance-only locks',
  );
  assert.equal(isHistoricalOrLockedLesson({ ...base, paymentStatus: 'paid' }, today), true, 'paid-status locks');
  assert.equal(isHistoricalOrLockedLesson({ ...base, amountPaid: 1 }, today), true);
  assert.equal(isHistoricalOrLockedLesson({ ...base, studentPayments: { s1: { status: 'paid', amount: 10 } } }, today), true);
  assert.equal(isHistoricalOrLockedLesson({ ...base, date: addDays(today, -1) }, today), true, 'past locks');
  assert.equal(isHistoricalOrLockedLesson({ ...base, deleted: true }, today), true);
  // Surviving same-group occupant rule for generation.
  const staleAuto = { ...base, isAutoGenerated: true };
  assert.equal(isSurvivingSameGroupLesson(staleAuto, today, false), false, 'stale auto sweep fodder does not block');
  assert.equal(isSurvivingSameGroupLesson(staleAuto, today, true), true, 'slot-matching survives');
  assert.equal(isSurvivingSameGroupLesson({ ...staleAuto, amountPaid: 5 }, today, false), true, 'locked auto survives');
  assert.equal(isSurvivingSameGroupLesson({ ...base, isAutoGenerated: false }, today, false), true, 'manual makeup survives');
});

/* ---------------------------------------------------------- #2 tombstones */
await check('pass8 #2: MCP add/reschedule onto a DELETED standing slot allow (tombstone only in full snapshot)', async () => {
  const farTue = nextDate(2, 'weekly', 120);
  const mine = makeGroup({ id: 'g1', name: 'Mine', schedules: [{ day: 'Wednesday', time: '15:00' }], scheduleDays: ['Wednesday'] });
  const occupant = makeGroup({ id: 'g2', name: 'Occupant', schedules: [{ day: 'Tuesday', time: '17:00' }], scheduleDays: ['Tuesday'], scheduleTime: '17:00' });
  const tombstone = makeLesson({ id: 'del1', groupId: 'g2', groupName: 'Occupant', date: farTue, time: '17:00', deleted: true });
  const myLesson = makeLesson({ id: 'l1', date: nextDate(1, 'weekly', 7), time: '15:00' });

  // RAM window has no tombstone; full snapshot does.
  const h1 = makeHarness({ groups: [mine, occupant], ramLessons: [myLesson], fullLessons: [myLesson, tombstone] });
  const added = await executeTeacherCommand(makeCmd('add_lesson', { groupId: 'g1', date: farTue, time: '17:00' }), h1.ctx);
  assert.equal(added.ok, true, added.message);
  assert.equal(h1.spies.addLesson, 1);

  const h2 = makeHarness({ groups: [mine, occupant], ramLessons: [myLesson], fullLessons: [myLesson, tombstone] });
  const moved = await executeTeacherCommand(
    makeCmd('reschedule_lesson', { lessonId: 'l1', newDate: farTue, newTime: '17:00' }),
    h2.ctx,
  );
  assert.equal(moved.ok, true, moved.message);
  assert.deepEqual(h2.spies.updateLesson, ['l1']);

  // Without the tombstone the standing slot still refuses (no hole).
  const h3 = makeHarness({ groups: [mine, occupant], ramLessons: [myLesson], fullLessons: [myLesson] });
  const refused = await executeTeacherCommand(makeCmd('add_lesson', { groupId: 'g1', date: farTue, time: '17:00' }), h3.ctx);
  assert.equal(refused.ok, false, refused.message);
  assert.equal(h3.spies.addLesson, 0);
});

/* ---------------------------------------------------------- #1/#4 MCP duration */
await check('pass8 #1/#4: MCP edit_group lengthening into same-group makeup / in-progress neighbour refuses atomically', async () => {
  const mon = nextDate(1, 'weekly', 7);
  const mine = makeGroup({ id: 'g1', name: 'Mine', schedules: [{ day: 'Monday', time: '17:00' }], scheduleTime: '17:00', scheduleDayTimes: { Monday: '17:00' } });

  // Same-group makeup at 18:00 (also lengthened by the sync map).
  const standing = makeLesson({ id: 'st', date: mon, time: '17:00' });
  const makeup = makeLesson({ id: 'mk', date: mon, time: '18:00', isAutoGenerated: false });
  const h1 = makeHarness({ groups: [mine], fullLessons: [standing, makeup] });
  const refusedMakeup = await executeTeacherCommand(makeCmd('edit_group', { groupId: 'g1', lessonDurationMinutes: 120 }), h1.ctx);
  assert.equal(refusedMakeup.ok, false, refusedMakeup.message);
  assert.ok(refusedMakeup.message.includes('Refused') && refusedMakeup.message.includes('Abgelehnt'), 'trilingual');
  assert.equal(h1.spies.updateGroup.length, 0, 'nothing mutated');

  // In-progress lesson today lengthening into the next group.
  const today = todayLocalDateStr();
  const running = makeLesson({ id: 'run', date: today, time: '17:00', status: 'in_progress' });
  const nextGroup = makeGroup({ id: 'g2', name: 'NextGroup', schedules: [{ day: 'Monday', time: '18:00' }], scheduleTime: '18:00', scheduleDayTimes: { Monday: '18:00' } });
  const nextLesson = makeLesson({ id: 'nx', groupId: 'g2', groupName: 'NextGroup', date: today, time: '18:00' });
  const noSlotMine = makeGroup({ id: 'g1', name: 'Mine', schedules: [], scheduleDays: [] });
  const h2 = makeHarness({ groups: [noSlotMine, nextGroup], fullLessons: [running, nextLesson] });
  const refusedRunning = await executeTeacherCommand(makeCmd('edit_group', { groupId: 'g1', lessonDurationMinutes: 120 }), h2.ctx);
  assert.equal(refusedRunning.ok, false, refusedRunning.message);
  assert.ok(refusedRunning.message.includes('NextGroup'), refusedRunning.message);
  assert.equal(h2.spies.updateGroup.length, 0);

  // Safe lengthening with a same-group makeup far enough away allows.
  const farMakeup = makeLesson({ id: 'mk2', date: mon, time: '20:00', isAutoGenerated: false });
  const h3 = makeHarness({ groups: [mine], fullLessons: [standing, farMakeup] });
  const allowed = await executeTeacherCommand(makeCmd('edit_group', { groupId: 'g1', lessonDurationMinutes: 90 }), h3.ctx);
  assert.equal(allowed.ok, true, allowed.message);
});

/* ---------------------------------------------------------- #3 MCP add_student */
await check('pass8 #3: MCP add_student opposite/omitted recurrence aligns to biweekly group with note', async () => {
  const groupB = makeGroup({ id: 'gB', name: 'GroupB', scheduleRecurrence: 'biweekly_b' });
  const payload = {
    name: 'Layla', certificateName: 'Layla', grade: 'Grade 6', groupId: 'gB', parentPhone: '01012345678',
  };
  const h1 = makeHarness({ groups: [groupB] });
  const opposite = await executeTeacherCommand(makeCmd('add_student', { ...payload, scheduleRecurrence: 'biweekly_a' }), h1.ctx);
  assert.equal(opposite.ok, true, opposite.message);
  assert.equal(h1.spies.addStudentData[0].scheduleRecurrence, 'biweekly_b', 'opposite aligned, not stranded');
  assert.ok(opposite.message.includes('Attendance rhythm aligned') && opposite.message.includes('angepasst'), 'note ar/en/de');

  const h2 = makeHarness({ groups: [groupB] });
  const omitted = await executeTeacherCommand(makeCmd('add_student', { ...payload, name: 'Omar' }), h2.ctx);
  assert.equal(omitted.ok, true, omitted.message);
  assert.equal(h2.spies.addStudentData[0].scheduleRecurrence, 'biweekly_b', 'omitted inherits group rhythm');

  const weekly = makeGroup({ id: 'gW', name: 'Weekly' });
  const h3 = makeHarness({ groups: [weekly] });
  const kept = await executeTeacherCommand(
    makeCmd('add_student', { ...payload, name: 'Sara', groupId: 'gW', scheduleRecurrence: 'biweekly_a' }),
    h3.ctx,
  );
  assert.equal(kept.ok, true, kept.message);
  assert.equal(h3.spies.addStudentData[0].scheduleRecurrence, 'biweekly_a', 'biweekly in weekly group kept (visible)');
  assert.deepEqual(alignStudentRecurrenceForGroup(undefined, 'biweekly_a'), { recurrence: 'biweekly_a', aligned: true });
});

/* ---------------------------------------------------------- #5 dimensions */
function pngHeader(width: number, height: number): Uint8Array {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  b.set([0, 0, 0, 13], 8);
  b.set([0x49, 0x48, 0x44, 0x52], 12); // IHDR
  const dv = new DataView(b.buffer);
  dv.setUint32(16, width);
  dv.setUint32(20, height);
  return b;
}
function jpegHeader(width: number, height: number): Uint8Array {
  // SOI, APP0 (len 16), SOF0 (len 17): precision, height, width.
  const b = new Uint8Array(2 + 18 + 19);
  b.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10], 0);
  const sof = 20;
  b.set([0xff, 0xc0, 0x00, 0x11, 0x08], sof);
  const dv = new DataView(b.buffer);
  dv.setUint16(sof + 5, height);
  dv.setUint16(sof + 7, width);
  return b;
}
function webpVp8xHeader(width: number, height: number): Uint8Array {
  const b = new Uint8Array(30);
  b.set([...'RIFF'].map((c) => c.charCodeAt(0)), 0);
  b.set([...'WEBP'].map((c) => c.charCodeAt(0)), 8);
  b.set([...'VP8X'].map((c) => c.charCodeAt(0)), 12);
  const w = width - 1;
  const h = height - 1;
  b.set([w & 0xff, (w >> 8) & 0xff, (w >> 16) & 0xff], 24);
  b.set([h & 0xff, (h >> 8) & 0xff, (h >> 16) & 0xff], 27);
  return b;
}

await check('pass8 #5: header probe parses PNG/JPEG/WebP dimensions; cap refuses panorama-class images', () => {
  assert.deepEqual(probeImageDimensions(pngHeader(20000, 5000)), { width: 20000, height: 5000 });
  assert.deepEqual(probeImageDimensions(jpegHeader(4032, 3024)), { width: 4032, height: 3024 });
  assert.deepEqual(probeImageDimensions(webpVp8xHeader(1920, 1080)), { width: 1920, height: 1080 });
  assert.equal(probeImageDimensions(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])), null);
  assert.equal(isImageDimensionWithinDecodeCap({ width: 20000, height: 5000 }), false, 'edge over cap');
  assert.equal(isImageDimensionWithinDecodeCap({ width: 12000, height: 8000 }), false, 'pixels over cap');
  assert.equal(isImageDimensionWithinDecodeCap({ width: 8000, height: 8000 }), true, '64MP boundary inclusive');
  assert.equal(isImageDimensionWithinDecodeCap({ width: IMAGE_DECODE_MAX_EDGE_PX, height: 100 }), true);
  assert.equal(isImageDimensionWithinDecodeCap({ width: 4032, height: 3024 }), true, 'phone photo fine');
  assert.ok(IMAGE_DECODE_MAX_PIXELS >= 36 * 1000 * 1000, 'cap not absurdly tight');
});

await check('pass8 #5: cert/QR/student-doc surfaces refuse over-cap dimensions before decode, ar/en/de where surfaced', async () => {
  const pano = new File([pngHeader(20000, 5000) as BlobPart], 'pano.png', { type: 'image/png' });
  const cert = await validateCertificateBackgroundFile(pano);
  assert.equal(cert.isValid, false);
  assert.equal(cert.width, 20000);
  assert.ok(cert.errorMessage?.includes('أبعاد الصورة كبيرة جدًا'), cert.errorMessage);
  assert.ok(cert.errorMessage?.includes('dimensions too large'), cert.errorMessage);
  assert.ok(cert.errorMessage?.includes('zu groß'), cert.errorMessage);

  assert.equal(await scanQrFromSource(pano), null, 'QR refuses over-cap dimensions');

  let thrown: unknown = null;
  try {
    await compressPageImageFile(pano, 1600, 0.82);
  } catch (err) {
    thrown = err;
  }
  assert.ok(isImageDimensionsTooLargeError(thrown), 'student-doc compress throws coded refusal');
});

/* ---------------------------------------------------------- source pins */
await check('pass8 #1/#4/#6: generators + duration + external-sync deferral wired in AppContext', () => {
  const app = read('src/context/AppContext.tsx');
  const boot = app.slice(app.indexOf('Auto-sync recurring group schedules'), app.indexOf('const updateProfile'));
  assert.ok(boot.includes('checkOverlapIncludingSameGroup(overlapProbe, l)'), 'rolling generator same-group guard');
  assert.ok(boot.includes('isSurvivingSameGroupLesson'), 'rolling generator surviving rule');

  const updateGroup = app.slice(app.indexOf('const updateGroup = useCallback'), app.indexOf('const deleteGroup'));
  assert.ok(updateGroup.includes('isSurvivingSameGroupLesson(l, todayStr,'), 'updateGroup generator probes surviving same-group lessons (pass9: locked + manual)');
  assert.ok(updateGroup.includes('checkOverlapIncludingSameGroup(overlapProbe, l)'), 'updateGroup generator same-group guard');
  assert.ok(updateGroup.includes('isHistoricalOrLockedLesson(l, todayStr)'), 'sweep uses shared lock definition');
  assert.ok(updateGroup.includes('findDurationOccupant'), 'duration preflight same-group occupants');
  assert.ok(updateGroup.includes('willBeLengthened'), 'duration probe set = sync-map set (in-progress incl.)');
  assert.ok(updateGroup.includes('computeDeferredExternalSlots(updatedGroup,'), 'external sync deferred per conflicted slot (pass9)');
  assert.ok(
    updateGroup.includes('لم يُحدَّث اجتماع Zoom/التقويم') &&
      updateGroup.includes('Zoom/Calendar series') &&
      updateGroup.includes('Zoom-/Kalenderserie'),
    'deferral surfaced ar/en/de',
  );
  const deferIdx = updateGroup.indexOf('computeDeferredExternalSlots(updatedGroup,');
  const reconcileIdx = updateGroup.indexOf('reconcileGroupSessionsState(updatedGroup, { deferredSlots: deferredSlotArgs })');
  assert.ok(deferIdx >= 0 && reconcileIdx > deferIdx, 'per-slot deferral computed before reconcile (pass9)');

  const addGroup = app.slice(app.indexOf('const addGroup = useCallback'), app.indexOf('const duplicateGroup'));
  assert.ok(addGroup.includes('computeDeferredExternalSlots(newGroup,'), 'addGroup occupied-slot preflight (pass9 per-slot)');
  assert.ok(addGroup.indexOf('computeDeferredExternalSlots(newGroup,') < addGroup.indexOf('reconcileGroupSessionsState(newGroup, { deferredSlots: deferredSlotArgs })'), 'preflight before reconcile');
  assert.ok(addGroup.includes('اجتماع Zoom/التقويم') && addGroup.includes('Zoom/Calendar series') && addGroup.includes('Zoom-/Kalenderserie'), 'addGroup deferral ar/en/de');

  const generate = app.slice(app.indexOf('const generateGroupScheduleLessons'), app.indexOf('// F-P2-12'));
  assert.ok(generate.includes('checkOverlapIncludingSameGroup(dummyLesson, l)'), 'explicit generator same-group guard');
  assert.ok(generate.includes('isHistoricalOrLockedLesson(l, todayIso)'), 'generate sweep shared lock');
});

await check('pass8 #3: core addStudent aligns (incl. just-created group); restore aligns after flip', () => {
  const app = read('src/context/AppContext.tsx');
  assert.ok(app.includes('const groupsRef = useRef<Group[]>(groups)'), 'synchronous groups ref');
  const addGroup = app.slice(app.indexOf('const addGroup = useCallback'), app.indexOf('const duplicateGroup'));
  assert.ok(addGroup.includes('groupsRef.current = [...groupsRef.current'), 'addGroup writes ref synchronously');
  const addStudent = app.slice(app.indexOf('const addStudent = useCallback'), app.indexOf('const updateStudent = useCallback'));
  assert.ok(addStudent.includes('groupsRef.current'), 'addStudent sees just-created group');
  // Integrator: alignment now reads the LIVE assigned group (an
  // archived/deleted group enrols ungrouped, never aligned to it).
  assert.ok(addStudent.includes('alignStudentRecurrenceForGroup(studentData.scheduleRecurrence, liveAssignedGroup.scheduleRecurrence)'), 'addStudent aligns to assigned group');
  assert.ok(addStudent.includes('scheduleRecurrence: recurrenceAlignment.recurrence'), 'aligned label stored');
  const updateStudent = app.slice(app.indexOf('const updateStudent = useCallback'), app.indexOf('const cleanupDeletedStudentData'));
  assert.ok(updateStudent.includes('restoreAlignment'), 'restore alignment computed');
  // Integrator: effective-archived isArchivedRecord (legacy flag too).
  assert.ok(updateStudent.includes('isArchivedRecord(existingStudent)'), 'only archived->active aligns (deliberate edits untouched)');
  assert.ok(updateStudent.includes('nextUpdates.scheduleRecurrence = restoreAlignment.recurrence'), 'aligned label written on restore');
  assert.ok(
    updateStudent.includes('بعد الاستعادة') && updateStudent.includes('after restore') && updateStudent.includes('angepasst'),
    'restore alignment surfaced ar/en/de',
  );
});

await check('pass8 #5: bounded decode (probe + resize options) on all three surfaces', () => {
  const cert = read('src/utils/aiBackgroundUtils.ts');
  assert.ok(cert.indexOf('probeBlobImageDimensions(file)') < cert.indexOf('reader.readAsDataURL(file)'), 'cert probes before read');
  assert.ok(cert.includes('isImageDimensionWithinDecodeCap(probedDims)'), 'cert cap refusal');
  assert.ok(cert.includes('resizeWidth: target.width'), 'cert resized decode');
  const qr = read('src/services/sync/qrCodeService.ts');
  assert.ok(qr.includes('decodeBoundedQrBitmap'), 'QR bounded decode helper');
  assert.ok(qr.includes('if (!dims || !isImageDimensionWithinDecodeCap(dims)) return null;'), 'QR refuses unprobeable/over-cap before decode');
  assert.ok(qr.includes('resizeWidth: target.width'), 'QR resized decode');
  const page = read('src/shared/lernstudioPageImageStore.ts');
  assert.ok(page.indexOf('probeBlobImageDimensions(file)') < page.indexOf('reader.readAsDataURL(file)'), 'student-doc probes before read');
  assert.ok(page.includes('imageDimensionsTooLargeError(probedDims)'), 'student-doc coded refusal');
  assert.ok(page.includes('resizeWidth: target.width'), 'student-doc resized decode');
  const app = read('src/context/AppContext.tsx');
  const upload = app.slice(app.indexOf('const uploadStudentDocument'), app.indexOf('const deleteStudentDocument'));
  assert.ok(upload.includes('isImageDimensionsTooLargeError(err)'), 'upload refuses instead of raw fallback');
  assert.ok(upload.includes('أبعاد الصورة كبيرة جدًا') && upload.includes('dimensions too large') && upload.includes('zu groß'), 'upload refusal ar/en/de');
});

console.log(`\nReview20 Fix8 Core: ${passed} checks passed.`);
