/** Review23 round138 LESSONS/MONEY.
 * Fresh beyond R137 (checklist R136+R137 deduped; every
 * group probe-failed before the fix, already-read forms
 * swapped out): قبضت/استلمت مبلغ التجمع/اللقاء
 * التكاملي بالكامل kin (collected/received the
 * integrative gathering/meeting amount in full,
 * Integrationstreffenbeitrag/
 * Integrationsbegegnungsbeitrag komplett bekommen
 * fresh; التواصلي already read — neighbour), لسه فلوس
 * الحصة ما اتبهرجتليش/ما اترصعتليش خالص kin owing
 * (اتلعلعت/اتبرقشت + اتلألأت/scintillated already read
 * — neighbours swapped; session/lesson money has still
 * not phosphoresced/lambently shone forth for me at
 * all, Sitzungsgeld/Stundengeld noch gar nicht
 * hervorgeschillert/hervorgephosphoresziert worden
 * fresh), دفع تسعة وستين تمن الحصة بس/paid a
 * sixty-ninth of the lesson price/nur ein
 * Neunundsechzigstel des Stundenpreises bezahlt
 * partial, حضر من لحظة بداية التجمع/اللقاء التكاملي +
 * حضر بداية التجمع التكاملي/present from the moment
 * the integrative gathering/meeting started/ab dem
 * Moment des Integrationstreffenstarts/
 * Integrationsbegegnungsstarts anwesend present, ما
 * حضرش التجمع/اللقاء التكاملي النهاردة خالص + ما
 * حضرش التجمع التكاملي خالص/did not attend the
 * integrative gathering/meeting at all today/war
 * überhaupt nicht bei dem heutigen
 * Integrationstreffen/bei der heutigen
 * Integrationsbegegnung absent, درس لايف عبر يوبو/
 * تطبيق يوبو variants (حصة لايف عبر/درس مباشر عبر/درس
 * لايف على, live/online lesson via yubo/yubo app,
 * Live-/Online-Stunde über Yubo/Yubo App) platform
 * (نيمو + bare ميكو already read — neighbours,
 * swapped), وجاهية/حضوري في مقر المدرسة الغواتيمالية/
 * النيكاراغوية, face to face at the guatemalan/
 * nicaraguan school, Präsenz in der
 * guatemaltekischen/nicaraguanischen Schule offline
 * (البليزية/الهندوراسية already read — neighbour),
 * اتزحزح/اتزال من جدول الحصص cancelled (اتزحزح/اتزال
 * من الجدول/was displaced/ousted off the schedule/aus
 * dem Stundenplan verdrängt/verstoßen worden fresh;
 * اتجمد/اتعطل + اتنحى/shifted/verschoben already read
 * — swapped), تجمع/لقاء تكاملي مجاني بالكامل,
 * completely/wholly free integrative gathering/
 * meeting, völlig kostenloses Integrationstreffen/
 * gänzlich kostenlose Integrationsbegegnung exempt
 * (تجمع/لقاء تواصلي مجاني بالكامل already read —
 * neighbour), uncovered numeral kin: Phoenician tens
 * (U+10917/10918 = 10/20) + ones (U+10916 = 1,
 * repeated additively) composites (date read '',
 * label dropped the tens to 01 / garbled; standalone
 * Phoenician tens/ones already read — neighbour,
 * Nabataean tens+ones already read), Greek acrophonic
 * one, Roman Ⅻ and fraction glyphs stay invalid —
 * Roman/acrophonic non-positional ruled, fraction
 * partial stays partial), كل مائة وتسعة وعشرين شهر/
 * مائة وتمانية وعشرين يوم/أربعة وستين سنة وست شهور
 * frequencies advancing monthly (كل مائة وتمانية
 * وعشرين شهر already read — neighbour), finance
 * categories (عوائد بيع روايات الشلال/waterfall novel
 * sales revenue/Einnahmen aus Verkauf von
 * Wasserfallromanen income, تكاليف شراء مظاريف
 * الورق/paper envelope(s) purchase costs/Ausgaben
 * für Briefumschlägeanschaffung expense) signing 0
 * (عوائد بيع روايات المنارة + تكاليف شراء دبابيس
 * الورق + singular Briefumschlaganschaffung already
 * read — swapped), joined hexacosacash/hexacosa-money
 * placeholders reaching parents (spaced hexacosa
 * cash and هيكساكوسا كاش/هيكساكوسا موني kin too;
 * pentacosacash kin already read — neighbour),
 * homework أتقنت إملاء/أحسنت خط تمارين الواجب كلها/
 * mastered dictation/perfected handwriting all the
 * homework exercises completely/in allen
 * Hausaufgabenübungen gänzlich erstrahlt/
 * phosphoresziert + ما أتقنتش إملاء/ما أحسنتش خط
 * تمارين الواجب/have not mastered dictation all the
 * homework exercises completely/nicht in allen
 * Hausaufgabenübungen gänzlich erstrahlt (أتقنت
 * كلام/قراءة + geglitzert/geschillert already read —
 * swapped).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round138LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ التجمع التكاملي بالكامل', 'استلمت مبلغ التجمع التكاملي بالكامل', 'قبضت مبلغ اللقاء التكاملي بالكامل', 'استلمت مبلغ اللقاء التكاملي بالكامل', 'collected the integrative gathering amount in full', 'received the integrative gathering amount in full', 'collected the integrative meeting amount in full', 'received the integrative meeting amount in full', 'Integrationstreffenbeitrag komplett bekommen', 'Integrationsbegegnungsbeitrag komplett bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتبهرجتليش خالص', 'لسه فلوس الدرس ما اتبهرجتليش خالص', 'لسه فلوس الحصة ما اترصعتليش خالص', 'لسه فلوس الدرس ما اترصعتليش خالص', 'session money has still not phosphoresced forth for me at all', 'lesson money has still not phosphoresced forth for me at all', 'session money has still not lambently shone forth for me at all', 'lesson money has still not lambently shone forth for me at all', 'Sitzungsgeld ist bei mir noch gar nicht hervorgeschillert worden', 'Stundengeld ist bei mir noch gar nicht hervorgeschillert worden', 'Sitzungsgeld ist bei mir noch gar nicht hervorgephosphoresziert worden', 'Stundengeld ist bei mir noch gar nicht hervorgephosphoresziert worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع تسعة وستين تمن الحصة بس', 'دفع تسعه وستين تمن الحصة بس', 'paid a sixty-ninth of the lesson price', 'nur ein Neunundsechzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية التجمع التكاملي', 'حضر من لحظة بداية اللقاء التكاملي', 'حضر بداية التجمع التكاملي', 'present from the moment the integrative gathering started', 'present from the moment the integrative meeting started', 'ab dem Moment des Integrationstreffenstarts anwesend', 'ab dem Moment des Integrationsbegegnungsstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش التجمع التكاملي النهاردة خالص', 'ما حضرش اللقاء التكاملي النهاردة خالص', 'ما حضرش التجمع التكاملي خالص', 'did not attend the integrative gathering at all today', 'did not attend the integrative meeting at all today', 'war überhaupt nicht bei dem heutigen Integrationstreffen', 'war überhaupt nicht bei der heutigen Integrationsbegegnung']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر يوبو', 'حصة لايف عبر يوبو', 'درس مباشر عبر يوبو', 'درس لايف على يوبو', 'live lesson via yubo', 'online lesson via yubo app', 'Live-Stunde über Yubo', 'Online-Stunde über Yubo App', 'درس لايف عبر تطبيق يوبو', 'حصة لايف عبر تطبيق يوبو', 'درس مباشر عبر تطبيق يوبو', 'درس لايف على تطبيق يوبو', 'live lesson via the yubo app', 'online lesson via the yubo app', 'Live-Stunde über die Yubo App', 'Online-Stunde über die Yubo App']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة الغواتيمالية', 'حضوري في مقر المدرسة الغواتيمالية', 'face to face at the guatemalan school', 'Präsenz in der guatemaltekischen Schule', 'وجاهية في مقر المدرسة النيكاراغوية', 'حضوري في مقر المدرسة النيكاراغوية', 'face to face at the nicaraguan school', 'Präsenz in der nicaraguanischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتزحزح من جدول الحصص', 'اتزحزح من الجدول', 'was displaced off the schedule', 'aus dem Stundenplan verdrängt worden', 'was ousted off the schedule', 'aus dem Stundenplan verstoßen worden', 'اتزال من جدول الحصص', 'اتزال من الجدول']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['تجمع تكاملي مجاني بالكامل', 'لقاء تكاملي مجاني بالكامل', 'completely free integrative gathering', 'wholly free integrative meeting', 'completely free integrative meeting', 'wholly free integrative gathering', 'völlig kostenloses Integrationstreffen', 'gänzlich kostenlose Integrationsbegegnung']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('تجمع تواصلي مجاني بالكامل'), 'exempted', 'neighbor تجمع تواصلي مجاني بالكامل already read');
eq(normalizeRecordedToken('درس لايف عبر نيمو'), 'online', 'neighbor نيمو already read (swapped)');
eq(normalizeRecordedToken('درس لايف عبر ميكو'), 'online', 'neighbor bare ميكو already read (swapped)');
eq(normalizeRecordedToken('اتجمد من جدول الحصص'), 'cancelled', 'neighbor اتجمد already read (swapped)');
eq(normalizeRecordedToken('اتنحى من جدول الحصص'), 'cancelled', 'neighbor اتنحى already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتلعلعتليش خالص'), 'not_paid', 'neighbor اتلعلعت already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتلألأتليش خالص'), 'not_paid', 'neighbor اتلألأت already read (swapped)');

// --- 4. Phoenician tens + ones composite numeral kin.
const cp = (c: number) => String.fromCodePoint(c);
const PTEN = (d: number) => cp(d === 10 ? 0x10917 : 0x10918); // Phoenician 10/20
const PONE = cp(0x10916); // Phoenician one, repeated additively
const NUM_CASES: Array<[string, string, string]> = [
  ['phoenician-ten one day', `${PTEN(10)}${PONE}/12/2026`, '2026-12-11'],
  ['phoenician-ten two-ones day', `${PTEN(10)}${PONE}${PONE}/12/2026`, '2026-12-12'],
  ['phoenician-ten three-ones day', `${PTEN(10)}${PONE}${PONE}${PONE}/12/2026`, '2026-12-13'],
  ['phoenician-ten five-ones day', `${PTEN(10)}${PONE.repeat(5)}/12/2026`, '2026-12-15'],
  ['phoenician-twenty one day', `${PTEN(20)}${PONE}/12/2026`, '2026-12-21'],
  ['phoenician-twenty two-ones day', `${PTEN(20)}${PONE}${PONE}/12/2026`, '2026-12-22'],
  ['phoenician-twenty three-ones day', `${PTEN(20)}${PONE}${PONE}${PONE}/12/2026`, '2026-12-23'],
  ['phoenician-twenty five-ones day', `${PTEN(20)}${PONE.repeat(5)}/12/2026`, '2026-12-25'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${PTEN(10)}/12/2026`), '2026-12-10', 'neighbor phoenician standalone ten already read');
eq(normalizeDateToISO(`${PONE}/12/2026`), '2026-12-01', 'neighbor phoenician standalone one already read');
eq(normalizeDateToISO(`〸${cp(0x10142)}/12/2026`), '', 'date greek acrophonic one stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل مائة وتسعة وعشرين شهر', '2037-09-21', 0.78],
  ['كل مائه وتسعه وعشرين شهر', '2037-09-21', 0.78],
  ['every one hundred twenty-nine months', '2037-09-21', 0.78],
  ['alle einhundertneunundzwanzig Monate', '2037-09-21', 0.78],
  ['كل مائة وتمانية وعشرين يوم', '2027-04-28', 23.44],
  ['كل مائه وتمانيه وعشرين يوم', '2027-04-28', 23.44],
  ['every one hundred twenty-eight days', '2027-04-28', 23.44],
  ['alle einhundertachtundzwanzig Tage', '2027-04-28', 23.44],
  ['كل أربعة وستين سنة وست شهور', '2091-06-21', 0.13],
  ['كل اربعه وستين سنه وست شهور', '2091-06-21', 0.13],
  ['every sixty-four years and six months', '2091-06-21', 0.13],
  ['alle vierundsechzig Jahre und sechs Monate', '2091-06-21', 0.13],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['عوائد بيع روايات الشلال', 'waterfall novel sales revenue', 'Einnahmen aus Verkauf von Wasserfallromanen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['تكاليف شراء مظاريف الورق', 'paper envelope purchase costs', 'paper envelopes purchase costs', 'Ausgaben für Briefumschlägeanschaffung'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات المنارة', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor روايات المنارة already read');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء دبابيس الورق', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor دبابيس already signed (swapped)');
eq(getSignedTransactionAmount({ type: 'Ausgaben für Briefumschlaganschaffung', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor singular Briefumschlag already signed (swapped)');

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your hexacosacash number here', 'write your hexacosacash number here', 'add your hexacosacash number please', 'hexacosacash nummer hier eintragen', 'سجل رقم هيكساكوسا كاش هنا', 'ضيف رقم هيكساكوسا كاش لو سمحت', 'سجل رقم هيكساكوساكاش هنا', 'ضيف رقم هيكساكوساكاش لو سمحت', 'hexacosacash number goes here', 'type your hexacosa cash number here', 'write your hexacosa cash number here', 'add your hexacosa cash number please', 'hexacosa cash nummer hier eintragen', 'hexacosa cash number goes here', 'type your hexacosa money number here', 'write your hexacosa money number here', 'add your hexacosa money number please', 'hexacosa money nummer hier eintragen', 'سجل رقم هيكساكوسا موني هنا', 'ضيف رقم هيكساكوسا موني لو سمحت', 'hexacosa money number goes here']) {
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
for (const hw of ['أتقنت إملاء تمارين الواجب كلها', 'أحسنت إملاء تمارين الواجب كلها', 'أتقنت خط تمارين الواجب كلها', 'أحسنت خط تمارين الواجب كلها', 'mastered dictation all the homework exercises completely', 'perfected handwriting all the homework exercises completely', 'mastered handwriting all the homework exercises completely', 'perfected dictation all the homework exercises completely', 'in allen Hausaufgabenübungen gänzlich erstrahlt', 'in allen Hausaufgabenübungen gänzlich phosphoresziert']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أتقنتش إملاء تمارين الواجب', 'ما أحسنتش إملاء تمارين الواجب', 'ما أتقنتش خط تمارين الواجب', 'ما أحسنتش خط تمارين الواجب', 'have not mastered dictation all the homework exercises completely', 'have not mastered handwriting all the homework exercises completely', 'nicht in allen Hausaufgabenübungen gänzlich erstrahlt', 'nicht in allen Hausaufgabenübungen gänzlich phosphoresziert']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R137/R136 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ التجمع التواصلي بالكامل'), 'paid', 'neighbor R137 paid');
eq(normalizeRecordedToken('قبضت مبلغ التجمع الترابطي بالكامل'), 'paid', 'neighbor R136 paid');
eq(normalizeRecordedToken('تجمع تواصلي مجاني بالكامل'), 'exempted', 'neighbor R137 exempt');
eq(normalizeRecordedToken('تجمع ترابطي مجاني بالكامل'), 'exempted', 'neighbor R136 exempt');
eq(normalizeRecordedToken('درس لايف عبر نيمو'), 'online', 'neighbor R137 online');
eq(normalizeRecordedToken('درس لايف عبر يوناو'), 'online', 'neighbor R136 online');
eq(normalizeRecordedToken('اتجمد من جدول الحصص'), 'cancelled', 'neighbor R137 cancelled');
eq(normalizeRecordedToken('اتوارى من جدول الحصص'), 'cancelled', 'neighbor R136 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وتمانية وعشرين شهر'), '2037-08-21', 'neighbor R137 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وسبعة وعشرين شهر'), '2037-07-21', 'neighbor R136 frequency');
const cp2 = (c: number) => String.fromCodePoint(c);
eq(normalizeDateToISO(`${cp2(0x108AD)}${cp2(0x108A9)}/12/2026`), '2026-12-13', 'neighbor R137 nabataean numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp2(0x108AD)}${cp2(0x108A9)}/12/2026`), '2026-12-13', 'neighbor R137 nabataean label');
eq(normalizeDateToISO(`${cp2(0x1085B)}${cp2(0x1085A)}/12/2026`), '2026-12-13', 'neighbor R136 aramaic numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp2(0x1085B)}${cp2(0x1085A)}/12/2026`), '2026-12-13', 'neighbor R136 aramaic label');
eq(buildPaymentMethodLines({ instaPayId: 'type your pentacosacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R137 pentacosacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your tetracosacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R136 tetracosacash placeholder suppressed');
eq(cardHw('أتقنت كلام تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R137 homework');
eq(cardHw('أتقنت ترجمة تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R136 homework');
eq(cardHw('أتقنت قراءة تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor قراءة already read (swapped)');
eq(cardHw('in allen Hausaufgabenübungen gänzlich geglitzert').homeworkPctLabel, '100%', 'neighbor geglitzert already read (swapped)');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات المنارة', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R137 finance');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات الميناء', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R136 finance');

console.log(`review23Round138LessonsMoney: ${n} assertions passed`);
