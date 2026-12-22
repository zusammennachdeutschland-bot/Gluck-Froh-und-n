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

/** Review23 ROUND56 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round56SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: school-expulsion spellings (struck
//    off register/removed from register/name struck off/off
//    the register/deregistration/permanently disenrolled/
//    disenrolled permanently/unenrolled permanently/
//    expelled from school/dismissed from school/
//    permanently dismissed/school expulsion/طرد من
//    المدرسة/مطرود من المدرسة/فصل من المدرسة/مفصول من
//    المدرسة/استبعاد من المدرسة/شطب من المدرسة/حذف من
//    المدرسة/منقطع عن الدراسة نهائيا/ترك التعليم نهائيا/
//    ساب التعليم/von der Schule verwiesen/der Schule
//    verwiesen/Schulverweis/endgültig ausgeschlossen/von
//    der Schule ausgeschlossen/aus der Schule
//    ausgeschlossen/Schule endgültig verlassen/endgültig
//    die Schule verlassen) restored live; wedding/honeymoon/
//    religious/pilgrimage/voting/election/training/
//    conference leave, إجازة زواج/عمرة/انتخابات/تدريب/
//    مؤتمر, sabbatical year/gap semester/Urlaubssemester/
//    Freistellung/freigestellt/beurlaubt ohne Bezüge/
//    Elternkarenz/Karenz/Bildungskarenz/Pflegekarenz/
//    Familienpflegezeit/partial retirement/تقاعد جزئي/
//    early retirement/تقاعد مبكر restored active; leave
//    flags+stamps likewise; yeah sure/sure yeah/yep
//    absolutely/absolutely yep/ok yes/yes ok/okay yes/yes
//    okay/jawohl ja/ja jawohl/genau doch/doch genau/sicher
//    doch/doch sicher/ايوه حاضر/حاضر ايوه/تمام حاضر/حاضر
//    تمام/ماشي حاضر/طبعا حاضر/أكيد حاضر boolish live.
//    Mirrored in hod. (withdrawn untouched.)
{
  const deleted = ['struck off register',
    'removed from register', 'name struck off',
    'off the register', 'deregistration',
    'permanently disenrolled', 'disenrolled permanently',
    'unenrolled permanently', 'expelled from school',
    'dismissed from school', 'permanently dismissed',
    'school expulsion', 'طرد من المدرسة', 'مطرود من المدرسة',
    'فصل من المدرسة', 'مفصول من المدرسة',
    'استبعاد من المدرسة', 'شطب من المدرسة', 'حذف من المدرسة',
    'منقطع عن الدراسة نهائيا', 'ترك التعليم نهائيا',
    'ساب التعليم', 'von der Schule verwiesen',
    'der Schule verwiesen', 'Schulverweis',
    'endgültig ausgeschlossen',
    'von der Schule ausgeschlossen',
    'aus der Schule ausgeschlossen',
    'Schule endgültig verlassen',
    'endgültig die Schule verlassen'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['wedding leave', 'honeymoon leave',
    'إجازة زواج', 'religious leave', 'pilgrimage leave',
    'إجازة عمرة', 'umrah leave', 'voting leave',
    'election leave', 'إجازة انتخابات', 'training leave',
    'إجازة تدريب', 'conference leave', 'إجازة مؤتمر',
    'sabbatical year', 'gap semester', 'Urlaubssemester',
    'Freistellung', 'freigestellt', 'beurlaubt ohne Bezüge',
    'Elternkarenz', 'Karenz', 'Bildungskarenz',
    'Pflegekarenz', 'Familienpflegezeit',
    'partial retirement', 'تقاعد جزئي', 'early retirement',
    'تقاعد مبكر'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const f of ['isOnWeddingLeave', 'weddingLeave',
    'isOnHoneymoonLeave', 'honeymoonLeave',
    'isOnReligiousLeave', 'religiousLeave',
    'isOnPilgrimageLeave', 'pilgrimageLeave',
    'isOnVotingLeave', 'votingLeave', 'isOnElectionLeave',
    'electionLeave', 'isOnTrainingLeave', 'trainingLeave',
    'isOnConferenceLeave', 'conferenceLeave',
    'isOnSabbaticalYear', 'sabbaticalYear', 'gapSemester',
    'isGapSemester', 'isFreigestellt', 'freigestellt',
    'isOnKarenz', 'karenz', 'partialRetirement',
    'isPartialRetirement', 'earlyRetirement',
    'isEarlyRetirement'])
    assert.equal(normalizeArchivedState({ [f]: true }).archived, true, f);
  for (const f of ['weddingLeaveAt', 'honeymoonLeaveAt',
    'religiousLeaveAt', 'pilgrimageLeaveAt', 'votingLeaveAt',
    'electionLeaveAt', 'trainingLeaveAt',
    'conferenceLeaveAt', 'sabbaticalYearAt', 'gapSemesterAt',
    'freigestelltAt', 'karenzAt', 'partialRetirementAt',
    'earlyRetirementAt'])
    assert.equal(normalizeArchivedState({ [f]: '2026-12-01' }).archived, true, f);
  for (const v of ['yeah sure', 'sure yeah', 'yep absolutely',
    'absolutely yep', 'ok yes', 'yes ok', 'okay yes',
    'yes okay', 'jawohl ja', 'ja jawohl', 'genau doch',
    'doch genau', 'sicher doch', 'doch sicher', 'ايوه حاضر',
    'حاضر ايوه', 'تمام حاضر', 'حاضر تمام', 'ماشي حاضر',
    'طبعا حاضر', 'أكيد حاضر']) {
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
    assert.equal(isHodRecordDeleted({ deleted: v }), true, `hod ${v}`);
  }
  assert.equal(normalizeArchivedState({ deleted: 'لا لا لا' }).deleted, false);
  assert.equal(normalizeArchivedState({ isOnWeddingLeave: false }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'struck off register' },
      { id: 's2', name: 'B', status: 'طرد من المدرسة' },
      { id: 's3', name: 'C', status: 'wedding leave' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
}

// 2) MCP keys: full-name bank accounts (commercial
//    InternationalBank/housingAndDevelopmentBank/
//    arabAfricanBank/creditAgricoleBank/qnbAlahliBank/
//    ahliUnitedBank/firstAbuDhabiBank/abuDhabiIslamicBank/
//    dubaiIslamicBank/emiratesIslamicBank/
//    sharjahIslamicBank/commercialBankOfDubai/
//    nationalBankOfFujairah/ahliBankOman/
//    soharInternationalBank/bankNizwa/gulfBankKuwait/
//    kuwaitFinanceHouse/saudiBritishBank/
//    saudiInvestmentBank/arabNationalBank/qatarNationalBank/
//    dohaBankQatar/masrafAlRayanBank/arabBankPalestine/
//    bankOfPalestine/jordanKuwaitBank/jordanIslamicBank/
//    fransabankLebanon/bankMedLebanon/creditLibanaisBank/
//    attijariwafaBank/banquePopulaireMorocco/cihBank/
//    cfgBank/sparkasseBerlin/berlinerSparkasse/
//    hamburgerSparkasse/stadtsparkasse/kreissparkasse/
//    volksbankBerlin/ingDiba/dkbBank/consorsBank/
//    comdirectBank/flatexBank/tradeRepublicBank/
//    scalableBank/vividBank/pentaBank/holviBank/
//    kontistBank/finomBank) survived; *Name keys anchored.
{
  const banks = ['commercialInternationalBank',
    'housingAndDevelopmentBank', 'arabAfricanBank',
    'creditAgricoleBank', 'qnbAlahliBank', 'ahliUnitedBank',
    'firstAbuDhabiBank', 'abuDhabiIslamicBank',
    'dubaiIslamicBank', 'emiratesIslamicBank',
    'sharjahIslamicBank', 'commercialBankOfDubai',
    'nationalBankOfFujairah', 'ahliBankOman',
    'soharInternationalBank', 'bankNizwa', 'gulfBankKuwait',
    'kuwaitFinanceHouse', 'saudiBritishBank',
    'saudiInvestmentBank', 'arabNationalBank',
    'qatarNationalBank', 'dohaBankQatar',
    'masrafAlRayanBank', 'arabBankPalestine',
    'bankOfPalestine', 'jordanKuwaitBank',
    'jordanIslamicBank', 'fransabankLebanon',
    'bankMedLebanon', 'creditLibanaisBank',
    'attijariwafaBank', 'banquePopulaireMorocco', 'cihBank',
    'cfgBank', 'sparkasseBerlin', 'berlinerSparkasse',
    'hamburgerSparkasse', 'stadtsparkasse', 'kreissparkasse',
    'volksbankBerlin', 'ingDiba', 'dkbBank', 'consorsBank',
    'comdirectBank', 'flatexBank', 'tradeRepublicBank',
    'scalableBank', 'vividBank', 'pentaBank', 'holviBank',
    'kontistBank', 'finomBank'];
  const leak = banks.map((b) => `${b}Account`);
  const obj: any = { name: 'keep', accountName: 'keep' };
  leak.forEach((k) => { obj[k] = 'x'; });
  banks.forEach((b) => { obj[`${b}Name`] = 'keep'; });
  const out: any = stripCreds(obj);
  for (const k of leak) assert.ok(!(k in out), `${k} stripped`);
  for (const b of banks) assert.equal(out[`${b}Name`], 'keep', b);
  assert.equal(out.accountName, 'keep');
}

// 3) MCP free text: room/door labels (bedroom/bathroom/
//    kitchen/living room/balcony/terrace/garden gate/front
//    door combination/back door/side door/entrance/
//    stairwell/hallway/corridor code, رمز/كود غرفة النوم/
//    الحمام/المطبخ/البلكونة/التراس/المدخل/السلم,
//    Schlafzimmercode/Badezimmercode/Küchencode/
//    Wohnzimmercode/Balkoncode/Terrassencode/Eingangscode/
//    Treppenhauscode/Flurcode/Haustürcode/Hintertürcode/
//    Seiteneingangscode, strongbox/cash box/money box code)
//    leaked whole; freelance/event/health hosts (99designs/
//    malt/hired/universe/songkick/webmd/designcrowd/
//    crowdspring/twine/talent.io/triplebyte/otta/hackajob/
//    tixr/axs/seetickets/bandsintown/mayoclinic/
//    clevelandclinic) leaked scheme-less.
{
  for (const t of ['bedroom code', 'bathroom code',
    'kitchen code', 'living room code', 'balcony code',
    'terrace code', 'garden gate code',
    'front door combination', 'back door code',
    'side door code', 'entrance code', 'stairwell code',
    'hallway code', 'corridor code', 'رمز غرفة النوم',
    'كود غرفة النوم', 'رمز الحمام', 'كود الحمام',
    'رمز المطبخ', 'كود المطبخ', 'رمز البلكونة',
    'كود التراس', 'رمز المدخل', 'كود المدخل', 'رمز السلم',
    'كود السلم', 'Schlafzimmercode', 'Badezimmercode',
    'Küchencode', 'Wohnzimmercode', 'Balkoncode',
    'Terrassencode', 'Eingangscode', 'Treppenhauscode',
    'Flurcode', 'Haustürcode', 'Hintertürcode',
    'Seiteneingangscode', 'strongbox code', 'cash box code',
    'money box code'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
      `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('bedroom code is required'),
    'bedroom code is required');
  const hosts = ['99designs.com/abdo', 'malt.com/abdo',
    'hired.com/abdo', 'universe.com/abdo',
    'songkick.com/abdo', 'webmd.com/abdo',
    'designcrowd.com/abdo', 'crowdspring.com/abdo',
    'twine.net/abdo', 'talent.io/abdo',
    'triplebyte.com/abdo', 'otta.com/abdo',
    'hackajob.co/abdo', 'tixr.com/abdo', 'axs.com/abdo',
    'seetickets.com/abdo', 'bandsintown.com/abdo',
    'mayoclinic.org/abdo', 'clevelandclinic.org/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading + backup
//    sanitizeSchoolSettings / school-note sanitize): weekly
//    وصلت الخطة شكرا/تم استلام خطتك/استلمت خطتك/plan
//    erhalten danke/danke plan erhalten/thanks plan
//    received/received the plan/got the plan/plan got it/
//    استلمتها شكرا/وصلتني شكرا/Empfang bestätigt danke
//    reset to not_sent, plan übermittelt/the plan is sent/
//    plan has been sent/sent you the plan/أرسلت لك الخطة/
//    بعتلك الخطة/habe den Plan abgeschickt/plan wurde
//    gesendet/الخطة أرسلت/تم إرسال خطتي likewise, needs
//    revision please/bitte korrigieren Sie/في تعديلات
//    مطلوبة/مطلوب تعديلات/Korrekturen nötig/Änderungen
//    nötig/please make changes/يرجى إجراء التعديلات/
//    عليها تعديلات مطلوبة likewise; staff arrived tardy/
//    tardy/متأخر اليوم/تأخر اليوم/zu spät zur Schule/spät
//    zur Schule/late to class/متأخر عن الحصة/tardy arrival/
//    late arrival today/حضر متأخر اليوم/وصل متأخر اليوم/
//    verspätet zur Schule/spät eingetroffen/eingetroffen
//    zu spät showed absence; absence grandfather/father/
//    mother died/وفاة زوجته/وفاة زوجها/son/daughter sick/
//    ابنه في المستشفى/بنته في المستشفى/dental/eye surgery/
//    عملية في العين/broken arm/كسر في الذراع/fracture/
//    إصابة عمل/work injury/Arbeitsunfall/traffic accident/
//    حادث مرور/Verkehrsunfall/police summons/استدعاء
//    شرطة/military summons/استدعاء جيش undefined; scope
//    entire school/whole working/full day at school/يوم
//    مدرسي كامل/اليوم المدرسي كله/voller Schultag/
//    kompletter Tag/complete school day/دوام كامل
//    undefined; complaint complaint fixed/تم إصلاح
//    الشكوى/الشكوى اتصلحت/Beschwerde behoben/Beschwerde
//    gelöst worden/issue resolved/تم حل المشكلة نهائيا/
//    complaint settled/شكوى تسوت/تمت تسوية الشكوى counted
//    pending; action action finished/المهمة أنجزت/task
//    accomplished/mission done/خلصنا الشغل/الشغل خلص/
//    Arbeit erledigt/Aufgabe fertig/action accomplished/
//    تم إنجاز العمل/العمل أنجز counted active; note لجميع
//    الطلاب والطالبات/all the students/كل الطلاب
//    والطالبات/alle Schülerinnen und Schüler/students and
//    pupils/الطلاب والطالبات كلهم/for all pupils/لكل
//    تلميذ/every pupil/طلاب المدرسة كلهم/pupils of the
//    class/تلاميذ الفصل كلهم vanished from the student
//    tab. (half-day + cancelled untouched.)
{
  const confirmed = ['وصلت الخطة شكرا', 'تم استلام خطتك',
    'استلمت خطتك', 'plan erhalten danke',
    'danke plan erhalten', 'thanks plan received',
    'received the plan', 'got the plan', 'plan got it',
    'استلمتها شكرا', 'وصلتني شكرا', 'Empfang bestätigt danke'];
  for (const s of confirmed)
    assert.equal(normalizeWeeklyPlanStatus(s), 'confirmed', s);
  const sent = ['plan übermittelt', 'the plan is sent',
    'plan has been sent', 'sent you the plan',
    'أرسلت لك الخطة', 'بعتلك الخطة',
    'habe den Plan abgeschickt', 'plan wurde gesendet',
    'الخطة أرسلت', 'تم إرسال خطتي'];
  for (const s of sent)
    assert.equal(normalizeWeeklyPlanStatus(s), 'sent', s);
  const issue = ['needs revision please',
    'bitte korrigieren Sie', 'في تعديلات مطلوبة',
    'مطلوب تعديلات', 'Korrekturen nötig', 'Änderungen nötig',
    'please make changes', 'يرجى إجراء التعديلات',
    'عليها تعديلات مطلوبة'];
  for (const s of issue)
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
  const late = ['arrived tardy', 'tardy', 'متأخر اليوم',
    'تأخر اليوم', 'zu spät zur Schule', 'spät zur Schule',
    'late to class', 'متأخر عن الحصة', 'tardy arrival',
    'late arrival today', 'حضر متأخر اليوم',
    'وصل متأخر اليوم', 'verspätet zur Schule',
    'spät eingetroffen', 'eingetroffen zu spät'];
  for (const s of late)
    assert.equal(normalizeStaffAttendanceType(s), 'late_arrival', s);
  const excused = ['grandfather died', 'father died',
    'mother died', 'وفاة زوجته', 'وفاة زوجها', 'son sick',
    'daughter sick', 'ابنه في المستشفى', 'بنته في المستشفى',
    'dental surgery', 'eye surgery', 'عملية في العين',
    'broken arm', 'كسر في الذراع', 'fracture', 'إصابة عمل',
    'work injury', 'Arbeitsunfall', 'traffic accident',
    'حادث مرور', 'Verkehrsunfall', 'police summons',
    'استدعاء شرطة', 'military summons', 'استدعاء جيش'];
  for (const s of excused)
    assert.equal(normalizeAbsenceStatus(s), 'excused', s);
  assert.equal(normalizeAbsenceStatus('بدون عذر'), 'unexcused');
  const fullDay = ['entire school day', 'whole working day',
    'full day at school', 'يوم مدرسي كامل',
    'اليوم المدرسي كله', 'voller Schultag', 'kompletter Tag',
    'complete school day', 'دوام كامل'];
  for (const s of fullDay)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  const resolved = ['complaint fixed', 'تم إصلاح الشكوى',
    'الشكوى اتصلحت', 'Beschwerde behoben',
    'Beschwerde gelöst worden', 'issue resolved',
    'تم حل المشكلة نهائيا', 'complaint settled',
    'شكوى تسوت', 'تمت تسوية الشكوى'];
  for (const s of resolved)
    assert.equal(isParentComplaintResolved({ status: s }), true, s);
  const done = ['action finished', 'المهمة أنجزت',
    'task accomplished', 'mission done', 'خلصنا الشغل',
    'الشغل خلص', 'Arbeit erledigt', 'Aufgabe fertig',
    'action accomplished', 'تم إنجاز العمل', 'العمل أنجز'];
  for (const s of done)
    assert.equal(isActionPlanActive({ status: s }), false, s);
  assert.equal(isActionPlanActive({ status: 'قيد المتابعة' }), true);
  const noteStudent = ['لجميع الطلاب والطالبات',
    'all the students', 'كل الطلاب والطالبات',
    'alle Schülerinnen und Schüler', 'students and pupils',
    'الطلاب والطالبات كلهم', 'for all pupils', 'لكل تلميذ',
    'every pupil', 'طلاب المدرسة كلهم', 'pupils of the class',
    'تلاميذ الفصل كلهم'];
  for (const s of noteStudent)
    assert.equal(normalizeSchoolNoteType(s), 'student', s);
  const ss: any = sanitizeSchoolSettings({
    weeklyPlanStatuses: [
      ...confirmed.map((status, i) => ({ id: `c${i}`, status })),
      ...sent.map((status, i) => ({ id: `s${i}`, status })),
      ...issue.map((status, i) => ({ id: `i${i}`, status })),
    ],
    stageReports: [
      { id: 'r1', status: 'plan übermittelt' },
      { id: 'r2', status: 'the plan is sent' },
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
//    strings: إيقاف التنبيهات, notifications deaktivieren,
//    تغيير صوت المنبه, alarmton einstellen, قوالب رسائل
//    جاهزة, nachrichtenvorlagen bearbeiten, تغيير لون
//    التطبيق, app hintergrund ändern, تعديل بيانات
//    المعلم, lehrerprofil bearbeiten, مواعيد الحصص,
//    stundenzeiten ändern, غياب الطلاب,
//    schüleranwesenheit never matched.
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const backup = 'backup restore export import data health cleanup reset delete نسخ احتياطي استعادة بيانات حذف تنظيف';
  const msg = 'messages whatsapp templates parent homework attendance zapfast external app desktop رسائل قوالب واتساب أولياء أمور زاب فاست كمبيوتر';
  const theme = 'theme appearance color accent dark light amoled tinted language arabic english german ثيم لون مظهر داكن فاتح لغة عربي';
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const profile = 'profile teacher name email schedule hours currency ملف شخصي اسم معلم ساعات عمل عملة';
  const cases: Array<[string, string]> = [
    [notif, 'إيقاف التنبيهات'],
    [notif, 'notifications deaktivieren'],
    [notif, 'تغيير صوت المنبه'],
    [notif, 'alarmton einstellen'],
    [msg, 'قوالب رسائل جاهزة'],
    [msg, 'nachrichtenvorlagen bearbeiten'],
    [theme, 'تغيير لون التطبيق'],
    [theme, 'app hintergrund ändern'],
    [profile, 'تعديل بيانات المعلم'],
    [profile, 'lehrerprofil bearbeiten'],
    [notif, 'مواعيد الحصص'],
    [profile, 'stundenzeiten ändern'],
    [msg, 'غياب الطلاب'],
    [msg, 'schüleranwesenheit'],
  ];
  for (const [kw, q] of cases)
    assert.ok(matchesSettingsSearch(item(kw) as any, q), `${q} -> ${kw}`);
  assert.ok(!matchesSettingsSearch(item(backup) as any, 'إيقاف التنبيهات'));
}

// 6) CSV: Armenian/Hebrew/Tibetan/Canadian/Buginese/Tai
//    Tham/Balinese/Lepcha/Saurashtra/Sundanese/Syloti/
//    Devanagari marks (U+058A, U+05BE, U+0F3A–0F3D, U+1400,
//    U+1A1E–1A1F, U+1AA0–1AA6, U+1AA8–1AAD, U+1B4E–1B4F,
//    U+1B7D–1B7F, U+1BFC–1BFF, U+1C3B–1C3F, U+1C7E–1C7F,
//    U+1CC0–1CC7, U+1CD3) split the row unquoted into a
//    fresh formula cell / hid a leading formula starter.
//    ICS: unassigned codepoints (U+05C8–05CF, U+070E,
//    U+074B–074C, U+07B2–07BF, U+07FB–07FC, U+082E–082F,
//    U+083F, U+085C–085D, U+085F, U+086B–086F) survived as
//    blank spoofing.
{
  const cps = [
    0x058A, 0x05BE,
    ...Array.from({ length: 4 }, (_, i) => 0x0F3A + i),
    0x1400, 0x1A1E, 0x1A1F,
    ...Array.from({ length: 7 }, (_, i) => 0x1AA0 + i),
    ...Array.from({ length: 6 }, (_, i) => 0x1AA8 + i),
    0x1B4E, 0x1B4F,
    ...Array.from({ length: 3 }, (_, i) => 0x1B7D + i),
    ...Array.from({ length: 4 }, (_, i) => 0x1BFC + i),
    ...Array.from({ length: 5 }, (_, i) => 0x1C3B + i),
    0x1C7E, 0x1C7F,
    ...Array.from({ length: 8 }, (_, i) => 0x1CC0 + i),
    0x1CD3,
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
    ...Array.from({ length: 8 }, (_, i) => 0x05C8 + i),
    0x070E, 0x074B, 0x074C,
    ...Array.from({ length: 14 }, (_, i) => 0x07B2 + i),
    0x07FB, 0x07FC, 0x082E, 0x082F, 0x083F, 0x085C, 0x085D,
    0x085F,
    ...Array.from({ length: 5 }, (_, i) => 0x086B + i),
  ];
  for (const cp of ics)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: checker/traffic/dingbat symbols typed
//    plain (⛀/⛂ checker, ⛁/⛃ checker king, ⛉/⛊ shogi,
//    ⛋ diamond square, ⛌ crossing lanes, ⛍ disabled car,
//    ⛐ car sliding, ⛕ one way, ⛖/⛗ two way, ⛚ drive
//    slow, ⛛ triangle, ⛜ no entry, ⛝ saltire square, ⛞
//    falling diagonal, ⛟ truck, ⛠ restricted entry, ⛨
//    shield cross, ⛭/⛮ gear, ⛯ lighthouse, ⛶ square
//    corners, ⛻ bank, ⛿ flag, ✀✁✃✄ scissors, ✆ phone,
//    ✇ tape drive, ✊ fist, ✋ hand, ✌ victory, ✍ writing
//    hand, ✎/✐ pencil, ✑ nib, ✓ check, ✕✗✘ x, ✚✛✜✞✟✠
//    cross, ✢✣✤✱✲✻❋ asterisk, ✥✦✧✩✪✫✬✭✮✯✰✵✶✷✸✹✺✼
//    ❉❊ star, ✨ sparkles, ✾✿❀❁❃ flower, ❂❍ circle,
//    ❅❆ snowflake, ❈ sparkle, ❏❐❑❒ square, ❖ diamond,
//    ❘❙❚ bar, ❛❜❝❞❡ quote, ❢ exclamation, ❣ heart
//    exclamation, ❥ heart, ❦❧ floral heart) read as wrong
//    password — no NFKC decomposition reaches them.
{
  const words: Array<[string, string]> = [
    ['⛀', 'checker'], ['⛂', 'checker'],
    ['⛁', 'checker king'], ['⛃', 'checker king'],
    ['⛉', 'shogi'], ['⛊', 'shogi'],
    ['⛋', 'diamond square'], ['⛌', 'crossing lanes'],
    ['⛍', 'disabled car'], ['⛐', 'car sliding'],
    ['⛕', 'one way'], ['⛖', 'two way'], ['⛗', 'two way'],
    ['⛚', 'drive slow'], ['⛛', 'triangle'],
    ['⛜', 'no entry'], ['⛝', 'saltire square'],
    ['⛞', 'falling diagonal'], ['⛟', 'truck'],
    ['⛠', 'restricted entry'], ['⛨', 'shield cross'],
    ['⛭', 'gear'], ['⛮', 'gear'], ['⛯', 'lighthouse'],
    ['⛶', 'square corners'], ['⛻', 'bank'], ['⛿', 'flag'],
    ['✀', 'scissors'], ['✁', 'scissors'], ['✃', 'scissors'],
    ['✄', 'scissors'], ['✆', 'phone'], ['✇', 'tape drive'],
    ['✊', 'fist'], ['✋', 'hand'], ['✌', 'victory'],
    ['✍', 'writing hand'], ['✎', 'pencil'], ['✐', 'pencil'],
    ['✑', 'nib'], ['✓', 'check'], ['✕', 'x'], ['✗', 'x'],
    ['✘', 'x'], ['✚', 'cross'], ['✛', 'cross'],
    ['✜', 'cross'], ['✞', 'cross'], ['✟', 'cross'],
    ['✠', 'cross'], ['✢', 'asterisk'], ['✣', 'asterisk'],
    ['✤', 'asterisk'], ['✱', 'asterisk'], ['✲', 'asterisk'],
    ['✻', 'asterisk'], ['❋', 'asterisk'], ['✥', 'star'],
    ['✦', 'star'], ['✧', 'star'], ['✩', 'star'],
    ['✪', 'star'], ['✫', 'star'], ['✬', 'star'],
    ['✭', 'star'], ['✮', 'star'], ['✯', 'star'],
    ['✰', 'star'], ['✵', 'star'], ['✶', 'star'],
    ['✷', 'star'], ['✸', 'star'], ['✹', 'star'],
    ['✺', 'star'], ['✼', 'star'], ['❉', 'star'],
    ['❊', 'star'], ['✨', 'sparkles'], ['✾', 'flower'],
    ['✿', 'flower'], ['❀', 'flower'], ['❁', 'flower'],
    ['❃', 'flower'], ['❂', 'circle'], ['❍', 'circle'],
    ['❅', 'snowflake'], ['❆', 'snowflake'],
    ['❈', 'sparkle'], ['❏', 'square'], ['❐', 'square'],
    ['❑', 'square'], ['❒', 'square'], ['❖', 'diamond'],
    ['❘', 'bar'], ['❙', 'bar'], ['❚', 'bar'],
    ['❛', 'quote'], ['❜', 'quote'], ['❝', 'quote'],
    ['❞', 'quote'], ['❡', 'quote'], ['❢', 'exclamation'],
    ['❣', 'heart exclamation'], ['❥', 'heart'],
    ['❦', 'floral heart'], ['❧', 'floral heart'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: slash/dotted YMD with an
//    h-time (2025/12/21 22h30 / 2025.12.21 22h30 /
//    2025/12/21T22h30), am-pm or dotted seconds
//    (2025-12-21 10:30:15pm / 2025-12-21 22.30.15), a comma
//    or at before the time (2025-12-21, 22:30 /
//    2025-12-21 at 22:30), a month-name h-time with m
//    suffix (21 Dec 2025 22h30m), underscore datetimes
//    (2025_12_21_22_30 / 21_12_2025_22_30), a compact time
//    after a date (2025-12-21T2230 / 2025-12-21 2230 /
//    2025/12/21 2230 / 2025.12.21 2230 / 21/12/2025 2230
//    read 22:00 / 21-12-2025T2230 read 22:00 /
//    2025-355T2230 / 2025-W51-7T2230), a compact date with
//    an h-time (20251221T22h30) and underscore/space YMD
//    with am-pm minutes (2025_12_21 10:30pm /
//    2025 12 21 10:30pm) fell back to "now" / a wrong stamp
//    and a stale copy won merges. Impossible forms must
//    still fall back.
{
  const fb = 12345;
  const sunday2230 = new Date(2025, 11, 21, 22, 30).getTime();
  const sunday223015 = new Date(2025, 11, 21, 22, 30, 15).getTime();
  for (const s of ['2025/12/21 22h30', '2025.12.21 22h30',
    '2025/12/21T22h30', '2025-12-21, 22:30',
    '2025-12-21 at 22:30', '21 Dec 2025 22h30m',
    '2025_12_21_22_30', '21_12_2025_22_30',
    '2025-12-21T2230', '2025-12-21 2230', '2025/12/21 2230',
    '2025.12.21 2230', '21/12/2025 2230', '21-12-2025T2230',
    '2025-355T2230', '2025-W51-7T2230', '20251221T22h30',
    '2025_12_21 10:30pm', '2025 12 21 10:30pm'])
    assert.equal(parseUpdatedAt(s, fb), sunday2230, s);
  for (const s of ['2025-12-21 10:30:15pm',
    '2025-12-21 22.30.15'])
    assert.equal(parseUpdatedAt(s, fb), sunday223015, s);
  assert.equal(parseUpdatedAt('2025/12/21 25h30', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 10:60:15pm', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21T2530', fb), fb);
  assert.equal(parseUpdatedAt('21/12/2025 2530', fb), fb);
  assert.equal(parseUpdatedAt('2025_12_21 13:30pm', fb), fb);
  assert.equal(parseUpdatedAt('2025-355T2530', fb), fb);
  assert.equal(parseUpdatedAt('2025_12_21_25_30', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round56SettingsMcp20261221: all checks passed');
