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
  normalizeSchoolNoteType,
  isHodRecordDeleted, isActionPlanActive, isParentComplaintResolved,
} from '../utils/hodRecordUtils';

/** Review23 ROUND40 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round40SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: for-good/completely/tossed/dumped/
//    shredded spellings (deleted for good/gone for good/
//    erased completely/disposed of/thrown out/tossed/dumped/
//    beseitigt/in den Abfall), Arabic خالص/نهائيا first-person
//    (مسحته نهائيا/شيلته خالص/محذوف خالص/محذوف من قاعدة
//    البيانات); filed-away/storage archive spellings (put
//    away in archive/filed away/in storage/تم تخزينه في
//    الأرشيف/أرشفوه/ins Archiv gelegt); tossed/dumped/
//    shredded/for-good and filed-away/in-storage flags and
//    stamps; 🆗/👌/💯/✅︎, أيوا/آه/طيب/خلاص,
//    selbstverständlich/natürlich/sicher, definitely/
//    certainly/sure and ⑴/⒈/𝟏/𝟙 boolish restored live/active.
//    (inactive/cancelled/hidden/disabled untouched.)
{
  for (const s of ['wiped clean', 'cleared out',
    'deleted for good', 'gone for good', 'removed for good',
    'erased completely', 'completely erased',
    'totally deleted', 'fully deleted', 'disposed of',
    'thrown out', 'tossed', 'dumped', 'deleted from system',
    'removed from database', 'beseitigt',
    'endgültig beseitigt', 'in den Abfall', 'im Abfall',
    'مسحته نهائيا', 'حذفته نهائيا', 'شيلته خالص',
    'اتمسح خالص', 'محذوف خالص', 'اتحذف نهائيا',
    'محذوف من قاعدة البيانات',
    'تم حذفه من قاعدة البيانات', 'gelöscht und entfernt',
    'permanently wiped', 'wiped permanently',
    'destroyed permanently', 'permanently destroyed',
    'shredded'])
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
  for (const s of ['put away in archive', 'filed away',
    'in storage', 'put in storage', 'تم تخزينه في الأرشيف',
    'محفوظ بالأرشيف', 'أرشفوه', 'أرشفتها',
    'archiviert und abgelegt', 'ins Archiv gelegt',
    'im Archiv gespeichert', 'archived away', 'stored away',
    'تم حفظها في الأرشيف', 'حفظته في الأرشيف'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const f of ['isTossed', 'tossed', 'isDumped', 'dumped',
    'disposedOf', 'deletedForGood', 'goneForGood',
    'isShredded', 'shredded'])
    assert.equal(normalizeArchivedState({ [f]: true }).deleted, true, f);
  for (const f of ['isFiledAway', 'filedAway', 'inStorage',
    'putInStorage', 'isInStorage', 'storedAway',
    'isStoredAway'])
    assert.equal(normalizeArchivedState({ [f]: true }).archived, true, f);
  for (const f of ['tossedAt', 'dumpedAt', 'dateTossed',
    'dateDumped', 'disposalDate', 'shreddedAt', 'dateShredded'])
    assert.equal(normalizeArchivedState({ [f]: '2026-12-01' }).deleted, true, f);
  for (const f of ['filedAwayAt', 'inStorageAt',
    'putInStorageAt', 'storedAwayAt'])
    assert.equal(normalizeArchivedState({ [f]: '2026-12-01' }).archived, true, f);
  for (const v of ['🆗', '👌', '💯', '✅︎', 'أيوا', 'ايوا',
    'آه', 'اه', 'طيب', 'خلاص', 'selbstverständlich',
    'natürlich', 'freilich', 'sicher', 'absolut',
    'definitely', 'certainly', 'sure', '⑴', '⒈', '𝟏', '𝟙'])
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
  assert.equal(normalizeArchivedState({ deleted: 'لا' }).deleted, false);
  assert.equal(normalizeArchivedState({ isTossed: false }).deleted, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'deleted for good' },
      { id: 's2', name: 'B', status: 'مسحته نهائيا' },
      { id: 's3', name: 'C', status: 'filed away' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(isHodRecordDeleted({ status: 'deleted for good' }), true);
  assert.equal(isHodRecordDeleted({ status: 'مسحته نهائيا' }), true);
  assert.equal(isHodRecordDeleted({ isTossed: true }), true);
  assert.equal(isHodRecordDeleted({ tossedAt: '2026-12-01' }), true);
  assert.equal(isHodRecordDeleted({ deleted: '🆗' }), true);
  assert.equal(isHodRecordDeleted({ isTossed: false }), false);
}

// 2) MCP keys: more exchange accounts (bingx/exmo/whitebit),
//    wallet-provider addresses (jaxx/mycelium/bread/green),
//    coin addresses (matic/avax/shib/ton/sui/apt/arb/op/inj/
//    sei/tia/pepe/wif/bonk/floki) and neobank handles
//    (monzo/n26/bunq/starling) survived.
{
  const leak = ('bingxAccount exmoAccount whitebitAccount '
    + 'jaxxAddress myceliumAddress breadAddress greenAddress '
    + 'maticAddress avaxAddress shibAddress tonAddress '
    + 'suiAddress aptAddress arbAddress opAddress injAddress '
    + 'seiAddress tiaAddress pepeAddress wifAddress '
    + 'bonkAddress flokiAddress monzoHandle n26Handle '
    + 'bunqHandle starlingHandle').split(' ');
  const obj: any = { name: 'keep', accountName: 'keep',
    walletName: 'keep', addressName: 'keep' };
  leak.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of leak) assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.accountName, 'keep');
  assert.equal(out.walletName, 'keep');
  assert.equal(out.addressName, 'keep');
}

// 3) MCP free text: garden/ID/bank-code labels (رمز الحديقة/
//    Gartentorcode/Personalausweisnummer/Bankleitzahl/
//    رقم المحمول السري), security-question labels (أول حيوان
//    أليف/Lieblingsessen/الأكلة المفضلة) and birth/insurance/
//    patient labels (Geburtsdatum/تاريخ الميلاد/رقم التأمين/
//    Versicherungsnummer/رقم الملف الطبي/Patientennummer)
//    leaked; crowdfunding/marketplace/video/profile hosts
//    (gofundme/kickstarter/etsy/ebay/airbnb/tripadvisor/yelp/
//    rumble/odysee/bitchute/gab/truthsocial/gettr/parler/
//    mewe/minds) leaked scheme-less.
{
  for (const t of ['رمز الحديقة: 4321', 'Gartentorcode: 4321',
    'Personalausweisnummer: 4321', 'Bankleitzahl: 4321',
    'رقم المحمول السري: 4321', 'أول حيوان أليف: Fluffy',
    'Lieblingsessen: Fluffy', 'الأكلة المفضلة: Fluffy',
    'Geburtsdatum: 4321', 'تاريخ الميلاد: 4321',
    'رقم التأمين: 4321', 'Versicherungsnummer: 4321',
    'رقم الملف الطبي: 4321', 'Patientennummer: 4321'])
    assert.ok(!/(4321|Fluffy)/.test(redactLinks(t)),
      `redacted: ${t} -> ${redactLinks(t)}`);
  assert.equal(redactLinks('Gartentorcode is required'),
    'Gartentorcode is required');
  const hosts = ['gofundme.com/abdo', 'kickstarter.com/abdo',
    'etsy.com/shop/abdo', 'ebay.com/usr/abdo',
    'airbnb.com/users/abdo', 'tripadvisor.com/abdo',
    'yelp.com/abdo', 'rumble.com/abdo', 'odysee.com/abdo',
    'bitchute.com/abdo', 'gab.com/abdo',
    'truthsocial.com/abdo', 'gettr.com/abdo',
    'parler.com/abdo', 'mewe.com/abdo', 'minds.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums: weekly أرسلناها للمراجعة/بعتناها/
//    وصلتهم/geschickt worden/قيد الموافقة/vorgelegt reset to
//    not_sent (resend risk), استلمته وأكدت/تم تأكيد الاستلام/
//    Empfang wurde bestätigt likewise, فيها أخطاء كتير/
//    محتاجة تعديل/bitte nachbessern/ناقصة بيانات not_sent;
//    staff وصل متأخر عن الحصة/حضرت متأخرا/kam zu spät zur
//    Stunde showed absence and انصرف قبل نهاية الدوام/غادر
//    قبل نهاية اليوم/ging vor Dienstschluss likewise; absence
//    إجازة حج/عمرة/زواج/وفاة/بدون مرتب/مرافقة مريض/حضور
//    مؤتمر/دورة تدريبية/Konferenz/Schulung undefined (بدون
//    مرتب read unexcused); scope أربع/خمس حصص/drei/vier
//    Stunden/يوم العمل كامل/ganzer Arbeitstag undefined;
//    complaint أغلقناها نهائيا/قفلتها/خلصناها/geschlossen
//    worden counted pending; action أنجزناها بالكامل/كملناه/
//    أنهيناه/fertiggestellt worden counted active; note
//    schuelerinnen und schueler/طالبات وطلاب vanished from
//    the student tab, فصل دراسي/Schulklasse from the class
//    tab. (half-day scope + action-plan cancelled untouched.)
{
  for (const s of ['أرسلناها للمراجعة', 'بعتناها',
    'أرسلتها للمراجعة', 'وصلتهم', 'geschickt worden',
    'abgeschickt worden', 'weitergeleitet worden',
    'تم إرسالها للمراجعة', 'قيد الموافقة', 'بانتظار الموافقة',
    'wartet auf Freigabe', 'zur Genehmigung', 'vorgelegt'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'sent', s);
  for (const s of ['استلمته وأكدت', 'وصلتني وأكدت',
    'تم تأكيد الاستلام', 'Empfang wurde bestätigt',
    'erhalten und bestätigt', 'قرأتها وأكدت', 'شفتها وأكدت'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'confirmed', s);
  for (const s of ['فيها أخطاء كتير', 'محتاجة تعديل',
    'محتاج تعديل', 'bitte nachbessern',
    'Nachbesserung nötig', 'unvollständig ausgefüllt',
    'ناقصة بيانات', 'فيه نقص'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
  for (const s of ['وصل متأخر عن الحصة', 'حضرت متأخرا',
    'تأخر عن الحصة', 'kam zu spät zur Stunde',
    'verspätet zur Stunde'])
    assert.equal(normalizeStaffAttendanceType(s), 'late_arrival', s);
  for (const s of ['انصرف قبل نهاية الدوام',
    'غادر قبل نهاية اليوم', 'مشي قبل نهاية اليوم',
    'ging vor Dienstschluss', 'frühzeitig gegangen'])
    assert.equal(normalizeStaffAttendanceType(s), 'early_leave', s);
  for (const s of ['إجازة حج', 'إجازة عمرة', 'إجازة زواج',
    'إجازة وفاة', 'إجازة بدون مرتب', 'مرافقة مريض',
    'إجازة مرافقة', 'حضور مؤتمر', 'Konferenz',
    'دورة تدريبية', 'Schulung', 'اجتماع خارجي',
    'auswärtiger Termin'])
    assert.equal(normalizeAbsenceStatus(s), 'excused', s);
  assert.equal(normalizeAbsenceStatus('بدون عذر'), 'unexcused');
  for (const s of ['يوم العمل كامل', 'الدوام بالكامل',
    'ganzer Arbeitstag', 'voller Arbeitstag', 'طول الدوام'])
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  for (const s of ['أربع حصص', 'خمس حصص', 'drei Stunden',
    'vier Stunden'])
    assert.equal(normalizeAbsenceScope(s), 'lesson_based', s);
  for (const s of ['أغلقناها نهائيا', 'قفلتها', 'خلصناها',
    'تم قفل الشكوى', 'geschlossen worden',
    'abgeschlossen worden'])
    assert.equal(isParentComplaintResolved({ status: s }), true, s);
  for (const s of ['أنجزناها بالكامل', 'كملناه', 'أنهيناه',
    'تم إنجازه بالكامل', 'fertiggestellt worden',
    'abgeschlossen und umgesetzt'])
    assert.equal(isActionPlanActive({ status: s }), false, s);
  assert.equal(isActionPlanActive({ status: 'قيد المتابعة' }), true);
  assert.equal(normalizeSchoolNoteType('schuelerinnen und schueler'), 'student');
  assert.equal(normalizeSchoolNoteType('طالبات وطلاب'), 'student');
  assert.equal(normalizeSchoolNoteType('تلاميذ وتلميذات'), 'student');
  assert.equal(normalizeSchoolNoteType('Schülerinnen/Schüler'), 'student');
  assert.equal(normalizeSchoolNoteType('فصل دراسي'), 'class');
  assert.equal(normalizeSchoolNoteType('صف دراسي'), 'class');
  assert.equal(normalizeSchoolNoteType('Schulklasse'), 'class');
  assert.equal(normalizeSchoolNoteType('Klassenzimmer'), 'class');
  const ss: any = sanitizeSchoolSettings({
    weeklyPlanStatuses: [
      { id: 'w1', status: 'أرسلناها للمراجعة' },
      { id: 'w2', status: 'geschickt worden' },
      { id: 'w3', status: 'استلمته وأكدت' },
      { id: 'w4', status: 'محتاجة تعديل' },
    ],
    stageReports: [
      { id: 'r1', status: 'بعتناها' },
      { id: 'r2', status: 'استلمته وأكدت' },
    ],
    staffAttendanceRecords: [
      { id: 'a1', type: 'وصل متأخر عن الحصة', absenceScope: 'يوم العمل كامل', absenceStatus: 'إجازة حج' },
      { id: 'a2', type: 'انصرف قبل نهاية الدوام', absenceScope: 'أربع حصص', absenceStatus: 'إجازة بدون مرتب' },
      { id: 'a3', type: 'غياب', absenceStatus: 'بدون عذر' },
    ],
    parentComplaints: [{ id: 'c1', status: 'أغلقناها نهائيا' }],
    actionPlans: [
      { id: 'p1', status: 'أنجزناها بالكامل' },
      { id: 'p2', status: 'قيد المتابعة' },
    ],
  });
  assert.deepEqual(ss.weeklyPlanStatuses.map((w: any) => w.status),
    ['sent', 'sent', 'confirmed', 'issue']);
  assert.deepEqual(ss.stageReports.map((r: any) => r.status), ['sent', 'sent']);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.type),
    ['late_arrival', 'early_leave', 'absence']);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.absenceScope),
    ['full_day', 'lesson_based', undefined]);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.absenceStatus),
    ['excused', 'excused', 'unexcused']);
  assert.deepEqual(ss.parentComplaints.map((c: any) => c.status), ['resolved']);
  assert.deepEqual(ss.actionPlans.map((p: any) => p.status),
    ['RESOLVED', 'ACTIVE']);
}

// 5) Settings search against the REAL SettingsView keyword
//    strings: الوضع النهاري/heller modus, حجم الخطوط,
//    klingeltoene/أصوات التنبيه, überweisungsträger/حسابات
//    بنكية, elternbriefe, videoaufzeichnung, cloudspeicher/
//    تخزين سحابي, geräte koppeln, arbeitszeit,
//    anwesenheitsliste/كشف الحضور, telefonnummer,
//    versionsinfo/معلومات الإصدار, duplikate entfernen/حذف
//    المكررات, werkseinstellungen/إعدادات المصنع,
//    tagesmotivation never matched.
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const theme = 'theme appearance color accent dark light amoled tinted language arabic english german ثيم لون مظهر داكن فاتح لغة عربي';
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const pay = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const messages = 'messages whatsapp templates parent homework attendance zapfast external app desktop رسائل قوالب واتساب أولياء أمور زاب فاست كمبيوتر';
  const grain = 'zoom grain calendar meetings recordings sync google تكامل زووم جراين تقويم تسجيلات اجتماعات';
  const cloud = 'cloud google firebase homework online domain sync sha1 سحابة واجبات أونلاين جوجل دومين';
  const sync = 'sync devices pair pin qr مزامنة أجهزة ربط رمز اقتران';
  const profile = 'profile teacher name email schedule hours currency ملف شخصي اسم معلم ساعات عمل عملة';
  const school = 'school hod periods arrival departure schedule مدرسة قسم حصص حضور انصراف جدول';
  const contacts = 'contacts google android unify klasse phone mom جهات اتصال أرقام هواتف توحيد';
  const about = 'about version build wizard developer update حول التطبيق إصدار نسخة مطور معالج';
  const repair = 'repair maintenance health cleanup duplicate إصلاح صيانة فحص سلامة تنظيف مكرر';
  const danger = 'danger erase wipe reset delete clear منطقة الخطر مسح حذف إعادة تعيين';
  const motivation = 'motivation inspiration gratitude quotes daily تحفيز امتنان عبارات تشجيع يومي';
  const cases: Array<[string, string]> = [
    [theme, 'الوضع النهاري'], [theme, 'heller modus'],
    [theme, 'حجم الخطوط'], [notif, 'klingeltoene'],
    [notif, 'أصوات التنبيه'], [pay, 'überweisungsträger'],
    [pay, 'حسابات بنكية'], [messages, 'elternbriefe'],
    [grain, 'videoaufzeichnung'], [cloud, 'cloudspeicher'],
    [cloud, 'تخزين سحابي'], [sync, 'geräte koppeln'],
    [profile, 'arbeitszeit'], [school, 'anwesenheitsliste'],
    [school, 'كشف الحضور'], [contacts, 'telefonnummer'],
    [about, 'versionsinfo'], [about, 'معلومات الإصدار'],
    [repair, 'duplikate entfernen'], [repair, 'حذف المكررات'],
    [danger, 'werkseinstellungen'], [danger, 'إعدادات المصنع'],
    [motivation, 'tagesmotivation'],
  ];
  for (const [kw, q] of cases)
    assert.ok(matchesSettingsSearch(item(kw) as any, q), `${q} -> ${kw}`);
}

// 6) CSV/ICS: fullwidth $/&/*/</>/?/@/~/halfwidth-bracket,
//    ideographic-comma/angle-bracket/lenticular-bracket
//    prefixes hid the formula, as did the rest of the
//    supplementary math operators (U+2A21–U+2AFF); fullwidth
//    $/& and halfwidth/lenticular brackets split the row
//    unquoted; the remaining plane-end noncharacters
//    (U+3FFFE/U+4FFFE/U+5FFFF/U+FFFFE/U+FFFFF) survived ICS.
{
  for (const cp of [0xFF04, 0xFF06, 0xFF0A, 0xFF1C, 0xFF1E,
    0xFF1F, 0xFF40, 0xFF5E, 0xFF5F, 0xFF60, 0x3001, 0x3008,
    0x3009, 0x3010, 0x3011, 0xFF62, 0xFF63]) {
    const c = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`${c}=cmd`), `'${c}=cmd`,
      cp.toString(16));
  }
  for (let cp = 0x2A21; cp <= 0x2AFF; cp++) {
    const c = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`${c}=cmd`), `'${c}=cmd`,
      cp.toString(16));
  }
  for (const s of ['x\uFF04=cmd', 'x\uFF06=cmd', 'x\uFF62=cmd',
    'x\uFF63=cmd', 'x\u3010=cmd', 'x\u3011=cmd'])
    assert.ok(escapeCsvCell(s).startsWith('"'), `quoted: ${s}`);
  for (const cp of [0x3FFFE, 0x3FFFF, 0x4FFFE, 0x5FFFF,
    0xFFFFE, 0xFFFFF])
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`),
      'ab', cp.toString(16));
  assert.equal(escapeCsvCell('plain'), 'plain');
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ℀/℁/℅/℆/℉/℻ NFKC-fold to a/c, a/s,
//    c/o, c/u, °F, FAX before any plain-reading replace
//    could see them, and Ω/℧ typed ohm/mho read as wrong
//    password.
{
  const pairs: Array<[string, string]> = [
    ['pass℀123', 'passac123'], ['pass℁123', 'passas123'],
    ['pass℅123', 'passco123'], ['pass℆123', 'passcu123'],
    ['pass℉123', 'passF123'], ['pass℻123', 'passfax123'],
    ['passΩ123', 'passohm123'], ['pass℧123', 'passmho123'],
  ];
  for (const [set, typed] of pairs) {
    const enc = await encryptBackupData({ a: 1 }, set);
    assert.deepEqual(await decryptBackupData(enc, typed), { a: 1 }, set);
  }
  const enc = await encryptBackupData({ a: 2 }, 'passohm123');
  assert.deepEqual(await decryptBackupData(enc, 'passΩ123'), { a: 2 });
}

console.log('review23Round40SettingsMcp20261221: all checks passed');
