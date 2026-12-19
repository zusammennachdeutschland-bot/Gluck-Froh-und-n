import { Lesson, Group, Student, PaymentRecord, FinanceTransaction, PurgedRecordTombstone } from '../types';
import { calculateDuePaymentCycles } from '../utils/paymentUtils';
import { isGroupPerLesson, normalizeTime, lessonCarriesTeacherData } from '../utils/lessonUtils';
import { normalizeDateToISO } from '../utils/timeUtils';
import { calculateStudentDueBannerTotals } from './financeService';
import { storage } from './storageService';

export const PRUNED_LESSON_IDS_KEY = 'gluck_pruned_lesson_ids';
/**
 * N26 (review 2026-12-07): the storage-service key for the same
 * tombstone set. performBackup reads this key through the storage
 * service (IndexedDB-first) and importBackupFile writes it the same way,
 * so this is the canonical key — the legacy localStorage key above is
 * kept as a read fallback and a synchronous mirror.
 */
export const PRUNED_LESSON_IDS_STORAGE_KEY = 'dl_pruned_lesson_ids';
export const PRUNED_LESSONS_BACKUP_KEY = 'gluck_pruned_lessons_archive';
export const LAST_CLEANUP_DATE_KEY = 'gluck_last_auto_cleanup_date';
export const FUTURE_TOMBSTONE_REPAIR_FLAG_KEY = 'dl_future_tombstone_repair_v2';
export const FUTURE_TOMBSTONE_REPAIR_REPORT_KEY = 'dl_future_tombstone_repair_report_v2';

export interface PrunedTombstoneRepairReport {
  repairedAt: string;
  todayStr: string;
  removedCount: number;
  keptCount: number;
  removedIds: string[];
  keptFutureIds: string[];
  keptDeletedOrCancelledIds: string[];
  uncertainReviewIds: string[];
  keptHistoricalIdsCount: number;
}

export interface LessonCleanupAnalysis {
  totalLessons: number;
  // Historical
  historicalEligibleToPrune: Lesson[];
  historicalProtectedCount: number;
  // Historical lessons kept ONLY because they feed the parent portal (P2-24)
  historicalProtectedByReportCount: number;
  // Lessons with no (or no parseable) date — protected, never pruned (L5)
  datelessProtectedCount: number;
  // Future
  futureBloatToPrune: Lesson[];
  futureProtectedCount: number;
  // Totals
  totalToPrune: number;
  totalRemaining: number;
  // Invariant verification
  preTotalRevenue: number;
  postTotalRevenue: number;
  preTotalPayments: number;
  postTotalPayments: number;
  preUnpaidBalancesTotal: number;
  postUnpaidBalancesTotal: number;
  financialInvarianceVerified: boolean;
  thirtyDaysAgoStr: string;
  fourteenDaysAheadStr: string;
}

export interface LessonCleanupResult {
  cleanedLessons: Lesson[];
  prunedLessons: Lesson[];
  prunedCount: number;
  backupArchiveKey: string;
}

/**
 * Helper to format a local Date to YYYY-MM-DD
 */
export function formatLocalDateStr(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function readPrunedIdsFromLocalStorageKey(key: string): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return new Set(Array.isArray(arr) ? arr.filter((id) => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}

/**
 * Get the set of IDs that have been explicitly pruned so they are never re-imported or resurrected.
 * N26 (review 2026-12-07): the tombstones used to live in two stores
 * that diverged — cleanup wrote only raw localStorage
 * (gluck_pruned_lesson_ids) while performBackup read the same key through
 * the storage service (dl_pruned_lesson_ids, IndexedDB-first), so backups
 * silently carried the stale set once an import had written a non-empty
 * IndexedDB copy. Readers stay synchronous (the call sites are sync),
 * so this unions both localStorage copies: the storage-service key
 * (which storage.setItem mirrors to localStorage) and the legacy key.
 */
// R20-sync15: in-memory copy of the tombstone set. When localStorage is
// full both LS mirrors silently fail and only the IndexedDB write lands,
// but sync readers only read LS — new ids were invisible and a caller
// re-reading + re-persisting wrote the OLD set over the queued IDB copy.
// Writers update memory first; readers union it; a one-shot async
// hydration merges the IndexedDB copy into memory after boot.
let memoryPrunedIds: Set<string> | null = null;
let prunedHydrationStarted = false;
export function hydratePrunedLessonIds(): Promise<Set<string>> {
  if (!prunedHydrationStarted) {
    prunedHydrationStarted = true;
    return storage.getItem(PRUNED_LESSON_IDS_STORAGE_KEY)
      .then((v: any) => {
        const arr = typeof v === 'string' ? (() => { try { return JSON.parse(v); } catch { return []; } })() : v;
        if (Array.isArray(arr)) {
          if (!memoryPrunedIds) memoryPrunedIds = new Set();
          for (const id of arr) if (typeof id === 'string') memoryPrunedIds.add(id);
        }
        return getPrunedLessonIds();
      })
      .catch(() => getPrunedLessonIds());
  }
  return Promise.resolve(getPrunedLessonIds());
}
export function getPrunedLessonIds(): Set<string> {
  if (typeof window === 'undefined') return new Set(memoryPrunedIds ?? []);
  if (!prunedHydrationStarted) void hydratePrunedLessonIds();
  const merged = new Set<string>(memoryPrunedIds ?? []);
  for (const id of readPrunedIdsFromLocalStorageKey(PRUNED_LESSON_IDS_STORAGE_KEY)) merged.add(id);
  for (const id of readPrunedIdsFromLocalStorageKey(PRUNED_LESSON_IDS_KEY)) merged.add(id);
  return merged;
}

/**
 * Single write path for the tombstone set: synchronous localStorage
 * writes first (synchronous readers must see the new ids immediately),
 * then the durable IndexedDB copy through the storage service so
 * performBackup (IndexedDB-first) and the legacy localStorage readers
 * can never diverge again. The storage write is fire-and-forget — the
 * localStorage mirrors are already durable for this tick.
 */
function writePrunedLessonIds(next: Set<string>): void {
  // R20-sync15: memory first — sync readers see the new set even when
  // every localStorage mirror throws quota.
  memoryPrunedIds = new Set(next);
  const arr = Array.from(next);
  try {
    localStorage.setItem(PRUNED_LESSON_IDS_STORAGE_KEY, JSON.stringify(arr));
  } catch {
    // Ignore storage quota — the IndexedDB write below may still land.
  }
  try {
    localStorage.setItem(PRUNED_LESSON_IDS_KEY, JSON.stringify(arr));
  } catch {
    // Ignore storage quota
  }
  try {
    void storage.setItem(PRUNED_LESSON_IDS_STORAGE_KEY, arr).catch(() => {});
  } catch {
    // Ignore storage errors — the localStorage mirrors already hold the set.
  }
}

/**
 * S1 (sixth-pass 2026-12-07): pruned-lesson tombstones travel inside the
 * singleton settings record, which is only re-sent when its timestamp /
 * revision bumps. Adding tombstones used to touch no React state, so the
 * settings memo never recomputed and the peer never learned about the
 * cleanup. Writers below dispatch `gluck-pruned-lessons-changed` — but
 * ONLY when the set actually changed, so applying an already-known set
 * received over P2P does not re-bump the revision and ping-pong the
 * record back forever. AppContext listens and bumps the settings
 * timestamp + sync revision + the memo version counter.
 */
export const PRUNED_LESSON_IDS_CHANGED_EVENT = 'gluck-pruned-lessons-changed';

function dispatchPrunedLessonIdsChanged(): void {
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent(PRUNED_LESSON_IDS_CHANGED_EVENT));
    }
  } catch {
    // Ignore — the tombstones themselves are already written.
  }
}

