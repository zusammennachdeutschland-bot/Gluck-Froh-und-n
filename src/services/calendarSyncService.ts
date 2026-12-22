import {
  GoogleAuthProvider,
  UserCredential,
  linkWithPopup,
  linkWithRedirect,
  onAuthStateChanged,
  reauthenticateWithPopup,
  reauthenticateWithRedirect,
  signInWithPopup,
  signInWithRedirect
} from 'firebase/auth';
import { auth, consumeFirebaseWebRedirectResultOnce } from '../shared/firebaseCloudSync';
import { dispatchIntegrationSyncChanged } from './integrationSyncState';
import {
  invokeNativeCancelCalendarAuthorization,
  invokeNativeClearCalendarToken,
  invokeNativeGoogleCalendarAuthorize,
  invokeNativeRevokeCalendarAccess,
  isAndroidNativePlatform
} from '../shared/googleCredentialAuthPlugin';
import { isDeletedRecord } from '../utils/studentGroupGuards'; // Round33
import { GroupWeeklySession } from '../types';
import {
  DEFAULT_ZOOM_TIMEZONE,
  computeNextSessionStartWallTime,
  computeSessionSeriesStartWallTime,
  computeFutureSeriesStartWallTime,
  deriveDeterministicGoogleEventId,
  generateStableCalendarUid,
  isOfflineWeeklySession,
  normalize24HourTime,
  normalizeCanonicalZoomJoinUrl,
  normalizeWeekdayIndex,
  toRRuleByDay
} from './zoomSessionStandardizer';
import { escapeIcsText, foldIcsLine } from '../utils/exportUtils';
import { AFRICA_CAIRO_VTIMEZONE_LINES } from '../utils/schoolScheduleIcsUtils';

// Round26: synced/imported status spellings (' Cancelled ', ' Archived ')
// classify like the canonical token, as lessons-domain normToken does.
// Round30: separator spellings ('needs-update', 'in progress') and US
// 'canceled' canonicalize like backupEngine does for imported rows.
const normStatusTok = (v: unknown): string => {
  const t = typeof v === 'string'
    ? v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase().replace(/[\s-]+/g, '_').replace(/^_+|_+$/g, '')
    : '';
  // R39: Arabic connection/sync statuses read disconnected/unsynced.
  const ar39: Record<string,string> = { 'متصل':'connected', 'غير_متصل':'disconnected',
    'يحتاج_تحقق':'needs_verification', 'يحتاج_إعادة_اتصال':'reconnect_required',
    'منتهي':'expired', 'ملغي':'cancelled', 'خطأ':'error', 'متزامن':'synced',
    'يحتاج_تحديث':'needs_update' };
  return ar39[t] || (t === 'canceled' ? 'cancelled' : t);
};
// R39: persisted meta text/stamp shapes — padded ids rode API calls,
// epoch/{seconds} lastVerifiedAt dropped (stale-verification reads).
const metaText39 = (v: unknown): string | undefined =>
  typeof v === 'string' && v.trim() ? v.trim() : undefined;
const metaStampIso39 = (v: unknown): string | undefined => {
  const fold = (x: string) => x.replace(/[\u0660-\u0669\u06F0-\u06F9\uFF10-\uFF19]/g,
    (d) => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0xFF10 ? 0xFF10 : d.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660)));
  const asNum = (x: unknown): number | null =>
    typeof x === 'number' && Number.isFinite(x) ? x
    : typeof x === 'string' && /^\d+(\.\d+)?$/.test(fold(x.trim())) ? Number(fold(x.trim())) : null;
  let ms: number | null = null;
  const rawNum = asNum(v);
  if (rawNum !== null) ms = rawNum >= 1e9 && rawNum <= 4.2e9 ? rawNum * 1000 : rawNum;
  else if (typeof v === 'string' && v.trim()) { const t = Date.parse(fold(v.trim())); ms = Number.isFinite(t) ? t : null; }
  else if (v && typeof v === 'object') {
    const sec = asNum((v as any).seconds) ?? asNum((v as any)._seconds);
    if (sec !== null && sec > 0) ms = sec * 1000;
  }
  return ms !== null && ms > 0 && ms <= Date.now() + 5 * 60_000 ? new Date(ms).toISOString() : undefined;
};
// R38: scopeVerified 'نعم'/1/fullwidth read unverified (reverify loop).
const boolishFlag38 = (v: unknown): boolean | undefined => {
  if (typeof v === 'boolean') return v;
  if (v === 1) return true;
  if (v === 0) return false;
  const t = typeof v === 'string'
    ? v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase() : '';
  if (['true','yes','on','y','1','١','نعم','أيوه','ايوه'].includes(t)) return true;
  if (['false','no','off','n','0','٠','لا'].includes(t)) return false;
  return undefined;
};
// R43: Arabic/Persian/fullwidth digits in Zoom ids / Retry-After /
// timeouts were stripped or read NaN (live guard failed, hammering).
export const foldCalDigits43 = (v: unknown): string =>
  String(v ?? '').normalize('NFKC')
    .replace(/[\u0660-\u0669\u06F0-\u06F9]/g,
      (d) => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660)));
const calNum43 = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const t = foldCalDigits43(v).trim();
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : null;
};
/** Retry-After: delta-seconds (any digit shape) or HTTP-date. */
export function parseCalendarRetryAfterMs43(v: unknown, nowMs = Date.now()): number {
  const secs = calNum43(v);
  if (secs !== null) return secs > 0 ? secs * 1000 : 0;
  if (typeof v === 'string' && v.trim()) {
    const at = Date.parse(foldCalDigits43(v).trim());
    if (Number.isFinite(at)) return Math.max(0, at - nowMs);
  }
  return 0;
}
const calZoomId43 = (v: unknown): string => foldCalDigits43(v).replace(/[^0-9]/g, '');
// Round27: variant recurrence repeated weekly in RRULE.
const isBiweeklyTok = (v: unknown): boolean => { const r = normStatusTok(v); return r === 'biweekly_a' || r === 'biweekly_b'; };

export interface CalendarSyncPreviewItem {
  sessionId: string;
  sessionCode: string;
  standardizedTitle: string;
  calendarEventUid: string;
  deterministicGoogleEventId: string;
  googleCalendarEventId?: string;
  googleCalendarIcalUid?: string;
  weekdayName: string;
  startTime: string;
  durationMinutes: number;
  timezone: string;
  recurrence: GroupWeeklySession['recurrence'];
  sessionMode?: 'online' | 'offline';
  locationAddress?: string;
  zoomJoinUrl?: string;
  action: 'create' | 'update' | 'delete' | 'skip_synced';
}

export interface CalendarSyncResult {
  success: boolean;
  authExpired?: boolean;
  scopeInsufficient?: boolean;
  rateLimited?: boolean;
  errorCode?: string;
  createdCount: number;
  updatedCount: number;
  deletedCount?: number;
  skippedCount: number;
  failedCount: number;
  sessions: GroupWeeklySession[];
  errors: Array<{ sessionId: string; title: string; error: string; status?: number; code?: string }>;
}

export type CalendarOAuthStage =
  | 'calendar_oauth_start'
  | 'calendar_oauth_memory_cache_hit'
  | 'calendar_oauth_android_native_invoke'
  | 'calendar_oauth_android_native_cancelled'
  | 'calendar_oauth_android_native_resolution_required'
  | 'calendar_oauth_android_native_token_received'
  | 'calendar_oauth_android_stale_token_cleared'
  | 'calendar_oauth_web_popup_start'
  | 'calendar_oauth_web_popup_fallback_redirect'
  | 'calendar_oauth_web_redirect_result_check'
  | 'calendar_oauth_web_redirect_result_processed'
  | 'calendar_oauth_verify_calendar_start'
  | 'calendar_oauth_verify_calendar_ok'
  | 'calendar_oauth_verify_calendar_failed'
  | 'calendar_oauth_write_verified'
  | 'calendar_oauth_write_permission_denied'
  | 'calendar_oauth_deeplink_callback'
  | 'calendar_oauth_auth_state_cleared'
  | 'calendar_oauth_disconnected'
  | 'calendar_oauth_timeout'
  | 'calendar_oauth_superseded'
  | 'calendar_oauth_error';

export interface CalendarOAuthDiagnosticEvent {
  timestampIso: string;
  stage: CalendarOAuthStage;
  platform: 'android_native' | 'web';
  ok?: boolean;
  code?: string;
  detail?: string;
}

export type GoogleCalendarConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'verifying'
  | 'needs_verification'
  | 'reconnect_required'
  | 'connected'
  | 'cancelled'
  | 'expired'
  | 'error'
  | 'pending_redirect';

export interface GoogleCalendarConnectionState {
  status: GoogleCalendarConnectionStatus;
  accountEmail?: string;
  firebaseOwnerEmail?: string;
  calendarId?: string;
  calendarSummary?: string;
  calendarTimeZone?: string;
  calendarAccessRole?: string;
  scopeVerified: boolean;
  readVerified: boolean;
  writeVerified: boolean;
  hasInMemoryToken: boolean;
  platform: 'android_native' | 'web';
  lastVerifiedAtIso?: string;
  lastMessage?: string;
  lastErrorCode?: string;
}

export interface GoogleCalendarTokenResult {
  ok: boolean;
  accessToken?: string;
  accountEmail?: string;
  calendarSummary?: string;
  scopeVerified?: boolean;
  readVerified?: boolean;
  writeVerified?: boolean;
  cancelled?: boolean;
  resolutionRequired?: boolean;
  redirected?: boolean;
  expired?: boolean;
  retryAfterClearToken?: boolean;
  platform?: 'android_native' | 'web';
  error?: string;
  code?: string;
}

export interface WebCalendarRedirectStartupResult {
  handled: boolean;
  ok: boolean;
  shouldOpenIntegrations: boolean;
  accountEmail?: string;
  message?: string;
}

export interface CalendarDeepLinkCallbackResult {
  matched: boolean;
  alreadyHandled: boolean;
  shouldOpenIntegrations: boolean;
  status: 'connected' | 'cancelled' | 'error' | 'open_integrations';
  message?: string;
}

export interface WebCalendarAuthTestAdapter {
  popupAuthorize?: (params: {
    forcePrompt: boolean;
    scope: string;
  }) => Promise<{ accessToken?: string; email?: string }>;
  redirectAuthorize?: (params: {
    forcePrompt: boolean;
    scope: string;
  }) => Promise<void>;
  consumeRedirectResult?: () => Promise<{ accessToken?: string; email?: string } | null>;
}

const GOOGLE_CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.events';
const CALENDAR_CONNECTION_META_STORAGE_KEY = 'glueck_google_calendar_connection_meta_v1';
const PENDING_WEB_CALENDAR_REDIRECT_KEY = 'glueck_pending_web_calendar_redirect_v1';
const MAX_DIAGNOSTIC_EVENTS = 40;

// Strictly in-memory Google Calendar OAuth token (NEVER written to localStorage/sessionStorage/IndexedDB)
let inMemoryGoogleCalendarAccessToken: string | null = null;
let inMemoryTokenExpiresAtMs = 0;
let inMemoryTokenAccountEmail: string | null = null;
let lastInvalidatedAccessToken: string | null = null;
let inFlightCalendarAuthPromise: Promise<GoogleCalendarTokenResult> | null = null;
let inFlightCalendarAuthMode: 'silent' | 'interactive' | null = null;

// Monotonic auth generation counter: incremented on disconnect, reset, sign-out, or superseding auth
// so late callbacks / resolved native calls / verification fetches can NEVER resurrect stale state.
let calendarAuthEpoch = 0;
let activeVerificationAbortController: AbortController | null = null;

const DEFAULT_CALENDAR_AUTH_TIMEOUTS = {
  silentNativeMs: 12_000,
  interactiveNativeMs: 135_000,
  webInteractiveMs: 135_000,
  verifyFetchMs: 12_000,
  nativeCleanupMs: 5_000
};
let calendarAuthTimeouts = { ...DEFAULT_CALENDAR_AUTH_TIMEOUTS };

// Single-shot guards for startup redirect processing and deep-link callbacks
let webRedirectProcessingPromise: Promise<WebCalendarRedirectStartupResult> | null = null;
const handledCalendarDeepLinkKeys = new Set<string>();

function withCalendarTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  code: string,
  message: string
): Promise<T> {
  const effectiveTimeoutMs = Math.max(25, calNum43(timeoutMs) || 12_000); // R43
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(Object.assign(new Error(message), { code, timedOut: true }));
    }, effectiveTimeoutMs);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  });
}

function abortActiveCalendarVerification(): void {
  if (activeVerificationAbortController) {
    try {
      activeVerificationAbortController.abort();
    } catch {
      // Ignore abort errors
    }
    activeVerificationAbortController = null;
  }
}

// Safe in-memory diagnostic ring buffer (zero secrets/tokens/codes)
const calendarOAuthDiagnostics: CalendarOAuthDiagnosticEvent[] = [];

// Connection state listeners
type ConnectionStateListener = (state: GoogleCalendarConnectionState) => void;
const connectionStateListeners = new Set<ConnectionStateListener>();

export type CalendarFetchFn = typeof fetch;
let customCalendarFetchForTesting: CalendarFetchFn | null = null;
let webCalendarAuthTestAdapter: WebCalendarAuthTestAdapter | null = null;

function sanitizeDiagnosticText(value?: string): string | undefined {
  if (!value) return undefined;
  return String(value)
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
    .replace(/ya29\.[A-Za-z0-9\-._~+/]+/g, '[REDACTED_TOKEN]')
    .replace(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, '[REDACTED_JWT]')
    .replace(/(access_token|refresh_token|id_token|code|token|secret)=([^&\s]+)/gi, '$1=[REDACTED]')
    .slice(0, 220);
}

function getCurrentPlatformTag(): 'android_native' | 'web' {
  return isAndroidNativePlatform() ? 'android_native' : 'web';
}

function recordCalendarOAuthStage(
  stage: CalendarOAuthStage,
  info: { ok?: boolean; code?: string; detail?: string } = {}
): void {
  const event: CalendarOAuthDiagnosticEvent = {
    timestampIso: new Date().toISOString(),
    stage,
    platform: getCurrentPlatformTag(),
    ...(typeof info.ok === 'boolean' ? { ok: info.ok } : {}),
    ...(info.code ? { code: sanitizeDiagnosticText(info.code) } : {}),
    ...(info.detail ? { detail: sanitizeDiagnosticText(info.detail) } : {})
  };
  calendarOAuthDiagnostics.push(event);
  if (calendarOAuthDiagnostics.length > MAX_DIAGNOSTIC_EVENTS) {
    calendarOAuthDiagnostics.shift();
  }
  const summary = `[Glück CalendarOAuth] stage=${event.stage} platform=${event.platform}${
    event.code ? ` code=${event.code}` : ''
  }${typeof event.ok === 'boolean' ? ` ok=${event.ok}` : ''}${
    event.detail ? ` detail="${event.detail}"` : ''
  }`;
  if (event.ok === false || stage === 'calendar_oauth_error') {
    console.warn(summary);
  } else {
    console.info(summary);
  }
}

export function getCalendarOAuthDiagnostics(): CalendarOAuthDiagnosticEvent[] {
  return [...calendarOAuthDiagnostics];
}

export function clearCalendarOAuthDiagnostics(): void {
  calendarOAuthDiagnostics.length = 0;
}

function readPersistedConnectionMeta(): Omit<GoogleCalendarConnectionState, 'hasInMemoryToken'> {
  const platform = getCurrentPlatformTag();
  const fallback: Omit<GoogleCalendarConnectionState, 'hasInMemoryToken'> = {
    status: 'disconnected',
    scopeVerified: false,
    readVerified: false,
    writeVerified: false,
    platform
  };
  if (typeof window === 'undefined' || !window.localStorage) {
    return fallback;
  }
  try {
    const raw = window.localStorage.getItem(CALENDAR_CONNECTION_META_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return fallback;

    // CRITICAL: Persisted metadata is NEVER proof of an active OAuth access token.
    // After app restart / process death, a previously connected state MUST downgrade
    // to 'needs_verification' until a live in-memory token is freshly obtained & verified.
    // Round30: padded/cased/separator status spellings (' Connected ',
    // 'needs-verification') canonicalize before the downgrade gate —
    // exact compare let ' Connected ' skip needs_verification entirely.
    const rawStatus = normStatusTok(parsed.status);
    let hydratedStatus: GoogleCalendarConnectionStatus =
      (['disconnected', 'connecting', 'verifying', 'needs_verification',
        'reconnect_required', 'connected', 'cancelled', 'expired', 'error',
        'pending_redirect'] as const).includes(rawStatus as any)
        ? (rawStatus as GoogleCalendarConnectionStatus)
        : 'disconnected';
    if (
      hydratedStatus === 'connected' ||
      hydratedStatus === 'connecting' ||
      hydratedStatus === 'verifying' ||
      hydratedStatus === 'pending_redirect'
    ) {
      hydratedStatus = 'needs_verification';
    }

    return {
      status: hydratedStatus,
      accountEmail: metaText39(parsed.accountEmail),
      firebaseOwnerEmail: metaText39(parsed.firebaseOwnerEmail),
      calendarId: metaText39(parsed.calendarId),
      calendarSummary: metaText39(parsed.calendarSummary),
      calendarTimeZone: metaText39(parsed.calendarTimeZone),
      calendarAccessRole: metaText39(parsed.calendarAccessRole),
      scopeVerified: hydratedStatus === 'needs_verification'
        ? boolishFlag38(parsed.scopeVerified) === true // R38 variants
        : false,
      readVerified: false,
      writeVerified: false,
      platform,
      lastVerifiedAtIso: metaStampIso39(parsed.lastVerifiedAtIso),
      lastMessage:
        hydratedStatus === 'needs_verification'
          ? 'Verifying Google Calendar authorization...'
          : typeof parsed.lastMessage === 'string'
          ? parsed.lastMessage
          : undefined,
      lastErrorCode: typeof parsed.lastErrorCode === 'string' ? parsed.lastErrorCode : undefined
    };
  } catch {
    return fallback;
  }
}

let currentConnectionMeta: Omit<GoogleCalendarConnectionState, 'hasInMemoryToken'> = readPersistedConnectionMeta();
let testActiveFirebaseEmail: string | null | undefined = undefined;

function getActiveFirebaseUserEmail(): string | undefined {
  if (testActiveFirebaseEmail !== undefined) {
    return testActiveFirebaseEmail || undefined;
  }
  return auth.currentUser?.email || undefined;
}

function persistAndEmitConnectionMeta(
  next: Omit<GoogleCalendarConnectionState, 'hasInMemoryToken'>
): GoogleCalendarConnectionState {
  // Strictly strip any token-like fields before storing non-secret UI status metadata
  const safeMeta: Omit<GoogleCalendarConnectionState, 'hasInMemoryToken'> = {
    status: next.status,
    accountEmail: next.accountEmail,
    firebaseOwnerEmail: next.firebaseOwnerEmail,
    calendarId: next.calendarId,
    calendarSummary: next.calendarSummary,
    calendarTimeZone: next.calendarTimeZone,
    calendarAccessRole: next.calendarAccessRole,
    scopeVerified: boolishFlag38(next.scopeVerified) === true, // R39 'false' string
    readVerified: boolishFlag38(next.readVerified) === true,
    writeVerified: boolishFlag38(next.writeVerified) === true,
    platform: getCurrentPlatformTag(),
    lastVerifiedAtIso: next.lastVerifiedAtIso,
    lastMessage: sanitizeDiagnosticText(next.lastMessage),
    lastErrorCode: sanitizeDiagnosticText(next.lastErrorCode)
  };
  currentConnectionMeta = safeMeta;
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(CALENDAR_CONNECTION_META_STORAGE_KEY, JSON.stringify(safeMeta));
      dispatchIntegrationSyncChanged();
    } catch {
      // Ignore storage quota errors
    }
  }
  const snapshot = getGoogleCalendarConnectionState();
  connectionStateListeners.forEach((listener) => {
    try {
      listener(snapshot);
    } catch {
      // Ignore subscriber errors
    }
  });
  return snapshot;
}

export function getGoogleCalendarConnectionState(): GoogleCalendarConnectionState {
  const hasInMemoryToken = Boolean(getInMemoryGoogleCalendarToken());
  // Never report 'connected' unless a live in-memory token AND real API verification succeeded
  const effectiveStatus: GoogleCalendarConnectionStatus =
    currentConnectionMeta.status === 'connected' && (!hasInMemoryToken || !currentConnectionMeta.readVerified)
      ? 'needs_verification'
      : currentConnectionMeta.status;
  return {
    ...currentConnectionMeta,
    status: effectiveStatus,
    platform: getCurrentPlatformTag(),
    hasInMemoryToken
  };
}

export function subscribeGoogleCalendarConnectionState(listener: ConnectionStateListener): () => void {
  connectionStateListeners.add(listener);
  try {
    listener(getGoogleCalendarConnectionState());
  } catch {
    // Ignore initial emit error
  }
  return () => {
    connectionStateListeners.delete(listener);
  };
}

export function __setCalendarFetchForTesting(fn: CalendarFetchFn | null): void {
  customCalendarFetchForTesting = fn;
}

// FIX165-A (final review 14 P3): no client-side timeout on Calendar
// sync fetches — one half-open connection (network switch mid-sync)
// hung the await forever, wedging AppContext's auto-sync in-flight
// flags for the whole session and never engaging retry. Every sync
// attempt now aborts after this bound and flows into the existing
// transient/network handling (idempotent methods retry; a POST
// create timeout propagates as ambiguous, exactly like a network
// throw today — deterministic event ID + 409 recovery downstream).
let calendarFetchTimeoutMs = 20_000;
export function __setCalendarFetchTimeoutForTesting(ms: number | null): void {
  calendarFetchTimeoutMs = ms && ms > 0 ? ms : 20_000;
}

async function fetchCalendarWithTimeout(
  fetchFn: CalendarFetchFn,
  url: string,
  init: RequestInit
): Promise<Response> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    // Race as well as abort: a fetch implementation that ignores
    // the signal must not wedge sync either.
    return await Promise.race([
      fetchFn(url, controller ? { ...init, signal: controller.signal } : init),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          try { controller?.abort(); } catch {}
          reject(new Error(`Google Calendar request timed out after ${calendarFetchTimeoutMs}ms`));
        }, calendarFetchTimeoutMs);
      })
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function __setWebCalendarAuthTestAdapter(adapter: WebCalendarAuthTestAdapter | null): void {
  webCalendarAuthTestAdapter = adapter;
  webRedirectProcessingPromise = null;
}

export function __setCalendarAuthTimeoutsForTesting(
  overrides: Partial<typeof DEFAULT_CALENDAR_AUTH_TIMEOUTS> | null
): void {
  calendarAuthTimeouts = overrides
    ? { ...DEFAULT_CALENDAR_AUTH_TIMEOUTS, ...overrides }
    : { ...DEFAULT_CALENDAR_AUTH_TIMEOUTS };
}

