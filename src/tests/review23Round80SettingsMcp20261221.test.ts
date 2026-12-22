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

/** Review23 ROUND80 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round80SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: group permanently deleted/
//    erased/wiped, تم حذف المجموعة نهائيا, حذف
//    المجموعة نهائيا, المجموعة محذوفة نهائيا, تم محو/
//    إغلاق المجموعة نهائيا restored live; extended
//    sabbatical (leave) restored active
//    (fortbildungsurlaub, sabbatical leave already
//    held); أكيد مائة في المئة boolish neighbor held.
//    Mirrored hod.
{
  const deleted = ['group permanently deleted',
    'group permanently erased', 'group permanently wiped',
    'تم حذف المجموعة نهائيا', 'حذف المجموعة نهائيا',
    'المجموعة محذوفة نهائيا', 'تم محو المجموعة نهائيا',
    'إغلاق المجموعة نهائيا'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['extended sabbatical leave',
    'extended sabbatical'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  // neighbors: already held, negatives stay
  assert.equal(normalizeArchivedState({ status: 'fortbildungsurlaub' }).archived, true);
  assert.equal(normalizeArchivedState({ status: 'sabbatical leave' }).archived, true);
  assert.equal(normalizeArchivedState({ deleted: 'أكيد مائة في المئة' }).deleted, true);
  assert.equal(isHodRecordDeleted({ deleted: 'أكيد مائة في المئة' }), true);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  assert.equal(normalizeArchivedState({ deleted: 'لا لا لا' }).deleted, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'group permanently deleted' },
      { id: 's2', name: 'B', status: 'تم حذف المجموعة نهائيا' },
      { id: 's3', name: 'C', status: 'extended sabbatical leave' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
}

// 2) MCP keys: stashBank/acornsBank/bettermentBank/
//    wealthfrontBank *Account spellings survived
//    (stash/acorns/betterment/wealthfront plain
//    already held); *Name anchored.
{
  const banks = ['stashBank', 'acornsBank',
    'bettermentBank', 'wealthfrontBank'];
  const obj: any = { name: 'keep', accountName: 'keep' };
  banks.forEach((b) => { obj[`${b}Account`] = 'x'; obj[`${b}Name`] = 'keep'; });
  const out: any = stripCreds(obj);
  for (const b of banks) {
    assert.ok(!(`${b}Account` in out), `${b}Account stripped`);
    assert.equal(out[`${b}Name`], 'keep', b);
  }
  assert.equal(out.accountName, 'keep');
  for (const b of ['stash', 'acorns', 'betterment', 'wealthfront'])
    assert.ok(!(`${b}Account` in stripCreds({ [`${b}Account`]: 'x' })), b);
}

// 3) MCP free text: waschmaschinen-/waschmaschine-/
//    trocknerpasswort, waschmaschinen-/trocknerpin,
//    waschmaschine/trockner schlüssel,
//    waschmaschinen-/trocknerschlüssel labels leaked
//    whole (fernseherpin already held);
//    softsurroundings/soft-surroundings/
//    territoryahead/territory-ahead/johnnywas/
//    johnny-was leaked scheme-less.
{
  for (const t of ['waschmaschinenpasswort',
    'waschmaschinepasswort', 'trocknerpasswort',
    'waschmaschinenpin', 'trocknerpin',
    'waschmaschine schlüssel', 'trockner schlüssel',
    'waschmaschinenschlüssel', 'trocknerschlüssel'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
      `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('waschmaschinenpasswort is required'),
    'waschmaschinenpasswort is required');
  assert.ok(!/1234/.test(redactLinks('fernseherpin: 1234')));
  const hosts = ['softsurroundings', 'soft-surroundings',
    'territoryahead', 'territory-ahead',
    'johnnywas', 'johnny-was',
    // neighbors already covered
    'garnethill', 'frontgate']
    .map((h) => `${h}.com/abdo`);
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): the plan has a
//    mistake/mistakes/error, plan has a mistake reset
//    to not_sent (plan has mistakes, الخطة فيها خطأ
//    already issue); staff ich kam zu spaet an
//    neighbor already late; scope تسعة وعشرون/وعشرين
//    يوما, twenty nine days, neunundzwanzig Tage
//    undefined.
{
  const issue = ['the plan has a mistake',
    'the plan has mistakes', 'the plan has error',
    'plan has a mistake'];
  for (const s of issue) {
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
    assert.equal(isActionPlanActive({ status: s }), true, s);
  }
  const late = ['ich kam zu spaet an'];
  for (const s of late)
    assert.equal(normalizeStaffAttendanceType(s), 'late_arrival', s);
  const full = ['تسعة وعشرون يوما', 'twenty nine days',
    'twenty-nine days', 'neunundzwanzig tage',
    'تسعة وعشرين يوما'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  // neighbors already held
  assert.equal(normalizeWeeklyPlanStatus('plan has mistakes'), 'issue');
  assert.equal(normalizeWeeklyPlanStatus('الخطة فيها خطأ'), 'issue');
  assert.equal(normalizeAbsenceScope('ثمانية وعشرون يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('twenty eight days'), 'full_day');
  const ss: any = sanitizeSchoolSettings({
    weeklyPlanStatuses: issue.map((status, i) => ({ id: `i${i}`, status })),
    staffAttendanceRecords: late.map((type, i) => ({
      id: `a${i}`, type,
      absenceScope: full[i % full.length],
      absenceStatus: 'excused',
    })),
    actionPlans: issue.map((status, i) => ({ id: `d${i}`, status })),
  });
  assert.deepEqual(ss.weeklyPlanStatuses.map((w: any) => w.status),
    issue.map(() => 'issue'));
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.type),
    late.map(() => 'late_arrival'));
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.absenceScope),
    late.map(() => 'full_day'));
  assert.deepEqual(ss.actionPlans.map((p: any) => p.status),
    issue.map(() => 'ACTIVE'));
}

// 5) Settings search against the REAL SettingsView
//    keyword strings: تكاليف الدراسة, نفقات الدراسة
//    never matched (مصاريف الدراسة, تكاليف المدرسة
//    already matched).
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases = ['تكاليف الدراسة', 'نفقات الدراسة'];
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  for (const q of ['مصاريف الدراسة', 'تكاليف المدرسة'])
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
}

// 6) CSV: Kannada vowel-sign marks U+0CBE–0CCC —
//    assigned marks already safe, but the unassigned
//    gaps U+0CC5, U+0CC9 split the row unquoted into
//    a fresh formula cell / hid a leading formula
//    starter. ICS: Cyrillic Extended-D checked —
//    assigned letters run U+1E030–1E06D (stay), only
//    the unassigned tail U+1E06E–1E06F survived as
//    blank spoofing; U+1E08F combining stays.
{
  for (let cp = 0x0CBE; cp <= 0x0CCC; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (let cp = 0x1E06E; cp <= 0x1E06F; cp++)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  for (const cp of [0x1E030, 0x1E06D, 0x1E08F]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`,
      cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: pineapple-fruit/pineapples,
//    coconut-fruit/coconuts, melon-fruit/melons,
//    watermelon-fruit/watermelons typed plain read
//    as wrong password (🍍 pineapple, 🥥 coconut,
//    🍈 melon, 🍉 watermelon already held).
{
  const words: Array<[string, string]> = [
    ['🍍', 'pineapple fruit'], ['🍍', 'pineapples'],
    ['🥥', 'coconut fruit'], ['🥥', 'coconuts'],
    ['🍈', 'melon fruit'], ['🍈', 'melons'],
    ['🍉', 'watermelon fruit'], ['🍉', 'watermelons'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🍍', 'pineapple'],
    ['🥥', 'coconut'], ['🍈', 'melon'],
    ['🍉', 'watermelon']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts عند/مع
//    بزوغ الصباح fell back to "now" (AM); عند/مع
//    حلول المغرب likewise (PM). Neighbors عند طلوع
//    الصباح, مع بزوغ النهار, مع حلول المساء held.
//    Impossible forms must still fall back.
{
  const fb = 12345;
  const am = ['عند بزوغ الصباح', 'مع بزوغ الصباح'];
  for (const s of am)
    assert.equal(parseUpdatedAt(`2025-12-21 6:30 ${s}`, fb),
      new Date(2025, 11, 21, 6, 30).getTime(), s);
  const pm = ['عند حلول المغرب', 'مع حلول المغرب'];
  for (const s of pm)
    assert.equal(parseUpdatedAt(`2025-12-21 6:30 ${s}`, fb),
      new Date(2025, 11, 21, 18, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 6:30 عند طلوع الصباح', fb),
    new Date(2025, 11, 21, 6, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 6:30 مع بزوغ النهار', fb),
    new Date(2025, 11, 21, 6, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 6:30 مع حلول المساء', fb),
    new Date(2025, 11, 21, 18, 30).getTime());
  assert.equal(parseUpdatedAt('21.12.2025 6:30 عند بزوغ الصباح', fb),
    new Date(2025, 11, 21, 6, 30).getTime());
  assert.equal(parseUpdatedAt('21.12.2025 6:30 عند حلول المغرب', fb),
    new Date(2025, 11, 21, 18, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 13:30 عند بزوغ الصباح', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 عند حلول المغرب', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round80SettingsMcp20261221: all checks passed');
