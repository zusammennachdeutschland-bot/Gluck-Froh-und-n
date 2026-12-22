/** Review23 round134 LESSONS/MONEY.
 * Fresh beyond R133 (checklist R132+R133 deduped; every
 * group probe-failed before the fix, already-read forms
 * swapped out): قبضت/استلمت مبلغ التجمع/اللقاء
 * التكافلي بالكامل kin (collected/received the
 * mutual-aid gathering/meeting amount in full,
 * Takafultreffenbeitrag/Takafulbegegnungsbeitrag
 * komplett bekommen fresh; التضامني already read —
 * neighbour), لسه فلوس الحصة ما اتساطعتليش/ما
 * اتضوأتليش خالص kin owing (اتبهيت/اتزهت/اتشعشعت
 * already read — neighbours swapped; session/lesson
 * money has still not glistened/scintillated forth for
 * me at all, Sitzungsgeld/Stundengeld noch gar nicht
 * hervorgeglimmt/hervorgeglüht worden fresh;
 * gleamed/shimmered forth + hervorgeschimmert already
 * read — swapped), دفع خمسة وستين تمن الحصة بس/paid a
 * sixty-fifth of the lesson price/nur ein
 * Fünfundsechzigstel des Stundenpreises bezahlt
 * partial, حضر من لحظة بداية التجمع/اللقاء التكافلي
 * + حضر بداية التجمع التكافلي/present from the moment
 * the mutual-aid gathering/meeting started/ab dem
 * Moment des Takafultreffenstarts/
 * Takafulbegegnungsstarts anwesend present, ما حضرش
 * التجمع/اللقاء التكافلي النهاردة خالص + ما حضرش
 * التجمع التكافلي خالص/did not attend the mutual-aid
 * gathering/meeting at all today/war überhaupt nicht
 * bei dem heutigen Takafultreffen/bei der heutigen
 * Takafulbegegnung absent, درس لايف عبر كواي variants
 * (حصة لايف عبر/درس مباشر عبر/درس لايف على كواي,
 * live/online lesson via kwai/kwai app, Live-/Online-
 * Stunde über Kwai/Kwai App) platform (أزار/azar and
 * بيجو/bigo already read — neighbours, swapped),
 * وجاهية/حضوري في مقر المدرسة الغرينادية/السانت
 * لوسية, face to face at the grenadian/saint lucian
 * school, Präsenz in der grenadischen/saint-
 * lucianischen Schule offline (الكوبية/البورتوريكية
 * already read — neighbour; barbadian EN/DE already
 * read — swapped), اتزوغ/اتفر من جدول الحصص cancelled
 * (اتزوغ/اتفر من الجدول/was dodged/skirted off the
 * schedule/aus dem Stundenplan umschifft/umkurvt
 * worden fresh; اتهرب/اتملص already read — swapped),
 * تجمع/لقاء تكافلي مجاني بالكامل, completely/wholly
 * free mutual-aid gathering/meeting, völlig
 * kostenloses Takafultreffen/gänzlich kostenlose
 * Takafulbegegnung exempt (تجمع/لقاء تضامني مجاني
 * بالكامل already read — neighbour), uncovered numeral
 * kin: Kharoshthi tens (U+10A44/10A45 = 10/20) + ones
 * (U+10A40-10A43 = 1-4) composites (date read '',
 * label dropped the tens to 03; standalone Kharoshthi
 * tens/ones already read R92 — neighbour, Suzhou-ten +
 * Kharoshthi one already read R107), hundred composite
 * out-of-range, Greek acrophonic one, Roman Ⅻ and
 * fraction glyphs stay invalid — Roman/acrophonic
 * non-positional ruled, fraction partial stays
 * partial), كل مائة وخمسة وعشرين شهر/مائة وأربعة
 * وعشرين يوم/ستين سنة وست شهور frequencies advancing
 * monthly (كل مائة وأربعة وعشرين شهر already read —
 * neighbour), finance categories (عوائد بيع روايات
 * الوادي/valley novel sales revenue/Einnahmen aus
 * Verkauf von Talromanen income, تكاليف شراء مماحي
 * الأقلام/eraser(s) purchase costs/Ausgaben für
 * Radiergummianschaffung expense) signing 0 (عوائد
 * بيع روايات الغابة + تكاليف شراء برايات الأقلام
 * already read — swapped), joined docosacash/docosa-
 * money placeholders reaching parents (spaced docosa
 * cash and دوكوسا كاش/دوكوسا موني kin too; henicosacash
 * kin already read — neighbour), homework أتقنت
 * قراءة/أحسنت نطق تمارين الواجب كلها/mastered
 * reading/perfected pronouncing all the homework
 * exercises completely/in allen Hausaufgabenübungen
 * gänzlich geglimmt/geglommen + ما أتقنتش قراءة/ما
 * أحسنتش نطق تمارين الواجب/have not mastered reading
 * all the homework exercises completely/nicht in allen
 * Hausaufgabenübungen gänzlich geglimmt (أتقنت
 * تلخيص/mastered summarizing/geprangt/geschillert
 * already read — swapped; geleuchtet/gestrahlt/geglüht/
 * geschimmert also already read).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round134LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ التجمع التكافلي بالكامل', 'استلمت مبلغ التجمع التكافلي بالكامل', 'قبضت مبلغ اللقاء التكافلي بالكامل', 'استلمت مبلغ اللقاء التكافلي بالكامل', 'collected the mutual-aid gathering amount in full', 'received the mutual-aid gathering amount in full', 'collected the mutual-aid meeting amount in full', 'received the mutual-aid meeting amount in full', 'Takafultreffenbeitrag komplett bekommen', 'Takafulbegegnungsbeitrag komplett bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتساطعتليش خالص', 'لسه فلوس الدرس ما اتساطعتليش خالص', 'لسه فلوس الحصة ما اتضوأتليش خالص', 'لسه فلوس الدرس ما اتضوأتليش خالص', 'session money has still not glistened forth for me at all', 'lesson money has still not glistened forth for me at all', 'session money has still not scintillated forth for me at all', 'lesson money has still not scintillated forth for me at all', 'Sitzungsgeld ist bei mir noch gar nicht hervorgeglimmt worden', 'Stundengeld ist bei mir noch gar nicht hervorgeglimmt worden', 'Sitzungsgeld ist bei mir noch gar nicht hervorgeglüht worden', 'Stundengeld ist bei mir noch gar nicht hervorgeglüht worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع خمسة وستين تمن الحصة بس', 'دفع خمسه وستين تمن الحصة بس', 'paid a sixty-fifth of the lesson price', 'nur ein Fünfundsechzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية التجمع التكافلي', 'حضر من لحظة بداية اللقاء التكافلي', 'حضر بداية التجمع التكافلي', 'present from the moment the mutual-aid gathering started', 'present from the moment the mutual-aid meeting started', 'ab dem Moment des Takafultreffenstarts anwesend', 'ab dem Moment des Takafulbegegnungsstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش التجمع التكافلي النهاردة خالص', 'ما حضرش اللقاء التكافلي النهاردة خالص', 'ما حضرش التجمع التكافلي خالص', 'did not attend the mutual-aid gathering at all today', 'did not attend the mutual-aid meeting at all today', 'war überhaupt nicht bei dem heutigen Takafultreffen', 'war überhaupt nicht bei der heutigen Takafulbegegnung']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر كواي', 'حصة لايف عبر كواي', 'درس مباشر عبر كواي', 'درس لايف على كواي', 'live lesson via kwai', 'online lesson via kwai app', 'Live-Stunde über Kwai', 'Online-Stunde über Kwai App']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة الغرينادية', 'حضوري في مقر المدرسة الغرينادية', 'face to face at the grenadian school', 'Präsenz in der grenadischen Schule', 'وجاهية في مقر المدرسة السانت لوسية', 'حضوري في مقر المدرسة السانت لوسية', 'face to face at the saint lucian school', 'Präsenz in der saint-lucianischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتزوغ من جدول الحصص', 'اتزوغ من الجدول', 'was dodged off the schedule', 'aus dem Stundenplan umschifft worden', 'was skirted off the schedule', 'aus dem Stundenplan umkurvt worden', 'اتزوغت من جدول الحصص', 'اتفر من جدول الحصص', 'اتفر من الجدول', 'اتفرت من جدول الحصص']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['تجمع تكافلي مجاني بالكامل', 'لقاء تكافلي مجاني بالكامل', 'completely free mutual-aid gathering', 'wholly free mutual-aid meeting', 'completely free mutual-aid meeting', 'wholly free mutual-aid gathering', 'völlig kostenloses Takafultreffen', 'gänzlich kostenlose Takafulbegegnung']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('تجمع تضامني مجاني بالكامل'), 'exempted', 'neighbor تجمع تضامني مجاني بالكامل already read');
eq(normalizeRecordedToken('درس لايف عبر أزار'), 'online', 'neighbor أزار already read (swapped)');
eq(normalizeRecordedToken('درس لايف عبر بيجو'), 'online', 'neighbor بيجو already read (swapped)');
eq(normalizeRecordedToken('اتهرب من جدول الحصص'), 'cancelled', 'neighbor اتهرب already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتبهيتليش خالص'), 'not_paid', 'neighbor اتبهيت already read (swapped)');

// --- 4. Kharoshthi tens + ones composite numeral kin.
const cp = (c: number) => String.fromCodePoint(c);
const KTEN = (d: number) => cp(d === 10 ? 0x10A44 : 0x10A45); // 10/20
const KONE = (d: number) => cp(0x10A3F + d); // ones 1-4
const NUM_CASES: Array<[string, string, string]> = [
  ['kharoshthi-ten one day', `${KTEN(10)}${KONE(1)}/12/2026`, '2026-12-11'],
  ['kharoshthi-ten three day', `${KTEN(10)}${KONE(3)}/12/2026`, '2026-12-13'],
  ['kharoshthi-ten four day', `${KTEN(10)}${KONE(4)}/12/2026`, '2026-12-14'],
  ['kharoshthi-twenty one day', `${KTEN(20)}${KONE(1)}/12/2026`, '2026-12-21'],
  ['kharoshthi-twenty three day', `${KTEN(20)}${KONE(3)}/12/2026`, '2026-12-23'],
  ['kharoshthi-twenty four day', `${KTEN(20)}${KONE(4)}/12/2026`, '2026-12-24'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${cp(0x10A46)}${KONE(3)}/12/2026`), '', 'date kharoshthi-hundred three stays invalid');
eq(normalizeDateToISO(`〸${cp(0x10142)}/12/2026`), '', 'date greek acrophonic one stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل مائة وخمسة وعشرين شهر', '2037-05-21', 0.8],
  ['كل مائة وخمسه وعشرين شهر', '2037-05-21', 0.8],
  ['every one hundred twenty-five months', '2037-05-21', 0.8],
  ['alle einhundertfünfundzwanzig Monate', '2037-05-21', 0.8],
  ['كل مائة وأربعة وعشرين يوم', '2027-04-24', 24.19],
  ['كل مائة واربعة وعشرين يوم', '2027-04-24', 24.19],
  ['every one hundred twenty-four days', '2027-04-24', 24.19],
  ['alle einhundertvierundzwanzig Tage', '2027-04-24', 24.19],
  ['كل ستين سنة وست شهور', '2087-06-21', 0.14],
  ['كل ستين سنه وست شهور', '2087-06-21', 0.14],
  ['every sixty years and six months', '2087-06-21', 0.14],
  ['alle sechzig Jahre und sechs Monate', '2087-06-21', 0.14],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['عوائد بيع روايات الوادي', 'valley novel sales revenue', 'Einnahmen aus Verkauf von Talromanen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['تكاليف شراء مماحي الأقلام', 'eraser purchase costs', 'erasers purchase costs', 'Ausgaben für Radiergummianschaffung'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات الغابة', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor روايات غابة already read');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء برايات الأقلام', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor برايات already signed (swapped)');

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your docosacash number here', 'write your docosacash number here', 'add your docosacash number please', 'docosacash nummer hier eintragen', 'سجل رقم دوكوسا كاش هنا', 'ضيف رقم دوكوسا كاش لو سمحت', 'سجل رقم دوكوساكاش هنا', 'ضيف رقم دوكوساكاش لو سمحت', 'docosacash number goes here', 'type your docosa cash number here', 'write your docosa cash number here', 'add your docosa cash number please', 'docosa cash nummer hier eintragen', 'docosa cash number goes here', 'type your docosa money number here', 'write your docosa money number here', 'add your docosa money number please', 'docosa money nummer hier eintragen', 'سجل رقم دوكوسا موني هنا', 'ضيف رقم دوكوسا موني لو سمحت', 'docosa money number goes here']) {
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
for (const hw of ['أتقنت قراءة تمارين الواجب كلها', 'أحسنت قراءة تمارين الواجب كلها', 'أتقنت نطق تمارين الواجب كلها', 'أحسنت نطق تمارين الواجب كلها', 'mastered reading all the homework exercises completely', 'perfected pronouncing all the homework exercises completely', 'mastered pronouncing all the homework exercises completely', 'perfected reading all the homework exercises completely', 'in allen Hausaufgabenübungen gänzlich geglimmt', 'in allen Hausaufgabenübungen gänzlich geglommen']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أتقنتش قراءة تمارين الواجب', 'ما أحسنتش قراءة تمارين الواجب', 'ما أتقنتش نطق تمارين الواجب', 'ما أحسنتش نطق تمارين الواجب', 'have not mastered reading all the homework exercises completely', 'have not mastered pronouncing all the homework exercises completely', 'nicht in allen Hausaufgabenübungen gänzlich geglimmt', 'nicht in allen Hausaufgabenübungen gänzlich geglommen']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R133/R132 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ التجمع التضامني بالكامل'), 'paid', 'neighbor R133 paid');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التعاوني بالكامل'), 'paid', 'neighbor R132 paid');
eq(normalizeRecordedToken('تجمع تضامني مجاني بالكامل'), 'exempted', 'neighbor R133 exempt');
eq(normalizeRecordedToken('تجمع تعاوني مجاني بالكامل'), 'exempted', 'neighbor R132 exempt');
eq(normalizeRecordedToken('درس لايف عبر أزار'), 'online', 'neighbor R133 online');
eq(normalizeRecordedToken('درس لايف عبر تانجو'), 'online', 'neighbor R132 online');
eq(normalizeRecordedToken('اتهرب من جدول الحصص'), 'cancelled', 'neighbor R133 cancelled');
eq(normalizeRecordedToken('اتتجنب من جدول الحصص'), 'cancelled', 'neighbor R132 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وأربعة وعشرين شهر'), '2037-04-21', 'neighbor R133 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وثلاثة وعشرين شهر'), '2037-03-21', 'neighbor R132 frequency');
const cp2 = (c: number) => String.fromCodePoint(c);
eq(normalizeDateToISO(`${cp2(0x1EC7A)}${cp2(0x1ECA5)}/12/2026`), '2026-12-13', 'neighbor R133 indic siyaq prefixed numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp2(0x1EC7A)}${cp2(0x1ECA5)}/12/2026`), '2026-12-13', 'neighbor R133 indic siyaq prefixed label');
eq(normalizeDateToISO(`${cp2(0x1EC7A)}${cp2(0x1ECA3)}/12/2026`), '2026-12-11', 'neighbor R132 indic siyaq prefixed numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp2(0x1EC7A)}${cp2(0x1ECA3)}/12/2026`), '2026-12-11', 'neighbor R132 indic siyaq prefixed label');
eq(buildPaymentMethodLines({ instaPayId: 'type your henicosacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R133 henicosacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your icosacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R132 icosacash placeholder suppressed');
eq(cardHw('أتقنت تلخيص تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R133 homework');
eq(cardHw('أتقنت مراجعة تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R132 homework');
eq(cardHw('in allen Hausaufgabenübungen gänzlich geprangt').homeworkPctLabel, '100%', 'neighbor geprangt already read (swapped)');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات الغابة', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R133 finance');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات النهر', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R132 finance');

console.log(`review23Round134LessonsMoney: ${n} assertions passed`);
