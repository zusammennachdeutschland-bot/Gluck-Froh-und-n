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

/** Review23 ROUND62 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round62SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: student expelled/تم طرد الطالب/
//    تم فصله من المدرسة/membership cancelled/terminated/
//    إلغاء العضوية/Mitgliedschaft gekündigt/account
//    terminated/user removed/تم حذف الحساب restored live;
//    jury/military-service/quarantine/isolation/voting/
//    religious leave restored active; onMilitaryLeave +
//    quarantine flags/stamp likewise; نعم فعلا/yes correct/
//    تمام صح boolish live. Mirrored in hod.
{
  const deleted = ['student expelled', 'تم طرد الطالب',
    'تم فصله من المدرسة', 'membership cancelled',
    'membership canceled', 'membership terminated',
    'إلغاء العضوية', 'تم إلغاء العضوية',
    'mitgliedschaft gekündigt', 'account terminated',
    'user removed', 'تم حذف الحساب', 'حذف المستخدم'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['jury duty leave', 'إجازة خدمة عسكرية',
    'إجازة استدعاء', 'quarantine leave', 'إجازة حجر صحي',
    'isolation leave', 'إجازة عزل', 'إجازة تصويت',
    'إجازة دينية', 'religious holiday leave',
    'voting day leave'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const f of ['onMilitaryLeave', 'isOnQuarantineLeave',
    'quarantineLeave', 'onQuarantineLeave'])
    assert.equal(normalizeArchivedState({ [f]: true }).archived, true, f);
  assert.equal(normalizeArchivedState(
    { quarantineLeaveAt: '2026-12-01' }).archived, true);
  for (const v of ['نعم فعلا', 'فعلا نعم', 'yes correct',
    'correct yes', 'تمام صح', 'صح تمام']) {
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
    assert.equal(isHodRecordDeleted({ deleted: v }), true, `hod ${v}`);
  }
  assert.equal(normalizeArchivedState({ deleted: 'لا لا لا' }).deleted, false);
  assert.equal(normalizeArchivedState({ isOnQuarantineLeave: false }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'student expelled' },
      { id: 's2', name: 'B', status: 'إلغاء العضوية' },
      { id: 's3', name: 'C', status: 'quarantine leave' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
}

// 2) MCP keys: anchored metro/atom/oakNorth/shawbrook/
//    aldermore/paragon/closeBrothers/investec/cynergy/zopa/
//    tandem/monese/plum/chip/moneybox/freetrade/lightyear/
//    americanExpress/dinersClub/unionPay/jcb/maestro/visa/
//    mastercard accounts and generic personal/youth/senior/
//    premium/basic/online/mobile/cash/seller/buyer/donor/
//    grant/fund/budget/project accounts survived; *Name
//    anchored.
{
  const banks = ['metro', 'atom', 'oakNorth', 'shawbrook',
    'aldermore', 'paragon', 'closeBrothers', 'investec',
    'cynergy', 'zopa', 'tandem', 'monese', 'plum', 'chip',
    'moneybox', 'freetrade', 'lightyear', 'americanExpress',
    'dinersClub', 'unionPay', 'jcb', 'maestro', 'visa',
    'mastercard'];
  const generic = ['personalAccount', 'youthAccount',
    'seniorAccount', 'premiumAccount', 'basicAccount',
    'onlineAccount', 'mobileAccount', 'cashAccount',
    'sellerAccount', 'buyerAccount', 'donorAccount',
    'grantAccount', 'fundAccount', 'budgetAccount',
    'projectAccount'];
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

// 3) MCP free text: alarm/zutritts/kombinations/keybox
//    code and رمز/كود الوصول labels leaked whole; retail/
//    media hosts (alibaba/macys/nordstrom/kohls/sears/
//    zappos/uniqlo/gap/oldnavy/jcrew/levis/puma/reebok/
//    newbalance/underarmour/lululemon/decathlon/footlocker/
//    rei/patagonia/hulu/disneyplus/paramountplus/peacocktv/
//    tidal/deezer/audible/imgur) leaked scheme-less.
{
  for (const t of ['alarmcode', 'zutrittscode',
    'kombinationscode', 'keybox code', 'رمز الوصول',
    'كود الوصول'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
      `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('alarmcode is required'),
    'alarmcode is required');
  const hosts = ['alibaba', 'macys', 'nordstrom', 'kohls',
    'sears', 'zappos', 'uniqlo', 'gap', 'oldnavy', 'jcrew',
    'levis', 'puma', 'reebok', 'newbalance', 'underarmour',
    'lululemon', 'decathlon', 'footlocker', 'rei',
    'patagonia', 'hulu', 'disneyplus', 'paramountplus',
    'peacocktv', 'tidal', 'deezer', 'audible', 'imgur']
    .map((h) => `${h}.com/abdo`);
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading + backup
//    sanitizeSchoolSettings / school-note sanitize): weekly
//    وصلت الخطة/عندي الخطة/eingetroffen reset to not_sent,
//    تم تسليم الخطة likewise, ناقصة/incomplete/الخطة فيها
//    ملاحظات likewise; staff اتأخر showed absence; absence
//    كشف طبي/تحاليل/أشعة/رنين/جبس/كسر/إصابة/تسمم/حساسية/
//    ربو undefined; scope نصف اليوم/teilweise undefined;
//    complaint حلينا المشكلة counted pending; action plan
//    done/تنفيذ الخطة تم counted active; note per student/
//    für jeden Schüler/للطالب vanished from the student tab.
{
  const confirmed = ['وصلت الخطة', 'عندي الخطة', 'eingetroffen'];
  for (const s of confirmed)
    assert.equal(normalizeWeeklyPlanStatus(s), 'confirmed', s);
  const sent = ['تم تسليم الخطة'];
  for (const s of sent)
    assert.equal(normalizeWeeklyPlanStatus(s), 'sent', s);
  const issue = ['ناقصة', 'incomplete', 'الخطة فيها ملاحظات'];
  for (const s of issue)
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
  const late = ['اتأخر', 'متأخر عن المدرسة', 'spät dran'];
  for (const s of late)
    assert.equal(normalizeStaffAttendanceType(s), 'late_arrival', s);
  const excused = ['كشف طبي', 'عنده كشف', 'كشف عند الدكتور',
    'تحاليل', 'أشعة', 'رنين', 'جبس', 'كسر', 'إصابة', 'تسمم',
    'حساسية', 'ربو'];
  for (const s of excused)
    assert.equal(normalizeAbsenceStatus(s), 'excused', s);
  assert.equal(normalizeAbsenceStatus('بدون عذر'), 'unexcused');
  const partial = ['نصف اليوم', 'teilweise'];
  for (const s of partial)
    assert.equal(normalizeAbsenceScope(s), 'lesson_based', s);
  const resolved = ['حلينا المشكلة', 'حلينا الشكوى'];
  for (const s of resolved)
    assert.equal(isParentComplaintResolved({ status: s }), true, s);
  const done = ['plan done', 'تنفيذ الخطة تم'];
  for (const s of done)
    assert.equal(isActionPlanActive({ status: s }), false, s);
  assert.equal(isActionPlanActive({ status: 'قيد المتابعة' }), true);
  const noteStudent = ['per student', 'für jeden schüler',
    'للطالب', 'per pupil', 'لكل ولد وبنت'];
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
//    strings: قالب ولي الأمر, حفظ جهة اتصال, مسح البرنامج,
//    رقم فودافون, ربط الموبايل, مزامنة الجهاز, تذكير الحصة,
//    نسخة البرنامج never matched.
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const msg = 'messages whatsapp templates parent homework attendance zapfast external app desktop رسائل قوالب واتساب أولياء أمور زاب فاست كمبيوتر';
  const contacts = 'contacts google android unify klasse phone mom جهات اتصال أرقام هواتف توحيد';
  const danger = 'danger erase wipe reset delete clear منطقة الخطر مسح حذف إعادة تعيين';
  const pay = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const sync = 'sync devices pair pin qr مزامنة أجهزة ربط رمز اقتران';
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const about = 'about version build wizard developer update حول التطبيق إصدار نسخة مطور معالج';
  const backup = 'backup restore export import data health cleanup reset delete نسخ احتياطي استعادة بيانات حذف تنظيف';
  const cases: Array<[string, string]> = [
    [msg, 'قالب ولي الأمر'],
    [contacts, 'حفظ جهة اتصال'],
    [danger, 'مسح البرنامج'],
    [pay, 'رقم فودافون'],
    [sync, 'ربط الموبايل'],
    [sync, 'مزامنة الجهاز'],
    [notif, 'تذكير الحصة'],
    [about, 'نسخة البرنامج'],
  ];
  for (const [kw, q] of cases)
    assert.ok(matchesSettingsSearch(item(kw) as any, q), `${q} -> ${kw}`);
  assert.ok(!matchesSettingsSearch(item(backup) as any, 'قالب ولي الأمر'));
}

// 6) CSV: Tamil combining marks (U+0B82, U+0BBE–0BC2,
//    U+0BC6–0BCD, U+0BD7) split the row unquoted into a
//    fresh formula cell / hid a leading formula starter.
//    ICS: Telugu unassigned codepoints (U+0C0D, U+0C11,
//    U+0C29, U+0C3A–0C3B, U+0C45, U+0C49, U+0C4E–0C54,
//    U+0C57, U+0C5B–0C5C, U+0C5E–0C5F, U+0C64–0C65,
//    U+0C70–0C76) survived as blank spoofing.
{
  const cps = [
    0x0B82,
    ...Array.from({ length: 5 }, (_, i) => 0x0BBE + i),
    ...Array.from({ length: 8 }, (_, i) => 0x0BC6 + i),
    0x0BD7,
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
    0x0C0D, 0x0C11, 0x0C29, 0x0C3A, 0x0C3B, 0x0C45, 0x0C49,
    ...Array.from({ length: 7 }, (_, i) => 0x0C4E + i),
    0x0C57, 0x0C5B, 0x0C5C, 0x0C5E, 0x0C5F, 0x0C64, 0x0C65,
    ...Array.from({ length: 7 }, (_, i) => 0x0C70 + i),
  ];
  for (const cp of ics)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: animal/food/object symbols typed
//    plain (🦁 lion, 🐯 tiger, 🐻 bear, 🐼 panda, 🐨 koala,
//    🐸 frog, 🐵 monkey, 🐔 chicken, 🦆 duck, 🦉 owl, 🦋
//    butterfly, 🐝 bee, 🐢 turtle, 🐍 snake, 🐘 elephant,
//    🦒 giraffe, 🦓 zebra, 🐴 horse, 🐮 cow, 🐷 pig, 🐑
//    sheep, 🍇 grapes, 🍓 strawberry, 🍒 cherry, 🍑 peach,
//    🍍 pineapple, 🥭 mango, 🍋 lemon, 🍊 orange, 🥕 carrot,
//    🌽 corn, 🍞 bread, 🧀 cheese, 🥚 egg, 🍯 honey, 🍺
//    beer, 🍷 wine, 🎈 balloon, 🎩 hat, 👓 glasses, ✈
//    airplane, 🚂 train, 🏠 house, 🌍 earth/world, 🌊
//    wave/ocean, 🏔 mountain, 🌴 palm) read as wrong
//    password.
{
  const words: Array<[string, string]> = [
    ['🦁', 'lion'], ['🐯', 'tiger'], ['🐻', 'bear'],
    ['🐼', 'panda'], ['🐨', 'koala'], ['🐸', 'frog'],
    ['🐵', 'monkey'], ['🐔', 'chicken'], ['🦆', 'duck'],
    ['🦉', 'owl'], ['🦋', 'butterfly'], ['🐝', 'bee'],
    ['🐢', 'turtle'], ['🐍', 'snake'], ['🐘', 'elephant'],
    ['🦒', 'giraffe'], ['🦓', 'zebra'], ['🐴', 'horse'],
    ['🐮', 'cow'], ['🐷', 'pig'], ['🐑', 'sheep'],
    ['🍇', 'grapes'], ['🍓', 'strawberry'], ['🍒', 'cherry'],
    ['🍑', 'peach'], ['🍍', 'pineapple'], ['🥭', 'mango'],
    ['🍋', 'lemon'], ['🍊', 'orange'], ['🥕', 'carrot'],
    ['🌽', 'corn'], ['🍞', 'bread'], ['🧀', 'cheese'],
    ['🥚', 'egg'], ['🍯', 'honey'], ['🍺', 'beer'],
    ['🍷', 'wine'], ['🎈', 'balloon'], ['🎩', 'hat'],
    ['👓', 'glasses'], ['✈️', 'airplane'], ['🚂', 'train'],
    ['🏠', 'house'], ['🌍', 'earth'], ['🌍', 'world'],
    ['🌊', 'wave'], ['🌊', 'ocean'], ['🏔️', 'mountain'],
    ['🌴', 'palm'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: a dash before the time
//    (2025-12-21 - 22:30), (في) الساعة before a plain or
//    day-part time, في المساء/في الصباح, um after a YMD
//    date and um + German day-part after DMY, vormittags,
//    مساءا (no hamza) fell back to "now"; noon-ish الظهر/
//    ظهرا/mittags at 10:30 read 22:30. Impossible forms
//    must still fall back.
{
  const fb = 12345;
  const sunday2230 = new Date(2025, 11, 21, 22, 30).getTime();
  for (const s of ['2025-12-21 - 22:30', '21.12.2025 - 22:30',
    '2025-12-21 الساعة 22:30', '2025-12-21 في الساعة 10:30 مساء',
    '21.12.2025 الساعة 10:30 مساء', '2025-12-21 10:30 في المساء',
    '2025-12-21 um 22:30', '2025-12-21 um 10:30 abends',
    '21.12.2025 um 10:30 abends', '21.12.2025 10:30 abends',
    '2025-12-21 10:30 مساءا', '21.12.2025 10:30 مساءا'])
    assert.equal(parseUpdatedAt(s, fb), sunday2230, s);
  for (const s of ['2025-12-21 10:30 vormittags',
    '21.12.2025 10:30 vormittags', '2025-12-21 10:30 في الصباح',
    '2025-12-21 10:30 الظهر', '2025-12-21 10:30 ظهرا',
    '2025-12-21 الساعة 10:30 ظهرا', '2025-12-21 10:30 mittags'])
    assert.equal(parseUpdatedAt(s, fb),
      new Date(2025, 11, 21, 10, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 12:30 ظهرا', fb),
    new Date(2025, 11, 21, 12, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 12:30 mittags', fb),
    new Date(2025, 11, 21, 12, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 1:30 ظهرا', fb),
    new Date(2025, 11, 21, 13, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 - 25:30', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 الساعة 25:30', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 um 25:30', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 مساءا', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 vormittags', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round62SettingsMcp20261221: all checks passed');
