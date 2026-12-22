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
  normalizeWeeklyPlanStatus,
  normalizeAbsenceScope, isHodRecordDeleted, isActionPlanActive,
} from '../utils/hodRecordUtils';

/** Review23 ROUND82 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round82SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: server permanently deleted/
//    erased/wiped, تم حذف الخادم نهائيا, حذف الخادم
//    نهائيا, الخادم محذوف نهائيا, تم محو/إغلاق الخادم
//    نهائيا restored live; extended research leave
//    restored active (forschungsurlaub, research leave
//    already held); مؤكد مائة في المئة boolish neighbor
//    held. Mirrored hod.
{
  const deleted = ['server permanently deleted',
    'server permanently erased', 'server permanently wiped',
    'تم حذف الخادم نهائيا', 'حذف الخادم نهائيا',
    'الخادم محذوف نهائيا', 'تم محو الخادم نهائيا',
    'إغلاق الخادم نهائيا'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  assert.equal(normalizeArchivedState(
    { status: 'extended research leave' }).archived, true);
  // neighbors: already held, negatives stay
  for (const s of ['forschungsurlaub', 'research leave'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  assert.equal(normalizeArchivedState(
    { deleted: 'مؤكد مائة في المئة' }).deleted, true);
  assert.equal(isHodRecordDeleted({ deleted: 'مؤكد مائة في المئة' }), true);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  assert.equal(normalizeArchivedState({ deleted: 'لا لا لا' }).deleted, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'server permanently deleted' },
      { id: 's2', name: 'B', status: 'تم حذف الخادم نهائيا' },
      { id: 's3', name: 'C', status: 'extended research leave' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
}

// 2) MCP keys: public/sigfig/compound/origin/facet
//    *Account spellings survived (titan, wealthsimple,
//    publicinvest already held); *Name anchored.
{
  const banks = ['public', 'sigfig', 'compound', 'origin', 'facet'];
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
  for (const b of ['titan', 'wealthsimple', 'publicinvest'])
    assert.ok(!(`${b}Account` in stripCreds({ [`${b}Account`]: 'x' })), b);
}

// 3) MCP free text: herd-/backofenpasswort/pin/
//    schlüssel labels leaked whole (geschirrspülerpin
//    already held); soma/whbm/ann-taylor leaked
//    scheme-less (chicos/anntaylor/loft held).
{
  for (const t of ['herdpasswort', 'backofenpasswort',
    'herdpin', 'backofenpin',
    'herdschlüssel', 'backofenschlüssel',
    'herd schlüssel', 'backofen schlüssel'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
      `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('herdpasswort is required'),
    'herdpasswort is required');
  assert.ok(!/1234/.test(redactLinks('geschirrspülerpin: 1234')));
  const hosts = ['soma', 'whbm', 'ann-taylor',
    // neighbors already covered
    'chicos', 'anntaylor', 'loft']
    .map((h) => `${h}.com/abdo`);
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope اتنين/
//    اثنين/اثنان وثلاثون/وثلاثين يوما, thirty two days,
//    zweiunddreißig Tage undefined (the plan has
//    errors, الخطة فيها أخطاء, der plan hat fehler,
//    واحد وثلاثون يوما already held).
{
  const issue = ['the plan has errors', 'الخطة فيها أخطاء',
    'der plan hat fehler'];
  for (const s of issue) {
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
    assert.equal(isActionPlanActive({ status: s }), true, s);
  }
  const full = ['اتنين وثلاثون يوما', 'اتنين وثلاثين يوما',
    'اثنين وثلاثون يوما', 'اثنان وثلاثون يوما',
    'thirty two days', 'thirty-two days',
    'zweiunddreißig tage', 'zweiunddreissig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  // neighbors already held
  assert.equal(normalizeAbsenceScope('واحد وثلاثون يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('thirty one days'), 'full_day');
  const ss: any = sanitizeSchoolSettings({
    weeklyPlanStatuses: issue.map((status, i) => ({ id: `i${i}`, status })),
    staffAttendanceRecords: full.map((absenceScope, i) => ({
      id: `a${i}`, type: 'late', absenceScope,
      absenceStatus: 'excused',
    })),
    actionPlans: issue.map((status, i) => ({ id: `d${i}`, status })),
  });
  assert.deepEqual(ss.weeklyPlanStatuses.map((w: any) => w.status),
    issue.map(() => 'issue'));
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.absenceScope),
    full.map(() => 'full_day'));
  assert.deepEqual(ss.actionPlans.map((p: any) => p.status),
    issue.map(() => 'ACTIVE'));
}

// 5) Settings search against the REAL SettingsView
//    keyword strings: مصروفات التعليم never matched
//    (نفقات التعليم, مصاريف التعليم already matched).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases = ['مصروفات التعليم'];
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  for (const q of ['نفقات التعليم', 'مصاريف التعليم'])
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
}

// 6) CSV: Oriya vowel-sign marks U+0B3E–0B4C —
//    assigned marks already safe, but the unassigned
//    gaps U+0B45, U+0B46, U+0B49, U+0B4A split the row
//    unquoted into a fresh formula cell / hid a leading
//    formula starter. ICS: Ethiopic Extended-B checked
//    — assigned syllables run U+1E7E0–1E7FE with gaps;
//    only the unassigned U+1E7E7, U+1E7EC, U+1E7EF,
//    U+1E7FF survived as blank spoofing.
{
  for (let cp = 0x0B3E; cp <= 0x0B4C; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0x1E7E7, 0x1E7EC, 0x1E7EF, 0x1E7FF])
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  for (const cp of [0x1E7E0, 0x1E7E6, 0x1E7E8, 0x1E7FE]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`,
      cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: tomato-fruit/tomatoes,
//    carrot-fruit/carrots, corn-fruit/corns typed
//    plain read as wrong password (🍅 tomato,
//    🥕 carrot, 🌽 corn already held).
{
  const words: Array<[string, string]> = [
    ['🍅', 'tomato fruit'], ['🍅', 'tomatoes'],
    ['🥕', 'carrot fruit'], ['🥕', 'carrots'],
    ['🌽', 'corn fruit'], ['🌽', 'corns'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🍅', 'tomato'],
    ['🥕', 'carrot'], ['🌽', 'corn']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts عند/مع
//    حلول الفجر fell back to "now" (AM). Neighbors
//    مع طلوع الصباح, عند طلوع النهار (AM), عند حلول
//    المغرب (PM) held. Impossible forms must still
//    fall back.
{
  const fb = 12345;
  const am = ['عند حلول الفجر', 'مع حلول الفجر'];
  for (const s of am)
    assert.equal(parseUpdatedAt(`2025-12-21 6:30 ${s}`, fb),
      new Date(2025, 11, 21, 6, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 6:30 مع طلوع الصباح', fb),
    new Date(2025, 11, 21, 6, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 6:30 عند طلوع النهار', fb),
    new Date(2025, 11, 21, 6, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 6:30 عند حلول المغرب', fb),
    new Date(2025, 11, 21, 18, 30).getTime());
  assert.equal(parseUpdatedAt('21.12.2025 6:30 عند حلول الفجر', fb),
    new Date(2025, 11, 21, 6, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 13:30 عند حلول الفجر', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round82SettingsMcp20261221: all checks passed');
