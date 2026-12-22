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

/** Review23 ROUND160 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round160Settings20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: taijutsuka/taijutsukas
//    permanently deleted/removed/erased/wiped
//    restored live (ninjutsuka probe held);
//    extended-term/extended term paten+ur×33+
//    grosseltern / tauf+ur×33+grosseltern leave,
//    إجازة زوج حفيدة×53/زوجة حفيد×53 العم/العمة/
//    الخال/الخالة طويلة restored active (ur×32/×52
//    held). Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['taijutsuka', 'taijutsukas'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const paten33 = `paten${'ur'.repeat(33)}grosseltern`;
  const tauf33 = `tauf${'ur'.repeat(33)}grosseltern`;
  const leave: string[] = [];
  for (const k of [paten33, tauf33])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  const g53 = [
    `زوج ${Array(53).fill('حفيدة').join(' ')}`,
    `زوجة ${Array(53).fill('حفيد').join(' ')}`,
  ];
  for (const g of g53)
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['ninjutsuka permanently deleted',
    'ninjutsukas permanently wiped',
    `extended-term paten${'ur'.repeat(32)}grosseltern leave`,
    `إجازة زوج ${Array(52).fill('حفيدة').join(' ')} العم طويلة`])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'taijutsuka permanently deleted' },
      { id: 's2', name: 'B', status: 'taijutsukas permanently wiped' },
      { id: 's3', name: 'C', status: `extended-term ${paten33} leave` },
      { id: 's4', name: 'D', status: `إجازة ${g53[1]} الخالة طويلة` },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: centralsomalilandbank deeper kin
//    *Bank×17Account/*Bank×15DjiboutiAccount/
//    *Bank×15SomalilandAccount/*Bank×15CentralAccount
//    (and Acct/separator spellings) survived
//    (*Bank×16Account + *Bank×14DjiboutiAccount held).
//    Plain/*Name stay.
{
  const base = 'centralsomalilandbank';
  const bank = (n: number) => 'Bank'.repeat(n);
  const keys = [
    `${base}${bank(17)}Account`,
    `${base}${bank(17)}Acct`,
    `${base}${bank(15)}DjiboutiAccount`,
    `${base}${bank(15)}DjiboutiAcct`,
    `${base}${bank(15)}SomalilandAccount`,
    `${base}${bank(15)}SomalilandAcct`,
    `${base}${bank(15)}CentralAccount`,
    `${base}${bank(15)}CentralAcct`,
    `${base}${'_bank'.repeat(17)}_account`,
    `${base}${'-bank'.repeat(15)}-djibouti-account`,
    `${base}${'_bank'.repeat(15)}_central_account`,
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
  for (const k of [`${base}${bank(16)}Account`,
    `${base}${bank(14)}DjiboutiAccount`,
    `${base}${bank(14)}CentralAccount`])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance direktorin-/
//    schulrektor-kassenkartennummer compound spaced/
//    joined/hyphenated, ...karte(n) nummer spaced/
//    hyphenated, ...nummern plural and bare labels
//    leaked whole (schulleiter-/direktor- held);
//    bare arket/weekday .com (+.com.tr) leaked
//    scheme-less, www and https too (zarahome held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const stem of ['direktorin', 'schulrektor']) {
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
    redactLinks('kühlschrank schulleiterkassenkartennummer: 1234')));
  assert.ok(!/1234/.test(
    redactLinks('kühlschrank direktorkassenkartennummer: 1234')));
  const hostNames = ['arket', 'weekday'];
  const hosts: string[] = [];
  for (const n of hostNames)
    hosts.push(`${n}.com/abdo`, `www.${n}.com/abdo`,
      `https://${n}.com/abdo`, `${n}.com.tr/abdo`);
  hosts.push('zarahome.com/abdo');
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo')
      && hostNames.every((n) => !redactLinks(h).includes(n))
      && !redactLinks(h).includes('zarahome'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
  assert.equal(redactLinks('arkete.com/abdo'), 'arkete.com/abdo');
  assert.equal(redactLinks('weekdayy.com/abdo'), 'weekdayy.com/abdo');
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope
//    مائة وعشرة يوما, مائة وعشرة يوم, مائة وعشرة,
//    one hundred ten days, hundertzehn Tage
//    undefined (مائة وتسعة يوما / one hundred nine
//    days / hundertneun Tage held).
{
  const full = ['مائة وعشرة يوما', 'مائة وعشرة يوماً',
    'مئة وعشرة يوما', 'مائة وعشرة يوم', 'مائة وعشرة',
    'one hundred ten days', 'one-hundred-ten days',
    'hundertzehn tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('مائة وتسعة يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('one hundred nine days'), 'full_day');
  assert.equal(normalizeAbsenceScope('hundertneun tage'), 'full_day');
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
//    المرافق المائية/الكهربائية (والمائية الكهربائية)
//    never matched (مصاريف المرافق الزراعية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    cases.push(`${p} المرافق المائية`,
      `${p} المرافق الكهربائية`,
      `${p} المرافق المائية الكهربائية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المرافق الزراعية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المرافق الزراعية البيئية'));
}

// 6) CSV: Tangut components U+189DB-189F3 hid a leading
//    formula starter; ICS: Cn gaps U+100FB-100FF
//    survived as blank spoofing (assigned neighbours
//    U+100FA/U+10100 stay, U+1007F stripped).
{
  for (let cp = 0x189DB; cp <= 0x189F3; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  const prev = String.fromCodePoint(0x189DA);
  assert.equal(escapeCsvCell(`${prev}=cmd`), `'${prev}=cmd`);
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (let cp = 0x100FB; cp <= 0x100FF; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), 'ab', cp.toString(16));
  }
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0x1007F)}b`), 'ab');
  for (const cp of [0x100FA, 0x10100]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ripe/half shea nut(s) and
//    ripe/half mongongo nut(s) typed plain read as
//    wrong password (ripe/half areca nut probe
//    already held — neighbour; plain shea nut /
//    mongongo nut held).
{
  const words: Array<[string, string]> = [];
  for (const typed of ['ripe shea nut', 'half shea nut',
    'ripe shea nuts', 'half shea nuts'])
    words.push(['shea nut', typed]);
  for (const typed of ['ripe mongongo nut', 'half mongongo nut',
    'ripe mongongo nuts', 'half mongongo nuts'])
    words.push(['mongongo nut', typed]);
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['shea nut', 'shea nut'],
    ['mongongo nut', 'mongongo nut'],
    ['areca nut', 'ripe areca nut'],
    ['palm nut', 'half palm nuts']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup dates: day-parts
//    حلول/وقت/في حلول أغسق/أدعس/أكمه/أدجن,
//    في/عند/وقت أغسق/أدعس/أكمه/أدجن
//    fell back to "now" (PM-ish; الأغسق/الأدعس/
//    الأكمه/الأدجن forms, عند/مع حلول forms, bare
//    forms and حلول أغتم/أغتم probe held — أدجن was
//    partial-pattern: الأدجن/عند+مع حلول أدجن/bare
//    أدجن held, حلول أدجن kin fell back).
//    Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const bare of ['أغسق', 'الأغسق', 'أدعس', 'الأدعس',
    'أكمه', 'الأكمه', 'أدجن', 'الأدجن'])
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
  for (const s of ['حلول أغتم', 'أغتم',
    'حلول أحوم', 'أحوم'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول أغسق', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 أدعس', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round160Settings20261221: all checks passed');
