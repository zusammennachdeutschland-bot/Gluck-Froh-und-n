/** Review23 round120 LESSONS/MONEY.
 * Fresh beyond R119 (checklist R118+R119 deduped; every
 * group probe-failed before the fix, already-read forms
 * swapped out): قبضت مبلغ الملتقى/المنتدى الوعظي كاملا
 * kin variants re-billed (قبضت/استلمت مبلغ الملتقى/
 * المنتدى الوعظي كاملا, collected/received the homiletic
 * gathering/forum amount fully/completely,
 * Homiletiktreffenbeitrag/homiletischer Forumsbeitrag
 * vollständig bekommen fresh), لسه فلوس الحصة ما
 * اتلألأتليش/ما اتبرقتليش خالص kin owing (لسه فلوس
 * الحصة/الدرس ما اتلألأتليش/ما اتبرقتليش خالص, session+
 * lesson money has still not glittered/flashed for me at
 * all, Sitzungs-+Stundengeld ist bei mir noch gar nicht
 * aufgeglitzert/aufgefunkelt worden fresh), دفع واحد
 * وخمسين تمن الحصة بس/paid a fifty-first of the lesson
 * price/nur ein Einundfünfzigstel des Stundenpreises
 * bezahlt partial, حضر من لحظة بداية المؤتمر/الملتقى
 * الوعظي + حضر بداية الندوة الوعظية/present from the
 * moment the homiletic conference/gathering started/ab
 * dem Moment des homiletischen Konferenzstarts/
 * Homiletiktreffenstarts anwesend present, ما حضرش
 * المؤتمر/الملتقى الوعظي النهاردة خالص/did not attend
 * the homiletic conference/gathering at all today/war
 * überhaupt nicht bei der heutigen homiletischen
 * Konferenz/dem heutigen Homiletiktreffen absent, درس
 * لايف عبر برايت كوف variants (حصة لايف عبر/درس مباشر
 * عبر/درس لايف على برايت كوف, live/online lesson via
 * brightcove/brightcove app, Live-/Online-Stunde über
 * Brightcove/Brightcove App) platform (داكاست/dacast
 * already read — neighbour), وجاهية/حضوري في مقر
 * المدرسة البروناوية/الكمبودية, face to face at the
 * bruneian/cambodian school, Präsenz in der
 * bruneiischen/kambodschanischen Schule offline, اتشفط/
 * اتنفض من جدول الحصص cancelled (اتشفط/اتشفطت/اتنفض/
 * اتنفضت من الجدول/was vacuumed/shaken off the schedule/
 * aus dem Stundenplan abgesaugt/abgeschüttelt worden
 * fresh), ملتقى/منتدى وعظي مجاني تماما, completely/
 * wholly free homiletic gathering/forum, völlig
 * kostenloses Homiletiktreffen/gänzlich kostenloses
 * homiletisches Forum exempt (ندوة وعظية مجانية تماما
 * already read — neighbour), uncovered numeral kin:
 * Brahmi tens (U+1105B-1105D = 10/20/30) + Brahmi ones
 * (U+11052-1105A = 1-9) composites (date read '', label
 * dropped the tens to 01/02/06, month read ''; standalone
 * Brahmi tens/ones already read), thirty+six out-of-range,
 * Greek acrophonic one, Roman Ⅻ and fraction glyphs stay
 * invalid — Roman/acrophonic non-positional ruled,
 * fraction partial stays partial), كل مائة وأحد عشر شهر/
 * مائة وعشرة يوم/ستة وأربعين سنة وست شهور frequencies
 * advancing monthly (كل مائة وعشرة شهر already read —
 * neighbour), finance categories (عوائد بيع الروايات
 * الرومانسية/romance novel sales revenue/Einnahmen aus
 * Verkauf von Liebesromanen income, تكاليف شراء المقصات/
 * scissors purchase costs/Ausgaben für
 * Scherenanschaffung expense) signing 0 (عوائد بيع
 * الروايات التاريخية already read, تكاليف شراء المشابك
 * already signed — swapped), joined octacash/octa-money
 * placeholders reaching parents (spaced octa cash and
 * أوكتا كاش/أوكتا موني kin too; heptacash kin already
 * read — neighbour), homework انتصبت في/استوت في تمارين
 * الواجب كلها/stood erect/became level in all the
 * homework exercises completely/in allen
 * Hausaufgabenübungen gänzlich aufgestanden/eben
 * geworden + ما انتصبتش في/ما استوتش في تمارين الواجب/
 * have not stood erect in all the homework exercises
 * completely/nicht in allen Hausaufgabenübungen gänzlich
 * aufgestanden (استقامت في تمارين الواجب also read —
 * انتصبت/استوت taken as the fresh pair).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round120LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ الملتقى الوعظي كاملا', 'استلمت مبلغ الملتقى الوعظي كاملا', 'قبضت مبلغ المنتدى الوعظي كاملا', 'استلمت مبلغ المنتدى الوعظي كاملا', 'collected the homiletic gathering amount fully', 'received the homiletic gathering amount completely', 'collected the homiletic forum amount fully', 'received the homiletic forum amount completely', 'Homiletiktreffenbeitrag vollständig bekommen', 'homiletischer Forumsbeitrag vollständig bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتلألأتليش خالص', 'لسه فلوس الدرس ما اتلألأتليش خالص', 'لسه فلوس الحصة ما اتبرقتليش خالص', 'لسه فلوس الدرس ما اتبرقتليش خالص', 'session money has still not glittered for me at all', 'lesson money has still not flashed for me at all', 'Sitzungsgeld ist bei mir noch gar nicht aufgeglitzert worden', 'Stundengeld ist bei mir noch gar nicht aufgefunkelt worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع واحد وخمسين تمن الحصة بس', 'paid a fifty-first of the lesson price', 'nur ein Einundfünfzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية المؤتمر الوعظي', 'حضر من لحظة بداية الملتقى الوعظي', 'حضر بداية الندوة الوعظية', 'present from the moment the homiletic conference started', 'present from the moment the homiletic gathering started', 'ab dem Moment des homiletischen Konferenzstarts anwesend', 'ab dem Moment des Homiletiktreffenstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش المؤتمر الوعظي النهاردة خالص', 'ما حضرش الملتقى الوعظي النهاردة خالص', 'did not attend the homiletic conference at all today', 'did not attend the homiletic gathering at all today', 'war überhaupt nicht bei der heutigen homiletischen Konferenz', 'war überhaupt nicht bei dem heutigen Homiletiktreffen']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر برايت كوف', 'حصة لايف عبر برايت كوف', 'درس مباشر عبر برايت كوف', 'درس لايف على برايت كوف', 'live lesson via brightcove', 'online lesson via brightcove app', 'Live-Stunde über Brightcove', 'Online-Stunde über Brightcove App']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة البروناوية', 'حضوري في مقر المدرسة البروناوية', 'face to face at the bruneian school', 'Präsenz in der bruneiischen Schule', 'وجاهية في مقر المدرسة الكمبودية', 'حضوري في مقر المدرسة الكمبودية', 'face to face at the cambodian school', 'Präsenz in der kambodschanischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتشفط من جدول الحصص', 'اتشفط من الجدول', 'was vacuumed off the schedule', 'aus dem Stundenplan abgesaugt worden', 'اتنفض من جدول الحصص', 'اتنفض من الجدول', 'was shaken off the schedule', 'aus dem Stundenplan abgeschüttelt worden', 'اتشفطت من جدول الحصص', 'اتنفضت من جدول الحصص']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['ملتقى وعظي مجاني تماما', 'منتدى وعظي مجاني تماما', 'completely free homiletic gathering', 'wholly free homiletic forum', 'völlig kostenloses Homiletiktreffen', 'gänzlich kostenloses homiletisches Forum']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('ندوة وعظية مجانية تماما'), 'exempted', 'neighbor ندوة وعظية مجانية already read');
eq(normalizeRecordedToken('درس لايف عبر داكاست'), 'online', 'neighbor داكاست already read (swapped)');

// --- 4. Brahmi tens + Brahmi ones composite numeral kin.
const cp = (c: number) => String.fromCodePoint(c);
const NUM_CASES: Array<[string, string, string]> = [
  ['brahmi-ten brahmi-one day', `${cp(0x1105B)}${cp(0x11052)}/12/2026`, '2026-12-11'],
  ['brahmi-ten brahmi-two day', `${cp(0x1105B)}${cp(0x11053)}/12/2026`, '2026-12-12'],
  ['brahmi-ten brahmi-three day', `${cp(0x1105B)}${cp(0x11054)}/12/2026`, '2026-12-13'],
  ['brahmi-ten brahmi-four day', `${cp(0x1105B)}${cp(0x11055)}/12/2026`, '2026-12-14'],
  ['brahmi-ten brahmi-five day', `${cp(0x1105B)}${cp(0x11056)}/12/2026`, '2026-12-15'],
  ['brahmi-ten brahmi-six day', `${cp(0x1105B)}${cp(0x11057)}/12/2026`, '2026-12-16'],
  ['brahmi-twenty brahmi-one day', `${cp(0x1105C)}${cp(0x11052)}/12/2026`, '2026-12-21'],
  ['brahmi-thirty brahmi-one day', `${cp(0x1105D)}${cp(0x11052)}/12/2026`, '2026-12-31'],
  ['brahmi-ten brahmi-two month', `21/${cp(0x1105B)}${cp(0x11053)}/2026`, '2026-12-21'],
  ['brahmi-ten brahmi-one month', `21/${cp(0x1105B)}${cp(0x11052)}/2026`, '2026-11-21'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${cp(0x1105D)}${cp(0x11057)}/12/2026`), '', 'date brahmi-thirty brahmi-six stays invalid');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x1105D)}${cp(0x11057)}/12/2026`), '', 'label brahmi-thirty brahmi-six stays invalid');
eq(normalizeDateToISO(`〸${cp(0x10142)}/12/2026`), '', 'date greek acrophonic one stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل مائة وأحد عشر شهر', '2036-03-21', 0.9],
  ['every one hundred eleven months', '2036-03-21', 0.9],
  ['alle einhundertelf Monate', '2036-03-21', 0.9],
  ['كل مائة وعشرة يوم', '2027-04-10', 27.27],
  ['every one hundred ten days', '2027-04-10', 27.27],
  ['alle einhundertzehn Tage', '2027-04-10', 27.27],
  ['كل ستة وأربعين سنة وست شهور', '2073-06-21', 0.18],
  ['every forty-six years and six months', '2073-06-21', 0.18],
  ['alle sechsundvierzig Jahre und sechs Monate', '2073-06-21', 0.18],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['عوائد بيع الروايات الرومانسية', 'romance novel sales revenue', 'Einnahmen aus Verkauf von Liebesromanen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['تكاليف شراء المقصات', 'scissors purchase costs', 'Ausgaben für Scherenanschaffung'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);
eq(getSignedTransactionAmount({ type: 'عوائد بيع الروايات التاريخية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor روايات تاريخية already read');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء المشابك', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor مشابك already signed (swapped)');

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your octacash number here', 'write your octacash number here', 'add your octacash number please', 'octacash nummer hier eintragen', 'سجل رقم أوكتا كاش هنا', 'ضيف رقم أوكتا كاش لو سمحت', 'سجل رقم أوكتاكاش هنا', 'ضيف رقم أوكتاكاش لو سمحت', 'octacash number goes here', 'type your octa cash number here', 'write your octa cash number here', 'add your octa cash number please', 'octa cash nummer hier eintragen', 'octa cash number goes here', 'type your octa money number here', 'write your octa money number here', 'add your octa money number please', 'octa money nummer hier eintragen', 'سجل رقم أوكتا موني هنا', 'ضيف رقم أوكتا موني لو سمحت', 'octa money number goes here']) {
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
for (const hw of ['انتصبت في تمارين الواجب كلها', 'استوت في تمارين الواجب كلها', 'stood erect in all the homework exercises completely', 'became level in all the homework exercises completely', 'in allen Hausaufgabenübungen gänzlich aufgestanden', 'in allen Hausaufgabenübungen gänzlich eben geworden']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما انتصبتش في تمارين الواجب', 'ما استوتش في تمارين الواجب', 'have not stood erect in all the homework exercises completely', 'nicht in allen Hausaufgabenübungen gänzlich aufgestanden']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R119/R118 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ الندوة الوعظية كاملا'), 'paid', 'neighbor R119 paid');
eq(normalizeRecordedToken('قبضت مبلغ الخطبة الوعظية كاملا'), 'paid', 'neighbor R118 paid');
eq(normalizeRecordedToken('ندوة وعظية مجانية تماما'), 'exempted', 'neighbor R119 exempt');
eq(normalizeRecordedToken('خطبة وعظية مجانية تماما'), 'exempted', 'neighbor R118 exempt');
eq(normalizeRecordedToken('درس لايف عبر داكاست'), 'online', 'neighbor R119 online');
eq(normalizeRecordedToken('درس لايف عبر مير كات'), 'online', 'neighbor R118 online');
eq(normalizeRecordedToken('اتكنس من جدول الحصص'), 'cancelled', 'neighbor R119 cancelled');
eq(normalizeRecordedToken('اتمحى من جدول الحصص'), 'cancelled', 'neighbor R118 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وعشرة شهر'), '2036-02-21', 'neighbor R119 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وتسعة شهر'), '2036-01-21', 'neighbor R118 frequency');
eq(normalizeDateToISO(`${cp(0x10110)}${cp(0x10107)}/12/2026`), '2026-12-11', 'neighbor R119 aegean numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x10110)}${cp(0x10107)}/12/2026`), '2026-12-11', 'neighbor R119 aegean label');
eq(normalizeDateToISO(`${cp(0x1372)}${cp(0x1369)}/12/2026`), '2026-12-11', 'neighbor R118 ethiopic numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x1372)}${cp(0x1369)}/12/2026`), '2026-12-11', 'neighbor R118 ethiopic label');
eq(buildPaymentMethodLines({ instaPayId: 'type your heptacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R119 heptacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your hexacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R118 hexacash placeholder suppressed');
eq(cardHw('استقامت في تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R119 homework');
eq(cardHw('شببت في تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R118 homework');
eq(getSignedTransactionAmount({ type: 'عوائد بيع الروايات التاريخية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R119 finance');
eq(getSignedTransactionAmount({ type: 'عوائد بيع الروايات البوليسية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R118 finance');

console.log(`review23Round120LessonsMoney: ${n} assertions passed`);