/**
 * Add IDs to the pruned tombstone set.
 */
export function addPrunedLessonIds(ids: string[]): void {
  if (typeof window === 'undefined' || ids.length === 0) return;
  const current = getPrunedLessonIds();
  const beforeSize = current.size;
  ids.forEach((id) => current.add(id));
  if (current.size === beforeSize) return;
  writePrunedLessonIds(current);
  dispatchPrunedLessonIdsChanged();
}

export function setPrunedLessonIds(ids: Iterable<string>): void {
  if (typeof window === 'undefined') return;
  const unique = new Set(Array.from(ids).filter(Boolean));
  const current = getPrunedLessonIds();
  if (current.size === unique.size && Array.from(unique).every((id) => current.has(id))) return;
  writePrunedLessonIds(unique);
  dispatchPrunedLessonIdsChanged();
}

/**
 * M-G2 (2026-12-08, lesson flip-back): the SAME root cause as the merge
 * drop, on the restart path. The startup load filtered EVERY tombstoned id
 * out of storage, so a save/cancel of a live lesson whose id the cleanup
 * had tombstoned as future bloat vanished again at the next launch — after
 * reopen the lesson came back empty ("فاضية", "ملهاش بيانات"). A tombstone
 * is only valid while the stored record still looks like what the cleanup
 * pruned; the cleanup's own criteria are time- and state-dependent, but
 * the tombstone is permanent and id-based. This predicate re-evaluates the
 * record against the SAME criteria analyzeLessonCleanup uses, so a
 * tombstoned record is dropped at load ONLY while it is still prunable:
 *  - still future bloat: date > today+14, l_auto_, scheduled, unmodified
 *    (no report, no studentPayments, no user content);
 *  - still settled history: date < today-30, completed, no portal-feeding
 *    report (a transient reload of a settled record is re-pruned by the
 *    next cleanup run anyway — the settled check itself is skipped here;
 *    the load sites do not have the payment data handy);
 *  - a deleted record stays dead.
 * Everything else is LIVE — a terminal status (completed/cancelled), a
 * report, payments, user content, a dateless record (L5: protected from
 * pruning), or a date inside the live window — and must LOAD, because the
 * teacher's work on a lesson whose date has arrived is not bloat. The
 * tombstone itself is NOT removed here (a genuinely deleted lesson must
 * stay tombstoned); the record simply survives the load, and the next
 * cleanup re-prunes it if it is still prunable.
 */
export function isTombstonedLessonStillPrunable(
  lesson: Lesson,
  referenceDate: Date = new Date()
): boolean {
  if (!lesson || !lesson.id) return true;
  if (lesson.deleted) return true;
  // Review21: regex alone accepted impossible dates (2026-02-31,
  // 2026-13-01) and string comparison then pruned them as future/
  // historical. Only a real calendar date places a lesson in a window.
  const dateStr = normalizeDateToISO(typeof lesson.date === 'string' ? lesson.date : '');
  if (!dateStr) return false;
  const today = new Date(referenceDate);
  const fourteenDaysAhead = new Date(today);
  fourteenDaysAhead.setDate(today.getDate() + 14);
  const fourteenDaysAheadStr = formatLocalDateStr(fourteenDaysAhead);
  const thirtyDaysAgo = new Date(today);
  thirtyDaysAgo.setDate(today.getDate() - 30);
  const thirtyDaysAgoStr = formatLocalDateStr(thirtyDaysAgo);
  // Still future bloat (same test as analyzeLessonCleanup's future branch).
  if (dateStr > fourteenDaysAheadStr && isPrunableFutureBloatLesson(lesson)) {
    return true;
  }
  // Still settled history (same test as analyzeLessonCleanup's historical
  // branch, minus the fully-settled check — see the doc comment above).
  // Pass11 cleanup audit: a restored lesson or one carrying user
  // content (notes/recording/homework) is not still-prunable.
  if (
    dateStr < thirtyDaysAgoStr &&
    lesson.status === 'completed' &&
    !(lesson as any).restoredAt &&
    !hasLessonUserContent(lesson)
  ) {
    return true;
  }
  return false;
}