export function __resetCalendarOAuthStateForTesting(): void {
  calendarAuthEpoch++;
  abortActiveCalendarVerification();
  clearInMemoryGoogleCalendarToken();
  lastInvalidatedAccessToken = null;
  inFlightCalendarAuthPromise = null;
  inFlightCalendarAuthMode = null;
  webRedirectProcessingPromise = null;
  calendarAuthTimeouts = { ...DEFAULT_CALENDAR_AUTH_TIMEOUTS };
  testActiveFirebaseEmail = undefined;
  handledCalendarDeepLinkKeys.clear();
  clearCalendarOAuthDiagnostics();
  currentConnectionMeta = {
    status: 'disconnected',
    scopeVerified: false,
    readVerified: false,
    writeVerified: false,
    platform: getCurrentPlatformTag()
  };
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.removeItem(CALENDAR_CONNECTION_META_STORAGE_KEY);
    } catch {}
  }
  if (typeof window !== 'undefined' && window.sessionStorage) {
    try {
      window.sessionStorage.removeItem(PENDING_WEB_CALENDAR_REDIRECT_KEY);
    } catch {}
  }
}

export function __simulateColdRestartForTesting(): GoogleCalendarConnectionState {
  calendarAuthEpoch++;
  abortActiveCalendarVerification();
  inMemoryGoogleCalendarAccessToken = null;
  inMemoryTokenExpiresAtMs = 0;
  inMemoryTokenAccountEmail = null;
  lastInvalidatedAccessToken = null;
  inFlightCalendarAuthPromise = null;
  inFlightCalendarAuthMode = null;
  webRedirectProcessingPromise = null;
  currentConnectionMeta = readPersistedConnectionMeta();
  return getGoogleCalendarConnectionState();
}

export function __setInMemoryTokenExpiryForTesting(expiresAtMs: number): void {
  inMemoryTokenExpiresAtMs = expiresAtMs;
}

export function __simulateFirebaseAccountChangeForTesting(email: string | null): void {
  testActiveFirebaseEmail = email;
  handleFirebaseAccountIdentityChange(email);
}

export function clearInMemoryGoogleCalendarToken(markExpired = false, staleToken?: string): boolean {
  // Review20 #17: a stale token's 401 must not clear a newer valid
  // token stored since. Only the matching token is cleared.
  if (staleToken && inMemoryGoogleCalendarAccessToken && staleToken !== inMemoryGoogleCalendarAccessToken) {
    lastInvalidatedAccessToken = staleToken;
    return false;
  }
  const invalidated = staleToken || inMemoryGoogleCalendarAccessToken;
  if (invalidated) {
    lastInvalidatedAccessToken = invalidated;
  }
  inMemoryGoogleCalendarAccessToken = null;
  inMemoryTokenExpiresAtMs = 0;
  inMemoryTokenAccountEmail = null;
  if (markExpired) {
    persistAndEmitConnectionMeta({
      ...currentConnectionMeta,
      status: 'expired',
      scopeVerified: false,
      readVerified: false,
      writeVerified: false,
      platform: getCurrentPlatformTag(),
      lastErrorCode: 'HTTP_401',
      lastMessage: 'Google Calendar authorization expired or is invalid. Please reconnect.'
    });
  }
  return true;
}

export function getInMemoryGoogleCalendarToken(): string | null {
  if (!inMemoryGoogleCalendarAccessToken) return null;
  if (inMemoryTokenExpiresAtMs > 0 && Date.now() >= inMemoryTokenExpiresAtMs) {
    lastInvalidatedAccessToken = inMemoryGoogleCalendarAccessToken;
    inMemoryGoogleCalendarAccessToken = null;
    inMemoryTokenExpiresAtMs = 0;
    inMemoryTokenAccountEmail = null;
    return null;
  }
  return inMemoryGoogleCalendarAccessToken;
}

export async function disconnectGoogleCalendar(): Promise<void> {
  // 1. Synchronously invalidate every in-flight auth, verification, or redirect promise first
  // so disconnect works reliably even while stuck in 'verifying', 'connecting', or 'needs_verification',
  // and late callbacks can NEVER resurrect a stale connected state.
  calendarAuthEpoch++;
  abortActiveCalendarVerification();
  const tokenToClear = inMemoryGoogleCalendarAccessToken || lastInvalidatedAccessToken;
  const emailToRevoke = inMemoryTokenAccountEmail || currentConnectionMeta.accountEmail;

  inFlightCalendarAuthPromise = null;
  inFlightCalendarAuthMode = null;
  webRedirectProcessingPromise = null;
  clearInMemoryGoogleCalendarToken();
  lastInvalidatedAccessToken = null;

  if (typeof window !== 'undefined' && window.sessionStorage) {
    try {
      window.sessionStorage.removeItem(PENDING_WEB_CALENDAR_REDIRECT_KEY);
    } catch {
      // Ignore sessionStorage restrictions
    }
  }

  // Immediately persist & emit clean disconnected state so UI controls unlock right away
  persistAndEmitConnectionMeta({
    status: 'disconnected',
    accountEmail: undefined,
    firebaseOwnerEmail: undefined,
    calendarId: undefined,
    calendarSummary: undefined,
    calendarTimeZone: undefined,
    calendarAccessRole: undefined,
    scopeVerified: false,
    readVerified: false,
    writeVerified: false,
    platform: getCurrentPlatformTag(),
    lastVerifiedAtIso: undefined,
    lastErrorCode: undefined,
    lastMessage: 'Google Calendar disconnected.'
  });

  // 2. Best-effort bounded native cleanup (never blocks UI or throws on failure/timeout)
  if (isAndroidNativePlatform()) {
    await withCalendarTimeout(
      invokeNativeCancelCalendarAuthorization().catch(() => ({ cancelled: false })),
      calendarAuthTimeouts.nativeCleanupMs,
      'CANCEL_TIMEOUT',
      'Native cancel timed out'
    ).catch(() => {});

    if (tokenToClear) {
      await withCalendarTimeout(
        invokeNativeClearCalendarToken(tokenToClear).catch(() => ({ cleared: false })),
        calendarAuthTimeouts.nativeCleanupMs,
        'CLEAR_TOKEN_TIMEOUT',
        'Native token clear timed out'
      ).catch(() => {});
    }
    if (emailToRevoke) {
      await withCalendarTimeout(
        invokeNativeRevokeCalendarAccess(emailToRevoke, GOOGLE_CALENDAR_SCOPE).catch(() => ({
          revoked: false
        })),
        calendarAuthTimeouts.nativeCleanupMs,
        'REVOKE_TIMEOUT',
        'Native revoke access timed out'
      ).catch(() => {});
    }
  }

  recordCalendarOAuthStage('calendar_oauth_disconnected', { ok: true });
}

function handleFirebaseAccountIdentityChange(userEmail: string | null | undefined): void {
  if (!userEmail) {
    const hadToken = Boolean(inMemoryGoogleCalendarAccessToken);
    const wasActive =
      currentConnectionMeta.status === 'connected' ||
      currentConnectionMeta.status === 'needs_verification' ||
      Boolean(currentConnectionMeta.accountEmail);
    clearInMemoryGoogleCalendarToken();
    lastInvalidatedAccessToken = null;
    if (hadToken || wasActive) {
      persistAndEmitConnectionMeta({
        status: 'disconnected',
        scopeVerified: false,
        readVerified: false,
        writeVerified: false,
        platform: getCurrentPlatformTag(),
        lastMessage: 'Signed out of Google account.'
      });
      recordCalendarOAuthStage('calendar_oauth_auth_state_cleared', {
        ok: true,
        detail: 'User signed out; cleared in-memory Calendar token and state'
      });
    }
    return;
  }

  const normalizedIncoming = userEmail.trim().toLowerCase();
  const normalizedFirebaseOwner = currentConnectionMeta.firebaseOwnerEmail?.trim().toLowerCase();
  const normalizedTokenEmail = inMemoryTokenAccountEmail?.trim().toLowerCase();
  const normalizedMetaEmail = currentConnectionMeta.accountEmail?.trim().toLowerCase();

  // If the Calendar connection explicitly recorded the Firebase owner that authorized it,
  // only invalidate when Firebase actually switches away from that owner — never loop-wipe
  // when a teacher intentionally connects a separate teaching Google account for Calendar.
  const hasSwitchedFirebaseAccount = normalizedFirebaseOwner
    ? normalizedFirebaseOwner !== normalizedIncoming
    : Boolean(
        (normalizedTokenEmail && normalizedTokenEmail !== normalizedIncoming) ||
          (normalizedMetaEmail && normalizedMetaEmail !== normalizedIncoming)
      );

  if (hasSwitchedFirebaseAccount) {
    clearInMemoryGoogleCalendarToken();
    lastInvalidatedAccessToken = null;
    persistAndEmitConnectionMeta({
      status: 'reconnect_required',
      accountEmail: undefined,
      firebaseOwnerEmail: undefined,
      calendarId: undefined,
      calendarSummary: undefined,
      calendarTimeZone: undefined,
      calendarAccessRole: undefined,
      scopeVerified: false,
      readVerified: false,
      writeVerified: false,
      platform: getCurrentPlatformTag(),
      lastErrorCode: 'ACCOUNT_SWITCHED',
      lastMessage: 'Active Google account changed. Please reconnect Google Calendar.'
    });
    recordCalendarOAuthStage('calendar_oauth_auth_state_cleared', {
      ok: true,
      code: 'ACCOUNT_SWITCHED',
      detail: 'Active Google account changed; cleared previous Calendar token & metadata'
    });
  }
}

// Clear in-memory Calendar OAuth token and stale account metadata whenever Firebase user signs out or switches accounts
if (typeof window !== 'undefined') {
  try {
    onAuthStateChanged(auth, (user) => {
      handleFirebaseAccountIdentityChange(user?.email || null);
    });
  } catch {
    // Ignore in headless/non-browser environments
  }
}

/**
 * Performs a lightweight read-only verification against Google Calendar API v3 `events.list`
 * (`GET /calendars/primary/events?maxResults=1&fields=summary,timeZone,accessRole`), which is
 * officially authorized by the `calendar.events` scope (unlike `calendars.get`, which returns 403
 * under `calendar.events`-only tokens). Also verifies `accessRole` is `owner` or `writer`.
 * Note: Read verification does NOT mark `writeVerified=true`; actual write permission is only
 * confirmed when an `events.insert` or `events.patch` succeeds (or caught if 403 occurs).
 */
function classifyGoogleCalendar403Error(payload: any): {
  code: string;
  permissionDenied: boolean;
  retryAfterClearToken: boolean;
  reason?: string;
  error: string;
} {
  const errObj = payload?.error || {};
  const firstErrorReason =
    typeof errObj?.errors?.[0]?.reason === 'string' ? errObj.errors[0].reason.trim() : '';
  const detailReason = Array.isArray(errObj?.details)
    ? errObj.details.find((d: any) => typeof d?.reason === 'string' && d.reason.trim())?.reason?.trim() || ''
    : '';
  const statusStr = typeof errObj?.status === 'string' ? errObj.status.trim() : '';
  const rawMessage = sanitizeDiagnosticText(typeof errObj?.message === 'string' ? errObj.message : '') || '';
  const reason = firstErrorReason || detailReason || statusStr || '';
  const combinedLower = `${reason} ${rawMessage}`.toLowerCase();

  // 1. Google Calendar API not enabled in Google Cloud project
  if (
    reason === 'accessNotConfigured' ||
    reason === 'SERVICE_DISABLED' ||
    combinedLower.includes('has not been used in project') ||
    combinedLower.includes('calendar-json.googleapis.com') ||
    (combinedLower.includes('google calendar api') && combinedLower.includes('disabled'))
  ) {
    return {
      code: 'CALENDAR_API_DISABLED',
      permissionDenied: false,
      retryAfterClearToken: false,
      reason: reason || 'accessNotConfigured',
      error:
        'Google Calendar API is disabled in the Google Cloud project (glueck-c8621). Enable "Google Calendar API" in Google Cloud Console → APIs & Services → Library, wait 1–2 minutes, then tap Reconnect.'
    };
  }

  // 2. Account has never activated Google Calendar
  if (reason === 'notACalendarUser' || combinedLower.includes('must be signed up for google calendar')) {
    return {
      code: 'NOT_A_CALENDAR_USER',
      permissionDenied: false,
      retryAfterClearToken: false,
      reason: reason || 'notACalendarUser',
      error:
        'This Google account does not have Google Calendar activated. Open calendar.google.com once with this account or switch to another Google account.'
    };
  }

  // 3. Quota / rate limit (Google APIs also return 403 for quota limits)
  if (
    reason === 'rateLimitExceeded' ||
    reason === 'userRateLimitExceeded' ||
    reason === 'dailyLimitExceeded' ||
    reason === 'quotaExceeded'
  ) {
    return {
      code: 'CALENDAR_QUOTA_EXCEEDED',
      permissionDenied: false,
      retryAfterClearToken: false,
      reason,
      error: 'Google Calendar API rate limit reached. Please wait a minute and try again.'
    };
  }

  // 4. Insufficient OAuth scopes or revoked Calendar permission
  const isExplicitScopeError =
    reason === 'insufficientPermissions' ||
    reason === 'ACCESS_TOKEN_SCOPE_INSUFFICIENT' ||
    reason === 'insufficient_scope' ||
    combinedLower.includes('insufficient authentication scopes') ||
    combinedLower.includes('insufficient permission');

  if (isExplicitScopeError || !reason) {
    return {
      code: 'INSUFFICIENT_SCOPE',
      permissionDenied: true,
      retryAfterClearToken: true,
      reason: reason || 'insufficientPermissions',
      error:
        'Google Calendar event permission (calendar.events) was not granted or was revoked. Tap Reconnect and make sure the Google Calendar permission checkbox is checked before tapping Continue.'
    };
  }

  // 5. Any other Google 403 reason — surface sanitized reason instead of hiding it
  return {
    code: 'HTTP_403',
    permissionDenied: true,
    retryAfterClearToken: true,
    reason,
    error: `Google Calendar access was denied (403: ${sanitizeDiagnosticText(reason)}). ${rawMessage ? `${rawMessage} ` : ''}Please reconnect and approve Calendar access.`
  };
}

export async function verifyGoogleCalendarAuthorization(
  accessToken: string,
  fallbackEmail?: string,
  options: { epoch?: number } = {}
): Promise<{
  ok: boolean;
  accountEmail?: string;
  calendarId?: string;
  calendarSummary?: string;
  calendarTimeZone?: string;
  calendarAccessRole?: string;
  expired?: boolean;
  permissionDenied?: boolean;
  retryAfterClearToken?: boolean;
  timedOut?: boolean;
  aborted?: boolean;
  errorCode?: string;
  status?: number;
  error?: string;
}> {
  const fetchFn = (...args: Parameters<typeof fetch>) => (customCalendarFetchForTesting || fetch)(...args);
  const epoch44 = calNum43((options as any).epoch); // R44 string/Arabic epoch
  const checkStaleEpoch = () => epoch44 !== null && epoch44 !== calendarAuthEpoch;

  if (checkStaleEpoch()) {
    return {
      ok: false,
      aborted: true,
      errorCode: 'ABORTED',
      error: 'Google Calendar verification was cancelled.'
    };
  }

  recordCalendarOAuthStage('calendar_oauth_verify_calendar_start');
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  if (controller) {
    abortActiveCalendarVerification();
    activeVerificationAbortController = controller;
  }

  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timeoutMs = Math.max(25, calNum43(calendarAuthTimeouts.verifyFetchMs) || 12_000); // R43

  try {
    const fetchPromise = fetchFn(
      'https://www.googleapis.com/calendar/v3/calendars/primary/events?maxResults=1&fields=summary,timeZone,accessRole',
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: 'application/json'
        },
        ...(controller ? { signal: controller.signal } : {})
      }
    );

    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        timedOut = true;
        if (controller) {
          try {
            controller.abort();
          } catch {
            // Ignore abort errors
          }
        }
        reject(
          Object.assign(
            new Error('Google Calendar verification timed out. Please reconnect or try again.'),
            { code: 'VERIFY_TIMEOUT', timedOut: true }
          )
        );
      }, timeoutMs);
    });

    const res = await Promise.race([fetchPromise, timeoutPromise]);

    if (checkStaleEpoch()) {
      return {
        ok: false,
        aborted: true,
        errorCode: 'ABORTED',
        error: 'Google Calendar verification was cancelled.'
      };
    }

    if (res.status === 401) {
      lastInvalidatedAccessToken = accessToken;
      clearInMemoryGoogleCalendarToken(false, accessToken);
      recordCalendarOAuthStage('calendar_oauth_verify_calendar_failed', {
        ok: false,
        code: 'HTTP_401',
        detail: 'Access token expired or invalid'
      });
      return {
        ok: false,
        expired: true,
        errorCode: 'HTTP_401',
        status: 401,
        error: 'Google Calendar authorization expired or is invalid. Please reconnect.'
      };
    }

    if (res.status === 403) {
      const errorPayload = await res.json().catch(() => null);
      if (checkStaleEpoch()) {
        return {
          ok: false,
          aborted: true,
          errorCode: 'ABORTED',
          error: 'Google Calendar verification was cancelled.'
        };
      }
      const classified = classifyGoogleCalendar403Error(errorPayload);
      if (classified.retryAfterClearToken) {
        lastInvalidatedAccessToken = accessToken;
      }
      clearInMemoryGoogleCalendarToken(false, accessToken);
      recordCalendarOAuthStage('calendar_oauth_verify_calendar_failed', {
        ok: false,
        code: classified.code,
        detail: classified.reason
          ? `Calendar 403 (${sanitizeDiagnosticText(classified.reason)})`
          : 'Calendar permission denied or missing calendar.events scope'
      });
      return {
        ok: false,
        permissionDenied: classified.permissionDenied,
        retryAfterClearToken: classified.retryAfterClearToken,
        errorCode: classified.code,
        status: 403,
        error: classified.error
      };
    }

    if (!res.ok) {
      recordCalendarOAuthStage('calendar_oauth_verify_calendar_failed', {
        ok: false,
        code: `HTTP_${res.status}`,
        detail: 'Primary calendar events.list verification failed'
      });
      return {
        ok: false,
        errorCode: `HTTP_${res.status}`,
        status: res.status,
        error: `Could not verify Google Calendar access (HTTP ${res.status}).`
      };
    }

    const data = await res.json().catch(() => ({}));
    if (checkStaleEpoch()) {
      return {
        ok: false,
        aborted: true,
        errorCode: 'ABORTED',
        error: 'Google Calendar verification was cancelled.'
      };
    }

    const calendarSummary =
      typeof data?.summary === 'string' && data.summary.trim() ? data.summary.trim() : undefined;
    const calendarTimeZone =
      typeof data?.timeZone === 'string' && data.timeZone.trim() ? data.timeZone.trim() : undefined;
    const calendarAccessRole =
      typeof data?.accessRole === 'string' && data.accessRole.trim() ? data.accessRole.trim() : undefined;

    if (
      calendarAccessRole &&
      calendarAccessRole !== 'owner' &&
      calendarAccessRole !== 'writer'
    ) {
      clearInMemoryGoogleCalendarToken(false, accessToken);
      recordCalendarOAuthStage('calendar_oauth_verify_calendar_failed', {
        ok: false,
        code: 'WRITE_ACCESS_DENIED',
        detail: `Calendar accessRole=${calendarAccessRole} does not permit event writes`
      });
      return {
        ok: false,
        permissionDenied: true,
        status: 403,
        error: `This Google Calendar only allows read-only access (${calendarAccessRole}). Event write access is required.`
      };
    }

    const calendarId =
      calendarSummary && calendarSummary.includes('@') ? calendarSummary : 'primary';
    const accountEmail =
      (calendarSummary && calendarSummary.includes('@') ? calendarSummary : undefined) ||
      fallbackEmail ||
      getActiveFirebaseUserEmail() ||
      undefined;

    recordCalendarOAuthStage('calendar_oauth_verify_calendar_ok', {
      ok: true,
      detail: `Verified events.list read access (role=${calendarAccessRole || 'unknown'}, tz=${calendarTimeZone || 'unknown'})`
    });

    return {
      ok: true,
      accountEmail,
      calendarId,
      calendarSummary,
      calendarTimeZone,
      calendarAccessRole
    };
  } catch (err: any) {
    if (checkStaleEpoch()) {
      return {
        ok: false,
        aborted: true,
        errorCode: 'ABORTED',
        error: 'Google Calendar verification was cancelled.'
      };
    }
    if (timedOut || err?.timedOut || err?.code === 'VERIFY_TIMEOUT') {
      // Review20 #17: a timeout proves nothing about the token —
      // never clear a working connection for it.
      recordCalendarOAuthStage('calendar_oauth_timeout', {
        ok: false,
        code: 'VERIFY_TIMEOUT',
        detail: 'Google Calendar API verification timed out'
      });
      return {
        ok: false,
        timedOut: true,
        errorCode: 'VERIFY_TIMEOUT',
        error: 'Google Calendar verification timed out. Please reconnect or try again.'
      };
    }
    recordCalendarOAuthStage('calendar_oauth_verify_calendar_failed', {
      ok: false,
      code: 'NETWORK_ERROR',
      detail: err?.message || 'Network failure verifying Calendar access'
    });
    return {
      ok: false,
      errorCode: 'NETWORK_ERROR',
      error: 'Network error while verifying Google Calendar connection. Please try again.'
    };
  } finally {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    if (controller && activeVerificationAbortController === controller) {
      activeVerificationAbortController = null;
    }
  }
}

async function finalizeVerifiedCalendarToken(params: {
  accessToken: string;
  fallbackEmail?: string;
  platform: 'android_native' | 'web';
  scopeExplicitlyVerified: boolean;
  opEpoch: number;
}): Promise<GoogleCalendarTokenResult> {
  if (params.opEpoch !== calendarAuthEpoch) {
    return {
      ok: false,
      cancelled: true,
      platform: params.platform,
      code: 'DISCONNECTED_DURING_AUTH',
      error: 'Google Calendar authorization was cancelled.'
    };
  }

  persistAndEmitConnectionMeta({
    ...currentConnectionMeta,
    status: 'verifying',
    readVerified: false,
    writeVerified: false,
    platform: params.platform,
    lastErrorCode: undefined,
    lastMessage: 'Verifying Google Calendar access...'
  });

  const verify = await verifyGoogleCalendarAuthorization(params.accessToken, params.fallbackEmail, {
    epoch: params.opEpoch
  });

  // Critical guard: if disconnect/reset/superseding auth happened while verify was in flight,
  // drop the stale verification result immediately without mutating state.
  if (params.opEpoch !== calendarAuthEpoch || verify.aborted) {
    return {
      ok: false,
      cancelled: true,
      platform: params.platform,
      code: 'DISCONNECTED_DURING_AUTH',
      error: 'Google Calendar authorization was cancelled.'
    };
  }

  if (!verify.ok) {
    const resolvedErrorCode = verify.errorCode || (verify.status ? `HTTP_${verify.status}` : 'VERIFY_FAILED');
    persistAndEmitConnectionMeta({
      ...currentConnectionMeta,
      status: verify.expired ? 'expired' : verify.permissionDenied ? 'reconnect_required' : 'error',
      scopeVerified: false,
      readVerified: false,
      writeVerified: false,
      platform: params.platform,
      lastMessage: verify.error,
      lastErrorCode: resolvedErrorCode
    });
    return {
      ok: false,
      expired: verify.expired,
      retryAfterClearToken: verify.retryAfterClearToken,
      platform: params.platform,
      error: verify.error,
      code: resolvedErrorCode
    };
  }

  inMemoryGoogleCalendarAccessToken = params.accessToken;
  // Conservative 45-minute client-side TTL (strictly under Google's 60-minute OAuth access token expiry)
  inMemoryTokenExpiresAtMs = Date.now() + 45 * 60 * 1000;
  inMemoryTokenAccountEmail = verify.accountEmail || params.fallbackEmail || null;
  lastInvalidatedAccessToken = null;

  persistAndEmitConnectionMeta({
    status: 'connected',
    accountEmail: verify.accountEmail,
    firebaseOwnerEmail: getActiveFirebaseUserEmail(),
    calendarId: verify.calendarId,
    calendarSummary: verify.calendarSummary,
    calendarTimeZone: verify.calendarTimeZone,
    calendarAccessRole: verify.calendarAccessRole,
    scopeVerified: params.scopeExplicitlyVerified,
    readVerified: true,
    writeVerified: false, // Confirmed ONLY after a real events.insert / events.patch succeeds
    platform: params.platform,
    lastVerifiedAtIso: new Date().toISOString(),
    lastErrorCode: undefined,
    lastMessage: verify.accountEmail
      ? `Connected to Google Calendar (${verify.accountEmail}).`
      : 'Connected to Google Calendar.'
  });

  return {
    ok: true,
    accessToken: params.accessToken,
    accountEmail: verify.accountEmail,
    calendarSummary: verify.calendarSummary,
    scopeVerified: params.scopeExplicitlyVerified,
    readVerified: true,
    writeVerified: false,
    platform: params.platform
  };
}

