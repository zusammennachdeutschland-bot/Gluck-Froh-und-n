import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildQueueMessageForStudent,
  buildGroupReminderMessage,
  buildMorningReminderMessage,
  isLessonUpcoming
} from '../utils/whatsappQueueUtils.js';
import { findReminderPreviousHomework } from '../components/LessonReminderModal.js';
import { getLocalDateStr, formatLocalDate } from '../utils/timeUtils.js';
import { Lesson, Student, TeacherProfile, Group } from '../types/index.js';

// Ninth-pass fixes, dispatch-queue area (N9-L2, L3, L4, L8, L9, L10, L11, L14, L15, L18, L19).

const read = (p: string) => fs.readFileSync(path.resolve(process.cwd(), p), 'utf8');
const modal = read('src/components/WhatsAppDispatchQueueModal.tsx');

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
    studentAttendance: { st_1: 'present' },
    studentHomeworkDone: { st_1: 'yes' },
    studentDictationGrade: { st_1: 9 }
  }
} as unknown as Lesson;

const todayStr = getLocalDateStr();
const tomorrowDate = new Date();
tomorrowDate.setDate(tomorrowDate.getDate() + 1);
const tomorrowStr = formatLocalDate(tomorrowDate);

// --- N9-L9: the morning header says today / tomorrow / "يوم <date>". ---
const reminderEntry = (dateStr: string): any => ({
  student: mockStudent,
  lesson: { ...mockLesson, date: dateStr, time: '09:00' },
  group: mockGroup,
  meetingLink: ''
});
assert.ok(
  buildMorningReminderMessage([reminderEntry(todayStr)], mockProfile, { language: 'ar' })
    .includes(`ألماني النهاردة`),
  'L9: a lesson dated today says النهاردة'
);
assert.ok(
  buildMorningReminderMessage([reminderEntry(tomorrowStr)], mockProfile, { language: 'ar' })
    .includes(`ألماني بكرة`),
  'L9: a lesson dated tomorrow says بكرة'
);
assert.ok(
  buildMorningReminderMessage([reminderEntry('2026-11-01')], mockProfile, { language: 'ar' })
    .includes('ألماني يوم الأحد 1 نوفمبر'),
  'L9: a later lesson says يوم + the date, never النهاردة'
);

// --- N9-L10: the previous-homework status line follows the message language. ---
const stdDe = buildQueueMessageForStudent(mockStudent, mockLesson, mockProfile, {
  templateType: 'standard', group: mockGroup, language: 'de'
});
assert.ok(stdDe.includes('Vollständig erledigt'), 'L10: German report carries the German homework status');
assert.ok(!stdDe.includes('تم الحل بالكامل'), 'L10: German report has no Arabic status line');
const stdAr = buildQueueMessageForStudent(mockStudent, mockLesson, mockProfile, {
  templateType: 'standard', group: mockGroup, language: 'ar'
});
assert.ok(stdAr.includes('تم الحل بالكامل'), 'L10: Arabic report keeps the Arabic status line');
const egyDe = buildQueueMessageForStudent(mockStudent, mockLesson, mockProfile, {
  templateType: 'egyptian', group: mockGroup, language: 'de'
});
assert.ok(egyDe.includes('Vollständig erledigt'), 'L10: Egyptian template follows the language too');

// --- N9-L11: the group reminder is intentionally Arabic-only. ---
const groupEntries: any[] = [{
  student: mockStudent,
  lesson: { ...mockLesson, type: 'online' },
  group: mockGroup,
  meetingLink: 'https://zoom.us/j/111111111'
}];
assert.ok(
  buildGroupReminderMessage(groupEntries, mockProfile, { language: 'de' })
    .includes('بحضراتكم جميعاً'),
  'L11: a German UI still gets the Arabic group greeting (parents read Arabic; pinned by queueGroupSend.test.ts)'
);

// --- N9-L14: unparseable times are not "prior" unless the date proves it. ---
const currentLesson: any = {
  id: 'cur', groupId: 'g1', date: '2026-12-11', time: '17:30',
  status: 'completed', sessionNumber: 5
};
const futureRangeLesson: any = {
  id: 'fut', groupId: 'g1', date: '2026-12-12', time: '17:00 - 18:00',
  status: 'scheduled', sessionNumber: 6,
  report: { arabicHomeworkRequired: 'واجب الحصة القادمة — لا يجب أن يظهر' }
};
const earlierArabicLesson: any = {
  id: 'past', groupId: 'g1', date: '2026-12-10', time: '5:00 م',
  status: 'completed', sessionNumber: 4,
  report: { arabicHomeworkRequired: 'واجب الحصة السابقة الصحيح' }
};
assert.equal(
  findReminderPreviousHomework([futureRangeLesson], currentLesson, 'g1', undefined),
  '',
  'L14: a future lesson with a range time never supplies the "previous" homework'
);
assert.equal(
  findReminderPreviousHomework([futureRangeLesson, earlierArabicLesson], currentLesson, 'g1', undefined),
  'واجب الحصة السابقة الصحيح',
  'L14: an earlier lesson with an Arabic time still supplies the previous homework'
);
const earlierUnparseableTime: any = {
  id: 'past2', groupId: 'g1', date: '2026-12-09', time: '???',
  status: 'completed', sessionNumber: 3,
  report: { arabicHomeworkRequired: 'واجب بتاريخ أقدم ووقت غير مقروء' }
};
assert.equal(
  findReminderPreviousHomework([earlierUnparseableTime], currentLesson, 'g1', undefined),
  'واجب بتاريخ أقدم ووقت غير مقروء',
  'L14: an unparseable time on a strictly earlier date still counts as prior'
);
const sameDayUnparseableTime: any = {
  id: 'same', groupId: 'g1', date: '2026-12-11', time: '???',
  status: 'completed', sessionNumber: 5,
  report: { arabicHomeworkRequired: 'واجب نفس اليوم بوقت غير مقروء' }
};
assert.equal(
  findReminderPreviousHomework([sameDayUnparseableTime], currentLesson, 'g1', undefined),
  '',
  'L14: an unparseable time on the SAME date cannot prove "prior"'
);

