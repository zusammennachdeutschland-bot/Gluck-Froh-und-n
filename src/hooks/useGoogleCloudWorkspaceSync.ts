import { useEffect, useRef, useState, useCallback } from 'react';
import { useApp } from '../context/AppContext';
import {
  subscribeTeacherAuth,
  isAutoCloudSyncEnabled,
  uploadWorkspaceToGoogleCloud,
  downloadWorkspaceFromGoogleCloud,
  subscribeToRemoteWorkspaceChanges,
  isFirestoreWriteQuotaExhaustedToday,
  isFirestoreReadQuotaExhausted,
  isQuotaErrorLike,
  BUILTIN_LERNSTUDIO_MAP,
  getCloudSyncControlState,
  acknowledgeAppliedRemoteRevisions,
  extractDocTokensFromBackupJson,
  setLastCloudSyncTime
} from '../services/firebaseWorkspaceSync';
import { storage } from '../services/storageService';

function stripSnapshotTimestamp(jsonStr: string): string {
  return (jsonStr || '')
    .replace(/"timestamp":"[^"]*",?/, '')
    .replace(/,"_cloudDocTokens":\{[^}]*\}/, '')
    .replace(/,"_cloudWorkspaceId":"[^"]*"/, '');
}

/**
 * Checks whether the given JSON backup has any meaningful application workspace data.
 * Checks ALL backup sections:
 * - Core CRM: students, groups, lessons, payments, certificates, notifications, prunedLessonIds
 * - School & HOD: hodStudents, hodComplaints, hodActionPlans, hodVisits, schoolNotes
 * - Finance: financeAccounts, financeCategories, financeTransactions, financeRecurring, financeInstallments, financeNotifications
 * - Homework: homeworkAssignments, homeworkSubmissions
 * - Lernstudio: CUSTOM sets created by teacher (!BUILTIN_LERNSTUDIO_MAP.has(s.id))
 * - Singletons: custom pickerNames, customAiBackgrounds, todos, non-default profile or schoolSettings
 */
export function hasAnyWorkspaceData(jsonStr: string | null): boolean {
  if (!jsonStr) return false;
  try {
    const raw = JSON.parse(jsonStr);
    if (!raw || typeof raw !== 'object') return false;

    if (Array.isArray(raw)) return false;
    // Support both root-level backup properties and nested `data`
    // properties. Round15: an EMPTY root collection (or null) must
    // not erase non-empty nested data — {students:[], data:{students:
    // [...]}} read as an empty workspace.
    const nested = (raw.data && typeof raw.data === 'object' && !Array.isArray(raw.data))
      ? raw.data
      : null;
    const p: Record<string, any> = nested ? { ...nested } : { ...raw };
    if (nested) {
      for (const [key, value] of Object.entries(raw)) {
        if (key === 'data') continue;
        const nestedValue = nested[key];
        const rootEmpty = value === null || value === undefined
          || (Array.isArray(value) && value.length === 0
            && Array.isArray(nestedValue) && nestedValue.length > 0);
        if (!rootEmpty) p[key] = value;
      }
    }
    // A collection of junk ([null, '', 0]) is not workspace data.
    const hasMeaningfulItem = (value: unknown): boolean => Array.isArray(value)
      && value.some((item) => (item !== null && typeof item === 'object')
        || (typeof item === 'string' && item.trim().length > 0)
        || (typeof item === 'number' && Number.isFinite(item) && item !== 0));

    // 1. Check array collections
    const collectionKeys = [
      'students',
      'groups',
      'lessons',
      'payments',
      'certificates',
      'notifications',
      'todos',
      'hodStudents',
      'hodComplaints',
      'hodActionPlans',
      'hodVisits',
      'schoolNotes',
      'financeAccounts',
      'financeCategories',
      'financeTransactions',
      'financeRecurring',
      'financeInstallments',
      'financeNotifications',
      'homeworkAssignments',
      'homeworkSubmissions',
      'pickerNames',
      'prunedLessonIds',
      'inspirationMessages',
      'dismissedDashboardLessons'
    ];

    for (const key of collectionKeys) {
      if (hasMeaningfulItem(p[key])) {
        return true;
      }
    }

    // 2. Check recentlyDeleted (including permanent purge tombstones!)
    const rec = p.recentlyDeleted;
    if (rec && typeof rec === 'object') {
      if (
        (Array.isArray(rec.students) && rec.students.length > 0) ||
        (Array.isArray(rec.groups) && rec.groups.length > 0) ||
        (Array.isArray(rec.lessons) && rec.lessons.length > 0) ||
        (Array.isArray(rec.purgedRecords) && rec.purgedRecords.length > 0)
      ) {
        return true;
      }
    }

    // 3. Check Custom Lernstudio Sets created by teacher
    if (Array.isArray(p.lernstudioSets)) {
      const hasCustomSet = p.lernstudioSets.some(
        (s: any) => s && typeof s.id === 'string' && s.id && !BUILTIN_LERNSTUDIO_MAP.has(s.id)
      );
      if (hasCustomSet) return true;
    }

    // 4. Check custom AI backgrounds
    if (
      (Array.isArray(p.customAiBackgrounds) && p.customAiBackgrounds.length > 0) ||
      (Array.isArray(p.profile?.customAiBackgrounds) && p.profile.customAiBackgrounds.length > 0)
    ) {
      return true;
    }

    // 5. Check teacher profile customization
    if (p.profile && typeof p.profile === 'object') {
      const profileText = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
      if (
        (profileText(p.profile.name) && profileText(p.profile.name) !== 'معلم Glück' && profileText(p.profile.name) !== 'المعلم') ||
        profileText(p.profile.phone) ||
        profileText(p.profile.email) ||
        profileText(p.profile.avatarUrl)
      ) {
        return true;
      }
    }

    // 6. Check schoolSettings customization
    const sch = p.schoolSettings || p.profile?.schoolSettings;
    if (sch && typeof sch === 'object') {
      if (
        (typeof sch.name === 'string' && sch.name.trim() && sch.name.trim() !== 'Glück Deutsch' && sch.name.trim() !== 'مدرستنا') ||
        hasMeaningfulItem(sch.stages)
      ) {
        return true;
      }
    }

    return false;
  } catch {
    return false;
  }
}