/**
 * Extracts `{ groupId, date, time }` from an auto-generated lesson ID (`l_auto_<groupId>_<YYYY-MM-DD>_<HHMM>`).
 */
export function extractAutoLessonMetaFromId(id: string): { groupId: string; date: string; time: string } | null {
  if (!id || typeof id !== 'string' || !id.startsWith('l_auto_')) return null;
  const match = id.match(/^l_auto_(.+)_(\d{4}-\d{2}-\d{2})_(\d{3,4})$/);
  if (!match) return null;
  const rawTime = match[3].padStart(4, '0');
  const normTime = `${rawTime.slice(0, 2)}:${rawTime.slice(2, 4)}`;
  // CROSS A: an impossible date/time encoded in the id (2027-02-31,
  // 9999) is unparseable provenance — callers keep the tombstone for
  // review instead of string-comparing it into a window.
  if (normalizeDateToISO(match[2]) !== match[2]
    || Number(rawTime.slice(0, 2)) > 23 || Number(rawTime.slice(2, 4)) > 59) return null;
  return {
    groupId: match[1],
    date: match[2],
    time: normTime
  };
}

/**
 * Extracts YYYY-MM-DD date from an auto-generated lesson ID (`l_auto_<groupId>_<YYYY-MM-DD>_<HHMM>`).
 */
export function extractDateFromAutoLessonId(id: string): string | null {
  return extractAutoLessonMetaFromId(id)?.date || null;
}

export interface TombstoneRepairOptions {
  storedLessons: Lesson[];
  recentlyDeletedLessons?: Array<{ item?: Lesson } | Lesson>;
  purgedRecords?: Array<Partial<PurgedRecordTombstone>>;
  prunedArchiveLessons?: Lesson[];
  dismissedLessonIds?: string[];
  todayStr?: string;
  forceRun?: boolean;
}

/**
 * Safe repair for future `l_auto_` tombstones added by the 14-day cleanup.
 * Relies on ALL authoritative deletion/cancellation stores (`storedLessons`, `recentlyDeletedLessons`,
 * `purgedRecords`, `dismissedLessonIds`) AND positive cleanup provenance (`prunedArchiveLessons`):
 * - Never un-tombstones any ID for dates before `todayStr`.
 * - Keeps the tombstone if the ID OR its normalized `(groupId, date, time)` slot is deleted, cancelled,
 *   dismissed, or purged in ANY authoritative store.
 * - Removes a future `l_auto_` tombstone ONLY when NOT deleted/cancelled/purged AND positive provenance
 *   confirms in `prunedArchiveLessons` that it was pruned as an unmodified future `scheduled` auto-lesson.
 * - If provenance is uncertain (not proven to be cleanup bloat), KEEPS the tombstone and lists it in
 *   `uncertainReviewIds` for explicit review rather than risking resurrecting a user-deleted lesson.
 */
