/** Review23 round27 LESSONS/MONEY.
 * Fresh surfaces: start-lesson-now flow, random student picker,
 * parent-call list, tomorrow-lesson badge, recently-deleted trash,
 * cycle-pricing recorded-money reading.
 * Variant stored tokens must equal canonical; boolean/missing money
 * is 0 (never paid/notice); archived/deleted = doesn't exist,
 * deleted:'false' is live; duplicate sync rows count once.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round27LessonsMoney20261221.test.ts
 * Deliberately NOT wired into package.json (collector wires). */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  getDirectRecordingAttendanceStudents, resolveEffectiveStudentAttendance,
  resolveStartLessonTypeForTarget, findExistingLessonForStart,
  selectStartLessonStudents, startLessonAmountDue, resolveStartLessonInstantFee,
} from '../components/StartLessonNowModal';
import {
  countPickerGroupStudents, selectPickerAvailableGroups,
  selectPickerBaseStudents, selectPickerGroupStudents,
  buildPickerCustomStudents, selectPickerEligibleStudents,
} from '../components/RandomStudentPickerModal';
import {
  selectParentCallStudents, resolveParentCallPhone,
} from '../components/SelectParentCallModal';
import { resolveTomorrowLessonBadgeKind } from '../components/TomorrowsLessonsWidget';
import {
  selectTrashBucket, trashPaymentMoneyDisplay, formatTrashDeletedAt,
} from '../components/RecentlyDeletedModal';
import { getStudentCyclePricing, getPaymentRecordNetRemaining } from '../utils/paymentUtils';

let n = 0;
const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };
const deep = (a: any, b: any, m: string) => { assert.deepEqual(a, b, m); n++; };
const ok = (a: any, m: string) => { assert.ok(a, m); n++; };
const src = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

// 1. Start-lesson-now: variant archived/deleted students were
// selectable (archived = doesn't exist), deleted:'false' vanished,
// duplicates double-listed; variant absent was saved raw so the
// offline instant-pay treated the absent student as present+paid;
// variant group type created a non-canonical lesson type; a variant
// completed/cancelled lesson was reopened as the lesson to start,
// a deleted:'false' slot was invisible, padded groupId missed its
// slot; boolean/string package money became the amount due.
const startStudents = selectStartLessonStudents([
  { id: 's1', name: 'Live', groupId: 'g1', deleted: 'false' },
  { id: ' s1 ', name: 'Live dup', groupId: 'g1' },
  { id: 's2', name: 'Arch', groupId: 'g1', status: ' Archived ' },
  { id: 's3', name: 'ArchFlag', groupId: 'g1', archived: 'true' },
  { id: 's4', name: 'Gone', groupId: 'g1', isDeleted: true },
  { id: 's5', name: 'GoneAt', groupId: 'g1', deletedAt: '2026-12-01' },
] as any);
deep(startStudents.map((s: any) => s.id), ['s1'], 'start: only live students, once');
deep(getDirectRecordingAttendanceStudents('student', [], { id: 's2', status: 'ARCHIVED' } as any), [],
  'start: archived 1:1 target gets no attendance row');
deep(getDirectRecordingAttendanceStudents('group', startStudents, undefined).map((s: any) => s.id), ['s1'],
  'start: group attendance rows live only');
deep(resolveEffectiveStudentAttendance(
  [{ id: 's1' }, { id: 's1' }, { id: ' s2 ' }] as any,
  { s1: ' Absent ', s2: 'LATE' } as any,
), { s1: 'absent', s2: 'late' }, 'start: attendance tokens canonical, dup once, padded id');
eq(resolveStartLessonTypeForTarget({ group: { type: ' Offline ' } as any }), 'offline', 'start: variant offline type');
eq(resolveStartLessonTypeForTarget({ group: { type: true } as any, studentGroup: { type: 'OFFLINE' } as any }), 'offline',
  'start: boolean type falls through to student group');