function hasLocalStorageRuntime(): boolean {
  try {
    return typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function';
  } catch {
    return false;
  }
}

const inMemoryPendingPushByUid = new Map<string, boolean>();
const inMemoryDurableStorageFallback = new Map<string, string>();
const inMemoryDurablePendingQueueByUid = new Map<string, PendingRemoteQueueItem[]>();

function readDurableString(key: string): string | null {
  if (hasLocalStorageRuntime()) {
    try {
      const val = localStorage.getItem(key);
      if (val !== null) return val;
    } catch {
      // Fall through
    }
  }
  return inMemoryDurableStorageFallback.get(key) ?? null;
}

function writeDurableString(key: string, value: string): void {
  inMemoryDurableStorageFallback.set(key, value);
  if (hasLocalStorageRuntime()) {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Ignore storage errors
    }
  }
}

function removeDurableString(key: string): void {
  inMemoryDurableStorageFallback.delete(key);
  if (hasLocalStorageRuntime()) {
    try {
      localStorage.removeItem(key);
    } catch {
      // Ignore storage errors
    }
  }
}

export function setPendingLocalPushFlag(uid: string, pending: boolean): void {
  if (!uid) return;
  if (pending) {
    inMemoryPendingPushByUid.set(uid, true);
    writeDurableString(`gluck_cloud_pending_local_push_${uid}`, '1');
  } else {
    inMemoryPendingPushByUid.delete(uid);
    removeDurableString(`gluck_cloud_pending_local_push_${uid}`);
  }
}

export function hasPendingLocalPushFlag(uid: string): boolean {
  if (!uid) return false;
  if (inMemoryPendingPushByUid.get(uid)) return true;
  return readDurableString(`gluck_cloud_pending_local_push_${uid}`) === '1';
}

export function clearPendingLocalPushFlag(uid: string): void {
  setPendingLocalPushFlag(uid, false);
}

export interface PendingRemoteQueueItem {
  id: string;
  remoteJsonStr: string;
  docTokens?: Record<string, string>;
  enqueuedAtMs: number;
  attemptCount: number;
}

export const PENDING_REMOTE_QUEUE_KEY_PREFIX = 'gluck_cloud_pending_remote_queue_v2_';

