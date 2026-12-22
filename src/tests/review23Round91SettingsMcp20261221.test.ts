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

/** Review23 ROUND91 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round91SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: entry/entries permanently
//    deleted/removed/erased/wiped, تم حذف/حذف القيد
//    نهائيا and kin restored live (record permanently
//    deleted, تم حذف السجل نهائيا held); extended-term/
//    extended term paternity/father/vaterurlaub/
//    vaterschaftsurlaub leave, إجازة أب/الأب طويلة/
//    ممتدة/طويلة الأمد restored active (extended
//    paternity/father leave held). Mirrored hod.
{
  const deleted = ['entry permanently deleted',
    'entry permanently removed',
    'entry permanently erased',
    'entry permanently wiped',
    'entries permanently deleted',
    'entries permanently removed',
    'تم حذف القيد نهائيا', 'حذف القيد نهائيا',
    'القيد محذوف نهائيا', 'تم مسح القيد نهائيا',
    'مسح القيد نهائيا', 'القيد ممسوح نهائيا',
    'تم إتلاف القيد نهائيا', 'تم محو القيد نهائيا',
    'إغلاق القيد نهائيا',
    'تم حذف القيد نهائياً', 'حذف القيد نهائياً',
    'القيد محذوف نهائياً'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['extended-term paternity leave',
    'extended term paternity leave',
    'extended-term father leave',
    'extended term father leave',
    'extended-term vaterurlaub',
    'extended term vaterurlaub',
    'extended-term vaterschaftsurlaub',
    'extended term vaterschaftsurlaub',
    'إجازة أب طويلة', 'إجازة أب ممتدة',
    'إجازة الأب طويلة', 'إجازة أب طويلة الأمد',
    'إجازة الأب طويلة الأمد', 'إجازة أب',
    'اجازة اب طويلة'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['record permanently deleted',
    'تم حذف السجل نهائيا', 'extended paternity leave',
    'extended father leave', 'paternity leave'])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'entry permanently deleted' },
      { id: 's2', name: 'B', status: 'تم حذف القيد نهائيا' },
      { id: 's3', name: 'C', status: 'extended-term paternity leave' },
      { id: 's4', name: 'D', status: 'إجازة أب طويلة' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: fabEgypt/aaibEgypt (plus misr/ahly/
//    alahly/bankmisr Egypt) plain and *Account/*Acct/
//    *Number/*BankAccount kin, and triple-bank
//    misrBankBankBankAccount kin, survived
//    (fabAccount/misrBankBankAccount held). Plain
//    bank keys and *Name anchored/stay.
{
  const keys = ['fabEgypt', 'aaibEgypt', 'misrEgypt',
    'ahlyEgypt', 'alahlyEgypt', 'bankMisrEgypt',
    'fabEgyptAccount', 'aaibEgyptAccount',
    'fabEgyptAcct', 'fabEgyptNumber',
    'fabEgyptBankAccount', 'aaibEgyptBankAccount',
    'alahlyEgyptAccount', 'bankMisrEgyptAccount',
    'misrEgyptBankAccount',
    'misrBankBankBankAccount',
    'ahlyBankBankBankAccount',
    'aaibBankBankBankAccount',
    'fabBankBankBankAccount',
    'misrBankBankBankAcct', 'misrBankBankBankNumber',
    'cibBankBankBankAccount', 'qnbBankBankBankAccount',
    'nbeBankBankBankAccount',
    'banqueMisrBankBankBankAccount'];
  const obj: any = { name: 'keep', accountName: 'keep',
    misr: 'keep', ahly: 'keep', fab: 'keep',
    sessionNumber: 'keep', fabEgyptName: 'keep',
    aaibEgyptName: 'keep', misrName: 'keep' };
  keys.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of keys)
    assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.fabEgyptName, 'keep');
  assert.equal(out.aaibEgyptName, 'keep');
  assert.equal(out.misrName, 'keep');
  assert.equal(out.accountName, 'keep');
  assert.equal(out.misr, 'keep');
  assert.equal(out.fab, 'keep');
  assert.equal(out.sessionNumber, 'keep');
  for (const k of ['fabAccount', 'misrBankBankAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance kennzahl/entsperrpin/
//    pin-nummer/pin nummer/code nummer labels
//    (spülmaschine/waschmaschine/trockner/herd/
//    backofen/geschirrspüler/mikrowelle/
//    kaffeemaschine/staubsauger/bügeleisen/toaster/
//    wasserkocher, gefrierschränke kennzahl,
//    gefrierschrank-kennzahl) leaked whole
//    (gefrierschrank/kühlschrank kennzahl held);
//    loft-clearance/ann-taylor-clearance/ann taylor
//    clearance/loft clearance/anntaylor-clearance/
//    loftclearancestore and loft-sale/loftsale/
//    anntaylorsale/ann-taylor-sale/loftstore/
//    anntaylorstore leaked scheme-less
//    (loftclearance/anntaylorclearance/loft held).
{
  for (const t of ['spülmaschine kennzahl',
    'spülmaschinen kennzahl', 'waschmaschine kennzahl',
    'waschmaschinen kennzahl', 'trockner kennzahl',
    'herd kennzahl', 'backofen kennzahl',
    'geschirrspüler kennzahl', 'mikrowelle kennzahl',
    'kaffeemaschine kennzahl', 'staubsauger kennzahl',
    'bügeleisen kennzahl', 'toaster kennzahl',
    'wasserkocher kennzahl',
    'spülmaschine entsperrpin',
    'waschmaschine entsperrpin',
    'trockner entsperrpin', 'herd entsperrpin',
    'backofen entsperrpin',
    'geschirrspüler entsperrpin',
    'spülmaschine pin-nummer',
    'waschmaschine pin nummer',
    'trockner code nummer', 'herd pin-nummer',
    'backofen pin nummer',
    'geschirrspüler code nummer',
    'gefrierschränke kennzahl',
    'gefrierschrank-kennzahl'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
      `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('spülmaschine kennzahl is required'),
    'spülmaschine kennzahl is required');
  for (const t of ['gefrierschrank kennzahl',
    'kühlschrank kennzahl'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)), t);
  const hosts = ['loft-clearance.com/abdo',
    'ann-taylor-clearance.com/abdo',
    'ann taylor clearance.com/abdo',
    'loft clearance.com/abdo',
    'anntaylor-clearance.com/abdo',
    'loftclearancestore.com/abdo',
    'loft-sale.com/abdo', 'loftsale.com/abdo',
    'anntaylorsale.com/abdo',
    'ann-taylor-sale.com/abdo',
    'loftstore.com/abdo', 'anntaylorstore.com/abdo',
    // neighbors already covered
    'loftclearance.com/abdo',
    'anntaylorclearance.com/abdo', 'loft.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope واحد
//    وأربعون/وأربعين/واربعون/واربعين يوما, forty one
//    days, einundvierzig Tage undefined (أربعون يوما /
//    forty days already held).
{
  const full = ['واحد وأربعون يوما', 'واحد وأربعين يوما',
    'واحد واربعون يوما', 'واحد واربعين يوما',
    'forty one days', 'forty-one days',
    'einundvierzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('أربعون يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('forty days'), 'full_day');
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
//    المادة التعليمية/الدورة التعليمية never matched
//    (مصاريف المادة التدريبية already matched).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases = ['مصاريف المادة التعليمية',
    'تكاليف المادة التعليمية',
    'نفقات المادة التعليمية',
    'مصروفات المادة التعليمية',
    'مصاريف الدورة التعليمية',
    'تكاليف الدورة التعليمية',
    'نفقات الدورة التعليمية',
    'مصروفات الدورة التعليمية'];
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف المادة التدريبية'));
}

// 6) CSV: Oriya digits U+0B66–0B6F (next digit
//    script after Devanagari) split the row unquoted
//    into a fresh formula cell / hid a leading
//    formula starter. ICS: Mahjong gap U+1F02C–1F02F
//    and Domino tail gap U+1F094–1F09F survived as
//    blank spoofing (assigned U+1F02B/U+1F030/
//    U+1F093/U+1F0A0 stay).
{
  for (let cp = 0x0B66; cp <= 0x0B6F; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0x1F02C, 0x1F02D, 0x1F02E, 0x1F02F,
    0x1F094, 0x1F098, 0x1F09F])
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  for (const cp of [0x1F02B, 0x1F030, 0x1F093, 0x1F0A0]) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${d}b`), `a${d}b`,
      cp.toString(16));
  }
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: red/yellow/orange/sweet/
//    stuffed/roasted/fresh pepper, pepper slice(s),
//    chili pepper(s), red/green/hot/dried/fresh
//    chili, chili slice(s), chilis/chillies/chile(s),
//    jalapeno typed plain read as wrong password
//    (🫑 pepper/bell pepper, 🌶 chili/chilli held).
{
  const words: Array<[string, string]> = [
    ['🫑', 'red pepper'], ['🫑', 'yellow pepper'],
    ['🫑', 'orange pepper'], ['🫑', 'sweet pepper'],
    ['🫑', 'stuffed pepper'], ['🫑', 'roasted pepper'],
    ['🫑', 'fresh pepper'], ['🫑', 'pepper slice'],
    ['🫑', 'pepper slices'], ['🫑', 'red bell pepper'],
    ['🫑', 'bell pepper slices'],
    ['🌶', 'chili pepper'], ['🌶', 'chili peppers'],
    ['🌶', 'chilli pepper'], ['🌶', 'red chili'],
    ['🌶', 'green chili'], ['🌶', 'hot chili'],
    ['🌶', 'dried chili'], ['🌶', 'fresh chili'],
    ['🌶', 'chili slice'], ['🌶', 'chili slices'],
    ['🌶', 'chilis'], ['🌶', 'chillies'],
    ['🌶', 'chile'], ['🌶', 'chiles'],
    ['🌶', 'jalapeno'], ['🌶', 'jalapeño'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🫑', 'pepper'],
    ['🫑', 'bell pepper'], ['🌶', 'chili'],
    ['🌶', 'chilli']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts عند/مع
//    حلول الشروق, حلول/في/وقت حلول الشروق, عند/مع
//    حلول شروق, في حلول الشروق, bare شروق fell back
//    to "now" (AM-ish, like الشروق/عند الشروق).
//    Neighbors held. Impossible forms must still
//    fall back.
{
  const fb = 12345;
  const sunrise = ['عند حلول الشروق', 'مع حلول الشروق',
    'حلول الشروق', 'في الشروق', 'وقت حلول الشروق',
    'عند حلول شروق', 'مع حلول شروق',
    'في حلول الشروق', 'شروق'];
  for (const s of sunrise) {
    assert.equal(parseUpdatedAt(`2025-12-21 6:30 ${s}`, fb),
      new Date(2025, 11, 21, 6, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`21.12.2025 6:30 ${s}`, fb),
      new Date(2025, 11, 21, 6, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`2025-12-21 12:30 ${s}`, fb),
      new Date(2025, 11, 21, 0, 30).getTime(), s);
  }
  for (const s of ['الشروق', 'عند الشروق', 'مع الشروق',
    'عند حلول الفجر'])
    assert.equal(parseUpdatedAt(`2025-12-21 6:30 ${s}`, fb),
      new Date(2025, 11, 21, 6, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 عند حلول الشروق', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 شروق', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round91SettingsMcp20261221: all checks passed');
