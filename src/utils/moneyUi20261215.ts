/**
 * Money UI fixes (2026-12-15 review P2-9/P2-12/P2-13/P2-18).
 *
 * UI-side corrections layered over the core derivations in
 * paymentUtils (owned elsewhere): reminders must not drop a
 * custom-priced cycle just because its GROUP has no price, the
 * finance single-lesson list must not let one advance credit or one
 * date signature hide every unpaid single, the advance badge must
 * not count pre-join / duplicate lesson IDs as consumed credit, and
 * the pending banner must not double-count partially-overlapping
 * pending records. Pure functions only — nothing here creates,
 * edits or deletes a payment record, and a 0 amount is never
 * treated as priced or paid.
 */
import type { Group, Lesson, PaymentRecord, Student } from '../types';
import { lookupAr34RecordedToken } from '../shared/recordedTokenSynonyms';
import {
  applyAdvanceCreditCoverage,
  getDuePaymentReminders,
  getStudentAdvanceLessonCredits,
  getStudentCyclePricing,
  hasExplicitStudentPrice,
  isAdvanceCreditPaymentRecord,
  isGrouplessPaidOnZeroLesson,
  type DuePaymentCycle,
} from './paymentUtils';
import { isLessonEffectivelyPaidForStudent } from './lessonUtils';
import { formatLocalDate, normalizeDateToISO, parseHumanNumber } from './timeUtils';
import { normalizeDigits } from './phoneUtils';

/**
 * Review23 round3: ONE label-date extractor for overdue/signature
 * checks. Round2 taught the regex DD.MM.YYYY, but DD-MM-YYYY labels
 * and Arabic-Indic digit labels ("٠١.١٢.٢٠٢٦") still extracted
 * nothing — an overdue cycle read not-overdue and a paid signature
 * failed to cover its single lesson.
 */
