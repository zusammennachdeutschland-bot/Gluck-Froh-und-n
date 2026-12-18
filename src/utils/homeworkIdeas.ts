// Homework-surface ideas (single-push batch, 2026-12-01):
// - A8 — auto review list from wrong words (suggestion only, never auto-added).
// - B7 — optional homework ↔ lesson-recording link.
// Pure logic only: no React, no storage reads except the small
// localStorage helpers below (guarded for non-browser runtimes).
import type { HomeworkSubmission } from '../shared/homeworkTypes.js';
import type { LernstudioItem } from '../types/lernstudio.js';
import type { GrainDiscoveredRecording } from '../types/index.js';
import type { HomeworkLinkedRecording } from '../shared/homeworkTypes.js';

// ---------------------------------------------------------------- A8 ---

/** One word a student got wrong, collected for the 'للمراجعة' suggestions. */
export interface HomeworkReviewWord {
  /** Normalized German word — stable key across submissions. */
  key: string;
  germanWord: string;
  arabic?: string;
  /** The correct answer as recorded on the wrong response (usually the word itself). */
  correctAnswer?: string;
  incorrectCount: number;
  /** ISO timestamp of the most recent wrong answer for this word. */
  lastWrongAt?: string;
  assignmentId?: string;
  assignmentTitle?: string;
  studentIds: string[];
}

