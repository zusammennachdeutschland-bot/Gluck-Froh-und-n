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

/** Review23 ROUND134 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round134SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: sprinter/sprinters
//    permanently deleted/removed/erased/wiped
//    restored live (jogger/runner held);
//    extended-term/extended term
//    patenurururururururgrosseltern (7x ur)/
//    taufurururururururgrosseltern leave,
//    إجازة زوج حفيدة×27/زوجة حفيد×27 العم/العمة/
//    الخال/الخالة طويلة restored active
//    (6x ur paten...grosseltern leave and
//    إجازة زوج حفيدة×26 العم طويلة held).
//    Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['sprinter', 'sprinters'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const leave: string[] = [];
  for (const k of ['patenurururururururgrosseltern',
    'taufurururururururgrosseltern'])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  const g27 = [
    `زوج ${Array(27).fill('حفيدة').join(' ')}`,
    `زوجة ${Array(27).fill('حفيد').join(' ')}`,
  ];
  for (const g of g27)
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['jogger permanently deleted',
    'runners permanently wiped',
    'extended-term patenururururururgrosseltern leave',
    `إجازة زوج ${Array(26).fill('حفيدة').join(' ')} العم طويلة`])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'sprinter permanently deleted' },
      { id: 's2', name: 'B', status: 'sprinters permanently wiped' },
      { id: 's3', name: 'C', status: 'extended-term patenurururururururgrosseltern leave' },
      { id: 's4', name: 'D', status: `إجازة ${g27[1]} الخالة طويلة` },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: Eritrean nationalbankoferitrea/
//    centralbankoferitrea/bankofasmara (and
//    bankoferitrea itself) *Account/*Acct/*Number/
//    *AcctNumber/*AcctNo/*BankAccount/*BankAcct/
//    *BankNumber/*BankBankAccount/
//    *BankBankBankAccount and all four
//    *Eritrea/*EritreaAccount/*EritreaAcct/
//    *Eritrean/*EritreanAccount/
//    *BankEritreaAccount/*Asmara/*AsmaraAccount/
//    *AsmaraAcct/*BankAsmaraAccount kin survived
//    (housingandcommercebankoferitreaAccount
//    already stripped, R133). Plain/*Name stay.
{
  const banks = ['nationalbankoferitrea',
    'centralbankoferitrea', 'bankofasmara', 'bankoferitrea'];
  const keys: string[] = [];
  const obj: any = { name: 'keep', accountName: 'keep',
    sessionNumber: 'keep' };
  for (const b of banks)
    for (const suf of ['Account', 'Acct', 'Number',
      'AcctNumber', 'AcctNo', 'BankAccount',
      'BankAcct', 'BankNumber', 'BankBankAccount',
      'BankBankBankAccount', 'Eritrea', 'EritreaAccount',
      'EritreaAcct', 'Eritrean', 'EritreanAccount',
      'BankEritreaAccount', 'Asmara', 'AsmaraAccount',
      'AsmaraAcct', 'BankAsmaraAccount'])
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
  for (const k of ['housingandcommercebankoferitreaAccount',
    'commercialbankoferitreaAccount', 'eidbAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance
//    pflegekassenkartennummer compound
//    spaced/joined/hyphenated,
//    pflegekassenkarte(n) nummer
//    spaced/hyphenated and
//    pflegekassenkartennummern plural labels
//    leaked whole (krankenkassenkartennummer
//    held); bare roman.com leaked whole and
//    addax.com only partially redacted
//    (adda[link-redacted]) scheme-less, www and
//    https roman/addax too (romankids/addaxkids
//    and bare vakko/beymen already held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} pflegekassenkartennummer`,
      `${a}pflegekassenkartennummer`, `${a}-pflegekassenkartennummer`,
      `${a} pflegekassenkartennummern`, `${a}pflegekassenkartennummern`,
      `${a}-pflegekassenkartennummern`,
      `${a} pflegekassenkarte nummer`,
      `${a} pflegekassenkarten nummer`,
      `${a}-pflegekassenkarten-nummer`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(
    redactLinks('kühlschrank pflegekassenkartennummer is required'),
    'kühlschrank pflegekassenkartennummer is required');
  assert.ok(!/1234/.test(
    redactLinks('kühlschrank krankenkassenkartennummer: 1234')));
  const hosts = ['roman.com/abdo', 'addax.com/abdo',
    'www.roman.com/abdo', 'www.addax.com/abdo',
    'https://roman.com/abdo', 'https://addax.com/abdo',
    'romankids.com/abdo', 'addaxkids.com/abdo',
    'vakko.com/abdo', 'beymen.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo')
      && !redactLinks(h).includes('adda')
      && !redactLinks(h).includes('roman'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope أربعة/
//    اربعة/أربع/أربعه وتمانين/وتمانون يوما,
//    أربعة وثمانين/وثمانون يوما, أربعة وتمانين,
//    eighty four days, vierundachtzig Tage
//    undefined (تلاتة وتمانين يوما /
//    eighty three days held).
{
  const full = ['أربعة وتمانين يوما', 'أربعة وتمانون يوما',
    'اربعة وتمانين يوما', 'اربعة وتمانون يوما',
    'أربع وتمانين يوما', 'أربع وتمانون يوما',
    'أربعه وتمانين يوما', 'أربعه وتمانون يوما',
    'أربعة وثمانين يوما', 'أربعة وثمانون يوما',
    'أربعة وتمانين',
    'eighty four days', 'eighty-four days',
    'vierundachtzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('تلاتة وتمانين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('eighty three days'), 'full_day');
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
//    الجمعيات/النقابات التعليمية never matched
//    (مصاريف الشركات/الجهات التعليمية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    for (const n of ['الجمعيات', 'النقابات'])
      cases.push(`${p} ${n} التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الشركات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الجهات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المتاحف التعليمية'));
}

// 6) CSV: Mro digits U+16A60–16A69 (next digit
//    family after Kawi, assignment verified)
//    hid a leading formula starter; ICS: Javanese
//    gap U+A9CE (scan-verified Cn; assigned
//    U+A9CD/U+A9CF stay, U+A97D already
//    stripped) survived as blank spoofing.
{
  for (let cp = 0x16A60; cp <= 0x16A69; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  const kawi = String.fromCodePoint(0x11F50);
  assert.equal(escapeCsvCell(`${kawi}=cmd`), `'${kawi}=cmd`);
  assert.equal(escapeCsvCell('plain'), 'plain');
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0xA9CE)}b`), 'ab');
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0xA97D)}b`), 'ab');
  for (const cp of [0xA9CD, 0xA9CF]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ripe/half persimmon and
//    ripe/half persimmons typed plain read as
//    wrong password (ripe/half nectarine already
//    held since R133; plain persimmon held).
{
  const words: Array<[string, string]> = [
    ['persimmon', 'ripe persimmon'], ['persimmon', 'half persimmon'],
    ['persimmon', 'ripe persimmons'], ['persimmon', 'half persimmons'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['persimmon', 'persimmon'],
    ['nectarine', 'ripe nectarine'],
    ['nectarine', 'half nectarines'],
    ['plum', 'ripe plum']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت حلول سحم, في حلول سحم, في/عند/وقت سحم
//    fell back to "now" (PM-ish; عند/مع حلول سحم,
//    bare سحم and definite السحم forms already
//    held, like حلول دهم). Impossible forms
//    fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const bare of ['سحم'])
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
  for (const s of ['حلول السحم', 'وقت حلول السحم',
    'عند حلول السحم', 'مع حلول السحم',
    'في حلول السحم', 'في السحم',
    'عند السحم', 'وقت السحم', 'السحم',
    'عند حلول دهم', 'دهم'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول سحم', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 سحم', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round134SettingsMcp20261221: all checks passed');
