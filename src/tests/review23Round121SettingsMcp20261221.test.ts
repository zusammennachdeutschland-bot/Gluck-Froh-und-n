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

/** Review23 ROUND121 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round121SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: bystander/bystanders/
//    witness/witnesses permanently deleted/
//    removed/erased/wiped restored live (observer/
//    onlookers held); extended-term/extended term
//    patenurgrossvater/taufurgrossvater leave,
//    إجازة زوج حفيدة×14/زوجة حفيد×14 العم/العمة/
//    الخال/الخالة طويلة restored active
//    (extended-term patenurgrosseltern leave,
//    إجازة زوج حفيدة×13 العم طويلة held).
//    Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['bystander', 'bystanders',
    'witness', 'witnesses'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const leave: string[] = [];
  for (const k of ['patenurgrossvater', 'taufurgrossvater'])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  for (const g of ['زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة',
    'زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد'])
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['observer permanently deleted',
    'onlookers permanently deleted',
    'extended-term patenurgrosseltern leave',
    'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة'])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'bystander permanently deleted' },
      { id: 's2', name: 'B', status: 'witnesses permanently wiped' },
      { id: 's3', name: 'C', status: 'extended-term patenurgrossvater leave' },
      { id: 's4', name: 'D', status: 'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: Mauritanian bpm/bnm/bmci and Somali
//    dahabshiil/salaambank/premierbank *Account/
//    *Acct/*Number/*AcctNumber/*AcctNo/
//    *BankAccount/*BankAcct/*BankNumber/
//    *BankBankAccount/*BankBankBankAccount and
//    bpm/bnm/bmci/bankofmauritania *Mauritania/
//    *MauritaniaAccount/*MauritaniaAcct/*Mauritanian/
//    *MauritanianAccount/*BankMauritaniaAccount,
//    dahabshiil/salaambank/premierbank/bankofsomalia
//    *Somalia/*SomaliaAccount/*SomaliaAcct/*Somali/
//    *SomaliAccount/*BankSomaliaAccount kin survived.
//    Plain bank keys/*Name stay.
{
  const groups: Array<[string[], string, string[]]> = [
    [['bpm', 'bnm', 'bmci'], 'bankofmauritania',
      ['Mauritania', 'MauritaniaAccount', 'MauritaniaAcct',
        'Mauritanian', 'MauritanianAccount', 'BankMauritaniaAccount']],
    [['dahabshiil', 'salaambank', 'premierbank'], 'bankofsomalia',
      ['Somalia', 'SomaliaAccount', 'SomaliaAcct',
        'Somali', 'SomaliAccount', 'BankSomaliaAccount']],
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
  for (const k of ['khartoumAccount', 'tadhamonAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance rabattkartennummer
//    compound spaced/joined/hyphenated,
//    rabattkarte(n) nummer spaced/hyphenated and
//    rabattkartennummern plural labels leaked whole
//    (punktekartennummer held);
//    calliopekids/baby/women/men/girls/boys and
//    ovskids/baby/women/men/girls/boys leaked
//    scheme-less (mohitokids held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} rabattkartennummer`,
      `${a}rabattkartennummer`, `${a}-rabattkartennummer`,
      `${a} rabattkartennummern`, `${a}rabattkartennummern`,
      `${a}-rabattkartennummern`,
      `${a} rabattkarte nummer`,
      `${a} rabattkarten nummer`,
      `${a}-rabattkarten-nummer`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('kühlschrank rabattkartennummer is required'),
    'kühlschrank rabattkartennummer is required');
  assert.ok(!/1234/.test(
    redactLinks('kühlschrank punktekartennummer: 1234')));
  const hosts: string[] = [];
  for (const p of ['calliope', 'ovs'])
    for (const s of ['kids', 'baby', 'women', 'men', 'girls', 'boys'])
      hosts.push(`${p}${s}.com/abdo`);
  hosts.push('mohitokids.com/abdo',
    'terranovakids.com/abdo', 'croppkids.com/abdo');
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope واحد/
//    إحدى وسبعين/وسبعون يوما, واحد وسبعين,
//    seventy one days, einundsiebzig Tage undefined
//    (سبعين يوما / seventy held).
{
  const full = ['واحد وسبعين يوما', 'واحد وسبعون يوما',
    'إحدى وسبعين يوما', 'إحدى وسبعون يوما',
    'احدى وسبعين يوما', 'احدى وسبعون يوما',
    'واحد وسبعين',
    'seventy one days', 'seventy-one days',
    'einundsiebzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('سبعين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('seventy days'), 'full_day');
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
//    المختبرات/المعامل التعليمية never matched
//    (مصاريف الوسائل/الموارد التعليمية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    for (const n of ['المختبرات', 'المعامل'])
      cases.push(`${p} ${n} التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الوسائل التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الموارد التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الامتحانات التعليمية'));
}

// 6) CSV: Sharada digits U+111D0–111D9
//    (next digit family after Chakma) hid a
//    leading formula starter; next CSV digit family
//    is Khudawadi U+112F0–112F9. ICS: Combining
//    Diacritical Marks Extended gap U+1ACF–1AFF
//    survived as blank spoofing (assigned U+1ACE
//    stays, Tai Tham-gap U+1A9A stripped);
//    next ICS family is Balinese gaps
//    U+1B4D–1B4F, U+1B7F.
{
  for (let cp = 0x111D0; cp <= 0x111D9; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (let cp = 0x1ACF; cp <= 0x1AFF; cp++)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0x1A9A)}b`), 'ab');
  const d = String.fromCodePoint(0x1ACE);
  assert.equal(escapeIcsText(`a${d}b`), `a${d}b`);
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ripe/half/sweet garlic,
//    fresh garlics; ripe/half/sweet cucumber,
//    fresh cucumbers typed plain read as wrong
//    password (🧄 garlic, 🥒 cucumber,
//    🍆 eggplant, 🥔 potato held).
{
  const words: Array<[string, string]> = [
    ['🧄', 'ripe garlic'], ['🧄', 'half garlic'],
    ['🧄', 'sweet garlic'], ['🧄', 'fresh garlics'],
    ['🥒', 'ripe cucumber'], ['🥒', 'half cucumber'],
    ['🥒', 'sweet cucumber'], ['🥒', 'fresh cucumbers'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🧄', 'garlic'],
    ['🥒', 'cucumber'],
    ['🍆', 'eggplant'],
    ['🥔', 'potato']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت حلول الأسود, عند/مع حلول أسود, في حلول
//    الأسود, في/عند/وقت الأسود, bare الأسود/أسود
//    and the same الأكحل/أكحل kin fell back to
//    "now" (PM-ish, like عند حلول الأفحم).
//    Neighbors held. Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const [def, bare] of [['الأسود', 'أسود'], ['الأكحل', 'أكحل']])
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
  for (const s of ['عند حلول الأسود', 'مع حلول الأسود',
    'عند حلول الأكحل', 'مع حلول الأكحل',
    'عند حلول الأفحم', 'عند حلول الأسفع'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول الأسود', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 أكحل', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round121SettingsMcp20261221: all checks passed');