eq(resolveStartLessonTypeForTarget({ group: { type: 'center' } as any }), 'online', 'start: unknown type is online default');
const cand = { groupId: 'g1', date: '2026-12-22', time: '17:30', durationMinutes: 60 };
eq(findExistingLessonForStart({
  lessonsForDate: [{ id: 'done', groupId: 'g1', date: '2026-12-22', time: '17:00', status: ' Completed ' }] as any,
  candidate: cand, students: [], isGroupTarget: true,
}), undefined, 'start: variant completed lesson is history, never reopened');
eq(findExistingLessonForStart({
  lessonsForDate: [{ id: 'rep', groupId: 'g1', date: '2026-12-22', time: '17:00', status: 'scheduled', report: { attendanceStatus: ' Completed ' } }] as any,
  candidate: cand, students: [], isGroupTarget: true,
}), undefined, 'start: variant report-completed is history');
eq(findExistingLessonForStart({
  lessonsForDate: [{ id: 'axed', groupId: 'g1', date: '2026-12-22', time: '17:00', status: 'CANCELLED' }] as any,
  candidate: cand, students: [], isGroupTarget: true,
}), undefined, 'start: variant cancelled frees the slot');
eq(findExistingLessonForStart({
  lessonsForDate: [{ id: 'slot', groupId: ' g1 ', date: '22/12/2026', time: '5:00 PM', status: ' Scheduled ', deleted: 'false' }] as any,
  candidate: cand, students: [], isGroupTarget: true,
})?.id, 'slot', 'start: live deleted:false variant slot found via padded groupId');
eq(findExistingLessonForStart({
  lessonsForDate: [{ id: 'gone', groupId: 'g1', date: '2026-12-22', time: '17:00', status: 'scheduled', isDeleted: true }] as any,
  candidate: cand, students: [], isGroupTarget: true,
}), undefined, 'start: isDeleted slot does not exist');
eq(startLessonAmountDue({ monthlyPackagePrice: '1,000', pricePerSession: 250 } as any, false), 1000,
  'start due: grouped package money');
eq(startLessonAmountDue({ monthlyPackagePrice: '١٠٠٠', pricePerSession: 250 } as any, false), 1000,
  'start due: Arabic-digit package money');
eq(startLessonAmountDue({ monthlyPackagePrice: true, pricePerSession: '٢٥٠' } as any, false), 250,
  'start due: boolean package is 0, falls to recorded per-session');
eq(startLessonAmountDue({ monthlyPackagePrice: 1000, pricePerSession: true } as any, true), 1000,
  'start due: 1:1 boolean per-session is 0, falls to package');
eq(startLessonAmountDue(undefined, false), 0, 'start due: missing price is 0, never invented');
eq(resolveStartLessonInstantFee({ cycleLength: 1, pricePerSession: '250', amountDue: 250 } as any, { sessionCount: 4 } as any, 999), 250,
  'start fee: per-lesson recorded fee');
eq(resolveStartLessonInstantFee({ cycleLength: '٤', pricePerSession: 250, amountDue: 0 } as any, { sessionCount: true } as any, 999), 1000,
  'start fee: cycle fee from recorded cycle length, boolean sessionCount invents nothing');
eq(resolveStartLessonInstantFee({ cycleLength: 4, pricePerSession: true, amountDue: true } as any, {} as any, true as any), 0,
  'start fee: boolean money is 0, never paid');
const startSrc = src('../components/StartLessonNowModal.tsx');
ok(startSrc.includes('selectStartLessonStudents(students)'), 'start: component wired to live-student selector');
ok(startSrc.includes('startLessonAmountDue('), 'start: component wired to amount-due helper');
ok(!startSrc.includes("s.status !== 'archived'"), 'start: no raw archived compare left');

// 2. Random picker: archived-variant/deleted students could win,
// deleted:'false' never could, duplicate sync rows doubled a
// student's chance, padded groupIds split counts (a 2-student group
// read as two 1-student groups and was excluded), custom names
// duplicated/blank/non-string crashed or double-weighted.
const pickerStudents = [
  { id: 's1', name: 'A', groupId: ' g1 ', deleted: 'false' },
  { id: 's1', name: 'A dup', groupId: 'g1' },
  { id: 's2', name: 'B', groupId: 'g1' },
  { id: 's3', name: 'Arch', groupId: 'g1', status: ' Archived ' },
  { id: 's4', name: 'Solo', groupId: 'g2' },
  { id: 's5', name: 'Gone', groupId: 'g1', deletedAt: '2026-12-01' },
] as any[];
deep(countPickerGroupStudents(pickerStudents), { g1: 2, g2: 1 }, 'picker: live counts, dup once, padded groupId');
const pickerGroups = [
  { id: 'g1', name: 'One' }, { id: ' g1 ', name: 'One dup' },
  { id: 'g2', name: 'Solo group' },
  { id: 'g3', name: 'Arch group', status: 'ARCHIVED' },
  { id: 'g4', name: 'Gone group', isDeleted: true },
] as any[];
deep(selectPickerAvailableGroups(pickerGroups, countPickerGroupStudents(pickerStudents), true).map((g: any) => g.id.trim()),
  ['g1'], 'picker: available groups live, deduped, single-student excluded');
