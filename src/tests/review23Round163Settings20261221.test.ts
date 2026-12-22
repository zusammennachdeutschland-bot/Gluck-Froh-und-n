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

/** Review23 ROUND163 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round163Settings20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: kyujutsuka/jojutsuka(s)
//    permanently deleted/removed/erased/wiped
//    restored live (jujutsuka/hojutsuka held); fresh
//    leave kin extended-term/extended term
//    paten/tauf+ur+grosscousin/grosscousine leave,
//    إجازة زوج ابن العم/العمة/الخال/الخالة طويلة
//    restored active (زوج بنت/زوجة ابن held).
//    Mirrored hod for deleted.
{
  const deleted: string[] = [];
  for (const n of ['kyujutsuka', 'kyujutsukas',
    'jojutsuka', 'jojutsukas'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const leave: string[] = [];
  for (const k of ['patenurgrosscousin', 'patenurgrosscousine',
    'taufurgrosscousin', 'taufurgrosscousine'])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
    leave.push(`إجازة زوج ابن ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['jujutsuka permanently deleted',
    'hojutsukas permanently wiped',
    'extended-term patenurgrossonkel leave',
    'إجازة زوج بنت العم طويلة',
    'إجازة زوجة ابن العم طويلة'])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'kyujutsuka permanently deleted' },
      { id: 's2', name: 'B', status: 'jojutsukas permanently wiped' },
      { id: 's3', name: 'C', status: 'extended-term patenurgrosscousin leave' },
      { id: 's4', name: 'D', status: 'إجازة زوج ابن الخالة طويلة' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: centralbankofdjibouti
//    *Account/*Acct/*Number/*BankAccount/*BankAcct/
//    *Djibouti(Account/Acct)/*SomalilandAccount/
//    *CentralAccount/*AcctNumber/*AcctNo and
//    separator spellings survived
//    (bankofdjibouti/centralbankofsomaliland kin
//    held). Plain/*Name stay.
{
  const base = 'centralbankofdjibouti';
  const keys = [`${base}Account`, `${base}Acct`, `${base}Number`,
    `${base}BankAccount`, `${base}BankAcct`,
    `${base}Djibouti`, `${base}DjiboutiAccount`,
    `${base}DjiboutiAcct`, `${base}SomalilandAccount`,
    `${base}CentralAccount`, `${base}AcctNumber`, `${base}AcctNo`,
    `${base}_account`, `${base}-djibouti-account`,
    `${base}_central_account`];
  const obj: any = { name: 'keep', accountName: 'keep',
    sessionNumber: 'keep' };
  obj[base] = 'keep'; obj[`${base}Name`] = 'keep';
  keys.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of keys)
    assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out[base], 'keep');
  assert.equal(out[`${base}Name`], 'keep');
  assert.equal(out.accountName, 'keep');
  assert.equal(out.sessionNumber, 'keep');
  for (const k of ['bankofdjiboutiAccount',
    'centralbankofsomalilandAccount',
    'bankofsomalilandAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance schuldirektorin-/
//    oberstudiendirektor-kassenkartennummer compound
//    spaced/joined/hyphenated, ...karte(n) nummer
//    spaced/hyphenated, ...nummern plural and bare
//    labels leaked whole (studiendirektorin-/
//    schuldirektor- held); bare afound .com
//    (+.com.tr) and hm.com.tr leaked scheme-less,
//    www and https too (hm.com/otherstories held).
//    Descriptive forms stay.
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const stem of ['schuldirektorin', 'oberstudiendirektor']) {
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
    redactLinks('kühlschrank studiendirektorinkassenkartennummer: 1234')));
  assert.ok(!/1234/.test(
    redactLinks('kühlschrank schuldirektorkassenkartennummer: 1234')));
  const hosts = ['afound.com/abdo', 'www.afound.com/abdo',
    'https://afound.com/abdo', 'afound.com.tr/abdo',
    'hm.com.tr/abdo', 'www.hm.com.tr/abdo',
    'https://hm.com.tr/abdo',
    'hm.com/abdo', 'otherstories.com/abdo', 'hmhome.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo')
      && !redactLinks(h).includes('afound')
      && !redactLinks(h).includes('hm')
      && !redactLinks(h).includes('otherstories'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
  assert.equal(redactLinks('afounds.com/abdo'), 'afounds.com/abdo');
  assert.equal(redactLinks('hms.com/abdo'), 'hms.com/abdo');
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope
//    مائة وثلاثة عشر يوما, مائة وثلاثة عشر يوم,
//    مائة وثلاثة عشر, one hundred thirteen days,
//    hundertdreizehn Tage undefined
//    (مائة واثنا عشر يوما / one hundred twelve days /
//    hundertzwölf Tage held).
{
  const full = ['مائة وثلاثة عشر يوما', 'مائة وثلاثة عشر يوماً',
    'مئة وثلاثة عشر يوما', 'مائة وثلاثة عشر يوم', 'مائة وثلاثة عشر',
    'one hundred thirteen days', 'one-hundred-thirteen days',
    'hundertdreizehn tage', 'hundertunddreizehn tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('مائة واثنا عشر يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('one hundred twelve days'), 'full_day');
  assert.equal(normalizeAbsenceScope('hundertzwölf tage'), 'full_day');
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
//    المرافق الريحية/الهوائية (والريحية الهوائية)
//    never matched (مصاريف المرافق الشمسية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    cases.push(`${p} المرافق الريحية`,
      `${p} المرافق الهوائية`,
      `${p} المرافق الريحية الهوائية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المرافق الشمسية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المرافق الشمسية النووية'));
}

// 6) CSV: Tangut components U+18A26-18A3E hid a
//    leading formula starter; ICS: Cn gap
//    U+101A1-101CF survived as blank spoofing
//    (assigned neighbours U+101A0/U+101D0 stay,
//    U+1019F stripped).
{
  for (let cp = 0x18A26; cp <= 0x18A3E; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  const prev = String.fromCodePoint(0x18A25);
  assert.equal(escapeCsvCell(`${prev}=cmd`), `'${prev}=cmd`);
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (let cp = 0x101A1; cp <= 0x101CF; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), 'ab', cp.toString(16));
  }
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0x1019F)}b`), 'ab');
  for (const cp of [0x101A0, 0x101D0]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ripe/half hazel nut(s) and
//    ripe/half sweet chestnut(s) typed plain read as
//    wrong password (ripe/half marula nut probe
//    already held — neighbour; plain hazel nut /
//    sweet chestnut held).
{
  const words: Array<[string, string]> = [];
  for (const typed of ['ripe hazel nut', 'half hazel nut',
    'ripe hazel nuts', 'half hazel nuts'])
    words.push(['hazel nut', typed]);
  for (const typed of ['ripe sweet chestnut', 'half sweet chestnut',
    'ripe sweet chestnuts', 'half sweet chestnuts'])
    words.push(['sweet chestnut', typed]);
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['hazel nut', 'hazel nut'],
    ['sweet chestnut', 'sweet chestnut'],
    ['marula nut', 'ripe marula nut'],
    ['baobab nut', 'half baobab nuts']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup dates: day-parts
//    حلول/وقت/في حلول أغين/الأغين/أكحب/الأكحب,
//    في/عند/وقت أغين/الأغين/أكحب/الأكحب and bare
//    forms fell back to "now" (PM-ish; حلول أحمس/
//    أدهم probe held). Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const bare of ['أغين', 'الأغين', 'أكحب', 'الأكحب'])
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
  for (const s of ['حلول أحمس', 'أحمس',
    'حلول أدهم', 'أدهم'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول أغين', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 أكحب', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round163Settings20261221: all checks passed');
