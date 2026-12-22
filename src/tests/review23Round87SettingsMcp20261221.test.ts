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

/** Review23 ROUND87 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round87SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: folder permanently deleted/
//    erased/wiped, تم حذف المجلد نهائيا and kin restored
//    live; long parental leave / extended+long
//    elternurlaub restored active (extended parental
//    leave, elternurlaub held). Mirrored hod.
{
  const deleted = ['folder permanently deleted',
    'folder permanently erased', 'folder permanently wiped',
    'تم حذف المجلد نهائيا',
    'حذف المجلد نهائيا',
    'المجلد محذوف نهائيا',
    'تم محو المجلد نهائيا',
    'إغلاق المجلد نهائيا'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['long parental leave',
    'extended elternurlaub', 'long elternurlaub'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  // neighbors: already held, negatives stay
  for (const s of ['extended parental leave', 'parental leave',
    'elternurlaub', 'archive permanently deleted'])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'folder permanently deleted' },
      { id: 's2', name: 'B', status: 'تم حذف المجلد نهائيا' },
      { id: 's3', name: 'C', status: 'long parental leave' },
      { id: 's4', name: 'D', status: 'extended parental leave' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: truist/pnc/keybank/citizens plain and
//    *BankAccount already stripped; uncovered
//    keybankBank/key *Account survived. *Name anchored.
{
  const keys = ['keybankBankAccount', 'keyAccount'];
  const obj: any = { name: 'keep', accountName: 'keep' };
  keys.forEach((k) => { obj[k] = 'x'; });
  obj.keybankName = 'keep'; obj.keyName = 'keep';
  const out: any = stripCreds(obj);
  for (const k of keys)
    assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.keybankName, 'keep');
  assert.equal(out.keyName, 'keep');
  assert.equal(out.accountName, 'keep');
  for (const b of ['truist', 'pnc', 'keybank', 'citizens',
    'truistBank', 'pncBank', 'citizensBank'])
    assert.ok(!(`${b}Account` in stripCreds({ [`${b}Account`]: 'x' })), b);
}

// 3) MCP free text: spülmaschine(n) passwort/pin/
//    schlüssel/code label spellings and herd/
//    geschirrspüler/backofen code leaked whole
//    (herdpasswort/geschirrspülerpasswort held);
//    ae/aeo/aerie/american-eagle/american eagle/
//    expressclothing/express-clothing leaked
//    scheme-less (buckle/express/americaneagle held).
{
  for (const t of ['spülmaschinenpasswort',
    'spülmaschinepasswort', 'spülmaschinenpin',
    'spülmaschinepin', 'spülmaschinenschlüssel',
    'spülmaschineschlüssel', 'spülmaschinen schlüssel',
    'spülmaschine schlüssel', 'spülmaschinen code',
    'spülmaschine code', 'spülmaschinencode',
    'spülmaschinen-code', 'spülmaschine-code',
    'herd code', 'herdcode', 'herd-code',
    'geschirrspüler code', 'geschirrspülercode',
    'geschirrspüler-code', 'backofen code',
    'backofencode', 'backofen-code'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
      `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('spülmaschinen code is required'),
    'spülmaschinen code is required');
  for (const t of ['herdpasswort', 'geschirrspülerpasswort',
    'waschmaschinenpasswort'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)), t);
  const hosts = ['ae.com/abdo', 'aeo.com/abdo',
    'aerie.com/abdo', 'american-eagle.com/abdo',
    'american eagle.com/abdo', 'expressclothing.com/abdo',
    'express-clothing.com/abdo',
    // neighbors already covered
    'buckle.com/abdo', 'express.com/abdo',
    'americaneagle.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope سبعة
//    وثلاثون/وثلاثين/وتلاتين يوما, thirty seven days,
//    siebenunddreißig Tage undefined (thirty six
//    days / ستة وثلاثون يوما already held).
{
  const full = ['سبعة وثلاثون يوما', 'سبعة وثلاثين يوما',
    'سبعة وتلاتين يوما',
    'thirty seven days', 'thirty-seven days',
    'siebenunddreißig tage', 'siebenunddreissig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  // neighbors already held
  assert.equal(normalizeAbsenceScope('ستة وثلاثون يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('thirty six days'), 'full_day');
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
//    البرنامج التدريبي never matched (مصاريف/تكاليف
//    الدورة already matched).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases = ['مصاريف البرنامج التدريبي',
    'تكاليف البرنامج التدريبي',
    'نفقات البرنامج التدريبي',
    'مصروفات البرنامج التدريبي'];
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  for (const q of ['مصاريف الدورة', 'تكاليف الدورة'])
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
}

// 6) CSV: Gujarati digits U+0AE6–0AEF split the row
//    unquoted into a fresh formula cell / hid a
//    leading formula starter. ICS: U+1EC00–1EC70
//    checked — unassigned head before Indic Siyaq
//    (after the U+1EA00–1EBFF tail), survived as
//    blank spoofing; assigned U+1EC71 stays.
{
  for (let cp = 0x0AE6; cp <= 0x0AEF; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0x1EC00, 0x1EC40, 0x1EC6F, 0x1EC70])
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  for (const cp of [0x1EBFF, 0x1EC71, 0x1EE00]) {
    const d = String.fromCodePoint(cp);
    if (cp === 0x1EBFF) {
      assert.equal(escapeIcsText(`a${d}b`), 'ab', cp.toString(16));
    } else {
      assert.equal(escapeIcsText(`a${d}b`), `a${d}b`,
        cp.toString(16));
    }
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: eggplants/aubergine(s)/
//    egg plant(s), capsicums/green pepper(s) typed
//    plain read as wrong password (🍆 eggplant,
//    🫑 bell pepper/pepper/capsicum, 🥕 carrot/
//    carrots held).
{
  const words: Array<[string, string]> = [
    ['🍆', 'eggplants'], ['🍆', 'aubergine'],
    ['🍆', 'aubergines'], ['🍆', 'egg plant'],
    ['🍆', 'egg plants'], ['🍆', 'eggplant fruit'],
    ['🫑', 'capsicums'], ['🫑', 'green pepper'],
    ['🫑', 'green peppers'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🍆', 'eggplant'],
    ['🫑', 'bell pepper'], ['🫑', 'pepper'],
    ['🫑', 'capsicum'], ['🥕', 'carrot'],
    ['🥕', 'carrots']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts عند/مع
//    حلول الغروب/الشفق fell back to "now" (PM).
//    Neighbors عند/مع حلول المغرب/الليلة (PM) held.
//    Impossible forms must still fall back.
{
  const fb = 12345;
  const pm = ['عند حلول الغروب', 'مع حلول الغروب',
    'عند حلول الشفق', 'مع حلول الشفق'];
  for (const s of pm) {
    assert.equal(parseUpdatedAt(`2025-12-21 6:30 ${s}`, fb),
      new Date(2025, 11, 21, 18, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`21.12.2025 6:30 ${s}`, fb),
      new Date(2025, 11, 21, 18, 30).getTime(), s);
  }
  for (const s of ['عند حلول المغرب', 'مع حلول المغرب',
    'عند حلول الليلة', 'مع حلول الليلة'])
    assert.equal(parseUpdatedAt(`2025-12-21 6:30 ${s}`, fb),
      new Date(2025, 11, 21, 18, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 عند حلول الغروب', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round87SettingsMcp20261221: all checks passed');
