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

/** Review23 ROUND122 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round122SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: passerby/passersby/
//    eyewitness/eyewitnesses permanently deleted/
//    removed/erased/wiped restored live (bystander/
//    witnesses held); extended-term/extended term
//    patenurgrossmutter/taufurgrossmutter leave,
//    إجازة زوج حفيدة×15/زوجة حفيد×15 العم/العمة/
//    الخال/الخالة طويلة restored active
//    (extended-term patenurgrossvater leave,
//    إجازة زوج حفيدة×14 العم طويلة held).
//    Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['passerby', 'passersby',
    'eyewitness', 'eyewitnesses'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const leave: string[] = [];
  for (const k of ['patenurgrossmutter', 'taufurgrossmutter'])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  const g15 = [
    `زوج ${Array(15).fill('حفيدة').join(' ')}`,
    `زوجة ${Array(15).fill('حفيد').join(' ')}`,
  ];
  for (const g of g15)
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['bystander permanently deleted',
    'witnesses permanently deleted',
    'extended-term patenurgrossvater leave',
    `إجازة زوج ${Array(14).fill('حفيدة').join(' ')} العم طويلة`])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'passerby permanently deleted' },
      { id: 's2', name: 'B', status: 'eyewitnesses permanently wiped' },
      { id: 's3', name: 'C', status: 'extended-term patenurgrossmutter leave' },
      { id: 's4', name: 'D', status: `إجازة ${g15[1]} الخالة طويلة` },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: Djiboutian bcimr/salaamafrican/
//    cacdjibouti and Comorian bfc/eximcomoros/snpsf
//    *Account/*Acct/*Number/*AcctNumber/*AcctNo/
//    *BankAccount/*BankAcct/*BankNumber/
//    *BankBankAccount/*BankBankBankAccount and
//    bcimr/salaamafrican/cacdjibouti/bankofdjibouti
//    *Djibouti/*DjiboutiAccount/*DjiboutiAcct/
//    *Djiboutian/*DjiboutianAccount/
//    *BankDjiboutiAccount, bfc/eximcomoros/snpsf/
//    bankofcomoros *Comoros/*ComorosAccount/
//    *ComorosAcct/*Comorian/*ComorianAccount/
//    *BankComorosAccount kin survived.
//    Plain bank keys/*Name stay.
{
  const groups: Array<[string[], string, string[]]> = [
    [['bcimr', 'salaamafrican', 'cacdjibouti'], 'bankofdjibouti',
      ['Djibouti', 'DjiboutiAccount', 'DjiboutiAcct',
        'Djiboutian', 'DjiboutianAccount', 'BankDjiboutiAccount']],
    [['bfc', 'eximcomoros', 'snpsf'], 'bankofcomoros',
      ['Comoros', 'ComorosAccount', 'ComorosAcct',
        'Comorian', 'ComorianAccount', 'BankComorosAccount']],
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
  for (const k of ['bpmAccount', 'dahabshiilAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance vorteilskartennummer
//    compound spaced/joined/hyphenated,
//    vorteilskarte(n) nummer spaced/hyphenated and
//    vorteilskartennummern plural labels leaked whole
//    (rabattkartennummer held);
//    lcwaikikikids/baby/women/men/girls/boys and
//    defactokids/baby/women/men/girls/boys leaked
//    scheme-less (calliopekids held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} vorteilskartennummer`,
      `${a}vorteilskartennummer`, `${a}-vorteilskartennummer`,
      `${a} vorteilskartennummern`, `${a}vorteilskartennummern`,
      `${a}-vorteilskartennummern`,
      `${a} vorteilskarte nummer`,
      `${a} vorteilskarten nummer`,
      `${a}-vorteilskarten-nummer`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('kühlschrank vorteilskartennummer is required'),
    'kühlschrank vorteilskartennummer is required');
  assert.ok(!/1234/.test(
    redactLinks('kühlschrank rabattkartennummer: 1234')));
  const hosts: string[] = [];
  for (const p of ['lcwaikiki', 'defacto'])
    for (const s of ['kids', 'baby', 'women', 'men', 'girls', 'boys'])
      hosts.push(`${p}${s}.com/abdo`);
  hosts.push('calliopekids.com/abdo',
    'ovskids.com/abdo', 'mohitokids.com/abdo');
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope اتنين/
//    اثنين/اثنتين وسبعين/وسبعون يوما, اتنين وسبعين,
//    seventy two days, zweiundsiebzig Tage undefined
//    (واحد وسبعين يوما / seventy one held).
{
  const full = ['اتنين وسبعين يوما', 'اتنين وسبعون يوما',
    'اثنين وسبعين يوما', 'اثنين وسبعون يوما',
    'اثنتين وسبعين يوما', 'اثنتين وسبعون يوما',
    'اتنين وسبعين',
    'seventy two days', 'seventy-two days',
    'zweiundsiebzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('واحد وسبعين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('seventy one days'), 'full_day');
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
//    المكتبات/القاعات التعليمية never matched
//    (مصاريف المختبرات/المعامل التعليمية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    for (const n of ['المكتبات', 'القاعات'])
      cases.push(`${p} ${n} التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المختبرات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المعامل التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الامتحانات التعليمية'));
}

// 6) CSV: Khudawadi digits U+112F0–112F9
//    (next digit family after Sharada) hid a
//    leading formula starter; next CSV digit family
//    is Newa U+11450–11459. ICS: Balinese gaps
//    U+1B4D–1B4F, U+1B7F survived as blank spoofing
//    (assigned U+1B4C/U+1B7E stay, Combining-gap
//    U+1ACF stripped); next ICS family is Batak gaps
//    U+1BF4–1BFB (Sundanese has none).
{
  for (let cp = 0x112F0; cp <= 0x112F9; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0x1B4D, 0x1B4E, 0x1B4F, 0x1B7F])
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0x1ACF)}b`), 'ab');
  for (const cp of [0x1B4C, 0x1B7E]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ripe/half onion;
//    ripe/half/sweet ginger, fresh gingers typed
//    plain read as wrong password (🧅 onion,
//    sweet/fresh onions, 🫚 ginger, 🧄 garlic held).
{
  const words: Array<[string, string]> = [
    ['🧅', 'ripe onion'], ['🧅', 'half onion'],
    ['🫚', 'ripe ginger'], ['🫚', 'half ginger'],
    ['🫚', 'sweet ginger'], ['🫚', 'fresh gingers'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🧅', 'onion'],
    ['🧅', 'sweet onion'],
    ['🧅', 'fresh onions'],
    ['🫚', 'ginger'],
    ['🧄', 'garlic']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت حلول الأجون, عند/مع حلول جون, في حلول
//    الأجون, في/عند/وقت الأجون, bare الأجون/جون
//    and the same الأكلف/كلف kin fell back to
//    "now" (PM-ish, like عند حلول الأسود).
//    Neighbors held. Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const [def, bare] of [['الأجون', 'جون'], ['الأكلف', 'كلف']])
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
  for (const s of ['عند حلول الأجون', 'مع حلول الأجون',
    'عند حلول الأكلف', 'مع حلول الأكلف',
    'عند حلول الأسود', 'عند حلول الأكحل'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول الأجون', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 كلف', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round122SettingsMcp20261221: all checks passed');