export function repairFutureAutoLessonTombstones(options: TombstoneRepairOptions): PrunedTombstoneRepairReport {
  const todayStr = options.todayStr || formatLocalDateStr(new Date());
  const currentTombstones = getPrunedLessonIds();

  if (typeof window !== 'undefined' && !options.forceRun) {
    try {
      const alreadyDone = localStorage.getItem(FUTURE_TOMBSTONE_REPAIR_FLAG_KEY);
      if (alreadyDone === 'true') {
        const cachedReportRaw = localStorage.getItem(FUTURE_TOMBSTONE_REPAIR_REPORT_KEY);
        if (cachedReportRaw) {
          return JSON.parse(cachedReportRaw);
        }
      }
    } catch {
      // Proceed with repair
    }
  }

  const intentionallyDeletedOrCancelledIds = new Set<string>();
  const intentionallyDeletedOrCancelledSlots = new Set<string>();
  const purgedGroupIds = new Set<string>();

  const registerBlockedLesson = (l?: Partial<Lesson> | null, forceDeleted: boolean = false) => {
    if (!l) return;
    const isBlocked = forceDeleted || l.deleted === true || l.status === 'cancelled';
    if (!isBlocked) return;
    if (l.id) {
      intentionallyDeletedOrCancelledIds.add(l.id);
    }
    if (l.groupId && l.date && l.time) {
      const isoDate = normalizeDateToISO(l.date) || l.date.trim();
      const normTime = normalizeTime(l.time) || l.time.trim();
      if (isoDate && normTime) {
        intentionallyDeletedOrCancelledSlots.add(`${l.groupId}_${isoDate}_${normTime}`);
      }
    }
  };

  (options.storedLessons || []).forEach((l) => registerBlockedLesson(l, false));
  (options.recentlyDeletedLessons || []).forEach((entry: any) => {
    if (!entry) return;
    if (entry.item && typeof entry.item === 'object') {
      registerBlockedLesson(entry.item, true);
    } else if (entry.id || (entry.groupId && entry.date)) {
      registerBlockedLesson(entry, true);
    }
  });
  (options.purgedRecords || []).forEach((p) => {
    if (!p || !p.id) return;
    intentionallyDeletedOrCancelledIds.add(p.id);
    if (p.type === 'group') {
      purgedGroupIds.add(p.id);
    }
  });
  (options.dismissedLessonIds || []).forEach((id) => {
    if (id && typeof id === 'string') {
      intentionallyDeletedOrCancelledIds.add(id);
    }
  });

  // Positive provenance: IDs confirmed archived by cleanup as unmodified future `scheduled` auto-lessons
  const verifiedCleanupBloatIds = new Set<string>();
  (options.prunedArchiveLessons || []).forEach((archived) => {
    if (!archived || !archived.id || !archived.id.startsWith('l_auto_')) return;
    // Pass11 cleanup audit: provenance uses the SAME future-bloat
    // definition as the prune itself — a restored/manual/prepaid
    // archived row is not verified bloat.
    if (isPrunableFutureBloatLesson(archived)) {
      verifiedCleanupBloatIds.add(archived.id);
    }
  });

  const nextTombstones = new Set<string>();
  const removedIds: string[] = [];
  const keptFutureIds: string[] = [];
  const keptDeletedOrCancelledIds: string[] = [];
  const uncertainReviewIds: string[] = [];
  let keptHistoricalIdsCount = 0;

  currentTombstones.forEach((id) => {
    if (!id.startsWith('l_auto_')) {
      nextTombstones.add(id);
      keptHistoricalIdsCount++;
      return;
    }

    const meta = extractAutoLessonMetaFromId(id);
    if (!meta) {
      // Cannot parse date/slot with certainty -> keep deleted and list for review
      nextTombstones.add(id);
      keptFutureIds.push(id);
      uncertainReviewIds.push(id);
      return;
    }

    if (meta.date < todayStr) {
      // Never un-tombstone anything for dates before today
      nextTombstones.add(id);
      keptHistoricalIdsCount++;
      return;
    }

    // meta.date >= todayStr
    const slotKey = `${meta.groupId}_${meta.date}_${meta.time}`;
    const isConfirmedBlocked =
      intentionallyDeletedOrCancelledIds.has(id) ||
      purgedGroupIds.has(meta.groupId) ||
      intentionallyDeletedOrCancelledSlots.has(slotKey);

    if (isConfirmedBlocked) {
      nextTombstones.add(id);
      keptFutureIds.push(id);
      keptDeletedOrCancelledIds.push(id);
      return;
    }

    if (verifiedCleanupBloatIds.has(id)) {
      // Positively confirmed as future cleanup bloat and NOT deleted/cancelled/purged anywhere
      removedIds.push(id);
    } else {
      // Provenance is uncertain -> keep tombstone and expose for explicit review
      nextTombstones.add(id);
      keptFutureIds.push(id);
      uncertainReviewIds.push(id);
    }
  });

  setPrunedLessonIds(nextTombstones);

  const report: PrunedTombstoneRepairReport = {
    repairedAt: new Date().toISOString(),
    todayStr,
    removedCount: removedIds.length,
    keptCount: nextTombstones.size,
    removedIds,
    keptFutureIds,
    keptDeletedOrCancelledIds,
    uncertainReviewIds,
    keptHistoricalIdsCount
  };

  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(FUTURE_TOMBSTONE_REPAIR_FLAG_KEY, 'true');
      localStorage.setItem(FUTURE_TOMBSTONE_REPAIR_REPORT_KEY, JSON.stringify(report));
    } catch {
      // Ignore storage errors
    }
  }

  console.info(
    `[TombstoneRepair] Completed for >= ${todayStr}: removed=${report.removedCount}, kept=${report.keptCount} (confirmedBlocked=${keptDeletedOrCancelledIds.length}, uncertainReview=${uncertainReviewIds.length}, keptHistorical=${keptHistoricalIdsCount})`
  );

  return report;
}

/**
 * Loads all authoritative stores (`dl_lessons`, `dl_recently_deleted`, `gluck_pruned_lessons_archive`,
 * `dl_dismissed_dashboard_lessons`) from storage and merges them with any in-memory/incoming records
 * before running `repairFutureAutoLessonTombstones`.
 */
