/**
 * Review23 ROUND14 — Boody + students/portal. NEW only, deduped
 * against rounds 1-13. Own file, NOT wired into package.json.
 * 1) More date phrases silently became TODAY (add) / tomorrow
 *    (task) / stripped (model): «آخر الشهر الجاي» (= end of THIS
 *    month), «نص الشهر الجاي», «نهاية السنة», «أول السنة
 *    الجاية», bare «يوم 25» / «يوم 25 من الشهر», «25-12»,
 *    «25.12». An IMPOSSIBLE explicit date («31 فبراير»,
 *    «29 فبراير» into a non-leap year, «31/4») also became today
 *    instead of refusing. Compound offsets dropped the tail:
 *    «بعد اسبوع ويومين» = +7, «بعد شهر ويومين» = +1 month.
 * 2) Lesson duration was dropped everywhere: «ساعة ونص / 45
 *    دقيقة / ساعتين» — local card had no durationMinutes, the
 *    model schema stripped it, and the executor always used the
 *    group default (60), so a 90-minute lesson booked 60.
 * 3) Local record_payment always wrote method 'cash' even when
 *    «انستاباي / فودافون كاش» was said; amount WORDS («مية
 *    وخمسين جنيه») asked «دفع كام؟» locally and were stripped
 *    as ungrounded from the model.
 * 4) scrubPhones leaked dotted/slashed/underscored/parenthesised
 *    grouping: «0100.123.4567», «(0100) 1234567» rode into
 *    prompts/history/task text.
 * 5) «الغي تذكير اكلم جودي» never cancelled the reminder task
 *    (only مهمة/متابعة nouns matched, although remind tasks are
 *    labelled تذكير). Portal strip left «رابط المتابعة:.» /
 *    «()» / leading «،» residue in the outgoing report.
 * 6) Add-student: «سنة خامسة» polluted the name with no grade,
 *    «في الصف 11» left «في» glued to the name.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildAssistantSnapshot, normalizeBoodyTasks, normalizeGrade,
  parseAssistantReply, parseBoodyTaskCancel, parseBoodyTaskRequest,
  parseLocalCommand, scrubPhones,
} from '../utils/aiAssistant';
import { stripStalePortalLinkLines } from '../shared/parentPortalService';

// Friday 2026-12-18, 10:00 local.
const snap = buildAssistantSnapshot({
  students: [{ id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', gender: 'female' }],
  groups: [{ id: 'g1', name: 'Judy Mahmoud', schedules: [{ day: 'Friday', time: '21:15' }], pricePerSession: 150 }],
  lessons: [{ id: 'l1', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-25', time: '21:15', status: 'scheduled' }],
  payments: [{ id: 'p1', studentId: 's1', groupId: 'g1', amountDue: 300, amountPaid: 0, status: 'pending', dueDate: '2026-12-18' }],
  todos: [],
}, new Date(2026, 11, 18, 10, 0));
const cmd = (q: string): any => parseLocalCommand(q, snap);
const model = (q: string, actions: any[]): any[] =>
  parseAssistantReply(JSON.stringify({ reply: 'تمام', actions }), snap, q).actions as any[];

// 1) Date phrases.
for (const [q, date] of [
  ['اعمل حصة لجودي محمود آخر الشهر الجاي الساعة 9 بليل', '2027-01-31'],
  ['اعمل حصة لجودي محمود نص الشهر الجاي الساعة 9 بليل', '2027-01-15'],
  ['اعمل حصة لجودي محمود نص الشهر الساعة 9 بليل', '2027-01-15'],
  ['اعمل حصة لجودي محمود نهاية السنة الساعة 9 بليل', '2026-12-31'],
  ['اعمل حصة لجودي محمود أول السنة الجاية الساعة 9 بليل', '2027-01-01'],
  ['اعمل حصة لجودي محمود يوم 25 الساعة 9 بليل', '2026-12-25'],
  ['اعمل حصة لجودي محمود يوم 25 من الشهر الساعة 9 بليل', '2026-12-25'],
  ['اعمل حصة لجودي محمود يوم 10 الساعة 9 بليل', '2027-01-10'],
  ['اعمل حصة لجودي محمود 25-12 الساعة 9 بليل', '2026-12-25'],
  ['اعمل حصة لجودي محمود 25.12 الساعة 9 بليل', '2026-12-25'],
  ['اعمل حصة لجودي محمود بعد اسبوع ويومين الساعة 9 بليل', '2026-12-27'],
  ['اعمل حصة لجودي محمود بعد يومين واسبوع الساعة 9 بليل', '2026-12-27'],
  ['اعمل حصة لجودي محمود بعد شهر ويومين الساعة 9 بليل', '2027-01-20'],
] as const) assert.equal(cmd(q).actions[0]?.date, date, q);
// Guards: plain today / آخر الشهر unchanged; a price is not a date.
assert.equal(cmd('اعمل حصة لجودي محمود الساعة 9 بليل').actions[0].date, '2026-12-18');
assert.equal(cmd('اعمل حصة لجودي محمود آخر الشهر الساعة 9 بليل').actions[0].date, '2026-12-31');
// Impossible explicit dates refuse, never today.
for (const q of [
  'اعمل حصة لجودي محمود 31 فبراير الساعة 9 بليل',
  'اعمل حصة لجودي محمود 29 فبراير الساعة 9 بليل',
  'اعمل حصة لجودي محمود 31/4 الساعة 9 بليل',
]) {
  const r = cmd(q);
  assert.equal(r.actions.length, 0, q + ' ' + JSON.stringify(r));
  assert.match(r.reply, /مش موجود|غلط|تاريخ/, q);
}
assert.equal(cmd('اجل حصة جودي محمود لنص الشهر الجاي الساعة 9 بليل').actions[0]?.date, '2027-01-15');
assert.equal(model('اعمل حصة لجودي محمود نص الشهر الجاي الساعة 9 بليل',
  [{ type: 'add_lesson', groupId: 'g1', date: '2027-01-15', time: '21:00' }]).length, 1);
assert.equal(model('اعمل حصة لجودي محمود نص الشهر الجاي الساعة 9 بليل',
  [{ type: 'add_lesson', groupId: 'g1', date: '2026-12-18', time: '21:00' }]).length, 0,
  'today is NOT grounded when نص الشهر الجاي was said');
const taskDay = (q: string) => {
  const r = parseBoodyTaskRequest(q, new Date(2026, 11, 18, 10, 0));
  assert.ok(r?.dueAt, q);
  const d = new Date(r!.dueAt!);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
assert.equal(taskDay('فكرني اكلم جودي 25-12'), '2026-12-25');
assert.equal(taskDay('فكرني اكلم جودي نص الشهر الجاي'), '2027-01-15');
console.log('ok date phrases + impossible dates + compound offsets');

// 2) Lesson duration.
assert.equal(cmd('اعمل حصة لجودي محمود بكرة الساعة 9 بليل لمدة ساعة ونص').actions[0]?.durationMinutes, 90);
assert.equal(cmd('اعمل حصة لجودي محمود بكرة الساعة 9 بليل 45 دقيقة').actions[0]?.durationMinutes, 45);
assert.equal(cmd('اعمل حصة لجودي محمود بكرة الساعة 9 بليل ساعتين').actions[0]?.durationMinutes, 120);
assert.equal(cmd('اعمل حصة لجودي محمود بكرة الساعة 9 بليل').actions[0]?.durationMinutes, undefined,
  'no duration said = no invented duration');
assert.equal(model('اعمل حصة لجودي محمود بكرة الساعة 9 بليل لمدة ساعة ونص',
  [{ type: 'add_lesson', groupId: 'g1', date: '2026-12-19', time: '21:00', durationMinutes: 90 }])[0]?.durationMinutes, 90,
  'grounded model duration survives');
assert.equal(model('اعمل حصة لجودي محمود بكرة الساعة 9 بليل',
  [{ type: 'add_lesson', groupId: 'g1', date: '2026-12-19', time: '21:00', durationMinutes: 90 }])[0]?.durationMinutes, undefined,
  'invented model duration stripped, lesson kept');
{
  const view = readFileSync(new URL('../components/AiAssistantView.tsx', import.meta.url), 'utf8');
  assert.ok(view.includes('durationMinutes:a.durationMinutes||g.durationMinutes||60'),
    'executor honours the card duration before the group default');
}
console.log('ok lesson duration');

// 3) Payment method + amount words.
assert.equal(cmd('سجل إن جودي محمود دفعت 150 انستاباي').actions[0]?.method, 'instapay');
assert.equal(cmd('سجل دفعة جودي محمود 150 جنيه فودافون كاش').actions[0]?.method, 'vodafone_cash');
assert.equal(cmd('سجل دفعة جودي محمود 150 جنيه كاش').actions[0]?.method, 'cash');
assert.equal(cmd('سجل دفعة جودي محمود مية وخمسين جنيه كاش').actions[0]?.amount, 150);
assert.equal(cmd('سجل دفعة جودي محمود متين وخمسين جنيه انستاباي').actions[0]?.amount, 250);
assert.equal(model('جودي محمود دفعت مية وخمسين جنيه كاش',
  [{ type: 'record_payment', paymentId: 'p1', amount: 150, method: 'cash' }]).length, 1,
  'amount words ground the model payment');
assert.equal(model('جودي محمود دفعت كاش',
  [{ type: 'record_payment', paymentId: 'p1', amount: 150, method: 'cash' }]).length, 0,
  'no amount said = still stripped');
console.log('ok payment method + amount words');

// 4) Phone scrubbing, grouped with dots/slashes/underscores/parens.
for (const t of ['0100.123.4567', '(0100) 1234567', '0100/1234567', '0100_123_4567'])
  assert.ok(!/\d{4}/.test(scrubPhones(t)), `${t} -> ${scrubPhones(t)}`);
assert.equal(scrubPhones('الحصة يوم 25.12.2026'), 'الحصة يوم 25.12.2026', 'date survives');
assert.equal(scrubPhones('السعر 1500 جنيه'), 'السعر 1500 جنيه', 'price survives');
console.log('ok phone grouping scrub');

// 5) Reminder cancel + portal strip residue.
{
  const tasks = normalizeBoodyTasks([
    { id: 'a', text: 'اكلم جودي', kind: 'remind', createdAt: 1, status: 'active' },
    { id: 'b', text: 'اكلم عمر', kind: 'remind', createdAt: 2, status: 'active' },
  ]);
  assert.equal(parseBoodyTaskCancel('الغي تذكير اكلم جودي', tasks)?.id, 'a');
  assert.equal(parseBoodyTaskCancel('شيل التذكير بتاع اكلم عمر', tasks)?.id, 'b');
  assert.equal(parseBoodyTaskCancel('الغي حصة جودي', tasks), null, 'lesson cancel is not a task cancel');
}
{
  const cur = 'https://x.example/#/parent/CurToken2345';
  assert.equal(stripStalePortalLinkLines(
    'رابط المتابعة: https://x.example/#/parent/OldToken2345.', cur), '');
  assert.equal(stripStalePortalLinkLines(
    '(https://x.example/#/parent/OldToken2345)', cur), '');
  assert.equal(stripStalePortalLinkLines(
    'https://x.example/#/parent/OldToken2345، والواجب صفحة 5', cur), 'والواجب صفحة 5');
}
console.log('ok reminder cancel + portal residue');

// 6) Add-student grade phrases are not name parts.
assert.equal(normalizeGrade('سنة خامسة'), 'Grade 5');
{
  const a = cmd('ضيف طالب اسمه كريم سامي سنة خامسة لجروب جودي محمود');
  assert.equal(a.actions[0]?.name, 'كريم سامي', JSON.stringify(a));
  assert.equal(a.actions[0]?.grade, 'Grade 5');
  const b = cmd('ضيف طالب اسمه كريم سامي في الصف 11 لجروب جودي محمود');
  assert.equal(b.actions[0]?.name, 'كريم سامي', JSON.stringify(b));
  assert.equal(b.actions[0]?.grade, 'Grade 11');
}
console.log('ok add-student grade phrases');
console.log('review23Round14Boody: all ok');
