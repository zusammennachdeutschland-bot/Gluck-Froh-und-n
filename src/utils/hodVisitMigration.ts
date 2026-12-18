export function mergeHodVisitMigration<T extends { id?: string }>(
  existingVisits: T[],
  legacyVisits: T[],
  alreadyMigrated: boolean = false
): T[] {
  const safeExisting = Array.isArray(existingVisits) ? existingVisits : [];
  if (alreadyMigrated) return safeExisting;
  const safeLegacy = Array.isArray(legacyVisits) ? legacyVisits : [];
  if (safeLegacy.length === 0) return safeExisting;

  const compositeKey = (v: any) => [
    v?.teacherId || v?.teacherName || '', v?.className || v?.gradeClass || '',
    v?.visitedDate || v?.date || '', v?.periodNumber || ''
  ].join('|');
  const seenIds = new Set<string>(
    safeExisting.map((v) => String(v?.id || '').trim()).filter(Boolean)
  );
  // Id-less legacy rows used to re-append on every migration run.
  const seenComposite = new Set<string>(safeExisting.map(compositeKey));
  const merged = [...safeExisting];
  for (const item of safeLegacy) {
    if (!item || typeof item !== 'object') continue;
    const itemId = String(item.id || '').trim();
    if (itemId && seenIds.has(itemId)) continue;
    const key = compositeKey(item);
    if (!itemId && seenComposite.has(key)) continue;
    if (itemId) seenIds.add(itemId);
    seenComposite.add(key);
    merged.push(item);
  }
  return merged;
}
