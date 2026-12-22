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

/** Review23 ROUND69 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round69SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: admission cancelled, profile
//    deactivated/removed, membership suspended, account
//    frozen permanently, تم إلغاء القبول/إيقاف العضوية/
//    حذف قيد الطالب/إنهاء التعاقد/إيقاف قيد الطالب/
//    تجميد الحساب/حذف حساب الطالب نهائيا, schüler
//    exmatrikuliert/konto deaktiviert/mitgliedschaft
//    beendet endgültig restored live; new year/childbirth/
//    newborn leave + إجازة مولود/رأس السنة/ميلاد الطفل
//    restored active; jury-duty/court/foster/isolation/
//    voting/sick-child flags likewise; يقيناً/يقينا/بلا/
//    دون أدنى شك/بكل يقين/auf alle Fälle/in jedem Fall/
//    اه اكيد/آه طبعا/aber natürlich/natürlich aber
//    boolish live. Mirrored hod.
{
  const deleted = ['admission cancelled permanently',
    'profile deactivated permanently',
    'membership suspended permanently',
    'account frozen permanently',
    'profile removed permanently',
    'تم إلغاء القبول نهائيا', 'تم إيقاف العضوية نهائيا',
    'تم حذف قيد الطالب نهائيا', 'تم إنهاء التعاقد نهائيا',
    'تم إيقاف قيد الطالب نهائيا', 'تم تجميد الحساب نهائيا',
    'تم حذف حساب الطالب نهائيا',
    'schüler exmatrikuliert endgültig',
    'konto deaktiviert endgültig',
    'mitgliedschaft beendet endgültig'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['new year leave', 'childbirth leave',
    'newborn leave', 'إجازة مولود', 'إجازة رأس السنة',
    'إجازة ميلاد الطفل'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const f of ['onJuryDutyLeave', 'onCourtLeave',
    'onFosterLeave', 'onIsolationLeave', 'onVotingLeave',
    'onSickChildLeave'])
    assert.equal(normalizeArchivedState({ [f]: true }).archived, true, f);
  for (const v of ['يقيناً', 'يقينا', 'بلا أدنى شك',
    'دون أدنى شك', 'بكل يقين', 'auf alle fälle',
    'in jedem fall', 'اه اكيد', 'آه طبعا',
    'aber natürlich', 'natürlich aber']) {
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
    assert.equal(isHodRecordDeleted({ deleted: v }), true, `hod ${v}`);
  }
  // neighbors: R68 still holds, negatives stay live/active
  assert.equal(normalizeArchivedState({ status: 'enrollment revoked permanently' }).deleted, true);
  assert.equal(isHodRecordDeleted({ status: 'konto geschlossen endgültig' }), true);
  assert.equal(normalizeArchivedState({ deleted: 'لا لا لا' }).deleted, false);
  assert.equal(normalizeArchivedState({ onCourtLeave: false }).archived, false);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'admission cancelled permanently' },
      { id: 's2', name: 'B', status: 'تم تجميد الحساب نهائيا' },
      { id: 's3', name: 'C', status: 'newborn leave' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
}

// 2) MCP keys: anchored Japanese bank accounts (sumitomo/
//    mitsubishi/resona/shinsei/aozora/norinchukin/
//    shinkin/joyo/chiba/yokohama/shizuoka/hachijuni/
//    gunma/ashikaga/hyakugo/nanto/senshu/kiyo/hiroshima/
//    yamaguchi/iyo) and generic school accounts (parent/
//    guardian/library/laboratory/lab/computer/art/music/
//    sports/cafeteria/canteen/kindergarten/nursery/
//    primary/secondary/university/college/dormitory/
//    hostel) survived; *Name anchored.
{
  const banks = ['sumitomo', 'mitsubishi', 'resona',
    'shinsei', 'aozora', 'norinchukin', 'shinkin', 'joyo',
    'chiba', 'yokohama', 'shizuoka', 'hachijuni', 'gunma',
    'ashikaga', 'hyakugo', 'nanto', 'senshu', 'kiyo',
    'hiroshima', 'yamaguchi', 'iyo'];
  const generic = ['parentAccount', 'guardianAccount',
    'libraryAccount', 'laboratoryAccount', 'labAccount',
    'computerAccount', 'artAccount', 'musicAccount',
    'sportsAccount', 'cafeteriaAccount', 'canteenAccount',
    'kindergartenAccount', 'nurseryAccount',
    'primaryAccount', 'secondaryAccount',
    'universityAccount', 'collegeAccount',
    'dormitoryAccount', 'hostelAccount'];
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

// 3) MCP free text: mosque/church/temple/synagogue/
//    chapel code and كود المسجد/الكنيسة/المعبد/المصلى/
//    دار العبادة labels leaked whole; electronics hosts
//    (mediamarkt/saturn/currys/argos/johnlewis/fnac/
//    darty/boulanger/elkjop/power/komplett/dustin/cdon/
//    verkkokauppa/gigantti/euronics/conrad/alternate/
//    mindfactory/cyberport) leaked scheme-less.
{
  for (const t of ['mosque code', 'church code',
    'temple code', 'synagogue code', 'chapel code',
    'كود المسجد', 'كود الكنيسة', 'كود المعبد',
    'كود المصلى', 'كود دار العبادة'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
      `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('mosque code is required'),
    'mosque code is required');
  assert.equal(redactLinks('park code: 1234').includes('1234'), false);
  const hosts = ['mediamarkt', 'saturn', 'currys',
    'argos', 'johnlewis', 'fnac', 'darty', 'boulanger',
    'elkjop', 'power', 'komplett', 'dustin', 'cdon',
    'verkkokauppa', 'gigantti', 'euronics', 'conrad',
    'alternate', 'mindfactory', 'cyberport']
    .map((h) => `${h}.com/abdo`);
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading + backup
//    sanitizeSchoolSettings / school-note sanitize): weekly
//    we got the plan/wir haben den Plan/haben den Plan
//    erhalten/الخطة بقت عندنا/وصلت/جت الخطة عندي reset
//    to not_sent, we submitted the plan/wir haben den
//    Plan gesendet/haben den Plan gesendet/أرسلنا الخطة
//    للمشرف/plan wurde eingereicht likewise, توجد/يوجد
//    مشاكل/has a problem/في مشكلة/مشكلة في الخطة/
//    problem in plan/plan has problems likewise; staff
//    تأخر/متأخر/تأخير عشرين دقيقة/late 20 minutes/
//    zwanzig Minuten zu spät/Verspätung 20 Minuten
//    showed absence; absence angina/bronchitis/sinusitis/
//    gastritis/arthritis/جيوب أنفية/التهاب معدة
//    undefined; scope ثمانية…عشرة أيام/أربعة أسابيع/
//    eight…ten days/four weeks/acht…zehn Tage/vier
//    Wochen undefined; action plan أنهيت/أكملت الخطة/
//    task complete/تم الانتهاء من الخطة counted
//    active; note بخصوص/عن التلاميذ/طالب/about pupils/
//    the pupil/schuelerbezogene/عن/بخصوص الأولاد
//    vanished from the student tab.
{
  const confirmed = ['we got the plan',
    'wir haben den plan', 'haben den plan erhalten',
    'الخطة بقت عندنا', 'وصلت الخطة عندي', 'جت الخطة عندي'];
  for (const s of confirmed)
    assert.equal(normalizeWeeklyPlanStatus(s), 'confirmed', s);
  const sent = ['we submitted the plan',
    'wir haben den plan gesendet',
    'haben den plan gesendet', 'أرسلنا الخطة للمشرف',
    'plan wurde eingereicht'];
  for (const s of sent)
    assert.equal(normalizeWeeklyPlanStatus(s), 'sent', s);
  const issue = ['توجد مشاكل', 'has a problem',
    'في مشكلة', 'مشكلة في الخطة', 'problem in plan',
    'plan has problems', 'يوجد مشاكل'];
  for (const s of issue)
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
  const late = ['تأخر عشرين دقيقة', 'متأخر عشرين دقيقة',
    'تأخير عشرين دقيقة', 'late 20 minutes',
    '20 minutes late', 'zwanzig minuten zu spät',
    'verspätung 20 minuten'];
  for (const s of late)
    assert.equal(normalizeStaffAttendanceType(s), 'late_arrival', s);
  const excused = ['angina', 'bronchitis', 'sinusitis',
    'gastritis', 'arthritis', 'جيوب أنفية', 'التهاب معدة'];
  for (const s of excused)
    assert.equal(normalizeAbsenceStatus(s), 'excused', s);
  assert.equal(normalizeAbsenceStatus('بدون عذر'), 'unexcused');
  const full = ['ثمانية أيام', 'تسعة أيام', 'عشرة أيام',
    'أربعة أسابيع', 'eight days', 'nine days', 'ten days',
    'four weeks', 'acht tage', 'neun tage', 'zehn tage',
    'vier wochen'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  const done = ['أنهيت الخطة', 'أكملت الخطة',
    'task complete', 'تم الانتهاء من الخطة'];
  for (const s of done)
    assert.equal(isActionPlanActive({ status: s }), false, s);
  assert.equal(isActionPlanActive({ status: 'قيد المتابعة' }), true);
  const noteStudent = ['بخصوص التلاميذ', 'عن التلاميذ',
    'عن طالب', 'بخصوص طالب', 'about pupils',
    'about the pupil', 'schuelerbezogene', 'عن الأولاد',
    'بخصوص الأولاد'];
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
//    strings: تنبيهات الواجب, إشعارات الغياب/الحضور,
//    هواتف الأهل, أرقام الأساتذة, دفع الأهل, تحويل
//    الحصص, حضور/انصراف الأساتذة, حضور الطلاب, فترات
//    المدرسين/الأساتذة, جدول المدرسين never matched.
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const contacts = 'contacts google android unify klasse phone mom جهات اتصال أرقام هواتف توحيد';
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const school = 'school hod periods arrival departure schedule مدرسة قسم حصص حضور انصراف جدول';
  const cases: Array<[string, string]> = [
    [notif, 'تنبيهات الواجب'],
    [notif, 'إشعارات الغياب'],
    [notif, 'إشعارات الحضور'],
    [contacts, 'هواتف الأهل'],
    [contacts, 'أرقام الأساتذة'],
    [payment, 'دفع الأهل'],
    [payment, 'تحويل الحصص'],
    [school, 'حضور الأساتذة'],
    [school, 'انصراف الأساتذة'],
    [school, 'حضور الطلاب'],
    [school, 'فترات المدرسين'],
    [school, 'فترات الأساتذة'],
    [school, 'جدول المدرسين'],
  ];
  for (const [kw, q] of cases)
    assert.ok(matchesSettingsSearch(item(kw) as any, q), `${q} -> ${kw}`);
  assert.ok(!matchesSettingsSearch(item(notif) as any, 'تحويل الحصص'));
}

// 6) CSV: Myanmar combining marks (U+102B–103E,
//    U+1056–1059, U+105E–1060, U+1062–1064, U+1067–106D,
//    U+1071–1074, U+1082–108D, U+108F, U+109A–109D)
//    split the row unquoted into a fresh formula cell /
//    hid a leading formula starter. ICS: Ethiopic
//    unassigned codepoints (U+1249, U+124E/124F, U+1257,
//    U+1259, U+125E/125F, U+1289, U+128E/128F, U+12B1,
//    U+12B6/12B7, U+12BF, U+12C1, U+12C6/12C7, U+12D7,
//    U+1311, U+1316/1317, U+135B/135C, U+137D–137F)
//    survived as blank spoofing.
{
  const cps = [
    ...Array.from({ length: 0x14 }, (_, i) => 0x102B + i),
    0x1056, 0x1057, 0x1058, 0x1059,
    ...Array.from({ length: 3 }, (_, i) => 0x105E + i),
    ...Array.from({ length: 3 }, (_, i) => 0x1062 + i),
    ...Array.from({ length: 7 }, (_, i) => 0x1067 + i),
    ...Array.from({ length: 4 }, (_, i) => 0x1071 + i),
    ...Array.from({ length: 0x0C }, (_, i) => 0x1082 + i),
    0x108F,
    ...Array.from({ length: 4 }, (_, i) => 0x109A + i),
  ];
  for (const cp of cps) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  const ics = [0x1249, 0x124E, 0x124F, 0x1257, 0x1259,
    0x125E, 0x125F, 0x1289, 0x128E, 0x128F, 0x12B1,
    0x12B6, 0x12B7, 0x12BF, 0x12C1, 0x12C6, 0x12C7,
    0x12D7, 0x1311, 0x1316, 0x1317, 0x135B, 0x135C,
    0x137D, 0x137E, 0x137F];
  for (const cp of ics)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: plant/christmas/beans/ginger/peas/
//    pepper/yam/croissant/baguette/pancakes/bagel/
//    pretzel/butter/champagne/bottle/teapot symbols
//    typed plain (🪴 🎄 🫘 🫚 🫛 🫑 🍠 🥐 🥖 🥞 🥯
//    🥨 🧈 🥂 🍾 🫖) read as wrong password.
{
  const words: Array<[string, string]> = [
    ['🪴', 'plant'], ['🎄', 'christmas'], ['🫘', 'beans'],
    ['🫚', 'ginger'], ['🫛', 'peas'], ['🫑', 'pepper'],
    ['🍠', 'yam'], ['🥐', 'croissant'], ['🥖', 'baguette'],
    ['🥞', 'pancakes'], ['🥯', 'bagel'], ['🥨', 'pretzel'],
    ['🧈', 'butter'], ['🥂', 'champagne'], ['🍾', 'bottle'],
    ['🫖', 'teapot'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts قبل/بعد الفجر,
//    mid evening, early night, before/after midnight,
//    am späten Abend, vor/nach Mitternacht, am frühen
//    Morgen fell back to "now" (DMY after midnight read
//    noon). Impossible forms must still fall back.
{
  const fb = 12345;
  assert.equal(parseUpdatedAt('2025-12-21 4:30 قبل الفجر', fb),
    new Date(2025, 11, 21, 4, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 5:30 بعد الفجر', fb),
    new Date(2025, 11, 21, 5, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 8:30 mid evening', fb),
    new Date(2025, 11, 21, 20, 30).getTime());
  for (const s of ['2025-12-21 10:30 early night',
    '2025-12-21 10:30 am späten abend'])
    assert.equal(parseUpdatedAt(s, fb),
      new Date(2025, 11, 21, 22, 30).getTime(), s);
  for (const s of ['2025-12-21 11:30 before midnight',
    '2025-12-21 11:30 vor mitternacht'])
    assert.equal(parseUpdatedAt(s, fb),
      new Date(2025, 11, 21, 23, 30).getTime(), s);
  for (const s of ['2025-12-21 12:30 after midnight',
    '2025-12-21 12:30 nach mitternacht',
    '21.12.2025 12:30 after midnight',
    '21.12.2025 12:30 nach mitternacht'])
    assert.equal(parseUpdatedAt(s, fb),
      new Date(2025, 11, 21, 0, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 1:30 after midnight', fb),
    new Date(2025, 11, 21, 1, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 5:30 am frühen morgen', fb),
    new Date(2025, 11, 21, 5, 30).getTime());
  assert.equal(parseUpdatedAt('21.12.2025 4:30 قبل الفجر', fb),
    new Date(2025, 11, 21, 4, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 13:30 mid evening', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 after midnight', fb), fb);
  assert.equal(parseUpdatedAt('21.12.2025 ,25:30', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round69SettingsMcp20261221: all checks passed');
