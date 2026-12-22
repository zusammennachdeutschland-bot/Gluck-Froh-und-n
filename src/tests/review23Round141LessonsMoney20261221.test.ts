/** Review23 round141 LESSONS/MONEY.
 * Fresh beyond R140 (checklist R139+R140 deduped; every
 * group probe-failed before the fix, already-working
 * kin swapped out): قبضت/استلمت مبلغ التجمع/اللقاء
 * التمكيني بالكامل kin (التطويري exact + التنظيمي
 * already read — neighbours swapped; collected/received
 * the empowering gathering/meeting amount in full,
 * Ermächtigungstreffenbeitrag/
 * Ermächtigungsbegegnungsbeitrag komplett bekommen),
 * لسه فلوس الحصة ما اتأججتليش/ما اتسعرتليش خالص kin
 * owing (اتشرقت/اتشعت + blazed forth already read —
 * swapped; kindled/flamed forth +
 * hervorgebrannt/hervorgeschwelt fresh), دفع اتنين
 * وسبعين تمن الحصة بس/paid a seventy-second of the
 * lesson price/nur ein Zweiundsiebzigstel des
 * Stundenpreises bezahlt partial, حضر من لحظة بداية
 * التجمع/اللقاء التمكيني + حضر بداية التجمع التمكيني
 * present, ما حضرش التجمع/اللقاء التمكيني النهاردة
 * خالص absent, درس لايف عبر تيم سبيك/تطبيق تيم سبيك
 * variants (live/online lesson via teamspeak/
 * teamspeak app, Live-/Online-Stunde über TeamSpeak/
 * TeamSpeak App) platform (بالتوك already read —
 * neighbour), وجاهية/حضوري في مقر المدرسة الغيانية/
 * السورينامية, face to face at the guyanese/surinamese
 * school, Präsenz in der guyanischen/surinamischen
 * Schule offline (الجامايكية/الباهامية already read —
 * neighbours swapped), اتفزع من جدول الحصص cancelled
 * (اتنفر already read — swapped; was frightened/alarmed
 * off the schedule, aus dem Stundenplan erschreckt/
 * aufgescheucht worden), تجمع/لقاء تمكيني مجاني
 * بالكامل, completely/wholly free empowering gathering/
 * meeting, völlig kostenloses Ermächtigungstreffen/
 * gänzlich kostenlose Ermächtigungsbegegnung exempt
 * (تطويري/تنظيمي مجاني بالكامل already read), uncovered
 * numeral kin: Inscriptional Pahlavi tens
 * (U+10B7C/10B7D = 10/20) + ones (U+10B78-10B7B = 1-4,
 * one repeated additively) composites (date read '',
 * label dropped the tens to 01 / garbled 2011-12-20;
 * standalone Pahlavi tens/ones already read —
 * neighbour, Parthian tens+ones already read), Greek
 * acrophonic one, Roman Ⅻ and fraction glyphs stay
 * invalid — fraction partial stays partial), كل مائة
 * واتنين وتلاتين شهر/مائة وواحد وتلاتين يوم/سبعة
 * وستين سنة وست شهور frequencies advancing monthly
 * (131 شهر already read — neighbour), finance
 * categories (عوائد بيع روايات تاريخية/historical
 * novels sales revenue/Einnahmen aus Verkauf
 * historischer Romane income — historical novel sales
 * revenue + Einnahmen aus Verkauf von historischen
 * Romanen already signed, swapped; تكاليف شراء أشرطة
 * لاصقة/adhesive tapes purchase costs/Ausgaben für
 * Klebebandanschaffung expense) signing 0 (روايات
 * مصورة/خراطيش الحبر already read — swapped), joined
 * enneacosacash/enneacosa-money placeholders reaching
 * parents (spaced enneacosa cash and إنياكوسا كاش/
 * إنياكوسا موني kin too; octacosacash kin already
 * read — neighbour), homework أتقنت بلاغة/أحسنت أدب
 * تمارين الواجب كلها/mastered rhetoric/literature all
 * the homework exercises completely/in allen
 * Hausaufgabenübungen gänzlich geprasselt/geknistert +
 * ما أتقنتش بلاغة/ما أحسنتش أدب تمارين الواجب/have
 * not mastered rhetoric all the homework exercises
 * completely/nicht in allen Hausaufgabenübungen
 * gänzlich geprasselt (أتقنت نحو/صرف + gebrannt/
 * geschwelt already read — swapped).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round141LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ التجمع التمكيني بالكامل', 'استلمت مبلغ التجمع التمكيني بالكامل', 'قبضت مبلغ اللقاء التمكيني بالكامل', 'استلمت مبلغ اللقاء التمكيني بالكامل', 'collected the empowering gathering amount in full', 'received the empowering gathering amount in full', 'collected the empowering meeting amount in full', 'received the empowering meeting amount in full', 'Ermächtigungstreffenbeitrag komplett bekommen', 'Ermächtigungsbegegnungsbeitrag komplett bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتأججتليش خالص', 'لسه فلوس الدرس ما اتأججتليش خالص', 'لسه فلوس الحصة ما اتسعرتليش خالص', 'لسه فلوس الدرس ما اتسعرتليش خالص', 'session money has still not kindled forth for me at all', 'lesson money has still not kindled forth for me at all', 'session money has still not flamed forth for me at all', 'lesson money has still not flamed forth for me at all', 'Sitzungsgeld ist bei mir noch gar nicht hervorgebrannt worden', 'Stundengeld ist bei mir noch gar nicht hervorgebrannt worden', 'Sitzungsgeld ist bei mir noch gar nicht hervorgeschwelt worden', 'Stundengeld ist bei mir noch gar nicht hervorgeschwelt worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع اتنين وسبعين تمن الحصة بس', 'paid a seventy-second of the lesson price', 'nur ein Zweiundsiebzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية التجمع التمكيني', 'حضر من لحظة بداية اللقاء التمكيني', 'حضر بداية التجمع التمكيني', 'حضر بداية اللقاء التمكيني', 'present from the moment the empowering gathering started', 'present from the moment the empowering meeting started', 'ab dem Moment des Ermächtigungstreffenstarts anwesend', 'ab dem Moment des Ermächtigungsbegegnungsstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش التجمع التمكيني النهاردة خالص', 'ما حضرش اللقاء التمكيني النهاردة خالص', 'ما حضرش التجمع التمكيني خالص', 'ما حضرش اللقاء التمكيني خالص', 'did not attend the empowering gathering at all today', 'did not attend the empowering meeting at all today', 'war überhaupt nicht bei dem heutigen Ermächtigungstreffen', 'war überhaupt nicht bei der heutigen Ermächtigungsbegegnung']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر تيم سبيك', 'حصة لايف عبر تيم سبيك', 'درس مباشر عبر تيم سبيك', 'درس لايف على تيم سبيك', 'live lesson via teamspeak', 'online lesson via teamspeak app', 'Live-Stunde über TeamSpeak', 'Online-Stunde über TeamSpeak App', 'درس لايف عبر تطبيق تيم سبيك', 'حصة لايف عبر تطبيق تيم سبيك', 'درس مباشر عبر تطبيق تيم سبيك', 'درس لايف على تطبيق تيم سبيك', 'live lesson via the teamspeak app', 'online lesson via the teamspeak app', 'Live-Stunde über die TeamSpeak App', 'Online-Stunde über die TeamSpeak App']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة الغيانية', 'حضوري في مقر المدرسة الغيانية', 'face to face at the guyanese school', 'Präsenz in der guyanischen Schule', 'وجاهية في مقر المدرسة السورينامية', 'حضوري في مقر المدرسة السورينامية', 'face to face at the surinamese school', 'Präsenz in der surinamischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتفزع من جدول الحصص', 'اتفزع من الجدول', 'was frightened off the schedule', 'aus dem Stundenplan erschreckt worden', 'was alarmed off the schedule', 'aus dem Stundenplan aufgescheucht worden']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['تجمع تمكيني مجاني بالكامل', 'لقاء تمكيني مجاني بالكامل', 'completely free empowering gathering', 'wholly free empowering meeting', 'completely free empowering meeting', 'wholly free empowering gathering', 'völlig kostenloses Ermächtigungstreffen', 'gänzlich kostenlose Ermächtigungsbegegnung']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('تجمع تطويري مجاني بالكامل'), 'exempted', 'neighbor تجمع تطويري مجاني بالكامل already read (swapped)');
eq(normalizeRecordedToken('درس لايف عبر بالتوك'), 'online', 'neighbor بالتوك already read (swapped)');
eq(normalizeRecordedToken('اتنفر من جدول الحصص'), 'cancelled', 'neighbor اتنفر already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتشرقتليش خالص'), 'not_paid', 'neighbor اتشرقت already read (swapped)');
eq(normalizeRecordedToken('lesson money has still not blazed forth for me at all'), 'not_paid', 'neighbor blazed already read (swapped)');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التطويري بالكامل'), 'paid', 'neighbor التطويري already read (swapped)');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة الجامايكية'), 'offline', 'neighbor الجامايكية already read (swapped)');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة الباهامية'), 'offline', 'neighbor الباهامية already read (swapped)');

// --- 4. Inscriptional Pahlavi tens + ones composite numeral kin.
const cp = (c: number) => String.fromCodePoint(c);
const PTEN = (d: number) => cp(d === 10 ? 0x10B7C : 0x10B7D); // Pahlavi 10/20
const PONE = cp(0x10B78); // Pahlavi one, repeated additively
const NUM_CASES: Array<[string, string, string]> = [
  ['pahlavi-ten one day', `${PTEN(10)}${PONE}/12/2026`, '2026-12-11'],
  ['pahlavi-ten two-ones day', `${PTEN(10)}${PONE}${PONE}/12/2026`, '2026-12-12'],
  ['pahlavi-ten three day', `${PTEN(10)}${cp(0x10B7A)}/12/2026`, '2026-12-13'],
  ['pahlavi-ten four day', `${PTEN(10)}${cp(0x10B7B)}/12/2026`, '2026-12-14'],
  ['pahlavi-twenty one day', `${PTEN(20)}${PONE}/12/2026`, '2026-12-21'],
  ['pahlavi-twenty two-ones day', `${PTEN(20)}${PONE}${PONE}/12/2026`, '2026-12-22'],
  ['pahlavi-twenty three day', `${PTEN(20)}${cp(0x10B7A)}/12/2026`, '2026-12-23'],
  ['pahlavi-twenty four day', `${PTEN(20)}${cp(0x10B7B)}/12/2026`, '2026-12-24'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${PTEN(10)}/12/2026`), '2026-12-10', 'neighbor pahlavi standalone ten already read');
eq(normalizeDateToISO(`${PONE}/12/2026`), '2026-12-01', 'neighbor pahlavi standalone one already read');
eq(normalizeDateToISO(`〸${cp(0x10142)}/12/2026`), '', 'date greek acrophonic one stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل مائة واتنين وتلاتين شهر', '2037-12-21', 0.76],
  ['كل مائة واثنين وثلاثين شهر', '2037-12-21', 0.76],
  ['كل مائه واتنين وتلاتين شهر', '2037-12-21', 0.76],
  ['every one hundred thirty-two months', '2037-12-21', 0.76],
  ['alle einhundertzweiunddreißig Monate', '2037-12-21', 0.76],
  ['كل مائة وواحد وتلاتين يوم', '2027-05-01', 22.9],
  ['كل مائه وواحد وتلاتين يوم', '2027-05-01', 22.9],
  ['every one hundred thirty-one days', '2027-05-01', 22.9],
  ['alle einhunderteinunddreißig Tage', '2027-05-01', 22.9],
  ['كل سبعة وستين سنة وست شهور', '2094-06-21', 0.12],
  ['كل سبعه وستين سنه وست شهور', '2094-06-21', 0.12],
  ['every sixty-seven years and six months', '2094-06-21', 0.12],
  ['alle siebenundsechzig Jahre und sechs Monate', '2094-06-21', 0.12],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['عوائد بيع روايات تاريخية', 'historical novels sales revenue', 'Einnahmen aus Verkauf historischer Romane'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['تكاليف شراء أشرطة لاصقة', 'adhesive tapes purchase costs', 'Ausgaben für Klebebandanschaffung'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات مصورة', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor روايات مصورة already read');
eq(getSignedTransactionAmount({ type: 'historical novel sales revenue', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor historical novel already read (swapped)');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء خراطيش الحبر', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor خراطيش already signed (swapped)');

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your enneacosacash number here', 'write your enneacosacash number here', 'add your enneacosacash number please', 'enneacosacash nummer hier eintragen', 'سجل رقم إنياكوسا كاش هنا', 'ضيف رقم إنياكوسا كاش لو سمحت', 'سجل رقم إنياكوساكاش هنا', 'ضيف رقم إنياكوساكاش لو سمحت', 'enneacosacash number goes here', 'type your enneacosa cash number here', 'write your enneacosa cash number here', 'add your enneacosa cash number please', 'enneacosa cash nummer hier eintragen', 'enneacosa cash number goes here', 'type your enneacosa money number here', 'write your enneacosa money number here', 'add your enneacosa money number please', 'enneacosa money nummer hier eintragen', 'سجل رقم إنياكوسا موني هنا', 'ضيف رقم إنياكوسا موني لو سمحت', 'enneacosa money number goes here']) {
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
for (const hw of ['أتقنت بلاغة تمارين الواجب كلها', 'أحسنت بلاغة تمارين الواجب كلها', 'أتقنت أدب تمارين الواجب كلها', 'أحسنت أدب تمارين الواجب كلها', 'mastered rhetoric all the homework exercises completely', 'perfected rhetoric all the homework exercises completely', 'mastered literature all the homework exercises completely', 'perfected literature all the homework exercises completely', 'in allen Hausaufgabenübungen gänzlich geprasselt', 'in allen Hausaufgabenübungen gänzlich geknistert']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أتقنتش بلاغة تمارين الواجب', 'ما أحسنتش بلاغة تمارين الواجب', 'ما أتقنتش أدب تمارين الواجب', 'ما أحسنتش أدب تمارين الواجب', 'have not mastered rhetoric all the homework exercises completely', 'have not mastered literature all the homework exercises completely', 'nicht in allen Hausaufgabenübungen gänzlich geprasselt', 'nicht in allen Hausaufgabenübungen gänzlich geknistert']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R140/R139 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ التجمع التنظيمي بالكامل'), 'paid', 'neighbor R140 paid');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التنسيقي بالكامل'), 'paid', 'neighbor R139 paid');
eq(normalizeRecordedToken('تجمع تنظيمي مجاني بالكامل'), 'exempted', 'neighbor R140 exempt');
eq(normalizeRecordedToken('تجمع تنسيقي مجاني بالكامل'), 'exempted', 'neighbor R139 exempt');
eq(normalizeRecordedToken('درس لايف عبر بالتوك'), 'online', 'neighbor R140 online');
eq(normalizeRecordedToken('درس لايف عبر هاجو'), 'online', 'neighbor R139 online');
eq(normalizeRecordedToken('اتنفر من جدول الحصص'), 'cancelled', 'neighbor R140 cancelled');
eq(normalizeRecordedToken('اتقشط من جدول الحصص'), 'cancelled', 'neighbor R139 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وواحد وتلاتين شهر'), '2037-11-21', 'neighbor R140 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وتلاتين شهر'), '2037-10-21', 'neighbor R139 frequency');
const cp2 = (c: number) => String.fromCodePoint(c);
eq(normalizeDateToISO(`${cp2(0x10B5C)}${cp2(0x10B58)}/12/2026`), '2026-12-11', 'neighbor R140 parthian numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp2(0x10B5C)}${cp2(0x10B58)}/12/2026`), '2026-12-11', 'neighbor R140 parthian label');
eq(normalizeDateToISO(`${cp2(0x10F52)}${cp2(0x10F51)}/12/2026`), '2026-12-11', 'neighbor R139 sogdian numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp2(0x10F52)}${cp2(0x10F51)}/12/2026`), '2026-12-11', 'neighbor R139 sogdian label');
eq(buildPaymentMethodLines({ instaPayId: 'type your octacosacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R140 octacosacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your heptacosacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R139 heptacosacash placeholder suppressed');
eq(cardHw('أتقنت نحو تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R140 homework');
eq(cardHw('أتقنت إصغاء تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R139 homework');
eq(cardHw('in allen Hausaufgabenübungen gänzlich gebrannt').homeworkPctLabel, '100%', 'neighbor gebrannt already read (swapped)');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات مصورة', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R140 finance');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات الأطفال', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R139 finance');

console.log(`review23Round141LessonsMoney: ${n} assertions passed`);