deep(selectPickerBaseStudents(pickerStudents, countPickerGroupStudents(pickerStudents), true).map((s: any) => s.id),
  ['s1', 's2'], 'picker: base pool live only, solo group excluded');
deep(selectPickerGroupStudents(selectPickerBaseStudents(pickerStudents, countPickerGroupStudents(pickerStudents), false),
  { isMergeMode: true, selectedGroupId: 'all', selectedGroupIds: [' g1 '] }).map((s: any) => s.id),
  ['s1', 's2'], 'picker: merged selection reads padded group id');
deep(selectPickerGroupStudents(selectPickerBaseStudents(pickerStudents, countPickerGroupStudents(pickerStudents), false),
  { isMergeMode: false, selectedGroupId: ' g2 ', selectedGroupIds: [] }).map((s: any) => s.id),
  ['s4'], 'picker: single selection reads padded group id');
const custom = buildPickerCustomStudents(['  Mona ', 'mona', '', '   ', 42, null, 'Omar'] as any);
deep(custom.map((s: any) => s.name), ['Mona', 'Omar'], 'picker: custom names trimmed, deduped, non-strings dropped');
deep(selectPickerEligibleStudents(custom as any, [` ${custom[0].id} `], true).map((s: any) => s.name), ['Omar'],
  'picker: excluded id read padded');
const pickerSrc = src('../components/RandomStudentPickerModal.tsx');
ok(pickerSrc.includes('selectPickerBaseStudents(') && pickerSrc.includes('buildPickerCustomStudents('),
  'picker: component wired to selectors');
ok(!pickerSrc.includes("s.status !== 'archived'"), 'picker: no raw archived compare left');

// 3. Parent-call list: archived/deleted students were offered for
// call/WhatsApp, duplicates double-listed, a blank parentPhone
// blocked the recorded fallback number, boolean/object phones
// became a callable "true"/"[object Object]".
const callStudents = selectParentCallStudents([
  { id: 's1', name: 'Live', deleted: 'false' },
  { id: ' s1 ', name: 'Live dup' },
  { id: 's2', name: 'Arch', archived: 'true' },
  { id: 's3', name: 'Gone', isDeleted: true },
] as any);
deep(callStudents.map((s: any) => s.id), ['s1'], 'call list: only live students, once');
eq(resolveParentCallPhone({ parentPhone: '   ', phone: '01001234567' } as any, 'parent'), '01001234567',
  'call phone: blank parent number falls back to recorded phone');
eq(resolveParentCallPhone({ parentPhone: true, phone: '01001234567' } as any, 'parent'), '01001234567',
  'call phone: boolean is no number, falls back');
eq(resolveParentCallPhone({ studentPhone: { x: 1 }, studentUsername: '@mona' } as any, 'student'), '@mona',
  'call phone: object is no number, falls back to username');
eq(resolveParentCallPhone({ parentPhone: 1001234567 } as any, 'parent'), '1001234567',
  'call phone: numeric stored number still callable');
eq(resolveParentCallPhone({} as any, 'parent'), '', 'call phone: missing stays missing');
const callSrc = src('../components/SelectParentCallModal.tsx');
ok(callSrc.includes('selectParentCallStudents(students)') && callSrc.includes('resolveParentCallPhone('),
  'call list: component wired to selectors');

// 4. Tomorrow badge: variant type/location tokens (' Center ',
// 'HOME', ' Private ') read as generic in-person, and a padded
// groupId missed its offline group so the lesson badged online.
eq(resolveTomorrowLessonBadgeKind({ type: ' Center ' } as any, []), 'center', 'tomorrow badge: variant center');
eq(resolveTomorrowLessonBadgeKind({ type: 'offline', location: 'HOME' } as any, []), 'home', 'tomorrow badge: variant home location');
eq(resolveTomorrowLessonBadgeKind({ type: ' Private ' } as any, []), 'private', 'tomorrow badge: variant private');
eq(resolveTomorrowLessonBadgeKind({ type: 'online', groupId: ' g1 ' } as any, [{ id: 'g1', type: ' Offline ' }] as any),
  'in_person', 'tomorrow badge: padded groupId finds offline group, not online');
