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

/** Review23 ROUND164 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round164Settings20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: aikijutsuka/kusarigamajutsuka(s)
//    permanently deleted/removed/erased/wiped restored
//    live (kyujutsuka/jojutsuka held); fresh leave kin
//    extended-term/extended term paten/tauf+grosscousin/
//    grosscousine (no ur) leave, إجازة زوجة بنت
//    العم/العمة/الخال/الخالة طويلة restored active
//    (patenurgrosscousin/زوج ابن held).
//    Mirrored hod for deleted.
{
  const deleted: string[] = [];
  for (const n of ['aikijutsuka', 'aikijutsukas',
    'kusarigamajutsuka', 'kusarigamajutsukas'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const leave: string[] = [];
  for (const k of ['patengrosscousin', 'patengrosscousine',
    'taufgrosscousin', 'taufgrosscousine'])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
    leave.push(`إجازة زوجة بنت ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['kyujutsuka permanently deleted',
    'jojutsukas permanently wiped',
    'extended-term patenurgrosscousin leave',
    'إجازة زوج ابن العم طويلة',
    'إجازة زوجة ابن العم طويلة'])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'aikijutsuka permanently deleted' },
      { id: 's2', name: 'B', status: 'kusarigamajutsukas permanently wiped' },
      { id: 's3', name: 'C', status: 'extended-term patengrosscousin leave' },
      { id: 's4', name: 'D', status: 'إجازة زوجة بنت الخالة طويلة' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: next central-bank base
//    centralbankofethiopia *Account/*Acct/*Number/
//    *BankAccount/*BankAcct/*Ethiopia(Account/Acct)/
//    *AbyssiniaAccount/*DjiboutiAccount/
//    *SomalilandAccount/*CentralAccount/*AcctNumber/
//    *AcctNo and separator spellings survived
//    (centralbankofdjibouti/commercialbankofethiopia
//    kin held). Plain/*Name stay.
{
  const base = 'centralbankofethiopia';
  const keys = [`${base}Account`, `${base}Acct`, `${base}Number`,
    `${base}BankAccount`, `${base}BankAcct`,
    `${base}Ethiopia`, `${base}EthiopiaAccount`,
    `${base}EthiopiaAcct`, `${base}AbyssiniaAccount`,
    `${base}DjiboutiAccount`, `${base}SomalilandAccount`,
    `${base}CentralAccount`, `${base}AcctNumber`, `${base}AcctNo`,
    `${base}_account`, `${base}-ethiopia-account`,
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
  for (const k of ['centralbankofdjiboutiAccount',
    'commercialbankofethiopiaAccount',
    'bankofabyssiniaAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance
//    oberstudiendirektorin-kassenkartennummer compound
//    spaced/joined/hyphenated, ...karte(n) nummer
//    spaced/hyphenated, ...nummern plural and bare
//    labels leaked whole (schuldirektorin-/
//    oberstudiendirektor- held); bare sellpy/
//    singularsociety .com (+.com.tr) leaked
//    scheme-less, www and https too (afound/hm held).
//    Descriptive forms stay.
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  const stem = 'oberstudiendirektorin';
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
  assert.ok(!/1234/.test(
    redactLinks('kühlschrank schuldirektorinkassenkartennummer: 1234')));
  assert.ok(!/1234/.test(
    redactLinks('kühlschrank oberstudiendirektorkassenkartennummer: 1234')));
  const hostNames = ['sellpy', 'singularsociety'];
  const hosts: string[] = [];
  for (const n of hostNames)
    hosts.push(`${n}.com/abdo`, `www.${n}.com/abdo`,
      `https://${n}.com/abdo`, `${n}.com.tr/abdo`);
  hosts.push('afound.com/abdo', 'hm.com.tr/abdo');
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo')
      && hostNames.every((n) => !redactLinks(h).includes(n))
      && !redactLinks(h).includes('afound')
      && !redactLinks(h).includes('hm'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
  assert.equal(redactLinks('sellpys.com/abdo'), 'sellpys.com/abdo');
  assert.equal(redactLinks('singularsocietys.com/abdo'),
    'singularsocietys.com/abdo');
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope
//    مائة وأربعة عشر يوما, مائة وأربعة عشر يوم,
//    مائة وأربعة عشر, one hundred fourteen days,
//    hundertvierzehn Tage undefined
//    (مائة وثلاثة عشر يوما / one hundred thirteen days /
//    hundertdreizehn Tage held).
{
  const full = ['مائة وأربعة عشر يوما', 'مائة وأربعة عشر يوماً',
    'مئة وأربعة عشر يوما', 'مائة وأربعة عشر يوم', 'مائة وأربعة عشر',
    'one hundred fourteen days', 'one-hundred-fourteen days',
    'hundertvierzehn tage', 'hundertundvierzehn tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('مائة وثلاثة عشر يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('one hundred thirteen days'), 'full_day');
  assert.equal(normalizeAbsenceScope('hundertdreizehn tage'), 'full_day');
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
//    المرافق الهيدروليكية/الجيوحرارية
//    (والهيدروليكية الجيوحرارية) never matched
//    (مصاريف المرافق الريحية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    cases.push(`${p} المرافق الهيدروليكية`,
      `${p} المرافق الجيوحرارية`,
      `${p} المرافق الهيدروليكية الجيوحرارية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المرافق الريحية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المرافق الريحية الهوائية'));
}

// 6) CSV: Tangut components U+18A3F-18A57 hid a
//    leading formula starter; ICS: Cn gap after
//    Phaistos U+101FE-1027F survived as blank
//    spoofing (assigned neighbours U+101FD/U+10280
//    stay, U+101CF stripped).
{
  for (let cp = 0x18A3F; cp <= 0x18A57; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  const prev = String.fromCodePoint(0x18A3E);
  assert.equal(escapeCsvCell(`${prev}=cmd`), `'${prev}=cmd`);
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (let cp = 0x101FE; cp <= 0x1027F; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), 'ab', cp.toString(16));
  }
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0x101CF)}b`), 'ab');
  for (const cp of [0x101FD, 0x10280]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ripe/half horse chestnut(s)
//    typed plain read as wrong password; macadamia
//    partial probe — ripe/half macadamia nut(s)
//    against plain macadamia (and vice versa) also
//    read as wrong (ripe hazel nut / half sweet
//    chestnut held).
{
  const words: Array<[string, string]> = [];
  for (const typed of ['ripe horse chestnut', 'half horse chestnut',
    'ripe horse chestnuts', 'half horse chestnuts',
    'horse chestnuts'])
    words.push(['horse chestnut', typed]);
  for (const typed of ['ripe macadamia nut', 'half macadamia nut',
    'ripe macadamia nuts', 'half macadamia nuts',
    'macadamia nut', 'macadamia nuts'])
    words.push(['macadamia', typed]);
  for (const typed of ['ripe macadamia nut', 'half macadamia nuts',
    'macadamia', 'ripe macadamia'])
    words.push(['macadamia nut', typed]);
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['horse chestnut', 'horse chestnut'],
    ['hazel nut', 'ripe hazel nut'],
    ['sweet chestnut', 'half sweet chestnuts']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup dates: day-parts
//    حلول/وقت/في حلول أطلس/الأطلس/أليل/الأليل,
//    في/عند/وقت أطلس/الأطلس/أليل/الأليل and bare
//    forms fell back to "now" (PM-ish; حلول أغين/
//    أكحب probe held). Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const bare of ['أطلس', 'الأطلس', 'أليل', 'الأليل'])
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
  for (const s of ['حلول أغين', 'أغين',
    'حلول أكحب', 'أكحب'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول أطلس', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 أليل', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round164Settings20261221: all checks passed');
