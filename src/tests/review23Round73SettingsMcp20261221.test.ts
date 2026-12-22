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

/** Review23 ROUND73 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round73SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: profil endgültig gelöscht,
//    zugang endgültig entfernt, account permanently
//    closed, profile permanently deleted, user
//    permanently removed, حذف نهائي للملف, إلغاء نهائي
//    للحساب, mitgliedschaft endgültig gekündigt,
//    vertrag endgültig beendet, data permanently erased
//    restored live; elternurlaub/إجازة مرضية طويلة
//    restored active; 100% sicher, sicher zu 100%,
//    مؤكد مية في المية, أكيد مية بالمئة, ja zu 100
//    prozent, definitiv ja, ja definitiv boolish live.
//    Mirrored hod.
{
  const deleted = ['profil endgültig gelöscht',
    'zugang endgültig entfernt',
    'account permanently closed',
    'profile permanently deleted',
    'user permanently removed', 'حذف نهائي للملف',
    'إلغاء نهائي للحساب',
    'mitgliedschaft endgültig gekündigt',
    'vertrag endgültig beendet',
    'data permanently erased'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['elternurlaub', 'إجازة مرضية طويلة'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const v of ['100% sicher', 'sicher zu 100%',
    'مؤكد مية في المية', 'أكيد مية بالمئة',
    'ja zu 100 prozent', 'definitiv ja', 'ja definitiv']) {
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
    assert.equal(isHodRecordDeleted({ deleted: v }), true, `hod ${v}`);
  }
  // neighbors: R72 still holds, negatives stay live/active
  assert.equal(normalizeArchivedState({ status: 'konto endgültig geschlossen' }).deleted, true);
  assert.equal(isHodRecordDeleted({ status: 'حذف نهائي للحساب' }), true);
  assert.equal(normalizeArchivedState({ deleted: 'لا لا لا' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'profil endgültig gelöscht' },
      { id: 's2', name: 'B', status: 'إلغاء نهائي للحساب' },
      { id: 's3', name: 'C', status: 'elternurlaub' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
}

// 2) MCP keys: anchored UK/ES/DE/FR bank accounts
//    (c24/firstdirect/cahoot/skipton/yorkshire/leeds/
//    klarna/curve/caixa/abanca/kutxabank/unicaja/
//    ibercaja/openbank) survived; *Name anchored.
{
  const banks = ['c24', 'firstdirect', 'cahoot',
    'skipton', 'yorkshire', 'leeds', 'klarna', 'curve',
    'caixa', 'abanca', 'kutxabank', 'unicaja',
    'ibercaja', 'openbank'];
  const obj: any = { name: 'keep', accountName: 'keep' };
  banks.forEach((b) => { obj[`${b}Account`] = 'x'; obj[`${b}Name`] = 'keep'; });
  const out: any = stripCreds(obj);
  for (const b of banks) {
    assert.ok(!(`${b}Account` in out), `${b}Account stripped`);
    assert.equal(out[`${b}Name`], 'keep', b);
  }
  assert.equal(out.accountName, 'keep');
  assert.equal(out.name, 'keep');
}

// 3) MCP free text: fahrrad-/keller-/haustür-/tür-/
//    schrankpin, fahrrad-/keller-/haustür-/schrank-
//    schlüssel, kassen-/kunden-/bestell-/rechnungs-/
//    ticketnummer labels leaked whole; fashion hosts
//    (vineyardvines/lillypulitzer/tommybahama/
//    calvinklein/guess/skechers/nordstromrack/casper/
//    purple) leaked scheme-less.
{
  for (const t of ['fahrradpin', 'kellerpin',
    'haustürpin', 'türpin', 'schrankpin',
    'fahrradschlüssel', 'kellerschlüssel',
    'haustürschlüssel', 'schrankschlüssel',
    'kassennummer', 'kundennummer', 'bestellnummer',
    'rechnungsnummer', 'ticketnummer'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
      `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('fahrradpin is required'),
    'fahrradpin is required');
  assert.equal(redactLinks('tresorpin: 1234').includes('1234'), false);
  const hosts = ['vineyardvines', 'lillypulitzer',
    'tommybahama', 'calvinklein', 'guess', 'skechers',
    'nordstromrack', 'casper', 'purple']
    .map((h) => `${h}.com/abdo`);
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings / school-note
//    sanitize): weekly plan the plan is ready/plan is
//    ready/الخطة جاهزة/الخطة موجودة/plan ist fertig
//    reset to not_sent, plan was sent likewise, plan
//    ist falsch/unvollständig likewise; staff تأخرت في
//    الحضور/جئت متأخرة showed absence; absence وجع
//    أسنان/ألم في الظهر undefined; scope ثمانية أسابيع/
//    eight weeks/acht Wochen/خمسة عشر يوما/fifteen
//    days/fünfzehn Tage/ثلاثة أشهر/three months/drei
//    Monate undefined; action plan goal reached/ziel
//    fertig/objective completed/هدف تحقق counted
//    active; note about the pupils/über die Kinder/عن
//    الطالبات/regarding students/über die Schülerinnen
//    vanished from student tab.
{
  const confirmed = ['the plan is ready', 'plan is ready',
    'الخطة جاهزة', 'الخطة موجودة', 'plan ist fertig'];
  for (const s of confirmed)
    assert.equal(normalizeWeeklyPlanStatus(s), 'confirmed', s);
  const sent = ['plan was sent'];
  for (const s of sent)
    assert.equal(normalizeWeeklyPlanStatus(s), 'sent', s);
  const issue = ['plan ist falsch', 'plan ist unvollständig'];
  for (const s of issue)
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
  const late = ['تأخرت في الحضور', 'جئت متأخرة'];
  for (const s of late)
    assert.equal(normalizeStaffAttendanceType(s), 'late_arrival', s);
  const excused = ['وجع أسنان', 'ألم في الظهر'];
  for (const s of excused)
    assert.equal(normalizeAbsenceStatus(s), 'excused', s);
  assert.equal(normalizeAbsenceStatus('بدون عذر'), 'unexcused');
  const full = ['ثمانية أسابيع', 'eight weeks',
    'acht wochen', 'خمسة عشر يوما', 'fifteen days',
    'fünfzehn tage', 'ثلاثة أشهر', 'three months',
    'drei monate'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  const done = ['goal reached', 'ziel fertig',
    'objective completed', 'هدف تحقق'];
  for (const s of done)
    assert.equal(isActionPlanActive({ status: s }), false, s);
  assert.equal(isActionPlanActive({ status: 'قيد المتابعة' }), true);
  const noteStudent = ['about the pupils',
    'über die kinder', 'عن الطالبات',
    'regarding students', 'über die schülerinnen'];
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

// 5) Settings search against the REAL SettingsView
//    keyword strings: دفع مصاريف الطلاب, رسوم أولياء
//    الأمور, مواعيد المعلمين, أرقام المعلمين, تحويل
//    الرسوم, مصاريف المدرسة, هواتف الطلاب, تنبيهات
//    الدفع, إشعارات الرسوم, دفع أقساط, جدول الطلاب
//    never matched.
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const contacts = 'contacts google android unify klasse phone mom جهات اتصال أرقام هواتف توحيد';
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const school = 'school hod periods arrival departure schedule مدرسة قسم حصص حضور انصراف جدول';
  const cases: Array<[string, string]> = [
    [payment, 'دفع مصاريف الطلاب'],
    [payment, 'رسوم أولياء الأمور'],
    [school, 'مواعيد المعلمين'],
    [contacts, 'أرقام المعلمين'],
    [payment, 'تحويل الرسوم'],
    [payment, 'مصاريف المدرسة'],
    [contacts, 'هواتف الطلاب'],
    [notif, 'تنبيهات الدفع'],
    [notif, 'إشعارات الرسوم'],
    [payment, 'دفع أقساط'],
    [school, 'جدول الطلاب'],
  ];
  for (const [kw, q] of cases)
    assert.ok(matchesSettingsSearch(item(kw) as any, q), `${q} -> ${kw}`);
  assert.ok(matchesSettingsSearch(item(payment) as any, 'دفع الرسوم'));
  assert.ok(!matchesSettingsSearch(item(notif) as any, 'دفع مصاريف الطلاب'));
}

// 6) CSV: Ethiopic/Philippine/Mongolian/Limbu marks
//    (U+135D–135F, U+1712–1715, U+1732–1734,
//    U+1752/1753, U+1772/1773, U+1885/1886, U+18A9,
//    U+1920–192B, U+1930–193B) split the row unquoted
//    into a fresh formula cell / hid a leading formula
//    starter. ICS: superscript/currency/letterlike/
//    control-picture unassigned codepoints (U+2072/
//    2073, U+208F, U+209D–209F, U+20C1–20CF,
//    U+20F1–20FF, U+218C–218F, U+2427–243F,
//    U+244B–245F) survived as blank spoofing.
{
  const ranges: Array<[number, number]> = [
    [0x135D, 0x135F], [0x1712, 0x1715], [0x1732, 0x1734],
    [0x1920, 0x192B], [0x1930, 0x193B],
  ];
  const cps = ranges.flatMap(([a, b]) =>
    Array.from({ length: b - a + 1 }, (_, i) => a + i))
    .concat([0x1752, 0x1753, 0x1772, 0x1773, 0x1885,
      0x1886, 0x18A9]);
  for (const cp of cps) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  const icsRanges: Array<[number, number]> = [
    [0x209D, 0x209F], [0x20C1, 0x20CF], [0x20F1, 0x20FF],
    [0x218C, 0x218F], [0x2427, 0x243F], [0x244B, 0x245F],
  ];
  const ics = icsRanges.flatMap(([a, b]) =>
    Array.from({ length: b - a + 1 }, (_, i) => a + i))
    .concat([0x2072, 0x2073, 0x208F]);
  for (const cp of ics)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: hot-dog/birthday-cake/ice-cream/
//    lollipop symbols typed plain (🌭 🎂 🍦 🍭) read
//    as wrong password.
{
  const words: Array<[string, string]> = [
    ['🌭', 'hot dog'], ['🎂', 'birthday cake'],
    ['🍦', 'ice cream'], ['🍭', 'lollipop'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
  // neighbors: R72 blueberry / fried egg still work
  const enc = await encryptBackupData({ a: 1 }, 'pass🫐23');
  assert.deepEqual(await decryptBackupData(enc, 'passblueberry23'), { a: 1 });
  const enc2 = await encryptBackupData({ a: 1 }, 'pass🍳23');
  assert.deepEqual(await decryptBackupData(enc2, 'passfried egg23'), { a: 1 });
}

// 8) Structural backup defects: day-parts بعد/قبل
//    الشاي, after/before tea, vor/nach dem Tee, بعد/
//    قبل/وقت السحور, بعد/قبل/وقت الإفطار, after/before
//    iftar, am Mittag, am Nachmittag, عند الفجر/المغرب/
//    الظهر fell back to "now". Impossible forms must
//    still fall back.
{
  const fb = 12345;
  for (const s of ['2025-12-21 8:30 بعد الشاي',
    '2025-12-21 8:30 after tea',
    '2025-12-21 8:30 nach dem tee'])
    assert.equal(parseUpdatedAt(s, fb),
      new Date(2025, 11, 21, 20, 30).getTime(), s);
  for (const s of ['2025-12-21 7:30 قبل الشاي',
    '2025-12-21 7:30 before tea',
    '2025-12-21 7:30 vor dem tee'])
    assert.equal(parseUpdatedAt(s, fb),
      new Date(2025, 11, 21, 19, 30).getTime(), s);
  for (const s of ['2025-12-21 4:30 بعد السحور',
    '2025-12-21 3:30 قبل السحور',
    '2025-12-21 3:30 وقت السحور',
    '2025-12-21 5:30 عند الفجر'])
    assert.equal(parseUpdatedAt(s, fb),
      new Date(2025, 11, 21,
        s.includes('4:30') ? 4 : s.includes('5:30') ? 5 : 3,
        30).getTime(), s);
  for (const s of ['2025-12-21 6:30 بعد الإفطار',
    '2025-12-21 6:30 after iftar',
    '2025-12-21 6:30 وقت الإفطار',
    '2025-12-21 6:30 عند المغرب'])
    assert.equal(parseUpdatedAt(s, fb),
      new Date(2025, 11, 21, 18, 30).getTime(), s);
  for (const s of ['2025-12-21 5:30 قبل الإفطار',
    '2025-12-21 5:30 before iftar'])
    assert.equal(parseUpdatedAt(s, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 12:30 am mittag', fb),
    new Date(2025, 11, 21, 12, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 12:30 عند الظهر', fb),
    new Date(2025, 11, 21, 12, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 3:30 am nachmittag', fb),
    new Date(2025, 11, 21, 15, 30).getTime());
  assert.equal(parseUpdatedAt('21.12.2025 8:30 after tea', fb),
    new Date(2025, 11, 21, 20, 30).getTime());
  assert.equal(parseUpdatedAt('21.12.2025 6:30 after iftar', fb),
    new Date(2025, 11, 21, 18, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 13:30 after tea', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 بعد الإفطار', fb), fb);
  assert.equal(parseUpdatedAt('21.12.2025 ,25:30', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round73SettingsMcp20261221: all checks passed');
