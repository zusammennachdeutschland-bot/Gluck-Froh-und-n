/** Review23 round139 LESSONS/MONEY.
 * Fresh beyond R138 (checklist R137+R138 deduped; every
 * group probe-failed before the fix, already-read forms
 * swapped out): قبضت/استلمت مبلغ التجمع/اللقاء
 * التنسيقي بالكامل kin (collected/received the
 * coordinative gathering/meeting amount in full,
 * Koordinationstreffenbeitrag/
 * Koordinationsbegegnungsbeitrag komplett bekommen
 * fresh; التكاملي + التشاركي/التعاوني already read —
 * neighbours swapped), لسه فلوس الحصة ما
 * اتبلجتليش/ما اتبزغتليش خالص kin owing (اتبهرجت/
 * اترصعت + اتوهجت/اتشعشعت already read — neighbours
 * swapped; session/lesson money has still not
 * refulged/flared forth for me at all, Sitzungsgeld/
 * Stundengeld noch gar nicht hervorgedämmert/
 * hervorgegraut worden fresh), دفع سبعين تمن الحصة
 * بس/paid a seventieth of the lesson price/nur ein
 * Siebzigstel des Stundenpreises bezahlt partial,
 * حضر من لحظة بداية التجمع/اللقاء التنسيقي + حضر
 * بداية التجمع التنسيقي/present from the moment the
 * coordinative gathering/meeting started/ab dem
 * Moment des Koordinationstreffenstarts/
 * Koordinationsbegegnungsstarts anwesend present, ما
 * حضرش التجمع/اللقاء التنسيقي النهاردة خالص + ما
 * حضرش التجمع التنسيقي خالص/did not attend the
 * coordinative gathering/meeting at all today/war
 * überhaupt nicht bei dem heutigen
 * Koordinationstreffen/bei der heutigen
 * Koordinationsbegegnung absent, درس لايف عبر هاجو/
 * تطبيق هاجو variants (حصة لايف عبر/درس مباشر عبر/
 * درس لايف على, live/online lesson via hago/hago
 * app, Live-/Online-Stunde über Hago/Hago App)
 * platform (يوبو + بيجو/تانجو already read —
 * neighbours, swapped), وجاهية/حضوري في مقر المدرسة
 * الكوستاريكية/البنمية, face to face at the costa
 * rican/panamanian school, Präsenz in der
 * costaricanischen/panamaischen Schule offline
 * (الغواتيمالية/النيكاراغوية already read —
 * neighbour), اتقشط/اتستبعد من جدول الحصص cancelled
 * (اتقشط/اتستبعد من الجدول/was bumped/knocked off
 * the schedule/aus dem Stundenplan gestoßen worden
 * fresh; اتزحزح/اتزال + gedrängt already read —
 * swapped), تجمع/لقاء تنسيقي مجاني بالكامل,
 * completely/wholly free coordinative gathering/
 * meeting, völlig kostenloses Koordinationstreffen/
 * gänzlich kostenlose Koordinationsbegegnung exempt
 * (تجمع/لقاء تكاملي مجاني بالكامل already read —
 * neighbour), uncovered numeral kin: Sogdian tens
 * (U+10F52/10F53 = 10/20) + one (U+10F51, repeated
 * additively) and Old Sogdian tens (U+10F22/10F23)
 * + ones (U+10F1D repeated, U+10F1F=3, U+10F21=5)
 * composites (date read '', label dropped the tens
 * to 01 / garbled 0111-12-20; standalone Sogdian/
 * Old Sogdian tens/ones already read — neighbour,
 * Phoenician tens+ones already read), Greek
 * acrophonic one, Roman Ⅻ and fraction glyphs stay
 * invalid — Roman/acrophonic non-positional ruled,
 * fraction partial stays partial), كل مائة وتلاتين
 * شهر/مائة وتسعة وعشرين يوم/خمسة وستين سنة وست شهور
 * frequencies advancing monthly (كل مائة وتسعة
 * وعشرين شهر already read — neighbour), finance
 * categories (عوائد بيع روايات الأطفال/children
 * novel sales revenue/Einnahmen aus Verkauf von
 * Kinderromanen income, تكاليف شراء أظرف الورق/paper
 * clips purchase costs/Ausgaben für
 * Büroklammernanschaffung expense) signing 0 (عوائد
 * بيع روايات الشلال/الوادي + تكاليف شراء مظاريف
 * الورق + singular paper clip/Büroklammer already
 * read — swapped), joined heptacosacash/heptacosa-
 * money placeholders reaching parents (spaced
 * heptacosa cash and هيبتاكوسا كاش/هيبتاكوسا موني
 * kin too; hexacosacash kin already read —
 * neighbour), homework أتقنت إصغاء/أحسنت مفردات
 * تمارين الواجب كلها/mastered listening-
 * comprehension/vocabulary all the homework
 * exercises completely/in allen Hausaufgabenübungen
 * gänzlich gewetterleuchtet/geglost + ما أتقنتش
 * إصغاء/ما أحسنتش مفردات تمارين الواجب/have not
 * mastered vocabulary all the homework exercises
 * completely/nicht in allen Hausaufgabenübungen
 * gänzlich gewetterleuchtet (أتقنت إملاء/نطق +
 * geglänzt/geleuchtet already read — swapped).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round139LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ التجمع التنسيقي بالكامل', 'استلمت مبلغ التجمع التنسيقي بالكامل', 'قبضت مبلغ اللقاء التنسيقي بالكامل', 'استلمت مبلغ اللقاء التنسيقي بالكامل', 'collected the coordinative gathering amount in full', 'received the coordinative gathering amount in full', 'collected the coordinative meeting amount in full', 'received the coordinative meeting amount in full', 'Koordinationstreffenbeitrag komplett bekommen', 'Koordinationsbegegnungsbeitrag komplett bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتبلجتليش خالص', 'لسه فلوس الدرس ما اتبلجتليش خالص', 'لسه فلوس الحصة ما اتبزغتليش خالص', 'لسه فلوس الدرس ما اتبزغتليش خالص', 'session money has still not refulged forth for me at all', 'lesson money has still not refulged forth for me at all', 'session money has still not flared forth for me at all', 'lesson money has still not flared forth for me at all', 'Sitzungsgeld ist bei mir noch gar nicht hervorgedämmert worden', 'Stundengeld ist bei mir noch gar nicht hervorgedämmert worden', 'Sitzungsgeld ist bei mir noch gar nicht hervorgegraut worden', 'Stundengeld ist bei mir noch gar nicht hervorgegraut worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع سبعين تمن الحصة بس', 'paid a seventieth of the lesson price', 'nur ein Siebzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية التجمع التنسيقي', 'حضر من لحظة بداية اللقاء التنسيقي', 'حضر بداية التجمع التنسيقي', 'present from the moment the coordinative gathering started', 'present from the moment the coordinative meeting started', 'ab dem Moment des Koordinationstreffenstarts anwesend', 'ab dem Moment des Koordinationsbegegnungsstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش التجمع التنسيقي النهاردة خالص', 'ما حضرش اللقاء التنسيقي النهاردة خالص', 'ما حضرش التجمع التنسيقي خالص', 'did not attend the coordinative gathering at all today', 'did not attend the coordinative meeting at all today', 'war überhaupt nicht bei dem heutigen Koordinationstreffen', 'war überhaupt nicht bei der heutigen Koordinationsbegegnung']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر هاجو', 'حصة لايف عبر هاجو', 'درس مباشر عبر هاجو', 'درس لايف على هاجو', 'live lesson via hago', 'online lesson via hago app', 'Live-Stunde über Hago', 'Online-Stunde über Hago App', 'درس لايف عبر تطبيق هاجو', 'حصة لايف عبر تطبيق هاجو', 'درس مباشر عبر تطبيق هاجو', 'درس لايف على تطبيق هاجو', 'live lesson via the hago app', 'online lesson via the hago app', 'Live-Stunde über die Hago App', 'Online-Stunde über die Hago App']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة الكوستاريكية', 'حضوري في مقر المدرسة الكوستاريكية', 'face to face at the costa rican school', 'Präsenz in der costaricanischen Schule', 'وجاهية في مقر المدرسة البنمية', 'حضوري في مقر المدرسة البنمية', 'face to face at the panamanian school', 'Präsenz in der panamaischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتقشط من جدول الحصص', 'اتقشط من الجدول', 'was bumped off the schedule', 'aus dem Stundenplan gestoßen worden', 'was knocked off the schedule', 'اتستبعد من جدول الحصص', 'اتستبعد من الجدول']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['تجمع تنسيقي مجاني بالكامل', 'لقاء تنسيقي مجاني بالكامل', 'completely free coordinative gathering', 'wholly free coordinative meeting', 'completely free coordinative meeting', 'wholly free coordinative gathering', 'völlig kostenloses Koordinationstreffen', 'gänzlich kostenlose Koordinationsbegegnung']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('تجمع تكاملي مجاني بالكامل'), 'exempted', 'neighbor تجمع تكاملي مجاني بالكامل already read');
eq(normalizeRecordedToken('درس لايف عبر يوبو'), 'online', 'neighbor يوبو already read (swapped)');
eq(normalizeRecordedToken('درس لايف عبر بيجو'), 'online', 'neighbor بيجو already read (swapped)');
eq(normalizeRecordedToken('اتزحزح من جدول الحصص'), 'cancelled', 'neighbor اتزحزح already read (swapped)');
eq(normalizeRecordedToken('aus dem Stundenplan gedrängt worden'), 'cancelled', 'neighbor gedrängt already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتبهرجتليش خالص'), 'not_paid', 'neighbor اتبهرجت already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتوهجتليش خالص'), 'not_paid', 'neighbor اتوهجت already read (swapped)');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التشاركي بالكامل'), 'paid', 'neighbor التشاركي already read (swapped)');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التعاوني بالكامل'), 'paid', 'neighbor التعاوني already read (swapped)');

// --- 4. Sogdian / Old Sogdian tens + ones composite numeral kin.
const cp = (c: number) => String.fromCodePoint(c);
const STEN = (d: number) => cp(d === 10 ? 0x10F52 : 0x10F53); // Sogdian 10/20
const SONE = cp(0x10F51); // Sogdian one, repeated additively
const OTEN = (d: number) => cp(d === 10 ? 0x10F22 : 0x10F23); // Old Sogdian 10/20
const OONE = cp(0x10F1D); // Old Sogdian one, repeated additively
const NUM_CASES: Array<[string, string, string]> = [
  ['sogdian-ten one day', `${STEN(10)}${SONE}/12/2026`, '2026-12-11'],
  ['sogdian-ten two-ones day', `${STEN(10)}${SONE}${SONE}/12/2026`, '2026-12-12'],
  ['sogdian-ten three-ones day', `${STEN(10)}${SONE.repeat(3)}/12/2026`, '2026-12-13'],
  ['sogdian-ten five-ones day', `${STEN(10)}${SONE.repeat(5)}/12/2026`, '2026-12-15'],
  ['sogdian-twenty one day', `${STEN(20)}${SONE}/12/2026`, '2026-12-21'],
  ['sogdian-twenty three-ones day', `${STEN(20)}${SONE.repeat(3)}/12/2026`, '2026-12-23'],
  ['sogdian-twenty five-ones day', `${STEN(20)}${SONE.repeat(5)}/12/2026`, '2026-12-25'],
  ['old-sogdian-ten one day', `${OTEN(10)}${OONE}/12/2026`, '2026-12-11'],
  ['old-sogdian-ten two-ones day', `${OTEN(10)}${OONE}${OONE}/12/2026`, '2026-12-12'],
  ['old-sogdian-ten three day', `${OTEN(10)}${cp(0x10F1F)}/12/2026`, '2026-12-13'],
  ['old-sogdian-ten five day', `${OTEN(10)}${cp(0x10F21)}/12/2026`, '2026-12-15'],
  ['old-sogdian-twenty one day', `${OTEN(20)}${OONE}/12/2026`, '2026-12-21'],
  ['old-sogdian-twenty three-ones day', `${OTEN(20)}${OONE.repeat(3)}/12/2026`, '2026-12-23'],
  ['old-sogdian-twenty five day', `${OTEN(20)}${cp(0x10F21)}/12/2026`, '2026-12-25'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${STEN(10)}/12/2026`), '2026-12-10', 'neighbor sogdian standalone ten already read');
eq(normalizeDateToISO(`${SONE}/12/2026`), '2026-12-01', 'neighbor sogdian standalone one already read');
eq(normalizeDateToISO(`${OTEN(10)}/12/2026`), '2026-12-10', 'neighbor old sogdian standalone ten already read');
eq(normalizeDateToISO(`${OONE}/12/2026`), '2026-12-01', 'neighbor old sogdian standalone one already read');
eq(normalizeDateToISO(`〸${cp(0x10142)}/12/2026`), '', 'date greek acrophonic one stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل مائة وتلاتين شهر', '2037-10-21', 0.77],
  ['كل مائة وثلاثين شهر', '2037-10-21', 0.77],
  ['كل مائه وتلاتين شهر', '2037-10-21', 0.77],
  ['every one hundred thirty months', '2037-10-21', 0.77],
  ['alle einhundertdreißig Monate', '2037-10-21', 0.77],
  ['كل مائة وتسعة وعشرين يوم', '2027-04-29', 23.26],
  ['كل مائه وتسعه وعشرين يوم', '2027-04-29', 23.26],
  ['every one hundred twenty-nine days', '2027-04-29', 23.26],
  ['alle einhundertneunundzwanzig Tage', '2027-04-29', 23.26],
  ['كل خمسة وستين سنة وست شهور', '2092-06-21', 0.13],
  ['كل خمسه وستين سنه وست شهور', '2092-06-21', 0.13],
  ['every sixty-five years and six months', '2092-06-21', 0.13],
  ['alle fünfundsechzig Jahre und sechs Monate', '2092-06-21', 0.13],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['عوائد بيع روايات الأطفال', 'children novel sales revenue', 'Einnahmen aus Verkauf von Kinderromanen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['تكاليف شراء أظرف الورق', 'paper clips purchase costs', 'Ausgaben für Büroklammernanschaffung'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات الشلال', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor روايات الشلال already read');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات الوادي', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor روايات الوادي already read (swapped)');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء مظاريف الورق', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor مظاريف already signed (swapped)');
eq(getSignedTransactionAmount({ type: 'paper clip purchase costs', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor singular paper clip already signed (swapped)');

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your heptacosacash number here', 'write your heptacosacash number here', 'add your heptacosacash number please', 'heptacosacash nummer hier eintragen', 'سجل رقم هيبتاكوسا كاش هنا', 'ضيف رقم هيبتاكوسا كاش لو سمحت', 'سجل رقم هيبتاكوساكاش هنا', 'ضيف رقم هيبتاكوساكاش لو سمحت', 'heptacosacash number goes here', 'type your heptacosa cash number here', 'write your heptacosa cash number here', 'add your heptacosa cash number please', 'heptacosa cash nummer hier eintragen', 'heptacosa cash number goes here', 'type your heptacosa money number here', 'write your heptacosa money number here', 'add your heptacosa money number please', 'heptacosa money nummer hier eintragen', 'سجل رقم هيبتاكوسا موني هنا', 'ضيف رقم هيبتاكوسا موني لو سمحت', 'heptacosa money number goes here']) {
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
for (const hw of ['أتقنت إصغاء تمارين الواجب كلها', 'أحسنت إصغاء تمارين الواجب كلها', 'أتقنت مفردات تمارين الواجب كلها', 'أحسنت مفردات تمارين الواجب كلها', 'mastered listening-comprehension all the homework exercises completely', 'perfected listening-comprehension all the homework exercises completely', 'mastered vocabulary all the homework exercises completely', 'perfected vocabulary all the homework exercises completely', 'in allen Hausaufgabenübungen gänzlich gewetterleuchtet', 'in allen Hausaufgabenübungen gänzlich geglost']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أتقنتش إصغاء تمارين الواجب', 'ما أحسنتش إصغاء تمارين الواجب', 'ما أتقنتش مفردات تمارين الواجب', 'ما أحسنتش مفردات تمارين الواجب', 'have not mastered vocabulary all the homework exercises completely', 'have not mastered listening-comprehension all the homework exercises completely', 'nicht in allen Hausaufgabenübungen gänzlich gewetterleuchtet', 'nicht in allen Hausaufgabenübungen gänzlich geglost']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R138/R137 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ التجمع التكاملي بالكامل'), 'paid', 'neighbor R138 paid');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التواصلي بالكامل'), 'paid', 'neighbor R137 paid');
eq(normalizeRecordedToken('تجمع تكاملي مجاني بالكامل'), 'exempted', 'neighbor R138 exempt');
eq(normalizeRecordedToken('تجمع تواصلي مجاني بالكامل'), 'exempted', 'neighbor R137 exempt');
eq(normalizeRecordedToken('درس لايف عبر يوبو'), 'online', 'neighbor R138 online');
eq(normalizeRecordedToken('درس لايف عبر نيمو'), 'online', 'neighbor R137 online');
eq(normalizeRecordedToken('اتزحزح من جدول الحصص'), 'cancelled', 'neighbor R138 cancelled');
eq(normalizeRecordedToken('اتجمد من جدول الحصص'), 'cancelled', 'neighbor R137 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وتسعة وعشرين شهر'), '2037-09-21', 'neighbor R138 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وتمانية وعشرين شهر'), '2037-08-21', 'neighbor R137 frequency');
const cp2 = (c: number) => String.fromCodePoint(c);
eq(normalizeDateToISO(`${cp2(0x10917)}${cp2(0x10916)}/12/2026`), '2026-12-11', 'neighbor R138 phoenician numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp2(0x10917)}${cp2(0x10916)}/12/2026`), '2026-12-11', 'neighbor R138 phoenician label');
eq(normalizeDateToISO(`${cp2(0x108AD)}${cp2(0x108A9)}/12/2026`), '2026-12-13', 'neighbor R137 nabataean numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp2(0x108AD)}${cp2(0x108A9)}/12/2026`), '2026-12-13', 'neighbor R137 nabataean label');
eq(buildPaymentMethodLines({ instaPayId: 'type your hexacosacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R138 hexacosacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your pentacosacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R137 pentacosacash placeholder suppressed');
eq(cardHw('أتقنت إملاء تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R138 homework');
eq(cardHw('أتقنت كلام تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R137 homework');
eq(cardHw('أتقنت نطق تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor نطق already read (swapped)');
eq(cardHw('in allen Hausaufgabenübungen gänzlich geglänzt').homeworkPctLabel, '100%', 'neighbor geglänzt already read (swapped)');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات الشلال', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R138 finance');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات المنارة', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R137 finance');

console.log(`review23Round139LessonsMoney: ${n} assertions passed`);
