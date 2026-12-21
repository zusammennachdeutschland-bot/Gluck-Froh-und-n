import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PARITY_OPS, validateParityAction, parityLabel, executeParityAction, isDangerousBoodyAction } from '../utils/boodyParity';
import { buildAssistantSnapshot, parseAssistantReply, buildAssistantPrompt, ALL_ACTION_TYPES } from '../utils/aiAssistant';

/** Boody full parity (Abdo 2026-12-20: «أنا عايزه يتعامل في البرنامج
 * كأنه أنا»): app_command ops cover what the 75 named actions did
 * not, behind the same confirmation card + Zod + semantic gate. */
assert.ok(PARITY_OPS.length >= 55, `parity ops catalog (${PARITY_OPS.length})`);
assert.ok((ALL_ACTION_TYPES as readonly string[]).includes('app_command'));

const snap = buildAssistantSnapshot({
  students: [{ id: 's1', name: 'Karma Amir', groupId: 'g1' }, { id: 's2', name: 'Judy Hossam', groupId: 'g1' }],
  groups: [{ id: 'g1', name: 'Karma Group', scheduleDays: ['Thursday'], scheduleTime: '21:00' }],
  lessons: [{ id: 'l1', groupId: 'g1', groupName: 'Karma Group', date: '2099-01-07', time: '21:00', status: 'scheduled', amountDue: 150 }],
  payments: [{ id: 'p1', studentId: 's1', studentName: 'Karma Amir', groupName: 'Karma Group', amountDue: 600, amountPaid: 600, status: 'paid', paidDate: '2026-12-01' }],
  dueCycles: [{ studentId: 's1', studentName: 'Karma Amir', groupName: 'Karma Group', amountDue: 600, status: 'due' }],
  homeworkAssignments: [{ id: 'h1', title: 'Wohnen', groupName: 'Karma Group', dueDate: '2099-01-10' }],
  lernstudioSets: [{ id: 'set1', title: 'Wohnen', level: 'A1', items: [] }],
  financeAccounts: [{ id: 'a1', name: 'Cash', currentBalance: 100 }],
  financeCategories: [{ id: 'c1', name: 'Food', type: 'expense' }],
  financeTransactions: [{ id: 't1', type: 'expense', amount: 50, date: '2026-12-01' }],
  financeRecurring: [{ id: 'r1', name: 'Rent', amount: 1000 }],
  financeInstallments: [{ id: 'i1', name: 'Phone', installmentAmount: 500, status: 'active' }],
  financeNotifications: [{ id: 'fn1', title: 'Due', read: false }],
  inspirationMessages: [{ id: 'im1', text: 'Keep going' }],
  hodComplaints: [{ id: 'hc1', studentNameAr: 'طالب', reason: 'سبب' }],
  hodActionPlans: [{ id: 'hp1', studentNameAr: 'طالب', status: 'ACTIVE' }],
  hodVisits: [{ id: 'hv1', teacherName: 'مدرس', className: '5A', visitedDate: '2026-12-01' }],
  hodStudents: [{ id: 'hs1', nameAr: 'طالب', gradeClass: '5A' }],
  recentlyDeleted: { students: [{ id: 'ds1', name: 'Old' }] },
  profile: { displayName: 'Abdo' },
}, new Date('2026-12-20T12:00:00'));

assert.equal(snap.homework[0].id, 'h1', 'homework ids in snapshot');
assert.equal(snap.paymentRecords[0].id, 'p1');
assert.equal(snap.dueCyclesDetail[0].studentId, 's1');
assert.equal(snap.hodRecords.complaints[0].id, 'hc1');

