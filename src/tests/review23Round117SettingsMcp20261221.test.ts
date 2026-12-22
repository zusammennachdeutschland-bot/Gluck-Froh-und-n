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

/** Review23 ROUND117 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round117SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: follower/followers/
//    friend/friends permanently deleted/removed/
//    erased/wiped restored live (guest/subscribers
//    permanently deleted held); extended-term/
//    extended term patenneffe/patennichte/
//    taufneffe/taufnichte/patengrossmutter/
//    taufgrossmutter leave, إجازة زوج حفيدة×10/
//    زوجة حفيد×10 العم/العمة/الخال/الخالة طويلة
//    restored active (extended-term taufoma leave,
//    إجازة زوج حفيدة×9 العم طويلة held). Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['follower', 'followers',
    'friend', 'friends'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const leave: string[] = [];
  for (const k of ['patenneffe', 'patennichte',
    'taufneffe', 'taufnichte',
    'patengrossmutter', 'taufgrossmutter'])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  for (const g of ['زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة',
    'زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد'])
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['guest permanently deleted',
    'subscribers permanently deleted',
    'extended-term taufoma leave',
    'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة'])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'follower permanently deleted' },
      { id: 's2', name: 'B', status: 'friends permanently wiped' },
      { id: 's3', name: 'C', status: 'extended-term patenneffe leave' },
      { id: 's4', name: 'D', status: 'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: Saudi alrajhi/snb/riyad and Emirati
//    emiratesnbd/adcb/mashreq *Account/*Acct/*Number/
//    *AcctNumber/*AcctNo/*BankAccount/*BankAcct/
//    *BankNumber/*BankBankAccount/
//    *BankBankBankAccount and alrajhi/snb/riyad/
//    bankofsaudi *Saudi/*SaudiAccount/*SaudiAcct/
//    *SaudiArabian/*SaudiArabianAccount/
//    *BankSaudiAccount, emiratesnbd/adcb/mashreq/
//    bankofemirates *Emirates/*EmiratesAccount/
//    *EmiratesAcct/*Emirati/*EmiratiAccount/
//    *BankEmiratesAccount kin survived (plain
//    *Account spellings held). Plain bank keys/*Name stay.
{
  const groups: Array<[string[], string, string[]]> = [
    [['alrajhi', 'snb', 'riyad'], 'bankofsaudi',
      ['Saudi', 'SaudiAccount', 'SaudiAcct',
        'SaudiArabian', 'SaudiArabianAccount', 'BankSaudiAccount']],
    [['emiratesnbd', 'adcb', 'mashreq'], 'bankofemirates',
      ['Emirates', 'EmiratesAccount', 'EmiratesAcct',
        'Emirati', 'EmiratiAccount', 'BankEmiratesAccount']],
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
  for (const k of ['bankmuscatAccount', 'bbkAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance bonuskartennummer
//    compound spaced/joined/hyphenated, bonuskarte(n)
//    nummer spaced/hyphenated and bonuskartennummern
//    plural labels leaked whole
//    (kundenkartennummer and gastnummer held);
//    pullandbearkids/baby/women/men/girls/boys
//    and stradivariuskids/baby/women/men/girls/boys
//    leaked scheme-less (mangokids/bershkakids held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} bonuskartennummer`,
      `${a}bonuskartennummer`, `${a}-bonuskartennummer`,
      `${a} bonuskartennummern`, `${a}bonuskartennummern`,
      `${a}-bonuskartennummern`,
      `${a} bonuskarte nummer`,
      `${a} bonuskarten nummer`,
      `${a}-bonuskarten-nummer`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('kühlschrank bonuskartennummer is required'),
    'kühlschrank bonuskartennummer is required');
  for (const t of ['kühlschrank kundenkartennummer',
    'spülmaschine gastnummer'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)), t);
  const hosts: string[] = [];
  for (const p of ['pullandbear', 'stradivarius'])
    for (const s of ['kids', 'baby', 'women', 'men', 'girls', 'boys'])
      hosts.push(`${p}${s}.com/abdo`);
  hosts.push('mangokids.com/abdo',
    'bershkakids.com/abdo', 'zarakids.com/abdo');
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope سبعة/
//    سبع/سبعه وستين/وستون يوما,
//    سبعة وستين, sixty seven days,
//    siebenundsechzig Tage undefined
//    (ستة وستين يوما / sixty six held).
{
  const full = ['سبعة وستين يوما', 'سبعة وستون يوما',
    'سبع وستين يوما', 'سبع وستون يوما',
    'سبعه وستين يوما', 'سبعه وستون يوما',
    'سبعة وستين',
    'sixty seven days', 'sixty-seven days',
    'siebenundsechzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('ستة وستين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('sixty six days'), 'full_day');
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
//    الامتحانات/الاختبارات التعليمية never matched
//    (مصاريف الجلسات/التدريبات التعليمية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    for (const n of ['الامتحانات', 'الاختبارات'])
      cases.push(`${p} ${n} التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الجلسات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف التدريبات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الرحلات التعليمية'));
}

// 6) CSV: Osmanya digits U+104A0–104A9
//    (next digit family after Fullwidth) hid a
//    leading formula starter. ICS: New Tai Lue
//    unassigned codepoints (U+19AC–19AF,
//    U+19CA–19CF, U+19DB–19DD — next BMP Cn family
//    after Tai Le) survived as blank spoofing
//    (assigned U+19AB/U+19B0/U+19C9/U+19D0/U+19DA/
//    U+19DE and Tai Le-gap U+196E stay/stripped).
{
  for (let cp = 0x104A0; cp <= 0x104A9; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (let cp = 0x19AC; cp <= 0x19AF; cp++)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  for (let cp = 0x19CA; cp <= 0x19CF; cp++)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  for (let cp = 0x19DB; cp <= 0x19DD; cp++)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0x196E)}b`), 'ab');
  for (const cp of [0x19AB, 0x19B0, 0x19C9, 0x19D0, 0x19DA, 0x19DE, 0x33479]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: fresh/ripe/sweet/wild/frozen/
//    dried blueberries; fresh/ripe/sliced/half/sour
//    lime, lime slices/slice/wedges/wedge, fresh
//    limes typed plain read as wrong password
//    (🫐 blueberries, 🍋‍🟩 lime, 🍒 cherry, 🍈 melon held).
{
  const words: Array<[string, string]> = [
    ['🫐', 'fresh blueberries'], ['🫐', 'ripe blueberries'],
    ['🫐', 'sweet blueberries'], ['🫐', 'wild blueberries'],
    ['🫐', 'frozen blueberries'], ['🫐', 'dried blueberries'],
    ['🫐', 'fresh blueberry'], ['🫐', 'ripe blueberry'],
    ['🍋‍🟩', 'fresh lime'], ['🍋‍🟩', 'ripe lime'],
    ['🍋‍🟩', 'sliced lime'], ['🍋‍🟩', 'half lime'],
    ['🍋‍🟩', 'sour lime'],
    ['🍋‍🟩', 'lime slices'], ['🍋‍🟩', 'lime slice'],
    ['🍋‍🟩', 'lime wedges'], ['🍋‍🟩', 'lime wedge'],
    ['🍋‍🟩', 'fresh limes'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🫐', 'blueberries'],
    ['🍋‍🟩', 'lime'],
    ['🍒', 'cherry'],
    ['🍈', 'melon']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت حلول الأدعج, عند/مع حلول أدعج, في حلول
//    الأدعج, في/عند/وقت الأدعج, bare الأدعج/أدعج
//    and the same الأغبس/أغبس kin fell back to
//    "now" (PM-ish, like عند حلول الأدهم).
//    Neighbors held. Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const [def, bare] of [['الأدعج', 'أدعج'], ['الأغبس', 'أغبس']])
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
  for (const s of ['عند حلول الأدعج', 'مع حلول الأدعج',
    'عند حلول الأغبس', 'مع حلول الأغبس',
    'عند حلول الأدهم', 'عند حلول الأحلك'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول الأدعج', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 أغبس', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round117SettingsMcp20261221: all checks passed');
