/**
 * Review23 ROUND30 — Boody + students/portal. NEW only, deduped
 * against rounds 1-29. Own file, NOT wired into package.json.
 * Leads probed R29: (1) student-level biweekly follow-up
 * «عمر لوحده كل أسبوعين» after the group-vs-student clarify was
 * dead, direct «لوحده» re-asked, sole member flipped the GROUP;
 * (2) «انقل عمر لمجموعة جودي واعمله حصة بكرة» booked the lesson
 * in the OLD group; (3) «جودي غابت امبارح وحضرت النهاردة»
 * dropped the second half; (4) two-student add with
 * grades/phones dropped student 2, bare two names merged into
 * one student, «في خامسة» rode inside the name.
 * Fresh: reverse lesson+move asked the time twice; two students
 * to two groups clarified; cross-day two-student attendance
 * applied one date to both; «حضرت وغابت النهاردة» silently
 * picked absent; group-recurrence+lesson multi dead; a
 * 4-action card was truncated by the validator slice(0,3).
 */
import assert from 'node:assert/strict';
import {
  buildAssistantSnapshot, parseAssistantReply, parseLocalCommand,
} from '../utils/aiAssistant';
import { validateParityAction, parityLabel, executeParityAction, isDangerousBoodyAction } from '../utils/boodyParity';

