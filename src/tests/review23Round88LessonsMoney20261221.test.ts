/** Review23 round88 LESSONS/MONEY.
 * Fresh beyond R87: استلمت فلوس الحصة كاملة (already
 * read paid — neighbour, kept) with received the lesson
 * money in full/Unterrichtsgeld vollständig erhalten
 * re-billed, لسه مبلغ الحصة ما وصلنيش أبدا/lesson
 * amount has still never reached me/Unterrichtsbetrag
 * ist bei mir noch nie angekommen owing, دفع تسعتاشر
 * تمن الحصة بس/paid a nineteenth of the lesson price/
 * nur ein Neunzehntel des Stundenpreises bezahlt
 * partial, حضر من أول دقيقة في الدرس (already read
 * present — neighbour) with present from minute one of
 * the lesson/ab der ersten Minute im Unterricht
 * anwesend present, ما طلعش في درس النهاردة خالص/
 * never came up in todays lesson at all/blieb dem
 * Unterricht heute völlig fern absent, درس لايف عبر
 * جوجل ميت variants (حصة لايف عبر جوجل ميت and
 * Live-Stunde über Google Meet already read online —
 * neighbours, kept; درس مباشر/درس لايف على جوجل ميت,
 * live/online lesson via google meet, Online-Stunde
 * über Google Meet fresh) platform, وجاهية/حضوري في
 * مقر المدرسة الأهلية/face to face at the private
 * community school/Präsenz in der privaten
 * Gemeinschaftsschule offline, اتحذف من الجدول الزمني
 * (already read cancelled — neighbour) with was
 * deleted off the timetable/aus dem Stundenplan
 * herausgelöscht cancelled, تعليم مجاني تماما (already
 * read exempt — neighbour) with wholly free schooling/
 * gänzlich kostenlose Bildung exempt, uncovered
 * numeral-system dates unparseable (Bamum U+A6E6-A6EF
 * = 1-9,0; Greek zero U+1018A; Cuneiform numeric
 * ASH 2-9/DISH 3-9/U 4-9/GESH2 1-9/GESHU 1-5/SHAR2
 * 2-9/SHARU 1-5/BURU 1-5/BAN2 1-5/ESHE3 1-2/ASH-TENU
 * 2-6/U-variant 4-9 incl. duplicate-value variant
 * forms; tally U+1D377/U+1D378 = 1/5; Ottoman Siyaq
 * alternate U+1ED2F-1ED36 = 2-9; remaining Nd sets
 * U+10D40/U+116D0/U+116DA/U+11BF0/U+11DE0/U+16130/
 * U+16D70/U+1CCF0 = 0-9 and U+1E5F1-1E5FA = 1-9,0 —
 * probed with only the glyphs each set has; Roman/
 * acrophonic/Rumi/Telugu-fraction stay non-positional
 * as ruled before), كل تسعة وسبعين شهر/تمانية وسبعين
 * يوم/أربعتاشر سنة وست شهور frequencies advancing
 * monthly, finance categories (دخل بيع المراجعات/
 * revision+review sales income income, مصاريف شراء
 * الدفاتر/Ausgaben für Heftkauf expense; notebook
 * purchase expenses already signed — neighbour)
 * signing 0, joined etisalatcash/etisalat money
 * placeholders reaching parents (spaced etisalat cash
 * already suppressed — neighbour), homework أكملت حل
 * تمارين الواجب كلها/got all the homework exercises
 * solved completely/alle Hausaufgabenübungen
 * vollständig abgeschlossen gelöst + ما أكملتش حل
 * تمارين الواجب/did not get the homework exercises
 * solved/die Hausaufgabenübungen nicht vollständig
 * abgeschlossen gelöst (أكملت تمارين الواجب without حل
 * already read — neighbour kin).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round88LessonsMoney20261221.test.ts
 * Deliberately NOT wired into package.json (collector wires). */
import assert from 'node:assert/strict';
import { resolveReportGroupPayTargets } from '../components/ReportsView';
import { searchPaymentIsPaid, searchGroupIsOnline } from '../components/GlobalSearchModal';
import { resolveStudentReportAttendance, resolvePreviousHomeworkStatusText, isEffectivelyOnlineLesson } from '../utils/lessonUtils';
import { normalizeRecordedToken, extractLessonLabelIsoDate } from '../utils/paymentUtils';
import { getSignedTransactionAmount, monthlyCommitmentForInstallment } from '../services/financeService';
import { advanceDueDateByFrequency, normalizeDateToISO } from '../utils/timeUtils';
import { buildLessonReportCardData } from '../utils/reportCardShare';
import { buildPaymentMethodLines } from '../utils/paymentMethodsUtils';
import { computeRecurringCatchUp } from '../components/finance/FinanceRecurring';

