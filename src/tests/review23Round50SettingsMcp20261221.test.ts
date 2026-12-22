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

/** Review23 ROUND50 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round50SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: packing/boot/aside spellings (sent
//    packing/given the boot/kicked out the door/cast aside/
//    اتمسح من السيستم/verstoßen/rausgeworfen/اتشال من السيستم/
//    مسحته خالص/dead and gone/does not exist anymore/مش موجود
//    خلاص/انتهى خلاص); back-burner/tabled/abeyance spellings
//    (on the back burner/tabled/in abeyance/ruhend/in
//    Wartestellung/متوقف عن العمل/واقف مؤقتا/suspended
//    temporarily/set aside/in reserve/محفوظ على جنب/ausgesetzt/
//    zur Ruhe gesetzt); on-hold/tabled/set-aside flags+stamps
//    archived; copy that/uh-huh/mm-hmm/yuppers/اكيد اكيد/you
//    got it/consider it done/logisch/ايوه طبعا/أيوه أكيد
//    boolish live. Mirrored in hod isHodRecordDeleted.
{
  for (const s of ['sent packing', 'given the boot',
    'kicked out the door', 'cast aside', 'اتمسح من السيستم',
    'verstoßen', 'rausgeworfen', 'اتشال من السيستم',
    'مسحته خالص', 'dead and gone', 'does not exist anymore',
    'مش موجود خلاص', 'انتهى خلاص'])
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
  for (const s of ['on the back burner', 'back burner', 'tabled',
    'in abeyance', 'ruhend', 'in wartestellung',
    'متوقف عن العمل', 'واقف مؤقتا', 'suspended temporarily',
    'temporarily suspended', 'set aside', 'laid aside',
    'in reserve', 'محفوظ على جنب', 'ausgesetzt',
    'zur ruhe gesetzt'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const f of ['isOnHold', 'onHold', 'isTabled', 'tabled',
    'backBurner', 'isSetAside', 'setAside'])
    assert.equal(normalizeArchivedState({ [f]: true }).archived, true, f);
  for (const f of ['onHoldAt', 'tabledAt', 'hibernatedAt',
    'setAsideAt'])
    assert.equal(normalizeArchivedState({ [f]: '2026-12-01' }).archived, true, f);
  for (const v of ['copy that', 'uh-huh', 'mm-hmm', 'yuppers',
    'اكيد اكيد', 'you got it', 'consider it done', 'logisch',
    'ايوه طبعا', 'أيوه أكيد'])
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
  assert.equal(normalizeArchivedState({ deleted: 'لا لا لا' }).deleted, false);
  assert.equal(normalizeArchivedState({ isOnHold: false }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'sent packing' },
      { id: 's2', name: 'B', status: 'اتمسح من السيستم' },
      { id: 's3', name: 'C', status: 'on the back burner' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(isHodRecordDeleted({ status: 'sent packing' }), true);
  assert.equal(isHodRecordDeleted({ status: 'verstoßen' }), true);
  assert.equal(isHodRecordDeleted({ status: 'اتمسح من السيستم' }), true);
  assert.equal(isHodRecordDeleted({ deleted: 'copy that' }), true);
}

// 2) MCP keys: European/Asian bank + wallet accounts (ing/
//    creditSuisse/bnpParibas/societeGenerale/unicredit/intesa/
//    caixaBank/abnAmro/rabobank/nordea/danskeBank/swedbank/seb/
//    handelsbanken/kbc/ersteBank/paysera/bkash/nagad/easypaisa/
//    jazzcash/mtnMomo/citibank/tdBank/rbc/scotiabank/bmo/anz/
//    westpac/nab/commonwealthBank/dbs/ocbc/uob/maybank/cimb/
//    bca/mandiri/bri/bni/kasikorn/scb/bangkokBank/vietcombank/
//    bidv/techcombank/bdo/bpi/metrobank/sbi/hdfc/icici/
//    axisBank/kotak/pnb) survived; *Name keys stay anchored.
{
  const banks = ['ing', 'creditSuisse', 'bnpParibas',
    'societeGenerale', 'unicredit', 'intesa', 'caixaBank',
    'abnAmro', 'rabobank', 'nordea', 'danskeBank', 'swedbank',
    'seb', 'handelsbanken', 'kbc', 'ersteBank', 'paysera',
    'bkash', 'nagad', 'easypaisa', 'jazzcash', 'mtnMomo',
    'citibank', 'tdBank', 'rbc', 'scotiabank', 'bmo', 'anz',
    'westpac', 'nab', 'commonwealthBank', 'dbs', 'ocbc', 'uob',
    'maybank', 'cimb', 'bca', 'mandiri', 'bri', 'bni',
    'kasikorn', 'scb', 'bangkokBank', 'vietcombank', 'bidv',
    'techcombank', 'bdo', 'bpi', 'metrobank', 'sbi', 'hdfc',
    'icici', 'axisBank', 'kotak', 'pnb'];
  const leak = banks.map((b) => `${b}Account`);
  const obj: any = { name: 'keep', accountName: 'keep' };
  leak.forEach((k) => { obj[k] = 'x'; });
  banks.forEach((b) => { obj[`${b}Name`] = 'keep'; });
  const out: any = stripCreds(obj);
  for (const k of leak) assert.ok(!(k in out), `${k} stripped`);
  for (const b of banks) assert.equal(out[`${b}Name`], 'keep', b);
  assert.equal(out.accountName, 'keep');
}

// 3) MCP free text: signing/device labels (مفتاح التوقيع/
//    Geheimschlüssel/Privatschlüssel/Hauptpasswort/
//    Tresorpasswort/entry code/vault code/upload key/puk code/
//    PUK/Gerätepasswort/Bildschirmsperre/Entsperrmuster/
//    رمز قفل الشاشة/بيانات تسجيل الدخول) leaked whole;
//    classroom hosts (plickers/wheelofnames/classroomscreen/
//    flippity/abcya/coolmathgames/funbrain/poki/crazygames/
//    toytheater/bouncyballs/online-stopwatch/stopwatch.online/
//    random.org/wheeldecide/pickerwheel/spinthewheel/factile/
//    baamboozle/learningapps/h5p/genial.ly/sutori/storybird/
//    pearltrees/symbaloo/edublogs/kidblog/formative/
//    topworksheets/worksheetworks/twinkl.co.uk/
//    primaryresources.co.uk) leaked scheme-less.
{
  for (const t of ['مفتاح التوقيع: 1234', 'Geheimschlüssel: 1234',
    'Privatschlüssel: 1234', 'Hauptpasswort: 1234',
    'Tresorpasswort: 1234', 'entry code: 1234',
    'vault code: 1234', 'upload key: 1234', 'puk code: 1234',
    'PUK: 1234', 'Gerätepasswort: 1234',
    'Bildschirmsperre: 1234', 'Entsperrmuster: 1234',
    'رمز قفل الشاشة: 1234', 'بيانات تسجيل الدخول: 1234'])
    assert.ok(!/1234/.test(redactLinks(t)),
      `redacted: ${t} -> ${redactLinks(t)}`);
  assert.equal(redactLinks('entry code is required'),
    'entry code is required');
  const hosts = ['plickers.com/abdo', 'wheelofnames.com/abdo',
    'classroomscreen.com/abdo', 'flippity.net/abdo',
    'abcya.com/abdo', 'coolmathgames.com/abdo',
    'funbrain.com/abdo', 'poki.com/abdo', 'crazygames.com/abdo',
    'toytheater.com/abdo', 'bouncyballs.org/abdo',
    'online-stopwatch.com/abdo', 'stopwatch.online/abdo',
    'random.org/abdo', 'wheeldecide.com/abdo',
    'pickerwheel.com/abdo', 'spinthewheel.app/abdo',
    'factile.com/abdo', 'baamboozle.com/abdo',
    'learningapps.org/abdo', 'h5p.org/abdo', 'genial.ly/abdo',
    'sutori.com/abdo', 'storybird.com/abdo',
    'pearltrees.com/abdo', 'symbaloo.com/abdo',
    'edublogs.org/abdo', 'kidblog.org/abdo',
    'formative.com/abdo', 'topworksheets.com/abdo',
    'worksheetworks.com/abdo', 'twinkl.co.uk/abdo',
    'primaryresources.co.uk/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums: weekly أرسلت الخطة/تم الرفع/uploaded/
//    بعت الخطة/رفعت الخطة/submitted the plan reset to not_sent
//    (resend risk), returned with comments likewise, اتقبلت
//    likewise; staff تأخر عن الحصة الأولى/وصل بعد بداية الدوام/
//    came after start showed absence and مشي قبل نهاية الدوام/
//    left before end of day likewise; absence parental/
//    maternity/paternity/childcare leave, إجازة أبوة/ابنه عيان/
//    إجازة جنازة/إجازة رعاية طفل undefined; scope 26–30 حصة
//    (ستة وعشرون…ثلاثون, sechsundzwanzig…dreißig, twenty-six…
//    thirty) undefined; complaint reconciled/تم التصالح/
//    beigelegt counted pending; action أنجزت بالكامل/done and
//    dusted/خلصت تماما/تمت بنجاح counted active; note طلاب
//    الصف/أولياء أمور الطلاب/Eltern der Schüler vanished from
//    the student tab, فصول المدرسة/Klassen der Schule from
//    the class tab. (half-day + cancelled untouched.)
{
  for (const s of ['أرسلت الخطة', 'تم الرفع', 'uploaded',
    'بعت الخطة', 'رفعت الخطة', 'submitted the plan',
    'plan submitted'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'sent', s);
  assert.equal(normalizeWeeklyPlanStatus('returned with comments'), 'issue');
  assert.equal(normalizeWeeklyPlanStatus('اتقبلت'), 'confirmed');
  for (const s of ['تأخر عن الحصة الأولى', 'وصل بعد بداية الدوام',
    'came after start'])
    assert.equal(normalizeStaffAttendanceType(s), 'late_arrival', s);
  for (const s of ['مشي قبل نهاية الدوام', 'left before end of day'])
    assert.equal(normalizeStaffAttendanceType(s), 'early_leave', s);
  for (const s of ['parental leave', 'maternity leave',
    'paternity leave', 'childcare leave', 'إجازة أبوة',
    'ابنه عيان', 'إجازة جنازة', 'إجازة رعاية طفل'])
    assert.equal(normalizeAbsenceStatus(s), 'excused', s);
  assert.equal(normalizeAbsenceStatus('بدون عذر'), 'unexcused');
  for (const s of ['ستة وعشرون حصة', 'sechsundzwanzig Stunden',
    'twenty-six lessons', '26 حصة', 'سبعة وعشرون حصة',
    'siebenundzwanzig Stunden', 'twenty-seven lessons',
    'ثمانية وعشرون حصة', 'achtundzwanzig Stunden',
    'تسعة وعشرون حصة', 'neunundzwanzig Stunden',
    'ثلاثون حصة', 'dreißig Stunden', 'thirty lessons',
    '30 حصة'])
    assert.equal(normalizeAbsenceScope(s), 'lesson_based', s);
  for (const s of ['تم التصالح', 'reconciled', 'beigelegt',
    'gütlich beigelegt', 'اتصالحوا', 'تمت المصالحة'])
    assert.equal(isParentComplaintResolved({ status: s }), true, s);
  for (const s of ['أنجزت بالكامل', 'done and dusted',
    'خلصت تماما', 'تمت بنجاح'])
    assert.equal(isActionPlanActive({ status: s }), false, s);
  assert.equal(isActionPlanActive({ status: 'قيد المتابعة' }), true);
  for (const s of ['طلاب الصف', 'طالبات الصف',
    'Schüler der Klasse', 'Schülerinnen der Klasse',
    'أطفال الصف', 'Kinder der Klasse', 'أولياء أمور الطلاب',
    'Eltern der Schüler', 'أولياء الأمور والطلاب'])
    assert.equal(normalizeSchoolNoteType(s), 'student', s);
  for (const s of ['فصول المدرسة', 'Klassen der Schule',
    'صفوف المدرسة', 'مجموعات المدرسة', 'فصول وصفوف المدرسة',
    'Schulklassen', 'alle Klassen', 'كل الفصول'])
    assert.equal(normalizeSchoolNoteType(s), 'class', s);
  const ss: any = sanitizeSchoolSettings({
    weeklyPlanStatuses: [
      { id: 'w1', status: 'أرسلت الخطة' },
      { id: 'w2', status: 'uploaded' },
      { id: 'w3', status: 'returned with comments' },
      { id: 'w4', status: 'اتقبلت' },
    ],
    stageReports: [
      { id: 'r1', status: 'تم الرفع' },
      { id: 'r2', status: 'submitted the plan' },
    ],
    staffAttendanceRecords: [
      { id: 'a1', type: 'تأخر عن الحصة الأولى', absenceScope: 'ستة وعشرون حصة', absenceStatus: 'إجازة أبوة' },
      { id: 'a2', type: 'left before end of day', absenceScope: 'sechsundzwanzig Stunden', absenceStatus: 'maternity leave' },
      { id: 'a3', type: 'مشي قبل نهاية الدوام', absenceScope: '26 حصة', absenceStatus: 'parental leave' },
      { id: 'a4', type: 'غياب', absenceStatus: 'بدون عذر' },
    ],
    parentComplaints: [{ id: 'c1', status: 'reconciled' }],
    actionPlans: [
      { id: 'p1', status: 'أنجزت بالكامل' },
      { id: 'p2', status: 'قيد المتابعة' },
    ],
  });
  assert.deepEqual(ss.weeklyPlanStatuses.map((w: any) => w.status),
    ['sent', 'sent', 'issue', 'confirmed']);
  assert.deepEqual(ss.stageReports.map((r: any) => r.status),
    ['sent', 'sent']);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.type),
    ['late_arrival', 'early_leave', 'early_leave', 'absence']);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.absenceScope),
    ['lesson_based', 'lesson_based', 'lesson_based', undefined]);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.absenceStatus),
    ['excused', 'excused', 'excused', 'unexcused']);
  assert.deepEqual(ss.parentComplaints.map((c: any) => c.status), ['resolved']);
  assert.deepEqual(ss.actionPlans.map((p: any) => p.status),
    ['RESOLVED', 'ACTIVE']);
}

// 5) Settings search against the REAL SettingsView keyword
//    strings: night mode, مسح الكاش/cache leeren, ربط الواتساب/
//    whatsapp verbinden, farbe ändern, font size, handy
//    synchronisieren, banküberweisung, dateien herunterladen,
//    eltern nummern, stundenzeiten, تغيير الاسم/name ändern,
//    حساب جوجل/google konto never matched.
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const sync = 'sync devices pair pin qr مزامنة أجهزة ربط رمز اقتران';
  const files = 'files downloads pdf certificates worksheets archive folder ملفات محملة شهادات أرشيف طباعة';
  const pay = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const msg = 'messages whatsapp templates parent homework attendance zapfast external app desktop رسائل قوالب واتساب أولياء أمور زاب فاست كمبيوتر';
  const cloud = 'cloud google firebase homework online domain sync sha1 سحابة واجبات أونلاين جوجل دومين';
  const theme = 'theme appearance color accent dark light amoled tinted language arabic english german ثيم لون مظهر داكن فاتح لغة عربي';
  const profile = 'profile teacher name email schedule hours currency ملف شخصي اسم معلم ساعات عمل عملة';
  const school = 'school hod periods arrival departure schedule مدرسة قسم حصص حضور انصراف جدول';
  const contacts = 'contacts google android unify klasse phone mom جهات اتصال أرقام هواتف توحيد';
  const repair = 'repair maintenance health cleanup duplicate إصلاح صيانة فحص سلامة تنظيف مكرر';
  const cases: Array<[string, string]> = [
    [theme, 'night mode'],
    [repair, 'مسح الكاش'], [repair, 'cache leeren'],
    [msg, 'ربط الواتساب'], [msg, 'whatsapp verbinden'],
    [theme, 'farbe ändern'], [theme, 'font size'],
    [sync, 'handy synchronisieren'],
    [pay, 'banküberweisung'],
    [files, 'dateien herunterladen'],
    [contacts, 'eltern nummern'],
    [school, 'stundenzeiten'],
    [profile, 'تغيير الاسم'], [profile, 'name ändern'],
    [cloud, 'حساب جوجل'], [cloud, 'google konto'],
  ];
  for (const [kw, q] of cases)
    assert.ok(matchesSettingsSearch(item(kw) as any, q), `${q} -> ${kw}`);
}

// 6) CSV: CJK punctuation (〃〈〉《》「」『』〔〕〖〗〘〙〚〛〜
//    〝〞〟), fullwidth punctuation (＂＃％＇＊＋－＜＝＞＠＾｛｝
//    ！：；) and Arabic punctuation (؟،؛؍؎؏؝؞) split the row
//    unquoted into a fresh formula cell / hid a leading formula
//    starter; Unicode spaces (NBSP/ogham/en/em/thin/hair/
//    narrow-NBSP/medium-math/ideographic) split the CSV row
//    unquoted and survived ICS text as blank spoofing instead
//    of a plain space.
{
  const delims = [...'〃〈〉《》「」『』〔〕〖〗〘〙〚〛〜〝〞〟',
    ...'＂＃％＇＊＋－＜＝＞＠＾｛｝', ...'؟،؛؍؎؏؝؞'];
  for (const d of delims)
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`, d);
  const prefixes = [...'〃《》「」『』〔〕〖〗〘〙〚〛〜〝〞〟',
    ...'！＂＃％＇：；＾', ...'؟؛'];
  for (const d of prefixes)
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`, d);
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0x00A0, 0x1680, 0x2000, 0x2001, 0x2002,
    0x2003, 0x2004, 0x2005, 0x2006, 0x2007, 0x2008, 0x2009,
    0x200A, 0x202F, 0x205F, 0x3000]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeIcsText(`a${d}b`), 'a b', cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: sign/media symbols typed plain (🚾 WC,
//    ♈ aries, ☮ peace, ✝ cross, ☪ crescent, 🕉 om, ✡ star,
//    ♿ wheelchair, 🚹 men, 🚺 women, 🚻 restroom, 🚼 baby,
//    🛂 passport, ⚠ warning, ⛔ no entry, 🚫 prohibited,
//    ☢ radioactive, ☣ biohazard, ⬆ up, ⬇ down, ➡ right,
//    ⬅ left, 🔼 up, 🔽 down, ▶ play, ⏸ pause, ⏹ stop,
//    ⏺ record, ⏭ next, ⏮ previous, 🔀 shuffle, 🔁 repeat,
//    🔂 repeat one) read as wrong password — no NFKC
//    decomposition reaches them.
{
  const words: Array<[string, string]> = [['🚾', 'WC'],
    ['♈', 'aries'], ['☮️', 'peace'], ['✝️', 'cross'],
    ['☪️', 'crescent'], ['🕉️', 'om'], ['✡️', 'star'],
    ['♿', 'wheelchair'], ['🚹', 'men'], ['🚺', 'women'],
    ['🚻', 'restroom'], ['🚼', 'baby'], ['🛂', 'passport'],
    ['⚠️', 'warning'], ['⛔', 'no entry'], ['🚫', 'prohibited'],
    ['☢️', 'radioactive'], ['☣️', 'biohazard'], ['⬆️', 'up'],
    ['⬇️', 'down'], ['➡️', 'right'], ['⬅️', 'left'],
    ['🔼', 'up'], ['🔽', 'down'], ['▶️', 'play'],
    ['⏸️', 'pause'], ['⏹️', 'stop'], ['⏺️', 'record'],
    ['⏭️', 'next'], ['⏮️', 'previous'], ['🔀', 'shuffle'],
    ['🔁', 'repeat'], ['🔂', 'repeat one']];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: an ordinal-of date (21st of
//    December 2025), a hyphen/slash month-name date
//    (21-Dec-2025 / 21/Dec/2025), a year-first month-name date
//    (2025 December 21), an Arabic الساعة day-part after a
//    numeric date (21/12/2025 الساعة 10 مساء read midnight)
//    and a spelled Arabic hour (21 ديسمبر 2025 الساعة العاشرة)
//    let a stale copy win merges; impossible dates/times must
//    still fall back.
{
  const fb = 12345;
  const midnight = new Date(2025, 11, 21).getTime();
  assert.equal(parseUpdatedAt('21st of December 2025', fb), midnight);
  assert.equal(parseUpdatedAt('21-Dec-2025', fb), midnight);
  assert.equal(parseUpdatedAt('21/Dec/2025', fb), midnight);
  assert.equal(parseUpdatedAt('2025 December 21', fb), midnight);
  assert.equal(parseUpdatedAt('21/12/2025 الساعة 10 مساء', fb),
    new Date(2025, 11, 21, 22, 0).getTime());
  assert.equal(parseUpdatedAt('21 ديسمبر 2025 الساعة العاشرة', fb),
    new Date(2025, 11, 21, 10, 0).getTime());
  assert.equal(parseUpdatedAt('31st of February 2025', fb), fb);
  assert.equal(parseUpdatedAt('31-Feb-2025', fb), fb);
  assert.equal(parseUpdatedAt('21/12/2025 الساعة 13 مساء', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round50SettingsMcp20261221: all checks passed');