function isWebPopupCancellation(err: any): boolean {
  const code = String(err?.code || '').toLowerCase();
  return code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request';
}

function shouldFallbackToWebRedirect(err: any): boolean {
  const code = String(err?.code || '').toLowerCase();
  return (
    code === 'auth/popup-blocked' ||
    code === 'auth/operation-not-supported-in-this-environment'
  );
}

function markPendingWebCalendarRedirect(): void {
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    window.sessionStorage.setItem(
      PENDING_WEB_CALENDAR_REDIRECT_KEY,
      JSON.stringify({
        startedAtIso: new Date().toISOString(),
        returnTo: 'settings_integrations'
      })
    );
  } catch {
    // Ignore sessionStorage restrictions
  }
}

function consumePendingWebCalendarRedirectFlag(): boolean {
  if (typeof window === 'undefined' || !window.sessionStorage) return false;
  try {
    const raw = window.sessionStorage.getItem(PENDING_WEB_CALENDAR_REDIRECT_KEY);
    if (!raw) return false;
    window.sessionStorage.removeItem(PENDING_WEB_CALENDAR_REDIRECT_KEY);
    return true;
  } catch {
    return false;
  }
}

async function executeAndroidNativeCalendarOAuth(
  forcePrompt: boolean,
  options: { silentOnly?: boolean; allowStale401Retry?: boolean; opEpoch?: number } = {}
): Promise<GoogleCalendarTokenResult> {
  // STRICT SEPARATION: On Capacitor Android, NEVER invoke Firebase Web popup or redirect flows
  // (which launch /__/auth/handler in an external browser without window.opener and hang on a white screen).
  const silentOnly = Boolean(options.silentOnly);
  const allowStale401Retry = options.allowStale401Retry !== false;
  const opEpoch = calNum43((options as any).opEpoch) ?? calendarAuthEpoch; // R44

  const cancelledStaleResult = (): GoogleCalendarTokenResult => ({
    ok: false,
    cancelled: true,
    platform: 'android_native',
    code: 'DISCONNECTED_DURING_AUTH',
    error: 'Google Calendar authorization was cancelled.'
  });

  if (opEpoch !== calendarAuthEpoch) {
    return cancelledStaleResult();
  }

  // Enforce account consistency before requesting a Play Services token
  const activeFirebaseEmail = getActiveFirebaseUserEmail();
  if (activeFirebaseEmail) {
    handleFirebaseAccountIdentityChange(activeFirebaseEmail);
  }

  recordCalendarOAuthStage('calendar_oauth_android_native_invoke', {
    detail: `forcePrompt=${forcePrompt} silentOnly=${silentOnly}`
  });

  persistAndEmitConnectionMeta({
    ...currentConnectionMeta,
    status: silentOnly ? 'verifying' : 'connecting',
    readVerified: false,
    writeVerified: false,
    platform: 'android_native',
    lastErrorCode: undefined,
    lastMessage: silentOnly
      ? 'Verifying Google Calendar authorization...'
      : 'Connecting to Google Calendar...'
  });

  try {
    const staleToken =
      forcePrompt || lastInvalidatedAccessToken
        ? lastInvalidatedAccessToken || inMemoryGoogleCalendarAccessToken || undefined
        : undefined;
    const prevErrorCode = currentConnectionMeta.lastErrorCode;
    const shouldRevokeBeforeInteractiveReconnect =
      forcePrompt &&
      !silentOnly &&
      (prevErrorCode === 'INSUFFICIENT_SCOPE' ||
        prevErrorCode === 'HTTP_403' ||
        prevErrorCode === 'SCOPE_NOT_GRANTED');
    // Review20 #17: do not clear the working token before re-auth;
    // a failed re-link must not disconnect a working connection.

    if (shouldRevokeBeforeInteractiveReconnect) {
      const revokeEmail = activeFirebaseEmail || currentConnectionMeta.accountEmail || undefined;
      if (revokeEmail) {
        await withCalendarTimeout(
          invokeNativeRevokeCalendarAccess(revokeEmail, GOOGLE_CALENDAR_SCOPE).catch(() => ({
            revoked: false
          })),
          calendarAuthTimeouts.nativeCleanupMs,
          'REVOKE_TIMEOUT',
          'Native revoke timed out'
        ).catch(() => ({ revoked: false }));
      }
    }

    if (opEpoch !== calendarAuthEpoch) {
      return cancelledStaleResult();
    }

    // Prefer the connected Calendar account email when silently refreshing; fall back to active Firebase email
    const accountHint = forcePrompt
      ? undefined
      : currentConnectionMeta.accountEmail || activeFirebaseEmail || undefined;

    const nativeTimeoutMs = silentOnly
      ? calendarAuthTimeouts.silentNativeMs
      : calendarAuthTimeouts.interactiveNativeMs;

    const nativeRes = await withCalendarTimeout(
      invokeNativeGoogleCalendarAuthorize({
        accountEmail: accountHint,
        scope: GOOGLE_CALENDAR_SCOPE,
        forceAccountSelection: forcePrompt,
        silentOnly,
        staleAccessToken: staleToken
      }),
      nativeTimeoutMs,
      'AUTH_TIMEOUT',
      silentOnly
        ? 'Google Calendar verification timed out. Tap Reconnect Google Calendar to sign in again.'
        : 'Google Calendar authorization timed out. Please try again.'
    );

    // Drop late native callback if disconnect / reset / superseding auth occurred in the meantime
    if (opEpoch !== calendarAuthEpoch) {
      return cancelledStaleResult();
    }

    if (nativeRes?.resolutionRequired) {
      const msg =
        'Google Calendar authorization requires reconnection. Tap Reconnect Google Calendar to approve access.';
      recordCalendarOAuthStage('calendar_oauth_android_native_resolution_required', {
        ok: false,
        code: 'RESOLUTION_REQUIRED',
        detail: nativeRes.reason || msg
      });
      persistAndEmitConnectionMeta({
        ...currentConnectionMeta,
        status: 'reconnect_required',
        scopeVerified: false,
        readVerified: false,
        writeVerified: false,
        platform: 'android_native',
        lastMessage: msg,
        lastErrorCode: 'RESOLUTION_REQUIRED'
      });
      return {
        ok: false,
        resolutionRequired: true,
        platform: 'android_native',
        code: 'RESOLUTION_REQUIRED',
        error: msg
      };
    }

    if (nativeRes?.cancelled) {
      recordCalendarOAuthStage('calendar_oauth_android_native_cancelled', {
        ok: false,
        code: 'USER_CANCELLED',
        detail: nativeRes.reason || 'Native consent cancelled'
      });
      persistAndEmitConnectionMeta({
        ...currentConnectionMeta,
        status: 'cancelled',
        readVerified: false,
        writeVerified: false,
        platform: 'android_native',
        lastMessage: 'Google Calendar authorization was cancelled.',
        lastErrorCode: 'USER_CANCELLED'
      });
      return {
        ok: false,
        cancelled: true,
        platform: 'android_native',
        code: 'USER_CANCELLED',
        error: 'Google Calendar authorization was cancelled.'
      };
    }

    const accessToken = nativeRes?.accessToken;
    if (!accessToken) {
      recordCalendarOAuthStage('calendar_oauth_error', {
        ok: false,
        code: 'EMPTY_ACCESS_TOKEN',
        detail: 'Native authorization completed without access token'
      });
      persistAndEmitConnectionMeta({
        ...currentConnectionMeta,
        status: 'reconnect_required',
        scopeVerified: false,
        readVerified: false,
        writeVerified: false,
        platform: 'android_native',
        lastMessage: 'Google authorization completed, but no Calendar access token was returned.',
        lastErrorCode: 'EMPTY_ACCESS_TOKEN'
      });
      return {
        ok: false,
        platform: 'android_native',
        code: 'EMPTY_ACCESS_TOKEN',
        error: 'Google authorization completed, but no Calendar access token was returned.'
      };
    }

    if (boolishFlag38(nativeRes.scopeVerified) !== true) { // R40 'نعم'
      recordCalendarOAuthStage('calendar_oauth_error', {
        ok: false,
        code: 'SCOPE_NOT_GRANTED',
        detail: 'Google Calendar events write scope (calendar.events) was not granted'
      });
      persistAndEmitConnectionMeta({
        ...currentConnectionMeta,
        status: 'reconnect_required',
        scopeVerified: false,
        readVerified: false,
        writeVerified: false,
        platform: 'android_native',
        lastMessage: 'Google Calendar event write permission (calendar.events) was not granted.',
        lastErrorCode: 'SCOPE_NOT_GRANTED'
      });
      return {
        ok: false,
        platform: 'android_native',
        code: 'SCOPE_NOT_GRANTED',
        error: 'Google Calendar event write permission (calendar.events) was not granted. Please allow Calendar access and retry.'
      };
    }

    recordCalendarOAuthStage('calendar_oauth_android_native_token_received', {
      ok: true,
      detail: nativeRes.stage || 'native_authorized'
    });

    const finalized = await finalizeVerifiedCalendarToken({
      accessToken,
      fallbackEmail: nativeRes.email || activeFirebaseEmail || currentConnectionMeta.accountEmail,
      platform: 'android_native',
      scopeExplicitlyVerified: true,
      opEpoch
    });

    if (opEpoch !== calendarAuthEpoch) {
      return cancelledStaleResult();
    }

    // If Play Services returned a stale/revoked cached token (401 or 403 insufficient scope),
    // strictly await AuthorizationClient.clearToken() before attempting ONE fresh retry.
    if (!finalized.ok && (finalized.expired || finalized.retryAfterClearToken) && allowStale401Retry) {
      const clearRes = await withCalendarTimeout(
        invokeNativeClearCalendarToken(accessToken).catch(() => ({ cleared: false })),
        calendarAuthTimeouts.nativeCleanupMs,
        'CLEAR_TOKEN_TIMEOUT',
        'Native token clear timed out'
      ).catch(() => ({ cleared: false }));
      if (opEpoch !== calendarAuthEpoch) {
        return cancelledStaleResult();
      }
      if (finalized.retryAfterClearToken && !silentOnly) {
        const revokeEmail = nativeRes.email || activeFirebaseEmail || currentConnectionMeta.accountEmail || undefined;
        if (revokeEmail) {
          await withCalendarTimeout(
            invokeNativeRevokeCalendarAccess(revokeEmail, GOOGLE_CALENDAR_SCOPE).catch(() => ({
              revoked: false
            })),
            calendarAuthTimeouts.nativeCleanupMs,
            'REVOKE_TIMEOUT',
            'Native revoke timed out'
          ).catch(() => ({ revoked: false }));
        }
      }
      if (opEpoch !== calendarAuthEpoch) {
        return cancelledStaleResult();
      }
      recordCalendarOAuthStage('calendar_oauth_android_stale_token_cleared', {
        ok: boolishFlag38(clearRes?.cleared) === true, // R40 'false'
        detail: finalized.expired
          ? 'Awaited Play Services token clear after 401; retrying once'
          : 'Awaited Play Services token clear after 403 scope error; retrying once'
      });
      lastInvalidatedAccessToken = boolishFlag38(clearRes?.cleared) === true ? null : accessToken;
      return executeAndroidNativeCalendarOAuth(forcePrompt, {
        silentOnly,
        allowStale401Retry: false,
        opEpoch
      });
    }

    return finalized;
  } catch (err: any) {
    if (opEpoch !== calendarAuthEpoch) {
      return cancelledStaleResult();
    }
    const isTimeout = boolishFlag38(err?.timedOut) === true // R40 'false' || String(err?.code || '') === 'AUTH_TIMEOUT';
    if (isTimeout) {
      invokeNativeCancelCalendarAuthorization().catch(() => {});
    }
    const code = String(err?.code || (isTimeout ? 'AUTH_TIMEOUT' : 'ANDROID_CALENDAR_AUTH_ERROR'));
    const message =
      sanitizeDiagnosticText(err?.message) ||
      'Native Android Google Calendar authorization failed. Please try again.';
    recordCalendarOAuthStage(isTimeout ? 'calendar_oauth_timeout' : 'calendar_oauth_error', {
      ok: false,
      code,
      detail: message
    });
    persistAndEmitConnectionMeta({
      ...currentConnectionMeta,
      status: silentOnly ? 'reconnect_required' : 'error',
      scopeVerified: false,
      readVerified: false,
      writeVerified: false,
      platform: 'android_native',
      lastMessage: message,
      lastErrorCode: code
    });
    return {
      ok: false,
      platform: 'android_native',
      code,
      error: message
    };
  }
}

async function executeWebCalendarOAuth(
  forcePrompt: boolean,
  opEpoch: number = calendarAuthEpoch
): Promise<GoogleCalendarTokenResult> {
  const cancelledStaleResult = (): GoogleCalendarTokenResult => ({
    ok: false,
    cancelled: true,
    platform: 'web',
    code: 'DISCONNECTED_DURING_AUTH',
    error: 'Google Calendar authorization was cancelled.'
  });

  if (opEpoch !== calendarAuthEpoch) {
    return cancelledStaleResult();
  }

  recordCalendarOAuthStage('calendar_oauth_web_popup_start', {
    detail: `forcePrompt=${forcePrompt}`
  });

  // Review20 #17: keep the working token until a new one verifies.

  persistAndEmitConnectionMeta({
    ...currentConnectionMeta,
    status: 'connecting',
    readVerified: false,
    writeVerified: false,
    platform: 'web',
    lastErrorCode: undefined,
    lastMessage: 'Connecting to Google Calendar...'
  });

  try {
    let accessToken: string | undefined;
    let fallbackEmail: string | undefined = auth.currentUser?.email || undefined;

    if (webCalendarAuthTestAdapter?.popupAuthorize) {
      const adapterRes = await withCalendarTimeout(
        webCalendarAuthTestAdapter.popupAuthorize({
          forcePrompt,
          scope: GOOGLE_CALENDAR_SCOPE
        }),
        calendarAuthTimeouts.webInteractiveMs,
        'AUTH_TIMEOUT',
        'Google Calendar authorization timed out. Please try again.'
      );
      accessToken = adapterRes?.accessToken;
      fallbackEmail = adapterRes?.email || fallbackEmail;
    } else {
      const provider = new GoogleAuthProvider();
      provider.addScope(GOOGLE_CALENDAR_SCOPE);
      provider.setCustomParameters({
        prompt: forcePrompt ? 'consent select_account' : 'consent'
      });

      const runPopup = async (): Promise<UserCredential> => {
        if (auth.currentUser) {
          const hasGoogleLinked = (auth.currentUser.providerData || []).some(
            (p) => p?.providerId === 'google.com'
          );
          if (hasGoogleLinked) {
            return reauthenticateWithPopup(auth.currentUser, provider);
          }
          try {
            return await linkWithPopup(auth.currentUser, provider);
          } catch (linkErr: any) {
            if (
              linkErr?.code === 'auth/credential-already-in-use' ||
              linkErr?.code === 'auth/provider-already-linked'
            ) {
              return signInWithPopup(auth, provider);
            }
            throw linkErr;
          }
        }
        return signInWithPopup(auth, provider);
      };

      const result = await withCalendarTimeout(
        runPopup(),
        calendarAuthTimeouts.webInteractiveMs,
        'AUTH_TIMEOUT',
        'Google Calendar authorization timed out. Please try again.'
      );

      const credential = GoogleAuthProvider.credentialFromResult(result);
      accessToken = credential?.accessToken;
      fallbackEmail = result?.user?.email || fallbackEmail;
    }

    if (opEpoch !== calendarAuthEpoch) {
      return cancelledStaleResult();
    }

    if (!accessToken) {
      const msg = 'Google authorization completed, but no Calendar access token was granted.';
      recordCalendarOAuthStage('calendar_oauth_error', {
        ok: false,
        code: 'EMPTY_ACCESS_TOKEN',
        detail: msg
      });
      persistAndEmitConnectionMeta({
        ...currentConnectionMeta,
        status: 'error',
        scopeVerified: false,
        platform: 'web',
        lastMessage: msg,
        lastErrorCode: 'EMPTY_ACCESS_TOKEN'
      });
      return {
        ok: false,
        platform: 'web',
        code: 'EMPTY_ACCESS_TOKEN',
        error: msg
      };
    }

    return finalizeVerifiedCalendarToken({
      accessToken,
      fallbackEmail,
      platform: 'web',
      scopeExplicitlyVerified: false,
      opEpoch
    });
  } catch (err: any) {
    if (opEpoch !== calendarAuthEpoch) {
      return cancelledStaleResult();
    }

    if (isWebPopupCancellation(err)) {
      const msg = 'Google Calendar authorization was cancelled.';
      recordCalendarOAuthStage('calendar_oauth_error', {
        ok: false,
        code: String(err?.code || 'USER_CANCELLED'),
        detail: msg
      });
      persistAndEmitConnectionMeta({
        ...currentConnectionMeta,
        status: 'cancelled',
        readVerified: false,
        writeVerified: false,
        platform: 'web',
        lastMessage: msg,
        lastErrorCode: 'USER_CANCELLED'
      });
      return {
        ok: false,
        cancelled: true,
        platform: 'web',
        code: 'USER_CANCELLED',
        error: msg
      };
    }

    if (shouldFallbackToWebRedirect(err)) {
      recordCalendarOAuthStage('calendar_oauth_web_popup_fallback_redirect', {
        ok: true,
        code: String(err?.code || 'POPUP_BLOCKED'),
        detail: 'Falling back to Web Firebase redirect flow'
      });
      markPendingWebCalendarRedirect();
      persistAndEmitConnectionMeta({
        ...currentConnectionMeta,
        status: 'pending_redirect',
        readVerified: false,
        writeVerified: false,
        platform: 'web',
        lastMessage: 'Redirecting to Google to finish Calendar authorization...'
      });

      if (webCalendarAuthTestAdapter?.redirectAuthorize) {
        await webCalendarAuthTestAdapter.redirectAuthorize({
          forcePrompt,
          scope: GOOGLE_CALENDAR_SCOPE
        });
      } else {
        const provider = new GoogleAuthProvider();
        provider.addScope(GOOGLE_CALENDAR_SCOPE);
        provider.setCustomParameters({
          prompt: forcePrompt ? 'consent select_account' : 'consent'
        });
        if (auth.currentUser) {
          const hasGoogleLinked = (auth.currentUser.providerData || []).some(
            (p) => p?.providerId === 'google.com'
          );
          if (hasGoogleLinked) {
            await reauthenticateWithRedirect(auth.currentUser, provider);
          } else {
            await linkWithRedirect(auth.currentUser, provider);
          }
        } else {
          await signInWithRedirect(auth, provider);
        }
      }

      return {
        ok: false,
        redirected: true,
        platform: 'web',
        code: 'WEB_REDIRECT_STARTED',
        error: 'Redirecting to Google to complete Calendar authorization...'
      };
    }

    const isTimeout = boolishFlag38(err?.timedOut) === true // R40 'false' || String(err?.code || '') === 'AUTH_TIMEOUT';
    const code = String(err?.code || (isTimeout ? 'AUTH_TIMEOUT' : 'WEB_CALENDAR_AUTH_ERROR'));
    const msg =
      sanitizeDiagnosticText(err?.message) ||
      'Google Calendar authorization failed. Please try again.';
    recordCalendarOAuthStage(isTimeout ? 'calendar_oauth_timeout' : 'calendar_oauth_error', {
      ok: false,
      code,
      detail: msg
    });
    persistAndEmitConnectionMeta({
      ...currentConnectionMeta,
      status: 'error',
      scopeVerified: false,
      readVerified: false,
      writeVerified: false,
      platform: 'web',
      lastMessage: msg,
      lastErrorCode: code
    });
    return {
      ok: false,
      platform: 'web',
      code,
      error: msg
    };
  }
}

/**
 * Non-interactive startup/mount verification of Google Calendar authorization:
 * - Never treats persisted metadata as proof of a valid token.
 * - On Android Capacitor: uses `AuthorizationClient.authorize(silentOnly=true)` with strict timeout.
 *   If Play Services still holds a valid grant (`hasResolution=false`), obtains a fresh
 *   in-memory token and verifies Calendar access. If consent/re-login is required
 *   (`hasResolution=true` — e.g. revoked permissions) or verification times out, transitions cleanly
 *   to `'reconnect_required'` without showing an unsolicited popup and without falsely reporting connected.
 * - On Web: if no in-memory token exists after restart, marks `'reconnect_required'`.
 */
export async function verifyOrSilentlyReauthorizeGoogleCalendar(
  options: { forceSilentCheck?: boolean } = {}
): Promise<GoogleCalendarTokenResult> {
  const activeEmail = getActiveFirebaseUserEmail();
  if (activeEmail) {
    handleFirebaseAccountIdentityChange(activeEmail);
  }

  const existing = getInMemoryGoogleCalendarToken();
  if (existing && currentConnectionMeta.readVerified) {
    return {
      ok: true,
      accessToken: existing,
      accountEmail: inMemoryTokenAccountEmail || currentConnectionMeta.accountEmail,
      calendarSummary: currentConnectionMeta.calendarSummary,
      scopeVerified: currentConnectionMeta.scopeVerified,
      readVerified: currentConnectionMeta.readVerified,
      writeVerified: currentConnectionMeta.writeVerified,
      platform: getCurrentPlatformTag()
    };
  }

  const shouldAttempt =
    options.forceSilentCheck ||
    currentConnectionMeta.status === 'needs_verification' ||
    currentConnectionMeta.status === 'verifying';
  if (!shouldAttempt) {
    return {
      ok: false,
      platform: getCurrentPlatformTag(),
      code: 'NOT_CONNECTED',
      error: currentConnectionMeta.lastMessage || 'Google Calendar is not connected.'
    };
  }

  if (isAndroidNativePlatform()) {
    if (inFlightCalendarAuthPromise) {
      return inFlightCalendarAuthPromise;
    }
    const opEpoch = calendarAuthEpoch;
    const silentPromise = executeAndroidNativeCalendarOAuth(false, {
      silentOnly: true,
      opEpoch
    });
    inFlightCalendarAuthPromise = silentPromise;
    inFlightCalendarAuthMode = 'silent';
    try {
      return await silentPromise;
    } finally {
      if (inFlightCalendarAuthPromise === silentPromise) {
        inFlightCalendarAuthPromise = null;
        inFlightCalendarAuthMode = null;
      }
    }
  }

  const msg = 'Google Calendar session ended after reload. Tap Connect Google Calendar to re-authorize.';
  persistAndEmitConnectionMeta({
    ...currentConnectionMeta,
    status: 'reconnect_required',
    scopeVerified: false,
    readVerified: false,
    writeVerified: false,
    platform: 'web',
    lastErrorCode: 'SESSION_ENDED',
    lastMessage: msg
  });
  return {
    ok: false,
    resolutionRequired: true,
    platform: 'web',
    code: 'SESSION_ENDED',
    error: msg
  };
}