/** Normalize a German word for review-list keys (case/space-insensitive). */
export function normalizeReviewWordKey(germanWord: string): string {
  return (germanWord || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function submissionTimeMs(sub: HomeworkSubmission): number {
  const raw = sub.completedAt || sub.startedAt || '';
  const ms = raw ? Date.parse(raw) : NaN;
  return Number.isNaN(ms) ? 0 : ms;
}

function lookupArabic(
  key: string,
  arabicByGerman?: Map<string, string> | Record<string, string>
): string | undefined {
  if (!arabicByGerman) return undefined;
  if (arabicByGerman instanceof Map) return arabicByGerman.get(key) || undefined;
  return arabicByGerman[key] || undefined;
}

/**
 * Collect wrong words from homework submissions into a per-student review list.
 * A word is listed only while its MOST RECENT answer is wrong — once the
 * student answers it correctly in a later submission it drops out (learned).
 * Wrong answers are counted across all of the student's submissions.
 */
export function collectWrongWordsFromSubmissions(
  submissions: readonly HomeworkSubmission[],
  options?: {
    studentIds?: readonly string[];
    arabicByGerman?: Map<string, string> | Record<string, string>;
  }
): HomeworkReviewWord[] {
  const wantedStudents = options?.studentIds?.length
    ? new Set(options.studentIds)
    : null;
  const byKey = new Map<
    string,
    {
      word: HomeworkReviewWord;
      lastOutcome: 'wrong' | 'correct';
      lastTimeMs: number;
    }
  >();

  const ordered = [...(submissions || [])].sort(
    (a, b) => submissionTimeMs(a) - submissionTimeMs(b)
  );
  for (const sub of ordered) {
    if (!sub) continue;
    if (wantedStudents && sub.studentId && !wantedStudents.has(sub.studentId)) continue;
    // Open-mode submissions have no studentId; they only count when no
    // student filter was requested.
    if (wantedStudents && !sub.studentId) continue;
    const atMs = submissionTimeMs(sub);
    for (const r of sub.responses || []) {
      if (!r) continue;
      // Review20 fix3 (army19 #9): a response still pending server
      // grading is not a wrong answer yet — it must not enter (or
      // clear) the review list before the server has judged it.
      if (r.pendingServerGrading) continue;
      const germanWord = (r.germanWord || '').trim();
      if (!germanWord) continue;
      const key = normalizeReviewWordKey(germanWord);
      const existing = byKey.get(key);
      const entry = existing || {
        word: {
          key,
          germanWord,
          arabic: lookupArabic(key, options?.arabicByGerman),
          correctAnswer: (r.correctAnswer || '').trim() || undefined,
          incorrectCount: 0,
          lastWrongAt: undefined,
          assignmentId: sub.assignmentId,
          assignmentTitle: sub.assignmentTitle,
          studentIds: sub.studentId ? [sub.studentId] : []
        },
        lastOutcome: 'correct' as const,
        lastTimeMs: 0
      };
      if (!r.isCorrect) {
        entry.word.incorrectCount += 1;
        entry.lastOutcome = 'wrong';
        if (atMs > 0) {
          entry.word.lastWrongAt = new Date(atMs).toISOString();
          entry.word.assignmentId = sub.assignmentId;
          entry.word.assignmentTitle = sub.assignmentTitle;
        }
        if (!entry.word.correctAnswer && (r.correctAnswer || '').trim()) {
          entry.word.correctAnswer = (r.correctAnswer || '').trim();
        }
      } else {
        entry.lastOutcome = 'correct';
      }
      if (!entry.word.arabic) {
        entry.word.arabic = lookupArabic(key, options?.arabicByGerman);
      }
      if (sub.studentId && !entry.word.studentIds.includes(sub.studentId)) {
        entry.word.studentIds.push(sub.studentId);
      }
      entry.lastTimeMs = Math.max(entry.lastTimeMs, atMs);
      byKey.set(key, entry);
    }
  }

  return [...byKey.values()]
    .filter((e) => e.lastOutcome === 'wrong' && e.word.incorrectCount > 0)
    .map((e) => e.word)
    .sort(
      (a, b) =>
        b.incorrectCount - a.incorrectCount ||
        Date.parse(b.lastWrongAt || '') - Date.parse(a.lastWrongAt || '')
    );
}

/** Union several review lists by word key (counts take the max, dates the latest). */export function mergeReviewLists(
  ...lists: readonly (readonly HomeworkReviewWord[] | undefined | null)[]
): HomeworkReviewWord[] {
  const byKey = new Map<string, HomeworkReviewWord>();
  for (const list of lists) {
    for (const w of list || []) {
      if (!w || !w.key) continue;
      const existing = byKey.get(w.key);
      if (!existing) {
        byKey.set(w.key, { ...w, studentIds: [...(w.studentIds || [])] });
        continue;
      }
      const mergedStudentIds = [...(existing.studentIds || [])];
      for (const id of w.studentIds || []) {
        if (id && !mergedStudentIds.includes(id)) mergedStudentIds.push(id);
      }
      const wTime = w.lastWrongAt ? Date.parse(w.lastWrongAt) : 0;
      const eTime = existing.lastWrongAt ? Date.parse(existing.lastWrongAt) : 0;
      const latest = wTime >= eTime ? w : existing;
      byKey.set(w.key, {
        ...existing,
        ...latest,
        incorrectCount: Math.max(existing.incorrectCount || 0, w.incorrectCount || 0),
        studentIds: mergedStudentIds,
        arabic: existing.arabic || w.arabic,
        correctAnswer: existing.correctAnswer || w.correctAnswer
      });
    }
  }
  return [...byKey.values()].sort(
    (a, b) =>
      (b.incorrectCount || 0) - (a.incorrectCount || 0) ||
      Date.parse(b.lastWrongAt || '') - Date.parse(a.lastWrongAt || '')
  );
}

/**
 * Drop stored review words the student has since answered correctly: a stored
 * word stays only when it is still wrong (in the fresh list) or when no
 * submission mentions it at all (local submissions may be missing after a
 * reinstall — the persisted list is the fallback then).
 */
export function pruneLearnedReviewWords(
  stored: readonly HomeworkReviewWord[],
  submissions: readonly HomeworkSubmission[],
  options?: { studentIds?: readonly string[] }
): HomeworkReviewWord[] {
  const freshKeys = new Set(
    collectWrongWordsFromSubmissions(submissions, options).map((w) => w.key)
  );
  const wanted = options?.studentIds?.length ? new Set(options.studentIds) : null;
  const seen = new Set<string>();
  for (const sub of submissions || []) {
    if (wanted && sub.studentId && !wanted.has(sub.studentId)) continue;
    if (wanted && !sub.studentId) continue;
    for (const r of sub.responses || []) {
      if (r.pendingServerGrading) continue;
      const key = normalizeReviewWordKey(r.germanWord || '');
      if (key) seen.add(key);
    }
  }
  return (stored || []).filter((w) => !seen.has(w.key) || freshKeys.has(w.key));
}

// --- Persisted per-student review list (localStorage).
// No natural Firestore spot exists for this list (submissions are the
// persisted source of truth; the list itself is a teacher-side suggestion
// cache), so it lives in a localStorage key per studentId, merged with fresh
// submission data every time the homework modal opens for the group.
export function reviewListStorageKey(studentId: string): string {
  return `gluck_homework_review_${studentId}`;
}

export function dismissedReviewKeysStorageKey(studentId: string): string {
  return `gluck_homework_review_dismissed_${studentId}`;
}

export function loadReviewList(studentId: string): HomeworkReviewWord[] {
  if (!studentId || typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(reviewListStorageKey(studentId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((w) => w && typeof w.key === 'string' && typeof w.germanWord === 'string')
      .map((w) => ({ ...w, studentIds: Array.isArray(w.studentIds) ? w.studentIds : [studentId] }))
      .slice(0, 100);
  } catch {
    return [];
  }
}

export function saveReviewList(studentId: string, words: HomeworkReviewWord[]): void {
  if (!studentId || typeof localStorage === 'undefined') return;
  try {
    const trimmed = (words || [])
      .filter((w) => w && w.key)
      .slice(0, 100)
      .map((w) => ({
        key: w.key,
        germanWord: w.germanWord,
        ...(w.arabic ? { arabic: w.arabic } : {}),
        ...(w.correctAnswer ? { correctAnswer: w.correctAnswer } : {}),
        incorrectCount: w.incorrectCount || 0,
        ...(w.lastWrongAt ? { lastWrongAt: w.lastWrongAt } : {}),
        ...(w.assignmentId ? { assignmentId: w.assignmentId } : {}),
        ...(w.assignmentTitle ? { assignmentTitle: w.assignmentTitle } : {}),
        studentIds: w.studentIds || [studentId]
      }));
    localStorage.setItem(reviewListStorageKey(studentId), JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors — the list is re-derived from submissions.
  }
}

/** Keys the teacher explicitly removed from a student's review list. */
export function loadDismissedReviewKeys(studentId: string): string[] {
  if (!studentId || typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(dismissedReviewKeysStorageKey(studentId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((k) => typeof k === 'string') : [];
  } catch {
    return [];
  }
}

export function dismissReviewWord(studentId: string, key: string): void {
  if (!studentId || !key || typeof localStorage === 'undefined') return;
  try {
    // Review20 fix3 (army19 #9): keep the NEWEST 200 dismissals
    // (re-dismissing refreshes recency) — slice(0, 200) kept the
    // oldest and silently dropped every dismissal past 200.
    const next = [...loadDismissedReviewKeys(studentId).filter((k) => k !== key), key].slice(-200);
    localStorage.setItem(dismissedReviewKeysStorageKey(studentId), JSON.stringify(next));
  } catch {
    // Ignore storage errors.
  }
}

/** Drop dismissed keys from a review list. */
export function filterDismissedReviewWords(
  words: readonly HomeworkReviewWord[],
  dismissedKeys: readonly string[]
): HomeworkReviewWord[] {
  if (!dismissedKeys.length) return [...words];
  const dismissed = new Set(dismissedKeys);
  return words.filter((w) => !dismissed.has(w.key));
}

/** Turn a review word into a homework item (id namespaced so it never collides with set items). */
export function reviewWordToLernstudioItem(word: HomeworkReviewWord): LernstudioItem {
  return {
    id: `review:${word.key}`,
    german: word.germanWord,
    arabic: word.arabic || ''
  };
}

// ---------------------------------------------------------------- B7 ---

const HOMEWORK_RECORDING_LIMIT = 20;

/**
 * Past Grain/Zoom recordings relevant to a homework: recordings matched to
 * this group/student first, then unmatched ones (no group/student match
 * recorded), each newest-first. Without a group/student filter every
 * recording is returned newest-first. Never returns removed recordings
 * (loadDiscoveredGrainRecordings already excludes them).
 */
export function filterRecordingsForHomework(
  recordings: readonly GrainDiscoveredRecording[],
  options?: { groupId?: string; studentIds?: readonly string[] }
): GrainDiscoveredRecording[] {
  const list = [...(recordings || [])].filter(
    (r) => r && typeof r.id === 'string' && typeof r.recordingUrl === 'string' && r.recordingUrl.trim() !== ''
  );
  const byNewest = (a: GrainDiscoveredRecording, b: GrainDiscoveredRecording) =>
    Date.parse(b.startDatetime || '') - Date.parse(a.startDatetime || '');
  const groupId = (options?.groupId || '').trim();
  const studentIds = new Set(options?.studentIds || []);
  if (!groupId && studentIds.size === 0) {
    return list.sort(byNewest).slice(0, HOMEWORK_RECORDING_LIMIT);
  }
  const isMatched = (r: GrainDiscoveredRecording) =>
    (groupId !== '' && r.matchedGroupId === groupId) ||
    (Array.isArray(r.matchedStudentIds) &&
      r.matchedStudentIds.some((id) => studentIds.has(id)));
  const isUnmatched = (r: GrainDiscoveredRecording) =>
    !r.matchedGroupId && !(Array.isArray(r.matchedStudentIds) && r.matchedStudentIds.length > 0);
  const matched = list.filter(isMatched).sort(byNewest);
  const unmatched = list.filter((r) => !isMatched(r) && isUnmatched(r)).sort(byNewest);
  return [...matched, ...unmatched].slice(0, HOMEWORK_RECORDING_LIMIT);
}

/** The teacher-facing recording choice, stored on the assignment (B7). */
export function toLinkedRecording(rec: GrainDiscoveredRecording): HomeworkLinkedRecording {
  return {
    id: rec.id,
    url: rec.recordingUrl,
    ...(rec.title ? { title: rec.title } : {}),
    ...(rec.startDatetime ? { recordedAt: rec.startDatetime } : {}),
    ...(rec.sourcePlatform ? { sourcePlatform: rec.sourcePlatform } : {})
  };
}
