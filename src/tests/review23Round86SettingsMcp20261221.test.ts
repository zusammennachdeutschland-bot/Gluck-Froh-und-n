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

/** Review23 ROUND86 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round86SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: archive permanently deleted/
//    erased/wiped, تم حذف الأرشيف نهائيا and kin restored
//    live; long family leave / extended+long
//    familienurlaub restored active (extended family
//    leave, family leave, familienurlaub held).
//    Mirrored hod.
{
  const deleted = ['archive permanently deleted',
    'archive permanently erased', 'archive permanently wiped',
    'تم حذف الأرشيف نهائيا',
    'حذف الأرشيف نهائيا',
    'الأرشيف محذوف نهائيا',
    'تم محو الأرشيف نهائيا',
    'إغلاق الأرشيف نهائيا'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['long family leave',
    'extended familienurlaub', 'long familienurlaub'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  // neighbors: already held, negatives stay
  for (const s of ['extended family leave', 'family leave',
    'familienurlaub', 'long-term family leave'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'archive permanently deleted' },
      { id: 's2', name: 'B', status: 'تم حذف الأرشيف نهائيا' },
      { id: 's3', name: 'C', status: 'long family leave' },
      { id: 's4', name: 'D', status: 'extended family leave' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: regions/fifththird/huntington/mtbank
//    plain *Account already stripped; uncovered
//    huntingtonBank/m&t/m&tBank/mt *Account survived.
//    *Name anchored.
{
  const keys = ['huntingtonBankAccount', 'm&tAccount',
    'm&tBankAccount', 'mtAccount'];
  const obj: any = { name: 'keep', accountName: 'keep' };
  keys.forEach((k) => { obj[k] = 'x'; });
  obj.huntingtonBankName = 'keep'; obj.mtName = 'keep';
  const out: any = stripCreds(obj);
  for (const k of keys)
    assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.huntingtonBankName, 'keep');
  assert.equal(out.mtName, 'keep');
  assert.equal(out.accountName, 'keep');
  for (const b of ['regions', 'fifththird', 'huntington',
    'mtbank', 'regionsbank', 'fifththirdbank'])
    assert.ok(!(`${b}Account` in stripCreds({ [`${b}Account`]: 'x' })), b);
}

// 3) MCP free text: waschmaschinen/trockner
//    schlüssel/code label spellings leaked whole
//    (waschmaschinen-/trocknerpasswort held);
//    pac-sun/pac sun leaked scheme-less
//    (zumiez/pacsun/tillys held).
{
  for (const t of ['waschmaschinen schlüssel',
    'waschmaschinen-schlüssel', 'trockner-schlüssel',
    'waschmaschinen code', 'trockner code',
    'waschmaschinencode', 'trocknercode',
    'waschmaschinen-code', 'trockner-code'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
      `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('waschmaschinen code is required'),
    'waschmaschinen code is required');
  for (const t of ['waschmaschinenpasswort', 'trocknerpasswort',
    'waschmaschine schlüssel', 'trockner schlüssel'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)), t);
  const hosts = ['pac-sun.com/abdo', 'pac sun.com/abdo',
    // neighbors already covered
    'zumiez.com/abdo', 'pacsun.com/abdo', 'tillys.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope ستة
//    وثلاثون/وثلاثين/وتلاتين يوما, thirty six days,
//    sechsunddreißig Tage undefined (thirty five
//    days / خمسة وثلاثون يوما already held).
{
  const full = ['ستة وثلاثون يوما', 'ستة وثلاثين يوما',
    'ستة وتلاتين يوما',
    'thirty six days', 'thirty-six days',
    'sechsunddreißig tage', 'sechsunddreissig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  // neighbors already held
  assert.equal(normalizeAbsenceScope('خمسة وثلاثون يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('thirty five days'), 'full_day');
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
//    keyword strings: مصاريف/تكاليف/نفقات/مصروفات
//    الدورة never matched (مصاريف/تكاليف الكورس and
//    نفقات/مصروفات التدريب already matched).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases = ['مصاريف الدورة', 'تكاليف الدورة',
    'نفقات الدورة', 'مصروفات الدورة'];
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  for (const q of ['مصاريف الكورس', 'تكاليف الكورس',
    'نفقات التدريب', 'مصروفات التدريب'])
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
}

// 6) CSV: Kannada digits U+0CE6–0CEF split the row
//    unquoted into a fresh formula cell / hid a
//    leading formula starter. ICS: U+1EA00–1EBFF
//    checked — wholly unassigned (after the
//    U+1E960–1E9FF tail), survived as blank
//    spoofing; assigned U+1EC71 stays.
{
  for (let cp = 0x0CE6; cp <= 0x0CEF; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0x1EA00, 0x1EA80, 0x1EB00, 0x1EBFF])
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  for (const cp of [0x1E95F, 0x1EC71, 0x1EE00]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`,
      cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: bean/bean-fruit, pea/pea-pod/
//    peapod(s), broccolis/broccoli-fruit typed plain
//    read as wrong password (🫘 beans, 🫛 peas,
//    🥦 broccoli held).
{
  const words: Array<[string, string]> = [
    ['🫘', 'bean'], ['🫘', 'bean fruit'],
    ['🫛', 'pea'], ['🫛', 'pea pod'], ['🫛', 'pea pods'],
    ['🫛', 'peapod'], ['🫛', 'peapods'],
    ['🥦', 'broccolis'], ['🥦', 'broccoli fruit'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🫘', 'beans'],
    ['🫛', 'peas'], ['🥦', 'broccoli']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts عند/مع
//    حلول الليلة/العتمة fell back to "now" (PM).
//    Neighbors عند/مع حلول الليل/الظلام (PM) held.
//    Impossible forms must still fall back.
{
  const fb = 12345;
  const pm = ['عند حلول الليلة', 'مع حلول الليلة',
    'عند حلول العتمة', 'مع حلول العتمة'];
  for (const s of pm) {
    assert.equal(parseUpdatedAt(`2025-12-21 6:30 ${s}`, fb),
      new Date(2025, 11, 21, 18, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`21.12.2025 6:30 ${s}`, fb),
      new Date(2025, 11, 21, 18, 30).getTime(), s);
  }
  for (const s of ['عند حلول الليل', 'مع حلول الليل',
    'عند حلول الظلام', 'مع حلول الظلام'])
    assert.equal(parseUpdatedAt(`2025-12-21 6:30 ${s}`, fb),
      new Date(2025, 11, 21, 18, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 عند حلول الليلة', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round86SettingsMcp20261221: all checks passed');
