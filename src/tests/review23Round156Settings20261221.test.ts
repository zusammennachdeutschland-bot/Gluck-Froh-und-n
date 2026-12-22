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

/** Review23 ROUND156 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round156Settings20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: wudoka/wudokas and
//    budoka/budokas permanently deleted/removed/
//    erased/wiped restored live (shodoka probe
//    already held — neighbour); extended-term/
//    extended term paten+ur×29+grosseltern /
//    tauf+ur×29+grosseltern leave, إجازة زوج
//    حفيدة×49/زوجة حفيد×49 العم/العمة/الخال/
//    الخالة طويلة restored active (28x ur / ×48
//    held). Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['wudoka', 'wudokas', 'budoka', 'budokas'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const paten29 = `paten${'ur'.repeat(29)}grosseltern`;
  const tauf29 = `tauf${'ur'.repeat(29)}grosseltern`;
  const leave: string[] = [];
  for (const k of [paten29, tauf29])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  const g49 = [
    `زوج ${Array(49).fill('حفيدة').join(' ')}`,
    `زوجة ${Array(49).fill('حفيد').join(' ')}`,
  ];
  for (const g of g49)
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['shodoka permanently deleted',
    'shodokas permanently wiped',
    `extended-term paten${'ur'.repeat(28)}grosseltern leave`,
    `إجازة زوج ${Array(48).fill('حفيدة').join(' ')} العم طويلة`])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'wudoka permanently deleted' },
      { id: 's2', name: 'B', status: 'budokas permanently wiped' },
      { id: 's3', name: 'C', status: `extended-term ${paten29} leave` },
      { id: 's4', name: 'D', status: `إجازة ${g49[1]} الخالة طويلة` },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: centralsomalilandbank deeper kin
//    *Bank×13Account/*Bank×11DjiboutiAccount/
//    *Bank×11SomalilandAccount/*Bank×11CentralAccount
//    (and Acct/separator spellings) survived
//    (*Bank×12Account + *Bank×10DjiboutiAccount held).
//    Plain/*Name stay.
{
  const base = 'centralsomalilandbank';
  const bank = (n: number) => 'Bank'.repeat(n);
  const keys = [
    `${base}${bank(13)}Account`,
    `${base}${bank(13)}Acct`,
    `${base}${bank(11)}DjiboutiAccount`,
    `${base}${bank(11)}DjiboutiAcct`,
    `${base}${bank(11)}SomalilandAccount`,
    `${base}${bank(11)}SomalilandAcct`,
    `${base}${bank(11)}CentralAccount`,
    `${base}${bank(11)}CentralAcct`,
    `${base}${'_bank'.repeat(13)}_account`,
    `${base}${'-bank'.repeat(11)}-djibouti-account`,
    `${base}${'_bank'.repeat(11)}_central_account`,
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
  for (const k of [`${base}${bank(12)}Account`,
    `${base}${bank(10)}DjiboutiAccount`,
    `${base}${bank(10)}CentralAccount`])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance oberrektor-/
//    konrektorin-kassenkartennummer compound spaced/
//    joined/hyphenated, ...karte(n) nummer spaced/
//    hyphenated, ...nummern plural and bare labels
//    leaked whole (vizekonrektor- held); bare
//    massimodutti .com (+.com.tr) leaked
//    scheme-less, www and https too (oysho held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const stem of ['oberrektor', 'konrektorin']) {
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
    redactLinks('kühlschrank vizekonrektorkassenkartennummer: 1234')));
  const hostNames = ['massimodutti'];
  const hosts: string[] = [];
  for (const n of hostNames)
    hosts.push(`${n}.com/abdo`, `www.${n}.com/abdo`,
      `https://${n}.com/abdo`, `${n}.com.tr/abdo`);
  hosts.push('oysho.com/abdo');
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo')
      && hostNames.every((n) => !redactLinks(h).includes(n))
      && !redactLinks(h).includes('oysho'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
  assert.equal(redactLinks('massimoduttii.com/abdo'),
    'massimoduttii.com/abdo');
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope
//    مائة وستة يوما, مائة وستة يوم, مائة وستة,
//    one hundred six days, hundertsechs Tage
//    undefined (مائة وخمسة يوما / one hundred five
//    days / hundertfünf Tage held).
{
  const full = ['مائة وستة يوما', 'مائة وستة يوماً',
    'مئة وستة يوما', 'مائة وستة يوم', 'مائة وستة',
    'one hundred six days', 'one-hundred-six days',
    'hundertsechs tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('مائة وخمسة يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('one hundred five days'), 'full_day');
  assert.equal(normalizeAbsenceScope('hundertfünf tage'), 'full_day');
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
//    المرافق التعليمية/الإدارية (والتعليمية الإدارية)
//    never matched (مصاريف المرافق الترفيهية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    cases.push(`${p} المرافق التعليمية`,
      `${p} المرافق الإدارية`,
      `${p} المرافق التعليمية الإدارية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المرافق الترفيهية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المرافق الترفيهية الخدمية'));
}

// 6) CSV: Tangut components U+18977-1898F hid a leading
//    formula starter; ICS: next Cn gaps
//    U+FEFD-FEFE survived as blank
//    spoofing (assigned neighbour U+FEFC stays,
//    U+FE75 stripped).
{
  for (let cp = 0x18977; cp <= 0x1898F; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  const prev = String.fromCodePoint(0x18976);
  assert.equal(escapeCsvCell(`${prev}=cmd`), `'${prev}=cmd`);
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0xFEFD, 0xFEFE]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), 'ab', cp.toString(16));
  }
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0xFE75)}b`), 'ab');
  for (const cp of [0xFEFC]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ripe/half candlenut(s) and
//    ripe/half monkey nut(s) typed plain read as
//    wrong password (ripe/half butternut probe
//    already held — neighbour; plain candlenut /
//    monkey nut held).
{
  const words: Array<[string, string]> = [];
  for (const typed of ['ripe candlenut', 'half candlenut',
    'ripe candlenuts', 'half candlenuts'])
    words.push(['candlenut', typed]);
  for (const typed of ['ripe monkey nut', 'half monkey nut',
    'ripe monkey nuts', 'half monkey nuts'])
    words.push(['monkey nut', typed]);
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['candlenut', 'candlenut'],
    ['monkey nut', 'monkey nut'],
    ['butternut', 'ripe butternut'],
    ['betel nut', 'half betel nuts']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup dates: day-parts
//    حلول/وقت/في حلول أسود/أحلك/أدعج,
//    في/عند/وقت أسود/أحلك/أدعج
//    fell back to "now" (PM-ish; الأسود/الأحلك/
//    الأدعج forms, عند/مع حلول forms, bare forms
//    and حلول أظلم/أظلم probe held).
//    Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const bare of ['أسود', 'الأسود', 'أحلك', 'الأحلك',
    'أدعج', 'الأدعج'])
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
  for (const s of ['حلول أظلم', 'أظلم',
    'حلول أقتم', 'أقتم'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول أسود', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 أحلك', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round156Settings20261221: all checks passed');
