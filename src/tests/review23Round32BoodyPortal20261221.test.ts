/**
 * Review23 ROUND32 — Boody + students/portal. NEW only, deduped
 * against rounds 1-31 (checklist R20-31). Own file, NOT wired
 * into package.json.
 * Leads: (1) attendance beside reschedule/portal/other intents
 * combined locally; (2) parity-op update_group_full bare
 * «أسبوع ب» grounding; (3) pending-move intervening turn.
 * Found: «حضر النهاردة وأجل حصته الجاية» rescheduled TODAY's
 * attended lesson (validator then dropped it as a same-lesson
 * conflict — half-executed); attendance+complete/archive/
 * delete/exempt/todo silently dropped the second half; late
 * head («اتأخرت…وأجل») dropped the attendance; noun clauses
 * «سجل غياب X وحضور Y» inverted X to present and dropped Y;
 * «غيابها وحضوره» marked the wrong student absent; two-student
 * «اعملهم رابط بوابة» dropped the portal half; model
 * update_group_full on bare «أسبوع ب» accepted ANY group (and
 * with no history at all), explicit «أسبوع ب» was overridden
 * by the anchor parity, update_student_full bare answer died;
 * a question between the move card and «اعمله حصة» lost the
 * move and booked the lesson in the OLD group.
 */
import assert from 'node:assert/strict';
import {
  buildAssistantSnapshot, parseAssistantReply, parseLocalCommand,
} from '../utils/aiAssistant';
import { validateParityAction } from '../utils/boodyParity';

