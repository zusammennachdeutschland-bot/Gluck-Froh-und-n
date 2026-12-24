import { HomeworkSubmission } from './homeworkTypes';
import { resolveHomeworkApiUrl } from './firebaseCloudSync';

export const HOMEWORK_CHECKPOINT_INTERVAL = 10;

export function shouldSendProgressCheckpoint(params: {
  answeredCount: number;
  totalQuestions: number;
  lastSyncedAnsweredCount: number;
  interval?: number;
}): boolean {
  const interval = Math.max(1, Number(params.interval || HOMEWORK_CHECKPOINT_INTERVAL));
  const answeredCount = Math.max(0, Number(params.answeredCount) || 0);
  const totalQuestions = Math.max(0, Number(params.totalQuestions) || 0);
  const lastSynced = Math.max(0, Number(params.lastSyncedAnsweredCount) || 0);

  // Never emit a progress checkpoint on the final question: final completion sends 1 authoritative request directly.
  if (answeredCount <= 0 || totalQuestions <= 0 || answeredCount >= totalQuestions) {
    return false;
  }

  return answeredCount - lastSynced >= interval;
}

export function buildInProgressCheckpointSubmission(
  submission: HomeworkSubmission
): HomeworkSubmission {
  const safeResponses = Array.isArray(submission.responses) ? submission.responses : [];
  const totalQuestions = Math.max(safeResponses.length, Number(submission.totalQuestions) || 0);
  const correctCount = safeResponses.filter((r) => r && r.isCorrect).length;
  const pct = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;

  return {
    ...submission,
    status: 'in_progress',
    completedAt: '',
    updatedAt: new Date().toISOString(),
    totalQuestions,
    correctAnswersCount: correctCount,
    scorePercentage: pct,
    score: correctCount,
    accuracy: pct,
    accuracyPercent: pct,
    responses: safeResponses
  };
}

/**
 * Browser fetch({ keepalive: true }) enforces a strict 64 KiB body limit across all active requests.
 * We cap individual keepalive checkpoint payloads at 56 KB (UTF-8 bytes) and strip verbose optional
 * prompt/sentence strings if a checkpoint ever approaches the browser limit, preserving all student
 * answers, question IDs, correctness, and scores.
 */
export const MAX_KEEPALIVE_PAYLOAD_BYTES = 56 * 1024;

const lastExitCheckpointSignatureById = new Map<string, string>();
const inFlightExitCheckpointIds = new Set<string>();
// Per-submission send chain: checkpoint sends serialize so an older
// body can never land on the server after a newer one.
const exitCheckpointChains = new Map<string, Promise<void>>();

export function resetExitCheckpointDedupeForTesting(): void {
  lastExitCheckpointSignatureById.clear();
  inFlightExitCheckpointIds.clear();
  exitCheckpointChains.clear();
}

function computeCheckpointProgressSignature(submission: HomeworkSubmission): string {
  const responses = Array.isArray(submission.responses) ? submission.responses : [];
  const compactAnswers = responses
    .map(
      (r) =>
        `${r?.questionId || ''}:${r?.studentAnswer || ''}:${r?.isCorrect ? 1 : 0}`
    )
    .join('|');
  return `${submission.id}::${responses.length}::${submission.goldEarned ?? 0}::${submission.maxStreak ?? 0}::${compactAnswers}`;
}

function getUtf8ByteLength(str: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str).byteLength;
  }
  return unescape(encodeURIComponent(str)).length;
}

