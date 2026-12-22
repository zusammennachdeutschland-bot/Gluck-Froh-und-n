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

/** Review23 ROUND154 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round154Settings20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: naginataka/naginatakas
//    permanently deleted/removed/erased/wiped restored
//    live (judoka probe already held — neighbour);
//    extended-term/extended term paten+ur×27+
//    grosseltern / tauf+ur×27+grosseltern leave,
//    إجازة زوج حفيدة×47/زوجة حفيد×47 العم/العمة/
//    الخال/الخالة طويلة restored active (jujutsuka /
//    26x ur / ×46 held). Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['naginataka', 'naginatakas'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const paten27 = `paten${'ur'.repeat(27)}grosseltern`;
  const tauf27 = `tauf${'ur'.repeat(27)}grosseltern`;
  const leave: string[] = [];
  for (const k of [paten27, tauf27])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  const g47 = [
    `زوج ${Array(47).fill('حفيدة').join(' ')}`,
    `زوجة ${Array(47).fill('حفيد').join(' ')}`,
  ];
  for (const g of g47)
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['judoka permanently deleted',
    'judokas permanently wiped',
    'jujutsuka permanently deleted',
    `extended-term paten${'ur'.repeat(26)}grosseltern leave`,
    `إجازة زوج ${Array(46).fill('حفيدة').join(' ')} العم طويلة`])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'naginataka permanently deleted' },
      { id: 's2', name: 'B', status: 'naginatakas permanently wiped' },
      { id: 's3', name: 'C', status: `extended-term ${paten27} leave` },
      { id: 's4', name: 'D', status: `إجازة ${g47[1]} الخالة طويلة` },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: centralsomalilandbank deeper kin
//    *Bank×11Account/*Bank×9DjiboutiAccount/
//    *Bank×9SomalilandAccount/*Bank×9CentralAccount
//    (and Acct/separator spellings) survived
//    (*Bank×10Account + *Bank×8DjiboutiAccount held).
//    Plain/*Name stay.
{
  const base = 'centralsomalilandbank';
  const bank = (n: number) => 'Bank'.repeat(n);
  const keys = [
    `${base}${bank(11)}Account`,
    `${base}${bank(11)}Acct`,
    `${base}${bank(9)}DjiboutiAccount`,
    `${base}${bank(9)}DjiboutiAcct`,
    `${base}${bank(9)}SomalilandAccount`,
    `${base}${bank(9)}SomalilandAcct`,
    `${base}${bank(9)}CentralAccount`,
    `${base}${bank(9)}CentralAcct`,
    `${base}${'_bank'.repeat(11)}_account`,
    `${base}${'-bank'.repeat(9)}-djibouti-account`,
    `${base}${'_bank'.repeat(9)}_central_account`,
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
  for (const k of [`${base}${bank(10)}Account`,
    `${base}${bank(8)}DjiboutiAccount`,
    `${base}${bank(8)}CentralAccount`])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance konrektor-
//    kassenkartennummer compound spaced/joined/
//    hyphenated, ...karte(n) nummer spaced/hyphenated,
//    ...nummern plural and bare labels leaked whole
//    (prorektor- held); bare stradivarius .com
//    (+.com.tr) leaked scheme-less, www and https too
//    (pullandbear held, stradivariuskids held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const stem of ['konrektor']) {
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
    redactLinks('kühlschrank prorektorkassenkartennummer: 1234')));
  const hostNames = ['stradivarius'];
  const hosts: string[] = [];
  for (const n of hostNames)
    hosts.push(`${n}.com/abdo`, `www.${n}.com/abdo`,
      `https://${n}.com/abdo`, `${n}.com.tr/abdo`);
  hosts.push('pullandbear.com/abdo', 'stradivariuskids.com/abdo');
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo')
      && hostNames.every((n) => !redactLinks(h).includes(n))
      && !redactLinks(h).includes('pullandbear'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
  assert.equal(redactLinks('stradivariuss.com/abdo'),
    'stradivariuss.com/abdo');
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope
//    مائة وأربعة يوما, مائة وأربعة يوم, مائة وأربعة,
//    one hundred four days, hundertvier Tage
//    undefined (مائة وثلاثة يوما / one hundred three
//    days / hundertdrei Tage held).
{
  const full = ['مائة وأربعة يوما', 'مائة وأربعة يوماً',
    'مئة وأربعة يوما', 'مائة وأربعة يوم', 'مائة وأربعة',
    'one hundred four days', 'one-hundred-four days',
    'hundertvier tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('مائة وثلاثة يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('one hundred three days'), 'full_day');
  assert.equal(normalizeAbsenceScope('hundertdrei tage'), 'full_day');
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
//    المرافق الثقافية/الاجتماعية (والثقافية الاجتماعية)
//    never matched (مصاريف المرافق الصحية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    cases.push(`${p} المرافق الثقافية`,
      `${p} المرافق الاجتماعية`,
      `${p} المرافق الثقافية الاجتماعية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المرافق الصحية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المرافق الصحية الرياضية'));
}

// 6) CSV: Tangut components U+18945-1895D hid a leading
//    formula starter; ICS: next Cn gaps
//    U+FE1A-FE1F survived as blank
//    spoofing (assigned neighbours stay, U+FD90
//    stripped).
{
  for (let cp = 0x18945; cp <= 0x1895D; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  const prev = String.fromCodePoint(0x18944);
  assert.equal(escapeCsvCell(`${prev}=cmd`), `'${prev}=cmd`);
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const [lo, hi] of [[0xFE1A, 0xFE1F]] as const)
    for (let cp = lo; cp <= hi; cp++) {
      const d = String.fromCodePoint(cp);
      assert.equal(escapeIcsText(`a${d}b`), 'ab', cp.toString(16));
    }
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0xFD90)}b`), 'ab');
  for (const cp of [0xFE10, 0xFE20]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ripe/half betel nut(s) typed
//    plain read as wrong password (ripe/half kola nut
//    probe already held — neighbour; plain betel nut
//    held).
{
  const words: Array<[string, string]> = [];
  for (const typed of ['ripe betel nut', 'half betel nut',
    'ripe betel nuts', 'half betel nuts'])
    words.push(['betel nut', typed]);
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['betel nut', 'betel nut'],
    ['kola nut', 'ripe kola nut'],
    ['hickory nut', 'half hickory nuts']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup dates: day-parts
//    حلول/وقت/عند/مع/في حلول أقتم, في/عند/وقت أقتم
//    and bare أقتم fell back to "now" (PM-ish;
//    الأقتم forms and حلول أعتم/أعتم probe held).
//    Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const bare of ['أقتم', 'الأقتم'])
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
  for (const s of ['حلول أعتم', 'أعتم',
    'حلول أكدر', 'أكدر',
    'حلول أغبش', 'أغبش'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول أقتم', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 أقتم', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round154Settings20261221: all checks passed');
