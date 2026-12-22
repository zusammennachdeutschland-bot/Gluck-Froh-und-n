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

/** Review23 ROUND89 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round89SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: registry permanently
//    deleted/erased/wiped, حذف السجل نهائيا and kin
//    restored live (تم حذف السجل نهائيا held);
//    extended/long paternity leave, extended/long
//    vaterschaftsurlaub/väterurlaub, إجازة أبوة/الأبوة
//    ممتدة/طويلة restored active (paternity leave/
//    vaterschaftsurlaub/väterurlaub held). Mirrored hod.
{
  const deleted = ['registry permanently deleted',
    'registry permanently erased',
    'registry permanently wiped',
    'تم حذف السجل نهائيا',
    'حذف السجل نهائيا',
    'السجل محذوف نهائيا',
    'تم محو السجل نهائيا',
    'إغلاق السجل نهائيا'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['extended paternity leave',
    'long paternity leave',
    'extended vaterschaftsurlaub',
    'long vaterschaftsurlaub',
    'extended väterurlaub', 'long väterurlaub',
    'إجازة أبوة ممتدة', 'إجازة أبوة طويلة',
    'إجازة الأبوة الممتدة', 'إجازة الأبوة الطويلة'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  // neighbors: already held, negatives stay
  for (const s of ['paternity leave', 'vaterschaftsurlaub',
    'väterurlaub', 'directory permanently deleted',
    'long maternity leave'])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'registry permanently deleted' },
      { id: 's2', name: 'B', status: 'حذف السجل نهائيا' },
      { id: 's3', name: 'C', status: 'extended paternity leave' },
      { id: 's4', name: 'D', status: 'long paternity leave' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: cib/qnb/nbe/banquemisr *Account already
//    stripped; *Acct/*Number/*AcctNumber/*AcctNo/
//    *BankAccount/*BankAcct/*BankNumber/
//    *BankBankAccount survived. Plain bank keys and
//    *Name anchored/stay.
{
  const banks = ['cib', 'qnb', 'nbe', 'banquemisr',
    'banqueMisr', 'banque_misr'];
  const suffixes = ['Acct', 'Number', 'AcctNumber',
    'AcctNo', 'BankAccount', 'BankAcct', 'BankNumber',
    'BankBankAccount'];
  const keys = banks.flatMap((b) => suffixes.map((s) => `${b}${s}`));
  const obj: any = { name: 'keep', accountName: 'keep',
    cib: 'keep', qnb: 'keep', sessionNumber: 'keep' };
  keys.forEach((k) => { obj[k] = 'x'; });
  obj.cibName = 'keep'; obj.qnbName = 'keep';
  obj.banquemisrName = 'keep';
  const out: any = stripCreds(obj);
  for (const k of keys)
    assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.cibName, 'keep');
  assert.equal(out.qnbName, 'keep');
  assert.equal(out.banquemisrName, 'keep');
  assert.equal(out.accountName, 'keep');
  assert.equal(out.cib, 'keep');
  assert.equal(out.sessionNumber, 'keep');
  for (const b of banks)
    assert.ok(!(`${b}Account` in stripCreds({ [`${b}Account`]: 'x' })), b);
}

// 3) MCP free text: gefrierschrank zugang/schluessel
//    (plus gefrierschränke schlüssel, kennzahl,
//    entsperrpin, pin-nummer/pin nummer/code nummer,
//    kühlschrank zugang/schluessel) leaked whole
//    (gefrierschrank pin/code/schlüssel/passwort held);
//    ann taylor/anntaylorloft/loftann/loftoutlet/
//    loft outlet/anntaylorfactory/ann-taylor-factory/
//    ann taylor factory/loftfactory leaked scheme-less
//    (anntaylor/ann-taylor/loft held).
{
  for (const t of ['gefrierschrank zugang',
    'gefrierschrankzugang', 'gefrierschrank-zugang',
    'gefrierschrank schluessel',
    'gefrierschrankschluessel',
    'gefrierschrank-schluessel',
    'gefrierschränke schlüssel',
    'gefrierschränkeschlüssel',
    'gefrierschrank kennzahl', 'gefrierschrankkennzahl',
    'gefrierschrank entsperrpin',
    'gefrierschrankentsperrpin',
    'gefrierschrank pin-nummer',
    'gefrierschrank pin nummer',
    'gefrierschrank code nummer',
    'kühlschrank zugang', 'kühlschrankzugang',
    'kühlschrank schluessel', 'kühlschrankschluessel'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
      `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('gefrierschrank zugang is required'),
    'gefrierschrank zugang is required');
  for (const t of ['gefrierschrank pin',
    'gefrierschrank code', 'gefrierschrank schlüssel',
    'gefrierschrankpasswort', 'gefrierschrankpin'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)), t);
  const hosts = ['ann taylor.com/abdo',
    'anntaylorloft.com/abdo', 'loftann.com/abdo',
    'loftoutlet.com/abdo', 'loft outlet.com/abdo',
    'anntaylorfactory.com/abdo',
    'ann-taylor-factory.com/abdo',
    'ann taylor factory.com/abdo',
    'loftfactory.com/abdo', 'the loft.com/abdo',
    // neighbors already covered
    'anntaylor.com/abdo', 'ann-taylor.com/abdo',
    'loft.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope تسعة
//    وثلاثون/وثلاثين/وتلاتين يوما, thirty nine days,
//    neununddreißig Tage undefined (thirty eight days /
//    ثمانية وثلاثون يوما already held).
{
  const full = ['تسعة وثلاثون يوما', 'تسعة وثلاثين يوما',
    'تسعة وتلاتين يوما', 'تسع وثلاثون يوما',
    'thirty nine days', 'thirty-nine days',
    'neununddreißig tage', 'neununddreissig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  // neighbors already held
  assert.equal(normalizeAbsenceScope('ثمانية وثلاثون يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('thirty eight days'), 'full_day');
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
//    المحتوى التدريبي never matched (مصاريف/تكاليف
//    المنهج التدريبي already matched).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases = ['مصاريف المحتوى التدريبي',
    'تكاليف المحتوى التدريبي',
    'نفقات المحتوى التدريبي',
    'مصروفات المحتوى التدريبي'];
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  for (const q of ['مصاريف المنهج التدريبي',
    'تكاليف المنهج التدريبي'])
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
}

// 6) CSV: Bengali digits U+09E6–09EF split the row
//    unquoted into a fresh formula cell / hid a
//    leading formula starter. ICS: U+1ED3E–1EDFF
//    checked — unassigned tail after Ottoman Siyaq
//    (assigned U+1ED01–1ED3D, Arabic Mathematical
//    U+1EE00+ stay), survived as blank spoofing.
{
  for (let cp = 0x09E6; cp <= 0x09EF; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0x1ED3E, 0x1ED80, 0x1EDFF])
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  for (const cp of [0x1ED01, 0x1ED3D, 0x1EE00]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`,
      cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: pickle(s)/pickled cucumber,
//    tomato slice(s), red/white/yellow onion(s),
//    onion slice(s) typed plain read as wrong
//    password (🥒 cucumber(s), 🍅 tomato(es), 🧅
//    onion(s) held).
{
  const words: Array<[string, string]> = [
    ['🥒', 'pickle'], ['🥒', 'pickles'],
    ['🥒', 'pickled cucumber'],
    ['🍅', 'tomato slice'], ['🍅', 'tomato slices'],
    ['🧅', 'red onion'], ['🧅', 'red onions'],
    ['🧅', 'white onion'], ['🧅', 'white onions'],
    ['🧅', 'yellow onion'], ['🧅', 'yellow onions'],
    ['🧅', 'onion slice'], ['🧅', 'onion slices'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🥒', 'cucumber'],
    ['🥒', 'cucumbers'], ['🍅', 'tomato'],
    ['🍅', 'tomatoes'], ['🧅', 'onion'],
    ['🧅', 'onions']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts bare ظهيرة
//    (and في/وقت/عند ظهيرة) fell back to "now"
//    (noon-ish, like الظهيرة); عند/مع حلول منتصف
//    الليل and kin fell back (night-ish, like عند
//    حلول الليل). Neighbors held. Impossible forms
//    must still fall back.
{
  const fb = 12345;
  const noon = ['ظهيرة', 'في الظهيرة', 'في ظهيرة',
    'وقت ظهيرة', 'عند ظهيرة'];
  for (const s of noon) {
    assert.equal(parseUpdatedAt(`2025-12-21 6:30 ${s}`, fb),
      new Date(2025, 11, 21, 18, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`21.12.2025 6:30 ${s}`, fb),
      new Date(2025, 11, 21, 18, 30).getTime(), s);
  }
  const night = ['عند حلول منتصف الليل',
    'مع حلول منتصف الليل', 'عند منتصف الليل',
    'وقت منتصف الليل', 'حلول منتصف الليل',
    'في منتصف الليل'];
  for (const s of night) {
    assert.equal(parseUpdatedAt(`2025-12-21 6:30 ${s}`, fb),
      new Date(2025, 11, 21, 18, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`21.12.2025 6:30 ${s}`, fb),
      new Date(2025, 11, 21, 18, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`2025-12-21 12:30 ${s}`, fb),
      new Date(2025, 11, 21, 0, 30).getTime(), s);
  }
  for (const s of ['الظهيرة', 'عند حلول الظهيرة',
    'عند حلول الليل', 'مع حلول الليل'])
    assert.equal(parseUpdatedAt(`2025-12-21 6:30 ${s}`, fb),
      new Date(2025, 11, 21, 18, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 ظهيرة', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 عند حلول منتصف الليل', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round89SettingsMcp20261221: all checks passed');
