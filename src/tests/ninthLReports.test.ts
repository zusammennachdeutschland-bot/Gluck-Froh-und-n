import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  resolveEffectiveLessonPaid,
  findStudentsMissingGrades
} from '../utils/lessonUtils.js';
import {
  buildReportCardData,
  buildReportCardSvg,
  wrapCardText,
  MIN_RATED_SKILLS_FOR_STARS
} from '../utils/reportCardImage.js';
import { buildLessonReportCardData } from '../utils/reportCardShare.js';

// Ninth-pass fixes, lessons/reports area (N9-L1, L5, L6, L7, L12, L13, L16, L17).

const read = (p: string) => fs.readFileSync(path.resolve(process.cwd(), p), 'utf8');
const reportsView = read('src/components/ReportsView.tsx');
const lessonControlModal = read('src/components/LessonControlModal.tsx');
const grainTitlePicker = read('src/components/GrainTitlePicker.tsx');
const appContext = read('src/context/AppContext.tsx');

// --- N9-L1: group "mark as paid" settles every student, not one share. ---
// Review12 #2 supersedes the raw loop: only owing, present, joined students
// are billed (partial tops up remainder), still one call per target student.
assert.ok(
  reportsView.includes("targets.forEach(t => updateLessonPaymentStatus(lesson.id, 'paid', t.amount, undefined, t.studentId))"),
  'L1: group mark-as-paid loops per owing target student with targetStudentId'
);
// Integrator finisher: pin updated to sanitised/normalised form; rule unchanged.
assert.ok(
  reportsView.includes("amountPaid: (money21(l.amountPaid)) + newMoney"),
  'L1: optimistic local total adds only newly collected money'
);
assert.ok(
  reportsView.includes('This group has no active students'),
  'L1: a group with no active students cannot be marked paid (no orphan record)'
);

// --- N9-L5: a fully exempted group lesson survives its first report save. ---
const onlineLesson: any = {
  type: 'online', status: 'completed', paymentStatus: 'exempted',
  studentPayments: {
    s1: { status: 'exempted', amount: 0 },
    s2: { status: 'exempted', amount: 0 }
  },
  report: { paymentStatus: 'exempted' }
};
assert.equal(
  resolveEffectiveLessonPaid(onlineLesson, ['s1', 's2']),
  true,
  'L5: all-exempted entries read as settled, not pending'
);
assert.equal(
  resolveEffectiveLessonPaid(
    { ...onlineLesson, studentPayments: { s1: { status: 'exempted' }, s2: { status: 'pending' } } },
    ['s1', 's2']
  ),
  false,
  'L5: exempted + pending is NOT fully settled'
);
assert.ok(
  lessonControlModal.includes("statuses.every(s => s === 'exempted')) return 'exempted'"),
  'L5: the report-save derivation preserves top-level exempted'
);
assert.ok(
  lessonControlModal.includes('multiStudentPaymentStatus'),
  'L5: the multi-student derivation uses the exempted-aware value'
);

// --- N9-L6: report-card SVG grows with its content; no footer collision. ---
const maxCard = buildReportCardData({
  title: 'Bana und Layan und Arwa und Fairoz und Lojain',
  dateLabel: 'الخميس 10/12/2026', grade: 5, isOnline: true,
  topic: 'Akkusativ mit bestimmten Artikeln und Präpositionen im Satz und Wortschatz',
  homework: 'حل تدريبات الدرس من صفحة خمسة وثلاثين إلى صفحة أربعين مع مراجعة الكلمات الجديدة كلها',
  presentCount: 5, totalCount: 5,
  homeworkDoneCount: 4, homeworkTotalCount: 5,
  averageScore10: 8, ratedSkillCount: 5
});
assert.equal(maxCard.stars, 4, 'L6 fixture: max-content card keeps its stars');
const maxSvg = buildReportCardSvg(maxCard);
const svgHeight = Number(maxSvg.match(/<svg[^>]*height="(\d+)"/)?.[1]);
const cardRect = maxSvg.match(/<rect x="70" y="(\d+)" width="940" height="(\d+)" rx="40" fill="#faf7ef"\/>/);
assert.ok(cardRect, 'L6: the white card rect is present');
const cardBottom = Number(cardRect![1]) + Number(cardRect![2]);
assert.ok(svgHeight > 1350, `L6: a full card grows the canvas (got H=${svgHeight}, was fixed 1350)`);
assert.ok(cardBottom <= svgHeight - 170, `L6: card bottom (${cardBottom}) clears the footer band (H-170=${svgHeight - 170})`);
assert.ok(!maxSvg.includes('NaN'), 'L6: no NaN in the grown card');
// A minimal card keeps the classic 1350 height.
const minSvg = buildReportCardSvg(buildReportCardData({ title: 'X', isOnline: false }));
assert.equal(Number(minSvg.match(/<svg[^>]*height="(\d+)"/)?.[1]), 1350, 'L6: a small card stays 1350 tall');
// A single over-long word is chunked, never overflows horizontally.
const longWordLines = wrapCardText('x'.repeat(100), 30, 3);
assert.ok(longWordLines.every(l => l.length <= 30), 'L6: every wrapped line respects the char budget');
assert.ok(longWordLines.length <= 3, 'L6: line cap still applies');

