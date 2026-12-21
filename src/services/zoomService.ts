import {
  Group,
  GroupWeeklySession,
  ZoomMeetingRecord,
  ZoomMeetingHistory,
  ZoomHistoryAction,
  GrainRecordingMatch
} from '../types';
import { auth } from '../shared/firebaseCloudSync';
import { dispatchIntegrationSyncChanged } from './integrationSyncState';
import { isAndroidNativePlatform } from '../shared/googleCredentialAuthPlugin';
import {
  __getZoomNativeTestAdapter,
  ZoomNativeResponse,
  invokeAndroidZoomConnect,
  invokeAndroidZoomCreateMeeting,
  invokeAndroidZoomDeleteMeeting,
  invokeAndroidZoomDisconnect,
  invokeAndroidZoomGetMeeting,
  invokeAndroidZoomGetStatus,
  invokeAndroidZoomListMeetings,
  invokeAndroidZoomTestConnection,
  invokeAndroidZoomUpdateMeeting,
  invokeAndroidZoomUpdateSettings
} from '../shared/zoomSecureBridgePlugin';
import {
  DEFAULT_ZOOM_TIMEZONE,
  buildZoomMeetingRecordFromSession,
  computeNextSessionStartWallTime,
  getAlternatingWeekFromYmdUtc,
  extractNumericZoomMeetingId,
  normalize24HourTime,
  normalizeCanonicalZoomJoinUrl,
  parseIsoDateWeekday,
  reconcileGroupWeeklySessions,
  isOfflineWeeklySession,
  normalizeModeToken,
  toZoomWeeklyDayNumber
} from './zoomSessionStandardizer';
import { isMeetGroup } from '../utils/groupPlatformUtils';
import { isDeletedRecord, isLiveActiveRecord } from '../utils/studentGroupGuards'; // Round33
import { findStandingConflictedSlots, normalizeScheduleRecurrence } from '../utils/scheduleUtils';
import { storage } from './storageService';

export type ZoomRuntimeType = 'android' | 'electron' | 'web';

export interface ZoomUiMetaState {
  defaultTimezone: string;
  connected: boolean;
  hasCredentials: boolean;
  maskedAccountId: string | null;
  maskedClientId: string | null;
  planType: 'basic' | 'licensed' | 'unknown';
  isBasicPlan: boolean;
  maxMeetingMinutes: number | null;
  hostEmail: string | null;
  lastTestedAt: string | null;
  lastMigrationAt: string | null;
  lastError: string | null;
  /** Transient (never persisted): set by disconnectZoomAccount —
   * true only when the server confirmed the vault delete is durable. */
  vaultCleared?: boolean;
}

export interface ZoomVerifiedMeetingCandidate {
  zoomMeetingId: string;
  topic: string;
  joinUrl: string;
  meetingPasscode?: string;
  type?: number;
  startTime?: string;
  duration?: number;
  timezone?: string;
  recurrenceWeeklyDays?: string;
  recurrenceRepeatInterval?: number;
  matchConfidence: 'verified_strong' | 'topic_only_ambiguous' | 'schedule_mismatch';
  reasons: string[];
}

export interface ZoomAmbiguousMatchItem {
  sessionId: string;
  sessionCode: string;
  standardizedTitle: string;
  reason: string;
  candidates: ZoomVerifiedMeetingCandidate[];
}

export interface ZoomPersistenceVerificationResult {
  ok: boolean;
  verified: boolean;
  error?: string;
  sessions?: GroupWeeklySession[];
  records?: ZoomMeetingRecord[];
  history?: ZoomMeetingHistory[];
  matches?: GrainRecordingMatch[];
}

export interface ZoomMigrationPreviewItem {
  sessionId: string;
  sessionCode: string;
  groupId: string;
  groupName: string;
  weekdayName: string;
  startTime: string;
  durationMinutes: number;
  standardizedTitle: string;
  action:
    | 'create_new'
    | 'verify_existing_pending'
    | 'replace_manual_with_standardized'
    | 'update_standardized'
    | 'already_standardized';
  syncState?: GroupWeeklySession['syncState'];
  meetingSource?: GroupWeeklySession['meetingSource'];
  previousZoomUrl?: string;
  previousZoomMeetingId?: string;
  willArchivePrevious: boolean;
  planWarning40Min: boolean;
  /** True when the session belongs to a Google Meet group — never a Zoom target (BUG-13). */
  isMeetGroup?: boolean;
}

export interface ZoomMigrationPreviewSummary {
  totalOnlineGroups: number;
  groupsMissingSchedule: Array<{ groupId: string; groupName: string }>;
  items: ZoomMigrationPreviewItem[];
  counts: {
    createNew: number;
    verifyExistingPending: number;
    replaceManual: number;
    updateStandardized: number;
    alreadyStandardized: number;
    willArchivePrevious: number;
    planWarningCount: number;
  };
  reconciledSessions: GroupWeeklySession[];
  reconciledHistory: ZoomMeetingHistory[];
}

export interface ZoomBulkMigrationProgress {
  completed: number;
  total: number;
  currentSessionId?: string;
  currentTitle?: string;
  succeeded: number;
  linkedExisting?: number;
  ambiguous?: number;
  skipped: number;
  failed: number;
  rateLimited: boolean;
}

export interface ZoomBulkMigrationResult {
  completed: boolean;
  noOp: boolean;
  aborted: boolean;
  rateLimited: boolean;
  succeededCount: number;
  linkedExistingCount: number;
  createdCount: number;
  updatedCount: number;
  ambiguousCount: number;
  ambiguousItems: ZoomAmbiguousMatchItem[];
  skippedCount: number;
  failedCount: number;
  archivedPreviousCount: number;
  sessions: GroupWeeklySession[];
  records: ZoomMeetingRecord[];
  history: ZoomMeetingHistory[];
  errors: Array<{ sessionId: string; title: string; error: string }>;
  processedSessionIds: string[];
  persistenceVerified?: boolean;
  persistenceError?: string;
  checkpointError?: string;
}

export const ZOOM_UI_META_STORAGE_KEY = 'glueck_zoom_ui_meta_v1';
export const GROUP_WEEKLY_SESSIONS_STORAGE_KEY = 'glueck_group_weekly_sessions_v1';
export const ZOOM_MEETING_RECORDS_STORAGE_KEY = 'glueck_zoom_meeting_records_v1';
export const ZOOM_MEETING_HISTORY_STORAGE_KEY = 'glueck_zoom_meeting_history_v1';
export const GRAIN_RECORDING_MATCHES_STORAGE_KEY = 'glueck_grain_recording_matches_v1';

// Strictly in-memory session token & test hook (never persisted)
let cachedZoomLoopbackSessionToken: string | null = null;

/**
 * S7-64: random per-install device id for the loopback-dev session
 * fallback (was the predictable constant 'local_teacher'). Persisted
 * so the same browser keeps its local vault entry; signed-in use
 * prefers Firebase Bearer and never touches this.
 */
function getOrCreateZoomDeviceId(): string {
  const KEY = 'glueck_zoom_device_id';
  try {
    const existing = localStorage.getItem(KEY);
    if (existing && /^[a-zA-Z0-9_-]{16,48}$/.test(existing)) return existing;
    const fresh = crypto.randomUUID().replace(/-/g, '').slice(0, 32);
    localStorage.setItem(KEY, fresh);
    return fresh;
  } catch {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 32);
  }
}
let inMemorySessionsFallback: GroupWeeklySession[] = [];
let inMemoryRecordsFallback: ZoomMeetingRecord[] = [];
let inMemoryHistoryFallback: ZoomMeetingHistory[] = [];
let inMemoryMatchesFallback: GrainRecordingMatch[] = [];

export type ZoomProxyFetchFn = (url: string, init?: RequestInit) => Promise<{
  ok: boolean;
  status: number;
  json: () => Promise<any>;
  headers?: { get: (k: string) => string | null };
}>;

let customZoomProxyFetchForTesting: ZoomProxyFetchFn | null = null;
let inMemoryZoomUiMetaFallback: ZoomUiMetaState | null = null;

// Round26: synced/imported status spellings (' Cancelled ', ' Archived ')
// classify like the canonical token, as lessons-domain normToken does.
// Round30: separator spellings ('needs-update', 'in progress') and US
// 'canceled' canonicalize like backupEngine does for imported rows.
const normStatusTok = (v: unknown): string => {
  const t = typeof v === 'string' ? v.trim().toLowerCase().replace(/[\s-]+/g, '_').replace(/^_+|_+$/g, '') : '';
  return t === 'canceled' ? 'cancelled' : t;
};

// Round30: boolean-string meta flags must not Boolean()-flip true,
// and stamp shapes (numeric, numeric-string, seconds-epoch,
// Firestore, Arabic digits) normalize to ISO instead of dropping.
const boolishFlag = (v: unknown): boolean | undefined => {
  if (typeof v === 'boolean') return v;
  const t = typeof v === 'string' ? v.trim().toLowerCase() : '';
  return t === 'true' ? true : (t === 'false' ? false : undefined);
};
const foldStampDigits = (s: string): string =>
  s.replace(/[\u0660-\u0669\u06F0-\u06F9\uFF10-\uFF19]/g, (d) => {
    const c = d.charCodeAt(0);
    return String(c - (c >= 0xFF10 ? 0xFF10 : c >= 0x06F0 ? 0x06F0 : 0x0660));
  });
const stampMsShape = (v: unknown): number | null => {
  const norm = (n: number): number | null => {
    if (!Number.isFinite(n) || n <= 0) return null;
    const ms = n >= 1e9 && n <= 4.2e9 ? Math.round(n * 1000) : Math.round(n);
    // Sane window only: a far-future/past junk stamp is no evidence.
    return ms >= Date.UTC(2000, 0, 1) && ms <= Date.now() + 10 * 365 * 86400_000 ? ms : null;
  };
  const asNum = (x: unknown): number | null => {
    if (typeof x === 'number') return Number.isFinite(x) ? x : null;
    if (typeof x === 'string' && /^\d+(\.\d+)?$/.test(foldStampDigits(x.trim()))) {
      return Number(foldStampDigits(x.trim()));
    }
    return null;
  };
  if (typeof v === 'number' || (typeof v === 'string' && /^\d+(\.\d+)?$/.test(foldStampDigits(v.trim())))) {
    const n = asNum(v);
    return n === null ? null : norm(n);
  }
  if (typeof v === 'string' && v.trim()) return norm(Date.parse(foldStampDigits(v.trim())));
  if (v && typeof v === 'object') {
    const rec = v as Record<string, unknown>;
    const seconds = asNum(rec.seconds) ?? asNum(rec._seconds);
    if (seconds !== null && seconds > 0) {
      const nanos = asNum(rec.nanoseconds) ?? asNum(rec._nanoseconds) ?? 0;
      return norm(seconds * 1000 + nanos / 1e6);
    }
  }
  return null;
};
const stampIsoOrNull = (v: unknown): string | null => {
  const ms = stampMsShape(v);
  return ms === null ? null : new Date(ms).toISOString();
};

export function __setZoomProxyFetchForTesting(fn: ZoomProxyFetchFn | null): void {
  customZoomProxyFetchForTesting = fn;
}

// FIX165-A (final review 14 P3): bound every Zoom proxy fetch — a
// stalled connection used to hang auto-sync forever (in-flight
// flag stuck, all later syncs silently dropped until reload).
// A timeout surfaces as the existing NETWORK_ERROR path; a create
// POST is never auto-retried on it (ambiguous outcome), matching
// the server's ambiguous-POST rule.
let zoomProxyFetchTimeoutMs = 20_000;
export function __setZoomProxyFetchTimeoutForTesting(ms: number | null): void {
  zoomProxyFetchTimeoutMs = ms && ms > 0 ? ms : 20_000;
}

export function __resetZoomServiceMemoryForTesting(): void {
  cachedZoomLoopbackSessionToken = null;
  inMemoryZoomUiMetaFallback = null;
  inMemorySessionsFallback = [];
  inMemoryRecordsFallback = [];
  inMemoryHistoryFallback = [];
  inMemoryMatchesFallback = [];
}

/**
 * Strips invisible Unicode directional/zero-width marks, surrounding quotes, and whitespace
 * commonly introduced by Android/Arabic mobile clipboards.
 */
