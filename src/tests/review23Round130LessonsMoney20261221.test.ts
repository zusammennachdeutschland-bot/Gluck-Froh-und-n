/** Review23 round130 LESSONS/MONEY.
 * Fresh beyond R129 (checklist R128+R129 deduped; every
 * group probe-failed before the fix, already-read forms
 * swapped out): قبضت/استلمت مبلغ التجمع/اللقاء
 * التفاعلي بالكامل kin (collected/received the
 * interactive gathering/meeting amount in full,
 * Interaktionstreffenbeitrag/
 * Interaktionsbegegnungsbeitrag komplett bekommen fresh;
 * التجمع/اللقاء التطويري بالكامل already read —
 * neighbour), لسه فلوس الحصة ما اتلمعتليش/ما
 * اتبرقتليش خالص kin owing (Arabic forms already read
 * not_paid — neighbours inside the group; session/lesson
 * money has still not glinted/twinkled forth for me at
 * all, Sitzungsgeld/Stundengeld noch gar nicht
 * hervorgeblitzt/hervorgeschimmert worden fresh;
 * اتبهرج/اتزغلل/dazzled/sparkled/hervorgeglänzt/
 * hervorgestrahlt already read — swapped), دفع واحد
 * وستين تمن الحصة بس/paid a sixty-first of the lesson
 * price/nur ein Einundsechzigstel des Stundenpreises
 * bezahlt partial, حضر من لحظة بداية التجمع/اللقاء
 * التفاعلي + حضر بداية التجمع التفاعلي/present from
 * the moment the interactive gathering/meeting started/
 * ab dem Moment des Interaktionstreffenstarts/
 * Interaktionsbegegnungsstarts anwesend present, ما
 * حضرش التجمع/اللقاء التفاعلي النهاردة خالص + ما حضرش
 * التجمع التفاعلي خالص/did not attend the interactive
 * gathering/meeting at all today/war überhaupt nicht
 * bei dem heutigen Interaktionstreffen/bei der heutigen
 * Interaktionsbegegnung absent, درس لايف عبر وياك
 * variants (حصة لايف عبر/درس مباشر عبر/درس لايف على
 * وياك, live/online lesson via weyak/weyak app,
 * Live-/Online-Stunde über Weyak/Weyak App) platform
 * (تويتش/twitch and كيك/kick Arabic already read —
 * neighbours, swapped), وجاهية/حضوري في مقر المدرسة
 * القبرصية/الباهامية, face to face at the cypriot/
 * bahamian school, Präsenz in der zyprischen/
 * bahamaischen Schule offline (المالطية/البربادوسية
 * already read — neighbour), اتطرد من جدول الحصص
 * cancelled (اتطرد/اتنطر من الجدول/was expelled/
 * driven off the schedule/aus dem Stundenplan
 * weggejagt/weggetrieben worden fresh; اتقصى/اتنفى/
 * exiled/banished already read — swapped), تجمع/لقاء تفاعلي مجاني
 * بالكامل, completely/wholly free interactive
 * gathering/meeting, völlig kostenloses
 * Interaktionstreffen/gänzlich kostenlose
 * Interaktionsbegegnung exempt (تجمع/لقاء تطويري مجاني
 * بالكامل already read — neighbour), uncovered numeral
 * kin next after Ottoman Siyaq tens+ones: Ottoman Siyaq
 * alternate ten (U+1ED37 = 10) + alternate ones
 * (U+1ED2F-1ED36 = 2-9) and regular ones composites,
 * plus Ottoman tens + alternate ones composites (date
 * dropped the ten to 02/09, month read ''; standalone
 * alt ones/ten already read), thirty+alt-nine
 * out-of-range, Greek acrophonic one, Roman Ⅻ and
 * fraction glyphs stay invalid — Roman/acrophonic
 * non-positional ruled, fraction partial stays
 * partial), كل مائة وواحد وعشرين شهر/مائة وعشرين
 * يوم/ستة وخمسين سنة وست شهور frequencies advancing
 * monthly (كل مائة وعشرين شهر already read —
 * neighbour), finance categories (عوائد بيع روايات
 * الصحراء/desert novel sales revenue/Einnahmen aus
 * Verkauf von Wüstenromanen income, تكاليف شراء دفاتر
 * الرسم/drawing notebook/sketchbook purchase costs/
 * Ausgaben für Zeichenheftanschaffung/
 * Skizzenbuchanschaffung expense) signing 0 (عوائد بيع
 * روايات البحر already read — swapped), joined
 * octadecacash/octadeca-money placeholders reaching
 * parents (spaced octadeca cash and أوكتاديكا كاش/
 * أوكتاديكا موني kin too; heptadecacash kin already
 * read — neighbour), homework أتقنت تدريب/أحسنت تدريب
 * تمارين الواجب كلها/mastered training/perfected
 * drilling all the homework exercises completely/in
 * allen Hausaufgabenübungen gänzlich geblitzt/
 * geflackert + ما أتقنتش تدريب/ما أحسنتش تدريب تمارين
 * الواجب/have not mastered training all the homework
 * exercises completely/nicht in allen
 * Hausaufgabenübungen gänzlich geblitzt (أتقنت ممارسة/
 * mastered practising/gejubelt/gefeiert also read —
 * أتقنت تدريب taken as the fresh form; gefunkelt/
 * geschimmert already read — swapped).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round130LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ التجمع التفاعلي بالكامل', 'استلمت مبلغ التجمع التفاعلي بالكامل', 'قبضت مبلغ اللقاء التفاعلي بالكامل', 'استلمت مبلغ اللقاء التفاعلي بالكامل', 'collected the interactive gathering amount in full', 'received the interactive gathering amount in full', 'collected the interactive meeting amount in full', 'received the interactive meeting amount in full', 'Interaktionstreffenbeitrag komplett bekommen', 'Interaktionsbegegnungsbeitrag komplett bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتلمعتليش خالص', 'لسه فلوس الدرس ما اتلمعتليش خالص', 'لسه فلوس الحصة ما اتبرقتليش خالص', 'لسه فلوس الدرس ما اتبرقتليش خالص', 'session money has still not glinted forth for me at all', 'lesson money has still not twinkled forth for me at all', 'session money has still not twinkled forth for me at all', 'lesson money has still not glinted forth for me at all', 'Sitzungsgeld ist bei mir noch gar nicht hervorgeblitzt worden', 'Stundengeld ist bei mir noch gar nicht hervorgeschimmert worden', 'Sitzungsgeld ist bei mir noch gar nicht hervorgeschimmert worden', 'Stundengeld ist bei mir noch gar nicht hervorgeblitzt worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع واحد وستين تمن الحصة بس', 'paid a sixty-first of the lesson price', 'nur ein Einundsechzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية التجمع التفاعلي', 'حضر من لحظة بداية اللقاء التفاعلي', 'حضر بداية التجمع التفاعلي', 'present from the moment the interactive gathering started', 'present from the moment the interactive meeting started', 'ab dem Moment des Interaktionstreffenstarts anwesend', 'ab dem Moment des Interaktionsbegegnungsstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش التجمع التفاعلي النهاردة خالص', 'ما حضرش اللقاء التفاعلي النهاردة خالص', 'ما حضرش التجمع التفاعلي خالص', 'did not attend the interactive gathering at all today', 'did not attend the interactive meeting at all today', 'war überhaupt nicht bei dem heutigen Interaktionstreffen', 'war überhaupt nicht bei der heutigen Interaktionsbegegnung']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر وياك', 'حصة لايف عبر وياك', 'درس مباشر عبر وياك', 'درس لايف على وياك', 'live lesson via weyak', 'online lesson via weyak app', 'Live-Stunde über Weyak', 'Online-Stunde über Weyak App']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة القبرصية', 'حضوري في مقر المدرسة القبرصية', 'face to face at the cypriot school', 'Präsenz in der zyprischen Schule', 'وجاهية في مقر المدرسة الباهامية', 'حضوري في مقر المدرسة الباهامية', 'face to face at the bahamian school', 'Präsenz in der bahamaischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتطرد من جدول الحصص', 'اتطرد من الجدول', 'was expelled off the schedule', 'aus dem Stundenplan weggejagt worden', 'was driven off the schedule', 'aus dem Stundenplan weggetrieben worden', 'اتطردت من جدول الحصص', 'اتنطر من جدول الحصص', 'اتنطر من الجدول', 'اتنطرت من جدول الحصص']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['تجمع تفاعلي مجاني بالكامل', 'لقاء تفاعلي مجاني بالكامل', 'completely free interactive gathering', 'wholly free interactive meeting', 'völlig kostenloses Interaktionstreffen', 'gänzlich kostenlose Interaktionsbegegnung']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('تجمع تطويري مجاني بالكامل'), 'exempted', 'neighbor تجمع تطويري مجاني بالكامل already read');
eq(normalizeRecordedToken('درس لايف عبر تويتش'), 'online', 'neighbor تويتش already read (swapped)');
eq(normalizeRecordedToken('درس لايف عبر كيك'), 'online', 'neighbor كيك already read (swapped)');
eq(normalizeRecordedToken('اتقصى من جدول الحصص'), 'cancelled', 'neighbor اتقصى already read (swapped)');

// --- 4. Ottoman Siyaq alternate ten + ones composite numeral kin.
const cp = (c: number) => String.fromCodePoint(c);
const ALT10 = cp(0x1ED37), ALT = (d: number) => cp(0x1ED2D + d); // alt ones 2-9
const NUM_CASES: Array<[string, string, string]> = [
  ['ottoman-alt-ten alt-two day', `${ALT10}${ALT(2)}/12/2026`, '2026-12-12'],
  ['ottoman-alt-ten alt-three day', `${ALT10}${ALT(3)}/12/2026`, '2026-12-13'],
  ['ottoman-alt-ten alt-four day', `${ALT10}${ALT(4)}/12/2026`, '2026-12-14'],
  ['ottoman-alt-ten alt-five day', `${ALT10}${ALT(5)}/12/2026`, '2026-12-15'],
  ['ottoman-alt-ten alt-six day', `${ALT10}${ALT(6)}/12/2026`, '2026-12-16'],
  ['ottoman-alt-ten alt-nine day', `${ALT10}${ALT(9)}/12/2026`, '2026-12-19'],
  ['ottoman-alt-ten one day', `${ALT10}${cp(0x1ED01)}/12/2026`, '2026-12-11'],
  ['ottoman-ten alt-two day', `${cp(0x1ED0A)}${ALT(2)}/12/2026`, '2026-12-12'],
  ['ottoman-twenty alt-one-ish day', `${cp(0x1ED0B)}${ALT(2)}/12/2026`, '2026-12-22'],
  ['ottoman-alt-ten alt-two month', `21/${ALT10}${ALT(2)}/2026`, '2026-12-21'],
  ['ottoman-alt-ten one month', `21/${ALT10}${cp(0x1ED01)}/2026`, '2026-11-21'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${cp(0x1ED0C)}${ALT(9)}/12/2026`), '', 'date ottoman-thirty alt-nine stays invalid');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x1ED0C)}${ALT(9)}/12/2026`), '', 'label ottoman-thirty alt-nine stays invalid');
eq(normalizeDateToISO(`〸${cp(0x10142)}/12/2026`), '', 'date greek acrophonic one stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل مائة وواحد وعشرين شهر', '2037-01-21', 0.83],
  ['every one hundred twenty-one months', '2037-01-21', 0.83],
  ['alle einhunderteinundzwanzig Monate', '2037-01-21', 0.83],
  ['كل مائة وعشرين يوم', '2027-04-20', 25],
  ['every one hundred twenty days', '2027-04-20', 25],
  ['alle einhundertzwanzig Tage', '2027-04-20', 25],
  ['كل ستة وخمسين سنة وست شهور', '2083-06-21', 0.15],
  ['every fifty-six years and six months', '2083-06-21', 0.15],
  ['alle sechsundfünfzig Jahre und sechs Monate', '2083-06-21', 0.15],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['عوائد بيع روايات الصحراء', 'desert novel sales revenue', 'Einnahmen aus Verkauf von Wüstenromanen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['تكاليف شراء دفاتر الرسم', 'drawing notebook purchase costs', 'sketchbook purchase costs', 'Ausgaben für Zeichenheftanschaffung', 'Ausgaben für Skizzenbuchanschaffung'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات البحر', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor روايات بحر already read');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء أظرف البريد', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor أظرف بريد already signed (swapped)');

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your octadecacash number here', 'write your octadecacash number here', 'add your octadecacash number please', 'octadecacash nummer hier eintragen', 'سجل رقم أوكتاديكا كاش هنا', 'ضيف رقم أوكتاديكا كاش لو سمحت', 'سجل رقم أوكتاديكاكاش هنا', 'ضيف رقم أوكتاديكاكاش لو سمحت', 'octadecacash number goes here', 'type your octadeca cash number here', 'write your octadeca cash number here', 'add your octadeca cash number please', 'octadeca cash nummer hier eintragen', 'octadeca cash number goes here', 'type your octadeca money number here', 'write your octadeca money number here', 'add your octadeca money number please', 'octadeca money nummer hier eintragen', 'سجل رقم أوكتاديكا موني هنا', 'ضيف رقم أوكتاديكا موني لو سمحت', 'octadeca money number goes here']) {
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
for (const hw of ['أتقنت تدريب تمارين الواجب كلها', 'أحسنت تدريب تمارين الواجب كلها', 'mastered training all the homework exercises completely', 'perfected drilling all the homework exercises completely', 'in allen Hausaufgabenübungen gänzlich geblitzt', 'in allen Hausaufgabenübungen gänzlich geflackert']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أتقنتش تدريب تمارين الواجب', 'ما أحسنتش تدريب تمارين الواجب', 'have not mastered training all the homework exercises completely', 'nicht in allen Hausaufgabenübungen gänzlich geblitzt']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R129/R128 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ التجمع التطويري بالكامل'), 'paid', 'neighbor R129 paid');
eq(normalizeRecordedToken('قبضت مبلغ الملتقى التدريبي بالكامل'), 'paid', 'neighbor R128 paid');
eq(normalizeRecordedToken('تجمع تطويري مجاني بالكامل'), 'exempted', 'neighbor R129 exempt');
eq(normalizeRecordedToken('ملتقى تدريبي مجاني بالكامل'), 'exempted', 'neighbor R128 exempt');
eq(normalizeRecordedToken('درس لايف عبر تويتش'), 'online', 'neighbor R129 online');
eq(normalizeRecordedToken('درس لايف عبر تروفو'), 'online', 'neighbor R128 online');
eq(normalizeRecordedToken('اتقصى من جدول الحصص'), 'cancelled', 'neighbor R129 cancelled');
eq(normalizeRecordedToken('اتركن من جدول الحصص'), 'cancelled', 'neighbor R128 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وعشرين شهر'), '2036-12-21', 'neighbor R129 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وتسعة عشر شهر'), '2036-11-21', 'neighbor R128 frequency');
eq(normalizeDateToISO(`${cp(0x1ED0A)}${cp(0x1ED01)}/12/2026`), '2026-12-11', 'neighbor R129 ottoman siyaq numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x1ED0A)}${cp(0x1ED01)}/12/2026`), '2026-12-11', 'neighbor R129 ottoman siyaq label');
eq(normalizeDateToISO(`${cp(0x1EC7A)}${cp(0x1EC71)}/12/2026`), '2026-12-11', 'neighbor R128 indic siyaq numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x1EC7A)}${cp(0x1EC71)}/12/2026`), '2026-12-11', 'neighbor R128 indic siyaq label');
eq(buildPaymentMethodLines({ instaPayId: 'type your heptadecacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R129 heptadecacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your hexadecacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R128 hexadecacash placeholder suppressed');
eq(cardHw('أتقنت ممارسة تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R129 homework');
eq(cardHw('أتقنت تطبيق تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R128 homework');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات البحر', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R129 finance');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات الغموض', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R128 finance');

console.log(`review23Round130LessonsMoney: ${n} assertions passed`);
