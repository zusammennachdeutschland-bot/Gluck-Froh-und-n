import { HomeworkSubmission } from './homeworkTypes';
import { resolveHomeworkApiUrl } from './firebaseCloudSync';

export const HOMEWORK_CHECKPOINT_INTERVAL = 10;

// R23 R29: Arabic-Indic/Persian digit strings ('١٠') read as NaN via
// Number(), so checkpoints never fired and totals collapsed.
const ckptNumber = (v: unknown): number => {
  if (typeof v === 'number') return v;
  if (typeof v === 'string' && v.trim()) {
    // R23 R30: grouped totals ('1,000' / '١٬٠٠٠') read as 1 via the
    // decimal-comma replace, collapsing the denominator to the
    // answered count. Thousands groups drop; a lone comma is decimal.
    let s = v.trim()
      .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10))
      .replace(/٪|%/g, '')
      .trim();
    if (/^[+-]?\d{1,3}([,٬]\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/[,٬]/g, '');
    else s = s.replace('٫', '.').replace(',', '.');
    return Number(s);
  }
  return NaN;
};
const ckptFlag = (v: unknown): boolean =>
  v === true || v === 1
  || (typeof v === 'string' && ['true', '1', 'yes', 'on'].includes(v.trim().toLowerCase()));
const ckptId = (v: unknown): string =>
  typeof v === 'string' ? v.trim()
  : typeof v === 'number' && Number.isFinite(v) ? String(v) : '';

export function shouldSendProgressCheckpoint(params: {
  answeredCount: number;
  totalQuestions: number;
  lastSyncedAnsweredCount: number;
  interval?: number;
}): boolean {
  // R23 R17: an Infinity interval wedged checkpoints off forever and
  // an Infinity total made answered>=total never true but also never
  // checkpointed via the interval math; non-finite falls back safely.
  const rawInterval = ckptNumber(params?.interval);
  const interval = Number.isFinite(rawInterval) && rawInterval > 0
    ? Math.max(1, rawInterval)
    : HOMEWORK_CHECKPOINT_INTERVAL;
  const finiteOr = (v: unknown) => {
    const n = ckptNumber(v);
    return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
  };
  const answeredCount = finiteOr(params?.answeredCount);
  // Infinity total = unknown-length deck: treat as larger than answered.
  const totalQuestions = params?.totalQuestions === Infinity
    ? answeredCount + 1
    : finiteOr(params?.totalQuestions);
  const lastSynced = finiteOr(params?.lastSyncedAnsweredCount);

  // Never emit a progress checkpoint on the final question: final completion sends 1 authoritative request directly.
  if (answeredCount <= 0 || totalQuestions <= 0 || answeredCount >= totalQuestions) {
    return false;
  }

  return answeredCount - lastSynced >= interval;
}

// R23 R31: duplicate questionId rows (padded/numeric twins) and
// corrupt rows (null/junk/no identity) double-counted the score and
// the denominator, and faked completion in the exit gate — server
// grading is first-wins per questionId, so the checkpoint must be
// too. Identity falls back to exercise/item/verb id, then the word.
function dedupeCheckpointResponses(responses: unknown): any[] {
  const rows = Array.isArray(responses) ? responses : [];
  const seen = new Set<string>();
  const out: any[] = [];
  for (const r of rows) {
    if (!r || typeof r !== 'object' || Array.isArray(r)) continue;
    const identity = ckptId(r.questionId) || ckptId(r.exerciseId)
      || ckptId(r.itemId) || ckptId(r.verbId) || ckptId(r.id)
      || (typeof r.germanWord === 'string' && r.germanWord.trim()
        ? `word:${r.germanWord.trim().toLowerCase()}` : '');
    if (!identity || seen.has(identity)) continue;
    seen.add(identity);
    out.push(r);
  }
  return out;
}