let n = 0;
const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };
const deep = (a: any, b: any, m: string) => { assert.deepEqual(a, b, m); n++; };
const stu = (id: string) => ({ id, groupId: 'g1' } as any);
const lesson = (o: any = {}) => ({ id: 'l1', groupId: 'g1', date: '2026-12-20', status: 'completed', ...o } as any);
const payT = (s: string, amt = 400) =>
  resolveReportGroupPayTargets(lesson({ studentPayments: { s1: { status: s, amountPaid: amt } } }), [stu('s1')], 400, null, '2026-12-21');

// --- 1. Paid phrases re-billed.
for (const s of ['استلمت فلوس الحصة كاملة', 'received the lesson money in full', 'Unterrichtsgeld vollständig erhalten']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه مبلغ الحصة ما وصلنيش أبدا', 'lesson amount has still never reached me', 'Unterrichtsbetrag ist bei mir noch nie angekommen']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع تسعتاشر تمن الحصة بس', 'paid a nineteenth of the lesson price', 'nur ein Neunzehntel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من أول دقيقة في الدرس', 'present from minute one of the lesson', 'ab der ersten Minute im Unterricht anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما طلعش في درس النهاردة خالص', 'never came up in todays lesson at all', 'blieb dem Unterricht heute völlig fern']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر جوجل ميت', 'حصة لايف عبر جوجل ميت', 'درس مباشر عبر جوجل ميت', 'درس لايف على جوجل ميت', 'live lesson via google meet', 'online lesson via google meet', 'Live-Stunde über Google Meet', 'Online-Stunde über Google Meet']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة الأهلية', 'حضوري في مقر المدرسة الأهلية', 'face to face at the private community school', 'Präsenz in der privaten Gemeinschaftsschule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتحذف من الجدول الزمني', 'was deleted off the timetable', 'aus dem Stundenplan herausgelöscht']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['تعليم مجاني تماما', 'wholly free schooling', 'gänzlich kostenlose Bildung']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Uncovered numeral systems.
type Enc = (s: string) => string;
const byTable = (table: Record<string, number>): Enc =>
  (s) => [...s].map((ch) => String.fromCodePoint(table[ch])).join('');
const byBase = (base: number): Enc =>
  (s) => [...s].map((ch) => String.fromCodePoint(base + Number(ch))).join('');
