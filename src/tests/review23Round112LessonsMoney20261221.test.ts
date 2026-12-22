/** Review23 round112 LESSONS/MONEY.
 * Fresh beyond R111: قبضت مبلغ القمة/المنتدى التدريبي
 * كاملا kin variants re-billed (قبضت/استلمت مبلغ الحلقة
 * التدريبية/المجلس التدريبي كاملا, collected/received
 * the training circle/council amount fully/completely,
 * Trainingskreis-/Trainingsratsbeitrag vollständig
 * bekommen fresh; received the training session amount
 * already read — neighbour), لسه فلوس الحصة ما
 * اتظبطتليش/ما اتعدلتليش خالص kin owing (لسه فلوس
 * الحصة/الدرس ما اتراجعتليش/ما اتدققتليش خالص,
 * session+lesson money has still not been reviewed/
 * audited for me at all, Sitzungs-+Stundengeld ist bei
 * mir noch gar nicht geprüft/kontrolliert worden fresh),
 * دفع تلاتة وأربعين تمن الحصة بس/paid a forty-third of
 * the lesson price/nur ein Dreiundvierzigstel des
 * Stundenpreises bezahlt partial, حضر من لحظة بداية
 * المؤتمر التدريبي/present from the moment the training
 * conference started/ab dem Moment des
 * Trainingskonferenzstarts anwesend present, ما حضرش
 * المؤتمر التدريبي النهاردة خالص/did not attend the
 * training conference at all today/war überhaupt nicht
 * bei der heutigen Trainingskonferenz absent, درس لايف
 * عبر تشينجاري variants (حصة لايف عبر/درس مباشر عبر/درس
 * لايف على تشينجاري, live/online lesson via
 * chingari/chingari app, Live-/Online-Stunde über
 * Chingari/Chingari App) platform (شيرشات/ShareChat
 * already read — neighbour; روبوسو/Roposo verified
 * failing too, Chingari taken), وجاهية/حضوري في مقر
 * المدرسة المقدونية/الألبانية, face to face at the
 * macedonian/albanian school, Präsenz in der
 * mazedonischen/albanischen Schule offline, اتأجل/
 * اتأخر من جدول الحصص cancelled (اتأجل/اتأجلت/اتأخر/
 * اتأخرت من الجدول/was postponed/delayed off the
 * schedule/aus dem Stundenplan vertagt/verzögert worden
 * fresh; aus dem Stundenplan verschoben already read —
 * neighbour), قمة/منتدى تدريبي مجاني تماما/completely/
 * wholly free training summit, völlig/gänzlich
 * kostenloser Trainingsgipfel exempt (مؤتمر/ملتقى
 * تدريبي مجاني تماما already read — swapped), uncovered
 * numeral kin: Suzhou tens + Elbasan/CaucasianAlbanian/
 * Vithkuqi/LinearA/Cypriot/ImperialAramaic/Palmyrene
 * ones composites (date+label read ''), 〺+elbasan-nine
 * thirty-nine out-of-range, 百 hundred, Roman Ⅻ and
 * fraction glyphs stay invalid — Roman/acrophonic
 * non-positional ruled, fraction partial stays partial),
 * كل مائة وتلاتة شهر/مائة واتنين يوم/تمانية وتلاتين سنة
 * وست شهور frequencies advancing monthly (كل مائة
 * واتنين شهر already read — neighbour), finance
 * categories (عوائد بيع الكتب الصوتية/audiobook sales
 * revenue/Einnahmen aus Verkauf von Hörbüchern income,
 * تكاليف شراء البراغي/screw purchase costs/Ausgaben für
 * Schraubenanschaffung expense) signing 0, joined
 * quettacash/quetta-money placeholders reaching parents
 * (spaced quetta cash and كويتا كاش/كويتا موني kin too;
 * ronnacash kin already read — neighbour), homework
 * لمعت في/ساطعت في تمارين الواجب كلها/sparkled/
 * glimmered in all the homework exercises completely/in
 * allen Hausaufgabenübungen gänzlich geglüht/
 * geschimmert + ما لمعتش في/ما ساطعتش في تمارين
 * الواجب/have not sparkled in all the homework
 * exercises completely/nicht in allen
 * Hausaufgabenübungen gänzlich geglüht (geglänzt already
 * read — swapped).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round112LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ الحلقة التدريبية كاملا', 'استلمت مبلغ الحلقة التدريبية كاملا', 'قبضت مبلغ المجلس التدريبي كاملا', 'استلمت مبلغ المجلس التدريبي كاملا', 'collected the training circle amount fully', 'received the training circle amount completely', 'collected the training council amount fully', 'received the training council amount completely', 'Trainingskreisbeitrag vollständig bekommen', 'Trainingsratsbeitrag vollständig bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتراجعتليش خالص', 'لسه فلوس الدرس ما اتراجعتليش خالص', 'لسه فلوس الحصة ما اتدققتليش خالص', 'لسه فلوس الدرس ما اتدققتليش خالص', 'session money has still not been reviewed for me at all', 'lesson money has still not been audited for me at all', 'Sitzungsgeld ist bei mir noch gar nicht geprüft worden', 'Stundengeld ist bei mir noch gar nicht kontrolliert worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع تلاتة وأربعين تمن الحصة بس', 'paid a forty-third of the lesson price', 'nur ein Dreiundvierzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية المؤتمر التدريبي', 'present from the moment the training conference started', 'ab dem Moment des Trainingskonferenzstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش المؤتمر التدريبي النهاردة خالص', 'did not attend the training conference at all today', 'war überhaupt nicht bei der heutigen Trainingskonferenz']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر تشينجاري', 'حصة لايف عبر تشينجاري', 'درس مباشر عبر تشينجاري', 'درس لايف على تشينجاري', 'live lesson via chingari', 'online lesson via chingari app', 'Live-Stunde über Chingari', 'Online-Stunde über Chingari App']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة المقدونية', 'حضوري في مقر المدرسة المقدونية', 'face to face at the macedonian school', 'Präsenz in der mazedonischen Schule', 'وجاهية في مقر المدرسة الألبانية', 'حضوري في مقر المدرسة الألبانية', 'face to face at the albanian school', 'Präsenz in der albanischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتأجل من جدول الحصص', 'اتأجل من الجدول', 'was postponed off the schedule', 'aus dem Stundenplan vertagt worden', 'اتأخر من جدول الحصص', 'اتأخر من الجدول', 'was delayed off the schedule', 'aus dem Stundenplan verzögert worden', 'اتأجلت من جدول الحصص', 'اتأخرت من جدول الحصص']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['قمة تدريبية مجانية تماما', 'منتدى تدريبي مجاني تماما', 'completely free training summit', 'wholly free training summit', 'völlig kostenloser Trainingsgipfel', 'gänzlich kostenloser Trainingsgipfel']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('مؤتمر تدريبي مجاني تماما'), 'exempted', 'neighbor مؤتمر تدريبي مجاني already read');

// --- 4. Suzhou tens + Elbasan/CaucasianAlbanian/Vithkuqi/LinearA/Cypriot/ImperialAramaic/Palmyrene ones composite numeral kin.
const cp = (c: number) => String.fromCodePoint(c);
const NUM_CASES: Array<[string, string, string]> = [
  ['suzhou-ten elbasan-one day', `〸${cp(0x10501)}/12/2026`, '2026-12-11'],
  ['suzhou-ten caucasianalbanian-one day', `〸${cp(0x10531)}/12/2026`, '2026-12-11'],
  ['suzhou-ten vithkuqi-one day', `〸${cp(0x10571)}/12/2026`, '2026-12-11'],
  ['suzhou-ten lineara-one day', `〸${cp(0x10601)}/12/2026`, '2026-12-11'],
  ['suzhou-ten cypriot-one day', `〸${cp(0x10801)}/12/2026`, '2026-12-11'],
  ['suzhou-ten imperialaramaic-one day', `〸${cp(0x10841)}/12/2026`, '2026-12-11'],
  ['suzhou-ten palmyrene-one day', `〸${cp(0x10861)}/12/2026`, '2026-12-11'],
  ['suzhou-ten palmyrene-two day', `〸${cp(0x10862)}/12/2026`, '2026-12-12'],
  ['suzhou-twenty elbasan-one day', `〹${cp(0x10501)}/12/2026`, '2026-12-21'],
  ['suzhou-thirty caucasianalbanian-one day', `〺${cp(0x10531)}/12/2026`, '2026-12-31'],
  ['suzhou-ten vithkuqi-two month', `21/〸${cp(0x10572)}/2026`, '2026-12-21'],
  ['suzhou-ten lineara-one month', `21/〸${cp(0x10601)}/2026`, '2026-11-21'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`〺${cp(0x10509)}/12/2026`), '', 'date suzhou-thirty elbasan-nine stays invalid');
eq(extractLessonLabelIsoDate(`حصة 〺${cp(0x10509)}/12/2026`), '', 'label suzhou-thirty elbasan-nine stays invalid');
eq(normalizeDateToISO('百/2/2026'), '', 'date cjk hundred stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل مائة وتلاتة شهر', '2035-07-21', 0.97],
  ['every one hundred three months', '2035-07-21', 0.97],
  ['alle einhundertdrei Monate', '2035-07-21', 0.97],
  ['كل مائة واتنين يوم', '2027-04-02', 29.41],
  ['every one hundred two days', '2027-04-02', 29.41],
  ['alle einhundertzwei Tage', '2027-04-02', 29.41],
  ['كل تمانية وتلاتين سنة وست شهور', '2065-06-21', 0.22],
  ['every thirty-eight years and six months', '2065-06-21', 0.22],
  ['alle achtunddreißig Jahre und sechs Monate', '2065-06-21', 0.22],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['عوائد بيع الكتب الصوتية', 'audiobook sales revenue', 'Einnahmen aus Verkauf von Hörbüchern'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['تكاليف شراء البراغي', 'screw purchase costs', 'Ausgaben für Schraubenanschaffung'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your quettacash number here', 'write your quettacash number here', 'add your quettacash number please', 'quettacash nummer hier eintragen', 'سجل رقم كويتا كاش هنا', 'ضيف رقم كويتا كاش لو سمحت', 'سجل رقم كويتاكاش هنا', 'ضيف رقم كويتاكاش لو سمحت', 'quettacash number goes here', 'type your quetta cash number here', 'write your quetta cash number here', 'add your quetta cash number please', 'quetta cash nummer hier eintragen', 'quetta cash number goes here', 'type your quetta money number here', 'write your quetta money number here', 'add your quetta money number please', 'quetta money nummer hier eintragen', 'سجل رقم كويتا موني هنا', 'ضيف رقم كويتا موني لو سمحت', 'quetta money number goes here']) {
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
for (const hw of ['لمعت في تمارين الواجب كلها', 'ساطعت في تمارين الواجب كلها', 'sparkled in all the homework exercises completely', 'glimmered in all the homework exercises completely', 'in allen Hausaufgabenübungen gänzlich geglüht', 'in allen Hausaufgabenübungen gänzlich geschimmert']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما لمعتش في تمارين الواجب', 'ما ساطعتش في تمارين الواجب', 'have not sparkled in all the homework exercises completely', 'nicht in allen Hausaufgabenübungen gänzlich geglüht']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R111/R110 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ القمة التدريبية كاملا'), 'paid', 'neighbor R111 paid');
eq(normalizeRecordedToken('قبضت مبلغ المؤتمر التدريبي كاملا'), 'paid', 'neighbor R110 paid');
eq(normalizeRecordedToken('received the training session amount completely'), 'paid', 'neighbor training session amount already read');
eq(normalizeRecordedToken('ملتقى تدريبي مجاني تماما'), 'exempted', 'neighbor R111 exempt');
eq(normalizeRecordedToken('دورة تدريبية مجانية تماما'), 'exempted', 'neighbor R110 exempt');
eq(normalizeRecordedToken('درس لايف عبر شيرشات'), 'online', 'neighbor R111 online');
eq(normalizeRecordedToken('درس لايف عبر موج'), 'online', 'neighbor R110 online');
eq(normalizeRecordedToken('اتعوض من جدول الحصص'), 'cancelled', 'neighbor R111 cancelled');
eq(normalizeRecordedToken('اتبدل من جدول الحصص'), 'cancelled', 'neighbor R110 cancelled');
eq(normalizeRecordedToken('aus dem Stundenplan verschoben worden'), 'cancelled', 'neighbor verschoben already read');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة واتنين شهر'), '2035-06-21', 'neighbor R111 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وواحد شهر'), '2035-05-21', 'neighbor R110 frequency');
eq(normalizeDateToISO(`〸${cp(0xA981)}/12/2026`), '2026-12-11', 'neighbor R111 suzhou javanese numerals');
eq(extractLessonLabelIsoDate(`حصة 〸${cp(0xA981)}/12/2026`), '2026-12-11', 'neighbor R111 suzhou javanese label');
eq(normalizeDateToISO(`〸${cp(0x1A01)}/12/2026`), '2026-12-11', 'neighbor R110 suzhou buginese numerals');
eq(extractLessonLabelIsoDate(`حصة 〸${cp(0x1A01)}/12/2026`), '2026-12-11', 'neighbor R110 suzhou buginese label');
eq(buildPaymentMethodLines({ instaPayId: 'type your ronnacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R111 ronnacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your yottacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R110 yottacash placeholder suppressed');
eq(cardHw('تألقت في تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R111 homework');
eq(cardHw('تفوقت في تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R110 homework');
eq(cardHw('in allen Hausaufgabenübungen gänzlich geglänzt').homeworkPctLabel, '100%', 'neighbor geglänzt already read');
eq(getSignedTransactionAmount({ type: 'عوائد بيع المسرحيات الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R111 finance');
eq(getSignedTransactionAmount({ type: 'عوائد بيع الروايات الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R110 finance');

console.log(`review23Round112LessonsMoney: ${n} assertions passed`);
