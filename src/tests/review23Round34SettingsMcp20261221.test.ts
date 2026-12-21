import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  validateAndSanitizeBackupPayload, normalizeArchivedState,
  sanitizeSchoolSettings, encryptBackupData, decryptBackupData,
} from '../utils/backupEngine';
import {
  __redactLiveLinksFromTextForTesting as redactLinks,
  __stripCredentialKeysForTesting as stripCreds,
} from '../api/mcpServer';
import { matchesSettingsSearch } from '../utils/settingsSearch';
import { escapeCsvCell, foldIcsLine } from '../utils/exportUtils';
import {
  normalizeWeeklyPlanStatus, normalizeStaffAttendanceType,
  normalizeAbsenceStatus, normalizeAbsenceScope, normalizeSchoolNoteType,
  isHodRecordDeleted, isActionPlanActive,
} from '../utils/hodRecordUtils';
import {
  normalizeStaffAttendanceType as staffType,
  normalizeStaffAttendanceScope as staffScope,
  normalizeStaffAttendanceAbsenceStatus as staffAbsenceStatus,
} from '../utils/staffAttendanceUtils';

/** Review23 ROUND34 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round34SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Lead raw .deleted: SmartBackupCenter (synthesized-tombstone
//    drop + active-session lesson), ActionPlansView, HodStudentsView
//    complaints, DetailedStaffAttendanceModal and staffAttendanceUtils
//    read the raw flag — deleted:'false' hid live records while
//    isDeleted/deletedAt/status:'deleted'/deleted:'نعم' resurrected.
{
  const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
  for (const p of ['../components/SmartBackupCenter.tsx',
    '../components/ActionPlansView.tsx', '../components/HodStudentsView.tsx',
    '../components/DetailedStaffAttendanceModal.tsx',
    '../utils/staffAttendanceUtils.ts']) {
    const src = read(p);
    assert.ok(!/\.(deleted)\b(?!\s*[:=])/.test(
      src.replace(/deleted:\s*(true|false)/g, '').replace(/\.deletedAt/g, '')
        .replace(/normalizeArchivedState\([^)]*\)\.deleted/g, '')),
      `${p} still reads raw .deleted`);
  }
}

// 2) Backup resurrection: soft_deleted/soft-deleted/soft deleted
//    (the codebase's own term), discarded, in_trash/trash, Arabic
//    اتشال/انحذف/تم حذفه, German vernichtet, discarded/inTrash
//    flags, discardedAt/deletionDate/dateDeleted stamps and
//    shelved/in_archive/في الأرشيف/archiveDate restored live/active;
//    deleted:'نعم'/'ايوه'/'ja'/'deleted' and archived:'نعم'/
//    'archived' flag spellings restored live/active too.
//    (inactive/cancelled/hidden/disabled/archivedBatchAt untouched.)
{
  for (const s of ['soft_deleted', 'soft-deleted', 'soft deleted',
    'discarded', 'in_trash', 'trash', 'اتشال', 'انحذف', 'تم حذفه',
    'vernichtet'])
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
  for (const f of ['isDiscarded', 'discarded', 'inTrash', 'isInTrash'])
    assert.equal(normalizeArchivedState({ [f]: true }).deleted, true, f);
  for (const f of ['discardedAt', 'deletionDate', 'dateDeleted'])
    assert.equal(normalizeArchivedState({ [f]: '2026-12-01' }).deleted, true, f);
  for (const s of ['shelved', 'in_archive', 'في الأرشيف'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  assert.equal(normalizeArchivedState({ isShelved: true }).archived, true);
  assert.equal(normalizeArchivedState({ archiveDate: '2026-12-01' }).archived, true);
  for (const v of ['نعم', 'ايوه', 'أيوه', 'ja', 'deleted'])
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
  for (const v of ['نعم', 'archived'])
    assert.equal(normalizeArchivedState({ archived: v }).archived, true, v);
  assert.equal(normalizeArchivedState({ deleted: 'لا' }).deleted, false);
  assert.equal(normalizeArchivedState({ discarded: false }).deleted, false);
  assert.equal(normalizeArchivedState({ discardedAt: 'false' }).deleted, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'soft_deleted' },
      { id: 's2', name: 'B', deleted: 'نعم' },
      { id: 's3', name: 'C', status: 'shelved' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(isHodRecordDeleted({ status: 'soft_deleted' }), true);
  assert.equal(isHodRecordDeleted({ isDiscarded: true }), true);
  assert.equal(isHodRecordDeleted({ deletionDate: '2026-12-01' }), true);
  assert.equal(isHodRecordDeleted({ discarded: false }), false);
}

// 3) MCP keys: wallet providers beyond R33 (payeer/skrill/neteller/
//    perfectMoney/webmoney/advcash/orangeMoney/wePay/valu),
//    pinterest/x handles, zoomPmi, classroom/teams/webex/exam/test/
//    quiz/assignment/submission codes, scratchCodes, national-
//    insurance/tax-id/driving-licence, bankAccountHolder,
//    cvvNumber, transitNumber, publicKeyFingerprint/gpgKey/
//    decryptionKey, drive-file/dropbox-path/s3/storage/file/local
//    paths, deviceSerial/imeiNumber/ipv4+ipv6, group-invite/workspace
//    links (whatsapp/discord/slack/signal), paymentQrCode/qrCodeData/
//    barcodeData/nfc+rfid tag ids survived. (address/DOB/medical/
//    salary/family/lat-long untouched — product call.)
{
  const leak = ('payeerId skrillEmail netellerEmail perfectMoneyId '
    + 'webmoneyPurse advcashWallet orangeMoneyNumber wePayNumber '
    + 'valuAccount pinterestUsername xHandle zoomPmi classroomCode '
    + 'teamsCode webexCode examCode testCode quizCode assignmentCode '
    + 'submissionCode scratchCodes nationalInsuranceNumber taxIdNumber '
    + 'drivingLicenceNumber bankAccountHolder cvvNumber transitNumber '
    + 'publicKeyFingerprint gpgKey decryptionKey googleDriveFileId '
    + 'driveFileId dropboxPath s3Bucket s3Key storagePath filePath '
    + 'localPath deviceSerial imeiNumber ipv4Address ipv6Address '
    + 'whatsappGroupInvite discordServerInvite slackWorkspace '
    + 'signalGroupLink paymentQrCode qrCodeData barcodeData nfcTagId '
    + 'rfidTagId').split(' ');
  const obj: any = { name: 'keep', walletName: 'keep', profileName: 'keep',
    linkCount: 2, noteText: 'keep', hostName: 'keep', cardName: 'keep',
    deviceName: 'keep', courseName: 'keep', sessionNumber: 4,
    calendarName: 'keep', taxRate: 5, sortOrder: 6, bankName: 'keep',
    examTitle: 'keep', quizTitle: 'keep', fileName: 'keep',
    storageUsed: 7, qrEnabled: true };
  leak.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of leak) assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.name, 'keep');
  assert.equal(out.examTitle, 'keep');
  assert.equal(out.fileName, 'keep');
  assert.equal(out.storageUsed, 7);
  assert.equal(out.qrEnabled, true);
  assert.equal(out.taxRate, 5);
}

// 4) MCP free text: رقم سري (bare, الرقم السري was known), exam/
//    quiz code labels EN+AR, meet code, zoom pmi / personal
//    meeting id, رقم الكارت, mother-maiden-name EN+AR leaked;
//    social profile hosts (tiktok/snapchat/linkedin/x/twitter),
//    sheets.google.com, goo.gl shortener and payment hosts
//    (paymob/fawry/instapay.eg) leaked scheme-less.
{
  for (const t of ['رقم سري: 1234', 'exam code: ABC123',
    'كود الامتحان: ABC123', 'quiz code: ABC123', 'كود الكويز: ABC123',
    'meet code: abc-defg-hij', 'zoom pmi: 1234567890',
    'personal meeting id: 1234567890', 'رقم الكارت: 4111111111111111',
    'mother maiden name: Smith', 'اسم الأم قبل الزواج: سعاد'])
    assert.ok(!/(ABC123|1234|1234567890|4111111111111111|Smith|سعاد|abc-defg)/
      .test(redactLinks(t)), `redacted: ${t} -> ${redactLinks(t)}`);
  assert.equal(redactLinks('exam code is required'), 'exam code is required');
  const hosts = ['tiktok' + '.com/@abdo', 'snapchat' + '.com/add/abdo',
    'linkedin' + '.com/in/abdo', 'x' + '.com/abdo',
    'twitter' + '.com/abdo',
    'sheets' + '.google.com/spreadsheets/d/ABC123/edit',
    'goo' + '.gl/abc123', 'paymob' + '.com/abc123',
    'fawry' + '.com/abc123', 'instapay' + '.eg/abc123'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abc'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 5) Supervision enums: weekly-plan تم الاطلاع/اطلع عليه/erhalten/
//    angekommen reset to not_sent (resend risk), قيد التنفيذ/
//    in Bearbeitung likewise; stage-report same restored draft;
//    staff-attendance حاضر متأخر/verspätung showed absence,
//    خروج قبل الموعد/vorzeitig gegangen showed absence — and the
//    staffAttendanceUtils normalizers (metrics/modal) were
//    lowercase-only, so every Arabic/German type counted nothing;
//    absence status معذور/عذر مقبول/ohne Grund/mit+keine
//    Entschuldigung undefined; scope اليوم كله/طوال اليوم/
//    ganztägig full-day and فترة واحدة/einzelstunde/بعض الحصص
//    lesson undefined; note type طلاب/طالبات/schülerin/فصول/
//    صفوف/klassen vanished from their tabs; action-plan
//    تم التنفيذ/نفذت/umgesetzt counted active.
//    (half-day scope + action-plan ملغي/متوقفة untouched.)
{
  assert.equal(normalizeWeeklyPlanStatus('تم الاطلاع'), 'confirmed');
  assert.equal(normalizeWeeklyPlanStatus('اطلع عليه'), 'confirmed');
  assert.equal(normalizeWeeklyPlanStatus('erhalten'), 'confirmed');
  assert.equal(normalizeWeeklyPlanStatus('angekommen'), 'confirmed');
  assert.equal(normalizeWeeklyPlanStatus('قيد التنفيذ'), 'sent');
  assert.equal(normalizeWeeklyPlanStatus('in Bearbeitung'), 'sent');
  assert.equal(normalizeStaffAttendanceType('حاضر متأخر'), 'late_arrival');
  assert.equal(normalizeStaffAttendanceType('verspätung'), 'late_arrival');
  assert.equal(normalizeStaffAttendanceType('خروج قبل الموعد'), 'early_leave');
  assert.equal(normalizeStaffAttendanceType('vorzeitig gegangen'), 'early_leave');
  assert.equal(staffType('تأخير'), 'late_arrival');
  assert.equal(staffType('حضور متأخر'), 'late_arrival');
  assert.equal(staffType('انصراف مبكر'), 'early_leave');
  assert.equal(staffType('غياب'), 'absence');
  assert.equal(staffType('verspätet'), 'late_arrival');
  assert.equal(staffScope('حصص'), 'lesson_based');
  assert.equal(staffScope('يوم كامل'), 'full_day');
  assert.equal(staffAbsenceStatus({ absenceStatus: 'بدون عذر' }), 'unexcused');
  assert.equal(staffAbsenceStatus({ absenceStatus: 'معذور' }), 'excused');
  assert.equal(normalizeAbsenceStatus('معذور'), 'excused');
  assert.equal(normalizeAbsenceStatus('عذر مقبول'), 'excused');
  assert.equal(normalizeAbsenceStatus('ohne Grund'), 'unexcused');
  assert.equal(normalizeAbsenceStatus('mit Entschuldigung'), 'excused');
  assert.equal(normalizeAbsenceStatus('keine Entschuldigung'), 'unexcused');
  assert.equal(normalizeAbsenceScope('اليوم كله'), 'full_day');
  assert.equal(normalizeAbsenceScope('طوال اليوم'), 'full_day');
  assert.equal(normalizeAbsenceScope('ganztägig'), 'full_day');
  assert.equal(normalizeAbsenceScope('فترة واحدة'), 'lesson_based');
  assert.equal(normalizeAbsenceScope('einzelstunde'), 'lesson_based');
  assert.equal(normalizeAbsenceScope('بعض الحصص'), 'lesson_based');
  assert.equal(normalizeSchoolNoteType('طلاب'), 'student');
  assert.equal(normalizeSchoolNoteType('طالبات'), 'student');
  assert.equal(normalizeSchoolNoteType('schülerin'), 'student');
  assert.equal(normalizeSchoolNoteType('فصول'), 'class');
  assert.equal(normalizeSchoolNoteType('صفوف'), 'class');
  assert.equal(normalizeSchoolNoteType('klassen'), 'class');
  assert.equal(isActionPlanActive({ status: 'تم التنفيذ' }), false);
  assert.equal(isActionPlanActive({ status: 'نفذت' }), false);
  assert.equal(isActionPlanActive({ status: 'umgesetzt' }), false);
  assert.equal(isActionPlanActive({ status: 'قيد التنفيذ' }), true);
  const ss: any = sanitizeSchoolSettings({
    weeklyPlanStatuses: [
      { id: 'w1', status: 'تم الاطلاع' }, { id: 'w2', status: 'erhalten' },
      { id: 'w3', status: 'قيد التنفيذ' },
    ],
    stageReports: [
      { id: 'r1', status: 'تم الاطلاع' }, { id: 'r2', status: 'in Bearbeitung' },
    ],
    staffAttendanceRecords: [
      { id: 'a1', type: 'حاضر متأخر', absenceScope: 'اليوم كله', absenceStatus: 'معذور' },
      { id: 'a2', type: 'verspätung', absenceScope: 'فترة واحدة', absenceStatus: 'ohne Grund' },
      { id: 'a3', type: 'خروج قبل الموعد', absenceScope: 'ganztägig' },
    ],
    actionPlans: [
      { id: 'p1', status: 'تم التنفيذ' }, { id: 'p2', status: 'umgesetzt' },
      { id: 'p3', status: 'قيد التنفيذ' },
    ],
  });
  assert.deepEqual(ss.weeklyPlanStatuses.map((w: any) => w.status),
    ['confirmed', 'confirmed', 'sent']);
  assert.deepEqual(ss.stageReports.map((r: any) => r.status), ['sent', 'sent']);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.type),
    ['late_arrival', 'late_arrival', 'early_leave']);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.absenceScope),
    ['full_day', 'lesson_based', 'full_day']);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.absenceStatus),
    ['excused', 'unexcused', undefined]);
  assert.deepEqual(ss.actionPlans.map((p: any) => p.status),
    ['RESOLVED', 'RESOLVED', 'ACTIVE']);
}

// 6) Settings search: Arabic/German synonyms of the real keywords
//    never matched (منبه/wecker, شكل/aussehen, لغات/sprachen,
//    مصروفات/ausgaben, gebetszeit, abgleich, zeugnis, مشرف/
//    schulaufsicht, حماية/sicherheit, خطوط/schriftart, رنين/
//    klingelton, مواعيد/termine, تلاميذ/schüler, واجبات/
//    hausaufgaben, تقارير/berichte, تحديثات, مسح/löschen,
//    أرقام/telefonnummern).
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const cases: Array<[string, string]> = [
    ['notifications alerts reminder إشعارات تنبيه', 'منبه'],
    ['notifications alerts reminder إشعارات تنبيه', 'wecker'],
    ['appearance theme dark light مظهر سمة', 'شكل'],
    ['appearance theme dark light مظهر سمة', 'aussehen'],
    ['language arabic english german لغة', 'لغات'],
    ['language arabic english german لغة', 'sprachen'],
    ['finance payment currency مال دفع عملة', 'مصروفات'],
    ['finance payment currency مال دفع عملة', 'ausgaben'],
    ['prayer adhan worship صلاة أذان عبادة', 'gebetszeit'],
    ['sync devices pairing مزامنة أجهزة اقتران', 'abgleich'],
    ['certificates templates شهادات قوالب', 'zeugnis'],
    ['school supervision visits مدرسة إشراف زيارات', 'مشرف'],
    ['school supervision visits مدرسة إشراف زيارات', 'schulaufsicht'],
    ['password security كلمة مرور أمان', 'حماية'],
    ['password security كلمة مرور أمان', 'sicherheit'],
    ['font text size خط', 'خطوط'],
    ['font text size خط', 'schriftart'],
    ['sound audio vibration صوت اهتزاز', 'رنين'],
    ['sound audio vibration صوت اهتزاز', 'klingelton'],
    ['calendar schedule تقويم جدول', 'مواعيد'],
    ['calendar schedule تقويم جدول', 'termine'],
    ['students groups طلاب مجموعات', 'تلاميذ'],
    ['students groups طلاب مجموعات', 'schüler'],
    ['homework assignments واجب', 'واجبات'],
    ['homework assignments واجب', 'hausaufgaben'],
    ['reports parent تقرير ولي أمر', 'تقارير'],
    ['reports parent تقرير ولي أمر', 'berichte'],
    ['update version تحديث إصدار', 'تحديثات'],
    ['erase delete data حذف بيانات', 'مسح'],
    ['erase delete data حذف بيانات', 'löschen'],
    ['contacts phone جهات اتصال هاتف', 'أرقام'],
    ['contacts phone جهات اتصال هاتف', 'telefonnummern'],
  ];
  for (const [kw, q] of cases)
    assert.ok(matchesSettingsSearch(item(kw) as any, q), `${q} -> ${kw}`);
}

// 7) CSV/ICS: small-form formula starters (﹢ U+FE62, ﹣ U+FE63,
//    ﹫ U+FE6B — NFKC folds them to + - @ like ﹦) hid the formula;
//    VT/FF inside a cell went unquoted and split the row in
//    strict parsers; ICS folding split an emoji hair component
//    (U+1F9B0) and a gender sign (U+2640) from their base.
{
  assert.equal(escapeCsvCell('\uFE62cmd'), "'\uFE62cmd");
  assert.equal(escapeCsvCell('\uFE63cmd'), "'\uFE63cmd");
  assert.equal(escapeCsvCell('\uFE6Bcmd'), "'\uFE6Bcmd");
  assert.equal(escapeCsvCell('x\u000By'), '"x\u000By"');
  assert.equal(escapeCsvCell('x\u000Cy'), '"x\u000Cy"');
  assert.equal(escapeCsvCell('plain'), 'plain');
  const line = 'X'.repeat(72) + '\u{1F469}\u{1F9B0} hair';
  const folded = foldIcsLine(line);
  assert.ok(!folded.split('\r\n').some((p) => /^ [\u{1F9B0}-\u{1F9B3}]/u.test(p)),
    `hair component split: ${JSON.stringify(folded)}`);
  assert.equal(folded.replace(/\r\n /g, ''), line);
  const line2 = 'X'.repeat(72) + '\u{1F3CB}\u2640 sign';
  const folded2 = foldIcsLine(line2);
  assert.ok(!folded2.split('\r\n').some((p) => /^ [\u2640\u2642]/u.test(p)),
    `gender sign split: ${JSON.stringify(folded2)}`);
  assert.equal(folded2.replace(/\r\n /g, ''), line2);
}

// 8) Backup password: Turkish dotless ı typed i, Persian
//    پ/چ/گ/ڤ typed ب/ج/ك/ف, ♥ typed ❤ and ½ typed 1/2
//    spellings of the same password read as wrong password.
{
  const enc = await encryptBackupData(JSON.stringify({ a: 1 }), 'passı123');
  assert.equal(await decryptBackupData(enc, 'passi123'), '{"a":1}');
  const enc2 = await encryptBackupData(JSON.stringify({ a: 2 }), 'كلمة‌پچگڤ');
  assert.equal(await decryptBackupData(enc2, 'كلمةبجكف'), '{"a":2}');
  const enc3 = await encryptBackupData(JSON.stringify({ a: 3 }), 'pass♥123');
  assert.equal(await decryptBackupData(enc3, 'pass❤123'), '{"a":3}');
  const enc4 = await encryptBackupData(JSON.stringify({ a: 4 }), 'pass½123');
  assert.equal(await decryptBackupData(enc4, 'pass1/2123'), '{"a":4}');
}

console.log('review23Round34SettingsMcp20261221: all checks passed');
