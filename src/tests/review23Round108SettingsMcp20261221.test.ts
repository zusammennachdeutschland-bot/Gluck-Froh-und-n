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

/** Review23 ROUND108 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round108SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: post/posts/comment/comments
//    permanently deleted/removed/erased/wiped
//    restored live (email permanently deleted held);
//    extended-term/extended term step-godchild/
//    step-godchildren/stepgodchild/stepgodchildren/
//    stiefpatenkind/stiefpatenkinder leave, إجازة
//    زوج حفيدة/زوجة حفيد العم/العمة/الخال/الخالة
//    طويلة restored active (extended-term
//    step-godson leave, إجازة حفيد العم طويلة held).
//    Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['post', 'posts', 'comment', 'comments'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const leave: string[] = [];
  for (const k of ['step-godchild', 'step-godchildren',
    'stepgodchild', 'stepgodchildren',
    'stiefpatenkind', 'stiefpatenkinder'])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  for (const g of ['زوج حفيدة', 'زوجة حفيد'])
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['email permanently deleted',
    'extended-term step-godson leave',
    'إجازة حفيد العم طويلة'])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'post permanently deleted' },
      { id: 's2', name: 'B', status: 'comments permanently wiped' },
      { id: 's3', name: 'C', status: 'extended-term step-godchild leave' },
      { id: 's4', name: 'D', status: 'إجازة زوجة حفيد الخالة طويلة' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: Israeli-bank leumi/hapoalim/mizrahi/
//    fibi *Account/*Acct/*Number/*AcctNumber/
//    *AcctNo/*BankAccount/*BankAcct/*BankNumber/
//    *BankBankAccount/*BankBankBankAccount and
//    leumi/hapoalim/discount/mizrahi/fibi *Israel/
//    *IsraelAccount/*IsraelAcct/*Israeli/
//    *IsraeliAccount/*BankIsraelAccount kin survived
//    (garanti/discount *Account held).
//    Plain bank keys and *Name anchored/stay.
{
  const banks = ['leumi', 'hapoalim', 'mizrahi', 'fibi'];
  const keys: string[] = [];
  for (const b of banks)
    for (const suf of ['Account', 'Acct', 'Number',
      'AcctNumber', 'AcctNo', 'BankAccount',
      'BankAcct', 'BankNumber', 'BankBankAccount',
      'BankBankBankAccount'])
      keys.push(b + suf);
  for (const b of [...banks, 'discount'])
    for (const suf of ['Israel', 'IsraelAccount',
      'IsraelAcct', 'Israeli', 'IsraeliAccount',
      'BankIsraelAccount'])
      keys.push(b + suf);
  const obj: any = { name: 'keep', accountName: 'keep',
    leumi: 'keep', hapoalim: 'keep', mizrahi: 'keep',
    fibi: 'keep', discount: 'keep', sessionNumber: 'keep',
    leumiName: 'keep', hapoalimName: 'keep',
    mizrahiName: 'keep', fibiName: 'keep',
    discountName: 'keep' };
  keys.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of keys)
    assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.leumiName, 'keep');
  assert.equal(out.hapoalimName, 'keep');
  assert.equal(out.mizrahiName, 'keep');
  assert.equal(out.fibiName, 'keep');
  assert.equal(out.discountName, 'keep');
  assert.equal(out.accountName, 'keep');
  assert.equal(out.leumi, 'keep');
  assert.equal(out.discount, 'keep');
  assert.equal(out.sessionNumber, 'keep');
  for (const k of ['garantiAccount', 'discountAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance vertragsnummer
//    spaced/joined/hyphenated and vertragsnummern
//    plural labels leaked whole (lieferungsnummer
//    and rechnungsnummer held); oldnavykids/baby/
//    women/men/girls/boys and bananarepublickids/
//    baby/women/men/girls/boys leaked scheme-less
//    (oldnavytops/bananarepublictops held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} vertragsnummer`,
      `${a}vertragsnummer`, `${a}-vertragsnummer`,
      `${a} vertragsnummern`, `${a}vertragsnummern`,
      `${a}-vertragsnummern`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('spülmaschine vertragsnummer is required'),
    'spülmaschine vertragsnummer is required');
  for (const t of ['spülmaschine lieferungsnummer',
    'kühlschrank rechnungsnummer'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)), t);
  const hosts: string[] = [];
  for (const p of ['oldnavy', 'bananarepublic'])
    for (const s of ['kids', 'baby', 'women', 'men', 'girls', 'boys'])
      hosts.push(`${p}${s}.com/abdo`);
  hosts.push('oldnavytops.com/abdo',
    'bananarepublictops.com/abdo', 'gapkids.com/abdo');
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope ثمانية/
//    تمانية/ثمانيه/تمانيه/ثمان/تمان وخمسون/وخمسين
//    يوما, fifty eight days, achtundfünfzig Tage
//    undefined (سبعة وخمسين يوما / fifty seven
//    days held).
{
  const full = ['ثمانية وخمسون يوما', 'ثمانية وخمسين يوما',
    'تمانية وخمسون يوما', 'تمانية وخمسين يوما',
    'ثمانيه وخمسون يوما', 'ثمانيه وخمسين يوما',
    'تمانيه وخمسون يوما', 'تمانيه وخمسين يوما',
    'ثمان وخمسون يوما', 'ثمان وخمسين يوما',
    'تمان وخمسون يوما', 'تمان وخمسين يوما',
    'ثمانية وخمسون',
    'fifty eight days', 'fifty-eight days',
    'achtundfünfzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('سبعة وخمسين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('fifty seven days'), 'full_day');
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
//    التجمعات/المجالس التعليمية never matched
//    (مصاريف الحلقات/اللقاءات التعليمية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    for (const n of ['التجمعات', 'المجالس'])
      cases.push(`${p} ${n} التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الحلقات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف اللقاءات التعليمية'));
}

// 6) CSV: Vai digits U+A620–A629 (next digit
//    script after Ol Chiki) hid a leading formula
//    starter. ICS: unassigned gap after CJK Ext J,
//    U+3347A–U+3FFFC, survived as blank spoofing
//    (assigned U+33479 stays, U+2EE5E/U+3FFFD
//    already stripped).
{
  for (let cp = 0xA620; cp <= 0xA629; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0x3347A, 0x34000, 0x3FFFC, 0x2EE5E, 0x3FFFD])
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  const d = String.fromCodePoint(0x33479);
  assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, '33479');
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ripe/fresh/sliced/diced/
//    mashed/hass avocado, avocado toast/salad/
//    slices/slice/halves/half; stuffed/pitted/
//    sliced/marinated/kalamata/castelvetrano/
//    manzanilla/picholine/green/black olive
//    typed plain read as wrong password
//    (🥑 avocado, 🫒 olive held; green/black
//    olive may already fold).
{
  const words: Array<[string, string]> = [
    ['🥑', 'ripe avocado'], ['🥑', 'fresh avocado'],
    ['🥑', 'sliced avocado'], ['🥑', 'diced avocado'],
    ['🥑', 'mashed avocado'], ['🥑', 'hass avocado'],
    ['🥑', 'avocado toast'], ['🥑', 'avocado salad'],
    ['🥑', 'avocado slices'], ['🥑', 'avocado slice'],
    ['🥑', 'avocado halves'], ['🥑', 'avocado half'],
    ['🫒', 'stuffed olive'], ['🫒', 'pitted olive'],
    ['🫒', 'sliced olive'], ['🫒', 'marinated olive'],
    ['🫒', 'kalamata olive'], ['🫒', 'castelvetrano olive'],
    ['🫒', 'manzanilla olive'], ['🫒', 'picholine olive'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🥑', 'avocado'],
    ['🫒', 'olive'],
    ['🥦', 'broccoli'],
    ['🧄', 'garlic']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت حلول الغلس, عند/مع حلول غلس, في حلول
//    الغلس, في/عند/وقت الغلس, bare الغلس/غلس
//    and the same الدجنة/دجنة kin fell back to
//    "now" (PM-ish, like عند حلول الحلك).
//    Neighbors held. Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const [def, bare] of [['الغلس', 'غلس'], ['الدجنة', 'دجنة']])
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
  for (const s of ['عند حلول الغلس', 'مع حلول الغلس',
    'عند حلول الدجنة', 'مع حلول الدجنة',
    'عند حلول الحلك'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول الغلس', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 دجنة', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round108SettingsMcp20261221: all checks passed');
