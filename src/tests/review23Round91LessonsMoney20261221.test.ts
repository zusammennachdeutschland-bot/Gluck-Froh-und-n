/** Review23 round91 LESSONS/MONEY.
 * Fresh beyond R90: قبضت مبلغ الحصة كامل re-billed
 * (collected the lesson amount in full/Stundenbetrag
 * komplett kassiert fresh; Stundenbetrag vollständig
 * kassiert already read — neighbour), لسه مبلغ الحصة
 * ما وصلنيش خالص owing (لسه تمن الحصة ما وصلنيش
 * أبدا R89 / lesson amount has still never reached me
 * R88 already read — neighbours, kept; lesson amount
 * has still not reached me at all/Stundenbetrag ist
 * bei mir noch gar nicht angekommen fresh), دفع اتنين
 * وعشرين تمن الحصة بس/paid a twenty-second of the
 * lesson price/nur ein Zweiundzwanzigstel des
 * Stundenpreises bezahlt partial, حضر من أول دقيقة
 * في الحصة kin of حضر من أول لحظة في الحصة (R89,
 * already read — neighbour; present from the first
 * minute of the lesson/ab der ersten Minute der
 * Stunde anwesend fresh), ما بانش في الحصة النهاردة
 * خالص/never showed up in the lesson today at all/
 * tauchte heute überhaupt nicht im Unterricht auf
 * absent, درس لايف عبر بلوجينز variants (حصة لايف
 * عبر/درس مباشر عبر/درس لايف على بلوجينز, live/online
 * lesson via bluejeans, Live-/Online-Stunde über
 * BlueJeans) platform, وجاهية/حضوري في مقر المدرسة
 * الأمريكية/face to face at the american school/
 * Präsenz in der amerikanischen Schule offline,
 * اتشال من الجدول cancelled (already read, with was
 * taken off the timetable — neighbours, kept; اتشال
 * من جدول الحصص/aus dem Stundenplan herausgenommen
 * fresh), برنامج مجاني تماما kin (wholly free
 * program/gänzlich kostenloses Programm) exempt,
 * uncovered numeral kin: additive tens/hundreds
 * (Ethiopic U+1372-137C, Aegean U+10110-10119, Coptic
 * epact U+102EA-102F3, Brahmi U+1105B-11065, Sinhala
 * archaic U+111EA-111F4, Warang Citi U+118EA-118F2,
 * Bhaiksuki U+11C63-11C6B, Meroitic U+109C9-109CF
 * tens, Medefaidrin U+16E8A-16E93 = 10-19, runic
 * U+16EE-16F0 = 17-19, Tamil U+0BF0-0BF2, Malayalam
 * U+0D70-0D72, Pahawh U+16B5B-16B5D, Ahom
 * U+1173A-1173B) unparseable, كل اتنين وتمانين شهر/
 * واحد وتمانين يوم/سبعتاشر سنة وست شهور frequencies
 * advancing monthly, finance categories (دخل بيع
 * المحاضرات الصوتية/audio lecture sales income/
 * Einnahmen aus Verkauf von Audiovorlesungen income,
 * مصاريف شراء الطباشير/chalk purchase expenses/
 * Ausgaben für Kreidekauf expense) signing 0, joined
 * teldacash/telda money placeholders reaching parents
 * (spaced telda cash and تلداكاش kin too), homework
 * أنجزت تمارين الواجب كلها kin probe (already read —
 * neighbour kin) with completed all the homework
 * exercises entirely/alle Hausaufgabenübungen
 * vollständig ausgeführt + ما أنجزتش تمارين الواجب
 * (already read — neighbour)/did not complete all the
 * homework exercises entirely/die
 * Hausaufgabenübungen nicht vollständig ausgeführt.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round91LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ الحصة كامل', 'collected the lesson amount in full', 'Stundenbetrag komplett kassiert', 'Stundenbetrag vollständig kassiert']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه مبلغ الحصة ما وصلنيش خالص', 'لسه تمن الحصة ما وصلنيش أبدا', 'lesson amount has still not reached me at all', 'lesson amount has still never reached me', 'Stundenbetrag ist bei mir noch gar nicht angekommen', 'Stundenbetrag ist bei mir noch nie angekommen']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع اتنين وعشرين تمن الحصة بس', 'paid a twenty-second of the lesson price', 'nur ein Zweiundzwanzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من أول دقيقة في الحصة', 'حضر من أول لحظة في الحصة', 'present from the first minute of the lesson', 'ab der ersten Minute der Stunde anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما بانش في الحصة النهاردة خالص', 'never showed up in the lesson today at all', 'tauchte heute überhaupt nicht im Unterricht auf']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر بلوجينز', 'حصة لايف عبر بلوجينز', 'درس مباشر عبر بلوجينز', 'درس لايف على بلوجينز', 'live lesson via bluejeans', 'online lesson via bluejeans', 'Live-Stunde über BlueJeans', 'Online-Stunde über BlueJeans']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة الأمريكية', 'حضوري في مقر المدرسة الأمريكية', 'face to face at the american school', 'Präsenz in der amerikanischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتشال من الجدول', 'اتشال من جدول الحصص', 'was taken off the timetable', 'aus dem Stundenplan herausgenommen']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['برنامج مجاني تماما', 'wholly free program', 'gänzlich kostenloses Programm']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Additive tens/hundreds numeral kin.
const glyph = (cp: number) => String.fromCodePoint(cp);
const NUM_CASES: Array<[string, string, string]> = [
  ['ethiopic twenty', `${glyph(0x1373)}/12/2026`, '2026-12-20'],
  ['ethiopic ten month', `21/${glyph(0x1372)}/2026`, '2026-10-21'],
  ['aegean thirty', `${glyph(0x10112)}/12/2026`, '2026-12-30'],
  ['coptic twenty', `${glyph(0x102EB)}/12/2026`, '2026-12-20'],
  ['brahmi twenty', `${glyph(0x1105C)}/12/2026`, '2026-12-20'],
  ['sinhala archaic twenty', `${glyph(0x111EB)}/12/2026`, '2026-12-20'],
  ['warang citi twenty', `${glyph(0x118EB)}/12/2026`, '2026-12-20'],
  ['bhaiksuki twenty', `${glyph(0x11C64)}/12/2026`, '2026-12-20'],
  ['meroitic twenty', `${glyph(0x109CA)}/12/2026`, '2026-12-20'],
  ['medefaidrin nineteen', `${glyph(0x16E93)}/12/2026`, '2026-12-19'],
  ['medefaidrin ten month', `21/${glyph(0x16E8A)}/2026`, '2026-10-21'],
  ['runic nineteen', `${glyph(0x16F0)}/12/2026`, '2026-12-19'],
  ['tamil ten', `${glyph(0x0BF0)}/12/2026`, '2026-12-10'],
  ['malayalam ten', `${glyph(0x0D70)}/12/2026`, '2026-12-10'],
  ['pahawh ten', `${glyph(0x16B5B)}/12/2026`, '2026-12-10'],
  ['ahom twenty', `${glyph(0x1173B)}/12/2026`, '2026-12-20'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${glyph(0x137A)}/12/2026`), '', 'date ethiopic ninety stays invalid');
eq(normalizeDateToISO(`${glyph(0x10118)}/2/2026`), '', 'date aegean ninety stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل اتنين وتمانين شهر', '2033-10-21', 1.22],
  ['every eighty-two months', '2033-10-21', 1.22],
  ['alle zweiundachtzig Monate', '2033-10-21', 1.22],
  ['كل واحد وتمانين يوم', '2027-03-12', 37.04],
  ['every eighty-one days', '2027-03-12', 37.04],
  ['alle einundachtzig Tage', '2027-03-12', 37.04],
  ['كل سبعتاشر سنة وست شهور', '2044-06-21', 0.48],
  ['every seventeen years and six months', '2044-06-21', 0.48],
  ['alle siebzehn Jahre und sechs Monate', '2044-06-21', 0.48],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل بيع المحاضرات الصوتية', 'audio lecture sales income', 'Einnahmen aus Verkauf von Audiovorlesungen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف شراء الطباشير', 'chalk purchase expenses', 'Ausgaben für Kreidekauf'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your teldacash number here', 'write your teldacash number here', 'add your teldacash number please', 'teldacash nummer hier eintragen', 'سجل رقم تلدا كاش هنا', 'ضيف رقم تلدا كاش لو سمحت', 'سجل رقم تلداكاش هنا', 'ضيف رقم تلداكاش لو سمحت', 'teldacash number goes here', 'type your telda cash number here', 'write your telda cash number here', 'add your telda cash number please', 'telda cash nummer hier eintragen', 'telda cash number goes here', 'type your telda money number here', 'write your telda money number here', 'add your telda money number please', 'telda money nummer hier eintragen', 'سجل رقم تلدا موني هنا', 'ضيف رقم تلدا موني لو سمحت', 'telda money number goes here']) {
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
for (const hw of ['أنجزت تمارين الواجب كلها', 'completed all the homework exercises entirely', 'alle Hausaufgabenübungen vollständig ausgeführt']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أنجزتش تمارين الواجب', 'did not complete all the homework exercises entirely', 'die Hausaufgabenübungen nicht vollständig ausgeführt']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R90/R89 phrases + already-working forms.
eq(normalizeRecordedToken('استلمت مبلغ الحصة كامل'), 'paid', 'neighbor R90 paid');
eq(normalizeRecordedToken('قبضت فلوس الحصة كاملة'), 'paid', 'neighbor R89 paid');
eq(normalizeRecordedToken('درس لايف عبر ويبيكس'), 'online', 'neighbor R90 online');
eq(normalizeRecordedToken('درس لايف عبر مايكروسوفت تيمز'), 'online', 'neighbor R89 online');
eq(advanceDueDateByFrequency('2026-12-21', 'كل واحد وتمانين شهر'), '2033-09-21', 'neighbor R90 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل تمانين شهر'), '2033-08-21', 'neighbor R89 frequency');
eq(normalizeDateToISO(`${glyph(0x3039)}/12/2026`), '2026-12-20', 'neighbor R90 hangzhou numerals');
eq(normalizeDateToISO(`${glyph(0x2473)}/${glyph(0x246B)}/2026`), '2026-12-20', 'neighbor R89 circled numerals');
eq(buildPaymentMethodLines({ instaPayId: 'type your instapaycash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R90 instapaycash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your wepaycash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R89 wepaycash placeholder suppressed');
eq(cardHw('خلصت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R90 homework');
eq(cardHw('أتممت حل تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R89 homework');
eq(getSignedTransactionAmount({ type: 'دخل بيع الحصص المسجلة', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R90 finance');
eq(getSignedTransactionAmount({ type: 'دخل بيع الملخصات الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R89 finance');

console.log(`review23Round91LessonsMoney: ${n} assertions passed`);
