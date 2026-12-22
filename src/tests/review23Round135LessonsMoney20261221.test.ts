/** Review23 round135 LESSONS/MONEY.
 * Fresh beyond R134 (checklist R133+R134 deduped; every
 * group probe-failed before the fix, already-read forms
 * swapped out): قبضت/استلمت مبلغ التجمع/اللقاء
 * التبادلي بالكامل kin (collected/received the
 * reciprocal gathering/meeting amount in full,
 * Austauschtreffenbeitrag/Austauschbegegnungsbeitrag
 * komplett bekommen fresh; التكافلي already read —
 * neighbour, الترابطي alt also probe-failed), لسه
 * فلوس الحصة ما اتسطعتليش/ما اتضيأتليش خالص kin
 * owing (اتساطعت/اتضوأت/اتبهيت/اتنورت/اتلمعت already
 * read — neighbours swapped; session/lesson money has
 * still not flashed/glittered forth for me at all,
 * Sitzungsgeld/Stundengeld noch gar nicht
 * hervorgeflimmert/hervorgewabert worden fresh;
 * glistened/scintillated/sparkled/twinkled forth +
 * hervorgeglimmt/hervorgefunkelt already read —
 * swapped), دفع ستة وستين تمن الحصة بس/paid a
 * sixty-sixth of the lesson price/nur ein
 * Sechsundsechzigstel des Stundenpreises bezahlt
 * partial, حضر من لحظة بداية التجمع/اللقاء التبادلي
 * + حضر بداية التجمع التبادلي/present from the moment
 * the reciprocal gathering/meeting started/ab dem
 * Moment des Austauschtreffenstarts/
 * Austauschbegegnungsstarts anwesend present, ما حضرش
 * التجمع/اللقاء التبادلي النهاردة خالص + ما حضرش
 * التجمع التبادلي خالص/did not attend the reciprocal
 * gathering/meeting at all today/war überhaupt nicht
 * bei dem heutigen Austauschtreffen/bei der heutigen
 * Austauschbegegnung absent, درس لايف عبر لايف مي
 * variants (حصة لايف عبر/درس مباشر عبر/درس لايف على
 * لايف مي, live/online lesson via liveme/liveme app,
 * Live-/Online-Stunde über LiveMe/LiveMe App) platform
 * (كواي/kwai and لايكي/likee already read — neighbours,
 * swapped), وجاهية/حضوري في مقر المدرسة الأنتيغوية/
 * البربودية, face to face at the antiguan/barbudan
 * school, Präsenz in der antiguaischen/barbudanischen
 * Schule offline (الغرينادية/السانت لوسية already
 * read — neighbour), اتفادى/اتنصل من جدول الحصص
 * cancelled (اتفادى/اتنصل من الجدول/was
 * sidestepped/circumvented off the schedule/aus dem
 * Stundenplan entwichen/umfahren worden fresh;
 * اتزوغ/اتفر/اتهرب + evaded/eluded/ausgewichen already
 * read — swapped), تجمع/لقاء تبادلي مجاني بالكامل,
 * completely/wholly free reciprocal gathering/meeting,
 * völlig kostenloses Austauschtreffen/gänzlich
 * kostenlose Austauschbegegnung exempt (تجمع/لقاء
 * تكافلي مجاني بالكامل already read — neighbour),
 * uncovered numeral kin: Palmyrene tens (U+1087E/1087F
 * = 10/20) + ones (U+10879-1087D = 1-5) composites
 * (date read '', label dropped the tens to 01/03/05;
 * standalone Palmyrene tens/ones already read —
 * neighbour, Suzhou-ten + Palmyrene one already read),
 * Greek acrophonic one, Roman Ⅻ and fraction glyphs
 * stay invalid — Roman/acrophonic non-positional
 * ruled, fraction partial stays partial), كل مائة
 * وستة وعشرين شهر/مائة وخمسة وعشرين يوم/واحد وستين
 * سنة وست شهور frequencies advancing monthly (كل مائة
 * وخمسة وعشرين شهر already read — neighbour), finance
 * categories (عوائد بيع روايات الشاطئ/beach novel
 * sales revenue/Einnahmen aus Verkauf von
 * Strandromanen income, تكاليف شراء أستيكة/أستيكات
 * الأقلام/pencil eraser(s) purchase costs/Ausgaben
 * für Radiereranschaffung/Löscheranschaffung expense)
 * signing 0 (عوائد بيع روايات الوادي + تكاليف شراء
 * مماحي الأقلام already read — swapped), joined
 * tricosacash/tricosa-money placeholders reaching
 * parents (spaced tricosa cash and تريكوسا كاش/تريكوسا
 * موني kin too; docosacash kin already read —
 * neighbour), homework أتقنت استماع/أحسنت تحدث تمارين
 * الواجب كلها/mastered listening/perfected speaking
 * all the homework exercises completely/in allen
 * Hausaufgabenübungen gänzlich gewabert/geflirrt + ما
 * أتقنتش استماع/ما أحسنتش تحدث تمارين الواجب/have not
 * mastered listening all the homework exercises
 * completely/nicht in allen Hausaufgabenübungen
 * gänzlich gewabert (أتقنت قراءة/mastered reading/
 * geglimmt/geglommen already read — swapped;
 * gefunkelt/geflackert positive already read too).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round135LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ التجمع التبادلي بالكامل', 'استلمت مبلغ التجمع التبادلي بالكامل', 'قبضت مبلغ اللقاء التبادلي بالكامل', 'استلمت مبلغ اللقاء التبادلي بالكامل', 'collected the reciprocal gathering amount in full', 'received the reciprocal gathering amount in full', 'collected the reciprocal meeting amount in full', 'received the reciprocal meeting amount in full', 'Austauschtreffenbeitrag komplett bekommen', 'Austauschbegegnungsbeitrag komplett bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتسطعتليش خالص', 'لسه فلوس الدرس ما اتسطعتليش خالص', 'لسه فلوس الحصة ما اتضيأتليش خالص', 'لسه فلوس الدرس ما اتضيأتليش خالص', 'session money has still not flashed forth for me at all', 'lesson money has still not flashed forth for me at all', 'session money has still not glittered forth for me at all', 'lesson money has still not glittered forth for me at all', 'Sitzungsgeld ist bei mir noch gar nicht hervorgeflimmert worden', 'Stundengeld ist bei mir noch gar nicht hervorgeflimmert worden', 'Sitzungsgeld ist bei mir noch gar nicht hervorgewabert worden', 'Stundengeld ist bei mir noch gar nicht hervorgewabert worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع ستة وستين تمن الحصة بس', 'دفع سته وستين تمن الحصة بس', 'paid a sixty-sixth of the lesson price', 'nur ein Sechsundsechzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية التجمع التبادلي', 'حضر من لحظة بداية اللقاء التبادلي', 'حضر بداية التجمع التبادلي', 'present from the moment the reciprocal gathering started', 'present from the moment the reciprocal meeting started', 'ab dem Moment des Austauschtreffenstarts anwesend', 'ab dem Moment des Austauschbegegnungsstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش التجمع التبادلي النهاردة خالص', 'ما حضرش اللقاء التبادلي النهاردة خالص', 'ما حضرش التجمع التبادلي خالص', 'did not attend the reciprocal gathering at all today', 'did not attend the reciprocal meeting at all today', 'war überhaupt nicht bei dem heutigen Austauschtreffen', 'war überhaupt nicht bei der heutigen Austauschbegegnung']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر لايف مي', 'حصة لايف عبر لايف مي', 'درس مباشر عبر لايف مي', 'درس لايف على لايف مي', 'live lesson via liveme', 'online lesson via liveme app', 'Live-Stunde über LiveMe', 'Online-Stunde über LiveMe App']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة الأنتيغوية', 'حضوري في مقر المدرسة الأنتيغوية', 'face to face at the antiguan school', 'Präsenz in der antiguaischen Schule', 'وجاهية في مقر المدرسة البربودية', 'حضوري في مقر المدرسة البربودية', 'face to face at the barbudan school', 'Präsenz in der barbudanischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتفادى من جدول الحصص', 'اتفادى من الجدول', 'was sidestepped off the schedule', 'aus dem Stundenplan entwichen worden', 'was circumvented off the schedule', 'aus dem Stundenplan umfahren worden', 'اتفاديت من جدول الحصص', 'اتنصل من جدول الحصص', 'اتنصل من الجدول', 'اتنصلت من جدول الحصص']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['تجمع تبادلي مجاني بالكامل', 'لقاء تبادلي مجاني بالكامل', 'completely free reciprocal gathering', 'wholly free reciprocal meeting', 'completely free reciprocal meeting', 'wholly free reciprocal gathering', 'völlig kostenloses Austauschtreffen', 'gänzlich kostenlose Austauschbegegnung']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('تجمع تكافلي مجاني بالكامل'), 'exempted', 'neighbor تجمع تكافلي مجاني بالكامل already read');
eq(normalizeRecordedToken('درس لايف عبر كواي'), 'online', 'neighbor كواي already read (swapped)');
eq(normalizeRecordedToken('درس لايف عبر لايكي'), 'online', 'neighbor لايكي already read (swapped)');
eq(normalizeRecordedToken('اتزوغ من جدول الحصص'), 'cancelled', 'neighbor اتزوغ already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتساطعتليش خالص'), 'not_paid', 'neighbor اتساطعت already read (swapped)');

// --- 4. Palmyrene tens + ones composite numeral kin.
const cp = (c: number) => String.fromCodePoint(c);
const PTEN = (d: number) => cp(d === 10 ? 0x1087E : 0x1087F); // 10/20
const PONE = (d: number) => cp(0x10878 + d); // ones 1-5
const NUM_CASES: Array<[string, string, string]> = [
  ['palmyrene-ten one day', `${PTEN(10)}${PONE(1)}/12/2026`, '2026-12-11'],
  ['palmyrene-ten three day', `${PTEN(10)}${PONE(3)}/12/2026`, '2026-12-13'],
  ['palmyrene-ten five day', `${PTEN(10)}${PONE(5)}/12/2026`, '2026-12-15'],
  ['palmyrene-twenty one day', `${PTEN(20)}${PONE(1)}/12/2026`, '2026-12-21'],
  ['palmyrene-twenty three day', `${PTEN(20)}${PONE(3)}/12/2026`, '2026-12-23'],
  ['palmyrene-twenty five day', `${PTEN(20)}${PONE(5)}/12/2026`, '2026-12-25'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${PTEN(10)}/12/2026`), '2026-12-10', 'neighbor palmyrene standalone ten already read');
eq(normalizeDateToISO(`〸${cp(0x10142)}/12/2026`), '', 'date greek acrophonic one stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل مائة وستة وعشرين شهر', '2037-06-21', 0.79],
  ['كل مائة وسته وعشرين شهر', '2037-06-21', 0.79],
  ['every one hundred twenty-six months', '2037-06-21', 0.79],
  ['alle einhundertsechsundzwanzig Monate', '2037-06-21', 0.79],
  ['كل مائة وخمسة وعشرين يوم', '2027-04-25', 24],
  ['كل مائة وخمسه وعشرين يوم', '2027-04-25', 24],
  ['every one hundred twenty-five days', '2027-04-25', 24],
  ['alle einhundertfünfundzwanzig Tage', '2027-04-25', 24],
  ['كل واحد وستين سنة وست شهور', '2088-06-21', 0.14],
  ['كل واحد وستين سنه وست شهور', '2088-06-21', 0.14],
  ['every sixty-one years and six months', '2088-06-21', 0.14],
  ['alle einundsechzig Jahre und sechs Monate', '2088-06-21', 0.14],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['عوائد بيع روايات الشاطئ', 'beach novel sales revenue', 'Einnahmen aus Verkauf von Strandromanen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['تكاليف شراء أستيكة الأقلام', 'تكاليف شراء أستيكات الأقلام', 'pencil eraser purchase costs', 'pencil erasers purchase costs', 'Ausgaben für Radiereranschaffung', 'Ausgaben für Löscheranschaffung'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات الوادي', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor روايات الوادي already read');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء مماحي الأقلام', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor مماحي already signed (swapped)');

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your tricosacash number here', 'write your tricosacash number here', 'add your tricosacash number please', 'tricosacash nummer hier eintragen', 'سجل رقم تريكوسا كاش هنا', 'ضيف رقم تريكوسا كاش لو سمحت', 'سجل رقم تريكوساكاش هنا', 'ضيف رقم تريكوساكاش لو سمحت', 'tricosacash number goes here', 'type your tricosa cash number here', 'write your tricosa cash number here', 'add your tricosa cash number please', 'tricosa cash nummer hier eintragen', 'tricosa cash number goes here', 'type your tricosa money number here', 'write your tricosa money number here', 'add your tricosa money number please', 'tricosa money nummer hier eintragen', 'سجل رقم تريكوسا موني هنا', 'ضيف رقم تريكوسا موني لو سمحت', 'tricosa money number goes here']) {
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
for (const hw of ['أتقنت استماع تمارين الواجب كلها', 'أحسنت استماع تمارين الواجب كلها', 'أتقنت تحدث تمارين الواجب كلها', 'أحسنت تحدث تمارين الواجب كلها', 'mastered listening all the homework exercises completely', 'perfected speaking all the homework exercises completely', 'mastered speaking all the homework exercises completely', 'perfected listening all the homework exercises completely', 'in allen Hausaufgabenübungen gänzlich gewabert', 'in allen Hausaufgabenübungen gänzlich geflirrt']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أتقنتش استماع تمارين الواجب', 'ما أحسنتش استماع تمارين الواجب', 'ما أتقنتش تحدث تمارين الواجب', 'ما أحسنتش تحدث تمارين الواجب', 'have not mastered listening all the homework exercises completely', 'have not mastered speaking all the homework exercises completely', 'nicht in allen Hausaufgabenübungen gänzlich gewabert', 'nicht in allen Hausaufgabenübungen gänzlich geflirrt']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R134/R133 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ التجمع التكافلي بالكامل'), 'paid', 'neighbor R134 paid');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التضامني بالكامل'), 'paid', 'neighbor R133 paid');
eq(normalizeRecordedToken('تجمع تكافلي مجاني بالكامل'), 'exempted', 'neighbor R134 exempt');
eq(normalizeRecordedToken('تجمع تضامني مجاني بالكامل'), 'exempted', 'neighbor R133 exempt');
eq(normalizeRecordedToken('درس لايف عبر كواي'), 'online', 'neighbor R134 online');
eq(normalizeRecordedToken('درس لايف عبر أزار'), 'online', 'neighbor R133 online');
eq(normalizeRecordedToken('اتزوغ من جدول الحصص'), 'cancelled', 'neighbor R134 cancelled');
eq(normalizeRecordedToken('اتهرب من جدول الحصص'), 'cancelled', 'neighbor R133 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وخمسة وعشرين شهر'), '2037-05-21', 'neighbor R134 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وأربعة وعشرين شهر'), '2037-04-21', 'neighbor R133 frequency');
const cp2 = (c: number) => String.fromCodePoint(c);
eq(normalizeDateToISO(`${cp2(0x10A44)}${cp2(0x10A42)}/12/2026`), '2026-12-13', 'neighbor R134 kharoshthi numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp2(0x10A44)}${cp2(0x10A42)}/12/2026`), '2026-12-13', 'neighbor R134 kharoshthi label');
eq(normalizeDateToISO(`${cp2(0x1EC7A)}${cp2(0x1ECA5)}/12/2026`), '2026-12-13', 'neighbor R133 indic siyaq prefixed numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp2(0x1EC7A)}${cp2(0x1ECA5)}/12/2026`), '2026-12-13', 'neighbor R133 indic siyaq prefixed label');
eq(buildPaymentMethodLines({ instaPayId: 'type your docosacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R134 docosacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your henicosacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R133 henicosacash placeholder suppressed');
eq(cardHw('أتقنت قراءة تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R134 homework');
eq(cardHw('أتقنت تلخيص تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R133 homework');
eq(cardHw('in allen Hausaufgabenübungen gänzlich geglimmt').homeworkPctLabel, '100%', 'neighbor geglimmt already read (swapped)');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات الوادي', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R134 finance');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات الغابة', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R133 finance');

console.log(`review23Round135LessonsMoney: ${n} assertions passed`);
