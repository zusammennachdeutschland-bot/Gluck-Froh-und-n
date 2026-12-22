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

/** Review23 ROUND79 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round79SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: team permanently deleted/
//    erased/wiped, تم حذف الفريق نهائيا, حذف الفريق
//    نهائيا, الفريق محذوف نهائيا, تم محو/إغلاق الفريق
//    نهائيا restored live; weiterbildungsurlaub,
//    إجازة رعاية ممتدة/طويلة الأمد, extended long term
//    care leave restored active (long term/extended
//    care leave, bildungsurlaub already held);
//    متأكد/مؤكد/أكيد مائة في المئة, متأكد مئة في
//    المئة boolish live (متأكد مية في المئة already
//    held). Mirrored hod.
{
  const deleted = ['team permanently deleted',
    'team permanently erased', 'team permanently wiped',
    'تم حذف الفريق نهائيا', 'حذف الفريق نهائيا',
    'الفريق محذوف نهائيا', 'تم محو الفريق نهائيا',
    'إغلاق الفريق نهائيا'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['weiterbildungsurlaub',
    'إجازة رعاية ممتدة', 'إجازة رعاية طويلة الأمد',
    'extended long term care leave'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const v of ['متأكد مائة في المئة',
    'مؤكد مائة في المئة', 'أكيد مائة في المئة',
    'متأكد مئة في المئة']) {
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
    assert.equal(isHodRecordDeleted({ deleted: v }), true, `hod ${v}`);
  }
  // neighbors: hinted forms already held, negatives stay
  assert.equal(normalizeArchivedState({ status: 'long term care leave' }).archived, true);
  assert.equal(normalizeArchivedState({ status: 'extended care leave' }).archived, true);
  assert.equal(normalizeArchivedState({ status: 'bildungsurlaub' }).archived, true);
  assert.equal(normalizeArchivedState({ deleted: 'متأكد مية في المئة' }).deleted, true);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  assert.equal(normalizeArchivedState({ deleted: 'لا لا لا' }).deleted, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'team permanently deleted' },
      { id: 's2', name: 'B', status: 'تم حذف الفريق نهائيا' },
      { id: 's3', name: 'C', status: 'weiterbildungsurlaub' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
}

// 2) MCP keys: publicinvest/m1finance/publiccom/m1/
//    fidelityinvestments/tradestation/thinkorswim/
//    tastyworks/scottrade/sharebuilder/
//    capitaloneinvesting/cetera/kestra/osaic/avantax
//    and publicinvestBank/m1financeBank *Account
//    spellings survived (robinhood/webull already
//    held); *Name anchored.
{
  const banks = ['publicinvest', 'm1finance', 'publiccom',
    'm1', 'fidelityinvestments', 'tradestation',
    'thinkorswim', 'tastyworks', 'scottrade',
    'sharebuilder', 'capitaloneinvesting', 'cetera',
    'kestra', 'osaic', 'avantax',
    'publicinvestBank', 'm1financeBank'];
  const obj: any = { name: 'keep', accountName: 'keep' };
  banks.forEach((b) => { obj[`${b}Account`] = 'x'; obj[`${b}Name`] = 'keep'; });
  const out: any = stripCreds(obj);
  for (const b of banks) {
    assert.ok(!(`${b}Account` in out), `${b}Account stripped`);
    assert.equal(out[`${b}Name`], 'keep', b);
  }
  assert.equal(out.accountName, 'keep');
  for (const b of ['robinhood', 'webull'])
    assert.ok(!(`${b}Account` in stripCreds({ [`${b}Account`]: 'x' })), b);
}

// 3) MCP free text: fernseher-/fernsehgerät-/
//    spielkonsole-/konsole-/druckergerätpasswort,
//    fernseher-/spielkonsole-/konsolepin, fernseher/
//    spielkonsole schlüssel labels leaked whole
//    (fernseh-/konsolen-/spielkonsolenpasswort,
//    druckerpin already held); garnethill/garnet-hill/
//    sundancecatalog/sundance-catalog/
//    peruvianconnection/peruvian-connection/
//    ballard-designs/front-gate leaked scheme-less
//    (crateandbarrel, rejuvenation, ballarddesigns,
//    frontgate held).
{
  for (const t of ['fernseherpasswort',
    'fernsehgerätpasswort', 'spielkonsolepasswort',
    'konsolepasswort', 'druckergerätpasswort',
    'fernseherpin', 'spielkonsolepin', 'konsolepin',
    'fernseher schlüssel', 'spielkonsole schlüssel'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
      `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('fernseherpasswort is required'),
    'fernseherpasswort is required');
  for (const t of ['fernsehpasswort', 'konsolenpasswort',
    'spielkonsolenpasswort', 'druckerpin'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)), t);
  const hosts = ['garnethill', 'garnet-hill',
    'sundancecatalog', 'sundance-catalog',
    'peruvianconnection', 'peruvian-connection',
    'ballard-designs', 'front-gate',
    // neighbors already covered
    'crateandbarrel', 'rejuvenation',
    'ballarddesigns', 'frontgate']
    .map((h) => `${h}.com/abdo`);
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): weekly the plan
//    contains error/a mistake/mistakes, plan contains
//    error/a mistake/mistakes, الخطة فيها غلطة/غلطات/
//    خطأ reset to not_sent (الخطة فيها أخطاء, the plan
//    contains errors already issue); staff ich bin/kam
//    zu spaet angekommen/an showed absence (ich bin
//    zu spät angekommen already late); scope ثمانية
//    وعشرون/وعشرين يوما, twenty eight days,
//    achtundzwanzig Tage undefined.
{
  const issue = ['the plan contains error',
    'the plan contains a mistake',
    'the plan contains mistakes',
    'plan contains error', 'plan contains a mistake',
    'plan contains mistakes',
    'الخطة فيها غلطة', 'الخطة فيها غلطات',
    'الخطة فيها خطأ'];
  for (const s of issue) {
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
    assert.equal(isActionPlanActive({ status: s }), true, s);
  }
  const late = ['ich bin zu spaet angekommen',
    'ich kam zu spaet an'];
  for (const s of late)
    assert.equal(normalizeStaffAttendanceType(s), 'late_arrival', s);
  const full = ['ثمانية وعشرون يوما', 'twenty eight days',
    'twenty-eight days', 'achtundzwanzig tage',
    'ثمانية وعشرين يوما'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  // neighbors already held
  assert.equal(normalizeWeeklyPlanStatus('الخطة فيها أخطاء'), 'issue');
  assert.equal(normalizeWeeklyPlanStatus('the plan contains errors'), 'issue');
  assert.equal(normalizeStaffAttendanceType('ich bin zu spät angekommen'), 'late_arrival');
  assert.equal(normalizeAbsenceScope('سبعة وعشرون يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('twenty seven days'), 'full_day');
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
//    keyword strings: مصاريف الدراسة, تكاليف/نفقات
//    المدرسة/الكورسات/الطلاب never matched
//    (مصاريف المدرسة, رسوم المدرسة already matched).
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases = ['مصاريف الدراسة', 'تكاليف المدرسة',
    'نفقات المدرسة', 'تكاليف الكورسات',
    'نفقات الكورسات', 'تكاليف الطلاب',
    'نفقات الطلاب'];
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  for (const q of ['مصاريف المدرسة', 'رسوم المدرسة'])
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
}

// 6) CSV: Gurmukhi vowel-sign marks U+0A3E–0A4C —
//    assigned marks already safe, but the unassigned
//    gaps U+0A43–0A46, U+0A49–0A4A split the row
//    unquoted into a fresh formula cell / hid a
//    leading formula starter. ICS: Latin-Extended-G-
//    block unassigned tail U+1DFF0–1DFFF survived as
//    blank spoofing (checked: assigned letters run
//    U+1DF00–1DF2A, next block U+1E000 Glagolitic
//    supplement — both stay).
{
  for (let cp = 0x0A3E; cp <= 0x0A4C; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (let cp = 0x1DFF0; cp <= 0x1DFFF; cp++)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  for (const cp of [0x1DF00, 0x1DF2A, 0x1E000]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`,
      cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: cherry/cherries-fruit,
//    strawberry-fruit/strawberries, blueberry/
//    blueberries-fruit, mango-fruit/mangoes/mangos
//    typed plain read as wrong password (🍒 cherries,
//    🍓 strawberry, 🫐 blueberries, 🥭 mango, 🍐 pear
//    already held).
{
  const words: Array<[string, string]> = [
    ['🍒', 'cherry fruit'], ['🍒', 'cherries fruit'],
    ['🍓', 'strawberry fruit'], ['🍓', 'strawberries'],
    ['🫐', 'blueberry fruit'], ['🫐', 'blueberries fruit'],
    ['🥭', 'mango fruit'], ['🥭', 'mangoes'],
    ['🥭', 'mangos'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🍒', 'cherries'],
    ['🍓', 'strawberry'], ['🫐', 'blueberries'],
    ['🥭', 'mango'], ['🍐', 'pear']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts عند/مع
//    طلوع النهار, عند/مع طلوع الصباح fell back to
//    "now" (AM); عند/مع حلول المساء likewise (PM).
//    Impossible forms must still fall back.
{
  const fb = 12345;
  const am = ['عند طلوع النهار', 'مع طلوع النهار',
    'عند طلوع الصباح', 'مع طلوع الصباح'];
  for (const s of am)
    assert.equal(parseUpdatedAt(`2025-12-21 6:30 ${s}`, fb),
      new Date(2025, 11, 21, 6, 30).getTime(), s);
  const pm = ['عند حلول المساء', 'مع حلول المساء'];
  for (const s of pm)
    assert.equal(parseUpdatedAt(`2025-12-21 6:30 ${s}`, fb),
      new Date(2025, 11, 21, 18, 30).getTime(), s);
  // neighbors: عند طلوع الشمس, عند حلول الظلام,
  // مع حلول الليل already held
  assert.equal(parseUpdatedAt('2025-12-21 6:30 عند طلوع الشمس', fb),
    new Date(2025, 11, 21, 6, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 6:30 عند حلول الظلام', fb),
    new Date(2025, 11, 21, 18, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 6:30 مع حلول الليل', fb),
    new Date(2025, 11, 21, 18, 30).getTime());
  assert.equal(parseUpdatedAt('21.12.2025 6:30 عند طلوع النهار', fb),
    new Date(2025, 11, 21, 6, 30).getTime());
  assert.equal(parseUpdatedAt('21.12.2025 6:30 عند حلول المساء', fb),
    new Date(2025, 11, 21, 18, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 13:30 عند طلوع النهار', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 عند حلول المساء', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round79SettingsMcp20261221: all checks passed');
