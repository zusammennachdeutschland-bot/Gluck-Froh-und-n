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

/** Review23 ROUND51 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round51SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: kicked-out spellings (booted out the
//    door/kicked out/thrown out the door/pushed out/forced out/
//    driven out/chased out/run out of town/sent away/turned
//    away/turfed out/chucked out/اتطرد/طردته/مشيته/
//    rausgeschmissen/vor die Tür gesetzt/hinausgeworfen/
//    verbannt/ausgewiesen/gone missing forever/vanished
//    forever/اختفى للأبد/never existed/لم يوجد أصلا) restored
//    live; sidelines/bench/wings/standby/reserve/mothballs
//    spellings restored active; sidelined/benched/standby/
//    in-reserve flags+stamps archived; okey-dokey/righty-o/
//    selbstredend/لا شك/ايوه يا فندم/roger dodger boolish
//    live. Mirrored in hod isHodRecordDeleted.
{
  for (const s of ['booted out the door', 'kicked out',
    'thrown out the door', 'pushed out', 'forced out',
    'driven out', 'chased out', 'run out of town', 'sent away',
    'turned away', 'turfed out', 'chucked out', 'اتطرد',
    'طردته', 'طردته برا', 'مشيته', 'rausgeschmissen',
    'vor die tür gesetzt', 'hinausgeworfen', 'verbannt',
    'ausgewiesen', 'gone missing forever', 'vanished forever',
    'disappeared forever', 'اختفى للأبد', 'مش موجود للأبد',
    'never existed', 'لم يوجد أصلا'])
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
  for (const s of ['on the sidelines', 'sidelined', 'benched',
    'on the bench', 'in the wings', 'on standby', 'standby',
    'in standby', 'auf der wartebank', 'im wartezustand',
    'متوقف حاليا', 'واقف دلوقتي', 'محطوط احتياطي',
    'في الاحتياطي', 'kept in reserve', 'held in reserve',
    'in mothballs', 'auf eis', 'in warteschleife'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const f of ['isSidelined', 'sidelined', 'isBenched',
    'benched', 'onStandby', 'isOnStandby', 'inReserve',
    'isInReserve'])
    assert.equal(normalizeArchivedState({ [f]: true }).archived, true, f);
  for (const f of ['sidelinedAt', 'benchedAt', 'standbyAt',
    'inReserveAt'])
    assert.equal(normalizeArchivedState({ [f]: '2026-12-01' }).archived, true, f);
  for (const v of ['okey-dokey', 'okay-dokey', 'righty-o',
    'okey doke', 'selbstredend', 'versteht sich', 'لا شك',
    'من غير كلام', 'ايوه يا فندم', 'حاضر يا فندم',
    'roger dodger', 'yessum', 'ja freilich', 'aber sicher',
    'طبعا يا فندم', 'اكيد يا فندم'])
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
  assert.equal(normalizeArchivedState({ deleted: 'لا لا لا' }).deleted, false);
  assert.equal(normalizeArchivedState({ isSidelined: false }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'kicked out' },
      { id: 's2', name: 'B', status: 'اتطرد' },
      { id: 's3', name: 'C', status: 'on the sidelines' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(isHodRecordDeleted({ status: 'booted out the door' }), true);
  assert.equal(isHodRecordDeleted({ status: 'kicked out' }), true);
  assert.equal(isHodRecordDeleted({ status: 'اتطرد' }), true);
  assert.equal(isHodRecordDeleted({ status: 'rausgeschmissen' }), true);
  assert.equal(isHodRecordDeleted({ deleted: 'okey-dokey' }), true);
}

// 2) MCP keys: LatAm/Irish/Middle-East/African bank + wallet
//    accounts (itau/bradesco/banorte/bancolombia/falabella/
//    nubank/pix/spei/halifax/tsb/aib/bankOfIreland/ulsterBank/
//    riyadBank/bankAlbilad/faisalBank/burgan/ahliUnited/nbo/
//    absa/fnb/standardBank/nedbank/capitec/gtbank/accessBank/
//    zenithBank/uba/firstBank/kcb/equityBank/safaricom)
//    survived; *Name keys stay anchored.
{
  const banks = ['itau', 'bradesco', 'banorte', 'bancolombia',
    'falabella', 'nuBank', 'nubank', 'pix', 'spei', 'halifax',
    'tsb', 'aib', 'bankOfIreland', 'ulsterBank', 'riyadBank',
    'bankAlbilad', 'faisalBank', 'burgan', 'ahliUnited', 'nbo',
    'absa', 'fnb', 'standardBank', 'nedbank', 'capitec',
    'gtbank', 'accessBank', 'zenithBank', 'uba', 'firstBank',
    'kcb', 'equityBank', 'safaricom'];
  const leak = banks.map((b) => `${b}Account`);
  const obj: any = { name: 'keep', accountName: 'keep' };
  leak.forEach((k) => { obj[k] = 'x'; });
  banks.forEach((b) => { obj[`${b}Name`] = 'keep'; });
  const out: any = stripCreds(obj);
  for (const k of leak) assert.ok(!(k in out), `${k} stripped`);
  for (const b of banks) assert.equal(out[`${b}Name`], 'keep', b);
  assert.equal(out.accountName, 'keep');
}

// 3) MCP free text: access/lock labels (مفتاح الدخول/
//    Zugangsschlüssel/lock code/keycode/Safe-Code/
//    Hauptschlüssel/Generalschlüssel/رمز فتح القفل/
//    Schließcode/Öffnungscode/combination code) leaked whole;
//    parent-communication/booking hosts (parentsquare/
//    talkingpoints/schoolstatus/konstella/band.us/groupme/
//    spond/teamapp/sportsyou/heja/classlist/pta/signupgenius/
//    volunteersignup/youcanbook/acuityscheduling/setmore/
//    simplybook/booksy/fresha/vagaro/mindbodyonline/classpass/
//    gymdesk/zenplanner) leaked scheme-less.
{
  for (const t of ['مفتاح الدخول: 1234', 'Zugangsschlüssel: 1234',
    'lock code: 1234', 'keycode: 1234', 'Safe-Code: 1234',
    'Hauptschlüssel: 1234', 'Generalschlüssel: 1234',
    'رمز فتح القفل: 1234', 'Schließcode: 1234',
    'Öffnungscode: 1234', 'combination code: 1234'])
    assert.ok(!/1234/.test(redactLinks(t)),
      `redacted: ${t} -> ${redactLinks(t)}`);
  assert.equal(redactLinks('lock code is required'),
    'lock code is required');
  const hosts = ['parentsquare.com/abdo', 'talkingpoints.org/abdo',
    'schoolstatus.com/abdo', 'konstella.com/abdo', 'band.us/abdo',
    'groupme.com/abdo', 'spond.com/abdo', 'teamapp.com/abdo',
    'sportsyou.com/abdo', 'heja.io/abdo', 'classlist.com/abdo',
    'pta.org/abdo', 'signupgenius.com/abdo',
    'volunteersignup.org/abdo', 'youcanbook.me/abdo',
    'acuityscheduling.com/abdo', 'setmore.com/abdo',
    'simplybook.me/abdo', 'booksy.com/abdo', 'fresha.com/abdo',
    'vagaro.com/abdo', 'mindbodyonline.com/abdo',
    'classpass.com/abdo', 'gymdesk.com/abdo',
    'zenplanner.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums: weekly تم إرسال الخطة/رفعتها/plan
//    uploaded/سلمت الخطة/مرسلة/أرسلت الخطة للمشرف/اتبعتت/
//    اترفعت reset to not_sent (resend risk), رجعت بتعديلات
//    likewise; staff تأخرت عن الدوام showed absence and
//    انصرفت بدري/ging zu früh likewise; absence sick child/
//    طفل مريض/bereavement leave/ظرف عائلي/ابنها مريض
//    undefined; scope 31–40 حصة (واحد وثلاثون…أربعون,
//    einunddreißig…vierzig, thirty-one…forty, numeric)
//    undefined; complaint تمت التسوية/الشكوى اتقفلت counted
//    pending; action انتهت تماما/fertig erledigt/all done/
//    تمت المهمة/task done counted active; note بنات الصف/
//    Mädchen der Klasse/Schulkinder vanished from the student
//    tab, فصول وصفوف/Klassen und Gruppen/alle Gruppen from
//    the class tab. (half-day + cancelled untouched.)
{
  for (const s of ['تم إرسال الخطة', 'رفعتها', 'plan uploaded',
    'سلمت الخطة', 'خطة مرسلة', 'مرسلة', 'أرسلت الخطة للمشرف',
    'بعت الخطة للمشرف', 'الخطة اتبعتت', 'اتبعتت', 'اترفعت'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'sent', s);
  assert.equal(normalizeWeeklyPlanStatus('رجعت بتعديلات'), 'issue');
  assert.equal(normalizeStaffAttendanceType('تأخرت عن الدوام'), 'late_arrival');
  for (const s of ['انصرفت بدري', 'ging zu früh'])
    assert.equal(normalizeStaffAttendanceType(s), 'early_leave', s);
  for (const s of ['sick child', 'طفل مريض', 'bereavement leave',
    'ظرف عائلي', 'ابنها مريض', 'بنتها عيانة'])
    assert.equal(normalizeAbsenceStatus(s), 'excused', s);
  assert.equal(normalizeAbsenceStatus('بدون عذر'), 'unexcused');
  const ar31 = ['واحد وثلاثون', 'اثنان وثلاثون', 'ثلاثة وثلاثون',
    'أربعة وثلاثون', 'خمسة وثلاثون', 'ستة وثلاثون',
    'سبعة وثلاثون', 'ثمانية وثلاثون', 'تسعة وثلاثون', 'أربعون'];
  const de31 = ['einunddreißig', 'zweiunddreißig',
    'dreiunddreißig', 'vierunddreißig', 'fünfunddreißig',
    'sechsunddreißig', 'siebenunddreißig', 'achtunddreißig',
    'neununddreißig', 'vierzig'];
  const en31 = ['thirty-one', 'thirty-two', 'thirty-three',
    'thirty-four', 'thirty-five', 'thirty-six', 'thirty-seven',
    'thirty-eight', 'thirty-nine', 'forty'];
  for (let i = 0; i < 10; i++) {
    assert.equal(normalizeAbsenceScope(`${ar31[i]} حصة`), 'lesson_based', ar31[i]);
    assert.equal(normalizeAbsenceScope(`${de31[i]} Stunden`), 'lesson_based', de31[i]);
    assert.equal(normalizeAbsenceScope(`${en31[i]} lessons`), 'lesson_based', en31[i]);
    assert.equal(normalizeAbsenceScope(`${31 + i} حصة`), 'lesson_based', `${31 + i}`);
  }
  for (const s of ['تمت التسوية', 'الشكوى اتقفلت'])
    assert.equal(isParentComplaintResolved({ status: s }), true, s);
  for (const s of ['انتهت تماما', 'fertig erledigt', 'all done',
    'تم إنجازها بالكامل', 'completed fully', 'تمت المهمة',
    'aufgabe erledigt', 'task done', 'finished completely'])
    assert.equal(isActionPlanActive({ status: s }), false, s);
  assert.equal(isActionPlanActive({ status: 'قيد المتابعة' }), true);
  for (const s of ['بنات الصف', 'أولاد الصف', 'Mädchen der Klasse',
    'Jungen der Klasse', 'تلاميذ الصف', 'Schulkinder',
    'طالبات الفصل', 'تلميذات الصف'])
    assert.equal(normalizeSchoolNoteType(s), 'student', s);
  for (const s of ['فصول وصفوف', 'Klassen und Gruppen',
    'مجموعات وفصول', 'alle Gruppen', 'جميع الفصول',
    'sämtliche Klassen', 'كل المجموعات'])
    assert.equal(normalizeSchoolNoteType(s), 'class', s);
  const ss: any = sanitizeSchoolSettings({
    weeklyPlanStatuses: [
      { id: 'w1', status: 'تم إرسال الخطة' },
      { id: 'w2', status: 'اتبعتت' },
      { id: 'w3', status: 'رجعت بتعديلات' },
    ],
    stageReports: [
      { id: 'r1', status: 'رفعتها' },
      { id: 'r2', status: 'plan uploaded' },
    ],
    staffAttendanceRecords: [
      { id: 'a1', type: 'تأخرت عن الدوام', absenceScope: 'واحد وثلاثون حصة', absenceStatus: 'sick child' },
      { id: 'a2', type: 'انصرفت بدري', absenceScope: 'einunddreißig Stunden', absenceStatus: 'طفل مريض' },
      { id: 'a3', type: 'ging zu früh', absenceScope: '31 حصة', absenceStatus: 'bereavement leave' },
      { id: 'a4', type: 'غياب', absenceStatus: 'بدون عذر' },
    ],
    parentComplaints: [{ id: 'c1', status: 'تمت التسوية' }],
    actionPlans: [
      { id: 'p1', status: 'all done' },
      { id: 'p2', status: 'قيد المتابعة' },
    ],
  });
  assert.deepEqual(ss.weeklyPlanStatuses.map((w: any) => w.status),
    ['sent', 'sent', 'issue']);
  assert.deepEqual(ss.stageReports.map((r: any) => r.status),
    ['sent', 'sent']);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.type),
    ['late_arrival', 'early_leave', 'early_leave', 'absence']);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.absenceScope),
    ['lesson_based', 'lesson_based', 'lesson_based', undefined]);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.absenceStatus),
    ['excused', 'excused', 'excused', 'unexcused']);
  assert.deepEqual(ss.parentComplaints.map((c: any) => c.status), ['resolved']);
  assert.deepEqual(ss.actionPlans.map((p: any) => p.status),
    ['RESOLVED', 'ACTIVE']);
}

// 5) Settings search against the REAL SettingsView keyword
//    strings: تنظيف الكاش/cache löschen, واتساب ويب/
//    nachrichten senden, تنزيل الملفات, profil ändern/تعديل
//    الملف الشخصي, google anmelden/تسجيل دخول جوجل never
//    matched.
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const files = 'files downloads pdf certificates worksheets archive folder ملفات محملة شهادات أرشيف طباعة';
  const msg = 'messages whatsapp templates parent homework attendance zapfast external app desktop رسائل قوالب واتساب أولياء أمور زاب فاست كمبيوتر';
  const cloud = 'cloud google firebase homework online domain sync sha1 سحابة واجبات أونلاين جوجل دومين';
  const profile = 'profile teacher name email schedule hours currency ملف شخصي اسم معلم ساعات عمل عملة';
  const repair = 'repair maintenance health cleanup duplicate إصلاح صيانة فحص سلامة تنظيف مكرر';
  const cases: Array<[string, string]> = [
    [repair, 'تنظيف الكاش'], [repair, 'cache löschen'],
    [msg, 'واتساب ويب'], [msg, 'nachrichten senden'],
    [files, 'تنزيل الملفات'],
    [profile, 'profil ändern'], [profile, 'تعديل الملف الشخصي'],
    [cloud, 'google anmelden'], [cloud, 'تسجيل دخول جوجل'],
  ];
  for (const [kw, q] of cases)
    assert.ok(matchesSettingsSearch(item(kw) as any, q), `${q} -> ${kw}`);
}

// 6) CSV: supplemental punctuation (U+2E50–U+2E7F, the block
//    after the general-punctuation range the guard already
//    covers) split the row unquoted into a fresh formula cell
//    / hid a leading formula starter.
{
  for (let cp = 0x2E50; cp <= 0x2E7F; cp++) {
    const d = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`,
      cp.toString(16));
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`,
      cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: weather/object symbols typed plain
//    (☀ sun, ☁ cloud, ☂ umbrella, ☃/⛄ snowman, ☄ comet,
//    ★/☆ star, ☎ phone, ☕ coffee, ⚽ football, ⚾ baseball,
//    ⛅ sun cloud, ⛈ storm, ⛏ pick, ⛑ helmet, ⛓ chains,
//    ⛩ shrine, ⛪ church, ⛰ mountain, ⛱ umbrella, ⛲ fountain,
//    ⛳ golf, ⛴ ferry, ⛵ sailboat, ⛷ skier, ⛸ skate,
//    ⛹ basketball, ⛺ tent, ⛽ fuel, ✂ scissors, ✈ plane,
//    ✉ mail, ✏ pencil, ✒ pen, ✔ check, ✖ x, ✳ asterisk,
//    ✴ star, ❄ snowflake, ❇ sparkle, ❤ heart, ➕ plus,
//    ➖ minus, ➗ divide, ➰/➿ loop) read as wrong password —
//    no NFKC decomposition reaches them.
{
  const words: Array<[string, string]> = [['☀️', 'sun'],
    ['☁️', 'cloud'], ['☂️', 'umbrella'], ['☃️', 'snowman'],
    ['☄️', 'comet'], ['★', 'star'], ['☆', 'star'],
    ['☎️', 'phone'], ['☕', 'coffee'], ['⚽', 'football'],
    ['⚾', 'baseball'], ['⛄', 'snowman'], ['⛅', 'sun cloud'],
    ['⛈️', 'storm'], ['⛏️', 'pick'], ['⛑️', 'helmet'],
    ['⛓️', 'chains'], ['⛩️', 'shrine'], ['⛪', 'church'],
    ['⛰️', 'mountain'], ['⛱️', 'umbrella'], ['⛲', 'fountain'],
    ['⛳', 'golf'], ['⛴️', 'ferry'], ['⛵', 'sailboat'],
    ['⛷️', 'skier'], ['⛸️', 'skate'], ['⛹️', 'basketball'],
    ['⛺', 'tent'], ['⛽', 'fuel'], ['✂️', 'scissors'],
    ['✈️', 'plane'], ['✉️', 'mail'], ['✏️', 'pencil'],
    ['✒️', 'pen'], ['✔️', 'check'], ['✖️', 'x'],
    ['✳️', 'asterisk'], ['✴️', 'star'], ['❄️', 'snowflake'],
    ['❇️', 'sparkle'], ['❤️', 'heart'], ['➕', 'plus'],
    ['➖', 'minus'], ['➗', 'divide'], ['➰', 'loop'],
    ['➿', 'loop']];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: a date-only ISO/dotted stamp
//    (2025-12-21 / 2025.12.21) parsed as UTC midnight — two
//    hours ahead of every local-midnight spelling, so a stale
//    copy won merges — and an unambiguous month-first date
//    (12/21/2025, 01/13/2025, 12-21-2025, with a PM time) fell
//    back to "now". Day-first and impossible dates must still
//    behave.
{
  const fb = 12345;
  const midnight = new Date(2025, 11, 21).getTime();
  assert.equal(parseUpdatedAt('2025-12-21', fb), midnight);
  assert.equal(parseUpdatedAt('2025.12.21', fb), midnight);
  assert.equal(parseUpdatedAt('2025/12/21', fb), midnight);
  assert.equal(parseUpdatedAt('12/21/2025', fb), midnight);
  assert.equal(parseUpdatedAt('12-21-2025', fb), midnight);
  assert.equal(parseUpdatedAt('01/13/2025', fb),
    new Date(2025, 0, 13).getTime());
  assert.equal(parseUpdatedAt('12/21/2025 10:00 PM', fb),
    new Date(2025, 11, 21, 22, 0).getTime());
  assert.equal(parseUpdatedAt('13/01/2025', fb),
    new Date(2025, 0, 13).getTime());
  assert.equal(parseUpdatedAt('13/13/2025', fb), fb);
  assert.equal(parseUpdatedAt('2025-13-01', fb), fb);
  assert.equal(parseUpdatedAt('2025-02-31', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round51SettingsMcp20261221: all checks passed');
