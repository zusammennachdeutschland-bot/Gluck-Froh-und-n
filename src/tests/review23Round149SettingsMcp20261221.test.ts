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

/** Review23 ROUND149 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round149SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: sumoka/sumokas
//    permanently deleted/removed/erased/wiped restored
//    live; extended-term/extended term paten+ur×22+
//    grosseltern / tauf+ur×22+grosseltern leave,
//    إجازة زوج حفيدة×42/زوجة حفيد×42 العم/العمة/
//    الخال/الخالة طويلة restored active (naginatadoka /
//    21x ur / ×41 held). Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['sumoka', 'sumokas'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const paten22 = `paten${'ur'.repeat(22)}grosseltern`;
  const tauf22 = `tauf${'ur'.repeat(22)}grosseltern`;
  const leave: string[] = [];
  for (const k of [paten22, tauf22])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  const g42 = [
    `زوج ${Array(42).fill('حفيدة').join(' ')}`,
    `زوجة ${Array(42).fill('حفيد').join(' ')}`,
  ];
  for (const g of g42)
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['naginatadoka permanently deleted',
    'naginatadokas permanently wiped',
    `extended-term paten${'ur'.repeat(21)}grosseltern leave`,
    `إجازة زوج ${Array(41).fill('حفيدة').join(' ')} العم طويلة`])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'sumoka permanently deleted' },
      { id: 's2', name: 'B', status: 'sumokas permanently wiped' },
      { id: 's3', name: 'C', status: `extended-term ${paten22} leave` },
      { id: 's4', name: 'D', status: `إجازة ${g42[1]} الخالة طويلة` },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: centralsomalilandbank deeper kin
//    *BankBankBankBankBankBankAccount/*BankBankBank-
//    BankDjiboutiAccount/*BankBankBankBankSomaliland-
//    Account/*BankBankBankBankCentralAccount (and Acct/
//    separator spellings) survived (*BankBankBankBank-
//    BankAccount + *BankBankBankDjiboutiAccount held).
//    Plain/*Name stay.
{
  const base = 'centralsomalilandbank';
  const keys = [
    `${base}BankBankBankBankBankBankAccount`,
    `${base}BankBankBankBankBankBankAcct`,
    `${base}BankBankBankBankDjiboutiAccount`,
    `${base}BankBankBankBankDjiboutiAcct`,
    `${base}BankBankBankBankSomalilandAccount`,
    `${base}BankBankBankBankSomalilandAcct`,
    `${base}BankBankBankBankCentralAccount`,
    `${base}BankBankBankBankCentralAcct`,
    `${base}_bank_bank_bank_bank_bank_bank_account`,
    `${base}-bank-bank-bank-bank-djibouti-account`,
    `${base}_bank_bank_bank_bank_central_account`,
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
  for (const k of [`${base}BankBankBankBankBankAccount`,
    `${base}BankBankBankDjiboutiAccount`, `${base}BankBankBankCentralAccount`])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance arbeiter-/angestellten-
//    kassenkartennummer compound spaced/joined/
//    hyphenated, ...karte(n) nummer spaced/hyphenated,
//    ...nummern plural and bare labels leaked whole
//    (selbständigen-/handwerker- held; rentner- already
//    present); bare polaris/lumberjack .com (+.com.tr)
//    leaked scheme-less, www and https too
//    (deichmann/bernardo held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const stem of ['arbeiter', 'angestellten']) {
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
    redactLinks('kühlschrank selbständigenkassenkartennummer: 1234')));
  assert.ok(!/1234/.test(
    redactLinks('kühlschrank handwerkerkassenkartennummer: 1234')));
  const hostNames = ['polaris', 'lumberjack'];
  const hosts: string[] = [];
  for (const n of hostNames)
    hosts.push(`${n}.com/abdo`, `www.${n}.com/abdo`,
      `https://${n}.com/abdo`, `${n}.com.tr/abdo`);
  hosts.push('deichmann.com/abdo', 'bernardo.com/abdo');
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo')
      && hostNames.every((n) => !redactLinks(h).includes(n))
      && !redactLinks(h).includes('deichmann')
      && !redactLinks(h).includes('bernardo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
  assert.equal(redactLinks('apolaris.com/abdo'), 'apolaris.com/abdo');
  assert.equal(redactLinks('alumberjack.com/abdo'), 'alumberjack.com/abdo');
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope تسعة/تسع
//    وتسعين/وتسعون يوما, تسعة وتسعين, ninety nine days,
//    neunundneunzig Tage undefined (ثمانية وتسعين يوما /
//    ninety eight days held).
{
  const full = ['تسعة وتسعين يوما', 'تسعة وتسعون يوما',
    'تسع وتسعين يوما', 'تسع وتسعون يوما',
    'تسعة وتسعين',
    'ninety nine days', 'ninety-nine days',
    'neunundneunzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('ثمانية وتسعين يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('ninety eight days'), 'full_day');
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
//    المخيمات الميدانية (والتعليمية) never matched
//    (مصاريف النزهات الميدانية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    cases.push(`${p} المخيمات الميدانية`,
      `${p} المخيمات الميدانية التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف النزهات الميدانية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف النزهات الميدانية التعليمية'));
}

// 6) CSV: Tangut components U+188C8-188E0 hid a leading
//    formula starter; ICS: Alphabetic-presentation gaps
//    U+FB07-FB12 survived as blank spoofing (assigned
//    U+FB06/FB13 stay, CJK-compat U+FA6E stripped).
{
  for (let cp = 0x188C8; cp <= 0x188E0; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  const prev = String.fromCodePoint(0x188C7);
  assert.equal(escapeCsvCell(`${prev}=cmd`), `'${prev}=cmd`);
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (let cp = 0xFB07; cp <= 0xFB12; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), 'ab', cp.toString(16));
  }
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0xFA6E)}b`), 'ab');
  for (const cp of [0xFB06, 0xFB13]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ripe/half lotus nut(s) typed
//    plain read as wrong password (ripe/half water
//    chestnut held since R148; plain lotus nut held).
{
  const words: Array<[string, string]> = [];
  for (const typed of ['ripe lotus nut', 'half lotus nut',
    'ripe lotus nuts', 'half lotus nuts'])
    words.push(['lotus nut', typed]);
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['lotus nut', 'lotus nut'],
    ['water chestnut', 'ripe water chestnut'],
    ['tiger nut', 'half tiger nuts']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/وقت/عند/
//    مع/في حلول أكمت/الأكمت, في/عند/وقت أكمت/الأكمت
//    and bare أكمت/الأكمت fell back to "now" (PM-ish;
//    حلول أدغم/الأدغم forms held). Impossible forms
//    fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const bare of ['أكمت', 'الأكمت'])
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
  for (const s of ['حلول أدغم', 'أدغم',
    'حلول أطحل', 'أطحل',
    'حلول الأدكن', 'الأدكن',
    'حلول أكحل', 'أكحل'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول أكمت', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 الأكمت', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round149SettingsMcp20261221: all checks passed');
