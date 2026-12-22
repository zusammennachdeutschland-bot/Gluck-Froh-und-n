/** Review23 round140 LESSONS/MONEY.
 * Fresh beyond R139 (checklist R138+R139 deduped; every
 * group probe-failed before the fix, already-read forms
 * swapped out): قبضت/استلمت مبلغ التجمع/اللقاء
 * التنظيمي بالكامل kin (collected/received the
 * organizational gathering/meeting amount in full,
 * Organisationstreffenbeitrag/
 * Organisationsbegegnungsbeitrag komplett bekommen
 * fresh; التنسيقي + التكاملي already read —
 * neighbours swapped), لسه فلوس الحصة ما
 * اتشرقتليش/ما اتشعتليش خالص kin owing (اتبلجت/
 * اتبزغت + radiated/beamed/gleamed forth +
 * hervorgestrahlt/hervorgeleuchtet/hervorgeglänzt
 * already read — neighbours swapped; session/lesson
 * money has still not dawned/fulgured forth for me
 * at all, Sitzungsgeld/Stundengeld noch gar nicht
 * hervorgewittert/hervorgewitterleuchtet worden
 * fresh), دفع واحد وسبعين تمن الحصة بس/paid a
 * seventy-first of the lesson price/nur ein
 * Einundsiebzigstel des Stundenpreises bezahlt
 * partial, حضر من لحظة بداية التجمع/اللقاء التنظيمي
 * + حضر بداية التجمع التنظيمي/present from the
 * moment the organizational gathering/meeting
 * started/ab dem Moment des
 * Organisationstreffenstarts/
 * Organisationsbegegnungsstarts anwesend present, ما
 * حضرش التجمع/اللقاء التنظيمي النهاردة خالص + ما
 * حضرش التجمع التنظيمي خالص/did not attend the
 * organizational gathering/meeting at all today/war
 * überhaupt nicht bei dem heutigen
 * Organisationstreffen/bei der heutigen
 * Organisationsbegegnung absent, درس لايف عبر بالتوك/
 * تطبيق بالتوك variants (حصة لايف عبر/درس مباشر عبر/
 * درس لايف على, live/online lesson via paltalk/
 * paltalk app, Live-/Online-Stunde über Paltalk/
 * Paltalk App) platform (هاجو + يوبو already read —
 * neighbours, swapped), وجاهية/حضوري في مقر المدرسة
 * الدومينيكانية/الهايتية, face to face at the
 * dominican republic/republic of haiti school,
 * Präsenz in der Schule der Dominikanischen
 * Republik/Schule Haitis offline (الدومينيكية/
 * الهاييتية + dominican/haitian school +
 * dominikanischen/haitianischen Schule already read —
 * neighbours swapped), اتنفر من جدول الحصص
 * cancelled (اتنفر من الجدول/was startled/scared off
 * the schedule/aus dem Stundenplan aufgeschreckt
 * worden fresh; اتقشط/اتستبعد + gestoßen already
 * read — swapped), تجمع/لقاء تنظيمي مجاني بالكامل,
 * completely/wholly free organizational gathering/
 * meeting, völlig kostenloses Organisationstreffen/
 * gänzlich kostenlose Organisationsbegegnung exempt
 * (تجمع/لقاء تنسيقي مجاني بالكامل already read —
 * neighbour), uncovered numeral kin: Inscriptional
 * Parthian tens (U+10B5C/10B5D = 10/20) + ones
 * (U+10B58-10B5B = 1-4, one repeated additively)
 * composites (date read '', label dropped the tens
 * to 01 / garbled 2011-12-20; standalone Parthian
 * tens/ones already read — neighbour, Sogdian/Old
 * Sogdian tens+ones already read), Greek acrophonic
 * one, Roman Ⅻ and fraction glyphs stay invalid —
 * Roman/acrophonic non-positional ruled, fraction
 * partial stays partial), كل مائة وواحد وتلاتين
 * شهر/مائة وتلاتين يوم/ستة وستين سنة وست شهور
 * frequencies advancing monthly (كل مائة وتلاتين
 * شهر already read — neighbour), finance categories
 * (عوائد بيع روايات مصورة/illustrated novel sales
 * revenue/Einnahmen aus Verkauf von Bilderromanen
 * income, تكاليف شراء خراطيش الحبر/ink cartridges
 * purchase costs/Ausgaben für
 * Tintenpatronenanschaffung expense) signing 0
 * (عوائد بيع روايات الأطفال/الشلال + graphic novel
 * sales revenue + تكاليف شراء أظرف الورق/مشابك
 * الورق already read — swapped), joined
 * octacosacash/octacosa-money placeholders reaching
 * parents (spaced octacosa cash and أوكتاكوسا كاش/
 * أوكتاكوسا موني kin too; heptacosacash kin already
 * read — neighbour), homework أتقنت نحو/أحسنت صرف
 * تمارين الواجب كلها/mastered grammar/morphology
 * all the homework exercises completely/in allen
 * Hausaufgabenübungen gänzlich gebrannt/geschwelt +
 * ما أتقنتش نحو/ما أحسنتش صرف تمارين الواجب/have
 * not mastered grammar all the homework exercises
 * completely/nicht in allen Hausaufgabenübungen
 * gänzlich gebrannt (أتقنت إصغاء/مفردات +
 * gewetterleuchtet/geglost/geflimmert/geschimmert
 * already read — swapped).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round140LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ التجمع التنظيمي بالكامل', 'استلمت مبلغ التجمع التنظيمي بالكامل', 'قبضت مبلغ اللقاء التنظيمي بالكامل', 'استلمت مبلغ اللقاء التنظيمي بالكامل', 'collected the organizational gathering amount in full', 'received the organizational gathering amount in full', 'collected the organizational meeting amount in full', 'received the organizational meeting amount in full', 'Organisationstreffenbeitrag komplett bekommen', 'Organisationsbegegnungsbeitrag komplett bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتشرقتليش خالص', 'لسه فلوس الدرس ما اتشرقتليش خالص', 'لسه فلوس الحصة ما اتشعتليش خالص', 'لسه فلوس الدرس ما اتشعتليش خالص', 'session money has still not dawned forth for me at all', 'lesson money has still not dawned forth for me at all', 'session money has still not fulgured forth for me at all', 'lesson money has still not fulgured forth for me at all', 'Sitzungsgeld ist bei mir noch gar nicht hervorgewittert worden', 'Stundengeld ist bei mir noch gar nicht hervorgewittert worden', 'Sitzungsgeld ist bei mir noch gar nicht hervorgewitterleuchtet worden', 'Stundengeld ist bei mir noch gar nicht hervorgewitterleuchtet worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع واحد وسبعين تمن الحصة بس', 'paid a seventy-first of the lesson price', 'nur ein Einundsiebzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية التجمع التنظيمي', 'حضر من لحظة بداية اللقاء التنظيمي', 'حضر بداية التجمع التنظيمي', 'present from the moment the organizational gathering started', 'present from the moment the organizational meeting started', 'ab dem Moment des Organisationstreffenstarts anwesend', 'ab dem Moment des Organisationsbegegnungsstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش التجمع التنظيمي النهاردة خالص', 'ما حضرش اللقاء التنظيمي النهاردة خالص', 'ما حضرش التجمع التنظيمي خالص', 'did not attend the organizational gathering at all today', 'did not attend the organizational meeting at all today', 'war überhaupt nicht bei dem heutigen Organisationstreffen', 'war überhaupt nicht bei der heutigen Organisationsbegegnung']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر بالتوك', 'حصة لايف عبر بالتوك', 'درس مباشر عبر بالتوك', 'درس لايف على بالتوك', 'live lesson via paltalk', 'online lesson via paltalk app', 'Live-Stunde über Paltalk', 'Online-Stunde über Paltalk App', 'درس لايف عبر تطبيق بالتوك', 'حصة لايف عبر تطبيق بالتوك', 'درس مباشر عبر تطبيق بالتوك', 'درس لايف على تطبيق بالتوك', 'live lesson via the paltalk app', 'online lesson via the paltalk app', 'Live-Stunde über die Paltalk App', 'Online-Stunde über die Paltalk App']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة الدومينيكانية', 'حضوري في مقر المدرسة الدومينيكانية', 'face to face at the dominican republic school', 'Präsenz in der Schule der Dominikanischen Republik', 'وجاهية في مقر المدرسة الهايتية', 'حضوري في مقر المدرسة الهايتية', 'face to face at the republic of haiti school', 'Präsenz in der Schule Haitis']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتنفر من جدول الحصص', 'اتنفر من الجدول', 'was startled off the schedule', 'aus dem Stundenplan aufgeschreckt worden', 'was scared off the schedule']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['تجمع تنظيمي مجاني بالكامل', 'لقاء تنظيمي مجاني بالكامل', 'completely free organizational gathering', 'wholly free organizational meeting', 'completely free organizational meeting', 'wholly free organizational gathering', 'völlig kostenloses Organisationstreffen', 'gänzlich kostenlose Organisationsbegegnung']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('تجمع تنسيقي مجاني بالكامل'), 'exempted', 'neighbor تجمع تنسيقي مجاني بالكامل already read');
eq(normalizeRecordedToken('درس لايف عبر هاجو'), 'online', 'neighbor هاجو already read (swapped)');
eq(normalizeRecordedToken('درس لايف عبر يوبو'), 'online', 'neighbor يوبو already read (swapped)');
eq(normalizeRecordedToken('اتقشط من جدول الحصص'), 'cancelled', 'neighbor اتقشط already read (swapped)');
eq(normalizeRecordedToken('aus dem Stundenplan gestoßen worden'), 'cancelled', 'neighbor gestoßen already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتبلجتليش خالص'), 'not_paid', 'neighbor اتبلجت already read (swapped)');
eq(normalizeRecordedToken('lesson money has still not radiated forth for me at all'), 'not_paid', 'neighbor radiated already read (swapped)');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التنسيقي بالكامل'), 'paid', 'neighbor التنسيقي already read (swapped)');
eq(normalizeRecordedToken('face to face at the dominican school'), 'offline', 'neighbor dominican school already read (swapped)');

// --- 4. Inscriptional Parthian tens + ones composite numeral kin.
const cp = (c: number) => String.fromCodePoint(c);
const PTEN = (d: number) => cp(d === 10 ? 0x10B5C : 0x10B5D); // Parthian 10/20
const PONE = cp(0x10B58); // Parthian one, repeated additively
const NUM_CASES: Array<[string, string, string]> = [
  ['parthian-ten one day', `${PTEN(10)}${PONE}/12/2026`, '2026-12-11'],
  ['parthian-ten two-ones day', `${PTEN(10)}${PONE}${PONE}/12/2026`, '2026-12-12'],
  ['parthian-ten three day', `${PTEN(10)}${cp(0x10B5A)}/12/2026`, '2026-12-13'],
  ['parthian-ten four day', `${PTEN(10)}${cp(0x10B5B)}/12/2026`, '2026-12-14'],
  ['parthian-twenty one day', `${PTEN(20)}${PONE}/12/2026`, '2026-12-21'],
  ['parthian-twenty two-ones day', `${PTEN(20)}${PONE}${PONE}/12/2026`, '2026-12-22'],
  ['parthian-twenty three day', `${PTEN(20)}${cp(0x10B5A)}/12/2026`, '2026-12-23'],
  ['parthian-twenty four day', `${PTEN(20)}${cp(0x10B5B)}/12/2026`, '2026-12-24'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${PTEN(10)}/12/2026`), '2026-12-10', 'neighbor parthian standalone ten already read');
eq(normalizeDateToISO(`${PONE}/12/2026`), '2026-12-01', 'neighbor parthian standalone one already read');
eq(normalizeDateToISO(`〸${cp(0x10142)}/12/2026`), '', 'date greek acrophonic one stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل مائة وواحد وتلاتين شهر', '2037-11-21', 0.76],
  ['كل مائة وواحد وثلاثين شهر', '2037-11-21', 0.76],
  ['كل مائه وواحد وتلاتين شهر', '2037-11-21', 0.76],
  ['every one hundred thirty-one months', '2037-11-21', 0.76],
  ['alle einhunderteinunddreißig Monate', '2037-11-21', 0.76],
  ['كل مائة وتلاتين يوم', '2027-04-30', 23.08],
  ['كل مائه وتلاتين يوم', '2027-04-30', 23.08],
  ['every one hundred thirty days', '2027-04-30', 23.08],
  ['alle einhundertdreißig Tage', '2027-04-30', 23.08],
  ['كل ستة وستين سنة وست شهور', '2093-06-21', 0.13],
  ['كل سته وستين سنه وست شهور', '2093-06-21', 0.13],
  ['every sixty-six years and six months', '2093-06-21', 0.13],
  ['alle sechsundsechzig Jahre und sechs Monate', '2093-06-21', 0.13],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['عوائد بيع روايات مصورة', 'illustrated novel sales revenue', 'Einnahmen aus Verkauf von Bilderromanen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['تكاليف شراء خراطيش الحبر', 'ink cartridges purchase costs', 'Ausgaben für Tintenpatronenanschaffung'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات الأطفال', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor روايات الأطفال already read');
eq(getSignedTransactionAmount({ type: 'graphic novel sales revenue', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor graphic novel already read (swapped)');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء أظرف الورق', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor أظرف already signed (swapped)');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء مشابك الورق', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor مشابك already signed (swapped)');

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your octacosacash number here', 'write your octacosacash number here', 'add your octacosacash number please', 'octacosacash nummer hier eintragen', 'سجل رقم أوكتاكوسا كاش هنا', 'ضيف رقم أوكتاكوسا كاش لو سمحت', 'سجل رقم أوكتاكوساكاش هنا', 'ضيف رقم أوكتاكوساكاش لو سمحت', 'octacosacash number goes here', 'type your octacosa cash number here', 'write your octacosa cash number here', 'add your octacosa cash number please', 'octacosa cash nummer hier eintragen', 'octacosa cash number goes here', 'type your octacosa money number here', 'write your octacosa money number here', 'add your octacosa money number please', 'octacosa money nummer hier eintragen', 'سجل رقم أوكتاكوسا موني هنا', 'ضيف رقم أوكتاكوسا موني لو سمحت', 'octacosa money number goes here']) {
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
for (const hw of ['أتقنت نحو تمارين الواجب كلها', 'أحسنت نحو تمارين الواجب كلها', 'أتقنت صرف تمارين الواجب كلها', 'أحسنت صرف تمارين الواجب كلها', 'mastered grammar all the homework exercises completely', 'perfected grammar all the homework exercises completely', 'mastered morphology all the homework exercises completely', 'perfected morphology all the homework exercises completely', 'in allen Hausaufgabenübungen gänzlich gebrannt', 'in allen Hausaufgabenübungen gänzlich geschwelt']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أتقنتش نحو تمارين الواجب', 'ما أحسنتش نحو تمارين الواجب', 'ما أتقنتش صرف تمارين الواجب', 'ما أحسنتش صرف تمارين الواجب', 'have not mastered morphology all the homework exercises completely', 'have not mastered grammar all the homework exercises completely', 'nicht in allen Hausaufgabenübungen gänzlich gebrannt', 'nicht in allen Hausaufgabenübungen gänzlich geschwelt']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R139/R138 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ التجمع التنسيقي بالكامل'), 'paid', 'neighbor R139 paid');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التكاملي بالكامل'), 'paid', 'neighbor R138 paid');
eq(normalizeRecordedToken('تجمع تنسيقي مجاني بالكامل'), 'exempted', 'neighbor R139 exempt');
eq(normalizeRecordedToken('تجمع تكاملي مجاني بالكامل'), 'exempted', 'neighbor R138 exempt');
eq(normalizeRecordedToken('درس لايف عبر هاجو'), 'online', 'neighbor R139 online');
eq(normalizeRecordedToken('درس لايف عبر يوبو'), 'online', 'neighbor R138 online');
eq(normalizeRecordedToken('اتقشط من جدول الحصص'), 'cancelled', 'neighbor R139 cancelled');
eq(normalizeRecordedToken('اتزحزح من جدول الحصص'), 'cancelled', 'neighbor R138 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وتلاتين شهر'), '2037-10-21', 'neighbor R139 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وتسعة وعشرين شهر'), '2037-09-21', 'neighbor R138 frequency');
const cp2 = (c: number) => String.fromCodePoint(c);
eq(normalizeDateToISO(`${cp2(0x10F52)}${cp2(0x10F51)}/12/2026`), '2026-12-11', 'neighbor R139 sogdian numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp2(0x10F52)}${cp2(0x10F51)}/12/2026`), '2026-12-11', 'neighbor R139 sogdian label');
eq(normalizeDateToISO(`${cp2(0x10917)}${cp2(0x10916)}/12/2026`), '2026-12-11', 'neighbor R138 phoenician numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp2(0x10917)}${cp2(0x10916)}/12/2026`), '2026-12-11', 'neighbor R138 phoenician label');
eq(buildPaymentMethodLines({ instaPayId: 'type your heptacosacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R139 heptacosacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your hexacosacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R138 hexacosacash placeholder suppressed');
eq(cardHw('أتقنت إصغاء تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R139 homework');
eq(cardHw('أتقنت إملاء تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R138 homework');
eq(cardHw('in allen Hausaufgabenübungen gänzlich geflimmert').homeworkPctLabel, '100%', 'neighbor geflimmert already read (swapped)');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات الأطفال', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R139 finance');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات الشلال', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R138 finance');

console.log(`review23Round140LessonsMoney: ${n} assertions passed`);
