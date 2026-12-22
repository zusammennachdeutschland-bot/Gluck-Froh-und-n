/** Review23 round92 LESSONS/MONEY.
 * Fresh beyond R91: استلمت مبلغ الحصة كاملة re-billed
 * (received the lesson amount in full/Stundenbetrag
 * komplett erhalten fresh; Stundenbetrag vollständig
 * erhalten already read — neighbour), لسه مبلغ الحصة
 * ما وصلنيش أبدا owing (AR already read — neighbour,
 * kept; lesson amount has still never reached me at
 * all/Stundenbetrag ist bei mir immer noch nie
 * angekommen fresh, noch nie R91 already read —
 * neighbour), دفع تلاتة وعشرين تمن الحصة بس/paid a
 * twenty-third of the lesson price/nur ein
 * Dreiundzwanzigstel des Stundenpreises bezahlt
 * partial, حضر من أول ثانية في الحصة kin (R90,
 * already read — neighbour; present from the first
 * second of the lesson already read, ab der ersten
 * Sekunde der Stunde anwesend fresh), ما طلعش في
 * الحصة النهاردة خالص/never turned up in the lesson
 * today at all/tauchte heute überhaupt nicht in der
 * Stunde auf absent, درس لايف عبر جوتوميتينج
 * variants (حصة لايف عبر/درس مباشر عبر/درس لايف
 * على جوتوميتينج, live/online lesson via
 * gotomeeting, Live-/Online-Stunde über GoToMeeting)
 * platform, وجاهية/حضوري في مقر المدرسة الكندية/
 * face to face at the canadian school/Präsenz in der
 * kanadischen Schule offline, اتحذف من جدول الحصص
 * cancelled (اتحذف من الجدول/was deleted from the
 * timetable/aus dem Stundenplan gelöscht already
 * read — neighbours, kept; was removed from the
 * lesson timetable/aus dem Stundenplan entfernt
 * fresh), منحة مجانية تماما kin (AR already read —
 * neighbour; completely/wholly free grant/gänzlich
 * kostenloses Stipendium fresh, völlig kostenloses
 * Stipendium already read — neighbour), uncovered
 * numeral kin: Aramaic/Palmyrene/Nabataean/Hatran/
 * Phoenician/Kharoshthi/Old North Arabian/Old
 * Persian/Parthian/Pahlavi/Psalter Pahlavi/Old
 * Sogdian/Chorasmian tens+hundreds, Indic Siyaq
 * U+1EC7A-1EC83, Ottoman Siyaq alternate ten
 * U+1ED37 unparseable (Greek acrophonic/Roman stay
 * ruled non-positional, counting-rod tens stay
 * positional per R84), كل تلاتة وتمانين شهر/اتنين
 * وتمانين يوم/تمنتاشر سنة وست شهور frequencies
 * advancing monthly, finance categories (دخل بيع
 * الدروس الصوتية/audio lesson sales income/
 * Einnahmen aus Verkauf von Audiostunden income,
 * مصاريف شراء الأقلام الحبر/ink pen purchase
 * expenses/Ausgaben für Tintenstiftkauf expense)
 * signing 0, joined luckycash/lucky money
 * placeholders reaching parents (spaced lucky cash
 * and لاكيكاش kin too), homework أتممت تمارين
 * الواجب كلها kin probe (already read — neighbour
 * kin) with completed all the homework exercises
 * fully/alle Hausaufgabenübungen komplett ausgeführt
 * + ما أتممتش تمارين الواجب (already read —
 * neighbour)/did not complete all the homework
 * exercises fully/die Hausaufgabenübungen nicht
 * komplett ausgeführt.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round92LessonsMoney20261221.test.ts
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
for (const s of ['استلمت مبلغ الحصة كاملة', 'received the lesson amount in full', 'Stundenbetrag komplett erhalten', 'Stundenbetrag vollständig erhalten']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه مبلغ الحصة ما وصلنيش أبدا', 'لسه مبلغ الحصة ما وصلنيش خالص', 'lesson amount has still never reached me at all', 'lesson amount has still not reached me at all', 'Stundenbetrag ist bei mir immer noch nie angekommen', 'Stundenbetrag ist bei mir noch nie angekommen']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع تلاتة وعشرين تمن الحصة بس', 'paid a twenty-third of the lesson price', 'nur ein Dreiundzwanzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من أول ثانية في الحصة', 'حضر من أول دقيقة في الحصة', 'present from the first second of the lesson', 'ab der ersten Sekunde der Stunde anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما طلعش في الحصة النهاردة خالص', 'never turned up in the lesson today at all', 'tauchte heute überhaupt nicht in der Stunde auf']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر جوتوميتينج', 'حصة لايف عبر جوتوميتينج', 'درس مباشر عبر جوتوميتينج', 'درس لايف على جوتوميتينج', 'live lesson via gotomeeting', 'online lesson via gotomeeting', 'Live-Stunde über GoToMeeting', 'Online-Stunde über GoToMeeting']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة الكندية', 'حضوري في مقر المدرسة الكندية', 'face to face at the canadian school', 'Präsenz in der kanadischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتحذف من جدول الحصص', 'اتحذف من الجدول', 'was removed from the lesson timetable', 'was deleted from the timetable', 'aus dem Stundenplan entfernt', 'aus dem Stundenplan gelöscht']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['منحة مجانية تماما', 'completely free grant', 'wholly free grant', 'gänzlich kostenloses Stipendium', 'völlig kostenloses Stipendium']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Ancient tens/hundreds + Siyaq numeral kin.
const glyph = (cp: number) => String.fromCodePoint(cp);
const NUM_CASES: Array<[string, string, string]> = [
  ['aramaic twenty', `${glyph(0x1085C)}/12/2026`, '2026-12-20'],
  ['aramaic ten month', `21/${glyph(0x1085B)}/2026`, '2026-10-21'],
  ['palmyrene twenty', `${glyph(0x1087F)}/12/2026`, '2026-12-20'],
  ['nabataean twenty', `${glyph(0x108AE)}/12/2026`, '2026-12-20'],
  ['hatran twenty', `${glyph(0x108FE)}/12/2026`, '2026-12-20'],
  ['phoenician twenty', `${glyph(0x10918)}/12/2026`, '2026-12-20'],
  ['kharoshthi twenty', `${glyph(0x10A45)}/12/2026`, '2026-12-20'],
  ['old north arabian twenty', `${glyph(0x10A9F)}/12/2026`, '2026-12-20'],
  ['old persian twenty', `${glyph(0x103D4)}/12/2026`, '2026-12-20'],
  ['parthian twenty', `${glyph(0x10B5D)}/12/2026`, '2026-12-20'],
  ['pahlavi twenty', `${glyph(0x10B7D)}/12/2026`, '2026-12-20'],
  ['psalter pahlavi twenty', `${glyph(0x10BAE)}/12/2026`, '2026-12-20'],
  ['old sogdian twenty', `${glyph(0x10F23)}/12/2026`, '2026-12-20'],
  ['chorasmian twenty', `${glyph(0x10FCA)}/12/2026`, '2026-12-20'],
  ['indic siyaq twenty', `${glyph(0x1EC7B)}/12/2026`, '2026-12-20'],
  ['indic siyaq thirty', `${glyph(0x1EC7C)}/12/2026`, '2026-12-30'],
  ['ottoman siyaq alt ten month', `21/${glyph(0x1ED37)}/2026`, '2026-10-21'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${glyph(0x1085D)}/12/2026`), '', 'date aramaic hundred stays invalid');
eq(normalizeDateToISO(`${glyph(0x1EC82)}/2/2026`), '', 'date indic siyaq ninety stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل تلاتة وتمانين شهر', '2033-11-21', 1.2],
  ['every eighty-three months', '2033-11-21', 1.2],
  ['alle dreiundachtzig Monate', '2033-11-21', 1.2],
  ['كل اتنين وتمانين يوم', '2027-03-13', 36.59],
  ['every eighty-two days', '2027-03-13', 36.59],
  ['alle zweiundachtzig Tage', '2027-03-13', 36.59],
  ['كل تمنتاشر سنة وست شهور', '2045-06-21', 0.45],
  ['every eighteen years and six months', '2045-06-21', 0.45],
  ['alle achtzehn Jahre und sechs Monate', '2045-06-21', 0.45],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل بيع الدروس الصوتية', 'audio lesson sales income', 'Einnahmen aus Verkauf von Audiostunden'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف شراء الأقلام الحبر', 'ink pen purchase expenses', 'Ausgaben für Tintenstiftkauf'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your luckycash number here', 'write your luckycash number here', 'add your luckycash number please', 'luckycash nummer hier eintragen', 'سجل رقم لاكي كاش هنا', 'ضيف رقم لاكي كاش لو سمحت', 'سجل رقم لاكيكاش هنا', 'ضيف رقم لاكيكاش لو سمحت', 'luckycash number goes here', 'type your lucky cash number here', 'write your lucky cash number here', 'add your lucky cash number please', 'lucky cash nummer hier eintragen', 'lucky cash number goes here', 'type your lucky money number here', 'write your lucky money number here', 'add your lucky money number please', 'lucky money nummer hier eintragen', 'سجل رقم لاكي موني هنا', 'ضيف رقم لاكي موني لو سمحت', 'lucky money number goes here']) {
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
for (const hw of ['أتممت تمارين الواجب كلها', 'completed all the homework exercises fully', 'alle Hausaufgabenübungen komplett ausgeführt']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أتممتش تمارين الواجب', 'did not complete all the homework exercises fully', 'die Hausaufgabenübungen nicht komplett ausgeführt']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R91/R90 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ الحصة كامل'), 'paid', 'neighbor R91 paid');
eq(normalizeRecordedToken('استلمت مبلغ الحصة كامل'), 'paid', 'neighbor R90 paid');
eq(normalizeRecordedToken('درس لايف عبر بلوجينز'), 'online', 'neighbor R91 online');
eq(normalizeRecordedToken('درس لايف عبر ويبيكس'), 'online', 'neighbor R90 online');
eq(advanceDueDateByFrequency('2026-12-21', 'كل اتنين وتمانين شهر'), '2033-10-21', 'neighbor R91 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل واحد وتمانين شهر'), '2033-09-21', 'neighbor R90 frequency');
eq(normalizeDateToISO(`${glyph(0x1373)}/12/2026`), '2026-12-20', 'neighbor R91 ethiopic numerals');
eq(normalizeDateToISO(`${glyph(0x3039)}/12/2026`), '2026-12-20', 'neighbor R90 hangzhou numerals');
eq(buildPaymentMethodLines({ instaPayId: 'type your teldacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R91 teldacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your instapaycash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R90 instapaycash placeholder suppressed');
eq(cardHw('أنجزت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R91 homework');
eq(cardHw('خلصت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R90 homework');
eq(getSignedTransactionAmount({ type: 'دخل بيع المحاضرات الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R91 finance');
eq(getSignedTransactionAmount({ type: 'دخل بيع الحصص المسجلة', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R90 finance');

console.log(`review23Round92LessonsMoney: ${n} assertions passed`);
