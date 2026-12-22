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

/** Review23 ROUND162 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round162Settings20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: shurikenjutsuka/hojutsuka(s)
//    permanently deleted/removed/erased/wiped
//    restored live (iaijutsuka held); fresh leave kin
//    extended-term/extended term paten/tauf+ur+
//    grossonkel/grosstante leave, إجازة ابن بنت/
//    بنت ابن العم/العمة/الخال/الخالة طويلة restored
//    active (patenuronkel/زوج بنت held).
//    Mirrored hod for deleted.
{
  const deleted: string[] = [];
  for (const n of ['shurikenjutsuka', 'shurikenjutsukas',
    'hojutsuka', 'hojutsukas'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const leave: string[] = [];
  for (const k of ['patenurgrossonkel', 'patenurgrosstante',
    'taufurgrossonkel', 'taufurgrosstante'])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  for (const g of ['ابن بنت', 'بنت ابن'])
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['iaijutsuka permanently deleted',
    'battojutsukas permanently wiped',
    'extended-term patenuronkel leave',
    'إجازة زوج بنت العم طويلة'])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'shurikenjutsuka permanently deleted' },
      { id: 's2', name: 'B', status: 'hojutsukas permanently wiped' },
      { id: 's3', name: 'C', status: 'extended-term patenurgrossonkel leave' },
      { id: 's4', name: 'D', status: 'إجازة بنت ابن الخالة طويلة' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: *Bank repeat pattern-held
//    (centralsomalilandbank Bank×19Account stripped),
//    so swapped fresh key kin:
//    centralbankofsomaliland/bankofsomaliland
//    *Account/*Acct/*Number/*BankAccount/*BankAcct/
//    *Somaliland(Account/Acct)/*DjiboutiAccount/
//    *CentralAccount/*AcctNumber/*AcctNo and
//    separator spellings survived
//    (bankofdjibouti/centralbankofsomalia kin held).
//    Plain/*Name stay.
{
  const bases = ['centralbankofsomaliland', 'bankofsomaliland'];
  const keys: string[] = [];
  for (const b of bases)
    keys.push(`${b}Account`, `${b}Acct`, `${b}Number`,
      `${b}BankAccount`, `${b}BankAcct`,
      `${b}Somaliland`, `${b}SomalilandAccount`,
      `${b}SomalilandAcct`, `${b}DjiboutiAccount`,
      `${b}CentralAccount`, `${b}AcctNumber`, `${b}AcctNo`,
      `${b}_account`, `${b}-djibouti-account`,
      `${b}_central_account`);
  const obj: any = { name: 'keep', accountName: 'keep',
    sessionNumber: 'keep' };
  for (const b of bases) { obj[b] = 'keep'; obj[`${b}Name`] = 'keep'; }
  keys.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of keys)
    assert.ok(!(k in out), `${k} stripped`);
  for (const b of bases) {
    assert.equal(out[b], 'keep');
    assert.equal(out[`${b}Name`], 'keep');
  }
  assert.equal(out.accountName, 'keep');
  assert.equal(out.sessionNumber, 'keep');
  const heldBase = 'centralsomalilandbank';
  for (const k of [`${heldBase}${'Bank'.repeat(19)}Account`,
    `${heldBase}${'Bank'.repeat(17)}DjiboutiAccount`,
    'bankofdjiboutiAccount', 'centralbankofsomaliaAccount',
    'bankofsomaliaAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance studiendirektorin-/
//    schuldirektor-kassenkartennummer compound
//    spaced/joined/hyphenated, ...karte(n) nummer
//    spaced/hyphenated, ...nummern plural and bare
//    labels leaked whole (schulrektorin-/
//    studiendirektor- held); bare otherstories/
//    hmhome .com (+.com.tr) leaked scheme-less,
//    www and https too (monki/cos held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const stem of ['studiendirektorin', 'schuldirektor']) {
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
    redactLinks('kühlschrank schulrektorinkassenkartennummer: 1234')));
  assert.ok(!/1234/.test(
    redactLinks('kühlschrank studiendirektorkassenkartennummer: 1234')));
  const hostNames = ['otherstories', 'hmhome'];
  const hosts: string[] = [];
  for (const n of hostNames)
    hosts.push(`${n}.com/abdo`, `www.${n}.com/abdo`,
      `https://${n}.com/abdo`, `${n}.com.tr/abdo`);
  hosts.push('monki.com/abdo', 'cos.com/abdo');
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo')
      && hostNames.every((n) => !redactLinks(h).includes(n))
      && !redactLinks(h).includes('monki')
      && !redactLinks(h).includes('cos'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
  assert.equal(redactLinks('otherstoriess.com/abdo'),
    'otherstoriess.com/abdo');
  assert.equal(redactLinks('hmhomes.com/abdo'), 'hmhomes.com/abdo');
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope
//    مائة واثنا عشر يوما, مائة واثنا عشر يوم,
//    مائة واثنا عشر, one hundred twelve days,
//    hundertzwölf Tage undefined (مائة وأحد عشر يوما /
//    one hundred eleven days / hundertelf Tage held).
{
  const full = ['مائة واثنا عشر يوما', 'مائة واثنا عشر يوماً',
    'مئة واثنا عشر يوما', 'مائة واثنا عشر يوم', 'مائة واثنا عشر',
    'one hundred twelve days', 'one-hundred-twelve days',
    'hundertzwölf tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('مائة وأحد عشر يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('one hundred eleven days'), 'full_day');
  assert.equal(normalizeAbsenceScope('hundertelf tage'), 'full_day');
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
//    المرافق الشمسية/النووية (والشمسية النووية)
//    never matched (مصاريف المرافق الغازية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    cases.push(`${p} المرافق الشمسية`,
      `${p} المرافق النووية`,
      `${p} المرافق الشمسية النووية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المرافق الغازية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المرافق الغازية الحرارية'));
}

// 6) CSV: Tangut components U+18A0D-18A25 hid a
//    leading formula starter; ICS: Cn gaps
//    U+1018F/U+1019D-1019F survived as blank
//    spoofing (assigned neighbours U+1018E/U+10190/
//    U+1019C/U+101A0 stay, U+10134 stripped).
{
  for (let cp = 0x18A0D; cp <= 0x18A25; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  const prev = String.fromCodePoint(0x18A0C);
  assert.equal(escapeCsvCell(`${prev}=cmd`), `'${prev}=cmd`);
  assert.equal(escapeCsvCell('plain'), 'plain');
  const icsCn = [0x1018F, 0x1019D, 0x1019E, 0x1019F];
  for (const cp of icsCn) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), 'ab', cp.toString(16));
  }
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0x10134)}b`), 'ab');
  for (const cp of [0x1018E, 0x10190, 0x1019C, 0x101A0]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ripe/half marula nut(s) and
//    ripe/half baobab nut(s) typed plain read as
//    wrong password (ripe/half cola nut probe
//    already held — neighbour; plain marula nut /
//    baobab nut held).
{
  const words: Array<[string, string]> = [];
  for (const typed of ['ripe marula nut', 'half marula nut',
    'ripe marula nuts', 'half marula nuts'])
    words.push(['marula nut', typed]);
  for (const typed of ['ripe baobab nut', 'half baobab nut',
    'ripe baobab nuts', 'half baobab nuts'])
    words.push(['baobab nut', typed]);
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['marula nut', 'marula nut'],
    ['baobab nut', 'baobab nut'],
    ['cola nut', 'ripe cola nut'],
    ['kukui nut', 'half kukui nuts']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup dates: day-parts
//    حلول/وقت/في حلول أحمس/أسحف/أدبس/أغدر,
//    في/عند/وقت أحمس/أسحف/أدبس/أغدر
//    fell back to "now" (PM-ish; الأحمس/الأسحف
//    forms fell back too, الأدبس/الأغدر forms,
//    عند/مع حلول الأدبس/الأغدر and حلول أدله/أدله
//    probe held — أدبس/أغدر partial-pattern).
//    Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const bare of ['أحمس', 'الأحمس', 'أسحف', 'الأسحف',
    'أدبس', 'الأدبس', 'أغدر', 'الأغدر'])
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
  for (const s of ['حلول أدله', 'أدله',
    'حلول أغلس', 'أغلس'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول أحمس', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 أدبس', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round162Settings20261221: all checks passed');
