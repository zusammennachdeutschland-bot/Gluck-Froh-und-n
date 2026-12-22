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

/** Review23 ROUND119 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round119SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: reader/readers/
//    spectator/spectators permanently deleted/
//    removed/erased/wiped restored live (viewer/
//    listeners held); extended-term/extended term
//    patengrosseltern/taufgrosseltern leave,
//    إجازة زوج حفيدة×12/زوجة حفيد×12 العم/العمة/
//    الخال/الخالة طويلة restored active
//    (extended-term patengrossvater leave,
//    إجازة زوج حفيدة×11 العم طويلة held).
//    Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['reader', 'readers',
    'spectator', 'spectators'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const leave: string[] = [];
  for (const k of ['patengrosseltern', 'taufgrosseltern'])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  for (const g of ['زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة',
    'زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد'])
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['viewer permanently deleted',
    'listeners permanently deleted',
    'extended-term patengrossvater leave',
    'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة'])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'reader permanently deleted' },
      { id: 's2', name: 'B', status: 'spectators permanently wiped' },
      { id: 's3', name: 'C', status: 'extended-term patengrosseltern leave' },
      { id: 's4', name: 'D', status: 'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: Algerian bna/bea/cpa and Libyan
//    jumhouria/wahda/sahara *Account/*Acct/*Number/
//    *AcctNumber/*AcctNo/*BankAccount/*BankAcct/
//    *BankNumber/*BankBankAccount/
//    *BankBankBankAccount and bna/bea/cpa/
//    bankofalgeria *Algeria/*AlgeriaAccount/
//    *AlgeriaAcct/*Algerian/*AlgerianAccount/
//    *BankAlgeriaAccount, jumhouria/wahda/sahara/
//    bankoflibya *Libya/*LibyaAccount/*LibyaAcct/
//    *Libyan/*LibyanAccount/*BankLibyaAccount kin
//    survived. Plain bank keys/*Name stay.
{
  const groups: Array<[string[], string, string[]]> = [
    [['bna', 'bea', 'cpa'], 'bankofalgeria',
      ['Algeria', 'AlgeriaAccount', 'AlgeriaAcct',
        'Algerian', 'AlgerianAccount', 'BankAlgeriaAccount']],
    [['jumhouria', 'wahda', 'sahara'], 'bankoflibya',
      ['Libya', 'LibyaAccount', 'LibyaAcct',
        'Libyan', 'LibyanAccount', 'BankLibyaAccount']],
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
  for (const k of ['attijariAccount', 'stbAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance sammelkartennummer
//    compound spaced/joined/hyphenated,
//    sammelkarte(n) nummer spaced/hyphenated and
//    sammelkartennummern plural labels leaked whole
//    (treuekartennummer held);
//    croppkids/baby/women/men/girls/boys and
//    housekids/baby/women/men/girls/boys leaked
//    scheme-less (reservedkids held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} sammelkartennummer`,
      `${a}sammelkartennummer`, `${a}-sammelkartennummer`,
      `${a} sammelkartennummern`, `${a}sammelkartennummern`,
      `${a}-sammelkartennummern`,
      `${a} sammelkarte nummer`,
      `${a} sammelkarten nummer`,
      `${a}-sammelkarten-nummer`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('kühlschrank sammelkartennummer is required'),
    'kühlschrank sammelkartennummer is required');
  assert.ok(!/1234/.test(
    redactLinks('kühlschrank treuekartennummer: 1234')));
  const hosts: string[] = [];
  for (const p of ['cropp', 'house'])
    for (const s of ['kids', 'baby', 'women', 'men', 'girls', 'boys'])
      hosts.push(`${p}${s}.com/abdo`);
  hosts.push('reservedkids.com/abdo',
    'sinsaykids.com/abdo', 'pullandbearkids.com/abdo');
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope تسعة/
//    تسع/تسعه وستين/وستون يوما, تسعة وستين,
//    sixty nine days, neunundsechzig Tage undefined
//    (ثمانية وستين يوما / sixty eight held).
{
  const full = ['تسعة وستين يوما', 'تسعة وستون يوما',
    'تسع وستين يوما', 'تسع وستون يوما',
    'تسعه وستين يوما', 'تسعه وستون يوما',
    'تسعة وستين',
    'sixty nine days', 'sixty-nine days',
    'neunundsechzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('ثمانية وستين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('sixty eight days'), 'full_day');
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
//    الكتب/الأدوات التعليمية never matched
//    (مصاريف البطولات/المناهج التعليمية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    for (const n of ['الكتب', 'الأدوات'])
      cases.push(`${p} ${n} التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف البطولات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المناهج التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الامتحانات التعليمية'));
}

// 6) CSV: Sora Sompeng digits U+110F0–110F9
//    (next digit family after Brahmi) hid a leading
//    formula starter; next CSV digit family is
//    Chakma U+11136–1113F. ICS: Tai Tham
//    unassigned codepoints (U+1A5F, U+1A7D–1A7E,
//    U+1A8A–1A8F — next BMP Cn family after
//    Buginese) survived as blank spoofing
//    (assigned U+1A20/U+1A60/U+1A7C/U+1A7F/U+1A89/
//    U+1A90 and Buginese-gap U+1A1C stay/stripped);
//    next ICS family is remaining Tai Tham gaps
//    (U+1A9A–1A9F, U+1AAE–1AAF).
{
  for (let cp = 0x110F0; cp <= 0x110F9; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0x1A5F, 0x1A7D, 0x1A7E,
    0x1A8A, 0x1A8B, 0x1A8C, 0x1A8D, 0x1A8E, 0x1A8F])
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0x1A1C)}b`), 'ab');
  for (const cp of [0x1A20, 0x1A60, 0x1A7C, 0x1A7F, 0x1A89, 0x1A90]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: fresh/ripe/half/sweet olive,
//    olive slices/slice, fresh olives; ripe/half/
//    sweet tomato, fresh tomatoes typed plain read
//    as wrong password (🫒 olive, 🍅 tomato,
//    🥥 coconut, 🥑 avocado held).
{
  const words: Array<[string, string]> = [
    ['🫒', 'fresh olive'], ['🫒', 'ripe olive'],
    ['🫒', 'half olive'], ['🫒', 'sweet olive'],
    ['🫒', 'olive slices'], ['🫒', 'olive slice'],
    ['🫒', 'fresh olives'],
    ['🍅', 'ripe tomato'], ['🍅', 'half tomato'],
    ['🍅', 'sweet tomato'], ['🍅', 'fresh tomatoes'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🫒', 'olive'],
    ['🍅', 'tomato'],
    ['🥥', 'coconut'],
    ['🥑', 'avocado']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت حلول الأقتم, عند/مع حلول أقتم, في حلول
//    الأقتم, في/عند/وقت الأقتم, bare الأقتم/أقتم
//    and the same الأدكن/أدكن kin fell back to
//    "now" (PM-ish, like عند حلول الأظلم).
//    Neighbors held. Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const [def, bare] of [['الأقتم', 'أقتم'], ['الأدكن', 'أدكن']])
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
  for (const s of ['عند حلول الأقتم', 'مع حلول الأقتم',
    'عند حلول الأدكن', 'مع حلول الأدكن',
    'عند حلول الأظلم', 'عند حلول الأسحم'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول الأقتم', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 أدكن', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round119SettingsMcp20261221: all checks passed');
