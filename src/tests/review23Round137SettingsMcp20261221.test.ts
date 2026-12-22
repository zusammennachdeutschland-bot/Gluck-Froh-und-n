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

/** Review23 ROUND137 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round137SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: swimmer/swimmers
//    permanently deleted/removed/erased/wiped
//    restored live (athlete held);
//    extended-term/extended term
//    paten+ur×10+grosseltern /
//    tauf+ur×10+grosseltern leave,
//    إجازة زوج حفيدة×30/زوجة حفيد×30 العم/العمة/
//    الخال/الخالة طويلة restored active
//    (9x ur paten...grosseltern leave and
//    إجازة زوج حفيدة×29 العم طويلة held; gymnast held).
//    Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['swimmer', 'swimmers'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const paten10 = `paten${'ur'.repeat(10)}grosseltern`;
  const tauf10 = `tauf${'ur'.repeat(10)}grosseltern`;
  const leave: string[] = [];
  for (const k of [paten10, tauf10])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  const g30 = [
    `زوج ${Array(30).fill('حفيدة').join(' ')}`,
    `زوجة ${Array(30).fill('حفيد').join(' ')}`,
  ];
  for (const g of g30)
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['gymnast permanently deleted',
    'gymnasts permanently wiped',
    `extended-term paten${'ur'.repeat(9)}grosseltern leave`,
    `إجازة زوج ${Array(29).fill('حفيدة').join(' ')} العم طويلة`])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'swimmer permanently deleted' },
      { id: 's2', name: 'B', status: 'swimmers permanently wiped' },
      { id: 's3', name: 'C', status: `extended-term ${paten10} leave` },
      { id: 's4', name: 'D', status: `إجازة ${g30[1]} الخالة طويلة` },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: Somalia bankofsomalia/
//    centralbankofsomalia
//    *Account/*Acct/*Number/*AcctNumber/*AcctNo/
//    *BankAccount/*BankAcct/*BankNumber/
//    *BankBankAccount/*BankBankBankAccount and
//    *Somalia/*SomaliaAccount/*SomaliaAcct/
//    *Somali/*SomaliAccount/
//    *SomaliAcct/*BankSomaliaAccount kin
//    survived (Djibouti kin stripped, R136;
//    bankofsomaliaSomalia/Somali kin already
//    stripped in probe). Plain/*Name stay.
{
  const banks = ['bankofsomalia',
    'centralbankofsomalia'];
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
  for (const k of ['bankofdjiboutiAccount',
    'banquecentralededjiboutiAcct'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance
//    kinderkassenkartennummer compound
//    spaced/joined/hyphenated,
//    kinderkassenkarte(n) nummer
//    spaced/hyphenated,
//    kinderkassenkartennummern plural and bare
//    kinderkassenkartennummer labels leaked
//    whole (familienkassenkartennummer held);
//    bare twist.com/ipekyol.com leaked
//    scheme-less, www and https too
//    (mavi/penti held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} kinderkassenkartennummer`,
      `${a}kinderkassenkartennummer`, `${a}-kinderkassenkartennummer`,
      `${a} kinderkassenkartennummern`, `${a}kinderkassenkartennummern`,
      `${a}-kinderkassenkartennummern`,
      `${a} kinderkassenkarte nummer`,
      `${a} kinderkassenkarten nummer`,
      `${a}-kinderkassenkarten-nummer`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  for (const t of ['kinderkassenkartennummer',
    'kinderkassenkartennummern',
    'kinderkassenkarte nummer',
    'kinderkassenkarten nummer'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
      `bare redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(
    redactLinks('kühlschrank kinderkassenkartennummer is required'),
    'kühlschrank kinderkassenkartennummer is required');
  assert.equal(
    redactLinks('kinderkassenkartennummer is required'),
    'kinderkassenkartennummer is required');
  assert.ok(!/1234/.test(
    redactLinks('kühlschrank familienkassenkartennummer: 1234')));
  const hosts = ['twist.com/abdo', 'ipekyol.com/abdo',
    'www.twist.com/abdo', 'www.ipekyol.com/abdo',
    'https://twist.com/abdo', 'https://ipekyol.com/abdo',
    'mavi.com/abdo', 'penti.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo')
      && !redactLinks(h).includes('twist')
      && !redactLinks(h).includes('ipekyol')
      && !redactLinks(h).includes('mavi')
      && !redactLinks(h).includes('penti'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope سبعة/
//    سبعه/سبع وتمانين/وتمانون يوما,
//    سبعة وثمانين/وثمانون يوما, سبعة وتمانين,
//    eighty seven days, siebenundachtzig Tage
//    undefined (ستة وتمانين يوما /
//    eighty six days held).
{
  const full = ['سبعة وتمانين يوما', 'سبعة وتمانون يوما',
    'سبعه وتمانين يوما', 'سبعه وتمانون يوما',
    'سبع وتمانين يوما', 'سبع وتمانون يوما',
    'سبعة وثمانين يوما', 'سبعة وثمانون يوما',
    'سبعة وتمانين',
    'eighty seven days', 'eighty-seven days',
    'siebenundachtzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('ستة وتمانين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('eighty six days'), 'full_day');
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
//    keyword strings: مصاريف المؤسسات التعليمية
//    already held in probe, swapped fresh:
//    مصاريف/تكاليف/نفقات/مصروفات
//    الكيانات التعليمية never matched
//    (مصاريف المؤسسات/المنظمات التعليمية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    for (const n of ['الكيانات'])
      cases.push(`${p} ${n} التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المؤسسات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المنظمات التعليمية'));
}

// 6) CSV: Wancho digits U+1E2F0–1E2F9 and
//    Kaktovik numerals U+1D2C0–1D2D3 (next digit
//    families after Pahaw Hmong, both probed)
//    hid a leading formula starter; ICS: Cham
//    gaps U+AA37–AA3F/U+AA4E–AA4F/U+AA5A–AA5B
//    survived as blank spoofing (assigned
//    U+AA36/U+AA40/U+AA4D/U+AA50/U+AA59/U+AA5C
//    stay, U+A9FF already stripped).
{
  for (const [lo, hi] of [[0x1E2F0, 0x1E2F9],
    [0x1D2C0, 0x1D2D3]] as const)
    for (let cp = lo; cp <= hi; cp++) {
      const d = String.fromCodePoint(cp);
      assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
        cp.toString(16));
      assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
        cp.toString(16));
    }
  const pahaw = String.fromCodePoint(0x16B50);
  assert.equal(escapeCsvCell(`${pahaw}=cmd`), `'${pahaw}=cmd`);
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const [lo, hi] of [[0xAA37, 0xAA3F],
    [0xAA4E, 0xAA4F], [0xAA5A, 0xAA5B]] as const)
    for (let cp = lo; cp <= hi; cp++) {
      const d = String.fromCodePoint(cp);
      assert.equal(escapeIcsText(`a${d}b`), 'ab', cp.toString(16));
    }
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0xA9FF)}b`), 'ab');
  for (const cp of [0xAA36, 0xAA40, 0xAA4D, 0xAA50, 0xAA59, 0xAA5C]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ripe/half apricot already
//    held in probe, swapped fresh: ripe/half
//    guava and ripe/half guavas typed plain read
//    as wrong password (ripe/half loquat held
//    since R136; plain guava/apricot held).
{
  const words: Array<[string, string]> = [
    ['guava', 'ripe guava'], ['guava', 'half guava'],
    ['guava', 'ripe guavas'], ['guava', 'half guavas'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['guava', 'guava'],
    ['apricot', 'ripe apricot'],
    ['apricot', 'half apricots'],
    ['loquat', 'ripe loquat']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت/عند/مع/في حلول أكهب/الأكهب, في/عند/وقت
//    أكهب/الأكهب, bare أكهب/الأكهب fell back to
//    "now" (PM-ish; حلول أكدر held).
//    Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const bare of ['أكهب', 'الأكهب'])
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
  for (const s of ['حلول أكدر', 'وقت حلول أكدر',
    'عند حلول أكدر', 'مع حلول أكدر',
    'في حلول أكدر', 'في أكدر',
    'عند أكدر', 'وقت أكدر', 'أكدر',
    'عند حلول أسحم', 'أسحم'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول أكهب', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 أكهب', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round137SettingsMcp20261221: all checks passed');
