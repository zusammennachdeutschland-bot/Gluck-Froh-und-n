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

/** Review23 ROUND57 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round57SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: permanent-removal spellings
//    (removed from school roll/name removed from roll/
//    permanently removed from school/permanent school
//    exclusion/excluded from school permanently/طرد نهائي
//    من المدرسة/فصل نهائي من المدرسة/شطب نهائي من السجل/
//    حذف نهائي من السجلات/منقطع نهائيا عن المدرسة/ترك
//    المدرسة نهائيا/محذوف نهائيا من السجل/انتهت علاقته
//    بالمدرسة نهائيا/dauerhaft ausgeschlossen/endgültiger
//    Schulverweis/von der Schule entfernt/aus der
//    Schülerliste gestrichen/endgültig von der Schule
//    abgemeldet/Schulausschluss endgültig/permanent
//    expulsion/expulsion permanent/removed from enrollment
//    permanently/enrollment terminated permanently/student
//    record purged/record permanently erased) restored
//    live; bereavement/compassionate/hajj/court/adoption/
//    foster/caregiver/sick-child leave + إجازة وفاة/عزاء/
//    محكمة/قضائية/تبني/رعاية/طفل مريض/تفرغ دراسي +
//    Trauerurlaub/Studienurlaub/unpaid sabbatical restored
//    active; leave flags+stamps likewise; yes yes yes/ja
//    ja ja/doch doch/genau genau/sicher sicher/absolutely
//    absolutely/jawohl jawohl/تمام يا فندم حاضر boolish
//    live. Mirrored in hod. (withdrawn untouched.)
{
  const deleted = ['removed from school roll',
    'name removed from roll', 'permanently removed from school',
    'permanent school exclusion',
    'excluded from school permanently', 'طرد نهائي من المدرسة',
    'فصل نهائي من المدرسة', 'شطب نهائي من السجل',
    'حذف نهائي من السجلات', 'منقطع نهائيا عن المدرسة',
    'ترك المدرسة نهائيا', 'محذوف نهائيا من السجل',
    'انتهت علاقته بالمدرسة نهائيا', 'dauerhaft ausgeschlossen',
    'endgültiger Schulverweis', 'von der Schule entfernt',
    'aus der Schülerliste gestrichen',
    'endgültig von der Schule abgemeldet',
    'Schulausschluss endgültig', 'permanent expulsion',
    'expulsion permanent', 'removed from enrollment permanently',
    'enrollment terminated permanently', 'student record purged',
    'record permanently erased'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['إجازة وفاة', 'إجازة عزاء', 'Trauerurlaub',
    'Studienurlaub', 'إجازة محكمة', 'court leave',
    'إجازة قضائية', 'adoption leave', 'إجازة تبني',
    'foster leave', 'caregiver leave', 'sick child leave',
    'إجازة طفل مريض', 'unpaid sabbatical', 'تفرغ دراسي',
    'إجازة تفرغ دراسي'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const f of ['isOnBereavementLeave',
    'isOnCompassionateLeave', 'compassionateLeave',
    'isOnHajjLeave', 'hajjLeave', 'isOnSonderurlaub',
    'sonderurlaub', 'isOnAdoptionLeave', 'adoptionLeave',
    'isOnCaregiverLeave', 'caregiverLeave', 'isOnCourtLeave',
    'courtLeave'])
    assert.equal(normalizeArchivedState({ [f]: true }).archived, true, f);
  for (const f of ['compassionateLeaveAt', 'hajjLeaveAt',
    'sonderurlaubAt', 'adoptionLeaveAt', 'caregiverLeaveAt',
    'courtLeaveAt'])
    assert.equal(normalizeArchivedState({ [f]: '2026-12-01' }).archived, true, f);
  for (const v of ['yes yes yes', 'ja ja ja', 'doch doch',
    'genau genau', 'sicher sicher', 'absolutely absolutely',
    'jawohl jawohl', 'تمام يا فندم حاضر']) {
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
    assert.equal(isHodRecordDeleted({ deleted: v }), true, `hod ${v}`);
  }
  assert.equal(normalizeArchivedState({ deleted: 'لا لا لا' }).deleted, false);
  assert.equal(normalizeArchivedState({ isOnCourtLeave: false }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'removed from school roll' },
      { id: 's2', name: 'B', status: 'طرد نهائي من المدرسة' },
      { id: 's3', name: 'C', status: 'إجازة وفاة' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
}

// 2) MCP keys: anchored bank accounts (misrIranBank/
//    egyptianGulfBank/bankOfSharjah/alHilalBank/noorBank/
//    ziraatBank/vakifBank/halkBank/garantiBank/akBank/
//    yapiKrediBank/denizBank/odeaBank/ecobankBank/ubaBank/
//    absaBank/capitecBank/tideBank/dbsBank/ocbcBank/uobBank/
//    cimbBank/maybankBank/hsbcBank/barclaysBank/lloydsBank/
//    natwestBank/sabadellBank/bankinterBank/bnpParibasBank/
//    societeGeneraleBank/creditMutuelBank/
//    laBanquePostaleBank/rabobankBank/abnAmroBank/
//    unicreditAustriaBank) survived; *Name keys anchored.
{
  const banks = ['misrIranBank', 'egyptianGulfBank',
    'bankOfSharjah', 'alHilalBank', 'noorBank', 'ziraatBank',
    'vakifBank', 'halkBank', 'garantiBank', 'akBank',
    'yapiKrediBank', 'denizBank', 'odeaBank', 'ecobankBank',
    'ubaBank', 'absaBank', 'capitecBank', 'tideBank', 'dbsBank',
    'ocbcBank', 'uobBank', 'cimbBank', 'maybankBank', 'hsbcBank',
    'barclaysBank', 'lloydsBank', 'natwestBank', 'sabadellBank',
    'bankinterBank', 'bnpParibasBank', 'societeGeneraleBank',
    'creditMutuelBank', 'laBanquePostaleBank', 'rabobankBank',
    'abnAmroBank', 'unicreditAustriaBank'];
  const leak = banks.map((b) => `${b}Account`);
  const obj: any = { name: 'keep', accountName: 'keep' };
  leak.forEach((k) => { obj[k] = 'x'; });
  banks.forEach((b) => { obj[`${b}Name`] = 'keep'; });
  const out: any = stripCreds(obj);
  for (const k of leak) assert.ok(!(k in out), `${k} stripped`);
  for (const b of banks) assert.equal(out[`${b}Name`], 'keep', b);
  assert.equal(out.accountName, 'keep');
}

// 3) MCP free text: room/storage labels (study/nursery/
//    playroom/basement/storage room/laundry room/guest
//    room/dining room code, كود/رمز المخزن, كود غرفة
//    الأطفال/الأوضة/أوضة النوم, رمز الأوضة, Bürcode/
//    Arbeitszimmercode/Kinderzimmercode/Abstellraumcode/
//    Speisekammercode/Gästezimmercode/Esszimmercode,
//    backpack/toolbox code) leaked whole; travel hosts
//    (expedia/booking/kayak/skyscanner/hotels/agoda/
//    trivago/momondo/priceline/orbitz/travelocity/hotwire/
//    ebookers/lastminute/opodo/edreams/kiwi/hostelworld)
//    leaked scheme-less.
{
  for (const t of ['study code', 'nursery code', 'playroom code',
    'basement code', 'storage room code', 'laundry room code',
    'guest room code', 'dining room code', 'كود المخزن',
    'رمز المخزن', 'كود غرفة الأطفال', 'كود الأوضة',
    'رمز الأوضة', 'كود أوضة النوم', 'Bürcode',
    'Arbeitszimmercode', 'Kinderzimmercode', 'Abstellraumcode',
    'Speisekammercode', 'Gästezimmercode', 'Esszimmercode',
    'backpack code', 'toolbox code'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
      `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('study code is required'),
    'study code is required');
  const hosts = ['expedia.com/abdo', 'booking.com/abdo',
    'kayak.com/abdo', 'skyscanner.net/abdo', 'hotels.com/abdo',
    'agoda.com/abdo', 'trivago.com/abdo', 'momondo.com/abdo',
    'priceline.com/abdo', 'orbitz.com/abdo',
    'travelocity.com/abdo', 'hotwire.com/abdo',
    'ebookers.com/abdo', 'lastminute.com/abdo', 'opodo.com/abdo',
    'edreams.com/abdo', 'kiwi.com/abdo', 'hostelworld.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading + backup
//    sanitizeSchoolSettings / school-note sanitize): weekly
//    الخطة وصلت يا مستر/وصلت يا مستر شكرا/plan ist
//    angekommen/der Plan ist da/Plan angekommen danke/got
//    your plan thanks/your plan arrived/received your plan/
//    استلمت الخطة يا مستر/الخطة عندي شكرا/plan in hand
//    thanks/habe den Plan erhalten reset to not_sent, الخطة
//    اتبعتت خلاص/بعت الخطة خلاص/die Planung ist raus/sent
//    the plan over/plan dispatched/أرسلت الخطة لحضرتك/تم
//    إرسال الخطة للمشرف/plan submitted already likewise,
//    الخطة محتاجة تعديل/محتاجة شغل تاني/plan braucht
//    Korrektur/bitte überarbeiten Sie den Plan/plan needs
//    work/needs another look please/راجع الخطة تاني/
//    comments on the plan likewise; staff جه متأخر عن
//    الطابور/kam nach dem Appell/arrived after assembly/
//    late for assembly/verspätet zum Unterricht/late for
//    the lesson/first period late showed absence; absence
//    جدته توفيت/عمه توفي/خالته توفيت/cousin died/ابن عمه
//    توفي/حادث عربية/car crash/surgery scheduled/موعد
//    عملية/hospital appointment/موعد مستشفى/محكمة/court
//    hearing/جلسة محكمة/امتحان جامعة/university exam
//    undefined; scope اليوم كله في المدرسة/من أول اليوم
//    لآخره/all school day/the whole school day/يوم كامل في
//    المدرسة/absent all day/غائب اليوم كله undefined;
//    complaint الشكوى خلصت/case closed/الموضوع اتحل/
//    problem sorted/المشكلة خلصت/issue sorted out counted
//    pending; action الشغلانة خلصت/اتعملت خلاص/erledigt
//    und fertig/executed already/task wrapped up/wrapped
//    up/انتهينا من الشغل counted active; note لكل الطلبة/
//    لجميع الطلبة/an alle Lernenden/for every learner/all
//    learners/لكل المتعلمين/جميع المتعلمين/alle Lernenden/
//    students of the school/طلبة المدرسة كلهم vanished
//    from the student tab. (half-day + cancelled untouched.)
{
  const confirmed = ['الخطة وصلت يا مستر', 'وصلت يا مستر شكرا',
    'plan ist angekommen', 'der Plan ist da',
    'Plan angekommen danke', 'got your plan thanks',
    'your plan arrived', 'received your plan',
    'استلمت الخطة يا مستر', 'الخطة عندي شكرا',
    'plan in hand thanks', 'habe den Plan erhalten'];
  for (const s of confirmed)
    assert.equal(normalizeWeeklyPlanStatus(s), 'confirmed', s);
  const sent = ['الخطة اتبعتت خلاص', 'بعت الخطة خلاص',
    'die Planung ist raus', 'sent the plan over',
    'plan dispatched', 'أرسلت الخطة لحضرتك',
    'تم إرسال الخطة للمشرف', 'plan submitted already'];
  for (const s of sent)
    assert.equal(normalizeWeeklyPlanStatus(s), 'sent', s);
  const issue = ['الخطة محتاجة تعديل', 'محتاجة شغل تاني',
    'plan braucht Korrektur', 'bitte überarbeiten Sie den Plan',
    'plan needs work', 'needs another look please',
    'راجع الخطة تاني', 'comments on the plan'];
  for (const s of issue)
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
  const late = ['جه متأخر عن الطابور', 'kam nach dem Appell',
    'arrived after assembly', 'late for assembly',
    'verspätet zum Unterricht', 'late for the lesson',
    'first period late'];
  for (const s of late)
    assert.equal(normalizeStaffAttendanceType(s), 'late_arrival', s);
  const excused = ['جدته توفيت', 'عمه توفي', 'خالته توفيت',
    'cousin died', 'ابن عمه توفي', 'حادث عربية', 'car crash',
    'surgery scheduled', 'موعد عملية', 'hospital appointment',
    'موعد مستشفى', 'محكمة', 'court hearing', 'جلسة محكمة',
    'امتحان جامعة', 'university exam'];
  for (const s of excused)
    assert.equal(normalizeAbsenceStatus(s), 'excused', s);
  assert.equal(normalizeAbsenceStatus('بدون عذر'), 'unexcused');
  const fullDay = ['اليوم كله في المدرسة', 'من أول اليوم لآخره',
    'all school day', 'the whole school day',
    'يوم كامل في المدرسة', 'absent all day', 'غائب اليوم كله'];
  for (const s of fullDay)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  const resolved = ['الشكوى خلصت', 'case closed',
    'الموضوع اتحل', 'problem sorted', 'المشكلة خلصت',
    'issue sorted out'];
  for (const s of resolved)
    assert.equal(isParentComplaintResolved({ status: s }), true, s);
  const done = ['الشغلانة خلصت', 'اتعملت خلاص',
    'erledigt und fertig', 'executed already',
    'task wrapped up', 'wrapped up', 'انتهينا من الشغل'];
  for (const s of done)
    assert.equal(isActionPlanActive({ status: s }), false, s);
  assert.equal(isActionPlanActive({ status: 'قيد المتابعة' }), true);
  const noteStudent = ['لكل الطلبة', 'لجميع الطلبة',
    'an alle Lernenden', 'for every learner', 'all learners',
    'لكل المتعلمين', 'جميع المتعلمين', 'alle Lernenden',
    'students of the school', 'طلبة المدرسة كلهم'];
  for (const s of noteStudent)
    assert.equal(normalizeSchoolNoteType(s), 'student', s);
  const ss: any = sanitizeSchoolSettings({
    weeklyPlanStatuses: [
      ...confirmed.map((status, i) => ({ id: `c${i}`, status })),
      ...sent.map((status, i) => ({ id: `s${i}`, status })),
      ...issue.map((status, i) => ({ id: `i${i}`, status })),
    ],
    stageReports: [
      { id: 'r1', status: 'sent the plan over' },
      { id: 'r2', status: 'plan dispatched' },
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
//    strings: كتم الإشعارات, benachrichtigungen
//    stummschalten, رسالة جاهزة لأولياء الأمور,
//    elternnachricht vorlage, nachtmodus aktivieren, رقم
//    التليفون, telefonnummer ändern, استعادة نسخة قديمة,
//    إرسال واجب للأهل, تذكير بالحصص, stunden erinnerung,
//    العملة المستخدمة never matched.
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const backup = 'backup restore export import data health cleanup reset delete نسخ احتياطي استعادة بيانات حذف تنظيف';
  const msg = 'messages whatsapp templates parent homework attendance zapfast external app desktop رسائل قوالب واتساب أولياء أمور زاب فاست كمبيوتر';
  const theme = 'theme appearance color accent dark light amoled tinted language arabic english german ثيم لون مظهر داكن فاتح لغة عربي';
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const profile = 'profile teacher name email schedule hours currency ملف شخصي اسم معلم ساعات عمل عملة';
  const cases: Array<[string, string]> = [
    [notif, 'كتم الإشعارات'],
    [notif, 'benachrichtigungen stummschalten'],
    [msg, 'رسالة جاهزة لأولياء الأمور'],
    [msg, 'elternnachricht vorlage'],
    [theme, 'nachtmodus aktivieren'],
    [profile, 'رقم التليفون'],
    [profile, 'telefonnummer ändern'],
    [backup, 'استعادة نسخة قديمة'],
    [msg, 'إرسال واجب للأهل'],
    [notif, 'تذكير بالحصص'],
    [notif, 'stunden erinnerung'],
    [profile, 'العملة المستخدمة'],
  ];
  for (const [kw, q] of cases)
    assert.ok(matchesSettingsSearch(item(kw) as any, q), `${q} -> ${kw}`);
  assert.ok(!matchesSettingsSearch(item(backup) as any, 'كتم الإشعارات'));
}

// 6) CSV: Vedic/Devanagari/combining/modifier marks
//    (U+1CD0–1CD5, U+1CE1–1CE8, U+1CF4, U+1CF8, U+1DFD,
//    U+A69E–A69F, U+1D2C, U+A788, U+A7F8, U+1C7D, U+0D79)
//    split the row unquoted into a fresh formula cell / hid
//    a leading formula starter. ICS: unassigned codepoints
//    (U+088F, U+0984, U+098D–098E, U+0991–0992, U+09A9,
//    U+09B1, U+09B3–09B5, U+09BA–09BB, U+09C5–09C6,
//    U+09C9–09CA, U+09CF–09D6, U+09D8–09DB, U+09DE,
//    U+09E4–09E5, U+09FF–0A00) survived as blank spoofing.
{
  const cps = [
    ...Array.from({ length: 6 }, (_, i) => 0x1CD0 + i),
    ...Array.from({ length: 8 }, (_, i) => 0x1CE1 + i),
    0x1CF4, 0x1CF8, 0x1DFD, 0xA69E, 0xA69F,
    0x1D2C, 0xA788, 0xA7F8, 0x1C7D, 0x0D79,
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
    0x088F, 0x0984, 0x098D, 0x098E, 0x0991, 0x0992, 0x09A9,
    0x09B1,
    ...Array.from({ length: 3 }, (_, i) => 0x09B3 + i),
    0x09BA, 0x09BB, 0x09C5, 0x09C6, 0x09C9, 0x09CA,
    ...Array.from({ length: 8 }, (_, i) => 0x09CF + i),
    ...Array.from({ length: 4 }, (_, i) => 0x09D8 + i),
    0x09DE, 0x09E4, 0x09E5, 0x09FF, 0x0A00,
  ];
  for (const cp of ics)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: keyboard/media symbols typed plain
//    (⌫ delete, ⎋ escape, ⏎ return, ⇪ caps lock, ⌃
//    control, ⌦ forward delete, ⏰ alarm clock, ⏱
//    stopwatch, ⏳ hourglass, ⌂ home, ⌁ electric, ⌀
//    diameter, ⎇ alt, ⏏ eject, ⏯ play pause) read as wrong
//    password — no NFKC decomposition reaches them.
{
  const words: Array<[string, string]> = [
    ['⌫', 'delete'], ['⎋', 'escape'], ['⏎', 'return'],
    ['⇪', 'caps lock'], ['⌃', 'control'],
    ['⌦', 'forward delete'], ['⏰', 'alarm clock'],
    ['⏱', 'stopwatch'], ['⏳', 'hourglass'], ['⌂', 'home'],
    ['⌁', 'electric'], ['⌀', 'diameter'], ['⎇', 'alt'],
    ['⏏', 'eject'], ['⏯', 'play pause'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: dotted DMY with an h-time
//    or compact time (21.12.2025 22h30 / 21.12.2025 2230
//    read midnight), an underscore before the time
//    (2025.12.21_22:30 / 2025/12/21_22:30 /
//    21/12/2025_22:30 / 2025-12-21_22:30), a dash time
//    (2025-12-21 22-30 / 2025.12.21 22-30 / 2025/12/21
//    22-30 / 2025_12_21 22-30 / 21-12-2025 22-30 read
//    midnight) and space YMD with an h-time (2025 12 21
//    22h30) fell back to "now" / a wrong stamp and a stale
//    copy won merges. Impossible forms must still fall back.
{
  const fb = 12345;
  const sunday2230 = new Date(2025, 11, 21, 22, 30).getTime();
  for (const s of ['21.12.2025 22h30', '21.12.2025 2230',
    '2025.12.21_22:30', '2025/12/21_22:30', '21/12/2025_22:30',
    '2025-12-21_22:30', '2025-12-21 22-30', '2025.12.21 22-30',
    '2025/12/21 22-30', '2025_12_21 22-30', '21-12-2025 22-30',
    '2025 12 21 22h30'])
    assert.equal(parseUpdatedAt(s, fb), sunday2230, s);
  assert.equal(parseUpdatedAt('21.12.2025 25h30', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21_25:30', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 25-30', fb), fb);
  assert.equal(parseUpdatedAt('2025 12 21 25h30', fb), fb);
  assert.equal(parseUpdatedAt('21.12.2025 2530', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round57SettingsMcp20261221: all checks passed');
