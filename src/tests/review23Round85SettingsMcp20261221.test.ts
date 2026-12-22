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

/** Review23 ROUND85 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round85SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: snapshot permanently deleted/
//    erased/wiped, تم حذف اللقطة نهائيا and kin restored
//    live; (extended/long) caregiving leave restored
//    active (pflegeurlaub/betreuungsurlaub, extended
//    care leave held); مؤكد/أكيد مئة/مائة بالمئة boolish
//    restored live (مؤكد مئة في المئة held).
//    Mirrored hod.
{
  const deleted = ['snapshot permanently deleted',
    'snapshot permanently erased', 'snapshot permanently wiped',
    'تم حذف اللقطة نهائيا',
    'حذف اللقطة نهائيا',
    'اللقطة محذوفة نهائيا',
    'تم محو اللقطة نهائيا',
    'إغلاق اللقطة نهائيا'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['caregiving leave', 'extended caregiving leave',
    'long caregiving leave'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  // neighbors: already held, negatives stay
  for (const s of ['pflegeurlaub', 'betreuungsurlaub',
    'extended care leave'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['مؤكد مئة بالمئة', 'أكيد مئة بالمئة',
    'مؤكد مائة بالمئة', 'أكيد مائة بالمئة']) {
    assert.equal(normalizeArchivedState({ deleted: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ deleted: s }), true, `hod ${s}`);
  }
  assert.equal(normalizeArchivedState({ deleted: 'مؤكد مئة في المئة' }).deleted, true);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  assert.equal(normalizeArchivedState({ deleted: 'لا لا لا' }).deleted, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'snapshot permanently deleted' },
      { id: 's2', name: 'B', status: 'تم حذف اللقطة نهائيا' },
      { id: 's3', name: 'C', status: 'extended caregiving leave' },
      { id: 's4', name: 'D', status: 'betreuungsurlaub' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: firsthorizon/synovus/webster/
//    oldnational *Account survived (regions/
//    fifththird/keybank/pnc already stripped);
//    *Name anchored.
{
  const banks = ['firsthorizon', 'synovus', 'webster', 'oldnational'];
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
  for (const b of ['regions', 'fifththird', 'keybank', 'pnc',
    'suntrust'])
    assert.ok(!(`${b}Account` in stripCreds({ [`${b}Account`]: 'x' })), b);
}

// 3) MCP free text: staubsauger-/bügeleisen-
//    passwort/pin/schlüssel labels leaked whole
//    (toasterpin already held); journeys/vans/
//    converse leaked scheme-less (zumiez/tillys/
//    buckle held).
{
  for (const t of ['staubsaugerpasswort', 'bügeleisenpasswort',
    'staubsaugerpin', 'bügeleisenpin',
    'staubsaugerschlüssel', 'bügeleisenschlüssel',
    'staubsauger schlüssel', 'bügeleisen schlüssel'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
      `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('staubsaugerpasswort is required'),
    'staubsaugerpasswort is required');
  assert.ok(!/1234/.test(redactLinks('toasterpin: 1234')));
  const hosts = ['journeys.com/abdo', 'vans.com/abdo',
    'converse.com/abdo',
    // neighbors already covered
    'zumiez.com/abdo', 'tillys.com/abdo', 'buckle.com/abdo',
    'torrid.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope خمسة
//    وثلاثون/وثلاثين/وتلاتين يوما, thirty five days,
//    fünfunddreißig Tage undefined (thirty four
//    days / أربعة وثلاثون يوما already held).
{
  const full = ['خمسة وثلاثون يوما', 'خمسة وثلاثين يوما',
    'خمسة وتلاتين يوما',
    'thirty five days', 'thirty-five days',
    'fünfunddreißig tage', 'fuenfunddreissig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  // neighbors already held
  assert.equal(normalizeAbsenceScope('أربعة وثلاثون يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('thirty four days'), 'full_day');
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
//    keyword strings: مصاريف الكورس/تكاليف الكورس
//    never matched (مصاريف/تكاليف الكورسات and
//    نفقات/مصروفات التدريب already matched).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases = ['مصاريف الكورس', 'تكاليف الكورس'];
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  for (const q of ['مصاريف الكورسات', 'تكاليف الكورسات',
    'نفقات التدريب', 'مصروفات التدريب'])
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
}

// 6) CSV: Sinhala vowel-sign marks U+0DCF–0DDF —
//    assigned marks already safe, but the unassigned
//    gaps U+0DD5, U+0DD7 split the row unquoted into
//    a fresh formula cell / hid a leading formula
//    starter. ICS: U+1E960–1E9FF checked — wholly
//    unassigned (after Adlam U+1E900–1E95F), survived
//    as blank spoofing; assigned Adlam stays.
{
  for (let cp = 0x0DCF; cp <= 0x0DDF; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0x1E960, 0x1E980, 0x1E9A0, 0x1E9FF])
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  for (const cp of [0x1E900, 0x1E94B, 0x1E950, 0x1E959,
    0x1E95E, 0x1E95F]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`,
      cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: mushrooms/mushroom-fruit,
//    peanuts/peanut-fruit/groundnut(s), chestnuts/
//    chestnut-fruit typed plain read as wrong
//    password (🍄 mushroom, 🥜 peanut, 🌰 chestnut,
//    🥒 cucumber, 🥬 lettuce, 🥦 broccoli held).
{
  const words: Array<[string, string]> = [
    ['🍄', 'mushrooms'], ['🍄', 'mushroom fruit'],
    ['🥜', 'peanuts'], ['🥜', 'peanut fruit'],
    ['🥜', 'groundnut'], ['🥜', 'groundnuts'],
    ['🌰', 'chestnuts'], ['🌰', 'chestnut fruit'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🍄', 'mushroom'],
    ['🥜', 'peanut'], ['🌰', 'chestnut'],
    ['🥒', 'cucumber'], ['🥬', 'lettuce'],
    ['🥦', 'broccoli']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts عند/مع
//    حلول الصبح fell back to "now" (AM). Neighbors
//    عند حلول الفجر/مع حلول النهار (AM), مع حلول
//    العصر (PM) held. Impossible forms must still
//    fall back.
{
  const fb = 12345;
  const am = ['عند حلول الصبح', 'مع حلول الصبح'];
  for (const s of am)
    assert.equal(parseUpdatedAt(`2025-12-21 6:30 ${s}`, fb),
      new Date(2025, 11, 21, 6, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 6:30 عند حلول الفجر', fb),
    new Date(2025, 11, 21, 6, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 6:30 مع حلول النهار', fb),
    new Date(2025, 11, 21, 6, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 6:30 مع حلول العصر', fb),
    new Date(2025, 11, 21, 18, 30).getTime());
  assert.equal(parseUpdatedAt('21.12.2025 6:30 عند حلول الصبح', fb),
    new Date(2025, 11, 21, 6, 30).getTime());
  assert.equal(parseUpdatedAt('21.12.2025 6:30 مع حلول الصبح', fb),
    new Date(2025, 11, 21, 6, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 13:30 عند حلول الصبح', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round85SettingsMcp20261221: all checks passed');
