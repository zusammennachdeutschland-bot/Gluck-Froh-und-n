/** Review23 round123 LESSONS/MONEY.
 * Fresh beyond R122 (checklist R121+R122 deduped; every
 * group probe-failed before the fix, already-read forms
 * swapped out): قبضت مبلغ الندوة/المحاضرة الإرشادية
 * كاملا kin variants re-billed (قبضت/استلمت مبلغ
 * الندوة/المحاضرة الإرشادية كاملا, collected/received
 * the guidance symposium/lecture amount fully/
 * completely, Orientierungssymposiumbeitrag/
 * orientierender Vorlesungsbeitrag vollständig bekommen
 * fresh), لسه فلوس الحصة ما اتوهجليش/ما اتلمعليش خالص
 * kin owing (لسه فلوس الحصة/الدرس ما اتوهجليش/ما
 * اتلمعليش خالص, session+lesson money has still not
 * gleamed/shimmered for me at all, Sitzungsgeld ist
 * bei mir noch gar nicht aufgeblitzt/Stundengeld noch
 * gar nicht aufgeglimmt worden fresh; aufgefunkelt/
 * glowed already read — swapped), دفع أربعة وخمسين
 * تمن الحصة بس/paid a fifty-fourth of the lesson
 * price/nur ein Vierundfünfzigstel des Stundenpreises
 * bezahlt partial, حضر من لحظة بداية الندوة/المحاضرة
 * الإرشادية + حضر بداية الندوة الإرشادية/present from
 * the moment the guidance symposium/lecture started/ab
 * dem Moment des Orientierungssymposiumstarts/
 * orientierenden Vorlesungsstarts anwesend present,
 * ما حضرش الندوة/المحاضرة الإرشادية النهاردة خالص/did
 * not attend the guidance symposium/lecture at all
 * today/war überhaupt nicht bei dem heutigen
 * Orientierungssymposium/der heutigen orientierenden
 * Vorlesung absent, درس لايف عبر لوم variants (حصة
 * لايف عبر/درس مباشر عبر/درس لايف على لوم, live/online
 * lesson via loom/loom app, Live-/Online-Stunde über
 * Loom/Loom App) platform (واوزا/wowza already read —
 * neighbour), وجاهية/حضوري في مقر المدرسة
 * الإندونيسية/الماليزية, face to face at the
 * indonesian/malaysian school, Präsenz in der
 * indonesischen/malaysischen Schule offline, اتشقلب/
 * اتنطط من جدول الحصص cancelled (اتشقلب/اتشقلبت/
 * اتنطط/اتنططت من الجدول/was somersaulted/bounced off
 * the schedule/aus dem Stundenplan wegpurzelt/
 * weggehüpft worden fresh; اتشال already read —
 * swapped), جلسة إرشادية مجانية تماما/محاضرة إرشادية
 * مجانية تماما, completely/wholly free guidance
 * session/lecture, völlig kostenlose
 * Orientierungssitzung/gänzlich kostenlose
 * orientierende Vorlesung exempt, uncovered numeral
 * kin: Bhaiksuki tens (U+11C63-11C65 = 10/20/30) +
 * Bhaiksuki ones (U+11C5A-11C62 = 1-9) composites
 * (date+label dropped the tens to 01/02/06, month read
 * ''; standalone tens/ones already read), thirty+six
 * out-of-range, Greek acrophonic one, Roman Ⅻ and
 * fraction glyphs stay invalid — Roman/acrophonic
 * non-positional ruled, fraction partial stays
 * partial), كل مائة وأربعة عشر شهر/مائة وثلاثة عشر
 * يوم/تسعة وأربعين سنة وست شهور frequencies advancing
 * monthly (كل مائة وثلاثة عشر شهر already read —
 * neighbour), finance categories (عوائد بيع الروايات
 * الكوميدية/comedy novel sales revenue/Einnahmen aus
 * Verkauf von Komödienromanen income, تكاليف شراء
 * الأقمشة/fabric purchase costs/Ausgaben für
 * Stoffanschaffung expense) signing 0 (عوائد بيع
 * الروايات الدرامية already read, تكاليف شراء
 * الشرائط already signed — swapped), joined
 * hendecacash/hendeca-money placeholders reaching
 * parents (spaced hendeca cash and هينديكا كاش/هينديكا
 * موني kin too; decacash kin already read —
 * neighbour), homework أتقنت في/أحسنت في تمارين
 * الواجب كلها/mastered/perfected in all the homework
 * exercises completely/in allen Hausaufgabenübungen
 * gänzlich gemeistert/perfektioniert + ما أتقنتش في/ما
 * أحسنتش في تمارين الواجب/have not mastered in all
 * the homework exercises completely/nicht in allen
 * Hausaufgabenübungen gänzlich gemeistert (برعت في/
 * excelled/brilliert also read — أتقنت/أحسنت taken as
 * the fresh pair).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round123LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ الندوة الإرشادية كاملا', 'استلمت مبلغ الندوة الإرشادية كاملا', 'قبضت مبلغ المحاضرة الإرشادية كاملا', 'استلمت مبلغ المحاضرة الإرشادية كاملا', 'collected the guidance symposium amount fully', 'received the guidance symposium amount completely', 'collected the guidance lecture amount fully', 'received the guidance lecture amount completely', 'Orientierungssymposiumbeitrag vollständig bekommen', 'orientierender Vorlesungsbeitrag vollständig bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتوهجليش خالص', 'لسه فلوس الدرس ما اتوهجليش خالص', 'لسه فلوس الحصة ما اتلمعليش خالص', 'لسه فلوس الدرس ما اتلمعليش خالص', 'session money has still not gleamed for me at all', 'lesson money has still not shimmered for me at all', 'Sitzungsgeld ist bei mir noch gar nicht aufgeblitzt worden', 'Stundengeld ist bei mir noch gar nicht aufgeglimmt worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع أربعة وخمسين تمن الحصة بس', 'paid a fifty-fourth of the lesson price', 'nur ein Vierundfünfzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية الندوة الإرشادية', 'حضر من لحظة بداية المحاضرة الإرشادية', 'حضر بداية الندوة الإرشادية', 'present from the moment the guidance symposium started', 'present from the moment the guidance lecture started', 'ab dem Moment des Orientierungssymposiumstarts anwesend', 'ab dem Moment des orientierenden Vorlesungsstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش الندوة الإرشادية النهاردة خالص', 'ما حضرش المحاضرة الإرشادية النهاردة خالص', 'did not attend the guidance symposium at all today', 'did not attend the guidance lecture at all today', 'war überhaupt nicht bei dem heutigen Orientierungssymposium', 'war überhaupt nicht bei der heutigen orientierenden Vorlesung']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر لوم', 'حصة لايف عبر لوم', 'درس مباشر عبر لوم', 'درس لايف على لوم', 'live lesson via loom', 'online lesson via loom app', 'Live-Stunde über Loom', 'Online-Stunde über Loom App']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة الإندونيسية', 'حضوري في مقر المدرسة الإندونيسية', 'face to face at the indonesian school', 'Präsenz in der indonesischen Schule', 'وجاهية في مقر المدرسة الماليزية', 'حضوري في مقر المدرسة الماليزية', 'face to face at the malaysian school', 'Präsenz in der malaysischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتشقلب من جدول الحصص', 'اتشقلب من الجدول', 'was somersaulted off the schedule', 'aus dem Stundenplan wegpurzelt worden', 'اتنطط من جدول الحصص', 'اتنطط من الجدول', 'was bounced off the schedule', 'aus dem Stundenplan weggehüpft worden', 'اتشقلبت من جدول الحصص', 'اتنططت من جدول الحصص']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['جلسة إرشادية مجانية تماما', 'محاضرة إرشادية مجانية تماما', 'completely free guidance session', 'wholly free guidance lecture', 'völlig kostenlose Orientierungssitzung', 'gänzlich kostenlose orientierende Vorlesung']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('تجمع وعظي مجاني تماما'), 'exempted', 'neighbor تجمع وعظي مجاني already read');
eq(normalizeRecordedToken('درس لايف عبر واوزا'), 'online', 'neighbor واوزا already read (swapped)');
eq(normalizeRecordedToken('اتشال من جدول الحصص'), 'cancelled', 'neighbor اتشال already read (swapped)');

// --- 4. Bhaiksuki tens + ones composite numeral kin.
const cp = (c: number) => String.fromCodePoint(c);
const NUM_CASES: Array<[string, string, string]> = [
  ['bhaiksuki-ten bhaiksuki-one day', `${cp(0x11C63)}${cp(0x11C5A)}/12/2026`, '2026-12-11'],
  ['bhaiksuki-ten bhaiksuki-two day', `${cp(0x11C63)}${cp(0x11C5B)}/12/2026`, '2026-12-12'],
  ['bhaiksuki-ten bhaiksuki-three day', `${cp(0x11C63)}${cp(0x11C5C)}/12/2026`, '2026-12-13'],
  ['bhaiksuki-ten bhaiksuki-four day', `${cp(0x11C63)}${cp(0x11C5D)}/12/2026`, '2026-12-14'],
  ['bhaiksuki-ten bhaiksuki-five day', `${cp(0x11C63)}${cp(0x11C5E)}/12/2026`, '2026-12-15'],
  ['bhaiksuki-ten bhaiksuki-six day', `${cp(0x11C63)}${cp(0x11C5F)}/12/2026`, '2026-12-16'],
  ['bhaiksuki-twenty bhaiksuki-one day', `${cp(0x11C64)}${cp(0x11C5A)}/12/2026`, '2026-12-21'],
  ['bhaiksuki-thirty bhaiksuki-one day', `${cp(0x11C65)}${cp(0x11C5A)}/12/2026`, '2026-12-31'],
  ['bhaiksuki-ten bhaiksuki-two month', `21/${cp(0x11C63)}${cp(0x11C5B)}/2026`, '2026-12-21'],
  ['bhaiksuki-ten bhaiksuki-one month', `21/${cp(0x11C63)}${cp(0x11C5A)}/2026`, '2026-11-21'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${cp(0x11C65)}${cp(0x11C5F)}/12/2026`), '', 'date bhaiksuki-thirty bhaiksuki-six stays invalid');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x11C65)}${cp(0x11C5F)}/12/2026`), '', 'label bhaiksuki-thirty bhaiksuki-six stays invalid');
eq(normalizeDateToISO(`〸${cp(0x10142)}/12/2026`), '', 'date greek acrophonic one stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل مائة وأربعة عشر شهر', '2036-06-21', 0.88],
  ['every one hundred fourteen months', '2036-06-21', 0.88],
  ['alle einhundertvierzehn Monate', '2036-06-21', 0.88],
  ['كل مائة وثلاثة عشر يوم', '2027-04-13', 26.55],
  ['every one hundred thirteen days', '2027-04-13', 26.55],
  ['alle einhundertdreizehn Tage', '2027-04-13', 26.55],
  ['كل تسعة وأربعين سنة وست شهور', '2076-06-21', 0.17],
  ['every forty-nine years and six months', '2076-06-21', 0.17],
  ['alle neunundvierzig Jahre und sechs Monate', '2076-06-21', 0.17],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['عوائد بيع الروايات الكوميدية', 'comedy novel sales revenue', 'Einnahmen aus Verkauf von Komödienromanen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['تكاليف شراء الأقمشة', 'fabric purchase costs', 'Ausgaben für Stoffanschaffung'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);
eq(getSignedTransactionAmount({ type: 'عوائد بيع الروايات الدرامية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor روايات درامية already read');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء الشرائط', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor شرائط already signed (swapped)');

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your hendecacash number here', 'write your hendecacash number here', 'add your hendecacash number please', 'hendecacash nummer hier eintragen', 'سجل رقم هينديكا كاش هنا', 'ضيف رقم هينديكا كاش لو سمحت', 'سجل رقم هينديكاكاش هنا', 'ضيف رقم هينديكاكاش لو سمحت', 'hendecacash number goes here', 'type your hendeca cash number here', 'write your hendeca cash number here', 'add your hendeca cash number please', 'hendeca cash nummer hier eintragen', 'hendeca cash number goes here', 'type your hendeca money number here', 'write your hendeca money number here', 'add your hendeca money number please', 'hendeca money nummer hier eintragen', 'سجل رقم هينديكا موني هنا', 'ضيف رقم هينديكا موني لو سمحت', 'hendeca money number goes here']) {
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
for (const hw of ['أتقنت في تمارين الواجب كلها', 'أحسنت في تمارين الواجب كلها', 'mastered in all the homework exercises completely', 'perfected in all the homework exercises completely', 'in allen Hausaufgabenübungen gänzlich gemeistert', 'in allen Hausaufgabenübungen gänzlich perfektioniert']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أتقنتش في تمارين الواجب', 'ما أحسنتش في تمارين الواجب', 'have not mastered in all the homework exercises completely', 'nicht in allen Hausaufgabenübungen gänzlich gemeistert']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R122/R121 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ التجمع الوعظي كاملا'), 'paid', 'neighbor R122 paid');
eq(normalizeRecordedToken('قبضت مبلغ الحلقة الوعظية كاملا'), 'paid', 'neighbor R121 paid');
eq(normalizeRecordedToken('تجمع وعظي مجاني تماما'), 'exempted', 'neighbor R122 exempt');
eq(normalizeRecordedToken('حلقة وعظية مجانية تماما'), 'exempted', 'neighbor R121 exempt');
eq(normalizeRecordedToken('درس لايف عبر واوزا'), 'online', 'neighbor R122 online');
eq(normalizeRecordedToken('درس لايف عبر كالتورا'), 'online', 'neighbor R121 online');
eq(normalizeRecordedToken('اتزحلق من جدول الحصص'), 'cancelled', 'neighbor R122 cancelled');
eq(normalizeRecordedToken('اتنطر من جدول الحصص'), 'cancelled', 'neighbor R121 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وثلاثة عشر شهر'), '2036-05-21', 'neighbor R122 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة واثني عشر شهر'), '2036-04-21', 'neighbor R121 frequency');
eq(normalizeDateToISO(`${cp(0x118EA)}${cp(0x118E1)}/12/2026`), '2026-12-11', 'neighbor R122 warang numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x118EA)}${cp(0x118E1)}/12/2026`), '2026-12-11', 'neighbor R122 warang label');
eq(normalizeDateToISO(`${cp(0x111EA)}${cp(0x111E1)}/12/2026`), '2026-12-11', 'neighbor R121 sinhala numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x111EA)}${cp(0x111E1)}/12/2026`), '2026-12-11', 'neighbor R121 sinhala label');
eq(buildPaymentMethodLines({ instaPayId: 'type your decacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R122 decacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your nonacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R121 nonacash placeholder suppressed');
eq(cardHw('تعاليت في تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R122 homework');
eq(cardHw('شمخت في تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R121 homework');
eq(getSignedTransactionAmount({ type: 'عوائد بيع الروايات الدرامية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R122 finance');
eq(getSignedTransactionAmount({ type: 'عوائد بيع الروايات الفانتازية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R121 finance');

console.log(`review23Round123LessonsMoney: ${n} assertions passed`);
