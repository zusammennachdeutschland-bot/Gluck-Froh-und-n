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

/** Review23 ROUND123 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round123SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: audience/audiences/
//    pedestrian/pedestrians permanently deleted/
//    removed/erased/wiped restored live (passerby/
//    eyewitnesses held); extended-term/extended term
//    patenururgrosseltern/taufururgrosseltern leave,
//    إجازة زوج حفيدة×16/زوجة حفيد×16 العم/العمة/
//    الخال/الخالة طويلة restored active
//    (extended-term patenurgrossmutter leave,
//    إجازة زوج حفيدة×15 العم طويلة held).
//    Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['audience', 'audiences',
    'pedestrian', 'pedestrians'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const leave: string[] = [];
  for (const k of ['patenururgrosseltern', 'taufururgrosseltern'])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  const g16 = [
    `زوج ${Array(16).fill('حفيدة').join(' ')}`,
    `زوجة ${Array(16).fill('حفيد').join(' ')}`,
  ];
  for (const g of g16)
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['passerby permanently deleted',
    'eyewitnesses permanently deleted',
    'extended-term patenurgrossmutter leave',
    `إجازة زوج ${Array(15).fill('حفيدة').join(' ')} العم طويلة`])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'audience permanently deleted' },
      { id: 's2', name: 'B', status: 'pedestrians permanently wiped' },
      { id: 's3', name: 'C', status: 'extended-term patenururgrosseltern leave' },
      { id: 's4', name: 'D', status: `إجازة ${g16[1]} الخالة طويلة` },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: Palestinian quds/pib/arabislamic
//    and Eritrean himbol/hcbe/cberitrea
//    *Account/*Acct/*Number/*AcctNumber/*AcctNo/
//    *BankAccount/*BankAcct/*BankNumber/
//    *BankBankAccount/*BankBankBankAccount and
//    quds/pib/arabislamic/bankofpalestine
//    *Palestine/*PalestineAccount/*PalestineAcct/
//    *Palestinian/*PalestinianAccount/
//    *BankPalestineAccount, himbol/hcbe/cberitrea/
//    bankoferitrea *Eritrea/*EritreaAccount/
//    *EritreaAcct/*Eritrean/*EritreanAccount/
//    *BankEritreaAccount kin survived.
//    Plain bank keys/*Name stay.
{
  const groups: Array<[string[], string, string[]]> = [
    [['quds', 'pib', 'arabislamic'], 'bankofpalestine',
      ['Palestine', 'PalestineAccount', 'PalestineAcct',
        'Palestinian', 'PalestinianAccount', 'BankPalestineAccount']],
    [['himbol', 'hcbe', 'cberitrea'], 'bankoferitrea',
      ['Eritrea', 'EritreaAccount', 'EritreaAcct',
        'Eritrean', 'EritreanAccount', 'BankEritreaAccount']],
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
  for (const k of ['bcimrAccount', 'bfcAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance geschenkkartennummer
//    compound spaced/joined/hyphenated,
//    geschenkkarte(n) nummer spaced/hyphenated and
//    geschenkkartennummern plural labels leaked whole
//    (vorteilskartennummer held);
//    kotonkids/baby/women/men/girls/boys and
//    mavikids/baby/women/men/girls/boys leaked
//    scheme-less (lcwaikikikids held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} geschenkkartennummer`,
      `${a}geschenkkartennummer`, `${a}-geschenkkartennummer`,
      `${a} geschenkkartennummern`, `${a}geschenkkartennummern`,
      `${a}-geschenkkartennummern`,
      `${a} geschenkkarte nummer`,
      `${a} geschenkkarten nummer`,
      `${a}-geschenkkarten-nummer`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('kühlschrank geschenkkartennummer is required'),
    'kühlschrank geschenkkartennummer is required');
  assert.ok(!/1234/.test(
    redactLinks('kühlschrank vorteilskartennummer: 1234')));
  const hosts: string[] = [];
  for (const p of ['koton', 'mavi'])
    for (const s of ['kids', 'baby', 'women', 'men', 'girls', 'boys'])
      hosts.push(`${p}${s}.com/abdo`);
  hosts.push('lcwaikikikids.com/abdo',
    'defactokids.com/abdo', 'mohitokids.com/abdo');
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope تلاتة/
//    ثلاثة/ثلاث وسبعين/وسبعون يوما, تلاتة وسبعين,
//    seventy three days, dreiundsiebzig Tage undefined
//    (اتنين وسبعين يوما / seventy two held).
{
  const full = ['تلاتة وسبعين يوما', 'تلاتة وسبعون يوما',
    'ثلاثة وسبعين يوما', 'ثلاثة وسبعون يوما',
    'ثلاث وسبعين يوما', 'ثلاث وسبعون يوما',
    'تلاتة وسبعين',
    'seventy three days', 'seventy-three days',
    'dreiundsiebzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('اتنين وسبعين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('seventy two days'), 'full_day');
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
//    الفصول/الصفوف التعليمية never matched
//    (مصاريف المكتبات/القاعات التعليمية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    for (const n of ['الفصول', 'الصفوف'])
      cases.push(`${p} ${n} التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المكتبات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف القاعات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الامتحانات التعليمية'));
}

// 6) CSV: Newa digits U+11450–11459
//    (next digit family after Khudawadi) hid a
//    leading formula starter; next CSV digit family
//    is Tirhuta U+114D0–114D9. ICS: Batak gaps
//    U+1BF4–1BFB survived as blank spoofing
//    (assigned U+1BF3 stays, Balinese-gap
//    U+1B4D stripped); next ICS family is Ol Chiki
//    gaps U+1C7E–1C7F (Lepcha U+1C38–1C3A already
//    stripped).
{
  for (let cp = 0x11450; cp <= 0x11459; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (let cp = 0x1BF4; cp <= 0x1BFB; cp++)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0x1B4D)}b`), 'ab');
  const d = String.fromCodePoint(0x1BF3);
  assert.equal(escapeIcsText(`a${d}b`), `a${d}b`);
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ripe/half/sweet lettuce;
//    ripe/half/sweet broccoli typed plain read as
//    wrong password (🥬 lettuce, fresh lettuces,
//    🥦 broccoli, fresh broccolis, 🧅 onion held).
{
  const words: Array<[string, string]> = [
    ['🥬', 'ripe lettuce'], ['🥬', 'half lettuce'],
    ['🥬', 'sweet lettuce'],
    ['🥦', 'ripe broccoli'], ['🥦', 'half broccoli'],
    ['🥦', 'sweet broccoli'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🥬', 'lettuce'],
    ['🥬', 'fresh lettuces'],
    ['🥦', 'broccoli'],
    ['🥦', 'fresh broccolis'],
    ['🧅', 'onion']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت حلول الأدلم, عند/مع حلول دلم, في حلول
//    الأدلم, في/عند/وقت الأدلم, bare الأدلم/دلم
//    and the same الأغبش/غبش kin fell back to
//    "now" (PM-ish, like عند حلول الأجون).
//    Neighbors held. Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const [def, bare] of [['الأدلم', 'دلم'], ['الأغبش', 'غبش']])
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
  for (const s of ['عند حلول الأدلم', 'مع حلول الأدلم',
    'عند حلول الأغبش', 'مع حلول الأغبش',
    'عند حلول الأجون', 'عند حلول الأكلف'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول الأدلم', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 غبش', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round123SettingsMcp20261221: all checks passed');
