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

/** Review23 ROUND139 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round139SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: boxer/boxers
//    permanently deleted/removed/erased/wiped
//    restored live (diver held);
//    extended-term/extended term
//    paten+ur×12+grosseltern /
//    tauf+ur×12+grosseltern leave,
//    إجازة زوج حفيدة×32/زوجة حفيد×32 العم/العمة/
//    الخال/الخالة طويلة restored active
//    (11x ur paten...grosseltern leave and
//    إجازة زوج حفيدة×31 العم طويلة held; diver held).
//    Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['boxer', 'boxers'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const paten12 = `paten${'ur'.repeat(12)}grosseltern`;
  const tauf12 = `tauf${'ur'.repeat(12)}grosseltern`;
  const leave: string[] = [];
  for (const k of [paten12, tauf12])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  const g32 = [
    `زوج ${Array(32).fill('حفيدة').join(' ')}`,
    `زوجة ${Array(32).fill('حفيد').join(' ')}`,
  ];
  for (const g of g32)
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['diver permanently deleted',
    'divers permanently wiped',
    `extended-term paten${'ur'.repeat(11)}grosseltern leave`,
    `إجازة زوج ${Array(31).fill('حفيدة').join(' ')} العم طويلة`])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'boxer permanently deleted' },
      { id: 's2', name: 'B', status: 'boxers permanently wiped' },
      { id: 's3', name: 'C', status: `extended-term ${paten12} leave` },
      { id: 's4', name: 'D', status: `إجازة ${g32[1]} الخالة طويلة` },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: somaliabank/banksomalia
//    *Account/*Acct/*Number/*AcctNumber/*AcctNo/
//    *BankAccount/*BankAcct/*BankNumber/
//    *BankBankAccount/*BankBankBankAccount and
//    *Somalia/*SomaliaAccount/*SomaliaAcct/
//    *Somali/*SomaliAccount/
//    *SomaliAcct/*BankSomaliaAccount kin
//    survived (somalicentralbank kin stripped, R138).
//    Plain/*Name stay.
{
  const banks = ['somaliabank', 'banksomalia'];
  const keys: string[] = [];
  const obj: any = { name: 'keep', accountName: 'keep',
    sessionNumber: 'keep' };
  for (const b of banks)
    for (const suf of ['Account', 'Acct', 'Number',
      'AcctNumber', 'AcctNo', 'BankAccount',
      'BankAcct', 'BankNumber', 'BankBankAccount',
      'BankBankBankAccount', 'Somalia', 'SomaliaAccount',
      'SomaliaAcct', 'Somali', 'SomaliAccount',
      'SomaliAcct', 'BankSomaliaAccount'])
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
  for (const k of ['somalicentralbankAccount',
    'centralbanksomaliaAcct'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance
//    seniorenkassenkartennummer compound
//    spaced/joined/hyphenated,
//    seniorenkassenkarte(n) nummer
//    spaced/hyphenated,
//    seniorenkassenkartennummern plural and bare
//    seniorenkassenkartennummer labels leaked
//    whole (jugendkassenkartennummer held);
//    bare mudo.com/damat.com/tween.com leaked
//    scheme-less, www and https too
//    (network/adl held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} seniorenkassenkartennummer`,
      `${a}seniorenkassenkartennummer`, `${a}-seniorenkassenkartennummer`,
      `${a} seniorenkassenkartennummern`, `${a}seniorenkassenkartennummern`,
      `${a}-seniorenkassenkartennummern`,
      `${a} seniorenkassenkarte nummer`,
      `${a} seniorenkassenkarten nummer`,
      `${a}-seniorenkassenkarten-nummer`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  for (const t of ['seniorenkassenkartennummer',
    'seniorenkassenkartennummern',
    'seniorenkassenkarte nummer',
    'seniorenkassenkarten nummer'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
      `bare redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(
    redactLinks('kühlschrank seniorenkassenkartennummer is required'),
    'kühlschrank seniorenkassenkartennummer is required');
  assert.equal(
    redactLinks('seniorenkassenkartennummer is required'),
    'seniorenkassenkartennummer is required');
  assert.ok(!/1234/.test(
    redactLinks('kühlschrank jugendkassenkartennummer: 1234')));
  const hosts = ['mudo.com/abdo', 'damat.com/abdo',
    'tween.com/abdo',
    'www.mudo.com/abdo', 'www.damat.com/abdo',
    'www.tween.com/abdo',
    'https://mudo.com/abdo', 'https://damat.com/abdo',
    'https://tween.com/abdo',
    'network.com/abdo', 'adl.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo')
      && !redactLinks(h).includes('mudo')
      && !redactLinks(h).includes('damat')
      && !redactLinks(h).includes('tween')
      && !redactLinks(h).includes('network')
      && !redactLinks(h).includes('adl'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope تسعة/
//    تسعه/تسع وتمانين/وتمانون يوما,
//    تسعة وثمانين/وثمانون يوما, تسعة وتمانين,
//    eighty nine days, neunundachtzig Tage
//    undefined (تمانية وتمانين يوما /
//    eighty eight days held).
{
  const full = ['تسعة وتمانين يوما', 'تسعة وتمانون يوما',
    'تسعه وتمانين يوما', 'تسعه وتمانون يوما',
    'تسع وتمانين يوما', 'تسع وتمانون يوما',
    'تسعة وثمانين يوما', 'تسعة وثمانون يوما',
    'تسعة وتمانين',
    'eighty nine days', 'eighty-nine days',
    'neunundachtzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('تمانية وتمانين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('eighty eight days'), 'full_day');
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
//    الائتلافات/اللجان/الجماعات التعليمية never
//    matched (مصاريف التحالفات التعليمية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    for (const n of ['الائتلافات', 'اللجان', 'الجماعات'])
      cases.push(`${p} ${n} التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف التحالفات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف التكتلات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الأحلاف التعليمية'));
}

// 6) CSV: Nag Mundari digits U+1E4F0–1E4F9
//    (next digit family after Hanifi Rohingya)
//    hid a leading formula starter; ICS: Meetei
//    Mayek Extensions gaps U+AAF7–U+AAFF plus
//    U+AB00 survived as blank spoofing (assigned
//    U+AAF6/U+AB01 stay, Tai Viet U+AAC3 stripped).
{
  for (let cp = 0x1E4F0; cp <= 0x1E4F9; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  const hanifi = String.fromCodePoint(0x10D30);
  assert.equal(escapeCsvCell(`${hanifi}=cmd`), `'${hanifi}=cmd`);
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (let cp = 0xAAF7; cp <= 0xAB00; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), 'ab', cp.toString(16));
  }
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0xAAC3)}b`), 'ab');
  for (const cp of [0xAAF6, 0xAB01]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ripe/half tamarind and
//    ripe/half tamarinds typed plain read as wrong
//    password (ripe/half papaya held since R138;
//    plain tamarind held).
{
  const words: Array<[string, string]> = [
    ['tamarind', 'ripe tamarind'], ['tamarind', 'half tamarind'],
    ['tamarind', 'ripe tamarinds'], ['tamarind', 'half tamarinds'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['tamarind', 'tamarind'],
    ['papaya', 'ripe papaya'],
    ['papaya', 'half papayas']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت/عند/مع/في حلول أرمد/الأرمد, في/عند/وقت
//    أرمد/الأرمد, bare أرمد/الأرمد fell back to
//    "now" (PM-ish; حلول أربد held).
//    Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const bare of ['أرمد', 'الأرمد'])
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
  for (const s of ['حلول أربد', 'وقت حلول أربد',
    'عند حلول أربد', 'مع حلول أربد',
    'في حلول أربد', 'في أربد',
    'عند أربد', 'وقت أربد', 'أربد',
    'عند حلول أكهب', 'أكهب'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول أرمد', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 أرمد', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round139SettingsMcp20261221: all checks passed');
