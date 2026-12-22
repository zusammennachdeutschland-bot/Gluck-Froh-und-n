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

/** Review23 ROUND95 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round95SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: file/files permanently
//    deleted/removed/erased/wiped, تم حذف/حذف الملف
//    نهائيا and kin restored live (document permanently
//    deleted, تم حذف المستند نهائيا held); extended-term/
//    extended term aunt/uncle/cousin/sibling/brother/
//    sister/nephew/niece/tante/onkel leave,
//    extended-term tantenurlaub/onkelurlaub, إجازة
//    العمة/الخالة/العم/الخال طويلة restored active
//    (extended-term grandma leave, إجازة الجدة طويلة
//    held). Mirrored hod.
{
  const deleted = ['file permanently deleted',
    'file permanently removed',
    'file permanently erased',
    'file permanently wiped',
    'files permanently deleted',
    'files permanently removed',
    'files permanently erased',
    'files permanently wiped',
    'تم حذف الملف نهائيا', 'حذف الملف نهائيا',
    'الملف محذوف نهائيا', 'تم مسح الملف نهائيا',
    'مسح الملف نهائيا', 'الملف ممسوح نهائيا',
    'تم إتلاف الملف نهائيا', 'تم محو الملف نهائيا',
    'إغلاق الملف نهائيا',
    'تم حذف الملف نهائياً', 'حذف الملف نهائياً',
    'الملف محذوف نهائياً'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['extended-term aunt leave',
    'extended term aunt leave',
    'extended-term uncle leave',
    'extended term uncle leave',
    'extended-term cousin leave',
    'extended term cousin leave',
    'extended-term sibling leave',
    'extended term sibling leave',
    'extended-term brother leave',
    'extended term brother leave',
    'extended-term sister leave',
    'extended term sister leave',
    'extended-term nephew leave',
    'extended term nephew leave',
    'extended-term niece leave',
    'extended term niece leave',
    'extended-term tante leave',
    'extended term tante leave',
    'extended-term onkel leave',
    'extended term onkel leave',
    'extended-term tantenurlaub',
    'extended term tantenurlaub',
    'extended-term onkelurlaub',
    'extended term onkelurlaub',
    'إجازة العمة طويلة', 'إجازة الخالة طويلة',
    'إجازة العم طويلة', 'إجازة الخال طويلة'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['document permanently deleted',
    'تم حذف المستند نهائيا', 'extended-term grandma leave',
    'extended term grandma leave', 'إجازة الجدة طويلة'])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'file permanently deleted' },
      { id: 's2', name: 'B', status: 'الملف محذوف نهائيا' },
      { id: 's3', name: 'C', status: 'extended-term aunt leave' },
      { id: 's4', name: 'D', status: 'إجازة العمة طويلة' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: Italian-bank unicredit/intesa/
//    mediobanca/bper *Acct/*Number/*AcctNumber/
//    *AcctNo/*BankAccount/*BankAcct/*BankNumber/
//    *BankBankAccount/*BankBankBankAccount and
//    *Italy/*ItalyAccount/*ItalyAcct/*Italia/
//    *ItaliaAccount/*BankItalyAccount kin survived
//    (unicredit/intesa *Account held). Plain bank
//    keys and *Name anchored/stay.
{
  const banks = ['unicredit', 'intesa', 'mediobanca', 'bper'];
  const keys: string[] = [];
  for (const b of banks)
    for (const suf of ['Acct', 'Number', 'AcctNumber',
      'AcctNo', 'BankAccount', 'BankAcct', 'BankNumber',
      'BankBankAccount', 'BankBankBankAccount',
      'Italy', 'ItalyAccount', 'ItalyAcct',
      'Italia', 'ItaliaAccount', 'BankItalyAccount'])
      keys.push(b + suf);
  const obj: any = { name: 'keep', accountName: 'keep',
    unicredit: 'keep', intesa: 'keep',
    mediobanca: 'keep', bper: 'keep',
    sessionNumber: 'keep',
    unicreditName: 'keep', intesaName: 'keep',
    mediobancaName: 'keep', bperName: 'keep' };
  keys.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of keys)
    assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.unicreditName, 'keep');
  assert.equal(out.intesaName, 'keep');
  assert.equal(out.mediobancaName, 'keep');
  assert.equal(out.bperName, 'keep');
  assert.equal(out.accountName, 'keep');
  assert.equal(out.unicredit, 'keep');
  assert.equal(out.intesa, 'keep');
  assert.equal(out.sessionNumber, 'keep');
  for (const k of ['unicreditAccount', 'intesaAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance kennung spaced/
//    joined/hyphenated and kennungen plural labels
//    (spülmaschine/waschmaschine/trockner/herd/
//    backofen/geschirrspüler/mikrowelle/
//    kaffeemaschine/staubsauger/bügeleisen/toaster/
//    wasserkocher, gefrierschränke/kühlschränke/
//    gefrierschrank/kühlschrank) leaked whole
//    (kennnummer held); lofttops/loftskirts/
//    loftpants/loftjeans/loftsweaters/loftblazers/
//    loftcoats/loftjackets/anntaylortops/
//    anntaylorskirts/loftpetite/loftcurvy/
//    loftmaternity/anntaylorpetite leaked
//    scheme-less (loftoutfits/loftdresses held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} kennung`, `${a}kennung`,
      `${a}-kennung`, `${a} kennungen`,
      `${a}kennungen`, `${a}-kennungen`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('spülmaschine kennung is required'),
    'spülmaschine kennung is required');
  for (const t of ['spülmaschine kennnummer',
    'kühlschrank kennnummer'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)), t);
  const hosts = ['lofttops.com/abdo',
    'loftskirts.com/abdo', 'loftpants.com/abdo',
    'loftjeans.com/abdo', 'loftsweaters.com/abdo',
    'loftblazers.com/abdo', 'loftcoats.com/abdo',
    'loftjackets.com/abdo', 'anntaylortops.com/abdo',
    'anntaylorskirts.com/abdo', 'loftpetite.com/abdo',
    'loftcurvy.com/abdo', 'loftmaternity.com/abdo',
    'anntaylorpetite.com/abdo',
    // neighbors already covered
    'loftoutfits.com/abdo', 'loftdresses.com/abdo',
    'loftfashion.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope خمسة/
//    خمسه وأربعون/وأربعين/واربعون/واربعين يوما,
//    forty five days, fünfundvierzig Tage undefined
//    (أربعة وأربعون يوما / forty four days held).
{
  const full = ['خمسة وأربعون يوما', 'خمسة وأربعين يوما',
    'خمسه وأربعون يوما', 'خمسه وأربعين يوما',
    'خمسة واربعون يوما', 'خمسة واربعين يوما',
    'خمسه واربعون يوما', 'خمسه واربعين يوما',
    'خمسة وأربعون', 'خمس وأربعون يوما',
    'forty five days', 'forty-five days',
    'fünfundvierzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('أربعة وأربعون يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('forty four days'), 'full_day');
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
//    الكورس التعليمي never matched
//    (مصاريف المقرر التعليمي already matched).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases = ['مصاريف الكورس التعليمي',
    'تكاليف الكورس التعليمي',
    'نفقات الكورس التعليمي',
    'مصروفات الكورس التعليمي'];
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المقرر التعليمي'));
}

// 6) CSV: Thai digits U+0E50–0E59 (next digit
//    script after Malayalam) hid a leading formula
//    starter. ICS: Transport/Map unassigned gaps
//    U+1F6D9–1F6DB, U+1F6ED–1F6EF, U+1F6FD–1F6FF
//    survived as blank spoofing (assigned
//    U+1F6D8/U+1F6DC/U+1F6EC/U+1F6F0/U+1F6FC/
//    U+1F700 stay).
{
  for (let cp = 0x0E50; cp <= 0x0E59; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0x1F6D9, 0x1F6DA, 0x1F6DB, 0x1F6ED,
    0x1F6EE, 0x1F6EF, 0x1F6FD, 0x1F6FE, 0x1F6FF])
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  for (const cp of [0x1F6D8, 0x1F6DC, 0x1F6EC, 0x1F6F0,
    0x1F6FC, 0x1F700]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`,
      cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: fresh/romaine/iceberg/green/
//    red leaf/butter/boston/leaf lettuce, lettuce
//    head/leaves/leaf/wrap(s)/salad; fresh/sliced/
//    diced/chopped/peeled/pickled/english/persian/
//    seedless/baby cucumber, cucumber stick(s)/
//    salad/sandwich typed plain read as wrong
//    password (🥬 lettuce, 🥒 cucumber/cucumber
//    slices held).
{
  const words: Array<[string, string]> = [
    ['🥬', 'fresh lettuce'], ['🥬', 'romaine lettuce'],
    ['🥬', 'iceberg lettuce'], ['🥬', 'green lettuce'],
    ['🥬', 'red leaf lettuce'], ['🥬', 'butter lettuce'],
    ['🥬', 'boston lettuce'], ['🥬', 'leaf lettuce'],
    ['🥬', 'lettuce head'], ['🥬', 'lettuce leaves'],
    ['🥬', 'lettuce leaf'], ['🥬', 'lettuce wrap'],
    ['🥬', 'lettuce wraps'], ['🥬', 'lettuce salad'],
    ['🥒', 'fresh cucumber'], ['🥒', 'sliced cucumber'],
    ['🥒', 'diced cucumber'], ['🥒', 'chopped cucumber'],
    ['🥒', 'peeled cucumber'], ['🥒', 'pickled cucumber'],
    ['🥒', 'english cucumber'], ['🥒', 'persian cucumber'],
    ['🥒', 'seedless cucumber'], ['🥒', 'baby cucumber'],
    ['🥒', 'cucumber stick'], ['🥒', 'cucumber sticks'],
    ['🥒', 'cucumber salad'], ['🥒', 'cucumber sandwich'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🥬', 'lettuce'],
    ['🥒', 'cucumber'], ['🥒', 'cucumber slices']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت حلول العتمة, عند/مع حلول عتمة, في حلول
//    العتمة, في/عند/وقت العتمة, bare العتمة/عتمة
//    fell back to "now" (PM-ish, like عند حلول
//    العتمة). Neighbors held. Impossible forms
//    must still fall back.
{
  const fb = 12345;
  const atma = ['حلول العتمة', 'وقت حلول العتمة',
    'عند حلول عتمة', 'مع حلول عتمة',
    'في حلول العتمة', 'في العتمة',
    'عند العتمة', 'وقت العتمة', 'العتمة', 'عتمة'];
  for (const s of atma) {
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`21.12.2025 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`2025-12-21 12:30 ${s}`, fb),
      new Date(2025, 11, 21, 12, 30).getTime(), s);
  }
  for (const s of ['عند حلول العتمة', 'مع حلول العتمة',
    'عند حلول الغسق'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول العتمة', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 عتمة', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round95SettingsMcp20261221: all checks passed');
