/**
 * Per-student course level unlocks (MCP `open_level_for_student`).
 *
 * The course gate (`src/course/hostGate.ts`) is a GLOBAL host flag
 * (`b1b2Open`, hardcoded false in CourseLearnPage) — there is NO
 * per-student unlock store in the app yet. This module is that store:
 * a small localStorage-backed map of studentId -> opened levels
 * ('B1' | 'B2'). A1/A2 are always open and are never stored here.
 * Wiring CourseLearnPage to read this store is follow-up work; the
 * executor records the teacher's decision here so it is not lost.
 *
 * Safe to import under node/tsx: localStorage is only touched inside
 * the functions (guarded), with an in-memory fallback when unavailable.
 */

export type CourseUnlockLevel = 'B1' | 'B2';

export const COURSE_LEVEL_UNLOCKS_STORAGE_KEY = 'gluck_course_level_unlocks_v1';

const memoryFallback = new Map<string, CourseUnlockLevel[]>();

function readAll(): Record<string, CourseUnlockLevel[]> {
  try {
    if (typeof localStorage === 'undefined') return Object.fromEntries(memoryFallback);
    const raw = localStorage.getItem(COURSE_LEVEL_UNLOCKS_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Record<string, CourseUnlockLevel[]>;
  } catch {
    return {};
  }
}

function writeAll(map: Record<string, CourseUnlockLevel[]>): void {
  try {
    if (typeof localStorage === 'undefined') {
      memoryFallback.clear();
      for (const [k, v] of Object.entries(map)) memoryFallback.set(k, v);
      return;
    }
    localStorage.setItem(COURSE_LEVEL_UNLOCKS_STORAGE_KEY, JSON.stringify(map));
  } catch {}
}

/** Open one level (B1 or B2) for one student. Idempotent. */
export function openCourseLevelForStudent(studentId: string, level: CourseUnlockLevel): void {
  const id = (studentId || '').trim();
  if (!id) return;
  if (level !== 'B1' && level !== 'B2') return;
  const all = readAll();
  const current = Array.isArray(all[id]) ? all[id] : [];
  if (!current.includes(level)) {
    all[id] = [...current, level];
    writeAll(all);
  }
}

export function getOpenCourseLevelsForStudent(studentId: string): CourseUnlockLevel[] {
  const id = (studentId || '').trim();
  if (!id) return [];
  const all = readAll();
  const current = Array.isArray(all[id]) ? all[id] : [];
  return current.filter((l) => l === 'B1' || l === 'B2');
}

export function isCourseLevelOpenForStudent(studentId: string, level: CourseUnlockLevel): boolean {
  return getOpenCourseLevelsForStudent(studentId).includes(level);
}
