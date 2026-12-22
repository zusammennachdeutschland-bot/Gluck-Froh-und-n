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

/** Review23 ROUND45 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round45SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: burn/shred spellings (fed to the
//    shredder/shredded it/burnt/burnt up/set on fire/torched/
//    ripped to pieces/torn to shreds/في المحرقة/حرقته/ولعت
//    فيه/قطعته ورميته/zerrissen/in Flammen aufgegangen);
//    basement/shelf archive spellings (put in the basement/
//    in the basement/stored in the basement/tucked away/
//    stashed away/حطيناه في المخزن/اتخزن على الرف/في
//    البدروم/محطوط في البدروم/im Keller verstaut/im
//    Dachboden gelagert); burned/torched/ripped flags and
//    stamps, attic/basement/shelved-away flags and stamps;
//    doubled boolish (sure sure/klar klar/ماشي ماشي/طيب
//    طيب/أكيد أكيد/صح صح/💯💯/✔️✔️) restored live.
{
  for (const s of ['fed to the shredder', 'shredded it', 'burnt',
    'burnt up', 'set on fire', 'torched', 'ripped to pieces',
    'torn to shreds', 'في المحرقة', 'حرقته', 'ولعت فيه',
    'قطعته ورميته', 'zerrissen', 'in Flammen aufgegangen'])
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
  for (const s of ['put in the basement', 'in the basement',
    'stored in the basement', 'tucked away', 'stashed away',
    'حطيناه في المخزن', 'اتخزن على الرف', 'في البدروم',
    'محطوط في البدروم', 'im Keller verstaut',
    'im Dachboden gelagert'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const f of ['isBurned', 'burned', 'isTorched', 'rippedUp'])
    assert.equal(normalizeArchivedState({ [f]: true }).deleted, true, f);
  for (const f of ['isInAttic', 'inAttic', 'shelvedAway', 'inBasement'])
    assert.equal(normalizeArchivedState({ [f]: true }).archived, true, f);
  for (const f of ['burnedUpAt', 'torchedAt', 'rippedUpAt', 'tornUpAt'])
    assert.equal(normalizeArchivedState({ [f]: '2026-12-01' }).deleted, true, f);
  for (const f of ['atticAt', 'shelvedAwayAt', 'basementAt', 'coldStoredAt'])
    assert.equal(normalizeArchivedState({ [f]: '2026-12-01' }).archived, true, f);
  for (const v of ['sure sure', 'klar klar', 'ماشي ماشي', 'طيب طيب',
    'أكيد أكيد', 'صح صح', '💯💯', '✔️✔️'])
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
  assert.equal(normalizeArchivedState({ deleted: 'لا لا' }).deleted, false);
  assert.equal(normalizeArchivedState({ isBurned: false }).deleted, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'fed to the shredder' },
      { id: 's2', name: 'B', status: 'حرقته' },
      { id: 's3', name: 'C', status: 'put in the basement' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(isHodRecordDeleted({ status: 'fed to the shredder' }), true);
  assert.equal(isHodRecordDeleted({ status: 'حرقته' }), true);
  assert.equal(isHodRecordDeleted({ isBurned: true }), true);
  assert.equal(isHodRecordDeleted({ torchedAt: '2026-12-01' }), true);
  assert.equal(isHodRecordDeleted({ deleted: 'ماشي ماشي' }), true);
  assert.equal(isHodRecordDeleted({ isBurned: false }), false);
}

// 2) MCP keys: more fintech/broker accounts (uphold/etoro/
//    tradeRepublic/scalable/monzo/starling/sofi/varo/
//    airwallex/mercury/brex/ramp — monzo/starling/airwallex
//    handles were known, their accounts were not) survived.
{
  const leak = ['upholdAccount', 'etoroAccount',
    'tradeRepublicAccount', 'scalableAccount', 'monzoAccount',
    'starlingAccount', 'sofiAccount', 'varoAccount',
    'airwallexAccount', 'mercuryAccount', 'brexAccount',
    'rampAccount'];
  const obj: any = { name: 'keep', accountName: 'keep',
    walletName: 'keep', addressName: 'keep' };
  leak.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of leak) assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.accountName, 'keep');
  assert.equal(out.walletName, 'keep');
  assert.equal(out.addressName, 'keep');
}

// 3) MCP free text: secret-code labels (Freischaltcode/
//    Aktivierungscode/Wiederherstellungscode/
//    Bestätigungscode/كود التفعيل/كود الاسترداد and the
//    spaced English Recovery/Activation/Verification code)
//    leaked whole; chat/work/LMS hosts (discord/telegram.org/
//    whatsapp/evernote/todoist/linear.app/jira/confluence/
//    hubspot/salesforce/zendesk/intercom/loom/mentimeter/
//    socrative/flipgrid/bookcreator/wordwall.net/
//    liveworksheets/islcollective) leaked scheme-less.
{
  for (const t of ['Freischaltcode: 1234',
    'Aktivierungscode: 1234', 'Wiederherstellungscode: 1234',
    'Bestätigungscode: 1234', 'كود التفعيل: 1234',
    'كود الاسترداد: 1234', 'Recovery code: 1234',
    'Activation code: 1234', 'Verification code: 1234'])
    assert.ok(!/1234/.test(redactLinks(t)),
      `redacted: ${t} -> ${redactLinks(t)}`);
  assert.equal(redactLinks('Freischaltcode is required'),
    'Freischaltcode is required');
  const hosts = ['discord.com/abdo', 'telegram.org/abdo',
    'whatsapp.com/abdo', 'evernote.com/abdo', 'todoist.com/abdo',
    'linear.app/abdo', 'jira.com/abdo', 'confluence.com/abdo',
    'hubspot.com/abdo', 'salesforce.com/abdo',
    'zendesk.com/abdo', 'intercom.com/abdo', 'loom.com/abdo',
    'mentimeter.com/abdo', 'socrative.com/abdo',
    'flipgrid.com/abdo', 'bookcreator.com/abdo',
    'wordwall.net/abdo', 'liveworksheets.com/abdo',
    'islcollective.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums: weekly بانتظار اعتماد المشرف/عند
//    الإدارة للاعتماد/zur Genehmigung vorgelegt reset to
//    not_sent (resend risk), اعتمدها المشرف/genehmigt und
//    bestätigt/freigegeben likewise, طلب تصحيحها/mit
//    Anmerkungen zurück/korrekturbedürftig not_sent; staff
//    وصل بعد الطابور/دخل بعد الطابور/تأخر عن الطابور/nach
//    dem Appell gekommen showed absence and مشي قبل
//    الطابور/vor Tagesende gegangen likewise; absence عنده
//    ظرف عائلي/عنده عملية/Todesfall undefined; scope ثلاث
//    عشرة/أربع عشرة حصة, dreizehn/vierzehn Stunden, 13/14
//    حصة undefined; complaint تم حلها وإغلاقها/اتحلت
//    واتقفلت/gelöst und geschlossen counted pending; action
//    أهدافها تحققت/Alle Ziele erreicht/اكتملت بنجاح counted
//    active; note بنات المدرسة/فتيات المدرسة/تلاميذ
//    المدرسة/Mädchen der Schule vanished from the student
//    tab. (half-day scope + action-plan cancelled untouched.)
{
  for (const s of ['بانتظار اعتماد المشرف', 'عند الإدارة للاعتماد',
    'zur Genehmigung vorgelegt'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'sent', s);
  for (const s of ['اعتمدها المشرف', 'genehmigt und bestätigt',
    'freigegeben'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'confirmed', s);
  for (const s of ['طلب تصحيحها', 'mit Anmerkungen zurück',
    'korrekturbedürftig'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
  for (const s of ['وصل بعد الطابور', 'دخل بعد الطابور',
    'تأخر عن الطابور', 'nach dem Appell gekommen'])
    assert.equal(normalizeStaffAttendanceType(s), 'late_arrival', s);
  for (const s of ['مشي قبل الطابور', 'vor Tagesende gegangen'])
    assert.equal(normalizeStaffAttendanceType(s), 'early_leave', s);
  for (const s of ['عنده ظرف عائلي', 'عنده عملية', 'Todesfall'])
    assert.equal(normalizeAbsenceStatus(s), 'excused', s);
  assert.equal(normalizeAbsenceStatus('بدون عذر'), 'unexcused');
  for (const s of ['ثلاث عشرة حصة', 'أربع عشرة حصة',
    'dreizehn Stunden', 'vierzehn Stunden', '13 حصة', '14 حصة'])
    assert.equal(normalizeAbsenceScope(s), 'lesson_based', s);
  for (const s of ['تم حلها وإغلاقها', 'اتحلت واتقفلت',
    'gelöst und geschlossen'])
    assert.equal(isParentComplaintResolved({ status: s }), true, s);
  for (const s of ['أهدافها تحققت', 'Alle Ziele erreicht',
    'اكتملت بنجاح'])
    assert.equal(isActionPlanActive({ status: s }), false, s);
  assert.equal(isActionPlanActive({ status: 'قيد المتابعة' }), true);
  assert.equal(normalizeSchoolNoteType('بنات المدرسة'), 'student');
  assert.equal(normalizeSchoolNoteType('فتيات المدرسة'), 'student');
  assert.equal(normalizeSchoolNoteType('تلاميذ المدرسة'), 'student');
  assert.equal(normalizeSchoolNoteType('Mädchen der Schule'), 'student');
  const ss: any = sanitizeSchoolSettings({
    weeklyPlanStatuses: [
      { id: 'w1', status: 'بانتظار اعتماد المشرف' },
      { id: 'w2', status: 'اعتمدها المشرف' },
      { id: 'w3', status: 'طلب تصحيحها' },
    ],
    stageReports: [{ id: 'r1', status: 'عند الإدارة للاعتماد' }],
    staffAttendanceRecords: [
      { id: 'a1', type: 'وصل بعد الطابور', absenceScope: 'ثلاث عشرة حصة', absenceStatus: 'عنده ظرف عائلي' },
      { id: 'a2', type: 'مشي قبل الطابور', absenceScope: 'dreizehn Stunden', absenceStatus: 'Todesfall' },
      { id: 'a3', type: 'غياب', absenceStatus: 'بدون عذر' },
    ],
    parentComplaints: [{ id: 'c1', status: 'تم حلها وإغلاقها' }],
    actionPlans: [
      { id: 'p1', status: 'Alle Ziele erreicht' },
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
//    strings: bankdaten/بيانات الدفع البنكي/حساب انستاباي,
//    رسائل الأهالي, سيرفر الواجبات,
//    geraetesynchronisierung, elternrufnummern, buildnummer,
//    حذف الحساب/konto loeschen, spruch des tages, الوضع
//    المظلم, sicherung wiederherstellen,
//    benachrichtigungston never matched.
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
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const cases: Array<[string, string]> = [
    [pay, 'bankdaten'], [pay, 'بيانات الدفع البنكي'],
    [pay, 'حساب انستاباي'], [messages, 'رسائل الأهالي'],
    [cloud, 'سيرفر الواجبات'], [sync, 'geraetesynchronisierung'],
    [contacts, 'elternrufnummern'], [about, 'buildnummer'],
    [danger, 'حذف الحساب'], [danger, 'konto loeschen'],
    [motivation, 'spruch des tages'], [theme, 'الوضع المظلم'],
    [backup, 'sicherung wiederherstellen'],
    [notif, 'benachrichtigungston'],
  ];
  for (const [kw, q] of cases)
    assert.ok(matchesSettingsSearch(item(kw) as any, q), `${q} -> ${kw}`);
}

// 6) CSV: punctuation delimiter spellings (‣ ◦ ⁚ ⁞ ⸬ ⸮ ⸰ ⸲
//    ⸴ ⸺ ⹁ ╲ ⟋ ⦸) split the row unquoted into a fresh
//    formula cell; Arabic math/verse signs U+0606–U+0608/
//    U+060E/U+060F survived escapeIcsText while the
//    neighbouring U+0600–U+0605/U+0610–U+061A families are
//    already stripped.
{
  for (const d of ['‣', '◦', '⁚', '⁞', '⸬', '⸮', '⸰', '⸲',
    '⸴', '⸺', '⹁', '╲', '⟋', '⦸'])
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`, d);
  for (const cp of [0x0606, 0x0607, 0x0608, 0x060E, 0x060F]) {
    const c = String.fromCodePoint(cp);
    assert.equal(escapeIcsText(`a${c}b`), 'ab', cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: parenthesized digits ⑴–⒇ and dotted
//    digits ⒈–⒛ typed plain (⑴ typed 1, ⑿ typed 12, ⒇
//    typed 20, ⒈ typed 1, ⒓ typed 12, ⒛ typed 20) read as
//    wrong password — no NFKC decomposition reaches them
//    (the circled forms were folded in R44).
{
  const paren = [...'⑴⑵⑶⑷⑸⑹⑺⑻⑼⑽⑾⑿⒀⒁⒂⒃⒄⒅⒆⒇'];
  const dotted = [...'⒈⒉⒊⒋⒌⒍⒎⒏⒐⒑⒒⒓⒔⒕⒖⒗⒘⒙⒚⒛'];
  for (const chars of [paren, dotted]) {
    for (let i = 0; i < chars.length; i++) {
      const enc = await encryptBackupData({ a: 1 }, `pass${chars[i]}23`);
      assert.deepEqual(await decryptBackupData(enc, `pass${i + 1}23`),
        { a: 1 }, chars[i]);
    }
  }
}

// 8) Structural backup defects: Levantine Arabic month
//    names (كانون الأول/الثاني، شباط، آذار، نيسان، أيار،
//    حزيران، تموز، آب، أيلول، تشرين الأول/الثاني) and a
//    month-name date with a comma/um/الساعة time or a
//    German month abbreviation (21. Dezember 2025, 10:00 /
//    21 ديسمبر 2025, 10:00 / 21. Dezember 2025 um 10:00 /
//    21 ديسمبر 2025 الساعة 10:00 / 21. Dez. 2025) fell back
//    to "now" (stale copy wins merges); an impossible
//    Levantine date must still fall back.
{
  const fb = 12345;
  const lev: Array<[string, number]> = [
    ['كانون الثاني', 1], ['شباط', 2], ['آذار', 3], ['نيسان', 4],
    ['أيار', 5], ['حزيران', 6], ['تموز', 7], ['آب', 8],
    ['أيلول', 9], ['تشرين الأول', 10], ['تشرين الثاني', 11],
    ['كانون الأول', 12],
  ];
  for (const [name, mm] of lev)
    assert.equal(parseUpdatedAt(`21 ${name} 2025`, fb),
      new Date(2025, mm - 1, 21).getTime(), name);
  const exp = new Date(2025, 11, 21, 10, 0).getTime();
  assert.equal(parseUpdatedAt('21. Dezember 2025, 10:00', fb), exp);
  assert.equal(parseUpdatedAt('21 ديسمبر 2025, 10:00', fb), exp);
  assert.equal(parseUpdatedAt('21. Dezember 2025 um 10:00', fb), exp);
  assert.equal(parseUpdatedAt('21 ديسمبر 2025 الساعة 10:00', fb), exp);
  assert.equal(parseUpdatedAt('21. Dez. 2025', fb),
    new Date(2025, 11, 21).getTime());
  assert.equal(parseUpdatedAt('31 شباط 2025', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round45SettingsMcp20261221: all checks passed');
