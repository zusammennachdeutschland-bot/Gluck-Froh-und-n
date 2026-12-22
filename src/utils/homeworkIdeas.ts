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
  // Review23 R8: a non-string word from a corrupt submission/storage
  // row crashed .trim() and took the whole review list down.
  return typeof germanWord === 'string'
    ? germanWord.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase().replace(/\s+/g, ' ') // R23 R24 NFD, R36 fullwidth/ZW twins
    : '';
}

const asString = (v: unknown): string => (typeof v === 'string' ? v : '');
// R23 R25: padded ids split review lists / recording matches from
// their unpadded twins; string counts zeroed stored review words;
// 'false'-string booleans are truthy and flipped isCorrect/pending.
const asStringArray = (v: unknown): string[] => {
  // R23 R28: a single string id (matchedStudentIds:'s9') read as no
  // ids, so another student's recording surfaced as unmatched.
  const list = Array.isArray(v) ? v
    : typeof v === 'string' || typeof v === 'number' ? [v] : [];
  return [...new Set(list
    .map((x) => (typeof x === 'string' || typeof x === 'number'
      ? String(x).trim() : ''))
    .filter(Boolean))];
};
const asCount = (v: unknown): number => {
  const n = typeof v === 'number' ? v
    : typeof v === 'string' && v.trim()
      ? Number(v.trim().replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660)))
      : NaN;
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
};
const ideaFlag = (v: unknown): boolean =>
  v === true || v === 1 ||
  // R23 R36: Arabic/fullwidth true spellings flipped isCorrect/pending.
  (typeof v === 'string' &&
    ['true', 'yes', 'on', '1', '١', 'نعم', 'أيوه', 'ايوه'].includes(
      v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase()));

function submissionTimeMs(sub: HomeworkSubmission): number {
  if (!sub || typeof sub !== 'object') return 0;
  // F1: in-progress answers land in updatedAt — ordering by start
  // time let an older completion "learn" a word wronged afterwards.
  const candidates = [sub.updatedAt, sub.completedAt, sub.startedAt];
  let best = 0;
  for (const raw of candidates) {
    // R23 R36: epoch-seconds read as ms (1970) and Firestore
    // {seconds} stamps read as NaN — a later correct answer lost
    // ordering to an older wrong one and the word never cleared.
    const ms =
      typeof raw === 'number'
        ? (raw > 0 && raw < 1e11 ? raw * 1000 : raw)
        : raw && typeof raw === 'object' && Number.isFinite((raw as any).seconds)
          ? (raw as any).seconds * 1000 + Math.floor(((raw as any).nanoseconds || 0) / 1e6)
          : raw
            ? Date.parse(String(raw).replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660)))
            : NaN;
    // Review23 R6: an out-of-range timestamp (1e16) made
    // new Date(atMs).toISOString() throw and crash the review list;
    // a far-future one pinned 'most recent' forever. Clamp to now.
    if (Number.isFinite(ms) && ms > best) best = Math.min(ms, Date.now());
  }
  return best;
}

