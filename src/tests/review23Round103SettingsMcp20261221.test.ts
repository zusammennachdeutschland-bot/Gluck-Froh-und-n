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

/** Review23 ROUND103 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round103SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: recording/recordings
//    permanently deleted/removed/erased/wiped restored
//    live (audio permanently deleted held); extended-term/
//    extended term stepfamily/stepfamilies/stieffamilie/
//    step-grandparent/stepgrandparent/step-grandmother/
//    step-grandfather/stiefgroßmutter/stiefgrossmutter/
//    stiefgroßvater/stiefgrossvater leave, إجازة جدة
//    الزوجة/جد الزوجة/جدة الزوج/جد الزوج طويلة restored
//    active (extended-term stepparent leave held).
//    Mirrored hod.
{
  const deleted = ['recording permanently deleted',
    'recording permanently removed',
    'recording permanently erased',
    'recording permanently wiped',
    'recordings permanently deleted',
    'recordings permanently removed',
    'recordings permanently erased',
    'recordings permanently wiped'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['extended-term stepfamily leave',
    'extended term stepfamily leave',
    'extended-term stepfamilies leave',
    'extended term stepfamilies leave',
    'extended-term stieffamilie leave',
    'extended term stieffamilie leave',
    'extended-term step-grandparent leave',
    'extended term step-grandparent leave',
    'extended-term stepgrandparent leave',
    'extended term stepgrandparent leave',
    'extended-term step-grandmother leave',
    'extended term step-grandmother leave',
    'extended-term step-grandfather leave',
    'extended term step-grandfather leave',
    'extended-term stiefgroßmutter leave',
    'extended term stiefgroßmutter leave',
    'extended-term stiefgrossmutter leave',
    'extended term stiefgrossmutter leave',
    'extended-term stiefgroßvater leave',
    'extended term stiefgroßvater leave',
    'extended-term stiefgrossvater leave',
    'extended term stiefgrossvater leave',
    'إجازة جدة الزوجة طويلة',
    'إجازة جد الزوجة طويلة',
    'إجازة جدة الزوج طويلة',
    'إجازة جد الزوج طويلة'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['audio permanently deleted',
    'extended-term stepparent leave',
    'إجازة أبناء الزوجة طويلة'])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'recording permanently deleted' },
      { id: 's2', name: 'B', status: 'recordings permanently wiped' },
      { id: 's3', name: 'C', status: 'extended-term stepfamily leave' },
      { id: 's4', name: 'D', status: 'إجازة جدة الزوجة طويلة' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: Hungarian-bank granit/khbank/magnet/takarek
//    *Account/*Acct/*Number/*AcctNumber/*AcctNo/
//    *BankAccount/*BankAcct/*BankNumber/
//    *BankBankAccount/*BankBankBankAccount and
//    *Hungary/*HungaryAccount/*HungaryAcct/*Magyar/
//    *MagyarAccount/*BankHungaryAccount kin survived
//    (tatra/vub *Account held).
//    Plain bank keys and *Name anchored/stay.
{
  const banks = ['granit', 'khbank', 'magnet', 'takarek'];
  const keys: string[] = [];
  for (const b of banks)
    for (const suf of ['Account', 'Acct', 'Number',
      'AcctNumber', 'AcctNo', 'BankAccount',
      'BankAcct', 'BankNumber', 'BankBankAccount',
      'BankBankBankAccount', 'Hungary',
      'HungaryAccount', 'HungaryAcct',
      'Magyar', 'MagyarAccount',
      'BankHungaryAccount'])
      keys.push(b + suf);
  const obj: any = { name: 'keep', accountName: 'keep',
    granit: 'keep', khbank: 'keep', magnet: 'keep',
    takarek: 'keep', sessionNumber: 'keep',
    granitName: 'keep', khbankName: 'keep',
    magnetName: 'keep', takarekName: 'keep' };
  keys.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of keys)
    assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.granitName, 'keep');
  assert.equal(out.khbankName, 'keep');
  assert.equal(out.magnetName, 'keep');
  assert.equal(out.takarekName, 'keep');
  assert.equal(out.accountName, 'keep');
  assert.equal(out.granit, 'keep');
  assert.equal(out.magnet, 'keep');
  assert.equal(out.sessionNumber, 'keep');
  for (const k of ['tatraAccount', 'vubAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance auftragsnummer spaced/
//    joined/hyphenated and auftragsnummern plural labels
//    (spülmaschine/waschmaschine/trockner/herd/
//    backofen/geschirrspüler/mikrowelle/
//    kaffeemaschine/staubsauger/bügeleisen/toaster/
//    wasserkocher, gefrierschränke/kühlschränke/
//    gefrierschrank/kühlschrank) leaked whole
//    (liefernummer held); lululemontops/dresses/skirts/
//    pants/jeans/shirts/sweaters/coats/shoes/
//    accessories/petite/curvy/maternity/jewelry/bags/
//    swim/sleep/blazers/jackets leaked scheme-less
//    (athletatops/coldwatercreektops held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} auftragsnummer`,
      `${a}auftragsnummer`, `${a}-auftragsnummer`,
      `${a} auftragsnummern`, `${a}auftragsnummern`,
      `${a}-auftragsnummern`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('spülmaschine auftragsnummer is required'),
    'spülmaschine auftragsnummer is required');
  for (const t of ['spülmaschine liefernummer',
    'kühlschrank liefernummer'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)), t);
  const hosts = ['lululemontops.com/abdo',
    'lululemondresses.com/abdo',
    'lululemonskirts.com/abdo',
    'lululemonpants.com/abdo',
    'lululemonjeans.com/abdo',
    'lululemonshirts.com/abdo',
    'lululemonsweaters.com/abdo',
    'lululemoncoats.com/abdo',
    'lululemonshoes.com/abdo',
    'lululemonaccessories.com/abdo',
    'lululemonpetite.com/abdo',
    'lululemoncurvy.com/abdo',
    'lululemonmaternity.com/abdo',
    'lululemonjewelry.com/abdo',
    'lululemonbags.com/abdo',
    'lululemonswim.com/abdo',
    'lululemonsleep.com/abdo',
    'lululemonblazers.com/abdo',
    'lululemonjackets.com/abdo',
    // neighbors already covered
    'athletatops.com/abdo', 'coldwatercreektops.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope ثلاثة/تلاتة/
//    ثلاث/تلات/ثلاثه وخمسون/وخمسين يوما, fifty three
//    days, dreiundfünfzig Tage undefined
//    (اتنين وخمسين يوما / fifty two days held).
{
  const full = ['ثلاثة وخمسون يوما', 'ثلاثة وخمسين يوما',
    'تلاتة وخمسون يوما', 'تلاتة وخمسين يوما',
    'ثلاث وخمسون يوما', 'ثلاث وخمسين يوما',
    'تلات وخمسون يوما', 'تلات وخمسين يوما',
    'ثلاثه وخمسون يوما', 'ثلاثه وخمسين يوما',
    'تلاتة وخمسون',
    'fifty three days', 'fifty-three days',
    'dreiundfünfzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('اتنين وخمسين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('fifty two days'), 'full_day');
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
//    الندوات التعليمية never matched
//    (مصاريف الكورسات التعليمية already matched).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases = ['مصاريف الندوات التعليمية',
    'تكاليف الندوات التعليمية',
    'نفقات الندوات التعليمية',
    'مصروفات الندوات التعليمية'];
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الكورسات التعليمية'));
}

// 6) CSV: Tai Tham digits U+1A80–1A89 (next digit
//    script after New Tai Lue) hid a leading formula
//    starter. ICS: unassigned gap after CJK Ext D,
//    U+2B81E–U+2B81F, survived as blank spoofing
//    (assigned U+2B81D/U+2B820 stay,
//    U+2B73A already stripped).
{
  for (let cp = 0x1A80; cp <= 0x1A89; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0x2B81E, 0x2B81F, 0x2B73A])
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  for (const cp of [0x2B81D, 0x2B820]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`,
      cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: roast/stuffed/scalloped/
//    fingerling/golden/idaho/wild/organic/raw/whole
//    potato, potato hash/pancakes; roast/fried/wild/
//    organic/raw/whole/sweet/buttered carrot typed
//    plain read as wrong password (🥔 potato/sliced
//    potato, 🥕 carrot/red carrot held).
{
  const words: Array<[string, string]> = [
    ['🥔', 'roast potato'], ['🥔', 'stuffed potato'],
    ['🥔', 'scalloped potato'], ['🥔', 'fingerling potato'],
    ['🥔', 'golden potato'], ['🥔', 'idaho potato'],
    ['🥔', 'wild potato'], ['🥔', 'organic potato'],
    ['🥔', 'raw potato'], ['🥔', 'whole potato'],
    ['🥔', 'potato hash'], ['🥔', 'potato pancakes'],
    ['🥕', 'roast carrot'], ['🥕', 'fried carrot'],
    ['🥕', 'wild carrot'], ['🥕', 'organic carrot'],
    ['🥕', 'raw carrot'], ['🥕', 'whole carrot'],
    ['🥕', 'sweet carrot'], ['🥕', 'buttered carrot'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🥔', 'potato'],
    ['🥔', 'sliced potato'],
    ['🥕', 'carrot'],
    ['🥕', 'red carrot']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت حلول السدفة, عند/مع حلول سدفة, في حلول
//    السدفة, في/عند/وقت السدفة, bare السدفة/سدفة
//    fell back to "now" (PM-ish, like عند حلول
//    الحندس). Neighbors held. Impossible forms
//    must still fall back.
{
  const fb = 12345;
  const sadfa = ['حلول السدفة', 'وقت حلول السدفة',
    'عند حلول سدفة', 'مع حلول سدفة',
    'في حلول السدفة', 'في السدفة',
    'عند السدفة', 'وقت السدفة', 'السدفة', 'سدفة'];
  for (const s of sadfa) {
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`21.12.2025 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`2025-12-21 12:30 ${s}`, fb),
      new Date(2025, 11, 21, 12, 30).getTime(), s);
  }
  for (const s of ['عند حلول السدفة', 'مع حلول السدفة',
    'عند حلول الحندس'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول السدفة', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 سدفة', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round103SettingsMcp20261221: all checks passed');
