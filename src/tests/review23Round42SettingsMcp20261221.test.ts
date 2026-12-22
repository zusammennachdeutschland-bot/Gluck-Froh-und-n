import assert from 'node:assert/strict';
import {
  validateAndSanitizeBackupPayload, normalizeArchivedState,
  sanitizeSchoolSettings, encryptBackupData, decryptBackupData,
  parseUpdatedAt, serializeBackupPayload, checkBackupPayloadSize,
  capInlineAvatars,
} from '../utils/backupEngine';
import {
  __redactLiveLinksFromTextForTesting as redactLinks,
  __stripCredentialKeysForTesting as stripCreds,
} from '../api/mcpServer';
import { matchesSettingsSearch } from '../utils/settingsSearch';
import { escapeCsvCell, escapeIcsText, foldIcsLine } from '../utils/exportUtils';
import {
  normalizeWeeklyPlanStatus, normalizeStaffAttendanceType,
  normalizeAbsenceStatus, normalizeAbsenceScope,
  normalizeSchoolNoteType,
  isHodRecordDeleted, isActionPlanActive, isParentComplaintResolved,
} from '../utils/hodRecordUtils';

/** Review23 ROUND42 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round42SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: garbage/dumpster/bin spellings (in the
//    garbage/thrown in the trash/put in the bin/sent to the bin/
//    in the dumpster/محطوط في الزباله/رميته/اترمى في الزبالة/
//    weggeschmissen/in den Müll geworfen); boxed/vault archive
//    spellings (archived in storage/boxed up/in the vault/اتحفظ
//    في الأرشيف/حفظته بالأرشيف); garbage/bin and boxed/vault
//    flags and stamps; 🟩/👍👍 boolish restored live/active.
{
  for (const s of ['in the garbage', 'thrown in the trash',
    'put in the bin', 'sent to the bin', 'in the dumpster',
    'محطوط في الزباله', 'رميته', 'اترمى في الزبالة',
    'weggeschmissen', 'in den Müll geworfen'])
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
  for (const s of ['archived in storage', 'boxed up',
    'in the vault', 'اتحفظ في الأرشيف', 'حفظته بالأرشيف'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const f of ['isInGarbage', 'inGarbage', 'sentToBin',
    'putInBin'])
    assert.equal(normalizeArchivedState({ [f]: true }).deleted, true, f);
  for (const f of ['isBoxedUp', 'boxedUp', 'inVault', 'isInVault'])
    assert.equal(normalizeArchivedState({ [f]: true }).archived, true, f);
  for (const f of ['garbageAt', 'dumpsterAt'])
    assert.equal(normalizeArchivedState({ [f]: '2026-12-01' }).deleted, true, f);
  for (const f of ['boxedUpAt', 'vaultedAt'])
    assert.equal(normalizeArchivedState({ [f]: '2026-12-01' }).archived, true, f);
  for (const v of ['🟩', '👍👍'])
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
  assert.equal(normalizeArchivedState({ deleted: 'لا' }).deleted, false);
  assert.equal(normalizeArchivedState({ isInGarbage: false }).deleted, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'in the garbage' },
      { id: 's2', name: 'B', status: 'رميته' },
      { id: 's3', name: 'C', status: 'boxed up' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(isHodRecordDeleted({ status: 'in the garbage' }), true);
  assert.equal(isHodRecordDeleted({ status: 'رميته' }), true);
  assert.equal(isHodRecordDeleted({ isInGarbage: true }), true);
  assert.equal(isHodRecordDeleted({ garbageAt: '2026-12-01' }), true);
  assert.equal(isHodRecordDeleted({ deleted: '🟩' }), true);
  assert.equal(isHodRecordDeleted({ isInGarbage: false }), false);
}

// 2) MCP keys: more exchange accounts (poloniex/bittrex/htx/
//    luno/bitpanda/swissborg/nexo), exchange handles (kraken/
//    coinbase/okx/bybit/kucoin) and stablecoin/wrapped coin
//    addresses (gusd/busd/tusd/usdc/dai/wbtc/steth) survived.
{
  const leak = ('poloniexAccount bittrexAccount htxAccount '
    + 'lunoAccount bitpandaAccount swissborgAccount nexoAccount '
    + 'krakenHandle coinbaseHandle okxHandle bybitHandle '
    + 'kucoinHandle gusdAddress busdAddress tusdAddress '
    + 'usdcAddress daiAddress wbtcAddress stethAddress').split(' ');
  const obj: any = { name: 'keep', accountName: 'keep',
    walletName: 'keep', addressName: 'keep' };
  leak.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of leak) assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.accountName, 'keep');
  assert.equal(out.walletName, 'keep');
  assert.equal(out.addressName, 'keep');
}

// 3) MCP free text: secret-number labels (رقم السر/Geheimzahl)
//    leaked whole and رقم البطاقة الشخصية leaked its value past
//    a partial redaction; blog/design/file/LMS hosts (tumblr/
//    blogspot/wordpress/canva/figma/drive.google/docs.google/
//    sharepoint/icloud/slack/teams.microsoft/schoology/seesaw/
//    classdojo/edmodo/moodle/canvas.instructure) leaked
//    scheme-less.
{
  for (const t of ['رقم السر: 1234', 'Geheimzahl: 1234',
    'رقم البطاقة الشخصية: 1234'])
    assert.ok(!/1234/.test(redactLinks(t)),
      `redacted: ${t} -> ${redactLinks(t)}`);
  assert.equal(redactLinks('Geheimzahl is required'),
    'Geheimzahl is required');
  const hosts = ['tumblr.com/abdo', 'blogspot.com/abdo',
    'wordpress.com/abdo', 'canva.com/abdo', 'figma.com/abdo',
    'drive.google.com/file/abdo', 'docs.google.com/document/abdo',
    'sharepoint.com/abdo', 'icloud.com/abdo', 'slack.com/abdo',
    'teams.microsoft.com/abdo', 'schoology.com/abdo',
    'seesaw.me/abdo', 'classdojo.com/abdo', 'edmodo.com/abdo',
    'moodle.com/abdo', 'canvas.instructure.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums: weekly قيد المراجعة النهائية reset to
//    not_sent (resend risk), اتسلمت/استلموها/مستلمة likewise,
//    فيها أخطاء/رجعت بالتعديلات/zurückgewiesen/مرفوضة not_sent;
//    staff جاء متأخرا showed absence and غادر قبل الوقت
//    likewise; absence تعبان/عيان/Krankmeldung undefined;
//    scope سبع/ثماني حصص, sechs/sieben/acht Stunden undefined;
//    complaint اتقفلت الشكوى/قفلنا الشكوى/erledigt und
//    abgeschlossen counted pending; action تم تنفيذ الخطة
//    بالكامل/أنجزنا الخطة/abgeschlossen und erledigt counted
//    active; note طالبة وطالب/Schülerinnen und Schüler/
//    تلميذات وتلاميذ vanished from the student tab.
//    (half-day scope + action-plan cancelled untouched.)
{
  assert.equal(normalizeWeeklyPlanStatus('قيد المراجعة النهائية'), 'sent');
  for (const s of ['اتسلمت', 'استلموها', 'مستلمة'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'confirmed', s);
  for (const s of ['فيها أخطاء', 'رجعت بالتعديلات',
    'zurückgewiesen', 'مرفوضة'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
  assert.equal(normalizeStaffAttendanceType('جاء متأخرا'), 'late_arrival');
  assert.equal(normalizeStaffAttendanceType('غادر قبل الوقت'), 'early_leave');
  for (const s of ['تعبان', 'عيان', 'Krankmeldung'])
    assert.equal(normalizeAbsenceStatus(s), 'excused', s);
  assert.equal(normalizeAbsenceStatus('بدون عذر'), 'unexcused');
  for (const s of ['سبع حصص', 'ثماني حصص', 'sechs Stunden',
    'sieben Stunden', 'acht Stunden'])
    assert.equal(normalizeAbsenceScope(s), 'lesson_based', s);
  for (const s of ['اتقفلت الشكوى', 'قفلنا الشكوى',
    'erledigt und abgeschlossen'])
    assert.equal(isParentComplaintResolved({ status: s }), true, s);
  for (const s of ['تم تنفيذ الخطة بالكامل', 'أنجزنا الخطة',
    'abgeschlossen und erledigt'])
    assert.equal(isActionPlanActive({ status: s }), false, s);
  assert.equal(isActionPlanActive({ status: 'قيد المتابعة' }), true);
  assert.equal(normalizeSchoolNoteType('طالبة وطالب'), 'student');
  assert.equal(normalizeSchoolNoteType('Schülerinnen und Schüler'), 'student');
  assert.equal(normalizeSchoolNoteType('تلميذات وتلاميذ'), 'student');
  const ss: any = sanitizeSchoolSettings({
    weeklyPlanStatuses: [
      { id: 'w1', status: 'قيد المراجعة النهائية' },
      { id: 'w2', status: 'اتسلمت' },
      { id: 'w3', status: 'فيها أخطاء' },
    ],
    stageReports: [{ id: 'r1', status: 'قيد المراجعة النهائية' }],
    staffAttendanceRecords: [
      { id: 'a1', type: 'جاء متأخرا', absenceScope: 'سبع حصص', absenceStatus: 'تعبان' },
      { id: 'a2', type: 'غادر قبل الوقت', absenceScope: 'sechs Stunden', absenceStatus: 'Krankmeldung' },
      { id: 'a3', type: 'غياب', absenceStatus: 'بدون عذر' },
    ],
    parentComplaints: [{ id: 'c1', status: 'اتقفلت الشكوى' }],
    actionPlans: [
      { id: 'p1', status: 'تم تنفيذ الخطة بالكامل' },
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
//    strings: alarmtoene/weckruf, zahlungsdaten/حساب الدفع,
//    رسالة ولي الأمر/nachricht an eltern, besprechungen/
//    تسجيل الحصص/meetingaufzeichnung, تخزين الواجبات,
//    geraete koppeln, lehrerkonto/بيانات المعلم, سجل الحضور/
//    schulverwaltung, telefonliste/أرقام أولياء الأمور,
//    appinfo/معلومات التطبيق, fehler beheben/فحص البيانات,
//    daten loeschen/مسح كل شيء, taegliche sprueche,
//    farbschema/ألوان التطبيق, spracheinstellung/لغة التطبيق,
//    نسخة احتياطية, passwortschutz/قفل التطبيق never matched.
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const pay = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const messages = 'messages whatsapp templates parent homework attendance zapfast external app desktop رسائل قوالب واتساب أولياء أمور زاب فاست كمبيوتر';
  const grain = 'zoom grain calendar meetings recordings sync google تكامل زووم جراين تقويم تسجيلات اجتماعات';
  const cloud = 'cloud google firebase homework online domain sync sha1 سحابة واجبات أونلاين جوجل دومين';
  const sync = 'sync devices pair pin qr مزامنة أجهزة ربط رمز اقتران';
  const profile = 'profile teacher name email schedule hours currency ملف شخصي اسم معلم ساعات عمل عملة';
  const school = 'school hod periods arrival departure schedule مدرسة قسم حصص حضور انصراف جدول';
  const contacts = 'contacts google android unify klasse phone mom جهات اتصال أرقام هواتف توحيد';
  const about = 'about version build wizard developer update حول التطبيق إصدار نسخة مطور معالج';
  const repair = 'repair maintenance health cleanup duplicate إصلاح صيانة فحص سلامة تنظيف مكرر';
  const danger = 'danger erase wipe reset delete clear منطقة الخطر مسح حذف إعادة تعيين';
  const motivation = 'motivation inspiration gratitude quotes daily تحفيز امتنان عبارات تشجيع يومي';
  const theme = 'theme appearance color accent dark light amoled tinted language arabic english german ثيم لون مظهر داكن فاتح لغة عربي';
  const backup = 'backup restore export import data health cleanup reset delete نسخ احتياطي استعادة بيانات حذف تنظيف';
  const cases: Array<[string, string]> = [
    [notif, 'alarmtoene'], [notif, 'weckruf'],
    [pay, 'zahlungsdaten'], [pay, 'حساب الدفع'],
    [messages, 'رسالة ولي الأمر'], [messages, 'nachricht an eltern'],
    [grain, 'besprechungen'], [grain, 'تسجيل الحصص'],
    [grain, 'meetingaufzeichnung'], [cloud, 'تخزين الواجبات'],
    [sync, 'geraete koppeln'], [profile, 'lehrerkonto'],
    [profile, 'بيانات المعلم'], [school, 'سجل الحضور'],
    [school, 'schulverwaltung'], [contacts, 'telefonliste'],
    [contacts, 'أرقام أولياء الأمور'], [about, 'appinfo'],
    [about, 'معلومات التطبيق'], [repair, 'fehler beheben'],
    [repair, 'فحص البيانات'], [danger, 'daten loeschen'],
    [danger, 'مسح كل شيء'], [motivation, 'taegliche sprueche'],
    [theme, 'farbschema'], [theme, 'ألوان التطبيق'],
    [theme, 'spracheinstellung'], [theme, 'لغة التطبيق'],
    [backup, 'نسخة احتياطية'], [danger, 'passwortschutz'],
    [danger, 'قفل التطبيق'],
  ];
  for (const [kw, q] of cases)
    assert.ok(matchesSettingsSearch(item(kw) as any, q), `${q} -> ${kw}`);
}

// 6) CSV/ICS: a grapheme cluster over the 75-octet budget
//    (base + long combining stack, long ZWJ chain) folded to a
//    physical line over the RFC 5545 limit; delimiter spellings
//    (‖ ＼ ⧵ ⁄ ∕ ／ ⧸ ・ ･) split the row unquoted into a fresh
//    formula cell; Arabic signs U+0606–U+060F/U+061E hid the
//    formula prefix the same way U+0600–U+0605 did.
{
  for (const line of [
    'SUMMARY:' + 'a' + '\u0301'.repeat(60),
    'SUMMARY:' + Array(20).fill('👨').join('\u200d'),
  ]) {
    const folded = foldIcsLine(line);
    for (const phys of folded.split('\r\n'))
      assert.ok(new TextEncoder().encode(phys).length <= 75,
        `folded line ${new TextEncoder().encode(phys).length} octets`);
    assert.equal(folded.replace(/\r\n /g, ''), line);
  }
  for (const d of ['‖', '＼', '⧵', '⁄', '∕', '／', '⧸', '・', '･'])
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`, d);
  for (let cp = 0x0606; cp <= 0x060F; cp++) {
    const c = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`${c}=cmd`), `'${c}=cmd`, cp.toString(16));
  }
  assert.equal(escapeCsvCell('؞=cmd'), "'؞=cmd");
  assert.equal(escapeCsvCell('plain'), 'plain');
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: ℂ/ℍ/№/K typed in the other case
//    (c/h/no/k), Ω typed ohm, ℃ typed C, ⅋ typed &, ⅍ typed
//    a/s and ℘ typed p read as wrong password.
{
  const pairs: Array<[string, string]> = [
    ['passℂ123', 'passc123'],
    ['passℍ123', 'passh123'], ['pass№123', 'passno123'],
    ['passK123', 'passk123'],
    ['passΩ123', 'passohm123'], ['pass℃123', 'passC123'],
    ['pass⅋123', 'pass&123'], ['pass⅍123', 'passa/s123'],
    ['pass℘123', 'passp123'],
  ];
  for (const [set, typed] of pairs) {
    const enc = await encryptBackupData({ a: 1 }, set);
    assert.deepEqual(await decryptBackupData(enc, typed), { a: 1 }, set);
  }
}

// 8) Structural backup defects: an invalid calendar date
//    (2026-02-31, Feb 31 2026, 2026/02/31) rolled over to a
//    real March stamp instead of the fallback, DMY overflow
//    time (10:99, 10:00:60) normalized to a wrong time, and
//    epoch microseconds/nanoseconds fell back to "now" (a stale
//    copy won merges); a payload JSON.stringify cannot
//    serialize (undefined/function) reported exportable with an
//    undefined jsonString; a data: avatar with tab/newline
//    inside the scheme (browsers strip them from URLs) escaped
//    the inline-avatar cap entirely.
{
  const fb = 12345;
  for (const v of ['2026-02-31', 'Feb 31, 2026', '31 Feb 2026',
    '2026/02/31', '21/12/2026 10:99', '21/12/2026 10:00:60'])
    assert.equal(parseUpdatedAt(v, fb), fb, v);
  // Date-only = local midnight, same as 21/12/2026 (R51);
  // UTC midnight made spelling decide merge winners by 2h.
  assert.equal(parseUpdatedAt('2026-12-21', fb),
    new Date(2026, 11, 21).getTime());
  assert.equal(parseUpdatedAt('2026-12-21', fb),
    parseUpdatedAt('21/12/2026', fb));
  assert.equal(parseUpdatedAt(1735689600000000, fb), 1735689600000);
  assert.equal(parseUpdatedAt('1735689600000000', fb), 1735689600000);
  assert.equal(parseUpdatedAt(1735689600000000000, fb), 1735689600000);
  assert.equal(serializeBackupPayload(undefined).jsonString, '');
  assert.equal(checkBackupPayloadSize(undefined).exportable, false);
  assert.equal(checkBackupPayloadSize(() => 1).exportable, false);
  assert.equal(checkBackupPayloadSize({ a: 1 }).exportable, true);
  const capped = capInlineAvatars([
    { avatarUrl: 'da\tta:image/png;base64,' + 'x'.repeat(100) },
    { avatarUrl: 'da\nta:image/png;base64,' + 'y'.repeat(100) },
  ], 10);
  assert.deepEqual(capped.map((s: any) => s.avatarUrl),
    [undefined, undefined]);
}

console.log('review23Round42SettingsMcp20261221: all checks passed');