export function normalizeZoomCredentialInput(rawInput: unknown): string {
  let str = String(rawInput ?? '')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00A0]/g, '')
    .trim();
  str = str.replace(/^["'`]+|["'`]+$/g, '').trim();
  // Review23 round13: a labelled paste (`Client Secret: abc`,
  // `account_id = xyz`) had its spaces stripped and was saved as
  // `ClientSecret:abc` — a credential that can never authenticate.
  str = str.replace(
    /^(account[\s_-]?id|client[\s_-]?id|client[\s_-]?secret|api[\s_-]?key|secret|authorization)\s*[:=]\s*/i,
    '',
  ).trim();
  str = str.replace(/^Bearer\s+/i, '').trim();
  str = str.replace(/^["'`]+|["'`]+$/g, '').trim();
  return str.replace(/\s+/g, '');
}

export function detectZoomRuntime(): ZoomRuntimeType {
  if (__getZoomNativeTestAdapter()?.isAndroidNative?.()) {
    return 'android';
  }
  if (typeof window !== 'undefined') {
    const win = window as any;
    if (win.electronBridge && win.electronBridge.isElectron && win.electronBridge.zoom) {
      return 'electron';
    }
    if (isAndroidNativePlatform()) {
      return 'android';
    }
  }
  return 'web';
}

/**
 * Strips any accidental Zoom secrets, OAuth tokens, or short-lived zak start_url strings.
 */
export function redactZoomSecrets(input: unknown): string {
  const raw = typeof input === 'string' ? input : String((input as any)?.message || input || '');
  return raw
    // Review23 round6: bare `zak=…` (log line, JSON value) leaked —
    // only the ?zak=/&zak= URL shape was covered. Bearer tokens with
    // +/= were only partly redacted, and access/refresh tokens in
    // JSON error echoes survived entirely.
    .replace(/(\bzak=)[^&\s"']+/gi, '$1[REDACTED]')
    .replace(/(Bearer\s+)[a-zA-Z0-9._~+/=-]+/gi, '$1[REDACTED]')
    .replace(/(client_?secret["':=\s]+)[^\s"',}]+/gi, '$1[REDACTED]')
    // Round24: JSON password/token/secret/api_key labels survived.
    .replace(/\b(access_token|refresh_token|api[_-]?key|password|passwd|token|secret)(["']?\s*[:=]\s*["']?)[^"'\s&,}]+/gi, '$1$2[REDACTED]');
}

export function getDefaultZoomUiMeta(): ZoomUiMetaState {
  return {
    defaultTimezone: DEFAULT_ZOOM_TIMEZONE,
    connected: false,
    hasCredentials: false,
    maskedAccountId: null,
    maskedClientId: null,
    planType: 'unknown',
    isBasicPlan: false,
    maxMeetingMinutes: null,
    hostEmail: null,
    lastTestedAt: null,
    lastMigrationAt: null,
    lastError: null
  };
}

export function loadZoomUiMeta(): ZoomUiMetaState {
  const base = getDefaultZoomUiMeta();
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
    return inMemoryZoomUiMetaFallback ? { ...inMemoryZoomUiMetaFallback } : base;
  }
  try {
    const raw = localStorage.getItem(ZOOM_UI_META_STORAGE_KEY);
    // Team28: missing/corrupt stored meta is exactly the quota-full
    // case where saveZoomUiMeta's write silently failed — the
    // in-memory fallback it set is the truth for this session.
    // Returning defaults flipped `connected` false mid-session and
    // stopped auto-sync.
    if (!raw) return inMemoryZoomUiMetaFallback ? { ...inMemoryZoomUiMetaFallback } : base;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return inMemoryZoomUiMetaFallback ? { ...inMemoryZoomUiMetaFallback } : base;
    }
    return {
      ...base,
      // Review23 round6: a poisoned stored zone rode every Zoom
      // create/reschedule and failed server-side; only a real IANA
      // name may load (save path already validates).
      defaultTimezone: typeof parsed.defaultTimezone === 'string' && isValidIanaTimezone(parsed.defaultTimezone.trim())
        ? parsed.defaultTimezone.trim()
        : DEFAULT_ZOOM_TIMEZONE,
      connected: boolishFlag(parsed.connected) === true, // Round30
      hasCredentials: boolishFlag(parsed.hasCredentials) === true,
      maskedAccountId: typeof parsed.maskedAccountId === 'string' ? redactZoomSecrets(parsed.maskedAccountId) : null,
      maskedClientId: typeof parsed.maskedClientId === 'string' ? redactZoomSecrets(parsed.maskedClientId) : null,
      planType: normStatusTok(parsed.planType) === 'basic' || normStatusTok(parsed.planType) === 'licensed'
        ? (normStatusTok(parsed.planType) as 'basic' | 'licensed') : 'unknown', // Round30 padded/cased
      isBasicPlan: boolishFlag(parsed.isBasicPlan) === true,
      // Review23 round6: Infinity/negative/fractional minutes from
      // corrupt meta disabled the basic-plan cut warning forever.
      maxMeetingMinutes: (() => { // Round30: numeric-string/Arabic shapes
        const n = typeof parsed.maxMeetingMinutes === 'number'
          ? parsed.maxMeetingMinutes
          : (typeof parsed.maxMeetingMinutes === 'string'
            && /^\d+(\.\d+)?$/.test(foldStampDigits(parsed.maxMeetingMinutes.trim()))
            ? Number(foldStampDigits(parsed.maxMeetingMinutes.trim())) : NaN);
        return Number.isFinite(n) && n > 0 && n <= 24 * 60 ? Math.floor(n) : null;
      })(),
      hostEmail: typeof parsed.hostEmail === 'string' ? parsed.hostEmail : null,
      lastTestedAt: stampIsoOrNull(parsed.lastTestedAt), // Round30 shapes
      lastMigrationAt: stampIsoOrNull(parsed.lastMigrationAt),
      lastError: typeof parsed.lastError === 'string' ? redactZoomSecrets(parsed.lastError) : null
    };
  } catch {
    return inMemoryZoomUiMetaFallback ? { ...inMemoryZoomUiMetaFallback } : base;
  }
}

export function saveZoomUiMeta(patch: Partial<ZoomUiMetaState>): ZoomUiMetaState {
  const current = loadZoomUiMeta();
  // Review23 round7: the save path trusted the patch verbatim while
  // load sanitized — a bogus timezone / Infinity minutes / unredacted
  // masked id lived in the in-memory fallback (served whenever the
  // localStorage write failed on quota) and in the returned state.
  // Sanitize the merged result with the same rules load applies.
  const merged: ZoomUiMetaState = { ...current, ...patch };
  const cleanText = (v: unknown, max: number): string | null =>
    typeof v === 'string' && v ? redactZoomSecrets(v).slice(0, max) : null;
  const next: ZoomUiMetaState = {
    defaultTimezone: typeof merged.defaultTimezone === 'string' && isValidIanaTimezone(merged.defaultTimezone.trim())
      ? merged.defaultTimezone.trim() : DEFAULT_ZOOM_TIMEZONE,
    connected: Boolean(merged.connected),
    hasCredentials: Boolean(merged.hasCredentials),
    maskedAccountId: cleanText(merged.maskedAccountId, 128),
    maskedClientId: cleanText(merged.maskedClientId, 128),
    planType: merged.planType === 'basic' || merged.planType === 'licensed' ? merged.planType : 'unknown',
    isBasicPlan: Boolean(merged.isBasicPlan),
    maxMeetingMinutes: typeof merged.maxMeetingMinutes === 'number'
      && Number.isFinite(merged.maxMeetingMinutes)
      && merged.maxMeetingMinutes > 0 && merged.maxMeetingMinutes <= 24 * 60
      ? Math.floor(merged.maxMeetingMinutes) : null,
    hostEmail: typeof merged.hostEmail === 'string' && merged.hostEmail
      ? merged.hostEmail.slice(0, 320) : null,
    lastTestedAt: typeof merged.lastTestedAt === 'string' ? merged.lastTestedAt.slice(0, 64) : null,
    lastMigrationAt: typeof merged.lastMigrationAt === 'string' ? merged.lastMigrationAt.slice(0, 64) : null,
    lastError: cleanText(merged.lastError, 500),
    ...(merged.vaultCleared !== undefined ? { vaultCleared: Boolean(merged.vaultCleared) } : {})
  };

  inMemoryZoomUiMetaFallback = { ...next };

  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    try {
      // Strictly non-secret metadata only
      const safeMeta: ZoomUiMetaState = {
        defaultTimezone: next.defaultTimezone,
        connected: next.connected,
        hasCredentials: next.hasCredentials,
        maskedAccountId: next.maskedAccountId,
        maskedClientId: next.maskedClientId,
        planType: next.planType,
        isBasicPlan: next.isBasicPlan,
        maxMeetingMinutes: next.maxMeetingMinutes,
        hostEmail: next.hostEmail,
        lastTestedAt: next.lastTestedAt,
        lastMigrationAt: next.lastMigrationAt,
        lastError: next.lastError
      };
      localStorage.setItem(ZOOM_UI_META_STORAGE_KEY, JSON.stringify(safeMeta));
      dispatchIntegrationSyncChanged();
    } catch {
      // Ignore storage error
    }
  }
  return next;
}

export function sanitizeZoomRecordForStorage<T>(item: T): T {
  if (!item || typeof item !== 'object') return item;
  const clone: Record<string, any> = {};
  // Team28: compare NORMALIZED key names (lowercase, separators
  // stripped) — the old camelCase-only set let snake_case server
  // records (access_token, client_secret, account_id, client_id)
  // and case variants persist their values. Names only; no values
  // are inspected here.
  const forbidden = new Set([
    'starturl',
    'zoomclientsecret',
    'clientsecret',
    'zoomaccesstoken',
    'accesstoken',
    'refreshtoken',
    'idtoken',
    'oauthcode',
    'zoomaccountid',
    'accountid',
    'clientid',
    'zak',
    'transcript',
    'rawtranscript',
    'transcripttext',
    'plaintext',
    'grainapitoken',
    'password',
    'meetingpassword',
    'zoompassword',
    'secret',
    'apikey',
    'authorization'
  ]);
  for (const [k, v] of Object.entries(item as Record<string, any>)) {
    if (forbidden.has(k.toLowerCase().replace(/[_\-\s]/g, ''))) continue;
    if (typeof v === 'string') {
      clone[k] = redactZoomSecrets(v);
    } else if (Array.isArray(v)) {
      // L14: arrays used to pass through verbatim, so a secret-bearing
      // object (or a raw secret string) nested inside an array was never
      // stripped or redacted. Recurse element-wise.
      clone[k] = v.map((el) => {
        if (typeof el === 'string') return redactZoomSecrets(el);
        if (el && typeof el === 'object') return sanitizeZoomRecordForStorage(el);
        return el;
      });
    } else if (v && typeof v === 'object') {
      clone[k] = sanitizeZoomRecordForStorage(v);
    } else {
      clone[k] = v;
    }
  }
  return clone as T;
}

export async function loadGroupWeeklySessions(): Promise<GroupWeeklySession[]> {
  try {
    const raw = await storage.getItem(GROUP_WEEKLY_SESSIONS_STORAGE_KEY);
    if (Array.isArray(raw)) {
      inMemorySessionsFallback = raw.map(sanitizeZoomRecordForStorage);
      return inMemorySessionsFallback;
    }
  } catch {
    // fallback below
  }
  return inMemorySessionsFallback;
}

export async function saveGroupWeeklySessions(items: GroupWeeklySession[]): Promise<GroupWeeklySession[]> {
  const clean = (Array.isArray(items) ? items : []).map(sanitizeZoomRecordForStorage);
  // Team28: set the in-memory fallback BEFORE the durable write so an
  // explicit clear ([]) sticks for this session even when storage
  // throws — otherwise load resurrects the pre-clear rows.
  inMemorySessionsFallback = clean;
  await storage.setItem(GROUP_WEEKLY_SESSIONS_STORAGE_KEY, clean);
  return clean;
}

export async function loadZoomMeetingRecords(): Promise<ZoomMeetingRecord[]> {
  try {
    const raw = await storage.getItem(ZOOM_MEETING_RECORDS_STORAGE_KEY);
    if (Array.isArray(raw)) {
      inMemoryRecordsFallback = raw.map(sanitizeZoomRecordForStorage);
      return inMemoryRecordsFallback;
    }
  } catch {}
  return inMemoryRecordsFallback;
}

export async function saveZoomMeetingRecords(items: ZoomMeetingRecord[]): Promise<ZoomMeetingRecord[]> {
  const clean = (Array.isArray(items) ? items : []).map(sanitizeZoomRecordForStorage);
  inMemoryRecordsFallback = clean;
  await storage.setItem(ZOOM_MEETING_RECORDS_STORAGE_KEY, clean);
  return clean;
}

export async function loadZoomMeetingHistory(): Promise<ZoomMeetingHistory[]> {
  try {
    const raw = await storage.getItem(ZOOM_MEETING_HISTORY_STORAGE_KEY);
    if (Array.isArray(raw)) {
      inMemoryHistoryFallback = raw.map(sanitizeZoomRecordForStorage);
      return inMemoryHistoryFallback;
    }
  } catch {}
  return inMemoryHistoryFallback;
}

export async function saveZoomMeetingHistory(items: ZoomMeetingHistory[]): Promise<ZoomMeetingHistory[]> {
  const clean = (Array.isArray(items) ? items : []).map(sanitizeZoomRecordForStorage);
  inMemoryHistoryFallback = clean;
  await storage.setItem(ZOOM_MEETING_HISTORY_STORAGE_KEY, clean);
  return clean;
}

export async function loadGrainRecordingMatches(): Promise<GrainRecordingMatch[]> {
  try {
    const raw = await storage.getItem(GRAIN_RECORDING_MATCHES_STORAGE_KEY);
    if (Array.isArray(raw)) {
      inMemoryMatchesFallback = raw.map(sanitizeZoomRecordForStorage);
      return inMemoryMatchesFallback;
    }
  } catch {}
  return inMemoryMatchesFallback;
}

/** FIX165-A (final review 01 P2): merge an auto-sync result back
 * over the CURRENT rows instead of wholesale-replacing them. A
 * group time edit landing while a Zoom/Calendar auto-sync was in
 * flight reconciled the session to the new slot (needs_update),
 * but the finishing sync applied its pre-edit snapshot — session
 * reverted to the old time/'synced' in state and storage, the
 * queued Calendar trailing run found nothing pending, and Zoom +
 * Google stayed at the old time silently. Rows edited/created
 * during the sync (newer updatedAt, or absent at sync start) win;
 * rows removed during the sync stay removed; everything else
 * takes the sync result. `preservedIds` non-empty means a local
 * edit raced the sync and the caller must re-run both syncs. */
export function mergeAutoSyncRowsPreservingNewerLocal<T extends { id: string; updatedAt?: number }>(
  resultRows: T[],
  currentRows: T[],
  startRowIds: ReadonlySet<string>
): { rows: T[]; preservedIds: string[] } {
  const currentById = new Map((currentRows || []).filter(r => r?.id).map(r => [r.id, r]));
  const resultIds = new Set<string>();
  const preservedIds: string[] = [];
  const rows: T[] = [];
  for (const resultRow of resultRows || []) {
    if (!resultRow?.id) continue;
    resultIds.add(resultRow.id);
    const current = currentById.get(resultRow.id);
    if (!current) {
      if (startRowIds.has(resultRow.id)) {
        preservedIds.push(resultRow.id); // removed locally during sync
        continue;
      }
      rows.push(resultRow);
      continue;
    }
    // Team28: a same-millisecond local edit used to lose to the sync
    // snapshot (strictly-newer check). On an updatedAt tie with
    // DIFFERENT content the local row wins and preservedIds makes the
    // caller re-run the sync, so the sync result is reapplied on top
    // of the edit instead of silently reverting it.
    const currentMs = Number(current.updatedAt || 0);
    const resultMs = Number(resultRow.updatedAt || 0);
    if (
      currentMs > resultMs ||
      (currentMs === resultMs && JSON.stringify(current) !== JSON.stringify(resultRow))
    ) {
      preservedIds.push(resultRow.id);
      rows.push(current);
    } else {
      rows.push(resultRow);
    }
  }
  for (const current of currentRows || []) {
    if (!current?.id || resultIds.has(current.id)) continue;
    if (!startRowIds.has(current.id)) {
      preservedIds.push(current.id); // created locally during sync
      rows.push(current);
    }
    // Present at start, absent from result: the sync removed it
    // intentionally (e.g. deleted-session cleanup) — stays removed.
  }
  return { rows, preservedIds };
}

/**
 * Durably persists Zoom workspace collections to storage and verifies read-back BEFORE
 * callers may claim a session is Synced. Never swallows write/read-back failures.
 */
export async function persistZoomWorkspaceDurably(snapshot: {
  sessions?: GroupWeeklySession[];
  records?: ZoomMeetingRecord[];
  history?: ZoomMeetingHistory[];
  matches?: GrainRecordingMatch[];
}): Promise<ZoomPersistenceVerificationResult> {
  const cleanSessions = snapshot.sessions
    ? snapshot.sessions.map((x) => sanitizeZoomRecordForStorage(x))
    : undefined;
  const cleanRecords = snapshot.records
    ? snapshot.records.map((x) => sanitizeZoomRecordForStorage(x))
    : undefined;
  const cleanHistory = snapshot.history
    ? snapshot.history.map((x) => sanitizeZoomRecordForStorage(x))
    : undefined;
  const cleanMatches = snapshot.matches
    ? snapshot.matches.map((x) => sanitizeZoomRecordForStorage(x))
    : undefined;

  try {
    if (cleanSessions !== undefined) {
      await storage.setItem(GROUP_WEEKLY_SESSIONS_STORAGE_KEY, cleanSessions);
      const readBackOk = await storage.verifyDurableReadBackValue<GroupWeeklySession[]>(
        GROUP_WEEKLY_SESSIONS_STORAGE_KEY,
        cleanSessions,
        (expected, actual) => {
          if (!Array.isArray(actual)) return false;
          // Team28: the old comparator checked only syncState/source/
          // meeting ID/join URL of non-deleted rows, so a time change
          // could be claimed durably verified while storage still
          // held the old weekday/time — and deleted rows, extra rows
          // and duplicates were never checked at all.
          if (actual.length !== expected.length) return false;
          const actualById = new Map<string, GroupWeeklySession>();
          for (const row of actual) {
            if (!row || !row.id || actualById.has(row.id)) return false;
            actualById.set(row.id, row);
          }
          for (const exp of expected) {
            if (!exp || !exp.id) return false;
            const persisted = actualById.get(exp.id);
            if (!persisted) return false;
            if (isDeletedRecord(persisted) !== isDeletedRecord(exp)) return false;
            if (persisted.groupId !== exp.groupId) return false;
            if (persisted.weekday !== exp.weekday) return false;
            if ((persisted.startTime || '') !== (exp.startTime || '')) return false;
            if (Number(persisted.durationMinutes || 0) !== Number(exp.durationMinutes || 0)) return false;
            if ((persisted.standardizedTitle || '') !== (exp.standardizedTitle || '')) return false;
            if ((persisted.timezone || '') !== (exp.timezone || '')) return false;
            if ((persisted.recurrence || '') !== (exp.recurrence || '')) return false;
            if (persisted.syncState !== exp.syncState) return false;
            if (persisted.meetingSource !== exp.meetingSource) return false;
            if ((persisted.calendarSyncStatus || '') !== (exp.calendarSyncStatus || '')) return false;
            if ((persisted.googleCalendarEventId || '') !== (exp.googleCalendarEventId || '')) return false;
            if ((persisted.zoomMeetingId || '') !== (exp.zoomMeetingId || '')) return false;
            if ((persisted.zoomJoinUrl || '').trim() !== (exp.zoomJoinUrl || '').trim()) return false;
          }
          return true;
        }
      );
      if (!readBackOk) {
        return {
          ok: false,
          verified: false,
          error: 'Durable read-back verification failed for Zoom weekly sessions.'
        };
      }
      inMemorySessionsFallback = cleanSessions;
    }

    if (cleanRecords !== undefined) {
      await storage.setItem(ZOOM_MEETING_RECORDS_STORAGE_KEY, cleanRecords);
      const recordsOk = await storage.verifyDurableReadBack([ZOOM_MEETING_RECORDS_STORAGE_KEY]);
      if (!recordsOk) {
        return {
          ok: false,
          verified: false,
          error: 'Durable read-back verification failed for Zoom meeting records.'
        };
      }
      inMemoryRecordsFallback = cleanRecords;
    }

    if (cleanHistory !== undefined) {
      await storage.setItem(ZOOM_MEETING_HISTORY_STORAGE_KEY, cleanHistory);
      const historyOk = await storage.verifyDurableReadBack([ZOOM_MEETING_HISTORY_STORAGE_KEY]);
      if (!historyOk) {
        return {
          ok: false,
          verified: false,
          error: 'Durable read-back verification failed for Zoom meeting history.'
        };
      }
      inMemoryHistoryFallback = cleanHistory;
    }

    if (cleanMatches !== undefined) {
      await storage.setItem(GRAIN_RECORDING_MATCHES_STORAGE_KEY, cleanMatches);
      // Team28: matches were the one collection with no read-back
      // verification at all.
      const matchesOk = await storage.verifyDurableReadBack([GRAIN_RECORDING_MATCHES_STORAGE_KEY]);
      if (!matchesOk) {
        return {
          ok: false,
          verified: false,
          error: 'Durable read-back verification failed for Grain recording matches.'
        };
      }
      inMemoryMatchesFallback = cleanMatches;
    }

    return {
      ok: true,
      verified: true,
      sessions: cleanSessions,
      records: cleanRecords,
      history: cleanHistory,
      matches: cleanMatches
    };
  } catch (err: any) {
    return {
      ok: false,
      verified: false,
      error: redactZoomSecrets(err?.message || 'Failed to persist Zoom sync bindings durably.')
    };
  }
}

export async function saveGrainRecordingMatches(items: GrainRecordingMatch[]): Promise<GrainRecordingMatch[]> {
  const clean = (Array.isArray(items) ? items : []).map(sanitizeZoomRecordForStorage);
  inMemoryMatchesFallback = clean;
  if (typeof window !== 'undefined') {
    try {
      await storage.setItem(GRAIN_RECORDING_MATCHES_STORAGE_KEY, clean);
    } catch {}
  }
  return clean;
}

async function performProxyFetch(url: string, init?: RequestInit) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timedInit = controller ? { ...(init || {}), signal: controller.signal } : init;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      (async () => {
        if (customZoomProxyFetchForTesting) {
          return customZoomProxyFetchForTesting(url, timedInit);
        }
        if (typeof fetch !== 'function') {
          throw new Error('Fetch API is unavailable in this runtime.');
        }
        return fetch(url, timedInit);
      })(),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          try { controller?.abort(); } catch {}
          reject(new Error(`Zoom proxy request timed out after ${zoomProxyFetchTimeoutMs}ms`));
        }, zoomProxyFetchTimeoutMs);
      })
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function buildZoomProxyAuthHeaders(forceRefreshSession = false): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Zoom-Local-Client': 'glueck-web'
  };

  try {
    const currentUser = auth?.currentUser;
    if (currentUser && typeof currentUser.getIdToken === 'function') {
      const idToken = await currentUser.getIdToken(forceRefreshSession);
      if (idToken) {
        headers['Authorization'] = `Bearer ${idToken}`;
        if (currentUser.uid) {
          headers['X-Owner-Uid'] = currentUser.uid;
        }
        return headers;
      }
    }
  } catch {
    // Fall back to loopback teacher session
  }

  if (forceRefreshSession) {
    cachedZoomLoopbackSessionToken = null;
  }

  if (!cachedZoomLoopbackSessionToken) {
    try {
      const sessRes = await performProxyFetch('/api/zoom/session', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Zoom-Local-Client': 'glueck-web'
        },
        body: JSON.stringify({ deviceId: getOrCreateZoomDeviceId() })
      });
      if (sessRes.ok) {
        const parsed = await sessRes.json();
        if (parsed && typeof parsed.sessionToken === 'string') {
          cachedZoomLoopbackSessionToken = parsed.sessionToken;
        }
      }
    } catch {
      // Proxy may be unreachable when offline
    }
  }

  if (cachedZoomLoopbackSessionToken) {
    headers['X-Zoom-Session-Token'] = cachedZoomLoopbackSessionToken;
  }

  return headers;
}

function normalizeNativeZoomBridgeResult(nativeRes: ZoomNativeResponse | null | undefined): {
  ok: boolean;
  status: number;
  code?: string;
  data?: any;
  error?: string;
  retryAfterSeconds?: number;
} {
  if (!nativeRes || typeof nativeRes !== 'object') {
    return {
      ok: false,
      status: 500,
      code: 'NATIVE_BRIDGE_EMPTY',
      error: 'Native Zoom bridge returned an empty response.'
    };
  }
  const status = typeof nativeRes.httpStatus === 'number' ? nativeRes.httpStatus : nativeRes.ok ? 200 : 500;
  if (!nativeRes.ok) {
    const retrySec = nativeRes.retryAfter ? Number(nativeRes.retryAfter) || 30 : undefined;
    return {
      ok: false,
      status,
      code: nativeRes.code || (status === 429 ? 'RATE_LIMITED' : 'ZOOM_NATIVE_ERROR'),
      data: nativeRes,
      error: redactZoomSecrets(nativeRes.error || `Zoom request failed (HTTP ${status})`),
      retryAfterSeconds: retrySec
    };
  }
  return { ok: true, status, data: nativeRes };
}

