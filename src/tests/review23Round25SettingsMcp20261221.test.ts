import assert from 'node:assert/strict';
import {
  sanitizeSchoolSettings, sanitizeActionPlanRecord,
  encryptBackupData, decryptBackupData,
  validateAndSanitizeBackupPayload,
} from '../utils/backupEngine';
import {
  __redactLiveLinksFromTextForTesting as redactLinks,
  __stripCredentialKeysForTesting as stripCreds,
  redactPendingCommandDetails,
} from '../api/mcpServer';
import { matchesSettingsSearch } from '../utils/settingsSearch';

/** Review23 ROUND25 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round25SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

const H = 'https' + '://';
const T = 'TOK' + 'ENVALUE9abcdef';
const host = (...p: string[]) => p.join('.');

// 1) Backup core collections: lesson/payment status gates were exact
// lowercase — 'Cancelled'/'COMPLETED'/'in-progress' and the Arabic
// states reset to scheduled (a cancelled lesson resurrected), and
// 'Paid'/'partially-paid'/'مدفوع' reset to pending (phantom debt).
// Lessons/payments/certificates/notifications also never normalized
// the tombstone spellings (isDeleted/deletedAt/status:'deleted'
// resurrected; deleted:'false' stayed a truthy string).
{
  const v: any = validateAndSanitizeBackupPayload({
    version: 2,
    lessons: [
      { id: 'l1', date: '2026-12-22', status: 'Cancelled' },
      { id: 'l2', date: '2026-12-22', status: 'COMPLETED' },
      { id: 'l3', date: '2026-12-22', status: 'ملغية' },
      { id: 'l4', date: '2026-12-22', status: 'in-progress' },
      { id: 'l5', date: '2026-12-22', status: 'deleted' },
      { id: 'l6', date: '2026-12-22', status: 'scheduled', isDeleted: true },
      { id: 'l7', date: '2026-12-22', status: 'مجدولة' },
      { id: 'l8', date: '2026-12-22', status: 'منقولة' },
      { id: 'l9', date: '2026-12-22', status: 'scheduled', deleted: 'false' },
    ],
    payments: [
      { id: 'p1', status: 'Paid' },
      { id: 'p2', status: 'مدفوع' },
      { id: 'p3', status: 'partially-paid' },
      { id: 'p4', status: 'not-paid' },
      { id: 'p5', status: 'معفي' },
      { id: 'p6', status: 'deleted' },
      { id: 'p7', status: 'مستحق' },
    ],
    certificates: [
      { id: 'c1', isDeleted: true },
      { id: 'c2', deleted: 'false' },
      { id: 'c3', deletedAt: '2026-01-01' },
    ],
    notifications: [
      { id: 'n1', title: 'a', isDeleted: true },
      { id: 'n2', title: 'b', deleted: 'false' },
    ],
  });
  assert.deepEqual(v.data.lessons.map((x: any) => x.status),
    ['cancelled', 'completed', 'cancelled', 'in_progress', 'scheduled',
     'scheduled', 'scheduled', 'moved', 'scheduled'],
    'lesson status spellings honoured');
  assert.deepEqual(v.data.lessons.map((x: any) => x.deleted),
    [false, false, false, false, true, true, false, false, false],
    'lesson tombstones honoured, deleted:false stays live');
  assert.deepEqual(v.data.payments.map((x: any) => x.status),
    ['paid', 'paid', 'partial', 'not_paid', 'exempted', 'pending', 'due'],
    'payment status spellings honoured');
  assert.deepEqual(v.data.payments.map((x: any) => x.deleted),
    [false, false, false, false, false, true, false],
    'payment tombstone honoured');
  assert.deepEqual(v.data.certificates.map((x: any) => x.deleted),
    [true, false, true], 'certificate tombstones honoured');
  assert.deepEqual(v.data.notifications.map((x: any) => x.deleted),
    [true, false], 'notification tombstones honoured');
}

// 2) Backup enum gates beyond the core collections were exact too:
// finance account/category/transaction types and recurring frequency
// (case/Arabic reset to cash/income/monthly — an expense restored as
// income), installment status/frequency ('Completed' restored
// active, 'MONTHLY' kept raw for exact-match consumers), school-note
// type ('Student'/طالب restored as a lesson note) and online group
// types (distance/e-learning/teams restored offline).
{
  const v: any = validateAndSanitizeBackupPayload({
    version: 2,
    financeAccounts: [
      { id: 'a1', type: 'Bank' }, { id: 'a2', type: 'محفظة' },
      { id: 'a3', type: 'credit-card' },
    ],
    financeCategories: [
      { id: 'f1', type: 'Expense' }, { id: 'f2', type: 'مصروف' },
      { id: 'f3', type: 'إيراد' },
    ],
    financeTransactions: [
      { id: 't1', type: 'EXPENSE', accountId: 'a1' },
      { id: 't2', type: 'مصروف', accountId: 'a1' },
      { id: 't3', type: 'تحويل', accountId: 'a1' },
    ],
    financeRecurring: [
      { id: 'r1', frequency: 'Weekly', accountId: 'a1' },
      { id: 'r2', frequency: 'شهري', accountId: 'a1' },
      { id: 'r3', frequency: 'سنوي', accountId: 'a1' },
    ],
    financeInstallments: [
      { id: 'i1', status: 'Completed', frequency: 'MONTHLY', accountId: 'a1' },
      { id: 'i2', status: 'متأخر', frequency: 'أسبوعي', accountId: 'a1' },
    ],
    schoolNotes: [
      { id: 's1', type: 'Student', text: 'x' },
      { id: 's2', type: 'طالب', text: 'y' },
      { id: 's3', type: 'فصل', text: 'z' },
    ],
    groups: [
      { id: 'g1', name: 'A', type: 'distance' },
      { id: 'g2', name: 'B', type: 'e-learning' },
      { id: 'g3', name: 'C', type: 'teams' },
      { id: 'g4', name: 'D', type: 'حضوري' },
    ],
  });
  assert.deepEqual(v.data.financeAccounts.map((x: any) => x.type),
    ['bank', 'wallet', 'credit']);
  assert.deepEqual(v.data.financeCategories.map((x: any) => x.type),
    ['expense', 'expense', 'income']);
  assert.deepEqual(v.data.financeTransactions.map((x: any) => x.type),
    ['expense', 'expense', 'transfer']);
  assert.deepEqual(v.data.financeRecurring.map((x: any) => x.frequency),
    ['weekly', 'monthly', 'yearly']);
  assert.deepEqual(
    v.data.financeInstallments.map((x: any) => [x.status, x.frequency]),
    [['completed', 'monthly'], ['overdue', 'weekly']]);
  assert.deepEqual(v.data.schoolNotes.map((x: any) => x.type),
    ['student', 'student', 'class']);
  assert.deepEqual(v.data.groups.map((x: any) => x.type),
    ['online', 'online', 'online', 'offline']);
}

// 3) MCP keys: prefixed mobile/telephone spellings
// (parentMobileNumber/guardianTelephone/emergencyContactNumber),
// home/work/office numbers, messenger ids (telegramId/whatsappId/
// signalNumber), work/personal/recovery/login emails, portal/
// homework/session codes, payment destinations under address/handle/
// swift/routing names, answer-key variants (answerText/modelSolution/
// markingScheme), plural/confidential notes and the anyone-with-link
// link family beyond R21 (classroom/course/lesson/session/calendar/
// drive/document/file/report/invoice/certificate links,
// attachmentUrl) survived the export strip.
{
  const out: any = stripCreds({
    parentMobileNumber: 'x', guardianTelephone: 'x',
    emergencyContactNumber: 'x', homeNumber: 'x', workNumber: 'x',
    officeNumber: 'x', telegramId: 'x', whatsappId: 'x',
    messengerId: 'x', signalNumber: 'x', viberNumber: 'x',
    workEmail: 'x', personalEmail: 'x', schoolEmail: 'x',
    backupEmail: 'x', recoveryEmail: 'x', loginEmail: 'x',
    userEmail: 'x', adminEmail: 'x',
    portalCode: 'x', homeworkCode: 'x', sessionCode: 'x',
    instapayAddress: 'x', instapayHandle: 'x', walletAddress: 'x',
    swiftCode: 'x', routingNumber: 'x',
    answerText: 'x', modelSolution: 'x', expectedSolution: 'x',
    markingScheme: 'x', solutionText: 'x', workedSolution: 'x',
    confidentialNote: 'x', sensitiveNote: 'x', internalNotes: 'x',
    privateNotes: 'x', adminNotes: 'x',
    classroomLink: 'x', courseLink: 'x', lessonLink: 'x',
    sessionLink: 'x', calendarLink: 'x', driveLink: 'x',
    documentLink: 'x', fileLink: 'x', attachmentUrl: 'x',
    documentUrl: 'x', reportLink: 'x', reportUrl: 'x',
    invoiceLink: 'x', certificateLink: 'x',
    name: 'keep', contactName: 'keep', answerCount: 3,
    noteText: 'keep', sessionNumber: 4, courseName: 'keep',
    reportTitle: 'keep', avatarUrl: 'keep',
  });
  assert.deepEqual(out, {
    name: 'keep', contactName: 'keep', answerCount: 3,
    noteText: 'keep', sessionNumber: 4, courseName: 'keep',
    reportTitle: 'keep', avatarUrl: 'keep',
  }, 'contact/code/payment/answer/note/link keys stripped, innocents kept');
  const pending: any = redactPendingCommandDetails({
    parentMobileNumber: '01001234567', portalCode: 'abc123',
  });
  assert.equal(pending.parentMobileNumber, '[redacted]');
  assert.equal(pending.portalCode, '[redacted]');
}

// 4) MCP free text: anyone-with-link token paths beyond R23/R24
// (classroom/course/lesson/report/certificate/invoice/document/
// folder/group/student/teacher/open/access/guest) and credential
// query params (?room=/?meeting=/?portal=/?homework=/?student=/
// ?parent=/?guest=) on a generic host leaked whole. Short
// dictionary paths stay.
{
  for (const path of [
    'classroom', 'course', 'lesson', 'report', 'certificate',
    'invoice', 'document', 'folder', 'group', 'student', 'teacher',
    'open', 'access', 'guest',
  ]) {
    const url = H + host('example', 'com') + '/' + path + '/' + T;
    assert.ok(!redactLinks(`link ${url} end`).includes(T),
      `generic token path redacted: /${path}/`);
  }
  for (const param of [
    'room', 'meeting', 'portal', 'homework', 'student', 'parent', 'guest',
  ]) {
    const url = H + host('example', 'com') + '/?' + param + '=' + T;
    assert.ok(!redactLinks(`link ${url} end`).includes(T),
      `credential query param redacted: ?${param}=`);
  }
  assert.equal(redactLinks(H + host('example', 'com') + '/lesson/class'),
    H + host('example', 'com') + '/lesson/class');
  assert.equal(redactLinks(H + host('example', 'com') + '/report/annual'),
    H + host('example', 'com') + '/report/annual');
}

// 5) MCP free-text labels: رمز الزوم / كود الزوم, English
// Zoom/meeting/room/class code X, 'password for the zoom meeting
// is X' and German 'Passwort für das Zoom-Meeting:' leaked whole.
// Descriptive values stay.
{
  for (const s of [
    `رمز الزوم ${T}`, `كود الزوم ${T}`, `رمز الدخول للزوم ${T}`,
    `Zoom code ${T}`, `meeting code ${T}`, `room code ${T}`,
    `class code ${T}`, `password for the zoom meeting is ${T}`,
    `Passwort für das Zoom-Meeting: ${T}`,
  ]) {
    assert.ok(!redactLinks(s).includes(T), `label redacted: ${s.slice(0, 40)}`);
  }
  assert.equal(redactLinks('Zoom code required'), 'Zoom code required');
  assert.equal(redactLinks('the meeting code is required'),
    'the meeting code is required');
}

// 6) Supervision enum synonyms R24 missed: feminine booklet states
// (مكتملة/جزئية), مؤكد/مشكلة weekly plans, تم إرساله/منشور stage
// reports, تم حلها complaints, تأخر staff type, حصص/period absence
// scope and بعذر/بدون عذر absence status (the exact display
// spellings), تمت/ألغيت/أجلت planned visits and تم/منتهية/مغلقة
// action plans all reset to defaults.
{
  const school: any = sanitizeSchoolSettings({
    bookletObservations: [{ status: 'مكتملة' }, { status: 'جزئية' }],
    weeklyPlanStatuses: [{ status: 'مؤكد' }, { status: 'مشكلة' }],
    stageReports: [{ status: 'تم إرساله' }, { status: 'منشور' }],
    parentComplaints: [{ status: 'تم حلها' }],
    staffAttendanceRecords: [
      { type: 'تأخر' },
      { type: 'absence', absenceScope: 'حصص', absenceStatus: 'بعذر' },
      { type: 'absence', absenceScope: 'period', absenceStatus: 'بدون عذر' },
      { type: 'absence', absenceScope: 'whole day' },
    ],
    termVisitPlannerSettings: {
      plannedVisits: [
        { status: 'تمت' }, { status: 'ألغيت' }, { status: 'أجلت' },
      ],
    },
  });
  assert.deepEqual(school.bookletObservations.map((x: any) => x.status),
    ['completed', 'partially_completed']);
  assert.deepEqual(school.weeklyPlanStatuses.map((x: any) => x.status),
    ['confirmed', 'issue']);
  assert.deepEqual(school.stageReports.map((x: any) => x.status),
    ['sent', 'sent']);
  assert.deepEqual(school.parentComplaints.map((x: any) => x.status),
    ['resolved']);
  assert.deepEqual(school.staffAttendanceRecords.map((x: any) => x.type),
    ['late_arrival', 'absence', 'absence', 'absence']);
  assert.deepEqual(
    school.staffAttendanceRecords.slice(1).map((x: any) => x.absenceScope),
    ['lesson_based', 'lesson_based', 'full_day']);
  assert.deepEqual(
    school.staffAttendanceRecords.slice(1, 3).map((x: any) => x.absenceStatus),
    ['excused', 'unexcused']);
  assert.deepEqual(
    school.termVisitPlannerSettings.plannedVisits.map((x: any) => x.status),
    ['completed', 'cancelled', 'rescheduled']);
  assert.deepEqual(
    ['تم', 'منتهية', 'مغلقة'].map(
      (st) => sanitizeActionPlanRecord({ status: st }, 0).status),
    ['RESOLVED', 'RESOLVED', 'RESOLVED']);
}

// 7) Settings search: Arabic clitic prefixes (بالزوم/والزوم/للنسخ/
// بالنسخة/للتيليجرام/للواي فاي/للإشعارات) never matched, and the
// درايف/كالندر transliterations were missing from the table.
{
  assert.equal(matchesSettingsSearch(
    { title: 'Zoom', description: '', keywords: 'زووم' }, 'بالزوم'), true);
  assert.equal(matchesSettingsSearch(
    { title: 'Zoom', description: '', keywords: 'زووم' }, 'والزوم'), true);
  assert.equal(matchesSettingsSearch(
    { title: 'Backup', description: '', keywords: 'نسخ احتياطي' },
    'للنسخ'), true);
  assert.equal(matchesSettingsSearch(
    { title: 'Backup', description: '', keywords: 'نسخ احتياطي' },
    'بالنسخة'), true);
  assert.equal(matchesSettingsSearch(
    { title: 'Telegram', description: '', keywords: 'تيليجرام' },
    'للتيليجرام'), true);
  assert.equal(matchesSettingsSearch(
    { title: 'Wi-Fi only', description: '', keywords: 'wifi' },
    'للواي فاي'), true);
  assert.equal(matchesSettingsSearch(
    { title: 'Notifications', description: '', keywords: 'إشعارات' },
    'للإشعارات'), true);
  assert.equal(matchesSettingsSearch(
    { title: 'Drive', description: '', keywords: 'ملفات' }, 'درايف'), true);
  assert.equal(matchesSettingsSearch(
    { title: 'Calendar', description: '', keywords: 'تقويم' },
    'كالندر'), true);
  assert.equal(matchesSettingsSearch(
    { title: 'Zoom', description: '', keywords: 'زووم' }, 'بالنسخ'), false);
}

// 8) Backup password pasted with an invisible zero-width/BOM
// character (chat round-trip) or a non-breaking space read as the
// wrong password.
(async () => {
  const enc = await encryptBackupData({ students: [] }, 'pw 123456');
  assert.deepEqual(await decryptBackupData(enc, 'pw 123456\u200b'),
    { students: [] }, 'zero-width-suffixed password decrypts');
  assert.deepEqual(await decryptBackupData(enc, '\ufeffpw 123456'),
    { students: [] }, 'BOM-prefixed password decrypts');
  assert.deepEqual(await decryptBackupData(enc, 'pw\u00a0123456'),
    { students: [] }, 'NBSP password decrypts');
  console.log('review23Round25SettingsMcp: all assertions passed');
})().catch((e) => { console.error(e); process.exit(1); });
