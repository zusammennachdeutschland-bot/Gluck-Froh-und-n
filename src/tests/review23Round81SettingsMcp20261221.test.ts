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
  normalizeWeeklyPlanStatus, normalizeStaffAttendanceType,
  normalizeAbsenceScope, isHodRecordDeleted, isActionPlanActive,
} from '../utils/hodRecordUtils';

/** Review23 ROUND81 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round81SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: channel permanently deleted/
//    erased/wiped, تم حذف القناة نهائيا, حذف القناة
//    نهائيا, القناة محذوفة نهائيا, تم محو/إغلاق القناة
//    نهائيا restored live; extended study leave
//    restored active (bildungsurlaub, studienurlaub,
//    study leave already held); متأكد مائة في المئة
//    boolish neighbor held. Mirrored hod.
{
  const deleted = ['channel permanently deleted',
    'channel permanently erased', 'channel permanently wiped',
    'تم حذف القناة نهائيا', 'حذف القناة نهائيا',
    'القناة محذوفة نهائيا', 'تم محو القناة نهائيا',
    'إغلاق القناة نهائيا'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  assert.equal(normalizeArchivedState(
    { status: 'extended study leave' }).archived, true);
  // neighbors: already held, negatives stay
  for (const s of ['bildungsurlaub', 'studienurlaub', 'study leave'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  assert.equal(normalizeArchivedState(
    { deleted: 'متأكد مائة في المئة' }).deleted, true);
  assert.equal(isHodRecordDeleted({ deleted: 'متأكد مائة في المئة' }), true);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  assert.equal(normalizeArchivedState({ deleted: 'لا لا لا' }).deleted, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'channel permanently deleted' },
      { id: 's2', name: 'B', status: 'تم حذف القناة نهائيا' },
      { id: 's3', name: 'C', status: 'extended study leave' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
}

// 2) MCP keys: titan/arkin/titaninvest/sofiinvest/
//    acornsinvest *Account spellings survived
//    (sofi/acorns plain, m1finance/publicinvest
//    already held); *Name anchored.
{
  const banks = ['titan', 'arkin', 'titaninvest',
    'sofiinvest', 'acornsinvest'];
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
  for (const b of ['sofi', 'acorns', 'm1finance', 'publicinvest'])
    assert.ok(!(`${b}Account` in stripCreds({ [`${b}Account`]: 'x' })), b);
}

// 3) MCP free text: geschirrspüler-/kühlschrank-
//    passwort/pin/schlüssel labels leaked whole
//    (waschmaschinenpin already held);
//    coldwater-creek/whitehouseblackmarket (and
//    hyphen spellings) leaked scheme-less
//    (coldwatercreek/chicos/sundancecatalog held).
{
  for (const t of ['geschirrspülerpasswort',
    'kühlschrankpasswort', 'geschirrspülerpin',
    'kühlschrankpin', 'geschirrspülerschlüssel',
    'kühlschrankschlüssel', 'geschirrspüler schlüssel',
    'kühlschrank schlüssel'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
      `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('kühlschrankpasswort is required'),
    'kühlschrankpasswort is required');
  assert.ok(!/1234/.test(redactLinks('waschmaschinenpin: 1234')));
  const hosts = ['coldwater-creek', 'whitehouseblackmarket',
    'white-house-black-market', 'whitehouse-blackmarket',
    // neighbors already covered
    'coldwatercreek', 'chicos', 'sundancecatalog']
    .map((h) => `${h}.com/abdo`);
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope واحد
//    وثلاثون/وثلاثين يوما, thirty one days,
//    einunddreißig Tage undefined (the plan has
//    mistakes, الخطة فيها غلطات, ich bin spaet
//    angekommen, ثلاثون يوما already held).
{
  const issue = ['the plan has mistakes', 'الخطة فيها غلطات'];
  for (const s of issue) {
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
    assert.equal(isActionPlanActive({ status: s }), true, s);
  }
  const late = ['ich bin spaet angekommen'];
  for (const s of late)
    assert.equal(normalizeStaffAttendanceType(s), 'late_arrival', s);
  const full = ['واحد وثلاثون يوما', 'واحد وثلاثين يوما',
    'thirty one days', 'thirty-one days',
    'einunddreißig tage', 'einunddreissig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  // neighbors already held
  assert.equal(normalizeAbsenceScope('ثلاثون يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('thirty days'), 'full_day');
  const ss: any = sanitizeSchoolSettings({
    weeklyPlanStatuses: issue.map((status, i) => ({ id: `i${i}`, status })),
    staffAttendanceRecords: full.map((absenceScope, i) => ({
      id: `a${i}`, type: late[0], absenceScope,
      absenceStatus: 'excused',
    })),
    actionPlans: issue.map((status, i) => ({ id: `d${i}`, status })),
  });
  assert.deepEqual(ss.weeklyPlanStatuses.map((w: any) => w.status),
    issue.map(() => 'issue'));
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.type),
    full.map(() => 'late_arrival'));
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.absenceScope),
    full.map(() => 'full_day'));
  assert.deepEqual(ss.actionPlans.map((p: any) => p.status),
    issue.map(() => 'ACTIVE'));
}

// 5) Settings search against the REAL SettingsView
//    keyword strings: مصاريف التعليم, تكاليف
//    التعليم, نفقات التعليم never matched
//    (مصاريف/تكاليف الدراسة already matched).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases = ['مصاريف التعليم', 'تكاليف التعليم', 'نفقات التعليم'];
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  for (const q of ['مصاريف الدراسة', 'تكاليف الدراسة'])
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
}

// 6) CSV: Malayalam vowel-sign marks U+0D3E–0D4C —
//    assigned marks already safe, but the unassigned
//    gaps U+0D45, U+0D49 split the row unquoted into
//    a fresh formula cell / hid a leading formula
//    starter. ICS: Nag Mundari checked — assigned
//    letters/signs/digits run U+1E4D0–1E4F9 (stay),
//    only the unassigned tail U+1E4FA–1E4FF survived
//    as blank spoofing.
{
  for (let cp = 0x0D3E; cp <= 0x0D4C; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (let cp = 0x1E4FA; cp <= 0x1E4FF; cp++)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  for (const cp of [0x1E4D0, 0x1E4EB, 0x1E4F9]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`,
      cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: grapes-fruit/grape,
//    peach-fruit/peaches, olive-fruit/olives,
//    avocado-fruit/avocados typed plain read as
//    wrong password (🍇 grapes, 🍑 peach, 🫒 olive,
//    🥑 avocado already held).
{
  const words: Array<[string, string]> = [
    ['🍇', 'grapes fruit'], ['🍇', 'grape'],
    ['🍑', 'peach fruit'], ['🍑', 'peaches'],
    ['🫒', 'olive fruit'], ['🫒', 'olives'],
    ['🥑', 'avocado fruit'], ['🥑', 'avocados'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🍇', 'grapes'],
    ['🍑', 'peach'], ['🫒', 'olive'],
    ['🥑', 'avocado']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts عند/مع
//    حلول العشاء fell back to "now" (PM). Neighbors
//    مع بزوغ الصباح, عند بزوغ النهار (AM), مع حلول
//    المغرب (PM) held. Impossible forms must still
//    fall back.
{
  const fb = 12345;
  const pm = ['عند حلول العشاء', 'مع حلول العشاء'];
  for (const s of pm)
    assert.equal(parseUpdatedAt(`2025-12-21 6:30 ${s}`, fb),
      new Date(2025, 11, 21, 18, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 6:30 مع بزوغ الصباح', fb),
    new Date(2025, 11, 21, 6, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 6:30 عند بزوغ النهار', fb),
    new Date(2025, 11, 21, 6, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 6:30 مع حلول المغرب', fb),
    new Date(2025, 11, 21, 18, 30).getTime());
  assert.equal(parseUpdatedAt('21.12.2025 6:30 عند حلول العشاء', fb),
    new Date(2025, 11, 21, 18, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 13:30 عند حلول العشاء', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round81SettingsMcp20261221: all checks passed');