// Offline-queue caps (P1-8): the queue used to grow without bound while the
// app was offline, each item holding a full workspace JSON snapshot.
// - Max 20 queued snapshots: each item is a FULL snapshot, so older items
//   are superseded by newer ones and can be dropped safely.
// - Max 5 MB per item: a single snapshot bigger than that is pathological
//   and would never drain reliably; it is dropped with a warning instead
//   of letting the queue (and IndexedDB) grow without limit.
export const MAX_PENDING_REMOTE_QUEUE_ITEMS = 20;
export const MAX_PENDING_REMOTE_ITEM_BYTES = 5 * 1024 * 1024;

function utf8ByteLength(value: string): number {
  try { return new TextEncoder().encode(value).length; } catch { return value.length; }
}

/** Plain string-valued token map, or undefined for junk/empty. */
function sanitizeDocTokens(value: unknown): Record<string, string> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const out: Record<string, string> = {};
  for (const [key, token] of Object.entries(value as Record<string, unknown>)) {
    if (typeof token === 'string' && token) out[key] = token;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function copyQueueItem(item: PendingRemoteQueueItem): PendingRemoteQueueItem {
  return { ...item, docTokens: item.docTokens ? { ...item.docTokens } : undefined };
}

/**
 * Round15: persisted queue rows are untrusted (older builds, partial
 * writes) — normalize id/attemptCount/enqueuedAtMs/docTokens. Size
 * is NOT filtered here: a >5MB pending snapshot must survive restart
 * (RA-16 zero-loss), the cap only gates the durable-enqueue entry.
 */
function normalizePendingRemoteQueue(parsed: unknown): PendingRemoteQueueItem[] {
  if (!Array.isArray(parsed)) return [];
  const out: PendingRemoteQueueItem[] = [];
  parsed.forEach((item: any, index: number) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return;
    if (typeof item.remoteJsonStr !== 'string' || item.remoteJsonStr.length === 0) return;
    out.push({
      id: typeof item.id === 'string' && item.id ? item.id : `rem_loaded_${index}`,
      remoteJsonStr: item.remoteJsonStr,
      docTokens: sanitizeDocTokens(item.docTokens),
      enqueuedAtMs: Number.isFinite(item.enqueuedAtMs) ? item.enqueuedAtMs : 0,
      attemptCount: Number.isFinite(item.attemptCount)
        ? Math.max(0, Math.floor(item.attemptCount))
        : 0,
    });
  });
  return out;
}

/** Drop superseded snapshots: keep only the newest item per doc-token set, newest-first order preserved, capped at MAX. */
function trimPendingRemoteQueue(queue: PendingRemoteQueueItem[]): PendingRemoteQueueItem[] {
  const seen = new Set<string>();
  const deduped: PendingRemoteQueueItem[] = [];
  for (let i = queue.length - 1; i >= 0; i--) {
    const item = queue[i];
    // Round15: EMPTY/junk docTokens ({}) keyed every snapshot as
    // '[]', so distinct revisions deduped down to the newest only.
    const tokens = sanitizeDocTokens(item.docTokens);
    let tokenKey = `id:${item.id}`;
    if (tokens) {
      try { tokenKey = JSON.stringify(Object.entries(tokens).sort()); } catch { /* keep id key */ }
    }
    if (seen.has(tokenKey)) continue; // an older full snapshot for the same docs
    seen.add(tokenKey);
    deduped.unshift(item);
  }
  return deduped.slice(-MAX_PENDING_REMOTE_QUEUE_ITEMS);
}

export function loadDurablePendingRemoteQueue(uid: string): PendingRemoteQueueItem[] {
  if (!uid) return [];
  const inMem = inMemoryDurablePendingQueueByUid.get(uid);
  if (inMem && Array.isArray(inMem)) {
    return inMem.map(copyQueueItem);
  }

  const key = `${PENDING_REMOTE_QUEUE_KEY_PREFIX}${uid}`;
  const raw = readDurableString(key);
  if (!raw) return [];
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const valid = normalizePendingRemoteQueue(parsed);
    inMemoryDurablePendingQueueByUid.set(uid, valid);
    return valid.map(copyQueueItem);
  } catch {
    return [];
  }
}

