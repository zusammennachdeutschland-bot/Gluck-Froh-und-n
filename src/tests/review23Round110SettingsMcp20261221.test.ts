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

/** Review23 ROUND110 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round110SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: album/albums/playlist/
//    playlists permanently deleted/removed/erased/
//    wiped restored live (video/photo/story held);
//    extended-term/extended term godfather/
//    godmother/godparent/godparents/pate/patin/
//    paten/taufpate/taufpatin leave, إجازة زوج
//    حفيدة حفيدة حفيدة/زوجة حفيد حفيد حفيد
//    العم/العمة/الخال/الخالة طويلة restored active
//    (extended-term godchild leave, إجازة زوج
//    حفيدة حفيدة العم طويلة held). Mirrored hod.
{
  const deleted: string[] = [];
  for (const n of ['album', 'albums', 'playlist', 'playlists'])
    for (const v of ['deleted', 'removed', 'erased', 'wiped'])
      deleted.push(`${n} permanently ${v}`);
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  const leave: string[] = [];
  for (const k of ['godfather', 'godmother', 'godparent',
    'godparents', 'pate', 'patin', 'paten',
    'taufpate', 'taufpatin'])
    for (const p of ['extended-term', 'extended term'])
      leave.push(`${p} ${k} leave`);
  for (const g of ['زوج حفيدة حفيدة حفيدة', 'زوجة حفيد حفيد حفيد'])
    for (const r of ['العم', 'العمة', 'الخال', 'الخالة'])
      leave.push(`إجازة ${g} ${r} طويلة`);
  for (const s of leave)
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const s of ['video permanently deleted',
    'photo permanently deleted',
    'story permanently deleted',
    'extended-term godchild leave',
    'إجازة زوج حفيدة حفيدة العم طويلة'])
    assert.equal(
      normalizeArchivedState({ status: s }).archived
        || normalizeArchivedState({ status: s }).deleted, true, s);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  assert.equal(normalizeArchivedState({ status: 'urlaub' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'album permanently deleted' },
      { id: 's2', name: 'B', status: 'playlists permanently wiped' },
      { id: 's3', name: 'C', status: 'extended-term godmother leave' },
      { id: 's4', name: 'D', status: 'إجازة زوجة حفيد حفيد حفيد الخالة طويلة' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted),
    [true, true, false, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(v.data.students[3].status, 'archived');
}

// 2) MCP keys: Lebanese blombank/audi/byblos/
//    fransabank *Account/*Acct/*Number/*AcctNumber/
//    *AcctNo/*BankAccount/*BankAcct/*BankNumber/
//    *BankBankAccount/*BankBankBankAccount and
//    blombank/audi/byblos/fransabank/bankaudi
//    *Lebanon/*LebanonAccount/*LebanonAcct/
//    *Lebanese/*LebaneseAccount/*BankLebanonAccount
//    kin survived (bankofcyprus *Account held).
//    Plain bank keys and *Name anchored/stay.
{
  const banks = ['blombank', 'audi', 'byblos', 'fransabank'];
  const keys: string[] = [];
  for (const b of banks)
    for (const suf of ['Account', 'Acct', 'Number',
      'AcctNumber', 'AcctNo', 'BankAccount',
      'BankAcct', 'BankNumber', 'BankBankAccount',
      'BankBankBankAccount'])
      keys.push(b + suf);
  for (const b of [...banks, 'bankaudi'])
    for (const suf of ['Lebanon', 'LebanonAccount',
      'LebanonAcct', 'Lebanese', 'LebaneseAccount',
      'BankLebanonAccount'])
      keys.push(b + suf);
  const obj: any = { name: 'keep', accountName: 'keep',
    blombank: 'keep', audi: 'keep',
    byblos: 'keep', fransabank: 'keep',
    bankaudi: 'keep', sessionNumber: 'keep',
    blombankName: 'keep', audiName: 'keep',
    byblosName: 'keep', fransabankName: 'keep',
    bankaudiName: 'keep' };
  keys.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of keys)
    assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.blombankName, 'keep');
  assert.equal(out.audiName, 'keep');
  assert.equal(out.byblosName, 'keep');
  assert.equal(out.fransabankName, 'keep');
  assert.equal(out.bankaudiName, 'keep');
  assert.equal(out.accountName, 'keep');
  assert.equal(out.blombank, 'keep');
  assert.equal(out.bankaudi, 'keep');
  assert.equal(out.sessionNumber, 'keep');
  for (const k of ['bankofcyprusAccount', 'hellenicAccount'])
    assert.ok(!(k in stripCreds({ [k]: 'x' })), k);
}

// 3) MCP free text: appliance mitgliedsnummer
//    joined/hyphenated and mitgliedsnummern plural
//    labels leaked whole (spaced mitgliedsnummer
//    and kundennummer held); abercrombiekids/baby/
//    women/men/girls/boys and hollisterkids/baby/
//    women/men/girls/boys leaked scheme-less
//    (athletakids/jcrewkids held).
{
  const apps = ['spülmaschine', 'spülmaschinen',
    'waschmaschine', 'waschmaschinen', 'trockner',
    'herd', 'backofen', 'geschirrspüler', 'mikrowelle',
    'kaffeemaschine', 'kaffeemaschinen', 'staubsauger',
    'bügeleisen', 'toaster', 'wasserkocher',
    'gefrierschränke', 'kühlschränke',
    'gefrierschrank', 'kühlschrank'];
  for (const a of apps)
    for (const t of [`${a} mitgliedsnummer`,
      `${a}mitgliedsnummer`, `${a}-mitgliedsnummer`,
      `${a} mitgliedsnummern`, `${a}mitgliedsnummern`,
      `${a}-mitgliedsnummern`])
      assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
        `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('spülmaschine mitgliedsnummer is required'),
    'spülmaschine mitgliedsnummer is required');
  for (const t of ['spülmaschine kundennummer',
    'kühlschrank vertragsnummer'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)), t);
  const hosts: string[] = [];
  for (const p of ['abercrombie', 'hollister'])
    for (const s of ['kids', 'baby', 'women', 'men', 'girls', 'boys'])
      hosts.push(`${p}${s}.com/abdo`);
  hosts.push('athletakids.com/abdo',
    'jcrewkids.com/abdo', 'oldnavykids.com/abdo');
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading +
//    backup sanitizeSchoolSettings): scope ستين/
//    ستون يوما, ستين, ستون, sixty days,
//    sechzig Tage undefined (تسعة وخمسون يوما /
//    fifty nine days held).
{
  const full = ['ستين يوما', 'ستون يوما',
    'ستين', 'ستون',
    'sixty days', 'sixty-days',
    'sechzig tage'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  assert.equal(normalizeAbsenceScope('تسعة وخمسون يوما'), 'full_day');
  assert.equal(normalizeAbsenceScope('fifty nine days'), 'full_day');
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
//    البرامج/الأنشطة التعليمية never matched
//    (مصاريف الورشات/الاجتماعات التعليمية held).
{
  const item = (keywords: string) =>
    ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const cases: string[] = [];
  for (const p of ['مصاريف', 'تكاليف', 'نفقات', 'مصروفات'])
    for (const n of ['البرامج', 'الأنشطة'])
      cases.push(`${p} ${n} التعليمية`);
  for (const q of cases) {
    assert.ok(matchesSettingsSearch(item(payment) as any, q), q);
    assert.ok(!matchesSettingsSearch(item(notif) as any, q), `notif ${q}`);
  }
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الورشات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف الاجتماعات التعليمية'));
  assert.ok(matchesSettingsSearch(item(payment) as any,
    'مصاريف التجمعات التعليمية'));
}

// 6) CSV: Saurashtra digits U+A8D0–A8D9 (next
//    digit script after Syloti Nagri) hid a leading
//    formula starter. ICS: unassigned plane-14
//    tail U+E01F1–U+EFFFC survived as blank
//    spoofing (tag U+E0061, VS U+E0100 and
//    unassigned planes 4–13 already stripped).
{
  for (let cp = 0xA8D0; cp <= 0xA8D9; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0xE01F1, 0xE0200, 0xE0FFF,
    0xE1000, 0xE8000, 0xEFFFC,
    0xE0061, 0xE0100, 0x40000])
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  const d = String.fromCodePoint(0x33479);
  assert.equal(escapeIcsText(`a${d}b`), `a${d}b`, '33479');
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: fresh/ripe/sliced/half/
//    golden kiwi, kiwi slices/slice, fresh kiwis,
//    kiwis; fresh/ripe/sliced/half/wild
//    strawberry, strawberry slices/slice, fresh
//    strawberries typed plain read as wrong
//    password (🥝 kiwi, 🍓 strawberry,
//    🥥 coconut, 🍅 tomato held).
{
  const words: Array<[string, string]> = [
    ['🥝', 'fresh kiwi'], ['🥝', 'ripe kiwi'],
    ['🥝', 'sliced kiwi'], ['🥝', 'half kiwi'],
    ['🥝', 'golden kiwi'], ['🥝', 'kiwi slices'],
    ['🥝', 'kiwi slice'], ['🥝', 'fresh kiwis'],
    ['🥝', 'kiwis'],
    ['🍓', 'fresh strawberry'], ['🍓', 'ripe strawberry'],
    ['🍓', 'sliced strawberry'], ['🍓', 'half strawberry'],
    ['🍓', 'wild strawberry'], ['🍓', 'strawberry slices'],
    ['🍓', 'strawberry slice'], ['🍓', 'fresh strawberries'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, `${sym} ${typed}`);
  }
  for (const [sym, typed] of [['🥝', 'kiwi'],
    ['🍓', 'strawberry'],
    ['🥥', 'coconut'],
    ['🍅', 'tomato']] as const) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts حلول/
//    وقت حلول السحم, عند/مع حلول سحم, في حلول
//    السحم, في/عند/وقت السحم, bare السحم/سحم
//    and the same الظلماء/ظلماء kin fell back to
//    "now" (PM-ish, like عند حلول الغطش).
//    Neighbors held. Impossible forms fall back.
{
  const fb = 12345;
  const forms: string[] = [];
  for (const [def, bare] of [['السحم', 'سحم'], ['الظلماء', 'ظلماء']])
    forms.push(`حلول ${def}`, `وقت حلول ${def}`,
      `عند حلول ${bare}`, `مع حلول ${bare}`,
      `في حلول ${def}`, `في ${def}`,
      `عند ${def}`, `وقت ${def}`, def, bare);
  for (const s of forms) {
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`21.12.2025 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
    assert.equal(parseUpdatedAt(`2025-12-21 12:30 ${s}`, fb),
      new Date(2025, 11, 21, 12, 30).getTime(), s);
  }
  for (const s of ['عند حلول السحم', 'مع حلول السحم',
    'عند حلول الظلماء', 'مع حلول الظلماء',
    'عند حلول الغطش', 'عند حلول الدامس'])
    assert.equal(parseUpdatedAt(`2025-12-21 5:30 ${s}`, fb),
      new Date(2025, 11, 21, 17, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 حلول السحم', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 ظلماء', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round110SettingsMcp20261221: all checks passed');
