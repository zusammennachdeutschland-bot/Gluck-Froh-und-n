import assert from 'node:assert/strict';
import {
  buildQueueMessageForStudent,
  buildGroupReminderMessage,
  buildMorningReminderMessage,
  MorningReminderEntry,
  getArabicDayFromDate, 
  formatArabicDateDisplay, 
  formatArabicDayMonth,
  formatArabicTimeDisplay 
} from '../utils/whatsappQueueUtils.js';
import { Lesson, Student, TeacherProfile, Group } from '../types/index.js';

console.log('--- Running WhatsApp Queue Unit Tests ---');

// Mock data
const mockProfile = {
  displayName: 'أحمد سعيد',
  currency: 'EGP',
  email: 'teacher@example.com'
} as unknown as TeacherProfile;

const mockStudent: Student = {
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

const mockGroup = {
  id: 'grp_1',
  name: 'أولى ثانوي لغات',
  grade: 'Grade 10',
  type: 'offline',
  pricePerLesson: 150
} as unknown as Group;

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
    studentAttendance: { 'st_1': 'present' },
    studentHomeworkDone: { 'st_1': 'yes' },
    studentDictationGrade: { 'st_1': 9 }
  }
} as unknown as Lesson;

// Test 1: Date & Time formatting
const formattedDate = formatArabicDateDisplay('2026-11-01');
assert.equal(formattedDate, '01/11/2026', 'Date should be DD/MM/YYYY');

// Day-month header format ("الجمعة 4 ديسمبر") — the merged reminder's
// ONE header line; the date is said once there, never per child.
assert.equal(formatArabicDayMonth('2026-12-04'), 'الجمعة 4 ديسمبر', 'Day-month must read "weekday day month"');
assert.equal(formatArabicDayMonth('2026-11-01'), 'الأحد 1 نوفمبر', 'Day-month must handle single-digit days');
assert.equal(formatArabicDayMonth(''), '', 'Empty date must format empty');

const formattedTime = formatArabicTimeDisplay('16:00');
assert.ok(formattedTime.length > 0, 'Formatted time should not be empty');

// Test 2: Egyptian dialect template
const egyptianMsg = buildQueueMessageForStudent(mockStudent, mockLesson, mockProfile, {
  templateType: 'egyptian',
  group: mockGroup
});
assert.ok(egyptianMsg.includes('محمد خالد'), 'Should contain student name');
assert.ok(egyptianMsg.includes('أ. أحمد سعيد'), 'Should contain teacher signature');
assert.ok(egyptianMsg.includes('Akkusativ'), 'Should contain topic covered');
assert.ok(egyptianMsg.includes('حل ص 35'), 'Should contain homework');
assert.ok(egyptianMsg.includes('تسميع الكلمات: 9 من 10'), 'Should contain dictation score');

// Test 3: Streamlined template (اليوم والتاريخ، الشرح، الهومورك فقط)
const streamlinedMsg = buildQueueMessageForStudent(mockStudent, mockLesson, mockProfile, {
  templateType: 'streamlined',
  group: mockGroup
});
assert.ok(streamlinedMsg.includes('محمد خالد'), 'Should contain student name');
assert.ok(streamlinedMsg.includes('اللي اتشرح'), 'Should have explanation header');
assert.ok(streamlinedMsg.includes('الهومورك الجاي'), 'Should have homework header');

// Test 4: Lesson reminder template — smart merged format (2026-12-04):
// one header line with the count + day, one compact line per child.
const reminderMsg = buildQueueMessageForStudent(mockStudent, mockLesson, mockProfile, {
  templateType: 'reminder',
  group: mockGroup
});
assert.ok(reminderMsg.includes('🔔 عند حضرتك حصة ألماني يوم الأحد 1 نوفمبر:'), 'Reminder must carry the one-line count+day header (N9-L9: 2026-11-01 is not today, so it says "يوم", not "النهاردة")');
assert.ok(reminderMsg.includes('محمد خالد'), 'Should mention student');
assert.ok(!reminderMsg.includes('تذكير بموعد حصة الألماني'), 'Old per-child reminder label must be gone');
assert.ok(!reminderMsg.includes('📅'), 'Reminder must have no per-child date line');
assert.ok(reminderMsg.includes('📝 برجاء التأكيد على حل الواجب:'), 'Reminder keeps the homework under the child');

