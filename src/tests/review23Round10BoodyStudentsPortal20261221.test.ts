/**
 * Review23 ROUND10 — Boody + students/portal. NEW findings only.
 * Own file, NOT wired into package.json (integrator wires it).
 * 1) Boody clock: bare «الليل» was not a daypart — «9 ونص الليل»
 *    parsed 09:30 (morning) and «12:30 الليل» noon, although
 *    «9 في الليل»/«9 بليل» were 21:xx. Colon midnight too:
 *    «12:30 نص الليل» = 12:30, «نص الليل إلا ربع» = 00:00.
 * 2) «الجمعة اللي بعد الجاية» on Friday = today (nextWeekdayOffset
 *    only knew الجاية=+7); «السبت اللي بعد الجاي» on Friday = +1.
 * 3) Lesson dates: «بعد بعد بكرة» = +2 (substring بعد بكرة) not
 *    +3, and «امبارح» silently became today instead of refusing
 *    the past like «الجمعة اللي فاتت» already does.
 * 4) Portal legacy archived:true (status 'active'): the parent
 *    report modal + WhatsApp dispatch queue still resolved/showed/
 *    inserted the leftover portal token and offered create-link,
 *    and create/regenerate service guards only saw the status
 *    string — archived = does not exist, link stays revoked.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildAssistantSnapshot, nextWeekdayOffset, parseLocalCommand, parseWeekdayClock,
} from '../utils/aiAssistant';
import { assertPortalStudentNotArchived } from '../shared/parentPortalService';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

// 1) Bare الليل daypart + colon midnight.
assert.equal(parseWeekdayClock('الساعة 9 ونص الليل').time, '21:30');
assert.equal(parseWeekdayClock('الساعة 9 الليل').time, '21:00');
assert.equal(parseWeekdayClock('الساعة 12:30 الليل').time, '00:30');
assert.equal(parseWeekdayClock('الساعة 12:30 نص الليل').time, '00:30');
assert.equal(parseWeekdayClock('الساعة 12:15 نص الليل').time, '00:15');
assert.equal(parseWeekdayClock('نص الليل إلا ربع').time, '23:45');
assert.equal(parseWeekdayClock('الساعة 1 الليل').time, '01:00', 'واحدة الليل stays 01:00');
assert.equal(parseWeekdayClock('الساعة 9 ونص بليل').time, '21:30', 'بليل unchanged');
assert.equal(parseWeekdayClock('الساعة 12 ونص الضهر').time, '12:30', 'noon unchanged');
console.log('ok bare الليل + colon midnight');

// 2) اللي بعد الجاية = one more week than الجاية.
assert.equal(nextWeekdayOffset('الجمعة اللي بعد الجاية', 5, 5), 14, 'fri on fri');
assert.equal(nextWeekdayOffset('الجمعة بعد الجاية', 5, 5), 14);
assert.equal(nextWeekdayOffset('السبت اللي بعد الجاي', 6, 5), 8, 'sat on fri');
assert.equal(nextWeekdayOffset('الجمعة اللي بعد الجاية', 5, 4), 8, 'fri on thu');
assert.equal(nextWeekdayOffset('الجمعة الجاية', 5, 5), 7, 'الجاية unchanged');
assert.equal(nextWeekdayOffset('الحصة اللي بعد الجاية يوم الجمعة', 5, 5), 0,
  'بعد الجاية modifying الحصة does not push Friday');
console.log('ok اللي بعد الجاية');

// 3) Relative lesson dates.
const snap = buildAssistantSnapshot({
  students: [{ id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', gender: 'female' }],
  groups: [{ id: 'g1', name: 'Judy Mahmoud', schedules: [{ day: 'Friday', time: '21:15' }] }],
  lessons: [], payments: [], todos: [],
}, new Date(2026, 11, 18, 10, 0)); // Friday 2026-12-18
const add = (q: string): any => parseLocalCommand(q, snap);
assert.equal(add('اعمل حصة لجودي محمود بعد بعد بكرة الساعة 9 بليل').actions[0].date,
  '2026-12-21', 'بعد بعد بكرة = +3');
assert.equal(add('اعمل حصة لجودي محمود بعد بكرة الساعة 9 بليل').actions[0].date,
  '2026-12-20', 'بعد بكرة stays +2');
assert.equal(add('اعمل حصة لجودي محمود الجمعة اللي بعد الجاية الساعة 9 بليل').actions[0].date,
  '2027-01-01', 'الجمعة اللي بعد الجاية = +14');
const yesterday = add('اعمل حصة لجودي محمود امبارح الساعة 9 بليل');
assert.deepEqual(yesterday.actions, [], 'امبارح never becomes today');
assert.match(yesterday.reply, /فات|الماضي/);
console.log('ok relative lesson dates');

// 4) Portal legacy-archived flag.
assert.throws(() => assertPortalStudentNotArchived('active', true), /مؤرشف/);
assert.doesNotThrow(() => assertPortalStudentNotArchived('active', false));
assert.doesNotThrow(() => assertPortalStudentNotArchived('active'));
{
  const svc = read('../shared/parentPortalService.ts');
  assert.ok((svc.match(/studentArchived/g) || []).length >= 4,
    'create+regenerate both honour the archived flag');
  const report = read('../components/ArabicParentReportModal.tsx');
  assert.ok(!/known\.deleted \|\| known\.status === 'archived'\)/.test(report),
    'report token resolver honours legacy flag');
  assert.ok(report.includes('studentArchived'), 'report create passes the flag');
  const queue = read('../components/WhatsAppDispatchQueueModal.tsx');
  assert.ok(!/known\.deleted \|\| known\.status === 'archived'\)/.test(queue),
    'dispatch token resolver honours legacy flag');
  console.log('ok portal legacy flag');
}

console.log('review23Round10BoodyStudentsPortal20261221: all passed');
