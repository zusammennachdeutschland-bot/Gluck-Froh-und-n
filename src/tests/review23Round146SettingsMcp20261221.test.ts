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

/** Review23 ROUND146 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round146SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: iaidoka/iaidokas permanently
//    deleted/removed/erased/wiped restored live;
//    extended-term/extended term paten+ur×19+grosseltern /
//    tauf+ur×19+grosseltern leave, إجازة زوج حفيدة×39/
//    زوجة حفيد×39 العم/العمة/الخال/الخالة طويلة restored
//    active (kyudoka / 18x ur / ×38 held). Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['iaidoka', 'iaidokas'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const paten19 = `paten${'ur'.repeat(19)}grosseltern`;
  const tauf19 = `tauf${'ur'.repeat(19)}grosseltern`;
  const leave: string[] = [];
  for (const k of [paten19, tauf19])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  const g39 = [
    `زوج ${Array(39).fill('حفيدة').join(' ')}`,
    `زوجة ${Array(39).fill('حفيد').join(' ')}`,
  ];
  for (const g of g39)
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['kyudoka permanently deleted',
    'kyudokas permanently wiped',
    `extended-term paten${'ur'.repeat(18)}grosseltern leave`,
    `إجازة زوج ${Array(38).fill('حفيدة').join(' ')} العم طويلة`])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'iaidoka permanently deleted' },
      { id: 's2', name: 'B', status: 'iaidokas permanently wiped' },
      { id: 's3', name: 'C', status: `extended-term ${paten19} leave` },
      { id: 's4', name: 'D', status: `إجازة ${g39[1]} الخالة طويلة` },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: centralsomalilandbank deeper kin
//    *BankBankBankAccount/*BankDjiboutiAccount/
//    *BankSomalilandAccount/*BankCentralAccount (and
//    Acct/separator spellings) survived
//    (centralsomalilandbankAccount + centraldjiboutibank
//    deeper kin held). Plain/*Name stay.
{
  const base = 'centralsomalilandbank';
  const keys = [
    `${base}BankBankBankAccount`, `${base}BankBankBankAcct`,
    `${base}BankDjiboutiAccount`, `${base}BankDjiboutiAcct`,
    `${base}BankSomalilandAccount`, `${base}BankSomalilandAcct`,
    `${base}BankCentralAccount`, `${base}BankCentralAcct`,
    `${base}_bank_bank_bank_account`,
    `${base}-bank-djibouti-account`,
    `${base}_bank_central_account`,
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
  for (const k of [`${base}Account`, `${base}Acct`,
    'centraldjiboutibankBankBankBankAccount',
    'centraldjiboutibankBankDjiboutiAccount',
    'centraldjiboutibankBankCentralAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance unfall-/sozial-/
//    gesundheitskassenkartennummer compound
//    spaced/joined/hyphenated, ...karte(n) nummer
//    spaced/hyphenated, ...nummern plural and bare
//    labels leaked whole (alters-/berufs- held); bare
//    watsons/a101/bim/sok/carrefoursa/teknosa/vatan
//    .com (+.com.tr) leaked scheme-less, www and
//    https too (civil/gratis held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const stem of ['unfall', 'sozial', 'gesundheits']) {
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
    redactLinks('kühlschrank alterskassenkartennummer: 1234')));
  assert.ok(!/1234/.test(
    redactLinks('kühlschrank berufskassenkartennummer: 1234')));
  const hostNames = ['watsons', 'a101', 'bim', 'sok',
    'carrefoursa', 'teknosa', 'vatan'];
  const hosts: string[] = [];
  for (const n of hostNames)
    hosts.push(`${n}.com/abdo`, `www.${n}.com/abdo`,
      `https://${n}.com/abdo`, `${n}.com.tr/abdo`);
  hosts.push('civil.com/abdo', 'gratis.com/abdo');
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo')
      && hostNames.every((n) => !redactLinks(h).includes(n))
      && !redactLinks(h).includes('civil')
      && !redactLinks(h).includes('gratis'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
  assert.equal(redactLinks('asok.com/abdo'), 'asok.com/abdo');
  assert.equal(redactLinks('abim.com/abdo'), 'abim.com/abdo');
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope ستة/ست
//    وتسعين/وتسعون يوما, ستة وتسعين, ninety six days,
//    sechsundneunzig Tage undefined (خمسة وتسعين يوما /
//    ninety five days held).
{
  const full = ['ستة وتسعين يوما', 'ستة وتسعون يوما',
    'ست وتسعين يوما', 'ست وتسعون يوما',
    'ستة وتسعين',
    'ninety six days', 'ninety-six days',
    'sechsundneunzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('خمسة وتسعين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('ninety five days'), 'full_day');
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
//    الرحلات الميدانية (والتعليمية) never matched
//    (مصاريف الزيارات الميدانية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    cases.push(`${p} الرحلات الميدانية`,
      `${p} الرحلات الميدانية التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الزيارات الميدانية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الزيارات الميدانية التعليمية'));
}

// 6) CSV: Tangut components U+1887D-18895 hid a leading
//    formula starter; ICS: Hangul tail gaps
//    U+D7FC-D7FF survived as blank spoofing
//    (assigned U+D7B0/D7CB/D7FB stay, U+D7A4 stripped).
{
  for (let cp = 0x1887D; cp <= 0x18895; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  const prev = String.fromCodePoint(0x1887C);
  assert.equal(escapeCsvCell(`${prev}=cmd`), `'${prev}=cmd`);
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (let cp = 0xD7FC; cp <= 0xD7FF; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), 'ab', cp.toString(16));
  }
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0xD7A4)}b`), 'ab');
  for (const cp of [0xD7B0, 0xD7CB, 0xD7FB, 0xAC00]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ripe/half pine nut(s) typed plain
//    read as wrong password (ripe/half brazil nut held
//    since R145; plain pine nut held).
{
  const words: Array<[string, string]> = [];
  for (const typed of ['ripe pine nut', 'half pine nut',
    'ripe pine nuts', 'half pine nuts'])
    words.push(['pine nut', typed]);
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['pine nut', 'pine nut'],
    ['brazil nut', 'ripe brazil nut'],
    ['filbert', 'half filberts']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/وقت/عند/
//    مع/في حلول أكحل/أغبر, في/عند/وقت أكحل/أغبر and
//    bare أغبر fell back to "now" (PM-ish; bare أكحل +
//    عند/مع حلول أكحل + الأكحل/الأغبر forms + أدهم
//    held). Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const bare of ['أكحل', 'أغبر'])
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
  for (const s of ['حلول الأكحل', 'الأكحل',
    'حلول الأغبر', 'الأغبر',
    'حلول أدهم', 'أدهم'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول أكحل', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 أغبر', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round146SettingsMcp20261221: all checks passed');
