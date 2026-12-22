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

/** Review23 ROUND105 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round105SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: memo/memos/note/notes
//    permanently deleted/removed/erased/wiped restored
//    live (voice permanently deleted held);
//    extended-term/extended term step-cousin/stepcousin/
//    stiefcousin/stiefcousine leave, إجازة ابن/بنت
//    العم/العمة/الخال/الخالة طويلة restored active
//    (extended-term step-uncle leave held). Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['memo', 'memos', 'note', 'notes'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const leave: string[] = [];
  for (const k of ['step-cousin', 'stepcousin',
    'stiefcousin', 'stiefcousine'])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  for (const c of ['ابن', 'بنت'])
    for (const k of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${c} ${k} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['voice permanently deleted',
    'extended-term step-uncle leave',
    'إجازة عم الزوجة طويلة'])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'memo permanently deleted' },
      { id: 's2', name: 'B', status: 'notes permanently wiped' },
      { id: 's3', name: 'C', status: 'extended-term step-cousin leave' },
      { id: 's4', name: 'D', status: 'إجازة ابن العم طويلة' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: Bulgarian-bank dsk/ubb/fibank/postbank
//    *Account/*Acct/*Number/*AcctNumber/*AcctNo/
//    *BankAccount/*BankAcct/*BankNumber/
//    *BankBankAccount/*BankBankBankAccount and
//    *Bulgaria/*BulgariaAccount/*BulgariaAcct/*Bulgarian/
//    *BulgarianAccount/*BankBulgariaAccount kin survived
//    (bcr/brd *Account held).
//    Plain bank keys and *Name anchored/stay.
{
  const banks = ['dsk', 'ubb', 'fibank', 'postbank'];
  const keys: string[] = [];
  for (const b of banks)
    for (const suf of ['Account', 'Acct', 'Number',
      'AcctNumber', 'AcctNo', 'BankAccount',
      'BankAcct', 'BankNumber', 'BankBankAccount',
      'BankBankBankAccount', 'Bulgaria',
      'BulgariaAccount', 'BulgariaAcct',
      'Bulgarian', 'BulgarianAccount',
      'BankBulgariaAccount'])
      keys.push(b + suf);
  const obj: any = { name: 'keep', accountName: 'keep',
    dsk: 'keep', ubb: 'keep', fibank: 'keep',
    postbank: 'keep', sessionNumber: 'keep',
    dskName: 'keep', ubbName: 'keep',
    fibankName: 'keep', postbankName: 'keep' };
  keys.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of keys)
    assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.dskName, 'keep');
  assert.equal(out.ubbName, 'keep');
  assert.equal(out.fibankName, 'keep');
  assert.equal(out.postbankName, 'keep');
  assert.equal(out.accountName, 'keep');
  assert.equal(out.dsk, 'keep');
  assert.equal(out.fibank, 'keep');
  assert.equal(out.sessionNumber, 'keep');
  for (const k of ['bcrAccount', 'brdAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance sendungsnummer spaced/
//    joined/hyphenated and sendungsnummern plural labels
//    (spülmaschine/waschmaschine/trockner/herd/
//    backofen/geschirrspüler/mikrowelle/
//    kaffeemaschine/staubsauger/bügeleisen/toaster/
//    wasserkocher, gefrierschränke/kühlschränke/
//    gefrierschrank/kühlschrank) leaked whole
//    (versandnummer held); bananarepublictops/dresses/
//    skirts/pants/jeans/shirts/sweaters/coats/shoes/
//    accessories/petite/curvy/maternity/jewelry/bags/
//    swim/sleep/blazers/jackets leaked scheme-less
//    (torridtops held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} sendungsnummer`,
      `${a}sendungsnummer`, `${a}-sendungsnummer`,
      `${a} sendungsnummern`, `${a}sendungsnummern`,
      `${a}-sendungsnummern`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('spülmaschine sendungsnummer is required'),
    'spülmaschine sendungsnummer is required');
  for (const t of ['spülmaschine versandnummer',
    'kühlschrank versandnummer'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)), t);
  const hosts = ['bananarepublictops.com/abdo',
    'bananarepublicdresses.com/abdo',
    'bananarepublicskirts.com/abdo',
    'bananarepublicpants.com/abdo',
    'bananarepublicjeans.com/abdo',
    'bananarepublicshirts.com/abdo',
    'bananarepublicsweaters.com/abdo',
    'bananarepubliccoats.com/abdo',
    'bananarepublicshoes.com/abdo',
    'bananarepublicaccessories.com/abdo',
    'bananarepublicpetite.com/abdo',
    'bananarepubliccurvy.com/abdo',
    'bananarepublicmaternity.com/abdo',
    'bananarepublicjewelry.com/abdo',
    'bananarepublicbags.com/abdo',
    'bananarepublicswim.com/abdo',
    'bananarepublicsleep.com/abdo',
    'bananarepublicblazers.com/abdo',
    'bananarepublicjackets.com/abdo',
    // neighbors already covered
    'torridtops.com/abdo', 'lululemontops.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope خمسة/خمسه/
//    خمس وخمسون/وخمسين يوما, fifty five
//    days, fünfundfünfzig Tage undefined
//    (أربعة وخمسين يوما / fifty four days held).
{
  const full = ['خمسة وخمسون يوما', 'خمسة وخمسين يوما',
    'خمسه وخمسون يوما', 'خمسه وخمسين يوما',
    'خمس وخمسون يوما', 'خمس وخمسين يوما',
    'خمسة وخمسون',
    'fifty five days', 'fifty-five days',
    'fünfundfünfzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('أربعة وخمسين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('fifty four days'), 'full_day');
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
//    الملتقيات/المؤتمرات التعليمية never matched
//    (مصاريف الورش التعليمية already matched).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    for (const n of ['الملتقيات', 'المؤتمرات'])
      cases.push(`${p} ${n} التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الورش التعليمية'));
}

// 6) CSV: Sundanese digits U+1BB0–1BB9 (next digit
//    script after Balinese) hid a leading formula
//    starter. ICS: unassigned gap after CJK Ext F,
//    U+2EBE1–U+2EBEF, survived as blank spoofing
//    (assigned U+2EBE0/U+2EBF0 stay,
//    U+2CEA2 already stripped).
{
  for (let cp = 0x1BB0; cp <= 0x1BB9; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0x2EBE1, 0x2EBE5, 0x2EBEF, 0x2CEA2])
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  for (const cp of [0x2EBE0, 0x2EBF0]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`,
      cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: hot pepper(s), roast/roasted/
//    grilled/baked/stuffed/thai/bird eye chili, chili
//    flakes/flake/powder/sauce/oil/soup/salad, serrano,
//    habanero, cayenne (pepper); baked bell pepper,
//    roast/baked/mini pepper typed plain read as wrong
//    password (🌶 chili/chili pepper, 🫑 pepper/
//    bell pepper held).
{
  const words: Array<[string, string]> = [
    ['🌶', 'hot pepper'], ['🌶', 'hot peppers'],
    ['🌶', 'roast chili'], ['🌶', 'roasted chili'],
    ['🌶', 'grilled chili'], ['🌶', 'baked chili'],
    ['🌶', 'stuffed chili'], ['🌶', 'thai chili'],
    ['🌶', 'bird eye chili'], ['🌶', 'chili flakes'],
    ['🌶', 'chili flake'], ['🌶', 'chili powder'],
    ['🌶', 'chili sauce'], ['🌶', 'chili oil'],
    ['🌶', 'chili soup'], ['🌶', 'chili salad'],
    ['🌶', 'serrano'], ['🌶', 'habanero'],
    ['🌶', 'cayenne'], ['🌶', 'cayenne pepper'],
    ['🫑', 'baked bell pepper'], ['🫑', 'roast pepper'],
    ['🫑', 'baked pepper'], ['🫑', 'mini pepper'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🌶', 'chili'],
    ['🌶', 'chili pepper'],
    ['🫑', 'pepper'],
    ['🫑', 'bell pepper']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت حلول الحلكة, عند/مع حلول حلكة, في حلول
//    الحلكة, في/عند/وقت الحلكة, bare الحلكة/حلكة
//    and the same الغيهبان/غيهبان kin fell back to
//    "now" (PM-ish, like عند حلول الغيهب). Neighbors
//    held. Impossible forms must still fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const [def, bare] of [['الحلكة', 'حلكة'], ['الغيهبان', 'غيهبان']])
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
  for (const s of ['عند حلول الحلكة', 'مع حلول الحلكة',
    'عند حلول الغيهبان', 'مع حلول الغيهبان',
    'عند حلول الغيهب'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول الحلكة', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 غيهبان', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round105SettingsMcp20261221: all checks passed');
