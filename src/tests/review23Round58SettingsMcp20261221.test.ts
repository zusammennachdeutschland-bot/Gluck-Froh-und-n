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

/** Review23 ROUND58 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round58SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: register/قيد spellings (struck off
//    the register/removed from the register/off the school
//    register/شطب من كشوف المدرسة/حذف من كشوف الطلاب/
//    استبعاد نهائي من المدرسة/منتهية قيده/انتهى قيده
//    بالمدرسة/ألغي قيده/إلغاء قيد الطالب/قيد ملغي/vom
//    Schulbesuch ausgeschlossen/aus der Klasse entfernt/
//    Schülerakte gelöscht/permanently deregistered/
//    deregistered permanently/record wiped/file purged/no
//    longer enrolled/not enrolled anymore/enrollment
//    cancelled permanently) restored live; exceptional/
//    special/breastfeeding/nursing leave + إجازة استثنائية/
//    خاصة/رضاعة/مرافقة مريض + مرافقة مريض/عارضة/اعتيادية
//    + Krankschreibung/krankgeschrieben/leave of absence
//    restored active; leave flags+stamps likewise; أيوه
//    doubled/with حاضر/تمام/نعم/أكيد/طبعا/ماشي boolish live.
//    Mirrored in hod.
{
  const deleted = ['struck off the register',
    'removed from the register', 'off the school register',
    'شطب من كشوف المدرسة', 'حذف من كشوف الطلاب',
    'استبعاد نهائي من المدرسة', 'منتهية قيده',
    'انتهى قيده بالمدرسة', 'ألغي قيده', 'إلغاء قيد الطالب',
    'قيد ملغي', 'vom Schulbesuch ausgeschlossen',
    'aus der Klasse entfernt', 'Schülerakte gelöscht',
    'permanently deregistered', 'deregistered permanently',
    'record wiped', 'file purged', 'no longer enrolled',
    'not enrolled anymore', 'enrollment cancelled permanently'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['إجازة استثنائية', 'إجازة خاصة',
    'Krankschreibung', 'krankgeschrieben', 'إجازة رضاعة',
    'إجازة مرافقة مريض', 'مرافقة مريض', 'عارضة', 'اعتيادية',
    'exceptional leave', 'special leave',
    'breastfeeding leave', 'nursing leave',
    'leave of absence'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const f of ['isOnMaternityLeave', 'isOnMarriageLeave',
    'marriageLeave', 'isOnExceptionalLeave',
    'exceptionalLeave', 'isOnSpecialLeave', 'specialLeave',
    'leaveOfAbsence', 'onLeaveOfAbsence',
    'isOnLeaveOfAbsence', 'sabbatical',
    'breastfeedingLeave', 'isOnBreastfeedingLeave',
    'nursingLeave', 'isOnNursingLeave', 'casualLeave',
    'isOnCasualLeave'])
    assert.equal(normalizeArchivedState({ [f]: true }).archived, true, f);
  for (const f of ['marriageLeaveAt', 'exceptionalLeaveAt',
    'specialLeaveAt', 'leaveOfAbsenceAt',
    'breastfeedingLeaveAt', 'nursingLeaveAt',
    'casualLeaveAt'])
    assert.equal(normalizeArchivedState({ [f]: '2026-12-01' }).archived, true, f);
  for (const v of ['أيوه أيوه', 'أيوه حاضر', 'تمام أيوه',
    'أيوه تمام', 'حاضر أيوه', 'نعم أيوه', 'أيوه نعم',
    'أكيد أيوه', 'طبعا أيوه', 'ماشي أيوه']) {
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
    assert.equal(isHodRecordDeleted({ deleted: v }), true, `hod ${v}`);
  }
  assert.equal(normalizeArchivedState({ deleted: 'لا لا لا' }).deleted, false);
  assert.equal(normalizeArchivedState({ isOnSpecialLeave: false }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'struck off the register' },
      { id: 's2', name: 'B', status: 'قيد ملغي' },
      { id: 's3', name: 'C', status: 'إجازة استثنائية' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
}

// 2) MCP keys: anchored bank/broker accounts
//    (commerzbankBank/postbankBank/volksbankBank/
//    oberbankBank/etoroBank/plus500Bank/saxoBank/
//    degiroBank/interactiveBrokersBank/charlesSchwabBank/
//    fidelityBank/vanguardBank/robinhoodBank/webullBank/
//    tastytradeBank/ameritradeBank/etradeBank/merrillBank/
//    morganStanleyBank/goldmanSachsBank/jpmorganBank/
//    citibankBank/wellsFargoBank/bankOfAmericaBank/
//    capitalOneBank/allyBank/discoverBank/usBank/pncBank/
//    truistBank/fifthThirdBank/regionsBank/keyBank/
//    citizensBank) and generic broker/trading/depot/
//    custody/margin/futures/options/crypto/wallet accounts
//    + broker/brokerage/trading ids + depot number
//    survived; *Name keys anchored.
{
  const banks = ['commerzbankBank', 'postbankBank',
    'volksbankBank', 'oberbankBank', 'etoroBank',
    'plus500Bank', 'saxoBank', 'degiroBank',
    'interactiveBrokersBank', 'charlesSchwabBank',
    'fidelityBank', 'vanguardBank', 'robinhoodBank',
    'webullBank', 'tastytradeBank', 'ameritradeBank',
    'etradeBank', 'merrillBank', 'morganStanleyBank',
    'goldmanSachsBank', 'jpmorganBank', 'citibankBank',
    'wellsFargoBank', 'bankOfAmericaBank', 'capitalOneBank',
    'allyBank', 'discoverBank', 'usBank', 'pncBank',
    'truistBank', 'fifthThirdBank', 'regionsBank', 'keyBank',
    'citizensBank'];
  const generic = ['brokerAccount', 'brokerageAccount',
    'tradingAccount', 'investmentAccount',
    'securitiesAccount', 'depotAccount', 'custodyAccount',
    'marginAccount', 'futuresAccount', 'optionsAccount',
    'cryptoAccount', 'walletAccount', 'brokerId',
    'brokerageId', 'tradingId', 'depotNumber'];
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

// 3) MCP free text: gate/drawer/bag labels (كود/رمز بوابة,
//    كود/رمز الدرج, كود/رمز الشنطة, كود الشنط,
//    Fahrradschlosscode/Zahlenschlosscode/Taschencode/
//    Rucksackcode/Werkzeugcode, koffer/taschen code) leaked
//    whole; travel/ride hosts (vrbo/flixbus/trainline/omio/
//    rome2rio/waze/uber/lyft/bolt/grab/gojek/careem/swvl/
//    blablacar/getyourguide/viator/klook/tiqets/headout/
//    musement/civitatis/tui/thomascook/alltours) leaked
//    scheme-less.
{
  for (const t of ['كود بوابة', 'رمز بوابة', 'كود الدرج',
    'رمز الدرج', 'كود الشنطة', 'رمز الشنطة', 'كود الشنط',
    'Fahrradschlosscode', 'Zahlenschlosscode',
    'taschencode', 'rucksackcode', 'werkzeugcode',
    'koffer code', 'taschen code'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
      `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('koffer code is required'),
    'koffer code is required');
  const hosts = ['vrbo.com/abdo', 'flixbus.com/abdo',
    'trainline.com/abdo', 'omio.com/abdo',
    'rome2rio.com/abdo', 'waze.com/abdo', 'uber.com/abdo',
    'lyft.com/abdo', 'bolt.eu/abdo', 'grab.com/abdo',
    'gojek.com/abdo', 'careem.com/abdo', 'swvl.com/abdo',
    'blablacar.com/abdo', 'getyourguide.com/abdo',
    'viator.com/abdo', 'klook.com/abdo', 'tiqets.com/abdo',
    'headout.com/abdo', 'musement.com/abdo',
    'civitatis.com/abdo', 'tui.com/abdo',
    'thomascook.com/abdo', 'alltours.de/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading + backup
//    sanitizeSchoolSettings / school-note sanitize): weekly
//    الخطة وصلتني/شفت الخطة/رأيت الخطة/اطلعت على الخطة/
//    الخطة قدامي/I have the plan/plan is with me/Plan liegt
//    vor/Plan gesehen/habe den Plan gesehen/الخطة بقت
//    عندي/تمام الخطة وصلت reset to not_sent, الخطة اتبعتت
//    لحضرتك/plan sent to you/I sent the plan/Plan
//    geschickt/habe den Plan geschickt/uploaded the plan
//    likewise, الخطة ناقصة/ناقصها حاجة/فيها أخطاء/محتاجة
//    تصحيح/plan has errors/plan is incomplete/incomplete
//    plan/Plan fehlerhaft/Plan unvollständig/صحح الخطة/
//    عدل الخطة/الخطة غلط/wrong plan likewise; staff جه بعد
//    الطابور showed absence; absence والده توفي/والدته
//    توفيت/أبوه مات/أمه ماتت/جده توفي/Vater verstorben/
//    Mutter verstorben/دخل المستشفى/in hospital/im
//    Krankenhaus/sick/Notfall in der Familie undefined;
//    scope اليوم بأكمله/كامل اليوم/full day absent/غايب
//    طول اليوم/من الصبح لآخر اليوم undefined; complaint
//    خلصنا الموضوع/الموضوع خلص/problem solved/Problem
//    gelöst/المشكلة اتحلت counted pending; action انتهينا/
//    نفذنا/done already/already done/completed already/
//    انتهى الشغل counted active; note alle Schülerinnen/
//    لجميع التلاميذ/لكل التلاميذ/طلبة المدرسة vanished
//    from the student tab.
{
  const confirmed = ['الخطة وصلتني', 'شفت الخطة',
    'رأيت الخطة', 'اطلعت على الخطة', 'الخطة قدامي',
    'I have the plan', 'plan is with me', 'Plan liegt vor',
    'Plan gesehen', 'habe den Plan gesehen',
    'الخطة بقت عندي', 'تمام الخطة وصلت'];
  for (const s of confirmed)
    assert.equal(normalizeWeeklyPlanStatus(s), 'confirmed', s);
  const sent = ['الخطة اتبعتت لحضرتك', 'plan sent to you',
    'I sent the plan', 'Plan geschickt',
    'habe den Plan geschickt', 'uploaded the plan'];
  for (const s of sent)
    assert.equal(normalizeWeeklyPlanStatus(s), 'sent', s);
  const issue = ['الخطة ناقصة', 'ناقصها حاجة', 'فيها أخطاء',
    'محتاجة تصحيح', 'plan has errors',
    'plan is incomplete', 'incomplete plan',
    'Plan fehlerhaft', 'Plan unvollständig', 'صحح الخطة',
    'عدل الخطة', 'الخطة غلط', 'wrong plan'];
  for (const s of issue)
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
  const late = ['جه بعد الطابور'];
  for (const s of late)
    assert.equal(normalizeStaffAttendanceType(s), 'late_arrival', s);
  const excused = ['والده توفي', 'والدته توفيت', 'أبوه مات',
    'أمه ماتت', 'جده توفي', 'Vater verstorben',
    'Mutter verstorben', 'دخل المستشفى', 'in hospital',
    'im Krankenhaus', 'sick', 'Notfall in der Familie'];
  for (const s of excused)
    assert.equal(normalizeAbsenceStatus(s), 'excused', s);
  assert.equal(normalizeAbsenceStatus('بدون عذر'), 'unexcused');
  const fullDay = ['اليوم بأكمله', 'كامل اليوم',
    'full day absent', 'غايب طول اليوم',
    'من الصبح لآخر اليوم'];
  for (const s of fullDay)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  const resolved = ['خلصنا الموضوع', 'الموضوع خلص',
    'problem solved', 'Problem gelöst', 'المشكلة اتحلت'];
  for (const s of resolved)
    assert.equal(isParentComplaintResolved({ status: s }), true, s);
  const done = ['انتهينا', 'نفذنا', 'done already',
    'already done', 'completed already', 'انتهى الشغل'];
  for (const s of done)
    assert.equal(isActionPlanActive({ status: s }), false, s);
  assert.equal(isActionPlanActive({ status: 'قيد المتابعة' }), true);
  const noteStudent = ['alle Schülerinnen', 'لجميع التلاميذ',
    'لكل التلاميذ', 'طلبة المدرسة'];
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
      id: `a${i}`, type: late[0],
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
//    strings: إيقاف/تشغيل الإشعارات, währung ändern, كتم
//    صوت الإشعارات, تفعيل/إلغاء الوضع الليلي, إرسال رسالة
//    للأهل, قالب رسالة للأهل, تغيير العملة المستخدمة,
//    تفعيل/إيقاف التذكير, تغيير لون الثيم, تنزيل نسخة
//    احتياطية, رقم هاتف المعلم, واتساب للأهالي never
//    matched.
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const backup = 'backup restore export import data health cleanup reset delete نسخ احتياطي استعادة بيانات حذف تنظيف';
  const msg = 'messages whatsapp templates parent homework attendance zapfast external app desktop رسائل قوالب واتساب أولياء أمور زاب فاست كمبيوتر';
  const theme = 'theme appearance color accent dark light amoled tinted language arabic english german ثيم لون مظهر داكن فاتح لغة عربي';
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const profile = 'profile teacher name email schedule hours currency ملف شخصي اسم معلم ساعات عمل عملة';
  const cases: Array<[string, string]> = [
    [notif, 'إيقاف الإشعارات'],
    [notif, 'تشغيل الإشعارات'],
    [profile, 'währung ändern'],
    [notif, 'كتم صوت الإشعارات'],
    [theme, 'تفعيل الوضع الليلي'],
    [theme, 'إلغاء الوضع الليلي'],
    [msg, 'إرسال رسالة للأهل'],
    [msg, 'قالب رسالة للأهل'],
    [profile, 'تغيير العملة المستخدمة'],
    [notif, 'تفعيل التذكير'],
    [notif, 'إيقاف التذكير'],
    [theme, 'تغيير لون الثيم'],
    [backup, 'تنزيل نسخة احتياطية'],
    [profile, 'رقم هاتف المعلم'],
    [msg, 'واتساب للأهالي'],
  ];
  for (const [kw, q] of cases)
    assert.ok(matchesSettingsSearch(item(kw) as any, q), `${q} -> ${kw}`);
  assert.ok(!matchesSettingsSearch(item(backup) as any, 'إيقاف الإشعارات'));
}

// 6) CSV: Bengali combining marks (U+0981–0983, U+09BC,
//    U+09BE, U+09BF–09C4, U+09C7–09C8, U+09CB–09CD,
//    U+09D7, U+09E2–09E3, U+09FE) split the row unquoted
//    into a fresh formula cell / hid a leading formula
//    starter. ICS: Gurmukhi unassigned codepoints
//    (U+0A04, U+0A0B–0A0E, U+0A11–0A12, U+0A29, U+0A31,
//    U+0A34, U+0A37, U+0A3A–0A3B, U+0A3D, U+0A43–0A46,
//    U+0A49–0A4A, U+0A4E–0A50, U+0A52–0A58, U+0A5D,
//    U+0A5F) survived as blank spoofing.
{
  const cps = [
    0x0981, 0x0982, 0x0983, 0x09BC, 0x09BE,
    ...Array.from({ length: 6 }, (_, i) => 0x09BF + i),
    0x09C7, 0x09C8, 0x09CB, 0x09CC, 0x09CD, 0x09D7,
    0x09E2, 0x09E3, 0x09FE,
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
    0x0A04,
    ...Array.from({ length: 4 }, (_, i) => 0x0A0B + i),
    0x0A11, 0x0A12, 0x0A29, 0x0A31, 0x0A34, 0x0A37,
    0x0A3A, 0x0A3B, 0x0A3D,
    ...Array.from({ length: 4 }, (_, i) => 0x0A43 + i),
    0x0A49, 0x0A4A,
    ...Array.from({ length: 3 }, (_, i) => 0x0A4E + i),
    ...Array.from({ length: 7 }, (_, i) => 0x0A52 + i),
    0x0A5D, 0x0A5F,
  ];
  for (const cp of ics)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: media/transport symbols typed plain
//    (⏪ rewind, ⏩ fast forward, ⏴ reverse, ⏵ play, ⏶ up,
//    ⏷ down, ◀ back, △▽◁▷ triangle, ▼ down, ◄ left, ►
//    right, ↩ back, ↪ forward, ⌚
//    watch, ⏲ timer) read as wrong password — no NFKC
//    decomposition reaches them.
{
  const words: Array<[string, string]> = [
    ['⏪', 'rewind'], ['⏩', 'fast forward'],
    ['⏴', 'reverse'], ['⏵', 'play'], ['⏶', 'up'],
    ['⏷', 'down'], ['◀', 'back'], ['△', 'triangle'],
    ['▽', 'triangle'], ['◁', 'triangle'], ['▷', 'triangle'],
    ['↩', 'back'], ['↪', 'forward'],
    ['▼', 'down'], ['◄', 'left'], ['►', 'right'],
    ['⌚', 'watch'], ['⏲', 'timer'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: an underscore date with an
//    h-time (2025_12_21 22h30 / 2025_12_21_22h30 /
//    21_12_2025_22h30), an underscore before an h-time
//    (2025-12-21_22h30 / 21.12.2025_22h30 /
//    2025.12.21_22h30), a dash before the time
//    (21.12.2025-22:30 / 2025-12-21-22:30 /
//    21/12/2025-22:30 / 2025/12/21-22:30 /
//    21-12-2025-22:30) and an Arabic day-part after a
//    numeric date (2025-12-21 10:30 مساء / 2025/12/21
//    10:30 مساء / 2025-12-21 10:30 صباحا) fell back to
//    "now" and a stale copy won merges. Impossible forms
//    must still fall back.
{
  const fb = 12345;
  const sunday2230 = new Date(2025, 11, 21, 22, 30).getTime();
  for (const s of ['2025_12_21 22h30', '2025_12_21_22h30',
    '21_12_2025_22h30', '2025-12-21_22h30',
    '21.12.2025_22h30', '2025.12.21_22h30',
    '21.12.2025-22:30', '2025-12-21-22:30',
    '21/12/2025-22:30', '2025/12/21-22:30',
    '21-12-2025-22:30', '2025-12-21 10:30 مساء',
    '2025/12/21 10:30 مساء'])
    assert.equal(parseUpdatedAt(s, fb), sunday2230, s);
  assert.equal(parseUpdatedAt('2025-12-21 10:30 صباحا', fb),
    new Date(2025, 11, 21, 10, 30).getTime());
  assert.equal(parseUpdatedAt('2025_12_21 25h30', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21_25h30', fb), fb);
  assert.equal(parseUpdatedAt('21.12.2025-25:30', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 مساء', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round58SettingsMcp20261221: all checks passed');
