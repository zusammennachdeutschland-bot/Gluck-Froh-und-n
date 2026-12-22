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

/** Review23 ROUND143 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round143SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: aikidoka/aikidokas permanently
//    deleted/removed/erased/wiped restored live;
//    extended-term/extended term paten+ur×16+grosseltern /
//    tauf+ur×16+grosseltern leave, إجازة زوج حفيدة×36/
//    زوجة حفيد×36 العم/العمة/الخال/الخالة طويلة restored
//    active (karateka / 15x ur / ×35 held). Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['aikidoka', 'aikidokas'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const paten16 = `paten${'ur'.repeat(16)}grosseltern`;
  const tauf16 = `tauf${'ur'.repeat(16)}grosseltern`;
  const leave: string[] = [];
  for (const k of [paten16, tauf16])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  const g36 = [
    `زوج ${Array(36).fill('حفيدة').join(' ')}`,
    `زوجة ${Array(36).fill('حفيد').join(' ')}`,
  ];
  for (const g of g36)
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['karateka permanently deleted',
    'karatekas permanently wiped',
    `extended-term paten${'ur'.repeat(15)}grosseltern leave`,
    `إجازة زوج ${Array(35).fill('حفيدة').join(' ')} العم طويلة`])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'aikidoka permanently deleted' },
      { id: 's2', name: 'B', status: 'aikidokas permanently wiped' },
      { id: 's3', name: 'C', status: `extended-term ${paten16} leave` },
      { id: 's4', name: 'D', status: `إجازة ${g36[1]} الخالة طويلة` },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: centralbanksomaliland/somalilandcentralbank +
//    djibouticentralbank/centraldjiboutibank *Account/*Acct/
//    *Number/*AcctNumber/*AcctNo/*BankAccount/*BankAcct/
//    *BankNumber/*BankBankAccount/*BankBankBankAccount and
//    *Djibouti/*DjiboutiAccount/*DjiboutiAcct/*Djiboutian/
//    *DjiboutianAccount/*DjiboutianAcct/*BankDjiboutiAccount/
//    *Somaliland/*SomalilandAccount/*SomalilandAcct/
//    *BankSomalilandAccount/*Central/*CentralAccount/
//    *CentralAcct/*BankCentralAccount kin survived
//    (centralbankdjibouti kin held, R142). Plain/*Name stay.
{
  const banks = ['centralbanksomaliland', 'somalilandcentralbank',
    'djibouticentralbank', 'centraldjiboutibank'];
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
  for (const k of ['centralbankdjiboutiAccount',
    'djibouticentralAcct', 'somalilandcentralNumber',
    'centralsomalilandAcctNo'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance waisenkassenkartennummer
//    compound spaced/joined/hyphenated, ...karte(n) nummer
//    spaced/hyphenated, ...nummern plural and bare labels
//    leaked whole (witwenkassenkartennummer held); bare
//    dagi.com (+ probed boyner/twn/altinyildiz/lufian/desa/
//    machka/suwen) leaked scheme-less, www and https too
//    (suvari/mavi held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const stem of ['waisen']) {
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
    redactLinks('kühlschrank witwenkassenkartennummer: 1234')));
  const hostNames = ['dagi', 'boyner', 'twn', 'altinyildiz',
    'lufian', 'desa', 'machka', 'suwen'];
  const hosts: string[] = [];
  for (const n of hostNames)
    hosts.push(`${n}.com/abdo`, `www.${n}.com/abdo`,
      `https://${n}.com/abdo`);
  hosts.push('suvari.com/abdo', 'mavi.com/abdo');
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo')
      && hostNames.every((n) => !redactLinks(h).includes(n))
      && !redactLinks(h).includes('suvari')
      && !redactLinks(h).includes('mavi'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope ثلاثة/ثلاث/تلاتة
//    وتسعين/وتسعون يوما, ثلاثة وتسعين, ninety three days,
//    dreiundneunzig Tage undefined (اثنين وتسعين يوما /
//    ninety two days held).
{
  const full = ['ثلاثة وتسعين يوما', 'ثلاثة وتسعون يوما',
    'ثلاث وتسعين يوما', 'ثلاث وتسعون يوما',
    'تلاتة وتسعين يوما', 'تلاتة وتسعون يوما',
    'ثلاثة وتسعين',
    'ninety three days', 'ninety-three days',
    'dreiundneunzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('اثنين وتسعين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('ninety two days'), 'full_day');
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
//    الجولات التعليمية never matched
//    (مصاريف المخيمات التعليمية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    cases.push(`${p} الجولات التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المخيمات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المعسكرات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المشروعات التعليمية'));
}

// 6) CSV: Tangut components U+18832-1884A hid a leading
//    formula starter; ICS: Meetei Mayek gaps U+ABEE-ABEF
//    (after Cherokee Supp./Meetei ABC0-ABED, before digits
//    ABF0-ABF9, verified) survived as blank spoofing
//    (assigned U+AB70/ABBF/ABED/ABF0 stay, U+AB6F stripped).
{
  for (let cp = 0x18832; cp <= 0x1884A; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  const prev = String.fromCodePoint(0x18831);
  assert.equal(escapeCsvCell(`${prev}=cmd`), `'${prev}=cmd`);
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0xABEE, 0xABEF]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), 'ab', cp.toString(16));
  }
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0xAB6F)}b`), 'ab');
  for (const cp of [0xAB70, 0xABBF, 0xABED, 0xABF0]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ripe/half acorn(s) typed plain read
//    as wrong password (ripe/half pecan held since R142;
//    plain acorn held).
{
  const words: Array<[string, string]> = [];
  for (const sym of ['acorn'])
    for (const typed of [`ripe ${sym}`, `half ${sym}`,
      `ripe ${sym}s`, `half ${sym}s`])
      words.push([sym, typed]);
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['acorn', 'acorn'],
    ['pecan', 'ripe pecan'],
    ['macadamia', 'half macadamias']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/وقت/عند/
//    مع/في حلول أرقش/الأرقش, في/عند/وقت أرقش/الأرقش,
//    bare أرقش/الأرقش fell back to "now" (PM-ish;
//    حلول أبلق held). Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const bare of ['أرقش', 'الأرقش'])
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
  for (const s of ['حلول أبلق', 'وقت حلول أبلق',
    'عند حلول أبلق', 'مع حلول أبلق',
    'في حلول أبلق', 'في أبلق',
    'عند أبلق', 'وقت أبلق', 'أبلق'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول أرقش', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 أرقش', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round143SettingsMcp20261221: all checks passed');
