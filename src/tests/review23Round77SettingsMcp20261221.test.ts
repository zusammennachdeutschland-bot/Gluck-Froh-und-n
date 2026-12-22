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

/** Review23 ROUND77 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round77SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: workspace/account permanently
//    deleted/erased/wiped, إغلاق الحساب نهائيا, حساب
//    مغلق نهائيا, تم حذف مساحة العمل نهائيا restored
//    live (تم إغلاق الحساب نهائيا already held);
//    sabbaticalurlaub, extended parental/care/family
//    leave, long-term parental/care leave, إجازة
//    والدية/رعاية طويلة, تفرغ علمي restored active;
//    متأكد/مؤكد مائة في المية, متأكد مية بالمئة/في
//    المئة, أكيد مائة في المائة, definitely/really/
//    very sure, متأكد جدا/أوي boolish live (متأكد
//    مائة في المائة already held). Mirrored hod.
{
  const deleted = ['workspace permanently deleted',
    'account permanently deleted',
    'workspace permanently erased',
    'workspace permanently wiped',
    'إغلاق الحساب نهائيا', 'حساب مغلق نهائيا',
    'تم حذف مساحة العمل نهائيا'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['sabbaticalurlaub',
    'extended parental leave', 'extended care leave',
    'extended family leave', 'long-term parental leave',
    'long-term care leave', 'إجازة والدية طويلة',
    'إجازة رعاية طويلة', 'تفرغ علمي'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const v of ['متأكد مائة في المية', 'مؤكد مائة في المية',
    'متأكد مية بالمئة', 'متأكد مية في المئة',
    'أكيد مائة في المائة', 'definitely sure',
    'really sure', 'very sure', 'متأكد جدا', 'متأكد أوي']) {
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
    assert.equal(isHodRecordDeleted({ deleted: v }), true, `hod ${v}`);
  }
  // neighbors: hinted forms already held, negatives stay
  assert.equal(normalizeArchivedState({ status: 'تم إغلاق الحساب نهائيا' }).deleted, true);
  assert.equal(normalizeArchivedState({ deleted: 'متأكد مائة في المائة' }).deleted, true);
  assert.equal(normalizeArchivedState({ status: 'sabbatical leave' }).archived, true);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  assert.equal(normalizeArchivedState({ deleted: 'لا لا لا' }).deleted, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'workspace permanently deleted' },
      { id: 's2', name: 'B', status: 'إغلاق الحساب نهائيا' },
      { id: 's3', name: 'C', status: 'sabbaticalurlaub' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
}

// 2) MCP keys: axos/etrade/koho and axosBank/
//    tdameritradeBank/kohoBank/wealthsimpleBank
//    *Account spellings survived (sofi/chime/varo/
//    current/step/greenlight/mercury already held);
//    *Name anchored.
{
  const banks = ['axos', 'etrade', 'koho',
    'axosBank', 'tdameritradeBank', 'kohoBank',
    'wealthsimpleBank'];
  const obj: any = { name: 'keep', accountName: 'keep' };
  banks.forEach((b) => { obj[`${b}Account`] = 'x'; obj[`${b}Name`] = 'keep'; });
  const out: any = stripCreds(obj);
  for (const b of banks) {
    assert.ok(!(`${b}Account` in out), `${b}Account stripped`);
    assert.equal(out[`${b}Name`], 'keep', b);
  }
  assert.equal(out.accountName, 'keep');
  for (const b of ['sofi', 'chime', 'varo', 'current',
    'step', 'greenlight', 'mercury'])
    assert.ok(!(`${b}Account` in stripCreds({ [`${b}Account`]: 'x' })), b);
}

// 3) MCP free text: modem-/router-/sicherheits-/
//    eintritts-/internetschlüssel, modem/router
//    schlüssel, modempin, internetpasswort/code,
//    wificode, wi-fi/router/modem code labels leaked
//    whole (routerpasswort already held); hyphenated
//    home hosts (crate-and-barrel/west-elm/pottery-
//    barn/sur-la-table/bed-bath-and-beyond/big-lots)
//    and pier1/pier-1/worldmarket/costplusworldmarket/
//    homesense leaked scheme-less (crateandbarrel/cb2/
//    westelm/potterybarn already held).
{
  for (const t of ['modemschlüssel', 'routerschlüssel',
    'sicherheitsschlüssel', 'eintrittsschlüssel',
    'internetschlüssel', 'modem schlüssel',
    'router schlüssel', 'modempin', 'internetpasswort',
    'internetcode', 'wificode', 'wi-fi code',
    'router code', 'modem code'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
      `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('modemschlüssel is required'),
    'modemschlüssel is required');
  for (const t of ['routerpasswort', 'modempasswort',
    'routercode', 'modemcode'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)), t);
  const hosts = ['crate-and-barrel', 'west-elm',
    'pottery-barn', 'sur-la-table',
    'bed-bath-and-beyond', 'big-lots', 'pier1',
    'pier-1', 'worldmarket', 'costplusworldmarket',
    'homesense',
    // neighbors already covered
    'crateandbarrel', 'cb2', 'westelm', 'potterybarn']
    .map((h) => `${h}.com/abdo`);
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): weekly the plan
//    has an error, الخطة بها خطأ, der plan hat einen
//    fehler reset to not_sent (الخطة انتهت already
//    confirmed); staff ich bin spät/spaet/verspätet
//    gekommen showed absence; scope ثلاثة/أربعة/خمسة
//    وعشرون يوما, twenty three/four/five days,
//    drei-/vier-/fünfundzwanzig Tage undefined.
{
  const issue = ['the plan has an error', 'الخطة بها خطأ',
    'der plan hat einen fehler'];
  for (const s of issue) {
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
    assert.equal(isActionPlanActive({ status: s }), true, s);
  }
  const late = ['ich bin spät gekommen',
    'ich bin spaet gekommen', 'ich bin verspätet gekommen'];
  for (const s of late)
    assert.equal(normalizeStaffAttendanceType(s), 'late_arrival', s);
  const full = ['ثلاثة وعشرون يوما', 'twenty three days',
    'twenty-three days', 'dreiundzwanzig tage',
    'أربعة وعشرون يوما', 'twenty four days',
    'vierundzwanzig tage', 'خمسة وعشرون يوما',
    'twenty five days', 'fünfundzwanzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  // neighbors: الخطة انتهت confirmed, plan has an error
  // issue, ich kam spät, اثنان وعشرون scope
  assert.equal(normalizeWeeklyPlanStatus('الخطة انتهت'), 'confirmed');
  assert.equal(normalizeWeeklyPlanStatus('plan has an error'), 'issue');
  assert.equal(normalizeStaffAttendanceType('ich kam spät'), 'late_arrival');
  assert.equal(normalizeAbsenceScope('اثنان وعشرون يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('twenty two days'), 'full_day');
  assert.equal(normalizeAbsenceScope('zweiundzwanzig tage'), 'full_day');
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
//    keyword strings: مدفوعات/تحويلات الطلاب/الكورسات
//    never matched (مصاريف الطلاب already matched).
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases = ['مدفوعات الكورسات', 'تحويلات الطلاب',
    'مدفوعات الطلاب', 'تحويلات الكورسات'];
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any, 'مصاريف الطلاب'));
}

// 6) CSV: Balinese/Javanese vowel-sign marks
//    (U+1B34–1B44, U+A9B3–A9C0) split the row
//    unquoted into a fresh formula cell / hid a
//    leading formula starter (Bengali U+09BE–09C4
//    already safe). ICS: Tangut/Nushu/Khitan-block
//    unassigned codepoints (U+16FD0–16FDF,
//    U+16FE5–16FEF, U+16FF2–16FFF) survived as blank
//    spoofing; assigned U+A6F0–A6F7 (Bamum marks/
//    punctuation), U+A717–A71F (tone/modifier),
//    U+16FE0–16FE4, U+16FF0/16FF1 stay.
{
  const ranges: Array<[number, number]> = [
    [0x1B34, 0x1B44], [0xA9B3, 0xA9C0],
  ];
  const cps = ranges.flatMap(([a, b]) =>
    Array.from({ length: b - a + 1 }, (_, i) => a + i));
  for (const cp of cps) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  for (let cp = 0x09BE; cp <= 0x09C4; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  const icsRanges: Array<[number, number]> = [
    [0x16FD0, 0x16FDF], [0x16FE5, 0x16FEF],
    [0x16FF2, 0x16FFF],
  ];
  const ics = icsRanges.flatMap(([a, b]) =>
    Array.from({ length: b - a + 1 }, (_, i) => a + i));
  for (const cp of ics)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  const kept: Array<[number, number]> = [
    [0xA6F0, 0xA6F7], [0xA717, 0xA71F],
    [0x16FE0, 0x16FE4], [0x16FF0, 0x16FF1],
  ];
  for (const [a, b] of kept)
    for (let cp = a; cp <= b; cp++) {
      const d = String.fromCodePoint(cp);
      assert.equal(escapeIcsText(`a${d}b`), `a${d}b`,
        cp.toString(16));
    }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: mate/cheers/clinking-glasses/
//    wine-glass/cocktail-glass/beer-mug/glass-of-milk/
//    ice(-cube)/whisky/whiskey/teacup/cup-of-tea
//    symbols typed plain (🧉 🥂 🍷 🍸 🍺 🥛 🧊 🥃 🍵)
//    read as wrong password (tea/sake/cocktail/wine
//    already held).
{
  const words: Array<[string, string]> = [
    ['🧉', 'mate'], ['🥂', 'cheers'],
    ['🥂', 'clinking glasses'], ['🍷', 'wine glass'],
    ['🍸', 'cocktail glass'], ['🍺', 'beer mug'],
    ['🥛', 'glass of milk'], ['🧊', 'ice'],
    ['🧊', 'ice cube'], ['🥃', 'whisky'],
    ['🥃', 'whiskey'], ['🍵', 'teacup'],
    ['🍵', 'cup of tea'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🍵', 'tea'],
    ['🍶', 'sake'], ['🍸', 'cocktail'],
    ['🍷', 'wine']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts at sunup,
//    daybreak, at first light, first light, at crack
//    of dawn, crack of dawn, عند طلوع الشمس, عند بزوغ
//    الشمس, مع الشروق, مع طلوع الشمس, at morning fell
//    back to "now" (AM); at sundown, عند غروب الشمس,
//    مع الغروب, مع غروب الشمس likewise (PM); um
//    Mittag, at noontime, noontime, lunchtime, at
//    lunchtime, zur Mittagszeit, Mittagszeit, وقت
//    الغداء, عند الغداء likewise (noon-ish, like at
//    noon: 12 stays, 6 reads 18). Impossible forms
//    must still fall back.
{
  const fb = 12345;
  const am = ['at sunup', 'daybreak', 'at first light',
    'first light', 'at crack of dawn', 'crack of dawn',
    'عند طلوع الشمس', 'عند بزوغ الشمس', 'مع الشروق',
    'مع طلوع الشمس', 'at morning'];
  for (const s of am)
    assert.equal(parseUpdatedAt(`2025-12-21 6:30 ${s}`, fb),
      new Date(2025, 11, 21, 6, 30).getTime(), s);
  const pm = ['at sundown', 'عند غروب الشمس',
    'مع الغروب', 'مع غروب الشمس'];
  for (const s of pm)
    assert.equal(parseUpdatedAt(`2025-12-21 6:30 ${s}`, fb),
      new Date(2025, 11, 21, 18, 30).getTime(), s);
  const noon = ['um mittag', 'at noontime', 'noontime',
    'lunchtime', 'at lunchtime', 'zur mittagszeit',
    'mittagszeit', 'وقت الغداء', 'عند الغداء'];
  for (const s of noon) {
    assert.equal(parseUpdatedAt(`2025-12-21 6:30 ${s}`, fb),
      new Date(2025, 11, 21, 18, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`2025-12-21 12:30 ${s}`, fb),
      new Date(2025, 11, 21, 12, 30).getTime(), `12 ${s}`);
  }
  // neighbors: at sunrise/sunset, عند الشروق/الغروب,
  // bei Sonnenaufgang, at noon (noon-ish unchanged)
  assert.equal(parseUpdatedAt('2025-12-21 6:30 at sunrise', fb),
    new Date(2025, 11, 21, 6, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 6:30 at sunset', fb),
    new Date(2025, 11, 21, 18, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 6:30 عند الشروق', fb),
    new Date(2025, 11, 21, 6, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 6:30 عند الغروب', fb),
    new Date(2025, 11, 21, 18, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 6:30 bei sonnenaufgang', fb),
    new Date(2025, 11, 21, 6, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 12:30 at noon', fb),
    new Date(2025, 11, 21, 12, 30).getTime());
  assert.equal(parseUpdatedAt('21.12.2025 6:30 at sunup', fb),
    new Date(2025, 11, 21, 6, 30).getTime());
  assert.equal(parseUpdatedAt('21.12.2025 6:30 عند غروب الشمس', fb),
    new Date(2025, 11, 21, 18, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 13:30 at sunup', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 at sundown', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round77SettingsMcp20261221: all checks passed');
