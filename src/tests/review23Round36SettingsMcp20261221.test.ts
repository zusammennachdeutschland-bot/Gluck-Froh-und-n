import assert from 'node:assert/strict';
import {
  validateAndSanitizeBackupPayload, normalizeArchivedState,
  sanitizeSchoolSettings, encryptBackupData, decryptBackupData,
} from '../utils/backupEngine';
import {
  __redactLiveLinksFromTextForTesting as redactLinks,
  __stripCredentialKeysForTesting as stripCreds,
} from '../api/mcpServer';
import { matchesSettingsSearch } from '../utils/settingsSearch';
import { escapeCsvCell, escapeIcsText } from '../utils/exportUtils';
import {
  normalizeWeeklyPlanStatus, normalizeStaffAttendanceType,
  normalizeAbsenceStatus, normalizeAbsenceScope,
  isHodRecordDeleted, isActionPlanActive, isParentComplaintResolved,
} from '../utils/hodRecordUtils';

/** Review23 ROUND36 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round36SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: hard/permanent-delete and softDeleted
//    spellings (status + flag), trash-can family, Arabic محذوفه /
//    تم أرشفته / تمت أرشفته, German weggeworfen / archivierte /
//    gelöschte, and *_on / *_date / removal / recycle-bin stamps
//    restored live/active. (inactive/cancelled/hidden/disabled/
//    archivedBatchAt untouched — product calls.)
{
  for (const s of ['hard_deleted', 'permanently_deleted',
    'deleted_permanently', 'softDeleted', 'in trash can',
    'trash_can', 'محذوفه', 'weggeworfen', 'gelöschte',
    'removed_from_system'])
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
  for (const f of ['softDeleted', 'isSoftDeleted', 'hardDeleted',
    'permanentlyDeleted', 'isInRecycleBin', 'inRecycleBin'])
    assert.equal(normalizeArchivedState({ [f]: true }).deleted, true, f);
  for (const f of ['deleted_on', 'deletion_date', 'removalDate',
    'removed_on', 'trashed_at', 'recycleBinAt'])
    assert.equal(normalizeArchivedState({ [f]: '2026-12-01' }).deleted, true, f);
  for (const s of ['تم أرشفته', 'تمت أرشفته', 'أرشفته', 'archivierte'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  assert.equal(normalizeArchivedState({ archived_on: '2026-12-01' }).archived, true);
  assert.equal(normalizeArchivedState({ archive_date: '2026-12-01' }).archived, true);
  assert.equal(normalizeArchivedState({ deleted_on: 'false' }).deleted, false);
  assert.equal(normalizeArchivedState({ softDeleted: false }).deleted, false);
  assert.equal(normalizeArchivedState({ archived_on: 'null' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', softDeleted: true },
      { id: 's2', name: 'B', status: 'hard_deleted' },
      { id: 's3', name: 'C', archived_on: '2026-12-01' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(isHodRecordDeleted({ status: 'hard_deleted' }), true);
  assert.equal(isHodRecordDeleted({ status: 'in trash can' }), true);
  assert.equal(isHodRecordDeleted({ softDeleted: true }), true);
  assert.equal(isHodRecordDeleted({ deleted_on: '2026-12-01' }), true);
  assert.equal(isHodRecordDeleted({ deleted_on: 'false' }), false);
}

// 2) MCP keys: wise/payoneer/airtm accounts, solana/crypto-wallet
//    addresses, intercom/mailbox codes, pinterest/x profiles,
//    youtubeChannelId, whatsappBusinessNumber and imessage/
//    facetime ids survived. (address/DOB/medical/salary/family/
//    lat-long untouched — product call.)
{
  const leak = ('wiseAccount payoneerAccount airtmAccount '
    + 'solanaAddress cryptoWalletAddress intercomCode mailboxCode '
    + 'pinterestProfile xProfile youtubeChannelId '
    + 'whatsappBusinessNumber imessageId facetimeId').split(' ');
  const obj: any = { name: 'keep', accountName: 'keep',
    channelName: 'keep', profileName: 'keep', businessName: 'keep',
    youtubeTitle: 'keep', codeCount: 2, mailboxCount: 3 };
  leak.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of leak) assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.accountName, 'keep');
  assert.equal(out.channelName, 'keep');
  assert.equal(out.youtubeTitle, 'keep');
  assert.equal(out.mailboxCount, 3);
}

// 3) MCP free text: intercom code / كود الإنذار / security
//    question labels leaked; profile/payment hosts
//    (instagram/facebook/pinterest/wise) leaked scheme-less.
{
  for (const t of ['intercom code: 4321', 'كود الإنذار: 4321',
    'security question: Fluffy'])
    assert.ok(!/(4321|Fluffy)/.test(redactLinks(t)),
      `redacted: ${t} -> ${redactLinks(t)}`);
  assert.equal(redactLinks('intercom code is required'),
    'intercom code is required');
  const hosts = ['instagram' + '.com/abdo', 'facebook' + '.com/abdo',
    'pinterest' + '.com/abdo', 'wise' + '.com/pay/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums: weekly-plan تم عرضه/عرضته/تم فتحه/
//    geöffnet/تمت مشاهدته/gesehen reset to not_sent (resend
//    risk), يحتاج تعديلات/به أخطاء/fehlerhaft likewise;
//    staff-attendance تأخر في الوصول/verspätet angekommen
//    showed absence, انصرف قبل نهاية اليوم/früh nach Hause
//    showed absence; absence status إجازة رسمية/مهمة رسمية/
//    إجازة عارضة/dienstlich verhindert undefined and
//    unerlaubtes Fehlen showed excused; scope حصة واحدة فقط/
//    nur eine Stunde lesson and اليوم بالكامل/ganztägig
//    abwesend full-day undefined; complaint تم التعامل معها
//    counted pending; action-plan أنجزتها/خلصناها/fertig/
//    تم إنجاز الخطة counted active. (half-day scope +
//    action-plan ملغي/متوقفة untouched.)
{
  for (const s of ['تم عرضه', 'عرضته', 'تم فتحه', 'geöffnet',
    'تمت مشاهدته', 'gesehen'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'confirmed', s);
  for (const s of ['يحتاج تعديلات', 'به أخطاء', 'fehlerhaft'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
  assert.equal(normalizeStaffAttendanceType('تأخر في الوصول'), 'late_arrival');
  assert.equal(normalizeStaffAttendanceType('verspätet angekommen'), 'late_arrival');
  assert.equal(normalizeStaffAttendanceType('انصرف قبل نهاية اليوم'), 'early_leave');
  assert.equal(normalizeStaffAttendanceType('früh nach Hause'), 'early_leave');
  for (const s of ['إجازة رسمية', 'مهمة رسمية', 'إجازة عارضة',
    'dienstlich verhindert'])
    assert.equal(normalizeAbsenceStatus(s), 'excused', s);
  assert.equal(normalizeAbsenceStatus('unerlaubtes Fehlen'), 'unexcused');
  assert.equal(normalizeAbsenceScope('حصة واحدة فقط'), 'lesson_based');
  assert.equal(normalizeAbsenceScope('nur eine Stunde'), 'lesson_based');
  assert.equal(normalizeAbsenceScope('اليوم بالكامل'), 'full_day');
  assert.equal(normalizeAbsenceScope('ganztägig abwesend'), 'full_day');
  assert.equal(isParentComplaintResolved({ status: 'تم التعامل معها' }), true);
  for (const s of ['أنجزتها', 'خلصناها', 'fertig', 'تم إنجاز الخطة'])
    assert.equal(isActionPlanActive({ status: s }), false, s);
  assert.equal(isActionPlanActive({ status: 'قيد المتابعة' }), true);
  const ss: any = sanitizeSchoolSettings({
    weeklyPlanStatuses: [
      { id: 'w1', status: 'تم عرضه' }, { id: 'w2', status: 'gesehen' },
      { id: 'w3', status: 'يحتاج تعديلات' },
    ],
    stageReports: [
      { id: 'r1', status: 'تم فتحه' }, { id: 'r2', status: 'geöffnet' },
    ],
    staffAttendanceRecords: [
      { id: 'a1', type: 'تأخر في الوصول', absenceScope: 'اليوم بالكامل', absenceStatus: 'إجازة رسمية' },
      { id: 'a2', type: 'verspätet angekommen', absenceScope: 'حصة واحدة فقط', absenceStatus: 'unerlaubtes Fehlen' },
      { id: 'a3', type: 'انصرف قبل نهاية اليوم', absenceScope: 'ganztägig abwesend', absenceStatus: 'إجازة عارضة' },
    ],
    parentComplaints: [{ id: 'c1', status: 'تم التعامل معها' }],
    actionPlans: [
      { id: 'p1', status: 'خلصناها' }, { id: 'p2', status: 'fertig' },
      { id: 'p3', status: 'قيد المتابعة' },
    ],
  });
  assert.deepEqual(ss.weeklyPlanStatuses.map((w: any) => w.status),
    ['confirmed', 'confirmed', 'issue']);
  assert.deepEqual(ss.stageReports.map((r: any) => r.status), ['sent', 'sent']);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.type),
    ['late_arrival', 'late_arrival', 'early_leave']);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.absenceScope),
    ['full_day', 'lesson_based', 'full_day']);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.absenceStatus),
    ['excused', 'unexcused', 'excused']);
  assert.deepEqual(ss.parentComplaints.map((c: any) => c.status), ['resolved']);
  assert.deepEqual(ss.actionPlans.map((p: any) => p.status),
    ['RESOLVED', 'RESOLVED', 'ACTIVE']);
}

// 5) Settings search: Arabic/German synonyms of the real keywords
//    never matched (هاتف/جوال/handy/telefon, أستاذ/مدرس/حساب/
//    konto, نطاق/بصمة, ساطع/hell, حكمة/حكم, تشخيص/diagnose/
//    تكرار, تصفير/zurücksetzen, غياب, رقم النسخة).
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const cases: Array<[string, string]> = [
    ['contacts google android unify klasse phone mom جهات اتصال أرقام هواتف توحيد', 'هاتف'],
    ['contacts google android unify klasse phone mom جهات اتصال أرقام هواتف توحيد', 'جوال'],
    ['contacts google android unify klasse phone mom جهات اتصال أرقام هواتف توحيد', 'handy'],
    ['contacts google android unify klasse phone mom جهات اتصال أرقام هواتف توحيد', 'telefon'],
    ['profile teacher name email schedule hours currency ملف شخصي اسم معلم ساعات عمل عملة', 'أستاذ'],
    ['profile teacher name email schedule hours currency ملف شخصي اسم معلم ساعات عمل عملة', 'مدرس'],
    ['profile teacher name email schedule hours currency ملف شخصي اسم معلم ساعات عمل عملة', 'حساب'],
    ['profile teacher name email schedule hours currency ملف شخصي اسم معلم ساعات عمل عملة', 'konto'],
    ['cloud google firebase homework online domain sync sha1 سحابة واجبات أونلاين جوجل دومين', 'نطاق'],
    ['cloud google firebase homework online domain sync sha1 سحابة واجبات أونلاين جوجل دومين', 'بصمة'],
    ['theme appearance color accent dark light amoled tinted language arabic english german ثيم لون مظهر داكن فاتح لغة عربي', 'ساطع'],
    ['theme appearance color accent dark light amoled tinted language arabic english german ثيم لون مظهر داكن فاتح لغة عربي', 'hell'],
    ['motivation inspiration gratitude quotes daily تحفيز امتنان عبارات تشجيع يومي', 'حكمة'],
    ['motivation inspiration gratitude quotes daily تحفيز امتنان عبارات تشجيع يومي', 'حكم'],
    ['repair maintenance health cleanup duplicate إصلاح صيانة فحص سلامة تنظيف مكرر', 'تشخيص'],
    ['repair maintenance health cleanup duplicate إصلاح صيانة فحص سلامة تنظيف مكرر', 'diagnose'],
    ['repair maintenance health cleanup duplicate إصلاح صيانة فحص سلامة تنظيف مكرر', 'تكرار'],
    ['danger erase wipe reset delete clear منطقة الخطر مسح حذف إعادة تعيين', 'تصفير'],
    ['danger erase wipe reset delete clear منطقة الخطر مسح حذف إعادة تعيين', 'zurücksetzen'],
    ['school hod periods arrival departure schedule مدرسة قسم حصص حضور انصراف جدول', 'غياب'],
    ['about version build wizard developer update حول التطبيق إصدار نسخة مطور معالج', 'رقم النسخة'],
  ];
  for (const [kw, q] of cases)
    assert.ok(matchesSettingsSearch(item(kw) as any, q), `${q} -> ${kw}`);
}

// 6) CSV/ICS: Arabic number-sign / end-of-ayah / Syriac /
//    Brahmi / Egyptian format-char prefixes (U+0600–0605,
//    U+06DD, U+070F, U+110BD, U+110CD, U+13447) hid the formula
//    and survived ICS text; double-equals (U+2A75, NFKC ==) and
//    hyphen/en-dash minus spellings (U+2010/U+2013) hid it too.
{
  for (const c of ['\u0600', '\u0601', '\u0602', '\u0603', '\u0604',
    '\u0605', '\u06DD', '\u070F', '\u{110BD}', '\u{110CD}', '\u{13447}']) {
    assert.equal(escapeCsvCell(`${c}=cmd`), `'${c}=cmd`, c);
    assert.equal(escapeIcsText(`a${c}b`), 'ab', c);
  }
  for (const c of ['\u2A75', '\u2010', '\u2013'])
    assert.equal(escapeCsvCell(`${c}cmd`), `'${c}cmd`, c);
  assert.equal(escapeCsvCell('plain'), 'plain');
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: hamza seats typed as their carrier
//    (ؤ typed و, ئ typed ي), Hebrew final ם typed מ, Pashto ښ
//    typed خ and Kurdish ڕ/ڵ typed ر/ل spellings of the same
//    password read as wrong password.
{
  const enc = await encryptBackupData(JSON.stringify({ a: 1 }), 'passؤ123');
  assert.equal(await decryptBackupData(enc, 'passو123'), '{"a":1}');
  const enc2 = await encryptBackupData(JSON.stringify({ a: 2 }), 'passئ123');
  assert.equal(await decryptBackupData(enc2, 'passي123'), '{"a":2}');
  const enc3 = await encryptBackupData(JSON.stringify({ a: 3 }), 'passם123');
  assert.equal(await decryptBackupData(enc3, 'passמ123'), '{"a":3}');
  const enc4 = await encryptBackupData(JSON.stringify({ a: 4 }), 'passښ123');
  assert.equal(await decryptBackupData(enc4, 'passخ123'), '{"a":4}');
  const enc5 = await encryptBackupData(JSON.stringify({ a: 5 }), 'passڕڵ123');
  assert.equal(await decryptBackupData(enc5, 'passرل123'), '{"a":5}');
}

console.log('review23Round36SettingsMcp20261221: all checks passed');
