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

/** Review23 ROUND125 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round125SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: passenger/passengers/
//    tourist/tourists permanently deleted/
//    removed/erased/wiped restored live (commuter/
//    travelers held); extended-term/extended term
//    patenururgrossmutter/taufururgrossmutter leave,
//    إجازة زوج حفيدة×18/زوجة حفيد×18 العم/العمة/
//    الخال/الخالة طويلة restored active
//    (extended-term patenururgrossvater leave,
//    إجازة زوج حفيدة×17 العم طويلة held).
//    Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['passenger', 'passengers',
    'tourist', 'tourists'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const leave: string[] = [];
  for (const k of ['patenururgrossmutter', 'taufururgrossmutter'])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  const g18 = [
    `زوج ${Array(18).fill('حفيدة').join(' ')}`,
    `زوجة ${Array(18).fill('حفيد').join(' ')}`,
  ];
  for (const g of g18)
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['commuter permanently deleted',
    'travelers permanently deleted',
    'extended-term patenururgrossvater leave',
    `إجازة زوج ${Array(17).fill('حفيدة').join(' ')} العم طويلة`])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'passenger permanently deleted' },
      { id: 's2', name: 'B', status: 'tourists permanently wiped' },
      { id: 's3', name: 'C', status: 'extended-term patenururgrossmutter leave' },
      { id: 's4', name: 'D', status: `إجازة ${g18[1]} الخالة طويلة` },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: Ugandan stanbic/centenary/dfcu
//    and Tanzanian crdb/nmb/nbc
//    *Account/*Acct/*Number/*AcctNumber/*AcctNo/
//    *BankAccount/*BankAcct/*BankNumber/
//    *BankBankAccount/*BankBankBankAccount and
//    stanbic/centenary/dfcu/bankofuganda
//    *Uganda/*UgandaAccount/*UgandaAcct/
//    *Ugandan/*UgandanAccount/
//    *BankUgandaAccount, crdb/nmb/nbc/
//    bankoftanzania *Tanzania/*TanzaniaAccount/
//    *TanzaniaAcct/*Tanzanian/*TanzanianAccount/
//    *BankTanzaniaAccount kin survived.
//    Plain bank keys/*Name stay.
{
  const groups: Array<[string[], string, string[]]> = [
    [['stanbic', 'centenary', 'dfcu'], 'bankofuganda',
      ['Uganda', 'UgandaAccount', 'UgandaAcct',
        'Ugandan', 'UgandanAccount', 'BankUgandaAccount']],
    [['crdb', 'nmb', 'nbc'], 'bankoftanzania',
      ['Tanzania', 'TanzaniaAccount', 'TanzaniaAcct',
        'Tanzanian', 'TanzanianAccount', 'BankTanzaniaAccount']],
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
  for (const k of ['dashenAccount', 'ncbaAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance prämienkartennummer
//    compound spaced/joined/hyphenated,
//    prämienkarte(n) nummer spaced/hyphenated and
//    prämienkartennummern plural labels leaked whole
//    (mitgliedskartennummer held);
//    pentikids/baby/women/men/girls/boys and
//    twistkids/baby/women/men/girls/boys leaked
//    scheme-less (colinskids held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} prämienkartennummer`,
      `${a}prämienkartennummer`, `${a}-prämienkartennummer`,
      `${a} prämienkartennummern`, `${a}prämienkartennummern`,
      `${a}-prämienkartennummern`,
      `${a} prämienkarte nummer`,
      `${a} prämienkarten nummer`,
      `${a}-prämienkarten-nummer`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('kühlschrank prämienkartennummer is required'),
    'kühlschrank prämienkartennummer is required');
  assert.ok(!/1234/.test(
    redactLinks('kühlschrank mitgliedskartennummer: 1234')));
  const hosts: string[] = [];
  for (const p of ['penti', 'twist'])
    for (const s of ['kids', 'baby', 'women', 'men', 'girls', 'boys'])
      hosts.push(`${p}${s}.com/abdo`);
  hosts.push('colinskids.com/abdo',
    'ltbkids.com/abdo', 'kotonkids.com/abdo');
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope خمسة/
//    خمس وسبعين/وسبعون يوما, خمسة وسبعين,
//    seventy five days, fünfundsiebzig Tage undefined
//    (أربعة وسبعين يوما / seventy four held).
{
  const full = ['خمسة وسبعين يوما', 'خمسة وسبعون يوما',
    'خمس وسبعين يوما', 'خمس وسبعون يوما',
    'خمسة وسبعين',
    'seventy five days', 'seventy-five days',
    'fünfundsiebzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('أربعة وسبعين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('seventy four days'), 'full_day');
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
//    المعاهد/الكليات التعليمية never matched
//    (مصاريف المدارس/الجامعات التعليمية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    for (const n of ['المعاهد', 'الكليات'])
      cases.push(`${p} ${n} التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المدارس التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الجامعات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الامتحانات التعليمية'));
}

// 6) CSV: Modi digits U+11650–11659
//    (next digit family after Tirhuta) hid a
//    leading formula starter; next CSV digit family
//    is Takri U+116C0–116C9. ICS: Georgian
//    Mtavruli gaps U+1CBB–1CBC already stripped
//    (R23R72, held here); the surviving kin was
//    Ol Chiki digit-block gaps U+1C4A–1C4C
//    (assigned U+1C49/U+1CBA stay, Ol Chiki-gap
//    U+1C7E stripped); next surviving ICS family
//    is U+A7DD–A7F0.
{
  for (let cp = 0x11650; cp <= 0x11659; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (let cp = 0x1CBB; cp <= 0x1CBC; cp++)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  for (let cp = 0x1C4A; cp <= 0x1C4C; cp++)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0x1C7E)}b`), 'ab');
  for (const cp of [0x1C49, 0x1CBA]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ripe/half pepper;
//    ripe/half mushroom typed plain read as
//    wrong password (🫑 pepper, sweet pepper,
//    bell pepper, 🍄 mushroom, 🥕 ripe carrot held).
{
  const words: Array<[string, string]> = [
    ['🫑', 'ripe pepper'], ['🫑', 'half pepper'],
    ['🍄', 'ripe mushroom'], ['🍄', 'half mushroom'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🫑', 'pepper'],
    ['🫑', 'sweet pepper'],
    ['🫑', 'bell pepper'],
    ['🍄', 'mushroom'],
    ['🥕', 'ripe carrot']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت حلول الأعتم, عند/مع حلول عتم, في حلول
//    الأعتم, في/عند/وقت الأعتم, bare الأعتم/عتم
//    and the same الأغدر/غدر kin fell back to
//    "now" (PM-ish, like عند حلول الأدبس).
//    Neighbors held. Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const [def, bare] of [['الأعتم', 'عتم'], ['الأغدر', 'غدر']])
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
  for (const s of ['عند حلول الأعتم', 'مع حلول الأعتم',
    'عند حلول الأغدر', 'مع حلول الأغدر',
    'عند حلول الأدبس', 'عند حلول الأطخم'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول الأعتم', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 غدر', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round125SettingsMcp20261221: all checks passed');
