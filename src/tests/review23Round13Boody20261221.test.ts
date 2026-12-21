/**
 * Review23 ROUND13 — Boody + students/portal. NEW only, deduped
 * against rounds 1-12. Own file, NOT wired into package.json.
 * 1) Explicit calendar dates were ignored locally: «يوم 25 ديسمبر»,
 *    «25/12», «2026-12-25», «أول يناير» silently became TODAY
 *    (add), kept the old date (reschedule), tomorrow (task);
 *    month offsets «بعد شهر/أول الشهر الجاي/آخر الشهر» same, and
 *    a correct model date for them was stripped as ungrounded.
 *    A past explicit date («10 ديسمبر» on the 18th) also became
 *    today instead of refusing the past.
 * 2) Egyptian stage grades: «تانية ثانوي/تالتة إعدادي/خامسة
 *    ابتدائي/أولى ثانوي» were no grade at all in Boody (the
 *    import parser already knew them) and polluted the new
 *    student's name; «طالبة جديدة اسمها…» lost the name entirely
 *    (جديدة unmatched). Model grade «تانية ثانوي»/Grade 11 for
 *    that phrase was stripped.
 * 3) scrubPhones leaked Arabic-Indic digits, dashed grouping
 *    «011-1234-5678» and left «002» of 0020… — phones ride into
 *    prompts/history/task text through this scrubber.
 * 4) Portal: stale link with a sub-page+query suffix
 *    («…/OldToken1234/homework?x=1») was not stripped at all
 *    (suffix regex blocked by the query), so the dead link went
 *    out next to the current one.
 */
import assert from 'node:assert/strict';
import {
  buildAssistantSnapshot, normalizeGrade, parseAssistantReply,
  parseBoodyTaskRequest, parseLocalCommand, scrubPhones,
} from '../utils/aiAssistant';
import { appendParentPortalLinkLine, stripStalePortalLinkLines }
  from '../shared/parentPortalService';