// Review23 round18: capitalised/padded stored tokens read as
// canonical in the unpaid-singles list below.
// R33: Arabic recorded tokens are the same state (مدفوع paid,
// معفي exempted, مكتملة completed, ملغاة cancelled — a مدفوع record
// re-billed and a ملغاة lesson kept owing), and space/hyphen
// spellings equal the underscored canonical (advance payment,
// custom bundle, per-lesson, not yet).
// Bundle team C: AR34 subset now lives in shared/recordedTokenSynonyms
// (lookupAr34RecordedToken); only this consumer's delta stays here.
const AR34_DELTA: Record<string, string> = { "مدفوع": "paid", "غير_مدفوع": "not_paid", "معفي": "exempted", "معفى": "exempted", "إعفاء": "exemption", "اعفاء": "exemption", "مقدم": "advance_payment", "دفع_مقدم": "advance_payment", "جزئي": "partial", "قيد_الانتظار": "pending", "لم_يحن_بعد": "not_yet", "ليس_بعد": "not_yet", "مكتمل": "completed", "تمت": "completed", "ملغي": "cancelled", "مجدول": "scheduled", "قيد_التنفيذ": "in_progress", "حاضر": "present", "غائب": "absent", "متأخر": "late", "مؤرشف": "archived", "محذوف": "deleted", "نشط": "active", "نشطة": "active", "أونلاين": "online", "حضوري": "offline", "أسبوعي": "weekly", "شهري": "monthly", "باقة": "package", "بالحصة": "per_lesson", "نعم": "yes", "لا": "no", "ايوه": "yes", "أيوه": "yes", "بالحصه": "per_lesson" };
const normToken = (v: unknown): string => {
  if (typeof v !== 'string') return '';
  const t = v.normalize('NFKC').trim().toLowerCase().replace(/[\u064B-\u0652\u0670\u0640\u200B-\u200F\uFEFF]/g, '').replace(/[\s-]+/g, '_').replace(/^[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+/u, '').replace(/[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+$/u, '').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
  return lookupAr34RecordedToken(t, AR34_DELTA) || t;
};

// R30: grouped/Arabic-digit recorded money ('1,600', '١٦٠٠') read
// as NaN/0 through Number() and boolean true as an invented 1 on
// the banner/unpaid surfaces below; deleted:'false' (truthy) hid
// live lessons and ignored paid records (double collection), while
// archived:'true'/status:'مؤرشف' students stayed payable. One
// recorded-form reader + tombstone reading, like paymentUtils.
const recordedMoney = (v: unknown): number => {
  const n = parseHumanNumber(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const flagTrue = (v: unknown): boolean =>
  v === true || v === 1
  || (typeof v === 'string' && ['true', 'yes', 'on', 'y', '1', 'نعم'].includes(v.trim().toLowerCase()));
const stampTrue = (v: unknown): boolean =>
  (typeof v === 'number' && Number.isFinite(v) && v > 0)
  || (typeof v === 'string' && v.trim() !== ''
    && !['0', 'false', 'null', 'no', 'لا'].includes(v.trim().toLowerCase()));
const isGoneRecord = (e: any): boolean => !!e && (
  flagTrue(e.deleted) || flagTrue(e.isDeleted) || flagTrue(e.archived) || flagTrue(e.isArchived) // R32
  || ['archived', 'deleted', 'مؤرشف', 'محذوف'].includes(normToken(e.status))
  || stampTrue(e.deletedAt) || stampTrue(e.archivedAt));
const trimId = (v: unknown): string => typeof v === 'string' ? v.trim()
  : (typeof v === 'number' && Number.isFinite(v) ? String(v) : '');

const extractLabelIsoDate = (label: unknown): string => {
  const text = normalizeDigits(String(label || ''));
  const match = text.match(/(\d{1,2}[./-]\d{1,2}[./-]\d{4}|\d{4}-\d{1,2}-\d{1,2})/);
  return match ? normalizeDateToISO(match[1]) : '';
};

export { hasExplicitStudentPrice };

/**
 * P2-9: due-payment reminders for the dispatch queue. Guards as
 * core getDuePaymentReminders (positive amount, no unresolved
 * pricing review, unpriced group excluded) EXCEPT a cycle whose
 * amount comes from the student's own recorded custom price — or
 * from an existing payment record's recorded amount — stays listed
 * even when the group itself has no price. The amount is recorded,
 * never invented, so messaging it is safe.
 */
export function getDuePaymentRemindersUi(
  students: Student[],
  groups: Group[],
  lessons: Lesson[],
  payments: PaymentRecord[]
): DuePaymentCycle[] {
  // Core getDuePaymentReminders carries the same P2-9 exception now
  // (MCP imports core), so the UI helper delegates — one rule, no drift.
  return getDuePaymentReminders(students, groups, lessons, payments);
}

/**
 * P2-18: banner count/total over due cycles without double-counting
 * lessons shared by partially-overlapping pending records (same
 * student). A later cycle contributes only the share of its amount
 * for lessons not already counted; a fully-overlapping cycle
 * contributes nothing and is not counted. Cycles with no real
 * lesson IDs count in full.
 */
export function summarizeDueCyclesForBanner(
  cycles: DuePaymentCycle[]
): { count: number; total: number } {
  const seenByStudent = new Map<string, Set<string>>();
  // Review23 round8: duplicate due-cycle rows (same id, sync echo)
  // with no real lesson ids to prorate by counted in full twice.
  const seenCycleIds = new Set<string>();
  let count = 0;
  let total = 0;
  for (const cycle of cycles || []) {
    if (!cycle) continue;
    // R30: a padded/numeric duplicate cycle id (' c1 ') counted the
    // same debt twice in the banner.
    const cycleId = trimId(cycle.id);
    if (cycleId) {
      if (seenCycleIds.has(cycleId)) continue;
      seenCycleIds.add(cycleId);
    }
    // Review23 round3: an Infinity amountDue totalled Infinity.
    // R30: grouped/Arabic amountDue read 0; boolean read 1.
    const amount = recordedMoney(cycle.amountDue);
    // Review20 money P1: a 0-amount cycle (unresolved historical
    // price) is not collectable debt — never counted in the banner.
    if (amount <= 0) continue;
    const ids = [...new Set((Array.isArray(cycle.lessonIds) ? cycle.lessonIds : [])
      .map(trimId).filter((id) => id && !id.startsWith('virtual_')))];
    const studentId = trimId(cycle.studentId);
    if (ids.length === 0 || !studentId) {
      count += 1;
      total += amount;
      continue;
    }
    let seen = seenByStudent.get(studentId);
    if (!seen) {
      seen = new Set<string>();
      seenByStudent.set(studentId, seen);
    }
    const fresh = ids.filter((id) => !seen!.has(id));
    if (fresh.length === 0) continue;
    fresh.forEach((id) => seen!.add(id));
    count += 1;
    total += (amount * fresh.length) / ids.length;
  }
  return { count, total: Math.round(total * 100) / 100 };
}

/**
 * Review20 money P3: a due cycle is OVERDUE when its latest lesson
 * date is before today. The old filter (`status === 'not_yet'`)
 * matched nothing — calculateDuePaymentCycles emits 'due' on every
 * cycle — so the Overdue card read 0 forever. Unparseable dates are
 * not overdue (never guessed). Pure.
 */
export function isDueCycleOverdue(
  cycle: Pick<DuePaymentCycle, 'lessonDates' | 'completedLessonDates'>,
  todayStr: string
): boolean {
  // B2: completed labels with no parseable date (placeholder text)
  // must not mask parseable lessonDates — fall back to them.
  const latestOf = (labels: string[]): string => {
    let latest = '';
    for (const label of labels || []) {
      const iso = extractLabelIsoDate(label);
      if (iso && iso > latest) latest = iso;
    }
    return latest;
  };
  const latest = latestOf(cycle?.completedLessonDates || [])
    || latestOf(cycle?.lessonDates || []);
  return !!latest && latest < (normalizeDateToISO(todayStr) || todayStr);
}

export interface AdvanceBadgeInfo {
  totalAdvanceLessons: number;
  usedLessons: number;
  remainingAdvanceLessons: number;
}

/**
 * P2-13: advance-credit badge, corrected over core
 * getStudentAdvanceLessonCredits: a lesson ID linked more than once
 * (within or across advance records) consumes ONE credit, and a
 * group lesson from before the student joined that group consumes
 * none — neither as a linked ID nor as an unlinked completed
 * lesson. Bucket rule otherwise mirrors core: credit covers only
 * lessons on/after that advance's purchase, in that advance's
 * group (a solo lesson may consume group credit).
 */
export function getAdvanceBadgeInfo(
  student: Student | undefined | null,
  studentId: string | undefined | null,
  payments: PaymentRecord[],
  lessons: Lesson[],
  studentName?: string,
  groups?: Group[]
): AdvanceBadgeInfo {
  // R30: a padded student/group id found no pricing group and the
  // core credit lookup missed the student's own advance records.
  const sid = trimId(studentId);
  if (!sid) return { totalAdvanceLessons: 0, usedLessons: 0, remainingAdvanceLessons: 0 };
  // CROSS165-X8: current recorded pricing heals a bundleSize:0 advance
  // (cash taken before any price existed) — without it the badge
  // showed 0 while Finance/portal already spent that cash. A 0 price
  // heals nothing; no price is invented.
  const pricing = student
    ? getStudentCyclePricing(student, (groups || []).find((g) => g && trimId(g.id) === trimId(student.groupId)))
    : null;
  // Core carries the same P2-13 dedupe + pre-join rule now — delegate.
  return getStudentAdvanceLessonCredits(
    sid, payments, lessons, studentName, student,
    pricing && pricing.amountDue > 0
      ? { amountDue: pricing.amountDue, cycleLength: pricing.cycleLength }
      : null);
}

/**
 * P2-12: unpaid single (groupless) lessons for the finance list.
 * - A paid record's date signature covers ONE same-day lesson per
 *   recorded date, and only when the record carries no real lesson
 *   IDs (IDs already identify the covered lesson exactly) — a
 *   second lesson the same day stays listed.
 * - Advance credit covers only as many eligible lessons as the
 *   credit actually reaches (applyAdvanceCreditCoverage buckets),
 *   never every unpaid single because one credit remains.
 * Search/group filtering runs AFTER coverage so narrowing the list
 * cannot change which lessons the credit covers.
 */
export function selectUnpaidSingleLessons(args: {
  lessons: Lesson[];
  payments: PaymentRecord[];
  groups: Group[];
  students?: Student[];
  searchTerm?: string;
  selectedGroupId?: string;
  todayStr?: string;
}): Lesson[] {
  const { lessons, payments, groups } = args;
  const paidLessonIds = new Set<string>();
  const paidDateSignatureCounts = new Map<string, number>();

  // Review23 round6: duplicate payment rows (same id) counted their
  // date signature twice, hiding a second same-day unpaid lesson.
  const seenPaymentIds = new Set<string>();
  (payments || []).forEach((p) => {
    // R30: deleted:'false' paid record was ignored — its lesson
    // stayed listed unpaid and could be collected twice.
    if (!p || isGoneRecord(p)) return;
    const paymentId = trimId(p.id);
    if (paymentId) {
      if (seenPaymentIds.has(paymentId)) return;
      seenPaymentIds.add(paymentId);
    }
    if (normToken(p.status) !== 'paid' && normToken(p.status) !== 'exempted' && normToken(p.paymentType) !== 'exemption') return;
    const realIds = [
      ...(Array.isArray(p.lessonIds) ? p.lessonIds : []),
      ...(p.lessonId ? [p.lessonId] : []),
    ].map(trimId).filter((id) => id && !id.startsWith('virtual_'));
    realIds.forEach((id) => paidLessonIds.add(id));
    if (realIds.length > 0 || !trimId(p.studentId)) return;
    (Array.isArray(p.lessonDates) ? p.lessonDates : []).forEach((dStr) => {
      if (!dStr || typeof dStr !== 'string') return;
      const iso = extractLabelIsoDate(dStr);
      if (!iso) return;
      const key = `${trimId(p.studentId)}_${iso}`;
      paidDateSignatureCounts.set(key, (paidDateSignatureCounts.get(key) || 0) + 1);
    });
  });

  const eligible = (lessons || [])
    .filter((l) => {
      if (!l || isGoneRecord(l) || trimId(l.groupId)) return false;
      // Review 2026-12-16 (13th) P7: a cancelled lesson is never
      // payable — it frees its number and owes nothing, whatever
      // paymentStatus/amountDue it still carries.
      if (normToken(l.status) === 'cancelled') return false;
      // Review17 #1: a future lesson has not been taught — creation
      // stamps it 'pending' with a price, which listed it in dues
      // with a one-tap Pay that booked income before the lesson.
      const lessonIso = normalizeDateToISO(l.date || '');
      if (lessonIso && lessonIso > (normalizeDateToISO(args.todayStr || '') || args.todayStr || formatLocalDate())) return false;
      if (paidLessonIds.has(trimId(l.id))) return false;
      // Review23 round10: archived/deleted = does not exist — their
      // groupless lesson is not payable (due/reminders already exclude
      // them; this list still offered one-tap Pay). Only when the
      // student is KNOWN: no student list / unknown id stays listed.
      // Name-only: exclude only when every namesake is archived/deleted
      // (an active namesake keeps the lesson payable).
      if (args.students && args.students.length > 0) {
        // R30: archived:'true'/status:'مؤرشف' stayed payable;
        // deleted:'false'/'archived:false' live student was hidden.
        const gone = (st: any) => isGoneRecord(st);
        if (trimId(l.studentId)) {
          if (gone(args.students.find((st) => st && trimId(st.id) === trimId(l.studentId)))) return false;
        } else if (l.studentName) {
          const namesakes = args.students.filter((st) => st && st.name === l.studentName);
          if (namesakes.length > 0 && namesakes.every(gone)) return false;
        }
      }
      // Paid-on-0 / explicit-unpaid parity with calculateDuePaymentCycles:
      // a groupless 'paid' stamp with no money behind it settles nothing,
      // and an explicit unpaid entry beats a stale top-level paid/exempted
      // stamp — the old stamp-first checks hid both from this list while
      // Finance billed them as due.
      const singleStudentId = trimId(l.studentId)
        || trimId((args.students || []).find((st) => st && l.studentName && st.name === l.studentName)?.id);
      if (singleStudentId) {
        if (
          !isGrouplessPaidOnZeroLesson(l, singleStudentId) &&
          isLessonEffectivelyPaidForStudent(l, singleStudentId, {
            group: (groups || []).find((g) => g && trimId(g.id) === trimId(l.groupId)),
            hasPrice: recordedMoney(l.amountDue) > 0,
          })
        ) {
          return false;
        }
      } else if (
        normToken(l.paymentStatus) === 'exempted' || normToken(l.report?.paymentStatus) === 'exempted'
        || ((normToken(l.paymentStatus) === 'paid' || normToken(l.report?.paymentStatus) === 'paid')
          && (recordedMoney(l.amountPaid) > 0 || recordedMoney(l.report?.amountPaid) > 0))
      ) {
        return false;
      }
      const isUnpaid =
        normToken(l.paymentStatus) === 'pending' || normToken(l.paymentStatus) === 'not_paid' || normToken(l.paymentStatus) === 'partial';
      // Review23 round6: a string-stored amountDue ("400", sync/import
      // variant) hid the unpaid lesson from this list entirely.
      // R30: grouped/Arabic due hid it too; boolean due listed a
      // 1-EGP phantom. Missing/boolean money is 0 — never a notice.
      const dueRaw = recordedMoney(l.amountDue);
      // Review23 round3: a NaN amountPaid hid the lesson (NaN > 0 is
      // false); a negative one inflated the remainder past the price.
      const paid = recordedMoney(l.amountPaid);
      const hasRemaining = dueRaw - paid > 0;
      return hasRemaining && (normToken(l.status) === 'completed' || isUnpaid);
    })
    .sort((a, b) => (normalizeDateToISO(a.date || '') || String(a.date || '')).localeCompare(normalizeDateToISO(b.date || '') || String(b.date || '')));

  // B2: duplicate lesson rows (same id, sync echo) list once — the
  // due engine dedupes by id; this list showed/payable-counted both.
  const seenSingleIds = new Set<string>();
  const dedupedEligible = eligible.filter((l) => {
    const id = trimId(l.id); // R30: padded duplicate listed twice
    if (!id) return true;
    if (seenSingleIds.has(id)) return false;
    seenSingleIds.add(id);
    return true;
  });

  const resolveStudentId = (l: Lesson): string =>
    trimId(l.studentId) ||
    trimId((args.students || []).find((st) => st && l.studentName && st.name === l.studentName)?.id);
  // One date signature hides one same-day lesson (the earliest).
  const afterDateSignatures = dedupedEligible.filter((l) => {
    const sid = resolveStudentId(l);
    if (!sid) return true;
    const key = `${sid}_${normalizeDateToISO(l.date || '') || l.date}`;
    const count = paidDateSignatureCounts.get(key) || 0;
    if (count <= 0) return true;
    paidDateSignatureCounts.set(key, count - 1);
    return false;
  });

  // Advance credit covers a bounded, dated subset per student.
  const byStudent = new Map<string, Lesson[]>();
  afterDateSignatures.forEach((l) => {
    const sid = resolveStudentId(l);
    if (!sid) return;
    if (!byStudent.has(sid)) byStudent.set(sid, []);
    byStudent.get(sid)!.push(l);
  });
  // Review23 round8: covered singles keyed by id — an id-less
  // covered single put `undefined` in the set and the billable
  // id-less single put it there too, so the covered one stayed
  // listed as unpaid. Identity, not id.
  const coveredLessons = new Set<Lesson>();
  byStudent.forEach((candidates, studentId) => {
    // CROSS165-X8: heal a bundleSize:0 advance like Finance/portal do
    // (FIX165 passed pricing there; this list did not, so prepaid
    // singles stayed listed as unpaid). A group advance heals at the
    // student's recorded group pricing; a groupless advance at the
    // single lesson's own recorded price. 0 heals nothing.
    const student = (args.students || []).find((st) => st && trimId(st.id) === studentId);
    const hasGroupAdvance = (payments || []).some((p) =>
      p && trimId(p.studentId) === studentId && trimId(p.groupId)
      && !(recordedMoney(p.bundleSize) > 0) && isAdvanceCreditPaymentRecord(p));
    let pricing: { amountDue: number; cycleLength: number } | undefined;
    if (hasGroupAdvance && student) {
      const gp = getStudentCyclePricing(
        student, (args.groups || []).find((g) => g && trimId(g.id) === trimId(student.groupId)));
      if (gp.amountDue > 0) pricing = { amountDue: gp.amountDue, cycleLength: gp.cycleLength };
    }
    if (!pricing) {
      const ownPrice = recordedMoney(candidates.find((l) => recordedMoney(l.amountDue) > 0)?.amountDue);
      if (ownPrice > 0) pricing = { amountDue: ownPrice, cycleLength: 1 };
    }
    const billable = new Set<Lesson>(
      applyAdvanceCreditCoverage(studentId, payments || [], lessons || [], candidates, pricing)
    );
    candidates.forEach((l) => {
      if (!billable.has(l)) coveredLessons.add(l);
    });
  });

  const searchTerm = String(args.searchTerm || '').trim().toLowerCase();
  const selectedGroupId = trimId(args.selectedGroupId) || 'all';
  return afterDateSignatures
    .filter((l) => !coveredLessons.has(l))
    .filter((l) => {
      const matchesSearch =
        !searchTerm ||
        (l.studentName || '').toLowerCase().includes(searchTerm) ||
        (l.groupName || '').toLowerCase().includes(searchTerm) ||
        (l.title || '').toLowerCase().includes(searchTerm);
      const matchesGroup = selectedGroupId === 'all' || trimId(l.groupId) === selectedGroupId;
      return matchesSearch && matchesGroup;
    })
    .sort((a, b) => (normalizeDateToISO(b.date || '') || String(b.date || '')).localeCompare(normalizeDateToISO(a.date || '') || String(a.date || '')));
}