/**
 * Acquires a client-side Google Calendar OAuth access token strictly in-memory:
 * - On Capacitor Android: uses native Google Identity Services AuthorizationClient
 *   (zero external browser /__/auth/handler white screen).
 * - On Web: uses Firebase Auth GoogleAuthProvider popup with clean redirect fallback
 *   and single-shot startup `getRedirectResult` processing.
 * - Interactive calls supersede any stuck/in-flight silent verification cleanly.
 */
export async function requestGoogleCalendarAccessToken(
  forcePrompt = false
): Promise<GoogleCalendarTokenResult> {
  const activeEmail = getActiveFirebaseUserEmail();
  if (activeEmail) {
    handleFirebaseAccountIdentityChange(activeEmail);
  }

  if (!forcePrompt) {
    const existing = getInMemoryGoogleCalendarToken();
    if (existing && currentConnectionMeta.readVerified) {
      recordCalendarOAuthStage('calendar_oauth_memory_cache_hit', { ok: true });
      return {
        ok: true,
        accessToken: existing,
        accountEmail: inMemoryTokenAccountEmail || currentConnectionMeta.accountEmail,
        calendarSummary: currentConnectionMeta.calendarSummary,
        scopeVerified: currentConnectionMeta.scopeVerified,
        readVerified: currentConnectionMeta.readVerified,
        writeVerified: currentConnectionMeta.writeVerified,
        platform: getCurrentPlatformTag()
      };
    }
  }

  if (inFlightCalendarAuthPromise) {
    // Interactive connect/reconnect MUST supersede a stuck/in-flight silent verification,
    // and explicit forcePrompt reconnect must supersede any hung prior interactive attempt.
    if (inFlightCalendarAuthMode === 'silent' || forcePrompt) {
      recordCalendarOAuthStage('calendar_oauth_superseded', {
        ok: true,
        detail: `Superseding in-flight ${inFlightCalendarAuthMode || 'unknown'} auth (forcePrompt=${forcePrompt})`
      });
      calendarAuthEpoch++;
      abortActiveCalendarVerification();
      inFlightCalendarAuthPromise = null;
      inFlightCalendarAuthMode = null;
      if (isAndroidNativePlatform()) {
        await withCalendarTimeout(
          invokeNativeCancelCalendarAuthorization().catch(() => ({ cancelled: false })),
          calendarAuthTimeouts.nativeCleanupMs,
          'CANCEL_TIMEOUT',
          'Native cancel timed out'
        ).catch(() => {});
      }
    } else {
      return inFlightCalendarAuthPromise;
    }
  }

  recordCalendarOAuthStage('calendar_oauth_start', {
    detail: `forcePrompt=${forcePrompt}`
  });

  const opEpoch = calendarAuthEpoch;
  const authPromise = (async () => {
    if (isAndroidNativePlatform()) {
      return executeAndroidNativeCalendarOAuth(forcePrompt, { silentOnly: false, opEpoch });
    }
    return executeWebCalendarOAuth(forcePrompt, opEpoch);
  })();

  inFlightCalendarAuthPromise = authPromise;
  inFlightCalendarAuthMode = 'interactive';

  try {
    return await authPromise;
  } finally {
    if (inFlightCalendarAuthPromise === authPromise) {
      inFlightCalendarAuthPromise = null;
      inFlightCalendarAuthMode = null;
    }
  }
}

/**
 * Processes a pending Web Firebase Auth redirect result exactly once on app startup.
 * Strictly a no-op on Capacitor Android native platforms.
 */
export async function processPendingWebCalendarRedirectResult(): Promise<WebCalendarRedirectStartupResult> {
  if (isAndroidNativePlatform()) {
    return { handled: false, ok: false, shouldOpenIntegrations: false };
  }
  if (webRedirectProcessingPromise) {
    return webRedirectProcessingPromise;
  }

  const opEpoch = calendarAuthEpoch;
  const redirectPromise = (async (): Promise<WebCalendarRedirectStartupResult> => {
    const hadPendingCalendarRedirect = consumePendingWebCalendarRedirectFlag();
    recordCalendarOAuthStage('calendar_oauth_web_redirect_result_check', {
      detail: `hadPendingCalendarRedirect=${hadPendingCalendarRedirect}`
    });

    try {
      let accessToken: string | undefined;
      let email: string | undefined;

      if (webCalendarAuthTestAdapter?.consumeRedirectResult) {
        const res = await withCalendarTimeout(
          webCalendarAuthTestAdapter.consumeRedirectResult(),
          calendarAuthTimeouts.verifyFetchMs,
          'REDIRECT_TIMEOUT',
          'Google Calendar redirect check timed out.'
        );
        accessToken = res?.accessToken;
        email = res?.email;
      } else {
        const res = await withCalendarTimeout(
          consumeFirebaseWebRedirectResultOnce(),
          calendarAuthTimeouts.verifyFetchMs,
          'REDIRECT_TIMEOUT',
          'Google Calendar redirect check timed out.'
        );
        if (res) {
          const cred = GoogleAuthProvider.credentialFromResult(res);
          accessToken = cred?.accessToken;
          email = res.user?.email || undefined;
        }
      }

      if (opEpoch !== calendarAuthEpoch) {
        return { handled: false, ok: false, shouldOpenIntegrations: false };
      }

      if (accessToken) {
        const finalized = await finalizeVerifiedCalendarToken({
          accessToken,
          fallbackEmail: email,
          platform: 'web',
          scopeExplicitlyVerified: false,
          opEpoch
        });
        if (opEpoch !== calendarAuthEpoch) {
          return { handled: false, ok: false, shouldOpenIntegrations: false };
        }
        recordCalendarOAuthStage('calendar_oauth_web_redirect_result_processed', {
          ok: finalized.ok,
          detail: finalized.ok ? 'Redirect token verified' : finalized.error
        });
        return {
          handled: true,
          ok: finalized.ok,
          shouldOpenIntegrations: true,
          accountEmail: finalized.accountEmail,
          message: finalized.ok
            ? finalized.accountEmail
              ? `Google Calendar connected (${finalized.accountEmail}).`
              : 'Google Calendar connected.'
            : finalized.error
        };
      }

      if (hadPendingCalendarRedirect) {
        const msg = 'Google Calendar authorization did not complete. Please try again.';
        persistAndEmitConnectionMeta({
          ...currentConnectionMeta,
          status: 'cancelled',
          platform: 'web',
          lastMessage: msg,
          lastErrorCode: 'REDIRECT_INCOMPLETE'
        });
        recordCalendarOAuthStage('calendar_oauth_web_redirect_result_processed', {
          ok: false,
          code: 'REDIRECT_INCOMPLETE',
          detail: msg
        });
        return {
          handled: true,
          ok: false,
          shouldOpenIntegrations: true,
          message: msg
        };
      }

      return { handled: false, ok: false, shouldOpenIntegrations: false };
    } catch (err: any) {
      if (opEpoch !== calendarAuthEpoch) {
        return { handled: false, ok: false, shouldOpenIntegrations: false };
      }
      const cancelled = isWebPopupCancellation(err);
      const code = String(err?.code || 'WEB_REDIRECT_ERROR');
      const msg = cancelled
        ? 'Google Calendar authorization was cancelled.'
        : sanitizeDiagnosticText(err?.message) || 'Google Calendar redirect authorization failed.';
      if (hadPendingCalendarRedirect) {
        persistAndEmitConnectionMeta({
          ...currentConnectionMeta,
          status: cancelled ? 'cancelled' : 'error',
          platform: 'web',
          lastMessage: msg,
          lastErrorCode: code
        });
      }
      recordCalendarOAuthStage('calendar_oauth_error', {
        ok: false,
        code,
        detail: msg
      });
      return {
        handled: hadPendingCalendarRedirect,
        ok: false,
        shouldOpenIntegrations: hadPendingCalendarRedirect,
        message: hadPendingCalendarRedirect ? msg : undefined
      };
    }
  })();

  webRedirectProcessingPromise = redirectPromise;
  return redirectPromise;
}

/**
 * Handles Android/Capacitor deep-link callbacks targeting Calendar OAuth or Integrations
 * (e.g., `glueck://oauth/calendar/callback`, `glueck://integrations`) exactly once so
 * the app always lands on Settings -> Integrations with a clear status message.
 */
export function handleCalendarOAuthDeepLinkCallback(rawUrl: string): CalendarDeepLinkCallbackResult {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { matched: false, alreadyHandled: false, shouldOpenIntegrations: false, status: 'open_integrations' };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { matched: false, alreadyHandled: false, shouldOpenIntegrations: false, status: 'open_integrations' };
  }

  const scheme = parsed.protocol.replace(/:$/, '').toLowerCase();
  if (scheme !== 'glueck' && scheme !== 'ags19') {
    return { matched: false, alreadyHandled: false, shouldOpenIntegrations: false, status: 'open_integrations' };
  }

  const normalizedRoute = `${parsed.host}${parsed.pathname}`.replace(/\/+$/, '').toLowerCase();
  const isCalendarCallback =
    normalizedRoute === 'oauth/calendar/callback' ||
    normalizedRoute === 'oauth/google/callback' ||
    normalizedRoute === 'calendar/callback';
  const isIntegrationsRoute =
    normalizedRoute === 'integrations' || normalizedRoute === 'settings/integrations';

  if (!isCalendarCallback && !isIntegrationsRoute) {
    return { matched: false, alreadyHandled: false, shouldOpenIntegrations: false, status: 'open_integrations' };
  }

  if (isIntegrationsRoute) {
    recordCalendarOAuthStage('calendar_oauth_deeplink_callback', {
      ok: true,
      detail: 'Opened Settings -> Integrations via deep link'
    });
    return {
      matched: true,
      alreadyHandled: false,
      shouldOpenIntegrations: true,
      status: 'open_integrations'
    };
  }

  // Deduplicate callback handling using safe non-secret key (never store tokens/codes)
  const rawStatus = (parsed.searchParams.get('status') || '').toLowerCase();
  const rawError = (parsed.searchParams.get('error') || '').toLowerCase();
  // Review23 round6: dedupe keyed on state LENGTH only — every
  // genuine re-auth callback in the same session (same fixed-length
  // nonce) read as a duplicate of the first and was ignored. Hash
  // the state (never store it) so distinct callbacks differ.
  const rawState = parsed.searchParams.get('state') || '';
  let stateHash = 5381;
  for (let i = 0; i < rawState.length; i++) stateHash = ((stateHash << 5) + stateHash + rawState.charCodeAt(i)) | 0;
  const safeNonce = rawState ? `state_${rawState.length}_${stateHash}` : 'no_state';
  const dedupeKey = `${scheme}://${normalizedRoute}?status=${rawStatus}&error=${rawError}&nonce=${safeNonce}`;

  if (handledCalendarDeepLinkKeys.has(dedupeKey)) {
    recordCalendarOAuthStage('calendar_oauth_deeplink_callback', {
      ok: true,
      detail: 'Duplicate Calendar OAuth deep-link callback ignored'
    });
    return {
      matched: true,
      alreadyHandled: true,
      shouldOpenIntegrations: true,
      status: currentConnectionMeta.status === 'connected' ? 'connected' : 'open_integrations'
    };
  }
  handledCalendarDeepLinkKeys.add(dedupeKey);

  if (rawError === 'access_denied' || rawStatus === 'cancelled' || rawStatus === 'canceled') {
    const msg = 'Google Calendar authorization was cancelled.';
    persistAndEmitConnectionMeta({
      ...currentConnectionMeta,
      status: 'cancelled',
      lastMessage: msg,
      lastErrorCode: 'USER_CANCELLED'
    });
    recordCalendarOAuthStage('calendar_oauth_deeplink_callback', {
      ok: false,
      code: 'USER_CANCELLED',
      detail: msg
    });
    return {
      matched: true,
      alreadyHandled: false,
      shouldOpenIntegrations: true,
      status: 'cancelled',
      message: msg
    };
  }

  if (rawError || rawStatus === 'error') {
    const msg = `Google Calendar authorization failed (${sanitizeDiagnosticText(rawError) || 'oauth_error'}). Please try again from Settings → Integrations.`;
    persistAndEmitConnectionMeta({
      ...currentConnectionMeta,
      status: 'error',
      lastMessage: msg,
      lastErrorCode: sanitizeDiagnosticText(rawError) || 'OAUTH_CALLBACK_ERROR'
    });
    recordCalendarOAuthStage('calendar_oauth_deeplink_callback', {
      ok: false,
      code: sanitizeDiagnosticText(rawError) || 'OAUTH_CALLBACK_ERROR',
      detail: 'Calendar OAuth callback returned error'
    });
    return {
      matched: true,
      alreadyHandled: false,
      shouldOpenIntegrations: true,
      status: 'error',
      message: msg
    };
  }

  const msg = getInMemoryGoogleCalendarToken()
    ? 'Google Calendar is connected and ready to sync.'
    : 'Returned to Glück Settings → Integrations. Tap Sync Google Calendar to complete verification.';
  recordCalendarOAuthStage('calendar_oauth_deeplink_callback', {
    ok: true,
    detail: 'Handled Calendar OAuth deep-link callback cleanly'
  });
  return {
    matched: true,
    alreadyHandled: false,
    shouldOpenIntegrations: true,
    status: getInMemoryGoogleCalendarToken() ? 'connected' : 'open_integrations',
    message: msg
  };
}

// Review16: escapeIcsText/foldIcsLine come from utils/exportUtils —
// folding is by UTF-8 octets (75 max), not JS chars, so Arabic survives.

function formatIcsLocalDateTime(dateYmd: string, startTimeHm: string, addMinutes = 0): string {
  const [y, m, d] = dateYmd.split('-').map(Number);
  const [hh, mm] = startTimeHm.split(':').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, hh, mm + addMinutes, 0));
  const yy = dt.getUTCFullYear();
  const mo = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const da = String(dt.getUTCDate()).padStart(2, '0');
  const ho = String(dt.getUTCHours()).padStart(2, '0');
  const mi = String(dt.getUTCMinutes()).padStart(2, '0');
  return `${yy}${mo}${da}T${ho}${mi}00`;
}

function formatIcsUtcStamp(date: Date = new Date()): string {
  const iso = date.toISOString();
  return iso.replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

/**
 * Generates an RFC 5545 compliant `.ics` calendar file for one or more weekly sessions.
 * Uses immutable `session.calendarEventUid` (`gluck-session-{id}@glueck.app`) so re-importing
 * updates existing calendar events rather than creating duplicates.
 */
/**
 * army21 P3-6: VTIMEZONE for a non-Cairo zone, derived from Intl
 * offset transitions around the reference year (explicit observances,
 * no RRULE guessing). RFC 5545 requires a definition for every TZID
 * used; strict importers drop/shift undefined-TZID events. Returns []
 * for an unknown zone (event keeps its TZID, previous behaviour).
 */
export function buildVTimezoneLines(timeZone: string, referenceDate: Date = new Date()): string[] {
  if (timeZone === 'Africa/Cairo') return [...AFRICA_CAIRO_VTIMEZONE_LINES];
  const offsetMinutesAt = (ms: number): number => {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone, hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit'
    }).formatToParts(new Date(ms));
    const get = (t: string) => Number(parts.find((x) => x.type === t)?.value || 0);
    const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour') % 24, get('minute'), get('second'));
    return Math.round((asUtc - ms) / 60000);
  };
  const fmtOffset = (mins: number) => {
    const sign = mins < 0 ? '-' : '+';
    const abs = Math.abs(mins);
    return `${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}${String(abs % 60).padStart(2, '0')}`;
  };
  const fmtLocal = (ms: number, offsetMins: number) => {
    const d = new Date(ms + offsetMins * 60000);
    const p2 = (n: number) => String(n).padStart(2, '0');
    return `${d.getUTCFullYear()}${p2(d.getUTCMonth() + 1)}${p2(d.getUTCDate())}T${p2(d.getUTCHours())}${p2(d.getUTCMinutes())}00`;
  };
  try {
    const startYear = referenceDate.getUTCFullYear() - 1;
    const rangeStart = Date.UTC(startYear, 0, 1);
    const rangeEnd = Date.UTC(startYear + 6, 0, 1);
    const step = 6 * 60 * 60 * 1000;
    const transitions: Array<{ atMs: number; from: number; to: number }> = [];
    let prevMs = rangeStart;
    let prevOffset = offsetMinutesAt(rangeStart);
    const offsets = new Set<number>([prevOffset]);
    for (let ms = rangeStart + step; ms <= rangeEnd; ms += step) {
      const offset = offsetMinutesAt(ms);
      offsets.add(offset);
      if (offset !== prevOffset) {
        // Binary-refine the transition instant to the minute.
        let lo = prevMs; let hi = ms;
        while (hi - lo > 60000) {
          const mid = lo + Math.floor((hi - lo) / 2 / 60000) * 60000;
          if (offsetMinutesAt(mid) === prevOffset) lo = mid; else hi = mid;
        }
        transitions.push({ atMs: hi, from: prevOffset, to: offset });
        prevOffset = offset;
      }
      prevMs = ms;
    }
    const minOffset = Math.min(...offsets);
    const observance = (atMs: number, from: number, to: number): string[] => [
      to > minOffset ? 'BEGIN:DAYLIGHT' : 'BEGIN:STANDARD',
      `DTSTART:${fmtLocal(atMs, from)}`,
      `TZOFFSETFROM:${fmtOffset(from)}`,
      `TZOFFSETTO:${fmtOffset(to)}`,
      to > minOffset ? 'END:DAYLIGHT' : 'END:STANDARD'
    ];
    const initialOffset = offsetMinutesAt(rangeStart);
    return [
      'BEGIN:VTIMEZONE',
      `TZID:${timeZone}`,
      ...observance(rangeStart, initialOffset, initialOffset),
      ...transitions.flatMap((t) => observance(t.atMs, t.from, t.to)),
      'END:VTIMEZONE'
    ];
  } catch {
    return [];
  }
}

/**
 * Team29 2026-12-21: corrupt/synced session shapes must never merge,
 * move, or crash calendar sync. One normalization set shared by the
 * ICS export, the sync preview, the Google sync itself, and cleanup
 * matching, so every surface agrees on identity/day/time/zone.
 */
function cleanStoredCalendarEventId(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function cleanCalendarSessionId(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function resolveCalendarTimezone(value: unknown): string {
  const tz = typeof value === 'string' ? value.trim() : '';
  if (!tz) return DEFAULT_ZOOM_TIMEZONE;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return tz;
  } catch {
    return DEFAULT_ZOOM_TIMEZONE;
  }
}

function resolveCalendarDurationMinutes(value: unknown): number {
  // R41: Arabic/string duration read NaN -> invented 60.
  const fold41 = (x: string) => x.normalize('NFKC').replace(/[\u0660-\u0669\u06F0-\u06F9]/g,
    (d) => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660)));
  const n = typeof value === 'number' ? value
    : typeof value === 'string' && /^\d+(\.\d+)?$/.test(fold41(value.trim()))
      ? Number(fold41(value.trim())) : NaN;
  if (!Number.isFinite(n) || n <= 0) return 60;
  return Math.min(720, Math.max(15, Math.round(n)));
}

function resolveCalendarWeekday(session: GroupWeeklySession): number {
  const byNumber = normalizeWeekdayIndex(session?.weekday as any);
  if (byNumber >= 0) return byNumber;
  return normalizeWeekdayIndex(session?.weekdayName as any);
}

function normalizeCalendarStartTime(value: unknown): string {
  // Arabic-Indic / Persian digits ("٩:٣٠ م") are a real stored shape;
  // normalize24HourTime only reads ASCII digits and would have
  // invented 17:00 (now: failed validation) for a 21:30 lesson.
  const ascii = String(value ?? '')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
  return normalize24HourTime(ascii, '');
}

