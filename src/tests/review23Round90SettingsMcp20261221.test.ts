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

/** Review23 ROUND90 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round90SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: record permanently
//    deleted/removed, تم مسح/مسح السجل نهائيا, السجل
//    ممسوح نهائيا, تم إتلاف/إلغاء السجل نهائيا and
//    نهائياً spellings restored live (record
//    permanently erased/wiped, تم حذف السجل نهائيا
//    held); father leave, extended/long/long-term
//    father leave, long-term/long term paternity
//    leave, (extended/long) vaterurlaub, إجازة
//    أبوة/الأبوة طويلة الأمد restored active
//    (extended paternity leave held). Mirrored hod.
{
  const deleted = ['record permanently deleted',
    'record permanently removed',
    'records permanently deleted',
    'تم مسح السجل نهائيا', 'مسح السجل نهائيا',
    'السجل ممسوح نهائيا', 'تم إتلاف السجل نهائيا',
    'تم إلغاء السجل نهائيا', 'إلغاء السجل نهائيا',
    'تم حذف السجل نهائياً', 'حذف السجل نهائياً',
    'السجل محذوف نهائياً', 'تم محو السجل نهائياً',
    'إغلاق السجل نهائياً'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['father leave', 'extended father leave',
    'long father leave', 'long-term father leave',
    'long term father leave', 'long-term paternity leave',
    'long term paternity leave', 'vaterurlaub',
    'extended vaterurlaub', 'long vaterurlaub',
    'إجازة أبوة طويلة الأمد', 'إجازة الأبوة طويلة الأمد',
    'إجازة الأب الممتدة', 'إجازة الأب الطويلة'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  // neighbors: already held, negatives stay
  for (const s of ['record permanently erased',
    'record permanently wiped', 'تم حذف السجل نهائيا',
    'extended paternity leave', 'paternity leave'])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'record permanently deleted' },
      { id: 's2', name: 'B', status: 'تم مسح السجل نهائيا' },
      { id: 's3', name: 'C', status: 'extended father leave' },
      { id: 's4', name: 'D', status: 'long-term paternity leave' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: misr/ahly/aaib/fab (plus alahly/
//    bankmisr) *Account/*Acct/*Number/*AcctNumber/
//    *AcctNo/*BankAccount/*BankAcct/*BankNumber/
//    *BankBankAccount survived (fabAccount/
//    alahlyAccount/bankMisrAccount held). Plain bank
//    keys and *Name anchored/stay.
{
  const banks = ['misr', 'ahly', 'aaib', 'fab',
    'alahly', 'alAhly', 'bankMisr'];
  const suffixes = ['Account', 'Acct', 'Number',
    'AcctNumber', 'AcctNo', 'BankAccount', 'BankAcct',
    'BankNumber', 'BankBankAccount'];
  const keys = banks.flatMap((b) => suffixes.map((s) => `${b}${s}`));
  const obj: any = { name: 'keep', accountName: 'keep',
    misr: 'keep', ahly: 'keep', sessionNumber: 'keep' };
  keys.forEach((k) => { obj[k] = 'x'; });
  obj.misrName = 'keep'; obj.ahlyName = 'keep';
  obj.aaibName = 'keep'; obj.fabName = 'keep';
  const out: any = stripCreds(obj);
  for (const k of keys)
    assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.misrName, 'keep');
  assert.equal(out.ahlyName, 'keep');
  assert.equal(out.aaibName, 'keep');
  assert.equal(out.fabName, 'keep');
  assert.equal(out.accountName, 'keep');
  assert.equal(out.misr, 'keep');
  assert.equal(out.sessionNumber, 'keep');
}

// 3) MCP free text: kühlschrank kennzahl (plus
//    kuehlschrank kennzahl, kühlschränke kennzahl,
//    entsperrpin, pin-nummer/pin nummer/code nummer)
//    leaked whole (kühlschrank zugang/schluessel/pin/
//    passwort held); loft-outlet/anntayloroutlet/
//    ann-taylor-outlet/ann taylor outlet/
//    theloftoutlet/loftoutletstore/
//    anntaylorloftoutlet/loftclearance/
//    anntaylorclearance leaked scheme-less
//    (loftoutlet/loft outlet/loft held).
{
  for (const t of ['kühlschrank kennzahl',
    'kühlschrankkennzahl', 'kühlschrank-kennzahl',
    'kuehlschrank kennzahl', 'kuehlschrankkennzahl',
    'kühlschränke kennzahl',
    'kühlschrank entsperrpin',
    'kühlschrankentsperrpin',
    'kühlschrank pin-nummer',
    'kühlschrank pin nummer',
    'kühlschrank code nummer'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
      `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('kühlschrank kennzahl is required'),
    'kühlschrank kennzahl is required');
  for (const t of ['kühlschrank zugang',
    'kühlschrank schluessel', 'kühlschrank pin',
    'kühlschrankpasswort'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)), t);
  const hosts = ['loft-outlet.com/abdo',
    'anntayloroutlet.com/abdo',
    'ann-taylor-outlet.com/abdo',
    'ann taylor outlet.com/abdo',
    'theloftoutlet.com/abdo',
    'loftoutletstore.com/abdo',
    'anntaylorloftoutlet.com/abdo',
    'loftclearance.com/abdo',
    'anntaylorclearance.com/abdo',
    // neighbors already covered
    'loftoutlet.com/abdo', 'loft outlet.com/abdo',
    'loft.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope أربعون/
//    أربعين/اربعون/اربعين يوما, forty days, vierzig
//    Tage undefined (تسعة وثلاثون يوما already held).
{
  const full = ['أربعون يوما', 'أربعين يوما',
    'اربعون يوما', 'اربعين يوما',
    'forty days', 'forty-days', 'vierzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  // neighbors already held
  assert.equal(normalizeAbsenceScope('تسعة وثلاثون يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('thirty nine days'), 'full_day');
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
//    المادة التدريبية/الدورة التدريبية/المحتوى
//    التعليمي never matched (مصاريف المحتوى
//    التدريبي already matched).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases = ['مصاريف المادة التدريبية',
    'تكاليف المادة التدريبية',
    'نفقات المادة التدريبية',
    'مصروفات المادة التدريبية',
    'مصاريف الدورة التدريبية',
    'تكاليف الدورة التدريبية',
    'نفقات الدورة التدريبية',
    'مصروفات الدورة التدريبية',
    'مصاريف المحتوى التعليمي',
    'تكاليف المحتوى التعليمي',
    'نفقات المحتوى التعليمي',
    'مصروفات المحتوى التعليمي'];
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المحتوى التدريبي'));
}

// 6) CSV: Devanagari digits U+0966–096F (next script
//    after Bengali in the sweep) split the row
//    unquoted into a fresh formula cell / hid a
//    leading formula starter. ICS: unassigned gaps
//    inside Arabic Mathematical U+1EE00–1EFFF
//    survived as blank spoofing (assigned letters
//    incl. U+1EE00/U+1EEF0–1EEF1 stay).
{
  for (let cp = 0x0966; cp <= 0x096F; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0x1EE04, 0x1EE20, 0x1EE23, 0x1EE25,
    0x1EE26, 0x1EE28, 0x1EE33, 0x1EE38, 0x1EE3A,
    0x1EE3C, 0x1EE41, 0x1EE43, 0x1EE46, 0x1EE48,
    0x1EE4A, 0x1EE4C, 0x1EE50, 0x1EE53, 0x1EE55,
    0x1EE56, 0x1EE58, 0x1EE5A, 0x1EE5C, 0x1EE5E,
    0x1EE60, 0x1EE63, 0x1EE65, 0x1EE66, 0x1EE6B,
    0x1EE73, 0x1EE78, 0x1EE7D, 0x1EE7F, 0x1EE8A,
    0x1EE9C, 0x1EEA0, 0x1EEA4, 0x1EEAA, 0x1EEBC,
    0x1EEEF, 0x1EEF2, 0x1EFFF])
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  for (const cp of [0x1EE00, 0x1EE03, 0x1EE05, 0x1EEF0,
    0x1EEF1]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`,
      cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: garlic clove(s)/head(s),
//    roasted/fresh garlic, garlic slice(s), ginger
//    root(s), fresh/ground/powdered ginger, ginger
//    slice(s)/powder, gingers typed plain read as
//    wrong password (🧄 garlic/garlic bulb, 🫚
//    ginger held).
{
  const words: Array<[string, string]> = [
    ['🧄', 'garlic clove'], ['🧄', 'garlic cloves'],
    ['🧄', 'garlic head'], ['🧄', 'garlic heads'],
    ['🧄', 'roasted garlic'], ['🧄', 'fresh garlic'],
    ['🧄', 'garlic slice'], ['🧄', 'garlic slices'],
    ['🫚', 'ginger root'], ['🫚', 'ginger roots'],
    ['🫚', 'fresh ginger'], ['🫚', 'ground ginger'],
    ['🫚', 'powdered ginger'], ['🫚', 'ginger powder'],
    ['🫚', 'ginger slice'], ['🫚', 'ginger slices'],
    ['🫚', 'gingers'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🧄', 'garlic'],
    ['🧄', 'garlic bulb'], ['🧄', 'garlics'],
    ['🫚', 'ginger']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول
//    الفجر/في الفجر/وقت حلول الفجر/عند حلول فجر/
//    مع حلول فجر/في حلول الفجر/bare فجر fell back
//    to "now" (AM-ish, like عند/مع حلول الفجر).
//    Neighbors held. Impossible forms must still
//    fall back.
{
  const fb = 12345;
  const dawn = ['حلول الفجر', 'في الفجر',
    'وقت حلول الفجر', 'عند حلول فجر',
    'مع حلول فجر', 'في حلول الفجر', 'فجر'];
  for (const s of dawn) {
    assert.equal(parseUpdatedAt(`2025-12-21 6:30 ${s}`, fb),
      new Date(2025, 11, 21, 6, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`21.12.2025 6:30 ${s}`, fb),
      new Date(2025, 11, 21, 6, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`2025-12-21 12:30 ${s}`, fb),
      new Date(2025, 11, 21, 0, 30).getTime(), s);
  }
  for (const s of ['عند حلول الفجر', 'مع حلول الفجر',
    'عند الفجر', 'وقت الفجر', 'عند حلول الليل'])
    assert.equal(parseUpdatedAt(`2025-12-21 6:30 ${s}`, fb),
      s === 'عند حلول الليل'
        ? new Date(2025, 11, 21, 18, 30).getTime()
        : new Date(2025, 11, 21, 6, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول الفجر', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 فجر', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round90SettingsMcp20261221: all checks passed');
