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

/** Review23 ROUND158 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round158Settings20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: sojutsuka/sojutsukas
//    permanently deleted/removed/erased/wiped
//    restored live (kenjutsuka probe already held —
//    neighbour); extended-term/extended term
//    paten+ur×31+grosseltern / tauf+ur×31+
//    grosseltern leave, إجازة زوج حفيدة×51/
//    زوجة حفيد×51 العم/العمة/الخال/الخالة طويلة
//    restored active (30x ur / ×50 held). Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['sojutsuka', 'sojutsukas'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const paten31 = `paten${'ur'.repeat(31)}grosseltern`;
  const tauf31 = `tauf${'ur'.repeat(31)}grosseltern`;
  const leave: string[] = [];
  for (const k of [paten31, tauf31])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  const g51 = [
    `زوج ${Array(51).fill('حفيدة').join(' ')}`,
    `زوجة ${Array(51).fill('حفيد').join(' ')}`,
  ];
  for (const g of g51)
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['kenjutsuka permanently deleted',
    'bojutsukas permanently wiped',
    `extended-term paten${'ur'.repeat(30)}grosseltern leave`,
    `إجازة زوج ${Array(50).fill('حفيدة').join(' ')} العم طويلة`])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'sojutsuka permanently deleted' },
      { id: 's2', name: 'B', status: 'sojutsukas permanently wiped' },
      { id: 's3', name: 'C', status: `extended-term ${paten31} leave` },
      { id: 's4', name: 'D', status: `إجازة ${g51[1]} الخالة طويلة` },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: centralsomalilandbank deeper kin
//    *Bank×15Account/*Bank×13DjiboutiAccount/
//    *Bank×13SomalilandAccount/*Bank×13CentralAccount
//    (and Acct/separator spellings) survived
//    (*Bank×14Account + *Bank×12DjiboutiAccount held).
//    Plain/*Name stay.
{
  const base = 'centralsomalilandbank';
  const bank = (n: number) => 'Bank'.repeat(n);
  const keys = [
    `${base}${bank(15)}Account`,
    `${base}${bank(15)}Acct`,
    `${base}${bank(13)}DjiboutiAccount`,
    `${base}${bank(13)}DjiboutiAcct`,
    `${base}${bank(13)}SomalilandAccount`,
    `${base}${bank(13)}SomalilandAcct`,
    `${base}${bank(13)}CentralAccount`,
    `${base}${bank(13)}CentralAcct`,
    `${base}${'_bank'.repeat(15)}_account`,
    `${base}${'-bank'.repeat(13)}-djibouti-account`,
    `${base}${'_bank'.repeat(13)}_central_account`,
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
  for (const k of [`${base}${bank(14)}Account`,
    `${base}${bank(12)}DjiboutiAccount`,
    `${base}${bank(12)}CentralAccount`])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance oberrektorin-/
//    schulleiterin-kassenkartennummer compound spaced/
//    joined/hyphenated, ...karte(n) nummer spaced/
//    hyphenated, ...nummern plural and bare labels
//    leaked whole (rektorin-/prorektorin- held); bare
//    uterque .com (+.com.tr) leaked
//    scheme-less, www and https too (lefties held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const stem of ['oberrektorin', 'schulleiterin']) {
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
    redactLinks('kühlschrank rektorinkassenkartennummer: 1234')));
  assert.ok(!/1234/.test(
    redactLinks('kühlschrank prorektorinkassenkartennummer: 1234')));
  const hostNames = ['uterque'];
  const hosts: string[] = [];
  for (const n of hostNames)
    hosts.push(`${n}.com/abdo`, `www.${n}.com/abdo`,
      `https://${n}.com/abdo`, `${n}.com.tr/abdo`);
  hosts.push('lefties.com/abdo');
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo')
      && hostNames.every((n) => !redactLinks(h).includes(n))
      && !redactLinks(h).includes('lefties'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
  assert.equal(redactLinks('uterquee.com/abdo'),
    'uterquee.com/abdo');
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope
//    مائة وثمانية يوما, مائة وثمانية يوم, مائة وثمانية,
//    one hundred eight days, hundertacht Tage
//    undefined (مائة وسبعة يوما / one hundred seven
//    days / hundertsieben Tage held).
{
  const full = ['مائة وثمانية يوما', 'مائة وثمانية يوماً',
    'مئة وثمانية يوما', 'مائة وثمانية يوم', 'مائة وثمانية',
    'one hundred eight days', 'one-hundred-eight days',
    'hundertacht tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('مائة وسبعة يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('one hundred seven days'), 'full_day');
  assert.equal(normalizeAbsenceScope('hundertsieben tage'), 'full_day');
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
//    المرافق الصناعية/التجارية (والصناعية التجارية)
//    never matched (مصاريف المرافق العلمية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    cases.push(`${p} المرافق الصناعية`,
      `${p} المرافق التجارية`,
      `${p} المرافق الصناعية التجارية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المرافق العلمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المرافق العلمية البحثية'));
}

// 6) CSV: Tangut components U+189A9-189C1 hid a leading
//    formula starter; ICS: next Cn gaps after U+FFEF
//    U+FFF0-FFF8/U+FFFE/U+FFFF survived as blank
//    spoofing (already held — probe; assigned
//    neighbour U+FFEE stays, U+FFEF stripped).
{
  for (let cp = 0x189A9; cp <= 0x189C1; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  const prev = String.fromCodePoint(0x189A8);
  assert.equal(escapeCsvCell(`${prev}=cmd`), `'${prev}=cmd`);
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0xFFF0, 0xFFF1, 0xFFF2, 0xFFF3,
    0xFFF4, 0xFFF5, 0xFFF6, 0xFFF7, 0xFFF8,
    0xFFFE, 0xFFFF]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), 'ab', cp.toString(16));
  }
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0xFFEF)}b`), 'ab');
  for (const cp of [0xFFEE]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ripe/half wingnut(s) and
//    ripe/half earthnut(s) typed plain read as
//    wrong password (ripe/half chinkapin probe
//    already held — neighbour; plain wingnut /
//    earthnut held).
{
  const words: Array<[string, string]> = [];
  for (const typed of ['ripe wingnut', 'half wingnut',
    'ripe wingnuts', 'half wingnuts'])
    words.push(['wingnut', typed]);
  for (const typed of ['ripe earthnut', 'half earthnut',
    'ripe earthnuts', 'half earthnuts'])
    words.push(['earthnut', typed]);
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['wingnut', 'wingnut'],
    ['earthnut', 'earthnut'],
    ['chinkapin', 'ripe chinkapin'],
    ['pignut', 'half pignuts']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup dates: day-parts
//    حلول/وقت/في حلول أجون/أكلف/أدلم,
//    في/عند/وقت أجون/أكلف/أدلم
//    fell back to "now" (PM-ish; الأجون/الأكلف/
//    الأدلم forms, عند/مع حلول forms, bare forms
//    and حلول أغبس/أغبس probe held).
//    Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const bare of ['أجون', 'الأجون', 'أكلف', 'الأكلف',
    'أدلم', 'الأدلم'])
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
  for (const s of ['حلول أغبس', 'أغبس',
    'حلول أفحم', 'أفحم'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول أجون', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 أكلف', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round158Settings20261221: all checks passed');
