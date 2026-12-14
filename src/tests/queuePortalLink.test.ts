import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildQueueMessageForStudent,
  buildMorningReminderMessage,
  buildPaymentReminderMessage
} from '../utils/whatsappQueueUtils.js';
import { PARENT_PORTAL_TOKEN_MAP_KEY } from '../shared/parentPortalService.js';
import { Lesson, Student, TeacherProfile, Group } from '../types/index.js';
import { DuePaymentCycle } from '../utils/paymentUtils.js';

// Polyfill localStorage + window in the node test environment, then seed
// the local portal-token map (the builders read it at send time).
if (typeof localStorage === 'undefined') {
  const store: Record<string, string> = {};
  (globalThis as any).localStorage = {
    getItem: (key: string) => store[key] || null,
    setItem: (key: string, val: string) => { store[key] = val; },
    removeItem: (key: string) => { delete store[key]; }
  };
}
if (typeof (globalThis as any).window === 'undefined') {
  (globalThis as any).window = globalThis;
}

// Valid-format 12-char tokens (57-char alphabet: no 0/O/1/I/l).
const TOKEN_A = 'AbCdEfGhJkMn';
const TOKEN_B = 'PqRsTuVwXyZz';
localStorage.setItem(PARENT_PORTAL_TOKEN_MAP_KEY, JSON.stringify({ st_1: TOKEN_A, st_2: TOKEN_B }));

console.log('--- Running Queue Portal Link (P1-1) Unit Tests ---');

