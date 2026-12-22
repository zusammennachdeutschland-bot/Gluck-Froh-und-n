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
  isHodRecordDeleted, isActionPlanActive,
} from '../utils/hodRecordUtils';

/** Review23 ROUND68 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round68SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: enrollment/admission revoked,
//    account closed, membership cancelled, unregistered,
//    name removed from register permanently, تم إلغاء
//    الالتحاق/العضوية/الحساب/العقد/الصلاحية/حذف اسم
//    الطالب من السجل/إنهاء الخدمة نهائيا, schüler
//    abgemeldet/konto geschlossen endgültig restored
//    live; vacation/family/emergency leave + إجازة
//    طارئة restored active; marriage/vacation/family/
//    emergency flags likewise; أكيداً/حتماً/قطعا/دون
//    شك/auf jeden fall/اه طبعا/آه أكيد/أيوا أكيد
//    boolish live. Mirrored hod.
{
  const deleted = ['enrollment revoked permanently',
    'admission revoked permanently',
    'account closed permanently',
    'membership cancelled permanently',
    'student unregistered permanently',
    'name removed from register permanently',
    'تم إلغاء الالتحاق نهائيا', 'تم إلغاء العضوية نهائيا',
    'تم إلغاء الحساب نهائيا', 'تم إلغاء العقد نهائيا',
    'تم إلغاء الصلاحية نهائيا',
    'تم حذف اسم الطالب من السجل نهائيا',
    'تم إنهاء الخدمة نهائيا',
    'schüler abgemeldet endgültig',
    'konto geschlossen endgültig'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['vacation leave', 'family leave',
    'emergency leave', 'إجازة طارئة'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const f of ['onMarriageLeave', 'onVacationLeave',
    'onFamilyLeave', 'onEmergencyLeave'])
    assert.equal(normalizeArchivedState({ [f]: true }).archived, true, f);
  for (const v of ['أكيداً', 'حتماً', 'قطعا', 'قطعاً',
    'دون شك', 'auf jeden fall', 'اه طبعا', 'آه أكيد',
    'أيوا أكيد', 'ايوا طبعا']) {
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
    assert.equal(isHodRecordDeleted({ deleted: v }), true, `hod ${v}`);
  }
  // neighbors: R67 still holds, negatives stay live/active
  assert.equal(normalizeArchivedState({ status: 'student disenrolled permanently' }).deleted, true);
  assert.equal(normalizeArchivedState({ deleted: 'لا لا لا' }).deleted, false);
  assert.equal(normalizeArchivedState({ onVacationLeave: false }).archived, false);
  assert.equal(normalizeArchivedState({ status: 'active' }).deleted, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'enrollment revoked permanently' },
      { id: 's2', name: 'B', status: 'تم إلغاء العضوية نهائيا' },
      { id: 's3', name: 'C', status: 'vacation leave' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
}

// 2) MCP keys: anchored bank accounts (mAndT/synchrony/
//    greenDot/netSpend/commerz/commonwealth) and generic
//    school accounts (tuition/fees/dues/teacher/school/
//    class/course/lesson/exam/book/uniform/bus/meal/
//    lunch/snack/supply/supplies/equipment/repair/
//    cleaning/security/electric/gas) survived;
//    *Name anchored.
{
  const banks = ['mAndT', 'synchrony', 'greenDot',
    'netSpend', 'commerz', 'commonwealth'];
  const generic = ['tuitionAccount', 'feesAccount',
    'duesAccount', 'teacherAccount', 'schoolAccount',
    'classAccount', 'courseAccount', 'lessonAccount',
    'examAccount', 'bookAccount', 'uniformAccount',
    'busAccount', 'mealAccount', 'lunchAccount',
    'snackAccount', 'supplyAccount', 'suppliesAccount',
    'equipmentAccount', 'repairAccount', 'cleaningAccount',
    'securityAccount', 'electricAccount', 'gasAccount'];
  const obj: any = { name: 'keep', accountName: 'keep' };
  banks.forEach((b) => { obj[`${b}Account`] = 'x'; obj[`${b}Name`] = 'keep'; });
  generic.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const b of banks) {
    assert.ok(!(`${b}Account` in out), `${b}Account stripped`);
    assert.equal(out[`${b}Name`], 'keep', b);
  }
  for (const k of generic) assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.accountName, 'keep');
  assert.equal(out.name, 'keep');
}

// 3) MCP free text: park/zoo/beach/resort/farm code and
//    كود المبنى/المصنع/المزرعة/الشاطئ/حديقة الحيوان
//    labels leaked whole; grocery hosts (tesco/
//    sainsburys/asda/morrisons/waitrose/carrefour/
//    auchan/spar/migros/coop/ica/rema1000/billa/hofer/
//    eurospar/interspar/maxima/rimi/selver/prisma/
//    smarket/kmarket/citymarket/tokmanni) leaked
//    scheme-less.
{
  for (const t of ['park code', 'zoo code', 'beach code',
    'resort code', 'farm code',
    'كود المبنى', 'كود المصنع', 'كود المزرعة',
    'كود الشاطئ', 'كود حديقة الحيوان'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
      `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('park code is required'),
    'park code is required');
  assert.equal(redactLinks('garden code: 1234').includes('1234'), false);
  const hosts = ['tesco', 'sainsburys', 'asda',
    'morrisons', 'waitrose', 'carrefour', 'auchan',
    'spar', 'migros', 'coop', 'ica', 'rema1000',
    'billa', 'hofer', 'eurospar', 'interspar',
    'maxima', 'rimi', 'selver', 'prisma', 'smarket',
    'kmarket', 'citymarket', 'tokmanni']
    .map((h) => `${h}.com/abdo`);
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading + backup
//    sanitizeSchoolSettings / school-note sanitize): weekly
//    وصلت/وصل إلينا/جت/جات عندي/we/i received it/plan
//    bekommen reset to not_sent, الخطة أُرسلت/أرسلنا/
//    ارسلنا/بعتنا الخطة/تم بعث الخطة/we sent the plan/
//    plan wurde verschickt likewise, تحتاج تصحيح/يوجد
//    خطأ/توجد أخطاء/needs fixing likewise; staff تأخر/
//    متأخر/تأخير ربع ساعة/late 15 minutes/quarter hour
//    late/fünfzehn Minuten zu spät/Verspätung 15
//    Minuten showed absence; absence pain/schwindel/
//    erbrechen/durchfall/schmerzen undefined; scope
//    أربعة…سبعة أيام/ثلاثة أسابيع/four…seven days/
//    three weeks/vier…sieben Tage/drei Wochen
//    undefined; action plan أُنجزت/انجزت/تم إكمال
//    الخطة/plan executed/execution complete/fully
//    done/vollständig erledigt/komplett/ganz fertig
//    counted active; note عن/بخصوص التلميذ/الطالب/
//    الطلاب/for/about the student/about student/
//    schuelerbezogen vanished from the student tab.
{
  const confirmed = ['وصلت إلينا', 'وصل إلينا',
    'we received it', 'جت عندي', 'جات عندي',
    'i received it', 'plan bekommen'];
  for (const s of confirmed)
    assert.equal(normalizeWeeklyPlanStatus(s), 'confirmed', s);
  const sent = ['الخطة أُرسلت', 'أرسلنا الخطة',
    'ارسلنا الخطة', 'بعتنا الخطة', 'تم بعث الخطة',
    'we sent the plan', 'plan wurde verschickt'];
  for (const s of sent)
    assert.equal(normalizeWeeklyPlanStatus(s), 'sent', s);
  const issue = ['تحتاج تصحيح', 'يوجد خطأ',
    'توجد أخطاء', 'needs fixing'];
  for (const s of issue)
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
  const late = ['تأخر ربع ساعة', 'متأخر ربع ساعة',
    'تأخير ربع ساعة', 'late 15 minutes',
    '15 minutes late', 'quarter hour late',
    'fünfzehn minuten zu spät',
    'verspätung 15 minuten'];
  for (const s of late)
    assert.equal(normalizeStaffAttendanceType(s), 'late_arrival', s);
  const excused = ['pain', 'schwindel', 'erbrechen',
    'durchfall', 'schmerzen'];
  for (const s of excused)
    assert.equal(normalizeAbsenceStatus(s), 'excused', s);
  assert.equal(normalizeAbsenceStatus('بدون عذر'), 'unexcused');
  const full = ['أربعة أيام', 'خمسة أيام', 'ستة أيام',
    'سبعة أيام', 'ثلاثة أسابيع', 'four days',
    'five days', 'six days', 'seven days',
    'three weeks', 'vier tage', 'fünf tage',
    'sechs tage', 'sieben tage', 'drei wochen'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  const done = ['أُنجزت الخطة', 'انجزت الخطة',
    'تم إكمال الخطة', 'plan executed',
    'execution complete', 'fully done',
    'vollständig erledigt', 'komplett fertig',
    'ganz fertig'];
  for (const s of done)
    assert.equal(isActionPlanActive({ status: s }), false, s);
  assert.equal(isActionPlanActive({ status: 'قيد المتابعة' }), true);
  const noteStudent = ['عن التلميذ', 'بخصوص التلميذ',
    'عن الطالب', 'بخصوص الطالب', 'for the student',
    'about the student', 'about student',
    'schuelerbezogen', 'عن الطلاب'];
  for (const s of noteStudent)
    assert.equal(normalizeSchoolNoteType(s), 'student', s);
  const ss: any = sanitizeSchoolSettings({
    weeklyPlanStatuses: [
      ...confirmed.map((status, i) => ({ id: `c${i}`, status })),
      ...sent.map((status, i) => ({ id: `s${i}`, status })),
      ...issue.map((status, i) => ({ id: `i${i}`, status })),
    ],
    stageReports: sent.map((status, i) => ({ id: `r${i}`, status })),
    staffAttendanceRecords: excused.map((absenceStatus, i) => ({
      id: `a${i}`, type: late[i % late.length],
      absenceScope: full[i % full.length],
      absenceStatus,
    })),
    actionPlans: [
      ...done.map((status, i) => ({ id: `d${i}`, status })),
      { id: 'd9', status: 'قيد المتابعة' },
    ],
  });
  assert.deepEqual(ss.weeklyPlanStatuses.map((w: any) => w.status),
    [...confirmed.map(() => 'confirmed'),
      ...sent.map(() => 'sent'), ...issue.map(() => 'issue')]);
  assert.deepEqual(ss.stageReports.map((r: any) => r.status),
    sent.map(() => 'sent'));
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.type),
    excused.map(() => 'late_arrival'));
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.absenceScope),
    excused.map(() => 'full_day'));
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.absenceStatus),
    excused.map(() => 'excused'));
  assert.deepEqual(ss.actionPlans.map((p: any) => p.status),
    [...done.map(() => 'RESOLVED'), 'ACTIVE']);
  const notes: any = validateAndSanitizeBackupPayload({
    version: 2,
    data: {
      schoolNotes: noteStudent.map((type, i) => ({
        id: `n${i}`, type, text: 'x',
      })),
    },
  });
  assert.deepEqual(notes.data.schoolNotes.map((n: any) => n.type),
    noteStudent.map(() => 'student'));
}

// 5) Settings search against the REAL SettingsView keyword
//    strings: رسالة/قوالب/رسائل الحضور, إشعار/تنبيه/
//    إشعارات الواجب, هواتف الأولياء, جهات/أرقام الأهل,
//    دفع/كاش/بنك/مالية الحصص, لون أساسي, ثيم البرنامج,
//    حضور/انصراف المدرسين, فترات الحصص, عملة الحصص
//    never matched.
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const msg = 'messages whatsapp templates parent homework attendance zapfast external app desktop رسائل قوالب واتساب أولياء أمور زاب فاست كمبيوتر';
  const contacts = 'contacts google android unify klasse phone mom جهات اتصال أرقام هواتف توحيد';
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const payment = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const theme = 'theme appearance color accent dark light amoled tinted language arabic english german ثيم لون مظهر داكن فاتح لغة عربي';
  const school = 'school hod periods arrival departure schedule مدرسة قسم حصص حضور انصراف جدول';
  const profile = 'profile teacher name email schedule hours currency ملف شخصي اسم معلم ساعات عمل عملة';
  const cases: Array<[string, string]> = [
    [msg, 'رسالة الحضور'],
    [msg, 'قوالب الحضور'],
    [msg, 'رسائل الحضور'],
    [notif, 'إشعار الواجب'],
    [notif, 'تنبيه الواجب'],
    [notif, 'إشعارات الواجب'],
    [contacts, 'هواتف الأولياء'],
    [contacts, 'جهات الأهل'],
    [contacts, 'أرقام الأهل'],
    [payment, 'دفع الحصص'],
    [payment, 'كاش الحصص'],
    [payment, 'بنك الحصص'],
    [payment, 'مالية الحصص'],
    [theme, 'لون أساسي'],
    [theme, 'ثيم البرنامج'],
    [school, 'حضور المدرسين'],
    [school, 'انصراف المدرسين'],
    [school, 'فترات الحصص'],
    [profile, 'عملة الحصص'],
  ];
  for (const [kw, q] of cases)
    assert.ok(matchesSettingsSearch(item(kw) as any, q), `${q} -> ${kw}`);
  assert.ok(!matchesSettingsSearch(item(notif) as any, 'دفع الحصص'));
}

// 6) CSV: Tibetan combining marks (U+0F18/0F19/0F35/
//    0F37/0F39/0F3E/0F3F, U+0F71–0F84, U+0F86/0F87,
//    U+0F8D–0F97, U+0F99–0FBC, U+0FC6) split the row
//    unquoted into a fresh formula cell / hid a leading
//    formula starter. ICS: Georgian unassigned
//    codepoints (U+10C6, U+10C8–10CC, U+10CE/10CF)
//    survived as blank spoofing.
{
  const cps = [
    0x0F18, 0x0F19, 0x0F35, 0x0F37, 0x0F39, 0x0F3E, 0x0F3F,
    ...Array.from({ length: 0x14 }, (_, i) => 0x0F71 + i),
    0x0F86, 0x0F87,
    ...Array.from({ length: 0x0B }, (_, i) => 0x0F8D + i),
    ...Array.from({ length: 0x24 }, (_, i) => 0x0F99 + i),
    0x0FC6,
  ];
  for (const cp of cps) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  const ics = [0x10C6,
    ...Array.from({ length: 5 }, (_, i) => 0x10C8 + i),
    0x10CE, 0x10CF];
  for (const cp of ics)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: animal/object symbols typed plain
//    (🦙 llama, 🦣 mammoth, 🪶 feather, 🪺 nest,
//    🍀 clover, 🌿 herb, 🍃 leaf, 🍂 leaves,
//    🍁 maple, 🌾 wheat, 💐 bouquet, 🌸 blossom,
//    🌺 hibiscus, 🥀 wilted, 🪷 lotus, 🪻 hyacinth)
//    read as wrong password.
{
  const words: Array<[string, string]> = [
    ['🦙', 'llama'], ['🦣', 'mammoth'], ['🪶', 'feather'],
    ['🪺', 'nest'], ['🍀', 'clover'], ['🌿', 'herb'],
    ['🍃', 'leaf'], ['🍂', 'leaves'], ['🍁', 'maple'],
    ['🌾', 'wheat'], ['💐', 'bouquet'], ['🌸', 'blossom'],
    ['🌺', 'hibiscus'], ['🥀', 'wilted'], ['🪷', 'lotus'],
    ['🪻', 'hyacinth'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: day-parts قبل العصر/
//    بعد المغرب/بعد العشاء/قبل العشاء/mitternachts
//    fell back to "now". Impossible forms must still
//    fall back.
{
  const fb = 12345;
  const sunday2230 = new Date(2025, 11, 21, 22, 30).getTime();
  assert.equal(parseUpdatedAt('2025-12-21 1:30 قبل العصر', fb),
    new Date(2025, 11, 21, 13, 30).getTime());
  for (const s of ['2025-12-21 10:30 بعد المغرب',
    '2025-12-21 10:30 بعد العشاء',
    '2025-12-21 10:30 قبل العشاء',
    '2025-12-21 10:30 mitternachts',
    '21.12.2025 10:30 بعد المغرب',
    '21.12.2025 10:30 mitternachts'])
    assert.equal(parseUpdatedAt(s, fb), sunday2230, s);
  assert.equal(parseUpdatedAt('2025-12-21 12:30 mitternachts', fb),
    new Date(2025, 11, 21, 0, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 13:30 بعد المغرب', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 mitternachts', fb), fb);
  assert.equal(parseUpdatedAt('21.12.2025 ,25:30', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round68SettingsMcp20261221: all checks passed');
