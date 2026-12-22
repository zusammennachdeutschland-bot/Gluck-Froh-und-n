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

/** Review23 ROUND157 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round157Settings20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: kenjutsuka/kenjutsukas and
//    bojutsuka/bojutsukas permanently deleted/removed/
//    erased/wiped restored live (wudoka/budoka probe
//    already held — neighbour); extended-term/
//    extended term paten+ur×30+grosseltern /
//    tauf+ur×30+grosseltern leave, إجازة زوج
//    حفيدة×50/زوجة حفيد×50 العم/العمة/الخال/
//    الخالة طويلة restored active (29x ur / ×49
//    held). Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['kenjutsuka', 'kenjutsukas', 'bojutsuka', 'bojutsukas'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const paten30 = `paten${'ur'.repeat(30)}grosseltern`;
  const tauf30 = `tauf${'ur'.repeat(30)}grosseltern`;
  const leave: string[] = [];
  for (const k of [paten30, tauf30])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  const g50 = [
    `زوج ${Array(50).fill('حفيدة').join(' ')}`,
    `زوجة ${Array(50).fill('حفيد').join(' ')}`,
  ];
  for (const g of g50)
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['wudoka permanently deleted',
    'budokas permanently wiped',
    `extended-term paten${'ur'.repeat(29)}grosseltern leave`,
    `إجازة زوج ${Array(49).fill('حفيدة').join(' ')} العم طويلة`])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'kenjutsuka permanently deleted' },
      { id: 's2', name: 'B', status: 'bojutsukas permanently wiped' },
      { id: 's3', name: 'C', status: `extended-term ${paten30} leave` },
      { id: 's4', name: 'D', status: `إجازة ${g50[1]} الخالة طويلة` },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: centralsomalilandbank deeper kin
//    *Bank×14Account/*Bank×12DjiboutiAccount/
//    *Bank×12SomalilandAccount/*Bank×12CentralAccount
//    (and Acct/separator spellings) survived
//    (*Bank×13Account + *Bank×11DjiboutiAccount held).
//    Plain/*Name stay.
{
  const base = 'centralsomalilandbank';
  const bank = (n: number) => 'Bank'.repeat(n);
  const keys = [
    `${base}${bank(14)}Account`,
    `${base}${bank(14)}Acct`,
    `${base}${bank(12)}DjiboutiAccount`,
    `${base}${bank(12)}DjiboutiAcct`,
    `${base}${bank(12)}SomalilandAccount`,
    `${base}${bank(12)}SomalilandAcct`,
    `${base}${bank(12)}CentralAccount`,
    `${base}${bank(12)}CentralAcct`,
    `${base}${'_bank'.repeat(14)}_account`,
    `${base}${'-bank'.repeat(12)}-djibouti-account`,
    `${base}${'_bank'.repeat(12)}_central_account`,
  ];
  const obj: any = { name: 'keep', accountName: 'keep',
    sessionNumber: 'keep', [base]: 'keep', [`${base}Name`]: 'keep' };
  keys.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of keys)
    assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out[base], 'keep');
  assert.equal(out[`${base}Name`], 'keep');
  assert.equal(out.accountName, 'keep');
  assert.equal(out.sessionNumber, 'keep');
  for (const k of [`${base}${bank(13)}Account`,
    `${base}${bank(11)}DjiboutiAccount`,
    `${base}${bank(11)}CentralAccount`])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance rektorin-/
//    prorektorin-kassenkartennummer compound spaced/
//    joined/hyphenated, ...karte(n) nummer spaced/
//    hyphenated, ...nummern plural and bare labels
//    leaked whole (oberrektor-/konrektorin- held); bare
//    lefties .com (+.com.tr) leaked
//    scheme-less, www and https too (massimodutti held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const stem of ['rektorin', 'prorektorin']) {
    for (const a of apps)
      for (const t of [`${a} ${stem}kassenkartennummer`,
        `${a}${stem}kassenkartennummer`,
        `${a}-${stem}kassenkartennummer`,
        `${a} ${stem}kassenkartennummern`,
        `${a}${stem}kassenkartennummern`,
        `${a}-${stem}kassenkartennummern`,
        `${a} ${stem}kassenkarte nummer`,
        `${a} ${stem}kassenkarten nummer`,
        `${a}-${stem}kassenkarten-nummer`])
        assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
          `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
    for (const t of [`${stem}kassenkartennummer`,
      `${stem}kassenkartennummern`,
      `${stem}kassenkarte nummer`,
      `${stem}kassenkarten nummer`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `bare redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
    assert.equal(
      redactLinks(`kühlschrank ${stem}kassenkartennummer is required`),
      `kühlschrank ${stem}kassenkartennummer is required`);
    assert.equal(
      redactLinks(`${stem}kassenkartennummer is required`),
      `${stem}kassenkartennummer is required`);
  }
  assert.ok(!/1234/.test(
    redactLinks('kühlschrank oberrektorkassenkartennummer: 1234')));
  assert.ok(!/1234/.test(
    redactLinks('kühlschrank konrektorinkassenkartennummer: 1234')));
  const hostNames = ['lefties'];
  const hosts: string[] = [];
  for (const n of hostNames)
    hosts.push(`${n}.com/abdo`, `www.${n}.com/abdo`,
      `https://${n}.com/abdo`, `${n}.com.tr/abdo`);
  hosts.push('massimodutti.com/abdo');
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo')
      && hostNames.every((n) => !redactLinks(h).includes(n))
      && !redactLinks(h).includes('massimodutti'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
  assert.equal(redactLinks('leftiess.com/abdo'),
    'leftiess.com/abdo');
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope
//    مائة وسبعة يوما, مائة وسبعة يوم, مائة وسبعة,
//    one hundred seven days, hundertsieben Tage
//    undefined (مائة وستة يوما / one hundred six
//    days / hundertsechs Tage held).
{
  const full = ['مائة وسبعة يوما', 'مائة وسبعة يوماً',
    'مئة وسبعة يوما', 'مائة وسبعة يوم', 'مائة وسبعة',
    'one hundred seven days', 'one-hundred-seven days',
    'hundertsieben tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('مائة وستة يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('one hundred six days'), 'full_day');
  assert.equal(normalizeAbsenceScope('hundertsechs tage'), 'full_day');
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
//    المرافق العلمية/البحثية (والعلمية البحثية)
//    never matched (مصاريف المرافق التعليمية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    cases.push(`${p} المرافق العلمية`,
      `${p} المرافق البحثية`,
      `${p} المرافق العلمية البحثية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المرافق التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المرافق التعليمية الإدارية'));
}

// 6) CSV: Tangut components U+18990-189A8 hid a leading
//    formula starter; ICS: next Cn gaps
//    U+FF00/U+FFBF-FFC1/U+FFC8-FFC9/U+FFD0-FFD1/
//    U+FFD8-FFD9/U+FFDD-FFDF/U+FFE7/U+FFEF survived as
//    blank spoofing (assigned neighbours stay,
//    U+FEFD stripped).
{
  for (let cp = 0x18990; cp <= 0x189A8; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  const prev = String.fromCodePoint(0x1898F);
  assert.equal(escapeCsvCell(`${prev}=cmd`), `'${prev}=cmd`);
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0xFF00, 0xFFBF, 0xFFC0, 0xFFC1,
    0xFFC8, 0xFFC9, 0xFFD0, 0xFFD1, 0xFFD8, 0xFFD9,
    0xFFDD, 0xFFDE, 0xFFDF, 0xFFE7, 0xFFEF]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), 'ab', cp.toString(16));
  }
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0xFEFD)}b`), 'ab');
  for (const cp of [0xFF01, 0xFFBE, 0xFFC2, 0xFFCA,
    0xFFD2, 0xFFDA, 0xFFE0, 0xFFE6, 0xFFE8, 0xFFEE]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ripe/half chinkapin(s) and
//    ripe/half pignut(s) typed plain read as
//    wrong password (ripe/half candlenut probe
//    already held — neighbour; plain chinkapin /
//    pignut held).
{
  const words: Array<[string, string]> = [];
  for (const typed of ['ripe chinkapin', 'half chinkapin',
    'ripe chinkapins', 'half chinkapins'])
    words.push(['chinkapin', typed]);
  for (const typed of ['ripe pignut', 'half pignut',
    'ripe pignuts', 'half pignuts'])
    words.push(['pignut', typed]);
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['chinkapin', 'chinkapin'],
    ['pignut', 'pignut'],
    ['candlenut', 'ripe candlenut'],
    ['monkey nut', 'half monkey nuts']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup dates: day-parts
//    حلول/وقت/في حلول أغبس/أفحم/أسفع,
//    في/عند/وقت أغبس/أفحم/أسفع
//    fell back to "now" (PM-ish; الأغبس/الأفحم/
//    الأسفع forms, عند/مع حلول forms, bare forms
//    and حلول أسود/أسود probe held).
//    Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const bare of ['أغبس', 'الأغبس', 'أفحم', 'الأفحم',
    'أسفع', 'الأسفع'])
    forms.push(`حلول ${bare}`, `وقت حلول ${bare}`,
      `عند حلول ${bare}`, `مع حلول ${bare}`,
      `في حلول ${bare}`, `في ${bare}`,
      `عند ${bare}`, `وقت ${bare}`, bare);
  for (const s of forms) {
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`21.12.2025 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`2025-12-21 12:30 ${s}`, fb),
      new Date(2025, 11, 21, 12, 30).getTime(), s);
  }
  for (const s of ['حلول أسود', 'أسود',
    'حلول أحلك', 'أحلك'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول أغبس', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 أفحم', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round157Settings20261221: all checks passed');