// Friday 2026-12-18, 10:00 local.
const snap = buildAssistantSnapshot({
  students: [{ id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', gender: 'female' }],
  groups: [{ id: 'g1', name: 'Judy Mahmoud', schedules: [{ day: 'Friday', time: '21:15' }] }],
  lessons: [{ id: 'l1', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-25', time: '21:15', status: 'scheduled' }],
  payments: [], todos: [],
}, new Date(2026, 11, 18, 10, 0));
const cmd = (q: string): any => parseLocalCommand(q, snap);

// 1) Explicit dates — add lesson.
for (const [q, date] of [
  ['اعمل حصة لجودي محمود يوم 25 ديسمبر الساعة 9 بليل', '2026-12-25'],
  ['اعمل حصة لجودي محمود يوم ٢٥ ديسمبر الساعة 9 بليل', '2026-12-25'],
  ['اعمل حصة لجودي محمود 25/12 الساعة 9 بليل', '2026-12-25'],
  ['اعمل حصة لجودي محمود 2026-12-25 الساعة 9 بليل', '2026-12-25'],
  ['اعمل حصة لجودي محمود أول يناير الساعة 9 بليل', '2027-01-01'],
  ['اعمل حصة لجودي محمود يوم واحد يناير الساعة 9 بليل', '2027-01-01'],
  ['اعمل حصة لجودي محمود يوم 5 يناير الساعة 9 بليل', '2027-01-05'],
  ['اعمل حصة لجودي محمود آخر الشهر الساعة 9 بليل', '2026-12-31'],
  ['اعمل حصة لجودي محمود أول الشهر الجاي الساعة 9 بليل', '2027-01-01'],
  ['اعمل حصة لجودي محمود بعد شهر الساعة 9 بليل', '2027-01-18'],
  ['اعمل حصة لجودي محمود كمان شهر الساعة 9 بليل', '2027-01-18'],
  ['اعمل حصة لجودي محمود بعد شهرين الساعة 9 بليل', '2027-02-18'],
] as const) assert.equal(cmd(q).actions[0]?.date, date, q);
// Guards: plain today / بكرة / weekday unchanged; a price-like
// fraction is not a date.
assert.equal(cmd('اعمل حصة لجودي محمود الساعة 9 بليل').actions[0].date, '2026-12-18');
assert.equal(cmd('اعمل حصة لجودي محمود بكرة الساعة 9 بليل').actions[0].date, '2026-12-19');
// Past explicit date refuses, never today.
const past = cmd('اعمل حصة لجودي محمود يوم 10 ديسمبر الساعة 9 بليل');
assert.equal(past.actions.length, 0, JSON.stringify(past));
assert.match(past.reply, /فات|الماضي/);
// Reschedule to an explicit date.
const rs = cmd('اجل حصة جودي محمود ليوم 28 ديسمبر الساعة 9 بليل');
assert.equal(rs.actions[0]?.type, 'reschedule_lesson');
assert.equal(rs.actions[0]?.date, '2026-12-28');
assert.equal(cmd('اجل حصة جودي محمود ل 28/12 الساعة 9 بليل').actions[0]?.date, '2026-12-28');
assert.equal(cmd('اجل حصة جودي محمود لبعد شهر الساعة 9 بليل').actions[0]?.date, '2027-01-18');
// Model grounding: correct explicit/month dates survive, today does not.
const model = (q: string, date: string) => parseAssistantReply(
  JSON.stringify({ reply: 'تمام', actions: [{ type: 'add_lesson', groupId: 'g1', date, time: '21:00' }] }), snap, q);
assert.equal(model('اعمل حصة لجودي محمود بعد شهر الساعة 9 بليل', '2027-01-18').actions.length, 1);
assert.equal(model('اعمل حصة لجودي محمود أول الشهر الجاي الساعة 9 بليل', '2027-01-01').actions.length, 1);
assert.equal(model('اعمل حصة لجودي محمود آخر الشهر الساعة 9 بليل', '2026-12-31').actions.length, 1);
assert.equal(model('اعمل حصة لجودي محمود أول يناير الساعة 9 بليل', '2027-01-01').actions.length, 1);
assert.equal(model('اعمل حصة لجودي محمود بعد شهر الساعة 9 بليل', '2026-12-18').actions.length, 0,
  'today is NOT grounded when بعد شهر was said');
// Tasks on explicit/month dates (not tomorrow-09:00).
const taskDay = (q: string) => {
  const r = parseBoodyTaskRequest(q, new Date(2026, 11, 18, 10, 0));
  assert.ok(r?.dueAt, q);
  const d = new Date(r!.dueAt!);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
assert.equal(taskDay('فكرني اكلم جودي يوم 25 ديسمبر'), '2026-12-25');
assert.equal(taskDay('فكرني اكلم جودي أول الشهر الجاي'), '2027-01-01');
assert.equal(taskDay('فكرني اكلم جودي بعد شهر'), '2027-01-18');
console.log('ok explicit/month dates');

// 2) Stage grades.
assert.equal(normalizeGrade('تانية ثانوي'), 'Grade 11');
assert.equal(normalizeGrade('الثاني الثانوي'), 'Grade 11');
assert.equal(normalizeGrade('أولى ثانوي'), 'Grade 10');
assert.equal(normalizeGrade('تالتة إعدادي'), 'Grade 9');
assert.equal(normalizeGrade('خامسة ابتدائي'), 'Grade 5');
assert.equal(normalizeGrade('الصف الثاني الثانوي'), 'Grade 11');
assert.equal(normalizeGrade('سادسة ثانوي'), undefined, 'contradiction stays no grade');
// Local add-student: grade phrase is not part of the name.
const add1 = cmd('ضيف طالب جديد اسمه كريم سامي تانية ثانوي لجروب جودي محمود');
assert.equal(add1.actions[0]?.type, 'add_student', JSON.stringify(add1));
assert.equal(add1.actions[0]?.name, 'كريم سامي');
assert.equal(add1.actions[0]?.grade, 'Grade 11');
const add2 = cmd('ضيف طالبة جديدة اسمها سارة علي تالتة إعدادي لجروب جودي محمود');
assert.equal(add2.actions[0]?.type, 'add_student', JSON.stringify(add2));
assert.equal(add2.actions[0]?.name, 'سارة علي');
assert.equal(add2.actions[0]?.grade, 'Grade 9');
// Model add-student grade grounded by the stage phrase.
const mAdd = (grade: string) => parseAssistantReply(JSON.stringify({
  reply: 'تمام',
  actions: [{ type: 'add_student', name: 'كريم سامي', groupId: 'g1', grade }],
}), snap, 'ضيف طالب كريم سامي تانية ثانوي لجروب جودي محمود');
assert.equal((mAdd('Grade 11').actions[0] as any)?.grade, 'Grade 11');
assert.equal((mAdd('تانية ثانوي').actions[0] as any)?.grade, 'Grade 11');
console.log('ok stage grades');

// 3) Phone scrubbing.
for (const t of ['رقمها ٠١٠٠١٢٣٤٥٦٧', 'واتساب 011-1234-5678', '00201001234567', 'كلم 0100 123 4567'])
  assert.ok(!/\d{4}/.test(scrubPhones(t).replace('محجوب', '')), `${t} -> ${scrubPhones(t)}`);
assert.equal(scrubPhones('الحصة الساعة 9 و45 دقيقة'), 'الحصة الساعة 9 و45 دقيقة');
console.log('ok phone scrub');

// 4) Portal stale link with sub-page + query.
const stale = 'https://old.example/#/parent/OldToken1234/homework?x=1';
assert.equal(stripStalePortalLinkLines(`رابط: ${stale} شوفه`, null), 'رابط: شوفه');
const appended = appendParentPortalLinkLine(`الواجب\nرابط المتابعة: ${stale}`, 's1', 'AbCdEfGh2345');
assert.ok(!appended.includes('OldToken1234'), appended);
assert.equal((appended.match(/AbCdEfGh2345/g) || []).length, 1, appended);
console.log('ok portal stale suffix');

console.log('review23Round13Boody: all ok');
