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

/** Review23 ROUND61 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round61SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: school withdrawal/transferred
//    out/left the school/enrollment ended/admission
//    cancelled/user deleted/student removed/حذف الطالب/
//    سحب الملف/غادر المدرسة/انقطع عن المدرسة/إلغاء
//    التسجيل/von der Schule abgemeldet/Schulabgang/
//    Datensatz gelöscht restored live; funeral leave/
//    Pflegeurlaub/إجازة جنازة restored active; funeral
//    flags+stamp likewise; yes definitely/نعم بالتأكيد/
//    ja absolut/yes for sure boolish live. Mirrored in hod.
{
  const deleted = ['school withdrawal', 'transferred out',
    'left the school', 'enrollment ended',
    'admission cancelled', 'admission canceled',
    'admission withdrawn', 'user deleted', 'student removed',
    'removed student', 'حذف الطالب', 'تم حذف الطالب',
    'سحب الملف', 'غادر المدرسة', 'انقطع عن المدرسة',
    'تم شطب الاسم', 'إلغاء التسجيل', 'الغاء القيد',
    'إنهاء القيد', 'von der schule abgemeldet', 'schulabgang',
    'ausgeschieden', 'datensatz gelöscht'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['funeral leave', 'on funeral leave',
    'pflegeurlaub', 'إجازة جنازة'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const f of ['isOnFuneralLeave', 'funeralLeave',
    'onFuneralLeave'])
    assert.equal(normalizeArchivedState({ [f]: true }).archived, true, f);
  assert.equal(normalizeArchivedState(
    { funeralLeaveAt: '2026-12-01' }).archived, true);
  for (const v of ['yes definitely', 'yes definitely yes',
    'نعم بالتأكيد', 'أيوه بالتأكيد', 'بالتأكيد أيوه',
    'ja absolut', 'absolut ja', 'yes for sure',
    'for sure yes', 'ja doch doch']) {
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
    assert.equal(isHodRecordDeleted({ deleted: v }), true, `hod ${v}`);
  }
  assert.equal(normalizeArchivedState({ deleted: 'لا لا لا' }).deleted, false);
  assert.equal(normalizeArchivedState({ isOnFuneralLeave: false }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'school withdrawal' },
      { id: 's2', name: 'B', status: 'حذف الطالب' },
      { id: 's3', name: 'C', status: 'funeral leave' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
}

// 2) MCP keys: anchored nationwide/paypal/alAhly accounts
//    and generic operating/reserve/emergency/education/
//    health/tax/credit/debit/prepaid/virtual/iban/payment/
//    billing/vendor/supplier/customer/client/employee/
//    expense/revenue/charity/donation/zakat/waqf accounts
//    survived; *Name anchored.
{
  const banks = ['nationwide', 'paypal', 'alAhly'];
  const generic = ['operatingAccount', 'reserveAccount',
    'emergencyAccount', 'educationAccount', 'healthAccount',
    'taxAccount', 'creditAccount', 'debitAccount',
    'prepaidAccount', 'virtualAccount', 'ibanAccount',
    'paymentAccount', 'billingAccount', 'vendorAccount',
    'supplierAccount', 'customerAccount', 'clientAccount',
    'employeeAccount', 'expenseAccount', 'revenueAccount',
    'charityAccount', 'donationAccount', 'zakatAccount',
    'waqfAccount'];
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

// 3) MCP free text: wallet/purse/handbag labels
//    (wallet code/purse code/handbag code/
//    vorhängeschlosscode/geldbörsencode/
//    brieftaschencode/كود المحفظة/رمز المحفظة/key code)
//    leaked whole; retail/media hosts (walmart/target/
//    bestbuy/ikea/hm/zara/adidas/nike/costco/homedepot/
//    lowes/wayfair/chewy/instacart/shipt/signal/netflix/
//    dropbox) leaked scheme-less (netflix/dropbox only
//    partially, via x.com).
{
  for (const t of ['wallet code', 'purse code', 'handbag code',
    'vorhängeschlosscode', 'vorhaengeschlosscode',
    'geldbörsencode', 'brieftaschencode', 'كود المحفظة',
    'رمز المحفظة', 'key code'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
      `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('wallet code is required'),
    'wallet code is required');
  const hosts = ['walmart.com/abdo', 'target.com/abdo',
    'bestbuy.com/abdo', 'ikea.com/abdo', 'hm.com/abdo',
    'zara.com/abdo', 'adidas.com/abdo', 'nike.com/abdo',
    'costco.com/abdo', 'homedepot.com/abdo', 'lowes.com/abdo',
    'wayfair.com/abdo', 'chewy.com/abdo',
    'instacart.com/abdo', 'shipt.com/abdo', 'signal.org/abdo',
    'netflix.com/abdo', 'dropbox.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading + backup
//    sanitizeSchoolSettings / school-note sanitize): weekly
//    الخطة في إيدي/eingegangen reset to not_sent, ارسلتها
//    likewise, فيها نقص/Fehler im Plan/plan needs changes
//    likewise; staff جاء متأخر showed absence; absence
//    عملية/illness/hospital undefined; scope أول حصتين/
//    first lesson undefined; complaint انحلت المشكلة
//    counted pending; action تمت الخطة/العمل انتهى counted
//    active; note لكل ولد/كل الأولاد vanished from the
//    student tab.
{
  const confirmed = ['الخطة في إيدي', 'الخطة بقت في إيدي',
    'eingegangen'];
  for (const s of confirmed)
    assert.equal(normalizeWeeklyPlanStatus(s), 'confirmed', s);
  const sent = ['ارسلتها'];
  for (const s of sent)
    assert.equal(normalizeWeeklyPlanStatus(s), 'sent', s);
  const issue = ['فيها نقص', 'الخطة فيها نقص',
    'fehler im plan', 'plan needs changes',
    'الخطة محتاجة تغيير'];
  for (const s of issue)
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
  const late = ['جاء متأخر'];
  for (const s of late)
    assert.equal(normalizeStaffAttendanceType(s), 'late_arrival', s);
  const excused = ['عملية', 'في عملية', 'illness', 'hospital',
    'krankenhausaufenthalt'];
  for (const s of excused)
    assert.equal(normalizeAbsenceStatus(s), 'excused', s);
  assert.equal(normalizeAbsenceStatus('بدون عذر'), 'unexcused');
  const partial = ['أول حصتين', 'first lesson'];
  for (const s of partial)
    assert.equal(normalizeAbsenceScope(s), 'lesson_based', s);
  const resolved = ['انحلت المشكلة', 'المشكلة انحلت',
    'الشكوى انحلت'];
  for (const s of resolved)
    assert.equal(isParentComplaintResolved({ status: s }), true, s);
  const done = ['تمت الخطة', 'الخطة اكتملت', 'العمل انتهى',
    'انتهى العمل', 'الخطة خلصت', 'work finished',
    'alles erledigt', 'أنجز العمل'];
  for (const s of done)
    assert.equal(isActionPlanActive({ status: s }), false, s);
  assert.equal(isActionPlanActive({ status: 'قيد المتابعة' }), true);
  const noteStudent = ['لكل ولد', 'كل الأولاد'];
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
//    strings: قالب الغياب, رسالة الواجب, قالب الحضور,
//    حفظ رقم, حذف البرنامج, رقم انستاباي, ربط الجهاز,
//    رابط زووم never matched.
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const msg = 'messages whatsapp templates parent homework attendance zapfast external app desktop رسائل قوالب واتساب أولياء أمور زاب فاست كمبيوتر';
  const contacts = 'contacts google android unify klasse phone mom جهات اتصال أرقام هواتف توحيد';
  const danger = 'danger erase wipe reset delete clear منطقة الخطر مسح حذف إعادة تعيين';
  const pay = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const sync = 'sync devices pair pin qr مزامنة أجهزة ربط رمز اقتران';
  const zoom = 'zoom calendar meetings google زووم تقويم اجتماعات';
  const backup = 'backup restore export import data health cleanup reset delete نسخ احتياطي استعادة بيانات حذف تنظيف';
  const cases: Array<[string, string]> = [
    [msg, 'قالب الغياب'],
    [msg, 'رسالة الواجب'],
    [msg, 'قالب الحضور'],
    [contacts, 'حفظ رقم'],
    [danger, 'حذف البرنامج'],
    [pay, 'رقم انستاباي'],
    [sync, 'ربط الجهاز'],
    [zoom, 'رابط زووم'],
  ];
  for (const [kw, q] of cases)
    assert.ok(matchesSettingsSearch(item(kw) as any, q), `${q} -> ${kw}`);
  assert.ok(!matchesSettingsSearch(item(backup) as any, 'قالب الغياب'));
}

// 6) CSV: Oriya combining marks (U+0B01–0B03, U+0B3C,
//    U+0B3E–0B44, U+0B47, U+0B48, U+0B4B–0B4D,
//    U+0B55–0B57, U+0B62, U+0B63) split the row unquoted
//    into a fresh formula cell / hid a leading formula
//    starter. ICS: Tamil unassigned codepoints (U+0B80–
//    0B81, U+0B84, U+0B8B–0B8D, U+0B91, U+0B96–0B98,
//    U+0B9B, U+0B9D, U+0BA0–0BA2, U+0BA5–0BA7, U+0BAB–
//    0BAD, U+0BBA–0BBD, U+0BC3–0BC5, U+0BC9, U+0BCE–
//    0BCF, U+0BD1–0BD6, U+0BD8–0BE5, U+0BFB–0BFF)
//    survived as blank spoofing.
{
  const cps = [
    0x0B01, 0x0B02, 0x0B03, 0x0B3C,
    ...Array.from({ length: 7 }, (_, i) => 0x0B3E + i),
    0x0B47, 0x0B48, 0x0B4B, 0x0B4C, 0x0B4D,
    0x0B55, 0x0B56, 0x0B57, 0x0B62, 0x0B63,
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
    0x0B80, 0x0B81, 0x0B84, 0x0B8B, 0x0B8C, 0x0B8D, 0x0B91,
    0x0B96, 0x0B97, 0x0B98, 0x0B9B, 0x0B9D,
    0x0BA0, 0x0BA1, 0x0BA2, 0x0BA5, 0x0BA6, 0x0BA7,
    0x0BAB, 0x0BAC, 0x0BAD, 0x0BBA, 0x0BBB, 0x0BBC, 0x0BBD,
    0x0BC3, 0x0BC4, 0x0BC5, 0x0BC9, 0x0BCE, 0x0BCF,
    ...Array.from({ length: 6 }, (_, i) => 0x0BD1 + i),
    ...Array.from({ length: 14 }, (_, i) => 0x0BD8 + i),
    ...Array.from({ length: 5 }, (_, i) => 0x0BFB + i),
  ];
  for (const cp of ics)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: nature/animal/food/object symbols
//    typed plain (🌙 moon, 🌟 star, 💙 heart, 🐱 cat,
//    🐶 dog, 🐦 bird, 🐟 fish, 🌸 flower, 🌹 rose, 🌳
//    tree, 🍎 apple, 🍌 banana, 🍵 tea, 🎵 music, 🎸
//    guitar, ⚽ soccer, 🏀 basketball, 🚀 rocket, 🚲
//    bike/bicycle, ⛵ boat, 🏫 school, 🏥 hospital, 🏦
//    bank, 🕌 mosque, 📖 book, 🖊 pen, 💡 idea, 🔥 hot,
//    ❄ snow, 🌧 rain, 🌈 rainbow, 👑 crown/king, 💎
//    diamond, 🎁 gift, 🎂 cake, 🍕 pizza, 🍔 burger)
//    read as wrong password.
{
  const words: Array<[string, string]> = [
    ['🌙', 'moon'], ['🌟', 'star'], ['💙', 'heart'],
    ['🐱', 'cat'], ['🐶', 'dog'], ['🐦', 'bird'],
    ['🐟', 'fish'], ['🌸', 'flower'], ['🌹', 'rose'],
    ['🌳', 'tree'], ['🍎', 'apple'], ['🍌', 'banana'],
    ['🍵', 'tea'], ['🎵', 'music'], ['🎶', 'music'],
    ['🎸', 'guitar'], ['⚽', 'soccer'], ['🏀', 'basketball'],
    ['🚀', 'rocket'], ['🚲', 'bike'], ['🚲', 'bicycle'],
    ['⛵', 'boat'], ['🏫', 'school'], ['🏥', 'hospital'],
    ['🏦', 'bank'], ['🕌', 'mosque'], ['📖', 'book'],
    ['🖊️', 'pen'], ['💡', 'idea'], ['🔥', 'hot'],
    ['❄️', 'snow'], ['❄', 'snow'], ['🌧️', 'rain'],
    ['🌈', 'rainbow'], ['👑', 'crown'], ['👑', 'king'],
    ['💎', 'diamond'], ['🎁', 'gift'], ['🎂', 'cake'],
    ['🍕', 'pizza'], ['🍔', 'burger'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: a.m./p.m. after a numeric
//    date (2025-12-21 10:30 p.m. fell back, 21.12.2025
//    10:30 p.m. read 10:30), Arabic ص/م after a YMD date
//    (10:30م / 10:30 م), a colon Uhr time (22:30 Uhr),
//    hour-Uhr-minute (22 Uhr 30) and الساعة before an
//    Arabic day-part time fell back to "now" and a stale
//    copy won merges. Impossible forms must still fall back.
{
  const fb = 12345;
  const sunday2230 = new Date(2025, 11, 21, 22, 30).getTime();
  for (const s of ['2025-12-21 10:30 p.m.', '21.12.2025 10:30 p.m.',
    '2025-12-21 10:30م', '2025-12-21 10:30 م',
    '2025-12-21 22:30 Uhr', '2025-12-21 22 Uhr 30',
    '21.12.2025 22:30 Uhr', '21.12.2025 22 Uhr 30',
    '2025-12-21 الساعة 10:30 مساء'])
    assert.equal(parseUpdatedAt(s, fb), sunday2230, s);
  for (const s of ['2025-12-21 10:30 a.m.', '2025-12-21 10:30ص',
    '2025-12-21 10:30 ص', '2025-12-21 الساعة 10:30 صباحا'])
    assert.equal(parseUpdatedAt(s, fb),
      new Date(2025, 11, 21, 10, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 م', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 p.m.', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 25 Uhr 30', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 22:99 Uhr', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 22 Uhr 99', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 الساعة 13:30 مساء', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round61SettingsMcp20261221: all checks passed');
