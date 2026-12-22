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

/** Review23 ROUND104 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round104SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: voice/voices/clip/clips
//    permanently deleted/removed/erased/wiped restored
//    live (recording permanently deleted held);
//    extended-term/extended term step-uncle/stepuncle/
//    step-aunt/stepaunt/step-nephew/stepnephew/
//    step-niece/stepniece/stiefonkel/stieftante/
//    stiefneffe/stiefnichte leave, إجازة عم/عمة/خال/
//    خالة الزوجة/الزوج طويلة restored active
//    (extended-term stepfamily leave held). Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['voice', 'voices', 'clip', 'clips'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const leave: string[] = [];
  for (const k of ['step-uncle', 'stepuncle', 'step-aunt', 'stepaunt',
    'step-nephew', 'stepnephew', 'step-niece', 'stepniece',
    'stiefonkel', 'stieftante', 'stiefneffe', 'stiefnichte'])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  for (const k of ['عم', 'عمة', 'خال', 'خالة'])
    for (const w of ['الزوجة', 'الزوج'])
      leave.push(`إجازة ${k} ${w} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['recording permanently deleted',
    'extended-term stepfamily leave',
    'إجازة جدة الزوجة طويلة'])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'voice permanently deleted' },
      { id: 's2', name: 'B', status: 'clips permanently wiped' },
      { id: 's3', name: 'C', status: 'extended-term step-uncle leave' },
      { id: 's4', name: 'D', status: 'إجازة عم الزوجة طويلة' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: Romanian-bank bcr/brd/btbank/cecbank
//    *Account/*Acct/*Number/*AcctNumber/*AcctNo/
//    *BankAccount/*BankAcct/*BankNumber/
//    *BankBankAccount/*BankBankBankAccount and
//    *Romania/*RomaniaAccount/*RomaniaAcct/*Romana/
//    *RomanaAccount/*BankRomaniaAccount kin survived
//    (granit/khbank *Account held).
//    Plain bank keys and *Name anchored/stay.
{
  const banks = ['bcr', 'brd', 'btbank', 'cecbank'];
  const keys: string[] = [];
  for (const b of banks)
    for (const suf of ['Account', 'Acct', 'Number',
      'AcctNumber', 'AcctNo', 'BankAccount',
      'BankAcct', 'BankNumber', 'BankBankAccount',
      'BankBankBankAccount', 'Romania',
      'RomaniaAccount', 'RomaniaAcct',
      'Romana', 'RomanaAccount',
      'BankRomaniaAccount'])
      keys.push(b + suf);
  const obj: any = { name: 'keep', accountName: 'keep',
    bcr: 'keep', brd: 'keep', btbank: 'keep',
    cecbank: 'keep', sessionNumber: 'keep',
    bcrName: 'keep', brdName: 'keep',
    btbankName: 'keep', cecbankName: 'keep' };
  keys.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of keys)
    assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.bcrName, 'keep');
  assert.equal(out.brdName, 'keep');
  assert.equal(out.btbankName, 'keep');
  assert.equal(out.cecbankName, 'keep');
  assert.equal(out.accountName, 'keep');
  assert.equal(out.bcr, 'keep');
  assert.equal(out.btbank, 'keep');
  assert.equal(out.sessionNumber, 'keep');
  for (const k of ['granitAccount', 'khbankAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance versandnummer spaced/
//    joined/hyphenated and versandnummern plural labels
//    (spülmaschine/waschmaschine/trockner/herd/
//    backofen/geschirrspüler/mikrowelle/
//    kaffeemaschine/staubsauger/bügeleisen/toaster/
//    wasserkocher, gefrierschränke/kühlschränke/
//    gefrierschrank/kühlschrank) leaked whole
//    (auftragsnummer held); torridtops/dresses/skirts/
//    pants/jeans/shirts/sweaters/coats/shoes/
//    accessories/petite/curvy/maternity/jewelry/bags/
//    swim/sleep/blazers/jackets leaked scheme-less
//    (lululemontops/athletatops held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} versandnummer`,
      `${a}versandnummer`, `${a}-versandnummer`,
      `${a} versandnummern`, `${a}versandnummern`,
      `${a}-versandnummern`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('spülmaschine versandnummer is required'),
    'spülmaschine versandnummer is required');
  for (const t of ['spülmaschine auftragsnummer',
    'kühlschrank auftragsnummer'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)), t);
  const hosts = ['torridtops.com/abdo',
    'torriddresses.com/abdo',
    'torridskirts.com/abdo',
    'torridpants.com/abdo',
    'torridjeans.com/abdo',
    'torridshirts.com/abdo',
    'torridsweaters.com/abdo',
    'torridcoats.com/abdo',
    'torridshoes.com/abdo',
    'torridaccessories.com/abdo',
    'torridpetite.com/abdo',
    'torridcurvy.com/abdo',
    'torridmaternity.com/abdo',
    'torridjewelry.com/abdo',
    'torridbags.com/abdo',
    'torridswim.com/abdo',
    'torridsleep.com/abdo',
    'torridblazers.com/abdo',
    'torridjackets.com/abdo',
    // neighbors already covered
    'lululemontops.com/abdo', 'athletatops.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope أربعة/اربعة/
//    أربع/اربع وخمسون/وخمسين يوما, fifty four
//    days, vierundfünfzig Tage undefined
//    (ثلاثة وخمسين يوما / fifty three days held).
{
  const full = ['أربعة وخمسون يوما', 'أربعة وخمسين يوما',
    'اربعة وخمسون يوما', 'اربعة وخمسين يوما',
    'أربع وخمسون يوما', 'أربع وخمسين يوما',
    'اربع وخمسون يوما', 'اربع وخمسين يوما',
    'أربعة وخمسون',
    'fifty four days', 'fifty-four days',
    'vierundfünfzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('ثلاثة وخمسين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('fifty three days'), 'full_day');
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
//    الورش التعليمية never matched
//    (مصاريف الندوات التعليمية already matched).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases = ['مصاريف الورش التعليمية',
    'تكاليف الورش التعليمية',
    'نفقات الورش التعليمية',
    'مصروفات الورش التعليمية'];
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الندوات التعليمية'));
}

// 6) CSV: Balinese digits U+1B50–1B59 (next digit
//    script after Tai Tham) hid a leading formula
//    starter. ICS: unassigned gap after CJK Ext E,
//    U+2CEA2–U+2CEAF, survived as blank spoofing
//    (assigned U+2CEA1/U+2CEB0 stay,
//    U+2B81E already stripped).
{
  for (let cp = 0x1B50; cp <= 0x1B59; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0x2CEA2, 0x2CEA5, 0x2CEAF, 0x2B81E])
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  for (const cp of [0x2CEA1, 0x2CEB0]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`,
      cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: roast/roasted/baked/buttered/
//    baby/yellow/white corn, corn kernels/kernel/
//    flour/meal/chips, cornmeal; roast/roasted/
//    grilled/baked/stuffed/heirloom/roma/plum/grape
//    tomato, tomato soup/sauce/salad/juice typed
//    plain read as wrong password (🌽 corn/sweet corn,
//    🍅 tomato/cherry tomato held).
{
  const words: Array<[string, string]> = [
    ['🌽', 'roast corn'], ['🌽', 'roasted corn'],
    ['🌽', 'baked corn'], ['🌽', 'buttered corn'],
    ['🌽', 'baby corn'], ['🌽', 'yellow corn'],
    ['🌽', 'white corn'], ['🌽', 'corn kernels'],
    ['🌽', 'corn kernel'], ['🌽', 'corn flour'],
    ['🌽', 'corn meal'], ['🌽', 'corn chips'],
    ['🌽', 'cornmeal'],
    ['🍅', 'roast tomato'], ['🍅', 'roasted tomato'],
    ['🍅', 'grilled tomato'], ['🍅', 'baked tomato'],
    ['🍅', 'stuffed tomato'], ['🍅', 'heirloom tomato'],
    ['🍅', 'roma tomato'], ['🍅', 'plum tomato'],
    ['🍅', 'grape tomato'], ['🍅', 'tomato soup'],
    ['🍅', 'tomato sauce'], ['🍅', 'tomato salad'],
    ['🍅', 'tomato juice'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🌽', 'corn'],
    ['🌽', 'sweet corn'],
    ['🍅', 'tomato'],
    ['🍅', 'cherry tomato']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت حلول الغيهب, عند/مع حلول غيهب, في حلول
//    الغيهب, في/عند/وقت الغيهب, bare الغيهب/غيهب
//    and the same الدجن/دجن kin fell back to "now"
//    (PM-ish, like عند حلول السدفة). Neighbors held.
//    Impossible forms must still fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const [def, bare] of [['الغيهب', 'غيهب'], ['الدجن', 'دجن']])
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
  for (const s of ['عند حلول الغيهب', 'مع حلول الغيهب',
    'عند حلول الدجن', 'مع حلول الدجن',
    'عند حلول السدفة'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول الغيهب', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 دجن', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round104SettingsMcp20261221: all checks passed');
