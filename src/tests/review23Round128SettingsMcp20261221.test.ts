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

/** Review23 ROUND128 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round128SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: pilot/pilots/
//    captain/captains permanently deleted/
//    removed/erased/wiped restored live (conductor/
//    operators held); extended-term/extended term
//    patenurururgrossmutter/taufurururgrossmutter leave,
//    إجازة زوج حفيدة×21/زوجة حفيد×21 العم/العمة/
//    الخال/الخالة طويلة restored active
//    (extended-term patenurururgrossvater leave,
//    إجازة زوج حفيدة×20 العم طويلة held).
//    Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['pilot', 'pilots',
    'captain', 'captains'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const leave: string[] = [];
  for (const k of ['patenurururgrossmutter', 'taufurururgrossmutter'])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  const g21 = [
    `زوج ${Array(21).fill('حفيدة').join(' ')}`,
    `زوجة ${Array(21).fill('حفيد').join(' ')}`,
  ];
  for (const g of g21)
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['conductor permanently deleted',
    'operators permanently deleted',
    'extended-term patenurururgrossvater leave',
    `إجازة زوج ${Array(20).fill('حفيدة').join(' ')} العم طويلة`])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'pilot permanently deleted' },
      { id: 's2', name: 'B', status: 'captains permanently wiped' },
      { id: 's3', name: 'C', status: 'extended-term patenurururgrossmutter leave' },
      { id: 's4', name: 'D', status: `إجازة ${g21[1]} الخالة طويلة` },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: Mozambican bim/bci/mozabanco
//    and Malagasy bni/boamadagascar/bmoi
//    *Account/*Acct/*Number/*AcctNumber/*AcctNo/
//    *BankAccount/*BankAcct/*BankNumber/
//    *BankBankAccount/*BankBankBankAccount and
//    bim/bci/mozabanco/bankofmozambique
//    *Mozambique/*MozambiqueAccount/*MozambiqueAcct/
//    *Mozambican/*MozambicanAccount/
//    *BankMozambiqueAccount, bni/boamadagascar/bmoi/
//    bankofmadagascar *Madagascar/*MadagascarAccount/
//    *MadagascarAcct/*Malagasy/*MalagasyAccount/
//    *BankMadagascarAccount kin survived.
//    Plain bank keys/*Name stay.
{
  const groups: Array<[string[], string, string[]]> = [
    [['bim', 'bci', 'mozabanco'], 'bankofmozambique',
      ['Mozambique', 'MozambiqueAccount', 'MozambiqueAcct',
        'Mozambican', 'MozambicanAccount', 'BankMozambiqueAccount']],
    [['bni', 'boamadagascar', 'bmoi'], 'bankofmadagascar',
      ['Madagascar', 'MadagascarAccount', 'MadagascarAcct',
        'Malagasy', 'MalagasyAccount', 'BankMadagascarAccount']],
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
  for (const k of ['zanacoAccount', 'nbmAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance gutscheinkartennummer
//    compound spaced/joined/hyphenated,
//    gutscheinkarte(n) nummer spaced/hyphenated and
//    gutscheinkartennummern plural labels leaked whole
//    (stempelkartennummer held);
//    vakkokids/baby/women/men/girls/boys and
//    beymenkids/baby/women/men/girls/boys leaked
//    scheme-less (adlkids held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} gutscheinkartennummer`,
      `${a}gutscheinkartennummer`, `${a}-gutscheinkartennummer`,
      `${a} gutscheinkartennummern`, `${a}gutscheinkartennummern`,
      `${a}-gutscheinkartennummern`,
      `${a} gutscheinkarte nummer`,
      `${a} gutscheinkarten nummer`,
      `${a}-gutscheinkarten-nummer`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('kühlschrank gutscheinkartennummer is required'),
    'kühlschrank gutscheinkartennummer is required');
  assert.ok(!/1234/.test(
    redactLinks('kühlschrank stempelkartennummer: 1234')));
  const hosts: string[] = [];
  for (const p of ['vakko', 'beymen'])
    for (const s of ['kids', 'baby', 'women', 'men', 'girls', 'boys'])
      hosts.push(`${p}${s}.com/abdo`);
  hosts.push('adlkids.com/abdo',
    'perspectivekids.com/abdo', 'ipekyolkids.com/abdo');
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope ثمانية/
//    ثماني/تمانية/تماني وسبعين/وسبعون يوما,
//    ثمانية/تمانية وسبعين,
//    seventy eight days, achtundsiebzig Tage undefined
//    (سبعة وسبعين يوما / seventy seven held).
{
  const full = ['ثمانية وسبعين يوما', 'ثمانية وسبعون يوما',
    'ثماني وسبعين يوما', 'ثماني وسبعون يوما',
    'تمانية وسبعين يوما', 'تمانية وسبعون يوما',
    'تماني وسبعين يوما', 'تماني وسبعون يوما',
    'ثمانية وسبعين', 'تمانية وسبعين',
    'seventy eight days', 'seventy-eight days',
    'achtundsiebzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('سبعة وسبعين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('seventy seven days'), 'full_day');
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
//    المراكز/المكتبات التعليمية never matched
//    (مصاريف الروضات/الأقسام التعليمية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    for (const n of ['المراكز', 'المكتبات'])
      cases.push(`${p} ${n} التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الروضات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الأقسام التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الامتحانات التعليمية'));
}

// 6) CSV: Warang Citi digits U+118E0–118E9
//    (next digit family after Ahom) hid a
//    leading formula starter; next CSV digit family
//    is Dives Akuru U+11950–11959. ICS: Common
//    Indic gaps U+A83A–A83F (scan-verified Cn;
//    assigned U+A839/U+A840 stay,
//    U+A82D already stripped) survived as blank
//    spoofing; next surviving ICS family is
//    Phags-pa gaps U+A878–A87F.
{
  for (let cp = 0x118E0; cp <= 0x118E9; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (let cp = 0xA83A; cp <= 0xA83F; cp++)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0xA82D)}b`), 'ab');
  for (const cp of [0xA839, 0xA840]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ripe/half coconut;
//    ripe/half avocado typed plain read as
//    wrong password (🥥 coconut, 🥑 avocado,
//    🌰 ripe chestnut held).
{
  const words: Array<[string, string]> = [
    ['🥥', 'ripe coconut'], ['🥥', 'half coconut'],
    ['🥑', 'ripe avocado'], ['🥑', 'half avocado'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🥥', 'coconut'],
    ['🥑', 'avocado'],
    ['🌰', 'ripe chestnut']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت حلول الأدهس, عند/مع حلول دهس, في حلول
//    الأدهس, في/عند/وقت الأدهس, bare الأدهس/دهس
//    and the same الأدكن/دكن kin fell back to
//    "now" (PM-ish, like عند حلول الأدكن).
//    Neighbors held. Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const [def, bare] of [['الأدهس', 'دهس'], ['الأدكن', 'دكن']])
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
  for (const s of ['عند حلول الأدهس', 'مع حلول الأدهس',
    'عند حلول الأدكن', 'مع حلول الأدكن',
    'عند حلول الأكدر', 'عند حلول الأدمس'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول الأدهس', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 دكن', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round128SettingsMcp20261221: all checks passed');
