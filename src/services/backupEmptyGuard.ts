/**
 * D16-1 / D16-7 (2026-12-24): empty-over-non-empty protection.
 *
 * A storage read/parse failure used to mount the app on empty data;
 * its persistence effects and the daily backup then overwrote the
 * real collections AND the last good backup with that emptiness.
 * These pure helpers are the shared decision points:
 *  - which boot keys are core (read failure / corrupt value = stop
 *    on the error screen, never mount empty),
 *  - whether a backup payload carries any core records,
 *  - whether writing it would replace a non-empty backup with an
 *    empty one (refused),
 *  - how the archived settled-lessons history merges on restore
 *    (union by id — a restore can add history, never delete it).
 */

/** Boot keys whose loss means "the app opened empty". A read failure
 * or a present-but-corrupt value for any of these stops boot on the
 * error screen instead of mounting (and then saving) empty data. */
export const CORE_BOOT_STORAGE_KEYS = [
  'dl_groups',
  'dl_students',
  'dl_lessons',
  'dl_payments',
  'dl_profile',
  'dl_recently_deleted'
] as const;

export function corruptCoreBootKeys(corruptKeys: readonly string[]): string[] {
  const core = new Set<string>(CORE_BOOT_STORAGE_KEYS);
  return (corruptKeys || []).filter((k) => core.has(k));
}

const CORE_BACKUP_SECTIONS = ['groups', 'students', 'lessons', 'payments'] as const;

function unwrapBackupPayload(payload: unknown): Record<string, any> | null {
  let parsed: unknown = payload;
  if (typeof payload === 'string') {
    if (!payload.trim()) return null;
    try {
      parsed = JSON.parse(payload);
    } catch {
      return null;
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const obj = parsed as Record<string, any>;
  // Wrapped backups carry the sections under .data.
  if (obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data)) {
    return obj.data as Record<string, any>;
  }
  return obj;
}

/** Core record count (groups+students+lessons+payments+archived
 * lessons). Unparseable / missing payloads count as 0 — callers
 * comparing against a known-good backup treat them as empty. */
export function countBackupCoreRecords(payload: unknown): number {
  const data = unwrapBackupPayload(payload);
  if (!data) return 0;
  let total = 0;
  for (const section of [...CORE_BACKUP_SECTIONS, 'archivedLessons'] as const) {
    const value = data[section];
    if (Array.isArray(value)) {
      total += value.filter((item) => item && typeof item === 'object').length;
    }
  }
  return total;
}

export function isEmptyBackupPayload(payload: unknown): boolean {
  return countBackupCoreRecords(payload) === 0;
}

/** True when writing `next` would replace a backup that holds real
 * records with one that holds none. The write must be refused and
 * the old backup kept untouched. */
export function shouldRefuseEmptyBackupOverwrite(
  nextPayload: unknown,
  existingPayload: unknown
): boolean {
  if (existingPayload === null || existingPayload === undefined || existingPayload === '') {
    return false;
  }
  return isEmptyBackupPayload(nextPayload) && !isEmptyBackupPayload(existingPayload);
}

function lessonUpdatedAtMs(lesson: any): number {
  const raw = lesson?.updatedAt;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string') {
    const parsed = Date.parse(raw);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  return 0;
}

/**
 * Union-merge the archived settled-lessons history by id. Existing
 * order is kept, new ids append, and for a shared id the newer
 * updatedAt wins (a re-pruned lesson archives its current row).
 * An empty/absent incoming list can never shrink the archive.
 */
export function mergeArchivedLessons<T extends { id: string }>(
  existing: readonly T[] | null | undefined,
  incoming: readonly T[] | null | undefined
): T[] {
  const byId = new Map<string, T>();
  const order: string[] = [];
  const add = (lesson: any, replaceIfNewer: boolean) => {
    if (!lesson || typeof lesson !== 'object' || typeof lesson.id !== 'string' || !lesson.id) return;
    const prev = byId.get(lesson.id);
    if (!prev) {
      byId.set(lesson.id, lesson);
      order.push(lesson.id);
    } else if (replaceIfNewer && lessonUpdatedAtMs(lesson) > lessonUpdatedAtMs(prev)) {
      byId.set(lesson.id, lesson);
    }
  };
  for (const lesson of existing || []) add(lesson, false);
  for (const lesson of incoming || []) add(lesson, true);
  return order.map((id) => byId.get(id)!) as T[];
}
