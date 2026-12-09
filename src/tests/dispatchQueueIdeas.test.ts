import assert from 'node:assert/strict';
import { getDuePaymentReminders } from '../utils/paymentUtils.js';
import {
  buildPaymentReminderMessage,
  recordPaymentReminderSent,
  getPaymentRemindersSentForDate,
  isPaymentReminderSent,
  isStudentReportDispatched
} from '../utils/whatsappQueueUtils.js';
import { Lesson, Student, TeacherProfile, Group, PaymentRecord } from '../types/index.js';

// Polyfill localStorage in node test environment
if (typeof localStorage === 'undefined') {
  const store: Record<string, string> = {};
  (globalThis as any).localStorage = {
    getItem: (key: string) => store[key] || null,
    setItem: (key: string, val: string) => { store[key] = val; },
    removeItem: (key: string) => { delete store[key]; }
  };
}

console.log('--- Running Dispatch Queue Ideas (A5 Payment Reminders) Unit Tests ---');

const mockProfile = {
  displayName: 'أحمد سعيد',
  currency: 'EGP',
  email: 'teacher@example.com'
} as unknown as TeacherProfile;

// Package group: 4-session cycle, 1200 EGP per cycle
const mockGroupPkg = {
  id: 'grp_pkg',
  name: 'Freitag um 3 Uhr',
  grade: 'Grade 10',
  type: 'offline',
  sessionCount: 4,
  monthlyPackagePrice: 1200,
  paymentCycle: 'monthly'
} as unknown as Group;

// Group with NO usable price — pricing helper invents 2400, which must
// never be messaged to a parent as if it were real.
const mockGroupNoPrice = {
  id: 'grp_noprice',
  name: 'No Price Group',
  grade: 'Grade 10',
  type: 'offline',
  sessionCount: 4,
  paymentCycle: 'monthly'
} as unknown as Group;

const mockStudentDue: Student = {
  id: 'st_due',
  name: 'أحمد',
  groupId: 'grp_pkg',
  grade: 'Grade 10',
  parentName: 'محمد علي',
  parentPhone: '01012345678',
  studentPhone: '01111111111',
  joinedDate: '2026-09-01',
  documents: []
};

const mockStudentPaid: Student = {
  id: 'st_paid',
  name: 'سارة',
  groupId: 'grp_pkg',
  grade: 'Grade 10',
  parentName: 'خالد عبد الله',
  parentPhone: '01198765432',
  studentPhone: '02222222222',
  joinedDate: '2026-09-01',
  documents: []
};

// 1-on-1 student, 4-lesson plan at 300 EGP per lesson
const mockStudentPartial: Student = {
  id: 'st_partial',
  name: 'عمر',
  groupId: '',
  grade: 'Grade 10',
  parentName: 'حسن محمود',
  parentPhone: '01234567890',
  studentPhone: '03333333333',
  joinedDate: '2026-09-01',
  documents: [],
  paymentPlan: '4_lessons',
  pricePerLesson: 300
} as unknown as Student;

// 1-on-1 student with only 2 completed lessons (cycle not complete)
const mockStudentMidCycle: Student = {
  id: 'st_mid',
  name: 'ليلى',
  groupId: '',
  grade: 'Grade 10',
  parentName: 'أم ليلى',
  parentPhone: '01555555555',
  studentPhone: '04444444444',
  joinedDate: '2026-09-01',
  documents: [],
  paymentPlan: '4_lessons',
  pricePerLesson: 300
} as unknown as Student;

const mockStudentNoPrice: Student = {
  id: 'st_noprice',
  name: 'يوسف',
  groupId: 'grp_noprice',
  grade: 'Grade 10',
  parentName: 'أبو يوسف',
  parentPhone: '01666666666',
  studentPhone: '05555555555',
  joinedDate: '2026-09-01',
  documents: []
};

const groupLesson = (id: string, groupId: string, date: string, sessionNumber: number): Lesson => ({
  id,
  title: `حصة ${groupId}`,
  groupId,
  date,
  time: '15:00',
  duration: 60,
  type: 'offline',
  status: 'completed',
  sessionNumber,
  totalSessionsInPackage: 4
} as unknown as Lesson);

const privateLesson = (id: string, studentId: string, date: string, sessionNumber: number): Lesson => ({
  id,
  title: 'حصة خاصة',
  studentId,
  date,
  time: '17:00',
  duration: 60,
  type: 'offline',
  status: 'completed',
  sessionNumber,
  totalSessionsInPackage: 4
} as unknown as Lesson);

