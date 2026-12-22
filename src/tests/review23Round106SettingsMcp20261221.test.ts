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

/** Review23 ROUND106 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round106SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: letter/letters/message/
//    messages permanently deleted/removed/erased/wiped
//    restored live (memo permanently deleted held);
//    extended-term/extended term step-godparent/
//    step-godfather/step-godmother/stepgodparent/
//    stepgodfather/stepgodmother/stiefpate/stiefpatin
//    leave, إجازة زوجة العم/زوج العمة/زوجة الخال/زوج
//    الخالة طويلة restored active (extended-term
//    step-cousin leave, إجازة ابن العم طويلة held).
//    Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['letter', 'letters', 'message', 'messages'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const leave: string[] = [];
  for (const k of ['step-godparent', 'step-godfather',
    'step-godmother', 'stepgodparent', 'stepgodfather',
    'stepgodmother', 'stiefpate', 'stiefpatin'])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  leave.push('إجازة زوجة العم طويلة', 'إجازة زوج العمة طويلة',
    'إجازة زوجة الخال طويلة', 'إجازة زوج الخالة طويلة');
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['memo permanently deleted',
    'extended-term step-cousin leave',
    'إجازة ابن العم طويلة'])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'letter permanently deleted' },
      { id: 's2', name: 'B', status: 'messages permanently wiped' },
      { id: 's3', name: 'C', status: 'extended-term step-godparent leave' },
      { id: 's4', name: 'D', status: 'إجازة زوجة العم طويلة' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: Greek-bank alpha/eurobank/nbg/piraeus
//    *Account/*Acct/*Number/*AcctNumber/*AcctNo/
//    *BankAccount/*BankAcct/*BankNumber/
//    *BankBankAccount/*BankBankBankAccount and
//    *Greece/*GreeceAccount/*GreeceAcct/*Greek/
//    *GreekAccount/*BankGreeceAccount kin survived
//    (dsk/ubb *Account held).
//    Plain bank keys and *Name anchored/stay.
{
  const banks = ['alpha', 'eurobank', 'nbg', 'piraeus'];
  const keys: string[] = [];
  for (const b of banks)
    for (const suf of ['Account', 'Acct', 'Number',
      'AcctNumber', 'AcctNo', 'BankAccount',
      'BankAcct', 'BankNumber', 'BankBankAccount',
      'BankBankBankAccount', 'Greece',
      'GreeceAccount', 'GreeceAcct',
      'Greek', 'GreekAccount',
      'BankGreeceAccount'])
      keys.push(b + suf);
  const obj: any = { name: 'keep', accountName: 'keep',
    alpha: 'keep', eurobank: 'keep', nbg: 'keep',
    piraeus: 'keep', sessionNumber: 'keep',
    alphaName: 'keep', eurobankName: 'keep',
    nbgName: 'keep', piraeusName: 'keep' };
  keys.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of keys)
    assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.alphaName, 'keep');
  assert.equal(out.eurobankName, 'keep');
  assert.equal(out.nbgName, 'keep');
  assert.equal(out.piraeusName, 'keep');
  assert.equal(out.accountName, 'keep');
  assert.equal(out.alpha, 'keep');
  assert.equal(out.eurobank, 'keep');
  assert.equal(out.sessionNumber, 'keep');
  for (const k of ['dskAccount', 'ubbAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance paketnummer spaced/
//    joined/hyphenated and paketnummern plural labels
//    (spülmaschine/waschmaschine/trockner/herd/
//    backofen/geschirrspüler/mikrowelle/
//    kaffeemaschine/staubsauger/bügeleisen/toaster/
//    wasserkocher, gefrierschränke/kühlschränke/
//    gefrierschrank/kühlschrank) leaked whole
//    (sendungsnummer held); gaptops/dresses/skirts/
//    pants/jeans/shirts/sweaters/coats/shoes/
//    accessories/petite/curvy/maternity/jewelry/bags/
//    swim/sleep/blazers/jackets leaked scheme-less
//    (bananarepublictops held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} paketnummer`,
      `${a}paketnummer`, `${a}-paketnummer`,
      `${a} paketnummern`, `${a}paketnummern`,
      `${a}-paketnummern`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('spülmaschine paketnummer is required'),
    'spülmaschine paketnummer is required');
  for (const t of ['spülmaschine sendungsnummer',
    'kühlschrank sendungsnummer'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)), t);
  const hosts = ['gaptops.com/abdo',
    'gapdresses.com/abdo',
    'gapskirts.com/abdo',
    'gappants.com/abdo',
    'gapjeans.com/abdo',
    'gapshirts.com/abdo',
    'gapsweaters.com/abdo',
    'gapcoats.com/abdo',
    'gapshoes.com/abdo',
    'gapaccessories.com/abdo',
    'gappetite.com/abdo',
    'gapcurvy.com/abdo',
    'gapmaternity.com/abdo',
    'gapjewelry.com/abdo',
    'gapbags.com/abdo',
    'gapswim.com/abdo',
    'gapsleep.com/abdo',
    'gapblazers.com/abdo',
    'gapjackets.com/abdo',
    // neighbors already covered
    'bananarepublictops.com/abdo', 'torridtops.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope ستة/سته/
//    ست وخمسون/وخمسين يوما, fifty six
//    days, sechsundfünfzig Tage undefined
//    (خمسة وخمسين يوما / fifty five days held).
{
  const full = ['ستة وخمسون يوما', 'ستة وخمسين يوما',
    'سته وخمسون يوما', 'سته وخمسين يوما',
    'ست وخمسون يوما', 'ست وخمسين يوما',
    'ستة وخمسون',
    'fifty six days', 'fifty-six days',
    'sechsundfünfzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('خمسة وخمسين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('fifty five days'), 'full_day');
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
//    القمم/المنتديات التعليمية never matched
//    (مصاريف الملتقيات التعليمية already matched).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    for (const n of ['القمم', 'المنتديات'])
      cases.push(`${p} ${n} التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الملتقيات التعليمية'));
}

// 6) CSV: Lepcha digits U+1C40–1C49 (next digit
//    script after Sundanese) hid a leading formula
//    starter. ICS: unassigned gap after CJK Ext G,
//    U+3134B–U+3134F, survived as blank spoofing
//    (assigned U+3134A/U+31350 stay,
//    U+2EBE1 already stripped).
{
  for (let cp = 0x1C40; cp <= 0x1C49; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0x3134B, 0x3134D, 0x3134F, 0x2EBE1])
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  for (const cp of [0x3134A, 0x31350]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`,
      cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: roast/baked/mini/stuffed/fried/
//    cooked/shredded/grated/wild/lemon/armenian/
//    smashed/marinated cucumber, cucumber water/rolls/
//    roll; roast/roasted/grilled/baked/stuffed/mini/
//    baby/red/wild/cooked/fried/wilted lettuce,
//    lettuce slices/soup/hearts/heart/cups/cup,
//    romaine, bibb lettuce, oak leaf lettuce,
//    shredded/chopped/crisp/tender lettuce typed plain
//    read as wrong password (🥒 cucumber/cucumber
//    slices, 🥬 lettuce/fresh lettuce held).
{
  const words: Array<[string, string]> = [
    ['🥒', 'roast cucumber'], ['🥒', 'baked cucumber'],
    ['🥒', 'mini cucumber'], ['🥒', 'stuffed cucumber'],
    ['🥒', 'fried cucumber'], ['🥒', 'cooked cucumber'],
    ['🥒', 'shredded cucumber'], ['🥒', 'grated cucumber'],
    ['🥒', 'wild cucumber'], ['🥒', 'lemon cucumber'],
    ['🥒', 'armenian cucumber'], ['🥒', 'smashed cucumber'],
    ['🥒', 'marinated cucumber'], ['🥒', 'cucumber water'],
    ['🥒', 'cucumber rolls'], ['🥒', 'cucumber roll'],
    ['🥬', 'roast lettuce'], ['🥬', 'roasted lettuce'],
    ['🥬', 'grilled lettuce'], ['🥬', 'baked lettuce'],
    ['🥬', 'stuffed lettuce'], ['🥬', 'mini lettuce'],
    ['🥬', 'baby lettuce'], ['🥬', 'red lettuce'],
    ['🥬', 'wild lettuce'], ['🥬', 'cooked lettuce'],
    ['🥬', 'fried lettuce'], ['🥬', 'wilted lettuce'],
    ['🥬', 'lettuce slices'], ['🥬', 'lettuce soup'],
    ['🥬', 'lettuce hearts'], ['🥬', 'lettuce heart'],
    ['🥬', 'lettuce cups'], ['🥬', 'lettuce cup'],
    ['🥬', 'romaine'], ['🥬', 'bibb lettuce'],
    ['🥬', 'oak leaf lettuce'], ['🥬', 'shredded lettuce'],
    ['🥬', 'chopped lettuce'], ['🥬', 'crisp lettuce'],
    ['🥬', 'tender lettuce'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🥒', 'cucumber'],
    ['🥒', 'cucumber slices'],
    ['🥬', 'lettuce'],
    ['🥬', 'fresh lettuce']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت حلول الطخياء, عند/مع حلول طخياء, في حلول
//    الطخياء, في/عند/وقت الطخياء, bare الطخياء/طخياء
//    and the same العسعس/عسعس kin fell back to
//    "now" (PM-ish, like عند حلول الحلكة). Neighbors
//    held. Impossible forms must still fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const [def, bare] of [['الطخياء', 'طخياء'], ['العسعس', 'عسعس']])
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
  for (const s of ['عند حلول الطخياء', 'مع حلول الطخياء',
    'عند حلول العسعس', 'مع حلول العسعس',
    'عند حلول الحلكة'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول الطخياء', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 عسعس', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round106SettingsMcp20261221: all checks passed');