// Test 5: Custom template with variables
const customTemplate = 'مرحبا {اسم_ولي_الأمر}، نود إعلامكم بأن {اسم_الطالب} مستواه ممتاز في {المجموعة}.';
const customMsg = buildQueueMessageForStudent(mockStudent, mockLesson, mockProfile, {
  templateType: 'custom',
  customTemplate,
  group: mockGroup
});
assert.equal(customMsg, 'مرحبا خالد عبد الله، نود إعلامكم بأن محمد خالد مستواه ممتاز في أولى ثانوي لغات.');

// Test 6: Date helpers & Cross-Modal Synchronization
import { 
  getYesterdayLocalDateStr, 
  getBeforeYesterdayLocalDateStr,
  recordStudentReportDispatched,
  isStudentReportDispatched,
  getAllDispatchedStudentsForDate,
  getAllDispatchedStudentsForLesson
} from '../utils/whatsappQueueUtils.js';

// Polyfill localStorage in node test environment
if (typeof localStorage === 'undefined') {
  const store: Record<string, string> = {};
  (globalThis as any).localStorage = {
    getItem: (key: string) => store[key] || null,
    setItem: (key: string, val: string) => { store[key] = val; },
    removeItem: (key: string) => { delete store[key]; }
  };
}

const yDate = getYesterdayLocalDateStr();
assert.ok(yDate.match(/^\d{4}-\d{2}-\d{2}$/), 'Yesterday date format should be YYYY-MM-DD');

const byDate = getBeforeYesterdayLocalDateStr();
assert.ok(byDate.match(/^\d{4}-\d{2}-\d{2}$/), 'Before yesterday date format should be YYYY-MM-DD');

// Verify initial state: student not dispatched
const initialCheck = isStudentReportDispatched('st_1', { lessonId: 'les_1', dateStr: '2026-11-01' });
assert.equal(initialCheck.isSent, false, 'Student should not be marked sent initially');

// Record dispatch from session modal
recordStudentReportDispatched('les_1', 'st_1', '2026-11-01', 'parent', 'session_modal', '05:30 م');

// Check that isStudentReportDispatched recognizes it
const dispatchedCheck = isStudentReportDispatched('st_1', { lessonId: 'les_1', dateStr: '2026-11-01' });
assert.equal(dispatchedCheck.isSent, true, 'Student should be recognized as dispatched');
assert.equal(dispatchedCheck.time, '05:30 م', 'Time should match 05:30 م');

// Check date index
const dateMap = getAllDispatchedStudentsForDate('2026-11-01');
assert.equal(dateMap['st_1'], '05:30 م', 'Date index should contain st_1');

// Check lesson index
const lessonMap = getAllDispatchedStudentsForLesson('les_1');
assert.equal(lessonMap['st_1'], '05:30 م', 'Lesson index should contain st_1');

// Test 7 (X-P2-18): report sent for lesson A does not mark lesson B
// (same student, same day) as sent — private + group lesson in one day.
recordStudentReportDispatched('les_A', 'st_2', '2026-11-02', 'parent', 'session_modal', '10:00 ص');

const lessonACheck = isStudentReportDispatched('st_2', { lessonId: 'les_A', dateStr: '2026-11-02' });
assert.equal(lessonACheck.isSent, true, 'Lesson A should be marked sent');
assert.equal(lessonACheck.time, '10:00 ص', 'Lesson A time should match');

const lessonBCheck = isStudentReportDispatched('st_2', { lessonId: 'les_B', dateStr: '2026-11-02' });
assert.equal(lessonBCheck.isSent, false, 'Lesson B (same student, same day) must NOT be marked sent by lesson A');
const lessonBMap = getAllDispatchedStudentsForLesson('les_B');
assert.equal(lessonBMap['st_2'], undefined, 'Lesson B index must not contain st_2');

// The date index still lists the student (lesson A was sent that day).
const dateMap2 = getAllDispatchedStudentsForDate('2026-11-02');
assert.equal(dateMap2['st_2'], '10:00 ص', 'Date index should still contain st_2 from lesson A');

