/**
 * Review23 ROUND9 — Boody + students/portal. NEW findings only.
 * Own file, NOT wired into package.json (integrator wires it).
 * 1) Boody clock: «12 نص الليل» parsed as 12:00 (noon) — the
 *    نص الليل=00:00 rule only fired when NO other clock matched,
 *    and the bare 12 always matched first. Same for اتناشر and
 *    «12 وربع/إلا ربع نص الليل». «9 ونص الليل» stays 21:30.
 * 2) Boody clock: numeric minute fractions were dropped unless
 *    followed by دقيقة — «الساعة 9 و45» = 09:00, «9 و5 بليل»
 *    = 17:00 (the 5 became a second, later clock). Bare count
 *    pairs («9 و45» with no ساعة/daypart) stay non-clocks.
 * 3) Named partial from rounds 7/8, now fixed: teacherCommand
 *    executors + confirm modal derived archived-ness from status
 *    alone, so a legacy archived:true student/group could be
 *    paid, moved, certificated, snapshotted to the portal, etc.
 * 4) Portal homework roster (homeworkStorageSync) same status-only
 *    check: legacy-archived students stayed authorized/follow-up
 *    roster members although archived = does not exist.
 * Remaining named partial: AppContext-internal status-keyed paths
 * (not an own file) and the many non-Boody/portal status-only
 * list filters outside this scope.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseWeekdayClock } from '../utils/aiAssistant';
import {
  getAuthorizedGroupStudentsForAssignment,
  getHomeworkFollowUpRoster,
} from '../shared/homeworkStorageSync';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

// 1) Midnight with an explicit 12.
assert.equal(parseWeekdayClock('الساعة 12 نص الليل').time, '00:00');
assert.equal(parseWeekdayClock('الساعة اتناشر نص الليل').time, '00:00');
assert.equal(parseWeekdayClock('الساعة 12 وربع نص الليل').time, '00:15');
assert.equal(parseWeekdayClock('الساعة 12 ونص الليل').time, '00:30');
assert.equal(parseWeekdayClock('الساعة 12 إلا ربع نص الليل').time, '23:45');
assert.equal(parseWeekdayClock('حصة نص الليل').time, '00:00');
assert.equal(parseWeekdayClock('الساعة 9 ونص بليل').time, '21:30', 'ونص بليل not stolen');
assert.equal(parseWeekdayClock('الساعة 12 الضهر').time, '12:00', 'noon stays noon');
console.log('ok midnight 12 نص الليل');

// 2) Numeric minute fractions.
assert.equal(parseWeekdayClock('الساعة 9 و45').time, '09:45');
assert.equal(parseWeekdayClock('الساعة 9 و5').time, '09:05');
assert.equal(parseWeekdayClock('9 و5 بليل').time, '21:05', 'the 5 is minutes, not a 17:00 clock');
assert.equal(parseWeekdayClock('الساعة 9 إلا 5').time, '08:55');
assert.equal(parseWeekdayClock('الساعة 9 إلا 10 بليل').time, '20:50');
assert.equal(parseWeekdayClock('عندي 9 و45 طالب').time, undefined, 'bare count pair is not a clock');
assert.equal(parseWeekdayClock('الساعة 9 و75').time, undefined, 'invalid minutes never invented');
console.log('ok numeric minute fractions');

// 3) Teacher-command executors + confirm modal honour the flag.
{
  // Pins updated (round-34): the local helper was replaced by the shared
  // isArchivedRecord import covering every archived spelling — stronger
  // than the status/flag-only local helper pinned before.
  const ex = read('../services/teacherCommandExecutors.ts');
  assert.ok(ex.includes("import { isDeletedRecord, isArchivedRecord } from '../utils/studentGroupGuards';"), 'executor helper exists');
  assert.ok(!/\.status [!=]== 'archived'/.test(ex), 'no status-only archived check left in executors');
  const modal = read('../components/TeacherCommandConfirmModal.tsx');
  assert.ok(modal.includes("import { isDeletedRecord, isArchivedRecord } from '../utils/studentGroupGuards';"), 'modal helper exists');
  assert.ok(!/\.status [!=]== 'archived'/.test(modal), 'no status-only archived check left in modal');
  console.log('ok teacher-command legacy flag');
}

// 4) Portal homework roster excludes legacy-archived students.
{
  const roster = [
    { id: 'a', name: 'Live', groupId: 'g1', status: 'active' },
    { id: 'b', name: 'Legacy', groupId: 'g1', status: 'active', archived: true },
    { id: 'c', name: 'StatusArchived', groupId: 'g1', status: 'archived' },
  ] as any[];
  const authorized = getAuthorizedGroupStudentsForAssignment(
    { audienceMode: 'group', groupId: 'g1' } as any, roster).map((s) => s.id);
  assert.deepEqual(authorized, ['a'], 'legacy-archived not authorized for group homework');
  const followUp = getHomeworkFollowUpRoster(
    { audienceMode: 'group', groupId: 'g1', createdAt: '2026-12-01' } as any, roster).map((s) => s.id);
  assert.deepEqual(followUp, ['a'], 'legacy-archived not in follow-up roster');
  const followUpSnapshot = getHomeworkFollowUpRoster(
    { audienceMode: 'group', groupId: 'g1', assignedStudents: roster.map(({ id, name, groupId }) => ({ id, name, groupId })) } as any,
    roster).map((s) => s.id);
  assert.deepEqual(followUpSnapshot, ['a'], 'legacy-archived dropped from snapshot roster too');
  console.log('ok homework roster legacy flag');
}

console.log('review23Round9BoodyStudentsPortal20261221: all passed');
