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

/** Review23 ROUND99 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round99SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: photo/photos permanently
//    deleted/removed/erased/wiped restored live
//    (image permanently deleted, تم حذف الصورة
//    نهائيا held); extended-term/extended term
//    stepmother/stepfather/stepdaughter/stepson/
//    stiefmutter/stiefvater/stieftochter/stiefsohn
//    leave, إجازة زوجة الأب/زوج الأم/ابن الزوجة/
//    بنت الزوجة/ابن الزوج/بنت الزوج طويلة restored
//    active (extended-term son-in-law leave, إجازة
//    زوجة الابن طويلة held). Mirrored hod.
{
  const deleted = ['photo permanently deleted',
    'photo permanently removed',
    'photo permanently erased',
    'photo permanently wiped',
    'photos permanently deleted',
    'photos permanently removed',
    'photos permanently erased',
    'photos permanently wiped'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['extended-term stepmother leave',
    'extended term stepmother leave',
    'extended-term stepfather leave',
    'extended term stepfather leave',
    'extended-term stepdaughter leave',
    'extended term stepdaughter leave',
    'extended-term stepson leave',
    'extended term stepson leave',
    'extended-term stiefmutter leave',
    'extended term stiefmutter leave',
    'extended-term stiefvater leave',
    'extended term stiefvater leave',
    'extended-term stieftochter leave',
    'extended term stieftochter leave',
    'extended-term stiefsohn leave',
    'extended term stiefsohn leave',
    'إجازة زوجة الأب طويلة', 'إجازة زوج الأم طويلة',
    'إجازة ابن الزوجة طويلة', 'إجازة بنت الزوجة طويلة',
    'إجازة ابن الزوج طويلة', 'إجازة بنت الزوج طويلة'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['image permanently deleted',
    'تم حذف الصورة نهائيا', 'attachment permanently deleted',
    'extended-term son-in-law leave',
    'extended term son-in-law leave',
    'إجازة زوجة الابن طويلة'])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'photo permanently deleted' },
      { id: 's2', name: 'B', status: 'photos permanently wiped' },
      { id: 's3', name: 'C', status: 'extended-term stepmother leave' },
      { id: 's4', name: 'D', status: 'إجازة زوجة الأب طويلة' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: Swiss-bank ubs/postfinance/
//    raiffeisen/zkb *Account/*Acct/*Number/
//    *AcctNumber/*AcctNo/*BankAccount/*BankAcct/
//    *BankNumber/*BankBankAccount/
//    *BankBankBankAccount and *Switzerland/
//    *SwitzerlandAccount/*SwitzerlandAcct/
//    *Schweiz/*SchweizAccount/
//    *BankSwitzerlandAccount kin survived
//    (spuerkeess/bil *Account held).
//    Plain bank keys and *Name anchored/stay.
{
  const banks = ['ubs', 'postfinance', 'raiffeisen', 'zkb'];
  const keys: string[] = [];
  for (const b of banks)
    for (const suf of ['Account', 'Acct', 'Number',
      'AcctNumber', 'AcctNo', 'BankAccount',
      'BankAcct', 'BankNumber', 'BankBankAccount',
      'BankBankBankAccount', 'Switzerland',
      'SwitzerlandAccount', 'SwitzerlandAcct',
      'Schweiz', 'SchweizAccount',
      'BankSwitzerlandAccount'])
      keys.push(b + suf);
  const obj: any = { name: 'keep', accountName: 'keep',
    ubs: 'keep', postfinance: 'keep',
    raiffeisen: 'keep', zkb: 'keep',
    sessionNumber: 'keep',
    ubsName: 'keep', postfinanceName: 'keep',
    raiffeisenName: 'keep', zkbName: 'keep' };
  keys.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of keys)
    assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.ubsName, 'keep');
  assert.equal(out.postfinanceName, 'keep');
  assert.equal(out.raiffeisenName, 'keep');
  assert.equal(out.zkbName, 'keep');
  assert.equal(out.accountName, 'keep');
  assert.equal(out.ubs, 'keep');
  assert.equal(out.postfinance, 'keep');
  assert.equal(out.sessionNumber, 'keep');
  for (const k of ['spuerkeessAccount', 'bilAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance gerätenummer spaced/
//    joined/hyphenated and gerätenummern plural labels
//    (spülmaschine/waschmaschine/trockner/herd/
//    backofen/geschirrspüler/mikrowelle/
//    kaffeemaschine/staubsauger/bügeleisen/toaster/
//    wasserkocher, gefrierschränke/kühlschränke/
//    gefrierschrank/kühlschrank) leaked whole
//    (modellnummer held); jjilltops/dresses/skirts/
//    pants/jeans/sweaters/coats/shoes/accessories/
//    petite/curvy/maternity/jewelry/bags/swim/sleep/
//    blazers/jackets leaked scheme-less
//    (talbotstops/chicossweaters held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} gerätenummer`,
      `${a}gerätenummer`, `${a}-gerätenummer`,
      `${a} gerätenummern`, `${a}gerätenummern`,
      `${a}-gerätenummern`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('spülmaschine gerätenummer is required'),
    'spülmaschine gerätenummer is required');
  for (const t of ['spülmaschine modellnummer',
    'kühlschrank modellnummer'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)), t);
  const hosts = ['jjilltops.com/abdo',
    'jjilldresses.com/abdo', 'jjillskirts.com/abdo',
    'jjillpants.com/abdo', 'jjilljeans.com/abdo',
    'jjillsweaters.com/abdo', 'jjillcoats.com/abdo',
    'jjillshoes.com/abdo', 'jjillaccessories.com/abdo',
    'jjillpetite.com/abdo', 'jjillcurvy.com/abdo',
    'jjillmaternity.com/abdo', 'jjilljewelry.com/abdo',
    'jjillbags.com/abdo', 'jjillswim.com/abdo',
    'jjillsleep.com/abdo', 'jjillblazers.com/abdo',
    'jjilljackets.com/abdo',
    // neighbors already covered
    'talbotstops.com/abdo', 'chicossweaters.com/abdo',
    'talbotspetite.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope تسعة/
//    تسعه/تسع وأربعون/وأربعين/واربعون/واربعين يوما,
//    forty nine days, neunundvierzig Tage undefined
//    (ثمانية وأربعون يوما / forty eight days held).
{
  const full = ['تسعة وأربعون يوما',
    'تسعة وأربعين يوما', 'تسعه وأربعون يوما',
    'تسعه وأربعين يوما', 'تسعة واربعون يوما',
    'تسعة واربعين يوما', 'تسعه واربعون يوما',
    'تسعه واربعين يوما', 'تسعة وأربعون',
    'تسع وأربعون يوما',
    'forty nine days', 'forty-nine days',
    'neunundvierzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('ثمانية وأربعون يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('forty eight days'), 'full_day');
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
//    المحاضرات التعليمية never matched
//    (مصاريف الحصص التعليمية already matched).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases = ['مصاريف المحاضرات التعليمية',
    'تكاليف المحاضرات التعليمية',
    'نفقات المحاضرات التعليمية',
    'مصروفات المحاضرات التعليمية'];
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الحصص التعليمية'));
}

// 6) CSV: Khmer digits U+17E0–17E9 (next digit
//    script after Myanmar) hid a leading formula
//    starter. ICS: Symbols for Legacy Computing
//    unassigned gaps U+1FB93, U+1FBFB–1FBFF
//    survived as blank spoofing
//    (assigned U+1FB00/U+1FB92/U+1FB94/U+1FBF9/
//    U+1FBFA stay).
{
  for (let cp = 0x17E0; cp <= 0x17E9; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0x1FB93, 0x1FBFB, 0x1FBFC,
    0x1FBFD, 0x1FBFE, 0x1FBFF])
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  for (const cp of [0x1FB00, 0x1FB92, 0x1FB94,
    0x1FBF9, 0x1FBFA]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`,
      cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: cucumber soup/juice/sauce,
//    diced/chopped/grilled/roasted/dried cucumber;
//    broccoli soup/salad/sauce/juice, diced/
//    chopped/grilled/roasted/dried/baby broccoli
//    typed plain read as wrong password
//    (🥒 cucumber/fresh cucumber, 🥦 broccoli/
//    fresh broccoli held).
{
  const words: Array<[string, string]> = [
    ['🥒', 'cucumber soup'], ['🥒', 'cucumber juice'],
    ['🥒', 'cucumber sauce'], ['🥒', 'diced cucumber'],
    ['🥒', 'chopped cucumber'], ['🥒', 'grilled cucumber'],
    ['🥒', 'roasted cucumber'], ['🥒', 'dried cucumber'],
    ['🥦', 'broccoli soup'], ['🥦', 'broccoli salad'],
    ['🥦', 'broccoli sauce'], ['🥦', 'broccoli juice'],
    ['🥦', 'diced broccoli'], ['🥦', 'chopped broccoli'],
    ['🥦', 'grilled broccoli'], ['🥦', 'roasted broccoli'],
    ['🥦', 'dried broccoli'], ['🥦', 'baby broccoli'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🥒', 'cucumber'],
    ['🥒', 'fresh cucumber'],
    ['🥦', 'broccoli'],
    ['🥦', 'fresh broccoli']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت حلول الظلمة, عند/مع حلول ظلمة, في حلول
//    الظلمة, في/عند/وقت الظلمة, bare الظلمة/ظلمة
//    fell back to "now" (PM-ish, like عند حلول
//    العشية). Neighbors held. Impossible forms
//    must still fall back.
{
  const fb = 12345;
  const zulma = ['حلول الظلمة', 'وقت حلول الظلمة',
    'عند حلول ظلمة', 'مع حلول ظلمة',
    'في حلول الظلمة', 'في الظلمة',
    'عند الظلمة', 'وقت الظلمة', 'الظلمة', 'ظلمة'];
  for (const s of zulma) {
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`21.12.2025 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`2025-12-21 12:30 ${s}`, fb),
      new Date(2025, 11, 21, 12, 30).getTime(), s);
  }
  for (const s of ['عند حلول الظلمة', 'مع حلول الظلمة',
    'عند حلول العشية'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول الظلمة', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 ظلمة', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round99SettingsMcp20261221: all checks passed');
