/** Review23 round142 LESSONS/MONEY.
 * Fresh beyond R141 (checklist R140+R141 deduped; every
 * group probe-failed before the fix, already-working
 * kin swapped out): قبضت/استلمت مبلغ التجمع/اللقاء
 * التأسيسي بالكامل kin (التمكيني already read —
 * neighbour; collected/received the founding
 * gathering/meeting amount in full,
 * Gründungstreffenbeitrag/
 * Gründungsbegegnungsbeitrag komplett bekommen),
 * لسه فلوس الحصة ما اتلهبتليش/ما اتشعللتليش خالص kin
 * owing (اتأججت/اتسعرت + kindled forth +
 * hervorgeflackert already read — swapped; blazed up/
 * flared up + hervorgezüngelt/hervorgelodert fresh),
 * دفع تلاتة وسبعين تمن الحصة بس/paid a seventy-third
 * of the lesson price/nur ein Dreiundsiebzigstel des
 * Stundenpreises bezahlt partial, حضر من لحظة بداية
 * التجمع/اللقاء التأسيسي + حضر بداية التجمع التأسيسي
 * present, ما حضرش التجمع/اللقاء التأسيسي النهاردة
 * خالص absent, درس لايف عبر مامبل/تطبيق مامبل
 * variants (live/online lesson via mumble/mumble app,
 * Live-/Online-Stunde über Mumble/Mumble App)
 * platform (تيم سبيك already read — neighbour),
 * وجاهية/حضوري في مقر المدرسة البرازيلية/
 * الفنزويلية, face to face at the brazilian/
 * venezuelan school, Präsenz in der brasilianischen/
 * venezolanischen Schule offline (الغيانية/السورينامية
 * already read — neighbours), اترعب من جدول الحصص
 * cancelled (اتفزع already read — neighbour; was
 * terrified/panicked off the schedule, aus dem
 * Stundenplan verängstigt/in Panik versetzt worden),
 * تجمع/لقاء تأسيسي مجاني بالكامل, completely/wholly
 * free founding gathering/meeting, völlig
 * kostenloses Gründungstreffen/gänzlich kostenlose
 * Gründungsbegegnung exempt (تمكيني مجاني بالكامل
 * already read), uncovered numeral kin: Psalter
 * Pahlavi tens (U+10BAD/10BAE = 10/20) + ones
 * (U+10BA9-10BAC = 1-4, one repeated additively)
 * composites (date read '', label dropped the tens /
 * garbled; standalone Psalter tens/ones already read
 * — neighbour, Inscriptional Pahlavi tens+ones
 * already read), Greek acrophonic one, Roman Ⅻ and
 * fraction glyphs stay invalid — fraction partial
 * stays partial), كل مائة وتلاتة وتلاتين شهر/مائة
 * واتنين وتلاتين يوم/تمانية وستين سنة وست شهور
 * frequencies advancing monthly (132 شهر already
 * read — neighbour), finance categories (عوائد بيع
 * روايات رومانسية/romantic novels sales revenue/
 * Einnahmen aus Verkauf romantischer Romane income —
 * romance novel sales revenue already signed, swapped;
 * تكاليف شراء دفاتر ملاحظات/notebooks purchase costs/
 * Ausgaben für Notizbuchanschaffung expense) signing
 * 0 (روايات تاريخية/أشرطة لاصقة already read —
 * neighbours), joined triacontacash/triaconta-money
 * placeholders reaching parents (spaced triaconta
 * cash and ترياكونتا كاش/ترياكونتا موني kin too;
 * enneacosacash kin already read — neighbour),
 * homework أتقنت عروض/أحسنت نقد تمارين الواجب كلها/
 * mastered presentations/criticism all the homework
 * exercises completely/in allen
 * Hausaufgabenübungen gänzlich gerasselt/geraschelt +
 * ما أتقنتش عروض/ما أحسنتش نقد تمارين الواجب/have
 * not mastered presentations all the homework
 * exercises completely/nicht in allen
 * Hausaufgabenübungen gänzlich gerasselt (أتقنت
 * بلاغة/أدب + geprasselt/geknistert already read —
 * neighbours).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round142LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ التجمع التأسيسي بالكامل', 'استلمت مبلغ التجمع التأسيسي بالكامل', 'قبضت مبلغ اللقاء التأسيسي بالكامل', 'استلمت مبلغ اللقاء التأسيسي بالكامل', 'collected the founding gathering amount in full', 'received the founding gathering amount in full', 'collected the founding meeting amount in full', 'received the founding meeting amount in full', 'Gründungstreffenbeitrag komplett bekommen', 'Gründungsbegegnungsbeitrag komplett bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتلهبتليش خالص', 'لسه فلوس الدرس ما اتلهبتليش خالص', 'لسه فلوس الحصة ما اتشعللتليش خالص', 'لسه فلوس الدرس ما اتشعللتليش خالص', 'session money has still not blazed up for me at all', 'lesson money has still not blazed up for me at all', 'session money has still not flared up for me at all', 'lesson money has still not flared up for me at all', 'Sitzungsgeld ist bei mir noch gar nicht hervorgezüngelt worden', 'Stundengeld ist bei mir noch gar nicht hervorgezüngelt worden', 'Sitzungsgeld ist bei mir noch gar nicht hervorgelodert worden', 'Stundengeld ist bei mir noch gar nicht hervorgelodert worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع تلاتة وسبعين تمن الحصة بس', 'paid a seventy-third of the lesson price', 'nur ein Dreiundsiebzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية التجمع التأسيسي', 'حضر من لحظة بداية اللقاء التأسيسي', 'حضر بداية التجمع التأسيسي', 'حضر بداية اللقاء التأسيسي', 'present from the moment the founding gathering started', 'present from the moment the founding meeting started', 'ab dem Moment des Gründungstreffenstarts anwesend', 'ab dem Moment des Gründungsbegegnungsstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش التجمع التأسيسي النهاردة خالص', 'ما حضرش اللقاء التأسيسي النهاردة خالص', 'ما حضرش التجمع التأسيسي خالص', 'ما حضرش اللقاء التأسيسي خالص', 'did not attend the founding gathering at all today', 'did not attend the founding meeting at all today', 'war überhaupt nicht bei dem heutigen Gründungstreffen', 'war überhaupt nicht bei der heutigen Gründungsbegegnung']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر مامبل', 'حصة لايف عبر مامبل', 'درس مباشر عبر مامبل', 'درس لايف على مامبل', 'live lesson via mumble', 'online lesson via mumble app', 'Live-Stunde über Mumble', 'Online-Stunde über Mumble App', 'درس لايف عبر تطبيق مامبل', 'حصة لايف عبر تطبيق مامبل', 'درس مباشر عبر تطبيق مامبل', 'درس لايف على تطبيق مامبل', 'live lesson via the mumble app', 'online lesson via the mumble app', 'Live-Stunde über die Mumble App', 'Online-Stunde über die Mumble App']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة البرازيلية', 'حضوري في مقر المدرسة البرازيلية', 'face to face at the brazilian school', 'Präsenz in der brasilianischen Schule', 'وجاهية في مقر المدرسة الفنزويلية', 'حضوري في مقر المدرسة الفنزويلية', 'face to face at the venezuelan school', 'Präsenz in der venezolanischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اترعب من جدول الحصص', 'اترعب من الجدول', 'was terrified off the schedule', 'aus dem Stundenplan verängstigt worden', 'was panicked off the schedule', 'aus dem Stundenplan in Panik versetzt worden']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['تجمع تأسيسي مجاني بالكامل', 'لقاء تأسيسي مجاني بالكامل', 'completely free founding gathering', 'wholly free founding meeting', 'completely free founding meeting', 'wholly free founding gathering', 'völlig kostenloses Gründungstreffen', 'gänzlich kostenlose Gründungsbegegnung']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('تجمع تمكيني مجاني بالكامل'), 'exempted', 'neighbor تجمع تمكيني مجاني بالكامل already read (swapped)');
eq(normalizeRecordedToken('درس لايف عبر تيم سبيك'), 'online', 'neighbor تيم سبيك already read (swapped)');
eq(normalizeRecordedToken('اتفزع من جدول الحصص'), 'cancelled', 'neighbor اتفزع already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتأججتليش خالص'), 'not_paid', 'neighbor اتأججت already read (swapped)');
eq(normalizeRecordedToken('lesson money has still not kindled forth for me at all'), 'not_paid', 'neighbor kindled already read (swapped)');
eq(normalizeRecordedToken('Sitzungsgeld ist bei mir noch gar nicht hervorgeflackert worden'), 'not_paid', 'neighbor hervorgeflackert already read (swapped)');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التمكيني بالكامل'), 'paid', 'neighbor التمكيني already read (swapped)');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة الغيانية'), 'offline', 'neighbor الغيانية already read (swapped)');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة السورينامية'), 'offline', 'neighbor السورينامية already read (swapped)');

// --- 4. Psalter Pahlavi tens + ones composite numeral kin.
const cp = (c: number) => String.fromCodePoint(c);
const PTEN = (d: number) => cp(d === 10 ? 0x10BAD : 0x10BAE); // Psalter 10/20
const PONE = cp(0x10BA9); // Psalter one, repeated additively
const NUM_CASES: Array<[string, string, string]> = [
  ['psalter-ten one day', `${PTEN(10)}${PONE}/12/2026`, '2026-12-11'],
  ['psalter-ten two-ones day', `${PTEN(10)}${PONE}${PONE}/12/2026`, '2026-12-12'],
  ['psalter-ten three day', `${PTEN(10)}${cp(0x10BAB)}/12/2026`, '2026-12-13'],
  ['psalter-ten four day', `${PTEN(10)}${cp(0x10BAC)}/12/2026`, '2026-12-14'],
  ['psalter-twenty one day', `${PTEN(20)}${PONE}/12/2026`, '2026-12-21'],
  ['psalter-twenty two-ones day', `${PTEN(20)}${PONE}${PONE}/12/2026`, '2026-12-22'],
  ['psalter-twenty three day', `${PTEN(20)}${cp(0x10BAB)}/12/2026`, '2026-12-23'],
  ['psalter-twenty four day', `${PTEN(20)}${cp(0x10BAC)}/12/2026`, '2026-12-24'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${PTEN(10)}/12/2026`), '2026-12-10', 'neighbor psalter standalone ten already read');
eq(normalizeDateToISO(`${PONE}/12/2026`), '2026-12-01', 'neighbor psalter standalone one already read');
eq(normalizeDateToISO(`〸${cp(0x10142)}/12/2026`), '', 'date greek acrophonic one stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل مائة وتلاتة وتلاتين شهر', '2038-01-21', 0.75],
  ['كل مائة وثلاثة وثلاثين شهر', '2038-01-21', 0.75],
  ['كل مائه وتلاتة وتلاتين شهر', '2038-01-21', 0.75],
  ['every one hundred thirty-three months', '2038-01-21', 0.75],
  ['alle einhundertdreiunddreißig Monate', '2038-01-21', 0.75],
  ['كل مائة واتنين وتلاتين يوم', '2027-05-02', 22.73],
  ['كل مائه واتنين وتلاتين يوم', '2027-05-02', 22.73],
  ['every one hundred thirty-two days', '2027-05-02', 22.73],
  ['alle einhundertzweiunddreißig Tage', '2027-05-02', 22.73],
  ['كل تمانية وستين سنة وست شهور', '2095-06-21', 0.12],
  ['كل تمانيه وستين سنه وست شهور', '2095-06-21', 0.12],
  ['every sixty-eight years and six months', '2095-06-21', 0.12],
  ['alle achtundsechzig Jahre und sechs Monate', '2095-06-21', 0.12],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['عوائد بيع روايات رومانسية', 'romantic novels sales revenue', 'Einnahmen aus Verkauf romantischer Romane'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['تكاليف شراء دفاتر ملاحظات', 'notebooks purchase costs', 'Ausgaben für Notizbuchanschaffung'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات تاريخية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor روايات تاريخية already read');
eq(getSignedTransactionAmount({ type: 'romance novel sales revenue', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor romance novel already read (swapped)');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء أشرطة لاصقة', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor أشرطة لاصقة already signed (swapped)');

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your triacontacash number here', 'write your triacontacash number here', 'add your triacontacash number please', 'triacontacash nummer hier eintragen', 'سجل رقم ترياكونتا كاش هنا', 'ضيف رقم ترياكونتا كاش لو سمحت', 'سجل رقم ترياكونتاكاش هنا', 'ضيف رقم ترياكونتاكاش لو سمحت', 'triacontacash number goes here', 'type your triaconta cash number here', 'write your triaconta cash number here', 'add your triaconta cash number please', 'triaconta cash nummer hier eintragen', 'triaconta cash number goes here', 'type your triaconta money number here', 'write your triaconta money number here', 'add your triaconta money number please', 'triaconta money nummer hier eintragen', 'سجل رقم ترياكونتا موني هنا', 'ضيف رقم ترياكونتا موني لو سمحت', 'triaconta money number goes here']) {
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
for (const hw of ['أتقنت عروض تمارين الواجب كلها', 'أحسنت عروض تمارين الواجب كلها', 'أتقنت نقد تمارين الواجب كلها', 'أحسنت نقد تمارين الواجب كلها', 'mastered presentations all the homework exercises completely', 'perfected presentations all the homework exercises completely', 'mastered criticism all the homework exercises completely', 'perfected criticism all the homework exercises completely', 'in allen Hausaufgabenübungen gänzlich gerasselt', 'in allen Hausaufgabenübungen gänzlich geraschelt']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أتقنتش عروض تمارين الواجب', 'ما أحسنتش عروض تمارين الواجب', 'ما أتقنتش نقد تمارين الواجب', 'ما أحسنتش نقد تمارين الواجب', 'have not mastered presentations all the homework exercises completely', 'have not mastered criticism all the homework exercises completely', 'nicht in allen Hausaufgabenübungen gänzlich gerasselt', 'nicht in allen Hausaufgabenübungen gänzlich geraschelt']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R141/R140 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ التجمع التمكيني بالكامل'), 'paid', 'neighbor R141 paid');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التنظيمي بالكامل'), 'paid', 'neighbor R140 paid');
eq(normalizeRecordedToken('تجمع تمكيني مجاني بالكامل'), 'exempted', 'neighbor R141 exempt');
eq(normalizeRecordedToken('تجمع تنظيمي مجاني بالكامل'), 'exempted', 'neighbor R140 exempt');
eq(normalizeRecordedToken('درس لايف عبر تيم سبيك'), 'online', 'neighbor R141 online');
eq(normalizeRecordedToken('درس لايف عبر بالتوك'), 'online', 'neighbor R140 online');
eq(normalizeRecordedToken('اتفزع من جدول الحصص'), 'cancelled', 'neighbor R141 cancelled');
eq(normalizeRecordedToken('اتنفر من جدول الحصص'), 'cancelled', 'neighbor R140 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة واتنين وتلاتين شهر'), '2037-12-21', 'neighbor R141 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وواحد وتلاتين شهر'), '2037-11-21', 'neighbor R140 frequency');
const cp2 = (c: number) => String.fromCodePoint(c);
eq(normalizeDateToISO(`${cp2(0x10B7C)}${cp2(0x10B78)}/12/2026`), '2026-12-11', 'neighbor R141 pahlavi numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp2(0x10B7C)}${cp2(0x10B78)}/12/2026`), '2026-12-11', 'neighbor R141 pahlavi label');
eq(normalizeDateToISO(`${cp2(0x10B5C)}${cp2(0x10B58)}/12/2026`), '2026-12-11', 'neighbor R140 parthian numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp2(0x10B5C)}${cp2(0x10B58)}/12/2026`), '2026-12-11', 'neighbor R140 parthian label');
eq(buildPaymentMethodLines({ instaPayId: 'type your enneacosacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R141 enneacosacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your octacosacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R140 octacosacash placeholder suppressed');
eq(cardHw('أتقنت بلاغة تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R141 homework');
eq(cardHw('أتقنت نحو تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R140 homework');
eq(cardHw('in allen Hausaufgabenübungen gänzlich geprasselt').homeworkPctLabel, '100%', 'neighbor geprasselt already read (swapped)');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات تاريخية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R141 finance');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات مصورة', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R140 finance');

console.log(`review23Round142LessonsMoney: ${n} assertions passed`);
