/** Review23 round133 LESSONS/MONEY.
 * Fresh beyond R132 (checklist R131+R132 deduped; every
 * group probe-failed before the fix, already-read forms
 * swapped out): قبضت/استلمت مبلغ التجمع/اللقاء
 * التضامني بالكامل kin (collected/received the
 * solidarity gathering/meeting amount in full,
 * Solidaritätstreffenbeitrag/
 * Solidaritätsbegegnungsbeitrag komplett bekommen
 * fresh, probe-failed in R132 and left as marker;
 * التعاوني already read — neighbour), لسه فلوس
 * الحصة ما اتبهيتليش/ما اتزهتليش خالص kin owing
 * (اتبرق/اتوهجت/اتنورت/اتضوت already read —
 * neighbours swapped; session/lesson money has still
 * not beamed/blazed forth for me at all,
 * Sitzungsgeld/Stundengeld noch gar nicht
 * hervorgeflackert/hervorgeflammt worden fresh;
 * shone forth/hervorgestrahlt already read — swapped),
 * دفع أربعة وستين تمن الحصة بس/paid a sixty-fourth of
 * the lesson price/nur ein Vierundsechzigstel des
 * Stundenpreises bezahlt partial, حضر من لحظة بداية
 * التجمع/اللقاء التضامني + حضر بداية التجمع
 * التضامني/present from the moment the solidarity
 * gathering/meeting started/ab dem Moment des
 * Solidaritätstreffenstarts/
 * Solidaritätsbegegnungsstarts anwesend present, ما
 * حضرش التجمع/اللقاء التضامني النهاردة خالص + ما
 * حضرش التجمع التضامني خالص/did not attend the
 * solidarity gathering/meeting at all today/war
 * überhaupt nicht bei dem heutigen
 * Solidaritätstreffen/bei der heutigen
 * Solidaritätsbegegnung absent, درس لايف عبر أزار
 * variants (حصة لايف عبر/درس مباشر عبر/درس لايف على
 * أزار, live/online lesson via azar/azar app,
 * Live-/Online-Stunde über Azar/Azar App) platform
 * (تانجو/tango and لايكي/likee already read —
 * neighbours, swapped), وجاهية/حضوري في مقر المدرسة
 * الكوبية/البورتوريكية, face to face at the
 * cuban/puerto rican school, Präsenz in der
 * kubanischen/puertoricanischen Schule offline
 * (الدومينيكية/الهاييتية already read — neighbour),
 * اتهرب/اتملص من جدول الحصص cancelled
 * (اتهرب/اتملص من الجدول/was evaded/eluded off
 * the schedule/aus dem Stundenplan umgangen/
 * ausgewichen worden fresh; اتتجنب/اتتحاشى already
 * read — swapped), تجمع/لقاء تضامني مجاني بالكامل,
 * completely/wholly free solidarity
 * gathering/meeting, völlig kostenloses
 * Solidaritätstreffen/gänzlich kostenlose
 * Solidaritätsbegegnung exempt (تجمع/لقاء تعاوني
 * مجاني بالكامل already read — neighbour), uncovered
 * numeral kin: Indic Siyaq tens (U+1EC7A-1EC7C =
 * 10/20/30) + prefixed ones 3-9 (U+1ECA5-1ECAB)
 * composites (date dropped the tens to 03/09, label
 * read ''; tens+prefixed 1/2 already read R132 —
 * neighbour swapped, standalone prefixed ones
 * already read), thirty+prefixed-three out-of-range,
 * Greek acrophonic one, Roman Ⅻ and fraction glyphs
 * stay invalid — Roman/acrophonic non-positional
 * ruled, fraction partial stays partial), كل مائة
 * وأربعة وعشرين شهر/مائة وثلاثة وعشرين يوم/تسعة
 * وخمسين سنة وست شهور frequencies advancing monthly
 * (كل مائة وثلاثة وعشرين شهر already read —
 * neighbour), finance categories (عوائد بيع روايات
 * الغابة/forest novel sales revenue/Einnahmen aus
 * Verkauf von Waldromanen income, تكاليف شراء برايات
 * الأقلام/pencil sharpener(s) purchase costs/Ausgaben
 * für Bleistiftspitzeranschaffung expense) signing 0
 * (عوائد بيع روايات البحر Arabic/EN already read,
 * تكاليف شراء أقلام الرصاص already read — swapped),
 * joined henicosacash/henicosa-money placeholders
 * reaching parents (spaced henicosa cash and
 * هينيكوسا كاش/هينيكوسا موني kin too; icosacash kin
 * already read — neighbour), homework أتقنت
 * تلخيص/أحسنت كتابة تمارين الواجب كلها/mastered
 * summarizing/perfected writing all the homework
 * exercises completely/in allen
 * Hausaufgabenübungen gänzlich geprangt/geschillert +
 * ما أتقنتش تلخيص/ما أحسنتش كتابة تمارين
 * الواجب/have not mastered summarizing all the
 * homework exercises completely/nicht in allen
 * Hausaufgabenübungen gänzlich geprangt (أتقنت
 * مراجعة/mastered reviewing/geblend/gegleißt already
 * read — swapped; geglänzt/gestrahlt also already
 * read).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round133LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ التجمع التضامني بالكامل', 'استلمت مبلغ التجمع التضامني بالكامل', 'قبضت مبلغ اللقاء التضامني بالكامل', 'استلمت مبلغ اللقاء التضامني بالكامل', 'collected the solidarity gathering amount in full', 'received the solidarity gathering amount in full', 'collected the solidarity meeting amount in full', 'received the solidarity meeting amount in full', 'Solidaritätstreffenbeitrag komplett bekommen', 'Solidaritätsbegegnungsbeitrag komplett bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتبهيتليش خالص', 'لسه فلوس الدرس ما اتبهيتليش خالص', 'لسه فلوس الحصة ما اتزهتليش خالص', 'لسه فلوس الدرس ما اتزهتليش خالص', 'session money has still not beamed forth for me at all', 'lesson money has still not beamed forth for me at all', 'session money has still not blazed forth for me at all', 'lesson money has still not blazed forth for me at all', 'Sitzungsgeld ist bei mir noch gar nicht hervorgeflackert worden', 'Stundengeld ist bei mir noch gar nicht hervorgeflackert worden', 'Sitzungsgeld ist bei mir noch gar nicht hervorgeflammt worden', 'Stundengeld ist bei mir noch gar nicht hervorgeflammt worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع أربعة وستين تمن الحصة بس', 'دفع اربعة وستين تمن الحصة بس', 'paid a sixty-fourth of the lesson price', 'nur ein Vierundsechzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية التجمع التضامني', 'حضر من لحظة بداية اللقاء التضامني', 'حضر بداية التجمع التضامني', 'present from the moment the solidarity gathering started', 'present from the moment the solidarity meeting started', 'ab dem Moment des Solidaritätstreffenstarts anwesend', 'ab dem Moment des Solidaritätsbegegnungsstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش التجمع التضامني النهاردة خالص', 'ما حضرش اللقاء التضامني النهاردة خالص', 'ما حضرش التجمع التضامني خالص', 'did not attend the solidarity gathering at all today', 'did not attend the solidarity meeting at all today', 'war überhaupt nicht bei dem heutigen Solidaritätstreffen', 'war überhaupt nicht bei der heutigen Solidaritätsbegegnung']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر أزار', 'حصة لايف عبر أزار', 'درس مباشر عبر أزار', 'درس لايف على أزار', 'live lesson via azar', 'online lesson via azar app', 'Live-Stunde über Azar', 'Online-Stunde über Azar App']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة الكوبية', 'حضوري في مقر المدرسة الكوبية', 'face to face at the cuban school', 'Präsenz in der kubanischen Schule', 'وجاهية في مقر المدرسة البورتوريكية', 'حضوري في مقر المدرسة البورتوريكية', 'face to face at the puerto rican school', 'Präsenz in der puertoricanischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتهرب من جدول الحصص', 'اتهرب من الجدول', 'was evaded off the schedule', 'aus dem Stundenplan umgangen worden', 'was eluded off the schedule', 'aus dem Stundenplan ausgewichen worden', 'اتهربت من جدول الحصص', 'اتملص من جدول الحصص', 'اتملص من الجدول', 'اتملصت من جدول الحصص']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['تجمع تضامني مجاني بالكامل', 'لقاء تضامني مجاني بالكامل', 'completely free solidarity gathering', 'wholly free solidarity meeting', 'completely free solidarity meeting', 'wholly free solidarity gathering', 'völlig kostenloses Solidaritätstreffen', 'gänzlich kostenlose Solidaritätsbegegnung']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('تجمع تعاوني مجاني بالكامل'), 'exempted', 'neighbor تجمع تعاوني مجاني بالكامل already read');
eq(normalizeRecordedToken('درس لايف عبر تانجو'), 'online', 'neighbor تانجو already read (swapped)');
eq(normalizeRecordedToken('درس لايف عبر لايكي'), 'online', 'neighbor لايكي already read (swapped)');
eq(normalizeRecordedToken('اتتجنب من جدول الحصص'), 'cancelled', 'neighbor اتتجنب already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتبرقليش خالص'), 'not_paid', 'neighbor اتبرق already read (swapped)');

// --- 4. Indic Siyaq tens + prefixed ones 3-9 composite numeral kin.
const cp = (c: number) => String.fromCodePoint(c);
const TENS = (d: number) => cp(0x1EC79 + d / 10); // 10/20/30
const PREF = (d: number) => cp(0x1ECA2 + d); // prefixed ones 1-9
const NUM_CASES: Array<[string, string, string]> = [
  ['indic-ten pref-three day', `${TENS(10)}${PREF(3)}/12/2026`, '2026-12-13'],
  ['indic-ten pref-nine day', `${TENS(10)}${PREF(9)}/12/2026`, '2026-12-19'],
  ['indic-twenty pref-three day', `${TENS(20)}${PREF(3)}/12/2026`, '2026-12-23'],
  ['indic-twenty pref-nine day', `${TENS(20)}${PREF(9)}/12/2026`, '2026-12-29'],
  ['indic-ten pref-five day', `${TENS(10)}${PREF(5)}/12/2026`, '2026-12-15'],
  ['indic-twenty pref-five day', `${TENS(20)}${PREF(5)}/12/2026`, '2026-12-25'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${TENS(30)}${PREF(3)}/12/2026`), '', 'date indic-thirty pref-three stays invalid');
eq(extractLessonLabelIsoDate(`حصة ${TENS(30)}${PREF(3)}/12/2026`), '', 'label indic-thirty pref-three stays invalid');
eq(normalizeDateToISO(`〸${cp(0x10142)}/12/2026`), '', 'date greek acrophonic one stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل مائة وأربعة وعشرين شهر', '2037-04-21', 0.81],
  ['كل مائة واربعة وعشرين شهر', '2037-04-21', 0.81],
  ['every one hundred twenty-four months', '2037-04-21', 0.81],
  ['alle einhundertvierundzwanzig Monate', '2037-04-21', 0.81],
  ['كل مائة وثلاثة وعشرين يوم', '2027-04-23', 24.39],
  ['كل مائة وتلاتة وعشرين يوم', '2027-04-23', 24.39],
  ['every one hundred twenty-three days', '2027-04-23', 24.39],
  ['alle einhundertdreiundzwanzig Tage', '2027-04-23', 24.39],
  ['كل تسعة وخمسين سنة وست شهور', '2086-06-21', 0.14],
  ['كل تسعه وخمسين سنة وست شهور', '2086-06-21', 0.14],
  ['every fifty-nine years and six months', '2086-06-21', 0.14],
  ['alle neunundfünfzig Jahre und sechs Monate', '2086-06-21', 0.14],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['عوائد بيع روايات الغابة', 'forest novel sales revenue', 'Einnahmen aus Verkauf von Waldromanen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['تكاليف شراء برايات الأقلام', 'pencil sharpener purchase costs', 'pencil sharpeners purchase costs', 'Ausgaben für Bleistiftspitzeranschaffung'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات النهر', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor روايات نهر already read');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء أقلام الرصاص', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor أقلام رصاص already signed (swapped)');

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your henicosacash number here', 'write your henicosacash number here', 'add your henicosacash number please', 'henicosacash nummer hier eintragen', 'سجل رقم هينيكوسا كاش هنا', 'ضيف رقم هينيكوسا كاش لو سمحت', 'سجل رقم هينيكوساكاش هنا', 'ضيف رقم هينيكوساكاش لو سمحت', 'henicosacash number goes here', 'type your henicosa cash number here', 'write your henicosa cash number here', 'add your henicosa cash number please', 'henicosa cash nummer hier eintragen', 'henicosa cash number goes here', 'type your henicosa money number here', 'write your henicosa money number here', 'add your henicosa money number please', 'henicosa money nummer hier eintragen', 'سجل رقم هينيكوسا موني هنا', 'ضيف رقم هينيكوسا موني لو سمحت', 'henicosa money number goes here']) {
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
for (const hw of ['أتقنت تلخيص تمارين الواجب كلها', 'أحسنت تلخيص تمارين الواجب كلها', 'أتقنت كتابة تمارين الواجب كلها', 'أحسنت كتابة تمارين الواجب كلها', 'mastered summarizing all the homework exercises completely', 'perfected writing all the homework exercises completely', 'mastered writing all the homework exercises completely', 'perfected summarizing all the homework exercises completely', 'in allen Hausaufgabenübungen gänzlich geprangt', 'in allen Hausaufgabenübungen gänzlich geschillert']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أتقنتش تلخيص تمارين الواجب', 'ما أحسنتش تلخيص تمارين الواجب', 'ما أتقنتش كتابة تمارين الواجب', 'ما أحسنتش كتابة تمارين الواجب', 'have not mastered summarizing all the homework exercises completely', 'have not mastered writing all the homework exercises completely', 'nicht in allen Hausaufgabenübungen gänzlich geprangt', 'nicht in allen Hausaufgabenübungen gänzlich geschillert']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R132/R131 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ التجمع التعاوني بالكامل'), 'paid', 'neighbor R132 paid');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التشاركي بالكامل'), 'paid', 'neighbor R131 paid');
eq(normalizeRecordedToken('تجمع تعاوني مجاني بالكامل'), 'exempted', 'neighbor R132 exempt');
eq(normalizeRecordedToken('تجمع تشاركي مجاني بالكامل'), 'exempted', 'neighbor R131 exempt');
eq(normalizeRecordedToken('درس لايف عبر تانجو'), 'online', 'neighbor R132 online');
eq(normalizeRecordedToken('درس لايف عبر ميكو'), 'online', 'neighbor R131 online');
eq(normalizeRecordedToken('اتتجنب من جدول الحصص'), 'cancelled', 'neighbor R132 cancelled');
eq(normalizeRecordedToken('اتنبذ من جدول الحصص'), 'cancelled', 'neighbor R131 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وثلاثة وعشرين شهر'), '2037-03-21', 'neighbor R132 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة واثنين وعشرين شهر'), '2037-02-21', 'neighbor R131 frequency');
eq(normalizeDateToISO(`${TENS(10)}${PREF(1)}/12/2026`), '2026-12-11', 'neighbor R132 indic siyaq prefixed numerals');
eq(extractLessonLabelIsoDate(`حصة ${TENS(10)}${PREF(1)}/12/2026`), '2026-12-11', 'neighbor R132 indic siyaq prefixed label');
eq(normalizeDateToISO(`${TENS(10)}${cp(0x1ECB1)}/12/2026`), '2026-12-11', 'neighbor R131 indic siyaq alt numerals');
eq(extractLessonLabelIsoDate(`حصة ${TENS(10)}${cp(0x1ECB1)}/12/2026`), '2026-12-11', 'neighbor R131 indic siyaq alt label');
eq(buildPaymentMethodLines({ instaPayId: 'type your icosacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R132 icosacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your nonadecacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R131 nonadecacash placeholder suppressed');
eq(cardHw('أتقنت مراجعة تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R132 homework');
eq(cardHw('أتقنت تمرين تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R131 homework');
eq(cardHw('in allen Hausaufgabenübungen gänzlich geglänzt').homeworkPctLabel, '100%', 'neighbor geglänzt already read (swapped)');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات النهر', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R132 finance');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات الجبل', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R131 finance');

console.log(`review23Round133LessonsMoney: ${n} assertions passed`);
