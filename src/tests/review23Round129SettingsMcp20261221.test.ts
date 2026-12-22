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

/** Review23 ROUND129 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round129SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: crew/crews/
//    sailor/sailors permanently deleted/
//    removed/erased/wiped restored live (pilot/
//    captains held); extended-term/extended term
//    patenururururgrosseltern/
//    taufururururgrosseltern leave,
//    إجازة زوج حفيدة×22/زوجة حفيد×22 العم/العمة/
//    الخال/الخالة طويلة restored active
//    (extended-term patenurururgrossmutter leave,
//    إجازة زوج حفيدة×21 العم طويلة held).
//    Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['crew', 'crews',
    'sailor', 'sailors'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const leave: string[] = [];
  for (const k of ['patenururururgrosseltern',
    'taufururururgrosseltern'])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  const g22 = [
    `زوج ${Array(22).fill('حفيدة').join(' ')}`,
    `زوجة ${Array(22).fill('حفيد').join(' ')}`,
  ];
  for (const g of g22)
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['pilot permanently deleted',
    'captains permanently deleted',
    'extended-term patenurururgrossmutter leave',
    `إجازة زوج ${Array(21).fill('حفيدة').join(' ')} العم طويلة`])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'crew permanently deleted' },
      { id: 's2', name: 'B', status: 'sailors permanently wiped' },
      { id: 's3', name: 'C', status: 'extended-term patenururururgrosseltern leave' },
      { id: 's4', name: 'D', status: `إجازة ${g22[1]} الخالة طويلة` },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: Mauritian mcb/sbm/maubank
//    and Seychellois nouvobanq/absaseychelles/
//    seychellescommercialbank
//    *Account/*Acct/*Number/*AcctNumber/*AcctNo/
//    *BankAccount/*BankAcct/*BankNumber/
//    *BankBankAccount/*BankBankBankAccount and
//    mcb/sbm/maubank/bankofmauritius
//    *Mauritius/*MauritiusAccount/*MauritiusAcct/
//    *Mauritian/*MauritianAccount/
//    *BankMauritiusAccount, nouvobanq/absaseychelles/
//    seychellescommercialbank/bankofseychelles
//    *Seychelles/*SeychellesAccount/
//    *SeychellesAcct/*Seychellois/*SeychelloisAccount/
//    *BankSeychellesAccount kin survived
//    (mcbAccount already stripped generically).
//    Plain bank keys/*Name stay.
{
  const groups: Array<[string[], string, string[]]> = [
    [['mcb', 'sbm', 'maubank'], 'bankofmauritius',
      ['Mauritius', 'MauritiusAccount', 'MauritiusAcct',
        'Mauritian', 'MauritianAccount', 'BankMauritiusAccount']],
    [['nouvobanq', 'absaseychelles',
      'seychellescommercialbank'], 'bankofseychelles',
      ['Seychelles', 'SeychellesAccount', 'SeychellesAcct',
        'Seychellois', 'SeychelloisAccount',
        'BankSeychellesAccount']],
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
  for (const k of ['bimAccount', 'bniAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance servicekartennummer
//    compound spaced/joined/hyphenated,
//    servicekarte(n) nummer spaced/hyphenated and
//    servicekartennummern plural labels leaked whole
//    (gutscheinkartennummer held);
//    derimodkids/baby/women/men/girls/boys and
//    flokids/baby/women/men/girls/boys leaked
//    scheme-less (vakkokids held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} servicekartennummer`,
      `${a}servicekartennummer`, `${a}-servicekartennummer`,
      `${a} servicekartennummern`, `${a}servicekartennummern`,
      `${a}-servicekartennummern`,
      `${a} servicekarte nummer`,
      `${a} servicekarten nummer`,
      `${a}-servicekarten-nummer`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('kühlschrank servicekartennummer is required'),
    'kühlschrank servicekartennummer is required');
  assert.ok(!/1234/.test(
    redactLinks('kühlschrank gutscheinkartennummer: 1234')));
  const hosts: string[] = [];
  for (const p of ['derimod', 'flo'])
    for (const s of ['kids', 'baby', 'women', 'men', 'girls', 'boys'])
      hosts.push(`${p}${s}.com/abdo`);
  hosts.push('vakkokids.com/abdo',
    'beymenkids.com/abdo', 'kotonkids.com/abdo');
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope تسعة/
//    تسع/تسعه وسبعين/وسبعون يوما,
//    تسعة وسبعين,
//    seventy nine days, neunundsiebzig Tage undefined
//    (ثمانية وسبعين يوما / seventy eight held).
{
  const full = ['تسعة وسبعين يوما', 'تسعة وسبعون يوما',
    'تسع وسبعين يوما', 'تسع وسبعون يوما',
    'تسعه وسبعين يوما', 'تسعه وسبعون يوما',
    'تسعة وسبعين',
    'seventy nine days', 'seventy-nine days',
    'neunundsiebzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('ثمانية وسبعين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('seventy eight days'), 'full_day');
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
//    النوادي/الملاعب التعليمية never matched
//    (مصاريف المراكز/المكتبات التعليمية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    for (const n of ['النوادي', 'الملاعب'])
      cases.push(`${p} ${n} التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المراكز التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المكتبات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الامتحانات التعليمية'));
}

// 6) CSV: Dives Akuru digits U+11950–11959
//    (next digit family after Warang Citi) hid a
//    leading formula starter; ICS: Phags-pa
//    gaps U+A878–A87F (scan-verified Cn;
//    assigned U+A877/U+A880 stay,
//    U+A83A already stripped) survived as blank
//    spoofing.
{
  for (let cp = 0x11950; cp <= 0x11959; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (let cp = 0xA878; cp <= 0xA87F; cp++)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0xA83A)}b`), 'ab');
  for (const cp of [0xA877, 0xA880]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: half blueberry/blueberries
//    (🫐; ripe blueberry already folded via
//    blueberry->blueberries + ripe blueberries);
//    ripe/half fig typed plain read as
//    wrong password (🫐 blueberries,
//    🥥 ripe coconut held).
{
  const words: Array<[string, string]> = [
    ['🫐', 'half blueberry'], ['🫐', 'half blueberries'],
    ['fig', 'ripe fig'], ['fig', 'half fig'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🫐', 'blueberries'],
    ['🫐', 'ripe blueberry'],
    ['🥥', 'ripe coconut']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت حلول الأكمه, عند/مع حلول كمه, في حلول
//    الأكمه, في/عند/وقت الأكمه, bare الأكمه/كمه
//    and the same الأغشى/غشى kin fell back to
//    "now" (PM-ish, like عند حلول الأدهس).
//    Neighbors held. Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const [def, bare] of [['الأكمه', 'كمه'], ['الأغشى', 'غشى']])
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
  for (const s of ['عند حلول الأكمه', 'مع حلول الأكمه',
    'عند حلول الأغشى', 'مع حلول الأغشى',
    'عند حلول الأدهس', 'عند حلول الأدكن'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول الأكمه', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 غشى', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round129SettingsMcp20261221: all checks passed');
