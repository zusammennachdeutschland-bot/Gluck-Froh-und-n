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

/** Review23 ROUND41 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round41SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: bin/trash/forever spellings (in the
//    bin/ditched/nuked/vaporized/sent to trash/in the trash/
//    محطوط في الزبالة/رميته في الزبالة/اترمى/في سلة المهملات/
//    gelöscht und entsorgt/in die Tonne/killed off/wiped off/
//    erased from existence/deleted forever/اتمسح للأبد/auf
//    immer gelöscht); mothballed/cold-storage archive spellings
//    (mothballed/put on ice/in cold storage/on the shelf/محطوط
//    على الرف/in Verwahrung/deep archive/محفوظ في المخزن/اتحط
//    في الأرشيف/نقلته للأرشيف); ditched/nuked/sent-to-trash and
//    mothballed/cold-storage/on-shelf flags and stamps;
//    🟢/تمام التمام/اكيد/②/Ⅰ/ⅰ/⓵/❶/➊/yes please boolish
//    restored live/active. (inactive/cancelled/hidden/disabled
//    untouched.)
{
  for (const s of ['in the bin', 'ditched', 'nuked',
    'vaporized', 'sent to trash', 'in trash', 'in the trash',
    'محطوط في الزبالة', 'رميته في الزبالة', 'اترمى',
    'في سلة المهملات', 'gelöscht und entsorgt',
    'in die Tonne', 'killed off', 'wiped off',
    'erased from existence', 'deleted forever',
    'اتمسح للأبد', 'auf immer gelöscht'])
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
  for (const s of ['mothballed', 'put on ice',
    'in cold storage', 'on the shelf', 'محطوط على الرف',
    'in Verwahrung', 'cold storage', 'deep archive',
    'محفوظ في المخزن', 'اتحط في الأرشيف', 'نقلته للأرشيف'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const f of ['isDitched', 'ditched', 'isNuked',
    'sentToTrash'])
    assert.equal(normalizeArchivedState({ [f]: true }).deleted, true, f);
  for (const f of ['isMothballed', 'mothballed',
    'inColdStorage', 'isInColdStorage', 'onShelf', 'isOnShelf'])
    assert.equal(normalizeArchivedState({ [f]: true }).archived, true, f);
  for (const f of ['junkedAt', 'ditchedAt'])
    assert.equal(normalizeArchivedState({ [f]: '2026-12-01' }).deleted, true, f);
  for (const f of ['mothballedAt', 'dateShelved',
    'coldStorageAt'])
    assert.equal(normalizeArchivedState({ [f]: '2026-12-01' }).archived, true, f);
  for (const v of ['🟢', 'تمام التمام', 'اكيد', '②', 'Ⅰ', 'ⅰ',
    '⓵', '❶', '➊', 'yes please'])
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
  assert.equal(normalizeArchivedState({ deleted: 'لا' }).deleted, false);
  assert.equal(normalizeArchivedState({ isDitched: false }).deleted, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'in the bin' },
      { id: 's2', name: 'B', status: 'اترمى' },
      { id: 's3', name: 'C', status: 'mothballed' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(isHodRecordDeleted({ status: 'in the bin' }), true);
  assert.equal(isHodRecordDeleted({ status: 'اترمى' }), true);
  assert.equal(isHodRecordDeleted({ isDitched: true }), true);
  assert.equal(isHodRecordDeleted({ junkedAt: '2026-12-01' }), true);
  assert.equal(isHodRecordDeleted({ deleted: '🟢' }), true);
  assert.equal(isHodRecordDeleted({ isDitched: false }), false);
}

// 2) MCP keys: more exchange accounts (gateio/coinex/xt/
//    ascendex/bitrue/probit/digifinex), coin addresses (etc/
//    xlm/cro/ftm/one/kava/zil/waves/iota/neo/qtum/eos/xtz/
//    theta) and payment handles (tide/curve/payoneer/
//    airwallex) survived.
{
  const leak = ('gateioAccount coinexAccount xtAccount '
    + 'ascendexAccount bitrueAccount probitAccount '
    + 'digifinexAccount etcAddress xlmAddress croAddress '
    + 'ftmAddress oneAddress kavaAddress zilAddress '
    + 'wavesAddress iotaAddress neoAddress qtumAddress '
    + 'eosAddress xtzAddress thetaAddress tideHandle '
    + 'curveHandle payoneerHandle airwallexHandle').split(' ');
  const obj: any = { name: 'keep', accountName: 'keep',
    walletName: 'keep', addressName: 'keep' };
  leak.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of leak) assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.accountName, 'keep');
  assert.equal(out.walletName, 'keep');
  assert.equal(out.addressName, 'keep');
}

// 3) MCP free text: card/tax/insurance labels
//    (Kreditkartennummer/Steueridentifikationsnummer/رقم
//    التأمينات) and security-question labels (Lieblingsfarbe/
//    اللون المفضل) leaked; Q&A/writing/document hosts (quora/
//    wattpad/calameo) leaked scheme-less.
{
  for (const t of ['Kreditkartennummer: 4321',
    'Steueridentifikationsnummer: 4321',
    'رقم التأمينات: 4321', 'Lieblingsfarbe: Fluffy',
    'اللون المفضل: Fluffy'])
    assert.ok(!/(4321|Fluffy)/.test(redactLinks(t)),
      `redacted: ${t} -> ${redactLinks(t)}`);
  assert.equal(redactLinks('Kreditkartennummer is required'),
    'Kreditkartennummer is required');
  const hosts = ['quora.com/profile/abdo',
    'wattpad.com/abdo', 'calameo.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums: weekly وديتها للمراجعة/سلمتها/
//    abgegeben/zur Prüfung geschickt/في انتظار الاعتماد reset
//    to not_sent (resend risk), تمام استلمت/استلمت تمام/alles
//    erhalten/Empfang ok/وصلت تمام likewise, فيها ملاحظات/
//    عليها ملاحظات/محتاجة تصحيح/فيها غلطات not_sent; staff جه
//    متأخر/جت متأخرة/وصلت بعد بداية الحصة/kam nach
//    Stundenbeginn showed absence and خرج قبل نهاية الدوام
//    likewise; absence إجازة عيد/Feiertag/إجازة امتحانات/
//    Prüfungsurlaub undefined; scope طول اليوم/ست حصص/fünf
//    Stunden undefined; complaint اتقفلت/erledigt und
//    geschlossen counted pending; action خلصنا/تم تنفيذه
//    counted active; note طالب وطالبة/Schüler und
//    Schülerinnen/تلميذ وتلميذة/الطلاب والطالبات vanished
//    from the student tab, الفصل/الصف/الصف الدراسي from the
//    class tab. (half-day scope + action-plan cancelled
//    untouched.)
{
  for (const s of ['وديتها للمراجعة', 'سلمتها', 'abgegeben',
    'zur Prüfung geschickt', 'في انتظار الاعتماد'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'sent', s);
  for (const s of ['تمام استلمت', 'استلمت تمام',
    'alles erhalten', 'Empfang ok', 'وصلت تمام'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'confirmed', s);
  for (const s of ['فيها ملاحظات', 'عليها ملاحظات',
    'محتاجة تصحيح', 'فيها غلطات'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
  for (const s of ['جه متأخر', 'جت متأخرة',
    'وصلت بعد بداية الحصة', 'kam nach Stundenbeginn'])
    assert.equal(normalizeStaffAttendanceType(s), 'late_arrival', s);
  assert.equal(normalizeStaffAttendanceType('خرج قبل نهاية الدوام'),
    'early_leave');
  for (const s of ['إجازة عيد', 'Feiertag', 'إجازة امتحانات',
    'Prüfungsurlaub'])
    assert.equal(normalizeAbsenceStatus(s), 'excused', s);
  assert.equal(normalizeAbsenceStatus('بدون عذر'), 'unexcused');
  assert.equal(normalizeAbsenceScope('طول اليوم'), 'full_day');
  for (const s of ['ست حصص', 'fünf Stunden'])
    assert.equal(normalizeAbsenceScope(s), 'lesson_based', s);
  for (const s of ['اتقفلت', 'erledigt und geschlossen'])
    assert.equal(isParentComplaintResolved({ status: s }), true, s);
  for (const s of ['خلصنا', 'تم تنفيذه'])
    assert.equal(isActionPlanActive({ status: s }), false, s);
  assert.equal(isActionPlanActive({ status: 'قيد المتابعة' }), true);
  assert.equal(normalizeSchoolNoteType('طالب وطالبة'), 'student');
  assert.equal(normalizeSchoolNoteType('Schüler und Schülerinnen'), 'student');
  assert.equal(normalizeSchoolNoteType('تلميذ وتلميذة'), 'student');
  assert.equal(normalizeSchoolNoteType('الطلاب والطالبات'), 'student');
  assert.equal(normalizeSchoolNoteType('الفصل'), 'class');
  assert.equal(normalizeSchoolNoteType('الصف'), 'class');
  assert.equal(normalizeSchoolNoteType('الصف الدراسي'), 'class');
  const ss: any = sanitizeSchoolSettings({
    weeklyPlanStatuses: [
      { id: 'w1', status: 'وديتها للمراجعة' },
      { id: 'w2', status: 'abgegeben' },
      { id: 'w3', status: 'تمام استلمت' },
      { id: 'w4', status: 'فيها ملاحظات' },
    ],
    stageReports: [
      { id: 'r1', status: 'سلمتها' },
      { id: 'r2', status: 'تمام استلمت' },
    ],
    staffAttendanceRecords: [
      { id: 'a1', type: 'جه متأخر', absenceScope: 'طول اليوم', absenceStatus: 'إجازة عيد' },
      { id: 'a2', type: 'خرج قبل نهاية الدوام', absenceScope: 'ست حصص', absenceStatus: 'إجازة امتحانات' },
      { id: 'a3', type: 'غياب', absenceStatus: 'بدون عذر' },
    ],
    parentComplaints: [{ id: 'c1', status: 'اتقفلت' }],
    actionPlans: [
      { id: 'p1', status: 'خلصنا' },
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
//    strings: benachrichtigungstoene/نغمات التنبيه/weckton,
//    bankverbindung/بيانات الدفع/طرق الدفع,
//    nachrichtenvorlagen/رسائل جاهزة/elternnachrichten,
//    besprechungsaufzeichnung/kalenderabgleich, onlinespeicher/
//    نسخ احتياطي سحابي/cloudbackup, geraete verbinden/pairing
//    code, lehrerprofil/waehrungseinstellung,
//    anwesenheitskontrolle/متابعة الحضور, kontaktliste/قائمة
//    جهات الاتصال/rufnummern, رقم الإصدار/softwareupdate/تحديث
//    البرنامج, datenbereinigung/تنظيف البيانات/
//    fehlerbehebung/إصلاح الأخطاء, alle daten loeschen/حذف كل
//    البيانات/zuruecksetzen, motivationssprueche/عبارات
//    تحفيزية/dankbarkeitstagebuch never matched.
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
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
    [notif, 'benachrichtigungstoene'], [notif, 'نغمات التنبيه'],
    [notif, 'weckton'], [pay, 'bankverbindung'],
    [pay, 'بيانات الدفع'], [pay, 'طرق الدفع'],
    [messages, 'nachrichtenvorlagen'], [messages, 'رسائل جاهزة'],
    [messages, 'elternnachrichten'],
    [grain, 'besprechungsaufzeichnung'],
    [grain, 'kalenderabgleich'], [cloud, 'onlinespeicher'],
    [cloud, 'نسخ احتياطي سحابي'], [cloud, 'cloudbackup'],
    [sync, 'geraete verbinden'], [sync, 'pairing code'],
    [profile, 'lehrerprofil'], [profile, 'waehrungseinstellung'],
    [school, 'anwesenheitskontrolle'], [school, 'متابعة الحضور'],
    [contacts, 'kontaktliste'], [contacts, 'قائمة جهات الاتصال'],
    [contacts, 'rufnummern'], [about, 'رقم الإصدار'],
    [about, 'softwareupdate'], [about, 'تحديث البرنامج'],
    [repair, 'datenbereinigung'], [repair, 'تنظيف البيانات'],
    [repair, 'fehlerbehebung'], [repair, 'إصلاح الأخطاء'],
    [danger, 'alle daten loeschen'], [danger, 'حذف كل البيانات'],
    [danger, 'zuruecksetzen'], [motivation, 'motivationssprueche'],
    [motivation, 'عبارات تحفيزية'],
    [motivation, 'dankbarkeitstagebuch'],
  ];
  for (const [kw, q] of cases)
    assert.ok(matchesSettingsSearch(item(kw) as any, q), `${q} -> ${kw}`);
}

// 6) CSV: the miscellaneous-math blocks (U+27C0–U+27EF,
//    U+2980–U+29D8 — U+29D9 onward was already guarded) hid
//    the formula prefix the same way U+2A00–U+2AFF did.
{
  for (const [a, b] of [[0x27C0, 0x27EF], [0x2980, 0x29D8]] as const)
    for (let cp = a; cp <= b; cp++) {
      const c = String.fromCodePoint(cp);
      assert.equal(escapeCsvCell(`${c}=cmd`), `'${c}=cmd`,
        cp.toString(16));
    }
  assert.equal(escapeCsvCell('plain'), 'plain');
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ™/℡/℠ NFKC-fold to TM/TEL/SM before
//    any plain-reading replace could see them (typed tm/tel/
//    sm read as wrong password), and ℘ typed P likewise.
{
  const pairs: Array<[string, string]> = [
    ['pass™123', 'passtm123'], ['pass™123', 'passTM123'],
    ['pass℡123', 'passtel123'], ['pass℡123', 'passTEL123'],
    ['pass℠123', 'passsm123'], ['pass℠123', 'passSM123'],
    ['pass℘123', 'passP123'],
  ];
  for (const [set, typed] of pairs) {
    const enc = await encryptBackupData({ a: 1 }, set);
    assert.deepEqual(await decryptBackupData(enc, typed), { a: 1 }, set);
  }
  const enc = await encryptBackupData({ a: 2 }, 'passtm123');
  assert.deepEqual(await decryptBackupData(enc, 'pass™123'), { a: 2 });
}

console.log('review23Round41SettingsMcp20261221: all checks passed');