// 4 completed group lessons (shared by st_due + st_paid in grp_pkg).
// st_due carries an EXPLICIT unpaid entry per lesson: offline lessons with
// no entry are auto-paid everywhere (bada63), so a bare offline fixture
// would correctly produce no reminder. Explicit pending = genuinely unpaid.
const pkgLessons = [
  groupLesson('les_pkg_1', 'grp_pkg', '2026-11-06', 1),
  groupLesson('les_pkg_2', 'grp_pkg', '2026-11-13', 2),
  groupLesson('les_pkg_3', 'grp_pkg', '2026-11-20', 3),
  groupLesson('les_pkg_4', 'grp_pkg', '2026-11-27', 4)
].map(lesson => ({
  ...lesson,
  studentPayments: { st_due: { status: 'pending', amount: 0 } }
} as unknown as Lesson));

// 4 completed group lessons for the no-price group
const noPriceLessons = [
  groupLesson('les_np_1', 'grp_noprice', '2026-11-06', 1),
  groupLesson('les_np_2', 'grp_noprice', '2026-11-13', 2),
  groupLesson('les_np_3', 'grp_noprice', '2026-11-20', 3),
  groupLesson('les_np_4', 'grp_noprice', '2026-11-27', 4)
];

// 4 completed 1-on-1 lessons for the partial payer (explicit unpaid entry,
// same offline auto-paid reason as pkgLessons above)
const partialLessons = [
  privateLesson('les_part_1', 'st_partial', '2026-11-03', 1),
  privateLesson('les_part_2', 'st_partial', '2026-11-10', 2),
  privateLesson('les_part_3', 'st_partial', '2026-11-17', 3),
  privateLesson('les_part_4', 'st_partial', '2026-11-24', 4)
].map(lesson => ({
  ...lesson,
  studentPayments: { st_partial: { status: 'pending', amount: 0 } }
} as unknown as Lesson));

// 2 completed 1-on-1 lessons for the mid-cycle student (explicit unpaid, so
// the not-listed assertion proves the incomplete cycle, not auto-paid)
const midLessons = [
  privateLesson('les_mid_1', 'st_mid', '2026-11-03', 1),
  privateLesson('les_mid_2', 'st_mid', '2026-11-10', 2)
].map(lesson => ({
  ...lesson,
  studentPayments: { st_mid: { status: 'pending', amount: 0 } }
} as unknown as Lesson));

const allLessons = [...pkgLessons, ...noPriceLessons, ...partialLessons, ...midLessons];

const allStudents = [mockStudentDue, mockStudentPaid, mockStudentPartial, mockStudentMidCycle, mockStudentNoPrice];
const allGroups = [mockGroupPkg, mockGroupNoPrice];

// st_paid: whole 4-lesson cycle paid in one record
const paidRecord = {
  id: 'pay_paid_1',
  studentId: 'st_paid',
  studentName: 'سارة',
  groupId: 'grp_pkg',
  groupName: 'Freitag um 3 Uhr',
  lessonIds: ['les_pkg_1', 'les_pkg_2', 'les_pkg_3', 'les_pkg_4'],
  bundleSize: 4,
  amountDue: 1200,
  amountPaid: 1200,
  dueDate: '2026-11-27',
  status: 'paid'
} as unknown as PaymentRecord;

// st_partial: open record, 400 of 1200 already paid -> 800 still due
const partialRecord = {
  id: 'pay_partial_1',
  studentId: 'st_partial',
  studentName: 'عمر',
  groupId: '',
  groupName: '',
  lessonIds: ['les_part_1', 'les_part_2', 'les_part_3', 'les_part_4'],
  bundleSize: 4,
  amountDue: 1200,
  amountPaid: 400,
  dueDate: '2026-11-24',
  status: 'due'
} as unknown as PaymentRecord;

const allPayments = [paidRecord, partialRecord];

// Test 1: Due list — full-cycle unpaid student is listed with the package price
const reminders = getDuePaymentReminders(allStudents, allGroups, allLessons, allPayments);
const dueReminder = reminders.find(r => r.studentId === 'st_due');
assert.ok(dueReminder, 'Unpaid full-cycle student should have a payment reminder');
assert.equal(dueReminder!.amountDue, 1200, 'Reminder amount should be the 1200 EGP package price');
assert.equal(dueReminder!.cycleLength, 4, 'Reminder should carry the 4-session cycle length');
assert.equal(dueReminder!.groupName, 'Freitag um 3 Uhr', 'Reminder should carry the group name');
assert.equal(dueReminder!.status, 'due', 'Unpaid cycle with no open record should be status due');

// Test 2: Fully paid cycle is NOT listed
assert.equal(
  reminders.find(r => r.studentId === 'st_paid'),
  undefined,
  'A student whose whole cycle is paid must not get a payment reminder'
);

