import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  accompanyReportSend,
  buildLessonReportCardData,
  reportCardModeForPath,
  reportTextFitsCaption,
  REPORT_CAPTION_SAFE_LIMIT
} from '../utils/reportCardShare.js';

// Report card with ALL reports (Abdo 2026-12-10). Pins: every report
// send path carries a card, reminders/payment do not, group card has
// no per-student evaluation, image failure/cancel never blocks or
// duplicates the text send.

assert.equal(reportCardModeForPath('individual-parent'), 'individual');
assert.equal(reportCardModeForPath('individual-student'), 'individual');
assert.equal(reportCardModeForPath('group-report'), 'group');
assert.equal(reportCardModeForPath('dispatch-queue'), 'individual');
assert.equal(reportCardModeForPath('dispatch-pending-report'), 'individual');
assert.equal(reportCardModeForPath('parent-summary'), 'individual');
assert.equal(reportCardModeForPath('morning-reminder'), null, 'morning reminder is not a report');
assert.equal(reportCardModeForPath('group-reminder'), null, 'group reminder is not a report');
assert.equal(reportCardModeForPath('payment-reminder'), null, 'payment reminder is not a report');

const lesson: any = {
  id: 'les1', groupId: 'g1', groupName: 'Bana und Layan', title: 'Bana und Layan',
  date: '2026-12-10', time: '17:30', type: 'online', grade: '5',
  report: {
    arabicTopicsExplained: 'Akkusativ',
    arabicHomeworkRequired: 'حل التدريبات',
    studentAttendance: { s1: 'present', s2: 'absent' },
    studentHomeworkDone: { s1: 'yes', s2: 'no' },
    studentPerformance: {
      // N9-L12: three rated skills, so stars may show (fewer than 3 hides
      // them — see ninthLReports.test.ts). Avg (8+10+9)/3 = 9 → 5★.
      s1: { participationScore: 8, understandingScore: 10, speakingScore: 9 },
      s2: { participationScore: 2, understandingScore: 2 }
    }
  }
};
const students: any[] = [
  { id: 's1', name: 'Bana', groupId: 'g1' },
  { id: 's2', name: 'Layan', groupId: 'g1' }
];
const group: any = { id: 'g1', name: 'Bana und Layan', grade: '5', type: 'online' };

const individual = buildLessonReportCardData({
  lesson, group, students, student: students[0], mode: 'individual'
});
assert.equal(individual.title, 'Bana', 'individual card is the student');
assert.equal(individual.attendanceLabel, '1 / 1');
assert.equal(individual.homeworkPctLabel, '100%', 'only own homework');
assert.equal(individual.stars, 5, 'only own scores (9/10), sibling 2/10 excluded');
assert.equal(individual.topic, 'Akkusativ');
assert.ok(individual.dateLabel.includes('10/12/2026'));

const groupCard = buildLessonReportCardData({ lesson, group, students, mode: 'group' });
assert.equal(groupCard.title, 'Bana und Layan', 'group card is the group');
assert.equal(groupCard.attendanceLabel, '1 / 2', 'aggregate attendance only');
assert.equal(groupCard.stars, 0, 'no evaluation on group card');
assert.equal(groupCard.ratingLabel, '');
assert.equal(groupCard.homeworkPctLabel, '', 'no homework % on group card');

// Orchestration: image first, text exactly once, any outcome.
for (const outcome of ['shared', 'cancelled', 'downloaded', 'failed'] as const) {
  const order: string[] = [];
  const result = await accompanyReportSend(
    async () => { order.push('image'); return outcome; },
    () => { order.push('text'); }
  );
  assert.equal(result, outcome);
  assert.deepEqual(order, ['image', 'text'], `${outcome}: text still opens once`);
}
{
  const order: string[] = [];
  const result = await accompanyReportSend(
    async () => { order.push('image'); throw new Error('boom'); },
    () => { order.push('text'); }
  );
  assert.equal(result, 'failed');
  assert.deepEqual(order, ['image', 'text'], 'throwing image step never blocks text');
}

// Caption: fits safely under WhatsApp 1024 -> one message.
assert.equal(reportTextFitsCaption('x'.repeat(REPORT_CAPTION_SAFE_LIMIT)), true);
assert.equal(reportTextFitsCaption('x'.repeat(REPORT_CAPTION_SAFE_LIMIT + 1)), false);
assert.equal(reportTextFitsCaption(''), false);
assert.equal(reportTextFitsCaption(undefined), false);
{
  const order: string[] = [];
  const result = await accompanyReportSend(
    async () => { order.push('image+caption'); return 'shared-caption'; },
    () => { order.push('text'); }
  );
  assert.equal(result, 'shared-caption');
  assert.deepEqual(order, ['image+caption'], 'caption ride = no second text message');
}

// Wiring pins per send path.
const read = (p: string) => fs.readFileSync(path.resolve(process.cwd(), p), 'utf8');
const modal = read('src/components/ArabicParentReportModal.tsx');
assert.ok(modal.includes("shareCardForSend('student', studentTextToSend,"), 'student send carries card+caption text+phone');
assert.ok(modal.includes("shareCardForSend('group', groupText, undefined, effectiveGroupLink"), 'group report carries group card+caption text+invite link');
assert.ok(modal.includes("shareCardForSend('parent', parentTextToSend, parentPhone)"), 'parent send carries card+caption text+phone');
assert.equal((modal.match(/accompanyReportSend/g) || []).length, 4, 'import + 3 sends, no duplicates');

const queue = read('src/components/WhatsAppDispatchQueueModal.tsx');
assert.ok(queue.includes("entry.kind === 'parent_report'"), 'pending report carries card, payment does not');
assert.ok(queue.includes('if (morningMode)'), 'morning reminder send stays card-free');
assert.equal((queue.match(/accompanyReportSend/g) || []).length, 3, 'import + queue + pending');

const summary = read('src/components/ParentSummaryModal.tsx');
assert.ok(summary.includes('accompanyReportSend'), 'parent summary send carries card');

console.log('reportCardAllReports20261210: all checks passed');
