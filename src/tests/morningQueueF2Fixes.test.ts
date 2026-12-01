import assert from 'node:assert/strict';
import {
  buildMorningReminderMessage,
  getMorningParentKey,
  recordMorningReminderSent,
  isMorningConfirmDone,
} from '../utils/whatsappQueueUtils.js';
import { getLocalDateStr } from '../utils/timeUtils.js';
import { Lesson, Student, TeacherProfile, Group } from '../types/index.js';

// Polyfill localStorage in node test environment
if (typeof localStorage === 'undefined') {
  const store: Record<string, string> = {};
  (globalThis as any).localStorage = {
    getItem: (key: string) => store[key] || null,
    setItem: (key: string, val: string) => { store[key] = val; },
    removeItem: (key: string) => { delete store[key]; }
  };
}

console.log('--- Running Morning Queue F-P2-1..4 Regression Tests ---');

const countOccurrences = (text: string, needle: string): number =>
  (text.match(new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length;

const mockProfile = {
  displayName: 'أحمد سعيد',
  currency: 'EGP',
  email: 'teacher@example.com'
} as unknown as TeacherProfile;

const mockGroupA = {
  id: 'grp_1',
  name: 'Kinda und Judy',
  grade: 'Grade 10',
  type: 'online',
  pricePerLesson: 150
} as unknown as Group;

// Siblings sharing one parentPhone, different groups / lessons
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
} as unknown as Student;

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
} as unknown as Student;

const mockOnlineLessonA = {
  id: 'les_online_a',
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

const mockOnlineLessonB = {
  id: 'les_online_b',
  title: 'حصة Adam Ramy',
  groupId: 'grp_2',
  date: '2026-11-30',
  time: '17:00',
  duration: 60,
  type: 'online',
  status: 'scheduled',
  sessionNumber: 1,
  totalSessionsInPackage: 4
} as unknown as Lesson;

const mockOfflineLessonB = {
  id: 'les_offline_b',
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

// F-P2-1 — merged sibling message: one online child WITH a link, one
// online child WITHOUT. The message must carry the real link for the
// first child AND an explicit "link not available" line for the second —
// never a silently dropped link line.
const mergedMixed = buildMorningReminderMessage([
  { student: mockStudentA, lesson: mockOnlineLessonA, group: mockGroupA, meetingLink: 'https://zoom.us/j/123456789' },
  { student: mockStudentB, lesson: mockOnlineLessonB, group: mockGroupA, meetingLink: '' }
], mockProfile, { language: 'ar' });
assert.ok(mergedMixed.includes('https://zoom.us/j/123456789'), 'Merged message must keep the first child\'s link');
assert.ok(mergedMixed.includes('غير متوفر'), 'Merged message must flag the second child\'s missing link explicitly');
assert.equal(countOccurrences(mergedMixed, 'لينك الحصة'), 2, 'Both online child blocks must carry a link line (one real, one missing-link notice)');

// F-P2-1 — offline child still gets no link line at all, even next to an
// online sibling without a link.
const mergedOffline = buildMorningReminderMessage([
  { student: mockStudentA, lesson: mockOnlineLessonA, group: mockGroupA, meetingLink: '' },
  { student: mockStudentB, lesson: mockOfflineLessonB, group: mockGroupA, meetingLink: '' }
], mockProfile, { language: 'ar' });
assert.equal(countOccurrences(mergedOffline, 'لينك الحصة'), 1, 'Only the online child block should carry a link line; the offline block must not');

// F-P2-3 — the hide check reads the PARENT key by default. A morning send
// recorded under a student:<phone> key (the old switcher bug) must NOT
// hide the button — this is why morning mode is parent-only and the
// recipient switcher is blocked there.
const parentKey = getMorningParentKey(mockStudentA, 'parent');
const studentKey = getMorningParentKey(mockStudentA, 'student');
assert.notEqual(parentKey, studentKey, 'Parent and student morning keys must differ');
const f2Date = '2026-12-01';
recordMorningReminderSent(studentKey, ['st_1'], f2Date, '08:15 ص');
assert.equal(
  isMorningConfirmDone([mockOnlineLessonA], [mockStudentA, mockStudentB], { [studentKey]: { time: '08:15 ص', studentIds: ['st_1'], timestamp: 1 } }),
  false,
  'A student-keyed morning record must NOT hide the button (hide check reads the parent key)'
);
recordMorningReminderSent(parentKey, ['st_1', 'st_2'], f2Date, '08:16 ص');
assert.equal(
  isMorningConfirmDone([mockOnlineLessonA, mockOfflineLessonB], [mockStudentA, mockStudentB], { [parentKey]: { time: '08:16 ص', studentIds: ['st_1', 'st_2'], timestamp: 1 } }),
  true,
  'A parent-keyed morning record for the merged group must hide the button'
);

// F-P2-4 — getLocalDateStr is local (no UTC shift): it must equal the
// date built from the device's own local components. The rollover timer
// in MorningConfirmButton re-reads exactly this function.
const now = new Date();
const pad = (n: number) => String(n).padStart(2, '0');
const expectedLocal = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
assert.equal(getLocalDateStr(), expectedLocal, 'getLocalDateStr must match the local calendar date');

// F-P2-2 — component-level (busy guard in handleSendAndAdvance): no
// React renderer exists in this repo's tsx test harness, so it is
// verified by tsc + code inspection (ref flips synchronously before the
// first await; send button disabled while isSending / pendingSendConfirm).
// See old-morning-queue.md for the verification note.

console.log('✅ All Morning Queue F-P2-1..4 Regression Tests Passed Successfully!');
