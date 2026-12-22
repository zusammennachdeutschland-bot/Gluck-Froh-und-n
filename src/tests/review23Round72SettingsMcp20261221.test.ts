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

/** Review23 ROUND72 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round72SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: konto/zugang endgültig
//    geschlossen, profil endgültig entfernt,
//    benutzerkonto/datensatz gelöscht endgültig, record
//    deleted/subscription ended permanently, حذف/إلغاء
//    نهائي للحساب/للاشتراك, mitgliedschaft endgültig
//    beendet restored live; genesungs-/reha-/kururlaub
//    restored active; völlig sicher, متأكد تماما, أكيد
//    مية في المية, one hundred/100 percent, ja auf
//    jeden fall, ganz bestimmt, bestimmt ja boolish
//    live. Mirrored hod.
{
  const deleted = ['konto endgültig geschlossen',
    'profil endgültig entfernt',
    'zugang endgültig geschlossen',
    'benutzerkonto gelöscht endgültig',
    'datensatz gelöscht endgültig',
    'record deleted permanently', 'حذف نهائي للحساب',
    'إلغاء نهائي للاشتراك',
    'mitgliedschaft endgültig beendet',
    'subscription ended permanently'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['genesungsurlaub', 'rehaurlaub',
    'kururlaub'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const v of ['völlig sicher', 'متأكد تماما',
    'أكيد مية في المية', 'one hundred percent',
    '100 percent', 'ja auf jeden fall', 'ganz bestimmt',
    'bestimmt ja']) {
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
    assert.equal(isHodRecordDeleted({ deleted: v }), true, `hod ${v}`);
  }
  // neighbors: R71 still holds, negatives stay live/active
  assert.equal(normalizeArchivedState({ status: 'account blocked permanently' }).deleted, true);
  assert.equal(isHodRecordDeleted({ status: 'zugang gesperrt endgültig' }), true);
  assert.equal(normalizeArchivedState({ deleted: 'لا لا لا' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'konto endgültig geschlossen' },
      { id: 's2', name: 'B', status: 'حذف نهائي للحساب' },
      { id: 's3', name: 'C', status: 'rehaurlaub' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
}

// 2) MCP keys: anchored FR/ES/DE/AU bank accounts
//    (macquarie/societe/creditmutuel/lcl/caisse/
//    boursorama/fortuneo/hellobank/orangebank/
//    hypovereins/bankinter/sabadell/tomorrow/nikel)
//    survived; *Name anchored.
{
  const banks = ['macquarie', 'societe', 'creditmutuel',
    'lcl', 'caisse', 'boursorama', 'fortuneo',
    'hellobank', 'orangebank', 'hypovereins',
    'bankinter', 'sabadell', 'tomorrow', 'nikel'];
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

// 3) MCP free text: garagen-/briefkasten-/tresor-/
//    spindpin, garagen-/tresorschlüssel, zugangs-/
//    eintritts-/mitglieds-/spind-/bibliotheksnummer
//    labels leaked whole; department/fashion hosts
//    (boscovs/vonmaur/orvis/buckle/tillys/zumiez/
//    pacsun/express/anntaylor/loft/talbots/jjill/
//    chicos/coldwatercreek/athleta/bananarepublic)
//    leaked scheme-less.
{
  for (const t of ['garagenpin', 'briefkastenpin',
    'tresorpin', 'spindpin', 'garagenschlüssel',
    'tresorschlüssel', 'zugangsnummer',
    'eintrittsnummer', 'mitgliedsnummer',
    'spindnummer', 'bibliotheksnummer'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
      `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('tresorpin is required'),
    'tresorpin is required');
  assert.equal(redactLinks('saunacode: 1234').includes('1234'), false);
  const hosts = ['boscovs', 'vonmaur', 'orvis', 'buckle',
    'tillys', 'zumiez', 'pacsun', 'express', 'anntaylor',
    'loft', 'talbots', 'jjill', 'chicos',
    'coldwatercreek', 'athleta', 'bananarepublic']
    .map((h) => `${h}.com/abdo`);
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings / school-note
//    sanitize): weekly plan ist/liegt hier/the plan is
//    here reset to not_sent, تم تقديم الخطة likewise,
//    plan ist fehlerhaft likewise; staff حضرت متأخر/
//    جئت متأخرا showed absence; absence وجع ضهر/
//    التهاب حلق/زكام شديد/severe cold/starke
//    Erkältung undefined; scope سبعة أسابيع/seven
//    weeks/sieben Wochen/أربعة عشر يوما/fourteen days/
//    vierzehn Tage/شهران/two months/zwei Monate
//    undefined; action plan target reached/ziel
//    erreicht/goal completed counted active; note
//    بخصوص الطلاب/about the students/über die Schüler
//    vanished from student tab.
{
  const confirmed = ['plan ist hier', 'plan liegt hier',
    'the plan is here'];
  for (const s of confirmed)
    assert.equal(normalizeWeeklyPlanStatus(s), 'confirmed', s);
  const sent = ['تم تقديم الخطة'];
  for (const s of sent)
    assert.equal(normalizeWeeklyPlanStatus(s), 'sent', s);
  const issue = ['plan ist fehlerhaft'];
  for (const s of issue)
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
  const late = ['حضرت متأخر', 'جئت متأخرا'];
  for (const s of late)
    assert.equal(normalizeStaffAttendanceType(s), 'late_arrival', s);
  const excused = ['وجع ضهر', 'التهاب حلق', 'زكام شديد',
    'severe cold', 'starke erkältung'];
  for (const s of excused)
    assert.equal(normalizeAbsenceStatus(s), 'excused', s);
  assert.equal(normalizeAbsenceStatus('بدون عذر'), 'unexcused');
  const full = ['سبعة أسابيع', 'seven weeks',
    'sieben wochen', 'أربعة عشر يوما', 'fourteen days',
    'vierzehn tage', 'شهران', 'two months',
    'zwei monate'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  const done = ['target reached', 'ziel erreicht',
    'goal completed'];
  for (const s of done)
    assert.equal(isActionPlanActive({ status: s }), false, s);
  assert.equal(isActionPlanActive({ status: 'قيد المتابعة' }), true);
  const noteStudent = ['بخصوص الطلاب',
    'about the students', 'über die schüler'];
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
//    keyword strings: هواتف أولياء الأمور, دفع الرسوم,
//    رسوم الطلاب, أولياء الأمور, جدول المعلمين, رسوم
//    المدرسة never matched.
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const contacts = 'contacts google android unify klasse phone mom جهات اتصال أرقام هواتف توحيد';
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const school = 'school hod periods arrival departure schedule مدرسة قسم حصص حضور انصراف جدول';
  const cases: Array<[string, string]> = [
    [contacts, 'هواتف أولياء الأمور'],
    [payment, 'دفع الرسوم'],
    [payment, 'رسوم الطلاب'],
    [contacts, 'أولياء الأمور'],
    [school, 'جدول المعلمين'],
    [payment, 'رسوم المدرسة'],
  ];
  for (const [kw, q] of cases)
    assert.ok(matchesSettingsSearch(item(kw) as any, q), `${q} -> ${kw}`);
  assert.ok(matchesSettingsSearch(item(payment) as any, 'دفع المصاريف'));
  assert.ok(!matchesSettingsSearch(item(notif) as any, 'دفع الرسوم'));
}

// 6) CSV: Sinhala/Syriac/Thaana/Arabic-Quranic/
//    Samaritan/Mandaic marks (U+0D81–0D83, U+0DCA,
//    U+0DCF–0DD4, U+0DD6, U+0DD8–0DDF, U+0DF2/0DF3,
//    U+0711, U+0730–074A, U+07A6–07B0, U+06D6–06DC,
//    U+06DF–06E4, U+06E7/06E8, U+06EA–06ED,
//    U+0816–0819, U+081B–0823, U+0825–0827,
//    U+0829–082D, U+0859–085B) split the row unquoted
//    into a fresh formula cell / hid a leading formula
//    starter. ICS: Cyrillic-ext-B/Greek-ext unassigned
//    codepoints (U+1CBB/1CBC, U+1CC8–1CCF,
//    U+1CFB–1CFF, U+1F16/1F17/1F1E/1F1F/1F46/1F47/
//    1F4E/1F4F/1F58/1F5A/1F5C/1F5E/1F7E/1F7F/1FB5/
//    1FC5/1FD4/1FD5/1FDC/1FF0/1FF1/1FF5/1FFF)
//    survived as blank spoofing.
{
  const ranges: Array<[number, number]> = [
    [0x0D81, 0x0D83], [0x0DCF, 0x0DD4], [0x0DD8, 0x0DDF],
    [0x0730, 0x074A], [0x07A6, 0x07B0], [0x06D6, 0x06DC],
    [0x06DF, 0x06E4], [0x06EA, 0x06ED], [0x0816, 0x0819],
    [0x081B, 0x0823], [0x0825, 0x0827], [0x0829, 0x082D],
    [0x0859, 0x085B],
  ];
  const cps = ranges.flatMap(([a, b]) =>
    Array.from({ length: b - a + 1 }, (_, i) => a + i))
    .concat([0x0DCA, 0x0DD6, 0x0DF2, 0x0DF3, 0x0711,
      0x06E7, 0x06E8]);
  for (const cp of cps) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  const icsRanges: Array<[number, number]> = [
    [0x1CC8, 0x1CCF], [0x1CFB, 0x1CFF],
  ];
  const ics = icsRanges.flatMap(([a, b]) =>
    Array.from({ length: b - a + 1 }, (_, i) => a + i))
    .concat([0x1CBB, 0x1CBC, 0x1F16, 0x1F17, 0x1F1E,
      0x1F1F, 0x1F46, 0x1F47, 0x1F4E, 0x1F4F, 0x1F58,
      0x1F5A, 0x1F5C, 0x1F5E, 0x1F7E, 0x1F7F, 0x1FB5,
      0x1FC5, 0x1FD4, 0x1FD5, 0x1FDC, 0x1FF0, 0x1FF1,
      0x1FF5, 0x1FFF]);
  for (const cp of ics)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: blueberry/fried-egg symbols typed
//    plain (🫐 🍳) read as wrong password.
{
  const words: Array<[string, string]> = [
    ['🫐', 'blueberry'], ['🍳', 'fried egg'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
  // neighbors: R70 blueberries / R71 sandwich still work
  const enc = await encryptBackupData({ a: 1 }, 'pass🫐23');
  assert.deepEqual(await decryptBackupData(enc, 'passblueberries23'), { a: 1 });
  const enc2 = await encryptBackupData({ a: 1 }, 'pass🥪23');
  assert.deepEqual(await decryptBackupData(enc2, 'passsandwich23'), { a: 1 });
}

// 8) Structural backup defects: day-parts بعد/قبل
//    الفطار, after/before breakfast, vor/nach dem
//    Frühstück, بعد/قبل الغدا, after/before lunch,
//    vor/nach dem Mittagessen, after/before supper,
//    vor/nach dem Abendbrot, at daybreak, bei
//    Tagesanbruch fell back to "now". Impossible forms
//    must still fall back.
{
  const fb = 12345;
  for (const s of ['2025-12-21 8:30 بعد الفطار',
    '2025-12-21 8:30 after breakfast',
    '2025-12-21 8:30 nach dem frühstück'])
    assert.equal(parseUpdatedAt(s, fb),
      new Date(2025, 11, 21, 8, 30).getTime(), s);
  for (const s of ['2025-12-21 7:30 قبل الفطار',
    '2025-12-21 7:30 before breakfast',
    '2025-12-21 7:30 vor dem frühstück'])
    assert.equal(parseUpdatedAt(s, fb),
      new Date(2025, 11, 21, 7, 30).getTime(), s);
  for (const s of ['2025-12-21 1:30 بعد الغدا',
    '2025-12-21 1:30 after lunch',
    '2025-12-21 1:30 nach dem mittagessen'])
    assert.equal(parseUpdatedAt(s, fb),
      new Date(2025, 11, 21, 13, 30).getTime(), s);
  for (const s of ['2025-12-21 12:30 قبل الغدا',
    '2025-12-21 12:30 before lunch',
    '2025-12-21 12:30 vor dem mittagessen'])
    assert.equal(parseUpdatedAt(s, fb),
      new Date(2025, 11, 21, 12, 30).getTime(), s);
  for (const s of ['2025-12-21 8:30 after supper',
    '2025-12-21 7:30 before supper',
    '2025-12-21 8:30 nach dem abendbrot',
    '2025-12-21 7:30 vor dem abendbrot'])
    assert.equal(parseUpdatedAt(s, fb),
      new Date(2025, 11, 21,
        s.includes('7:30') ? 19 : 20, 30).getTime(), s);
  for (const s of ['2025-12-21 5:30 at daybreak',
    '2025-12-21 5:30 bei tagesanbruch'])
    assert.equal(parseUpdatedAt(s, fb),
      new Date(2025, 11, 21, 5, 30).getTime(), s);
  assert.equal(parseUpdatedAt('21.12.2025 8:30 after breakfast', fb),
    new Date(2025, 11, 21, 8, 30).getTime());
  assert.equal(parseUpdatedAt('21.12.2025 1:30 after lunch', fb),
    new Date(2025, 11, 21, 13, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 13:30 after breakfast', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 after lunch', fb), fb);
  assert.equal(parseUpdatedAt('21.12.2025 ,25:30', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round72SettingsMcp20261221: all checks passed');