export async function repairFutureAutoLessonTombstonesFromStorage(
  options?: Partial<TombstoneRepairOptions>
): Promise<PrunedTombstoneRepairReport> {
  const [storedLessonsFromDb, storedRecentlyDeleted, storedPrunedArchive, storedDismissed] = await Promise.all([
    storage.getItem<Lesson[]>('dl_lessons').catch(() => null),
    storage.getItem<{ lessons?: any[]; purgedRecords?: PurgedRecordTombstone[] }>('dl_recently_deleted').catch(() => null),
    storage.getItem<Lesson[]>(PRUNED_LESSONS_BACKUP_KEY).catch(() => null),
    storage.getItem<string[]>('dl_dismissed_dashboard_lessons').catch(() => null)
  ]);

  const combinedStoredLessons: Lesson[] = [
    ...(Array.isArray(storedLessonsFromDb) ? storedLessonsFromDb : []),
    ...(Array.isArray(options?.storedLessons) ? options!.storedLessons : [])
  ];
  const combinedRecentlyDeleted = [
    ...(Array.isArray(storedRecentlyDeleted?.lessons) ? storedRecentlyDeleted!.lessons : []),
    ...(Array.isArray(options?.recentlyDeletedLessons) ? options!.recentlyDeletedLessons : [])
  ];
  const combinedPurgedRecords = [
    ...(Array.isArray(storedRecentlyDeleted?.purgedRecords) ? storedRecentlyDeleted!.purgedRecords : []),
    ...(Array.isArray(options?.purgedRecords) ? options!.purgedRecords : [])
  ];
  const combinedPrunedArchive: Lesson[] = [
    ...(Array.isArray(storedPrunedArchive) ? storedPrunedArchive : []),
    ...(Array.isArray(options?.prunedArchiveLessons) ? options!.prunedArchiveLessons : [])
  ];
  const combinedDismissed: string[] = [
    ...(Array.isArray(storedDismissed) ? storedDismissed : []),
    ...(Array.isArray(options?.dismissedLessonIds) ? options!.dismissedLessonIds : [])
  ];

  return repairFutureAutoLessonTombstones({
    storedLessons: combinedStoredLessons,
    recentlyDeletedLessons: combinedRecentlyDeleted,
    purgedRecords: combinedPurgedRecords,
    prunedArchiveLessons: combinedPrunedArchive,
    dismissedLessonIds: combinedDismissed,
    todayStr: options?.todayStr,
    forceRun: options?.forceRun
  });
}

/**
 * Checks if a historical lesson is strictly 100% paid and free of any student debts.
 * Requires explicit proof of settlement; never defaults to true when payment data is missing.
 */
export function isLessonFullySettled(
  lesson: Lesson,
  groups: Group[] = [],
  payments: PaymentRecord[] = []
): boolean {
  if (lesson.deleted) return true;

  // If explicitly pending or partial at lesson or report level, it is NOT settled
  if (lesson.paymentStatus === 'pending' || lesson.paymentStatus === 'partial') {
    return false;
  }
  const reportPaymentStatus = (lesson.report as any)?.paymentStatus;
  if (reportPaymentStatus === 'pending' || reportPaymentStatus === 'partial') {
    return false;
  }

  // If amountDue is greater than amountPaid, it's not settled
  if (typeof lesson.amountDue === 'number' && typeof lesson.amountPaid === 'number') {
    if (lesson.amountDue > 0 && lesson.amountPaid < lesson.amountDue && lesson.paymentStatus !== 'exempted') {
      return false;
    }
  }

  // Individual lesson check: only per-lesson individual lessons (or lessons explicitly covered by a paid PaymentRecord) are eligible
  const group = groups.find((g) => g.id === lesson.groupId);
  const isIndividualLesson =
    Boolean(lesson.studentId) ||
    Boolean((group as any)?.isIndividual);

  const isCoveredByPaidPaymentRecord =
    Array.isArray(payments) &&
    payments.some(
      (p) =>
        !p.deleted &&
        p.status === 'paid' &&
        Array.isArray(p.lessonIds) &&
        p.lessonIds.includes(lesson.id)
    );

  if (
    isIndividualLesson &&
    group &&
    !isGroupPerLesson(group) &&
    !isCoveredByPaidPaymentRecord
  ) {
    return false;
  }

  let hasExplicitSettlementProof = false;

  if (
    lesson.paymentStatus === 'paid' ||
    lesson.paymentStatus === 'exempted' ||
    reportPaymentStatus === 'paid' ||
    reportPaymentStatus === 'exempted' ||
    isCoveredByPaidPaymentRecord
  ) {
    hasExplicitSettlementProof = true;
  }

  if (
    typeof lesson.amountDue === 'number' &&
    lesson.amountDue > 0 &&
    typeof lesson.amountPaid === 'number' &&
    lesson.amountPaid >= lesson.amountDue
  ) {
    hasExplicitSettlementProof = true;
  }

  // Check studentPayments mapping if present
  if (lesson.studentPayments && typeof lesson.studentPayments === 'object') {
    const entries = Object.entries(lesson.studentPayments);
    if (entries.length > 0) {
      let allEntriesSettled = true;
      for (const [_, sp] of entries) {
        const status = (sp as any)?.paymentStatus || (sp as any)?.status;
        if (status === 'pending' || status === 'partial') {
          return false;
        }
        const due = Number((sp as any)?.amountDue ?? (sp as any)?.amount ?? 0);
        const paid = Number((sp as any)?.amountPaid ?? 0);
        if (due > 0 && paid < due && status !== 'exempted' && status !== 'paid') {
          return false;
        }
        const entrySettled =
          status === 'paid' ||
          status === 'exempted' ||
          (due > 0 && paid >= due);
        if (!entrySettled) {
          allEntriesSettled = false;
        }
      }
      if (allEntriesSettled) {
        hasExplicitSettlementProof = true;
      }
    }
  }

  // Check report.studentPayments if present
  if (lesson.report?.studentPayments && typeof lesson.report.studentPayments === 'object') {
    const entries = Object.entries(lesson.report.studentPayments);
    if (entries.length > 0) {
      let allEntriesSettled = true;
      for (const [_, sp] of entries) {
        const status = (sp as any)?.paymentStatus || (sp as any)?.status;
        if (status === 'pending' || status === 'partial') {
          return false;
        }
        const due = Number((sp as any)?.amountDue ?? (sp as any)?.amount ?? 0);
        const paid = Number((sp as any)?.amountPaid ?? 0);
        if (due > 0 && paid < due && status !== 'exempted' && status !== 'paid') {
          return false;
        }
        const entrySettled =
          status === 'paid' ||
          status === 'exempted' ||
          (due > 0 && paid >= due);
        if (!entrySettled) {
          allEntriesSettled = false;
        }
      }
      if (allEntriesSettled) {
        hasExplicitSettlementProof = true;
      }
    }
  }

  return hasExplicitSettlementProof;
}

