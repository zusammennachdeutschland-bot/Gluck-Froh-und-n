import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildGroupCycleAnchorFields,
  buildPreservedAnchorFieldsForBareStartingChange,
  getGroupCycleInfo,
  resolveLessonCycleNumber,
} from '../utils/lessonUtils';
import { expandPaidLessonIdsToCycles } from '../utils/paymentUtils';
import type { Group, Lesson, PaymentRecord, Student } from '../types';

console.log('--- Running Taleen Next Session Number Tests (T1-T5) ---');

/*
 * Captured fixture (investigation report, live MCP snapshot 2026-12-08
 * 05:45 EET + Abdo's screenshot): Taleen Ahmed, group g_1786736906754_r73xw,
 * cycle 8, anchor 1, 14 completed lessons, last completed 2026-11-18 (#6),
 * upcoming 2026-12-09 20:00 (#7), 2026-12-12 10:00 (#8, cycle-end,
 * 1200 EGP due on_completion), 2026-12-16 20:00 (#1 next cycle).
 * The Nov 29 payment (1200 EGP) covers the exact eight lessons listed in
 * `paidLessonSpecs` below. Only the count/order of the six earlier completed
 * lessons affects numbering; their dates/times are chronological placeholders
 * because the report captured the count, not those six timestamps.
 */
const group = {
  id: 'g_1786736906754_r73xw',
  name: 'Taleen Private',
  grade: 'Grade 4',
  type: 'online',
  sessionCount: 8,
  startingSessionNumber: 1,
  paymentCycle: 'monthly',
  paymentModel: 'package',
  monthlyPackagePrice: 1200,
  scheduleDays: ['Wednesday', 'Saturday'],
  scheduleTime: '20:00',
} as Group;

const student = {
  id: 's_1786736906754_bcecn',
  name: 'Taleen Ahmed',
  groupId: group.id,
  grade: 'Grade 4',
  bundleSize: 8,
} as Student;

const earlierCompletedSpecs = [
  ['2026-10-10', '20:00'],
  ['2026-10-14', '20:00'],
  ['2026-10-17', '20:00'],
  ['2026-10-21', '20:00'],
  ['2026-10-24', '20:00'],
  ['2026-10-28', '20:00'],
] as const;

const paidLessonSpecs = [
  ['2026-10-31', '10:00'],
  ['2026-10-31', '15:00'],
  ['2026-11-04', '19:00'],
  ['2026-11-04', '20:00'],
  ['2026-11-07', '10:00'],
  ['2026-11-11', '20:00'],
  ['2026-11-14', '10:00'],
  ['2026-11-18', '20:00'],
] as const;

const upcomingSpecs = [
  ['2026-12-09', '20:00'],
  ['2026-12-12', '10:00'],
  ['2026-12-16', '20:00'],
] as const;

const makeLesson = (
  index: number,
  date: string,
  time: string,
  status: Lesson['status'],
): Lesson => ({
  id: `taleen_lesson_${index}`,
  groupId: group.id,
  groupName: group.name,
  studentId: student.id,
  studentName: student.name,
  title: 'Taleen Private Lektion',
  date,
  time,
  durationMinutes: 60,
  type: 'online',
  grade: 'Grade 4',
  sessionNumber: (index % 8) + 1,
  totalSessionsInPackage: 8,
  status,
  paymentStatus: status === 'completed' ? 'paid' : 'pending',
  amountDue: 150,
  amountPaid: status === 'completed' ? 150 : 0,
} as Lesson);

const completedLessons = [...earlierCompletedSpecs, ...paidLessonSpecs].map(
  ([date, time], index) => makeLesson(index, date, time, 'completed'),
);
const upcomingLessons = upcomingSpecs.map(
  ([date, time], offset) => makeLesson(14 + offset, date, time, 'scheduled'),
);
const lessons = [...completedLessons, ...upcomingLessons];
const [dec9, dec12, dec16] = upcomingLessons;
const nov18 = completedLessons[13];

const paidLessonIds = paidLessonSpecs.map((_, offset) => `taleen_lesson_${6 + offset}`);
const nov29Payment = {
  id: 'taleen_payment_2026_11_29',
  studentId: student.id,
  studentName: student.name,
  groupId: group.id,
  groupName: group.name,
  lessonIds: paidLessonIds,
  bundleSize: 8,
  amountDue: 1200,
  amountPaid: 1200,
  dueDate: '2026-11-29',
  paidDate: '2026-11-29',
  status: 'paid',
  paymentType: 'package_bundle',
} as PaymentRecord;

const numbersFor = (candidateGroup: Group, targets = upcomingLessons) =>
  targets.map((lesson) =>
    resolveLessonCycleNumber(lesson, lessons, { group: candidateGroup, students: [student] }).sessionNumber,
  );

// T1: the captured Taleen numbering is already correct and must stay 7/8/1.
assert.equal(completedLessons.length, 14);
assert.equal(
  resolveLessonCycleNumber(nov18, lessons, { group, students: [student] }).sessionNumber,
  6,
  'T1: last completed lesson (2026-11-18) is #6',
);
assert.deepEqual(numbersFor(group), [7, 8, 1], 'T1: Dec 9/12/16 resolve to 7/8/1');
assert.equal(getGroupCycleInfo(group, lessons, 'de').label, 'Sitzung 7 von 8');
console.log('T1. Taleen fixture numbering 7/8/1...');

