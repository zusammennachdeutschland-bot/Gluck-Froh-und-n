/** Review23 round147 LESSONS/MONEY.
 * Fresh beyond R146 (checklist R145+R146 deduped; every
 * group probe-failed before the fix, already-working
 * kin swapped out): قبضت/استلمت مبلغ التجمع/اللقاء
 * التنموي بالكامل kin (التوعوي R146 + التطويري R129
 * already read — neighbours; collected/received the
 * growth gathering/meeting amount in full,
 * Wachstumstreffenbeitrag/Wachstumsbegegnungsbeitrag
 * komplett bekommen — developmental/Entwicklungs kin
 * already read, swapped), لسه فلوس الحصة ما
 * اتسخنتليش/ما اتدفتليش خالص kin owing (اشتعلت/
 * اتحمرت R146 + اتضوت/اتنورت + glowed/sparkled
 * already read — swapped; heated up/warmed up +
 * hervoraufgewärmt/hervoraufgeheizt fresh), دفع
 * تمانية وسبعين تمن الحصة بس/paid a seventy-eighth
 * of the lesson price/nur ein Achtundsiebzigstel des
 * Stundenpreises bezahlt partial, حضر من لحظة بداية
 * التجمع/اللقاء التنموي + حضر بداية التجمع التنموي
 * present (التوعوي already read — neighbour), ما حضرش
 * التجمع/اللقاء التنموي النهاردة خالص absent, حصة لايف
 * عبر تطبيق بلوجينز/بلو جينز variants (live/online
 * lesson via bluejeans app, Live-/Online-Stunde über
 * BlueJeans App — bare درس لايف عبر بلوجينز + bare via
 * bluejeans already read, swapped) platform (جوتو
 * ميتينج already read — neighbour), وجاهية/حضوري في
 * مقر المدرسة المكسيكية/السلفادورية, face to face at
 * the mexican/salvadoran school, Präsenz in der
 * mexikanischen/salvadorianischen Schule offline
 * (الفنزويلية R142 + الغيانية/الباراغوانية/الأوروغوانية
 * already read — neighbours; الغويانية EN/DE already
 * read, swapped), اترفس/اتقلب من جدول الحصص cancelled
 * (اتهز R146 + اتخض/اتفزع/اتنفض + startled/jolted +
 * aufgeschreckt already read, swapped; was flipped/
 * kicked off the schedule, aus dem Stundenplan
 * hochgeschreckt/gescheucht worden fresh), تجمع/لقاء
 * تنموي مجاني بالكامل, completely/wholly free growth
 * gathering/meeting, völlig kostenloses
 * Wachstumstreffen/gänzlich kostenlose
 * Wachstumsbegegnung exempt (توعوي مجاني بالكامل +
 * developmental free already read — neighbours),
 * Palmyrene tens U+1087E = 10 + one U+10879 and
 * Imperial Aramaic tens U+1085B = 10 + one U+10858,
 * both repeated additively, composites (date/label
 * misread the repeated tens/ones; standalone ten/one
 * and ten+one already read — neighbours, Hatran
 * repeated already read), Elymaic letter, Greek
 * acrophonic one, Roman Ⅻ and fraction glyphs stay
 * invalid — fraction partial stays partial), كل مائة
 * وتمانية وتلاتين شهر/مائة وسبعة وتلاتين يوم/تلاتة
 * وسبعين سنة وست شهور frequencies advancing monthly
 * (137 شهر already read — neighbour), finance
 * categories (عوائد بيع روايات غموض/mystery novels
 * sales revenue/Einnahmen aus Verkauf von
 * Mysterienromanen income; تكاليف شراء مناقل معدنية/
 * metal protractors purchase costs/Metallwinkelmesser
 * Anschaffungskosten expense) signing 0 (روايات رعب/
 * مساطر معدنية already read — neighbours), joined
 * pentatriacontacash/pentatriaconta-money placeholders
 * reaching parents (spaced pentatriaconta cash and
 * بينتاترياكونتا كاش/بينتاترياكونتا موني kin too;
 * tetratriacontacash kin already read — neighbour),
 * homework أتقنت مسرحية/أحسنت رواية تمارين الواجب
 * كلها/mastered play/novel all the homework exercises
 * completely/in allen Hausaufgabenübungen gänzlich
 * geflüstert/gesummt + ما أتقنتش مسرحية/ما أحسنتش
 * رواية تمارين الواجب/have not mastered play all the
 * homework exercises completely/nicht in allen
 * Hausaufgabenübungen gänzlich geflüstert (أتقنت
 * قصيدة/حكاية + geraschelt/geklappert already read —
 * neighbours).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round147LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ التجمع التنموي بالكامل', 'استلمت مبلغ التجمع التنموي بالكامل', 'قبضت مبلغ اللقاء التنموي بالكامل', 'استلمت مبلغ اللقاء التنموي بالكامل', 'collected the growth gathering amount in full', 'received the growth gathering amount in full', 'collected the growth meeting amount in full', 'received the growth meeting amount in full', 'Wachstumstreffenbeitrag komplett bekommen', 'Wachstumsbegegnungsbeitrag komplett bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتسخنتليش خالص', 'لسه فلوس الدرس ما اتسخنتليش خالص', 'لسه فلوس الحصة ما اتدفتليش خالص', 'لسه فلوس الدرس ما اتدفتليش خالص', 'session money has still not heated up for me at all', 'lesson money has still not heated up for me at all', 'session money has still not warmed up for me at all', 'lesson money has still not warmed up for me at all', 'Sitzungsgeld ist bei mir noch gar nicht hervoraufgewärmt worden', 'Stundengeld ist bei mir noch gar nicht hervoraufgewärmt worden', 'Sitzungsgeld ist bei mir noch gar nicht hervoraufgeheizt worden', 'Stundengeld ist bei mir noch gar nicht hervoraufgeheizt worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع تمانية وسبعين تمن الحصة بس', 'paid a seventy-eighth of the lesson price', 'nur ein Achtundsiebzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية التجمع التنموي', 'حضر من لحظة بداية اللقاء التنموي', 'حضر بداية التجمع التنموي', 'حضر بداية اللقاء التنموي', 'present from the moment the growth gathering started', 'present from the moment the growth meeting started', 'ab dem Moment des Wachstumsbegegnungsstarts anwesend', 'ab dem Moment des Wachstumstreffenbeginns anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش التجمع التنموي النهاردة خالص', 'ما حضرش اللقاء التنموي النهاردة خالص', 'ما حضرش التجمع التنموي خالص', 'ما حضرش اللقاء التنموي خالص', 'did not attend the growth gathering at all today', 'did not attend the growth meeting at all today', 'war überhaupt nicht bei der heutigen Wachstumsbegegnung', 'war überhaupt nicht bei der heutigen Wachstumsveranstaltung']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['حصة لايف عبر تطبيق بلوجينز', 'درس مباشر عبر تطبيق بلوجينز', 'درس لايف على تطبيق بلوجينز', 'حصة لايف على تطبيق بلوجينز', 'حصة لايف عبر بلو جينز', 'درس مباشر عبر بلو جينز', 'درس لايف على بلو جينز', 'حصة لايف على بلو جينز', 'live lesson via bluejeans app', 'online lesson via bluejeans app', 'live lesson via the bluejeans app', 'online lesson via the bluejeans app', 'Live-Stunde über BlueJeans App', 'Online-Stunde über BlueJeans App', 'Live-Stunde über die BlueJeans App', 'Online-Stunde über die BlueJeans App']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة المكسيكية', 'حضوري في مقر المدرسة المكسيكية', 'face to face at the mexican school', 'Präsenz in der mexikanischen Schule', 'وجاهية في مقر المدرسة السلفادورية', 'حضوري في مقر المدرسة السلفادورية', 'face to face at the salvadoran school', 'Präsenz in der salvadorianischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اترفس من جدول الحصص', 'اتقلب من جدول الحصص', 'was flipped off the schedule', 'aus dem Stundenplan hochgeschreckt worden', 'was kicked off the schedule', 'aus dem Stundenplan gescheucht worden']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['تجمع تنموي مجاني بالكامل', 'لقاء تنموي مجاني بالكامل', 'completely free growth gathering', 'wholly free growth meeting', 'completely free growth meeting', 'wholly free growth gathering', 'völlig kostenloses Wachstumstreffen', 'gänzlich kostenlose Wachstumsbegegnung']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('تجمع توعوي مجاني بالكامل'), 'exempted', 'neighbor تجمع توعوي مجاني بالكامل already read (swapped)');
eq(normalizeRecordedToken('حصة لايف عبر جوتو ميتينج'), 'online', 'neighbor جوتو ميتينج already read (swapped)');
eq(normalizeRecordedToken('درس لايف عبر بلوجينز'), 'online', 'neighbor درس لايف عبر بلوجينز already read (swapped)');
eq(normalizeRecordedToken('live lesson via bluejeans'), 'online', 'neighbor bare bluejeans already read (swapped)');
eq(normalizeRecordedToken('اتهز من جدول الحصص'), 'cancelled', 'neighbor اتهز R146 already read (swapped)');
eq(normalizeRecordedToken('اتخض من جدول الحصص'), 'cancelled', 'neighbor اتخض already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اشتعلتليش خالص'), 'not_paid', 'neighbor اشتعلت R146 already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتحمرتليش خالص'), 'not_paid', 'neighbor اتحمرت R146 already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتضوتليش خالص'), 'not_paid', 'neighbor اتضوت already read (swapped)');
eq(normalizeRecordedToken('session money has still not glowed for me at all'), 'not_paid', 'neighbor glowed already read (swapped)');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التوعوي بالكامل'), 'paid', 'neighbor التوعوي R146 already read (swapped)');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التطويري بالكامل'), 'paid', 'neighbor التطويري R129 already read (swapped)');
eq(normalizeRecordedToken('collected the developmental gathering amount in full'), 'paid', 'neighbor developmental already read (swapped)');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة الفنزويلية'), 'offline', 'neighbor الفنزويلية R142 already read (swapped)');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة الغيانية'), 'offline', 'neighbor الغيانية already read (swapped)');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة الباراغوانية'), 'offline', 'neighbor الباراغوانية R146 already read (swapped)');
eq(normalizeRecordedToken('present from the moment the developmental gathering started'), 'present', 'neighbor developmental present already read (swapped)');
eq(normalizeRecordedToken('completely free developmental gathering'), 'exempted', 'neighbor developmental free already read (swapped)');

// --- 4. Palmyrene / Imperial Aramaic tens + one composite numeral kin.
const cp = (c: number) => String.fromCodePoint(c);
const PTEN = cp(0x1087E); // Palmyrene ten, repeated additively
const PONE = cp(0x10879); // Palmyrene one, repeated additively
const ATEN = cp(0x1085B); // Imperial Aramaic ten, repeated additively
const AONE = cp(0x10858); // Imperial Aramaic one, repeated additively
const NUM_CASES: Array<[string, string, string]> = [
  ['palmyrene-ten two-ones day', `${PTEN}${PONE}${PONE}/12/2026`, '2026-12-12'],
  ['palmyrene-ten three-ones day', `${PTEN}${PONE}${PONE}${PONE}/12/2026`, '2026-12-13'],
  ['palmyrene-two-tens one day', `${PTEN}${PTEN}${PONE}/12/2026`, '2026-12-21'],
  ['palmyrene-two-tens two-ones day', `${PTEN}${PTEN}${PONE}${PONE}/12/2026`, '2026-12-22'],
  ['aramaic-ten two-ones day', `${ATEN}${AONE}${AONE}/12/2026`, '2026-12-12'],
  ['aramaic-ten three-ones day', `${ATEN}${AONE}${AONE}${AONE}/12/2026`, '2026-12-13'],
  ['aramaic-two-tens one day', `${ATEN}${ATEN}${AONE}/12/2026`, '2026-12-21'],
  ['aramaic-three-tens one day', `${ATEN}${ATEN}${ATEN}${AONE}/12/2026`, '2026-12-31'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${PTEN}${PONE}/12/2026`), '2026-12-11', 'neighbor palmyrene ten+one already read (swapped)');
eq(normalizeDateToISO(`${ATEN}${AONE}/12/2026`), '2026-12-11', 'neighbor aramaic ten+one already read (swapped)');
eq(normalizeDateToISO(`${PTEN}/12/2026`), '2026-12-10', 'neighbor palmyrene standalone ten already read');
eq(normalizeDateToISO(`${AONE}/12/2026`), '2026-12-01', 'neighbor aramaic standalone one already read');
eq(normalizeDateToISO(`${cp(0x10FE0)}/12/2026`), '', 'date elymaic letter stays invalid');
eq(normalizeDateToISO(`〸${cp(0x10142)}/12/2026`), '', 'date greek acrophonic one stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل مائة وتمانية وتلاتين شهر', '2038-06-21', 0.72],
  ['كل مائة وتمانية وثلاثين شهر', '2038-06-21', 0.72],
  ['كل مائه وتمانية وتلاتين شهر', '2038-06-21', 0.72],
  ['every one hundred thirty-eight months', '2038-06-21', 0.72],
  ['alle einhundertachtunddreißig Monate', '2038-06-21', 0.72],
  ['كل مائة وسبعة وتلاتين يوم', '2027-05-07', 21.9],
  ['كل مائه وسبعة وتلاتين يوم', '2027-05-07', 21.9],
  ['every one hundred thirty-seven days', '2027-05-07', 21.9],
  ['alle einhundertsiebenunddreißig Tage', '2027-05-07', 21.9],
  ['كل تلاتة وسبعين سنة وست شهور', '2100-06-21', 0.11],
  ['كل تلاتة وسبعين سنه وست شهور', '2100-06-21', 0.11],
  ['every seventy-three years and six months', '2100-06-21', 0.11],
  ['alle dreiundsiebzig Jahre und sechs Monate', '2100-06-21', 0.11],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['عوائد بيع روايات غموض', 'mystery novels sales revenue', 'Einnahmen aus Verkauf von Mysterienromanen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['تكاليف شراء مناقل معدنية', 'metal protractors purchase costs', 'Metallwinkelmesser Anschaffungskosten'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات رعب', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor روايات رعب already read');
eq(getSignedTransactionAmount({ type: 'Einnahmen aus Verkauf von Gruselromanen', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor Gruselromanen already signed (swapped)');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء مساطر معدنية', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor مساطر معدنية already signed (swapped)');

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your pentatriacontacash number here', 'write your pentatriacontacash number here', 'add your pentatriacontacash number please', 'pentatriacontacash nummer hier eintragen', 'سجل رقم بينتاترياكونتا كاش هنا', 'ضيف رقم بينتاترياكونتا كاش لو سمحت', 'سجل رقم بينتاترياكونتاكاش هنا', 'ضيف رقم بينتاترياكونتاكاش لو سمحت', 'pentatriacontacash number goes here', 'type your pentatriaconta cash number here', 'write your pentatriaconta cash number here', 'add your pentatriaconta cash number please', 'pentatriaconta cash nummer hier eintragen', 'pentatriaconta cash number goes here', 'type your pentatriaconta money number here', 'write your pentatriaconta money number here', 'add your pentatriaconta money number please', 'pentatriaconta money nummer hier eintragen', 'سجل رقم بينتاترياكونتا موني هنا', 'ضيف رقم بينتاترياكونتا موني لو سمحت', 'pentatriaconta money number goes here']) {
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
for (const hw of ['أتقنت مسرحية تمارين الواجب كلها', 'أحسنت مسرحية تمارين الواجب كلها', 'أتقنت رواية تمارين الواجب كلها', 'أحسنت رواية تمارين الواجب كلها', 'mastered play all the homework exercises completely', 'perfected play all the homework exercises completely', 'mastered novel all the homework exercises completely', 'perfected novel all the homework exercises completely', 'in allen Hausaufgabenübungen gänzlich geflüstert', 'in allen Hausaufgabenübungen gänzlich gesummt']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أتقنتش مسرحية تمارين الواجب', 'ما أحسنتش مسرحية تمارين الواجب', 'ما أتقنتش رواية تمارين الواجب', 'ما أحسنتش رواية تمارين الواجب', 'have not mastered play all the homework exercises completely', 'have not mastered novel all the homework exercises completely', 'nicht in allen Hausaufgabenübungen gänzlich geflüstert', 'nicht in allen Hausaufgabenübungen gänzlich gesummt']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}


// --- 9. Neighbors: R146/R145 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ التجمع التوعوي بالكامل'), 'paid', 'neighbor R146 paid');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التثقيفي بالكامل'), 'paid', 'neighbor R145 paid');
eq(normalizeRecordedToken('تجمع توعوي مجاني بالكامل'), 'exempted', 'neighbor R146 exempt');
eq(normalizeRecordedToken('تجمع تثقيفي مجاني بالكامل'), 'exempted', 'neighbor R145 exempt');
eq(normalizeRecordedToken('حصة لايف عبر جوتو ميتينج'), 'online', 'neighbor R146 online');
eq(normalizeRecordedToken('درس لايف عبر ويبكس'), 'online', 'neighbor R145 online');
eq(normalizeRecordedToken('اتهز من جدول الحصص'), 'cancelled', 'neighbor R146 cancelled');
eq(normalizeRecordedToken('اتخبط من جدول الحصص'), 'cancelled', 'neighbor R145 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وسبعة وتلاتين شهر'), '2038-05-21', 'neighbor R146 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وستة وتلاتين شهر'), '2038-04-21', 'neighbor R145 frequency');
const cp2 = (c: number) => String.fromCodePoint(c);
eq(normalizeDateToISO(`${cp2(0x108FD)}${cp2(0x108FB)}${cp2(0x108FB)}/12/2026`), '2026-12-12', 'neighbor R146 hatran numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp2(0x108FD)}${cp2(0x108FB)}${cp2(0x108FB)}/12/2026`), '2026-12-12', 'neighbor R146 hatran label');
eq(normalizeDateToISO(`${cp2(0x10CFC)}${cp2(0x10CFA)}${cp2(0x10CFA)}/12/2026`), '2026-12-12', 'neighbor R145 old hungarian numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp2(0x10CFC)}${cp2(0x10CFA)}${cp2(0x10CFA)}/12/2026`), '2026-12-12', 'neighbor R145 old hungarian label');
eq(buildPaymentMethodLines({ instaPayId: 'type your tetratriacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R146 tetratriacontacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your tritriacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R145 tritriacontacash placeholder suppressed');
eq(cardHw('أتقنت قصيدة تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R146 homework');
eq(cardHw('أتقنت مقال تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R145 homework');
eq(cardHw('in allen Hausaufgabenübungen gänzlich geraschelt').homeworkPctLabel, '100%', 'neighbor geraschelt already read (swapped)');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات رعب', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R146 finance');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات خيال علمي', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R145 finance');

console.log(`review23Round147LessonsMoney: ${n} assertions passed`);
