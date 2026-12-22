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

/** Review23 ROUND150 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round150SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: hapkidoka/hapkidokas
//    permanently deleted/removed/erased/wiped restored
//    live; extended-term/extended term paten+ur×23+
//    grosseltern / tauf+ur×23+grosseltern leave,
//    إجازة زوج حفيدة×43/زوجة حفيد×43 العم/العمة/
//    الخال/الخالة طويلة restored active (sumoka /
//    22x ur / ×42 held). Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['hapkidoka', 'hapkidokas'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const paten23 = `paten${'ur'.repeat(23)}grosseltern`;
  const tauf23 = `tauf${'ur'.repeat(23)}grosseltern`;
  const leave: string[] = [];
  for (const k of [paten23, tauf23])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  const g43 = [
    `زوج ${Array(43).fill('حفيدة').join(' ')}`,
    `زوجة ${Array(43).fill('حفيد').join(' ')}`,
  ];
  for (const g of g43)
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['sumoka permanently deleted',
    'sumokas permanently wiped',
    `extended-term paten${'ur'.repeat(22)}grosseltern leave`,
    `إجازة زوج ${Array(42).fill('حفيدة').join(' ')} العم طويلة`])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'hapkidoka permanently deleted' },
      { id: 's2', name: 'B', status: 'hapkidokas permanently wiped' },
      { id: 's3', name: 'C', status: `extended-term ${paten23} leave` },
      { id: 's4', name: 'D', status: `إجازة ${g43[1]} الخالة طويلة` },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: centralsomalilandbank deeper kin
//    *Bank×7Account/*Bank×5DjiboutiAccount/
//    *Bank×5SomalilandAccount/*Bank×5CentralAccount
//    (and Acct/separator spellings) survived
//    (*Bank×6Account + *Bank×4DjiboutiAccount held).
//    Plain/*Name stay.
{
  const base = 'centralsomalilandbank';
  const bank = (n: number) => 'Bank'.repeat(n);
  const keys = [
    `${base}${bank(7)}Account`,
    `${base}${bank(7)}Acct`,
    `${base}${bank(5)}DjiboutiAccount`,
    `${base}${bank(5)}DjiboutiAcct`,
    `${base}${bank(5)}SomalilandAccount`,
    `${base}${bank(5)}SomalilandAcct`,
    `${base}${bank(5)}CentralAccount`,
    `${base}${bank(5)}CentralAcct`,
    `${base}${'_bank'.repeat(7)}_account`,
    `${base}${'-bank'.repeat(5)}-djibouti-account`,
    `${base}${'_bank'.repeat(5)}_central_account`,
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
  for (const k of [`${base}${bank(6)}Account`,
    `${base}${bank(4)}DjiboutiAccount`,
    `${base}${bank(4)}CentralAccount`])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance schüler-
//    kassenkartennummer compound spaced/joined/
//    hyphenated, ...karte(n) nummer spaced/hyphenated,
//    ...nummern plural and bare labels leaked whole
//    (arbeiter-/angestellten- held); bare zara .com
//    (+.com.tr) leaked scheme-less, www and https too
//    (polaris/lumberjack held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const stem of ['schüler']) {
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
    redactLinks('kühlschrank arbeiterkassenkartennummer: 1234')));
  assert.ok(!/1234/.test(
    redactLinks('kühlschrank angestelltenkassenkartennummer: 1234')));
  const hostNames = ['zara'];
  const hosts: string[] = [];
  for (const n of hostNames)
    hosts.push(`${n}.com/abdo`, `www.${n}.com/abdo`,
      `https://${n}.com/abdo`, `${n}.com.tr/abdo`);
  hosts.push('polaris.com/abdo', 'lumberjack.com/abdo');
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo')
      && hostNames.every((n) => !redactLinks(h).includes(n))
      && !redactLinks(h).includes('polaris')
      && !redactLinks(h).includes('lumberjack'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
  assert.equal(redactLinks('zaraa.com/abdo'), 'zaraa.com/abdo');
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope مائة يوما,
//    مائة يوم, مائة, one hundred days, hundert Tage
//    undefined (تسعة وتسعين يوما / ninety nine days /
//    neunundneunzig Tage held).
{
  const full = ['مائة يوما', 'مائة يوماً', 'مئة يوما',
    'مائة يوم', 'مائة',
    'one hundred days', 'one-hundred days',
    'hundert tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('تسعة وتسعين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('ninety nine days'), 'full_day');
  assert.equal(normalizeAbsenceScope('neunundneunzig tage'), 'full_day');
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
//    المعسكرات الميدانية (والتعليمية) never matched
//    (مصاريف المخيمات الميدانية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    cases.push(`${p} المعسكرات الميدانية`,
      `${p} المعسكرات الميدانية التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المخيمات الميدانية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المخيمات الميدانية التعليمية'));
}

// 6) CSV: Tangut components U+188E1-188F9 hid a leading
//    formula starter; ICS: presentation gaps
//    U+FB1D-FB1E survived as blank spoofing (assigned
//    U+FB13/U+FB1F stay, U+FB12 stripped).
{
  for (let cp = 0x188E1; cp <= 0x188F9; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  const prev = String.fromCodePoint(0x188E0);
  assert.equal(escapeCsvCell(`${prev}=cmd`), `'${prev}=cmd`);
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (let cp = 0xFB1D; cp <= 0xFB1E; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), 'ab', cp.toString(16));
  }
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0xFB12)}b`), 'ab');
  for (const cp of [0xFB13, 0xFB1F]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ripe/half fox nut(s) typed
//    plain read as wrong password (ripe/half lotus
//    nut held since R149; plain fox nut held).
{
  const words: Array<[string, string]> = [];
  for (const typed of ['ripe fox nut', 'half fox nut',
    'ripe fox nuts', 'half fox nuts'])
    words.push(['fox nut', typed]);
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['fox nut', 'fox nut'],
    ['lotus nut', 'ripe lotus nut'],
    ['water chestnut', 'half water chestnuts']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/وقت/عند/
//    مع/في حلول أصحر/الأصحر, في/عند/وقت أصحر/الأصحر
//    and bare أصحر/الأصحر fell back to "now" (PM-ish;
//    حلول أكمت/الأكمت forms held). Impossible forms
//    fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const bare of ['أصحر', 'الأصحر'])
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
  for (const s of ['حلول أكمت', 'أكمت',
    'حلول أدغم', 'أدغم',
    'حلول أطحل', 'أطحل',
    'حلول أكحل', 'أكحل'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول أصحر', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 الأصحر', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round150SettingsMcp20261221: all checks passed');
