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

/** Review23 ROUND47 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round47SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: binned/trashed/dumped-it spellings
//    (binned it/put it in the bin/trashed it/dumped it/ditched
//    it/chucked it/tossed it out/kicked it out/purged from the
//    system/in den Papierkorb geworfen/ausradiert/حطيته في
//    الزبالة/اتشال نهائيا/sent to the trash/put in the trash/
//    ceased to exist/erased from history/wiped off the map);
//    on-ice/parked/lager spellings (on ice/shelved for now/
//    parked/long-term storage/locked in the vault/اتحط على
//    الرف/محفوظ بعيد/اتخزن بعيد/ins Lager/im Lager/weggelegt/
//    beiseitegelegt/put in the attic/stored in the attic/put
//    out of sight); parked/on-ice flags, nuked/on-ice/parked
//    stamps; sure thing/you bet/by all means/na klar/uh huh/
//    mm hmm/positive boolish restored live/active.
{
  for (const s of ['binned it', 'put it in the bin',
    'trashed it', 'dumped it', 'ditched it', 'chucked it',
    'tossed it out', 'kicked it out', 'purged from the system',
    'in den Papierkorb geworfen', 'ausradiert',
    'حطيته في الزبالة', 'اتشال نهائيا', 'sent to the trash',
    'put in the trash', 'ceased to exist',
    'erased from history', 'wiped off the map'])
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
  for (const s of ['on ice', 'shelved for now', 'parked',
    'long-term storage', 'locked in the vault',
    'اتحط على الرف', 'محفوظ بعيد', 'اتخزن بعيد', 'ins Lager',
    'im Lager', 'weggelegt', 'beiseitegelegt',
    'put in the attic', 'stored in the attic',
    'put out of sight'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const f of ['isParked', 'parked', 'isOnIce', 'onIce'])
    assert.equal(normalizeArchivedState({ [f]: true }).archived, true, f);
  assert.equal(normalizeArchivedState({ nukedAt: '2026-12-01' }).deleted, true);
  for (const f of ['onIceAt', 'parkedAt'])
    assert.equal(normalizeArchivedState({ [f]: '2026-12-01' }).archived, true, f);
  for (const v of ['sure thing', 'you bet', 'by all means',
    'na klar', 'uh huh', 'mm hmm', 'positive'])
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
  assert.equal(normalizeArchivedState({ deleted: 'لا لا' }).deleted, false);
  assert.equal(normalizeArchivedState({ isParked: false }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'binned it' },
      { id: 's2', name: 'B', status: 'حطيته في الزبالة' },
      { id: 's3', name: 'C', status: 'parked' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(isHodRecordDeleted({ status: 'binned it' }), true);
  assert.equal(isHodRecordDeleted({ status: 'حطيته في الزبالة' }), true);
  assert.equal(isHodRecordDeleted({ nukedAt: '2026-12-01' }), true);
  assert.equal(isHodRecordDeleted({ deleted: 'sure thing' }), true);
}

// 2) MCP keys: broker/bank accounts (dave/albert/moneyLion/
//    brigit/earnin/cleo/greenlight/copper/fidelity/schwab/
//    vanguard/robinhood/webull/acorns/stash/betterment/
//    wealthfront/tastytrade/interactiveBrokers/degiro/flatex/
//    consors/comdirect/dkb/postbank/sparkasse/volksbank/
//    commerzbank/deutscheBank/hsbc/barclays/lloyds/natwest/
//    santander/bbva/bnp/ubs/raiffeisen/cib/nbe/banqueMisr/
//    qnb/alexBank) survived.
{
  const leak = ['daveAccount', 'albertAccount',
    'moneyLionAccount', 'brigitAccount', 'earninAccount',
    'cleoAccount', 'greenlightAccount', 'copperAccount',
    'fidelityAccount', 'schwabAccount', 'vanguardAccount',
    'robinhoodAccount', 'webullAccount', 'acornsAccount',
    'stashAccount', 'bettermentAccount', 'wealthfrontAccount',
    'tastytradeAccount', 'interactiveBrokersAccount',
    'degiroAccount', 'flatexAccount', 'consorsAccount',
    'comdirectAccount', 'dkbAccount', 'postbankAccount',
    'sparkasseAccount', 'volksbankAccount',
    'commerzbankAccount', 'deutscheBankAccount', 'hsbcAccount',
    'barclaysAccount', 'lloydsAccount', 'natwestAccount',
    'santanderAccount', 'bbvaAccount', 'bnpAccount',
    'ubsAccount', 'raiffeisenAccount', 'cibAccount',
    'nbeAccount', 'banqueMisrAccount', 'qnbAccount',
    'alexBankAccount'];
  const obj: any = { name: 'keep', accountName: 'keep',
    bankName: 'keep' };
  leak.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of leak) assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.accountName, 'keep');
  assert.equal(out.bankName, 'keep');
}

// 3) MCP free text: code labels (Verifizierungscode/Prüfcode/
//    Freischaltpin/Confirmation/2FA/MFA/TOTP code and كود
//    التحقق من الهوية, whose value after الهوية leaked whole);
//    classroom/form hosts (flip/classkick/gimkit/blooket/
//    wizer.me/goformative/peardeck/polleverywhere/menti/
//    slido/jotform/surveymonkey/when2meet/framapad/etherpad/
//    hackmd/gitbook.com/readthedocs.org/dev.to/hashnode.dev)
//    leaked scheme-less.
{
  for (const t of ['Verifizierungscode: 1234',
    'Prüfcode: 1234', 'Freischaltpin: 1234',
    'Confirmation code: 1234', '2FA code: 1234',
    'MFA code: 1234', 'TOTP code: 1234',
    'كود التحقق من الهوية: 1234'])
    assert.ok(!/1234/.test(redactLinks(t)),
      `redacted: ${t} -> ${redactLinks(t)}`);
  assert.equal(redactLinks('Confirmation code is required'),
    'Confirmation code is required');
  const hosts = ['flip.com/abdo', 'classkick.com/abdo',
    'gimkit.com/abdo', 'blooket.com/abdo', 'wizer.me/abdo',
    'goformative.com/abdo', 'peardeck.com/abdo',
    'polleverywhere.com/abdo', 'menti.com/abdo',
    'slido.com/abdo', 'jotform.com/abdo',
    'surveymonkey.com/abdo', 'when2meet.com/abdo',
    'framapad.org/abdo', 'etherpad.org/abdo',
    'hackmd.io/abdo', 'gitbook.com/abdo',
    'readthedocs.org/abdo', 'dev.to/abdo',
    'hashnode.dev/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums: weekly في انتظار المراجعة/بانتظار
//    الرد/wartet auf Antwort/Rückmeldung ausstehend/عند
//    الإدارة/وصلت للمشرف/awaiting review reset to not_sent
//    (resend risk), تم قبولها/مقبولة/angenommen/accepted/
//    signed off/تم التوقيع عليها likewise, رجعت للتعديل/
//    needs changes/returned for revision not_sent; staff دخل
//    متأخر/جاء بعد الطابور/وصل بعد الجرس/kam nach dem
//    Klingeln showed absence and طلع بدري/خرج بدري/vor
//    Schulschluss gegangen likewise; absence عنده جنازة/
//    Beerdigung/ظرف طارئ/Notfall/في المستشفى/Krankenhaus
//    undefined; scope ثماني عشرة/تسع عشرة/عشرون حصة,
//    achtzehn/neunzehn/zwanzig Stunden, 17/18/20 حصة
//    undefined; complaint تم حلها وغلقها/resolved and closed/
//    تم إنهاؤها counted pending; action اكتملت الأهداف/goals
//    achieved/أنجزت بنجاح/completed successfully counted
//    active; note طلاب المدرسة/Jungen der Schule vanished
//    from the student tab. (half-day + cancelled untouched.)
{
  for (const s of ['في انتظار المراجعة', 'بانتظار الرد',
    'منتظرة الرد', 'في انتظار الرد', 'wartet auf Antwort',
    'wartet auf Rückmeldung', 'Rückmeldung ausstehend',
    'Antwort ausstehend', 'عند الإدارة', 'وصلت للمشرف',
    'سلمتها للمشرف', 'awaiting review', 'awaiting feedback',
    'pending review'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'sent', s);
  for (const s of ['تم قبولها', 'مقبولة', 'قبلها المشرف',
    'angenommen', 'approved by supervisor', 'accepted',
    'signed off', 'تم التوقيع عليها', 'وقعها المشرف'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'confirmed', s);
  for (const s of ['رجعت للتعديل', 'needs changes',
    'changes requested', 'returned for revision',
    'zur Überarbeitung zurück'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
  for (const s of ['دخل متأخر', 'جاء بعد الطابور',
    'وصل بعد الجرس', 'حضر بعد الجرس', 'kam nach dem Klingeln',
    'nach Schulbeginn gekommen', 'وصلت بعد بداية اليوم',
    'دخلت متأخرة'])
    assert.equal(normalizeStaffAttendanceType(s), 'late_arrival', s);
  for (const s of ['طلع بدري', 'خرج بدري', 'مشي بدري النهاردة',
    'ging vorzeitig nach Hause', 'vor Schulschluss gegangen',
    'انصرف قبل الجرس', 'غادر قبل الجرس'])
    assert.equal(normalizeStaffAttendanceType(s), 'early_leave', s);
  for (const s of ['عنده جنازة', 'Beerdigung', 'عنده ظرف قهري',
    'ظرف طارئ', 'حالة طارئة', 'Notfall', 'في المستشفى',
    'محجوز في المستشفى', 'Krankenhaus'])
    assert.equal(normalizeAbsenceStatus(s), 'excused', s);
  assert.equal(normalizeAbsenceStatus('بدون عذر'), 'unexcused');
  for (const s of ['ثماني عشرة حصة', 'تسع عشرة حصة',
    'عشرون حصة', 'achtzehn Stunden', 'neunzehn Stunden',
    'zwanzig Stunden', '17 حصة', '18 حصة', '20 حصة'])
    assert.equal(normalizeAbsenceScope(s), 'lesson_based', s);
  for (const s of ['تم حلها وغلقها', 'أغلقت بعد الحل',
    'resolved and closed', 'closed after resolution',
    'تم إنهاؤها', 'انتهت وتم إغلاقها'])
    assert.equal(isParentComplaintResolved({ status: s }), true, s);
  for (const s of ['اكتملت الأهداف', 'تحققت الأهداف',
    'goals achieved', 'objectives met', 'تم تحقيق الهدف',
    'أنجزت بنجاح', 'completed successfully',
    'finished successfully'])
    assert.equal(isActionPlanActive({ status: s }), false, s);
  assert.equal(isActionPlanActive({ status: 'قيد المتابعة' }), true);
  assert.equal(normalizeSchoolNoteType('طلاب المدرسة'), 'student');
  assert.equal(normalizeSchoolNoteType('Jungen der Schule'), 'student');
  const ss: any = sanitizeSchoolSettings({
    weeklyPlanStatuses: [
      { id: 'w1', status: 'في انتظار المراجعة' },
      { id: 'w2', status: 'تم قبولها' },
      { id: 'w3', status: 'رجعت للتعديل' },
    ],
    stageReports: [{ id: 'r1', status: 'عند الإدارة' }],
    staffAttendanceRecords: [
      { id: 'a1', type: 'دخل متأخر', absenceScope: 'ثماني عشرة حصة', absenceStatus: 'في المستشفى' },
      { id: 'a2', type: 'طلع بدري', absenceScope: 'achtzehn Stunden', absenceStatus: 'Beerdigung' },
      { id: 'a3', type: 'غياب', absenceStatus: 'بدون عذر' },
    ],
    parentComplaints: [{ id: 'c1', status: 'تم حلها وغلقها' }],
    actionPlans: [
      { id: 'p1', status: 'completed successfully' },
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
//    strings: بيانات الحساب البنكي/رقم الحساب, رسائل جاهزة
//    للأهالي, hausaufgaben hochladen/واجبات على الإنترنت,
//    geräte verbinden/ربط الهاتف بالكمبيوتر, جهات اتصال
//    الأهالي never matched.
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const pay = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const messages = 'messages whatsapp templates parent homework attendance zapfast external app desktop رسائل قوالب واتساب أولياء أمور زاب فاست كمبيوتر';
  const cloud = 'cloud google firebase homework online domain sync sha1 سحابة واجبات أونلاين جوجل دومين';
  const sync = 'sync devices pair pin qr مزامنة أجهزة ربط رمز اقتران';
  const contacts = 'contacts google android unify klasse phone mom جهات اتصال أرقام هواتف توحيد';
  const cases: Array<[string, string]> = [
    [pay, 'بيانات الحساب البنكي'], [pay, 'رقم الحساب'],
    [messages, 'رسائل جاهزة للأهالي'],
    [cloud, 'hausaufgaben hochladen'],
    [cloud, 'واجبات على الإنترنت'],
    [sync, 'geräte verbinden'], [sync, 'ربط الهاتف بالكمبيوتر'],
    [contacts, 'جهات اتصال الأهالي'],
  ];
  for (const [kw, q] of cases)
    assert.ok(matchesSettingsSearch(item(kw) as any, q), `${q} -> ${kw}`);
}

// 6) CSV: general-punctuation delimiter spellings (⁒ ⁓ ⁔ ⁕
//    ⁖ ⁗ ⁘ ⁙ ⁛ ⁜) split the row unquoted into a fresh
//    formula cell, and hid a leading formula starter.
{
  for (const d of ['⁒', '⁓', '⁔', '⁕', '⁖', '⁗', '⁘', '⁙',
    '⁛', '⁜']) {
    assert.equal(escapeCsvCell(`x${d}=cmd`), `"x${d}=cmd"`, d);
    assert.equal(escapeCsvCell(`${d}=cmd`), `'${d}=cmd`, d);
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: parenthesized letters typed plain
//    (🄐–🄩 typed A–Z, ⒜–⒵ typed a–z) read as wrong
//    password — NFKC folds them to (A)/(a), never the bare
//    letter.
{
  const cap = [...'🄐🄑🄒🄓🄔🄕🄖🄗🄘🄙🄚🄛🄜🄝🄞🄟🄠🄡🄢🄣🄤🄥🄦🄧🄨🄩'];
  for (let i = 0; i < cap.length; i++) {
    const letter = String.fromCharCode(65 + i);
    const enc = await encryptBackupData({ a: 1 }, `pass${cap[i]}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${letter}23`),
      { a: 1 }, cap[i]);
  }
  const small = [...'⒜⒝⒞⒟⒠⒡⒢⒣⒤⒥⒦⒧⒨⒩⒪⒫⒬⒭⒮⒯⒰⒱⒲⒳⒴⒵'];
  for (let i = 0; i < small.length; i++) {
    const letter = String.fromCharCode(97 + i);
    const enc = await encryptBackupData({ a: 1 }, `pass${small[i]}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${letter}23`),
      { a: 1 }, small[i]);
  }
}

// 8) Structural backup defects: an Arabic comma after the
//    month/year, an ordinal day (21st December 2025 /
//    December 21st, 2025), an apostrophe 2-digit year
//    (21. Dezember ’25), a dotted time (10.00 Uhr) or an
//    English month with am/pm (21 December 2025 10pm) fell
//    back to "now" (stale copy wins merges); impossible
//    dates/times must still fall back.
{
  const fb = 12345;
  const exp = new Date(2025, 11, 21, 10, 0).getTime();
  assert.equal(parseUpdatedAt('21 ديسمبر 2025، الساعة 10', fb), exp);
  assert.equal(parseUpdatedAt('21 ديسمبر، 2025', fb),
    new Date(2025, 11, 21).getTime());
  assert.equal(parseUpdatedAt('21st December 2025', fb),
    new Date(2025, 11, 21).getTime());
  assert.equal(parseUpdatedAt('December 21st, 2025', fb),
    new Date(2025, 11, 21).getTime());
  assert.equal(parseUpdatedAt('21. Dezember ’25', fb),
    new Date(2025, 11, 21).getTime());
  assert.equal(parseUpdatedAt("21. Dezember '25", fb),
    new Date(2025, 11, 21).getTime());
  assert.equal(parseUpdatedAt('21. Dezember 2025 10.00 Uhr', fb), exp);
  assert.equal(parseUpdatedAt('21 December 2025 10am', fb), exp);
  assert.equal(parseUpdatedAt('21 December 2025 10 pm', fb),
    new Date(2025, 11, 21, 22, 0).getTime());
  assert.equal(parseUpdatedAt('31st February 2025', fb), fb);
  assert.equal(parseUpdatedAt('21 December 2025 13pm', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round47SettingsMcp20261221: all checks passed');
