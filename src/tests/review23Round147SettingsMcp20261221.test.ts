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

/** Review23 ROUND147 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round147SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: jodoka/jodokas permanently
//    deleted/removed/erased/wiped restored live;
//    extended-term/extended term paten+ur×20+grosseltern /
//    tauf+ur×20+grosseltern leave, إجازة زوج حفيدة×40/
//    زوجة حفيد×40 العم/العمة/الخال/الخالة طويلة restored
//    active (iaidoka / 19x ur / ×39 held). Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['jodoka', 'jodokas'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const paten20 = `paten${'ur'.repeat(20)}grosseltern`;
  const tauf20 = `tauf${'ur'.repeat(20)}grosseltern`;
  const leave: string[] = [];
  for (const k of [paten20, tauf20])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  const g40 = [
    `زوج ${Array(40).fill('حفيدة').join(' ')}`,
    `زوجة ${Array(40).fill('حفيد').join(' ')}`,
  ];
  for (const g of g40)
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['iaidoka permanently deleted',
    'iaidokas permanently wiped',
    `extended-term paten${'ur'.repeat(19)}grosseltern leave`,
    `إجازة زوج ${Array(39).fill('حفيدة').join(' ')} العم طويلة`])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'jodoka permanently deleted' },
      { id: 's2', name: 'B', status: 'jodokas permanently wiped' },
      { id: 's3', name: 'C', status: `extended-term ${paten20} leave` },
      { id: 's4', name: 'D', status: `إجازة ${g40[1]} الخالة طويلة` },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: centralsomalilandbank deeper kin
//    *BankBankBankBankAccount/*BankBankDjiboutiAccount/
//    *BankBankSomalilandAccount/*BankBankCentralAccount
//    (and Acct/separator spellings) survived
//    (*BankBankBankAccount + *BankDjiboutiAccount held).
//    Plain/*Name stay.
{
  const base = 'centralsomalilandbank';
  const keys = [
    `${base}BankBankBankBankAccount`, `${base}BankBankBankBankAcct`,
    `${base}BankBankDjiboutiAccount`, `${base}BankBankDjiboutiAcct`,
    `${base}BankBankSomalilandAccount`, `${base}BankBankSomalilandAcct`,
    `${base}BankBankCentralAccount`, `${base}BankBankCentralAcct`,
    `${base}_bank_bank_bank_bank_account`,
    `${base}-bank-bank-djibouti-account`,
    `${base}_bank_bank_central_account`,
  ];
  const obj: any = { name: 'keep', accountName: 'keep',
    sessionNumber: 'keep', [base]: 'keep', [`${base}Name`]: 'keep' };
  keys.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of keys)
    assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out[base], 'keep');
  assert.equal(out[`${base}Name`], 'keep');
  assert.equal(out.accountName, 'keep');
  assert.equal(out.sessionNumber, 'keep');
  for (const k of [`${base}BankBankBankAccount`,
    `${base}BankDjiboutiAccount`, `${base}BankCentralAccount`])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance mutterschafts-/
//    vaterschafts-/beamtenkassenkartennummer compound
//    spaced/joined/hyphenated, ...karte(n) nummer
//    spaced/hyphenated, ...nummern plural and bare
//    labels leaked whole (unfall-/sozial- held); bare
//    uspa/tudors .com (+.com.tr) leaked scheme-less,
//    www and https too (watsons held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const stem of ['mutterschafts', 'vaterschafts', 'beamten']) {
    for (const a of apps)
      for (const t of [`${a} ${stem}kassenkartennummer`,
        `${a}${stem}kassenkartennummer`,
        `${a}-${stem}kassenkartennummer`,
        `${a} ${stem}kassenkartennummern`,
        `${a}${stem}kassenkartennummern`,
        `${a}-${stem}kassenkartennummern`,
        `${a} ${stem}kassenkarte nummer`,
        `${a} ${stem}kassenkarten nummer`,
        `${a}-${stem}kassenkarten-nummer`])
        assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
          `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
    for (const t of [`${stem}kassenkartennummer`,
      `${stem}kassenkartennummern`,
      `${stem}kassenkarte nummer`,
      `${stem}kassenkarten nummer`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `bare redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
    assert.equal(
      redactLinks(`kühlschrank ${stem}kassenkartennummer is required`),
      `kühlschrank ${stem}kassenkartennummer is required`);
    assert.equal(
      redactLinks(`${stem}kassenkartennummer is required`),
      `${stem}kassenkartennummer is required`);
  }
  assert.ok(!/1234/.test(
    redactLinks('kühlschrank unfallkassenkartennummer: 1234')));
  assert.ok(!/1234/.test(
    redactLinks('kühlschrank sozialkassenkartennummer: 1234')));
  const hostNames = ['uspa', 'tudors'];
  const hosts: string[] = [];
  for (const n of hostNames)
    hosts.push(`${n}.com/abdo`, `www.${n}.com/abdo`,
      `https://${n}.com/abdo`, `${n}.com.tr/abdo`);
  hosts.push('watsons.com/abdo', 'vatan.com/abdo');
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo')
      && hostNames.every((n) => !redactLinks(h).includes(n))
      && !redactLinks(h).includes('watsons')
      && !redactLinks(h).includes('vatan'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
  assert.equal(redactLinks('auspa.com/abdo'), 'auspa.com/abdo');
  assert.equal(redactLinks('atudors.com/abdo'), 'atudors.com/abdo');
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope سبعة/سبع
//    وتسعين/وتسعون يوما, سبعة وتسعين, ninety seven days,
//    siebenundneunzig Tage undefined (ستة وتسعين يوما /
//    ninety six days held).
{
  const full = ['سبعة وتسعين يوما', 'سبعة وتسعون يوما',
    'سبع وتسعين يوما', 'سبع وتسعون يوما',
    'سبعة وتسعين',
    'ninety seven days', 'ninety-seven days',
    'siebenundneunzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('ستة وتسعين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('ninety six days'), 'full_day');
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
//    الجولات الميدانية (والتعليمية) never matched
//    (مصاريف الرحلات الميدانية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    cases.push(`${p} الجولات الميدانية`,
      `${p} الجولات الميدانية التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الرحلات الميدانية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الرحلات الميدانية التعليمية'));
}

// 6) CSV: Tangut components U+18896-188AE hid a leading
//    formula starter; ICS: Hangul gaps U+D7C7-D7CA
//    survived as blank spoofing (assigned
//    U+D7C6/D7CB/D7FB stay, U+D7FC stripped).
{
  for (let cp = 0x18896; cp <= 0x188AE; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  const prev = String.fromCodePoint(0x18895);
  assert.equal(escapeCsvCell(`${prev}=cmd`), `'${prev}=cmd`);
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (let cp = 0xD7C7; cp <= 0xD7CA; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), 'ab', cp.toString(16));
  }
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0xD7FC)}b`), 'ab');
  for (const cp of [0xD7C6, 0xD7CB, 0xD7FB, 0xAC00]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ripe/half tiger nut(s) typed plain
//    read as wrong password (ripe/half pine nut held
//    since R146; plain tiger nut held).
{
  const words: Array<[string, string]> = [];
  for (const typed of ['ripe tiger nut', 'half tiger nut',
    'ripe tiger nuts', 'half tiger nuts'])
    words.push(['tiger nut', typed]);
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['tiger nut', 'tiger nut'],
    ['pine nut', 'ripe pine nut'],
    ['filbert', 'half filberts']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/وقت/عند/
//    مع/في حلول أدكن/أطحل, في/عند/وقت أدكن/أطحل and
//    bare أطحل fell back to "now" (PM-ish; bare أدكن +
//    عند/مع حلول أدكن + الأدكن forms held; الأطحل kin
//    new). Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const bare of ['أدكن', 'أطحل'])
    forms.push(`حلول ${bare}`, `وقت حلول ${bare}`,
      `عند حلول ${bare}`, `مع حلول ${bare}`,
      `في حلول ${bare}`, `في ${bare}`,
      `عند ${bare}`, `وقت ${bare}`, bare);
  for (const bare of ['الأطحل'])
    forms.push(`حلول ${bare}`, `وقت حلول ${bare}`,
      `عند حلول ${bare}`, `مع حلول ${bare}`,
      `في حلول ${bare}`, `في ${bare}`,
      `عند ${bare}`, `وقت ${bare}`, bare);
  for (const s of forms) {
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`21.12.2025 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`2025-12-21 12:30 ${s}`, fb),
      new Date(2025, 11, 21, 12, 30).getTime(), s);
  }
  for (const s of ['حلول الأدكن', 'الأدكن',
    'حلول أكحل', 'أكحل',
    'حلول أغبر', 'أغبر'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول أدكن', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 أطحل', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round147SettingsMcp20261221: all checks passed');
