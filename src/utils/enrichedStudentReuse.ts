/**
 * Cue6 (2026-12-25): AppContext enrichedStudents rebuilt a fresh
 * object for EVERY student whenever lessons/payments/groups changed
 * identity, so activeStudents (and every consumer keyed on student
 * identity, incl. the dues selector cache) churned even when a
 * student's computed fields did not move. Reuse the previous
 * enriched object when the source student object and both computed
 * fields are unchanged — values are identical, only identity is
 * preserved. A changed source or field always produces a fresh
 * object, exactly as before.
 */
export interface EnrichedStudentCacheEntry<T> {
  source: T;
  packageProgress: number;
  totalLessonsCount: number;
  enriched: T & { packageProgress: number; totalLessonsCount: number };
}

export function reuseEnrichedStudent<T extends { id: string }>(
  cache: Map<string, EnrichedStudentCacheEntry<T>>,
  student: T,
  packageProgress: number,
  totalLessonsCount: number,
): T & { packageProgress: number; totalLessonsCount: number } {
  const prev = cache.get(student.id);
  if (
    prev
    && prev.source === student
    && prev.packageProgress === packageProgress
    && prev.totalLessonsCount === totalLessonsCount
  ) {
    return prev.enriched;
  }
  const enriched = { ...student, packageProgress, totalLessonsCount };
  cache.set(student.id, { source: student, packageProgress, totalLessonsCount, enriched });
  return enriched;
}
