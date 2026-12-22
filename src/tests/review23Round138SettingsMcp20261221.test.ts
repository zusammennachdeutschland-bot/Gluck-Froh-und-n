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

/** Review23 ROUND138 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round138SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: diver/divers
//    permanently deleted/removed/erased/wiped
//    restored live (swimmer held);
//    extended-term/extended term
//    paten+ur×11+grosseltern /
//    tauf+ur×11+grosseltern leave,
//    إجازة زوج حفيدة×31/زوجة حفيد×31 العم/العمة/
//    الخال/الخالة طويلة restored active
//    (10x ur paten...grosseltern leave and
//    إجازة زوج حفيدة×30 العم طويلة held; swimmer held).
//    Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['diver', 'divers'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const paten11 = `paten${'ur'.repeat(11)}grosseltern`;
  const tauf11 = `tauf${'ur'.repeat(11)}grosseltern`;
  const leave: string[] = [];
  for (const k of [paten11, tauf11])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  const g31 = [
    `زوج ${Array(31).fill('حفيدة').join(' ')}`,
    `زوجة ${Array(31).fill('حفيد').join(' ')}`,
  ];
  for (const g of g31)
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['swimmer permanently deleted',
    'swimmers permanently wiped',
    `extended-term paten${'ur'.repeat(10)}grosseltern leave`,
    `إجازة زوج ${Array(30).fill('حفيدة').join(' ')} العم طويلة`])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'diver permanently deleted' },
      { id: 's2', name: 'B', status: 'divers permanently wiped' },
      { id: 's3', name: 'C', status: `extended-term ${paten11} leave` },
      { id: 's4', name: 'D', status: `إجازة ${g31[1]} الخالة طويلة` },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: somalicentralbank/
//    centralbanksomalia
//    *Account/*Acct/*Number/*AcctNumber/*AcctNo/
//    *BankAccount/*BankAcct/*BankNumber/
//    *BankBankAccount/*BankBankBankAccount and
//    *Somalia/*SomaliaAccount/*SomaliaAcct/
//    *Somali/*SomaliAccount/
//    *SomaliAcct/*BankSomaliaAccount kin
//    survived (bankofsomalia kin stripped, R137).
//    Plain/*Name stay.
{
  const banks = ['somalicentralbank',
    'centralbanksomalia'];
  const keys: string[] = [];
  const obj: any = { name: 'keep', accountName: 'keep',
    sessionNumber: 'keep' };
  for (const b of banks)
    for (const suf of ['Account', 'Acct', 'Number',
      'AcctNumber', 'AcctNo', 'BankAccount',
      'BankAcct', 'BankNumber', 'BankBankAccount',
      'BankBankBankAccount', 'Somalia', 'SomaliaAccount',
      'SomaliaAcct', 'Somali', 'SomaliAccount',
      'SomaliAcct', 'BankSomaliaAccount'])
      keys.push(b + suf);
  for (const b of banks) {
    obj[b] = 'keep';
    obj[`${b}Name`] = 'keep';
  }
  keys.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of keys)
    assert.ok(!(k in out), `${k} stripped`);
  for (const b of banks) {
    assert.equal(out[b], 'keep', b);
    assert.equal(out[`${b}Name`], 'keep', `${b}Name`);
  }
  assert.equal(out.accountName, 'keep');
  assert.equal(out.sessionNumber, 'keep');
  for (const k of ['bankofsomaliaAccount',
    'centralbankofsomaliaAcct'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance
//    jugendkassenkartennummer compound
//    spaced/joined/hyphenated,
//    jugendkassenkarte(n) nummer
//    spaced/hyphenated,
//    jugendkassenkartennummern plural and bare
//    jugendkassenkartennummer labels leaked
//    whole (kinderkassenkartennummer held);
//    bare network.com/adl.com leaked
//    scheme-less, www and https too
//    (twist/ipekyol held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} jugendkassenkartennummer`,
      `${a}jugendkassenkartennummer`, `${a}-jugendkassenkartennummer`,
      `${a} jugendkassenkartennummern`, `${a}jugendkassenkartennummern`,
      `${a}-jugendkassenkartennummern`,
      `${a} jugendkassenkarte nummer`,
      `${a} jugendkassenkarten nummer`,
      `${a}-jugendkassenkarten-nummer`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  for (const t of ['jugendkassenkartennummer',
    'jugendkassenkartennummern',
    'jugendkassenkarte nummer',
    'jugendkassenkarten nummer'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
      `bare redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(
    redactLinks('kühlschrank jugendkassenkartennummer is required'),
    'kühlschrank jugendkassenkartennummer is required');
  assert.equal(
    redactLinks('jugendkassenkartennummer is required'),
    'jugendkassenkartennummer is required');
  assert.ok(!/1234/.test(
    redactLinks('kühlschrank kinderkassenkartennummer: 1234')));
  const hosts = ['network.com/abdo', 'adl.com/abdo',
    'www.network.com/abdo', 'www.adl.com/abdo',
    'https://network.com/abdo', 'https://adl.com/abdo',
    'twist.com/abdo', 'ipekyol.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo')
      && !redactLinks(h).includes('network')
      && !redactLinks(h).includes('adl')
      && !redactLinks(h).includes('twist')
      && !redactLinks(h).includes('ipekyol'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope تمانية/
//    تمانيه/تمان وتمانين/وتمانون يوما,
//    تمانية وثمانين/وثمانون يوما, تمانية وتمانين,
//    eighty eight days, achtundachtzig Tage
//    undefined (سبعة وتمانين يوما /
//    eighty seven days held).
{
  const full = ['تمانية وتمانين يوما', 'تمانية وتمانون يوما',
    'تمانيه وتمانين يوما', 'تمانيه وتمانون يوما',
    'تمان وتمانين يوما', 'تمان وتمانون يوما',
    'تمانية وثمانين يوما', 'تمانية وثمانون يوما',
    'تمانية وتمانين',
    'eighty eight days', 'eighty-eight days',
    'achtundachtzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('سبعة وتمانين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('eighty seven days'), 'full_day');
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
//    keyword strings: مصاريف التجمعات/المجالس
//    التعليمية already held in probe (R108),
//    swapped fresh: مصاريف/تكاليف/نفقات/مصروفات
//    التحالفات/التكتلات/الأحلاف التعليمية never
//    matched (مصاريف الكيانات التعليمية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    for (const n of ['التحالفات', 'التكتلات', 'الأحلاف'])
      cases.push(`${p} ${n} التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف التجمعات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المجالس التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الكيانات التعليمية'));
}

// 6) CSV: Hanifi Rohingya digits U+10D30–10D39
//    (next digit family after Wancho/Kaktovik)
//    hid a leading formula starter; ICS: Tai Viet
//    gaps U+AAC3–U+AADA survived as blank
//    spoofing (assigned U+AAC2/U+AADB stay,
//    Cham U+AA37 already stripped).
{
  for (let cp = 0x10D30; cp <= 0x10D39; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  const wancho = String.fromCodePoint(0x1E2F0);
  assert.equal(escapeCsvCell(`${wancho}=cmd`), `'${wancho}=cmd`);
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (let cp = 0xAAC3; cp <= 0xAADA; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), 'ab', cp.toString(16));
  }
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0xAA37)}b`), 'ab');
  for (const cp of [0xAAC2, 0xAADB]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ripe/half papaya and
//    ripe/half papayas typed plain read as wrong
//    password (ripe/half guava held since R137;
//    plain papaya held).
{
  const words: Array<[string, string]> = [
    ['papaya', 'ripe papaya'], ['papaya', 'half papaya'],
    ['papaya', 'ripe papayas'], ['papaya', 'half papayas'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['papaya', 'papaya'],
    ['guava', 'ripe guava'],
    ['guava', 'half guavas']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت/عند/مع/في حلول أربد/الأربد, في/عند/وقت
//    أربد/الأربد, bare أربد/الأربد fell back to
//    "now" (PM-ish; حلول أكهب held).
//    Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const bare of ['أربد', 'الأربد'])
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
  for (const s of ['حلول أكهب', 'وقت حلول أكهب',
    'عند حلول أكهب', 'مع حلول أكهب',
    'في حلول أكهب', 'في أكهب',
    'عند أكهب', 'وقت أكهب', 'أكهب',
    'عند حلول أكدر', 'أكدر'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول أربد', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 أربد', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round138SettingsMcp20261221: all checks passed');
