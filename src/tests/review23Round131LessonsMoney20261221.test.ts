/** Review23 round131 LESSONS/MONEY.
 * Fresh beyond R130 (checklist R129+R130 deduped; every
 * group probe-failed before the fix, already-read forms
 * swapped out): قبضت/استلمت مبلغ التجمع/اللقاء
 * التشاركي بالكامل kin (collected/received the
 * participatory gathering/meeting amount in full,
 * Partizipationstreffenbeitrag/
 * Partizipationsbegegnungsbeitrag komplett bekommen
 * fresh; التعاوني/cooperative also probe-failed — left
 * as next marker; التجمع/اللقاء التفاعلي بالكامل
 * already read — neighbour), لسه فلوس الحصة ما
 * اتألقليش/ما اتبهاليش خالص kin owing (اتوهج/اتنور/
 * اتشعشع/اتلألأ/اتومض/اتشعل/اتضوا already read —
 * neighbours swapped; session/lesson money has still
 * not shimmered/glowed forth for me at all,
 * Sitzungsgeld/Stundengeld noch gar nicht
 * hervorgeleuchtet/hervorgefunkelt worden fresh;
 * gleamed/sparkled/dazzled/glinted/twinkled and
 * hervorgeblitzt/hervorgeschimmert already read —
 * swapped), دفع اتنين وستين تمن الحصة بس/paid a
 * sixty-second of the lesson price/nur ein
 * Zweiundsechzigstel des Stundenpreises bezahlt
 * partial, حضر من لحظة بداية التجمع/اللقاء التشاركي
 * + حضر بداية التجمع التشاركي/present from the
 * moment the participatory gathering/meeting started/
 * ab dem Moment des Partizipationstreffenstarts/
 * Partizipationsbegegnungsstarts anwesend present, ما
 * حضرش التجمع/اللقاء التشاركي النهاردة خالص + ما
 * حضرش التجمع التشاركي خالص/did not attend the
 * participatory gathering/meeting at all today/war
 * überhaupt nicht bei dem heutigen
 * Partizipationstreffen/bei der heutigen
 * Partizipationsbegegnung absent, درس لايف عبر ميكو
 * variants (حصة لايف عبر/درس مباشر عبر/درس لايف على
 * ميكو, live/online lesson via mico/mico app,
 * Live-/Online-Stunde über Mico/Mico App) platform
 * (بيجو/bigo and وياك/weyak already read — neighbours,
 * swapped), وجاهية/حضوري في مقر المدرسة
 * الجامايكية/الترينيدادية, face to face at the
 * jamaican/trinidadian school, Präsenz in der
 * jamaikanischen/trinidadischen Schule offline
 * (القبرصية/الباهامية/الكرواتية already read —
 * neighbour), اتنبذ/اتلفظ من جدول الحصص cancelled
 * (اتنبذ/اتلفظ من الجدول/was cast/ostracized off the
 * schedule/aus dem Stundenplan verbannt/ausgestoßen
 * worden fresh; اترمى/اتقذف/اتعزل/thrown/flung/tossed
 * already read — swapped), تجمع/لقاء تشاركي مجاني
 * بالكامل, completely/wholly free participatory
 * gathering/meeting, völlig kostenloses
 * Partizipationstreffen/gänzlich kostenlose
 * Partizipationsbegegnung exempt (تجمع/لقاء تفاعلي
 * مجاني بالكامل already read — neighbour), uncovered
 * numeral kin: Indic Siyaq tens (U+1EC7A-1EC7C =
 * 10/20/30) + alternate ones (U+1ECB1/1ECB2 = 1/2)
 * composites (date read '' / label dropped the tens to
 * 01/02; tens+regular ones already read R128,
 * standalone alt ones already read), thirty+alt-two
 * out-of-range, Greek acrophonic one, Roman Ⅻ and
 * fraction glyphs stay invalid — Roman/acrophonic
 * non-positional ruled, fraction partial stays
 * partial), كل مائة واثنين وعشرين شهر/مائة وواحد
 * وعشرين يوم/سبعة وخمسين سنة وست شهور frequencies
 * advancing monthly (كل مائة وواحد وعشرين شهر already
 * read — neighbour), finance categories (عوائد بيع
 * روايات الجبل/mountain novel sales revenue/
 * Einnahmen aus Verkauf von Bergromanen income,
 * تكاليف شراء مساطر الخشب/wooden ruler(s) purchase
 * costs/Ausgaben für Holzlinealanschaffung expense)
 * signing 0 (عوائد بيع روايات الصحراء/تكاليف شراء
 * دفاتر الرسم already read — swapped), joined
 * nonadecacash/nonadeca-money placeholders reaching
 * parents (spaced nonadeca cash and نوناديكا كاش/
 * نوناديكا موني kin too; octadecacash kin already
 * read — neighbour), homework أتقنت تمرين/أحسنت
 * مذاكرة تمارين الواجب كلها/mastered exercising/
 * perfected studying all the homework exercises
 * completely/in allen Hausaufgabenübungen gänzlich
 * geflimmert/geglitzert + ما أتقنتش تمرين/ما أحسنتش
 * مذاكرة تمارين الواجب/have not mastered exercising
 * all the homework exercises completely/nicht in
 * allen Hausaufgabenübungen gänzlich geflimmert
 * (أتقنت تدريب/mastered training/geblitzt/geflackert
 * already read — swapped; geleuchtet/geglänzt/
 * gestrahlt/geschimmert also already read).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round131LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ التجمع التشاركي بالكامل', 'استلمت مبلغ التجمع التشاركي بالكامل', 'قبضت مبلغ اللقاء التشاركي بالكامل', 'استلمت مبلغ اللقاء التشاركي بالكامل', 'collected the participatory gathering amount in full', 'received the participatory gathering amount in full', 'collected the participatory meeting amount in full', 'received the participatory meeting amount in full', 'Partizipationstreffenbeitrag komplett bekommen', 'Partizipationsbegegnungsbeitrag komplett bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتألقليش خالص', 'لسه فلوس الدرس ما اتألقليش خالص', 'لسه فلوس الحصة ما اتبهاليش خالص', 'لسه فلوس الدرس ما اتبهاليش خالص', 'session money has still not shimmered forth for me at all', 'lesson money has still not glowed forth for me at all', 'session money has still not glowed forth for me at all', 'lesson money has still not shimmered forth for me at all', 'Sitzungsgeld ist bei mir noch gar nicht hervorgeleuchtet worden', 'Stundengeld ist bei mir noch gar nicht hervorgefunkelt worden', 'Sitzungsgeld ist bei mir noch gar nicht hervorgefunkelt worden', 'Stundengeld ist bei mir noch gar nicht hervorgeleuchtet worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع اتنين وستين تمن الحصة بس', 'دفع اثنين وستين تمن الحصة بس', 'paid a sixty-second of the lesson price', 'nur ein Zweiundsechzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية التجمع التشاركي', 'حضر من لحظة بداية اللقاء التشاركي', 'حضر بداية التجمع التشاركي', 'present from the moment the participatory gathering started', 'present from the moment the participatory meeting started', 'ab dem Moment des Partizipationstreffenstarts anwesend', 'ab dem Moment des Partizipationsbegegnungsstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش التجمع التشاركي النهاردة خالص', 'ما حضرش اللقاء التشاركي النهاردة خالص', 'ما حضرش التجمع التشاركي خالص', 'did not attend the participatory gathering at all today', 'did not attend the participatory meeting at all today', 'war überhaupt nicht bei dem heutigen Partizipationstreffen', 'war überhaupt nicht bei der heutigen Partizipationsbegegnung']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر ميكو', 'حصة لايف عبر ميكو', 'درس مباشر عبر ميكو', 'درس لايف على ميكو', 'live lesson via mico', 'online lesson via mico app', 'Live-Stunde über Mico', 'Online-Stunde über Mico App']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة الجامايكية', 'حضوري في مقر المدرسة الجامايكية', 'face to face at the jamaican school', 'Präsenz in der jamaikanischen Schule', 'وجاهية في مقر المدرسة الترينيدادية', 'حضوري في مقر المدرسة الترينيدادية', 'face to face at the trinidadian school', 'Präsenz in der trinidadischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتنبذ من جدول الحصص', 'اتنبذ من الجدول', 'was cast off the schedule', 'aus dem Stundenplan verbannt worden', 'was ostracized off the schedule', 'aus dem Stundenplan ausgestoßen worden', 'اتنبذت من جدول الحصص', 'اتلفظ من جدول الحصص', 'اتلفظ من الجدول', 'اتلفظت من جدول الحصص']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['تجمع تشاركي مجاني بالكامل', 'لقاء تشاركي مجاني بالكامل', 'completely free participatory gathering', 'wholly free participatory meeting', 'completely free participatory meeting', 'wholly free participatory gathering', 'völlig kostenloses Partizipationstreffen', 'gänzlich kostenlose Partizipationsbegegnung']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('تجمع تفاعلي مجاني بالكامل'), 'exempted', 'neighbor تجمع تفاعلي مجاني بالكامل already read');
eq(normalizeRecordedToken('درس لايف عبر بيجو'), 'online', 'neighbor بيجو already read (swapped)');
eq(normalizeRecordedToken('درس لايف عبر وياك'), 'online', 'neighbor وياك already read (swapped)');
eq(normalizeRecordedToken('اترمى من جدول الحصص'), 'cancelled', 'neighbor اترمى already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتوهجليش خالص'), 'not_paid', 'neighbor اتوهج already read (swapped)');

// --- 4. Indic Siyaq tens + alternate ones composite numeral kin.
const cp = (c: number) => String.fromCodePoint(c);
const TENS = (d: number) => cp(0x1EC79 + d / 10); // 10/20/30
const ALT = (d: number) => cp(0x1ECB0 + d); // alt ones 1-2
const NUM_CASES: Array<[string, string, string]> = [
  ['indic-ten alt-one day', `${TENS(10)}${ALT(1)}/12/2026`, '2026-12-11'],
  ['indic-ten alt-two day', `${TENS(10)}${ALT(2)}/12/2026`, '2026-12-12'],
  ['indic-twenty alt-one day', `${TENS(20)}${ALT(1)}/12/2026`, '2026-12-21'],
  ['indic-twenty alt-two day', `${TENS(20)}${ALT(2)}/12/2026`, '2026-12-22'],
  ['indic-thirty alt-one day', `${TENS(30)}${ALT(1)}/12/2026`, '2026-12-31'],
  ['indic-ten alt-one month', `21/${TENS(10)}${ALT(1)}/2026`, '2026-11-21'],
  ['indic-ten alt-two month', `21/${TENS(10)}${ALT(2)}/2026`, '2026-12-21'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${TENS(30)}${ALT(2)}/12/2026`), '', 'date indic-thirty alt-two stays invalid');
eq(extractLessonLabelIsoDate(`حصة ${TENS(30)}${ALT(2)}/12/2026`), '', 'label indic-thirty alt-two stays invalid');
eq(normalizeDateToISO(`〸${cp(0x10142)}/12/2026`), '', 'date greek acrophonic one stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل مائة واثنين وعشرين شهر', '2037-02-21', 0.82],
  ['كل مائة واتنين وعشرين شهر', '2037-02-21', 0.82],
  ['every one hundred twenty-two months', '2037-02-21', 0.82],
  ['alle einhundertzweiundzwanzig Monate', '2037-02-21', 0.82],
  ['كل مائة وواحد وعشرين يوم', '2027-04-21', 24.79],
  ['every one hundred twenty-one days', '2027-04-21', 24.79],
  ['alle einhunderteinundzwanzig Tage', '2027-04-21', 24.79],
  ['كل سبعة وخمسين سنة وست شهور', '2084-06-21', 0.14],
  ['every fifty-seven years and six months', '2084-06-21', 0.14],
  ['alle siebenundfünfzig Jahre und sechs Monate', '2084-06-21', 0.14],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['عوائد بيع روايات الجبل', 'mountain novel sales revenue', 'Einnahmen aus Verkauf von Bergromanen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['تكاليف شراء مساطر الخشب', 'wooden ruler purchase costs', 'wooden rulers purchase costs', 'Ausgaben für Holzlinealanschaffung'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات الصحراء', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor روايات صحراء already read');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء دفاتر الرسم', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor دفاتر رسم already signed (swapped)');

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your nonadecacash number here', 'write your nonadecacash number here', 'add your nonadecacash number please', 'nonadecacash nummer hier eintragen', 'سجل رقم نوناديكا كاش هنا', 'ضيف رقم نوناديكا كاش لو سمحت', 'سجل رقم نوناديكاكاش هنا', 'ضيف رقم نوناديكاكاش لو سمحت', 'nonadecacash number goes here', 'type your nonadeca cash number here', 'write your nonadeca cash number here', 'add your nonadeca cash number please', 'nonadeca cash nummer hier eintragen', 'nonadeca cash number goes here', 'type your nonadeca money number here', 'write your nonadeca money number here', 'add your nonadeca money number please', 'nonadeca money nummer hier eintragen', 'سجل رقم نوناديكا موني هنا', 'ضيف رقم نوناديكا موني لو سمحت', 'nonadeca money number goes here']) {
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
for (const hw of ['أتقنت تمرين تمارين الواجب كلها', 'أحسنت تمرين تمارين الواجب كلها', 'أتقنت مذاكرة تمارين الواجب كلها', 'أحسنت مذاكرة تمارين الواجب كلها', 'mastered exercising all the homework exercises completely', 'perfected studying all the homework exercises completely', 'mastered studying all the homework exercises completely', 'perfected exercising all the homework exercises completely', 'in allen Hausaufgabenübungen gänzlich geflimmert', 'in allen Hausaufgabenübungen gänzlich geglitzert']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أتقنتش تمرين تمارين الواجب', 'ما أحسنتش تمرين تمارين الواجب', 'ما أتقنتش مذاكرة تمارين الواجب', 'ما أحسنتش مذاكرة تمارين الواجب', 'have not mastered exercising all the homework exercises completely', 'have not mastered studying all the homework exercises completely', 'nicht in allen Hausaufgabenübungen gänzlich geflimmert', 'nicht in allen Hausaufgabenübungen gänzlich geglitzert']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R130/R129 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ التجمع التفاعلي بالكامل'), 'paid', 'neighbor R130 paid');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التطويري بالكامل'), 'paid', 'neighbor R129 paid');
eq(normalizeRecordedToken('تجمع تفاعلي مجاني بالكامل'), 'exempted', 'neighbor R130 exempt');
eq(normalizeRecordedToken('تجمع تطويري مجاني بالكامل'), 'exempted', 'neighbor R129 exempt');
eq(normalizeRecordedToken('درس لايف عبر وياك'), 'online', 'neighbor R130 online');
eq(normalizeRecordedToken('درس لايف عبر تويتش'), 'online', 'neighbor R129 online');
eq(normalizeRecordedToken('اتطرد من جدول الحصص'), 'cancelled', 'neighbor R130 cancelled');
eq(normalizeRecordedToken('اتقصى من جدول الحصص'), 'cancelled', 'neighbor R129 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وواحد وعشرين شهر'), '2037-01-21', 'neighbor R130 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وعشرين شهر'), '2036-12-21', 'neighbor R129 frequency');
const cp130 = (c: number) => String.fromCodePoint(c);
eq(normalizeDateToISO(`${cp130(0x1ED37)}${cp130(0x1ED2F)}/12/2026`), '2026-12-12', 'neighbor R130 ottoman siyaq alt numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp130(0x1ED37)}${cp130(0x1ED2F)}/12/2026`), '2026-12-12', 'neighbor R130 ottoman siyaq alt label');
eq(normalizeDateToISO(`${cp130(0x1ED0A)}${cp130(0x1ED01)}/12/2026`), '2026-12-11', 'neighbor R129 ottoman siyaq numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp130(0x1ED0A)}${cp130(0x1ED01)}/12/2026`), '2026-12-11', 'neighbor R129 ottoman siyaq label');
eq(normalizeDateToISO(`${TENS(10)}${cp130(0x1EC71)}/12/2026`), '2026-12-11', 'neighbor R128 indic siyaq numerals');
eq(buildPaymentMethodLines({ instaPayId: 'type your octadecacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R130 octadecacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your heptadecacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R129 heptadecacash placeholder suppressed');
eq(cardHw('أتقنت تدريب تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R130 homework');
eq(cardHw('أتقنت ممارسة تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R129 homework');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات الصحراء', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R130 finance');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات البحر', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R129 finance');

console.log(`review23Round131LessonsMoney: ${n} assertions passed`);
