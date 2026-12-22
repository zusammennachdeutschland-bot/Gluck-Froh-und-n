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

/** Review23 ROUND133 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round133SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: jogger/joggers/
//    runner/runners permanently deleted/removed/
//    erased/wiped restored live (motorist/walker
//    held); extended-term/extended term
//    patenururururururgrosseltern/
//    taufururururururgrosseltern leave,
//    إجازة زوج حفيدة×26/زوجة حفيد×26 العم/العمة/
//    الخال/الخالة طويلة restored active
//    (extended-term patenurururururgrossmutter
//    leave, إجازة زوج حفيدة×25 العم طويلة held).
//    Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['jogger', 'joggers', 'runner', 'runners'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const leave: string[] = [];
  for (const k of ['patenururururururgrosseltern',
    'taufururururururgrosseltern'])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  const g26 = [
    `زوج ${Array(26).fill('حفيدة').join(' ')}`,
    `زوجة ${Array(26).fill('حفيد').join(' ')}`,
  ];
  for (const g of g26)
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['motorist permanently deleted',
    'walkers permanently wiped',
    'extended-term patenurururururgrossmutter leave',
    `إجازة زوج ${Array(25).fill('حفيدة').join(' ')} العم طويلة`])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'jogger permanently deleted' },
      { id: 's2', name: 'B', status: 'runners permanently wiped' },
      { id: 's3', name: 'C', status: 'extended-term patenururururururgrosseltern leave' },
      { id: 's4', name: 'D', status: `إجازة ${g26[1]} الخالة طويلة` },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: Eritrean
//    housingandcommercebankoferitrea/
//    eritreaninvestmentanddevelopmentbank
//    *Account/*Acct/*Number/*AcctNumber/
//    *AcctNo/*BankAccount/*BankAcct/*BankNumber/
//    *BankBankAccount/*BankBankBankAccount and
//    both + bankoferitrea *Eritrea/
//    *EritreaAccount/*EritreaAcct/*Eritrean/
//    *EritreanAccount/*BankEritreaAccount kin
//    survived (commercialbankoferitreaAccount
//    already stripped, R132). Plain/*Name stay.
{
  const banks = ['housingandcommercebankoferitrea',
    'eritreaninvestmentanddevelopmentbank'];
  const national = 'bankoferitrea';
  const countrySufs = ['Eritrea', 'EritreaAccount', 'EritreaAcct',
    'Eritrean', 'EritreanAccount', 'BankEritreaAccount'];
  const keys: string[] = [];
  const obj: any = { name: 'keep', accountName: 'keep',
    sessionNumber: 'keep' };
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
  keys.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of keys)
    assert.ok(!(k in out), `${k} stripped`);
  for (const b of [...banks, national]) {
    assert.equal(out[b], 'keep', b);
    assert.equal(out[`${b}Name`], 'keep', `${b}Name`);
  }
  assert.equal(out.accountName, 'keep');
  assert.equal(out.sessionNumber, 'keep');
  for (const k of ['commercialbankoferitreaAccount', 'eidbAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance
//    krankenkassenkartennummer compound
//    spaced/joined/hyphenated,
//    krankenkassenkarte(n) nummer
//    spaced/hyphenated and
//    krankenkassenkartennummern plural labels
//    leaked whole (gesundheitskartennummer
//    held); bare vakko.com/beymen.com leaked
//    scheme-less (vakkokids/beymenkids and
//    bare derimod/flo already held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} krankenkassenkartennummer`,
      `${a}krankenkassenkartennummer`, `${a}-krankenkassenkartennummer`,
      `${a} krankenkassenkartennummern`, `${a}krankenkassenkartennummern`,
      `${a}-krankenkassenkartennummern`,
      `${a} krankenkassenkarte nummer`,
      `${a} krankenkassenkarten nummer`,
      `${a}-krankenkassenkarten-nummer`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(
    redactLinks('kühlschrank krankenkassenkartennummer is required'),
    'kühlschrank krankenkassenkartennummer is required');
  assert.ok(!/1234/.test(
    redactLinks('kühlschrank gesundheitskartennummer: 1234')));
  const hosts = ['vakko.com/abdo', 'beymen.com/abdo',
    'vakkokids.com/abdo', 'beymenkids.com/abdo',
    'derimod.com/abdo', 'flo.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope تلاتة/
//    ثلاثة/ثلاث/تلات/ثلاثه وتمانين/وتمانون يوما,
//    تلاتة/ثلاثة وثمانين/وثمانون يوما,
//    تلاتة وتمانين, eighty three days,
//    dreiundachtzig Tage undefined
//    (اتنين وتمانين يوما / eighty two days held).
{
  const full = ['تلاتة وتمانين يوما', 'تلاتة وتمانون يوما',
    'ثلاثة وتمانين يوما', 'ثلاثة وتمانون يوما',
    'ثلاث وتمانين يوما', 'ثلاث وتمانون يوما',
    'تلات وتمانين يوما', 'تلات وتمانون يوما',
    'ثلاثه وتمانين يوما', 'ثلاثه وتمانون يوما',
    'تلاتة وثمانين يوما', 'ثلاثة وثمانين يوما',
    'تلاتة وثمانون يوما', 'تلاتة وتمانين',
    'eighty three days', 'eighty-three days',
    'dreiundachtzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('اتنين وتمانين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('eighty two days'), 'full_day');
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
//    الشركات/الجهات التعليمية never matched
//    (مصاريف المؤسسات/الهيئات التعليمية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    for (const n of ['الشركات', 'الجهات'])
      cases.push(`${p} ${n} التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المؤسسات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الهيئات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المتاحف التعليمية'));
}

// 6) CSV: Kawi digits U+11F50–11F59 (next digit
//    family after Gunjala Gondi) hid a leading
//    formula starter; ICS: Hangul Jamo Ext-A gaps
//    U+A97D–A97F (scan-verified Cn; assigned
//    U+A97C / U+A980 stay, U+A954 already
//    stripped) survived as blank spoofing.
{
  for (let cp = 0x11F50; cp <= 0x11F59; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (let cp = 0xA97D; cp <= 0xA97F; cp++)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0xA954)}b`), 'ab');
  for (const cp of [0xA97C, 0xA980]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ripe/half nectarine and
//    ripe/half nectarines typed plain read as
//    wrong password (ripe/half plum already
//    held since R132; plain nectarine held).
{
  const words: Array<[string, string]> = [
    ['nectarine', 'ripe nectarine'], ['nectarine', 'half nectarine'],
    ['nectarine', 'ripe nectarines'], ['nectarine', 'half nectarines'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['nectarine', 'nectarine'],
    ['plum', 'ripe plum'],
    ['plum', 'half plums'],
    ['apricot', 'ripe apricot']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت حلول دهم, عند/مع حلول دهم, في حلول
//    دهم, في/عند/وقت دهم, bare دهم fell back
//    to "now" (PM-ish; definite الأدهم forms
//    already held, like عند حلول الأغبر).
//    Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const bare of ['دهم'])
    forms.push(`حلول ${bare}`, `وقت حلول ${bare}`,
      `عند حلول ${bare}`, `مع حلول ${bare}`,
      `في حلول ${bare}`, `في ${bare}`,
      `عند ${bare}`, `وقت ${bare}`, bare);
  for (const s of forms) {
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`21.12.2025 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`2025-12-21 12:30 ${s}`, fb),
      new Date(2025, 11, 21, 12, 30).getTime(), s);
  }
  for (const s of ['حلول الأدهم', 'وقت حلول الأدهم',
    'عند حلول الأدهم', 'مع حلول الأدهم',
    'في حلول الأدهم', 'في الأدهم',
    'عند الأدهم', 'وقت الأدهم', 'الأدهم',
    'عند حلول الأغبر', 'غبر'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول دهم', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 دهم', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round133SettingsMcp20261221: all checks passed');
