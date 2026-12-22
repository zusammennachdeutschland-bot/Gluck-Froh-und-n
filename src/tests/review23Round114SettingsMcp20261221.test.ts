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

/** Review23 ROUND114 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round114SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: member/members/visitor/
//    visitors permanently deleted/removed/erased/
//    wiped restored live (account/users permanently
//    deleted held); extended-term/extended term
//    patenbruder/patenschwester/patenschwestern/
//    taufbruder/taufschwester/taufschwestern leave,
//    إجازة زوج حفيدة×7/زوجة حفيد×7 العم/العمة/
//    الخال/الخالة طويلة restored active
//    (extended-term patenonkel leave, إجازة زوج
//    حفيدة×6 العم طويلة held). Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['member', 'members', 'visitor', 'visitors'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const leave: string[] = [];
  for (const k of ['patenbruder', 'patenschwester',
    'patenschwestern', 'taufbruder', 'taufschwester',
    'taufschwestern'])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  for (const g of ['زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة',
    'زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد'])
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['account permanently deleted',
    'users permanently deleted',
    'extended-term patenonkel leave',
    'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة'])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'member permanently deleted' },
      { id: 's2', name: 'B', status: 'visitors permanently wiped' },
      { id: 's3', name: 'C', status: 'extended-term taufschwester leave' },
      { id: 's4', name: 'D', status: 'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: Kuwaiti burgan/warba/boubyan
//    *Account/*Acct/*Number/*AcctNumber/*AcctNo/
//    *BankAccount/*BankAcct/*BankNumber/
//    *BankBankAccount/*BankBankBankAccount and
//    burgan/warba/boubyan/bankofkuwait *Kuwait/
//    *KuwaitAccount/*KuwaitAcct/*Kuwaiti/
//    *KuwaitiAccount/*BankKuwaitAccount kin
//    survived (commercialbank *Account held).
//    Plain bank keys/*Name stay.
{
  const banks = ['burgan', 'warba', 'boubyan'];
  const keys: string[] = [];
  for (const b of banks)
    for (const suf of ['Account', 'Acct', 'Number',
      'AcctNumber', 'AcctNo', 'BankAccount',
      'BankAcct', 'BankNumber', 'BankBankAccount',
      'BankBankBankAccount'])
      keys.push(b + suf);
  for (const b of [...banks, 'bankofkuwait'])
    for (const suf of ['Kuwait', 'KuwaitAccount',
      'KuwaitAcct', 'Kuwaiti', 'KuwaitiAccount',
      'BankKuwaitAccount'])
      keys.push(b + suf);
  const obj: any = { name: 'keep', accountName: 'keep',
    burgan: 'keep', warba: 'keep',
    boubyan: 'keep', bankofkuwait: 'keep',
    sessionNumber: 'keep',
    burganName: 'keep', warbaName: 'keep',
    boubyanName: 'keep', bankofkuwaitName: 'keep' };
  keys.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of keys)
    assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.burganName, 'keep');
  assert.equal(out.warbaName, 'keep');
  assert.equal(out.boubyanName, 'keep');
  assert.equal(out.bankofkuwaitName, 'keep');
  assert.equal(out.accountName, 'keep');
  assert.equal(out.burgan, 'keep');
  assert.equal(out.bankofkuwait, 'keep');
  assert.equal(out.sessionNumber, 'keep');
  for (const k of ['commercialbankAccount', 'rafidainAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance besuchernummer
//    spaced/joined/hyphenated and besuchernummern
//    plural labels leaked whole (teilnehmernummer
//    and lesernummer held);
//    everlanekids/baby/women/men/girls/boys
//    and reformationkids/baby/women/men/girls/boys
//    leaked scheme-less (freepeoplekids/
//    madewellkids held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} besuchernummer`,
      `${a}besuchernummer`, `${a}-besuchernummer`,
      `${a} besuchernummern`, `${a}besuchernummern`,
      `${a}-besuchernummern`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('spülmaschine besuchernummer is required'),
    'spülmaschine besuchernummer is required');
  for (const t of ['spülmaschine teilnehmernummer',
    'kühlschrank lesernummer'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)), t);
  const hosts: string[] = [];
  for (const p of ['everlane', 'reformation'])
    for (const s of ['kids', 'baby', 'women', 'men', 'girls', 'boys'])
      hosts.push(`${p}${s}.com/abdo`);
  hosts.push('freepeoplekids.com/abdo',
    'madewellkids.com/abdo', 'urbanoutfitterskids.com/abdo');
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope أربعة/
//    اربعة/أربع/اربع وستين/وستون يوما,
//    أربعة وستين, sixty four days,
//    vierundsechzig Tage undefined
//    (تلاتة وستين يوما / sixty three held).
{
  const full = ['أربعة وستين يوما', 'أربعة وستون يوما',
    'اربعة وستين يوما', 'اربعة وستون يوما',
    'أربع وستين يوما', 'أربع وستون يوما',
    'اربع وستين يوما', 'اربع وستون يوما',
    'أربعة وستين',
    'sixty four days', 'sixty-four days',
    'vierundsechzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('تلاتة وستين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('sixty three days'), 'full_day');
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
//    العروض/الزيارات التعليمية never matched
//    (مصاريف المعارض/المؤتمرات التعليمية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    for (const n of ['العروض', 'الزيارات'])
      cases.push(`${p} ${n} التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المعارض التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المؤتمرات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المهرجانات التعليمية'));
}

// 6) CSV: Cham digits U+AA50–AA59
//    (next digit script after Myanmar Tai Laing) hid a
//    leading formula starter. ICS: Mongolian
//    unassigned codepoints (U+181A–181F,
//    U+1879–187F, U+18AB–18AF, U+18F6–18FF — next
//    BMP Cn family after Khmer) survived as blank
//    spoofing (assigned U+1819/U+1820/U+1878/
//    U+1880/U+18AA/U+18B0/U+18F5 and
//    Khmer-gap U+17DE stay/stripped).
{
  for (let cp = 0xAA50; cp <= 0xAA59; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (let cp = 0x181A; cp <= 0x181F; cp++)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  for (let cp = 0x1879; cp <= 0x187F; cp++)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  for (let cp = 0x18AB; cp <= 0x18AF; cp++)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  for (let cp = 0x18F6; cp <= 0x18FF; cp++)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0x17DE)}b`), 'ab');
  for (const cp of [0x1819, 0x1820, 0x1878, 0x1880, 0x18AA, 0x18B0, 0x18F5, 0x33479]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: fresh/ripe/sliced/half/sweet
//    mango, mango slices/slice/chunks/chunk,
//    fresh mangoes; fresh/ripe/sliced/half/sweet
//    peach, peach slices/slice, fresh peaches
//    typed plain read as wrong password (🥭 mango,
//    🍑 peach, 🍌 banana, 🍍 pineapple held).
{
  const words: Array<[string, string]> = [
    ['🥭', 'fresh mango'], ['🥭', 'ripe mango'],
    ['🥭', 'sliced mango'], ['🥭', 'half mango'],
    ['🥭', 'sweet mango'],
    ['🥭', 'mango slices'], ['🥭', 'mango slice'],
    ['🥭', 'mango chunks'], ['🥭', 'mango chunk'],
    ['🥭', 'fresh mangoes'],
    ['🍑', 'fresh peach'], ['🍑', 'ripe peach'],
    ['🍑', 'sliced peach'], ['🍑', 'half peach'],
    ['🍑', 'sweet peach'],
    ['🍑', 'peach slices'], ['🍑', 'peach slice'],
    ['🍑', 'fresh peaches'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🥭', 'mango'],
    ['🍑', 'peach'],
    ['🍌', 'banana'],
    ['🍍', 'pineapple']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت حلول المعتم, عند/مع حلول معتم, في حلول
//    المعتم, في/عند/وقت المعتم, bare المعتم/معتم
//    and the same المظلم/مظلم kin fell back to
//    "now" (PM-ish, like عند حلول الغاسق).
//    Neighbors held. Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const [def, bare] of [['المعتم', 'معتم'], ['المظلم', 'مظلم']])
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
  for (const s of ['عند حلول المعتم', 'مع حلول المعتم',
    'عند حلول المظلم', 'مع حلول المظلم',
    'عند حلول الغاسق', 'عند حلول المدلهم'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول المعتم', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 مظلم', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round114SettingsMcp20261221: all checks passed');
