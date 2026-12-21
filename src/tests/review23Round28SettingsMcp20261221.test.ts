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

/** Review23 ROUND28 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round28SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

const T = 'TOK' + 'ENVALUE9abcdef';

// 1) Backup schedule fields spread raw via ...g/...s/...l (the R28
// lead): lowercase/Arabic/abbreviated/numeric scheduleDays, a
// '5:00 PM' / Arabic-digit / hour-only scheduleTime, day-times keyed
// by Arabic day names, and schedules slots with junk rows all
// restored verbatim — time inputs and exact day-name lookups miss
// them, so standing lessons silently fail to generate. Lesson
// date/time and object group/student fields rode along raw too.
{
  const v: any = validateAndSanitizeBackupPayload({
    version: 2,
    groups: [{ id: 'g1', name: 'A',
      scheduleDays: ['monday', 'الاثنين', 'Mo', 2, 'Funday', 'الثلاثاء'],
      scheduleTime: '5:00 PM',
      scheduleDayTimes: { monday: '٥:٣٠ م', 'الثلاثاء': '17.45',
        Funday: '99:99', wednesday: '6pm' },
      schedules: [{ day: 'tue', time: '6pm' },
        { day: 'الأربعاء', time: '18:00' },
        { day: 'Tuesday', time: '18:00' },
        { day: 'x', time: 'y' }, 'junk'],
      students: ['s1', { x: 1 }, 42],
      address: { x: 1 }, level: { x: 1 },
      biweeklyAnchorDate: 'junk', cycleAnchorTime: '5:00 PM',
      cycleAnchorDate: '22/12/2026' }],
    students: [{ id: 's1', name: 'A', scheduleDays: ['saturday', 'السبت'],
      scheduleTime: '10:00 AM', grade: { x: 1 }, parentName: { x: 1 },
      joinedDate: '01/09/2026' }],
    lessons: [{ id: 'l1', date: '22/12/2026', time: '5:00 PM',
      status: 'scheduled' },
      { id: 'l2', date: 'junk', time: '99:99', status: 'scheduled' }],
  });
  const g = v.data.groups[0];
  assert.deepEqual(g.scheduleDays, ['Monday', 'Tuesday']);
  assert.equal(g.scheduleTime, '17:00');
  assert.deepEqual(g.scheduleDayTimes,
    { Monday: '17:30', Tuesday: '17:45', Wednesday: '18:00' });
  assert.deepEqual(g.schedules,
    [{ day: 'Tuesday', time: '18:00' }, { day: 'Wednesday', time: '18:00' }]);
  assert.deepEqual(g.students, ['s1']);
  assert.equal(g.address, undefined);
  assert.equal(g.level, undefined);
  assert.equal(g.biweeklyAnchorDate, undefined);
  assert.equal(g.cycleAnchorTime, '17:00');
  assert.equal(g.cycleAnchorDate, '2026-12-22');
  const s = v.data.students[0];
  assert.deepEqual(s.scheduleDays, ['Saturday']);
  assert.equal(s.scheduleTime, '10:00');
  assert.equal(s.grade, '');
  assert.equal(s.parentName, '');
  assert.equal(s.joinedDate, '2026-09-01');
  assert.equal(v.data.lessons[0].date, '2026-12-22');
  assert.equal(v.data.lessons[0].time, '17:00');
  assert.match(v.data.lessons[1].date, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(v.data.lessons[1].time, undefined);
}

// 2) financeNotifications was the last raw collection (dedupe only):
// object title, string amount, 'Critical'/'Installment' spellings,
// read:'false' (Boolean() renders read), junk dates and a
// deleted:'yes' tombstone all restored verbatim.
{
  const v: any = validateAndSanitizeBackupPayload({
    version: 2,
    financeNotifications: [{ id: 'f1', title: { x: 1 }, message: 42,
      amount: '500', priority: 'Critical', read: 'false',
      type: 'Installment', dueDate: '01/12/2026', createdAt: 'junk',
      relatedId: { x: 1 }, deleted: 'yes' },
      { id: 'f2', title: 'قسط', message: 'm', priority: 'تحذير',
        read: 'true', type: 'قسط', dueDate: 'junk' }],
  });
  const [f1, f2] = v.data.financeNotifications;
  assert.equal(typeof f1.title, 'string');
  assert.equal(f1.message, '');
  assert.equal(f1.amount, 500);
  assert.equal(f1.priority, 'critical');
  assert.equal(f1.read, false);
  assert.equal(f1.type, 'installment');
  assert.equal(f1.dueDate, '2026-12-01');
  assert.ok(Number.isFinite(Date.parse(f1.createdAt)));
  assert.equal(f1.relatedId, undefined);
  assert.equal(f1.deleted, true);
  assert.equal(f2.priority, 'warning');
  assert.equal(f2.read, true);
  assert.equal(f2.type, 'installment');
  assert.equal(f2.dueDate, undefined);
}

// 3) Supervision: booklet تم إنجازه/أنجز بالكامل/منجز, weekly-plan
// يحتاج تعديل/به ملاحظات/أرسل, stage-report تم التسليم, parent-
// complaint تم الرد/بانتظار الرد/أغلقت, staff انصراف قبل الموعد/
// تأخر عن الطابور, planned-visit تم التنفيذ/تأجلت and action-plan
// تمت/أنجزت reset to defaults (a finished visit restored planned).
{
  const school: any = sanitizeSchoolSettings({
    bookletObservations: [{ status: 'تم إنجازه' },
      { status: 'أنجز بالكامل' }, { status: 'منجز' }],
    weeklyPlanStatuses: [{ status: 'يحتاج تعديل' },
      { status: 'به ملاحظات' }, { status: 'أرسل' }],
    stageReports: [{ status: 'تم التسليم' }],
    parentComplaints: [{ status: 'تم الرد' },
      { status: 'بانتظار الرد' }, { status: 'أغلقت' }],
    staffAttendanceRecords: [{ type: 'انصراف قبل الموعد' },
      { type: 'تأخر عن الطابور' }],
    termVisitPlannerSettings: { plannedVisits: [
      { status: 'تم التنفيذ' }, { status: 'تأجلت' },
    ] },
  });
  assert.deepEqual(school.bookletObservations.map((x: any) => x.status),
    ['completed', 'completed', 'completed']);
  assert.deepEqual(school.weeklyPlanStatuses.map((x: any) => x.status),
    ['issue', 'issue', 'sent']);
  assert.deepEqual(school.stageReports.map((x: any) => x.status), ['sent']);
  assert.deepEqual(school.parentComplaints.map((x: any) => x.status),
    ['in_progress', 'in_progress', 'resolved']);
  assert.deepEqual(school.staffAttendanceRecords.map((x: any) => x.type),
    ['early_leave', 'late_arrival']);
  assert.deepEqual(
    school.termVisitPlannerSettings.plannedVisits.map((x: any) => x.status),
    ['completed', 'rescheduled']);
  assert.deepEqual(
    ['تمت', 'أنجزت'].map((x) => sanitizeActionPlanRecord({ status: x }, 0).status),
    ['RESOLVED', 'RESOLVED']);
}

// 4) MCP keys: bare social/contact channels (whatsapp/telegram/
// signal/discord/facebook/instagram/…), guardian/emergency contact
// channels, account-holder/security-question/mother-maiden-name and
// device identifiers (deviceId/imei/mac/ip/fingerprint/faceId)
// survived. Address/DOB/medical stay — product call, not this round.
{
  const out: any = stripCreds({
    whatsapp: 'x', telegram: 'x', signal: 'x', viber: 'x', skype: 'x',
    discord: 'x', facebook: 'x', instagram: 'x', twitter: 'x',
    linkedin: 'x', youtube: 'x', tiktok: 'x', snapchat: 'x',
    messenger: 'x',
    guardianPhone: 'x', guardianMobile: 'x', emergencyContact: 'x',
    nextOfKin: 'x', accountHolder: 'x', securityQuestion: 'x',
    motherMaidenName: 'x',
    deviceId: 'x', imei: 'x', macAddress: 'x', ipAddress: 'x',
    fingerprint: 'x', faceId: 'x', voicePrint: 'x',
    name: 'keep', whatsappEnabled: true, telegramBotName: 'keep',
    deviceName: 'keep', youtubeTitle: 'keep',
  });
  assert.deepEqual(out, {
    name: 'keep', whatsappEnabled: true, telegramBotName: 'keep',
    deviceName: 'keep', youtubeTitle: 'keep',
  }, 'social/contact/device keys stripped, innocents kept');
  const pending: any = redactPendingCommandDetails({
    whatsapp: 'x', deviceId: 'x',
  });
  assert.equal(pending.whatsapp, '[redacted]');
  assert.equal(pending.deviceId, '[redacted]');
}

// 5) MCP free-text labels: bare credential labels with no colon/is
// (password/passwd/pwd/otp/pin, كلمة السر/كلمة المرور/رمز التحقق,
// Passwort/Kennwort), spaced token phrases (secret key/access token/
// refresh token), Arabic link labels (رابط الاجتماع/الحصة/الدرس/
// ولي الأمر) and German Einladungscode/Sitzungslink/
// Besprechungslink leaked whole. Descriptive values stay.
{
  for (const s of [
    `password ${T}`, `passwd ${T}`, `pwd ${T}`, `otp ${T}`, `pin ${T}`,
    `كلمة السر ${T}`, `كلمة المرور ${T}`, `رمز التحقق ${T}`,
    `Passwort ${T}`, `Kennwort ${T}`,
    `secret key ${T}`, `private key ${T}`, `api secret ${T}`,
    `auth token ${T}`, `access token ${T}`, `refresh token ${T}`,
    `session token ${T}`,
    `رابط الاجتماع ${T}`, `رابط الحصة ${T}`, `رابط الدرس ${T}`,
    `رابط ولي الأمر ${T}`,
    `Einladungscode ${T}`, `Sitzungslink ${T}`, `Besprechungslink ${T}`,
  ]) {
    assert.ok(!redactLinks(s).includes(T), `label redacted: ${s.slice(0, 40)}`);
  }
  assert.equal(redactLinks('password required'), 'password required');
  assert.equal(redactLinks('pin required'), 'pin required');
}

// 6) MCP free text: anyone-with-link token paths beyond R27
// (/meeting/ /class/ /guardian/ /family/ /invitation/ /shared/
// /submission/ /grade/ /score/ /enroll/ /register/ /signup/
// /webinar/ /channel/ /chat/ /call/ /video/ /transcript/) and
// credential query params (?join=/?meet=/?class=/?hash=/?checksum=/
// ?sid=) leaked whole.
{
  for (const path of ['meeting', 'class', 'guardian', 'family',
    'invitation', 'shared', 'submission', 'grade', 'grades', 'score',
    'enroll', 'register', 'signup', 'webinar', 'channel', 'chat',
    'call', 'video', 'transcript']) {
    const s = `https://example.com/${path}/${T}`;
    assert.ok(!redactLinks(s).includes(T), `path redacted: /${path}/`);
  }
  for (const q of ['join', 'meet', 'class', 'hash', 'checksum', 'sid']) {
    const s = `https://example.com/x?${q}=${T}`;
    assert.ok(!redactLinks(s).includes(T), `query redacted: ?${q}=`);
  }
  assert.equal(redactLinks('https://example.com/class/monday'),
    'https://example.com/class/monday', 'digit-less slug stays');
}

// 7) Settings search: Arabic transliterations of the Latin brand/
// feature names in the real keywords (باك اب/باكب/ريستور, فايربيز,
// كلاود, دارك, اموليد, نوتفيكيشن, ابديت, فيرجن, بروفايل, سينك,
// بي دي اف, داونلود) never matched.
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const cases: Array<[string, string]> = [
    ['backup restore نسخ احتياطي', 'باك اب'],
    ['backup restore نسخ احتياطي', 'باكب'],
    ['backup restore نسخ احتياطي', 'ريستور'],
    ['cloud firebase google سحابة جوجل', 'فايربيز'],
    ['cloud firebase google سحابة جوجل', 'كلاود'],
    ['theme dark amoled ثيم داكن', 'دارك'],
    ['theme dark amoled ثيم داكن', 'اموليد'],
    ['notifications alarm إشعارات منبه', 'نوتفيكيشن'],
    ['about version update حول إصدار', 'ابديت'],
    ['about version update حول إصدار', 'فيرجن'],
    ['profile email ملف شخصي', 'بروفايل'],
    ['sync pair qr مزامنة ربط', 'سينك'],
    ['files pdf downloads ملفات شهادات', 'بي دي اف'],
    ['files pdf downloads ملفات شهادات', 'داونلود'],
  ];
  for (const [keywords, q] of cases) {
    assert.equal(matchesSettingsSearch(item(keywords), q), true,
      `search matches: ${q}`);
  }
  assert.equal(matchesSettingsSearch(item('zoom زووم'), 'باكب'), false);
}

// 8) Backup password typed with tatweel + Arabic-Indic digits, and a
// URL-encoded payload (chat/email round-trip), read as wrong password.
(async () => {
  const enc = await encryptBackupData({ students: [] }, 'كلمة123456');
  assert.deepEqual(
    await decryptBackupData(enc, 'كلمــة١٢٣٤٥٦'),
    { students: [] }, 'tatweel/digit-mangled password decrypts');
  assert.deepEqual(
    await decryptBackupData(encodeURIComponent(enc), 'كلمة123456'),
    { students: [] }, 'URL-encoded payload decrypts');
  console.log('review23Round28SettingsMcp: all assertions passed');
})().catch((e) => { console.error(e); process.exit(1); });
