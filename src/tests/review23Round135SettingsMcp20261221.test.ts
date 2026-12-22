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

/** Review23 ROUND135 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round135SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: athlete/athletes
//    permanently deleted/removed/erased/wiped
//    restored live (sprinter held);
//    extended-term/extended term
//    paten+ur×8+grosseltern /
//    tauf+ur×8+grosseltern leave,
//    إجازة زوج حفيدة×28/زوجة حفيد×28 العم/العمة/
//    الخال/الخالة طويلة restored active
//    (7x ur paten...grosseltern leave and
//    إجازة زوج حفيدة×27 العم طويلة held).
//    Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['athlete', 'athletes'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const paten8 = `paten${'ur'.repeat(8)}grosseltern`;
  const tauf8 = `tauf${'ur'.repeat(8)}grosseltern`;
  const leave: string[] = [];
  for (const k of [paten8, tauf8])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  const g28 = [
    `زوج ${Array(28).fill('حفيدة').join(' ')}`,
    `زوجة ${Array(28).fill('حفيد').join(' ')}`,
  ];
  for (const g of g28)
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['sprinter permanently deleted',
    'sprinters permanently wiped',
    `extended-term paten${'ur'.repeat(7)}grosseltern leave`,
    `إجازة زوج ${Array(27).fill('حفيدة').join(' ')} العم طويلة`])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'athlete permanently deleted' },
      { id: 's2', name: 'B', status: 'athletes permanently wiped' },
      { id: 's3', name: 'C', status: `extended-term ${paten8} leave` },
      { id: 's4', name: 'D', status: `إجازة ${g28[1]} الخالة طويلة` },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: Ethiopian commercialbankofethiopia/
//    ethiopiancommercialbank/bankofabyssinia
//    *Account/*Acct/*Number/*AcctNumber/*AcctNo/
//    *BankAccount/*BankAcct/*BankNumber/
//    *BankBankAccount/*BankBankBankAccount and
//    *Ethiopia/*EthiopiaAccount/*EthiopiaAcct/
//    *Ethiopian/*EthiopianAccount/
//    *BankEthiopiaAccount/*Abyssinia/
//    *AbyssiniaAccount/*AbyssiniaAcct/
//    *BankAbyssiniaAccount kin survived
//    (Eritrean kin already stripped, R134).
//    Plain/*Name stay.
{
  const banks = ['commercialbankofethiopia',
    'ethiopiancommercialbank', 'bankofabyssinia'];
  const keys: string[] = [];
  const obj: any = { name: 'keep', accountName: 'keep',
    sessionNumber: 'keep' };
  for (const b of banks)
    for (const suf of ['Account', 'Acct', 'Number',
      'AcctNumber', 'AcctNo', 'BankAccount',
      'BankAcct', 'BankNumber', 'BankBankAccount',
      'BankBankBankAccount', 'Ethiopia', 'EthiopiaAccount',
      'EthiopiaAcct', 'Ethiopian', 'EthiopianAccount',
      'BankEthiopiaAccount', 'Abyssinia', 'AbyssiniaAccount',
      'AbyssiniaAcct', 'BankAbyssiniaAccount'])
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
  for (const k of ['nationalbankoferitreaAccount',
    'bankofasmaraAcct', 'bankoferitreaNumber'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance
//    rentenkassenkartennummer compound
//    spaced/joined/hyphenated,
//    rentenkassenkarte(n) nummer
//    spaced/hyphenated and
//    rentenkassenkartennummern plural labels
//    leaked whole (pflegekassenkartennummer
//    held); bare koton.com/lcwaikiki.com leaked
//    or partially redacted scheme-less, www and
//    https koton/lcwaikiki too (roman/addax
//    already held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} rentenkassenkartennummer`,
      `${a}rentenkassenkartennummer`, `${a}-rentenkassenkartennummer`,
      `${a} rentenkassenkartennummern`, `${a}rentenkassenkartennummern`,
      `${a}-rentenkassenkartennummern`,
      `${a} rentenkassenkarte nummer`,
      `${a} rentenkassenkarten nummer`,
      `${a}-rentenkassenkarten-nummer`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(
    redactLinks('kühlschrank rentenkassenkartennummer is required'),
    'kühlschrank rentenkassenkartennummer is required');
  assert.ok(!/1234/.test(
    redactLinks('kühlschrank pflegekassenkartennummer: 1234')));
  const hosts = ['koton.com/abdo', 'lcwaikiki.com/abdo',
    'www.koton.com/abdo', 'www.lcwaikiki.com/abdo',
    'https://koton.com/abdo', 'https://lcwaikiki.com/abdo',
    'roman.com/abdo', 'addax.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo')
      && !redactLinks(h).includes('koton')
      && !redactLinks(h).includes('lcwaikiki')
      && !redactLinks(h).includes('roman')
      && !redactLinks(h).includes('adda'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope خمسة/
//    خمسه/خمس وتمانين/وتمانون يوما,
//    خمسة وثمانين/وثمانون يوما, خمسة وتمانين,
//    eighty five days, fünfundachtzig Tage
//    undefined (أربعة وتمانين يوما /
//    eighty four days held).
{
  const full = ['خمسة وتمانين يوما', 'خمسة وتمانون يوما',
    'خمسه وتمانين يوما', 'خمسه وتمانون يوما',
    'خمس وتمانين يوما', 'خمس وتمانون يوما',
    'خمسة وثمانين يوما', 'خمسة وثمانون يوما',
    'خمسة وتمانين',
    'eighty five days', 'eighty-five days',
    'fünfundachtzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('أربعة وتمانين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('eighty four days'), 'full_day');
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
//    الاتحادات/الروابط التعليمية never matched
//    (مصاريف الجمعيات/النقابات التعليمية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    for (const n of ['الاتحادات', 'الروابط'])
      cases.push(`${p} ${n} التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الجمعيات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف النقابات التعليمية'));
}

// 6) CSV: Tangsa digits U+16AC0–16AC9 (next digit
//    family after Mro, assignment verified)
//    hid a leading formula starter; ICS: Javanese
//    tail U+A9DA–A9DF survived as blank spoofing
//    (assigned U+A9D9/U+A9E0 stay, U+A9CE already
//    stripped).
{
  for (let cp = 0x16AC0; cp <= 0x16AC9; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  const mro = String.fromCodePoint(0x16A60);
  assert.equal(escapeCsvCell(`${mro}=cmd`), `'${mro}=cmd`);
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (let cp = 0xA9DA; cp <= 0xA9DF; cp++)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0xA9CE)}b`), 'ab');
  for (const cp of [0xA9D9, 0xA9E0]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ripe/half quince and
//    ripe/half quinces typed plain read as
//    wrong password (ripe/half persimmon already
//    held since R134; plain quince held).
{
  const words: Array<[string, string]> = [
    ['quince', 'ripe quince'], ['quince', 'half quince'],
    ['quince', 'ripe quinces'], ['quince', 'half quinces'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['quince', 'quince'],
    ['persimmon', 'ripe persimmon'],
    ['persimmon', 'half persimmons'],
    ['plum', 'ripe plum']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت حلول أسحم, في حلول أسحم, في/عند/وقت أسحم
//    fell back to "now" (PM-ish; عند/مع حلول أسحم,
//    bare أسحم and definite الأسحم forms, like
//    حلول سحم held).
//    Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const bare of ['أسحم'])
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
  for (const s of ['حلول الأسحم', 'وقت حلول الأسحم',
    'عند حلول الأسحم', 'مع حلول الأسحم',
    'في حلول الأسحم', 'في الأسحم',
    'عند الأسحم', 'وقت الأسحم', 'الأسحم',
    'عند حلول سحم', 'سحم'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول أسحم', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 أسحم', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round135SettingsMcp20261221: all checks passed');
