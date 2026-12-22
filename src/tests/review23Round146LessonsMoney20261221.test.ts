/** Review23 round146 LESSONS/MONEY.
 * Fresh beyond R145 (checklist R144+R145 deduped; every
 * group probe-failed before the fix, already-working
 * kin swapped out): قبضت/استلمت مبلغ التجمع/اللقاء
 * التوعوي بالكامل kin (التثقيفي already read — neighbour;
 * collected/received the awareness gathering/meeting
 * amount in full, Aufklärungstreffenbeitrag/
 * Aufklärungsbegegnungsbeitrag komplett bekommen),
 * لسه فلوس الحصة ما اشتعلتليش/ما اتحمرتليش خالص kin
 * owing (اتقدت/اتجمرت R145 + اتوهجت/اتلهبت/اتضرمت/
 * اتوقدت + caught fire/flared up/lit up +
 * hervoraufgelodert/hervorentflammt already read —
 * swapped out; kindled up/ignited +
 * hervoraufgeglüht/hervoraufgeflackert fresh),
 * دفع سبعة وسبعين تمن الحصة بس/paid a seventy-seventh
 * of the lesson price/nur ein Siebenundsiebzigstel des
 * Stundenpreises bezahlt partial, حضر من لحظة بداية
 * التجمع/اللقاء التوعوي + حضر بداية التجمع التوعوي
 * present (التثقيفي already read — neighbour), ما حضرش
 * التجمع/اللقاء التوعوي النهاردة خالص absent, درس لايف
 * عبر جوتو ميتينج/تطبيق جوتو ميتينج variants (live/
 * online lesson via gotomeeting app, Live-/Online-
 * Stunde über GoToMeeting App — درس لايف عبر جوتو
 * ميتينج/جوتوميتينج + bare via gotomeeting already
 * read, swapped) platform (ويبكس already read —
 * neighbour), وجاهية/حضوري في مقر المدرسة
 * الباراغوانية/الأوروغوانية, face to face at the
 * paraguayan/uruguayan school, Präsenz in der
 * paraguayischen/uruguayischen Schule offline
 * (التشيلية/الأرجنتينية already read — neighbours),
 * اتهز من جدول الحصص cancelled (اتخبط + اتزحزح R138 +
 * اتنفض + shaken + gerüttelt/geprallt already read,
 * swapped; was jiggled/wobbled off the schedule, aus
 * dem Stundenplan geschüttelt/gewackelt worden fresh),
 * تجمع/لقاء توعوي مجاني بالكامل, completely/wholly
 * free awareness gathering/meeting, völlig kostenloses
 * Aufklärungstreffen/gänzlich kostenlose
 * Aufklärungsbegegnung exempt (تثقيفي مجاني بالكامل
 * already read — neighbour),
 * Elymaic has no numerals at all (letters only) —
 * swapped fresh additive Hatran tens (U+108FD = 10,
 * repeated) + one (U+108FB, repeated additively)
 * composites (date/label misread the repeated
 * tens/ones; standalone Hatran ten/one/five and
 * ten+one/twenty+one already read — neighbours,
 * Old Hungarian tens+one already read), Elymaic
 * letter, Greek acrophonic one, Roman Ⅻ and fraction
 * glyphs stay invalid — fraction partial stays
 * partial), كل مائة وسبعة وتلاتين شهر/مائة وستة
 * وتلاتين يوم/اتنين وسبعين سنة وست شهور frequencies
 * advancing monthly (136 شهر already read — neighbour),
 * finance categories (عوائد بيع روايات رعب/horror
 * novels sales revenue/Einnahmen aus Verkauf von
 * Gruselromanen income — von Horrorromanen already
 * signed, swapped; تكاليف شراء مساطر معدنية/metal
 * rulers purchase costs/Metalllineale
 * Anschaffungskosten expense) signing 0 (روايات خيال
 * علمي/مقصات معدنية already read — neighbours),
 * joined tetratriacontacash/tetratriaconta-money
 * placeholders reaching parents (spaced tetratriaconta
 * cash and تيتراترياكونتا كاش/تيتراترياكونتا موني kin
 * too; tritriacontacash kin already read — neighbour),
 * homework أتقنت قصيدة/أحسنت حكاية تمارين الواجب
 * كلها/mastered poem/tale all the homework exercises
 * completely/in allen Hausaufgabenübungen gänzlich
 * geknarrt/gequietscht + ما أتقنتش قصيدة/ما أحسنتش
 * حكاية تمارين الواجب/have not mastered poem all the
 * homework exercises completely/nicht in allen
 * Hausaufgabenübungen gänzlich geknarrt (أتقنت مقال/
 * قصة + geknistert already read — neighbours).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round146LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ التجمع التوعوي بالكامل', 'استلمت مبلغ التجمع التوعوي بالكامل', 'قبضت مبلغ اللقاء التوعوي بالكامل', 'استلمت مبلغ اللقاء التوعوي بالكامل', 'collected the awareness gathering amount in full', 'received the awareness gathering amount in full', 'collected the awareness meeting amount in full', 'received the awareness meeting amount in full', 'Aufklärungstreffenbeitrag komplett bekommen', 'Aufklärungsbegegnungsbeitrag komplett bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اشتعلتليش خالص', 'لسه فلوس الدرس ما اشتعلتليش خالص', 'لسه فلوس الحصة ما اتحمرتليش خالص', 'لسه فلوس الدرس ما اتحمرتليش خالص', 'session money has still not kindled up for me at all', 'lesson money has still not kindled up for me at all', 'session money has still not ignited for me at all', 'lesson money has still not ignited for me at all', 'Sitzungsgeld ist bei mir noch gar nicht hervoraufgeglüht worden', 'Stundengeld ist bei mir noch gar nicht hervoraufgeglüht worden', 'Sitzungsgeld ist bei mir noch gar nicht hervoraufgeflackert worden', 'Stundengeld ist bei mir noch gar nicht hervoraufgeflackert worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع سبعة وسبعين تمن الحصة بس', 'paid a seventy-seventh of the lesson price', 'nur ein Siebenundsiebzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية التجمع التوعوي', 'حضر من لحظة بداية اللقاء التوعوي', 'حضر بداية التجمع التوعوي', 'حضر بداية اللقاء التوعوي', 'present from the moment the awareness gathering started', 'present from the moment the awareness meeting started', 'ab dem Moment des Aufklärungsbegegnungsstarts anwesend', 'ab dem Moment des Aufklärungstreffenbeginns anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش التجمع التوعوي النهاردة خالص', 'ما حضرش اللقاء التوعوي النهاردة خالص', 'ما حضرش التجمع التوعوي خالص', 'ما حضرش اللقاء التوعوي خالص', 'did not attend the awareness gathering at all today', 'did not attend the awareness meeting at all today', 'war überhaupt nicht bei der heutigen Aufklärungsbegegnung', 'war überhaupt nicht bei der heutigen Aufklärungsveranstaltung']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['حصة لايف عبر جوتو ميتينج', 'درس مباشر عبر جوتو ميتينج', 'درس لايف على جوتو ميتينج', 'حصة لايف على جوتو ميتينج', 'live lesson via gotomeeting app', 'online lesson via gotomeeting app', 'Live-Stunde über GoToMeeting App', 'Online-Stunde über GoToMeeting App', 'درس لايف عبر تطبيق جوتو ميتينج', 'حصة لايف عبر تطبيق جوتو ميتينج', 'درس مباشر عبر تطبيق جوتو ميتينج', 'درس لايف على تطبيق جوتو ميتينج', 'live lesson via the gotomeeting app', 'online lesson via the gotomeeting app', 'Live-Stunde über die GoToMeeting App', 'Online-Stunde über die GoToMeeting App']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة الباراغوانية', 'حضوري في مقر المدرسة الباراغوانية', 'face to face at the paraguayan school', 'Präsenz in der paraguayischen Schule', 'وجاهية في مقر المدرسة الأوروغوانية', 'حضوري في مقر المدرسة الأوروغوانية', 'face to face at the uruguayan school', 'Präsenz in der uruguayischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتهز من جدول الحصص', 'اتهز من الجدول', 'was jiggled off the schedule', 'aus dem Stundenplan geschüttelt worden', 'was wobbled off the schedule', 'aus dem Stundenplan gewackelt worden']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['تجمع توعوي مجاني بالكامل', 'لقاء توعوي مجاني بالكامل', 'completely free awareness gathering', 'wholly free awareness meeting', 'completely free awareness meeting', 'wholly free awareness gathering', 'völlig kostenloses Aufklärungstreffen', 'gänzlich kostenlose Aufklärungsbegegnung']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('تجمع تثقيفي مجاني بالكامل'), 'exempted', 'neighbor تجمع تثقيفي مجاني بالكامل already read (swapped)');
eq(normalizeRecordedToken('درس لايف عبر ويبكس'), 'online', 'neighbor ويبكس already read (swapped)');
eq(normalizeRecordedToken('درس لايف عبر جوتو ميتينج'), 'online', 'neighbor درس لايف عبر جوتو ميتينج already read (swapped)');
eq(normalizeRecordedToken('live lesson via gotomeeting'), 'online', 'neighbor bare gotomeeting already read (swapped)');
eq(normalizeRecordedToken('اتخبط من جدول الحصص'), 'cancelled', 'neighbor اتخبط already read (swapped)');
eq(normalizeRecordedToken('اتزحزح من جدول الحصص'), 'cancelled', 'neighbor اتزحزح R138 already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتقدتليش خالص'), 'not_paid', 'neighbor اتقدت R145 already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتجمرتليش خالص'), 'not_paid', 'neighbor اتجمرت R145 already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتوهجتليش خالص'), 'not_paid', 'neighbor اتوهجت already read (swapped)');
eq(normalizeRecordedToken('session money has still not caught fire for me at all'), 'not_paid', 'neighbor caught fire already read (swapped)');
eq(normalizeRecordedToken('Sitzungsgeld ist bei mir noch gar nicht hervoraufgelodert worden'), 'not_paid', 'neighbor hervoraufgelodert already read (swapped)');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التثقيفي بالكامل'), 'paid', 'neighbor التثقيفي already read (swapped)');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة التشيلية'), 'offline', 'neighbor التشيلية already read (swapped)');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة الأرجنتينية'), 'offline', 'neighbor الأرجنتينية already read (swapped)');
eq(normalizeRecordedToken('present from the moment the educational gathering started'), 'present', 'neighbor educational present already read (swapped)');
eq(normalizeRecordedToken('completely free educational gathering'), 'exempted', 'neighbor educational free already read (swapped)');
eq(normalizeRecordedToken('was shaken off the schedule'), 'cancelled', 'neighbor shaken already read (swapped)');

// --- 4. Hatran tens + one composite numeral kin
// (Elymaic has no numerals — swapped).
const cp = (c: number) => String.fromCodePoint(c);
const HTEN = cp(0x108FD); // Hatran ten, repeated additively
const HONE = cp(0x108FB); // Hatran one, repeated additively
const NUM_CASES: Array<[string, string, string]> = [
  ['hatran-ten two-ones day', `${HTEN}${HONE}${HONE}/12/2026`, '2026-12-12'],
  ['hatran-ten three-ones day', `${HTEN}${HONE}${HONE}${HONE}/12/2026`, '2026-12-13'],
  ['hatran-ten four-ones day', `${HTEN}${HONE}${HONE}${HONE}${HONE}/12/2026`, '2026-12-14'],
  ['hatran-two-tens one day', `${HTEN}${HTEN}${HONE}/12/2026`, '2026-12-21'],
  ['hatran-two-tens two-ones day', `${HTEN}${HTEN}${HONE}${HONE}/12/2026`, '2026-12-22'],
  ['hatran-two-tens three-ones day', `${HTEN}${HTEN}${HONE}${HONE}${HONE}/12/2026`, '2026-12-23'],
  ['hatran-two-tens four-ones day', `${HTEN}${HTEN}${HONE}${HONE}${HONE}${HONE}/12/2026`, '2026-12-24'],
  ['hatran-three-tens one day', `${HTEN}${HTEN}${HTEN}${HONE}/12/2026`, '2026-12-31'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${HTEN}${HONE}/12/2026`), '2026-12-11', 'neighbor hatran ten+one already read (swapped)');
eq(normalizeDateToISO(`${HTEN}/12/2026`), '2026-12-10', 'neighbor hatran standalone ten already read');
eq(normalizeDateToISO(`${HONE}/12/2026`), '2026-12-01', 'neighbor hatran standalone one already read');
eq(normalizeDateToISO(`${cp(0x108FC)}/12/2026`), '2026-12-05', 'neighbor hatran standalone five already read');
eq(normalizeDateToISO(`${cp(0x10FE0)}/12/2026`), '', 'date elymaic letter stays invalid');
eq(normalizeDateToISO(`〸${cp(0x10142)}/12/2026`), '', 'date greek acrophonic one stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل مائة وسبعة وتلاتين شهر', '2038-05-21', 0.73],
  ['كل مائة وسبعة وثلاثين شهر', '2038-05-21', 0.73],
  ['كل مائه وسبعة وتلاتين شهر', '2038-05-21', 0.73],
  ['every one hundred thirty-seven months', '2038-05-21', 0.73],
  ['alle einhundertsiebenunddreißig Monate', '2038-05-21', 0.73],
  ['كل مائة وستة وتلاتين يوم', '2027-05-06', 22.06],
  ['كل مائه وستة وتلاتين يوم', '2027-05-06', 22.06],
  ['every one hundred thirty-six days', '2027-05-06', 22.06],
  ['alle einhundertsechsunddreißig Tage', '2027-05-06', 22.06],
  ['كل اتنين وسبعين سنة وست شهور', '2099-06-21', 0.11],
  ['كل اتنين وسبعين سنه وست شهور', '2099-06-21', 0.11],
  ['every seventy-two years and six months', '2099-06-21', 0.11],
  ['alle zweiundsiebzig Jahre und sechs Monate', '2099-06-21', 0.11],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['عوائد بيع روايات رعب', 'horror novels sales revenue', 'Einnahmen aus Verkauf von Gruselromanen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['تكاليف شراء مساطر معدنية', 'metal rulers purchase costs', 'Metalllineale Anschaffungskosten'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات خيال علمي', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor روايات خيال علمي already read');
eq(getSignedTransactionAmount({ type: 'Einnahmen aus Verkauf von Horrorromanen', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor Horrorromanen already signed (swapped)');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء مقصات معدنية', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor مقصات معدنية already signed (swapped)');

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your tetratriacontacash number here', 'write your tetratriacontacash number here', 'add your tetratriacontacash number please', 'tetratriacontacash nummer hier eintragen', 'سجل رقم تيتراترياكونتا كاش هنا', 'ضيف رقم تيتراترياكونتا كاش لو سمحت', 'سجل رقم تيتراترياكونتاكاش هنا', 'ضيف رقم تيتراترياكونتاكاش لو سمحت', 'tetratriacontacash number goes here', 'type your tetratriaconta cash number here', 'write your tetratriaconta cash number here', 'add your tetratriaconta cash number please', 'tetratriaconta cash nummer hier eintragen', 'tetratriaconta cash number goes here', 'type your tetratriaconta money number here', 'write your tetratriaconta money number here', 'add your tetratriaconta money number please', 'tetratriaconta money nummer hier eintragen', 'سجل رقم تيتراترياكونتا موني هنا', 'ضيف رقم تيتراترياكونتا موني لو سمحت', 'tetratriaconta money number goes here']) {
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
for (const hw of ['أتقنت قصيدة تمارين الواجب كلها', 'أحسنت قصيدة تمارين الواجب كلها', 'أتقنت حكاية تمارين الواجب كلها', 'أحسنت حكاية تمارين الواجب كلها', 'mastered poem all the homework exercises completely', 'perfected poem all the homework exercises completely', 'mastered tale all the homework exercises completely', 'perfected tale all the homework exercises completely', 'in allen Hausaufgabenübungen gänzlich geknarrt', 'in allen Hausaufgabenübungen gänzlich gequietscht']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أتقنتش قصيدة تمارين الواجب', 'ما أحسنتش قصيدة تمارين الواجب', 'ما أتقنتش حكاية تمارين الواجب', 'ما أحسنتش حكاية تمارين الواجب', 'have not mastered poem all the homework exercises completely', 'have not mastered tale all the homework exercises completely', 'nicht in allen Hausaufgabenübungen gänzlich geknarrt', 'nicht in allen Hausaufgabenübungen gänzlich gequietscht']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}


// --- 9. Neighbors: R145/R144 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ التجمع التثقيفي بالكامل'), 'paid', 'neighbor R145 paid');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التحفيزي بالكامل'), 'paid', 'neighbor R144 paid');
eq(normalizeRecordedToken('تجمع تثقيفي مجاني بالكامل'), 'exempted', 'neighbor R145 exempt');
eq(normalizeRecordedToken('تجمع تحفيزي مجاني بالكامل'), 'exempted', 'neighbor R144 exempt');
eq(normalizeRecordedToken('درس لايف عبر ويبكس'), 'online', 'neighbor R145 online');
eq(normalizeRecordedToken('درس لايف عبر فيس تايم'), 'online', 'neighbor R144 online');
eq(normalizeRecordedToken('اتخبط من جدول الحصص'), 'cancelled', 'neighbor R145 cancelled');
eq(normalizeRecordedToken('اتجفل من جدول الحصص'), 'cancelled', 'neighbor R144 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وستة وتلاتين شهر'), '2038-04-21', 'neighbor R145 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وخمسة وتلاتين شهر'), '2038-03-21', 'neighbor R144 frequency');
const cp2 = (c: number) => String.fromCodePoint(c);
eq(normalizeDateToISO(`${cp2(0x10CFC)}${cp2(0x10CFA)}/12/2026`), '2026-12-11', 'neighbor R145 old hungarian numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp2(0x10CFC)}${cp2(0x10CFA)}/12/2026`), '2026-12-11', 'neighbor R145 old hungarian label');
eq(normalizeDateToISO(`${cp2(0x10AEE)}${cp2(0x10AEB)}/12/2026`), '2026-12-21', 'neighbor R144 manichaean numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp2(0x10AEE)}${cp2(0x10AEB)}/12/2026`), '2026-12-21', 'neighbor R144 manichaean label');
eq(buildPaymentMethodLines({ instaPayId: 'type your tritriacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R145 tritriacontacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your dotriacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R144 dotriacontacash placeholder suppressed');
eq(cardHw('أتقنت مقال تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R145 homework');
eq(cardHw('أتقنت نثر تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R144 homework');
eq(cardHw('in allen Hausaufgabenübungen gänzlich geknistert').homeworkPctLabel, '100%', 'neighbor geknistert already read (swapped)');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات خيال علمي', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R145 finance');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات فانتازيا', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R144 finance');

console.log(`review23Round146LessonsMoney: ${n} assertions passed`);
