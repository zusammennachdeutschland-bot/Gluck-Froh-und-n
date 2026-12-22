/** Review23 round110 LESSONS/MONEY.
 * Fresh beyond R109: قبضت مبلغ الورشة/الدورة التدريبية
 * كاملا kin variants re-billed (قبضت/استلمت مبلغ المؤتمر
 * التدريبي/الملتقى التدريبي كاملا, collected/received
 * the training conference/forum amount fully/completely,
 * Trainingskonferenz-/Trainingsforumbeitrag vollständig
 * bekommen fresh; Konferenzbetrag already read —
 * neighbour), لسه فلوس الحصة ما اترتبتليش/ما اتنظمتليش
 * خالص kin owing (لسه فلوس الحصة/الدرس ما اتهيأتليش/ما
 * اتجهزتليش خالص, session+lesson money has still not
 * been prepared/readied for me at all, Sitzungs-+
 * Stundengeld ist bei mir noch gar nicht vorbereitet/
 * bereitgestellt worden fresh), دفع واحد وأربعين تمن
 * الحصة بس/paid a forty-first of the lesson price/nur
 * ein Einundvierzigstel des Stundenpreises bezahlt
 * partial, حضر من لحظة بداية الورشة التدريبية/present
 * from the moment the training workshop started/ab dem
 * Moment des Trainingsworkshopstarts anwesend present,
 * ما حضرش الورشة التدريبية النهاردة خالص/did not attend
 * the training workshop at all today/war überhaupt nicht
 * beim heutigen Trainingsworkshop absent, درس لايف عبر
 * موج variants (حصة لايف عبر/درس مباشر عبر/درس لايف على
 * موج, live/online lesson via moj/moj app, Live-/Online-
 * Stunde über Moj/Moj App) platform (سناك فيديو/
 * SnackVideo already read — neighbour), وجاهية/حضوري في
 * مقر المدرسة الكرواتية/الصربية, face to face at the
 * croatian/serbian school, Präsenz in der kroatischen/
 * serbischen Schule offline, اتبدل/اتغير من جدول الحصص
 * cancelled (اتبدل/اتغير من الجدول/was swapped/changed
 * off the schedule/aus dem Stundenplan ausgetauscht/
 * geändert worden fresh; اتنقل/اترحل kin already read —
 * neighbour), دورة تدريبية مجانية تماما/completely/
 * wholly free training course, völlig/gänzlich
 * kostenloser Trainingskurs exempt (ورشة تدريبية مجانية
 * تماما and EN/DE workshop already read — swapped),
 * uncovered numeral kin: Suzhou tens + Buginese/TaiLe/
 * TaiTham/Balinese/Sundanese/Lepcha/KayahLi ones
 * composites (date+label dropped the tens to a wrong day
 * or read ''; 〺+buginese-nine thirty-nine out-of-range,
 * 百 hundred, Roman Ⅻ and fraction glyphs stay invalid
 * — Roman/acrophonic non-positional ruled, fraction
 * partial stays partial), كل مائة وواحد شهر/مائة يوم/ستة
 * وتلاتين سنة وست شهور frequencies advancing monthly
 * (كل مية يوم already read — neighbour), finance
 * categories (عوائد بيع الروايات الصوتية/audio novel
 * sales revenue/Einnahmen aus Verkauf von Hörromanen
 * income, تكاليف شراء المطارق/hammer purchase costs/
 * Ausgaben für Hammeranschaffung expense) signing 0,
 * joined yottacash/yotta-money placeholders reaching
 * parents (spaced yotta cash and يوتا كاش/يوتا موني kin
 * too; zettacash kin already read — neighbour),
 * homework تفوقت في/تميزت في تمارين الواجب كلها/excelled
 * in/outperformed in all the homework exercises
 * completely/in allen Hausaufgabenübungen gänzlich
 * übertroffen + ما تفوقتش في/ما تميزتش في تمارين الواجب/
 * have not outperformed in all the homework exercises
 * completely/nicht in allen Hausaufgabenübungen gänzlich
 * übertroffen.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round110LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ المؤتمر التدريبي كاملا', 'استلمت مبلغ المؤتمر التدريبي كاملا', 'قبضت مبلغ الملتقى التدريبي كاملا', 'استلمت مبلغ الملتقى التدريبي كاملا', 'collected the training conference amount fully', 'received the training conference amount completely', 'collected the training forum amount fully', 'received the training forum amount completely', 'Trainingskonferenzbetrag vollständig bekommen', 'Trainingsforumbeitrag vollständig bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتهيأتليش خالص', 'لسه فلوس الدرس ما اتهيأتليش خالص', 'لسه فلوس الحصة ما اتجهزتليش خالص', 'لسه فلوس الدرس ما اتجهزتليش خالص', 'session money has still not been prepared for me at all', 'lesson money has still not been readied for me at all', 'Sitzungsgeld ist bei mir noch gar nicht vorbereitet worden', 'Stundengeld ist bei mir noch gar nicht bereitgestellt worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع واحد وأربعين تمن الحصة بس', 'paid a forty-first of the lesson price', 'nur ein Einundvierzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية الورشة التدريبية', 'present from the moment the training workshop started', 'ab dem Moment des Trainingsworkshopstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش الورشة التدريبية النهاردة خالص', 'did not attend the training workshop at all today', 'war überhaupt nicht beim heutigen Trainingsworkshop']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر موج', 'حصة لايف عبر موج', 'درس مباشر عبر موج', 'درس لايف على موج', 'live lesson via moj', 'online lesson via moj app', 'Live-Stunde über Moj', 'Online-Stunde über Moj App']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة الكرواتية', 'حضوري في مقر المدرسة الكرواتية', 'face to face at the croatian school', 'Präsenz in der kroatischen Schule', 'وجاهية في مقر المدرسة الصربية', 'حضوري في مقر المدرسة الصربية', 'face to face at the serbian school', 'Präsenz in der serbischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتبدل من جدول الحصص', 'اتبدل من الجدول', 'was swapped off the schedule', 'aus dem Stundenplan ausgetauscht worden', 'اتغير من جدول الحصص', 'اتغير من الجدول', 'was changed off the schedule', 'aus dem Stundenplan geändert worden']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['دورة تدريبية مجانية تماما', 'completely free training course', 'wholly free training course', 'völlig kostenloser Trainingskurs', 'gänzlich kostenloser Trainingskurs']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('ورشة تدريبية مجانية تماما'), 'exempted', 'neighbor ورشة تدريبية مجانية already read');

// --- 4. Suzhou tens + Buginese/TaiLe/TaiTham/Balinese/Sundanese/Lepcha/KayahLi ones composite numeral kin.
const cp = (c: number) => String.fromCodePoint(c);
const NUM_CASES: Array<[string, string, string]> = [
  ['suzhou-ten buginese-one day', `〸${cp(0x1A01)}/12/2026`, '2026-12-11'],
  ['suzhou-ten taile-one day', `〸${cp(0x1951)}/12/2026`, '2026-12-11'],
  ['suzhou-ten taitham-one day', `〸${cp(0x1A41)}/12/2026`, '2026-12-11'],
  ['suzhou-ten balinese-one day', `〸${cp(0x1B01)}/12/2026`, '2026-12-11'],
  ['suzhou-ten sundanese-one day', `〸${cp(0x1B81)}/12/2026`, '2026-12-11'],
  ['suzhou-ten lepcha-one day', `〸${cp(0x1C01)}/12/2026`, '2026-12-11'],
  ['suzhou-ten kayahli-one day', `〸${cp(0xA921)}/12/2026`, '2026-12-11'],
  ['suzhou-ten kayahli-two day', `〸${cp(0xA922)}/12/2026`, '2026-12-12'],
  ['suzhou-twenty buginese-one day', `〹${cp(0x1A01)}/12/2026`, '2026-12-21'],
  ['suzhou-thirty taile-one day', `〺${cp(0x1951)}/12/2026`, '2026-12-31'],
  ['suzhou-ten taitham-two month', `21/〸${cp(0x1A42)}/2026`, '2026-12-21'],
  ['suzhou-ten balinese-one month', `21/〸${cp(0x1B01)}/2026`, '2026-11-21'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`〺${cp(0x1A09)}/12/2026`), '', 'date suzhou-thirty buginese-nine stays invalid');
eq(extractLessonLabelIsoDate(`حصة 〺${cp(0x1A09)}/12/2026`), '', 'label suzhou-thirty buginese-nine stays invalid');
eq(normalizeDateToISO('百/2/2026'), '', 'date cjk hundred stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل مائة وواحد شهر', '2035-05-21', 0.99],
  ['every one hundred one months', '2035-05-21', 0.99],
  ['alle einhunderteins Monate', '2035-05-21', 0.99],
  ['كل مائة يوم', '2027-03-31', 30],
  ['every one hundred days', '2027-03-31', 30],
  ['alle einhundert Tage', '2027-03-31', 30],
  ['كل ستة وتلاتين سنة وست شهور', '2063-06-21', 0.23],
  ['every thirty-six years and six months', '2063-06-21', 0.23],
  ['alle sechsunddreißig Jahre und sechs Monate', '2063-06-21', 0.23],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['عوائد بيع الروايات الصوتية', 'audio novel sales revenue', 'Einnahmen aus Verkauf von Hörromanen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['تكاليف شراء المطارق', 'hammer purchase costs', 'Ausgaben für Hammeranschaffung'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your yottacash number here', 'write your yottacash number here', 'add your yottacash number please', 'yottacash nummer hier eintragen', 'سجل رقم يوتا كاش هنا', 'ضيف رقم يوتا كاش لو سمحت', 'سجل رقم يوتاكاش هنا', 'ضيف رقم يوتاكاش لو سمحت', 'yottacash number goes here', 'type your yotta cash number here', 'write your yotta cash number here', 'add your yotta cash number please', 'yotta cash nummer hier eintragen', 'yotta cash number goes here', 'type your yotta money number here', 'write your yotta money number here', 'add your yotta money number please', 'yotta money nummer hier eintragen', 'سجل رقم يوتا موني هنا', 'ضيف رقم يوتا موني لو سمحت', 'yotta money number goes here']) {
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
for (const hw of ['تفوقت في تمارين الواجب كلها', 'تميزت في تمارين الواجب كلها', 'excelled in all the homework exercises completely', 'outperformed in all the homework exercises completely', 'in allen Hausaufgabenübungen gänzlich übertroffen']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما تفوقتش في تمارين الواجب', 'ما تميزتش في تمارين الواجب', 'have not outperformed in all the homework exercises completely', 'nicht in allen Hausaufgabenübungen gänzlich übertroffen']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R109/R108 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ الورشة التدريبية كاملا'), 'paid', 'neighbor R109 paid');
eq(normalizeRecordedToken('قبضت مبلغ الحصة التدريبية كاملا'), 'paid', 'neighbor R108 paid');
eq(normalizeRecordedToken('Konferenzbetrag vollständig bekommen'), 'paid', 'neighbor konferenzbetrag already read');
eq(normalizeRecordedToken('جلسة مجانية تماما'), 'exempted', 'neighbor R108 exempt');
eq(normalizeRecordedToken('درس لايف عبر سناك فيديو'), 'online', 'neighbor R109 online');
eq(normalizeRecordedToken('درس لايف عبر لايكي'), 'online', 'neighbor R108 online');
eq(normalizeRecordedToken('اتنقل من جدول الحصص'), 'cancelled', 'neighbor R109 cancelled');
eq(normalizeRecordedToken('اتزاح من جدول الحصص'), 'cancelled', 'neighbor R108 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مية يوم'), '2027-03-31', 'neighbor مية يوم frequency already read');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة شهر'), '2035-04-21', 'neighbor R109 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل تسعة وتسعين شهر'), '2035-03-21', 'neighbor R108 frequency');
eq(normalizeDateToISO(`〸${cp(0xA931)}/12/2026`), '2026-12-11', 'neighbor R109 suzhou rejang numerals');
eq(extractLessonLabelIsoDate(`حصة 〸${cp(0xA931)}/12/2026`), '2026-12-11', 'neighbor R109 suzhou rejang label');
eq(normalizeDateToISO(`〸${cp(0x16E81)}/12/2026`), '2026-12-11', 'neighbor R108 suzhou medefaidrin numerals');
eq(extractLessonLabelIsoDate(`حصة 〸${cp(0x16E81)}/12/2026`), '2026-12-11', 'neighbor R108 suzhou medefaidrin label');
eq(buildPaymentMethodLines({ instaPayId: 'type your zettacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R109 zettacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your exacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R108 exacash placeholder suppressed');
eq(cardHw('برعت في تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R109 homework');
eq(cardHw('أتقنت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R108 homework');
eq(getSignedTransactionAmount({ type: 'دخل بيع القصائد الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R109 finance');
eq(getSignedTransactionAmount({ type: 'دخل بيع الأناشيد الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R108 finance');

console.log(`review23Round110LessonsMoney: ${n} assertions passed`);
