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

/** Review23 ROUND78 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round78SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: organization/organisation/
//    institution permanently deleted/erased/wiped,
//    تم حذف المؤسسة/المنظمة نهائيا, حذف المؤسسة نهائيا,
//    المؤسسة محذوفة نهائيا, تم محو المؤسسة نهائيا,
//    إغلاق المؤسسة نهائيا restored live; long term/
//    long-term family leave, إجازة عائلية/أسرية طويلة/
//    ممتدة restored active (bildungsurlaub, extended
//    family leave already held); مؤكد مية في المئة,
//    متأكد مائة بالمئة, pretty/quite/so sure, متأكد
//    قوي/خالص boolish live (أكيد مية بالمئة already
//    held). Mirrored hod.
{
  const deleted = ['organization permanently deleted',
    'organization permanently erased',
    'organization permanently wiped',
    'organisation permanently deleted',
    'institution permanently deleted',
    'تم حذف المؤسسة نهائيا', 'تم حذف المنظمة نهائيا',
    'حذف المؤسسة نهائيا', 'المؤسسة محذوفة نهائيا',
    'تم محو المؤسسة نهائيا', 'إغلاق المؤسسة نهائيا'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['long term family leave',
    'long-term family leave', 'إجازة عائلية طويلة',
    'إجازة أسرية طويلة', 'إجازة عائلية ممتدة',
    'إجازة أسرية ممتدة'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const v of ['مؤكد مية في المئة', 'متأكد مائة بالمئة',
    'pretty sure', 'quite sure', 'so sure',
    'متأكد قوي', 'متأكد خالص']) {
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
    assert.equal(isHodRecordDeleted({ deleted: v }), true, `hod ${v}`);
  }
  // neighbors: hinted forms already held, negatives stay
  assert.equal(normalizeArchivedState({ status: 'bildungsurlaub' }).archived, true);
  assert.equal(normalizeArchivedState({ status: 'extended family leave' }).archived, true);
  assert.equal(normalizeArchivedState({ deleted: 'أكيد مية بالمئة' }).deleted, true);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  assert.equal(normalizeArchivedState({ deleted: 'لا لا لا' }).deleted, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'organization permanently deleted' },
      { id: 's2', name: 'B', status: 'تم حذف المؤسسة نهائيا' },
      { id: 's3', name: 'C', status: 'long term family leave' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
}

// 2) MCP keys: charlesschwab/tdameritrade/ameritrade/
//    ibkr/wealthsimple/questrade/moomoo/firstrade/
//    allyinvest/merrilledge/lpl/voya/tiaa/
//    northwesternmutual and questradeBank/ibkrBank
//    *Account spellings survived (fidelity/schwab/
//    vanguard/interactivebrokers already held);
//    *Name anchored.
{
  const banks = ['charlesschwab', 'tdameritrade',
    'ameritrade', 'ibkr', 'wealthsimple', 'questrade',
    'moomoo', 'firstrade', 'allyinvest', 'merrilledge',
    'lpl', 'voya', 'tiaa', 'northwesternmutual',
    'questradeBank', 'ibkrBank'];
  const obj: any = { name: 'keep', accountName: 'keep' };
  banks.forEach((b) => { obj[`${b}Account`] = 'x'; obj[`${b}Name`] = 'keep'; });
  const out: any = stripCreds(obj);
  for (const b of banks) {
    assert.ok(!(`${b}Account` in out), `${b}Account stripped`);
    assert.equal(out[`${b}Name`], 'keep', b);
  }
  assert.equal(out.accountName, 'keep');
  for (const b of ['fidelity', 'schwab', 'vanguard',
    'interactivebrokers'])
    assert.ok(!(`${b}Account` in stripCreds({ [`${b}Account`]: 'x' })), b);
}

// 3) MCP free text: drucker-/kamera-/fernseh-/
//    konsolen-/spielkonsolenschlüssel, drucker/kamera
//    schlüssel, drucker-/kamera-/fernseh-/konsolen-/
//    spielkonsolenpin labels leaked whole
//    (kamerapasswort already held); containerstore/
//    thecontainerstore/organizedliving/zgallerie/
//    z-gallerie/onekingslane/eq3/floyd leaked
//    scheme-less (bedbathandbeyond, bed-bath-and-
//    beyond, urbanoutfitters, anthropologie held).
{
  for (const t of ['druckerschlüssel', 'kameraschlüssel',
    'fernsehschlüssel', 'konsolenschlüssel',
    'spielkonsolenschlüssel', 'drucker schlüssel',
    'kamera schlüssel', 'druckerpin', 'kamerapin',
    'fernsehpin', 'konsolenpin', 'spielkonsolenpin'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
      `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('druckerschlüssel is required'),
    'druckerschlüssel is required');
  assert.ok(!/1234/.test(redactLinks('kamerapasswort: 1234')));
  const hosts = ['containerstore', 'thecontainerstore',
    'organizedliving', 'zgallerie', 'z-gallerie',
    'onekingslane', 'eq3', 'floyd',
    // neighbors already covered
    'bedbathandbeyond', 'bed-bath-and-beyond',
    'urbanoutfitters', 'anthropologie']
    .map((h) => `${h}.com/abdo`);
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): weekly the plan
//    contains error(s), الخطة تحتوي على خطأ/أخطاء,
//    der plan enthält einen fehler reset to not_sent
//    (الخطة بها أخطاء, der plan hat fehler, plan
//    contains errors already issue); staff ich kam
//    spät/spaet/verspätet/zu spät an, ich bin spät/
//    spaet/verspätet/zu spät angekommen showed
//    absence; scope ستة/سبعة وعشرون يوما, twenty
//    six/seven days, sechs-/siebenundzwanzig Tage
//    undefined.
{
  const issue = ['the plan contains errors',
    'the plan contains an error',
    'الخطة تحتوي على أخطاء', 'الخطة تحتوي على خطأ',
    'der plan enthält einen fehler'];
  for (const s of issue) {
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
    assert.equal(isActionPlanActive({ status: s }), true, s);
  }
  const late = ['ich kam spät an', 'ich kam spaet an',
    'ich bin spät angekommen', 'ich bin spaet angekommen',
    'ich kam verspätet an', 'ich bin verspätet angekommen',
    'ich kam zu spät an', 'ich bin zu spät angekommen'];
  for (const s of late)
    assert.equal(normalizeStaffAttendanceType(s), 'late_arrival', s);
  const full = ['ستة وعشرون يوما', 'twenty six days',
    'twenty-six days', 'sechsundzwanzig tage',
    'سبعة وعشرون يوما', 'twenty seven days',
    'siebenundzwanzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  // neighbors already held
  assert.equal(normalizeWeeklyPlanStatus('الخطة بها أخطاء'), 'issue');
  assert.equal(normalizeWeeklyPlanStatus('der plan hat fehler'), 'issue');
  assert.equal(normalizeWeeklyPlanStatus('plan contains errors'), 'issue');
  assert.equal(normalizeStaffAttendanceType('ich kam spät'), 'late_arrival');
  assert.equal(normalizeAbsenceScope('خمسة وعشرون يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('twenty five days'), 'full_day');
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
//    keyword strings: مصروفات الكورسات/المدرسة,
//    حسابات/أقساط/مدفوعات/تحويلات/مالية/فلوس
//    المدرسة never matched (رسوم الطلاب, أقساط
//    الكورسات, رسوم المدرسة already matched).
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases = ['مصروفات الكورسات', 'حسابات المدرسة',
    'مصروفات المدرسة', 'أقساط المدرسة',
    'مدفوعات المدرسة', 'تحويلات المدرسة',
    'مالية المدرسة', 'فلوس المدرسة'];
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  for (const q of ['رسوم الطلاب', 'أقساط الكورسات', 'رسوم المدرسة'])
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
}

// 6) CSV: Gujarati vowel-sign marks U+0ABE–0AC9 —
//    assigned marks already safe, but the unassigned
//    gap U+0AC6 split the row unquoted into a fresh
//    formula cell / hid a leading formula starter.
//    ICS: Duployan/shorthand-block unassigned
//    U+1BC9A–1BC9B, U+1BCA4–1BCAF and U+1BFF0–1BFFF
//    survived as blank spoofing; assigned
//    U+1BC9C–1BC9F (checked: 1BC9D thick selector,
//    1BC9E double mark, 1BC9F full stop) and
//    shorthand format controls U+1BCA0–1BCA3 stay
//    as before (controls already stripped), assigned
//    Duployan letters stay.
{
  for (let cp = 0x0ABE; cp <= 0x0AC9; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  const icsRanges: Array<[number, number]> = [
    [0x1BC9A, 0x1BC9B], [0x1BCA4, 0x1BCAF],
    [0x1BFF0, 0x1BFFF],
  ];
  const ics = icsRanges.flatMap(([a, b]) =>
    Array.from({ length: b - a + 1 }, (_, i) => a + i));
  for (const cp of ics)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  for (let cp = 0x1BC9C; cp <= 0x1BC9F; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`,
      cp.toString(16));
  }
  for (const cp of [0x1BC00, 0x1BC6A, 0x1CF00]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`,
      cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: beverage-box/lemon-fruit/
//    orange-fruit/red-apple/green-apple/pear-fruit/
//    kiwi-fruit symbols typed plain (🧃 🍋 🍊 🍎 🍏
//    🍐 🥝) read as wrong password (juice/lemon/
//    orange/apple, champagne 🍾, milk 🥛 held).
{
  const words: Array<[string, string]> = [
    ['🧃', 'beverage box'], ['🍋', 'lemon fruit'],
    ['🍊', 'orange fruit'], ['🍎', 'red apple'],
    ['🍏', 'green apple'], ['🍏', 'apple'],
    ['🍐', 'pear fruit'], ['🥝', 'kiwi fruit'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🧃', 'juice'],
    ['🍋', 'lemon'], ['🍊', 'orange'], ['🍎', 'apple'],
    ['🍾', 'champagne'], ['🥛', 'milk']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts عند بزوغ
//    الفجر, مع بزوغ الشمس/الفجر, عند/مع طلوع الفجر,
//    عند/مع بزوغ النهار fell back to "now" (AM);
//    عند/مع حلول الليل, عند/مع حلول الظلام likewise
//    (PM). Impossible forms must still fall back.
{
  const fb = 12345;
  const am = ['عند بزوغ الفجر', 'مع بزوغ الشمس',
    'مع بزوغ الفجر', 'عند طلوع الفجر', 'مع طلوع الفجر',
    'عند بزوغ النهار', 'مع بزوغ النهار'];
  for (const s of am)
    assert.equal(parseUpdatedAt(`2025-12-21 6:30 ${s}`, fb),
      new Date(2025, 11, 21, 6, 30).getTime(), s);
  const pm = ['عند حلول الليل', 'مع حلول الليل',
    'عند حلول الظلام', 'مع حلول الظلام'];
  for (const s of pm)
    assert.equal(parseUpdatedAt(`2025-12-21 6:30 ${s}`, fb),
      new Date(2025, 11, 21, 18, 30).getTime(), s);
  // neighbors: at daybreak, bei Sonnenuntergang,
  // عند بزوغ الشمس, at nightfall already held
  assert.equal(parseUpdatedAt('2025-12-21 6:30 at daybreak', fb),
    new Date(2025, 11, 21, 6, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 6:30 bei sonnenuntergang', fb),
    new Date(2025, 11, 21, 18, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 6:30 عند بزوغ الشمس', fb),
    new Date(2025, 11, 21, 6, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 6:30 at nightfall', fb),
    new Date(2025, 11, 21, 18, 30).getTime());
  assert.equal(parseUpdatedAt('21.12.2025 6:30 عند بزوغ الفجر', fb),
    new Date(2025, 11, 21, 6, 30).getTime());
  assert.equal(parseUpdatedAt('21.12.2025 6:30 عند حلول الليل', fb),
    new Date(2025, 11, 21, 18, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 13:30 عند بزوغ الفجر', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 عند حلول الليل', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round78SettingsMcp20261221: all checks passed');
