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
  normalizeWeeklyPlanStatus, normalizeStaffAttendanceType,
  normalizeAbsenceStatus, normalizeAbsenceScope,
  normalizeSchoolNoteType,
  isHodRecordDeleted, isActionPlanActive, isParentComplaintResolved,
} from '../utils/hodRecordUtils';

/** Review23 ROUND53 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round53SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: roll/register spellings (removed
//    from roll/crossed off the list/wiped from the register/
//    محذوف من السجل/اتشال من القايمة/gelöscht worden/never
//    coming back/مش راجع تاني/خلاص مشي نهائي/dropped from
//    the roster/erased from the system/شطبناها/اتشطبت)
//    restored live; sabbatical/maternity/hiatus spellings
//    (on sabbatical/maternity leave/إجازة وضع/إجازة أمومة/
//    في فترة راحة/موقف مؤقتا/vorübergehend pausiert/taking
//    time off/on hiatus/إجازة بدون مرتب/unpaid leave/
//    parental leave/إجازة رعاية طفل/resting for now/taking
//    a pause/في توقف مؤقت) restored active; sabbatical/
//    hiatus/maternity flags+stamps likewise; أكيد طبعا/طبعا
//    أكيد/indeed yes/ganz sicher ja/natürlich ja/of course
//    yes boolish live. Mirrored in hod.
{
  const deleted = ['removed from roll', 'crossed off the list',
    'wiped from the register', 'محذوف من السجل',
    'اتشال من القايمة', 'gelöscht worden', 'never coming back',
    'مش راجع تاني', 'خلاص مشي نهائي', 'dropped from the roster',
    'erased from the system', 'شطبناها', 'اتشطبت'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['on sabbatical', 'sabbatical',
    'maternity leave', 'إجازة وضع', 'إجازة أمومة',
    'في فترة راحة', 'موقف مؤقتا', 'vorübergehend pausiert',
    'taking time off', 'on hiatus', 'hiatus',
    'إجازة بدون مرتب', 'unpaid leave', 'parental leave',
    'إجازة رعاية طفل', 'resting for now', 'taking a pause',
    'في توقف مؤقت'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const f of ['isOnSabbatical', 'onSabbatical',
    'isOnHiatus', 'onHiatus', 'isMaternityLeave',
    'maternityLeave'])
    assert.equal(normalizeArchivedState({ [f]: true }).archived, true, f);
  for (const f of ['sabbaticalAt', 'hiatusAt', 'maternityLeaveAt'])
    assert.equal(normalizeArchivedState({ [f]: '2026-12-01' }).archived, true, f);
  for (const v of ['أكيد طبعا', 'طبعا أكيد', 'indeed yes',
    'ganz sicher ja', 'natürlich ja', 'of course yes']) {
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
    assert.equal(isHodRecordDeleted({ deleted: v }), true, `hod ${v}`);
  }
  assert.equal(normalizeArchivedState({ deleted: 'لا لا لا' }).deleted, false);
  assert.equal(normalizeArchivedState({ isOnSabbatical: false }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'removed from roll' },
      { id: 's2', name: 'B', status: 'اتشطبت' },
      { id: 's3', name: 'C', status: 'on sabbatical' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
}

// 2) MCP keys: Egypt/Gulf/Oceania/fintech bank accounts
//    (cibEgypt/nationalBankOfEgypt/banqueDuCaire/
//    housingAndDevelopment/arabAfrican/hsbcEgypt/
//    creditAgricoleEgypt/kfhEgypt/bankAudiEgypt/
//    dubaiIslamic/dohaBank/qatarNational/emiratesIslamic/
//    abuDhabiCommercial/firstAbuDhabi/saudiNational/
//    commbank/bendigo/suncorp/opBank/aktia/tide/
//    starlingBank/monzoBank/revolutBank) survived; *Name
//    keys stay anchored.
{
  const banks = ['cibEgypt', 'nationalBankOfEgypt',
    'banqueDuCaire', 'housingAndDevelopment', 'arabAfrican',
    'hsbcEgypt', 'creditAgricoleEgypt', 'kfhEgypt',
    'bankAudiEgypt', 'dubaiIslamic', 'dohaBank',
    'qatarNational', 'emiratesIslamic', 'abuDhabiCommercial',
    'firstAbuDhabi', 'saudiNational', 'commbank', 'bendigo',
    'suncorp', 'opBank', 'aktia', 'tide', 'starlingBank',
    'monzoBank', 'revolutBank'];
  const leak = banks.map((b) => `${b}Account`);
  const obj: any = { name: 'keep', accountName: 'keep' };
  leak.forEach((k) => { obj[k] = 'x'; });
  banks.forEach((b) => { obj[`${b}Name`] = 'keep'; });
  const out: any = stripCreds(obj);
  for (const k of leak) assert.ok(!(k in out), `${k} stripped`);
  for (const b of banks) assert.equal(out[`${b}Name`], 'keep', b);
  assert.equal(out.accountName, 'keep');
}

// 3) MCP free text: lockbox/padlock labels (lockbox code/
//    padlock combination/combination lock/
//    Alarmanlagencode/رمز القفل) leaked whole; event/
//    health/creator hosts (eventbrite/meetup/zocdoc/
//    doctolib/vezeeta/stan.store/gumroad) leaked
//    scheme-less.
{
  for (const t of ['lockbox code: 1234',
    'padlock combination: 1234', 'combination lock: 1234',
    'Alarmanlagencode: 1234', 'رمز القفل: 1234'])
    assert.ok(!/1234/.test(redactLinks(t)),
      `redacted: ${t} -> ${redactLinks(t)}`);
  assert.equal(redactLinks('lockbox code is required'),
    'lockbox code is required');
  const hosts = ['eventbrite.com/abdo', 'meetup.com/abdo',
    'zocdoc.com/abdo', 'doctolib.de/abdo', 'vezeeta.com/abdo',
    'stan.store/abdo', 'gumroad.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading + backup
//    sanitizeSchoolSettings): weekly الخطة وصلت للمشرف/plan
//    eingereicht reset to not_sent (resend risk), طلب
//    تعديلات likewise, receipt confirmed likewise; staff
//    وصلت بعد بداية الدوام/جت متأخر/came in late showed
//    absence; absence krankgeschrieben/وفاة الوالد/
//    emergency leave/إجازة طارئة/valid excuse undefined;
//    scope double period undefined; complaint complaint
//    handled/erledigte Beschwerde counted pending; action
//    المهمة انتهت/task finished/تم إنجاز المهمة counted
//    active; note كل الطلاب/alle Schüler vanished from the
//    student tab. (half-day + cancelled untouched.)
{
  for (const s of ['الخطة وصلت للمشرف', 'plan eingereicht'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'sent', s);
  assert.equal(normalizeWeeklyPlanStatus('طلب تعديلات'), 'issue');
  assert.equal(normalizeWeeklyPlanStatus('receipt confirmed'), 'confirmed');
  for (const s of ['وصلت بعد بداية الدوام', 'جت متأخر',
    'came in late'])
    assert.equal(normalizeStaffAttendanceType(s), 'late_arrival', s);
  for (const s of ['krankgeschrieben', 'وفاة الوالد',
    'emergency leave', 'إجازة طارئة', 'valid excuse'])
    assert.equal(normalizeAbsenceStatus(s), 'excused', s);
  assert.equal(normalizeAbsenceStatus('بدون عذر'), 'unexcused');
  assert.equal(normalizeAbsenceScope('double period'), 'lesson_based');
  for (const s of ['complaint handled', 'erledigte Beschwerde'])
    assert.equal(isParentComplaintResolved({ status: s }), true, s);
  for (const s of ['المهمة انتهت', 'task finished',
    'تم إنجاز المهمة'])
    assert.equal(isActionPlanActive({ status: s }), false, s);
  assert.equal(isActionPlanActive({ status: 'قيد المتابعة' }), true);
  for (const s of ['كل الطلاب', 'alle Schüler'])
    assert.equal(normalizeSchoolNoteType(s), 'student', s);
  const ss: any = sanitizeSchoolSettings({
    weeklyPlanStatuses: [
      { id: 'w1', status: 'الخطة وصلت للمشرف' },
      { id: 'w2', status: 'plan eingereicht' },
      { id: 'w3', status: 'طلب تعديلات' },
      { id: 'w4', status: 'receipt confirmed' },
    ],
    stageReports: [
      { id: 'r1', status: 'الخطة وصلت للمشرف' },
      { id: 'r2', status: 'plan eingereicht' },
    ],
    staffAttendanceRecords: [
      { id: 'a1', type: 'وصلت بعد بداية الدوام', absenceScope: 'double period', absenceStatus: 'emergency leave' },
      { id: 'a2', type: 'جت متأخر', absenceStatus: 'إجازة طارئة' },
      { id: 'a3', type: 'came in late', absenceStatus: 'valid excuse' },
      { id: 'a4', type: 'غياب', absenceStatus: 'بدون عذر' },
    ],
    parentComplaints: [
      { id: 'c1', status: 'complaint handled' },
      { id: 'c2', status: 'erledigte Beschwerde' },
    ],
    actionPlans: [
      { id: 'p1', status: 'المهمة انتهت' },
      { id: 'p2', status: 'task finished' },
      { id: 'p3', status: 'تم إنجاز المهمة' },
      { id: 'p4', status: 'قيد المتابعة' },
    ],
  });
  assert.deepEqual(ss.weeklyPlanStatuses.map((w: any) => w.status),
    ['sent', 'sent', 'issue', 'confirmed']);
  assert.deepEqual(ss.stageReports.map((r: any) => r.status),
    ['sent', 'sent']);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.type),
    ['late_arrival', 'late_arrival', 'late_arrival', 'absence']);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.absenceScope),
    ['lesson_based', undefined, undefined, undefined]);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.absenceStatus),
    ['excused', 'excused', 'excused', 'unexcused']);
  assert.deepEqual(ss.parentComplaints.map((c: any) => c.status),
    ['resolved', 'resolved']);
  assert.deepEqual(ss.actionPlans.map((p: any) => p.status),
    ['RESOLVED', 'RESOLVED', 'RESOLVED', 'ACTIVE']);
}

// 5) Settings search against the REAL SettingsView keyword
//    strings: ضبط المنبه, رقم الواتساب, konto löschen, dark
//    mode aktivieren, daten exportieren, تغيير العملة,
//    wecker einstellen, تغيير رقم الواتساب, hellmodus
//    aktivieren, daten importieren, عملة التطبيق, konto
//    endgültig löschen, تنبيه الحصص, رسائل الواتساب
//    الجاهزة never matched.
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const backup = 'backup restore export import data health cleanup reset delete نسخ احتياطي استعادة بيانات حذف تنظيف';
  const msg = 'messages whatsapp templates parent homework attendance zapfast external app desktop رسائل قوالب واتساب أولياء أمور زاب فاست كمبيوتر';
  const theme = 'theme appearance color accent dark light amoled tinted language arabic english german ثيم لون مظهر داكن فاتح لغة عربي';
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const profile = 'profile teacher name email schedule hours currency ملف شخصي اسم معلم ساعات عمل عملة';
  const danger = 'danger erase wipe reset delete clear منطقة الخطر مسح حذف إعادة تعيين';
  const cases: Array<[string, string]> = [
    [notif, 'ضبط المنبه'], [msg, 'رقم الواتساب'],
    [danger, 'konto löschen'], [theme, 'dark mode aktivieren'],
    [backup, 'daten exportieren'], [profile, 'تغيير العملة'],
    [notif, 'wecker einstellen'], [msg, 'تغيير رقم الواتساب'],
    [theme, 'hellmodus aktivieren'], [backup, 'daten importieren'],
    [profile, 'عملة التطبيق'], [danger, 'konto endgültig löschen'],
    [notif, 'تنبيه الحصص'], [msg, 'رسائل الواتساب الجاهزة'],
  ];
  for (const [kw, q] of cases)
    assert.ok(matchesSettingsSearch(item(kw) as any, q), `${q} -> ${kw}`);
}

// 6) CSV: Indic/Tibetan/Thai/Georgian/Philippine/Limbu/
//    Balinese/Lisu/Vai/Cyrillic-ext/Saurashtra/Kayah/
//    Javanese/Cham/Kana-ext marks (U+0964/0965, U+0F08/
//    0F0D, U+0E4F, U+10FB, U+1735/1736, U+1944/1945,
//    U+1B5A–1B60, U+A4FE/A4FF, U+A60D–A60F, U+A673,
//    U+A874/A875, U+A8CE/A8CF/A8F8, U+A92E, U+A95F,
//    U+A9DE/A9DF, U+AA5C–AA5F, U+AADE/AADF, U+AAF0/AAF1)
//    split the row unquoted into a fresh formula cell / hid
//    a leading formula starter. ICS: unassigned codepoints
//    (U+0378/0385/0530/0556/058B/05EB), the supplementary
//    variation-selector remainder (U+E01F0) and plane
//    replacement chars (U+1FFFD/U+EFFFD) survived as
//    blank spoofing.
{
  const cps = [
    0x0964, 0x0965, 0x0F08, 0x0F0D, 0x0E4F, 0x10FB,
    0x1735, 0x1736, 0x1944, 0x1945,
    ...Array.from({ length: 7 }, (_, i) => 0x1B5A + i),
    0xA4FE, 0xA4FF, 0xA60D, 0xA60E, 0xA60F, 0xA673,
    0xA874, 0xA875, 0xA8CE, 0xA8CF, 0xA8F8, 0xA92E,
    0xA95F, 0xA9DE, 0xA9DF, 0xAA5C, 0xAA5D, 0xAA5E,
    0xAA5F, 0xAADE, 0xAADF, 0xAAF0, 0xAAF1,
  ];
  for (const cp of cps) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  for (const cp of [0x0378, 0x0385, 0x0530, 0x0556, 0x058B,
    0x05EB, 0xE01F0, 0x1FFFD, 0xEFFFD])
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: dice/arrow/math/currency/shape/
//    keyboard/misc symbols typed plain (⚀ one … ⚅ six,
//    ↑ up arrow, ↓ down arrow, ← left arrow, → right
//    arrow, ∞ infinity, √ square root, ÷ divide, ± plus
//    minus, ≠ not equal, ° degree, € euro, £ pound, ¥ yen,
//    ¢ cent, ● circle, ■ square, ▲ triangle, ⌘ command,
//    ⌥ option, ⇧ shift, ⚖ scales, ⚓ anchor, ⚙ gear)
//    read as wrong password — no NFKC
//    decomposition reaches them.
{
  const words: Array<[string, string]> = [
    ['⚀', 'one'], ['⚁', 'two'], ['⚂', 'three'],
    ['⚃', 'four'], ['⚄', 'five'], ['⚅', 'six'],
    ['↑', 'up arrow'], ['↓', 'down arrow'],
    ['←', 'left arrow'], ['→', 'right arrow'],
    ['∞', 'infinity'], ['√', 'square root'],
    ['÷', 'divide'], ['±', 'plus minus'],
    ['≠', 'not equal'], ['°', 'degree'], ['€', 'euro'],
    ['£', 'pound'], ['¥', 'yen'], ['¢', 'cent'],
    ['●', 'circle'], ['■', 'square'], ['▲', 'triangle'],
    ['⌘', 'command'], ['⌥', 'option'], ['⇧', 'shift'],
    ['⚖', 'scales'], ['⚓', 'anchor'], ['⚙', 'gear'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: an ISO week date
//    (2025-W51-7) and an ordinal date (2025-355) fell back
//    to "now" and a stale copy won merges; a YMD stamp with
//    an hour only (2025-12-21T22) or a bare am/pm hour
//    (2025-12-21 10pm) fell back the same way. Impossible
//    week/ordinal dates must still fall back.
{
  const fb = 12345;
  const midnight = new Date(2025, 11, 21).getTime();
  assert.equal(parseUpdatedAt('2025-W51-7', fb), midnight);
  assert.equal(parseUpdatedAt('2025W517', fb), midnight);
  assert.equal(parseUpdatedAt('2025-355', fb), midnight);
  assert.equal(parseUpdatedAt('2025355', fb), midnight);
  assert.equal(parseUpdatedAt('2025-12-21T22', fb),
    new Date(2025, 11, 21, 22, 0).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 10pm', fb),
    new Date(2025, 11, 21, 22, 0).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 12am', fb), midnight);
  assert.equal(parseUpdatedAt('2025-W54-1', fb), fb);
  assert.equal(parseUpdatedAt('2025-W51-8', fb), fb);
  assert.equal(parseUpdatedAt('2025-366', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21T25', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13pm', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round53SettingsMcp20261221: all checks passed');
