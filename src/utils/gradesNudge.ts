/**
 * Missing-grades nudge — shared helper (OLD-GRADES-NUDGE).
 *
 * A present student with no dictation grade, no exam grade and no
 * performance rating leaves the parent portal's Grades + Level sections
 * empty. The reminder is NON-BLOCKING everywhere it is used: show it once
 * per save attempt, offer Skip (which runs the pending save), and never
 * refuse to save.
 *
 * The predicate itself lives in lessonUtils (findStudentsMissingGrades) —
 * this file only wraps it so every save path shares exactly the same
 * check. Do NOT duplicate the predicate here.
 *
 * Save paths routed through this helper:
 * - LessonControlModal.handleSaveReport (the original gate, extracted here
 *   with identical behaviour).
 * - ArabicParentReportModal — every save path in the modal funnels through
 *   the single deferSaveIfGradesMissing gate there: persistRecordings
 *   (auto-save of recording links / generated text, which saves via
 *   saveLessonReport + updateLesson directly, bypassing handleSaveReport),
 *   persistExplanationField (explanation textarea onBlur) and
 *   handleStudentAttendanceChange (attendance tap-save). Both parents'
 *   onSaveReport callbacks (LessonControlModal and SessionHistoryView) are
 *   only invoked from inside persistRecordings, so gating it gates them
 *   too — there is exactly one call site of onSaveReport in the modal.
 */
import {
  findStudentsMissingGrades,
  type ReportGradesGap,
} from './lessonUtils';
import type { LessonReport } from '../types';

export type { ReportGradesGap };

export interface GradesNudgeStudent {
  id: string;
  name: string;
}

/** The grade maps a nudge check reads — a LessonReport satisfies this. */
export interface GradesNudgeReportLike {
  studentAttendance?: Record<string, string>;
  studentDictationGrade?: Record<string, number | undefined>;
  studentExamGrade?: Record<string, number | undefined>;
  studentPerformance?: Record<string, { level?: string } | undefined>;
}

/**
 * Thin wrapper over findStudentsMissingGrades: present students with no
 * dictation grade, no exam grade and no performance rating. Absent
 * students are excluded (their grades are stripped at save anyway).
 */
export function getMissingGradesGaps(
  students: GradesNudgeStudent[],
  attendance: Record<string, string>,
  dictationGrades: Record<string, number | undefined>,
  examGrades: Record<string, number | undefined>,
  performance: Record<string, { level?: string } | undefined>
): ReportGradesGap[] {
  return findStudentsMissingGrades(
    students,
    attendance,
    dictationGrades,
    examGrades,
    performance
  );
}

/**
 * Same check, reading the grade maps straight off a lesson report (as
 * saved). Missing attendance entries count as present — the same default
 * the report form applies when it fills attendance before saving.
 */
export function getMissingGradesGapsForReport(
  students: GradesNudgeStudent[],
  report: GradesNudgeReportLike | null | undefined
): ReportGradesGap[] {
  return findStudentsMissingGrades(
    students,
    report?.studentAttendance || {},
    report?.studentDictationGrade || {},
    report?.studentExamGrade || {},
    report?.studentPerformance || {}
  );
}

// ---------------------------------------------------------------------------
// Deferred-save queue (P1-2, review round 3 — REVIEW-2026-12-02-ar.md).
//
// Push 4 unified the nudge gate but kept ONE pending slot for the three
// save paths in ArabicParentReportModal (recordings / explanation /
// attendance), so a deferred recordings save overwrote a deferred
// attendance save — the attendance tap was silently lost — and Skip
// replayed a stale snapshot over a newer saved report. The queue keeps
// one pending per kind (latest per kind wins), drains direct report
// saves first and recordings last, and drops entries deferred before the
// last successful save (stale: replaying them would clobber newer
// content with the old snapshot).
// ---------------------------------------------------------------------------

/** The save paths the grades-nudge gate can defer. */
export type PendingPersistKind = 'recordings' | 'explanation' | 'attendance';

export interface PendingPersistEntry {
  kind: PendingPersistKind;
  /** Monotonic save-sequence at defer time — Skip ignores entries older than the last successful save. */
  deferredSeq: number;
  /** Recording-link values, for a deferred recordings save. */
  r1?: string;
  r2?: string;
  /** Generated report text at defer time, for a deferred recordings save. */
  currentText?: string;
  /** Full report snapshot, for a deferred direct (explanation / attendance) save. */
  report?: LessonReport;
}

