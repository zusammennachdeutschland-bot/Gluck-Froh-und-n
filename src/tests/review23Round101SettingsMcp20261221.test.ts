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

/** Review23 ROUND101 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round101SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: video/videos permanently
//    deleted/removed/erased/wiped restored live
//    (picture permanently deleted held); extended-term/
//    extended term stepbrother/stepsister/
//    stiefbruder/stiefschwester leave, إجازة الأخ من
//    زوجة الأب/الأخت من زوجة الأب/الأخ من زوج الأم/
//    الأخت من زوج الأم طويلة restored active
//    (extended-term half-brother leave held).
//    Mirrored hod.
{
  const deleted = ['video permanently deleted',
    'video permanently removed',
    'video permanently erased',
    'video permanently wiped',
    'videos permanently deleted',
    'videos permanently removed',
    'videos permanently erased',
    'videos permanently wiped'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['extended-term stepbrother leave',
    'extended term stepbrother leave',
    'extended-term stepsister leave',
    'extended term stepsister leave',
    'extended-term stiefbruder leave',
    'extended term stiefbruder leave',
    'extended-term stiefschwester leave',
    'extended term stiefschwester leave',
    'إجازة الأخ من زوجة الأب طويلة',
    'إجازة الأخت من زوجة الأب طويلة',
    'إجازة الأخ من زوج الأم طويلة',
    'إجازة الأخت من زوج الأم طويلة'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['picture permanently deleted',
    'extended-term half-brother leave',
    'إجازة الأخ غير الشقيق طويلة'])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'video permanently deleted' },
      { id: 's2', name: 'B', status: 'videos permanently wiped' },
      { id: 's3', name: 'C', status: 'extended-term stepbrother leave' },
      { id: 's4', name: 'D', status: 'إجازة الأخ من زوجة الأب طويلة' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: Czech-bank csob/ceska/fio/airbank
//    *Account/*Acct/*Number/*AcctNumber/*AcctNo/
//    *BankAccount/*BankAcct/*BankNumber/
//    *BankBankAccount/*BankBankBankAccount and
//    *Czech/*CzechAccount/*CzechAcct/*Cesko/
//    *CeskoAccount/*BankCzechAccount kin survived
//    (erste/bawag *Account held).
//    Plain bank keys and *Name anchored/stay.
{
  const banks = ['csob', 'ceska', 'fio', 'airbank'];
  const keys: string[] = [];
  for (const b of banks)
    for (const suf of ['Account', 'Acct', 'Number',
      'AcctNumber', 'AcctNo', 'BankAccount',
      'BankAcct', 'BankNumber', 'BankBankAccount',
      'BankBankBankAccount', 'Czech',
      'CzechAccount', 'CzechAcct',
      'Cesko', 'CeskoAccount',
      'BankCzechAccount'])
      keys.push(b + suf);
  const obj: any = { name: 'keep', accountName: 'keep',
    csob: 'keep', ceska: 'keep', fio: 'keep',
    airbank: 'keep', sessionNumber: 'keep',
    csobName: 'keep', ceskaName: 'keep',
    fioName: 'keep', airbankName: 'keep' };
  keys.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of keys)
    assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.csobName, 'keep');
  assert.equal(out.ceskaName, 'keep');
  assert.equal(out.fioName, 'keep');
  assert.equal(out.airbankName, 'keep');
  assert.equal(out.accountName, 'keep');
  assert.equal(out.csob, 'keep');
  assert.equal(out.fio, 'keep');
  assert.equal(out.sessionNumber, 'keep');
  for (const k of ['ersteAccount', 'bawagAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance produktnummer spaced/
//    joined/hyphenated and produktnummern plural labels
//    (spülmaschine/waschmaschine/trockner/herd/
//    backofen/geschirrspüler/mikrowelle/
//    kaffeemaschine/staubsauger/bügeleisen/toaster/
//    wasserkocher, gefrierschränke/kühlschränke/
//    gefrierschrank/kühlschrank) leaked whole
//    (artikelnummer held); coldwatercreektops/dresses/
//    skirts/pants/jeans/shirts/sweaters/coats/shoes/
//    accessories/petite/curvy/maternity/jewelry/bags/
//    swim/sleep/blazers/jackets leaked scheme-less
//    (expresstops/jjilltops held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} produktnummer`,
      `${a}produktnummer`, `${a}-produktnummer`,
      `${a} produktnummern`, `${a}produktnummern`,
      `${a}-produktnummern`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('spülmaschine produktnummer is required'),
    'spülmaschine produktnummer is required');
  for (const t of ['spülmaschine artikelnummer',
    'kühlschrank artikelnummer'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)), t);
  const hosts = ['coldwatercreektops.com/abdo',
    'coldwatercreekdresses.com/abdo',
    'coldwatercreekskirts.com/abdo',
    'coldwatercreekpants.com/abdo',
    'coldwatercreekjeans.com/abdo',
    'coldwatercreekshirts.com/abdo',
    'coldwatercreeksweaters.com/abdo',
    'coldwatercreekcoats.com/abdo',
    'coldwatercreekshoes.com/abdo',
    'coldwatercreekaccessories.com/abdo',
    'coldwatercreekpetite.com/abdo',
    'coldwatercreekcurvy.com/abdo',
    'coldwatercreekmaternity.com/abdo',
    'coldwatercreekjewelry.com/abdo',
    'coldwatercreekbags.com/abdo',
    'coldwatercreekswim.com/abdo',
    'coldwatercreeksleep.com/abdo',
    'coldwatercreekblazers.com/abdo',
    'coldwatercreekjackets.com/abdo',
    // neighbors already covered
    'expresstops.com/abdo', 'jjilltops.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope واحد/احد/
//    أحد/واحدة/إحدى وخمسون/وخمسين يوما, fifty one
//    days, einundfünfzig Tage undefined
//    (خمسين يوما / fifty days held).
{
  const full = ['واحد وخمسون يوما', 'واحد وخمسين يوما',
    'احد وخمسون يوما', 'احد وخمسين يوما',
    'أحد وخمسون يوما', 'أحد وخمسين يوما',
    'واحدة وخمسون يوما', 'واحدة وخمسين يوما',
    'إحدى وخمسون يوما', 'إحدى وخمسين يوما',
    'واحد وخمسون',
    'fifty one days', 'fifty-one days',
    'einundfünfzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('خمسين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('fifty days'), 'full_day');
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
//    الدورات التعليمية never matched
//    (مصاريف المقررات التعليمية already matched).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases = ['مصاريف الدورات التعليمية',
    'تكاليف الدورات التعليمية',
    'نفقات الدورات التعليمية',
    'مصروفات الدورات التعليمية'];
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المقررات التعليمية'));
}

// 6) CSV: Limbu digits U+1946–194F (next digit
//    script after Mongolian) hid a leading formula
//    starter. ICS: unassigned gap after CJK Ext B,
//    U+2A6E0–U+2A6FF, survived as blank spoofing
//    (assigned U+2A6DF/U+2A700 stay,
//    U+1FFFD already stripped).
{
  for (let cp = 0x1946; cp <= 0x194F; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0x2A6E0, 0x2A6E1, 0x2A6F0,
    0x2A6FF, 0x1FFFD])
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  for (const cp of [0x2A6DF, 0x2A700]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`,
      cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: potato soup/salad/sauce/juice,
//    grilled/boiled/steamed/dried/diced/chopped
//    potato; carrot sauce, grilled/baked/mashed/
//    dried/purple/yellow carrot typed plain read as
//    wrong password (🥔 potato/fresh potato,
//    🥕 carrot/carrot soup held).
{
  const words: Array<[string, string]> = [
    ['🥔', 'potato soup'], ['🥔', 'potato salad'],
    ['🥔', 'potato sauce'], ['🥔', 'potato juice'],
    ['🥔', 'grilled potato'], ['🥔', 'boiled potato'],
    ['🥔', 'steamed potato'], ['🥔', 'dried potato'],
    ['🥔', 'diced potato'], ['🥔', 'chopped potato'],
    ['🥕', 'carrot sauce'], ['🥕', 'grilled carrot'],
    ['🥕', 'baked carrot'], ['🥕', 'mashed carrot'],
    ['🥕', 'dried carrot'], ['🥕', 'purple carrot'],
    ['🥕', 'yellow carrot'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🥔', 'potato'],
    ['🥔', 'fresh potato'],
    ['🥕', 'carrot'],
    ['🥕', 'carrot soup']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت حلول الديجور, عند/مع حلول ديجور, في حلول
//    الديجور, في/عند/وقت الديجور, bare الديجور/ديجور
//    fell back to "now" (PM-ish, like عند حلول
//    الدجى). Neighbors held. Impossible forms
//    must still fall back.
{
  const fb = 12345;
  const dijur = ['حلول الديجور', 'وقت حلول الديجور',
    'عند حلول ديجور', 'مع حلول ديجور',
    'في حلول الديجور', 'في الديجور',
    'عند الديجور', 'وقت الديجور', 'الديجور', 'ديجور'];
  for (const s of dijur) {
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`21.12.2025 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`2025-12-21 12:30 ${s}`, fb),
      new Date(2025, 11, 21, 12, 30).getTime(), s);
  }
  for (const s of ['عند حلول الديجور', 'مع حلول الديجور',
    'عند حلول الدجى'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول الديجور', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 ديجور', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round101SettingsMcp20261221: all checks passed');