async function callNativeOrElectronZoomBridge(
  runtime: 'android' | 'electron',
  path: string,
  init: RequestInit = {}
): Promise<{
  ok: boolean;
  status: number;
  code?: string;
  data?: any;
  error?: string;
  retryAfterSeconds?: number;
}> {
  const method = String(init.method || 'GET').toUpperCase();
  let bodyObj: Record<string, any> = {};
  if (typeof init.body === 'string' && init.body.trim()) {
    try {
      bodyObj = JSON.parse(init.body);
    } catch {
      bodyObj = {};
    }
  }

  try {
    const electronZoom = runtime === 'electron' ? (window as any).electronBridge?.zoom : null;

    if (path === '/api/zoom/status' && method === 'GET') {
      const res = runtime === 'android' ? await invokeAndroidZoomGetStatus() : await electronZoom.getStatus();
      return normalizeNativeZoomBridgeResult(res);
    }
    if (path === '/api/zoom/connect' && method === 'POST') {
      const payload = {
        accountId: String(bodyObj.accountId || ''),
        clientId: String(bodyObj.clientId || ''),
        clientSecret: String(bodyObj.clientSecret || ''),
        defaultTimezone: String(bodyObj.defaultTimezone || DEFAULT_ZOOM_TIMEZONE)
      };
      const res = runtime === 'android' ? await invokeAndroidZoomConnect(payload) : await electronZoom.connect(payload);
      return normalizeNativeZoomBridgeResult(res);
    }
    if (path === '/api/zoom/test-connection' && method === 'POST') {
      const res = runtime === 'android' ? await invokeAndroidZoomTestConnection() : await electronZoom.testConnection();
      return normalizeNativeZoomBridgeResult(res);
    }
    if (path === '/api/zoom/settings' && method === 'PATCH') {
      const tz = String(bodyObj.defaultTimezone || DEFAULT_ZOOM_TIMEZONE);
      const res = runtime === 'android' ? await invokeAndroidZoomUpdateSettings(tz) : await electronZoom.updateSettings(tz);
      return normalizeNativeZoomBridgeResult(res);
    }
    if (path === '/api/zoom/disconnect' && method === 'POST') {
      const res = runtime === 'android' ? await invokeAndroidZoomDisconnect() : await electronZoom.disconnect();
      return normalizeNativeZoomBridgeResult(res);
    }
    if (path === '/api/zoom/meetings/create' && method === 'POST') {
      const payload = {
        topic: String(bodyObj.topic || ''),
        startTime: String(bodyObj.startTime || ''),
        duration: Number(bodyObj.duration) || 60,
        timezone: String(bodyObj.timezone || DEFAULT_ZOOM_TIMEZONE),
        weeklyDay: Number(bodyObj.weeklyDay) || 2,
        repeatInterval: Number(bodyObj.repeatInterval) === 2 ? 2 : 1,
        waitingRoom: bodyObj.waitingRoom === true,
        autoRecording: bodyObj.autoRecording === 'cloud' ? 'cloud' : 'none'
      };
      const res =
        runtime === 'android' ? await invokeAndroidZoomCreateMeeting(payload) : await electronZoom.createMeeting(payload);
      return normalizeNativeZoomBridgeResult(res);
    }

    if ((path === '/api/zoom/meetings' || path.startsWith('/api/zoom/meetings?')) && method === 'GET') {
      const qsRaw = path.includes('?') ? path.slice(path.indexOf('?') + 1) : '';
      const sp = new URLSearchParams(qsRaw);
      const rawType = sp.get('type') || 'scheduled';
      const listType: 'scheduled' | 'live' | 'upcoming' =
        rawType === 'live' || rawType === 'upcoming' || rawType === 'scheduled' ? rawType : 'scheduled';
      const pageSize = Math.max(1, Math.min(300, Number(sp.get('page_size')) || 300));
      const nextPageToken = sp.get('next_page_token') || undefined;
      const payload = { type: listType, pageSize, nextPageToken };
      const res =
        runtime === 'android' ? await invokeAndroidZoomListMeetings(payload) : await electronZoom.listMeetings(payload);
      return normalizeNativeZoomBridgeResult(res);
    }

    const meetingMatch = path.match(/^\/api\/zoom\/meetings\/([^/?#]+)$/);
    if (meetingMatch) {
      const meetingId = decodeURIComponent(meetingMatch[1]);
      if (method === 'PATCH') {
        // Review17 #25: forward field ABSENCE as undefined — filling in
        // defaults here reset duration/timezone/recurrence/waiting-room
        // on partial edits before the native bridge ever saw them.
        const payload = {
          meetingId,
          topic: bodyObj.topic ? String(bodyObj.topic) : undefined,
          startTime: bodyObj.startTime ? String(bodyObj.startTime) : undefined,
          duration: bodyObj.duration !== undefined && bodyObj.duration !== null ? Number(bodyObj.duration) : undefined,
          timezone: bodyObj.timezone ? String(bodyObj.timezone) : undefined,
          weeklyDay: bodyObj.weeklyDay !== undefined && bodyObj.weeklyDay !== null ? Number(bodyObj.weeklyDay) : undefined,
          repeatInterval:
            bodyObj.repeatInterval !== undefined && bodyObj.repeatInterval !== null
              ? Number(bodyObj.repeatInterval) === 2
                ? 2
                : 1
              : undefined,
          waitingRoom: typeof bodyObj.waitingRoom === 'boolean' ? bodyObj.waitingRoom : undefined,
          // OLD-ZOOM-REC: forward the cloud auto-recording request to the
          // native bridge, like the create path does — otherwise a
          // pre-existing meeting updated via PATCH never gets recorded.
          autoRecording: bodyObj.autoRecording === 'cloud' ? 'cloud' : undefined,
          // R20-calendar1: single-occurrence move must reach the native
          // bridge, which forwards it as Zoom ?occurrence_id=.
          occurrenceId: bodyObj.occurrenceId ? String(bodyObj.occurrenceId) : undefined
        };
        const res =
          runtime === 'android' ? await invokeAndroidZoomUpdateMeeting(payload) : await electronZoom.updateMeeting(payload);
        return normalizeNativeZoomBridgeResult(res);
      }
      if (method === 'GET') {
        const res = runtime === 'android' ? await invokeAndroidZoomGetMeeting(meetingId) : await electronZoom.getMeeting(meetingId);
        return normalizeNativeZoomBridgeResult(res);
      }
      if (method === 'DELETE') {
        const res =
          runtime === 'android' ? await invokeAndroidZoomDeleteMeeting(meetingId) : await electronZoom.deleteMeeting(meetingId);
        return normalizeNativeZoomBridgeResult(res);
      }
    }

    return {
      ok: false,
      status: 400,
      code: 'UNSUPPORTED_OPERATION',
      error: `Unsupported native Zoom route: ${method} ${path}`
    };
  } catch (err: any) {
    const rawMsg = String(err?.message || err || '');
    const isUnimplemented =
      String(err?.code || '').toUpperCase() === 'UNIMPLEMENTED' ||
      /not implemented|plugin is not implemented/i.test(rawMsg);
    if (runtime === 'android' && isUnimplemented) {
      return {
        ok: false,
        status: 501,
        code: 'ANDROID_PLUGIN_UPDATE_REQUIRED',
        error:
          'Native Android ZoomSecureBridge plugin is not present in this APK build. Please install the updated Android APK containing ZoomSecureBridgePlugin.'
      };
    }
    return {
      ok: false,
      status: 0,
      code: 'NATIVE_BRIDGE_ERROR',
      error: redactZoomSecrets(rawMsg || 'Failed to invoke native Zoom secure bridge.')
    };
  }
}

async function callZoomProxyJsonOnce(
  path: string,
  init: RequestInit = {}
): Promise<{
  ok: boolean;
  status: number;
  code?: string;
  data?: any;
  error?: string;
  retryAfterSeconds?: number;
}> {
  if (!customZoomProxyFetchForTesting) {
    const runtime = detectZoomRuntime();
    if (runtime === 'android' || runtime === 'electron') {
      return callNativeOrElectronZoomBridge(runtime, path, init);
    }
  }

  try {
    let headers = await buildZoomProxyAuthHeaders(false);
    let res = await performProxyFetch(path, {
      ...init,
      headers: {
        ...headers,
        ...(init.headers || {})
      }
    });

    if (res.status === 401) {
      headers = await buildZoomProxyAuthHeaders(true);
      res = await performProxyFetch(path, {
        ...init,
        headers: {
          ...headers,
          ...(init.headers || {})
        }
      });
    }

    let parsed: any = null;
    try {
      parsed = await res.json();
    } catch {
      parsed = null;
    }

    if (!res.ok) {
      const retryHeader = res.headers?.get?.('Retry-After');
      return {
        ok: false,
        status: res.status,
        code: parsed?.code || (res.status === 429 ? 'RATE_LIMITED' : 'ZOOM_PROXY_ERROR'),
        data: parsed,
        error: redactZoomSecrets(parsed?.error || `Zoom request failed (HTTP ${res.status})`),
        retryAfterSeconds: retryHeader ? Number(retryHeader) || 30 : undefined
      };
    }

    if (!parsed || typeof parsed !== 'object') {
      return {
        ok: false,
        status: res.status,
        code: 'NON_JSON_RESPONSE',
        error:
          `Zoom backend returned a non-JSON response (HTTP ${res.status}). On Android, ensure the updated APK with native ZoomSecureBridge is installed.`
      };
    }

    return { ok: true, status: res.status, data: parsed };
  } catch (err: any) {
    return {
      ok: false,
      status: 0,
      code: 'NETWORK_ERROR',
      error: redactZoomSecrets(err?.message || 'Unable to reach Zoom backend proxy.')
    };
  }
}

/**
 * Judy 2026-12-18: free Zoom host has no cloud recording; asking
 * for autoRecording:'cloud' made the WHOLE create/PATCH (resync)
 * fail with "Cloud recording is not available for host". Retry
 * once without cloud recording so schedule/topic resync succeeds;
 * Grain still records via its own bot.
 */
async function callZoomProxyJson(path: string, init: RequestInit = {}) {
  const first = await callZoomProxyJsonOnce(path, init);
  const bodyText = typeof init.body === 'string' ? init.body : '';
  if (first.ok || !/cloud recording is not available/i.test(first.error || '')
      || !bodyText.includes('"cloud"')) return first;
  try {
    const body = JSON.parse(bodyText);
    if (body.autoRecording !== 'cloud') return first;
    delete body.autoRecording;
    return await callZoomProxyJsonOnce(path, { ...init, body: JSON.stringify(body) });
  } catch { return first; }
}

export async function getZoomConnectionStatus(): Promise<ZoomUiMetaState> {
  const res = await callZoomProxyJson('/api/zoom/status', { method: 'GET' });
  if (!res.ok || !res.data) {
    return loadZoomUiMeta();
  }
  const d = res.data;
  // Team28: /status only proves credentials are STORED, not that
  // they still work. Setting connected = hasCredentials enabled
  // auto-sync against dead credentials. Keep a previously tested/
  // connected state; a fresh device must connect/test once first.
  const priorMeta = loadZoomUiMeta();
  return saveZoomUiMeta({
    hasCredentials: Boolean(d.hasCredentials),
    connected: Boolean(d.hasCredentials) && Boolean(priorMeta.connected || priorMeta.lastTestedAt),
    maskedAccountId: d.maskedAccountId || null,
    maskedClientId: d.maskedClientId || null,
    defaultTimezone: d.defaultTimezone || loadZoomUiMeta().defaultTimezone || DEFAULT_ZOOM_TIMEZONE,
    planType: d.planType || 'unknown',
    isBasicPlan: Boolean(d.isBasicPlan),
    maxMeetingMinutes: typeof d.maxMeetingMinutes === 'number' ? d.maxMeetingMinutes : null,
    hostEmail: d.hostEmail || null
  });
}

export async function connectZoomAccount(params: {
  accountId: string;
  clientId: string;
  clientSecret: string;
  defaultTimezone?: string;
}): Promise<{ ok: boolean; state: ZoomUiMetaState; error?: string }> {
  const res = await callZoomProxyJson('/api/zoom/connect', {
    method: 'POST',
    body: JSON.stringify({
      accountId: normalizeZoomCredentialInput(params.accountId),
      clientId: normalizeZoomCredentialInput(params.clientId),
      clientSecret: normalizeZoomCredentialInput(params.clientSecret),
      defaultTimezone: params.defaultTimezone?.trim() || loadZoomUiMeta().defaultTimezone || DEFAULT_ZOOM_TIMEZONE
    })
  });

  if (!res.ok || !res.data?.saved) {
    const state = saveZoomUiMeta({
      connected: false,
      lastError: res.error || res.data?.error || 'Failed to connect Zoom Server-to-Server OAuth app.'
    });
    return { ok: false, state, error: state.lastError || undefined };
  }

  const d = res.data;
  const state = saveZoomUiMeta({
    connected: true,
    hasCredentials: true,
    maskedAccountId: d.maskedAccountId || null,
    maskedClientId: d.maskedClientId || null,
    defaultTimezone: d.defaultTimezone || DEFAULT_ZOOM_TIMEZONE,
    planType: d.planType || 'unknown',
    isBasicPlan: Boolean(d.isBasicPlan),
    maxMeetingMinutes: typeof d.maxMeetingMinutes === 'number' ? d.maxMeetingMinutes : null,
    hostEmail: d.hostEmail || null,
    lastTestedAt: new Date().toISOString(),
    lastError: null
  });
  return { ok: true, state };
}

export async function testZoomConnection(): Promise<{ ok: boolean; state: ZoomUiMetaState; error?: string }> {
  const res = await callZoomProxyJson('/api/zoom/test-connection', { method: 'POST', body: '{}' });
  if (!res.ok || !res.data?.connected) {
    const state = saveZoomUiMeta({
      connected: false,
      lastTestedAt: new Date().toISOString(),
      lastError: res.error || res.data?.error || 'Zoom connection test failed.'
    });
    return { ok: false, state, error: state.lastError || undefined };
  }
  const d = res.data;
  const state = saveZoomUiMeta({
    connected: true,
    hasCredentials: true,
    planType: d.planType || 'unknown',
    isBasicPlan: Boolean(d.isBasicPlan),
    maxMeetingMinutes: typeof d.maxMeetingMinutes === 'number' ? d.maxMeetingMinutes : null,
    hostEmail: d.hostEmail || null,
    defaultTimezone: d.defaultTimezone || loadZoomUiMeta().defaultTimezone,
    lastTestedAt: new Date().toISOString(),
    lastError: d.profileCheckWarning || null
  });
  return { ok: true, state };
}

/** True only for a real IANA timezone name (calendar #5). */
export function isValidIanaTimezone(tz: string): boolean {
  const clean = String(tz || '').trim();
  if (!clean || clean.length > 64) return false;
  // Round23: Intl also accepts raw UTC offsets ('+02:00'), which are
  // not IANA names — Zoom's timezone field rejects them upstream, so
  // saving one here only deferred the failure to meeting creation.
  if (/^[+-]\d/.test(clean)) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: clean });
    return true;
  } catch {
    return false;
  }
}

export async function updateZoomDefaultTimezone(defaultTimezone: string): Promise<{ ok: boolean; state: ZoomUiMetaState; error?: string }> {
  const cleanTz = defaultTimezone.trim() || DEFAULT_ZOOM_TIMEZONE;
  // calendar #5: a typo'd zone must never be saved anywhere or
  // reported as success; local meta changes only after the server
  // confirms the save.
  if (!isValidIanaTimezone(cleanTz)) {
    return {
      ok: false,
      state: loadZoomUiMeta(),
      error: `Invalid timezone: ${cleanTz}. Use an IANA name like Africa/Cairo.`
    };
  }
  const res = await callZoomProxyJson('/api/zoom/settings', {
    method: 'PATCH',
    body: JSON.stringify({ defaultTimezone: cleanTz })
  });
  if (!res.ok) {
    return { ok: false, state: loadZoomUiMeta(), error: res.error };
  }
  const state = saveZoomUiMeta({ defaultTimezone: cleanTz });
  return { ok: true, state };
}

/** Zoom's hard cap for a fixed-time recurring series (calendar #8). */
export const ZOOM_SERIES_MAX_OCCURRENCES = 50;

/** Last occurrence instant for a series starting at `startIsoLocal`. */
export function computeZoomSeriesExpiresAt(
  startIsoLocal: string,
  repeatIntervalWeeks: number,
  occurrences = ZOOM_SERIES_MAX_OCCURRENCES,
  timezone?: string
): string | undefined {
  const interval = repeatIntervalWeeks === 2 ? 2 : 1;
  // Review21: NaN occurrences threw RangeError from toISOString;
  // cap at Zoom's series maximum.
  const occ = Number.isFinite(occurrences)
    ? Math.min(ZOOM_SERIES_MAX_OCCURRENCES, Math.max(1, Math.floor(occurrences)))
    : ZOOM_SERIES_MAX_OCCURRENCES;
  // Team28: startIsoLocal is a WALL time in the session timezone.
  // Date.parse read it in the DEVICE timezone and fixed-millisecond
  // weeks drifted across DST, so the expiry warning fired hours/days
  // off. Add calendar weeks to the wall date, then convert that
  // wall time to UTC in the session zone.
  const wall = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(String(startIsoLocal || '').trim());
  // Review23 round6: month 13 / day 99 / hour 99 rolled over via
  // Date.UTC into a DIFFERENT date's expiry instead of no expiry,
  // and trailing junk/offset text was silently ignored.
  const wallValid = !!wall
    && Number(wall[2]) >= 1 && Number(wall[2]) <= 12
    && Number(wall[3]) >= 1 && Number(wall[3]) <= 31
    && Number(wall[4]) <= 23 && Number(wall[5]) <= 59
    && Number(wall[6] || 0) <= 59
    && new Date(Date.UTC(Number(wall[1]), Number(wall[2]) - 1, Number(wall[3]))).getUTCDate() === Number(wall[3]);
  if (wall && wallValid && timezone) {
    const lastDate = new Date(Date.UTC(
      Number(wall[1]), Number(wall[2]) - 1,
      Number(wall[3]) + (occ - 1) * interval * 7
    ));
    const lastWallUtcMs = Date.UTC(
      lastDate.getUTCFullYear(), lastDate.getUTCMonth(), lastDate.getUTCDate(),
      Number(wall[4]), Number(wall[5]), Number(wall[6] || 0)
    );
    const zonedMs = wallTimeMsInTimezoneToUtcMs(lastWallUtcMs, timezone);
    if (zonedMs !== null) return new Date(zonedMs).toISOString();
  }
  if (wall && !wallValid) return undefined;
  const startMs = Date.parse(startIsoLocal);
  if (!Number.isFinite(startMs)) return undefined;
  const lastMs = startMs + (occ - 1) * interval * 7 * 24 * 60 * 60 * 1000;
  return new Date(lastMs).toISOString();
}

/** Interprets a wall-clock time (encoded as if UTC) in `timezone`
 * and returns the real UTC instant, or null for an unknown zone. */
function wallTimeMsInTimezoneToUtcMs(wallAsUtcMs: number, timezone: string): number | null {
  try {
    const offsetAt = (utcMs: number): number => {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: timezone,
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit',
        hourCycle: 'h23'
      }).formatToParts(new Date(utcMs));
      const map: Record<string, string> = {};
      for (const part of parts) map[part.type] = part.value;
      const asUtc = Date.UTC(
        Number(map.year), Number(map.month) - 1, Number(map.day),
        Number(map.hour === '24' ? '0' : map.hour), Number(map.minute), Number(map.second)
      );
      return asUtc - utcMs;
    };
    // Two passes settle DST-transition offsets.
    let utcMs = wallAsUtcMs - offsetAt(wallAsUtcMs);
    utcMs = wallAsUtcMs - offsetAt(utcMs);
    return Number.isFinite(utcMs) ? utcMs : null;
  } catch {
    return null;
  }
}

/** Sessions whose Zoom series ends within `withinDays` (or already
 * ended) — the teacher must re-sync/recreate before parents get
 * reminders for a series with no future occurrence. Sessions with no
 * stamped expiry (created before this tracking) are not guessed. */
export function findExpiringZoomSeries(
  sessions: GroupWeeklySession[],
  nowMs = Date.now(),
  withinDays = 28
): Array<{ session: GroupWeeklySession; expiresAt: string; expired: boolean }> {
  // Review23 round13: NaN nowMs made the horizon NaN and silenced
  // every warning; duplicate session rows warned twice; offline
  // sessions and blank meeting ids warned about a Zoom series that
  // does not exist; a non-ISO expiry string was Date.parse-guessed.
  const now = typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : Date.now();
  const horizon = now + (Number.isFinite(withinDays) ? Math.max(0, withinDays) : 28) * 24 * 60 * 60 * 1000;
  const seenIds = new Set<string>();
  const foldDigits = (v: string) => v.replace(/[\u0660-\u0669\u06F0-\u06F9\uFF10-\uFF19]/g, (d) => {
    const c = d.charCodeAt(0);
    return String(c - (c >= 0xFF10 ? 0xFF10 : c >= 0x06F0 ? 0x06F0 : 0x0660));
  });
  return (sessions || [])
    .map((sess) => ({
      sess,
      // Round30: numeric/seconds/Arabic expiry shapes normalize to
      // ISO; ISO strings keep the R29 digit-folded form.
      expiresAt: sess && typeof sess.zoomSeriesExpiresAt === 'string'
        && /^\d{4}-\d{2}-\d{2}T/.test(foldDigits(sess.zoomSeriesExpiresAt.trim()))
        ? foldDigits(sess.zoomSeriesExpiresAt.trim())
        // Strings stay ISO-or-numeric only (R13: no Date.parse guessing).
        : (sess && (typeof sess.zoomSeriesExpiresAt !== 'string'
            || /^\d+(\.\d+)?$/.test(foldDigits(sess.zoomSeriesExpiresAt.trim())))
          ? stampIsoOrNull(sess.zoomSeriesExpiresAt) ?? '' : ''),
    }))
    .filter(({ sess, expiresAt }) => {
      // R29: deleted:'false' (string) silenced the warning while a
      // deletedAt/status tombstone still warned; Arabic-digit ISO
      // expiry failed the shape regex and silenced it too.
      if (!sess || isDeletedRecord(sess) || isOfflineWeeklySession(sess)) return false;
      const meetingId = typeof sess.zoomMeetingId === 'string' ? sess.zoomMeetingId.trim() : '';
      if (!meetingId || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(expiresAt)) return false;
      const id = typeof sess.id === 'string' ? sess.id : '';
      if (id && seenIds.has(id)) return false;
      if (id) seenIds.add(id);
      return true;
    })
    .map(({ sess, expiresAt }) => ({
      session: sess,
      expiresAt,
      expired: Date.parse(expiresAt) < now
    }))
    .filter((x) => Number.isFinite(Date.parse(x.expiresAt)) && Date.parse(x.expiresAt) <= horizon)
    .sort((a, b) => Date.parse(a.expiresAt) - Date.parse(b.expiresAt));
}

export async function disconnectZoomAccount(): Promise<ZoomUiMetaState> {
  const res = await callZoomProxyJson('/api/zoom/disconnect', { method: 'POST', body: '{}' });
  // calendar #1: the server answers 503 disconnected:false when the
  // vault delete is not durable (credentials may return after a
  // restart). Never report "vault cleared" then — keep the connected
  // state visible so the teacher retries instead of trusting a lie.
  if (!res.ok || res.data?.disconnected === false) {
    const state = saveZoomUiMeta({
      lastError:
        res.error ||
        'Disconnect was not saved on the server — the saved Zoom credentials may still exist. Please retry disconnect.'
    });
    return { ...state, vaultCleared: false };
  }
  cachedZoomLoopbackSessionToken = null;
  const state = saveZoomUiMeta({
    connected: false,
    hasCredentials: false,
    maskedAccountId: null,
    maskedClientId: null,
    planType: 'unknown',
    isBasicPlan: false,
    maxMeetingMinutes: null,
    hostEmail: null,
    lastError: null
  });
  return { ...state, vaultCleared: true };
}

export async function fetchHostStartUrlForSession(
  zoomMeetingId: string
): Promise<{ ok: boolean; startUrl?: string; joinUrl?: string; exists?: boolean; error?: string }> {
  const cleanId = extractNumericZoomMeetingId(zoomMeetingId);
  if (!cleanId) {
    return { ok: false, error: 'Invalid numeric Zoom Meeting ID.' };
  }
  const res = await callZoomProxyJson(`/api/zoom/meetings/${encodeURIComponent(cleanId)}`, {
    method: 'GET'
  });
  if (!res.ok) {
    return {
      ok: false,
      // Team28: a 401/429/500/network failure proves nothing about
      // existence — only a 404 proves absence. `exists: true` for
      // every non-404 misled callers into trusting a dead meeting.
      exists: res.status === 404 ? false : undefined,
      error: res.error || 'Could not retrieve fresh host start link.'
    };
  }
  return {
    ok: true,
    exists: true,
    startUrl: typeof res.data?.startUrl === 'string' ? res.data.startUrl : undefined,
    joinUrl: typeof res.data?.joinUrl === 'string' ? res.data.joinUrl : undefined
  };
}

