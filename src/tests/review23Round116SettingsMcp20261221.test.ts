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

/** Review23 ROUND116 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round116SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: guest/guests/
//    subscriber/subscribers permanently deleted/
//    removed/erased/wiped restored live (participant/
//    attendees permanently deleted held); extended-
//    term/extended term taufoma/taufopa/patencousin/
//    patencousine/taufcousin/taufcousine leave,
//    إجازة زوج حفيدة×9/زوجة حفيد×9 العم/العمة/
//    الخال/الخالة طويلة restored active
//    (extended-term patenfamilie leave, إجازة زوج
//    حفيدة×8 العم طويلة held). Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['guest', 'guests',
    'subscriber', 'subscribers'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const leave: string[] = [];
  for (const k of ['taufoma', 'taufopa',
    'patencousin', 'patencousine',
    'taufcousin', 'taufcousine'])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  for (const g of ['زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة',
    'زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد'])
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['participant permanently deleted',
    'attendees permanently deleted',
    'extended-term patenfamilie leave',
    'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة'])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'guest permanently deleted' },
      { id: 's2', name: 'B', status: 'subscribers permanently wiped' },
      { id: 's3', name: 'C', status: 'extended-term taufoma leave' },
      { id: 's4', name: 'D', status: 'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: Omani bankmuscat/bankdhofar/
//    banknizwa and Bahraini bbk/nbb/ithmaar
//    *Account/*Acct/*Number/*AcctNumber/*AcctNo/
//    *BankAccount/*BankAcct/*BankNumber/
//    *BankBankAccount/*BankBankBankAccount and
//    bankmuscat/bankdhofar/banknizwa/bankofoman
//    *Oman/*OmanAccount/*OmanAcct/*Omani/
//    *OmaniAccount/*BankOmanAccount, bbk/nbb/
//    ithmaar/bankofbahrain *Bahrain/
//    *BahrainAccount/*BahrainAcct/*Bahraini/
//    *BahrainiAccount/*BankBahrainAccount kin
//    survived (alrayan *Account held).
//    Plain bank keys/*Name stay.
{
  const groups: Array<[string[], string, string[]]> = [
    [['bankmuscat', 'bankdhofar', 'banknizwa'], 'bankofoman',
      ['Oman', 'OmanAccount', 'OmanAcct',
        'Omani', 'OmaniAccount', 'BankOmanAccount']],
    [['bbk', 'nbb', 'ithmaar'], 'bankofbahrain',
      ['Bahrain', 'BahrainAccount', 'BahrainAcct',
        'Bahraini', 'BahrainiAccount', 'BankBahrainAccount']],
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
  for (const k of ['alrayanAccount', 'alkhalijiAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance kundenkartennummer
//    compound spaced/joined/hyphenated, kundenkarte(n)
//    nummer spaced/hyphenated and kundenkartennummern plural labels leaked whole
//    (gastnummer and besuchernummer held);
//    mangokids/baby/women/men/girls/boys
//    and bershkakids/baby/women/men/girls/boys
//    leaked scheme-less (zarakids/uniqlokids held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} kundenkartennummer`,
      `${a}kundenkartennummer`, `${a}-kundenkartennummer`,
      `${a} kundenkartennummern`, `${a}kundenkartennummern`,
      `${a}-kundenkartennummern`,
      `${a} kundenkarte nummer`,
      `${a} kundenkarten nummer`,
      `${a}-kundenkarten-nummer`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('kühlschrank kundenkartennummer is required'),
    'kühlschrank kundenkartennummer is required');
  for (const t of ['kühlschrank gastnummer',
    'spülmaschine besuchernummer'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)), t);
  const hosts: string[] = [];
  for (const p of ['mango', 'bershka'])
    for (const s of ['kids', 'baby', 'women', 'men', 'girls', 'boys'])
      hosts.push(`${p}${s}.com/abdo`);
  hosts.push('zarakids.com/abdo',
    'uniqlokids.com/abdo', 'everlanekids.com/abdo');
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope ستة/
//    ست/سته وستين/وستون يوما,
//    ستة وستين, sixty six days,
//    sechsundsechzig Tage undefined
//    (خمسة وستين يوما / sixty five held).
{
  const full = ['ستة وستين يوما', 'ستة وستون يوما',
    'ست وستين يوما', 'ست وستون يوما',
    'سته وستين يوما', 'سته وستون يوما',
    'ستة وستين',
    'sixty six days', 'sixty-six days',
    'sechsundsechzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('خمسة وستين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('sixty five days'), 'full_day');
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
//    الجلسات/التدريبات التعليمية never matched
//    (مصاريف الرحلات/الحفلات التعليمية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    for (const n of ['الجلسات', 'التدريبات'])
      cases.push(`${p} ${n} التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الرحلات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الحفلات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف العروض التعليمية'));
}

// 6) CSV: Fullwidth digits U+FF10–FF19
//    (next digit family after Meetei Mayek) hid a
//    leading formula starter. ICS: Tai Le
//    unassigned codepoints (U+196E–196F,
//    U+1975–197F — next BMP Cn family after Limbu)
//    survived as blank spoofing (assigned U+196D/
//    U+1970/U+1974/U+1980 and Limbu-gap U+191F
//    stay/stripped).
{
  for (let cp = 0xFF10; cp <= 0xFF19; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0x196E, 0x196F])
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  for (let cp = 0x1975; cp <= 0x197F; cp++)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0x191F)}b`), 'ab');
  for (const cp of [0x196D, 0x1970, 0x1974, 0x1980, 0x33479]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: fresh/ripe/sweet/sliced/half
//    cherry, cherry slices/slice, fresh cherries;
//    fresh/ripe/sweet/sliced/half melon,
//    melon slices/slice, fresh melons
//    typed plain read as wrong password (🍒 cherry,
//    🍈 melon, 🍎 apple, 🍐 pear held).
{
  const words: Array<[string, string]> = [
    ['🍒', 'fresh cherry'], ['🍒', 'ripe cherry'],
    ['🍒', 'sweet cherry'], ['🍒', 'sliced cherry'],
    ['🍒', 'half cherry'],
    ['🍒', 'cherry slices'], ['🍒', 'cherry slice'],
    ['🍒', 'fresh cherries'],
    ['🍈', 'fresh melon'], ['🍈', 'ripe melon'],
    ['🍈', 'sweet melon'], ['🍈', 'sliced melon'],
    ['🍈', 'half melon'],
    ['🍈', 'melon slices'], ['🍈', 'melon slice'],
    ['🍈', 'fresh melons'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🍒', 'cherry'],
    ['🍈', 'melon'],
    ['🍎', 'apple'],
    ['🍐', 'pear']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت حلول الأدهم, عند/مع حلول أدهم, في حلول
//    الأدهم, في/عند/وقت الأدهم, bare الأدهم/أدهم
//    and the same الأحلك/أحلك kin fell back to
//    "now" (PM-ish, like عند حلول الداجي).
//    Neighbors held. Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const [def, bare] of [['الأدهم', 'أدهم'], ['الأحلك', 'أحلك']])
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
  for (const s of ['عند حلول الأدهم', 'مع حلول الأدهم',
    'عند حلول الأحلك', 'مع حلول الأحلك',
    'عند حلول الداجي', 'عند حلول الأدجن'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول الأدهم', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 أحلك', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round116SettingsMcp20261221: all checks passed');
