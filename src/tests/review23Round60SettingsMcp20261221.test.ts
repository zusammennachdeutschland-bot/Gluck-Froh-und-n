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

/** Review23 ROUND60 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round60SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: removed from enrollment/dropped
//    out/استبعد من المدرسة/حذف حسابه/أغلق حسابه/account
//    closed/profile removed/record erased/data erased/
//    registration terminated/enrollment cancelled/أزيل من
//    السجلات restored live; marriage/wedding/Hochzeits-/
//    Vaterschafts-/umrah/pilgrimage leave + إجازة زفاف
//    restored active; wedding/umrah/pilgrimage flags+stamps
//    likewise; أيوه بالضبط/نعم بالفعل/نعم صحيح/doch
//    natürlich boolish live. Mirrored in hod.
{
  const deleted = ['removed from enrollment', 'dropped out',
    'dropped out of school', 'استبعد من المدرسة',
    'تم استبعاده من المدرسة', 'حذف حسابه', 'أغلق حسابه',
    'حذف ملفه', 'account closed', 'profile removed',
    'record erased', 'data erased', 'account erased',
    'profile erased', 'data removed', 'record removed',
    'registration terminated', 'enrollment cancelled',
    'enrollment canceled', 'أزيل من السجلات',
    'رفع اسمه من السجلات'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['marriage leave', 'wedding leave',
    'hochzeitsurlaub', 'إجازة زفاف', 'vaterschaftsurlaub',
    'umrah leave', 'pilgrimage leave', 'إجازة أداء العمرة'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const f of ['isOnWeddingLeave', 'weddingLeave',
    'isOnUmrahLeave', 'umrahLeave', 'isOnPilgrimageLeave',
    'pilgrimageLeave', 'onWeddingLeave', 'onUmrahLeave'])
    assert.equal(normalizeArchivedState({ [f]: true }).archived, true, f);
  for (const f of ['weddingLeaveAt', 'umrahLeaveAt',
    'pilgrimageLeaveAt'])
    assert.equal(normalizeArchivedState({ [f]: '2026-12-01' }).archived, true, f);
  for (const v of ['أيوه بالضبط', 'بالضبط أيوه', 'نعم بالفعل',
    'أيوه بالفعل', 'نعم بالضبط', 'نعم صحيح', 'صحيح نعم',
    'doch natürlich', 'natürlich doch']) {
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
    assert.equal(isHodRecordDeleted({ deleted: v }), true, `hod ${v}`);
  }
  assert.equal(normalizeArchivedState({ deleted: 'لا لا لا' }).deleted, false);
  assert.equal(normalizeArchivedState({ isOnWeddingLeave: false }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'dropped out' },
      { id: 's2', name: 'B', status: 'حذف حسابه' },
      { id: 's3', name: 'C', status: 'marriage leave' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
}

// 2) MCP keys: anchored bank accounts (ubsBank/chaseBank)
//    and generic merchant/business/joint/student/foreign/
//    offshore/numbered/sweep/money-market/time-deposit/
//    fixed-deposit/recurring-deposit/provident-fund/
//    gratuity/endowment accounts survived; *Name anchored.
{
  const banks = ['ubsBank', 'chaseBank'];
  const generic = ['merchantAccount', 'businessAccount',
    'jointAccount', 'studentAccount', 'foreignAccount',
    'offshoreAccount', 'numberedAccount', 'sweepAccount',
    'moneyMarketAccount', 'timeDepositAccount',
    'fixedDepositAccount', 'recurringDepositAccount',
    'providentFundAccount', 'gratuityAccount',
    'endowmentAccount'];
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

// 3) MCP free text: luggage/bag labels (koffercode/koffer
//    code/gepäckcode/fahrradschlosscode/
//    motorradschlosscode/autoschlüsselcode/كود الشنطة/
//    كود الحقيبة/luggage code/backpack code/rucksackcode)
//    leaked whole; food/shopping hosts (talabat/noon/
//    amazon/aliexpress/shein/temu/deliveroo/ubereats/
//    doordash/grubhub/jumia/namshi/zalando/asos) leaked
//    scheme-less.
{
  for (const t of ['koffercode', 'koffer code', 'gepäckcode',
    'fahrradschlosscode', 'motorradschlosscode',
    'autoschlüsselcode', 'كود الشنطة', 'رمز الشنطة',
    'كود الحقيبة', 'luggage code', 'backpack code',
    'rucksackcode'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
      `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('luggage code is required'),
    'luggage code is required');
  const hosts = ['talabat.com/abdo', 'noon.com/abdo',
    'amazon.com/abdo', 'aliexpress.com/abdo',
    'shein.com/abdo', 'temu.com/abdo',
    'deliveroo.com/abdo', 'ubereats.com/abdo',
    'doordash.com/abdo', 'grubhub.com/abdo',
    'jumia.com/abdo', 'namshi.com/abdo',
    'zalando.com/abdo', 'asos.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading + backup
//    sanitizeSchoolSettings / school-note sanitize): weekly
//    الخطة وصلتنا/استلمنا الخطة/plan is received reset to
//    not_sent, بعثت الخطة/أرفقت الخطة/plan attached
//    likewise, الخطة محتاجة مراجعة/plan incomplete/الخطة
//    فيها أخطاء likewise; staff وصل في الحصة الثانية/
//    تأخر عن المدرسة showed absence; absence في جنازة/
//    accident/unfall undefined; scope نصف يوم/half day/
//    غياب جزئي/some lessons undefined; complaint المشكلة
//    انتهت/complaint is closed counted pending; action
//    اكتمل العمل/work is done counted active; note لكل
//    التلميذات/alle Kinder/كل الأطفال vanished from the
//    student tab.
{
  const confirmed = ['الخطة وصلتنا', 'استلمنا الخطة',
    'plan is received', 'plan wurde erhalten',
    'تم تسلم الخطة', 'تسلمت الخطة'];
  for (const s of confirmed)
    assert.equal(normalizeWeeklyPlanStatus(s), 'confirmed', s);
  const sent = ['بعثت الخطة', 'أرفقت الخطة', 'plan attached',
    'attached the plan', 'تم إرفاق الخطة', 'بعثتها'];
  for (const s of sent)
    assert.equal(normalizeWeeklyPlanStatus(s), 'sent', s);
  const issue = ['الخطة محتاجة مراجعة', 'plan incomplete',
    'الخطة فيها أخطاء', 'محتاجة مراجعة', 'plan needs review',
    'الخطة عايزة مراجعة'];
  for (const s of issue)
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
  const late = ['وصل في الحصة الثانية', 'دخل متأخر الحصة',
    'تأخر عن المدرسة', 'وصل المدرسة متأخر'];
  for (const s of late)
    assert.equal(normalizeStaffAttendanceType(s), 'late_arrival', s);
  const excused = ['في جنازة', 'حضور جنازة', 'accident',
    'unfall', 'حادث طريق', 'road accident', 'عزاء قريب'];
  for (const s of excused)
    assert.equal(normalizeAbsenceStatus(s), 'excused', s);
  assert.equal(normalizeAbsenceStatus('بدون عذر'), 'unexcused');
  const partial = ['نصف يوم', 'half day', 'halber tag',
    'غياب جزئي', 'partial absence', 'حصص معينة',
    'some lessons', 'einige stunden', 'جزء من اليوم',
    'part of the day'];
  for (const s of partial)
    assert.equal(normalizeAbsenceScope(s), 'lesson_based', s);
  const resolved = ['المشكلة انتهت', 'انتهت المشكلة',
    'complaint is closed', 'beschwerde geschlossen'];
  for (const s of resolved)
    assert.equal(isParentComplaintResolved({ status: s }), true, s);
  const done = ['اكتمل العمل', 'العمل اكتمل', 'work is done',
    'تم إكمال العمل', 'أكملنا العمل', 'arbeit fertig'];
  for (const s of done)
    assert.equal(isActionPlanActive({ status: s }), false, s);
  assert.equal(isActionPlanActive({ status: 'قيد المتابعة' }), true);
  const noteStudent = ['لكل التلميذات', 'جميع التلميذات',
    'for each pupil', 'alle kinder', 'كل الأطفال',
    'لجميع الأطفال', 'jeder lernende'];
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
      absenceScope: partial[i % partial.length],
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
    excused.map(() => 'lesson_based'));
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
//    strings: تشغيل التنبيهات, قالب الواجب, رسالة الغياب,
//    رقم الهاتف, تغيير الرقم, إعادة تعيين البرنامج never
//    matched.
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const backup = 'backup restore export import data health cleanup reset delete نسخ احتياطي استعادة بيانات حذف تنظيف';
  const msg = 'messages whatsapp templates parent homework attendance zapfast external app desktop رسائل قوالب واتساب أولياء أمور زاب فاست كمبيوتر';
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const danger = 'danger erase wipe reset delete clear منطقة الخطر مسح حذف إعادة تعيين';
  const contacts = 'contacts google android unify klasse phone mom جهات اتصال أرقام هواتف توحيد';
  const cases: Array<[string, string]> = [
    [notif, 'تشغيل التنبيهات'],
    [msg, 'قالب الواجب'],
    [msg, 'رسالة الغياب'],
    [contacts, 'رقم الهاتف'],
    [contacts, 'تغيير الرقم'],
    [danger, 'إعادة تعيين البرنامج'],
  ];
  for (const [kw, q] of cases)
    assert.ok(matchesSettingsSearch(item(kw) as any, q), `${q} -> ${kw}`);
  assert.ok(!matchesSettingsSearch(item(backup) as any, 'قالب الواجب'));
}

// 6) CSV: Gujarati combining marks (U+0A81–0A83, U+0ABC,
//    U+0ABE, U+0ABF, U+0AC0–0AC5, U+0AC7–0AC9,
//    U+0ACB–0ACD, U+0AE2–0AE3, U+0AFA–0AFF) split the row
//    unquoted into a fresh formula cell / hid a leading
//    formula starter. ICS: Oriya unassigned codepoints
//    (U+0B00, U+0B04, U+0B0D–0B0E, U+0B11–0B12, U+0B29,
//    U+0B31, U+0B34, U+0B3A–0B3B, U+0B45–0B46, U+0B49–0B4A,
//    U+0B4E–0B54, U+0B58–0B5B, U+0B5E, U+0B64–0B65,
//    U+0B78–0B7F) survived as blank spoofing.
{
  const cps = [
    0x0A81, 0x0A82, 0x0A83, 0x0ABC, 0x0ABE, 0x0ABF,
    0x0AC0, 0x0AC1, 0x0AC2, 0x0AC3, 0x0AC4, 0x0AC5,
    0x0AC7, 0x0AC8, 0x0AC9, 0x0ACB, 0x0ACC, 0x0ACD,
    0x0AE2, 0x0AE3, 0x0AFA, 0x0AFB, 0x0AFC, 0x0AFD,
    0x0AFE, 0x0AFF,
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
    0x0B00, 0x0B04, 0x0B0D, 0x0B0E, 0x0B11, 0x0B12, 0x0B29,
    0x0B31, 0x0B34, 0x0B3A, 0x0B3B, 0x0B45, 0x0B46,
    0x0B49, 0x0B4A,
    ...Array.from({ length: 7 }, (_, i) => 0x0B4E + i),
    0x0B58, 0x0B59, 0x0B5A, 0x0B5B, 0x0B5E, 0x0B64, 0x0B65,
    ...Array.from({ length: 8 }, (_, i) => 0x0B78 + i),
  ];
  for (const cp of ics)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: device/object symbols typed plain
//    (🕐 clock, 📱 phone/mobile, 💻 laptop/computer,
//    🔑 key, 🔐/🔒 lock/locked, ⭐ star, 🔥 fire, 💡 bulb,
//    📚 book, 🎓 graduation, 📞 phone, ✉ email, ⚙ settings,
//    🔍 search, 📅 calendar, 💰 money, 🏠 home, 🚗 car)
//    read as wrong password — no NFKC decomposition
//    reaches them.
{
  const words: Array<[string, string]> = [
    ['🕐', 'clock'], ['📱', 'phone'], ['📱', 'mobile'],
    ['💻', 'laptop'], ['💻', 'computer'], ['🔑', 'key'],
    ['🔐', 'lock'], ['🔒', 'lock'], ['🔒', 'locked'],
    ['⭐', 'star'], ['🔥', 'fire'], ['💡', 'bulb'],
    ['📚', 'book'], ['🎓', 'graduation'], ['📞', 'phone'],
    ['✉', 'email'], ['⚙', 'settings'], ['🔍', 'search'],
    ['📅', 'calendar'], ['💰', 'money'], ['🏠', 'home'],
    ['🚗', 'car'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: a dot time (10.30 pm /
//    2025-12-21_22.30 / T22.30 / 22.30 Uhr), an h-time
//    with am/pm (10h30pm), German day-parts abends/
//    morgens/nachmittags/mittags/nachts and Arabic
//    فجرا/الفجر/قبل الظهر/بعد العصر/قبل المغرب/منتصف
//    الليل/الصبح after a numeric date fell back to "now"
//    and a stale copy won merges. Impossible forms must
//    still fall back.
{
  const fb = 12345;
  const sunday2230 = new Date(2025, 11, 21, 22, 30).getTime();
  for (const s of ['2025-12-21 10.30 pm', '2025-12-21_22.30',
    '2025-12-21T22.30', '2025-12-21 22.30 uhr',
    '2025-12-21 10h30pm', '2025-12-21 10:30 abends',
    '2025-12-21 10:30 nachts', '21.12.2025 10.30 pm'])
    assert.equal(parseUpdatedAt(s, fb), sunday2230, s);
  assert.equal(parseUpdatedAt('2025-12-21 10:30 morgens', fb),
    new Date(2025, 11, 21, 10, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 4:30 nachmittags', fb),
    new Date(2025, 11, 21, 16, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 12:30 mittags', fb),
    new Date(2025, 11, 21, 12, 30).getTime());
  for (const s of ['2025-12-21 5:30 فجرا', '2025-12-21 5:30 الفجر'])
    assert.equal(parseUpdatedAt(s, fb),
      new Date(2025, 11, 21, 5, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 11:30 قبل الظهر', fb),
    new Date(2025, 11, 21, 11, 30).getTime());
  for (const s of ['2025-12-21 5:30 بعد العصر',
    '2025-12-21 5:30 قبل المغرب'])
    assert.equal(parseUpdatedAt(s, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 12:00 منتصف الليل', fb),
    new Date(2025, 11, 21, 0, 0).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 10:30 الصبح', fb),
    new Date(2025, 11, 21, 10, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 25.30', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13.30 pm', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 abends', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 10:30 منتصف الليل', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round60SettingsMcp20261221: all checks passed');
