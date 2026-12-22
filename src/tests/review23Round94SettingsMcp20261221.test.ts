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

/** Review23 ROUND94 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round94SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: document/documents
//    permanently deleted/removed/erased/wiped,
//    تم حذف/حذف المستند نهائيا and kin restored live
//    (object permanently deleted, تم حذف العنصر
//    نهائيا held); extended-term/extended term
//    grandma/grandmother/grandpa/grandfather/
//    grandparent(s)/nanny/caregiver/carer/adoption/
//    foster/oma/opa leave, extended-term
//    großmutterurlaub/grossmutterurlaub, إجازة
//    الجدة/الجد طويلة restored active (extended-term
//    mum leave, إجازة الأمومة طويلة held). Mirrored hod.
{
  const deleted = ['document permanently deleted',
    'document permanently removed',
    'document permanently erased',
    'document permanently wiped',
    'documents permanently deleted',
    'documents permanently removed',
    'documents permanently erased',
    'documents permanently wiped',
    'تم حذف المستند نهائيا', 'حذف المستند نهائيا',
    'المستند محذوف نهائيا', 'تم مسح المستند نهائيا',
    'مسح المستند نهائيا', 'المستند ممسوح نهائيا',
    'تم إتلاف المستند نهائيا', 'تم محو المستند نهائيا',
    'إغلاق المستند نهائيا',
    'تم حذف المستند نهائياً', 'حذف المستند نهائياً',
    'المستند محذوف نهائياً'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['extended-term grandma leave',
    'extended term grandma leave',
    'extended-term grandmother leave',
    'extended term grandmother leave',
    'extended-term grandpa leave',
    'extended term grandpa leave',
    'extended-term grandfather leave',
    'extended term grandfather leave',
    'extended-term grandparent leave',
    'extended term grandparent leave',
    'extended-term grandparents leave',
    'extended term grandparents leave',
    'extended-term nanny leave',
    'extended term nanny leave',
    'extended-term caregiver leave',
    'extended term caregiver leave',
    'extended-term carer leave',
    'extended term carer leave',
    'extended-term adoption leave',
    'extended term adoption leave',
    'extended-term foster leave',
    'extended term foster leave',
    'extended-term oma leave', 'extended term oma leave',
    'extended-term opa leave', 'extended term opa leave',
    'extended-term großmutterurlaub',
    'extended term großmutterurlaub',
    'extended-term grossmutterurlaub',
    'extended term grossmutterurlaub',
    'إجازة الجدة طويلة', 'إجازة الجد طويلة'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['object permanently deleted',
    'تم حذف العنصر نهائيا', 'extended-term mum leave',
    'extended term mum leave', 'إجازة الأمومة طويلة'])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'document permanently deleted' },
      { id: 's2', name: 'B', status: 'تم حذف المستند نهائيا' },
      { id: 's3', name: 'C', status: 'extended-term grandma leave' },
      { id: 's4', name: 'D', status: 'إجازة الجدة طويلة' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: French-bank bnp/paribas/
//    creditAgricole/societeGenerale *Acct/*Number/
//    *AcctNumber/*AcctNo/*BankAccount/*BankAcct/
//    *BankNumber/*BankBankAccount/
//    *BankBankBankAccount and *France/*FranceAccount/
//    *FranceAcct/*Frankreich/*FrankreichAccount/
//    *BankFranceAccount kin survived (*Account held).
//    Plain bank keys and *Name anchored/stay.
{
  const banks = ['bnp', 'paribas', 'creditAgricole',
    'societeGenerale'];
  const keys: string[] = [];
  for (const b of banks)
    for (const suf of ['Acct', 'Number', 'AcctNumber',
      'AcctNo', 'BankAccount', 'BankAcct', 'BankNumber',
      'BankBankAccount', 'BankBankBankAccount',
      'France', 'FranceAccount', 'FranceAcct',
      'Frankreich', 'FrankreichAccount',
      'BankFranceAccount'])
      keys.push(b + suf);
  const obj: any = { name: 'keep', accountName: 'keep',
    bnp: 'keep', paribas: 'keep',
    creditAgricole: 'keep', societeGenerale: 'keep',
    sessionNumber: 'keep',
    bnpName: 'keep', paribasName: 'keep',
    creditAgricoleName: 'keep',
    societeGeneraleName: 'keep' };
  keys.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of keys)
    assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.bnpName, 'keep');
  assert.equal(out.paribasName, 'keep');
  assert.equal(out.creditAgricoleName, 'keep');
  assert.equal(out.societeGeneraleName, 'keep');
  assert.equal(out.accountName, 'keep');
  assert.equal(out.bnp, 'keep');
  assert.equal(out.paribas, 'keep');
  assert.equal(out.sessionNumber, 'keep');
  for (const k of ['bnpAccount', 'santanderAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance kennnummer spaced/
//    joined/hyphenated and kennnummern plural labels
//    (spülmaschine/waschmaschine/trockner/herd/
//    backofen/geschirrspüler/mikrowelle/
//    kaffeemaschine/staubsauger/bügeleisen/toaster/
//    wasserkocher, gefrierschränke/kühlschränke/
//    gefrierschrank/kühlschrank) leaked whole
//    (kennzahl held); loftoutfits/loft-outfits/
//    loftdresses/anntaylordresses/loftshoes/
//    loftcollection(s)/loftbrand(s)/loftdesign(s)/
//    loftseason/loftnew/loftwomen/loftladies/
//    loftgirls/anntaylorwomen leaked scheme-less
//    (loftfashion/loftwear held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} kennnummer`, `${a}kennnummer`,
      `${a}-kennnummer`, `${a} kennnummern`,
      `${a}kennnummern`, `${a}-kennnummern`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('spülmaschine kennnummer is required'),
    'spülmaschine kennnummer is required');
  for (const t of ['spülmaschine kennzahl',
    'kühlschrank kennzahl'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)), t);
  const hosts = ['loftoutfits.com/abdo',
    'loft-outfits.com/abdo',
    'loftdresses.com/abdo',
    'anntaylordresses.com/abdo',
    'loftshoes.com/abdo',
    'loftcollection.com/abdo',
    'loftcollections.com/abdo',
    'loftbrand.com/abdo', 'loftbrands.com/abdo',
    'loftdesign.com/abdo', 'loftdesigns.com/abdo',
    'loftseason.com/abdo', 'loftnew.com/abdo',
    'loftwomen.com/abdo', 'loftladies.com/abdo',
    'loftgirls.com/abdo', 'anntaylorwomen.com/abdo',
    // neighbors already covered
    'loftfashion.com/abdo', 'loftwear.com/abdo',
    'loftboutique.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope أربعة/
//    اربعة وأربعون/وأربعين/واربعون/واربعين يوما,
//    forty four days, vierundvierzig Tage undefined
//    (تلاتة وأربعون يوما / forty three days held).
{
  const full = ['أربعة وأربعون يوما', 'أربعة وأربعين يوما',
    'اربعة وأربعون يوما', 'اربعة وأربعين يوما',
    'أربعة واربعون يوما', 'أربعة واربعين يوما',
    'اربعة واربعون يوما', 'اربعة واربعين يوما',
    'أربعة وأربعون', 'أربع وأربعون يوما',
    'forty four days', 'forty-four days',
    'vierundvierzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('تلاتة وأربعون يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('forty three days'), 'full_day');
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
//    المقرر التعليمي never matched
//    (مصاريف المنهج التعليمي already matched).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases = ['مصاريف المقرر التعليمي',
    'تكاليف المقرر التعليمي',
    'نفقات المقرر التعليمي',
    'مصروفات المقرر التعليمي'];
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المنهج التعليمي'));
}

// 6) CSV: Malayalam digits U+0D66–0D6F (next digit
//    script after Telugu/Kannada) hid a leading
//    formula starter. ICS: Enclosed Ideographic
//    Supplement unassigned tail U+1F252–1F2FF
//    survived as blank spoofing (assigned
//    U+1F250/U+1F251/U+1F300 stay).
{
  for (let cp = 0x0D66; cp <= 0x0D6F; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0x1F252, 0x1F260, 0x1F280, 0x1F2A0,
    0x1F2C0, 0x1F2FF])
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  for (const cp of [0x1F250, 0x1F251, 0x1F300]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`,
      cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: peeled/chopped/minced/crushed/
//    sliced/diced/fried garlic, garlic powder/paste,
//    black/white/purple/elephant/wild garlic;
//    broccoli floret(s)/head(s)/stalk/stems/crown,
//    fresh/steamed/cooked/roasted/frozen/green/
//    baby/purple/chopped/grilled broccoli,
//    broccolini typed plain read as wrong password
//    (🧄 garlic/clove/bulb, 🥦 broccoli held).
{
  const words: Array<[string, string]> = [
    ['🧄', 'peeled garlic'], ['🧄', 'chopped garlic'],
    ['🧄', 'minced garlic'], ['🧄', 'crushed garlic'],
    ['🧄', 'sliced garlic'], ['🧄', 'diced garlic'],
    ['🧄', 'fried garlic'], ['🧄', 'garlic powder'],
    ['🧄', 'garlic paste'], ['🧄', 'black garlic'],
    ['🧄', 'white garlic'], ['🧄', 'purple garlic'],
    ['🧄', 'elephant garlic'], ['🧄', 'wild garlic'],
    ['🥦', 'broccoli floret'], ['🥦', 'broccoli florets'],
    ['🥦', 'fresh broccoli'], ['🥦', 'steamed broccoli'],
    ['🥦', 'cooked broccoli'], ['🥦', 'roasted broccoli'],
    ['🥦', 'frozen broccoli'], ['🥦', 'green broccoli'],
    ['🥦', 'broccoli head'], ['🥦', 'broccoli heads'],
    ['🥦', 'broccoli stalk'], ['🥦', 'broccoli stems'],
    ['🥦', 'broccoli crown'], ['🥦', 'baby broccoli'],
    ['🥦', 'broccolini'], ['🥦', 'purple broccoli'],
    ['🥦', 'chopped broccoli'], ['🥦', 'grilled broccoli'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🧄', 'garlic'],
    ['🧄', 'garlic clove'], ['🧄', 'garlic bulb'],
    ['🥦', 'broccoli']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts عند/مع
//    حلول الغسق, حلول/وقت حلول الغسق, عند/مع حلول
//    غسق, في حلول الغسق, في/عند/وقت الغسق, bare
//    الغسق/غسق fell back to "now" (PM-ish, like
//    عند حلول الأصيل). Neighbors held. Impossible
//    forms must still fall back.
{
  const fb = 12345;
  const ghasaq = ['عند حلول الغسق', 'مع حلول الغسق',
    'حلول الغسق', 'وقت حلول الغسق',
    'عند حلول غسق', 'مع حلول غسق',
    'في حلول الغسق', 'في الغسق',
    'عند الغسق', 'وقت الغسق', 'الغسق', 'غسق'];
  for (const s of ghasaq) {
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`21.12.2025 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`2025-12-21 12:30 ${s}`, fb),
      new Date(2025, 11, 21, 12, 30).getTime(), s);
  }
  for (const s of ['عند حلول الأصيل', 'عند حلول الشفق',
    'عند حلول المغرب'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 عند حلول الغسق', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 غسق', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round94SettingsMcp20261221: all checks passed');