export function appendZoomHistoryEntry(
  history: ZoomMeetingHistory[],
  params: {
    session: GroupWeeklySession;
    action: ZoomHistoryAction;
    previousZoomMeetingId?: string;
    previousJoinUrl?: string;
    previousTopic?: string;
    newZoomMeetingId?: string;
    newJoinUrl?: string;
    newTopic?: string;
    reason?: string;
    deviceId?: string;
    nowMs?: number;
  }
): ZoomMeetingHistory[] {
  // Round13: NaN/Infinity nowMs threw RangeError from toISOString;
  // the history audit copy also kept the join `pwd=` passcode
  // forever (synced + backed up) although history is never used to
  // join — live join URLs keep pwd, history must not.
  const nowMs = typeof params.nowMs === 'number' && Number.isFinite(params.nowMs) && params.nowMs >= 0
    ? params.nowMs : Date.now();
  const redactHistoryUrl = (url?: string): string | undefined => (url
    ? redactZoomSecrets(url).replace(/([?&](?:pwd|passcode|password)=)[^&\s"']+/gi, '$1[REDACTED]')
    : undefined);
  const entry: ZoomMeetingHistory = {
    id: `zmh_${params.session?.id || 'unknown'}_${nowMs}_${Math.random().toString(36).slice(2, 6)}`,
    sessionId: params.session?.id,
    groupId: params.session?.groupId,
    action: params.action,
    previousZoomMeetingId: params.previousZoomMeetingId,
    previousJoinUrl: redactHistoryUrl(params.previousJoinUrl),
    previousTopic: params.previousTopic,
    newZoomMeetingId: params.newZoomMeetingId,
    newJoinUrl: redactHistoryUrl(params.newJoinUrl),
    newTopic: params.newTopic,
    reason: params.reason ? redactZoomSecrets(params.reason) : params.reason,
    recordedAt: new Date(nowMs).toISOString(),
    updatedAt: nowMs,
    originDeviceId: params.deviceId || 'local_device',
    originRevision: 1,
    deleted: false
  };
  return [entry, ...(history || [])].slice(0, 2000);
}

/**
 * Sets a manual Zoom fallback URL on a weekly session while archiving any previous meeting ID/URL cleanly.
 */
export function setManualZoomLinkForSession(params: {
  session: GroupWeeklySession;
  manualUrl: string;
  sessions: GroupWeeklySession[];
  records: ZoomMeetingRecord[];
  history: ZoomMeetingHistory[];
  reason?: string;
}): {
  ok: boolean;
  error?: string;
  updatedSession?: GroupWeeklySession;
  sessions: GroupWeeklySession[];
  records: ZoomMeetingRecord[];
  history: ZoomMeetingHistory[];
} {
  const parsed = normalizeCanonicalZoomJoinUrl(params.manualUrl);
  const trimmedRaw = String(params.manualUrl || '').trim();
  if (!parsed.valid || !parsed.canonicalUrl) {
    return {
      ok: false,
      error: 'Please enter a valid Zoom meeting link (e.g. https://zoom.us/j/...).',
      sessions: params.sessions,
      records: params.records,
      history: params.history
    };
  }

  const nowMs = Date.now();
  const prevUrl = params.session.zoomJoinUrl;
  const prevId = params.session.zoomMeetingId;

  let nextHistory = params.history;
  if (prevUrl || prevId) {
    nextHistory = appendZoomHistoryEntry(nextHistory, {
      session: params.session,
      action: 'manual_override',
      previousZoomMeetingId: prevId,
      previousJoinUrl: prevUrl,
      previousTopic: params.session.standardizedTitle,
      newZoomMeetingId: parsed.meetingId,
      newJoinUrl: parsed.canonicalUrl,
      newTopic: params.session.standardizedTitle,
      reason: params.reason || 'Teacher entered manual Zoom link override',
      nowMs
    });
  }

  const zoomChangedForCalendar =
    Boolean(params.session.googleCalendarEventId || normStatusTok(params.session.calendarSyncStatus) === 'synced') &&
    (parsed.canonicalUrl !== params.session.zoomJoinUrl || parsed.meetingId !== params.session.zoomMeetingId);

  const updatedSession: GroupWeeklySession = {
    ...params.session,
    zoomMeetingId: parsed.meetingId,
    zoomJoinUrl: parsed.canonicalUrl,
    zoomPasscode: parsed.passcode,
    meetingSource: 'manual',
    syncState: 'manual',
    // Team28: a manual meeting has no API series — clear the old
    // series expiry/last-synced/plan warning so findExpiringZoomSeries
    // cannot warn about this manual link using the old series' dates.
    zoomSeriesExpiresAt: undefined,
    lastSyncedAt: undefined,
    planWarning40Min: undefined,
    ...(zoomChangedForCalendar ? { calendarSyncStatus: 'needs_update' as const } : {}),
    lastError: undefined,
    updatedAt: nowMs,
    version: (params.session.version || 1) + 1,
    originRevision: (params.session.originRevision || 1) + 1
  };

  // Team28: upsert — an absent session used to report ok:true while
  // the manual link was silently dropped (create/link already upsert).
  const nextSessions = params.sessions.some((s) => s.id === updatedSession.id)
    ? params.sessions.map((s) => (s.id === updatedSession.id ? updatedSession : s))
    : [...params.sessions, updatedSession];
  const nextRecords = params.records.map((r) =>
    r.sessionId === updatedSession.id && normStatusTok(r.status) === 'active'
      ? { ...r, status: 'superseded' as const, supersededByMeetingId: parsed.meetingId, updatedAt: nowMs }
      : r
  );

  return {
    ok: true,
    updatedSession,
    sessions: nextSessions,
    records: nextRecords,
    history: nextHistory
  };
}

/**
 * Creates a standardized recurring Zoom meeting (`type = 8`) for one weekly session via `/api/zoom/meetings/create`.
 * Archives any pre-existing manual/legacy/previous API link BEFORE replacing so historical recordings keep matching.
 */
export async function createOrReplaceZoomMeetingForSession(params: {
  session: GroupWeeklySession;
  sessions: GroupWeeklySession[];
  records: ZoomMeetingRecord[];
  history: ZoomMeetingHistory[];
  timezone?: string;
  actionType?: ZoomHistoryAction;
  reason?: string;
  deletePreviousRemote?: boolean;
  replaceWholeGroup?: boolean;
}): Promise<{
  ok: boolean;
  rateLimited?: boolean;
  error?: string;
  updatedSession?: GroupWeeklySession;
  createdRecord?: ZoomMeetingRecord;
  sessions: GroupWeeklySession[];
  records: ZoomMeetingRecord[];
  history: ZoomMeetingHistory[];
  archivedPrevious: boolean;
  planWarning40Min: boolean;
}> {
  // Review20 #28: the session's own timezone wins — an update must
  // not silently move the meeting to the current default zone.
  const tz = params.session.timezone || params.timezone || loadZoomUiMeta().defaultTimezone || DEFAULT_ZOOM_TIMEZONE;
  const { startTimeIsoLocal } = computeNextSessionStartWallTime(
    params.session.weekday,
    params.session.startTime,
    tz,
    undefined,
    params.session.recurrence
  );
  const repeatInterval = normalizeScheduleRecurrence(params.session.recurrence).startsWith('biweekly') ? 2 : 1;

  const res = await callZoomProxyJson('/api/zoom/meetings/create', {
    method: 'POST',
    body: JSON.stringify({
      topic: params.session.standardizedTitle,
      startTime: startTimeIsoLocal,
      duration: params.session.durationMinutes,
      timezone: tz,
      weeklyDay: toZoomWeeklyDayNumber(params.session.weekday),
      repeatInterval,
      waitingRoom: false,
      // BUG-15: Grain can only pick up lessons that were actually recorded.
      // Cloud auto-recording is forwarded by both the server proxy and the
      // native bridge (Android plugin) — there is no per-teacher setting for
      // this, so every app-created meeting records to the cloud by default.
      autoRecording: 'cloud'
    })
  });

  // Team28: never bind whatever the bridge/proxy returned verbatim.
  // A host-start (/s/?zak=), recording, or foreign-host URL — or a
  // non-numeric/mismatched meeting ID — must not be stored, marked
  // synced, and sent to parents. The old link is preserved and the
  // next sync's inventory verification can still adopt the meeting
  // that may have been created remotely.
  const returnedMeetingId = extractNumericZoomMeetingId(String(res.data?.zoomMeetingId ?? ''));
  const returnedJoin = normalizeCanonicalZoomJoinUrl(String(res.data?.joinUrl ?? ''));
  const returnedJoinIsValid = Boolean(
    res.ok &&
    returnedMeetingId &&
    returnedJoin.valid &&
    returnedJoin.canonicalUrl &&
    returnedJoin.meetingId === returnedMeetingId
  );
  if (!returnedJoinIsValid) {
    const nowMs = Date.now();
    const invalidResponseError = res.ok
      ? 'Zoom returned an invalid meeting link; the previous link was kept. Please sync again.'
      : res.error || 'Failed to create Zoom meeting.';
    const erroredSession: GroupWeeklySession = {
      ...params.session,
      syncState: 'error',
      lastError: invalidResponseError,
      updatedAt: nowMs
    };
    return {
      ok: false,
      rateLimited: res.status === 429 || res.code === 'RATE_LIMITED',
      error: invalidResponseError,
      sessions: params.sessions.map((s) => (s.id === params.session.id ? erroredSession : s)),
      records: params.records,
      history: params.history,
      archivedPrevious: false,
      planWarning40Min: false
    };
  }

  const nowMs = Date.now();
  const prevId = params.session.zoomMeetingId;
  const prevUrl = params.session.zoomJoinUrl;
  const hadPrevious = Boolean(prevId || prevUrl);

  let nextHistory = params.history;
  if (hadPrevious) {
    nextHistory = appendZoomHistoryEntry(nextHistory, {
      session: params.session,
      action:
        params.actionType ||
        (normStatusTok(params.session.meetingSource) === 'manual' || normStatusTok(params.session.meetingSource) === 'legacy_migrated'
          ? 'migrated_replace'
          : 'regenerated'),
      previousZoomMeetingId: prevId,
      previousJoinUrl: prevUrl,
      previousTopic: params.session.standardizedTitle,
      newZoomMeetingId: String(res.data.zoomMeetingId),
      newJoinUrl: String(res.data.joinUrl),
      newTopic: String(res.data.topic || params.session.standardizedTitle),
      reason: params.reason || 'Created standardized recurring Zoom meeting',
      nowMs
    });
  } else {
    nextHistory = appendZoomHistoryEntry(nextHistory, {
      session: params.session,
      action: 'created',
      newZoomMeetingId: String(res.data.zoomMeetingId),
      newJoinUrl: String(res.data.joinUrl),
      newTopic: String(res.data.topic || params.session.standardizedTitle),
      reason: params.reason || 'Created standardized recurring Zoom meeting',
      nowMs
    });
  }

  // Optionally delete previous API-managed meeting only if explicitly requested and it differs from new
  if (
    params.deletePreviousRemote &&
    prevId &&
    prevId !== String(res.data.zoomMeetingId) &&
    normStatusTok(params.session.meetingSource) === 'zoom_api'
  ) {
    await callZoomProxyJson(`/api/zoom/meetings/${encodeURIComponent(prevId)}`, { method: 'DELETE' });
  }

  const uiMeta = loadZoomUiMeta();
  const planWarning40Min = Boolean(res.data.planWarning40Min || (uiMeta.isBasicPlan && params.session.durationMinutes >= 41));

  const newJoinUrl = returnedJoin.canonicalUrl as string;
  const newMeetingId = returnedMeetingId as string;
  const newPasscode =
    typeof res.data.meetingPasscode === 'string' && res.data.meetingPasscode
      ? res.data.meetingPasscode
      : returnedJoin.passcode;
  const zoomChangedForCalendar =
    Boolean(params.session.googleCalendarEventId || normStatusTok(params.session.calendarSyncStatus) === 'synced') &&
    (newJoinUrl !== params.session.zoomJoinUrl ||
      newMeetingId !== params.session.zoomMeetingId ||
      newPasscode !== params.session.zoomPasscode);

  const updatedSession: GroupWeeklySession = {
    ...params.session,
    timezone: tz,
    zoomMeetingId: newMeetingId,
    zoomJoinUrl: newJoinUrl,
    zoomPasscode: newPasscode,
    zoomHostEmail: typeof res.data.hostEmail === 'string' ? res.data.hostEmail : uiMeta.hostEmail || undefined,
    meetingSource: 'zoom_api',
    syncState: 'synced',
    lastSyncedAt: new Date(nowMs).toISOString(),
    zoomSeriesExpiresAt: computeZoomSeriesExpiresAt(startTimeIsoLocal, repeatInterval, ZOOM_SERIES_MAX_OCCURRENCES, tz),
    ...(zoomChangedForCalendar ? { calendarSyncStatus: 'needs_update' as const } : {}),
    lastError: undefined,
    planWarning40Min,
    updatedAt: nowMs,
    version: (params.session.version || 1) + 1,
    originRevision: (params.session.originRevision || 1) + 1
  };

  const createdRecord = buildZoomMeetingRecordFromSession(updatedSession, {
    zoomMeetingId: updatedSession.zoomMeetingId!,
    joinUrl: updatedSession.zoomJoinUrl!,
    meetingPasscode: updatedSession.zoomPasscode,
    hostEmail: updatedSession.zoomHostEmail,
    isBasicPlan: uiMeta.isBasicPlan || planWarning40Min,
    nowMs
  });

  // Only replace other slots of the same group if explicitly requested; default is strictly per-slot isolation.
  const replaceWholeGroup = params.replaceWholeGroup === true;
  const hasTargetSession = params.sessions.some((s) => s.id === updatedSession.id);
  const baseSessions = hasTargetSession ? params.sessions : [...params.sessions, updatedSession];
  const nextSessions = baseSessions.map((s) => {
    if (s.id === updatedSession.id) return updatedSession;
    if (!replaceWholeGroup || s.groupId !== updatedSession.groupId || isDeletedRecord(s)) return s;
    const calendarNeedsUpdate = Boolean(s.googleCalendarEventId || normStatusTok(s.calendarSyncStatus) === 'synced');
    // Team28: the copied meeting carries ONE slot's topic/weekday/
    // time. Marking a different slot 'synced' with it approves a
    // wrong-titled meeting for that slot and breaks title-based
    // recording matching. Only an identical slot is synced; a
    // mismatched slot keeps the shared link but as an honest error
    // (needs_update would PATCH the shared meeting to this slot and
    // ping-pong), so the next sync creates its own meeting.
    const sameSlot =
      s.weekday === updatedSession.weekday &&
      normalize24HourTime(s.startTime, '') === normalize24HourTime(updatedSession.startTime, '') &&
      s.standardizedTitle === updatedSession.standardizedTitle;
    return {
      ...s,
      zoomMeetingId: newMeetingId,
      zoomJoinUrl: newJoinUrl,
      zoomPasscode: newPasscode,
      zoomHostEmail: updatedSession.zoomHostEmail,
      zoomSeriesExpiresAt: updatedSession.zoomSeriesExpiresAt,
      planWarning40Min,
      meetingSource: 'zoom_api' as const,
      syncState: sameSlot ? ('synced' as const) : ('error' as const),
      lastSyncedAt: sameSlot ? new Date(nowMs).toISOString() : s.lastSyncedAt,
      ...(calendarNeedsUpdate ? { calendarSyncStatus: 'needs_update' as const } : {}),
      lastError: sameSlot
        ? undefined
        : 'Shared group Zoom meeting belongs to another weekly slot; sync this slot to create its own meeting.',
      updatedAt: nowMs,
      version: (s.version || 1) + 1,
      originRevision: (s.originRevision || 1) + 1
    };
  });
  const groupHistory = replaceWholeGroup
    ? params.sessions
        .filter((s) => s.groupId === updatedSession.groupId && s.id !== updatedSession.id && !isDeletedRecord(s) && (s.zoomMeetingId || s.zoomJoinUrl))
        .reduce((history, previousSession) => appendZoomHistoryEntry(history, {
          session: previousSession,
          action: 'regenerated',
          previousZoomMeetingId: previousSession.zoomMeetingId,
          previousJoinUrl: previousSession.zoomJoinUrl,
          previousTopic: previousSession.standardizedTitle,
          newZoomMeetingId: newMeetingId,
          newJoinUrl,
          newTopic: updatedSession.standardizedTitle,
          reason: 'Group-wide canonical Zoom link replacement',
          nowMs
        }), nextHistory)
    : nextHistory;
  const nextRecords = [
    ...params.records
      .map((r) => {
        const matchesTarget = replaceWholeGroup
          ? r.groupId === updatedSession.groupId
          : r.sessionId === updatedSession.id;
        return matchesTarget && normStatusTok(r.status) === 'active'
          ? { ...r, status: 'superseded' as const, supersededByMeetingId: createdRecord.zoomMeetingId, updatedAt: nowMs }
          : r;
      })
      // Team28: record IDs are deterministic (session+meeting), so
      // recreating the same meeting produced a superseded record and
      // an active record with the SAME id — ID-keyed merge/storage
      // could drop the active one. History already archives the old
      // binding; drop the same-ID residue.
      .filter((r) => r.id !== createdRecord.id),
    createdRecord
  ];

  return {
    ok: true,
    updatedSession,
    createdRecord,
    sessions: nextSessions,
    records: nextRecords,
    history: groupHistory,
    archivedPrevious: hadPrevious,
    planWarning40Min
  };
}

interface RemoteInspectedZoomMeeting {
  zoomMeetingId: string;
  topic: string;
  joinUrl: string;
  meetingPasscode?: string;
  type?: number;
  startTime?: string;
  duration?: number;
  timezone?: string;
  recurrence?: {
    type?: number;
    repeatInterval?: number;
    weeklyDays?: string;
  };
  occurrences?: Array<{
    occurrenceId?: string;
    startTime?: string;
    duration?: number;
    status?: string;
  }>;
}

function normalizeZoomTopicForComparison(topic?: string | null): string {
  return String(topic || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

const EN_SHORT_WEEKDAY_TO_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6
};

function extractZonedWeekdayAndTime(
  rawStartTime: string | undefined,
  timeZone: string
): { weekday: number; timeHm: string; dateYmd: string } | null {
  const raw = String(rawStartTime || '').trim();
  if (!raw) return null;

  // Wall-clock local ISO without offset (e.g. "2026-11-16T19:00:00")
  const wallMatch = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::\d{2})?$/.exec(raw);
  if (wallMatch) {
    const y = Number(wallMatch[1]);
    const mo = Number(wallMatch[2]) - 1;
    const da = Number(wallMatch[3]);
    const dt = new Date(Date.UTC(y, mo, da, 12, 0, 0));
    if (!Number.isNaN(dt.getTime())) {
      return {
        weekday: dt.getUTCDay(),
        timeHm: `${wallMatch[4]}:${wallMatch[5]}`,
        dateYmd: `${wallMatch[1]}-${wallMatch[2]}-${wallMatch[3]}`
      };
    }
  }

  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return null;

  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: timeZone || DEFAULT_ZOOM_TIMEZONE,
      weekday: 'short',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    });
    const parts = formatter.formatToParts(parsed);
    const wk = parts.find((p) => p.type === 'weekday')?.value || '';
    const hr = parts.find((p) => p.type === 'hour')?.value || '';
    const mi = parts.find((p) => p.type === 'minute')?.value || '';
    const weekday = EN_SHORT_WEEKDAY_TO_INDEX[wk];
    if (typeof weekday !== 'number' || !hr || !mi) return null;
    const normHr = hr === '24' ? '00' : hr.padStart(2, '0');
    const yy = parts.find((p) => p.type === 'year')?.value || '';
    const mo = parts.find((p) => p.type === 'month')?.value || '';
    const da = parts.find((p) => p.type === 'day')?.value || '';
    return { weekday, timeHm: `${normHr}:${mi.padStart(2, '0')}`, dateYmd: `${yy}-${mo}-${da}` };
  } catch {
    return null;
  }
}

function parseZoomWeeklyDays(raw?: string): number[] {
  if (!raw) return [];
  // Team28: dedupe — "2,2" is one weekday, not extra weekdays.
  return [...new Set(
    String(raw)
      .split(/[,\s]+/)
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n >= 1 && n <= 7)
  )];
}

/** Canonical IANA name for a timezone alias (Egypt -> Africa/Cairo),
 * or the trimmed input when unknown. Team28 finding 18. */
function canonicalTimezoneName(tz: string): string {
  const clean = String(tz || '').trim();
  if (!clean) return clean;
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: clean }).resolvedOptions().timeZone || clean;
  } catch {
    return clean;
  }
}

/**
 * Strictly evaluates whether an existing remote Zoom meeting matches a GroupWeeklySession.
 * Name/topic match alone is NEVER sufficient for automatic linking — requires recurring type (8)
 * plus verified weekday/time/duration agreement.
 */
