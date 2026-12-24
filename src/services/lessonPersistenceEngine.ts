import { lookupAr34RecordedToken } from '../shared/recordedTokenSynonyms';
import {
  Group,
  Lesson,
  LessonReport,
  LessonStatus,
  PaymentStatus,
  Student,
  StudentPaymentDetail
} from '../types';
import {
  deduplicateLessonList,
  deduplicateLessonsById,
  getLessonSessionNumber,
  normalizeTime,
  pickAuthoritativeLesson,
  resequenceScheduledLessonsAfterChange,
  resolveLessonCycleNumber,
  shouldRetainLessonInActiveWindow,
  isGoneLessonRow,
  recordedStamp
} from '../utils/lessonUtils';
import { formatLocalDate, normalizeDateToISO, parseHumanNumber } from '../utils/timeUtils';
// R34: Arabic/variant tokens, human money, padded ids and future
// stamps on every merge read — مكتملة ranked 0 and downgraded,
// deleted:'نعم' resurrected on a tie, مدفوع reverted to pending,
// boolean amountPaid invented 1, year-2999 stamp won forever.
// Bundle team C: AR34 subset now lives in shared/recordedTokenSynonyms
// (lookupAr34RecordedToken); only this consumer's delta stays here.
const AR34_DELTA: Record<string, string> = { "مكتمل": "completed", "قيد_التنفيذ": "in_progress", "مدفوع": "paid", "جزئي": "partial", "معفي": "exempted", "معفى": "exempted", "غير_مدفوع": "not_paid", "حاضر": "present", "غائب": "absent", "متأخر": "late", "أونلاين": "online", "حضوري": "offline", "نشط": "active", "نشطة": "active", "إعفاء": "exemption", "اعفاء": "exemption", "مقدم": "advance_payment", "canceled": "cancelled" };
const tok34 = (v: unknown): string => {
  const t = String(v ?? '').normalize('NFKC').trim().toLowerCase().replace(/[\u064B-\u0652\u0670\u0640\u200B-\u200F\uFEFF]/g, '').replace(/[\s-]+/g, '_').replace(/^[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+/u, '').replace(/[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+$/u, '').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
  return lookupAr34RecordedToken(t, AR34_DELTA) || t;
};
const money34 = (v: unknown): number => {
  const n = parseHumanNumber(v);
  return Number.isFinite(n) ? n : 0;
};
const trimId34 = (v: unknown): string => typeof v === 'string' ? v.trim()
  : (typeof v === 'number' && Number.isFinite(v) ? String(v) : '');
const trueFlag34 = (v: unknown): boolean => v === true || v === 1
  || (typeof v === 'string' && ['true', 'yes', 'on', 'y', '1', 'نعم'].includes(v.trim().toLowerCase()));
import { isTombstonedLessonStillPrunable } from './lessonCleanupService';

export type LessonMergeMode = 'react_sync' | 'cloud_sync';

function getLessonStatusRank(status?: LessonStatus | string): number {
  switch (tok34(status)) { // R34 Arabic/variant rank
    case 'completed':
      return 100;
    case 'cancelled':
      return 80;
    case 'in_progress':
      return 60;
    case 'pending_action':
      return 40;
    case 'scheduled':
      return 20;
    default:
      return 0;
  }
}

function getNumericTimestamp(val: unknown): number {
  return recordedStamp(val); // R34 numeric/Arabic/seconds/Firestore/future-clamped
}

/**
 * Normalizes student payment entries from either LessonReport `{ status, amount }`
 * or canonical `StudentPaymentDetail` into canonical `StudentPaymentDetail` records.
 *
 * F-P2-10 (BUG-09): a lesson with no recorded price must NEVER be stamped
 * with an invented fee. The fallback for an unknown amountDue is 0
 * ("no fee recorded") — `resolveHistoricalLessonFeeForStudent` only trusts
 * amountDue > 0, so 0 falls through to the real historical sources instead
 * of being treated as a 200 EGP price.
 */
export function normalizeStudentPaymentsForLesson(
  rawPayments: Record<string, any> | undefined,
  students: Student[],
  fallbackAmountDue = 0
): Record<string, StudentPaymentDetail> | undefined {
  // Review23 round12: an array's indices became student ids.
  if (!rawPayments || typeof rawPayments !== 'object' || Array.isArray(rawPayments)) return undefined;
  const safeFallback = money34(fallbackAmountDue) > 0 ? money34(fallbackAmountDue) : 0; // R34
  const entries = Object.entries(rawPayments);
  if (entries.length === 0) return undefined;

  const result: Record<string, StudentPaymentDetail> = {};
  for (const [rawKey, raw] of entries) {
    if (!raw || typeof raw !== 'object') continue;
    const stId = trimId34(rawKey); // R34 padded key
    if (!stId) continue;
    const stObj = students.find((s) => trimId34(s.id) === stId);
    // Round12: bogus status strings, negative amounts, a NaN
    // fallback, and a studentId disagreeing with its map key all
    // rode into money math / per-student lookups verbatim.
    const rawStatus = tok34(raw.paymentStatus || raw.status); // R34 مدفوع
    const paymentStatus: PaymentStatus =
      (['paid', 'pending', 'partial', 'exempted', 'not_paid', 'due'] as const)
        .includes(rawStatus as any) ? rawStatus as PaymentStatus : 'pending';
    const amountPaid = money34(raw.amountPaid ?? raw.amount); // R34 Arabic/boolean
    const amountDue = raw.amountDue === undefined || raw.amountDue === null
      ? safeFallback : money34(raw.amountDue);
    result[stId] = {
      studentId: stId,
      studentName: typeof raw.studentName === 'string' && raw.studentName
        ? raw.studentName : stObj?.name || 'Schüler',
      paymentStatus,
      amountPaid: amountPaid > 0 ? amountPaid : 0,
      amountDue: amountDue >= 0 ? amountDue : safeFallback,
      ...(raw.paidAt ? { paidAt: raw.paidAt } : {})
    };
  }

  return Object.keys(result).length > 0 ? result : undefined;
}

/**
 * Merges two versions of the SAME lesson ID monotonically so a stale React state render
 * or stale cloud sync snapshot can NEVER overwrite a newer completion, report, payment,
 * recording link, or timestamp.
 */
export function mergeLessonRecordMonotonically(
  existing: Lesson,
  incoming: Lesson,
  mode: LessonMergeMode
): Lesson {
  if (!existing) return incoming;
  if (!incoming) return existing;

  const existingTs = getNumericTimestamp(existing.updatedAt);
  const incomingTs = getNumericTimestamp(incoming.updatedAt);
  const existingRank = getLessonStatusRank(existing.status);
  const incomingRank = getLessonStatusRank(incoming.status);

  // Stale React render snapshot guard:
  // If `existing` in fullLessonsRef/storage is strictly newer than `incoming` from a stale
  // React render, NEVER let the stale render revert it.
  if (mode === 'react_sync') {
    if (existingTs > incomingTs) {
      return existing;
    }
    // Even if timestamps are equal (e.g. same millisecond rapid completions A + B),
    // never downgrade a completed/cancelled/deleted lesson back to scheduled!
    if (existingTs === incomingTs) {
      if (isGoneLessonRow(existing) && !isGoneLessonRow(incoming)) return existing; // R34
      if (existingRank > incomingRank) return existing;
      if (tok34(existing.status) === 'completed' && !incoming.report && existing.report) {
        return existing;
      }
    }
    return incoming;
  }

  // Cloud sync reconciliation guard:
  // A stale remote `scheduled` record must never overwrite a locally `completed` lesson
  // unless the remote record explicitly carries a strictly newer status timestamp.
  const existingStatusTs = getNumericTimestamp((existing as any).fieldTimestamps?.status) || existingTs;
  const incomingStatusTs = getNumericTimestamp((incoming as any).fieldTimestamps?.status) || incomingTs;

  if (tok34(existing.status) === 'completed' && tok34(incoming.status) === 'scheduled' && incomingStatusTs <= existingStatusTs) { // R34
    return existing;
  }

  // Review21: equal timestamps are ambiguous, so the handled state
  // wins (same rule react_sync already had) — a same-millisecond
  // cloud copy must not resurrect a deleted/cancelled lesson or
  // downgrade completed -> cancelled/scheduled. A deliberate
  // restore/un-cancel carries a strictly newer timestamp.
  // CROSS A: an explicit restore stamp after the purge wins even
  // when updatedAt ties (the restore is the newer teacher intent).
  const incomingRestored = !isGoneLessonRow(incoming) // R34
    && getNumericTimestamp((incoming as any).restoredAt) > existingTs;
  if (incomingTs === existingTs && !incomingRestored) {
    if (isGoneLessonRow(existing) && !isGoneLessonRow(incoming)) return existing; // R34
    if (existingRank > incomingRank) return existing;
    if (existing.report && !incoming.report) return existing;
  }

  if (existingTs > incomingTs) {
    const merged: Lesson = {
      ...incoming,
      ...existing,
      report: existing.report || incoming.report,
      recordingLink: existing.recordingLink || incoming.recordingLink,
      recordingLink2: existing.recordingLink2 || incoming.recordingLink2,
      zoomMeetingLink: existing.zoomMeetingLink || incoming.zoomMeetingLink,
      // Round12: explicit undefined on the newer record spread over
      // (erased) the older side's payment map / Grain meta — the
      // same local-only fields the incoming-newer branch preserves.
      studentPayments: mergeLessonStudentPaymentsPreservingPaid(
        incoming.studentPayments,
        existing.studentPayments,
        incomingTs,
        existingTs,
      ),
      grainMeta: existing.grainMeta || incoming.grainMeta
    };
    return merged;
  }

  // Incoming is newer or equal: keep incoming, but preserve paid/report data if incoming lacked them
  if (tok34(incoming.status) === 'completed' && tok34(existing.status) === 'completed') { // R34
    return pickAuthoritativeLesson(incoming, existing).survivor as Lesson;
  }

  // M4: incoming is newer, but it may lack data attached locally that the
  // other device never had (report, recording links, studentPayments,
  // grainMeta). Returning it wholesale drops those silently — e.g. a Grain
  // link attached locally vanishes when the other device merely touches
  // the lesson and bumps updatedAt. Keep incoming as the base, but fill in
  // the valuable local-only fields it lacks. Paid state is sticky, like
  // pickAuthoritativeLesson: a newer remote record that simply lacks
  // payment data must never revert a locally recorded payment.
  const existingPaid = // R34 مدفوع sticky
    tok34(existing.paymentStatus) === 'paid' || tok34(existing.report?.paymentStatus) === 'paid';
  const incomingPaid =
    tok34(incoming.paymentStatus) === 'paid' || tok34(incoming.report?.paymentStatus) === 'paid';
  return {
    ...incoming,
    report: incoming.report || existing.report,
    recordingLink: incoming.recordingLink || existing.recordingLink,
    recordingLink2: incoming.recordingLink2 || existing.recordingLink2,
    zoomMeetingLink: incoming.zoomMeetingLink || existing.zoomMeetingLink,
    studentPayments: mergeLessonStudentPaymentsPreservingPaid(
      existing.studentPayments,
      incoming.studentPayments,
      existingTs,
      incomingTs,
    ),
    grainMeta: incoming.grainMeta || existing.grainMeta,
    ...(existingPaid && !incomingPaid
      ? {
          paymentStatus: existing.paymentStatus,
          // N38: same rule as the per-student merge below — a strictly
          // newer non-zero amount wins over the stale max, so a deliberate
          // downward correction is not reverted by the peer's older copy.
          amountPaid: newerPaymentAmountWins(
            money34(existing.amountPaid), // R34 Arabic/boolean
            money34(incoming.amountPaid),
            existingTs,
            incomingTs,
          )
        }
      : {})
  };
}

/**
 * N38: timestamp of one per-student payment entry — its own paidAt /
 * updatedAt when present, floored by the lesson record's updatedAt (a
 * correction bumps the lesson, so the entry cannot be older than the
 * record that carries it). Entries with no timestamp at all read 0.
 */
function paymentEntryTimestamp(entry: Record<string, any>, lessonTs: number): number {
  return Math.max(getNumericTimestamp(entry?.paidAt ?? entry?.updatedAt), lessonTs);
}

/**
 * N38: pick the amountPaid that survives a merge. A strictly newer side
 * wins — but only with a non-zero amount, so a newer copy that simply
 * never recorded a payment (amount 0) cannot zero a recorded one. When
 * neither side is strictly newer, max() is the tie-break (the old rule).
 */
function newerPaymentAmountWins(
  existingAmount: number,
  incomingAmount: number,
  existingTs: number,
  incomingTs: number,
): number {
  if (incomingTs > existingTs && incomingAmount > 0) return incomingAmount;
  if (existingTs > incomingTs && existingAmount > 0) return existingAmount;
  return Math.max(existingAmount, incomingAmount);
}

/**
 * Merges per-student payment maps so a paid student stays paid no matter
 * which side recorded it (mirrors pickAuthoritativeLesson's rule): paid
 * wins per student, other fields prefer the incoming (newer) record and
 * fall back to the existing one. N38: amountPaid is NOT an unconditional
 * max anymore — a strictly newer side's (non-zero) amount wins, so a
 * deliberate downward correction (1600 → 1200) is not reverted by the
 * peer's stale 1600 copy; max() survives only as the tie-break when
 * neither side is strictly newer (per-entry paidAt/updatedAt, floored by
 * each lesson's updatedAt — see paymentEntryTimestamp).
 */
function mergeLessonStudentPaymentsPreservingPaid(
  existingPayments: Lesson['studentPayments'],
  incomingPayments: Lesson['studentPayments'],
  existingLessonTs = 0,
  incomingLessonTs = 0,
): Lesson['studentPayments'] {
  const existing = existingPayments || {};
  const incoming = incomingPayments || {};
  const byTrimmed = (m: Record<string, any>) => {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(m)) { const id = trimId34(k); if (id) out[id] = v; }
    return out;
  };
  const existingById = byTrimmed(existing as Record<string, any>); // R34 padded keys
  const incomingById = byTrimmed(incoming as Record<string, any>);
  const allIds = new Set([...Object.keys(existingById), ...Object.keys(incomingById)]);
  if (allIds.size === 0) return incomingPayments;
  const merged: Record<string, any> = {};
  for (const stId of allIds) {
    const spExisting = existingById[stId];
    const spIncoming = incomingById[stId];
    if (spExisting && spIncoming) {
      const isPaid = // R34 مدفوع
        tok34(spExisting.paymentStatus) === 'paid' || tok34(spExisting.status) === 'paid' ||
        tok34(spIncoming.paymentStatus) === 'paid' || tok34(spIncoming.status) === 'paid';
      merged[stId] = {
        ...spExisting,
        ...spIncoming,
        paymentStatus: isPaid ? 'paid' : (spIncoming.paymentStatus || spExisting.paymentStatus || 'pending'),
        status: isPaid ? 'paid' : (spIncoming.status || spExisting.status || 'pending'),
        amountPaid: newerPaymentAmountWins(
          money34(spExisting.amountPaid ?? spExisting.amount), // R34
          money34(spIncoming.amountPaid ?? spIncoming.amount),
          paymentEntryTimestamp(spExisting, existingLessonTs),
          paymentEntryTimestamp(spIncoming, incomingLessonTs),
        )
      };
    } else {
      merged[stId] = spIncoming || spExisting;
    }
  }
  return merged;
}

/**
 * Merges an incoming active/cloud lesson array into the authoritative full lesson list
 * without losing historical lessons and without allowing stale snapshots to revert newer writes.
 */
export function mergeLessonListsMonotonically(
  existingList: Lesson[],
  incomingList: Lesson[],
  prunedIds: Set<string>,
  mode: LessonMergeMode
): Lesson[] {
  const safeExisting = Array.isArray(existingList) ? existingList : [];
  const safeIncoming = Array.isArray(incomingList) ? incomingList : [];

  // M-G1 (2026-12-08, lesson flip-back — Build #855 diag log): an id
  // present on BOTH sides is live data both sides agree on, NOT a stale
  // resurrection, so a tombstone must NEVER drop it. The cleanup tombstones
  // future l_auto_ ids permanently (dl_pruned_lesson_ids), but the SAME
  // deterministic id (l_auto_<group>_<date>_<time>) denotes the LIVE lesson
  // once its date arrives; the projector keeps showing it, the teacher
  // saves/cancels it, and the old code dropped it here on EVERY
  // [lessons]-effect run (~600ms after the save) — the ~1 s flip, and the
  // projector then re-created it fresh/scheduled/empty ("مسح و تسجيل الحصة
  // نفسها"). A tombstone may only suppress an id present on ONE side only
  // (a stale snapshot trying to resurrect pruned bloat/history).
  const prunedTrimmed = new Set([...(prunedIds || [])].map((x) => trimId34(x))); // R34 padded
  const existingIds = new Set<string>();
  for (const l of safeExisting) if (l && trimId34(l.id)) existingIds.add(trimId34(l.id));
  const incomingIds = new Set<string>();
  for (const l of safeIncoming) if (l && trimId34(l.id)) incomingIds.add(trimId34(l.id));
  const bothSidesIds = new Set<string>(
    [...existingIds].filter((id) => incomingIds.has(id))
  );
  const isSuppressedByTombstone = (id: string): boolean =>
    prunedTrimmed.has(trimId34(id)) && !bothSidesIds.has(trimId34(id));

  const incomingMap = new Map<string, Lesson>();
  for (const item of safeIncoming) {
    if (item && trimId34(item.id) && !isSuppressedByTombstone(item.id)) {
      const prev = incomingMap.get(trimId34(item.id));
      incomingMap.set(trimId34(item.id), prev ? mergeLessonRecordMonotonically(prev, item, mode) : item);
    }
  }

  const seen = new Set<string>();
  const merged: Lesson[] = [];

  for (const existing of safeExisting) {
    if (!existing || !trimId34(existing.id) || isSuppressedByTombstone(existing.id)) continue;
    if (seen.has(trimId34(existing.id))) continue;
    seen.add(trimId34(existing.id));

    const inc = incomingMap.get(trimId34(existing.id));
    if (inc) {
      merged.push(mergeLessonRecordMonotonically(existing, inc, mode));
    } else {
      // Preserve historical / off-window / unmentioned lessons in storage
      merged.push(existing);
    }
  }

  for (const [id, inc] of incomingMap.entries()) {
    if (!seen.has(id)) {
      seen.add(id);
      merged.push(inc);
    }
  }

  return merged;
}

/**
 * Filters lessons to the active RAM window while deduplicating ONLY exact same-slot
 * collisions (normalized groupId + date + non-empty time). Distinct times on the same
 * date are ALWAYS preserved, and `completed` strictly outranks `cancelled`/`scheduled`.
 */
export function filterActiveLessonsList(
  raw: Lesson[],
  students: Student[],
  groups: Group[],
  referenceDate: Date = new Date()
): Lesson[] {
  const sixtyDaysAgo = new Date(referenceDate.getTime());
  sixtyDaysAgo.setDate(sixtyDaysAgo.getDate() - 60);
  const cutoffStr = formatLocalDate(sixtyDaysAgo);

  const oneYearAgo = new Date(referenceDate.getTime());
  oneYearAgo.setDate(oneYearAgo.getDate() - 365);
  const maxCutoffStr = formatLocalDate(oneYearAgo);

  const filtered = (Array.isArray(raw) ? raw : []).filter((l) =>
    shouldRetainLessonInActiveWindow(l, cutoffStr, maxCutoffStr, students, groups)
  );

  const getSlotKey = (lesson: Lesson): string | null => {
    if (!trimId34(lesson.groupId) || trimId34(lesson.groupId) === 'quick_group') return null; // R34 padded
    const normDate = normalizeDateToISO(lesson.date) || (lesson.date || '').trim();
    const normTime = normalizeTime(lesson.time);
    // Only collapse lessons that share the EXACT same group, normalized date, AND non-empty normalized time.
    // Distinct times (or untimed distinct records) must NEVER be collapsed into each other.
    if (!normDate || !normTime) return null;
    return `${trimId34(lesson.groupId)}_${normDate}_${normTime}`; // R34
  };

  const bestBySlot = new Map<string, Lesson>();
  for (const lesson of filtered) {
    if (!lesson || !trimId34(lesson.id)) continue; // R34
    const key = getSlotKey(lesson);
    if (!key) continue;
    const existingBest = bestBySlot.get(key);
    if (!existingBest) {
      bestBySlot.set(key, lesson);
    } else {
      bestBySlot.set(key, pickAuthoritativeLesson(existingBest, lesson).survivor as Lesson);
    }
  }

  const seenIds = new Set<string>();
  const result: Lesson[] = [];
  for (const lesson of filtered) {
    if (!lesson || !trimId34(lesson.id) || seenIds.has(trimId34(lesson.id))) continue; // R34 padded dup
    const key = getSlotKey(lesson);
    if (key) {
      const winner = bestBySlot.get(key);
      if (!winner || trimId34(winner.id) !== trimId34(lesson.id)) continue;
      seenIds.add(trimId34(winner.id));
      result.push(winner);
      continue;
    }
    seenIds.add(trimId34(lesson.id));
    result.push(lesson);
  }

  return result;
}

export interface LessonStorageAdapter {
  getItem: <T>(key: string) => Promise<T | null>;
  setItem: (key: string, value: any) => Promise<void>;
}

export interface LessonPersistenceControllerDeps {
  storage: LessonStorageAdapter;
  getGroups: () => Group[];
  getStudents: () => Student[];
  getPrunedLessonIds: () => Set<string>;
  wrapMutation: <T extends Record<string, any>>(item: T) => T;
  stampFieldTimestamps: <T extends Record<string, any>>(prev: T | undefined, next: T) => T;
  onActiveLessonsChanged?: (activeLessons: Lesson[], fullLessons: Lesson[]) => void;
}

/**
 * Shared production lesson persistence controller used directly by AppContext (and verified
 * end-to-end by integration tests). Guarantees serialized writes, monotonic merges,
 * zero cross-lesson completion regressions, and full metadata preservation across storage reloads.
 */
export function createLessonPersistenceController(deps: LessonPersistenceControllerDeps) {
  let fullLessons: Lesson[] = [];
  let queue: Promise<any> = Promise.resolve();

  // L-D2 (2026-12-08, lesson flip-back): same-id repeats keep the
  // AUTHORITATIVE copy (pickAuthoritativeLesson), not the last occurrence —
  // the same shared helper AppContext's updateFullLessonsStorage uses, so
  // the testable controller and the production path cannot drift apart.
  const dedupeStrictById = (list: Lesson[]): Lesson[] => deduplicateLessonsById(list);

  const enqueue = <T>(work: () => Promise<T>): Promise<T> => {
    const run = queue.then(work, work);
    // Keep queue alive even if a single operation throws so subsequent saves are never blocked
    queue = run.catch(() => {});
    return run;
  };

  const hydrateFromStorage = async (): Promise<{ full: Lesson[]; active: Lesson[] }> => {
    return enqueue(async () => {
      const saved = await deps.storage.getItem<Lesson[]>('dl_lessons');
      const raw = Array.isArray(saved) ? saved : [];
      const prunedIds = deps.getPrunedLessonIds();
      // M-G2 (2026-12-08, lesson flip-back): same rule as AppContext's
      // startup load — a tombstoned id is dropped ONLY while the stored
      // record is still prunable; a tombstoned-but-live lesson loads.
      const prunedTrimmed = new Set([...(prunedIds || [])].map((x) => trimId34(x))); // R34
      const filtered = raw.filter(
        (l) => l && trimId34(l.id) && !(prunedTrimmed.has(trimId34(l.id)) && isTombstonedLessonStillPrunable(l))
      );
      const { deduplicated } = deduplicateLessonList(dedupeStrictById(filtered), deps.getStudents());
      fullLessons = deduplicated;
      const active = filterActiveLessonsList(deduplicated, deps.getStudents(), deps.getGroups());
      deps.onActiveLessonsChanged?.(active, deduplicated);
      return { full: deduplicated, active };
    });
  };

  const updateFullLessons = async (
    updater: (allLessons: Lesson[]) => Lesson[],
    fallbackLessons: Lesson[] = []
  ): Promise<Lesson[]> => {
    return enqueue(async () => {
      const base =
        fullLessons.length > 0
          ? fullLessons
          : (await deps.storage.getItem<Lesson[]>('dl_lessons')) || fallbackLessons;
      const rawUpdated = updater(Array.isArray(base) ? base : []);
      const dedupedById = dedupeStrictById(rawUpdated);
      const { deduplicated } = deduplicateLessonList(dedupedById, deps.getStudents());
      fullLessons = deduplicated;
      const active = filterActiveLessonsList(deduplicated, deps.getStudents(), deps.getGroups());
      deps.onActiveLessonsChanged?.(active, deduplicated);
      await deps.storage.setItem('dl_lessons', deduplicated);
      return deduplicated;
    });
  };

  const syncActiveSnapshot = async (activeSnapshot: Lesson[]): Promise<Lesson[]> => {
    return enqueue(async () => {
      const persisted =
        fullLessons.length > 0
          ? fullLessons
          : (await deps.storage.getItem<Lesson[]>('dl_lessons')) || [];
      const merged = mergeLessonListsMonotonically(
        persisted,
        activeSnapshot,
        deps.getPrunedLessonIds(),
        'react_sync'
      );
      const { deduplicated } = deduplicateLessonList(dedupeStrictById(merged), deps.getStudents());
      fullLessons = deduplicated;
      await deps.storage.setItem('dl_lessons', deduplicated);
      return deduplicated;
    });
  };

  const reconcileCloudSnapshot = async (incomingCloudLessons: Lesson[]): Promise<Lesson[]> => {
    return enqueue(async () => {
      const persisted =
        fullLessons.length > 0
          ? fullLessons
          : (await deps.storage.getItem<Lesson[]>('dl_lessons')) || [];
      const merged = mergeLessonListsMonotonically(
        persisted,
        incomingCloudLessons,
        deps.getPrunedLessonIds(),
        'cloud_sync'
      );
      const { deduplicated } = deduplicateLessonList(dedupeStrictById(merged), deps.getStudents());
      fullLessons = deduplicated;
      const active = filterActiveLessonsList(deduplicated, deps.getStudents(), deps.getGroups());
      deps.onActiveLessonsChanged?.(active, deduplicated);
      await deps.storage.setItem('dl_lessons', deduplicated);
      return deduplicated;
    });
  };

  const saveLessonReport = async (params: {
    lessonId: string;
    report: LessonReport;
    packageCount?: number;
    sessionNumber?: number;
    lessonSnapshot?: Lesson;
    extraLessonUpdates?: Partial<Lesson>;
  }): Promise<{ lessons: Lesson[]; completedLesson?: Lesson }> => {
    let completedLesson: Lesson | undefined;
    const nextLessons = await updateFullLessons((allLessons) => {
      const groups = deps.getGroups();
      const students = deps.getStudents();
      const targetLesson =
        allLessons.find((l) => l.id === params.lessonId) || params.lessonSnapshot;
      if (!targetLesson) return allLessons;

      const targetGroup = groups.find(
        (g) =>
          g.id === targetLesson.groupId ||
          (g.name &&
            targetLesson.groupId &&
            g.name.trim().toLowerCase() === targetLesson.groupId.trim().toLowerCase())
      );
      const targetStudentObj = students.find(
        (s) =>
          (targetLesson.studentId && s.id === targetLesson.studentId) ||
          (targetLesson.studentName && s.name === targetLesson.studentName)
      );

      const cycleRes = resolveLessonCycleNumber(targetLesson, allLessons, {
        group: targetGroup,
        student: targetStudentObj,
        students
      });
      const isPerLesson = cycleRes.isPerLesson;
      // UNIFIED numbering (2026-12-11): completing a lesson keeps its STORED
      // number; the engine is only the fallback when it has none.
      const finalSessionNumber = isPerLesson
        ? 1
        : params.sessionNumber !== undefined && params.sessionNumber > 0
        ? params.sessionNumber
        : getLessonSessionNumber(targetLesson, allLessons, {
          group: targetGroup,
          student: targetStudentObj,
          students
        });
      const updatedTotalSessions = isPerLesson
        ? 1
        : targetGroup?.sessionCount || params.packageCount || cycleRes.totalCycleSessions || 4;

      const normalizedPayments = normalizeStudentPaymentsForLesson(
        params.report.studentPayments as any,
        students,
        // F-P2-10: never invent a 200 EGP fee for a lesson with no price.
        targetLesson.amountDue ?? 0
      );

      const extraUpdates = params.extraLessonUpdates || {};
      const safeExtraUpdates: Partial<Lesson> = { ...extraUpdates };
      if (safeExtraUpdates.studentPayments) {
        const normalizedExtra = normalizeStudentPaymentsForLesson(
          safeExtraUpdates.studentPayments as any,
          students,
          // F-P2-10: never invent a 200 EGP fee for a lesson with no price.
          targetLesson.amountDue ?? 0
        );
        if (normalizedExtra) {
          safeExtraUpdates.studentPayments = normalizedExtra;
        } else {
          delete safeExtraUpdates.studentPayments;
        }
      }

      const buildCompleted = (base: Lesson): Lesson => {
        const mutated = deps.wrapMutation({
          ...base,
          ...safeExtraUpdates,
          status: 'completed' as LessonStatus,
          isAutoGenerated: false,
          sessionNumber: finalSessionNumber,
          totalSessionsInPackage: updatedTotalSessions,
          topic: params.report.arabicTopicsExplained || params.report.teacherNotes || (base as any).topic,
          paymentStatus:
            params.report.paymentStatus !== undefined
              ? params.report.paymentStatus
              : base.paymentStatus || 'pending',
          amountPaid:
            params.report.amountPaid !== undefined
              ? params.report.amountPaid
              : base.amountPaid ?? 0,
          recordingLink:
            safeExtraUpdates.recordingLink !== undefined
              ? safeExtraUpdates.recordingLink
              : params.report.recordingLink !== undefined
              ? params.report.recordingLink
              : base.recordingLink,
          recordingLink2:
            safeExtraUpdates.recordingLink2 !== undefined
              ? safeExtraUpdates.recordingLink2
              : params.report.recordingLink2 !== undefined
              ? params.report.recordingLink2
              : base.recordingLink2,
          studentPayments: normalizedPayments || safeExtraUpdates.studentPayments || base.studentPayments,
          report: params.report
        } as Lesson);
        return deps.stampFieldTimestamps(base, mutated);
      };

      let found = false;
      const updated = allLessons.map((l) => {
        if (l.id === params.lessonId) {
          found = true;
          completedLesson = buildCompleted(l);
          return completedLesson;
        }
        return l;
      });

      const withCompleted = !found
        ? (() => {
            completedLesson = buildCompleted(targetLesson);
            return [completedLesson, ...updated];
          })()
        : updated;

      const sequenceChanged =
        !found ||
        targetLesson.sessionNumber !== finalSessionNumber ||
        targetLesson.totalSessionsInPackage !== updatedTotalSessions;

      if (!sequenceChanged) {
        return withCompleted;
      }

      return resequenceScheduledLessonsAfterChange(withCompleted, completedLesson, {
        group: targetGroup,
        student: targetStudentObj,
        students,
        wrapMutation: deps.wrapMutation
      });
    });

    return { lessons: nextLessons, completedLesson };
  };

  const updateLesson = async (params: {
    lessonId: string;
    updates: Partial<Lesson>;
    lessonSnapshot?: Lesson;
  }): Promise<Lesson[]> => {
    return updateFullLessons((allLessons) => {
      const groups = deps.getGroups();
      const students = deps.getStudents();
      const sanitizedUpdates: Partial<Lesson> = { ...params.updates };
      if (sanitizedUpdates.studentPayments) {
        const normalized = normalizeStudentPaymentsForLesson(
          sanitizedUpdates.studentPayments as any,
          students
        );
        if (normalized) {
          sanitizedUpdates.studentPayments = normalized;
        } else {
          delete sanitizedUpdates.studentPayments;
        }
      }

      let found = false;
      let targetItem: Lesson | undefined;
      let previousStatus: LessonStatus | undefined;
      let previousDate: string | undefined;
      let previousTime: string | undefined;
      let previousGroupId: string | undefined;
      let previousGroupName: string | undefined;

      // Review21: twin of AppContext CROSS165-X1 — value-blind
      // explicit-edit flipped an auto series lesson to manual on a
      // no-op date/time/status write; a series move
      // (isAutoGenerated:true) is not a manual reschedule either.
      const isSeriesMove = trueFlag34(sanitizedUpdates.isAutoGenerated); // R34 'true'
      // CROSS A: format-variant same value ('19.12.2026' vs ISO,
      // '5:00:00 PM' vs '17:00') is still a no-op, not a manual move.
      const sameDateValue = (a?: string, b?: string) =>
        (normalizeDateToISO(a || '') || a || '') === (normalizeDateToISO(b || '') || b || '');
      const sameTimeValue = (a?: string, b?: string) =>
        (normalizeTime(a) || a || '') === (normalizeTime(b) || b || '');
      const dateChanged = (prevDate?: string) =>
        sanitizedUpdates.date !== undefined && !sameDateValue(sanitizedUpdates.date, prevDate);
      const timeChanged = (prevTime?: string) =>
        sanitizedUpdates.time !== undefined && !sameTimeValue(sanitizedUpdates.time, prevTime);
      const isExplicitFieldEditFor = (prev: Lesson) =>
        !isSeriesMove && (
        (sanitizedUpdates.status !== undefined && tok34(sanitizedUpdates.status) !== tok34(prev.status)) || // R34 variant no-op
        dateChanged(prev.date) ||
        timeChanged(prev.time) ||
        sanitizedUpdates.report !== undefined);

      let updated = allLessons.map((l) => {
        if (l.id === params.lessonId) {
          found = true;
          previousStatus = l.status;
          previousDate = l.date;
          previousTime = l.time;
          previousGroupId = l.groupId;
          previousGroupName = l.groupName;
          // Team10 replacement: completed cannot be cancelled via
          // the generic update (see AppContext twin).
          const effectiveUpdates = tok34(l.status) === 'completed' && tok34(sanitizedUpdates.status) === 'cancelled' // R34
            ? { ...sanitizedUpdates, status: undefined } : sanitizedUpdates;
          const nextRaw = {
            ...l,
            ...effectiveUpdates,
            ...(isExplicitFieldEditFor(l) ? { isAutoGenerated: false } : {})
          } as Lesson;
          const mutated = deps.stampFieldTimestamps(l, deps.wrapMutation(nextRaw));
          targetItem = mutated;
          return mutated;
        }
        return l;
      });

      if (!found && params.lessonSnapshot) {
        const base = params.lessonSnapshot;
        previousStatus = base.status;
        previousDate = base.date;
        previousTime = base.time;
        previousGroupId = base.groupId;
        previousGroupName = base.groupName;
        const effectiveUpdates = tok34(base.status) === 'completed' && tok34(sanitizedUpdates.status) === 'cancelled' // R34
          ? { ...sanitizedUpdates, status: undefined } : sanitizedUpdates;
        const nextRaw = {
          ...base,
          ...effectiveUpdates,
          ...(isExplicitFieldEditFor(base) ? { isAutoGenerated: false } : {})
        } as Lesson;
        const mutated = deps.stampFieldTimestamps(base, deps.wrapMutation(nextRaw));
        targetItem = mutated;
        updated = [mutated, ...updated];
      }

      // Review21: twin of AppContext S7-1 — moving a projected
      // l_auto_ lesson off its slot must tombstone that slot or the
      // projector recreates it beside the moved lesson.
      if (
        !isSeriesMove && targetItem && previousDate && previousTime &&
        params.lessonId.startsWith('l_auto_') &&
        (dateChanged(previousDate) || timeChanged(previousTime)) &&
        !updated.some(l => isGoneLessonRow(l) && trimId34(l.groupId) === trimId34(targetItem!.groupId) // R34
          && sameDateValue(l.date, previousDate) && sameTimeValue(l.time, previousTime))
      ) {
        updated = [deps.wrapMutation({
          ...targetItem,
          id: `${params.lessonId}__slot_tombstone`,
          date: previousDate,
          time: previousTime,
          status: 'scheduled' as LessonStatus,
          isAutoGenerated: true,
          deleted: true,
          report: undefined,
          studentPayments: undefined,
          amountPaid: 0,
        } as Lesson), ...updated];
      }

      const effectiveStatusUpdate = tok34(previousStatus) === 'completed' && tok34(sanitizedUpdates.status) === 'cancelled' // R34
        ? undefined : (sanitizedUpdates.status === undefined ? undefined : tok34(sanitizedUpdates.status));
      const requiresResequence =
        effectiveStatusUpdate === 'cancelled' ||
        (tok34(previousStatus) === 'cancelled' && Boolean(effectiveStatusUpdate)) || // R34
        dateChanged(previousDate) ||
        timeChanged(previousTime) ||
        sanitizedUpdates.groupId !== undefined ||
        sanitizedUpdates.studentId !== undefined;

      if (requiresResequence && targetItem) {
        if (sanitizedUpdates.groupId !== undefined && previousGroupId && sanitizedUpdates.groupId !== previousGroupId) {
          const prevGrp = groups.find(
            (g) => g.id === previousGroupId || (previousGroupName && g.name === previousGroupName)
          );
          const cancelGroupMovePivot = tok34(previousStatus) !== 'cancelled' // R34
            && effectiveStatusUpdate === 'cancelled' && targetItem
            ? { ...targetItem, groupId: previousGroupId, groupName: previousGroupName, date: previousDate || targetItem.date, time: previousTime || targetItem.time }
            : null;
          updated = resequenceScheduledLessonsAfterChange(
            updated,
            cancelGroupMovePivot || { groupId: previousGroupId, groupName: prevGrp?.name || previousGroupName },
            { group: prevGrp, students, wrapMutation: deps.wrapMutation }
          );
        }
        const grp = groups.find(
          (g) =>
            (targetItem?.groupId && g.id === targetItem.groupId) ||
            (targetItem?.groupName && g.name === targetItem.groupName)
        );
        const st = students.find(
          (s) =>
            (targetItem?.studentId && s.id === targetItem.studentId) ||
            (targetItem?.studentName && s.name === targetItem.studentName)
        );
        // CANCEL COMPACTION inverse (2026-12-11): re-activating a cancelled
        // lesson (un-cancel) takes its old number back and shifts the tail
        // back UP by one. A plain reschedule / group move never passes this.
        const isUncancel =
          tok34(previousStatus) === 'cancelled' && // R34
          Boolean(effectiveStatusUpdate) &&
          effectiveStatusUpdate !== 'cancelled';
        // Team10 2026-12-21: cancel+move compacts from the ORIGINAL
        // slot, not the moved row's new position (see AppContext).
        const isCancelMove =
          tok34(previousStatus) !== 'cancelled' && // R34
          effectiveStatusUpdate === 'cancelled' &&
          (dateChanged(previousDate) || timeChanged(previousTime)) &&
          Boolean(previousDate);
        const resequencePivot = isCancelMove
          ? { ...targetItem, date: previousDate!, time: previousTime || targetItem.time }
          : targetItem;
        updated = resequenceScheduledLessonsAfterChange(updated, resequencePivot, {
          group: grp,
          student: st,
          students,
          wrapMutation: deps.wrapMutation,
          uncancelShiftUp: isUncancel,
          suppressCancelCompaction: (tok34(previousStatus) === 'cancelled' // R34
            && (!effectiveStatusUpdate || effectiveStatusUpdate === 'cancelled'))
            || (tok34(previousStatus) !== 'cancelled' && effectiveStatusUpdate === 'cancelled'
              && sanitizedUpdates.groupId !== undefined && Boolean(previousGroupId)
              && sanitizedUpdates.groupId !== previousGroupId)
        });
      }

      return updated;
    });
  };

  return {
    getFullLessons: () => fullLessons,
    setInitialFullLessons: (list: Lesson[]) => {
      fullLessons = Array.isArray(list) ? list : [];
    },
    hydrateFromStorage,
    updateFullLessons,
    syncActiveSnapshot,
    reconcileCloudSnapshot,
    saveLessonReport,
    updateLesson
  };
}
