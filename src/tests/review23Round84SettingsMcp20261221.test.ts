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

/** Review23 ROUND84 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round84SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: backup permanently deleted/
//    erased/wiped, تم حذف النسخة الاحتياطية نهائيا and
//    kin restored live; extended/long childcare leave
//    restored active (kinderurlaub/elternurlaub/
//    childcare leave held); أكيد/مؤكد مئة في المئة
//    boolish restored live (أكيد مائة في المئة held).
//    Mirrored hod.
{
  const deleted = ['backup permanently deleted',
    'backup permanently erased', 'backup permanently wiped',
    'تم حذف النسخة الاحتياطية نهائيا',
    'حذف النسخة الاحتياطية نهائيا',
    'النسخة الاحتياطية محذوفة نهائيا',
    'تم محو النسخة الاحتياطية نهائيا',
    'إغلاق النسخة الاحتياطية نهائيا'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['extended childcare leave', 'long childcare leave'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  // neighbors: already held, negatives stay
  for (const s of ['kinderurlaub', 'elternurlaub', 'childcare leave'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['أكيد مئة في المئة', 'مؤكد مئة في المئة',
    'أكيد مائة في المئة']) {
    assert.equal(normalizeArchivedState({ deleted: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ deleted: s }), true, `hod ${s}`);
  }
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  assert.equal(normalizeArchivedState({ deleted: 'لا لا لا' }).deleted, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'backup permanently deleted' },
      { id: 's2', name: 'B', status: 'تم حذف النسخة الاحتياطية نهائيا' },
      { id: 's3', name: 'C', status: 'extended childcare leave' },
      { id: 's4', name: 'D', status: 'kinderurlaub' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: suntrust/bbt/comerica/zions *Account
//    survived (discover/capitalone/citi/wellsfargo,
//    ellevest/goldmansachs/marcus/ally already
//    stripped); *Name anchored.
{
  const banks = ['suntrust', 'bbt', 'comerica', 'zions'];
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
  for (const b of ['discover', 'capitalone', 'citi', 'wellsfargo',
    'ellevest', 'goldmansachs', 'marcus', 'ally'])
    assert.ok(!(`${b}Account` in stripCreds({ [`${b}Account`]: 'x' })), b);
}

// 3) MCP free text: toaster-/wasserkocher-
//    passwort/pin/schlüssel labels leaked whole
//    (mikrowellenpin already held); torrid/hottopic/
//    boxlunch leaked scheme-less (lanebryant held).
{
  for (const t of ['toasterpasswort', 'wasserkocherpasswort',
    'toasterpin', 'wasserkocherpin',
    'toasterschlüssel', 'wasserkocherschlüssel',
    'toaster schlüssel', 'wasserkocher schlüssel'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
      `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('toasterpasswort is required'),
    'toasterpasswort is required');
  assert.ok(!/1234/.test(redactLinks('mikrowellenpin: 1234')));
  const hosts = ['torrid.com/abdo', 'hottopic.com/abdo',
    'hot-topic.com/abdo', 'hot topic.com/abdo',
    'boxlunch.com/abdo', 'box-lunch.com/abdo',
    'box lunch.com/abdo',
    // neighbors already covered
    'lanebryant.com/abdo', 'loft.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope أربعة/
//    اربعة وثلاثون/وثلاثين/وتلاتين يوما, thirty four
//    days, vierunddreißig Tage undefined (thirty
//    three days / ثلاثة وثلاثون يوما already held).
{
  const full = ['أربعة وثلاثون يوما', 'أربعة وثلاثين يوما',
    'اربعة وثلاثون يوما', 'اربعة وثلاثين يوما',
    'أربعة وتلاتين يوما',
    'thirty four days', 'thirty-four days',
    'vierunddreißig tage', 'vierunddreissig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  // neighbors already held
  assert.equal(normalizeAbsenceScope('ثلاثة وثلاثون يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('thirty three days'), 'full_day');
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
//    keyword strings: نفقات التدريب/مصروفات التدريب
//    never matched (مصاريف/تكاليف التدريب and
//    نفقات/مصروفات التعليم already matched).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases = ['نفقات التدريب', 'مصروفات التدريب'];
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  for (const q of ['مصاريف التدريب', 'تكاليف التدريب',
    'نفقات التعليم', 'مصروفات التعليم'])
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
}

// 6) CSV: Telugu vowel-sign marks U+0C3E–0C4C —
//    assigned marks already safe, but the unassigned
//    gaps U+0C45, U+0C49 split the row unquoted into
//    a fresh formula cell / hid a leading formula
//    starter. ICS: Adlam checked — assigned
//    U+1E900–1E94B + U+1E950–1E959 + U+1E95E–1E95F
//    stay; unassigned U+1E94C–1E94F, U+1E95A–1E95D
//    survived as blank spoofing.
{
  for (let cp = 0x0C3E; cp <= 0x0C4C; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0x1E94C, 0x1E94F, 0x1E95A, 0x1E95D])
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

// 7) Backup password: bell-pepper/bell peppers/
//    peppers/capsicum, garlics/garlic-fruit/bulb,
//    onions/onion-fruit typed plain read as wrong
//    password (🫑 pepper, 🧄 garlic, 🧅 onion,
//    🥦 broccoli held).
{
  const words: Array<[string, string]> = [
    ['🫑', 'bell pepper'], ['🫑', 'bell peppers'],
    ['🫑', 'bell pepper fruit'], ['🫑', 'peppers'],
    ['🫑', 'capsicum'],
    ['🧄', 'garlics'], ['🧄', 'garlic fruit'],
    ['🧄', 'garlic bulb'],
    ['🧅', 'onions'], ['🧅', 'onion fruit'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🫑', 'pepper'],
    ['🧄', 'garlic'], ['🧅', 'onion'],
    ['🥦', 'broccoli']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts عند/مع
//    حلول النهار fell back to "now" (AM), عند/مع
//    حلول العصر fell back (PM). Neighbors
//    عند حلول الصباح (AM), عند العصر (PM) held.
//    Impossible forms must still fall back.
{
  const fb = 12345;
  const am = ['عند حلول النهار', 'مع حلول النهار'];
  for (const s of am)
    assert.equal(parseUpdatedAt(`2025-12-21 6:30 ${s}`, fb),
      new Date(2025, 11, 21, 6, 30).getTime(), s);
  const pm = ['عند حلول العصر', 'مع حلول العصر'];
  for (const s of pm)
    assert.equal(parseUpdatedAt(`2025-12-21 6:30 ${s}`, fb),
      new Date(2025, 11, 21, 18, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 6:30 عند حلول الصباح', fb),
    new Date(2025, 11, 21, 6, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 6:30 عند العصر', fb),
    new Date(2025, 11, 21, 18, 30).getTime());
  assert.equal(parseUpdatedAt('21.12.2025 6:30 عند حلول النهار', fb),
    new Date(2025, 11, 21, 6, 30).getTime());
  assert.equal(parseUpdatedAt('21.12.2025 6:30 عند حلول العصر', fb),
    new Date(2025, 11, 21, 18, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 13:30 عند حلول النهار', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 عند حلول العصر', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round84SettingsMcp20261221: all checks passed');
