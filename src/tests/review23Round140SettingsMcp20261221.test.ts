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

/** Review23 ROUND140 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round140SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: wrestler/wrestlers
//    permanently deleted/removed/erased/wiped
//    restored live (diver held);
//    extended-term/extended term
//    paten+ur×13+grosseltern /
//    tauf+ur×13+grosseltern leave,
//    إجازة زوج حفيدة×33/زوجة حفيد×33 العم/العمة/
//    الخال/الخالة طويلة restored active
//    (12x ur paten...grosseltern leave and
//    إجازة زوج حفيدة×32 العم طويلة held; boxer held).
//    Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['wrestler', 'wrestlers'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const paten13 = `paten${'ur'.repeat(13)}grosseltern`;
  const tauf13 = `tauf${'ur'.repeat(13)}grosseltern`;
  const leave: string[] = [];
  for (const k of [paten13, tauf13])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  const g32 = [
    `زوج ${Array(33).fill('حفيدة').join(' ')}`,
    `زوجة ${Array(33).fill('حفيد').join(' ')}`,
  ];
  for (const g of g32)
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['boxer permanently deleted',
    'boxers permanently wiped',
    `extended-term paten${'ur'.repeat(12)}grosseltern leave`,
    `إجازة زوج ${Array(32).fill('حفيدة').join(' ')} العم طويلة`])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'wrestler permanently deleted' },
      { id: 's2', name: 'B', status: 'wrestlers permanently wiped' },
      { id: 's3', name: 'C', status: `extended-term ${paten13} leave` },
      { id: 's4', name: 'D', status: `إجازة ${g32[1]} الخالة طويلة` },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: somalibank/banksomali/
//    somalicentral/centralbanksomali/
//    eritreabank/bankeritrea *Account/*Acct/
//    *Number/*AcctNumber/*AcctNo/*BankAccount/
//    *BankAcct/*BankNumber/*BankBankAccount/
//    *BankBankBankAccount and *Somalia/
//    *SomaliaAccount/*SomaliaAcct/*Somali/
//    *SomaliAccount/*SomaliAcct/
//    *BankSomaliaAccount/*BankSomaliAccount/
//    *Eritrea/*EritreaAccount/*EritreaAcct/
//    *Eritrean/*EritreanAccount/*EritreanAcct/
//    *BankEritreaAccount kin survived
//    (somaliabank kin held, R139).
//    Plain/*Name stay.
{
  const banks = ['somalibank', 'banksomali',
    'somalicentral', 'centralbanksomali',
    'eritreabank', 'bankeritrea'];
  const keys: string[] = [];
  const obj: any = { name: 'keep', accountName: 'keep',
    sessionNumber: 'keep' };
  for (const b of banks)
    for (const suf of ['Account', 'Acct', 'Number',
      'AcctNumber', 'AcctNo', 'BankAccount',
      'BankAcct', 'BankNumber', 'BankBankAccount',
      'BankBankBankAccount', 'Somalia', 'SomaliaAccount',
      'SomaliaAcct', 'Somali', 'SomaliAccount',
      'SomaliAcct', 'BankSomaliaAccount',
      'BankSomaliAccount', 'Eritrea', 'EritreaAccount',
      'EritreaAcct', 'Eritrean', 'EritreanAccount',
      'EritreanAcct', 'BankEritreaAccount'])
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
  for (const k of ['somaliabankAccount',
    'banksomaliaAcct'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance
//    rentnerkassenkartennummer compound
//    spaced/joined/hyphenated,
//    rentnerkassenkarte(n) nummer
//    spaced/hyphenated,
//    rentnerkassenkartennummern plural and bare
//    rentnerkassenkartennummer labels leaked
//    whole (seniorenkassenkartennummer held);
//    bare ltb.com/instreet.com/uspoloassn.com leaked
//    scheme-less, www and https too
//    (colins/derimod held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} rentnerkassenkartennummer`,
      `${a}rentnerkassenkartennummer`, `${a}-rentnerkassenkartennummer`,
      `${a} rentnerkassenkartennummern`, `${a}rentnerkassenkartennummern`,
      `${a}-rentnerkassenkartennummern`,
      `${a} rentnerkassenkarte nummer`,
      `${a} rentnerkassenkarten nummer`,
      `${a}-rentnerkassenkarten-nummer`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  for (const t of ['rentnerkassenkartennummer',
    'rentnerkassenkartennummern',
    'rentnerkassenkarte nummer',
    'rentnerkassenkarten nummer'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
      `bare redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(
    redactLinks('kühlschrank rentnerkassenkartennummer is required'),
    'kühlschrank rentnerkassenkartennummer is required');
  assert.equal(
    redactLinks('rentnerkassenkartennummer is required'),
    'rentnerkassenkartennummer is required');
  assert.ok(!/1234/.test(
    redactLinks('kühlschrank seniorenkassenkartennummer: 1234')));
  const hosts = ['ltb.com/abdo', 'instreet.com/abdo',
    'uspoloassn.com/abdo',
    'www.ltb.com/abdo', 'www.instreet.com/abdo',
    'www.uspoloassn.com/abdo',
    'https://ltb.com/abdo', 'https://instreet.com/abdo',
    'https://uspoloassn.com/abdo',
    'colins.com/abdo', 'derimod.com/abdo']
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo')
      && !redactLinks(h).includes('ltb')
      && !redactLinks(h).includes('instreet')
      && !redactLinks(h).includes('uspoloassn')
      && !redactLinks(h).includes('colins')
      && !redactLinks(h).includes('derimod'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope تسعين/
//    تسعون يوما, تسعين, ninety days,
//    neunzig Tage undefined
//    (تسعة وتمانين يوما / eighty nine days held).
{
  const full = ['تسعين يوما', 'تسعون يوما', 'تسعين',
    'ninety days', 'ninety-days', 'neunzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('تسعة وتمانين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('eighty nine days'), 'full_day');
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
//    الأندية/المشروعات/الخطط التعليمية never
//    matched (مصاريف الائتلافات التعليمية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    for (const n of ['الأندية', 'المشروعات', 'الخطط'])
      cases.push(`${p} ${n} التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الائتلافات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف اللجان التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الجماعات التعليمية'));
}

// 6) CSV: Nyiakeng Puachue Hmong digits
//    U+1E140-1E149 (next digit family after
//    Nag Mundari) hid a leading formula
//    starter; ICS: Ethiopic Extended-A gaps
//    U+AB07-AB08/AB0F-AB10/AB17-AB1F survived
//    as blank spoofing (assigned
//    U+AB06/AB09/AB0E/AB11/AB16/AB20 stay,
//    Meetei Ext U+AAF7 stripped).
{
  for (let cp = 0x1E140; cp <= 0x1E149; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  const nag = String.fromCodePoint(0x1E4F0);
  assert.equal(escapeCsvCell(`${nag}=cmd`), `'${nag}=cmd`);
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0xAB07, 0xAB08, 0xAB0F, 0xAB10,
    0xAB17, 0xAB18, 0xAB19, 0xAB1A, 0xAB1B, 0xAB1C,
    0xAB1D, 0xAB1E, 0xAB1F]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), 'ab', cp.toString(16));
  }
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0xAAF7)}b`), 'ab');
  for (const cp of [0xAB06, 0xAB09, 0xAB0E, 0xAB11,
    0xAB16, 0xAB20]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ripe/half lychee(s),
//    ripe/half berry/berries and ripe/half
//    almond(s) typed plain read as wrong
//    password (ripe/half tamarind held since
//    R139; plain lychee held).
{
  const words: Array<[string, string]> = [
    ['lychee', 'ripe lychee'], ['lychee', 'half lychee'],
    ['lychee', 'ripe lychees'], ['lychee', 'half lychees'],
    ['berry', 'ripe berry'], ['berry', 'half berry'],
    ['berry', 'ripe berries'], ['berry', 'half berries'],
    ['almond', 'ripe almond'], ['almond', 'half almond'],
    ['almond', 'ripe almonds'], ['almond', 'half almonds'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['lychee', 'lychee'],
    ['tamarind', 'ripe tamarind'],
    ['tamarind', 'half tamarinds']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت/عند/مع/في حلول أرعد/الأرعد, في/عند/وقت
//    أرعد/الأرعد, bare أرعد/الأرعد fell back to
//    "now" (PM-ish; حلول أرمد held).
//    Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const bare of ['أرعد', 'الأرعد'])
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
  for (const s of ['حلول أرمد', 'وقت حلول أرمد',
    'عند حلول أرمد', 'مع حلول أرمد',
    'في حلول أرمد', 'في أرمد',
    'عند أرمد', 'وقت أرمد', 'أرمد',
    'عند حلول أربد', 'أربد'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول أرعد', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 أرعد', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round140SettingsMcp20261221: all checks passed');
