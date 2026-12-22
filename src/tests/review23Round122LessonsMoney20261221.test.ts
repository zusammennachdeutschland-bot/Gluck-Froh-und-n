/** Review23 round122 LESSONS/MONEY.
 * Fresh beyond R121 (checklist R120+R121 deduped; every
 * group probe-failed before the fix, already-read forms
 * swapped out): قبضت مبلغ التجمع/اللقاء الوعظي كاملا
 * kin variants re-billed (قبضت/استلمت مبلغ التجمع/
 * اللقاء الوعظي كاملا, collected/received the homiletic
 * assembly/meeting amount fully/completely,
 * Homiletikversammlungbeitrag/homiletischer
 * Begegnungsbeitrag vollständig bekommen fresh), لسه
 * فلوس الحصة ما اتسطعليش/ما اتشعليش خالص kin owing
 * (لسه فلوس الحصة/الدرس ما اتسطعليش/ما اتشعليش خالص,
 * session+lesson money has still not shone/beamed for
 * me at all, Sitzungs-+Stundengeld ist bei mir noch
 * gar nicht aufgeglänzt/aufgeglüht worden fresh;
 * glowed/aufgeleuchtet already read — swapped), دفع
 * تلاتة وخمسين تمن الحصة بس/paid a fifty-third of the
 * lesson price/nur ein Dreiundfünfzigstel des
 * Stundenpreises bezahlt partial, حضر من لحظة بداية
 * التجمع/اللقاء الوعظي + حضر بداية التجمع الوعظي/
 * present from the moment the homiletic assembly/
 * meeting started/ab dem Moment des homiletischen
 * Versammlungsstarts/Begegnungsstarts anwesend present
 * (حضر بداية الحلقة الوعظية already read — swapped),
 * ما حضرش التجمع/اللقاء الوعظي النهاردة خالص/did not
 * attend the homiletic assembly/meeting at all today/
 * war überhaupt nicht bei der heutigen homiletischen
 * Versammlung/Begegnung absent, درس لايف عبر واوزا
 * variants (حصة لايف عبر/درس مباشر عبر/درس لايف على
 * واوزا, live/online lesson via wowza/wowza app,
 * Live-/Online-Stunde über Wowza/Wowza App) platform
 * (كالتورا/kaltura already read — neighbour),
 * وجاهية/حضوري في مقر المدرسة الفيتنامية/الفلبينية,
 * face to face at the vietnamese/filipino school,
 * Präsenz in der vietnamesischen/filipinischen Schule
 * offline, اتزحلق/اتدحرج من جدول الحصص cancelled
 * (اتزحلق/اتزحلقت/اتدحرج/اتدحرجت من الجدول/was slid/
 * rolled off the schedule/aus dem Stundenplan
 * weggerutscht/weggerollt worden fresh), تجمع وعظي
 * مجاني تماما/لقاء وعظي مجاني تماما, completely/
 * wholly free homiletic assembly/meeting, völlig
 * kostenlose Homiletikversammlung/gänzlich kostenlose
 * homiletische Begegnung exempt (حلقة وعظية مجانية
 * تماما already read — neighbour), uncovered numeral
 * kin: Warang Citi tens (U+118EA-118EC = 10/20/30) +
 * Warang Citi ones (U+118E1-118E9 = 1-9) composites
 * (date read '', label dropped the tens to 01/02/06,
 * month read ''; standalone tens/ones already read),
 * thirty+six out-of-range, Greek acrophonic one, Roman
 * Ⅻ and fraction glyphs stay invalid — Roman/
 * acrophonic non-positional ruled, fraction partial
 * stays partial), كل مائة وثلاثة عشر شهر/مائة واثني
 * عشر يوم/ثمانية وأربعين سنة وست شهور frequencies
 * advancing monthly (كل مائة واثني عشر شهر already
 * read — neighbour), finance categories (عوائد بيع
 * الروايات الدرامية/drama novel sales revenue/
 * Einnahmen aus Verkauf von Dramaromanen income,
 * تكاليف شراء الإبر/needle purchase costs/Ausgaben
 * für Nadelanschaffung expense) signing 0 (عوائد بيع
 * الروايات الفانتازية already read, تكاليف شراء
 * الأزرار/الخيوط already signed — swapped), joined
 * decacash/deca-money placeholders reaching parents
 * (spaced deca cash and ديكا كاش/ديكا موني kin too;
 * nonacash kin already read — neighbour), homework
 * تعاليت في/تساميت في تمارين الواجب كلها/rose above/
 * soared in all the homework exercises completely/in
 * allen Hausaufgabenübungen gänzlich emporgestiegen/
 * hochgestiegen + ما تعاليتش في/ما تساميتش في تمارين
 * الواجب/have not risen above in all the homework
 * exercises completely/nicht in allen
 * Hausaufgabenübungen gänzlich emporgestiegen (شمخت
 * في تمارين الواجب also read — تعاليت/تساميت taken
 * as the fresh pair).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round122LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ التجمع الوعظي كاملا', 'استلمت مبلغ التجمع الوعظي كاملا', 'قبضت مبلغ اللقاء الوعظي كاملا', 'استلمت مبلغ اللقاء الوعظي كاملا', 'collected the homiletic assembly amount fully', 'received the homiletic assembly amount completely', 'collected the homiletic meeting amount fully', 'received the homiletic meeting amount completely', 'Homiletikversammlungbeitrag vollständig bekommen', 'homiletischer Begegnungsbeitrag vollständig bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتسطعليش خالص', 'لسه فلوس الدرس ما اتسطعليش خالص', 'لسه فلوس الحصة ما اتشعليش خالص', 'لسه فلوس الدرس ما اتشعليش خالص', 'session money has still not shone for me at all', 'lesson money has still not beamed for me at all', 'Sitzungsgeld ist bei mir noch gar nicht aufgeglänzt worden', 'Stundengeld ist bei mir noch gar nicht aufgeglüht worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع تلاتة وخمسين تمن الحصة بس', 'paid a fifty-third of the lesson price', 'nur ein Dreiundfünfzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية التجمع الوعظي', 'حضر من لحظة بداية اللقاء الوعظي', 'حضر بداية التجمع الوعظي', 'present from the moment the homiletic assembly started', 'present from the moment the homiletic meeting started', 'ab dem Moment des homiletischen Versammlungsstarts anwesend', 'ab dem Moment des homiletischen Begegnungsstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش التجمع الوعظي النهاردة خالص', 'ما حضرش اللقاء الوعظي النهاردة خالص', 'did not attend the homiletic assembly at all today', 'did not attend the homiletic meeting at all today', 'war überhaupt nicht bei der heutigen homiletischen Versammlung', 'war überhaupt nicht bei der heutigen homiletischen Begegnung']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر واوزا', 'حصة لايف عبر واوزا', 'درس مباشر عبر واوزا', 'درس لايف على واوزا', 'live lesson via wowza', 'online lesson via wowza app', 'Live-Stunde über Wowza', 'Online-Stunde über Wowza App']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة الفيتنامية', 'حضوري في مقر المدرسة الفيتنامية', 'face to face at the vietnamese school', 'Präsenz in der vietnamesischen Schule', 'وجاهية في مقر المدرسة الفلبينية', 'حضوري في مقر المدرسة الفلبينية', 'face to face at the filipino school', 'Präsenz in der filipinischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتزحلق من جدول الحصص', 'اتزحلق من الجدول', 'was slid off the schedule', 'aus dem Stundenplan weggerutscht worden', 'اتدحرج من جدول الحصص', 'اتدحرج من الجدول', 'was rolled off the schedule', 'aus dem Stundenplan weggerollt worden', 'اتزحلقت من جدول الحصص', 'اتدحرجت من جدول الحصص']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['تجمع وعظي مجاني تماما', 'لقاء وعظي مجاني تماما', 'completely free homiletic assembly', 'wholly free homiletic meeting', 'völlig kostenlose Homiletikversammlung', 'gänzlich kostenlose homiletische Begegnung']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('حلقة وعظية مجانية تماما'), 'exempted', 'neighbor حلقة وعظية مجانية already read');
eq(normalizeRecordedToken('درس لايف عبر كالتورا'), 'online', 'neighbor كالتورا already read (swapped)');
eq(normalizeRecordedToken('حضر بداية الحلقة الوعظية'), 'present', 'neighbor حضر بداية الحلقة already read (swapped)');

// --- 4. Warang Citi tens + ones composite numeral kin.
const cp = (c: number) => String.fromCodePoint(c);
const NUM_CASES: Array<[string, string, string]> = [
  ['warang-ten warang-one day', `${cp(0x118EA)}${cp(0x118E1)}/12/2026`, '2026-12-11'],
  ['warang-ten warang-two day', `${cp(0x118EA)}${cp(0x118E2)}/12/2026`, '2026-12-12'],
  ['warang-ten warang-three day', `${cp(0x118EA)}${cp(0x118E3)}/12/2026`, '2026-12-13'],
  ['warang-ten warang-four day', `${cp(0x118EA)}${cp(0x118E4)}/12/2026`, '2026-12-14'],
  ['warang-ten warang-five day', `${cp(0x118EA)}${cp(0x118E5)}/12/2026`, '2026-12-15'],
  ['warang-ten warang-six day', `${cp(0x118EA)}${cp(0x118E6)}/12/2026`, '2026-12-16'],
  ['warang-twenty warang-one day', `${cp(0x118EB)}${cp(0x118E1)}/12/2026`, '2026-12-21'],
  ['warang-thirty warang-one day', `${cp(0x118EC)}${cp(0x118E1)}/12/2026`, '2026-12-31'],
  ['warang-ten warang-two month', `21/${cp(0x118EA)}${cp(0x118E2)}/2026`, '2026-12-21'],
  ['warang-ten warang-one month', `21/${cp(0x118EA)}${cp(0x118E1)}/2026`, '2026-11-21'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${cp(0x118EC)}${cp(0x118E6)}/12/2026`), '', 'date warang-thirty warang-six stays invalid');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x118EC)}${cp(0x118E6)}/12/2026`), '', 'label warang-thirty warang-six stays invalid');
eq(normalizeDateToISO(`〸${cp(0x10142)}/12/2026`), '', 'date greek acrophonic one stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل مائة وثلاثة عشر شهر', '2036-05-21', 0.88],
  ['every one hundred thirteen months', '2036-05-21', 0.88],
  ['alle einhundertdreizehn Monate', '2036-05-21', 0.88],
  ['كل مائة واثني عشر يوم', '2027-04-12', 26.79],
  ['every one hundred twelve days', '2027-04-12', 26.79],
  ['alle einhundertzwölf Tage', '2027-04-12', 26.79],
  ['كل ثمانية وأربعين سنة وست شهور', '2075-06-21', 0.17],
  ['every forty-eight years and six months', '2075-06-21', 0.17],
  ['alle achtundvierzig Jahre und sechs Monate', '2075-06-21', 0.17],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['عوائد بيع الروايات الدرامية', 'drama novel sales revenue', 'Einnahmen aus Verkauf von Dramaromanen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['تكاليف شراء الإبر', 'needle purchase costs', 'Ausgaben für Nadelanschaffung'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);
eq(getSignedTransactionAmount({ type: 'عوائد بيع الروايات الفانتازية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor روايات فانتازية already read');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء الأزرار', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor أزرار already signed (swapped)');

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your decacash number here', 'write your decacash number here', 'add your decacash number please', 'decacash nummer hier eintragen', 'سجل رقم ديكا كاش هنا', 'ضيف رقم ديكا كاش لو سمحت', 'سجل رقم ديكاكاش هنا', 'ضيف رقم ديكاكاش لو سمحت', 'decacash number goes here', 'type your deca cash number here', 'write your deca cash number here', 'add your deca cash number please', 'deca cash nummer hier eintragen', 'deca cash number goes here', 'type your deca money number here', 'write your deca money number here', 'add your deca money number please', 'deca money nummer hier eintragen', 'سجل رقم ديكا موني هنا', 'ضيف رقم ديكا موني لو سمحت', 'deca money number goes here']) {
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
for (const hw of ['تعاليت في تمارين الواجب كلها', 'تساميت في تمارين الواجب كلها', 'rose above in all the homework exercises completely', 'soared in all the homework exercises completely', 'in allen Hausaufgabenübungen gänzlich emporgestiegen', 'in allen Hausaufgabenübungen gänzlich hochgestiegen']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما تعاليتش في تمارين الواجب', 'ما تساميتش في تمارين الواجب', 'have not risen above in all the homework exercises completely', 'nicht in allen Hausaufgabenübungen gänzlich emporgestiegen']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R121/R120 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ الحلقة الوعظية كاملا'), 'paid', 'neighbor R121 paid');
eq(normalizeRecordedToken('قبضت مبلغ الملتقى الوعظي كاملا'), 'paid', 'neighbor R120 paid');
eq(normalizeRecordedToken('حلقة وعظية مجانية تماما'), 'exempted', 'neighbor R121 exempt');
eq(normalizeRecordedToken('ملتقى وعظي مجاني تماما'), 'exempted', 'neighbor R120 exempt');
eq(normalizeRecordedToken('درس لايف عبر كالتورا'), 'online', 'neighbor R121 online');
eq(normalizeRecordedToken('درس لايف عبر برايت كوف'), 'online', 'neighbor R120 online');
eq(normalizeRecordedToken('اتنطر من جدول الحصص'), 'cancelled', 'neighbor R121 cancelled');
eq(normalizeRecordedToken('اتشفط من جدول الحصص'), 'cancelled', 'neighbor R120 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة واثني عشر شهر'), '2036-04-21', 'neighbor R121 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وأحد عشر شهر'), '2036-03-21', 'neighbor R120 frequency');
eq(normalizeDateToISO(`${cp(0x111EA)}${cp(0x111E1)}/12/2026`), '2026-12-11', 'neighbor R121 sinhala numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x111EA)}${cp(0x111E1)}/12/2026`), '2026-12-11', 'neighbor R121 sinhala label');
eq(normalizeDateToISO(`${cp(0x1105B)}${cp(0x11052)}/12/2026`), '2026-12-11', 'neighbor R120 brahmi numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x1105B)}${cp(0x11052)}/12/2026`), '2026-12-11', 'neighbor R120 brahmi label');
eq(buildPaymentMethodLines({ instaPayId: 'type your nonacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R121 nonacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your octacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R120 octacash placeholder suppressed');
eq(cardHw('شمخت في تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R121 homework');
eq(cardHw('انتصبت في تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R120 homework');
eq(getSignedTransactionAmount({ type: 'عوائد بيع الروايات الفانتازية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R121 finance');
eq(getSignedTransactionAmount({ type: 'عوائد بيع الروايات الرومانسية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R120 finance');

console.log(`review23Round122LessonsMoney: ${n} assertions passed`);
