/**
 * Review23 ROUND33 — Boody. NEW only, deduped vs rounds 1-32.
 * Leads: (1) alone «أجل/الغي حصة جودي محمود الجاية» picked
 * TODAY's already-started/attended lesson (R32 fixed only the
 * attendance companion) — «الجاية» after a started lesson is
 * the NEXT one, bare أجل/الغي with a started + a future lesson
 * asks which, never silently moves/cancels the started one;
 * (2) attendance+homework/rename combined locally, never
 * model-only and never a silent half-drop (homework text was
 * lost, attendance-first rename went to the model, «اكتب واجب»
 * navigated to the student file).
 */
import assert from 'node:assert/strict';
import {
  buildAssistantSnapshot, parseAssistantReply, parseLocalCommand,
} from '../utils/aiAssistant';

const base: any = {
  students: [
    { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', gender: 'female', grade: 'Grade 5', parentPhone: '01099998888' },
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
    { id: 'l6', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-21', time: '20:00', status: 'scheduled', durationMinutes: 60, sessionNumber: 5, totalSessionsInPackage: 8 },
    { id: 'l0', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-17', time: '21:15', status: 'completed', durationMinutes: 60, sessionNumber: 3, totalSessionsInPackage: 8 },
    { id: 'l5', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-18', time: '09:00', status: 'scheduled', durationMinutes: 60, sessionNumber: 4, totalSessionsInPackage: 8 },
    { id: 'l7', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-17', time: '18:00', status: 'completed', durationMinutes: 60, sessionNumber: 0, totalSessionsInPackage: 4 },
  ],
  payments: [
    { id: 'p1', studentId: 's1', groupId: 'g1', amountDue: 2100, amountPaid: 100, status: 'pending', dueDate: '2026-12-18' },
  ],
  todos: [],
};
// Friday 2026-12-18 10:00 — Judy's 09:00 lesson already started.
const snap = buildAssistantSnapshot(base, new Date(2026, 11, 18, 10, 0));
const cmd = (q: string, h: any[] = [], s: any = snap): any => parseLocalCommand(q, s, null, h);
const model = (q: string, actions: any[]): any[] =>
  parseAssistantReply(JSON.stringify({ reply: 'تمام', actions }), snap, q, { history: [] } as any).actions as any[];
const localCard = (q: string, h: any[] = []): any[] =>
  parseAssistantReply(JSON.stringify({ reply: 'تمام', actions: cmd(q, h)?.actions || [] }),
    snap, q, { local: true, history: h } as any).actions as any[];
const types = (r: any) => (r?.actions || []).map((a: any) => a.type).sort();
const histJudy = [
  { role: 'user', text: 'جودي محمود عندها حصة امتى؟' },
  { role: 'assistant', text: 'جودي محمود حصتها الجاية بكرة.' },
];

// 1) «الجاية» alone = next strictly after now, never started.
{
  for (const [q, type, lesson] of [
    ['أجل حصة جودي محمود الجاية لبعد بكرة 9 الصبح', 'reschedule_lesson', 'l4'],
    ['الغي حصة جودي محمود الجاية', 'cancel_lesson', 'l4'],
    ['امسح حصة جودي محمود الجاية', 'delete_lesson', 'l4'],
    ['أجل حصة عمر إيهاب الجاية لبعد بكرة 9 الصبح', 'reschedule_lesson', 'l2'],
    ['الغي حصة عمر إيهاب الجاية', 'cancel_lesson', 'l2'],
    ['بلاش تأجل حصة جودي محمود الجاية الغيها', 'cancel_lesson', 'l4'],
  ] as any[]) {
    assert.equal(cmd(q)?.actions?.[0]?.type, type, q);
    assert.equal(cmd(q)?.actions?.[0]?.lessonId, lesson, q);
    assert.equal(localCard(q).length, 1, `validator keeps: ${q}`);
  }
  // Pronoun + shift + no-target-time ask names the NEXT lesson.
  assert.equal(cmd('أجل حصتها الجاية لبعد بكرة 9 الصبح', histJudy).actions[0].lessonId, 'l4');
  const shift = cmd('قدم حصة جودي محمود الجاية ساعة');
  assert.deepEqual([shift.actions[0].lessonId, shift.actions[0].date, shift.actions[0].time],
    ['l4', '2026-12-19', '19:00'], 'قدم الجاية ساعة shifts tomorrow, not past-refusal');
  const askWhen = cmd('أجل حصة جودي محمود الجاية');
  assert.equal(askWhen.actions.length, 0);
  assert.ok(/2026-12-19/.test(askWhen.reply), `asks about next lesson: ${askWhen.reply}`);
  // «اللي بعد الجاية» = the one after the next (l6), not l4.
  assert.equal(cmd('أجل حصة جودي محمود اللي بعد الجاية لبعد بكرة 9 الصبح').actions[0].lessonId, 'l6');
  // Explicit today/ongoing still targets today's started lesson.
  assert.equal(cmd('أجل حصة جودي محمود بتاعة النهاردة لبكرة 9 الصبح').actions[0].lessonId, 'l5');
  assert.equal(cmd('أجل حصة جودي محمود اللي شغالة دلوقتي لبكرة 9 الصبح').actions[0].lessonId, 'l5');
  // Ongoing right now (09:30) + attended recorded: still next.
  const snap930 = buildAssistantSnapshot(base, new Date(2026, 11, 18, 9, 30));
  assert.equal(cmd('أجل حصة جودي محمود الجاية لبعد بكرة 9 الصبح', [], snap930).actions[0].lessonId, 'l4');
  assert.equal(cmd('الغي حصة جودي محمود الجاية', [], snap930).actions[0].lessonId, 'l4');
  const att = JSON.parse(JSON.stringify(base));
  att.lessons.find((l: any) => l.id === 'l5').attendance = { s1: 'present' };
  const snapAtt = buildAssistantSnapshot(att, new Date(2026, 11, 18, 10, 0));
  assert.equal(cmd('أجل حصة جودي محمود الجاية لبعد بكرة 9 الصبح', [], snapAtt).actions[0].lessonId, 'l4');
  // No next lesson left: honest refusal, never today's instead.
  const noNext = JSON.parse(JSON.stringify(base));
  noNext.lessons = noNext.lessons.filter((l: any) => !['l4', 'l6'].includes(l.id));
  const snapNoNext = buildAssistantSnapshot(noNext, new Date(2026, 11, 18, 10, 0));
  for (const q of ['أجل حصة جودي محمود الجاية لبعد بكرة 9 الصبح', 'الغي حصة جودي محمود الجاية']) {
    const r = cmd(q, [], snapNoNext);
    assert.equal(r?.actions?.length, 0, q);
    assert.ok(/مفيش حصة جاية/.test(r.reply), r.reply);
  }
  // Model path: «الجاية» on the started lesson is stripped;
  // explicit «بتاعة النهاردة» on it still passes.
  assert.equal(model('أجل حصة جودي محمود الجاية لبعد بكرة 9 الصبح',
    [{ type: 'reschedule_lesson', lessonId: 'l5', date: '2026-12-20', time: '09:00', label: 'x' }]).length, 0);
  assert.equal(model('الغي حصة جودي محمود الجاية',
    [{ type: 'cancel_lesson', lessonId: 'l5', label: 'x' }]).length, 0);
  assert.equal(model('أجل حصة جودي محمود بتاعة النهاردة لبكرة 9 الصبح',
    [{ type: 'reschedule_lesson', lessonId: 'l5', date: '2026-12-19', time: '09:00', label: 'x' }]).length, 1);
}
console.log('ok الجاية alone = next');

// 2) Bare أجل/الغي with started + future = ask which; the
// answer executes the original command. Attendance beside a
// bare أجل/الغي retargets the next (attended never moves).
{
  const ask = cmd('أجل حصة جودي محمود لبعد بكرة 9 الصبح');
  assert.equal(ask.actions.length, 0, JSON.stringify(ask));
  assert.ok(/بدأت/.test(ask.reply) && /الجاية/.test(ask.reply), ask.reply);
  const histAsk = [
    { role: 'user', text: 'أجل حصة جودي محمود لبعد بكرة 9 الصبح' },
    { role: 'assistant', text: ask.reply },
  ];
  assert.equal(cmd('الجاية', histAsk).actions[0].lessonId, 'l4');
  assert.equal(cmd('بتاعة النهاردة', histAsk).actions[0].lessonId, 'l5');
  // Bare cancel (no الجاية) is today's lesson on the dangerous
  // card; only «الجاية»/attendance retargets to the next.
  assert.equal(cmd('الغي حصة جودي محمود').actions[0].lessonId, 'l5');
  // Attendance companion, bare حصتها (no الجاية said).
  for (const [q, type, lesson] of [
    ['جودي محمود حضرت النهاردة وأجل حصتها لبعد بكرة 9 الصبح', 'reschedule_lesson', 'l4'],
    ['جودي محمود حضرت النهاردة والغي حصتها', 'cancel_lesson', 'l4'],
    ['أجل حصتها لبعد بكرة 9 الصبح وسجل إنها حضرت النهاردة', 'reschedule_lesson', 'l4'],
  ] as any[]) {
    const h = q.startsWith('أجل حصتها') ? histJudy : [];
    const r = cmd(q, h);
    assert.deepEqual(types(r), ['save_lesson_report', type].sort(), q);
    assert.equal(r.actions.find((a: any) => a.type === type).lessonId, lesson, q);
    assert.equal(localCard(q, h).length, 2, `validator keeps both: ${q}`);
  }
  // Explicit today beside attendance: never both on one lesson.
  const conflict = cmd('جودي محمود حضرت النهاردة وأجل حصتها بتاعة النهاردة لبكرة 9 الصبح');
  const ids = (conflict?.actions || []).map((a: any) => a.lessonId);
  assert.ok(!(ids.length === 2 && ids[0] === ids[1]), JSON.stringify(conflict));
}
console.log('ok bare ambiguous asks');

// 3) Attendance + homework local combined; homework never
// silently dropped, never navigation.
{
  for (const q of [
    'جودي محمود حضرت النهاردة واديلها واجب صفحة 5',
    'جودي محمود غابت امبارح واكتبلها واجب صفحة 5',
    'سجل حضور جودي محمود النهاردة وحطلها واجب كلمات الدرس',
    'جودي محمود حضرت النهاردة والواجب صفحة 5',
    'اديلها واجب صفحة 5 وسجل إنها حضرت النهاردة',
  ]) {
    const r = cmd(q, q.startsWith('اديلها') ? histJudy : []);
    assert.equal(r?.actions?.length, 1, `${q} => ${JSON.stringify(r)}`);
    assert.equal(r.actions[0].type, 'save_lesson_report', q);
    assert.ok(/صفحة 5|كلمات الدرس/.test(r.actions[0].homework || ''), `${q} homework=${r.actions[0].homework}`);
    assert.ok(r.actions[0].attendance?.s1, q);
    assert.equal(localCard(q, q.startsWith('اديلها') ? histJudy : []).length, 1, q);
  }
  // Taught + homework + attendance in one breath.
  const taught = cmd('جودي محمود حضرت النهاردة وشرحنا Wohnen والواجب صفحة 5');
  assert.equal(taught.actions[0].attendance.s1, 'present');
  assert.ok(/Wohnen/.test(taught.actions[0].taught || ''), JSON.stringify(taught));
  assert.ok(/صفحة 5/.test(taught.actions[0].homework || ''), JSON.stringify(taught));
  // Homework + portal triple: both halves, link never in chat.
  const triple = cmd('جودي محمود حضرت النهاردة واديلها واجب صفحة 5 واعملها رابط بوابة');
  assert.deepEqual(types(triple), ['portal_link', 'save_lesson_report']);
  assert.ok(/صفحة 5/.test(triple.actions.find((a: any) => a.type === 'save_lesson_report').homework || ''));
  assert.ok(!/https?:|token/i.test(triple.reply));
  assert.equal(localCard('جودي محمود حضرت النهاردة واديلها واجب صفحة 5 واعملها رابط بوابة').length, 2);
  // Plural: both reports carry the homework.
  const plural = cmd('جودي محمود وعمر إيهاب حضروا النهاردة واديلهم واجب صفحة 5');
  assert.equal(plural.actions.length, 2, JSON.stringify(plural));
  assert.ok(plural.actions.every((a: any) => /صفحة 5/.test(a.homework || '')), JSON.stringify(plural));
  // Contentless homework: attendance carded + said out loud.
  const bare = cmd('جودي محمود حضرت النهاردة واديلها واجب');
  assert.equal(bare.actions.length, 1);
  assert.ok(/الواجب/.test(bare.reply) && /إيه|ايه/.test(bare.reply), bare.reply);
  // Standalone homework executes, never navigates.
  for (const q of ['اكتب واجب جودي محمود صفحة 5', 'الواجب لجودي محمود صفحة 5', 'حطلها واجب صفحة 5']) {
    const r = cmd(q, q.startsWith('حطلها') ? histJudy : []);
    assert.equal(r?.actions?.[0]?.type, 'save_lesson_report', `${q} => ${JSON.stringify(r)}`);
    assert.equal(r.actions[0].lessonId, 'l5', q);
    assert.ok(/صفحة 5/.test(r.actions[0].homework || ''), q);
  }
}
console.log('ok attendance+homework local');

// 4) Attendance + rename local combined (both orders, pronoun,
// group rename, سمي), missing new name asked, never model-only.
{
  const r1 = cmd('جودي محمود غابت امبارح وغير اسمها لJudy Mahmoud Ali');
  assert.deepEqual(types(r1), ['save_lesson_report', 'update_student'], JSON.stringify(r1));
  assert.equal(r1.actions.find((a: any) => a.type === 'update_student').name, 'Judy Mahmoud Ali');
  assert.equal(localCard('جودي محمود غابت امبارح وغير اسمها لJudy Mahmoud Ali').length, 2);
  const r2 = cmd('جودي محمود حضرت النهاردة وسميها Judy Ali');
  assert.deepEqual(types(r2), ['save_lesson_report', 'update_student'], JSON.stringify(r2));
  assert.equal(r2.actions.find((a: any) => a.type === 'update_student').name, 'Judy Ali');
  const r3 = cmd('جودي محمود غابت امبارح وغير اسم مجموعتها لJudy Group');
  assert.deepEqual(types(r3), ['save_lesson_report', 'update_group'], JSON.stringify(r3));
  assert.equal(r3.actions.find((a: any) => a.type === 'update_group').name, 'Judy Group');
  assert.equal(cmd('سمي جودي محمود Judy Ali').actions[0].name, 'Judy Ali');
  // Triple: attendance + rename + homework, one card.
  const triple = cmd('عمر إيهاب حضر النهاردة وغير اسمه لOmar Ehab Ali واديله واجب صفحة 9');
  assert.deepEqual(types(triple), ['save_lesson_report', 'update_student'], JSON.stringify(triple));
  assert.equal(triple.actions.find((a: any) => a.type === 'update_student').name, 'Omar Ehab Ali');
  assert.ok(/صفحة 9/.test(triple.actions.find((a: any) => a.type === 'save_lesson_report').homework || ''),
    JSON.stringify(triple));
  assert.equal(localCard('عمر إيهاب حضر النهاردة وغير اسمه لOmar Ehab Ali واديله واجب صفحة 9').length, 2);
  // Rename with no new name beside attendance: asked, not null.
  const noName = cmd('جودي محمود غابت امبارح وغير اسمها');
  assert.ok(noName, 'never model-only');
  assert.deepEqual(types(noName), ['save_lesson_report'], JSON.stringify(noName));
  assert.ok(/الاسم الجديد/.test(noName.reply), noName.reply);
}
assert.equal(cmd('أجل حصة جودي محمود اللي جاية لبعد بكرة 9 الصبح').actions[0].lessonId, 'l4');
const hwNote = cmd('جودي محمود غابت امبارح واديلها واجب واعملها رابط بوابة');
assert.deepEqual(types(hwNote), ['portal_link', 'save_lesson_report']);
assert.ok(/الواجب إيه/.test(hwNote.reply), hwNote.reply);
console.log('ok attendance+rename local');
console.log('review23Round33BoodyPortal20261221: all assertions passed');
