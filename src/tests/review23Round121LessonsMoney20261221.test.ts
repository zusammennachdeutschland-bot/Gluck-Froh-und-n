/** Review23 round121 LESSONS/MONEY.
 * Fresh beyond R120 (checklist R119+R120 deduped; every
 * group probe-failed before the fix, already-read forms
 * swapped out): قبضت مبلغ الحلقة/المجلس الوعظي كاملا
 * kin variants re-billed (قبضت/استلمت مبلغ الحلقة
 * الوعظية/المجلس الوعظي كاملا, collected/received the
 * homiletic circle/council amount fully/completely,
 * Homiletikkreisbeitrag/homiletischer Ratsbeitrag
 * vollständig bekommen fresh), لسه فلوس الحصة ما
 * اتشعشعتليش/ما اتومضتليش خالص kin owing (لسه فلوس
 * الحصة/الدرس ما اتشعشعتليش/ما اتومضتليش خالص, session+
 * lesson money has still not radiated/flickered for me
 * at all, Sitzungs-+Stundengeld ist bei mir noch gar
 * nicht aufgeflimmert/aufgeflackert worden fresh), دفع
 * اتنين وخمسين تمن الحصة بس/paid a fifty-second of the
 * lesson price/nur ein Zweiundfünfzigstel des
 * Stundenpreises bezahlt partial, حضر من لحظة بداية
 * المنتدى/الحلقة الوعظية + حضر بداية المنتدى الوعظي/
 * present from the moment the homiletic forum/circle
 * started/ab dem Moment des homiletischen Forumsstarts/
 * Homiletikkreisstarts anwesend present (حضر بداية
 * الملتقى الوعظي already read — swapped), ما حضرش
 * المنتدى/الحلقة الوعظية النهاردة خالص/did not attend
 * the homiletic forum/circle at all today/war überhaupt
 * nicht bei dem heutigen homiletischen Forum/dem
 * heutigen Homiletikkreis absent, درس لايف عبر كالتورا
 * variants (حصة لايف عبر/درس مباشر عبر/درس لايف على
 * كالتورا, live/online lesson via kaltura/kaltura app,
 * Live-/Online-Stunde über Kaltura/Kaltura App) platform
 * (برايت كوف/brightcove already read — neighbour),
 * وجاهية/حضوري في مقر المدرسة اللاوسية/الميانمارية,
 * face to face at the laotian/myanmar school, Präsenz
 * in der laotischen/myanmarischen Schule offline, اتنطر/
 * اتقذف من جدول الحصص cancelled (اتنطر/اتنطرت/اتقذف/
 * اتقذفت من الجدول/was flung/hurled off the schedule/aus
 * dem Stundenplan weggeschleudert/weggeworfen worden
 * fresh), حلقة وعظية مجانية تماما/مجلس وعظي مجاني
 * تماما, completely/wholly free homiletic circle/
 * council, völlig kostenloser Homiletikkreis/gänzlich
 * kostenloser homiletischer Rat exempt (ملتقى وعظي
 * مجاني تماما already read — neighbour), uncovered
 * numeral kin: Sinhala archaic tens (U+111EA-111EC =
 * 10/20/30) + Sinhala archaic ones (U+111E1-111E9 =
 * 1-9) composites (date+label dropped the tens to
 * 01/02/06, month read ''; standalone tens/ones already
 * read), thirty+six out-of-range, Greek acrophonic one,
 * Roman Ⅻ and fraction glyphs stay invalid — Roman/
 * acrophonic non-positional ruled, fraction partial
 * stays partial), كل مائة واثني عشر شهر/مائة وأحد عشر
 * يوم/سبعة وأربعين سنة وست شهور frequencies advancing
 * monthly (كل مائة وأحد عشر شهر already read —
 * neighbour), finance categories (عوائد بيع الروايات
 * الفانتازية/fantasy novel sales revenue/Einnahmen aus
 * Verkauf von Fantasyromanen income, تكاليف شراء
 * الدبابيس/pin purchase costs/Ausgaben für
 * Stecknadelanschaffung expense) signing 0 (عوائد بيع
 * الروايات الرومانسية already read, تكاليف شراء
 * المقصات already signed — swapped), joined nonacash/
 * nona-money placeholders reaching parents (spaced nona
 * cash and نونا كاش/نونا موني kin too; octacash kin
 * already read — neighbour), homework شمخت في/ارتفعت
 * في تمارين الواجب كلها/rose high/ascended in all the
 * homework exercises completely/in allen
 * Hausaufgabenübungen gänzlich emporgeragt/aufgestiegen
 * + ما شمختش في/ما ارتفعتش في تمارين الواجب/have not
 * risen high in all the homework exercises completely/
 * nicht in allen Hausaufgabenübungen gänzlich
 * emporgeragt (انتصبت في تمارين الواجب also read —
 * شمخت/ارتفعت taken as the fresh pair).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round121LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ الحلقة الوعظية كاملا', 'استلمت مبلغ الحلقة الوعظية كاملا', 'قبضت مبلغ المجلس الوعظي كاملا', 'استلمت مبلغ المجلس الوعظي كاملا', 'collected the homiletic circle amount fully', 'received the homiletic circle amount completely', 'collected the homiletic council amount fully', 'received the homiletic council amount completely', 'Homiletikkreisbeitrag vollständig bekommen', 'homiletischer Ratsbeitrag vollständig bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتشعشعتليش خالص', 'لسه فلوس الدرس ما اتشعشعتليش خالص', 'لسه فلوس الحصة ما اتومضتليش خالص', 'لسه فلوس الدرس ما اتومضتليش خالص', 'session money has still not radiated for me at all', 'lesson money has still not flickered for me at all', 'Sitzungsgeld ist bei mir noch gar nicht aufgeflimmert worden', 'Stundengeld ist bei mir noch gar nicht aufgeflackert worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع اتنين وخمسين تمن الحصة بس', 'paid a fifty-second of the lesson price', 'nur ein Zweiundfünfzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية المنتدى الوعظي', 'حضر من لحظة بداية الحلقة الوعظية', 'حضر بداية المنتدى الوعظي', 'present from the moment the homiletic forum started', 'present from the moment the homiletic circle started', 'ab dem Moment des homiletischen Forumsstarts anwesend', 'ab dem Moment des Homiletikkreisstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش المنتدى الوعظي النهاردة خالص', 'ما حضرش الحلقة الوعظية النهاردة خالص', 'did not attend the homiletic forum at all today', 'did not attend the homiletic circle at all today', 'war überhaupt nicht bei dem heutigen homiletischen Forum', 'war überhaupt nicht bei dem heutigen Homiletikkreis']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر كالتورا', 'حصة لايف عبر كالتورا', 'درس مباشر عبر كالتورا', 'درس لايف على كالتورا', 'live lesson via kaltura', 'online lesson via kaltura app', 'Live-Stunde über Kaltura', 'Online-Stunde über Kaltura App']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة اللاوسية', 'حضوري في مقر المدرسة اللاوسية', 'face to face at the laotian school', 'Präsenz in der laotischen Schule', 'وجاهية في مقر المدرسة الميانمارية', 'حضوري في مقر المدرسة الميانمارية', 'face to face at the myanmar school', 'Präsenz in der myanmarischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتنطر من جدول الحصص', 'اتنطر من الجدول', 'was flung off the schedule', 'aus dem Stundenplan weggeschleudert worden', 'اتقذف من جدول الحصص', 'اتقذف من الجدول', 'was hurled off the schedule', 'aus dem Stundenplan weggeworfen worden', 'اتنطرت من جدول الحصص', 'اتقذفت من جدول الحصص']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['حلقة وعظية مجانية تماما', 'مجلس وعظي مجاني تماما', 'completely free homiletic circle', 'wholly free homiletic council', 'völlig kostenloser Homiletikkreis', 'gänzlich kostenloser homiletischer Rat']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('ملتقى وعظي مجاني تماما'), 'exempted', 'neighbor ملتقى وعظي مجاني already read');
eq(normalizeRecordedToken('درس لايف عبر برايت كوف'), 'online', 'neighbor برايت كوف already read (swapped)');
eq(normalizeRecordedToken('حضر بداية الملتقى الوعظي'), 'present', 'neighbor حضر بداية الملتقى already read (swapped)');

// --- 4. Sinhala archaic tens + ones composite numeral kin.
const cp = (c: number) => String.fromCodePoint(c);
const NUM_CASES: Array<[string, string, string]> = [
  ['sinhala-ten sinhala-one day', `${cp(0x111EA)}${cp(0x111E1)}/12/2026`, '2026-12-11'],
  ['sinhala-ten sinhala-two day', `${cp(0x111EA)}${cp(0x111E2)}/12/2026`, '2026-12-12'],
  ['sinhala-ten sinhala-three day', `${cp(0x111EA)}${cp(0x111E3)}/12/2026`, '2026-12-13'],
  ['sinhala-ten sinhala-four day', `${cp(0x111EA)}${cp(0x111E4)}/12/2026`, '2026-12-14'],
  ['sinhala-ten sinhala-five day', `${cp(0x111EA)}${cp(0x111E5)}/12/2026`, '2026-12-15'],
  ['sinhala-ten sinhala-six day', `${cp(0x111EA)}${cp(0x111E6)}/12/2026`, '2026-12-16'],
  ['sinhala-twenty sinhala-one day', `${cp(0x111EB)}${cp(0x111E1)}/12/2026`, '2026-12-21'],
  ['sinhala-thirty sinhala-one day', `${cp(0x111EC)}${cp(0x111E1)}/12/2026`, '2026-12-31'],
  ['sinhala-ten sinhala-two month', `21/${cp(0x111EA)}${cp(0x111E2)}/2026`, '2026-12-21'],
  ['sinhala-ten sinhala-one month', `21/${cp(0x111EA)}${cp(0x111E1)}/2026`, '2026-11-21'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${cp(0x111EC)}${cp(0x111E6)}/12/2026`), '', 'date sinhala-thirty sinhala-six stays invalid');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x111EC)}${cp(0x111E6)}/12/2026`), '', 'label sinhala-thirty sinhala-six stays invalid');
eq(normalizeDateToISO(`〸${cp(0x10142)}/12/2026`), '', 'date greek acrophonic one stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل مائة واثني عشر شهر', '2036-04-21', 0.89],
  ['every one hundred twelve months', '2036-04-21', 0.89],
  ['alle einhundertzwölf Monate', '2036-04-21', 0.89],
  ['كل مائة وأحد عشر يوم', '2027-04-11', 27.03],
  ['every one hundred eleven days', '2027-04-11', 27.03],
  ['alle einhundertelf Tage', '2027-04-11', 27.03],
  ['كل سبعة وأربعين سنة وست شهور', '2074-06-21', 0.18],
  ['every forty-seven years and six months', '2074-06-21', 0.18],
  ['alle siebenundvierzig Jahre und sechs Monate', '2074-06-21', 0.18],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['عوائد بيع الروايات الفانتازية', 'fantasy novel sales revenue', 'Einnahmen aus Verkauf von Fantasyromanen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['تكاليف شراء الدبابيس', 'pin purchase costs', 'Ausgaben für Stecknadelanschaffung'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);
eq(getSignedTransactionAmount({ type: 'عوائد بيع الروايات الرومانسية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor روايات رومانسية already read');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء المقصات', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor مقصات already signed (swapped)');

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your nonacash number here', 'write your nonacash number here', 'add your nonacash number please', 'nonacash nummer hier eintragen', 'سجل رقم نونا كاش هنا', 'ضيف رقم نونا كاش لو سمحت', 'سجل رقم نوناكاش هنا', 'ضيف رقم نوناكاش لو سمحت', 'nonacash number goes here', 'type your nona cash number here', 'write your nona cash number here', 'add your nona cash number please', 'nona cash nummer hier eintragen', 'nona cash number goes here', 'type your nona money number here', 'write your nona money number here', 'add your nona money number please', 'nona money nummer hier eintragen', 'سجل رقم نونا موني هنا', 'ضيف رقم نونا موني لو سمحت', 'nona money number goes here']) {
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
for (const hw of ['شمخت في تمارين الواجب كلها', 'ارتفعت في تمارين الواجب كلها', 'rose high in all the homework exercises completely', 'ascended in all the homework exercises completely', 'in allen Hausaufgabenübungen gänzlich emporgeragt', 'in allen Hausaufgabenübungen gänzlich aufgestiegen']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما شمختش في تمارين الواجب', 'ما ارتفعتش في تمارين الواجب', 'have not risen high in all the homework exercises completely', 'nicht in allen Hausaufgabenübungen gänzlich emporgeragt']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R120/R119 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ الملتقى الوعظي كاملا'), 'paid', 'neighbor R120 paid');
eq(normalizeRecordedToken('قبضت مبلغ الندوة الوعظية كاملا'), 'paid', 'neighbor R119 paid');
eq(normalizeRecordedToken('ملتقى وعظي مجاني تماما'), 'exempted', 'neighbor R120 exempt');
eq(normalizeRecordedToken('ندوة وعظية مجانية تماما'), 'exempted', 'neighbor R119 exempt');
eq(normalizeRecordedToken('درس لايف عبر برايت كوف'), 'online', 'neighbor R120 online');
eq(normalizeRecordedToken('درس لايف عبر داكاست'), 'online', 'neighbor R119 online');
eq(normalizeRecordedToken('اتشفط من جدول الحصص'), 'cancelled', 'neighbor R120 cancelled');
eq(normalizeRecordedToken('اتكنس من جدول الحصص'), 'cancelled', 'neighbor R119 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وأحد عشر شهر'), '2036-03-21', 'neighbor R120 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وعشرة شهر'), '2036-02-21', 'neighbor R119 frequency');
eq(normalizeDateToISO(`${cp(0x1105B)}${cp(0x11052)}/12/2026`), '2026-12-11', 'neighbor R120 brahmi numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x1105B)}${cp(0x11052)}/12/2026`), '2026-12-11', 'neighbor R120 brahmi label');
eq(normalizeDateToISO(`${cp(0x10110)}${cp(0x10107)}/12/2026`), '2026-12-11', 'neighbor R119 aegean numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x10110)}${cp(0x10107)}/12/2026`), '2026-12-11', 'neighbor R119 aegean label');
eq(buildPaymentMethodLines({ instaPayId: 'type your octacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R120 octacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your heptacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R119 heptacash placeholder suppressed');
eq(cardHw('انتصبت في تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R120 homework');
eq(cardHw('استقامت في تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R119 homework');
eq(getSignedTransactionAmount({ type: 'عوائد بيع الروايات الرومانسية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R120 finance');
eq(getSignedTransactionAmount({ type: 'عوائد بيع الروايات التاريخية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R119 finance');

console.log(`review23Round121LessonsMoney: ${n} assertions passed`);