export function evaluateRemoteZoomMeetingMatch(
  session: GroupWeeklySession,
  remote: RemoteInspectedZoomMeeting,
  fallbackTimezone = DEFAULT_ZOOM_TIMEZONE
): ZoomVerifiedMeetingCandidate {
  const reasons: string[] = [];
  const topicMatch =
    Boolean((remote.topic || '').trim()) &&
    normalizeZoomTopicForComparison(remote.topic) ===
      normalizeZoomTopicForComparison(session.standardizedTitle);

  const expectedZoomDay = toZoomWeeklyDayNumber(session.weekday);
  const expectedTimeHm = normalize24HourTime(session.startTime, session.startTime);
  const expectedRepeatInterval: 1 | 2 =
    normalizeScheduleRecurrence(session.recurrence).startsWith('biweekly') ? 2 : 1;
  const sessionTz = session.timezone || fallbackTimezone || DEFAULT_ZOOM_TIMEZONE;
  const remoteTz = (remote.timezone || '').trim();
  // army21 P3-4: compare the remote start in the SESSION timezone.
  // The old code used the REMOTE zone, so 17:00 Europe/Berlin matched
  // a 17:00 Africa/Cairo session as verified_strong although the
  // instant is an hour off. A wall-clock startTime (no offset) is in
  // the remote zone, so a differing remote zone cannot be converted
  // from wall time alone — that is a schedule mismatch, not a match.
  const effectiveTz = sessionTz;

  const weeklyDays = parseZoomWeeklyDays(remote.recurrence?.weeklyDays);
  // Team28: occurrences[0] may be past or deleted (a moved/deleted
  // occurrence has a different start). Prefer the next live one.
  const liveOccurrences = (remote.occurrences || []).filter((o) => o && o.status !== 'deleted');
  const nextOccurrence =
    liveOccurrences.find((o) => {
      const ms = Date.parse(String(o.startTime || ''));
      return Number.isFinite(ms) && ms >= Date.now() - 60 * 60 * 1000;
    }) || liveOccurrences[0];
  const rawOccurrenceStart = remote.startTime || nextOccurrence?.startTime;
  const isWallClockStart = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(String(rawOccurrenceStart || '').trim());
  const remoteTzDiffers = Boolean(
    remoteTz && canonicalTimezoneName(remoteTz) !== canonicalTimezoneName(sessionTz)
  );
  const zonedStart = extractZonedWeekdayAndTime(rawOccurrenceStart, effectiveTz);
  const remoteDuration =
    typeof remote.duration === 'number' && remote.duration > 0
      ? remote.duration
      : typeof nextOccurrence?.duration === 'number' && nextOccurrence.duration > 0
      ? nextOccurrence.duration
      : undefined;

  // Team28: verified_strong requires a real canonical join URL for
  // THIS meeting — any non-empty string (host-start, recording,
  // foreign host) used to pass.
  const parsedRemoteJoin = normalizeCanonicalZoomJoinUrl(remote.joinUrl || '');
  const hasJoinUrl = Boolean(
    parsedRemoteJoin.valid &&
    parsedRemoteJoin.canonicalUrl &&
    (!parsedRemoteJoin.meetingId || parsedRemoteJoin.meetingId === remote.zoomMeetingId)
  );
  const isRecurringType8 = remote.type === 8;
  const typeMismatch = typeof remote.type === 'number' && remote.type !== 8;
  if (typeMismatch) reasons.push(`Meeting type is ${remote.type} (expected recurring type 8)`);

  let weekdayConfirmed = false;
  let scheduleMismatch = false;

  if (weeklyDays.length > 0) {
    if (weeklyDays.includes(expectedZoomDay) && weeklyDays.length === 1) {
      weekdayConfirmed = true;
      reasons.push(`Recurrence weekday matches (${session.weekdayName})`);
    } else if (weeklyDays.includes(expectedZoomDay)) {
      // Review20 #18: extra weekly days = a different schedule.
      scheduleMismatch = true;
      reasons.push(`Recurrence has extra weekdays (remote weekly_days=${weeklyDays.join(',')})`);
    } else {
      scheduleMismatch = true;
      reasons.push(`Recurrence weekday mismatch (remote weekly_days=${weeklyDays.join(',')})`);
    }
  } else if (zonedStart) {
    if (zonedStart.weekday === session.weekday) {
      weekdayConfirmed = true;
      reasons.push(`Start weekday matches (${session.weekdayName})`);
    } else {
      scheduleMismatch = true;
      reasons.push(`Start weekday mismatch`);
    }
  }

  let timeConfirmed = false;
  if (remoteTzDiffers && isWallClockStart) {
    // Wall time in another zone: weekday/time/phase read off it are
    // not the session's — never verified_strong from this alone.
    scheduleMismatch = true;
    reasons.push(`Timezone mismatch (remote ${remoteTz}, session ${sessionTz})`);
  } else if (remoteTzDiffers && zonedStart) {
    reasons.push(`Remote timezone ${remoteTz} converted to session timezone ${sessionTz} for comparison`);
  }
  if (zonedStart && !(remoteTzDiffers && isWallClockStart)) {
    if (zonedStart.timeHm === expectedTimeHm) {
      timeConfirmed = true;
      reasons.push(`Start time matches (${expectedTimeHm} ${effectiveTz})`);
    } else {
      scheduleMismatch = true;
      reasons.push(`Start time mismatch (remote ${zonedStart.timeHm}, expected ${expectedTimeHm})`);
    }
  }

  if (remoteDuration !== undefined) {
    if (remoteDuration !== session.durationMinutes) {
      scheduleMismatch = true;
      reasons.push(`Duration mismatch (remote ${remoteDuration}m, expected ${session.durationMinutes}m)`);
    } else {
      reasons.push(`Duration matches (${remoteDuration}m)`);
    }
  }

  // Review21: Zoom recurrence type 2 = weekly; a daily/monthly
  // series with matching weekly_days is a different schedule.
  if (
    typeof remote.recurrence?.type === 'number' &&
    remote.recurrence.type !== 2
  ) {
    scheduleMismatch = true;
    reasons.push(`Recurrence type mismatch (remote type ${remote.recurrence.type}, expected weekly type 2)`);
  }
  if (
    typeof remote.recurrence?.repeatInterval === 'number' &&
    remote.recurrence.repeatInterval !== expectedRepeatInterval
  ) {
    scheduleMismatch = true;
    reasons.push(
      `Repeat interval mismatch (remote ${remote.recurrence.repeatInterval}, expected ${expectedRepeatInterval})`
    );
  }

  // Review20 #18: biweekly phase — repeat_interval=2 in the wrong
  // A/B week is a different schedule.
  if ((normalizeScheduleRecurrence(session.recurrence).startsWith('biweekly')) && zonedStart?.dateYmd) {
    const expectedWeek = normalizeScheduleRecurrence(session.recurrence) === 'biweekly_a' ? 'A' : 'B';
    if (getAlternatingWeekFromYmdUtc(zonedStart.dateYmd) !== expectedWeek) {
      scheduleMismatch = true;
      reasons.push(`Biweekly phase mismatch (remote starts in week ${getAlternatingWeekFromYmdUtc(zonedStart.dateYmd)}, expected ${expectedWeek})`);
    }
  }

  const sessionBoundId = extractNumericZoomMeetingId(session.zoomMeetingId || session.zoomJoinUrl);
  const sameIdAsSession = Boolean(sessionBoundId && sessionBoundId === remote.zoomMeetingId);
  if (sameIdAsSession) {
    reasons.push('Meeting ID matches session record');
  }

  let matchConfidence: ZoomVerifiedMeetingCandidate['matchConfidence'] = 'schedule_mismatch';
  // Review21: the meeting ID is the programmatic identifier — a
  // renamed topic must not demote the session's own API-managed
  // meeting (with a matching schedule) to schedule_mismatch and
  // invite a duplicate. A MANUAL link still needs the standardized
  // topic: replacing it is the migration's whole point.
  if (topicMatch || (sameIdAsSession && normStatusTok(session.meetingSource) === 'zoom_api')) {
    const hasStrongScheduleProof =
      isRecurringType8 &&
      weekdayConfirmed &&
      (timeConfirmed || (weeklyDays.length > 0 && sameIdAsSession)) &&
      !scheduleMismatch &&
      !typeMismatch &&
      hasJoinUrl;

    if (hasStrongScheduleProof) {
      matchConfidence = 'verified_strong';
    } else {
      if (!isRecurringType8 && !typeMismatch) {
        reasons.push('Recurring meeting type (8) not confirmed');
      }
      if (!weekdayConfirmed) {
        reasons.push('Weekday schedule not confirmed');
      }
      if (!timeConfirmed) {
        reasons.push('Start time not confirmed');
      }
      matchConfidence = 'topic_only_ambiguous';
    }
  }

  return {
    zoomMeetingId: remote.zoomMeetingId,
    topic: remote.topic,
    joinUrl: remote.joinUrl,
    meetingPasscode: remote.meetingPasscode,
    type: remote.type,
    startTime: rawOccurrenceStart,
    duration: remoteDuration,
    timezone: remote.timezone,
    recurrenceWeeklyDays: remote.recurrence?.weeklyDays,
    recurrenceRepeatInterval: remote.recurrence?.repeatInterval,
    matchConfidence,
    reasons
  };
}

/**
 * Strictly read-only remote inspection via GET /api/zoom/meetings/:meetingId.
 * NEVER creates, modifies, or deletes remote Zoom meetings.
 */
async function inspectZoomMeetingDetails(meetingId: string): Promise<{
  ok: boolean;
  exists: boolean;
  status: number;
  rateLimited?: boolean;
  detail?: RemoteInspectedZoomMeeting;
  error?: string;
}> {
  const cleanId = extractNumericZoomMeetingId(meetingId);
  if (!cleanId) {
    return { ok: false, exists: false, status: 400, error: 'Invalid numeric Zoom meeting ID.' };
  }

  const res = await callZoomProxyJson(`/api/zoom/meetings/${encodeURIComponent(cleanId)}`, {
    method: 'GET'
  });

  if (res.status === 404 || res.data?.exists === false) {
    return { ok: false, exists: false, status: 404, error: res.error || 'Zoom meeting not found.' };
  }

  if (!res.ok || !res.data) {
    return {
      ok: false,
      exists: true,
      status: res.status || 502,
      rateLimited: res.status === 429 || res.code === 'RATE_LIMITED',
      error: res.error || `Failed to inspect Zoom meeting ${cleanId}.`
    };
  }

  const canonicalUrl =
    normalizeCanonicalZoomJoinUrl(res.data.joinUrl || res.data.join_url || '').canonicalUrl ||
    redactZoomSecrets(String(res.data.joinUrl || res.data.join_url || ''));

  const rawRec = res.data.recurrence;
  const recurrence =
    rawRec && typeof rawRec === 'object'
      ? {
          type: typeof rawRec.type === 'number' ? rawRec.type : undefined,
          repeatInterval:
            typeof rawRec.repeatInterval === 'number'
              ? rawRec.repeatInterval
              : typeof rawRec.repeat_interval === 'number'
              ? rawRec.repeat_interval
              : undefined,
          weeklyDays:
            rawRec.weeklyDays !== undefined && rawRec.weeklyDays !== null
              ? String(rawRec.weeklyDays)
              : rawRec.weekly_days !== undefined && rawRec.weekly_days !== null
              ? String(rawRec.weekly_days)
              : undefined
        }
      : undefined;

  const occurrences = Array.isArray(res.data.occurrences)
    ? res.data.occurrences.map((o: any) => ({
        occurrenceId: o?.occurrenceId || o?.occurrence_id,
        startTime: o?.startTime || o?.start_time,
        duration: typeof o?.duration === 'number' ? o.duration : undefined,
        status: typeof o?.status === 'string' ? o.status : undefined
      }))
    : undefined;

  return {
    ok: true,
    exists: true,
    status: res.status || 200,
    detail: {
      zoomMeetingId: extractNumericZoomMeetingId(String(res.data.zoomMeetingId || res.data.id || cleanId)) || cleanId,
      topic: String(res.data.topic || ''),
      joinUrl: canonicalUrl,
      meetingPasscode: typeof res.data.meetingPasscode === 'string' ? res.data.meetingPasscode : undefined,
      type: typeof res.data.type === 'number' ? res.data.type : undefined,
      startTime: typeof res.data.startTime === 'string' ? res.data.startTime : undefined,
      duration: typeof res.data.duration === 'number' ? res.data.duration : undefined,
      timezone: typeof res.data.timezone === 'string' ? res.data.timezone : undefined,
      recurrence,
      occurrences
    }
  };
}

/**
 * Pure, non-destructive helper that binds an existing verified (or user-selected) Zoom meeting
 * to a single weekly session slot without creating, patching, or deleting any remote Zoom meeting.
 */
export function linkVerifiedZoomMeetingToSession(params: {
  session: GroupWeeklySession;
  meeting: {
    zoomMeetingId: string;
    joinUrl: string;
    meetingPasscode?: string;
    topic?: string;
    timezone?: string;
    hostEmail?: string;
  };
  sessions: GroupWeeklySession[];
  records: ZoomMeetingRecord[];
  history: ZoomMeetingHistory[];
  timezone?: string;
  reason?: string;
 }): {
  ok: boolean;
  error?: string;
  updatedSession: GroupWeeklySession;
  linkedRecord: ZoomMeetingRecord;
  sessions: GroupWeeklySession[];
  records: ZoomMeetingRecord[];
  history: ZoomMeetingHistory[];
  planWarning40Min: boolean;
} {
  const nowMs = Date.now();
  const uiMeta = loadZoomUiMeta();
  const tz = params.timezone || params.meeting.timezone || params.session.timezone || uiMeta.defaultTimezone || DEFAULT_ZOOM_TIMEZONE;
  const cleanMeetingId = extractNumericZoomMeetingId(params.meeting.zoomMeetingId);
  const parsedUrl = normalizeCanonicalZoomJoinUrl(params.meeting.joinUrl);
  // Team28: reject non-join URLs / non-numeric or mismatched IDs
  // instead of storing them raw and marking the session synced.
  // Collections return unchanged; callers must check `ok`.
  if (
    !cleanMeetingId ||
    !parsedUrl.valid ||
    !parsedUrl.canonicalUrl ||
    (parsedUrl.meetingId && parsedUrl.meetingId !== cleanMeetingId)
  ) {
    return {
      ok: false,
      error: 'The selected Zoom meeting link is not a valid join link; nothing was linked.',
      updatedSession: params.session,
      linkedRecord: buildZoomMeetingRecordFromSession(params.session, {
        zoomMeetingId: params.session.zoomMeetingId || '',
        joinUrl: params.session.zoomJoinUrl || '',
        nowMs
      }),
      sessions: params.sessions,
      records: params.records,
      history: params.history,
      planWarning40Min: false
    };
  }
  const canonicalJoinUrl = parsedUrl.canonicalUrl;
  const passcode = params.meeting.meetingPasscode || parsedUrl.passcode || params.session.zoomPasscode;
  const planWarning40Min = Boolean(uiMeta.isBasicPlan && params.session.durationMinutes >= 41);

  const zoomChangedForCalendar =
    Boolean(params.session.googleCalendarEventId || normStatusTok(params.session.calendarSyncStatus) === 'synced') &&
    (canonicalJoinUrl !== params.session.zoomJoinUrl || cleanMeetingId !== params.session.zoomMeetingId);

  const updatedSession: GroupWeeklySession = {
    ...params.session,
    timezone: tz,
    zoomMeetingId: cleanMeetingId,
    zoomJoinUrl: canonicalJoinUrl,
    zoomPasscode: passcode,
    zoomHostEmail: params.meeting.hostEmail || uiMeta.hostEmail || params.session.zoomHostEmail,
    meetingSource: 'zoom_api',
    syncState: 'synced',
    lastSyncedAt: new Date(nowMs).toISOString(),
    ...(zoomChangedForCalendar ? { calendarSyncStatus: 'needs_update' as const } : {}),
    lastError: undefined,
    planWarning40Min,
    updatedAt: nowMs,
    version: (params.session.version || 1) + 1,
    originRevision: (params.session.originRevision || 1) + 1
  };

  const linkedRecord = buildZoomMeetingRecordFromSession(updatedSession, {
    zoomMeetingId: cleanMeetingId,
    joinUrl: canonicalJoinUrl,
    meetingPasscode: passcode,
    hostEmail: updatedSession.zoomHostEmail,
    isBasicPlan: uiMeta.isBasicPlan || planWarning40Min,
    nowMs
  });

  const nextHistory = appendZoomHistoryEntry(params.history, {
    session: params.session,
    action: 'verified_existing',
    previousZoomMeetingId: params.session.zoomMeetingId !== cleanMeetingId ? params.session.zoomMeetingId : undefined,
    previousJoinUrl: params.session.zoomJoinUrl !== canonicalJoinUrl ? params.session.zoomJoinUrl : undefined,
    previousTopic: params.session.standardizedTitle,
    newZoomMeetingId: cleanMeetingId,
    newJoinUrl: canonicalJoinUrl,
    newTopic: params.meeting.topic || params.session.standardizedTitle,
    reason: params.reason || 'Verified and linked existing standardized Zoom meeting without duplication',
    nowMs
  });

  const hasTarget = params.sessions.some((s) => s.id === updatedSession.id);
  const nextSessions = hasTarget
    ? params.sessions.map((s) => (s.id === updatedSession.id ? updatedSession : s))
    : [...params.sessions, updatedSession];

  const nextRecords = [
    ...params.records.map((r) =>
      r.sessionId === updatedSession.id && normStatusTok(r.status) === 'active' && r.zoomMeetingId !== cleanMeetingId
        ? { ...r, status: 'superseded' as const, supersededByMeetingId: cleanMeetingId, updatedAt: nowMs }
        : r
    ).filter((r) =>
      // Team28: also drop any same-ID residue (deterministic record
      // ID) so exactly one record carries linkedRecord.id.
      r.id !== linkedRecord.id &&
      !(r.sessionId === updatedSession.id && r.zoomMeetingId === cleanMeetingId && normStatusTok(r.status) === 'active')
    ),
    linkedRecord
  ];

  return {
    ok: true,
    updatedSession,
    linkedRecord,
    sessions: nextSessions,
    records: nextRecords,
    history: nextHistory,
    planWarning40Min
  };
}

/**
 * Strictly READ-ONLY recovery/verification against Zoom.
 * Checks existing session.zoomMeetingId first, then host scheduled meetings inventory.
 * NEVER creates, patches, or deletes any remote Zoom meeting.
 * Name/topic alone is NEVER auto-linked; ambiguous or name-only matches return `outcome: 'ambiguous'`.
 */
export async function verifyAndRecoverZoomMeetingForSession(params: {
  session: GroupWeeklySession;
  sessions: GroupWeeklySession[];
  timezone?: string;
  cachedInventory?: ZoomScheduledMeetingItem[] | null;
  inventoryLoader?: () => Promise<{ ok: boolean; meetings: ZoomScheduledMeetingItem[]; unavailable?: boolean; rateLimited?: boolean; error?: string }>;
}): Promise<{
  outcome: 'verified_existing' | 'ambiguous' | 'not_found' | 'error';
  candidate?: ZoomVerifiedMeetingCandidate;
  ambiguousItem?: ZoomAmbiguousMatchItem;
  rateLimited?: boolean;
  error?: string;
}> {
  const tz = params.timezone || params.session.timezone || loadZoomUiMeta().defaultTimezone || DEFAULT_ZOOM_TIMEZONE;
  const otherBoundMeetingIds = new Set<string>(
    (params.sessions || [])
      .filter((s) => s && !isDeletedRecord(s) && s.id !== params.session.id && normStatusTok(s.meetingSource) === 'zoom_api' && normStatusTok(s.syncState) === 'synced' && s.zoomMeetingId)
      .map((s) => extractNumericZoomMeetingId(s.zoomMeetingId) || '')
      .filter(Boolean)
  );

  // Step 1: If session already carries a Zoom meeting ID, inspect it directly (read-only GET)
  const existingId = extractNumericZoomMeetingId(params.session.zoomMeetingId || params.session.zoomJoinUrl);
  if (existingId) {
    const inspected = await inspectZoomMeetingDetails(existingId);
    if (inspected.rateLimited) {
      return { outcome: 'error', rateLimited: true, error: inspected.error };
    }
    // Team28: a transient inspect failure (500/401/network) on a
    // KNOWN meeting ID must never fall through to inventory ->
    // not_found -> create, which minted a duplicate while the old
    // meeting still existed. Only a proven 404 may proceed.
    if (!inspected.ok && inspected.status !== 404) {
      return {
        outcome: 'error',
        error: inspected.error || 'Could not verify the existing Zoom meeting; nothing was created.'
      };
    }
    if (inspected.ok && inspected.detail) {
      const evaluated = evaluateRemoteZoomMeetingMatch(params.session, inspected.detail, tz);
      if (evaluated.matchConfidence === 'verified_strong') {
        if (otherBoundMeetingIds.has(evaluated.zoomMeetingId)) {
          return {
            outcome: 'ambiguous',
            ambiguousItem: {
              sessionId: params.session.id,
              sessionCode: params.session.sessionCode,
              standardizedTitle: params.session.standardizedTitle,
              reason: 'This Zoom meeting ID is already bound to another weekly session slot. Please select how to link it.',
              candidates: [evaluated]
            }
          };
        }
        return { outcome: 'verified_existing', candidate: evaluated };
      }
      if (evaluated.matchConfidence === 'topic_only_ambiguous') {
        return {
          outcome: 'ambiguous',
          ambiguousItem: {
            sessionId: params.session.id,
            sessionCode: params.session.sessionCode,
            standardizedTitle: params.session.standardizedTitle,
            reason: 'Zoom meeting topic matches, but recurring day/time/duration could not be confirmed automatically. Please choose.',
            candidates: [evaluated]
          }
        };
      }
      // If schedule_mismatch (e.g., old unstandardized legacy personal link with different topic),
      // fall through to Step 2 inventory check to see if a standardized meeting already exists on Zoom.
    }
  }

  // Step 2: Check host scheduled Zoom meetings inventory (read-only GET /api/zoom/meetings)
  let inventory: ZoomScheduledMeetingItem[] | null = params.cachedInventory ?? null;
  if (inventory === null) {
    if (params.inventoryLoader) {
      const loaded = await params.inventoryLoader();
      if (!loaded.ok) {
        if (loaded.unavailable) return { outcome: 'not_found' };
        return { outcome: 'error', rateLimited: loaded.rateLimited, error: loaded.error };
      }
      inventory = loaded.meetings;
    } else {
      const invRes = await listAllZoomScheduledMeetings({ includeLiveCheck: false, maxRetries: 1, retryDelayMs: 150 });
      if (!invRes.ok) {
        // 404 or 501 means list endpoint unavailable in minimal mock or older APK — treat as not_found cleanly
        if (invRes.status === 404 || invRes.status === 501) {
          return { outcome: 'not_found' };
        }
        return { outcome: 'error', rateLimited: invRes.rateLimited, error: invRes.error };
      }
      inventory = invRes.meetings;
    }
  }

  const targetTopicNorm = normalizeZoomTopicForComparison(params.session.standardizedTitle);
  const topicMatches = (inventory || []).filter(
    (m) => normalizeZoomTopicForComparison(m.topic) === targetTopicNorm
  );

  if (topicMatches.length === 0) {
    return { outcome: 'not_found' };
  }

  // Inspect up to 5 topic-matching meetings via read-only GET to obtain recurrence & exact schedule
  const inspectedCandidates: ZoomVerifiedMeetingCandidate[] = [];
  for (const m of topicMatches.slice(0, 5)) {
    let remoteDetail: RemoteInspectedZoomMeeting = {
      zoomMeetingId: m.id,
      topic: m.topic,
      joinUrl: m.joinUrl,
      type: m.type,
      startTime: m.startTime,
      duration: m.duration,
      timezone: m.timezone
    };
    const detailRes = await inspectZoomMeetingDetails(m.id);
    if (detailRes.rateLimited) {
      return { outcome: 'error', rateLimited: true, error: detailRes.error };
    }
    if (detailRes.ok && detailRes.detail) {
      remoteDetail = {
        ...remoteDetail,
        ...detailRes.detail,
        joinUrl: detailRes.detail.joinUrl || remoteDetail.joinUrl,
        topic: detailRes.detail.topic || remoteDetail.topic
      };
    }
    inspectedCandidates.push(evaluateRemoteZoomMeetingMatch(params.session, remoteDetail, tz));
  }

  const unsharedStrong = inspectedCandidates.filter(
    (c) => c.matchConfidence === 'verified_strong' && !otherBoundMeetingIds.has(c.zoomMeetingId)
  );

  // Auto-link ONLY when there is exactly 1 matching remote meeting AND it is verified_strong
  if (topicMatches.length === 1 && inspectedCandidates.length === 1 && unsharedStrong.length === 1) {
    return {
      outcome: 'verified_existing',
      candidate: unsharedStrong[0]
    };
  }

  return {
    outcome: 'ambiguous',
    ambiguousItem: {
      sessionId: params.session.id,
      sessionCode: params.session.sessionCode,
      standardizedTitle: params.session.standardizedTitle,
      reason:
        topicMatches.length > 1
          ? `Found ${topicMatches.length} Zoom meetings matching "${params.session.standardizedTitle}". Please choose which meeting to link.`
          : `Found an existing Zoom meeting named "${params.session.standardizedTitle}", but its recurring schedule could not be strictly confirmed. Please choose.`,
      candidates: inspectedCandidates
    }
  };
}

