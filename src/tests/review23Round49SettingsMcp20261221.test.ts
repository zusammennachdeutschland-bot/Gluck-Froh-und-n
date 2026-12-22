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

/** Review23 ROUND49 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round49SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: drain/banish/boot spellings (wiped
//    from existence/down the drain/banished/exiled/cast out/
//    thrown overboard/deep-sixed/eighty-sixed/kicked to the
//    curb/shown the door/booted/ejected/expelled/اترمى برا/
//    مسحته من الوجود/اختفى نهائيا/اتشطب/مشطوب/gestrichen/
//    ausgetragen/aus der Liste gestrichen); limbo/pause/fridge
//    spellings (in limbo/suspended animation/cryogenic/on
//    pause/paused/اتجمد/مجمد/في التلاجة/auf Eis gelegt/
//    eingefroren/pausiert/in der Schublade/مركون على جنب/
//    محطوط في الدرج/متوقف مؤقتا/zurückgestellt); paused/limbo
//    flags+stamps archived, banished/ejected/expelled flags+
//    stamps deleted; you betcha/absolutely yes/oh yes/righto/
//    okey dokey/will do/without a doubt/ja sicher/aber ja/
//    اكيد طبعا/من غير شك/بلا شك/مؤكد/aye aye boolish live.
{
  for (const s of ['wiped from existence', 'down the drain',
    'sent down the drain', 'banished', 'exiled', 'cast out',
    'thrown overboard', 'deep-sixed', 'deep sixed',
    'eighty-sixed', '86ed', 'kicked to the curb',
    'shown the door', 'booted out', 'booted', 'ejected',
    'expelled', 'اترمى برا', 'رميته برا', 'مسحته من الوجود',
    'اختفى نهائيا', 'اتشطب', 'مشطوب', 'شطبته', 'gestrichen',
    'ausgetragen', 'رميته في الشارع', 'اترمى في الشارع',
    'شيلته من الوجود', 'محيته من الوجود',
    'aus der Liste gestrichen', 'von der Liste gestrichen'])
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
  for (const s of ['in limbo', 'limbo', 'suspended animation',
    'cryogenic', 'in cryo', 'cold sleep', 'on pause', 'paused',
    'اتجمد', 'مجمد', 'متجمد', 'في التلاجة', 'محطوط في التلاجة',
    'auf Eis gelegt', 'eingefroren', 'pausiert',
    'in der Schublade', 'in die Schublade', 'مركون على جنب',
    'سايبه مركون', 'put in limbo', 'in the fridge',
    'محطوط في الدرج', 'حطيته في الدرج', 'اتحط على جنب',
    'متوقف مؤقتا', 'موقوف مؤقتا', 'zurückgestellt',
    'aufgeschoben'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const f of ['isPaused', 'paused', 'isLimbo', 'inLimbo'])
    assert.equal(normalizeArchivedState({ [f]: true }).archived, true, f);
  for (const f of ['isBanished', 'banished', 'isStruckOff',
    'isEjected', 'ejected', 'isExpelled', 'expelled'])
    assert.equal(normalizeArchivedState({ [f]: true }).deleted, true, f);
  for (const f of ['pausedAt', 'limboAt'])
    assert.equal(normalizeArchivedState({ [f]: '2026-12-01' }).archived, true, f);
  for (const f of ['banishedAt', 'struckOffAt', 'ejectedAt',
    'expelledAt', 'bootedAt'])
    assert.equal(normalizeArchivedState({ [f]: '2026-12-01' }).deleted, true, f);
  for (const v of ['you betcha', 'absolutely yes', 'yes indeed',
    'oh yes', 'heck yes', 'darn right', 'righto', 'okey dokey',
    'okidoki', 'will do', 'can do', 'count on it',
    'without a doubt', 'no doubt', 'undoubtedly', 'ja sicher',
    'ja genau', 'aber ja', 'na sicher', 'اكيد طبعا', 'طبعا اكيد',
    'من غير شك', 'بلا شك', 'مؤكد', 'ايوه اكيد', 'certainly yes',
    'sure can', 'too right', 'yessir', 'yes sir', 'aye aye'])
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
  assert.equal(normalizeArchivedState({ deleted: 'لا لا' }).deleted, false);
  assert.equal(normalizeArchivedState({ isPaused: false }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'banished' },
      { id: 's2', name: 'B', status: 'اتشطب' },
      { id: 's3', name: 'C', status: 'in limbo' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(isHodRecordDeleted({ status: 'banished' }), true);
  assert.equal(isHodRecordDeleted({ status: 'اتشطب' }), true);
  assert.equal(isHodRecordDeleted({ status: 'aus der Liste gestrichen' }), true);
  assert.equal(isHodRecordDeleted({ banishedAt: '2026-12-01' }), true);
  assert.equal(isHodRecordDeleted({ deleted: 'you betcha' }), true);
}

// 2) MCP keys: regional bank/wallet accounts (mashreq/
//    emiratesNbd/adcb/fab/rakbank/alrajhi/snb/riyad/albilad/
//    alinma/bankMuscat/nbk/kfh/gulfBank/arabBank/bankOfJordan/
//    cairoAmman/housingBank/saib/adib/faisal/albaraka/egBank/
//    suezCanalBank/midBank/attijari/creditAgricole/qnbAlahli/
//    blom/audi/byblos/fransabank/bankMed/zainCash/paymob/opay/
//    palmpay/airtelMoney/tigoPesa/ecocash/wave/chippercash/
//    flutterwave/paystack/dpo/pesapal) survived.
{
  const leak = ['mashreqAccount', 'emiratesNbdAccount',
    'adcbAccount', 'fabAccount', 'rakbankAccount',
    'alrajhiAccount', 'snbAccount', 'riyadAccount',
    'albiladAccount', 'alinmaAccount', 'bankMuscatAccount',
    'nbkAccount', 'kfhAccount', 'gulfBankAccount',
    'arabBankAccount', 'bankOfJordanAccount',
    'cairoAmmanAccount', 'housingBankAccount', 'saibAccount',
    'adibAccount', 'faisalAccount', 'albarakaAccount',
    'egBankAccount', 'suezCanalBankAccount', 'midBankAccount',
    'attijariAccount', 'creditAgricoleAccount',
    'qnbAlahliAccount', 'blomAccount', 'audiAccount',
    'byblosAccount', 'fransabankAccount', 'bankMedAccount',
    'zainCashAccount', 'paymobAccount', 'opayAccount',
    'palmpayAccount', 'airtelMoneyAccount', 'tigoPesaAccount',
    'ecocashAccount', 'waveAccount', 'chippercashAccount',
    'flutterwaveAccount', 'paystackAccount', 'dpoAccount',
    'pesapalAccount'];
  const obj: any = { name: 'keep', accountName: 'keep',
    bankName: 'keep', mashreqName: 'keep', paymobName: 'keep' };
  leak.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of leak) assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.accountName, 'keep');
  assert.equal(out.bankName, 'keep');
  assert.equal(out.mashreqName, 'keep');
  assert.equal(out.paymobName, 'keep');
}

// 3) MCP free text: unlock/recovery labels (Freigabecode/
//    Entsperrcode/Sperrcode/Backup-Code/Notfallcode/Pincode/
//    recovery key/backup code/unlock code/passkey/decryption
//    key/seed/mnemonic phrase/عبارة الاسترداد/عبارة المرور/
//    مفتاح الاسترداد/كود سري/رمز سري/عبارة البذرة/مفتاح خاص)
//    leaked whole; classroom hosts (classcraft/prodigy/ixl/
//    khanacademy/memrise/busuu/babbel/ankiweb/
//    teacherspayteachers/abcmouse/starfall/brainpop/playposit/
//    voicethread/screencastify/descript/kapwing/slidesgo/
//    thinglink/storyjumper) leaked scheme-less.
{
  for (const t of ['Freigabecode: 1234', 'Entsperrcode: 1234',
    'Sperrcode: 1234', 'Backup-Code: 1234', 'Notfallcode: 1234',
    'Pincode: 1234', 'recovery key: 1234', 'backup code: 1234',
    'unlock code: 1234', 'passkey: 1234',
    'decryption key: 1234', 'seed: 1234',
    'mnemonic phrase: 1234', 'عبارة الاسترداد: 1234',
    'عبارة المرور: 1234', 'مفتاح الاسترداد: 1234',
    'كود سري: 1234', 'رمز سري: 1234', 'عبارة البذرة: 1234',
    'مفتاح خاص: 1234', 'المفتاح الخاص: 1234'])
    assert.ok(!/1234/.test(redactLinks(t)),
      `redacted: ${t} -> ${redactLinks(t)}`);
  assert.equal(redactLinks('backup code is required'),
    'backup code is required');
  assert.equal(redactLinks('seed is required'), 'seed is required');
  const hosts = ['classcraft.com/abdo', 'prodigy.com/abdo',
    'ixl.com/abdo', 'khanacademy.org/abdo', 'memrise.com/abdo',
    'busuu.com/abdo', 'babbel.com/abdo', 'ankiweb.net/abdo',
    'teacherspayteachers.com/abdo', 'abcmouse.com/abdo',
    'starfall.com/abdo', 'brainpop.com/abdo',
    'playposit.com/abdo', 'voicethread.com/abdo',
    'screencastify.com/abdo', 'descript.com/abdo',
    'kapwing.com/abdo', 'slidesgo.com/abdo',
    'thinglink.com/abdo', 'storyjumper.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums: weekly أرسلتها للمشرف/sent to
//    supervisor/an den Supervisor geschickt reset to not_sent
//    (resend risk), طلب تعديل/needs correction/bitte ändern
//    likewise, المشرف وافق/supervisor approved likewise; staff
//    arrived late/دخل متأخر عن الحصة/spät gekommen showed
//    absence and went home early/روحت بدري likewise; absence
//    عنده وفاة/إجازة حداد/Trauerurlaub/compassionate leave/
//    medical leave/إجازة طبية undefined; scope اثنتان وعشرون/
//    أربع وعشرون حصة, dreiundzwanzig Stunden, 23/24/25 حصة,
//    three/four/five lessons undefined; complaint settled
//    counted pending; action اكتملت الخطة بنجاح counted
//    active; note طلاب وطالبات المدرسة/Schüler und
//    Schülerinnen der Schule vanished from the student tab.
//    (half-day + cancelled untouched.)
{
  for (const s of ['أرسلتها للمشرف', 'بعتها للإدارة',
    'تم إرسالها للمشرف', 'sent to supervisor',
    'forwarded to supervisor', 'an den Supervisor geschickt',
    'dem Supervisor geschickt', 'eingereicht beim Supervisor',
    'رفعتها للمشرف', 'سلمتها للإدارة', 'وديتها للمشرف'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'sent', s);
  for (const s of ['طلب تعديل', 'طلبت تعديلات', 'المشرف طلب تعديل',
    'needs correction', 'correction needed', 'bitte ändern',
    'Änderung nötig', 'رجعها بتعديلات', 'عليها تعديلات'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
  for (const s of ['المشرف وافق', 'وافق عليها المشرف',
    'supervisor approved', 'vom Supervisor genehmigt',
    'تمت الموافقة عليها', 'موافقة المشرف',
    'approved and confirmed'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'confirmed', s);
  for (const s of ['arrived late', 'came late',
    'دخل متأخر عن الحصة', 'وصل متأخر عن الدوام', 'متأخر عن الدوام',
    'spät gekommen', 'verspätet zur Arbeit', 'late for work'])
    assert.equal(normalizeStaffAttendanceType(s), 'late_arrival', s);
  for (const s of ['went home early', 'روحت بدري',
    'انصرفت قبل الجرس', 'früh nach Hause gegangen',
    'left work early', 'early departure'])
    assert.equal(normalizeStaffAttendanceType(s), 'early_leave', s);
  for (const s of ['عنده وفاة', 'حالة وفاة في الأسرة', 'إجازة حداد',
    'Trauerurlaub', 'compassionate leave', 'family emergency',
    'ظرف عائلي طارئ', 'medical leave', 'إجازة طبية',
    'hospital leave', 'إجازة مستشفى'])
    assert.equal(normalizeAbsenceStatus(s), 'excused', s);
  assert.equal(normalizeAbsenceStatus('بدون عذر'), 'unexcused');
  for (const s of ['اثنتان وعشرون حصة', 'أربع وعشرون حصة',
    'dreiundzwanzig Stunden', 'vierundzwanzig Stunden',
    '23 حصة', '24 حصة', 'three lessons', 'four lessons',
    'خمس وعشرون حصة', 'fünfundzwanzig Stunden', '25 حصة',
    'five lessons'])
    assert.equal(normalizeAbsenceScope(s), 'lesson_based', s);
  for (const s of ['settled', 'تمت تسويتها نهائيا', 'اتسوت',
    'finally resolved', 'تم إنهاء الشكوى', 'انتهت وتم حلها'])
    assert.equal(isParentComplaintResolved({ status: s }), true, s);
  for (const s of ['اكتملت الخطة بنجاح', 'تم تنفيذها بالكامل',
    'plan completed', 'fully implemented',
    'vollständig durchgeführt', 'أنجزت الخطة بالكامل',
    'خلصت الخطة'])
    assert.equal(isActionPlanActive({ status: s }), false, s);
  assert.equal(isActionPlanActive({ status: 'قيد المتابعة' }), true);
  for (const s of ['طلاب وطالبات المدرسة',
    'Schüler und Schülerinnen der Schule',
    'تلاميذ وتلميذات المدرسة',
    'Kinder und Jugendliche der Schule', 'أبناء المدرسة',
    'بنات وأولاد المدرسة'])
    assert.equal(normalizeSchoolNoteType(s), 'student', s);
  const ss: any = sanitizeSchoolSettings({
    weeklyPlanStatuses: [
      { id: 'w1', status: 'أرسلتها للمشرف' },
      { id: 'w2', status: 'sent to supervisor' },
      { id: 'w3', status: 'needs correction' },
      { id: 'w4', status: 'المشرف وافق' },
    ],
    stageReports: [
      { id: 'r1', status: 'أرسلتها للمشرف' },
      { id: 'r2', status: 'sent to supervisor' },
    ],
    staffAttendanceRecords: [
      { id: 'a1', type: 'arrived late', absenceScope: 'اثنتان وعشرون حصة', absenceStatus: 'إجازة حداد' },
      { id: 'a2', type: 'went home early', absenceScope: 'dreiundzwanzig Stunden', absenceStatus: 'medical leave' },
      { id: 'a3', type: 'روحت بدري', absenceScope: '23 حصة', absenceStatus: 'compassionate leave' },
      { id: 'a4', type: 'غياب', absenceStatus: 'بدون عذر' },
    ],
    parentComplaints: [{ id: 'c1', status: 'settled' }],
    actionPlans: [
      { id: 'p1', status: 'اكتملت الخطة بنجاح' },
      { id: 'p2', status: 'قيد المتابعة' },
    ],
  });
  assert.deepEqual(ss.weeklyPlanStatuses.map((w: any) => w.status),
    ['sent', 'sent', 'issue', 'confirmed']);
  assert.deepEqual(ss.stageReports.map((r: any) => r.status),
    ['sent', 'sent']);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.type),
    ['late_arrival', 'early_leave', 'early_leave', 'absence']);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.absenceScope),
    ['lesson_based', 'lesson_based', 'lesson_based', undefined]);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.absenceStatus),
    ['excused', 'excused', 'excused', 'unexcused']);
  assert.deepEqual(ss.parentComplaints.map((c: any) => c.status), ['resolved']);
  assert.deepEqual(ss.actionPlans.map((p: any) => p.status),
    ['RESOLVED', 'ACTIVE']);
}

// 5) Settings search against the REAL SettingsView keyword
//    strings: ربط الجهازين, عمل نسخة/backup erstellen, تنزيل
//    الشهادات/zertifikate herunterladen, بيانات انستاباي,
//    رسائل الأهالي الجاهزة, رفع الواجب/homework hochladen,
//    الوضع الأسود/schwarzer modus, spruch für heute, بياناتي
//    الشخصية/meine daten, جدول الحصص المدرسي/
//    schulstundenplan, kontakte zusammenführen, app version
//    anzeigen, إصلاح البيانات/daten reparieren, حذف كل حاجة/
//    alles löschen never matched.
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const sync = 'sync devices pair pin qr مزامنة أجهزة ربط رمز اقتران';
  const backup = 'backup restore export import data health cleanup reset delete نسخ احتياطي استعادة بيانات حذف تنظيف';
  const files = 'files downloads pdf certificates worksheets archive folder ملفات محملة شهادات أرشيف طباعة';
  const pay = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const msg = 'messages whatsapp templates parent homework attendance zapfast external app desktop رسائل قوالب واتساب أولياء أمور زاب فاست كمبيوتر';
  const cloud = 'cloud google firebase homework online domain sync sha1 سحابة واجبات أونلاين جوجل دومين';
  const theme = 'theme appearance color accent dark light amoled tinted language arabic english german ثيم لون مظهر داكن فاتح لغة عربي';
  const motiv = 'motivation inspiration gratitude quotes daily تحفيز امتنان عبارات تشجيع يومي';
  const profile = 'profile teacher name email schedule hours currency ملف شخصي اسم معلم ساعات عمل عملة';
  const school = 'school hod periods arrival departure schedule مدرسة قسم حصص حضور انصراف جدول';
  const contacts = 'contacts google android unify klasse phone mom جهات اتصال أرقام هواتف توحيد';
  const about = 'about version build wizard developer update حول التطبيق إصدار نسخة مطور معالج';
  const repair = 'repair maintenance health cleanup duplicate إصلاح صيانة فحص سلامة تنظيف مكرر';
  const danger = 'danger erase wipe reset delete clear منطقة الخطر مسح حذف إعادة تعيين';
  const cases: Array<[string, string]> = [
    [sync, 'ربط الجهازين'],
    [backup, 'عمل نسخة'], [backup, 'backup erstellen'],
    [files, 'تنزيل الشهادات'], [files, 'zertifikate herunterladen'],
    [pay, 'بيانات انستاباي'],
    [msg, 'رسائل الأهالي الجاهزة'],
    [cloud, 'رفع الواجب'], [cloud, 'homework hochladen'],
    [theme, 'الوضع الأسود'], [theme, 'schwarzer modus'],
    [motiv, 'spruch für heute'],
    [profile, 'بياناتي الشخصية'], [profile, 'meine daten'],
    [school, 'جدول الحصص المدرسي'], [school, 'schulstundenplan'],
    [contacts, 'kontakte zusammenführen'],
    [about, 'app version anzeigen'],
    [repair, 'إصلاح البيانات'], [repair, 'daten reparieren'],
    [danger, 'حذف كل حاجة'], [danger, 'alles löschen'],
  ];
  for (const [kw, q] of cases)
    assert.ok(matchesSettingsSearch(item(kw) as any, q), `${q} -> ${kw}`);
}

// 6) CSV: Latin-1/general/small-form punctuation delimiter
//    spellings (¡§¨©«¬®¯°±´¶¸»¿, ‐‑‒–—―‗‘’‚‛“”„†‡…‰‹›※‼‾‿⁀,
//    ︰︱︲︳︴︵︶︷︸︹︺︻︼︽︾︿﹀﹁﹂﹃﹄﹅﹆﹇﹈﹉﹊﹋﹌﹍﹎﹏) split the row
//    unquoted into a fresh formula cell, and the same prefixes
//    hid a leading formula starter; ICS Arabic signs
//    U+0609–060D/061B/061E/061F/0892–0897 survived display
//    spoofing in calendar clients.
{
  const delims = [...'¡¢£¤¥§¨©«¬®¯°±´¶¸»¿',
    ...'‐‑‒–—―‗‘’‚‛“”„†‡…‰‹›※‼‾‿⁀',
    ...'︰︱︲︳︴︵︶︷︸︹︺︻︼︽︾︿﹀﹁﹂﹃﹄﹅﹆﹇﹈﹉﹊﹋﹌﹍﹎﹏'];
  for (const d of delims) {
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`, d);
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`, d);
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0x0609, 0x060A, 0x060B, 0x060D, 0x061B,
    0x061E, 0x061F, 0x0892, 0x0893, 0x0894, 0x0895, 0x0896,
    0x0897])
    assert.equal(escapeIcsText('a' + String.fromCodePoint(cp) + 'b'),
      'ab', cp.toString(16));
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: squared word buttons typed plain
//    (🆎🆑🆒🆓🆔🆖🆗🆘🆙🆚 typed AB/CL/COOL/FREE/ID/NG/OK/SOS/
//    UP/VS) and 🔞 typed 18 read as wrong password — no NFKC
//    decomposition reaches either.
{
  const words: Array<[string, string]> = [['🆎', 'AB'],
    ['🆑', 'CL'], ['🆒', 'COOL'], ['🆓', 'FREE'], ['🆔', 'ID'],
    ['🆖', 'NG'], ['🆗', 'OK'], ['🆘', 'SOS'], ['🆙', 'UP'],
    ['🆚', 'VS'], ['🔞', '18']];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: an at/um/comma before the
//    time (21 December 2025 at 10:00 / 21.12.2025 um 10 Uhr /
//    21.12.2025, 10:00), a weekday with den/Arabic comma
//    (Sonntag den 21. Dezember / الأحد، 21 ديسمبر), a dotted
//    YMD date (2025.12.21), an o'clock time or a PM day-part
//    after a numeric date (21/12/2025 10:00 PM read 10:00)
//    let a stale copy win merges; impossible dates/times must
//    still fall back.
{
  const fb = 12345;
  const exp = new Date(2025, 11, 21, 10, 0).getTime();
  assert.equal(parseUpdatedAt('21 December 2025 at 10:00', fb), exp);
  assert.equal(parseUpdatedAt('December 21, 2025 at 10:00', fb), exp);
  assert.equal(parseUpdatedAt('21.12.2025 um 10 Uhr', fb), exp);
  assert.equal(parseUpdatedAt('21/12/2025 at 10:00', fb), exp);
  assert.equal(parseUpdatedAt('21.12.2025, 10:00', fb), exp);
  assert.equal(parseUpdatedAt('21/12/2025, 10:00', fb), exp);
  assert.equal(parseUpdatedAt('Sonntag den 21. Dezember 2025', fb),
    new Date(2025, 11, 21).getTime());
  assert.equal(parseUpdatedAt('الأحد، 21 ديسمبر 2025', fb),
    new Date(2025, 11, 21).getTime());
  assert.equal(parseUpdatedAt('2025.12.21 10:00', fb), exp);
  assert.equal(parseUpdatedAt("21 December 2025 10 o'clock", fb), exp);
  assert.equal(parseUpdatedAt('21/12/2025 10:00 PM', fb),
    new Date(2025, 11, 21, 22, 0).getTime());
  assert.equal(parseUpdatedAt('21/12/2025 10:00 AM', fb), exp);
  assert.equal(parseUpdatedAt('الأحد، 31 فبراير 2025', fb), fb);
  assert.equal(parseUpdatedAt('21/12/2025 13:00 PM', fb), fb);
  assert.equal(parseUpdatedAt('21.12.2025 um 25 Uhr', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round49SettingsMcp20261221: all checks passed');
