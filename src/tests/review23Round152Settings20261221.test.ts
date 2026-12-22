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

/** Review23 ROUND152 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round152Settings20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: kobudoka/kobudokas
//    permanently deleted/removed/erased/wiped restored
//    live; extended-term/extended term paten+ur×25+
//    grosseltern / tauf+ur×25+grosseltern leave,
//    إجازة زوج حفيدة×45/زوجة حفيد×45 العم/العمة/
//    الخال/الخالة طويلة restored active (taekwondoka /
//    24x ur / ×44 held). Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['kobudoka', 'kobudokas'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const paten25 = `paten${'ur'.repeat(25)}grosseltern`;
  const tauf25 = `tauf${'ur'.repeat(25)}grosseltern`;
  const leave: string[] = [];
  for (const k of [paten25, tauf25])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  const g45 = [
    `زوج ${Array(45).fill('حفيدة').join(' ')}`,
    `زوجة ${Array(45).fill('حفيد').join(' ')}`,
  ];
  for (const g of g45)
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['taekwondoka permanently deleted',
    'taekwondokas permanently wiped',
    `extended-term paten${'ur'.repeat(24)}grosseltern leave`,
    `إجازة زوج ${Array(44).fill('حفيدة').join(' ')} العم طويلة`])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'kobudoka permanently deleted' },
      { id: 's2', name: 'B', status: 'kobudokas permanently wiped' },
      { id: 's3', name: 'C', status: `extended-term ${paten25} leave` },
      { id: 's4', name: 'D', status: `إجازة ${g45[1]} الخالة طويلة` },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: centralsomalilandbank deeper kin
//    *Bank×9Account/*Bank×7DjiboutiAccount/
//    *Bank×7SomalilandAccount/*Bank×7CentralAccount
//    (and Acct/separator spellings) survived
//    (*Bank×8Account + *Bank×6DjiboutiAccount held).
//    Plain/*Name stay.
{
  const base = 'centralsomalilandbank';
  const bank = (n: number) => 'Bank'.repeat(n);
  const keys = [
    `${base}${bank(9)}Account`,
    `${base}${bank(9)}Acct`,
    `${base}${bank(7)}DjiboutiAccount`,
    `${base}${bank(7)}DjiboutiAcct`,
    `${base}${bank(7)}SomalilandAccount`,
    `${base}${bank(7)}SomalilandAcct`,
    `${base}${bank(7)}CentralAccount`,
    `${base}${bank(7)}CentralAcct`,
    `${base}${'_bank'.repeat(9)}_account`,
    `${base}${'-bank'.repeat(7)}-djibouti-account`,
    `${base}${'_bank'.repeat(7)}_central_account`,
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
  for (const k of [`${base}${bank(8)}Account`,
    `${base}${bank(6)}DjiboutiAccount`,
    `${base}${bank(6)}CentralAccount`])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance rektor-
//    kassenkartennummer compound spaced/joined/
//    hyphenated, ...karte(n) nummer spaced/hyphenated,
//    ...nummern plural and bare labels leaked whole
//    (lehrer- held); bare bershka .com
//    (+.com.tr) leaked scheme-less, www and https too
//    (mango held, bershkakids held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const stem of ['rektor']) {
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
    redactLinks('kühlschrank lehrerkassenkartennummer: 1234')));
  const hostNames = ['bershka'];
  const hosts: string[] = [];
  for (const n of hostNames)
    hosts.push(`${n}.com/abdo`, `www.${n}.com/abdo`,
      `https://${n}.com/abdo`, `${n}.com.tr/abdo`);
  hosts.push('mango.com/abdo', 'bershkakids.com/abdo');
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo')
      && hostNames.every((n) => !redactLinks(h).includes(n))
      && !redactLinks(h).includes('mango'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
  assert.equal(redactLinks('bershkaa.com/abdo'), 'bershkaa.com/abdo');
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope
//    مائة واثنان يوما, مائة واثنان يوم, مائة واثنان,
//    one hundred two days, hundertzwei Tage
//    undefined (مائة وواحد يوما / one hundred one
//    days / hunderteins Tage held).
{
  const full = ['مائة واثنان يوما', 'مائة واثنان يوماً',
    'مئة واثنان يوما', 'مائة واثنان يوم', 'مائة واثنان',
    'one hundred two days', 'one-hundred-two days',
    'hundertzwei tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('مائة وواحد يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('one hundred one days'), 'full_day');
  assert.equal(normalizeAbsenceScope('hunderteins tage'), 'full_day');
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
//    المرافق الميدانية (والتعليمية) never matched
//    (مصاريف المنشآت الميدانية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    cases.push(`${p} المرافق الميدانية`,
      `${p} المرافق الميدانية التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المنشآت الميدانية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المنشآت الميدانية التعليمية'));
}

// 6) CSV: Tangut components U+18913-1892B hid a leading
//    formula starter; ICS: Cn gaps U+FBC3-FBD2
//    survived as blank spoofing (assigned
//    neighbours stay, U+FB45 stripped).
{
  for (let cp = 0x18913; cp <= 0x1892B; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  const prev = String.fromCodePoint(0x18912);
  assert.equal(escapeCsvCell(`${prev}=cmd`), `'${prev}=cmd`);
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (let cp = 0xFBC3; cp <= 0xFBD2; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), 'ab', cp.toString(16));
  }
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0xFB45)}b`), 'ab');
  for (const cp of [0xFBC2, 0xFBD3]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ripe/half hickory nut(s) typed
//    plain read as wrong password (ripe/half
//    beechnut held; plain hickory nut held).
{
  const words: Array<[string, string]> = [];
  for (const typed of ['ripe hickory nut', 'half hickory nut',
    'ripe hickory nuts', 'half hickory nuts'])
    words.push(['hickory nut', typed]);
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['hickory nut', 'hickory nut'],
    ['beechnut', 'ripe beechnut'],
    ['acorn', 'half acorn']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup dates (probe): day-parts
//    حلول/وقت/عند/مع/في حلول أرمد/الأرمد, في/عند/وقت
//    أرمد/الأرمد and bare أرمد/الأرمد already held
//    PM-ish before this round (like حلول أغبش) —
//    regression only, NOT a new group. Impossible
//    forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const bare of ['أرمد', 'الأرمد'])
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
  for (const s of ['حلول أغبش', 'أغبش',
    'حلول أصحر', 'أصحر',
    'حلول أكمت', 'أكمت',
    'حلول أدغم', 'أدغم'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول أرمد', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 الأرمد', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round152Settings20261221: all checks passed');