/**
 * Unified single-session sync/recovery operation:
 * - For `needs_update` API sessions with a meeting ID: updates via PATCH.
 * - For `pending` / `error` / `legacy_migrated` / missing sessions: FIRST verifies existing Zoom
 *   meetings non-destructively; links verified matches without duplication, surfaces ambiguous
 *   candidates for user selection without touching remote meetings, and creates only when absent.
 */
export async function syncOrRecoverZoomSession(params: {
  session: GroupWeeklySession;
  sessions: GroupWeeklySession[];
  records: ZoomMeetingRecord[];
  history: ZoomMeetingHistory[];
  timezone?: string;
  actionType?: ZoomHistoryAction;
  reason?: string;
  cachedInventory?: ZoomScheduledMeetingItem[] | null;
  inventoryLoader?: () => Promise<{ ok: boolean; meetings: ZoomScheduledMeetingItem[]; unavailable?: boolean; rateLimited?: boolean; error?: string }>;
}): Promise<{
  ok: boolean;
  outcome: 'linked_existing' | 'created' | 'updated' | 'ambiguous' | 'error';
  rateLimited?: boolean;
  error?: string;
  ambiguousItem?: ZoomAmbiguousMatchItem;
  updatedSession?: GroupWeeklySession;
  sessions: GroupWeeklySession[];
  records: ZoomMeetingRecord[];
  history: ZoomMeetingHistory[];
  archivedPrevious: boolean;
  planWarning40Min: boolean;
}> {
  const tz = params.timezone || params.session.timezone || loadZoomUiMeta().defaultTimezone || DEFAULT_ZOOM_TIMEZONE;

  // Genuine schedule/title change on an already API-managed session -> PATCH update
  if (
    normStatusTok(params.session.meetingSource) === 'zoom_api' &&
    params.session.zoomMeetingId &&
    normStatusTok(params.session.syncState) === 'needs_update'
  ) {
    const upd = await updateZoomMeetingForSession({
      session: params.session,
      sessions: params.sessions,
      records: params.records,
      history: params.history,
      timezone: tz
    });
    return {
      ok: upd.ok,
      outcome: upd.ok ? 'updated' : 'error',
      rateLimited: upd.rateLimited,
      error: upd.error,
      updatedSession: upd.updatedSession,
      sessions: upd.sessions,
      records: upd.records,
      history: upd.history,
      archivedPrevious: Boolean(upd.replacedDeletedRemote),
      planWarning40Min: Boolean(upd.updatedSession?.planWarning40Min)
    };
  }

  // Non-destructive verification against existing remote Zoom meetings BEFORE creating anything!
  const verification = await verifyAndRecoverZoomMeetingForSession({
    session: params.session,
    sessions: params.sessions,
    timezone: tz,
    cachedInventory: params.cachedInventory,
    inventoryLoader: params.inventoryLoader
  });

  if (verification.outcome === 'verified_existing' && verification.candidate) {
    const linked = linkVerifiedZoomMeetingToSession({
      session: params.session,
      meeting: {
        zoomMeetingId: verification.candidate.zoomMeetingId,
        joinUrl: verification.candidate.joinUrl,
        meetingPasscode: verification.candidate.meetingPasscode,
        topic: verification.candidate.topic,
        timezone: verification.candidate.timezone || tz
      },
      sessions: params.sessions,
      records: params.records,
      history: params.history,
      timezone: tz,
      reason: 'Verified existing recurring Zoom meeting and recovered binding without creating a duplicate'
    });
    if (!linked.ok) {
      return {
        ok: false,
        outcome: 'error',
        error: linked.error || 'Verified Zoom meeting could not be linked.',
        sessions: params.sessions,
        records: params.records,
        history: params.history,
        archivedPrevious: false,
        planWarning40Min: false
      };
    }
    return {
      ok: true,
      outcome: 'linked_existing',
      updatedSession: linked.updatedSession,
      sessions: linked.sessions,
      records: linked.records,
      history: linked.history,
      archivedPrevious: false,
      planWarning40Min: linked.planWarning40Min
    };
  }

  if (verification.outcome === 'ambiguous' && verification.ambiguousItem) {
    return {
      ok: false,
      outcome: 'ambiguous',
      error: verification.ambiguousItem.reason,
      ambiguousItem: verification.ambiguousItem,
      sessions: params.sessions,
      records: params.records,
      history: params.history,
      archivedPrevious: false,
      planWarning40Min: false
    };
  }

  if (verification.outcome === 'error') {
    return {
      ok: false,
      outcome: 'error',
      rateLimited: verification.rateLimited,
      error: verification.error || 'Failed to verify existing Zoom meetings.',
      sessions: params.sessions,
      records: params.records,
      history: params.history,
      archivedPrevious: false,
      planWarning40Min: false
    };
  }

  // Confirmed absent on Zoom -> create a fresh standardized recurring meeting
  const created = await createOrReplaceZoomMeetingForSession({
    session: params.session,
    sessions: params.sessions,
    records: params.records,
    history: params.history,
    timezone: tz,
    actionType:
      params.actionType ||
      (params.session.zoomMeetingId || params.session.zoomJoinUrl ? 'migrated_replace' : 'created'),
    reason: params.reason
  });

  return {
    ok: created.ok,
    outcome: created.ok ? 'created' : 'error',
    rateLimited: created.rateLimited,
    error: created.error,
    updatedSession: created.updatedSession,
    sessions: created.sessions,
    records: created.records,
    history: created.history,
    archivedPrevious: created.archivedPrevious,
    planWarning40Min: created.planWarning40Min
  };
}

/**
 * Updates an existing API-managed Zoom meeting via PATCH `/api/zoom/meetings/:meetingId`.
 * If the remote Zoom meeting was deleted (404), seamlessly falls back to creating a replacement recurring meeting.
 */
export async function updateZoomMeetingForSession(params: {
  session: GroupWeeklySession;
  sessions: GroupWeeklySession[];
  records: ZoomMeetingRecord[];
  history: ZoomMeetingHistory[];
  timezone?: string;
}): Promise<{
  ok: boolean;
  replacedDeletedRemote?: boolean;
  rateLimited?: boolean;
  error?: string;
  updatedSession?: GroupWeeklySession;
  sessions: GroupWeeklySession[];
  records: ZoomMeetingRecord[];
  history: ZoomMeetingHistory[];
}> {
  if (!params.session.zoomMeetingId || normStatusTok(params.session.meetingSource) !== 'zoom_api') {
    const created = await createOrReplaceZoomMeetingForSession({
      ...params,
      actionType: 'migrated_replace',
      reason: 'Converted session to standardized API-managed Zoom meeting'
    });
    return {
      ok: created.ok,
      rateLimited: created.rateLimited,
      error: created.error,
      updatedSession: created.updatedSession,
      sessions: created.sessions,
      records: created.records,
      history: created.history
    };
  }

  // Review20 #28: the session's own timezone wins — an update must
  // not silently move the meeting to the current default zone.
  const tz = params.session.timezone || params.timezone || loadZoomUiMeta().defaultTimezone || DEFAULT_ZOOM_TIMEZONE;
  const { startTimeIsoLocal } = computeNextSessionStartWallTime(
    params.session.weekday,
    params.session.startTime,
    tz,
    undefined,
    params.session.recurrence
  );
  const repeatInterval: 1 | 2 =
    normalizeScheduleRecurrence(params.session.recurrence).startsWith('biweekly') ? 2 : 1;

  const res = await callZoomProxyJson(`/api/zoom/meetings/${encodeURIComponent(params.session.zoomMeetingId)}`, {
    method: 'PATCH',
    body: JSON.stringify({
      topic: params.session.standardizedTitle,
      startTime: startTimeIsoLocal,
      duration: params.session.durationMinutes,
      timezone: tz,
      weeklyDay: toZoomWeeklyDayNumber(params.session.weekday),
      repeatInterval,
      waitingRoom: false,
      // OLD-ZOOM-REC: a pre-existing meeting updated via PATCH must get cloud
      // auto-recording like a newly created one, or its recording never
      // arrives via Grain. The meeting ID and join URL are untouched.
      autoRecording: 'cloud'
    })
  });

  if (res.status === 404) {
    // Meeting no longer exists on Zoom: archive old link cleanly & create a fresh standardized meeting
    const replacement = await createOrReplaceZoomMeetingForSession({
      ...params,
      timezone: tz,
      actionType: 'regenerated',
      reason: 'Original Zoom meeting missing (404) — created replacement standardized meeting'
    });
    return {
      ok: replacement.ok,
      replacedDeletedRemote: replacement.ok,
      rateLimited: replacement.rateLimited,
      error: replacement.error,
      updatedSession: replacement.updatedSession,
      sessions: replacement.sessions,
      records: replacement.records,
      history: replacement.history
    };
  }

  if (!res.ok) {
    return {
      ok: false,
      rateLimited: res.status === 429,
      error: res.error || 'Failed to update Zoom meeting.',
      sessions: params.sessions,
      records: params.records,
      history: params.history
    };
  }

  const nowMs = Date.now();
  // Team28: validate the join URL we are about to approve as synced
  // (returned or previously stored) and take the passcode from the
  // PATCH response when Zoom rotated it. An invalid final link is an
  // honest error with the session left needs_update for retry,
  // never a synced session pointing parents at a non-join URL.
  const rawPatchedJoinUrl =
    typeof res.data?.joinUrl === 'string' && res.data.joinUrl.trim()
      ? res.data.joinUrl
      : params.session.zoomJoinUrl;
  const parsedPatchedJoin = normalizeCanonicalZoomJoinUrl(rawPatchedJoinUrl || '');
  const boundMeetingId = extractNumericZoomMeetingId(params.session.zoomMeetingId);
  if (
    !parsedPatchedJoin.valid ||
    !parsedPatchedJoin.canonicalUrl ||
    (parsedPatchedJoin.meetingId && boundMeetingId && parsedPatchedJoin.meetingId !== boundMeetingId)
  ) {
    return {
      ok: false,
      error: 'Zoom returned an invalid meeting link after the update; the session was not marked synced.',
      sessions: params.sessions,
      records: params.records,
      history: params.history
    };
  }
  const patchedJoinUrl = parsedPatchedJoin.canonicalUrl;
  const patchedPasscode =
    typeof res.data?.meetingPasscode === 'string' && res.data.meetingPasscode
      ? res.data.meetingPasscode
      : parsedPatchedJoin.passcode || params.session.zoomPasscode;
  const timezoneChanged = tz !== params.session.timezone;
  const joinUrlChanged = patchedJoinUrl !== params.session.zoomJoinUrl;
  const updatedSession: GroupWeeklySession = {
    ...params.session,
    timezone: tz,
    zoomJoinUrl: patchedJoinUrl,
    zoomPasscode: patchedPasscode,
    meetingSource: 'zoom_api',
    syncState: 'synced',
    lastSyncedAt: new Date(nowMs).toISOString(),
    // PATCH re-sends recurrence end_times:50 from the new start, so
    // the horizon moves with it (renewal path for calendar #8).
    zoomSeriesExpiresAt: computeZoomSeriesExpiresAt(startTimeIsoLocal, repeatInterval, ZOOM_SERIES_MAX_OCCURRENCES, tz),
    ...((timezoneChanged || joinUrlChanged) &&
    (params.session.googleCalendarEventId || normStatusTok(params.session.calendarSyncStatus) === 'synced')
      ? { calendarSyncStatus: 'needs_update' as const }
      : {}),
    lastError: undefined,
    planWarning40Min: Boolean(
      res.data?.planWarning40Min || params.session.planWarning40Min ||
      (loadZoomUiMeta().isBasicPlan && params.session.durationMinutes >= 41)
    ),
    updatedAt: nowMs,
    version: (params.session.version || 1) + 1,
    originRevision: (params.session.originRevision || 1) + 1
  };

  const hasTargetSession = params.sessions.some((s) => s.id === updatedSession.id);
  const nextSessions = hasTargetSession
    ? params.sessions.map((s) => (s.id === updatedSession.id ? updatedSession : s))
    : [...params.sessions, updatedSession];
  const nextRecords = params.records.map((r) =>
    r.sessionId === updatedSession.id && normStatusTok(r.status) === 'active'
      ? {
          ...r,
          joinUrl: updatedSession.zoomJoinUrl || r.joinUrl,
          topic: updatedSession.standardizedTitle,
          startTime: updatedSession.startTime,
          durationMinutes: updatedSession.durationMinutes,
          timezone: tz,
          recurrenceWeeklyDay: toZoomWeeklyDayNumber(updatedSession.weekday),
          recurrenceRepeatInterval: repeatInterval,
          syncedAt: new Date(nowMs).toISOString(),
          updatedAt: nowMs
        }
      : r
  );

  return {
    ok: true,
    updatedSession,
    sessions: nextSessions,
    records: nextRecords,
    history: params.history
  };
}

/**
 * Review20 pass2 #1 — fail-closed occurrence selection for a one-lesson
 * Zoom reschedule. Pure. A recurring meeting (type 3/8, a recurrence
 * block, or occurrences) may ONLY be moved via the occurrence whose
 * zoned date+time exactly equal the lesson's ORIGINAL date+time.
 * "Nearest within 14 days" moved the wrong week when the lesson was
 * weeks away / in the past, and an inspect response with no
 * type/recurrence/occurrences (old Electron bridge) silently PATCHed
 * the whole series. Unknown shape = error, never a series PATCH.
 * A proven single meeting (type 2, no recurrence/occurrences) needs
 * no occurrenceId.
 */
export function selectZoomOccurrenceForReschedule(params: {
  detail?: RemoteInspectedZoomMeeting | null;
  sessionWeekday: number;
  sessionStartTime: string;
  originalDate?: string;
  originalTime?: string;
  timezone: string;
}): { ok: true; occurrenceId?: string } | { ok: false; error: string } {
  const detail = params.detail;
  const fail = (error: string) => ({ ok: false as const, error });
  if (!detail) return fail('Could not inspect the Zoom meeting; the series was NOT moved. Move this occurrence manually in Zoom.');
  const occurrences = Array.isArray(detail.occurrences) ? detail.occurrences : [];
  const isRecurring = detail.type === 3 || detail.type === 8 || !!detail.recurrence || occurrences.length > 0;
  if (!isRecurring) {
    if (detail.type === 2) return { ok: true };
    return fail('Could not tell whether this Zoom meeting is recurring; the series was NOT moved. Move this occurrence manually in Zoom.');
  }
  const originalDate = String(params.originalDate || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(originalDate)) {
    return fail('The original lesson date is unknown, so the exact Zoom occurrence cannot be identified; the series was NOT moved. Move this occurrence manually in Zoom.');
  }
  const originalTime = normalize24HourTime(params.originalTime || params.sessionStartTime, params.sessionStartTime);
  const matches = occurrences.filter((o) => {
    if (!o.occurrenceId || !o.startTime || o.status === 'deleted') return false;
    const zoned = extractZonedWeekdayAndTime(o.startTime, params.timezone);
    return !!zoned && zoned.dateYmd === originalDate && zoned.timeHm === originalTime;
  });
  if (matches.length !== 1) {
    return fail(`Could not identify exactly one Zoom occurrence for ${originalDate} ${originalTime} (found ${matches.length}); the series was NOT moved. Move this occurrence manually in Zoom.`);
  }
  return { ok: true, occurrenceId: matches[0].occurrenceId };
}

/**
 * X-P2-6 — Moves ONE rescheduled online lesson inside Zoom itself.
 * PATCHes the existing API-managed meeting with the lesson's new start time
 * and real duration, through the same `callZoomProxyJson` channel the create
 * path uses (web proxy server, or the native ZoomSecureBridge on Android /
 * Electron). The meeting ID and join URL NEVER change: this function never
 * deletes the meeting and never creates a replacement — on a 404 (remote
 * meeting deleted) or any other failure it reports the error and leaves the
 * stored link untouched, so the caller can warn the teacher instead of
 * silently pointing parents at a stale time.
 * Returns `skipped: 'not_api_managed'` when the lesson's session has no
 * API-managed Zoom meeting (manual link / Meet group / offline lesson):
 * no PATCH is attempted and nothing is faked.
 *
 * Pass4 learning #1 — intent is explicit via `scope`:
 * - 'occurrence' (default): ONE lesson moves. The exact occurrence is
 *   identified by originalDate/originalTime and selection fails
 *   closed (pass2 #1) — omitting originalDate never moves the series.
 * - 'series': the caller deliberately moves the WHOLE weekly series
 *   (MCP change_group_time permanent slot change). No occurrence is
 *   selected; the PATCH carries the session's weeklyDay/repeatInterval
 *   recurrence (like updateZoomMeetingForSession) and no occurrenceId.
 *   Carrying an originalDate with scope 'series' is contradictory
 *   intent and is refused without any PATCH.
 */
export async function patchZoomMeetingForLessonReschedule(params: {
  session: GroupWeeklySession;
  newDate: string; // YYYY-MM-DD
  newTime: string; // HH:mm
  durationMinutes: number;
  timezone?: string;
  scope?: 'occurrence' | 'series';
  /** Lesson's ORIGINAL date/time — identifies the exact occurrence. */
  originalDate?: string;
  originalTime?: string;
}): Promise<{
  ok: boolean;
  zoomMeetingId: string;
  joinUrl: string;
  skipped?: 'not_api_managed';
  rateLimited?: boolean;
  error?: string;
}> {
  const meetingId = extractNumericZoomMeetingId(params.session.zoomMeetingId);
  const joinUrl = (params.session.zoomJoinUrl || '').trim();
  if (!meetingId || normStatusTok(params.session.meetingSource) !== 'zoom_api') {
    return {
      ok: false,
      zoomMeetingId: meetingId || '',
      joinUrl,
      skipped: 'not_api_managed',
      error: 'No API-managed Zoom meeting is linked to this lesson.'
    };
  }

  // Team7 2026-12-21: fail closed on an invalid new date/time BEFORE
  // any inspect/PATCH — an impossible date (2026-02-30) or time
  // (25:99) used to reach Zoom while the program kept the old slot,
  // splitting program/Zoom/Calendar apart.
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(params.newDate || '').trim());
  const timeMatch = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM|ص|م)?$/i.exec(String(params.newTime || '').trim());
  const realDate = dateMatch
    ? (() => { const d = new Date(Date.UTC(+dateMatch[1], +dateMatch[2] - 1, +dateMatch[3]));
        return d.getUTCFullYear() === +dateMatch[1] && d.getUTCMonth() === +dateMatch[2] - 1 && d.getUTCDate() === +dateMatch[3]; })()
    : false;
  // Review23 round2: match normalize24HourTime semantics (Team E) —
  // a redundant meridiem beside a 24h hour ("13:00 PM") and "0:30 PM"
  // (noon) are accepted everywhere else; rejecting them here split
  // Zoom from program/Calendar. Seconds must be real too: "10:00:99"
  // used to pass and silently move to 10:00.
  const realTime = timeMatch
    ? +timeMatch[1] <= 23 && +timeMatch[2] <= 59 && (timeMatch[3] === undefined || +timeMatch[3] <= 59)
    : false;
  if (!realDate || !realTime) {
    return {
      ok: false,
      zoomMeetingId: meetingId,
      joinUrl,
      error: 'Invalid lesson date/time for the Zoom move; nothing was moved.'
    };
  }

  const tz = params.session.timezone || params.timezone || loadZoomUiMeta().defaultTimezone || DEFAULT_ZOOM_TIMEZONE;
  const cleanTime = normalize24HourTime(params.newTime, params.session.startTime);
  // Team28: reject fractional/unbounded durations and non-zero
  // seconds instead of silently sending/dropping them.
  if (
    !Number.isInteger(params.durationMinutes) ||
    params.durationMinutes < 1 ||
    params.durationMinutes > 1440 ||
    (timeMatch?.[3] !== undefined && Number(timeMatch[3]) !== 0)
  ) {
    return {
      ok: false,
      zoomMeetingId: meetingId,
      joinUrl,
      error: 'Invalid lesson duration/time for the Zoom move; nothing was moved.'
    };
  }
  const duration = params.durationMinutes;
  const moveSeries = params.scope === 'series';
  if (moveSeries && (params.originalDate || params.originalTime)) {
    return {
      ok: false,
      zoomMeetingId: meetingId,
      joinUrl,
      error: 'Contradictory Zoom move intent (series scope with an original lesson date); nothing was moved.'
    };
  }

  // Review20 pass2 #1: an occurrence move touches ONE occurrence,
  // never the series, and never a guessed occurrence. Fail closed on
  // any uncertainty. A deliberate series move skips occurrence
  // selection entirely — that is its stated intent, not an omission.
  let occurrenceId: string | undefined;
  const inspected = moveSeries ? null : await inspectZoomMeetingDetails(meetingId);
  if (inspected?.ok) {
    const selected = selectZoomOccurrenceForReschedule({
      detail: inspected.detail,
      sessionWeekday: params.session.weekday,
      sessionStartTime: params.session.startTime,
      originalDate: params.originalDate,
      originalTime: params.originalTime,
      timezone: tz
    });
    if (!selected.ok) {
      return { ok: false, zoomMeetingId: meetingId, joinUrl, error: 'error' in selected ? selected.error : 'Could not identify the Zoom occurrence; the series was NOT moved.' };
    }
    occurrenceId = selected.occurrenceId;
  } else if (inspected && inspected.status !== 404) {
    return {
      ok: false,
      zoomMeetingId: meetingId,
      joinUrl,
      rateLimited: inspected.rateLimited,
      error: inspected.error || 'Could not inspect the Zoom meeting; the series was NOT moved.'
    };
  }
  // 404 on inspect: fall through to PATCH, which reports the same
  // 404 — a deleted meeting cannot have its series moved either.

  // Team28: series weekday derives from newDate, not the (possibly
  // stale) session weekday — a different-weekday date with the old
  // weeklyDay sent a mismatched recurrence to Zoom.
  const newDateWeekday = new Date(Date.UTC(
    Number(dateMatch![1]), Number(dateMatch![2]) - 1, Number(dateMatch![3])
  )).getUTCDay();
  const res = await callZoomProxyJson(`/api/zoom/meetings/${encodeURIComponent(meetingId)}`, {
    method: 'PATCH',
    body: JSON.stringify({
      topic: params.session.standardizedTitle,
      startTime: `${params.newDate}T${cleanTime}:00`,
      duration,
      timezone: tz,
      ...(occurrenceId ? { occurrenceId } : {}),
      // Series move only: restate the weekly recurrence at the new
      // time (same fields updateZoomMeetingForSession sends), keeping
      // a biweekly phase. An occurrence move must NEVER carry these —
      // they rewrite the whole series.
      ...(moveSeries
        ? {
            weeklyDay: toZoomWeeklyDayNumber(newDateWeekday),
            repeatInterval:
              normalizeScheduleRecurrence(params.session.recurrence).startsWith('biweekly') ? 2 : 1
          }
        : {}),
      // Deliberate app policy (OLD-ZOOM-REC): every app-managed
      // meeting keeps waiting room off + cloud auto-recording, also
      // on an occurrence move.
      waitingRoom: false,
      autoRecording: 'cloud'
    })
  });

  if (!res.ok) {
    return {
      ok: false,
      zoomMeetingId: meetingId,
      joinUrl,
      rateLimited: res.status === 429,
      error: res.error || 'Failed to move the Zoom meeting.'
    };
  }

  return { ok: true, zoomMeetingId: meetingId, joinUrl };
}

