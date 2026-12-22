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

/** Review23 ROUND93 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round93SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: object/objects permanently
//    deleted/removed/erased/wiped, تم حذف/حذف العنصر
//    نهائيا and kin restored live (item permanently
//    deleted, تم حذف البند نهائيا held); extended-term/
//    extended term mum/mom/motherhood/mother/mama/
//    mummy/mommy leave, extended-term mutterurlaub/
//    mutterschaft, إجازة الأمومة/الأم طويلة restored
//    active (extended-term maternity leave, إجازة
//    أمومة طويلة held). Mirrored hod.
{
  const deleted = ['object permanently deleted',
    'object permanently removed',
    'object permanently erased',
    'object permanently wiped',
    'objects permanently deleted',
    'objects permanently removed',
    'objects permanently erased',
    'objects permanently wiped',
    'تم حذف العنصر نهائيا', 'حذف العنصر نهائيا',
    'العنصر محذوف نهائيا', 'تم مسح العنصر نهائيا',
    'مسح العنصر نهائيا', 'العنصر ممسوح نهائيا',
    'تم إتلاف العنصر نهائيا', 'تم محو العنصر نهائيا',
    'إغلاق العنصر نهائيا',
    'تم حذف العنصر نهائياً', 'حذف العنصر نهائياً',
    'العنصر محذوف نهائياً'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['extended-term mum leave',
    'extended term mum leave',
    'extended-term mom leave',
    'extended term mom leave',
    'extended-term motherhood leave',
    'extended term motherhood leave',
    'extended-term mother leave',
    'extended term mother leave',
    'extended-term mama leave',
    'extended term mama leave',
    'extended-term mummy leave',
    'extended term mummy leave',
    'extended-term mommy leave',
    'extended term mommy leave',
    'extended-term mutterurlaub',
    'extended term mutterurlaub',
    'extended-term mutterschaft',
    'extended term mutterschaft',
    'إجازة الأمومة طويلة', 'إجازة الأم طويلة'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['item permanently deleted',
    'تم حذف البند نهائيا', 'extended-term maternity leave',
    'extended term maternity leave', 'إجازة أمومة طويلة'])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'object permanently deleted' },
      { id: 's2', name: 'B', status: 'تم حذف العنصر نهائيا' },
      { id: 's3', name: 'C', status: 'extended-term mum leave' },
      { id: 's4', name: 'D', status: 'إجازة الأمومة طويلة' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: Spanish-bank santander/bbva/caixa/ing
//    *Acct/*Number/*AcctNumber/*AcctNo/*BankAccount/
//    *BankAcct/*BankNumber/*BankBankAccount/
//    *BankBankBankAccount and *Spain/*SpainAccount/
//    *SpainAcct/*Espana/*EspanaAccount/
//    *BankSpainAccount kin survived (*Account held).
//    Plain bank keys and *Name anchored/stay.
{
  const banks = ['santander', 'bbva', 'caixa', 'ing'];
  const keys: string[] = [];
  for (const b of banks)
    for (const suf of ['Acct', 'Number', 'AcctNumber',
      'AcctNo', 'BankAccount', 'BankAcct', 'BankNumber',
      'BankBankAccount', 'BankBankBankAccount',
      'Spain', 'SpainAccount', 'SpainAcct',
      'Espana', 'EspanaAccount', 'BankSpainAccount'])
      keys.push(b + suf);
  const obj: any = { name: 'keep', accountName: 'keep',
    santander: 'keep', bbva: 'keep', caixa: 'keep',
    ing: 'keep', sessionNumber: 'keep',
    santanderName: 'keep', bbvaName: 'keep',
    caixaName: 'keep', ingName: 'keep' };
  keys.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of keys)
    assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.santanderName, 'keep');
  assert.equal(out.bbvaName, 'keep');
  assert.equal(out.caixaName, 'keep');
  assert.equal(out.ingName, 'keep');
  assert.equal(out.accountName, 'keep');
  assert.equal(out.santander, 'keep');
  assert.equal(out.ing, 'keep');
  assert.equal(out.sessionNumber, 'keep');
  for (const k of ['santanderAccount', 'bbvaAccount',
    'caixaAccount', 'ingAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance kennzahl joined/
//    hyphenated and kennzahlen plural labels
//    (spülmaschine/waschmaschine/trockner/herd/
//    backofen/geschirrspüler/mikrowelle/
//    kaffeemaschine/staubsauger/bügeleisen/toaster/
//    wasserkocher, gefrierschränke/kühlschränke/
//    gefrierschrank/kühlschrank) leaked whole
//    (spaced kennzahl held); ann-taylor-boutique/
//    loftboutiques/loft-boutiques/
//    anntaylorboutiques/loftboutiquestore/
//    loft-boutique-store and loftfashion/
//    loft-fashion/anntaylorfashion/loftapparel/
//    loft-apparel/loftstyle/loftstyles/loftwear/
//    loft-wear leaked scheme-less (loftboutique/
//    loft-boutique/anntaylorboutique/loftoutlet/
//    loftfactory held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a}kennzahl`, `${a}-kennzahl`,
      `${a} kennzahlen`, `${a}kennzahlen`,
      `${a}-kennzahlen`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('spülmaschine kennzahl is required'),
    'spülmaschine kennzahl is required');
  for (const t of ['spülmaschine kennzahl',
    'kühlschrank kennzahl'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)), t);
  const hosts = ['ann-taylor-boutique.com/abdo',
    'loftboutiques.com/abdo',
    'loft-boutiques.com/abdo',
    'anntaylorboutiques.com/abdo',
    'loftboutiquestore.com/abdo',
    'loft-boutique-store.com/abdo',
    'loftfashion.com/abdo', 'loft-fashion.com/abdo',
    'anntaylorfashion.com/abdo',
    'loftapparel.com/abdo', 'loft-apparel.com/abdo',
    'loftstyle.com/abdo', 'loftstyles.com/abdo',
    'loftwear.com/abdo', 'loft-wear.com/abdo',
    // neighbors already covered
    'loftboutique.com/abdo', 'loft-boutique.com/abdo',
    'anntaylorboutique.com/abdo',
    'loftoutlet.com/abdo', 'loftfactory.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope تلاتة/
//    ثلاثة وأربعون/وأربعين/واربعون/واربعين يوما,
//    forty three days, dreiundvierzig Tage undefined
//    (اتنين وأربعون يوما / forty two days held).
{
  const full = ['تلاتة وأربعون يوما', 'تلاتة وأربعين يوما',
    'ثلاثة وأربعون يوما', 'ثلاثة وأربعين يوما',
    'تلاتة واربعون يوما', 'تلاتة واربعين يوما',
    'ثلاثة واربعون يوما', 'ثلاثة واربعين يوما',
    'تلاتة وأربعون', 'ثلاث وأربعون يوما',
    'forty three days', 'forty-three days',
    'dreiundvierzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('اتنين وأربعون يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('forty two days'), 'full_day');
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
//    المنهج التعليمي never matched
//    (مصاريف البرنامج التعليمي already matched).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases = ['مصاريف المنهج التعليمي',
    'تكاليف المنهج التعليمي',
    'نفقات المنهج التعليمي',
    'مصروفات المنهج التعليمي'];
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف البرنامج التعليمي'));
}

// 6) CSV: Telugu digits U+0C66–0C6F (next digit
//    script after Tamil) split the row unquoted
//    into a fresh formula cell / hid a leading
//    formula starter. ICS: Enclosed Alphanumeric
//    Supplement unassigned tail U+1F1AE–1F1E5
//    survived as blank spoofing (assigned
//    U+1F1AD/U+1F1E6/U+1F100 stay).
{
  for (let cp = 0x0C66; cp <= 0x0C6F; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0x1F1AE, 0x1F1B0, 0x1F1C0, 0x1F1D0,
    0x1F1E0, 0x1F1E5])
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  for (const cp of [0x1F1AD, 0x1F1E6, 0x1F100]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`,
      cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: baked/mashed/roasted/fresh/
//    cooked/peeled/fried/baby/red potato, potato
//    slice(s)/stick(s)/fries/wedges/chips, french
//    fries, fries, spud(s); onion ring(s), chopped/
//    diced/sliced/fried/caramelized/pearl/sweet/
//    purple onion, shallot(s), green/spring
//    onion(s), scallion(s) typed plain read as wrong
//    password (🥔 potato/potatoes, 🧅 onion/onions,
//    red/yellow/white onion, onion slice(s) held).
{
  const words: Array<[string, string]> = [
    ['🥔', 'baked potato'], ['🥔', 'mashed potato'],
    ['🥔', 'roasted potato'], ['🥔', 'fresh potato'],
    ['🥔', 'cooked potato'], ['🥔', 'peeled potato'],
    ['🥔', 'fried potato'], ['🥔', 'baby potato'],
    ['🥔', 'red potato'], ['🥔', 'potato slice'],
    ['🥔', 'potato slices'], ['🥔', 'potato stick'],
    ['🥔', 'potato sticks'], ['🥔', 'potato fries'],
    ['🥔', 'potato wedges'], ['🥔', 'potato chips'],
    ['🥔', 'french fries'], ['🥔', 'fries'],
    ['🥔', 'spud'], ['🥔', 'spuds'],
    ['🧅', 'onion ring'], ['🧅', 'onion rings'],
    ['🧅', 'chopped onion'], ['🧅', 'diced onion'],
    ['🧅', 'sliced onion'], ['🧅', 'fried onion'],
    ['🧅', 'caramelized onion'], ['🧅', 'pearl onion'],
    ['🧅', 'sweet onion'], ['🧅', 'purple onion'],
    ['🧅', 'shallot'], ['🧅', 'shallots'],
    ['🧅', 'green onion'], ['🧅', 'green onions'],
    ['🧅', 'spring onion'], ['🧅', 'spring onions'],
    ['🧅', 'scallion'], ['🧅', 'scallions'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🥔', 'potato'],
    ['🥔', 'potatoes'], ['🧅', 'onion'],
    ['🧅', 'onions'], ['🧅', 'red onion'],
    ['🧅', 'onion slice']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts عند/مع
//    حلول الأصيل, حلول/وقت حلول الأصيل, عند/مع حلول
//    أصيل, في حلول الأصيل, في/عند/وقت الأصيل, bare
//    الأصيل/أصيل fell back to "now" (PM-ish, like
//    عند حلول العصر). Neighbors held. Impossible
//    forms must still fall back.
{
  const fb = 12345;
  const asil = ['عند حلول الأصيل', 'مع حلول الأصيل',
    'حلول الأصيل', 'وقت حلول الأصيل',
    'عند حلول أصيل', 'مع حلول أصيل',
    'في حلول الأصيل', 'في الأصيل',
    'عند الأصيل', 'وقت الأصيل', 'الأصيل', 'أصيل'];
  for (const s of asil) {
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`21.12.2025 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`2025-12-21 12:30 ${s}`, fb),
      new Date(2025, 11, 21, 12, 30).getTime(), s);
  }
  for (const s of ['عند حلول العصر', 'عند حلول المغرب',
    'عند حلول المساء'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 عند حلول الأصيل', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 أصيل', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round93SettingsMcp20261221: all checks passed');
