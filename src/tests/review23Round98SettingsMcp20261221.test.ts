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

/** Review23 ROUND98 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round98SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: image/images
//    permanently deleted/removed/erased/wiped,
//    تم حذف/مسح الصورة نهائيا and kin restored live
//    (attachment permanently deleted, تم حذف المرفق
//    نهائيا held); extended-term/extended term
//    son-in-law/daughter-in-law/parents-in-law/
//    schwiegersohn/schwiegertochter/
//    schwiegereltern leave, إجازة زوجة الابن/
//    زوج الابنة/الكنة طويلة restored active
//    (extended-term granddaughter leave, إجازة
//    الحفيدة طويلة held). Mirrored hod.
{
  const deleted = ['image permanently deleted',
    'image permanently removed',
    'image permanently erased',
    'image permanently wiped',
    'images permanently deleted',
    'images permanently removed',
    'images permanently erased',
    'images permanently wiped',
    'تم حذف الصورة نهائيا', 'حذف الصورة نهائيا',
    'الصورة محذوفة نهائيا', 'تم مسح الصورة نهائيا',
    'مسح الصورة نهائيا', 'الصورة ممسوحة نهائيا',
    'تم إتلاف الصورة نهائيا', 'تم محو الصورة نهائيا',
    'إغلاق الصورة نهائيا',
    'تم حذف الصورة نهائياً', 'حذف الصورة نهائياً',
    'الصورة محذوفة نهائياً'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['extended-term son-in-law leave',
    'extended term son-in-law leave',
    'extended-term daughter-in-law leave',
    'extended term daughter-in-law leave',
    'extended-term parents-in-law leave',
    'extended term parents-in-law leave',
    'extended-term schwiegersohn leave',
    'extended term schwiegersohn leave',
    'extended-term schwiegertochter leave',
    'extended term schwiegertochter leave',
    'extended-term schwiegereltern leave',
    'extended term schwiegereltern leave',
    'إجازة زوجة الابن طويلة', 'إجازة زوج الابنة طويلة',
    'إجازة الكنة طويلة'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['attachment permanently deleted',
    'تم حذف المرفق نهائيا', 'folder permanently deleted',
    'extended-term granddaughter leave',
    'extended term granddaughter leave',
    'إجازة الحفيدة طويلة'])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'image permanently deleted' },
      { id: 's2', name: 'B', status: 'الصورة محذوفة نهائيا' },
      { id: 's3', name: 'C', status: 'extended-term son-in-law leave' },
      { id: 's4', name: 'D', status: 'إجازة زوجة الابن طويلة' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: Luxembourg-bank spuerkeess/bil/bgl/
//    banqueLuxembourg *Account/*Acct/*Number/
//    *AcctNumber/*AcctNo/*BankAccount/*BankAcct/
//    *BankNumber/*BankBankAccount/
//    *BankBankBankAccount and *Luxembourg/
//    *LuxembourgAccount/*LuxembourgAcct/
//    *Luxemburg/*LuxemburgAccount/
//    *BankLuxembourgAccount kin survived
//    (kbc/belfius *Account held).
//    Plain bank keys and *Name anchored/stay.
{
  const banks = ['spuerkeess', 'bil', 'bgl',
    'banqueLuxembourg'];
  const keys: string[] = [];
  for (const b of banks)
    for (const suf of ['Account', 'Acct', 'Number',
      'AcctNumber', 'AcctNo', 'BankAccount',
      'BankAcct', 'BankNumber', 'BankBankAccount',
      'BankBankBankAccount', 'Luxembourg',
      'LuxembourgAccount', 'LuxembourgAcct',
      'Luxemburg', 'LuxemburgAccount',
      'BankLuxembourgAccount'])
      keys.push(b + suf);
  const obj: any = { name: 'keep', accountName: 'keep',
    spuerkeess: 'keep', bil: 'keep', bgl: 'keep',
    banqueLuxembourg: 'keep', sessionNumber: 'keep',
    spuerkeessName: 'keep', bilName: 'keep',
    bglName: 'keep', banqueLuxembourgName: 'keep' };
  keys.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of keys)
    assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.spuerkeessName, 'keep');
  assert.equal(out.bilName, 'keep');
  assert.equal(out.bglName, 'keep');
  assert.equal(out.banqueLuxembourgName, 'keep');
  assert.equal(out.accountName, 'keep');
  assert.equal(out.spuerkeess, 'keep');
  assert.equal(out.bil, 'keep');
  assert.equal(out.sessionNumber, 'keep');
  for (const k of ['kbcAccount', 'belfiusAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance modellnummer spaced/
//    joined/hyphenated and modellnummern plural labels
//    (spülmaschine/waschmaschine/trockner/herd/
//    backofen/geschirrspüler/mikrowelle/
//    kaffeemaschine/staubsauger/bügeleisen/toaster/
//    wasserkocher, gefrierschränke/kühlschränke/
//    gefrierschrank/kühlschrank) leaked whole
//    (typennummer held); talbotspetite/curvy/
//    maternity/jewelry/bags/swim/sleep/blazers/
//    jackets, chicossweaters/coats/shoes/
//    accessories/jewelry/bags/swim/sleep leaked
//    scheme-less (talbotstops/chicostops held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} modellnummer`,
      `${a}modellnummer`, `${a}-modellnummer`,
      `${a} modellnummern`, `${a}modellnummern`,
      `${a}-modellnummern`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('spülmaschine modellnummer is required'),
    'spülmaschine modellnummer is required');
  for (const t of ['spülmaschine typennummer',
    'kühlschrank typennummer'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)), t);
  const hosts = ['talbotspetite.com/abdo',
    'talbotscurvy.com/abdo',
    'talbotsmaternity.com/abdo',
    'talbotsjewelry.com/abdo', 'talbotsbags.com/abdo',
    'talbotsswim.com/abdo', 'talbotssleep.com/abdo',
    'talbotsblazers.com/abdo',
    'talbotsjackets.com/abdo',
    'chicossweaters.com/abdo', 'chicoscoats.com/abdo',
    'chicosshoes.com/abdo',
    'chicosaccessories.com/abdo',
    'chicosjewelry.com/abdo', 'chicosbags.com/abdo',
    'chicosswim.com/abdo', 'chicossleep.com/abdo',
    // neighbors already covered
    'talbotstops.com/abdo', 'chicostops.com/abdo',
    'talbotsdresses.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope ثمانية/
//    تمانية/ثمانيه/تمانيه/ثمن وأربعون/وأربعين/
//    واربعون/واربعين يوما, forty eight days,
//    achtundvierzig Tage undefined
//    (سبعة وأربعون يوما / forty seven days held).
{
  const full = ['ثمانية وأربعون يوما',
    'ثمانية وأربعين يوما', 'تمانية وأربعون يوما',
    'تمانية وأربعين يوما', 'ثمانيه وأربعون يوما',
    'ثمانيه وأربعين يوما', 'تمانيه وأربعون يوما',
    'تمانيه وأربعين يوما', 'ثمانية واربعون يوما',
    'تمانية واربعين يوما', 'ثمانية وأربعون',
    'ثمن وأربعون يوما',
    'forty eight days', 'forty-eight days',
    'achtundvierzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('سبعة وأربعون يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('forty seven days'), 'full_day');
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
//    الحصص التعليمية never matched
//    (مصاريف الدروس التعليمية already matched).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases = ['مصاريف الحصص التعليمية',
    'تكاليف الحصص التعليمية',
    'نفقات الحصص التعليمية',
    'مصروفات الحصص التعليمية'];
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الدروس التعليمية'));
}

// 6) CSV: Myanmar digits U+1040–1049 (next digit
//    script after Tibetan) hid a leading formula
//    starter. ICS: Supplemental Symbols-B unassigned
//    gaps U+1FA58–1FA5F, U+1FA6E–1FA6F,
//    U+1FA7D–1FA7F, U+1FA8B–1FA8D, U+1FAC7,
//    U+1FAC9–1FACC, U+1FADD–1FADE, U+1FAEB–1FAEE,
//    U+1FAF9–1FAFF survived as blank spoofing
//    (assigned U+1FA57/U+1FA60/U+1FA6D/U+1FA7C/
//    U+1FA8A/U+1FA8E/U+1FAC6/U+1FAC8/U+1FACD/
//    U+1FADC/U+1FADF/U+1FAEA/U+1FAEF/U+1FAF8 stay).
{
  for (let cp = 0x1040; cp <= 0x1049; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0x1FA58, 0x1FA5F, 0x1FA6E, 0x1FA6F,
    0x1FA7D, 0x1FA7F, 0x1FA8B, 0x1FA8D, 0x1FAC7,
    0x1FAC9, 0x1FACC, 0x1FADD, 0x1FADE, 0x1FAEB,
    0x1FAEE, 0x1FAF9, 0x1FAFF])
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  for (const cp of [0x1FA57, 0x1FA60, 0x1FA6D, 0x1FA7C,
    0x1FA8A, 0x1FA8E, 0x1FAC6, 0x1FAC8, 0x1FACD,
    0x1FADC, 0x1FADF, 0x1FAEA, 0x1FAEF, 0x1FAF8]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`,
      cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: sliced/diced/chopped/steamed/
//    boiled/glazed/honey carrot, carrot soup/salad/
//    cake/juice; fresh/sweet/grilled/boiled/steamed/
//    creamed corn, corn soup/salad/bread/cob,
//    corn on the cob typed plain read as wrong
//    password (🥕 carrot/fresh carrot, 🌽 corn held).
{
  const words: Array<[string, string]> = [
    ['🥕', 'sliced carrot'], ['🥕', 'diced carrot'],
    ['🥕', 'chopped carrot'], ['🥕', 'steamed carrot'],
    ['🥕', 'boiled carrot'], ['🥕', 'glazed carrot'],
    ['🥕', 'honey carrot'], ['🥕', 'carrot soup'],
    ['🥕', 'carrot salad'], ['🥕', 'carrot cake'],
    ['🥕', 'carrot juice'],
    ['🌽', 'fresh corn'], ['🌽', 'sweet corn'],
    ['🌽', 'grilled corn'], ['🌽', 'boiled corn'],
    ['🌽', 'steamed corn'], ['🌽', 'creamed corn'],
    ['🌽', 'corn soup'], ['🌽', 'corn salad'],
    ['🌽', 'corn bread'], ['🌽', 'corn cob'],
    ['🌽', 'corn on the cob'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🥕', 'carrot'],
    ['🥕', 'fresh carrot'],
    ['🌽', 'corn']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت حلول العشية, عند/مع حلول عشية, في حلول
//    العشية, في/عند/وقت العشية, bare العشية/عشية
//    fell back to "now" (PM-ish, like عند حلول
//    الشفق). Neighbors held. Impossible forms
//    must still fall back.
{
  const fb = 12345;
  const ashiya = ['حلول العشية', 'وقت حلول العشية',
    'عند حلول عشية', 'مع حلول عشية',
    'في حلول العشية', 'في العشية',
    'عند العشية', 'وقت العشية', 'العشية', 'عشية'];
  for (const s of ashiya) {
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`21.12.2025 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`2025-12-21 12:30 ${s}`, fb),
      new Date(2025, 11, 21, 12, 30).getTime(), s);
  }
  for (const s of ['عند حلول العشية', 'مع حلول العشية',
    'عند حلول الشفق'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول العشية', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 عشية', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round98SettingsMcp20261221: all checks passed');