/**
 * Computes a deterministic Dry-Run Migration Preview for all active online groups and their weekly sessions.
 * Does NOT call Zoom API or mutate any stored groups, lessons, attendance, grades, or payments.
 */
export function buildZoomMigrationPreview(params: {
  groups: Group[];
  existingSessions: GroupWeeklySession[];
  targetTimezone?: string;
  includePausedOrArchived?: boolean;
  /**
   * Review20 pass9 core #6 (automatic paths only): when provided,
   * a slot standing-conflicted against any of these groups is
   * deferred per-slot in the reconcile below, so background
   * auto-sync never creates/moves the conflicted series the
   * create/edit paths deferred. The manual sessions-panel preview
   * omits it — an explicit teacher sync stays possible.
   */
  conflictCheckGroups?: Group[];
  /** Extra per-group deferred slots (materialized-lesson collisions
   * the slot-vs-slot check cannot see), keyed by group id. */
  deferredSlotsByGroupId?: Record<string, Array<{ weekday: number; startTime: string }>>;
}): ZoomMigrationPreviewSummary {
  const tz = params.targetTimezone || loadZoomUiMeta().defaultTimezone || DEFAULT_ZOOM_TIMEZONE;
  const uiMeta = loadZoomUiMeta();

  let workingSessions = [...(params.existingSessions || [])];
  const collectedHistory: ZoomMeetingHistory[] = [];
  const groupsMissingSchedule: Array<{ groupId: string; groupName: string }> = [];

  const candidateGroups = (params.groups || []).filter((g) => {
    if (!g || isDeletedRecord(g) || g.type !== 'online') return false;
    if (!params.includePausedOrArchived && !isLiveActiveRecord(g)) return false; // Round33 variant archived/deleted
    // BUG-13: Meet groups run on Google Meet — never create Zoom meetings for them.
    // (Same exclusion the automatic sync path applies; see autoSyncPendingZoomSessions.)
    if (isMeetGroup(g)) return false;
    return true;
  });

  // Pass9 #6: sessions sitting exactly on a deferred slot are also
  // excluded from the actionable items below — a pending session at
  // the conflicted time must not be created by auto-sync either.
  const deferredExactSessionKeys = new Set<string>();
  for (const grp of candidateGroups) {
    const deferredSlots = params.conflictCheckGroups
      ? [
          ...findStandingConflictedSlots(grp, params.conflictCheckGroups).map((s) => ({
            weekday: s.weekday,
            startTime: s.time,
          })),
          ...(params.deferredSlotsByGroupId?.[grp.id] || []),
        ]
      : undefined;
    for (const s of deferredSlots || []) {
      deferredExactSessionKeys.add(`${grp.id}_${s.weekday}_${normalize24HourTime(s.startTime, '')}`);
    }
    const rec = reconcileGroupWeeklySessions({
      group: grp,
      existingSessions: workingSessions,
      timezone: tz,
      deferredSlots
    });
    workingSessions = rec.sessions;
    if (rec.historyEntries.length > 0) {
      collectedHistory.push(...rec.historyEntries);
    }
    if (rec.slotsMissingSchedule) {
      groupsMissingSchedule.push({ groupId: grp.id, groupName: grp.name });
    }
  }

  const candidateGroupIds = new Set(candidateGroups.map((g) => g.id));
  const groupById = new Map((params.groups || []).filter(Boolean).map((g) => [g.id, g]));
  const activeSessionsForOnline = workingSessions.filter(
    (s) => s && !isDeletedRecord(s) && candidateGroupIds.has(s.groupId)
      && !deferredExactSessionKeys.has(`${s.groupId}_${s.weekday}_${normalize24HourTime(s.startTime, '')}`)
  );

  const items: ZoomMigrationPreviewItem[] = activeSessionsForOnline.map((s) => {
    const hasExistingUrlOrId = Boolean(s.zoomJoinUrl || s.zoomMeetingId);
    let action: ZoomMigrationPreviewItem['action'] = 'create_new';

    if (normStatusTok(s.meetingSource) === 'zoom_api' && s.zoomMeetingId && s.zoomJoinUrl) {
      if (normStatusTok(s.syncState) === 'synced') {
        action = 'already_standardized';
      } else if (normStatusTok(s.syncState) === 'pending') {
        action = 'verify_existing_pending';
      } else {
        action = 'update_standardized';
      }
    } else if (hasExistingUrlOrId) {
      action = 'replace_manual_with_standardized';
    } else {
      action = 'create_new';
    }

    return {
      sessionId: s.id,
      sessionCode: s.sessionCode,
      groupId: s.groupId,
      groupName: s.groupNameSnapshot,
      weekdayName: s.weekdayName,
      startTime: s.startTime,
      durationMinutes: s.durationMinutes,
      standardizedTitle: s.standardizedTitle,
      action,
      syncState: s.syncState,
      meetingSource: s.meetingSource,
      previousZoomUrl: s.zoomJoinUrl,
      previousZoomMeetingId: s.zoomMeetingId,
      willArchivePrevious:
        hasExistingUrlOrId &&
        action !== 'already_standardized' &&
        action !== 'update_standardized' &&
        action !== 'verify_existing_pending',
      planWarning40Min: Boolean(uiMeta.isBasicPlan && s.durationMinutes >= 41),
      isMeetGroup: isMeetGroup(groupById.get(s.groupId))
    };
  });

  return {
    totalOnlineGroups: candidateGroups.length,
    groupsMissingSchedule,
    items,
    counts: {
      createNew: items.filter((i) => i.action === 'create_new').length,
      verifyExistingPending: items.filter((i) => i.action === 'verify_existing_pending').length,
      replaceManual: items.filter((i) => i.action === 'replace_manual_with_standardized').length,
      updateStandardized: items.filter((i) => i.action === 'update_standardized').length,
      alreadyStandardized: items.filter((i) => i.action === 'already_standardized').length,
      willArchivePrevious: items.filter((i) => i.willArchivePrevious).length,
      planWarningCount: items.filter((i) => i.planWarning40Min).length
    },
    reconciledSessions: workingSessions,
    reconciledHistory: collectedHistory
  };
}

/**
 * Executes idempotent, checkpointed bulk Zoom meeting standardization / recovery / creation across sessions.
 * - `mode: 'standardize_all'` verifies/updates/replaces every non-synced weekly session so all online groups have standardized API-managed Zoom meetings (archiving old links in history).
 * - `mode: 'create_missing_only'` processes missing sessions AND any `pending`/`error`/`needs_update` sessions (even if they already carry a Zoom meeting ID & URL), verifying existing Zoom meetings before creating. Only skips explicitly saved `manual` overrides (`syncState === 'manual'`) and already `synced` sessions.
 * - Never returns `completed: true` when 0 sessions were actually processed (`noOp: true`).
 * - Optionally verifies durable persistence before completing.
 */
export async function executeBulkZoomMigration(params: {
  mode: 'standardize_all' | 'create_missing_only';
  preview: ZoomMigrationPreviewSummary;
  existingRecords: ZoomMeetingRecord[];
  existingHistory: ZoomMeetingHistory[];
  timezone?: string;
  skipSessionIds?: Set<string>;
  shouldAbort?: () => boolean;
  persistDurably?: boolean;
  onProgress?: (progress: ZoomBulkMigrationProgress) => void;
  onCheckpoint?: (state: {
    sessions: GroupWeeklySession[];
    records: ZoomMeetingRecord[];
    history: ZoomMeetingHistory[];
    processedSessionIds: string[];
  }) => void | Promise<void | { ok: boolean; error?: string }>;
}): Promise<ZoomBulkMigrationResult> {
  const tz = params.timezone || loadZoomUiMeta().defaultTimezone || DEFAULT_ZOOM_TIMEZONE;
  let workingSessions = [...params.preview.reconciledSessions];
  let workingRecords = [...(params.existingRecords || [])];
  let workingHistory = [...params.preview.reconciledHistory, ...(params.existingHistory || [])];

  const targetItems = params.preview.items.filter((item) => {
    // BUG-13 defense-in-depth: a preview built before the Meet filter (or a
    // stale/cached one) must never create Zoom meetings for Meet groups.
    if (item.isMeetGroup) return false;
    if (params.skipSessionIds?.has(item.sessionId)) return false;
    if (item.action === 'already_standardized') return false;
    if (params.mode === 'create_missing_only' && item.action === 'replace_manual_with_standardized') {
      // Do NOT skip sessions that are still pending/error/needs_update even when they have ID & URL.
      // Only skip intentional manual overrides (meetingSource === 'manual' && syncState === 'manual').
      const sessionState =
        item.syncState ||
        workingSessions.find((s) => s.id === item.sessionId)?.syncState;
      if (sessionState === 'pending' || sessionState === 'error' || sessionState === 'needs_update') {
        return true;
      }
      return false;
    }
    return true;
  });

  const total = targetItems.length;
  let completed = 0;
  let succeededCount = 0;
  let linkedExistingCount = 0;
  let createdCount = 0;
  let updatedCount = 0;
  let ambiguousCount = 0;
  let skippedCount = params.preview.items.length - total;
  let failedCount = 0;
  let archivedPreviousCount = 0;
  let rateLimited = false;
  let aborted = false;
  let checkpointError: string | undefined;
  const errors: Array<{ sessionId: string; title: string; error: string }> = [];
  const ambiguousItems: ZoomAmbiguousMatchItem[] = [];
  const processedSessionIds: string[] = [];

  // Lazy cached remote inventory loader so bulk verification fetches GET /api/zoom/meetings at most once
  let inventoryCache: {
    loaded: boolean;
    ok: boolean;
    unavailable?: boolean;
    rateLimited?: boolean;
    error?: string;
    meetings: ZoomScheduledMeetingItem[];
  } | null = null;

  const loadInventoryOnce = async () => {
    if (inventoryCache?.loaded) {
      return inventoryCache;
    }
    const invRes = await listAllZoomScheduledMeetings({ includeLiveCheck: false, maxRetries: 1, retryDelayMs: 150 });
    if (!invRes.ok) {
      inventoryCache = {
        loaded: true,
        ok: false,
        unavailable: invRes.status === 404 || invRes.status === 501,
        rateLimited: invRes.rateLimited,
        error: invRes.error,
        meetings: []
      };
      return inventoryCache;
    }
    inventoryCache = {
      loaded: true,
      ok: true,
      meetings: invRes.meetings
    };
    return inventoryCache;
  };

  for (const item of targetItems) {
    if (params.shouldAbort?.()) {
      aborted = true;
      break;
    }

    const currentSession = workingSessions.find((s) => s.id === item.sessionId);
    if (!currentSession) {
      // Team28: this item was in `total`, so counting it skipped too
      // double-counted (skipped already = items - total). It is a
      // failure with a named error.
      completed++;
      failedCount++;
      errors.push({
        sessionId: item.sessionId,
        title: item.standardizedTitle,
        error: 'Session not found in the reconciled workspace; nothing was synced for it.'
      });
      continue;
    }

    params.onProgress?.({
      completed,
      total,
      currentSessionId: item.sessionId,
      currentTitle: item.standardizedTitle,
      succeeded: succeededCount,
      linkedExisting: linkedExistingCount,
      ambiguous: ambiguousCount,
      skipped: skippedCount,
      failed: failedCount,
      rateLimited
    });

    const stepRes = await syncOrRecoverZoomSession({
      session: currentSession,
      sessions: workingSessions,
      records: workingRecords,
      history: workingHistory,
      timezone: tz,
      actionType: item.willArchivePrevious ? 'migrated_replace' : 'created',
      reason:
        item.action === 'replace_manual_with_standardized'
          ? 'Bulk migration archived manual Zoom link and created standardized recurring meeting'
          : 'Bulk setup created standardized recurring Zoom meeting',
      inventoryLoader: loadInventoryOnce
    });

    workingSessions = stepRes.sessions;
    workingRecords = stepRes.records;
    workingHistory = stepRes.history;

    if (stepRes.ok) {
      succeededCount++;
      if (stepRes.outcome === 'linked_existing') linkedExistingCount++;
      else if (stepRes.outcome === 'created') createdCount++;
      else if (stepRes.outcome === 'updated') updatedCount++;
      if (stepRes.archivedPrevious) archivedPreviousCount++;
      processedSessionIds.push(item.sessionId);
    } else if (stepRes.outcome === 'ambiguous' && stepRes.ambiguousItem) {
      ambiguousCount++;
      ambiguousItems.push(stepRes.ambiguousItem);
    } else {
      failedCount++;
      errors.push({
        sessionId: item.sessionId,
        title: item.standardizedTitle,
        error: stepRes.error || 'Sync failed'
      });
      if (stepRes.rateLimited) {
        rateLimited = true;
      }
    }

    // Team28: the rate-limited item is completed + checkpointed too
    // (it used to break before both), and a checkpoint that reports
    // {ok:false} — or throws — aborts the run and marks it
    // not-completed instead of being silently ignored while later
    // meetings are created on an unpersisted base.
    completed++;
    try {
      const ckptRes = await params.onCheckpoint?.({
        sessions: workingSessions,
        records: workingRecords,
        history: workingHistory,
        processedSessionIds: [...processedSessionIds]
      });
      if (ckptRes && ckptRes.ok === false) {
        checkpointError = ckptRes.error || 'Checkpoint persistence failed.';
      }
    } catch (err: any) {
      checkpointError = redactZoomSecrets(err?.message || 'Checkpoint persistence failed.');
    }
    if (checkpointError) {
      errors.push({ sessionId: item.sessionId, title: item.standardizedTitle, error: checkpointError });
      break;
    }
    if (rateLimited) break;
  }

  let persistenceVerified: boolean | undefined;
  let persistenceError: string | undefined;

  // Team28: persist the reconciled workspace even when nothing
  // succeeded (all ambiguous/failed) — preview time changes must not
  // vanish while the run reports its counts. Caller opted in.
  if (params.persistDurably) {
    const persistRes = await persistZoomWorkspaceDurably({
      sessions: workingSessions,
      records: workingRecords,
      history: workingHistory
    });
    persistenceVerified = persistRes.ok && persistRes.verified;
    if (!persistenceVerified) {
      persistenceError = persistRes.error || 'Failed to verify durable Zoom sync persistence.';
    }
  }

  if (succeededCount > 0 && persistenceVerified !== false) {
    saveZoomUiMeta({ lastMigrationAt: new Date().toISOString(), lastError: null });
  }

  const noOp = total === 0 || (succeededCount === 0 && failedCount === 0 && ambiguousCount === 0);
  const isCompleted =
    !noOp &&
    !aborted &&
    !rateLimited &&
    !checkpointError &&
    failedCount === 0 &&
    ambiguousCount === 0 &&
    succeededCount > 0 &&
    persistenceVerified !== false;

  return {
    completed: isCompleted,
    noOp,
    aborted,
    rateLimited,
    succeededCount,
    linkedExistingCount,
    createdCount,
    updatedCount,
    ambiguousCount,
    ambiguousItems,
    skippedCount,
    failedCount,
    archivedPreviousCount,
    sessions: workingSessions,
    records: workingRecords,
    history: workingHistory,
    errors,
    processedSessionIds,
    persistenceVerified,
    persistenceError,
    checkpointError
  };
}

/**
 * Fully automatic Zoom session sync (no teacher tap needed).
 *
 * New online Zoom groups only get a locally computed standardized title at
 * creation time — zoomMeetingId / zoomJoinUrl stay empty until a session is
 * synced (see reconcileGroupWeeklySessions). Before this helper the only
 * creation path was a manual button tap (syncOrRecoverZoomSession from the
 * sessions panel). This runs the same verified flow in the background:
 * verify against Zoom's real meeting list first (auto-link only on
 * verified_strong), create only when absent, never touch explicitly saved
 * manual overrides, and leave ambiguous matches pending for the teacher.
 *
 * - Only when Zoom is connected (loadZoomUiMeta().connected); otherwise a
 *   no-op with attempted: false and no network calls.
 * - Only online Zoom groups — Google Meet groups and offline groups are
 *   never touched (a Meet group must never get a Zoom meeting).
 * - Processes pending / error / needs_update sessions via
 *   executeBulkZoomMigration mode 'create_missing_only', which shares one
 *   remote inventory call and processes sequentially with the existing
 *   429 handling. Already synced sessions and manual overrides are skipped.
 * - Does NOT persist: the caller must save the returned sessions / records /
 *   history (e.g. via applyZoomWorkspaceSnapshot) — the helper only returns
 *   the new workspace state.
 */
export async function autoSyncPendingZoomSessions(params: {
  groups: Group[];
  sessions: GroupWeeklySession[];
  records: ZoomMeetingRecord[];
  history: ZoomMeetingHistory[];
  timezone?: string;
  shouldAbort?: () => boolean;
  /** Pass9 #6: all groups for standing-conflict deferral (defaults
   * to params.groups when the caller syncs everything anyway). */
  conflictCheckGroups?: Group[];
  deferredSlotsByGroupId?: Record<string, Array<{ weekday: number; startTime: string }>>;
}): Promise<{
  attempted: boolean;
  rateLimited: boolean;
  succeededCount: number;
  linkedExistingCount: number;
  createdCount: number;
  ambiguousCount: number;
  failedCount: number;
  skippedCount: number;
  sessions: GroupWeeklySession[];
  records: ZoomMeetingRecord[];
  history: ZoomMeetingHistory[];
  errors: Array<{ sessionId: string; title: string; error: string }>;
  ambiguousItems: ZoomAmbiguousMatchItem[];
  processedSessionIds: string[];
}> {
  const unchanged = {
    attempted: false,
    rateLimited: false,
    succeededCount: 0,
    linkedExistingCount: 0,
    createdCount: 0,
    ambiguousCount: 0,
    failedCount: 0,
    skippedCount: 0,
    sessions: params.sessions,
    records: params.records,
    history: params.history,
    errors: [] as Array<{ sessionId: string; title: string; error: string }>,
    ambiguousItems: [] as ZoomAmbiguousMatchItem[],
    processedSessionIds: [] as string[]
  };
  if (!loadZoomUiMeta().connected) return unchanged;

  const zoomGroups = (params.groups || []).filter(
    (g) => g && isLiveActiveRecord(g) && normalizeModeToken(g.type) === 'online' && !isMeetGroup(g) // Round33
  );
  if (zoomGroups.length === 0) return unchanged;

  const preview = buildZoomMigrationPreview({
    groups: zoomGroups,
    existingSessions: params.sessions,
    targetTimezone: params.timezone,
    // Pass9 #6: automatic sync defers standing-conflicted slots
    // per-slot instead of recreating the series create/edit deferred.
    conflictCheckGroups: params.conflictCheckGroups || params.groups,
    deferredSlotsByGroupId: params.deferredSlotsByGroupId
  });
  const actionable = preview.items.filter((i) => i.action !== 'already_standardized');
  if (actionable.length === 0) return unchanged;

  const result = await executeBulkZoomMigration({
    mode: 'create_missing_only',
    preview,
    existingRecords: params.records,
    existingHistory: params.history,
    timezone: params.timezone,
    shouldAbort: params.shouldAbort
  });
  return {
    attempted: !result.noOp,
    rateLimited: result.rateLimited,
    succeededCount: result.succeededCount,
    linkedExistingCount: result.linkedExistingCount,
    createdCount: result.createdCount,
    ambiguousCount: result.ambiguousCount,
    failedCount: result.failedCount,
    skippedCount: result.skippedCount,
    sessions: result.sessions,
    records: result.records,
    history: result.history,
    errors: result.errors,
    ambiguousItems: result.ambiguousItems,
    processedSessionIds: result.processedSessionIds
  };
}