export function buildInProgressCheckpointSubmission(
  submission: HomeworkSubmission
): HomeworkSubmission {
  const safeResponses = dedupeCheckpointResponses(submission?.responses);
  // R23 R17: Infinity/fractional totals persisted verbatim (score% 0,
  // total Infinity in JSON as null on the server).
  const rawTotal = ckptNumber(submission?.totalQuestions);
  const totalQuestions = Math.max(
    safeResponses.length,
    Number.isFinite(rawTotal) ? Math.max(0, Math.floor(rawTotal)) : 0
  );
  // R23 R26: isCorrect:'false' (truthy string) inflated the score.
  const correctCount = safeResponses.filter((r) => ckptFlag(r?.isCorrect)).length;
  const pct = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;

  return {
    ...submission,
    // R23 R30: the submission id IS the server doc identity (the API
    // trims it before doc(subId)) — a padded/numeric id in the
    // keepalive payload split dedupe/chains/pending from the clean
    // twin and could land an older body after a newer one.
    id: ckptId(submission?.id) || submission?.id,
    assignmentId: ckptId(submission?.assignmentId) || submission?.assignmentId,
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
  const responses = dedupeCheckpointResponses(submission.responses);
  const compactAnswers = responses
    .map(
      (r) =>
        // R23 R29: isCorrect:'false' signed identically to true, so a
        // corrected answer deduped away as unchanged progress.
        `${ckptId(r?.questionId)}:${r?.studentAnswer || ''}:${ckptFlag(r?.isCorrect) ? 1 : 0}`
    )
    .join('|');
  // F1: bonus-card points/streak/time changes with identical answers
  // must not dedupe away.
  const gamRaw = (submission as any).gamification;
  const gam = gamRaw && typeof gamRaw === 'object' ? gamRaw : {};
  // R23R17 (grain/sync): a bare-string appliedBonusRoundIds crashed
  // .join and lost the whole exit checkpoint.
  const bonusIds = Array.isArray(gam.appliedBonusRoundIds)
    ? gam.appliedBonusRoundIds.map((v: unknown) => ckptId(v)).join(',')
    : ckptId(gam.appliedBonusRoundIds);
  return `${ckptId(submission.id)}::${responses.length}::${submission.goldEarned ?? 0}::${submission.maxStreak ?? 0}::${gam.points ?? ''}::${gam.streak ?? ''}::${gam.timeRemainingSeconds ?? ''}::${bonusIds}::${compactAnswers}`;
}

function getUtf8ByteLength(str: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str).byteLength;
  }
  return unescape(encodeURIComponent(str)).length;
}

