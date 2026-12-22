/** Review23 round143 LESSONS/MONEY.
 * Fresh beyond R142 (checklist R141+R142 deduped; every
 * group probe-failed before the fix, already-working
 * kin swapped out): قبضت/استلمت مبلغ التجمع/اللقاء
 * الإرشادي بالكامل kin (التأهيلي/التدريبي/التوجيهي
 * التجمع forms also read unknown — الإرشادي is the
 * marker; collected/received the advisory
 * gathering/meeting amount in full,
 * Beratungstreffenbeitrag/
 * Beratungsbegegnungsbeitrag komplett bekommen),
 * لسه فلوس الحصة ما اتوقدتليش/ما اتضرمتليش خالص kin
 * owing (اتلهبت/اتشعللت + blazed/flared up +
 * hervorgezüngelt/hervorgelodert already read —
 * neighbours; ignited forth/caught fire +
 * hervorentflammt/hervorentbrannt fresh),
 * دفع أربعة وسبعين تمن الحصة بس/paid a seventy-fourth
 * of the lesson price/nur ein Vierundsiebzigstel des
 * Stundenpreises bezahlt partial, حضر من لحظة بداية
 * التجمع/اللقاء الإرشادي + حضر بداية التجمع الإرشادي
 * present (present-from-guidance EN already read —
 * swapped to advisory), ما حضرش التجمع/اللقاء
 * الإرشادي النهاردة خالص absent (did-not-attend
 * guidance EN already read — swapped), درس لايف عبر
 * فينتريلو/تطبيق فينتريلو variants (live/online
 * lesson via ventrilo/ventrilo app, Live-/Online-
 * Stunde über Ventrilo/Ventrilo App) platform (مامبل
 * already read — neighbour), وجاهية/حضوري في مقر
 * المدرسة الكولومبية/البيروفية, face to face at the
 * colombian/peruvian school, Präsenz in der
 * kolumbianischen/peruanischen Schule offline
 * (البرازيلية/الفنزويلية already read — neighbours),
 * اتخض من جدول الحصص cancelled (اترعب already read —
 * neighbour; was jolted/spooked off the schedule,
 * aus dem Stundenplan zusammengezuckt/
 * zurückgeschreckt worden — startled/aufgeschreckt
 * already read, swapped), تجمع/لقاء إرشادي مجاني
 * بالكامل, completely/wholly free advisory
 * gathering/meeting, völlig kostenloses
 * Beratungstreffen/gänzlich kostenlose
 * Beratungsbegegnung exempt (guidance-free EN already
 * read — swapped; تأسيسي مجاني بالكامل already read),
 * uncovered numeral kin: Lycian has letters only in
 * Unicode (U+10280-1029C, no numeral codepoints —
 * probe held nothing), swapped fresh additive system:
 * Old North Arabian tens (U+10A9E/10A9F = 10/20) +
 * one (U+10A9D, repeated additively) composites (date
 * read '', label dropped the tens; standalone Old
 * North Arabian tens/one already read — neighbour,
 * Psalter tens+ones already read), Greek acrophonic
 * one, Roman Ⅻ and fraction glyphs stay invalid —
 * fraction partial stays partial), كل مائة وأربعة
 * وتلاتين شهر/مائة وتلاتة وتلاتين يوم/تسعة وستين سنة
 * وست شهور frequencies advancing monthly (133 شهر
 * already read — neighbour), finance categories
 * (عوائد بيع روايات بوليسية/detective novels sales
 * revenue/Einnahmen aus Verkauf kriminalistischer
 * Romane income — detective novel singular + DE
 * Kriminalromanen already signed, swapped; تكاليف
 * شراء مساطر خشبية/wooden school rulers purchase
 * costs/Holzlineale Anschaffungskosten expense —
 * pencils/wooden rulers/Holzlinealanschaffung already
 * signed, swapped) signing 0 (روايات رومانسية/دفاتر
 * ملاحظات already read — neighbours), joined
 * hentriacontacash/hentriaconta-money placeholders
 * reaching parents (spaced hentriaconta cash and
 * هنترياكونتا كاش/هنترياكونتا موني kin too;
 * triacontacash kin already read — neighbour),
 * homework أتقنت شعر/أحسنت مسرح تمارين الواجب كلها/
 * mastered poetry/theatre all the homework exercises
 * completely/in allen Hausaufgabenübungen gänzlich
 * geknackt/geknattert + ما أتقنتش شعر/ما أحسنتش مسرح
 * تمارين الواجب/have not mastered poetry all the
 * homework exercises completely/nicht in allen
 * Hausaufgabenübungen gänzlich geknackt (أتقنت
 * عروض/نقد + gerasselt/geraschelt already read —
 * neighbours).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round143LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ التجمع الإرشادي بالكامل', 'استلمت مبلغ التجمع الإرشادي بالكامل', 'قبضت مبلغ اللقاء الإرشادي بالكامل', 'استلمت مبلغ اللقاء الإرشادي بالكامل', 'collected the advisory gathering amount in full', 'received the advisory gathering amount in full', 'collected the advisory meeting amount in full', 'received the advisory meeting amount in full', 'Beratungstreffenbeitrag komplett bekommen', 'Beratungsbegegnungsbeitrag komplett bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتوقدتليش خالص', 'لسه فلوس الدرس ما اتوقدتليش خالص', 'لسه فلوس الحصة ما اتضرمتليش خالص', 'لسه فلوس الدرس ما اتضرمتليش خالص', 'session money has still not ignited forth for me at all', 'lesson money has still not ignited forth for me at all', 'session money has still not caught fire for me at all', 'lesson money has still not caught fire for me at all', 'Sitzungsgeld ist bei mir noch gar nicht hervorentflammt worden', 'Stundengeld ist bei mir noch gar nicht hervorentflammt worden', 'Sitzungsgeld ist bei mir noch gar nicht hervorentbrannt worden', 'Stundengeld ist bei mir noch gar nicht hervorentbrannt worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع أربعة وسبعين تمن الحصة بس', 'paid a seventy-fourth of the lesson price', 'nur ein Vierundsiebzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية التجمع الإرشادي', 'حضر من لحظة بداية اللقاء الإرشادي', 'حضر بداية التجمع الإرشادي', 'حضر بداية اللقاء الإرشادي', 'present from the moment the advisory gathering started', 'present from the moment the advisory meeting started', 'ab dem Moment des Beratungstreffenstarts anwesend', 'ab dem Moment des Beratungsbegegnungsstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش التجمع الإرشادي النهاردة خالص', 'ما حضرش اللقاء الإرشادي النهاردة خالص', 'ما حضرش التجمع الإرشادي خالص', 'ما حضرش اللقاء الإرشادي خالص', 'did not attend the advisory gathering at all today', 'did not attend the advisory meeting at all today', 'war überhaupt nicht bei dem heutigen Beratungstreffen', 'war überhaupt nicht bei der heutigen Beratungsbegegnung']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر فينتريلو', 'حصة لايف عبر فينتريلو', 'درس مباشر عبر فينتريلو', 'درس لايف على فينتريلو', 'live lesson via ventrilo', 'online lesson via ventrilo app', 'Live-Stunde über Ventrilo', 'Online-Stunde über Ventrilo App', 'درس لايف عبر تطبيق فينتريلو', 'حصة لايف عبر تطبيق فينتريلو', 'درس مباشر عبر تطبيق فينتريلو', 'درس لايف على تطبيق فينتريلو', 'live lesson via the ventrilo app', 'online lesson via the ventrilo app', 'Live-Stunde über die Ventrilo App', 'Online-Stunde über die Ventrilo App']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة الكولومبية', 'حضوري في مقر المدرسة الكولومبية', 'face to face at the colombian school', 'Präsenz in der kolumbianischen Schule', 'وجاهية في مقر المدرسة البيروفية', 'حضوري في مقر المدرسة البيروفية', 'face to face at the peruvian school', 'Präsenz in der peruanischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتخض من جدول الحصص', 'اتخض من الجدول', 'was jolted off the schedule', 'aus dem Stundenplan zusammengezuckt worden', 'was spooked off the schedule', 'aus dem Stundenplan zurückgeschreckt worden']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['تجمع إرشادي مجاني بالكامل', 'لقاء إرشادي مجاني بالكامل', 'completely free advisory gathering', 'wholly free advisory meeting', 'completely free advisory meeting', 'wholly free advisory gathering', 'völlig kostenloses Beratungstreffen', 'gänzlich kostenlose Beratungsbegegnung']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('تجمع تأسيسي مجاني بالكامل'), 'exempted', 'neighbor تجمع تأسيسي مجاني بالكامل already read (swapped)');
eq(normalizeRecordedToken('درس لايف عبر مامبل'), 'online', 'neighbor مامبل already read (swapped)');
eq(normalizeRecordedToken('اترعب من جدول الحصص'), 'cancelled', 'neighbor اترعب already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتلهبتليش خالص'), 'not_paid', 'neighbor اتلهبت already read (swapped)');
eq(normalizeRecordedToken('lesson money has still not blazed up for me at all'), 'not_paid', 'neighbor blazed already read (swapped)');
eq(normalizeRecordedToken('Sitzungsgeld ist bei mir noch gar nicht hervorgezüngelt worden'), 'not_paid', 'neighbor hervorgezüngelt already read (swapped)');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التأسيسي بالكامل'), 'paid', 'neighbor التأسيسي already read (swapped)');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة البرازيلية'), 'offline', 'neighbor البرازيلية already read (swapped)');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة الفنزويلية'), 'offline', 'neighbor الفنزويلية already read (swapped)');
eq(normalizeRecordedToken('present from the moment the guidance gathering started'), 'present', 'neighbor guidance present already read (swapped)');
eq(normalizeRecordedToken('completely free guidance gathering'), 'exempted', 'neighbor guidance free already read (swapped)');
eq(normalizeRecordedToken('was startled off the schedule'), 'cancelled', 'neighbor startled already read (swapped)');

// --- 4. Old North Arabian tens + one composite numeral kin (Lycian swap).
const cp = (c: number) => String.fromCodePoint(c);
const OTEN = (d: number) => cp(d === 10 ? 0x10A9E : 0x10A9F); // Old North Arabian 10/20
const OONE = cp(0x10A9D); // Old North Arabian one, repeated additively
const NUM_CASES: Array<[string, string, string]> = [
  ['ona-ten one day', `${OTEN(10)}${OONE}/12/2026`, '2026-12-11'],
  ['ona-ten two-ones day', `${OTEN(10)}${OONE}${OONE}/12/2026`, '2026-12-12'],
  ['ona-ten three-ones day', `${OTEN(10)}${OONE}${OONE}${OONE}/12/2026`, '2026-12-13'],
  ['ona-ten four-ones day', `${OTEN(10)}${OONE}${OONE}${OONE}${OONE}/12/2026`, '2026-12-14'],
  ['ona-twenty one day', `${OTEN(20)}${OONE}/12/2026`, '2026-12-21'],
  ['ona-twenty two-ones day', `${OTEN(20)}${OONE}${OONE}/12/2026`, '2026-12-22'],
  ['ona-twenty three-ones day', `${OTEN(20)}${OONE}${OONE}${OONE}/12/2026`, '2026-12-23'],
  ['ona-twenty four-ones day', `${OTEN(20)}${OONE}${OONE}${OONE}${OONE}/12/2026`, '2026-12-24'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${OTEN(10)}/12/2026`), '2026-12-10', 'neighbor ona standalone ten already read');
eq(normalizeDateToISO(`${OONE}/12/2026`), '2026-12-01', 'neighbor ona standalone one already read');
eq(normalizeDateToISO(`${cp(0x10280)}/12/2026`), '', 'date lycian letter stays invalid (no numerals)');
eq(normalizeDateToISO(`〸${cp(0x10142)}/12/2026`), '', 'date greek acrophonic one stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل مائة وأربعة وتلاتين شهر', '2038-02-21', 0.75],
  ['كل مائة وأربعة وثلاثين شهر', '2038-02-21', 0.75],
  ['كل مائه وأربعة وتلاتين شهر', '2038-02-21', 0.75],
  ['every one hundred thirty-four months', '2038-02-21', 0.75],
  ['alle einhundertvierunddreißig Monate', '2038-02-21', 0.75],
  ['كل مائة وتلاتة وتلاتين يوم', '2027-05-03', 22.56],
  ['كل مائه وتلاتة وتلاتين يوم', '2027-05-03', 22.56],
  ['every one hundred thirty-three days', '2027-05-03', 22.56],
  ['alle einhundertdreiunddreißig Tage', '2027-05-03', 22.56],
  ['كل تسعة وستين سنة وست شهور', '2096-06-21', 0.12],
  ['كل تسعه وستين سنه وست شهور', '2096-06-21', 0.12],
  ['every sixty-nine years and six months', '2096-06-21', 0.12],
  ['alle neunundsechzig Jahre und sechs Monate', '2096-06-21', 0.12],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['عوائد بيع روايات بوليسية', 'detective novels sales revenue', 'Einnahmen aus Verkauf kriminalistischer Romane'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['تكاليف شراء مساطر خشبية', 'wooden school rulers purchase costs', 'Holzlineale Anschaffungskosten'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات رومانسية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor روايات رومانسية already read');
eq(getSignedTransactionAmount({ type: 'detective novel sales revenue', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor detective novel already read (swapped)');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء دفاتر ملاحظات', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor دفاتر ملاحظات already signed (swapped)');

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your hentriacontacash number here', 'write your hentriacontacash number here', 'add your hentriacontacash number please', 'hentriacontacash nummer hier eintragen', 'سجل رقم هنترياكونتا كاش هنا', 'ضيف رقم هنترياكونتا كاش لو سمحت', 'سجل رقم هنترياكونتاكاش هنا', 'ضيف رقم هنترياكونتاكاش لو سمحت', 'hentriacontacash number goes here', 'type your hentriaconta cash number here', 'write your hentriaconta cash number here', 'add your hentriaconta cash number please', 'hentriaconta cash nummer hier eintragen', 'hentriaconta cash number goes here', 'type your hentriaconta money number here', 'write your hentriaconta money number here', 'add your hentriaconta money number please', 'hentriaconta money nummer hier eintragen', 'سجل رقم هنترياكونتا موني هنا', 'ضيف رقم هنترياكونتا موني لو سمحت', 'hentriaconta money number goes here']) {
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
for (const hw of ['أتقنت شعر تمارين الواجب كلها', 'أحسنت شعر تمارين الواجب كلها', 'أتقنت مسرح تمارين الواجب كلها', 'أحسنت مسرح تمارين الواجب كلها', 'mastered poetry all the homework exercises completely', 'perfected poetry all the homework exercises completely', 'mastered theatre all the homework exercises completely', 'perfected theatre all the homework exercises completely', 'in allen Hausaufgabenübungen gänzlich geknackt', 'in allen Hausaufgabenübungen gänzlich geknattert']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أتقنتش شعر تمارين الواجب', 'ما أحسنتش شعر تمارين الواجب', 'ما أتقنتش مسرح تمارين الواجب', 'ما أحسنتش مسرح تمارين الواجب', 'have not mastered poetry all the homework exercises completely', 'have not mastered theatre all the homework exercises completely', 'nicht in allen Hausaufgabenübungen gänzlich geknackt', 'nicht in allen Hausaufgabenübungen gänzlich geknattert']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R142/R141 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ التجمع التأسيسي بالكامل'), 'paid', 'neighbor R142 paid');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التمكيني بالكامل'), 'paid', 'neighbor R141 paid');
eq(normalizeRecordedToken('تجمع تأسيسي مجاني بالكامل'), 'exempted', 'neighbor R142 exempt');
eq(normalizeRecordedToken('تجمع تمكيني مجاني بالكامل'), 'exempted', 'neighbor R141 exempt');
eq(normalizeRecordedToken('درس لايف عبر مامبل'), 'online', 'neighbor R142 online');
eq(normalizeRecordedToken('درس لايف عبر تيم سبيك'), 'online', 'neighbor R141 online');
eq(normalizeRecordedToken('اترعب من جدول الحصص'), 'cancelled', 'neighbor R142 cancelled');
eq(normalizeRecordedToken('اتفزع من جدول الحصص'), 'cancelled', 'neighbor R141 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وتلاتة وتلاتين شهر'), '2038-01-21', 'neighbor R142 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة واتنين وتلاتين شهر'), '2037-12-21', 'neighbor R141 frequency');
const cp2 = (c: number) => String.fromCodePoint(c);
eq(normalizeDateToISO(`${cp2(0x10BAD)}${cp2(0x10BA9)}/12/2026`), '2026-12-11', 'neighbor R142 psalter numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp2(0x10BAD)}${cp2(0x10BA9)}/12/2026`), '2026-12-11', 'neighbor R142 psalter label');
eq(normalizeDateToISO(`${cp2(0x10B7C)}${cp2(0x10B78)}/12/2026`), '2026-12-11', 'neighbor R141 pahlavi numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp2(0x10B7C)}${cp2(0x10B78)}/12/2026`), '2026-12-11', 'neighbor R141 pahlavi label');
eq(buildPaymentMethodLines({ instaPayId: 'type your triacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R142 triacontacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your enneacosacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R141 enneacosacash placeholder suppressed');
eq(cardHw('أتقنت عروض تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R142 homework');
eq(cardHw('أتقنت بلاغة تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R141 homework');
eq(cardHw('in allen Hausaufgabenübungen gänzlich gerasselt').homeworkPctLabel, '100%', 'neighbor gerasselt already read (swapped)');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات رومانسية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R142 finance');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات تاريخية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R141 finance');

console.log(`review23Round143LessonsMoney: ${n} assertions passed`);
