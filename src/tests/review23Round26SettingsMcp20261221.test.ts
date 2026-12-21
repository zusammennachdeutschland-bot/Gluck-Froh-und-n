import assert from 'node:assert/strict';
import {
  sanitizeSchoolSettings, encryptBackupData, decryptBackupData,
  validateAndSanitizeBackupPayload,
} from '../utils/backupEngine';
import {
  __redactLiveLinksFromTextForTesting as redactLinks,
  __stripCredentialKeysForTesting as stripCreds,
  redactPendingCommandDetails,
} from '../api/mcpServer';
import { matchesSettingsSearch } from '../utils/settingsSearch';
import { escapeCsvCell, escapeIcsText } from '../utils/exportUtils';

/** Review23 ROUND26 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round26SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

const H = 'https' + '://';
const T = 'TOK' + 'ENVALUE9abcdef';
const host = (...p: string[]) => p.join('.');

// 1) Backup core enum fields spread raw via ...g/...s/...l: group
// paymentModel/scheduleRecurrence/onlinePlatform/paymentCycle,
// student gender/contact types/paymentStatus/due-timing/recurrence,
// lesson type/paymentStatus/offline action/biweekly week, notification
// type and certificate language kept case/Arabic spellings that every
// exact-match consumer (=== 'package', === 'female', === 'ar') misses.
{
  const v: any = validateAndSanitizeBackupPayload({
    version: 2,
    groups: [
      { id: 'g1', name: 'A', paymentModel: 'Package',
        scheduleRecurrence: 'Biweekly_A', onlinePlatform: 'Meet',
        paymentCycle: 'Monthly' },
      { id: 'g2', name: 'B', paymentModel: 'باقة',
        scheduleRecurrence: 'كل أسبوعين', onlinePlatform: 'جوجل ميت',
        paymentCycle: 'شهري' },
      { id: 'g3', name: 'C', paymentModel: 'per-session',
        scheduleRecurrence: 'weekly', onlinePlatform: 'google-meet',
        paymentCycle: 'per-lesson' },
      { id: 'g4', name: 'D' },
    ],
    students: [
      { id: 's1', name: 'A', gender: 'Male', parentContactType: 'Username',
        studentContactType: 'PHONE', paymentStatus: 'Paid',
        paymentDueTiming: 'Upfront', scheduleRecurrence: 'Biweekly_B' },
      { id: 's2', name: 'B', gender: 'ذكر', paymentStatus: 'مدفوع',
        paymentDueTiming: 'عند الانتهاء' },
      { id: 's3', name: 'C', gender: 'أنثى' },
      { id: 's4', name: 'D', gender: 'F' },
      { id: 's5', name: 'E', gender: 'weiblich' },
      { id: 's6', name: 'F' },
    ],
    lessons: [
      { id: 'l1', date: '2026-12-22', status: 'scheduled', type: 'Online',
        paymentStatus: 'Paid', offlinePaymentAction: 'Paid_Now',
        biweeklyWeek: 'a', scheduleRecurrence: 'Biweekly_B' },
      { id: 'l2', date: '2026-12-22', status: 'scheduled', type: 'أونلاين',
        paymentStatus: 'مدفوع', offlinePaymentAction: 'دفع الآن' },
      { id: 'l3', date: '2026-12-22', status: 'scheduled', type: 'zoom',
        paymentStatus: 'partially-paid' },
    ],
    notifications: [
      { id: 'n1', title: 'x', type: 'Payment' },
      { id: 'n2', title: 'y', type: 'دفع' },
      { id: 'n3', title: 'z', type: 'Reminder' },
    ],
    certificates: [
      { id: 'c1', language: 'Arabic' },
      { id: 'c2', language: 'DE' },
      { id: 'c3', language: 'German' },
      { id: 'c4', language: 'عربي' },
    ],
  });
  assert.deepEqual(v.data.groups.map((g: any) => g.paymentModel),
    ['package', 'package', 'per_session', undefined]);
  assert.deepEqual(v.data.groups.map((g: any) => g.scheduleRecurrence),
    ['biweekly_a', 'biweekly_a', 'weekly', undefined]);
  assert.deepEqual(v.data.groups.map((g: any) => g.onlinePlatform),
    ['meet', 'meet', 'meet', undefined]);
  assert.deepEqual(v.data.groups.map((g: any) => g.paymentCycle),
    ['monthly', 'monthly', 'per_lesson', undefined]);
  assert.deepEqual(v.data.students.map((s: any) => s.gender),
    ['male', 'male', 'female', 'female', 'female', undefined]);
  assert.equal(v.data.students[0].parentContactType, 'username');
  assert.equal(v.data.students[0].studentContactType, 'phone');
  assert.deepEqual(v.data.students.slice(0, 2).map((s: any) => s.paymentStatus),
    ['paid', 'paid']);
  assert.deepEqual(v.data.students.slice(0, 2).map((s: any) => s.paymentDueTiming),
    ['upfront', 'on_completion']);
  assert.equal(v.data.students[0].scheduleRecurrence, 'biweekly_b');
  assert.deepEqual(v.data.lessons.map((l: any) => l.type),
    ['online', 'online', 'online']);
  assert.deepEqual(v.data.lessons.map((l: any) => l.paymentStatus),
    ['paid', 'paid', 'partial']);
  assert.deepEqual(v.data.lessons.slice(0, 2).map((l: any) => l.offlinePaymentAction),
    ['paid_now', 'paid_now']);
  assert.equal(v.data.lessons[0].biweeklyWeek, 'A');
  assert.equal(v.data.lessons[0].scheduleRecurrence, 'biweekly_b');
  assert.deepEqual(v.data.notifications.map((n: any) => n.type),
    ['payment', 'payment', 'reminder']);
  assert.deepEqual(v.data.certificates.map((c: any) => c.language),
    ['ar', 'de', 'de', 'ar']);
}

// 2) Supervision: weekly-plan تم التأكيد/يوجد مشكلة/لم ترسل and staff
// تأخير صباحي reset to not_sent/absence defaults.
{
  const school: any = sanitizeSchoolSettings({
    weeklyPlanStatuses: [
      { status: 'تم التأكيد' }, { status: 'يوجد مشكلة' },
      { status: 'لم ترسل' },
    ],
    staffAttendanceRecords: [{ type: 'تأخير صباحي' }],
  });
  assert.deepEqual(school.weeklyPlanStatuses.map((x: any) => x.status),
    ['confirmed', 'issue', 'not_sent']);
  assert.deepEqual(school.staffAttendanceRecords.map((x: any) => x.type),
    ['late_arrival']);
}

// 3) MCP keys: phone/cell spellings without the exact R23-R25 shapes
// (emergencyPhoneNumber, parentCell, home/work/office/schoolPhone),
// emergencyEmail, answer-text variants (expected/modelAnswerText,
// markingGuide), comment-family private notes, the anyone-with-link
// *Url family beyond R25 plus download/attachment/folder/guest/access/
// student/teacher/parent links, messenger/payment usernames and
// handles, and ibanValue/nationalIdNumber/passportId survived.
{
  const out: any = stripCreds({
    emergencyPhoneNumber: 'x', parentCell: 'x', fatherCellNumber: 'x',
    homePhone: 'x', workPhone: 'x', officePhone: 'x', schoolPhone: 'x',
    emergencyEmail: 'x',
    expectedAnswerText: 'x', modelAnswerText: 'x', markingGuide: 'x',
    privateComment: 'x', internalComment: 'x', teacherComment: 'x',
    confidentialComments: 'x',
    classroomUrl: 'x', courseUrl: 'x', lessonUrl: 'x', sessionUrl: 'x',
    calendarUrl: 'x', driveUrl: 'x', folderUrl: 'x', groupUrl: 'x',
    studentUrl: 'x', teacherUrl: 'x', guestUrl: 'x', accessUrl: 'x',
    openUrl: 'x', fileUrl: 'x', downloadUrl: 'x', downloadLink: 'x',
    attachmentLink: 'x', folderLink: 'x', guestLink: 'x',
    accessLink: 'x', openLink: 'x', studentLink: 'x', teacherLink: 'x',
    parentLink: 'x', guardianLink: 'x',
    messengerUsername: 'x', instapayUsername: 'x', walletUsername: 'x',
    paymentUsername: 'x', paymentHandle: 'x', paymentAddress: 'x',
    bankHandle: 'x', cashHandle: 'x',
    ibanValue: 'x', nationalIdNumber: 'x', passportId: 'x',
    name: 'keep', phoneEnabled: true, cellName: 'keep',
    commentCount: 2, downloadCount: 3, courseName: 'keep',
    avatarUrl: 'keep', imageUrl: 'keep',
  });
  assert.deepEqual(out, {
    name: 'keep', phoneEnabled: true, cellName: 'keep',
    commentCount: 2, downloadCount: 3, courseName: 'keep',
    avatarUrl: 'keep', imageUrl: 'keep',
  }, 'phone/answer/comment/link/payment/id keys stripped, innocents kept');
  const pending: any = redactPendingCommandDetails({
    emergencyPhoneNumber: '01001234567', classroomUrl: 'x',
  });
  assert.equal(pending.emergencyPhoneNumber, '[redacted]');
  assert.equal(pending.classroomUrl, '[redacted]');
}

// 4) MCP free-text labels: كود الدرس / رمز الغرفة / رمز الكلاس,
// German Zugangscode / Meeting-Code / Zoom-Code / Raumcode, payment
// destinations (رقم المحفظة / رقم انستاباي / حساب انستاباي /
// رقم فودافون كاش), كلمة سر الاجتماع (only الاجتماع was eaten,
// leaking the value) and رمز دخول الاجتماع leaked whole.
{
  for (const s of [
    `كود الدرس ${T}`, `رمز الغرفة ${T}`, `كود الغرفة ${T}`,
    `رمز الكلاس ${T}`, `Zugangscode ${T}`, `Zugangscode: ${T}`,
    `Meeting-Code ${T}`, `Zoom-Code: ${T}`, `Raumcode ${T}`,
    `رقم المحفظة ${T}`, `رقم انستاباي ${T}`, `حساب انستاباي ${T}`,
    `رقم فودافون كاش ${T}`, `كلمة سر الاجتماع ${T}`,
    `رمز دخول الاجتماع ${T}`,
  ]) {
    assert.ok(!redactLinks(s).includes(T), `label redacted: ${s.slice(0, 40)}`);
  }
  assert.equal(redactLinks('Zugangscode erforderlich'),
    'Zugangscode erforderlich');
}

// 5) MCP free text: compound anyone-with-link paths
// (/student-portal/, /homework-assignment/, /share-link/,
// /invite-link/, /join-meeting/), credential query params beyond
// R25 (?classroom=/?course=/?lesson=/?report=/?certificate=/
// ?document=/?folder=/?group=/?teacher=/?open=) and spaced key
// labels (secret key is / access key: / private key:) leaked whole.
{
  for (const path of [
    'student-portal', 'parent-portal', 'homework-assignment',
    'share-link', 'invite-link', 'join-meeting',
  ]) {
    const url = H + host('example', 'com') + '/' + path + '/' + T;
    assert.ok(!redactLinks(`link ${url} end`).includes(T),
      `compound token path redacted: /${path}/`);
  }
  for (const param of [
    'classroom', 'course', 'lesson', 'report', 'certificate',
    'document', 'folder', 'group', 'teacher', 'open',
  ]) {
    const url = H + host('example', 'com') + '/?' + param + '=' + T;
    assert.ok(!redactLinks(`link ${url} end`).includes(T),
      `credential query param redacted: ?${param}=`);
  }
  for (const s of [
    `secret key is ${T}`, `access key: ${T}`, `private key: ${T}`,
    `api key is ${T}`,
  ]) {
    assert.ok(!redactLinks(s).includes(T), `spaced key label: ${s.slice(0, 30)}`);
  }
  assert.equal(redactLinks(H + host('example', 'com') + '/student-portal/home'),
    H + host('example', 'com') + '/student-portal/home');
}

// 6) Settings search: single-letter clitics (وزوم/ونسخ/فزوم/بزوم/
// وإشعارات/وتيليجرام) and كالزوم never matched — R25 stripped only
// بال/وال/فال/لل.
{
  assert.equal(matchesSettingsSearch(
    { title: 'Zoom', description: '', keywords: 'زووم' }, 'وزوم'), true);
  assert.equal(matchesSettingsSearch(
    { title: 'Zoom', description: '', keywords: 'زووم' }, 'فزوم'), true);
  assert.equal(matchesSettingsSearch(
    { title: 'Zoom', description: '', keywords: 'زووم' }, 'كالزوم'), true);
  assert.equal(matchesSettingsSearch(
    { title: 'Backup', description: '', keywords: 'نسخ احتياطي' },
    'ونسخ'), true);
  assert.equal(matchesSettingsSearch(
    { title: 'Notifications', description: '', keywords: 'إشعارات' },
    'وإشعارات'), true);
  assert.equal(matchesSettingsSearch(
    { title: 'Telegram', description: '', keywords: 'تيليجرام' },
    'وتيليجرام'), true);
  assert.equal(matchesSettingsSearch(
    { title: 'Zoom', description: '', keywords: 'زووم' }, 'ونسخ'), false);
}

// 7) Export guards: Unicode tag characters (U+E0001/E0020/E007F)
// hid a CSV formula starter like the R8-R20 invisible prefixes, and
// bidi embedding/isolate controls + BOM survived ICS text (display
// spoofing in calendar clients).
{
  for (const prefix of ['\u{E0001}', '\u{E0020}', '\u{E007F}']) {
    assert.ok(escapeCsvCell(`${prefix}=SUM(A1)`).includes("'"),
      'tag-char prefix guarded');
  }
  assert.equal(escapeCsvCell('normal'), 'normal');
  assert.equal(escapeIcsText('a\u202Eb\u2066c\uFEFFd'), 'abcd');
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 8) Backup password pasted with COMBINED mangling (zero-width +
// NBSP + surrounding spaces together) read as wrong password —
// R24/R25 variants each applied only one transform.
(async () => {
  const enc = await encryptBackupData({ students: [] }, 'pw 123456');
  assert.deepEqual(
    await decryptBackupData(enc, ' \u200bpw\u00a0123456\ufeff '),
    { students: [] }, 'combined-mangled password decrypts');
  console.log('review23Round26SettingsMcp: all assertions passed');
})().catch((e) => { console.error(e); process.exit(1); });
