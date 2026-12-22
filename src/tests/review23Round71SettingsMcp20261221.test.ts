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

/** Review23 ROUND71 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round71SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: تم إلغاء اشتراك/إغلاق حساب/منع
//    الطالب نهائيا, zugang gesperrt/entzogen, anmeldung
//    gelöscht, einschreibung storniert endgültig,
//    account blocked permanently restored live;
//    betreuungs-/fortbildungs-/umzugsurlaub restored
//    active; kein/ohne jeden Zweifel, zweifelsohne,
//    مفيش/ما فيش شك, مليون المية, tausend Prozent,
//    hundred percent, positively, ganz gewiss, mit
//    Sicherheit, بكل تأكيد boolish live. Mirrored hod.
{
  const deleted = ['تم إلغاء اشتراك الطالب نهائيا',
    'تم إغلاق حساب الطالب نهائيا', 'تم منع الطالب نهائيا',
    'zugang gesperrt endgültig',
    'zugang entzogen endgültig',
    'anmeldung gelöscht endgültig',
    'einschreibung storniert endgültig',
    'account blocked permanently'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['betreuungsurlaub',
    'fortbildungsurlaub', 'umzugsurlaub'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const v of ['kein zweifel', 'ohne jeden zweifel',
    'zweifelsohne', 'مفيش شك', 'ما فيش شك',
    'مليون المية', 'tausend prozent', 'hundred percent',
    'positively', 'ganz gewiss', 'mit sicherheit',
    'بكل تأكيد']) {
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
    assert.equal(isHodRecordDeleted({ deleted: v }), true, `hod ${v}`);
  }
  // neighbors: R70 still holds, negatives stay live/active
  assert.equal(normalizeArchivedState({ status: 'enrollment withdrawn permanently' }).deleted, true);
  assert.equal(isHodRecordDeleted({ status: 'profil gelöscht endgültig' }), true);
  assert.equal(normalizeArchivedState({ deleted: 'لا لا لا' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'تم إلغاء اشتراك الطالب نهائيا' },
      { id: 's2', name: 'B', status: 'zugang gesperrt endgültig' },
      { id: 's3', name: 'C', status: 'betreuungsurlaub' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
}

// 2) MCP keys: anchored Indian bank accounts (axis/
//    yesbank/idfc/bandhan/rbl/federal/canara/punjab/
//    unionbank/indianbank/uco/centralbank/bankofindia/
//    bankofbaroda/maharashtra/allahabad/syndicate/
//    vijaya/dena/corporation/oriental/andhra) survived;
//    *Name anchored.
{
  const banks = ['axis', 'yesbank', 'idfc', 'bandhan',
    'rbl', 'federal', 'canara', 'punjab', 'unionbank',
    'indianbank', 'uco', 'centralbank', 'bankofindia',
    'bankofbaroda', 'maharashtra', 'allahabad',
    'syndicate', 'vijaya', 'dena', 'corporation',
    'oriental', 'andhra'];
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

// 3) MCP free text: bibliothekscode/saunacode labels
//    leaked whole; department/fashion/auto hosts (saks/
//    saksfifthavenue/neimanmarcus/bloomingdales/
//    bergdorfgoodman/barneys/revolve/shopbop/dsw/
//    backcountry/moosejaw/summitracing/jegs) leaked
//    scheme-less.
{
  for (const t of ['bibliothekscode', 'saunacode'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
      `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('saunacode is required'),
    'saunacode is required');
  assert.equal(redactLinks('club code: 1234').includes('1234'), false);
  const hosts = ['saks', 'saksfifthavenue', 'neimanmarcus',
    'bloomingdales', 'bergdorfgoodman', 'barneys',
    'revolve', 'shopbop', 'dsw', 'backcountry',
    'moosejaw', 'summitracing', 'jegs']
    .map((h) => `${h}.com/abdo`);
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading + backup
//    sanitizeSchoolSettings / school-note sanitize): weekly
//    plan bei uns/we have it reset to not_sent, plan
//    abgesendet likewise, plan has mistakes/mistakes in
//    plan/في الخطة أخطاء/fehlerhafte Planung likewise;
//    staff وصلت/جيت متأخر showed absence; absence صداع
//    شديد/severe headache/starke Kopfschmerzen/كسر في
//    الدراع/stomach ache/وجع راس/Kopfweh/Migräne/دوخة
//    شديدة undefined; scope ستة أسابيع/six weeks/sechs
//    Wochen/ثلاثة عشر يوما/thirteen days/dreizehn Tage/
//    ein Monat undefined; action plan plan accomplished/
//    goal achieved counted active; note بخصوص/عن الولاد/
//    البنات/about the boys/girls vanished from student tab.
{
  const confirmed = ['plan bei uns', 'we have it'];
  for (const s of confirmed)
    assert.equal(normalizeWeeklyPlanStatus(s), 'confirmed', s);
  const sent = ['plan abgesendet'];
  for (const s of sent)
    assert.equal(normalizeWeeklyPlanStatus(s), 'sent', s);
  const issue = ['plan has mistakes', 'mistakes in plan',
    'في الخطة أخطاء', 'fehlerhafte planung'];
  for (const s of issue)
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
  const late = ['وصلت متأخر', 'جيت متأخر'];
  for (const s of late)
    assert.equal(normalizeStaffAttendanceType(s), 'late_arrival', s);
  const excused = ['صداع شديد', 'severe headache',
    'starke kopfschmerzen', 'كسر في الدراع',
    'stomach ache', 'وجع راس', 'kopfweh', 'migräne',
    'دوخة شديدة'];
  for (const s of excused)
    assert.equal(normalizeAbsenceStatus(s), 'excused', s);
  assert.equal(normalizeAbsenceStatus('بدون عذر'), 'unexcused');
  const full = ['ستة أسابيع', 'six weeks', 'sechs wochen',
    'ثلاثة عشر يوما', 'thirteen days', 'dreizehn tage',
    'ein monat'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  const done = ['plan accomplished', 'goal achieved'];
  for (const s of done)
    assert.equal(isActionPlanActive({ status: s }), false, s);
  assert.equal(isActionPlanActive({ status: 'قيد المتابعة' }), true);
  const noteStudent = ['بخصوص الولاد', 'عن الولاد',
    'بخصوص البنات', 'about the boys', 'about the girls'];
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
//    strings: دفع المصاريف, هواتف الأمهات, مصاريف
//    الطلاب, حصص المعلمين never matched.
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const contacts = 'contacts google android unify klasse phone mom جهات اتصال أرقام هواتف توحيد';
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const school = 'school hod periods arrival departure schedule مدرسة قسم حصص حضور انصراف جدول';
  const cases: Array<[string, string]> = [
    [payment, 'دفع المصاريف'],
    [contacts, 'هواتف الأمهات'],
    [payment, 'مصاريف الطلاب'],
    [school, 'حصص المعلمين'],
  ];
  for (const [kw, q] of cases)
    assert.ok(matchesSettingsSearch(item(kw) as any, q), `${q} -> ${kw}`);
  assert.ok(matchesSettingsSearch(item(notif) as any, 'إشعارات الدفع'));
  assert.ok(!matchesSettingsSearch(item(notif) as any, 'دفع المصاريف'));
}

// 6) CSV: Devanagari/Arabic-harakat/Hebrew-point/
//    combining-supplement/symbol/half/Lao marks
//    (U+0900–0903, U+093A–093C, U+064B–065F,
//    U+05B0–05BD/05BF/05C1/05C2/05C4/05C5/05C7,
//    U+1AB0–1ABE, U+20D0–20F0, U+FE20–FE2F,
//    U+0EB2/0EB3) split the row unquoted into a fresh
//    formula cell / hid a leading formula starter. ICS:
//    Tagalog/Hanunoo/Buhid/Tagbanwa/Limbu/Buginese/
//    Balinese/Lepcha unassigned codepoints
//    (U+1716–171E, U+1737–173F, U+1754–175F, U+176D,
//    U+1771, U+1774–177F, U+19DB–19DD, U+1A1C/1A1D,
//    U+1B4D, U+1C38–1C3A) survived as blank spoofing.
{
  const ranges: Array<[number, number]> = [
    [0x0900, 0x0903], [0x093A, 0x093C], [0x064B, 0x065F],
    [0x05B0, 0x05BD], [0x1AB0, 0x1ABE], [0x20D0, 0x20F0],
    [0xFE20, 0xFE2F],
  ];
  const cps = ranges.flatMap(([a, b]) =>
    Array.from({ length: b - a + 1 }, (_, i) => a + i))
    .concat([0x05BF, 0x05C1, 0x05C2, 0x05C4, 0x05C5,
      0x05C7, 0x0EB2, 0x0EB3]);
  for (const cp of cps) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  const icsRanges: Array<[number, number]> = [
    [0x1716, 0x171E], [0x1737, 0x173F], [0x1754, 0x175F],
    [0x1774, 0x177F], [0x19DB, 0x19DD], [0x1C38, 0x1C3A],
  ];
  const ics = icsRanges.flatMap(([a, b]) =>
    Array.from({ length: b - a + 1 }, (_, i) => a + i))
    .concat([0x176D, 0x1771, 0x1A1C, 0x1A1D, 0x1B4D]);
  for (const cp of ics)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: tangerine/olive/coco/lime/chili/
//    sweet-potato/sandwich symbols typed plain
//    (🍊 🫒 🥥 🍋‍🟩 🌶️ 🍠 🥪) read as wrong password.
{
  const words: Array<[string, string]> = [
    ['🍊', 'tangerine'], ['🫒', 'olive'], ['🥥', 'coco'],
    ['🍋‍🟩', 'lime'], ['🌶️', 'chili'],
    ['🍠', 'sweet potato'], ['🥪', 'sandwich'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
  // neighbors: R70 coconut/orange spellings still work
  const enc = await encryptBackupData({ a: 1 }, 'pass🥥23');
  assert.deepEqual(await decryptBackupData(enc, 'passcoconut23'), { a: 1 });
  const enc2 = await encryptBackupData({ a: 1 }, 'pass🍊23');
  assert.deepEqual(await decryptBackupData(enc2, 'passorange23'), { a: 1 });
}

// 8) Structural backup defects: day-parts بعد/قبل العشا,
//    after/before dinner, vor/nach dem Abendessen,
//    after/before dawn, vor/nach der Dämmerung, after
//    sunset, vor/nach Sonnenuntergang, mitternacht fell
//    back to "now". Impossible forms must still fall back.
{
  const fb = 12345;
  for (const s of ['2025-12-21 8:30 بعد العشا',
    '2025-12-21 8:30 after dinner',
    '2025-12-21 8:30 nach dem abendessen',
    '2025-12-21 8:30 after sunset',
    '2025-12-21 8:30 nach sonnenuntergang'])
    assert.equal(parseUpdatedAt(s, fb),
      new Date(2025, 11, 21, 20, 30).getTime(), s);
  for (const s of ['2025-12-21 7:30 قبل العشا',
    '2025-12-21 7:30 before dinner',
    '2025-12-21 7:30 vor dem abendessen',
    '2025-12-21 7:30 vor sonnenuntergang'])
    assert.equal(parseUpdatedAt(s, fb),
      new Date(2025, 11, 21, 19, 30).getTime(), s);
  for (const s of ['2025-12-21 5:30 after dawn',
    '2025-12-21 5:30 before dawn',
    '2025-12-21 5:30 vor der dämmerung'])
    assert.equal(parseUpdatedAt(s, fb),
      new Date(2025, 11, 21, 5, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 6:30 nach der dämmerung', fb),
    new Date(2025, 11, 21, 6, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 12:30 mitternacht', fb),
    new Date(2025, 11, 21, 0, 30).getTime());
  assert.equal(parseUpdatedAt('21.12.2025 8:30 after dinner', fb),
    new Date(2025, 11, 21, 20, 30).getTime());
  assert.equal(parseUpdatedAt('21.12.2025 5:30 after dawn', fb),
    new Date(2025, 11, 21, 5, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 13:30 after dinner', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 after dawn', fb), fb);
  assert.equal(parseUpdatedAt('21.12.2025 ,25:30', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round71SettingsMcp20261221: all checks passed');
