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

/** Review23 ROUND118 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round118SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: viewer/viewers/
//    listener/listeners permanently deleted/removed/
//    erased/wiped restored live (follower/friends
//    permanently deleted held); extended-term/
//    extended term patengrossvater/taufgrossvater
//    leave, إجازة زوج حفيدة×11/زوجة حفيد×11
//    العم/العمة/الخال/الخالة طويلة restored active
//    (extended-term patengrossmutter leave,
//    إجازة زوج حفيدة×10 العم طويلة held). Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['viewer', 'viewers',
    'listener', 'listeners'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const leave: string[] = [];
  for (const k of ['patengrossvater', 'taufgrossvater'])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  for (const g of ['زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة',
    'زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد'])
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['follower permanently deleted',
    'friends permanently deleted',
    'extended-term patengrossmutter leave',
    'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة'])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'viewer permanently deleted' },
      { id: 's2', name: 'B', status: 'listeners permanently wiped' },
      { id: 's3', name: 'C', status: 'extended-term patengrossvater leave' },
      { id: 's4', name: 'D', status: 'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: Moroccan attijari/bmce/cih and Tunisian
//    stb/biat/amenbank *Account/*Acct/*Number/
//    *AcctNumber/*AcctNo/*BankAccount/*BankAcct/
//    *BankNumber/*BankBankAccount/
//    *BankBankBankAccount and attijari/bmce/cih/
//    bankofmorocco *Morocco/*MoroccoAccount/
//    *MoroccoAcct/*Moroccan/*MoroccanAccount/
//    *BankMoroccoAccount, stb/biat/amenbank/
//    bankoftunisia *Tunisia/*TunisiaAccount/
//    *TunisiaAcct/*Tunisian/*TunisianAccount/
//    *BankTunisiaAccount kin survived.
//    Plain bank keys/*Name stay.
{
  const groups: Array<[string[], string, string[]]> = [
    [['attijari', 'bmce', 'cih'], 'bankofmorocco',
      ['Morocco', 'MoroccoAccount', 'MoroccoAcct',
        'Moroccan', 'MoroccanAccount', 'BankMoroccoAccount']],
    [['stb', 'biat', 'amenbank'], 'bankoftunisia',
      ['Tunisia', 'TunisiaAccount', 'TunisiaAcct',
        'Tunisian', 'TunisianAccount', 'BankTunisiaAccount']],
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
  for (const k of ['alrajhiAccount', 'emiratesnbdAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance treuekartennummer
//    compound spaced/joined/hyphenated, treuekarte(n)
//    nummer spaced/hyphenated and treuekartennummern
//    plural labels leaked whole
//    (bonuskartennummer held);
//    reservedkids/baby/women/men/girls/boys
//    and sinsaykids/baby/women/men/girls/boys
//    leaked scheme-less (pullandbearkids held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} treuekartennummer`,
      `${a}treuekartennummer`, `${a}-treuekartennummer`,
      `${a} treuekartennummern`, `${a}treuekartennummern`,
      `${a}-treuekartennummern`,
      `${a} treuekarte nummer`,
      `${a} treuekarten nummer`,
      `${a}-treuekarten-nummer`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('kühlschrank treuekartennummer is required'),
    'kühlschrank treuekartennummer is required');
  assert.ok(!/1234/.test(
    redactLinks('kühlschrank bonuskartennummer: 1234')));
  const hosts: string[] = [];
  for (const p of ['reserved', 'sinsay'])
    for (const s of ['kids', 'baby', 'women', 'men', 'girls', 'boys'])
      hosts.push(`${p}${s}.com/abdo`);
  hosts.push('pullandbearkids.com/abdo',
    'stradivariuskids.com/abdo', 'mangokids.com/abdo');
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope ثمانية/
//    ثمان/تمانية/تمان/ثمانيه/تمانيه وستين/وستون يوما,
//    ثمانية/تمانية وستين, sixty eight days,
//    achtundsechzig Tage undefined
//    (سبعة وستين يوما / sixty seven held).
{
  const full = ['ثمانية وستين يوما', 'ثمانية وستون يوما',
    'ثمان وستين يوما', 'ثمان وستون يوما',
    'تمانية وستين يوما', 'تمانية وستون يوما',
    'تمان وستين يوما', 'تمان وستون يوما',
    'ثمانيه وستين يوما', 'ثمانيه وستون يوما',
    'تمانيه وستين يوما', 'تمانيه وستون يوما',
    'ثمانية وستين', 'تمانية وستين',
    'sixty eight days', 'sixty-eight days',
    'achtundsechzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('سبعة وستين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('sixty seven days'), 'full_day');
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
//    البطولات/المناهج التعليمية never matched
//    (مصاريف الامتحانات/الاختبارات التعليمية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    for (const n of ['البطولات', 'المناهج'])
      cases.push(`${p} ${n} التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الامتحانات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الاختبارات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الجلسات التعليمية'));
}

// 6) CSV: Brahmi digits U+11066–1106F
//    (next digit family after Osmanya) hid a
//    leading formula starter; next CSV digit family
//    is Sora Sompeng U+110F0–110F9. ICS probe:
//    Buginese gaps U+1A1C–1A1D (next BMP Cn family
//    after New Tai Lue) already stripped (assigned
//    U+1A1B/U+1A1E/U+1A1F and New Tai Lue-gap
//    U+19AC stay/stripped); next ICS family is
//    Tai Tham Cn gaps (U+1A5F, U+1A7D–1A7E,
//    U+1A8A–1A8F, U+1A9A–1A9F, U+1AAE–1AAF).
{
  for (let cp = 0x11066; cp <= 0x1106F; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (let cp = 0x1A1C; cp <= 0x1A1D; cp++)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0x19AC)}b`), 'ab');
  for (const cp of [0x1A1B, 0x1A1E, 0x1A1F, 0x19AB, 0x19B0]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: fresh/ripe/sliced/half/sweet
//    coconut, coconut slices/slice, fresh coconuts;
//    fresh/ripe/sliced/half/sweet avocado, avocado
//    slices/slice, fresh avocados typed plain read
//    as wrong password (🥥 coconut, 🥑 avocado,
//    🫐 blueberries, 🍋‍🟩 lime held).
{
  const words: Array<[string, string]> = [
    ['🥥', 'fresh coconut'], ['🥥', 'ripe coconut'],
    ['🥥', 'sliced coconut'], ['🥥', 'half coconut'],
    ['🥥', 'sweet coconut'],
    ['🥥', 'coconut slices'], ['🥥', 'coconut slice'],
    ['🥥', 'fresh coconuts'],
    ['🥑', 'fresh avocado'], ['🥑', 'ripe avocado'],
    ['🥑', 'sliced avocado'], ['🥑', 'half avocado'],
    ['🥑', 'sweet avocado'],
    ['🥑', 'avocado slices'], ['🥑', 'avocado slice'],
    ['🥑', 'fresh avocados'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🥥', 'coconut'],
    ['🥑', 'avocado'],
    ['🫐', 'blueberries'],
    ['🍋‍🟩', 'lime']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت حلول الأظلم, عند/مع حلول أظلم, في حلول
//    الأظلم, في/عند/وقت الأظلم, bare الأظلم/أظلم
//    and the same الأسحم/أسحم kin fell back to
//    "now" (PM-ish, like عند حلول الأدعج).
//    Neighbors held. Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const [def, bare] of [['الأظلم', 'أظلم'], ['الأسحم', 'أسحم']])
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
  for (const s of ['عند حلول الأظلم', 'مع حلول الأظلم',
    'عند حلول الأسحم', 'مع حلول الأسحم',
    'عند حلول الأدعج', 'عند حلول الأغبس'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول الأظلم', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 أسحم', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round118SettingsMcp20261221: all checks passed');
