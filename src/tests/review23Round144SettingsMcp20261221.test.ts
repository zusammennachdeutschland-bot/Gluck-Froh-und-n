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

/** Review23 ROUND144 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round144SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: kendoka/kendokas permanently
//    deleted/removed/erased/wiped restored live;
//    extended-term/extended term paten+ur×17+grosseltern /
//    tauf+ur×17+grosseltern leave, إجازة زوج حفيدة×37/
//    زوجة حفيد×37 العم/العمة/الخال/الخالة طويلة restored
//    active (aikidoka / 16x ur / ×36 held). Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['kendoka', 'kendokas'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const paten17 = `paten${'ur'.repeat(17)}grosseltern`;
  const tauf17 = `tauf${'ur'.repeat(17)}grosseltern`;
  const leave: string[] = [];
  for (const k of [paten17, tauf17])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  const g37 = [
    `زوج ${Array(37).fill('حفيدة').join(' ')}`,
    `زوجة ${Array(37).fill('حفيد').join(' ')}`,
  ];
  for (const g of g37)
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['aikidoka permanently deleted',
    'aikidokas permanently wiped',
    `extended-term paten${'ur'.repeat(16)}grosseltern leave`,
    `إجازة زوج ${Array(36).fill('حفيدة').join(' ')} العم طويلة`])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'kendoka permanently deleted' },
      { id: 's2', name: 'B', status: 'kendokas permanently wiped' },
      { id: 's3', name: 'C', status: `extended-term ${paten17} leave` },
      { id: 's4', name: 'D', status: `إجازة ${g37[1]} الخالة طويلة` },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: bankcentraldjibouti/djiboutibankcentral +
//    bankcentralsomaliland/somalilandbankcentral *Account/*Acct/
//    *Number/*AcctNumber/*AcctNo/*BankAccount/*BankAcct/
//    *BankNumber/*BankBankAccount/*BankBankBankAccount and
//    *Djibouti/*DjiboutiAccount/*DjiboutiAcct/*Djiboutian/
//    *DjiboutianAccount/*DjiboutianAcct/*BankDjiboutiAccount/
//    *Somaliland/*SomalilandAccount/*SomalilandAcct/
//    *BankSomalilandAccount/*Central/*CentralAccount/
//    *CentralAcct/*BankCentralAccount kin survived
//    (centralbanksomaliland kin held, R143). Plain/*Name stay.
{
  const banks = ['bankcentraldjibouti', 'djiboutibankcentral',
    'bankcentralsomaliland', 'somalilandbankcentral'];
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
  for (const k of ['centralbanksomalilandAccount',
    'djibouticentralbankAcct', 'somalilandcentralbankNumber',
    'centraldjiboutibankAcctNo'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance invalidenkassenkartennummer
//    compound spaced/joined/hyphenated, ...karte(n) nummer
//    spaced/hyphenated, ...nummern plural and bare labels
//    leaked whole (waisenkassenkartennummer held); bare
//    vakkorama.com (+ probed adilisik/yargici/englishhome/
//    madamecoco/karaca/emsan) leaked scheme-less, www and
//    https too (dagi/suwen held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const stem of ['invaliden']) {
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
    redactLinks('kühlschrank waisenkassenkartennummer: 1234')));
  const hostNames = ['vakkorama', 'adilisik', 'yargici',
    'englishhome', 'madamecoco', 'karaca', 'emsan'];
  const hosts: string[] = [];
  for (const n of hostNames)
    hosts.push(`${n}.com/abdo`, `www.${n}.com/abdo`,
      `https://${n}.com/abdo`);
  hosts.push('dagi.com/abdo', 'suwen.com/abdo');
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo')
      && hostNames.every((n) => !redactLinks(h).includes(n))
      && !redactLinks(h).includes('dagi')
      && !redactLinks(h).includes('suwen'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope أربعة/أربع/اربعة
//    وتسعين/وتسعون يوما, أربعة وتسعين, ninety four days,
//    vierundneunzig Tage undefined (ثلاثة وتسعين يوما /
//    ninety three days held).
{
  const full = ['أربعة وتسعين يوما', 'أربعة وتسعون يوما',
    'أربع وتسعين يوما', 'أربع وتسعون يوما',
    'اربعة وتسعين يوما', 'اربعة وتسعون يوما',
    'أربعة وتسعين',
    'ninety four days', 'ninety-four days',
    'vierundneunzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('ثلاثة وتسعين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('ninety three days'), 'full_day');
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
//    النزهات التعليمية never matched
//    (مصاريف الرحلات/الزيارات/الجولات التعليمية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    cases.push(`${p} النزهات التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الرحلات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الزيارات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الجولات التعليمية'));
}

// 6) CSV: Tangut components U+1884B-18863 hid a leading
//    formula starter; ICS: Meetei Mayek tail gaps
//    U+ABFA-ABFF (after digits ABF0-ABF9, verified)
//    survived as blank spoofing (assigned U+ABF0/ABF9
//    stay, U+ABEE stripped).
{
  for (let cp = 0x1884B; cp <= 0x18863; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  const prev = String.fromCodePoint(0x1884A);
  assert.equal(escapeCsvCell(`${prev}=cmd`), `'${prev}=cmd`);
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (let cp = 0xABFA; cp <= 0xABFF; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), 'ab', cp.toString(16));
  }
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0xABEE)}b`), 'ab');
  for (const cp of [0xABF0, 0xABF9, 0xAC00]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ripe/half filbert(s) typed plain read
//    as wrong password (ripe/half acorn held since R143;
//    plain filbert held).
{
  const words: Array<[string, string]> = [];
  for (const sym of ['filbert'])
    for (const typed of [`ripe ${sym}`, `half ${sym}`,
      `ripe ${sym}s`, `half ${sym}s`])
      words.push([sym, typed]);
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['filbert', 'filbert'],
    ['acorn', 'ripe acorn'],
    ['pecan', 'half pecans']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/وقت/عند/
//    مع/في حلول أرقط/الأرقط, في/عند/وقت أرقط/الأرقط,
//    bare أرقط/الأرقط fell back to "now" (PM-ish;
//    حلول أرقش held). Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const bare of ['أرقط', 'الأرقط'])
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
  for (const s of ['حلول أرقش', 'وقت حلول أرقش',
    'عند حلول أرقش', 'مع حلول أرقش',
    'في حلول أرقش', 'في أرقش',
    'عند أرقش', 'وقت أرقش', 'أرقش'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول أرقط', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 أرقط', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round144SettingsMcp20261221: all checks passed');
