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

/** Review23 ROUND76 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round76SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: profile/user permanently
//    erased, profile/user permanently wiped, تم محو
//    الحساب نهائيا, محو الحساب نهائيا, تم مسح الحساب
//    نهائيا restored live; karenzurlaub, long term /
//    long-term / extended disability leave, disability
//    leave, long term parental/care leave, إجازة عجز
//    طويلة, إجازة إعاقة طويلة restored active; مؤكد
//    مائة في المائة, متأكد مائة بالمائة, مؤكد/متأكد
//    مئة في المئة/بالمئة, totally/absolutely sure,
//    100/one hundred percent sure, مؤكد تماما boolish
//    live. Mirrored hod.
{
  const deleted = ['profile permanently erased',
    'user permanently erased', 'profile permanently wiped',
    'user permanently wiped', 'تم محو الحساب نهائيا',
    'محو الحساب نهائيا', 'تم مسح الحساب نهائيا'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['karenzurlaub',
    'long term disability leave', 'long-term disability leave',
    'extended disability leave', 'disability leave',
    'long term parental leave', 'long term care leave',
    'إجازة عجز طويلة', 'إجازة إعاقة طويلة'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const v of ['مؤكد مائة في المائة', 'متأكد مائة بالمائة',
    'مؤكد مئة في المئة', 'متأكد مئة بالمئة',
    'totally sure', 'absolutely sure', '100 percent sure',
    'one hundred percent sure', 'مؤكد تماما']) {
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
    assert.equal(isHodRecordDeleted({ deleted: v }), true, `hod ${v}`);
  }
  // neighbors: R75 still holds, negatives stay live/active
  assert.equal(normalizeArchivedState({ status: 'account permanently wiped' }).deleted, true);
  assert.equal(normalizeArchivedState({ deleted: 'مؤكد مائة بالمائة' }).deleted, true);
  assert.equal(normalizeArchivedState({ deleted: 'لا لا لا' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'profile permanently erased' },
      { id: 's2', name: 'B', status: 'تم محو الحساب نهائيا' },
      { id: 's3', name: 'C', status: 'karenzurlaub' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
}

// 2) MCP keys: anchored fintech bank accounts
//    (novo/bluevine/lili/found/unit/slash/arc/empower/
//    square/shopify) and *BankAccount spellings
//    (ramp/relay/rho/column/grasshopper/synctera/
//    evolve/jenius/kakao/toss/found/unit/slash/arc/
//    airwallex) survived; *Name anchored.
{
  const banks = ['novo', 'bluevine', 'lili', 'found',
    'unit', 'slash', 'arc', 'empower', 'square', 'shopify',
    'rampBank', 'relayBank', 'rhoBank', 'columnBank',
    'grasshopperBank', 'syncteraBank', 'evolveBank',
    'jeniusBank', 'kakaoBank', 'tossBank', 'foundBank',
    'unitBank', 'slashBank', 'arcBank', 'airwallexBank'];
  const obj: any = { name: 'keep', accountName: 'keep' };
  banks.forEach((b) => { obj[`${b}Account`] = 'x'; obj[`${b}Name`] = 'keep'; });
  const out: any = stripCreds(obj);
  for (const b of banks) {
    assert.ok(!(`${b}Account` in out), `${b}Account stripped`);
    assert.equal(out[`${b}Name`], 'keep', b);
  }
  assert.equal(out.accountName, 'keep');
  // neighbors: R75 mercury/brex/ramp still stripped
  for (const b of ['mercury', 'brex', 'ramp'])
    assert.ok(!(`${b}Account` in stripCreds({ [`${b}Account`]: 'x' })), b);
}

// 3) MCP free text: spind-/türschlüssel, handy-/
//    computer-/laptop-/tablett-/smartphone-/tablet-/
//    modem-/drucker-/kamera-/fernseh-/spielkonsolen-/
//    konsolenpasswort, handy/computer/laptop/haustür/
//    garagen schlüssel, handy/computer code,
//    einladungs-/gutschein-/rabatt-/aktions-/router-/
//    modem-/drucker-/kameracode, zugangs-/eintritts-/
//    sicherheits-/schlüssel-/safe-/koffer-/auto-/
//    motorrad-/routerpin, handy-/computer-/wlanpass
//    labels leaked whole; home/farm hosts (houzz/
//    williams-sonoma/williamssonoma/surlatable/
//    potterybarnkids/pbteen/markandgraham/northerntool/
//    fleetfarm/blainsfarmandfleet/farmandfleet/
//    orscheln/atwoods/bomgaars/runnings/coastalfarm)
//    leaked scheme-less.
{
  for (const t of ['spindschlüssel', 'türschlüssel',
    'handypasswort', 'computerpasswort', 'laptoppasswort',
    'tablettpasswort', 'smartphonepasswort',
    'tabletpasswort', 'modempasswort', 'druckerpasswort',
    'kamerapasswort', 'fernsehpasswort',
    'spielkonsolenpasswort', 'konsolenpasswort',
    'handy schlüssel', 'computer schlüssel',
    'laptop schlüssel', 'haustür schlüssel',
    'garagen schlüssel', 'handy code', 'computer code',
    'einladungscode', 'gutscheincode', 'rabattcode',
    'aktionscode', 'routercode', 'modemcode',
    'druckercode', 'kameracode', 'zugangspin',
    'eintrittspin', 'sicherheitspin', 'schlüsselpin',
    'safepin', 'kofferpin', 'autopin', 'motorradpin',
    'routerpin', 'handypass', 'computerpass', 'wlanpass'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
      `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('handypasswort is required'),
    'handypasswort is required');
  // neighbors: R74/R75 handycode/wlanpasswort/haustürschlüssel
  for (const t of ['handycode', 'computercode',
    'wlanpasswort', 'haustürschlüssel'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)), t);
  const hosts = ['houzz', 'williams-sonoma',
    'williamssonoma', 'surlatable', 'potterybarnkids',
    'pbteen', 'markandgraham', 'northerntool', 'fleetfarm',
    'blainsfarmandfleet', 'farmandfleet', 'orscheln',
    'atwoods', 'bomgaars', 'runnings', 'coastalfarm',
    // neighbors already covered
    'wayfair', 'overstock', 'jossandmain']
    .map((h) => `${h}.com/abdo`);
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): weekly plan
//    انتهت/خلصت الخطة, تم الانتهاء من الخطة, the plan
//    completed reset to not_sent, the plan has errors,
//    plan has error, der plan/plan hat fehler, في
//    أخطاء بالخطة, الخطة بها أخطاء likewise; staff ich
//    kam spät/spaet, ich bin verspätet, i came/arrived
//    late showed absence; scope واحد/اثنان وعشرون يوما,
//    twenty one/two days, ein-/zweiundzwanzig Tage,
//    ثلاثون يوما, thirty days, dreißig Tage, سبعة أشهر,
//    seven months, sieben Monate, اثنا عشر أسبوعا,
//    twelve weeks, zwölf Wochen undefined; action plan
//    the plan is finished/done, plan/the plan is ready,
//    der plan ist fertig counted active.
{
  const confirmed = ['انتهت الخطة', 'خلصت الخطة',
    'تم الانتهاء من الخطة', 'the plan completed'];
  for (const s of confirmed)
    assert.equal(normalizeWeeklyPlanStatus(s), 'confirmed', s);
  const issue = ['the plan has errors', 'plan has error',
    'der plan hat fehler', 'plan hat fehler',
    'في أخطاء بالخطة', 'الخطة بها أخطاء'];
  for (const s of issue)
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
  const late = ['ich kam spät', 'ich kam spaet',
    'ich bin verspätet', 'i came late', 'i arrived late'];
  for (const s of late)
    assert.equal(normalizeStaffAttendanceType(s), 'late_arrival', s);
  const full = ['واحد وعشرون يوما', 'twenty one days',
    'twenty-one days', 'einundzwanzig tage',
    'اثنان وعشرون يوما', 'twenty two days',
    'zweiundzwanzig tage', 'ثلاثون يوما', 'thirty days',
    'dreißig tage', 'سبعة أشهر', 'seven months',
    'sieben monate', 'اثنا عشر أسبوعا', 'twelve weeks',
    'zwölf wochen'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  const done = ['the plan is finished', 'the plan is done',
    'plan is ready', 'the plan is ready',
    'der plan ist fertig'];
  for (const s of done)
    assert.equal(isActionPlanActive({ status: s }), false, s);
  assert.equal(isActionPlanActive({ status: 'قيد المتابعة' }), true);
  // neighbors: R75 the plan is finished/الخطة خلصت weekly,
  // plan has errors, ich kam zu spät, eighteen scope
  assert.equal(normalizeWeeklyPlanStatus('the plan is finished'), 'confirmed');
  assert.equal(normalizeWeeklyPlanStatus('الخطة خلصت'), 'confirmed');
  assert.equal(normalizeWeeklyPlanStatus('plan has errors'), 'issue');
  assert.equal(normalizeStaffAttendanceType('ich kam zu spät'), 'late_arrival');
  assert.equal(normalizeAbsenceScope('ثمانية عشر يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('eighteen days'), 'full_day');
  assert.equal(normalizeAbsenceScope('achtzehn tage'), 'full_day');
  const ss: any = sanitizeSchoolSettings({
    weeklyPlanStatuses: [
      ...confirmed.map((status, i) => ({ id: `c${i}`, status })),
      ...issue.map((status, i) => ({ id: `i${i}`, status })),
    ],
    staffAttendanceRecords: late.map((type, i) => ({
      id: `a${i}`, type,
      absenceScope: full[i % full.length],
      absenceStatus: 'excused',
    })),
    actionPlans: [
      ...done.map((status, i) => ({ id: `d${i}`, status })),
      { id: 'd9', status: 'قيد المتابعة' },
    ],
  });
  assert.deepEqual(ss.weeklyPlanStatuses.map((w: any) => w.status),
    [...confirmed.map(() => 'confirmed'),
      ...issue.map(() => 'issue')]);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.type),
    late.map(() => 'late_arrival'));
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.absenceScope),
    late.map(() => 'full_day'));
  assert.deepEqual(ss.actionPlans.map((p: any) => p.status),
    [...done.map(() => 'RESOLVED'), 'ACTIVE']);
}

// 5) Settings search against the REAL SettingsView
//    keyword strings: رسوم الكورسات, حسابات أولياء
//    الأمور, مصاريف الكورسات, مصروفات الطلاب, حسابات
//    الطلاب/الكورسات, مدفوعات/تحويلات أولياء الأمور,
//    فلوس الطلاب/أولياء الأمور, سداد الأقساط/الرسوم,
//    دفع الأقساط, أقساط الكورسات, مالية أولياء
//    الأمور never matched.
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases = ['رسوم الكورسات', 'حسابات أولياء الأمور',
    'مصاريف الكورسات', 'مصروفات الطلاب', 'حسابات الطلاب',
    'حسابات الكورسات', 'مدفوعات أولياء الأمور',
    'تحويلات أولياء الأمور', 'فلوس الطلاب',
    'فلوس أولياء الأمور', 'سداد الأقساط', 'سداد الرسوم',
    'دفع الأقساط', 'أقساط الكورسات', 'مالية أولياء الأمور'];
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  // neighbors: R75 أقساط الطلاب still matches
  assert.ok(matchesSettingsSearch(item(payment) as any, 'أقساط الطلاب'));
}

// 6) CSV: Devanagari vowel-sign/stress marks
//    (U+093E–094F, U+0951–0957, U+0962/0963) split
//    the row unquoted into a fresh formula cell / hid
//    a leading formula starter. ICS: Yi/Lisu/Vai/Bamum
//    unassigned codepoints (U+A48D–A48F, U+A4C7–A4CF,
//    U+A62C–A63F, U+A6F8–A6FF) survived as blank
//    spoofing; assigned U+A48C/A4D0/32FF/4DB6/31F0 stay.
{
  const ranges: Array<[number, number]> = [
    [0x093E, 0x094F], [0x0951, 0x0957], [0x0962, 0x0963],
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
  // neighbors: Arabic Extended-A U+08D3–08E1 already safe
  for (let cp = 0x08D3; cp <= 0x08E1; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  const icsRanges: Array<[number, number]> = [
    [0xA48D, 0xA48F], [0xA4C7, 0xA4CF],
    [0xA62C, 0xA63F], [0xA6F8, 0xA6FF],
  ];
  const ics = icsRanges.flatMap(([a, b]) =>
    Array.from({ length: b - a + 1 }, (_, i) => a + i));
  for (const cp of ics)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  for (const cp of [0xA48C, 0xA4D0, 0x32FF, 0x4DB6, 0x31F0, 0x31EF]) {
    const d = String.fromCodePoint(cp);
    // 31EF unassigned (already stripped); the rest assigned, kept
    assert.equal(escapeIcsText(`a${d}b`),
      cp === 0x31EF ? 'ab' : `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: bubble-tea/tropical-drink/
//    champagne-bottle/cup-with-straw/sake/tumbler/
//    clinking-beer/baby-bottle symbols typed plain
//    (🧋 🍹 🍾 🥤 🍶 🥃 🍻 🍼) read as wrong password.
{
  const words: Array<[string, string]> = [
    ['🧋', 'bubble tea'], ['🍹', 'tropical drink'],
    ['🍾', 'champagne bottle'], ['🥤', 'cup with straw'],
    ['🍶', 'sake'], ['🥃', 'tumbler'],
    ['🍻', 'clinking beer'], ['🍼', 'baby bottle'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
  // neighbors: shrimp/dumpling/bento/sushi/ramen/fish-cake
  for (const [sym, typed] of [['🍤', 'shrimp'],
    ['🥟', 'dumpling'], ['🍱', 'bento'], ['🍣', 'sushi'],
    ['🍜', 'ramen'], ['🍥', 'fish cake']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts at
//    nightfall, at twilight, bei Dämmerung, at evening,
//    bei Nacht, bei Einbruch der Nacht, bei
//    Nachteinbruch fell back to "now" (PM); bei
//    Tagesbeginn, bei Morgengrauen likewise (AM);
//    at midnight / um Mitternacht likewise (00).
//    Impossible forms must still fall back.
{
  const fb = 12345;
  const pm: Array<[string, number]> = [
    ['6:30 at nightfall', 18], ['6:30 at twilight', 18],
    ['6:30 bei dämmerung', 18], ['6:30 at evening', 18],
    ['6:30 bei nacht', 18],
    ['6:30 bei einbruch der nacht', 18],
    ['6:30 bei nachteinbruch', 18],
  ];
  for (const [s, h] of pm)
    assert.equal(parseUpdatedAt(`2025-12-21 ${s}`, fb),
      new Date(2025, 11, 21, h, 30).getTime(), s);
  const am: Array<[string, number]> = [
    ['6:30 bei tagesbeginn', 6],
    ['6:30 bei morgengrauen', 6],
  ];
  for (const [s, h] of am)
    assert.equal(parseUpdatedAt(`2025-12-21 ${s}`, fb),
      new Date(2025, 11, 21, h, 30).getTime(), s);
  for (const s of ['12:30 at midnight', '12:30 um mitternacht'])
    assert.equal(parseUpdatedAt(`2025-12-21 ${s}`, fb),
      new Date(2025, 11, 21, 0, 30).getTime(), s);
  // neighbors: at dawn/dusk, عند الفجر, bei Tagesanbruch
  assert.equal(parseUpdatedAt('2025-12-21 6:30 at dawn', fb),
    new Date(2025, 11, 21, 6, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 6:30 at dusk', fb),
    new Date(2025, 11, 21, 18, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 6:30 عند الفجر', fb),
    new Date(2025, 11, 21, 6, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 6:30 bei tagesanbruch', fb),
    new Date(2025, 11, 21, 6, 30).getTime());
  assert.equal(parseUpdatedAt('21.12.2025 6:30 at nightfall', fb),
    new Date(2025, 11, 21, 18, 30).getTime());
  assert.equal(parseUpdatedAt('21.12.2025 6:30 bei morgengrauen', fb),
    new Date(2025, 11, 21, 6, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 13:30 at nightfall', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 bei morgengrauen', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round76SettingsMcp20261221: all checks passed');