export function serializeKeepaliveCheckpointBody(bodyObj: Record<string, any>): string {
  // R23 R30: identity fields canonicalised BEFORE the size check —
  // the small-body fast path returned a padded id/assignmentId/
  // ownerUid verbatim (server doc identity / owner match).
  if (bodyObj && typeof bodyObj === 'object') {
    bodyObj = { ...bodyObj };
    for (const k of ['id', 'assignmentId', 'ownerUid', 'shortId', 'token', 'studentId']) {
      if (bodyObj[k] !== undefined && bodyObj[k] !== null) {
        const clean = ckptId(bodyObj[k]);
        if (clean) bodyObj[k] = clean;
      }
    }
    // R23 R31: a directly-serialised body bypassed the build dedupe.
    if (Array.isArray(bodyObj.responses)) {
      bodyObj.responses = dedupeCheckpointResponses(bodyObj.responses);
    }
  }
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
  // R23 R12: a verbose TOP-LEVEL field (note/snapshot) survived both
  // stages and busted the keepalive cap on its own. Truncate long
  // top-level strings / drop long top-level arrays; answers and the
  // short id/token fields are untouched. Responses are never dropped
  // here — an over-cap body still goes to the pending-flush path.
  const trimmedTop: Record<string, any> = {};
  for (const [k, v] of Object.entries(bodyObj)) {
    if (k === 'responses') continue;
    if (typeof v === 'string' && v.length > 500) trimmedTop[k] = v.slice(0, 500);
    else if (Array.isArray(v) && JSON.stringify(v).length > 2000) continue;
    else trimmedTop[k] = v;
  }
  const compactObj: Record<string, any> = {
    ...trimmedTop,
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
      // R23 R30: padded ids / Arabic missingIndex / isVerbQuestion:
      // 'false' (truthy) survived compaction as wrong identity/flags.
      questionId: ckptId(r?.questionId).slice(0, 48),
      questionType: String(r?.questionType || '').trim().slice(0, 24),
      ...(ckptId(r?.itemId) ? { itemId: ckptId(r.itemId).slice(0, 64) } : {}),
      ...(ckptId(r?.exerciseId) ? { exerciseId: ckptId(r.exerciseId).slice(0, 64) } : {}),
      ...(r?.expectedField ? { expectedField: String(r.expectedField).trim().slice(0, 32) } : {}),
      ...(r?.grammarType ? { grammarType: String(r.grammarType).trim().slice(0, 32) } : {}),
      ...(Number.isInteger(ckptNumber(r?.missingIndex)) && ckptNumber(r?.missingIndex) >= 0
        ? { missingIndex: ckptNumber(r.missingIndex) } : {}),
      ...(Array.isArray(r?.missingIndices)
        ? { missingIndices: r.missingIndices.map((v: unknown) => ckptNumber(v))
            .filter((v: number) => Number.isInteger(v) && v >= 0).slice(0, 8) } : {}),
      ...(ckptFlag(r?.isVerbQuestion) ? { isVerbQuestion: true } : {}),
      ...(ckptId(r?.verbId) ? { verbId: ckptId(r.verbId).slice(0, 64) } : {}),
      ...(r?.infinitive ? { infinitive: String(r.infinitive).slice(0, 64) } : {}),
      ...(r?.subject ? { subject: String(r.subject).slice(0, 64) } : {}),
      germanWord: String(r?.germanWord || '').slice(0, 64),
      studentAnswer: String(r?.studentAnswer || '').slice(0, 64),
      correctAnswer: String(r?.correctAnswer || '').slice(0, 64),
      // R23 R29: Boolean('false') compacted a wrong answer to correct
      // on the server; Arabic-digit seconds became NaN -> null.
      isCorrect: ckptFlag(r?.isCorrect),
      timeSpentSeconds: Math.max(0, ckptNumber(r?.timeSpentSeconds) || 0)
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
  // R23 R29: a padded/numeric id stored under a different key than the
  // clean clear/flush looked up — the pending copy was never cleared
  // and re-sent forever.
  return `${PENDING_EXIT_CHECKPOINT_KEY_PREFIX}${ckptId(submissionId)}`;
}

function readPendingExitCheckpointKeys(): string[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(PENDING_EXIT_CHECKPOINT_KEY_PREFIX)) keys.push(key);
    }
    return keys;
  } catch {
    return [];
  }
}

// R23 R30: legacy entries stored under a PADDED key (pre-R29) were
// invisible to the clean-key get/remove — flush read null, cleared
// the clean key (a no-op) and the padded copy re-sent forever.
function pendingKeysFor(submissionId: string): string[] {
  const id = ckptId(submissionId);
  if (!id) return [];
  return readPendingExitCheckpointKeys().filter(
    (k) => ckptId(k.slice(PENDING_EXIT_CHECKPOINT_KEY_PREFIX.length)) === id);
}

function canonicalCheckpointBodyJson(bodyJson: string): string {
  try {
    const parsed = JSON.parse(bodyJson);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return bodyJson;
    return serializeKeepaliveCheckpointBody(parsed);
  } catch {
    return bodyJson;
  }
}

