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

/** Review23 ROUND70 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round70SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: enrollment/registration withdrawn,
//    student dismissed permanently, تم شطب قيد الطالب/حذف
//    ملف الطالب نهائيا, registrierung storniert/
//    mitgliedschaft/profil gelöscht endgültig restored
//    live; väter-/mutterschafts-/krankheits-/
//    erholungs-/jahres-/resturlaub restored active;
//    بدون شك/طبعاً طبعاً/مليون في المية/zweifellos/ohne
//    zweifel/ganz/absolut sicher/bestimmt/hundert
//    prozent/100% boolish live. Mirrored hod.
{
  const deleted = ['enrollment withdrawn permanently',
    'registration withdrawn permanently',
    'student dismissed permanently',
    'تم شطب قيد الطالب نهائيا', 'تم حذف ملف الطالب نهائيا',
    'registrierung storniert endgültig',
    'mitgliedschaft gelöscht endgültig',
    'profil gelöscht endgültig'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['väterurlaub', 'mutterschaftsurlaub',
    'krankheitsurlaub', 'erholungsurlaub', 'jahresurlaub',
    'resturlaub'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const v of ['بدون شك', 'طبعاً طبعاً',
    'مليون في المية', 'zweifellos', 'ohne zweifel',
    'ganz sicher', 'absolut sicher', 'bestimmt',
    'hundert prozent', '100%']) {
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
    assert.equal(isHodRecordDeleted({ deleted: v }), true, `hod ${v}`);
  }
  // neighbors: R69 still holds, negatives stay live/active
  assert.equal(normalizeArchivedState({ status: 'admission cancelled permanently' }).deleted, true);
  assert.equal(isHodRecordDeleted({ status: 'konto deaktiviert endgültig' }), true);
  assert.equal(normalizeArchivedState({ deleted: 'لا لا لا' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'enrollment withdrawn permanently' },
      { id: 's2', name: 'B', status: 'تم شطب قيد الطالب نهائيا' },
      { id: 's3', name: 'C', status: 'väterurlaub' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
}

// 2) MCP keys: anchored Japanese regional bank accounts
//    (fukuoka/nishi/hokkoku/tohoku/hokuriku/shikoku/
//    kyushu/okinawa/kagoshima/miyazaki/oita/saga/
//    nagasaki/kumamoto/ehime/kochi/tokushima/kagawa/
//    okayama/tottori/shimane/fukui/ishikawa/toyama/
//    nagano/yamanashi/gifu/mie/shiga/nara/wakayama) and
//    generic school accounts (principal/admin/staff/
//    classroom/activity) survived; *Name anchored.
{
  const banks = ['fukuoka', 'nishi', 'hokkoku', 'tohoku',
    'hokuriku', 'shikoku', 'kyushu', 'okinawa',
    'kagoshima', 'miyazaki', 'oita', 'saga', 'nagasaki',
    'kumamoto', 'ehime', 'kochi', 'tokushima', 'kagawa',
    'okayama', 'tottori', 'shimane', 'fukui', 'ishikawa',
    'toyama', 'nagano', 'yamanashi', 'gifu', 'mie',
    'shiga', 'nara', 'wakayama'];
  const generic = ['principalAccount', 'adminAccount',
    'staffAccount', 'classroomAccount', 'activityAccount'];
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

// 3) MCP free text: club/gymnasium code and كود النادي
//    labels leaked whole; retail hosts (newegg/
//    microcenter/dillards/bhphotovideo/adorama/
//    crutchfield/sweetwater/guitarcenter/
//    musiciansfriend/quill/grainger/uline/webstaurant/
//    katom/belk) leaked scheme-less.
{
  for (const t of ['club code', 'gymnasium code', 'كود النادي'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
      `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('club code is required'),
    'club code is required');
  assert.equal(redactLinks('mosque code: 1234').includes('1234'), false);
  const hosts = ['newegg', 'microcenter', 'dillards',
    'bhphotovideo', 'adorama', 'crutchfield', 'sweetwater',
    'guitarcenter', 'musiciansfriend', 'quill', 'grainger',
    'uline', 'webstaurant', 'katom', 'belk']
    .map((h) => `${h}.com/abdo`);
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading + backup
//    sanitizeSchoolSettings / school-note sanitize): weekly
//    الخطة معايا/plan bei mir reset to not_sent, submitted
//    it likewise, فيها مشاكل/الخطة فيها مشكلة/errors in
//    plan/plan contains errors likewise; staff تأخرت ربع
//    ساعة showed absence; absence back pain/وجع ضرس/ألم
//    ظهر/التهاب أذن/otitis/conjunctivitis undefined;
//    scope أحد عشر/اثنا عشر يوما/خمسة أسابيع/eleven/
//    twelve days/five weeks/elf/zwölf Tage/fünf Wochen
//    undefined; action plan تم إنهاء الخطة/mission/work
//    complete counted active; note بخصوص/عن العيال/
//    الأطفال/about kids/children/kinderbezogene vanished
//    from the student tab.
{
  const confirmed = ['الخطة معايا', 'plan bei mir'];
  for (const s of confirmed)
    assert.equal(normalizeWeeklyPlanStatus(s), 'confirmed', s);
  const sent = ['submitted it'];
  for (const s of sent)
    assert.equal(normalizeWeeklyPlanStatus(s), 'sent', s);
  const issue = ['فيها مشاكل', 'الخطة فيها مشكلة',
    'errors in plan', 'plan contains errors'];
  for (const s of issue)
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
  const late = ['تأخرت ربع ساعة'];
  for (const s of late)
    assert.equal(normalizeStaffAttendanceType(s), 'late_arrival', s);
  const excused = ['back pain', 'وجع ضرس', 'ألم ظهر',
    'التهاب أذن', 'otitis', 'conjunctivitis'];
  for (const s of excused)
    assert.equal(normalizeAbsenceStatus(s), 'excused', s);
  assert.equal(normalizeAbsenceStatus('بدون عذر'), 'unexcused');
  const full = ['أحد عشر يوما', 'اثنا عشر يوما',
    'خمسة أسابيع', 'eleven days', 'twelve days',
    'five weeks', 'elf tage', 'zwölf tage', 'fünf wochen'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  const done = ['تم إنهاء الخطة', 'mission complete',
    'work complete'];
  for (const s of done)
    assert.equal(isActionPlanActive({ status: s }), false, s);
  assert.equal(isActionPlanActive({ status: 'قيد المتابعة' }), true);
  const noteStudent = ['بخصوص العيال', 'عن العيال',
    'بخصوص الأطفال', 'عن الأطفال', 'about kids',
    'about children', 'kinderbezogene'];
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
//    strings: إشعارات الدفع, هواتف المدرسين, تحويل الأهل,
//    جدول الأساتذة, فترات الطلاب never matched.
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const contacts = 'contacts google android unify klasse phone mom جهات اتصال أرقام هواتف توحيد';
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const school = 'school hod periods arrival departure schedule مدرسة قسم حصص حضور انصراف جدول';
  const cases: Array<[string, string]> = [
    [notif, 'إشعارات الدفع'],
    [contacts, 'هواتف المدرسين'],
    [payment, 'تحويل الأهل'],
    [school, 'جدول الأساتذة'],
    [school, 'فترات الطلاب'],
  ];
  for (const [kw, q] of cases)
    assert.ok(matchesSettingsSearch(item(kw) as any, q), `${q} -> ${kw}`);
  assert.ok(matchesSettingsSearch(item(notif) as any, 'تنبيهات الواجب'));
  assert.ok(!matchesSettingsSearch(item(notif) as any, 'تحويل الأهل'));
}

// 6) CSV: Khmer combining marks (U+17B4–17D3, U+17DD)
//    split the row unquoted into a fresh formula cell /
//    hid a leading formula starter. ICS: Ethiopic
//    Supplement/Cherokee/Ogham/Runic unassigned
//    codepoints (U+139A–139F, U+13F6/13F7/13FE/13FF,
//    U+169D–169F, U+16F9–16FF) survived as blank spoofing.
{
  const cps = [
    ...Array.from({ length: 0x20 }, (_, i) => 0x17B4 + i),
    0x17DD,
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
    ...Array.from({ length: 6 }, (_, i) => 0x139A + i),
    0x13F6, 0x13F7, 0x13FE, 0x13FF,
    ...Array.from({ length: 3 }, (_, i) => 0x169D + i),
    ...Array.from({ length: 7 }, (_, i) => 0x16F9 + i),
  ];
  for (const cp of ics)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: seedling/evergreen/cherries/
//    coconut/blueberries/melon/dumpling/shrimp/bento/
//    ramen/spaghetti/burrito/salad/salt/can symbols
//    typed plain (🌱 🌲 🍒 🥥 🫐 🍈 🥟 🍤 🍱 🍜 🍝
//    🌯 🥗 🧂 🥫) read as wrong password.
{
  const words: Array<[string, string]> = [
    ['🌱', 'seedling'], ['🌲', 'evergreen'],
    ['🍒', 'cherries'], ['🥥', 'coconut'],
    ['🫐', 'blueberries'], ['🍈', 'melon'],
    ['🥟', 'dumpling'], ['🍤', 'shrimp'], ['🍱', 'bento'],
    ['🍜', 'ramen'], ['🍝', 'spaghetti'], ['🌯', 'burrito'],
    ['🥗', 'salad'], ['🧂', 'salt'], ['🥫', 'can'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts am frühen
//    Abend, قبل النوم/bedtime/vor dem Schlafen, قبل/بعد
//    الشروق, after sunrise, vor/nach Sonnenaufgang,
//    قبل/بعد الضهر, vor Mittag fell back to "now" (DMY
//    after sunrise read noon). Impossible forms must
//    still fall back.
{
  const fb = 12345;
  assert.equal(parseUpdatedAt('2025-12-21 7:30 am frühen abend', fb),
    new Date(2025, 11, 21, 19, 30).getTime());
  for (const s of ['2025-12-21 9:30 قبل النوم',
    '2025-12-21 9:30 bedtime',
    '2025-12-21 9:30 vor dem schlafen'])
    assert.equal(parseUpdatedAt(s, fb),
      new Date(2025, 11, 21, 21, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 5:30 قبل الشروق', fb),
    new Date(2025, 11, 21, 5, 30).getTime());
  for (const s of ['2025-12-21 6:30 بعد الشروق',
    '2025-12-21 6:30 after sunrise'])
    assert.equal(parseUpdatedAt(s, fb),
      new Date(2025, 11, 21, 6, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 6:30 vor sonnenaufgang', fb),
    new Date(2025, 11, 21, 6, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 7:30 nach sonnenaufgang', fb),
    new Date(2025, 11, 21, 7, 30).getTime());
  for (const s of ['2025-12-21 11:30 قبل الضهر',
    '2025-12-21 11:30 vor mittag'])
    assert.equal(parseUpdatedAt(s, fb),
      new Date(2025, 11, 21, 11, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 1:30 بعد الضهر', fb),
    new Date(2025, 11, 21, 13, 30).getTime());
  assert.equal(parseUpdatedAt('21.12.2025 6:30 after sunrise', fb),
    new Date(2025, 11, 21, 6, 30).getTime());
  assert.equal(parseUpdatedAt('21.12.2025 9:30 قبل النوم', fb),
    new Date(2025, 11, 21, 21, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 13:30 am frühen abend', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 after sunrise', fb), fb);
  assert.equal(parseUpdatedAt('21.12.2025 ,25:30', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round70SettingsMcp20261221: all checks passed');
