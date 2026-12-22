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

/** Review23 ROUND113 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round113SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: account/accounts/user/users
//    permanently deleted/removed/erased/wiped
//    restored live (page/profiles permanently
//    deleted held); extended-term/extended term
//    patenonkel/patentante/patentanten/taufonkel/
//    tauftante/tauftanten leave, إجازة زوج حفيدة×6/
//    زوجة حفيد×6 العم/العمة/الخال/الخالة طويلة
//    restored active (extended-term patensohn
//    leave, إجازة زوج حفيدة×5 العم طويلة held).
//    Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['account', 'accounts', 'user', 'users'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const leave: string[] = [];
  for (const k of ['patenonkel', 'patentante', 'patentanten',
    'taufonkel', 'tauftante', 'tauftanten'])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  for (const g of ['زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة',
    'زوجة حفيد حفيد حفيد حفيد حفيد حفيد'])
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['page permanently deleted',
    'profiles permanently deleted',
    'extended-term patensohn leave',
    'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة'])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'account permanently deleted' },
      { id: 's2', name: 'B', status: 'users permanently wiped' },
      { id: 's3', name: 'C', status: 'extended-term patentante leave' },
      { id: 's4', name: 'D', status: 'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: Syrian commercialbank/realestatebank/
//    savingsbank *Account/*Acct/*Number/*AcctNumber/
//    *AcctNo/*BankAccount/*BankAcct/*BankNumber/
//    *BankBankAccount/*BankBankBankAccount and
//    commercialbank/realestatebank/savingsbank/
//    bankofsyria *Syria/*SyriaAccount/*SyriaAcct/
//    *Syrian/*SyrianAccount/*BankSyriaAccount kin
//    survived (rafidain *Account held).
//    Plain bank keys/*Name stay.
{
  const banks = ['commercialbank', 'realestatebank', 'savingsbank'];
  const keys: string[] = [];
  for (const b of banks)
    for (const suf of ['Account', 'Acct', 'Number',
      'AcctNumber', 'AcctNo', 'BankAccount',
      'BankAcct', 'BankNumber', 'BankBankAccount',
      'BankBankBankAccount'])
      keys.push(b + suf);
  for (const b of [...banks, 'bankofsyria'])
    for (const suf of ['Syria', 'SyriaAccount',
      'SyriaAcct', 'Syrian', 'SyrianAccount',
      'BankSyriaAccount'])
      keys.push(b + suf);
  const obj: any = { name: 'keep', accountName: 'keep',
    commercialbank: 'keep', realestatebank: 'keep',
    savingsbank: 'keep', bankofsyria: 'keep',
    sessionNumber: 'keep',
    commercialbankName: 'keep', realestatebankName: 'keep',
    savingsbankName: 'keep', bankofsyriaName: 'keep' };
  keys.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of keys)
    assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.commercialbankName, 'keep');
  assert.equal(out.realestatebankName, 'keep');
  assert.equal(out.savingsbankName, 'keep');
  assert.equal(out.bankofsyriaName, 'keep');
  assert.equal(out.accountName, 'keep');
  assert.equal(out.commercialbank, 'keep');
  assert.equal(out.bankofsyria, 'keep');
  assert.equal(out.sessionNumber, 'keep');
  for (const k of ['rafidainAccount', 'arabbankAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance teilnehmernummer
//    spaced/joined/hyphenated and teilnehmernummern
//    plural labels leaked whole (lesernummer
//    and abonnentennummer held);
//    freepeoplekids/baby/women/men/girls/boys
//    and madewellkids/baby/women/men/girls/boys
//    leaked scheme-less (urbanoutfitterskids/
//    anthropologiekids held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} teilnehmernummer`,
      `${a}teilnehmernummer`, `${a}-teilnehmernummer`,
      `${a} teilnehmernummern`, `${a}teilnehmernummern`,
      `${a}-teilnehmernummern`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('spülmaschine teilnehmernummer is required'),
    'spülmaschine teilnehmernummer is required');
  for (const t of ['spülmaschine lesernummer',
    'kühlschrank abonnentennummer'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)), t);
  const hosts: string[] = [];
  for (const p of ['freepeople', 'madewell'])
    for (const s of ['kids', 'baby', 'women', 'men', 'girls', 'boys'])
      hosts.push(`${p}${s}.com/abdo`);
  hosts.push('urbanoutfitterskids.com/abdo',
    'anthropologiekids.com/abdo', 'americaneaglekids.com/abdo');
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope تلاتة/
//    ثلاثة/ثلاث/تلات/ثلاثه وستين/وستون يوما,
//    تلاتة وستين, sixty three days,
//    dreiundsechzig Tage undefined
//    (اتنين وستين يوما / sixty two held).
{
  const full = ['تلاتة وستين يوما', 'تلاتة وستون يوما',
    'ثلاثة وستين يوما', 'ثلاثة وستون يوما',
    'ثلاث وستين يوما', 'ثلاث وستون يوما',
    'تلات وستين يوما', 'تلات وستون يوما',
    'ثلاثه وستين يوما', 'ثلاثه وستون يوما',
    'تلاتة وستين',
    'sixty three days', 'sixty-three days',
    'dreiundsechzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('اتنين وستين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('sixty two days'), 'full_day');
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
//    المعارض/المؤتمرات التعليمية never matched
//    (مصاريف المهرجانات/المسابقات التعليمية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    for (const n of ['المعارض', 'المؤتمرات'])
      cases.push(`${p} ${n} التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المهرجانات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المسابقات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الفعاليات التعليمية'));
}

// 6) CSV: Myanmar Tai Laing digits U+A9F0–A9F9
//    (next digit script after Javanese) hid a
//    leading formula starter. ICS: Khmer
//    unassigned codepoints (U+17DE–17DF,
//    U+17EA–17EF, U+17FA–17FF — next BMP Cn
//    family) survived as blank spoofing
//    (assigned U+17DD/U+17E0/U+17E9/U+17F0/U+17F9
//    and Gurmukhi-gap U+0A60 stay/stripped).
{
  for (let cp = 0xA9F0; cp <= 0xA9F9; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0x17DE, 0x17DF])
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  for (let cp = 0x17EA; cp <= 0x17EF; cp++)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  for (let cp = 0x17FA; cp <= 0x17FF; cp++)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0x0A60)}b`), 'ab');
  for (const cp of [0x17DD, 0x17E0, 0x17E9, 0x17F0, 0x17F9, 0x33479]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: fresh/ripe/sliced/half/yellow
//    banana, banana slices/slice, fresh bananas;
//    fresh/ripe/sliced/half/sweet pineapple,
//    pineapple slices/slice/chunks/chunk,
//    fresh pineapples typed plain read as wrong
//    password (🍌 banana, 🍍 pineapple,
//    🍊 orange, 🍋 lemon held).
{
  const words: Array<[string, string]> = [
    ['🍌', 'fresh banana'], ['🍌', 'ripe banana'],
    ['🍌', 'sliced banana'], ['🍌', 'half banana'],
    ['🍌', 'yellow banana'],
    ['🍌', 'banana slices'], ['🍌', 'banana slice'],
    ['🍌', 'fresh bananas'],
    ['🍍', 'fresh pineapple'], ['🍍', 'ripe pineapple'],
    ['🍍', 'sliced pineapple'], ['🍍', 'half pineapple'],
    ['🍍', 'sweet pineapple'],
    ['🍍', 'pineapple slices'], ['🍍', 'pineapple slice'],
    ['🍍', 'pineapple chunks'], ['🍍', 'pineapple chunk'],
    ['🍍', 'fresh pineapples'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🍌', 'banana'],
    ['🍍', 'pineapple'],
    ['🍊', 'orange'],
    ['🍋', 'lemon']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت حلول الغاسق, عند/مع حلول غاسق, في حلول
//    الغاسق, في/عند/وقت الغاسق, bare الغاسق/غاسق
//    and the same المدلهم/مدلهم kin fell back to
//    "now" (PM-ish, like عند حلول البهيم).
//    Neighbors held. Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const [def, bare] of [['الغاسق', 'غاسق'], ['المدلهم', 'مدلهم']])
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
  for (const s of ['عند حلول الغاسق', 'مع حلول الغاسق',
    'عند حلول المدلهم', 'مع حلول المدلهم',
    'عند حلول البهيم', 'عند حلول الحالك'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول الغاسق', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 مدلهم', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round113SettingsMcp20261221: all checks passed');
