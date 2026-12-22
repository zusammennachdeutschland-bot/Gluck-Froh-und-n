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

/** Review23 ROUND126 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round126SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: driver/drivers/
//    rider/riders permanently deleted/
//    removed/erased/wiped restored live (passenger/
//    tourists held); extended-term/extended term
//    patenurururgrosseltern/taufurururgrosseltern leave,
//    إجازة زوج حفيدة×19/زوجة حفيد×19 العم/العمة/
//    الخال/الخالة طويلة restored active
//    (extended-term patenururgrossmutter leave,
//    إجازة زوج حفيدة×18 العم طويلة held).
//    Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['driver', 'drivers',
    'rider', 'riders'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const leave: string[] = [];
  for (const k of ['patenurururgrosseltern', 'taufurururgrosseltern'])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  const g19 = [
    `زوج ${Array(19).fill('حفيدة').join(' ')}`,
    `زوجة ${Array(19).fill('حفيد').join(' ')}`,
  ];
  for (const g of g19)
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['passenger permanently deleted',
    'tourists permanently deleted',
    'extended-term patenururgrossmutter leave',
    `إجازة زوج ${Array(18).fill('حفيدة').join(' ')} العم طويلة`])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'driver permanently deleted' },
      { id: 's2', name: 'B', status: 'riders permanently wiped' },
      { id: 's3', name: 'C', status: 'extended-term patenurururgrosseltern leave' },
      { id: 's4', name: 'D', status: `إجازة ${g19[1]} الخالة طويلة` },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: Rwandan bankofkigali/cogebanque/
//    bprbank and Burundian bancobu/
//    interbankburundi/bcb
//    *Account/*Acct/*Number/*AcctNumber/*AcctNo/
//    *BankAccount/*BankAcct/*BankNumber/
//    *BankBankAccount/*BankBankBankAccount and
//    bankofkigali/cogebanque/bprbank/bankofrwanda
//    *Rwanda/*RwandaAccount/*RwandaAcct/
//    *Rwandan/*RwandanAccount/
//    *BankRwandaAccount, bancobu/interbankburundi/
//    bcb/bankofburundi *Burundi/*BurundiAccount/
//    *BurundiAcct/*Burundian/*BurundianAccount/
//    *BankBurundiAccount kin survived.
//    Plain bank keys/*Name stay.
{
  const groups: Array<[string[], string, string[]]> = [
    [['bankofkigali', 'cogebanque', 'bprbank'], 'bankofrwanda',
      ['Rwanda', 'RwandaAccount', 'RwandaAcct',
        'Rwandan', 'RwandanAccount', 'BankRwandaAccount']],
    [['bancobu', 'interbankburundi', 'bcb'], 'bankofburundi',
      ['Burundi', 'BurundiAccount', 'BurundiAcct',
        'Burundian', 'BurundianAccount', 'BankBurundiAccount']],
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
  for (const k of ['stanbicAccount', 'crdbAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance aktionskartennummer
//    compound spaced/joined/hyphenated,
//    aktionskarte(n) nummer spaced/hyphenated and
//    aktionskartennummern plural labels leaked whole
//    (prämienkartennummer held);
//    ipekyolkids/baby/women/men/girls/boys and
//    networkkids/baby/women/men/girls/boys leaked
//    scheme-less (pentikids held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} aktionskartennummer`,
      `${a}aktionskartennummer`, `${a}-aktionskartennummer`,
      `${a} aktionskartennummern`, `${a}aktionskartennummern`,
      `${a}-aktionskartennummern`,
      `${a} aktionskarte nummer`,
      `${a} aktionskarten nummer`,
      `${a}-aktionskarten-nummer`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('kühlschrank aktionskartennummer is required'),
    'kühlschrank aktionskartennummer is required');
  assert.ok(!/1234/.test(
    redactLinks('kühlschrank prämienkartennummer: 1234')));
  const hosts: string[] = [];
  for (const p of ['ipekyol', 'network'])
    for (const s of ['kids', 'baby', 'women', 'men', 'girls', 'boys'])
      hosts.push(`${p}${s}.com/abdo`);
  hosts.push('pentikids.com/abdo',
    'twistkids.com/abdo', 'colinskids.com/abdo');
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope ستة/
//    ست/سته وسبعين/وسبعون يوما, ستة وسبعين,
//    seventy six days, sechsundsiebzig Tage undefined
//    (خمسة وسبعين يوما / seventy five held).
{
  const full = ['ستة وسبعين يوما', 'ستة وسبعون يوما',
    'ست وسبعين يوما', 'ست وسبعون يوما',
    'سته وسبعين يوما', 'سته وسبعون يوما',
    'ستة وسبعين',
    'seventy six days', 'seventy-six days',
    'sechsundsiebzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('خمسة وسبعين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('seventy five days'), 'full_day');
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
//    الأكاديميات/الحضانات التعليمية never matched
//    (مصاريف المعاهد/الكليات التعليمية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    for (const n of ['الأكاديميات', 'الحضانات'])
      cases.push(`${p} ${n} التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المعاهد التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الكليات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الامتحانات التعليمية'));
}

// 6) CSV: Takri digits U+116C0–116C9
//    (next digit family after Modi) hid a
//    leading formula starter; next CSV digit family
//    is Ahom U+11730–11739. ICS: Latin Extended-D
//    unassigned U+A7DD–A7F0 (scan-verified Cn in
//    Unicode 17; assigned U+A7DC/U+A7F1 stay,
//    U+A7CB already stripped) survived as blank
//    spoofing; next surviving ICS family is
//    Syloti Nagri gaps U+A82D–A82F.
{
  for (let cp = 0x116C0; cp <= 0x116C9; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (let cp = 0xA7DD; cp <= 0xA7F0; cp++)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0xA7CB)}b`), 'ab');
  for (const cp of [0xA7DC, 0xA7F1]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ripe/half peas;
//    ripe/half beans typed plain read as
//    wrong password (🫛 peas, 🫘 beans,
//    🍄 ripe mushroom held).
{
  const words: Array<[string, string]> = [
    ['🫛', 'ripe peas'], ['🫛', 'half peas'],
    ['🫘', 'ripe beans'], ['🫘', 'half beans'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🫛', 'peas'],
    ['🫘', 'beans'],
    ['🍄', 'ripe mushroom']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت حلول الأغتم, عند/مع حلول غتم, في حلول
//    الأغتم, في/عند/وقت الأغتم, bare الأغتم/غتم
//    and the same الأعكر/عكر kin fell back to
//    "now" (PM-ish, like عند حلول الأعتم).
//    Neighbors held. Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const [def, bare] of [['الأغتم', 'غتم'], ['الأعكر', 'عكر']])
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
  for (const s of ['عند حلول الأغتم', 'مع حلول الأغتم',
    'عند حلول الأعكر', 'مع حلول الأعكر',
    'عند حلول الأعتم', 'عند حلول الأغدر'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول الأغتم', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 عكر', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round126SettingsMcp20261221: all checks passed');
