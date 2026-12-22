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

/** Review23 ROUND130 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round130SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: traveller/travellers
//    permanently deleted/removed/erased/wiped
//    restored live (traveler/travelers, crew held);
//    extended-term/extended term
//    patenururururgrossvater/
//    taufururururgrossvater leave,
//    إجازة زوج حفيدة×23/زوجة حفيد×23 العم/العمة/
//    الخال/الخالة طويلة restored active
//    (extended-term patenururururgrosseltern leave,
//    إجازة زوج حفيدة×22 العم طويلة held).
//    Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['traveller', 'travellers'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const leave: string[] = [];
  for (const k of ['patenururururgrossvater',
    'taufururururgrossvater'])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  const g23 = [
    `زوج ${Array(23).fill('حفيدة').join(' ')}`,
    `زوجة ${Array(23).fill('حفيد').join(' ')}`,
  ];
  for (const g of g23)
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['traveler permanently deleted',
    'travelers permanently erased',
    'crew permanently deleted',
    'extended-term patenururururgrosseltern leave',
    `إجازة زوج ${Array(22).fill('حفيدة').join(' ')} العم طويلة`])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'traveller permanently deleted' },
      { id: 's2', name: 'B', status: 'travellers permanently wiped' },
      { id: 's3', name: 'C', status: 'extended-term patenururururgrossvater leave' },
      { id: 's4', name: 'D', status: `إجازة ${g23[1]} الخالة طويلة` },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: Comorian biccomoros/
//    eximbankcomoros/bdc
//    *Account/*Acct/*Number/*AcctNumber/*AcctNo/
//    *BankAccount/*BankAcct/*BankNumber/
//    *BankBankAccount/*BankBankBankAccount and
//    biccomoros/eximbankcomoros/bdc/bankofcomoros
//    *Comoros/*ComorosAccount/*ComorosAcct/
//    *Comorian/*ComorianAccount/
//    *BankComorosAccount kin survived
//    (mcbAccount already stripped generically).
//    Plain bank keys/*Name stay.
{
  const banks = ['biccomoros', 'eximbankcomoros', 'bdc'];
  const national = 'bankofcomoros';
  const countrySufs = ['Comoros', 'ComorosAccount', 'ComorosAcct',
    'Comorian', 'ComorianAccount', 'BankComorosAccount'];
  const keys: string[] = [];
  const obj: any = { name: 'keep', accountName: 'keep',
    sessionNumber: 'keep' };
  for (const b of banks)
    for (const suf of ['Account', 'Acct', 'Number',
      'AcctNumber', 'AcctNo', 'BankAccount',
      'BankAcct', 'BankNumber', 'BankBankAccount',
      'BankBankBankAccount'])
      keys.push(b + suf);
  for (const b of [...banks, national])
    for (const suf of countrySufs)
      keys.push(b + suf);
  for (const b of [...banks, national]) {
    obj[b] = 'keep';
    obj[`${b}Name`] = 'keep';
  }
  keys.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of keys)
    assert.ok(!(k in out), `${k} stripped`);
  for (const b of [...banks, national]) {
    assert.equal(out[b], 'keep', b);
    assert.equal(out[`${b}Name`], 'keep', `${b}Name`);
  }
  assert.equal(out.accountName, 'keep');
  assert.equal(out.sessionNumber, 'keep');
  for (const k of ['mcbAccount', 'nouvobanqAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance garantiekartennummer
//    compound spaced/joined/hyphenated,
//    garantiekarte(n) nummer spaced/hyphenated and
//    garantiekartennummern plural labels leaked whole
//    (servicekartennummer held);
//    addaxkids/baby/women/men/girls/boys and
//    romankids/baby/women/men/girls/boys leaked
//    scheme-less (derimodkids held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} garantiekartennummer`,
      `${a}garantiekartennummer`, `${a}-garantiekartennummer`,
      `${a} garantiekartennummern`, `${a}garantiekartennummern`,
      `${a}-garantiekartennummern`,
      `${a} garantiekarte nummer`,
      `${a} garantiekarten nummer`,
      `${a}-garantiekarten-nummer`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('kühlschrank garantiekartennummer is required'),
    'kühlschrank garantiekartennummer is required');
  assert.ok(!/1234/.test(
    redactLinks('kühlschrank servicekartennummer: 1234')));
  const hosts: string[] = [];
  for (const p of ['addax', 'roman'])
    for (const s of ['kids', 'baby', 'women', 'men', 'girls', 'boys'])
      hosts.push(`${p}${s}.com/abdo`);
  hosts.push('derimodkids.com/abdo',
    'flokids.com/abdo', 'vakkokids.com/abdo');
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope تمانين/
//    ثمانين/تمانون/ثمانون يوما, تمانين, ثمانين,
//    eighty days, achtzig Tage undefined
//    (تسعة وسبعين يوما / seventy nine held).
{
  const full = ['تمانين يوما', 'ثمانين يوما',
    'تمانون يوما', 'ثمانون يوما',
    'تمانين', 'ثمانين',
    'eighty days', 'eighty-days',
    'achtzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('تسعة وسبعين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('seventy nine days'), 'full_day');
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
//    الصالات/المسارح التعليمية never matched
//    (مصاريف النوادي/الملاعب التعليمية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    for (const n of ['الصالات', 'المسارح'])
      cases.push(`${p} ${n} التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف النوادي التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الملاعب التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الامتحانات التعليمية'));
}

// 6) CSV: Bhaiksuki digits U+11C50–11C59
//    (next digit family after Dives Akuru) hid a
//    leading formula starter; ICS: Saurashtra
//    gaps U+A8C6–A8CD (scan-verified Cn;
//    assigned U+A8C5/U+A8CE stay,
//    U+A878 already stripped) survived as blank
//    spoofing.
{
  for (let cp = 0x11C50; cp <= 0x11C59; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (let cp = 0xA8C6; cp <= 0xA8CD; cp++)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0xA878)}b`), 'ab');
  for (const cp of [0xA8C5, 0xA8CE]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ripe/half date and
//    ripe/half dates typed plain read as
//    wrong password (plain date, ripe fig,
//    🫐 blueberries held).
{
  const words: Array<[string, string]> = [
    ['date', 'ripe date'], ['date', 'half date'],
    ['date', 'ripe dates'], ['date', 'half dates'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['date', 'date'],
    ['fig', 'ripe fig'],
    ['🫐', 'blueberries']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت حلول الأعشى, عند/مع حلول عشى, في حلول
//    الأعشى, في/عند/وقت الأعشى, bare الأعشى/عشى
//    fell back to "now" (PM-ish, like عند حلول
//    الأكمه). Neighbors held. Impossible forms
//    fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const [def, bare] of [['الأعشى', 'عشى']])
    forms.push(`حلول ${def}`, `وقت حلول ${def}`,
      `عند حلول ${bare}`, `مع حلول ${bare}`,
      `في حلول ${def}`, `في ${def}`,
      `عند ${def}`, `وقت ${def}`, def, bare);
  for (const s of forms) {
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`21.12.2025 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`2025-12-21 12:30 ${s}`, fb),
      new Date(2025, 11, 21, 12, 30).getTime(), s);
  }
  for (const s of ['عند حلول الأعشى', 'مع حلول الأعشى',
    'عند حلول الأكمه', 'مع حلول الأكمه',
    'عند حلول الأغشى', 'عند حلول الأدهس'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول الأعشى', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 عشى', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round130SettingsMcp20261221: all checks passed');
