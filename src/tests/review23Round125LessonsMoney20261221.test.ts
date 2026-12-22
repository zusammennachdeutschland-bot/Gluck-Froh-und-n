/** Review23 round125 LESSONS/MONEY.
 * Fresh beyond R124 (checklist R123+R124 deduped; every
 * group probe-failed before the fix, already-read forms
 * swapped out): قبضت مبلغ التجمع/اللقاء التوجيهي كاملا
 * kin variants re-billed (قبضت/استلمت مبلغ التجمع/
 * اللقاء التوجيهي كاملا, collected/received the
 * guidance assembly/meeting amount fully/completely,
 * Orientierungsversammlungbeitrag/
 * Orientierungsbegegnungsbeitrag vollständig bekommen
 * fresh), لسه فلوس الحصة ما اتبرقليش/ما اتشعشعليش
 * خالص kin owing (لسه فلوس الحصة/الدرس ما اتبرقليش/
 * ما اتشعشعليش خالص, session+lesson money has still
 * not twinkled/glinted for me at all, Sitzungsgeld ist
 * bei mir noch gar nicht aufgeschimmert/Stundengeld
 * noch gar nicht aufgeglänzt worden fresh; shone/
 * sparkled/aufgeglitzert already read — swapped),
 * دفع ستة وخمسين تمن الحصة بس/paid a fifty-sixth of
 * the lesson price/nur ein Sechsundfünfzigstel des
 * Stundenpreises bezahlt partial, حضر من لحظة بداية
 * التجمع/اللقاء التوجيهي + حضر بداية التجمع التوجيهي/
 * present from the moment the guidance assembly/meeting
 * started/ab dem Moment des
 * Orientierungsversammlungsstarts/
 * Orientierungsbegegnungsstarts anwesend present, ما
 * حضرش التجمع/اللقاء التوجيهي النهاردة خالص/did not
 * attend the guidance assembly/meeting at all today/war
 * überhaupt nicht bei der heutigen
 * Orientierungsversammlung/Orientierungsbegegnung
 * absent, درس لايف عبر بيتشوت variants (حصة لايف عبر/
 * درس مباشر عبر/درس لايف على بيتشوت, live/online
 * lesson via bitchute/bitchute app, Live-/Online-Stunde
 * über BitChute/BitChute App) platform (كيك/kick
 * already read — neighbour), وجاهية/حضوري في مقر
 * المدرسة الموريشيوسية/السيشيلية, face to face at the
 * mauritian/seychellois school, Präsenz in der
 * mauritischen/seychellischen Schule offline (Arabic
 * الفلبينية/الفيتنامية already read — swapped), اتطوح/
 * اتخطف من جدول الحصص cancelled (اتطوح/اتطوحت/اتخطف/
 * اتخطفت من الجدول/was swung/grabbed off the schedule/
 * aus dem Stundenplan weggeschossen/weggepfeffert
 * worden fresh; اتقذف/hurled/flung/snatched already
 * read — swapped), تجمع توجيهي مجاني تماما/لقاء توجيهي
 * مجاني تماما, completely/wholly free guidance
 * assembly/meeting, völlig kostenlose
 * Orientierungsversammlung/gänzlich kostenlose
 * Orientierungsbegegnung exempt, uncovered numeral kin
 * next after Meroitic Cursive: Coptic Epact tens
 * (U+102EA-102EC = 10/20/30) + Coptic Epact ones
 * (U+102E1-102E9 = 1-9) composites (date read '',
 * label dropped the tens to 01/02/06, month read '';
 * standalone tens/ones already read), thirty+six
 * out-of-range, Greek acrophonic one, Roman Ⅻ and
 * fraction glyphs stay invalid — Roman/acrophonic
 * non-positional ruled, fraction partial stays
 * partial), كل مائة وستة عشر شهر/مائة وخمسة عشر يوم/
 * واحد وخمسين سنة وست شهور frequencies advancing
 * monthly (كل مائة وخمسة عشر شهر already read —
 * neighbour), finance categories (عوائد بيع الروايات
 * الرعبية/horror novel sales revenue/Einnahmen aus
 * Verkauf von Horrorromanen income, تكاليف شراء
 * البطانات/lining purchase costs/Ausgaben für
 * Futterstoffanschaffung expense) signing 0 (عوائد بيع
 * الروايات الرومانسية already read, تكاليف شراء
 * الأزرار already signed — swapped), joined
 * tridecacash/trideca-money placeholders reaching
 * parents (spaced trideca cash and ترايديكا كاش/
 * ترايديكا موني kin too; dodecacash kin already read —
 * neighbour), homework أتقنت إنجاز/أحسنت إنجاز تمارين
 * الواجب كلها/mastered/perfected completing all the
 * homework exercises completely/in allen
 * Hausaufgabenübungen gänzlich gesiegt/dominiert + ما
 * أتقنتش إنجاز/ما أحسنتش إنجاز تمارين الواجب/have not
 * mastered completing all the homework exercises
 * completely/nicht in allen Hausaufgabenübungen
 * gänzlich gesiegt (أتقنت حل/mastered solving/
 * triumphiert also read — أتقنت إنجاز taken as the
 * fresh form; geglänzt/gestrahlt already read —
 * swapped).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round125LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ التجمع التوجيهي كاملا', 'استلمت مبلغ التجمع التوجيهي كاملا', 'قبضت مبلغ اللقاء التوجيهي كاملا', 'استلمت مبلغ اللقاء التوجيهي كاملا', 'collected the guidance assembly amount fully', 'received the guidance assembly amount completely', 'collected the guidance meeting amount fully', 'received the guidance meeting amount completely', 'Orientierungsversammlungbeitrag vollständig bekommen', 'Orientierungsbegegnungsbeitrag vollständig bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتبرقليش خالص', 'لسه فلوس الدرس ما اتبرقليش خالص', 'لسه فلوس الحصة ما اتشعشعليش خالص', 'لسه فلوس الدرس ما اتشعشعليش خالص', 'session money has still not twinkled for me at all', 'lesson money has still not glinted for me at all', 'Sitzungsgeld ist bei mir noch gar nicht aufgeschimmert worden', 'Stundengeld ist bei mir noch gar nicht aufgeglänzt worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع ستة وخمسين تمن الحصة بس', 'paid a fifty-sixth of the lesson price', 'nur ein Sechsundfünfzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية التجمع التوجيهي', 'حضر من لحظة بداية اللقاء التوجيهي', 'حضر بداية التجمع التوجيهي', 'present from the moment the guidance assembly started', 'present from the moment the guidance meeting started', 'ab dem Moment des Orientierungsversammlungsstarts anwesend', 'ab dem Moment des Orientierungsbegegnungsstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش التجمع التوجيهي النهاردة خالص', 'ما حضرش اللقاء التوجيهي النهاردة خالص', 'did not attend the guidance assembly at all today', 'did not attend the guidance meeting at all today', 'war überhaupt nicht bei der heutigen Orientierungsversammlung', 'war überhaupt nicht bei der heutigen Orientierungsbegegnung']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر بيتشوت', 'حصة لايف عبر بيتشوت', 'درس مباشر عبر بيتشوت', 'درس لايف على بيتشوت', 'live lesson via bitchute', 'online lesson via bitchute app', 'Live-Stunde über BitChute', 'Online-Stunde über BitChute App']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة الموريشيوسية', 'حضوري في مقر المدرسة الموريشيوسية', 'face to face at the mauritian school', 'Präsenz in der mauritischen Schule', 'وجاهية في مقر المدرسة السيشيلية', 'حضوري في مقر المدرسة السيشيلية', 'face to face at the seychellois school', 'Präsenz in der seychellischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتطوح من جدول الحصص', 'اتطوح من الجدول', 'was swung off the schedule', 'aus dem Stundenplan weggeschossen worden', 'اتخطف من جدول الحصص', 'اتخطف من الجدول', 'was grabbed off the schedule', 'aus dem Stundenplan weggepfeffert worden', 'اتطوحت من جدول الحصص', 'اتخطفت من جدول الحصص']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['تجمع توجيهي مجاني تماما', 'لقاء توجيهي مجاني تماما', 'completely free guidance assembly', 'wholly free guidance meeting', 'völlig kostenlose Orientierungsversammlung', 'gänzlich kostenlose Orientierungsbegegnung']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('ملتقى إرشادي مجاني تماما'), 'exempted', 'neighbor ملتقى إرشادي مجاني already read');
eq(normalizeRecordedToken('درس لايف عبر كيك'), 'online', 'neighbor كيك already read (swapped)');
eq(normalizeRecordedToken('اتقذف من جدول الحصص'), 'cancelled', 'neighbor اتقذف already read (swapped)');

// --- 4. Coptic Epact tens + ones composite numeral kin.
const cp = (c: number) => String.fromCodePoint(c);
const NUM_CASES: Array<[string, string, string]> = [
  ['coptic-epact-ten coptic-epact-one day', `${cp(0x102EA)}${cp(0x102E1)}/12/2026`, '2026-12-11'],
  ['coptic-epact-ten coptic-epact-two day', `${cp(0x102EA)}${cp(0x102E2)}/12/2026`, '2026-12-12'],
  ['coptic-epact-ten coptic-epact-three day', `${cp(0x102EA)}${cp(0x102E3)}/12/2026`, '2026-12-13'],
  ['coptic-epact-ten coptic-epact-four day', `${cp(0x102EA)}${cp(0x102E4)}/12/2026`, '2026-12-14'],
  ['coptic-epact-ten coptic-epact-five day', `${cp(0x102EA)}${cp(0x102E5)}/12/2026`, '2026-12-15'],
  ['coptic-epact-ten coptic-epact-six day', `${cp(0x102EA)}${cp(0x102E6)}/12/2026`, '2026-12-16'],
  ['coptic-epact-twenty coptic-epact-one day', `${cp(0x102EB)}${cp(0x102E1)}/12/2026`, '2026-12-21'],
  ['coptic-epact-thirty coptic-epact-one day', `${cp(0x102EC)}${cp(0x102E1)}/12/2026`, '2026-12-31'],
  ['coptic-epact-ten coptic-epact-two month', `21/${cp(0x102EA)}${cp(0x102E2)}/2026`, '2026-12-21'],
  ['coptic-epact-ten coptic-epact-one month', `21/${cp(0x102EA)}${cp(0x102E1)}/2026`, '2026-11-21'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${cp(0x102EC)}${cp(0x102E6)}/12/2026`), '', 'date coptic-epact-thirty coptic-epact-six stays invalid');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x102EC)}${cp(0x102E6)}/12/2026`), '', 'label coptic-epact-thirty coptic-epact-six stays invalid');
eq(normalizeDateToISO(`〸${cp(0x10142)}/12/2026`), '', 'date greek acrophonic one stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل مائة وستة عشر شهر', '2036-08-21', 0.86],
  ['every one hundred sixteen months', '2036-08-21', 0.86],
  ['alle einhundertsechzehn Monate', '2036-08-21', 0.86],
  ['كل مائة وخمسة عشر يوم', '2027-04-15', 26.09],
  ['every one hundred fifteen days', '2027-04-15', 26.09],
  ['alle einhundertfünfzehn Tage', '2027-04-15', 26.09],
  ['كل واحد وخمسين سنة وست شهور', '2078-06-21', 0.16],
  ['every fifty-one years and six months', '2078-06-21', 0.16],
  ['alle einundfünfzig Jahre und sechs Monate', '2078-06-21', 0.16],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['عوائد بيع الروايات الرعبية', 'horror novel sales revenue', 'Einnahmen aus Verkauf von Horrorromanen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['تكاليف شراء البطانات', 'lining purchase costs', 'Ausgaben für Futterstoffanschaffung'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);
eq(getSignedTransactionAmount({ type: 'عوائد بيع الروايات المغامراتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor روايات مغامراتية already read');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء الأزرار', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor أزرار already signed (swapped)');

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your tridecacash number here', 'write your tridecacash number here', 'add your tridecacash number please', 'tridecacash nummer hier eintragen', 'سجل رقم ترايديكا كاش هنا', 'ضيف رقم ترايديكا كاش لو سمحت', 'سجل رقم ترايديكاكاش هنا', 'ضيف رقم ترايديكاكاش لو سمحت', 'tridecacash number goes here', 'type your trideca cash number here', 'write your trideca cash number here', 'add your trideca cash number please', 'trideca cash nummer hier eintragen', 'trideca cash number goes here', 'type your trideca money number here', 'write your trideca money number here', 'add your trideca money number please', 'trideca money nummer hier eintragen', 'سجل رقم ترايديكا موني هنا', 'ضيف رقم ترايديكا موني لو سمحت', 'trideca money number goes here']) {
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
for (const hw of ['أتقنت إنجاز تمارين الواجب كلها', 'أحسنت إنجاز تمارين الواجب كلها', 'mastered completing all the homework exercises completely', 'perfected completing all the homework exercises completely', 'in allen Hausaufgabenübungen gänzlich gesiegt', 'in allen Hausaufgabenübungen gänzlich dominiert']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أتقنتش إنجاز تمارين الواجب', 'ما أحسنتش إنجاز تمارين الواجب', 'have not mastered completing all the homework exercises completely', 'nicht in allen Hausaufgabenübungen gänzlich gesiegt']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R124/R123 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ الملتقى الإرشادي كاملا'), 'paid', 'neighbor R124 paid');
eq(normalizeRecordedToken('قبضت مبلغ الندوة الإرشادية كاملا'), 'paid', 'neighbor R123 paid');
eq(normalizeRecordedToken('ملتقى إرشادي مجاني تماما'), 'exempted', 'neighbor R124 exempt');
eq(normalizeRecordedToken('جلسة إرشادية مجانية تماما'), 'exempted', 'neighbor R123 exempt');
eq(normalizeRecordedToken('درس لايف عبر رامبل'), 'online', 'neighbor R124 online');
eq(normalizeRecordedToken('درس لايف عبر لوم'), 'online', 'neighbor R123 online');
eq(normalizeRecordedToken('اتحدف من جدول الحصص'), 'cancelled', 'neighbor R124 cancelled');
eq(normalizeRecordedToken('اتشقلب من جدول الحصص'), 'cancelled', 'neighbor R123 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وخمسة عشر شهر'), '2036-07-21', 'neighbor R124 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وأربعة عشر شهر'), '2036-06-21', 'neighbor R123 frequency');
eq(normalizeDateToISO(`${cp(0x109C9)}${cp(0x109C0)}/12/2026`), '2026-12-11', 'neighbor R124 meroitic numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x109C9)}${cp(0x109C0)}/12/2026`), '2026-12-11', 'neighbor R124 meroitic label');
eq(normalizeDateToISO(`${cp(0x11C63)}${cp(0x11C5A)}/12/2026`), '2026-12-11', 'neighbor R123 bhaiksuki numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x11C63)}${cp(0x11C5A)}/12/2026`), '2026-12-11', 'neighbor R123 bhaiksuki label');
eq(buildPaymentMethodLines({ instaPayId: 'type your dodecacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R124 dodecacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your hendecacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R123 hendecacash placeholder suppressed');
eq(cardHw('أتقنت حل تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R124 homework');
eq(cardHw('أتقنت في تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R123 homework');
eq(getSignedTransactionAmount({ type: 'عوائد بيع الروايات المغامراتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R124 finance');
eq(getSignedTransactionAmount({ type: 'عوائد بيع الروايات الكوميدية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R123 finance');

console.log(`review23Round125LessonsMoney: ${n} assertions passed`);
