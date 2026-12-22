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

/** Review23 ROUND64 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round64SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: permanently suspended/expulsion
//    final/تم إنهاء اشتراكه/membership revoked/account
//    deactivated permanently/registration revoked/enrollment
//    withdrawn/konto gekündigt/subscription ended/record
//    expunged/profile purged restored live; رضاع/sabbatical-
//    break/career/volunteer/bereavement-break/religious/
//    ramadan/exam-break/reading/writing/research-break/
//    field/secondment leave restored active; career/
//    volunteer/ramadan/reading/writing/fieldwork flags
//    likewise; نعم قطعا/ja sicher doch/نعم يقينا/نعم والله/
//    yes absolutely truly boolish live. Mirrored in hod.
{
  const deleted = ['student suspended permanently',
    'permanently suspended', 'تم إيقاف الطالب نهائيا',
    'expulsion final', 'final expulsion', 'تم إنهاء اشتراكه',
    'اشتراكه انتهى نهائيا', 'membership revoked',
    'تم إلغاء عضويته', 'account deactivated permanently',
    'deactivated permanently', 'تم تعطيل الحساب نهائيا',
    'registration revoked', 'تم سحب تسجيله',
    'enrollment withdrawn', 'student deregistered',
    'تم إلغاء قيده نهائيا', 'konto gekündigt',
    'vertrag beendet', 'mitgliedschaft gekündigt endgültig',
    'abonnement gekündigt', 'subscription ended',
    'plan cancelled permanently', 'تم فسخ اشتراكه',
    'حذف اشتراكه', 'record expunged', 'file expunged',
    'data expunged', 'profile purged', 'user purged',
    'student purged'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['إجازة رضاع', 'sabbatical break',
    'career leave', 'إجازة مهنية', 'volunteer leave',
    'إجازة تطوع', 'إجازة تطوعية', 'bereavement break',
    'إجازة عزاء طويلة', 'religious break', 'إجازة رمضان',
    'ramadan leave', 'إجازة رمضانية', 'exam break',
    'إجازة مذاكرة امتحانات', 'reading leave', 'إجازة قراءة',
    'writing leave', 'إجازة كتابة', 'research break',
    'إجازة أبحاث', 'field leave', 'إجازة ميدانية',
    'fieldwork leave', 'إجازة عمل ميداني',
    'secondment leave', 'إجازة انتداب', 'إجازة إعارة طويلة'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const f of ['onCareerBreak', 'onVolunteerLeave',
    'volunteerLeave', 'onRamadanLeave', 'onReadingLeave',
    'onWritingLeave', 'onFieldworkLeave', 'isOnCareerLeave',
    'careerLeave', 'onCareerLeave'])
    assert.equal(normalizeArchivedState({ [f]: true }).archived, true, f);
  for (const v of ['نعم قطعا', 'قطعا نعم', 'ja sicher doch',
    'نعم بالتأكيد حقا', 'yes absolutely truly', 'نعم يقينا',
    'يقينا نعم', 'ja freilich doch', 'نعم والله',
    'والله نعم', 'yes indeed truly']) {
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
    assert.equal(isHodRecordDeleted({ deleted: v }), true, `hod ${v}`);
  }
  assert.equal(normalizeArchivedState({ deleted: 'لا لا لا' }).deleted, false);
  assert.equal(normalizeArchivedState({ onCareerLeave: false }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'permanently suspended' },
      { id: 's2', name: 'B', status: 'تم إنهاء اشتراكه' },
      { id: 's3', name: 'C', status: 'ramadan leave' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
}

// 2) MCP keys: anchored Canadian bank accounts (bmoBank/
//    scotiabankBank/rbcBank/tdBankBank/cibcBank/desjardins/
//    nationalBankCanada/laurentian/hsbcCanada/tangerine/
//    simplii/eqBank/motusbank/alterna/meridian/coastCapital/
//    vancity/servus/atb/manulife/sunLife/greatWest/
//    canadaLife/iaFinancial) and generic accounting accounts
//    (accrued/deferredRevenue/unearned/allowance/contra/
//    clearingHouse/lorro/mirror/shadow/control/subledger/
//    generalLedger/journal/trialBalance/income/cost/profit/
//    loss/gain/retainedEarnings/shareCapital/treasuryStock/
//    commonStock/preferredStock/bondPayable/notePayable/
//    accountsPayable/accountsReceivable/inventory/
//    prepaidExpense/accruedExpense/accruedRevenue/
//    deferredExpense/unearnedRevenue/goodwill/intangible/
//    tangible/fixedAsset/currentAsset/currentLiability/
//    longTermDebt/shortTermDebt/suspenseLedger) survived;
//    *Name anchored.
{
  const banks = ['bmoBank', 'scotiabankBank', 'rbcBank',
    'tdBankBank', 'cibcBank', 'desjardins', 'desjardinsBank',
    'desjardinsFinancial', 'nationalBankCanada', 'laurentian',
    'laurentianBank', 'hsbcCanada', 'iciciCanada',
    'sbiCanada', 'bankOfChinaCanada', 'tangerine',
    'tangerineBank', 'simplii', 'simpliiFinancial', 'eqBank',
    'motusbank', 'alterna', 'alternaBank', 'meridian',
    'meridianBank', 'coastCapital', 'vancity', 'servus',
    'atb', 'atbFinancial', 'manulife', 'manulifeBank',
    'sunLife', 'greatWest', 'canadaLife', 'iaFinancial'];
  const generic = ['accruedAccount', 'deferredRevenueAccount',
    'unearnedAccount', 'allowanceAccount', 'contraAccount',
    'clearingHouseAccount', 'lorroAccount', 'mirrorAccount',
    'shadowAccount', 'controlAccount', 'subledgerAccount',
    'generalLedgerAccount', 'journalAccount',
    'trialBalanceAccount', 'incomeAccount', 'costAccount',
    'profitAccount', 'lossAccount', 'gainAccount',
    'retainedEarningsAccount', 'shareCapitalAccount',
    'treasuryStockAccount', 'commonStockAccount',
    'preferredStockAccount', 'bondPayableAccount',
    'notePayableAccount', 'accountsPayableAccount',
    'accountsReceivableAccount', 'inventoryAccount',
    'prepaidExpenseAccount', 'accruedExpenseAccount',
    'accruedRevenueAccount', 'deferredExpenseAccount',
    'unearnedRevenueAccount', 'goodwillAccount',
    'intangibleAccount', 'tangibleAccount',
    'fixedAssetAccount', 'currentAssetAccount',
    'currentLiabilityAccount', 'longTermDebtAccount',
    'shortTermDebtAccount', 'suspenseLedgerAccount'];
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

// 3) MCP free text: shower/sauna/jacuzzi/hot-tub/tennis-
//    court/basketball-court/football-pitch/stadium/arena/
//    theatre/cinema/museum/library code and كود/رمز غرفة
//    تبديل الملابس/الدش/الساونا/الملعب/المكتبة/المسرح labels
//    leaked whole; home/fashion/sporting hosts (overstock/
//    bedbathandbeyond/potterybarn/westelm/crateandbarrel/
//    cb2/anthropologie/urbanoutfitters/freepeople/madewell/
//    everlane/reformation/aritzia/matchesfashion/
//    brownsfashion/24s/net-a-porter/italist/theoutnet/gilt/
//    ruelala/zulily/acehardware/truevalue/menards/
//    harborfreight/tractorsupply/ruralking/basspro/cabelas/
//    scheels/academy/dickssportinggoods/modells/hibbett/
//    finishline/champssports/eastbay/fanatics/lids) leaked
//    scheme-less.
{
  for (const t of ['shower code', 'sauna code',
    'jacuzzi code', 'hot tub code', 'tennis court code',
    'basketball court code', 'football pitch code',
    'stadium code', 'arena code', 'theatre code',
    'cinema code', 'museum code', 'library code',
    'كود غرفة تبديل الملابس', 'رمز غرفة تبديل الملابس',
    'كود الدش', 'رمز الدش', 'كود الساونا', 'رمز الساونا',
    'كود الملعب', 'رمز الملعب', 'كود المكتبة',
    'رمز المكتبة', 'كود المسرح', 'رمز المسرح'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
      `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('shower code is required'),
    'shower code is required');
  const hosts = ['overstock', 'bedbathandbeyond',
    'potterybarn', 'westelm', 'crateandbarrel', 'cb2',
    'anthropologie', 'urbanoutfitters', 'freepeople',
    'madewell', 'everlane', 'reformation', 'aritzia',
    'matchesfashion', 'brownsfashion', '24s', 'net-a-porter',
    'italist', 'theoutnet', 'gilt', 'ruelala', 'zulily',
    'acehardware', 'truevalue', 'menards', 'harborfreight',
    'tractorsupply', 'ruralking', 'basspro', 'cabelas',
    'scheels', 'academy', 'dickssportinggoods', 'modells',
    'hibbett', 'finishline', 'champssports', 'eastbay',
    'fanatics', 'lids']
    .map((h) => `${h}.com/abdo`);
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading + backup
//    sanitizeSchoolSettings / school-note sanitize): weekly
//    bei uns/ist eingegangen/bekommen/liegt uns vor/haben
//    wir/وصلت/استلمنا reset to not_sent, ارسلناها/أرسلناها/
//    بعتناها likewise, has mistakes/full of errors/بها
//    أخطاء/فيه غلطات likewise; staff arrived late today
//    showed absence; absence وجع بطن/ألم أسنان/ضرس/التواء/
//    ولادة/جلسة محكمة/امتحان/zahnschmerzen/bauchschmerzen/
//    rückenschmerzen/gericht/toothache/stomachache/
//    backache/court undefined; scope ساعة واحدة/single
//    period/eine Unterrichtsstunde undefined; complaint
//    أغلقنا الشكوى counted pending; action plan plan
//    erledigt counted active; note للطالبات/للتلميذات/for
//    every student/je/pro student/schülerbezogen vanished
//    from the student tab.
{
  const confirmed = ['bei uns', 'ist eingegangen',
    'bekommen', 'liegt uns vor', 'haben wir', 'وصلت',
    'استلمنا'];
  for (const s of confirmed)
    assert.equal(normalizeWeeklyPlanStatus(s), 'confirmed', s);
  const sent = ['ارسلناها', 'أرسلناها', 'بعتناها'];
  for (const s of sent)
    assert.equal(normalizeWeeklyPlanStatus(s), 'sent', s);
  const issue = ['has mistakes', 'full of errors',
    'بها أخطاء', 'فيه غلطات'];
  for (const s of issue)
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
  const late = ['arrived late today'];
  for (const s of late)
    assert.equal(normalizeStaffAttendanceType(s), 'late_arrival', s);
  const excused = ['وجع بطن', 'ألم أسنان', 'ضرس', 'التواء',
    'ولادة', 'جلسة محكمة', 'امتحان', 'zahnschmerzen',
    'bauchschmerzen', 'rückenschmerzen', 'gericht',
    'toothache', 'stomachache', 'backache', 'court'];
  for (const s of excused)
    assert.equal(normalizeAbsenceStatus(s), 'excused', s);
  assert.equal(normalizeAbsenceStatus('بدون عذر'), 'unexcused');
  const partial = ['ساعة واحدة', 'single period',
    'eine unterrichtsstunde'];
  for (const s of partial)
    assert.equal(normalizeAbsenceScope(s), 'lesson_based', s);
  const resolved = ['أغلقنا الشكوى'];
  for (const s of resolved)
    assert.equal(isParentComplaintResolved({ status: s }), true, s);
  const done = ['plan erledigt'];
  for (const s of done)
    assert.equal(isActionPlanActive({ status: s }), false, s);
  assert.equal(isActionPlanActive({ status: 'قيد المتابعة' }), true);
  const noteStudent = ['للطالبات', 'للتلميذات',
    'for every student', 'je student', 'pro student',
    'schülerbezogen'];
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
//    strings: إعدادات/معالج البداية, رقم ولي الأمر, رقم
//    الأم, إرسال رسالة, رسائل/واتساب الأهل, منبهات الحصص,
//    تنظيف البرنامج, إرسال للأهل, حفظ الأرقام never matched.
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const msg = 'messages whatsapp templates parent homework attendance zapfast external app desktop رسائل قوالب واتساب أولياء أمور زاب فاست كمبيوتر';
  const contacts = 'contacts google android unify klasse phone mom جهات اتصال أرقام هواتف توحيد';
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const about = 'about version build wizard developer update حول التطبيق إصدار نسخة مطور معالج';
  const backup = 'backup restore export import data health cleanup reset delete نسخ احتياطي استعادة بيانات حذف تنظيف';
  const cases: Array<[string, string]> = [
    [about, 'إعدادات البداية'],
    [about, 'معالج البداية'],
    [contacts, 'رقم ولي الأمر'],
    [contacts, 'رقم الأم'],
    [msg, 'إرسال رسالة'],
    [msg, 'رسائل الأهل'],
    [msg, 'واتساب الأهل'],
    [notif, 'منبهات الحصص'],
    [backup, 'تنظيف البرنامج'],
    [msg, 'إرسال للأهل'],
    [contacts, 'حفظ الأرقام'],
  ];
  for (const [kw, q] of cases)
    assert.ok(matchesSettingsSearch(item(kw) as any, q), `${q} -> ${kw}`);
  assert.ok(!matchesSettingsSearch(item(backup) as any, 'منبهات الحصص'));
}

// 6) CSV: Kannada combining marks (U+0C81–0C83, U+0CBC,
//    U+0CBE–0CC4, U+0CC6–0CC8, U+0CCA–0CCD, U+0CD5–0CD6,
//    U+0CE2–0CE3, U+0CF3) split the row unquoted into a
//    fresh formula cell / hid a leading formula starter.
//    ICS: Malayalam unassigned codepoints (U+0D0D, U+0D11,
//    U+0D45, U+0D49, U+0D50–0D53, U+0D64–0D65) survived as
//    blank spoofing.
{
  const cps = [
    ...Array.from({ length: 3 }, (_, i) => 0x0C81 + i),
    0x0CBC,
    ...Array.from({ length: 7 }, (_, i) => 0x0CBE + i),
    ...Array.from({ length: 3 }, (_, i) => 0x0CC6 + i),
    ...Array.from({ length: 4 }, (_, i) => 0x0CCA + i),
    0x0CD5, 0x0CD6, 0x0CE2, 0x0CE3, 0x0CF3,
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
    0x0D0D, 0x0D11, 0x0D45, 0x0D49,
    ...Array.from({ length: 4 }, (_, i) => 0x0D50 + i),
    0x0D64, 0x0D65,
  ];
  for (const cp of ics)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: animal/food/object symbols typed
//    plain (🦏 rhino, 🦛 hippo, 🦘 kangaroo, 🦥 sloth,
//    🦦 otter, 🦨 skunk, 🦡 badger, 🦔 hedgehog,
//    🐿 squirrel, 🦫 beaver, 🦬 bison, 🐂 ox, 🐄 cow,
//    🐖 pig, 🐐 goat, 🦌 deer, 🐕 dog, 🐈 cat,
//    🐓 rooster, 🦃 turkey, 🦚 peacock, 🦢 swan,
//    🦩 flamingo, 🕊 dove, 🐇 bunny, 🦝 raccoon,
//    🍆 eggplant, 🥬 lettuce, 🌭 hotdog, 🍣 sushi,
//    🍦 icecream, 🧦 socks, 🧤 gloves, 🧣 scarf) read
//    as wrong password.
{
  const words: Array<[string, string]> = [
    ['🦏', 'rhino'], ['🦛', 'hippo'], ['🦘', 'kangaroo'],
    ['🦥', 'sloth'], ['🦦', 'otter'], ['🦨', 'skunk'],
    ['🦡', 'badger'], ['🦔', 'hedgehog'],
    ['🐿️', 'squirrel'], ['🦫', 'beaver'], ['🦬', 'bison'],
    ['🐂', 'ox'], ['🐄', 'cow'], ['🐖', 'pig'],
    ['🐐', 'goat'], ['🦌', 'deer'], ['🐕', 'dog'],
    ['🐈', 'cat'], ['🐓', 'rooster'], ['🦃', 'turkey'],
    ['🦚', 'peacock'], ['🦢', 'swan'], ['🦩', 'flamingo'],
    ['🕊️', 'dove'], ['🐇', 'bunny'], ['🦝', 'raccoon'],
    ['🍆', 'eggplant'], ['🥬', 'lettuce'], ['🌭', 'hotdog'],
    ['🍣', 'sushi'], ['🍦', 'icecream'], ['🧦', 'socks'],
    ['🧤', 'gloves'], ['🧣', 'scarf'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: braces, angle brackets,
//    tilde, backslash, semicolon or colon before the time
//    (2025-12-21 {22:30} / <22:30> / ~22:30 / \22:30 /
//    ;22:30 / :22:30, DMY @22:30 read midnight) and English
//    day-parts night/in the night/late evening/early
//    morning/late morning/afternoon/in the afternoon/noon/
//    at noon/midnight fell back to "now" / read wrong.
//    Impossible forms must still fall back.
{
  const fb = 12345;
  const sunday2230 = new Date(2025, 11, 21, 22, 30).getTime();
  for (const s of ['2025-12-21 {22:30}', '2025-12-21 <22:30>',
    '2025-12-21 ~22:30', '2025-12-21 \\22:30',
    '2025-12-21;22:30', '2025-12-21; 22:30',
    '2025-12-21:22:30', '21.12.2025 {22:30}',
    '21.12.2025 <22:30>', '21.12.2025 ~22:30',
    '21.12.2025 \\22:30', '21.12.2025;22:30',
    '21.12.2025 @22:30', '21.12.2025:22:30',
    '2025-12-21 10:30 night',
    '2025-12-21 10:30 in the night',
    '2025-12-21 10:30 late evening',
    '21.12.2025 10:30 night',
    '2025-12-21 10:30 afternoon',
    '2025-12-21 10:30 in the afternoon'])
    assert.equal(parseUpdatedAt(s, fb), sunday2230, s);
  for (const s of ['2025-12-21 10:30 early morning',
    '2025-12-21 10:30 late morning',
    '21.12.2025 10:30 early morning',
    '2025-12-21 10:30 noon',
    '2025-12-21 10:30 at noon'])
    assert.equal(parseUpdatedAt(s, fb),
      new Date(2025, 11, 21, 10, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 12:30 afternoon', fb),
    new Date(2025, 11, 21, 12, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 12:30 noon', fb),
    new Date(2025, 11, 21, 12, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 12:30 midnight', fb),
    new Date(2025, 11, 21, 0, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 12:30 night', fb),
    new Date(2025, 11, 21, 0, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 {25:30}', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21;25:30', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 <25:30>', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 afternoon', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 noon', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 midnight', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round64SettingsMcp20261221: all checks passed');
