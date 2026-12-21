import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  sanitizeSchoolSettings, encryptBackupData, decryptBackupData,
  validateAndSanitizeBackupPayload, sanitizeActionPlanRecord,
  normalizeArchivedState, dedupeById,
} from '../utils/backupEngine';
import {
  __redactLiveLinksFromTextForTesting as redactLinks,
  __stripCredentialKeysForTesting as stripCreds,
} from '../api/mcpServer';
import { matchesSettingsSearch } from '../utils/settingsSearch';
import { escapeCsvCell, escapeIcsText } from '../utils/exportUtils';
import {
  normalizeWeeklyPlanStatus, isWeeklyPlanSent,
  normalizeAbsenceStatus, normalizeAbsenceScope,
} from '../utils/hodRecordUtils';

/** Review23 ROUND31 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round31SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: Arabic status محذوف/مؤرشف and the
//    deletedFlag/archivedFlag/tombstone field spellings restored
//    live/active; a deleted teacher restored isActive and deleted
//    stage managers/secretaries came back whole (their rebuild
//    dropped the tombstone). Dedupe ties lost to the live copy too.
{
  assert.equal(normalizeArchivedState({ status: 'محذوف' }).deleted, true);
  assert.equal(normalizeArchivedState({ status: 'محذوفة' }).deleted, true);
  assert.equal(normalizeArchivedState({ status: 'مؤرشف' }).archived, true);
  assert.equal(normalizeArchivedState({ status: 'مؤرشفة' }).archived, true);
  assert.equal(normalizeArchivedState({ deletedFlag: 'true' }).deleted, true);
  assert.equal(normalizeArchivedState({ deletedFlag: false }).deleted, false);
  assert.equal(normalizeArchivedState({ archivedFlag: 'yes' }).archived, true);
  assert.equal(normalizeArchivedState({ tombstone: true }).deleted, true);
  assert.equal(normalizeArchivedState({ isTombstone: '1' }).deleted, true);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'محذوف' },
      { id: 's2', name: 'B', deletedFlag: 'true' },
      { id: 's3', name: 'C', tombstone: true },
      { id: 's4', name: 'D', status: 'مؤرشف' },
    ],
    lessons: [{ id: 'l1', groupId: 'g1', deletedFlag: true }],
  } });
  assert.equal(v.data.students[0].deleted, true);
  assert.equal(v.data.students[1].deleted, true);
  assert.equal(v.data.students[2].deleted, true);
  assert.equal(v.data.students[3].status, 'archived');
  assert.equal(v.data.lessons[0].deleted, true);
  const tie = dedupeById([
    { id: 'x', name: 'live', updatedAt: 100 },
    { id: 'x', name: 'gone', updatedAt: 100, deletedFlag: true } as any,
  ]);
  assert.equal((tie[0] as any).name, 'gone');
  const ss: any = sanitizeSchoolSettings({
    teachers: [
      { id: 't1', name: 'A', deleted: 'true' },
      { id: 't2', name: 'B', deletedAt: '2026-12-01' },
      { id: 't3', name: 'C', isDeleted: 'yes' },
      { id: 't4', name: 'D' },
    ],
    stageManagers: [
      { id: 'm1', name: 'M', deleted: true },
      { id: 'm2', name: 'N' },
    ],
    stageSecretaries: [
      { id: 'e1', name: 'E', deleted: 'true' },
      { id: 'e2', name: 'F' },
    ],
  });
  assert.deepEqual(ss.teachers.map((t: any) => t.isActive),
    [false, false, false, true]);
  assert.deepEqual(ss.stageManagers.map((m: any) => m.id), ['m2']);
  assert.deepEqual(ss.stageSecretaries.map((s: any) => s.id), ['e2']);
}

// 2) Supervision enums: German spellings (the school's other UI
//    language) and remaining Arabic forms reset every supervision
//    enum to its default — gesendet reports/plans restored
//    draft/not_sent (resend risk), erledigt complaints/plans
//    restored new/ACTIVE, unentschuldigt showed excused, a
//    cancelled planned visit (abgesagt/ausgefallen) resurrected
//    as planned. HodHub read side: plan.status==='sent' and raw
//    absenceStatus/absenceScope/type compares miscounted the same
//    variants live (toggle re-sent an already-sent plan).
{
  for (const st of ['اكتمل', 'أنجز', 'تم إنجازه', 'أغلق', 'حُلت',
    'تم حل المشكلة', 'انتهت المتابعة', 'أتمت', 'اكتملت الخطة']) {
    assert.equal(sanitizeActionPlanRecord({ id: 'x', status: st }, 0).status,
      'RESOLVED', st);
  }
  const ss: any = sanitizeSchoolSettings({
    bookletObservations: ['abgeschlossen', 'erledigt', 'teilweise',
      'nicht erledigt', 'اكتملت', 'غير منجزة']
      .map((s, i) => ({ id: 'b' + i, status: s })),
    weeklyPlanStatuses: ['gesendet', 'versendet', 'bestätigt',
      'nicht gesendet', 'تم إرسالها', 'مؤكدة', 'فيها مشكلة']
      .map((s, i) => ({ id: 'w' + i, status: s })),
    stageReports: ['gesendet', 'versendet', 'geschickt', 'Entwurf',
      'تم إرسالها', 'أرسلت'].map((s, i) => ({ id: 'r' + i, status: s })),
    parentComplaints: ['neu', 'in Bearbeitung', 'erledigt',
      'geschlossen', 'abgelehnt', 'قيد الحل', 'تمت تسويتها']
      .map((s, i) => ({ id: 'c' + i, status: s })),
    staffAttendanceRecords: ['abwesend', 'verspätet',
      'früher gegangen', 'krank', 'Urlaub', 'حضور متأخرة',
      'انصراف مبكرة'].map((s, i) => ({
        id: 'a' + i, type: s, date: '2026-12-21',
        absenceStatus: ['unentschuldigt', 'entschuldigt', 'مصرح',
          'غير مصرح', 'بدون إذن', 'بإذن', 'ohne Entschuldigung'][i],
      })),
    termVisitPlannerSettings: { plannedVisits: ['geplant',
      'abgeschlossen', 'ausgefallen', 'verschoben', 'abgesagt',
      'تمت زيارتها', 'أجلت الزيارة']
      .map((s, i) => ({ id: 'v' + i, status: s })) },
  });
  assert.deepEqual(ss.bookletObservations.map((x: any) => x.status),
    ['completed', 'completed', 'partially_completed', 'not_completed',
     'completed', 'not_completed']);
  assert.deepEqual(ss.weeklyPlanStatuses.map((x: any) => x.status),
    ['sent', 'sent', 'confirmed', 'not_sent', 'sent', 'confirmed',
     'issue']);
  assert.deepEqual(ss.stageReports.map((x: any) => x.status),
    ['sent', 'sent', 'sent', 'draft', 'sent', 'sent']);
  assert.deepEqual(ss.parentComplaints.map((x: any) => x.status),
    ['new', 'in_progress', 'resolved', 'resolved', 'resolved',
     'in_progress', 'resolved']);
  assert.deepEqual(ss.staffAttendanceRecords.map((x: any) => x.type),
    ['absence', 'late_arrival', 'early_leave', 'absence', 'absence',
     'late_arrival', 'early_leave']);
  assert.deepEqual(
    ss.staffAttendanceRecords.map((x: any) => x.absenceStatus),
    ['unexcused', 'excused', 'excused', 'unexcused', 'unexcused',
     'excused', 'unexcused']);
  assert.deepEqual(
    ss.termVisitPlannerSettings.plannedVisits.map((x: any) => x.status),
    ['planned', 'completed', 'cancelled', 'rescheduled', 'cancelled',
     'completed', 'rescheduled']);
  // HodHub live read side.
  assert.equal(normalizeWeeklyPlanStatus('Sent'), 'sent');
  assert.equal(normalizeWeeklyPlanStatus('تم الإرسال'), 'sent');
  assert.equal(normalizeWeeklyPlanStatus('gesendet'), 'sent');
  assert.equal(normalizeWeeklyPlanStatus('confirmed'), 'confirmed');
  assert.equal(normalizeWeeklyPlanStatus('مؤكدة'), 'confirmed');
  assert.equal(normalizeWeeklyPlanStatus('not_sent'), 'not_sent');
  assert.equal(normalizeWeeklyPlanStatus('junk'), 'not_sent');
  assert.equal(isWeeklyPlanSent({ status: 'submitted' }), true);
  assert.equal(isWeeklyPlanSent({ status: 'not_sent' }), false);
  assert.equal(normalizeAbsenceStatus('UNEXCUSED'), 'unexcused');
  assert.equal(normalizeAbsenceStatus('بدون عذر'), 'unexcused');
  assert.equal(normalizeAbsenceStatus('unentschuldigt'), 'unexcused');
  assert.equal(normalizeAbsenceStatus('بعذر'), 'excused');
  assert.equal(normalizeAbsenceStatus('junk'), undefined);
  assert.equal(normalizeAbsenceScope('LESSON_BASED'), 'lesson_based');
  assert.equal(normalizeAbsenceScope('lesson-based'), 'lesson_based');
  assert.equal(normalizeAbsenceScope('حصص'), 'lesson_based');
  assert.equal(normalizeAbsenceScope('يوم كامل'), 'full_day');
  const hod = readFileSync(
    new URL('../components/HodHubView.tsx', import.meta.url), 'utf8');
  assert.ok(!/plan\.status === 'sent'/.test(hod),
    'HodHub weekly-plan sent checks must not compare raw status');
  assert.ok(!/targetPlan\.status === 'sent'/.test(hod),
    'HodHub plan toggle must not compare raw status');
  assert.ok(!/absenceStatus === '(un)?excused'/.test(hod),
    'HodHub absence excused checks must not compare raw status');
  assert.ok(!/absenceScope === 'lesson_based'/.test(hod),
    'HodHub absence scope check must not compare raw scope');
}

// 3) MCP key strip: alternate/personal/landline/cell/mobile phone
//    spellings, social handles, zoomCode, bare creditCard/debitCard,
//    identity-number family, teacherOnlyNotes, anyone-with-link
//    host link keys (dropbox/mega/icloud/notion/canva/loom),
//    private/conference/webinar urls, streamKey, host/google/auth
//    ids and payment destinations (crypto/paypal/beneficiary)
//    survived. Address/DOB/medical/salary/family/lat-long keys are
//    a product call — deliberately not asserted either way.
{
  const stripped = [
    'emergencyContactPhone', 'alternatePhone', 'secondaryPhone',
    'personalPhone', 'landline', 'cellPhone', 'mobilePhone',
    'whatsappMobile', 'tiktokHandle', 'snapchatHandle',
    'discordHandle', 'zoomCode', 'creditCard', 'debitCard',
    'nationalNumber', 'identityNumber', 'idNumber', 'licenseNumber',
    'teacherOnlyNotes', 'dropboxLink', 'megaLink', 'icloudLink',
    'notionLink', 'canvaLink', 'loomLink', 'privateUrl',
    'conferenceUrl', 'webinarUrl', 'streamKey', 'hostId',
    'googleUserId', 'authUid', 'cryptoAddress', 'paypalEmail',
    'paypalHandle', 'beneficiaryAccount', 'recipientAccount',
    'payoutAccount', 'privateEmail',
  ];
  const kept = [
    'landlineEnabled', 'cellName', 'mobileCount', 'handleCount',
    'zoomTitle', 'cardName', 'identityVerified', 'licenseCount',
    'noteText', 'linkCount', 'urlCount', 'streamTitle', 'hostName',
    'cryptoName', 'paypalEnabled', 'accountName',
    'emailVerified', 'conferenceTitle', 'webinarTitle',
  ];
  const obj: any = {};
  for (const k of [...stripped, ...kept]) obj[k] = 'V_' + k;
  const out: any = stripCreds(obj);
  for (const k of stripped) assert.ok(!(k in out), `${k} must be stripped`);
  for (const k of kept) assert.ok(k in out, `${k} must stay`);
}

// 4) MCP free text: qualifier/is-eaten labels (كلمة سر الحصة ate
//    الحصة as the value, username/PIN code/reset password ate
//    is/link), بيانات الدخول/الحساب, اسم المستخدم, محفظتي,
//    رابط تسجيل الدخول/إعادة تعيين/خاص/سري/الدعوة, magic/private/
//    secret link, رمز دخول الحصة, الرقم السري للحساب,
//    Kennwort für meinen Zoom-Account / password for my account,
//    /secret/ + /reset-password/ token paths and pypi-/vercel_
//    bare keys leaked whole.
{
  const leaks = [
    'كلمة سر الحصة abc12345', 'باسورد الحصة abc12345',
    'كلمة سر حساب الزوم abc12345', 'بيانات الدخول abc12345',
    'بيانات الحساب abc12345', 'اسم المستخدم abc12345',
    'username is abc12345', 'Benutzername ist abc12345',
    'رقم محفظتي abc12345', 'محفظتي abc12345',
    'رابط تسجيل الدخول abc12345', 'رابط إعادة تعيين abc12345',
    'reset password link abc12345', 'magic link abc12345',
    'private link abc12345', 'secret link abc12345',
    'رابط خاص abc12345', 'رابط سري abc12345',
    'رابط الدعوة abc12345', 'رمز دخول الحصة abc12345',
    'الرقم السري للحساب abc12345', 'PIN code is abc12345',
    'Kennwort für meinen Zoom-Account abc12345',
    'Passwort für das Meeting abc12345',
    'password for my account abc12345',
    'https://example.com/secret/abc12345def',
    'https://example.com/reset-password/abc12345def',
    'pypi-' + 'A'.repeat(40), 'vercel_' + 'A'.repeat(24),
  ];
  for (const t of leaks) {
    assert.ok(!redactLinks(t).includes('abc12345')
      && !redactLinks(t).includes('A'.repeat(24)),
    `leak: ${t} => ${redactLinks(t)}`);
  }
  assert.equal(redactLinks('the password is required for zoom'),
    'the password is required for zoom');
  assert.equal(redactLinks('username is required'), 'username is required');
}

// 5) Settings search: the währung transliteration key was dead
//    (lookup runs on the normalized query 'wahrung'), German
//    dunkelmodus/hellmodus/schriftgröße/aktualisierung, Arabic
//    الوضع الليلي/الداكن, تكبير الخط, الاهتزاز, استعادة النسخة,
//    تصدير/استيراد (keywords carry only export/import) and English
//    dark/light mode, text size, factory reset, clear cache,
//    check for updates never matched the real settings items.
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const theme = 'theme appearance color accent dark light amoled tinted language arabic english german ثيم لون مظهر داكن فاتح لغة عربي';
  const backup = 'backup restore export import data health cleanup reset delete نسخ احتياطي استعادة بيانات حذف تنظيف';
  const cases: Array<[string, string]> = [
    ['währung', 'profile teacher name email schedule hours currency ملف شخصي اسم معلم ساعات عمل عملة'],
    ['wahrung', 'profile teacher name email schedule hours currency ملف شخصي اسم معلم ساعات عمل عملة'],
    ['dunkelmodus', theme], ['hellmodus', theme],
    ['الوضع الليلي', theme], ['الوضع الداكن', theme],
    ['dark mode', theme], ['light mode', theme],
    ['تكبير الخط', 'font size خط'], ['text size', 'font size خط'],
    ['schriftgröße', 'font size خط'], ['schriftgroesse', 'font size خط'],
    ['الاهتزاز', 'sound vibration صوت'],
    ['استعادة النسخة', backup], ['تصدير', backup], ['استيراد', backup],
    ['factory reset', 'danger erase wipe reset delete clear منطقة الخطر مسح حذف إعادة تعيين'],
    ['clear cache', 'repair maintenance health cleanup duplicate إصلاح صيانة فحص سلامة تنظيف مكرر'],
    ['check for updates', 'about version build wizard developer update حول التطبيق إصدار نسخة مطور معالج'],
    ['aktualisierung', 'about version build wizard developer update حول التطبيق إصدار نسخة مطور معالج'],
  ];
  for (const [q, kw] of cases) {
    assert.ok(matchesSettingsSearch(item(kw), q), `search ${q} vs ${kw}`);
  }
}

// 6) CSV/ICS: fullwidth formula starters (＝＋－＠｜ — spreadsheet
//    parsers NFKC-fold them to = + - @ |), U+2212 minus and
//    U+FE66 small equals hid the formula from the guard; a cell
//    carrying U+2028/U+0085 line separators went unquoted and
//    split the row in strict parsers. ICS text kept the format/
//    blank spoof chars the CSV guard already strips (U+2065,
//    U+FFF0, U+061D, U+0890, U+08E2, U+180F, shorthand/Egyptian
//    format controls, Hangul/Khmer fillers, Braille blank,
//    object-replacement, variation selectors).
{
  for (const s of ['＝2+2', '＋2+2', '－2+2', '＠SUM(A1)', '｜cmd',
    '−2+2', '﹦2+2']) {
    assert.ok(escapeCsvCell(s).startsWith("'"), `csv ${JSON.stringify(s)}`);
  }
  assert.ok(escapeCsvCell('a\u2028b').startsWith('"'));
  assert.ok(escapeCsvCell('a\u0085b').startsWith('"'));
  assert.equal(escapeCsvCell('normal'), 'normal');
  const ics = escapeIcsText(
    'a\u2065b\uFFF0c\u061Dd\u0890e\u08E2f\u180Fg\u{1BCA0}h'
    + '\u{13430}i\u115Fj\u17B4k\u2800l\u3164m\uFFA0n\uFFFC'
    + 'o\uFE0Fp\u{E0100}q');
  assert.equal(ics, 'abcdefghijklmnopq');
}

// 7) Backup password asymmetry: a password SET with tatweel /
//    fullwidth / NBSP / Persian / diacritics / zero-width could
//    never be typed back in its plain form (decrypt variants only
//    strip mangling from the typed side), and ẞ/ٱ spellings read
//    as wrong password. Encrypt now stores the canonical form;
//    decrypt tries the canonical typed form plus the legacy
//    variants, so old backups still open.
{
  const payload = { hello: 'world' };
  const pairs: Array<[string, string]> = [
    ['مدرســة', 'مدرسة'], ['ＰＡＳＳ', 'PASS'],
    ['pass word', 'pass word'], ['یكتب', 'يكتب'],
    ['كَلِمَة', 'كلمة'], ['pass​word', 'password'],
    ['ẞpass', 'sspass'], ['ẞpass', 'ßpass'],
    ['ٱلسلام', 'السلام'],
    ['مسؤول مدرسة١٢٣', 'مسئول مدرسه123'],
    ['مدرسة', 'مدرســة'],
  ];
  for (const [orig, typed] of pairs) {
    const enc = await encryptBackupData(payload, orig);
    const dec = await decryptBackupData(enc, typed);
    assert.deepEqual(dec, payload, `${orig} typed as ${typed}`);
  }
}

console.log('review23Round31SettingsMcp20261221: all assertions passed');
