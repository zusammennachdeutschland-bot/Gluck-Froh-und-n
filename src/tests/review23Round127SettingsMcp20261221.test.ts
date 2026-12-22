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

/** Review23 ROUND127 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round127SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: conductor/conductors/
//    operator/operators permanently deleted/
//    removed/erased/wiped restored live (driver/
//    riders held); extended-term/extended term
//    patenurururgrossvater/taufurururgrossvater leave,
//    إجازة زوج حفيدة×20/زوجة حفيد×20 العم/العمة/
//    الخال/الخالة طويلة restored active
//    (extended-term patenurururgrosseltern leave,
//    إجازة زوج حفيدة×19 العم طويلة held).
//    Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['conductor', 'conductors',
    'operator', 'operators'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const leave: string[] = [];
  for (const k of ['patenurururgrossvater', 'taufurururgrossvater'])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  const g20 = [
    `زوج ${Array(20).fill('حفيدة').join(' ')}`,
    `زوجة ${Array(20).fill('حفيد').join(' ')}`,
  ];
  for (const g of g20)
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['driver permanently deleted',
    'riders permanently deleted',
    'extended-term patenurururgrosseltern leave',
    `إجازة زوج ${Array(19).fill('حفيدة').join(' ')} العم طويلة`])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'conductor permanently deleted' },
      { id: 's2', name: 'B', status: 'operators permanently wiped' },
      { id: 's3', name: 'C', status: 'extended-term patenurururgrossvater leave' },
      { id: 's4', name: 'D', status: `إجازة ${g20[1]} الخالة طويلة` },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: Zambian zanaco/atlasmara/zicb
//    and Malawian nbm/nbs/fdhbank
//    *Account/*Acct/*Number/*AcctNumber/*AcctNo/
//    *BankAccount/*BankAcct/*BankNumber/
//    *BankBankAccount/*BankBankBankAccount and
//    zanaco/atlasmara/zicb/bankofzambia
//    *Zambia/*ZambiaAccount/*ZambiaAcct/
//    *Zambian/*ZambianAccount/
//    *BankZambiaAccount, nbm/nbs/fdhbank/
//    bankofmalawi *Malawi/*MalawiAccount/
//    *MalawiAcct/*Malawian/*MalawianAccount/
//    *BankMalawiAccount kin survived.
//    Plain bank keys/*Name stay.
{
  const groups: Array<[string[], string, string[]]> = [
    [['zanaco', 'atlasmara', 'zicb'], 'bankofzambia',
      ['Zambia', 'ZambiaAccount', 'ZambiaAcct',
        'Zambian', 'ZambianAccount', 'BankZambiaAccount']],
    [['nbm', 'nbs', 'fdhbank'], 'bankofmalawi',
      ['Malawi', 'MalawiAccount', 'MalawiAcct',
        'Malawian', 'MalawianAccount', 'BankMalawiAccount']],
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
  for (const k of ['bankofkigaliAccount', 'bancobuAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance stempelkartennummer
//    compound spaced/joined/hyphenated,
//    stempelkarte(n) nummer spaced/hyphenated and
//    stempelkartennummern plural labels leaked whole
//    (stempelkartennummer held);
//    adlkids/baby/women/men/girls/boys and
//    perspectivekids/baby/women/men/girls/boys leaked
//    scheme-less (ipekyolkids held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} stempelkartennummer`,
      `${a}stempelkartennummer`, `${a}-stempelkartennummer`,
      `${a} stempelkartennummern`, `${a}stempelkartennummern`,
      `${a}-stempelkartennummern`,
      `${a} stempelkarte nummer`,
      `${a} stempelkarten nummer`,
      `${a}-stempelkarten-nummer`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('kühlschrank stempelkartennummer is required'),
    'kühlschrank stempelkartennummer is required');
  assert.ok(!/1234/.test(
    redactLinks('kühlschrank aktionskartennummer: 1234')));
  const hosts: string[] = [];
  for (const p of ['adl', 'perspective'])
    for (const s of ['kids', 'baby', 'women', 'men', 'girls', 'boys'])
      hosts.push(`${p}${s}.com/abdo`);
  hosts.push('ipekyolkids.com/abdo',
    'networkkids.com/abdo', 'pentikids.com/abdo');
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope سبعة/
//    سبع/سبعه وسبعين/وسبعون يوما, سبعة وسبعين,
//    seventy seven days, siebenundsiebzig Tage undefined
//    (ستة وسبعين يوما / seventy six held).
{
  const full = ['سبعة وسبعين يوما', 'سبعة وسبعون يوما',
    'سبع وسبعين يوما', 'سبع وسبعون يوما',
    'سبعه وسبعين يوما', 'سبعه وسبعون يوما',
    'سبعة وسبعين',
    'seventy seven days', 'seventy-seven days',
    'siebenundsiebzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('ستة وسبعين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('seventy six days'), 'full_day');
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
//    الروضات/الأقسام التعليمية never matched
//    (مصاريف الأكاديميات/الحضانات التعليمية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    for (const n of ['الروضات', 'الأقسام'])
      cases.push(`${p} ${n} التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الأكاديميات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الحضانات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الامتحانات التعليمية'));
}

// 6) CSV: Ahom digits U+11730–11739
//    (next digit family after Takri) hid a
//    leading formula starter; next CSV digit family
//    is Warang Citi U+118E0–118E9. ICS: Syloti
//    Nagri gaps U+A82D–A82F (scan-verified Cn;
//    assigned U+A82C/U+A830 stay,
//    U+A7DD already stripped) survived as blank
//    spoofing; next surviving ICS family is
//    Common Indic gaps U+A83A–A83F.
{
  for (let cp = 0x11730; cp <= 0x11739; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (let cp = 0xA82D; cp <= 0xA82F; cp++)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0xA7DD)}b`), 'ab');
  for (const cp of [0xA82C, 0xA830]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ripe/half chestnut;
//    ripe/half peanut typed plain read as
//    wrong password (🌰 chestnut, 🥜 peanut,
//    🫛 ripe peas held).
{
  const words: Array<[string, string]> = [
    ['🌰', 'ripe chestnut'], ['🌰', 'half chestnut'],
    ['🥜', 'ripe peanut'], ['🥜', 'half peanut'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🌰', 'chestnut'],
    ['🥜', 'peanut'],
    ['🫛', 'ripe peas']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت حلول الأكدر, عند/مع حلول كدر, في حلول
//    الأكدر, في/عند/وقت الأكدر, bare الأكدر/كدر
//    and the same الأدمس/دمس kin fell back to
//    "now" (PM-ish, like عند حلول الأغتم).
//    Neighbors held. Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const [def, bare] of [['الأكدر', 'كدر'], ['الأدمس', 'دمس']])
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
  for (const s of ['عند حلول الأكدر', 'مع حلول الأكدر',
    'عند حلول الأدمس', 'مع حلول الأدمس',
    'عند حلول الأغتم', 'عند حلول الأعكر'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول الأكدر', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 دمس', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round127SettingsMcp20261221: all checks passed');
