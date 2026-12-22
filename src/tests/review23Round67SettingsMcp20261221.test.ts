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

/** Review23 ROUND67 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round67SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: disenrolled/struck off/record
//    purged/account/membership/subscription/access
//    terminated/deregistered/registration cancelled/
//    withdrawn permanently, تم إنهاء التسجيل/الحساب/
//    العضوية/الاشتراك/العقد/شطب الطالب/قيد الطالب/حذف
//    السجل/الملف/استبعاد الطالب/قطع الصلاحية/إلغاء
//    تسجيل الطالب/التسجيل/سحب الطالب نهائيا, konto
//    gekündigt/schüler ausgeschlossen endgültig restored
//    live; إجازة دراسة/انتقال/تخرج/ميلاد/أعياد/رياضية/
//    graduation/birthday/holiday/sports leave restored
//    active; study/unpaid/graduation/birthday/holiday/
//    religious/sports/care/childcare/medical flags
//    likewise; بالتأكيد طبعا/تمام بالتأكيد boolish live.
//    Mirrored hod.
{
  const deleted = ['student disenrolled permanently',
    'تم إنهاء التسجيل نهائيا',
    'student struck off permanently',
    'تم شطب الطالب نهائيا', 'تم شطب قيد الطالب',
    'record purged permanently', 'تم حذف السجل نهائيا',
    'account terminated permanently',
    'تم إنهاء الحساب نهائيا', 'تم استبعاد الطالب نهائيا',
    'membership terminated permanently',
    'تم إنهاء العضوية نهائيا',
    'subscription terminated permanently',
    'تم إنهاء الاشتراك نهائيا', 'تم إنهاء العقد نهائيا',
    'access terminated permanently',
    'تم قطع الصلاحية نهائيا', 'تم حذف الملف نهائيا',
    'konto gekündigt endgültig',
    'schüler ausgeschlossen endgültig',
    'student deregistered permanently',
    'تم إلغاء تسجيل الطالب نهائيا',
    'registration cancelled permanently',
    'تم إلغاء التسجيل نهائيا',
    'student withdrawn permanently',
    'تم سحب الطالب نهائيا'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['إجازة دراسة', 'إجازة انتقال',
    'إجازة تخرج', 'إجازة ميلاد', 'إجازة أعياد',
    'إجازة رياضية', 'graduation leave', 'birthday leave',
    'holiday leave', 'sports leave'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const f of ['onStudyLeave', 'onUnpaidLeave',
    'onGraduationLeave', 'onBirthdayLeave',
    'onHolidayLeave', 'onReligiousLeave', 'onSportsLeave',
    'onCareLeave', 'onChildcareLeave', 'onMedicalLeave'])
    assert.equal(normalizeArchivedState({ [f]: true }).archived, true, f);
  for (const v of ['بالتأكيد طبعا', 'تمام بالتأكيد']) {
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
    assert.equal(isHodRecordDeleted({ deleted: v }), true, `hod ${v}`);
  }
  // neighbors: R66 still holds, negatives stay live/active
  assert.equal(normalizeArchivedState({ status: 'student banned permanently' }).deleted, true);
  assert.equal(normalizeArchivedState({ deleted: 'لا لا لا' }).deleted, false);
  assert.equal(normalizeArchivedState({ onStudyLeave: false }).archived, false);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'student disenrolled permanently' },
      { id: 's2', name: 'B', status: 'تم شطب الطالب نهائيا' },
      { id: 's3', name: 'C', status: 'graduation leave' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
}

// 2) MCP keys: anchored bank accounts (mtBank/step) and
//    generic accounting accounts (wages/utilities/taxes/
//    expenses/purchases/asset/assets/liability/overtime/
//    training/travel/transport/food/clothing) survived;
//    *Name anchored.
{
  const banks = ['mtBank', 'step'];
  const generic = ['wagesAccount', 'utilitiesAccount',
    'taxesAccount', 'expensesAccount', 'purchasesAccount',
    'assetAccount', 'assetsAccount', 'liabilityAccount',
    'overtimeAccount', 'trainingAccount', 'travelAccount',
    'transportAccount', 'foodAccount', 'clothingAccount'];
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
  assert.equal(out.name, 'keep');
}

// 3) MCP free text: clinic/hospital/pharmacy/school/
//    university/theater/restaurant/cafe/airport/station/
//    mall/shop/store/market/bakery/salon/barber code and
//    كود المستشفى/العيادة/الصيدلية/المدرسة/الجامعة/
//    المتحف/السينما/المطعم/الكافيه/المطار/المحطة/المول/
//    المحل/السوق/المخبز/الصالون/الحلاق labels leaked
//    whole; grocery/retail hosts (kmart/familydollar/
//    wegmans/giant/stopandshop/shaws/acme/foodlion/
//    winndixie/hyvee/schnucks/jewelosco/vons/albertsons/
//    ralphs/smiths/frys/qfc/fredmeyer/kingsoopers)
//    leaked scheme-less.
{
  for (const t of ['clinic code', 'hospital code',
    'pharmacy code', 'school code', 'university code',
    'theater code', 'restaurant code', 'cafe code',
    'airport code', 'station code', 'mall code',
    'shop code', 'store code', 'market code',
    'bakery code', 'salon code', 'barber code',
    'كود المستشفى', 'كود العيادة', 'كود الصيدلية',
    'كود المدرسة', 'كود الجامعة', 'كود المتحف',
    'كود السينما', 'كود المطعم', 'كود الكافيه',
    'كود المطار', 'كود المحطة', 'كود المول',
    'كود المحل', 'كود السوق', 'كود المخبز',
    'كود الصالون', 'كود الحلاق'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
      `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('clinic code is required'),
    'clinic code is required');
  assert.equal(redactLinks('garden code: 1234').includes('1234'), false);
  const hosts = ['kmart', 'familydollar', 'wegmans',
    'giant', 'stopandshop', 'shaws', 'acme', 'foodlion',
    'winndixie', 'hyvee', 'schnucks', 'jewelosco', 'vons',
    'albertsons', 'ralphs', 'smiths', 'frys', 'qfc',
    'fredmeyer', 'kingsoopers']
    .map((h) => `${h}.com/abdo`);
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading + backup
//    sanitizeSchoolSettings / school-note sanitize): weekly
//    وصلت عندنا/لينا/جت/جات لنا/عندنا دلوقتي/معانا
//    الخطة/الخطة معانا reset to not_sent, أرسل/ارسل
//    الخطة likewise, أخطاء/غلطات/errors/mistakes/fehler/
//    viele Fehler/lots/many mistakes/فيها غلط/فيه خطأ/
//    خطأ واحد/غلطة/fehler drin sind/error/mistake in
//    plan likewise; staff late 10 minutes/تأخر عشر
//    دقائق/تأخير بسيط/tardiness/delayed arrival/ten
//    minutes late/zehn Minuten zu spät showed absence;
//    absence سعال/احتقان/التهاب/التهاب الحلق/غثيان/
//    إرهاق/تعب شديد/nausea/exhaustion/fatigue/
//    halsschmerzen/ohrenschmerzen/übelkeit/müdigkeit
//    undefined; scope يوم واحد/يومين/ثلاثة أيام/
//    أسبوعين/شهر كامل/two/three days/two weeks/zwei/
//    drei Tage/zwei Wochen undefined; action plan
//    انتهينا/أكملنا الخطة/plan is done/complete/finished/
//    plan ist fertig/wurde abgeschlossen counted active;
//    note للتلميذ/für den Schüler/for student(s)/pupil/
//    kindbezogen/للولد/للبنت/للأولاد/للبنات/für den
//    Jungen/das Mädchen/for boy/girl(s)/jungen-/
//    mädchenbezogene vanished from the student tab.
{
  const confirmed = ['وصلت عندنا', 'وصلت لينا', 'جت لنا',
    'جات لنا', 'عندنا دلوقتي', 'معانا الخطة', 'الخطة معانا'];
  for (const s of confirmed)
    assert.equal(normalizeWeeklyPlanStatus(s), 'confirmed', s);
  const sent = ['أرسل الخطة', 'ارسل الخطة'];
  for (const s of sent)
    assert.equal(normalizeWeeklyPlanStatus(s), 'sent', s);
  const issue = ['أخطاء', 'غلطات', 'errors', 'mistakes',
    'fehler', 'viele fehler', 'lots of mistakes',
    'many mistakes', 'فيها غلط', 'فيه خطأ', 'خطأ واحد',
    'غلطة', 'fehler drin sind', 'error in plan',
    'mistake in plan'];
  for (const s of issue)
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
  const late = ['late 10 minutes', '10 minutes late',
    'تأخر عشر دقائق', 'متأخر عشر دقائق', 'تأخير بسيط',
    'tardiness', 'delayed arrival', 'late by ten minutes',
    'ten minutes late', 'تأخر 10 دقائق',
    'متأخر 10 دقائق', '10 دقائق تأخير',
    'verspätet um zehn minuten', 'zehn minuten zu spät',
    'delayed by 10 minutes'];
  for (const s of late)
    assert.equal(normalizeStaffAttendanceType(s), 'late_arrival', s);
  const excused = ['سعال', 'احتقان', 'التهاب',
    'التهاب الحلق', 'غثيان', 'إرهاق', 'تعب شديد',
    'nausea', 'exhaustion', 'fatigue', 'halsschmerzen',
    'ohrenschmerzen', 'übelkeit', 'müdigkeit'];
  for (const s of excused)
    assert.equal(normalizeAbsenceStatus(s), 'excused', s);
  assert.equal(normalizeAbsenceStatus('بدون عذر'), 'unexcused');
  const full = ['يوم واحد', 'يومين', 'ثلاثة أيام',
    'أسبوعين', 'شهر كامل', 'two days', 'three days',
    'two weeks', 'zwei tage', 'drei tage', 'zwei wochen'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  const done = ['انتهينا من الخطة', 'أكملنا الخطة',
    'plan is done', 'plan is complete',
    'plan is finished', 'plan ist fertig',
    'die plan ist fertig', 'plan wurde abgeschlossen'];
  for (const s of done)
    assert.equal(isActionPlanActive({ status: s }), false, s);
  assert.equal(isActionPlanActive({ status: 'قيد المتابعة' }), true);
  const noteStudent = ['للتلميذ', 'für den schüler',
    'for student', 'for students', 'for pupil',
    'kindbezogen', 'للولد', 'للبنت', 'للأولاد', 'للبنات',
    'für den jungen', 'für das mädchen', 'for boy',
    'for girl', 'for boys', 'for girls',
    'jungenbezogene', 'mädchenbezogene'];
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
//    strings: رسالة واجب, تنبيه الحضور, إشعارات الحصص,
//    جهات الأولياء, فلوس الحصص, اللون الأساسي, حضور/
//    انصراف المعلمين, فترات المدرسة, عملة الدفع never
//    matched.
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const msg = 'messages whatsapp templates parent homework attendance zapfast external app desktop رسائل قوالب واتساب أولياء أمور زاب فاست كمبيوتر';
  const contacts = 'contacts google android unify klasse phone mom جهات اتصال أرقام هواتف توحيد';
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const theme = 'theme appearance color accent dark light amoled tinted language arabic english german ثيم لون مظهر داكن فاتح لغة عربي';
  const school = 'school hod periods arrival departure schedule مدرسة قسم حصص حضور انصراف جدول';
  const profile = 'profile teacher name email schedule hours currency ملف شخصي اسم معلم ساعات عمل عملة';
  const cases: Array<[string, string]> = [
    [msg, 'رسالة واجب'],
    [msg, 'تنبيه الحضور'],
    [notif, 'إشعارات الحصص'],
    [contacts, 'جهات الأولياء'],
    [payment, 'فلوس الحصص'],
    [theme, 'اللون الأساسي'],
    [school, 'حضور المعلمين'],
    [school, 'انصراف المعلمين'],
    [school, 'فترات المدرسة'],
    [profile, 'عملة الدفع'],
  ];
  for (const [kw, q] of cases)
    assert.ok(matchesSettingsSearch(item(kw) as any, q), `${q} -> ${kw}`);
  assert.ok(!matchesSettingsSearch(item(notif) as any, 'فلوس الحصص'));
}

// 6) CSV: Lao combining marks (U+0EB1, U+0EB4–0EBC,
//    U+0EC8–0ECE) split the row unquoted into a fresh
//    formula cell / hid a leading formula starter.
//    ICS: Tibetan unassigned codepoints (U+0F48,
//    U+0F6D–0F70, U+0F98, U+0FBD, U+0FCD, U+0FDB–0FFF)
//    survived as blank spoofing.
{
  const cps = [
    0x0EB1,
    ...Array.from({ length: 9 }, (_, i) => 0x0EB4 + i),
    ...Array.from({ length: 7 }, (_, i) => 0x0EC8 + i),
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
    0x0F48,
    ...Array.from({ length: 4 }, (_, i) => 0x0F6D + i),
    0x0F98, 0x0FBD, 0x0FCD,
    ...Array.from({ length: 0x25 }, (_, i) => 0x0FDB + i),
  ];
  for (const cp of ics)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: animal/object symbols typed plain
//    (🐤 chick, 🐌 snail, 🌷 tulip, 🌼 daisy,
//    🪼 jellyfish, 🪸 coral, 🦤 dodo, 🪿 goose,
//    🐀 rat, 🪱 worm, 🐚 shell, 🌰 chestnut)
//    read as wrong password.
{
  const words: Array<[string, string]> = [
    ['🐤', 'chick'], ['🐌', 'snail'], ['🌷', 'tulip'],
    ['🌼', 'daisy'], ['🪼', 'jellyfish'], ['🪸', 'coral'],
    ['🦤', 'dodo'], ['🪿', 'goose'], ['🐀', 'rat'],
    ['🪱', 'worm'], ['🐚', 'shell'], ['🌰', 'chestnut'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: comma before the time
//    (21.12.2025 ,22:30 read midnight) and day-parts
//    المساء/الليل/وقت العصر/وقت العشاء/وقت المساء/
//    وقت الليل/mid afternoon/spätnachmittags fell back
//    to "now", الصباح/وقت الصباح/mid morning/
//    spätmorgens likewise. Impossible forms must still
//    fall back.
{
  const fb = 12345;
  const sunday2230 = new Date(2025, 11, 21, 22, 30).getTime();
  for (const s of ['21.12.2025 ,22:30',
    '2025-12-21 10:30 المساء',
    '2025-12-21 10:30 وقت العصر',
    '2025-12-21 10:30 وقت العشاء',
    '2025-12-21 10:30 وقت المساء',
    '2025-12-21 10:30 mid afternoon',
    '2025-12-21 10:30 spätnachmittags',
    '21.12.2025 10:30 المساء'])
    assert.equal(parseUpdatedAt(s, fb), sunday2230, s);
  for (const s of ['2025-12-21 10:30 الصباح',
    '2025-12-21 10:30 وقت الصباح',
    '2025-12-21 10:30 mid morning',
    '2025-12-21 10:30 spätmorgens',
    '21.12.2025 10:30 الصباح'])
    assert.equal(parseUpdatedAt(s, fb),
      new Date(2025, 11, 21, 10, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 12:30 الليل', fb),
    new Date(2025, 11, 21, 0, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 12:30 وقت الليل', fb),
    new Date(2025, 11, 21, 0, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 10:30 الليل', fb),
    sunday2230);
  assert.equal(parseUpdatedAt('21.12.2025 ,25:30', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 المساء', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 الصباح', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 mid afternoon', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round67SettingsMcp20261221: all checks passed');