const ok = (a: any, q = 'نفذ') => validateParityAction({ type: 'app_command', label: 'x', ...a }, snap, q);
assert.ok(ok({ op: 'create_homework', groupId: 'g1', setId: 'set1', dueDate: '2099-01-10' }));
assert.equal(ok({ op: 'create_homework', groupId: 'g1', setId: 'nope' }), null, 'invented set refused');
assert.equal(ok({ op: 'create_homework', setId: 'set1' }), null, 'homework needs a target');
assert.ok(ok({ op: 'extend_homework', assignmentId: 'h1', newDueDate: '2099-01-15' }));
assert.ok(ok({ op: 'bulk_move_students', studentIds: ['s1', 's2'], groupId: 'g1' }));
assert.equal(ok({ op: 'bulk_delete_students', studentIds: ['s1', 'ghost'] }), null, 'ghost student refused');
assert.ok(ok({ op: 'permanent_delete', itemType: 'student', itemId: 'ds1' }));
assert.equal(ok({ op: 'permanent_delete', itemType: 'student', itemId: 's1' }), null, 'live student not permanent-deletable');
assert.ok(ok({ op: 'cycle_payment', cycleOp: 'paid', studentId: 's1', amount: 600 }, 'سجل دفع دورة كارما 600'));
assert.equal(ok({ op: 'cycle_payment', cycleOp: 'paid', studentId: 's1', amount: 999 }, 'سجل دفع دورة كارما 600'), null, 'invented amount refused');
assert.equal(ok({ op: 'cycle_payment', cycleOp: 'paid', studentId: 's2' }), null, 'no due cycle refused');
assert.ok(ok({ op: 'hod_add_complaint', name: 'طالب', reason: 'تأخير' }));
assert.ok(ok({ op: 'hod_update_visit', visitId: 'hv1', notes: 'ملاحظة' }));
assert.equal(ok({ op: 'hod_delete_student', hodStudentId: 'ghost' }), null);
assert.ok(ok({ op: 'set_worship_settings', adhanEnabled: false, beforePrayerMinutes: 15 }));
assert.equal(ok({ op: 'set_worship_settings', beforePrayerMinutes: 7 }), null, 'off-list minutes refused');
assert.ok(ok({ op: 'set_bottom_nav', order: ['home', 'students'], count: 6 }));
assert.equal(ok({ op: 'set_bottom_nav', order: ['home', 'bogus'] }), null);
assert.ok(ok({ op: 'update_profile', monthlyIncomeGoal: 20000 }, 'خلي هدف دخلي الشهري 20000'));
assert.equal(ok({ op: 'update_profile', monthlyIncomeGoal: 20000 }, 'غير ملفي'), null, 'invented goal refused');
assert.equal(ok({ op: 'clear_all_data' }), null, 'clear-all-data never a Boody op');
assert.match(parityLabel({ op: 'clear_trash' }, snap), /مش هيرجعوا/, 'trash label names consequence');
assert.match(parityLabel({ op: 'promote_students' }, snap), /2 طالب/);

// Through the full parse pipeline (Zod + semantic + label from data).
const parsed = parseAssistantReply(JSON.stringify({ reply: 'تمام', actions: [
  { type: 'app_command', op: 'create_homework', groupId: 'g1', setId: 'set1', dueDate: '2099-01-10', label: 'واجب', token: 'secret' },
  { type: 'app_command', op: 'delete_everything', label: 'x' },
] }), snap, 'اعمل واجب أونلاين لمجموعة كارما');
assert.equal(parsed.actions?.length, 1, 'only the valid parity action survives');
assert.ok(!(parsed.actions![0] as any).token, 'unknown fields stripped');
assert.match(String(parsed.actions![0].label), /واجب أونلاين/);

const prompt = buildAssistantPrompt('اعمل واجب أونلاين', snap, [], []);
assert.ok(prompt.includes('app_command') && prompt.includes('create_homework'), 'catalog in prompt');
assert.ok(prompt.includes('مسح كل البيانات'), 'exclusions stated honestly');

// Execute dispatch against a fake app.
const calls: any[] = [];
const fakeApp: any = {
  students: [{ id: 's1', name: 'Karma Amir', groupId: 'g1', status: 'active' }], groups: [{ id: 'g1', name: 'Karma', status: 'active' }], lessons: [], payments: [], // round-2: bulk_move executor prechecks live group/students
  moveStudentsBulk: (ids: string[], g: string) => { calls.push(['move', ids, g]); return true; },
  setHodComplaints: (fn: any) => { calls.push(['complaints', fn([])]); },
  updateProfile: (u: any) => calls.push(['profile', u]),
  profile: { displayName: 'Abdo' },
};
const notes: string[] = [];
await executeParityAction({ op: 'bulk_move_students', studentIds: ['s1'], groupId: 'g1' }, fakeApp, async () => ({ ok: true }), notes, '2026-12-20');
await executeParityAction({ op: 'hod_add_complaint', name: 'طالب', reason: 'تأخير' }, fakeApp, async () => ({ ok: true }), notes, '2026-12-20');
await executeParityAction({ op: 'create_homework', groupId: 'g1', setId: 'set1' }, fakeApp,
  async (type: string, payload: any) => { calls.push(['teacher', type, payload]); return { ok: true, message: 'اتعمل الواجب' }; }, notes, '2026-12-20');
