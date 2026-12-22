/** Review23 round111 LESSONS/MONEY.
 * Fresh beyond R110: قبضت مبلغ المؤتمر/الملتقى التدريبي
 * كاملا kin variants re-billed (قبضت/استلمت مبلغ القمة
 * التدريبية/المنتدى التدريبي كاملا, collected/received
 * the training summit/convention amount fully/completely,
 * Trainingsgipfel-/Trainingskonventionsbeitrag vollständig
 * bekommen fresh; Trainingskonferenzbetrag already read —
 * neighbour), لسه فلوس الحصة ما اتهيأتليش/ما اتجهزتليش
 * خالص kin owing (لسه فلوس الحصة/الدرس ما اتظبطتليش/ما
 * اتعدلتليش خالص, session+lesson money has still not
 * been adjusted/arranged for me at all, Sitzungs-+
 * Stundengeld ist bei mir noch gar nicht angepasst/
 * eingerichtet worden fresh), دفع اتنين وأربعين تمن
 * الحصة بس/paid a forty-second of the lesson price/nur
 * ein Zweiundvierzigstel des Stundenpreises bezahlt
 * partial, حضر من لحظة بداية الدورة التدريبية/present
 * from the moment the training course started/ab dem
 * Moment des Trainingskursstarts anwesend present,
 * ما حضرش الدورة التدريبية النهاردة خالص/did not attend
 * the training course at all today/war überhaupt nicht
 * beim heutigen Trainingskurs absent, درس لايف عبر
 * شيرشات variants (حصة لايف عبر/درس مباشر عبر/درس لايف على
 * شيرشات, live/online lesson via sharechat/sharechat app,
 * Live-/Online-Stunde über ShareChat/ShareChat App)
 * platform (موج/Moj already read — neighbour), وجاهية/
 * حضوري في مقر المدرسة البوسنية/المونتينيغرية, face to
 * face at the bosnian/montenegrin school, Präsenz in der
 * bosnischen/montenegrinischen Schule offline, اتعوض/
 * اتعوضت من جدول الحصص cancelled (اتعوض/اتعوضت من
 * الجدول/was compensated/made up off the schedule/aus dem
 * Stundenplan kompensiert/nachgeholt worden fresh;
 * اتبدل/اتغير kin already read — neighbour), مؤتمر/ملتقى
 * تدريبي مجاني تماما/completely/wholly free training
 * conference, völlig/gänzlich kostenlose
 * Trainingskonferenz exempt (دورة تدريبية مجانية تماما
 * and EN/DE course already read — swapped), uncovered
 * numeral kin: Suzhou tens + Javanese/Cham/Meetei/Mro/
 * BassaVah/PahawHmong/Osmanya ones composites (date+label
 * read ''), 〺+javanese-nine thirty-nine out-of-range,
 * 百 hundred, Roman Ⅻ and fraction glyphs stay invalid
 * — Roman/acrophonic non-positional ruled, fraction
 * partial stays partial), كل مائة واتنين شهر/مائة وواحد
 * يوم/سبعة وتلاتين سنة وست شهور frequencies advancing
 * monthly (كل مائة وواحد شهر already read — neighbour),
 * finance categories (عوائد بيع المسرحيات الصوتية/audio
 * play sales revenue/Einnahmen aus Verkauf von
 * Hörtheaterstücken income, تكاليف شراء المسامير/nail
 * purchase costs/Ausgaben für Nagelanschaffung expense)
 * signing 0, joined ronnacash/ronna-money placeholders
 * reaching parents (spaced ronna cash and رونا كاش/رونا
 * موني kin too; yottacash kin already read — neighbour),
 * homework أبدعت في/تألقت في تمارين الواجب كلها/excelled
 * creatively/shone in all the homework exercises
 * completely/in allen Hausaufgabenübungen gänzlich
 * brilliert/gestrahlt + ما أبدعتش في/ما تألقتش في تمارين
 * الواجب/have not shone in all the homework exercises
 * completely/nicht in allen Hausaufgabenübungen gänzlich
 * gestrahlt.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round111LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ القمة التدريبية كاملا', 'استلمت مبلغ القمة التدريبية كاملا', 'قبضت مبلغ المنتدى التدريبي كاملا', 'استلمت مبلغ المنتدى التدريبي كاملا', 'collected the training summit amount fully', 'received the training summit amount completely', 'collected the training convention amount fully', 'received the training convention amount completely', 'Trainingsgipfelbetrag vollständig bekommen', 'Trainingskonventionsbeitrag vollständig bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتظبطتليش خالص', 'لسه فلوس الدرس ما اتظبطتليش خالص', 'لسه فلوس الحصة ما اتعدلتليش خالص', 'لسه فلوس الدرس ما اتعدلتليش خالص', 'session money has still not been adjusted for me at all', 'lesson money has still not been arranged for me at all', 'Sitzungsgeld ist bei mir noch gar nicht angepasst worden', 'Stundengeld ist bei mir noch gar nicht eingerichtet worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع اتنين وأربعين تمن الحصة بس', 'paid a forty-second of the lesson price', 'nur ein Zweiundvierzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية الدورة التدريبية', 'present from the moment the training course started', 'ab dem Moment des Trainingskursstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش الدورة التدريبية النهاردة خالص', 'did not attend the training course at all today', 'war überhaupt nicht beim heutigen Trainingskurs']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر شيرشات', 'حصة لايف عبر شيرشات', 'درس مباشر عبر شيرشات', 'درس لايف على شيرشات', 'live lesson via sharechat', 'online lesson via sharechat app', 'Live-Stunde über ShareChat', 'Online-Stunde über ShareChat App']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة البوسنية', 'حضوري في مقر المدرسة البوسنية', 'face to face at the bosnian school', 'Präsenz in der bosnischen Schule', 'وجاهية في مقر المدرسة المونتينيغرية', 'حضوري في مقر المدرسة المونتينيغرية', 'face to face at the montenegrin school', 'Präsenz in der montenegrinischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتعوض من جدول الحصص', 'اتعوض من الجدول', 'was compensated off the schedule', 'aus dem Stundenplan kompensiert worden', 'اتعوضت من جدول الحصص', 'اتعوضت من الجدول', 'was made up off the schedule', 'aus dem Stundenplan nachgeholt worden']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['مؤتمر تدريبي مجاني تماما', 'ملتقى تدريبي مجاني تماما', 'completely free training conference', 'wholly free training conference', 'völlig kostenlose Trainingskonferenz', 'gänzlich kostenlose Trainingskonferenz']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('دورة تدريبية مجانية تماما'), 'exempted', 'neighbor دورة تدريبية مجانية already read');

// --- 4. Suzhou tens + Javanese/Cham/Meetei/Mro/BassaVah/PahawHmong/Osmanya ones composite numeral kin.
const cp = (c: number) => String.fromCodePoint(c);
const NUM_CASES: Array<[string, string, string]> = [
  ['suzhou-ten javanese-one day', `〸${cp(0xA981)}/12/2026`, '2026-12-11'],
  ['suzhou-ten cham-one day', `〸${cp(0xAA01)}/12/2026`, '2026-12-11'],
  ['suzhou-ten meetei-one day', `〸${cp(0xABC1)}/12/2026`, '2026-12-11'],
  ['suzhou-ten mro-one day', `〸${cp(0x16A41)}/12/2026`, '2026-12-11'],
  ['suzhou-ten bassavah-one day', `〸${cp(0x16AD1)}/12/2026`, '2026-12-11'],
  ['suzhou-ten pahawhmong-one day', `〸${cp(0x16B01)}/12/2026`, '2026-12-11'],
  ['suzhou-ten osmanya-one day', `〸${cp(0x10481)}/12/2026`, '2026-12-11'],
  ['suzhou-ten osmanya-two day', `〸${cp(0x10482)}/12/2026`, '2026-12-12'],
  ['suzhou-twenty javanese-one day', `〹${cp(0xA981)}/12/2026`, '2026-12-21'],
  ['suzhou-thirty cham-one day', `〺${cp(0xAA01)}/12/2026`, '2026-12-31'],
  ['suzhou-ten meetei-two month', `21/〸${cp(0xABC2)}/2026`, '2026-12-21'],
  ['suzhou-ten mro-one month', `21/〸${cp(0x16A41)}/2026`, '2026-11-21'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`〺${cp(0xA989)}/12/2026`), '', 'date suzhou-thirty javanese-nine stays invalid');
eq(extractLessonLabelIsoDate(`حصة 〺${cp(0xA989)}/12/2026`), '', 'label suzhou-thirty javanese-nine stays invalid');
eq(normalizeDateToISO('百/2/2026'), '', 'date cjk hundred stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل مائة واتنين شهر', '2035-06-21', 0.98],
  ['every one hundred two months', '2035-06-21', 0.98],
  ['alle einhundertzwei Monate', '2035-06-21', 0.98],
  ['كل مائة وواحد يوم', '2027-04-01', 29.7],
  ['every one hundred one days', '2027-04-01', 29.7],
  ['alle einhunderteins Tage', '2027-04-01', 29.7],
  ['كل سبعة وتلاتين سنة وست شهور', '2064-06-21', 0.22],
  ['every thirty-seven years and six months', '2064-06-21', 0.22],
  ['alle siebenunddreißig Jahre und sechs Monate', '2064-06-21', 0.22],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['عوائد بيع المسرحيات الصوتية', 'audio play sales revenue', 'Einnahmen aus Verkauf von Hörtheaterstücken'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['تكاليف شراء المسامير', 'nail purchase costs', 'Ausgaben für Nagelanschaffung'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your ronnacash number here', 'write your ronnacash number here', 'add your ronnacash number please', 'ronnacash nummer hier eintragen', 'سجل رقم رونا كاش هنا', 'ضيف رقم رونا كاش لو سمحت', 'سجل رقم روناكاش هنا', 'ضيف رقم روناكاش لو سمحت', 'ronnacash number goes here', 'type your ronna cash number here', 'write your ronna cash number here', 'add your ronna cash number please', 'ronna cash nummer hier eintragen', 'ronna cash number goes here', 'type your ronna money number here', 'write your ronna money number here', 'add your ronna money number please', 'ronna money nummer hier eintragen', 'سجل رقم رونا موني هنا', 'ضيف رقم رونا موني لو سمحت', 'ronna money number goes here']) {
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
for (const hw of ['أبدعت في تمارين الواجب كلها', 'تألقت في تمارين الواجب كلها', 'excelled creatively in all the homework exercises completely', 'shone in all the homework exercises completely', 'in allen Hausaufgabenübungen gänzlich brilliert', 'in allen Hausaufgabenübungen gänzlich gestrahlt']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أبدعتش في تمارين الواجب', 'ما تألقتش في تمارين الواجب', 'have not shone in all the homework exercises completely', 'nicht in allen Hausaufgabenübungen gänzlich gestrahlt']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R110/R109 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ المؤتمر التدريبي كاملا'), 'paid', 'neighbor R110 paid');
eq(normalizeRecordedToken('قبضت مبلغ الورشة التدريبية كاملا'), 'paid', 'neighbor R109 paid');
eq(normalizeRecordedToken('Trainingskonferenzbetrag vollständig bekommen'), 'paid', 'neighbor trainingskonferenzbetrag already read');
eq(normalizeRecordedToken('ورشة تدريبية مجانية تماما'), 'exempted', 'neighbor R109 exempt');
eq(normalizeRecordedToken('درس لايف عبر موج'), 'online', 'neighbor R110 online');
eq(normalizeRecordedToken('درس لايف عبر سناك فيديو'), 'online', 'neighbor R109 online');
eq(normalizeRecordedToken('اتبدل من جدول الحصص'), 'cancelled', 'neighbor R110 cancelled');
eq(normalizeRecordedToken('اتنقل من جدول الحصص'), 'cancelled', 'neighbor R109 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وواحد شهر'), '2035-05-21', 'neighbor R110 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة شهر'), '2035-04-21', 'neighbor R109 frequency');
eq(normalizeDateToISO(`〸${cp(0x1A01)}/12/2026`), '2026-12-11', 'neighbor R110 suzhou buginese numerals');
eq(extractLessonLabelIsoDate(`حصة 〸${cp(0x1A01)}/12/2026`), '2026-12-11', 'neighbor R110 suzhou buginese label');
eq(normalizeDateToISO(`〸${cp(0xA931)}/12/2026`), '2026-12-11', 'neighbor R109 suzhou rejang numerals');
eq(extractLessonLabelIsoDate(`حصة 〸${cp(0xA931)}/12/2026`), '2026-12-11', 'neighbor R109 suzhou rejang label');
eq(buildPaymentMethodLines({ instaPayId: 'type your yottacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R110 yottacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your zettacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R109 zettacash placeholder suppressed');
eq(cardHw('تفوقت في تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R110 homework');
eq(cardHw('برعت في تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R109 homework');
eq(getSignedTransactionAmount({ type: 'عوائد بيع الروايات الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R110 finance');
eq(getSignedTransactionAmount({ type: 'دخل بيع القصائد الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R109 finance');

console.log(`review23Round111LessonsMoney: ${n} assertions passed`);
