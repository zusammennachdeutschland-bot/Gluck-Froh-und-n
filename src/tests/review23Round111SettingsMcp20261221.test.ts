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

/** Review23 ROUND111 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round111SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: channel/channels/group/
//    groups permanently deleted/removed/erased/
//    wiped restored live (album permanently deleted
//    held); extended-term/extended term step-
//    godfather/step-godmother/step-godparent/
//    step-godparents/pateneltern/taufeltern/
//    patenvater/patenmutter leave, إجازة زوج حفيدة
//    حفيدة حفيدة حفيدة/زوجة حفيد حفيد حفيد حفيد
//    العم/العمة/الخال/الخالة طويلة restored active
//    (extended-term godfather leave, إجازة زوج
//    حفيدة حفيدة حفيدة العم طويلة held).
//    Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['channel', 'channels', 'group', 'groups'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const leave: string[] = [];
  for (const k of ['step-godfather', 'step-godmother',
    'step-godparent', 'step-godparents', 'pateneltern',
    'taufeltern', 'patenvater', 'patenmutter'])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  for (const g of ['زوج حفيدة حفيدة حفيدة حفيدة',
    'زوجة حفيد حفيد حفيد حفيد'])
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['album permanently deleted',
    'playlist permanently deleted',
    'extended-term godfather leave',
    'إجازة زوج حفيدة حفيدة حفيدة العم طويلة'])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'channel permanently deleted' },
      { id: 's2', name: 'B', status: 'groups permanently wiped' },
      { id: 's3', name: 'C', status: 'extended-term step-godmother leave' },
      { id: 's4', name: 'D', status: 'إجازة زوجة حفيد حفيد حفيد حفيد الخالة طويلة' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: Jordanian arabbank/housingbank/
//    capitalbank *Account/*Acct/*Number/
//    *AcctNumber/*AcctNo/*BankAccount/*BankAcct/
//    *BankNumber/*BankBankAccount/
//    *BankBankBankAccount and arabbank/housingbank/
//    capitalbank/bankofjordan *Jordan/
//    *JordanAccount/*JordanAcct/*Jordanian/
//    *JordanianAccount/*BankJordanAccount kin
//    survived (blombank *Account held).
//    Plain bank keys and *Name anchored/stay.
{
  const banks = ['arabbank', 'housingbank', 'capitalbank'];
  const keys: string[] = [];
  for (const b of banks)
    for (const suf of ['Account', 'Acct', 'Number',
      'AcctNumber', 'AcctNo', 'BankAccount',
      'BankAcct', 'BankNumber', 'BankBankAccount',
      'BankBankBankAccount'])
      keys.push(b + suf);
  for (const b of [...banks, 'bankofjordan'])
    for (const suf of ['Jordan', 'JordanAccount',
      'JordanAcct', 'Jordanian', 'JordanianAccount',
      'BankJordanAccount'])
      keys.push(b + suf);
  const obj: any = { name: 'keep', accountName: 'keep',
    arabbank: 'keep', housingbank: 'keep',
    capitalbank: 'keep', bankofjordan: 'keep',
    sessionNumber: 'keep',
    arabbankName: 'keep', housingbankName: 'keep',
    capitalbankName: 'keep', bankofjordanName: 'keep' };
  keys.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of keys)
    assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.arabbankName, 'keep');
  assert.equal(out.housingbankName, 'keep');
  assert.equal(out.capitalbankName, 'keep');
  assert.equal(out.bankofjordanName, 'keep');
  assert.equal(out.accountName, 'keep');
  assert.equal(out.arabbank, 'keep');
  assert.equal(out.bankofjordan, 'keep');
  assert.equal(out.sessionNumber, 'keep');
  for (const k of ['blombankAccount', 'fransabankAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance abonnentennummer
//    joined/hyphenated and abonnentennummern
//    plural labels leaked whole (spaced
//    abonnentennummer and mitgliedsnummer held);
//    americaneaglekids/baby/women/men/girls/boys
//    and aeropostalekids/baby/women/men/girls/boys
//    leaked scheme-less (abercrombiekids/
//    hollisterkids held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} abonnentennummer`,
      `${a}abonnentennummer`, `${a}-abonnentennummer`,
      `${a} abonnentennummern`, `${a}abonnentennummern`,
      `${a}-abonnentennummern`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('spülmaschine abonnentennummer is required'),
    'spülmaschine abonnentennummer is required');
  for (const t of ['spülmaschine mitgliedsnummer',
    'kühlschrank kundennummer'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)), t);
  const hosts: string[] = [];
  for (const p of ['americaneagle', 'aeropostale'])
    for (const s of ['kids', 'baby', 'women', 'men', 'girls', 'boys'])
      hosts.push(`${p}${s}.com/abdo`);
  hosts.push('abercrombiekids.com/abdo',
    'hollisterkids.com/abdo', 'athletakids.com/abdo');
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope واحد/
//    واحدة وستين/وستون يوما, واحد وستين,
//    sixty one days, einundsechzig Tage undefined
//    (ستين يوما / sixty days held).
{
  const full = ['واحد وستين يوما', 'واحد وستون يوما',
    'واحدة وستين يوما', 'واحدة وستون يوما',
    'واحد وستين', 'واحدة وستين',
    'sixty one days', 'sixty-one days',
    'einundsechzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('ستين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('sixty days'), 'full_day');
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
//    الفعاليات/المبادرات التعليمية never matched
//    (مصاريف البرامج/الأنشطة التعليمية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    for (const n of ['الفعاليات', 'المبادرات'])
      cases.push(`${p} ${n} التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف البرامج التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الأنشطة التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الورشات التعليمية'));
}

// 6) CSV: Kayah Li digits U+A900–A909 (next digit
//    script after Saurashtra) hid a leading formula
//    starter. ICS: Sinhala unassigned codepoints
//    (U+0D80, U+0D84, U+0D97–0D99, U+0DB2, U+0DBC,
//    U+0DBE–0DBF, U+0DC7–0DC9, U+0DCB–0DCE,
//    U+0DD5, U+0DD7, U+0DE0–0DE5, U+0DF0–0DF1,
//    U+0DF5–0DFF — skipped between the Malayalam
//    and Thai sweeps) survived as blank spoofing
//    (assigned U+0D81/U+0D85/U+0D9A/U+0DCA/U+0DD6/
//    U+0DE6/U+0DF2 stay).
{
  for (let cp = 0xA900; cp <= 0xA909; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0x0D80, 0x0D84, 0x0D97, 0x0D98,
    0x0D99, 0x0DB2, 0x0DBC, 0x0DBE, 0x0DBF, 0x0DC7,
    0x0DC8, 0x0DC9, 0x0DCB, 0x0DCC, 0x0DCD, 0x0DCE,
    0x0DD5, 0x0DD7, 0x0DE0, 0x0DE5, 0x0DF0, 0x0DF1,
    0x0DF5, 0x0DFF, 0xE01F1])
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  for (const cp of [0x0D81, 0x0D85, 0x0D9A, 0x0DCA,
    0x0DD6, 0x0DE6, 0x0DF2, 0x33479]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: fresh/ripe/sweet/red/green/
//    black/seedless grapes; fresh/ripe/sliced/
//    half/seedless watermelon, watermelon slices/
//    slice, fresh watermelons typed plain read as
//    wrong password (🍇 grapes, 🍉 watermelon,
//    🥝 kiwi, 🍓 strawberry held).
{
  const words: Array<[string, string]> = [
    ['🍇', 'fresh grapes'], ['🍇', 'ripe grapes'],
    ['🍇', 'sweet grapes'], ['🍇', 'red grapes'],
    ['🍇', 'green grapes'], ['🍇', 'black grapes'],
    ['🍇', 'seedless grapes'],
    ['🍉', 'fresh watermelon'], ['🍉', 'ripe watermelon'],
    ['🍉', 'sliced watermelon'], ['🍉', 'half watermelon'],
    ['🍉', 'seedless watermelon'],
    ['🍉', 'watermelon slices'], ['🍉', 'watermelon slice'],
    ['🍉', 'fresh watermelons'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🍇', 'grapes'],
    ['🍉', 'watermelon'],
    ['🥝', 'kiwi'],
    ['🍓', 'strawberry']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت حلول الدهماء, عند/مع حلول دهماء, في حلول
//    الدهماء, في/عند/وقت الدهماء, bare الدهماء/
//    دهماء and the same الغتمة/غتمة kin fell back
//    to "now" (PM-ish, like عند حلول السحم).
//    Neighbors held. Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const [def, bare] of [['الدهماء', 'دهماء'], ['الغتمة', 'غتمة']])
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
  for (const s of ['عند حلول الدهماء', 'مع حلول الدهماء',
    'عند حلول الغتمة', 'مع حلول الغتمة',
    'عند حلول السحم', 'عند حلول الظلماء'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول الدهماء', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 غتمة', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round111SettingsMcp20261221: all checks passed');
