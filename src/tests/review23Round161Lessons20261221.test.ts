/** Review23 round161 LESSONS/MONEY.
 * Fresh beyond R160 (checklist through R160 deduped;
 * every group probe-failed before the fix, already-
 * working kin swapped out / counted as neighbours):
 * قبضت/استلمت مبلغ التجمع/اللقاء العلمي/الأدبي
 * بالكامل kin (الثقافي + الاجتماعي R160 already read —
 * neighbours; collected/received the scientific/
 * literary gathering/meeting amount in full,
 * Wissenschaftstreffenbeitrag/Literaturtreffenbeitrag
 * komplett bekommen — probe-failed fresh), لسه فلوس
 * الحصة ما اترعشليش/ما اتنفضليش خالص kin owing
 * (اترفرفت/اتخبطت + fluttered/wiggled already read —
 * swapped; shivered/jiggled + hervoraufgezappelt/
 * hervoraufgeklappert fresh; quivered/swayed/wobbled/
 * rocked + hervoraufgebebt/geschauert/geschwankt/
 * gewackelt probe held — neighbours), دفع اتنين
 * وتسعين تمن الحصة بس/paid a ninety-second of the
 * lesson price/nur ein Zweiundneunzigstel des
 * Stundenpreises bezahlt partial, حضر بداية التجمع/
 * اللقاء العلمي/الأدبي + present from the moment the
 * scientific/literary gathering/meeting started + ab
 * dem Moment des Wissenschaftstreffenbeginns/
 * Literaturtreffenbeginns anwesend present (حضر بداية
 * الثقافي already read — neighbour), ما حضرش التجمع/
 * اللقاء العلمي/الأدبي خالص absent, حصة لايف على
 * زوهو ميتينج/جو تو ميتينج variants (live/online
 * lesson via the zoho meeting/goto meeting app,
 * Online-Stunde über Zoho Meeting/GoTo Meeting App —
 * probe-failed fresh; some GoTo forms + livestorm/
 * whereby/bluejeans/ringcentral/chime probe held —
 * neighbours swapped; تروكونف/كليك ميتينج R160
 * already read), وجاهية/حضوري في مقر المدرسة
 * الجيبوتية/المدغشقرية, face to face at the
 * djiboutian/madagascan/malagasy school, Präsenz in
 * der dschibutischen/madagassischen Schule offline
 * (الإريترية/الصومالية R160 already read —
 * neighbours), اتجلخ/اتصقل من جدول الحصص cancelled
 * (اتبرد/اتخرط + filed/lathed R160 already read,
 * swapped; اتحك/اتكشط/scraped/peeled/abgeschliffen
 * probe held — neighbours; was ground/burnished off
 * the schedule, aus dem Stundenplan abpoliert/
 * abgeraspelt worden fresh), تجمع/لقاء علمي/أدبي
 * مجاني بالكامل, completely/wholly free scientific/
 * literary gathering/meeting, völlig kostenlose
 * Wissenschaftsveranstaltung/gänzlich kostenloses
 * Literaturtreffen exempt (تجمع ثقافي مجاني already
 * read — neighbour), Egyptian hieroglyph Z008
 * U+133EB = 8 strokes repeated additively + V020
 * U+13386 = 10 (composites/standalone/month
 * eight-strokes read ''; Z007/V020 R160 and Z006
 * R159 already read — neighbours; cuneiform, Roman
 * Ⅻ and fraction glyphs stay invalid — fraction
 * partial stays partial), كل مائة واتنين وخمسين
 * شهر/مائة وواحد وخمسين يوم/سبعة وتمانين سنة وست
 * شهور frequencies advancing monthly (151 شهر
 * already read — neighbour), finance categories
 * (Science-Fiction-Romane/Sci-Fi-Romane/Thriller/
 * Thrillerromane/Spannungsromane Verkaufserlöse
 * income — probe-signed 0 fresh; Kinderromane/
 * Horrorromane Verkaufserlöse already signed —
 * neighbours swapped; تكاليف شراء سلاسل/أقفال معدنية/
 * metal chains/locks purchase costs/Metallketten/
 * Metallschlösser Anschaffungskosten expense)
 * signing 0 (ملاقط/فؤوس معدنية already read —
 * neighbours swapped), joined
 * octahenpentacontacash/octahenpentaconta-money
 * placeholders reaching parents (spaced
 * octahenpentaconta cash and أوكتاهينبينتاكونتا
 * كاش/أوكتاهينبينتاكونتا موني kin too;
 * heptahenpentacontacash already suppressed R160 —
 * neighbour, swapped), homework أتقنت رسومات/أحسنت
 * لوحات تمارين الواجب كلها/mastered drawings/
 * paintings already read — neighbours, swapped fresh
 * أتقنت قصص/أحسنت روايات تمارين الواجب كلها/
 * mastered stories/novels all the homework exercises
 * completely/in allen Hausaufgabenübungen gänzlich
 * erzählt/vorgelesen + ما أتقنتش قصص/ما أحسنتش
 * روايات تمارين الواجب/have not mastered stories/
 * novels all the homework exercises completely/nicht
 * in allen Hausaufgabenübungen gänzlich erzählt
 * (أتقنت أغاني + gemalt/gezeichnet already read —
 * neighbours; حكايات/أساطير probe held).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round161Lessons20261221.test.ts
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

const PAID = ["قبضت مبلغ التجمع العلمي بالكامل", "استلمت مبلغ التجمع العلمي بالكامل", "قبضت مبلغ اللقاء العلمي بالكامل", "استلمت مبلغ اللقاء العلمي بالكامل", "قبضت مبلغ التجمع الأدبي بالكامل", "استلمت مبلغ التجمع الأدبي بالكامل", "قبضت مبلغ اللقاء الأدبي بالكامل", "استلمت مبلغ اللقاء الأدبي بالكامل", "collected the scientific gathering amount in full", "received the scientific gathering amount in full", "collected the scientific meeting amount in full", "received the scientific meeting amount in full", "collected the literary gathering amount in full", "received the literary gathering amount in full", "collected the literary meeting amount in full", "received the literary meeting amount in full", "Wissenschaftstreffenbeitrag komplett bekommen", "Wissenschaftsbegegnungsbeitrag komplett bekommen", "Literaturtreffenbeitrag komplett bekommen", "Literaturbegegnungsbeitrag komplett bekommen"];
const OWING = ["لسه فلوس الحصة ما اترعشليش خالص", "لسه فلوس الدرس ما اترعشليش خالص", "لسه فلوس الحصة ما اتنفضليش خالص", "لسه فلوس الدرس ما اتنفضليش خالص", "session money has still not shivered for me at all", "lesson money has still not shivered for me at all", "session money has still not jiggled for me at all", "lesson money has still not jiggled for me at all", "Sitzungsgeld ist bei mir noch gar nicht hervoraufgezappelt worden", "Stundengeld ist bei mir noch gar nicht hervoraufgezappelt worden", "Sitzungsgeld ist bei mir noch gar nicht hervoraufgeklappert worden", "Stundengeld ist bei mir noch gar nicht hervoraufgeklappert worden"];
const PARTIAL = ["دفع اتنين وتسعين تمن الحصة بس", "paid a ninety-second of the lesson price", "nur ein Zweiundneunzigstel des Stundenpreises bezahlt"];
const PRESENT = ["حضر بداية التجمع العلمي", "حضر بداية اللقاء العلمي", "حضر بداية التجمع الأدبي", "حضر بداية اللقاء الأدبي", "حضر من لحظة بداية التجمع العلمي", "حضر من لحظة بداية اللقاء العلمي", "حضر من لحظة بداية التجمع الأدبي", "حضر من لحظة بداية اللقاء الأدبي", "present from the moment the scientific gathering started", "present from the moment the scientific meeting started", "present from the moment the literary gathering started", "present from the moment the literary meeting started", "ab dem Moment des Wissenschaftstreffenbeginns anwesend", "ab dem Moment des Wissenschaftsbegegnungsbeginns anwesend", "ab dem Moment des Literaturtreffenbeginns anwesend", "ab dem Moment des Literaturbegegnungsbeginns anwesend"];
const ABSENT = ["ما حضرش التجمع العلمي خالص", "ما حضرش اللقاء العلمي خالص", "ما حضرش التجمع الأدبي خالص", "ما حضرش اللقاء الأدبي خالص", "ما حضرش التجمع العلمي النهاردة خالص", "ما حضرش اللقاء العلمي النهاردة خالص", "ما حضرش التجمع الأدبي النهاردة خالص", "ما حضرش اللقاء الأدبي النهاردة خالص", "did not attend the scientific gathering at all today", "did not attend the scientific meeting at all today", "did not attend the literary gathering at all today", "did not attend the literary meeting at all today", "war überhaupt nicht bei der heutigen Wissenschaftsveranstaltung", "war überhaupt nicht beim heutigen Wissenschaftstreffen", "war überhaupt nicht bei der heutigen Literaturveranstaltung", "war überhaupt nicht beim heutigen Literaturtreffen"];
const ONLINE = ["حصة لايف على زوهو ميتينج", "حصة لايف على جو تو ميتينج", "حصة مباشرة عبر تطبيق زوهو ميتينج", "حصة لايف عبر تطبيق جو تو ميتينج", "حصة مباشرة على زوهوميتينج", "درس مباشر على جوتوميتينج", "درس مباشر على جو تو ميتينج", "درس مباشر على زوهو ميتينج", "درس لايف عبر تطبيق زوهوميتينج", "حصة لايف عبر تطبيق جوتوميتينج", "live lesson via the zoho meeting app", "online lesson via goto meeting app", "live lesson via zoho meeting", "online lesson via goto meeting", "live lesson via goto meeting", "online lesson via the zoho meeting app", "Online-Stunde über Zoho Meeting App", "Live-Stunde über die GoTo Meeting App", "Live-Stunde über Zoho Meeting App", "Online-Stunde über die GoTo Meeting App"];
const OFFLINE = ["وجاهية في مقر المدرسة الجيبوتية", "حضوري في مقر المدرسة الجيبوتية", "وجاهية في مقر المدرسة المدغشقرية", "حضوري في مقر المدرسة المدغشقرية", "face to face at the djiboutian school", "Präsenz in der dschibutischen Schule", "face to face at the madagascan school", "face to face at the malagasy school", "Präsenz in der madagassischen Schule"];
const CANCELLED = ["اتجلخ من جدول الحصص", "اتصقل من جدول الحصص", "was ground off the schedule", "aus dem Stundenplan abpoliert worden", "was burnished off the schedule", "aus dem Stundenplan abgeraspelt worden"];
const EXEMPT = ["تجمع علمي مجاني بالكامل", "لقاء علمي مجاني بالكامل", "تجمع أدبي مجاني بالكامل", "لقاء أدبي مجاني بالكامل", "completely free scientific gathering", "wholly free scientific gathering", "completely free scientific meeting", "wholly free scientific meeting", "completely free literary gathering", "wholly free literary gathering", "completely free literary meeting", "wholly free literary meeting", "völlig kostenlose Wissenschaftsveranstaltung", "gänzlich kostenloses Wissenschaftstreffen", "völlig kostenloses Wissenschaftstreffen", "gänzlich kostenlose Literaturveranstaltung", "gänzlich kostenloses Literaturtreffen", "völlig kostenlose Literaturveranstaltung"];
const INCOME = ["Science-Fiction-Romane Verkaufserlöse", "Science-Fiction-Roman Verkaufserlöse", "Sci-Fi-Romane Verkaufserlöse", "Thriller Verkaufserlöse", "Thrillerromane Verkaufserlöse", "Spannungsromane Verkaufserlöse"];
const EXPENSE = ["تكاليف شراء سلاسل معدنية", "metal chains purchase costs", "Metallketten Anschaffungskosten", "تكاليف شراء أقفال معدنية", "metal locks purchase costs", "Metallschlösser Anschaffungskosten"];
const PLACEHOLDERS = ["type your octahenpentacontacash number here", "write your octahenpentacontacash number here", "add your octahenpentacontacash number please", "octahenpentacontacash nummer hier eintragen", "octahenpentacontacash number goes here", "type your octahenpentaconta cash number here", "write your octahenpentaconta cash number here", "add your octahenpentaconta cash number please", "octahenpentaconta cash nummer hier eintragen", "octahenpentaconta cash number goes here", "type your octahenpentaconta money number here", "write your octahenpentaconta money number here", "add your octahenpentaconta money number please", "octahenpentaconta money nummer hier eintragen", "octahenpentaconta money number goes here", "سجل رقم أوكتاهينبينتاكونتا كاش هنا", "ضيف رقم أوكتاهينبينتاكونتا كاش لو سمحت", "سجل رقم أوكتاهينبينتاكونتاكاش هنا", "ضيف رقم أوكتاهينبينتاكونتاكاش لو سمحت", "سجل رقم أوكتاهينبينتاكونتا موني هنا", "ضيف رقم أوكتاهينبينتاكونتا موني لو سمحت"];
const HWYES = ["أتقنت قصص تمارين الواجب كلها", "أحسنت قصص تمارين الواجب كلها", "أتقنت روايات تمارين الواجب كلها", "أحسنت روايات تمارين الواجب كلها", "mastered stories all the homework exercises completely", "perfected stories all the homework exercises completely", "mastered novels all the homework exercises completely", "perfected novels all the homework exercises completely", "in allen Hausaufgabenübungen gänzlich erzählt", "in allen Hausaufgabenübungen gänzlich vorgelesen"];
const HWNO = ["ما أتقنتش قصص تمارين الواجب", "ما أحسنتش قصص تمارين الواجب", "ما أتقنتش روايات تمارين الواجب", "ما أحسنتش روايات تمارين الواجب", "have not mastered stories all the homework exercises completely", "have not mastered novels all the homework exercises completely", "nicht in allen Hausaufgabenübungen gänzlich erzählt", "nicht in allen Hausaufgabenübungen gänzlich vorgelesen"];

// --- 1. Paid phrases re-billed.
for (const s of PAID) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of OWING) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of PARTIAL)
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of PRESENT) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ABSENT) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ONLINE) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of OFFLINE) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of CANCELLED) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of EXEMPT) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}
eq(normalizeRecordedToken('تجمع ثقافي مجاني بالكامل'), 'exempted', 'neighbor تجمع ثقافي مجاني بالكامل R160 already read (swapped)');
eq(normalizeRecordedToken('تجمع اجتماعي مجاني بالكامل'), 'exempted', 'neighbor تجمع اجتماعي مجاني بالكامل R160 already read (swapped)');
eq(normalizeRecordedToken('حصة لايف على تروكونف'), 'online', 'neighbor تروكونف R160 already read (swapped)');
eq(normalizeRecordedToken('حصة لايف على كليك ميتينج'), 'online', 'neighbor كليك ميتينج R160 already read (swapped)');
eq(normalizeRecordedToken('حصة لايف على جوتو ميتينج'), 'online', 'neighbor جوتو ميتينج form already read — probe held, swapped to fresh GoTo forms');
eq(normalizeRecordedToken('online lesson via the goto meeting app'), 'online', 'neighbor goto meeting app form already read — probe held, swapped');
eq(normalizeRecordedToken('اتبرد من جدول الحصص'), 'cancelled', 'neighbor اتبرد R160 already read (swapped)');
eq(normalizeRecordedToken('was filed off the schedule'), 'cancelled', 'neighbor filed R160 already read (swapped)');
eq(normalizeRecordedToken('aus dem Stundenplan abgefeilt worden'), 'cancelled', 'neighbor abgefeilt R160 already read (swapped)');
eq(normalizeRecordedToken('aus dem Stundenplan abgeschliffen worden'), 'cancelled', 'neighbor abgeschliffen already read — probe held, swapped to abpoliert/abgeraspelt');
eq(normalizeRecordedToken('اتحك من جدول الحصص'), 'cancelled', 'neighbor اتحك already read — probe held, swapped to اتجلخ/اتصقل');
eq(normalizeRecordedToken('was scraped off the schedule'), 'cancelled', 'neighbor scraped already read — probe held, swapped to ground/burnished');
eq(normalizeRecordedToken('لسه فلوس الحصة ما اترفرفتليش خالص'), 'not_paid', 'neighbor اترفرفت R160 already read (swapped)');
eq(normalizeRecordedToken('lesson money has still not quivered for me at all'), 'not_paid', 'neighbor quivered already read — probe held, swapped to shivered/jiggled');
eq(normalizeRecordedToken('lesson money has still not fluttered for me at all'), 'not_paid', 'neighbor fluttered R160 already read (swapped)');
eq(normalizeRecordedToken('Stundengeld ist bei mir noch gar nicht hervoraufgebebt worden'), 'not_paid', 'neighbor hervoraufgebebt already read — probe held, swapped to hervoraufgezappelt/geklappert');
eq(normalizeRecordedToken('قبضت مبلغ التجمع الثقافي بالكامل'), 'paid', 'neighbor الثقافي R160 already read (swapped)');
eq(normalizeRecordedToken('قبضت مبلغ التجمع الاجتماعي بالكامل'), 'paid', 'neighbor الاجتماعي R160 already read (swapped)');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة الإريترية'), 'offline', 'neighbor الإريترية R160 already read (swapped)');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة الصومالية'), 'offline', 'neighbor الصومالية R160 already read (swapped)');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة المالية'), 'offline', 'neighbor المالية R159 already read (swapped)');
eq(normalizeRecordedToken('وجاهية في مقر المدرسة التشادية'), 'offline', 'neighbor التشادية R159 already read (swapped)');
eq(normalizeRecordedToken('حضر بداية التجمع الثقافي'), 'present', 'neighbor حضر بداية التجمع الثقافي R160 already read (swapped)');
eq(normalizeRecordedToken('ما حضرش التجمع الثقافي خالص'), 'absent', 'neighbor absent الثقافي R160 already read (swapped)');

// --- 4. Egyptian hieroglyph Z008/V020 additive numerals
// (Z007/V020 R160, Z006 R159 already read).
const cp = (c: number) => String.fromCodePoint(c);
const V020 = cp(0x13386); // Egyptian hieroglyph V020, ten, repeated additively
const Z008 = cp(0x133EB); // Egyptian hieroglyph Z008, eight strokes, repeated additively
const NUM_CASES: Array<[string, string, string]> = [
  ['hieroglyph-two-tens z008 day', `${V020}${V020}${Z008}/12/2026`, '2026-12-28'],
  ['hieroglyph-ten-z008 day', `${V020}${Z008}/12/2026`, '2026-12-18'],
  ['hieroglyph-ten-two-z008 day', `${V020}${Z008}${Z008}/12/2026`, '2026-12-26'],
  ['hieroglyph-z008 day', `${Z008}/12/2026`, '2026-12-08'],
  ['hieroglyph-two-z008 day', `${Z008}${Z008}/12/2026`, '2026-12-16'],
  ['hieroglyph-three-z008 day', `${Z008}${Z008}${Z008}/12/2026`, '2026-12-24'],
  ['hieroglyph-z008 month', `21/${Z008}/2026`, '2026-08-21'],
];
for (const [name, dte, iso] of NUM_CASES) {
  eq(normalizeDateToISO(dte), iso, `date ${name} numerals`);
  eq(extractLessonLabelIsoDate(`حصة ${dte}`), iso, `label ${name} numerals`);
}
eq(normalizeDateToISO(`${V020}${V020}${cp(0x133EA)}/12/2026`), '2026-12-27', 'neighbor hieroglyph V020/Z007 R160 already read (swapped)');
eq(normalizeDateToISO(`${V020}${V020}${cp(0x133E9)}/12/2026`), '2026-12-26', 'neighbor hieroglyph V020/Z006 R159 already read (swapped)');
eq(normalizeDateToISO(`${V020}${V020}${cp(0x133E8)}/12/2026`), '2026-12-25', 'neighbor hieroglyph V020/Z005 R158 already read (swapped)');
eq(normalizeDateToISO(`${V020}${V020}/12/2026`), '2026-12-20', 'neighbor hieroglyph two-tens already read (swapped)');
eq(normalizeDateToISO(`${V020}/12/2026`), '2026-12-10', 'neighbor hieroglyph ten standalone already read (swapped)');
eq(normalizeDateToISO(`${cp(0x1230B)}${cp(0x1230B)}${cp(0x12079)}/12/2026`), '', 'date cuneiform stays invalid');
eq(normalizeDateToISO('21/Ⅻ/2026'), '', 'date roman twelve stays invalid');
eq(normalizeDateToISO('½/12/2026'), '', 'date fraction glyph stays invalid (partial)');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [["كل مائة واتنين وخمسين شهر", "2039-08-21", 0.66], ["كل مائة واثنين وخمسين شهر", "2039-08-21", 0.66], ["كل مائه واتنين وخمسين شهر", "2039-08-21", 0.66], ["every one hundred fifty-two months", "2039-08-21", 0.66], ["alle einhundertzweiundfünfzig Monate", "2039-08-21", 0.66], ["كل مائة وواحد وخمسين يوم", "2027-05-21", 19.87], ["كل مائة وواحد وخمسون يوم", "2027-05-21", 19.87], ["كل مائه وواحد وخمسين يوم", "2027-05-21", 19.87], ["every one hundred fifty-one days", "2027-05-21", 19.87], ["alle einhunderteinundfünfzig Tage", "2027-05-21", 19.87], ["كل سبعة وتمانين سنة وست شهور", "2114-06-21", 0.1], ["كل سبعة وثمانين سنة وست شهور", "2114-06-21", 0.1], ["كل سبعة وتمانين سنه وست شهور", "2114-06-21", 0.1], ["every eighty-seven years and six months", "2114-06-21", 0.1], ["alle siebenundachtzig Jahre und sechs Monate", "2114-06-21", 0.1]] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of INCOME)
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of EXPENSE)
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);
eq(getSignedTransactionAmount({ type: 'Kinderromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor Kinderromane R160 already signed (swapped)');
eq(getSignedTransactionAmount({ type: 'Horrorromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor Horrorromane R159 already signed (swapped)');
eq(getSignedTransactionAmount({ type: 'Liebesromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor Liebesromane already signed — probe held, swapped to Science-Fiction/Thriller');
eq(getSignedTransactionAmount({ type: 'Fantasyromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor Fantasyromane R158 already signed (swapped)');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء ملاقط معدنية', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor ملاقط معدنية R160 already signed (swapped)');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء فؤوس معدنية', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor فؤوس معدنية R159 already signed (swapped)');
eq(getSignedTransactionAmount({ type: 'تكاليف شراء مناشير معدنية', amount: 100, accountId: 'a1' } as any, 'a1'), -100, 'neighbor مناشير معدنية already signed — probe held, swapped to سلاسل/أقفال');

// --- 7. Placeholder destinations never reach parents.
for (const ph of PLACEHOLDERS) {
  const lines = buildPaymentMethodLines({ instaPayId: ph, phone: '01001234567' } as any);
  eq(lines.length, 1, `placeholder ${ph} suppressed`);
  eq(lines[0].includes('01001234567'), true, `placeholder ${ph} phone fallback`);
}
eq(buildPaymentMethodLines({ instaPayId: 'type your heptahenpentacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor heptahenpentacontacash R160 already suppressed (swapped)');
eq(buildPaymentMethodLines({ instaPayId: 'abdo@instapay', phone: '01001234567' } as any)[0].includes('abdo@instapay'), true, 'real handle kept');

// --- 8. Homework done / not-done phrases (رسومات/لوحات
// held — neighbours, swapped قصص/روايات fresh).
const cardHw = (hw: string) => buildLessonReportCardData({
  lesson: lesson({ type: 'online', report: { studentAttendance: { s1: 'present' }, studentHomeworkDone: { s1: hw } } }),
  group: { id: 'g1', name: 'G', type: 'online' } as any,
  students: [stu('s1')], student: stu('s1'), mode: 'individual',
});
for (const hw of HWYES) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of HWNO) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}
eq(cardHw('أتقنت رسومات تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor رسومات R160 already read (swapped)');
eq(cardHw('أتقنت لوحات تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor لوحات R160 already read (swapped)');
eq(cardHw('mastered drawings all the homework exercises completely').homeworkPctLabel, '100%', 'neighbor drawings R160 already read (swapped)');
eq(cardHw('أتقنت حكايات تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor حكايات already read — probe held, swapped to قصص/روايات');
eq(cardHw('in allen Hausaufgabenübungen gänzlich gemalt').homeworkPctLabel, '100%', 'neighbor gemalt R160 already read (swapped)');
eq(cardHw('in allen Hausaufgabenübungen gänzlich gezeichnet').homeworkPctLabel, '100%', 'neighbor gezeichnet R160 already read (swapped)');

// --- 9. Neighbors: R160/R159 phrases + already-working forms.
eq(normalizeRecordedToken('قبضت مبلغ التجمع الثقافي بالكامل'), 'paid', 'neighbor R160 paid');
eq(normalizeRecordedToken('قبضت مبلغ التجمع الرياضي بالكامل'), 'paid', 'neighbor R159 paid');
eq(normalizeRecordedToken('تجمع ثقافي مجاني بالكامل'), 'exempted', 'neighbor R160 exempt');
eq(normalizeRecordedToken('تجمع رياضي مجاني بالكامل'), 'exempted', 'neighbor R159 exempt');
eq(normalizeRecordedToken('حصة لايف على تروكونف'), 'online', 'neighbor R160 online');
eq(normalizeRecordedToken('حصة لايف على أني ميتينج'), 'online', 'neighbor R159 online');
eq(normalizeRecordedToken('اتبرد من جدول الحصص'), 'cancelled', 'neighbor R160 cancelled');
eq(normalizeRecordedToken('اتصنفر من جدول الحصص'), 'cancelled', 'neighbor R159 cancelled');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وواحد وخمسين شهر'), '2039-07-21', 'neighbor R160 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل مائة وخمسين شهر'), '2039-06-21', 'neighbor R159 frequency');
eq(normalizeDateToISO(`${cp(0x13386)}${cp(0x13386)}${cp(0x133EA)}/12/2026`), '2026-12-27', 'neighbor R160 hieroglyph numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x13386)}${cp(0x13386)}${cp(0x133EA)}/12/2026`), '2026-12-27', 'neighbor R160 hieroglyph label');
eq(normalizeDateToISO(`${cp(0x13386)}${cp(0x13386)}${cp(0x133E9)}/12/2026`), '2026-12-26', 'neighbor R159 hieroglyph numerals');
eq(extractLessonLabelIsoDate(`حصة ${cp(0x13386)}${cp(0x13386)}${cp(0x133E9)}/12/2026`), '2026-12-26', 'neighbor R159 hieroglyph label');
eq(buildPaymentMethodLines({ instaPayId: 'type your heptahenpentacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R160 heptahenpentacontacash placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your hexahenpentacontacash number here', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'neighbor R159 hexahenpentacontacash placeholder suppressed');
eq(cardHw('أتقنت رسومات تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R160 homework');
eq(cardHw('أتقنت أغاني تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R159 homework');
eq(getSignedTransactionAmount({ type: 'Kinderromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R160 finance');
eq(getSignedTransactionAmount({ type: 'Horrorromane Verkaufserlöse', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R159 finance');

console.log(`review23Round161Lessons: ${n} assertions passed`);
