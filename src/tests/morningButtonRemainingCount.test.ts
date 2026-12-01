import assert from 'node:assert/strict';
import {
  getMorningParentKey,
  getMorningRemainingCount,
  isMorningConfirmDone
} from '../utils/whatsappQueueUtils.js';
import { Lesson, Student } from '../types/index.js';

console.log('--- Running Morning Button Remaining-Count Tests (idea 10) ---');

// Siblings sharing one parentPhone (one merged message = one count)
const mockStudentA: Student = {
  id: 'st_1',
  name: 'أحمد',
  groupId: 'grp_1',
  grade: 'Grade 10',
  parentName: 'محمد علي',
  parentPhone: '01012345678',
  studentPhone: '01111111111',
  joinedDate: '2026-09-01',
  documents: []
};

const mockStudentB: Student = {
  id: 'st_2',
  name: 'سارة',
  groupId: 'grp_2',
  grade: 'Grade 10',
  parentName: 'محمد علي',
  parentPhone: '01012345678',
  studentPhone: '02222222222',
  joinedDate: '2026-09-01',
  documents: []
};

const mockStudentOtherParent: Student = {
  id: 'st_3',
  name: 'عمر',
  groupId: 'grp_1',
  grade: 'Grade 10',
  parentName: 'خالد عبد الله',
  parentPhone: '01198765432',
  studentPhone: '03333333333',
  joinedDate: '2026-09-01',
  documents: []
};

const mockStudentNoContact: Student = {
  id: 'st_9',
  name: 'بلا رقم',
  groupId: 'grp_9',
  grade: 'Grade 10',
  parentName: '',
  parentPhone: '',
  studentPhone: '',
  joinedDate: '2026-09-01',
  documents: []
} as unknown as Student;

const mockOnlineLesson = {
  id: 'les_online',
  title: 'حصة Kinda und Judy',
  groupId: 'grp_1',
  date: '2026-11-30',
  time: '18:00',
  duration: 60,
  type: 'online',
  status: 'scheduled',
  sessionNumber: 2,
  totalSessionsInPackage: 4
} as unknown as Lesson;

const mockOfflineLesson = {
  id: 'les_offline',
  title: 'حصة Adam Ramy',
  groupId: 'grp_2',
  date: '2026-11-30',
  time: '17:00',
  duration: 60,
  type: 'offline',
  status: 'scheduled',
  sessionNumber: 1,
  totalSessionsInPackage: 4
} as unknown as Lesson;

const mockNoContactLesson = {
  id: 'les_nocontact',
  title: 'حصة بلا رقم',
  groupId: 'grp_9',
  date: '2026-11-30',
  time: '18:00',
  duration: 60,
  type: 'offline',
  status: 'scheduled',
  sessionNumber: 1,
  totalSessionsInPackage: 4
} as unknown as Lesson;

const allStudents = [mockStudentA, mockStudentB, mockStudentOtherParent];
const keyA = getMorningParentKey(mockStudentA, 'parent');
const keyOther = getMorningParentKey(mockStudentOtherParent, 'parent');
assert.equal(keyA, getMorningParentKey(mockStudentB, 'parent'), 'Siblings must share one morning key');

const sentOneParent = {
  [keyA]: { time: '08:15 ص', studentIds: ['st_1', 'st_2'], timestamp: 1 }
};
const sentBothParents = {
  [keyA]: { time: '08:15 ص', studentIds: ['st_1', 'st_2'], timestamp: 1 },
  [keyOther]: { time: '08:20 ص', studentIds: ['st_3'], timestamp: 2 }
};

// No eligible lessons → 0 remaining (button hides)
assert.equal(getMorningRemainingCount([], allStudents, {}), 0, 'No eligible lessons should leave 0 remaining');

// Nobody sent yet → one count per sendable parent, not per lesson/student:
// 3 students on 2 parent contacts = 2 remaining
assert.equal(
  getMorningRemainingCount([mockOnlineLesson, mockOfflineLesson], allStudents, {}),
  2,
  'Three students on two parent contacts should count 2 remaining'
);

// One merged sibling message sent → count drops by 1, not by 2 students
assert.equal(
  getMorningRemainingCount([mockOnlineLesson, mockOfflineLesson], allStudents, sentOneParent),
  1,
  'Sending the merged sibling message should drop the count by exactly 1'
);

// All parents sent → 0 remaining
assert.equal(
  getMorningRemainingCount([mockOnlineLesson, mockOfflineLesson], allStudents, sentBothParents),
  0,
  'All parents sent should leave 0 remaining'
);

// Count and hide behaviour can never disagree (remaining === 0 ⟺ done)
for (const [lessons, students, sent, label] of [
  [[], allStudents, {}, 'empty'],
  [[mockOnlineLesson], allStudents, {}, 'none sent'],
  [[mockOnlineLesson], allStudents, sentOneParent, 'one sent'],
  [[mockOnlineLesson], allStudents, sentBothParents, 'all sent'],
  [[mockOnlineLesson, mockOfflineLesson], allStudents, sentBothParents, 'both lessons, all sent']
] as Array<[Lesson[], Student[], Record<string, { time: string; studentIds: string[]; timestamp: number }>, string]>) {
  assert.equal(
    getMorningRemainingCount(lessons, students, sent) === 0,
    isMorningConfirmDone(lessons, students, sent),
    `Remaining-count zero must match isMorningConfirmDone (${label})`
  );
}

// A student with no usable number never inflates the count
assert.equal(
  getMorningRemainingCount([mockNoContactLesson], [mockStudentNoContact], {}),
  0,
  'A lesson whose student has no contact should count 0 remaining'
);
assert.equal(
  getMorningRemainingCount(
    [mockOnlineLesson, mockNoContactLesson],
    [...allStudents, mockStudentNoContact],
    sentBothParents
  ),
  0,
  'An unsendable student must not add to the count once the real parents are sent'
);

console.log('✅ All Morning Button Remaining-Count Tests Passed Successfully!');
