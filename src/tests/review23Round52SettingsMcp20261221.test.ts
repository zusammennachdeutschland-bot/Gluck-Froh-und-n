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

/** Review23 ROUND52 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round52SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: heave-ho/ousted spellings (given the
//    heave-ho/heaved out/thrown to the curb/cast away/deported/
//    ousted/struck from the register/kicked out for good/
//    اترفد/رفدته/فصلته/طرد نهائي/rausgeflogen/ausgeschlossen/
//    exmatrikuliert/weg für immer/endgültig ausgewiesen)
//    restored live; break/leave spellings (on a break/taking a
//    break/in hibernation/on leave/beurlaubt/im Urlaub/ruht/
//    في إجازة/في استراحة/نايم دلوقتي/غايب مؤقتا) restored
//    active; ousted/deported/on-break flags+stamps likewise;
//    تمام يا فندم/حاضر يا باشا/من عينيا/على راسي/affirmative
//    sir/aber gewiss/ja doch boolish live. Mirrored in hod.
{
  const deleted = ['given the heave-ho', 'heaved out',
    'thrown to the curb', 'cast away', 'deported', 'ousted',
    'struck from the register', 'kicked out for good',
    'expelled for good', 'اترفد', 'رفدته', 'فصلته',
    'طرد نهائي', 'مطرود نهائيا', 'rausgeflogen',
    'ausgeschlossen', 'exmatrikuliert', 'weg für immer',
    'für immer weg', 'endgültig ausgewiesen',
    'dauerhaft ausgeschlossen'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['on a break', 'taking a break',
    'in hibernation', 'on leave', 'temporarily away',
    'away for now', 'beurlaubt', 'im urlaub', 'ruht',
    'vorübergehend weg', 'zeitweise abwesend', 'في إجازة',
    'في اجازة', 'في أجازة', 'في استراحة', 'استراحة مؤقتة',
    'نايم دلوقتي', 'واقف شوية', 'غايب مؤقتا'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const f of ['isOusted', 'ousted', 'isDeported', 'deported',
    'isExpelledForGood', 'expelledForGood']) {
    assert.equal(normalizeArchivedState({ [f]: true }).deleted, true, f);
    assert.equal(isHodRecordDeleted({ [f]: true }), true, `hod ${f}`);
  }
  for (const f of ['oustedAt', 'deportedAt', 'expelledForGoodAt']) {
    assert.equal(normalizeArchivedState({ [f]: '2026-12-01' }).deleted, true, f);
    assert.equal(isHodRecordDeleted({ [f]: '2026-12-01' }), true, `hod ${f}`);
  }
  for (const f of ['isOnBreak', 'onBreak', 'isResting', 'resting',
    'isOnLeave', 'onLeave'])
    assert.equal(normalizeArchivedState({ [f]: true }).archived, true, f);
  for (const f of ['onBreakAt', 'restingAt', 'onLeaveAt'])
    assert.equal(normalizeArchivedState({ [f]: '2026-12-01' }).archived, true, f);
  for (const v of ['تمام يا فندم', 'ماشي يا فندم', 'حاضر يا باشا',
    'ايوه يا باشا', 'تمام يا باشا', 'من عينيا', 'على راسي',
    'حاضرين', 'موافقين', 'affirmative sir', 'yes maam',
    'aber gewiss', 'gewiss doch', 'na klar doch', 'oh ja',
    'ja doch', 'freilich ja', 'selbstverständlich ja',
    'you got it boss', 'sure can do']) {
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
    assert.equal(isHodRecordDeleted({ deleted: v }), true, `hod ${v}`);
  }
  assert.equal(normalizeArchivedState({ deleted: 'لا لا لا' }).deleted, false);
  assert.equal(normalizeArchivedState({ isOnBreak: false }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'ousted' },
      { id: 's2', name: 'B', status: 'اترفد' },
      { id: 's3', name: 'C', status: 'on a break' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
}

// 2) MCP keys: East-Asian/NZ/South-Asian bank accounts
//    (mizuho/mufg/smbc/rakutenBank/kbKookmin/shinhan/woori/
//    hanaBank/nhBank/icbc/ccb/bankOfChina/
//    bankOfCommunications/postalSavings/pingAn/citic/
//    everbright/minsheng/spdb/hangSeng/ctbc/cathayUnited/esun/
//    fubon/huaNan/landBank/changHwa/kiwibank/asb/bnz/hbl/ubl/
//    mcb/bankAlfalah/meezan/dutchBangla/bracBank/
//    commercialBank/sampath) survived; *Name keys stay anchored.
{
  const banks = ['mizuho', 'mufg', 'smbc', 'rakutenBank',
    'kbKookmin', 'shinhan', 'woori', 'hanaBank', 'nhBank',
    'icbc', 'ccb', 'bankOfChina', 'bankOfCommunications',
    'postalSavings', 'pingAn', 'citic', 'everbright',
    'minsheng', 'spdb', 'hangSeng', 'ctbc', 'cathayUnited',
    'esun', 'fubon', 'huaNan', 'landBank', 'changHwa',
    'kiwibank', 'asb', 'bnz', 'hbl', 'ubl', 'mcb',
    'bankAlfalah', 'meezan', 'dutchBangla', 'bracBank',
    'commercialBank', 'sampath'];
  const leak = banks.map((b) => `${b}Account`);
  const obj: any = { name: 'keep', accountName: 'keep' };
  leak.forEach((k) => { obj[k] = 'x'; });
  banks.forEach((b) => { obj[`${b}Name`] = 'keep'; });
  const out: any = stripCreds(obj);
  for (const k of leak) assert.ok(!(k in out), `${k} stripped`);
  for (const b of banks) assert.equal(out[`${b}Name`], 'keep', b);
  assert.equal(out.accountName, 'keep');
}

// 3) MCP free text: keypad/router labels (keypad code/entry/
//    pin, garage door/opener code, remote/fob code, smart/door
//    lock code, Routerpasswort/Netzwerkpasswort/
//    Türschlosscode/Garagentorcode/Fernbedienungscode,
//    رمز الريموت/كود الريموت/رمز باب الجراج/كلمة سر الشبكة/
//    باسورد الشبكة) leaked whole; tutoring/parent/booking
//    hosts (wyzant/varsitytutors/preply/italki/cambly/
//    superprof/tutorful/mytutor/gostudent/lingoda/chatterbug/
//    verbling/amazingtalker/nativecamp/brightwheel/procare/
//    storypark/classtag/treatwell/planity/opentable/resy/
//    square.site) leaked scheme-less.
{
  for (const t of ['keypad code: 1234', 'keypad entry: 1234',
    'keypad pin: 1234', 'garage door code: 1234',
    'garage opener code: 1234', 'opener code: 1234',
    'remote code: 1234', 'fob code: 1234',
    'key fob code: 1234', 'smart lock code: 1234',
    'door lock code: 1234', 'Routerpasswort: 1234',
    'Netzwerkpasswort: 1234', 'Türschlosscode: 1234',
    'Garagentorcode: 1234', 'Fernbedienungscode: 1234',
    'رمز الريموت: 1234', 'كود الريموت: 1234',
    'رمز باب الجراج: 1234', 'كلمة سر الشبكة: 1234',
    'باسورد الشبكة: 1234'])
    assert.ok(!/1234/.test(redactLinks(t)),
      `redacted: ${t} -> ${redactLinks(t)}`);
  assert.equal(redactLinks('keypad code is required'),
    'keypad code is required');
  const hosts = ['wyzant.com/abdo', 'varsitytutors.com/abdo',
    'preply.com/abdo', 'italki.com/abdo', 'cambly.com/abdo',
    'superprof.com/abdo', 'tutorful.co.uk/abdo',
    'mytutor.co.uk/abdo', 'gostudent.org/abdo',
    'lingoda.com/abdo', 'chatterbug.com/abdo',
    'verbling.com/abdo', 'amazingtalker.com/abdo',
    'nativecamp.net/abdo', 'brightwheel.com/abdo',
    'procare.com/abdo', 'storypark.com/abdo',
    'classtag.com/abdo', 'treatwell.com/abdo',
    'planity.com/abdo', 'opentable.com/abdo', 'resy.com/abdo',
    'square.site/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading + backup
//    sanitizeSchoolSettings): weekly الخطة اتبعتت للمشرف/بعتها
//    خلاص/plan sent/تم رفع الخطة reset to not_sent (resend
//    risk), رجعت بملاحظات/returned with corrections likewise,
//    المشرف أكد الاستلام likewise; staff وصلت متأخرة عن
//    الدوام/تأخرت عن الحصة الأولى showed absence and روحت
//    قبل نهاية الدوام/ging vor Feierabend likewise; absence
//    childcare emergency/أمر عائلي/وفاة الجدة/medical
//    appointment/موعد طبي/Arzttermin/بنته مريضة undefined;
//    scope periods/فترات/Arabic-digit counts undefined;
//    complaint تمت معالجة الشكوى/complaint closed counted
//    pending; action خلصت المهمة/job done counted active;
//    note أطفال الفصل/Schüler der Klassen vanished from the
//    student tab, جميع المجموعات/alle Klassen und Gruppen
//    from the class tab. (half-day + cancelled untouched.)
{
  for (const s of ['الخطة اتبعتت للمشرف', 'بعتها خلاص',
    'أرسلتها خلاص', 'plan sent', 'sent the plan',
    'الخطة مرسلة للمشرف', 'تم رفع الخطة', 'الخطة اترفعت',
    'plan hochgeladen'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'sent', s);
  for (const s of ['رجعت بملاحظات', 'فيها تعديلات',
    'returned with corrections', 'sent back for corrections'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
  for (const s of ['المشرف أكد الاستلام', 'supervisor confirmed'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'confirmed', s);
  for (const s of ['وصلت متأخرة عن الدوام', 'تأخرت عن الحصة الأولى',
    'دخلت بعد بداية الحصة', 'kam zu spät zur Arbeit',
    'arrived after the bell', 'حضرت بعد الجرس'])
    assert.equal(normalizeStaffAttendanceType(s), 'late_arrival', s);
  for (const s of ['روحت قبل نهاية الدوام', 'انصرفت قبل الموعد',
    'مشيت قبل نهاية الدوام', 'ging vor Feierabend',
    'left before closing'])
    assert.equal(normalizeStaffAttendanceType(s), 'early_leave', s);
  for (const s of ['childcare emergency', 'family matter',
    'أمر عائلي', 'شأن عائلي', 'وفاة الجدة', 'وفاة الجد',
    'إجازة وفاة قريب', 'medical appointment', 'موعد طبي',
    'عنده موعد عند الدكتور', 'Arzttermin',
    'doctor appointment', 'dental appointment', 'موعد أسنان',
    'بنته مريضة', 'ابنه مريض'])
    assert.equal(normalizeAbsenceStatus(s), 'excused', s);
  assert.equal(normalizeAbsenceStatus('بدون عذر'), 'unexcused');
  for (const s of ['5 periods', 'five periods', '5 فترات',
    'خمس فترات', 'فترة', 'periods', '2 periods', 'one period',
    'single lesson', 'a single lesson', 'حصة واحدة بس',
    'nur eine einzige Stunde', '٥ حصص', '٥ فترات'])
    assert.equal(normalizeAbsenceScope(s), 'lesson_based', s);
  for (const s of ['تمت معالجة الشكوى', 'الشكوى اتحلت',
    'اتحلت الشكوى', 'complaint closed', 'complaint resolved',
    'beschwerde erledigt', 'تم غلق الشكوى'])
    assert.equal(isParentComplaintResolved({ status: s }), true, s);
  for (const s of ['خلصت المهمة', 'أنهيت المهمة',
    'تم تنفيذ المهمة', 'mission accomplished',
    'work completed', 'job done', 'اكتملت تماما',
    'المهمة خلصت', 'aufgabe abgeschlossen'])
    assert.equal(isActionPlanActive({ status: s }), false, s);
  assert.equal(isActionPlanActive({ status: 'قيد المتابعة' }), true);
  for (const s of ['أطفال الفصل', 'طلاب الفصول',
    'Schüler der Klassen', 'Kinder der Klassen', 'تلاميذ الفصول'])
    assert.equal(normalizeSchoolNoteType(s), 'student', s);
  for (const s of ['جميع المجموعات', 'alle Klassen und Gruppen',
    'sämtliche Gruppen', 'كل الصفوف', 'فصول المدرسة كلها'])
    assert.equal(normalizeSchoolNoteType(s), 'class', s);
  const ss: any = sanitizeSchoolSettings({
    weeklyPlanStatuses: [
      { id: 'w1', status: 'الخطة اتبعتت للمشرف' },
      { id: 'w2', status: 'plan sent' },
      { id: 'w3', status: 'رجعت بملاحظات' },
      { id: 'w4', status: 'المشرف أكد الاستلام' },
    ],
    stageReports: [
      { id: 'r1', status: 'بعتها خلاص' },
      { id: 'r2', status: 'تم رفع الخطة' },
    ],
    staffAttendanceRecords: [
      { id: 'a1', type: 'وصلت متأخرة عن الدوام', absenceScope: '5 periods', absenceStatus: 'childcare emergency' },
      { id: 'a2', type: 'روحت قبل نهاية الدوام', absenceScope: '٥ حصص', absenceStatus: 'موعد طبي' },
      { id: 'a3', type: 'ging vor Feierabend', absenceScope: 'خمس فترات', absenceStatus: 'Arzttermin' },
      { id: 'a4', type: 'غياب', absenceStatus: 'بدون عذر' },
    ],
    parentComplaints: [{ id: 'c1', status: 'تمت معالجة الشكوى' }],
    actionPlans: [
      { id: 'p1', status: 'job done' },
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
//    strings: عمل نسخة احتياطية, مسح كل حاجة, تغيير الثيم,
//    إرسال رسالة واتساب, ربط جوجل, تعديل الاسم, تحويل
//    الأموال, daten sichern, passwort ändern, sprache
//    wechseln, wecker stellen, دمج المكررات never matched.
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const backup = 'backup restore export import data health cleanup reset delete نسخ احتياطي استعادة بيانات حذف تنظيف';
  const pay = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const msg = 'messages whatsapp templates parent homework attendance zapfast external app desktop رسائل قوالب واتساب أولياء أمور زاب فاست كمبيوتر';
  const cloud = 'cloud google firebase homework online domain sync sha1 سحابة واجبات أونلاين جوجل دومين';
  const theme = 'theme appearance color accent dark light amoled tinted language arabic english german ثيم لون مظهر داكن فاتح لغة عربي';
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const profile = 'profile teacher name email schedule hours currency ملف شخصي اسم معلم ساعات عمل عملة';
  const repair = 'repair maintenance health cleanup duplicate إصلاح صيانة فحص سلامة تنظيف مكرر';
  const danger = 'danger erase wipe reset delete clear منطقة الخطر مسح حذف إعادة تعيين';
  const cases: Array<[string, string]> = [
    [backup, 'عمل نسخة احتياطية'], [danger, 'مسح كل حاجة'],
    [theme, 'تغيير الثيم'], [msg, 'إرسال رسالة واتساب'],
    [cloud, 'ربط جوجل'], [profile, 'تعديل الاسم'],
    [pay, 'تحويل الأموال'], [backup, 'daten sichern'],
    [danger, 'passwort ändern'], [theme, 'sprache wechseln'],
    [notif, 'wecker stellen'], [repair, 'دمج المكررات'],
  ];
  for (const [kw, q] of cases)
    assert.ok(matchesSettingsSearch(item(kw) as any, q), `${q} -> ${kw}`);
}

// 6) CSV: script punctuation (Armenian U+055A–055F/0589,
//    Hebrew U+05C0/05C3/05C6/05F3/05F4, Syriac U+0700–070D,
//    Ethiopic U+1360–1368, Mongolian U+1800–180A, Myanmar/
//    Khmer/Ogham/Greek/Arabic-percent/CJK-remainder marks)
//    split the row unquoted into a fresh formula cell / hid a
//    leading formula starter. ICS: private-use glyphs
//    (U+E000–F8FF and the supplementary planes) survived as
//    blank/icon-font spoofing.
{
  const cps = [
    ...Array.from({ length: 6 }, (_, i) => 0x055A + i), 0x0589,
    0x05C0, 0x05C3, 0x05C6, 0x05F3, 0x05F4,
    ...Array.from({ length: 14 }, (_, i) => 0x0700 + i),
    ...Array.from({ length: 9 }, (_, i) => 0x1360 + i),
    ...Array.from({ length: 11 }, (_, i) => 0x1800 + i),
    0x104A, 0x104B, 0x17D4, 0x17D5, 0x17D6, 0x169B, 0x169C,
    0x037E, 0x066A, 0x066B, 0x066C, 0x066D, 0x06DE, 0x06E9,
    0x3004, 0x3005, 0x3006, 0x3007, 0x3020, 0x3030, 0x3036,
    0x303D,
  ];
  for (const cp of cps) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0xE000, 0xE001, 0xF8FF, 0xF0000, 0xFFFFD,
    0x100000, 0x10FFFD])
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: zodiac/chess/suit/music/planet symbols
//    typed plain (♉ taurus … ♓ pisces, ♔/♚ king, ♕/♛ queen,
//    ♖/♜ rook, ♗/♝ bishop, ♘/♞ knight, ♙/♟ pawn, ♠ spade,
//    ♥/♡ heart, ♦/♢ diamond, ♣/♧ club, ♩ quarter note,
//    ♪ note, ♫/♬ music, ♭ flat, ♮ natural, ♯ sharp,
//    𝄞 treble clef, 𝄢 bass clef, ☿ mercury, ♀ venus,
//    ♂ mars, ♃ jupiter, ♄ saturn, ♅ uranus, ♆ neptune,
//    ♇ pluto, ☯ yin yang) read as wrong password — no NFKC
//    decomposition reaches them, and ♥ folded to ❤ only after
//    ❤ had already folded to heart.
{
  const words: Array<[string, string]> = [
    ['♉', 'taurus'], ['♊', 'gemini'], ['♋', 'cancer'],
    ['♌', 'leo'], ['♍', 'virgo'], ['♎', 'libra'],
    ['♏', 'scorpio'], ['♐', 'sagittarius'],
    ['♑', 'capricorn'], ['♒', 'aquarius'], ['♓', 'pisces'],
    ['♔', 'king'], ['♚', 'king'], ['♕', 'queen'],
    ['♛', 'queen'], ['♖', 'rook'], ['♜', 'rook'],
    ['♗', 'bishop'], ['♝', 'bishop'], ['♘', 'knight'],
    ['♞', 'knight'], ['♙', 'pawn'], ['♟', 'pawn'],
    ['♠', 'spade'], ['♥', 'heart'], ['♡', 'heart'],
    ['♦', 'diamond'], ['♢', 'diamond'], ['♣', 'club'],
    ['♧', 'club'], ['♩', 'quarter note'], ['♪', 'note'],
    ['♫', 'music'], ['♬', 'music'], ['♭', 'flat'],
    ['♮', 'natural'], ['♯', 'sharp'], ['𝄞', 'treble clef'],
    ['𝄢', 'bass clef'], ['☿', 'mercury'], ['♀', 'venus'],
    ['♂', 'mars'], ['♃', 'jupiter'], ['♄', 'saturn'],
    ['♅', 'uranus'], ['♆', 'neptune'], ['♇', 'pluto'],
    ['☯', 'yin yang'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: a compact date (20251221 /
//    21122025 / 12212025, Arabic digits, with a compact time)
//    parsed as a 1970 epoch-ms stamp and lost every merge,
//    and underscore/space-separated (2025_12_21 / 21 12 2025)
//    or Arabic-month slash (21/ديسمبر/2025) dates fell back
//    to "now". Impossible compact dates must still fall back.
{
  const fb = 12345;
  const midnight = new Date(2025, 11, 21).getTime();
  assert.equal(parseUpdatedAt('20251221', fb), midnight);
  assert.equal(parseUpdatedAt(20251221, fb), midnight);
  assert.equal(parseUpdatedAt('21122025', fb), midnight);
  assert.equal(parseUpdatedAt('12212025', fb), midnight);
  assert.equal(parseUpdatedAt('٢٠٢٥١٢٢١', fb), midnight);
  assert.equal(parseUpdatedAt('20251221T220000', fb),
    new Date(2025, 11, 21, 22, 0).getTime());
  assert.equal(parseUpdatedAt('20251221T2200', fb),
    new Date(2025, 11, 21, 22, 0).getTime());
  assert.equal(parseUpdatedAt('20251221 22:00', fb),
    new Date(2025, 11, 21, 22, 0).getTime());
  assert.equal(parseUpdatedAt('2025_12_21', fb), midnight);
  assert.equal(parseUpdatedAt('21_12_2025', fb), midnight);
  assert.equal(parseUpdatedAt('2025 12 21', fb), midnight);
  assert.equal(parseUpdatedAt('21 12 2025', fb), midnight);
  assert.equal(parseUpdatedAt('21/ديسمبر/2025', fb), midnight);
  assert.equal(parseUpdatedAt('21-ديسمبر-2025', fb), midnight);
  assert.equal(parseUpdatedAt('01022025', fb),
    new Date(2025, 1, 1).getTime());
  assert.equal(parseUpdatedAt('20251301', fb), fb);
  assert.equal(parseUpdatedAt('20250231', fb), fb);
  assert.equal(parseUpdatedAt('32122025', fb), fb);
  assert.equal(parseUpdatedAt('20251221T246000', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round52SettingsMcp20261221: all checks passed');
