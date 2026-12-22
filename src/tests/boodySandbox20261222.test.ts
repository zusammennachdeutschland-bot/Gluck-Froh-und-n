/**
 * Boody LIVE sandbox failures 2026-12-22 — regression pins.
 * 1. «حصص النهاردة إيه؟» answered 0 with 2 lessons on home:
 *    home/calendar project standing group schedules, the snapshot
 *    read only stored rows. Projected lessons now merge in.
 * 2. «مين دفع؟» misread as payment-detection/SMS scan: bare form
 *    answers who paid from recorded payments; only explicit
 *    message/transfer wording scans.
 * 3. Quick lesson tomorrow 9:30 + pronoun follow-up: no card.
 *    The view saves the current message before parsing, so history
 *    ended with the question itself and follow-up reconstruction
 *    returned null; pronoun-only («ليها») and ل-prefixed name
 *    answers also completed nothing.
 * 4. Delete command: no card, Gemini unreachable. Projected
 *    lesson was invisible to delete/cancel, and «امسح الحصة دي»
 *    returned null -> model.
 * Unwired (coordinator wires into package.json).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildAssistantSnapshot, parseLocalCommand, localInstantAnswer,
  isPaymentMessagesQuestion,
} from '../utils/aiAssistant';

let n = 0;
const eq = (a: any, b: any, m?: string) => { n++; assert.equal(a, b, m); };
const ok = (a: any, m?: string) => { n++; assert.ok(a, m); };

// Tuesday 2026-12-22 17:32 Cairo. Two groups scheduled today, NO
// stored lesson rows — home shows them via projection only.
const data = {
  students: [
    { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', gender: 'female' },
    { id: 's2', name: 'Omar Ehab', nameAr: 'عمر إيهاب', groupId: 'g2', gender: 'male' },
  ],
  groups: [
    { id: 'g1', name: 'Judy Mahmoud', schedules: [{ day: 'Tuesday', time: '18:00' }] },
    { id: 'g2', name: 'Omar Ehab', schedules: [{ day: 'Tuesday', time: '20:00' }] },
  ],
  lessons: [] as any[],
  projectedLessons: [
    { id: 'l_auto_g1_2026-12-22', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-22', time: '18:00', status: 'scheduled' },
    { id: 'l_auto_g2_2026-12-22', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-22', time: '20:00', status: 'scheduled' },
    { id: 'l_auto_g1_2026-12-29', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-29', time: '18:00', status: 'scheduled' },
  ],
  payments: [
    { id: 'p1', studentId: 's1', studentName: 'جودي محمود', amountDue: 200, amountPaid: 200, status: 'paid' },
    { id: 'p2', studentId: 's2', studentName: 'عمر إيهاب', amountDue: 200, amountPaid: 0, status: 'pending' },
  ],
  todos: [],
};
const snap = buildAssistantSnapshot(data, new Date(2026, 11, 22, 17, 32));

// --- 1. Today counts the projected lessons home shows ---
eq(snap.insights.todayCount, 2, 'todayCount includes projected');
ok(/عندك 2 حصة/.test(localInstantAnswer('حصص النهاردة إيه؟', snap, []) || ''),
  'حصص النهاردة answers 2, not 0');
ok(snap.upcomingLessons.every((l: any) => l.projected), 'projected flag rides snapshot');
// Explicit row wins its slot; cancelled explicit suppresses projection.
const snap2 = buildAssistantSnapshot({
  ...data,
  lessons: [
    { id: 'real1', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-22T00:00:00.000Z', time: '18:00', status: 'scheduled' },
    { id: 'cx1', groupId: 'g2', groupName: 'Omar Ehab', date: '22/12/2026', time: '20:00', status: 'cancelled' },
  ],
}, new Date(2026, 11, 22, 17, 32));
eq(snap2.insights.todayCount, 1, 'explicit wins slot, cancelled suppresses projection, dates normalize');
eq(snap2.upcomingLessons.find((l: any) => l.date === '2026-12-22')?.id, 'real1');

// --- 2. «مين دفع؟» from data, not detection ---
eq(isPaymentMessagesQuestion('مين دفع؟'), false, 'bare مين دفع is data');
eq(isPaymentMessagesQuestion('اقرأ الرسائل وقولي مين دفع'), true, 'explicit رسائل scans');
eq(isPaymentMessagesQuestion('مين دفع ومين مدفعش؟'), false);
eq(parseLocalCommand('مين دفع؟', snap, null, [{ role: 'user', text: 'مين دفع؟' }]), null,
  'local command leaves مين دفع to instant answer');
const whoPaid = localInstantAnswer('مين دفع؟', snap, []) || '';
ok(/جودي محمود 200/.test(whoPaid), `who paid listed: ${whoPaid}`);
ok(/عمر إيهاب 200/.test(whoPaid), 'still owing listed too');

// --- 3. Quick lesson tomorrow 9:30 + pronoun follow-up ---
// View-shaped history: current user message already saved at the end.
const histNamed = [
  { role: 'user', text: 'جودي محمود حصتها إمتى؟' },
  { role: 'assistant', text: 'حصتها الثلاثاء 18:00.' },
];
const acts = (r: any) => (r?.actions || []).map((a: any) => [a.type, a.groupId || a.lessonId, a.date, a.time]);
assert.deepEqual(
  acts(parseLocalCommand('اعمل حصة سريعة ليها بكرة 9 ونص', snap, null,
    [...histNamed, { role: 'user', text: 'اعمل حصة سريعة ليها بكرة 9 ونص' }])),
  [['add_lesson', 'g1', '2026-12-23', '09:30']], 'pronoun quick lesson tomorrow 9:30 cards'); n++;
// Missing-who ask, then pronoun-only / ل-name / bare-name answers,
// each with the answer itself already in history (live shape).
const askHist = [
  ...histNamed,
  { role: 'user', text: 'اعمل حصة سريعة بكرة 9 ونص' },
  { role: 'assistant', text: 'حصة مين بالظبط؟ اكتب اسم الطالب أو الجروب الكامل والوقت.' },
];
for (const answer of ['ليها', 'لجودي محمود', 'جودي محمود']) {
  assert.deepEqual(
    acts(parseLocalCommand(answer, snap, null, [...askHist, { role: 'user', text: answer }])),
    [['add_lesson', 'g1', '2026-12-23', '09:30']], `follow-up «${answer}» completes to card`); n++;
}
// Missing-time ask, then clock answer (live history shape).
const timeHist = [
  { role: 'user', text: 'اعمل حصة لجودي محمود بكرة' },
  { role: 'assistant', text: 'حصة جودي محمود الساعة كام؟' },
  { role: 'user', text: '9 ونص' },
];
assert.deepEqual(acts(parseLocalCommand('9 ونص', snap, null, timeHist)),
  [['add_lesson', 'g1', '2026-12-23', '09:30']], 'clock follow-up completes'); n++;

// --- 4. Delete cards locally, projected lesson included ---
assert.deepEqual(acts(parseLocalCommand('امسح حصة جودي محمود النهاردة', snap)),
  [['delete_lesson', 'l_auto_g1_2026-12-22', undefined, undefined]],
  'delete today projected lesson cards'); n++;
assert.deepEqual(
  acts(parseLocalCommand('امسح الحصة دي', snap, null,
    [...histNamed, { role: 'user', text: 'امسح الحصة دي' }])),
  [['delete_lesson', 'l_auto_g1_2026-12-22', undefined, undefined]],
  'امسح الحصة دي resolves history student lesson'); n++;
const demoAmbiguous: any = parseLocalCommand('امسح الحصة دي', snap, null, []);
eq(demoAmbiguous.actions.length, 0, 'ambiguous demonstrative never guesses');
ok(/تقصد أنهي حصة/.test(demoAmbiguous.reply), 'ambiguous demonstrative asks locally, not model');

// --- View wiring pins: projection in every snapshot build,
// executor materializes projected cancel/delete ---
const view = readFileSync(new URL('../components/AiAssistantView.tsx', import.meta.url), 'utf8');
ok(view.includes('getProjectedLessonsForRange(todayStr'), 'view projects standing lessons');
ok(view.includes('projectedLessons,...extra') || view.includes('projectedLessons,'), 'projection passed to snapshot');
ok((view.match(/buildSnap\(/g) || []).length >= 2, 'ask + revalidation use buildSnap');
ok(view.includes('app.cancelLesson(a.lessonId,undefined,les)'), 'cancel passes lesson snapshot');
ok(view.includes('app.deleteLesson(a.lessonId,les)'), 'delete passes lesson snapshot');
ok(!view.includes('return buildAssistantSnapshot({});}catch{return {today:localDate'),
  'no silent empty-snapshot fallback as first retry');

console.log(`boodySandbox20261222: ${n} assertions passed`);