assert.deepEqual(calls[0], ['move', ['s1'], 'g1']);
assert.equal(calls.find((c: any) => c[0] === 'complaints')[1][0].studentNameAr, 'طالب');
assert.ok(calls.some((c: any) => c[0] === 'profile' && c[1].schoolSettings?.complaints?.length === 1), 'complaint mirrored to schoolSettings');
assert.equal(calls.find((c: any) => c[0] === 'teacher')[1], 'create_homework');
assert.ok(notes.includes('اتعمل الواجب'));

// Everything-extension ops (worship tracker/settings/integrations).
assert.ok(PARITY_OPS.length >= 80, 'parity covers 80+ ops');
assert.ok(ok({ op: 'worship_mark', item: 'fajr', state: 'on' }));
assert.equal(ok({ op: 'worship_mark', item: 'sunrise' }), null, 'sunrise not markable');
assert.equal(ok({ op: 'worship_mark', item: 'azkar_morning', state: 'late' }), null, 'late only prayers');
assert.equal(ok({ op: 'worship_mark', item: 'fajr', date: '2099-01-01' }), null, 'future worship refused');
assert.ok(ok({ op: 'tasbih', tasbihOp: 'tap', count: 33 }));
assert.equal(ok({ op: 'tasbih', tasbihOp: 'target', target: 50 }), null);
assert.ok(ok({ op: 'set_school_settings', schoolName: 'Al Alsun' }));
assert.ok(ok({ op: 'set_parent_template', templateKey: 'payment', text: 'تذكير' }));
assert.equal(ok({ op: 'set_parent_template', templateKey: 'bogus', text: 'x' }), null);
assert.ok(ok({ op: 'set_payment_destination', field: 'vodafone', value: '01012345678' }, 'خلي فودافون كاش 01012345678'));
assert.equal(ok({ op: 'set_payment_destination', field: 'vodafone', value: '01099999999' }, 'غير وسيلة الدفع'), null, 'invented destination refused');
assert.ok(ok({ op: 'set_zapfast', enabled: true }));
assert.ok(ok({ op: 'set_mirror_provider', provider: 'youtube' }));
assert.equal(ok({ op: 'sync_op', syncOp: 'unpair', peerId: 'ghost' }), null, 'ghost peer refused');
assert.ok(ok({ op: 'update_op', updateOp: 'wifi_only', enabled: true }));
assert.ok(ok({ op: 'cancel_scheduled_notifications' }));
assert.ok(ok({ op: 'set_notification_settings', category: 'paymentDue', categoryEnabled: false }));
assert.equal(ok({ op: 'set_notification_settings', alarmTone: 'bogus' }), null);
assert.ok(ok({ op: 'set_worship_settings', cityId: 'cairo', azkarStartHour: 5 }));
assert.ok(ok({ op: 'update_lesson_grades', lessonId: 'l1', studentId: 's1', dictation: 9 }, 'إملاء كارما 9'));
assert.equal(ok({ op: 'update_lesson_grades', lessonId: 'l1', studentId: 's1', dictation: 9 }, 'حط درجة'), null, 'invented grade refused');
assert.ok(ok({ op: 'adjust_finance_balance', accountId: 'a1', amount: 5000 }, 'اضبط الرصيد على 5000'));
assert.match(parityLabel({ op: 'set_payment_destination', field: 'bank' }, snap), /راجع الرقم/);
const prompt2 = buildAssistantPrompt('علم الفجر', snap, [], []);
assert.ok(prompt2.includes('worship_mark') && prompt2.includes('set_payment_destination'), 'extension catalog in prompt');

assert.equal(isDangerousBoodyAction({ type: 'app_command', op: 'worship_mark' }), false, 'safe executes directly');
assert.equal(isDangerousBoodyAction({ type: 'set_appearance' }), false);
assert.equal(isDangerousBoodyAction({ type: 'app_command', op: 'set_payment_destination' }), true, 'destination needs card');
assert.equal(isDangerousBoodyAction({ type: 'app_command', op: 'bulk_delete_students' }), true);
assert.equal(isDangerousBoodyAction({ type: 'record_payment' }), true, 'money needs card');
assert.equal(isDangerousBoodyAction({ type: 'app_command', op: 'sync_op', syncOp: 'unpair' }), true);
assert.equal(isDangerousBoodyAction({ type: 'app_command', op: 'sync_op', syncOp: 'force' }), false);
assert.equal(isDangerousBoodyAction({ type: 'mystery' }), true, 'unknown fails closed');

const view = readFileSync('src/components/AiAssistantView.tsx', 'utf8');
assert.ok(view.includes('executeParityAction(a,app,teacherCmd'), 'view executes parity actions');
assert.ok(view.includes('isDangerousBoodyAction'), 'confirmation only dangerous wired');
console.log('boody parity ok');
