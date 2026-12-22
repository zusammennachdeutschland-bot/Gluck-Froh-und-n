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

/** Review23 ROUND63 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round63SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: student dismissed/فصل الطالب/
//    إلغاء الاشتراك/subscription+contract ended/فسخ العقد/
//    konto geschlossen/vertrag gekündigt/unregistered/
//    student withdrawn/سحب التسجيل/إلغاء القبول/admission
//    revoked/name removed/record purged/account wiped
//    restored live; study/humanitarian/long/extended/
//    treatment/eid/christmas/public-holiday/break/
//    fortbildung/unbezahlter Urlaub/arbeitsunfähig/
//    surgery/hospital leave restored active; sabbatical/
//    exam/sick/special/parental/training/research flags
//    likewise; نعم حتما/ja gewiss/نعم بلا شك/yes truly/
//    نعم حقا boolish live. Mirrored in hod.
{
  const deleted = ['student dismissed', 'فصل الطالب',
    'إلغاء الاشتراك', 'subscription cancelled',
    'subscription canceled', 'subscription terminated',
    'membership ended', 'contract terminated',
    'contract cancelled', 'contract canceled',
    'تم إنهاء العقد', 'فسخ العقد', 'konto geschlossen',
    'mitgliedschaft beendet', 'vertrag gekündigt',
    'unregistered', 'student withdrawn', 'سحب التسجيل',
    'إلغاء القبول', 'admission revoked',
    'enrollment revoked', 'تم سحب القبول', 'name removed',
    'شطب الاسم من السجل', 'record purged', 'data purged',
    'account wiped'];
  for (const s of deleted) {
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
    assert.equal(isHodRecordDeleted({ status: s }), true, `hod ${s}`);
  }
  for (const s of ['إجازة مذاكرة', 'إجازة إنسانية',
    'long leave', 'إجازة طويلة', 'extended leave',
    'إجازة ممتدة', 'treatment leave', 'إجازة عيد',
    'eid leave', 'christmas leave', 'إجازة كريسماس',
    'public holiday', 'عطلة رسمية', 'إجازة نصف العام',
    'midyear break', 'summer break', 'إجازة صيفية',
    'winter break', 'إجازة شتوية', 'spring break',
    'fortbildung', 'unbezahlter urlaub', 'arbeitsunfähig',
    'surgery leave', 'إجازة جراحة', 'hospital leave',
    'إجازة مستشفى'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const f of ['onSabbaticalLeave', 'isOnSabbaticalLeave',
    'onExamLeave', 'onSickLeave', 'onSpecialLeave',
    'onParentalLeave', 'onTrainingLeave',
    'isOnResearchLeave', 'researchLeave', 'onResearchLeave'])
    assert.equal(normalizeArchivedState({ [f]: true }).archived, true, f);
  for (const v of ['نعم حتما', 'حتما نعم', 'ja gewiss',
    'نعم بلا شك', 'بلا شك نعم', 'yes truly', 'truly yes',
    'نعم حقا', 'حقا نعم']) {
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
    assert.equal(isHodRecordDeleted({ deleted: v }), true, `hod ${v}`);
  }
  assert.equal(normalizeArchivedState({ deleted: 'لا لا لا' }).deleted, false);
  assert.equal(normalizeArchivedState({ onSickLeave: false }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'student dismissed' },
      { id: 's2', name: 'B', status: 'إلغاء الاشتراك' },
      { id: 's3', name: 'C', status: 'summer break' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
}

// 2) MCP keys: anchored cibc/td/rbs/qonto/deutsche/danske/
//    dnb/belfius/triodos/stripe/adyen/westernUnion/
//    moneyGram/baraka/dib/sabb accounts and generic
//    treasury/receivable/payable/suspense/correspondent/
//    omnibus/segregated/pooled/restricted/blocked/frozen/
//    dormant/inactive/closed/overdrawn/delinquent/
//    provision/accrual/deferred/capital/equity/dividend/
//    interest/fee/commission/wage/bonus/pettyCash/
//    revolving/installment/lease/factoring/bill/note/bond/
//    share/stock/mutualFund/etf/eMoney/storedValue/
//    giftCard/loyalty/points/miles/reward/cashback/rebate/
//    refund/chargeback/dispute/insurance/claim/annuity
//    accounts survived; *Name anchored.
{
  const banks = ['cibc', 'td', 'rbs', 'qonto', 'deutsche',
    'danske', 'dnb', 'belfius', 'triodos', 'stripe',
    'adyen', 'westernUnion', 'moneyGram', 'baraka', 'dib',
    'sabb'];
  const generic = ['treasuryAccount', 'receivableAccount',
    'payableAccount', 'suspenseAccount',
    'correspondentAccount', 'omnibusAccount',
    'segregatedAccount', 'pooledAccount',
    'restrictedAccount', 'blockedAccount', 'frozenAccount',
    'dormantAccount', 'inactiveAccount', 'closedAccount',
    'overdrawnAccount', 'delinquentAccount',
    'provisionAccount', 'accrualAccount', 'deferredAccount',
    'capitalAccount', 'equityAccount', 'dividendAccount',
    'interestAccount', 'feeAccount', 'commissionAccount',
    'wageAccount', 'bonusAccount', 'pettyCashAccount',
    'revolvingAccount', 'installmentAccount', 'leaseAccount',
    'factoringAccount', 'billAccount', 'noteAccount',
    'bondAccount', 'shareAccount', 'stockAccount',
    'mutualFundAccount', 'etfAccount', 'eMoneyAccount',
    'storedValueAccount', 'giftCardAccount',
    'loyaltyAccount', 'pointsAccount', 'milesAccount',
    'rewardAccount', 'cashbackAccount', 'rebateAccount',
    'refundAccount', 'chargebackAccount', 'disputeAccount',
    'insuranceAccount', 'claimAccount', 'annuityAccount'];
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

// 3) MCP free text: pass/apartment/house/home/room/hotel/
//    safebox code and كود/رمز الدراجة/الفندق/الإنتركم
//    labels leaked whole; marketplace/retail/outdoor hosts
//    (craigslist/offerup/mercari/poshmark/depop/vinted/
//    goat/grailed/farfetch/ssense/netaporter/mrporter/
//    mytheresa/luisaviaroma/endclothing/snipes/jdsports/
//    sportsdirect/intersport/globetrotter/bike24/canyon/
//    specialized/trekbikes/lidl/aldi/kaufland/netto/penny/
//    rewe/edeka/rossmann/douglas/sephora/ulta/
//    victoriassecret/americaneagle/hollister/abercrombie/
//    landsend/llbean/eddiebauer/columbia/thenorthface/
//    marmot/fjallraven/haglofs/hellyhansen/jackwolfskin/
//    salewa/dynafit/lasportiva/scarpa/mammut/blackdiamond/
//    petzl) leaked scheme-less.
{
  for (const t of ['pass code', 'apartment code',
    'house code', 'home code', 'room code', 'hotel code',
    'safebox code', 'كود الدراجة', 'رمز الدراجة',
    'كود الفندق', 'رمز الفندق', 'كود الإنتركم',
    'رمز الإنتركم'])
    assert.ok(!/1234/.test(redactLinks(`${t}: 1234`)),
      `redacted: ${t} -> ${redactLinks(`${t}: 1234`)}`);
  assert.equal(redactLinks('pass code is required'),
    'pass code is required');
  const hosts = ['craigslist', 'offerup', 'mercari',
    'poshmark', 'depop', 'vinted', 'goat', 'grailed',
    'farfetch', 'ssense', 'netaporter', 'mrporter',
    'mytheresa', 'luisaviaroma', 'endclothing', 'snipes',
    'jdsports', 'sportsdirect', 'intersport',
    'globetrotter', 'bike24', 'canyon', 'specialized',
    'trekBikes', 'lidl', 'aldi', 'kaufland', 'netto',
    'penny', 'rewe', 'edeka', 'rossmann', 'douglas',
    'sephora', 'ulta', 'victoriasSecret', 'americanEagle',
    'hollister', 'abercrombie', 'landsEnd', 'llbean',
    'eddieBauer', 'columbia', 'thenorthface', 'marmot',
    'fjallraven', 'haglofs', 'hellyHansen', 'jackWolfskin',
    'salewa', 'dynafit', 'laSportiva', 'scarpa', 'mammut',
    'blackDiamond', 'petzl']
    .map((h) => `${h}.com/abdo`);
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums, both maps (hod live reading + backup
//    sanitizeSchoolSettings / school-note sanitize): weekly
//    bei mir/ist da/vorhanden/liegt vor reset to not_sent,
//    الإرسال تم/weggeschickt/rausgeschickt likewise,
//    has errors likewise; staff spät angekommen/arrived
//    tardy today showed absence; absence سخونية/حمى/برد/
//    إنفلونزا/كورونا/صداع/مغص/إسهال/قيء/ترجيع/دوخة/إغماء/
//    جراحة/مستشفى/طوارئ/زفاف/خطوبة/سفر/ظروف خاصة/fieber/
//    erkältung/grippe/kopfschmerzen/reise/ill/fever/flu/
//    headache/wedding/travel undefined; scope نص يوم/
//    partial day/einzelne Stunden/Teil des Tages undefined;
//    complaint خلصنا الشكوى/complaint finished counted
//    pending; action plan الخطة أنجزت/plan finished
//    counted active; note لكل طالبة/للتلاميذ/للطلاب/for
//    each student/student note/schülernotiz/pro/je Schüler
//    vanished from the student tab.
{
  const confirmed = ['bei mir', 'ist da', 'vorhanden',
    'liegt vor'];
  for (const s of confirmed)
    assert.equal(normalizeWeeklyPlanStatus(s), 'confirmed', s);
  const sent = ['الإرسال تم', 'weggeschickt', 'rausgeschickt'];
  for (const s of sent)
    assert.equal(normalizeWeeklyPlanStatus(s), 'sent', s);
  const issue = ['has errors'];
  for (const s of issue)
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
  const late = ['spät angekommen', 'arrived tardy today'];
  for (const s of late)
    assert.equal(normalizeStaffAttendanceType(s), 'late_arrival', s);
  const excused = ['سخونية', 'حمى', 'برد', 'إنفلونزا',
    'كورونا', 'صداع', 'مغص', 'إسهال', 'قيء', 'ترجيع',
    'دوخة', 'إغماء', 'جراحة', 'مستشفى', 'طوارئ', 'زفاف',
    'خطوبة', 'سفر', 'ظروف خاصة', 'fieber', 'erkältung',
    'grippe', 'kopfschmerzen', 'reise', 'ill', 'fever',
    'flu', 'headache', 'wedding', 'travel'];
  for (const s of excused)
    assert.equal(normalizeAbsenceStatus(s), 'excused', s);
  assert.equal(normalizeAbsenceStatus('بدون عذر'), 'unexcused');
  const partial = ['نص يوم', 'partial day',
    'einzelne stunden', 'teil des tages'];
  for (const s of partial)
    assert.equal(normalizeAbsenceScope(s), 'lesson_based', s);
  const resolved = ['خلصنا الشكوى', 'complaint finished'];
  for (const s of resolved)
    assert.equal(isParentComplaintResolved({ status: s }), true, s);
  const done = ['الخطة أنجزت', 'plan finished'];
  for (const s of done)
    assert.equal(isActionPlanActive({ status: s }), false, s);
  assert.equal(isActionPlanActive({ status: 'قيد المتابعة' }), true);
  const noteStudent = ['لكل طالبة', 'للتلاميذ', 'للطلاب',
    'for each student', 'student note', 'schülernotiz',
    'pro schüler', 'je schüler'];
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
      absenceScope: partial[i % partial.length],
      absenceStatus,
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
    sent.map(() => 'sent'));
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.type),
    excused.map(() => 'late_arrival'));
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.absenceScope),
    excused.map(() => 'lesson_based'));
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.absenceStatus),
    excused.map(() => 'excused'));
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
//    strings: منبه الحصة, معالج الإعداد, صحة البيانات,
//    قالب الحضور والغياب, إرسال الواجب, حفظ رقم الأم,
//    مزامنة الموبايل, حول البرنامج never matched.
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const msg = 'messages whatsapp templates parent homework attendance zapfast external app desktop رسائل قوالب واتساب أولياء أمور زاب فاست كمبيوتر';
  const contacts = 'contacts google android unify klasse phone mom جهات اتصال أرقام هواتف توحيد';
  const sync = 'sync devices pair pin qr مزامنة أجهزة ربط رمز اقتران';
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const about = 'about version build wizard developer update حول التطبيق إصدار نسخة مطور معالج';
  const backup = 'backup restore export import data health cleanup reset delete نسخ احتياطي استعادة بيانات حذف تنظيف';
  const cases: Array<[string, string]> = [
    [notif, 'منبه الحصة'],
    [about, 'معالج الإعداد'],
    [backup, 'صحة البيانات'],
    [msg, 'قالب الحضور والغياب'],
    [msg, 'إرسال الواجب'],
    [contacts, 'حفظ رقم الأم'],
    [sync, 'مزامنة الموبايل'],
    [about, 'حول البرنامج'],
  ];
  for (const [kw, q] of cases)
    assert.ok(matchesSettingsSearch(item(kw) as any, q), `${q} -> ${kw}`);
  assert.ok(!matchesSettingsSearch(item(backup) as any, 'منبه الحصة'));
}

// 6) CSV: Telugu combining marks (U+0C00–0C04, U+0C3C,
//    U+0C3E–0C44, U+0C46–0C48, U+0C4A–0C4D, U+0C55–0C56,
//    U+0C62–0C63) split the row unquoted into a fresh
//    formula cell / hid a leading formula starter.
//    ICS: Kannada unassigned codepoints (U+0C8D, U+0C91,
//    U+0CA9, U+0CB4, U+0CBA–0CBB, U+0CC5, U+0CC9,
//    U+0CCE–0CD4, U+0CD7–0CDC, U+0CDF, U+0CE4–0CE5,
//    U+0CF0, U+0CF4–0CFF) survived as blank spoofing.
{
  const cps = [
    ...Array.from({ length: 5 }, (_, i) => 0x0C00 + i),
    0x0C3C,
    ...Array.from({ length: 7 }, (_, i) => 0x0C3E + i),
    ...Array.from({ length: 3 }, (_, i) => 0x0C46 + i),
    ...Array.from({ length: 4 }, (_, i) => 0x0C4A + i),
    0x0C55, 0x0C56, 0x0C62, 0x0C63,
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
    0x0C8D, 0x0C91, 0x0CA9, 0x0CB4, 0x0CBA, 0x0CBB,
    0x0CC5, 0x0CC9,
    ...Array.from({ length: 7 }, (_, i) => 0x0CCE + i),
    ...Array.from({ length: 6 }, (_, i) => 0x0CD7 + i),
    0x0CDF, 0x0CE4, 0x0CE5, 0x0CF0,
    ...Array.from({ length: 12 }, (_, i) => 0x0CF4 + i),
  ];
  for (const cp of ics)
    assert.equal(escapeIcsText(`a${String.fromCodePoint(cp)}b`), 'ab',
      cp.toString(16));
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: animal/food/object symbols typed
//    plain (🦊 fox, 🐺 wolf, 🐭 mouse, 🐰 rabbit, 🦇 bat,
//    🦅 eagle, 🐧 penguin, 🦈 shark, 🐙 octopus, 🦀 crab,
//    🐳 whale, 🐬 dolphin, 🐉 dragon, 🦄 unicorn, 🍐 pear,
//    🍉 watermelon, 🥝 kiwi, 🍅 tomato, 🥑 avocado, 🥔
//    potato, 🧅 onion, 🥦 broccoli, 🥒 cucumber, 🍄
//    mushroom, 🥜 peanut, 🍟 fries, 🍿 popcorn, 🍩 donut,
//    🍪 cookie, 🍫 chocolate, 🍬 candy, 🥛 milk, 🧃 juice,
//    🥤 soda, 🍾 champagne, 🍸 cocktail, 🎾 tennis, 🚕 taxi,
//    🚌 bus, 🚚 truck, 🚁 helicopter, 🏖 beach, 🏝 island,
//    🏰 castle, 🗼 tower, 🌉 bridge, 🌇 sunset, 🏆 trophy,
//    🥇 gold, 🏅 medal, 🎫 ticket, 🎹 piano, 🥁 drum, 🎻
//    violin, ⌨ keyboard, 📷 camera, 📺 tv, 🔋 battery,
//    🕯 candle, 💵 dollar, 💶 euro, 💳 card, 🔨 hammer,
//    🧲 magnet, 🔪 knife, 🔮 crystal, 🚪 door, 🪑 chair,
//    🛏 bed, 🪞 mirror, 🧳 luggage, 🗺 map, 🪨 rock, 🪐
//    planet, 💧 droplet) read as wrong password.
{
  const words: Array<[string, string]> = [
    ['🦊', 'fox'], ['🐺', 'wolf'], ['🐭', 'mouse'],
    ['🐰', 'rabbit'], ['🦇', 'bat'], ['🦅', 'eagle'],
    ['🐧', 'penguin'], ['🦈', 'shark'], ['🐙', 'octopus'],
    ['🦀', 'crab'], ['🐳', 'whale'], ['🐬', 'dolphin'],
    ['🐉', 'dragon'], ['🦄', 'unicorn'], ['🍐', 'pear'],
    ['🍉', 'watermelon'], ['🥝', 'kiwi'], ['🍅', 'tomato'],
    ['🥑', 'avocado'], ['🥔', 'potato'], ['🧅', 'onion'],
    ['🥦', 'broccoli'], ['🥒', 'cucumber'],
    ['🍄', 'mushroom'], ['🥜', 'peanut'], ['🍟', 'fries'],
    ['🍿', 'popcorn'], ['🍩', 'donut'], ['🍪', 'cookie'],
    ['🍫', 'chocolate'], ['🍬', 'candy'], ['🥛', 'milk'],
    ['🧃', 'juice'], ['🥤', 'soda'], ['🍾', 'champagne'],
    ['🍸', 'cocktail'], ['🎾', 'tennis'], ['🚕', 'taxi'],
    ['🚌', 'bus'], ['🚚', 'truck'], ['🚁', 'helicopter'],
    ['🏖️', 'beach'], ['🏝️', 'island'], ['🏰', 'castle'],
    ['🗼', 'tower'], ['🌉', 'bridge'], ['🌇', 'sunset'],
    ['🏆', 'trophy'], ['🥇', 'gold'], ['🏅', 'medal'],
    ['🎫', 'ticket'], ['🎹', 'piano'], ['🥁', 'drum'],
    ['🎻', 'violin'], ['⌨️', 'keyboard'], ['📷', 'camera'],
    ['📺', 'tv'], ['🔋', 'battery'], ['🕯️', 'candle'],
    ['💵', 'dollar'], ['💶', 'euro'], ['💳', 'card'],
    ['🔨', 'hammer'], ['🧲', 'magnet'], ['🔪', 'knife'],
    ['🔮', 'crystal'], ['🚪', 'door'], ['🪑', 'chair'],
    ['🛏️', 'bed'], ['🪞', 'mirror'], ['🧳', 'luggage'],
    ['🗺️', 'map'], ['🪨', 'rock'], ['🪐', 'planet'],
    ['💧', 'droplet'],
  ];
  for (const [sym, typed] of words) {
    const enc = await encryptBackupData({ a: 1 }, `pass${sym}23`);
    assert.deepEqual(await decryptBackupData(enc, `pass${typed}23`),
      { a: 1 }, sym);
  }
}

// 8) Structural backup defects: an en/em dash, pipe,
//    brackets or parentheses before the time
//    (2025-12-21 – 22:30 / | 22:30 / [22:30] / (22:30)
//    read midnight) and English/German day-parts evening/
//    in the evening/at night/morning/in the morning/früh/
//    frühmorgens/am Abend/am Morgen/in der Nacht fell back
//    to "now" / read wrong. Impossible forms must still
//    fall back.
{
  const fb = 12345;
  const sunday2230 = new Date(2025, 11, 21, 22, 30).getTime();
  for (const s of ['2025-12-21 – 22:30', '2025-12-21 — 22:30',
    '2025-12-21 | 22:30', '2025-12-21 [22:30]',
    '2025-12-21 (22:30)', '21.12.2025 – 22:30',
    '21.12.2025 — 22:30', '21.12.2025 | 22:30',
    '21.12.2025 [22:30]', '21.12.2025 (22:30)',
    '2025-12-21 10:30 evening',
    '2025-12-21 10:30 in the evening',
    '2025-12-21 10:30 at night',
    '21.12.2025 10:30 evening',
    '2025-12-21 10:30 am Abend',
    '2025-12-21 10:30 in der Nacht'])
    assert.equal(parseUpdatedAt(s, fb), sunday2230, s);
  for (const s of ['2025-12-21 10:30 morning',
    '2025-12-21 10:30 in the morning',
    '21.12.2025 10:30 morning',
    '2025-12-21 10:30 früh',
    '2025-12-21 10:30 frühmorgens',
    '2025-12-21 10:30 am Morgen'])
    assert.equal(parseUpdatedAt(s, fb),
      new Date(2025, 11, 21, 10, 30).getTime(), s);
  assert.equal(parseUpdatedAt('2025-12-21 12:30 evening', fb),
    new Date(2025, 11, 21, 12, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 12:30 morning', fb),
    new Date(2025, 11, 21, 0, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 12:30 at night', fb),
    new Date(2025, 11, 21, 0, 30).getTime());
  assert.equal(parseUpdatedAt('2025-12-21 – 25:30', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 | 25:30', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 [25:30]', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 evening', fb), fb);
  assert.equal(parseUpdatedAt('2025-12-21 13:30 morning', fb), fb);
  assert.equal(parseUpdatedAt('21 Dec 2025', fb),
    Date.parse('21 Dec 2025'));
}

console.log('review23Round63SettingsMcp20261221: all checks passed');
