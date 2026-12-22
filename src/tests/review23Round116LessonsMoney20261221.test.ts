/** Review23 round116 LESSONS/MONEY.
 * Fresh beyond R115: قبضت مبلغ الكلمة/الموعظة التدريبية
 * كاملا kin variants re-billed (قبضت/استلمت مبلغ الكلمة/
 * الموعظة التدريبية كاملا, collected/received the training
 * address/exhortation amount fully/completely,
 * Trainingsansprache-/Trainingsermahnungbeitrag
 * vollständig bekommen fresh; Trainingspredigtbeitrag
 * vollständig bekommen already read — swapped to
 * neighbours), لسه فلوس الحصة ما اتصقلتليش/ما اتلمعتليش
 * خالص kin owing (لسه فلوس الحصة/الدرس ما اتصقلتليش/ما
 * اتلمعتليش خالص, session+lesson money has still not
 * been polished/shined for me at all, Sitzungs-+
 * Stundengeld ist bei mir noch gar nicht poliert/blank
 * gerieben worden fresh), دفع سبعة وأربعين تمن الحصة بس/
 * paid a forty-seventh of the lesson price/nur ein
 * Siebenundvierzigstel des Stundenpreises bezahlt
 * partial, حضر من لحظة بداية الخطبة التدريبية/present
 * from the moment the training sermon started/ab dem
 * Moment des Trainingspredigtstarts anwesend present, ما
 * حضرش الخطبة التدريبية النهاردة خالص/did not attend
 * the training sermon at all today/war überhaupt nicht
 * bei der heutigen Trainingspredigt absent, درس لايف عبر
 * ستريم يارد variants (حصة لايف عبر/درس مباشر عبر/درس
 * لايف على ستريم يارد, live/online lesson via streamyard/
 * streamyard app, Live-/Online-Stunde über StreamYard/
 * StreamYard App) platform (ترو لايف/Trovo Live already
 * read — neighbour), وجاهية/حضوري في مقر المدرسة
 * القرغيزية/التركمانية, face to face at the kyrgyz/
 * turkmen school, Präsenz in der kirgisischen/
 * turkmenischen Schule offline, اتنزع/اتخلع من جدول
 * الحصص cancelled (اتنزع/اتنزعت/اتخلع/اتخلعت من الجدول/
 * was ripped/pried off the schedule/aus dem Stundenplan
 * herausgerissen/herausgehebelt worden fresh), كلمة/موعظة
 * تدريبية مجانية تماما/completely/wholly free training
 * address/exhortation, völlig/gänzlich kostenlose
 * Trainingsansprache/-ermahnung exempt (محاضرة تدريبية
 * مجانية تماما already read — swapped), uncovered
 * numeral kin: Suzhou tens + combining Devanagari ones
 * (U+A8E1-A8E9 = 1-9) composites (date read '', label
 * dropped the tens to 01/02/05), 〺+devanagari-six
 * out-of-range, Greek acrophonic one, Roman Ⅻ and
 * fraction glyphs stay invalid — Roman/acrophonic
 * non-positional ruled, fraction partial stays partial),
 * كل مائة وسبعة شهر/مائة وستة يوم/اتنين وأربعين سنة وست
 * شهور frequencies advancing monthly (كل مائة وستة شهر
 * already read — neighbour), finance categories (عوائد
 * بيع القصص الصوتية/audio story sales revenue/Einnahmen
 * aus Verkauf von Hörgeschichten income, تكاليف شراء
 * الأزرار/button purchase costs/Ausgaben für
 * Knopfanschaffung expense) signing 0, joined quadcash/
 * quad-money placeholders reaching parents (spaced quad
 * cash and كواد كاش/كواد موني kin too; tricash kin
 * already read — neighbour), homework تفتحت في/أزهرت في
 * تمارين الواجب كلها/opened up/blossomed in all the
 * homework exercises completely/in allen
 * Hausaufgabenübungen gänzlich aufgegangen/erblüht + ما
 * تفتحتش في/ما أزهرتش في تمارين الواجب/have not opened
 * up in all the homework exercises completely/nicht in
 * allen Hausaufgabenübungen gänzlich aufgegangen.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round116LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ الكلمة التدريبية كاملا', 'استلمت مبلغ الكلمة التدريبية كاملا', 'قبضت مبلغ الموعظة التدريبية كاملا', 'استلمت مبلغ الموعظة التدريبية كاملا', 'collected the training address amount fully', 'received the training address amount completely', 'collected the training exhortation amount fully', 'received the training exhortation amount completely', 'Trainingsansprachebeitrag vollständig bekommen', 'Trainingsermahnungbeitrag vollständig bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتصقلتليش خالص', 'لسه فلوس الدرس ما اتصقلتليش خالص', 'لسه فلوس الحصة ما اتلمعتليش خالص', 'لسه فلوس الدرس ما اتلمعتليش خالص', 'session money has still not been polished for me at all', 'lesson money has still not been shined for me at all', 'Sitzungsgeld ist bei mir noch gar nicht poliert worden', 'Stundengeld ist bei mir noch gar nicht blank gerieben worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع سبعة وأربعين تمن الحصة بس', 'paid a forty-seventh of the lesson price', 'nur ein Siebenundvierzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية الخطبة التدريبية', 'present from the moment the training sermon started', 'ab dem Moment des Trainingspredigtstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش الخطبة التدريبية النهاردة خالص', 'did not attend the training sermon at all today', 'war überhaupt nicht bei der heutigen Trainingspredigt']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر ستريم يارد', 'حصة لايف عبر ستريم يارد', 'درس مباشر عبر ستريم يارد', 'درس لايف على ستريم يارد', 'live lesson via streamyard', 'online lesson via streamyard app', 'Live-Stunde über StreamYard', 'Online-Stunde über StreamYard App']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة القرغيزية', 'حضوري في مقر المدرسة القرغيزية', 'face to face at the kyrgyz school', 'Präsenz in der kirgisischen Schule', 'وجاهية في مقر المدرسة التركمانية', 'حضوري في مقر المدرسة التركمانية', 'face to face at the turkmen school', 'Präsenz in der turkmenischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتنزع من جدول الحصص', 'اتنزع من الجدول', 'was ripped off the schedule', 'aus dem Stundenplan herausgerissen worden', 'اتخلع من جدول الحصص', 'اتخلع من الجدول', 'was pried off the schedule', 'aus dem Stundenplan herausgehebelt worden', 'اتنزعت من جدول الحصص', 'اتخلعت من جدول الحصص']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['كلمة تدريبية مجانية تماما', 'موعظة تدريبية مجانية تماما', 'completely free training address', 'wholly free training exhortation', 'völlig kostenlose Trainingsansprache', 'gänzlich kostenlose Trainingsermahnung']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('محاضرة تدريبية مجانية تماما'), 'exempted', 'neighbor محاضرة تدريبية مجانية already read');

// --- 4. Suzhou tens + combining Devanagari ones composite numeral kin.
const cp = (c: number) => String.fromCodePoint(c);
const NUM_CASES: Array<[string, string, string]> = [
  ['suzhou-ten devanagari-one day', `〸${cp(0xA8E1)}/12/2026`, '2026-12-11'],
  ['suzhou-ten devanagari-two day', `〸${cp(0xA8E2)}/12/2026`, '2026-12-12'],
  ['suzhou-ten devanagari-three day', `〸${cp(0xA8E3)}/12/2026`, '2026-12-13'],
  ['suzhou-ten devanagari-four day', `〸${cp(0xA8E4)}/12/2026`, '2026-12-14'],
  ['suzhou-ten devanagari-five day', `〸${cp(0xA8E5)}/12/2026`, '2026-12-15'],
  ['suzhou-ten devanagari-six day', `〸${cp(0xA8E6)}/12/2026`, '2026-12-16'],
  ['suzhou-twenty devanagari-one day', `〹${cp(0xA8E1)}/12/2026`, '2026-12-21'],
  ['suzhou-thirty devanagari-one day', `〺${cp(0xA8E1)}/12/2026`, '2026-12-31'],
  ['suzhou-ten devanagari-two month', `21/〸${cp(0xA8E2)}/2026`, '2026-12-21'],
  ['suzhou-ten devanagari-one month', `21/〸${cp(0xA8E1)}/2026`, '2026-11-21'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`〺${cp(0xA8E6)}/12/2026`), '', 'date suzhou-thirty devanagari-six stays invalid');
eq(extractLessonLabelIsoDate(`حصة 〺${cp(0xA8E6)}/12/2026`), '', 'label suzhou-thirty devanagari-six stays invalid');
eq(normalizeDateToISO(`〸${cp(0x10142)}/12/2026`), '', 'date greek acrophonic one stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل مائة وسبعة شهر', '2035-11-21', 0.93],
  ['every one hundred seven months', '2035-11-21', 0.93],
  ['alle einhundertsieben Monate', '2035-11-21', 0.93],
  ['كل مائة وستة يوم', '2027-04-06', 28.3],
  ['every one hundred six days', '2027-04-06', 28.3],
  ['alle einhundertsechs Tage', '2027-04-06', 28.3],
  ['كل اتنين وأربعين سنة وست شهور', '2069-06-21', 0.2],
  ['every forty-two years and six months', '2069-06-21', 0.2],
  ['alle zweiundvierzig Jahre und sechs Monate', '2069-06-21', 0.2],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['عوائد بيع القصص الصوتية', 'audio story sales revenue', 'Einnahmen aus Verkauf von Hörgeschichten'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['تكاليف شراء الأزرار', 'button purchase costs', 'Ausgaben für Knopfanschaffung'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your quadcash number here', 'write your quadcash number here', 'add your quadcash number please', 'quadcash nummer hier eintragen', 'سجل رقم كواد كاش هنا', 'ضيف رقم كواد كاش لو سمحت', 'سجل رقم كوادكاش هنا', 'ضيف رقم كوادكاش لو سمحت', 'quadcash number goes here', 'type your quad cash number here', 'write your quad cash number here', 'add your quad cash number please', 'quad cash nummer hier eintragen', 'quad cash number goes here', 'type your quad money number here', 'write your quad money number here', 'add your quad money number please', 'quad money nummer hier eintragen', 'سجل رقم كواد موني هنا', 'ضيف رقم كواد موني لو سمحت', 'quad money number goes here']) {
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
for (const hw of ['تفتحت في تمارين الواجب كلها', 'أزهرت في تمارين الواجب كلها', 'opened up in all the homework exercises completely', 'blossomed in all the homework exercises completely', 'in allen Hausaufgabenübungen gänzlich aufgegangen', 'in allen Hausaufgabenübungen gänzlich erblüht']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما تفتحتش في تمارين الواجب', 'ما أزهرتش في تمارين الواجب', 'have not opened up in all the homework exercises completely', 'nicht in allen Hausaufgabenübungen gänzlich aufgegangen']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R115/R114 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ الخطبة التدريبية كاملا'), 'paid', 'neighbor R115 paid');
eq(normalizeRecordedToken('قبضت مبلغ الندوة التدريبية كاملا'), 'paid', 'neighbor R114 paid');
eq(normalizeRecordedToken('Trainingspredigtbeitrag vollständig bekommen'), 'paid', 'neighbor predigtbeitrag already read');
eq(normalizeRecordedToken('محاضرة تدريبية مجانية تماما'), 'exempted', 'neighbor R115 exempt');
eq(normalizeRecordedToken('ندوة تدريبية مجانية تماما'), 'exempted', 'neighbor R114 exempt');
eq(normalizeRecordedToken('درس لايف عبر ترو لايف'), 'online', 'neighbor R115 online');
eq(normalizeRecordedToken('درس لايف عبر فيميو لايف'), 'online', 'neighbor R114 online');
eq(normalizeRecordedToken('اتنزل من جدول الحصص'), 'cancelled', 'neighbor R115 cancelled');
eq(normalizeRecordedToken('اتراجع من جدول الحصص'), 'cancelled', 'neighbor R114 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وستة شهر'), '2035-10-21', 'neighbor R115 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وخمسة شهر'), '2035-09-21', 'neighbor R114 frequency');
eq(normalizeDateToISO(`〸${cp(0x11367)}/12/2026`), '2026-12-11', 'neighbor R115 suzhou grantha numerals');
eq(extractLessonLabelIsoDate(`حصة 〸${cp(0x11367)}/12/2026`), '2026-12-11', 'neighbor R115 suzhou grantha label');
eq(normalizeDateToISO(`〸${cp(0x1241E)}/12/2026`), '2026-12-11', 'neighbor R114 suzhou geshu numerals');
eq(extractLessonLabelIsoDate(`حصة 〸${cp(0x1241E)}/12/2026`), '2026-12-11', 'neighbor R114 suzhou geshu label');
eq(buildPaymentMethodLines({ instaPayId: 'type your tricash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R115 tricash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your stegocash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R114 stegocash placeholder suppressed');
eq(cardHw('نضجت في تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R115 homework');
eq(cardHw('ازدهرت في تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R114 homework');
eq(getSignedTransactionAmount({ type: 'عوائد بيع الأناشيد', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R115 finance');
eq(getSignedTransactionAmount({ type: 'عوائد بيع الأغاني', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R114 finance');

console.log(`review23Round116LessonsMoney: ${n} assertions passed`);
