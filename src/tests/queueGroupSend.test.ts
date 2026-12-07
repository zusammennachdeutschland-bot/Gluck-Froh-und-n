import assert from 'node:assert/strict';
import {
  buildGroupReminderMessage,
  buildMorningReminderMessage,
  getMorningStudentDisplayName,
  getMorningParentKey,
  groupMorningEntriesByParent,
  recordMorningReminderSent,
  getMorningSentForDate
} from '../utils/whatsappQueueUtils.js';
import { PARENT_PORTAL_TOKEN_MAP_KEY } from '../shared/parentPortalService.js';
import { getLocalDateStr } from '../utils/timeUtils.js';
import { Lesson, Student, TeacherProfile, Group } from '../types/index.js';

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
if (typeof (globalThis as any).window.dispatchEvent !== 'function') {
  (globalThis as any).window.dispatchEvent = () => true;
}

// Valid-format 12-char tokens (57-char alphabet: no 0/O/1/I/l).
const TOKEN_A = 'AbCdEfGhJkMn';
const TOKEN_B = 'PqRsTuVwXyZz';
const TOKEN_C = 'ZxCvBnMkJhGd';
localStorage.setItem(PARENT_PORTAL_TOKEN_MAP_KEY, JSON.stringify({ st_1: TOKEN_A, st_2: TOKEN_B, st_3: TOKEN_C }));

console.log('--- Running Queue Group Send Unit Tests ---');

