/** Review23 round128 LESSONS/MONEY.
 * Fresh beyond R127 (checklist R126+R127 deduped; every
 * group probe-failed before the fix, already-read forms
 * swapped out): قبضت/استلمت مبلغ الملتقى/المنتدى
 * التدريبي بالكامل kin variants re-billed (قبضت/استلمت
 * مبلغ الملتقى/المنتدى التدريبي بالكامل, collected/
 * received the training forum/meeting amount in full,
 * Trainingsforumbeitrag/Trainingstreffenbeitrag komplett
 * bekommen fresh; كاملا/fully/completely/vollständig
 * already read — swapped), لسه فلوس الحصة ما
 * اتشعلليش/ما اتضوالليش خالص kin owing (لسه فلوس
 * الحصة/الدرس ما اتشعلليش/ما اتضوالليش خالص, session+
 * lesson money has still not shone forth/gleamed forth
 * for me at all, Sitzungsgeld ist bei mir noch gar
 * nicht aufgestrahlt/Stundengeld noch gar nicht
 * aufgeflammt worden fresh; اتسطع/اتشعشع/radiated/
 * beamed/aufgeflackert already read — swapped), دفع
 * تسعة وخمسين تمن الحصة بس/paid a fifty-ninth of the
 * lesson price/nur ein Neunundfünfzigstel des
 * Stundenpreises bezahlt partial, حضر من لحظة بداية
 * الملتقى/المنتدى التدريبي + حضر بداية الملتقى
 * التدريبي/present from the moment the training
 * forum/meeting started/ab dem Moment des
 * Trainingsforumstarts/Trainingstreffenstarts anwesend
 * present, ما حضرش الملتقى/المنتدى التدريبي النهاردة
 * خالص/did not attend the training forum/meeting at
 * all today/war überhaupt nicht bei dem heutigen
 * Trainingsforum/Trainingstreffen absent, درس لايف عبر
 * تروفو variants (حصة لايف عبر/درس مباشر عبر/درس لايف
 * على تروفو, live/online lesson via trovo/trovo app,
 * Live-/Online-Stunde über Trovo/Trovo App) platform
 * (كيك/kick already read — neighbour), وجاهية/حضوري في
 * مقر المدرسة الفيجية/الساموية, face to face at the
 * fijian/samoan school, Präsenz in der
 * fidschianischen/samoanischen Schule offline (Arabic
 * النيبالية EN/DE already read, البوتانية/المالديفية
 * already read — swapped), اتركن/اتهمش من جدول الحصص
 * cancelled (اتركن/اتركنت/اتهمش/اتهمشت من الجدول/was
 * sidelined/shelved off the schedule/aus dem
 * Stundenplan weggeräumt/weggelegt worden fresh;
 * اتنطر/اتقذف/flung/hurled already read — swapped),
 * ملتقى/منتدى تدريبي مجاني بالكامل, completely/wholly
 * free training gathering/forum, völlig kostenloses
 * Trainingstreffen/gänzlich kostenloses Trainingsforum
 * exempt (مجاني تماما Arabic already read — swapped),
 * uncovered numeral kin next after Mende Kikakui:
 * Indic Siyaq tens (U+1EC7A-1EC7C = 10/20/30) + Indic
 * Siyaq ones (U+1EC71-1EC79 = 1-9) composites (date
 * dropped the tens to 01/02/06, month read '';
 * standalone tens/ones already read), thirty+six
 * out-of-range, Greek acrophonic one, Roman Ⅻ and
 * fraction glyphs stay invalid — Roman/acrophonic
 * non-positional ruled, fraction partial stays
 * partial), كل مائة وتسعة عشر شهر/مائة وثمانية عشر
 * يوم/أربعة وخمسين سنة وست شهور frequencies advancing
 * monthly (كل مائة وثمانية عشر شهر already read —
 * neighbour), finance categories (عوائد بيع روايات
 * الغموض/mystery novel sales revenue/Einnahmen aus
 * Verkauf von Detektivromanen income, تكاليف شراء
 * مشابك الورق/paper clip purchase costs/Ausgaben für
 * Büroklammeranschaffung expense) signing 0 (عوائد بيع
 * روايات الإثارة already read, تكاليف شراء المشابك/
 * Kriminalromanen already signed — swapped), joined
 * hexadecacash/hexadeca-money placeholders reaching
 * parents (spaced hexadeca cash and هيكساديكا كاش/
 * هيكساديكا موني kin too; pentadecacash kin already
 * read — neighbour), homework أتقنت تطبيق/أحسنت تطبيق
 * تمارين الواجب كلها/mastered/perfected applying all
 * the homework exercises completely/in allen
 * Hausaufgabenübungen gänzlich geprunkt/gefunkelt + ما
 * أتقنتش تطبيق/ما أحسنتش تطبيق تمارين الواجب/have not
 * mastered applying all the homework exercises
 * completely/nicht in allen Hausaufgabenübungen
 * gänzlich geprunkt (أتقنت تنفيذ/mastered executing/
 * exzelliert also read — أتقنت تطبيق taken as the
 * fresh form; brilliert/triumphiert already read —
 * swapped).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round128LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ الملتقى التدريبي بالكامل', 'استلمت مبلغ الملتقى التدريبي بالكامل', 'قبضت مبلغ المنتدى التدريبي بالكامل', 'استلمت مبلغ المنتدى التدريبي بالكامل', 'collected the training forum amount in full', 'received the training forum amount in full', 'collected the training meeting amount in full', 'received the training meeting amount in full', 'Trainingsforumbeitrag komplett bekommen', 'Trainingstreffenbeitrag komplett bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتشعلليش خالص', 'لسه فلوس الدرس ما اتشعلليش خالص', 'لسه فلوس الحصة ما اتضوالليش خالص', 'لسه فلوس الدرس ما اتضوالليش خالص', 'session money has still not shone forth for me at all', 'lesson money has still not gleamed forth for me at all', 'Sitzungsgeld ist bei mir noch gar nicht aufgestrahlt worden', 'Stundengeld ist bei mir noch gar nicht aufgeflammt worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع تسعة وخمسين تمن الحصة بس', 'paid a fifty-ninth of the lesson price', 'nur ein Neunundfünfzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية الملتقى التدريبي', 'حضر من لحظة بداية المنتدى التدريبي', 'حضر بداية الملتقى التدريبي', 'present from the moment the training forum started', 'present from the moment the training meeting started', 'ab dem Moment des Trainingsforumstarts anwesend', 'ab dem Moment des Trainingstreffenstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش الملتقى التدريبي النهاردة خالص', 'ما حضرش المنتدى التدريبي النهاردة خالص', 'did not attend the training forum at all today', 'did not attend the training meeting at all today', 'war überhaupt nicht bei dem heutigen Trainingsforum', 'war überhaupt nicht bei dem heutigen Trainingstreffen']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر تروفو', 'حصة لايف عبر تروفو', 'درس مباشر عبر تروفو', 'درس لايف على تروفو', 'live lesson via trovo', 'online lesson via trovo app', 'Live-Stunde über Trovo', 'Online-Stunde über Trovo App']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة الفيجية', 'حضوري في مقر المدرسة الفيجية', 'face to face at the fijian school', 'Präsenz in der fidschianischen Schule', 'وجاهية في مقر المدرسة الساموية', 'حضوري في مقر المدرسة الساموية', 'face to face at the samoan school', 'Präsenz in der samoanischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتركن من جدول الحصص', 'اتركن من الجدول', 'was sidelined off the schedule', 'aus dem Stundenplan weggeräumt worden', 'اتهمش من جدول الحصص', 'اتهمش من الجدول', 'was shelved off the schedule', 'aus dem Stundenplan weggelegt worden', 'اتركنت من جدول الحصص', 'اتهمشت من جدول الحصص']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['ملتقى تدريبي مجاني بالكامل', 'منتدى تدريبي مجاني بالكامل', 'completely free training gathering', 'wholly free training forum', 'völlig kostenloses Trainingstreffen', 'gänzlich kostenloses Trainingsforum']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('ملتقى تدريبي مجاني تماما'), 'exempted', 'neighbor ملتقى تدريبي مجاني تماما already read');
eq(normalizeRecordedToken('درس لايف عبر كيك'), 'online', 'neighbor كيك already read (swapped)');
eq(normalizeRecordedToken('اتنطر من جدول الحصص'), 'cancelled', 'neighbor اتنطر already read (swapped)');

// --- 4. Indic Siyaq tens + ones composite numeral kin.
const cp = (c: number) => String.fromCodePoint(c);
const NUM_CASES: Array<[string, string, string]> = [
  ['siyaq-ten siyaq-one day', `${cp(0x1EC7A)}${cp(0x1EC71)}/12/2026`, '2026-12-11'],
  ['siyaq-ten siyaq-two day', `${cp(0x1EC7A)}${cp(0x1EC72)}/12/2026`, '2026-12-12'],
  ['siyaq-ten siyaq-three day', `${cp(0x1EC7A)}${cp(0x1EC73)}/12/2026`, '2026-12-13'],
  ['siyaq-ten siyaq-four day', `${cp(0x1EC7A)}${cp(0x1EC74)}/12/2026`, '2026-12-14'],
  ['siyaq-ten siyaq-five day', `${cp(0x1EC7A)}${cp(0x1EC75)}/12/2026`, '2026-12-15'],
  ['siyaq-ten siyaq-six day', `${cp(0x1EC7A)}${cp(0x1EC76)}/12/2026`, '2026-12-16'],
  ['siyaq-twenty siyaq-one day', `${cp(0x1EC7B)}${cp(0x1EC71)}/12/2026`, '2026-12-21'],
  ['siyaq-thirty siyaq-one day', `${cp(0x1EC7C)}${cp(0x1EC71)}/12/2026`, '2026-12-31'],
  ['siyaq-ten siyaq-two month', `21/${cp(0x1EC7A)}${cp(0x1EC72)}/2026`, '2026-12-21'],
  ['siyaq-ten siyaq-one month', `21/${cp(0x1EC7A)}${cp(0x1EC71)}/2026`, '2026-11-21'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${cp(0x1EC7C)}${cp(0x1EC76)}/12/2026`), '', 'date siyaq-thirty siyaq-six stays invalid');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x1EC7C)}${cp(0x1EC76)}/12/2026`), '', 'label siyaq-thirty siyaq-six stays invalid');
eq(normalizeDateToISO(`〸${cp(0x10142)}/12/2026`), '', 'date greek acrophonic one stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل مائة وتسعة عشر شهر', '2036-11-21', 0.84],
  ['every one hundred nineteen months', '2036-11-21', 0.84],
  ['alle einhundertneunzehn Monate', '2036-11-21', 0.84],
  ['كل مائة وثمانية عشر يوم', '2027-04-18', 25.42],
  ['every one hundred eighteen days', '2027-04-18', 25.42],
  ['alle einhundertachtzehn Tage', '2027-04-18', 25.42],
  ['كل أربعة وخمسين سنة وست شهور', '2081-06-21', 0.15],
  ['every fifty-four years and six months', '2081-06-21', 0.15],
  ['alle vierundfünfzig Jahre und sechs Monate', '2081-06-21', 0.15],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['عوائد بيع روايات الغموض', 'mystery novel sales revenue', 'Einnahmen aus Verkauf von Detektivromanen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['تكاليف شراء مشابك الورق', 'paper clip purchase costs', 'Ausgaben für Büroklammeranschaffung'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات الإثارة', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor روايات إثارة already read');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء المشابك', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor مشابك already signed (swapped)');

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your hexadecacash number here', 'write your hexadecacash number here', 'add your hexadecacash number please', 'hexadecacash nummer hier eintragen', 'سجل رقم هيكساديكا كاش هنا', 'ضيف رقم هيكساديكا كاش لو سمحت', 'سجل رقم هيكساديكاكاش هنا', 'ضيف رقم هيكساديكاكاش لو سمحت', 'hexadecacash number goes here', 'type your hexadeca cash number here', 'write your hexadeca cash number here', 'add your hexadeca cash number please', 'hexadeca cash nummer hier eintragen', 'hexadeca cash number goes here', 'type your hexadeca money number here', 'write your hexadeca money number here', 'add your hexadeca money number please', 'hexadeca money nummer hier eintragen', 'سجل رقم هيكساديكا موني هنا', 'ضيف رقم هيكساديكا موني لو سمحت', 'hexadeca money number goes here']) {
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
for (const hw of ['أتقنت تطبيق تمارين الواجب كلها', 'أحسنت تطبيق تمارين الواجب كلها', 'mastered applying all the homework exercises completely', 'perfected applying all the homework exercises completely', 'in allen Hausaufgabenübungen gänzlich geprunkt', 'in allen Hausaufgabenübungen gänzlich gefunkelt']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أتقنتش تطبيق تمارين الواجب', 'ما أحسنتش تطبيق تمارين الواجب', 'have not mastered applying all the homework exercises completely', 'nicht in allen Hausaufgabenübungen gänzlich geprunkt']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R127/R126 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ الندوة التأهيلية كاملا'), 'paid', 'neighbor R127 paid');
eq(normalizeRecordedToken('قبضت مبلغ المؤتمر التربوي كاملا'), 'paid', 'neighbor R126 paid');
eq(normalizeRecordedToken('قبضت مبلغ الملتقى التدريبي كاملا'), 'paid', 'neighbor ملتقى تدريبي كاملا already read');
eq(normalizeRecordedToken('ندوة تأهيلية مجانية تماما'), 'exempted', 'neighbor R127 exempt');
eq(normalizeRecordedToken('مؤتمر تربوي مجاني تماما'), 'exempted', 'neighbor R126 exempt');
eq(normalizeRecordedToken('درس لايف عبر فيميو'), 'online', 'neighbor R127 online');
eq(normalizeRecordedToken('درس لايف عبر أوديسي'), 'online', 'neighbor R126 online');
eq(normalizeRecordedToken('اتزق من جدول الحصص'), 'cancelled', 'neighbor R127 cancelled');
eq(normalizeRecordedToken('اتجرجر من جدول الحصص'), 'cancelled', 'neighbor R126 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وثمانية عشر شهر'), '2036-10-21', 'neighbor R127 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وسبعة عشر شهر'), '2036-09-21', 'neighbor R126 frequency');
const TEENS = cp(0x1E8D0), MD = (d: number) => cp(0x1E8C6 + d);
eq(normalizeDateToISO(`${MD(1)}${TEENS}/12/2026`), '2026-12-11', 'neighbor R127 mende numerals');
eq(extractLessonLabelIsoDate(`حصة ${MD(1)}${TEENS}/12/2026`), '2026-12-11', 'neighbor R127 mende label');
eq(normalizeDateToISO(`${cp(0x10E69)}${cp(0x10E60)}/12/2026`), '2026-12-11', 'neighbor R126 rumi numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x10E69)}${cp(0x10E60)}/12/2026`), '2026-12-11', 'neighbor R126 rumi label');
eq(buildPaymentMethodLines({ instaPayId: 'type your pentadecacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R127 pentadecacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your tetradecacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R126 tetradecacash placeholder suppressed');
eq(cardHw('أتقنت تنفيذ تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R127 homework');
eq(cardHw('أتقنت أداء تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R126 homework');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات الإثارة', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R127 finance');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات الخيال العلمي', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R126 finance');

console.log(`review23Round128LessonsMoney: ${n} assertions passed`);
