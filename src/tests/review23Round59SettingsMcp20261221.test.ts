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

/** Review23 ROUND59 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round59SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: withdrawn/سحب ملفه/نقل من
//    المدرسة/تم فصله/انقطع عن الدراسة/record/account/
//    profile/data deleted/struck off roll/شطب من السجلات/
//    enrollment terminated/registration cancelled/Akte/
//    Daten/Konto/Profil gelöscht restored live; garden/
//    secondment/scientific/mission/spousal/convalescence/
//    health/burnout leave + إجازة ندب/إعارة/تقاعد/نقاهة/
//    صحية/نفسية + Kur/Reha restored active; leave
//    flags+stamps likewise; أيوه صح/نعم حاضر/تمام ماشي/
//    ja bitte/genau richtig boolish live. Mirrored in hod.
{
  const deleted = ['withdrawn from school', 'سحب ملفه',
    'سحب ملف الطالب', 'نقل من المدرسة',
    'غادر المدرسة نهائيا', 'تم فصله', 'انقطع عن الدراسة',
    'dauerhaft abgemeldet', 'record deleted',
    'account deleted', 'profile deleted', 'data deleted',
    'removed permanently', 'struck off roll',
    'off the roll', 'شطب من السجلات', 'حذف من السجلات',
    'تم استبعاده', 'تم شطبه', 'محذوف نهائيا من المدرسة',
    'enrollment terminated', 'terminated enrollment',
    'registration cancelled', 'registration canceled',
    'cancelled registration', 'deregistration complete',
    'withdrawal complete', 'left the school permanently',
    'school leaving final', 'akte gelöscht',
    'daten gelöscht', 'konto gelöscht', 'profil gelöscht'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['إجازة استثنائية بدون مرتب',
    'إجازة خاصة بدون مرتب', 'إجازة بدون أجر', 'بدون أجر',
    'إجازة نصف مرتب', 'نصف مرتب', 'إجازة تقاعد',
    'pre-retirement leave', 'garden leave',
    'إجازة تفرغ علمي', 'scientific leave',
    'إجازة مهمة علمية', 'mission leave', 'إجازة ندب',
    'secondment', 'abordnung', 'abgeordnet', 'إجازة إعارة',
    'on secondment', 'إجازة مرافقة زوج', 'spousal leave',
    'إجازة مرافقة زوجة', 'إجازة سفر للعلاج',
    'treatment abroad leave', 'إجازة علاج بالخارج', 'kur',
    'in kur', 'reha', 'in reha', 'rehabilitation leave',
    'إجازة تأهيل', 'إجازة نقاهة', 'convalescence leave',
    'إجازة استشفاء', 'إجازة راحة طبية',
    'medical rest leave', 'إجازة صحية', 'health leave',
    'إجازة نفسية', 'mental health leave', 'إجازة إجهاد',
    'burnout leave', 'إجازة إرهاق'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const f of ['isOnGardenLeave', 'gardenLeave',
    'isOnSecondment', 'secondment', 'isOnPartialRetirement',
    'isOnConvalescenceLeave', 'convalescenceLeave',
    'isOnHealthLeave', 'healthLeave',
    'isOnMentalHealthLeave', 'mentalHealthLeave',
    'isOnBurnoutLeave', 'burnoutLeave',
    'isOnScientificLeave', 'scientificLeave',
    'isOnMissionLeave', 'missionLeave', 'isOnSpousalLeave',
    'spousalLeave', 'isOnRehabilitationLeave',
    'rehabilitationLeave', 'onGardenLeave', 'onSecondment'])
    assert.equal(normalizeArchivedState({ [f]: true }).archived, true, f);
  for (const f of ['gardenLeaveAt', 'secondmentAt',
    'convalescenceLeaveAt', 'healthLeaveAt',
    'mentalHealthLeaveAt', 'burnoutLeaveAt',
    'scientificLeaveAt', 'missionLeaveAt', 'spousalLeaveAt',
    'rehabilitationLeaveAt'])
    assert.equal(normalizeArchivedState({ [f]: '2026-12-01' }).archived, true, f);
  for (const v of ['أيوه صح', 'صح أيوه', 'أيوه ماشي',
    'أيوه حاضر تمام', 'أيوه تمام حاضر', 'نعم حاضر',
    'نعم تمام', 'نعم أكيد', 'نعم طبعا', 'تمام نعم',
    'حاضر نعم', 'أكيد نعم', 'طبعا نعم', 'ماشي نعم',
    'حاضر أكيد', 'حاضر طبعا', 'حاضر ماشي', 'تمام ماشي',
    'ماشي تمام', 'طبعا ماشي', 'تمام طبعا أكيد', 'ja bitte',
    'ja gern', 'ja gerne', 'ja danke', 'doch bitte',
    'klar bitte', 'sicher bitte', 'genau richtig',
    'richtig genau', 'stimmt genau', 'genau stimmt']) {
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
    assert.equal(isHodRecordDeleted({ deleted: v }), true, `hod ${v}`);
  }
  assert.equal(normalizeArchivedState({ deleted: 'لا لا لا' }).deleted, false);
  assert.equal(normalizeArchivedState({ isOnGardenLeave: false }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'withdrawn from school' },
      { id: 's2', name: 'B', status: 'سحب ملفه' },
      { id: 's3', name: 'C', status: 'garden leave' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
}

// 2) MCP keys: anchored bank accounts (swedbankBank/
//    sebBank/handelsbankenBank/chimeBank/sofiBank/
//    marcusBank/americanExpressBank/amexBank/paypalBank/
//    venmoBank/cashAppBank/zelleBank) and generic
//    savings/checking/current/deposit/loan/mortgage/
//    pension/retirement/ira/isa/tfsa/rrsp/
//    superannuation/provident/salary/payroll/escrow/
//    trust/settlement/clearing/nostro/vostro accounts
//    survived; *Name keys anchored.
{
  const banks = ['swedbankBank', 'sebBank',
    'handelsbankenBank', 'chimeBank', 'sofiBank',
    'marcusBank', 'americanExpressBank', 'amexBank',
    'paypalBank', 'venmoBank', 'cashAppBank', 'zelleBank'];
  const generic = ['savingsAccount', 'checkingAccount',
    'currentAccount', 'depositAccount', 'loanAccount',
    'mortgageAccount', 'pensionAccount',
    'retirementAccount', 'iraAccount', 'isaAccount',
    'tfsaAccount', 'rrspAccount', 'superannuationAccount',
    'providentAccount', 'salaryAccount', 'payrollAccount',
    'escrowAccount', 'trustAccount', 'settlementAccount',
    'clearingAccount', 'nostroAccount', 'vostroAccount'];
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

// 3) MCP free text: flat/car labels (كود/رمز الشقة,
//    كود/رمز العربية, كود السيارة, كود الموتوسيكل,
//    Haustürschlosscode/Wohnungstürcode/Autocode/
//    Motorradcode/Fahrradcode, zahlenschloss/tresor/car/
//    bike/bag code) leaked whole; flight/airline hosts
//    (skyscanner.com/trip/hopper/cheapflights/
//    qatarairways/emirates/lufthansa/ryanair/easyjet/
//    wizzair/turkishairlines/egyptair/aircairo/nileair)
//    leaked scheme-less.
{
  for (const t of ['كود الشقة', 'رمز الشقة', 'كود العربية',
    'رمز العربية', 'كود السيارة', 'كود الموتوسيكل',
    'haustürschlosscode', 'wohnungstürcode', 'autocode',
    'motorradcode', 'fahrradcode', 'zahlenschloss code',
    'tresor code', 'car code', 'bike code', 'bag code'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
      `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('car code is required'),
    'car code is required');
  const hosts = ['skyscanner.com/abdo', 'trip.com/abdo',
    'hopper.com/abdo', 'cheapflights.com/abdo',
    'qatarairways.com/abdo', 'emirates.com/abdo',
    'lufthansa.com/abdo', 'ryanair.com/abdo',
    'easyjet.com/abdo', 'wizzair.com/abdo',
    'turkishairlines.com/abdo', 'egyptair.com/abdo',
    'aircairo.com/abdo', 'nileair.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading + backup
//    sanitizeSchoolSettings / school-note sanitize): weekly
//    الخطة عندي/شفتها/plan arrived/ich habe den Plan/
//    جاتني الخطة reset to not_sent, ارسلت الخطة/اتبعتت
//    الخطة/plan forwarded/plan weitergeleitet likewise,
//    الخطة غلطانة/في غلط في الخطة/plan needs fixing/plan
//    korrigieren/مش كاملة likewise; staff بعد الطابور
//    showed absence; absence والده مات/his father died/
//    Vater gestorben/hospitalized/في عزاء undefined;
//    scope غايب اليوم كله/all day absent/ganzen Tag
//    abwesend undefined; complaint خلص الموضوع/resolved
//    already/problem behoben/الموضوع اتقفل counted
//    pending; action أنجزنا/finished already/work done/
//    خلص الشغل counted active; note alle schueler/für
//    alle Schüler/كل التلاميذ/each student vanished from
//    the student tab.
{
  const confirmed = ['الخطة عندي', 'الخطة وصلت عندي',
    'شفتها', 'رأيتها', 'اطلعت عليها', 'الخطة موجودة عندي',
    'plan arrived', 'plan is here', 'ich habe den plan',
    'تمام وصلت', 'الخطة جاتني', 'جاتني الخطة'];
  for (const s of confirmed)
    assert.equal(normalizeWeeklyPlanStatus(s), 'confirmed', s);
  const sent = ['ارسلت الخطة', 'اتبعتت الخطة',
    'uploaded plan', 'sent plan', 'plan forwarded',
    'forwarded the plan', 'plan weitergeleitet',
    'تم ارسال الخطة'];
  for (const s of sent)
    assert.equal(normalizeWeeklyPlanStatus(s), 'sent', s);
  const issue = ['الخطة غلطانة', 'في غلط في الخطة',
    'في خطأ في الخطة', 'الخطة فيها غلط', 'عايزة تصحيح',
    'عايزة تعديل', 'plan needs fixing',
    'plan needs correction', 'fix the plan',
    'correct the plan', 'plan korrigieren', 'plan ändern',
    'plan überarbeiten', 'الخطة مش كاملة', 'مش كاملة',
    'غير مكتملة', 'الخطة غير مكتملة'];
  for (const s of issue)
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
  const late = ['بعد الطابور', 'جه بعد بداية اليوم'];
  for (const s of late)
    assert.equal(normalizeStaffAttendanceType(s), 'late_arrival', s);
  const excused = ['والده مات', 'والدته ماتت', 'أبوه توفي',
    'أمه توفيت', 'جده مات', 'جدته ماتت', 'أخوه توفي',
    'أخته توفيت', 'زوجته توفيت', 'زوجها توفي', 'ابنه توفي',
    'بنته توفيت', 'his father died', 'her mother died',
    'vater gestorben', 'mutter gestorben',
    'großvater gestorben', 'großmutter gestorben',
    'دخلت المستشفى', 'بالمستشفى', 'hospitalized',
    'hospitalised', 'admitted to hospital',
    'ins krankenhaus', 'erkrankt', 'notfall zu hause',
    'في عزاء'];
  for (const s of excused)
    assert.equal(normalizeAbsenceStatus(s), 'excused', s);
  assert.equal(normalizeAbsenceStatus('بدون عذر'), 'unexcused');
  const fullDay = ['غايب اليوم كله', 'all day absent',
    'whole day absent', 'absent the whole day',
    'ganzen tag abwesend', 'von morgens bis abends',
    'من بداية اليوم لنهايته', 'كاملا اليوم'];
  for (const s of fullDay)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  const resolved = ['خلص الموضوع', 'انتهى الموضوع',
    'اتحلت المشكلة', 'الحل تم', 'resolved already',
    'already resolved', 'problem behoben', 'تسوية الموضوع',
    'الموضوع اتقفل', 'اتقفل الموضوع', 'closed already',
    'already closed'];
  for (const s of resolved)
    assert.equal(isParentComplaintResolved({ status: s }), true, s);
  const done = ['أنجزنا', 'تم الإنجاز', 'finished already',
    'already finished', 'work done', 'خلص الشغل',
    'خلصنا منه'];
  for (const s of done)
    assert.equal(isActionPlanActive({ status: s }), false, s);
  assert.equal(isActionPlanActive({ status: 'قيد المتابعة' }), true);
  const noteStudent = ['alle schueler', 'für alle schüler',
    'لجميع التلاميذ والطلاب', 'students all',
    'each student', 'لكل طالب', 'كل التلاميذ',
    'جميع التلاميذ'];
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
      absenceScope: fullDay[i % fullDay.length],
      absenceStatus,
    })),
    parentComplaints: resolved.map((status, i) => ({ id: `p${i}`, status })),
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
  assert.deepEqual(ss.parentComplaints.map((c: any) => c.status),
    resolved.map(() => 'resolved'));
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
//    strings: إلغاء/تعطيل/تفعيل الإشعارات, تشغيل/إيقاف
//    صوت الإشعارات, تشغيل/إيقاف الوضع الليلي, تفعيل
//    الوضع الداكن, لغة البرنامج, قالب رسالة لأولياء
//    الأمور, إرسال واتساب للأهل, عملة البرنامج, تغيير
//    اسم المعلم, بريد المعلم, تغيير صوت التنبيه, منبه
//    الحصص, لون البرنامج, مظهر البرنامج never matched.
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const backup = 'backup restore export import data health cleanup reset delete نسخ احتياطي استعادة بيانات حذف تنظيف';
  const msg = 'messages whatsapp templates parent homework attendance zapfast external app desktop رسائل قوالب واتساب أولياء أمور زاب فاست كمبيوتر';
  const theme = 'theme appearance color accent dark light amoled tinted language arabic english german ثيم لون مظهر داكن فاتح لغة عربي';
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const profile = 'profile teacher name email schedule hours currency ملف شخصي اسم معلم ساعات عمل عملة';
  const cases: Array<[string, string]> = [
    [notif, 'إلغاء الإشعارات'],
    [notif, 'تعطيل الإشعارات'],
    [notif, 'تفعيل الإشعارات'],
    [notif, 'تشغيل صوت الإشعارات'],
    [notif, 'إيقاف صوت الإشعارات'],
    [theme, 'تشغيل الوضع الليلي'],
    [theme, 'إيقاف الوضع الليلي'],
    [theme, 'تفعيل الوضع الداكن'],
    [theme, 'لغة البرنامج'],
    [msg, 'قالب رسالة لأولياء الأمور'],
    [msg, 'إرسال واتساب للأهل'],
    [profile, 'عملة البرنامج'],
    [profile, 'تغيير اسم المعلم'],
    [profile, 'بريد المعلم'],
    [notif, 'تغيير صوت التنبيه'],
    [notif, 'منبه الحصص'],
    [theme, 'لون البرنامج'],
    [theme, 'تغيير لون البرنامج'],
    [theme, 'مظهر البرنامج'],
  ];
  for (const [kw, q] of cases)
    assert.ok(matchesSettingsSearch(item(kw) as any, q), `${q} -> ${kw}`);
  assert.ok(!matchesSettingsSearch(item(backup) as any, 'إلغاء الإشعارات'));
}

// 6) CSV: Gurmukhi combining marks (U+0A01–0A03, U+0A3C,
//    U+0A3E, U+0A3F, U+0A40–0A42, U+0A47–0A48,
//    U+0A4B–0A4D, U+0A51, U+0A70–0A71, U+0A75) split the
//    row unquoted into a fresh formula cell / hid a
//    leading formula starter. ICS: Gujarati unassigned
//    codepoints (U+0A80, U+0A84, U+0A8E, U+0A92, U+0AA9,
//    U+0AB1, U+0AB4, U+0ABA–0ABB, U+0AC6, U+0ACA,
//    U+0ACE–0ACF, U+0AD1–0ADF, U+0AE4–0AE5, U+0AF2–0AF8)
//    survived as blank spoofing.
{
  const cps = [
    0x0A01, 0x0A02, 0x0A03, 0x0A3C, 0x0A3E, 0x0A3F,
    0x0A40, 0x0A41, 0x0A42, 0x0A47, 0x0A48,
    0x0A4B, 0x0A4C, 0x0A4D, 0x0A51, 0x0A70, 0x0A71, 0x0A75,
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
    0x0A80, 0x0A84, 0x0A8E, 0x0A92, 0x0AA9, 0x0AB1, 0x0AB4,
    0x0ABA, 0x0ABB, 0x0AC6, 0x0ACA, 0x0ACE, 0x0ACF,
    ...Array.from({ length: 15 }, (_, i) => 0x0AD1 + i),
    0x0AE4, 0x0AE5,
    ...Array.from({ length: 7 }, (_, i) => 0x0AF2 + i),
  ];
  for (const cp of ics)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: sound/time symbols typed plain
//    (⌛ hourglass, 🔔 bell, 🔕/🔇 mute, 🔊/🔉/🔈 volume)
//    and ⏰ typed 'alarm' (not 'alarm clock') read as
//    wrong password — no NFKC decomposition reaches them.
{
  const words: Array<[string, string]> = [
    ['⌛', 'hourglass'], ['🔔', 'bell'], ['🔕', 'mute'],
    ['🔇', 'mute'], ['🔊', 'volume'], ['🔉', 'volume'],
    ['🔈', 'volume'], ['⏰', 'alarm'],
    ['⏰', 'alarm clock'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: a T/dash before an h-time
//    (2025_12_21T22h30 / 2025-12-21-22h30), an underscore
//    before a day-part time (2025-12-21_10:30 مساء) and
//    Arabic day-parts ليلا/بالليل/ظهرا/الظهر/عصرا/العصر/
//    بعد الظهر/مغربا/المغرب/عشاء after a numeric date
//    fell back to "now" and a stale copy won merges.
//    Impossible forms must still fall back.
{
  const fb = 12345;
  const sunday2230 = new Date(2025, 11, 21, 22, 30).getTime();
  for (const s of ['2025_12_21T22h30', '2025-12-21-22h30',
    '2025-12-21 10:30 ليلا', '2025-12-21 10:30 بالليل',
    '2025-12-21_10:30 مساء'])
    assert.equal(parseUpdatedAt(s, fb), sunday2230, s);
  assert.equal(parseUpdatedAt('2025-12-21 12:30 ظهرا', fb),
    new Date(2025, 11, 21, 12, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 12:30 الظهر', fb),
    new Date(2025, 11, 21, 12, 30).getTime());
  for (const s of ['2025-12-21 4:30 عصرا',
    '2025-12-21 4:30 العصر', '2025-12-21 4:30 بعد الظهر'])
    assert.equal(parseUpdatedAt(s, fb),
      new Date(2025, 11, 21, 16, 30).getTime(), s);
  for (const s of ['2025-12-21 6:30 مغربا',
    '2025-12-21 6:30 المغرب', '2025-12-21 6:30 عشاء'])
    assert.equal(parseUpdatedAt(s, fb),
      new Date(2025, 11, 21, 18, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025_12_21T25h30', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21-25h30', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 ليلا', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round59SettingsMcp20261221: all checks passed');
