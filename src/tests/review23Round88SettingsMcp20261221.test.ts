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

/** Review23 ROUND88 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round88SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: directory permanently
//    deleted/erased/wiped, تم حذف الدليل نهائيا and kin
//    restored live; long maternity leave, extended/long
//    mutterschaftsurlaub/mutterschutz, إجازة أمومة/وضع
//    ممتدة restored active (extended maternity leave,
//    mutterschaftsurlaub/mutterschutz held). Mirrored hod.
{
  const deleted = ['directory permanently deleted',
    'directory permanently erased',
    'directory permanently wiped',
    'تم حذف الدليل نهائيا',
    'حذف الدليل نهائيا',
    'الدليل محذوف نهائيا',
    'تم محو الدليل نهائيا',
    'إغلاق الدليل نهائيا'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['long maternity leave',
    'extended mutterschaftsurlaub',
    'long mutterschaftsurlaub',
    'extended mutterschutz', 'long mutterschutz',
    'إجازة أمومة ممتدة', 'إجازة وضع ممتدة'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  // neighbors: already held, negatives stay
  for (const s of ['extended maternity leave', 'maternity leave',
    'mutterschaftsurlaub', 'mutterschutz',
    'folder permanently deleted'])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'directory permanently deleted' },
      { id: 's2', name: 'B', status: 'تم حذف الدليل نهائيا' },
      { id: 's3', name: 'C', status: 'long maternity leave' },
      { id: 's4', name: 'D', status: 'extended maternity leave' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: bmo/tdbank/rbc/scotiabank *Account and
//    *BankAccount already stripped; *Acct/*Number/
//    *AcctNumber/*AcctNo/*BankAcct/*BankNumber/
//    *BankBankAccount and scotiaAccount survived.
//    Plain bank keys and *Name anchored/stay.
{
  const keys = ['bmoAcct', 'bmoNumber', 'bmoAcctNumber',
    'bmoAcctNo', 'bmoBankAcct', 'bmoBankNumber',
    'bmoBankBankAccount', 'tdbankAcct', 'tdbankNumber',
    'tdBankAcct', 'tdBankNumber', 'tdAcct', 'tdAcctNumber',
    'rbcAcct', 'rbcNumber', 'rbcBankAcct', 'rbcBankNumber',
    'scotiabankAcct', 'scotiabankNumber',
    'scotiabankBankAcct', 'scotiabankBankNumber',
    'scotiaAccount', 'scotiaAcct'];
  const obj: any = { name: 'keep', accountName: 'keep',
    bmo: 'keep', rbc: 'keep', sessionNumber: 'keep' };
  keys.forEach((k) => { obj[k] = 'x'; });
  obj.bmoName = 'keep'; obj.rbcName = 'keep';
  const out: any = stripCreds(obj);
  for (const k of keys)
    assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.bmoName, 'keep');
  assert.equal(out.rbcName, 'keep');
  assert.equal(out.accountName, 'keep');
  assert.equal(out.bmo, 'keep');
  assert.equal(out.sessionNumber, 'keep');
  for (const b of ['bmo', 'tdbank', 'tdBank', 'rbc',
    'scotiabank'])
    assert.ok(!(`${b}Account` in stripCreds({ [`${b}Account`]: 'x' })), b);
}

// 3) MCP free text: kühlschrank code spellings (plus
//    kühlschränke/kuehlschrank code/schlüssel and
//    gefrierschrank code/schlüssel/passwort/pin) leaked
//    whole (kühlschrank schlüssel/passwort/pin held);
//    j-crew/j crew/jcrewfactory, banana-republic/
//    banana republic/bananarepublicfactory, gapinc/
//    gap-inc/gap inc, old-navy/old navy leaked
//    scheme-less (jcrew/bananarepublic/gap/oldnavy held).
{
  for (const t of ['kühlschrank code', 'kühlschrankcode',
    'kühlschrank-code', 'kühlschränke code',
    'kühlschränke schlüssel', 'kuehlschrank code',
    'kuehlschrankcode', 'kuehlschrank schlüssel',
    'gefrierschrank code', 'gefrierschrankcode',
    'gefrierschrank-code', 'gefrierschrank schlüssel',
    'gefrierschrankschlüssel', 'gefrierschrankpasswort',
    'gefrierschrankpin'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
      `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('kühlschrank code is required'),
    'kühlschrank code is required');
  for (const t of ['kühlschrank schlüssel',
    'kühlschrankpasswort', 'kühlschrankpin'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)), t);
  const hosts = ['j-crew.com/abdo', 'j crew.com/abdo',
    'jcrewfactory.com/abdo', 'banana-republic.com/abdo',
    'banana republic.com/abdo',
    'bananarepublicfactory.com/abdo', 'gapinc.com/abdo',
    'gap-inc.com/abdo', 'gap inc.com/abdo',
    'old-navy.com/abdo', 'old navy.com/abdo',
    // neighbors already covered
    'jcrew.com/abdo', 'bananarepublic.com/abdo',
    'gap.com/abdo', 'oldnavy.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope تمانية/
//    ثمانية وثلاثون/وثلاثين/وتلاتين يوما, thirty eight
//    days, achtunddreißig Tage undefined (thirty seven
//    days / سبعة وثلاثون يوما already held).
{
  const full = ['تمانية وثلاثون يوما', 'ثمانية وثلاثون يوما',
    'تمانية وثلاثين يوما', 'ثمانية وثلاثين يوما',
    'تمانية وتلاتين يوما',
    'thirty eight days', 'thirty-eight days',
    'achtunddreißig tage', 'achtunddreissig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  // neighbors already held
  assert.equal(normalizeAbsenceScope('سبعة وثلاثون يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('thirty seven days'), 'full_day');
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
//    المنهج التدريبي never matched (مصاريف/تكاليف
//    البرنامج التدريبي already matched).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases = ['مصاريف المنهج التدريبي',
    'تكاليف المنهج التدريبي',
    'نفقات المنهج التدريبي',
    'مصروفات المنهج التدريبي'];
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  for (const q of ['مصاريف البرنامج التدريبي',
    'تكاليف البرنامج التدريبي'])
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
}

// 6) CSV: Gurmukhi digits U+0A66–0A6F split the row
//    unquoted into a fresh formula cell / hid a
//    leading formula starter. ICS: U+1ECB5–1ED00
//    checked — unassigned tail after Indic Siyaq
//    (assigned U+1EC71–1ECB4, Ottoman U+1ED01+ stay),
//    survived as blank spoofing.
{
  for (let cp = 0x0A66; cp <= 0x0A6F; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0x1ECB5, 0x1ECBF, 0x1ECC0, 0x1ED00])
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  for (const cp of [0x1EC70, 0x1EC71, 0x1ECB4, 0x1ED01]) {
    const d = String.fromCodePoint(cp);
    if (cp === 0x1EC70) {
      assert.equal(escapeIcsText(`a${d}b`), 'ab', cp.toString(16));
    } else {
      assert.equal(escapeIcsText(`a${d}b`), `a${d}b`,
        cp.toString(16));
    }
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: green cucumber/cucumber
//    slice(s), green/black olive(s)/olive branch,
//    red/cherry tomato(es) typed plain read as wrong
//    password (🥒 cucumber(s), 🫒 olive(s), 🍅
//    tomato(es) held).
{
  const words: Array<[string, string]> = [
    ['🥒', 'green cucumber'], ['🥒', 'cucumber slice'],
    ['🥒', 'cucumber slices'],
    ['🫒', 'green olive'], ['🫒', 'green olives'],
    ['🫒', 'black olive'], ['🫒', 'black olives'],
    ['🫒', 'olive branch'],
    ['🍅', 'red tomato'], ['🍅', 'red tomatoes'],
    ['🍅', 'cherry tomato'], ['🍅', 'cherry tomatoes'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🥒', 'cucumber'],
    ['🥒', 'cucumbers'], ['🫒', 'olive'],
    ['🫒', 'olives'], ['🍅', 'tomato'],
    ['🍅', 'tomatoes']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts عند/مع
//    حلول الظهيرة/منتصف النهار (and الظهيرة/وقت/
//    عند الظهيرة) fell back to "now" (noon-ish, like
//    عند/مع حلول الظهر). Neighbors held. Impossible
//    forms must still fall back.
{
  const fb = 12345;
  const noon = ['عند حلول الظهيرة', 'مع حلول الظهيرة',
    'عند حلول منتصف النهار', 'مع حلول منتصف النهار',
    'الظهيرة', 'وقت الظهيرة', 'عند الظهيرة'];
  for (const s of noon) {
    assert.equal(parseUpdatedAt(`2025-12-21 6:30 ${s}`, fb),
      new Date(2025, 11, 21, 18, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`21.12.2025 6:30 ${s}`, fb),
      new Date(2025, 11, 21, 18, 30).getTime(), s);
  }
  for (const s of ['عند حلول الظهر', 'مع حلول الظهر',
    'عند حلول الغروب', 'مع حلول الغروب'])
    assert.equal(parseUpdatedAt(`2025-12-21 6:30 ${s}`, fb),
      new Date(2025, 11, 21, 18, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 عند حلول الظهيرة', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round88SettingsMcp20261221: all checks passed');