// Test 3: Partial payment lists the NET remaining amount (1200 - 400 = 800)
const partialReminder = reminders.find(r => r.studentId === 'st_partial');
assert.ok(partialReminder, 'Partially paid cycle should still have a reminder');
assert.equal(partialReminder!.amountDue, 800, 'Reminder amount should be the net remaining 800 EGP after the partial payment');

// Test 4: Mid-cycle student (only 2 of 4 lessons done) is NOT listed
assert.equal(
  reminders.find(r => r.studentId === 'st_mid'),
  undefined,
  'A student who has not finished the cycle must not get a payment reminder'
);

// Test 5: Group with no usable price is NOT listed (invented 2400 must never be messaged)
assert.equal(
  reminders.find(r => r.studentId === 'st_noprice'),
  undefined,
  'A group with no price must not produce a reminder with an invented amount'
);

// Test 6: Every listed reminder has a positive amount
assert.ok(reminders.every(r => r.amountDue > 0), 'All listed reminders must have amountDue > 0');
assert.equal(reminders.length, 2, 'Exactly the due + partial students should be listed');

// Test 7: Arabic reminder message — student, group, amount, signature
const arMessage = buildPaymentReminderMessage(dueReminder!, mockProfile, { language: 'ar' });
assert.ok(arMessage.includes('أحمد'), 'Arabic reminder should name the student');
assert.ok(arMessage.includes('Freitag um 3 Uhr'), 'Arabic reminder should name the group');
assert.ok(arMessage.includes('1200'), 'Arabic reminder should include the amount');
assert.ok(arMessage.includes('جنيه'), 'Arabic reminder should include the currency');
assert.ok(arMessage.includes('تذكير'), 'Arabic reminder should say it is a reminder');
assert.ok(arMessage.includes('أ. أحمد سعيد'), 'Arabic reminder should carry the teacher signature');

// Test 8: German reminder message — same facts, German wording
const deMessage = buildPaymentReminderMessage(dueReminder!, mockProfile, { language: 'de' });
assert.ok(deMessage.includes('أحمد'), 'German reminder should still name the student');
assert.ok(deMessage.includes('Freitag um 3 Uhr'), 'German reminder should name the group');
assert.ok(deMessage.includes('1200'), 'German reminder should include the amount');
assert.ok(deMessage.includes('EGP'), 'German reminder should include the currency');
assert.ok(deMessage.includes('fällig'), 'German reminder should say the payment is due');

// Test 9: Reminder message never changes payment records (pure builder —
// the input cycle object is untouched, and the payment list is unchanged)
const beforeJson = JSON.stringify(allPayments);
buildPaymentReminderMessage(dueReminder!, mockProfile, { language: 'ar' });
buildPaymentReminderMessage(partialReminder!, mockProfile, { language: 'de' });
assert.equal(JSON.stringify(allPayments), beforeJson, 'Building reminder messages must not mutate payment records');

// Test 10: Reminder sent store is separate from the parent-report dispatch store
const reminderDate = '2026-11-30';
assert.equal(isPaymentReminderSent(dueReminder!.id, reminderDate).isSent, false, 'Payment reminder should start unsent');
recordPaymentReminderSent(dueReminder!.id, 'st_due', reminderDate, '12:30 م');
const reminderCheck = isPaymentReminderSent(dueReminder!.id, reminderDate);
assert.equal(reminderCheck.isSent, true, 'Payment reminder should be marked sent after recording');
assert.equal(reminderCheck.time, '12:30 م', 'Payment reminder record should keep the send time');
const reminderMap = getPaymentRemindersSentForDate(reminderDate);
assert.ok(reminderMap[dueReminder!.id], 'Payment reminder date index should contain the cycle id');

// ...but the parent-report store must know nothing about it
const reportCheck = isStudentReportDispatched('st_due', { dateStr: reminderDate });
assert.equal(reportCheck.isSent, false, 'A payment reminder must NOT mark the parent report as sent');

// Test 11: A sent reminder drops out of the due list for that day (same
// filter the modal applies), while the other student's reminder stays
const remindersAfterSend = getDuePaymentReminders(allStudents, allGroups, allLessons, allPayments)
  .filter(r => !getPaymentRemindersSentForDate(reminderDate)[r.id]);
assert.equal(
  remindersAfterSend.find(r => r.studentId === 'st_due'),
  undefined,
  'A reminder sent today should not be listed again today'
);
assert.ok(
  remindersAfterSend.find(r => r.studentId === 'st_partial'),
  'The other student’s reminder should still be listed'
);

console.log('✅ All Dispatch Queue Ideas (A5) Unit Tests Passed Successfully!');