// Friday 2026-12-18 10:00 (same fixture family as rounds 27-31).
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
    { id: 'l0', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-17', time: '21:15', status: 'completed', durationMinutes: 60, sessionNumber: 3, totalSessionsInPackage: 8 },
    { id: 'l5', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-18', time: '09:00', status: 'scheduled', durationMinutes: 60, sessionNumber: 4, totalSessionsInPackage: 8 },
    { id: 'l7', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-17', time: '18:00', status: 'completed', durationMinutes: 60, sessionNumber: 0, totalSessionsInPackage: 4 },
  ],
  payments: [
    { id: 'p1', studentId: 's1', groupId: 'g1', amountDue: 2100, amountPaid: 100, status: 'pending', dueDate: '2026-12-18' },
    { id: 'p2', studentId: 's2', groupId: 'g2', amountDue: 600, amountPaid: 0, status: 'pending', dueDate: '2026-12-18' },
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
const types = (r: any) => (r?.actions || r || []).map((a: any) => a.type).sort();
const histJudy = [
  { role: 'user', text: 'جودي محمود عندها حصة امتى؟' },
  { role: 'assistant', text: 'جودي محمود حصتها الجاية بكرة.' },
];
const histBoth = [...histJudy,
  { role: 'user', text: 'عمر إيهاب دفع كام؟' },
  { role: 'assistant', text: 'عمر إيهاب عليه 600.' }];

// 1) Lead 1: attendance beside reschedule/portal/other — ONE
// card, both halves, validator keeps both; «الجاية» beside
// today's attendance is the NEXT lesson, never today's.
{
  const q1 = 'جودي محمود غابت امبارح وأجل حصتها الجاية لبكرة 9 الصبح';
  assert.deepEqual(types(cmd(q1)), ['reschedule_lesson', 'save_lesson_report']);
  assert.equal(cmd(q1).actions.find((a: any) => a.type === 'reschedule_lesson').lessonId, 'l4',
    'الجاية beside yesterday absence is tomorrow lesson, not today started one');
  assert.equal(cmd(q1).actions.find((a: any) => a.type === 'reschedule_lesson').time, '09:00');
  assert.equal(localCard(q1).length, 2, 'both halves survive validator');
  const q2 = 'عمر إيهاب حضر النهاردة وأجل حصته الجاية لبكرة 9 الصبح';
  assert.equal(cmd(q2).actions.find((a: any) => a.type === 'reschedule_lesson')?.lessonId, 'l2',
    'attended today + أجل الجاية never reschedules the attended lesson');
  assert.equal(localCard(q2).length, 2);
  const q3 = 'أجل حصة عمر إيهاب الجاية لبعد بكرة 9 الصبح وسجل إنه حضر النهاردة';
  assert.equal(cmd(q3).actions.find((a: any) => a.type === 'reschedule_lesson')?.lessonId, 'l2');
  assert.equal(localCard(q3).length, 2);
  const q4 = 'جودي محمود غابت امبارح وغابت النهاردة وأجل حصتها الجاية لبعد بكرة 9 الصبح';
  assert.equal(cmd(q4).actions.length, 3);
  assert.equal(cmd(q4).actions.find((a: any) => a.type === 'reschedule_lesson')?.lessonId, 'l4');
  assert.equal(localCard(q4).length, 3, 'no silent conflict drop');
  // Portal / add-lesson / move / price beside attendance.
  for (const [q, want] of [
    ['جودي محمود غابت امبارح واعملها رابط بوابة', ['portal_link', 'save_lesson_report']],
    ['اعمل رابط بوابة لجودي محمود وسجل إنها غابت امبارح', ['portal_link', 'save_lesson_report']],
    ['جودي محمود غابت امبارح وعطل رابط بوابتها', ['portal_link', 'save_lesson_report']],
    ['جودي محمود حضرت النهاردة واعملها حصة بكرة 9 الصبح', ['add_lesson', 'save_lesson_report']],
    ['جودي محمود غابت امبارح وانقلها لمجموعة عمر إيهاب', ['move_student', 'save_lesson_report']],
    ['جودي محمود غابت امبارح وزود سعر حصتها ل200', ['save_lesson_report', 'update_group']],
    ['هي غابت امبارح وأجل حصتها الجاية لبكرة 9 الصبح', ['reschedule_lesson', 'save_lesson_report']],
    ['جودي محمود غابت امبارح وأجل حصة عمر إيهاب الجاية لبكرة 9 الصبح', ['reschedule_lesson', 'save_lesson_report']],
    ['جودي محمود غابت امبارح وأجل حصتها الجاية لبكرة 9 الصبح واعملها رابط بوابة',
      ['portal_link', 'reschedule_lesson', 'save_lesson_report']],
  ] as any[]) {
    const h = q.startsWith('هي') ? histJudy : [];
    assert.deepEqual(types(cmd(q, h)), want, q);
    assert.equal(localCard(q, h).length, want.length, `validator keeps all: ${q}`);
    assert.ok(!/https?:|token/i.test(cmd(q, h).reply), 'portal link never in chat');
  }
  // Negated second half stays negated; correction binds target.
  assert.deepEqual(types(cmd('جودي محمود غابت امبارح ومتأجلش حصتها الجاية')), ['save_lesson_report']);
  assert.deepEqual(types(cmd('جودي محمود غابت امبارح ومتعملش رابط بوابة ليها')), ['save_lesson_report']);
  const corr = cmd('مش عمر إيهاب اللي غاب امبارح دي جودي محمود وأجل حصتها الجاية لبعد بكرة 9 الصبح');
  assert.deepEqual(corr.actions.find((a: any) => a.type === 'save_lesson_report').attendance, { s1: 'absent' });
  assert.equal(corr.actions.find((a: any) => a.type === 'reschedule_lesson').lessonId, 'l4');
}
console.log('ok attendance beside other intents');

// 2) Attendance beside complete/archive/delete/exempt/todo/late
// head/noun clauses/plural portal — never a silent half-drop.
{
  for (const q of [
    'جودي محمود حضرت النهاردة وخلص حصتها',
    'خلص حصة جودي محمود النهاردة وسجل إنها حضرت',
    'جودي محمود غابت امبارح وكمل حصتها النهاردة',
    'جودي محمود غابت امبارح وانهي حصتها النهاردة',
  ]) {
    assert.deepEqual(types(cmd(q)), ['complete_lesson', 'save_lesson_report'], q);
    assert.equal(localCard(q).length, 2, `complete companion survives validator: ${q}`);
  }
  // Archive/delete/exempt/todo halves the local card cannot own
  // beside attendance go to the model whole (null), never card
  // the attendance alone.
  for (const q of [
    'جودي محمود غابت امبارح وارشفها',
    'جودي محمود غابت امبارح وامسحها',
    'جودي محمود غابت امبارح واعفيها من حصة النهاردة',
    'جودي محمود غابت امبارح وحطلي تذكير أكلم مامتها بكرة',
  ]) assert.equal(cmd(q), null, `whole message to model: ${q}`);
  // Late head beside reschedule keeps the late mark.
  const late = cmd('جودي محمود اتأخرت النهاردة وأجل حصتها الجاية لبعد بكرة 9 الصبح');
  assert.deepEqual(types(late), ['reschedule_lesson', 'save_lesson_report']);
  assert.deepEqual(late.actions.find((a: any) => a.type === 'save_lesson_report').attendance, { s1: 'late' });
  assert.equal(late.actions.find((a: any) => a.type === 'reschedule_lesson').lessonId, 'l4');
  assert.equal(localCard('جودي محمود اتأخرت النهاردة وأجل حصتها الجاية لبعد بكرة 9 الصبح').length, 2);
  // Noun clauses: غياب X وحضور Y — each noun binds its student.
  const noun = cmd('سجل غياب جودي محمود امبارح وحضور عمر إيهاب النهاردة');
  assert.deepEqual(noun.actions.map((a: any) => [a.lessonId, a.attendance]).sort(),
    [['l0', { s1: 'absent' }], ['l3', { s2: 'present' }]]);
  const noun2 = cmd('سجل حضور عمر إيهاب النهاردة وغياب جودي محمود امبارح وأجل حصة عمر إيهاب الجاية لبعد بكرة 9 الصبح');
  assert.equal(noun2.actions.length, 3, JSON.stringify(noun2));
  assert.equal(localCard('سجل حضور عمر إيهاب النهاردة وغياب جودي محمود امبارح وأجل حصة عمر إيهاب الجاية لبعد بكرة 9 الصبح').length, 3);
  // Pronoun nouns: غيابها (Judy) وحضوره (Omar).
  const pron = cmd('سجل غيابها امبارح وحضوره النهاردة', histBoth);
  assert.deepEqual(pron.actions.map((a: any) => [a.lessonId, a.attendance]).sort(),
    [['l0', { s1: 'absent' }], ['l3', { s2: 'present' }]], JSON.stringify(pron));
  // Two-student plural portal beside plural attendance.
  const plural = cmd('جودي محمود وعمر إيهاب غابوا امبارح واعملهم رابط بوابة');
  assert.deepEqual(types(plural),
    ['portal_link', 'portal_link', 'save_lesson_report', 'save_lesson_report'], JSON.stringify(plural));
  assert.equal(localCard('جودي محمود وعمر إيهاب غابوا امبارح واعملهم رابط بوابة').length, 4);
}
console.log('ok attendance halves never dropped');

// 3) Lead 2: parity-op grounding — bare «أسبوع ب»/«ب» binds
// ONLY the group/student of the prior recurrence request + ask;
// explicit parity beats the anchor; named requests still pass.
{
  const histAsk = [
    { role: 'user', text: 'خلي مجموعة جودي محمود كل أسبوعين' },
    { role: 'assistant', text: 'مجموعة Judy Mahmoud مفيش حصة جاية متسجلة أثبت عليها الأسبوع — تبقى أسبوع أ ولا أسبوع ب؟ قولي وأنا أجهز كارت التأكيد.' },
  ];
  const ugf = (gid: string, rec = 'biweekly_b') =>
    [{ type: 'app_command', op: 'update_group_full', groupId: gid, scheduleRecurrence: rec }];
  assert.equal(model('أسبوع ب', ugf('g1'), histAsk).length, 1, 'right group bare answer');
  assert.equal(model('أسبوع ب', ugf('g2'), histAsk).length, 0, 'WRONG group bare answer stripped');
  assert.equal(model('ب', ugf('g1'), histAsk).length, 1, 'bare ب right group');
  assert.equal(model('ب', ugf('g2'), histAsk).length, 0, 'bare ب wrong group');
  assert.equal(model('أسبوع ب', ugf('g1')).length, 0, 'no history: group invented, stripped');
  assert.equal(model('أسبوع أ', ugf('g1', 'biweekly_b'), histAsk).length, 0, 'said أ, model ب stripped');
  assert.equal(model('خلي مجموعة جودي محمود كل أسبوعين أسبوع ب', ugf('g1')).length, 1, 'named explicit');
  assert.equal(model('خلي مجموعة جودي محمود كل أسبوعين أسبوع ب', ugf('g2')).length, 0, 'named wrong group');
  // Explicit parity beats anchor parity (anchor 2026-12-26 is أ).
  const snapA = { ...snap, upcomingLessons: [{ id: 'x', groupId: 'g1', group: 'Judy Mahmoud', date: '2026-12-26', time: '20:00', status: 'scheduled' }] };
  assert.ok(validateParityAction({ type: 'app_command', op: 'update_group_full', groupId: 'g1', scheduleRecurrence: 'biweekly_b' },
    snapA, 'خلي مجموعة جودي محمود كل أسبوعين أسبوع ب'), 'explicit ب survives أ anchor');
  assert.equal(validateParityAction({ type: 'app_command', op: 'update_group_full', groupId: 'g1', scheduleRecurrence: 'biweekly_a' },
    snapA, 'خلي مجموعة جودي محمود كل أسبوعين أسبوع ب'), null, 'anchor flip stripped');
  // Student-level bare answer via parity op.
  const histAlone = [
    { role: 'user', text: 'خلي عمر إيهاب لوحده كل أسبوعين' },
    { role: 'assistant', text: 'عمر إيهاب مفيش حصة جاية متسجلة أثبت عليها الأسبوع — يبقى أسبوع أ ولا أسبوع ب؟ قولي وأنا أجهز كارت التأكيد.' },
  ];
  const usf = (sid: string) =>
    [{ type: 'app_command', op: 'update_student_full', studentId: sid, scheduleRecurrence: 'biweekly_b' }];
  assert.equal(model('أسبوع ب', usf('s2'), histAlone).length, 1, 'student bare answer right student');
  assert.equal(model('أسبوع ب', usf('s1'), histAlone).length, 0, 'student bare answer wrong student');
  assert.equal(model('ب', usf('s2'), histAlone).length, 1, 'student bare ب');
  assert.equal(model('أسبوع ب', usf('s2')).length, 0, 'student no history stripped');
}
console.log('ok parity-op grounding');

// 4) Lead 3: pending move + intervening turn — a question does
// not kill the waiting move card; a new dangerous card, a
// cancel-card, or a confirm does (never resurrect).
{
  const moveHist = [
    { role: 'user', text: 'انقل عمر إيهاب لمجموعة جودي محمود' },
    { role: 'assistant', text: 'تمام، راجع كارت التأكيد:' },
  ];
  const afterQ = [...moveHist,
    { role: 'user', text: 'حصته الجاية امتى؟' },
    { role: 'assistant', text: 'عمر إيهاب حصته الجاية بكرة 18:00.' }];
  const r = cmd('اعمله حصة بكرة 9 الصبح', afterQ);
  assert.deepEqual(types(r), ['add_lesson', 'move_student'], JSON.stringify(r));
  assert.equal(r.actions.find((a: any) => a.type === 'add_lesson').groupId, 'g1', 'lesson in NEW group');
  assert.equal(r.actions.find((a: any) => a.type === 'add_lesson').time, '09:00');
  assert.ok(/لسه ما اتأكدش/.test(r.reply), 'unconfirmed move said out loud');
  assert.equal(localCard('اعمله حصة بكرة 9 الصبح', afterQ).length, 2, 'validator keeps both');
  // Two intervening questions; other-student question + named عمر.
  const after2Q = [...afterQ,
    { role: 'user', text: 'جودي محمود دفعت كام؟' },
    { role: 'assistant', text: 'جودي محمود عليها 2000.' }];
  assert.deepEqual(types(cmd('اعمل حصة لعمر إيهاب بكرة 9 الصبح', after2Q)),
    ['add_lesson', 'move_student']);
  // Model path after intervening question: move+lesson grounded.
  assert.equal(model('اعمله حصة بكرة 9 الصبح', [
    { type: 'move_student', studentId: 's2', groupId: 'g1' },
    { type: 'add_lesson', groupId: 'g1', date: '2026-12-19', time: '09:00' },
  ], afterQ).length, 2);
  // Intervening SAFE command (navigate executes immediately,
  // card stays waiting in the view) keeps the move too.
  const afterSafe = [...moveHist,
    { role: 'user', text: 'افتح ملف عمر إيهاب' },
    { role: 'assistant', text: 'فتحت ملف عمر إيهاب.' }];
  assert.deepEqual(types(cmd('اعمله حصة بكرة 9 الصبح', afterSafe)),
    ['add_lesson', 'move_student']);
  // Intervening dangerous card replaces the move — no resurrect.
  const afterDanger = [...moveHist,
    { role: 'user', text: 'الغي حصة جودي محمود بتاعة بكرة' },
    { role: 'assistant', text: 'تمام، راجع كارت التأكيد:' }];
  assert.deepEqual(types(cmd('اعمله حصة بكرة 9 الصبح', afterDanger)), ['add_lesson']);
  assert.equal(cmd('اعمله حصة بكرة 9 الصبح', afterDanger)
    .actions.find((a: any) => a.type === 'add_lesson').groupId, 'g2', 'old group, move gone');
  // Intervening cancel-card / confirm — no resurrect.
  for (const mid of [
    [{ role: 'user', text: 'الغي الكارت' }, { role: 'assistant', text: 'تمام، لغيت كارت التأكيد ومش هنفذ حاجة.' }],
    [{ role: 'user', text: 'نفذ' }, { role: 'assistant', text: 'تمام، نفذت نقل عمر إيهاب.' }],
  ]) {
    const rr = cmd('اعمله حصة بكرة 9 الصبح', [...moveHist, ...mid]);
    assert.ok(!(rr?.actions || []).some((a: any) => a.type === 'move_student'),
      `no resurrect after ${mid[0].text}`);
  }
}
console.log('ok pending move intervening turn');
console.log('review23Round32BoodyPortal20261221: all assertions passed');
