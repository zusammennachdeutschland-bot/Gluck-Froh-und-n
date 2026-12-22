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

/** Review23 ROUND155 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round155Settings20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: shodoka/shodokas
//    permanently deleted/removed/erased/wiped restored
//    live (naginataka probe already held — neighbour);
//    extended-term/extended term paten+ur×28+
//    grosseltern / tauf+ur×28+grosseltern leave,
//    إجازة زوج حفيدة×48/زوجة حفيد×48 العم/العمة/
//    الخال/الخالة طويلة restored active (jujutsuka /
//    27x ur / ×47 held). Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['shodoka', 'shodokas'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const paten28 = `paten${'ur'.repeat(28)}grosseltern`;
  const tauf28 = `tauf${'ur'.repeat(28)}grosseltern`;
  const leave: string[] = [];
  for (const k of [paten28, tauf28])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  const g48 = [
    `زوج ${Array(48).fill('حفيدة').join(' ')}`,
    `زوجة ${Array(48).fill('حفيد').join(' ')}`,
  ];
  for (const g of g48)
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['naginataka permanently deleted',
    'naginatakas permanently wiped',
    'jujutsuka permanently deleted',
    `extended-term paten${'ur'.repeat(27)}grosseltern leave`,
    `إجازة زوج ${Array(47).fill('حفيدة').join(' ')} العم طويلة`])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'shodoka permanently deleted' },
      { id: 's2', name: 'B', status: 'shodokas permanently wiped' },
      { id: 's3', name: 'C', status: `extended-term ${paten28} leave` },
      { id: 's4', name: 'D', status: `إجازة ${g48[1]} الخالة طويلة` },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: centralsomalilandbank deeper kin
//    *Bank×12Account/*Bank×10DjiboutiAccount/
//    *Bank×10SomalilandAccount/*Bank×10CentralAccount
//    (and Acct/separator spellings) survived
//    (*Bank×11Account + *Bank×9DjiboutiAccount held).
//    Plain/*Name stay.
{
  const base = 'centralsomalilandbank';
  const bank = (n: number) => 'Bank'.repeat(n);
  const keys = [
    `${base}${bank(12)}Account`,
    `${base}${bank(12)}Acct`,
    `${base}${bank(10)}DjiboutiAccount`,
    `${base}${bank(10)}DjiboutiAcct`,
    `${base}${bank(10)}SomalilandAccount`,
    `${base}${bank(10)}SomalilandAcct`,
    `${base}${bank(10)}CentralAccount`,
    `${base}${bank(10)}CentralAcct`,
    `${base}${'_bank'.repeat(12)}_account`,
    `${base}${'-bank'.repeat(10)}-djibouti-account`,
    `${base}${'_bank'.repeat(10)}_central_account`,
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
  for (const k of [`${base}${bank(11)}Account`,
    `${base}${bank(9)}DjiboutiAccount`,
    `${base}${bank(9)}CentralAccount`])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance vizekonrektor-
//    kassenkartennummer compound spaced/joined/
//    hyphenated, ...karte(n) nummer spaced/hyphenated,
//    ...nummern plural and bare labels leaked whole
//    (konrektor- held); bare oysho .com
//    (+.com.tr) leaked scheme-less, www and https too
//    (stradivarius held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const stem of ['vizekonrektor']) {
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
    redactLinks('kühlschrank konrektorkassenkartennummer: 1234')));
  const hostNames = ['oysho'];
  const hosts: string[] = [];
  for (const n of hostNames)
    hosts.push(`${n}.com/abdo`, `www.${n}.com/abdo`,
      `https://${n}.com/abdo`, `${n}.com.tr/abdo`);
  hosts.push('stradivarius.com/abdo');
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo')
      && hostNames.every((n) => !redactLinks(h).includes(n))
      && !redactLinks(h).includes('stradivarius'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
  assert.equal(redactLinks('oyshoo.com/abdo'),
    'oyshoo.com/abdo');
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope
//    مائة وخمسة يوما, مائة وخمسة يوم, مائة وخمسة,
//    one hundred five days, hundertfünf Tage
//    undefined (مائة وأربعة يوما / one hundred four
//    days / hundertvier Tage held).
{
  const full = ['مائة وخمسة يوما', 'مائة وخمسة يوماً',
    'مئة وخمسة يوما', 'مائة وخمسة يوم', 'مائة وخمسة',
    'one hundred five days', 'one-hundred-five days',
    'hundertfünf tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('مائة وأربعة يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('one hundred four days'), 'full_day');
  assert.equal(normalizeAbsenceScope('hundertvier tage'), 'full_day');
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
//    المرافق الترفيهية/الخدمية (والترفيهية الخدمية)
//    never matched (مصاريف المرافق الثقافية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    cases.push(`${p} المرافق الترفيهية`,
      `${p} المرافق الخدمية`,
      `${p} المرافق الترفيهية الخدمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المرافق الثقافية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المرافق الثقافية الاجتماعية'));
}

// 6) CSV: Tangut components U+1895E-18976 hid a leading
//    formula starter; ICS: next Cn gaps
//    U+FE53/U+FE67/U+FE6C-FE6F/U+FE75 survived as blank
//    spoofing (assigned neighbours stay, U+FE1A
//    stripped).
{
  for (let cp = 0x1895E; cp <= 0x18976; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  const prev = String.fromCodePoint(0x1895D);
  assert.equal(escapeCsvCell(`${prev}=cmd`), `'${prev}=cmd`);
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0xFE53, 0xFE67, 0xFE6C, 0xFE6D,
    0xFE6E, 0xFE6F, 0xFE75]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), 'ab', cp.toString(16));
  }
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0xFE1A)}b`), 'ab');
  for (const cp of [0xFE52, 0xFE54, 0xFE66, 0xFE68,
    0xFE6B, 0xFE70, 0xFE74, 0xFE76]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ripe/half butternut(s) typed
//    plain read as wrong password (ripe/half betel nut
//    probe already held — neighbour; plain butternut
//    held).
{
  const words: Array<[string, string]> = [];
  for (const typed of ['ripe butternut', 'half butternut',
    'ripe butternuts', 'half butternuts'])
    words.push(['butternut', typed]);
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['butternut', 'butternut'],
    ['betel nut', 'ripe betel nut'],
    ['hickory nut', 'half hickory nuts']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup dates: day-parts
//    حلول/وقت/في حلول أظلم, في/عند/وقت أظلم
//    fell back to "now" (PM-ish;
//    الأظلم forms, عند/مع حلول أظلم, bare أظلم and
//    حلول أقتم/أقتم probe held).
//    Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const bare of ['أظلم', 'الأظلم'])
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
  for (const s of ['حلول أقتم', 'أقتم',
    'حلول أعتم', 'أعتم',
    'حلول أغبش', 'أغبش'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول أظلم', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 أظلم', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round155Settings20261221: all checks passed');
