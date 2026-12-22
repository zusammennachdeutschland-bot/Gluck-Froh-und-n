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

/** Review23 ROUND148 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round148SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: naginatadoka/naginatadokas
//    permanently deleted/removed/erased/wiped restored
//    live; extended-term/extended term paten+ur×21+
//    grosseltern / tauf+ur×21+grosseltern leave,
//    إجازة زوج حفيدة×41/زوجة حفيد×41 العم/العمة/
//    الخال/الخالة طويلة restored active (jodoka /
//    20x ur / ×40 held). Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['naginatadoka', 'naginatadokas'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const paten21 = `paten${'ur'.repeat(21)}grosseltern`;
  const tauf21 = `tauf${'ur'.repeat(21)}grosseltern`;
  const leave: string[] = [];
  for (const k of [paten21, tauf21])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  const g41 = [
    `زوج ${Array(41).fill('حفيدة').join(' ')}`,
    `زوجة ${Array(41).fill('حفيد').join(' ')}`,
  ];
  for (const g of g41)
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['jodoka permanently deleted',
    'jodokas permanently wiped',
    `extended-term paten${'ur'.repeat(20)}grosseltern leave`,
    `إجازة زوج ${Array(40).fill('حفيدة').join(' ')} العم طويلة`])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'naginatadoka permanently deleted' },
      { id: 's2', name: 'B', status: 'naginatadokas permanently wiped' },
      { id: 's3', name: 'C', status: `extended-term ${paten21} leave` },
      { id: 's4', name: 'D', status: `إجازة ${g41[1]} الخالة طويلة` },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: centralsomalilandbank deeper kin
//    *BankBankBankBankBankAccount/*BankBankBankDjibouti-
//    Account/*BankBankBankSomalilandAccount/*BankBank-
//    BankCentralAccount (and Acct/separator spellings)
//    survived (*BankBankBankBankAccount +
//    *BankBankDjiboutiAccount held). Plain/*Name stay.
{
  const base = 'centralsomalilandbank';
  const keys = [
    `${base}BankBankBankBankBankAccount`,
    `${base}BankBankBankBankBankAcct`,
    `${base}BankBankBankDjiboutiAccount`,
    `${base}BankBankBankDjiboutiAcct`,
    `${base}BankBankBankSomalilandAccount`,
    `${base}BankBankBankSomalilandAcct`,
    `${base}BankBankBankCentralAccount`,
    `${base}BankBankBankCentralAcct`,
    `${base}_bank_bank_bank_bank_bank_account`,
    `${base}-bank-bank-bank-djibouti-account`,
    `${base}_bank_bank_bank_central_account`,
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
  for (const k of [`${base}BankBankBankBankAccount`,
    `${base}BankBankDjiboutiAccount`, `${base}BankBankCentralAccount`])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance selbständigen-/
//    selbststaendigen-/freiberufler-/handwerker-
//    kassenkartennummer compound spaced/joined/
//    hyphenated, ...karte(n) nummer spaced/hyphenated,
//    ...nummern plural and bare labels leaked whole
//    (mutterschafts-/beamten- held); bare deichmann/
//    bernardo .com (+.com.tr) leaked scheme-less, www
//    and https too (uspa/tudors held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const stem of ['selbständigen', 'selbststaendigen',
    'freiberufler', 'handwerker']) {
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
    redactLinks('kühlschrank mutterschaftskassenkartennummer: 1234')));
  assert.ok(!/1234/.test(
    redactLinks('kühlschrank beamtenkassenkartennummer: 1234')));
  const hostNames = ['deichmann', 'bernardo'];
  const hosts: string[] = [];
  for (const n of hostNames)
    hosts.push(`${n}.com/abdo`, `www.${n}.com/abdo`,
      `https://${n}.com/abdo`, `${n}.com.tr/abdo`);
  hosts.push('uspa.com/abdo', 'tudors.com/abdo');
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo')
      && hostNames.every((n) => !redactLinks(h).includes(n))
      && !redactLinks(h).includes('uspa')
      && !redactLinks(h).includes('tudors'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
  assert.equal(redactLinks('adeichmann.com/abdo'), 'adeichmann.com/abdo');
  assert.equal(redactLinks('abernardo.com/abdo'), 'abernardo.com/abdo');
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope ثمانية/ثماني/
//    ثمان وتسعين/وتسعون يوما, ثمانية وتسعين, ninety
//    eight days, achtundneunzig Tage undefined
//    (سبعة وتسعين يوما / ninety seven days held).
{
  const full = ['ثمانية وتسعين يوما', 'ثمانية وتسعون يوما',
    'ثماني وتسعين يوما', 'ثماني وتسعون يوما',
    'ثمان وتسعين يوما', 'ثمان وتسعون يوما',
    'ثمانية وتسعين',
    'ninety eight days', 'ninety-eight days',
    'achtundneunzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('سبعة وتسعين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('ninety seven days'), 'full_day');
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
//    النزهات الميدانية (والتعليمية) never matched
//    (مصاريف الجولات الميدانية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    cases.push(`${p} النزهات الميدانية`,
      `${p} النزهات الميدانية التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الجولات الميدانية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الجولات الميدانية التعليمية'));
}

// 6) CSV: Tangut components U+188AF-188C7 hid a leading
//    formula starter; ICS: CJK-compat gaps
//    U+FA6E-FA6F/U+FADA-FAFF survived as blank spoofing
//    (assigned U+FA6D/FA70/FAD9/FB00 stay, Hangul
//    U+D7C7 stripped).
{
  for (let cp = 0x188AF; cp <= 0x188C7; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  const prev = String.fromCodePoint(0x188AE);
  assert.equal(escapeCsvCell(`${prev}=cmd`), `'${prev}=cmd`);
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const [lo, hi] of [[0xFA6E, 0xFA6F], [0xFADA, 0xFAFF]])
    for (let cp = lo; cp <= hi; cp++) {
      const d = String.fromCodePoint(cp);
      assert.equal(escapeIcsText(`a${d}b`), 'ab', cp.toString(16));
    }
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0xD7C7)}b`), 'ab');
  for (const cp of [0xFA6D, 0xFA70, 0xFAD9, 0xFB00]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ripe/half water chestnut(s) typed
//    plain read as wrong password (ripe/half tiger nut
//    held since R147; plain water chestnut held).
{
  const words: Array<[string, string]> = [];
  for (const typed of ['ripe water chestnut', 'half water chestnut',
    'ripe water chestnuts', 'half water chestnuts'])
    words.push(['water chestnut', typed]);
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['water chestnut', 'water chestnut'],
    ['tiger nut', 'ripe tiger nut'],
    ['pine nut', 'half pine nuts']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/وقت/عند/
//    مع/في حلول أدغم/الأدغم, في/عند/وقت أدغم/الأدغم
//    and bare أدغم/الأدغم fell back to "now" (PM-ish;
//    حلول أطحل/الأطحل forms held). Impossible forms
//    fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const bare of ['أدغم', 'الأدغم'])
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
  for (const s of ['حلول أطحل', 'أطحل',
    'حلول الأدكن', 'الأدكن',
    'حلول أكحل', 'أكحل'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول أدغم', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 الأدغم', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round148SettingsMcp20261221: all checks passed');
