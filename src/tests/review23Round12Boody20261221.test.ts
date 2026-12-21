/**
 * Review23 ROUND12 — Boody + students/portal. NEW only, deduped
 * against rounds 1-11. Own file, NOT wired into package.json.
 * 1) Relative day offsets were ignored by lesson add/reschedule
 *    and the model date-grounding (tasks already knew some):
 *    «بعد أسبوع/كمان أسبوع/بعد يومين/كمان يومين/بعد 3 أيام/
 *    بعد تلات أيام» silently became TODAY (add) or kept the old
 *    lesson date (reschedule); a correct model +7 date was
 *    stripped as ungrounded. «الجمعة كمان أسبوعين» too.
 * 2) Fresh refusals ungated: «ممنوع/حرام عليك/انسى إنك تلغي…»,
 *    «سيب/خلي حصة X زي ما هي» fell through (no refusal reply).
 *    Polite «لو تكرمت الغي…» / «محتاجك تلغي…» dead locally and
 *    stripped in the model validator (round-11 covered لو سمحت).
 * 3) Clock: «تسعة وخمس دقايق» no clock, «9.30 بليل» no clock,
 *    «الفجر خمسة» no clock, «عشية الساعة 7» = 07:00, «9pm» =
 *    09:00. Guards: bare «9.30» (price) stays no clock.
 * 4) Portal: stripStalePortalLinkLines deleted the WHOLE line
 *    sharing text with a stale link («الواجب صفحة 5 والرابط
 *    القديم <link> شوفه» -> ''), losing report text; a current
 *    link with a /grades suffix made append add a duplicate.
 */
import assert from 'node:assert/strict';
import {
  buildAssistantSnapshot, isNegatedRequest, isPoliteCommand,
  isQuestionOnlyRequest, parseAssistantReply, parseBoodyTaskRequest,
  parseLocalCommand, parseWeekdayClock,
} from '../utils/aiAssistant';
import {
  appendParentPortalLinkLine, stripStalePortalLinkLines,
} from '../shared/parentPortalService';

