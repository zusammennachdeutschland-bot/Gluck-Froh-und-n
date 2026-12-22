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
import { escapeCsvCell, escapeIcsText } from '../utils/exportUtils';
import {
  normalizeWeeklyPlanStatus, normalizeStaffAttendanceType,
  normalizeAbsenceStatus, normalizeAbsenceScope,
  normalizeSchoolNoteType,
  isHodRecordDeleted, isActionPlanActive, isParentComplaintResolved,
} from '../utils/hodRecordUtils';

/** Review23 ROUND43 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round43SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: dumpster/garbage/bin spellings (sent
//    to the dumpster/put in the garbage/thrown in the bin/
//    tossed in the trash/في الزبالة/اترمى في الزباله/رميتها/
//    رميناه/in den Abfall geworfen/in die Tonne geworfen/
//    weggeworfen und entsorgt); vault/storage archive spellings
//    (stored in the vault/put in the vault/archived away in
//    storage/حفظناه في الأرشيف/اتحفظ بالأرشيف/محفوظ في الخزنة/
//    in der Ablage/abgelegt im Archiv); dumpster/garbage and
//    vault/boxed flags and stamps; doubled boolish (🟢🟢/✅✅/
//    ✔✔/👌👌/☑☑) and تمام جدا/ايوه صح/ja klar/yes yes
//    restored live/active.
{
  for (const s of ['sent to the dumpster', 'put in the garbage',
    'thrown in the bin', 'tossed in the trash', 'في الزبالة',
    'اترمى في الزباله', 'رميتها', 'رميناه',
    'in den Abfall geworfen', 'in die Tonne geworfen',
    'weggeworfen und entsorgt'])
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
  for (const s of ['stored in the vault', 'put in the vault',
    'archived away in storage', 'حفظناه في الأرشيف',
    'اتحفظ بالأرشيف', 'محفوظ في الخزنة', 'in der Ablage',
    'abgelegt im Archiv'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const f of ['isInDumpster', 'inDumpster', 'sentToGarbage',
    'putInGarbage', 'thrownInTrash'])
    assert.equal(normalizeArchivedState({ [f]: true }).deleted, true, f);
  for (const f of ['isVaulted', 'vaulted', 'storedInVault',
    'isStoredInVault', 'boxed', 'isBoxed'])
    assert.equal(normalizeArchivedState({ [f]: true }).archived, true, f);
  for (const f of ['sentToBinAt', 'putInBinAt', 'inGarbageAt'])
    assert.equal(normalizeArchivedState({ [f]: '2026-12-01' }).deleted, true, f);
  for (const f of ['inVaultAt', 'boxedAt', 'storedInVaultAt'])
    assert.equal(normalizeArchivedState({ [f]: '2026-12-01' }).archived, true, f);
  for (const v of ['🟢🟢', '✅✅', '✔✔', '👌👌', '☑☑',
    'تمام جدا', 'ايوه صح', 'ja klar', 'yes yes'])
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
  assert.equal(normalizeArchivedState({ deleted: 'لا' }).deleted, false);
  assert.equal(normalizeArchivedState({ isInDumpster: false }).deleted, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'sent to the dumpster' },
      { id: 's2', name: 'B', status: 'رميتها' },
      { id: 's3', name: 'C', status: 'stored in the vault' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(isHodRecordDeleted({ status: 'sent to the dumpster' }), true);
  assert.equal(isHodRecordDeleted({ status: 'رميتها' }), true);
  assert.equal(isHodRecordDeleted({ isInDumpster: true }), true);
  assert.equal(isHodRecordDeleted({ sentToBinAt: '2026-12-01' }), true);
  assert.equal(isHodRecordDeleted({ deleted: '🟢🟢' }), true);
  assert.equal(isHodRecordDeleted({ isInDumpster: false }), false);
}

// 2) MCP keys: more exchange accounts (tapbit/zoomex), neobank
//    accounts (relai/strike) and wallet-pay handles (applePay/
//    googlePay/samsungPay — the *PayId forms were known)
//    survived.
{
  const leak = ('tapbitAccount zoomexAccount relaiAccount '
    + 'strikeAccount applePayHandle googlePayHandle '
    + 'samsungPayHandle').split(' ');
  const obj: any = { name: 'keep', accountName: 'keep',
    walletName: 'keep', addressName: 'keep' };
  leak.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of leak) assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.accountName, 'keep');
  assert.equal(out.walletName, 'keep');
  assert.equal(out.addressName, 'keep');
}

// 3) MCP free text: secret-code labels (Geheimcode/PIN-Code/
//    Sicherheitsfrage/رقم الفيزا) leaked whole; work/file/
//    design/LMS hosts (asana/monday/clickup/wetransfer/
//    mega.nz/mediafire/miro/lucid.app/prezi/genially/quizlet/
//    duolingo) leaked scheme-less.
{
  for (const t of ['Geheimcode: 1234', 'PIN-Code: 1234',
    'Sicherheitsfrage: Fluffy', 'رقم الفيزا: 1234'])
    assert.ok(!/(1234|Fluffy)/.test(redactLinks(t)),
      `redacted: ${t} -> ${redactLinks(t)}`);
  assert.equal(redactLinks('Geheimcode is required'),
    'Geheimcode is required');
  const hosts = ['asana.com/abdo', 'monday.com/abdo',
    'clickup.com/abdo', 'wetransfer.com/abdo', 'mega.nz/abdo',
    'mediafire.com/abdo', 'miro.com/abdo', 'lucid.app/abdo',
    'prezi.com/abdo', 'genially.com/abdo', 'quizlet.com/abdo',
    'duolingo.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums: weekly قيد المراجعة الأخيرة/بانتظار
//    المراجعة النهائية/zur Endprüfung geschickt/in der
//    Endprüfung/أرسلتها للاعتماد reset to not_sent (resend
//    risk), استلموها تمام/تم الاستلام تماما/مستلم تماما/
//    Empfang bestätigt ok/alles angekommen likewise, رجعت
//    للتصحيح/zur Korrektur zurück/beanstandet/مرفوضة نهائيا
//    not_sent; staff جاء بعد بداية الحصة/وصل بعد ما بدأت
//    الحصة/kam verspätet zur Stunde/حضر بعد بداية الدوام
//    showed absence and غادر قبل نهاية الحصة/مشي قبل ما تخلص
//    الحصة/ging vor Stundenende/انصرف قبل الوقت likewise;
//    absence مريض/مرضية/إجازة مرض/عنده ظرف/
//    Familienangelegenheit undefined; scope تسع/عشر حصص,
//    neun/zehn Stunden undefined; complaint اتقفلت نهائيا/
//    قفلنا الشكوى نهائيا/endgültig geschlossen/abgeschlossen
//    und erledigt counted pending; action أنجزت الخطة/تم
//    إنجاز الخطة/Plan abgeschlossen/vollständig umgesetzt/
//    نفذنا الخطة counted active; note طالبات وطلاب/
//    Schülerinnen und Schülern/الأولاد والبنات vanished from
//    the student tab. (half-day scope + action-plan cancelled
//    untouched.)
{
  for (const s of ['قيد المراجعة الأخيرة', 'بانتظار المراجعة النهائية',
    'zur Endprüfung geschickt', 'in der Endprüfung',
    'أرسلتها للاعتماد'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'sent', s);
  for (const s of ['استلموها تمام', 'تم الاستلام تماما',
    'مستلم تماما', 'Empfang bestätigt ok', 'alles angekommen'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'confirmed', s);
  for (const s of ['رجعت للتصحيح', 'zur Korrektur zurück',
    'beanstandet', 'مرفوضة نهائيا'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
  for (const s of ['جاء بعد بداية الحصة', 'وصل بعد ما بدأت الحصة',
    'kam verspätet zur Stunde', 'حضر بعد بداية الدوام'])
    assert.equal(normalizeStaffAttendanceType(s), 'late_arrival', s);
  for (const s of ['غادر قبل نهاية الحصة', 'مشي قبل ما تخلص الحصة',
    'ging vor Stundenende', 'انصرف قبل الوقت'])
    assert.equal(normalizeStaffAttendanceType(s), 'early_leave', s);
  for (const s of ['مريض', 'مرضية', 'إجازة مرض', 'عنده ظرف',
    'Familienangelegenheit'])
    assert.equal(normalizeAbsenceStatus(s), 'excused', s);
  assert.equal(normalizeAbsenceStatus('بدون عذر'), 'unexcused');
  for (const s of ['تسع حصص', 'عشر حصص', 'neun Stunden',
    'zehn Stunden'])
    assert.equal(normalizeAbsenceScope(s), 'lesson_based', s);
  for (const s of ['اتقفلت نهائيا', 'قفلنا الشكوى نهائيا',
    'endgültig geschlossen', 'abgeschlossen und erledigt'])
    assert.equal(isParentComplaintResolved({ status: s }), true, s);
  for (const s of ['أنجزت الخطة', 'تم إنجاز الخطة',
    'Plan abgeschlossen', 'vollständig umgesetzt', 'نفذنا الخطة'])
    assert.equal(isActionPlanActive({ status: s }), false, s);
  assert.equal(isActionPlanActive({ status: 'قيد المتابعة' }), true);
  assert.equal(normalizeSchoolNoteType('طالبات وطلاب'), 'student');
  assert.equal(normalizeSchoolNoteType('Schülerinnen und Schülern'), 'student');
  assert.equal(normalizeSchoolNoteType('الأولاد والبنات'), 'student');
  const ss: any = sanitizeSchoolSettings({
    weeklyPlanStatuses: [
      { id: 'w1', status: 'قيد المراجعة الأخيرة' },
      { id: 'w2', status: 'استلموها تمام' },
      { id: 'w3', status: 'رجعت للتصحيح' },
    ],
    stageReports: [{ id: 'r1', status: 'قيد المراجعة الأخيرة' }],
    staffAttendanceRecords: [
      { id: 'a1', type: 'جاء بعد بداية الحصة', absenceScope: 'تسع حصص', absenceStatus: 'عنده ظرف' },
      { id: 'a2', type: 'غادر قبل نهاية الحصة', absenceScope: 'neun Stunden', absenceStatus: 'Familienangelegenheit' },
      { id: 'a3', type: 'غياب', absenceStatus: 'بدون عذر' },
    ],
    parentComplaints: [{ id: 'c1', status: 'اتقفلت نهائيا' }],
    actionPlans: [
      { id: 'p1', status: 'أنجزت الخطة' },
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
//    strings: weckzeit/وقت المنبه, zahlungsmethode/وسيلة
//    الدفع, elternbrief/خطاب ولي الأمر, homeworkspeicher,
//    geraetekopplung/ربط جهاز, lehrerdaten,
//    elterntelefonnummern, appversioninfo/إصدار البرنامج,
//    datenpruefung/سلامة البيانات, datenvernichtung/حذف
//    نهائي, morgensprueche/عبارات صباحية, مظهر التطبيق,
//    app-sprache, حفظ نسخة, app-sperre/حماية بكلمة سر
//    never matched.
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const pay = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const messages = 'messages whatsapp templates parent homework attendance zapfast external app desktop رسائل قوالب واتساب أولياء أمور زاب فاست كمبيوتر';
  const cloud = 'cloud google firebase homework online domain sync sha1 سحابة واجبات أونلاين جوجل دومين';
  const sync = 'sync devices pair pin qr مزامنة أجهزة ربط رمز اقتران';
  const profile = 'profile teacher name email schedule hours currency ملف شخصي اسم معلم ساعات عمل عملة';
  const contacts = 'contacts google android unify klasse phone mom جهات اتصال أرقام هواتف توحيد';
  const about = 'about version build wizard developer update حول التطبيق إصدار نسخة مطور معالج';
  const repair = 'repair maintenance health cleanup duplicate إصلاح صيانة فحص سلامة تنظيف مكرر';
  const danger = 'danger erase wipe reset delete clear منطقة الخطر مسح حذف إعادة تعيين';
  const motivation = 'motivation inspiration gratitude quotes daily تحفيز امتنان عبارات تشجيع يومي';
  const theme = 'theme appearance color accent dark light amoled tinted language arabic english german ثيم لون مظهر داكن فاتح لغة عربي';
  const backup = 'backup restore export import data health cleanup reset delete نسخ احتياطي استعادة بيانات حذف تنظيف';
  const cases: Array<[string, string]> = [
    [notif, 'weckzeit'], [notif, 'وقت المنبه'],
    [pay, 'zahlungsmethode'], [pay, 'وسيلة الدفع'],
    [messages, 'elternbrief'], [messages, 'خطاب ولي الأمر'],
    [cloud, 'homeworkspeicher'], [sync, 'geraetekopplung'],
    [sync, 'ربط جهاز'], [profile, 'lehrerdaten'],
    [contacts, 'elterntelefonnummern'],
    [about, 'appversioninfo'], [about, 'إصدار البرنامج'],
    [repair, 'datenpruefung'], [repair, 'سلامة البيانات'],
    [danger, 'datenvernichtung'], [danger, 'حذف نهائي'],
    [motivation, 'morgensprueche'], [motivation, 'عبارات صباحية'],
    [theme, 'مظهر التطبيق'], [theme, 'app-sprache'],
    [backup, 'حفظ نسخة'], [danger, 'app-sperre'],
    [danger, 'حماية بكلمة سر'],
  ];
  for (const [kw, q] of cases)
    assert.ok(matchesSettingsSearch(item(kw) as any, q), `${q} -> ${kw}`);
}

// 6) CSV: delimiter spellings (❘ ❙ ❚ ⦀ ⸾ ⹀ ꞉ and the
//    small-form punctuation block U+FE33–FE4F spellings
//    ﹳ–ﹿ) split the row unquoted into a fresh formula cell;
//    Arabic signs U+0610–U+061A hid the formula prefix the
//    same way U+0600–U+060F/U+061E did.
{
  for (const d of ['❘', '❙', '❚', '⦀', '⸾', '⹀', '꞉'])
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`, d);
  for (let cp = 0xFE33; cp <= 0xFE4F; cp++) {
    const c = String.fromCodePoint(cp);
    const out = escapeCsvCell(`x${c}=cmd`);
    assert.ok(out.startsWith('"') || out.startsWith("'"),
      `${cp.toString(16)} quoted/guarded: ${out}`);
  }
  for (let cp = 0x0610; cp <= 0x061A; cp++) {
    const c = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`${c}=cmd`), `'${c}=cmd`, cp.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: letterlike symbols typed in the other
//    case (ℂ typed C, ℍ typed H, № typed No/NO, K typed K,
//    ℃ typed c, Ω typed OHM, ℧ typed MHO, ℄/⅂ typed l, ℈
//    typed SC, ℔ typed LB, ℥ typed OZ, ℞ typed rx, ℺ typed
//    q, ⅀ typed SUM, ⅁ typed g, ⅄ typed y, ℮ typed E, ℟
//    typed r, ℣ typed v, ℩ typed I, Ⅎ/℉ typed f, ℅ typed CO,
//    ℆ typed CU, ℀ typed AC, ℁ typed AS) read as wrong
//    password.
{
  const pairs: Array<[string, string]> = [
    ['passℂ123', 'passC123'], ['passℍ123', 'passH123'],
    ['pass№123', 'passNo123'], ['pass№123', 'passNO123'],
    ['passK123', 'passK123'], ['pass℃123', 'passc123'],
    ['passΩ123', 'passOHM123'], ['pass℧123', 'passMHO123'],
    ['pass℄123', 'passl123'], ['pass⅂123', 'passl123'],
    ['pass℈123', 'passSC123'], ['pass℔123', 'passLB123'],
    ['pass℥123', 'passOZ123'], ['pass℞123', 'passrx123'],
    ['pass℺123', 'passq123'], ['pass⅀123', 'passSUM123'],
    ['pass⅁123', 'passg123'], ['pass⅄123', 'passy123'],
    ['pass℮123', 'passE123'], ['pass℟123', 'passr123'],
    ['pass℣123', 'passv123'], ['pass℩123', 'passI123'],
    ['passℲ123', 'passf123'], ['pass℉123', 'passf123'],
    ['pass℅123', 'passCO123'], ['pass℆123', 'passCU123'],
    ['pass℀123', 'passAC123'], ['pass℁123', 'passAS123'],
  ];
  for (const [set, typed] of pairs) {
    const enc = await encryptBackupData({ a: 1 }, set);
    assert.deepEqual(await decryptBackupData(enc, typed), { a: 1 }, set);
  }
}

// 8) Structural backup defects: a month-name date with an
//    overflow time (21 Dec 2026 10:99) rolled over to a real
//    midnight stamp instead of the fallback; a payload with a
//    BigInt or a circular reference threw out of
//    serialize/check instead of reporting unexportable; a
//    data: avatar behind a leading C0 control (URL parsers
//    strip leading C0/space) escaped the inline-avatar cap.
{
  const fb = 12345;
  for (const v of ['21 Dec 2026 10:99', '21 Dec 2026 25:00',
    'Dec 21, 2026 10:99'])
    assert.equal(parseUpdatedAt(v, fb), fb, v);
  assert.equal(parseUpdatedAt('21 Dec 2026', fb),
    Date.parse('21 Dec 2026'));
  const circular: any = { a: 1 }; circular.self = circular;
  for (const p of [{ a: 10n }, circular]) {
    assert.equal(serializeBackupPayload(p as any).jsonString, '');
    assert.equal(checkBackupPayloadSize(p as any).exportable, false);
  }
  assert.equal(checkBackupPayloadSize({ a: 1 }).exportable, true);
  const capped = capInlineAvatars([
    { avatarUrl: '\u0001data:image/png;base64,' + 'x'.repeat(100) },
    { avatarUrl: '\u001f data:image/png;base64,' + 'y'.repeat(100) },
  ], 10);
  assert.deepEqual(capped.map((s: any) => s.avatarUrl),
    [undefined, undefined]);
}

console.log('review23Round43SettingsMcp20261221: all checks passed');
