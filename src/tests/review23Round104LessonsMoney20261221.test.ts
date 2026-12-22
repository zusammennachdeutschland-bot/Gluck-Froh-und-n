/** Review23 round104 LESSONS/MONEY.
 * Fresh beyond R103: قبضت مبلغ الورشة كاملا kin
 * variants re-billed (قبضت/استلمت مبلغ القمة
 * كاملا, collected the summit amount fully,
 * received the summit amount fully+completely,
 * Gipfelbetrag vollständig bekommen fresh),
 * لسه فلوس الحصة ما اتسجلتليش خالص kin owing
 * (لسه فلوس الحصة/الدرس ما اتقيدتليش خالص/
 * session+lesson money has still not been
 * booked for me at all/Sitzungs-+Stundengeld
 * ist bei mir noch gar nicht gebucht worden
 * fresh), دفع خمسة وتلاتين تمن الحصة بس/paid
 * a thirty-fifth of the lesson price/nur ein
 * Fünfunddreißigstel des Stundenpreises bezahlt
 * partial, حضر من لحظة بداية الاجتماع/present
 * from the moment the meeting started/ab dem
 * Moment des Besprechungsstarts anwesend
 * present, ما حضرش الاجتماع النهاردة خالص/did
 * not attend the meeting at all today/war
 * überhaupt nicht in der heutigen Besprechung
 * absent, درس لايف عبر ويرباي variants (حصة لايف
 * عبر/درس مباشر عبر/درس لايف على ويرباي,
 * live/online lesson via whereby, Live-/Online-
 * Stunde über Whereby) platform (سلاك/Slack
 * already read — neighbour), وجاهية/حضوري في مقر
 * المدرسة النمساوية/face to face at the austrian
 * school/Präsenz in der österreichischen Schule
 * offline, اتوقف من جدول الحصص cancelled
 * (اتوقف من الجدول/was stopped off the schedule/
 * aus dem Stundenplan gestoppt worden fresh;
 * اتكنسل/was cancelled kin already read —
 * neighbours), اجتماع مجاني تماما/completely/
 * wholly free meeting/völlig/gänzlich kostenlose
 * Besprechung exempt, uncovered numeral kin:
 * Suzhou tens + NKo/Sinhala/Shan/Khmer-Lek/
 * dingbat/double-circled/full-stop/Vai/
 * Saurashtra/Kayah/Javanese/Balinese/Sundanese/
 * Limbu ones composites 〸߁/〸߉/〹߁/〹߉/〺߁/
 * 〸෧/〸႑/〸៱/〸➀/〸⓵/〸⒈/〸꘡/〸꣑/〸꤁/〸꧑/〸᭑/
 * 〸᮱/〸᥇ + 〸߂/〸෧ month (dates read right,
 * labels dropped to a wrong day / empty month;
 * 〺߉ thirty-nine out-of-range, 百 hundred,
 * Roman Ⅻ and fraction glyphs stay invalid —
 * Roman/acrophonic non-positional ruled,
 * fraction partial stays partial), كل خمسة
 * وتسعين شهر/أربعة وتسعين يوم/تلاتين سنة وست
 * شهور frequencies advancing monthly, finance
 * categories (دخل بيع المسرحيات الصوتية/audio
 * play sales income/Einnahmen aus Verkauf von
 * Hörspielen income, مصاريف شراء الأزاميل/chisel
 * purchase expenses/Ausgaben für Meißelkauf
 * expense) signing 0, joined ultracash/ultra
 * money placeholders reaching parents (spaced
 * ultra cash and ألتراكاش kin too; megacash kin
 * already read — neighbour), homework راجعت
 * تمارين الواجب كلها/reviewed all the homework
 * exercises completely/alle Hausaufgabenübungen
 * gänzlich durchgearbeitet + ما راجعتش تمارين
 * الواجب/have not reviewed all the homework
 * exercises completely/die Hausaufgabenübungen
 * nicht gänzlich durchgearbeitet.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round104LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ القمة كاملا', 'استلمت مبلغ القمة كاملا', 'collected the summit amount fully', 'received the summit amount fully', 'received the summit amount completely', 'Gipfelbetrag vollständig bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتقيدتليش خالص', 'لسه فلوس الدرس ما اتقيدتليش خالص', 'session money has still not been booked for me at all', 'lesson money has still not been booked for me at all', 'Sitzungsgeld ist bei mir noch gar nicht gebucht worden', 'Stundengeld ist bei mir noch gar nicht gebucht worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع خمسة وتلاتين تمن الحصة بس', 'paid a thirty-fifth of the lesson price', 'nur ein Fünfunddreißigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية الاجتماع', 'present from the moment the meeting started', 'ab dem Moment des Besprechungsstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش الاجتماع النهاردة خالص', 'did not attend the meeting at all today', 'war überhaupt nicht in der heutigen Besprechung']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر ويرباي', 'حصة لايف عبر ويرباي', 'درس مباشر عبر ويرباي', 'درس لايف على ويرباي', 'live lesson via whereby', 'online lesson via whereby', 'Live-Stunde über Whereby', 'Online-Stunde über Whereby']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة النمساوية', 'حضوري في مقر المدرسة النمساوية', 'face to face at the austrian school', 'Präsenz in der österreichischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتوقف من جدول الحصص', 'اتوقف من الجدول', 'was stopped off the schedule', 'aus dem Stundenplan gestoppt worden']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['اجتماع مجاني تماما', 'completely free meeting', 'wholly free meeting', 'völlig kostenlose Besprechung', 'gänzlich kostenlose Besprechung']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Suzhou tens + NKo/Sinhala/Shan/enclosed/SE-Asian ones composite numeral kin.
const NUM_CASES: Array<[string, string, string]> = [
  ['suzhou-ten nko-eleven day', '〸߁/12/2026', '2026-12-11'],
  ['suzhou-ten nko-nineteen day', '〸߉/12/2026', '2026-12-19'],
  ['suzhou-twenty nko-one day', '〹߁/12/2026', '2026-12-21'],
  ['suzhou-twenty nko-nine day', '〹߉/12/2026', '2026-12-29'],
  ['suzhou-thirty nko-one day', '〺߁/12/2026', '2026-12-31'],
  ['suzhou-ten sinhala-eleven day', '〸෧/12/2026', '2026-12-11'],
  ['suzhou-ten shan-eleven day', '〸႑/12/2026', '2026-12-11'],
  ['suzhou-ten khmerlek-eleven day', '〸៱/12/2026', '2026-12-11'],
  ['suzhou-ten dingbat-eleven day', '〸➀/12/2026', '2026-12-11'],
  ['suzhou-ten doublecircled-eleven day', '〸⓵/12/2026', '2026-12-11'],
  ['suzhou-ten fullstop-eleven day', '〸⒈/12/2026', '2026-12-11'],
  ['suzhou-ten vai-eleven day', '〸꘡/12/2026', '2026-12-11'],
  ['suzhou-ten saurashtra-eleven day', '〸꣑/12/2026', '2026-12-11'],
  ['suzhou-ten kayah-eleven day', '〸꤁/12/2026', '2026-12-11'],
  ['suzhou-ten javanese-eleven day', '〸꧑/12/2026', '2026-12-11'],
  ['suzhou-ten balinese-eleven day', '〸᭑/12/2026', '2026-12-11'],
  ['suzhou-ten sundanese-eleven day', '〸᮱/12/2026', '2026-12-11'],
  ['suzhou-ten limbu-eleven day', '〸᥇/12/2026', '2026-12-11'],
  ['suzhou-ten nko-twelve month', '21/〸߂/2026', '2026-12-21'],
  ['suzhou-ten sinhala-eleven month', '21/〸෧/2026', '2026-11-21'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO('〺߉/12/2026'), '', 'date suzhou-thirty nko-nine stays invalid');
eq(extractLessonLabelIsoDate('حصة 〺߉/12/2026'), '', 'label suzhou-thirty nko-nine stays invalid');
eq(normalizeDateToISO('百/2/2026'), '', 'date cjk hundred stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل خمسة وتسعين شهر', '2034-11-21', 1.05],
  ['every ninety-five months', '2034-11-21', 1.05],
  ['alle fünfundneunzig Monate', '2034-11-21', 1.05],
  ['كل أربعة وتسعين يوم', '2027-03-25', 31.91],
  ['every ninety-four days', '2027-03-25', 31.91],
  ['alle vierundneunzig Tage', '2027-03-25', 31.91],
  ['كل تلاتين سنة وست شهور', '2057-06-21', 0.27],
  ['every thirty years and six months', '2057-06-21', 0.27],
  ['alle dreißig Jahre und sechs Monate', '2057-06-21', 0.27],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل بيع المسرحيات الصوتية', 'audio play sales income', 'Einnahmen aus Verkauf von Hörspielen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف شراء الأزاميل', 'chisel purchase expenses', 'Ausgaben für Meißelkauf'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your ultracash number here', 'write your ultracash number here', 'add your ultracash number please', 'ultracash nummer hier eintragen', 'سجل رقم ألترا كاش هنا', 'ضيف رقم ألترا كاش لو سمحت', 'سجل رقم ألتراكاش هنا', 'ضيف رقم ألتراكاش لو سمحت', 'ultracash number goes here', 'type your ultra cash number here', 'write your ultra cash number here', 'add your ultra cash number please', 'ultra cash nummer hier eintragen', 'ultra cash number goes here', 'type your ultra money number here', 'write your ultra money number here', 'add your ultra money number please', 'ultra money nummer hier eintragen', 'سجل رقم ألترا موني هنا', 'ضيف رقم ألترا موني لو سمحت', 'ultra money number goes here']) {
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
for (const hw of ['راجعت تمارين الواجب كلها', 'reviewed all the homework exercises completely', 'alle Hausaufgabenübungen gänzlich durchgearbeitet']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما راجعتش تمارين الواجب', 'have not reviewed all the homework exercises completely', 'die Hausaufgabenübungen nicht gänzlich durchgearbeitet']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R103/R102 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ الورشة كاملا'), 'paid', 'neighbor R103 paid');
eq(normalizeRecordedToken('قبضت مبلغ الندوة كاملا'), 'paid', 'neighbor R102 paid');
eq(normalizeRecordedToken('درس لايف عبر سلاك'), 'online', 'neighbor R103 online');
eq(normalizeRecordedToken('درس لايف عبر بيج بلو باتن'), 'online', 'neighbor R102 online');
eq(normalizeRecordedToken('اتكنسل من جدول الحصص'), 'cancelled', 'neighbor R103 cancelled');
eq(normalizeRecordedToken('اترفع من جدول الحصص'), 'cancelled', 'neighbor R102 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل أربعة وتسعين شهر'), '2034-10-21', 'neighbor R103 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل تلاتة وتسعين شهر'), '2034-09-21', 'neighbor R102 frequency');
eq(normalizeDateToISO('〸੧/12/2026'), '2026-12-11', 'neighbor R103 suzhou gurmukhi numerals');
eq(extractLessonLabelIsoDate('حصة 〸੧/12/2026'), '2026-12-11', 'neighbor R103 suzhou gurmukhi label');
eq(normalizeDateToISO('〸१/12/2026'), '2026-12-11', 'neighbor R102 suzhou devanagari numerals');
eq(buildPaymentMethodLines({ instaPayId: 'type your megacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R103 megacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your hypercash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R102 hypercash placeholder suppressed');
eq(cardHw('تدربت على تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R103 homework');
eq(cardHw('مارست تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R102 homework');
eq(getSignedTransactionAmount({ type: 'دخل بيع الروايات الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R103 finance');
eq(getSignedTransactionAmount({ type: 'دخل بيع القصص الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R102 finance');

console.log(`review23Round104LessonsMoney: ${n} assertions passed`);