export interface DisableWaitingRoomBulkResult {
  totalTargeted: number;
  updatedCount: number;
  failedCount: number;
  rateLimited: boolean;
  sessions: GroupWeeklySession[];
  records: ZoomMeetingRecord[];
  history: ZoomMeetingHistory[];
  errors: Array<{ sessionId: string; title: string; error: string }>;
}

/**
 * Explicitly disables Zoom Waiting Room (`waiting_room: false`) across all existing
 * active API-managed Zoom meetings via PATCH without changing meeting IDs or join URLs.
 */
export async function disableWaitingRoomForExistingZoomMeetings(params: {
  sessions: GroupWeeklySession[];
  records: ZoomMeetingRecord[];
  history: ZoomMeetingHistory[];
  timezone?: string;
  onProgress?: (progress: { completed: number; total: number; currentTitle?: string }) => void;
}): Promise<DisableWaitingRoomBulkResult> {
  const tz = params.timezone || loadZoomUiMeta().defaultTimezone || DEFAULT_ZOOM_TIMEZONE;
  let workingSessions = [...(params.sessions || [])];
  let workingRecords = [...(params.records || [])];
  let workingHistory = [...(params.history || [])];

  const targets = workingSessions.filter(
    (s) => s && !isDeletedRecord(s) && normStatusTok(s.meetingSource) === 'zoom_api' && Boolean(s.zoomMeetingId)
  );

  let completed = 0;
  let updatedCount = 0;
  let failedCount = 0;
  let rateLimited = false;
  const errors: Array<{ sessionId: string; title: string; error: string }> = [];

  for (const session of targets) {
    params.onProgress?.({
      completed,
      total: targets.length,
      currentTitle: session.standardizedTitle
    });

    // Team28: PATCH ONLY waiting_room. Routing through
    // updateZoomMeetingForSession resent topic/start/duration/
    // recurrence and marked needs_update/error sessions synced —
    // applying a pending schedule change and resetting the series
    // anchor as a side effect of a settings toggle. Sessions and
    // their syncState are deliberately untouched here.
    const meetingId = extractNumericZoomMeetingId(session.zoomMeetingId);
    const res = meetingId
      ? await callZoomProxyJson(`/api/zoom/meetings/${encodeURIComponent(meetingId)}`, {
          method: 'PATCH',
          body: JSON.stringify({ waitingRoom: false })
        })
      : { ok: false, status: 400, error: 'Invalid numeric Zoom meeting ID.' };

    if (res.ok) {
      updatedCount++;
    } else {
      failedCount++;
      errors.push({
        sessionId: session.id,
        title: session.standardizedTitle,
        error: res.error || 'Failed to disable Waiting Room'
      });
      if (res.status === 429) {
        rateLimited = true;
        completed++;
        break;
      }
    }
    completed++;
  }

  params.onProgress?.({
    completed,
    total: targets.length
  });

  return {
    totalTargeted: targets.length,
    updatedCount,
    failedCount,
    rateLimited,
    sessions: workingSessions,
    records: workingRecords,
    history: workingHistory,
    errors
  };
}

export interface ZoomScheduledMeetingItem {
  id: string;
  uuid?: string;
  hostId?: string;
  topic: string;
  type: number;
  isRecurring: boolean;
  startTime?: string;
  duration?: number;
  timezone?: string;
  createdAt?: string;
  joinUrl: string;
  status?: string;
  isLive?: boolean;
}

export interface ZoomListMeetingsPageResult {
  ok: boolean;
  status: number;
  meetings: ZoomScheduledMeetingItem[];
  nextPageToken: string;
  pageCount: number;
  pageSize: number;
  totalRecords: number;
  hostEmail?: string | null;
  hostScope: 'single_connected_host';
  rateLimited?: boolean;
  authError?: boolean;
  permissionError?: boolean;
  error?: string;
}

export interface ZoomInventoryFetchResult {
  ok: boolean;
  /** Review20 #19: page cap hit with more pages remaining. */
  truncated?: boolean;
  status: number;
  meetings: ZoomScheduledMeetingItem[];
  liveMeetingIds: string[];
  pagesFetched: number;
  hostEmail?: string | null;
  hostScope: 'single_connected_host';
  rateLimited?: boolean;
  authError?: boolean;
  permissionError?: boolean;
  error?: string;
}

export interface ZoomDeleteMeetingResult {
  ok: boolean;
  status: number;
  meetingId: string;
  deleted: boolean;
  alreadyDeleted?: boolean;
  rateLimited?: boolean;
  authError?: boolean;
  permissionError?: boolean;
  error?: string;
}

function sleepMs(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeListedZoomMeeting(raw: any, forceLive = false): ZoomScheduledMeetingItem | null {
  if (!raw || typeof raw !== 'object') return null;
  // Team28: exact numeric ID only — never concatenate digits out of
  // a malformed inventory id into a different meeting's ID. The ID
  // comes from Zoom's own inventory, so an exact digit string of any
  // length >= 8 is preserved verbatim (64-bit IDs included); the
  // stricter 8-13 extraction still governs user-supplied text/links.
  const rawId = String(raw.id ?? raw.zoomMeetingId ?? '').trim();
  const id = /^[\d\s]+$/.test(rawId) && rawId.replace(/\s+/g, '').length >= 8
    ? rawId.replace(/\s+/g, '')
    : extractNumericZoomMeetingId(rawId);
  if (!id) return null;
  const typeNum = Number(raw.type) || 0;
  const statusStr = typeof raw.status === 'string' ? raw.status.trim() : undefined;
  const isLive = forceLive || statusStr === 'started';
  return {
    id,
    uuid: typeof raw.uuid === 'string' && raw.uuid.trim() ? raw.uuid.trim() : undefined,
    hostId: typeof raw.hostId === 'string' ? raw.hostId : typeof raw.host_id === 'string' ? raw.host_id : undefined,
    topic: typeof raw.topic === 'string' ? redactZoomSecrets(raw.topic) : '',
    type: typeNum,
    isRecurring: typeNum === 3 || typeNum === 8,
    startTime: typeof raw.startTime === 'string' ? raw.startTime : typeof raw.start_time === 'string' ? raw.start_time : undefined,
    duration: typeof raw.duration === 'number' ? raw.duration : undefined,
    timezone: typeof raw.timezone === 'string' ? raw.timezone : undefined,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : typeof raw.created_at === 'string' ? raw.created_at : undefined,
    // Team28: canonical join URL only; a host-start/recording/
    // foreign URL in inventory becomes '' rather than a link that
    // could be adopted and sent to parents.
    joinUrl:
      normalizeCanonicalZoomJoinUrl(
        typeof raw.joinUrl === 'string' ? raw.joinUrl
        : typeof raw.join_url === 'string' ? raw.join_url : ''
      ).canonicalUrl || '',
    status: statusStr,
    isLive
  };
}

/**
 * Fetches one page of Zoom meetings for the single connected host (`/v2/users/me/meetings`).
 * Uses bounded retries with backoff for HTTP 429 and transient 5xx/network failures.
 * Never masks 401/403 as empty lists.
 */
export async function listZoomScheduledMeetingsPage(params: {
  type?: 'scheduled' | 'live' | 'upcoming';
  pageSize?: number;
  nextPageToken?: string;
  maxRetries?: number;
  retryDelayMs?: number;
} = {}): Promise<ZoomListMeetingsPageResult> {
  const listType = params.type || 'scheduled';
  const pageSize = Math.max(1, Math.min(300, Number(params.pageSize) || 300));
  const maxRetries = Math.max(0, Math.min(4, params.maxRetries ?? 3));
  const baseDelayMs = Math.max(0, params.retryDelayMs ?? 450);

  const qs = new URLSearchParams({
    type: listType,
    page_size: String(pageSize)
  });
  if (params.nextPageToken && params.nextPageToken.trim()) {
    qs.set('next_page_token', params.nextPageToken.trim());
  }

  let attempt = 0;
  while (true) {
    const res = await callZoomProxyJson(`/api/zoom/meetings?${qs.toString()}`, { method: 'GET' });
    if (res.ok && res.data) {
      const rawArr = Array.isArray(res.data.meetings) ? res.data.meetings : [];
      const meetings = rawArr
        .map((m: any) => normalizeListedZoomMeeting(m, listType === 'live'))
        .filter((m: ZoomScheduledMeetingItem | null): m is ZoomScheduledMeetingItem => Boolean(m));
      return {
        ok: true,
        status: res.status || 200,
        meetings,
        nextPageToken: typeof res.data.nextPageToken === 'string'
          ? res.data.nextPageToken.trim()
          : typeof res.data.next_page_token === 'string'
          ? res.data.next_page_token.trim()
          : '',
        pageCount: Number(res.data.pageCount ?? res.data.page_count ?? 1) || 1,
        pageSize: Number(res.data.pageSize ?? res.data.page_size ?? pageSize) || pageSize,
        totalRecords: Number(res.data.totalRecords ?? res.data.total_records ?? meetings.length) || meetings.length,
        hostEmail: typeof res.data.hostEmail === 'string' ? res.data.hostEmail : null,
        hostScope: 'single_connected_host'
      };
    }

    const isTransient = res.status === 429 || res.status >= 500 || res.status === 0;
    if (isTransient && attempt < maxRetries) {
      attempt++;
      const retrySecMs = res.retryAfterSeconds ? Math.min(4000, res.retryAfterSeconds * 1000) : 0;
      await sleepMs(Math.max(retrySecMs, baseDelayMs * attempt));
      continue;
    }

    return {
      ok: false,
      status: res.status || 502,
      meetings: [],
      nextPageToken: '',
      pageCount: 0,
      pageSize,
      totalRecords: 0,
      hostScope: 'single_connected_host',
      rateLimited: res.status === 429 || res.code === 'RATE_LIMITED',
      authError: res.status === 401,
      permissionError: res.status === 403,
      error: res.error || `Failed to list Zoom ${listType} meetings (HTTP ${res.status || 502}).`
    };
  }
}

/**
 * Fetches ALL pages of scheduled Zoom meetings for the single connected host (`type=scheduled&page_size=300`)
 * following `next_page_token` until exhausted (preserving query params on every page), AND inspects
 * `type=live` meetings so currently active live sessions are flagged and never deleted.
 */
export async function listAllZoomScheduledMeetings(options: {
  includeLiveCheck?: boolean;
  pageSize?: number;
  maxPages?: number;
  maxRetries?: number;
  retryDelayMs?: number;
} = {}): Promise<ZoomInventoryFetchResult> {
  const pageSize = Math.max(1, Math.min(300, options.pageSize ?? 300));
  const maxPages = Math.max(1, Math.min(100, options.maxPages ?? 50));
  const byId = new Map<string, ZoomScheduledMeetingItem>();
  const seenTokens = new Set<string>();
  let nextPageToken = '';
  let pagesFetched = 0;
  let hostEmail: string | null | undefined = null;

  while (pagesFetched < maxPages) {
    const page = await listZoomScheduledMeetingsPage({
      type: 'scheduled',
      pageSize,
      nextPageToken: nextPageToken || undefined,
      maxRetries: options.maxRetries,
      retryDelayMs: options.retryDelayMs
    });

    if (!page.ok) {
      return {
        ok: false,
        status: page.status,
        meetings: [],
        liveMeetingIds: [],
        pagesFetched,
        hostEmail,
        hostScope: 'single_connected_host',
        rateLimited: page.rateLimited,
        authError: page.authError,
        permissionError: page.permissionError,
        error: page.error
      };
    }

    pagesFetched++;
    if (page.hostEmail) hostEmail = page.hostEmail;

    for (const meeting of page.meetings) {
      const existing = byId.get(meeting.id);
      if (!existing) {
        byId.set(meeting.id, meeting);
      } else {
        byId.set(meeting.id, {
          ...existing,
          ...meeting,
          isLive: Boolean(existing.isLive || meeting.isLive)
        });
      }
    }

    const token = (page.nextPageToken || '').trim();
    nextPageToken = token;
    if (!token) break;
    if (seenTokens.has(token)) {
      return {
        ok: false,
        status: 502,
        meetings: Array.from(byId.values()),
        liveMeetingIds: [],
        pagesFetched,
        hostEmail,
        hostScope: 'single_connected_host',
        error: 'Zoom pagination returned a repeating next_page_token; aborting to avoid incomplete inventory.'
      };
    }
    seenTokens.add(token);
  }

  if (nextPageToken) {
    return {
      ok: false,
      truncated: true,
      status: 502,
      meetings: Array.from(byId.values()),
      liveMeetingIds: [],
      pagesFetched,
      hostEmail,
      hostScope: 'single_connected_host',
      error: `Zoom meeting inventory truncated at ${maxPages} pages; refusing to treat a partial list as complete.`
    };
  }

  // Live meeting detection so active meetings are never deleted unsafely
  const liveIds = new Set<string>();
  if (options.includeLiveCheck !== false) {
    let liveToken = '';
    const seenLiveTokens = new Set<string>();
    let livePages = 0;
    while (livePages < 20) {
      const livePage = await listZoomScheduledMeetingsPage({
        type: 'live',
        pageSize: 300,
        nextPageToken: liveToken || undefined,
        maxRetries: options.maxRetries,
        retryDelayMs: options.retryDelayMs
      });
      if (!livePage.ok) {
        // Review20 #4: ANY live-check failure (429/500 too) means
        // live status is unknown — never report ok with a partial
        // live list that cleanup could delete from.
        return {
          ok: false,
          status: livePage.status,
          meetings: Array.from(byId.values()),
          liveMeetingIds: Array.from(liveIds),
          pagesFetched,
          hostEmail,
          hostScope: 'single_connected_host',
          authError: livePage.authError,
          permissionError: livePage.permissionError,
          rateLimited: livePage.rateLimited,
          error: livePage.error || 'Live meeting check failed; live status unknown.'
        };
      }
      livePages++;
      for (const lm of livePage.meetings) {
        liveIds.add(lm.id);
        const existing = byId.get(lm.id);
        if (existing) {
          byId.set(lm.id, { ...existing, isLive: true, status: 'started' });
        } else {
          byId.set(lm.id, { ...lm, isLive: true, status: 'started' });
        }
      }
      const nextTok = (livePage.nextPageToken || '').trim();
      if (!nextTok) break;
      if (seenLiveTokens.has(nextTok) || livePages >= 20) {
        return {
          ok: false,
          truncated: true,
          status: 502,
          meetings: Array.from(byId.values()),
          liveMeetingIds: Array.from(liveIds),
          pagesFetched,
          hostEmail,
          hostScope: 'single_connected_host',
          error: 'Live meeting inventory truncated; live status unknown.'
        };
      }
      seenLiveTokens.add(nextTok);
      liveToken = nextTok;
    }
  }

  for (const m of byId.values()) {
    if (m.status === 'started' || m.isLive) {
      liveIds.add(m.id);
      m.isLive = true;
    }
  }

  return {
    ok: true,
    status: 200,
    meetings: Array.from(byId.values()),
    liveMeetingIds: Array.from(liveIds),
    pagesFetched,
    hostEmail,
    hostScope: 'single_connected_host'
  };
}

/**
 * Inspects a single Zoom meeting by exact string ID (`GET /api/zoom/meetings/:meetingId`).
 */
export async function inspectZoomMeetingRemote(
  meetingId: string,
  options: { maxRetries?: number; retryDelayMs?: number } = {}
): Promise<{
  ok: boolean;
  status: number;
  exists: boolean;
  isLive?: boolean;
  meeting?: { zoomMeetingId: string; topic: string; joinUrl: string; status?: string };
  rateLimited?: boolean;
  authError?: boolean;
  permissionError?: boolean;
  error?: string;
}> {
  const cleanId =
    extractNumericZoomMeetingId(meetingId) ||
    (/^[\d\s]+$/.test(String(meetingId || '').trim()) &&
    String(meetingId).replace(/\s+/g, '').length >= 8
      ? String(meetingId).replace(/\s+/g, '')
      : ''); // Team28: exact digits only, never digit-concatenate arbitrary text
  if (cleanId.length < 8) {
    return { ok: false, status: 400, exists: false, error: 'Valid numeric Zoom meetingId is required.' };
  }
  const maxRetries = Math.max(0, Math.min(4, options.maxRetries ?? 2));
  const baseDelayMs = Math.max(0, options.retryDelayMs ?? 350);

  let attempt = 0;
  while (true) {
    const res = await callZoomProxyJson(`/api/zoom/meetings/${encodeURIComponent(cleanId)}`, { method: 'GET' });
    if (res.ok && res.data) {
      const statusStr = typeof res.data.status === 'string' ? res.data.status : 'waiting';
      return {
        ok: true,
        status: res.status || 200,
        exists: true,
        isLive: statusStr === 'started',
        meeting: {
          zoomMeetingId: String(res.data.zoomMeetingId || cleanId),
          topic: String(res.data.topic || ''),
          joinUrl: String(res.data.joinUrl || ''),
          status: statusStr
        }
      };
    }

    if (res.status === 404) {
      return { ok: true, status: 404, exists: false };
    }

    const isTransient = res.status === 429 || res.status >= 500 || res.status === 0;
    if (isTransient && attempt < maxRetries) {
      attempt++;
      const retrySecMs = res.retryAfterSeconds ? Math.min(4000, res.retryAfterSeconds * 1000) : 0;
      await sleepMs(Math.max(retrySecMs, baseDelayMs * attempt));
      continue;
    }

    return {
      ok: false,
      status: res.status || 502,
      exists: true,
      rateLimited: res.status === 429 || res.code === 'RATE_LIMITED',
      authError: res.status === 401,
      permissionError: res.status === 403,
      error: res.error || `Failed to inspect Zoom meeting ${cleanId} (HTTP ${res.status || 502}).`
    };
  }
}

/**
 * Permanently deletes an entire Zoom meeting (or recurring meeting series — NEVER passing `occurrence_id`).
 * - Bounded retry with backoff on 429 and transient 5xx/network errors.
 * - On 404, verifies via `GET /api/zoom/meetings/:meetingId` before confirming `alreadyDeleted: true`.
 * - NEVER treats 401 or 403 as already deleted.
 */
export async function deleteZoomMeetingSeriesRemote(
  meetingId: string,
  options: { maxRetries?: number; retryDelayMs?: number } = {}
): Promise<ZoomDeleteMeetingResult> {
  const cleanId =
    extractNumericZoomMeetingId(meetingId) ||
    (/^[\d\s]+$/.test(String(meetingId || '').trim()) &&
    String(meetingId).replace(/\s+/g, '').length >= 8
      ? String(meetingId).replace(/\s+/g, '')
      : ''); // Team28: exact digits only, never digit-concatenate arbitrary text
  if (cleanId.length < 8) {
    return {
      ok: false,
      status: 400,
      meetingId: cleanId,
      deleted: false,
      error: 'Valid numeric Zoom meetingId is required.'
    };
  }

  const maxRetries = Math.max(0, Math.min(4, options.maxRetries ?? 3));
  const baseDelayMs = Math.max(0, options.retryDelayMs ?? 450);

  let attempt = 0;
  while (true) {
    const res = await callZoomProxyJson(`/api/zoom/meetings/${encodeURIComponent(cleanId)}`, {
      method: 'DELETE'
    });

    if (res.ok && res.data?.deleted !== false) {
      return {
        ok: true,
        status: res.status || 200,
        meetingId: cleanId,
        deleted: true,
        alreadyDeleted: false
      };
    }

    // Never treat auth/permission errors as deleted
    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        status: res.status,
        meetingId: cleanId,
        deleted: false,
        authError: res.status === 401,
        permissionError: res.status === 403,
        error:
          res.error ||
          (res.status === 401
            ? 'Zoom authorization failed (401). Please verify Zoom credentials.'
            : 'Zoom permission denied (403). Ensure meeting:write:admin scope is enabled.')
      };
    }

    // 404 on DELETE: MUST verify via GET that the meeting truly does not exist before declaring already deleted
    if (res.status === 404) {
      const verified = await inspectZoomMeetingRemote(cleanId, {
        maxRetries: 1,
        retryDelayMs: baseDelayMs
      });
      if (verified.ok && !verified.exists) {
        return {
          ok: true,
          status: 404,
          meetingId: cleanId,
          deleted: true,
          alreadyDeleted: true
        };
      }
      return {
        ok: false,
        status: verified.status || 502,
        meetingId: cleanId,
        deleted: false,
        authError: verified.authError,
        permissionError: verified.permissionError,
        rateLimited: verified.rateLimited,
        error: verified.exists
          ? `Zoom DELETE returned 404 for meeting ${cleanId}, but GET verification indicates the meeting still exists.`
          : verified.error || `Unable to verify 404 deletion for Zoom meeting ${cleanId}.`
      };
    }

    const isTransient = res.status === 429 || res.status >= 500 || res.status === 0;
    if (isTransient && attempt < maxRetries) {
      attempt++;
      const retrySecMs = res.retryAfterSeconds ? Math.min(4000, res.retryAfterSeconds * 1000) : 0;
      await sleepMs(Math.max(retrySecMs, baseDelayMs * attempt));
      continue;
    }

    return {
      ok: false,
      status: res.status || 502,
      meetingId: cleanId,
      deleted: false,
      rateLimited: res.status === 429 || res.code === 'RATE_LIMITED',
      error: res.error || `Failed to delete Zoom meeting ${cleanId} (HTTP ${res.status || 502}).`
    };
  }
}