// Friday 2026-12-18 10:00 (same fixture family as rounds 27-29).
// Omar's next lesson Sat 2026-12-19 is week B (ref Mon 2026-01-05).
const base: any = {
  students: [
    { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', gender: 'female', grade: 'Grade 5' },
    { id: 's2', name: 'Omar Ehab', nameAr: 'عمر إيهاب', groupId: 'g2', gender: 'male', parentPhone: '01012345678', grade: 'Grade 9' },
    { id: 's4', name: 'Karim Adel', nameAr: 'كريم عادل', groupId: 'g2', gender: 'male', grade: 'Grade 9' },
  ],
  groups: [
    { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '21:15' }], pricePerSession: 150, sessionCount: 8 },
    { id: 'g2', name: 'Omar Ehab', type: 'online', schedules: [{ day: 'Saturday', time: '18:00' }], pricePerSession: 200, sessionCount: 4 },
  ],
  lessons: [
    { id: 'l3', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-18', time: '08:00', status: 'scheduled', durationMinutes: 60, sessionNumber: 1, totalSessionsInPackage: 4 },
    { id: 'l2', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-19', time: '18:00', status: 'scheduled', durationMinutes: 60, sessionNumber: 2, totalSessionsInPackage: 4 },
    { id: 'l4', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-19', time: '20:00', status: 'scheduled', durationMinutes: 60, sessionNumber: 4, totalSessionsInPackage: 8 },
    { id: 'l1', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-25', time: '21:15', status: 'scheduled', durationMinutes: 60, sessionNumber: 5, totalSessionsInPackage: 8 },
    { id: 'l0', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-17', time: '21:15', status: 'completed', durationMinutes: 60, sessionNumber: 3, totalSessionsInPackage: 8 },
    { id: 'l5', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-18', time: '09:00', status: 'scheduled', durationMinutes: 60, sessionNumber: 4, totalSessionsInPackage: 8 },
  ],
  payments: [
    { id: 'p1', studentId: 's1', groupId: 'g1', amountDue: 2100, amountPaid: 100, status: 'pending', dueDate: '2026-12-18' },
    { id: 'p2', studentId: 's2', groupId: 'g2', amountDue: 600, amountPaid: 0, status: 'pending', dueDate: '2026-12-18' },
    { id: 'p4', studentId: 's4', groupId: 'g2', amountDue: 800, amountPaid: 0, status: 'pending', dueDate: '2026-12-18' },
  ],
  todos: [],
};
const snap = buildAssistantSnapshot(base, new Date(2026, 11, 18, 10, 0));
const cmd = (q: string, h: any[] = []): any => parseLocalCommand(q, snap, null, h);
const model = (q: string, actions: any[], h: any[] = []): any[] =>
  parseAssistantReply(JSON.stringify({ reply: 'تمام', actions }), snap, q, { history: h } as any).actions as any[];
const localCard = (q: string, h: any[] = []): any[] =>
  parseAssistantReply(JSON.stringify({ reply: 'تمام', actions: cmd(q, h)?.actions || [] }),
    snap, q, { local: true, history: h } as any).actions as any[];

// 1) Lead 1: student-level recurrence — direct, follow-up, parity.
{
  // Direct «لوحده» is the answer, never re-ask group-vs-student.
  const r = cmd('خلي عمر إيهاب لوحده كل أسبوعين');
  assert.deepEqual(r.actions.map((a: any) => [a.type, a.studentId, a.scheduleRecurrence]),
    [['update_student', 's2', 'biweekly_b']], JSON.stringify(r)); // anchored: next lesson 2026-12-19 = week B
  assert.equal(isDangerousBoodyAction(r.actions[0]), true, 'student recurrence = card');
  const card = localCard('خلي عمر إيهاب لوحده كل أسبوعين');
  assert.equal(card.length, 1, 'local student recurrence survives validator');
  assert.ok(/لوحده/.test(card[0].label) && /كل أسبوعين \(أسبوع ب\)/.test(card[0].label)
    && /2026-12-19/.test(card[0].label), card[0].label);
  // Explicit parity wins over the anchor; weekly is his to say.
  assert.deepEqual(cmd('خلي عمر إيهاب لوحده أسبوع أ').actions
    .map((a: any) => a.scheduleRecurrence), ['biweekly_a']);
  assert.deepEqual(cmd('خلي عمر إيهاب لوحده كل أسبوع').actions
    .map((a: any) => [a.type, a.scheduleRecurrence]), [['update_student', 'weekly']]);
  // Sole member + «لوحدها» flips the STUDENT, never silently the group.
  assert.deepEqual(cmd('خلي جودي محمود لوحدها كل أسبوعين').actions
    .map((a: any) => [a.type, a.studentId, a.scheduleRecurrence]),
    [['update_student', 's1', 'biweekly_b']]);
  // Follow-up answers to the R29 clarify wire to the same card.
  const ask: any = cmd('خلي عمر إيهاب كل أسبوعين');
  assert.equal(ask.actions.length, 0); assert.ok(/المجموعة كلها/.test(ask.reply), ask.reply);
  const hist = [
    { role: 'user', text: 'خلي عمر إيهاب كل أسبوعين' },
    { role: 'assistant', text: ask.reply },
  ];
  for (const ans of ['عمر لوحده كل أسبوعين', 'هو لوحده', 'عمر إيهاب لوحده', 'لوحده']) {
    assert.deepEqual(cmd(ans, hist).actions
      .map((a: any) => [a.type, a.studentId, a.scheduleRecurrence]),
      [['update_student', 's2', 'biweekly_b']], ans);
    assert.equal(localCard(ans, hist).length, 1, `validator keeps follow-up: ${ans}`);
  }
  assert.deepEqual(cmd('المجموعة كلها', hist).actions
    .map((a: any) => [a.type, a.groupId, a.scheduleRecurrence]),
    [['update_group', 'g2', 'biweekly_b']]);
  assert.equal(localCard('المجموعة كلها', hist).length, 1, 'group follow-up survives validator');
  // Already his rhythm: honest no-op, no card.
  const snapB = buildAssistantSnapshot({
    ...base,
    students: base.students.map((s: any) => s.id === 's2' ? { ...s, scheduleRecurrence: 'biweekly_b' } : s),
  }, new Date(2026, 11, 18, 10, 0));
  assert.equal((snapB.students || []).find((s: any) => s.id === 's2')?.scheduleRecurrence, 'biweekly_b',
    'snapshot carries student recurrence');
  const noop: any = parseLocalCommand('خلي عمر إيهاب لوحده كل أسبوعين', snapB, null, []);
  assert.equal(noop.actions.length, 0); assert.ok(/أصلًا/.test(noop.reply), noop.reply);
  // Model: parity flip / unmentioned student recurrence stripped.
  assert.equal(model('خلي عمر إيهاب لوحده كل أسبوعين',
    [{ type: 'update_student', studentId: 's2', scheduleRecurrence: 'biweekly_a' }]).length, 0,
    'model flipped student parity stripped');
  assert.equal(model('خلي عمر إيهاب لوحده كل أسبوعين',
    [{ type: 'update_student', studentId: 's2', scheduleRecurrence: 'biweekly_b' }]).length, 1);
  assert.equal(model('غير صف عمر إيهاب لتاسعة',
    [{ type: 'update_student', studentId: 's2', scheduleRecurrence: 'biweekly_b' }]).length, 0,
    'unmentioned student recurrence stripped');
  // «المجموعة كلها» said = a student-only model action is wrong-target.
  assert.equal(model('خلي مجموعة عمر إيهاب كلها كل أسبوعين',
    [{ type: 'update_student', studentId: 's2', scheduleRecurrence: 'biweekly_b' }]).length, 0);
  // Parity op: same grounding + executor writes the student field.
  const par = validateParityAction(
    { type: 'app_command', op: 'update_student_full', studentId: 's2', scheduleRecurrence: 'biweekly_b' },
    snap, 'خلي عمر إيهاب لوحده كل أسبوعين');
  assert.ok(par && par.scheduleRecurrence === 'biweekly_b', JSON.stringify(par));
  assert.equal(validateParityAction(
    { type: 'app_command', op: 'update_student_full', studentId: 's2', scheduleRecurrence: 'biweekly_a' },
    snap, 'خلي عمر إيهاب لوحده كل أسبوعين'), null, 'parity student flip refused');
  assert.ok(/أسبوع ب/.test(parityLabel(par, snap)));
  assert.equal(isDangerousBoodyAction(par), true);
  const updates: any[] = [];
  await executeParityAction(par, {
    students: [{ id: 's2', name: 'Omar Ehab' }],
    updateStudent: (id: string, u: any) => { updates.push([id, u]); return true; },
  }, async () => ({}), [], '2026-12-18');
  assert.deepEqual(updates, [['s2', { scheduleRecurrence: 'biweekly_b' }]]);
}
console.log('ok student recurrence');

// 2) Lead 2: move + lesson books in the NEW group (both orders).
{
  const r = cmd('انقل عمر إيهاب لمجموعة جودي محمود واعمله حصة بكرة 9 بليل');
  assert.deepEqual(r.actions.map((a: any) => [a.type, a.studentId, a.groupId, a.date, a.time]),
    [['move_student', 's2', 'g1', undefined, undefined],
     ['add_lesson', undefined, 'g1', '2026-12-19', '21:00']], JSON.stringify(r));
  assert.equal(localCard('انقل عمر إيهاب لمجموعة جودي محمود واعمله حصة بكرة 9 بليل').length, 2);
  // Target group already has that lesson: move cards, lesson is a note.
  const dup = cmd('انقل عمر إيهاب لمجموعة جودي محمود واعمله حصة بكرة 8 بليل');
  assert.deepEqual(dup.actions.map((a: any) => a.type), ['move_student'], JSON.stringify(dup));
  assert.ok(/موجودة أصلًا/.test(dup.reply), dup.reply);
  // Explicit OTHER student keeps his own group.
  assert.deepEqual(cmd('انقل كريم عادل لمجموعة جودي محمود واعمل حصة لعمر إيهاب بكرة 9 بليل')
    .actions.map((a: any) => [a.type, a.groupId]),
    [['move_student', 'g1'], ['add_lesson', 'g2']]);
  // Reverse order: lesson + move, time said once, lesson in new group.
  const rev = cmd('اعمل حصة لعمر إيهاب بكرة 9 بليل وانقله لمجموعة جودي محمود');
  assert.deepEqual(rev.actions.map((a: any) => [a.type, a.groupId, a.time]).sort(),
    [['add_lesson', 'g1', '21:00'], ['move_student', 'g1', undefined]], JSON.stringify(rev));
}
console.log('ok move+lesson');

// 3) Lead 3: both attendance halves, cross-day, contradiction.
{
  const r = cmd('جودي محمود غابت امبارح وحضرت النهاردة');
  assert.deepEqual(r.actions.map((a: any) => [a.type, a.lessonId, a.attendance]).sort(),
    [['save_lesson_report', 'l0', { s1: 'absent' }],
     ['save_lesson_report', 'l5', { s1: 'present' }]], JSON.stringify(r));
  assert.equal(localCard('جودي محمود غابت امبارح وحضرت النهاردة').length, 2,
    'both halves survive validator');
  assert.deepEqual(cmd('جودي محمود حضرت النهاردة وغابت امبارح').actions
    .map((a: any) => [a.lessonId, a.attendance]).sort(),
    [['l0', { s1: 'absent' }], ['l5', { s1: 'present' }]]);
  // Two students, two days: each half keeps its own date.
  assert.deepEqual(cmd('عمر إيهاب حضر النهاردة وجودي محمود غابت امبارح').actions
    .map((a: any) => [a.lessonId, a.attendance]).sort(),
    [['l0', { s1: 'absent' }], ['l3', { s2: 'present' }]]);
  // Same student, same day, both verbs: contradiction, never pick one.
  const contra = cmd('جودي محمود حضرت وغابت النهاردة');
  assert.equal(contra.actions.length, 0, JSON.stringify(contra));
  assert.ok(/حضرت|غابت/.test(contra.reply), contra.reply);
}
console.log('ok attendance halves');

// 4) Lead 4: two-student add with grades/phones, bare names, two groups.
{
  const q = 'ضيف طالب اسمه مريم خالد سنة خامسة رقم ولي أمرها 01011112222 وطالب اسمه سارة علي سنة سادسة رقم ولي أمرها 01033334444 لمجموعة جودي محمود';
  assert.deepEqual(cmd(q).actions.map((a: any) => [a.type, a.name, a.groupId, a.grade, a.parentPhone]),
    [['add_student', 'مريم خالد', 'g1', 'Grade 5', '01011112222'],
     ['add_student', 'سارة علي', 'g1', 'Grade 6', '01033334444']], JSON.stringify(cmd(q)));
  const card = localCard(q);
  assert.deepEqual(card.map((a: any) => [a.name, a.grade, a.parentPhone]),
    [['مريم خالد', 'Grade 5', '01011112222'], ['سارة علي', 'Grade 6', '01033334444']],
    'second grade/phone survive validator');
  assert.deepEqual(cmd('ضيف طالبة اسمها مريم خالد في خامسة وطالبة اسمها سارة علي في سادسة لمجموعة جودي محمود')
    .actions.map((a: any) => [a.name, a.grade]),
    [['مريم خالد', 'Grade 5'], ['سارة علي', 'Grade 6']]);
  // Bare two names are two students, never one merged name.
  assert.deepEqual(cmd('ضيف مريم خالد وسارة علي لمجموعة جودي محمود').actions
    .map((a: any) => [a.type, a.name, a.groupId]),
    [['add_student', 'مريم خالد', 'g1'], ['add_student', 'سارة علي', 'g1']]);
  // Two students to two groups in one breath.
  assert.deepEqual(cmd('ضيف مريم خالد لمجموعة جودي محمود وسارة علي لمجموعة عمر إيهاب').actions
    .map((a: any) => [a.type, a.name, a.groupId]),
    [['add_student', 'مريم خالد', 'g1'], ['add_student', 'سارة علي', 'g2']]);
}
console.log('ok two-student add');

// 5) Fresh: recurrence+lesson multi; 4-action card not truncated.
{
  const r = cmd('خلي مجموعة عمر إيهاب كل أسبوعين واعمل حصة لجودي محمود بعد بكرة 8 بليل');
  assert.deepEqual(r.actions.map((a: any) => [a.type, a.groupId, a.scheduleRecurrence, a.date]).sort(),
    [['add_lesson', 'g1', undefined, '2026-12-20'],
     ['update_group', 'g2', 'biweekly_b', undefined]], JSON.stringify(r));
  const q4 = 'أرشف كريم عادل واعمل حصة لجودي محمود بعد بكرة 8 بليل وامسح حصة عمر إيهاب بكرة وسجل إن جودي محمود دفعت 200';
  assert.equal(cmd(q4).actions.length, 4, JSON.stringify(cmd(q4)));
  assert.equal(localCard(q4).length, 4, 'validator keeps all 4 actions');
  // Student recurrence + lesson multi; negation alternative only.
  assert.deepEqual(cmd('خلي عمر إيهاب لوحده كل أسبوعين واعمل حصة لجودي محمود بعد بكرة 8 بليل')
    .actions.map((a: any) => [a.type, a.scheduleRecurrence, a.groupId]),
    [['update_student', 'biweekly_b', undefined], ['add_lesson', undefined, 'g1']]);
  assert.deepEqual(cmd('متخليش عمر إيهاب لوحده كل أسبوعين خليه لوحده كل أسبوع')
    .actions.map((a: any) => [a.type, a.scheduleRecurrence]),
    [['update_student', 'weekly']]);
}
console.log('ok fresh multi');

// Parity answer + three bare names.
{
  const hist = [
    { role: 'user', text: 'خلي عمر إيهاب لوحده كل أسبوعين' },
    { role: 'assistant', text: 'عمر إيهاب مفيش حصة جاية متسجلة أثبت عليها الأسبوع — يبقى أسبوع أ ولا أسبوع ب؟ قولي وأنا أجهز كارت التأكيد.' },
  ];
  assert.deepEqual(cmd('أسبوع أ', hist).actions
    .map((a: any) => [a.type, a.studentId, a.scheduleRecurrence]),
    [['update_student', 's2', 'biweekly_a']]);
  assert.equal(localCard('أسبوع أ', hist).length, 1);
  assert.deepEqual(cmd('ضيف مريم خالد وسارة علي ونور حسن لمجموعة جودي محمود').actions
    .map((a: any) => a.name), ['مريم خالد', 'سارة علي', 'نور حسن']);
}
console.log('ok parity answer / three names');

console.log('review23Round30BoodyPortal: all ok');
