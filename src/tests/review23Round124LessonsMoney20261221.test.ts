/** Review23 round124 LESSONS/MONEY.
 * Fresh beyond R123 (checklist R122+R123 deduped; every
 * group probe-failed before the fix, already-read forms
 * swapped out): قبضت مبلغ الملتقى/المنتدى الإرشادي
 * كاملا kin variants re-billed (قبضت/استلمت مبلغ
 * الملتقى/المنتدى الإرشادي كاملا, collected/received
 * the guidance gathering/forum amount fully/completely,
 * Orientierungstreffenbeitrag/Orientierungsforumbeitrag
 * vollständig bekommen fresh), لسه فلوس الحصة ما
 * اتنورليش/ما اتضويليش خالص kin owing (لسه فلوس
 * الحصة/الدرس ما اتنورليش/ما اتضويليش خالص, session+
 * lesson money has still not glistened/glimmered for me
 * at all, Sitzungsgeld ist bei mir noch gar nicht
 * aufgeflackert/Stundengeld noch gar nicht aufgeblinkt
 * worden fresh; sparkled/aufgeglitzert already read —
 * swapped), دفع خمسة وخمسين تمن الحصة بس/paid a
 * fifty-fifth of the lesson price/nur ein
 * Fünfundfünfzigstel des Stundenpreises bezahlt
 * partial, حضر من لحظة بداية الملتقى/المنتدى الإرشادي
 * + حضر بداية الملتقى الإرشادي/present from the moment
 * the guidance gathering/forum started/ab dem Moment
 * des Orientierungstreffenstarts/Orientierungsforumstarts
 * anwesend present, ما حضرش الملتقى/المنتدى الإرشادي
 * النهاردة خالص/did not attend the guidance gathering/
 * forum at all today/war überhaupt nicht bei dem
 * heutigen Orientierungstreffen/Orientierungsforum
 * absent, درس لايف عبر رامبل variants (حصة لايف عبر/
 * درس مباشر عبر/درس لايف على رامبل, live/online lesson
 * via rumble/rumble app, Live-/Online-Stunde über
 * Rumble/Rumble App) platform (لوم/loom already read —
 * neighbour), وجاهية/حضوري في مقر المدرسة
 * التايلاندية/السنغافورية, face to face at the thai/
 * singaporean school, Präsenz in der thailändischen/
 * singapurischen Schule offline, اتحدف/اترمى من جدول
 * الحصص cancelled (اتحدف/اتحدفت/اترمى/اترمت من
 * الجدول/was tossed/thrown off the schedule/aus dem
 * Stundenplan weggefeuert/wegkatapultiert worden fresh;
 * weggeworfen/weggeschleudert already read — swapped),
 * ملتقى إرشادي مجاني تماما/منتدى إرشادي مجاني تماما,
 * completely/wholly free guidance gathering/forum,
 * völlig kostenloses Orientierungstreffen/gänzlich
 * kostenloses Orientierungsforum exempt, uncovered
 * numeral kin next after Bhaiksuki: Meroitic Cursive
 * tens (U+109C9-109CB = 10/20/30) + Meroitic ones
 * (U+109C0-109C8 = 1-9) composites (date read '',
 * label dropped the tens to 01/02/06, month read '';
 * standalone tens/ones already read), thirty+six
 * out-of-range, Greek acrophonic one, Roman Ⅻ and
 * fraction glyphs stay invalid — Roman/acrophonic
 * non-positional ruled, fraction partial stays
 * partial), كل مائة وخمسة عشر شهر/مائة وأربعة عشر يوم/
 * خمسين سنة وست شهور frequencies advancing monthly
 * (كل مائة وأربعة عشر شهر already read — neighbour),
 * finance categories (عوائد بيع الروايات المغامراتية/
 * adventure novel sales revenue/Einnahmen aus Verkauf
 * von Abenteuerromanen income, تكاليف شراء السوست/
 * zipper purchase costs/Ausgaben für
 * Reißverschlussanschaffung expense) signing 0 (عوائد
 * بيع الروايات التاريخية already read, تكاليف شراء
 * الأقمشة already signed — swapped), joined
 * dodecacash/dodeca-money placeholders reaching
 * parents (spaced dodeca cash and دوديكا كاش/دوديكا
 * موني kin too; hendecacash kin already read —
 * neighbour), homework أتقنت حل/أحسنت حل تمارين الواجب
 * كلها/mastered/perfected solving all the homework
 * exercises completely/in allen Hausaufgabenübungen
 * gänzlich triumphiert/excelliert + ما أتقنتش حل/ما
 * أحسنتش حل تمارين الواجب/have not mastered solving
 * all the homework exercises completely/nicht in allen
 * Hausaufgabenübungen gänzlich triumphiert (أتقنت في/
 * mastered in/brilliert also read — أتقنت حل taken as
 * the fresh form).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round124LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ الملتقى الإرشادي كاملا', 'استلمت مبلغ الملتقى الإرشادي كاملا', 'قبضت مبلغ المنتدى الإرشادي كاملا', 'استلمت مبلغ المنتدى الإرشادي كاملا', 'collected the guidance gathering amount fully', 'received the guidance gathering amount completely', 'collected the guidance forum amount fully', 'received the guidance forum amount completely', 'Orientierungstreffenbeitrag vollständig bekommen', 'Orientierungsforumbeitrag vollständig bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتنورليش خالص', 'لسه فلوس الدرس ما اتنورليش خالص', 'لسه فلوس الحصة ما اتضويليش خالص', 'لسه فلوس الدرس ما اتضويليش خالص', 'session money has still not glistened for me at all', 'lesson money has still not glimmered for me at all', 'Sitzungsgeld ist bei mir noch gar nicht aufgeflackert worden', 'Stundengeld ist bei mir noch gar nicht aufgeblinkt worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع خمسة وخمسين تمن الحصة بس', 'paid a fifty-fifth of the lesson price', 'nur ein Fünfundfünfzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية الملتقى الإرشادي', 'حضر من لحظة بداية المنتدى الإرشادي', 'حضر بداية الملتقى الإرشادي', 'present from the moment the guidance gathering started', 'present from the moment the guidance forum started', 'ab dem Moment des Orientierungstreffenstarts anwesend', 'ab dem Moment des Orientierungsforumstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش الملتقى الإرشادي النهاردة خالص', 'ما حضرش المنتدى الإرشادي النهاردة خالص', 'did not attend the guidance gathering at all today', 'did not attend the guidance forum at all today', 'war überhaupt nicht bei dem heutigen Orientierungstreffen', 'war überhaupt nicht bei dem heutigen Orientierungsforum']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر رامبل', 'حصة لايف عبر رامبل', 'درس مباشر عبر رامبل', 'درس لايف على رامبل', 'live lesson via rumble', 'online lesson via rumble app', 'Live-Stunde über Rumble', 'Online-Stunde über Rumble App']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة التايلاندية', 'حضوري في مقر المدرسة التايلاندية', 'face to face at the thai school', 'Präsenz in der thailändischen Schule', 'وجاهية في مقر المدرسة السنغافورية', 'حضوري في مقر المدرسة السنغافورية', 'face to face at the singaporean school', 'Präsenz in der singapurischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتحدف من جدول الحصص', 'اتحدف من الجدول', 'was tossed off the schedule', 'aus dem Stundenplan weggefeuert worden', 'اترمى من جدول الحصص', 'اترمى من الجدول', 'was thrown off the schedule', 'aus dem Stundenplan wegkatapultiert worden', 'اتحدفت من جدول الحصص', 'اترمت من جدول الحصص']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['ملتقى إرشادي مجاني تماما', 'منتدى إرشادي مجاني تماما', 'completely free guidance gathering', 'wholly free guidance forum', 'völlig kostenloses Orientierungstreffen', 'gänzlich kostenloses Orientierungsforum']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('جلسة إرشادية مجانية تماما'), 'exempted', 'neighbor جلسة إرشادية مجانية already read');
eq(normalizeRecordedToken('درس لايف عبر لوم'), 'online', 'neighbor لوم already read (swapped)');
eq(normalizeRecordedToken('اتشقلب من جدول الحصص'), 'cancelled', 'neighbor اتشقلب already read (swapped)');

// --- 4. Meroitic Cursive tens + ones composite numeral kin.
const cp = (c: number) => String.fromCodePoint(c);
const NUM_CASES: Array<[string, string, string]> = [
  ['meroitic-ten meroitic-one day', `${cp(0x109C9)}${cp(0x109C0)}/12/2026`, '2026-12-11'],
  ['meroitic-ten meroitic-two day', `${cp(0x109C9)}${cp(0x109C1)}/12/2026`, '2026-12-12'],
  ['meroitic-ten meroitic-three day', `${cp(0x109C9)}${cp(0x109C2)}/12/2026`, '2026-12-13'],
  ['meroitic-ten meroitic-four day', `${cp(0x109C9)}${cp(0x109C3)}/12/2026`, '2026-12-14'],
  ['meroitic-ten meroitic-five day', `${cp(0x109C9)}${cp(0x109C4)}/12/2026`, '2026-12-15'],
  ['meroitic-ten meroitic-six day', `${cp(0x109C9)}${cp(0x109C5)}/12/2026`, '2026-12-16'],
  ['meroitic-twenty meroitic-one day', `${cp(0x109CA)}${cp(0x109C0)}/12/2026`, '2026-12-21'],
  ['meroitic-thirty meroitic-one day', `${cp(0x109CB)}${cp(0x109C0)}/12/2026`, '2026-12-31'],
  ['meroitic-ten meroitic-two month', `21/${cp(0x109C9)}${cp(0x109C1)}/2026`, '2026-12-21'],
  ['meroitic-ten meroitic-one month', `21/${cp(0x109C9)}${cp(0x109C0)}/2026`, '2026-11-21'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${cp(0x109CB)}${cp(0x109C5)}/12/2026`), '', 'date meroitic-thirty meroitic-six stays invalid');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x109CB)}${cp(0x109C5)}/12/2026`), '', 'label meroitic-thirty meroitic-six stays invalid');
eq(normalizeDateToISO(`〸${cp(0x10142)}/12/2026`), '', 'date greek acrophonic one stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل مائة وخمسة عشر شهر', '2036-07-21', 0.87],
  ['every one hundred fifteen months', '2036-07-21', 0.87],
  ['alle einhundertfünfzehn Monate', '2036-07-21', 0.87],
  ['كل مائة وأربعة عشر يوم', '2027-04-14', 26.32],
  ['every one hundred fourteen days', '2027-04-14', 26.32],
  ['alle einhundertvierzehn Tage', '2027-04-14', 26.32],
  ['كل خمسين سنة وست شهور', '2077-06-21', 0.17],
  ['every fifty years and six months', '2077-06-21', 0.17],
  ['alle fünfzig Jahre und sechs Monate', '2077-06-21', 0.17],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['عوائد بيع الروايات المغامراتية', 'adventure novel sales revenue', 'Einnahmen aus Verkauf von Abenteuerromanen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['تكاليف شراء السوست', 'zipper purchase costs', 'Ausgaben für Reißverschlussanschaffung'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);
eq(getSignedTransactionAmount({ type: 'عوائد بيع الروايات الكوميدية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor روايات كوميدية already read');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء الأقمشة', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor أقمشة already signed (swapped)');

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your dodecacash number here', 'write your dodecacash number here', 'add your dodecacash number please', 'dodecacash nummer hier eintragen', 'سجل رقم دوديكا كاش هنا', 'ضيف رقم دوديكا كاش لو سمحت', 'سجل رقم دوديكاكاش هنا', 'ضيف رقم دوديكاكاش لو سمحت', 'dodecacash number goes here', 'type your dodeca cash number here', 'write your dodeca cash number here', 'add your dodeca cash number please', 'dodeca cash nummer hier eintragen', 'dodeca cash number goes here', 'type your dodeca money number here', 'write your dodeca money number here', 'add your dodeca money number please', 'dodeca money nummer hier eintragen', 'سجل رقم دوديكا موني هنا', 'ضيف رقم دوديكا موني لو سمحت', 'dodeca money number goes here']) {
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
for (const hw of ['أتقنت حل تمارين الواجب كلها', 'أحسنت حل تمارين الواجب كلها', 'mastered solving all the homework exercises completely', 'perfected solving all the homework exercises completely', 'in allen Hausaufgabenübungen gänzlich triumphiert', 'in allen Hausaufgabenübungen gänzlich excelliert']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أتقنتش حل تمارين الواجب', 'ما أحسنتش حل تمارين الواجب', 'have not mastered solving all the homework exercises completely', 'nicht in allen Hausaufgabenübungen gänzlich triumphiert']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R123/R122 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ الندوة الإرشادية كاملا'), 'paid', 'neighbor R123 paid');
eq(normalizeRecordedToken('قبضت مبلغ التجمع الوعظي كاملا'), 'paid', 'neighbor R122 paid');
eq(normalizeRecordedToken('جلسة إرشادية مجانية تماما'), 'exempted', 'neighbor R123 exempt');
eq(normalizeRecordedToken('تجمع وعظي مجاني تماما'), 'exempted', 'neighbor R122 exempt');
eq(normalizeRecordedToken('درس لايف عبر لوم'), 'online', 'neighbor R123 online');
eq(normalizeRecordedToken('درس لايف عبر واوزا'), 'online', 'neighbor R122 online');
eq(normalizeRecordedToken('اتشقلب من جدول الحصص'), 'cancelled', 'neighbor R123 cancelled');
eq(normalizeRecordedToken('اتزحلق من جدول الحصص'), 'cancelled', 'neighbor R122 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وأربعة عشر شهر'), '2036-06-21', 'neighbor R123 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وثلاثة عشر شهر'), '2036-05-21', 'neighbor R122 frequency');
eq(normalizeDateToISO(`${cp(0x11C63)}${cp(0x11C5A)}/12/2026`), '2026-12-11', 'neighbor R123 bhaiksuki numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x11C63)}${cp(0x11C5A)}/12/2026`), '2026-12-11', 'neighbor R123 bhaiksuki label');
eq(normalizeDateToISO(`${cp(0x118EA)}${cp(0x118E1)}/12/2026`), '2026-12-11', 'neighbor R122 warang numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x118EA)}${cp(0x118E1)}/12/2026`), '2026-12-11', 'neighbor R122 warang label');
eq(buildPaymentMethodLines({ instaPayId: 'type your hendecacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R123 hendecacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your decacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R122 decacash placeholder suppressed');
eq(cardHw('أتقنت في تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R123 homework');
eq(cardHw('تعاليت في تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R122 homework');
eq(getSignedTransactionAmount({ type: 'عوائد بيع الروايات الكوميدية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R123 finance');
eq(getSignedTransactionAmount({ type: 'عوائد بيع الروايات الدرامية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R122 finance');

console.log(`review23Round124LessonsMoney: ${n} assertions passed`);