// Sending lesson B afterwards marks B sent without un-marking A.
recordStudentReportDispatched('les_B', 'st_2', '2026-11-02', 'parent', 'session_modal', '11:30 ص');
assert.equal(isStudentReportDispatched('st_2', { lessonId: 'les_B', dateStr: '2026-11-02' }).isSent, true, 'Lesson B should be marked sent after its own send');
assert.equal(isStudentReportDispatched('st_2', { lessonId: 'les_A', dateStr: '2026-11-02' }).isSent, true, 'Lesson A must stay marked sent after lesson B is sent');
assert.equal(getAllDispatchedStudentsForDate('2026-11-02')['st_2'], '11:30 ص', 'Date index keeps the latest send time for the student');

// Legacy entry: bare student key (written before X-P2-18) for another lesson.
localStorage.setItem('gluck_date_dispatched_2026-11-03', JSON.stringify({
  st_3: { time: '09:00 ص', lessonId: 'les_old', dateStr: '2026-11-03', target: 'parent', source: 'session_modal', timestamp: 1 }
}));
assert.equal(isStudentReportDispatched('st_3', { lessonId: 'les_new', dateStr: '2026-11-03' }).isSent, false, 'Legacy date entry for another lesson must not mark this lesson sent');
assert.equal(isStudentReportDispatched('st_3', { lessonId: 'les_old', dateStr: '2026-11-03' }).isSent, true, 'Legacy date entry still counts for its own lesson');
assert.equal(getAllDispatchedStudentsForDate('2026-11-03')['st_3'], '09:00 ص', 'Date index still reads legacy bare-key entries');

// Dispatch-queue redesign (2026-12-02, approved preview "نفّذها زي ما هي"):
// success-card truth + top-anchored accent sheet. Source pins on the modal.
import { readFileSync as dqReadFileSync } from 'node:fs';
const dqModalSrc = dqReadFileSync(new URL('../components/WhatsAppDispatchQueueModal.tsx', import.meta.url), 'utf8');

// Success logic: the "Alle Berichte gesendet!" card must ONLY claim a full
// send. Skipped students used to count as done, so an all-skipped queue
// (0 sent) showed "all sent" — Abdo's screenshot, 2026-12-02.
assert.ok(
  dqModalSrc.includes('const isAllSent = totalCount > 0 && sentCount === totalCount'),
  'success requires ALL sent (sentCount === totalCount)'
);
assert.ok(
  // S8-132 (eighth review): resolved counts queue students sent OR
  // skipped (counters intersect the queue; raw sentMap size could
  // exceed the queue total and hide completion).
  dqModalSrc.includes('const isAllResolved = totalCount > 0 && resolvedCount === totalCount'),
  'resolved state must track sent + skipped within the queue'
);
assert.ok(!dqModalSrc.includes('isAllDone'), 'the old sent+skipped "done" flag must be gone');
// The "gesendet" copy lives inside the isAllSent block only — the resolved
// (some skipped) block carries the truthful "Alle bearbeitet!" copy instead.
const dqSentBlockAt = dqModalSrc.indexOf('{isAllSent && queueStudents.length > 0 && (');
const dqGesendetAt = dqModalSrc.indexOf('Alle Berichte gesendet!');
const dqResolvedAt = dqModalSrc.indexOf('{isAllResolved && !isAllSent &&');
assert.ok(dqSentBlockAt > -1 && dqGesendetAt > dqSentBlockAt, 'the sent card must be gated on isAllSent');
assert.ok(dqResolvedAt > dqGesendetAt, 'the "gesendet" claim must come before the resolved block, never inside it');
assert.ok(dqModalSrc.includes('Alle bearbeitet!'), 'resolved-but-not-all-sent needs the truthful completion copy');
assert.ok(dqModalSrc.includes('übersprungen'), 'the resolved state must show the skipped count');

// Redesign pins: top-anchored sheet, accent (no fixed green), compact message.
// Modal-top audit 2026-12-04: the sheet was flush against the viewport top
// (card top 0px, header 13px at 430x900) — same fix as the homework modal:
// 32px top gap (pt-8) + fully rounded corners + max-h 88vh.
assert.ok(
  dqModalSrc.includes('flex items-start justify-center pt-8 overflow-hidden'),
  'sheet must anchor to the top with a 32px top gap, not float centered'
);
assert.ok(
  !dqModalSrc.includes('flex items-center justify-center p-2 sm:p-3'),
  'the old centered overlay must be gone'
);
assert.ok(dqModalSrc.includes('rounded-2xl shadow-2xl flex flex-col max-h-[88vh]'), 'sheet is fully rounded, max-h 88vh');
assert.ok(dqModalSrc.includes('mx-auto mt-2 h-1 w-10'), 'sheet has a drag handle');
assert.ok(!dqModalSrc.includes('emerald'), 'no hardcoded emerald/green may remain in the queue modal');
assert.ok(!dqModalSrc.includes('sky-500'), 'the merged-message pill must use the accent, not sky');
assert.ok(dqModalSrc.includes('max-h-[80px]'), 'message preview capped at ~3 lines');
assert.ok(!dqModalSrc.includes('max-h-40'), 'the old 160px message box must be gone');
assert.ok(dqModalSrc.includes('bg-primary'), 'the accent must drive the progress/success states');

