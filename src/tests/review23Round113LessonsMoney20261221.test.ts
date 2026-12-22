/** Review23 round113 LESSONS/MONEY.
 * Fresh beyond R112: قبضت مبلغ الحلقة/المجلس التدريبي
 * كاملا kin variants re-billed (قبضت/استلمت مبلغ التجمع
 * التدريبي/اللقاء التدريبي كاملا, collected/received
 * the training gathering/meeting amount fully/completely,
 * Trainingsversammlungs-/Trainingstreffenbeitrag
 * vollständig bekommen fresh; collected the training
 * circle amount already read — neighbour), لسه فلوس
 * الحصة ما اتراجعتليش/ما اتدققتليش خالص kin owing (لسه
 * فلوس الحصة/الدرس ما اتفحصتليش/ما اتفتشتليش خالص,
 * session+lesson money has still not been examined/
 * inspected for me at all, Sitzungs-+Stundengeld ist bei
 * mir noch gar nicht untersucht/inspiziert worden fresh),
 * دفع أربعة وأربعين تمن الحصة بس/paid a forty-fourth of
 * the lesson price/nur ein Vierundvierzigstel des
 * Stundenpreises bezahlt partial, حضر من لحظة بداية
 * القمة التدريبية/present from the moment the training
 * summit started/ab dem Moment des
 * Trainingsgipfelstarts anwesend present, ما حضرش القمة
 * التدريبية النهاردة خالص/did not attend the training
 * summit at all today/war überhaupt nicht beim heutigen
 * Trainingsgipfel absent, درس لايف عبر روبوسو variants
 * (حصة لايف عبر/درس مباشر عبر/درس لايف على روبوسو,
 * live/online lesson via roposo/roposo app, Live-/
 * Online-Stunde über Roposo/Roposo App) platform
 * (تشينجاري/Chingari already read — neighbour), وجاهية/
 * حضوري في مقر المدرسة الجورجية/الأرمينية, face to face
 * at the georgian/armenian school, Präsenz in der
 * georgischen/armenischen Schule offline, اتقدم/اتسبق من
 * جدول الحصص cancelled (اتقدم/اتقدمت/اتسبق/اتسبقت من
 * الجدول/was advanced/moved earlier off the schedule/
 * aus dem Stundenplan vorgezogen/vorverlegt worden
 * fresh; اتأجل/اتأخر من جدول الحصص already read —
 * neighbour), حلقة/مجلس تدريبي مجاني تماما/completely/
 * wholly free training circle/council, völlig/gänzlich
 * kostenloser Trainingskreis/-rat exempt (قمة/منتدى
 * تدريبي مجاني تماما already read — swapped), uncovered
 * numeral kin: Suzhou tens + Nabataean/Hatran/Pahlavi/
 * OldPermic/Mahajani/Siddham/Marchen ones composites
 * (date+label read ''), 〺+nabataean-nine out-of-range,
 * 百 hundred, Roman Ⅻ and fraction glyphs stay invalid —
 * Roman/acrophonic non-positional ruled, fraction
 * partial stays partial), كل مائة وأربعة شهر/مائة وتلاتة
 * يوم/تسعة وتلاتين سنة وست شهور frequencies advancing
 * monthly (كل مائة وتلاتة شهر already read — neighbour),
 * finance categories (عوائد بيع البودكاست/podcast sales
 * revenue/Einnahmen aus Verkauf von Podcasts income,
 * تكاليف شراء الصواميل/nut purchase costs/Ausgaben für
 * Mutternanschaffung expense) signing 0, joined
 * brontocash/bronto-money placeholders reaching parents
 * (spaced bronto cash and برونتو كاش/برونتو موني kin
 * too; quettacash kin already read — neighbour),
 * homework توهجت في/أشرقت في تمارين الواجب كلها/glowed/
 * radiated in all the homework exercises completely/in
 * allen Hausaufgabenübungen gänzlich geleuchtet/
 * geflammt + ما توهجتش في/ما أشرقتش في تمارين الواجب/
 * have not glowed in all the homework exercises
 * completely/nicht in allen Hausaufgabenübungen gänzlich
 * geleuchtet (geglüht/gestrahlt already read — swapped).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round113LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ التجمع التدريبي كاملا', 'استلمت مبلغ التجمع التدريبي كاملا', 'قبضت مبلغ اللقاء التدريبي كاملا', 'استلمت مبلغ اللقاء التدريبي كاملا', 'collected the training gathering amount fully', 'received the training gathering amount completely', 'collected the training meeting amount fully', 'received the training meeting amount completely', 'Trainingsversammlungsbeitrag vollständig bekommen', 'Trainingstreffenbeitrag vollständig bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتفحصتليش خالص', 'لسه فلوس الدرس ما اتفحصتليش خالص', 'لسه فلوس الحصة ما اتفتشتليش خالص', 'لسه فلوس الدرس ما اتفتشتليش خالص', 'session money has still not been examined for me at all', 'lesson money has still not been inspected for me at all', 'Sitzungsgeld ist bei mir noch gar nicht untersucht worden', 'Stundengeld ist bei mir noch gar nicht inspiziert worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع أربعة وأربعين تمن الحصة بس', 'paid a forty-fourth of the lesson price', 'nur ein Vierundvierzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من لحظة بداية القمة التدريبية', 'present from the moment the training summit started', 'ab dem Moment des Trainingsgipfelstarts anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش القمة التدريبية النهاردة خالص', 'did not attend the training summit at all today', 'war überhaupt nicht beim heutigen Trainingsgipfel']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر روبوسو', 'حصة لايف عبر روبوسو', 'درس مباشر عبر روبوسو', 'درس لايف على روبوسو', 'live lesson via roposo', 'online lesson via roposo app', 'Live-Stunde über Roposo', 'Online-Stunde über Roposo App']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة الجورجية', 'حضوري في مقر المدرسة الجورجية', 'face to face at the georgian school', 'Präsenz in der georgischen Schule', 'وجاهية في مقر المدرسة الأرمينية', 'حضوري في مقر المدرسة الأرمينية', 'face to face at the armenian school', 'Präsenz in der armenischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتقدم من جدول الحصص', 'اتقدم من الجدول', 'was advanced off the schedule', 'aus dem Stundenplan vorgezogen worden', 'اتسبق من جدول الحصص', 'اتسبق من الجدول', 'was moved earlier off the schedule', 'aus dem Stundenplan vorverlegt worden', 'اتقدمت من جدول الحصص', 'اتسبقت من جدول الحصص']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['حلقة تدريبية مجانية تماما', 'مجلس تدريبي مجاني تماما', 'completely free training circle', 'wholly free training council', 'völlig kostenloser Trainingskreis', 'gänzlich kostenloser Trainingsrat']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('قمة تدريبية مجانية تماما'), 'exempted', 'neighbor قمة تدريبية مجانية already read');

// --- 4. Suzhou tens + Nabataean/Hatran/Pahlavi/OldPermic/Mahajani/Siddham/Marchen ones composite numeral kin.
const cp = (c: number) => String.fromCodePoint(c);
const NUM_CASES: Array<[string, string, string]> = [
  ['suzhou-ten nabataean-one day', `〸${cp(0x10881)}/12/2026`, '2026-12-11'],
  ['suzhou-ten hatran-one day', `〸${cp(0x108E1)}/12/2026`, '2026-12-11'],
  ['suzhou-ten pahlavi-one day', `〸${cp(0x10B61)}/12/2026`, '2026-12-11'],
  ['suzhou-ten oldpermic-one day', `〸${cp(0x10351)}/12/2026`, '2026-12-11'],
  ['suzhou-ten mahajani-one day', `〸${cp(0x11151)}/12/2026`, '2026-12-11'],
  ['suzhou-ten siddham-one day', `〸${cp(0x11591)}/12/2026`, '2026-12-11'],
  ['suzhou-ten marchen-one day', `〸${cp(0x11C71)}/12/2026`, '2026-12-11'],
  ['suzhou-ten marchen-two day', `〸${cp(0x11C72)}/12/2026`, '2026-12-12'],
  ['suzhou-twenty nabataean-one day', `〹${cp(0x10881)}/12/2026`, '2026-12-21'],
  ['suzhou-thirty hatran-one day', `〺${cp(0x108E1)}/12/2026`, '2026-12-31'],
  ['suzhou-ten pahlavi-two month', `21/〸${cp(0x10B62)}/2026`, '2026-12-21'],
  ['suzhou-ten oldpermic-one month', `21/〸${cp(0x10351)}/2026`, '2026-11-21'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`〺${cp(0x10889)}/12/2026`), '', 'date suzhou-thirty nabataean-nine stays invalid');
eq(extractLessonLabelIsoDate(`حصة 〺${cp(0x10889)}/12/2026`), '', 'label suzhou-thirty nabataean-nine stays invalid');
eq(normalizeDateToISO('百/2/2026'), '', 'date cjk hundred stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل مائة وأربعة شهر', '2035-08-21', 0.96],
  ['every one hundred four months', '2035-08-21', 0.96],
  ['alle einhundertvier Monate', '2035-08-21', 0.96],
  ['كل مائة وتلاتة يوم', '2027-04-03', 29.13],
  ['every one hundred three days', '2027-04-03', 29.13],
  ['alle einhundertdrei Tage', '2027-04-03', 29.13],
  ['كل تسعة وتلاتين سنة وست شهور', '2066-06-21', 0.21],
  ['every thirty-nine years and six months', '2066-06-21', 0.21],
  ['alle neununddreißig Jahre und sechs Monate', '2066-06-21', 0.21],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['عوائد بيع البودكاست', 'podcast sales revenue', 'Einnahmen aus Verkauf von Podcasts'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['تكاليف شراء الصواميل', 'nut purchase costs', 'Ausgaben für Mutternanschaffung'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your brontocash number here', 'write your brontocash number here', 'add your brontocash number please', 'brontocash nummer hier eintragen', 'سجل رقم برونتو كاش هنا', 'ضيف رقم برونتو كاش لو سمحت', 'سجل رقم برونتوكاش هنا', 'ضيف رقم برونتوكاش لو سمحت', 'brontocash number goes here', 'type your bronto cash number here', 'write your bronto cash number here', 'add your bronto cash number please', 'bronto cash nummer hier eintragen', 'bronto cash number goes here', 'type your bronto money number here', 'write your bronto money number here', 'add your bronto money number please', 'bronto money nummer hier eintragen', 'سجل رقم برونتو موني هنا', 'ضيف رقم برونتو موني لو سمحت', 'bronto money number goes here']) {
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
for (const hw of ['توهجت في تمارين الواجب كلها', 'أشرقت في تمارين الواجب كلها', 'glowed in all the homework exercises completely', 'radiated in all the homework exercises completely', 'in allen Hausaufgabenübungen gänzlich geleuchtet', 'in allen Hausaufgabenübungen gänzlich geflammt']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما توهجتش في تمارين الواجب', 'ما أشرقتش في تمارين الواجب', 'have not glowed in all the homework exercises completely', 'nicht in allen Hausaufgabenübungen gänzlich geleuchtet']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R112/R111 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ الحلقة التدريبية كاملا'), 'paid', 'neighbor R112 paid');
eq(normalizeRecordedToken('قبضت مبلغ القمة التدريبية كاملا'), 'paid', 'neighbor R111 paid');
eq(normalizeRecordedToken('collected the training circle amount fully'), 'paid', 'neighbor training circle amount already read');
eq(normalizeRecordedToken('منتدى تدريبي مجاني تماما'), 'exempted', 'neighbor R112 exempt');
eq(normalizeRecordedToken('ملتقى تدريبي مجاني تماما'), 'exempted', 'neighbor R111 exempt');
eq(normalizeRecordedToken('درس لايف عبر تشينجاري'), 'online', 'neighbor R112 online');
eq(normalizeRecordedToken('درس لايف عبر شيرشات'), 'online', 'neighbor R111 online');
eq(normalizeRecordedToken('اتأجل من جدول الحصص'), 'cancelled', 'neighbor R112 cancelled');
eq(normalizeRecordedToken('اتعوض من جدول الحصص'), 'cancelled', 'neighbor R111 cancelled');
eq(normalizeRecordedToken('اتشال من جدول الحصص'), 'cancelled', 'neighbor اتشال already read');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وتلاتة شهر'), '2035-07-21', 'neighbor R112 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة واتنين شهر'), '2035-06-21', 'neighbor R111 frequency');
eq(normalizeDateToISO(`〸${cp(0x10501)}/12/2026`), '2026-12-11', 'neighbor R112 suzhou elbasan numerals');
eq(extractLessonLabelIsoDate(`حصة 〸${cp(0x10501)}/12/2026`), '2026-12-11', 'neighbor R112 suzhou elbasan label');
eq(normalizeDateToISO(`〸${cp(0xA981)}/12/2026`), '2026-12-11', 'neighbor R111 suzhou javanese numerals');
eq(extractLessonLabelIsoDate(`حصة 〸${cp(0xA981)}/12/2026`), '2026-12-11', 'neighbor R111 suzhou javanese label');
eq(buildPaymentMethodLines({ instaPayId: 'type your quettacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R112 quettacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your ronnacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R111 ronnacash placeholder suppressed');
eq(cardHw('لمعت في تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R112 homework');
eq(cardHw('تألقت في تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R111 homework');
eq(cardHw('in allen Hausaufgabenübungen gänzlich geglüht').homeworkPctLabel, '100%', 'neighbor geglüht already read');
eq(cardHw('in allen Hausaufgabenübungen gänzlich gestrahlt').homeworkPctLabel, '100%', 'neighbor gestrahlt already read');
eq(getSignedTransactionAmount({ type: 'عوائد بيع الكتب الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R112 finance');
eq(getSignedTransactionAmount({ type: 'عوائد بيع المسرحيات الصوتية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R111 finance');

console.log(`review23Round113LessonsMoney: ${n} assertions passed`);
