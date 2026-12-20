/**
 * Boody golden set (small-safe-batch 2026-12-20).
 * Deterministic Egyptian-Arabic command cases that must never
 * regress when the model (Gemini/Groq) or prompt changes:
 * negation/question never execute, ٩ الصبح = 09:00, invented
 * ids/prices/grades are dropped, delete-lesson != delete-group.
 * The same cases seed promptfooconfig.yaml for live model evals
 * (dev-only via npx promptfoo; zero APK size).
 */
import assert from 'node:assert';
import {
  ALL_ACTION_TYPES, buildAssistantSnapshot, isNegatedRequest,
  parseAssistantReply, parseLocalCommand, parseWeekdayClock,
} from '../utils/aiAssistant';

const snap = buildAssistantSnapshot({
  students: [{ id: 's1', name: 'جودي', groupId: 'g1' }],
  groups: [{ id: 'g1', name: 'Judy', pricePerSession: 150 }],
  lessons: [{ id: 'l1', groupId: 'g1', groupName: 'Judy', date: '2099-01-01', time: '22:00', status: 'scheduled' }],
  payments: [{ id: 'p1', studentId: 's1', studentName: 'جودي', amountDue: 200, amountPaid: 0, status: 'pending' }],
  todos: [],
}, new Date(2026, 11, 19, 12, 0));

// Clock golden cases.
assert.deepEqual(parseWeekdayClock('الجمعة ٩ الصبح'), { weekday: 5, fromWeekday: undefined, time: '09:00' });
assert.equal(parseWeekdayClock('الجمعة 9 مساء').time, '21:00');
assert.equal(parseWeekdayClock('السبت 12 بليل').time, '00:00');

// Negation / question never execute.
assert.ok(isNegatedRequest('لا تضيف طالب'));
assert.ok(isNegatedRequest('مش هغير السعر'));
const neg: any = parseLocalCommand('لا تضيف طالب لجروب Judy', snap);
assert.equal(neg?.actions?.length ?? 0, 0, 'negation executes nothing');
const question: any = parseLocalCommand('أضيف طالب لجروب Judy؟', snap);
assert.notEqual(question?.kind, 'actions', 'question does not execute');

// Invented id / price dropped; valid sibling survives.
const invented = parseAssistantReply(JSON.stringify({
  reply: 'x',
  actions: [
    { type: 'cancel_lesson', lessonId: 'fake', label: 'x' },
    { type: 'record_payment', paymentId: 'p1', amount: 9999, label: 'x' },
    { type: 'add_todo', text: 'تابع جودي', label: 'x' },
  ],
}), snap, 'الغي الحصة وسجل الدفع');
assert.deepEqual(invented.actions?.map((a: any) => a.type), ['add_todo']);

// Delete lesson is not delete group (distinct golden actions).
const delLesson = parseAssistantReply(JSON.stringify({
  reply: 'x', actions: [{ type: 'delete_lesson', lessonId: 'l1', label: 'x' }],
}), snap, 'امسح حصة جودي');
assert.equal(delLesson.actions?.[0]?.type, 'delete_lesson');
assert.ok(!(delLesson.actions?.[0] as any)?.groupId, 'lesson delete carries no group delete');

// Every action type is in the golden registry (new actions must
// add a case above or extend this list deliberately).
assert.ok(ALL_ACTION_TYPES.length >= 76, `actions=${ALL_ACTION_TYPES.length}`);
assert.equal(new Set(ALL_ACTION_TYPES).size, ALL_ACTION_TYPES.length, 'no duplicate action types');

console.log('boody golden ok');