function cleanCalendarText(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

/** A deleted session may still own a remote event even when the
 * stored event id was lost (crash between POST and persist): any
 * status past never-synced means a remote event may exist. */
function deletedSessionMayHaveRemoteEvent(session: GroupWeeklySession): boolean {
  return Boolean(
    cleanStoredCalendarEventId(session?.googleCalendarEventId) ||
      normStatusTok(session?.calendarSyncStatus) === 'synced' ||
      normStatusTok(session?.calendarSyncStatus) === 'needs_update' ||
      normStatusTok(session?.calendarSyncStatus) === 'error'
  );
}

export function generateSessionsIcsContent(
  sessions: GroupWeeklySession[],
  options: { calendarName?: string; referenceDate?: Date } = {}
): string {
  // Team29: a session without a usable id/day/time/title cannot be
  // exported honestly — id-less sessions shared one UID and merged
  // on import, an invalid time was invented as 17:00, and a numeric
  // locationAddress crashed the whole export. Skip only those.
  const activeSessions = (sessions || []).filter(
    (s) =>
      s &&
      !isDeletedRecord(s) &&
      cleanCalendarSessionId(s.id) &&
      resolveCalendarWeekday(s) >= 0 &&
      normalizeCalendarStartTime(s.startTime) &&
      cleanCalendarText(s.standardizedTitle)
  );
  const calName = escapeIcsText(typeof options.calendarName === 'string' && options.calendarName ? options.calendarName : 'Glück Weekly Zoom Sessions');
  // Review23 round6: an invalid referenceDate threw RangeError from
  // toISOString and killed the whole export.
  const refDate = options.referenceDate && Number.isFinite(options.referenceDate.getTime())
    ? options.referenceDate : new Date();
  const dtStamp = formatIcsUtcStamp(refDate);

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Glueck//Zoom Session Manager v2//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    foldIcsLine(`X-WR-CALNAME:${calName}`),
    // army21 P3-6: one VTIMEZONE per distinct session timezone —
    // non-Cairo TZIDs were previously undefined in the file.
    ...[...new Set(activeSessions.map((s) => resolveCalendarTimezone(s.timezone)))]
      .flatMap((tz) => buildVTimezoneLines(tz, refDate))
  ];

  const seenIcsUids = new Set<string>();
  for (const s of activeSessions) {
    // Review23 round6: CR/LF in a synced UID/join URL injected raw
    // ICS lines (fake events/properties) into the exported file;
    // duplicate session rows exported the same UID twice.
    // Review23 R22: UID went out with only CR/LF stripped — U+2028/
    // U+2029/NEL (line breaks to strict parsers, R17's escapeIcsText
    // fix) and unescaped ; , \\ in a synced calendarEventUid could
    // inject properties / corrupt the TEXT value. Escape like every
    // other TEXT field; normal gluck-session UIDs are unchanged.
    const uid = escapeIcsText(
      cleanCalendarText(s.calendarEventUid) || generateStableCalendarUid(cleanCalendarSessionId(s.id))
    ).trim();
    // Round24: duplicate rows of the SAME session id with variant
    // UID spellings exported the lesson twice (dedupe was UID-only).
    const sessionIdKey = cleanCalendarSessionId(s.id);
    if (!uid || seenIcsUids.has(uid) || seenIcsUids.has(`session:${sessionIdKey}`)) continue;
    seenIcsUids.add(uid);
    seenIcsUids.add(`session:${sessionIdKey}`);
    const tz = resolveCalendarTimezone(s.timezone);
    const weekday = resolveCalendarWeekday(s);
    // Team E 2026-12-21: normalize like every other consumer — a raw
    // "9:30 PM" / "٩:٣٠ م"-style stored startTime made formatIcsLocalDateTime
    // emit NaN DTSTART/DTEND and the whole .ics import failed.
    const startHm = normalizeCalendarStartTime(s.startTime);
    const { dateYmd } = computeSessionSeriesStartWallTime({
      weekday, startTime: startHm, timezone: tz, recurrence: s.recurrence, createdAt: (s as any).createdAt
    });
    const duration = resolveCalendarDurationMinutes(s.durationMinutes);
    const dtStart = formatIcsLocalDateTime(dateYmd, startHm, 0);
    const dtEnd = formatIcsLocalDateTime(dateYmd, startHm, duration);
    const byDay = toRRuleByDay(weekday);
    const interval = isBiweeklyTok(s.recurrence) ? 2 : 1;
    // Round24: synced ' Offline ' spelling exported Zoom link+passcode.
    const isOffline = isOfflineWeeklySession(s);
    // Round9: the raw stored join URL entered LOCATION/URL/DESCRIPTION
    // verbatim — a synced evil-host or zak-carrying link was exported
    // into the .ics. Only the canonical Zoom join URL is exported.
    const joinUrl = isOffline ? ''
      : normalizeCanonicalZoomJoinUrl(cleanCalendarText(s.zoomJoinUrl)).canonicalUrl || '';
    const locationAddress = isOffline ? cleanCalendarText(s.locationAddress) : '';
    const title = cleanCalendarText(s.standardizedTitle);

    const descriptionLines = isOffline
      ? [
          `Glück Weekly In-Person Session`,
          `Group: ${cleanCalendarText(s.groupNameSnapshot)}`,
          `Session ID: ${cleanCalendarText(s.sessionCode)}`,
          `Standardized Title: ${title}`,
          locationAddress ? `Location: ${locationAddress}` : 'Location: In-Person',
          `Timezone: ${tz}`
        ].filter(Boolean)
      : [
          `Group: ${cleanCalendarText(s.groupNameSnapshot)}`,
          `Session ID: ${cleanCalendarText(s.sessionCode)}`,
          `Standardized Title: ${title}`,
          joinUrl ? `Zoom Link: ${joinUrl}` : 'Zoom Link: Pending sync',
          cleanCalendarText(s.zoomMeetingId) ? `Zoom Meeting ID: ${cleanCalendarText(s.zoomMeetingId)}` : '',
          cleanCalendarText(s.zoomPasscode) ? `Passcode: ${cleanCalendarText(s.zoomPasscode)}` : '',
          `Timezone: ${tz}`
        ].filter(Boolean);

    lines.push('BEGIN:VEVENT');
    lines.push(foldIcsLine(`UID:${uid}`));
    lines.push(`DTSTAMP:${dtStamp}`);
    lines.push(foldIcsLine(`SUMMARY:${escapeIcsText(title)}`));
    // Review23 R22: Intl accepts offset zones ("+02:00"); unquoted in
    // a parameter, its colon ended the param and broke DTSTART.
    // RFC 5545: param values containing : ; , must be quoted.
    const tzidParam = /[:;,]/.test(tz) ? `"${tz}"` : tz;
    lines.push(foldIcsLine(`DTSTART;TZID=${tzidParam}:${dtStart}`));
    lines.push(foldIcsLine(`DTEND;TZID=${tzidParam}:${dtEnd}`));
    lines.push(`RRULE:FREQ=WEEKLY;INTERVAL=${interval};BYDAY=${byDay}`);
    if (isOffline && locationAddress) {
      lines.push(foldIcsLine(`LOCATION:${escapeIcsText(locationAddress)}`));
    } else if (joinUrl) {
      lines.push(foldIcsLine(`LOCATION:${escapeIcsText(joinUrl)}`));
      lines.push(foldIcsLine(`URL:${joinUrl}`));
    }
    lines.push(foldIcsLine(`DESCRIPTION:${escapeIcsText(descriptionLines.join('\n'))}`));
    // Broad-build #5 sibling: NaN updatedAt/version must not emit SEQUENCE:NaN.
    // R41: ISO/Arabic updatedAt + Arabic version read 0 — calendar
    // clients kept the stale event (SEQUENCE never advanced).
    const seqStampIso = metaStampIso39((s as any).updatedAt);
    const seqUpdatedAt = seqStampIso ? Date.parse(seqStampIso) : 0;
    const seqVersionRaw = (s as any).version;
    const seqVersion = typeof seqVersionRaw === 'number' ? seqVersionRaw
      : typeof seqVersionRaw === 'string'
        && /^\d+(\.\d+)?$/.test(seqVersionRaw.normalize('NFKC')
          .replace(/[\u0660-\u0669\u06F0-\u06F9]/g,
            (d) => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660))).trim())
        ? Number(seqVersionRaw.normalize('NFKC')
          .replace(/[\u0660-\u0669\u06F0-\u06F9]/g,
            (d) => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660))).trim())
        : 1;
    // Review23 round6: fractional version emitted SEQUENCE:0.5 and a
    // huge updatedAt overflowed the RFC 5545 integer range.
    lines.push(`SEQUENCE:${Math.min(2147483647, Math.max(Number.isFinite(seqUpdatedAt) ? Math.floor(seqUpdatedAt / 1000) : 0, Number.isFinite(seqVersion) ? Math.floor(seqVersion) - 1 : 0, 0))}`);
    lines.push('STATUS:CONFIRMED');
    lines.push('BEGIN:VALARM');
    lines.push('ACTION:DISPLAY');
    lines.push(foldIcsLine(`DESCRIPTION:Upcoming class: ${escapeIcsText(title)}`));
    lines.push('TRIGGER:-PT15M');
    lines.push('END:VALARM');
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

export function downloadSessionsIcsFile(
  sessions: GroupWeeklySession[],
  filename = 'glueck_zoom_schedule.ics'
): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  const icsContent = generateSessionsIcsContent(sessions);
  const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.ics') ? filename : `${filename}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

/**
 * Builds an explicit preview of Google Calendar mutations BEFORE calling write endpoints.
 */
export function buildGoogleCalendarSyncPreview(
  sessions: GroupWeeklySession[],
  options: {
    forceUpdateSynced?: boolean;
    includeDeletedCleanup?: boolean;
  } = {}
): {
  items: CalendarSyncPreviewItem[];
  createCount: number;
  updateCount: number;
  deleteCount: number;
  skipSyncedCount: number;
} {
  const forceUpdateSynced = Boolean(options.forceUpdateSynced);
  const includeDeletedCleanup = Boolean(options.includeDeletedCleanup);

  const active = (sessions || []).filter((s) => s && !isDeletedRecord(s));
  // Team29: whitespace-only stored ids read as synced forever, and a
  // deleted copy sharing an active session's id/event must never
  // preview (or perform) deleting the live event.
  const activeSessionIds = new Set(active.map((s) => cleanCalendarSessionId(s.id)).filter(Boolean));
  const activeStoredEventIds = new Set(
    active.map((s) => cleanStoredCalendarEventId(s.googleCalendarEventId)).filter(Boolean) as string[]
  );
  const toPreviewItem = (
    s: GroupWeeklySession,
    action: CalendarSyncPreviewItem['action']
  ): CalendarSyncPreviewItem => ({
    sessionId: s.id,
    sessionCode: s.sessionCode,
    standardizedTitle: s.standardizedTitle,
    calendarEventUid:
      cleanCalendarText(s.calendarEventUid) || generateStableCalendarUid(cleanCalendarSessionId(s.id)),
    deterministicGoogleEventId: deriveDeterministicGoogleEventId(cleanCalendarSessionId(s.id)),
    googleCalendarEventId: cleanStoredCalendarEventId(s.googleCalendarEventId),
    googleCalendarIcalUid: s.googleCalendarIcalUid,
    weekdayName: s.weekdayName,
    startTime: s.startTime,
    durationMinutes: resolveCalendarDurationMinutes(s.durationMinutes),
    timezone: resolveCalendarTimezone(s.timezone),
    recurrence: s.recurrence,
    sessionMode: isOfflineWeeklySession(s) ? 'offline' : 'online',
    locationAddress: s.locationAddress,
    zoomJoinUrl: s.zoomJoinUrl,
    action
  });
  const activeItems: CalendarSyncPreviewItem[] = active.map((s) => {
    let action: CalendarSyncPreviewItem['action'] = 'create';
    if (cleanStoredCalendarEventId(s.googleCalendarEventId)) {
      action = normStatusTok(s.calendarSyncStatus) === 'synced' && !forceUpdateSynced ? 'skip_synced' : 'update';
    }
    return toPreviewItem(s, action);
  });

  const deleteItems: CalendarSyncPreviewItem[] = includeDeletedCleanup
    ? (sessions || [])
        .filter(
          (s) =>
            s &&
            isDeletedRecord(s) &&
            cleanCalendarSessionId(s.id) &&
            !activeSessionIds.has(cleanCalendarSessionId(s.id)) &&
            deletedSessionMayHaveRemoteEvent(s) &&
            !(
              cleanStoredCalendarEventId(s.googleCalendarEventId) &&
              activeStoredEventIds.has(cleanStoredCalendarEventId(s.googleCalendarEventId)!)
            )
        )
        .map((s) => toPreviewItem(s, 'delete'))
    : [];

  const items = [...activeItems, ...deleteItems];

  return {
    items,
    createCount: items.filter((i) => i.action === 'create').length,
    updateCount: items.filter((i) => i.action === 'update').length,
    deleteCount: items.filter((i) => i.action === 'delete').length,
    skipSyncedCount: items.filter((i) => i.action === 'skip_synced').length
  };
}

function addMinutesToIsoWallClock(startIsoLocal: string, minutes: number): string {
  const [datePart, timePart] = startIsoLocal.split('T');
  const [y, m, d] = datePart.split('-').map(Number);
  const [hh, mm] = timePart.split(':').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, hh, mm + minutes, 0));
  const yy = dt.getUTCFullYear();
  const mo = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const da = String(dt.getUTCDate()).padStart(2, '0');
  const ho = String(dt.getUTCHours()).padStart(2, '0');
  const mi = String(dt.getUTCMinutes()).padStart(2, '0');
  return `${yy}-${mo}-${da}T${ho}:${mi}:00`;
}

function isTransient403RateLimit(classified: ReturnType<typeof classifyGoogleCalendar403Error>): boolean {
  return (
    classified.code === 'CALENDAR_QUOTA_EXCEEDED' &&
    (classified.reason === 'rateLimitExceeded' || classified.reason === 'userRateLimitExceeded')
  );
}

async function fetchCalendarWithRetry(params: {
  fetchFn: CalendarFetchFn;
  url: string;
  init: RequestInit;
  maxRetries?: number;
  baseDelayMs?: number;
}): Promise<{ res: Response; classified403?: ReturnType<typeof classifyGoogleCalendar403Error> }> {
  // Team29: NaN bounds silently disabled retries/pagination guards.
  const maxRetries44 = calNum43((params as any).maxRetries); // R44 string/Arabic, bool->default
  const maxRetries = maxRetries44 !== null
    ? Math.max(0, Math.min(4, Math.floor(maxRetries44)))
    : 3;
  const baseDelay44 = calNum43((params as any).baseDelayMs); // R44
  const baseDelayMs =
    baseDelay44 !== null
      ? Math.max(0, baseDelay44)
      : customCalendarFetchForTesting
      ? 0
      : 450;

  const method = String(params.init?.method || 'GET').toUpperCase();
  const isIdempotentMethod = method === 'GET' || method === 'HEAD' || method === 'PATCH' || method === 'DELETE';

  let attempt = 0;
  while (true) {
    let res: Response;
    try {
      res = await fetchCalendarWithTimeout(params.fetchFn, params.url, params.init);
    } catch (err) {
      if (isIdempotentMethod && attempt < maxRetries) {
        attempt++;
        if (baseDelayMs > 0) await sleepCalendarMs(baseDelayMs * attempt);
        continue;
      }
      throw err;
    }

    if (res.status === 403) {
      const payload = await res
        .clone()
        .json()
        .catch(() => null);
      const classified403 = classifyGoogleCalendar403Error(payload);
      if (isTransient403RateLimit(classified403) && attempt < maxRetries) {
        attempt++;
        const retryAfterHeader = res.headers?.get?.('Retry-After');
        const retryAfterMs = Math.min(4000, parseCalendarRetryAfterMs43(retryAfterHeader)); // R43
        const waitMs = Math.max(retryAfterMs, baseDelayMs * attempt);
        if (waitMs > 0) await sleepCalendarMs(waitMs);
        continue;
      }
      return { res, classified403 };
    }

    if ((res.status === 429 || res.status >= 500) && attempt < maxRetries) {
      attempt++;
      const retryAfterHeader = res.headers?.get?.('Retry-After');
      const retryAfterMs = Math.min(4000, parseCalendarRetryAfterMs43(retryAfterHeader)); // R43
      const waitMs = Math.max(retryAfterMs, baseDelayMs * attempt);
      if (waitMs > 0) await sleepCalendarMs(waitMs);
      continue;
    }

    return { res };
  }
}

async function resolveExistingGoogleEventId(params: {
  fetchFn: CalendarFetchFn;
  calendarId: string;
  accessToken: string;
  deterministicEventId: string;
  sessionId: string;
  retryDelayMs?: number;
}): Promise<{
  eventId?: string;
  iCalUID?: string;
  /** Review20 #12: other events carrying the same gluckSessionId. */
  duplicateEventIds?: string[];
  authExpired?: boolean;
  classified403?: ReturnType<typeof classifyGoogleCalendar403Error>;
}> {
  const headers = {
    Authorization: `Bearer ${params.accessToken}`,
    Accept: 'application/json'
  };

  // 1. Direct lookup using deterministic Google Calendar event.id (zero scanning of unrelated events)
  const directUrl = `https://www.googleapis.com/calendar/v3/calendars/${params.calendarId}/events/${encodeURIComponent(params.deterministicEventId)}`;
  const { res: directRes, classified403: direct403 } = await fetchCalendarWithRetry({
    fetchFn: params.fetchFn,
    url: directUrl,
    init: { method: 'GET', headers },
    baseDelayMs: params.retryDelayMs
  });
  if (directRes.status === 401) {
    return { authExpired: true };
  }
  if (directRes.status === 403 && direct403) {
    return { classified403: direct403 };
  }
  let cancelledDeterministic: { eventId: string; iCalUID?: string } | undefined;
  let activeDeterministic: { eventId: string; iCalUID?: string } | undefined;
  if (directRes.ok) {
    const evt = await directRes.json();
    const ownerSessionId = evt?.extendedProperties?.private?.gluckSessionId;
    if (evt?.id && (!ownerSessionId || ownerSessionId === params.sessionId)) {
      if (evt.status === 'cancelled') {
        // Review20 #12: a cancelled deterministic event must not
        // shadow an active duplicate; keep it as last resort.
        cancelledDeterministic = {
          eventId: String(evt.id),
          iCalUID: typeof evt.iCalUID === 'string' ? evt.iCalUID : undefined
        };
      } else {
        // army21 P3-3: do NOT return yet — duplicates carrying the
        // same gluckSessionId must still be found by the property
        // lookup below and reported for cleanup.
        activeDeterministic = {
          eventId: String(evt.id),
          iCalUID: typeof evt.iCalUID === 'string' ? evt.iCalUID : undefined
        };
      }
    }
  }

  // 2. Fallback lookup via privateExtendedProperty, paginated
  // (Review20 #12: first-of-10 could be cancelled/duplicate and the
  // rest were never cleaned).
  const propFilter = encodeURIComponent(`gluckSessionId=${params.sessionId}`);
  const matches: any[] = [];
  const seenMatchIds = new Set<string>();
  const seenPageTokens = new Set<string>();
  let pageToken = '';
  for (let page = 0; page < 20; page++) {
    const propUrl = `https://www.googleapis.com/calendar/v3/calendars/${params.calendarId}/events?privateExtendedProperty=${propFilter}&showDeleted=true&maxResults=250${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`;
    const { res: propRes, classified403: prop403 } = await fetchCalendarWithRetry({
      fetchFn: params.fetchFn,
      url: propUrl,
      init: { method: 'GET', headers },
      baseDelayMs: params.retryDelayMs
    });
    if (propRes.status === 401) return { authExpired: true };
    if (propRes.status === 403 && prop403) return { classified403: prop403 };
    if (!propRes.ok) break;
    const json = await propRes.json();
    const items = Array.isArray(json?.items) ? json.items : [];
    for (const item of items) {
      // Team29: a repeating page token re-listed the same events 20x
      // and duplicate cleanup then DELETEd the same id 20 times.
      if (
        item?.id &&
        !seenMatchIds.has(String(item.id)) &&
        item.extendedProperties?.private?.gluckSessionId === params.sessionId
      ) {
        seenMatchIds.add(String(item.id));
        matches.push(item);
      }
    }
    pageToken = typeof json?.nextPageToken === 'string' ? json.nextPageToken.trim() : '';
    if (!pageToken || seenPageTokens.has(pageToken)) break;
    seenPageTokens.add(pageToken);
  }
  if (matches.length > 0) {
    const active = matches.filter((m) => m.status !== 'cancelled');
    // An active deterministic event beats a pool of only-cancelled
    // duplicates (patching a cancelled event + deleting the live one
    // would be exactly backwards).
    if (activeDeterministic && active.length === 0) {
      return {
        eventId: activeDeterministic.eventId,
        iCalUID: activeDeterministic.iCalUID,
        duplicateEventIds: matches.map((m) => String(m.id)).filter((id) => id !== activeDeterministic!.eventId)
      };
    }
    const pool = active.length > 0 ? active : matches;
    const chosen = pool.find((m) => String(m.id) === params.deterministicEventId) || pool[0];
    // (chosen may be a duplicate while the deterministic event is the
    // active one missing from the property list — then it is a
    // duplicate to clean, handled by callers via duplicateEventIds.)
    return {
      eventId: String(chosen.id),
      iCalUID: typeof chosen.iCalUID === 'string' ? chosen.iCalUID : undefined,
      duplicateEventIds: [
        ...matches.map((m) => String(m.id)),
        ...(activeDeterministic && !matches.some((m) => String(m.id) === activeDeterministic!.eventId)
          ? [activeDeterministic.eventId]
          : [])
      ].filter((id) => id !== String(chosen.id))
    };
  }
  if (activeDeterministic) return activeDeterministic;
  if (cancelledDeterministic) return cancelledDeterministic;

  return {};
}

/**
 * Syncs weekly sessions to Google Calendar v3 using a deterministic, valid `event.id` (`^[a-v0-9]{5,1024}$`)
 * and `privateExtendedProperty=gluckSessionId=...` lookups—never assigning custom `iCalUID` on `events.insert`
 * and never patching/deleting unrelated user Calendar events.
 * Stores returned Google `event.id` and Google `iCalUID` separately from Glück's immutable `calendarEventUid`.
 */
/**
 * army21 calendar unchanged-check: an existing Google series is
 * "unchanged" (PATCH may omit start/end/recurrence and keep the
 * original DTSTART + past exceptions) only when weekday, wall time,
 * recurrence interval/BYDAY, TIMEZONE and biweekly PHASE all match.
 * The old check ignored timezone and phase: flipping biweekly_a<->b
 * or changing the session zone left the series on the wrong weeks /
 * in the old zone forever while sync reported success.
 */
export function isCalendarSeriesUnchanged(args: {
  existing: any;
  weekday: number;
  startTime: string;
  interval: number;
  byDay: string;
  timezone: string;
  desiredStartIsoLocal: string;
}): boolean {
  const existing = args.existing;
  const rawStart = String(existing?.start?.dateTime || '');
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(rawStart);
  if (!m) return false;
  // Team29: a series starting at :45 seconds is not the HH:mm series;
  // omitting start from the PATCH would keep it off-minute forever.
  if (m[6] && m[6] !== '00') return false;
  const existingTz = String(existing?.start?.timeZone || '').trim();
  if (!existingTz || existingTz !== args.timezone) return false;
  const recLines: string[] = Array.isArray(existing?.recurrence) ? existing.recurrence : [];
  // army21 P2-2 remainder: an existing RRULE carrying UNTIL=/COUNT=
  // is a series that ENDS in Google — omitting recurrence from the
  // PATCH would report synced while no future occurrences exist.
  // Such a series is never "unchanged"; the PATCH must re-send the
  // open-ended recurrence. FREQ must be WEEKLY too.
  // Review21: exactly one RRULE and an exact BYDAY token — the old
  // substring check passed BYDAY=MO,TU (extra day) as unchanged, and
  // a second RRULE line survived the omitted-recurrence PATCH.
  // Team29: RFC 5545 defaults — INTERVAL absent means 1 and BYDAY
  // absent means the DTSTART weekday (verified below); treating
  // either as changed re-anchored the series on every sync and
  // resurrected deleted/moved past occurrences. Case-insensitive:
  // imported series may carry a lowercase rrule.
  const rruleLines = recLines.filter((r) => /^RRULE:/i.test(r));
  const recMatch =
    rruleLines.length === 1 &&
    // CrossC: an RDATE line adds extra occurrences the omitted-recurrence
    // PATCH would keep — that series is not unchanged either.
    !recLines.some((r) => /^RDATE[;:]/i.test(r)) &&
    rruleLines.some((rawRule) => {
      const r = rawRule.toUpperCase();
      const intervalMatch = /(?:^|[;:])INTERVAL=(\d+)(?:;|$)/.exec(r);
      const byDayMatch = /(?:^|[;:])BYDAY=([^;]+)(?:;|$)/.exec(r);
      return (
        /(?:^|[;:])FREQ=WEEKLY(?:;|$)/.test(r) &&
        (intervalMatch ? Number(intervalMatch[1]) === args.interval : args.interval === 1) &&
        (byDayMatch ? byDayMatch[1] === args.byDay : true) &&
        !/(?:^|[;:])UNTIL=/.test(r) &&
        !/(?:^|[;:])COUNT=/.test(r) &&
        // CrossC: BYHOUR/BYMINUTE/BYSETPOS/... move or multiply the
        // occurrences even with the right DTSTART/BYDAY.
        !/(?:^|[;:])BY(HOUR|MINUTE|SECOND|SETPOS|MONTH|MONTHDAY|YEARDAY|WEEKNO|EASTER)=/.test(r)
      );
    });
  if (!recMatch) return false;
  const weekday = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12)).getUTCDay();
  const timeHm = `${m[4]}:${m[5]}`;
  // Team29: a stored 12h startTime ("9:30 PM") never equalled the
  // remote HH:mm, so every sync re-anchored the series.
  const sessionTime = normalizeCalendarStartTime(args.startTime);
  if (!sessionTime || weekday !== args.weekday || timeHm !== sessionTime) return false;
  if (args.interval > 1) {
    // Phase: existing DTSTART and the desired future anchor must lie
    // on the same interval-week lattice.
    const dm = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(args.desiredStartIsoLocal || ''));
    if (!dm) return false;
    const existingDay = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    const desiredDay = Date.UTC(Number(dm[1]), Number(dm[2]) - 1, Number(dm[3]));
    const diffDays = Math.round((desiredDay - existingDay) / 86400000);
    if (((diffDays % (args.interval * 7)) + args.interval * 7) % (args.interval * 7) !== 0) {
      return false;
    }
  }
  return true;
}

