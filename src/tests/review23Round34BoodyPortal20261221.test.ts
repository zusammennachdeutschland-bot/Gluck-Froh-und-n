/**
 * Review23 ROUND34 — Boody. NEW only, deduped vs rounds 1-33.
 * Leads: (1) raw .deleted/.archived variant spellings in
 * TeacherCommandConfirmModal/AiAssistantView (+ owned parity/
 * executors/aiAssistant snapshot): deleted:'false' hid live
 * records, deleted:'true'/isDeleted/status:'محذوف' passed as
 * live, archived:'true'/' Archived ' read active;
 * (2) «اعفي جودي من حصتها الجاية» was model-only (multi dropped
 * the exempt half, negation alternative executed nothing) —
 * local exempt targets the next not-started lesson;
 * (3) «خلص حصة الجاية» silently completed TODAY's started
 * lesson (model card too) — honest ask/refusal naming the
 * next lesson, never a wrong-target completion.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildAssistantSnapshot, parseAssistantReply, parseLocalCommand,
} from '../utils/aiAssistant';

const base: any = {
  students: [
    { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', gender: 'female', grade: 'Grade 5', parentPhone: '01099998888' },
    { id: 's2', name: 'Omar Ehab', nameAr: 'عمر إيهاب', groupId: 'g2', gender: 'male', parentPhone: '01012345678', grade: 'Grade 9' },
  ],
  groups: [
    { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '21:15' }], pricePerSession: 150, sessionCount: 8 },
    { id: 'g2', name: 'Omar Ehab', type: 'online', schedules: [{ day: 'Saturday', time: '18:00' }], pricePerSession: 200, sessionCount: 4 },
  ],
  lessons: [
    { id: 'l0', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-17', time: '21:15', status: 'completed', durationMinutes: 60, sessionNumber: 3, totalSessionsInPackage: 8 },
    { id: 'l5', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-18', time: '09:00', status: 'scheduled', durationMinutes: 60, sessionNumber: 4, totalSessionsInPackage: 8 },
    { id: 'l4', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-19', time: '20:00', status: 'scheduled', durationMinutes: 60, sessionNumber: 5, totalSessionsInPackage: 8 },
    { id: 'l6', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-21', time: '20:00', status: 'scheduled', durationMinutes: 60, sessionNumber: 6, totalSessionsInPackage: 8 },
    { id: 'l2', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-19', time: '18:00', status: 'scheduled', durationMinutes: 60, sessionNumber: 2, totalSessionsInPackage: 4 },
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

// 1) Local exempt: الجاية = next not-started, explicit days keep
// their target, pronoun/correction/weekday bind, bare asks.
{
  for (const [q, lesson, h] of [
    ['اعفي جودي محمود من حصتها الجاية', 'l4', []],
    ['اعفيها من حصتها الجاية', 'l4', histJudy],
    ['اعفي عمر إيهاب من حصته اللي جاية', 'l2', []],
    ['اعفي جودي محمود من حصة بكرة', 'l4', []],
    ['اعفي جودي محمود من حصة النهاردة', 'l5', []],
    ['اعفي جودي محمود من حصة يوم السبت', 'l4', []],
    ['اعفي جودي محمود من تاني حصة جاية', 'l6', []],
    ['اعفي جودي محمود من حصة جاية', 'l4', []],
    ['مش جودي محمود، اعفي عمر إيهاب من حصته الجاية', 'l2', []],
    ['اعفي جودي محمود من حصتها الجاية مش عمر إيهاب', 'l4', []],
  ] as any[]) {
    const r = cmd(q, h);
    assert.equal(r?.actions?.[0]?.type, 'exempt_lesson', `${q} => ${JSON.stringify(r)}`);
    assert.equal(r.actions[0].lessonId, lesson, q);
    assert.equal(localCard(q, h).length, 1, `validator keeps: ${q}`);
  }
  // Bare «حصتها» with started-today + future: ask, answer runs it.
  const ask = cmd('اعفي جودي محمود من حصتها');
  assert.equal(ask.actions.length, 0, JSON.stringify(ask));
  assert.ok(/بدأت/.test(ask.reply) && /الجاية/.test(ask.reply), ask.reply);
  const histAsk = [
    { role: 'user', text: 'اعفي جودي محمود من حصتها' },
    { role: 'assistant', text: ask.reply },
  ];
  assert.equal(cmd('الجاية', histAsk).actions[0].lessonId, 'l4');
  assert.equal(cmd('بتاعة النهاردة', histAsk).actions[0].lessonId, 'l5');
  // No next lesson: honest refusal, never today's instead.
  const noNext = JSON.parse(JSON.stringify(base));
  noNext.lessons = noNext.lessons.filter((l: any) => !['l4', 'l6'].includes(l.id));
  const snapNoNext = buildAssistantSnapshot(noNext, new Date(2026, 11, 18, 10, 0));
  const r = cmd('اعفي جودي محمود من حصتها الجاية', [], snapNoNext);
  assert.equal(r?.actions?.length, 0);
  assert.ok(/مفيش حصة جاية/.test(r.reply), r.reply);
  // Model exempt on the started lesson for «الجاية» is stripped.
  assert.equal(model('اعفي جودي محمود من حصتها الجاية',
    [{ type: 'exempt_lesson', lessonId: 'l5', label: 'x' }]).length, 0);
  assert.equal(model('اعفي جودي محمود من حصتها الجاية',
    [{ type: 'exempt_lesson', lessonId: 'l4', label: 'x' }]).length, 1);
}
console.log('ok local exempt next');

// 2) Exempt in multi-intent / attendance / negation — no half
// silently dropped, portal link never in chat.
{
  const portal = cmd('اعفي جودي محمود من حصتها الجاية واعملها رابط بوابة');
  assert.deepEqual(types(portal), ['exempt_lesson', 'portal_link'], JSON.stringify(portal));
  assert.equal(portal.actions.find((a: any) => a.type === 'exempt_lesson').lessonId, 'l4');
  assert.ok(!/https?:|token/i.test(portal.reply));
  assert.equal(localCard('اعفي جودي محمود من حصتها الجاية واعملها رابط بوابة').length, 2);
  const att = cmd('جودي محمود حضرت النهاردة واعفيها من حصتها الجاية');
  assert.deepEqual(types(att), ['exempt_lesson', 'save_lesson_report'], JSON.stringify(att));
  assert.equal(att.actions.find((a: any) => a.type === 'exempt_lesson').lessonId, 'l4');
  assert.equal(att.actions.find((a: any) => a.type === 'save_lesson_report').lessonId, 'l5');
  assert.equal(localCard('جودي محمود حضرت النهاردة واعفيها من حصتها الجاية').length, 2);
  // Same-lesson exempt beside attendance stays model-owned (R32).
  assert.equal(cmd('جودي محمود غابت امبارح واعفيها من حصة النهاردة'), null);
  const neg = cmd('بلاش تلغي حصة جودي محمود اعفيها من حصتها الجاية');
  assert.deepEqual(types(neg), ['exempt_lesson'], JSON.stringify(neg));
  assert.equal(neg.actions[0].lessonId, 'l4');
}
console.log('ok exempt multi/attendance/negation');

// 3) «خلص حصة الجاية»: never completes the started lesson —
// asks (started exists) or refuses naming the next (none).
{
  for (const [q, h] of [
    ['خلص حصة جودي محمود الجاية', []],
    ['كمل حصة جودي محمود الجاية', []],
    ['انهي حصتها الجاية', histJudy],
    ['خلص حصة جودي محمود جاية', []],
  ] as any[]) {
    const r = cmd(q, h);
    assert.equal(r?.actions?.length, 0, `${q} => ${JSON.stringify(r)}`);
    assert.ok(/2026-12-19/.test(r.reply) && /لسه ما بدأتش|ما بدأتش/.test(r.reply), r.reply);
  }
  // Answering «بتاعة النهاردة» completes today's started lesson.
  const ask = cmd('خلص حصة جودي محمود الجاية');
  const histAsk = [
    { role: 'user', text: 'خلص حصة جودي محمود الجاية' },
    { role: 'assistant', text: ask.reply },
  ];
  assert.equal(cmd('بتاعة النهاردة', histAsk).actions[0].lessonId, 'l5');
  assert.equal(cmd('الجاية', histAsk).actions.length, 0, 'الجاية never completes');
  // No started lesson at all: refusal names the next, no card.
  const omar = cmd('خلص حصة عمر إيهاب الجاية');
  assert.equal(omar?.actions?.length, 0, JSON.stringify(omar));
  assert.ok(/2026-12-19/.test(omar.reply), omar.reply);
  // Bare/explicit-today complete still targets the started lesson.
  assert.equal(cmd('خلص حصة جودي محمود').actions[0].lessonId, 'l5');
  assert.equal(cmd('خلص حصة جودي محمود بتاعة النهاردة').actions[0].lessonId, 'l5');
  // Homework companion never rides a wrong-target completion.
  const hw = cmd('خلص حصة جودي محمود الجاية واديلها واجب صفحة 5');
  assert.ok(!(hw?.actions || []).some((a: any) => a.type === 'complete_lesson'),
    JSON.stringify(hw));
  // Model complete on started/future for «الجاية» both stripped;
  // explicit today in its own clause beside أجل الجاية passes.
  assert.equal(model('خلص حصة جودي محمود الجاية',
    [{ type: 'complete_lesson', lessonId: 'l5', label: 'x' }]).length, 0);
  assert.equal(model('خلص حصة جودي محمود الجاية',
    [{ type: 'complete_lesson', lessonId: 'l4', label: 'x' }]).length, 0);
  assert.equal(model('خلص حصة جودي محمود بتاعة النهاردة وأجل حصتها الجاية لبعد بكرة 9 الصبح',
    [{ type: 'complete_lesson', lessonId: 'l5', label: 'x' }]).length, 1);
}
console.log('ok complete الجاية honest');

// 4) Variant deleted/archived spellings in the snapshot and the
// owned raw sites: live 'false' stays, gone variants leave.
{
  const dirty: any = JSON.parse(JSON.stringify(base));
  dirty.students.push(
    { id: 's9', name: 'Ghost True', groupId: 'g1', gender: 'female', deleted: 'true' },
    { id: 's10', name: 'Ghost Flag', groupId: 'g1', gender: 'female', isDeleted: 1 },
    { id: 's11', name: 'Ghost Status', groupId: 'g1', gender: 'female', status: 'محذوف' },
    { id: 's12', name: 'Live False', groupId: 'g1', gender: 'female', deleted: 'false', deletedAt: 'لا' },
    { id: 's13', name: 'Arch Variant', groupId: 'g1', gender: 'female', archived: 'true' },
    { id: 's14', name: 'Arch Status', groupId: 'g1', gender: 'female', status: ' Archived ' },
  );
  dirty.lessons.push(
    { id: 'l9', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-19', time: '10:00', status: 'scheduled', deleted: 'نعم' },
    { id: 'l10', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-20', time: '10:00', status: 'scheduled', deleted: 'false' },
  );
  const ds = buildAssistantSnapshot(dirty, new Date(2026, 11, 18, 10, 0));
  const ids = (ds.students || []).map((s: any) => s.id);
  for (const gone of ['s9', 's10', 's11']) assert.ok(!ids.includes(gone), `${gone} gone`);
  assert.ok(ids.includes('s12'), 'deleted:false stays live');
  assert.equal(ds.students.find((s: any) => s.id === 's12').archived, false);
  assert.equal(ds.students.find((s: any) => s.id === 's13')?.archived, true, "archived:'true'");
  assert.equal(ds.students.find((s: any) => s.id === 's14')?.archived, true, "status:' Archived '");
  const lessonIds = [...(ds.upcomingLessons || []), ...(ds.recentLessons || [])].map((l: any) => l.id);
  assert.ok(!lessonIds.includes('l9'), "lesson deleted:'نعم' gone");
  assert.ok(lessonIds.includes('l10'), "lesson deleted:'false' live");
  // Owned raw sites read the shared predicate, not .deleted.
  for (const f of [
    'src/components/TeacherCommandConfirmModal.tsx',
    'src/components/AiAssistantView.tsx',
    'src/utils/boodyParity.ts',
    'src/services/teacherCommandExecutors.ts',
  ]) {
    const src = readFileSync(f, 'utf8');
    const raw = src.split('\n').filter((ln) =>
      /\.deleted\b/.test(ln) && !/delete copy\.|studentDeleted|isDeletedRecord/.test(ln));
    assert.deepEqual(raw, [], `${f} raw .deleted:\n${raw.join('\n')}`);
  }
}
// 5) Fresh: plural exempt, polite تعفي, مش بتاعة النهاردة,
// اللي بعد الجاية with حصتها, exempt+complete pronoun multi.
{
  const plural = cmd('اعفي جودي محمود وعمر إيهاب من حصتهم الجاية');
  assert.deepEqual(plural.actions.map((a: any) => a.lessonId).sort(), ['l2', 'l4'], JSON.stringify(plural));
  assert.equal(localCard('اعفي جودي محمود وعمر إيهاب من حصتهم الجاية').length, 2);
  assert.equal(cmd('ممكن تعفي جودي محمود من حصتها الجاية؟').actions[0].lessonId, 'l4');
  assert.equal(cmd('اعفي جودي محمود من حصتها الجاية مش بتاعة النهاردة').actions[0].lessonId, 'l4');
  const notNext = cmd('خلص حصة جودي محمود الجاية مش بتاعة النهاردة');
  assert.equal(notNext.actions.length, 0, JSON.stringify(notNext));
  assert.equal(cmd('اعفي جودي محمود من حصتها اللي بعد الجاية').actions[0].lessonId, 'l6');
  const both = cmd('اعفيها من حصتها الجاية وخلص حصة النهاردة', histJudy);
  assert.deepEqual(types(both), ['complete_lesson', 'exempt_lesson'], JSON.stringify(both));
  assert.equal(both.actions.find((a: any) => a.type === 'exempt_lesson').lessonId, 'l4');
  assert.equal(both.actions.find((a: any) => a.type === 'complete_lesson').lessonId, 'l5');
  // Cycle exempt is NOT a lesson exempt.
  assert.ok(!(cmd('اعفي جودي محمود من اللي عليها')?.actions || [])
    .some((a: any) => a.type === 'exempt_lesson'));
}
console.log('ok fresh plural/polite/negated-today');
console.log('ok variant deleted/archived');
console.log('review23Round34BoodyPortal20261221: all assertions passed');
