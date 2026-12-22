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

/** Review23 ROUND97 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round97SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: attachment/attachments
//    permanently deleted/removed/erased/wiped,
//    تم حذف/مسح المرفق نهائيا and kin restored live
//    (folder permanently deleted, تم حذف المجلد
//    نهائيا held); extended-term/extended term
//    granddaughter/grandson/grandchild/
//    brother-in-law/sister-in-law/enkelin/enkel/
//    schwager/schwägerin leave, إجازة الحفيدة/
//    الحفيد/الصهر طويلة restored active
//    (extended-term daughter leave, إجازة الابنة
//    طويلة held). Mirrored hod.
{
  const deleted = ['attachment permanently deleted',
    'attachment permanently removed',
    'attachment permanently erased',
    'attachment permanently wiped',
    'attachments permanently deleted',
    'attachments permanently removed',
    'attachments permanently erased',
    'attachments permanently wiped',
    'تم حذف المرفق نهائيا', 'حذف المرفق نهائيا',
    'المرفق محذوف نهائيا', 'تم مسح المرفق نهائيا',
    'مسح المرفق نهائيا', 'المرفق ممسوح نهائيا',
    'تم إتلاف المرفق نهائيا', 'تم محو المرفق نهائيا',
    'إغلاق المرفق نهائيا',
    'تم حذف المرفق نهائياً', 'حذف المرفق نهائياً',
    'المرفق محذوف نهائياً'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['extended-term granddaughter leave',
    'extended term granddaughter leave',
    'extended-term grandson leave',
    'extended term grandson leave',
    'extended-term grandchild leave',
    'extended term grandchild leave',
    'extended-term brother-in-law leave',
    'extended term brother-in-law leave',
    'extended-term sister-in-law leave',
    'extended term sister-in-law leave',
    'extended-term enkelin leave',
    'extended term enkelin leave',
    'extended-term enkel leave',
    'extended term enkel leave',
    'extended-term schwager leave',
    'extended term schwager leave',
    'extended-term schwägerin leave',
    'extended term schwägerin leave',
    'إجازة الحفيدة طويلة', 'إجازة الحفيد طويلة',
    'إجازة الصهر طويلة'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['folder permanently deleted',
    'تم حذف المجلد نهائيا', 'file permanently deleted',
    'extended-term daughter leave',
    'extended term daughter leave', 'إجازة الابنة طويلة'])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'attachment permanently deleted' },
      { id: 's2', name: 'B', status: 'المرفق محذوف نهائيا' },
      { id: 's3', name: 'C', status: 'extended-term granddaughter leave' },
      { id: 's4', name: 'D', status: 'إجازة الحفيدة طويلة' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: Belgian-bank kbc/belfius/argenta/
//    crelan *Acct/*Number/*AcctNumber/*AcctNo/
//    *BankAccount/*BankAcct/*BankNumber/
//    *BankBankAccount/*BankBankBankAccount and
//    *Belgium/*BelgiumAccount/*BelgiumAcct/
//    *Belgique/*BelgiqueAccount/*BankBelgiumAccount
//    kin survived (kbc/belfius *Account held).
//    Plain bank keys and *Name anchored/stay.
{
  const banks = ['kbc', 'belfius', 'argenta', 'crelan'];
  const keys: string[] = [];
  for (const b of banks)
    for (const suf of ['Acct', 'Number', 'AcctNumber',
      'AcctNo', 'BankAccount', 'BankAcct', 'BankNumber',
      'BankBankAccount', 'BankBankBankAccount',
      'Belgium', 'BelgiumAccount', 'BelgiumAcct',
      'Belgique', 'BelgiqueAccount',
      'BankBelgiumAccount'])
      keys.push(b + suf);
  const obj: any = { name: 'keep', accountName: 'keep',
    kbc: 'keep', belfius: 'keep',
    argenta: 'keep', crelan: 'keep',
    sessionNumber: 'keep',
    kbcName: 'keep', belfiusName: 'keep',
    argentaName: 'keep', crelanName: 'keep' };
  keys.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of keys)
    assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.kbcName, 'keep');
  assert.equal(out.belfiusName, 'keep');
  assert.equal(out.argentaName, 'keep');
  assert.equal(out.crelanName, 'keep');
  assert.equal(out.accountName, 'keep');
  assert.equal(out.kbc, 'keep');
  assert.equal(out.belfius, 'keep');
  assert.equal(out.sessionNumber, 'keep');
  for (const k of ['kbcAccount', 'belfiusAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance typennummer spaced/
//    joined/hyphenated and typennummern plural labels
//    (spülmaschine/waschmaschine/trockner/herd/
//    backofen/geschirrspüler/mikrowelle/
//    kaffeemaschine/staubsauger/bügeleisen/toaster/
//    wasserkocher, gefrierschränke/kühlschränke/
//    gefrierschrank/kühlschrank) leaked whole
//    (seriennummer held); talbotstops/dresses/
//    skirts/pants/jeans/sweaters/coats/shoes/
//    accessories, chicostops/dresses/skirts/pants/
//    jeans leaked scheme-less (anntaylorpants/
//    loftaccessories held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} typennummer`,
      `${a}typennummer`, `${a}-typennummer`,
      `${a} typennummern`, `${a}typennummern`,
      `${a}-typennummern`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('spülmaschine typennummer is required'),
    'spülmaschine typennummer is required');
  for (const t of ['spülmaschine seriennummer',
    'kühlschrank seriennummer'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)), t);
  const hosts = ['talbotstops.com/abdo',
    'talbotsdresses.com/abdo', 'talbotsskirts.com/abdo',
    'talbotspants.com/abdo', 'talbotsjeans.com/abdo',
    'talbotssweaters.com/abdo', 'talbotscoats.com/abdo',
    'talbotsshoes.com/abdo',
    'talbotsaccessories.com/abdo',
    'chicostops.com/abdo', 'chicosdresses.com/abdo',
    'chicosskirts.com/abdo', 'chicospants.com/abdo',
    'chicosjeans.com/abdo',
    // neighbors already covered
    'anntaylorpants.com/abdo', 'loftaccessories.com/abdo',
    'lofttops.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope سبعة/سبعه/
//    سبع وأربعون/وأربعين/واربعون/واربعين يوما,
//    forty seven days, siebenundvierzig Tage
//    undefined (ستة وأربعون يوما / forty six days
//    held).
{
  const full = ['سبعة وأربعون يوما', 'سبعة وأربعين يوما',
    'سبعه وأربعون يوما', 'سبعه وأربعين يوما',
    'سبعة واربعون يوما', 'سبعة واربعين يوما',
    'سبعه واربعون يوما', 'سبعه واربعين يوما',
    'سبعة وأربعون', 'سبع وأربعون يوما',
    'forty seven days', 'forty-seven days',
    'siebenundvierzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('ستة وأربعون يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('forty six days'), 'full_day');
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
//    الدروس التعليمية never matched
//    (مصاريف التدريب التعليمي already matched).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases = ['مصاريف الدروس التعليمية',
    'تكاليف الدروس التعليمية',
    'نفقات الدروس التعليمية',
    'مصروفات الدروس التعليمية'];
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف التدريب التعليمي'));
}

// 6) CSV: Tibetan digits U+0F20–0F29 (next digit
//    script after Lao) hid a leading formula
//    starter. ICS: Supplemental Arrows-C unassigned
//    gaps U+1F80C–1F80F, U+1F848–1F84F,
//    U+1F85A–1F85F, U+1F888–1F88F, U+1F8AE–1F8AF,
//    U+1F8B2–1F8FF survived as blank spoofing
//    (assigned U+1F800/U+1F80B/U+1F810/U+1F847/
//    U+1F859/U+1F887/U+1F8AD/U+1F8B1 stay).
{
  for (let cp = 0x0F20; cp <= 0x0F29; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0x1F80C, 0x1F80F, 0x1F848, 0x1F84F,
    0x1F85A, 0x1F85F, 0x1F888, 0x1F88F, 0x1F8AE,
    0x1F8AF, 0x1F8B2, 0x1F8C0, 0x1F8FF])
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  for (const cp of [0x1F800, 0x1F80B, 0x1F810, 0x1F847,
    0x1F859, 0x1F887, 0x1F8AD, 0x1F8B1]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`,
      cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: fresh/sliced/cooked/grilled/
//    roasted/dried/pickled/baby eggplant, eggplant
//    soup/salad/sauce/slices; sliced/cooked/grilled/
//    dried/pickled/baby bell pepper, bell pepper
//    soup/salad/sauce typed plain read as wrong
//    password (🍆 eggplant, 🫑 bell pepper/red bell
//    pepper held).
{
  const words: Array<[string, string]> = [
    ['🍆', 'fresh eggplant'], ['🍆', 'sliced eggplant'],
    ['🍆', 'cooked eggplant'], ['🍆', 'grilled eggplant'],
    ['🍆', 'roasted eggplant'], ['🍆', 'dried eggplant'],
    ['🍆', 'pickled eggplant'], ['🍆', 'baby eggplant'],
    ['🍆', 'eggplant soup'], ['🍆', 'eggplant salad'],
    ['🍆', 'eggplant sauce'], ['🍆', 'eggplant slices'],
    ['🫑', 'sliced bell pepper'],
    ['🫑', 'cooked bell pepper'],
    ['🫑', 'grilled bell pepper'],
    ['🫑', 'dried bell pepper'],
    ['🫑', 'pickled bell pepper'],
    ['🫑', 'baby bell pepper'],
    ['🫑', 'bell pepper soup'],
    ['🫑', 'bell pepper salad'],
    ['🫑', 'bell pepper sauce'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🍆', 'eggplant'],
    ['🫑', 'bell pepper'],
    ['🫑', 'red bell pepper']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت حلول الشفق, عند/مع حلول شفق, في حلول
//    الشفق, في/عند/وقت الشفق, bare الشفق/شفق
//    fell back to "now" (PM-ish, like عند حلول
//    الشفق). Neighbors held. Impossible forms
//    must still fall back.
{
  const fb = 12345;
  const shafaq = ['حلول الشفق', 'وقت حلول الشفق',
    'عند حلول شفق', 'مع حلول شفق',
    'في حلول الشفق', 'في الشفق',
    'عند الشفق', 'وقت الشفق', 'الشفق', 'شفق'];
  for (const s of shafaq) {
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`21.12.2025 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`2025-12-21 12:30 ${s}`, fb),
      new Date(2025, 11, 21, 12, 30).getTime(), s);
  }
  for (const s of ['عند حلول الشفق', 'مع حلول الشفق',
    'عند حلول الظلام'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول الشفق', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 شفق', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round97SettingsMcp20261221: all checks passed');
