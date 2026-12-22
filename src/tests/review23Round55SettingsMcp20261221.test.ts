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

/** Review23 ROUND55 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round55SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: deregister/expel/quit-school
//    spellings (deregistered/de-registered/taken off roll/
//    off roll/name removed from register/شطب اسمه/اتشطب
//    اسمه/حذف اسمه من الكشف/استبعاد نهائي/فصل نهائي/منقطع
//    نهائيا/ترك الدراسة نهائيا/abgemeldet/ausgeschult/
//    Schule verlassen/endgültig abgemeldet/expelled
//    permanently/permanently expelled/disenrolled/
//    unenrolled/removed from school/kicked out of school/
//    اترفد نهائيا/مفصول نهائيا/استبعد نهائيا/شطب نهائي/
//    never returning/ساب المدرسة نهائيا/ترك المدرسة/quit
//    school/dropped out permanently/permanent dropout/vom
//    Unterricht ausgeschlossen) restored live; leave
//    spellings (sabbatical/childcare/care/family care/jury/
//    military/research/exam leave, إجازة والدية/بدون راتب/
//    رعاية/مرافق/عائلية/عسكرية/تجنيد/احتياط/تفرغ/بحثية/
//    امتحانات, career break/Pflegezeit/Wehrdienst/reserve
//    duty/study break/gap year/سنة فراغ/Forschungsurlaub/
//    Prüfungsurlaub) restored active; leave flags+stamps
//    likewise; yep sure/sure yep/ايوه طبعا أكيد/doch ja/yes
//    absolutely/yes certainly/تمام طبعا/طبعا تمام/ماشي
//    أكيد/أكيد ماشي/ok surely/surely ok/klar ja/genau ja/
//    right yes/yes right/true yes/yes true boolish live.
//    Mirrored in hod. (withdrawn untouched.)
{
  const deleted = ['deregistered', 'de-registered',
    'taken off roll', 'off roll',
    'name removed from register', 'شطب اسمه', 'اتشطب اسمه',
    'حذف اسمه من الكشف', 'استبعاد نهائي', 'فصل نهائي',
    'منقطع نهائيا', 'ترك الدراسة نهائيا', 'abgemeldet',
    'ausgeschult', 'Schule verlassen',
    'endgültig abgemeldet', 'expelled permanently',
    'permanently expelled', 'disenrolled', 'unenrolled',
    'removed from school', 'kicked out of school',
    'اترفد نهائيا', 'مفصول نهائيا', 'استبعد نهائيا',
    'شطب نهائي', 'never returning', 'ساب المدرسة نهائيا',
    'ترك المدرسة', 'quit school', 'dropped out permanently',
    'permanent dropout', 'vom Unterricht ausgeschlossen'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['sabbatical leave', 'إجازة والدية',
    'childcare leave', 'إجازة بدون راتب', 'career break',
    'Pflegezeit', 'care leave', 'إجازة رعاية',
    'إجازة مرافق', 'family care leave', 'إجازة عائلية',
    'jury leave', 'military leave', 'إجازة عسكرية',
    'إجازة تجنيد', 'Wehrdienst', 'reserve duty',
    'إجازة احتياط', 'study break', 'gap year', 'سنة فراغ',
    'إجازة تفرغ', 'Forschungsurlaub', 'research leave',
    'إجازة بحثية', 'إجازة امتحانات', 'exam leave',
    'Prüfungsurlaub'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const f of ['isOnSabbaticalLeave', 'sabbaticalLeave',
    'isOnParentalLeave', 'parentalLeave', 'isOnUnpaidLeave',
    'unpaidLeave', 'isOnCareLeave', 'careLeave',
    'isOnMilitaryLeave', 'militaryLeave',
    'isOnChildcareLeave', 'childcareLeave',
    'isOnFamilyLeave', 'familyLeave', 'isOnExamLeave',
    'examLeave'])
    assert.equal(normalizeArchivedState({ [f]: true }).archived, true, f);
  for (const f of ['sabbaticalLeaveAt', 'parentalLeaveAt',
    'unpaidLeaveAt', 'careLeaveAt', 'militaryLeaveAt',
    'childcareLeaveAt', 'familyLeaveAt', 'examLeaveAt'])
    assert.equal(normalizeArchivedState({ [f]: '2026-12-01' }).archived, true, f);
  for (const v of ['yep sure', 'sure yep', 'ايوه طبعا أكيد',
    'doch ja', 'yes absolutely', 'yes certainly',
    'تمام طبعا', 'طبعا تمام', 'ماشي أكيد', 'أكيد ماشي',
    'ok surely', 'surely ok', 'klar ja', 'genau ja',
    'right yes', 'yes right', 'true yes', 'yes true']) {
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
    assert.equal(isHodRecordDeleted({ deleted: v }), true, `hod ${v}`);
  }
  assert.equal(normalizeArchivedState({ deleted: 'لا لا لا' }).deleted, false);
  assert.equal(normalizeArchivedState({ isOnSabbaticalLeave: false }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'deregistered' },
      { id: 's2', name: 'B', status: 'شطب اسمه' },
      { id: 's3', name: 'C', status: 'sabbatical leave' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
}

// 2) MCP keys: Egypt-suffixed/Gulf/Levant/Maghreb/Europe
//    bank accounts (qatarNationalEgypt/emiratesNbdEgypt/
//    abuDhabiCommercialEgypt/saudiNationalBank/alRajhiBank/
//    sabbBank/anbBank/bankAljazira/nationalBankKuwait/
//    commercialBankKuwait/qatarIslamic/ahliBankQatar/
//    bankDhofar/nationalBankOman/arabBankJordan/
//    cairoAmmanBank/housingBankJordan/bankAudi/
//    blomBankLebanon/byblosBank/creditLibanais/
//    attijariBank/banquePopulaire/bmceBank/bankOfAfrica/
//    sparkasseBank/raiffeisenBank/ingBank/belfiusBank/
//    kbcBank/santanderBank/bbvaBank/unicreditBank/
//    intesaBank/bancaIntesa/nordeaBank/otpBank/mbank/
//    pekaoBank/pkoBank/ceskaSporitelna/csobBank/tatraBank/
//    vubBank) survived; *Name keys stay anchored.
{
  const banks = ['qatarNationalEgypt', 'emiratesNbdEgypt',
    'abuDhabiCommercialEgypt', 'saudiNationalBank',
    'alRajhiBank', 'sabbBank', 'anbBank', 'bankAljazira',
    'nationalBankKuwait', 'commercialBankKuwait',
    'qatarIslamic', 'ahliBankQatar', 'bankDhofar',
    'nationalBankOman', 'arabBankJordan', 'cairoAmmanBank',
    'housingBankJordan', 'bankAudi', 'blomBankLebanon',
    'byblosBank', 'creditLibanais', 'attijariBank',
    'banquePopulaire', 'bmceBank', 'bankOfAfrica',
    'sparkasseBank', 'raiffeisenBank', 'ingBank',
    'belfiusBank', 'kbcBank', 'santanderBank', 'bbvaBank',
    'unicreditBank', 'intesaBank', 'bancaIntesa',
    'nordeaBank', 'otpBank', 'mbank', 'pekaoBank', 'pkoBank',
    'ceskaSporitelna', 'csobBank', 'tatraBank', 'vubBank'];
  const leak = banks.map((b) => `${b}Account`);
  const obj: any = { name: 'keep', accountName: 'keep' };
  leak.forEach((k) => { obj[k] = 'x'; });
  banks.forEach((b) => { obj[`${b}Name`] = 'keep'; });
  const out: any = stripCreds(obj);
  for (const k of leak) assert.ok(!(k in out), `${k} stripped`);
  for (const b of banks) assert.equal(out[`${b}Name`], 'keep', b);
  assert.equal(out.accountName, 'keep');
}

// 3) MCP free text: room/furniture labels (cabinet/drawer/
//    wardrobe/closet/pantry/cellar/attic/roof/shed/fence/
//    pool/gym/office/lab code, gate/locker/cabinet/drawer/
//    wardrobe combination, safe deposit/deposit box code,
//    رمز/كود الدولاب/البدروم/السطح/الحديقة/المسبح/المكتب/
//    المختبر/خزانة الملابس, رمز صندوق الأمانات,
//    Schrankcode/Klingelcode/Kellercode/Dachbodencode/
//    Kellerschlüsselcode/Dachcode/Gartencode/Poolcode/
//    Bürocode/Klassenzimmercode/Laborcode/
//    Schließfachnummer) leaked whole; freelance/event/
//    health hosts (fiverr/upwork/freelancer/guru/
//    peopleperhour/toptal/contra/wellfound/angellist/
//    indiegogo/ghost.io/eventzilla/tickettailor/fatsoma/
//    skiddle/dice.com/doximity/veeva/athenahealth) leaked
//    scheme-less.
{
  for (const t of ['cabinet code', 'drawer code',
    'gate combination', 'رمز الدولاب', 'كود الدولاب',
    'Schrankcode', 'Klingelcode', 'Kellercode',
    'Dachbodencode', 'wardrobe code', 'closet code',
    'pantry code', 'cellar code', 'attic code', 'roof code',
    'shed code', 'fence code', 'pool code', 'gym code',
    'office code', 'lab code', 'رمز البدروم', 'كود البدروم',
    'رمز السطح', 'كود السطح', 'كود الحديقة', 'رمز المسبح',
    'كود المسبح', 'رمز المكتب', 'كود المكتب', 'رمز المختبر',
    'Kellerschlüsselcode', 'Dachcode', 'Gartencode',
    'Poolcode', 'Bürocode', 'Klassenzimmercode',
    'Laborcode', 'safe deposit code', 'deposit box code',
    'رمز صندوق الأمانات', 'Schließfachnummer',
    'locker combination', 'cabinet combination',
    'drawer combination', 'wardrobe combination',
    'رمز خزانة الملابس', 'كود خزانة الملابس'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
      `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('cabinet code is required'),
    'cabinet code is required');
  const hosts = ['fiverr.com/abdo', 'upwork.com/abdo',
    'freelancer.com/abdo', 'guru.com/abdo',
    'peopleperhour.com/abdo', 'toptal.com/abdo',
    'contra.com/abdo', 'wellfound.com/abdo',
    'angellist.com/abdo', 'indiegogo.com/abdo',
    'ghost.io/abdo', 'eventzilla.net/abdo',
    'tickettailor.com/abdo', 'fatsoma.com/abdo',
    'skiddle.com/abdo', 'dice.com/abdo', 'doximity.com/abdo',
    'veeva.com/abdo', 'athenahealth.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading + backup
//    sanitizeSchoolSettings / school-note sanitize): weekly
//    استلمت/وصلتني الخطة/الخطة وصلت/شكرا وصلت الخطة/تم
//    الإقرار بالاستلام/أؤكد الاستلام/تم تأكيد وصول الخطة/
//    plan angekommen/eingegangen/ist da/received thanks/
//    acknowledged receipt/receipt acknowledged/bestätige
//    den Erhalt/Plan bestätigt reset to not_sent, plan
//    abgeschickt/versendet/verschickt/submitted plan/habe
//    den Plan gesendet/plan is sent likewise, changes
//    needed/überarbeitung nötig/Korrektur angefordert/في
//    ملاحظات على الخطة/notes on the plan/Anmerkungen zum
//    Plan/عايز تعديلات/bitte überarbeiten/please revise
//    likewise; staff latecomer/متأخر عن الطابور/arrived
//    after first period/دخل بعد الحصة الأولى/spät zur
//    Arbeit/morning delay/late this morning/تأخر صباحا/
//    eingetroffen verspätet showed absence; absence شهادة
//    وفاة/death in family/emergency/مرض الأم/الأب/الزوجة/
//    الزوج/hospital visit/زيارة مستشفى/court summons/
//    استدعاء محكمة/Gerichtstermin/grandmother died/وفاة
//    العم/الخال/العمة/الخالة/uncle/aunt died/wife/husband
//    sick/surgery/حادث سيارة/car accident/Autounfall/
//    إجازة حداد عائلي undefined; scope full school day/
//    entire/whole school/complete/full working/school day
//    undefined; complaint complaint solved/done/is
//    resolved/resolved complaint/تم التعامل مع الشكوى/
//    شكوى محلولة/شكوى تم حلها/Beschwerde ist erledigt
//    counted pending; action action done/أنجز المهمة/
//    completed/finished task/خلصنا المهمة/المهمة خلصت
//    خلاص/task is done/action is complete/Aufgabe ist
//    erledigt/انجزنا المهمة counted active; note لكل
//    الطلاب/all students/جميع الطلاب/الطلاب كلهم/whole
//    class/الفصل كله/die ganze Klasse/entire class/كل
//    الفصل/لطلاب الفصل كلهم/for the whole class/an die
//    ganze Klasse/كل طلاب الفصل/students of the class
//    vanished from the student tab. (half-day + cancelled
//    untouched.)
{
  const confirmed = ['استلمت الخطة', 'وصلتني الخطة',
    'plan angekommen', 'plan eingegangen',
    'acknowledged receipt', 'تم الإقرار بالاستلام',
    'Plan bestätigt', 'الخطة وصلت', 'plan ist da',
    'plan received thanks', 'شكرا وصلت الخطة',
    'receipt acknowledged', 'bestätige den Erhalt',
    'أؤكد الاستلام', 'تم تأكيد وصول الخطة'];
  for (const s of confirmed)
    assert.equal(normalizeWeeklyPlanStatus(s), 'confirmed', s);
  const sent = ['plan abgeschickt', 'plan versendet',
    'submitted plan', 'plan verschickt',
    'habe den Plan gesendet', 'plan is sent'];
  for (const s of sent)
    assert.equal(normalizeWeeklyPlanStatus(s), 'sent', s);
  const issue = ['changes needed', 'überarbeitung nötig',
    'Korrektur angefordert', 'في ملاحظات على الخطة',
    'notes on the plan', 'Anmerkungen zum Plan',
    'عايز تعديلات', 'bitte überarbeiten', 'please revise'];
  for (const s of issue)
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
  const late = ['latecomer', 'متأخر عن الطابور',
    'arrived after first period', 'دخل بعد الحصة الأولى',
    'spät zur Arbeit', 'morning delay', 'late this morning',
    'تأخر صباحا', 'eingetroffen verspätet'];
  for (const s of late)
    assert.equal(normalizeStaffAttendanceType(s), 'late_arrival', s);
  const excused = ['شهادة وفاة', 'death in family',
    'emergency', 'مرض الأم', 'مرض الأب', 'hospital visit',
    'زيارة مستشفى', 'court summons', 'استدعاء محكمة',
    'Gerichtstermin', 'grandmother died', 'وفاة العم',
    'وفاة الخال', 'وفاة العمة', 'وفاة الخالة', 'uncle died',
    'aunt died', 'مرض الزوجة', 'مرض الزوج', 'wife sick',
    'husband sick', 'surgery', 'حادث سيارة', 'car accident',
    'Autounfall', 'إجازة حداد عائلي'];
  for (const s of excused)
    assert.equal(normalizeAbsenceStatus(s), 'excused', s);
  assert.equal(normalizeAbsenceStatus('بدون عذر'), 'unexcused');
  const fullDay = ['full school day', 'entire day',
    'whole school day', 'complete day', 'full working day',
    'school day'];
  for (const s of fullDay)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  const resolved = ['complaint solved', 'تم التعامل مع الشكوى',
    'شكوى محلولة', 'complaint done', 'complaint is resolved',
    'resolved complaint', 'Beschwerde ist erledigt',
    'شكوى تم حلها'];
  for (const s of resolved)
    assert.equal(isParentComplaintResolved({ status: s }), true, s);
  const done = ['action done', 'أنجز المهمة', 'completed task',
    'finished task', 'خلصنا المهمة', 'المهمة خلصت خلاص',
    'task is done', 'action is complete',
    'Aufgabe ist erledigt', 'انجزنا المهمة'];
  for (const s of done)
    assert.equal(isActionPlanActive({ status: s }), false, s);
  assert.equal(isActionPlanActive({ status: 'قيد المتابعة' }), true);
  const noteStudent = ['لكل الطلاب', 'all students',
    'جميع الطلاب', 'الطلاب كلهم', 'whole class',
    'الفصل كله', 'die ganze Klasse', 'entire class',
    'كل الفصل', 'لطلاب الفصل كلهم', 'for the whole class',
    'an die ganze Klasse', 'كل طلاب الفصل',
    'students of the class'];
  for (const s of noteStudent)
    assert.equal(normalizeSchoolNoteType(s), 'student', s);
  const ss: any = sanitizeSchoolSettings({
    weeklyPlanStatuses: [
      ...confirmed.map((status, i) => ({ id: `c${i}`, status })),
      ...sent.map((status, i) => ({ id: `s${i}`, status })),
      ...issue.map((status, i) => ({ id: `i${i}`, status })),
    ],
    stageReports: [
      { id: 'r1', status: 'plan abgeschickt' },
      { id: 'r2', status: 'plan versendet' },
    ],
    staffAttendanceRecords: late.map((type, i) => ({
      id: `a${i}`, type,
      absenceScope: fullDay[i % fullDay.length],
      absenceStatus: excused[i % excused.length],
    })),
    parentComplaints: resolved.map((status, i) => ({ id: `p${i}`, status })),
    actionPlans: [
      ...done.map((status, i) => ({ id: `d${i}`, status })),
      { id: 'd9', status: 'قيد المتابعة' },
    ],
  });
  assert.deepEqual(ss.weeklyPlanStatuses.map((w: any) => w.status),
    [...confirmed.map(() => 'confirmed'),
      ...sent.map(() => 'sent'), ...issue.map(() => 'issue')]);
  assert.deepEqual(ss.stageReports.map((r: any) => r.status),
    ['sent', 'sent']);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.type),
    late.map(() => 'late_arrival'));
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.absenceScope),
    late.map(() => 'full_day'));
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.absenceStatus),
    late.map(() => 'excused'));
  assert.deepEqual(ss.parentComplaints.map((c: any) => c.status),
    resolved.map(() => 'resolved'));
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
//    strings: تشغيل المنبه, wecker einschalten, تنبيه
//    الحصة, unterrichtserinnerung, nachrichtenvorlagen
//    ändern, لون التمييز, إرسال واتساب, إلغاء المنبه,
//    wecker deaktivieren, تفعيل التنبيهات,
//    benachrichtigungen aktivieren, قوالب جاهزة,
//    elternnachrichten vorlagen, رسالة للأهالي, app farben
//    ändern, lehrerdaten ändern, موعد الحصة, حضور الطلاب
//    never matched.
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const backup = 'backup restore export import data health cleanup reset delete نسخ احتياطي استعادة بيانات حذف تنظيف';
  const msg = 'messages whatsapp templates parent homework attendance zapfast external app desktop رسائل قوالب واتساب أولياء أمور زاب فاست كمبيوتر';
  const theme = 'theme appearance color accent dark light amoled tinted language arabic english german ثيم لون مظهر داكن فاتح لغة عربي';
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const profile = 'profile teacher name email schedule hours currency ملف شخصي اسم معلم ساعات عمل عملة';
  const cases: Array<[string, string]> = [
    [notif, 'تشغيل المنبه'], [notif, 'wecker einschalten'],
    [notif, 'تنبيه الحصة'], [notif, 'unterrichtserinnerung'],
    [msg, 'nachrichtenvorlagen ändern'], [theme, 'لون التمييز'],
    [msg, 'إرسال واتساب'], [notif, 'إلغاء المنبه'],
    [notif, 'wecker deaktivieren'], [notif, 'تفعيل التنبيهات'],
    [notif, 'benachrichtigungen aktivieren'],
    [msg, 'قوالب جاهزة'], [msg, 'elternnachrichten vorlagen'],
    [msg, 'رسالة للأهالي'], [theme, 'app farben ändern'],
    [profile, 'lehrerdaten ändern'], [notif, 'موعد الحصة'],
    [msg, 'حضور الطلاب'],
  ];
  for (const [kw, q] of cases)
    assert.ok(matchesSettingsSearch(item(kw) as any, q), `${q} -> ${kw}`);
  assert.ok(!matchesSettingsSearch(item(backup) as any, 'تشغيل المنبه'));
}

// 6) CSV: Kharoshthi/Brahmi/Mahajani/Khudawadi/Grantha/
//    Modi/Bhaiksuki/Marchen/Siddham/Nyiakeng/Wancho/Yi/
//    Meetei marks (U+10A50/10A51, U+11047–1104D,
//    U+11140–11143, U+11238–1123E, U+11660–1166C,
//    U+16A6E/16A6F, U+16AF0–16AF4, U+16B44/16B45,
//    U+1BC9C–1BC9F, U+1DA87–1DA8B, U+1E14F, U+1E2FF,
//    U+A6F2–A6F7, U+ABEB) split the row unquoted into a
//    fresh formula cell / hid a leading formula starter.
//    ICS: unassigned codepoints (U+05EC–05EE/05F5–05FF,
//    U+1C89–1C8F, U+2FE0–2FEF, U+31EF, U+A7CB–A7CF)
//    survived as blank spoofing.
{
  const cps = [
    0x10A50, 0x10A51,
    ...Array.from({ length: 7 }, (_, i) => 0x11047 + i),
    ...Array.from({ length: 4 }, (_, i) => 0x11140 + i),
    ...Array.from({ length: 7 }, (_, i) => 0x11238 + i),
    ...Array.from({ length: 13 }, (_, i) => 0x11660 + i),
    0x16A6E, 0x16A6F,
    ...Array.from({ length: 5 }, (_, i) => 0x16AF0 + i),
    0x16B44, 0x16B45,
    ...Array.from({ length: 4 }, (_, i) => 0x1BC9C + i),
    ...Array.from({ length: 5 }, (_, i) => 0x1DA87 + i),
    0x1E14F, 0x1E2FF,
    ...Array.from({ length: 6 }, (_, i) => 0xA6F2 + i),
    0xABEB,
  ];
  for (const cp of cps) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  const ics = [
    0x05EC, 0x05ED, 0x05EE,
    ...Array.from({ length: 11 }, (_, i) => 0x05F5 + i),
    ...Array.from({ length: 7 }, (_, i) => 0x1C89 + i),
    ...Array.from({ length: 16 }, (_, i) => 0x2FE0 + i),
    0x31EF,
    ...Array.from({ length: 5 }, (_, i) => 0xA7CB + i),
  ];
  for (const cp of ics)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: astro/religion/game/misc symbols
//    typed plain (☈ thunderstorm, ☊ ascending node, ☋
//    descending node, ☌ conjunction, ☍ opposition, ☑
//    ballot box with check, ☖/☗ shogi, ☙ floral heart,
//    ☨ cross of lorraine, ☩ cross of jerusalem, ☫ farsi,
//    ☬ khanda, ☰–☷ trigrams, ☻ smile, ♤ spade, ♰/♱ cross,
//    ♲/♳ recycle, ⚆–⚉ circle, ⚊/⚋ monogram, ⚌–⚏ digram,
//    ⚞/⚟ three lines, ⚭ marriage, ⚮ divorce, ⚯ unmarried,
//    ⚲ neuter, ⚳ ceres, ⚴ pallas, ⚵ juno, ⚶ vesta, ⚷
//    chiron, ⚸ black moon, ⚹ sextile, ⚺ semisextile, ⚻
//    quincunx, ⚼ sesquiquadrate, ⚐/⚑ flag, ⚒ hammer and
//    pick, ⚚ staff of hermes, ⚝ star, ⚢ female, ⚣ male,
//    ⚧ transgender, ⚪/⚫ circle, ⛆ rain)
//    read as wrong password — no NFKC decomposition
//    reaches them.
{
  const words: Array<[string, string]> = [
    ['☈', 'thunderstorm'], ['☊', 'ascending node'],
    ['☋', 'descending node'], ['☌', 'conjunction'],
    ['☍', 'opposition'], ['☑', 'ballot box with check'],
    ['☖', 'shogi'], ['☗', 'shogi'], ['☙', 'floral heart'],
    ['☨', 'cross of lorraine'],
    ['☩', 'cross of jerusalem'], ['☫', 'farsi'],
    ['☬', 'khanda'], ['☰', 'trigram heaven'],
    ['☱', 'trigram lake'], ['☲', 'trigram fire'],
    ['☳', 'trigram thunder'], ['☴', 'trigram wind'],
    ['☵', 'trigram water'], ['☶', 'trigram mountain'],
    ['☷', 'trigram earth'], ['☻', 'smile'],
    ['♤', 'spade'], ['♰', 'cross'], ['♱', 'cross'],
    ['♲', 'recycle'], ['♳', 'recycle'], ['⚆', 'circle'],
    ['⚇', 'circle'], ['⚈', 'circle'], ['⚉', 'circle'],
    ['⚊', 'monogram'], ['⚋', 'monogram'], ['⚌', 'digram'],
    ['⚍', 'digram'], ['⚎', 'digram'], ['⚏', 'digram'],
    ['⚞', 'three lines'], ['⚟', 'three lines'],
    ['⚭', 'marriage'], ['⚮', 'divorce'],
    ['⚯', 'unmarried'], ['⚲', 'neuter'], ['⚳', 'ceres'],
    ['⚴', 'pallas'], ['⚵', 'juno'], ['⚶', 'vesta'],
    ['⚷', 'chiron'], ['⚸', 'black moon'], ['⚹', 'sextile'],
    ['⚺', 'semisextile'], ['⚻', 'quincunx'],
    ['⚼', 'sesquiquadrate'], ['⚐', 'flag'],
    ['⚑', 'flag'], ['⚒', 'hammer and pick'],
    ['⚚', 'staff of hermes'], ['⚝', 'star'],
    ['⚢', 'female'], ['⚣', 'male'], ['⚧', 'transgender'],
    ['⚪', 'circle'], ['⚫', 'circle'], ['⛆', 'rain'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: slash/dotted YMD with an
//    am-pm or hour-only time (2025/12/21 10pm /
//    2025/12/21 10:30pm / 2025/12/21T10pm / 2025.12.21 22 /
//    2025.12.21 10pm / 2025.12.21T22), a compact datetime
//    with minutes/seconds (202512212230 read as a 1976
//    epoch, 20251221223015 fell back), an h-notation time
//    with m suffix or after a DMY/ordinal date
//    (2025-12-21 22h30m / 21/12/2025 22h30 read 22:00 /
//    21-12-2025 22h30 read 22:00 / 2025-355 22h30), a
//    week/ordinal date with seconds (2025-W51-7T22:30:15 /
//    2025-355T22:30:15) and underscore/space YMD with an
//    hour (2025_12_21 22 / 2025_12_21T22 / 2025 12 21 22)
//    fell back to "now" / a wrong stamp and a stale copy
//    won merges. Impossible forms must still fall back.
{
  const fb = 12345;
  const sunday22 = new Date(2025, 11, 21, 22, 0).getTime();
  const sunday2230 = new Date(2025, 11, 21, 22, 30).getTime();
  const sunday223015 = new Date(2025, 11, 21, 22, 30, 15).getTime();
  for (const s of ['2025/12/21 10pm', '2025/12/21T10pm',
    '2025.12.21 22', '2025.12.21 10pm', '2025.12.21T22',
    '2025122122', '2025_12_21 22', '2025_12_21T22',
    '2025 12 21 22'])
    assert.equal(parseUpdatedAt(s, fb), sunday22, s);
  for (const s of ['2025/12/21 10:30pm', '202512212230',
    '2025-12-21 22h30m', '21/12/2025 22h30',
    '21-12-2025 22h30', '2025-355 22h30'])
    assert.equal(parseUpdatedAt(s, fb), sunday2230, s);
  for (const s of ['20251221223015', '2025-W51-7T22:30:15',
    '2025-355T22:30:15'])
    assert.equal(parseUpdatedAt(s, fb), sunday223015, s);
  assert.equal(parseUpdatedAt('2025/12/21 13pm', fb), fb);
  assert.equal(parseUpdatedAt('2025.12.21 25', fb), fb);
  assert.equal(parseUpdatedAt('202512212530', fb), fb);
  assert.equal(parseUpdatedAt('20251221223060', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 25h30m', fb), fb);
  assert.equal(parseUpdatedAt('21/12/2025 25h30', fb), fb);
  assert.equal(parseUpdatedAt('2025-W51-7T22:30:60', fb), fb);
  assert.equal(parseUpdatedAt('2025_13_21 22', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round55SettingsMcp20261221: all checks passed');