// Group message wiring: the modal resolves the previous homework with
// LessonReminderModal's finder (searches the group's earlier lessons —
// today's lesson has no report yet) and passes it to the builder.
assert.ok(
  dqModalSrc.includes('findReminderPreviousHomework'),
  'modal must resolve the previous homework for the group message'
);
assert.ok(
  dqModalSrc.includes('{ language, previousHomework }'),
  'modal must pass previousHomework to buildGroupReminderMessage'
);

// Group reminder (2026-12-04, Abdo's reference: his own 8:53 message to the
// "Freitag um 9" WhatsApp group) — ONE single reminder for the whole
// group, NOT one block per child. The old builder delegated to
// buildMorningReminderMessage with all entries, so it listed every kid;
// the group message must follow the reference exactly:
// greeting "بحضراتكم جميعاً" (plural) → "تذكير وتأكيد بموعد حصتنا إن شاء
// الله الساعة <time>." (time only — no date line, no group/student names)
// → shared homework "📝 واجب الحصة السابقة المطلوب تجهيزه:" → Zoom link
// "🔗 لينك الحصة:" (or the F-P2-1 warning when online with no link yet).
// No portal links (group privacy), no closing/signature — the reference
// message ends at the link.
const countOccurrences = (text: string, needle: string): number =>
  (text.match(new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length;

const groupLessonOnline = {
  id: 'les_jungen5c',
  title: 'Jungen 5C',
  groupId: 'grp_jungen5c',
  date: '2026-12-04',
  time: '10:00',
  duration: 60,
  type: 'online',
  status: 'scheduled',
  sessionNumber: 3,
  totalSessionsInPackage: 4,
  report: {
    previousHomeworkDescription: 'نحفظ الأرقام و الضمائر و الكلمات بتاعت المدرسة'
  }
} as unknown as Lesson;

const groupJungen5C = {
  id: 'grp_jungen5c',
  name: 'Jungen 5C',
  grade: 'Grade 5',
  type: 'online',
  pricePerLesson: 200
} as unknown as Group;

const groupStudentNames = ['تيم وائل', 'أنس خالد', 'عمر أحمد', 'يوسف علي', 'كريم سامي', 'مازن حسن'];
const groupEntries: MorningReminderEntry[] = groupStudentNames.map((name, i) => ({
  student: {
    id: `st_g${i + 1}`,
    name,
    groupId: 'grp_jungen5c',
    grade: 'Grade 5',
    parentName: `ولي أمر ${i + 1}`,
    parentPhone: `0100000000${i + 1}`,
    joinedDate: '2026-09-01',
    documents: []
  } as unknown as Student,
  lesson: groupLessonOnline,
  group: groupJungen5C,
  meetingLink: 'https://us05web.zoom.us/j/111222333'
}));

const groupMsg = buildGroupReminderMessage(groupEntries, mockProfile, { language: 'ar' });

// Exactly ONE reminder block for the whole group (not one per child).
assert.equal(countOccurrences(groupMsg, 'تذكير وتأكيد'), 1, 'Group message must have exactly one reminder sentence, not one per child');
assert.equal(countOccurrences(groupMsg, 'تذكير بموعد حصة الألماني لـ'), 0, 'No per-child reminder blocks may remain');
// Plural greeting, addressed to everyone in the group. (No emoji after
// "جميعاً": the afternoon greeting puts "يا فندم" between them.)
assert.ok(groupMsg.includes('بحضراتكم جميعاً'), 'Group greeting must address everyone (بحضراتكم جميعاً)');
// One time line only, in the reference sentence ("حصتنا", time only).
assert.ok(groupMsg.includes('تذكير وتأكيد بموعد حصتنا إن شاء الله الساعة 10:00 ص.'), 'Reminder sentence must carry the single time');
assert.equal(countOccurrences(groupMsg, 'الساعة'), 1, 'The time must appear exactly once');
// No date line, no group name, no student names anywhere.
assert.ok(!groupMsg.includes('📅'), 'Group message must have no date line (reference: time only)');
assert.ok(!groupMsg.includes('04/12/2026'), 'Group message must not repeat the date');
assert.ok(!groupMsg.includes('Jungen 5C'), 'Group message must not name the group (it is sent inside the group chat)');
for (const name of groupStudentNames) {
  assert.ok(!groupMsg.includes(name), `Group message must not name any student (${name})`);
}
// Shared homework from the (shared) lesson report, under the reference label.
assert.ok(groupMsg.includes('📝 واجب الحصة السابقة المطلوب تجهيزه:'), 'Group message must carry the shared homework under the reference label');
assert.ok(groupMsg.includes('نحفظ الأرقام و الضمائر و الكلمات بتاعت المدرسة'), 'Group message must include the homework text');
// One Zoom link line (online lesson with a synced link).
assert.equal(countOccurrences(groupMsg, '🔗 لينك الحصة:'), 1, 'Online group message must have exactly one link line');
assert.ok(groupMsg.includes('https://us05web.zoom.us/j/111222333'), 'Group message must include the lesson link');
assert.equal(countOccurrences(groupMsg, 'https://'), 1, 'The link must appear exactly once');
// No portal links (group privacy) and no closing — the reference ends at the link.
assert.ok(!groupMsg.includes('رابط المتابعة'), 'Group message must never carry portal links');
assert.ok(!groupMsg.includes('مع أطيب التمنيات'), 'Group message must have no closing/signature (reference ends at the link)');

// Online lesson with NO synced link yet → the F-P2-1 warning line instead.
const groupNoLinkMsg = buildGroupReminderMessage(
  groupEntries.map(e => ({ ...e, meetingLink: '' })),
  mockProfile,
  { language: 'ar' }
);
assert.ok(groupNoLinkMsg.includes('⚠️ لينك الحصة: غير متوفر بعد'), 'Online group without a link must show the missing-link warning');
assert.ok(!groupNoLinkMsg.includes('https://'), 'No link must appear when none is synced');

// Offline lesson → no link line and no warning at all.
const groupOfflineLesson = { ...groupLessonOnline, type: 'offline' } as unknown as Lesson;
const groupOfflineMsg = buildGroupReminderMessage(
  groupEntries.map(e => ({ ...e, lesson: groupOfflineLesson, meetingLink: '' })),
  mockProfile,
  { language: 'ar' }
);
assert.ok(!groupOfflineMsg.includes('🔗 لينك الحصة:'), 'Offline group message must have no link line');
assert.ok(!groupOfflineMsg.includes('⚠️ لينك الحصة'), 'Offline group message must have no missing-link warning');

// No homework in the report → the whole homework section is omitted.
const groupNoHwLesson = {
  ...groupLessonOnline,
  report: {}
} as unknown as Lesson;
const groupNoHwMsg = buildGroupReminderMessage(
  groupEntries.map(e => ({ ...e, lesson: groupNoHwLesson })),
  mockProfile,
  { language: 'ar' }
);
assert.ok(!groupNoHwMsg.includes('📝'), 'Group message without report homework must omit the homework section');

// Previous homework passed in via options (how the modal supplies it:
// the finder searches the group's earlier lessons, time-guarded) is
// used even when this lesson's own report notes nothing.
const groupOptHwMsg = buildGroupReminderMessage(
  groupEntries.map(e => ({ ...e, lesson: groupNoHwLesson })),
  mockProfile,
  { language: 'ar', previousHomework: 'مراجعة الكلمات من الحصة السابقة' }
);
assert.ok(groupOptHwMsg.includes('📝 واجب الحصة السابقة المطلوب تجهيزه:'), 'options.previousHomework must produce the homework section');
assert.ok(groupOptHwMsg.includes('مراجعة الكلمات من الحصة السابقة'), 'options.previousHomework text must appear in the message');

// Entries disagreeing on date/time → the first entry's slot wins.
const groupMixedEntries: MorningReminderEntry[] = [
  groupEntries[0],
  { ...groupEntries[1], lesson: { ...groupLessonOnline, time: '11:00' } as unknown as Lesson }
];
const groupMixedMsg = buildGroupReminderMessage(groupMixedEntries, mockProfile, { language: 'ar' });
assert.ok(groupMixedMsg.includes('الساعة 10:00 ص.'), 'Disagreeing entries must use the first entry’s time');
assert.ok(!groupMixedMsg.includes('11:00'), 'Disagreeing entries must not leak the second time');

// L11 (2026-12-06): sending a pending outbox entry with no parent phone
// must SHOW an error, never silently do nothing. Pin on the handler: the
// no-phone branch sets the banner error (with the student's name) instead
// of a bare `return`.
{
  const fnStart = dqModalSrc.indexOf('const handleSendPendingDispatch');
  assert.ok(fnStart >= 0, 'L11: handleSendPendingDispatch exists');
  const fnBody = dqModalSrc.slice(fnStart, fnStart + 4000);
  const noPhoneAt = fnBody.indexOf('if (!phoneToUse)');
  assert.ok(noPhoneAt >= 0, 'L11: the no-phone guard exists');
  const noPhoneBranch = fnBody.slice(noPhoneAt, noPhoneAt + 700);
  assert.ok(
    noPhoneBranch.includes('setSaveError('),
    'L11: the no-phone branch must set the visible error banner'
  );
  assert.ok(
    noPhoneBranch.includes('entry.studentName'),
    'L11: the error names the student whose parent has no phone'
  );
}

// R1-9 (2026-12-06): a student with TWO lessons the same day gets BOTH
// times confirmed in the one merged morning message — the old per-student
// map kept only the last lesson, so the first lesson's time was never
// confirmed or sent.
{
  const twoLessonsSameDay: MorningReminderEntry[] = [
    {
      student: mockStudent,
      lesson: { ...mockLesson, id: 'les_morning', date: '2026-12-04', time: '09:00', type: 'offline' } as unknown as Lesson,
      group: mockGroup,
      meetingLink: ''
    },
    {
      student: mockStudent,
      lesson: { ...mockLesson, id: 'les_evening', date: '2026-12-04', time: '17:00', type: 'offline' } as unknown as Lesson,
      group: mockGroup,
      meetingLink: ''
    }
  ];
  const merged = buildMorningReminderMessage(twoLessonsSameDay, mockProfile, { language: 'ar' });
  assert.ok(merged.includes('حصتين'), 'R1-9: the header must count two lessons for one student');
  assert.ok(merged.includes(formatArabicTimeDisplay('09:00')), 'R1-9: the FIRST lesson time (09:00) must be confirmed');
  assert.ok(merged.includes(formatArabicTimeDisplay('17:00')), 'R1-9: the SECOND lesson time (17:00) must be confirmed');
  // The two blocks are time-ordered (morning first) even when handed in reverse.
  const reversed = buildMorningReminderMessage([...twoLessonsSameDay].reverse(), mockProfile, { language: 'ar' });
  assert.ok(
    reversed.indexOf(formatArabicTimeDisplay('09:00')) < reversed.indexOf(formatArabicTimeDisplay('17:00')),
    'R1-9: blocks stay time-ordered regardless of input order'
  );
}

// R1-9 wiring pins: the modal expands per (student, lesson) from
// studentLessonsMap (not the last-lesson-only studentLessonMap), and the
// portal link is emitted once per child even with two entries.
{
  assert.ok(
    dqModalSrc.includes('studentLessonsMap[other.id]'),
    'R1-9: the message builder must expand from studentLessonsMap'
  );
  assert.ok(
    dqModalSrc.includes('studentLessonsMap[st.id]'),
    'R1-9: the merged group entries must expand from studentLessonsMap'
  );
  const utilsSrc = dqReadFileSync(new URL('../utils/whatsappQueueUtils.ts', import.meta.url), 'utf8');
  assert.ok(
    utilsSrc.includes("sorted.findIndex((e) => e.student.id === entry.student.id) === idx"),
    'R1-9: portal link lines must dedupe to one line per child'
  );
}

// Empty entries → empty message (the modal guards this anyway).
assert.equal(buildGroupReminderMessage([], mockProfile, { language: 'ar' }), '', 'Empty entries must produce an empty group message');

console.log('✅ All WhatsApp Queue Unit Tests Passed Successfully!');
