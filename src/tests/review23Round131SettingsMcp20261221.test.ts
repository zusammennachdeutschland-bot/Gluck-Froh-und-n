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

/** Review23 ROUND131 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round131SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: cyclist/cyclists
//    permanently deleted/removed/erased/wiped
//    restored live (passenger/passengers — the
//    R131 marker — already held, traveller held);
//    extended-term/extended term
//    patenururururgrossmutter/
//    taufururururgrossmutter leave,
//    إجازة زوج حفيدة×24/زوجة حفيد×24 العم/العمة/
//    الخال/الخالة طويلة restored active
//    (extended-term patenururururgrossvater leave,
//    إجازة زوج حفيدة×23 العم طويلة held).
//    Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['cyclist', 'cyclists'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const leave: string[] = [];
  for (const k of ['patenururururgrossmutter',
    'taufururururgrossmutter'])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  const g24 = [
    `زوج ${Array(24).fill('حفيدة').join(' ')}`,
    `زوجة ${Array(24).fill('حفيد').join(' ')}`,
  ];
  for (const g of g24)
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['passenger permanently deleted',
    'passengers permanently wiped',
    'traveller permanently deleted',
    'extended-term patenururururgrossvater leave',
    `إجازة زوج ${Array(23).fill('حفيدة').join(' ')} العم طويلة`])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'cyclist permanently deleted' },
      { id: 's2', name: 'B', status: 'cyclists permanently wiped' },
      { id: 's3', name: 'C', status: 'extended-term patenururururgrossmutter leave' },
      { id: 's4', name: 'D', status: `إجازة ${g24[1]} الخالة طويلة` },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: Djiboutian salaam/cac
//    *Account/*Acct/*Number/*AcctNumber/*AcctNo/
//    *BankAccount/*BankAcct/*BankNumber/
//    *BankBankAccount/*BankBankBankAccount and
//    salaam/cac/bankofdjibouti
//    *Djibouti/*DjiboutiAccount/*DjiboutiAcct/
//    *Djiboutian/*DjiboutianAccount/
//    *BankDjiboutiAccount kin survived
//    (bcimrAccount already stripped, R122).
//    Plain bank keys/*Name stay.
{
  const banks = ['salaam', 'cac'];
  const national = 'bankofdjibouti';
  const countrySufs = ['Djibouti', 'DjiboutiAccount', 'DjiboutiAcct',
    'Djiboutian', 'DjiboutianAccount', 'BankDjiboutiAccount'];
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
  for (const k of ['bcimrAccount', 'biccomorosAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance
//    versicherungskartennummer compound
//    spaced/joined/hyphenated,
//    versicherungskarte(n) nummer
//    spaced/hyphenated and
//    versicherungskartennummern plural labels
//    leaked whole (garantiekartennummer held);
//    bare defacto.com/colins.com leaked
//    scheme-less (defactokids/colinskids and
//    demographic kin already held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} versicherungskartennummer`,
      `${a}versicherungskartennummer`, `${a}-versicherungskartennummer`,
      `${a} versicherungskartennummern`, `${a}versicherungskartennummern`,
      `${a}-versicherungskartennummern`,
      `${a} versicherungskarte nummer`,
      `${a} versicherungskarten nummer`,
      `${a}-versicherungskarten-nummer`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(
    redactLinks('kühlschrank versicherungskartennummer is required'),
    'kühlschrank versicherungskartennummer is required');
  assert.ok(!/1234/.test(
    redactLinks('kühlschrank garantiekartennummer: 1234')));
  const hosts = ['defacto.com/abdo', 'colins.com/abdo',
    'defactokids.com/abdo', 'colinskids.com/abdo',
    'addaxkids.com/abdo', 'romankids.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope واحد/
//    احد وتمانين/وثمانين/وتمانون/وثمانون يوما,
//    واحد وتمانين, eighty one days,
//    einundachtzig Tage undefined
//    (تمانين يوما / eighty days held).
{
  const full = ['واحد وتمانين يوما', 'واحد وثمانين يوما',
    'واحد وتمانون يوما', 'واحد وثمانون يوما',
    'احد وتمانين يوما', 'احد وثمانين يوما',
    'واحد وتمانين', 'واحد وثمانين',
    'eighty one days', 'eighty-one days',
    'einundachtzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('تمانين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('eighty days'), 'full_day');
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
//    المتاحف/المنشآت التعليمية never matched
//    (مصاريف المعارض/الصالات التعليمية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    for (const n of ['المتاحف', 'المنشآت'])
      cases.push(`${p} ${n} التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المعارض التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الصالات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المسارح التعليمية'));
}

// 6) CSV: Masaram Gondi digits U+11D50–11D59
//    (next digit family after Bhaiksuki) hid a
//    leading formula starter; ICS: Saurashtra
//    tail gaps U+A8DA–A8DF (scan-verified Cn;
//    assigned U+A8D9 digit nine / U+A8E0
//    combining Devanagari zero stay,
//    U+A8C6 already stripped) survived as blank
//    spoofing.
{
  for (let cp = 0x11D50; cp <= 0x11D59; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (let cp = 0xA8DA; cp <= 0xA8DF; cp++)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0xA8C6)}b`), 'ab');
  for (const cp of [0xA8D9, 0xA8E0]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ripe/half apricot and
//    ripe/half apricots typed plain read as
//    wrong password (plain apricot, ripe date,
//    🫐 blueberries held).
{
  const words: Array<[string, string]> = [
    ['apricot', 'ripe apricot'], ['apricot', 'half apricot'],
    ['apricot', 'ripe apricots'], ['apricot', 'half apricots'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['apricot', 'apricot'],
    ['date', 'ripe date'],
    ['🫐', 'blueberries']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت حلول الأحوى, عند/مع حلول حوى, في حلول
//    الأحوى, في/عند/وقت الأحوى, bare الأحوى/حوى
//    fell back to "now" (PM-ish; الأكلف/كلف —
//    the R131 marker — already held, like عند
//    حلول الأعشى). Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const [def, bare] of [['الأحوى', 'حوى']])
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
  for (const s of ['عند حلول الأحوى', 'مع حلول الأحوى',
    'عند حلول الأكلف', 'مع حلول كلف',
    'حلول الأكلف', 'كلف',
    'عند حلول الأعشى', 'مع حلول الأعشى'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول الأحوى', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حوى', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round131SettingsMcp20261221: all checks passed');