export async function loadDurablePendingRemoteQueueAsync(
  uid: string
): Promise<PendingRemoteQueueItem[]> {
  if (!uid) return [];
  const key = `${PENDING_REMOTE_QUEUE_KEY_PREFIX}${uid}`;
  try {
    let raw = await storage.getItem<any>(key);

    // Backward compatibility: If not in storageService yet, check legacy localStorage
    if (!raw && hasLocalStorageRuntime()) {
      try {
        const legacyRaw = localStorage.getItem(key);
        if (legacyRaw) {
          raw = JSON.parse(legacyRaw);
          if (raw) {
            await storage.setItem(key, raw);
            try {
              localStorage.removeItem(key);
            } catch {
              // ignore
            }
          }
        }
      } catch {
        // ignore
      }
    }

    if (!raw) {
      inMemoryDurablePendingQueueByUid.set(uid, []);
      return [];
    }

    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const filtered = normalizePendingRemoteQueue(parsed);
    inMemoryDurablePendingQueueByUid.set(uid, filtered);
    return filtered.map(copyQueueItem);
  } catch (err) {
    console.warn(`[loadDurablePendingRemoteQueueAsync] Failed to load queue for ${key}:`, err);
    return loadDurablePendingRemoteQueue(uid);
  }
}

const saveQueueMutexByUid = new Map<string, Promise<any>>();

async function executeSaveDurablePendingRemoteQueue(
  uid: string,
  queue: PendingRemoteQueueItem[]
): Promise<boolean> {
  if (!uid) return false;
  const key = `${PENDING_REMOTE_QUEUE_KEY_PREFIX}${uid}`;
  const safeQueue = Array.isArray(queue) ? queue : [];

  let previousDurableVal: any = null;
  try {
    previousDurableVal = await storage.getItem<any>(key);
  } catch (readErr) {
    console.warn(`[saveDurablePendingRemoteQueue] Cannot read previous durable queue for ${key}, aborting overwrite:`, readErr);
    return false;
  }

  try {
    // 1. Persist pending remote queue payloads (including empty queue representation []) using IndexedDB/localforage storageService
    await storage.setItem(key, safeQueue);

    // 2. Await writes and verify actual read-back equality before reporting persistence success
    const verified = await storage.verifyDurableReadBackValue(key, safeQueue);
    if (!verified) {
      console.warn(`[saveDurablePendingRemoteQueue] Read-back verification failed for ${key}`);
      if (previousDurableVal !== null && previousDurableVal !== undefined) {
        try {
          await storage.setItem(key, previousDurableVal);
          await storage.verifyDurableReadBackValue(key, previousDurableVal);
        } catch (rollbackErr) {
          console.error(`[saveDurablePendingRemoteQueue] CRITICAL: Rollback persistence failed for ${key}:`, rollbackErr);
        }
      }
      return false;
    }

    if (safeQueue.length === 0) {
      inMemoryDurablePendingQueueByUid.set(uid, []);
      inMemoryDurableStorageFallback.set(key, JSON.stringify([]));
      if (hasLocalStorageRuntime()) {
        try {
          localStorage.removeItem(key);
        } catch {
          // ignore
        }
      }
    } else {
      inMemoryDurablePendingQueueByUid.set(
        uid,
        safeQueue.map(copyQueueItem)
      );
      inMemoryDurableStorageFallback.set(key, JSON.stringify(safeQueue));
    }
    return true;
  } catch (err) {
    console.warn(`[saveDurablePendingRemoteQueue] Failed to persist queue for ${key}:`, err);
    if (previousDurableVal !== null && previousDurableVal !== undefined) {
      try {
        await storage.setItem(key, previousDurableVal);
      } catch (rollbackErr) {
        console.error(`[saveDurablePendingRemoteQueue] CRITICAL: Exception rollback failed for ${key}:`, rollbackErr);
      }
    }
    return false;
  }
}

export function saveDurablePendingRemoteQueue(
  uid: string,
  queue: PendingRemoteQueueItem[]
): Promise<boolean> {
  if (!uid) return Promise.resolve(false);
  const prevPromise = saveQueueMutexByUid.get(uid) || Promise.resolve();
  const currentPromise = prevPromise
    .then(() => executeSaveDurablePendingRemoteQueue(uid, queue))
    .catch(() => executeSaveDurablePendingRemoteQueue(uid, queue));

  saveQueueMutexByUid.set(uid, currentPromise);
  return currentPromise;
}