const NUM_CASES: Array<[string, Enc, string, string]> = [
  ['Bamum', byTable({ '0': 0xA6EF, '1': 0xA6E6, '2': 0xA6E7, '3': 0xA6E8, '4': 0xA6E9, '5': 0xA6EA, '6': 0xA6EB, '7': 0xA6EC, '8': 0xA6ED, '9': 0xA6EE }), '21/12/2026', '2026-12-21'],
  ['Cuneiform ASH', (s) => [...s].map((ch) => String.fromCodePoint(0x12400 + Number(ch) - 2)).join(''), '28/2/2228', '2228-02-28'],
  ['Cuneiform DISH', (s) => [...s].map((ch) => String.fromCodePoint(0x12408 + Number(ch) - 3)).join(''), '3/3/3333', '3333-03-03'],
  ['Cuneiform U', (s) => [...s].map((ch) => String.fromCodePoint(0x1240F + Number(ch) - 4)).join(''), '4/4/4449', '4449-04-04'],
  ['Cuneiform GESH2', (s) => [...s].map((ch) => String.fromCodePoint(0x12414 + Number(ch))).join(''), '21/12/2119', '2119-12-21'],
  ['Cuneiform GESHU', (s) => [...s].map((ch) => String.fromCodePoint(0x1241D + Number(ch))).join(''), '15/11/1111', '1111-11-15'],
  ['Cuneiform SHAR2', byTable({ '2': 0x12423, '3': 0x12424, '4': 0x12426, '5': 0x12427, '6': 0x12428, '7': 0x12429, '8': 0x1242A, '9': 0x1242B }), '28/2/2228', '2228-02-28'],
  ['Cuneiform SHARU', byTable({ '1': 0x1242C, '2': 0x1242D, '3': 0x1242E, '4': 0x12430, '5': 0x12431 }), '15/11/1111', '1111-11-15'],
  ['Cuneiform BURU', byTable({ '1': 0x12434, '2': 0x12435, '3': 0x12436, '4': 0x12438, '5': 0x12439 }), '15/11/1111', '1111-11-15'],
  ['Cuneiform BAN2', byTable({ '1': 0x1244F, '2': 0x12450, '3': 0x12451, '4': 0x12452, '5': 0x12454 }), '15/11/1111', '1111-11-15'],
  ['Cuneiform ESHE3', byTable({ '1': 0x12458, '2': 0x12459 }), '21/12/2111', '2111-12-21'],
  ['Cuneiform ASH TENU', (s) => [...s].map((ch) => String.fromCodePoint(0x12448 + Number(ch))).join(''), '26/2/2226', '2226-02-26'],
  ['Cuneiform U variant', (s) => [...s].map((ch) => String.fromCodePoint(0x12465 + Number(ch))).join(''), '4/4/4449', '4449-04-04'],
  ['Tally', byTable({ '1': 0x1D377, '5': 0x1D378 }), '15/11/1111', '1111-11-15'],
  ['Ottoman Siyaq alternate', (s) => [...s].map((ch) => String.fromCodePoint(0x1ED2D + Number(ch))).join(''), '28/2/2299', '2299-02-28'],
  ['Nd U+10D40', byBase(0x10D40), '21/12/2026', '2026-12-21'],
  ['Nd U+116D0', byBase(0x116D0), '21/12/2026', '2026-12-21'],
  ['Nd U+116DA', byBase(0x116DA), '21/12/2026', '2026-12-21'],
  ['Nd U+11BF0', byBase(0x11BF0), '21/12/2026', '2026-12-21'],
  ['Nd U+11DE0', byBase(0x11DE0), '21/12/2026', '2026-12-21'],
  ['Nd U+16130', byBase(0x16130), '21/12/2026', '2026-12-21'],
  ['Nd U+16D70', byBase(0x16D70), '21/12/2026', '2026-12-21'],
  ['Nd U+1CCF0', byBase(0x1CCF0), '21/12/2026', '2026-12-21'],
  ['Nd U+1E5F1', byTable({ '0': 0x1E5FA, '1': 0x1E5F1, '2': 0x1E5F2, '3': 0x1E5F3, '4': 0x1E5F4, '5': 0x1E5F5, '6': 0x1E5F6, '7': 0x1E5F7, '8': 0x1E5F8, '9': 0x1E5F9 }), '21/12/2026', '2026-12-21'],
];
for (const [name, enc, plain, iso] of NUM_CASES) {
  const d = plain.split('/').map(enc).join('/');
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
// Duplicate-value variant glyphs read their value.
for (const [cp, v] of [
  [0x12425, 3], [0x1242F, 3], [0x12437, 3], [0x12453, 4], [0x12455, 5],
  [0x1243A, 3], [0x1243B, 3], [0x1243C, 4], [0x1243D, 4], [0x1243E, 4], [0x1243F, 4],
  [0x12440, 6], [0x12441, 7], [0x12442, 7], [0x12443, 7], [0x12444, 8], [0x12445, 8],
  [0x12446, 9], [0x12447, 9], [0x12448, 9], [0x12449, 9], [0x12456, 2], [0x12457, 3],
] as const)
  eq(normalizeDateToISO(`1${String.fromCodePoint(cp)}/11/1111`), `1111-11-1${v}`, `date Cuneiform variant U+${cp.toString(16)}`);
eq(normalizeDateToISO('2\u{1018A}/1\u{1018A}/2\u{1018A}2\u{1018A}'), '2020-10-20', 'date Greek zero sign');
eq(extractLessonLabelIsoDate('حصة 2\u{1018A}/1\u{1018A}/2\u{1018A}2\u{1018A}'), '2020-10-20', 'label Greek zero sign');
const bamum = NUM_CASES[0][1];
eq(normalizeDateToISO(`${bamum('31')}/${bamum('2')}/${bamum('2026')}`), '', 'date Bamum invalid day stays invalid');
eq(normalizeDateToISO(`${bamum('21')}/${bamum('13')}/${bamum('2026')}`), '', 'date Bamum invalid month stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل تسعة وسبعين شهر', '2033-07-21', 1.27],
  ['every seventy-nine months', '2033-07-21', 1.27],
  ['alle neunundsiebzig Monate', '2033-07-21', 1.27],
  ['كل تمانية وسبعين يوم', '2027-03-09', 38.46],
  ['every seventy-eight days', '2027-03-09', 38.46],
  ['alle achtundsiebzig Tage', '2027-03-09', 38.46],
  ['كل أربعتاشر سنة وست شهور', '2041-06-21', 0.57],
  ['every fourteen years and six months', '2041-06-21', 0.57],
  ['alle vierzehn Jahre und sechs Monate', '2041-06-21', 0.57],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل بيع المراجعات', 'revision sales income', 'review sales income', 'Einnahmen aus Wiederholungsverkauf'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف شراء الدفاتر', 'notebook purchase expenses', 'Ausgaben für Heftkauf'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your etisalatcash number here', 'write your etisalatcash number here', 'add your etisalatcash number please', 'etisalatcash nummer hier eintragen', 'سجل رقم اتصالاتكاش هنا', 'ضيف رقم اتصالاتكاش لو سمحت', 'etisalatcash number goes here', 'type your etisalat money number here', 'write your etisalat money number here', 'add your etisalat money number please', 'etisalat money nummer hier eintragen', 'سجل رقم اتصالات موني هنا', 'ضيف رقم اتصالات موني لو سمحت', 'etisalat money number goes here']) {
  const lines = buildPaymentMethodLines({ instaPayId: ph, phone: '01001234567' } as any);
  eq(lines.length, 1, `placeholder ${ph} suppressed`);
  eq(lines[0].includes('01001234567'), true, `placeholder ${ph} phone fallback`);
}
eq(buildPaymentMethodLines({ instaPayId: 'abdo@instapay', phone: '01001234567' } as any)[0].includes('abdo@instapay'), true, 'real handle kept');

