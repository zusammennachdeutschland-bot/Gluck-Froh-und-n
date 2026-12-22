/** Review23 round93 LESSONS/MONEY.
 * Fresh beyond R92: قبضت مبلغ الحصة كاملة re-billed
 * (collected the lesson amount completely/the full
 * lesson amount, Stundenbetrag gänzlich kassiert
 * fresh; Stundenbetrag vollständig kassiert already
 * read — neighbour), لسه مبلغ الحصة ما وصلنيش خالص
 * kin owing (AR already read R91 — neighbour, kept;
 * لسه مبلغ الحصة ما جاليش خالص/lesson amount has
 * still not come to me at all/Stundenbetrag ist bei
 * mir immer noch gar nicht eingetroffen fresh), دفع
 * أربعة وعشرين تمن الحصة بس/paid a twenty-fourth
 * of the lesson price/nur ein Vierundzwanzigstel
 * des Stundenpreises bezahlt partial, حضر من أول
 * دقيقة في الحصة kin (R91, already read — neighbour;
 * حضر من بداية الحصة/present from the start of the
 * lesson already read — neighbours, von Anfang der
 * Stunde an anwesend fresh), ما جاش الحصة النهاردة
 * خالص/never came to the lesson today at all/kam
 * heute überhaupt nicht zur Stunde absent, درس لايف
 * عبر زوهو variants (حصة لايف عبر/درس مباشر عبر/
 * درس لايف على زوهو, live/online lesson via zoho,
 * Live-/Online-Stunde über Zoho) platform, وجاهية/
 * حضوري في مقر المدرسة الفرنسية/face to face at
 * the french school/Präsenz in der französischen
 * Schule offline, اتمسح من جدول الحصص cancelled
 * (اتمسح من الجدول/aus dem Stundenplan gelöscht
 * already read — neighbours, kept; was erased from
 * the lesson timetable/aus dem Stundenplan
 * ausradiert fresh), تدريب مجاني تماما kin (AR
 * already read R89 — neighbour; completely free
 * training/völlig kostenloses Training fresh, wholly
 * free training/gänzlich kostenloses Training
 * already read — neighbours), uncovered numeral
 * kin: Rumi digits/tens/hundreds U+10E60-10E7A,
 * Sogdian/Old Hungarian/Manichaean tens+hundreds,
 * Old South Arabian fifty, Old Italic ten/fifty,
 * CJK formal 拾/廿/卅/卌/佰 (Roman stays ruled
 * non-positional), كل أربعة وتمانين شهر/تلاتة
 * وتمانين يوم/تسعتاشر سنة وست شهور frequencies
 * advancing monthly, finance categories (دخل بيع
 * الشروحات الصوتية/audio explanation sales income/
 * Einnahmen aus Verkauf von Audioerklärungen income,
 * مصاريف شراء المساطر/ruler purchase expenses/
 * Ausgaben für Linealkauf expense) signing 0, joined
 * midpaycash/mid money placeholders reaching parents
 * (spaced midpay cash and ميدبايكاش kin too),
 * homework خلصت تمارين الواجب كلها kin probe
 * (already read — neighbour kin) with finished all
 * the homework exercises completely (already read —
 * neighbour)/alle Hausaufgabenübungen komplett
 * erledigt + ما خلصتش تمارين الواجب (already read —
 * neighbour)/did not finish all the homework
 * exercises completely/die Hausaufgabenübungen nicht
 * komplett erledigt.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round93LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ الحصة كاملة', 'collected the lesson amount completely', 'collected the full lesson amount', 'Stundenbetrag gänzlich kassiert', 'Stundenbetrag vollständig kassiert']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه مبلغ الحصة ما وصلنيش خالص', 'لسه مبلغ الحصة ما جاليش خالص', 'لسه تمن الحصة ما وصلنيش خالص', 'lesson amount has still not come to me at all', 'lesson amount has still not reached me at all', 'Stundenbetrag ist bei mir immer noch gar nicht eingetroffen', 'Stundenbetrag ist bei mir noch gar nicht angekommen']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع أربعة وعشرين تمن الحصة بس', 'paid a twenty-fourth of the lesson price', 'nur ein Vierundzwanzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من أول دقيقة في الحصة', 'حضر من بداية الحصة', 'present from the start of the lesson', 'von Anfang der Stunde an anwesend', 'ab der ersten Minute der Stunde anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما جاش الحصة النهاردة خالص', 'never came to the lesson today at all', 'kam heute überhaupt nicht zur Stunde']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر زوهو', 'حصة لايف عبر زوهو', 'درس مباشر عبر زوهو', 'درس لايف على زوهو', 'live lesson via zoho', 'online lesson via zoho', 'Live-Stunde über Zoho', 'Online-Stunde über Zoho']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة الفرنسية', 'حضوري في مقر المدرسة الفرنسية', 'face to face at the french school', 'Präsenz in der französischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتمسح من جدول الحصص', 'اتمسح من الجدول', 'was erased from the lesson timetable', 'aus dem Stundenplan ausradiert', 'aus dem Stundenplan gelöscht']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['تدريب مجاني تماما', 'completely free training', 'wholly free training', 'völlig kostenloses Training', 'gänzlich kostenloses Training']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Rumi/Sogdian/Old Hungarian/Manichaean/CJK-formal numeral kin.
const glyph = (cp: number) => String.fromCodePoint(cp);
const NUM_CASES: Array<[string, string, string]> = [
  ['rumi twenty', `${glyph(0x10E6A)}/12/2026`, '2026-12-20'],
  ['rumi ten month', `21/${glyph(0x10E69)}/2026`, '2026-10-21'],
  ['rumi thirty', `${glyph(0x10E6B)}/12/2026`, '2026-12-30'],
  ['rumi digit two day', `${glyph(0x10E61)}1/12/2026`, '2026-12-21'],
  ['sogdian twenty', `${glyph(0x10F53)}/12/2026`, '2026-12-20'],
  ['sogdian ten month', `21/${glyph(0x10F52)}/2026`, '2026-10-21'],
  ['old hungarian ten month', `21/${glyph(0x10CFC)}/2026`, '2026-10-21'],
  ['manichaean twenty', `${glyph(0x10AEE)}/12/2026`, '2026-12-20'],
  ['manichaean ten month', `21/${glyph(0x10AED)}/2026`, '2026-10-21'],
  ['old italic ten month', `21/${glyph(0x10322)}/2026`, '2026-10-21'],
  ['cjk formal twenty', `${glyph(0x5EFF)}/12/2026`, '2026-12-20'],
  ['cjk formal ten month', `21/${glyph(0x62FE)}/2026`, '2026-10-21'],
  ['cjk formal thirty', `${glyph(0x5345)}/12/2026`, '2026-12-30'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${glyph(0x10E72)}/12/2026`), '', 'date rumi hundred stays invalid');
eq(normalizeDateToISO(`${glyph(0x10CFE)}/2/2026`), '', 'date old hungarian hundred stays invalid');
eq(normalizeDateToISO(`${glyph(0x10A7E)}/2/2026`), '', 'date old south arabian fifty stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل أربعة وتمانين شهر', '2033-12-21', 1.19],
  ['every eighty-four months', '2033-12-21', 1.19],
  ['alle vierundachtzig Monate', '2033-12-21', 1.19],
  ['كل تلاتة وتمانين يوم', '2027-03-14', 36.14],
  ['every eighty-three days', '2027-03-14', 36.14],
  ['alle dreiundachtzig Tage', '2027-03-14', 36.14],
  ['كل تسعتاشر سنة وست شهور', '2046-06-21', 0.43],
  ['every nineteen years and six months', '2046-06-21', 0.43],
  ['alle neunzehn Jahre und sechs Monate', '2046-06-21', 0.43],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل بيع الشروحات الصوتية', 'audio explanation sales income', 'Einnahmen aus Verkauf von Audioerklärungen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف شراء المساطر', 'ruler purchase expenses', 'Ausgaben für Linealkauf'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your midpaycash number here', 'write your midpaycash number here', 'add your midpaycash number please', 'midpaycash nummer hier eintragen', 'سجل رقم ميد باي كاش هنا', 'ضيف رقم ميد باي كاش لو سمحت', 'سجل رقم ميدبايكاش هنا', 'ضيف رقم ميدبايكاش لو سمحت', 'midpaycash number goes here', 'type your midpay cash number here', 'write your midpay cash number here', 'add your midpay cash number please', 'midpay cash nummer hier eintragen', 'midpay cash number goes here', 'type your mid money number here', 'write your mid money number here', 'add your mid money number please', 'mid money nummer hier eintragen', 'سجل رقم ميد موني هنا', 'ضيف رقم ميد موني لو سمحت', 'mid money number goes here']) {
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
for (const hw of ['خلصت تمارين الواجب كلها', 'finished all the homework exercises completely', 'alle Hausaufgabenübungen komplett erledigt']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما خلصتش تمارين الواجب', 'did not finish all the homework exercises completely', 'die Hausaufgabenübungen nicht komplett erledigt']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R92/R91 phrases + already-working forms.
eq(normalizeRecordedToken('استلمت مبلغ الحصة كاملة'), 'paid', 'neighbor R92 paid');
eq(normalizeRecordedToken('قبضت مبلغ الحصة كامل'), 'paid', 'neighbor R91 paid');
eq(normalizeRecordedToken('درس لايف عبر جوتوميتينج'), 'online', 'neighbor R92 online');
eq(normalizeRecordedToken('درس لايف عبر بلوجينز'), 'online', 'neighbor R91 online');
eq(advanceDueDateByFrequency('2026-12-21', 'كل تلاتة وتمانين شهر'), '2033-11-21', 'neighbor R92 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل اتنين وتمانين شهر'), '2033-10-21', 'neighbor R91 frequency');
eq(normalizeDateToISO(`${glyph(0x1085C)}/12/2026`), '2026-12-20', 'neighbor R92 aramaic numerals');
eq(normalizeDateToISO(`${glyph(0x1373)}/12/2026`), '2026-12-20', 'neighbor R91 ethiopic numerals');
eq(buildPaymentMethodLines({ instaPayId: 'type your luckycash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R92 luckycash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your teldacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R91 teldacash placeholder suppressed');
eq(cardHw('أتممت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R92 homework');
eq(cardHw('أنجزت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R91 homework');
eq(getSignedTransactionAmount({ type: 'دخل بيع الدروس الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R92 finance');
eq(getSignedTransactionAmount({ type: 'دخل بيع المحاضرات الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R91 finance');

console.log(`review23Round93LessonsMoney: ${n} assertions passed`);
