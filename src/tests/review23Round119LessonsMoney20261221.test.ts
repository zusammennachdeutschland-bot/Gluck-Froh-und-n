/** Review23 round119 LESSONS/MONEY.
 * Fresh beyond R118: قبضت مبلغ الندوة/المؤتمر الوعظي
 * كاملا kin variants re-billed (قبضت/استلمت مبلغ
 * الندوة الوعظية/المؤتمر الوعظي كاملا, collected/received
 * the homiletic symposium/conference amount fully/
 * completely, Homiletiksymposiumsbeitrag/homiletischer
 * Konferenzbeitrag vollständig bekommen fresh), لسه
 * فلوس الحصة ما اتوهجتليش/ما اتألقتليش خالص kin owing
 * (لسه فلوس الحصة/الدرس ما اتوهجتليش/ما اتألقتليش خالص,
 * session+lesson money has still not glowed/sparkled for
 * me at all, Sitzungs-+Stundengeld ist bei mir noch gar
 * nicht aufgeleuchtet/aufgeblitzt worden fresh), دفع
 * خمسين تمن الحصة بس/paid a fiftieth of the lesson
 * price/nur ein Fünfzigstel des Stundenpreises bezahlt
 * partial, حضر من لحظة بداية الخطبة/الندوة الوعظية/
 * present from the moment the homiletic sermon/symposium
 * started/ab dem Moment des Homiletikpredigtstarts/
 * homiletischen Symposiumsstarts anwesend present, ما
 * حضرش الخطبة/الندوة الوعظية النهاردة خالص/did not
 * attend the homiletic sermon/symposium at all today/war
 * überhaupt nicht bei der heutigen Homiletikpredigt/dem
 * heutigen homiletischen Symposium absent, درس لايف عبر
 * داكاست variants (حصة لايف عبر/درس مباشر عبر/درس لايف
 * على داكاست, live/online lesson via dacast/dacast app,
 * Live-/Online-Stunde über Dacast/Dacast App) platform
 * (مير كات/meerkat already read — neighbour; فيميو لايف
 * Arabic already read, swapped), وجاهية/حضوري في مقر
 * المدرسة البوتانية/المالديفية, face to face at the
 * bhutanese/maldivian school, Präsenz in der
 * bhutanischen/maledivischen Schule offline, اتكنس/
 * اتجرف من جدول الحصص cancelled (اتكنس/اتكنست/اتجرف/
 * اتجرفت من الجدول/was swept/washed off the schedule/aus
 * dem Stundenplan weggefegt/weggespült worden fresh),
 * ندوة وعظية مجانية تماما/مؤتمر وعظي مجاني تماما,
 * completely/wholly free homiletic symposium/conference,
 * völlig kostenlose Homiletiktagung/gänzlich kostenloser
 * homiletischer Kongress exempt (خطبة وعظية مجانية
 * تماما already read — neighbour), uncovered numeral
 * kin: Aegean tens (U+10110-10112 = 10/20/30) + Aegean
 * ones (U+10107-1010F = 1-9) composites (date+label
 * dropped the tens to 01/02/06, month read ''; standalone
 * Aegean tens/ones already read), thirty+six out-of-range,
 * Greek acrophonic one, Roman Ⅻ and fraction glyphs stay
 * invalid — Roman/acrophonic non-positional ruled,
 * fraction partial stays partial), كل مائة وعشرة شهر/
 * مائة وتسعة يوم/خمسة وأربعين سنة وست شهور frequencies
 * advancing monthly (كل مائة وتسعة شهر already read —
 * neighbour), finance categories (عوائد بيع الروايات
 * التاريخية/historical novel sales revenue/Einnahmen aus
 * Verkauf von historischen Romanen income, تكاليف شراء
 * المشابك/paperclip purchase costs/Ausgaben für
 * Klammeranschaffung expense) signing 0 (عوائد بيع
 * الروايات البوليسية already read, تكاليف شراء الأزرار
 * already signed — swapped), joined heptacash/hepta-money
 * placeholders reaching parents (spaced hepta cash and
 * هيبتا كاش/هيبتا موني kin too; hexacash kin already read
 * — neighbour), homework استقامت في/اعتدلت في تمارين
 * الواجب كلها/straightened up/became upright in all the
 * homework exercises completely/in allen
 * Hausaufgabenübungen gänzlich aufgerichtet/gerade
 * geworden + ما استقامتش في/ما اعتدلتش في تمارين الواجب/
 * have not straightened up in all the homework exercises
 * completely/nicht in allen Hausaufgabenübungen gänzlich
 * aufgerichtet (نضبت في تمارين الواجب also read blank —
 * استقامت/اعتدلت taken as the fresh pair).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round119LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ الندوة الوعظية كاملا', 'استلمت مبلغ الندوة الوعظية كاملا', 'قبضت مبلغ المؤتمر الوعظي كاملا', 'استلمت مبلغ المؤتمر الوعظي كاملا', 'collected the homiletic symposium amount fully', 'received the homiletic symposium amount completely', 'collected the homiletic conference amount fully', 'received the homiletic conference amount completely', 'Homiletiksymposiumsbeitrag vollständig bekommen', 'homiletischer Konferenzbeitrag vollständig bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتوهجتليش خالص', 'لسه فلوس الدرس ما اتوهجتليش خالص', 'لسه فلوس الحصة ما اتألقتليش خالص', 'لسه فلوس الدرس ما اتألقتليش خالص', 'session money has still not glowed for me at all', 'lesson money has still not sparkled for me at all', 'Sitzungsgeld ist bei mir noch gar nicht aufgeleuchtet worden', 'Stundengeld ist bei mir noch gar nicht aufgeblitzt worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع خمسين تمن الحصة بس', 'paid a fiftieth of the lesson price', 'nur ein Fünfzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية الخطبة الوعظية', 'حضر من لحظة بداية الندوة الوعظية', 'present from the moment the homiletic sermon started', 'present from the moment the homiletic symposium started', 'ab dem Moment des Homiletikpredigtstarts anwesend', 'ab dem Moment des homiletischen Symposiumsstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش الخطبة الوعظية النهاردة خالص', 'ما حضرش الندوة الوعظية النهاردة خالص', 'did not attend the homiletic sermon at all today', 'did not attend the homiletic symposium at all today', 'war überhaupt nicht bei der heutigen Homiletikpredigt', 'war überhaupt nicht bei dem heutigen homiletischen Symposium']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر داكاست', 'حصة لايف عبر داكاست', 'درس مباشر عبر داكاست', 'درس لايف على داكاست', 'live lesson via dacast', 'online lesson via dacast app', 'Live-Stunde über Dacast', 'Online-Stunde über Dacast App']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة البوتانية', 'حضوري في مقر المدرسة البوتانية', 'face to face at the bhutanese school', 'Präsenz in der bhutanischen Schule', 'وجاهية في مقر المدرسة المالديفية', 'حضوري في مقر المدرسة المالديفية', 'face to face at the maldivian school', 'Präsenz in der maledivischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتكنس من جدول الحصص', 'اتكنس من الجدول', 'was swept off the schedule', 'aus dem Stundenplan weggefegt worden', 'اتجرف من جدول الحصص', 'اتجرف من الجدول', 'was washed off the schedule', 'aus dem Stundenplan weggespült worden', 'اتكنست من جدول الحصص', 'اتجرفت من جدول الحصص']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['ندوة وعظية مجانية تماما', 'مؤتمر وعظي مجاني تماما', 'completely free homiletic symposium', 'wholly free homiletic conference', 'völlig kostenlose Homiletiktagung', 'gänzlich kostenloser homiletischer Kongress']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('خطبة وعظية مجانية تماما'), 'exempted', 'neighbor خطبة وعظية مجانية already read');
eq(normalizeRecordedToken('درس لايف عبر فيميو لايف'), 'online', 'neighbor فيميو لايف already read (swapped)');

// --- 4. Aegean tens + Aegean ones composite numeral kin.
const cp = (c: number) => String.fromCodePoint(c);
const NUM_CASES: Array<[string, string, string]> = [
  ['aegean-ten aegean-one day', `${cp(0x10110)}${cp(0x10107)}/12/2026`, '2026-12-11'],
  ['aegean-ten aegean-two day', `${cp(0x10110)}${cp(0x10108)}/12/2026`, '2026-12-12'],
  ['aegean-ten aegean-three day', `${cp(0x10110)}${cp(0x10109)}/12/2026`, '2026-12-13'],
  ['aegean-ten aegean-four day', `${cp(0x10110)}${cp(0x1010A)}/12/2026`, '2026-12-14'],
  ['aegean-ten aegean-five day', `${cp(0x10110)}${cp(0x1010B)}/12/2026`, '2026-12-15'],
  ['aegean-ten aegean-six day', `${cp(0x10110)}${cp(0x1010C)}/12/2026`, '2026-12-16'],
  ['aegean-twenty aegean-one day', `${cp(0x10111)}${cp(0x10107)}/12/2026`, '2026-12-21'],
  ['aegean-thirty aegean-one day', `${cp(0x10112)}${cp(0x10107)}/12/2026`, '2026-12-31'],
  ['aegean-ten aegean-two month', `21/${cp(0x10110)}${cp(0x10108)}/2026`, '2026-12-21'],
  ['aegean-ten aegean-one month', `21/${cp(0x10110)}${cp(0x10107)}/2026`, '2026-11-21'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${cp(0x10112)}${cp(0x1010C)}/12/2026`), '', 'date aegean-thirty aegean-six stays invalid');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x10112)}${cp(0x1010C)}/12/2026`), '', 'label aegean-thirty aegean-six stays invalid');
eq(normalizeDateToISO(`〸${cp(0x10142)}/12/2026`), '', 'date greek acrophonic one stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل مائة وعشرة شهر', '2036-02-21', 0.91],
  ['every one hundred ten months', '2036-02-21', 0.91],
  ['alle einhundertzehn Monate', '2036-02-21', 0.91],
  ['كل مائة وتسعة يوم', '2027-04-09', 27.52],
  ['every one hundred nine days', '2027-04-09', 27.52],
  ['alle einhundertneun Tage', '2027-04-09', 27.52],
  ['كل خمسة وأربعين سنة وست شهور', '2072-06-21', 0.18],
  ['every forty-five years and six months', '2072-06-21', 0.18],
  ['alle fünfundvierzig Jahre und sechs Monate', '2072-06-21', 0.18],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['عوائد بيع الروايات التاريخية', 'historical novel sales revenue', 'Einnahmen aus Verkauf von historischen Romanen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['تكاليف شراء المشابك', 'paperclip purchase costs', 'Ausgaben für Klammeranschaffung'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);
eq(getSignedTransactionAmount({ type: 'عوائد بيع الروايات البوليسية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor روايات بوليسية already read');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء الأزرار', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor أزرار already signed (swapped)');

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your heptacash number here', 'write your heptacash number here', 'add your heptacash number please', 'heptacash nummer hier eintragen', 'سجل رقم هيبتا كاش هنا', 'ضيف رقم هيبتا كاش لو سمحت', 'سجل رقم هيبتاكاش هنا', 'ضيف رقم هيبتاكاش لو سمحت', 'heptacash number goes here', 'type your hepta cash number here', 'write your hepta cash number here', 'add your hepta cash number please', 'hepta cash nummer hier eintragen', 'hepta cash number goes here', 'type your hepta money number here', 'write your hepta money number here', 'add your hepta money number please', 'hepta money nummer hier eintragen', 'سجل رقم هيبتا موني هنا', 'ضيف رقم هيبتا موني لو سمحت', 'hepta money number goes here']) {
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
for (const hw of ['استقامت في تمارين الواجب كلها', 'اعتدلت في تمارين الواجب كلها', 'straightened up in all the homework exercises completely', 'became upright in all the homework exercises completely', 'in allen Hausaufgabenübungen gänzlich aufgerichtet', 'in allen Hausaufgabenübungen gänzlich gerade geworden']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما استقامتش في تمارين الواجب', 'ما اعتدلتش في تمارين الواجب', 'have not straightened up in all the homework exercises completely', 'nicht in allen Hausaufgabenübungen gänzlich aufgerichtet']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R118/R117 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ الخطبة الوعظية كاملا'), 'paid', 'neighbor R118 paid');
eq(normalizeRecordedToken('قبضت مبلغ الدرس الوعظي كاملا'), 'paid', 'neighbor R117 paid');
eq(normalizeRecordedToken('خطبة وعظية مجانية تماما'), 'exempted', 'neighbor R118 exempt');
eq(normalizeRecordedToken('موعظة مجانية تماما'), 'exempted', 'neighbor R117 exempt');
eq(normalizeRecordedToken('درس لايف عبر مير كات'), 'online', 'neighbor R118 online');
eq(normalizeRecordedToken('درس لايف عبر رستريم'), 'online', 'neighbor R117 online');
eq(normalizeRecordedToken('اتمحى من جدول الحصص'), 'cancelled', 'neighbor R118 cancelled');
eq(normalizeRecordedToken('اتقتلع من جدول الحصص'), 'cancelled', 'neighbor R117 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وتسعة شهر'), '2036-01-21', 'neighbor R118 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وثمانية شهر'), '2035-12-21', 'neighbor R117 frequency');
eq(normalizeDateToISO(`${cp(0x1372)}${cp(0x1369)}/12/2026`), '2026-12-11', 'neighbor R118 ethiopic numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x1372)}${cp(0x1369)}/12/2026`), '2026-12-11', 'neighbor R118 ethiopic label');
eq(normalizeDateToISO(`〸${cp(0xE0031)}/12/2026`), '2026-12-11', 'neighbor R117 suzhou tag numerals');
eq(extractLessonLabelIsoDate(`حصة 〸${cp(0xE0031)}/12/2026`), '2026-12-11', 'neighbor R117 suzhou tag label');
eq(buildPaymentMethodLines({ instaPayId: 'type your hexacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R118 hexacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your pentacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R117 pentacash placeholder suppressed');
eq(cardHw('شببت في تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R118 homework');
eq(cardHw('ترعرعت في تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R117 homework');
eq(getSignedTransactionAmount({ type: 'عوائد بيع الروايات البوليسية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R118 finance');
eq(getSignedTransactionAmount({ type: 'عوائد بيع الروايات المصورة', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R117 finance');

console.log(`review23Round119LessonsMoney: ${n} assertions passed`);