/**
 * P2-24 (review 2026-12-02): does this lesson feed the parent portal?
 * The portal snapshot counts a lesson only when it carries a report —
 * attendance, homework, grades, recordings and "what was explained" all
 * live in `lesson.report` (see buildParentPortalSnapshotForStudent). A
 * lesson with a report must therefore never be pruned, or the portal's
 * attendance/history silently shrinks after 30 days. Mirrors the
 * publisher's truthy `l.report` gate, so even an (unusual) empty report
 * object protects the lesson. Lesson-level `attendance` is included too.
 */
export function hasPortalFeedingReport(lesson: Lesson): boolean {
  if (lesson.report) return true;
  const att = lesson.attendance;
  return Boolean(att && typeof att === 'object' && Object.keys(att).length > 0);
}

/**
 * L5 (review 2026-12-06): a future lesson the teacher already worked on —
 * attendance taken, a recording linked, homework set, or notes written —
 * is NOT bloat, even if it is auto-generated and still scheduled. Only a
 * pristine auto-generated lesson may be pruned from the future window.
 * (hasPortalFeedingReport covers report + attendance; the rest is here.)
 */
export function hasLessonUserContent(lesson: Lesson): boolean {
  if (hasPortalFeedingReport(lesson)) return true;
  if (lesson.recordingLink || lesson.recordingLink2) return true;
  if (lesson.grainMeta && typeof lesson.grainMeta === 'object' && Object.keys(lesson.grainMeta).length > 0) return true;
  if (lesson.homeworkTitle || lesson.homeworkDescription || lesson.homeworkFollowUpSentAt) return true;
  if (lesson.notes || lesson.quickNotes || lesson.whatWasTaught || lesson.topic) return true;
  return false;
}

/**
 * Pass11 cleanup audit — ONE future-bloat definition for the prune
 * (analyzeLessonCleanup), the load-time tombstone re-check
 * (isTombstonedLessonStillPrunable) and tombstone-repair provenance.
 * The old copies keyed only on the l_auto_ id prefix, so a manual
 * makeup / restored lesson keeping its auto id, a one-off single
 * lesson, and a PREPAID future lesson (paymentStatus/amountPaid —
 * not in hasLessonUserContent) were all pruned as bloat. Only a
 * pristine auto-generated scheduled lesson is bloat; legacy rows
 * with isAutoGenerated undefined keep the old id-based behaviour.
 * Date window is the caller's check.
 */
export function isPrunableFutureBloatLesson(lesson: Lesson): boolean {
  if (!lesson || lesson.deleted) return false;
  if ((lesson as any).restoredAt) return false;
  if (lesson.isAutoGenerated === false) return false;
  if (Number(lesson.totalSessionsInPackage) === 1) return false;
  if (!String(lesson.id || '').startsWith('l_auto_')) return false;
  if (lesson.status !== 'scheduled') return false;
  if (lesson.report && Object.keys(lesson.report).length > 0) return false;
  if (lesson.studentPayments && Object.keys(lesson.studentPayments).length > 0) return false;
  if (hasLessonUserContent(lesson)) return false;
  if (lessonCarriesTeacherData(lesson)) return false;
  return true;
}

/**
 * Analyzes the lessons collection according to the 30-day historical and 14-day future window rules,
 * running a full pre-check and post-check invariant audit on finances and student balances.
 */