export async function syncSessionsToGoogleCalendar(params: {
  allSessions: GroupWeeklySession[];
  targetSessionIds?: Set<string>;
  accessToken: string;
  calendarId?: string;
  forceUpdateSynced?: boolean;
  removeDeletedSessions?: boolean;
  referenceDate?: Date;
  retryDelayMs?: number;
  onProgress?: (completed: number, total: number, title: string) => void;
}): Promise<CalendarSyncResult> {
  const fetchFn = (...args: Parameters<typeof fetch>) => (customCalendarFetchForTesting || fetch)(...args);
  const calendarId = encodeURIComponent(params.calendarId || 'primary');
  const workingSessions = [...(params.allSessions || [])];

  // Team29: identity guards shared by targets and deleted cleanup.
  // A deleted copy of a still-active session id, or a deleted record
  // pointing at an active session's event, must never delete the
  // live event; a stored event id shared by two active sessions is
  // trusted for neither (lookup re-derives each session's own event).
  const activeSessions = workingSessions.filter((s) => s && !isDeletedRecord(s));
  const activeSessionIds = new Set(activeSessions.map((s) => cleanCalendarSessionId(s.id)).filter(Boolean));
  const activeStoredEventIds = new Set(
    activeSessions.map((s) => cleanStoredCalendarEventId(s.googleCalendarEventId)).filter(Boolean) as string[]
  );
  const storedEventIdUseCount = new Map<string, number>();
  for (const s of activeSessions) {
    const storedId = cleanStoredCalendarEventId(s.googleCalendarEventId);
    if (storedId) storedEventIdUseCount.set(storedId, (storedEventIdUseCount.get(storedId) || 0) + 1);
  }

  const targets = workingSessions.filter((s) => {
    if (!s || isDeletedRecord(s)) return false;
    if (params.targetSessionIds && !params.targetSessionIds.has(s.id)) return false;
    if (
      !params.forceUpdateSynced &&
      cleanStoredCalendarEventId(s.googleCalendarEventId) &&
      normStatusTok(s.calendarSyncStatus) === 'synced'
    ) {
      return false;
    }
    return true;
  });

  // Clean up remote Google Calendar events for soft-deleted/archived
  // Glück sessions. Team29: also when the stored event id was lost
  // after a successful create (status past never-synced) — the
  // deterministic/property lookup in the delete loop finds it.
  const removeDeleted44 = boolishFlag38((params as any).removeDeletedSessions); // R44 'false' deleted anyway
  const shouldRemoveDeleted =
    removeDeleted44 !== undefined ? removeDeleted44 : !params.targetSessionIds;

  const deletedTargets = shouldRemoveDeleted
    ? workingSessions.filter((s) => {
        if (!s || !isDeletedRecord(s) || !cleanCalendarSessionId(s.id)) return false;
        if (activeSessionIds.has(cleanCalendarSessionId(s.id))) return false;
        if (!deletedSessionMayHaveRemoteEvent(s)) return false;
        const storedId = cleanStoredCalendarEventId(s.googleCalendarEventId);
        if (storedId && activeStoredEventIds.has(storedId)) return false;
        if (params.targetSessionIds && !params.targetSessionIds.has(s.id)) return false;
        return true;
      })
    : [];

  const totalWorkItems = targets.length + deletedTargets.length;
  let completedWorkItems = 0;

  let createdCount = 0;
  let updatedCount = 0;
  let deletedCount = 0;
  // Review20 #29: skipped = in-scope sessions skipped as already
  // synced only; out-of-scope sessions are not "skipped" work.
  const alreadySyncedCount = workingSessions.filter((s) =>
    s && !isDeletedRecord(s) &&
    (!params.targetSessionIds || params.targetSessionIds.has(s.id)) &&
    !params.forceUpdateSynced &&
    cleanStoredCalendarEventId(s.googleCalendarEventId) &&
    normStatusTok(s.calendarSyncStatus) === 'synced'
  ).length;
  let skippedCount = alreadySyncedCount;
  let failedCount = 0;
  // Team29: a targeted id that does not exist is a failure, never a
  // silent success (Boody reported "synced" for a missing session).
  const missingTargetIds = params.targetSessionIds
    ? [...params.targetSessionIds].filter(
        (id) => !workingSessions.some((s) => s && s.id === id)
      )
    : [];
  let authExpired = false;
  let scopeInsufficient = false;
  let rateLimited = false;
  let fatalErrorCode: string | undefined;
  const errors: Array<{ sessionId: string; title: string; error: string; status?: number; code?: string }> = [];
  for (const missingId of missingTargetIds) {
    failedCount++;
    errors.push({
      sessionId: missingId,
      title: missingId,
      error: 'Session not found; nothing was synced to Google Calendar.',
      code: 'SESSION_NOT_FOUND'
    });
  }

  const throwClassified403 = (classified: ReturnType<typeof classifyGoogleCalendar403Error>) => {
    throw Object.assign(new Error(classified.error), {
      status: 403,
      classified403: classified
    });
  };

  const seenTargetSessionIds = new Set<string>();
  for (let i = 0; i < targets.length; i++) {
    const session = targets[i];
    params.onProgress?.(completedWorkItems, totalWorkItems, cleanCalendarText(session.standardizedTitle));

    // Gentle pacing between rapid multi-session writes to stay comfortably below Google per-second burst quotas
    if (i > 0 && !customCalendarFetchForTesting) {
      await sleepCalendarMs(120);
    }

    // Team29: validate identity/schedule before any remote call.
    // Id-less sessions merged into one deterministic event, a string
    // weekday anchored Monday with a Wednesday BYDAY, an invalid
    // time was invented as 17:00, a duplicate id ping-ponged the
    // same event between two records, and a numeric locationAddress
    // crashed the whole sync. Fail only the corrupt session.
    const sessionId = cleanCalendarSessionId(session.id);
    const weekday = resolveCalendarWeekday(session);
    const startTimeHm = normalizeCalendarStartTime(session.startTime);
    const sessionTitle = cleanCalendarText(session.standardizedTitle);
    const validationError = !sessionId
      ? 'Session has no id; refusing to sync it into a shared Google Calendar event.'
      : seenTargetSessionIds.has(sessionId)
        ? 'Duplicate session id; refusing to sync the same Google Calendar event twice.'
        : weekday < 0
          ? 'Session weekday is invalid; refusing to guess a day for Google Calendar.'
          : !startTimeHm
            ? 'Session start time is invalid; refusing to invent a time for Google Calendar.'
            : !sessionTitle
              ? 'Session title is missing; refusing to create a blank Google Calendar event.'
              : '';
    if (sessionId) seenTargetSessionIds.add(sessionId);
    if (validationError) {
      failedCount++;
      completedWorkItems++;
      errors.push({
        sessionId: sessionId || String(session.id ?? ''),
        title: sessionTitle || sessionId || 'Session',
        error: validationError,
        code: 'INVALID_SESSION'
      });
      const failIdx = workingSessions.indexOf(session);
      if (failIdx >= 0) {
        workingSessions[failIdx] = {
          ...workingSessions[failIdx],
          calendarSyncStatus: 'error',
          calendarSyncError: validationError,
          updatedAt: Date.now()
        };
      }
      continue;
    }

    const uid = cleanCalendarText(session.calendarEventUid) || generateStableCalendarUid(sessionId);
    const deterministicEventId = deriveDeterministicGoogleEventId(sessionId);
    const tz = resolveCalendarTimezone(session.timezone);
    const durationMinutes = resolveCalendarDurationMinutes(session.durationMinutes);
    // Pass2 #6: new/changed series anchor at the next FUTURE
    // occurrence; an existing unchanged series keeps its remote
    // DTSTART (see runPatch) so past occurrences are never rewritten
    // or resurrected.
    const { startTimeIsoLocal } = computeFutureSeriesStartWallTime({
      weekday,
      startTime: startTimeHm,
      timezone: tz,
      recurrence: session.recurrence
    }, params.referenceDate || new Date());
    const endTimeIsoLocal = addMinutesToIsoWallClock(startTimeIsoLocal, durationMinutes);
    const byDay = toRRuleByDay(weekday);
    const interval = isBiweeklyTok(session.recurrence) ? 2 : 1;
    const isOffline = isOfflineWeeklySession(session);
    const joinUrl = isOffline ? '' : cleanCalendarText(session.zoomJoinUrl);
    const locationAddress = isOffline ? cleanCalendarText(session.locationAddress) : '';
    const sessionCode = cleanCalendarText(session.sessionCode);
    const groupName = cleanCalendarText(session.groupNameSnapshot);
    const zoomMeetingId = cleanCalendarText(session.zoomMeetingId);
    const zoomPasscode = cleanCalendarText(session.zoomPasscode);

    const description = isOffline
      ? [
          `Glück Weekly In-Person Session`,
          `Session ID: ${sessionCode}`,
          `Group: ${groupName}`,
          locationAddress ? `Location: ${locationAddress}` : 'Location: In-Person',
          `Schedule UID: ${uid}`
        ]
          .filter(Boolean)
          .join('\n')
      : [
          `Glück Weekly Online Session`,
          `Session ID: ${sessionCode}`,
          `Group: ${groupName}`,
          joinUrl ? `Zoom Link: ${joinUrl}` : 'Zoom Link: Not yet generated',
          zoomMeetingId ? `Zoom Meeting ID: ${zoomMeetingId}` : '',
          zoomPasscode ? `Passcode: ${zoomPasscode}` : '',
          `Schedule UID: ${uid}`
        ]
          .filter(Boolean)
          .join('\n');

    // Mutable event resource fields (NEVER include iCalUID on insert or patch)
    const mutableEventBody = {
      summary: sessionTitle,
      location: isOffline ? locationAddress : joinUrl || '',
      description,
      start: {
        dateTime: startTimeIsoLocal,
        timeZone: tz
      },
      end: {
        dateTime: endTimeIsoLocal,
        timeZone: tz
      },
      recurrence: [`RRULE:FREQ=WEEKLY;INTERVAL=${interval};BYDAY=${byDay}`],
      extendedProperties: {
        private: {
          gluckSessionId: sessionId,
          gluckSessionCode: sessionCode,
          gluckGroupId: cleanCalendarText(session.groupId),
          gluckCalendarUid: uid,
          gluckSessionMode: isOffline ? 'offline' : 'online',
          ...(!isOffline && zoomMeetingId ? { zoomMeetingId } : {})
        }
      }
    };

    const persistSyncedSession = (savedEvent: any, fallbackEventId: string, nowMs: number) => {
      const idx = workingSessions.findIndex((s) => s.id === session.id);
      if (idx >= 0) {
        const returnedId = String(savedEvent?.id || fallbackEventId);
        // Team29: keep the old iCalUID only for the same event; when
        // sync landed on a different event and the response carried
        // no iCalUID, the stored one belonged to the old event.
        const returnedIcalUid =
          typeof savedEvent?.iCalUID === 'string' && savedEvent.iCalUID.trim()
            ? savedEvent.iCalUID.trim()
            : returnedId === cleanStoredCalendarEventId(workingSessions[idx].googleCalendarEventId)
              ? workingSessions[idx].googleCalendarIcalUid
              : undefined;
        const isoNow = new Date(nowMs).toISOString();
        workingSessions[idx] = {
          ...workingSessions[idx],
          calendarEventUid: uid, // Remains strictly immutable for ICS & Grain matching
          googleCalendarEventId: returnedId,
          googleCalendarIcalUid: returnedIcalUid,
          calendarSyncStatus: 'synced',
          calendarSyncError: undefined,
          googleCalendarSyncedAt: isoNow,
          lastCalendarSyncedAt: isoNow,
          updatedAt: nowMs
        };
      }
    };

    const runPatch = async (targetEventId: string) => {
      const patchUrl = `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events/${encodeURIComponent(targetEventId)}`;
      // Pass2 #6: read the existing event first. If its weekday/time/
      // recurrence already match the session, omit start/end/recurrence
      // from the PATCH so Google keeps the original DTSTART and every
      // past exception (deleted/moved occurrence) stays as the teacher
      // left it. Only a real schedule change re-anchors (future).
      let patchBody: Record<string, unknown> = { ...mutableEventBody, status: 'confirmed' };
      // Team29: the pre-PATCH read is also the ownership check. A
      // stored/deterministic id pointing at another session's event
      // was PATCHed over (and this session's real event then deleted
      // as a "duplicate"). A failed read no longer falls through to a
      // blind future-anchored PATCH either: 401/403 surface to the
      // caller's existing handling, anything else fails this
      // session instead of resurrecting past exceptions.
      const getRes = await fetchCalendarWithRetry({
        fetchFn,
        url: patchUrl,
        init: { method: 'GET', headers: { Authorization: `Bearer ${params.accessToken}`, Accept: 'application/json' } },
        baseDelayMs: params.retryDelayMs
      });
      if (!getRes.res.ok && getRes.res.status !== 404 && getRes.res.status !== 410) {
        if (getRes.res.status === 401 || getRes.res.status === 403) {
          return getRes;
        }
        throw Object.assign(
          new Error(`Google Calendar event read returned HTTP ${getRes.res.status}; refusing to patch blind.`),
          { status: getRes.res.status }
        );
      }
      // 404/410 on the read: still PATCH — the write is the verdict
      // (a list-visible event whose GET 404s must be updated, not
      // duplicated by a fresh POST; a truly gone event PATCH-404s
      // into the caller's lookup/create recovery).
      const existing = getRes.res.ok ? await getRes.res.json().catch(() => null) : null;
      const existingOwnerId = cleanCalendarText(existing?.extendedProperties?.private?.gluckSessionId);
      if (existingOwnerId && existingOwnerId !== sessionId) {
        throw Object.assign(
          new Error(
            'Google Calendar event belongs to a different Glück session; refusing to overwrite it. Reconnect or clear the stored calendar event id.'
          ),
          { status: 409, code: 'CALENDAR_EVENT_OWNED_BY_OTHER_SESSION' }
        );
      }
      if (
        isCalendarSeriesUnchanged({
          existing,
          weekday,
          startTime: startTimeHm,
          interval,
          byDay,
          timezone: tz,
          desiredStartIsoLocal: startTimeIsoLocal
        })
      ) {
        const rawStart = String(existing?.start?.dateTime || '');
        const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(rawStart)!;
        const timeHm = `${m[4]}:${m[5]}`;
        const { start, end, recurrence, ...rest } = mutableEventBody as any;
        void start; void recurrence;
        // Omit start/recurrence entirely: Google keeps the
        // original DTSTART and past exceptions. Send end only
        // when the duration actually changed (Team29: a missing
        // remote end also needs sending, or the duration never
        // lands while sync reports success).
        const origStartIso = `${m[1]}-${m[2]}-${m[3]}T${timeHm}:00`;
        const desiredEnd = addMinutesToIsoWallClock(origStartIso, durationMinutes);
        const existingEnd = String(existing?.end?.dateTime || '').slice(0, 19);
        const existingEndTz = String(existing?.end?.timeZone || '').trim();
        patchBody = {
          ...rest,
          ...(!existingEnd || existingEnd !== desiredEnd || existingEndTz !== tz
            ? { end: { dateTime: desiredEnd, timeZone: tz } }
            : {}),
          status: 'confirmed'
        };
        void end;
      }
      return fetchCalendarWithRetry({
        fetchFn,
        url: patchUrl,
        init: {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${params.accessToken}`,
            'Content-Type': 'application/json',
            Accept: 'application/json'
          },
          body: JSON.stringify(patchBody)
        },
        baseDelayMs: params.retryDelayMs
      });
    };

    let pendingDuplicateIds: string[] = [];
    const deletePendingDuplicates = async () => {
      for (const dupId of pendingDuplicateIds) {
        await deleteGoogleCalendarEventForCleanup({
          eventId: dupId,
          accessToken: params.accessToken,
          calendarId: params.calendarId,
          retryDelayMs: params.retryDelayMs ?? (customCalendarFetchForTesting ? 0 : 450)
        }).catch(() => null);
      }
      pendingDuplicateIds = [];
    };

    try {
      // Team29: a stored id shared with another active session is
      // trusted for neither — the lookup below re-derives this
      // session's own event instead of patching the shared one and
      // deleting the real one as a duplicate.
      const storedEventId = cleanStoredCalendarEventId(session.googleCalendarEventId);
      let existingEventId =
        storedEventId && (storedEventIdUseCount.get(storedEventId) || 0) <= 1
          ? storedEventId
          : undefined;

      if (!existingEventId) {
        const lookup = await resolveExistingGoogleEventId({
          fetchFn,
          calendarId,
          accessToken: params.accessToken,
          deterministicEventId,
          sessionId,
          retryDelayMs: params.retryDelayMs
        });
        if (lookup.authExpired) {
          clearInMemoryGoogleCalendarToken(true, params.accessToken);
          authExpired = true;
          throw Object.assign(new Error('Google Calendar OAuth token expired or unauthorized (401). Please reconnect.'), {
            status: 401
          });
        }
        if (lookup.classified403) {
          throwClassified403(lookup.classified403);
        }
        existingEventId = lookup.eventId;
        // Pass2 #11: duplicates are deleted only AFTER the write
        // succeeds (deletePendingDuplicates below) — deleting first
        // left a stale chosen event with no fallback on PATCH failure.
        pendingDuplicateIds = (lookup.duplicateEventIds || []).filter(id => id && id !== existingEventId);
      } else {
        // army21 P3-3: a stored event id skipped the lookup entirely,
        // so duplicates carrying the same gluckSessionId survived
        // forever. This branch only runs for sessions actually being
        // synced (force-update or not-yet-synced), so the extra list
        // call is bounded. Duplicates delete only after PATCH success.
        const lookup = await resolveExistingGoogleEventId({
          fetchFn,
          calendarId,
          accessToken: params.accessToken,
          deterministicEventId,
          sessionId,
          retryDelayMs: params.retryDelayMs
        });
        if (lookup.authExpired) {
          clearInMemoryGoogleCalendarToken(true, params.accessToken);
          authExpired = true;
          throw Object.assign(new Error('Google Calendar OAuth token expired or unauthorized (401). Please reconnect.'), {
            status: 401
          });
        }
        if (lookup.classified403) {
          throwClassified403(lookup.classified403);
        }
        pendingDuplicateIds = [
          ...(lookup.duplicateEventIds || []),
          ...(lookup.eventId && lookup.eventId !== existingEventId ? [lookup.eventId] : [])
        ].filter((id, idx, arr) => id && id !== existingEventId && arr.indexOf(id) === idx);
      }

      const nowMs = Date.now();
      if (existingEventId) {
        const { res: patchRes, classified403: patch403 } = await runPatch(existingEventId);
        if (patchRes.status === 401) {
          clearInMemoryGoogleCalendarToken(true, params.accessToken);
          authExpired = true;
          throw Object.assign(new Error('Google Calendar OAuth token expired or unauthorized (401). Please reconnect.'), {
            status: 401
          });
        }
        if (patchRes.status === 403) {
          throwClassified403(
            patch403 || {
              code: 'HTTP_403_WRITE_DENIED',
              permissionDenied: true,
              retryAfterClearToken: true,
              error: 'Google Calendar event write permission (calendar.events) was denied (403). Please reconnect and allow event editing.'
            }
          );
        }
        if (patchRes.ok) {
          const updatedEvent = await patchRes.json();
          persistSyncedSession(updatedEvent, existingEventId, nowMs);
          if (!currentConnectionMeta.writeVerified && getInMemoryGoogleCalendarToken()) {
            persistAndEmitConnectionMeta({
              ...currentConnectionMeta,
              status: 'connected',
              scopeVerified: true,
              readVerified: true,
              writeVerified: true,
              lastVerifiedAtIso: new Date().toISOString()
            });
            recordCalendarOAuthStage('calendar_oauth_write_verified', {
              ok: true,
              detail: 'Confirmed event write permission via events.patch'
            });
          }
          await deletePendingDuplicates();
          updatedCount++;
          completedWorkItems++;
          continue;
        }
        // If stored ID returned 404/410, probe via safe deterministic/extended-property lookup before inserting
        if (patchRes.status === 404 || patchRes.status === 410) {
          const fallbackLookup = await resolveExistingGoogleEventId({
            fetchFn,
            calendarId,
            accessToken: params.accessToken,
            deterministicEventId,
            sessionId,
            retryDelayMs: params.retryDelayMs
          });
          if (fallbackLookup.authExpired) {
            clearInMemoryGoogleCalendarToken(true, params.accessToken);
            authExpired = true;
            throw Object.assign(new Error('Google Calendar OAuth token expired or unauthorized (401). Please reconnect.'), {
              status: 401
            });
          }
          if (fallbackLookup.classified403) {
            throwClassified403(fallbackLookup.classified403);
          }
          // army21 P3-3: fallback duplicates were never assigned —
          // deletePendingDuplicates deleted the stale/empty list.
          pendingDuplicateIds = (fallbackLookup.duplicateEventIds || [])
            .filter((id) => id && id !== fallbackLookup.eventId && id !== existingEventId);
          if (fallbackLookup.eventId && fallbackLookup.eventId !== existingEventId) {
            const { res: retryPatch, classified403: retry403 } = await runPatch(fallbackLookup.eventId);
            if (retryPatch.status === 403 && retry403) {
              throwClassified403(retry403);
            }
            if (retryPatch.ok) {
              const updatedEvent = await retryPatch.json();
              persistSyncedSession(updatedEvent, fallbackLookup.eventId, nowMs);
              await deletePendingDuplicates();
              updatedCount++;
              completedWorkItems++;
              continue;
            }
          }
        } else {
          const errText = await patchRes.text().catch(() => '');
          throw Object.assign(
            new Error(errText || `Google Calendar PATCH returned HTTP ${patchRes.status}`),
            { status: patchRes.status }
          );
        }
      }

      // Create using deterministic valid Google Calendar event.id (`^[a-v0-9]{5,1024}$`), NEVER custom iCalUID
      const createUrl = `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events`;
      const { res: createRes, classified403: create403 } = await fetchCalendarWithRetry({
        fetchFn,
        url: createUrl,
        init: {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${params.accessToken}`,
            'Content-Type': 'application/json',
            Accept: 'application/json'
          },
          body: JSON.stringify({
            id: deterministicEventId,
            ...mutableEventBody
          })
        },
        baseDelayMs: params.retryDelayMs
      });

      if (createRes.status === 401) {
        clearInMemoryGoogleCalendarToken(true, params.accessToken);
        authExpired = true;
        throw Object.assign(new Error('Google Calendar OAuth token expired or unauthorized (401). Please reconnect.'), {
          status: 401
        });
      }

      if (createRes.status === 403) {
        throwClassified403(
          create403 || {
            code: 'HTTP_403_WRITE_DENIED',
            permissionDenied: true,
            retryAfterClearToken: true,
            error: 'Google Calendar event write permission (calendar.events) was denied (403). Please reconnect and allow event editing.'
          }
        );
      }

      // 409 Conflict: idempotent recovery when event with deterministic id already exists remotely (e.g. interrupted prior POST or deleted event)
      if (createRes.status === 409) {
        const conflictLookup = await resolveExistingGoogleEventId({
          fetchFn,
          calendarId,
          accessToken: params.accessToken,
          deterministicEventId,
          sessionId,
          retryDelayMs: params.retryDelayMs
        });
        if (conflictLookup.authExpired) {
          clearInMemoryGoogleCalendarToken(true, params.accessToken);
          authExpired = true;
          throw Object.assign(new Error('Google Calendar OAuth token expired or unauthorized (401). Please reconnect.'), {
            status: 401
          });
        }
        if (conflictLookup.classified403) {
          throwClassified403(conflictLookup.classified403);
        }
        const recoverTargetId = conflictLookup.eventId || deterministicEventId;
        // army21 P3-3: same for the 409 conflict lookup.
        pendingDuplicateIds = (conflictLookup.duplicateEventIds || [])
          .filter((id) => id && id !== recoverTargetId);
        const { res: recoverPatch, classified403: recover403 } = await runPatch(recoverTargetId);
        if (recoverPatch.status === 401) {
          clearInMemoryGoogleCalendarToken(true, params.accessToken);
          authExpired = true;
          throw Object.assign(new Error('Google Calendar OAuth token expired or unauthorized (401). Please reconnect.'), {
            status: 401
          });
        }
        if (recoverPatch.status === 403) {
          throwClassified403(
            recover403 || {
              code: 'HTTP_403_WRITE_DENIED',
              permissionDenied: true,
              retryAfterClearToken: true,
              error: 'Google Calendar event write permission (calendar.events) was denied (403). Please reconnect and allow event editing.'
            }
          );
        }
        if (!recoverPatch.ok) {
          const errText = await recoverPatch.text().catch(() => '');
          throw Object.assign(
            new Error(errText || `Google Calendar 409 recovery PATCH returned HTTP ${recoverPatch.status}`),
            { status: recoverPatch.status }
          );
        }
        const recoveredEvent = await recoverPatch.json();
        persistSyncedSession(recoveredEvent, recoverTargetId, nowMs);
        if (!currentConnectionMeta.writeVerified && getInMemoryGoogleCalendarToken()) {
          persistAndEmitConnectionMeta({
            ...currentConnectionMeta,
            status: 'connected',
            scopeVerified: true,
            readVerified: true,
            writeVerified: true,
            lastVerifiedAtIso: new Date().toISOString()
          });
        }
        await deletePendingDuplicates();
        updatedCount++;
        completedWorkItems++;
        continue;
      }

      if (!createRes.ok) {
        const errText = await createRes.text().catch(() => '');
        throw Object.assign(
          new Error(errText || `Google Calendar POST returned HTTP ${createRes.status}`),
          { status: createRes.status }
        );
      }

      const createdEvent = await createRes.json();
      persistSyncedSession(createdEvent, deterministicEventId, nowMs);
      if (!currentConnectionMeta.writeVerified && getInMemoryGoogleCalendarToken()) {
        persistAndEmitConnectionMeta({
          ...currentConnectionMeta,
          status: 'connected',
          scopeVerified: true,
          readVerified: true,
          writeVerified: true,
          lastVerifiedAtIso: new Date().toISOString()
        });
        recordCalendarOAuthStage('calendar_oauth_write_verified', {
          ok: true,
          detail: 'Confirmed event write permission via events.insert'
        });
      }
      await deletePendingDuplicates();
      createdCount++;
      completedWorkItems++;
    } catch (err: any) {
      failedCount++;
      completedWorkItems++;
      const classified403: ReturnType<typeof classifyGoogleCalendar403Error> | undefined = err?.classified403;
      const errMsg = sanitizeDiagnosticText(err?.message) || 'Calendar sync failed.';
      const errStatus44 = calNum43(err?.status); // R44 Arabic/string status
      const errCode =
        classified403?.code ||
        (typeof err?.code === 'string' && err.code.trim() ? err.code.trim()
          : calNum43(err?.code) !== null ? String(calNum43(err?.code)) : undefined) ||
        (errStatus44 ? `HTTP_${errStatus44}` : undefined);
      errors.push({
        sessionId,
        title: sessionTitle,
        error: errMsg,
        ...(errStatus44 !== null ? { status: errStatus44 } : {}), // R44
        ...(errCode ? { code: errCode } : {})
      });
      const failIdx = workingSessions.findIndex((s) => s.id === session.id);
      if (failIdx >= 0) {
        const nowFailMs = Date.now();
        workingSessions[failIdx] = {
          ...workingSessions[failIdx],
          calendarSyncStatus: 'error',
          calendarSyncError: errMsg,
          updatedAt: nowFailMs
        };
      }
      if (err?.status === 401) {
        lastInvalidatedAccessToken = params.accessToken;
        const cleared401 = clearInMemoryGoogleCalendarToken(false, params.accessToken);
        if (cleared401) persistAndEmitConnectionMeta({
          ...currentConnectionMeta,
          status: 'expired',
          scopeVerified: false,
          readVerified: false,
          writeVerified: false,
          lastMessage: 'Google Calendar authorization expired (401). Please reconnect.',
          lastErrorCode: 'HTTP_401'
        });
        authExpired = true;
        fatalErrorCode = 'HTTP_401';
        break;
      }
      if (err?.status === 403) {
        if (!classified403 || classified403.permissionDenied) {
          lastInvalidatedAccessToken = params.accessToken;
          const cleared403 = clearInMemoryGoogleCalendarToken(false, params.accessToken);
          if (cleared403) persistAndEmitConnectionMeta({
            ...currentConnectionMeta,
            status: 'reconnect_required',
            scopeVerified: false,
            readVerified: false,
            writeVerified: false,
            lastMessage:
              classified403?.error ||
              'Missing Google Calendar event write permission (calendar.events). Please reconnect and allow Calendar editing.',
            lastErrorCode: classified403?.code || 'HTTP_403_WRITE_DENIED'
          });
          recordCalendarOAuthStage('calendar_oauth_write_permission_denied', {
            ok: false,
            code: classified403?.code || 'HTTP_403_WRITE_DENIED',
            detail: classified403?.reason
              ? `Event write endpoint returned 403 (${classified403.reason})`
              : 'Event write endpoint returned 403 Forbidden'
          });
          scopeInsufficient = true;
          fatalErrorCode = classified403?.code || 'HTTP_403_WRITE_DENIED';
          break;
        }

        // Non-permission 403 (API disabled, not a Calendar user, or rate/quota limit):
        // Preserve valid in-memory token and surface the exact root cause without false Reconnect Required.
        if (classified403.code === 'CALENDAR_QUOTA_EXCEEDED') {
          rateLimited = true;
        }
        fatalErrorCode = classified403.code;
        persistAndEmitConnectionMeta({
          ...currentConnectionMeta,
          status: 'error',
          lastMessage: classified403.error,
          lastErrorCode: classified403.code
        });
        recordCalendarOAuthStage('calendar_oauth_error', {
          ok: false,
          code: classified403.code,
          detail: classified403.reason || classified403.code
        });
        break;
      }
      if (err?.status === 429) {
        // Team29: retries already backed off; continuing hammered
        // every remaining session into the same rate limit (36 calls
        // for 3 sessions) and marked them all error. Stop here —
        // unattempted sessions count as skipped, not failed.
        rateLimited = true;
        fatalErrorCode = 'HTTP_429';
        break;
      }
    }
  }

  // Delete orphaned remote Google Calendar events for soft-deleted/archived Glück sessions
  if (!authExpired && !scopeInsufficient && !fatalErrorCode && deletedTargets.length > 0) {
    for (let j = 0; j < deletedTargets.length; j++) {
      const delSession = deletedTargets[j];
      const delSessionId = cleanCalendarSessionId(delSession.id);
      const storedEventId = cleanStoredCalendarEventId(delSession.googleCalendarEventId);

      params.onProgress?.(
        completedWorkItems,
        totalWorkItems,
        `Removing deleted: ${cleanCalendarText(delSession.standardizedTitle)}`
      );
      if (j > 0 && !customCalendarFetchForTesting) {
        await sleepCalendarMs(120);
      }
      completedWorkItems++;

      // Team29: resolve what this deleted session actually owns
      // first (deterministic id + gluckSessionId property). This
      // finds the orphan when the stored id was lost, covers
      // duplicates (army21 P3-3), and stops a corrupt stored id from
      // deleting another session's live event.
      let idsToDelete: string[] = [];
      let lookupFailure: { error: string; status?: number; authExpired?: boolean; permissionDenied?: boolean; rateLimited?: boolean } | null = null;
      try {
        const lookup = await resolveExistingGoogleEventId({
          fetchFn,
          calendarId,
          accessToken: params.accessToken,
          deterministicEventId: deriveDeterministicGoogleEventId(delSessionId),
          sessionId: delSessionId,
          retryDelayMs: params.retryDelayMs
        });
        if (lookup.authExpired) {
          lookupFailure = { error: 'Google Calendar authorization expired (401). Please reconnect.', status: 401, authExpired: true };
        } else if (lookup.classified403) {
          lookupFailure = {
            error: lookup.classified403.error,
            status: 403,
            permissionDenied: lookup.classified403.permissionDenied,
            rateLimited: lookup.classified403.code === 'CALENDAR_QUOTA_EXCEEDED'
          };
        } else {
          idsToDelete = [
            ...(lookup.eventId ? [lookup.eventId] : []),
            ...(lookup.duplicateEventIds || [])
          ].filter((id, idx, arr) => id && arr.indexOf(id) === idx);
          if (storedEventId && !idsToDelete.includes(storedEventId)) {
            // Stored id was not owner-verified by the lookup: read it
            // before deleting. Foreign-owned -> preserve it; gone ->
            // nothing to do; ours or legacy unowned -> delete.
            const storedUrl = `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events/${encodeURIComponent(storedEventId)}`;
            const storedRes = await fetchCalendarWithRetry({
              fetchFn,
              url: storedUrl,
              init: { method: 'GET', headers: { Authorization: `Bearer ${params.accessToken}`, Accept: 'application/json' } },
              baseDelayMs: params.retryDelayMs
            });
            if (storedRes.res.ok) {
              const storedEvent = await storedRes.res.json().catch(() => null);
              const storedOwner = cleanCalendarText(
                storedEvent?.extendedProperties?.private?.gluckSessionId
              );
              if (!storedOwner || storedOwner === delSessionId) {
                idsToDelete.push(storedEventId);
              }
            } else if (storedRes.res.status === 401) {
              lookupFailure = { error: 'Google Calendar authorization expired (401). Please reconnect.', status: 401, authExpired: true };
            } else if (storedRes.res.status === 403) {
              lookupFailure = {
                error: storedRes.classified403?.error || 'Google Calendar read permission was denied (403).',
                status: 403,
                permissionDenied: storedRes.classified403?.permissionDenied,
                rateLimited: storedRes.classified403?.code === 'CALENDAR_QUOTA_EXCEEDED'
              };
            } else if (storedRes.res.status === 404 || storedRes.res.status === 410) {
              // Read says gone; still DELETE so the removal is
              // verified by the delete path itself (alreadyDeleted).
              idsToDelete.push(storedEventId);
            } else {
              lookupFailure = {
                error: `Unable to verify deleted Calendar event ownership (HTTP ${storedRes.res.status}).`,
                status: storedRes.res.status,
                rateLimited: storedRes.res.status === 429
              };
            }
          }
        }
      } catch (err: any) {
        const errStatus44 = calNum43(err?.status); // R44 Arabic/string status
        lookupFailure = {
          error: sanitizeDiagnosticText(err?.message) || 'Failed to look up deleted Calendar event.',
          ...(errStatus44 !== null ? { status: errStatus44 } : {}), // R44
          authExpired: err?.status === 401,
          rateLimited: err?.status === 429
        };
      }

      let deleteFailure: typeof lookupFailure = lookupFailure;
      if (!deleteFailure) {
        for (const eventIdToDelete of idsToDelete) {
          const delRes = await deleteGoogleCalendarEventForCleanup({
            eventId: eventIdToDelete,
            accessToken: params.accessToken,
            calendarId: params.calendarId,
            retryDelayMs: params.retryDelayMs ?? (customCalendarFetchForTesting ? 0 : 450)
          });
          if (!delRes.ok || !isDeletedRecord(delRes)) {
            deleteFailure = {
              error: delRes.error || `Failed to remove deleted Calendar event (${delRes.status}).`,
              status: delRes.status,
              authExpired: delRes.authExpired,
              permissionDenied: delRes.permissionDenied,
              rateLimited: delRes.rateLimited
            };
            break;
          }
        }
      }

      if (!deleteFailure) {
        const idx = workingSessions.findIndex((s) => s.id === delSession.id);
        if (idx >= 0) {
          workingSessions[idx] = {
            ...workingSessions[idx],
            googleCalendarEventId: undefined,
            googleCalendarIcalUid: undefined,
            calendarSyncStatus: 'not_synced',
            calendarSyncError: undefined,
            updatedAt: Date.now()
          };
        }
        deletedCount++;
      } else {
        failedCount++;
        errors.push({
          sessionId: delSessionId,
          title: cleanCalendarText(delSession.standardizedTitle),
          error: deleteFailure.error,
          ...(typeof deleteFailure.status === 'number' ? { status: deleteFailure.status } : {})
        });
        if (deleteFailure.authExpired) {
          authExpired = true;
          fatalErrorCode = 'HTTP_401';
          break;
        }
        if (deleteFailure.permissionDenied) {
          scopeInsufficient = true;
          fatalErrorCode = 'HTTP_403_WRITE_DENIED';
          break;
        }
        if (deleteFailure.rateLimited) {
          rateLimited = true;
          fatalErrorCode = deleteFailure.status === 429 ? 'HTTP_429' : fatalErrorCode;
          break;
        }
      }
    }
  }

  // Review20 #29: targets never attempted after a fatal error are
  // counted (as skipped) so the report sums to the total work.
  const accounted = createdCount + updatedCount + deletedCount + failedCount + skippedCount;
  // Capture before the loop (alreadySyncedCount): recomputing here
  // double-counts sessions this run just synced (integrator fix).
  const totalConsidered =
    targets.length + deletedTargets.length + alreadySyncedCount + missingTargetIds.length;
  if (accounted < totalConsidered) skippedCount += totalConsidered - accounted;

  params.onProgress?.(totalWorkItems, totalWorkItems, '');

  return {
    success: failedCount === 0,
    ...(authExpired ? { authExpired: true } : {}),
    ...(scopeInsufficient ? { scopeInsufficient: true } : {}),
    ...(rateLimited ? { rateLimited: true } : {}),
    ...(fatalErrorCode ? { errorCode: fatalErrorCode } : {}),
    createdCount,
    updatedCount,
    deletedCount,
    skippedCount,
    failedCount,
    sessions: workingSessions,
    errors
  };
}

