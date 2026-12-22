/** Review23 round102 LESSONS/MONEY.
 * Fresh beyond R101: قبضت مبلغ المحاضرة كاملا kin
 * variants re-billed (قبضت/استلمت مبلغ الندوة
 * كاملا, collected the symposium amount fully,
 * received the symposium amount fully+completely,
 * Symposiumsbetrag vollständig bekommen fresh),
 * لسه فلوس الحصة ما بانتليش خالص kin owing
 * (لسه فلوس الدرس ما بانتليش خالص/session+lesson
 * money has still not appeared for me at all/
 * Sitzungs-+Stundengeld ist bei mir noch gar
 * nicht erschienen fresh), دفع تلاتة وتلاتين تمن
 * الحصة بس/paid a thirty-third of the lesson
 * price/nur ein Dreiunddreißigstel des
 * Stundenpreises bezahlt partial, حضر من لحظة
 * بداية المنتدى/present from the moment the
 * forum started/ab dem Moment des Forumstarts
 * anwesend present, ما حضرش المنتدى النهاردة
 * خالص/did not attend the forum at all today/
 * war überhaupt nicht im heutigen Forum absent,
 * درس لايف عبر بيج بلو باتن variants (حصة لايف
 * عبر/درس مباشر عبر/درس لايف على بيج بلو باتن,
 * live/online lesson via bigbluebutton, Live-/
 * Online-Stunde über BigBlueButton) platform
 * (جيتسي/Jitsi already read — neighbour),
 * وجاهية/حضوري في مقر المدرسة السويسرية/face
 * to face at the swiss school/Präsenz in der
 * Schweizer Schule offline, اترفع من جدول الحصص
 * cancelled (اترفع من الجدول/was lifted off the
 * schedule/aus dem Stundenplan herausgenommen
 * worden fresh; انسحب/was withdrawn kin already
 * read — neighbours), منتدى مجاني تماما/
 * completely/wholly free forum/völlig/gänzlich
 * kostenloses Forum exempt, uncovered numeral
 * kin: Suzhou tens + Devanagari/Bengali/Thai/
 * superscript/circled ones composites 〸१/〸९/
 * 〹१/〹९/〺१/〸১/〸๑/〸¹/〸① + 〸२/〸১ month
 * (dates read right, labels dropped to a wrong
 * day / empty month; 〺९ thirty-nine out-of-range,
 * 百 hundred, Roman Ⅻ and fraction glyphs stay
 * invalid — Roman/acrophonic non-positional
 * ruled, fraction partial stays partial), كل
 * تلاتة وتسعين شهر/اتنين وتسعين يوم/تمانية
 * وعشرين سنة وست شهور frequencies advancing
 * monthly, finance categories (دخل بيع القصص
 * الصوتية/audio story sales income/Einnahmen
 * aus Verkauf von Audiogeschichten income,
 * مصاريف شراء المفكات/screwdriver purchase
 * expenses/Ausgaben für Schraubendreherkauf
 * expense) signing 0, joined hypercash/hyper
 * money placeholders reaching parents (spaced
 * hyper cash and هايبركاش kin too; turbocash kin
 * already read — neighbour), homework مارست
 * تمارين الواجب كلها/practiced all the homework
 * exercises completely/alle Hausaufgabenübungen
 * gänzlich geübt + ما مارستش تمارين الواجب/have
 * not practiced all the homework exercises
 * completely/die Hausaufgabenübungen nicht
 * gänzlich geübt.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round102LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ الندوة كاملا', 'استلمت مبلغ الندوة كاملا', 'collected the symposium amount fully', 'received the symposium amount fully', 'received the symposium amount completely', 'Symposiumsbetrag vollständig bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما بانتليش خالص', 'لسه فلوس الدرس ما بانتليش خالص', 'session money has still not appeared for me at all', 'lesson money has still not appeared for me at all', 'Sitzungsgeld ist bei mir noch gar nicht erschienen', 'Stundengeld ist bei mir noch gar nicht erschienen']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع تلاتة وتلاتين تمن الحصة بس', 'paid a thirty-third of the lesson price', 'nur ein Dreiunddreißigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية المنتدى', 'present from the moment the forum started', 'ab dem Moment des Forumstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش المنتدى النهاردة خالص', 'did not attend the forum at all today', 'war überhaupt nicht im heutigen Forum']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر بيج بلو باتن', 'حصة لايف عبر بيج بلو باتن', 'درس مباشر عبر بيج بلو باتن', 'درس لايف على بيج بلو باتن', 'live lesson via bigbluebutton', 'online lesson via bigbluebutton', 'Live-Stunde über BigBlueButton', 'Online-Stunde über BigBlueButton']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة السويسرية', 'حضوري في مقر المدرسة السويسرية', 'face to face at the swiss school', 'Präsenz in der Schweizer Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اترفع من جدول الحصص', 'اترفع من الجدول', 'was lifted off the schedule', 'aus dem Stundenplan herausgenommen worden']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['منتدى مجاني تماما', 'completely free forum', 'wholly free forum', 'völlig kostenloses Forum', 'gänzlich kostenloses Forum']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Suzhou tens + Indic/Thai/enclosed ones composite numeral kin.
const NUM_CASES: Array<[string, string, string]> = [
  ['suzhou-ten devanagari-eleven day', '〸१/12/2026', '2026-12-11'],
  ['suzhou-ten devanagari-nineteen day', '〸९/12/2026', '2026-12-19'],
  ['suzhou-twenty devanagari-one day', '〹१/12/2026', '2026-12-21'],
  ['suzhou-twenty devanagari-nine day', '〹९/12/2026', '2026-12-29'],
  ['suzhou-thirty devanagari-one day', '〺१/12/2026', '2026-12-31'],
  ['suzhou-ten bengali-eleven day', '〸১/12/2026', '2026-12-11'],
  ['suzhou-ten thai-eleven day', '〸๑/12/2026', '2026-12-11'],
  ['suzhou-ten superscript-eleven day', '〸¹/12/2026', '2026-12-11'],
  ['suzhou-ten circled-eleven day', '〸①/12/2026', '2026-12-11'],
  ['suzhou-ten devanagari-twelve month', '21/〸२/2026', '2026-12-21'],
  ['suzhou-ten bengali-eleven month', '21/〸১/2026', '2026-11-21'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO('〺९/12/2026'), '', 'date suzhou-thirty devanagari-nine stays invalid');
eq(extractLessonLabelIsoDate('حصة 〺९/12/2026'), '', 'label suzhou-thirty devanagari-nine stays invalid');
eq(normalizeDateToISO('百/2/2026'), '', 'date cjk hundred stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل تلاتة وتسعين شهر', '2034-09-21', 1.08],
  ['every ninety-three months', '2034-09-21', 1.08],
  ['alle dreiundneunzig Monate', '2034-09-21', 1.08],
  ['كل اتنين وتسعين يوم', '2027-03-23', 32.61],
  ['every ninety-two days', '2027-03-23', 32.61],
  ['alle zweiundneunzig Tage', '2027-03-23', 32.61],
  ['كل تمانية وعشرين سنة وست شهور', '2055-06-21', 0.29],
  ['every twenty-eight years and six months', '2055-06-21', 0.29],
  ['alle achtundzwanzig Jahre und sechs Monate', '2055-06-21', 0.29],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل بيع القصص الصوتية', 'audio story sales income', 'Einnahmen aus Verkauf von Audiogeschichten'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف شراء المفكات', 'screwdriver purchase expenses', 'Ausgaben für Schraubendreherkauf'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your hypercash number here', 'write your hypercash number here', 'add your hypercash number please', 'hypercash nummer hier eintragen', 'سجل رقم هايبر كاش هنا', 'ضيف رقم هايبر كاش لو سمحت', 'سجل رقم هايبركاش هنا', 'ضيف رقم هايبركاش لو سمحت', 'hypercash number goes here', 'type your hyper cash number here', 'write your hyper cash number here', 'add your hyper cash number please', 'hyper cash nummer hier eintragen', 'hyper cash number goes here', 'type your hyper money number here', 'write your hyper money number here', 'add your hyper money number please', 'hyper money nummer hier eintragen', 'سجل رقم هايبر موني هنا', 'ضيف رقم هايبر موني لو سمحت', 'hyper money number goes here']) {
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
for (const hw of ['مارست تمارين الواجب كلها', 'practiced all the homework exercises completely', 'alle Hausaufgabenübungen gänzlich geübt']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما مارستش تمارين الواجب', 'have not practiced all the homework exercises completely', 'die Hausaufgabenübungen nicht gänzlich geübt']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R101/R100 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ المحاضرة كاملا'), 'paid', 'neighbor R101 paid');
eq(normalizeRecordedToken('قبضت مبلغ الجلسة كاملا'), 'paid', 'neighbor R100 paid');
eq(normalizeRecordedToken('درس لايف عبر جيتسي'), 'online', 'neighbor R101 online');
eq(normalizeRecordedToken('درس لايف عبر هوبين'), 'online', 'neighbor R100 online');
eq(normalizeRecordedToken('انسحب من جدول الحصص'), 'cancelled', 'neighbor R101 cancelled');
eq(normalizeRecordedToken('انشطب من جدول الحصص'), 'cancelled', 'neighbor R100 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل اتنين وتسعين شهر'), '2034-08-21', 'neighbor R101 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل واحد وتسعين شهر'), '2034-07-21', 'neighbor R100 frequency');
eq(normalizeDateToISO('〸一/12/2026'), '2026-12-11', 'neighbor R101 suzhou cjk numerals');
eq(extractLessonLabelIsoDate('حصة 〸一/12/2026'), '2026-12-11', 'neighbor R101 suzhou cjk label');
eq(normalizeDateToISO('〸〡/12/2026'), '2026-12-11', 'neighbor R100 suzhou tens numerals');
eq(buildPaymentMethodLines({ instaPayId: 'type your turbocash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R101 turbocash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your flashcash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R100 flashcash placeholder suppressed');
eq(cardHw('طبقت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R101 homework');
eq(cardHw('نفذت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R100 homework');
eq(getSignedTransactionAmount({ type: 'دخل بيع الألعاب الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R101 finance');
eq(getSignedTransactionAmount({ type: 'دخل بيع الإملاءات الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R100 finance');

console.log(`review23Round102LessonsMoney: ${n} assertions passed`);
