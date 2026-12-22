/** Review23 round129 LESSONS/MONEY.
 * Fresh beyond R128 (checklist R127+R128 deduped; every
 * group probe-failed before the fix, already-read forms
 * swapped out): قبضت/استلمت مبلغ التجمع/اللقاء
 * التطويري بالكامل kin variants re-billed (قبضت/استلمت
 * مبلغ التجمع/اللقاء التطويري بالكامل, collected/
 * received the developmental gathering/meeting amount
 * in full, Entwicklungstreffenbeitrag/
 * Entwicklungsbegegnungsbeitrag komplett bekommen fresh;
 * الملتقى/المنتدى التدريبي بالكامل already read —
 * neighbour), لسه فلوس الحصة ما اتبهرجليش/ما
 * اتزغللليش خالص kin owing (لسه فلوس الحصة/الدرس ما
 * اتبهرجليش/ما اتزغللليش خالص, session+lesson money
 * has still not dazzled/sparkled forth for me at all,
 * Sitzungsgeld ist bei mir noch gar nicht
 * hervorgeglänzt/Stundengeld noch gar nicht
 * hervorgestrahlt worden fresh; اتشعلل/اتضوال/shone/
 * gleamed/aufgeblendet/aufgefunkelt already read —
 * swapped), دفع ستين تمن الحصة بس/paid a sixtieth of
 * the lesson price/nur ein Sechzigstel des
 * Stundenpreises bezahlt partial, حضر من لحظة بداية
 * التجمع/اللقاء التطويري + حضر بداية التجمع التطويري/
 * present from the moment the developmental gathering/
 * meeting started/ab dem Moment des
 * Entwicklungstreffenstarts/Entwicklungsbegegnungsstarts
 * anwesend present, ما حضرش التجمع/اللقاء التطويري
 * النهاردة خالص/did not attend the developmental
 * gathering/meeting at all today/war überhaupt nicht
 * bei dem heutigen Entwicklungstreffen/bei der heutigen
 * Entwicklungsbegegnung absent, درس لايف عبر تويتش
 * variants (حصة لايف عبر/درس مباشر عبر/درس لايف على
 * تويتش, live/online lesson via twitch/twitch app,
 * Live-/Online-Stunde über Twitch/Twitch App) platform
 * (تروفو/trovo already read — neighbour), وجاهية/حضوري
 * في مقر المدرسة المالطية/البربادوسية, face to face at
 * the maltese/barbadian school, Präsenz in der
 * maltesischen/barbadischen Schule offline (الفيجية/
 * الساموية already read — neighbour), اتقصى/اتنفى من
 * جدول الحصص cancelled (اتقصى/اتقصت/اتنفى/اتنفت من
 * الجدول/was exiled/banished off the schedule/aus dem
 * Stundenplan wegverbannt/wegverwiesen worden fresh;
 * اتركن/اتهمش/اتنحى/sidelined/shelved already read —
 * swapped), تجمع/لقاء تطويري مجاني بالكامل,
 * completely/wholly free developmental gathering/
 * meeting, völlig kostenloses Entwicklungstreffen/
 * gänzlich kostenlose Entwicklungsbegegnung exempt
 * (ملتقى/منتدى تدريبي مجاني بالكامل already read —
 * neighbour), uncovered numeral kin next after Indic
 * Siyaq: Ottoman Siyaq tens (U+1ED0A-1ED0C = 10/20/30)
 * + Ottoman Siyaq ones (U+1ED01-1ED09 = 1-9) composites
 * (date dropped the tens to 01/02/06, month read '';
 * standalone ones already read), thirty+six
 * out-of-range, Greek acrophonic one, Roman Ⅻ and
 * fraction glyphs stay invalid — Roman/acrophonic
 * non-positional ruled, fraction partial stays
 * partial), كل مائة وعشرين شهر/مائة وتسعة عشر يوم/خمسة
 * وخمسين سنة وست شهور frequencies advancing monthly
 * (كل مائة وتسعة عشر شهر already read — neighbour),
 * finance categories (عوائد بيع روايات البحر/sea novel
 * sales revenue/Einnahmen aus Verkauf von Seeromanen
 * income, تكاليف شراء أظرف البريد/postal envelope
 * purchase costs/Ausgaben für
 * Briefumschlaganschaffung expense) signing 0 (عوائد
 * بيع روايات الغموض already read, adventure novel
 * sales revenue already signed — swapped), joined
 * heptadecacash/heptadeca-money placeholders reaching
 * parents (spaced heptadeca cash and هيبتاديكا كاش/
 * هيبتاديكا موني kin too; hexadecacash kin already
 * read — neighbour), homework أتقنت ممارسة/أحسنت ممارسة
 * تمارين الواجب كلها/mastered practising/perfected
 * practicing all the homework exercises completely/in
 * allen Hausaufgabenübungen gänzlich gejubelt/gefeiert
 * + ما أتقنتش ممارسة/ما أحسنتش ممارسة تمارين الواجب/
 * have not mastered practising all the homework
 * exercises completely/nicht in allen
 * Hausaufgabenübungen gänzlich gejubelt (أتقنت تطبيق/
 * mastered applying/geprunkt also read — أتقنت ممارسة
 * taken as the fresh form; gestrahlt already read —
 * swapped).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round129LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ التجمع التطويري بالكامل', 'استلمت مبلغ التجمع التطويري بالكامل', 'قبضت مبلغ اللقاء التطويري بالكامل', 'استلمت مبلغ اللقاء التطويري بالكامل', 'collected the developmental gathering amount in full', 'received the developmental gathering amount in full', 'collected the developmental meeting amount in full', 'received the developmental meeting amount in full', 'Entwicklungstreffenbeitrag komplett bekommen', 'Entwicklungsbegegnungsbeitrag komplett bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتبهرجليش خالص', 'لسه فلوس الدرس ما اتبهرجليش خالص', 'لسه فلوس الحصة ما اتزغللليش خالص', 'لسه فلوس الدرس ما اتزغللليش خالص', 'session money has still not dazzled forth for me at all', 'lesson money has still not sparkled forth for me at all', 'Sitzungsgeld ist bei mir noch gar nicht hervorgeglänzt worden', 'Stundengeld ist bei mir noch gar nicht hervorgestrahlt worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع ستين تمن الحصة بس', 'paid a sixtieth of the lesson price', 'nur ein Sechzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية التجمع التطويري', 'حضر من لحظة بداية اللقاء التطويري', 'حضر بداية التجمع التطويري', 'present from the moment the developmental gathering started', 'present from the moment the developmental meeting started', 'ab dem Moment des Entwicklungstreffenstarts anwesend', 'ab dem Moment des Entwicklungsbegegnungsstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش التجمع التطويري النهاردة خالص', 'ما حضرش اللقاء التطويري النهاردة خالص', 'did not attend the developmental gathering at all today', 'did not attend the developmental meeting at all today', 'war überhaupt nicht bei dem heutigen Entwicklungstreffen', 'war überhaupt nicht bei der heutigen Entwicklungsbegegnung']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر تويتش', 'حصة لايف عبر تويتش', 'درس مباشر عبر تويتش', 'درس لايف على تويتش', 'live lesson via twitch', 'online lesson via twitch app', 'Live-Stunde über Twitch', 'Online-Stunde über Twitch App']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة المالطية', 'حضوري في مقر المدرسة المالطية', 'face to face at the maltese school', 'Präsenz in der maltesischen Schule', 'وجاهية في مقر المدرسة البربادوسية', 'حضوري في مقر المدرسة البربادوسية', 'face to face at the barbadian school', 'Präsenz in der barbadischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتقصى من جدول الحصص', 'اتقصى من الجدول', 'was exiled off the schedule', 'aus dem Stundenplan wegverbannt worden', 'اتنفى من جدول الحصص', 'اتنفى من الجدول', 'was banished off the schedule', 'aus dem Stundenplan wegverwiesen worden', 'اتقصت من جدول الحصص', 'اتنفت من جدول الحصص']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['تجمع تطويري مجاني بالكامل', 'لقاء تطويري مجاني بالكامل', 'completely free developmental gathering', 'wholly free developmental meeting', 'völlig kostenloses Entwicklungstreffen', 'gänzlich kostenlose Entwicklungsbegegnung']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('ملتقى تدريبي مجاني بالكامل'), 'exempted', 'neighbor ملتقى تدريبي مجاني بالكامل already read');
eq(normalizeRecordedToken('درس لايف عبر تروفو'), 'online', 'neighbor تروفو already read (swapped)');
eq(normalizeRecordedToken('اتركن من جدول الحصص'), 'cancelled', 'neighbor اتركن already read (swapped)');

// --- 4. Ottoman Siyaq tens + ones composite numeral kin.
const cp = (c: number) => String.fromCodePoint(c);
const NUM_CASES: Array<[string, string, string]> = [
  ['ottoman-ten ottoman-one day', `${cp(0x1ED0A)}${cp(0x1ED01)}/12/2026`, '2026-12-11'],
  ['ottoman-ten ottoman-two day', `${cp(0x1ED0A)}${cp(0x1ED02)}/12/2026`, '2026-12-12'],
  ['ottoman-ten ottoman-three day', `${cp(0x1ED0A)}${cp(0x1ED03)}/12/2026`, '2026-12-13'],
  ['ottoman-ten ottoman-four day', `${cp(0x1ED0A)}${cp(0x1ED04)}/12/2026`, '2026-12-14'],
  ['ottoman-ten ottoman-five day', `${cp(0x1ED0A)}${cp(0x1ED05)}/12/2026`, '2026-12-15'],
  ['ottoman-ten ottoman-six day', `${cp(0x1ED0A)}${cp(0x1ED06)}/12/2026`, '2026-12-16'],
  ['ottoman-twenty ottoman-one day', `${cp(0x1ED0B)}${cp(0x1ED01)}/12/2026`, '2026-12-21'],
  ['ottoman-thirty ottoman-one day', `${cp(0x1ED0C)}${cp(0x1ED01)}/12/2026`, '2026-12-31'],
  ['ottoman-ten ottoman-two month', `21/${cp(0x1ED0A)}${cp(0x1ED02)}/2026`, '2026-12-21'],
  ['ottoman-ten ottoman-one month', `21/${cp(0x1ED0A)}${cp(0x1ED01)}/2026`, '2026-11-21'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${cp(0x1ED0C)}${cp(0x1ED06)}/12/2026`), '', 'date ottoman-thirty ottoman-six stays invalid');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x1ED0C)}${cp(0x1ED06)}/12/2026`), '', 'label ottoman-thirty ottoman-six stays invalid');
eq(normalizeDateToISO(`〸${cp(0x10142)}/12/2026`), '', 'date greek acrophonic one stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل مائة وعشرين شهر', '2036-12-21', 0.83],
  ['every one hundred twenty months', '2036-12-21', 0.83],
  ['alle einhundertzwanzig Monate', '2036-12-21', 0.83],
  ['كل مائة وتسعة عشر يوم', '2027-04-19', 25.21],
  ['every one hundred nineteen days', '2027-04-19', 25.21],
  ['alle einhundertneunzehn Tage', '2027-04-19', 25.21],
  ['كل خمسة وخمسين سنة وست شهور', '2082-06-21', 0.15],
  ['every fifty-five years and six months', '2082-06-21', 0.15],
  ['alle fünfundfünfzig Jahre und sechs Monate', '2082-06-21', 0.15],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['عوائد بيع روايات البحر', 'sea novel sales revenue', 'Einnahmen aus Verkauf von Seeromanen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['تكاليف شراء أظرف البريد', 'postal envelope purchase costs', 'Ausgaben für Briefumschlaganschaffung'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات الغموض', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor روايات غموض already read');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء مشابك الورق', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor مشابك ورق already signed (swapped)');

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your heptadecacash number here', 'write your heptadecacash number here', 'add your heptadecacash number please', 'heptadecacash nummer hier eintragen', 'سجل رقم هيبتاديكا كاش هنا', 'ضيف رقم هيبتاديكا كاش لو سمحت', 'سجل رقم هيبتاديكاكاش هنا', 'ضيف رقم هيبتاديكاكاش لو سمحت', 'heptadecacash number goes here', 'type your heptadeca cash number here', 'write your heptadeca cash number here', 'add your heptadeca cash number please', 'heptadeca cash nummer hier eintragen', 'heptadeca cash number goes here', 'type your heptadeca money number here', 'write your heptadeca money number here', 'add your heptadeca money number please', 'heptadeca money nummer hier eintragen', 'سجل رقم هيبتاديكا موني هنا', 'ضيف رقم هيبتاديكا موني لو سمحت', 'heptadeca money number goes here']) {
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
for (const hw of ['أتقنت ممارسة تمارين الواجب كلها', 'أحسنت ممارسة تمارين الواجب كلها', 'mastered practising all the homework exercises completely', 'perfected practicing all the homework exercises completely', 'in allen Hausaufgabenübungen gänzlich gejubelt', 'in allen Hausaufgabenübungen gänzlich gefeiert']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أتقنتش ممارسة تمارين الواجب', 'ما أحسنتش ممارسة تمارين الواجب', 'have not mastered practising all the homework exercises completely', 'nicht in allen Hausaufgabenübungen gänzlich gejubelt']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R128/R127 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ الملتقى التدريبي بالكامل'), 'paid', 'neighbor R128 paid');
eq(normalizeRecordedToken('قبضت مبلغ الندوة التأهيلية كاملا'), 'paid', 'neighbor R127 paid');
eq(normalizeRecordedToken('ملتقى تدريبي مجاني بالكامل'), 'exempted', 'neighbor R128 exempt');
eq(normalizeRecordedToken('ندوة تأهيلية مجانية تماما'), 'exempted', 'neighbor R127 exempt');
eq(normalizeRecordedToken('درس لايف عبر تروفو'), 'online', 'neighbor R128 online');
eq(normalizeRecordedToken('درس لايف عبر فيميو'), 'online', 'neighbor R127 online');
eq(normalizeRecordedToken('اتركن من جدول الحصص'), 'cancelled', 'neighbor R128 cancelled');
eq(normalizeRecordedToken('اتزق من جدول الحصص'), 'cancelled', 'neighbor R127 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وتسعة عشر شهر'), '2036-11-21', 'neighbor R128 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وثمانية عشر شهر'), '2036-10-21', 'neighbor R127 frequency');
eq(normalizeDateToISO(`${cp(0x1EC7A)}${cp(0x1EC71)}/12/2026`), '2026-12-11', 'neighbor R128 indic siyaq numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x1EC7A)}${cp(0x1EC71)}/12/2026`), '2026-12-11', 'neighbor R128 indic siyaq label');
const TEENS = cp(0x1E8D0), MD = (d: number) => cp(0x1E8C6 + d);
eq(normalizeDateToISO(`${MD(1)}${TEENS}/12/2026`), '2026-12-11', 'neighbor R127 mende numerals');
eq(extractLessonLabelIsoDate(`حصة ${MD(1)}${TEENS}/12/2026`), '2026-12-11', 'neighbor R127 mende label');
eq(buildPaymentMethodLines({ instaPayId: 'type your hexadecacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R128 hexadecacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your pentadecacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R127 pentadecacash placeholder suppressed');
eq(cardHw('أتقنت تطبيق تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R128 homework');
eq(cardHw('أتقنت تنفيذ تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R127 homework');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات الغموض', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R128 finance');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات الإثارة', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R127 finance');

console.log(`review23Round129LessonsMoney: ${n} assertions passed`);