eq(resolveTomorrowLessonBadgeKind({ type: ' Online ', groupId: 'g1' } as any, [{ id: 'g1', type: 'online' }] as any),
  'online', 'tomorrow badge: variant online');
eq(resolveTomorrowLessonBadgeKind({ type: true, location: 42 } as any, []), 'in_person', 'tomorrow badge: corrupt tokens no crash');
ok(src('../components/TomorrowsLessonsWidget.tsx').includes('resolveTomorrowLessonBadgeKind(lesson, groups)'),
  'tomorrow badge: component wired to helper');

// 5. Recently-deleted trash: padded duplicate ids double-counted,
// whitespace/boolean ids rendered, boolean payment money displayed
// as "true EGP", grouped/Arabic money displayed raw, a boolean
// deletedAt displayed as 1 Jan 1970.
const bucket = selectTrashBucket([
  { item: { id: 'p1', studentName: 'A' }, deletedAt: '2026-12-20' },
  { item: { id: ' p1 ', studentName: 'A dup' }, deletedAt: '2026-12-20' },
  { item: { id: '   ', studentName: 'Blank' }, deletedAt: '2026-12-20' },
  { item: { id: true, studentName: 'Bool' }, deletedAt: '2026-12-20' },
  { item: null }, null, 'junk',
] as any);
deep(bucket.map((e: any) => e.item.id), ['p1'], 'trash: deduped padded ids, blank/boolean ids dropped');
deep(trashPaymentMoneyDisplay({ amountPaid: '٥٠٠', amountDue: '1,000', status: ' Paid ' }),
  { paid: 500, due: 1000, status: 'paid' }, 'trash money: Arabic/grouped recorded money, canonical status');
deep(trashPaymentMoneyDisplay({ amountPaid: true, amountDue: undefined, status: 42 }),
  { paid: 0, due: 0, status: '' }, 'trash money: boolean/missing is 0, never displayed as paid');
eq(formatTrashDeletedAt(true, 'Unknown'), 'Unknown', 'trash date: boolean is unknown, not 1970');
eq(formatTrashDeletedAt('false', 'Unknown'), 'Unknown', 'trash date: false token is unknown');
ok(formatTrashDeletedAt('20/12/2026', 'Unknown').includes('2026'), 'trash date: variant stored date reads');
const trashSrc = src('../components/RecentlyDeletedModal.tsx');
// Stale pin: selectTrashBucket is aliased to validBucket and every
// bucket renders through it — wired, just not called by that name.
ok(trashSrc.includes('const validBucket = selectTrashBucket;')
  && trashSrc.includes('validBucket(recentlyDeleted?.payments)')
  && trashSrc.includes('trashPaymentMoneyDisplay('),
  'trash: component wired to helpers');

// 6. Cycle pricing core: grouped/Arabic-digit recorded prices
// priced the cycle at 0 (Number() in sanePrice) while every other
// recorded-money reader honoured them; grouped paid/discount
// inflated the net still owed.
eq(getStudentCyclePricing({ id: 's1' } as any, { id: 'g1', pricePerSession: '٢٥٠', sessionCount: '٤' } as any).amountDue,
  1000, 'pricing: Arabic-digit price+count price the cycle');
eq(getStudentCyclePricing({ id: 's1', paymentPlan: 'custom_bundle', customBundlePrice: '1,000', bundleSize: 4 } as any,
  { id: 'g1' } as any).amountDue, 1000, 'pricing: grouped custom bundle price');
eq(getStudentCyclePricing({ id: 's1' } as any, { id: 'g1', monthlyPackagePrice: true, pricePerSession: true, sessionCount: 4 } as any).amountDue,
  0, 'pricing: boolean prices still 0, never invented');
eq(getPaymentRecordNetRemaining({ amountDue: '1,000', amountPaid: '٥٠٠', discountAmount: '100' } as any), 400,
  'net remaining: grouped/Arabic paid+discount honoured');
eq(getPaymentRecordNetRemaining({ amountDue: 1000, amountPaid: true, discountAmount: true } as any), 1000,
  'net remaining: boolean paid/discount is 0');

console.log(`review23 round27 lessons/money: ${n} assertions passed`);