export interface PendingPersistQueue {
  /** Store (or replace, for the same kind) a deferred save. */
  defer(entry: Omit<PendingPersistEntry, 'deferredSeq'>, seq: number): void;
  /**
   * Take every runnable pending in run order — direct report saves first
   * (in deferral order), then recordings — and empty the queue. Entries
   * deferred before `lastSuccessfulSaveSeq` are stale and dropped.
   */
  drain(lastSuccessfulSaveSeq: number): PendingPersistEntry[];
  /** Drop every pending (the "Add grades" dismiss). */
  clear(): void;
  count(): number;
}

export function createPendingPersistQueue(): PendingPersistQueue {
  const byKind = new Map<PendingPersistKind, PendingPersistEntry>();
  return {
    defer(entry, seq) {
      // R29: kind/seq variants ('Recordings', '5') drained recordings
      // FIRST (replaying stale links over the attendance save).
      const kind = String(entry.kind || '').trim().toLowerCase() as PendingPersistKind;
      const seqNum = typeof seq === 'string' ? Number(seq) : seq;
      // R23 R12: delete first so a re-deferred kind takes its LATEST
      // position — Map.set on an existing key kept the old slot, so
      // drain replayed a newer explanation before an older attendance.
      byKind.delete(kind);
      byKind.set(kind, {
        ...entry,
        kind,
        deferredSeq: Number.isFinite(seqNum) ? seqNum : 0,
      });
    },
    drain(lastSuccessfulSaveSeq) {
      const entries = [...byKind.values()];
      byKind.clear();
      const direct = entries.filter((e) => e.kind !== 'recordings');
      const recordings = entries.filter((e) => e.kind === 'recordings');
      const floorRaw = typeof lastSuccessfulSaveSeq === 'string'
        ? Number(lastSuccessfulSaveSeq) : lastSuccessfulSaveSeq;
      const floor = Number.isFinite(floorRaw) ? floorRaw : 0;
      return [...direct, ...recordings].filter((e) => e.deferredSeq >= floor);
    },
    clear() {
      byKind.clear();
    },
    count() {
      return byKind.size;
    },
  };
}

/**
 * Deterministic JSON for change detection — object keys sorted, so equal
 * content always fingerprints equal regardless of key order (a plain
 * JSON.stringify would false-positive whenever a round-trip rebuilds the
 * object with a different key order). Used by the modal to notice a newer
 * saved report arriving via lesson.report (form save, or a P2P-synced
 * save from another device) and stamp the save sequence.
 */
export function stableStringify(value: unknown): string {
  // R23 R7: Dates fingerprinted as {} (every date equal — a changed
  // report read as unchanged), {a:undefined} differed from {} (the
  // JSON round-trip drops the key, so the same report read as NEW),
  // and a circular/BigInt value crashed the save path outright.
  const seen = new WeakSet<object>();
  const walk = (v: unknown): string => {
    if (v instanceof Date) {
      return Number.isFinite(v.getTime()) ? JSON.stringify(v.toISOString()) : 'null';
    }
    // R29: NaN/Infinity fingerprinted as null and Map/Set as {} —
    // a real report change read as unchanged and was never saved.
    if (typeof v === 'number' && !Number.isFinite(v)) return JSON.stringify(String(v));
    if (v instanceof Map) {
      return `Map{${[...v.entries()].map(([k, val]) => `${walk(k)}:${walk(val)}`).sort().join(',')}}`;
    }
    if (v instanceof Set) {
      return `Set{${[...v.values()].map(walk).sort().join(',')}}`;
    }
    if (typeof v === 'bigint') return JSON.stringify(`${v}n`);
    if (v === null || typeof v !== 'object') {
      const raw = JSON.stringify(v);
      return raw === undefined ? 'null' : raw;
    }
    if (seen.has(v)) return '"[Circular]"';
    seen.add(v);
    try {
      if (Array.isArray(v)) return `[${v.map(walk).join(',')}]`;
      const obj = v as Record<string, unknown>;
      return `{${Object.keys(obj)
        .filter((k) => obj[k] !== undefined && typeof obj[k] !== 'function'
          && typeof obj[k] !== 'symbol')
        .sort()
        .map((k) => `${JSON.stringify(k)}:${walk(obj[k])}`)
        .join(',')}}`;
    } finally {
      seen.delete(v);
    }
  };
  return walk(value);
}