// Friday 2026-12-18, 10:00 local.
const snap = buildAssistantSnapshot({
  students: [{ id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', gender: 'female' }],
  groups: [{ id: 'g1', name: 'Judy Mahmoud', schedules: [{ day: 'Friday', time: '21:15' }] }],
  lessons: [{ id: 'l1', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-25', time: '21:15', status: 'scheduled' }],
  payments: [], todos: [],
}, new Date(2026, 11, 18, 10, 0));
const cmd = (q: string): any => parseLocalCommand(q, snap);

// 1) Relative offsets — add lesson.
assert.equal(cmd('اعمل حصة لجودي محمود بعد اسبوع الساعة 9 بليل').actions[0].date, '2026-12-25');
assert.equal(cmd('اعمل حصة لجودي محمود كمان اسبوع الساعة 9 بليل').actions[0].date, '2026-12-25');
assert.equal(cmd('اعمل حصة لجودي محمود بعد أسبوعين الساعة 9 بليل').actions[0].date, '2027-01-01');
assert.equal(cmd('اعمل حصة لجودي محمود بعد يومين الساعة 9 بليل').actions[0].date, '2026-12-20');
assert.equal(cmd('اعمل حصة لجودي محمود كمان يومين الساعة 9 بليل').actions[0].date, '2026-12-20');
assert.equal(cmd('اعمل حصة لجودي محمود بعد 3 ايام الساعة 9 بليل').actions[0].date, '2026-12-21');
assert.equal(cmd('اعمل حصة لجودي محمود بعد تلات ايام الساعة 9 بليل').actions[0].date, '2026-12-21');
assert.equal(cmd('اعمل حصة لجودي محمود كمان ٥ أيام الساعة 9 بليل').actions[0].date, '2026-12-23');
assert.equal(cmd('اعمل حصة لجودي محمود الجمعة كمان اسبوعين الساعة 9 بليل').actions[0].date, '2027-01-01');
// Guards: بكرة / بعد بكرة / plain today unchanged.
assert.equal(cmd('اعمل حصة لجودي محمود بكرة الساعة 9 بليل').actions[0].date, '2026-12-19');
assert.equal(cmd('اعمل حصة لجودي محمود بعد بكرة الساعة 9 بليل').actions[0].date, '2026-12-20');
assert.equal(cmd('اعمل حصة لجودي محمود الساعة 9 بليل').actions[0].date, '2026-12-18');
// Reschedule keeps neither today nor the old date.
const rs = cmd('اجل حصة جودي محمود لبعد يومين الساعة 9 بليل');
assert.equal(rs.actions[0].type, 'reschedule_lesson');
assert.equal(rs.actions[0].date, '2026-12-20');
assert.equal(cmd('اجل حصة جودي محمود لكمان اسبوع الساعة 9 بليل').actions[0].date, '2026-12-25');
// Model validator: correct +7 / +2 dates are grounded now.
const model = (q: string, date: string) => parseAssistantReply(
  JSON.stringify({ reply: 'تمام', actions: [{ type: 'add_lesson', groupId: 'g1', date, time: '21:00' }] }), snap, q);
assert.equal(model('اعمل حصة لجودي محمود بعد اسبوع الساعة 9 بليل', '2026-12-25').actions.length, 1);
assert.equal(model('اعمل حصة لجودي محمود بعد يومين الساعة 9 بليل', '2026-12-20').actions.length, 1);
assert.equal(model('اعمل حصة لجودي محمود بعد اسبوع الساعة 9 بليل', '2026-12-18').actions.length, 0,
  'today is NOT grounded when بعد اسبوع was said');
// Tasks: كمان أسبوع / بعد تلات أيام were tomorrow-09:00.
const taskDay = (q: string) => {
  const r = parseBoodyTaskRequest(q, new Date(2026, 11, 18, 10, 0));
  assert.ok(r?.dueAt, q);
  const d = new Date(r!.dueAt!);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
assert.equal(taskDay('فكرني اكلم جودي كمان اسبوع'), '2026-12-25');
assert.equal(taskDay('فكرني اكلم جودي بعد تلات ايام'), '2026-12-21');
assert.equal(taskDay('فكرني اكلم جودي كمان يومين'), '2026-12-20');
console.log('ok relative offsets');

// 2) Refusals + polite.
for (const q of [
  'ممنوع تلغي حصة جودي محمود', 'حرام عليك تلغي حصة جودي محمود',
  'انسى انك تلغي حصة جودي محمود', 'سيب حصة جودي محمود زي ما هي',
  'خلي حصة جودي محمود زي ما هي',
]) {
  assert.equal(isNegatedRequest(q), true, q);
  assert.deepEqual(cmd(q).actions, [], q);
  assert.match(cmd(q).reply, /مش هنفذ/, q);
}
// Guards: سيب/خلي as real commands stay commands.
assert.equal(isNegatedRequest('خلي حصة جودي محمود الساعة 9 بليل'), false);
assert.equal(isNegatedRequest('سيب رسالة لجودي محمود'), false);
assert.equal(isPoliteCommand('لو تكرمت الغي حصة جودي محمود'), true);
assert.equal(isPoliteCommand('محتاجك تلغي حصة جودي محمود'), true);
assert.equal(isQuestionOnlyRequest('لو تكرمت الغي حصة جودي محمود'), false);
assert.equal(cmd('لو تكرمت الغي حصة جودي محمود').actions[0].type, 'cancel_lesson');
assert.equal(cmd('محتاجك تلغي حصة جودي محمود').actions[0].type, 'cancel_lesson');
// Guard: لو تكرمت + question stays a question.
assert.equal(isPoliteCommand('لو تكرمت تقولي حصتها امتى؟'), false);
console.log('ok refusals + polite');

// 3) Clock forms.
assert.equal(parseWeekdayClock('تسعة وخمس دقايق').time, '09:05');
assert.equal(parseWeekdayClock('تسعة وخمس دقايق بليل').time, '21:05');
assert.equal(parseWeekdayClock('9.30 بليل').time, '21:30');
assert.equal(parseWeekdayClock('الساعة 9.30').time, '09:30');
assert.equal(parseWeekdayClock('9.30').time, undefined, 'bare dot number is a price/count');
assert.equal(parseWeekdayClock('الفجر خمسة').time, '05:00');
assert.equal(parseWeekdayClock('الفجر الساعة 5 ونص').time, '05:30');
assert.equal(parseWeekdayClock('عشية الساعة 7').time, '19:00');
assert.equal(parseWeekdayClock('الساعة 7 عشية').time, '19:00');
assert.equal(parseWeekdayClock('الساعة 9pm').time, '21:00');
assert.equal(parseWeekdayClock('9 pm').time, '21:00');
assert.equal(parseWeekdayClock('الساعة 9am').time, '09:00');
assert.equal(parseWeekdayClock('12pm').time, '12:00');
assert.equal(parseWeekdayClock('12am').time, '00:00');
console.log('ok clock forms');

// 4) Portal stale-link stripping keeps shared-line text.
const cur = 'https://x.com/#/parent/AbCdEfGh2345';
assert.equal(
  stripStalePortalLinkLines('الواجب صفحة 5 والرابط القديم https://x.com/#/parent/ZyXwVuTs9876 شوفه', cur),
  'الواجب صفحة 5 والرابط القديم شوفه');
assert.equal(
  stripStalePortalLinkLines('تقرير جودي\nرابط المتابعة: https://x.com/#/parent/ZyXwVuTs9876\nالواجب: صفحة 5', cur),
  'تقرير جودي\nالواجب: صفحة 5', 'label-only stale line still removed whole');
assert.equal(
  stripStalePortalLinkLines(`رابط المتابعة: ${cur}\nالواجب`, cur),
  `رابط المتابعة: ${cur}\nالواجب`, 'current link line kept');
// Current link with sub-page suffix: append must not duplicate.
const withGrades = appendParentPortalLinkLine(
  'تقرير\nرابط: https://gluck-froh-und-n-br5l.vercel.app/#/parent/AbCdEfGh2345/grades',
  's1', 'AbCdEfGh2345');
assert.equal((withGrades.match(/AbCdEfGh2345/g) || []).length, 1, withGrades);
console.log('ok portal stale-link text kept');

console.log('review23Round12Boody20261221: all passed');
