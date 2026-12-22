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

/** Review23 ROUND66 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round66SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: banned/blacklisted/deported/
//    revoked/erased/voided/purged permanently, تم حظر/
//    سحب التسجيل/العضوية/الصلاحية/محـو الملف/البيانات/
//    إلغاء القيد/الاشتراك/إبطال العقد/تطهير السجل/ترحيل
//    الطالب نهائيا, konto gesperrt endgültig restored
//    live; إجازة خطوبة/احتراق وظيفي/engagement leave
//    restored active; engagement/travel/pilgrimage/
//    maternity/paternity/annual/bereavement/compassionate
//    flags likewise; بالتأكيد نعم/ja natürlich doch/yes
//    surely truly boolish live. Mirrored hod.
{
  const deleted = ['student banned permanently',
    'تم حظر الطالب نهائيا', 'account banned permanently',
    'تم حظر الحساب نهائيا', 'تم إلغاء القيد نهائيا',
    'registration revoked permanently',
    'تم سحب التسجيل نهائيا',
    'student blacklisted permanently',
    'تم إدراج الطالب في القائمة السوداء نهائيا',
    'profile erased permanently', 'تم محو الملف نهائيا',
    'membership revoked permanently',
    'تم سحب العضوية نهائيا',
    'subscription cancelled permanently',
    'تم إلغاء الاشتراك نهائيا',
    'contract voided permanently', 'تم إبطال العقد نهائيا',
    'تم تطهير السجل', 'data erased permanently',
    'تم محو البيانات نهائيا', 'konto gesperrt endgültig',
    'student deported permanently',
    'تم ترحيل الطالب نهائيا', 'access revoked permanently',
    'تم سحب الصلاحية نهائيا'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['إجازة خطوبة', 'إجازة احتراق وظيفي',
    'engagement leave'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const f of ['onEngagementLeave', 'onTravelLeave',
    'onPilgrimageLeave', 'onMaternityLeave',
    'onPaternityLeave', 'onAnnualLeave',
    'onBereavementLeave', 'onCompassionateLeave'])
    assert.equal(normalizeArchivedState({ [f]: true }).archived, true, f);
  for (const v of ['بالتأكيد نعم', 'ja natürlich doch',
    'yes surely truly']) {
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
    assert.equal(isHodRecordDeleted({ deleted: v }), true, `hod ${v}`);
  }
  assert.equal(normalizeArchivedState({ deleted: 'لا لا لا' }).deleted, false);
  assert.equal(normalizeArchivedState({ onEngagementLeave: false }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'student banned permanently' },
      { id: 's2', name: 'B', status: 'تم حظر الحساب نهائيا' },
      { id: 's3', name: 'C', status: 'engagement leave' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
}

// 2) MCP keys: anchored bank accounts (pnc/regions/
//    citizens/jpmorgan/schwabBank/varomoney/currentBank/
//    daveBank/albertBank/moneyLionBank/brigitBank/
//    earninBank/cleoBank/greenlightBank/copperBank) and
//    generic accounting accounts (receivables/payables/
//    accruals/electricity/water/internet/phone/fuel/
//    maintenance/marketing/advertising) survived;
//    *Name anchored.
{
  const banks = ['pnc', 'regions', 'citizens', 'jpmorgan',
    'schwabBank', 'varomoney', 'currentBank', 'daveBank',
    'albertBank', 'moneyLionBank', 'brigitBank',
    'earninBank', 'cleoBank', 'greenlightBank', 'copperBank'];
  const generic = ['receivablesAccount', 'payablesAccount',
    'accrualsAccount', 'electricityAccount', 'waterAccount',
    'internetAccount', 'phoneAccount', 'fuelAccount',
    'maintenanceAccount', 'marketingAccount',
    'advertisingAccount'];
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
}

// 3) MCP free text: garden/clubhouse/warehouse/factory
//    code and كود الصالة الرياضية/المعمل/الموقف labels
//    leaked whole; grocery/pharmacy/office hosts
//    (rossstores/burlington/cvs/walgreens/riteaid/kroger/
//    safeway/traderjoes/wholefoods/heb/meijer/samsclub/
//    bjs/staples/officedepot/michaels/hobbylobby/joann)
//    leaked scheme-less.
{
  for (const t of ['garden code', 'clubhouse code',
    'warehouse code', 'factory code',
    'كود الصالة الرياضية', 'كود المعمل', 'كود الموقف'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
      `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('garden code is required'),
    'garden code is required');
  const hosts = ['rossstores', 'burlington', 'cvs',
    'walgreens', 'riteaid', 'kroger', 'safeway',
    'traderjoes', 'wholefoods', 'heb', 'meijer', 'samsclub',
    'bjs', 'staples', 'officedepot', 'michaels',
    'hobbylobby', 'joann']
    .map((h) => `${h}.com/abdo`);
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading + backup
//    sanitizeSchoolSettings / school-note sanitize): weekly
//    جاءتنا/عندنا الخطة/الخطة عندنا/موجودة لدينا/لدينا/
//    received it/got it reset to not_sent, تم ارسالها/
//    أرسلنا/ارسلنا/بعثنا/sent it likewise, أخطاء كثيرة/
//    غلطات كثيرة/many errors/lots of errors/fehler drin/
//    contains/full of mistakes likewise; staff late today/
//    اتأخر اليوم showed absence; absence زكام/رشح/عطس/وجع/
//    ألم/cough/sore throat/runny nose/vomiting/diarrhea/
//    dizziness/husten undefined; scope يوم/einen Tag/
//    أسبوع كامل/شهر/one month/einen Monat undefined;
//    action plan أنهينا الخطة/الخطة انتهت/plan complete/
//    fertig mit dem Plan counted active; note للتلميذة/
//    für die Schülerin/für Kinder/for kids/for children/
//    kindbezogene/student-related/pupil-related vanished
//    from the student tab.
{
  const confirmed = ['جاءتنا', 'عندنا الخطة', 'الخطة عندنا',
    'موجودة لدينا', 'لدينا', 'received it', 'got it'];
  for (const s of confirmed)
    assert.equal(normalizeWeeklyPlanStatus(s), 'confirmed', s);
  const sent = ['تم ارسالها', 'أرسلنا', 'ارسلنا', 'بعثنا',
    'sent it'];
  for (const s of sent)
    assert.equal(normalizeWeeklyPlanStatus(s), 'sent', s);
  const issue = ['أخطاء كثيرة', 'غلطات كثيرة', 'many errors',
    'lots of errors', 'fehler drin', 'contains mistakes',
    'full of mistakes'];
  for (const s of issue)
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
  const late = ['late today', 'اتأخر اليوم'];
  for (const s of late)
    assert.equal(normalizeStaffAttendanceType(s), 'late_arrival', s);
  const excused = ['زكام', 'رشح', 'عطس', 'وجع', 'ألم',
    'cough', 'sore throat', 'runny nose', 'vomiting',
    'diarrhea', 'dizziness', 'husten'];
  for (const s of excused)
    assert.equal(normalizeAbsenceStatus(s), 'excused', s);
  assert.equal(normalizeAbsenceStatus('بدون عذر'), 'unexcused');
  const full = ['يوم', 'einen tag', 'أسبوع كامل', 'شهر',
    'one month', 'einen monat'];
  for (const s of full)
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  const done = ['أنهينا الخطة', 'الخطة انتهت', 'plan complete',
    'fertig mit dem plan'];
  for (const s of done)
    assert.equal(isActionPlanActive({ status: s }), false, s);
  assert.equal(isActionPlanActive({ status: 'قيد المتابعة' }), true);
  const noteStudent = ['للتلميذة', 'für die schülerin',
    'für kinder', 'for kids', 'for children',
    'kindbezogene', 'student-related', 'pupil-related'];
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
//    strings: قوالب الواجب, تنبيه الغياب, إشعار الحضور,
//    أرقام الأولياء, جهاز جديد never matched.
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const msg = 'messages whatsapp templates parent homework attendance zapfast external app desktop رسائل قوالب واتساب أولياء أمور زاب فاست كمبيوتر';
  const contacts = 'contacts google android unify klasse phone mom جهات اتصال أرقام هواتف توحيد';
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const sync = 'sync devices pairing peer linked ربط أجهزة مزامنة';
  const cases: Array<[string, string]> = [
    [msg, 'قوالب الواجب'],
    [notif, 'تنبيه الغياب'],
    [notif, 'إشعار الحضور'],
    [contacts, 'أرقام الأولياء'],
    [sync, 'جهاز جديد'],
  ];
  for (const [kw, q] of cases)
    assert.ok(matchesSettingsSearch(item(kw) as any, q), `${q} -> ${kw}`);
  assert.ok(!matchesSettingsSearch(item(sync) as any, 'قوالب الواجب'));
}

// 6) CSV: Thai combining marks (U+0E31, U+0E34–0E3A,
//    U+0E47–0E4E) split the row unquoted into a fresh
//    formula cell / hid a leading formula starter.
//    ICS: Lao unassigned codepoints (U+0E80, U+0E83,
//    U+0E85, U+0E8B, U+0EA4, U+0EA6, U+0EBE–0EBF,
//    U+0EC5, U+0EC7, U+0ECF, U+0EDA–0EDB, U+0EE0–0EFF)
//    survived as blank spoofing.
{
  const cps = [
    0x0E31,
    ...Array.from({ length: 7 }, (_, i) => 0x0E34 + i),
    ...Array.from({ length: 8 }, (_, i) => 0x0E47 + i),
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
    0x0E80, 0x0E83, 0x0E85, 0x0E8B, 0x0EA4, 0x0EA6,
    0x0EBE, 0x0EBF, 0x0EC5, 0x0EC7, 0x0ECF, 0x0EDA, 0x0EDB,
    ...Array.from({ length: 0x20 }, (_, i) => 0x0EE0 + i),
  ];
  for (const cp of ics)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: animal/object symbols typed plain
//    (🦞 lobster, 🦪 oyster, 🦭 seal, 🦟 mosquito,
//    🦗 cricket, 🪳 cockroach, 🪰 fly, 🐛 bug,
//    🦠 microbe, 🌵 cactus, 🌲 pine, 🌻 sunflower)
//    read as wrong password.
{
  const words: Array<[string, string]> = [
    ['🦞', 'lobster'], ['🦪', 'oyster'], ['🦭', 'seal'],
    ['🦟', 'mosquito'], ['🦗', 'cricket'],
    ['🪳', 'cockroach'], ['🪰', 'fly'], ['🐛', 'bug'],
    ['🦠', 'microbe'], ['🌵', 'cactus'], ['🌲', 'pine'],
    ['🌻', 'sunflower'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: punctuation before the
//    time (2025-12-21 ^22:30 / `22:30, DMY * # % ^ & = ?
//    ! $ ` before 22:30 read midnight/fell back) and
//    day-parts twilight/nightfall/sundown/late night/
//    early afternoon/وقت المغرب/spätabends fell back to
//    "now", early dawn/before sunrise/at dawn/at sunrise/
//    وقت الفجر/الضحى/before noon likewise, after/around/
//    near noon/وقت الظهر/منتصف النهار/mittag likewise.
//    Impossible forms must still fall back.
{
  const fb = 12345;
  const sunday2230 = new Date(2025, 11, 21, 22, 30).getTime();
  for (const s of ['2025-12-21 ^22:30', '2025-12-21 `22:30',
    '21.12.2025 *22:30', '21.12.2025 #22:30',
    '21.12.2025 %22:30', '21.12.2025 ^22:30',
    '21.12.2025 &22:30', '21.12.2025 =22:30',
    '21.12.2025 ?22:30', '21.12.2025 !22:30',
    '21.12.2025 $22:30', '21.12.2025 `22:30',
    '2025-12-21 10:30 twilight',
    '2025-12-21 10:30 nightfall',
    '2025-12-21 10:30 sundown',
    '2025-12-21 10:30 late night',
    '2025-12-21 10:30 early afternoon',
    '2025-12-21 10:30 وقت المغرب',
    '2025-12-21 10:30 spätabends',
    '21.12.2025 10:30 twilight'])
    assert.equal(parseUpdatedAt(s, fb), sunday2230, s);
  for (const s of ['2025-12-21 10:30 early dawn',
    '2025-12-21 10:30 before sunrise',
    '2025-12-21 10:30 at dawn',
    '2025-12-21 10:30 at sunrise',
    '2025-12-21 10:30 وقت الفجر',
    '2025-12-21 10:30 الضحى',
    '2025-12-21 10:30 before noon',
    '21.12.2025 10:30 early dawn',
    '2025-12-21 10:30 after noon',
    '2025-12-21 10:30 around noon',
    '2025-12-21 10:30 near noon',
    '2025-12-21 10:30 وقت الظهر',
    '2025-12-21 10:30 منتصف النهار',
    '2025-12-21 10:30 mittag',
    '21.12.2025 10:30 after noon'])
    assert.equal(parseUpdatedAt(s, fb),
      new Date(2025, 11, 21, 10, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 12:30 after noon', fb),
    new Date(2025, 11, 21, 12, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 12:30 late night', fb),
    new Date(2025, 11, 21, 0, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 ^25:30', fb), fb);
  assert.equal(parseUpdatedAt('21.12.2025 *25:30', fb), fb);
  assert.equal(parseUpdatedAt('21.12.2025 #25:30', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 twilight', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 early dawn', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 after noon', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round66SettingsMcp20261221: all checks passed');
