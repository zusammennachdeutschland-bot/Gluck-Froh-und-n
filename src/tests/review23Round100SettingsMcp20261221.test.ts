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

/** Review23 ROUND100 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round100SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: picture/pictures permanently
//    deleted/removed/erased/wiped restored live
//    (photo permanently deleted held); extended-term/
//    extended term half-brother/half-sister/
//    halbbruder/halbschwester leave, إجازة الأخ غير
//    الشقيق/الأخت غير الشقيقة/الأخ من الأم/الأخت من
//    الأم/الأخ من الأب/الأخت من الأب طويلة restored
//    active (extended-term stepmother leave held).
//    Mirrored hod.
{
  const deleted = ['picture permanently deleted',
    'picture permanently removed',
    'picture permanently erased',
    'picture permanently wiped',
    'pictures permanently deleted',
    'pictures permanently removed',
    'pictures permanently erased',
    'pictures permanently wiped'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['extended-term half-brother leave',
    'extended term half-brother leave',
    'extended-term half-sister leave',
    'extended term half-sister leave',
    'extended-term halbbruder leave',
    'extended term halbbruder leave',
    'extended-term halbschwester leave',
    'extended term halbschwester leave',
    'إجازة الأخ غير الشقيق طويلة',
    'إجازة الأخت غير الشقيقة طويلة',
    'إجازة الأخ من الأم طويلة', 'إجازة الأخت من الأم طويلة',
    'إجازة الأخ من الأب طويلة', 'إجازة الأخت من الأب طويلة'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['photo permanently deleted',
    'extended-term stepmother leave',
    'إجازة زوجة الأب طويلة'])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'picture permanently deleted' },
      { id: 's2', name: 'B', status: 'pictures permanently wiped' },
      { id: 's3', name: 'C', status: 'extended-term half-brother leave' },
      { id: 's4', name: 'D', status: 'إجازة الأخ غير الشقيق طويلة' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: Austrian-bank erste/bawag/hypo/
//    bankAustria *Account/*Acct/*Number/*AcctNumber/
//    *AcctNo/*BankAccount/*BankAcct/*BankNumber/
//    *BankBankAccount/*BankBankBankAccount and
//    *Austria/*AustriaAccount/*AustriaAcct/
//    *Oesterreich/*OesterreichAccount/
//    *BankAustriaAccount kin survived
//    (ubs/volksbank *Account held).
//    Plain bank keys and *Name anchored/stay.
{
  const banks = ['erste', 'bawag', 'hypo', 'bankAustria'];
  const keys: string[] = [];
  for (const b of banks)
    for (const suf of ['Account', 'Acct', 'Number',
      'AcctNumber', 'AcctNo', 'BankAccount',
      'BankAcct', 'BankNumber', 'BankBankAccount',
      'BankBankBankAccount', 'Austria',
      'AustriaAccount', 'AustriaAcct',
      'Oesterreich', 'OesterreichAccount',
      'BankAustriaAccount'])
      keys.push(b + suf);
  const obj: any = { name: 'keep', accountName: 'keep',
    erste: 'keep', bawag: 'keep', hypo: 'keep',
    bankAustria: 'keep', sessionNumber: 'keep',
    ersteName: 'keep', bawagName: 'keep',
    hypoName: 'keep', bankAustriaName: 'keep' };
  keys.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of keys)
    assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.ersteName, 'keep');
  assert.equal(out.bawagName, 'keep');
  assert.equal(out.hypoName, 'keep');
  assert.equal(out.bankAustriaName, 'keep');
  assert.equal(out.accountName, 'keep');
  assert.equal(out.erste, 'keep');
  assert.equal(out.bawag, 'keep');
  assert.equal(out.sessionNumber, 'keep');
  for (const k of ['ubsAccount', 'volksbankAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance artikelnummer spaced/
//    joined/hyphenated and artikelnummern plural labels
//    (spülmaschine/waschmaschine/trockner/herd/
//    backofen/geschirrspüler/mikrowelle/
//    kaffeemaschine/staubsauger/bügeleisen/toaster/
//    wasserkocher, gefrierschränke/kühlschränke/
//    gefrierschrank/kühlschrank) leaked whole
//    (gerätenummer held); expresstops/dresses/skirts/
//    pants/jeans/shirts/sweaters/coats/shoes/
//    accessories/petite/curvy/maternity/jewelry/bags/
//    swim/sleep/blazers/jackets leaked scheme-less
//    (jjilltops/talbotstops held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} artikelnummer`,
      `${a}artikelnummer`, `${a}-artikelnummer`,
      `${a} artikelnummern`, `${a}artikelnummern`,
      `${a}-artikelnummern`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('spülmaschine artikelnummer is required'),
    'spülmaschine artikelnummer is required');
  for (const t of ['spülmaschine gerätenummer',
    'kühlschrank gerätenummer'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)), t);
  const hosts = ['expresstops.com/abdo',
    'expressdresses.com/abdo', 'expressskirts.com/abdo',
    'expresspants.com/abdo', 'expressjeans.com/abdo',
    'expressshirts.com/abdo', 'expresssweaters.com/abdo',
    'expresscoats.com/abdo', 'expressshoes.com/abdo',
    'expressaccessories.com/abdo',
    'expresspetite.com/abdo', 'expresscurvy.com/abdo',
    'expressmaternity.com/abdo', 'expressjewelry.com/abdo',
    'expressbags.com/abdo', 'expressswim.com/abdo',
    'expresssleep.com/abdo', 'expressblazers.com/abdo',
    'expressjackets.com/abdo',
    // neighbors already covered
    'jjilltops.com/abdo', 'talbotstops.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope خمسون/
//    خمسين يوما, fifty days, fünfzig Tage undefined
//    (تسعة وأربعون يوما / forty nine days held).
{
  const full = ['خمسون يوما', 'خمسين يوما',
    'fifty days', 'fifty-days', 'fünfzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('تسعة وأربعون يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('forty nine days'), 'full_day');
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
//    المقررات التعليمية never matched
//    (مصاريف المحاضرات التعليمية already matched).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases = ['مصاريف المقررات التعليمية',
    'تكاليف المقررات التعليمية',
    'نفقات المقررات التعليمية',
    'مصروفات المقررات التعليمية'];
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المحاضرات التعليمية'));
}

// 6) CSV: Mongolian digits U+1810–1819 (next digit
//    script after Khmer) hid a leading formula
//    starter. ICS: unassigned tail after Symbols for
//    Legacy Computing, U+1FC00–U+1FFFD, survived as
//    blank spoofing (assigned U+1FBFA stays,
//    U+1FBFF already stripped).
{
  for (let cp = 0x1810; cp <= 0x1819; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0x1FC00, 0x1FC01, 0x1FD00, 0x1FE00,
    0x1FF00, 0x1FFFD, 0x1FBFF])
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  const d = String.fromCodePoint(0x1FBFA);
  assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, '1fbfa');
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: garlic soup/salad/sauce/juice,
//    grilled/dried/baby/boiled/steamed/baked/mashed
//    garlic; fresh onion, onion soup/salad/sauce/
//    juice, grilled/roasted/dried/baby/boiled/
//    steamed/baked/mashed onion typed plain read as
//    wrong password (🧄 garlic/fresh garlic,
//    🧅 onion held).
{
  const words: Array<[string, string]> = [
    ['🧄', 'garlic soup'], ['🧄', 'garlic salad'],
    ['🧄', 'garlic sauce'], ['🧄', 'garlic juice'],
    ['🧄', 'grilled garlic'], ['🧄', 'dried garlic'],
    ['🧄', 'baby garlic'], ['🧄', 'boiled garlic'],
    ['🧄', 'steamed garlic'], ['🧄', 'baked garlic'],
    ['🧄', 'mashed garlic'],
    ['🧅', 'fresh onion'], ['🧅', 'onion soup'],
    ['🧅', 'onion salad'], ['🧅', 'onion sauce'],
    ['🧅', 'onion juice'], ['🧅', 'grilled onion'],
    ['🧅', 'roasted onion'], ['🧅', 'dried onion'],
    ['🧅', 'baby onion'], ['🧅', 'boiled onion'],
    ['🧅', 'steamed onion'], ['🧅', 'baked onion'],
    ['🧅', 'mashed onion'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🧄', 'garlic'],
    ['🧄', 'fresh garlic'],
    ['🧅', 'onion']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت حلول الدجى, عند/مع حلول دجى, في حلول
//    الدجى, في/عند/وقت الدجى, bare الدجى/دجى
//    fell back to "now" (PM-ish, like عند حلول
//    الظلمة). Neighbors held. Impossible forms
//    must still fall back.
{
  const fb = 12345;
  const duja = ['حلول الدجى', 'وقت حلول الدجى',
    'عند حلول دجى', 'مع حلول دجى',
    'في حلول الدجى', 'في الدجى',
    'عند الدجى', 'وقت الدجى', 'الدجى', 'دجى'];
  for (const s of duja) {
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`21.12.2025 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`2025-12-21 12:30 ${s}`, fb),
      new Date(2025, 11, 21, 12, 30).getTime(), s);
  }
  for (const s of ['عند حلول الدجى', 'مع حلول الدجى',
    'عند حلول الظلمة'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول الدجى', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 دجى', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round100SettingsMcp20261221: all checks passed');
