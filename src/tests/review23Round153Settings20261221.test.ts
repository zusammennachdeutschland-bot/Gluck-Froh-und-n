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

/** Review23 ROUND153 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round153Settings20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: jujutsuka/jujutsukas
//    permanently deleted/removed/erased/wiped restored
//    live (judoka probe already held — neighbour);
//    extended-term/extended term paten+ur×26+
//    grosseltern / tauf+ur×26+grosseltern leave,
//    إجازة زوج حفيدة×46/زوجة حفيد×46 العم/العمة/
//    الخال/الخالة طويلة restored active (kobudoka /
//    25x ur / ×45 held). Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['jujutsuka', 'jujutsukas'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const paten26 = `paten${'ur'.repeat(26)}grosseltern`;
  const tauf26 = `tauf${'ur'.repeat(26)}grosseltern`;
  const leave: string[] = [];
  for (const k of [paten26, tauf26])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  const g46 = [
    `زوج ${Array(46).fill('حفيدة').join(' ')}`,
    `زوجة ${Array(46).fill('حفيد').join(' ')}`,
  ];
  for (const g of g46)
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['judoka permanently deleted',
    'judokas permanently wiped',
    'kobudoka permanently deleted',
    `extended-term paten${'ur'.repeat(25)}grosseltern leave`,
    `إجازة زوج ${Array(45).fill('حفيدة').join(' ')} العم طويلة`])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'jujutsuka permanently deleted' },
      { id: 's2', name: 'B', status: 'jujutsukas permanently wiped' },
      { id: 's3', name: 'C', status: `extended-term ${paten26} leave` },
      { id: 's4', name: 'D', status: `إجازة ${g46[1]} الخالة طويلة` },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: centralsomalilandbank deeper kin
//    *Bank×10Account/*Bank×8DjiboutiAccount/
//    *Bank×8SomalilandAccount/*Bank×8CentralAccount
//    (and Acct/separator spellings) survived
//    (*Bank×9Account + *Bank×7DjiboutiAccount held).
//    Plain/*Name stay.
{
  const base = 'centralsomalilandbank';
  const bank = (n: number) => 'Bank'.repeat(n);
  const keys = [
    `${base}${bank(10)}Account`,
    `${base}${bank(10)}Acct`,
    `${base}${bank(8)}DjiboutiAccount`,
    `${base}${bank(8)}DjiboutiAcct`,
    `${base}${bank(8)}SomalilandAccount`,
    `${base}${bank(8)}SomalilandAcct`,
    `${base}${bank(8)}CentralAccount`,
    `${base}${bank(8)}CentralAcct`,
    `${base}${'_bank'.repeat(10)}_account`,
    `${base}${'-bank'.repeat(8)}-djibouti-account`,
    `${base}${'_bank'.repeat(8)}_central_account`,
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
  for (const k of [`${base}${bank(9)}Account`,
    `${base}${bank(7)}DjiboutiAccount`,
    `${base}${bank(7)}CentralAccount`])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance prorektor-
//    kassenkartennummer compound spaced/joined/
//    hyphenated, ...karte(n) nummer spaced/hyphenated,
//    ...nummern plural and bare labels leaked whole
//    (rektor- held); bare pullandbear .com
//    (+.com.tr) leaked scheme-less, www and https too
//    (bershka held, pullandbearkids held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const stem of ['prorektor']) {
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
    redactLinks('kühlschrank rektorkassenkartennummer: 1234')));
  const hostNames = ['pullandbear'];
  const hosts: string[] = [];
  for (const n of hostNames)
    hosts.push(`${n}.com/abdo`, `www.${n}.com/abdo`,
      `https://${n}.com/abdo`, `${n}.com.tr/abdo`);
  hosts.push('bershka.com/abdo', 'pullandbearkids.com/abdo');
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo')
      && hostNames.every((n) => !redactLinks(h).includes(n))
      && !redactLinks(h).includes('bershka'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
  assert.equal(redactLinks('pullandbearr.com/abdo'),
    'pullandbearr.com/abdo');
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope
//    مائة وثلاثة يوما, مائة وثلاثة يوم, مائة وثلاثة,
//    one hundred three days, hundertdrei Tage
//    undefined (مائة واثنان يوما / one hundred two
//    days / hundertzwei Tage held).
{
  const full = ['مائة وثلاثة يوما', 'مائة وثلاثة يوماً',
    'مئة وثلاثة يوما', 'مائة وثلاثة يوم', 'مائة وثلاثة',
    'one hundred three days', 'one-hundred-three days',
    'hundertdrei tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('مائة واثنان يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('one hundred two days'), 'full_day');
  assert.equal(normalizeAbsenceScope('hundertzwei tage'), 'full_day');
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
//    المرافق الصحية/الرياضية (والصحية الرياضية)
//    never matched (مصاريف المرافق الميدانية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    cases.push(`${p} المرافق الصحية`,
      `${p} المرافق الرياضية`,
      `${p} المرافق الصحية الرياضية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المرافق الميدانية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المرافق الميدانية التعليمية'));
}

// 6) CSV: Tangut components U+1892C-18944 hid a leading
//    formula starter; ICS: next Cn gaps
//    U+FD90-FD91/U+FDC8-FDCE survived as blank
//    spoofing (assigned neighbours stay, U+FDD0
//    stripped).
{
  for (let cp = 0x1892C; cp <= 0x18944; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  const prev = String.fromCodePoint(0x1892B);
  assert.equal(escapeCsvCell(`${prev}=cmd`), `'${prev}=cmd`);
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const [lo, hi] of [[0xFD90, 0xFD91], [0xFDC8, 0xFDCE]] as const)
    for (let cp = lo; cp <= hi; cp++) {
      const d = String.fromCodePoint(cp);
      assert.equal(escapeIcsText(`a${d}b`), 'ab', cp.toString(16));
    }
  assert.equal(escapeIcsText(`a${String.fromCodePoint(0xFDD0)}b`), 'ab');
  for (const cp of [0xFD8F, 0xFD92, 0xFDC7, 0xFDCF]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ripe/half kola nut(s) typed
//    plain read as wrong password (ripe/half walnut
//    probe already held — neighbour; plain kola nut
//    held).
{
  const words: Array<[string, string]> = [];
  for (const typed of ['ripe kola nut', 'half kola nut',
    'ripe kola nuts', 'half kola nuts'])
    words.push(['kola nut', typed]);
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['kola nut', 'kola nut'],
    ['walnut', 'ripe walnut'],
    ['hickory nut', 'half hickory nuts']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup dates: day-parts
//    حلول/وقت/عند/مع/في حلول أعتم, في/عند/وقت أعتم
//    and bare أعتم fell back to "now" (PM-ish;
//    الأعتم forms and حلول أكدر/أكدر probe held).
//    Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const bare of ['أعتم', 'الأعتم'])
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
  for (const s of ['حلول أكدر', 'أكدر',
    'حلول أرمد', 'أرمد',
    'حلول أغبش', 'أغبش'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول أعتم', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 أعتم', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round153Settings20261221: all checks passed');
