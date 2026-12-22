import assert from 'node:assert/strict';
import {
  validateAndSanitizeBackupPayload, normalizeArchivedState,
  sanitizeSchoolSettings, encryptBackupData, decryptBackupData,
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

/** Review23 ROUND39 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round39SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: space spellings of permanent-delete
//    (deleted permanently/permanently erased/erased forever),
//    first-person Arabic deletes (مسحته/حذفته/شيلته/أزلته),
//    محذوف بالكامل/إلغاء نهائي, komplett/vollständig gelöscht,
//    in den Müll/entsorgt/thrown away/junked/scrapped, gone
//    forever/no longer exists/لم يعد موجودا; archive-by-move
//    spellings (نقل إلى الأرشيف/moved to archive/ins Archiv
//    verschoben/closed and archived/permanently retired);
//    scrapped/junked/annihilated/eliminated/obliterated and
//    permanent/hard/force-deletion flags, moved-to-archive
//    flags, date*/elimination/hard-delete stamps and
//    moved/sent-to-archive stamps; VS15 checkbox forms
//    (✔︎/☑︎), 🗸/🗹/👍, تماماً/ماشي/حاضر/طبعا/بالتأكيد,
//    gewiss/klar/genau/stimmt, correct/affirmative/yup/aye/
//    okay and ۱/①/１ boolish restored live/active.
//    (inactive/cancelled/hidden/disabled untouched.)
{
  for (const s of ['deleted permanently', 'permanently erased',
    'erased forever', 'wiped out', 'annihilated forever',
    'مسحته', 'مسحناه', 'حذفته', 'حذفناه', 'شيلته', 'شلناه',
    'أزلته', 'ازالته نهائيا', 'محذوف بالكامل', 'حذف كلي',
    'إلغاء نهائي', 'ملغي نهائيا', 'zerstört',
    'komplett gelöscht', 'vollständig gelöscht',
    'gänzlich entfernt', 'restlos entfernt', 'in den Müll',
    'im Müll', 'entsorgt', 'thrown away', 'junked', 'scrapped',
    'trashed forever', 'gone forever', 'no longer exists',
    'does not exist', 'nicht mehr vorhanden',
    'existiert nicht mehr', 'لم يعد موجودا',
    'غير موجود نهائيا'])
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
  for (const s of ['أرشفة دائمة', 'محفوظ في الأرشيف',
    'تم حفظه في الأرشيف', 'نقل إلى الأرشيف', 'منقول للأرشيف',
    'moved to archive', 'sent to archive', 'put in archive',
    'stored in archive', 'dauerhaft ins Archiv',
    'ins Archiv verschoben', 'archiviert und geschlossen',
    'closed and archived', 'مغلق ومؤرشف',
    'retired permanently', 'permanently retired'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const f of ['isScrapped', 'scrapped', 'isJunked', 'junked',
    'goneForever', 'noLongerExists', 'doesNotExist',
    'isAnnihilated', 'isEliminated', 'eliminated',
    'isObliterated', 'obliterated', 'permanentDeletion',
    'hardDeletion', 'forceDeletion', 'isHardDeleted',
    'hardDeleteFlag'])
    assert.equal(normalizeArchivedState({ [f]: true }).deleted, true, f);
  for (const f of ['storedInArchive', 'movedToArchive',
    'sentToArchive', 'isClosedAndArchived', 'closedAndArchived'])
    assert.equal(normalizeArchivedState({ [f]: true }).archived, true, f);
  for (const f of ['scrappedAt', 'dateWiped', 'dateDestroyed',
    'dateDiscarded', 'eliminationDate', 'annihilationDate',
    'obliterationDate', 'hardDeleteDate',
    'permanentDeletionDate', 'forceDeleteDate', 'discardDate'])
    assert.equal(normalizeArchivedState({ [f]: '2026-12-01' }).deleted, true, f);
  for (const f of ['movedToArchiveAt', 'sentToArchiveAt',
    'closedAndArchivedAt'])
    assert.equal(normalizeArchivedState({ [f]: '2026-12-01' }).archived, true, f);
  for (const v of ['✔︎', '☑︎', '🗸', '🗹', '👍', '👍🏽',
    'تماماً', 'ماشي', 'حاضر', 'طبعا', 'طبعاً', 'بالتأكيد',
    'gewiss', 'sicherlich', 'klar', 'genau', 'richtig',
    'stimmt', 'correct', 'right', 'affirmative', 'yup',
    'aye', 'okey', 'okay', '۱', '①', '１'])
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
  assert.equal(normalizeArchivedState({ deleted: 'f' }).deleted, false);
  assert.equal(normalizeArchivedState({ isScrapped: false }).deleted, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'deleted permanently' },
      { id: 's2', name: 'B', status: 'مسحته' },
      { id: 's3', name: 'C', status: 'moved to archive' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(isHodRecordDeleted({ status: 'deleted permanently' }), true);
  assert.equal(isHodRecordDeleted({ status: 'مسحته' }), true);
  assert.equal(isHodRecordDeleted({ isScrapped: true }), true);
  assert.equal(isHodRecordDeleted({ scrappedAt: '2026-12-01' }), true);
  assert.equal(isHodRecordDeleted({ deleted: '👍' }), true);
  assert.equal(isHodRecordDeleted({ isScrapped: false }), false);
}

// 2) MCP keys: more exchange accounts (crypto.com/bitmart/
//    lbank/phemex/deribit), wallet-provider addresses
//    (safepal/atomic/guarda/coinomi/edge/blueWallet/samourai/
//    wasabi/electrum), coin addresses (xmr/zec/dash/bch/trx/
//    near/atom/algo/vet/fil/icp/hbar/egl/sand/mana/axs/link/
//    uni/aave/maker/comp/crv/snx/yfi/sushi), messenger
//    usernames (imo/wechat/line/kakao) and payment links/
//    handles (paypalLink, skrill/neteller/payeer/advcash
//    handle) survived.
{
  const leak = ('cryptoComAccount bitmartAccount lbankAccount '
    + 'phemexAccount deribitAccount safepalAddress atomicAddress '
    + 'guardaAddress coinomiAddress edgeAddress blueWalletAddress '
    + 'samouraiAddress wasabiAddress electrumAddress xmrAddress '
    + 'zecAddress dashAddress bchAddress trxAddress nearAddress '
    + 'atomAddress algoAddress vetAddress filAddress icpAddress '
    + 'hbarAddress eglAddress sandAddress manaAddress axsAddress '
    + 'linkAddress uniAddress aaveAddress makerAddress compAddress '
    + 'crvAddress snxAddress yfiAddress sushiAddress imoUsername '
    + 'wechatUsername lineUsername kakaoUsername paypalLink '
    + 'skrillHandle netellerHandle payeerHandle advcashHandle')
    .split(' ');
  const obj: any = { name: 'keep', accountName: 'keep',
    walletName: 'keep', linkTitle: 'keep', edgeName: 'keep' };
  leak.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of leak) assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.accountName, 'keep');
  assert.equal(out.walletName, 'keep');
  assert.equal(out.linkTitle, 'keep');
}

// 3) MCP free text: gate/key/safe code labels (رمز الكراج/
//    رمز البوابة/Torcode/Hoftorcode/Schlüsselcode/Safecode),
//    bare IBAN label, tax/social/health-insurance/driving-
//    licence number labels (Steuernummer/رقم الضريبة/
//    Sozialversicherungsnummer/رقم التأمين الاجتماعي/
//    Krankenversicherungsnummer/رقم التأمين الصحي/
//    Führerscheinnummer/رقم رخصة القيادة) and security-
//    question labels (Geburtsort/مكان الولادة/محل الميلاد/
//    أول مدرسة/Erste Schule/اسم أول حيوان أليف/Name des
//    ersten Haustiers) leaked; creator/dev/profile/hosting
//    hosts (mixcloud/bandcamp/itch/behance/unsplash/pexels/
//    pixabay/wikimedia/wikipedia/archive.org/slideshare/
//    scribd/issuu/linktr.ee/beacons/carrd/gitbook/
//    readthedocs/vercel/netlify/heroku/firebase/web.app/
//    pages.dev/workers.dev/glitch/replit/codesandbox/
//    stackblitz) leaked scheme-less.
{
  for (const t of ['رمز الكراج: 4321', 'رمز البوابة: 4321',
    'Torcode: 4321', 'Hoftorcode: 4321',
    'Schlüsselcode: 4321', 'Safecode: 4321',
    'IBAN: DE123', 'Steuernummer: 4321', 'رقم الضريبة: 4321',
    'Sozialversicherungsnummer: 4321',
    'رقم التأمين الاجتماعي: 4321',
    'Krankenversicherungsnummer: 4321',
    'رقم التأمين الصحي: 4321', 'Führerscheinnummer: 4321',
    'رقم رخصة القيادة: 4321', 'Geburtsort: Fluffy',
    'مكان الولادة: Fluffy', 'محل الميلاد: Fluffy',
    'أول مدرسة: Fluffy', 'Erste Schule: Fluffy',
    'اسم أول حيوان أليف: Fluffy',
    'Name des ersten Haustiers: Fluffy'])
    assert.ok(!/(4321|Fluffy|DE123)/.test(redactLinks(t)),
      `redacted: ${t} -> ${redactLinks(t)}`);
  assert.equal(redactLinks('Torcode is required'),
    'Torcode is required');
  const hosts = ['mixcloud.com/abdo', 'bandcamp.com/abdo',
    'itch.io/abdo', 'behance.net/abdo', 'unsplash.com/@abdo',
    'pexels.com/@abdo', 'pixabay.com/users/abdo',
    'wikimedia.org/wiki/User:abdo',
    'wikipedia.org/wiki/User:abdo', 'archive.org/details/abdo',
    'slideshare.net/abdo', 'scribd.com/abdo', 'issuu.com/abdo',
    'linktr.ee/abdo', 'beacons.ai/abdo', 'carrd.co/abdo',
    'gitbook.io/abdo', 'readthedocs.io/abdo',
    'vercel.app/abdo', 'netlify.app/abdo',
    'herokuapp.com/abdo', 'firebaseapp.com/abdo',
    'web.app/abdo', 'pages.dev/abdo', 'workers.dev/abdo',
    'glitch.me/abdo', 'replit.dev/abdo',
    'codesandbox.io/abdo', 'stackblitz.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums: weekly أرسلناها/بعتها للمراجعة/وصلته/
//    geschickt/zugesandt/weitergeleitet/تم تحويله/قيد الاعتماد
//    reset to not_sent (resend risk), استلمتها/وصلتني/تم استلامه/
//    أكد الاستلام/Empfang bestätigt likewise, مطلوب مراجعة/
//    bitte überprüfen/Fehler gefunden/وجدت أخطاء/غير مكتمل/
//    unvollständig not_sent; staff وصلت متأخرا/تأخرت عن الحصة/
//    verspätet gekommen/spät erschienen showed absence and
//    انصرفت قبل نهاية اليوم/غادرت مبكرا/مشيت قبل الموعد/
//    ging vorzeitig likewise; absence إجازة اضطرارية/وضع/
//    رضاعة/Krankschreibung/Arbeitsunfähigkeit/مأمورية/تدريب/
//    Fortbildung/جنازة/عملية جراحية undefined; scope ثلاث
//    حصص/eine Stunde/zwei Stunden/الدوام كامل/voller Tag
//    undefined; complaint أغلقناها/أغلقتها/قفلناها/خلصت
//    الشكوى counted pending; action أنجزناه/أكملناه/خلصناه/
//    انتهينا منه/تم تنفيذ الخطة/نفذتها counted active; note
//    schülerinnen und schüler vanished from the student tab.
//    (half-day scope + action-plan cancelled untouched.)
{
  for (const s of ['أرسلناها', 'بعتها للمراجعة',
    'أرسلته للمراجعة', 'وصلته', 'وصلها', 'geschickt',
    'zugesandt', 'weitergeleitet', 'تم تحويله', 'حولته',
    'قيد الاعتماد', 'بانتظار الاعتماد',
    'wartet auf Genehmigung'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'sent', s);
  for (const s of ['استلمتها', 'استلمناها', 'وصلتني',
    'وصلتنا الخطة', 'تم استلامه', 'أكد الاستلام',
    'أكدت الاستلام', 'Empfang bestätigt',
    'bestätigt erhalten', 'gelesen und bestätigt',
    'قرأته وأكدت'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'confirmed', s);
  for (const s of ['مطلوب مراجعة', 'يرجى المراجعة',
    'bitte überprüfen', 'muss korrigiert werden',
    'Fehler gefunden', 'وجدت أخطاء', 'غير مكتمل', 'ناقص',
    'unvollständig', 'fehlt etwas'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
  for (const s of ['وصلت متأخرا', 'حضر متأخرا',
    'تأخرت عن الحصة', 'متأخرة عن الحضور',
    'verspätet gekommen', 'spät erschienen', 'kam verspätet'])
    assert.equal(normalizeStaffAttendanceType(s), 'late_arrival', s);
  for (const s of ['انصرفت قبل نهاية اليوم', 'غادرت مبكرا',
    'مشيت قبل الموعد', 'ging vorzeitig'])
    assert.equal(normalizeStaffAttendanceType(s), 'early_leave', s);
  for (const s of ['إجازة اضطرارية', 'إجازة وضع',
    'إجازة رضاعة', 'Krankschreibung',
    'Arbeitsunfähigkeit', 'dienstlich abwesend', 'مأمورية',
    'تدريب', 'Fortbildung', 'امتحانات', 'Begräbnis',
    'جنازة', 'عملية جراحية', 'Operation'])
    assert.equal(normalizeAbsenceStatus(s), 'excused', s);
  assert.equal(normalizeAbsenceStatus('بدون عذر'), 'unexcused');
  for (const s of ['الدوام كامل', 'كامل الدوام', 'voller Tag'])
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  for (const s of ['ثلاث حصص', 'eine Stunde', 'zwei Stunden'])
    assert.equal(normalizeAbsenceScope(s), 'lesson_based', s);
  for (const s of ['أغلقناها', 'أغلقتها', 'قفلناها',
    'خلصت الشكوى'])
    assert.equal(isParentComplaintResolved({ status: s }), true, s);
  for (const s of ['أنجزناه', 'أكملناه', 'خلصناه',
    'انتهينا منه', 'تم تنفيذ الخطة', 'نفذتها'])
    assert.equal(isActionPlanActive({ status: s }), false, s);
  assert.equal(isActionPlanActive({ status: 'قيد المتابعة' }), true);
  assert.equal(normalizeSchoolNoteType('schülerinnen und schüler'), 'student');
  const ss: any = sanitizeSchoolSettings({
    weeklyPlanStatuses: [
      { id: 'w1', status: 'أرسلناها' }, { id: 'w2', status: 'geschickt' },
      { id: 'w3', status: 'استلمتها' }, { id: 'w4', status: 'مطلوب مراجعة' },
    ],
    stageReports: [
      { id: 'r1', status: 'بعتها للمراجعة' }, { id: 'r2', status: 'استلمتها' },
    ],
    staffAttendanceRecords: [
      { id: 'a1', type: 'وصلت متأخرا', absenceScope: 'الدوام كامل', absenceStatus: 'إجازة اضطرارية' },
      { id: 'a2', type: 'غادرت مبكرا', absenceScope: 'ثلاث حصص', absenceStatus: 'Krankschreibung' },
      { id: 'a3', type: 'غياب', absenceStatus: 'بدون عذر' },
    ],
    parentComplaints: [{ id: 'c1', status: 'أغلقناها' }],
    actionPlans: [
      { id: 'p1', status: 'أنجزناه' }, { id: 'p2', status: 'قيد المتابعة' },
    ],
  });
  assert.deepEqual(ss.weeklyPlanStatuses.map((w: any) => w.status),
    ['sent', 'sent', 'confirmed', 'issue']);
  assert.deepEqual(ss.stageReports.map((r: any) => r.status), ['sent', 'sent']);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.type),
    ['late_arrival', 'early_leave', 'absence']);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.absenceScope),
    ['full_day', 'lesson_based', undefined]);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.absenceStatus),
    ['excused', 'excused', 'unexcused']);
  assert.deepEqual(ss.parentComplaints.map((c: any) => c.status), ['resolved']);
  assert.deepEqual(ss.actionPlans.map((p: any) => p.status),
    ['RESOLVED', 'ACTIVE']);
}

// 5) Settings search against the REAL SettingsView keyword
//    strings: الوضع الفاتح, schriftart/نوع الخط (font mapping
//    dead against theme keywords), نغمة, تحويل بنكي/bankkonto/
//    حساب بنكي, elternnachricht, aufzeichnung, datenbank/
//    قاعدة بيانات, qr-code, arbeitszeiten, anwesenheit,
//    telefonbuch/دفتر الهاتف, app-version, duplikate/مكررات,
//    إعادة ضبط, tägliche motivation never matched.
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const theme = 'theme appearance color accent dark light amoled tinted language arabic english german ثيم لون مظهر داكن فاتح لغة عربي';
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
  const cases: Array<[string, string]> = [
    [theme, 'الوضع الفاتح'], [theme, 'schriftart'],
    [theme, 'نوع الخط'], [notif, 'نغمة'],
    [pay, 'تحويل بنكي'], [pay, 'bankkonto'],
    [pay, 'حساب بنكي'], [messages, 'elternnachricht'],
    [grain, 'aufzeichnung'], [cloud, 'datenbank'],
    [cloud, 'قاعدة بيانات'], [sync, 'qr-code'],
    [profile, 'arbeitszeiten'], [school, 'anwesenheit'],
    [contacts, 'telefonbuch'], [contacts, 'دفتر الهاتف'],
    [about, 'app-version'], [repair, 'duplikate'],
    [repair, 'مكررات'], [danger, 'إعادة ضبط'],
    [motivation, 'tägliche motivation'],
  ];
  for (const [kw, q] of cases)
    assert.ok(matchesSettingsSearch(item(kw) as any, q), `${q} -> ${kw}`);
}

