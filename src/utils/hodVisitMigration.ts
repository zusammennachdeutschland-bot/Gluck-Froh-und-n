import { normalizeDateToISO } from './timeUtils';
import { isHodRecordDeleted } from './hodRecordDeleted'; // R23R35

export function mergeHodVisitMigration<T extends { id?: string }>(
  existingVisits: T[],
  legacyVisits: T[],
  alreadyMigrated: boolean = false
): T[] {
  const safeExisting = Array.isArray(existingVisits) ? existingVisits : [];
  if (alreadyMigrated) return safeExisting;
  const safeLegacy = Array.isArray(legacyVisits) ? legacyVisits : [];
  if (safeLegacy.length === 0) return safeExisting;

  // F3: normalize the key parts — a mirror row with period '01',
  // an ISO-datetime date or a padded/lowercase class was not
  // recognized as the same visit and duplicated on migration.
  const compositeKey = (v: any) => {
    // R23R11: Arabic/Persian-digit periods ('١', '٠١') keyed
    // differently from '1', duplicating the mirrored visit.
    const periodRaw = String(v?.periodNumber ?? '').trim()
      .replace(/[٠-٩]/g, (c: string) => String(c.charCodeAt(0) - 0x660))
      .replace(/[۰-۹]/g, (c: string) => String(c.charCodeAt(0) - 0x6f0));
    const period = periodRaw === '' ? '' : String(Number(periodRaw) || periodRaw);
    return [
      // R23R11: teacher-NAME case variants duplicated the visit too
      // (ids stay case-sensitive — they are distinct teachers).
      v?.teacherId ? String(v.teacherId).trim()
        : String(v?.teacherName || '').trim().toLowerCase(),
      String(v?.className || v?.gradeClass || '').trim().toLowerCase(),
      // R23R8: variant dates ('21.12.2026' vs '2026-12-21') were
      // different composite keys, so the mirror visit duplicated.
      normalizeDateToISO(String(v?.visitedDate || v?.date || ''))
        || String(v?.visitedDate || v?.date || '').split('T')[0].trim(),
      period
    ].join('|');
  };
  const seenIds = new Set<string>(
    safeExisting.map((v) => String(v?.id || '').trim()).filter(Boolean)
  );
  // Id-less legacy rows used to re-append on every migration run.
  const seenComposite = new Set<string>(safeExisting.map(compositeKey));
  const merged = [...safeExisting];
  for (const item of safeLegacy) {
    if (!item || typeof item !== 'object') continue;
    const itemId = String(item.id || '').trim();
    if (itemId && seenIds.has(itemId)) {
      // R23R9: deletion is monotonic — a legacy tombstone for an
      // existing live visit was skipped by id, so the deleted visit
      // stayed live after migration. Mark the existing copy deleted
      // (tombstone retained for sync, not dropped).
      if (isHodRecordDeleted(item)) { // R23R35 variant tombstone
        const idx = merged.findIndex((v) => String(v?.id || '').trim() === itemId);
        if (idx >= 0 && !isHodRecordDeleted(merged[idx])) { // R23R35
          merged[idx] = { ...merged[idx], deleted: true } as T;
        }
      }
      continue;
    }
    const key = compositeKey(item);
    // Team35: same teacher+class+date+period under a different id is
    // the same visit mirrored in both stores, not a second visit.
    // (Period-less rows keep the id-less-only rule: two same-day
    // visits at unknown periods may genuinely differ.)
    const hasPeriod = String((item as any)?.periodNumber ?? '').trim() !== '';
    if ((!itemId || hasPeriod) && seenComposite.has(key)) {
      // R23R11: a legacy tombstone under a DIFFERENT id but the same
      // composite key was skipped, leaving the live mirror visit
      // alive (R23R9 fixed only the same-id spelling).
      if (isHodRecordDeleted(item)) { // R23R35 variant tombstone
        const idx = merged.findIndex((v) => compositeKey(v) === key);
        if (idx >= 0 && !isHodRecordDeleted(merged[idx])) { // R23R35
          merged[idx] = { ...merged[idx], deleted: true } as T;
        }
      }
      continue;
    }
    if (itemId) seenIds.add(itemId);
    seenComposite.add(key);
    merged.push(item);
  }
  return merged;
}
