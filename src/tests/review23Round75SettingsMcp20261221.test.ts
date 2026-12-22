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

/** Review23 ROUND75 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round75SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: account/data/record
//    permanently wiped, student permanently removed,
//    zugang endgültig gesperrt, benutzer/daten
//    endgültig gelöscht, subscription/membership
//    permanently terminated, account permanently
//    cancelled, تم حذف البيانات نهائيا, إغلاق نهائي
//    للاشتراك restored live; elternzeit-/kinderurlaub,
//    إجازة بدون راتب طويلة/أمومة طويلة/رعاية والدين,
//    long term sick/extended medical/maternity leave,
//    langzeitkrank/-pflege restored active; hundert
//    prozent sicher, sicher hundert prozent, ja hundert
//    prozent, hundertprozentig ja, مؤكد/متأكد مائة
//    بالمائة/في المائة, يقينا صحيح, sicher zu/100
//    prozent sicher, مؤكد 100 بالمئة boolish live.
//    Mirrored hod.
{
  const deleted = ['account permanently wiped',
    'data permanently wiped', 'record permanently wiped',
    'student permanently removed',
    'zugang endgültig gesperrt',
    'benutzer endgültig gelöscht',
    'daten endgültig gelöscht',
    'subscription permanently terminated',
    'membership permanently terminated',
    'account permanently cancelled',
    'تم حذف البيانات نهائيا', 'إغلاق نهائي للاشتراك'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['elternzeiturlaub', 'kinderurlaub',
    'إجازة بدون راتب طويلة', 'إجازة أمومة طويلة',
    'إجازة رعاية والدين', 'long term sick leave',
    'extended medical leave', 'extended maternity leave',
    'langzeitkrank', 'langzeitpflege'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const v of ['hundert prozent sicher',
    'sicher hundert prozent', 'ja hundert prozent',
    'hundertprozentig ja', 'مؤكد مائة بالمائة',
    'متأكد مائة في المائة', 'يقينا صحيح',
    'sicher zu 100 prozent', '100 prozent sicher',
    'مؤكد 100 بالمئة']) {
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
    assert.equal(isHodRecordDeleted({ deleted: v }), true, `hod ${v}`);
  }
  // neighbors: R74 still holds, negatives stay live/active
  assert.equal(normalizeArchivedState({ status: 'account permanently erased' }).deleted, true);
  assert.equal(isHodRecordDeleted({ status: 'حذف نهائي للبيانات' }), true);
  assert.equal(normalizeArchivedState({ deleted: 'لا لا لا' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'account permanently wiped' },
      { id: 's2', name: 'B', status: 'تم حذف البيانات نهائيا' },
      { id: 's3', name: 'C', status: 'kinderurlaub' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
}

// 2) MCP keys: anchored fintech/KR bank accounts
//    (relay/grasshopper/rho/column/synctera/evolve/
//    jenius/linebank/kakao/toss) survived; *Name anchored.
{
  const banks = ['relay', 'grasshopper', 'rho', 'column',
    'synctera', 'evolve', 'jenius', 'linebank', 'kakao',
    'toss'];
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

// 3) MCP free text: tablet-/smartphonecode, handy-/
//    laptop-/tablett-/computer-/wlan-/wifi-/netzwerkpin,
//    zahlencode, wlan code, garagen-/haustür-/tür-/
//    keller-/schrank-/spind-/briefkasten-/
//    fahrradpasswort, vorhänge-/bügel-/ketten-/falt-/
//    rahmen-/speichen-/garagen-/keller-/haustür-/tür-/
//    schrank-/spind-/briefkasten-/tresor-/safe-/koffer-/
//    auto-/motorrad-/handy-/laptop-/computer-/tablett-/
//    netzwerkschloss, wlan-/wifischlüssel labels leaked
//    whole; furniture/mattress hosts (joybird/apt2b/
//    polyandbark/castlery/koala/nectar/dreamcloud/
//    saatva/leesa/tuftandneedle/zinus/lucid/avocado/
//    nolah/amerisleep/layla/linenspa/modway/
//    signaturedesign/ashley/livingspaces/maidenhome/
//    interiordefine/serenaandlily/rejuvenation/
//    schoolhouse/ylighting/lumens/circalighting/
//    visualcomfort/ferguson/signaturehardware/
//    hayneedle/grandinroad/frontgate/ballarddesigns/
//    horchow/homegoods/biglots) leaked scheme-less.
{
  for (const t of ['tabletcode', 'smartphonecode',
    'handypin', 'laptoppin', 'tablettpin', 'computerpin',
    'wlanpin', 'wifipin', 'netzwerkpin', 'zahlencode',
    'wlan code', 'garagenpasswort', 'haustürpasswort',
    'türpasswort', 'kellerpasswort', 'schrankpasswort',
    'spindpasswort', 'briefkastenpasswort',
    'fahrradpasswort', 'vorhängeschloss', 'bügelschloss',
    'kettenschloss', 'faltschloss', 'rahmenschloss',
    'speichenschloss', 'garagenschloss', 'kellerschloss',
    'haustürschloss', 'türschloss', 'schrankschloss',
    'spindschloss', 'briefkastenschloss', 'tresorschloss',
    'safeschloss', 'kofferschloss', 'autoschloss',
    'motorradschloss', 'handyschloss', 'laptopschloss',
    'computerschloss', 'tablettschloss',
    'netzwerkschloss', 'wlanschlüssel', 'wifischlüssel'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
      `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('tabletcode is required'),
    'tabletcode is required');
  assert.equal(redactLinks('handycode: 1234').includes('1234'), false);
  const hosts = ['joybird', 'apt2b', 'polyandbark',
    'castlery', 'koala', 'nectar', 'dreamcloud', 'saatva',
    'leesa', 'tuftandneedle', 'zinus', 'lucid', 'avocado',
    'nolah', 'amerisleep', 'layla', 'linenspa', 'modway',
    'signaturedesign', 'ashley', 'livingspaces',
    'maidenhome', 'interiordefine', 'serenaandlily',
    'rejuvenation', 'schoolhouse', 'ylighting', 'lumens',
    'circalighting', 'visualcomfort', 'ferguson',
    'signaturehardware', 'hayneedle', 'grandinroad',
    'frontgate', 'ballarddesigns', 'horchow', 'homegoods',
    'biglots']
    .map((h) => `${h}.com/abdo`);
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings / school-note
//    sanitize): weekly plan plan/the plan is done,
//    plan/der plan ist erledigt, الخطة اكتملت/تمت, plan
//    is completed/the plan is complete, plan finished/
//    ready, der plan ist fertig reset to not_sent, plan
//    wurde geschickt/the plan was sent/der plan wurde
//    gesendet likewise, plan is incorrect/has an error/
//    der plan enthält fehler/contains an error/في أخطاء
//    في الخطة likewise; staff ich bin zu spät gekommen
//    showed absence; absence ألم في البطن/حرارة مرتفعة/
//    high fever/hohes Fieber undefined; scope سبعة/
//    ثمانية/تسعة عشر/عشرون يوما, seventeen–twenty days,
//    siebzehn–zwanzig Tage, أحد عشر أسبوعا, eleven
//    weeks, elf Wochen, خمسة/ستة أشهر, five/six months,
//    fünf/sechs Monate undefined; action plan objective
//    met/target achieved/goal met/objective/target
//    fulfilled counted active; note über die Jungen/
//    about learners/regarding children vanished from
//    student tab.
{
  const confirmed = ['plan is done', 'the plan is done',
    'plan ist erledigt', 'der plan ist erledigt',
    'الخطة اكتملت', 'plan is completed',
    'the plan is complete', 'الخطة تمت', 'plan finished',
    'plan ready', 'der plan ist fertig'];
  for (const s of confirmed)
    assert.equal(normalizeWeeklyPlanStatus(s), 'confirmed', s);
  const sent = ['plan wurde geschickt', 'the plan was sent',
    'der plan wurde gesendet'];
  for (const s of sent)
    assert.equal(normalizeWeeklyPlanStatus(s), 'sent', s);
  const issue = ['plan is incorrect', 'plan has an error',
    'der plan enthält fehler', 'plan contains an error',
    'في أخطاء في الخطة'];
  for (const s of issue)
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
  const late = ['ich bin zu spät gekommen'];
  for (const s of late)
    assert.equal(normalizeStaffAttendanceType(s), 'late_arrival', s);
  const excused = ['ألم في البطن', 'حرارة مرتفعة',
    'high fever', 'hohes fieber'];
  for (const s of excused)
    assert.equal(normalizeAbsenceStatus(s), 'excused', s);
  assert.equal(normalizeAbsenceStatus('بدون عذر'), 'unexcused');
  const full = ['سبعة عشر يوما', 'seventeen days',
    'siebzehn tage', 'ثمانية عشر يوما', 'eighteen days',
    'achtzehn tage', 'تسعة عشر يوما', 'nineteen days',
    'neunzehn tage', 'عشرون يوما', 'twenty days',
    'zwanzig tage', 'أحد عشر أسبوعا', 'eleven weeks',
    'elf wochen', 'خمسة أشهر', 'five months',
    'fünf monate', 'ستة أشهر', 'six months',
    'sechs monate'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  const done = ['objective met', 'target achieved',
    'goal met', 'objective fulfilled', 'target fulfilled'];
  for (const s of done)
    assert.equal(isActionPlanActive({ status: s }), false, s);
  assert.equal(isActionPlanActive({ status: 'قيد المتابعة' }), true);
  const noteStudent = ['über die jungen', 'about learners',
    'regarding children'];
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
//    keyword strings: تحويل رسوم, أقساط أولياء الأمور,
//    مالية الطلاب never matched.
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: Array<[string, string]> = [
    [payment, 'تحويل رسوم'],
    [payment, 'أقساط أولياء الأمور'],
    [payment, 'مالية الطلاب'],
  ];
  for (const [kw, q] of cases)
    assert.ok(matchesSettingsSearch(item(kw) as any, q), `${q} -> ${kw}`);
  assert.ok(matchesSettingsSearch(item(payment) as any, 'دفع رسوم الطلاب'));
  assert.ok(!matchesSettingsSearch(item(notif) as any, 'تحويل رسوم'));
}

// 6) CSV: Syriac-Supplement/Arabic-Extended-B/A marks
//    (U+0860–0896, U+08A0–08C9) split the row unquoted
//    into a fresh formula cell / hid a leading formula
//    starter. ICS: misc-symbol/Ideographic-description/
//    Hiragana/Bopomofo/Hangul-compat/CJK-strokes/
//    enclosed-CJK unassigned codepoints (U+2B96,
//    U+2FFC–2FFF, U+3040, U+3097/3098, U+3100–3104,
//    U+3130, U+318F, U+31E4–31EE, U+321F) survived as
//    blank spoofing.
{
  const ranges: Array<[number, number]> = [
    [0x0860, 0x0896], [0x08A0, 0x08C9],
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
    [0x2FFC, 0x2FFF], [0x3100, 0x3104], [0x31E4, 0x31EE],
  ];
  const ics = icsRanges.flatMap(([a, b]) =>
    Array.from({ length: b - a + 1 }, (_, i) => a + i))
    .concat([0x2B96, 0x3040, 0x3097, 0x3098, 0x3130,
      0x318F, 0x321F]);
  for (const cp of ics)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: pita/falafel/paella/rice-cracker/
//    rice-ball/rice/curry/oden/fish-cake/moon-cake/
//    dango/fortune-cookie/takeout/soft-serve symbols
//    typed plain (🥙 🧆 🥘 🍘 🍙 🍚 🍛 🍢 🍥 🥮 🍡 🥠
//    🥡 🍦) read as wrong password.
{
  const words: Array<[string, string]> = [
    ['🥙', 'pita'], ['🧆', 'falafel'], ['🥘', 'paella'],
    ['🍘', 'rice cracker'], ['🍙', 'rice ball'],
    ['🍚', 'rice'], ['🍛', 'curry'], ['🍢', 'oden'],
    ['🍥', 'fish cake'], ['🥮', 'moon cake'],
    ['🍡', 'dango'], ['🥠', 'fortune cookie'],
    ['🥡', 'takeout'], ['🍦', 'soft serve'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
  // neighbors: R74 cake / bowl still work
  const enc = await encryptBackupData({ a: 1 }, 'pass🍰23');
  assert.deepEqual(await decryptBackupData(enc, 'passcake23'), { a: 1 });
  const enc2 = await encryptBackupData({ a: 1 }, 'pass🥣23');
  assert.deepEqual(await decryptBackupData(enc2, 'passbowl23'), { a: 1 });
}

// 8) Structural backup defects: day-parts at bedtime,
//    at sunset, bei/zum Sonnenuntergang fell back to
//    "now" (PM); في الضحى, bei/zum Sonnenaufgang, am
//    Vormittag likewise (AM). Impossible forms must
//    still fall back.
{
  const fb = 12345;
  const pm: Array<[string, number]> = [
    ['11:30 at bedtime', 23], ['6:30 at sunset', 18],
    ['6:30 bei sonnenuntergang', 18],
    ['6:30 zum sonnenuntergang', 18],
  ];
  for (const [s, h] of pm)
    assert.equal(parseUpdatedAt(`2025-12-21 ${s}`, fb),
      new Date(2025, 11, 21, h, 30).getTime(), s);
  const am: Array<[string, number]> = [
    ['10:30 في الضحى', 10],
    ['6:30 bei sonnenaufgang', 6],
    ['6:30 zum sonnenaufgang', 6],
    ['10:30 am vormittag', 10],
  ];
  for (const [s, h] of am)
    assert.equal(parseUpdatedAt(`2025-12-21 ${s}`, fb),
      new Date(2025, 11, 21, h, 30).getTime(), s);
  assert.equal(parseUpdatedAt('21.12.2025 11:30 at bedtime', fb),
    new Date(2025, 11, 21, 23, 30).getTime());
  assert.equal(parseUpdatedAt('21.12.2025 10:30 am vormittag', fb),
    new Date(2025, 11, 21, 10, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 13:30 at bedtime', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 am vormittag', fb), fb);
  assert.equal(parseUpdatedAt('21.12.2025 ,25:30', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round75SettingsMcp20261221: all checks passed');