// 6) CSV/ICS: one-dot-leader/fullwidth-comma/ideographic-
//    full-stop and fullwidth bracket/paren prefixes hid the
//    formula, as did the supplementary math operators
//    (U+29D9–U+2A20); multiply/divide/non-breaking-hyphen
//    starters hid it; fullwidth bracket/paren/full-stop/
//    exclamation/underscore/grave/tilde and halfwidth
//    ideographic-full-stop split the row unquoted; plane-end
//    noncharacters (U+1FFFE/U+1FFFF/U+2FFFE/U+10FFFF)
//    survived ICS text.
{
  for (const cp of [0x2024, 0xFF0C, 0x3002, 0xFF3B, 0xFF3D,
    0xFF5B, 0xFF5D, 0xFF08, 0xFF09]) {
    const c = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`${c}=cmd`), `'${c}=cmd`,
      cp.toString(16));
  }
  for (let cp = 0x29D9; cp <= 0x2A20; cp++) {
    const c = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`${c}=cmd`), `'${c}=cmd`,
      cp.toString(16));
  }
  for (const c of ['\u00D7', '\u00F7', '\u2011'])
    assert.equal(escapeCsvCell(`${c}cmd`), `'${c}cmd`,
      c.codePointAt(0)!.toString(16));
  for (const s of ['x\uFF3B=cmd', 'x\uFF3D=cmd', 'x\uFF08=cmd',
    'x\uFF09=cmd', 'x\u3002=cmd', 'x\uFF01=cmd', 'x\uFF3F=cmd',
    'x\uFF40=cmd', 'x\uFF5E=cmd', 'x\uFF5F=cmd', 'x\uFF60=cmd'])
    assert.ok(escapeCsvCell(s).startsWith('"'), `quoted: ${s}`);
  for (const cp of [0x1FFFE, 0x1FFFF, 0x2FFFE, 0x10FFFF])
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`),
      'ab', cp.toString(16));
  assert.equal(escapeCsvCell('plain'), 'plain');
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: the remaining letterlike symbols with
//    no NFKC decomposition (℄/℈/℔/ℵ/ℶ/ℷ/ℸ/℺/⅀/⅁/⅂/⅃/⅄)
//    typed as their plain reading read as wrong password.
{
  const pairs: Array<[string, string]> = [
    ['pass℄123', 'passL123'], ['pass℈123', 'passsc123'],
    ['pass℔123', 'passlb123'], ['passℵ123', 'passalef123'],
    ['passℶ123', 'passbet123'], ['passℷ123', 'passgimel123'],
    ['passℸ123', 'passdalet123'], ['pass℺123', 'passQ123'],
    ['pass⅀123', 'passsum123'], ['pass⅁123', 'passG123'],
    ['pass⅂123', 'passL123'], ['pass⅃123', 'passL123'],
    ['pass⅄123', 'passY123'],
  ];
  for (const [set, typed] of pairs) {
    const enc = await encryptBackupData({ a: 1 }, set);
    assert.deepEqual(await decryptBackupData(enc, typed), { a: 1 }, set);
  }
  const enc = await encryptBackupData({ a: 2 }, 'passalef123');
  assert.deepEqual(await decryptBackupData(enc, 'passℵ123'), { a: 2 });
}

console.log('review23Round39SettingsMcp20261221: all checks passed');