export function serializeKeepaliveCheckpointBody(bodyObj: Record<string, any>): string {
  const initialJson = JSON.stringify(bodyObj);
  if (getUtf8ByteLength(initialJson) <= MAX_KEEPALIVE_PAYLOAD_BYTES) {
    return initialJson;
  }

  // Stage 1: Strip verbose optional text fields (promptText, sentence) while preserving all answers & scores
  const compactResponses = Array.isArray(bodyObj.responses)
    ? bodyObj.responses.map((r: any) => {
        if (!r || typeof r !== 'object') return r;
        const { promptText: _p, sentence: _s, ...essential } = r;
        return essential;
      })
    : [];
  const compactObj: Record<string, any> = {
    ...bodyObj,
    responses: compactResponses
  };
  if (compactObj.gamification && typeof compactObj.gamification === 'object') {
    const { bonusHistory: _bh, ...restGam } = compactObj.gamification;
    compactObj.gamification = restGam;
  }
  const stage1Json = JSON.stringify(compactObj);
  if (getUtf8ByteLength(stage1Json) <= MAX_KEEPALIVE_PAYLOAD_BYTES) {
    return stage1Json;
  }

  // Stage 2: Truncate overly long string values inside responses if still above 56 KB
  const ultraCompactObj: Record<string, any> = {
    ...compactObj,
    // S7-35: keep every server-grading identifier; dropping itemId/
    // exerciseId made compacted answers unverifiable and swallowed.
    responses: compactResponses.map((r: any) => ({
      questionId: String(r?.questionId || '').slice(0, 48),
      questionType: String(r?.questionType || '').slice(0, 24),
      ...(r?.itemId ? { itemId: String(r.itemId).slice(0, 64) } : {}),
      ...(r?.exerciseId ? { exerciseId: String(r.exerciseId).slice(0, 64) } : {}),
      ...(r?.expectedField ? { expectedField: String(r.expectedField).slice(0, 32) } : {}),
      ...(r?.grammarType ? { grammarType: String(r.grammarType).slice(0, 32) } : {}),
      ...(Number.isInteger(r?.missingIndex) ? { missingIndex: r.missingIndex } : {}),
      ...(Array.isArray(r?.missingIndices) ? { missingIndices: r.missingIndices.slice(0, 8) } : {}),
      ...(r?.isVerbQuestion ? { isVerbQuestion: true } : {}),
      ...(r?.verbId ? { verbId: String(r.verbId).slice(0, 64) } : {}),
      ...(r?.infinitive ? { infinitive: String(r.infinitive).slice(0, 64) } : {}),
      ...(r?.subject ? { subject: String(r.subject).slice(0, 64) } : {}),
      germanWord: String(r?.germanWord || '').slice(0, 64),
      studentAnswer: String(r?.studentAnswer || '').slice(0, 64),
      correctAnswer: String(r?.correctAnswer || '').slice(0, 64),
      isCorrect: Boolean(r?.isCorrect),
      timeSpentSeconds: Number(r?.timeSpentSeconds || 0)
    }))
  };
  return JSON.stringify(ultraCompactObj);
}

// P2-23 (review 2026-12-02): the exit checkpoint was best-effort only —
// offline (or a failed fetch) dropped the progress with no retry, while
// the final submission has a durable retry queue. A failed checkpoint is
// now stored locally and re-sent on the next online event / checkpoint
// attempt. One entry per submission (the latest progress wins).
export const PENDING_EXIT_CHECKPOINT_KEY_PREFIX = 'gluck_hw_pending_checkpoint_';

function pendingExitCheckpointKey(submissionId: string): string {
  return `${PENDING_EXIT_CHECKPOINT_KEY_PREFIX}${submissionId}`;
}

function readPendingExitCheckpointIds(): string[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const ids: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(PENDING_EXIT_CHECKPOINT_KEY_PREFIX)) {
        ids.push(key.slice(PENDING_EXIT_CHECKPOINT_KEY_PREFIX.length));
      }
    }
    return ids;
  } catch {
    return [];
  }
}

export function storePendingExitCheckpoint(submissionId: string, bodyJson: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(
      pendingExitCheckpointKey(submissionId),
      JSON.stringify({ bodyJson, savedAt: new Date().toISOString() })
    );
  } catch {}
}

export function clearPendingExitCheckpoint(submissionId: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(pendingExitCheckpointKey(submissionId));
  } catch {}
}

