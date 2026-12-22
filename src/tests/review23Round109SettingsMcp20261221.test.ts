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

/** Review23 ROUND109 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round109SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: story/stories/reel/reels
//    permanently deleted/removed/erased/wiped
//    restored live (post permanently deleted held);
//    extended-term/extended term godchild/
//    godchildren/godson/goddaughter/patenkind/
//    patenkinder leave, إجازة زوج حفيدة حفيدة/زوجة
//    حفيد حفيد العم/العمة/الخال/الخالة طويلة
//    restored active (extended-term step-godchild
//    leave, إجازة زوج حفيدة العم طويلة held).
//    Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['story', 'stories', 'reel', 'reels'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const leave: string[] = [];
  for (const k of ['godchild', 'godchildren', 'godson',
    'goddaughter', 'patenkind', 'patenkinder'])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  for (const g of ['زوج حفيدة حفيدة', 'زوجة حفيد حفيد'])
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['post permanently deleted',
    'extended-term step-godchild leave',
    'إجازة زوج حفيدة العم طويلة'])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'story permanently deleted' },
      { id: 's2', name: 'B', status: 'reels permanently wiped' },
      { id: 's3', name: 'C', status: 'extended-term godchild leave' },
      { id: 's4', name: 'D', status: 'إجازة زوجة حفيد حفيد الخالة طويلة' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: Cypriot bankofcyprus/hellenic/
//    astrobank *Account/*Acct/*Number/*AcctNumber/
//    *AcctNo/*BankAccount/*BankAcct/*BankNumber/
//    *BankBankAccount/*BankBankBankAccount and
//    bankofcyprus/hellenic/astrobank/eurobank
//    *Cyprus/*CyprusAccount/*CyprusAcct/*Cypriot/
//    *CypriotAccount/*BankCyprusAccount kin
//    survived (leumi/eurobank *Account held).
//    Plain bank keys and *Name anchored/stay.
{
  const banks = ['bankofcyprus', 'hellenic', 'astrobank'];
  const keys: string[] = [];
  for (const b of banks)
    for (const suf of ['Account', 'Acct', 'Number',
      'AcctNumber', 'AcctNo', 'BankAccount',
      'BankAcct', 'BankNumber', 'BankBankAccount',
      'BankBankBankAccount'])
      keys.push(b + suf);
  for (const b of [...banks, 'eurobank'])
    for (const suf of ['Cyprus', 'CyprusAccount',
      'CyprusAcct', 'Cypriot', 'CypriotAccount',
      'BankCyprusAccount'])
      keys.push(b + suf);
  const obj: any = { name: 'keep', accountName: 'keep',
    bankofcyprus: 'keep', hellenic: 'keep',
    astrobank: 'keep', eurobank: 'keep',
    sessionNumber: 'keep',
    bankofcyprusName: 'keep', hellenicName: 'keep',
    astrobankName: 'keep', eurobankName: 'keep' };
  keys.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of keys)
    assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.bankofcyprusName, 'keep');
  assert.equal(out.hellenicName, 'keep');
  assert.equal(out.astrobankName, 'keep');
  assert.equal(out.eurobankName, 'keep');
  assert.equal(out.accountName, 'keep');
  assert.equal(out.bankofcyprus, 'keep');
  assert.equal(out.eurobank, 'keep');
  assert.equal(out.sessionNumber, 'keep');
  for (const k of ['leumiAccount', 'eurobankAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance kundennummer
//    joined/hyphenated and kundennummern plural
//    labels leaked whole (spaced kundennummer and
//    vertragsnummer held); athletakids/baby/women/
//    men/girls/boys and jcrewmen/women/kids/baby/
//    girls/boys leaked scheme-less (oldnavykids/
//    oldnavytops held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} kundennummer`,
      `${a}kundennummer`, `${a}-kundennummer`,
      `${a} kundennummern`, `${a}kundennummern`,
      `${a}-kundennummern`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('spülmaschine kundennummer is required'),
    'spülmaschine kundennummer is required');
  for (const t of ['spülmaschine vertragsnummer',
    'kühlschrank lieferungsnummer'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)), t);
  const hosts: string[] = [];
  for (const p of ['athleta', 'jcrew'])
    for (const s of ['kids', 'baby', 'women', 'men', 'girls', 'boys'])
      hosts.push(`${p}${s}.com/abdo`);
  hosts.push('oldnavykids.com/abdo',
    'oldnavytops.com/abdo', 'bananarepublickids.com/abdo');
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope تسعة/
//    تسع/تسعه وخمسون/وخمسين يوما, fifty nine days,
//    neunundfünfzig Tage undefined (ثمانية وخمسون
//    يوما / fifty eight days held).
{
  const full = ['تسعة وخمسون يوما', 'تسعة وخمسين يوما',
    'تسع وخمسون يوما', 'تسع وخمسين يوما',
    'تسعه وخمسون يوما', 'تسعه وخمسين يوما',
    'تسعة وخمسون',
    'fifty nine days', 'fifty-nine days',
    'neunundfünfzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('ثمانية وخمسون يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('fifty eight days'), 'full_day');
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
//    الورشات/الاجتماعات التعليمية never matched
//    (مصاريف التجمعات/المجالس/الورش التعليمية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    for (const n of ['الورشات', 'الاجتماعات'])
      cases.push(`${p} ${n} التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف التجمعات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المجالس التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الورش التعليمية'));
}

// 6) CSV: Syloti Nagri digits U+A830–A839 (next
//    digit script after Vai) hid a leading formula
//    starter. ICS: unassigned planes 4–13,
//    U+40000–U+DFFFC, survived as blank spoofing
//    (assigned U+33479 stays, U+3347A already
//    stripped).
{
  for (let cp = 0xA830; cp <= 0xA839; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0x40000, 0x50000, 0x90000, 0xC0000, 0x3347A])
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  const d = String.fromCodePoint(0x33479);
  assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, '33479');
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: fresh/young coconut, coconut
//    milk/water/flakes/oil/cream, shredded/
//    desiccated/half coconut; fresh/sliced/diced/
//    crushed/beefsteak tomato typed plain read as
//    wrong password (🥥 coconut, 🍅 tomato,
//    🥑 avocado, 🫒 olive held).
{
  const words: Array<[string, string]> = [
    ['🥥', 'fresh coconut'], ['🥥', 'young coconut'],
    ['🥥', 'coconut milk'], ['🥥', 'coconut water'],
    ['🥥', 'coconut flakes'], ['🥥', 'shredded coconut'],
    ['🥥', 'desiccated coconut'], ['🥥', 'coconut oil'],
    ['🥥', 'coconut cream'], ['🥥', 'half coconut'],
    ['🍅', 'fresh tomato'], ['🍅', 'sliced tomato'],
    ['🍅', 'diced tomato'], ['🍅', 'crushed tomato'],
    ['🍅', 'beefsteak tomato'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🥥', 'coconut'],
    ['🍅', 'tomato'],
    ['🥑', 'avocado'],
    ['🫒', 'olive']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت حلول الغطش, عند/مع حلول غطش, في حلول
//    الغطش, في/عند/وقت الغطش, bare الغطش/غطش
//    and the same الدامس/دامس kin fell back to
//    "now" (PM-ish, like عند حلول الغلس).
//    Neighbors held. Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const [def, bare] of [['الغطش', 'غطش'], ['الدامس', 'دامس']])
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
  for (const s of ['عند حلول الغطش', 'مع حلول الغطش',
    'عند حلول الدامس', 'مع حلول الدامس',
    'عند حلول الغلس', 'عند حلول الدجنة'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول الغطش', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 دامس', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round109SettingsMcp20261221: all checks passed');
