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

/** Review23 ROUND112 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round112SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: page/pages/profiles
//    permanently deleted/removed/erased/wiped
//    restored live (profile/channel permanently
//    deleted held); extended-term/extended term
//    patensohn/patentochter/taufsohn/tauftochter/
//    taufkind/taufkinder leave, إجازة زوج حفيدة×5/
//    زوجة حفيد×5 العم/العمة/الخال/الخالة طويلة
//    restored active (extended-term pateneltern
//    leave, إجازة زوج حفيدة×4 العم طويلة held).
//    Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['page', 'pages', 'profiles'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const leave: string[] = [];
  for (const k of ['patensohn', 'patentochter',
    'taufsohn', 'tauftochter', 'taufkind', 'taufkinder'])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  for (const g of ['زوج حفيدة حفيدة حفيدة حفيدة حفيدة',
    'زوجة حفيد حفيد حفيد حفيد حفيد'])
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['profile permanently deleted',
    'channel permanently deleted',
    'extended-term pateneltern leave',
    'إجازة زوج حفيدة حفيدة حفيدة حفيدة العم طويلة'])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'page permanently deleted' },
      { id: 's2', name: 'B', status: 'profiles permanently wiped' },
      { id: 's3', name: 'C', status: 'extended-term tauftochter leave' },
      { id: 's4', name: 'D', status: 'إجازة زوجة حفيد حفيد حفيد حفيد حفيد الخالة طويلة' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: Iraqi rafidain/rasheed/tradebank
//    *Account/*Acct/*Number/*AcctNumber/*AcctNo/
//    *BankAccount/*BankAcct/*BankNumber/
//    *BankBankAccount/*BankBankBankAccount and
//    rafidain/rasheed/tradebank/bankofiraq *Iraq/
//    *IraqAccount/*IraqAcct/*Iraqi/*IraqiAccount/
//    *BankIraqAccount kin survived (arabbank
//    *Account held). Plain bank keys/*Name stay.
{
  const banks = ['rafidain', 'rasheed', 'tradebank'];
  const keys: string[] = [];
  for (const b of banks)
    for (const suf of ['Account', 'Acct', 'Number',
      'AcctNumber', 'AcctNo', 'BankAccount',
      'BankAcct', 'BankNumber', 'BankBankAccount',
      'BankBankBankAccount'])
      keys.push(b + suf);
  for (const b of [...banks, 'bankofiraq'])
    for (const suf of ['Iraq', 'IraqAccount',
      'IraqAcct', 'Iraqi', 'IraqiAccount',
      'BankIraqAccount'])
      keys.push(b + suf);
  const obj: any = { name: 'keep', accountName: 'keep',
    rafidain: 'keep', rasheed: 'keep',
    tradebank: 'keep', bankofiraq: 'keep',
    sessionNumber: 'keep',
    rafidainName: 'keep', rasheedName: 'keep',
    tradebankName: 'keep', bankofiraqName: 'keep' };
  keys.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of keys)
    assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.rafidainName, 'keep');
  assert.equal(out.rasheedName, 'keep');
  assert.equal(out.tradebankName, 'keep');
  assert.equal(out.bankofiraqName, 'keep');
  assert.equal(out.accountName, 'keep');
  assert.equal(out.rafidain, 'keep');
  assert.equal(out.bankofiraq, 'keep');
  assert.equal(out.sessionNumber, 'keep');
  for (const k of ['arabbankAccount', 'housingbankAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance lesernummer
//    spaced/joined/hyphenated and lesernummern
//    plural labels leaked whole (abonnentennummer
//    and mitgliedsnummer held);
//    urbanoutfitterskids/baby/women/men/girls/boys
//    and anthropologiekids/baby/women/men/girls/boys
//    leaked scheme-less (americaneaglekids/
//    aeropostalekids held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} lesernummer`,
      `${a}lesernummer`, `${a}-lesernummer`,
      `${a} lesernummern`, `${a}lesernummern`,
      `${a}-lesernummern`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('spülmaschine lesernummer is required'),
    'spülmaschine lesernummer is required');
  for (const t of ['spülmaschine abonnentennummer',
    'kühlschrank mitgliedsnummer'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)), t);
  const hosts: string[] = [];
  for (const p of ['urbanoutfitters', 'anthropologie'])
    for (const s of ['kids', 'baby', 'women', 'men', 'girls', 'boys'])
      hosts.push(`${p}${s}.com/abdo`);
  hosts.push('americaneaglekids.com/abdo',
    'aeropostalekids.com/abdo', 'abercrombiekids.com/abdo');
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope اتنين/
//    اثنين/اثنان وستين/وستون يوما, اتنين/اثنين
//    وستين, sixty two days, zweiundsechzig Tage
//    undefined (واحد وستين يوما / sixty one held).
{
  const full = ['اتنين وستين يوما', 'اتنين وستون يوما',
    'اثنين وستين يوما', 'اثنين وستون يوما',
    'اثنان وستين يوما', 'اثنان وستون يوما',
    'اتنين وستين', 'اثنين وستين',
    'sixty two days', 'sixty-two days',
    'zweiundsechzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('واحد وستين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('sixty one days'), 'full_day');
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
//    المهرجانات/المسابقات التعليمية never matched
//    (مصاريف الفعاليات/المبادرات التعليمية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    for (const n of ['المهرجانات', 'المسابقات'])
      cases.push(`${p} ${n} التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الفعاليات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المبادرات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الأنشطة التعليمية'));
}

// 6) CSV: Javanese digits U+A9D0–A9D9 (next digit
//    script after Kayah Li) hid a leading formula
//    starter. ICS: Gurmukhi unassigned codepoints
//    (U+0A60–0A65, U+0A77–0A7F — earliest surviving
//    BMP Cn family) survived as blank spoofing
//    (assigned U+0A59/U+0A66/U+0A72/U+0A76 and
//    Sinhala-gap U+0D80 stay/stripped as before).
{
  for (let cp = 0xA9D0; cp <= 0xA9D9; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (let cp = 0x0A60; cp <= 0x0A65; cp++)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  for (let cp = 0x0A77; cp <= 0x0A7F; cp++)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0x0D80)}b`), 'ab');
  for (const cp of [0x0A59, 0x0A66, 0x0A72, 0x0A76, 0x33479]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: fresh/ripe/sweet/sliced/
//    half orange, orange slices/slice, fresh
//    oranges; fresh/ripe/sliced/half/sour lemon,
//    lemon slices/slice/wedges/wedge, fresh lemons
//    typed plain read as wrong password (🍊 orange,
//    🍋 lemon, 🍇 grapes, 🍉 watermelon held).
{
  const words: Array<[string, string]> = [
    ['🍊', 'fresh orange'], ['🍊', 'ripe orange'],
    ['🍊', 'sweet orange'], ['🍊', 'sliced orange'],
    ['🍊', 'half orange'],
    ['🍊', 'orange slices'], ['🍊', 'orange slice'],
    ['🍊', 'fresh oranges'],
    ['🍋', 'fresh lemon'], ['🍋', 'ripe lemon'],
    ['🍋', 'sliced lemon'], ['🍋', 'half lemon'],
    ['🍋', 'sour lemon'],
    ['🍋', 'lemon slices'], ['🍋', 'lemon slice'],
    ['🍋', 'lemon wedges'], ['🍋', 'lemon wedge'],
    ['🍋', 'fresh lemons'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🍊', 'orange'],
    ['🍋', 'lemon'],
    ['🍇', 'grapes'],
    ['🍉', 'watermelon']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت حلول البهيم, عند/مع حلول بهيم, في حلول
//    البهيم, في/عند/وقت البهيم, bare البهيم/بهيم
//    and the same الحالك/حالك kin fell back to
//    "now" (PM-ish, like عند حلول الدهماء).
//    Neighbors held. Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const [def, bare] of [['البهيم', 'بهيم'], ['الحالك', 'حالك']])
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
  for (const s of ['عند حلول البهيم', 'مع حلول البهيم',
    'عند حلول الحالك', 'مع حلول الحالك',
    'عند حلول الدهماء', 'عند حلول الغتمة'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول البهيم', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حالك', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round112SettingsMcp20261221: all checks passed');
