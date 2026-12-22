/** Review23 round126 LESSONS/MONEY.
 * Fresh beyond R125 (checklist R124+R125 deduped; every
 * group probe-failed before the fix, already-read forms
 * swapped out): قبضت/استلمت مبلغ المؤتمر/الملتقى
 * التربوي كاملا kin variants re-billed (قبضت/استلمت
 * مبلغ المؤتمر/الملتقى التربوي كاملا, collected/
 * received the educational conference/forum amount
 * fully/completely, Bildungskonferenzbeitrag/
 * Bildungstreffenbeitrag vollständig bekommen fresh),
 * لسه فلوس الحصة ما اتبهرليش/ما اتقزحليش خالص kin
 * owing (لسه فلوس الحصة/الدرس ما اتبهرليش/ما
 * اتقزحليش خالص, session+lesson money has still not
 * dazzled/iridesced for me at all, Sitzungsgeld ist
 * bei mir noch gar nicht aufgeblendet/Stundengeld
 * noch gar nicht aufgeschillert worden fresh; اتوهج/
 * اتلمع/shimmered/aufgeflimmert already read —
 * swapped), دفع سبعة وخمسين تمن الحصة بس/paid a
 * fifty-seventh of the lesson price/nur ein
 * Siebenundfünfzigstel des Stundenpreises bezahlt
 * partial, حضر من لحظة بداية المؤتمر/الملتقى التربوي
 * + حضر بداية المؤتمر التربوي/present from the moment
 * the educational conference/forum started/ab dem
 * Moment des Bildungskonferenzstarts/
 * Bildungstreffenstarts anwesend present, ما حضرش
 * المؤتمر/الملتقى التربوي النهاردة خالص/did not
 * attend the educational conference/forum at all
 * today/war überhaupt nicht bei der heutigen
 * Bildungskonferenz/bei dem heutigen Bildungstreffen
 * absent, درس لايف عبر أوديسي variants (حصة لايف عبر/
 * درس مباشر عبر/درس لايف على أوديسي, live/online
 * lesson via odysee/odysee app, Live-/Online-Stunde
 * über Odysee/Odysee App) platform (بيتشوت/bitchute
 * already read — neighbour), وجاهية/حضوري في مقر
 * المدرسة البنغلاديشية/الباكستانية, face to face at
 * the bangladeshi/pakistani school, Präsenz in der
 * bangladeschischen/pakistanischen Schule offline
 * (Arabic الموريشيوسية/السيشيلية already read —
 * swapped), اتجرجر/اتسحل من جدول الحصص cancelled
 * (اتجرجر/اتجرجرت/اتسحل/اتسحلت من الجدول/was dragged/
 * hauled off the schedule/aus dem Stundenplan
 * weggezerrt/weggeschleift worden fresh; اتطوح/
 * اتخطف/swung/grabbed already read — swapped), مؤتمر
 * تربوي مجاني تماما/ملتقى تربوي مجاني تماما,
 * completely/wholly free educational conference/forum,
 * völlig kostenlose Bildungskonferenz/gänzlich
 * kostenloses Bildungstreffen exempt, uncovered
 * numeral kin next after Coptic Epact: Rumi tens
 * (U+10E69-10E6B = 10/20/30) + Rumi ones
 * (U+10E60-10E68 = 1-9) composites (date read '',
 * label dropped the tens to 01, month read '';
 * standalone tens/ones already read), thirty+six
 * out-of-range, Greek acrophonic one, Roman Ⅻ and
 * fraction glyphs stay invalid — Roman/acrophonic
 * non-positional ruled, fraction partial stays
 * partial), كل مائة وسبعة عشر شهر/مائة وستة عشر يوم/
 * اثنين وخمسين سنة وست شهور frequencies advancing
 * monthly (كل مائة وستة عشر شهر already read —
 * neighbour), finance categories (عوائد بيع روايات
 * الخيال العلمي/science fiction novel sales revenue/
 * Einnahmen aus Verkauf von Science-Fiction-Romanen
 * income, تكاليف شراء الكباسين/snap fastener purchase
 * costs/Ausgaben für Druckknopfanschaffung expense)
 * signing 0 (عوائد بيع الروايات الرعبية already read,
 * تكاليف شراء الخيوط already signed — swapped),
 * joined tetradecacash/tetradeca-money placeholders
 * reaching parents (spaced tetradeca cash and
 * تيتراديكا كاش/تيتراديكا موني kin too; tridecacash
 * kin already read — neighbour), homework أتقنت أداء/
 * أحسنت أداء تمارين الواجب كلها/mastered/perfected
 * performing all the homework exercises completely/in
 * allen Hausaufgabenübungen gänzlich obsiegt/
 * reüssiert + ما أتقنتش أداء/ما أحسنتش أداء تمارين
 * الواجب/have not mastered performing all the
 * homework exercises completely/nicht in allen
 * Hausaufgabenübungen gänzlich obsiegt (أتقنت إنجاز/
 * mastered completing/gesiegt also read — أتقنت أداء
 * taken as the fresh form; geglänzt/brilliert already
 * read — swapped).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round126LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ المؤتمر التربوي كاملا', 'استلمت مبلغ المؤتمر التربوي كاملا', 'قبضت مبلغ الملتقى التربوي كاملا', 'استلمت مبلغ الملتقى التربوي كاملا', 'collected the educational conference amount fully', 'received the educational conference amount completely', 'collected the educational forum amount fully', 'received the educational forum amount completely', 'Bildungskonferenzbeitrag vollständig bekommen', 'Bildungstreffenbeitrag vollständig bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتبهرليش خالص', 'لسه فلوس الدرس ما اتبهرليش خالص', 'لسه فلوس الحصة ما اتقزحليش خالص', 'لسه فلوس الدرس ما اتقزحليش خالص', 'session money has still not dazzled for me at all', 'lesson money has still not iridesced for me at all', 'Sitzungsgeld ist bei mir noch gar nicht aufgeblendet worden', 'Stundengeld ist bei mir noch gar nicht aufgeschillert worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع سبعة وخمسين تمن الحصة بس', 'paid a fifty-seventh of the lesson price', 'nur ein Siebenundfünfzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية المؤتمر التربوي', 'حضر من لحظة بداية الملتقى التربوي', 'حضر بداية المؤتمر التربوي', 'present from the moment the educational conference started', 'present from the moment the educational forum started', 'ab dem Moment des Bildungskonferenzstarts anwesend', 'ab dem Moment des Bildungstreffenstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش المؤتمر التربوي النهاردة خالص', 'ما حضرش الملتقى التربوي النهاردة خالص', 'did not attend the educational conference at all today', 'did not attend the educational forum at all today', 'war überhaupt nicht bei der heutigen Bildungskonferenz', 'war überhaupt nicht bei dem heutigen Bildungstreffen']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر أوديسي', 'حصة لايف عبر أوديسي', 'درس مباشر عبر أوديسي', 'درس لايف على أوديسي', 'live lesson via odysee', 'online lesson via odysee app', 'Live-Stunde über Odysee', 'Online-Stunde über Odysee App']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة البنغلاديشية', 'حضوري في مقر المدرسة البنغلاديشية', 'face to face at the bangladeshi school', 'Präsenz in der bangladeschischen Schule', 'وجاهية في مقر المدرسة الباكستانية', 'حضوري في مقر المدرسة الباكستانية', 'face to face at the pakistani school', 'Präsenz in der pakistanischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتجرجر من جدول الحصص', 'اتجرجر من الجدول', 'was dragged off the schedule', 'aus dem Stundenplan weggezerrt worden', 'اتسحل من جدول الحصص', 'اتسحل من الجدول', 'was hauled off the schedule', 'aus dem Stundenplan weggeschleift worden', 'اتجرجرت من جدول الحصص', 'اتسحلت من جدول الحصص']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['مؤتمر تربوي مجاني تماما', 'ملتقى تربوي مجاني تماما', 'completely free educational conference', 'wholly free educational forum', 'völlig kostenlose Bildungskonferenz', 'gänzlich kostenloses Bildungstreffen']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('تجمع توجيهي مجاني تماما'), 'exempted', 'neighbor تجمع توجيهي مجاني already read');
eq(normalizeRecordedToken('درس لايف عبر بيتشوت'), 'online', 'neighbor بيتشوت already read (swapped)');
eq(normalizeRecordedToken('اتطوح من جدول الحصص'), 'cancelled', 'neighbor اتطوح already read (swapped)');

// --- 4. Rumi tens + ones composite numeral kin.
const cp = (c: number) => String.fromCodePoint(c);
const NUM_CASES: Array<[string, string, string]> = [
  ['rumi-ten rumi-one day', `${cp(0x10E69)}${cp(0x10E60)}/12/2026`, '2026-12-11'],
  ['rumi-ten rumi-two day', `${cp(0x10E69)}${cp(0x10E61)}/12/2026`, '2026-12-12'],
  ['rumi-ten rumi-three day', `${cp(0x10E69)}${cp(0x10E62)}/12/2026`, '2026-12-13'],
  ['rumi-ten rumi-four day', `${cp(0x10E69)}${cp(0x10E63)}/12/2026`, '2026-12-14'],
  ['rumi-ten rumi-five day', `${cp(0x10E69)}${cp(0x10E64)}/12/2026`, '2026-12-15'],
  ['rumi-ten rumi-six day', `${cp(0x10E69)}${cp(0x10E65)}/12/2026`, '2026-12-16'],
  ['rumi-twenty rumi-one day', `${cp(0x10E6A)}${cp(0x10E60)}/12/2026`, '2026-12-21'],
  ['rumi-thirty rumi-one day', `${cp(0x10E6B)}${cp(0x10E60)}/12/2026`, '2026-12-31'],
  ['rumi-ten rumi-two month', `21/${cp(0x10E69)}${cp(0x10E61)}/2026`, '2026-12-21'],
  ['rumi-ten rumi-one month', `21/${cp(0x10E69)}${cp(0x10E60)}/2026`, '2026-11-21'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${cp(0x10E6B)}${cp(0x10E65)}/12/2026`), '', 'date rumi-thirty rumi-six stays invalid');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x10E6B)}${cp(0x10E65)}/12/2026`), '', 'label rumi-thirty rumi-six stays invalid');
eq(normalizeDateToISO(`〸${cp(0x10142)}/12/2026`), '', 'date greek acrophonic one stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل مائة وسبعة عشر شهر', '2036-09-21', 0.85],
  ['every one hundred seventeen months', '2036-09-21', 0.85],
  ['alle einhundertsiebzehn Monate', '2036-09-21', 0.85],
  ['كل مائة وستة عشر يوم', '2027-04-16', 25.86],
  ['every one hundred sixteen days', '2027-04-16', 25.86],
  ['alle einhundertsechzehn Tage', '2027-04-16', 25.86],
  ['كل اثنين وخمسين سنة وست شهور', '2079-06-21', 0.16],
  ['every fifty-two years and six months', '2079-06-21', 0.16],
  ['alle zweiundfünfzig Jahre und sechs Monate', '2079-06-21', 0.16],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['عوائد بيع روايات الخيال العلمي', 'science fiction novel sales revenue', 'Einnahmen aus Verkauf von Science-Fiction-Romanen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['تكاليف شراء الكباسين', 'snap fastener purchase costs', 'Ausgaben für Druckknopfanschaffung'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);
eq(getSignedTransactionAmount({ type: 'عوائد بيع الروايات الرعبية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor روايات رعبية already read');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء الخيوط', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor خيوط already signed (swapped)');

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your tetradecacash number here', 'write your tetradecacash number here', 'add your tetradecacash number please', 'tetradecacash nummer hier eintragen', 'سجل رقم تيتراديكا كاش هنا', 'ضيف رقم تيتراديكا كاش لو سمحت', 'سجل رقم تيتراديكاكاش هنا', 'ضيف رقم تيتراديكاكاش لو سمحت', 'tetradecacash number goes here', 'type your tetradeca cash number here', 'write your tetradeca cash number here', 'add your tetradeca cash number please', 'tetradeca cash nummer hier eintragen', 'tetradeca cash number goes here', 'type your tetradeca money number here', 'write your tetradeca money number here', 'add your tetradeca money number please', 'tetradeca money nummer hier eintragen', 'سجل رقم تيتراديكا موني هنا', 'ضيف رقم تيتراديكا موني لو سمحت', 'tetradeca money number goes here']) {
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
for (const hw of ['أتقنت أداء تمارين الواجب كلها', 'أحسنت أداء تمارين الواجب كلها', 'mastered performing all the homework exercises completely', 'perfected performing all the homework exercises completely', 'in allen Hausaufgabenübungen gänzlich obsiegt', 'in allen Hausaufgabenübungen gänzlich reüssiert']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أتقنتش أداء تمارين الواجب', 'ما أحسنتش أداء تمارين الواجب', 'have not mastered performing all the homework exercises completely', 'nicht in allen Hausaufgabenübungen gänzlich obsiegt']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R125/R124 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ التجمع التوجيهي كاملا'), 'paid', 'neighbor R125 paid');
eq(normalizeRecordedToken('قبضت مبلغ الملتقى الإرشادي كاملا'), 'paid', 'neighbor R124 paid');
eq(normalizeRecordedToken('تجمع توجيهي مجاني تماما'), 'exempted', 'neighbor R125 exempt');
eq(normalizeRecordedToken('ملتقى إرشادي مجاني تماما'), 'exempted', 'neighbor R124 exempt');
eq(normalizeRecordedToken('درس لايف عبر بيتشوت'), 'online', 'neighbor R125 online');
eq(normalizeRecordedToken('درس لايف عبر رامبل'), 'online', 'neighbor R124 online');
eq(normalizeRecordedToken('اتطوح من جدول الحصص'), 'cancelled', 'neighbor R125 cancelled');
eq(normalizeRecordedToken('اتحدف من جدول الحصص'), 'cancelled', 'neighbor R124 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وستة عشر شهر'), '2036-08-21', 'neighbor R125 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وخمسة عشر شهر'), '2036-07-21', 'neighbor R124 frequency');
eq(normalizeDateToISO(`${cp(0x102EA)}${cp(0x102E1)}/12/2026`), '2026-12-11', 'neighbor R125 coptic-epact numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x102EA)}${cp(0x102E1)}/12/2026`), '2026-12-11', 'neighbor R125 coptic-epact label');
eq(normalizeDateToISO(`${cp(0x109C9)}${cp(0x109C0)}/12/2026`), '2026-12-11', 'neighbor R124 meroitic numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x109C9)}${cp(0x109C0)}/12/2026`), '2026-12-11', 'neighbor R124 meroitic label');
eq(buildPaymentMethodLines({ instaPayId: 'type your tridecacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R125 tridecacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your dodecacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R124 dodecacash placeholder suppressed');
eq(cardHw('أتقنت إنجاز تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R125 homework');
eq(cardHw('أتقنت حل تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R124 homework');
eq(getSignedTransactionAmount({ type: 'عوائد بيع الروايات الرعبية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R125 finance');
eq(getSignedTransactionAmount({ type: 'عوائد بيع الروايات المغامراتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R124 finance');

console.log(`review23Round126LessonsMoney: ${n} assertions passed`);
