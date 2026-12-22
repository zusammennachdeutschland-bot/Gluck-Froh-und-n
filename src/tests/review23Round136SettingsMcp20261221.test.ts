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

/** Review23 ROUND136 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round136SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: gymnast/gymnasts
//    permanently deleted/removed/erased/wiped
//    restored live (athlete held);
//    extended-term/extended term
//    paten+ur×9+grosseltern /
//    tauf+ur×9+grosseltern leave,
//    إجازة زوج حفيدة×29/زوجة حفيد×29 العم/العمة/
//    الخال/الخالة طويلة restored active
//    (8x ur paten...grosseltern leave and
//    إجازة زوج حفيدة×28 العم طويلة held).
//    Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['gymnast', 'gymnasts'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const paten9 = `paten${'ur'.repeat(9)}grosseltern`;
  const tauf9 = `tauf${'ur'.repeat(9)}grosseltern`;
  const leave: string[] = [];
  for (const k of [paten9, tauf9])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  const g29 = [
    `زوج ${Array(29).fill('حفيدة').join(' ')}`,
    `زوجة ${Array(29).fill('حفيد').join(' ')}`,
  ];
  for (const g of g29)
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['athlete permanently deleted',
    'athletes permanently wiped',
    `extended-term paten${'ur'.repeat(8)}grosseltern leave`,
    `إجازة زوج ${Array(28).fill('حفيدة').join(' ')} العم طويلة`])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'gymnast permanently deleted' },
      { id: 's2', name: 'B', status: 'gymnasts permanently wiped' },
      { id: 's3', name: 'C', status: `extended-term ${paten9} leave` },
      { id: 's4', name: 'D', status: `إجازة ${g29[1]} الخالة طويلة` },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: Djibouti bankofdjibouti/
//    banquecentralededjibouti
//    *Account/*Acct/*Number/*AcctNumber/*AcctNo/
//    *BankAccount/*BankAcct/*BankNumber/
//    *BankBankAccount/*BankBankBankAccount and
//    *Djibouti/*DjiboutiAccount/*DjiboutiAcct/
//    *Djiboutian/*DjiboutianAccount/
//    *DjiboutianAcct/*BankDjiboutiAccount kin
//    survived (Ethiopian kin stripped, R135;
//    bankofdjiboutiDjibouti already stripped).
//    Plain/*Name stay.
{
  const banks = ['bankofdjibouti',
    'banquecentralededjibouti'];
  const keys: string[] = [];
  const obj: any = { name: 'keep', accountName: 'keep',
    sessionNumber: 'keep' };
  for (const b of banks)
    for (const suf of ['Account', 'Acct', 'Number',
      'AcctNumber', 'AcctNo', 'BankAccount',
      'BankAcct', 'BankNumber', 'BankBankAccount',
      'BankBankBankAccount', 'Djibouti', 'DjiboutiAccount',
      'DjiboutiAcct', 'Djiboutian', 'DjiboutianAccount',
      'DjiboutianAcct', 'BankDjiboutiAccount'])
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
  for (const k of ['commercialbankofethiopiaAccount',
    'bankofabyssiniaAcct', 'ethiopiancommercialbankNumber'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance
//    familienkassenkartennummer compound
//    spaced/joined/hyphenated,
//    familienkassenkarte(n) nummer
//    spaced/hyphenated and
//    familienkassenkartennummern plural labels
//    leaked whole (familienkassenkartennummer
//    held); bare defacto.com/flo.com already
//    held in probe, swapped fresh: bare
//    mavi.com/penti.com leaked scheme-less,
//    www and https too (koton/lcwaikiki held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} familienkassenkartennummer`,
      `${a}familienkassenkartennummer`, `${a}-familienkassenkartennummer`,
      `${a} familienkassenkartennummern`, `${a}familienkassenkartennummern`,
      `${a}-familienkassenkartennummern`,
      `${a} familienkassenkarte nummer`,
      `${a} familienkassenkarten nummer`,
      `${a}-familienkassenkarten-nummer`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(
    redactLinks('kühlschrank familienkassenkartennummer is required'),
    'kühlschrank familienkassenkartennummer is required');
  assert.ok(!/1234/.test(
    redactLinks('kühlschrank rentenkassenkartennummer: 1234')));
  const hosts = ['mavi.com/abdo', 'penti.com/abdo',
    'www.mavi.com/abdo', 'www.penti.com/abdo',
    'https://mavi.com/abdo', 'https://penti.com/abdo',
    'defacto.com/abdo', 'flo.com/abdo',
    'koton.com/abdo', 'lcwaikiki.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo')
      && !redactLinks(h).includes('mavi')
      && !redactLinks(h).includes('penti')
      && !redactLinks(h).includes('defacto')
      && !redactLinks(h).includes('flo')
      && !redactLinks(h).includes('koton')
      && !redactLinks(h).includes('lcwaikiki'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope ستة/
//    سته/ست وتمانين/وتمانون يوما,
//    ستة وثمانين/وثمانون يوما, ستة وتمانين,
//    eighty six days, sechsundachtzig Tage
//    undefined (خمسة وتمانين يوما /
//    eighty five days held).
{
  const full = ['ستة وتمانين يوما', 'ستة وتمانون يوما',
    'سته وتمانين يوما', 'سته وتمانون يوما',
    'ست وتمانين يوما', 'ست وتمانون يوما',
    'ستة وثمانين يوما', 'ستة وثمانون يوما',
    'ستة وتمانين',
    'eighty six days', 'eighty-six days',
    'sechsundachtzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('خمسة وتمانين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('eighty five days'), 'full_day');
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
//    المنظمات التعليمية never matched
//    (مصاريف الهيئات/الاتحادات التعليمية held
//    in probe).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    for (const n of ['المنظمات'])
      cases.push(`${p} ${n} التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الهيئات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الاتحادات التعليمية'));
}

// 6) CSV: Pahaw Hmong digits U+16B50–16B59 (next
//    digit family after Tangsa) hid a leading
//    formula starter; ICS: Myanmar gap U+A9FF
//    survived as blank spoofing (assigned
//    U+A9FE/U+AA00 stay, U+A9DF already stripped).
{
  for (let cp = 0x16B50; cp <= 0x16B59; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  const tangsa = String.fromCodePoint(0x16AC0);
  assert.equal(escapeCsvCell(`${tangsa}=cmd`), `'${tangsa}=cmd`);
  assert.equal(escapeCsvCell('plain'), 'plain');
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0xA9FF)}b`), 'ab');
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0xA9DF)}b`), 'ab');
  for (const cp of [0xA9FE, 0xAA00]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ripe/half loquat and
//    ripe/half loquats typed plain read as
//    wrong password (ripe/half quince already
//    held since R135; plain loquat held).
{
  const words: Array<[string, string]> = [
    ['loquat', 'ripe loquat'], ['loquat', 'half loquat'],
    ['loquat', 'ripe loquats'], ['loquat', 'half loquats'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['loquat', 'loquat'],
    ['quince', 'ripe quince'],
    ['quince', 'half quinces'],
    ['plum', 'ripe plum']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت/عند/مع/في حلول أكدر, في/عند/وقت أكدر,
//    bare أكدر fell back to "now" (PM-ish;
//    definite الأكدر forms and حلول أسحم held).
//    Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const bare of ['أكدر'])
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
  for (const s of ['حلول الأكدر', 'وقت حلول الأكدر',
    'عند حلول الأكدر', 'مع حلول الأكدر',
    'في حلول الأكدر', 'في الأكدر',
    'عند الأكدر', 'وقت الأكدر', 'الأكدر',
    'عند حلول أسحم', 'أسحم'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول أكدر', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 أكدر', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round136SettingsMcp20261221: all checks passed');
