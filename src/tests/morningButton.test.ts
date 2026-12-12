import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildQueueMessageForStudent,
  buildMorningReminderMessage,
  getLessonStartMs,
  isLessonUpcoming,
  filterMorningLessons,
  getMorningParentKey,
  groupMorningEntriesByParent,
  recordMorningReminderSent,
  getMorningSentForDate,
  isMorningReminderSent,
  isMorningConfirmDone,
  isStudentReportDispatched,
  getAllDispatchedStudentsForDate
} from '../utils/whatsappQueueUtils.js';
import { getCairoHour } from '../utils/greetingUtils.js';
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

console.log('--- Running Morning Button Unit Tests ---');

const countOccurrences = (text: string, needle: string): number =>
  (text.match(new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length;

// Mock data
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

const mockGroupB = {
  id: 'grp_2',
  name: 'Adam Ramy',
  grade: 'Grade 10',
  type: 'offline',
  pricePerLesson: 150
} as unknown as Group;

// Siblings sharing one parentPhone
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

// Test 1: Reminder template gains the Zoom link line for online lessons
const reminderWithLink = buildQueueMessageForStudent(mockStudentA, mockOnlineLesson, mockProfile, {
  templateType: 'reminder',
  group: mockGroupA,
  meetingLink: 'https://zoom.us/j/123456789'
});
assert.ok(reminderWithLink.includes('🔗 لينك الحصة:'), 'Online reminder should include the meeting link line');
assert.ok(reminderWithLink.includes('https://zoom.us/j/123456789'), 'Online reminder should include the link URL');
assert.ok(reminderWithLink.includes('🔔 عند حضرتك حصة ألماني يوم الإثنين 30 نوفمبر:'), 'Single reminder must carry the one-line count+day header (N9-L9: 2026-11-30 is not today, so it says "يوم", not "النهاردة")');
assert.ok(!reminderWithLink.includes('تذكير بموعد حصة الألماني'), 'Old per-child reminder label must be gone');

// Test 2: Offline reminder has NO link line
const reminderOffline = buildQueueMessageForStudent(mockStudentB, mockOfflineLesson, mockProfile, {
  templateType: 'reminder',
  group: mockGroupB,
  meetingLink: ''
});
assert.ok(!reminderOffline.includes('لينك الحصة'), 'Offline reminder must not include a link line');
assert.ok(reminderOffline.includes('🔔 عند حضرتك حصة ألماني يوم الإثنين 30 نوفمبر:'), 'Offline reminder keeps the same header (N9-L9: 2026-11-30 is not today)');
assert.ok(reminderOffline.includes('👥 المجموعة: Adam Ramy'), 'Group line is kept when the group is a real named group, not the child');

// Test 3: Reminder template for an online lesson with no link must say so
// explicitly (F-P2-1) — the link line must never silently disappear, so
// the parent can see the link is missing instead of getting a confirmation
// with no link and no warning.
const reminderNoLink = buildQueueMessageForStudent(mockStudentA, mockOnlineLesson, mockProfile, {
  templateType: 'reminder',
  group: mockGroupA
});
assert.ok(reminderNoLink.includes('لينك الحصة'), 'Reminder for an online lesson without a link must still carry a link line');
assert.ok(reminderNoLink.includes('غير متوفر'), 'Missing-link line must say the link is not available yet');
assert.ok(!reminderNoLink.includes('zoom.us'), 'Missing-link line must not pretend a URL exists');
assert.ok(reminderNoLink.includes('أحمد'), 'Reminder should mention the student');
assert.ok(reminderNoLink.includes('Kinda und Judy'), 'Reminder should mention the group');

// Test 4: Merged sibling message — smarter format (2026-12-04, Abdo's
// pick): one header line with the count + day, then one compact line per
// child in TIME order — the entries arrive [18:00, 17:00] and must read
// [17:00, 18:00]. One greeting, one signature, both children.
const merged = buildMorningReminderMessage([
  { student: mockStudentA, lesson: mockOnlineLesson, group: mockGroupA, meetingLink: 'https://zoom.us/j/123456789' },
  { student: mockStudentB, lesson: mockOfflineLesson, group: mockGroupB, meetingLink: '' }
], mockProfile, { language: 'ar' });
assert.ok(merged.includes('🔔 عند حضرتك حصتين ألماني يوم الإثنين 30 نوفمبر:'), 'Merged message must carry the one-line count+day header (N9-L9: 2026-11-30 is not today)');
assert.ok(merged.includes('🇩🇪 سارة — 5:00 م'), 'Merged message must list the earlier lesson first (time order)');
assert.ok(merged.includes('🇩🇪 أحمد — 6:00 م'), 'Merged message must list the later lesson second');
assert.ok(merged.indexOf('سارة') < merged.indexOf('أحمد'), 'Children must read in time order, not entry order');
assert.ok(merged.includes('👥 المجموعة: Kinda und Judy'), 'Named group is kept under its child');
assert.ok(merged.includes('👥 المجموعة: Adam Ramy'), 'Named group is kept under its child');
assert.ok(merged.includes('https://zoom.us/j/123456789'), 'Merged message should include the online lesson link');
assert.equal(countOccurrences(merged, 'يا فندم'), 1, 'Merged message must have exactly one greeting');
assert.equal(countOccurrences(merged, 'مع أطيب التمنيات'), 1, 'Merged message must have exactly one signature');
assert.equal(countOccurrences(merged, 'لينك الحصة'), 1, 'Only the online child block should carry a link line');
assert.equal(countOccurrences(merged, '📅'), 0, 'The date must appear once (header) — no per-child date line');
assert.ok(!merged.includes('تذكير بموعد حصة الألماني'), 'Old per-child reminder label must be gone');

// Test 5: Single-entry merged message is byte-identical to the reminder template
const singleMerged = buildMorningReminderMessage([
  { student: mockStudentA, lesson: mockOnlineLesson, group: mockGroupA, meetingLink: 'https://zoom.us/j/123456789' }
], mockProfile, { language: 'ar' });
assert.equal(singleMerged, reminderWithLink, 'Single-entry merged message must equal the reminder template + link');

// Test 6: Upcoming / past lesson logic (fixed "now" = 12:00 on 2026-11-30)
const nowMs = getLessonStartMs({ date: '2026-11-30', time: '12:00' })!;
const pastLesson = { ...mockOnlineLesson, id: 'les_past', time: '09:00', status: 'scheduled' } as Lesson;
const futureLesson = { ...mockOnlineLesson, id: 'les_future', time: '18:00', status: 'scheduled' } as Lesson;
const inProgressPast = { ...mockOnlineLesson, id: 'les_prog', time: '09:00', status: 'in_progress' } as Lesson;
const noTimeLesson = { ...mockOnlineLesson, id: 'les_notime', time: '' } as Lesson;
assert.equal(isLessonUpcoming(pastLesson, nowMs), false, 'Past scheduled lesson is not upcoming');
assert.equal(isLessonUpcoming(futureLesson, nowMs), true, 'Future scheduled lesson is upcoming');
assert.equal(isLessonUpcoming(inProgressPast, nowMs), true, 'In-progress lesson counts even when its start passed');
assert.equal(isLessonUpcoming(noTimeLesson, nowMs), true, 'Lesson without a parseable time is kept, not hidden');

// Test 7: Morning lesson filter drops cancelled / completed / deleted / past
const cancelledLesson = { ...mockOnlineLesson, id: 'les_cx', time: '18:00', status: 'cancelled' } as Lesson;
const completedLesson = { ...mockOnlineLesson, id: 'les_done', time: '18:00', status: 'completed' } as Lesson;
const deletedLesson = { ...mockOnlineLesson, id: 'les_del', time: '18:00', deleted: true } as unknown as Lesson;
const filtered = filterMorningLessons(
  [pastLesson, futureLesson, inProgressPast, cancelledLesson, completedLesson, deletedLesson],
  nowMs
);
assert.deepEqual(
  filtered.map(l => l.id).sort(),
  ['les_future', 'les_prog'],
  'Morning filter keeps only future scheduled + in-progress lessons'
);

// Test 8: Sibling grouping by parent contact
const keyA = getMorningParentKey(mockStudentA, 'parent');
const keyB = getMorningParentKey(mockStudentB, 'parent');
const keyOther = getMorningParentKey(mockStudentOtherParent, 'parent');
assert.equal(keyA, keyB, 'Siblings sharing one parentPhone share one morning key');
assert.notEqual(keyA, keyOther, 'Different parents get different morning keys');

const grouped = groupMorningEntriesByParent([
  { student: mockStudentA, lesson: mockOnlineLesson },
  { student: mockStudentB, lesson: mockOfflineLesson },
  { student: mockStudentOtherParent, lesson: mockOnlineLesson }
], 'parent');
assert.equal(grouped.length, 2, 'Three students on two parent contacts form two groups');
const siblingGroup = grouped.find(g => g.parentKey === keyA)!;
assert.equal(siblingGroup.entries.length, 2, 'Sibling group holds both children');

// Test 9: Morning sent-record is separate from the parent-report dispatch store
const morningDate = '2026-11-30';
assert.equal(isMorningReminderSent(keyA, morningDate).isSent, false, 'Morning reminder should start unsent');
recordMorningReminderSent(keyA, ['st_1', 'st_2'], morningDate, '08:15 ص');
const morningCheck = isMorningReminderSent(keyA, morningDate);
assert.equal(morningCheck.isSent, true, 'Morning reminder should be marked sent after recording');
assert.equal(morningCheck.time, '08:15 ص', 'Morning record should keep the send time');
assert.deepEqual((morningCheck.studentIds || []).sort(), ['st_1', 'st_2'], 'Morning record should list both siblings');
const morningMap = getMorningSentForDate(morningDate);
assert.ok(morningMap[keyA], 'Morning date index should contain the parent key');

// ...but the parent-report store must know nothing about it
const reportCheck = isStudentReportDispatched('st_1', { dateStr: morningDate });
assert.equal(reportCheck.isSent, false, 'Morning confirmation must NOT mark the parent report as sent');
assert.equal(getAllDispatchedStudentsForDate(morningDate)['st_1'], undefined, 'Report date index must not contain the morning student');

// Test 10: The morning button hides once there is nothing left to confirm
const allMorningStudents = [mockStudentA, mockStudentB, mockStudentOtherParent];
const sentBothParents = {
  [keyA]: { time: '08:15 ص', studentIds: ['st_1', 'st_2'], timestamp: 1 },
  [keyOther]: { time: '08:20 ص', studentIds: ['st_3'], timestamp: 2 }
};
const sentOneParent = {
  [keyA]: { time: '08:15 ص', studentIds: ['st_1', 'st_2'], timestamp: 1 }
};
// No eligible lessons left (all sent / cancelled / completed / past) → hide
assert.equal(isMorningConfirmDone([], allMorningStudents, {}), true, 'No eligible lessons left should hide the button');
// One lesson, nobody sent yet → show
assert.equal(isMorningConfirmDone([mockOnlineLesson], allMorningStudents, {}), false, 'Unsent lessons should keep the button visible');
// One of two parents sent → still show
assert.equal(isMorningConfirmDone([mockOnlineLesson], allMorningStudents, sentOneParent), false, 'A second unsent parent should keep the button visible');
// Both parents sent → hide
assert.equal(isMorningConfirmDone([mockOnlineLesson], allMorningStudents, sentBothParents), true, 'All parents sent should hide the button');
// Siblings share one merged message: both lessons, both parents sent → hide
assert.equal(isMorningConfirmDone([mockOnlineLesson, mockOfflineLesson], allMorningStudents, sentBothParents), true, 'Merged sibling message should count for both children');
// A student with no usable number must not keep the button alive forever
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
assert.equal(
  isMorningConfirmDone([mockNoContactLesson], [mockStudentNoContact], {}),
  true,
  'A lesson whose student has no contact should not keep the button visible'
);
assert.equal(
  isMorningConfirmDone([mockOnlineLesson, mockNoContactLesson], [...allMorningStudents, mockStudentNoContact], sentBothParents),
  true,
  'An unsendable student must not block hiding once the real parents are sent'
);

// Test 11: Smarter merged message — Abdo's screenshot case (2026-12-04):
// two siblings, both 1:1 lessons (the group name IS the student name),
// same Friday, online with links. The group line must drop for both,
// the date is said once in the header, children read in time order.
// Byte-exact: this is the approved format Abdo said "نفذها كده" to.
const mockYomna: Student = {
  id: 'st_yomna',
  name: 'Yomna Mourad Hamed',
  groupId: 'grp_yomna',
  grade: 'Grade 4',
  parentName: 'ولي أمر',
  parentPhone: '01099999999',
  studentPhone: '',
  joinedDate: '2026-09-01',
  documents: []
};
const mockAbdelrahman: Student = {
  id: 'st_abdo',
  name: 'Abdelrahman Mourad Hamed',
  groupId: 'grp_abdo',
  grade: 'Grade 4',
  parentName: 'ولي أمر',
  parentPhone: '01099999999',
  studentPhone: '',
  joinedDate: '2026-09-01',
  documents: []
};
const mockYomnaGroup = {
  id: 'grp_yomna',
  name: 'Yomna Mourad Hamed',
  grade: 'Grade 4',
  type: 'online',
  pricePerLesson: 200
} as unknown as Group;
const mockAbdoGroup = {
  id: 'grp_abdo',
  name: 'Abdelrahman Mourad Hamed',
  grade: 'Grade 4',
  type: 'online',
  pricePerLesson: 200
} as unknown as Group;
const mockYomnaLesson = {
  id: 'les_yomna',
  title: 'Yomna',
  groupId: 'grp_yomna',
  date: '2026-12-04',
  time: '13:00',
  duration: 60,
  type: 'online',
  status: 'scheduled',
  sessionNumber: 1,
  totalSessionsInPackage: 4
} as unknown as Lesson;
const mockAbdoLesson = {
  id: 'les_abdo',
  title: 'Abdelrahman',
  groupId: 'grp_abdo',
  date: '2026-12-04',
  time: '16:00',
  duration: 60,
  type: 'online',
  status: 'scheduled',
  sessionNumber: 1,
  totalSessionsInPackage: 4
} as unknown as Lesson;

const siblingsMsg = buildMorningReminderMessage([
  { student: mockYomna, lesson: mockYomnaLesson, group: mockYomnaGroup, meetingLink: 'https://zoom.us/j/111111111' },
  { student: mockAbdelrahman, lesson: mockAbdoLesson, group: mockAbdoGroup, meetingLink: 'https://zoom.us/j/222222222' }
], mockProfile, { language: 'ar' });
const expectedGreeting = `السلام عليكم ورحمة الله وبركاته، ${getCairoHour() < 12 ? 'صباح الخير يا فندم 👋' : 'مساء الخير يا فندم 👋'}`;
assert.equal(siblingsMsg, [
  expectedGreeting,
  '🔔 عند حضرتك حصتين ألماني يوم الجمعة 4 ديسمبر:',
  '',
  '🇩🇪 Yomna Mourad Hamed — 1:00 م',
  '🔗 لينك الحصة: https://zoom.us/j/111111111',
  '',
  '🇩🇪 Abdelrahman Mourad Hamed — 4:00 م',
  '🔗 لينك الحصة: https://zoom.us/j/222222222',
  '',
  'مع أطيب التمنيات بالتفوق والتوفيق 🌟',
  '*أ. أحمد سعيد*'
].join('\n'), 'Screenshot case must match the approved smart format byte-for-byte');
assert.equal(countOccurrences(siblingsMsg, 'المجموعة'), 0, 'Both 1:1 group lines must drop (group name == student name)');
assert.equal(countOccurrences(siblingsMsg, '04/12/2026'), 0, 'The numeric date must not repeat per child');

// Three children → "3 حصص" in the header, still in time order.
const mockKarim: Student = {
  id: 'st_karim',
  name: 'Karim Mourad Hamed',
  groupId: 'grp_karim',
  grade: 'Grade 4',
  parentName: 'ولي أمر',
  parentPhone: '01099999999',
  studentPhone: '',
  joinedDate: '2026-09-01',
  documents: []
};
const mockKarimGroup = {
  id: 'grp_karim',
  name: 'Karim Mourad Hamed',
  grade: 'Grade 4',
  type: 'online',
  pricePerLesson: 200
} as unknown as Group;
const mockKarimLesson = {
  id: 'les_karim',
  title: 'Karim',
  groupId: 'grp_karim',
  date: '2026-12-04',
  time: '18:00',
  duration: 60,
  type: 'online',
  status: 'scheduled',
  sessionNumber: 1,
  totalSessionsInPackage: 4
} as unknown as Lesson;
const threeMsg = buildMorningReminderMessage([
  { student: mockAbdelrahman, lesson: mockAbdoLesson, group: mockAbdoGroup, meetingLink: 'https://zoom.us/j/222222222' },
  { student: mockKarim, lesson: mockKarimLesson, group: mockKarimGroup, meetingLink: 'https://zoom.us/j/333333333' },
  { student: mockYomna, lesson: mockYomnaLesson, group: mockYomnaGroup, meetingLink: 'https://zoom.us/j/111111111' }
], mockProfile, { language: 'ar' });
assert.ok(threeMsg.includes('🔔 عند حضرتك 3 حصص ألماني يوم الجمعة 4 ديسمبر:'), 'Three children must read "3 حصص" in the header (N9-L9: 2026-12-04 is not today)');
assert.ok(
  threeMsg.indexOf('Yomna Mourad Hamed') < threeMsg.indexOf('Abdelrahman Mourad Hamed') &&
  threeMsg.indexOf('Abdelrahman Mourad Hamed') < threeMsg.indexOf('Karim Mourad Hamed'),
  'Three children must read in time order despite shuffled entry order'
);

// Test 12: Morning button is a small icon in the timeline header (Abdo
// 2026-12-04, shrunk 44px -> 36px on 2026-12-05 from his screenshot: the
// 44px button looked way too big next to the compact header row): the old
// full-width 52px bar is gone; a 36px icon-only Send
// button with a remaining-count badge lives in the "HEUTIGE LEKTIONEN"
// card header, top-right. Behaviour unchanged — it still opens the queue
// in morningMode and still hides once every sendable parent is confirmed
// (hide rule pinned by Test 10 above). Source-text pins (this suite runs
// in node without a React renderer).
const testRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const readSrc = (rel: string): string => readFileSync(join(testRoot, rel), 'utf8');
const morningBtnSrc = readSrc('src/components/MorningConfirmButton.tsx');
const timelineSrc = readSrc('src/components/TodaysProgressTimeline.tsx');
const appSrc = readSrc('src/App.tsx');
const desktopSrc = readSrc('src/components/desktop/DesktopDashboard.tsx');
assert.ok(morningBtnSrc.includes('w-8 h-8'), 'Morning button must be a 32px icon button (Abdo 2026-12-12: smaller)');
assert.ok(morningBtnSrc.includes('bg-transparent') && morningBtnSrc.includes('border-primary'), 'Morning button must be hollow/outline in theme colour (Abdo 2026-12-12)');
assert.ok(!morningBtnSrc.includes('h-[52px]'), 'Old full-width 52px bar must be gone');
assert.ok(!morningBtnSrc.includes('w-full'), 'Morning button must not be full-width anymore');
assert.ok(morningBtnSrc.includes("import { Send } from 'lucide-react'"), 'Morning button must use the Send (paper-plane) icon');
assert.ok(!morningBtnSrc.includes('Sunrise'), 'Old Sunrise icon must be gone');
assert.ok(morningBtnSrc.includes('aria-label={label}'), 'Icon-only button must carry an aria-label');
assert.ok(morningBtnSrc.includes('{remaining}'), 'Button must show the remaining count in its badge');
assert.ok(morningBtnSrc.includes('if (done) return null'), 'Button must still hide itself once everything is confirmed');
assert.ok(timelineSrc.includes("import { MorningConfirmButton } from './MorningConfirmButton'"), 'Timeline must import the morning button');
assert.ok(timelineSrc.includes('<MorningConfirmButton />'), 'Timeline header must render the morning button');
assert.ok(
  timelineSrc.indexOf('<MorningConfirmButton />') > timelineSrc.indexOf('{/* Timeline Header */}'),
  'Morning button must sit inside the timeline header, not above the card'
);
assert.ok(!appSrc.includes('<MorningConfirmButton />'), 'Mobile Home must not render the old standalone bar');
assert.ok(!desktopSrc.includes('<MorningConfirmButton />'), 'Desktop dashboard must not render the old standalone bar');

console.log('✅ All Morning Button Unit Tests Passed Successfully!');
