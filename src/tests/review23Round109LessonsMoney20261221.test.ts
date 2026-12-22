/** Review23 round109 LESSONS/MONEY.
 * Fresh beyond R108: قبضت مبلغ الحصة/المحاضرة التدريبية
 * كاملا kin variants re-billed (قبضت/استلمت مبلغ الورشة
 * التدريبية/الدورة التدريبية كاملا, collected/received
 * the training workshop/course amount fully/completely,
 * Trainingsworkshop-/Trainingskursbetrag vollständig
 * bekommen fresh; Workshop-/Kursbetrag already read —
 * neighbour), لسه فلوس الحصة ما اتفهرستليش/ما اتبوبتليش
 * خالص kin owing (لسه فلوس الحصة/الدرس ما اترتبتليش/ما
 * اتنظمتليش خالص, session+lesson money has still not
 * been arranged/organized for me at all, Sitzungs-+
 * Stundengeld ist bei mir noch gar nicht geordnet/
 * organisiert worden fresh), دفع أربعين تمن الحصة بس/paid
 * a fortieth of the lesson price/nur ein Vierzigstel des
 * Stundenpreises bezahlt partial, حضر من لحظة بداية
 * الجلسة التدريبية/present from the moment the training
 * session started/ab dem Moment des
 * Trainingssitzungsstarts anwesend present, ما حضرش
 * الجلسة التدريبية النهاردة خالص/did not attend the
 * training session at all today/war überhaupt nicht bei
 * der heutigen Trainingssitzung absent, درس لايف عبر
 * سناك فيديو variants (حصة لايف عبر/درس مباشر عبر/درس
 * لايف على سناك فيديو, live/online lesson via
 * snackvideo/snack video, Live-/Online-Stunde über
 * SnackVideo/Snack Video) platform (لايكي/Likee already
 * read — neighbour), وجاهية/حضوري في مقر المدرسة
 * الليتوانية/السلوفينية, face to face at the
 * lithuanian/slovenian school, Präsenz in der
 * litauischen/slowenischen Schule offline, اتنقل/اترحل
 * من جدول الحصص cancelled (اتنقل/اترحل من الجدول/was
 * moved/relocated off the schedule/aus dem Stundenplan
 * verlegt/verlagert worden fresh; اتزاح/اتدفع kin already
 * read — neighbour), ورشة تدريبية مجانية تماما/
 * completely/wholly free training workshop, völlig/
 * gänzlich kostenloser Trainingsworkshop exempt (محاضرة
 * مجانية تماما and EN/DE lecture already read — swapped),
 * uncovered numeral kin: Suzhou tens + Rejang/Tagalog/
 * Hanunoo/Buhid/Tagbanwa/Rumi/Indic-Siyaq-alt/Ottoman-
 * Siyaq-alt ones composites (date+label dropped the tens
 * to a wrong day or read ''; 〺+rejang-nine thirty-nine
 * out-of-range, 百 hundred, Roman Ⅻ and fraction glyphs
 * stay invalid — Roman/acrophonic non-positional ruled,
 * fraction partial stays partial), كل مائة شهر/تسعة
 * وتسعين يوم/خمسة وتلاتين سنة وست شهور frequencies
 * advancing monthly (كل مية شهر already read — neighbour),
 * finance categories (دخل بيع القصائد الصوتية/audio poem
 * sales income/Einnahmen aus Verkauf von Hörgedichten
 * income, مصاريف شراء المناشير/saws purchase expenses/
 * Ausgaben für Sägenkauf expense) signing 0, joined
 * zettacash/zetta-money placeholders reaching parents
 * (spaced zetta cash and زيتا كاش/زيتا موني kin too;
 * exacash kin already read — neighbour), homework برعت
 * في/تمكنت من تمارين الواجب كلها/excelled at all the
 * homework exercises completely/in allen
 * Hausaufgabenübungen gänzlich geglänzt + ما برعتش في/ما
 * تمكنتش من تمارين الواجب/have not excelled at all the
 * homework exercises completely/nicht in allen
 * Hausaufgabenübungen gänzlich geglänzt.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round109LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ الورشة التدريبية كاملا', 'استلمت مبلغ الورشة التدريبية كاملا', 'قبضت مبلغ الدورة التدريبية كاملا', 'استلمت مبلغ الدورة التدريبية كاملا', 'collected the training workshop amount fully', 'received the training workshop amount completely', 'collected the training course amount fully', 'received the training course amount completely', 'Trainingsworkshopbetrag vollständig bekommen', 'Trainingskursbetrag vollständig bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اترتبتليش خالص', 'لسه فلوس الدرس ما اترتبتليش خالص', 'لسه فلوس الحصة ما اتنظمتليش خالص', 'لسه فلوس الدرس ما اتنظمتليش خالص', 'session money has still not been arranged for me at all', 'lesson money has still not been organized for me at all', 'Sitzungsgeld ist bei mir noch gar nicht geordnet worden', 'Stundengeld ist bei mir noch gar nicht organisiert worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع أربعين تمن الحصة بس', 'paid a fortieth of the lesson price', 'nur ein Vierzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية الجلسة التدريبية', 'present from the moment the training session started', 'ab dem Moment des Trainingssitzungsstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش الجلسة التدريبية النهاردة خالص', 'did not attend the training session at all today', 'war überhaupt nicht bei der heutigen Trainingssitzung']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر سناك فيديو', 'حصة لايف عبر سناك فيديو', 'درس مباشر عبر سناك فيديو', 'درس لايف على سناك فيديو', 'live lesson via snackvideo', 'online lesson via snack video', 'Live-Stunde über SnackVideo', 'Online-Stunde über Snack Video']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة الليتوانية', 'حضوري في مقر المدرسة الليتوانية', 'face to face at the lithuanian school', 'Präsenz in der litauischen Schule', 'وجاهية في مقر المدرسة السلوفينية', 'حضوري في مقر المدرسة السلوفينية', 'face to face at the slovenian school', 'Präsenz in der slowenischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتنقل من جدول الحصص', 'اتنقل من الجدول', 'was moved off the schedule', 'aus dem Stundenplan verlegt worden', 'اترحل من جدول الحصص', 'اترحل من الجدول', 'was relocated off the schedule', 'aus dem Stundenplan verlagert worden']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['ورشة تدريبية مجانية تماما', 'completely free training workshop', 'wholly free training workshop', 'völlig kostenloser Trainingsworkshop', 'gänzlich kostenloser Trainingsworkshop']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('محاضرة مجانية تماما'), 'exempted', 'neighbor محاضرة مجانية already read');

// --- 4. Suzhou tens + Rejang/Tagalog/Hanunoo/Buhid/Tagbanwa/Rumi/Siyaq-alt ones composite numeral kin.
const cp = (c: number) => String.fromCodePoint(c);
const NUM_CASES: Array<[string, string, string]> = [
  ['suzhou-ten rejang-one day', `〸${cp(0xA931)}/12/2026`, '2026-12-11'],
  ['suzhou-ten tagalog-one day', `〸${cp(0x1711)}/12/2026`, '2026-12-11'],
  ['suzhou-ten hanunoo-one day', `〸${cp(0x1731)}/12/2026`, '2026-12-11'],
  ['suzhou-ten buhid-one day', `〸${cp(0x1751)}/12/2026`, '2026-12-11'],
  ['suzhou-ten tagbanwa-one day', `〸${cp(0x1771)}/12/2026`, '2026-12-11'],
  ['suzhou-ten rumi-one day', `〸${cp(0x10E60)}/12/2026`, '2026-12-11'],
  ['suzhou-ten indic-siyaq-alt-one day', `〸${cp(0x1ECB1)}/12/2026`, '2026-12-11'],
  ['suzhou-ten ottoman-siyaq-alt-two day', `〸${cp(0x1ED2F)}/12/2026`, '2026-12-12'],
  ['suzhou-twenty rejang-one day', `〹${cp(0xA931)}/12/2026`, '2026-12-21'],
  ['suzhou-thirty tagalog-one day', `〺${cp(0x1711)}/12/2026`, '2026-12-31'],
  ['suzhou-ten hanunoo-two month', `21/〸${cp(0x1732)}/2026`, '2026-12-21'],
  ['suzhou-ten buhid-one month', `21/〸${cp(0x1751)}/2026`, '2026-11-21'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`〺${cp(0xA939)}/12/2026`), '', 'date suzhou-thirty rejang-nine stays invalid');
eq(extractLessonLabelIsoDate(`حصة 〺${cp(0xA939)}/12/2026`), '', 'label suzhou-thirty rejang-nine stays invalid');
eq(normalizeDateToISO('百/2/2026'), '', 'date cjk hundred stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل مائة شهر', '2035-04-21', 1],
  ['every one hundred months', '2035-04-21', 1],
  ['alle einhundert Monate', '2035-04-21', 1],
  ['كل تسعة وتسعين يوم', '2027-03-30', 30.3],
  ['every ninety-nine days', '2027-03-30', 30.3],
  ['alle neunundneunzig Tage', '2027-03-30', 30.3],
  ['كل خمسة وتلاتين سنة وست شهور', '2062-06-21', 0.23],
  ['every thirty-five years and six months', '2062-06-21', 0.23],
  ['alle fünfunddreißig Jahre und sechs Monate', '2062-06-21', 0.23],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل بيع القصائد الصوتية', 'audio poem sales income', 'Einnahmen aus Verkauf von Hörgedichten'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف شراء المناشير', 'saws purchase expenses', 'Ausgaben für Sägenkauf'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your zettacash number here', 'write your zettacash number here', 'add your zettacash number please', 'zettacash nummer hier eintragen', 'سجل رقم زيتا كاش هنا', 'ضيف رقم زيتا كاش لو سمحت', 'سجل رقم زيتاكاش هنا', 'ضيف رقم زيتاكاش لو سمحت', 'zettacash number goes here', 'type your zetta cash number here', 'write your zetta cash number here', 'add your zetta cash number please', 'zetta cash nummer hier eintragen', 'zetta cash number goes here', 'type your zetta money number here', 'write your zetta money number here', 'add your zetta money number please', 'zetta money nummer hier eintragen', 'سجل رقم زيتا موني هنا', 'ضيف رقم زيتا موني لو سمحت', 'zetta money number goes here']) {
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
for (const hw of ['برعت في تمارين الواجب كلها', 'تمكنت من تمارين الواجب كلها', 'excelled at all the homework exercises completely', 'in allen Hausaufgabenübungen gänzlich geglänzt']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما برعتش في تمارين الواجب', 'ما تمكنتش من تمارين الواجب', 'have not excelled at all the homework exercises completely', 'nicht in allen Hausaufgabenübungen gänzlich geglänzt']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R108/R107 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ الحصة التدريبية كاملا'), 'paid', 'neighbor R108 paid');
eq(normalizeRecordedToken('قبضت مبلغ الحلقة كاملا'), 'paid', 'neighbor R107 paid');
eq(normalizeRecordedToken('Workshopbetrag vollständig bekommen'), 'paid', 'neighbor workshopbetrag already read');
eq(normalizeRecordedToken('جلسة مجانية تماما'), 'exempted', 'neighbor R108 exempt');
eq(normalizeRecordedToken('مجلس مجاني تماما'), 'exempted', 'neighbor R107 exempt');
eq(normalizeRecordedToken('درس لايف عبر لايكي'), 'online', 'neighbor R108 online');
eq(normalizeRecordedToken('درس لايف عبر بيجو'), 'online', 'neighbor R107 online');
eq(normalizeRecordedToken('اتزاح من جدول الحصص'), 'cancelled', 'neighbor R108 cancelled');
eq(normalizeRecordedToken('اتنحى من جدول الحصص'), 'cancelled', 'neighbor R107 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مية شهر'), '2035-04-21', 'neighbor مية frequency already read');
eq(advanceDueDateByFrequency('2026-12-21', 'كل تسعة وتسعين شهر'), '2035-03-21', 'neighbor R108 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل تمانية وتسعين شهر'), '2035-02-21', 'neighbor R107 frequency');
eq(normalizeDateToISO(`〸${cp(0x16E81)}/12/2026`), '2026-12-11', 'neighbor R108 suzhou medefaidrin numerals');
eq(extractLessonLabelIsoDate(`حصة 〸${cp(0x16E81)}/12/2026`), '2026-12-11', 'neighbor R108 suzhou medefaidrin label');
eq(normalizeDateToISO('〸𐋡/12/2026'), '2026-12-11', 'neighbor R107 suzhou coptic numerals');
eq(extractLessonLabelIsoDate('حصة 〸𐋡/12/2026'), '2026-12-11', 'neighbor R107 suzhou coptic label');
eq(buildPaymentMethodLines({ instaPayId: 'type your exacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R108 exacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your petacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R107 petacash placeholder suppressed');
eq(cardHw('أتقنت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R108 homework');
eq(cardHw('استوعبت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R107 homework');
eq(getSignedTransactionAmount({ type: 'دخل بيع الأناشيد الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R108 finance');
eq(getSignedTransactionAmount({ type: 'دخل بيع الحكايات الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R107 finance');

console.log(`review23Round109LessonsMoney: ${n} assertions passed`);
