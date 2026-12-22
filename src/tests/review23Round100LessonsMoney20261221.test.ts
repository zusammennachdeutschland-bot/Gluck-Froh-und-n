/** Review23 round100 LESSONS/MONEY.
 * Fresh beyond R99: قبضت مبلغ الدرس كاملا kin
 * variants re-billed (قبضت/استلمت مبلغ الجلسة
 * كاملا, collected the lecture amount fully,
 * received the lecture amount fully+completely,
 * Vortragsbetrag vollständig bekommen fresh;
 * collected the session amount fully already
 * read — neighbour), لسه فلوس الحصة ما نزلتليش
 * خالص kin owing (لسه فلوس الدرس ما نزلتليش
 * خالص/session+lesson money has still not landed
 * with me at all/Sitzungs-+Stundengeld ist bei
 * mir noch gar nicht gelandet fresh), دفع واحد
 * وتلاتين تمن الحصة بس/paid a thirty-first of
 * the lesson price/nur ein Einunddreißigstel des
 * Stundenpreises bezahlt partial, حضر من لحظة
 * بداية المؤتمر/present from the moment the
 * conference started/ab dem Moment des
 * Konferenzstarts anwesend present, ما حضرش
 * المؤتمر النهاردة خالص/did not attend the
 * conference at all today/war überhaupt nicht in
 * der heutigen Konferenz absent, درس لايف عبر
 * هوبين variants (حصة لايف عبر/درس مباشر عبر/
 * درس لايف على هوبين, live/online lesson via
 * hopin, Live-/Online-Stunde über Hopin)
 * platform, وجاهية/حضوري في مقر المدرسة
 * الهولندية/face to face at the dutch school/
 * Präsenz in der niederländischen Schule
 * offline, انشطب من جدول الحصص cancelled
 * (انشطب من الجدول/struck off the schedule/aus
 * dem Stundenplan herausgestrichen worden fresh;
 * crossed-off/gestrichen kin already read —
 * neighbours), دورة مجانية تماما/völlig
 * kostenloser Kurs exempt (EN/gänzlich kin
 * already read — neighbours), uncovered numeral
 * kin: Suzhou tens composites 〸〡/〸〩/〹〡/〹〩/
 * 〺〡 + 〸〢/〸〡 month (read '' / dropped to
 * a wrong day in labels; 〺〩 thirty-nine
 * out-of-range, 百 hundred, Roman Ⅻ and fraction
 * glyphs stay invalid — Roman/acrophonic
 * non-positional ruled, fraction partial stays
 * partial), كل واحد وتسعين شهر/تسعين يوم/ستة
 * وعشرين سنة وست شهور frequencies advancing
 * monthly (90 days already read — neighbour in
 * group), finance categories (دخل بيع الإملاءات
 * الصوتية/audio dictation sales income/
 * Einnahmen aus Verkauf von Audiodiktaten
 * income, مصاريف شراء المناشير/saw purchase
 * expenses/Ausgaben für Sägekauf expense)
 * signing 0, joined flashcash/flash money
 * placeholders reaching parents (spaced flash
 * cash and فلاشكاش kin too), homework نفذت
 * تمارين الواجب كلها/carried out all the
 * homework exercises completely/alle
 * Hausaufgabenübungen gänzlich durchgeführt +
 * ما نفذتش تمارين الواجب/have not carried out
 * all the homework exercises completely/die
 * Hausaufgabenübungen nicht gänzlich
 * durchgeführt.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round100LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ الجلسة كاملا', 'استلمت مبلغ الجلسة كاملا', 'collected the lecture amount fully', 'received the lecture amount fully', 'received the lecture amount completely', 'Vortragsbetrag vollständig bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما نزلتليش خالص', 'لسه فلوس الدرس ما نزلتليش خالص', 'session money has still not landed with me at all', 'lesson money has still not landed with me at all', 'Sitzungsgeld ist bei mir noch gar nicht gelandet', 'Stundengeld ist bei mir noch gar nicht gelandet']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع واحد وتلاتين تمن الحصة بس', 'paid a thirty-first of the lesson price', 'nur ein Einunddreißigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية المؤتمر', 'present from the moment the conference started', 'ab dem Moment des Konferenzstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش المؤتمر النهاردة خالص', 'did not attend the conference at all today', 'war überhaupt nicht in der heutigen Konferenz']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر هوبين', 'حصة لايف عبر هوبين', 'درس مباشر عبر هوبين', 'درس لايف على هوبين', 'live lesson via hopin', 'online lesson via hopin', 'Live-Stunde über Hopin', 'Online-Stunde über Hopin']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة الهولندية', 'حضوري في مقر المدرسة الهولندية', 'face to face at the dutch school', 'Präsenz in der niederländischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['انشطب من جدول الحصص', 'انشطب من الجدول', 'struck off the schedule', 'aus dem Stundenplan herausgestrichen worden']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['دورة مجانية تماما', 'völlig kostenloser Kurs']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Suzhou tens composite numeral kin.
const NUM_CASES: Array<[string, string, string]> = [
  ['suzhou eleven day', '〸〡/12/2026', '2026-12-11'],
  ['suzhou nineteen day', '〸〩/12/2026', '2026-12-19'],
  ['suzhou twenty-one day', '〹〡/12/2026', '2026-12-21'],
  ['suzhou twenty-nine day', '〹〩/12/2026', '2026-12-29'],
  ['suzhou thirty-one day', '〺〡/12/2026', '2026-12-31'],
  ['suzhou twelve month', '21/〸〢/2026', '2026-12-21'],
  ['suzhou eleven month', '21/〸〡/2026', '2026-11-21'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO('〺〩/12/2026'), '', 'date suzhou thirty-nine stays invalid');
eq(normalizeDateToISO('百/2/2026'), '', 'date cjk hundred stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل واحد وتسعين شهر', '2034-07-21', 1.1],
  ['every ninety-one months', '2034-07-21', 1.1],
  ['alle einundneunzig Monate', '2034-07-21', 1.1],
  ['كل تسعين يوم', '2027-03-21', 33.33],
  ['every ninety days', '2027-03-21', 33.33],
  ['alle neunzig Tage', '2027-03-21', 33.33],
  ['كل ستة وعشرين سنة وست شهور', '2053-06-21', 0.31],
  ['every twenty-six years and six months', '2053-06-21', 0.31],
  ['alle sechsundzwanzig Jahre und sechs Monate', '2053-06-21', 0.31],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل بيع الإملاءات الصوتية', 'audio dictation sales income', 'Einnahmen aus Verkauf von Audiodiktaten'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف شراء المناشير', 'saw purchase expenses', 'Ausgaben für Sägekauf'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your flashcash number here', 'write your flashcash number here', 'add your flashcash number please', 'flashcash nummer hier eintragen', 'سجل رقم فلاش كاش هنا', 'ضيف رقم فلاش كاش لو سمحت', 'سجل رقم فلاشكاش هنا', 'ضيف رقم فلاشكاش لو سمحت', 'flashcash number goes here', 'type your flash cash number here', 'write your flash cash number here', 'add your flash cash number please', 'flash cash nummer hier eintragen', 'flash cash number goes here', 'type your flash money number here', 'write your flash money number here', 'add your flash money number please', 'flash money nummer hier eintragen', 'سجل رقم فلاش موني هنا', 'ضيف رقم فلاش موني لو سمحت', 'flash money number goes here']) {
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
for (const hw of ['نفذت تمارين الواجب كلها', 'carried out all the homework exercises completely', 'alle Hausaufgabenübungen gänzlich durchgeführt']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما نفذتش تمارين الواجب', 'have not carried out all the homework exercises completely', 'die Hausaufgabenübungen nicht gänzlich durchgeführt']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R99/R98 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ الدرس كاملا'), 'paid', 'neighbor R99 paid');
eq(normalizeRecordedToken('collected the session amount fully'), 'paid', 'neighbor already-read paid');
eq(normalizeRecordedToken('قبضت مبلغ الدرس بالكامل'), 'paid', 'neighbor R98 paid');
eq(normalizeRecordedToken('was crossed off the schedule'), 'cancelled', 'neighbor crossed-off cancelled');
eq(normalizeRecordedToken('completely free course'), 'exempted', 'neighbor already-read exempt');
eq(normalizeRecordedToken('درس لايف عبر لايف ستورم'), 'online', 'neighbor R99 online');
eq(normalizeRecordedToken('درس لايف عبر تشايم'), 'online', 'neighbor R98 online');
eq(normalizeRecordedToken('انمسح من جدول الحصص'), 'cancelled', 'neighbor R99 cancelled');
eq(normalizeRecordedToken('انلغى من جدول الحصص'), 'cancelled', 'neighbor R98 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل تسعين شهر'), '2034-06-21', 'neighbor R99 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل تسعة وتمانين شهر'), '2034-05-21', 'neighbor R98 frequency');
eq(normalizeDateToISO('一十一/12/2026'), '2026-12-11', 'neighbor R99 one-ten numerals');
eq(normalizeDateToISO('一拾一/12/2026'), '2026-12-11', 'neighbor R98 digit-formal-ten numerals');
eq(normalizeDateToISO('〸/12/2026'), '2026-12-10', 'neighbor suzhou ten single');
eq(buildPaymentMethodLines({ instaPayId: 'type your speedycash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R99 speedycash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your rapidcash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R98 rapidcash placeholder suppressed');
eq(cardHw('أديت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R99 homework');
eq(cardHw('غطيت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R98 homework');
eq(getSignedTransactionAmount({ type: 'دخل بيع التلخيصات الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R99 finance');
eq(getSignedTransactionAmount({ type: 'دخل بيع المناقشات الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R98 finance');

console.log(`review23Round100LessonsMoney: ${n} assertions passed`);
