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

/** Review23 ROUND159 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round159Settings20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: ninjutsuka/ninjutsukas
//    permanently deleted/removed/erased/wiped
//    restored live (sojutsuka probe already held —
//    neighbour); extended-term/extended term
//    paten+ur×32+grosseltern / tauf+ur×32+
//    grosseltern leave, إجازة زوج حفيدة×52/
//    زوجة حفيد×52 العم/العمة/الخال/الخالة طويلة
//    restored active (31x ur / ×51 held). Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['ninjutsuka', 'ninjutsukas'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const paten32 = `paten${'ur'.repeat(32)}grosseltern`;
  const tauf32 = `tauf${'ur'.repeat(32)}grosseltern`;
  const leave: string[] = [];
  for (const k of [paten32, tauf32])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  const g52 = [
    `زوج ${Array(52).fill('حفيدة').join(' ')}`,
    `زوجة ${Array(52).fill('حفيد').join(' ')}`,
  ];
  for (const g of g52)
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['sojutsuka permanently deleted',
    'sojutsukas permanently wiped',
    `extended-term paten${'ur'.repeat(31)}grosseltern leave`,
    `إجازة زوج ${Array(51).fill('حفيدة').join(' ')} العم طويلة`])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'ninjutsuka permanently deleted' },
      { id: 's2', name: 'B', status: 'ninjutsukas permanently wiped' },
      { id: 's3', name: 'C', status: `extended-term ${paten32} leave` },
      { id: 's4', name: 'D', status: `إجازة ${g52[1]} الخالة طويلة` },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: centralsomalilandbank deeper kin
//    *Bank×16Account/*Bank×14DjiboutiAccount/
//    *Bank×14SomalilandAccount/*Bank×14CentralAccount
//    (and Acct/separator spellings) survived
//    (*Bank×15Account + *Bank×13DjiboutiAccount held).
//    Plain/*Name stay.
{
  const base = 'centralsomalilandbank';
  const bank = (n: number) => 'Bank'.repeat(n);
  const keys = [
    `${base}${bank(16)}Account`,
    `${base}${bank(16)}Acct`,
    `${base}${bank(14)}DjiboutiAccount`,
    `${base}${bank(14)}DjiboutiAcct`,
    `${base}${bank(14)}SomalilandAccount`,
    `${base}${bank(14)}SomalilandAcct`,
    `${base}${bank(14)}CentralAccount`,
    `${base}${bank(14)}CentralAcct`,
    `${base}${'_bank'.repeat(16)}_account`,
    `${base}${'-bank'.repeat(14)}-djibouti-account`,
    `${base}${'_bank'.repeat(14)}_central_account`,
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
  for (const k of [`${base}${bank(15)}Account`,
    `${base}${bank(13)}DjiboutiAccount`,
    `${base}${bank(13)}CentralAccount`])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance schulleiter-/
//    direktor-kassenkartennummer compound spaced/
//    joined/hyphenated, ...karte(n) nummer spaced/
//    hyphenated, ...nummern plural and bare labels
//    leaked whole (oberrektorin-/schulleiterin- held);
//    bare zarahome .com (+.com.tr) leaked
//    scheme-less, www and https too (uterque held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const stem of ['schulleiter', 'direktor']) {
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
    redactLinks('kühlschrank oberrektorinkassenkartennummer: 1234')));
  assert.ok(!/1234/.test(
    redactLinks('kühlschrank schulleiterinkassenkartennummer: 1234')));
  const hostNames = ['zarahome'];
  const hosts: string[] = [];
  for (const n of hostNames)
    hosts.push(`${n}.com/abdo`, `www.${n}.com/abdo`,
      `https://${n}.com/abdo`, `${n}.com.tr/abdo`);
  hosts.push('uterque.com/abdo');
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo')
      && hostNames.every((n) => !redactLinks(h).includes(n))
      && !redactLinks(h).includes('uterque'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
  assert.equal(redactLinks('zarahomee.com/abdo'),
    'zarahomee.com/abdo');
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope
//    مائة وتسعة يوما, مائة وتسعة يوم, مائة وتسعة,
//    one hundred nine days, hundertneun Tage
//    undefined (مائة وثمانية يوما / one hundred eight
//    days / hundertacht Tage held).
{
  const full = ['مائة وتسعة يوما', 'مائة وتسعة يوماً',
    'مئة وتسعة يوما', 'مائة وتسعة يوم', 'مائة وتسعة',
    'one hundred nine days', 'one-hundred-nine days',
    'hundertneun tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('مائة وثمانية يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('one hundred eight days'), 'full_day');
  assert.equal(normalizeAbsenceScope('hundertacht tage'), 'full_day');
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
//    المرافق الزراعية/البيئية (والزراعية البيئية)
//    never matched (مصاريف المرافق الصناعية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    cases.push(`${p} المرافق الزراعية`,
      `${p} المرافق البيئية`,
      `${p} المرافق الزراعية البيئية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المرافق الصناعية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المرافق الصناعية التجارية'));
}

// 6) CSV: Tangut components U+189C2-189DA hid a leading
//    formula starter; ICS: next Cn gaps after U+FFFF
//    (Linear B U+1000C/U+10027/U+1003B/U+1003E/
//    U+1004E-1004F/U+1005E-1007F) survived as blank
//    spoofing (assigned neighbours U+10000/U+1000D/
//    U+10080 stay, U+FFFF stripped).
{
  for (let cp = 0x189C2; cp <= 0x189DA; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  const prev = String.fromCodePoint(0x189C1);
  assert.equal(escapeCsvCell(`${prev}=cmd`), `'${prev}=cmd`);
  assert.equal(escapeCsvCell('plain'), 'plain');
  const icsCn: number[] = [0x1000C, 0x10027, 0x1003B, 0x1003E,
    0x1004E, 0x1004F];
  for (let cp = 0x1005E; cp <= 0x1007F; cp++) icsCn.push(cp);
  for (const cp of icsCn) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), 'ab', cp.toString(16));
  }
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0xFFFF)}b`), 'ab');
  for (const cp of [0x10000, 0x1000D, 0x10080]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ripe/half areca nut(s) and
//    ripe/half palm nut(s) typed plain read as
//    wrong password (ripe/half wingnut probe
//    already held — neighbour; plain areca nut /
//    palm nut held).
{
  const words: Array<[string, string]> = [];
  for (const typed of ['ripe areca nut', 'half areca nut',
    'ripe areca nuts', 'half areca nuts'])
    words.push(['areca nut', typed]);
  for (const typed of ['ripe palm nut', 'half palm nut',
    'ripe palm nuts', 'half palm nuts'])
    words.push(['palm nut', typed]);
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['areca nut', 'areca nut'],
    ['palm nut', 'palm nut'],
    ['wingnut', 'ripe wingnut'],
    ['earthnut', 'half earthnuts']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup dates: day-parts
//    حلول/وقت/في حلول أغتم/أحوم/أسدف,
//    في/عند/وقت أغتم/أحوم/أسدف
//    fell back to "now" (PM-ish; الأغتم/الأحوم/
//    الأسدف forms, عند/مع حلول forms, bare forms
//    and حلول أجون/أجون probe held).
//    Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const bare of ['أغتم', 'الأغتم', 'أحوم', 'الأحوم',
    'أسدف', 'الأسدف'])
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
  for (const s of ['حلول أجون', 'أجون',
    'حلول أكلف', 'أكلف'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول أغتم', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 أحوم', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round159Settings20261221: all checks passed');