const countOccurrences = (text: string, needle: string): number =>
  (text.match(new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length;

const mockProfile = {
  displayName: 'أحمد سعيد',
  currency: 'EGP',
  email: 'teacher@example.com'
} as unknown as TeacherProfile;

const mockGroup = {
  id: 'grp_1',
  name: 'Bana Arwa Lojain Fairoz und Iayan',
  grade: 'Grade 5',
  // N22 (third pass): this mock must be a genuinely-online group — the
  // Job-3 assertions below pin first-entry-wins link selection, which
  // only applies to effectively-online lessons. An offline group with
  // online lessons is the R1-7 mistype, which correctly shows NO link
  // line (pinned in n22N23OnlineAndProjection.test.ts).
  type: 'online',
  pricePerLesson: 150
} as unknown as Group;

// The screenshot case: stored Arabic name "بانا", Latin name "Bana".
const mockBana: Student = {
  id: 'st_1',
  name: 'بانا',
  certificateName: 'Bana',
  groupId: 'grp_1',
  grade: 'Grade 5',
  parentName: 'ولي أمر بانا',
  parentPhone: '01011111111',
  studentPhone: '01111111111',
  joinedDate: '2026-09-01',
  documents: []
} as unknown as Student;

const mockLojain: Student = {
  id: 'st_2',
  name: 'لوجين',
  displayNameEn: 'Lojain',
  groupId: 'grp_1',
  grade: 'Grade 5',
  parentName: 'ولي أمر لوجين',
  parentPhone: '01022222222',
  studentPhone: '01122222222',
  joinedDate: '2026-09-01',
  documents: []
} as unknown as Student;

// No Latin name on file at all — display name falls back to the stored name.
const mockNoLatin: Student = {
  id: 'st_4',
  name: 'عمر',
  groupId: 'grp_1',
  grade: 'Grade 5',
  parentName: 'ولي أمر عمر',
  parentPhone: '01044444444',
  studentPhone: '01144444444',
  joinedDate: '2026-09-01',
  documents: []
} as unknown as Student;

const mockFairoz: Student = {
  id: 'st_3',
  name: 'فيروز',
  certificateName: 'Fairoz',
  groupId: 'grp_1',
  grade: 'Grade 5',
  parentName: 'ولي أمر فيروز',
  parentPhone: '01033333333',
  studentPhone: '01133333333',
  joinedDate: '2026-09-01',
  documents: []
} as unknown as Student;

const mockLessonOnlineA = {
  id: 'les_a',
  title: 'Bana Arwa Lojain Fairoz und Iayan - 17:30',
  groupId: 'grp_1',
  groupName: 'Bana Arwa Lojain Fairoz und Iayan',
  date: '2026-12-03',
  time: '17:30',
  duration: 60,
  type: 'online',
  status: 'scheduled',
  sessionNumber: 4,
  totalSessionsInPackage: 4
} as unknown as Lesson;

const mockLessonOnlineB = {
  id: 'les_b',
  title: 'Bana Arwa Lojain Fairoz und Iayan - 17:30',
  groupId: 'grp_1',
  groupName: 'Bana Arwa Lojain Fairoz und Iayan',
  date: '2026-12-03',
  time: '17:30',
  duration: 60,
  type: 'online',
  status: 'scheduled',
  sessionNumber: 4,
  totalSessionsInPackage: 4
} as unknown as Lesson;

const mockLessonOfflineC = {
  id: 'les_c',
  title: 'Bana Arwa Lojain Fairoz und Iayan - 17:30',
  groupId: 'grp_1',
  groupName: 'Bana Arwa Lojain Fairoz und Iayan',
  date: '2026-12-03',
  time: '17:30',
  duration: 60,
  type: 'offline',
  status: 'scheduled',
  sessionNumber: 4,
  totalSessionsInPackage: 4
} as unknown as Lesson;

// --- Job 2: the send-button name must be the SAME display name the
// message uses — never the raw stored name. In a German UI the stored
// Arabic name "بانا" embedded mid-sentence is misread at phone size as
// the Latin name "Lily", while the message itself addresses "Bana".
assert.equal(getMorningStudentDisplayName(mockBana, 'de'), 'Bana', 'Button name in German UI must be the Latin display name "Bana", not the stored Arabic name');
assert.equal(getMorningStudentDisplayName(mockBana, 'en'), 'Bana', 'Button name in English UI must be "Bana"');
assert.equal(getMorningStudentDisplayName(mockBana, 'ar'), 'بانا', 'Button name in Arabic UI stays the Arabic name');
assert.equal(getMorningStudentDisplayName(mockFairoz, 'de'), 'Fairoz', 'certificateName is the German-UI display name');
// No Latin name on file → falls back to the stored name, exactly like
// the message does, so button and message still agree.
assert.equal(getMorningStudentDisplayName(mockNoLatin, 'de'), 'عمر', 'Without a Latin name the display name falls back to the stored name (same as the message)');
assert.equal(getMorningStudentDisplayName(mockLojain, 'de'), 'Lojain', 'displayNameEn is used when there is no certificateName');

// --- Job 3 (REWORKED 2026-12-04, Abdo's reference: his own 8:53 message
// to the "Freitag um 9" group): the group message is ONE single reminder
// for the whole group — NOT one block per child. The old per-child format
// is gone on purpose: the group chat is visible to every parent, so no
// child is ever named. First entry's lesson slot/link wins.
const groupEntries = [
  { student: mockBana, lesson: mockLessonOnlineA, group: mockGroup, meetingLink: 'https://zoom.us/j/111111111' },
  { student: mockLojain, lesson: mockLessonOnlineB, group: mockGroup, meetingLink: 'https://zoom.us/j/222222222' },
  { student: mockFairoz, lesson: mockLessonOfflineC, group: mockGroup, meetingLink: '' }
];

const groupMsg = buildGroupReminderMessage(groupEntries, mockProfile, { language: 'de' });
assert.equal(countOccurrences(groupMsg, 'تذكير وتأكيد'), 1, 'Group message must have exactly one reminder sentence for the whole group');
assert.equal(countOccurrences(groupMsg, '🔔 تذكير بموعد حصة الألماني لـ'), 0, 'No per-child reminder blocks may remain');
assert.ok(groupMsg.includes('بحضراتكم جميعاً'), 'Group greeting must address everyone');
assert.ok(groupMsg.includes('تذكير وتأكيد بموعد حصتنا إن شاء الله الساعة 5:30 م.'), 'Reminder sentence must carry the first entry’s time');
assert.equal(countOccurrences(groupMsg, 'الساعة'), 1, 'The time must appear exactly once');
assert.ok(!groupMsg.includes('*Bana*') && !groupMsg.includes('*Lojain*') && !groupMsg.includes('*Fairoz*'), 'Group message must name no child (German UI)');
assert.ok(!groupMsg.includes('بانا') && !groupMsg.includes('لوجين') && !groupMsg.includes('فيروز'), 'Group message must name no child (Arabic names either)');
assert.ok(!groupMsg.includes('📅'), 'Group message must have no date line');
assert.ok(groupMsg.includes('https://zoom.us/j/111111111'), 'Group message keeps the first entry’s lesson link');
assert.ok(!groupMsg.includes('https://zoom.us/j/222222222'), 'Later entries’ links are not listed (first entry wins)');
assert.equal(countOccurrences(groupMsg, '🔗 لينك الحصة:'), 1, 'Exactly one link line (first entry’s online lesson)');
assert.equal(countOccurrences(groupMsg, 'رابط المتابعة'), 0, 'Group message must NEVER contain a portal-link line');
assert.ok(!groupMsg.includes(TOKEN_A) && !groupMsg.includes(TOKEN_B) && !groupMsg.includes(TOKEN_C), 'Group message must not leak any child’s portal token');
// No homework in these lessons’ reports → no homework section.
assert.ok(!groupMsg.includes('📝'), 'Group message without report homework must omit the homework section');

// Control: the same entries as a 1:1 message DO carry the portal lines
// (the option defaults to true — existing behaviour preserved).
const oneToOneMsg = buildMorningReminderMessage(groupEntries, mockProfile, { language: 'de' });
assert.equal(countOccurrences(oneToOneMsg, 'رابط المتابعة'), 3, '1:1 message keeps one portal-link line per child (default includePortalLinks: true)');
assert.ok(oneToOneMsg.includes(TOKEN_A), '1:1 message keeps the first child\'s portal link');

// Group message in Arabic UI: same single reminder, no child names,
// still no portal links.
const groupMsgAr = buildGroupReminderMessage(groupEntries, mockProfile, { language: 'ar' });
assert.ok(!groupMsgAr.includes('*بانا*'), 'Arabic group message must not name بانا');
assert.ok(groupMsgAr.includes('بحضراتكم جميعاً'), 'Arabic group greeting must address everyone');
assert.equal(countOccurrences(groupMsgAr, 'رابط المتابعة'), 0, 'Arabic group message also never carries portal links');

// --- Job 3: tracking — one morning record PER PARENT contact, covering
// the whole group exactly once (siblings share one record, never counted
// twice, never left uncovered).
const mkStudent = (id: string, parentPhone: string): Student => ({
  id,
  name: `طالب ${id}`,
  groupId: 'grp_1',
  grade: 'Grade 5',
  parentName: 'ولي أمر',
  parentPhone,
  studentPhone: '01100000000',
  joinedDate: '2026-09-01',
  documents: []
} as unknown as Student);

// 8 students, 5 parents: st_1+st_2 siblings, st_4+st_5+st_6 siblings.
const groupStudents = [
  mkStudent('g_1', '01011111111'),
  mkStudent('g_2', '01011111111'),
  mkStudent('g_3', '01022222222'),
  mkStudent('g_4', '01033333333'),
  mkStudent('g_5', '01033333333'),
  mkStudent('g_6', '01033333333'),
  mkStudent('g_7', '01044444444'),
  mkStudent('g_8', '01055555555')
];
const parentGroups = groupMorningEntriesByParent(groupStudents.map(student => ({ student })), 'parent');
assert.equal(parentGroups.length, 5, 'Eight students with five distinct parent contacts group into five parent records');
assert.deepEqual(
  parentGroups.map(g => g.entries.length).sort((a, b) => a - b),
  [1, 1, 1, 2, 3],
  'Sibling groups share one record (sizes 2 and 3), singletons get their own'
);
const coveredIds = parentGroups.flatMap(g => g.entries.map(e => e.student.id));
assert.equal(new Set(coveredIds).size, 8, 'Every group student is covered by exactly one parent record (no double-count, no gap)');
assert.deepEqual([...new Set(coveredIds)].sort(), groupStudents.map(s => s.id).sort(), 'The covered ids are exactly the group\'s students');

const today = getLocalDateStr();
parentGroups.forEach(({ parentKey, entries }) => {
  recordMorningReminderSent(parentKey, entries.map(e => e.student.id), today, '04:58 م');
});
const sentToday = getMorningSentForDate(today);
assert.equal(Object.keys(sentToday).length, 5, 'One morning record per parent contact is stored for today');
const storedIds = Object.values(sentToday).flatMap(r => r.studentIds);
assert.equal(new Set(storedIds).size, 8, 'Stored morning records cover all eight group students exactly once');
const siblingRecord = Object.values(sentToday).find(r => r.studentIds.includes('g_1'));
assert.ok(siblingRecord && siblingRecord.studentIds.includes('g_2'), 'Siblings share one stored record (g_1 and g_2 together)');
const trioRecord = Object.values(sentToday).find(r => r.studentIds.includes('g_4'));
assert.ok(
  trioRecord && trioRecord.studentIds.includes('g_5') && trioRecord.studentIds.includes('g_6'),
  'Three siblings share one stored record (g_4, g_5 and g_6 together)'
);
// The parent keys themselves are distinct (no two parents collapse).
assert.equal(new Set(parentGroups.map(g => g.parentKey)).size, 5, 'Five distinct parent keys — no two parents share a record');
assert.ok(getMorningParentKey(groupStudents[0], 'parent') === getMorningParentKey(groupStudents[1], 'parent'), 'Siblings resolve to the same parent key');

console.log('✅ Queue Group Send Unit Tests passed');
