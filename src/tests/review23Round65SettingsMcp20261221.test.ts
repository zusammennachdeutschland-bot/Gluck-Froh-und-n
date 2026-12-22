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
  isHodRecordDeleted, isActionPlanActive,
} from '../utils/hodRecordUtils';

/** Review23 ROUND65 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round65SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: expelled/dismissed permanently,
//    تم طرد/فصل الطالب نهائيا, account/profile/membership/
//    subscription/contract terminated, تم إنهاء الحساب/
//    عضويته/الاشتراك, تم حذف ملفه/إلغاء تسجيله/فسخ العقد/
//    إغلاق الحساب/مسح البيانات/إزالة الطالب نهائيا, record
//    destroyed, data wiped, konto gelöscht/vertrag gekündigt
//    endgültig restored live; شهر عسل/نقل سكن/وفاة قريب/
//    صحة نفسية/relocation leave restored active; hajj/
//    honeymoon/relocation/conference/caregiver/adoption/
//    mental-health/burnout flags likewise; نعم بكل تأكيد/
//    ja gewiss/unbedingt/klar doch/yes certainly/definitely/
//    of course truly/نعم أكيد أكيد boolish live. Mirrored hod.
{
  const deleted = ['student expelled permanently',
    'permanently expelled', 'تم طرد الطالب نهائيا',
    'تم فصل الطالب نهائيا', 'dismissed permanently',
    'تم إنهاء الحساب', 'profile deleted permanently',
    'تم حذف ملفه نهائيا', 'تم إلغاء تسجيله نهائيا',
    'تم إنهاء عضويته', 'تم إنهاء الاشتراك',
    'contract terminated permanently', 'تم فسخ العقد نهائيا',
    'user account closed permanently', 'تم إغلاق الحساب نهائيا',
    'record destroyed', 'تم إتلاف السجل', 'data wiped',
    'تم مسح البيانات نهائيا', 'student removed permanently',
    'تمت إزالة الطالب نهائيا', 'konto gelöscht endgültig',
    'vertrag gekündigt endgültig'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['إجازة شهر عسل', 'إجازة نقل سكن',
    'relocation leave', 'إجازة وفاة قريب', 'إجازة صحة نفسية'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const f of ['onHajjLeave', 'onHoneymoonLeave',
    'onRelocationLeave', 'onConferenceLeave',
    'onCaregiverLeave', 'onAdoptionLeave',
    'onMentalHealthLeave', 'onBurnoutLeave'])
    assert.equal(normalizeArchivedState({ [f]: true }).archived, true, f);
  for (const v of ['نعم بكل تأكيد', 'بكل تأكيد نعم',
    'ja gewiss doch', 'ja unbedingt doch',
    'yes certainly truly', 'yes definitely truly',
    'نعم أكيد أكيد', 'ja klar doch', 'yes of course truly']) {
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
    assert.equal(isHodRecordDeleted({ deleted: v }), true, `hod ${v}`);
  }
  assert.equal(normalizeArchivedState({ deleted: 'لا لا لا' }).deleted, false);
  assert.equal(normalizeArchivedState({ onHajjLeave: false }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'student expelled permanently' },
      { id: 's2', name: 'B', status: 'تم إنهاء الحساب' },
      { id: 's3', name: 'C', status: 'relocation leave' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
}

// 2) MCP keys: anchored bank accounts (bofa/truist/
//    fifthThird/huntington/goldmanSachs/standardChartered/
//    anzBank/nabBank/sbiBank/hdfcBank/iciciBank/kotakBank)
//    and generic accounting accounts (rent/utility/vat/
//    sales/purchase/discount/shipping/depreciation/
//    amortization/overdraft/creditCard/debitCard/
//    bankCharges/badDebt/drawing/openingBalance/
//    closingBalance) survived; *Name anchored.
{
  const banks = ['bofa', 'truist', 'fifthThird',
    'huntington', 'goldmanSachs', 'standardChartered',
    'anzBank', 'nabBank', 'sbiBank', 'hdfcBank',
    'iciciBank', 'kotakBank'];
  const generic = ['rentAccount', 'utilityAccount',
    'vatAccount', 'salesAccount', 'purchaseAccount',
    'discountAccount', 'shippingAccount',
    'depreciationAccount', 'amortizationAccount',
    'overdraftAccount', 'creditCardAccount',
    'debitCardAccount', 'bankChargesAccount',
    'badDebtAccount', 'drawingAccount',
    'openingBalanceAccount', 'closingBalanceAccount'];
  const obj: any = { name: 'keep', accountName: 'keep' };
  banks.forEach((b) => { obj[`${b}Account`] = 'x'; obj[`${b}Name`] = 'keep'; });
  generic.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const b of banks) {
    assert.ok(!(`${b}Account` in out), `${b}Account stripped`);
    assert.equal(out[`${b}Name`], 'keep', b);
  }
  for (const k of generic) assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.accountName, 'keep');
}

// 3) MCP free text: fitness/spa/massage/yoga-studio/
//    dance-studio/roof-deck/courtyard/playground/
//    kindergarten code and كود/رمز حمام السباحة/الجيم/
//    المختبر/الحضانة labels leaked whole; retail/pet/auto
//    hosts (ralphlauren/jcpenney/marshalls/dollartree/
//    dollargeneral/fivebelow/petsmart/petco/autozone/
//    oreillyauto/advanceautoparts/napaonline/rockauto/
//    tirerack) leaked scheme-less.
{
  for (const t of ['fitness code', 'spa code',
    'massage code', 'yoga studio code', 'dance studio code',
    'roof deck code', 'courtyard code', 'playground code',
    'kindergarten code', 'كود حمام السباحة',
    'رمز حمام السباحة', 'كود الجيم', 'رمز الجيم',
    'كود المختبر', 'رمز المختبر', 'كود الحضانة',
    'رمز الحضانة'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
      `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('spa code is required'),
    'spa code is required');
  const hosts = ['ralphlauren', 'jcpenney', 'marshalls',
    'dollartree', 'dollargeneral', 'fivebelow', 'petsmart',
    'petco', 'autozone', 'oreillyauto', 'advanceautoparts',
    'napaonline', 'rockauto', 'tirerack']
    .map((h) => `${h}.com/abdo`);
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading + backup
//    sanitizeSchoolSettings / school-note sanitize): weekly
//    وصلنا/جالنا/عندنا/موجودة عندنا reset to not_sent,
//    تم الارسال likewise, voller Fehler/contains errors/
//    فيها/بها أغلاط/غلطات كتير likewise; staff was late/
//    اتأخر النهارده showed absence; absence حرارة/كحة/
//    انفلونزا/cold/migraine/صداع نصفي undefined; scope
//    أسبوع/one week/eine Woche undefined; action plan
//    خلصنا الخطة/plan fertig/completed plan counted active;
//    note للطالبة/für Schüler(innen)/for pupils/
//    schülerbezogene vanished from the student tab.
{
  const confirmed = ['وصلنا', 'جالنا', 'عندنا', 'موجودة عندنا'];
  for (const s of confirmed)
    assert.equal(normalizeWeeklyPlanStatus(s), 'confirmed', s);
  const sent = ['تم الارسال'];
  for (const s of sent)
    assert.equal(normalizeWeeklyPlanStatus(s), 'sent', s);
  const issue = ['voller fehler', 'contains errors',
    'فيها أغلاط', 'بها أغلاط', 'غلطات كتير'];
  for (const s of issue)
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
  const late = ['was late', 'اتأخر النهارده'];
  for (const s of late)
    assert.equal(normalizeStaffAttendanceType(s), 'late_arrival', s);
  const excused = ['حرارة', 'كحة', 'انفلونزا', 'cold',
    'migraine', 'صداع نصفي'];
  for (const s of excused)
    assert.equal(normalizeAbsenceStatus(s), 'excused', s);
  assert.equal(normalizeAbsenceStatus('بدون عذر'), 'unexcused');
  const full = ['أسبوع', 'one week', 'eine woche'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  const done = ['خلصنا الخطة', 'plan fertig', 'completed plan'];
  for (const s of done)
    assert.equal(isActionPlanActive({ status: s }), false, s);
  assert.equal(isActionPlanActive({ status: 'قيد المتابعة' }), true);
  const noteStudent = ['للطالبة', 'für schüler',
    'für schülerinnen', 'for pupils', 'schülerbezogene'];
  for (const s of noteStudent)
    assert.equal(normalizeSchoolNoteType(s), 'student', s);
  const ss: any = sanitizeSchoolSettings({
    weeklyPlanStatuses: [
      ...confirmed.map((status, i) => ({ id: `c${i}`, status })),
      ...sent.map((status, i) => ({ id: `s${i}`, status })),
      ...issue.map((status, i) => ({ id: `i${i}`, status })),
    ],
    stageReports: sent.map((status, i) => ({ id: `r${i}`, status })),
    staffAttendanceRecords: excused.map((absenceStatus, i) => ({
      id: `a${i}`, type: late[i % late.length],
      absenceScope: full[i % full.length],
      absenceStatus,
    })),
    actionPlans: [
      ...done.map((status, i) => ({ id: `d${i}`, status })),
      { id: 'd9', status: 'قيد المتابعة' },
    ],
  });
  assert.deepEqual(ss.weeklyPlanStatuses.map((w: any) => w.status),
    [...confirmed.map(() => 'confirmed'),
      ...sent.map(() => 'sent'), ...issue.map(() => 'issue')]);
  assert.deepEqual(ss.stageReports.map((r: any) => r.status),
    sent.map(() => 'sent'));
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.type),
    excused.map(() => 'late_arrival'));
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.absenceScope),
    excused.map(() => 'full_day'));
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.absenceStatus),
    excused.map(() => 'excused'));
  assert.deepEqual(ss.actionPlans.map((p: any) => p.status),
    [...done.map(() => 'RESOLVED'), 'ACTIVE']);
  const notes: any = validateAndSanitizeBackupPayload({
    version: 2,
    data: {
      schoolNotes: noteStudent.map((type, i) => ({
        id: `n${i}`, type, text: 'x',
      })),
    },
  });
  assert.deepEqual(notes.data.schoolNotes.map((n: any) => n.type),
    noteStudent.map(() => 'student'));
}

// 5) Settings search against the REAL SettingsView keyword
//    strings: رسائل الواجب, واجب الأهل, إرسال الواجب
//    للأهل, إشعار الغياب, رقم الأب, هاتف ولي الأمر,
//    أرقام الأمهات, إعادة ضبط البرنامج, آخر إصدار,
//    جهاز آخر never matched.
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const msg = 'messages whatsapp templates parent homework attendance zapfast external app desktop رسائل قوالب واتساب أولياء أمور زاب فاست كمبيوتر';
  const contacts = 'contacts google android unify klasse phone mom جهات اتصال أرقام هواتف توحيد';
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const about = 'about version build wizard developer update حول التطبيق إصدار نسخة مطور معالج';
  const backup = 'backup restore export import data health cleanup reset delete نسخ احتياطي استعادة بيانات حذف تنظيف';
  const sync = 'sync devices pairing peer linked ربط أجهزة مزامنة';
  const cases: Array<[string, string]> = [
    [msg, 'رسائل الواجب'],
    [msg, 'واجب الأهل'],
    [msg, 'إرسال الواجب للأهل'],
    [notif, 'إشعار الغياب'],
    [contacts, 'رقم الأب'],
    [contacts, 'هاتف ولي الأمر'],
    [contacts, 'أرقام الأمهات'],
    [backup, 'إعادة ضبط البرنامج'],
    [about, 'آخر إصدار'],
    [sync, 'جهاز آخر'],
  ];
  for (const [kw, q] of cases)
    assert.ok(matchesSettingsSearch(item(kw) as any, q), `${q} -> ${kw}`);
  assert.ok(!matchesSettingsSearch(item(backup) as any, 'رسائل الواجب'));
}

// 6) CSV: Malayalam combining marks (U+0D01–0D03,
//    U+0D3B–0D3C, U+0D3E–0D44, U+0D46–0D48, U+0D4A–0D4D,
//    U+0D57, U+0D62–0D63) split the row unquoted into a
//    fresh formula cell / hid a leading formula starter.
//    ICS: Thai unassigned codepoints (U+0E00, U+0E3B–0E3E,
//    U+0E5C–0E7F) survived as blank spoofing.
{
  const cps = [
    0x0D01, 0x0D02, 0x0D03, 0x0D3B, 0x0D3C,
    ...Array.from({ length: 7 }, (_, i) => 0x0D3E + i),
    0x0D46, 0x0D47, 0x0D48,
    0x0D4A, 0x0D4B, 0x0D4C, 0x0D4D,
    0x0D57, 0x0D62, 0x0D63,
  ];
  for (const cp of cps) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  const ics = [
    0x0E00,
    ...Array.from({ length: 4 }, (_, i) => 0x0E3B + i),
    ...Array.from({ length: 0x24 }, (_, i) => 0x0E5C + i),
  ];
  for (const cp of ics)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: animal/object symbols typed plain
//    (🦎 lizard, 🦖 dinosaur, 🦑 squid, 🦐 shrimp,
//    🐠 fish, 🐞 ladybug, 🐜 ant, 🕷 spider,
//    🦂 scorpion, 🌮 taco, 💧 water) read as wrong
//    password. (💧 was droplet-only; water must open too.)
{
  const words: Array<[string, string]> = [
    ['🦎', 'lizard'], ['🦖', 'dinosaur'], ['🦑', 'squid'],
    ['🦐', 'shrimp'], ['🐠', 'fish'], ['🐞', 'ladybug'],
    ['🐜', 'ant'], ['🕷️', 'spider'], ['🦂', 'scorpion'],
    ['🌮', 'taco'], ['💧', 'water'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: underscore/plus (and DMY
//    slash) before the time (2025-12-21 _22:30 / +22:30,
//    21.12.2025 _22:30 / +22:30 / /22:30 read midnight)
//    and day-parts early evening/late afternoon/dusk/
//    sunset/العشاء fell back to "now", midday/at midday
//    and dawn/sunrise/الشروق likewise. Impossible forms
//    must still fall back.
{
  const fb = 12345;
  const sunday2230 = new Date(2025, 11, 21, 22, 30).getTime();
  for (const s of ['2025-12-21 _22:30', '2025-12-21 +22:30',
    '21.12.2025 _22:30', '21.12.2025 +22:30',
    '21.12.2025 /22:30',
    '2025-12-21 10:30 early evening',
    '2025-12-21 10:30 late afternoon',
    '2025-12-21 10:30 dusk',
    '2025-12-21 10:30 sunset',
    '2025-12-21 10:30 العشاء',
    '21.12.2025 10:30 early evening'])
    assert.equal(parseUpdatedAt(s, fb), sunday2230, s);
  for (const s of ['2025-12-21 10:30 midday',
    '2025-12-21 10:30 at midday',
    '2025-12-21 10:30 dawn',
    '2025-12-21 10:30 sunrise',
    '2025-12-21 10:30 الشروق',
    '21.12.2025 10:30 midday'])
    assert.equal(parseUpdatedAt(s, fb),
      new Date(2025, 11, 21, 10, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 12:30 midday', fb),
    new Date(2025, 11, 21, 12, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 12:30 dawn', fb),
    new Date(2025, 11, 21, 0, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 _25:30', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 +25:30', fb), fb);
  assert.equal(parseUpdatedAt('21.12.2025 /25:30', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 early evening', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 midday', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 dawn', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round65SettingsMcp20261221: all checks passed');