export function storePendingExitCheckpoint(submissionId: string, bodyJson: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (!ckptId(submissionId) || typeof bodyJson !== 'string' || !bodyJson) return;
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
    for (const key of pendingKeysFor(submissionId)) localStorage.removeItem(key);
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
    for (const key of pendingKeysFor(submissionId)) {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const stored = JSON.parse(raw) as { bodyJson?: string } | null;
      // A legacy padded body canonicalises to the sent body.
      if (stored?.bodyJson === sentBodyJson
        || (typeof stored?.bodyJson === 'string'
          && canonicalCheckpointBodyJson(stored.bodyJson) === sentBodyJson)) {
        localStorage.removeItem(key);
      }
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
  const keys = readPendingExitCheckpointKeys();
  if (keys.length === 0) return 0;
  pendingExitCheckpointFlushInFlight = true;
  let flushed = 0;
  try {
    const url = resolveHomeworkApiUrl('/api/homework/submit');
    // R23 R31: padded + clean pending twins for one submission both
    // flushed in storage order — the older body could land last and
    // regress progress, and the surviving twin re-sent next flush.
    // Group by canonical id, send only the newest savedAt body once.
    const savedAtMs = (v: unknown): number => {
      const ms = typeof v === 'number' ? v
        : typeof v === 'string' ? Date.parse(v) : NaN;
      return Number.isFinite(ms) ? ms : -Infinity;
    };
    const readEntry = (key: string) => {
      try {
        const raw =
          typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
        const stored = raw ? JSON.parse(raw) : null;
        return stored && typeof stored.bodyJson === 'string' && stored.bodyJson
          ? { key, bodyJson: stored.bodyJson as string, savedAt: savedAtMs(stored.savedAt) }
          : null;
      } catch {
        return null;
      }
    };
    const byId = new Map<string, string[]>();
    for (const key of keys) {
      const id = ckptId(key.slice(PENDING_EXIT_CHECKPOINT_KEY_PREFIX.length));
      if (!id) continue;
      byId.set(id, [...(byId.get(id) ?? []), key]);
    }
    for (const [id, idKeys] of byId) {
      if (exceptSubmissionId && id === ckptId(exceptSubmissionId)) continue;
      const entries = idKeys.map(readEntry).filter(Boolean) as
        Array<{ key: string; bodyJson: string; savedAt: number }>;
      for (const key of idKeys) {
        if (!entries.some((e) => e.key === key)) {
          try { localStorage.removeItem(key); } catch {}
        }
      }
      if (entries.length === 0) continue;
      entries.sort((a, b) => b.savedAt - a.savedAt);
      const newest = entries[0];
      // R23 R30: a stored body may still carry the padded id.
      const bodyJson = canonicalCheckpointBodyJson(newest.bodyJson);
      const clearTwins = () => {
        // Clear every twin at-or-older than the delivered body; a
        // newer body stored while this send was in flight survives.
        for (const key of pendingKeysFor(id)) {
          const entry = readEntry(key);
          if (!entry || entry.savedAt <= newest.savedAt) {
            try { localStorage.removeItem(key); } catch {}
          }
        }
      };
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: bodyJson
        });
        if (res && typeof res.ok === 'boolean' && res.ok) {
          clearTwins();
          flushed++;
        } else if (res && TERMINAL_CHECKPOINT_STATUSES.has(res.status)) {
          clearTwins();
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
  // R23 R30: ONE canonical id for payload, signature, send chain and
  // pending store — padded/numeric twins split every one of them.
  const submissionId = ckptId(submission?.id);
  if (!submission || !submissionId || !ckptId(submission.assignmentId)) {
    return false;
  }
  // R23R17 (grain/sync): legacy casing/whitespace ('Completed',
  // ' completed ') bypassed this gate and the exit checkpoint
  // downgraded a completed submission back to in_progress.
  const statusToken = typeof submission.status === 'string'
    ? submission.status.trim().toLowerCase().replace(/[\s-]+/g, '_')
    : '';
  // R23 R30: completedAt:'false'/'0' is unset, not a completion stamp.
  const completedAtSet = typeof submission.completedAt === 'string'
    ? !['', 'false', 'no', 'off', '0', 'null', 'undefined']
        .includes(submission.completedAt.trim().toLowerCase())
    : typeof submission.completedAt === 'number'
      ? submission.completedAt > 0
      : Boolean(submission.completedAt);
  if (['completed', 'submitted', 'done', 'finished'].includes(statusToken) || completedAtSet) {
    return false;
  }

  const safeResponses = dedupeCheckpointResponses(submission.responses);
  const totalQuestions = Math.max(safeResponses.length, ckptNumber(submission.totalQuestions) || 0);
  // Never emit an exit checkpoint when 0 questions are answered or when all questions are answered
  // (final question always triggers automatic completion instead).
  if (safeResponses.length <= 0 || (totalQuestions > 0 && safeResponses.length >= totalQuestions)) {
    return false;
  }

  const signature = computeCheckpointProgressSignature(submission);
  if (lastExitCheckpointSignatureById.get(submissionId) === signature) {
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
  void flushPendingExitCheckpoints(submissionId);

  const payload = buildInProgressCheckpointSubmission(submission);
  const url = resolveHomeworkApiUrl('/api/homework/submit');
  const urlParams =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location?.search || '')
      : null;
  const resolvedToken = ckptId(options?.shareToken) || (urlParams?.get('token') || '').trim();
  const pathMatch =
    typeof window !== 'undefined'
      ? (window.location?.pathname || '').match(/^\/Herr-Abdul-rahman\/([A-Za-z0-9]+)/i)
      : null;
  const resolvedShortId = ckptId(options?.shortId) || (pathMatch?.[1] || '').trim();

  const bodyJson = serializeKeepaliveCheckpointBody({
    ...payload,
    ...(resolvedToken ? { token: resolvedToken } : {}),
    ...(resolvedShortId ? { shortId: resolvedShortId } : {}),
    ...(payload.ownerUid ? { ownerUid: payload.ownerUid } : {})
  });

  if (getUtf8ByteLength(bodyJson) > 63 * 1024) {
    // Too big for keepalive: keep it pending; the flush path sends it
    // without keepalive instead of dropping the progress.
    storePendingExitCheckpoint(submissionId, bodyJson);
    return false;
  }

  // P2-23: offline (or no fetch) no longer drops the progress — store it
  // locally for the next online event / checkpoint attempt.
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    storePendingExitCheckpoint(submissionId, bodyJson);
    return false;
  }
  if (typeof fetch !== 'function') {
    storePendingExitCheckpoint(submissionId, bodyJson);
    return false;
  }

  // Serialize per submission (see exitCheckpointChains). If an older
  // send is still in flight, persist this newer body first so a page
  // death while waiting cannot lose it.
  const priorSend = exitCheckpointChains.get(submissionId);
  let releaseSend: () => void = () => {};
  const mySend = new Promise<void>((resolve) => {
    releaseSend = resolve;
  });
  exitCheckpointChains.set(submissionId, mySend);
  if (priorSend) {
    storePendingExitCheckpoint(submissionId, bodyJson);
    await priorSend;
  }
  inFlightExitCheckpointIds.add(submissionId);
  lastExitCheckpointSignatureById.set(submissionId, signature);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: bodyJson
    });
    if (res && typeof res.ok === 'boolean' && !res.ok) {
      lastExitCheckpointSignatureById.delete(submissionId);
      if (TERMINAL_CHECKPOINT_STATUSES.has(res.status)) {
        clearPendingExitCheckpointIfUnchanged(submissionId, bodyJson);
      } else {
        // S7-35: 4xx is NOT success — keep pending for retry.
        storePendingExitCheckpoint(submissionId, bodyJson);
      }
      return false;
    }
    clearPendingExitCheckpointIfUnchanged(submissionId, bodyJson);
    return true;
  } catch {
    lastExitCheckpointSignatureById.delete(submissionId);
    storePendingExitCheckpoint(submissionId, bodyJson);
    return false;
  } finally {
    inFlightExitCheckpointIds.delete(submissionId);
    if (exitCheckpointChains.get(submissionId) === mySend) {
      exitCheckpointChains.delete(submissionId);
    }
    releaseSend();
  }
}

