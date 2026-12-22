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

/** Review23 ROUND142 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round142SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: karateka/karatekas permanently
//    deleted/removed/erased/wiped restored live;
//    extended-term/extended term paten+ur×15+grosseltern /
//    tauf+ur×15+grosseltern leave, إجازة زوج حفيدة×35/
//    زوجة حفيد×35 العم/العمة/الخال/الخالة طويلة restored
//    active (14x ur / ×34 / judoka held). Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['karateka', 'karatekas'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const paten15 = `paten${'ur'.repeat(15)}grosseltern`;
  const tauf15 = `tauf${'ur'.repeat(15)}grosseltern`;
  const leave: string[] = [];
  for (const k of [paten15, tauf15])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  const g35 = [
    `زوج ${Array(35).fill('حفيدة').join(' ')}`,
    `زوجة ${Array(35).fill('حفيد').join(' ')}`,
  ];
  for (const g of g35)
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['karateka permanently deleted',
    'karatekas permanently wiped',
    `extended-term paten${'ur'.repeat(14)}grosseltern leave`,
    `إجازة زوج ${Array(34).fill('حفيدة').join(' ')} العم طويلة`])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'karateka permanently deleted' },
      { id: 's2', name: 'B', status: 'karatekas permanently wiped' },
      { id: 's3', name: 'C', status: `extended-term ${paten15} leave` },
      { id: 's4', name: 'D', status: `إجازة ${g35[1]} الخالة طويلة` },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: centralbankdjibouti/djibouticentral +
//    somalilandcentral/centralsomaliland *Account/*Acct/*Number/
//    *AcctNumber/*AcctNo/*BankAccount/*BankAcct/*BankNumber/
//    *BankBankAccount/*BankBankBankAccount and *Djibouti/
//    *DjiboutiAccount/*DjiboutiAcct/*Djiboutian/
//    *DjiboutianAccount/*DjiboutianAcct/*BankDjiboutiAccount/
//    *Somaliland/*SomalilandAccount/*SomalilandAcct/
//    *BankSomalilandAccount/*Central/*CentralAccount/
//    *CentralAcct/*BankCentralAccount kin survived
//    (djiboutibank kin held, R141). Plain/*Name stay.
{
  const banks = ['centralbankdjibouti', 'djibouticentral',
    'somalilandcentral', 'centralsomaliland'];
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
  for (const k of ['djiboutibankAccount', 'bankdjiboutiAcct',
    'somalilandbankNumber'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance eltern-/
//    witwenkassenkartennummer compound spaced/joined/
//    hyphenated, ...karte(n) nummer spaced/hyphenated,
//    ...nummern plural and bare labels leaked whole
//    (arbeitslosenkassenkartennummer held); bare
//    suvari.com/ramsey.com/avva.com leaked scheme-less,
//    www and https too (pierrecardin held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const stem of ['eltern', 'witwen']) {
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
    redactLinks('kühlschrank arbeitslosenkassenkartennummer: 1234')));
  const hosts = ['suvari.com/abdo', 'ramsey.com/abdo',
    'avva.com/abdo',
    'www.suvari.com/abdo', 'www.ramsey.com/abdo',
    'www.avva.com/abdo',
    'https://suvari.com/abdo', 'https://ramsey.com/abdo',
    'https://avva.com/abdo',
    'pierrecardin.com/abdo', 'kigili.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo')
      && !redactLinks(h).includes('suvari')
      && !redactLinks(h).includes('ramsey')
      && !redactLinks(h).includes('avva')
      && !redactLinks(h).includes('pierrecardin')
      && !redactLinks(h).includes('kigili'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope اثنين/اثنتين
//    وتسعين/وتسعون يوما, اثنين وتسعين, ninety two days,
//    zweiundneunzig Tage undefined (واحد وتسعين يوما /
//    ninety one days held).
{
  const full = ['اثنين وتسعين يوما', 'اثنين وتسعون يوما',
    'اثنتين وتسعين يوما', 'اثنتين وتسعون يوما',
    'اثنين وتسعين',
    'ninety two days', 'ninety-two days',
    'zweiundneunzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('واحد وتسعين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('ninety one days'), 'full_day');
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
//    المخيمات التعليمية never matched
//    (مصاريف المعسكرات التعليمية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    cases.push(`${p} المخيمات التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المعسكرات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المشروعات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الخطط التعليمية'));
}

// 6) CSV: Tangut numerals/components U+18819-18831 hid
//    a leading formula starter; ICS: Latin Extended-E
//    gaps U+AB6C-AB6F (AB30-AB6B all assigned, verified)
//    survived as blank spoofing (assigned U+AB30/AB6B/
//    AB70 stay, U+AB2F stripped).
{
  for (let cp = 0x18819; cp <= 0x18831; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  const nyi = String.fromCodePoint(0x1E140);
  assert.equal(escapeCsvCell(`${nyi}=cmd`), `'${nyi}=cmd`);
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0xAB6C, 0xAB6D, 0xAB6E, 0xAB6F]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), 'ab', cp.toString(16));
  }
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0xAB2F)}b`), 'ab');
  for (const cp of [0xAB30, 0xAB6B, 0xAB70]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ripe/half pecan(s) and
//    macadamia(s) typed plain read as wrong password
//    (ripe/half walnut held since R141; plain pecan held).
{
  const words: Array<[string, string]> = [];
  for (const sym of ['pecan', 'macadamia'])
    for (const typed of [`ripe ${sym}`, `half ${sym}`,
      `ripe ${sym}s`, `half ${sym}s`])
      words.push([sym, typed]);
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['pecan', 'pecan'],
    ['walnut', 'ripe walnut'],
    ['hazelnut', 'half hazelnuts']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/وقت/عند/
//    مع/في حلول أبلق/الأبلق, في/عند/وقت أبلق/الأبلق,
//    bare أبلق/الأبلق fell back to "now" (PM-ish;
//    حلول أبرق held). Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const bare of ['أبلق', 'الأبلق'])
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
  for (const s of ['حلول أرعد', 'وقت حلول أرعد',
    'عند حلول أرعد', 'مع حلول أرعد',
    'في حلول أرعد', 'في أرعد',
    'عند أرعد', 'وقت أرعد', 'أرعد'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول أبلق', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 أبلق', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round142SettingsMcp20261221: all checks passed');