/**
 * Review20 army19 (checkpoint race): only clear the stored pending
 * checkpoint if it is still the exact body that was just delivered.
 * A newer checkpoint stored while this send was in flight must not be
 * deleted by the older send's success/terminal handling.
 */
export function clearPendingExitCheckpointIfUnchanged(
  submissionId: string,
  sentBodyJson: string
): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const raw = localStorage.getItem(pendingExitCheckpointKey(submissionId));
    if (!raw) return;
    const stored = JSON.parse(raw) as { bodyJson?: string } | null;
    if (stored?.bodyJson === sentBodyJson) {
      localStorage.removeItem(pendingExitCheckpointKey(submissionId));
    }
  } catch {}
}

// S7-35: only explicit terminal statuses drop a checkpoint; other 4xx
// (400 grading/snapshot lag, 401, 429...) stay pending for retry instead
// of being treated as delivered.
const TERMINAL_CHECKPOINT_STATUSES = new Set([403, 404, 409, 410]);
let pendingExitCheckpointFlushInFlight = false;
let pendingExitCheckpointOnlineListenerRegistered = false;

/** Re-sends stored exit checkpoints. Returns how many were delivered. */
export async function flushPendingExitCheckpoints(exceptSubmissionId?: string): Promise<number> {
  if (pendingExitCheckpointFlushInFlight) return 0;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 0;
  if (typeof fetch !== 'function') return 0;
  const ids = readPendingExitCheckpointIds();
  if (ids.length === 0) return 0;
  pendingExitCheckpointFlushInFlight = true;
  let flushed = 0;
  try {
    const url = resolveHomeworkApiUrl('/api/homework/submit');
    for (const id of ids) {
      if (exceptSubmissionId && id === exceptSubmissionId) continue;
      let stored: { bodyJson?: string } | null = null;
      try {
        const raw =
          typeof localStorage !== 'undefined' ? localStorage.getItem(pendingExitCheckpointKey(id)) : null;
        stored = raw ? JSON.parse(raw) : null;
      } catch {
        stored = null;
      }
      if (!stored?.bodyJson) {
        clearPendingExitCheckpoint(id);
        continue;
      }
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: stored.bodyJson
        });
        if (res && typeof res.ok === 'boolean' && res.ok) {
          clearPendingExitCheckpointIfUnchanged(id, stored.bodyJson);
          flushed++;
        } else if (res && TERMINAL_CHECKPOINT_STATUSES.has(res.status)) {
          clearPendingExitCheckpointIfUnchanged(id, stored.bodyJson);
        }
        // Other 4xx / 5xx / network failure: keep stored for next flush.
      } catch {
        // Network failure — keep it stored for the next flush.
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) break;
    }
  } finally {
    pendingExitCheckpointFlushInFlight = false;
  }
  return flushed;
}

function ensurePendingExitCheckpointOnlineListener(): void {
  if (pendingExitCheckpointOnlineListenerRegistered) return;
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
  pendingExitCheckpointOnlineListenerRegistered = true;
  window.addEventListener('online', () => {
    void flushPendingExitCheckpoints();
  });
}

/**
 * Best-effort keepalive checkpoint when the student exits, hides, or backgrounds
 * the tab/app mid-quiz. Preserves status 'in_progress', deduplicates across multiple
 * exit events (visibilitychange + pagehide + unmount), never re-uploads unchanged progress,
 * and caps the body below the browser 64 KB keepalive limit.
 */