/**
 * Convenience wrapper for syncing or verifying ONE selected weekly session against Google Calendar.
 */
export async function syncSingleSessionToGoogleCalendar(params: {
  allSessions: GroupWeeklySession[];
  sessionId: string;
  accessToken: string;
  calendarId?: string;
  forceUpdateSynced?: boolean;
  referenceDate?: Date;
}): Promise<CalendarSyncResult> {
  return syncSessionsToGoogleCalendar({
    allSessions: params.allSessions,
    targetSessionIds: new Set([params.sessionId]),
    accessToken: params.accessToken,
    calendarId: params.calendarId,
    forceUpdateSynced: params.forceUpdateSynced,
    // Team29: syncing one deleted session removes its remote event
    // instead of silently reporting success.
    removeDeletedSessions: true,
    referenceDate: params.referenceDate
  });
}

// ============================================================================
// Google Calendar Cleanup Helpers (Strict Confident Matching Only)
// ============================================================================

export interface GoogleCalendarCleanupEvent {
  id: string;
  iCalUID?: string;
  summary: string;
  location?: string;
  description?: string;
  status?: string;
  startDateTime?: string;
  endDateTime?: string;
  recurrence?: string[];
  recurringEventId?: string;
  hangoutLink?: string;
  conferenceJoinUrls: string[];
  privateExtendedProperties: Record<string, string>;
  extractedZoomMeetingIds: string[];
  extractedZoomJoinUrls: string[];
}

export type CalendarCleanupMatchSignal =
  | 'stored_google_calendar_event_id'
  | 'deterministic_gluck_event_id'
  | 'private_extended_property_gluck_session_id'
  | 'deleted_zoom_meeting_id'
  | 'deleted_zoom_join_url'
  | 'stored_session_or_history_zoom_mapping';

export interface CalendarCleanupEventDecision {
  eventId: string;
  summary: string;
  startDateTime?: string;
  isRecurringSeries: boolean;
  matched: boolean;
  ambiguous: boolean;
  signals: CalendarCleanupMatchSignal[];
  matchedZoomMeetingIds: string[];
  matchedSessionId?: string;
  reason: string;
}

export interface CalendarCleanupMatchSummary {
  totalEventsScanned: number;
  matchedToDelete: CalendarCleanupEventDecision[];
  untouchedEventsCount: number;
  ambiguousEvents: CalendarCleanupEventDecision[];
}

export interface CalendarListCleanupEventsResult {
  ok: boolean;
  truncated?: boolean;
  status: number;
  events: GoogleCalendarCleanupEvent[];
  pagesFetched: number;
  authExpired?: boolean;
  permissionDenied?: boolean;
  rateLimited?: boolean;
  error?: string;
}

export interface CalendarDeleteEventResult {
  ok: boolean;
  status: number;
  eventId: string;
  deleted: boolean;
  alreadyDeleted?: boolean;
  authExpired?: boolean;
  permissionDenied?: boolean;
  rateLimited?: boolean;
  error?: string;
}

