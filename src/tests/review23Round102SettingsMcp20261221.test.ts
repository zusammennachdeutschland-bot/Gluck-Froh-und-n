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

/** Review23 ROUND102 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round102SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: audio/audios permanently
//    deleted/removed/erased/wiped restored live
//    (video permanently deleted held); extended-term/
//    extended term stepparent/stepparents/stepchild/
//    stepchildren/stiefeltern/stiefkind/stiefkinder
//    leave, إجازة أبناء الزوجة/أبناء الزوج/أولاد
//    الزوجة/أولاد الزوج طويلة restored active
//    (extended-term stepbrother leave held).
//    Mirrored hod.
{
  const deleted = ['audio permanently deleted',
    'audio permanently removed',
    'audio permanently erased',
    'audio permanently wiped',
    'audios permanently deleted',
    'audios permanently removed',
    'audios permanently erased',
    'audios permanently wiped'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['extended-term stepparent leave',
    'extended term stepparent leave',
    'extended-term stepparents leave',
    'extended term stepparents leave',
    'extended-term stepchild leave',
    'extended term stepchild leave',
    'extended-term stepchildren leave',
    'extended term stepchildren leave',
    'extended-term stiefeltern leave',
    'extended term stiefeltern leave',
    'extended-term stiefkind leave',
    'extended term stiefkind leave',
    'extended-term stiefkinder leave',
    'extended term stiefkinder leave',
    'إجازة أبناء الزوجة طويلة',
    'إجازة أبناء الزوج طويلة',
    'إجازة أولاد الزوجة طويلة',
    'إجازة أولاد الزوج طويلة'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['video permanently deleted',
    'extended-term stepbrother leave',
    'إجازة الأخ من زوجة الأب طويلة'])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'audio permanently deleted' },
      { id: 's2', name: 'B', status: 'audios permanently wiped' },
      { id: 's3', name: 'C', status: 'extended-term stepparent leave' },
      { id: 's4', name: 'D', status: 'إجازة أبناء الزوجة طويلة' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: Slovak-bank tatra/vub/slovenska/postova
//    *Account/*Acct/*Number/*AcctNumber/*AcctNo/
//    *BankAccount/*BankAcct/*BankNumber/
//    *BankBankAccount/*BankBankBankAccount and
//    *Slovakia/*SlovakiaAccount/*SlovakiaAcct/
//    *Slovensko/*SlovenskoAccount/
//    *BankSlovakiaAccount kin survived
//    (csob/fio *Account held).
//    Plain bank keys and *Name anchored/stay.
{
  const banks = ['tatra', 'vub', 'slovenska', 'postova'];
  const keys: string[] = [];
  for (const b of banks)
    for (const suf of ['Account', 'Acct', 'Number',
      'AcctNumber', 'AcctNo', 'BankAccount',
      'BankAcct', 'BankNumber', 'BankBankAccount',
      'BankBankBankAccount', 'Slovakia',
      'SlovakiaAccount', 'SlovakiaAcct',
      'Slovensko', 'SlovenskoAccount',
      'BankSlovakiaAccount'])
      keys.push(b + suf);
  const obj: any = { name: 'keep', accountName: 'keep',
    tatra: 'keep', vub: 'keep', slovenska: 'keep',
    postova: 'keep', sessionNumber: 'keep',
    tatraName: 'keep', vubName: 'keep',
    slovenskaName: 'keep', postovaName: 'keep' };
  keys.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of keys)
    assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.tatraName, 'keep');
  assert.equal(out.vubName, 'keep');
  assert.equal(out.slovenskaName, 'keep');
  assert.equal(out.postovaName, 'keep');
  assert.equal(out.accountName, 'keep');
  assert.equal(out.tatra, 'keep');
  assert.equal(out.vub, 'keep');
  assert.equal(out.sessionNumber, 'keep');
  for (const k of ['csobAccount', 'fioAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance liefernummer spaced/
//    joined/hyphenated and liefernummern plural labels
//    (spülmaschine/waschmaschine/trockner/herd/
//    backofen/geschirrspüler/mikrowelle/
//    kaffeemaschine/staubsauger/bügeleisen/toaster/
//    wasserkocher, gefrierschränke/kühlschränke/
//    gefrierschrank/kühlschrank) leaked whole
//    (produktnummer held); athletatops/dresses/skirts/
//    pants/jeans/shirts/sweaters/coats/shoes/
//    accessories/petite/curvy/maternity/jewelry/bags/
//    swim/sleep/blazers/jackets leaked scheme-less
//    (coldwatercreektops/expresstops held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} liefernummer`,
      `${a}liefernummer`, `${a}-liefernummer`,
      `${a} liefernummern`, `${a}liefernummern`,
      `${a}-liefernummern`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('spülmaschine liefernummer is required'),
    'spülmaschine liefernummer is required');
  for (const t of ['spülmaschine produktnummer',
    'kühlschrank produktnummer'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)), t);
  const hosts = ['athletatops.com/abdo',
    'athletadresses.com/abdo',
    'athletaskirts.com/abdo',
    'athletapants.com/abdo',
    'athletajeans.com/abdo',
    'athletashirts.com/abdo',
    'athletasweaters.com/abdo',
    'athletacoats.com/abdo',
    'athletashoes.com/abdo',
    'athletaaccessories.com/abdo',
    'athletapetite.com/abdo',
    'athletacurvy.com/abdo',
    'athletamaternity.com/abdo',
    'athletajewelry.com/abdo',
    'athletabags.com/abdo',
    'athletaswim.com/abdo',
    'athletasleep.com/abdo',
    'athletablazers.com/abdo',
    'athletajackets.com/abdo',
    // neighbors already covered
    'coldwatercreektops.com/abdo', 'expresstops.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope اتنين/
//    اثنين/اثنان/اثنتان/اثنتين وخمسون/وخمسين يوما,
//    fifty two days, zweiundfünfzig Tage undefined
//    (واحد وخمسون يوما / fifty one days held).
{
  const full = ['اتنين وخمسون يوما', 'اتنين وخمسين يوما',
    'اثنين وخمسون يوما', 'اثنين وخمسين يوما',
    'اثنان وخمسون يوما', 'اثنان وخمسين يوما',
    'اثنتان وخمسون يوما', 'اثنتان وخمسين يوما',
    'اثنتين وخمسون يوما', 'اثنتين وخمسين يوما',
    'اتنين وخمسون',
    'fifty two days', 'fifty-two days',
    'zweiundfünfzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('واحد وخمسون يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('fifty one days'), 'full_day');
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
//    الكورسات التعليمية never matched
//    (مصاريف الدورات التعليمية already matched).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases = ['مصاريف الكورسات التعليمية',
    'تكاليف الكورسات التعليمية',
    'نفقات الكورسات التعليمية',
    'مصروفات الكورسات التعليمية'];
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الدورات التعليمية'));
}

// 6) CSV: New Tai Lue digits U+19D0–19D9 (next digit
//    script after Limbu) hid a leading formula
//    starter. ICS: unassigned tail after CJK Ext C,
//    U+2B73A–U+2B73F, survived as blank spoofing
//    (assigned U+2B739/U+2B740 stay,
//    U+2A6E0 already stripped).
{
  for (let cp = 0x19D0; cp <= 0x19D9; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0x2B73A, 0x2B73B, 0x2B73D,
    0x2B73F, 0x2A6E0])
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  for (const cp of [0x2B739, 0x2B740]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`,
      cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: sliced/purple/yellow/white/
//    russet/new potato, potato flakes/starch/flour/
//    bread/cake; red/white/black/rainbow carrot,
//    carrot bread/flakes typed plain read as
//    wrong password (🥔 potato/potato soup,
//    🥕 carrot/carrot sauce held).
{
  const words: Array<[string, string]> = [
    ['🥔', 'sliced potato'], ['🥔', 'purple potato'],
    ['🥔', 'yellow potato'], ['🥔', 'white potato'],
    ['🥔', 'russet potato'], ['🥔', 'new potato'],
    ['🥔', 'potato flakes'], ['🥔', 'potato starch'],
    ['🥔', 'potato flour'], ['🥔', 'potato bread'],
    ['🥔', 'potato cake'],
    ['🥕', 'red carrot'], ['🥕', 'white carrot'],
    ['🥕', 'black carrot'], ['🥕', 'rainbow carrot'],
    ['🥕', 'carrot bread'], ['🥕', 'carrot flakes'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🥔', 'potato'],
    ['🥔', 'potato soup'],
    ['🥕', 'carrot'],
    ['🥕', 'carrot sauce']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت حلول الحندس, عند/مع حلول حندس, في حلول
//    الحندس, في/عند/وقت الحندس, bare الحندس/حندس
//    fell back to "now" (PM-ish, like عند حلول
//    الديجور). Neighbors held. Impossible forms
//    must still fall back.
{
  const fb = 12345;
  const handas = ['حلول الحندس', 'وقت حلول الحندس',
    'عند حلول حندس', 'مع حلول حندس',
    'في حلول الحندس', 'في الحندس',
    'عند الحندس', 'وقت الحندس', 'الحندس', 'حندس'];
  for (const s of handas) {
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`21.12.2025 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`2025-12-21 12:30 ${s}`, fb),
      new Date(2025, 11, 21, 12, 30).getTime(), s);
  }
  for (const s of ['عند حلول الحندس', 'مع حلول الحندس',
    'عند حلول الديجور'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول الحندس', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حندس', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round102SettingsMcp20261221: all checks passed');