// --- N9-L7: the -1 "no dictation/exam" sentinel is not a grade. ---
const gaps = findStudentsMissingGrades(
  [{ id: 's1', name: 'Bana' }, { id: 's2', name: 'Layan' }, { id: 's3', name: 'Arwa' }],
  {},
  { s1: -1, s2: 8 },
  { s1: -1 },
  {}
);
assert.deepEqual(
  gaps.map(g => g.studentId),
  ['s1', 's3'],
  'L7: -1 dictation + -1 exam + no rating is a gap; a real 8 is not'
);
assert.deepEqual(
  findStudentsMissingGrades(
    [{ id: 's1', name: 'Bana' }],
    { s1: 'absent' },
    { s1: -1 },
    { s1: -1 },
    {}
  ),
  [],
  'L7: absent students are still excluded'
);

// --- N9-L12: stars need coverage — one rated skill is never 5★. ---
assert.equal(MIN_RATED_SKILLS_FOR_STARS, 3, 'L12: minimum rated-skill count is 3');
assert.equal(
  buildReportCardData({ title: 'T', isOnline: true, averageScore10: 10, ratedSkillCount: 1 }).stars,
  0,
  'L12: a single 10/10 skill hides the stars'
);
assert.equal(
  buildReportCardData({ title: 'T', isOnline: true, averageScore10: 10, ratedSkillCount: 2 }).stars,
  0,
  'L12: two rated skills still hide the stars'
);
assert.equal(
  buildReportCardData({ title: 'T', isOnline: true, averageScore10: 9, ratedSkillCount: 3 }).stars,
  5,
  'L12: three rated skills at 9/10 show 5 stars'
);
assert.equal(
  buildReportCardData({ title: 'T', isOnline: true, averageScore10: 8 }).stars,
  4,
  'L12: legacy callers without a count keep the old stars-from-average behaviour'
);
const cardLesson: any = {
  id: 'les1', groupId: 'g1', groupName: 'Bana und Layan', title: 'Bana und Layan',
  date: '2026-12-10', time: '17:30', type: 'online', grade: '5',
  report: {
    arabicTopicsExplained: 'Akkusativ',
    arabicHomeworkRequired: 'حل التدريبات',
    studentAttendance: { s1: 'present' },
    studentHomeworkDone: { s1: 'yes' },
    studentPerformance: { s1: { participationScore: 8, understandingScore: 10 } }
  }
};
const cardStudents: any[] = [{ id: 's1', name: 'Bana', groupId: 'g1' }];
const cardGroup: any = { id: 'g1', name: 'Bana und Layan', grade: '5', type: 'online' };
assert.equal(
  buildLessonReportCardData({ lesson: cardLesson, group: cardGroup, students: cardStudents, student: cardStudents[0], mode: 'individual' }).stars,
  0,
  'L12: an individual card from only 2 rated skills shows no stars'
);
assert.equal(
  buildLessonReportCardData({
    lesson: {
      ...cardLesson,
      report: {
        ...cardLesson.report,
        studentPerformance: { s1: { participationScore: 8, understandingScore: 10, speakingScore: 9 } }
      }
    },
    group: cardGroup, students: cardStudents, student: cardStudents[0], mode: 'individual'
  }).stars,
  5,
  'L12: the same card with 3 rated skills shows 5 stars'
);

// --- N9-L13: no fabricated grainMeta (2026-12-11 rebuild: the title
// auto-apply path that needed this guard is gone entirely — the picker
// never writes grainMeta or a lesson title from Grain any more, so there
// is no meta at all to fabricate). ---
assert.ok(
  !grainTitlePicker.includes('startTimestamp: new Date().toISOString()'),
  'L13: the picker never fabricates a recording start time'
);
assert.ok(
  !grainTitlePicker.includes('durationMinutes: selectedLesson.durationMinutes || 60'),
  'L13: the picker never fabricates a 60-minute duration'
);
assert.ok(
  !grainTitlePicker.includes('approvedSummary: opt'),
  'L13: the picker never writes an approved summary from a title pick'
);
assert.ok(
  !lessonControlModal.includes('...(selectedLesson.grainMeta || lessonGrainMeta || {}),'),
  'L13: the modal no longer merges an approved summary into grainMeta'
);

// --- N9-L16: ReportsView KPIs cannot go stale after mark-as-paid. ---
assert.ok(
  reportsView.includes('historyLoadedRef'),
  'L16: the historical load runs exactly once (no storage re-read racing the write)'
);
assert.ok(
  reportsView.includes('setLessons(prev => mergeReportRows(prev, activeLessons,'),
  'L16: local lessons refresh from context state directly after a change'
);
assert.ok(
  reportsView.includes('setPayments(prev => mergeReportRows(prev, activePayments,'),
  'L16: local payments refresh from context state directly after a change'
);

// --- N9-L17: saveLessonReport never flips an explicit pending entry paid. ---
assert.ok(
  !appContext.includes("reportPaidMoney && entryStatus === 'pending'"),
  'L17: the reportPaidMoney clause that re-paid explicit pending entries is gone'
);
assert.ok(
  appContext.includes('N9-L17'),
  'L17: the remaining fill rule is documented'
);

console.log('ninthLReports: all checks passed');
