/** Review23 round118 LESSONS/MONEY.
 * Fresh beyond R117: قبضت مبلغ الخطبة/الكلمة الوعظية
 * كاملا kin variants re-billed (قبضت/استلمت مبلغ
 * الخطبة/الكلمة الوعظية كاملا, collected/received the
 * homiletic sermon/address amount fully/completely,
 * Homiletikpredigtbeitrag/homiletischer
 * Ansprachenbeitrag vollständig bekommen fresh), لسه
 * فلوس الحصة ما اتنورتليش/ما اتضوتليش خالص kin owing
 * (لسه فلوس الحصة/الدرس ما اتنورتليش/ما اتضوتليش خالص,
 * session+lesson money has still not been lit up/
 * illuminated for me at all, Sitzungs-+Stundengeld ist
 * bei mir noch gar nicht erhellt/beleuchtet worden
 * fresh), دفع تسعة وأربعين تمن الحصة بس/paid a
 * forty-ninth of the lesson price/nur ein
 * Neunundvierzigstel des Stundenpreises bezahlt partial,
 * حضر من لحظة بداية الدرس الوعظي/المحاضرة الوعظية/
 * present from the moment the homiletic lesson/lecture
 * started/ab dem Moment des Homiletikstunden-/homileti-
 * schen Vorlesungsstarts anwesend present, ما حضرش
 * الدرس الوعظي/المحاضرة الوعظية النهاردة خالص/did not
 * attend the homiletic lesson/lecture at all today/war
 * überhaupt nicht bei der heutigen Homiletikstunde/
 * homiletischen Vorlesung absent, درس لايف عبر مير كات
 * variants (حصة لايف عبر/درس مباشر عبر/درس لايف على
 * مير كات, live/online lesson via meerkat/meerkat app,
 * Live-/Online-Stunde über Meerkat/Meerkat App)
 * platform (رستريم/Restream already read — neighbour),
 * وجاهية/حضوري في مقر المدرسة النبالية/السريلانكية,
 * face to face at the nepalese/sri lankan school,
 * Präsenz in der nepalesischen/sri-lankischen Schule
 * offline, اتمحى/اتطير من جدول الحصص cancelled
 * (اتمحى/اتمحت/اتطير/اتطيرت من الجدول/was erased/blown
 * off the schedule/aus dem Stundenplan ausradiert/
 * weggeblasen worden fresh), خطبة/كلمة وعظية مجانية
 * تماما, completely/wholly free homiletic sermon/
 * address, völlig/gänzlich kostenlose Homiletikpredigt/
 * homiletische Ansprache exempt (درس وعظي مجاني تماما
 * already read — neighbour), uncovered numeral kin:
 * Ethiopic tens (U+1372-1374 = 10/20/30) + Ethiopic
 * ones (U+1369-1371 = 1-9) composites (date read '',
 * label dropped the tens to 01/02/07; standalone
 * Ethiopic tens/ones already read), ፴+፮ out-of-range,
 * Greek acrophonic one, Roman Ⅻ and fraction glyphs
 * stay invalid — Roman/acrophonic non-positional ruled,
 * fraction partial stays partial), كل مائة وتسعة شهر/
 * مائة وثمانية يوم/أربعة وأربعين سنة وست شهور
 * frequencies advancing monthly (كل مائة وثمانية شهر
 * already read — neighbour), finance categories (عوائد
 * بيع الروايات البوليسية/detective novel sales revenue/
 * Einnahmen aus Verkauf von Kriminalromanen income,
 * تكاليف شراء الشرائط/ribbon purchase costs/Ausgaben
 * für Bandanschaffung expense) signing 0 (عوائد بيع
 * الروايات المصورة already read — swapped), joined
 * hexacash/hexa-money placeholders reaching parents
 * (spaced hexa cash and هيكسا كاش/هيكسا موني kin too;
 * pentacash kin already read — neighbour), homework
 * شببت في/كبرت في تمارين الواجب كلها/grew tall/bigger
 * in all the homework exercises completely/in allen
 * Hausaufgabenübungen gänzlich groß geworden/
 * herangewachsen + ما شببتش في/ما كبرتش في تمارين
 * الواجب/have not grown tall in all the homework
 * exercises completely/nicht in allen
 * Hausaufgabenübungen gänzlich groß geworden.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round118LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ الخطبة الوعظية كاملا', 'استلمت مبلغ الخطبة الوعظية كاملا', 'قبضت مبلغ الكلمة الوعظية كاملا', 'استلمت مبلغ الكلمة الوعظية كاملا', 'collected the homiletic sermon amount fully', 'received the homiletic sermon amount completely', 'collected the homiletic address amount fully', 'received the homiletic address amount completely', 'Homiletikpredigtbeitrag vollständig bekommen', 'homiletischer Ansprachenbeitrag vollständig bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتنورتليش خالص', 'لسه فلوس الدرس ما اتنورتليش خالص', 'لسه فلوس الحصة ما اتضوتليش خالص', 'لسه فلوس الدرس ما اتضوتليش خالص', 'session money has still not been lit up for me at all', 'lesson money has still not been illuminated for me at all', 'Sitzungsgeld ist bei mir noch gar nicht erhellt worden', 'Stundengeld ist bei mir noch gar nicht beleuchtet worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع تسعة وأربعين تمن الحصة بس', 'paid a forty-ninth of the lesson price', 'nur ein Neunundvierzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية الدرس الوعظي', 'حضر من لحظة بداية المحاضرة الوعظية', 'present from the moment the homiletic lesson started', 'present from the moment the homiletic lecture started', 'ab dem Moment des Homiletikstundenstarts anwesend', 'ab dem Moment des homiletischen Vorlesungsstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش الدرس الوعظي النهاردة خالص', 'ما حضرش المحاضرة الوعظية النهاردة خالص', 'did not attend the homiletic lesson at all today', 'did not attend the homiletic lecture at all today', 'war überhaupt nicht bei der heutigen Homiletikstunde', 'war überhaupt nicht bei der heutigen homiletischen Vorlesung']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر مير كات', 'حصة لايف عبر مير كات', 'درس مباشر عبر مير كات', 'درس لايف على مير كات', 'live lesson via meerkat', 'online lesson via meerkat app', 'Live-Stunde über Meerkat', 'Online-Stunde über Meerkat App']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة النبالية', 'حضوري في مقر المدرسة النبالية', 'face to face at the nepalese school', 'Präsenz in der nepalesischen Schule', 'وجاهية في مقر المدرسة السريلانكية', 'حضوري في مقر المدرسة السريلانكية', 'face to face at the sri lankan school', 'Präsenz in der sri-lankischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتمحى من جدول الحصص', 'اتمحى من الجدول', 'was erased off the schedule', 'aus dem Stundenplan ausradiert worden', 'اتطير من جدول الحصص', 'اتطير من الجدول', 'was blown off the schedule', 'aus dem Stundenplan weggeblasen worden', 'اتمحت من جدول الحصص', 'اتطيرت من جدول الحصص']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['خطبة وعظية مجانية تماما', 'كلمة وعظية مجانية تماما', 'completely free homiletic sermon', 'wholly free homiletic address', 'völlig kostenlose Homiletikpredigt', 'gänzlich kostenlose homiletische Ansprache']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('درس وعظي مجاني تماما'), 'exempted', 'neighbor درس وعظي مجاني already read');
eq(normalizeRecordedToken('موعظة مجانية تماما'), 'exempted', 'neighbor موعظة مجانية already read');

// --- 4. Ethiopic tens + Ethiopic ones composite numeral kin.
const cp = (c: number) => String.fromCodePoint(c);
const NUM_CASES: Array<[string, string, string]> = [
  ['ethiopic-ten ethiopic-one day', `${cp(0x1372)}${cp(0x1369)}/12/2026`, '2026-12-11'],
  ['ethiopic-ten ethiopic-two day', `${cp(0x1372)}${cp(0x136A)}/12/2026`, '2026-12-12'],
  ['ethiopic-ten ethiopic-three day', `${cp(0x1372)}${cp(0x136B)}/12/2026`, '2026-12-13'],
  ['ethiopic-ten ethiopic-four day', `${cp(0x1372)}${cp(0x136C)}/12/2026`, '2026-12-14'],
  ['ethiopic-ten ethiopic-five day', `${cp(0x1372)}${cp(0x136D)}/12/2026`, '2026-12-15'],
  ['ethiopic-ten ethiopic-six day', `${cp(0x1372)}${cp(0x136E)}/12/2026`, '2026-12-16'],
  ['ethiopic-twenty ethiopic-one day', `${cp(0x1373)}${cp(0x1369)}/12/2026`, '2026-12-21'],
  ['ethiopic-thirty ethiopic-one day', `${cp(0x1374)}${cp(0x1369)}/12/2026`, '2026-12-31'],
  ['ethiopic-ten ethiopic-two month', `21/${cp(0x1372)}${cp(0x136A)}/2026`, '2026-12-21'],
  ['ethiopic-ten ethiopic-one month', `21/${cp(0x1372)}${cp(0x1369)}/2026`, '2026-11-21'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${cp(0x1374)}${cp(0x136E)}/12/2026`), '', 'date ethiopic-thirty ethiopic-six stays invalid');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x1374)}${cp(0x136E)}/12/2026`), '', 'label ethiopic-thirty ethiopic-six stays invalid');
eq(normalizeDateToISO(`〸${cp(0x10142)}/12/2026`), '', 'date greek acrophonic one stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل مائة وتسعة شهر', '2036-01-21', 0.92],
  ['every one hundred nine months', '2036-01-21', 0.92],
  ['alle einhundertneun Monate', '2036-01-21', 0.92],
  ['كل مائة وثمانية يوم', '2027-04-08', 27.78],
  ['every one hundred eight days', '2027-04-08', 27.78],
  ['alle einhundertacht Tage', '2027-04-08', 27.78],
  ['كل أربعة وأربعين سنة وست شهور', '2071-06-21', 0.19],
  ['every forty-four years and six months', '2071-06-21', 0.19],
  ['alle vierundvierzig Jahre und sechs Monate', '2071-06-21', 0.19],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['عوائد بيع الروايات البوليسية', 'detective novel sales revenue', 'Einnahmen aus Verkauf von Kriminalromanen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['تكاليف شراء الشرائط', 'ribbon purchase costs', 'Ausgaben für Bandanschaffung'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);
eq(getSignedTransactionAmount({ type: 'عوائد بيع الروايات المصورة', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor روايات مصورة already read');

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your hexacash number here', 'write your hexacash number here', 'add your hexacash number please', 'hexacash nummer hier eintragen', 'سجل رقم هيكسا كاش هنا', 'ضيف رقم هيكسا كاش لو سمحت', 'سجل رقم هيكساكاش هنا', 'ضيف رقم هيكساكاش لو سمحت', 'hexacash number goes here', 'type your hexa cash number here', 'write your hexa cash number here', 'add your hexa cash number please', 'hexa cash nummer hier eintragen', 'hexa cash number goes here', 'type your hexa money number here', 'write your hexa money number here', 'add your hexa money number please', 'hexa money nummer hier eintragen', 'سجل رقم هيكسا موني هنا', 'ضيف رقم هيكسا موني لو سمحت', 'hexa money number goes here']) {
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
for (const hw of ['شببت في تمارين الواجب كلها', 'كبرت في تمارين الواجب كلها', 'grew tall in all the homework exercises completely', 'grew bigger in all the homework exercises completely', 'in allen Hausaufgabenübungen gänzlich groß geworden', 'in allen Hausaufgabenübungen gänzlich herangewachsen']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما شببتش في تمارين الواجب', 'ما كبرتش في تمارين الواجب', 'have not grown tall in all the homework exercises completely', 'nicht in allen Hausaufgabenübungen gänzlich groß geworden']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R117/R116 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ الدرس الوعظي كاملا'), 'paid', 'neighbor R117 paid');
eq(normalizeRecordedToken('قبضت مبلغ الكلمة التدريبية كاملا'), 'paid', 'neighbor R116 paid');
eq(normalizeRecordedToken('موعظة مجانية تماما'), 'exempted', 'neighbor R117 exempt');
eq(normalizeRecordedToken('كلمة تدريبية مجانية تماما'), 'exempted', 'neighbor R116 exempt');
eq(normalizeRecordedToken('درس لايف عبر رستريم'), 'online', 'neighbor R117 online');
eq(normalizeRecordedToken('درس لايف عبر ستريم يارد'), 'online', 'neighbor R116 online');
eq(normalizeRecordedToken('اتقتلع من جدول الحصص'), 'cancelled', 'neighbor R117 cancelled');
eq(normalizeRecordedToken('اتنزع من جدول الحصص'), 'cancelled', 'neighbor R116 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وثمانية شهر'), '2035-12-21', 'neighbor R117 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وسبعة شهر'), '2035-11-21', 'neighbor R116 frequency');
eq(normalizeDateToISO(`〸${cp(0xE0031)}/12/2026`), '2026-12-11', 'neighbor R117 suzhou tag numerals');
eq(extractLessonLabelIsoDate(`حصة 〸${cp(0xE0031)}/12/2026`), '2026-12-11', 'neighbor R117 suzhou tag label');
eq(normalizeDateToISO(`〸${cp(0xA8E1)}/12/2026`), '2026-12-11', 'neighbor R116 suzhou devanagari numerals');
eq(extractLessonLabelIsoDate(`حصة 〸${cp(0xA8E1)}/12/2026`), '2026-12-11', 'neighbor R116 suzhou devanagari label');
eq(buildPaymentMethodLines({ instaPayId: 'type your pentacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R117 pentacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your quadcash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R116 quadcash placeholder suppressed');
eq(cardHw('ترعرعت في تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R117 homework');
eq(cardHw('تفتحت في تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R116 homework');
eq(getSignedTransactionAmount({ type: 'عوائد بيع الروايات المصورة', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R117 finance');
eq(getSignedTransactionAmount({ type: 'عوائد بيع القصص الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R116 finance');

console.log(`review23Round118LessonsMoney: ${n} assertions passed`);