// T2: pin the old trap: the anchor shown by the form (1) was never the
// computed next number (7), and the misleading label must leave GroupForm.
const groupFormSource = fs.readFileSync(
  path.join(process.cwd(), 'src', 'components', 'GroupForm.tsx'),
  'utf8',
);
assert.equal(group.startingSessionNumber, 1, 'T2: stored cycle anchor is 1');
assert.equal(numbersFor(group, [dec9])[0], 7, 'T2: computed next number is 7, not the anchor');
assert.equal(
  groupFormSource.includes('Nächste Sitzungsnummer'),
  false,
  'T2: GroupForm must not label the cycle anchor as the next session number',
);
assert.ok(
  groupFormSource.includes('رقم بداية السايكل') &&
    groupFormSource.includes('Cycle Start Number') &&
    groupFormSource.includes('Startnummer des Zyklus'),
  'T2: create mode must label the field as the cycle start number in ar/en/de',
);
console.log('T2. Dropdown-trap mismatch is documented and removed from GroupForm...');

// T3: the old bare 1 -> 8 anchor change shifted Dec 9/12/16 to 6/7/8.
// After the fix the edit form has no anchor control, an edit save preserves
// the initial anchor, and updateGroup's guard anchors the nearest upcoming
// lesson at its current number instead of clearing/shifting.
const oldTrapGroup = { ...group, startingSessionNumber: 8 } as Group;
assert.deepEqual(numbersFor(oldTrapGroup), [6, 7, 8], 'T3: old bare-anchor trap shifted numbering');

const guardedFields = buildPreservedAnchorFieldsForBareStartingChange({
  group,
  lessons,
  todayStr: '2026-12-08',
  students: [student],
});
assert.ok(guardedFields, 'T3: guard must find the nearest upcoming lesson');
assert.equal(guardedFields.startingSessionNumber, 1, 'T3: guard preserves the effective anchor');
assert.equal(guardedFields.cycleAnchorLessonId, dec9.id);
assert.equal(guardedFields.cycleAnchorDate, '2026-12-09');
assert.equal(guardedFields.cycleAnchorTime, '20:00');
assert.equal(guardedFields.cycleAnchorSessionNumber, 7);
const guardedGroup = { ...group, ...guardedFields } as Group;
assert.deepEqual(numbersFor(guardedGroup), [7, 8, 1], 'T3: guarded bare change cannot shift numbering');

assert.ok(
  /!isEdit\s*&&/.test(groupFormSource),
  'T3: starting-number dropdown must render only outside edit mode',
);
assert.ok(
  groupFormSource.includes('initialData?.startingSessionNumber ?? startingSessionNumber'),
  'T3: edit submit must preserve the existing anchor instead of resetting it',
);

const appContextSource = fs.readFileSync(
  path.join(process.cwd(), 'src', 'context', 'AppContext.tsx'),
  'utf8',
);
assert.ok(
  appContextSource.includes('buildPreservedAnchorFieldsForBareStartingChange({'),
  'T3: updateGroup must use the preserved-anchor guard',
);
assert.ok(
  appContextSource.includes('startingSessionNumber: effectiveStartingNumber'),
  'T3: updateGroup must persist the guarded starting number',
);
console.log('T3. Edit form + updateGroup guard prevent the 1-to-8 shift...');

// T4: the adjuster-card mechanism remains the deliberate path for changing
// the upcoming lesson. Anchoring Dec 9 to 8 advances the whole continuous
// sequence by one (Nov 18 7, Dec 9 8, Dec 12 1, Dec 16 2); it does not
// create a duplicate or reorder lessons.
const deliberateAnchorFields = buildGroupCycleAnchorFields(dec9, 8, lessons, {
  group,
  students: [student],
});
const deliberatelyAnchoredGroup = { ...group, ...deliberateAnchorFields } as Group;
assert.equal(deliberateAnchorFields.cycleAnchorLessonId, dec9.id);
assert.equal(deliberateAnchorFields.cycleAnchorSessionNumber, 8);
assert.deepEqual(
  numbersFor(deliberatelyAnchoredGroup, [nov18, dec9, dec12, dec16]),
  [7, 8, 1, 2],
  'T4: explicit anchor changes the targeted lesson and keeps continuous order',
);
console.log('T4. Explicit upcoming-lesson anchor mechanism still works...');

// T5: the Nov 29 paid record's cycle bucketing and settled-cycle expansion
// are byte-for-byte the same before and after the guarded form path.
const cycleIndexesFor = (candidateGroup: Group) =>
  paidLessonIds.map((id) => {
    const lesson = lessons.find((candidate) => candidate.id === id)!;
    return resolveLessonCycleNumber(lesson, lessons, {
      group: candidateGroup,
      students: [student],
    }).cycleIndex;
  });
assert.deepEqual(cycleIndexesFor(group), [0, 0, 1, 1, 1, 1, 1, 1]);
assert.deepEqual(cycleIndexesFor(guardedGroup), cycleIndexesFor(group));

const expandedBefore = expandPaidLessonIdsToCycles({
  student,
  group,
  lessons,
  payments: [nov29Payment],
  paidLessonIds: new Set(paidLessonIds),
});
const expandedAfter = expandPaidLessonIdsToCycles({
  student,
  group: guardedGroup,
  lessons,
  payments: [nov29Payment],
  paidLessonIds: new Set(paidLessonIds),
});
assert.deepEqual([...expandedAfter].sort(), [...expandedBefore].sort());
// Integrator: B2 capped expansion per RECORD across cycles — the old
// expectation settled 16 lessons for this 8-lesson payment (2 anchors
// in cycle 0 + 6 in cycle 1 each expanded to a whole cycle), waiving
// a full unpaid cycle. Expansion now settles exactly the paid 8.
assert.deepEqual(
  [...expandedAfter].sort(),
  [...paidLessonIds].sort(),
  'T5: expansion settles exactly the 8 paid lessons, never 16',
);
console.log('T5. Nov 29 paid-cycle bucketing is stable...');

console.log('✅ All Taleen Next Session Number Tests Passed!');
