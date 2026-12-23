/**
 * Team7 live finding (2026-12-22): trash badge said 9, the dialog
 * listed 11. The badge counted students+groups+lessons raw lengths;
 * the dialog counts students+groups+lessons+payments+sets, valid
 * deduped entries only. One shared selector + count so badge and
 * dialog can never disagree again.
 */
export function selectTrashBucket(bucket: unknown): any[] {
  if (!Array.isArray(bucket)) return [];
  const seen = new Set<string>();
  return bucket.filter((e: any) => {
    if (!e || typeof e !== 'object' || !e.item || typeof e.item !== 'object') return false;
    if (typeof e.item.id !== 'string' && typeof e.item.id !== 'number') return false;
    const id = String(e.item.id).trim();
    if (!id || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

export const TRASH_BUCKET_KEYS = ['students', 'groups', 'lessons', 'payments', 'sets'] as const;

export function countTrashItems(recentlyDeleted: unknown): number {
  if (!recentlyDeleted || typeof recentlyDeleted !== 'object') return 0;
  const rec = recentlyDeleted as Record<string, unknown>;
  return TRASH_BUCKET_KEYS.reduce(
    (sum, key) => sum + selectTrashBucket(rec[key]).length,
    0,
  );
}
