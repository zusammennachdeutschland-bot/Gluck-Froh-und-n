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

/** Review23 ROUND151 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round151SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: taekwondoka/taekwondokas
//    permanently deleted/removed/erased/wiped restored
//    live; extended-term/extended term paten+ur×24+
//    grosseltern / tauf+ur×24+grosseltern leave,
//    إجازة زوج حفيدة×44/زوجة حفيد×44 العم/العمة/
//    الخال/الخالة طويلة restored active (kendoka /
//    23x ur / ×43 held). Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['taekwondoka', 'taekwondokas'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const paten24 = `paten${'ur'.repeat(24)}grosseltern`;
  const tauf24 = `tauf${'ur'.repeat(24)}grosseltern`;
  const leave: string[] = [];
  for (const k of [paten24, tauf24])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  const g44 = [
    `زوج ${Array(44).fill('حفيدة').join(' ')}`,
    `زوجة ${Array(44).fill('حفيد').join(' ')}`,
  ];
  for (const g of g44)
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['kendoka permanently deleted',
    'kendokas permanently wiped',
    `extended-term paten${'ur'.repeat(23)}grosseltern leave`,
    `إجازة زوج ${Array(43).fill('حفيدة').join(' ')} العم طويلة`])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'taekwondoka permanently deleted' },
      { id: 's2', name: 'B', status: 'taekwondokas permanently wiped' },
      { id: 's3', name: 'C', status: `extended-term ${paten24} leave` },
      { id: 's4', name: 'D', status: `إجازة ${g44[1]} الخالة طويلة` },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: centralsomalilandbank deeper kin
//    *Bank×8Account/*Bank×6DjiboutiAccount/
//    *Bank×6SomalilandAccount/*Bank×6CentralAccount
//    (and Acct/separator spellings) survived
//    (*Bank×7Account + *Bank×5DjiboutiAccount held).
//    Plain/*Name stay.
{
  const base = 'centralsomalilandbank';
  const bank = (n: number) => 'Bank'.repeat(n);
  const keys = [
    `${base}${bank(8)}Account`,
    `${base}${bank(8)}Acct`,
    `${base}${bank(6)}DjiboutiAccount`,
    `${base}${bank(6)}DjiboutiAcct`,
    `${base}${bank(6)}SomalilandAccount`,
    `${base}${bank(6)}SomalilandAcct`,
    `${base}${bank(6)}CentralAccount`,
    `${base}${bank(6)}CentralAcct`,
    `${base}${'_bank'.repeat(8)}_account`,
    `${base}${'-bank'.repeat(6)}-djibouti-account`,
    `${base}${'_bank'.repeat(6)}_central_account`,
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
  for (const k of [`${base}${bank(7)}Account`,
    `${base}${bank(5)}DjiboutiAccount`,
    `${base}${bank(5)}CentralAccount`])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance lehrer-
//    kassenkartennummer compound spaced/joined/
//    hyphenated, ...karte(n) nummer spaced/hyphenated,
//    ...nummern plural and bare labels leaked whole
//    (schüler- held); bare mango .com
//    (+.com.tr) leaked scheme-less, www and https too
//    (zara held, mangokids held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const stem of ['lehrer']) {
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
    redactLinks('kühlschrank schülerkassenkartennummer: 1234')));
  const hostNames = ['mango'];
  const hosts: string[] = [];
  for (const n of hostNames)
    hosts.push(`${n}.com/abdo`, `www.${n}.com/abdo`,
      `https://${n}.com/abdo`, `${n}.com.tr/abdo`);
  hosts.push('zara.com/abdo', 'mangokids.com/abdo');
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo')
      && hostNames.every((n) => !redactLinks(h).includes(n))
      && !redactLinks(h).includes('zara'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
  assert.equal(redactLinks('mangoo.com/abdo'), 'mangoo.com/abdo');
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope
//    مائة وواحد يوما, مائة وواحد يوم, مائة وواحد,
//    one hundred one days, hunderteins Tage
//    undefined (مائة يوما / one hundred days /
//    hundert Tage held).
{
  const full = ['مائة وواحد يوما', 'مائة وواحد يوماً',
    'مئة وواحد يوما', 'مائة وواحد يوم', 'مائة وواحد',
    'one hundred one days', 'one-hundred-one days',
    'hunderteins tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('مائة يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('one hundred days'), 'full_day');
  assert.equal(normalizeAbsenceScope('hundert tage'), 'full_day');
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
//    المنشآت الميدانية (والتعليمية) never matched
//    (مصاريف المعسكرات الميدانية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    cases.push(`${p} المنشآت الميدانية`,
      `${p} المنشآت الميدانية التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المعسكرات الميدانية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المعسكرات الميدانية التعليمية'));
}

// 6) CSV: Tangut components U+188FA-18912 hid a leading
//    formula starter; ICS: Cn gaps
//    U+FB37/FB3D/FB3F/FB42/FB45 survived as blank
//    spoofing (assigned neighbours stay, U+FB1E stripped).
{
  for (let cp = 0x188FA; cp <= 0x18912; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  const prev = String.fromCodePoint(0x188F9);
  assert.equal(escapeCsvCell(`${prev}=cmd`), `'${prev}=cmd`);
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0xFB37, 0xFB3D, 0xFB3F, 0xFB42, 0xFB45]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), 'ab', cp.toString(16));
  }
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0xFB1E)}b`), 'ab');
  for (const cp of [0xFB36, 0xFB38, 0xFB3E, 0xFB40, 0xFB43, 0xFB46]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ripe/half beechnut(s) typed
//    plain read as wrong password (ripe/half acorn
//    held; plain beechnut held).
{
  const words: Array<[string, string]> = [];
  for (const typed of ['ripe beechnut', 'half beechnut',
    'ripe beechnuts', 'half beechnuts'])
    words.push(['beechnut', typed]);
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['beechnut', 'beechnut'],
    ['acorn', 'ripe acorn'],
    ['lotus nut', 'half lotus nuts']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/وقت/عند/
//    مع/في حلول أغبش/الأغبش, في/عند/وقت أغبش/الأغبش
//    and bare أغبش/الأغبش fell back to "now" (PM-ish;
//    حلول أصحر/الأصحر forms held). Impossible forms
//    fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const bare of ['أغبش', 'الأغبش'])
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
  for (const s of ['حلول أصحر', 'أصحر',
    'حلول أكمت', 'أكمت',
    'حلول أدغم', 'أدغم',
    'حلول أطحل', 'أطحل'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول أغبش', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 الأغبش', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round151SettingsMcp20261221: all checks passed');
