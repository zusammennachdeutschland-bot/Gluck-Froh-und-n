import assert from 'node:assert/strict';
import {
  validateAndSanitizeBackupPayload, normalizeArchivedState,
  sanitizeSchoolSettings, encryptBackupData, decryptBackupData,
  parseUpdatedAt,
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
  normalizeSchoolNoteType,
  isHodRecordDeleted, isActionPlanActive, isParentComplaintResolved,
} from '../utils/hodRecordUtils';

/** Review23 ROUND46 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round46SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: got-rid-of/oblivion spellings (threw
//    it away/got rid of it/gotten rid of/اتخلصت منه/تخلصت
//    منه/شيلته من عندي/مسحته من عندي/رميته بعيد/
//    ausgemistet/entsorgt und gelöscht/für immer entfernt/
//    restlos gelöscht/spurlos verschwunden/weg damit/
//    gelöscht und weg/removed completely/completely removed/
//    wiped from the system/scrubbed/flushed/sent to oblivion/
//    written off/struck off/crossed out); storage/archive/
//    records spellings (put into storage/moved to storage/
//    sent to storage/moved to the archive/put into the
//    archive/filed in the archive/kept in the archive/
//    retained in archive/اتنقل للأرشيف/نقلناه للأرشيف/
//    حطيناه في الأرشيف/اتشال في الأرشيف/اتخزن في الأرشيف/
//    in die Ablage/in der Ablage abgelegt/wegarchiviert/
//    archiviert und verstaut/put away for safekeeping/stored
//    for safekeeping/kept for the record/on file/kept on
//    file/in the records/في السجلات/محفوظ في السجلات);
//    thrown-away/expunged/written-off and on-file/records
//    flags and stamps; yup yup/yeah yeah/absolutely/of
//    course/for sure/طبعا طبعا/حاضر حاضر/من عيني/تمام اوي/
//    ايوه تمام/alles klar/👍🏻/✅✅✅/🟢🟢🟢/okay okay/roger
//    boolish restored live/active.
{
  for (const s of ['threw it away', 'got rid of it',
    'gotten rid of', 'اتخلصت منه', 'تخلصت منه',
    'شيلته من عندي', 'مسحته من عندي', 'رميته بعيد',
    'ausgemistet', 'entsorgt und gelöscht',
    'für immer entfernt', 'restlos gelöscht',
    'spurlos verschwunden', 'weg damit', 'gelöscht und weg',
    'removed completely', 'completely removed',
    'wiped from the system', 'scrubbed', 'flushed',
    'sent to oblivion', 'written off', 'struck off',
    'crossed out'])
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
  for (const s of ['put into storage', 'moved to storage',
    'sent to storage', 'moved to the archive',
    'put into the archive', 'filed in the archive',
    'kept in the archive', 'retained in archive',
    'اتنقل للأرشيف', 'نقلناه للأرشيف', 'حطيناه في الأرشيف',
    'اتشال في الأرشيف', 'اتخزن في الأرشيف', 'in die Ablage',
    'in der Ablage abgelegt', 'wegarchiviert',
    'archiviert und verstaut', 'put away for safekeeping',
    'stored for safekeeping', 'kept for the record',
    'on file', 'kept on file', 'in the records',
    'في السجلات', 'محفوظ في السجلات'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const f of ['isThrownAway', 'thrownAway', 'isExpunged',
    'inPapierkorb', 'isWrittenOff', 'writtenOff', 'struckOff',
    'isScrubbed'])
    assert.equal(normalizeArchivedState({ [f]: true }).deleted, true, f);
  for (const f of ['isOnFile', 'onFile', 'keptOnFile',
    'inRecords', 'storedForSafekeeping'])
    assert.equal(normalizeArchivedState({ [f]: true }).archived, true, f);
  for (const f of ['thrownAwayAt', 'eliminatedAt',
    'writtenOffAt', 'struckOffAt'])
    assert.equal(normalizeArchivedState({ [f]: '2026-12-01' }).deleted, true, f);
  for (const f of ['onFileAt', 'keptOnFileAt'])
    assert.equal(normalizeArchivedState({ [f]: '2026-12-01' }).archived, true, f);
  for (const v of ['yup yup', 'yeah yeah', 'absolutely',
    'of course', 'for sure', 'طبعا طبعا', 'حاضر حاضر',
    'من عيني', 'تمام اوي', 'ايوه تمام', 'alles klar',
    '👍🏻', '✅✅✅', '🟢🟢🟢', 'okay okay', 'roger'])
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
  assert.equal(normalizeArchivedState({ deleted: 'لا لا' }).deleted, false);
  assert.equal(normalizeArchivedState({ isThrownAway: false }).deleted, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'got rid of it' },
      { id: 's2', name: 'B', status: 'اتخلصت منه' },
      { id: 's3', name: 'C', status: 'moved to the archive' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(isHodRecordDeleted({ status: 'got rid of it' }), true);
  assert.equal(isHodRecordDeleted({ status: 'اتخلصت منه' }), true);
  assert.equal(isHodRecordDeleted({ isThrownAway: true }), true);
  assert.equal(isHodRecordDeleted({ thrownAwayAt: '2026-12-01' }), true);
  assert.equal(isHodRecordDeleted({ deleted: 'yup yup' }), true);
  assert.equal(isHodRecordDeleted({ isThrownAway: false }), false);
}

// 2) MCP keys: wallet/pay accounts (metamask/ledger/trezor/
//    phantom/trustWallet/exodus/atomicWallet/safepal/tangem/
//    cashApp/venmo/zelle/applePay/googlePay/samsungPay/
//    alipay/wechatPay/paytm/phonePe/momo/mpesa/fawry/aman/
//    masary/meeza/instapay/vodafoneCash/etisalatCash/
//    orangeCash) survived.
{
  const leak = ['metamaskAccount', 'ledgerAccount',
    'trezorAccount', 'phantomAccount', 'trustWalletAccount',
    'exodusAccount', 'atomicWalletAccount', 'safepalAccount',
    'tangemAccount', 'cashAppAccount', 'venmoAccount',
    'zelleAccount', 'applePayAccount', 'googlePayAccount',
    'samsungPayAccount', 'alipayAccount', 'wechatPayAccount',
    'paytmAccount', 'phonePeAccount', 'momoAccount',
    'mpesaAccount', 'fawryAccount', 'amanAccount',
    'masaryAccount', 'meezaAccount', 'instapayAccount',
    'vodafoneCashAccount', 'etisalatCashAccount',
    'orangeCashAccount'];
  const obj: any = { name: 'keep', accountName: 'keep',
    walletName: 'keep', addressName: 'keep' };
  leak.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of leak) assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.accountName, 'keep');
  assert.equal(out.walletName, 'keep');
  assert.equal(out.addressName, 'keep');
}

// 3) MCP free text: secret-code labels (Einmalpasswort/
//    Anmeldecode/كود الأمان/كود تسجيل الدخول/رمز الأمان/
//    رمز التفعيل/رمز الاسترداد and the spaced English
//    Security/One-time/Access/Login/Sign-in/Reset/Secret/
//    Auth/OTP code) leaked whole; LMS/teacher hosts
//    (onedrive/remind/canvas.com/blackboard/wordwall.com/
//    twinkl/tes/education/superteacherworksheets) leaked
//    scheme-less.
{
  for (const t of ['Einmalpasswort: 1234',
    'Anmeldecode: 1234', 'كود الأمان: 1234',
    'كود تسجيل الدخول: 1234', 'رمز الأمان: 1234',
    'رمز التفعيل: 1234', 'رمز الاسترداد: 1234',
    'Security code: 1234', 'One-time code: 1234',
    'Access code: 1234', 'Login code: 1234',
    'Sign-in code: 1234', 'Reset code: 1234',
    'Secret code: 1234', 'Auth code: 1234',
    'OTP code: 1234'])
    assert.ok(!/1234/.test(redactLinks(t)),
      `redacted: ${t} -> ${redactLinks(t)}`);
  assert.equal(redactLinks('Security code is required'),
    'Security code is required');
  const hosts = ['onedrive.com/abdo', 'remind.com/abdo',
    'canvas.com/abdo', 'blackboard.com/abdo',
    'wordwall.com/abdo', 'twinkl.com/abdo', 'tes.com/abdo',
    'education.com/abdo', 'superteacherworksheets.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums: weekly بانتظار المراجعة/zur Prüfung
//    eingereicht/eingereicht und wartet/وصلت للإدارة/عند
//    المشرف reset to not_sent (resend risk), اعتمدت/تم
//    اعتمادها/اعتماد نهائي/endgültig genehmigt/abgesegnet/
//    موافق عليها likewise, تحتاج تعديل/mit Auflagen zurück/
//    nachbesserungsbedürftig/überarbeitungsbedürftig
//    not_sent; staff وصل متأخر عن الطابور/حضر بعد بداية
//    اليوم/متأخر النهاردة showed absence and خرج قبل
//    الطابور/مشي قبل الجرس likewise; absence وفاة في
//    العائلة/Todesfall in der Familie/مرض مفاجئ/حادث
//    undefined; scope خمس عشرة/ست عشرة/سبع عشرة حصة,
//    fünfzehn/sechzehn/siebzehn Stunden, 15/16 حصة
//    undefined; complaint اتحلت نهائيا/تم إغلاقها بعد
//    الحل/abgeschlossen und gelöst counted pending; action
//    انتهت بنجاح/خلصت بنجاح/erfolgreich abgeschlossen/
//    Ziele vollständig erreicht counted active; note
//    Schüler der Schule/Kinder der Schule/أطفال المدرسة
//    vanished from the student tab. (half-day scope +
//    action-plan cancelled untouched.)
{
  for (const s of ['بانتظار المراجعة',
    'zur Prüfung eingereicht', 'eingereicht und wartet',
    'وصلت للإدارة', 'عند المشرف'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'sent', s);
  for (const s of ['اعتمدت', 'تم اعتمادها', 'اعتماد نهائي',
    'endgültig genehmigt', 'abgesegnet', 'موافق عليها'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'confirmed', s);
  for (const s of ['تحتاج تعديل', 'mit Auflagen zurück',
    'nachbesserungsbedürftig', 'überarbeitungsbedürftig'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
  for (const s of ['وصل متأخر عن الطابور',
    'حضر بعد بداية اليوم', 'متأخر النهاردة'])
    assert.equal(normalizeStaffAttendanceType(s), 'late_arrival', s);
  for (const s of ['خرج قبل الطابور', 'مشي قبل الجرس'])
    assert.equal(normalizeStaffAttendanceType(s), 'early_leave', s);
  for (const s of ['وفاة في العائلة',
    'Todesfall in der Familie', 'مرض مفاجئ', 'حادث'])
    assert.equal(normalizeAbsenceStatus(s), 'excused', s);
  assert.equal(normalizeAbsenceStatus('بدون عذر'), 'unexcused');
  for (const s of ['خمس عشرة حصة', 'ست عشرة حصة',
    'سبع عشرة حصة', 'fünfzehn Stunden', 'sechzehn Stunden',
    'siebzehn Stunden', '15 حصة', '16 حصة'])
    assert.equal(normalizeAbsenceScope(s), 'lesson_based', s);
  for (const s of ['اتحلت نهائيا', 'تم إغلاقها بعد الحل',
    'abgeschlossen und gelöst'])
    assert.equal(isParentComplaintResolved({ status: s }), true, s);
  for (const s of ['انتهت بنجاح', 'خلصت بنجاح',
    'erfolgreich abgeschlossen', 'Ziele vollständig erreicht'])
    assert.equal(isActionPlanActive({ status: s }), false, s);
  assert.equal(isActionPlanActive({ status: 'قيد المتابعة' }), true);
  assert.equal(normalizeSchoolNoteType('Schüler der Schule'), 'student');
  assert.equal(normalizeSchoolNoteType('Kinder der Schule'), 'student');
  assert.equal(normalizeSchoolNoteType('أطفال المدرسة'), 'student');
  const ss: any = sanitizeSchoolSettings({
    weeklyPlanStatuses: [
      { id: 'w1', status: 'بانتظار المراجعة' },
      { id: 'w2', status: 'تم اعتمادها' },
      { id: 'w3', status: 'تحتاج تعديل' },
    ],
    stageReports: [{ id: 'r1', status: 'وصلت للإدارة' }],
    staffAttendanceRecords: [
      { id: 'a1', type: 'وصل متأخر عن الطابور', absenceScope: 'خمس عشرة حصة', absenceStatus: 'حادث' },
      { id: 'a2', type: 'خرج قبل الطابور', absenceScope: 'fünfzehn Stunden', absenceStatus: 'Todesfall in der Familie' },
      { id: 'a3', type: 'غياب', absenceStatus: 'بدون عذر' },
    ],
    parentComplaints: [{ id: 'c1', status: 'اتحلت نهائيا' }],
    actionPlans: [
      { id: 'p1', status: 'erfolgreich abgeschlossen' },
      { id: 'p2', status: 'قيد المتابعة' },
    ],
  });
  assert.deepEqual(ss.weeklyPlanStatuses.map((w: any) => w.status),
    ['sent', 'confirmed', 'issue']);
  assert.deepEqual(ss.stageReports.map((r: any) => r.status), ['sent']);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.type),
    ['late_arrival', 'early_leave', 'absence']);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.absenceScope),
    ['lesson_based', 'lesson_based', undefined]);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.absenceStatus),
    ['excused', 'excused', 'unexcused']);
  assert.deepEqual(ss.parentComplaints.map((c: any) => c.status), ['resolved']);
  assert.deepEqual(ss.actionPlans.map((p: any) => p.status),
    ['RESOLVED', 'ACTIVE']);
}

// 5) Settings search against the REAL SettingsView keyword
//    strings: zahlungsinformationen/überweisungsdaten/بيانات
//    المحفظة الإلكترونية/رقم فودافون كاش, قوالب رسائل
//    الأهالي, رفع الواجبات أونلاين, datensynchronisierung/
//    geräteabgleichung/مزامنة الهاتف والكمبيوتر, أرقام
//    هواتف الأهالي/telefonnummern der eltern,
//    programmversion/عن البرنامج, datenlöschung/
//    kontoentfernung/حذف كل شيء/مسح الحساب نهائيا/alle
//    daten löschen, motivationssprüche/tagesmotto/عبارات
//    تحفيزية يومية/täglicher spruch, ألوان الثيم/تغيير لغة
//    البرنامج, نسخة من البيانات/daten wiederherstellen,
//    benachrichtigungseinstellungen/alarmton/إعدادات
//    الإشعارات/تنبيهات الحصص never matched.
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const pay = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const messages = 'messages whatsapp templates parent homework attendance zapfast external app desktop رسائل قوالب واتساب أولياء أمور زاب فاست كمبيوتر';
  const cloud = 'cloud google firebase homework online domain sync sha1 سحابة واجبات أونلاين جوجل دومين';
  const sync = 'sync devices pair pin qr مزامنة أجهزة ربط رمز اقتران';
  const contacts = 'contacts google android unify klasse phone mom جهات اتصال أرقام هواتف توحيد';
  const about = 'about version build wizard developer update حول التطبيق إصدار نسخة مطور معالج';
  const danger = 'danger erase wipe reset delete clear منطقة الخطر مسح حذف إعادة تعيين';
  const motivation = 'motivation inspiration gratitude quotes daily تحفيز امتنان عبارات تشجيع يومي';
  const theme = 'theme appearance color accent dark light amoled tinted language arabic english german ثيم لون مظهر داكن فاتح لغة عربي';
  const backup = 'backup restore export import data health cleanup reset delete نسخ احتياطي استعادة بيانات حذف تنظيف';
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const cases: Array<[string, string]> = [
    [pay, 'zahlungsinformationen'], [pay, 'überweisungsdaten'],
    [pay, 'بيانات المحفظة الإلكترونية'], [pay, 'رقم فودافون كاش'],
    [messages, 'قوالب رسائل الأهالي'],
    [cloud, 'رفع الواجبات أونلاين'],
    [sync, 'datensynchronisierung'], [sync, 'geräteabgleichung'],
    [sync, 'مزامنة الهاتف والكمبيوتر'],
    [contacts, 'أرقام هواتف الأهالي'],
    [contacts, 'telefonnummern der eltern'],
    [about, 'programmversion'], [about, 'عن البرنامج'],
    [danger, 'datenlöschung'], [danger, 'kontoentfernung'],
    [danger, 'حذف كل شيء'], [danger, 'مسح الحساب نهائيا'],
    [danger, 'alle daten löschen'],
    [motivation, 'motivationssprüche'], [motivation, 'tagesmotto'],
    [motivation, 'عبارات تحفيزية يومية'],
    [motivation, 'täglicher spruch'],
    [theme, 'ألوان الثيم'], [theme, 'تغيير لغة البرنامج'],
    [backup, 'نسخة من البيانات'], [backup, 'daten wiederherstellen'],
    [notif, 'benachrichtigungseinstellungen'],
    [notif, 'alarmton'], [notif, 'إعدادات الإشعارات'],
    [notif, 'تنبيهات الحصص'],
  ];
  for (const [kw, q] of cases)
    assert.ok(matchesSettingsSearch(item(kw) as any, q), `${q} -> ${kw}`);
}

// 6) CSV: general-punctuation delimiter spellings (⁂ ⁃ ⁅ ⁆
//    ⁇ ⁈ ⁉ ⁊ ⁋ ⁌ ⁍ ⁏ ⁐ ⁑) split the row unquoted into a
//    fresh formula cell; Arabic small marks U+0898–U+089F
//    survived escapeIcsText while the neighbouring
//    U+0610–U+061A sign family is already stripped.
{
  for (const d of ['⁂', '⁃', '⁅', '⁆', '⁇', '⁈', '⁉', '⁊',
    '⁋', '⁌', '⁍', '⁏', '⁐', '⁑'])
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`, d);
  for (let cp = 0x0898; cp <= 0x089F; cp++) {
    const c = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${c}b`), 'ab', cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: negative squared/circled letters
//    🅲–🆉/🅐–🅩 typed plain (🅲 typed C, 🆉 typed Z, 🅐
//    typed A) and 🔟 typed 10 read as wrong password — no
//    NFKC decomposition reaches them (🅰/🅱 were folded in
//    R44).
{
  const squared = [...'🅲🅳🅴🅵🅶🅷🅸🅹🅺🅻🅼🅽🅾🅿🆀🆁🆂🆃🆄🆅🆆🆇🆈🆉'];
  for (let i = 0; i < squared.length; i++) {
    const letter = String.fromCharCode(67 + i);
    const enc = await encryptBackupData({ a: 1 }, `pass${squared[i]}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${letter}23`),
      { a: 1 }, squared[i]);
  }
  const circled = [...'🅐🅑🅒🅓🅔🅕🅖🅗🅘🅙🅚🅛🅜🅝🅞🅟🅠🅡🅢🅣🅤🅥🅦🅧🅨🅩'];
  for (let i = 0; i < circled.length; i++) {
    const letter = String.fromCharCode(65 + i);
    const enc = await encryptBackupData({ a: 1 }, `pass${circled[i]}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${letter}23`),
      { a: 1 }, circled[i]);
  }
  const enc10 = await encryptBackupData({ a: 1 }, 'pass🔟23');
  assert.deepEqual(await decryptBackupData(enc10, 'pass1023'), { a: 1 });
}

// 8) Structural backup defects: a month-name date with a
//    trailing Uhr, an Arabic صباحا/مساء day-part, or a
//    2-digit year (21. Dezember 2025 10:00 Uhr / 21 ديسمبر
//    2025 الساعة 10 صباحا / 21 ديسمبر 2025 الساعة 10 مساء /
//    21. Dezember 25 / 21 ديسمبر 25) fell back to "now"
//    (stale copy wins merges); an impossible 2-digit-year
//    date must still fall back.
{
  const fb = 12345;
  const exp = new Date(2025, 11, 21, 10, 0).getTime();
  assert.equal(parseUpdatedAt('21. Dezember 2025 10:00 Uhr', fb), exp);
  assert.equal(parseUpdatedAt('21 ديسمبر 2025 الساعة 10 صباحا', fb), exp);
  assert.equal(parseUpdatedAt('21 ديسمبر 2025 الساعة 10 مساء', fb),
    new Date(2025, 11, 21, 22, 0).getTime());
  assert.equal(parseUpdatedAt('21. Dezember 25', fb),
    new Date(2025, 11, 21).getTime());
  assert.equal(parseUpdatedAt('21 ديسمبر 25', fb),
    new Date(2025, 11, 21).getTime());
  assert.equal(parseUpdatedAt('31. Februar 25', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round46SettingsMcp20261221: all checks passed');
