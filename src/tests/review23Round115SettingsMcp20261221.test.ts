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

/** Review23 ROUND115 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round115SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: participant/participants/
//    attendee/attendees permanently deleted/removed/
//    erased/wiped restored live (member/visitors
//    permanently deleted held); extended-term/
//    extended term patenfamilie/tauffamilie/
//    taufmutter/taufvater/patenoma/patenopa leave,
//    إجازة زوج حفيدة×8/زوجة حفيد×8 العم/العمة/
//    الخال/الخالة طويلة restored active
//    (extended-term patenbruder leave, إجازة زوج
//    حفيدة×7 العم طويلة held). Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['participant', 'participants',
    'attendee', 'attendees'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const leave: string[] = [];
  for (const k of ['patenfamilie', 'tauffamilie',
    'taufmutter', 'taufvater', 'patenoma', 'patenopa'])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  for (const g of ['زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة',
    'زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد'])
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['member permanently deleted',
    'visitors permanently deleted',
    'extended-term patenbruder leave',
    'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة'])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'participant permanently deleted' },
      { id: 's2', name: 'B', status: 'attendees permanently wiped' },
      { id: 's3', name: 'C', status: 'extended-term taufmutter leave' },
      { id: 's4', name: 'D', status: 'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: Qatari alrayan/alkhaliji/qib
//    *Account/*Acct/*Number/*AcctNumber/*AcctNo/
//    *BankAccount/*BankAcct/*BankNumber/
//    *BankBankAccount/*BankBankBankAccount and
//    alrayan/alkhaliji/qib/bankofqatar *Qatar/
//    *QatarAccount/*QatarAcct/*Qatari/
//    *QatariAccount/*BankQatarAccount kin
//    survived (burgan *Account held).
//    Plain bank keys/*Name stay.
{
  const banks = ['alrayan', 'alkhaliji', 'qib'];
  const keys: string[] = [];
  for (const b of banks)
    for (const suf of ['Account', 'Acct', 'Number',
      'AcctNumber', 'AcctNo', 'BankAccount',
      'BankAcct', 'BankNumber', 'BankBankAccount',
      'BankBankBankAccount'])
      keys.push(b + suf);
  for (const b of [...banks, 'bankofqatar'])
    for (const suf of ['Qatar', 'QatarAccount',
      'QatarAcct', 'Qatari', 'QatariAccount',
      'BankQatarAccount'])
      keys.push(b + suf);
  const obj: any = { name: 'keep', accountName: 'keep',
    alrayan: 'keep', alkhaliji: 'keep',
    qib: 'keep', bankofqatar: 'keep',
    sessionNumber: 'keep',
    alrayanName: 'keep', alkhalijiName: 'keep',
    qibName: 'keep', bankofqatarName: 'keep' };
  keys.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of keys)
    assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.alrayanName, 'keep');
  assert.equal(out.alkhalijiName, 'keep');
  assert.equal(out.qibName, 'keep');
  assert.equal(out.bankofqatarName, 'keep');
  assert.equal(out.accountName, 'keep');
  assert.equal(out.alrayan, 'keep');
  assert.equal(out.bankofqatar, 'keep');
  assert.equal(out.sessionNumber, 'keep');
  for (const k of ['burganAccount', 'commercialbankAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance gastnummer
//    spaced/joined/hyphenated and gastnummern
//    plural labels leaked whole (besuchernummer
//    and teilnehmernummer held);
//    zarakids/baby/women/men/girls/boys
//    and uniqlokids/baby/women/men/girls/boys
//    leaked scheme-less (everlanekids/
//    reformationkids held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} gastnummer`,
      `${a}gastnummer`, `${a}-gastnummer`,
      `${a} gastnummern`, `${a}gastnummern`,
      `${a}-gastnummern`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('spülmaschine gastnummer is required'),
    'spülmaschine gastnummer is required');
  for (const t of ['spülmaschine besuchernummer',
    'kühlschrank teilnehmernummer'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)), t);
  const hosts: string[] = [];
  for (const p of ['zara', 'uniqlo'])
    for (const s of ['kids', 'baby', 'women', 'men', 'girls', 'boys'])
      hosts.push(`${p}${s}.com/abdo`);
  hosts.push('everlanekids.com/abdo',
    'reformationkids.com/abdo', 'freepeoplekids.com/abdo');
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope خمسة/
//    خمس/خمسه وستين/وستون يوما,
//    خمسة وستين, sixty five days,
//    fünfundsechzig Tage undefined
//    (أربعة وستين يوما / sixty four held).
{
  const full = ['خمسة وستين يوما', 'خمسة وستون يوما',
    'خمس وستين يوما', 'خمس وستون يوما',
    'خمسه وستين يوما', 'خمسه وستون يوما',
    'خمسة وستين',
    'sixty five days', 'sixty-five days',
    'fünfundsechzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('أربعة وستين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('sixty four days'), 'full_day');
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
//    الرحلات/الحفلات التعليمية never matched
//    (مصاريف العروض/الزيارات التعليمية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    for (const n of ['الرحلات', 'الحفلات'])
      cases.push(`${p} ${n} التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف العروض التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الزيارات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المعارض التعليمية'));
}

// 6) CSV: Meetei Mayek digits U+ABF0–ABF9
//    (next digit script after Cham) hid a
//    leading formula starter. ICS: Limbu
//    unassigned codepoints (U+191F, U+192C–192F,
//    U+193C–193F, U+1941–1943 — next BMP Cn
//    family after Mongolian) survived as blank
//    spoofing (assigned U+191E/U+1920/U+192B/
//    U+1930/U+193B/U+1940/U+1944/U+194F and
//    Mongolian-gap U+18FF stay/stripped).
{
  for (let cp = 0xABF0; cp <= 0xABF9; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0x191F)}b`), 'ab');
  for (let cp = 0x192C; cp <= 0x192F; cp++)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  for (let cp = 0x193C; cp <= 0x193F; cp++)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  for (let cp = 0x1941; cp <= 0x1943; cp++)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0x18FF)}b`), 'ab');
  for (const cp of [0x191E, 0x1920, 0x192B, 0x1930, 0x193B, 0x1940, 0x1944, 0x194F, 0x33479]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: fresh/ripe/sliced/half/sweet
//    apple, apple slices/slice, fresh apples;
//    fresh/ripe/sliced/half/sweet pear,
//    pear slices/slice, fresh pears
//    typed plain read as wrong password (🍎 apple,
//    🍐 pear, 🥭 mango, 🍑 peach held).
{
  const words: Array<[string, string]> = [
    ['🍎', 'fresh apple'], ['🍎', 'ripe apple'],
    ['🍎', 'sliced apple'], ['🍎', 'half apple'],
    ['🍎', 'sweet apple'],
    ['🍎', 'apple slices'], ['🍎', 'apple slice'],
    ['🍎', 'fresh apples'],
    ['🍐', 'fresh pear'], ['🍐', 'ripe pear'],
    ['🍐', 'sliced pear'], ['🍐', 'half pear'],
    ['🍐', 'sweet pear'],
    ['🍐', 'pear slices'], ['🍐', 'pear slice'],
    ['🍐', 'fresh pears'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🍎', 'apple'],
    ['🍐', 'pear'],
    ['🥭', 'mango'],
    ['🍑', 'peach']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت حلول الداجي, عند/مع حلول داجي, في حلول
//    الداجي, في/عند/وقت الداجي, bare الداجي/داجي
//    and the same الأدجن/أدجن kin fell back to
//    "now" (PM-ish, like عند حلول المعتم).
//    Neighbors held. Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const [def, bare] of [['الداجي', 'داجي'], ['الأدجن', 'أدجن']])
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
  for (const s of ['عند حلول الداجي', 'مع حلول الداجي',
    'عند حلول الأدجن', 'مع حلول الأدجن',
    'عند حلول المعتم', 'عند حلول المظلم'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول الداجي', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 أدجن', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round115SettingsMcp20261221: all checks passed');
