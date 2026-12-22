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

/** Review23 ROUND145 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round145SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: kyudoka/kyudokas permanently
//    deleted/removed/erased/wiped restored live;
//    extended-term/extended term paten+ur×18+grosseltern /
//    tauf+ur×18+grosseltern leave, إجازة زوج حفيدة×38/
//    زوجة حفيد×38 العم/العمة/الخال/الخالة طويلة restored
//    active (kendoka / 17x ur / ×37 held). Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['kyudoka', 'kyudokas'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const paten18 = `paten${'ur'.repeat(18)}grosseltern`;
  const tauf18 = `tauf${'ur'.repeat(18)}grosseltern`;
  const leave: string[] = [];
  for (const k of [paten18, tauf18])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  const g38 = [
    `زوج ${Array(38).fill('حفيدة').join(' ')}`,
    `زوجة ${Array(38).fill('حفيد').join(' ')}`,
  ];
  for (const g of g38)
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['kendoka permanently deleted',
    'kendokas permanently wiped',
    `extended-term paten${'ur'.repeat(17)}grosseltern leave`,
    `إجازة زوج ${Array(37).fill('حفيدة').join(' ')} العم طويلة`])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'kyudoka permanently deleted' },
      { id: 's2', name: 'B', status: 'kyudokas permanently wiped' },
      { id: 's3', name: 'C', status: `extended-term ${paten18} leave` },
      { id: 's4', name: 'D', status: `إجازة ${g38[1]} الخالة طويلة` },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: bankdjibouticentral/banksomalilandcentral
//    *Account/*Acct/*Number/*AcctNumber/*AcctNo/*BankAccount/
//    *BankAcct/*BankNumber/*BankBankAccount/*BankBankBankAccount
//    and *Djibouti/*DjiboutiAccount/*DjiboutiAcct/*Djiboutian/
//    *DjiboutianAccount/*DjiboutianAcct/*BankDjiboutiAccount/
//    *Somaliland/*SomalilandAccount/*SomalilandAcct/
//    *BankSomalilandAccount/*Central/*CentralAccount/
//    *CentralAcct/*BankCentralAccount kin survived
//    (centralsomalilandbankAcct + bankcentraldjibouti kin
//    held). Plain/*Name stay.
{
  const banks = ['bankdjibouticentral', 'banksomalilandcentral'];
  const keys: string[] = [];
  const obj: any = { name: 'keep', accountName: 'keep',
    sessionNumber: 'keep' };
  for (const b of banks)
    for (const suf of ['Account', 'Acct', 'Number',
      'AcctNumber', 'AcctNo', 'BankAccount',
      'BankAcct', 'BankNumber', 'BankBankAccount',
      'BankBankBankAccount', 'Djibouti', 'DjiboutiAccount',
      'DjiboutiAcct', 'Djiboutian', 'DjiboutianAccount',
      'DjiboutianAcct', 'BankDjiboutiAccount',
      'Somaliland', 'SomalilandAccount', 'SomalilandAcct',
      'BankSomalilandAccount', 'Central',
      'CentralAccount', 'CentralAcct', 'BankCentralAccount'])
      keys.push(b + suf);
  for (const b of banks) {
    obj[b] = 'keep';
    obj[`${b}Name`] = 'keep';
  }
  keys.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of keys)
    assert.ok(!(k in out), `${k} stripped`);
  for (const b of banks) {
    assert.equal(out[b], 'keep', b);
    assert.equal(out[`${b}Name`], 'keep', `${b}Name`);
  }
  assert.equal(out.accountName, 'keep');
  assert.equal(out.sessionNumber, 'keep');
  for (const k of ['centralsomalilandbankAcct',
    'centralsomalilandbankAccount',
    'bankcentraldjiboutiAccount',
    'somalilandbankcentralAcctNo'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance alters-/berufskassenkarten-
//    nummer compound spaced/joined/hyphenated,
//    ...karte(n) nummer spaced/hyphenated, ...nummern
//    plural and bare labels leaked whole
//    (invalidenkassenkartennummer held); bare civil.com
//    (+ probed ebebek/ozdilek/hotic/inci/ninewest/gratis)
//    leaked scheme-less, www and https too
//    (vakkorama/lcwaikiki held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const stem of ['alters', 'berufs']) {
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
    redactLinks('kühlschrank invalidenkassenkartennummer: 1234')));
  const hostNames = ['civil', 'ebebek', 'ozdilek',
    'hotic', 'inci', 'ninewest', 'gratis'];
  const hosts: string[] = [];
  for (const n of hostNames)
    hosts.push(`${n}.com/abdo`, `www.${n}.com/abdo`,
      `https://${n}.com/abdo`);
  hosts.push('vakkorama.com/abdo', 'lcwaikiki.com/abdo');
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo')
      && hostNames.every((n) => !redactLinks(h).includes(n))
      && !redactLinks(h).includes('vakkorama')
      && !redactLinks(h).includes('lcwaikiki'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope خمسة/خمس
//    وتسعين/وتسعون يوما, خمسة وتسعين, ninety five days,
//    fünfundneunzig Tage undefined (أربعة وتسعين يوما /
//    ninety four days held).
{
  const full = ['خمسة وتسعين يوما', 'خمسة وتسعون يوما',
    'خمس وتسعين يوما', 'خمس وتسعون يوما',
    'خمسة وتسعين',
    'ninety five days', 'ninety-five days',
    'fünfundneunzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('أربعة وتسعين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('ninety four days'), 'full_day');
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
//    الزيارات الميدانية (والتعليمية) never matched
//    (مصاريف النزهات/الزيارات التعليمية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    cases.push(`${p} الزيارات الميدانية`,
      `${p} الزيارات الميدانية التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف النزهات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الزيارات التعليمية'));
}

// 6) CSV: Tangut components U+18864-1887C hid a leading
//    formula starter; ICS: Hangul gaps U+D7A4-D7AF
//    (between syllables end U+D7A3 and Jamo Ext-B
//    U+D7B0, verified) survived as blank spoofing
//    (assigned U+D7A3/D7B0 stay, U+ABFA stripped).
{
  for (let cp = 0x18864; cp <= 0x1887C; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  const prev = String.fromCodePoint(0x18863);
  assert.equal(escapeCsvCell(`${prev}=cmd`), `'${prev}=cmd`);
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (let cp = 0xD7A4; cp <= 0xD7AF; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), 'ab', cp.toString(16));
  }
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0xABFA)}b`), 'ab');
  for (const cp of [0xD7A3, 0xD7B0, 0xAC00]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ripe/half brazil nut(s) typed plain
//    read as wrong password (ripe/half filbert held since
//    R144; plain brazil nut held).
{
  const words: Array<[string, string]> = [];
  for (const typed of ['ripe brazil nut', 'half brazil nut',
    'ripe brazil nuts', 'half brazil nuts'])
    words.push(['brazil nut', typed]);
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['brazil nut', 'brazil nut'],
    ['filbert', 'ripe filbert'],
    ['acorn', 'half acorns']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/وقت/عند/
//    مع/في حلول أدهم, في/عند/وقت أدهم fell back to "now"
//    (PM-ish; bare أدهم + الأدهم forms + حلول أرقط held).
//    Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const bare of ['أدهم'])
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
  for (const s of ['حلول الأدهم', 'وقت حلول الأدهم',
    'عند حلول الأدهم', 'مع حلول الأدهم',
    'في حلول الأدهم', 'في الأدهم',
    'عند الأدهم', 'وقت الأدهم', 'الأدهم',
    'حلول أرقط', 'أرقط'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول أدهم', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 أدهم', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round145SettingsMcp20261221: all checks passed');
