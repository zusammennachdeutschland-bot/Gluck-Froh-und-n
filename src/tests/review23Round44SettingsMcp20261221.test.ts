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

/** Review23 ROUND44 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round44SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: shredder/incinerator spellings (sent
//    to the shredder/put through the shredder/incinerated/
//    burned it/torn up/ripped up/في المفرمة/اتفرم/اتحرق/
//    اتقطع واترمي/in den Reißwolf geworfen/geschreddert/
//    verbrannt); cold-storage/shelf archive spellings (put in
//    cold storage/deep storage/in the attic/shelved away/put
//    on the shelf/اتخزن في المخزن/على الرف/im Keller
//    gelagert/ins Regal gestellt); incinerated/torn flags and
//    stamps, coldStored flag; doubled boolish (yep yep/ok ok/
//    ja ja/تمام تمام/ايوه ايوه/نعم نعم/🆗🆗) restored live.
{
  for (const s of ['sent to the shredder', 'put through the shredder',
    'incinerated', 'burned it', 'torn up', 'ripped up',
    'في المفرمة', 'اتفرم', 'اتحرق', 'اتقطع واترمي',
    'in den Reißwolf geworfen', 'geschreddert', 'verbrannt'])
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
  for (const s of ['put in cold storage', 'deep storage',
    'in the attic', 'shelved away', 'put on the shelf',
    'اتخزن في المخزن', 'على الرف', 'im Keller gelagert',
    'ins Regal gestellt'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const f of ['isIncinerated', 'tornUp'])
    assert.equal(normalizeArchivedState({ [f]: true }).deleted, true, f);
  assert.equal(normalizeArchivedState({ coldStored: true }).archived, true);
  for (const f of ['incineratedAt', 'burnedAt'])
    assert.equal(normalizeArchivedState({ [f]: '2026-12-01' }).deleted, true, f);
  for (const v of ['yep yep', 'ok ok', 'ja ja', 'تمام تمام',
    'ايوه ايوه', 'نعم نعم', '🆗🆗'])
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
  assert.equal(normalizeArchivedState({ deleted: 'لا لا' }).deleted, false);
  assert.equal(normalizeArchivedState({ isIncinerated: false }).deleted, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'sent to the shredder' },
      { id: 's2', name: 'B', status: 'اتفرم' },
      { id: 's3', name: 'C', status: 'put in cold storage' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(isHodRecordDeleted({ status: 'sent to the shredder' }), true);
  assert.equal(isHodRecordDeleted({ status: 'اتحرق' }), true);
  assert.equal(isHodRecordDeleted({ isIncinerated: true }), true);
  assert.equal(isHodRecordDeleted({ incineratedAt: '2026-12-01' }), true);
  assert.equal(isHodRecordDeleted({ deleted: 'تمام تمام' }), true);
  assert.equal(isHodRecordDeleted({ isIncinerated: false }), false);
}

// 2) MCP keys: more exchange/neobank accounts (bitvavo/
//    coinmetro/vivid) survived stripping.
{
  const leak = ['bitvavoAccount', 'coinmetroAccount', 'vividAccount'];
  const obj: any = { name: 'keep', accountName: 'keep',
    walletName: 'keep', addressName: 'keep' };
  leak.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of leak) assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.accountName, 'keep');
  assert.equal(out.walletName, 'keep');
  assert.equal(out.addressName, 'keep');
}

// 3) MCP free text: secret-code labels (Sicherheitscode/
//    Passwortfrage/Einmalcode) leaked whole; work/file/LMS
//    hosts (basecamp/teamwork/wrike/smartsheet/coda/pcloud/
//    filen/kahoot/nearpod/edpuzzle/sync.com) leaked
//    scheme-less.
{
  for (const t of ['Sicherheitscode: 1234',
    'Passwortfrage: Fluffy', 'Einmalcode: 1234'])
    assert.ok(!/(1234|Fluffy)/.test(redactLinks(t)),
      `redacted: ${t} -> ${redactLinks(t)}`);
  assert.equal(redactLinks('Sicherheitscode is required'),
    'Sicherheitscode is required');
  const hosts = ['basecamp.com/abdo', 'teamwork.com/abdo',
    'wrike.com/abdo', 'smartsheet.com/abdo', 'coda.io/abdo',
    'pcloud.com/abdo', 'filen.io/abdo', 'kahoot.com/abdo',
    'nearpod.com/abdo', 'edpuzzle.com/abdo', 'sync.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums: weekly بانتظار توقيع المشرف/عند المشرف
//    للتوقيع/beim Supervisor zur Unterschrift/wartet auf
//    Unterschrift reset to not_sent (resend risk), وقع المشرف
//    عليها/تم التوقيع والاستلام/unterschrieben und erhalten/
//    signiert zurück likewise, طلب تعديلات عليها/تحتاج
//    تعديلات/mit Änderungswünschen zurück not_sent; staff دخل
//    بعد الجرس/وصل متأخر عن الجرس/nach dem Klingeln gekommen
//    showed absence and طلع قبل الجرس/خرج قبل الجرس/vor dem
//    Klingeln gegangen likewise; absence وفاة في العيلة/
//    عنده امتحان/Trauerfall in der Familie undefined; scope
//    إحدى عشرة/اثنتا عشرة حصة, elf/zwölf Stunden, 11/12 حصة
//    undefined; complaint تمت معالجتها وإغلاقها/اتعالجت
//    واتقفلت/bearbeitet und geschlossen counted pending;
//    action Ziele erreicht/حققت أهدافها counted active; note
//    طالبات المدرسة/أولاد المدرسة/Schülerinnen der Schule
//    vanished from the student tab. (half-day scope +
//    action-plan cancelled untouched.)
{
  for (const s of ['بانتظار توقيع المشرف', 'عند المشرف للتوقيع',
    'beim Supervisor zur Unterschrift', 'wartet auf Unterschrift'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'sent', s);
  for (const s of ['وقع المشرف عليها', 'تم التوقيع والاستلام',
    'unterschrieben und erhalten', 'signiert zurück'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'confirmed', s);
  for (const s of ['طلب تعديلات عليها', 'تحتاج تعديلات',
    'mit Änderungswünschen zurück'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
  for (const s of ['دخل بعد الجرس', 'وصل متأخر عن الجرس',
    'nach dem Klingeln gekommen'])
    assert.equal(normalizeStaffAttendanceType(s), 'late_arrival', s);
  for (const s of ['طلع قبل الجرس', 'خرج قبل الجرس',
    'vor dem Klingeln gegangen'])
    assert.equal(normalizeStaffAttendanceType(s), 'early_leave', s);
  for (const s of ['وفاة في العيلة', 'عنده امتحان',
    'Trauerfall in der Familie'])
    assert.equal(normalizeAbsenceStatus(s), 'excused', s);
  assert.equal(normalizeAbsenceStatus('بدون عذر'), 'unexcused');
  for (const s of ['إحدى عشرة حصة', 'اثنتا عشرة حصة',
    'elf Stunden', 'zwölf Stunden', '11 حصة', '12 حصة'])
    assert.equal(normalizeAbsenceScope(s), 'lesson_based', s);
  for (const s of ['تمت معالجتها وإغلاقها', 'اتعالجت واتقفلت',
    'bearbeitet und geschlossen'])
    assert.equal(isParentComplaintResolved({ status: s }), true, s);
  for (const s of ['Ziele erreicht', 'حققت أهدافها'])
    assert.equal(isActionPlanActive({ status: s }), false, s);
  assert.equal(isActionPlanActive({ status: 'قيد المتابعة' }), true);
  assert.equal(normalizeSchoolNoteType('طالبات المدرسة'), 'student');
  assert.equal(normalizeSchoolNoteType('أولاد المدرسة'), 'student');
  assert.equal(normalizeSchoolNoteType('Schülerinnen der Schule'), 'student');
  const ss: any = sanitizeSchoolSettings({
    weeklyPlanStatuses: [
      { id: 'w1', status: 'بانتظار توقيع المشرف' },
      { id: 'w2', status: 'وقع المشرف عليها' },
      { id: 'w3', status: 'طلب تعديلات عليها' },
    ],
    stageReports: [{ id: 'r1', status: 'عند المشرف للتوقيع' }],
    staffAttendanceRecords: [
      { id: 'a1', type: 'دخل بعد الجرس', absenceScope: 'إحدى عشرة حصة', absenceStatus: 'وفاة في العيلة' },
      { id: 'a2', type: 'طلع قبل الجرس', absenceScope: 'elf Stunden', absenceStatus: 'Trauerfall in der Familie' },
      { id: 'a3', type: 'غياب', absenceStatus: 'بدون عذر' },
    ],
    parentComplaints: [{ id: 'c1', status: 'تمت معالجتها وإغلاقها' }],
    actionPlans: [
      { id: 'p1', status: 'Ziele erreicht' },
      { id: 'p2', status: 'قيد المتابعة' },
    ],
  });
  assert.deepEqual(ss.weeklyPlanStatuses.map((w: any) => w.status),
    ['sent', 'confirmed', 'issue']);
  assert.deepEqual(ss.stageReports.map((r: any) => r.status), ['sent']);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.type),
    ['late_arrival', 'early_leave', 'absence']);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.absenceScope),
    ['lesson_based', 'lesson_based', undefined]);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.absenceStatus),
    ['excused', 'excused', 'unexcused']);
  assert.deepEqual(ss.parentComplaints.map((c: any) => c.status), ['resolved']);
  assert.deepEqual(ss.actionPlans.map((p: any) => p.status),
    ['RESOLVED', 'ACTIVE']);
}

// 5) Settings search against the REAL SettingsView keyword
//    strings: بيانات التحويل/kontodaten/رقم المحفظة, رسالة
//    للأهل/قوالب الرسائل الجاهزة, hausaufgabenserver/خادم
//    الواجبات/firebasekonto/حساب فايربيس, geraeteabgleich/
//    مزامنة الهاتف/handykopplung/ربط الهاتف, دفتر الهواتف/
//    elternkontakte/أرقام الأهالي, معلومات البرنامج, مسح كل
//    البيانات/werksreset/إعادة ضبط المصنع, tageszitat/كلمات
//    تحفيزية, farbthema/ألوان البرنامج/حجم الخط, نسخة
//    احتياطية جديدة, قفل البرنامج/bildschirmsperre/حماية
//    البرنامج never matched.
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const pay = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const messages = 'messages whatsapp templates parent homework attendance zapfast external app desktop رسائل قوالب واتساب أولياء أمور زاب فاست كمبيوتر';
  const cloud = 'cloud google firebase homework online domain sync sha1 سحابة واجبات أونلاين جوجل دومين';
  const sync = 'sync devices pair pin qr مزامنة أجهزة ربط رمز اقتران';
  const contacts = 'contacts google android unify klasse phone mom جهات اتصال أرقام هواتف توحيد';
  const about = 'about version build wizard developer update حول التطبيق إصدار نسخة مطور معالج';
  const danger = 'danger erase wipe reset delete clear منطقة الخطر مسح حذف إعادة تعيين';
  const motivation = 'motivation inspiration gratitude quotes daily تحفيز امتنان عبارات تشجيع يومي';
  const theme = 'theme appearance color accent dark light amoled tinted language arabic english german ثيم لون مظهر داكن فاتح لغة عربي';
  const backup = 'backup restore export import data health cleanup reset delete نسخ احتياطي استعادة بيانات حذف تنظيف';
  const cases: Array<[string, string]> = [
    [pay, 'بيانات التحويل'], [pay, 'kontodaten'], [pay, 'رقم المحفظة'],
    [messages, 'رسالة للأهل'], [messages, 'قوالب الرسائل الجاهزة'],
    [cloud, 'hausaufgabenserver'], [cloud, 'خادم الواجبات'],
    [cloud, 'firebasekonto'], [cloud, 'حساب فايربيس'],
    [sync, 'geraeteabgleich'], [sync, 'مزامنة الهاتف'],
    [sync, 'handykopplung'], [sync, 'ربط الهاتف'],
    [contacts, 'دفتر الهواتف'], [contacts, 'elternkontakte'],
    [contacts, 'أرقام الأهالي'], [about, 'معلومات البرنامج'],
    [danger, 'مسح كل البيانات'], [danger, 'werksreset'],
    [danger, 'إعادة ضبط المصنع'], [motivation, 'tageszitat'],
    [motivation, 'كلمات تحفيزية'], [theme, 'farbthema'],
    [theme, 'ألوان البرنامج'], [theme, 'حجم الخط'],
    [backup, 'نسخة احتياطية جديدة'], [danger, 'قفل البرنامج'],
    [danger, 'bildschirmsperre'], [danger, 'حماية البرنامج'],
  ];
  for (const [kw, q] of cases)
    assert.ok(matchesSettingsSearch(item(kw) as any, q), `${q} -> ${kw}`);
}

// 6) CSV: slash/dot delimiter spellings (╱ ⧶ ⧷ ⧹ ⁎ ⁝ ‧ ⋅ ᛫
//    ᛬ ᛭ ⸱) split the row unquoted into a fresh formula cell;
//    Arabic sign U+0610–U+061A family in ICS text (0610/061A
//    survived escapeIcsText while CSV already guarded them).
{
  for (const d of ['╱', '⧶', '⧷', '⧹', '⁎', '⁝', '‧', '⋅',
    '᛫', '᛬', '᛭', '⸱'])
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`, d);
  for (const cp of [0x0610, 0x061A]) {
    const c = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${c}b`), 'ab', cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: double-circled/negative-circled digits
//    and letters typed plain (⓵ typed 1, ⓶ typed 2, ⓿ typed
//    0, ⓫–⓴ typed 11–20, ❶/➊/➀ typed 1, 🅰 typed A, 🅱
//    typed B) read as wrong password.
{
  const pairs: Array<[string, string]> = [
    ['pass⓵23', 'pass123'], ['pass⓶23', 'pass223'],
    ['pass⓿23', 'pass023'], ['pass⓫23', 'pass1123'],
    ['pass⓬23', 'pass1223'], ['pass⓭23', 'pass1323'],
    ['pass⓮23', 'pass1423'], ['pass⓯23', 'pass1523'],
    ['pass⓰23', 'pass1623'], ['pass⓱23', 'pass1723'],
    ['pass⓲23', 'pass1823'], ['pass⓳23', 'pass1923'],
    ['pass⓴23', 'pass2023'], ['pass❶23', 'pass123'],
    ['pass➊23', 'pass123'], ['pass➀23', 'pass123'],
    ['pass🅰23', 'passA23'], ['pass🅱23', 'passB23'],
  ];
  for (const [set, typed] of pairs) {
    const enc = await encryptBackupData({ a: 1 }, set);
    assert.deepEqual(await decryptBackupData(enc, typed), { a: 1 }, set);
  }
}

// 8) Structural backup defects: an Arabic/German month-name
//    date (21 ديسمبر 2026 / ٢١ ديسمبر ٢٠٢٦ / 21. Dezember
//    2026) fell back to "now" (stale copy wins merges) while
//    the English month-name form parsed; an impossible
//    Arabic month-name date must still fall back.
{
  const fb = 12345;
  const expected = new Date(2026, 11, 21).getTime();
  // sanity: the stamp must be in the past for sane() — if the
  // run date is before 2026-12-21 use an earlier year instead.
  const year = expected <= Date.now() ? 2026 : 2025;
  const exp = new Date(year, 11, 21).getTime();
  assert.equal(parseUpdatedAt(`21 ديسمبر ${year}`, fb), exp);
  assert.equal(parseUpdatedAt(
    `٢١ ديسمبر ${String(year).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)])}`,
    fb), exp);
  assert.equal(parseUpdatedAt(`21. Dezember ${year}`, fb), exp);
  assert.equal(parseUpdatedAt(`31 فبراير ${year}`, fb), fb);
  assert.equal(parseUpdatedAt(`21 Dec ${year}`, fb),
    Date.parse(`21 Dec ${year}`));
}

console.log('review23Round44SettingsMcp20261221: all checks passed');