// --- 8. Homework done / not-done phrases.
const cardHw = (hw: string) => buildLessonReportCardData({
  lesson: lesson({ type: 'online', report: { studentAttendance: { s1: 'present' }, studentHomeworkDone: { s1: hw } } }),
  group: { id: 'g1', name: 'G', type: 'online' } as any,
  students: [stu('s1')], student: stu('s1'), mode: 'individual',
});
for (const hw of ['أكملت حل تمارين الواجب كلها', 'got all the homework exercises solved completely', 'alle Hausaufgabenübungen vollständig abgeschlossen gelöst']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أكملتش حل تمارين الواجب', 'did not get the homework exercises solved', 'die Hausaufgabenübungen nicht vollständig abgeschlossen gelöst']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R87/R86 phrases + already-working forms.
eq(normalizeRecordedToken('وصلتني فلوس الحصة كلها'), 'paid', 'neighbor R87 paid');
eq(normalizeRecordedToken('درس لايف عبر زوم ميتينج'), 'online', 'neighbor R87 online');
eq(normalizeRecordedToken('قبضت فلوس الحصة كلها'), 'paid', 'neighbor R86 paid');
eq(normalizeRecordedToken('درس لايف عبر ديسكورد'), 'online', 'neighbor R86 online');
eq(advanceDueDateByFrequency('2026-12-21', 'كل تمانية وسبعين شهر'), '2033-06-21', 'neighbor R87 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل سبعة وسبعين شهر'), '2033-05-21', 'neighbor R86 frequency');
const lek = (s: string) => [...s].map((ch) => String.fromCodePoint(0x17F0 + Number(ch))).join('');
eq(normalizeDateToISO(`${lek('21')}/${lek('12')}/${lek('2026')}`), '2026-12-21', 'neighbor R87 Khmer Lek numerals');
const hangzhou = (s: string) => [...s].map((ch) => String.fromCodePoint(0x3021 + Number(ch) - 1)).join('');
eq(normalizeDateToISO(`${hangzhou('21')}/${hangzhou('12')}/${hangzhou('2111')}`), '2111-12-21', 'neighbor R86 Hangzhou numerals');
eq(buildPaymentMethodLines({ instaPayId: 'type your etisalat cash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor etisalat cash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your vodafonecash number here', phone: '01001234567' } as any).length, 1, 'neighbor R87 vodafonecash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your orangecash number here', phone: '01001234567' } as any).length, 1, 'neighbor R86 orangecash placeholder suppressed');
eq(cardHw('أنهيت حل تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R87 homework');
eq(cardHw('أنجزت حل تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R86 homework');
eq(cardHw('أكملت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor homework without حل');
eq(getSignedTransactionAmount({ type: 'دخل بيع التدريبات', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R87 finance');
eq(getSignedTransactionAmount({ type: 'دخل بيع الاختبارات', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R86 finance');

console.log(`review23Round88LessonsMoney: ${n} assertions passed`);
