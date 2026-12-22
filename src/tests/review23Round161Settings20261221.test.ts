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

/** Review23 ROUND161 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round161Settings20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: iaijutsuka/battojutsuka(s)
//    permanently deleted/removed/erased/wiped
//    restored live (taijutsuka held); ur/إجازة
//    repeats pattern-held (ur×34/×54 archived), so
//    swapped fresh kin: extended-term/extended term
//    paten/tauf+ur+onkel/tante leave, إجازة زوج بنت/
//    زوجة ابن العم/العمة/الخال/الخالة طويلة restored
//    active. Mirrored hod for deleted.
{
  const deleted: string[] = [];
  for (const n of ['iaijutsuka', 'iaijutsukas',
    'battojutsuka', 'battojutsukas'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const leave: string[] = [];
  for (const k of ['patenuronkel', 'patenurtante',
    'taufuronkel', 'taufurtante'])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  for (const g of ['زوج بنت', 'زوجة ابن'])
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['taijutsuka permanently deleted',
    'taijutsukas permanently wiped',
    `extended-term paten${'ur'.repeat(34)}grosseltern leave`,
    `إجازة زوج ${Array(54).fill('حفيدة').join(' ')} العم طويلة`])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'iaijutsuka permanently deleted' },
      { id: 's2', name: 'B', status: 'battojutsukas permanently wiped' },
      { id: 's3', name: 'C', status: 'extended-term patenuronkel leave' },
      { id: 's4', name: 'D', status: 'إجازة زوجة ابن الخالة طويلة' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: centralsomalilandbank deeper kin
//    *Bank×18Account/*Bank×16DjiboutiAccount/
//    *Bank×16SomalilandAccount/*Bank×16CentralAccount
//    (and Acct/separator spellings) survived
//    (*Bank×17Account + *Bank×15DjiboutiAccount held).
//    Plain/*Name stay.
{
  const base = 'centralsomalilandbank';
  const bank = (n: number) => 'Bank'.repeat(n);
  const keys = [
    `${base}${bank(18)}Account`,
    `${base}${bank(18)}Acct`,
    `${base}${bank(16)}DjiboutiAccount`,
    `${base}${bank(16)}DjiboutiAcct`,
    `${base}${bank(16)}SomalilandAccount`,
    `${base}${bank(16)}SomalilandAcct`,
    `${base}${bank(16)}CentralAccount`,
    `${base}${bank(16)}CentralAcct`,
    `${base}${'_bank'.repeat(18)}_account`,
    `${base}${'-bank'.repeat(16)}-djibouti-account`,
    `${base}${'_bank'.repeat(16)}_central_account`,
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
  for (const k of [`${base}${bank(17)}Account`,
    `${base}${bank(15)}DjiboutiAccount`,
    `${base}${bank(15)}CentralAccount`])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance schulrektorin-/
//    studiendirektor-kassenkartennummer compound
//    spaced/joined/hyphenated, ...karte(n) nummer
//    spaced/hyphenated, ...nummern plural and bare
//    labels leaked whole (direktorin-/schulrektor-
//    held); bare monki/cos .com (+.com.tr) leaked
//    scheme-less, www and https too (arket/weekday
//    held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const stem of ['schulrektorin', 'studiendirektor']) {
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
    redactLinks('kühlschrank direktorinkassenkartennummer: 1234')));
  assert.ok(!/1234/.test(
    redactLinks('kühlschrank schulrektorkassenkartennummer: 1234')));
  const hostNames = ['monki', 'cos'];
  const hosts: string[] = [];
  for (const n of hostNames)
    hosts.push(`${n}.com/abdo`, `www.${n}.com/abdo`,
      `https://${n}.com/abdo`, `${n}.com.tr/abdo`);
  hosts.push('arket.com/abdo', 'weekday.com/abdo');
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo')
      && hostNames.every((n) => !redactLinks(h).includes(n))
      && !redactLinks(h).includes('arket')
      && !redactLinks(h).includes('weekday'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
  assert.equal(redactLinks('monkii.com/abdo'), 'monkii.com/abdo');
  assert.equal(redactLinks('coss.com/abdo'), 'coss.com/abdo');
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope
//    مائة وأحد عشر يوما, مائة وأحد عشر يوم,
//    مائة وأحد عشر, one hundred eleven days,
//    hundertelf Tage undefined (مائة وعشرة يوما /
//    one hundred ten days / hundertzehn Tage held).
{
  const full = ['مائة وأحد عشر يوما', 'مائة وأحد عشر يوماً',
    'مئة وأحد عشر يوما', 'مائة وأحد عشر يوم', 'مائة وأحد عشر',
    'one hundred eleven days', 'one-hundred-eleven days',
    'hundertelf tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('مائة وعشرة يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('one hundred ten days'), 'full_day');
  assert.equal(normalizeAbsenceScope('hundertzehn tage'), 'full_day');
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
//    المرافق الغازية/الحرارية (والغازية الحرارية)
//    never matched (مصاريف المرافق المائية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    cases.push(`${p} المرافق الغازية`,
      `${p} المرافق الحرارية`,
      `${p} المرافق الغازية الحرارية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المرافق المائية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المرافق المائية الكهربائية'));
}

// 6) CSV: Tangut components U+189F4-18A0C hid a
//    leading formula starter; ICS: Cn gaps after
//    U+100FF (Aegean U+10103-10106/U+10134-10136)
//    survived as blank spoofing (assigned neighbours
//    U+10102/U+10107/U+10133/U+10137 stay,
//    U+100FF stripped).
{
  for (let cp = 0x189F4; cp <= 0x18A0C; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  const prev = String.fromCodePoint(0x189F3);
  assert.equal(escapeCsvCell(`${prev}=cmd`), `'${prev}=cmd`);
  assert.equal(escapeCsvCell('plain'), 'plain');
  const icsCn: number[] = [];
  for (let cp = 0x10103; cp <= 0x10106; cp++) icsCn.push(cp);
  for (let cp = 0x10134; cp <= 0x10136; cp++) icsCn.push(cp);
  for (const cp of icsCn) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), 'ab', cp.toString(16));
  }
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0x100FF)}b`), 'ab');
  for (const cp of [0x10102, 0x10107, 0x10133, 0x10137]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ripe/half cola nut(s) and
//    ripe/half kukui nut(s) typed plain read as
//    wrong password (ripe/half shea nut probe
//    already held — neighbour; plain cola nut /
//    kukui nut held).
{
  const words: Array<[string, string]> = [];
  for (const typed of ['ripe cola nut', 'half cola nut',
    'ripe cola nuts', 'half cola nuts'])
    words.push(['cola nut', typed]);
  for (const typed of ['ripe kukui nut', 'half kukui nut',
    'ripe kukui nuts', 'half kukui nuts'])
    words.push(['kukui nut', typed]);
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['cola nut', 'cola nut'],
    ['kukui nut', 'kukui nut'],
    ['shea nut', 'ripe shea nut'],
    ['mongongo nut', 'half mongongo nuts']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup dates: day-parts
//    حلول/وقت/في حلول أدله/أغلس,
//    في/عند/وقت أدله/أغلس
//    fell back to "now" (PM-ish; الأدله/الأغلس
//    forms, عند/مع حلول forms, bare forms and
//    حلول أغسق/أغسق probe held).
//    Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const bare of ['أدله', 'الأدله', 'أغلس', 'الأغلس'])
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
  for (const s of ['حلول أغسق', 'أغسق',
    'حلول أدجن', 'أدجن'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول أدله', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 أغلس', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round161Settings20261221: all checks passed');
