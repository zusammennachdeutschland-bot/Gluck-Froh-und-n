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

/** Review23 ROUND120 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round120SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: observer/observers/
//    onlooker/onlookers permanently deleted/
//    removed/erased/wiped restored live (reader/
//    spectators held); extended-term/extended term
//    patenurgrosseltern/taufurgrosseltern leave,
//    إجازة زوج حفيدة×13/زوجة حفيد×13 العم/العمة/
//    الخال/الخالة طويلة restored active
//    (extended-term patengrosseltern leave,
//    إجازة زوج حفيدة×12 العم طويلة held).
//    Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['observer', 'observers',
    'onlooker', 'onlookers'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const leave: string[] = [];
  for (const k of ['patenurgrosseltern', 'taufurgrosseltern'])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  for (const g of ['زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة',
    'زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد'])
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['reader permanently deleted',
    'spectators permanently deleted',
    'extended-term patengrosseltern leave',
    'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة'])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'observer permanently deleted' },
      { id: 's2', name: 'B', status: 'onlookers permanently wiped' },
      { id: 's3', name: 'C', status: 'extended-term patenurgrosseltern leave' },
      { id: 's4', name: 'D', status: 'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: Sudanese khartoum/omdurman/bluenile
//    and Yemeni tadhamon/cacbank/yemenbank
//    *Account/*Acct/*Number/*AcctNumber/*AcctNo/
//    *BankAccount/*BankAcct/*BankNumber/
//    *BankBankAccount/*BankBankBankAccount and
//    khartoum/omdurman/bluenile/bankofsudan *Sudan/
//    *SudanAccount/*SudanAcct/*Sudanese/
//    *SudaneseAccount/*BankSudanAccount,
//    tadhamon/cacbank/yemenbank/bankofyemen *Yemen/
//    *YemenAccount/*YemenAcct/*Yemeni/
//    *YemeniAccount/*BankYemenAccount kin
//    survived. Plain bank keys/*Name stay.
{
  const groups: Array<[string[], string, string[]]> = [
    [['khartoum', 'omdurman', 'bluenile'], 'bankofsudan',
      ['Sudan', 'SudanAccount', 'SudanAcct',
        'Sudanese', 'SudaneseAccount', 'BankSudanAccount']],
    [['tadhamon', 'cacbank', 'yemenbank'], 'bankofyemen',
      ['Yemen', 'YemenAccount', 'YemenAcct',
        'Yemeni', 'YemeniAccount', 'BankYemenAccount']],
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
  for (const k of ['bnaAccount', 'jumhouriaAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance punktekartennummer
//    compound spaced/joined/hyphenated,
//    punktekarte(n) nummer spaced/hyphenated and
//    punktekartennummern plural labels leaked whole
//    (sammelkartennummer held);
//    mohitokids/baby/women/men/girls/boys and
//    terranovakids/baby/women/men/girls/boys leaked
//    scheme-less (croppkids held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} punktekartennummer`,
      `${a}punktekartennummer`, `${a}-punktekartennummer`,
      `${a} punktekartennummern`, `${a}punktekartennummern`,
      `${a}-punktekartennummern`,
      `${a} punktekarte nummer`,
      `${a} punktekarten nummer`,
      `${a}-punktekarten-nummer`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('kühlschrank punktekartennummer is required'),
    'kühlschrank punktekartennummer is required');
  assert.ok(!/1234/.test(
    redactLinks('kühlschrank sammelkartennummer: 1234')));
  const hosts: string[] = [];
  for (const p of ['mohito', 'terranova'])
    for (const s of ['kids', 'baby', 'women', 'men', 'girls', 'boys'])
      hosts.push(`${p}${s}.com/abdo`);
  hosts.push('croppkids.com/abdo',
    'housekids.com/abdo', 'reservedkids.com/abdo');
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope سبعين/
//    سبعون يوما, سبعين, seventy days, siebzig Tage
//    undefined (تسعة وستين يوما / sixty nine held).
{
  const full = ['سبعين يوما', 'سبعون يوما',
    'سبعين',
    'seventy days', 'seventy-days',
    'siebzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('تسعة وستين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('sixty nine days'), 'full_day');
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
//    الوسائل/الموارد التعليمية never matched
//    (مصاريف الكتب/الأدوات التعليمية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    for (const n of ['الوسائل', 'الموارد'])
      cases.push(`${p} ${n} التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الكتب التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الأدوات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الامتحانات التعليمية'));
}

// 6) CSV: Chakma digits U+11136–1113F
//    (next digit family after Sora Sompeng) hid a
//    leading formula starter; next CSV digit family
//    is Sharada U+111D0–111D9. ICS: remaining
//    Tai Tham unassigned codepoints (U+1A9A–1A9F,
//    U+1AAE–1AAF) survived as blank spoofing
//    (assigned U+1A99/U+1AA0/U+1AAD and Tai Tham-gap
//    U+1A5F stay/stripped); next ICS family is
//    Combining Diacritical Marks Extended gap
//    U+1ACF–1AFF.
{
  for (let cp = 0x11136; cp <= 0x1113F; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0x1A9A, 0x1A9B, 0x1A9C, 0x1A9D,
    0x1A9E, 0x1A9F, 0x1AAE, 0x1AAF])
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0x1A5F)}b`), 'ab');
  for (const cp of [0x1A99, 0x1AA0, 0x1AAD]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ripe/half/sweet eggplant,
//    fresh eggplants; ripe/half potato, fresh
//    potatoes typed plain read as wrong password
//    (🍆 eggplant, 🥔 potato, 🫒 olive,
//    🍅 tomato held).
{
  const words: Array<[string, string]> = [
    ['🍆', 'ripe eggplant'], ['🍆', 'half eggplant'],
    ['🍆', 'sweet eggplant'], ['🍆', 'fresh eggplants'],
    ['🥔', 'ripe potato'], ['🥔', 'half potato'],
    ['🥔', 'fresh potatoes'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🍆', 'eggplant'],
    ['🥔', 'potato'],
    ['🫒', 'olive'],
    ['🍅', 'tomato']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت حلول الأفحم, عند/مع حلول أفحم, في حلول
//    الأفحم, في/عند/وقت الأفحم, bare الأفحم/أفحم
//    and the same الأسفع/أسفع kin fell back to
//    "now" (PM-ish, like عند حلول الأقتم).
//    Neighbors held. Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const [def, bare] of [['الأفحم', 'أفحم'], ['الأسفع', 'أسفع']])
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
  for (const s of ['عند حلول الأفحم', 'مع حلول الأفحم',
    'عند حلول الأسفع', 'مع حلول الأسفع',
    'عند حلول الأقتم', 'عند حلول الأدكن'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول الأفحم', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 أسفع', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round120SettingsMcp20261221: all checks passed');