export function analyzeLessonCleanup(
  lessons: Lesson[],
  groups: Group[],
  students: Student[],
  payments: PaymentRecord[],
  financeTransactions: FinanceTransaction[] = [],
  referenceDate: Date = new Date()
): LessonCleanupAnalysis {
  const today = new Date(referenceDate);

  // Historical threshold: 30 days ago
  const thirtyDaysAgo = new Date(today);
  thirtyDaysAgo.setDate(today.getDate() - 30);
  const thirtyDaysAgoStr = formatLocalDateStr(thirtyDaysAgo);

  // Future window threshold: 14 days ahead
  const fourteenDaysAhead = new Date(today);
  fourteenDaysAhead.setDate(today.getDate() + 14);
  const fourteenDaysAheadStr = formatLocalDateStr(fourteenDaysAhead);

  const historicalEligibleToPrune: Lesson[] = [];
  let historicalProtectedCount = 0;
  let historicalProtectedByReportCount = 0;
  let datelessProtectedCount = 0;

  const futureBloatToPrune: Lesson[] = [];
  let futureProtectedCount = 0;

  const activeStudents = (students || []).filter((s) => !s.deleted && s.status !== 'archived'); // Review21: deleted = archived rule

  // Pre-calculate student balances before cleanup using Glück's canonical due payment calculator
  let preUnpaidBalancesTotal = 0;
  let preCalcSucceeded = false;
  try {
    const dueCycles = calculateDuePaymentCycles(activeStudents, groups, lessons, payments);
    const banner = calculateStudentDueBannerTotals(dueCycles, payments);
    if (typeof banner?.totalAmountDueFromStudents === 'number' && Number.isFinite(banner.totalAmountDueFromStudents)) {
      preUnpaidBalancesTotal = banner.totalAmountDueFromStudents;
      preCalcSucceeded = true;
    }
  } catch (err) {
    console.error('Balance pre-calc error:', err);
    preCalcSucceeded = false;
  }

  // Pre-calculate revenue & payments
  const preTotalRevenue = financeTransactions
    .filter((tx) => !tx.deleted && tx.type === 'income')
    .reduce((sum, tx) => sum + (tx.amount || 0), 0);

  const preTotalPayments = payments
    .filter((p) => !p.deleted && (p.status === 'paid' || (p.amountPaid && p.amountPaid > 0)))
    .reduce((sum, p) => sum + (p.amountPaid || 0), 0);

  // Group lessons by criteria
  lessons.forEach((l) => {
    if (l.deleted) return;

    // Review21: normalize + validate the calendar date (see
    // isTombstonedLessonStillPrunable) — 2026-02-31 is dateless here.
    const lessonDate = normalizeDateToISO(typeof l.date === 'string' ? l.date : '');

    // L5: a lesson with no (or no parseable) date cannot be placed in any
    // window — the old string comparison sorted '' as "historical", so a
    // dateless lesson could be pruned as 30+ days old. Protect it.
    if (!lessonDate) {
      datelessProtectedCount++;
      return;
    }

    // 1. Future lessons beyond 14 days
    if (lessonDate > fourteenDaysAheadStr) {
      // Safe to prune ONLY if it is pristine future bloat (shared
      // definition: auto, scheduled, no report/payments/user
      // content/teacher data, not manual/restored/one-off/prepaid).
      if (isPrunableFutureBloatLesson(l)) {
        futureBloatToPrune.push(l);
      } else {
        futureProtectedCount++;
      }
      return;
    }

    // 2. Historical lessons older than 30 days
    if (lessonDate < thirtyDaysAgoStr) {
      // Safe to prune ONLY if completed AND 100% fully paid / settled
      const isCompleted = l.status === 'completed';
      const isFullySettled = isLessonFullySettled(l, groups, payments);

      if (isCompleted && isFullySettled) {
        // P2-24: a lesson that feeds the parent portal (report / attendance)
        // is NEVER pruned — otherwise the portal's attendance/history
        // silently shrinks after 30 days. Only a completed + settled lesson
        // with no report and no attendance is eligible.
        if (hasPortalFeedingReport(l)) {
          historicalProtectedCount++;
          historicalProtectedByReportCount++;
        } else if ((l as any).restoredAt || hasLessonUserContent(l)) {
          // Pass11 cleanup audit: explicitly restored history and
          // lessons carrying notes/recording/homework (no report)
          // are kept — pruning them defeats the restore / loses
          // the teacher's content.
          historicalProtectedCount++;
        } else {
          historicalEligibleToPrune.push(l);
        }
      } else {
        historicalProtectedCount++;
      }
      return;
    }

    // Within active window (-30 days to +14 days) -> Protected
    futureProtectedCount++;
  });

  const prunableIds = new Set([
    ...historicalEligibleToPrune.map((l) => l.id),
    ...futureBloatToPrune.map((l) => l.id)
  ]);

  const simulatedRemainingLessons = lessons.filter((l) => !prunableIds.has(l.id));

  // Post-calculate student balances on simulated remaining lessons
  let postUnpaidBalancesTotal = 0;
  let postCalcSucceeded = false;
  try {
    const postDueCycles = calculateDuePaymentCycles(activeStudents, groups, simulatedRemainingLessons, payments);
    const postBanner = calculateStudentDueBannerTotals(postDueCycles, payments);
    if (
      typeof postBanner?.totalAmountDueFromStudents === 'number' &&
      Number.isFinite(postBanner.totalAmountDueFromStudents)
    ) {
      postUnpaidBalancesTotal = postBanner.totalAmountDueFromStudents;
      postCalcSucceeded = true;
    }
  } catch (err) {
    console.error('Balance post-calc error:', err);
    postCalcSucceeded = false;
  }

  const postTotalRevenue = preTotalRevenue; // Finance transactions are untouched
  const postTotalPayments = preTotalPayments; // Payments are untouched

  // Financial Invariance Check:
  // Both pre and post calculations must succeed without error, and unpaid balances must match.
  const financialInvarianceVerified =
    preCalcSucceeded &&
    postCalcSucceeded &&
    Math.round(preUnpaidBalancesTotal) === Math.round(postUnpaidBalancesTotal) &&
    preTotalRevenue === postTotalRevenue &&
    preTotalPayments === postTotalPayments;

  const totalToPrune = prunableIds.size;
  const totalRemaining = simulatedRemainingLessons.length;

  return {
    totalLessons: lessons.length,
    historicalEligibleToPrune,
    historicalProtectedCount,
    historicalProtectedByReportCount,
    datelessProtectedCount,
    futureBloatToPrune,
    futureProtectedCount,
    totalToPrune,
    totalRemaining,
    preTotalRevenue,
    postTotalRevenue,
    preTotalPayments,
    postTotalPayments,
    preUnpaidBalancesTotal,
    postUnpaidBalancesTotal,
    financialInvarianceVerified,
    thirtyDaysAgoStr,
    fourteenDaysAheadStr
  };
}

/**
 * Downloads a timestamped JSON backup file containing all lessons designated for pruning.
 */
