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
  normalizeAbsenceScope, isHodRecordDeleted,
} from '../utils/hodRecordUtils';

/** Review23 ROUND132 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round132SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: motorist/motorists/
//    walker/walkers permanently deleted/removed/
//    erased/wiped restored live (cyclist/cyclists,
//    passenger held); extended-term/extended term
//    patenurururururgrossmutter/
//    taufurururururgrossmutter leave,
//    إجازة زوج حفيدة×25/زوجة حفيد×25 العم/العمة/
//    الخال/الخالة طويلة restored active
//    (extended-term patenururururgrossmutter leave,
//    إجازة زوج حفيدة×24 العم طويلة held).
//    Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['motorist', 'motorists', 'walker', 'walkers'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const leave: string[] = [];
  for (const k of ['patenurururururgrossmutter',
    'taufurururururgrossmutter'])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  const g25 = [
    `زوج ${Array(25).fill('حفيدة').join(' ')}`,
    `زوجة ${Array(25).fill('حفيد').join(' ')}`,
  ];
  for (const g of g25)
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['cyclist permanently deleted',
    'cyclists permanently wiped',
    'passenger permanently deleted',
    'extended-term patenururururgrossmutter leave',
    `إجازة زوج ${Array(24).fill('حفيدة').join(' ')} العم طويلة`])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'motorist permanently deleted' },
      { id: 's2', name: 'B', status: 'walkers permanently wiped' },
      { id: 's3', name: 'C', status: 'extended-term patenurururururgrossmutter leave' },
      { id: 's4', name: 'D', status: `إجازة ${g25[1]} الخالة طويلة` },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: Eritrean commercialbankoferitrea/
//    eidb *Account/*Acct/*Number/*AcctNumber/
//    *AcctNo/*BankAccount/*BankAcct/*BankNumber/
//    *BankBankAccount/*BankBankBankAccount and
//    commercialbankoferitrea/eidb/bankoferitrea
//    *Eritrea/*EritreaAccount/*EritreaAcct/
//    *Eritrean/*EritreanAccount/
//    *BankEritreaAccount kin survived
//    (himbolAccount already stripped, R123 —
//    swapped fresh). Plain bank keys/*Name stay.
{
  const banks = ['commercialbankoferitrea', 'eidb'];
  const national = 'bankoferitrea';
  const countrySufs = ['Eritrea', 'EritreaAccount', 'EritreaAcct',
    'Eritrean', 'EritreanAccount', 'BankEritreaAccount'];
  const keys: string[] = [];
  const obj: any = { name: 'keep', accountName: 'keep',
    sessionNumber: 'keep' };
  for (const b of banks)
    for (const suf of ['Account', 'Acct', 'Number',
      'AcctNumber', 'AcctNo', 'BankAccount',
      'BankAcct', 'BankNumber', 'BankBankAccount',
      'BankBankBankAccount'])
      keys.push(b + suf);
  for (const b of [...banks, national])
    for (const suf of countrySufs)
      keys.push(b + suf);
  for (const b of [...banks, national]) {
    obj[b] = 'keep';
    obj[`${b}Name`] = 'keep';
  }
  keys.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of keys)
    assert.ok(!(k in out), `${k} stripped`);
  for (const b of [...banks, national]) {
    assert.equal(out[b], 'keep', b);
    assert.equal(out[`${b}Name`], 'keep', `${b}Name`);
  }
  assert.equal(out.accountName, 'keep');
  assert.equal(out.sessionNumber, 'keep');
  for (const k of ['himbolAccount', 'salaamAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance
//    gesundheitskartennummer compound
//    spaced/joined/hyphenated,
//    gesundheitskarte(n) nummer
//    spaced/hyphenated and
//    gesundheitskartennummern plural labels
//    leaked whole (versicherungskartennummer
//    held); bare derimod.com/flo.com leaked
//    scheme-less (derimodkids/flokids and
//    bare defacto/colins already held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} gesundheitskartennummer`,
      `${a}gesundheitskartennummer`, `${a}-gesundheitskartennummer`,
      `${a} gesundheitskartennummern`, `${a}gesundheitskartennummern`,
      `${a}-gesundheitskartennummern`,
      `${a} gesundheitskarte nummer`,
      `${a} gesundheitskarten nummer`,
      `${a}-gesundheitskarten-nummer`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(
    redactLinks('kühlschrank gesundheitskartennummer is required'),
    'kühlschrank gesundheitskartennummer is required');
  assert.ok(!/1234/.test(
    redactLinks('kühlschrank versicherungskartennummer: 1234')));
  const hosts = ['derimod.com/abdo', 'flo.com/abdo',
    'derimodkids.com/abdo', 'flokids.com/abdo',
    'defacto.com/abdo', 'colins.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope اتنين/
//    اثنين/اتنان/اثنان وتمانين/وثمانين/وتمانون/
//    وثمانون يوما, اتنين/اثنين وتمانين,
//    eighty two days, zweiundachtzig Tage
//    undefined (واحد وتمانين يوما /
//    eighty one days held).
{
  const full = ['اتنين وتمانين يوما', 'اثنين وتمانين يوما',
    'اتنان وتمانين يوما', 'اثنان وتمانين يوما',
    'اتنين وثمانين يوما', 'اثنين وثمانين يوما',
    'اتنين وتمانون يوما', 'اتنين وثمانون يوما',
    'اتنين وتمانين', 'اثنين وتمانين',
    'eighty two days', 'eighty-two days',
    'zweiundachtzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('واحد وتمانين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('eighty one days'), 'full_day');
  const ss: any = sanitizeSchoolSettings({
    staffAttendanceRecords: full.map((absenceScope, i) => ({
      id: `a${i}`, type: 'late', absenceScope,
      absenceStatus: 'excused',
    })),
  });
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.absenceScope),
    full.map(() => 'full_day'));
}

// 5) Settings search against the REAL SettingsView
//    keyword strings: مصاريف/تكاليف/نفقات/مصروفات
//    المؤسسات/الهيئات التعليمية never matched
//    (مصاريف المتاحف/المنشآت التعليمية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    for (const n of ['المؤسسات', 'الهيئات'])
      cases.push(`${p} ${n} التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المتاحف التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المنشآت التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المعارض التعليمية'));
}

// 6) CSV: Gunjala Gondi digits U+11DA0–11DA9
//    (next digit family after Masaram Gondi) hid a
//    leading formula starter; ICS: Rejang gaps
//    U+A954–A95E (scan-verified Cn; assigned
//    U+A953 virama / U+A95F section mark stay,
//    U+A8DA already stripped) survived as blank
//    spoofing.
{
  for (let cp = 0x11DA0; cp <= 0x11DA9; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (let cp = 0xA954; cp <= 0xA95E; cp++)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0xA8DA)}b`), 'ab');
  for (const cp of [0xA953, 0xA95F]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ripe/half plum and
//    ripe/half plums typed plain read as
//    wrong password (ripe/half peach already
//    held since R114 — swapped fresh; plain
//    plum, ripe apricot held).
{
  const words: Array<[string, string]> = [
    ['plum', 'ripe plum'], ['plum', 'half plum'],
    ['plum', 'ripe plums'], ['plum', 'half plums'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['plum', 'plum'],
    ['peach', 'ripe peach'],
    ['peach', 'half peaches'],
    ['apricot', 'ripe apricot']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت حلول الأغبر, عند/مع حلول غبر, في حلول
//    الأغبر, في/عند/وقت الأغبر, bare الأغبر/غبر
//    fell back to "now" (PM-ish; الأحوى/حوى
//    already held, like عند حلول الأكلف).
//    Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const [def, bare] of [['الأغبر', 'غبر']])
    forms.push(`حلول ${def}`, `وقت حلول ${def}`,
      `عند حلول ${bare}`, `مع حلول ${bare}`,
      `في حلول ${def}`, `في ${def}`,
      `عند ${def}`, `وقت ${def}`, def, bare);
  for (const s of forms) {
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`21.12.2025 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`2025-12-21 12:30 ${s}`, fb),
      new Date(2025, 11, 21, 12, 30).getTime(), s);
  }
  for (const s of ['عند حلول الأغبر', 'مع حلول الأغبر',
    'عند حلول الأحوى', 'مع حلول حوى',
    'حلول الأحوى', 'حوى',
    'عند حلول الأكلف', 'مع حلول الأكلف'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول الأغبر', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 غبر', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round132SettingsMcp20261221: all checks passed');