function sleepCalendarMs(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Team29: endsWith('zoom.us') also matched evilzoom.us — a personal
// event linking a lookalike host with a deleted meeting id in the
// path was matched for deletion. Real Zoom hosts only, incl.
// zoom.com (normalizeCanonicalZoomJoinUrl already accepts it).
function isZoomHostForMatching(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  return (
    host === 'zoom.us' ||
    host.endsWith('.zoom.us') ||
    host === 'zoom.com' ||
    host.endsWith('.zoom.com')
  );
}

function normalizeZoomUrlForMatching(rawUrl: string): string {
  try {
    const u = new URL(rawUrl.trim());
    const host = u.hostname.toLowerCase().replace(/\.$/, '');
    if (!isZoomHostForMatching(host)) return '';
    // Normalize path & lowercase host; strip ephemeral tracking/hash but preserve meeting path (/j/<id> or /wc/join/<id> or /s/<id> or /my/<name>)
    const cleanPath = u.pathname.replace(/\/+$/, '');
    const pwd = u.searchParams.get('pwd');
    return `${u.protocol}//${host}${cleanPath}${pwd ? `?pwd=${pwd}` : ''}`;
  } catch {
    return '';
  }
}

function normalizeZoomUrlPathKey(rawUrl: string): string {
  try {
    const u = new URL(rawUrl.trim());
    if (!isZoomHostForMatching(u.hostname)) return '';
    return u.pathname.replace(/\/+$/, '').toLowerCase();
  } catch {
    return '';
  }
}

function extractZoomReferencesFromText(texts: string[]): {
  meetingIds: string[];
  normalizedUrls: string[];
} {
  const idSet = new Set<string>();
  const urlSet = new Set<string>();
  // Team29: host labels must end at a real zoom.us/zoom.com host
  // (evilzoom.us extracted a deleted id), and personal /my/<name>
  // join links extract too so an exact target/historical URL match
  // can clean them instead of orphaning them forever.
  const urlRegex =
    /https?:\/\/(?:[a-z0-9-]+\.)*zoom\.(?:us|com)\/(?:(?:j|wc\/join|s|w|my)\/[A-Za-z0-9._~-]+|wc\/[0-9]{8,15}\/join)(?:\?[^\s<>"')\]}]+)?/gi;
  const pathIdRegex =
    /(?:^|[^a-z0-9.-])(?:[a-z0-9-]+\.)*zoom\.(?:us|com)\/(?:j|wc\/join|s|w)\/([0-9]{8,15})/gi;
  const webClientPathIdRegex =
    /(?:^|[^a-z0-9.-])(?:[a-z0-9-]+\.)*zoom\.(?:us|com)\/wc\/([0-9]{8,15})\/join/gi;
  const explicitIdRegex = /(?:zoom\s+meeting\s+id|meeting\s+id)\s*[:#]\s*([0-9][0-9\s-]{7,18}[0-9])/gi;

  for (const rawText43 of texts) {
    const text = foldCalDigits43(rawText43); // R43 Arabic-digit ids/urls
    if (!text) continue;
    let m: RegExpExecArray | null;
    urlRegex.lastIndex = 0;
    while ((m = urlRegex.exec(text)) !== null) {
      const cleaned = m[0].replace(/[.,;!?]+$/, '');
      const norm = normalizeZoomUrlForMatching(cleaned);
      if (norm) urlSet.add(norm);
    }
    pathIdRegex.lastIndex = 0;
    while ((m = pathIdRegex.exec(text)) !== null) {
      const digits = m[1].replace(/[^0-9]/g, '');
      if (digits.length >= 8 && digits.length <= 15) idSet.add(digits);
    }
    webClientPathIdRegex.lastIndex = 0;
    while ((m = webClientPathIdRegex.exec(text)) !== null) {
      const digits = m[1].replace(/[^0-9]/g, '');
      if (digits.length >= 8 && digits.length <= 15) idSet.add(digits);
    }
    explicitIdRegex.lastIndex = 0;
    while ((m = explicitIdRegex.exec(text)) !== null) {
      const digits = m[1].replace(/[^0-9]/g, '');
      if (digits.length >= 8 && digits.length <= 15) idSet.add(digits);
    }
  }

  return {
    meetingIds: Array.from(idSet),
    normalizedUrls: Array.from(urlSet)
  };
}

function parseGoogleCalendarCleanupEvent(raw: any): GoogleCalendarCleanupEvent | null {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !raw.id.trim()) return null;
  if (raw.status === 'cancelled') return null;

  const privatePropsRaw = raw.extendedProperties?.private;
  const privateExtendedProperties: Record<string, string> = {};
  if (privatePropsRaw && typeof privatePropsRaw === 'object') {
    for (const [k, v] of Object.entries(privatePropsRaw)) {
      if (typeof v === 'string') privateExtendedProperties[k] = v;
    }
  }

  const conferenceJoinUrls: string[] = [];
  const entryPoints = raw.conferenceData?.entryPoints;
  if (Array.isArray(entryPoints)) {
    for (const ep of entryPoints) {
      if (typeof ep?.uri === 'string' && ep.uri.trim()) {
        conferenceJoinUrls.push(ep.uri.trim());
      }
    }
  }

  const textsToInspect = [
    // Team29: a Zoom link/id only in the title was invisible to
    // matching (neither cleaned nor flagged ambiguous).
    typeof raw.summary === 'string' ? raw.summary : '',
    typeof raw.location === 'string' ? raw.location : '',
    typeof raw.description === 'string' ? raw.description : '',
    typeof raw.hangoutLink === 'string' ? raw.hangoutLink : '',
    ...conferenceJoinUrls
  ];

  const { meetingIds, normalizedUrls } = extractZoomReferencesFromText(textsToInspect);
  if (privateExtendedProperties.zoomMeetingId) {
    const propDigits = calZoomId43(privateExtendedProperties.zoomMeetingId); // R43
    if (propDigits.length >= 8 && propDigits.length <= 15 && !meetingIds.includes(propDigits)) {
      meetingIds.push(propDigits);
    }
  }

  return {
    id: raw.id.trim(),
    iCalUID: typeof raw.iCalUID === 'string' ? raw.iCalUID : undefined,
    summary: typeof raw.summary === 'string' ? raw.summary : '(No title)',
    location: typeof raw.location === 'string' ? raw.location : undefined,
    description: typeof raw.description === 'string' ? raw.description : undefined,
    status: typeof raw.status === 'string' ? raw.status : undefined,
    startDateTime: raw.start?.dateTime || raw.start?.date || undefined,
    endDateTime: raw.end?.dateTime || raw.end?.date || undefined,
    recurrence: Array.isArray(raw.recurrence) ? raw.recurrence.filter((r: any) => typeof r === 'string') : undefined,
    recurringEventId: typeof raw.recurringEventId === 'string' ? raw.recurringEventId : undefined,
    hangoutLink: typeof raw.hangoutLink === 'string' ? raw.hangoutLink : undefined,
    conferenceJoinUrls,
    privateExtendedProperties,
    extractedZoomMeetingIds: meetingIds,
    extractedZoomJoinUrls: normalizedUrls
  };
}

/**
 * Lists ALL non-cancelled master/standalone events from the user's primary Google Calendar
 * (`singleEvents=false` so recurring series are returned as master events rather than expanded occurrences),
 * following `nextPageToken` across all pages with bounded retries on 429/5xx.
 */
export async function listPrimaryGoogleCalendarEventsForCleanup(params: {
  accessToken: string;
  calendarId?: string;
  maxPages?: number;
  maxRetries?: number;
  retryDelayMs?: number;
}): Promise<CalendarListCleanupEventsResult> {
  const fetchFn = (...args: Parameters<typeof fetch>) => (customCalendarFetchForTesting || fetch)(...args);
  const calendarId = encodeURIComponent(params.calendarId || 'primary');
  // Team29: NaN maxPages returned ok:true with zero events — a
  // partial/empty inventory treated as complete.
  const maxPages = Number.isFinite(params.maxPages)
    ? Math.max(1, Math.min(100, Math.floor(params.maxPages as number)))
    : 50;
  const maxRetries44 = calNum43((params as any).maxRetries); // R44 string/Arabic, bool->default
  const maxRetries = maxRetries44 !== null
    ? Math.max(0, Math.min(4, Math.floor(maxRetries44)))
    : 3;
  const retryDelay44 = calNum43((params as any).retryDelayMs); // R44
  const baseDelayMs = retryDelay44 !== null ? Math.max(0, retryDelay44) : 450;

  const byId = new Map<string, GoogleCalendarCleanupEvent>();
  const seenTokens = new Set<string>();
  let pageToken = '';
  let pagesFetched = 0;

  while (pagesFetched < maxPages) {
    const qs = new URLSearchParams({
      maxResults: '250',
      singleEvents: 'false',
      showDeleted: 'false'
    });
    if (pageToken) qs.set('pageToken', pageToken);

    const url = `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events?${qs.toString()}`;
    let attempt = 0;
    let res: Response | null = null;
    while (true) {
      try {
        res = await fetchCalendarWithTimeout(fetchFn, url, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${params.accessToken}`,
            Accept: 'application/json'
          }
        });
      } catch (err: any) {
        if (attempt < maxRetries) {
          attempt++;
          await sleepCalendarMs(baseDelayMs * attempt);
          continue;
        }
        return {
          ok: false,
          status: 0,
          events: [],
          pagesFetched,
          error: sanitizeDiagnosticText(err?.message) || 'Network error while listing Google Calendar events.'
        };
      }

      if (res.status === 401) {
        clearInMemoryGoogleCalendarToken(true, params.accessToken);
        return {
          ok: false,
          status: 401,
          events: [],
          pagesFetched,
          authExpired: true,
          error: 'Google Calendar authorization expired (401). Please reconnect.'
        };
      }
      if (res.status === 403) {
        const payload = await res.json().catch(() => null);
        const classified = classifyGoogleCalendar403Error(payload);
        if (isTransient403RateLimit(classified) && attempt < maxRetries) {
          attempt++;
          const retryAfterHeader = res.headers?.get?.('Retry-After');
          const retryAfterMs = Math.min(4000, parseCalendarRetryAfterMs43(retryAfterHeader)); // R43
          await sleepCalendarMs(Math.max(retryAfterMs, baseDelayMs * attempt));
          continue;
        }
        return {
          ok: false,
          status: 403,
          events: [],
          pagesFetched,
          permissionDenied: classified.permissionDenied,
          rateLimited: classified.code === 'CALENDAR_QUOTA_EXCEEDED',
          error: classified.error
        };
      }
      if ((res.status === 429 || res.status >= 500) && attempt < maxRetries) {
        attempt++;
        const retryAfterHeader = res.headers?.get?.('Retry-After');
        const retryAfterMs = Math.min(4000, parseCalendarRetryAfterMs43(retryAfterHeader)); // R43
        await sleepCalendarMs(Math.max(retryAfterMs, baseDelayMs * attempt));
        continue;
      }
      break;
    }

    if (!res || !res.ok) {
      const status = res?.status || 502;
      return {
        ok: false,
        status,
        events: [],
        pagesFetched,
        rateLimited: status === 429,
        error: `Google Calendar events.list failed (HTTP ${status}).`
      };
    }

    const json = await res.json().catch(() => ({}));
    pagesFetched++;
    const items = Array.isArray(json?.items) ? json.items : [];
    for (const rawItem of items) {
      const parsed = parseGoogleCalendarCleanupEvent(rawItem);
      if (parsed && !byId.has(parsed.id)) {
        byId.set(parsed.id, parsed);
      }
    }

    const nextTok = typeof json?.nextPageToken === 'string' ? json.nextPageToken.trim() : '';
    if (!nextTok) { pageToken = ''; break; }
    if (seenTokens.has(nextTok)) {
      return {
        ok: false,
        status: 502,
        events: Array.from(byId.values()),
        pagesFetched,
        error: 'Google Calendar pagination returned a repeating nextPageToken.'
      };
    }
    seenTokens.add(nextTok);
    pageToken = nextTok;
  }

  if (pageToken) {
    // Review20 #19: page cap hit — a partial inventory is not ok.
    return {
      ok: false,
      truncated: true,
      status: 502,
      events: Array.from(byId.values()),
      pagesFetched,
      error: `Google Calendar event inventory truncated at ${maxPages} pages; refusing to treat a partial list as complete.`
    };
  }

  return {
    ok: true,
    status: 200,
    events: Array.from(byId.values()),
    pagesFetched
  };
}

/**
 * Matches Google Calendar events ONLY via strong deterministic/Zoom linkage signals:
 * 1. Stored `googleCalendarEventId` on a Glück session/record
 * 2. Deterministic Glück event ID (`deriveDeterministicGoogleEventId(sessionId)`)
 * 3. `extendedProperties.private.gluckSessionId` matching a known Glück session or Glück-managed tag
 * 4. Event location/description/conferenceData contains a deleted Zoom meeting ID (exact 8–15 digit match)
 * 5. Event location/description/conferenceData contains an exact deleted Zoom join URL
 * 6. Stored session/record/history Zoom meeting ID or historical Zoom join URL mapping
 *
 * NEVER matches by title similarity or date/time similarity alone.
 * Unrelated personal/school/ordinary events remain strictly untouched.
 * Events containing a Zoom link NOT in the deleted/historical set (and without Glück linkage)
 * are kept untouched and flagged for visibility as ambiguous/unlinked if they reference an unknown Zoom link.
 */
export function matchGoogleCalendarEventsToZoomCleanup(params: {
  calendarEvents: GoogleCalendarCleanupEvent[];
  targetZoomMeetingIds: Set<string>;
  targetZoomJoinUrls: Set<string>;
  sessions: GroupWeeklySession[];
  historicalZoomMeetingIds?: Set<string>;
  historicalZoomJoinUrls?: Set<string>;
  storedCalendarEventIds?: Set<string>;
  liveZoomMeetingIds?: Set<string>;
}): CalendarCleanupMatchSummary {
  const knownSessionById = new Map<string, GroupWeeklySession>();
  const storedEventIdToSessionId = new Map<string, string>();
  const deterministicEventIdToSessionId = new Map<string, string>();
  const sessionZoomIdToSessionId = new Map<string, string>();

  for (const s of params.sessions || []) {
    const sessionId = cleanCalendarSessionId(s?.id);
    if (!s || !sessionId) continue;
    knownSessionById.set(sessionId, s);
    const storedEventId = cleanStoredCalendarEventId(s.googleCalendarEventId);
    if (storedEventId && !storedEventIdToSessionId.has(storedEventId)) {
      storedEventIdToSessionId.set(storedEventId, sessionId);
    }
    deterministicEventIdToSessionId.set(deriveDeterministicGoogleEventId(sessionId), sessionId);
    if (s.zoomMeetingId) {
      const clean = calZoomId43(s.zoomMeetingId); // R43
      if (clean.length >= 8 && clean.length <= 15) sessionZoomIdToSessionId.set(clean, sessionId);
    }
  }

  // Team29: target/historical/live Zoom ids may arrive formatted
  // ("123 4567 8901"); extracted ids are bare digits, so an
  // unnormalized set silently matched nothing — including the live
  // guard, which then failed to protect a live meeting's event.
  const normalizeZoomIdSet = (ids?: Set<string>): Set<string> =>
    new Set(
      [...(ids || [])]
        .map((id) => calZoomId43(id)) // R43
        .filter((id) => id.length >= 8 && id.length <= 15)
    );
  const targetZoomMeetingIds = normalizeZoomIdSet(params.targetZoomMeetingIds);
  const historicalZoomMeetingIds = normalizeZoomIdSet(params.historicalZoomMeetingIds);

  const normalizedTargetUrls = new Set<string>();
  const targetUrlPathKeys = new Set<string>();
  for (const raw of params.targetZoomJoinUrls || []) {
    const norm = normalizeZoomUrlForMatching(raw);
    if (norm) normalizedTargetUrls.add(norm);
    const pk = normalizeZoomUrlPathKey(raw);
    if (pk) targetUrlPathKeys.add(pk);
  }

  const normalizedHistUrls = new Set<string>();
  const histUrlPathKeys = new Set<string>();
  for (const raw of params.historicalZoomJoinUrls || []) {
    const norm = normalizeZoomUrlForMatching(raw);
    if (norm) normalizedHistUrls.add(norm);
    const pk = normalizeZoomUrlPathKey(raw);
    if (pk) histUrlPathKeys.add(pk);
  }

  const liveZoomIds = normalizeZoomIdSet(params.liveZoomMeetingIds);
  const storedCalendarEventIds = new Set(
    [...(params.storedCalendarEventIds || [])]
      .map((id) => cleanStoredCalendarEventId(id))
      .filter(Boolean) as string[]
  );
  const matchedToDelete: CalendarCleanupEventDecision[] = [];
  const ambiguousEvents: CalendarCleanupEventDecision[] = [];
  let untouchedEventsCount = 0;

  // Team29: duplicate event records matched (and were deleted)
  // twice; first record per event id wins.
  const uniqueCalendarEvents: GoogleCalendarCleanupEvent[] = [];
  const seenCalendarEventIds = new Set<string>();
  for (const evt of params.calendarEvents || []) {
    if (!evt || !evt.id || seenCalendarEventIds.has(evt.id)) continue;
    seenCalendarEventIds.add(evt.id);
    uniqueCalendarEvents.push(evt);
  }

  for (const evt of uniqueCalendarEvents) {
    // R43: extracted ids may carry Arabic/fullwidth digits (older
    // parse / synced event rows) — compare in canonical digits.
    evt.extractedZoomMeetingIds = (evt.extractedZoomMeetingIds || []).map((id) => calZoomId43(id));
    const isRecurringSeries = Boolean(evt.recurrence && evt.recurrence.length > 0);
    // Team29: recurring exception instances (moved occurrences) were
    // matched for deletion despite the master-series comment — when
    // the master had already been updated to a new Zoom link, this
    // deleted a live occurrence. The master is handled directly;
    // an orphan exception is flagged for manual review instead.
    if (evt.recurringEventId) {
      ambiguousEvents.push({
        eventId: evt.id,
        summary: evt.summary,
        startDateTime: evt.startDateTime,
        isRecurringSeries,
        matched: false,
        ambiguous: true,
        signals: [],
        matchedZoomMeetingIds: evt.extractedZoomMeetingIds,
        reason: 'Recurring exception instance; its master series is handled directly, left untouched.'
      });
      untouchedEventsCount++;
      continue;
    }
    const signals: CalendarCleanupMatchSignal[] = [];
    const matchedZoomIds = new Set<string>();
    let matchedSessionId: string | undefined;

    // Never delete a Calendar event pointing to a currently live Zoom meeting that will not be deleted
    const referencesLiveMeeting = evt.extractedZoomMeetingIds.some((id) => liveZoomIds.has(id));
    if (referencesLiveMeeting) {
      ambiguousEvents.push({
        eventId: evt.id,
        summary: evt.summary,
        startDateTime: evt.startDateTime,
        isRecurringSeries,
        matched: false,
        ambiguous: true,
        signals: [],
        matchedZoomMeetingIds: evt.extractedZoomMeetingIds.filter((id) => liveZoomIds.has(id)),
        reason: 'References a currently live Zoom meeting; left untouched for safety.'
      });
      untouchedEventsCount++;
      continue;
    }

    // Never delete an offline/in-person Glück Calendar event during Zoom cleanup & rebuild
    const eventPropMode = evt.privateExtendedProperties?.gluckSessionMode;
    const propSid = evt.privateExtendedProperties?.gluckSessionId?.trim();
    const matchedKnownSession =
      (propSid ? knownSessionById.get(propSid) : undefined) ||
      (storedEventIdToSessionId.has(evt.id) ? knownSessionById.get(storedEventIdToSessionId.get(evt.id)!) : undefined) ||
      (deterministicEventIdToSessionId.has(evt.id) ? knownSessionById.get(deterministicEventIdToSessionId.get(evt.id)!) : undefined);
    if (String(eventPropMode || '').trim().toLowerCase() === 'offline' || isOfflineWeeklySession(matchedKnownSession)) {
      untouchedEventsCount++;
      continue;
    }

    // Signal 1: Stored Google Calendar event ID on Glück session or snapshot
    if (storedEventIdToSessionId.has(evt.id) || storedCalendarEventIds.has(evt.id)) {
      signals.push('stored_google_calendar_event_id');
      matchedSessionId = matchedSessionId || storedEventIdToSessionId.get(evt.id);
    }

    // Signal 2: Deterministic Glück event ID
    if (deterministicEventIdToSessionId.has(evt.id)) {
      signals.push('deterministic_gluck_event_id');
      matchedSessionId = matchedSessionId || deterministicEventIdToSessionId.get(evt.id);
    }

    // Signal 3: privateExtendedProperties.gluckSessionId
    const propSessionId = evt.privateExtendedProperties.gluckSessionId;
    if (propSessionId && propSessionId.trim()) {
      signals.push('private_extended_property_gluck_session_id');
      matchedSessionId = matchedSessionId || propSessionId.trim();
    }

    // Signal 4: Deleted Zoom meeting ID present in event
    for (const zid of evt.extractedZoomMeetingIds) {
      if (targetZoomMeetingIds.has(zid)) {
        if (!signals.includes('deleted_zoom_meeting_id')) signals.push('deleted_zoom_meeting_id');
        matchedZoomIds.add(zid);
        matchedSessionId = matchedSessionId || sessionZoomIdToSessionId.get(zid);
      }
    }

    // Signal 5: Exact deleted Zoom join URL present in event
    for (const zurl of evt.extractedZoomJoinUrls) {
      const pk = normalizeZoomUrlPathKey(zurl);
      if (normalizedTargetUrls.has(zurl) || (pk && targetUrlPathKeys.has(pk))) {
        if (!signals.includes('deleted_zoom_join_url')) signals.push('deleted_zoom_join_url');
      }
    }

    // Signal 6: Stored session/history Zoom ID or historical URL mapping
    for (const zid of evt.extractedZoomMeetingIds) {
      if (historicalZoomMeetingIds.has(zid) || sessionZoomIdToSessionId.has(zid)) {
        if (!signals.includes('stored_session_or_history_zoom_mapping')) {
          signals.push('stored_session_or_history_zoom_mapping');
        }
        matchedZoomIds.add(zid);
        matchedSessionId = matchedSessionId || sessionZoomIdToSessionId.get(zid);
      }
    }
    for (const zurl of evt.extractedZoomJoinUrls) {
      const pk = normalizeZoomUrlPathKey(zurl);
      if (normalizedHistUrls.has(zurl) || (pk && histUrlPathKeys.has(pk))) {
        if (!signals.includes('stored_session_or_history_zoom_mapping')) {
          signals.push('stored_session_or_history_zoom_mapping');
        }
      }
    }

    if (signals.length > 0) {
      matchedToDelete.push({
        eventId: evt.id,
        summary: evt.summary,
        startDateTime: evt.startDateTime,
        isRecurringSeries,
        matched: true,
        ambiguous: false,
        signals,
        matchedZoomMeetingIds: Array.from(matchedZoomIds),
        matchedSessionId,
        reason: `Confident match via ${signals.join(', ')}`
      });
    } else {
      // Unrelated event — strictly untouched. If it references an unrecognized Zoom link (e.g. from another Zoom host),
      // surface it as an untouched ambiguous/manual-review item so the teacher sees why it was preserved.
      if (evt.extractedZoomMeetingIds.length > 0 || evt.extractedZoomJoinUrls.length > 0) {
        ambiguousEvents.push({
          eventId: evt.id,
          summary: evt.summary,
          startDateTime: evt.startDateTime,
          isRecurringSeries,
          matched: false,
          ambiguous: true,
          signals: [],
          matchedZoomMeetingIds: evt.extractedZoomMeetingIds,
          reason: 'Contains a Zoom link not found in this host cleanup inventory or Glück records; left untouched.'
        });
      }
      untouchedEventsCount++;
    }
  }

  return {
    totalEventsScanned: uniqueCalendarEvents.length,
    matchedToDelete,
    untouchedEventsCount,
    ambiguousEvents
  };
}

/**
 * Deletes a single confidently matched Google Calendar event (`DELETE /calendars/primary/events/{eventId}`).
 * - Handles 401 by invoking optional `onAuthExpiredRenew` (existing token renewal flow) once.
 * - Treats 403 as explicit failure (never deleted).
 * - On 404/410, verifies via `GET /events/{eventId}` that the event is absent or `status === 'cancelled'`
 *   before returning `alreadyDeleted: true`.
 * - Bounded retry with backoff on 429 and transient 5xx/network failures.
 */
export async function deleteGoogleCalendarEventForCleanup(params: {
  eventId: string;
  accessToken: string;
  calendarId?: string;
  onAuthExpiredRenew?: () => Promise<string | null>;
  maxRetries?: number;
  retryDelayMs?: number;
}): Promise<CalendarDeleteEventResult> {
  const fetchFn = (...args: Parameters<typeof fetch>) => (customCalendarFetchForTesting || fetch)(...args);
  const calendarId = encodeURIComponent(params.calendarId || 'primary');
  const eventId = String(params.eventId || '').trim();
  if (!eventId) {
    return { ok: false, status: 400, eventId: '', deleted: false, error: 'Missing Google Calendar eventId.' };
  }

  const maxRetries44 = calNum43((params as any).maxRetries); // R44 string/Arabic, bool->default
  const maxRetries = maxRetries44 !== null
    ? Math.max(0, Math.min(4, Math.floor(maxRetries44)))
    : 3;
  const retryDelay44 = calNum43((params as any).retryDelayMs); // R44
  const baseDelayMs = retryDelay44 !== null ? Math.max(0, retryDelay44) : 450;
  const url = `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events/${encodeURIComponent(eventId)}`;

  let currentToken = params.accessToken;
  let renewedOnce = false;
  let attempt = 0;

  while (true) {
    let res: Response;
    try {
      res = await fetchCalendarWithTimeout(fetchFn, url, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${currentToken}`,
          Accept: 'application/json'
        }
      });
    } catch (err: any) {
      if (attempt < maxRetries) {
        attempt++;
        await sleepCalendarMs(baseDelayMs * attempt);
        continue;
      }
      return {
        ok: false,
        status: 0,
        eventId,
        deleted: false,
        error: sanitizeDiagnosticText(err?.message) || `Network error deleting Calendar event ${eventId}.`
      };
    }

    if (res.status === 204 || (res.status >= 200 && res.status < 300)) {
      return { ok: true, status: res.status, eventId, deleted: true, alreadyDeleted: false };
    }

    if (res.status === 401) {
      clearInMemoryGoogleCalendarToken(true, currentToken);
      if (!renewedOnce && params.onAuthExpiredRenew) {
        renewedOnce = true;
        const freshToken = await params.onAuthExpiredRenew();
        if (freshToken) {
          currentToken = freshToken;
          continue;
        }
      }
      return {
        ok: false,
        status: 401,
        eventId,
        deleted: false,
        authExpired: true,
        error: 'Google Calendar authorization expired (401). Please reconnect.'
      };
    }

    if (res.status === 403) {
      const payload = await res.json().catch(() => null);
      const classified = classifyGoogleCalendar403Error(payload);
      if (isTransient403RateLimit(classified) && attempt < maxRetries) {
        attempt++;
        const retryAfterHeader = res.headers?.get?.('Retry-After');
        const retryAfterMs = Math.min(4000, parseCalendarRetryAfterMs43(retryAfterHeader)); // R43
        await sleepCalendarMs(Math.max(retryAfterMs, baseDelayMs * attempt));
        continue;
      }
      return {
        ok: false,
        status: 403,
        eventId,
        deleted: false,
        permissionDenied: classified.permissionDenied,
        rateLimited: classified.code === 'CALENDAR_QUOTA_EXCEEDED',
        error: classified.error
      };
    }

    // 404 or 410: verify via GET before declaring already deleted
    if (res.status === 404 || res.status === 410) {
      try {
        const verifyRes = await fetchCalendarWithTimeout(fetchFn, url, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${currentToken}`,
            Accept: 'application/json'
          }
        });
        if (verifyRes.status === 404 || verifyRes.status === 410) {
          return { ok: true, status: verifyRes.status, eventId, deleted: true, alreadyDeleted: true };
        }
        if (verifyRes.ok) {
          const evtJson = await verifyRes.json().catch(() => ({}));
          if (evtJson?.status === 'cancelled') {
            return { ok: true, status: 410, eventId, deleted: true, alreadyDeleted: true };
          }
          return {
            ok: false,
            status: 409,
            eventId,
            deleted: false,
            error: `Google Calendar DELETE returned ${res.status} for event ${eventId}, but GET verification shows it still exists.`
          };
        }
        return {
          ok: false,
          status: verifyRes.status,
          eventId,
          deleted: false,
          authExpired: verifyRes.status === 401,
          permissionDenied: verifyRes.status === 403,
          error: `Unable to verify ${res.status} deletion for Calendar event ${eventId} (GET HTTP ${verifyRes.status}).`
        };
      } catch (err: any) {
        return {
          ok: false,
          status: 0,
          eventId,
          deleted: false,
          error: sanitizeDiagnosticText(err?.message) || `Network error verifying Calendar event ${eventId} deletion.`
        };
      }
    }

    if ((res.status === 429 || res.status >= 500) && attempt < maxRetries) {
      attempt++;
      const retryAfterHeader = res.headers?.get?.('Retry-After');
      const retryAfterMs = Math.min(4000, parseCalendarRetryAfterMs43(retryAfterHeader)); // R43
      await sleepCalendarMs(Math.max(retryAfterMs, baseDelayMs * attempt));
      continue;
    }

    return {
      ok: false,
      status: res.status,
      eventId,
      deleted: false,
      rateLimited: res.status === 429,
      error: `Failed to delete Google Calendar event ${eventId} (HTTP ${res.status}).`
    };
  }
}
