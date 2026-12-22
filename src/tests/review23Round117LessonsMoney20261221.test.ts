/** Review23 round117 LESSONS/MONEY.
 * Fresh beyond R116: قبضت مبلغ الدرس الوعظي/المحاضرة
 * الوعظية كاملا kin variants re-billed (قبضت/استلمت مبلغ
 * الدرس الوعظي/المحاضرة الوعظية كاملا, collected/received
 * the homiletic lesson/lecture amount fully/completely,
 * Homiletikstundenbeitrag/homiletischer
 * Vorlesungsbeitrag vollständig bekommen fresh), لسه
 * فلوس الحصة ما اتجلتليش/ما اتصفتليش خالص kin owing
 * (لسه فلوس الحصة/الدرس ما اتجلتليش/ما اتصفتليش خالص,
 * session+lesson money has still not been burnished/
 * clarified for me at all, Sitzungs-+Stundengeld ist bei
 * mir noch gar nicht blank poliert/geklärt worden fresh),
 * دفع تمانية وأربعين تمن الحصة بس/paid a forty-eighth
 * of the lesson price/nur ein Achtundvierzigstel des
 * Stundenpreises bezahlt partial, حضر من لحظة بداية
 * الكلمة/الموعظة التدريبية/present from the moment the
 * training address/exhortation started/ab dem Moment des
 * Trainingsansprachen-/Trainingsermahnungsstarts
 * anwesend present, ما حضرش الكلمة/الموعظة التدريبية
 * النهاردة خالص/did not attend the training address/
 * exhortation at all today/war überhaupt nicht bei der
 * heutigen Trainingsansprache/-ermahnung absent, درس
 * لايف عبر رستريم variants (حصة لايف عبر/درس مباشر عبر/
 * درس لايف على رستريم, live/online lesson via restream/
 * restream app, Live-/Online-Stunde über Restream/
 * Restream App) platform (ستريم يارد/StreamYard already
 * read — neighbour), وجاهية/حضوري في مقر المدرسة
 * المنغولية/التبتية, face to face at the mongolian/
 * tibetan school, Präsenz in der mongolischen/
 * tibetischen Schule offline, اتقتلع/اتنتش من جدول
 * الحصص cancelled (اتقتلع/اتقتلعت/اتنتش/اتنتشت من
 * الجدول/was uprooted/snatched off the schedule/aus dem
 * Stundenplan entwurzelt/weggerissen worden fresh),
 * موعظة مجانية تماما/درس وعظي مجاني تماما/محاضرة وعظية
 * مجانية تماما, completely/wholly free homiletic
 * lesson/lecture, völlig/gänzlich kostenlose
 * Homiletikstunde/homiletische Vorlesung exempt (كلمة/
 * موعظة تدريبية مجانية تماما already read — neighbour),
 * uncovered numeral kin: Suzhou tens + tag digit ones
 * (U+E0031-E0039 = 1-9) composites (date read '', label
 * dropped the tens to 01/02/06; standalone tag digits
 * already read), 〺+tag-six out-of-range, Greek
 * acrophonic one, Roman Ⅻ and fraction glyphs stay
 * invalid — Roman/acrophonic non-positional ruled,
 * fraction partial stays partial), كل مائة وثمانية شهر/
 * مائة وسبعة يوم/تلاتة وأربعين سنة وست شهور frequencies
 * advancing monthly (كل مائة وسبعة شهر already read —
 * neighbour), finance categories (عوائد بيع الروايات
 * المصورة/graphic novel sales revenue/Einnahmen aus
 * Verkauf von Bildromanen income, تكاليف شراء الخيوط/
 * thread purchase costs/Ausgaben für Fadenanschaffung
 * expense) signing 0 (عوائد بيع المسرحيات الصوتية
 * already read — swapped), joined pentacash/penta-money
 * placeholders reaching parents (spaced penta cash and
 * بنتا كاش/بنتا موني kin too; quadcash kin already read
 * — neighbour), homework ترعرعت في/نمت في تمارين الواجب
 * كلها/grew up/grew in all the homework exercises
 * completely/in allen Hausaufgabenübungen gänzlich
 * aufgewachsen/gewachsen + ما ترعرعتش في/ما نمتش في
 * تمارين الواجب/have not grown up in all the homework
 * exercises completely/nicht in allen
 * Hausaufgabenübungen gänzlich aufgewachsen.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round117LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ الدرس الوعظي كاملا', 'استلمت مبلغ الدرس الوعظي كاملا', 'قبضت مبلغ المحاضرة الوعظية كاملا', 'استلمت مبلغ المحاضرة الوعظية كاملا', 'collected the homiletic lesson amount fully', 'received the homiletic lesson amount completely', 'collected the homiletic lecture amount fully', 'received the homiletic lecture amount completely', 'Homiletikstundenbeitrag vollständig bekommen', 'homiletischer Vorlesungsbeitrag vollständig bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتجلتليش خالص', 'لسه فلوس الدرس ما اتجلتليش خالص', 'لسه فلوس الحصة ما اتصفتليش خالص', 'لسه فلوس الدرس ما اتصفتليش خالص', 'session money has still not been burnished for me at all', 'lesson money has still not been clarified for me at all', 'Sitzungsgeld ist bei mir noch gar nicht blank poliert worden', 'Stundengeld ist bei mir noch gar nicht geklärt worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع تمانية وأربعين تمن الحصة بس', 'paid a forty-eighth of the lesson price', 'nur ein Achtundvierzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية الكلمة التدريبية', 'حضر من لحظة بداية الموعظة التدريبية', 'present from the moment the training address started', 'present from the moment the training exhortation started', 'ab dem Moment des Trainingsansprachenstarts anwesend', 'ab dem Moment des Trainingsermahnungsstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش الكلمة التدريبية النهاردة خالص', 'ما حضرش الموعظة التدريبية النهاردة خالص', 'did not attend the training address at all today', 'did not attend the training exhortation at all today', 'war überhaupt nicht bei der heutigen Trainingsansprache', 'war überhaupt nicht bei der heutigen Trainingsermahnung']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر رستريم', 'حصة لايف عبر رستريم', 'درس مباشر عبر رستريم', 'درس لايف على رستريم', 'live lesson via restream', 'online lesson via restream app', 'Live-Stunde über Restream', 'Online-Stunde über Restream App']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة المنغولية', 'حضوري في مقر المدرسة المنغولية', 'face to face at the mongolian school', 'Präsenz in der mongolischen Schule', 'وجاهية في مقر المدرسة التبتية', 'حضوري في مقر المدرسة التبتية', 'face to face at the tibetan school', 'Präsenz in der tibetischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتقتلع من جدول الحصص', 'اتقتلع من الجدول', 'was uprooted off the schedule', 'aus dem Stundenplan entwurzelt worden', 'اتنتش من جدول الحصص', 'اتنتش من الجدول', 'was snatched off the schedule', 'aus dem Stundenplan weggerissen worden', 'اتقتلعت من جدول الحصص', 'اتنتشت من جدول الحصص']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['موعظة مجانية تماما', 'درس وعظي مجاني تماما', 'محاضرة وعظية مجانية تماما', 'completely free homiletic lesson', 'wholly free homiletic lecture', 'völlig kostenlose Homiletikstunde', 'gänzlich kostenlose homiletische Vorlesung']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('كلمة تدريبية مجانية تماما'), 'exempted', 'neighbor كلمة تدريبية مجانية already read');
eq(normalizeRecordedToken('موعظة تدريبية مجانية تماما'), 'exempted', 'neighbor موعظة تدريبية مجانية already read');

// --- 4. Suzhou tens + tag digit ones composite numeral kin.
const cp = (c: number) => String.fromCodePoint(c);
const NUM_CASES: Array<[string, string, string]> = [
  ['suzhou-ten tag-one day', `〸${cp(0xE0031)}/12/2026`, '2026-12-11'],
  ['suzhou-ten tag-two day', `〸${cp(0xE0032)}/12/2026`, '2026-12-12'],
  ['suzhou-ten tag-three day', `〸${cp(0xE0033)}/12/2026`, '2026-12-13'],
  ['suzhou-ten tag-four day', `〸${cp(0xE0034)}/12/2026`, '2026-12-14'],
  ['suzhou-ten tag-five day', `〸${cp(0xE0035)}/12/2026`, '2026-12-15'],
  ['suzhou-ten tag-six day', `〸${cp(0xE0036)}/12/2026`, '2026-12-16'],
  ['suzhou-twenty tag-one day', `〹${cp(0xE0031)}/12/2026`, '2026-12-21'],
  ['suzhou-thirty tag-one day', `〺${cp(0xE0031)}/12/2026`, '2026-12-31'],
  ['suzhou-ten tag-two month', `21/〸${cp(0xE0032)}/2026`, '2026-12-21'],
  ['suzhou-ten tag-one month', `21/〸${cp(0xE0031)}/2026`, '2026-11-21'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`〺${cp(0xE0036)}/12/2026`), '', 'date suzhou-thirty tag-six stays invalid');
eq(extractLessonLabelIsoDate(`حصة 〺${cp(0xE0036)}/12/2026`), '', 'label suzhou-thirty tag-six stays invalid');
eq(normalizeDateToISO(`〸${cp(0x10142)}/12/2026`), '', 'date greek acrophonic one stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل مائة وثمانية شهر', '2035-12-21', 0.93],
  ['every one hundred eight months', '2035-12-21', 0.93],
  ['alle einhundertacht Monate', '2035-12-21', 0.93],
  ['كل مائة وسبعة يوم', '2027-04-07', 28.04],
  ['every one hundred seven days', '2027-04-07', 28.04],
  ['alle einhundertsieben Tage', '2027-04-07', 28.04],
  ['كل تلاتة وأربعين سنة وست شهور', '2070-06-21', 0.19],
  ['every forty-three years and six months', '2070-06-21', 0.19],
  ['alle dreiundvierzig Jahre und sechs Monate', '2070-06-21', 0.19],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['عوائد بيع الروايات المصورة', 'graphic novel sales revenue', 'Einnahmen aus Verkauf von Bildromanen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['تكاليف شراء الخيوط', 'thread purchase costs', 'Ausgaben für Fadenanschaffung'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);
eq(getSignedTransactionAmount({ type: 'عوائد بيع المسرحيات الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor مسرحيات صوتية already read');

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your pentacash number here', 'write your pentacash number here', 'add your pentacash number please', 'pentacash nummer hier eintragen', 'سجل رقم بنتا كاش هنا', 'ضيف رقم بنتا كاش لو سمحت', 'سجل رقم بنتاكاش هنا', 'ضيف رقم بنتاكاش لو سمحت', 'pentacash number goes here', 'type your penta cash number here', 'write your penta cash number here', 'add your penta cash number please', 'penta cash nummer hier eintragen', 'penta cash number goes here', 'type your penta money number here', 'write your penta money number here', 'add your penta money number please', 'penta money nummer hier eintragen', 'سجل رقم بنتا موني هنا', 'ضيف رقم بنتا موني لو سمحت', 'penta money number goes here']) {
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
for (const hw of ['ترعرعت في تمارين الواجب كلها', 'نمت في تمارين الواجب كلها', 'grew up in all the homework exercises completely', 'grew in all the homework exercises completely', 'in allen Hausaufgabenübungen gänzlich aufgewachsen', 'in allen Hausaufgabenübungen gänzlich gewachsen']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما ترعرعتش في تمارين الواجب', 'ما نمتش في تمارين الواجب', 'have not grown up in all the homework exercises completely', 'nicht in allen Hausaufgabenübungen gänzlich aufgewachsen']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R116/R115 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ الكلمة التدريبية كاملا'), 'paid', 'neighbor R116 paid');
eq(normalizeRecordedToken('قبضت مبلغ الخطبة التدريبية كاملا'), 'paid', 'neighbor R115 paid');
eq(normalizeRecordedToken('كلمة تدريبية مجانية تماما'), 'exempted', 'neighbor R116 exempt');
eq(normalizeRecordedToken('محاضرة تدريبية مجانية تماما'), 'exempted', 'neighbor R115 exempt');
eq(normalizeRecordedToken('درس لايف عبر ستريم يارد'), 'online', 'neighbor R116 online');
eq(normalizeRecordedToken('درس لايف عبر ترو لايف'), 'online', 'neighbor R115 online');
eq(normalizeRecordedToken('اتنزع من جدول الحصص'), 'cancelled', 'neighbor R116 cancelled');
eq(normalizeRecordedToken('اتنزل من جدول الحصص'), 'cancelled', 'neighbor R115 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وسبعة شهر'), '2035-11-21', 'neighbor R116 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وستة شهر'), '2035-10-21', 'neighbor R115 frequency');
eq(normalizeDateToISO(`〸${cp(0xA8E1)}/12/2026`), '2026-12-11', 'neighbor R116 suzhou devanagari numerals');
eq(extractLessonLabelIsoDate(`حصة 〸${cp(0xA8E1)}/12/2026`), '2026-12-11', 'neighbor R116 suzhou devanagari label');
eq(normalizeDateToISO(`〸${cp(0x11367)}/12/2026`), '2026-12-11', 'neighbor R115 suzhou grantha numerals');
eq(extractLessonLabelIsoDate(`حصة 〸${cp(0x11367)}/12/2026`), '2026-12-11', 'neighbor R115 suzhou grantha label');
eq(buildPaymentMethodLines({ instaPayId: 'type your quadcash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R116 quadcash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your tricash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R115 tricash placeholder suppressed');
eq(cardHw('تفتحت في تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R116 homework');
eq(cardHw('نضجت في تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R115 homework');
eq(getSignedTransactionAmount({ type: 'عوائد بيع القصص الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R116 finance');
eq(getSignedTransactionAmount({ type: 'عوائد بيع الأناشيد', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R115 finance');

console.log(`review23Round117LessonsMoney: ${n} assertions passed`);
