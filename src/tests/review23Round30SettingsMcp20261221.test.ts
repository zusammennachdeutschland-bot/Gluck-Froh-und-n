import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  sanitizeSchoolSettings, encryptBackupData, decryptBackupData,
  validateAndSanitizeBackupPayload, sanitizeActionPlanRecord,
} from '../utils/backupEngine';
import {
  __redactLiveLinksFromTextForTesting as redactLinks,
  __stripCredentialKeysForTesting as stripCreds,
} from '../api/mcpServer';
import { matchesSettingsSearch } from '../utils/settingsSearch';
import { foldIcsLine } from '../utils/exportUtils';
import {
  normalizeSchoolNoteType, isSchoolNotePinned, isHodRecordDeleted,
  normalizeStaffAttendanceType, isParentComplaintResolved,
  isActionPlanActive,
} from '../utils/hodRecordUtils';

/** Review23 ROUND30 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round30SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) HodHubView note counts/filter compared n.type exactly — a note
//    synced/restored as 'Student'/'طالب'/' فصل ' miscounted and
//    vanished from its filter tab; pinned:'false' (truthy) counted
//    pinned, deleted:'false' hid a live note while isDeleted /
//    deletedAt / status:'deleted' notes resurrected, a string tags
//    value crashed the search (.some on a string), and a numeric
//    teacherId never matched the teacher.
{
  assert.equal(normalizeSchoolNoteType('Student'), 'student');
  assert.equal(normalizeSchoolNoteType(' طالب '), 'student');
  assert.equal(normalizeSchoolNoteType('فصل'), 'class');
  assert.equal(normalizeSchoolNoteType('CLASS'), 'class');
  assert.equal(normalizeSchoolNoteType('حصة'), 'lesson');
  assert.equal(normalizeSchoolNoteType('junk'), 'lesson');
  assert.equal(isSchoolNotePinned({ pinned: 'false' }), false);
  assert.equal(isSchoolNotePinned({ pinned: 'no' }), false);
  assert.equal(isSchoolNotePinned({ pinned: 'true' }), true);
  assert.equal(isSchoolNotePinned({ pinned: 1 }), true);
  assert.equal(isHodRecordDeleted({ deleted: 'false' }), false);
  assert.equal(isHodRecordDeleted({ deletedAt: 'undefined' }), false);
  assert.equal(isHodRecordDeleted({ isDeleted: 'yes' }), true);
  assert.equal(isHodRecordDeleted({ deletedAt: 1700000000000 }), true);
  assert.equal(isHodRecordDeleted({ status: ' Deleted ' }), true);
  const hod = readFileSync(new URL('../components/HodHubView.tsx', import.meta.url), 'utf8');
  assert.ok(!/n\.type === '(lesson|class|student)'/.test(hod),
    'HodHub note counts must not compare raw n.type');
  assert.ok(!/n\.type !== teacherNotesFilterType/.test(hod),
    'HodHub note filter must not compare raw n.type');
  // Backup restore kept pinned/tags/teacherId raw the same way.
  const v: any = validateAndSanitizeBackupPayload({ version: 2, schoolNotes: [
    { id: 13, type: 'Student', pinned: 'false', tags: 'واجب', teacherId: 3, teacherName: 42 },
    { id: 'n2', type: 'فصل', pinned: 'yes', tags: [' a ', 7, 'a', ''] },
  ] });
  assert.equal(v.data.schoolNotes[0].id, '13');
  assert.equal(v.data.schoolNotes[0].pinned, false);
  assert.deepEqual(v.data.schoolNotes[0].tags, ['واجب']);
  assert.equal(v.data.schoolNotes[0].teacherId, '3');
  assert.equal(v.data.schoolNotes[0].teacherName, undefined);
  assert.equal(v.data.schoolNotes[1].pinned, true);
  assert.deepEqual(v.data.schoolNotes[1].tags, ['a']);
}

// 2) Numeric-id rows regenerated ids in EVERY backup collection
//    (supervision ap_/comp_/vis_ included) and numeric references
//    were dropped to '' — a legacy backup with numeric ids restored
//    with every student/group/teacher link broken. Keep the numeric
//    id as its string, like dedupeById/rawRowBase already do.
{
  const v: any = validateAndSanitizeBackupPayload({ version: 2,
    groups: [{ id: 5, name: 'G5' }],
    students: [{ id: 7, name: 'S7', groupId: 5 }],
    lessons: [{ id: 9, groupId: 5, studentId: 7 }],
    payments: [{ id: 11, studentId: 7, groupId: 5 }],
    hodActionPlans: [{ id: 15, studentId: 7, teacherId: 3, status: 'ACTIVE' }],
    hodComplaints: [{ id: 17, teacherId: 3, studentId: 7 }],
    hodVisits: [{ id: 19, teacherId: 3 }],
    financeAccounts: [{ id: 21, name: 'Cash' }],
    financeTransactions: [{ id: 23, accountId: 21, amount: 100 }],
    profile: { id: 3, name: 'Abdo' },
  });
  assert.equal(v.data.groups[0].id, '5');
  assert.equal(v.data.students[0].id, '7');
  assert.equal(v.data.students[0].groupId, '5');
  assert.equal(v.data.lessons[0].id, '9');
  assert.equal(v.data.lessons[0].groupId, '5');
  assert.equal(v.data.payments[0].id, '11');
  assert.equal(v.data.payments[0].studentId, '7');
  assert.equal(v.data.payments[0].groupId, '5');
  assert.equal(v.data.hodActionPlans[0].id, '15');
  assert.equal(v.data.hodActionPlans[0].studentId, '7');
  assert.equal(v.data.hodActionPlans[0].teacherId, '3');
  assert.equal(v.data.hodComplaints[0].id, '17');
  assert.equal(v.data.hodComplaints[0].teacherId, '3');
  assert.equal(v.data.hodVisits[0].id, '19');
  assert.equal(v.data.hodVisits[0].teacherId, '3');
  assert.equal(v.data.financeAccounts[0].id, '21');
  assert.equal(v.data.financeTransactions[0].id, '23');
  assert.equal(v.data.financeTransactions[0].accountId, '21');
  assert.equal(v.data.profile.id, '3');
  // School-settings supervision rows the same way.
  const ss: any = sanitizeSchoolSettings({
    teachers: [{ id: 3, name: 'T3' }],
    parentComplaints: [{ id: 31, teacherId: 3, status: 'new' }],
    staffAttendanceRecords: [{ id: 33, teacherId: 3, type: 'absence', date: '2026-12-21' }],
  });
  assert.equal(ss.teachers[0].id, '3');
  assert.equal(ss.parentComplaints[0].id, '31');
  assert.equal(ss.parentComplaints[0].teacherId, '3');
  assert.equal(ss.staffAttendanceRecords[0].id, '33');
  assert.equal(ss.staffAttendanceRecords[0].teacherId, '3');
}

// 3) MCP key strip: bare parentPhone/studentPhone/phoneNumber and
//    the rest of the contact/answer/payment/device families below
//    survived (only phoneNumber-suffixed prefixed forms were known).
{
  const stripped = [
    'parentPhone', 'studentPhone', 'teacherPhone', 'fatherPhone',
    'motherPhone', 'phoneNumber', 'msisdn', 'phoneNo', 'mobileNo',
    'contactNo', 'securityAnswer', 'motherMaiden', 'vodafoneNumber',
    'orangeNumber', 'etisalatNumber', 'whatsappPhone', 'telegramPhone',
    'homeEmail', 'officeEmail', 'gmailAddress', 'facebookId',
    'telegramChatId', 'chatId', 'whatsappChatId', 'correctAnswerIndex',
    'answerIndex', 'rightAnswer', 'keyAnswer', 'answersKey',
    'privateRemarks', 'internalRemarks', 'teacherRemarks',
    'hostEmailAddress', 'zoomHostEmail', 'googleCalendarId',
    'calendarId', 'wifiKey', 'networkKey', 'simNumber', 'iccid',
    'imsi', 'androidId', 'idfa', 'idfv', 'gaid', 'swift', 'bicCode',
    'sortCode', 'accountHolderName', 'cardHolderName',
    'nationalIdValue', 'passportValue', 'taxNumber', 'vatNumber',
    'parentCode', 'teacherCode', 'shareCode', 'guestCode', 'entryCode',
  ];
  const kept = [
    'bankName', 'branchName', 'contactName', 'phoneEnabled',
    'emailVerified', 'avatarUrl', 'websiteUrl', 'helpUrl', 'headphone',
    'microphone', 'walletName', 'solutionCount',
    'serialCount', 'deviceName', 'youtubeTitle', 'whatsappEnabled',
    'categoryKey', 'monkey', 'keyboard', 'author', 'sessionNumber',
    'courseName', 'reportTitle', 'answerCount', 'noteText',
    'commentCount', 'downloadCount', 'facebookEnabled', 'startTime',
    'teacherSignature', 'roomName', 'inviteCount', 'vapidPublicKey',
    'publishableKey', 'apiEndpoint', 'correctAnswersCount', 'hostName',
    'serviceName', 'cellName', 'nationalGrade', 'cardName',
    'financeAccountId', 'matchedGroupId', 'dayKey', 'tokens',
    'responses', 'phoneCount', 'mobileCount', 'emailCount',
    'codeCount', 'shareCount', 'guestName', 'entryDate', 'taxRate',
    'vatRate', 'sortOrder', 'swiftEnabled', 'simCount', 'chatTitle',
    'facebookPage', 'calendarName', 'wifiEnabled', 'networkName',
  ];
  const obj: any = {};
  for (const k of [...stripped, ...kept]) obj[k] = 'V_' + k;
  const out: any = stripCreds(obj);
  for (const k of stripped) assert.ok(!(k in out), `${k} must be stripped`);
  for (const k of kept) assert.ok(k in out, `${k} must stay`);
}

// 4) MCP free text: parent/teacher/share codes, wallet-account
//    labels, join/meeting/invite link labels, *_code query params,
//    qualifier-eaten Arabic/German password labels (the qualifier
//    was eaten as the value and the real secret leaked after it),
//    possessive identity labels, cvv/national-id/passport labels,
//    api.whatsapp.com phone links and short /p/ /s/ /go/ token paths.
{
  const leaks = [
    'كود ولي الأمر abc12345', 'رمز ولي الأمر abc12345',
    'كود المعلم abc12345', 'parent code abc12345',
    'teacher code abc12345', 'share code abc12345',
    'حساب فودافون كاش abc12345', 'محفظة فودافون abc12345',
    'رابط الدخول abc12345', 'رابط الانضمام abc12345',
    'join link abc12345', 'meeting link abc12345',
    'invite link abc12345',
    'https://example.com/p/abc12345def',
    'https://example.com/s/abc12345def',
    'https://example.com/go/abc12345def',
    'https://example.com/?share_code=abc12345',
    'https://example.com/?join_code=abc12345',
    'https://example.com/?room_code=abc12345',
    'https://example.com/?class_code=abc12345',
    'https://example.com/?auth_code=abc12345',
    'كلمة سر الواي فاي abc12345', 'رمز الواي فاي abc12345',
    'كود الواي فاي abc12345',
    'Kennwort für Zoom abc12345', 'Passwort des Meetings abc12345',
    'رقم الحساب abc12345', 'حسابي البنكي abc12345',
    'رقم حسابي البنكي abc12345', 'رقم بطاقتي abc12345',
    'الرقم القومي بتاعي abc12345',
    'cvv 123', 'CVV: 123',
    'national id 29901011234567', 'passport number A12345678',
    'https://api.whatsapp.com/send?phone=201001234567',
    'https://www.facebook.com/profile.php?id=100012345678',
  ];
  for (const t of leaks) {
    assert.ok(!redactLinks(t).includes('abc12345')
      && !redactLinks(t).includes('29901011234567')
      && !redactLinks(t).includes('A12345678')
      && !redactLinks(t).includes('201001234567')
      && !redactLinks(t).includes('100012345678')
      && !/\bcvv[: ]+123\b/i.test(redactLinks(t)),
    `leak: ${t} => ${redactLinks(t)}`);
  }
  // Descriptive text stays.
  assert.equal(redactLinks('the password is required for zoom'),
    'the password is required for zoom');
  assert.equal(redactLinks('password required'), 'password required');
}

// 5) Supervision enums: action-plan تم حلها/منجزة/مكتملة restored
//    ACTIVE; parent-complaint محلول/منتهية/قيد المراجعة/جديد/مفتوح
//    reset to new (a resolved complaint counted pending again);
//    staff-attendance feminine/leave spellings reset to absence.
//    HodHub read side: raw 'active'/نشطة plans, 'Resolved'/تم الحل
//    complaints and غياب/ABSENCE attendance rows miscounted.
{
  for (const st of ['تم حلها', 'منجزة', 'مكتملة', 'اكتملت', 'تم إغلاقها',
    'تم إنهاؤها', 'حلت']) {
    assert.equal(sanitizeActionPlanRecord({ id: 'x', status: st }, 0).status,
      'RESOLVED', st);
  }
  const ss: any = sanitizeSchoolSettings({ parentComplaints: [
    { id: 'a', status: 'محلول' }, { id: 'b', status: 'منتهية' },
    { id: 'c', status: 'قيد المراجعة' }, { id: 'd', status: 'جديد' },
    { id: 'e', status: 'مفتوح' }, { id: 'f', status: 'مرفوضة' },
    { id: 'g', status: 'rejected' }, { id: 'h', status: 'جارية' },
  ], staffAttendanceRecords: [
    { id: '1', type: 'غائبة', date: '2026-12-21' },
    { id: '2', type: 'متأخرة', date: '2026-12-21' },
    { id: '3', type: 'إجازة', date: '2026-12-21' },
    { id: '4', type: 'خروج مبكر', date: '2026-12-21' },
    { id: '5', type: 'مغادرة مبكرة', date: '2026-12-21' },
    { id: '6', type: 'مريضة', date: '2026-12-21' },
  ] });
  assert.deepEqual(ss.parentComplaints.map((c: any) => c.status),
    ['resolved', 'resolved', 'in_progress', 'new', 'new',
     'resolved', 'resolved', 'in_progress']);
  assert.deepEqual(ss.staffAttendanceRecords.map((r: any) => r.type),
    ['absence', 'late_arrival', 'absence', 'early_leave',
     'early_leave', 'absence']);
  assert.equal(isActionPlanActive({ status: 'active' }), true);
  assert.equal(isActionPlanActive({ status: ' نشطة ' }), true);
  assert.equal(isActionPlanActive({ status: 'RESOLVED' }), false);
  assert.equal(isActionPlanActive({ status: 'تم الحل' }), false);
  assert.equal(isParentComplaintResolved({ status: 'Resolved' }), true);
  assert.equal(isParentComplaintResolved({ status: 'تم الحل' }), true);
  assert.equal(isParentComplaintResolved({ status: 'new' }), false);
  assert.equal(normalizeStaffAttendanceType('غياب'), 'absence');
  assert.equal(normalizeStaffAttendanceType('ABSENCE'), 'absence');
  assert.equal(normalizeStaffAttendanceType('تأخير'), 'late_arrival');
  assert.equal(normalizeStaffAttendanceType('late_arrival'), 'late_arrival');
  assert.equal(normalizeStaffAttendanceType('انصراف مبكر'), 'early_leave');
}

// 6) Settings search: English plurals/-ing (backups, syncing,
//    pairing, themes), German UI words (sprache, passwort,
//    benachrichtigungen, sicherung, kalender, zahlung) and Arabic
//    synonyms (ضبط, فلوس, مدفوعات, قالب, تحميل, فونت, ساوند,
//    باسورد, حذف البيانات, البريد الإلكتروني, حجم الخط) never matched.
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const cases: Array<[string, string]> = [
    ['backups', 'backup restore نسخ احتياطي'],
    ['syncing', 'sync devices مزامنة'],
    ['pairing', 'sync pair qr اقتران'],
    ['themes', 'theme appearance ثيم'],
    ['passwords', 'password كلمة السر'],
    ['sprache', 'language اللغة'],
    ['passwort', 'password كلمة السر'],
    ['benachrichtigungen', 'notifications alerts إشعارات'],
    ['sicherung', 'backup restore نسخ احتياطي'],
    ['kalender', 'calendar google تقويم'],
    ['zahlung', 'payment finance دفع'],
    ['einstellungen', 'settings إعدادات'],
    ['ضبط', 'settings إعدادات'],
    ['الضبط', 'settings إعدادات'],
    ['فلوس', 'finance payment مالية دفع'],
    ['مدفوعات', 'finance payment مالية دفع'],
    ['قالب', 'templates قوالب'],
    ['تحميل', 'files downloads ملفات'],
    ['فونت', 'font size خط'],
    ['ساوند', 'sound vibration صوت'],
    ['باسورد', 'password كلمة السر'],
    ['حذف البيانات', 'danger erase wipe مسح حذف'],
    ['البريد الإلكتروني', 'email mail بريد'],
    ['حجم الخط', 'font size خط'],
    ['مواقيت', 'worship prayer adhan عبادة صلاة أذان'],
  ];
  for (const [q, kw] of cases) {
    assert.ok(matchesSettingsSearch(item(kw), q), `search ${q} vs ${kw}`);
  }
}

// 7) Backup password: combined mangling (ة + Arabic digits,
//    tatweel + ة, fullwidth + ß) and Persian ی/ک, hamza-seat
//    مسؤول/مسئول, invisible format chars (U+180E/U+061C/U+034F)
//    and emoji variation selector read as wrong password.
{
  const payload = { hello: 'world' };
  const pairs: Array<[string, string]> = [
    ['مدرسه123', 'مدرسة١٢٣'],
    ['مدرسه', 'مدرســة'],
    ['PASSss', 'ＰＡＳＳß'],
    ['يكتب', 'یكتب'.replace('ك', 'ک')],
    ['مسؤول', 'مسئول'],
    ['مسئول', 'مسؤول'],
    ['password', 'pass\u180Eword'],
    ['password', 'pass\u061Cword'],
    ['password', 'pass\u034Fword'],
    ['pass🔑', 'pass🔑️'],
  ];
  for (const [orig, typed] of pairs) {
    const enc = await encryptBackupData(payload, orig);
    const dec = await decryptBackupData(enc, typed);
    assert.deepEqual(dec, payload, `${orig} typed as ${typed}`);
  }
}

// 8) ICS folding: a first grapheme cluster over the 75-octet budget
//    (base letter + long combining-mark stack) emitted an empty
//    first physical line.
{
  const line = 'SUMMARY:' + 'a' + '́'.repeat(60) + ' lesson';
  const folded = foldIcsLine(line);
  assert.ok(!folded.startsWith('\r\n'), 'no empty first line');
  assert.ok(folded.split('\r\n').every((p) => p.length > 0));
}

console.log('review23Round30SettingsMcp20261221: all assertions passed');
