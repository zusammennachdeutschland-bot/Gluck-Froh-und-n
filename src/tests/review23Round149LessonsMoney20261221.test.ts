/** Review23 round149 LESSONS/MONEY.
 * Fresh beyond R148 (checklist R147+R148 deduped; every
 * group probe-failed before the fix, already-working
 * kin swapped out): قبضت/استلمت مبلغ التجمع/اللقاء
 * التوجيهي بالكامل kin (التأهيلي R148 + التنموي R147
 * already read — neighbours; collected/received the
 * orientation gathering/meeting amount in full,
 * Orientierungstreffenbeitrag/
 * Orientierungsbegegnungsbeitrag komplett bekommen —
 * probe-failed fresh), لسه فلوس الحصة ما اتلهوجتليش/
 * ما اتشوطتليش خالص kin owing (اتحمست/اتنشطت R148 +
 * اتسخنت/اتدفت/اتنورت/اتضوت + glowed/radiated/beamed
 * + hervorgeglüht/hervorgestrahlt already read —
 * swapped; incandesced/effulged +
 * hervorgeglommen/hervoraufgeblitzt fresh), دفع
 * تمانين تمن الحصة بس/paid an eightieth of the
 * lesson price/nur ein Achtzigstel des
 * Stundenpreises bezahlt partial, present from the
 * moment the orientation gathering/meeting started +
 * ab dem Moment des Orientierungstreffenbeginns/
 * Orientierungsbegegnungsbeginns anwesend present
 * (حضر بداية التجمع التوجيهي + guidance EN already
 * read — neighbours), ما حضرش التجمع/اللقاء التوجيهي
 * خالص absent (النهاردة form + guidance already read
 * — neighbours), حصة لايف عبر تطبيق ويرباي/جوتو
 * ويبينار variants (live/online lesson via
 * whereby/gotowebinar app, Live-/Online-Stunde über
 * Whereby/GoToWebinar App — bare عبر ويرباي + bare
 * via whereby already read, swapped) platform
 * (رينج سنترال already read — neighbour), وجاهية/
 * حضوري في مقر المدرسة الكاميرونية/السنغالية, face
 * to face at the cameroonian/senegalese school,
 * Präsenz in der kamerunischen/senegalesischen
 * Schule offline (الغانية/الكينية R148 + المكسيكية/
 * السلفادورية already read — neighbours), اتجز/
 * اتقصف من جدول الحصص cancelled (اتفسخ/اتبتر R148 +
 * اترفس/اتقلب + severed/axed + gefegt/geworfen
 * already read, swapped; was sheared/clipped off the
 * schedule, aus dem Stundenplan geschoren/gemäht
 * worden fresh), تجمع/لقاء توجيهي مجاني بالكامل,
 * completely/wholly free orientation
 * gathering/meeting, völlig kostenlose
 * Orientierungsveranstaltung/gänzlich kostenloses
 * Orientierungstreffen exempt (guidance free + völlig
 * kostenloses Orientierungstreffen already read —
 * neighbours/swapped), Phoenician tens U+10917 = 10
 * repeated additively + one U+10916 composites
 * (date read '' and label misread repeated tens;
 * standalone ten/one, ten+ones and twenty+one
 * already read — neighbours, Nabataean repeated
 * already read), Elymaic letter, Greek acrophonic
 * one, Roman Ⅻ and fraction glyphs stay invalid —
 * fraction partial stays partial), كل مائة وأربعين
 * شهر/مائة وتسعة وتلاتين يوم/خمسة وسبعين سنة وست
 * شهور frequencies advancing monthly (139 شهر
 * already read — neighbour), finance categories
 * (عوائد بيع روايات مغامرات/adventure novels sales
 * revenue/Abenteuerromane Verkaufserlöse income —
 * Einnahmen aus Verkauf von Abenteuerromanen already
 * read, swapped; تكاليف شراء أزاميل معدنية/metal
 * chisels purchase costs/Metallmeißel
 * Anschaffungskosten expense) signing 0 (روايات
 * جريمة/فراجير معدنية already read — neighbours),
 * joined heptatriacontacash/heptatriaconta-money
 * placeholders reaching parents (spaced heptatriaconta
 * cash and هيبتاترياكونتا كاش/هيبتاترياكونتا موني kin
 * too; hexatriacontacash kin already read —
 * neighbour), homework أتقنت سيرة/أحسنت مذكرات
 * تمارين الواجب كلها/mastered biography/memoirs all
 * the homework exercises completely/in allen
 * Hausaufgabenübungen gänzlich gemurmelt/gehaucht +
 * ما أتقنتش سيرة/ما أحسنتش مذكرات تمارين الواجب/have
 * not mastered biography all the homework exercises
 * completely/nicht in allen Hausaufgabenübungen
 * gänzlich gemurmelt (أتقنت ديوان/ملحمة + gebrummt/
 * gesäuselt already read — neighbours).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round149LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ التجمع التوجيهي بالكامل', 'استلمت مبلغ التجمع التوجيهي بالكامل', 'قبضت مبلغ اللقاء التوجيهي بالكامل', 'استلمت مبلغ اللقاء التوجيهي بالكامل', 'collected the orientation gathering amount in full', 'received the orientation gathering amount in full', 'collected the orientation meeting amount in full', 'received the orientation meeting amount in full', 'Orientierungstreffenbeitrag komplett bekommen', 'Orientierungsbegegnungsbeitrag komplett bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتلهوجتليش خالص', 'لسه فلوس الدرس ما اتلهوجتليش خالص', 'لسه فلوس الحصة ما اتشوطتليش خالص', 'لسه فلوس الدرس ما اتشوطتليش خالص', 'session money has still not incandesced for me at all', 'lesson money has still not incandesced for me at all', 'session money has still not effulged for me at all', 'lesson money has still not effulged for me at all', 'Sitzungsgeld ist bei mir noch gar nicht hervorgeglommen worden', 'Stundengeld ist bei mir noch gar nicht hervorgeglommen worden', 'Sitzungsgeld ist bei mir noch gar nicht hervoraufgeblitzt worden', 'Stundengeld ist bei mir noch gar nicht hervoraufgeblitzt worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع تمانين تمن الحصة بس', 'paid an eightieth of the lesson price', 'nur ein Achtzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['present from the moment the orientation gathering started', 'present from the moment the orientation meeting started', 'ab dem Moment des Orientierungstreffenbeginns anwesend', 'ab dem Moment des Orientierungsbegegnungsbeginns anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش التجمع التوجيهي خالص', 'ما حضرش اللقاء التوجيهي خالص', 'did not attend the orientation gathering at all today', 'did not attend the orientation meeting at all today', 'war überhaupt nicht bei der heutigen Orientierungsveranstaltung', 'war überhaupt nicht beim heutigen Orientierungstreffen']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['حصة لايف عبر تطبيق ويرباي', 'درس مباشر عبر تطبيق ويرباي', 'درس لايف على تطبيق ويرباي', 'حصة لايف على تطبيق ويرباي', 'حصة لايف عبر تطبيق جوتو ويبينار', 'درس مباشر عبر تطبيق جوتو ويبينار', 'حصة لايف عبر جوتو ويبينار', 'حصة لايف على جوتو ويبينار', 'live lesson via whereby app', 'online lesson via the whereby app', 'live lesson via gotowebinar app', 'online lesson via goto webinar app', 'Live-Stunde über Whereby App', 'Online-Stunde über die Whereby App', 'Live-Stunde über GoToWebinar App', 'Online-Stunde über die GoToWebinar App']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة الكاميرونية', 'حضوري في مقر المدرسة الكاميرونية', 'face to face at the cameroonian school', 'Präsenz in der kamerunischen Schule', 'وجاهية في مقر المدرسة السنغالية', 'حضوري في مقر المدرسة السنغالية', 'face to face at the senegalese school', 'Präsenz in der senegalesischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتجز من جدول الحصص', 'اتقصف من جدول الحصص', 'was sheared off the schedule', 'aus dem Stundenplan geschoren worden', 'was clipped off the schedule', 'aus dem Stundenplan gemäht worden']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['تجمع توجيهي مجاني بالكامل', 'لقاء توجيهي مجاني بالكامل', 'completely free orientation gathering', 'wholly free orientation meeting', 'completely free orientation meeting', 'wholly free orientation gathering', 'völlig kostenlose Orientierungsveranstaltung', 'gänzlich kostenloses Orientierungstreffen']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('تجمع تأهيلي مجاني بالكامل'), 'exempted', 'neighbor تجمع تأهيلي مجاني بالكامل already read (swapped)');
eq(normalizeRecordedToken('حصة لايف عبر تطبيق رينج سنترال'), 'online', 'neighbor رينج سنترال already read (swapped)');
eq(normalizeRecordedToken('حصة لايف عبر ويرباي'), 'online', 'neighbor bare عبر ويرباي already read (swapped)');
eq(normalizeRecordedToken('live lesson via whereby'), 'online', 'neighbor bare whereby already read (swapped)');
eq(normalizeRecordedToken('اتفسخ من جدول الحصص'), 'cancelled', 'neighbor اتفسخ R148 already read (swapped)');
eq(normalizeRecordedToken('اتشال من جدول الحصص'), 'cancelled', 'neighbor اتشال already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتحمستليش خالص'), 'not_paid', 'neighbor اتحمست R148 already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتنشطتليش خالص'), 'not_paid', 'neighbor اتنشطت R148 already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتنورتليش خالص'), 'not_paid', 'neighbor اتنورت already read (swapped)');
eq(normalizeRecordedToken('session money has still not glowed for me at all'), 'not_paid', 'neighbor glowed already read (swapped)');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التأهيلي بالكامل'), 'paid', 'neighbor التأهيلي R148 already read (swapped)');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التنموي بالكامل'), 'paid', 'neighbor التنموي R147 already read (swapped)');
eq(normalizeRecordedToken('collected the qualifying gathering amount in full'), 'paid', 'neighbor qualifying already read (swapped)');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة الغانية'), 'offline', 'neighbor الغانية R148 already read (swapped)');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة المكسيكية'), 'offline', 'neighbor المكسيكية already read (swapped)');
eq(normalizeRecordedToken('حضر بداية التجمع التوجيهي'), 'present', 'neighbor حضر بداية التجمع التوجيهي already read (swapped)');
eq(normalizeRecordedToken('حضر من لحظة بداية التجمع التوجيهي'), 'present', 'neighbor حضر من لحظة بداية التوجيهي already read (swapped)');
eq(normalizeRecordedToken('ما حضرش التجمع التوجيهي النهاردة خالص'), 'absent', 'neighbor النهاردة absent already read (swapped)');
eq(normalizeRecordedToken('completely free guidance gathering'), 'exempted', 'neighbor guidance free already read (swapped)');
eq(normalizeRecordedToken('völlig kostenloses Orientierungstreffen'), 'exempted', 'neighbor völlig kostenloses Orientierungstreffen already read (swapped)');

// --- 4. Phoenician repeated tens + ones composite numeral kin.
const cp = (c: number) => String.fromCodePoint(c);
const PTEN = cp(0x10917); // Phoenician ten, repeated additively
const PONE = cp(0x10916); // Phoenician one, repeated additively
const NUM_CASES: Array<[string, string, string]> = [
  ['phoenician-two-tens one day', `${PTEN}${PTEN}${PONE}/12/2026`, '2026-12-21'],
  ['phoenician-two-tens two-ones day', `${PTEN}${PTEN}${PONE}${PONE}/12/2026`, '2026-12-22'],
  ['phoenician-three-tens one day', `${PTEN}${PTEN}${PTEN}${PONE}/12/2026`, '2026-12-31'],
  ['phoenician-two-tens three-ones day', `${PTEN}${PTEN}${PONE}${PONE}${PONE}/12/2026`, '2026-12-23'],
  ['phoenician-two-tens day', `${PTEN}${PTEN}/12/2026`, '2026-12-20'],
  ['phoenician-three-tens day', `${PTEN}${PTEN}${PTEN}/12/2026`, '2026-12-30'],
  ['phoenician-two-tens five-ones day', `${PTEN}${PTEN}${PONE}${PONE}${PONE}${PONE}${PONE}/12/2026`, '2026-12-25'],
  ['phoenician-two-tens four-ones day', `${PTEN}${PTEN}${PONE}${PONE}${PONE}${PONE}/12/2026`, '2026-12-24'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${PTEN}${PONE}/12/2026`), '2026-12-11', 'neighbor phoenician ten+one already read (swapped)');
eq(normalizeDateToISO(`${PTEN}${PONE}${PONE}/12/2026`), '2026-12-12', 'neighbor phoenician ten+two-ones already read (swapped)');
eq(normalizeDateToISO(`${PTEN}/12/2026`), '2026-12-10', 'neighbor phoenician standalone ten already read');
eq(normalizeDateToISO(`${PONE}/12/2026`), '2026-12-01', 'neighbor phoenician standalone one already read');
eq(normalizeDateToISO(`${cp(0x10918)}${PONE}/12/2026`), '2026-12-21', 'neighbor phoenician twenty+one already read (swapped)');
eq(normalizeDateToISO(`${cp(0x10FE0)}/12/2026`), '', 'date elymaic letter stays invalid');
eq(normalizeDateToISO(`〸${cp(0x10142)}/12/2026`), '', 'date greek acrophonic one stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل مائة وأربعين شهر', '2038-08-21', 0.71],
  ['كل مائة واربعين شهر', '2038-08-21', 0.71],
  ['كل مائه وأربعين شهر', '2038-08-21', 0.71],
  ['every one hundred forty months', '2038-08-21', 0.71],
  ['alle einhundertvierzig Monate', '2038-08-21', 0.71],
  ['كل مائة وتسعة وتلاتين يوم', '2027-05-09', 21.58],
  ['كل مائة وتسعة وثلاثين يوم', '2027-05-09', 21.58],
  ['every one hundred thirty-nine days', '2027-05-09', 21.58],
  ['alle einhundertneununddreißig Tage', '2027-05-09', 21.58],
  ['كل خمسة وسبعين سنة وست شهور', '2102-06-21', 0.11],
  ['كل خمسه وسبعين سنه وست شهور', '2102-06-21', 0.11],
  ['every seventy-five years and six months', '2102-06-21', 0.11],
  ['alle fünfundsiebzig Jahre und sechs Monate', '2102-06-21', 0.11],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['عوائد بيع روايات مغامرات', 'adventure novels sales revenue', 'Abenteuerromane Verkaufserlöse'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['تكاليف شراء أزاميل معدنية', 'metal chisels purchase costs', 'Metallmeißel Anschaffungskosten'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات جريمة', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor روايات جريمة already read');
eq(getSignedTransactionAmount({ type: 'Einnahmen aus Verkauf von Abenteuerromanen', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor Abenteuerromanen Einnahmen already read (swapped)');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء فراجير معدنية', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor فراجير معدنية already signed (swapped)');

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your heptatriacontacash number here', 'write your heptatriacontacash number here', 'add your heptatriacontacash number please', 'heptatriacontacash nummer hier eintragen', 'سجل رقم هيبتاترياكونتا كاش هنا', 'ضيف رقم هيبتاترياكونتا كاش لو سمحت', 'سجل رقم هيبتاترياكونتاكاش هنا', 'ضيف رقم هيبتاترياكونتاكاش لو سمحت', 'heptatriacontacash number goes here', 'type your heptatriaconta cash number here', 'write your heptatriaconta cash number here', 'add your heptatriaconta cash number please', 'heptatriaconta cash nummer hier eintragen', 'heptatriaconta cash number goes here', 'type your heptatriaconta money number here', 'write your heptatriaconta money number here', 'add your heptatriaconta money number please', 'heptatriaconta money nummer hier eintragen', 'سجل رقم هيبتاترياكونتا موني هنا', 'ضيف رقم هيبتاترياكونتا موني لو سمحت', 'heptatriaconta money number goes here']) {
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
for (const hw of ['أتقنت سيرة تمارين الواجب كلها', 'أحسنت سيرة تمارين الواجب كلها', 'أتقنت مذكرات تمارين الواجب كلها', 'أحسنت مذكرات تمارين الواجب كلها', 'mastered biography all the homework exercises completely', 'perfected biography all the homework exercises completely', 'mastered memoirs all the homework exercises completely', 'perfected memoirs all the homework exercises completely', 'in allen Hausaufgabenübungen gänzlich gemurmelt', 'in allen Hausaufgabenübungen gänzlich gehaucht']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أتقنتش سيرة تمارين الواجب', 'ما أحسنتش سيرة تمارين الواجب', 'ما أتقنتش مذكرات تمارين الواجب', 'ما أحسنتش مذكرات تمارين الواجب', 'have not mastered biography all the homework exercises completely', 'have not mastered memoirs all the homework exercises completely', 'nicht in allen Hausaufgabenübungen gänzlich gemurmelt', 'nicht in allen Hausaufgabenübungen gänzlich gehaucht']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R148/R147 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ التجمع التأهيلي بالكامل'), 'paid', 'neighbor R148 paid');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التنموي بالكامل'), 'paid', 'neighbor R147 paid');
eq(normalizeRecordedToken('تجمع تأهيلي مجاني بالكامل'), 'exempted', 'neighbor R148 exempt');
eq(normalizeRecordedToken('تجمع تنموي مجاني بالكامل'), 'exempted', 'neighbor R147 exempt');
eq(normalizeRecordedToken('حصة لايف عبر تطبيق رينج سنترال'), 'online', 'neighbor R148 online');
eq(normalizeRecordedToken('حصة لايف عبر تطبيق بلوجينز'), 'online', 'neighbor R147 online');
eq(normalizeRecordedToken('اتفسخ من جدول الحصص'), 'cancelled', 'neighbor R148 cancelled');
eq(normalizeRecordedToken('اترفس من جدول الحصص'), 'cancelled', 'neighbor R147 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وتسعة وتلاتين شهر'), '2038-07-21', 'neighbor R148 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وتمانية وتلاتين شهر'), '2038-06-21', 'neighbor R147 frequency');
const cp2 = (c: number) => String.fromCodePoint(c);
eq(normalizeDateToISO(`${cp2(0x108AD)}${cp2(0x108AD)}${cp2(0x108A7)}/12/2026`), '2026-12-21', 'neighbor R148 nabataean numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp2(0x108AD)}${cp2(0x108AD)}${cp2(0x108A7)}/12/2026`), '2026-12-21', 'neighbor R148 nabataean label');
eq(normalizeDateToISO(`${cp2(0x1087E)}${cp2(0x1087E)}${cp2(0x10879)}/12/2026`), '2026-12-21', 'neighbor R147 palmyrene numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp2(0x1087E)}${cp2(0x1087E)}${cp2(0x10879)}/12/2026`), '2026-12-21', 'neighbor R147 palmyrene label');
eq(buildPaymentMethodLines({ instaPayId: 'type your hexatriacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R148 hexatriacontacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your pentatriacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R147 pentatriacontacash placeholder suppressed');
eq(cardHw('أتقنت ديوان تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R148 homework');
eq(cardHw('أتقنت مسرحية تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R147 homework');
eq(cardHw('in allen Hausaufgabenübungen gänzlich gebrummt').homeworkPctLabel, '100%', 'neighbor gebrummt already read (swapped)');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات جريمة', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R148 finance');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات غموض', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R147 finance');

console.log(`review23Round149LessonsMoney: ${n} assertions passed`);
