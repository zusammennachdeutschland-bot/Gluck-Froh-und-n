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

/** Review23 ROUND83 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round83SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: database permanently deleted/
//    erased/wiped, تم حذف قاعدة البيانات نهائيا and kin
//    restored live; sabbatjahr / long sabbatical leave
//    restored active (extended sabbatical held); متأكد
//    مائة في المئة boolish neighbor held. Mirrored hod.
{
  const deleted = ['database permanently deleted',
    'database permanently erased', 'database permanently wiped',
    'تم حذف قاعدة البيانات نهائيا', 'حذف قاعدة البيانات نهائيا',
    'قاعدة البيانات محذوفة نهائيا', 'تم محو قاعدة البيانات نهائيا',
    'إغلاق قاعدة البيانات نهائيا'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['sabbatjahr', 'long sabbatical leave'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  // neighbors: already held, negatives stay
  for (const s of ['extended sabbatical', 'sabbatical leave'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  assert.equal(normalizeArchivedState(
    { deleted: 'متأكد مائة في المئة' }).deleted, true);
  assert.equal(isHodRecordDeleted({ deleted: 'متأكد مائة في المئة' }), true);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  assert.equal(normalizeArchivedState({ deleted: 'لا لا لا' }).deleted, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'database permanently deleted' },
      { id: 's2', name: 'B', status: 'تم حذف قاعدة البيانات نهائيا' },
      { id: 's3', name: 'C', status: 'long sabbatical leave' },
      { id: 's4', name: 'D', status: 'sabbatjahr' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: ellevest *Account survived
//    (goldmansachs/marcus/ally, sigfig/wealthsimple/
//    betterment already stripped); *Name anchored.
{
  const banks = ['ellevest', 'goldmansachs', 'marcus', 'ally'];
  const obj: any = { name: 'keep', accountName: 'keep' };
  banks.forEach((b) => {
    obj[`${b}Account`] = 'x'; obj[`${b}Name`] = 'keep';
  });
  const out: any = stripCreds(obj);
  for (const b of banks) {
    assert.ok(!(`${b}Account` in out), `${b}Account stripped`);
    assert.equal(out[`${b}Name`], 'keep', b);
  }
  assert.equal(out.accountName, 'keep');
  for (const b of ['sigfig', 'wealthsimple', 'betterment'])
    assert.ok(!(`${b}Account` in stripCreds({ [`${b}Account`]: 'x' })), b);
}

// 3) MCP free text: mikrowellen-/kaffeemaschinen-
//    passwort/pin/schlüssel labels leaked whole
//    (herdpasswort already held); lane bryant/
//    lanebryant/catherines/avenue leaked scheme-less
//    (loft/anntaylor held).
{
  for (const t of ['mikrowellenpasswort', 'kaffeemaschinenpasswort',
    'mikrowellenpin', 'kaffeemaschinenpin',
    'mikrowellenschlüssel', 'kaffeemaschinenschlüssel',
    'mikrowellen schlüssel', 'kaffeemaschinen schlüssel'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
      `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('mikrowellenpasswort is required'),
    'mikrowellenpasswort is required');
  assert.ok(!/1234/.test(redactLinks('herdpasswort: 1234')));
  const hosts = ['lane bryant.com/abdo', 'lanebryant.com/abdo',
    'lane-bryant.com/abdo', 'catherines.com/abdo', 'avenue.com/abdo',
    // neighbors already covered
    'loft.com/abdo', 'anntaylor.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope تلاتة/
//    ثلاثة وثلاثون/وثلاثين/وتلاتين يوما, thirty three
//    days, dreiunddreißig Tage undefined (thirty two
//    days / اتنين وثلاثون يوما already held).
{
  const full = ['تلاتة وثلاثون يوما', 'ثلاثة وثلاثون يوما',
    'تلاتة وثلاثين يوما', 'ثلاثة وثلاثين يوما',
    'تلاتة وتلاتين يوما',
    'thirty three days', 'thirty-three days',
    'dreiunddreißig tage', 'dreiunddreissig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  // neighbors already held
  assert.equal(normalizeAbsenceScope('اتنين وثلاثون يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('thirty two days'), 'full_day');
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
//    keyword strings: مصاريف التدريب/تكاليف التدريب
//    never matched (مصاريف التعليم already matched).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases = ['مصاريف التدريب', 'تكاليف التدريب'];
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  for (const q of ['مصاريف التعليم', 'مصروفات التعليم'])
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
}

// 6) CSV: Tamil vowel-sign marks U+0BBE–0BCD —
//    assigned marks already safe, but the unassigned
//    gaps U+0BC3–0BC5 split the row unquoted into a
//    fresh formula cell / hid a leading formula
//    starter. ICS: Mende Kikakui checked — assigned
//    U+1E800–1E8C4 + U+1E8C7–1E8D6 stay; unassigned
//    U+1E8C5, U+1E8C6, U+1E8D7–1E8FF survived as
//    blank spoofing.
{
  for (let cp = 0x0BBE; cp <= 0x0BCD; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0x1E8C5, 0x1E8C6, 0x1E8D7, 0x1E8FF])
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  for (const cp of [0x1E800, 0x1E8C4, 0x1E8C7, 0x1E8D6]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`,
      cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: potato-fruit/potatoes, sweet-
//    potato-fruit/sweet potatoes/sweetpotato, cucumber-
//    fruit/cucumbers, lettuce-fruit/lettuces typed
//    plain read as wrong password (🥔 potato,
//    🍠 sweet potato, 🥒 cucumber, 🥬 lettuce held).
{
  const words: Array<[string, string]> = [
    ['🥔', 'potato fruit'], ['🥔', 'potatoes'],
    ['🍠', 'sweet potato fruit'], ['🍠', 'sweet potatoes'],
    ['🍠', 'sweetpotato'],
    ['🥒', 'cucumber fruit'], ['🥒', 'cucumbers'],
    ['🥬', 'lettuce fruit'], ['🥬', 'lettuces'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🥔', 'potato'],
    ['🍠', 'sweet potato'], ['🥒', 'cucumber'],
    ['🥬', 'lettuce']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts عند/مع
//    حلول الصباح fell back to "now" (AM), عند/مع
//    حلول الظهر fell back (noon-ish). Neighbors
//    عند حلول الفجر (AM), عند الظهر (noon-ish) held.
//    Impossible forms must still fall back.
{
  const fb = 12345;
  const am = ['عند حلول الصباح', 'مع حلول الصباح'];
  for (const s of am)
    assert.equal(parseUpdatedAt(`2025-12-21 6:30 ${s}`, fb),
      new Date(2025, 11, 21, 6, 30).getTime(), s);
  const noon = ['عند حلول الظهر', 'مع حلول الظهر'];
  for (const s of noon) {
    assert.equal(parseUpdatedAt(`2025-12-21 12:30 ${s}`, fb),
      new Date(2025, 11, 21, 12, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`2025-12-21 6:30 ${s}`, fb),
      new Date(2025, 11, 21, 18, 30).getTime(), s);
  }
  assert.equal(parseUpdatedAt('2025-12-21 6:30 عند حلول الفجر', fb),
    new Date(2025, 11, 21, 6, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 12:30 عند الظهر', fb),
    new Date(2025, 11, 21, 12, 30).getTime());
  assert.equal(parseUpdatedAt('21.12.2025 6:30 عند حلول الصباح', fb),
    new Date(2025, 11, 21, 6, 30).getTime());
  assert.equal(parseUpdatedAt('21.12.2025 12:30 عند حلول الظهر', fb),
    new Date(2025, 11, 21, 12, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 13:30 عند حلول الصباح', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 عند حلول الظهر', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round83SettingsMcp20261221: all checks passed');
