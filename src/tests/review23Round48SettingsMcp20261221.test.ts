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

/** Review23 ROUND48 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round48SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: flushed/packing/boot spellings
//    (flushed it/sent it packing/showed it the door/gave it
//    the boot/wiped it out/rubbed out/scrapped it/junked it/
//    tore it up/ripped it up/مسحته نهائي/حذفته خالص/شيلته
//    من البرنامج/demolished/pulverized/atomized/exterminated/
//    liquidated/terminated with prejudice); deep-freeze/drawer
//    spellings (deep freeze/put away/in the drawer/اتحط في
//    الدرج/محطوط على جنب/مركون/مركونة/put on hold/on hold/
//    frozen/hibernating/dormant/in the freezer/put in the
//    freezer/اتأرشف); stashed/frozen/dormant flags+stamps,
//    flushed/annihilated/obliterated/demolished/vaporized
//    stamps; roger that/10-4/naturally/klar doch/أيوه طبعا/
//    موافق/ok dokey/yeppers/yea/surely/indeed/without doubt/
//    حتما/بالطبع boolish restored live/active.
{
  for (const s of ['flushed it', 'sent it packing',
    'showed it the door', 'gave it the boot', 'wiped it out',
    'rubbed out', 'scrapped it', 'junked it', 'tore it up',
    'ripped it up', 'مسحته نهائي', 'حذفته خالص',
    'شيلته من البرنامج', 'demolished', 'pulverized',
    'atomized', 'exterminated', 'liquidated',
    'terminated with prejudice'])
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
  for (const s of ['deep freeze', 'put away', 'in the drawer',
    'اتحط في الدرج', 'محطوط على جنب', 'مركون', 'مركونة',
    'put on hold', 'on hold', 'frozen', 'hibernating',
    'dormant', 'in the freezer', 'put in the freezer',
    'اتأرشف'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const f of ['isStashed', 'stashed', 'isFrozen', 'frozen',
    'isDormant', 'dormant', 'isHibernating', 'hibernating'])
    assert.equal(normalizeArchivedState({ [f]: true }).archived, true, f);
  for (const f of ['stashedAt', 'frozenAt', 'putAwayAt',
    'dormantAt', 'hibernatingAt'])
    assert.equal(normalizeArchivedState({ [f]: '2026-12-01' }).archived, true, f);
  for (const f of ['flushedAt', 'annihilatedAt',
    'obliteratedAt', 'demolishedAt', 'vaporizedAt'])
    assert.equal(normalizeArchivedState({ [f]: '2026-12-01' }).deleted, true, f);
  for (const v of ['roger that', '10-4', 'naturally',
    'klar doch', 'أيوه طبعا', 'موافق', 'ok dokey', 'yeppers',
    'yea', 'surely', 'indeed', 'without doubt', 'حتما',
    'بالطبع'])
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
  assert.equal(normalizeArchivedState({ deleted: 'لا لا' }).deleted, false);
  assert.equal(normalizeArchivedState({ isFrozen: false }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'flushed it' },
      { id: 's2', name: 'B', status: 'حذفته خالص' },
      { id: 's3', name: 'C', status: 'مركون' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(isHodRecordDeleted({ status: 'flushed it' }), true);
  assert.equal(isHodRecordDeleted({ status: 'حذفته خالص' }), true);
  assert.equal(isHodRecordDeleted({ flushedAt: '2026-12-01' }), true);
  assert.equal(isHodRecordDeleted({ deleted: 'roger that' }), true);
}

// 2) MCP keys: US-bank/broker accounts (chase/citi/amex/
//    trading212/ally/capitalOne/wellsFargo/bankOfAmerica/
//    discover/marcus/goldman/morganStanley/merrill/
//    edwardJones/raymondJames/ameriprise/prudential/metlife/
//    smartbroker/finanzen/justtrade/nextmarkets/captrader/
//    lynx/saxo/ig/cmc/plus500/xtb/admirals/pepperstone/
//    oanda/forex/celsius/blockfi) survived.
{
  const leak = ['chaseAccount', 'citiAccount', 'amexAccount',
    'trading212Account', 'allyAccount', 'capitalOneAccount',
    'wellsFargoAccount', 'bankOfAmericaAccount',
    'discoverAccount', 'marcusAccount', 'goldmanAccount',
    'morganStanleyAccount', 'merrillAccount',
    'edwardJonesAccount', 'raymondJamesAccount',
    'ameripriseAccount', 'prudentialAccount', 'metlifeAccount',
    'smartbrokerAccount', 'finanzenAccount',
    'justtradeAccount', 'nextmarketsAccount',
    'captraderAccount', 'lynxAccount', 'saxoAccount',
    'igAccount', 'cmcAccount', 'plus500Account', 'xtbAccount',
    'admiralsAccount', 'pepperstoneAccount', 'oandaAccount',
    'forexAccount', 'celsiusAccount', 'blockfiAccount'];
  const obj: any = { name: 'keep', accountName: 'keep',
    bankName: 'keep', chaseName: 'keep', wiseName: 'keep' };
  leak.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of leak) assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.accountName, 'keep');
  assert.equal(out.bankName, 'keep');
  assert.equal(out.chaseName, 'keep');
  assert.equal(out.wiseName, 'keep');
}

// 3) MCP free text: TAN labels (Einmalpin/TAN/mTAN/photoTAN/
//    pushTAN/chipTAN) leaked whole; classroom/form hosts
//    (tally.so/quizalize/educaplay/learningapps/h5p/wakelet/
//    instructure/moodle.org/bloomz/parenting) leaked
//    scheme-less.
{
  for (const t of ['Einmalpin: 1234', 'TAN: 1234',
    'mTAN: 1234', 'photoTAN: 1234', 'pushTAN: 1234',
    'chipTAN: 1234', 'TAN ist 1234'])
    assert.ok(!/1234/.test(redactLinks(t)),
      `redacted: ${t} -> ${redactLinks(t)}`);
  assert.equal(redactLinks('TAN is required'), 'TAN is required');
  const hosts = ['tally.so/abdo', 'quizalize.com/abdo',
    'educaplay.com/abdo', 'learningapps.org/abdo',
    'h5p.org/abdo', 'wakelet.com/abdo', 'instructure.com/abdo',
    'moodle.org/abdo', 'bloomz.net/abdo', 'parenting.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums: weekly بعتها للمشرف/submitted for
//    review/sent for approval/تم التسليم reset to not_sent
//    (resend risk), überarbeiten/needs revision/رجعها المشرف/
//    ملاحظات المشرف likewise; staff late to school showed
//    absence and روح بدري/left early likewise; absence عنده
//    عزاء/sick leave/Familiennotfall/bereavement/funeral
//    leave undefined; scope إحدى وعشرون/ثلاث وعشرون حصة,
//    einundzwanzig/zweiundzwanzig Stunden, 19/21/22 حصة,
//    one/two lessons undefined; complaint handled counted
//    pending; action انتهت الخطة counted active; note أولاد
//    وبنات المدرسة/Schülerinnen und Schüler der Schule
//    vanished from the student tab. (half-day + cancelled
//    untouched.)
{
  for (const s of ['بعتها للمشرف', 'submitted for review',
    'sent for approval', 'تم التسليم'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'sent', s);
  for (const s of ['überarbeiten', 'needs revision',
    'رجعها المشرف', 'ملاحظات المشرف'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
  assert.equal(normalizeStaffAttendanceType('late to school'),
    'late_arrival');
  for (const s of ['روح بدري', 'left early'])
    assert.equal(normalizeStaffAttendanceType(s), 'early_leave', s);
  for (const s of ['عنده عزاء', 'sick leave',
    'Familiennotfall', 'bereavement', 'funeral leave'])
    assert.equal(normalizeAbsenceStatus(s), 'excused', s);
  assert.equal(normalizeAbsenceStatus('بدون عذر'), 'unexcused');
  for (const s of ['إحدى وعشرون حصة', 'ثلاث وعشرون حصة',
    'einundzwanzig Stunden', 'zweiundzwanzig Stunden',
    '19 حصة', '21 حصة', '22 حصة', 'one lesson',
    'two lessons'])
    assert.equal(normalizeAbsenceScope(s), 'lesson_based', s);
  assert.equal(isParentComplaintResolved({ status: 'handled' }), true);
  assert.equal(isActionPlanActive({ status: 'انتهت الخطة' }), false);
  assert.equal(isActionPlanActive({ status: 'قيد المتابعة' }), true);
  assert.equal(normalizeSchoolNoteType('أولاد وبنات المدرسة'), 'student');
  assert.equal(normalizeSchoolNoteType(
    'Schülerinnen und Schüler der Schule'), 'student');
  const ss: any = sanitizeSchoolSettings({
    weeklyPlanStatuses: [
      { id: 'w1', status: 'بعتها للمشرف' },
      { id: 'w2', status: 'submitted for review' },
      { id: 'w3', status: 'needs revision' },
      { id: 'w4', status: 'رجعها المشرف' },
    ],
    stageReports: [{ id: 'r1', status: 'تم التسليم' }],
    staffAttendanceRecords: [
      { id: 'a1', type: 'late to school', absenceScope: 'إحدى وعشرون حصة', absenceStatus: 'عنده عزاء' },
      { id: 'a2', type: 'روح بدري', absenceScope: 'einundzwanzig Stunden', absenceStatus: 'sick leave' },
      { id: 'a3', type: 'left early', absenceScope: '21 حصة', absenceStatus: 'Familiennotfall' },
      { id: 'a4', type: 'غياب', absenceStatus: 'بدون عذر' },
    ],
    parentComplaints: [{ id: 'c1', status: 'handled' }],
    actionPlans: [
      { id: 'p1', status: 'انتهت الخطة' },
      { id: 'p2', status: 'قيد المتابعة' },
    ],
  });
  assert.deepEqual(ss.weeklyPlanStatuses.map((w: any) => w.status),
    ['sent', 'sent', 'issue', 'issue']);
  assert.deepEqual(ss.stageReports.map((r: any) => r.status), ['sent']);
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
//    strings: الهاتف والكمبيوتر/handy verbinden/qr code
//    scannen, sicherung erstellen, شهادات الطلاب/أوراق عمل,
//    kalender termine, تسجيلات الحصص/aufzeichnungen, الواجب
//    الإلكتروني/رفع الواجبات, تغيير اللغة/لون التطبيق, تذكير
//    الحصص/erinnerungen, tägliche zitate, ساعات الدوام,
//    إشراف القسم/abteilungsleitung, دمج جهات الاتصال, app
//    aktualisieren, daten prüfen/حذف المكرر never matched.
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const sync = 'sync devices pair pin qr مزامنة أجهزة ربط رمز اقتران';
  const backup = 'backup restore export import data health cleanup reset delete نسخ احتياطي استعادة بيانات حذف تنظيف';
  const files = 'files downloads pdf certificates worksheets archive folder ملفات محملة شهادات أرشيف طباعة';
  const zoom = 'zoom calendar meetings google زووم تقويم اجتماعات';
  const grain = 'zoom grain calendar meetings recordings sync google تكامل زووم جراين تقويم تسجيلات اجتماعات';
  const cloud = 'cloud google firebase homework online domain sync sha1 سحابة واجبات أونلاين جوجل دومين';
  const theme = 'theme appearance color accent dark light amoled tinted language arabic english german ثيم لون مظهر داكن فاتح لغة عربي';
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const motiv = 'motivation inspiration gratitude quotes daily تحفيز امتنان عبارات تشجيع يومي';
  const profile = 'profile teacher name email schedule hours currency ملف شخصي اسم معلم ساعات عمل عملة';
  const school = 'school hod periods arrival departure schedule مدرسة قسم حصص حضور انصراف جدول';
  const contacts = 'contacts google android unify klasse phone mom جهات اتصال أرقام هواتف توحيد';
  const about = 'about version build wizard developer update حول التطبيق إصدار نسخة مطور معالج';
  const repair = 'repair maintenance health cleanup duplicate إصلاح صيانة فحص سلامة تنظيف مكرر';
  const cases: Array<[string, string]> = [
    [sync, 'الهاتف والكمبيوتر'], [sync, 'handy verbinden'],
    [sync, 'qr code scannen'],
    [backup, 'sicherung erstellen'],
    [files, 'شهادات الطلاب'], [files, 'أوراق عمل'],
    [zoom, 'kalender termine'],
    [grain, 'تسجيلات الحصص'], [grain, 'aufzeichnungen'],
    [cloud, 'الواجب الإلكتروني'], [cloud, 'رفع الواجبات'],
    [theme, 'تغيير اللغة'], [theme, 'لون التطبيق'],
    [theme, 'sprache ändern'],
    [notif, 'تذكير الحصص'], [notif, 'erinnerungen'],
    [motiv, 'tägliche zitate'],
    [profile, 'ساعات الدوام'],
    [school, 'إشراف القسم'], [school, 'abteilungsleitung'],
    [contacts, 'دمج جهات الاتصال'],
    [about, 'app aktualisieren'],
    [repair, 'daten prüfen'], [repair, 'حذف المكرر'],
    [repair, 'duplikate löschen'],
  ];
  for (const [kw, q] of cases)
    assert.ok(matchesSettingsSearch(item(kw) as any, q), `${q} -> ${kw}`);
}

// 6) CSV: supplemental-punctuation delimiter spellings
//    (U+2E33/2E35–2E39/2E3B–2E3D/2E3F/2E42–2E4F, U+2041/
//    2031/2038/203D) split the row unquoted into a fresh
//    formula cell, and bullet/supplemental prefixes hid a
//    leading formula starter.
{
  const delims = ['⸳', '⸵', '⸶', '⸷', '⸸', '⸹', '⸻', '⸼',
    '⸽', '⸿', '⹂', '⹃', '⹄', '⹅', '⹆', '⹇', '⹈', '⹉',
    '⹊', '⹋', '⹌', '⹍', '⹎', '⹏', '⁁', '‱', '‸', '‽'];
  for (const d of delims) {
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`, d);
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`, d);
  }
  for (const d of ['•', '◦', '⸱', '⸲', '⸴', '⸺', '⸾', '⹀',
    '⹁', '⁂', '⁇', '⁈', '⁉', '⁊', '⁋', '⁌', '⁍', '⁎',
    '⁏', '⁐', '⁑'])
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`, d);
  assert.equal(escapeCsvCell('plain'), 'plain');
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: squared letters typed plain (🄰–🅉
//    typed A–Z) and regional indicators typed plain
//    (🇦–🇿 typed A–Z) read as wrong password — no NFKC
//    decomposition reaches either range.
{
  const squared = [...'🄰🄱🄲🄳🄴🄵🄶🄷🄸🄹🄺🄻🄼🄽🄾🄿🅀🅁🅂🅃🅄🅅🅆🅇🅈🅉'];
  for (let i = 0; i < squared.length; i++) {
    const letter = String.fromCharCode(65 + i);
    const enc = await encryptBackupData({ a: 1 }, `pass${squared[i]}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${letter}23`),
      { a: 1 }, squared[i]);
  }
  const regional = [...'🇦🇧🇨🇩🇪🇫🇬🇭🇮🇯🇰🇱🇲🇳🇴🇵🇶🇷🇸🇹🇺🇻🇼🇽🇾🇿'];
  for (let i = 0; i < regional.length; i++) {
    const letter = String.fromCharCode(65 + i);
    const enc = await encryptBackupData({ a: 1 }, `pass${regional[i]}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${letter}23`),
      { a: 1 }, regional[i]);
  }
}

// 8) Structural backup defects: a weekday prefix (الأحد 21
//    ديسمبر 2025 / Sonntag, 21. Dezember 2025), an Arabic
//    ص/م day-part (10:00 م = 22:00), an h-time (10h00), an
//    a.m./p.m. day-part or a dotted time after a numeric
//    date (21/12/2025 10.00 read midnight; 2025-12-21 10.00
//    fell back to "now") let a stale copy win merges;
//    impossible dates/times must still fall back.
{
  const fb = 12345;
  const exp = new Date(2025, 11, 21, 10, 0).getTime();
  assert.equal(parseUpdatedAt('الأحد 21 ديسمبر 2025', fb),
    new Date(2025, 11, 21).getTime());
  assert.equal(parseUpdatedAt('Sonntag, 21. Dezember 2025', fb),
    new Date(2025, 11, 21).getTime());
  assert.equal(parseUpdatedAt('21 ديسمبر 2025 10:00 ص', fb), exp);
  assert.equal(parseUpdatedAt('21 ديسمبر 2025 10:00 م', fb),
    new Date(2025, 11, 21, 22, 0).getTime());
  assert.equal(parseUpdatedAt('21 ديسمبر 2025 10h00', fb), exp);
  assert.equal(parseUpdatedAt('21. Dezember 2025 10h00', fb), exp);
  assert.equal(parseUpdatedAt('21 December 2025 10:00 a.m.', fb), exp);
  assert.equal(parseUpdatedAt('21 December 2025 10:00 p.m.', fb),
    new Date(2025, 11, 21, 22, 0).getTime());
  assert.equal(parseUpdatedAt('21/12/2025 10.00', fb), exp);
  assert.equal(parseUpdatedAt('2025-12-21 10.00', fb), exp);
  assert.equal(parseUpdatedAt('الأحد 31 فبراير 2025', fb), fb);
  assert.equal(parseUpdatedAt('21 ديسمبر 2025 13:00 م', fb), fb);
  assert.equal(parseUpdatedAt('21/12/2025 10.99', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round48SettingsMcp20261221: all checks passed');