export async function sendExitProgressCheckpointKeepalive(
  submission: HomeworkSubmission,
  options?: {
    shortId?: string;
    shareToken?: string;
  }
): Promise<boolean> {
  if (!submission || !submission.id || !submission.assignmentId) {
    return false;
  }
  if (submission.status === 'completed' || Boolean(submission.completedAt)) {
    return false;
  }

  const safeResponses = Array.isArray(submission.responses) ? submission.responses : [];
  const totalQuestions = Math.max(safeResponses.length, Number(submission.totalQuestions) || 0);
  // Never emit an exit checkpoint when 0 questions are answered or when all questions are answered
  // (final question always triggers automatic completion instead).
  if (safeResponses.length <= 0 || (totalQuestions > 0 && safeResponses.length >= totalQuestions)) {
    return false;
  }

  const signature = computeCheckpointProgressSignature(submission);
  if (lastExitCheckpointSignatureById.get(submission.id) === signature) {
    return false;
  }
  // Review20 army19: a checkpoint with NEWER progress arriving while
  // an older send is in flight used to be dropped outright (exit
  // during the flight lost the newest answers). It now proceeds —
  // same submission doc id, server keeps the latest — and the
  // compare-and-clear below protects its pending copy.

  // P2-23: retry checkpoints stored by earlier failed attempts (except
  // this submission — its fresh checkpoint is sent below), and listen for
  // the browser coming back online.
  ensurePendingExitCheckpointOnlineListener();
  void flushPendingExitCheckpoints(submission.id);

  const payload = buildInProgressCheckpointSubmission(submission);
  const url = resolveHomeworkApiUrl('/api/homework/submit');
  const urlParams =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location?.search || '')
      : null;
  const resolvedToken = (options?.shareToken || urlParams?.get('token') || '').trim();
  const pathMatch =
    typeof window !== 'undefined'
      ? (window.location?.pathname || '').match(/^\/Herr-Abdul-rahman\/([A-Za-z0-9]+)/i)
      : null;
  const resolvedShortId = (options?.shortId || pathMatch?.[1] || '').trim();

  const bodyJson = serializeKeepaliveCheckpointBody({
    ...payload,
    ...(resolvedToken ? { token: resolvedToken } : {}),
    ...(resolvedShortId ? { shortId: resolvedShortId } : {}),
    ...(payload.ownerUid ? { ownerUid: payload.ownerUid } : {})
  });

  if (getUtf8ByteLength(bodyJson) > 63 * 1024) {
    // Too big for keepalive: keep it pending; the flush path sends it
    // without keepalive instead of dropping the progress.
    storePendingExitCheckpoint(submission.id, bodyJson);
    return false;
  }

  // P2-23: offline (or no fetch) no longer drops the progress — store it
  // locally for the next online event / checkpoint attempt.
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    storePendingExitCheckpoint(submission.id, bodyJson);
    return false;
  }
  if (typeof fetch !== 'function') {
    storePendingExitCheckpoint(submission.id, bodyJson);
    return false;
  }

  // Serialize per submission (see exitCheckpointChains). If an older
  // send is still in flight, persist this newer body first so a page
  // death while waiting cannot lose it.
  const priorSend = exitCheckpointChains.get(submission.id);
  let releaseSend: () => void = () => {};
  const mySend = new Promise<void>((resolve) => {
    releaseSend = resolve;
  });
  exitCheckpointChains.set(submission.id, mySend);
  if (priorSend) {
    storePendingExitCheckpoint(submission.id, bodyJson);
    await priorSend;
  }
  inFlightExitCheckpointIds.add(submission.id);
  lastExitCheckpointSignatureById.set(submission.id, signature);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: bodyJson
    });
    if (res && typeof res.ok === 'boolean' && !res.ok) {
      lastExitCheckpointSignatureById.delete(submission.id);
      if (TERMINAL_CHECKPOINT_STATUSES.has(res.status)) {
        clearPendingExitCheckpointIfUnchanged(submission.id, bodyJson);
      } else {
        // S7-35: 4xx is NOT success — keep pending for retry.
        storePendingExitCheckpoint(submission.id, bodyJson);
      }
      return false;
    }
    clearPendingExitCheckpointIfUnchanged(submission.id, bodyJson);
    return true;
  } catch {
    lastExitCheckpointSignatureById.delete(submission.id);
    storePendingExitCheckpoint(submission.id, bodyJson);
    return false;
  } finally {
    inFlightExitCheckpointIds.delete(submission.id);
    if (exitCheckpointChains.get(submission.id) === mySend) {
      exitCheckpointChains.delete(submission.id);
    }
    releaseSend();
  }
}

