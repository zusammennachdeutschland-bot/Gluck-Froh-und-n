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

/** Review23 ROUND74 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round74SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: account permanently erased,
//    profile permanently removed, user/data permanently
//    deleted, konto/zugang endgültig gelöscht, vertrag
//    endgültig gekündigt, حذف نهائي للبيانات/للمستخدم,
//    إغلاق نهائي للحساب, تم حذف الحساب نهائيا,
//    subscription/membership permanently cancelled,
//    account permanently terminated restored live;
//    kinderbetreuungs-/pflegezeit-/familienurlaub,
//    إجازة رعاية أسرة/طويلة بدون مرتب/مرضية ممتدة,
//    long-term/extended sick leave, langzeitkrankenstand
//    restored active; sicher zu hundert prozent,
//    hundertprozentig sicher, مؤكد مية بالمئة, ja zu
//    hundert prozent, definitiv/absolut/ganz definitiv,
//    متأكد مية في المية, يقينا أكيد boolish live.
//    Mirrored hod.
{
  const deleted = ['account permanently erased',
    'profile permanently removed',
    'user permanently deleted', 'data permanently deleted',
    'konto endgültig gelöscht', 'zugang endgültig gelöscht',
    'vertrag endgültig gekündigt', 'حذف نهائي للبيانات',
    'حذف نهائي للمستخدم', 'إغلاق نهائي للحساب',
    'تم حذف الحساب نهائيا',
    'subscription permanently cancelled',
    'membership permanently cancelled',
    'account permanently terminated'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['kinderbetreuungsurlaub',
    'pflegezeiturlaub', 'familienurlaub', 'إجازة رعاية أسرة',
    'إجازة طويلة بدون مرتب', 'long-term sick leave',
    'extended sick leave', 'langzeitkrankenstand',
    'إجازة مرضية ممتدة'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const v of ['sicher zu hundert prozent',
    'hundertprozentig sicher', 'مؤكد مية بالمئة',
    'ja zu hundert prozent', 'definitiv',
    'absolut definitiv', 'ganz definitiv',
    'متأكد مية في المية', 'يقينا أكيد']) {
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
    assert.equal(isHodRecordDeleted({ deleted: v }), true, `hod ${v}`);
  }
  // neighbors: R73 still holds, negatives stay live/active
  assert.equal(normalizeArchivedState({ status: 'profil endgültig gelöscht' }).deleted, true);
  assert.equal(isHodRecordDeleted({ status: 'إلغاء نهائي للحساب' }), true);
  assert.equal(normalizeArchivedState({ deleted: 'لا لا لا' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'account permanently erased' },
      { id: 's2', name: 'B', status: 'حذف نهائي للبيانات' },
      { id: 's3', name: 'C', status: 'familienurlaub' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
}

// 2) MCP keys: anchored DE/ES bank accounts (solaris/
//    kutxa/laboral/evo/pibank/myinvestor/bnext/b100/
//    imagin/imaginbank) survived; *Name anchored.
{
  const banks = ['solaris', 'kutxa', 'laboral', 'evo',
    'pibank', 'myinvestor', 'bnext', 'b100', 'imagin',
    'imaginbank'];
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

// 3) MCP free text: handy-/laptop-/tablett-/computer-
//    code, wlan-/wifipasswort, netzwerk-/koffer-/safe-/
//    briefkasten-/handy-/auto-/motorradschlüssel,
//    wlan schlüssel, fahrrad-/zahlenschloss labels
//    leaked whole; furniture hosts (article/burrow/
//    floyddetroit/allmodern/jossandmain/birchlane/
//    perigold/wayfairprofessional/ashleyfurniture/
//    roomstogo/bobsdiscountfurniture/
//    valuecityfurniture/raymourflanigan/havertys/
//    ethanallen/lazboy/bassett/arhaus/
//    restorationhardware/rh/designwithinreach/dwr/
//    roomandboard/modani/scandinaviandesigns) leaked
//    scheme-less.
{
  for (const t of ['handycode', 'laptopcode',
    'tablettcode', 'computercode', 'wlanpasswort',
    'wifipasswort', 'netzwerkschlüssel',
    'kofferschlüssel', 'safeschlüssel',
    'briefkastenschlüssel', 'handyschlüssel',
    'autoschlüssel', 'motorradschlüssel',
    'wlan schlüssel', 'fahrradschloss', 'zahlenschloss'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
      `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('handycode is required'),
    'handycode is required');
  assert.equal(redactLinks('fahrradpin: 1234').includes('1234'), false);
  const hosts = ['article', 'burrow', 'floyddetroit',
    'allmodern', 'jossandmain', 'birchlane', 'perigold',
    'wayfairprofessional', 'ashleyfurniture', 'roomstogo',
    'bobsdiscountfurniture', 'valuecityfurniture',
    'raymourflanigan', 'havertys', 'ethanallen', 'lazboy',
    'bassett', 'arhaus', 'restorationhardware', 'rh',
    'designwithinreach', 'dwr', 'roomandboard', 'modani',
    'scandinaviandesigns']
    .map((h) => `${h}.com/abdo`);
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings / school-note
//    sanitize): weekly plan plan/the plan is finished,
//    plan/der plan ist bereit, الخطة انتهت/خلصت, plan
//    completed/is complete reset to not_sent, der plan
//    wurde geschickt likewise, plan is wrong/enthält
//    fehler likewise; staff ich kam zu spät showed
//    absence; absence ألم في الأسنان/حرارة عالية
//    undefined; scope تسعة/عشرة أسابيع, nine/ten weeks,
//    neun/zehn Wochen, ستة عشر يوما, sixteen days,
//    sechzehn Tage, أربعة أشهر, four months, vier
//    Monate undefined; action plan objective achieved/
//    تحقق الهدف/target met/ziel erfüllt counted active;
//    note über die Mädchen/عن البنات/regarding pupils/
//    about schoolchildren/عن التلميذات vanished from
//    student tab.
{
  const confirmed = ['plan is finished',
    'the plan is finished', 'plan ist bereit',
    'der plan ist bereit', 'الخطة انتهت', 'الخطة خلصت',
    'plan completed', 'plan is complete'];
  for (const s of confirmed)
    assert.equal(normalizeWeeklyPlanStatus(s), 'confirmed', s);
  const sent = ['der plan wurde geschickt'];
  for (const s of sent)
    assert.equal(normalizeWeeklyPlanStatus(s), 'sent', s);
  const issue = ['plan is wrong', 'plan enthält fehler'];
  for (const s of issue)
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
  const late = ['ich kam zu spät'];
  for (const s of late)
    assert.equal(normalizeStaffAttendanceType(s), 'late_arrival', s);
  const excused = ['ألم في الأسنان', 'حرارة عالية'];
  for (const s of excused)
    assert.equal(normalizeAbsenceStatus(s), 'excused', s);
  assert.equal(normalizeAbsenceStatus('بدون عذر'), 'unexcused');
  const full = ['تسعة أسابيع', 'nine weeks',
    'neun wochen', 'ستة عشر يوما', 'sixteen days',
    'sechzehn tage', 'أربعة أشهر', 'four months',
    'vier monate', 'عشرة أسابيع', 'ten weeks',
    'zehn wochen'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  const done = ['objective achieved', 'تحقق الهدف',
    'target met', 'ziel erfüllt'];
  for (const s of done)
    assert.equal(isActionPlanActive({ status: s }), false, s);
  assert.equal(isActionPlanActive({ status: 'قيد المتابعة' }), true);
  const noteStudent = ['über die mädchen', 'عن البنات',
    'regarding pupils', 'about schoolchildren',
    'عن التلميذات'];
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
//    keyword strings: دفع رسوم الطلاب, مصاريف أولياء
//    الأمور, مواعيد الطلاب, تحويل مصاريف, هواتف
//    المعلمين, تنبيهات الرسوم, أقساط الطلاب, حصص
//    الطلاب never matched.
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const contacts = 'contacts google android unify klasse phone mom جهات اتصال أرقام هواتف توحيد';
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const school = 'school hod periods arrival departure schedule مدرسة قسم حصص حضور انصراف جدول';
  const cases: Array<[string, string]> = [
    [payment, 'دفع رسوم الطلاب'],
    [payment, 'مصاريف أولياء الأمور'],
    [school, 'مواعيد الطلاب'],
    [payment, 'تحويل مصاريف'],
    [contacts, 'هواتف المعلمين'],
    [notif, 'تنبيهات الرسوم'],
    [payment, 'أقساط الطلاب'],
    [school, 'حصص الطلاب'],
  ];
  for (const [kw, q] of cases)
    assert.ok(matchesSettingsSearch(item(kw) as any, q), `${q} -> ${kw}`);
  assert.ok(matchesSettingsSearch(item(payment) as any, 'دفع مصاريف الطلاب'));
  assert.ok(!matchesSettingsSearch(item(notif) as any, 'دفع رسوم الطلاب'));
}

// 6) CSV: Arabic Extended marks (U+0897–089F,
//    U+08CA–08FF) split the row unquoted into a fresh
//    formula cell / hid a leading formula starter.
//    ICS: misc-symbol/Coptic/supplemental-punctuation/
//    Kangxi unassigned codepoints (U+2B74/2B75,
//    U+2CF4–2CF8, U+2D26, U+2D28–2D2C, U+2D2E/2D2F,
//    U+2D68–2D6E, U+2D71–2D7E, U+2D97–2D9F, U+2DA7,
//    U+2DAF, U+2DB7, U+2DBF, U+2DC7, U+2DCF, U+2DD7,
//    U+2DDF, U+2E5E–2E7F, U+2E9A, U+2EF4–2EFF,
//    U+2FD6–2FDF) survived as blank spoofing.
{
  const ranges: Array<[number, number]> = [
    [0x0897, 0x089F], [0x08CA, 0x08FF],
  ];
  const cps = ranges.flatMap(([a, b]) =>
    Array.from({ length: b - a + 1 }, (_, i) => a + i));
  for (const cp of cps) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  const icsRanges: Array<[number, number]> = [
    [0x2CF4, 0x2CF8], [0x2D28, 0x2D2C],
    [0x2D68, 0x2D6E], [0x2D71, 0x2D7E],
    [0x2D97, 0x2D9F], [0x2E5E, 0x2E7F],
    [0x2EF4, 0x2EFF], [0x2FD6, 0x2FDF],
  ];
  const ics = icsRanges.flatMap(([a, b]) =>
    Array.from({ length: b - a + 1 }, (_, i) => a + i))
    .concat([0x2B74, 0x2B75, 0x2D26, 0x2D2E, 0x2D2F,
      0x2DA7, 0x2DAF, 0x2DB7, 0x2DBF, 0x2DC7, 0x2DCF,
      0x2DD7, 0x2DDF, 0x2E9A]);
  for (const cp of ics)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: hamburger/french-fries/doughnut
//    synonyms and cake/shaved-ice/ice-cream/custard/
//    juice-box/chicken/meat/steak/noodles/soup/bowl
//    symbols typed plain (🍰 🍧 🍨 🍮 🧃 🍗 🍖 🥩 🍜
//    🍲 🥣) read as wrong password.
{
  const words: Array<[string, string]> = [
    ['🍔', 'hamburger'], ['🍟', 'french fries'],
    ['🍩', 'doughnut'], ['🍰', 'cake'],
    ['🍧', 'shaved ice'], ['🍨', 'ice cream'],
    ['🍮', 'custard'], ['🧃', 'juice box'],
    ['🍗', 'chicken'], ['🍖', 'meat'], ['🥩', 'steak'],
    ['🍜', 'noodles'], ['🍲', 'soup'], ['🥣', 'bowl'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
  // neighbors: R73 hot dog / lollipop still work
  const enc = await encryptBackupData({ a: 1 }, 'pass🌭23');
  assert.deepEqual(await decryptBackupData(enc, 'passhot dog23'), { a: 1 });
  const enc2 = await encryptBackupData({ a: 1 }, 'pass🍭23');
  assert.deepEqual(await decryptBackupData(enc2, 'passlollipop23'), { a: 1 });
}

// 8) Structural backup defects: day-parts عند العصر/
//    العشاء/العشا, وقت العشا, before bed, at dusk,
//    عند/وقت/قبل/بعد الغروب, before sunset, am späten/
//    frühen Nachmittag fell back to "now" (PM); عند/
//    وقت الشروق, عند/وقت/بعد/قبل الضحى, mid-morning,
//    am späten Vormittag, spätvormittags, وقت/عند
//    السحر likewise (AM). Impossible forms must still
//    fall back.
{
  const fb = 12345;
  const pm: Array<[string, number]> = [
    ['5:30 عند العصر', 17], ['8:30 عند العشاء', 20],
    ['8:30 عند العشا', 20], ['8:30 وقت العشا', 20],
    ['11:30 before bed', 23], ['6:30 at dusk', 18],
    ['6:30 عند الغروب', 18], ['6:30 وقت الغروب', 18],
    ['5:30 قبل الغروب', 17], ['6:30 بعد الغروب', 18],
    ['6:30 before sunset', 18],
    ['4:30 am späten nachmittag', 16],
    ['2:30 am frühen nachmittag', 14],
  ];
  for (const [s, h] of pm)
    assert.equal(parseUpdatedAt(`2025-12-21 ${s}`, fb),
      new Date(2025, 11, 21, h, 30).getTime(), s);
  const am: Array<[string, number]> = [
    ['6:30 عند الشروق', 6], ['6:30 وقت الشروق', 6],
    ['10:30 عند الضحى', 10], ['10:30 وقت الضحى', 10],
    ['10:30 بعد الضحى', 10], ['10:30 قبل الضحى', 10],
    ['10:30 mid-morning', 10],
    ['11:30 am späten vormittag', 11],
    ['11:30 spätvormittags', 11],
    ['4:30 وقت السحر', 4], ['4:30 عند السحر', 4],
  ];
  for (const [s, h] of am)
    assert.equal(parseUpdatedAt(`2025-12-21 ${s}`, fb),
      new Date(2025, 11, 21, h, 30).getTime(), s);
  assert.equal(parseUpdatedAt('21.12.2025 5:30 عند العصر', fb),
    new Date(2025, 11, 21, 17, 30).getTime());
  assert.equal(parseUpdatedAt('21.12.2025 11:30 before bed', fb),
    new Date(2025, 11, 21, 23, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 13:30 عند العصر', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 before bed', fb), fb);
  assert.equal(parseUpdatedAt('21.12.2025 ,25:30', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round74SettingsMcp20261221: all checks passed');
