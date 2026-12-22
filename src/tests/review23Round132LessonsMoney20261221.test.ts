/** Review23 round132 LESSONS/MONEY.
 * Fresh beyond R131 (checklist R130+R131 deduped; every
 * group probe-failed before the fix, already-read forms
 * swapped out): قبضت/استلمت مبلغ التجمع/اللقاء
 * التعاوني بالكامل kin (collected/received the
 * cooperative gathering/meeting amount in full,
 * Kooperationstreffenbeitrag/
 * Kooperationsbegegnungsbeitrag komplett bekommen
 * fresh, probe-failed in R131 and left as marker;
 * التشاركي already read — neighbour), لسه فلوس
 * الحصة ما اتزهاليش/ما اتضياليش خالص kin owing
 * (اتألق/اتبهى already read — neighbours swapped;
 * session/lesson money has still not radiated forth
 * for me at all, Sitzungsgeld/Stundengeld noch gar
 * nicht hervorgeglitzert worden fresh), دفع تلاتة
 * وستين تمن الحصة بس/paid a sixty-third of the
 * lesson price/nur ein Dreiundsechzigstel des
 * Stundenpreises bezahlt partial, حضر من لحظة بداية
 * التجمع/اللقاء التعاوني + حضر بداية التجمع
 * التعاوني/present from the moment the cooperative
 * gathering/meeting started/ab dem Moment des
 * Kooperationstreffenstarts/
 * Kooperationsbegegnungsstarts anwesend present, ما
 * حضرش التجمع/اللقاء التعاوني النهاردة خالص + ما
 * حضرش التجمع التعاوني خالص/did not attend the
 * cooperative gathering/meeting at all today/war
 * überhaupt nicht bei dem heutigen
 * Kooperationstreffen/bei der heutigen
 * Kooperationsbegegnung absent, درس لايف عبر تانجو
 * variants (حصة لايف عبر/درس مباشر عبر/درس لايف على
 * تانجو, live/online lesson via tango/tango app,
 * Live-/Online-Stunde über Tango/Tango App) platform
 * (ميكو/mico and وياك/weyak already read —
 * neighbours, swapped), وجاهية/حضوري في مقر المدرسة
 * الدومينيكية/الهاييتية, face to face at the
 * dominican/haitian school, Präsenz in der
 * dominikanischen/haitianischen Schule offline
 * (الجامايكية/الترينيدادية already read — neighbour),
 * اتتجنب/اتتحاشى من جدول الحصص cancelled
 * (اتتجنب/اتتحاشى من الجدول/was shunned/avoided off
 * the schedule/aus dem Stundenplan gemieden/
 * vermieden worden fresh; اتنبذ/اتلفظ already read —
 * swapped), تجمع/لقاء تعاوني مجاني بالكامل,
 * completely/wholly free cooperative
 * gathering/meeting, völlig kostenloses
 * Kooperationstreffen/gänzlich kostenlose
 * Kooperationsbegegnung exempt (تجمع/لقاء تشاركي
 * مجاني بالكامل already read — neighbour), uncovered
 * numeral kin: Indic Siyaq tens (U+1EC7A-1EC7C =
 * 10/20/30) + prefixed ones (U+1ECA3/1ECA4 = 1/2)
 * composites (date read '' / label dropped the tens to
 * 01/02; tens+alternate ones already read R131,
 * Ottoman tens+alternate ones already read —
 * neighbours swapped, standalone prefixed ones
 * already read), thirty+prefixed-two out-of-range,
 * Greek acrophonic one, Roman Ⅻ and fraction glyphs
 * stay invalid — Roman/acrophonic non-positional
 * ruled, fraction partial stays partial), كل مائة
 * وثلاثة وعشرين شهر/مائة واثنين وعشرين يوم/ثمانية
 * وخمسين سنة وست شهور frequencies advancing monthly
 * (كل مائة واثنين وعشرين شهر already read —
 * neighbour), finance categories (عوائد بيع روايات
 * النهر/river novel sales revenue/Einnahmen aus
 * Verkauf von Flussromanen income, تكاليف شراء أقلام
 * الرصاص/pencil(s) purchase costs/Ausgaben für
 * Bleistiftanschaffung expense) signing 0 (عوائد بيع
 * روايات الجبل/تكاليف شراء مساطر الخشب already read
 * — swapped), joined icosacash/icosa-money
 * placeholders reaching parents (spaced icosa cash
 * and إيكوسا كاش/إيكوسا موني kin too; nonadecacash
 * kin already read — neighbour), homework أتقنت
 * مراجعة/أحسنت حفظ تمارين الواجب كلها/mastered
 * reviewing/perfected memorizing all the homework
 * exercises completely/in allen
 * Hausaufgabenübungen gänzlich geblendet/gegleißt +
 * ما أتقنتش مراجعة/ما أحسنتش حفظ تمارين
 * الواجب/have not mastered reviewing all the
 * homework exercises completely/nicht in allen
 * Hausaufgabenübungen gänzlich geblendet (أتقنت
 * تمرين/mastered exercising/geflimmert/geglitzert
 * already read — swapped; gefunkelt also already
 * read).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round132LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ التجمع التعاوني بالكامل', 'استلمت مبلغ التجمع التعاوني بالكامل', 'قبضت مبلغ اللقاء التعاوني بالكامل', 'استلمت مبلغ اللقاء التعاوني بالكامل', 'collected the cooperative gathering amount in full', 'received the cooperative gathering amount in full', 'collected the cooperative meeting amount in full', 'received the cooperative meeting amount in full', 'Kooperationstreffenbeitrag komplett bekommen', 'Kooperationsbegegnungsbeitrag komplett bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتزهاليش خالص', 'لسه فلوس الدرس ما اتزهاليش خالص', 'لسه فلوس الحصة ما اتضياليش خالص', 'لسه فلوس الدرس ما اتضياليش خالص', 'session money has still not radiated forth for me at all', 'lesson money has still not radiated forth for me at all', 'session money has still not radiated forth for me at all', 'lesson money has still not radiated forth for me at all', 'Sitzungsgeld ist bei mir noch gar nicht hervorgeglitzert worden', 'Stundengeld ist bei mir noch gar nicht hervorgeglitzert worden', 'Sitzungsgeld ist bei mir noch gar nicht hervorgeglitzert worden', 'Stundengeld ist bei mir noch gar nicht hervorgeglitzert worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع تلاتة وستين تمن الحصة بس', 'دفع ثلاثة وستين تمن الحصة بس', 'paid a sixty-third of the lesson price', 'nur ein Dreiundsechzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية التجمع التعاوني', 'حضر من لحظة بداية اللقاء التعاوني', 'حضر بداية التجمع التعاوني', 'present from the moment the cooperative gathering started', 'present from the moment the cooperative meeting started', 'ab dem Moment des Kooperationstreffenstarts anwesend', 'ab dem Moment des Kooperationsbegegnungsstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش التجمع التعاوني النهاردة خالص', 'ما حضرش اللقاء التعاوني النهاردة خالص', 'ما حضرش التجمع التعاوني خالص', 'did not attend the cooperative gathering at all today', 'did not attend the cooperative meeting at all today', 'war überhaupt nicht bei dem heutigen Kooperationstreffen', 'war überhaupt nicht bei der heutigen Kooperationsbegegnung']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر تانجو', 'حصة لايف عبر تانجو', 'درس مباشر عبر تانجو', 'درس لايف على تانجو', 'live lesson via tango', 'online lesson via tango app', 'Live-Stunde über Tango', 'Online-Stunde über Tango App']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة الدومينيكية', 'حضوري في مقر المدرسة الدومينيكية', 'face to face at the dominican school', 'Präsenz in der dominikanischen Schule', 'وجاهية في مقر المدرسة الهاييتية', 'حضوري في مقر المدرسة الهاييتية', 'face to face at the haitian school', 'Präsenz in der haitianischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتتجنب من جدول الحصص', 'اتتجنب من الجدول', 'was shunned off the schedule', 'aus dem Stundenplan gemieden worden', 'was avoided off the schedule', 'aus dem Stundenplan vermieden worden', 'اتتجنبت من جدول الحصص', 'اتتحاشى من جدول الحصص', 'اتتحاشى من الجدول', 'اتتحاشيت من جدول الحصص']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['تجمع تعاوني مجاني بالكامل', 'لقاء تعاوني مجاني بالكامل', 'completely free cooperative gathering', 'wholly free cooperative meeting', 'completely free cooperative meeting', 'wholly free cooperative gathering', 'völlig kostenloses Kooperationstreffen', 'gänzlich kostenlose Kooperationsbegegnung']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('تجمع تشاركي مجاني بالكامل'), 'exempted', 'neighbor تجمع تشاركي مجاني بالكامل already read');
eq(normalizeRecordedToken('درس لايف عبر ميكو'), 'online', 'neighbor ميكو already read (swapped)');
eq(normalizeRecordedToken('درس لايف عبر وياك'), 'online', 'neighbor وياك already read (swapped)');
eq(normalizeRecordedToken('اتنبذ من جدول الحصص'), 'cancelled', 'neighbor اتنبذ already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتألقليش خالص'), 'not_paid', 'neighbor اتألق already read (swapped)');

// --- 4. Indic Siyaq tens + prefixed ones composite numeral kin.
const cp = (c: number) => String.fromCodePoint(c);
const TENS = (d: number) => cp(0x1EC79 + d / 10); // 10/20/30
const PREF = (d: number) => cp(0x1ECA2 + d); // prefixed ones 1-9
const NUM_CASES: Array<[string, string, string]> = [
  ['indic-ten pref-one day', `${TENS(10)}${PREF(1)}/12/2026`, '2026-12-11'],
  ['indic-ten pref-two day', `${TENS(10)}${PREF(2)}/12/2026`, '2026-12-12'],
  ['indic-twenty pref-one day', `${TENS(20)}${PREF(1)}/12/2026`, '2026-12-21'],
  ['indic-twenty pref-two day', `${TENS(20)}${PREF(2)}/12/2026`, '2026-12-22'],
  ['indic-thirty pref-one day', `${TENS(30)}${PREF(1)}/12/2026`, '2026-12-31'],
  ['indic-ten pref-one month', `21/${TENS(10)}${PREF(1)}/2026`, '2026-11-21'],
  ['indic-ten pref-two month', `21/${TENS(10)}${PREF(2)}/2026`, '2026-12-21'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${TENS(30)}${PREF(2)}/12/2026`), '', 'date indic-thirty pref-two stays invalid');
eq(extractLessonLabelIsoDate(`حصة ${TENS(30)}${PREF(2)}/12/2026`), '', 'label indic-thirty pref-two stays invalid');
eq(normalizeDateToISO(`〸${cp(0x10142)}/12/2026`), '', 'date greek acrophonic one stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل مائة وثلاثة وعشرين شهر', '2037-03-21', 0.81],
  ['كل مائة وتلاتة وعشرين شهر', '2037-03-21', 0.81],
  ['every one hundred twenty-three months', '2037-03-21', 0.81],
  ['alle einhundertdreiundzwanzig Monate', '2037-03-21', 0.81],
  ['كل مائة واثنين وعشرين يوم', '2027-04-22', 24.59],
  ['كل مائة واتنين وعشرين يوم', '2027-04-22', 24.59],
  ['every one hundred twenty-two days', '2027-04-22', 24.59],
  ['alle einhundertzweiundzwanzig Tage', '2027-04-22', 24.59],
  ['كل ثمانية وخمسين سنة وست شهور', '2085-06-21', 0.14],
  ['كل تمانية وخمسين سنة وست شهور', '2085-06-21', 0.14],
  ['every fifty-eight years and six months', '2085-06-21', 0.14],
  ['alle achtundfünfzig Jahre und sechs Monate', '2085-06-21', 0.14],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['عوائد بيع روايات النهر', 'river novel sales revenue', 'Einnahmen aus Verkauf von Flussromanen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['تكاليف شراء أقلام الرصاص', 'pencil purchase costs', 'pencils purchase costs', 'Ausgaben für Bleistiftanschaffung'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات الجبل', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor روايات جبل already read');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء مساطر الخشب', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor مساطر خشب already signed (swapped)');

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your icosacash number here', 'write your icosacash number here', 'add your icosacash number please', 'icosacash nummer hier eintragen', 'سجل رقم إيكوسا كاش هنا', 'ضيف رقم إيكوسا كاش لو سمحت', 'سجل رقم إيكوساكاش هنا', 'ضيف رقم إيكوساكاش لو سمحت', 'icosacash number goes here', 'type your icosa cash number here', 'write your icosa cash number here', 'add your icosa cash number please', 'icosa cash nummer hier eintragen', 'icosa cash number goes here', 'type your icosa money number here', 'write your icosa money number here', 'add your icosa money number please', 'icosa money nummer hier eintragen', 'سجل رقم إيكوسا موني هنا', 'ضيف رقم إيكوسا موني لو سمحت', 'icosa money number goes here']) {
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
for (const hw of ['أتقنت مراجعة تمارين الواجب كلها', 'أحسنت مراجعة تمارين الواجب كلها', 'أتقنت حفظ تمارين الواجب كلها', 'أحسنت حفظ تمارين الواجب كلها', 'mastered reviewing all the homework exercises completely', 'perfected memorizing all the homework exercises completely', 'mastered memorizing all the homework exercises completely', 'perfected reviewing all the homework exercises completely', 'in allen Hausaufgabenübungen gänzlich geblendet', 'in allen Hausaufgabenübungen gänzlich gegleißt']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أتقنتش مراجعة تمارين الواجب', 'ما أحسنتش مراجعة تمارين الواجب', 'ما أتقنتش حفظ تمارين الواجب', 'ما أحسنتش حفظ تمارين الواجب', 'have not mastered reviewing all the homework exercises completely', 'have not mastered memorizing all the homework exercises completely', 'nicht in allen Hausaufgabenübungen gänzlich geblendet', 'nicht in allen Hausaufgabenübungen gänzlich gegleißt']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R131/R130 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ التجمع التشاركي بالكامل'), 'paid', 'neighbor R131 paid');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التفاعلي بالكامل'), 'paid', 'neighbor R130 paid');
eq(normalizeRecordedToken('تجمع تشاركي مجاني بالكامل'), 'exempted', 'neighbor R131 exempt');
eq(normalizeRecordedToken('تجمع تفاعلي مجاني بالكامل'), 'exempted', 'neighbor R130 exempt');
eq(normalizeRecordedToken('درس لايف عبر ميكو'), 'online', 'neighbor R131 online');
eq(normalizeRecordedToken('درس لايف عبر وياك'), 'online', 'neighbor R130 online');
eq(normalizeRecordedToken('اتنبذ من جدول الحصص'), 'cancelled', 'neighbor R131 cancelled');
eq(normalizeRecordedToken('اتطرد من جدول الحصص'), 'cancelled', 'neighbor R130 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة واثنين وعشرين شهر'), '2037-02-21', 'neighbor R131 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وواحد وعشرين شهر'), '2037-01-21', 'neighbor R130 frequency');
const cp131 = (c: number) => String.fromCodePoint(c);
eq(normalizeDateToISO(`${TENS(10)}${cp131(0x1ECB1)}/12/2026`), '2026-12-11', 'neighbor R131 indic siyaq alt numerals');
eq(extractLessonLabelIsoDate(`حصة ${TENS(10)}${cp131(0x1ECB1)}/12/2026`), '2026-12-11', 'neighbor R131 indic siyaq alt label');
eq(normalizeDateToISO(`${cp131(0x1ED37)}${cp131(0x1ED2F)}/12/2026`), '2026-12-12', 'neighbor R130 ottoman siyaq alt numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp131(0x1ED37)}${cp131(0x1ED2F)}/12/2026`), '2026-12-12', 'neighbor R130 ottoman siyaq alt label');
eq(normalizeDateToISO(`${cp131(0x1ED0A)}${cp131(0x1ED2F)}/12/2026`), '2026-12-12', 'neighbor ottoman tens+alt already read (swapped)');
eq(buildPaymentMethodLines({ instaPayId: 'type your nonadecacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R131 nonadecacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your octadecacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R130 octadecacash placeholder suppressed');
eq(cardHw('أتقنت تمرين تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R131 homework');
eq(cardHw('أتقنت تدريب تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R130 homework');
eq(cardHw('in allen Hausaufgabenübungen gänzlich gefunkelt').homeworkPctLabel, '100%', 'neighbor gefunkelt already read (swapped)');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات الجبل', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R131 finance');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات الصحراء', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R130 finance');

console.log(`review23Round132LessonsMoney: ${n} assertions passed`);