// --- N9-L15: the morning queue keeps a lesson for 60 minutes past its start. ---
const lateLesson: any = {
  id: 'late1', date: todayStr, time: '10:00', status: 'scheduled'
};
// Start ms via a 09:00 probe: isLessonUpcoming compares against nowMs.
const startMs = (() => {
  const d = new Date();
  d.setHours(10, 0, 0, 0);
  return d.getTime();
})();
assert.equal(isLessonUpcoming(lateLesson, startMs + 30 * 60 * 1000), true, 'L15: 30 minutes late, still upcoming');
assert.equal(isLessonUpcoming(lateLesson, startMs + 59 * 60 * 1000), true, 'L15: 59 minutes late, still upcoming');
assert.equal(isLessonUpcoming(lateLesson, startMs + 61 * 60 * 1000), false, 'L15: 61 minutes late, dropped');
assert.equal(
  isLessonUpcoming({ ...lateLesson, status: 'in_progress' }, startMs + 5 * 60 * 60 * 1000),
  true,
  'L15: an in-progress lesson never drops on time'
);

// --- N9-L18: a 1:1 lesson keeps the 'single'/overall attendance fallback. ---
const soloAbsentLesson: any = {
  id: 'solo1', studentId: 'st_1', date: '2026-11-01', time: '16:00',
  type: 'online', status: 'completed',
  report: { attendanceStatus: 'absent', arabicTopicsExplained: 'Akkusativ' }
};
const soloMsg = buildQueueMessageForStudent(
  { ...mockStudent, groupId: undefined } as unknown as Student,
  soloAbsentLesson, mockProfile,
  { templateType: 'egyptian', language: 'ar' }
);
assert.ok(soloMsg.includes('غائب'), 'L18: a 1:1 absence recorded only as overall attendance shows the absence warning');
const groupOverallAbsentLesson: any = {
  id: 'grp1', groupId: 'grp_1', date: '2026-11-01', time: '16:00',
  type: 'online', status: 'completed',
  report: { attendanceStatus: 'absent', arabicTopicsExplained: 'Akkusativ' }
};
const groupMsg = buildQueueMessageForStudent(mockStudent, groupOverallAbsentLesson, mockProfile, {
  templateType: 'egyptian', group: mockGroup, language: 'ar'
});
assert.ok(!groupMsg.includes('غائب'), 'L18: a group lesson still ignores the overall fallback (per-student map rules it)');

// --- N9-L2: a report-mode group send never marks reports sent. ---
assert.ok(
  modal.includes("if (!morningMode) {") && modal.includes('N9-L2'),
  'L2: handleConfirmGroupSent returns early in report mode'
);
assert.ok(
  modal.includes('تذكير فقط — تقارير الطلاب لن تُسجَّل كمرسلة'),
  'L2: the report-mode group confirm dialog says reports are NOT marked sent'
);
const confirmGroupBody = modal.slice(modal.indexOf('const handleConfirmGroupSent'));
assert.ok(
  confirmGroupBody.slice(0, confirmGroupBody.indexOf('const newSent')).includes('return;'),
  'L2: the non-morning path returns before any sentMap write'
);

// --- N9-L3: 'all' mode uses the latest completed/reported lesson. ---
assert.ok(
  modal.includes('findLatestEligiblePreviousLesson(') &&
  modal.includes("time: '23:59'") &&
  modal.includes('requireCompletedOrReported: true'),
  'L3: all-mode maps each group student to the latest completed/reported lesson (end-of-today probe)'
);
assert.ok(
  modal.includes('skippedNoReportStudents'),
  'L3: students with no such lesson are left out and counted'
);
assert.ok(
  !modal.includes("find(l => !l.deleted && l.groupId === st.groupId)"),
  'L3: the newest-stored-lesson lookup is gone'
);

// --- N9-L4: no dispatch record under a projected/synthetic id. ---
assert.ok(
  modal.includes("lessonId.startsWith('proj_') || lessonId.startsWith('queue_synthetic_')"),
  'L4: single confirm skips the dispatch record for projected/synthetic lessons'
);
assert.ok(
  modal.includes("stLesson.id.startsWith('proj_') || stLesson.id.startsWith('queue_synthetic_')"),
  'L4: mark-all excludes projected/synthetic students'
);
assert.ok(modal.includes('skippedProjected'), 'L4: mark-all reports how many were skipped');

// --- N9-L8: saved phone copies are keyed by student id. ---
assert.ok(modal.includes('Queue_Report_${activeStudent.id}_'), 'L8: queue report files carry the student id');
assert.ok(modal.includes('Morning_Reminder_${activeStudent.id}_'), 'L8: morning reminder files carry the student id');
assert.ok(modal.includes('Queue_Report_MCP_${entry.studentId}_'), 'L8: MCP queue report files carry the student id');
assert.ok(
  read('src/utils/reportCardShare.ts').includes('Report_Card_${input.student.id}_'),
  'L8: report-card PNG files carry the student id in individual mode'
);

// --- N9-L19: {المجموعة} resolves per student, not per modal. ---
assert.ok(
  modal.includes("(groups || []).find(g => g.id === lesson.groupId) || targetGroup"),
  'L19: the custom-template group is resolved from the student lesson'
);

console.log('ninthLQueue: all checks passed');
