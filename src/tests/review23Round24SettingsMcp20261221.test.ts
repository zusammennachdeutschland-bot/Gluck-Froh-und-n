import assert from 'node:assert/strict';
import {
  sanitizeSchoolSettings, encryptBackupData, decryptBackupData,
  validateAndSanitizeBackupPayload,
} from '../utils/backupEngine';
import {
  __redactLiveLinksFromTextForTesting as redactLinks,
  __redactPhonesFromTextForTesting as redactPhones,
  __stripCredentialKeysForTesting as stripCreds,
  redactPendingCommandDetails,
} from '../api/mcpServer';
import { matchesSettingsSearch } from '../utils/settingsSearch';

/** Review23 ROUND24 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round24SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

const H = 'https' + '://';
const T = 'TOK' + 'ENVALUE9abcdef';
const host = (...p: string[]) => p.join('.');

// 1) Backup todos: the sanitizer used field-only deletedFlag(x.deleted)
// — a todo tombstoned as isDeleted / deletedAt / status:'deleted'
// (the spellings every other collection honours via
// deletedRecordFlag) resurrected live on restore. Completed
// yes/on/'1' and the done/isCompleted field spellings restored open.
{
  const v: any = validateAndSanitizeBackupPayload({
    version: 2,
    todos: [
      { id: '1', text: 'a', isDeleted: true },
      { id: '2', text: 'b', deletedAt: '2026-01-01' },
      { id: '3', text: 'c', status: 'deleted' },
      { id: '4', text: 'd', deletedAt: 'false' },
      { id: '5', text: 'e', completed: 'yes' },
      { id: '6', text: 'f', completed: 'on' },
      { id: '7', text: 'g', completed: '1' },
      { id: '8', text: 'h', done: true },
      { id: '9', text: 'i', isCompleted: true },
      { id: '10', text: 'j', completed: 'false' },
    ],
  });
  assert.deepEqual(v.data.todos.map((t: any) => t.deleted),
    [true, true, true, false, false, false, false, false, false, false],
    'todo tombstone spellings honoured, deletedAt:false stays live');
  assert.deepEqual(v.data.todos.map((t: any) => t.completed),
    [false, false, false, false, true, true, true, true, true, false],
    'todo completed spellings honoured');
}

// 2) MCP keys: prefixed contact channels (fatherMobile /
// motherWhatsappNumber / parentEmailAddress / emergencyNumber), the
// app's own bare meetingId (184 uses; R22 stripped zoom*Id only),
// payment destinations (instapayNumber/fawryCode), answer-key
// variants (correctAnswerText/modelResponse) and singular private
// notes (teacherNote — teacherNotes was exact-only) survived.
{
  const out: any = stripCreds({
    fatherMobile: 'x', motherMobile: 'x', parentMobile: 'x',
    guardianMobile: 'x', motherWhatsappNumber: 'x',
    fatherWhatsapp: 'x', parentWhatsapp: 'x',
    emailAddress: 'x', parentEmailAddress: 'x', emergencyNumber: 'x',
    meetingId: 'x', conferenceId: 'x', webinarId: 'x',
    instapayNumber: 'x', fawryCode: 'x', amanCode: 'x',
    correctAnswerText: 'x', modelResponse: 'x', expectedResponse: 'x',
    teacherNote: 'x', privateNote: 'x', internalNote: 'x',
    name: 'keep', contactName: 'keep', whatsappEnabled: true,
    emailVerified: true, meetingTitle: 'keep', answerCount: 3,
    noteText: 'keep', mobileAppVersion: 'keep',
  });
  assert.deepEqual(out, {
    name: 'keep', contactName: 'keep', whatsappEnabled: true,
    emailVerified: true, meetingTitle: 'keep', answerCount: 3,
    noteText: 'keep', mobileAppVersion: 'keep',
  }, 'prefixed contact/meeting/payment/answer/note keys stripped');
  const pending: any = redactPendingCommandDetails({
    meetingId: '123456789', fatherMobile: '01001234567',
  });
  assert.equal(pending.meetingId, '[redacted]');
  assert.equal(pending.fatherMobile, '[redacted]');
}

// 3) MCP free text: anyone-with-link token paths beyond R23's
// share/invite/join/reset (download/files/private/view/watch/embed/
// portal/homework/recording/meet/room/session/auth/login/activate/
// confirm/magic) and credential query params (?file=/?download=/
// ?share=/?invite=/?access=) on a generic host leaked whole.
// Short dictionary paths stay.
{
  for (const path of [
    'download', 'files', 'private', 'view', 'watch', 'embed',
    'portal', 'homework', 'assignment', 'recording', 'meet', 'room',
    'session', 'auth', 'login', 'activate', 'confirm', 'magic',
  ]) {
    const url = H + host('example', 'com') + '/' + path + '/' + T;
    assert.ok(!redactLinks(`link ${url} end`).includes(T),
      `generic token path redacted: /${path}/`);
  }
  for (const param of ['file', 'download', 'share', 'invite', 'access']) {
    const url = H + host('example', 'com') + '/?' + param + '=' + T;
    assert.ok(!redactLinks(`link ${url} end`).includes(T),
      `credential query param redacted: ?${param}=`);
  }
  assert.equal(redactLinks(H + host('example', 'com') + '/view/class'),
    H + host('example', 'com') + '/view/class');
  assert.equal(redactLinks(H + host('example', 'com') + '/download/report'),
    H + host('example', 'com') + '/download/report');
}

// 4) MCP free text labels: الرمز السري / رمز الدخول / كود التأكيد /
// رمز التأكيد, qualified Arabic labels (باسورد الزوم, كلمة سر الزوم:),
// possessive + هي (the هي was eaten as the value, leaking the real
// one), English/German label + dash or bare qualified label
// (Zoom password X, password - X, Passwort - X) and
// verification/OTP code X leaked whole.
{
  for (const s of [
    `الرمز السري ${T}`, `رمز الدخول ${T}`,
    `كود التأكيد ${T}`, `رمز التأكيد ${T}`,
    `باسورد الزوم ${T}`, `باسورد الواي فاي ${T}`,
    `كلمة سر الزوم: ${T}`, `كلمة المرور بتاعتي هي ${T}`,
    `Zoom password ${T}`, `wifi password ${T}`,
    `password - ${T}`, `password — ${T}`, `Passwort - ${T}`,
    `verification code ${T}`, `OTP code ${T}`,
  ]) {
    assert.ok(!redactLinks(s).includes(T), `label redacted: ${s.slice(0, 40)}`);
  }
  assert.equal(redactLinks('the password is required'), 'the password is required');
  assert.equal(redactLinks('Zoom password required'), 'Zoom password required');
}

// 5) MCP phones: the 2-4-5 grouping (01 0012 34567) survived — the
// pattern demanded the second digit glued to the trunk 1.
{
  assert.ok(!/\d{4}/.test(redactPhones('call 01 0012 34567 end')),
    `phone redacted: ${redactPhones('01 0012 34567')}`);
  assert.equal(redactPhones('lesson 2026-12-21 at 19:00'),
    'lesson 2026-12-21 at 19:00');
}

// 6) Supervision enum synonyms: feminine/Arabic booklet, weekly-plan,
// stage-report, complaint, staff-type and planned-visit states, plus
// Arabic/English absence scope (يوم كامل/حصة/full/lesson) and
// justified/unjustified absence status, all reset to defaults (a
// cancelled visit resurrected as planned, a sent report as draft).
{
  const school: any = sanitizeSchoolSettings({
    bookletObservations: [
      { status: 'مكتمل جزئي' }, { status: 'جزئي' },
      { status: 'كامل' }, { status: 'غير منطبق' },
    ],
    weeklyPlanStatuses: [
      { status: 'مرسل' }, { status: 'مستلم' },
      { status: 'مرفوض' }, { status: 'لم يتم الإرسال' },
    ],
    stageReports: [{ status: 'مسودة' }, { status: 'مرسل' }],
    parentComplaints: [
      { status: 'قيد المتابعة' }, { status: 'محلولة' },
      { status: 'تمت المعالجة' },
    ],
    staffAttendanceRecords: [
      { type: 'خروج مبكر' }, { type: 'متأخر' }, { type: 'مريض' },
      { type: 'absence', absenceScope: 'يوم كامل', absenceStatus: 'justified' },
      { type: 'absence', absenceScope: 'حصة', absenceStatus: 'unjustified' },
      { type: 'absence', absenceScope: 'full' },
      { type: 'absence', absenceScope: 'lesson' },
    ],
    termVisitPlannerSettings: {
      plannedVisits: [
        { status: 'مؤجلة' }, { status: 'ملغية' }, { status: 'منجزة' },
        { status: 'مجدولة' }, { status: 'غير مجدولة' },
        { status: 'scheduled' },
      ],
    },
  });
  assert.deepEqual(school.bookletObservations.map((x: any) => x.status),
    ['partially_completed', 'partially_completed', 'completed', 'na']);
  assert.deepEqual(school.weeklyPlanStatuses.map((x: any) => x.status),
    ['sent', 'confirmed', 'issue', 'not_sent']);
  assert.deepEqual(school.stageReports.map((x: any) => x.status),
    ['draft', 'sent']);
  assert.deepEqual(school.parentComplaints.map((x: any) => x.status),
    ['in_progress', 'resolved', 'resolved']);
  assert.deepEqual(school.staffAttendanceRecords.map((x: any) => x.type),
    ['early_leave', 'late_arrival', 'absence', 'absence', 'absence',
     'absence', 'absence']);
  assert.deepEqual(
    school.staffAttendanceRecords.slice(3).map((x: any) => x.absenceScope),
    ['full_day', 'lesson_based', 'full_day', 'lesson_based']);
  assert.deepEqual(
    school.staffAttendanceRecords.slice(3, 5).map((x: any) => x.absenceStatus),
    ['excused', 'unexcused']);
  assert.deepEqual(
    school.termVisitPlannerSettings.plannedVisits.map((x: any) => x.status),
    ['rescheduled', 'cancelled', 'completed', 'planned', 'unscheduled',
     'planned']);
}

// 7) Settings search: article + transliteration combined (الزوم,
// الواي فاي) and article + ة suffix (النسخة) never matched — R23's
// de-article and transliteration variants never composed.
{
  assert.equal(matchesSettingsSearch(
    { title: 'Zoom', description: '', keywords: 'زووم' }, 'الزوم'), true);
  assert.equal(matchesSettingsSearch(
    { title: 'Wi-Fi only', description: '', keywords: 'wifi' },
    'الواي فاي'), true);
  assert.equal(matchesSettingsSearch(
    { title: 'Backup', description: '', keywords: 'نسخ احتياطي' },
    'النسخة'), true);
  assert.equal(matchesSettingsSearch(
    { title: 'Zoom', description: '', keywords: 'زووم' }, 'backup'), false);
}

// 8) Backup variants: a password pasted with surrounding spaces or
// typed fullwidth (keyboard switch, like R22 NFC / R23 digits) read
// as wrong password; group type 'virtual' restored offline.
(async () => {
  const enc = await encryptBackupData({ students: [] }, 'pw123456');
  assert.deepEqual(await decryptBackupData(enc, ' pw123456 '),
    { students: [] }, 'space-padded password decrypts');
  assert.deepEqual(await decryptBackupData(enc, 'ｐｗ123456'),
    { students: [] }, 'fullwidth password decrypts');
  const v: any = validateAndSanitizeBackupPayload({
    version: 2,
    groups: [
      { id: 'g1', name: 'A', type: 'virtual' },
      { id: 'g2', name: 'B', type: 'in-person' },
    ],
  });
  assert.deepEqual(v.data.groups.map((g: any) => g.type),
    ['online', 'offline']);
  console.log('review23Round24SettingsMcp: all assertions passed');
})().catch((e) => { console.error(e); process.exit(1); });
