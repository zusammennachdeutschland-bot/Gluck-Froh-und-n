/** Review23 round98 LESSONS/MONEY.
 * Fresh beyond R97: استلمت مبلغ الدرس بالكامل re-billed
 * (قبضت مبلغ الدرس بالكامل/received the lesson amount
 * fully+completely/Stundenbetrag vollständig bekommen+
 * eingezogen fresh; received in full + erhalten already
 * read — neighbours), لسه فلوس الحصة ما وصلتليش خالص kin
 * owing (لسه فلوس الدرس ما وصلتليش خالص/session money
 * has still not reached me at all/Sitzungsgeld ist bei
 * mir noch gar nicht angekommen fresh; lesson EN/DE kin
 * already read — neighbours), دفع تسعة وعشرين تمن
 * الحصة بس/paid a twenty-ninth of the lesson price/nur
 * ein Neunundzwanzigstel des Stundenpreises bezahlt
 * partial, حضر من لحظة بداية الندوة/present from the
 * moment the seminar started/ab dem Moment des
 * Seminarstarts anwesend present, ما حضرش الندوة
 * النهاردة خالص/did not attend the seminar at all
 * today/war überhaupt nicht im heutigen Seminar absent,
 * درس لايف عبر تشايم variants (حصة لايف عبر/درس مباشر
 * عبر/درس لايف على تشايم, live/online lesson via chime,
 * Live-/Online-Stunde über Chime) platform, وجاهية/
 * حضوري في مقر المدرسة الكورية/face to face at the
 * korean school/Präsenz in der koreanischen Schule
 * offline, انلغى من جدول الحصص cancelled (انلغى من
 * الجدول/was called off the schedule/aus dem Stundenplan
 * abgesagt worden fresh; اتلغى kin already read —
 * neighbour), ملتقى مجاني تماما/completely/wholly free
 * conference/völlig/gänzlich kostenlose Konferenz exempt,
 * uncovered numeral kin: digit+formal-ten composites
 * 一拾一/一拾九/二拾/二拾一/二拾九/三拾/三拾一/三拾壹
 * + 一拾二 month (read '' / dropped to a wrong day in
 * labels; 四拾一 out-of-range, 百 hundred, Roman Ⅻ and
 * fraction glyphs stay invalid — Roman/acrophonic
 * non-positional ruled, fraction partial stays partial),
 * كل تسعة وتمانين شهر/تمانية وتمانين يوم/أربعة
 * وعشرين سنة وست شهور frequencies advancing monthly,
 * finance categories (دخل بيع المناقشات الصوتية/audio
 * discussion sales income/Einnahmen aus Verkauf von
 * Audiodiskussionen income, مصاريف شراء المناقل/
 * protractor purchase expenses/Ausgaben für
 * Winkelmesserkauf expense) signing 0, joined
 * rapidcash/rapid money placeholders reaching parents
 * (spaced rapid cash and رابيدكاش kin too), homework
 * غطيت تمارين الواجب كلها/accomplished all the homework
 * exercises completely/alle Hausaufgabenübungen gänzlich
 * vollendet + ما غطيتش تمارين الواجب/have not
 * accomplished all the homework exercises completely/die
 * Hausaufgabenübungen nicht gänzlich vollendet.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round98LessonsMoney20261221.test.ts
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
for (const s of ['استلمت مبلغ الدرس بالكامل', 'قبضت مبلغ الدرس بالكامل', 'received the lesson amount fully', 'received the lesson amount completely', 'Stundenbetrag vollständig bekommen', 'Stundenbetrag vollständig eingezogen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما وصلتليش خالص', 'لسه فلوس الدرس ما وصلتليش خالص', 'session money has still not reached me at all', 'Sitzungsgeld ist bei mir noch gar nicht angekommen']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع تسعة وعشرين تمن الحصة بس', 'paid a twenty-ninth of the lesson price', 'nur ein Neunundzwanzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية الندوة', 'present from the moment the seminar started', 'ab dem Moment des Seminarstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش الندوة النهاردة خالص', 'did not attend the seminar at all today', 'war überhaupt nicht im heutigen Seminar']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر تشايم', 'حصة لايف عبر تشايم', 'درس مباشر عبر تشايم', 'درس لايف على تشايم', 'live lesson via chime', 'online lesson via chime', 'Live-Stunde über Chime', 'Online-Stunde über Chime']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة الكورية', 'حضوري في مقر المدرسة الكورية', 'face to face at the korean school', 'Präsenz in der koreanischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['انلغى من جدول الحصص', 'انلغى من الجدول', 'was called off the schedule', 'aus dem Stundenplan abgesagt worden']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['ملتقى مجاني تماما', 'completely free conference', 'wholly free conference', 'völlig kostenlose Konferenz', 'gänzlich kostenlose Konferenz']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Digit+formal-ten composite numeral kin.
const NUM_CASES: Array<[string, string, string]> = [
  ['digit-formal eleven day', '一拾一/12/2026', '2026-12-11'],
  ['digit-formal nineteen day', '一拾九/12/2026', '2026-12-19'],
  ['digit-formal twenty day', '二拾/12/2026', '2026-12-20'],
  ['digit-formal twenty-one day', '二拾一/12/2026', '2026-12-21'],
  ['digit-formal twenty-nine day', '二拾九/12/2026', '2026-12-29'],
  ['digit-formal thirty day', '三拾/12/2026', '2026-12-30'],
  ['digit-formal thirty-one day', '三拾一/12/2026', '2026-12-31'],
  ['digit-formal thirty-one formal-unit day', '三拾壹/12/2026', '2026-12-31'],
  ['digit-formal twelve month', '21/一拾二/2026', '2026-12-21'],
  ['digit-formal eleven month', '21/一拾一/2026', '2026-11-21'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO('四拾一/12/2026'), '', 'date digit-formal forty-one stays invalid');
eq(normalizeDateToISO('百/2/2026'), '', 'date cjk hundred stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل تسعة وتمانين شهر', '2034-05-21', 1.12],
  ['every eighty-nine months', '2034-05-21', 1.12],
  ['alle neunundachtzig Monate', '2034-05-21', 1.12],
  ['كل تمانية وتمانين يوم', '2027-03-19', 34.09],
  ['every eighty-eight days', '2027-03-19', 34.09],
  ['alle achtundachtzig Tage', '2027-03-19', 34.09],
  ['كل أربعة وعشرين سنة وست شهور', '2051-06-21', 0.34],
  ['every twenty-four years and six months', '2051-06-21', 0.34],
  ['alle vierundzwanzig Jahre und sechs Monate', '2051-06-21', 0.34],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل بيع المناقشات الصوتية', 'audio discussion sales income', 'Einnahmen aus Verkauf von Audiodiskussionen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف شراء المناقل', 'protractor purchase expenses', 'Ausgaben für Winkelmesserkauf'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your rapidcash number here', 'write your rapidcash number here', 'add your rapidcash number please', 'rapidcash nummer hier eintragen', 'سجل رقم رابيد كاش هنا', 'ضيف رقم رابيد كاش لو سمحت', 'سجل رقم رابيدكاش هنا', 'ضيف رقم رابيدكاش لو سمحت', 'rapidcash number goes here', 'type your rapid cash number here', 'write your rapid cash number here', 'add your rapid cash number please', 'rapid cash nummer hier eintragen', 'rapid cash number goes here', 'type your rapid money number here', 'write your rapid money number here', 'add your rapid money number please', 'rapid money nummer hier eintragen', 'سجل رقم رابيد موني هنا', 'ضيف رقم رابيد موني لو سمحت', 'rapid money number goes here']) {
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
for (const hw of ['غطيت تمارين الواجب كلها', 'accomplished all the homework exercises completely', 'alle Hausaufgabenübungen gänzlich vollendet']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما غطيتش تمارين الواجب', 'have not accomplished all the homework exercises completely', 'die Hausaufgabenübungen nicht gänzlich vollendet']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R97/R96 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ الحصة بالكامل'), 'paid', 'neighbor R97 paid');
eq(normalizeRecordedToken('received the lesson amount in full'), 'paid', 'neighbor already-read paid');
eq(normalizeRecordedToken('استلمت فلوس الحصة بالكامل'), 'paid', 'neighbor R96 paid');
eq(normalizeRecordedToken('lesson money has still not reached me at all'), 'not_paid', 'neighbor already-read owing');
eq(normalizeRecordedToken('درس لايف عبر جوتو'), 'online', 'neighbor R97 online');
eq(normalizeRecordedToken('درس لايف عبر فونيج'), 'online', 'neighbor R96 online');
eq(normalizeRecordedToken('اتلغى من جدول الحصص'), 'cancelled', 'neighbor اتلغى cancelled');
eq(normalizeRecordedToken('انشال من جدول الحصص'), 'cancelled', 'neighbor R97 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل تمانية وتمانين شهر'), '2034-04-21', 'neighbor R97 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل سبعة وتمانين شهر'), '2034-03-21', 'neighbor R96 frequency');
eq(normalizeDateToISO('拾壹/12/2026'), '2026-12-11', 'neighbor R97 formal-ten numerals');
eq(normalizeDateToISO('二十一/12/2026'), '2026-12-21', 'neighbor R96 cjk composite numerals');
eq(buildPaymentMethodLines({ instaPayId: 'type your instantcash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R97 instantcash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your quickcash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R96 quickcash placeholder suppressed');
eq(cardHw('حليت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R97 homework');
eq(cardHw('قفلت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R96 homework');
eq(getSignedTransactionAmount({ type: 'دخل بيع الحوارات الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R97 finance');
eq(getSignedTransactionAmount({ type: 'دخل بيع المحادثات الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R96 finance');

console.log(`review23Round98LessonsMoney: ${n} assertions passed`);
