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

/** Review23 ROUND124 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round124SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: commuter/commuters/
//    traveler/travelers permanently deleted/
//    removed/erased/wiped restored live (audience/
//    pedestrians held); extended-term/extended term
//    patenururgrossvater/taufururgrossvater leave,
//    إجازة زوج حفيدة×17/زوجة حفيد×17 العم/العمة/
//    الخال/الخالة طويلة restored active
//    (extended-term patenururgrosseltern leave,
//    إجازة زوج حفيدة×16 العم طويلة held).
//    Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['commuter', 'commuters',
    'traveler', 'travelers'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const leave: string[] = [];
  for (const k of ['patenururgrossvater', 'taufururgrossvater'])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  const g17 = [
    `زوج ${Array(17).fill('حفيدة').join(' ')}`,
    `زوجة ${Array(17).fill('حفيد').join(' ')}`,
  ];
  for (const g of g17)
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['audience permanently deleted',
    'pedestrians permanently deleted',
    'extended-term patenururgrosseltern leave',
    `إجازة زوج ${Array(16).fill('حفيدة').join(' ')} العم طويلة`])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'commuter permanently deleted' },
      { id: 's2', name: 'B', status: 'travelers permanently wiped' },
      { id: 's3', name: 'C', status: 'extended-term patenururgrossvater leave' },
      { id: 's4', name: 'D', status: `إجازة ${g17[1]} الخالة طويلة` },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: Ethiopian dashen/awash/abyssinia
//    and Kenyan ncba/dtbkenya/familybank
//    *Account/*Acct/*Number/*AcctNumber/*AcctNo/
//    *BankAccount/*BankAcct/*BankNumber/
//    *BankBankAccount/*BankBankBankAccount and
//    dashen/awash/abyssinia/bankofethiopia
//    *Ethiopia/*EthiopiaAccount/*EthiopiaAcct/
//    *Ethiopian/*EthiopianAccount/
//    *BankEthiopiaAccount, ncba/dtbkenya/familybank/
//    bankofkenya *Kenya/*KenyaAccount/
//    *KenyaAcct/*Kenyan/*KenyanAccount/
//    *BankKenyaAccount kin survived.
//    Plain bank keys/*Name stay.
{
  const groups: Array<[string[], string, string[]]> = [
    [['dashen', 'awash', 'abyssinia'], 'bankofethiopia',
      ['Ethiopia', 'EthiopiaAccount', 'EthiopiaAcct',
        'Ethiopian', 'EthiopianAccount', 'BankEthiopiaAccount']],
    [['ncba', 'dtbkenya', 'familybank'], 'bankofkenya',
      ['Kenya', 'KenyaAccount', 'KenyaAcct',
        'Kenyan', 'KenyanAccount', 'BankKenyaAccount']],
  ];
  const keys: string[] = [];
  const obj: any = { name: 'keep', accountName: 'keep',
    sessionNumber: 'keep' };
  for (const [banks, national, countrySufs] of groups) {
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
  }
  keys.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of keys)
    assert.ok(!(k in out), `${k} stripped`);
  for (const [banks, national] of groups)
    for (const b of [...banks, national]) {
      assert.equal(out[b], 'keep', b);
      assert.equal(out[`${b}Name`], 'keep', `${b}Name`);
    }
  assert.equal(out.accountName, 'keep');
  assert.equal(out.sessionNumber, 'keep');
  for (const k of ['qudsAccount', 'himbolAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance mitgliedskartennummer
//    compound spaced/joined/hyphenated,
//    mitgliedskarte(n) nummer spaced/hyphenated and
//    mitgliedskartennummern plural labels leaked whole
//    (geschenkkartennummer held);
//    colinskids/baby/women/men/girls/boys and
//    ltbkids/baby/women/men/girls/boys leaked
//    scheme-less (kotonkids held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} mitgliedskartennummer`,
      `${a}mitgliedskartennummer`, `${a}-mitgliedskartennummer`,
      `${a} mitgliedskartennummern`, `${a}mitgliedskartennummern`,
      `${a}-mitgliedskartennummern`,
      `${a} mitgliedskarte nummer`,
      `${a} mitgliedskarten nummer`,
      `${a}-mitgliedskarten-nummer`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('kühlschrank mitgliedskartennummer is required'),
    'kühlschrank mitgliedskartennummer is required');
  assert.ok(!/1234/.test(
    redactLinks('kühlschrank geschenkkartennummer: 1234')));
  const hosts: string[] = [];
  for (const p of ['colins', 'ltb'])
    for (const s of ['kids', 'baby', 'women', 'men', 'girls', 'boys'])
      hosts.push(`${p}${s}.com/abdo`);
  hosts.push('kotonkids.com/abdo',
    'mavikids.com/abdo', 'defactokids.com/abdo');
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope أربعة/
//    اربعة/أربع وسبعين/وسبعون يوما, أربعة وسبعين,
//    seventy four days, vierundsiebzig Tage undefined
//    (تلاتة وسبعين يوما / seventy three held).
{
  const full = ['أربعة وسبعين يوما', 'أربعة وسبعون يوما',
    'اربعة وسبعين يوما', 'اربعة وسبعون يوما',
    'أربع وسبعين يوما', 'أربع وسبعون يوما',
    'أربعة وسبعين',
    'seventy four days', 'seventy-four days',
    'vierundsiebzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('تلاتة وسبعين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('seventy three days'), 'full_day');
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
//    المدارس/الجامعات التعليمية never matched
//    (مصاريف الفصول/الصفوف التعليمية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    for (const n of ['المدارس', 'الجامعات'])
      cases.push(`${p} ${n} التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الفصول التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الصفوف التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الامتحانات التعليمية'));
}

// 6) CSV: Tirhuta digits U+114D0–114D9
//    (next digit family after Newa) hid a
//    leading formula starter; next CSV digit family
//    is Modi U+11650–11659. ICS: Ol Chiki gaps
//    U+1C7E–1C7F survived as blank spoofing
//    (assigned U+1C7D stays, Batak-gap
//    U+1BF4 stripped); next ICS family is Georgian
//    Mtavruli gaps U+1CBB–1CBC (Cyrillic
//    Extended-C U+1C89–1C8F already stripped).
{
  for (let cp = 0x114D0; cp <= 0x114D9; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (let cp = 0x1C7E; cp <= 0x1C7F; cp++)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0x1BF4)}b`), 'ab');
  const d = String.fromCodePoint(0x1C7D);
  assert.equal(escapeIcsText(`a${d}b`), `a${d}b`);
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ripe/half carrot;
//    ripe/half corn typed plain read as
//    wrong password (🥕 carrot, sweet carrot,
//    🌽 corn, sweet corn, 🥬 lettuce held).
{
  const words: Array<[string, string]> = [
    ['🥕', 'ripe carrot'], ['🥕', 'half carrot'],
    ['🌽', 'ripe corn'], ['🌽', 'half corn'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🥕', 'carrot'],
    ['🥕', 'sweet carrot'],
    ['🌽', 'corn'],
    ['🌽', 'sweet corn'],
    ['🥬', 'lettuce']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت حلول الأدبس, عند/مع حلول دبس, في حلول
//    الأدبس, في/عند/وقت الأدبس, bare الأدبس/دبس
//    and the same الأطخم/طخم kin fell back to
//    "now" (PM-ish, like عند حلول الأدلم).
//    Neighbors held. Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const [def, bare] of [['الأدبس', 'دبس'], ['الأطخم', 'طخم']])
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
  for (const s of ['عند حلول الأدبس', 'مع حلول الأدبس',
    'عند حلول الأطخم', 'مع حلول الأطخم',
    'عند حلول الأدلم', 'عند حلول الأغبش'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول الأدبس', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 طخم', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round124SettingsMcp20261221: all checks passed');
