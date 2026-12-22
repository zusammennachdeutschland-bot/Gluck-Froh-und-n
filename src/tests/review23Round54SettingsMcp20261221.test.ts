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

/** Review23 ROUND54 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round54SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: roll/register spellings (struck
//    from the roll/taken off the register/off the roster/
//    off the list/removed from the list/deleted from the
//    list/شطب من السجل/اتشال من السجل/محذوف من القائمة/
//    شطبوه/aus dem Register gestrichen/aus der Kartei
//    gelöscht/von der Rolle gestrichen/not coming back/
//    gone and not returning/مش هييجي تاني/خلاص سابنا/left
//    for good/quit for good/removed from the roster/
//    struck off the roll/انشطب/محذوف من الكشف/اتشال من
//    الكشف) restored live; leave spellings (medical/study/
//    travel/casual/annual/paternity/bereavement/
//    compassionate/sick/hajj leave, إجازة مرضية/سفر/
//    دراسية/مرافقة/حداد/عارضة/سنوية/اعتيادية/أبوة/علاج/
//    حج, im Krankenstand/Mutterschutz, in Elternzeit,
//    Elternzeit/Mutterschutz/Bildungsurlaub/Sonderurlaub)
//    restored active; leave flags+stamps likewise; surely
//    yes/yes surely/تمام أكيد/أكيد تمام/ja natürlich/
//    sicher ja/gewiss ja/definitely yes/absolutely
//    certainly/ايوه أكيد طبعا/طبعا ايوه/yes of course/
//    jawohl ja/klar doch ja boolish live. Mirrored in hod.
{
  const deleted = ['struck from the roll',
    'taken off the register', 'off the roster', 'off the list',
    'removed from the list', 'deleted from the list',
    'شطب من السجل', 'اتشال من السجل', 'محذوف من القائمة',
    'شطبوه', 'aus dem Register gestrichen',
    'aus der Kartei gelöscht', 'von der Rolle gestrichen',
    'not coming back', 'gone and not returning',
    'مش هييجي تاني', 'خلاص سابنا', 'left for good',
    'quit for good', 'removed from the roster',
    'struck off the roll', 'انشطب', 'محذوف من الكشف',
    'اتشال من الكشف'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['medical leave', 'إجازة مرضية',
    'إجازة سفر', 'travel leave', 'study leave',
    'إجازة دراسية', 'إجازة مرافقة', 'compassionate leave',
    'bereavement leave', 'إجازة حداد', 'إجازة عارضة',
    'casual leave', 'annual leave', 'إجازة سنوية',
    'إجازة اعتيادية', 'paternity leave', 'إجازة أبوة',
    'im Krankenstand', 'im Mutterschutz', 'in Elternzeit',
    'Elternzeit', 'Mutterschutz', 'Bildungsurlaub',
    'Sonderurlaub', 'on medical leave', 'sick leave',
    'إجازة علاج', 'إجازة حج', 'hajj leave'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const f of ['isOnMedicalLeave', 'medicalLeave',
    'isOnStudyLeave', 'studyLeave', 'isPaternityLeave',
    'paternityLeave', 'isOnAnnualLeave', 'annualLeave',
    'isOnSickLeave', 'sickLeave', 'isBereavementLeave',
    'bereavementLeave'])
    assert.equal(normalizeArchivedState({ [f]: true }).archived, true, f);
  for (const f of ['medicalLeaveAt', 'studyLeaveAt',
    'paternityLeaveAt', 'annualLeaveAt', 'sickLeaveAt',
    'bereavementLeaveAt'])
    assert.equal(normalizeArchivedState({ [f]: '2026-12-01' }).archived, true, f);
  for (const v of ['surely yes', 'yes surely', 'تمام أكيد',
    'أكيد تمام', 'ja natürlich', 'sicher ja', 'gewiss ja',
    'definitely yes', 'absolutely certainly',
    'ايوه أكيد طبعا', 'طبعا ايوه', 'yes of course',
    'jawohl ja', 'klar doch ja']) {
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
    assert.equal(isHodRecordDeleted({ deleted: v }), true, `hod ${v}`);
  }
  assert.equal(normalizeArchivedState({ deleted: 'لا لا لا' }).deleted, false);
  assert.equal(normalizeArchivedState({ isOnMedicalLeave: false }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'struck from the roll' },
      { id: 's2', name: 'B', status: 'انشطب' },
      { id: 's3', name: 'C', status: 'medical leave' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
}

// 2) MCP keys: Egypt/Gulf/fintech bank accounts (bankMisr/
//    saibEgypt/ebankEgypt/attijariwafaEgypt/alBarakaEgypt/
//    faisalIslamicEgypt/abuDhabiIslamicEgypt/mashreqEgypt/
//    blomEgypt/ahliUnitedEgypt/arabBankEgypt/
//    bankOfAlexandria/qnbEgypt/commercialInternational/
//    unitedBankEgypt/nasserSocialBank/alinmaBank/
//    burganBank/warbaBank/boubyanBank/masrafAlRayan/
//    dukhanBank/sharjahIslamic/ajmanBank/mashreqBank/
//    wiseBank/n26Bank/bunqBank/qontoBank/mercuryBank/
//    brexBank/bluevineBank/novoBank/liliBank) survived;
//    *Name keys stay anchored.
{
  const banks = ['bankMisr', 'saibEgypt', 'ebankEgypt',
    'attijariwafaEgypt', 'alBarakaEgypt',
    'faisalIslamicEgypt', 'abuDhabiIslamicEgypt',
    'mashreqEgypt', 'blomEgypt', 'ahliUnitedEgypt',
    'arabBankEgypt', 'bankOfAlexandria', 'qnbEgypt',
    'commercialInternational', 'unitedBankEgypt',
    'nasserSocialBank', 'alinmaBank', 'burganBank',
    'warbaBank', 'boubyanBank', 'masrafAlRayan',
    'dukhanBank', 'sharjahIslamic', 'ajmanBank',
    'mashreqBank', 'wiseBank', 'n26Bank', 'bunqBank',
    'qontoBank', 'mercuryBank', 'brexBank', 'bluevineBank',
    'novoBank', 'liliBank'];
  const leak = banks.map((b) => `${b}Account`);
  const obj: any = { name: 'keep', accountName: 'keep' };
  leak.forEach((k) => { obj[k] = 'x'; });
  banks.forEach((b) => { obj[`${b}Name`] = 'keep'; });
  const out: any = stripCreds(obj);
  for (const k of leak) assert.ok(!(k in out), `${k} stripped`);
  for (const b of banks) assert.equal(out[`${b}Name`], 'keep', b);
  assert.equal(out.accountName, 'keep');
}

// 3) MCP free text: lock/luggage/building labels (lock
//    combination/padlock code/luggage code/suitcase code/
//    briefcase code/رمز الجراج/رمز العمارة/كود العمارة/
//    buzzer code/elevator code/lift code/parking code/
//    storage code/mailbox code/Briefkastencode/
//    Schließfachcode/Spindcode/vault combination/garage
//    code/building code) leaked whole; ticket/health/
//    creator/store hosts (ticketmaster/stubhub/viagogo/
//    seatgeek/dice.fm/practo/altibbi/beehiiv/teachable/
//    thinkific/kajabi/podia/lemonsqueezy/payhip/sellfy/
//    ecwid/shopify/squarespace/webflow/framer/onlyfans/
//    jameda/doctolib.com/healthgrades/vitals) leaked
//    scheme-less.
{
  for (const t of ['lock combination: 1234',
    'padlock code: 1234', 'luggage code: 1234',
    'suitcase code: 1234', 'briefcase code: 1234',
    'رمز الجراج: 1234', 'رمز العمارة: 1234',
    'كود العمارة: 1234', 'buzzer code: 1234',
    'elevator code: 1234', 'lift code: 1234',
    'parking code: 1234', 'storage code: 1234',
    'mailbox code: 1234', 'Briefkastencode: 1234',
    'Schließfachcode: 1234', 'Spindcode: 1234',
    'vault combination: 1234', 'garage code: 1234',
    'building code: 1234'])
    assert.ok(!/1234/.test(redactLinks(t)),
      `redacted: ${t} -> ${redactLinks(t)}`);
  assert.equal(redactLinks('garage code is required'),
    'garage code is required');
  const hosts = ['ticketmaster.com/abdo', 'stubhub.com/abdo',
    'viagogo.com/abdo', 'seatgeek.com/abdo', 'dice.fm/abdo',
    'practo.com/abdo', 'altibbi.com/abdo',
    'beehiiv.com/abdo', 'teachable.com/abdo',
    'thinkific.com/abdo', 'kajabi.com/abdo', 'podia.com/abdo',
    'lemonsqueezy.com/abdo', 'payhip.com/abdo',
    'sellfy.com/abdo', 'ecwid.com/abdo', 'shopify.com/abdo',
    'squarespace.com/abdo', 'webflow.com/abdo',
    'framer.com/abdo', 'onlyfans.com/abdo', 'jameda.de/abdo',
    'doctolib.com/abdo', 'healthgrades.com/abdo',
    'vitals.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading + backup
//    sanitizeSchoolSettings): weekly تم استلام الخطة/plan
//    erhalten/plan received/confirmed receipt/وصل تأكيد
//    الاستلام reset to not_sent, plan gesendet likewise,
//    Änderungen angefordert/revision requested likewise;
//    staff تأخر عن الدوام/late to work/متأخر عن العمل/حضر
//    بعد الطابور/دخل بعد بداية اليوم/came after the bell
//    showed absence; absence sick note/doctor note/medical
//    certificate/شهادة طبية/تقرير طبي/وفاة الأم/وفاة
//    الأب/funeral/عزاء/ظرف قهري/force majeure/höhere
//    Gewalt/family death undefined; scope double lesson/
//    Doppelstunde/all day undefined; complaint Beschwerde
//    gelöst/تم الرد على الشكوى/closed complaint/شكوى
//    منتهية/الشكوى انتهت/Beschwerde abgeschlossen counted
//    pending; action انتهت المهمة/task completed/أنجزت
//    المهمة/action completed counted active; note لجميع
//    الطلاب/for all students/an alle Schüler/طلاب الفصل/
//    class students/كل طالب/jeder Schüler/every student
//    vanished from the student tab. (half-day + cancelled
//    untouched.)
{
  for (const s of ['تم استلام الخطة', 'plan erhalten',
    'plan received', 'confirmed receipt',
    'وصل تأكيد الاستلام'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'confirmed', s);
  assert.equal(normalizeWeeklyPlanStatus('plan gesendet'), 'sent');
  for (const s of ['Änderungen angefordert', 'revision requested'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
  for (const s of ['تأخر عن الدوام', 'late to work',
    'متأخر عن العمل', 'حضر بعد الطابور',
    'دخل بعد بداية اليوم', 'came after the bell'])
    assert.equal(normalizeStaffAttendanceType(s), 'late_arrival', s);
  for (const s of ['sick note', 'doctor note',
    'medical certificate', 'شهادة طبية', 'تقرير طبي',
    'وفاة الأم', 'وفاة الأب', 'funeral', 'عزاء',
    'ظرف قهري', 'force majeure', 'höhere Gewalt',
    'family death'])
    assert.equal(normalizeAbsenceStatus(s), 'excused', s);
  assert.equal(normalizeAbsenceStatus('بدون عذر'), 'unexcused');
  for (const s of ['double lesson', 'Doppelstunde'])
    assert.equal(normalizeAbsenceScope(s), 'lesson_based', s);
  assert.equal(normalizeAbsenceScope('all day'), 'full_day');
  for (const s of ['Beschwerde gelöst', 'تم الرد على الشكوى',
    'closed complaint', 'شكوى منتهية', 'الشكوى انتهت',
    'Beschwerde abgeschlossen'])
    assert.equal(isParentComplaintResolved({ status: s }), true, s);
  for (const s of ['انتهت المهمة', 'task completed',
    'أنجزت المهمة', 'action completed'])
    assert.equal(isActionPlanActive({ status: s }), false, s);
  assert.equal(isActionPlanActive({ status: 'قيد المتابعة' }), true);
  for (const s of ['لجميع الطلاب', 'for all students',
    'an alle Schüler', 'طلاب الفصل', 'class students',
    'كل طالب', 'jeder Schüler', 'every student'])
    assert.equal(normalizeSchoolNoteType(s), 'student', s);
  const ss: any = sanitizeSchoolSettings({
    weeklyPlanStatuses: [
      { id: 'w1', status: 'تم استلام الخطة' },
      { id: 'w2', status: 'plan erhalten' },
      { id: 'w3', status: 'plan received' },
      { id: 'w4', status: 'confirmed receipt' },
      { id: 'w5', status: 'وصل تأكيد الاستلام' },
      { id: 'w6', status: 'plan gesendet' },
      { id: 'w7', status: 'Änderungen angefordert' },
      { id: 'w8', status: 'revision requested' },
    ],
    stageReports: [
      { id: 'r1', status: 'plan gesendet' },
      { id: 'r2', status: 'plan erhalten' },
    ],
    staffAttendanceRecords: [
      { id: 'a1', type: 'تأخر عن الدوام', absenceScope: 'double lesson', absenceStatus: 'sick note' },
      { id: 'a2', type: 'late to work', absenceScope: 'Doppelstunde', absenceStatus: 'شهادة طبية' },
      { id: 'a3', type: 'متأخر عن العمل', absenceScope: 'all day', absenceStatus: 'force majeure' },
      { id: 'a4', type: 'حضر بعد الطابور', absenceStatus: 'عزاء' },
      { id: 'a5', type: 'دخل بعد بداية اليوم', absenceStatus: 'family death' },
      { id: 'a6', type: 'came after the bell', absenceStatus: 'بدون عذر' },
    ],
    parentComplaints: [
      { id: 'c1', status: 'Beschwerde gelöst' },
      { id: 'c2', status: 'تم الرد على الشكوى' },
      { id: 'c3', status: 'closed complaint' },
      { id: 'c4', status: 'شكوى منتهية' },
      { id: 'c5', status: 'الشكوى انتهت' },
      { id: 'c6', status: 'Beschwerde abgeschlossen' },
    ],
    actionPlans: [
      { id: 'p1', status: 'انتهت المهمة' },
      { id: 'p2', status: 'task completed' },
      { id: 'p3', status: 'أنجزت المهمة' },
      { id: 'p4', status: 'action completed' },
      { id: 'p5', status: 'قيد المتابعة' },
    ],
  });
  assert.deepEqual(ss.weeklyPlanStatuses.map((w: any) => w.status),
    ['confirmed', 'confirmed', 'confirmed', 'confirmed',
      'confirmed', 'sent', 'issue', 'issue']);
  assert.deepEqual(ss.stageReports.map((r: any) => r.status),
    ['sent', 'sent']);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.type),
    ['late_arrival', 'late_arrival', 'late_arrival',
      'late_arrival', 'late_arrival', 'late_arrival']);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.absenceScope),
    ['lesson_based', 'lesson_based', 'full_day',
      undefined, undefined, undefined]);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.absenceStatus),
    ['excused', 'excused', 'excused', 'excused',
      'excused', 'unexcused']);
  assert.deepEqual(ss.parentComplaints.map((c: any) => c.status),
    ['resolved', 'resolved', 'resolved', 'resolved',
      'resolved', 'resolved']);
  assert.deepEqual(ss.actionPlans.map((p: any) => p.status),
    ['RESOLVED', 'RESOLVED', 'RESOLVED', 'RESOLVED', 'ACTIVE']);
}

// 5) Settings search against the REAL SettingsView keyword
//    strings: إيقاف المنبه, alarmton ändern, رسالة جاهزة,
//    whatsapp nummer ändern, تغيير اللون, lehrername
//    ändern, تذكير بالحصة, stundenerinnerung, klingelton
//    ändern, قالب رسالة, nachrichtenvorlage, akzentfarbe
//    ändern, sicherung löschen, arbeitszeit ändern never
//    matched.
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const backup = 'backup restore export import data health cleanup reset delete نسخ احتياطي استعادة بيانات حذف تنظيف';
  const msg = 'messages whatsapp templates parent homework attendance zapfast external app desktop رسائل قوالب واتساب أولياء أمور زاب فاست كمبيوتر';
  const theme = 'theme appearance color accent dark light amoled tinted language arabic english german ثيم لون مظهر داكن فاتح لغة عربي';
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const profile = 'profile teacher name email schedule hours currency ملف شخصي اسم معلم ساعات عمل عملة';
  const cases: Array<[string, string]> = [
    [notif, 'إيقاف المنبه'], [notif, 'alarmton ändern'],
    [msg, 'رسالة جاهزة'], [msg, 'whatsapp nummer ändern'],
    [theme, 'تغيير اللون'], [profile, 'lehrername ändern'],
    [notif, 'تذكير بالحصة'], [notif, 'stundenerinnerung'],
    [notif, 'klingelton ändern'], [msg, 'قالب رسالة'],
    [msg, 'nachrichtenvorlage'], [theme, 'akzentfarbe ändern'],
    [backup, 'sicherung löschen'], [profile, 'arbeitszeit ändern'],
  ];
  for (const [kw, q] of cases)
    assert.ok(matchesSettingsSearch(item(kw) as any, q), `${q} -> ${kw}`);
}

// 6) CSV: Greek/Arabic/Nko/Samaritan/Mandaic/Indic/Thai/
//    Tibetan/Myanmar/Canadian/Khmer marks (U+0387, U+0609/
//    060A/06D4, U+07F7–07F9, U+0830–083E, U+085E, U+0970,
//    U+09FD, U+0A76, U+0AF0, U+0C77, U+0C84, U+0DF4,
//    U+0E5A/0E5B, U+0F04–0F07/0F09–0F0C/0F0E–0F12/0F14/
//    0F85/0FD0–0FD4/0FD9/0FDA, U+104C–104F, U+166E,
//    U+17D8–17DA) split the row unquoted into a fresh
//    formula cell / hid a leading formula starter. ICS:
//    unassigned codepoints (U+0379–0383/038B/038D/03A2/
//    0557/0558/058C/0590) survived as blank spoofing.
{
  const cps = [
    0x0387, 0x0609, 0x060A, 0x06D4,
    0x07F7, 0x07F8, 0x07F9,
    ...Array.from({ length: 15 }, (_, i) => 0x0830 + i),
    0x085E, 0x0970, 0x09FD, 0x0A76, 0x0AF0, 0x0C77,
    0x0C84, 0x0DF4, 0x0E5A, 0x0E5B,
    0x0F04, 0x0F05, 0x0F06, 0x0F07, 0x0F09, 0x0F0A,
    0x0F0B, 0x0F0C, 0x0F0E, 0x0F0F, 0x0F10, 0x0F11,
    0x0F12, 0x0F14, 0x0F85,
    0x0FD0, 0x0FD1, 0x0FD2, 0x0FD3, 0x0FD4, 0x0FD9,
    0x0FDA, 0x104C, 0x104D, 0x104E, 0x104F, 0x166E,
    0x17D8, 0x17D9, 0x17DA,
  ];
  for (const cp of cps) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0x0379, 0x0380, 0x0381, 0x0382, 0x0383,
    0x038B, 0x038D, 0x03A2, 0x0557, 0x0558, 0x058C, 0x0590])
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: weather/hand/religion/misc symbols
//    typed plain (☇ lightning, ☉ sun, ☏ phone, ☐ ballot
//    box, ☒ ballot box with x, ☓ saltire, ☔ umbrella,
//    ☘ shamrock, ☚ left hand, ☛ right hand, ☜ left
//    pointer, ☝ point up, ☞ right pointer, ☟ point down,
//    ☠ skull, ☡ caution, ☤ caduceus, ☥ ankh, ☦ orthodox
//    cross, ☧ chi rho, ☭ hammer and sickle, ☸ wheel of
//    dharma, ☹ frown, ☺ smile, ☼ sun, ☽ moon, ☾ moon,
//    ♁ earth, ♨ hot springs, ♻ recycle, ♾ infinity,
//    ⚔ crossed swords, ⚕ medical, ⚗ alembic, ⚛ atom,
//    ⚜ fleur de lis, ⚡ lightning, ⚰ coffin, ⚱ funeral
//    urn, ⚿ key, ⛎ ophiuchus, ⛤ pentagram, ⛫ castle,
//    ⛼ headstone, ⛾ cup) read as wrong password — no NFKC
//    decomposition reaches them.
{
  const words: Array<[string, string]> = [
    ['☇', 'lightning'], ['☉', 'sun'], ['☏', 'phone'],
    ['☐', 'ballot box'], ['☒', 'ballot box with x'],
    ['☓', 'saltire'], ['☔', 'umbrella'], ['☘', 'shamrock'],
    ['☚', 'left hand'], ['☛', 'right hand'],
    ['☜', 'left pointer'], ['☝', 'point up'],
    ['☞', 'right pointer'], ['☟', 'point down'],
    ['☠', 'skull'], ['☡', 'caution'], ['☤', 'caduceus'],
    ['☥', 'ankh'], ['☦', 'orthodox cross'],
    ['☧', 'chi rho'], ['☭', 'hammer and sickle'],
    ['☸', 'wheel of dharma'], ['☹', 'frown'],
    ['☺', 'smile'], ['☼', 'sun'], ['☽', 'moon'],
    ['☾', 'moon'], ['♁', 'earth'], ['♨', 'hot springs'],
    ['♻', 'recycle'], ['♾', 'infinity'],
    ['⚔', 'crossed swords'], ['⚕', 'medical'],
    ['⚗', 'alembic'], ['⚛', 'atom'], ['⚜', 'fleur de lis'],
    ['⚡', 'lightning'], ['⚰', 'coffin'],
    ['⚱', 'funeral urn'], ['⚿', 'key'],
    ['⛎', 'ophiuchus'], ['⛤', 'pentagram'], ['⛫', 'castle'],
    ['⛼', 'headstone'], ['⛾', 'cup'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: a week date with no weekday
//    (2025-W51), a week/ordinal date with a time
//    (2025-W51-7T22 / 2025-355T22 / 2025-355 10pm), a
//    slash YMD with an hour only (2025/12/21 22), a compact
//    datetime (2025122122), an h-notation time
//    (2025-12-21 22h30) and spaced/T am-pm times
//    (2025-12-21 10 pm / 2025-12-21T10:30pm) fell back to
//    "now" and a stale copy won merges. Impossible forms
//    must still fall back.
{
  const fb = 12345;
  const monday = new Date(2025, 11, 15).getTime();
  const sunday22 = new Date(2025, 11, 21, 22, 0).getTime();
  assert.equal(parseUpdatedAt('2025-W51', fb), monday);
  assert.equal(parseUpdatedAt('2025W51', fb), monday);
  assert.equal(parseUpdatedAt('2025-W51-7T22', fb), sunday22);
  assert.equal(parseUpdatedAt('2025-W51-7 22:00', fb), sunday22);
  assert.equal(parseUpdatedAt('2025-355T22', fb), sunday22);
  assert.equal(parseUpdatedAt('2025-355 10pm', fb), sunday22);
  assert.equal(parseUpdatedAt('2025/12/21 22', fb), sunday22);
  assert.equal(parseUpdatedAt('2025122122', fb), sunday22);
  assert.equal(parseUpdatedAt('2025-12-21 22h30', fb),
    new Date(2025, 11, 21, 22, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 22h', fb), sunday22);
  assert.equal(parseUpdatedAt('2025-12-21 10 pm', fb), sunday22);
  assert.equal(parseUpdatedAt('2025-12-21T10:30pm', fb),
    new Date(2025, 11, 21, 22, 30).getTime());
  assert.equal(parseUpdatedAt('2025-W54', fb), fb);
  assert.equal(parseUpdatedAt('2025-W51-7T25', fb), fb);
  assert.equal(parseUpdatedAt('2025-366T22', fb), fb);
  assert.equal(parseUpdatedAt('2025/13/21 22', fb), fb);
  assert.equal(parseUpdatedAt('2025122125', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 25h30', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13 pm', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round54SettingsMcp20261221: all checks passed');
