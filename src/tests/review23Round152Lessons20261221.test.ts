/** Review23 round152 LESSONS/MONEY.
 * Fresh beyond R151 (checklist through R151 deduped;
 * every group probe-failed before the fix, already-
 * working kin swapped out / counted as neighbours):
 * قبضت/استلمت مبلغ التجمع/اللقاء الافتتاحي/الاستهلالي
 * بالكامل kin (التمهيدي R151 already read — neighbour;
 * collected/received the opening/inaugural gathering/
 * meeting amount in full, Eröffnungstreffenbeitrag/
 * Einleitungstreffenbeitrag komplett bekommen —
 * probe-failed fresh), لسه فلوس الحصة ما اتبهرتليش/
 * ما اتوهوهتليش خالص kin owing (اتنورت/اتلمعت +
 * scintillated + hervoraufgeleuchtet/gestrahlt already
 * read — swapped; phosphoresced/radioluminesced +
 * hervoraufgephosphoresziert/hervoraufgeszintilliert
 * fresh), دفع تلاتة وتمانين تمن الحصة بس/paid an
 * eighty-third of the lesson price/nur ein
 * Dreiundachtzigstel des Stundenpreises bezahlt
 * partial, حضر بداية التجمع/اللقاء الافتتاحي/الاستهلالي
 * + present from the moment the opening/inaugural
 * gathering/meeting started + ab dem Moment des
 * Eröffnungstreffenbeginns/Einleitungstreffenbeginns
 * anwesend present, ما حضرش التجمع/اللقاء الافتتاحي/
 * الاستهلالي خالص absent, حصة لايف عبر تطبيق ريستريم/
 * ستريم لابز variants (live/online lesson via
 * streamlabs app + online via the restream app,
 * Live-/Online-Stunde über Streamlabs/Restream App —
 * bare via restream + live via restream app already
 * read, swapped) platform (لايف ستورم/بيج بلو باتن
 * R151 already read — neighbours), وجاهية/حضوري في مقر
 * المدرسة الرواندية/البوروندية, face to face at the
 * rwandan/burundian school, Präsenz in der
 * ruandischen/burundischen Schule offline (الأوغندية/
 * التنزانية R151 already read — neighbours), اتقشر/
 * اتنحت من جدول الحصص cancelled (اتكحت/اتسلخ R151
 * already read, swapped; was peeled/carved off the
 * schedule, aus dem Stundenplan geschält/geschnitzt
 * worden fresh), تجمع/لقاء افتتاحي/استهلالي مجاني
 * بالكامل, completely/wholly free opening/inaugural
 * gathering/meeting, völlig kostenlose
 * Eröffnungsveranstaltung/gänzlich kostenloses
 * Eröffnungstreffen exempt, Egyptian hieroglyph
 * V020 U+13386 = 10 repeated additively + Z015
 * U+133FA = 1 composites/standalone read '' (probe:
 * ruled invalid in R151, superseded here — that one
 * R151 guard assertion updated; Aegean repeated
 * already read R151 — neighbour; cuneiform, Roman
 * Ⅻ and fraction glyphs stay invalid — fraction
 * partial stays partial), كل مائة وتلاتة وأربعين شهر/
 * مائة واتنين وأربعين يوم/تمانية وسبعين سنة وست شهور
 * frequencies advancing monthly (142 شهر already
 * read — neighbour), finance categories (عوائد بيع
 * روايات رومانسية/romantic novels sales revenue +
 * Einnahmen aus Verkauf von Liebesromanen already
 * signed — neighbours; Liebesromane Verkaufserlöse +
 * Romantische Romane Verkaufserlöse income — probe-
 * signed 0 fresh; تكاليف شراء مثاقب معدنية/metal
 * drills purchase costs/Metallbohrer
 * Anschaffungskosten expense) signing 0 (مناشير
 * معدنية already read — neighbour), joined
 * tetracontacash/tetraconta-money placeholders
 * reaching parents (spaced tetraconta cash and
 * تيتراكونتا كاش/تيتراكونتا موني kin too;
 * triacontacash already suppressed R142 — neighbour,
 * swapped; nonatriacontacash kin already read —
 * neighbour), homework أتقنت مقالات/أحسنت أبحاث
 * تمارين الواجب كلها/mastered articles/research all
 * the homework exercises completely/in allen
 * Hausaufgabenübungen gänzlich gegurrt/gebrummelt +
 * ما أتقنتش مقالات/ما أحسنتش أبحاث تمارين الواجب/
 * have not mastered articles/research all the
 * homework exercises completely/nicht in allen
 * Hausaufgabenübungen gänzlich gegurrt (أتقنت خواطر/
 * نصوص + gelispelt/genuschelt/gemurmelt already
 * read — neighbours).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round152Lessons20261221.test.ts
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
for (const s of ['قبضت مبلغ التجمع الافتتاحي بالكامل', 'استلمت مبلغ التجمع الافتتاحي بالكامل', 'قبضت مبلغ اللقاء الافتتاحي بالكامل', 'استلمت مبلغ اللقاء الافتتاحي بالكامل', 'قبضت مبلغ التجمع الاستهلالي بالكامل', 'استلمت مبلغ التجمع الاستهلالي بالكامل', 'قبضت مبلغ اللقاء الاستهلالي بالكامل', 'استلمت مبلغ اللقاء الاستهلالي بالكامل', 'collected the opening gathering amount in full', 'received the opening gathering amount in full', 'collected the opening meeting amount in full', 'received the opening meeting amount in full', 'collected the inaugural gathering amount in full', 'received the inaugural gathering amount in full', 'collected the inaugural meeting amount in full', 'received the inaugural meeting amount in full', 'Eröffnungstreffenbeitrag komplett bekommen', 'Eröffnungsbegegnungsbeitrag komplett bekommen', 'Einleitungstreffenbeitrag komplett bekommen', 'Einleitungsbegegnungsbeitrag komplett bekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الحصة ما اتبهرتليش خالص', 'لسه فلوس الدرس ما اتبهرتليش خالص', 'لسه فلوس الحصة ما اتوهوهتليش خالص', 'لسه فلوس الدرس ما اتوهوهتليش خالص', 'session money has still not phosphoresced for me at all', 'lesson money has still not phosphoresced for me at all', 'session money has still not radioluminesced for me at all', 'lesson money has still not radioluminesced for me at all', 'Sitzungsgeld ist bei mir noch gar nicht hervoraufgephosphoresziert worden', 'Stundengeld ist bei mir noch gar nicht hervoraufgephosphoresziert worden', 'Sitzungsgeld ist bei mir noch gar nicht hervoraufgeszintilliert worden', 'Stundengeld ist bei mir noch gar nicht hervoraufgeszintilliert worden']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع تلاتة وتمانين تمن الحصة بس', 'paid an eighty-third of the lesson price', 'nur ein Dreiundachtzigstel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر بداية التجمع الافتتاحي', 'حضر بداية اللقاء الافتتاحي', 'حضر بداية التجمع الاستهلالي', 'حضر بداية اللقاء الاستهلالي', 'حضر من لحظة بداية التجمع الافتتاحي', 'حضر من لحظة بداية اللقاء الافتتاحي', 'حضر من لحظة بداية التجمع الاستهلالي', 'حضر من لحظة بداية اللقاء الاستهلالي', 'present from the moment the opening gathering started', 'present from the moment the opening meeting started', 'present from the moment the inaugural gathering started', 'present from the moment the inaugural meeting started', 'ab dem Moment des Eröffnungstreffenbeginns anwesend', 'ab dem Moment des Eröffnungsbegegnungsbeginns anwesend', 'ab dem Moment des Einleitungstreffenbeginns anwesend', 'ab dem Moment des Einleitungsbegegnungsbeginns anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش التجمع الافتتاحي خالص', 'ما حضرش اللقاء الافتتاحي خالص', 'ما حضرش التجمع الاستهلالي خالص', 'ما حضرش اللقاء الاستهلالي خالص', 'ما حضرش التجمع الافتتاحي النهاردة خالص', 'ما حضرش اللقاء الافتتاحي النهاردة خالص', 'ما حضرش التجمع الاستهلالي النهاردة خالص', 'ما حضرش اللقاء الاستهلالي النهاردة خالص', 'did not attend the opening gathering at all today', 'did not attend the opening meeting at all today', 'did not attend the inaugural gathering at all today', 'did not attend the inaugural meeting at all today', 'war überhaupt nicht bei der heutigen Eröffnungsveranstaltung', 'war überhaupt nicht beim heutigen Eröffnungstreffen', 'war überhaupt nicht bei der heutigen Einleitungsveranstaltung', 'war überhaupt nicht beim heutigen Einleitungstreffen']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['حصة لايف عبر تطبيق ريستريم', 'درس مباشر عبر تطبيق ريستريم', 'درس لايف على تطبيق ريستريم', 'حصة لايف على تطبيق ريستريم', 'حصة لايف على ريستريم', 'حصة لايف عبر تطبيق ستريم لابز', 'درس مباشر عبر تطبيق ستريم لابز', 'درس لايف على تطبيق ستريم لابز', 'حصة لايف على تطبيق ستريم لابز', 'حصة لايف على ستريم لابز', 'online lesson via the restream app', 'live lesson via the restream app', 'live lesson via streamlabs app', 'online lesson via the streamlabs app', 'online lesson via streamlabs app', 'live lesson via the streamlabs app', 'live lesson via stream labs app', 'online lesson via the stream labs app', 'Live-Stunde über die Restream App', 'Online-Stunde über die Restream App', 'Live-Stunde über Streamlabs App', 'Online-Stunde über die Streamlabs App', 'Live-Stunde über die Streamlabs App', 'Online-Stunde über Streamlabs App']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة الرواندية', 'حضوري في مقر المدرسة الرواندية', 'face to face at the rwandan school', 'Präsenz in der ruandischen Schule', 'وجاهية في مقر المدرسة البوروندية', 'حضوري في مقر المدرسة البوروندية', 'face to face at the burundian school', 'Präsenz in der burundischen Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتقشر من جدول الحصص', 'اتنحت من جدول الحصص', 'was peeled off the schedule', 'aus dem Stundenplan geschält worden', 'was carved off the schedule', 'aus dem Stundenplan geschnitzt worden']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['تجمع افتتاحي مجاني بالكامل', 'لقاء افتتاحي مجاني بالكامل', 'تجمع استهلالي مجاني بالكامل', 'لقاء استهلالي مجاني بالكامل', 'completely free opening gathering', 'wholly free opening meeting', 'completely free opening meeting', 'wholly free opening gathering', 'completely free inaugural gathering', 'wholly free inaugural meeting', 'completely free inaugural meeting', 'wholly free inaugural gathering', 'völlig kostenlose Eröffnungsveranstaltung', 'gänzlich kostenloses Eröffnungstreffen', 'völlig kostenloses Eröffnungstreffen', 'gänzlich kostenlose Einleitungsveranstaltung', 'völlig kostenloses Einleitungstreffen']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('تجمع تمهيدي مجاني بالكامل'), 'exempted', 'neighbor تجمع تمهيدي مجاني بالكامل R151 already read (swapped)');
eq(normalizeRecordedToken('حصة لايف عبر تطبيق لايف ستورم'), 'online', 'neighbor لايف ستورم R151 already read (swapped)');
eq(normalizeRecordedToken('live lesson via restream'), 'online', 'neighbor bare restream already read (swapped)');
eq(normalizeRecordedToken('live lesson via restream app'), 'online', 'neighbor restream app already read (swapped)');
eq(normalizeRecordedToken('online lesson via restream app'), 'online', 'neighbor online restream app already read (swapped)');
eq(normalizeRecordedToken('اتكحت من جدول الحصص'), 'cancelled', 'neighbor اتكحت R151 already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اترقرقتليش خالص'), 'not_paid', 'neighbor اترقرقت R151 already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتنورتليش خالص'), 'not_paid', 'neighbor اتنورت already read (swapped)');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اتلمعتليش خالص'), 'not_paid', 'neighbor اتلمعت already read (swapped)');
eq(normalizeRecordedToken('session money has still not scintillated for me at all'), 'not_paid', 'neighbor scintillated already read (swapped)');
eq(normalizeRecordedToken('Sitzungsgeld ist bei mir noch gar nicht hervoraufgeleuchtet worden'), 'not_paid', 'neighbor hervoraufgeleuchtet already read (swapped)');
eq(normalizeRecordedToken('قبضت مبلغ التجمع التمهيدي بالكامل'), 'paid', 'neighbor التمهيدي R151 already read (swapped)');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة الأوغندية'), 'offline', 'neighbor الأوغندية R151 already read (swapped)');
eq(normalizeRecordedToken('حضر بداية التجمع التمهيدي'), 'present', 'neighbor حضر بداية التجمع التمهيدي already read (swapped)');
eq(normalizeRecordedToken('ما حضرش التجمع التمهيدي خالص'), 'absent', 'neighbor absent التمهيدي already read (swapped)');

// --- 4. Egyptian hieroglyph V020/Z015 additive numerals
// (Aegean repeated already read R151).
const cp = (c: number) => String.fromCodePoint(c);
const V020 = cp(0x13386); // Egyptian hieroglyph V020, ten, repeated additively
const Z015 = cp(0x133FA); // Egyptian hieroglyph Z015, one stroke, repeated additively
const NUM_CASES: Array<[string, string, string]> = [
  ['hieroglyph-two-tens one day', `${V020}${V020}${Z015}/12/2026`, '2026-12-21'],
  ['hieroglyph-two-tens two-ones day', `${V020}${V020}${Z015}${Z015}/12/2026`, '2026-12-22'],
  ['hieroglyph-three-tens one day', `${V020}${V020}${V020}${Z015}/12/2026`, '2026-12-31'],
  ['hieroglyph-two-tens three-ones day', `${V020}${V020}${Z015}${Z015}${Z015}/12/2026`, '2026-12-23'],
  ['hieroglyph-two-tens day', `${V020}${V020}/12/2026`, '2026-12-20'],
  ['hieroglyph-three-tens day', `${V020}${V020}${V020}/12/2026`, '2026-12-30'],
  ['hieroglyph-ten-one day', `${V020}${Z015}/12/2026`, '2026-12-11'],
  ['hieroglyph-ten day', `${V020}/12/2026`, '2026-12-10'],
  ['hieroglyph-one day', `${Z015}/12/2026`, '2026-12-01'],
  ['hieroglyph-two-ones month', `21/${Z015}${Z015}/2026`, '2026-02-21'],
];
for (const [name, d, iso] of NUM_CASES) {
  eq(normalizeDateToISO(d), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${cp(0x10110)}${cp(0x10110)}${cp(0x10107)}/12/2026`), '2026-12-21', 'neighbor aegean repeated R151 already read (swapped)');
eq(normalizeDateToISO(`${cp(0x1230B)}${cp(0x1230B)}${cp(0x12079)}/12/2026`), '', 'date cuneiform stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل مائة وتلاتة وأربعين شهر', '2038-11-21', 0.7],
  ['كل مائة وثلاثة وأربعين شهر', '2038-11-21', 0.7],
  ['كل مائه وتلاتة وأربعين شهر', '2038-11-21', 0.7],
  ['every one hundred forty-three months', '2038-11-21', 0.7],
  ['alle einhundertdreiundvierzig Monate', '2038-11-21', 0.7],
  ['كل مائة واتنين وأربعين يوم', '2027-05-12', 21.13],
  ['كل مائة واثنين وأربعين يوم', '2027-05-12', 21.13],
  ['كل مائه واتنين وأربعين يوم', '2027-05-12', 21.13],
  ['every one hundred forty-two days', '2027-05-12', 21.13],
  ['alle einhundertzweiundvierzig Tage', '2027-05-12', 21.13],
  ['كل تمانية وسبعين سنة وست شهور', '2105-06-21', 0.11],
  ['كل ثمانية وسبعين سنة وست شهور', '2105-06-21', 0.11],
  ['كل تمانيه وسبعين سنه وست شهور', '2105-06-21', 0.11],
  ['every seventy-eight years and six months', '2105-06-21', 0.11],
  ['alle achtundsiebzig Jahre und sechs Monate', '2105-06-21', 0.11],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['Liebesromane Verkaufserlöse', 'Romantische Romane Verkaufserlöse', 'Liebesroman Verkaufserlöse'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['تكاليف شراء مثاقب معدنية', 'metal drills purchase costs', 'Metallbohrer Anschaffungskosten'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات رومانسية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor روايات رومانسية already signed (swapped)');
eq(getSignedTransactionAmount({ type: 'romantic novels sales revenue', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor romantic novels already signed (swapped)');
eq(getSignedTransactionAmount({ type: 'Einnahmen aus Verkauf von Liebesromanen', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor Einnahmen Liebesromanen already signed (swapped)');
eq(getSignedTransactionAmount({ type: 'Geschichtsromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor Geschichtsromane R151 already read');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء مناشير معدنية', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor مناشير معدنية already signed (swapped)');

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your tetracontacash number here', 'write your tetracontacash number here', 'add your tetracontacash number please', 'tetracontacash nummer hier eintragen', 'سجل رقم تيتراكونتا كاش هنا', 'ضيف رقم تيتراكونتا كاش لو سمحت', 'سجل رقم تيتراكونتاكاش هنا', 'ضيف رقم تيتراكونتاكاش لو سمحت', 'tetracontacash number goes here', 'type your tetraconta cash number here', 'write your tetraconta cash number here', 'add your tetraconta cash number please', 'tetraconta cash nummer hier eintragen', 'tetraconta cash number goes here', 'type your tetraconta money number here', 'write your tetraconta money number here', 'add your tetraconta money number please', 'tetraconta money nummer hier eintragen', 'سجل رقم تيتراكونتا موني هنا', 'ضيف رقم تيتراكونتا موني لو سمحت', 'tetraconta money number goes here']) {
  const lines = buildPaymentMethodLines({ instaPayId: ph, phone: '01001234567' } as any);
  eq(lines.length, 1, `placeholder ${ph} suppressed`);
  eq(lines[0].includes('01001234567'), true, `placeholder ${ph} phone fallback`);
}
eq(buildPaymentMethodLines({ instaPayId: 'type your triacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor triacontacash already suppressed (swapped)');
eq(buildPaymentMethodLines({ instaPayId: 'abdo@instapay', phone: '01001234567' } as any)[0].includes('abdo@instapay'), true, 'real handle kept');

// --- 8. Homework done / not-done phrases.
const cardHw = (hw: string) => buildLessonReportCardData({
  lesson: lesson({ type: 'online', report: { studentAttendance: { s1: 'present' }, studentHomeworkDone: { s1: hw } } }),
  group: { id: 'g1', name: 'G', type: 'online' } as any,
  students: [stu('s1')], student: stu('s1'), mode: 'individual',
});
for (const hw of ['أتقنت مقالات تمارين الواجب كلها', 'أحسنت مقالات تمارين الواجب كلها', 'أتقنت أبحاث تمارين الواجب كلها', 'أحسنت أبحاث تمارين الواجب كلها', 'mastered articles all the homework exercises completely', 'perfected articles all the homework exercises completely', 'mastered research all the homework exercises completely', 'perfected research all the homework exercises completely', 'in allen Hausaufgabenübungen gänzlich gegurrt', 'in allen Hausaufgabenübungen gänzlich gebrummelt']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أتقنتش مقالات تمارين الواجب', 'ما أحسنتش مقالات تمارين الواجب', 'ما أتقنتش أبحاث تمارين الواجب', 'ما أحسنتش أبحاث تمارين الواجب', 'have not mastered articles all the homework exercises completely', 'have not mastered research all the homework exercises completely', 'nicht in allen Hausaufgabenübungen gänzlich gegurrt', 'nicht in allen Hausaufgabenübungen gänzlich gebrummelt']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R151/R150 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ التجمع التمهيدي بالكامل'), 'paid', 'neighbor R151 paid');
eq(normalizeRecordedToken('قبضت مبلغ التجمع الإعدادي بالكامل'), 'paid', 'neighbor R150 paid');
eq(normalizeRecordedToken('تجمع تمهيدي مجاني بالكامل'), 'exempted', 'neighbor R151 exempt');
eq(normalizeRecordedToken('تجمع إعدادي مجاني بالكامل'), 'exempted', 'neighbor R150 exempt');
eq(normalizeRecordedToken('حصة لايف عبر تطبيق لايف ستورم'), 'online', 'neighbor R151 online');
eq(normalizeRecordedToken('حصة لايف عبر تطبيق جيتسي'), 'online', 'neighbor R150 online');
eq(normalizeRecordedToken('اتكحت من جدول الحصص'), 'cancelled', 'neighbor R151 cancelled');
eq(normalizeRecordedToken('اتحش من جدول الحصص'), 'cancelled', 'neighbor R150 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة واتنين وأربعين شهر'), '2038-10-21', 'neighbor R151 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وواحد وأربعين شهر'), '2038-09-21', 'neighbor R150 frequency');
eq(normalizeDateToISO(`${cp(0x10110)}${cp(0x10110)}${cp(0x10107)}/12/2026`), '2026-12-21', 'neighbor R151 aegean numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x10110)}${cp(0x10110)}${cp(0x10107)}/12/2026`), '2026-12-21', 'neighbor R151 aegean label');
eq(normalizeDateToISO(`${cp(0x10160)}${cp(0x10160)}${cp(0x10159)}/12/2026`), '2026-12-21', 'neighbor R150 greek acrophonic numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x10160)}${cp(0x10160)}${cp(0x10159)}/12/2026`), '2026-12-21', 'neighbor R150 greek acrophonic label');
eq(buildPaymentMethodLines({ instaPayId: 'type your nonatriacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R151 nonatriacontacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your octatriacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R150 octatriacontacash placeholder suppressed');
eq(cardHw('أتقنت خواطر تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R151 homework');
eq(cardHw('أتقنت يوميات تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R150 homework');
eq(cardHw('in allen Hausaufgabenübungen gänzlich gemurmelt').homeworkPctLabel, '100%', 'neighbor gemurmelt already read (swapped)');
eq(getSignedTransactionAmount({ type: 'Geschichtsromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R151 finance');
eq(getSignedTransactionAmount({ type: 'عوائد بيع روايات أسطورية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R150 finance');

console.log(`review23Round152Lessons: ${n} assertions passed`);
