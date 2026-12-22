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

/** Review23 ROUND92 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round92SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: item/items permanently
//    deleted/removed/erased/wiped, تم حذف/حذف البند
//    نهائيا and kin restored live (entry permanently
//    deleted, تم حذف القيد نهائيا held); extended-term/
//    extended term dad/papa/fatherhood/väterurlaub/
//    elternurlaub/parental/maternity/
//    mutterschaftsurlaub/mutterschutz/familienurlaub
//    leave, إجازة الأبوة طويلة restored active
//    (extended-term father leave held). Mirrored hod.
{
  const deleted = ['item permanently deleted',
    'item permanently removed',
    'item permanently erased',
    'item permanently wiped',
    'items permanently deleted',
    'items permanently removed',
    'تم حذف البند نهائيا', 'حذف البند نهائيا',
    'البند محذوف نهائيا', 'تم مسح البند نهائيا',
    'مسح البند نهائيا', 'البند ممسوح نهائيا',
    'تم إتلاف البند نهائيا', 'تم محو البند نهائيا',
    'إغلاق البند نهائيا',
    'تم حذف البند نهائياً', 'حذف البند نهائياً',
    'البند محذوف نهائياً'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['extended-term dad leave',
    'extended term dad leave',
    'extended-term papa leave',
    'extended term papa leave',
    'extended-term fatherhood leave',
    'extended term fatherhood leave',
    'extended-term väterurlaub',
    'extended term väterurlaub',
    'extended-term elternurlaub',
    'extended term elternurlaub',
    'extended-term parental leave',
    'extended term parental leave',
    'extended-term maternity leave',
    'extended term maternity leave',
    'extended-term mutterschaftsurlaub',
    'extended-term mutterschutz',
    'extended-term familienurlaub',
    'إجازة الأبوة طويلة'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['entry permanently deleted',
    'تم حذف القيد نهائيا', 'extended-term father leave',
    'extended term father leave', 'father leave'])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'item permanently deleted' },
      { id: 's2', name: 'B', status: 'تم حذف البند نهائيا' },
      { id: 's3', name: 'C', status: 'extended-term dad leave' },
      { id: 's4', name: 'D', status: 'إجازة الأبوة طويلة' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: UK-bank hsbc/barclays/lloyds/natwest
//    *Acct/*Number/*AcctNumber/*AcctNo/*BankAcct/
//    *BankNumber/*BankBankAccount/*BankBankBankAccount
//    and *Uk/*UkAccount kin survived (*Account/
//    *BankAccount held). Plain bank keys and *Name
//    anchored/stay.
{
  const banks = ['hsbc', 'barclays', 'lloyds', 'natwest'];
  const keys: string[] = [];
  for (const b of banks)
    for (const suf of ['Acct', 'Number', 'AcctNumber',
      'AcctNo', 'BankAcct', 'BankNumber',
      'BankBankAccount', 'BankBankBankAccount',
      'Uk', 'UkAccount', 'UkAcct', 'BankUkAccount'])
      keys.push(b + suf);
  const obj: any = { name: 'keep', accountName: 'keep',
    hsbc: 'keep', barclays: 'keep', lloyds: 'keep',
    natwest: 'keep', sessionNumber: 'keep',
    hsbcName: 'keep', barclaysName: 'keep',
    lloydsName: 'keep', natwestName: 'keep' };
  keys.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of keys)
    assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.hsbcName, 'keep');
  assert.equal(out.barclaysName, 'keep');
  assert.equal(out.lloydsName, 'keep');
  assert.equal(out.natwestName, 'keep');
  assert.equal(out.accountName, 'keep');
  assert.equal(out.hsbc, 'keep');
  assert.equal(out.barclays, 'keep');
  assert.equal(out.sessionNumber, 'keep');
  for (const k of ['hsbcAccount', 'barclaysBankAccount',
    'lloydsAccount', 'natwestBankAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance zugang labels
//    (spülmaschine/waschmaschine/trockner/herd/
//    backofen/geschirrspüler/mikrowelle/
//    kaffeemaschine/staubsauger/bügeleisen/toaster/
//    wasserkocher, gefrierschränke/kühlschränke
//    zugang, kühlschrank-zugang; spaced/joined/
//    hyphenated) leaked whole (gefrierschrank/
//    kühlschrank zugang held); loft-shop/loftshop/
//    anntaylorshop/ann-taylor-shop/loft-store/
//    ann-taylor-store/loftstores/anntaylorstores/
//    loftshopstore and loft-boutique/loftboutique/
//    anntaylorboutique/loft-clothing/loftclothing
//    leaked scheme-less (loftstore/anntaylorstore/
//    theloftstore/loft held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke'];
  for (const a of apps)
    for (const t of [`${a} zugang`, `${a}zugang`,
      `${a}-zugang`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.ok(!/1234/.test(redactLinks('kühlschrank-zugang: 1234')));
  assert.equal(redactLinks('spülmaschine zugang is required'),
    'spülmaschine zugang is required');
  for (const t of ['gefrierschrank zugang',
    'kühlschrank zugang'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)), t);
  const hosts = ['loft-shop.com/abdo',
    'loftshop.com/abdo', 'anntaylorshop.com/abdo',
    'ann-taylor-shop.com/abdo',
    'loft-store.com/abdo',
    'ann-taylor-store.com/abdo',
    'loftstores.com/abdo', 'anntaylorstores.com/abdo',
    'loftshopstore.com/abdo',
    'loft-boutique.com/abdo', 'loftboutique.com/abdo',
    'anntaylorboutique.com/abdo',
    'loft-clothing.com/abdo', 'loftclothing.com/abdo',
    // neighbors already covered
    'loftstore.com/abdo', 'anntaylorstore.com/abdo',
    'theloftstore.com/abdo', 'loft.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope اتنين/
//    اثنين/اثنان وأربعون/وأربعين/واربعون/واربعين
//    يوما, forty two days, zweiundvierzig Tage
//    undefined (واحد وأربعون يوما / forty one days
//    already held).
{
  const full = ['اتنين وأربعون يوما', 'اتنين وأربعين يوما',
    'اثنين وأربعون يوما', 'اثنين وأربعين يوما',
    'اثنان وأربعون يوما', 'اثنان وأربعين يوما',
    'اتنين واربعون يوما', 'اتنين واربعين يوما',
    'forty two days', 'forty-two days',
    'zweiundvierzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('واحد وأربعون يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('forty one days'), 'full_day');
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
//    البرنامج التعليمي never matched
//    (مصاريف المادة التعليمية already matched).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases = ['مصاريف البرنامج التعليمي',
    'تكاليف البرنامج التعليمي',
    'نفقات البرنامج التعليمي',
    'مصروفات البرنامج التعليمي'];
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المادة التعليمية'));
}

// 6) CSV: Tamil digits U+0BE6–0BEF (next digit
//    script after Oriya) split the row unquoted
//    into a fresh formula cell / hid a leading
//    formula starter. ICS: playing-card gaps
//    U+1F0AF–1F0B0, U+1F0C0, U+1F0D0 and tail
//    U+1F0F6–1F0FF survived as blank spoofing
//    (assigned U+1F0AE/U+1F0B1/U+1F0BF/U+1F0C1/
//    U+1F0F5/U+1F100 stay).
{
  for (let cp = 0x0BE6; cp <= 0x0BEF; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0x1F0AF, 0x1F0B0, 0x1F0C0, 0x1F0D0,
    0x1F0F6, 0x1F0FA, 0x1F0FF])
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  for (const cp of [0x1F0AE, 0x1F0B1, 0x1F0BF, 0x1F0C1,
    0x1F0F5, 0x1F100]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`,
      cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: baby/orange/fresh/shredded/
//    grated/cooked/roasted/peeled carrot(s), carrot
//    slice(s)/stick(s), roasted/baked/mashed sweet
//    potato, sweet potato slice(s)/fries, yams typed
//    plain read as wrong password (🥕 carrot/carrots,
//    🍠 sweet potato(es)/yam held).
{
  const words: Array<[string, string]> = [
    ['🥕', 'baby carrot'], ['🥕', 'baby carrots'],
    ['🥕', 'orange carrot'], ['🥕', 'fresh carrot'],
    ['🥕', 'carrot slice'], ['🥕', 'carrot slices'],
    ['🥕', 'carrot stick'], ['🥕', 'carrot sticks'],
    ['🥕', 'shredded carrot'], ['🥕', 'grated carrot'],
    ['🥕', 'cooked carrot'], ['🥕', 'roasted carrot'],
    ['🥕', 'peeled carrot'],
    ['🍠', 'roasted sweet potato'],
    ['🍠', 'baked sweet potato'],
    ['🍠', 'mashed sweet potato'],
    ['🍠', 'sweet potato slice'],
    ['🍠', 'sweet potato slices'],
    ['🍠', 'sweet potato fries'],
    ['🍠', 'yams'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🥕', 'carrot'],
    ['🥕', 'carrots'], ['🍠', 'sweet potato'],
    ['🍠', 'sweet potatoes'], ['🍠', 'yam']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts عند/مع
//    حلول الضحى, حلول/وقت حلول الضحى, عند/مع حلول
//    ضحى, في حلول الضحى, bare ضحى fell back to
//    "now" (AM-ish, like الضحى/عند الضحى).
//    Neighbors held. Impossible forms must still
//    fall back.
{
  const fb = 12345;
  const duha = ['عند حلول الضحى', 'مع حلول الضحى',
    'حلول الضحى', 'وقت حلول الضحى',
    'عند حلول ضحى', 'مع حلول ضحى',
    'في حلول الضحى', 'ضحى'];
  for (const s of duha) {
    assert.equal(parseUpdatedAt(`2025-12-21 9:30 ${s}`, fb),
      new Date(2025, 11, 21, 9, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`21.12.2025 9:30 ${s}`, fb),
      new Date(2025, 11, 21, 9, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`2025-12-21 12:30 ${s}`, fb),
      new Date(2025, 11, 21, 0, 30).getTime(), s);
  }
  for (const s of ['الضحى', 'عند الضحى', 'في الضحى',
    'وقت الضحى', 'عند حلول الشروق'])
    assert.equal(parseUpdatedAt(`2025-12-21 9:30 ${s}`, fb),
      new Date(2025, 11, 21, 9, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 عند حلول الضحى', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 ضحى', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round92SettingsMcp20261221: all checks passed');