function lookupArabic(
  key: string,
  arabicByGerman?: Map<string, string> | Record<string, string>
): string | undefined {
  if (!arabicByGerman) return undefined;
  // R23 R25: caller keys are raw German ('Hund'); lookup key is
  // normalized ('hund'), so the Arabic meaning never attached.
  const entries = arabicByGerman instanceof Map
    ? arabicByGerman.entries()
    : typeof arabicByGerman === 'object'
      ? Object.entries(arabicByGerman)
      : [];
  for (const [k, value] of entries) {
    if (normalizeReviewWordKey(k) === key && typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }
  return undefined;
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
  // R8: a bare-string studentIds became a Set of characters and
  // matched single-letter student ids from other students.
  const wantedIds = asStringArray(options?.studentIds).map(cleanStudentId).filter(Boolean);
  const wantedStudents = wantedIds.length ? new Set(wantedIds) : null;
  const byKey = new Map<
    string,
    {
      word: HomeworkReviewWord;
      lastOutcome: 'wrong' | 'correct';
      lastTimeMs: number;
    }
  >();

  const ordered = [...(Array.isArray(submissions) ? submissions : [])].sort(
    (a, b) => submissionTimeMs(a) - submissionTimeMs(b)
  );
  for (const sub of ordered) {
    if (!sub || typeof sub !== 'object') continue;
    const studentId = cleanStudentId(sub.studentId) || undefined;
    if (wantedStudents && studentId && !wantedStudents.has(studentId)) continue;
    // Open-mode submissions have no studentId; they only count when no
    // student filter was requested.
    if (wantedStudents && !studentId) continue;
    const atMs = submissionTimeMs(sub);
    for (const r of Array.isArray(sub.responses) ? sub.responses : []) {
      if (!r || typeof r !== 'object') continue;
      // Review20 fix3 (army19 #9): a response still pending server
      // grading is not a wrong answer yet — it must not enter (or
      // clear) the review list before the server has judged it.
      if (ideaFlag(r.pendingServerGrading)) continue; // R23 R25 'false' string
      const germanWord = asString(r.germanWord).normalize('NFC').trim();
      if (!germanWord) continue;
      const key = normalizeReviewWordKey(germanWord);
      const existing = byKey.get(key);
      const entry = existing || {
        word: {
          key,
          germanWord,
          arabic: lookupArabic(key, options?.arabicByGerman),
          correctAnswer: asString(r.correctAnswer).trim() || undefined,
          incorrectCount: 0,
          lastWrongAt: undefined,
          assignmentId: asString(sub.assignmentId).trim() || undefined,
          assignmentTitle: asString(sub.assignmentTitle).trim() || undefined,
          studentIds: studentId ? [studentId] : []
        },
        lastOutcome: 'correct' as const,
        lastTimeMs: 0
      };
      if (!ideaFlag(r.isCorrect)) { // R23 R25: isCorrect:'false' read as learned
        entry.word.incorrectCount += 1;
        entry.lastOutcome = 'wrong';
        if (atMs > 0) {
          entry.word.lastWrongAt = new Date(atMs).toISOString();
          entry.word.assignmentId = asString(sub.assignmentId).trim() || undefined;
          entry.word.assignmentTitle = asString(sub.assignmentTitle).trim() || undefined;
        }
        if (!entry.word.correctAnswer && asString(r.correctAnswer).trim()) {
          entry.word.correctAnswer = asString(r.correctAnswer).trim();
        }
      } else {
        entry.lastOutcome = 'correct';
      }
      if (!entry.word.arabic) {
        entry.word.arabic = lookupArabic(key, options?.arabicByGerman);
      }
      if (studentId && !entry.word.studentIds.includes(studentId)) {
        entry.word.studentIds.push(studentId);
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
        (Date.parse(b.lastWrongAt || '') || 0) - (Date.parse(a.lastWrongAt || '') || 0)
    );
}

/** Union several review lists by word key (counts take the max, dates the latest). */export function mergeReviewLists(
  ...lists: readonly (readonly HomeworkReviewWord[] | undefined | null)[]
): HomeworkReviewWord[] {
  const byKey = new Map<string, HomeworkReviewWord>();
  for (const list of lists) {
    for (const w of Array.isArray(list) ? list : []) {
      // R8: junk rows — a string studentIds spread into characters,
      // negative/NaN counts poisoned the sort.
      if (!w || typeof w !== 'object' || !asString(w.key) || !asString(w.germanWord)) continue;
      // R23 R12: unnormalized keys duplicated Hund/hund, zero-count
      // rows showed as review words, and a year-2999 lastWrongAt
      // pinned the sort forever (collect already clamps; merge didn't).
      if (asCount(w.incorrectCount) <= 0) continue;
      const clean: HomeworkReviewWord = {
        ...w,
        key: normalizeReviewWordKey(asString(w.key)),
        germanWord: asString(w.germanWord).trim(),
        arabic: asString(w.arabic) || undefined,
        correctAnswer: asString(w.correctAnswer) || undefined,
        incorrectCount: asCount(w.incorrectCount),
        lastWrongAt:
          typeof w.lastWrongAt === 'string' && Number.isFinite(Date.parse(w.lastWrongAt))
            ? new Date(Math.min(Date.parse(w.lastWrongAt), Date.now())).toISOString()
            : undefined,
        studentIds: asStringArray(w.studentIds)
      };
      const existing = byKey.get(clean.key);
      if (!existing) {
        byKey.set(clean.key, clean);
        continue;
      }
      const mergedStudentIds = [...existing.studentIds];
      for (const id of clean.studentIds) {
        if (!mergedStudentIds.includes(id)) mergedStudentIds.push(id);
      }
      const wTime = clean.lastWrongAt ? Date.parse(clean.lastWrongAt) : 0;
      const eTime = existing.lastWrongAt ? Date.parse(existing.lastWrongAt) : 0;
      const latest = wTime >= eTime ? clean : existing;
      byKey.set(clean.key, {
        ...existing,
        ...latest,
        incorrectCount: Math.max(existing.incorrectCount, clean.incorrectCount),
        studentIds: mergedStudentIds,
        arabic: existing.arabic || clean.arabic,
        correctAnswer: existing.correctAnswer || clean.correctAnswer
      });
    }
  }
  return [...byKey.values()].sort(
    (a, b) =>
      (b.incorrectCount || 0) - (a.incorrectCount || 0) ||
      (Date.parse(b.lastWrongAt || '') || 0) - (Date.parse(a.lastWrongAt || '') || 0)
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
  const wantedIds = asStringArray(options?.studentIds).map(cleanStudentId).filter(Boolean);
  const wanted = wantedIds.length ? new Set(wantedIds) : null;
  const seen = new Set<string>();
  for (const sub of Array.isArray(submissions) ? submissions : []) {
    // Review23 R6: a null submission/response crashed prune (collect
    // above already guards both).
    if (!sub || typeof sub !== 'object') continue;
    const studentId = asString(sub.studentId).trim();
    if (wanted && studentId && !wanted.has(studentId)) continue;
    if (wanted && !studentId) continue;
    for (const r of Array.isArray(sub.responses) ? sub.responses : []) {
      if (!r || typeof r !== 'object' || ideaFlag(r.pendingServerGrading)) continue;
      const key = normalizeReviewWordKey(asString(r.germanWord));
      if (key) seen.add(key);
    }
  }
  // R23 R14: a stored key that was never normalized ('Hund') never
  // matched the normalized seen/fresh keys, so a learned word stayed
  // on the review list forever (merge normalized, prune didn't).
  return (Array.isArray(stored) ? stored : []).filter((w) => {
    if (!w || typeof w !== 'object' || !asString(w.key)) return false;
    const key = normalizeReviewWordKey(w.key);
    return !seen.has(key) || freshKeys.has(key);
  });
}

// --- Persisted per-student review list (localStorage).
// No natural Firestore spot exists for this list (submissions are the
// persisted source of truth; the list itself is a teacher-side suggestion
// cache), so it lives in a localStorage key per studentId, merged with fresh
// submission data every time the homework modal opens for the group.
// R23 R19: a padded student id split the review list across two
// storage keys; whitespace-only/dup rows and another student's id in
// studentIds survived load/save.
// R23 R38b: '٤٢'/'４２'/ZW twins split one student's review list
// across storage keys and filtered their wrong words out.
const cleanStudentId = (studentId: unknown): string =>
  typeof studentId === 'string' || typeof studentId === 'number'
    ? String(studentId).normalize('NFKC')
        .replace(/[\u200b-\u200f\ufeff]/g, '').trim()
        .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10))
    : '';

export function reviewListStorageKey(studentId: string): string {
  return `gluck_homework_review_${cleanStudentId(studentId)}`;
}

export function dismissedReviewKeysStorageKey(studentId: string): string {
  return `gluck_homework_review_dismissed_${cleanStudentId(studentId)}`;
}

export function loadReviewList(studentId: string): HomeworkReviewWord[] {
  const cleanId = cleanStudentId(studentId);
  if (!cleanId || typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(reviewListStorageKey(cleanId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    return parsed
      .filter((w) => w && typeof w.germanWord === 'string' && w.germanWord.trim())
      .map((w) => ({
        ...w,
        key: normalizeReviewWordKey(asString(w.key) || w.germanWord),
        germanWord: w.germanWord.trim(),
        arabic: asString(w.arabic).trim() || undefined,
        correctAnswer: asString(w.correctAnswer).trim() || undefined,
        incorrectCount: asCount(w.incorrectCount),
        // R23 R28: a far-future lastWrongAt pinned the sort forever
        // (merge already clamped; load did not).
        lastWrongAt:
          typeof w.lastWrongAt === 'string' && Number.isFinite(Date.parse(w.lastWrongAt))
            ? new Date(Math.min(Date.parse(w.lastWrongAt), Date.now())).toISOString()
            : undefined,
        ...(asString(w.assignmentId).trim()
          ? { assignmentId: asString(w.assignmentId).trim() } : {}),
        ...(asString(w.assignmentTitle).trim()
          ? { assignmentTitle: asString(w.assignmentTitle).trim() } : {}),
        studentIds: [cleanId]
      }))
      .filter((w) => w.key && w.incorrectCount > 0 &&
        !seen.has(w.key) && (seen.add(w.key), true))
      .slice(0, 100);
  } catch {
    return [];
  }
}

export function saveReviewList(studentId: string, words: HomeworkReviewWord[]): void {
  const cleanId = cleanStudentId(studentId);
  if (!cleanId || typeof localStorage === 'undefined') return;
  try {
    const seen = new Set<string>();
    const trimmed = (Array.isArray(words) ? words : [])
      .filter((w) => w && asString(w.germanWord).trim())
      .map((w) => ({
        key: normalizeReviewWordKey(asString(w.key) || w.germanWord),
        germanWord: asString(w.germanWord).trim(),
        ...(asString(w.arabic).trim() ? { arabic: asString(w.arabic).trim() } : {}),
        ...(asString(w.correctAnswer).trim()
          ? { correctAnswer: asString(w.correctAnswer).trim() }
          : {}),
        incorrectCount: asCount(w.incorrectCount),
        ...(typeof w.lastWrongAt === 'string' && Number.isFinite(Date.parse(w.lastWrongAt))
          ? { lastWrongAt: new Date(Math.min(Date.parse(w.lastWrongAt), Date.now())).toISOString() }
          : {}),
        ...(asString(w.assignmentId).trim()
          ? { assignmentId: asString(w.assignmentId).trim() } : {}),
        ...(asString(w.assignmentTitle).trim()
          ? { assignmentTitle: asString(w.assignmentTitle).trim() } : {}),
        studentIds: [cleanId]
      }))
      .filter((w) => w.key && w.incorrectCount > 0 &&
        !seen.has(w.key) && (seen.add(w.key), true))
      .slice(0, 100);
    localStorage.setItem(reviewListStorageKey(cleanId), JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors — the list is re-derived from submissions.
  }
}

/** Keys the teacher explicitly removed from a student's review list. */
export function loadDismissedReviewKeys(studentId: string): string[] {
  if (!cleanStudentId(studentId) || typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(dismissedReviewKeysStorageKey(studentId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    // R23 R28: stored dismissals returned unnormalized/duplicated.
    return Array.isArray(parsed)
      ? [...new Set(parsed
          .map((k) => normalizeReviewWordKey(asString(k)))
          .filter(Boolean))]
      : [];
  } catch {
    return [];
  }
}

export function dismissReviewWord(studentId: string, key: string): void {
  if (!cleanStudentId(studentId) || !key || typeof localStorage === 'undefined') return;
  try {
    // Review20 fix3 (army19 #9): keep the NEWEST 200 dismissals
    // (re-dismissing refreshes recency) — slice(0, 200) kept the
    // oldest and silently dropped every dismissal past 200.
    const normalizedKey = normalizeReviewWordKey(key);
    if (!normalizedKey) return;
    const next = [
      ...loadDismissedReviewKeys(studentId).filter(
        (k) => normalizeReviewWordKey(k) !== normalizedKey
      ),
      normalizedKey
    ].slice(-200);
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
  const list = Array.isArray(words) ? words.filter((w) => w && typeof w === 'object') : [];
  // R23 R14: dismissal keys / word keys stored unnormalized
  // (' HUND ' vs 'Hund') never matched, so dismissed words returned.
  const keys = asStringArray(dismissedKeys)
    .map((k) => normalizeReviewWordKey(k))
    .filter(Boolean);
  if (!keys.length) return [...list];
  const dismissed = new Set(keys);
  return list.filter((w) => !dismissed.has(normalizeReviewWordKey(asString(w.key))));
}

/** Turn a review word into a homework item (id namespaced so it never collides with set items). */
export function reviewWordToLernstudioItem(word: HomeworkReviewWord): LernstudioItem {
  const safe = word && typeof word === 'object' ? word : ({} as HomeworkReviewWord);
  // R23 R28: an unnormalized key (' HUND ') minted a second item id,
  // and a missing key collapsed every word onto 'review:'.
  return {
    id: `review:${normalizeReviewWordKey(asString(safe.key) || asString(safe.germanWord))}`,
    german: asString(safe.germanWord).normalize('NFC').trim(),
    arabic: asString(safe.arabic).trim()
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
  // R23 R25: padded id/url/matched ids never matched the (trimmed)
  // filter, a whitespace matchedGroupId counted as another group's,
  // and epoch startDatetime sorted as oldest.
  const rawList = [...(Array.isArray(recordings) ? recordings : [])]
    .filter(
      (r) => r && typeof r.id === 'string' && r.id.trim() && typeof r.recordingUrl === 'string' && r.recordingUrl.trim() !== ''
    )
    .map((r) => ({ ...r, id: r.id.trim(), recordingUrl: r.recordingUrl.trim() }));
  const timeOf = (r: GrainDiscoveredRecording) => {
    const raw: unknown = r.startDatetime;
    const ms = typeof raw === 'number' ? raw
      : typeof raw === 'string' && /^\d+$/.test(raw.trim()) ? Number(raw.trim())
      : Date.parse(asString(raw));
    return Number.isFinite(ms) ? ms : 0;
  };
  const byNewest = (a: GrainDiscoveredRecording, b: GrainDiscoveredRecording) =>
    timeOf(b) - timeOf(a);
  // R8: duplicate recording ids dealt the same recording twice in
  // the picker — keep the newest copy of each id.
  const seenIds = new Set<string>();
  const list = [...rawList].sort(byNewest).filter((r) => {
    if (seenIds.has(r.id)) return false;
    seenIds.add(r.id);
    return true;
  });
  const groupId = asString(options?.groupId).trim();
  const studentIds = new Set(asStringArray(options?.studentIds));
  if (!options || typeof options !== 'object') {
    return [...list].sort(byNewest).slice(0, HOMEWORK_RECORDING_LIMIT);
  }
  // R8: a supplied-but-junk/empty filter used to fall back to
  // "everything", surfacing other groups'/students' matched
  // recordings in this homework's picker. Unmatched only then.
  const isMatched = (r: GrainDiscoveredRecording) =>
    (groupId !== '' && asString(r.matchedGroupId).trim() === groupId) ||
    asStringArray(r.matchedStudentIds).some((id) => studentIds.has(id));
  const isUnmatched = (r: GrainDiscoveredRecording) =>
    !asString(r.matchedGroupId).trim() && asStringArray(r.matchedStudentIds).length === 0;
  const matched = list.filter(isMatched).sort(byNewest);
  const unmatched = list.filter((r) => !isMatched(r) && isUnmatched(r)).sort(byNewest);
  return [...matched, ...unmatched].slice(0, HOMEWORK_RECORDING_LIMIT);
}

/** The teacher-facing recording choice, stored on the assignment (B7). */
export function toLinkedRecording(rec: GrainDiscoveredRecording): HomeworkLinkedRecording {
  const safe = rec && typeof rec === 'object' ? rec : ({} as GrainDiscoveredRecording);
  // R23 R19: a padded/non-http recording URL was stored verbatim on
  // the assignment (rendered as a link for parents).
  const rawUrl = asString(safe.recordingUrl).trim();
  const url = /^https?:\/\//i.test(rawUrl) ? rawUrl : '';
  // R23 R28: an epoch startDatetime was dropped and a padded
  // sourcePlatform stored verbatim.
  const rawStart: unknown = safe.startDatetime;
  const recordedAt = typeof rawStart === 'number' && Number.isFinite(rawStart) && rawStart > 0
    ? new Date(rawStart).toISOString()
    : asString(rawStart).trim();
  return {
    id: asString(safe.id).trim(),
    url,
    ...(asString(safe.title).trim() ? { title: asString(safe.title).trim() } : {}),
    ...(recordedAt ? { recordedAt } : {}),
    ...(asString(safe.sourcePlatform).trim()
      ? { sourcePlatform: asString(safe.sourcePlatform).trim() } : {})
  };
}
