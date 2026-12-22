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

/** Review23 ROUND96 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round96SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: folder permanently removed,
//    folders permanently deleted/removed/erased/wiped,
//    تم مسح/مسح المجلد نهائيا and kin restored live
//    (folder permanently deleted, تم حذف المجلد نهائيا,
//    file permanently deleted held); extended-term/
//    extended term daughter/son/child/husband/wife/
//    spouse/partner/mother-in-law/father-in-law/
//    tochter/sohn/kind/schwiegermutter/
//    schwiegervater leave, إجازة الابنة/الابن/الزوج/
//    الزوجة/الحماة/الحمو طويلة restored active
//    (extended-term aunt leave, إجازة العمة طويلة
//    held). Mirrored hod.
{
  const deleted = ['folder permanently removed',
    'folders permanently deleted',
    'folders permanently removed',
    'folders permanently erased',
    'folders permanently wiped',
    'تم مسح المجلد نهائيا', 'مسح المجلد نهائيا',
    'المجلد ممسوح نهائيا', 'تم إتلاف المجلد نهائيا',
    'تم محو المجلد نهائيا',
    'تم حذف المجلد نهائياً', 'حذف المجلد نهائياً',
    'المجلد محذوف نهائياً'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['extended-term daughter leave',
    'extended term daughter leave',
    'extended-term son leave',
    'extended term son leave',
    'extended-term child leave',
    'extended term child leave',
    'extended-term husband leave',
    'extended term husband leave',
    'extended-term wife leave',
    'extended term wife leave',
    'extended-term spouse leave',
    'extended term spouse leave',
    'extended-term partner leave',
    'extended term partner leave',
    'extended-term mother-in-law leave',
    'extended term mother-in-law leave',
    'extended-term father-in-law leave',
    'extended term father-in-law leave',
    'extended-term tochter leave',
    'extended term tochter leave',
    'extended-term sohn leave',
    'extended term sohn leave',
    'extended-term kind leave',
    'extended term kind leave',
    'extended-term schwiegermutter leave',
    'extended term schwiegermutter leave',
    'extended-term schwiegervater leave',
    'extended term schwiegervater leave',
    'إجازة الابنة طويلة', 'إجازة الابن طويلة',
    'إجازة الزوج طويلة', 'إجازة الزوجة طويلة',
    'إجازة الحماة طويلة', 'إجازة الحمو طويلة'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['folder permanently deleted',
    'تم حذف المجلد نهائيا', 'file permanently deleted',
    'extended-term aunt leave',
    'extended term aunt leave', 'إجازة العمة طويلة'])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'folders permanently deleted' },
      { id: 's2', name: 'B', status: 'المجلد ممسوح نهائيا' },
      { id: 's3', name: 'C', status: 'extended-term daughter leave' },
      { id: 's4', name: 'D', status: 'إجازة الابنة طويلة' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: Dutch-bank abnAmro/rabobank/asnBank/
//    snsBank *Acct/*Number/*AcctNumber/*AcctNo/
//    *BankAccount/*BankAcct/*BankNumber/
//    *BankBankAccount/*BankBankBankAccount and
//    *Netherlands/*NetherlandsAccount/*NetherlandsAcct/
//    *Nederland/*NederlandAccount/*BankNetherlandsAccount
//    kin survived (abnAmro/rabobank *Account held).
//    Plain bank keys and *Name anchored/stay.
{
  const banks = ['abnAmro', 'rabobank', 'asnBank', 'snsBank'];
  const keys: string[] = [];
  for (const b of banks)
    for (const suf of ['Acct', 'Number', 'AcctNumber',
      'AcctNo', 'BankAccount', 'BankAcct', 'BankNumber',
      'BankBankAccount', 'BankBankBankAccount',
      'Netherlands', 'NetherlandsAccount',
      'NetherlandsAcct', 'Nederland',
      'NederlandAccount', 'BankNetherlandsAccount'])
      keys.push(b + suf);
  const obj: any = { name: 'keep', accountName: 'keep',
    abnAmro: 'keep', rabobank: 'keep',
    asnBank: 'keep', snsBank: 'keep',
    sessionNumber: 'keep',
    abnAmroName: 'keep', rabobankName: 'keep',
    asnBankName: 'keep', snsBankName: 'keep' };
  keys.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of keys)
    assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.abnAmroName, 'keep');
  assert.equal(out.rabobankName, 'keep');
  assert.equal(out.asnBankName, 'keep');
  assert.equal(out.snsBankName, 'keep');
  assert.equal(out.accountName, 'keep');
  assert.equal(out.abnAmro, 'keep');
  assert.equal(out.rabobank, 'keep');
  assert.equal(out.asnBank, 'keep');
  assert.equal(out.sessionNumber, 'keep');
  for (const k of ['abnAmroAccount', 'rabobankAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance seriennummer spaced/
//    joined/hyphenated and seriennummern plural labels
//    (spülmaschine/waschmaschine/trockner/herd/
//    backofen/geschirrspüler/mikrowelle/
//    kaffeemaschine/staubsauger/bügeleisen/toaster/
//    wasserkocher, gefrierschränke/kühlschränke/
//    gefrierschrank/kühlschrank) leaked whole
//    (kennung held); anntaylorpants/anntaylorjeans/
//    anntaylorsweaters/anntaylorblazers/
//    anntaylorcoats/anntaylorjackets/anntaylorshoes/
//    anntaylorcurvy/anntaylormaternity/
//    loftaccessories/loftjewelry/loftbags/loftswim/
//    loftsleep leaked scheme-less (lofttops/
//    anntaylortops held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} seriennummer`,
      `${a}seriennummer`, `${a}-seriennummer`,
      `${a} seriennummern`, `${a}seriennummern`,
      `${a}-seriennummern`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('spülmaschine seriennummer is required'),
    'spülmaschine seriennummer is required');
  for (const t of ['spülmaschine kennung',
    'kühlschrank kennung'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)), t);
  const hosts = ['anntaylorpants.com/abdo',
    'anntaylorjeans.com/abdo',
    'anntaylorsweaters.com/abdo',
    'anntaylorblazers.com/abdo',
    'anntaylorcoats.com/abdo',
    'anntaylorjackets.com/abdo',
    'anntaylorshoes.com/abdo',
    'anntaylorcurvy.com/abdo',
    'anntaylormaternity.com/abdo',
    'loftaccessories.com/abdo',
    'loftjewelry.com/abdo', 'loftbags.com/abdo',
    'loftswim.com/abdo', 'loftsleep.com/abdo',
    // neighbors already covered
    'lofttops.com/abdo', 'anntaylortops.com/abdo',
    'loftdresses.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope ستة/سته/
//    ست وأربعون/وأربعين/واربعون/واربعين يوما,
//    forty six days, sechsundvierzig Tage undefined
//    (خمسة وأربعون يوما / forty five days held).
{
  const full = ['ستة وأربعون يوما', 'ستة وأربعين يوما',
    'سته وأربعون يوما', 'سته وأربعين يوما',
    'ستة واربعون يوما', 'ستة واربعين يوما',
    'سته واربعون يوما', 'سته واربعين يوما',
    'ستة وأربعون', 'ست وأربعون يوما',
    'forty six days', 'forty-six days',
    'sechsundvierzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('خمسة وأربعون يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('forty five days'), 'full_day');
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
//    التدريب التعليمي never matched
//    (مصاريف الكورس التعليمي already matched).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases = ['مصاريف التدريب التعليمي',
    'تكاليف التدريب التعليمي',
    'نفقات التدريب التعليمي',
    'مصروفات التدريب التعليمي'];
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الكورس التعليمي'));
}

// 6) CSV: Lao digits U+0ED0–0ED9 (next digit
//    script after Thai) hid a leading formula
//    starter. ICS: Alchemical/Geometric unassigned
//    gaps U+1F777–1F77A, U+1F7DA–1F7DF,
//    U+1F7EC–1F7EF, U+1F7F1–1F7FF survived as
//    blank spoofing (assigned U+1F776/U+1F77B/
//    U+1F7D9/U+1F7E0/U+1F7EB/U+1F7F0/U+1F800 stay).
{
  for (let cp = 0x0ED0; cp <= 0x0ED9; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0x1F777, 0x1F778, 0x1F779, 0x1F77A,
    0x1F7DA, 0x1F7DC, 0x1F7DF, 0x1F7EC, 0x1F7EE,
    0x1F7EF, 0x1F7F1, 0x1F7F8, 0x1F7FF])
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  for (const cp of [0x1F776, 0x1F77B, 0x1F7D9, 0x1F7E0,
    0x1F7EB, 0x1F7F0, 0x1F800]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`,
      cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: fresh/frozen/green/sweet/split/
//    snow/sugar snap/garden peas, pea soup/shoots;
//    fresh/sliced/dried/cooked/grilled/button/
//    portobello/shiitake/cremini/white/brown
//    mushroom, mushroom cap(s)/stem(s)/soup/sauce
//    typed plain read as wrong password (🫛 peas,
//    🍄 mushroom/mushrooms held).
{
  const words: Array<[string, string]> = [
    ['🫛', 'fresh peas'], ['🫛', 'frozen peas'],
    ['🫛', 'green peas'], ['🫛', 'sweet peas'],
    ['🫛', 'split peas'], ['🫛', 'snow peas'],
    ['🫛', 'sugar snap peas'], ['🫛', 'garden peas'],
    ['🫛', 'pea soup'], ['🫛', 'pea shoots'],
    ['🍄', 'fresh mushroom'], ['🍄', 'sliced mushroom'],
    ['🍄', 'dried mushroom'], ['🍄', 'cooked mushroom'],
    ['🍄', 'grilled mushroom'], ['🍄', 'button mushroom'],
    ['🍄', 'portobello mushroom'],
    ['🍄', 'shiitake mushroom'],
    ['🍄', 'cremini mushroom'], ['🍄', 'white mushroom'],
    ['🍄', 'brown mushroom'], ['🍄', 'mushroom cap'],
    ['🍄', 'mushroom caps'], ['🍄', 'mushroom stem'],
    ['🍄', 'mushroom stems'], ['🍄', 'mushroom soup'],
    ['🍄', 'mushroom sauce'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🫛', 'peas'],
    ['🍄', 'mushroom'], ['🍄', 'mushrooms']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت حلول الظلام, عند/مع حلول ظلام, في حلول
//    الظلام, في/عند/وقت الظلام, bare الظلام/ظلام
//    fell back to "now" (PM-ish, like عند حلول
//    الظلام). Neighbors held. Impossible forms
//    must still fall back.
{
  const fb = 12345;
  const zalam = ['حلول الظلام', 'وقت حلول الظلام',
    'عند حلول ظلام', 'مع حلول ظلام',
    'في حلول الظلام', 'في الظلام',
    'عند الظلام', 'وقت الظلام', 'الظلام', 'ظلام'];
  for (const s of zalam) {
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`21.12.2025 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`2025-12-21 12:30 ${s}`, fb),
      new Date(2025, 11, 21, 12, 30).getTime(), s);
  }
  for (const s of ['عند حلول الظلام', 'مع حلول الظلام',
    'عند حلول العتمة'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول الظلام', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 ظلام', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round96SettingsMcp20261221: all checks passed');
