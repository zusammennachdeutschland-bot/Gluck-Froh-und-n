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

/** Review23 ROUND107 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round107SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: email/emails/text/texts
//    permanently deleted/removed/erased/wiped
//    restored live (letter permanently deleted held);
//    extended-term/extended term step-godson/
//    step-goddaughter/stepgodson/stepgoddaughter/
//    stiefpatensohn/stiefpatentochter leave, إجازة
//    حفيد/حفيدة العم/العمة/الخال/الخالة طويلة restored
//    active (extended-term step-godparent leave,
//    إجازة زوجة العم طويلة held). Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['email', 'emails', 'text', 'texts'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const leave: string[] = [];
  for (const k of ['step-godson', 'step-goddaughter',
    'stepgodson', 'stepgoddaughter',
    'stiefpatensohn', 'stiefpatentochter'])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  for (const g of ['حفيد', 'حفيدة'])
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['letter permanently deleted',
    'extended-term step-godparent leave',
    'إجازة زوجة العم طويلة'])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'email permanently deleted' },
      { id: 's2', name: 'B', status: 'texts permanently wiped' },
      { id: 's3', name: 'C', status: 'extended-term step-godson leave' },
      { id: 's4', name: 'D', status: 'إجازة حفيدة الخالة طويلة' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: Turkish-bank garanti/isbank/
//    yapikredi/ziraat/teb *Account/*Acct/*Number/
//    *AcctNumber/*AcctNo/*BankAccount/*BankAcct/
//    *BankNumber/*BankBankAccount/
//    *BankBankBankAccount and *Turkey/*TurkeyAccount/
//    *TurkeyAcct/*Turkish/*TurkishAccount/
//    *BankTurkeyAccount kin survived
//    (alpha/piraeus *Account held).
//    Plain bank keys and *Name anchored/stay.
{
  const banks = ['garanti', 'isbank', 'yapikredi', 'ziraat', 'teb'];
  const keys: string[] = [];
  for (const b of banks)
    for (const suf of ['Account', 'Acct', 'Number',
      'AcctNumber', 'AcctNo', 'BankAccount',
      'BankAcct', 'BankNumber', 'BankBankAccount',
      'BankBankBankAccount', 'Turkey',
      'TurkeyAccount', 'TurkeyAcct',
      'Turkish', 'TurkishAccount',
      'BankTurkeyAccount'])
      keys.push(b + suf);
  const obj: any = { name: 'keep', accountName: 'keep',
    garanti: 'keep', isbank: 'keep', yapikredi: 'keep',
    ziraat: 'keep', teb: 'keep', sessionNumber: 'keep',
    garantiName: 'keep', isbankName: 'keep',
    yapikrediName: 'keep', ziraatName: 'keep',
    tebName: 'keep' };
  keys.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of keys)
    assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.garantiName, 'keep');
  assert.equal(out.isbankName, 'keep');
  assert.equal(out.yapikrediName, 'keep');
  assert.equal(out.ziraatName, 'keep');
  assert.equal(out.tebName, 'keep');
  assert.equal(out.accountName, 'keep');
  assert.equal(out.garanti, 'keep');
  assert.equal(out.isbank, 'keep');
  assert.equal(out.sessionNumber, 'keep');
  for (const k of ['alphaAccount', 'piraeusAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance lieferungsnummer
//    spaced/joined/hyphenated and lieferungsnummern
//    plural labels (spülmaschine/waschmaschine/
//    trockner/herd/backofen/geschirrspüler/
//    mikrowelle/kaffeemaschine/staubsauger/
//    bügeleisen/toaster/wasserkocher,
//    gefrierschränke/kühlschränke/gefrierschrank/
//    kühlschrank) leaked whole (paketnummer held);
//    gapkids/baby/women/men/girls/boys and
//    oldnavytops/dresses/skirts/pants/jeans/shirts/
//    sweaters/coats/shoes/accessories/petite/curvy/
//    maternity/jewelry/bags/swim/sleep/blazers/
//    jackets leaked scheme-less (gaptops held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} lieferungsnummer`,
      `${a}lieferungsnummer`, `${a}-lieferungsnummer`,
      `${a} lieferungsnummern`, `${a}lieferungsnummern`,
      `${a}-lieferungsnummern`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('spülmaschine lieferungsnummer is required'),
    'spülmaschine lieferungsnummer is required');
  for (const t of ['spülmaschine paketnummer',
    'kühlschrank paketnummer'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)), t);
  const hosts = ['gapkids.com/abdo',
    'gapbaby.com/abdo',
    'gapwomen.com/abdo',
    'gapmen.com/abdo',
    'gapgirls.com/abdo',
    'gapboys.com/abdo',
    'oldnavytops.com/abdo',
    'oldnavydresses.com/abdo',
    'oldnavyskirts.com/abdo',
    'oldnavypants.com/abdo',
    'oldnavyjeans.com/abdo',
    'oldnavyshirts.com/abdo',
    'oldnavysweaters.com/abdo',
    'oldnavycoats.com/abdo',
    'oldnavyshoes.com/abdo',
    'oldnavyaccessories.com/abdo',
    'oldnavypetite.com/abdo',
    'oldnavycurvy.com/abdo',
    'oldnavymaternity.com/abdo',
    'oldnavyjewelry.com/abdo',
    'oldnavybags.com/abdo',
    'oldnavyswim.com/abdo',
    'oldnavysleep.com/abdo',
    'oldnavyblazers.com/abdo',
    'oldnavyjackets.com/abdo',
    // neighbors already covered
    'gaptops.com/abdo', 'bananarepublictops.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope سبعة/سبعه/
//    سبع وخمسون/وخمسين يوما, fifty seven
//    days, siebenundfünfzig Tage undefined
//    (ستة وخمسين يوما / fifty six days held).
{
  const full = ['سبعة وخمسون يوما', 'سبعة وخمسين يوما',
    'سبعه وخمسون يوما', 'سبعه وخمسين يوما',
    'سبع وخمسون يوما', 'سبع وخمسين يوما',
    'سبعة وخمسون',
    'fifty seven days', 'fifty-seven days',
    'siebenundfünfzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('ستة وخمسين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('fifty six days'), 'full_day');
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
//    الحلقات/اللقاءات التعليمية never matched
//    (مصاريف القمم/الدورات التعليمية already matched).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    for (const n of ['الحلقات', 'اللقاءات'])
      cases.push(`${p} ${n} التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف القمم التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الدورات التعليمية'));
}

// 6) CSV: Ol Chiki digits U+1C50–1C59 (next digit
//    script after Lepcha) hid a leading formula
//    starter. ICS: unassigned gap after CJK Ext I,
//    U+2EE5E–U+2F7FF, survived as blank spoofing
//    (assigned U+2EE5D/U+2F800 stay,
//    U+3134B already stripped).
{
  for (let cp = 0x1C50; cp <= 0x1C59; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0x2EE5E, 0x2F000, 0x2F7FF, 0x3134B])
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  for (const cp of [0x2EE5D, 0x2F800]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`,
      cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: roast/baked/grilled/steamed/
//    fried/cooked/shredded/chopped/mini/baby
//    broccoli, broccoli florets/floret/soup/salad/
//    stems/stem; roast/roasted/baked/grilled/fried/
//    cooked/minced/chopped/crushed/black/wild
//    garlic, garlic cloves/clove/butter/bread
//    typed plain read as wrong password
//    (🥦 broccoli, 🧄 garlic held).
{
  const words: Array<[string, string]> = [
    ['🥦', 'roast broccoli'], ['🥦', 'baked broccoli'],
    ['🥦', 'grilled broccoli'], ['🥦', 'steamed broccoli'],
    ['🥦', 'fried broccoli'], ['🥦', 'cooked broccoli'],
    ['🥦', 'shredded broccoli'], ['🥦', 'chopped broccoli'],
    ['🥦', 'mini broccoli'], ['🥦', 'baby broccoli'],
    ['🥦', 'broccoli florets'], ['🥦', 'broccoli floret'],
    ['🥦', 'broccoli soup'], ['🥦', 'broccoli salad'],
    ['🥦', 'broccoli stems'], ['🥦', 'broccoli stem'],
    ['🧄', 'roast garlic'], ['🧄', 'roasted garlic'],
    ['🧄', 'baked garlic'], ['🧄', 'grilled garlic'],
    ['🧄', 'fried garlic'], ['🧄', 'cooked garlic'],
    ['🧄', 'minced garlic'], ['🧄', 'chopped garlic'],
    ['🧄', 'crushed garlic'], ['🧄', 'black garlic'],
    ['🧄', 'wild garlic'], ['🧄', 'garlic cloves'],
    ['🧄', 'garlic clove'], ['🧄', 'garlic butter'],
    ['🧄', 'garlic bread'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🥦', 'broccoli'],
    ['🧄', 'garlic'],
    ['🥒', 'cucumber'],
    ['🥬', 'lettuce']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت حلول الحلك, عند/مع حلول حلك, في حلول
//    الحلك, في/عند/وقت الحلك, bare الحلك/حلك
//    and the same القتام/قتام kin fell back to
//    "now" (PM-ish, like عند حلول الطخياء). Neighbors
//    held. Impossible forms must still fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const [def, bare] of [['الحلك', 'حلك'], ['القتام', 'قتام']])
    forms.push(`حلول ${def}`, `وقت حلول ${def}`,
      `عند حلول ${bare}`, `مع حلول ${bare}`,
      `في حلول ${def}`, `في ${def}`,
      `عند ${def}`, `وقت ${def}`, def, bare);
  for (const s of forms) {
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`21.12.2025 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`2025-12-21 12:30 ${s}`, fb),
      new Date(2025, 11, 21, 12, 30).getTime(), s);
  }
  for (const s of ['عند حلول الحلك', 'مع حلول الحلك',
    'عند حلول القتام', 'مع حلول القتام',
    'عند حلول الطخياء'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول الحلك', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 قتام', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round107SettingsMcp20261221: all checks passed');
