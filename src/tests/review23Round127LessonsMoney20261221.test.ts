/** Review23 round127 LESSONS/MONEY.
 * Fresh beyond R126 (checklist R125+R126 deduped; every
 * group probe-failed before the fix, already-read forms
 * swapped out): قبضت/استلمت مبلغ الندوة/المحاضرة
 * التأهيلية كاملا kin variants re-billed (قبضت/استلمت
 * مبلغ الندوة/المحاضرة التأهيلية كاملا, collected/
 * received the preparatory seminar/lecture amount
 * fully/completely, Vorbereitungsseminarbeitrag/
 * Vorbereitungsvorlesungsbeitrag vollständig bekommen
 * fresh), لسه فلوس الحصة ما اتلألأليش/ما اتومضليش
 * خالص kin owing (لسه فلوس الحصة/الدرس ما اتلألأليش/
 * ما اتومضليش خالص, session+lesson money has still
 * not scintillated/coruscated for me at all,
 * Sitzungsgeld ist bei mir noch gar nicht
 * aufgeglommen/Stundengeld noch gar nicht
 * aufgeleuchtet worden fresh; اتنور/اتضوى/glowed/
 * gleamed/aufgeblitzt already read — swapped), دفع
 * تمانية/ثمانية وخمسين تمن الحصة بس/paid a
 * fifty-eighth of the lesson price/nur ein
 * Achtundfünfzigstel des Stundenpreises bezahlt
 * partial, حضر من لحظة بداية الندوة/المحاضرة
 * التأهيلية + حضر بداية الندوة التأهيلية/present from
 * the moment the preparatory seminar/lecture started/
 * ab dem Moment des Vorbereitungsseminarstarts/
 * Vorbereitungsvorlesungsstarts anwesend present, ما
 * حضرش الندوة/المحاضرة التأهيلية النهاردة خالص/did
 * not attend the preparatory seminar/lecture at all
 * today/war überhaupt nicht bei dem heutigen
 * Vorbereitungsseminar/bei der heutigen
 * Vorbereitungsvorlesung absent, درس لايف عبر فيميو
 * variants (حصة لايف عبر/درس مباشر عبر/درس لايف على
 * فيميو, live/online lesson via vimeo/vimeo app,
 * Live-/Online-Stunde über Vimeo/Vimeo App) platform
 * (أوديسي/odysee already read — neighbour), وجاهية/
 * حضوري في مقر المدرسة الأفغانية/التيمورية, face to
 * face at the afghan/timorese school, Präsenz in der
 * afghanischen/timoresischen Schule offline (Arabic
 * البنغلاديشية/الباكستانية already read — swapped),
 * اتزق/اتدفش من جدول الحصص cancelled (اتزق/اتزقت/
 * اتدفش/اتدفشت من الجدول/was shoved/nudged off the
 * schedule/aus dem Stundenplan weggeschubst/
 * weggestoßen worden fresh; اتجرجر/اتسحل/dragged/
 * hauled already read — swapped), ندوة تأهيلية
 * مجانية تماما/محاضرة تأهيلية مجانية تماما,
 * completely/wholly free preparatory seminar/lecture,
 * völlig kostenloses Vorbereitungsseminar/gänzlich
 * kostenlose Vorbereitungsvorlesung exempt, uncovered
 * numeral kin next after Rumi: Mende Kikakui digit +
 * combining teens (U+1E8D0 = +10) and digit +
 * combining tens (U+1E8D1 = x10) + digit composites
 * (date read '', label dropped the tens to 01/06,
 * month read ''; standalone digits already read),
 * thirty+six out-of-range, Greek acrophonic one,
 * Roman Ⅻ and fraction glyphs stay invalid —
 * Roman/acrophonic non-positional ruled, fraction
 * partial stays partial), كل مائة وثمانية عشر شهر/
 * مائة وسبعة عشر يوم/ثلاثة وخمسين سنة وست شهور
 * frequencies advancing monthly (كل مائة وسبعة عشر
 * شهر already read — neighbour), finance categories
 * (عوائد بيع روايات الإثارة/thriller novel sales
 * revenue/Einnahmen aus Verkauf von Thrillerromanen
 * income, تكاليف شراء الدانتيل/lace purchase costs/
 * Ausgaben für Spitzenanschaffung expense) signing 0
 * (عوائد بيع روايات الخيال العلمي already read,
 * تكاليف شراء السوست already signed — swapped),
 * joined pentadecacash/pentadeca-money placeholders
 * reaching parents (spaced pentadeca cash and
 * بينتاديكا كاش/بينتاديكا موني kin too; tetradecacash
 * kin already read — neighbour), homework أتقنت
 * تنفيذ/أحسنت تنفيذ تمارين الواجب كلها/mastered/
 * perfected executing all the homework exercises
 * completely/in allen Hausaufgabenübungen gänzlich
 * exzelliert/gepunktet + ما أتقنتش تنفيذ/ما أحسنتش
 * تنفيذ تمارين الواجب/have not mastered executing all
 * the homework exercises completely/nicht in allen
 * Hausaufgabenübungen gänzlich exzelliert (أتقنت أداء/
 * mastered performing/obsiegt also read — أتقنت تنفيذ
 * taken as the fresh form; triumphiert/geglänzt
 * already read — swapped).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round127LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ الندوة التأهيلية كاملا', 'استلمت مبلغ الندوة التأهيلية كاملا', 'قبضت مبلغ المحاضرة التأهيلية كاملا', 'استلمت مبلغ المحاضرة التأهيلية كاملا', 'collected the preparatory seminar amount fully', 'received the preparatory seminar amount completely', 'collected the preparatory lecture amount fully', 'received the preparatory lecture amount completely', 'Vorbereitungsseminarbeitrag vollständig bekommen', 'Vorbereitungsvorlesungsbeitrag vollständig bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتلألأليش خالص', 'لسه فلوس الدرس ما اتلألأليش خالص', 'لسه فلوس الحصة ما اتومضليش خالص', 'لسه فلوس الدرس ما اتومضليش خالص', 'session money has still not scintillated for me at all', 'lesson money has still not coruscated for me at all', 'Sitzungsgeld ist bei mir noch gar nicht aufgeglommen worden', 'Stundengeld ist bei mir noch gar nicht aufgeleuchtet worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع تمانية وخمسين تمن الحصة بس', 'دفع ثمانية وخمسين تمن الحصة بس', 'paid a fifty-eighth of the lesson price', 'nur ein Achtundfünfzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية الندوة التأهيلية', 'حضر من لحظة بداية المحاضرة التأهيلية', 'حضر بداية الندوة التأهيلية', 'present from the moment the preparatory seminar started', 'present from the moment the preparatory lecture started', 'ab dem Moment des Vorbereitungsseminarstarts anwesend', 'ab dem Moment des Vorbereitungsvorlesungsstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش الندوة التأهيلية النهاردة خالص', 'ما حضرش المحاضرة التأهيلية النهاردة خالص', 'did not attend the preparatory seminar at all today', 'did not attend the preparatory lecture at all today', 'war überhaupt nicht bei dem heutigen Vorbereitungsseminar', 'war überhaupt nicht bei der heutigen Vorbereitungsvorlesung']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر فيميو', 'حصة لايف عبر فيميو', 'درس مباشر عبر فيميو', 'درس لايف على فيميو', 'live lesson via vimeo', 'online lesson via vimeo app', 'Live-Stunde über Vimeo', 'Online-Stunde über Vimeo App']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة الأفغانية', 'حضوري في مقر المدرسة الأفغانية', 'face to face at the afghan school', 'Präsenz in der afghanischen Schule', 'وجاهية في مقر المدرسة التيمورية', 'حضوري في مقر المدرسة التيمورية', 'face to face at the timorese school', 'Präsenz in der timoresischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتزق من جدول الحصص', 'اتزق من الجدول', 'was shoved off the schedule', 'aus dem Stundenplan weggeschubst worden', 'اتدفش من جدول الحصص', 'اتدفش من الجدول', 'was nudged off the schedule', 'aus dem Stundenplan weggestoßen worden', 'اتزقت من جدول الحصص', 'اتدفشت من جدول الحصص']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['ندوة تأهيلية مجانية تماما', 'محاضرة تأهيلية مجانية تماما', 'completely free preparatory seminar', 'wholly free preparatory lecture', 'völlig kostenloses Vorbereitungsseminar', 'gänzlich kostenlose Vorbereitungsvorlesung']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('مؤتمر تربوي مجاني تماما'), 'exempted', 'neighbor مؤتمر تربوي مجاني already read');
eq(normalizeRecordedToken('درس لايف عبر أوديسي'), 'online', 'neighbor أوديسي already read (swapped)');
eq(normalizeRecordedToken('اتجرجر من جدول الحصص'), 'cancelled', 'neighbor اتجرجر already read (swapped)');

// --- 4. Mende Kikakui teens/tens composite numeral kin.
const cp = (c: number) => String.fromCodePoint(c);
const TEENS = cp(0x1E8D0), TENS = cp(0x1E8D1), MD = (d: number) => cp(0x1E8C6 + d);
const NUM_CASES: Array<[string, string, string]> = [
  ['mende-one-teens day', `${MD(1)}${TEENS}/12/2026`, '2026-12-11'],
  ['mende-two-teens day', `${MD(2)}${TEENS}/12/2026`, '2026-12-12'],
  ['mende-three-teens day', `${MD(3)}${TEENS}/12/2026`, '2026-12-13'],
  ['mende-four-teens day', `${MD(4)}${TEENS}/12/2026`, '2026-12-14'],
  ['mende-five-teens day', `${MD(5)}${TEENS}/12/2026`, '2026-12-15'],
  ['mende-six-teens day', `${MD(6)}${TEENS}/12/2026`, '2026-12-16'],
  ['mende-two-tens-one day', `${MD(2)}${TENS}${MD(1)}/12/2026`, '2026-12-21'],
  ['mende-three-tens-one day', `${MD(3)}${TENS}${MD(1)}/12/2026`, '2026-12-31'],
  ['mende-two-teens month', `21/${MD(2)}${TEENS}/2026`, '2026-12-21'],
  ['mende-one-teens month', `21/${MD(1)}${TEENS}/2026`, '2026-11-21'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${MD(3)}${TENS}${MD(6)}/12/2026`), '', 'date mende-three-tens-six stays invalid');
eq(extractLessonLabelIsoDate(`حصة ${MD(3)}${TENS}${MD(6)}/12/2026`), '', 'label mende-three-tens-six stays invalid');
eq(normalizeDateToISO(`〸${cp(0x10142)}/12/2026`), '', 'date greek acrophonic one stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل مائة وثمانية عشر شهر', '2036-10-21', 0.85],
  ['every one hundred eighteen months', '2036-10-21', 0.85],
  ['alle einhundertachtzehn Monate', '2036-10-21', 0.85],
  ['كل مائة وسبعة عشر يوم', '2027-04-17', 25.64],
  ['every one hundred seventeen days', '2027-04-17', 25.64],
  ['alle einhundertsiebzehn Tage', '2027-04-17', 25.64],
  ['كل ثلاثة وخمسين سنة وست شهور', '2080-06-21', 0.16],
  ['every fifty-three years and six months', '2080-06-21', 0.16],
  ['alle dreiundfünfzig Jahre und sechs Monate', '2080-06-21', 0.16],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['عوائد بيع روايات الإثارة', 'thriller novel sales revenue', 'Einnahmen aus Verkauf von Thrillerromanen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['تكاليف شراء الدانتيل', 'lace purchase costs', 'Ausgaben für Spitzenanschaffung'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات الخيال العلمي', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor روايات خيال علمي already read');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء الكباسين', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor كباسين already signed (swapped)');

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your pentadecacash number here', 'write your pentadecacash number here', 'add your pentadecacash number please', 'pentadecacash nummer hier eintragen', 'سجل رقم بينتاديكا كاش هنا', 'ضيف رقم بينتاديكا كاش لو سمحت', 'سجل رقم بينتاديكاكاش هنا', 'ضيف رقم بينتاديكاكاش لو سمحت', 'pentadecacash number goes here', 'type your pentadeca cash number here', 'write your pentadeca cash number here', 'add your pentadeca cash number please', 'pentadeca cash nummer hier eintragen', 'pentadeca cash number goes here', 'type your pentadeca money number here', 'write your pentadeca money number here', 'add your pentadeca money number please', 'pentadeca money nummer hier eintragen', 'سجل رقم بينتاديكا موني هنا', 'ضيف رقم بينتاديكا موني لو سمحت', 'pentadeca money number goes here']) {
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
for (const hw of ['أتقنت تنفيذ تمارين الواجب كلها', 'أحسنت تنفيذ تمارين الواجب كلها', 'mastered executing all the homework exercises completely', 'perfected executing all the homework exercises completely', 'in allen Hausaufgabenübungen gänzlich exzelliert', 'in allen Hausaufgabenübungen gänzlich gepunktet']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أتقنتش تنفيذ تمارين الواجب', 'ما أحسنتش تنفيذ تمارين الواجب', 'have not mastered executing all the homework exercises completely', 'nicht in allen Hausaufgabenübungen gänzlich exzelliert']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R126/R125 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ المؤتمر التربوي كاملا'), 'paid', 'neighbor R126 paid');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التوجيهي كاملا'), 'paid', 'neighbor R125 paid');
eq(normalizeRecordedToken('مؤتمر تربوي مجاني تماما'), 'exempted', 'neighbor R126 exempt');
eq(normalizeRecordedToken('تجمع توجيهي مجاني تماما'), 'exempted', 'neighbor R125 exempt');
eq(normalizeRecordedToken('درس لايف عبر أوديسي'), 'online', 'neighbor R126 online');
eq(normalizeRecordedToken('درس لايف عبر بيتشوت'), 'online', 'neighbor R125 online');
eq(normalizeRecordedToken('اتجرجر من جدول الحصص'), 'cancelled', 'neighbor R126 cancelled');
eq(normalizeRecordedToken('اتطوح من جدول الحصص'), 'cancelled', 'neighbor R125 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وسبعة عشر شهر'), '2036-09-21', 'neighbor R126 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وستة عشر شهر'), '2036-08-21', 'neighbor R125 frequency');
eq(normalizeDateToISO(`${cp(0x10E69)}${cp(0x10E60)}/12/2026`), '2026-12-11', 'neighbor R126 rumi numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x10E69)}${cp(0x10E60)}/12/2026`), '2026-12-11', 'neighbor R126 rumi label');
eq(normalizeDateToISO(`${cp(0x102EA)}${cp(0x102E1)}/12/2026`), '2026-12-11', 'neighbor R125 coptic-epact numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x102EA)}${cp(0x102E1)}/12/2026`), '2026-12-11', 'neighbor R125 coptic-epact label');
eq(buildPaymentMethodLines({ instaPayId: 'type your tetradecacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R126 tetradecacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your tridecacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R125 tridecacash placeholder suppressed');
eq(cardHw('أتقنت أداء تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R126 homework');
eq(cardHw('أتقنت إنجاز تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R125 homework');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات الخيال العلمي', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R126 finance');
eq(getSignedTransactionAmount({ type: 'عوائد بيع الروايات الرعبية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R125 finance');

console.log(`review23Round127LessonsMoney: ${n} assertions passed`);
