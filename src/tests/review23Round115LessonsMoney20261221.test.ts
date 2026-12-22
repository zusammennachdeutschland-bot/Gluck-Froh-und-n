/** Review23 round115 LESSONS/MONEY.
 * Fresh beyond R114: قبضت مبلغ الندوة/الجلسة التدريبية
 * كاملا kin variants re-billed (قبضت/استلمت مبلغ الخطبة
 * التدريبية كاملا, collected/received the training sermon
 * amount fully/completely, Trainingsvorlesungs-/
 * Trainingspredigtbeitrag vollständig bekommen fresh;
 * قبضت مبلغ المحاضرة التدريبية كاملا and collected the
 * training lecture amount already read — swapped to
 * neighbours), لسه فلوس الحصة ما اتعاينتليش/ما
 * اتنقبتليش خالص kin owing (لسه فلوس الحصة/الدرس ما
 * اتحفرتليش/ما اتنقشتليش خالص, session+lesson money has
 * still not been carved/engraved for me at all,
 * Sitzungs-+Stundengeld ist bei mir noch gar nicht
 * geschnitzt/graviert worden fresh), دفع ستة وأربعين تمن
 * الحصة بس/paid a forty-sixth of the lesson price/nur
 * ein Sechsundvierzigstel des Stundenpreises bezahlt
 * partial, حضر من لحظة بداية الندوة التدريبية/present
 * from the moment the training symposium started/ab dem
 * Moment des Trainingsymposiumsstarts anwesend present,
 * ما حضرش الندوة التدريبية النهاردة خالص/did not attend
 * the training symposium at all today/war überhaupt nicht
 * beim heutigen Trainingsymposium absent, درس لايف عبر
 * ترو لايف variants (حصة لايف عبر/درس مباشر عبر/درس لايف
 * على ترو لايف, live/online lesson via trovo live/trovo
 * live app, Live-/Online-Stunde über Trovo Live/Trovo
 * Live App) platform (فيميو لايف/Vimeo Live already read
 * — neighbour), وجاهية/حضوري في مقر المدرسة الأوزبكية/
 * الطاجيكية, face to face at the uzbek/tajik school,
 * Präsenz in der usbekischen/tadschikischen Schule
 * offline, اتنزل/اتفصل من جدول الحصص cancelled
 * (اتنزل/اتنزلت/اتفصل/اتفصلت من الجدول/was taken down/
 * detached off the schedule/aus dem Stundenplan
 * heruntergenommen/abgetrennt worden fresh; اتشطب/اتمسح
 * من جدول الحصص already read — swapped), محاضرة/خطبة
 * تدريبية مجانية تماما/completely/wholly free training
 * lecture/sermon, völlig/gänzlich kostenlose
 * Trainingsvorlesung/-predigt exempt (ندوة تدريبية
 * مجانية تماما already read — swapped), uncovered
 * numeral kin: Suzhou tens + Grantha combining ones
 * (U+11367-1136C = 1-6) composites (date read '', label
 * dropped the tens to 01/02/05), 〺+grantha-six
 * out-of-range, Greek acrophonic one, Roman Ⅻ and
 * fraction glyphs stay invalid — Roman/acrophonic
 * non-positional ruled, fraction partial stays partial),
 * كل مائة وستة شهر/مائة وخمسة يوم/واحد وأربعين سنة وست
 * شهور frequencies advancing monthly (كل مائة وخمسة شهر
 * already read — neighbour), finance categories (عوائد
 * بيع الأناشيد/anthem sales revenue/Einnahmen aus Verkauf
 * von Hymnen income, تكاليف شراء الخرز/bead purchase
 * costs/Ausgaben für Perlenanschaffung expense) signing 0
 * (تكاليف شراء المسامير/البراغي already read — swapped),
 * joined tricash/tri-money placeholders reaching parents
 * (spaced tri cash and تراي كاش/تراي موني kin too;
 * stegocash kin already read — neighbour), homework
 * نضجت في/اكتملت في تمارين الواجب كلها/matured/completed
 * in all the homework exercises completely/in allen
 * Hausaufgabenübungen gänzlich ausgereift/vollendet + ما
 * نضجتش في/ما اكتملتش في تمارين الواجب/have not matured
 * in all the homework exercises completely/nicht in allen
 * Hausaufgabenübungen gänzlich ausgereift (gereift already
 * read — swapped).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round115LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ الخطبة التدريبية كاملا', 'استلمت مبلغ الخطبة التدريبية كاملا', 'collected the training sermon amount fully', 'received the training sermon amount completely', 'Trainingsvorlesungsbeitrag vollständig bekommen', 'Trainingspredigtbeitrag vollständig bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتحفرتليش خالص', 'لسه فلوس الدرس ما اتحفرتليش خالص', 'لسه فلوس الحصة ما اتنقشتليش خالص', 'لسه فلوس الدرس ما اتنقشتليش خالص', 'session money has still not been carved for me at all', 'lesson money has still not been engraved for me at all', 'Sitzungsgeld ist bei mir noch gar nicht geschnitzt worden', 'Stundengeld ist bei mir noch gar nicht graviert worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع ستة وأربعين تمن الحصة بس', 'paid a forty-sixth of the lesson price', 'nur ein Sechsundvierzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية الندوة التدريبية', 'present from the moment the training symposium started', 'ab dem Moment des Trainingsymposiumsstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش الندوة التدريبية النهاردة خالص', 'did not attend the training symposium at all today', 'war überhaupt nicht beim heutigen Trainingsymposium']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر ترو لايف', 'حصة لايف عبر ترو لايف', 'درس مباشر عبر ترو لايف', 'درس لايف على ترو لايف', 'live lesson via trovo live', 'online lesson via trovo live app', 'Live-Stunde über Trovo Live', 'Online-Stunde über Trovo Live App']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة الأوزبكية', 'حضوري في مقر المدرسة الأوزبكية', 'face to face at the uzbek school', 'Präsenz in der usbekischen Schule', 'وجاهية في مقر المدرسة الطاجيكية', 'حضوري في مقر المدرسة الطاجيكية', 'face to face at the tajik school', 'Präsenz in der tadschikischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتنزل من جدول الحصص', 'اتنزل من الجدول', 'was taken down off the schedule', 'aus dem Stundenplan heruntergenommen worden', 'اتفصل من جدول الحصص', 'اتفصل من الجدول', 'was detached off the schedule', 'aus dem Stundenplan abgetrennt worden', 'اتنزلت من جدول الحصص', 'اتفصلت من جدول الحصص']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['محاضرة تدريبية مجانية تماما', 'خطبة تدريبية مجانية تماما', 'completely free training lecture', 'wholly free training sermon', 'völlig kostenlose Trainingsvorlesung', 'gänzlich kostenlose Trainingspredigt']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('ندوة تدريبية مجانية تماما'), 'exempted', 'neighbor ندوة تدريبية مجانية already read');

// --- 4. Suzhou tens + Grantha combining ones composite numeral kin.
const cp = (c: number) => String.fromCodePoint(c);
const NUM_CASES: Array<[string, string, string]> = [
  ['suzhou-ten grantha-one day', `〸${cp(0x11367)}/12/2026`, '2026-12-11'],
  ['suzhou-ten grantha-two day', `〸${cp(0x11368)}/12/2026`, '2026-12-12'],
  ['suzhou-ten grantha-three day', `〸${cp(0x11369)}/12/2026`, '2026-12-13'],
  ['suzhou-ten grantha-four day', `〸${cp(0x1136A)}/12/2026`, '2026-12-14'],
  ['suzhou-ten grantha-five day', `〸${cp(0x1136B)}/12/2026`, '2026-12-15'],
  ['suzhou-ten grantha-six day', `〸${cp(0x1136C)}/12/2026`, '2026-12-16'],
  ['suzhou-twenty grantha-one day', `〹${cp(0x11367)}/12/2026`, '2026-12-21'],
  ['suzhou-thirty grantha-one day', `〺${cp(0x11367)}/12/2026`, '2026-12-31'],
  ['suzhou-ten grantha-two month', `21/〸${cp(0x11368)}/2026`, '2026-12-21'],
  ['suzhou-ten grantha-one month', `21/〸${cp(0x11367)}/2026`, '2026-11-21'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`〺${cp(0x1136C)}/12/2026`), '', 'date suzhou-thirty grantha-six stays invalid');
eq(extractLessonLabelIsoDate(`حصة 〺${cp(0x1136C)}/12/2026`), '', 'label suzhou-thirty grantha-six stays invalid');
eq(normalizeDateToISO(`〸${cp(0x10142)}/12/2026`), '', 'date greek acrophonic one stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل مائة وستة شهر', '2035-10-21', 0.94],
  ['every one hundred six months', '2035-10-21', 0.94],
  ['alle einhundertsechs Monate', '2035-10-21', 0.94],
  ['كل مائة وخمسة يوم', '2027-04-05', 28.57],
  ['every one hundred five days', '2027-04-05', 28.57],
  ['alle einhundertfünf Tage', '2027-04-05', 28.57],
  ['كل واحد وأربعين سنة وست شهور', '2068-06-21', 0.2],
  ['every forty-one years and six months', '2068-06-21', 0.2],
  ['alle einundvierzig Jahre und sechs Monate', '2068-06-21', 0.2],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['عوائد بيع الأناشيد', 'anthem sales revenue', 'Einnahmen aus Verkauf von Hymnen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['تكاليف شراء الخرز', 'bead purchase costs', 'Ausgaben für Perlenanschaffung'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your tricash number here', 'write your tricash number here', 'add your tricash number please', 'tricash nummer hier eintragen', 'سجل رقم تراي كاش هنا', 'ضيف رقم تراي كاش لو سمحت', 'سجل رقم ترايكاش هنا', 'ضيف رقم ترايكاش لو سمحت', 'tricash number goes here', 'type your tri cash number here', 'write your tri cash number here', 'add your tri cash number please', 'tri cash nummer hier eintragen', 'tri cash number goes here', 'type your tri money number here', 'write your tri money number here', 'add your tri money number please', 'tri money nummer hier eintragen', 'سجل رقم تراي موني هنا', 'ضيف رقم تراي موني لو سمحت', 'tri money number goes here']) {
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
for (const hw of ['نضجت في تمارين الواجب كلها', 'اكتملت في تمارين الواجب كلها', 'matured in all the homework exercises completely', 'completed in all the homework exercises completely', 'in allen Hausaufgabenübungen gänzlich ausgereift', 'in allen Hausaufgabenübungen gänzlich vollendet']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما نضجتش في تمارين الواجب', 'ما اكتملتش في تمارين الواجب', 'have not matured in all the homework exercises completely', 'nicht in allen Hausaufgabenübungen gänzlich ausgereift']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R114/R113 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ الندوة التدريبية كاملا'), 'paid', 'neighbor R114 paid');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التدريبي كاملا'), 'paid', 'neighbor R113 paid');
eq(normalizeRecordedToken('قبضت مبلغ المحاضرة التدريبية كاملا'), 'paid', 'neighbor محاضرة amount already read');
eq(normalizeRecordedToken('collected the training lecture amount fully'), 'paid', 'neighbor lecture amount already read');
eq(normalizeRecordedToken('ندوة تدريبية مجانية تماما'), 'exempted', 'neighbor R114 exempt');
eq(normalizeRecordedToken('حلقة تدريبية مجانية تماما'), 'exempted', 'neighbor R113 exempt');
eq(normalizeRecordedToken('درس لايف عبر فيميو لايف'), 'online', 'neighbor R114 online');
eq(normalizeRecordedToken('درس لايف عبر روبوسو'), 'online', 'neighbor R113 online');
eq(normalizeRecordedToken('اتراجع من جدول الحصص'), 'cancelled', 'neighbor R114 cancelled');
eq(normalizeRecordedToken('اتقدم من جدول الحصص'), 'cancelled', 'neighbor R113 cancelled');
eq(normalizeRecordedToken('اتشطب من جدول الحصص'), 'cancelled', 'neighbor اتشطب already read');
eq(normalizeRecordedToken('اتمسح من جدول الحصص'), 'cancelled', 'neighbor اتمسح already read');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وخمسة شهر'), '2035-09-21', 'neighbor R114 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وأربعة شهر'), '2035-08-21', 'neighbor R113 frequency');
eq(normalizeDateToISO(`〸${cp(0x1241E)}/12/2026`), '2026-12-11', 'neighbor R114 suzhou geshu numerals');
eq(extractLessonLabelIsoDate(`حصة 〸${cp(0x1241E)}/12/2026`), '2026-12-11', 'neighbor R114 suzhou geshu label');
eq(normalizeDateToISO(`〸${cp(0x10881)}/12/2026`), '2026-12-11', 'neighbor R113 suzhou nabataean numerals');
eq(extractLessonLabelIsoDate(`حصة 〸${cp(0x10881)}/12/2026`), '2026-12-11', 'neighbor R113 suzhou nabataean label');
eq(buildPaymentMethodLines({ instaPayId: 'type your stegocash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R114 stegocash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your brontocash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R113 brontocash placeholder suppressed');
eq(cardHw('ازدهرت في تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R114 homework');
eq(cardHw('توهجت في تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R113 homework');
eq(cardHw('in allen Hausaufgabenübungen gänzlich gereift').homeworkPctLabel, '100%', 'neighbor gereift already read');
eq(getSignedTransactionAmount({ type: 'عوائد بيع الأغاني', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R114 finance');
eq(getSignedTransactionAmount({ type: 'عوائد بيع البودكاست', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R113 finance');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء المسامير', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor مسامير already read');

console.log(`review23Round115LessonsMoney: ${n} assertions passed`);