const countOccurrences = (text: string, needle: string): number =>
  (text.match(new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length;

const mockProfile = {
  displayName: 'أحمد سعيد',
  currency: 'EGP',
  email: 'teacher@example.com'
} as unknown as TeacherProfile;

const mockGroup = {
  id: 'grp_1',
  name: 'أولى ثانوي لغات',
  grade: 'Grade 10',
  type: 'offline',
  pricePerLesson: 150
} as unknown as Group;

const mockStudentA: Student = {
  id: 'st_1',
  name: 'محمد خالد',
  groupId: 'grp_1',
  grade: 'Grade 10',
  parentName: 'خالد عبد الله',
  parentPhone: '01012345678',
  studentPhone: '01198765432',
  joinedDate: '2026-09-01',
  documents: []
};

const mockStudentB: Student = {
  id: 'st_2',
  name: 'سارة أحمد',
  groupId: 'grp_1',
  grade: 'Grade 10',
  parentName: 'خالد عبد الله',
  parentPhone: '01012345678',
  studentPhone: '01111111111',
  joinedDate: '2026-09-01',
  documents: []
};

// No token seeded for this student.
const mockStudentNoToken: Student = {
  id: 'st_3',
  name: 'عمر علي',
  groupId: 'grp_1',
  grade: 'Grade 10',
  parentName: 'علي حسن',
  parentPhone: '01099999999',
  studentPhone: '01022222222',
  joinedDate: '2026-09-01',
  documents: []
};

const mockLesson = {
  id: 'les_1',
  title: 'حصة أولى ثانوي',
  groupId: 'grp_1',
  date: '2026-11-01',
  time: '16:00',
  duration: 60,
  type: 'offline',
  status: 'completed',
  sessionNumber: 3,
  totalSessionsInPackage: 8,
  report: {
    attendanceStatus: 'present',
    arabicTopicsExplained: 'Akkusativ & Perfekt',
    arabicHomeworkRequired: 'حل ص 35 إلى 38 بالملزمة',
    studentAttendance: { 'st_1': 'present', 'st_2': 'present', 'st_3': 'present' },
    studentHomeworkDone: { 'st_1': 'yes' },
    studentDictationGrade: { 'st_1': 9 }
  }
} as unknown as Lesson;

// 1. Egyptian template — student WITH a token gets the link line.
const egyptianMsg = buildQueueMessageForStudent(mockStudentA, mockLesson, mockProfile, {
  templateType: 'egyptian',
  group: mockGroup
});
assert.ok(egyptianMsg.includes('رابط المتابعة:'), 'Egyptian template must contain the portal link line');
assert.ok(egyptianMsg.includes(TOKEN_A), 'Egyptian template must contain the student token');
assert.ok(egyptianMsg.includes('محمد خالد'), 'Message must still contain the student name');

// 2. Egyptian template — student WITHOUT a token: no line, send not blocked.
const noTokenMsg = buildQueueMessageForStudent(mockStudentNoToken, mockLesson, mockProfile, {
  templateType: 'egyptian',
  group: mockGroup
});
assert.ok(!noTokenMsg.includes('رابط المتابعة'), 'Token-less student must get no portal link line');
assert.ok(noTokenMsg.includes('عمر علي'), 'Token-less message must still be built normally');

// 3. Streamlined / standard / custom templates — all carry the link.
for (const templateType of ['streamlined', 'standard'] as const) {
  const msg = buildQueueMessageForStudent(mockStudentA, mockLesson, mockProfile, {
    templateType,
    group: mockGroup
  });
  assert.ok(msg.includes('رابط المتابعة:') && msg.includes(TOKEN_A), `${templateType} template must contain the portal link line`);
}
const customMsg = buildQueueMessageForStudent(mockStudentA, mockLesson, mockProfile, {
  templateType: 'custom',
  customTemplate: 'مرحبا {اسم_ولي_الأمر}، تقرير {اسم_الطالب}.',
  group: mockGroup
});
assert.ok(customMsg.includes('رابط المتابعة:') && customMsg.includes(TOKEN_A), 'Custom template must contain the portal link line');
assert.ok(customMsg.includes('مرحبا خالد عبد الله، تقرير محمد خالد.'), 'Custom template body must be preserved');
assert.ok(customMsg.indexOf('رابط المتابعة:') < customMsg.indexOf('مرحبا'), 'Portal link sits at the beginning (2026-12-08), not appended at the end');

// 4. Reminder template — exactly ONE link line, named per child (no double-append).
const reminderMsg = buildQueueMessageForStudent(mockStudentA, mockLesson, mockProfile, {
  templateType: 'reminder',
  group: mockGroup
});
assert.equal(countOccurrences(reminderMsg, 'رابط المتابعة'), 1, 'Reminder template must have exactly one portal link line');
assert.ok(reminderMsg.includes(`رابط المتابعة لـ محمد خالد: `), 'Reminder link line must name the child');
assert.ok(reminderMsg.includes(TOKEN_A), 'Reminder link line must contain the student token');

// 5. Merged morning message — one line per child, each with their own link.
const merged = buildMorningReminderMessage([
  { student: mockStudentA, lesson: mockLesson, group: mockGroup, meetingLink: '' },
  { student: mockStudentB, lesson: mockLesson, group: mockGroup, meetingLink: '' }
], mockProfile, { language: 'ar' });
assert.equal(countOccurrences(merged, 'رابط المتابعة لـ'), 2, 'Merged siblings message must have one link line per child');
assert.ok(merged.includes(`رابط المتابعة لـ محمد خالد: `) && merged.includes(TOKEN_A), 'First child line must name the child and carry their token');
assert.ok(merged.includes(`رابط المتابعة لـ سارة أحمد: `) && merged.includes(TOKEN_B), 'Second child line must name the child and carry their token');

// 5b. Merged morning message — a child without a token gets no line.
const mergedMixed = buildMorningReminderMessage([
  { student: mockStudentA, lesson: mockLesson, group: mockGroup, meetingLink: '' },
  { student: mockStudentNoToken, lesson: mockLesson, group: mockGroup, meetingLink: '' }
], mockProfile, { language: 'ar' });
assert.equal(countOccurrences(mergedMixed, 'رابط المتابعة لـ'), 1, 'Only the child with a token gets a line');
assert.ok(!mergedMixed.includes('عمر علي: https'), 'Token-less child must not get a link line');

// 6. A5 payment reminder — parent gets the link to see the details.
const dueCycle: DuePaymentCycle = {
  id: 'cycle_1',
  studentId: 'st_1',
  studentName: 'محمد خالد',
  groupId: 'grp_1',
  groupName: 'أولى ثانوي لغات',
  cycleLength: 4,
  amountDue: 600,
  lessonDates: ['2026-11-01'],
  lessonIds: ['les_1'],
  status: 'due',
  parentPhone: '01012345678'
};
const paymentMsg = buildPaymentReminderMessage(dueCycle, mockProfile, { language: 'ar' });
assert.ok(paymentMsg.includes('رابط المتابعة:') && paymentMsg.includes(TOKEN_A), 'Payment reminder must contain the portal link line');
assert.ok(paymentMsg.includes('600'), 'Payment reminder must still show the amount due');

const dueCycleNoToken: DuePaymentCycle = { ...dueCycle, id: 'cycle_2', studentId: 'st_3', studentName: 'عمر علي' };
const paymentNoTokenMsg = buildPaymentReminderMessage(dueCycleNoToken, mockProfile, { language: 'ar' });
assert.ok(!paymentNoTokenMsg.includes('رابط المتابعة'), 'Token-less payment reminder must get no link line');

// 7. Group target — an individual link must never leak into a shared group chat.
// (The union is parent|student today; the cast exercises the gate for a
// future 'group' target value.)
const groupTargetMsg = buildQueueMessageForStudent(mockStudentA, mockLesson, mockProfile, {
  templateType: 'egyptian',
  group: mockGroup,
  targetRecipient: 'group' as any
});
assert.ok(!groupTargetMsg.includes('رابط المتابعة'), 'Group target must never get a portal link line');

// 8. Source pins — the wiring itself.
const queueSrc = readFileSync(new URL('../utils/whatsappQueueUtils.ts', import.meta.url), 'utf8');
assert.ok(queueSrc.includes('insertParentPortalLinkLineAtStudentData'), 'Queue utils must import the portal link helpers');
assert.ok(queueSrc.includes('insertParentPortalLinkLineAtStudentData(body, student.id)'), 'Queue report must insert the link with the student-data header via the shared helper');

const modalSrc = readFileSync(new URL('../components/WhatsAppDispatchQueueModal.tsx', import.meta.url), 'utf8');
assert.ok(modalSrc.includes('useParentPortalTokens(isOpen)'), 'Queue modal must load portal token docs while open (docs-first, local map is only a cache)');
assert.ok(modalSrc.includes('portalTokensByStudent'), 'Queue modal must pass docs-first tokens to the morning builder');
assert.ok(modalSrc.includes('portalToken: portalTokenForStudent(st.id)'), 'Queue modal must pass the docs-first token to the queue builder');
assert.ok(modalSrc.includes('buildGroupReminderMessage(groupSendEntries, profile, { language, previousHomework })'), 'Group send must stay token-free (no portal links in group chat)');
assert.ok(modalSrc.includes('portalLinkCoverage'), 'Queue modal must compute portal-link coverage for the preview');
assert.ok(modalSrc.includes('رابط المتابعة: ${portalLinkCoverage.withLink}'), 'Queue modal preview must show the X-of-Y portal coverage');

console.log('All queue portal link (P1-1) tests passed.');
