import assert from 'node:assert/strict';
import { resolveStudentWhatsAppContact } from '../utils/phoneUtils.js';
import { buildQueueMessageForStudent, isStudentReportDispatched } from '../utils/whatsappQueueUtils.js';
import { Lesson, Student, TeacherProfile, Group } from '../types/index.js';

console.log('--- Running Queue Copy-Only + Without-Number Filter (ideas 12/13) Unit Tests ---');

// The modal's "without number" filter and the send button's disabled state
// both read the same rule, mirrored here: resolve the contact exactly as
// the modal's getQueueStudentContact does (student target prefers the
// student's own phone/username, falling back to the parent; parent target
// reads the parent contact only). A student is "without number" iff
// hasContact is false.
function hasQueueContact(
  st: Student,
  recipientTarget: 'parent' | 'student'
): boolean {
  if (recipientTarget === 'student') {
    const stPhone = (st.studentPhone || (st as unknown as { phone?: string }).phone || '').trim();
    return resolveStudentWhatsAppContact(st, {
      quickStudentPhone: stPhone,
      preferStudent: true,
      targetRecipient: 'student'
    }).hasContact;
  }
  return resolveStudentWhatsAppContact(st).hasContact;
}

const baseStudent: Student = {
  id: 'st_base',
  name: 'محمد خالد',
  groupId: 'grp_1',
  grade: 'Grade 10',
  parentName: 'خالد عبد الله',
  parentPhone: '01012345678',
  studentPhone: '01198765432',
  joinedDate: '2026-09-01',
  documents: []
};

const noNumberStudent: Student = {
  ...baseStudent,
  id: 'st_nonumber',
  name: 'طالب بلا رقم',
  parentPhone: '',
  studentPhone: ''
};

const junkNumberStudent: Student = {
  ...baseStudent,
  id: 'st_junk',
  name: 'طالب برقم وهمي',
  parentPhone: '-',
  studentPhone: 'null'
};

const parentOnlyStudent: Student = {
  ...baseStudent,
  id: 'st_parentonly',
  name: 'طالب برقم ولي الأمر فقط',
  parentPhone: '01012345678',
  studentPhone: ''
};

const usernameOnlyStudent: Student = {
  ...baseStudent,
  id: 'st_username',
  name: 'طالب بيوزرنيم فقط',
  parentPhone: '',
  studentPhone: '',
  parentUsername: 'parent_user'
} as Student;

// --- Idea 13: "without number" = no usable WhatsApp contact ---

// 1. Parent target: a student with a parent phone is NOT "without number".
assert.equal(
  hasQueueContact(baseStudent, 'parent'),
  true,
  'Student with a parent phone must have a contact (parent target)'
);

// 2. Parent target: no phones at all IS "without number".
assert.equal(
  hasQueueContact(noNumberStudent, 'parent'),
  false,
  'Student with no phones must be without number (parent target)'
);

// 3. Placeholder junk ('-', 'null') counts as no number, not a contact.
assert.equal(
  hasQueueContact(junkNumberStudent, 'parent'),
  false,
  'Placeholder phone values must count as without number'
);

// 4. Student target: own phone present -> has contact, and it is the
// student's (the send would go to the student, not the parent).
const studentTarget = resolveStudentWhatsAppContact(baseStudent, {
  quickStudentPhone: (baseStudent.studentPhone || '').trim(),
  preferStudent: true,
  targetRecipient: 'student'
});
assert.equal(studentTarget.hasContact, true, 'Student with own phone must have a contact (student target)');
assert.equal(studentTarget.type, 'student', 'Student target must resolve to the student contact first');

// 5. Student target: no own phone but a parent phone -> falls back to the
// parent, so the student is NOT "without number" (send stays enabled).
assert.equal(
  hasQueueContact(parentOnlyStudent, 'student'),
  true,
  'Student target with only a parent phone must fall back to the parent, not count as without number'
);
assert.equal(
  hasQueueContact(parentOnlyStudent, 'parent'),
  true,
  'Parent-only student must have a contact (parent target)'
);

// 6. Student target: neither phone -> without number in both targets.
assert.equal(
  hasQueueContact(noNumberStudent, 'student'),
  false,
  'Student with no phones must be without number (student target too)'
);

// 7. A WhatsApp username alone counts as a contact (wa.me can open it).
assert.equal(
  hasQueueContact(usernameOnlyStudent, 'parent'),
  true,
  'Student with only a parent username must have a contact'
);

// 8. Filter partition: the "without number" list is exactly the students
// with no contact — no student appears in both lists, none is lost.
const queue = [baseStudent, noNumberStudent, junkNumberStudent, parentOnlyStudent, usernameOnlyStudent];
const withoutNumber = queue.filter(st => !hasQueueContact(st, 'parent'));
const withNumber = queue.filter(st => hasQueueContact(st, 'parent'));
assert.deepEqual(
  withoutNumber.map(s => s.id).sort(),
  ['st_junk', 'st_nonumber'],
  'Without-number filter must list exactly the no-contact students'
);
assert.equal(
  withoutNumber.length + withNumber.length,
  queue.length,
  'Filter must partition the queue without losing any student'
);

// --- Idea 12: "copy only" must have text to copy even where send is disabled ---

// 9. A message builds for a no-number student too — the per-row copy
// button copies this text, while the send button stays disabled.
const mockProfile = {
  displayName: 'أحمد سعيد',
  currency: 'EGP',
  email: 'teacher@example.com'
} as unknown as TeacherProfile;
const mockLesson = {
  id: 'les_1',
  groupId: 'grp_1',
  groupName: 'Freitag um 3 Uhr',
  date: '2026-12-01',
  title: 'حصة ألماني',
  type: 'offline',
  status: 'completed',
  report: { topic: 'شرح الدرس', homework: 'حل التدريبات' }
} as unknown as Lesson;
const mockGroup = {
  id: 'grp_1',
  name: 'Freitag um 3 Uhr',
  grade: 'Grade 10',
  type: 'offline'
} as unknown as Group;

const noNumberText = buildQueueMessageForStudent(noNumberStudent, mockLesson, mockProfile, {
  templateType: 'standard',
  group: mockGroup,
  targetRecipient: 'parent'
});
assert.ok(
  typeof noNumberText === 'string' && noNumberText.trim().length > 0,
  'Copy-only needs a non-empty message even for a student without a number'
);
assert.ok(
  noNumberText.includes('طالب بلا رقم'),
  'Copied message must name the no-number student it belongs to'
);

// 10. Copy-only must not mark anything as sent: the copy path in the
// modal touches only the clipboard + the row ✓ tick — it never writes
// the dispatch store. Guard the dispatch side here: a no-number student
// starts undispatched, and building/copying their message changes nothing.
assert.equal(
  isStudentReportDispatched(noNumberStudent.id, { lessonId: mockLesson.id, dateStr: '2026-12-01' }).isSent,
  false,
  'No-number student must start undispatched (copy-only must leave it that way)'
);

console.log('All queue copy-only + without-number filter tests passed.');
