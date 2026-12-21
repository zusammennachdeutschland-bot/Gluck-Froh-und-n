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
import { escapeCsvCell, escapeIcsText } from '../utils/exportUtils';

/** Review23 ROUND27 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round27SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

const H = 'https' + '://';
const T = 'TOK' + 'ENVALUE9abcdef';
const host = (...p: string[]) => p.join('.');

// 1) Backup core fields R26 did not reach spread raw via ...g/...s/...l:
// student paymentPlan ('Custom-Bundle' missed === 'custom_bundle') and
// string money/count fields (concatenated in sums), group mode +
// javascript:/file: zoom/meet/WhatsApp links + string duration, lesson
// string amounts/duration/totalSessions + javascript: meetingLink, and
// report attendance/homework/payment statuses + per-student maps kept
// case/Arabic spellings exact-match consumers miss. Certificate
// type/template case spellings and lowercase finance currency too.
{
  const v: any = validateAndSanitizeBackupPayload({
    version: 2,
    groups: [{ id: 'g1', name: 'A', mode: 'Online',
      zoomLink: 'javascript:alert(1)', meetLink: 'file:///etc/passwd',
      whatsAppGroupLink: 'javascript:x', lessonDurationMinutes: '90',
      duration: '60', color: { x: 1 } }],
    students: [
      { id: 's1', name: 'A', paymentPlan: 'Custom-Bundle',
        pricePerLesson: '150', bundleSize: '8', customBundlePrice: '1000',
        advanceBalance: '-50', monthlyFee: '600', packageProgress: '3',
        totalLessonsCount: '20' },
      { id: 's2', name: 'B', paymentPlan: 'بالحصة' },
      { id: 's3', name: 'C', paymentPlan: '4 Lessons' },
    ],
    lessons: [{ id: 'l1', date: '2026-12-22', status: 'scheduled',
      durationMinutes: '90', amountDue: '150', amountPaid: '100',
      totalSessionsInPackage: '8', meetingLink: 'javascript:x',
      report: { attendanceStatus: 'Present', homeworkStatus: 'Completed',
        studentAttendance: { s1: 'Absent', s2: 'حاضر', s3: 'متأخر' },
        studentHomeworkDone: { s1: 'Yes', s2: 'نعم', s3: 'لا' },
        paymentStatus: 'Paid', amountPaid: '100' } }],
    certificates: [{ id: 'c1', certificateType: 'Outstanding Achievement',
      template: 'Royal-Emerald' }],
    financeAccounts: [{ id: 'a1', currency: 'egp' }],
  });
  const g = v.data.groups[0];
  assert.equal(g.mode, 'online');
  assert.equal(g.zoomLink, undefined);
  assert.equal(g.meetLink, undefined);
  assert.equal(g.whatsAppGroupLink, undefined);
  assert.equal(g.lessonDurationMinutes, 90);
  assert.equal(g.duration, 60);
  assert.equal(typeof g.color, 'string');
  assert.deepEqual(v.data.students.map((s: any) => s.paymentPlan),
    ['custom_bundle', 'per_lesson', '4_lessons']);
  const s = v.data.students[0];
  assert.deepEqual(
    [s.pricePerLesson, s.bundleSize, s.customBundlePrice,
     s.advanceBalance, s.monthlyFee, s.packageProgress,
     s.totalLessonsCount],
    [150, 8, 1000, -50, 600, 3, 20]);
  const l = v.data.lessons[0];
  assert.deepEqual(
    [l.durationMinutes, l.amountDue, l.amountPaid,
     l.totalSessionsInPackage, l.meetingLink],
    [90, 150, 100, 8, undefined]);
  assert.equal(l.report.attendanceStatus, 'present');
  assert.equal(l.report.homeworkStatus, 'completed');
  assert.deepEqual(l.report.studentAttendance,
    { s1: 'absent', s2: 'present', s3: 'late' });
  assert.deepEqual(l.report.studentHomeworkDone,
    { s1: 'yes', s2: 'yes', s3: 'no' });
  assert.equal(l.report.paymentStatus, 'paid');
  assert.equal(l.report.amountPaid, 100);
  assert.equal(v.data.certificates[0].certificateType,
    'outstanding_achievement');
  assert.equal(v.data.certificates[0].template, 'royal_emerald');
  assert.equal(v.data.financeAccounts[0].currency, 'EGP');
}

// 2) Supervision: booklet تم جزئياً/منجز جزئياً, weekly-plan
// بانتظار التأكيد/قيد المراجعة/تمت المراجعة, stage-report
// تمت مشاركته, parent-complaint تم التواصل, staff تأخير عن الحصة and
// planned-visit زيارة ملغية/أعيد جدولتها reset to defaults; action-plan
// تم الانتهاء/انتهى/أغلقت restored ACTIVE.
{
  const school: any = sanitizeSchoolSettings({
    bookletObservations: [{ status: 'تم جزئياً' }, { status: 'منجز جزئياً' }],
    weeklyPlanStatuses: [
      { status: 'بانتظار التأكيد' }, { status: 'قيد المراجعة' },
      { status: 'تمت المراجعة' },
    ],
    stageReports: [{ status: 'تمت مشاركته' }],
    parentComplaints: [{ status: 'تم التواصل' }],
    staffAttendanceRecords: [{ type: 'تأخير عن الحصة' }],
    termVisitPlannerSettings: { plannedVisits: [
      { status: 'زيارة ملغية' }, { status: 'أعيد جدولتها' },
    ] },
  });
  assert.deepEqual(school.bookletObservations.map((x: any) => x.status),
    ['partially_completed', 'partially_completed']);
  assert.deepEqual(school.weeklyPlanStatuses.map((x: any) => x.status),
    ['sent', 'sent', 'confirmed']);
  assert.deepEqual(school.stageReports.map((x: any) => x.status), ['sent']);
  assert.deepEqual(school.parentComplaints.map((x: any) => x.status),
    ['in_progress']);
  assert.deepEqual(school.staffAttendanceRecords.map((x: any) => x.type),
    ['late_arrival']);
  assert.deepEqual(
    school.termVisitPlannerSettings.plannedVisits.map((x: any) => x.status),
    ['cancelled', 'rescheduled']);
  assert.deepEqual(
    ['تم الانتهاء', 'انتهى', 'أغلقت']
      .map((x) => sanitizeActionPlanRecord({ status: x }, 0).status),
    ['RESOLVED', 'RESOLVED', 'RESOLVED']);
}

// 3) MCP keys: bare contact channels (mobile/telephone/cell/email/
// username/handle), relative-prefixed channels (siblingPhone,
// grandmotherEmail, auntMobile), answer-guide/rubric/response variants,
// hidden/personal/staff/manager notes, *Uri and the worksheet/exam/
// booking/schedule/result/attendance/payment/checkout link family, and
// ssn/driver-license/card-holder/card-expiry survived.
{
  const out: any = stripCreds({
    mobile: 'x', telephone: 'x', cell: 'x', email: 'x',
    username: 'x', handle: 'x',
    siblingPhone: 'x', unclePhone: 'x', relativePhone: 'x',
    driverPhone: 'x', grandmotherEmail: 'x', auntMobile: 'x',
    answerGuide: 'x', solutionGuide: 'x', markingKey: 'x',
    answerRubric: 'x', correctResponses: 'x', expectedResponses: 'x',
    modelResponses: 'x', solutionKey: 'x', answerSheet: 'x',
    hiddenNote: 'x', personalNote: 'x', staffNote: 'x',
    managerNote: 'x', directorNote: 'x', counselorNote: 'x',
    classroomUri: 'x', portalUri: 'x',
    worksheetLink: 'x', examLink: 'x', quizLink: 'x', formLink: 'x',
    bookingLink: 'x', scheduleLink: 'x', timetableLink: 'x',
    resultLink: 'x', attendanceLink: 'x',
    paymentUrl: 'x', checkoutUrl: 'x', receiptUrl: 'x',
    contractUrl: 'x', registrationUrl: 'x', enrollmentUrl: 'x',
    ssn: 'x', socialSecurityNumber: 'x', driverLicense: 'x',
    cardHolder: 'x', cardExpiry: 'x',
    name: 'keep', headphone: 'keep', microphone: 'keep',
    emailVerified: true, phoneEnabled: true,
    avatarUrl: 'keep', imageUrl: 'keep', websiteUrl: 'keep',
    helpUrl: 'keep', noteText: 'keep', answerCount: 2,
  });
  assert.deepEqual(out, {
    name: 'keep', headphone: 'keep', microphone: 'keep',
    emailVerified: true, phoneEnabled: true,
    avatarUrl: 'keep', imageUrl: 'keep', websiteUrl: 'keep',
    helpUrl: 'keep', noteText: 'keep', answerCount: 2,
  }, 'contact/answer/note/link/id keys stripped, innocents kept');
  const pending: any = redactPendingCommandDetails({
    grandmotherEmail: 'x', worksheetLink: 'x',
  });
  assert.equal(pending.grandmotherEmail, '[redacted]');
  assert.equal(pending.worksheetLink, '[redacted]');
}

// 4) MCP free-text labels: كود المحاضرة / كود الفصل / رمز الفصل /
// كود الطالب, payment/identity destinations (رقم الحساب البنكي /
// رقم البطاقة / الرقم القومي / رقم جواز السفر), German
// Zugangslink/Einladungslink/Beitrittslink and English
// classroom/course/lesson/student/portal/homework/session/group code
// leaked whole.
{
  for (const s of [
    `كود المحاضرة ${T}`, `كود الفصل ${T}`, `رمز الفصل ${T}`,
    `كود الطالب ${T}`, `رقم الحساب البنكي ${T}`, `رقم البطاقة ${T}`,
    `الرقم القومي ${T}`, `رقم جواز السفر ${T}`,
    `Zugangslink ${T}`, `Einladungslink ${T}`, `Beitrittslink ${T}`,
    `classroom code ${T}`, `course code ${T}`, `lesson code ${T}`,
    `student code ${T}`, `portal code ${T}`, `homework code ${T}`,
    `session code ${T}`, `group code ${T}`,
  ]) {
    assert.ok(!redactLinks(s).includes(T), `label redacted: ${s.slice(0, 40)}`);
  }
  assert.equal(redactLinks('classroom code required'),
    'classroom code required');
}

// 5) MCP free text: anyone-with-link token paths beyond R26
// (/calendar/ /drive/ /file/ /worksheet/ /exam/ /booking/ /schedule/
// /result/ /attendance/ /payment/ /checkout/ /registration/ …) and
// credential query params (?calendar=/?drive=/?login=/?verify=/
// ?confirm=/?activate=/?reset=/?magic= …) leaked whole.
{
  for (const path of [
    'calendar', 'drive', 'file', 'worksheet', 'exam', 'quiz', 'form',
    'booking', 'schedule', 'timetable', 'result', 'attendance',
    'payment', 'checkout', 'receipt', 'contract', 'registration',
    'enrollment',
  ]) {
    const url = H + host('example', 'com') + '/' + path + '/' + T;
    assert.ok(!redactLinks(`link ${url} end`).includes(T),
      `token path redacted: /${path}/`);
  }
  for (const param of [
    'calendar', 'drive', 'login', 'verify', 'confirm', 'activate',
    'reset', 'magic', 'worksheet', 'exam', 'booking', 'schedule',
    'result', 'attendance', 'payment', 'checkout', 'registration',
    'enrollment',
  ]) {
    const url = H + host('example', 'com') + '/?' + param + '=' + T;
    assert.ok(!redactLinks(`link ${url} end`).includes(T),
      `credential query param redacted: ?${param}=`);
  }
  assert.equal(redactLinks(H + host('example', 'com') + '/calendar/home'),
    H + host('example', 'com') + '/calendar/home');
}

// 6) Settings search: single-letter ل/ك clitics (لزوم/كزوم/لنسخ — R26
// stripped و/ف/ب only) and transliterations غوغل/قوقل (Google),
// ايميل (email), تلغرام (Telegram), غراين (Grain) never matched.
{
  const zoom = { title: 'Zoom', description: '', keywords: 'زووم' };
  assert.equal(matchesSettingsSearch(zoom, 'لزوم'), true);
  assert.equal(matchesSettingsSearch(zoom, 'كزوم'), true);
  assert.equal(matchesSettingsSearch(
    { title: 'Backup', description: '', keywords: 'نسخ احتياطي' },
    'لنسخ'), true);
  assert.equal(matchesSettingsSearch(
    { title: 'Google', description: '', keywords: 'google جوجل' },
    'غوغل'), true);
  assert.equal(matchesSettingsSearch(
    { title: 'Google', description: '', keywords: 'google جوجل' },
    'قوقل'), true);
  assert.equal(matchesSettingsSearch(
    { title: 'Profile', description: '', keywords: 'email' },
    'ايميل'), true);
  assert.equal(matchesSettingsSearch(
    { title: 'Telegram', description: '', keywords: 'telegram' },
    'تلغرام'), true);
  assert.equal(matchesSettingsSearch(
    { title: 'Grain', description: '', keywords: 'grain جراين' },
    'غراين'), true);
  assert.equal(matchesSettingsSearch(zoom, 'لنسخ'), false);
}

// 7) Export guards: format/invisible prefixes beyond R26 (Arabic
// end-of-ayah mark, currency/format signs, unassigned specials,
// tag-plane U+E0000/E0080, musical begin-beam, hieroglyph format,
// Hangul/Braille blanks, Khmer inherent, object-replacement) hid a CSV
// formula starter, and format chars (ALM/ZWSP/LRM/RLM/WJ/soft-hyphen/
// tag/annotation/invisible operators) survived ICS text.
{
  for (const cp of [0x061D, 0x0890, 0x0891, 0x08E2, 0x180F, 0xFFF0,
    0xFFF8, 0x2065, 0xE0000, 0xE0002, 0xE0080, 0xE00FF, 0x1D173,
    0x1D17A, 0x13430, 0x13438, 0x115F, 0x1160, 0x17B4, 0x17B5,
    0x2800, 0x3164, 0xFFA0, 0xFFFC]) {
    assert.ok(
      escapeCsvCell(`${String.fromCodePoint(cp)}=SUM(A1)`).includes("'"),
      `invisible prefix guarded: U+${cp.toString(16)}`);
  }
  assert.equal(escapeCsvCell('normal'), 'normal');
  assert.equal(
    escapeIcsText('a\u061Cb\u200Bc\u200Ed\u200Fe\u2060f\u00ADg'
      + '\u{E0001}h\u{E0020}i\uFFF9j\u2061k'),
    'abcdefghijk');
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 8) Backup password pasted with bidi/tag format chars + Arabic-Indic
// digits + fullwidth letters together read as wrong password — the
// R26 combined variant stripped zero-width/NBSP only.
(async () => {
  const enc = await encryptBackupData({ students: [] }, 'pw123456');
  assert.deepEqual(
    await decryptBackupData(enc, '\u202Aｐｗ١٢٣٤٥٦\u{E0001}\u2066'),
    { students: [] }, 'bidi/tag/digit/fullwidth-mangled password decrypts');
  console.log('review23Round27SettingsMcp: all assertions passed');
})().catch((e) => { console.error(e); process.exit(1); });
