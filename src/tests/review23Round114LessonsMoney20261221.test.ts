/** Review23 round114 LESSONS/MONEY.
 * Fresh beyond R113: قبضت مبلغ التجمع/اللقاء التدريبي
 * كاملا kin variants re-billed (قبضت/استلمت مبلغ الندوة
 * التدريبية/الجلسة التدريبية كاملا, collected/received
 * the training symposium/seminar amount fully/completely,
 * Trainingsymposiums-/Trainingseminarbeitrag vollständig
 * bekommen fresh; قبضت مبلغ الملتقى/الورشة/المؤتمر
 * التدريبي and received the training forum amount already
 * read — swapped), لسه فلوس الحصة ما اتفحصتليش/ما
 * اتفتشتليش خالص kin owing (لسه فلوس الحصة/الدرس ما
 * اتعاينتليش/ما اتنقبتليش خالص, session+lesson money has
 * still not been sampled/prospected for me at all,
 * Sitzungs-+Stundengeld ist bei mir noch gar nicht
 * bemustert/geschürft worden fresh), دفع خمسة وأربعين تمن
 * الحصة بس/paid a forty-fifth of the lesson price/nur
 * ein Fünfundvierzigstel des Stundenpreises bezahlt
 * partial, حضر من لحظة بداية الحلقة التدريبية/present
 * from the moment the training circle started/ab dem
 * Moment des Trainingskreisstarts anwesend present, ما
 * حضرش الحلقة التدريبية النهاردة خالص/did not attend
 * the training circle at all today/war überhaupt nicht
 * beim heutigen Trainingskreis absent, درس لايف عبر فيميو
 * لايف variants (حصة لايف عبر/درس مباشر عبر/درس لايف على
 * فيميو لايف, live/online lesson via vimeo live/vimeo
 * live app, Live-/Online-Stunde über Vimeo Live/Vimeo
 * Live App) platform (روبوسو/Roposo already read —
 * neighbour), وجاهية/حضوري في مقر المدرسة الأذربيجانية/
 * الكازاخية, face to face at the azerbaijani/kazakh
 * school, Präsenz in der aserbaidschanischen/kasachischen
 * Schule offline, اتراجع/اتحول من جدول الحصص cancelled
 * (اتراجع/اتراجعت/اتحول/اتحولت من الجدول/was pulled
 * back/transferred off the schedule/aus dem Stundenplan
 * zurückgenommen/übertragen worden fresh; اتأخرت من جدول
 * الحصص and was withdrawn off the schedule already read
 * — swapped), ندوة/لقاء تدريبي مجاني تماما/completely/
 * wholly free training symposium/meeting, völlig/
 * gänzlich kostenloses Trainingssymposium/-treffen
 * exempt (ملتقى تدريبي مجاني تماما already read —
 * swapped), uncovered numeral kin: Suzhou tens +
 * cuneiform-variant (geshu/sharu/buru/ban2/eshe3)/tally
 * ones composites (date read right, label dropped the
 * tens to 01/02/05), 〺+geshu-five out-of-range, Greek
 * acrophonic one, Roman Ⅻ and fraction glyphs stay
 * invalid — Roman/acrophonic non-positional ruled,
 * fraction partial stays partial), كل مائة وخمسة شهر/
 * مائة وأربعة يوم/أربعين سنة وست شهور frequencies
 * advancing monthly (كل مائة وأربعة شهر already read —
 * neighbour), finance categories (عوائد بيع الأغاني/song
 * sales revenue/Einnahmen aus Verkauf von Liedern
 * income, تكاليف شراء الخوابير/dowel purchase costs/
 * Ausgaben für Dübelanschaffung expense) signing 0,
 * joined stegocash/stego-money placeholders reaching
 * parents (spaced stego cash and ستيجو كاش/ستيجو موني
 * kin too; brontocash kin already read — neighbour),
 * homework ازدهرت في/أينعت في تمارين الواجب كلها/
 * flourished/ripened in all the homework exercises
 * completely/in allen Hausaufgabenübungen gänzlich
 * aufgeblüht/gereift + ما ازدهرتش في/ما أينعتش في تمارين
 * الواجب/have not flourished in all the homework
 * exercises completely/nicht in allen
 * Hausaufgabenübungen gänzlich aufgeblüht (geleuchtet/
 * geflammt already read — swapped).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round114LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ الندوة التدريبية كاملا', 'استلمت مبلغ الندوة التدريبية كاملا', 'قبضت مبلغ الجلسة التدريبية كاملا', 'استلمت مبلغ الجلسة التدريبية كاملا', 'collected the training symposium amount fully', 'received the training symposium amount completely', 'collected the training seminar amount fully', 'received the training seminar amount completely', 'Trainingsymposiumsbeitrag vollständig bekommen', 'Trainingseminarbeitrag vollständig bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتعاينتليش خالص', 'لسه فلوس الدرس ما اتعاينتليش خالص', 'لسه فلوس الحصة ما اتنقبتليش خالص', 'لسه فلوس الدرس ما اتنقبتليش خالص', 'session money has still not been sampled for me at all', 'lesson money has still not been prospected for me at all', 'Sitzungsgeld ist bei mir noch gar nicht bemustert worden', 'Stundengeld ist bei mir noch gar nicht geschürft worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع خمسة وأربعين تمن الحصة بس', 'paid a forty-fifth of the lesson price', 'nur ein Fünfundvierzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية الحلقة التدريبية', 'present from the moment the training circle started', 'ab dem Moment des Trainingskreisstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش الحلقة التدريبية النهاردة خالص', 'did not attend the training circle at all today', 'war überhaupt nicht beim heutigen Trainingskreis']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر فيميو لايف', 'حصة لايف عبر فيميو لايف', 'درس مباشر عبر فيميو لايف', 'درس لايف على فيميو لايف', 'live lesson via vimeo live', 'online lesson via vimeo live app', 'Live-Stunde über Vimeo Live', 'Online-Stunde über Vimeo Live App']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة الأذربيجانية', 'حضوري في مقر المدرسة الأذربيجانية', 'face to face at the azerbaijani school', 'Präsenz in der aserbaidschanischen Schule', 'وجاهية في مقر المدرسة الكازاخية', 'حضوري في مقر المدرسة الكازاخية', 'face to face at the kazakh school', 'Präsenz in der kasachischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتراجع من جدول الحصص', 'اتراجع من الجدول', 'was pulled back off the schedule', 'aus dem Stundenplan zurückgenommen worden', 'اتحول من جدول الحصص', 'اتحول من الجدول', 'was transferred off the schedule', 'aus dem Stundenplan übertragen worden', 'اتراجعت من جدول الحصص', 'اتحولت من جدول الحصص']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['ندوة تدريبية مجانية تماما', 'لقاء تدريبي مجاني تماما', 'completely free training symposium', 'wholly free training meeting', 'völlig kostenloses Trainingssymposium', 'gänzlich kostenloses Trainingstreffen']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('ملتقى تدريبي مجاني تماما'), 'exempted', 'neighbor ملتقى تدريبي مجاني already read');

// --- 4. Suzhou tens + cuneiform-variant/tally ones composite numeral kin.
const cp = (c: number) => String.fromCodePoint(c);
const NUM_CASES: Array<[string, string, string]> = [
  ['suzhou-ten geshu-one day', `〸${cp(0x1241E)}/12/2026`, '2026-12-11'],
  ['suzhou-ten sharu-one day', `〸${cp(0x1242C)}/12/2026`, '2026-12-11'],
  ['suzhou-ten buru-one day', `〸${cp(0x12434)}/12/2026`, '2026-12-11'],
  ['suzhou-ten ban2-one day', `〸${cp(0x1244F)}/12/2026`, '2026-12-11'],
  ['suzhou-ten eshe3-one day', `〸${cp(0x12458)}/12/2026`, '2026-12-11'],
  ['suzhou-ten tally-one day', `〸${cp(0x1D377)}/12/2026`, '2026-12-11'],
  ['suzhou-ten geshu-two day', `〸${cp(0x1241F)}/12/2026`, '2026-12-12'],
  ['suzhou-ten tally-five day', `〸${cp(0x1D378)}/12/2026`, '2026-12-15'],
  ['suzhou-twenty sharu-one day', `〹${cp(0x1242C)}/12/2026`, '2026-12-21'],
  ['suzhou-thirty buru-one day', `〺${cp(0x12434)}/12/2026`, '2026-12-31'],
  ['suzhou-ten ban2-two month', `21/〸${cp(0x12450)}/2026`, '2026-12-21'],
  ['suzhou-ten eshe3-one month', `21/〸${cp(0x12458)}/2026`, '2026-11-21'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`〺${cp(0x12422)}/12/2026`), '', 'date suzhou-thirty geshu-five stays invalid');
eq(extractLessonLabelIsoDate(`حصة 〺${cp(0x12422)}/12/2026`), '', 'label suzhou-thirty geshu-five stays invalid');
eq(normalizeDateToISO(`〸${cp(0x10142)}/12/2026`), '', 'date greek acrophonic one stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل مائة وخمسة شهر', '2035-09-21', 0.95],
  ['every one hundred five months', '2035-09-21', 0.95],
  ['alle einhundertfünf Monate', '2035-09-21', 0.95],
  ['كل مائة وأربعة يوم', '2027-04-04', 28.85],
  ['every one hundred four days', '2027-04-04', 28.85],
  ['alle einhundertvier Tage', '2027-04-04', 28.85],
  ['كل أربعين سنة وست شهور', '2067-06-21', 0.21],
  ['every forty years and six months', '2067-06-21', 0.21],
  ['alle vierzig Jahre und sechs Monate', '2067-06-21', 0.21],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['عوائد بيع الأغاني', 'song sales revenue', 'Einnahmen aus Verkauf von Liedern'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['تكاليف شراء الخوابير', 'dowel purchase costs', 'Ausgaben für Dübelanschaffung'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your stegocash number here', 'write your stegocash number here', 'add your stegocash number please', 'stegocash nummer hier eintragen', 'سجل رقم ستيجو كاش هنا', 'ضيف رقم ستيجو كاش لو سمحت', 'سجل رقم ستيجوكاش هنا', 'ضيف رقم ستيجوكاش لو سمحت', 'stegocash number goes here', 'type your stego cash number here', 'write your stego cash number here', 'add your stego cash number please', 'stego cash nummer hier eintragen', 'stego cash number goes here', 'type your stego money number here', 'write your stego money number here', 'add your stego money number please', 'stego money nummer hier eintragen', 'سجل رقم ستيجو موني هنا', 'ضيف رقم ستيجو موني لو سمحت', 'stego money number goes here']) {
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
for (const hw of ['ازدهرت في تمارين الواجب كلها', 'أينعت في تمارين الواجب كلها', 'flourished in all the homework exercises completely', 'ripened in all the homework exercises completely', 'in allen Hausaufgabenübungen gänzlich aufgeblüht', 'in allen Hausaufgabenübungen gänzlich gereift']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما ازدهرتش في تمارين الواجب', 'ما أينعتش في تمارين الواجب', 'have not flourished in all the homework exercises completely', 'nicht in allen Hausaufgabenübungen gänzlich aufgeblüht']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R113/R112 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ التجمع التدريبي كاملا'), 'paid', 'neighbor R113 paid');
eq(normalizeRecordedToken('قبضت مبلغ الحلقة التدريبية كاملا'), 'paid', 'neighbor R112 paid');
eq(normalizeRecordedToken('قبضت مبلغ الملتقى التدريبي كاملا'), 'paid', 'neighbor ملتقى amount already read');
eq(normalizeRecordedToken('حلقة تدريبية مجانية تماما'), 'exempted', 'neighbor R113 exempt');
eq(normalizeRecordedToken('قمة تدريبية مجانية تماما'), 'exempted', 'neighbor R112 exempt');
eq(normalizeRecordedToken('درس لايف عبر روبوسو'), 'online', 'neighbor R113 online');
eq(normalizeRecordedToken('درس لايف عبر تشينجاري'), 'online', 'neighbor R112 online');
eq(normalizeRecordedToken('اتقدم من جدول الحصص'), 'cancelled', 'neighbor R113 cancelled');
eq(normalizeRecordedToken('اتأجل من جدول الحصص'), 'cancelled', 'neighbor R112 cancelled');
eq(normalizeRecordedToken('اتأخرت من جدول الحصص'), 'cancelled', 'neighbor اتأخرت already read');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وأربعة شهر'), '2035-08-21', 'neighbor R113 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وتلاتة شهر'), '2035-07-21', 'neighbor R112 frequency');
eq(normalizeDateToISO(`〸${cp(0x10881)}/12/2026`), '2026-12-11', 'neighbor R113 suzhou nabataean numerals');
eq(extractLessonLabelIsoDate(`حصة 〸${cp(0x10881)}/12/2026`), '2026-12-11', 'neighbor R113 suzhou nabataean label');
eq(normalizeDateToISO(`〸${cp(0x10501)}/12/2026`), '2026-12-11', 'neighbor R112 suzhou elbasan numerals');
eq(extractLessonLabelIsoDate(`حصة 〸${cp(0x10501)}/12/2026`), '2026-12-11', 'neighbor R112 suzhou elbasan label');
eq(buildPaymentMethodLines({ instaPayId: 'type your brontocash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R113 brontocash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your quettacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R112 quettacash placeholder suppressed');
eq(cardHw('توهجت في تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R113 homework');
eq(cardHw('لمعت في تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R112 homework');
eq(cardHw('in allen Hausaufgabenübungen gänzlich geleuchtet').homeworkPctLabel, '100%', 'neighbor geleuchtet already read');
eq(cardHw('in allen Hausaufgabenübungen gänzlich geflammt').homeworkPctLabel, '100%', 'neighbor geflammt already read');
eq(getSignedTransactionAmount({ type: 'عوائد بيع البودكاست', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R113 finance');
eq(getSignedTransactionAmount({ type: 'عوائد بيع الكتب الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R112 finance');

console.log(`review23Round114LessonsMoney: ${n} assertions passed`);