function areDocTokensEqual(
  a?: Record<string, string>,
  b?: Record<string, string>
): boolean {
  if (!a || !b) return false;
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length === 0 || aKeys.length !== bKeys.length) return false;
  for (const k of aKeys) {
    if (a[k] !== b[k]) return false;
  }
  return true;
}

export async function enqueueDurablePendingRemoteItem(
  uid: string,
  remoteJsonStr: string,
  docTokens?: Record<string, string>
): Promise<PendingRemoteQueueItem | null> {
  if (!uid || typeof remoteJsonStr !== 'string' || !remoteJsonStr) return null;
  // Round15: the cap is BYTES — an Arabic snapshot is ~2 bytes per
  // UTF-16 unit, so .length let ~10MB through a 5MB cap.
  const byteLength = utf8ByteLength(remoteJsonStr);
  if (byteLength > MAX_PENDING_REMOTE_ITEM_BYTES) {
    console.warn(
      `[enqueueDurablePendingRemoteItem] Dropping oversize snapshot (${(byteLength / 1024 / 1024).toFixed(1)} MB > ${(MAX_PENDING_REMOTE_ITEM_BYTES / 1024 / 1024).toFixed(0)} MB cap) for ${uid}`
    );
    return null;
  }
  const extracted = extractDocTokensFromBackupJson(remoteJsonStr);
  const effectiveTokens = sanitizeDocTokens(docTokens) || sanitizeDocTokens(extracted.docTokens);

  const inMem = inMemoryDurablePendingQueueByUid.get(uid);
  let queue = inMem ? [...inMem] : await loadDurablePendingRemoteQueueAsync(uid);
  const last = queue.length > 0 ? queue[queue.length - 1] : null;
  if (
    last &&
    (last.remoteJsonStr === remoteJsonStr ||
      (effectiveTokens && areDocTokensEqual(last.docTokens, effectiveTokens)))
  ) {
    if (effectiveTokens) {
      last.docTokens = { ...(last.docTokens || {}), ...effectiveTokens };
    }
    inMemoryDurablePendingQueueByUid.set(uid, queue);
    const saved = await saveDurablePendingRemoteQueue(uid, queue);
    return saved ? last : null;
  }
  const newItem: PendingRemoteQueueItem = {
    id: `rem_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    remoteJsonStr,
    docTokens: effectiveTokens,
    enqueuedAtMs: Date.now(),
    attemptCount: 0
  };
  queue.push(newItem);
  // Merge consecutive/superseded snapshots and enforce the queue cap:
  // older full snapshots for the same docs are dropped, oldest first.
  // (The new item is newest, so trimming never drops it.)
  queue = trimPendingRemoteQueue(queue);
  inMemoryDurablePendingQueueByUid.set(uid, queue);
  const saved = await saveDurablePendingRemoteQueue(uid, queue);
  if (!saved) {
    inMemoryDurablePendingQueueByUid.set(
      uid,
      queue.filter((item) => item.id !== newItem.id)
    );
    return null;
  }
  return newItem;
}

export async function removeDurablePendingRemoteItem(
  uid: string,
  itemId: string
): Promise<boolean> {
  if (!uid || !itemId) return false;
  const queue = await loadDurablePendingRemoteQueueAsync(uid);
  const next = queue.filter((item) => item.id !== itemId);
  return await saveDurablePendingRemoteQueue(uid, next);
}

export function clearDurablePendingRemoteQueueForTests(uid: string): void {
  if (!uid) return;
  const key = `${PENDING_REMOTE_QUEUE_KEY_PREFIX}${uid}`;
  inMemoryDurablePendingQueueByUid.delete(uid);
  inMemoryDurableStorageFallback.delete(key);
  storage.removeItem(key).catch(() => {});
  if (hasLocalStorageRuntime()) {
    try {
      localStorage.removeItem(key);
    } catch {
      // Ignore
    }
  }
}

export async function clearDurablePendingRemoteQueueForTestsAsync(uid: string): Promise<void> {
  if (!uid) return;
  const key = `${PENDING_REMOTE_QUEUE_KEY_PREFIX}${uid}`;
  inMemoryDurablePendingQueueByUid.delete(uid);
  inMemoryDurableStorageFallback.delete(key);
  await storage.removeItem(key);
  if (hasLocalStorageRuntime()) {
    try {
      localStorage.removeItem(key);
    } catch {
      // Ignore
    }
  }
}

export function clearInMemorySyncQueueCachesForTests(uid?: string): void {
  if (uid) {
    inMemoryDurablePendingQueueByUid.delete(uid);
    inMemoryDurableStorageFallback.delete(`${PENDING_REMOTE_QUEUE_KEY_PREFIX}${uid}`);
    inMemoryPendingPushByUid.delete(uid);
    saveQueueMutexByUid.delete(uid);
  } else {
    inMemoryDurablePendingQueueByUid.clear();
    inMemoryDurableStorageFallback.clear();
    inMemoryPendingPushByUid.clear();
    saveQueueMutexByUid.clear();
  }
}

export interface SerializedSyncCoordinatorOptions {
  uid?: string;
  onApplyRemotePayload: (
    remoteJsonStr: string,
    docTokens?: Record<string, string>
  ) => Promise<boolean>;
  onExecuteLocalPush: () => Promise<boolean>;
  onError?: (err: unknown, phase: 'remote_pull' | 'local_push') => void;
  initialRetryDelayMs?: number;
  maxRetryDelayMs?: number;
  maxAutoRetries?: number;
  autoRetryEnabled?: boolean;
}

export interface SerializedSyncCoordinator {
  enqueueRemoteSnapshot: (
    remoteJsonStr: string,
    docTokens?: Record<string, string>
  ) => Promise<boolean>;
  enqueueLocalPush: () => Promise<boolean>;
  resumePendingWork: () => Promise<boolean>;
  isBusy: () => boolean;
  getPendingRemoteCount: () => number;
  getPendingRemoteItems: () => PendingRemoteQueueItem[];
  hasPendingLocal: () => boolean;
  dispose: () => void;
}

/**
 * Serialized, zero-loss synchronization coordinator with durable pending queue and bounded retry.
 * Guarantees:
 * - Never removes a pending remote snapshot before `onApplyRemotePayload` succeeds.
 * - Persists pending remote snapshots durably (when `uid` is provided) so failed or interrupted imports survive app restarts.
 * - Automatically retries failed remote imports with bounded exponential backoff without requiring a new Firestore snapshot.
 * - Does not allow a failed remote import to permanently block unrelated local pushes, and does not allow local push failures to erase pending remote work.
 * - Deduplicates identical snapshots while preserving distinct ordered revisions.
 */
export function createSerializedSyncCoordinator(
  options: SerializedSyncCoordinatorOptions
): SerializedSyncCoordinator {
  const uid = options.uid || '';
  // Round15: NaN/Infinity retry options spun the retry timer
  // (setTimeout overflow / attemptCount > NaN is always false).
  const initialRetryDelayMs = Number.isFinite(options.initialRetryDelayMs)
    ? Math.min(Math.max(options.initialRetryDelayMs as number, 0), 60 * 1000)
    : 1000;
  const maxRetryDelayMs = Number.isFinite(options.maxRetryDelayMs)
    ? Math.min(Math.max(options.maxRetryDelayMs as number, initialRetryDelayMs), 5 * 60 * 1000)
    : 15000;
  const maxAutoRetries = Number.isFinite(options.maxAutoRetries)
    ? Math.min(Math.max(Math.floor(options.maxAutoRetries as number), 0), 20)
    : 5;
  const autoRetryEnabled = options.autoRetryEnabled ?? true;

  let isRunning = false;
  let isDisposed = false;
  const pendingRemoteQueue: PendingRemoteQueueItem[] = uid
    ? loadDurablePendingRemoteQueue(uid)
    : [];
  let pendingLocalPush = uid ? hasPendingLocalPushFlag(uid) : false;
  let localPushAttemptCount = 0;
  let activeDrainPromise: Promise<boolean> | null = null;
  let retryTimerId: any = null;

  const persistQueueIfNeeded = async (): Promise<boolean> => {
    if (uid) {
      return await saveDurablePendingRemoteQueue(uid, pendingRemoteQueue);
    }
    return true;
  };

  const clearRetryTimer = () => {
    if (retryTimerId !== null) {
      clearTimeout(retryTimerId);
      retryTimerId = null;
    }
  };

  const scheduleBoundedRetry = (attemptCount: number) => {
    if (isDisposed || !autoRetryEnabled || attemptCount > maxAutoRetries) {
      return;
    }
    clearRetryTimer();
    const delay = Math.min(
      maxRetryDelayMs,
      initialRetryDelayMs * Math.pow(2, Math.max(0, attemptCount - 1))
    );
    retryTimerId = setTimeout(() => {
      retryTimerId = null;
      // S8-108: retry also covers a pending local push.
      if (!isDisposed && (pendingRemoteQueue.length > 0 || pendingLocalPush)) {
        drain().catch(() => {});
      }
    }, delay);
  };

  const drain = (): Promise<boolean> => {
    if (isDisposed) return Promise.resolve(false);
    if (isRunning && activeDrainPromise) {
      return activeDrainPromise;
    }

    clearRetryTimer();
    isRunning = true;
    activeDrainPromise = (async () => {
      let lastOutcome = true;
      try {
        while (!isDisposed && (pendingRemoteQueue.length > 0 || pendingLocalPush)) {
          // Process queued remote snapshots first so local state merges remote changes before pushing
          if (pendingRemoteQueue.length > 0) {
            // CRITICAL: Peek the head item; NEVER remove it until onApplyRemotePayload succeeds!
            const headItem = pendingRemoteQueue[0];
            let appliedOk = false;
            try {
              appliedOk = await options.onApplyRemotePayload(
                headItem.remoteJsonStr,
                headItem.docTokens
              );
            } catch (err) {
              appliedOk = false;
              options.onError?.(err, 'remote_pull');
            }

            if (appliedOk) {
              // Remove ONLY the specific headItem that succeeded, preserving any newer snapshots enqueued during import
              const idx = pendingRemoteQueue.findIndex((item) => item.id === headItem.id);
              if (idx !== -1) {
                pendingRemoteQueue.splice(idx, 1);
              }
              const removalPersisted = await persistQueueIfNeeded();
              if (!removalPersisted) {
                // If durable removal fails, restore the item to queue so it is not lost or corrupt
                if (idx !== -1) {
                  pendingRemoteQueue.splice(idx, 0, headItem);
                }
                lastOutcome = false;
                break;
              }
              continue;
            } else {
              lastOutcome = false;
              headItem.attemptCount += 1;
              await persistQueueIfNeeded();

              // Do NOT allow a failed remote import to permanently block a pending local push
              if (!isDisposed && pendingLocalPush) {
                pendingLocalPush = false;
                try {
                  const pushOk = await options.onExecuteLocalPush();
                  if (!pushOk) {
                    lastOutcome = false;
                    // S8-108: restore in-memory flag too (only persisted
                    // flag was set; hasPendingLocal() lied, no retry).
                    pendingLocalPush = true;
                    localPushAttemptCount += 1;
                    if (uid) setPendingLocalPushFlag(uid, true);
                  } else {
                    localPushAttemptCount = 0;
                  }
                } catch (pushErr) {
                  lastOutcome = false;
                  pendingLocalPush = true;
                  localPushAttemptCount += 1;
                  if (uid) setPendingLocalPushFlag(uid, true);
                  options.onError?.(pushErr, 'local_push');
                }
              }

              // Schedule bounded exponential backoff retry for the unapplied remote item
              scheduleBoundedRetry(headItem.attemptCount);
              break;
            }
          }

          if (pendingLocalPush) {
            pendingLocalPush = false;
            try {
              const ok = await options.onExecuteLocalPush();
              if (!ok) {
                lastOutcome = false;
                // S8-108: restore flag + bounded retry; break so the
                // while loop does not spin on the restored flag.
                pendingLocalPush = true;
                localPushAttemptCount += 1;
                if (uid) setPendingLocalPushFlag(uid, true);
                scheduleBoundedRetry(localPushAttemptCount);
                break;
              }
              localPushAttemptCount = 0;
            } catch (err) {
              lastOutcome = false;
              pendingLocalPush = true;
              localPushAttemptCount += 1;
              if (uid) setPendingLocalPushFlag(uid, true);
              options.onError?.(err, 'local_push');
              scheduleBoundedRetry(localPushAttemptCount);
              break;
            }
          }
        }
      } finally {
        isRunning = false;
        activeDrainPromise = null;
      }
      return lastOutcome;
    })();

    return activeDrainPromise;
  };

  return {
    async enqueueRemoteSnapshot(
      remoteJsonStr: string,
      docTokens?: Record<string, string>
    ): Promise<boolean> {
      if (isDisposed || typeof remoteJsonStr !== 'string' || !remoteJsonStr) return false;
      // NOTE: no size cap here by design (RA-16): a >5MB workspace
      // snapshot must queue durably in IndexedDB and drain, unlike
      // the SetupWizard durable-enqueue entry which caps at 5MB.
      const extracted = extractDocTokensFromBackupJson(remoteJsonStr);
      const effectiveTokens = sanitizeDocTokens(docTokens) || sanitizeDocTokens(extracted.docTokens);

      // Coalesce identical consecutive payloads in the pending queue while preserving distinct revisions in order
      const lastQueued =
        pendingRemoteQueue.length > 0
          ? pendingRemoteQueue[pendingRemoteQueue.length - 1]
          : null;
      const isDuplicateOfTail =
        lastQueued !== null &&
        (lastQueued.remoteJsonStr === remoteJsonStr ||
          (effectiveTokens && areDocTokensEqual(lastQueued.docTokens, effectiveTokens)));

      if (!isDuplicateOfTail) {
        const newItem: PendingRemoteQueueItem = {
          id: `rem_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          remoteJsonStr,
          docTokens: effectiveTokens,
          enqueuedAtMs: Date.now(),
          attemptCount: 0
        };
        pendingRemoteQueue.push(newItem);
        const persisted = await persistQueueIfNeeded();
        if (!persisted) {
          const idx = pendingRemoteQueue.findIndex((item) => item.id === newItem.id);
          if (idx !== -1) {
            pendingRemoteQueue.splice(idx, 1);
          }
          return false;
        }
      } else if (lastQueued && effectiveTokens) {
        const prevTokens = lastQueued.docTokens;
        lastQueued.docTokens = { ...(lastQueued.docTokens || {}), ...effectiveTokens };
        const persisted = await persistQueueIfNeeded();
        if (!persisted) {
          lastQueued.docTokens = prevTokens;
          return false;
        }
      }

      return drain();
    },
    enqueueLocalPush(): Promise<boolean> {
      if (isDisposed) return Promise.resolve(false);
      pendingLocalPush = true;
      if (uid) {
        setPendingLocalPushFlag(uid, true);
      }
      return drain();
    },
    async resumePendingWork(): Promise<boolean> {
      if (isDisposed) return false;
      if (uid) {
        const persisted = await loadDurablePendingRemoteQueueAsync(uid);
        for (const item of persisted) {
          const exists = pendingRemoteQueue.some(
            (existing) =>
              existing.id === item.id || existing.remoteJsonStr === item.remoteJsonStr
          );
          if (!exists) {
            pendingRemoteQueue.push(item);
          }
        }
        if (hasPendingLocalPushFlag(uid)) {
          pendingLocalPush = true;
        }
      }
      if (pendingRemoteQueue.length === 0 && !pendingLocalPush) {
        return true;
      }
      return drain();
    },
    isBusy(): boolean {
      return isRunning;
    },
    getPendingRemoteCount(): number {
      return pendingRemoteQueue.length;
    },
    getPendingRemoteItems(): PendingRemoteQueueItem[] {
      return pendingRemoteQueue.map(copyQueueItem);
    },
    hasPendingLocal(): boolean {
      return pendingLocalPush;
    },
    dispose(): void {
      isDisposed = true;
      clearRetryTimer();
    }
  };
}

/**
 * Legacy full-workspace cloud sync hook.
 * Disabled in the P2P-first architecture: general application data (students, groups, lessons,
 * attendance, schedules, payments, finance, certificates, HOD, school notes, Lernstudio sets)
 * is stored locally on Android as the primary source of truth and synchronized across the
 * teacher's devices exclusively via P2P. Cloud (Firestore) is dedicated strictly to Online Homework.
 */
export function useGoogleCloudWorkspaceSync(): void {
  // Intentionally disabled in P2P-first architecture.
  return;
}