export function exportPrunedLessonsBackupJson(prunedLessons: Lesson[]): void {
  if (typeof window === 'undefined') return;

  const backupData = {
    app: 'Glück German Language Studio',
    backupType: 'pre_cleanup_lessons_archive',
    timestamp: new Date().toISOString(),
    totalArchivedLessons: prunedLessons.length,
    lessons: prunedLessons
  };

  const jsonStr = JSON.stringify(backupData, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  const dateStr = formatLocalDateStr(new Date());
  link.download = `glueck-lessons-pruned-backup-${dateStr}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * P2-24 (review 2026-12-02): the automatic daily cleanup only keeps its
 * pruned lessons in the LOCAL archive (`gluck_pruned_lessons_archive`,
 * same device) — there is no external copy. Record what the last automatic
 * run archived so the cleanup card can show it and warn that the archive
 * lives on this device only.
 */
export const LAST_AUTO_CLEANUP_SUMMARY_KEY = 'gluck_last_auto_cleanup_summary';

export interface AutoCleanupSummary {
  date: string; // YYYY-MM-DD of the run
  prunedCount: number;
  prunedLessonIds: string[];
  archiveKey: string;
}

export function getLastAutoCleanupSummary(): AutoCleanupSummary | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(LAST_AUTO_CLEANUP_SUMMARY_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.date !== 'string' || typeof parsed.prunedCount !== 'number') return null;
    return parsed as AutoCleanupSummary;
  } catch {
    return null;
  }
}

export function recordLastAutoCleanupSummary(summary: AutoCleanupSummary): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LAST_AUTO_CLEANUP_SUMMARY_KEY, JSON.stringify(summary));
  } catch {
    // Ignore storage errors — the summary is informational only
  }
}

/**
 * Downloads a timestamped JSON backup of the LOCAL pruned-lessons archive
 * (what the automatic runs removed). Returns how many lessons were in the
 * archive (0 when there is nothing to export). This is the external copy
 * the automatic path never produced on its own.
 */
export async function exportArchiveLessonsBackupJson(): Promise<number> {
  if (typeof window === 'undefined') return 0;
  const archived = (await storage.getItem<Lesson[]>(PRUNED_LESSONS_BACKUP_KEY)) || [];
  if (archived.length === 0) return 0;

  const backupData = {
    app: 'Glück German Language Studio',
    backupType: 'pruned_lessons_archive',
    timestamp: new Date().toISOString(),
    totalArchivedLessons: archived.length,
    lessons: archived
  };

  const jsonStr = JSON.stringify(backupData, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  const dateStr = formatLocalDateStr(new Date());
  link.download = `glueck-lessons-archive-backup-${dateStr}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return archived.length;
}

/**
 * Executes the safe cleanup.
 * 1. Verifies financial invariance passed.
 * 2. Saves pruned lessons to internal archive storage (aborts if backup write fails).
 * 3. Adds IDs to the tombstone set to prevent re-import from Firestore caches.
 * 4. Returns the cleaned lessons array.
 */
export async function executeLessonCleanup(
  currentLessons: Lesson[],
  analysis: LessonCleanupAnalysis,
  onPersist?: (cleanedLessons: Lesson[]) => Promise<void>
): Promise<LessonCleanupResult> {
  if (!analysis.financialInvarianceVerified) {
    throw new Error('Cannot execute lesson cleanup: financial invariance verification failed.');
  }

  const prunableIds = new Set([
    ...analysis.historicalEligibleToPrune.map((l) => l.id),
    ...analysis.futureBloatToPrune.map((l) => l.id)
  ]);

  const prunedLessons = currentLessons.filter((l) => prunableIds.has(l.id));
  const cleanedLessons = currentLessons.filter((l) => !prunableIds.has(l.id));

  // 1. Save to local storage archive BEFORE deleting any lessons. If archiving fails, abort cleanup!
  if (prunedLessons.length > 0) {
    try {
      const existingArchive = (await storage.getItem<Lesson[]>(PRUNED_LESSONS_BACKUP_KEY)) || [];
      // Review21: a re-pruned lesson (restored, worked on, pruned
      // again) must archive its CURRENT row — keeping the first
      // archived copy silently lost the newer report/notes.
      const prunedById = new Map(prunedLessons.map((l) => [l.id, l]));
      const combinedArchive = [
        ...existingArchive.map((l) => prunedById.get(l.id) || l),
        ...prunedLessons.filter((l) => !existingArchive.some((a) => a.id === l.id)),
      ];
      // M15 (review 2026-12-06): the old .slice(-1000) silently dropped
      // the OLDEST archived lessons once the archive hit 1,000 items —
      // the very lessons the teacher is most likely to need back. The
      // archive is IndexedDB (no 5 MB cap), grows only by pruned lessons,
      // and the write below already aborts the cleanup if it fails — so
      // the whole archive is kept.
      await storage.setItem(PRUNED_LESSONS_BACKUP_KEY, combinedArchive);
    } catch (err: any) {
      throw new Error(
        `Failed to save pruned lessons archive before deletion (${err?.message || 'Storage error'}). Cleanup aborted.`
      );
    }
  }

  if (onPersist) {
    await onPersist(cleanedLessons);
  }

  // 2. Record tombstone IDs ONLY for historicalEligibleToPrune so future auto lessons remain regenerable when entering the 14-day window (C36.A)
  const historicalIdsToTombstone = analysis.historicalEligibleToPrune.map((l) => l.id);
  if (historicalIdsToTombstone.length > 0) {
    addPrunedLessonIds(historicalIdsToTombstone);
  }

  // 3. Mark last cleanup date
  try {
    localStorage.setItem(LAST_CLEANUP_DATE_KEY, formatLocalDateStr(new Date()));
  } catch {
    // Ignore
  }

  return {
    cleanedLessons,
    prunedLessons,
    // Review21: actual rows pruned, not stale analysis id count.
    prunedCount: prunedLessons.length,
    backupArchiveKey: PRUNED_LESSONS_BACKUP_KEY
  };
}
