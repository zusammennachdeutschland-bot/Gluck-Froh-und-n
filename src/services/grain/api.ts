// Internal Grain API client: runtime, auth token, request building, scoped
// operations, diagnostics and connection probing.

import { GrainCapabilityReport, GrainCapabilityState } from '../../types';
import { auth } from '../../shared/firebaseCloudSync';
import { isAndroidNativePlatform } from '../../shared/googleCredentialAuthPlugin';
import { __getGrainNativeTestAdapter, GrainBridgeOperation, GrainBridgeOperationResult, invokeAndroidGrainDisconnect, invokeAndroidGrainGetStatus, invokeAndroidGrainOperation, invokeAndroidGrainSaveToken } from '../../shared/grainSecureBridgePlugin';
import type { GrainRuntimeType, GrainDiscoveryDiagnosticStepResult, GrainIntegrationMetaState, GrainServiceTestAdapter } from './types';
import { GRAIN_LOCAL_META_KEY, GRAIN_LOCAL_DISCOVERED_KEY, grainMemoryFallbacks } from './storage';
import { clearEphemeralTranscriptCache, extractGrainAiSummaryText } from './aiNotes';

export function createDefaultCapabilityReport(): GrainCapabilityReport {
  return {
    tokenAuthentication: 'unknown',
    personalApiScope: 'unknown',
    recordingDiscovery: 'unknown',
    recordingUrls: 'unknown',
    zoomCalendarMetadata: 'unknown',
    participants: 'unknown',
    aiSummaries: 'unknown',
    transcriptAccess: 'unknown',
    pagination: 'unknown'
  };
}

let grainServiceTestAdapter: GrainServiceTestAdapter | null = null;

export function __setGrainServiceTestAdapter(adapter: GrainServiceTestAdapter | null): void {
  grainServiceTestAdapter = adapter;
}

// Local web session token cache (in-memory only, for localhost Express proxy auth when Firebase Auth is not signed in)
let cachedWebLoopbackSessionToken: string | null = null;

/**
 * S7-64: random per-install device id for the loopback-dev session
 * fallback (was the predictable constant 'web_teacher', so the vault
 * uid local_web_teacher was guessable by anyone). Persisted so the
 * same browser keeps its local vault entry across reloads. Signed-in
 * use never touches this — Firebase Bearer is preferred above.
 */
function getOrCreateGrainDeviceId(): string {
  const KEY = 'glueck_grain_device_id';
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

export function detectGrainRuntime(): GrainRuntimeType {
  if (grainServiceTestAdapter?.runtime) {
    return grainServiceTestAdapter.runtime;
  }
  if (__getGrainNativeTestAdapter()?.isAndroidNative?.()) {
    return 'android';
  }
  if (typeof window !== 'undefined') {
    const win = window as any;
    if (win.electronBridge && win.electronBridge.isElectron && win.electronBridge.grain) {
      return 'electron';
    }
    if (isAndroidNativePlatform()) {
      return 'android';
    }
    const proto = window.location?.protocol || '';
    if (proto === 'http:' || proto === 'https:') {
      return 'web';
    }
  }
  return 'unsupported';
}

/**
 * Strips any potential token or secret from error strings or log messages (Section 5 & 16).
 */
export function redactGrainSecrets(input: unknown): string {
  const raw = typeof input === 'string' ? input : String((input as any)?.message || input || '');
  return raw
    .replace(/grain_pat_[a-zA-Z0-9_-]+/gi, 'grain_pat_[REDACTED]')
    .replace(/Bearer\s+[a-zA-Z0-9._-]+/gi, 'Bearer [REDACTED]');
}

/**
 * Loads non-sensitive UI metadata (enabled flag, last sync timestamp, capability statuses).
 * Strictly validates that no token or transcript is present.
 */
export function loadGrainIntegrationMeta(): GrainIntegrationMetaState {
  const runtime = detectGrainRuntime();
  const base: GrainIntegrationMetaState = {
    enabled: true,
    connected: false,
    runtime,
    secureStorageAvailable: runtime !== 'unsupported',
    hasToken: false,
    maskedToken: null,
    tokenScope: null,
    grainUserId: null,
    tokenName: null,
    lastSuccessfulSyncAt: null,
    lastError: null,
    lastErrorCode: null,
    lastProbeRecordingsCount: null,
    lastDiagnostics: [],
    capabilities: createDefaultCapabilityReport()
  };

  if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
    return base;
  }

  try {
    const raw = localStorage.getItem(GRAIN_LOCAL_META_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return base;
    return {
      ...base,
      enabled: parsed.enabled !== false,
      connected: Boolean(parsed.connected),
      hasToken: Boolean(parsed.hasToken),
      maskedToken: typeof parsed.maskedToken === 'string' ? redactGrainSecrets(parsed.maskedToken) : null,
      tokenScope: typeof parsed.tokenScope === 'string' ? parsed.tokenScope : null,
      grainUserId: typeof parsed.grainUserId === 'string' ? parsed.grainUserId : null,
      tokenName: typeof parsed.tokenName === 'string' ? parsed.tokenName : null,
      lastSuccessfulSyncAt: typeof parsed.lastSuccessfulSyncAt === 'string' ? parsed.lastSuccessfulSyncAt : null,
      lastError: typeof parsed.lastError === 'string' ? redactGrainSecrets(parsed.lastError) : null,
      lastErrorCode: typeof parsed.lastErrorCode === 'string' ? parsed.lastErrorCode : null,
      lastProbeRecordingsCount: typeof parsed.lastProbeRecordingsCount === 'number' ? parsed.lastProbeRecordingsCount : null,
      lastDiagnostics: Array.isArray(parsed.lastDiagnostics) ? parsed.lastDiagnostics : [],
      capabilities: {
        ...createDefaultCapabilityReport(),
        ...(parsed.capabilities && typeof parsed.capabilities === 'object' ? parsed.capabilities : {})
      }
    };
  } catch {
    return base;
  }
}

export function saveGrainIntegrationMeta(next: Partial<GrainIntegrationMetaState>): GrainIntegrationMetaState {
  const current = loadGrainIntegrationMeta();
  const merged: GrainIntegrationMetaState = {
    ...current,
    ...next,
    lastError: next.lastError !== undefined ? (next.lastError ? redactGrainSecrets(next.lastError) : null) : current.lastError,
    capabilities: next.capabilities ? { ...current.capabilities, ...next.capabilities } : current.capabilities
  };

  // Never allow a raw unmasked token in maskedToken
  if (merged.maskedToken && !merged.maskedToken.includes('•')) {
    merged.maskedToken = 'grain_pat_••••••••';
  }

  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    try {
      const safeToStore = {
        enabled: merged.enabled,
        connected: merged.connected,
        hasToken: merged.hasToken,
        maskedToken: merged.maskedToken,
        tokenScope: merged.tokenScope,
        grainUserId: merged.grainUserId,
        tokenName: merged.tokenName,
        lastSuccessfulSyncAt: merged.lastSuccessfulSyncAt,
        lastError: merged.lastError,
        lastErrorCode: merged.lastErrorCode,
        lastProbeRecordingsCount: merged.lastProbeRecordingsCount ?? null,
        lastDiagnostics: merged.lastDiagnostics ?? [],
        capabilities: merged.capabilities
      };
      localStorage.setItem(GRAIN_LOCAL_META_KEY, JSON.stringify(safeToStore));
    } catch {
      // Ignore storage quota errors
    }
  }
  return merged;
}

async function buildWebProxyAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Grain-Local-Client': 'glueck-web'
  };
  try {
    const currentUser = auth?.currentUser;
    if (currentUser && typeof currentUser.getIdToken === 'function') {
      const idToken = await currentUser.getIdToken();
      if (idToken) {
        headers['Authorization'] = `Bearer ${idToken}`;
        headers['X-Owner-Uid'] = currentUser.uid;
        return headers;
      }
    }
  } catch {
    // Fallback to local loopback session token if on localhost
  }

  if (cachedWebLoopbackSessionToken) {
    headers['X-Grain-Session-Token'] = cachedWebLoopbackSessionToken;
    return headers;
  }

  if (typeof window !== 'undefined' && typeof fetch === 'function') {
    try {
      const res = await fetch('/api/grain/session', {
        method: 'POST',
        signal: grainFetchTimeoutSignal(),
        headers: {
          'Content-Type': 'application/json',
          'X-Grain-Local-Client': 'glueck-web'
        },
        body: JSON.stringify({ deviceId: getOrCreateGrainDeviceId() })
      });
      if (res.ok) {
        const data = await res.json();
        if (typeof data?.sessionToken === 'string' && data.sessionToken) {
          cachedWebLoopbackSessionToken = data.sessionToken;
          headers['X-Grain-Session-Token'] = data.sessionToken;
        }
      }
    } catch {
      // Ignore session acquisition error
    }
  }

  return headers;
}

export async function refreshGrainRuntimeStatus(): Promise<GrainIntegrationMetaState> {
  const runtime = detectGrainRuntime();
  if (runtime === 'unsupported') {
    return saveGrainIntegrationMeta({
      runtime: 'unsupported',
      secureStorageAvailable: false,
      connected: false,
      hasToken: false,
      maskedToken: null
    });
  }

  try {
    if (grainServiceTestAdapter?.getStatus) {
      const st = await grainServiceTestAdapter.getStatus();
      return saveGrainIntegrationMeta({
        runtime,
        secureStorageAvailable: st.secureStorageAvailable,
        hasToken: st.hasToken,
        maskedToken: st.maskedToken || null,
        connected: st.hasToken && loadGrainIntegrationMeta().connected
      });
    }

    if (runtime === 'electron') {
      const st = await (window as any).electronBridge.grain.getStatus();
      return saveGrainIntegrationMeta({
        runtime: 'electron',
        secureStorageAvailable: Boolean(st?.secureStorageAvailable),
        hasToken: Boolean(st?.hasToken),
        maskedToken: st?.maskedToken || null,
        connected: Boolean(st?.hasToken) && loadGrainIntegrationMeta().connected
      });
    }

    if (runtime === 'android') {
      const st = await invokeAndroidGrainGetStatus();
      return saveGrainIntegrationMeta({
        runtime: 'android',
        secureStorageAvailable: Boolean(st?.secureStorageAvailable),
        hasToken: Boolean(st?.hasToken),
        maskedToken: st?.maskedToken || null,
        connected: Boolean(st?.hasToken) && loadGrainIntegrationMeta().connected
      });
    }

    if (runtime === 'web') {
      const headers = await buildWebProxyAuthHeaders();
      const res = await fetch('/api/grain/status', { method: 'GET', headers, signal: grainFetchTimeoutSignal() });
      if (!res.ok) {
        return saveGrainIntegrationMeta({
          runtime: 'web',
          secureStorageAvailable: true,
          hasToken: false,
          connected: false
        });
      }
      const data = await res.json();
      return saveGrainIntegrationMeta({
        runtime: 'web',
        secureStorageAvailable: Boolean(data?.secureStorageAvailable),
        hasToken: Boolean(data?.hasToken),
        maskedToken: data?.maskedToken || null,
        connected: Boolean(data?.hasToken) && loadGrainIntegrationMeta().connected
      });
    }
  } catch (err) {
    return saveGrainIntegrationMeta({
      runtime,
      lastError: redactGrainSecrets(err),
      lastErrorCode: 'STATUS_CHECK_FAILED'
    });
  }

  return loadGrainIntegrationMeta();
}

/**
 * Normalizes a user-pasted Grain Personal Access Token:
 * - Removes invisible Unicode zero-width and RTL/LTR directional marks common on Arabic/mobile clipboards
 * - Strips optional "Authorization:" / "Bearer " prefixes and surrounding quotes
 * - Extracts embedded `grain_pat_...` token if present, or strips accidental line-wrap spaces
 */
export function normalizeGrainPersonalTokenInput(rawInput: unknown): string {
  let str = String(rawInput ?? '')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00A0]/g, '')
    .trim();

  str = str.replace(/^["'`]+|["'`]+$/g, '').trim();
  str = str.replace(/^Authorization\s*:\s*/i, '').trim();
  str = str.replace(/^Bearer\s+/i, '').trim();
  str = str.replace(/^["'`]+|["'`]+$/g, '').trim();

  const patMatch = str.match(/grain_pat_[A-Za-z0-9._~+/=-]+/i);
  if (patMatch && patMatch[0]) {
    return patMatch[0];
  }

  return str.replace(/\s+/g, '');
}

export async function saveGrainPersonalToken(rawToken: string): Promise<{
  success: boolean;
  state: GrainIntegrationMetaState;
  error?: string;
  errorCode?: string;
}> {
  const cleanToken = normalizeGrainPersonalTokenInput(rawToken);
  if (!cleanToken || cleanToken.length < 6) {
    const state = saveGrainIntegrationMeta({
      lastError: 'Invalid Grain Personal Access Token format.',
      lastErrorCode: 'INVALID_TOKEN_FORMAT'
    });
    return {
      success: false,
      state,
      error: 'Invalid Grain Personal Access Token format.',
      errorCode: 'INVALID_TOKEN_FORMAT'
    };
  }

  const runtime = detectGrainRuntime();
  if (runtime === 'unsupported') {
    const state = saveGrainIntegrationMeta({
      runtime: 'unsupported',
      secureStorageAvailable: false,
      hasToken: false,
      connected: false,
      lastError: 'Current runtime does not support secure credential storage.',
      lastErrorCode: 'UNSUPPORTED_RUNTIME'
    });
    return {
      success: false,
      state,
      error: 'Current runtime does not support secure credential storage.',
      errorCode: 'UNSUPPORTED_RUNTIME'
    };
  }

  try {
    if (grainServiceTestAdapter?.saveToken) {
      const saved = await grainServiceTestAdapter.saveToken(cleanToken);
      const state = saveGrainIntegrationMeta({
        runtime,
        secureStorageAvailable: saved.secureStorageAvailable,
        hasToken: saved.hasToken,
        maskedToken: saved.maskedToken,
        lastError: null,
        lastErrorCode: null
      });
      return { success: true, state };
    }

    if (runtime === 'electron') {
      const saved = await (window as any).electronBridge.grain.saveToken(cleanToken);
      const state = saveGrainIntegrationMeta({
        runtime: 'electron',
        secureStorageAvailable: Boolean(saved?.secureStorageAvailable),
        hasToken: Boolean(saved?.hasToken),
        maskedToken: saved?.maskedToken || 'grain_pat_••••••••',
        lastError: null,
        lastErrorCode: null
      });
      return { success: true, state };
    }

    if (runtime === 'android') {
      const saved = await invokeAndroidGrainSaveToken(cleanToken);
      const state = saveGrainIntegrationMeta({
        runtime: 'android',
        secureStorageAvailable: Boolean(saved?.secureStorageAvailable),
        hasToken: Boolean(saved?.hasToken),
        maskedToken: saved?.maskedToken || 'grain_pat_••••••••',
        lastError: null,
        lastErrorCode: null
      });
      return { success: true, state };
    }

    if (runtime === 'web') {
      const headers = await buildWebProxyAuthHeaders();
      const res = await fetch('/api/grain/connect', {
        method: 'POST',
        signal: grainFetchTimeoutSignal(),
        headers,
        body: JSON.stringify({ token: cleanToken })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.saved) {
        const errMsg = redactGrainSecrets(data?.error || 'Failed to store token on server proxy.');
        const errCode = String(data?.code || 'SAVE_FAILED');
        const state = saveGrainIntegrationMeta({
          lastError: errMsg,
          lastErrorCode: errCode
        });
        return { success: false, state, error: errMsg, errorCode: errCode };
      }
      const state = saveGrainIntegrationMeta({
        runtime: 'web',
        secureStorageAvailable: true,
        hasToken: true,
        maskedToken: data.maskedToken || 'grain_pat_••••••••',
        lastError: null,
        lastErrorCode: null
      });
      return { success: true, state };
    }
  } catch (err: any) {
    const errMsg = redactGrainSecrets(err);
    const errCode = String(err?.code || 'SECURE_STORAGE_FAILED');
    const state = saveGrainIntegrationMeta({
      lastError: errMsg,
      lastErrorCode: errCode
    });
    return { success: false, state, error: errMsg, errorCode: errCode };
  }

  return {
    success: false,
    state: loadGrainIntegrationMeta(),
    error: 'Unsupported runtime',
    errorCode: 'UNSUPPORTED_RUNTIME'
  };
}

export async function disconnectGrainAccount(): Promise<GrainIntegrationMetaState> {
  const runtime = detectGrainRuntime();
  clearEphemeralTranscriptCache();
  cachedWebLoopbackSessionToken = null;

  try {
    if (grainServiceTestAdapter?.disconnect) {
      await grainServiceTestAdapter.disconnect();
    } else if (runtime === 'electron' && typeof window !== 'undefined' && (window as any).electronBridge?.grain) {
      await (window as any).electronBridge.grain.disconnect();
    } else if (runtime === 'android') {
      await invokeAndroidGrainDisconnect();
    } else if (runtime === 'web' && typeof fetch === 'function') {
      const headers = await buildWebProxyAuthHeaders();
      await fetch('/api/grain/disconnect', { method: 'POST', headers, signal: grainFetchTimeoutSignal() });
    }
  } catch {
    // Proceed with local cleanup even if remote disconnect fails
  }

  grainMemoryFallbacks.discovered = [];
  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(GRAIN_LOCAL_DISCOVERED_KEY);
      localStorage.removeItem(GRAIN_LOCAL_META_KEY);
    } catch {
      // Ignore storage error
    }
  }

  return saveGrainIntegrationMeta({
    enabled: true,
    connected: false,
    hasToken: false,
    maskedToken: null,
    tokenScope: null,
    grainUserId: null,
    tokenName: null,
    lastSuccessfulSyncAt: null,
    lastError: null,
    lastErrorCode: null,
    capabilities: createDefaultCapabilityReport()
  });
}

const GRAIN_UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const GRAIN_FORBIDDEN_TOP_LEVEL_FILTER_KEYS = [
  'after_datetime',
  'before_datetime',
  'title_search',
  'participant_scope',
  'attendance',
  'team',
  'meeting_type'
] as const;

const GRAIN_ALLOWED_LIST_TOP_KEYS = new Set(['cursor', 'filter', 'include']);

const GRAIN_ALLOWED_DETAILS_TOP_KEYS = new Set(['include']);

const GRAIN_ALLOWED_FILTER_KEYS = new Set([
  'before_datetime',
  'after_datetime',
  'participant_scope',
  'title_search',
  'team',
  'meeting_type',
  'attendance'
]);

const GRAIN_DOCUMENTED_BOOLEAN_INCLUDE_KEYS = [
  'highlights',
  'participants',
  'ai_action_items',
  'ai_summary',
  'private_notes',
  'calendar_event',
  'hubspot',
  'screenshares',
  'sensitivity_matches'
] as const;

const GRAIN_ALLOWED_INCLUDE_KEYS = new Set<string>([
  ...GRAIN_DOCUMENTED_BOOLEAN_INCLUDE_KEYS,
  'ai_template_sections'
]);

export function formatGrainIso8601Timestamp(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const ms = Date.parse(trimmed);
  if (!Number.isFinite(ms)) return undefined;
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/**
 * Canonical request body builder shared across Web Proxy, Electron, and Android runtimes.
 * Enforces Grain Public API v2 (`2026-10-01`) schema (Part 6 — FIX-5 & Part 7):
 * - Only `cursor`, `filter`, and `include` at top level for `list_recordings`.
 * - Rejects top-level `after_datetime`, `before_datetime`, `title_search`, and any unknown keys.
 * - Rejects unknown filter keys and unknown include keys (e.g. `owners`, `tags`).
 * - Formats `ai_template_sections` as a documented object `{ format: 'json' | 'markdown' | 'text' }`, never a boolean.
 */
export function buildCanonicalGrainRequestBody(
  operation: GrainBridgeOperation,
  rawPayload?: any
): {
  valid: boolean;
  errorCode?: string;
  errorMessage?: string;
  bodyObject?: Record<string, any>;
  bodyJson?: string;
} {
  if (operation === 'token_info' || operation === 'recording_transcript') {
    return { valid: true };
  }

  const p =
    rawPayload && typeof rawPayload === 'object' && !Array.isArray(rawPayload)
      ? (rawPayload as Record<string, any>)
      : {};

  const sanitizeIncludeObj = (rawInc: any): Record<string, any> | undefined => {
    if (!rawInc || typeof rawInc !== 'object' || Array.isArray(rawInc)) {
      return undefined;
    }
    const out: Record<string, any> = {};
    for (const key of GRAIN_DOCUMENTED_BOOLEAN_INCLUDE_KEYS) {
      if (rawInc[key] === true) {
        out[key] = true;
      }
    }
    if (rawInc.ai_template_sections && typeof rawInc.ai_template_sections === 'object' && !Array.isArray(rawInc.ai_template_sections)) {
      const ats = rawInc.ai_template_sections;
      const cleanAts: Record<string, any> = {
        format: ats.format === 'json' || ats.format === 'markdown' || ats.format === 'text' ? ats.format : 'json'
      };
      if (Array.isArray(ats.allowed_sections)) {
        const secs = ats.allowed_sections
          .filter((s: unknown): s is string => typeof s === 'string' && s.trim().length > 0)
          .map((s: string) => s.trim());
        if (secs.length > 0) {
          cleanAts.allowed_sections = secs;
        }
      }
      out.ai_template_sections = cleanAts;
    } else if (rawInc.ai_template_sections === true) {
      out.ai_template_sections = { format: 'json' };
    }
    return Object.keys(out).length > 0 ? out : undefined;
  };

  if (operation === 'list_recordings') {
    for (const forbiddenTopKey of GRAIN_FORBIDDEN_TOP_LEVEL_FILTER_KEYS) {
      if (p[forbiddenTopKey] !== undefined) {
        return {
          valid: false,
          errorCode: 'INVALID_TOP_LEVEL_FILTER',
          errorMessage: `Field "${forbiddenTopKey}" must be nested inside "filter", not sent as a top-level field.`
        };
      }
    }

    for (const key of Object.keys(p)) {
      if (!GRAIN_ALLOWED_LIST_TOP_KEYS.has(key)) {
        return {
          valid: false,
          errorCode: 'UNKNOWN_FIELD_FORBIDDEN',
          errorMessage: `Unknown top-level field "${key}" is not allowed in list_recordings.`
        };
      }
    }

    if (p.filter !== undefined) {
      if (!p.filter || typeof p.filter !== 'object' || Array.isArray(p.filter)) {
        return {
          valid: false,
          errorCode: 'INVALID_FILTER_OBJECT',
          errorMessage: '"filter" must be a plain JSON object.'
        };
      }
      for (const fKey of Object.keys(p.filter)) {
        if (!GRAIN_ALLOWED_FILTER_KEYS.has(fKey)) {
          return {
            valid: false,
            errorCode: 'UNKNOWN_FILTER_FIELD',
            errorMessage: `Unknown filter field "${fKey}" is not allowed in Grain API v2.`
          };
        }
      }
    }

    if (p.include !== undefined) {
      if (!p.include || typeof p.include !== 'object' || Array.isArray(p.include)) {
        return {
          valid: false,
          errorCode: 'INVALID_INCLUDE_OBJECT',
          errorMessage: '"include" must be a plain JSON object.'
        };
      }
      for (const incKey of Object.keys(p.include)) {
        if (!GRAIN_ALLOWED_INCLUDE_KEYS.has(incKey)) {
          return {
            valid: false,
            errorCode: 'UNKNOWN_INCLUDE_FIELD',
            errorMessage: `Unknown include field "${incKey}" is not allowed in Grain API v2.`
          };
        }
      }
    }

    const bodyObject: Record<string, any> = {};
    if (typeof p.cursor === 'string' && p.cursor.trim()) {
      bodyObject.cursor = p.cursor.trim();
    }

    if (p.filter && typeof p.filter === 'object' && !Array.isArray(p.filter)) {
      const f: Record<string, any> = {};
      const beforeDt = formatGrainIso8601Timestamp(p.filter.before_datetime);
      if (beforeDt) f.before_datetime = beforeDt;
      const afterDt = formatGrainIso8601Timestamp(p.filter.after_datetime);
      if (afterDt) f.after_datetime = afterDt;
      if (p.filter.attendance === 'hosted' || p.filter.attendance === 'attended') {
        f.attendance = p.filter.attendance;
      }
      if (p.filter.participant_scope === 'internal' || p.filter.participant_scope === 'external') {
        f.participant_scope = p.filter.participant_scope;
      }
      if (typeof p.filter.title_search === 'string' && p.filter.title_search.trim()) {
        f.title_search = p.filter.title_search.trim();
      }
      if (typeof p.filter.team === 'string' && GRAIN_UUID_REGEX.test(p.filter.team.trim())) {
        f.team = p.filter.team.trim();
      }
      if (typeof p.filter.meeting_type === 'string' && GRAIN_UUID_REGEX.test(p.filter.meeting_type.trim())) {
        f.meeting_type = p.filter.meeting_type.trim();
      }
      if (Object.keys(f).length > 0) {
        bodyObject.filter = f;
      }
    }

    const cleanInclude = sanitizeIncludeObj(p.include);
    if (cleanInclude) {
      bodyObject.include = cleanInclude;
    }

    return {
      valid: true,
      bodyObject,
      bodyJson: JSON.stringify(bodyObject)
    };
  }

  if (operation === 'recording_details') {
    for (const key of Object.keys(p)) {
      if (!GRAIN_ALLOWED_DETAILS_TOP_KEYS.has(key)) {
        return {
          valid: false,
          errorCode: 'UNKNOWN_FIELD_FORBIDDEN',
          errorMessage: `Unknown top-level field "${key}" is not allowed in recording_details.`
        };
      }
    }
    if (p.include !== undefined) {
      if (!p.include || typeof p.include !== 'object' || Array.isArray(p.include)) {
        return {
          valid: false,
          errorCode: 'INVALID_INCLUDE_OBJECT',
          errorMessage: '"include" must be a plain JSON object.'
        };
      }
      for (const incKey of Object.keys(p.include)) {
        if (!GRAIN_ALLOWED_INCLUDE_KEYS.has(incKey)) {
          return {
            valid: false,
            errorCode: 'UNKNOWN_INCLUDE_FIELD',
            errorMessage: `Unknown include field "${incKey}" is not allowed in Grain API v2.`
          };
        }
      }
    }
    const bodyObject: Record<string, any> = {};
    const cleanInclude = sanitizeIncludeObj(p.include);
    if (cleanInclude) {
      bodyObject.include = cleanInclude;
    }
    return {
      valid: true,
      bodyObject,
      bodyJson: JSON.stringify(bodyObject)
    };
  }

  return { valid: true, bodyObject: {}, bodyJson: '{}' };
}

/**
 * Extracts a sanitized diagnostic message from a Grain API error payload without exposing
 * tokens, recording titles, participant names, or emails.
 */
function extractSanitizedGrainErrorDetail(parsedData: any): string {
  if (!parsedData || typeof parsedData !== 'object') return '';
  const parts: string[] = [];
  if (typeof parsedData.error === 'string' && parsedData.error.trim()) {
    parts.push(parsedData.error.trim());
  }
  const detailCandidate =
    parsedData.message ||
    parsedData.error_description ||
    parsedData.detail ||
    (typeof parsedData.details === 'string' ? parsedData.details : undefined);
  if (typeof detailCandidate === 'string' && detailCandidate.trim() && detailCandidate.trim() !== parsedData.error) {
    parts.push(detailCandidate.trim());
  } else if (Array.isArray(parsedData.errors) && parsedData.errors.length > 0) {
    const firstErr = parsedData.errors[0];
    const firstStr =
      typeof firstErr === 'string'
        ? firstErr
        : typeof firstErr?.message === 'string'
        ? `${firstErr.field ? `${firstErr.field}: ` : ''}${firstErr.message}`
        : '';
    if (firstStr.trim()) {
      parts.push(firstStr.trim());
    }
  }
  return redactGrainSecrets(parts.join(' — ')).slice(0, 260);
}

/**
 * Classifies an HTTP status and parsed Grain response according to Section 5 rules:
 * - HTTP 200 with valid response (including 0 recordings): 'available_tested'
 * - HTTP 400 / 'bad_request': 'failed' (NEVER 'restricted')
 * - HTTP 401: authentication failure ('failed')
 * - HTTP 403: 'restricted' only when response confirms permission/scope restriction; otherwise 'failed'
 * - HTTP 402: 'restricted' only when supported by the actual response; otherwise 'failed'
 * - HTTP 429: rate limited ('failed')
 * - Network errors: connection failure ('failed')
 */
export function classifyGrainOperationOutcome(options: {
  operation: GrainBridgeOperation;
  httpStatus: number;
  parsedData: any;
  retryAfter?: string;
}): {
  ok: boolean;
  capabilityState: GrainCapabilityState;
  errorCode: string | null;
  errorMessage: string | null;
} {
  const { operation, httpStatus, parsedData, retryAfter } = options;

  if (httpStatus >= 200 && httpStatus < 300) {
    if (operation === 'list_recordings') {
      const hasValidRecordingsArray = Boolean(
        parsedData &&
          typeof parsedData === 'object' &&
          (Array.isArray(parsedData.recordings) || Array.isArray(parsedData.data))
      );
      if (!hasValidRecordingsArray) {
        return {
          ok: false,
          capabilityState: 'failed',
          errorCode: 'INVALID_RESPONSE_SCHEMA',
          errorMessage: 'Grain API returned HTTP 200 without a recordings array.'
        };
      }
    }
    return {
      ok: true,
      capabilityState: 'available_tested',
      errorCode: null,
      errorMessage: null
    };
  }

  const sanitizedDetail = extractSanitizedGrainErrorDetail(parsedData);
  const rawErrorField = typeof parsedData?.error === 'string' ? parsedData.error.trim().toLowerCase() : '';

  // Rule: Never classify HTTP 400 or "bad_request" as a plan restriction!
  if (httpStatus === 400 || rawErrorField === 'bad_request') {
    return {
      ok: false,
      capabilityState: 'failed',
      errorCode: 'BAD_REQUEST',
      errorMessage: sanitizedDetail
        ? `Grain API rejected the request schema (HTTP ${httpStatus || 400}): ${sanitizedDetail}`
        : `Grain API rejected the request schema (HTTP ${httpStatus || 400}: bad_request).`
    };
  }

  if (httpStatus === 401 || rawErrorField === 'unauthorized' || rawErrorField === 'invalid_token') {
    return {
      ok: false,
      capabilityState: 'failed',
      errorCode: 'INVALID_TOKEN',
      errorMessage: sanitizedDetail
        ? `Authentication failed (HTTP 401): ${sanitizedDetail}`
        : 'Invalid, expired, or revoked Grain Personal Access Token (HTTP 401).'
    };
  }

  if (httpStatus === 402) {
    const confirmsPlanOrPayment =
      rawErrorField.includes('payment') ||
      rawErrorField.includes('plan') ||
      rawErrorField.includes('quota') ||
      rawErrorField.includes('subscription') ||
      rawErrorField.includes('upgrade') ||
      /payment|plan|quota|subscription|upgrade|tier|billing/i.test(sanitizedDetail);
    return {
      ok: false,
      capabilityState: confirmsPlanOrPayment ? 'restricted' : 'failed',
      errorCode: confirmsPlanOrPayment ? 'PLAN_QUOTA_RESTRICTED' : 'UPSTREAM_ERROR',
      errorMessage: confirmsPlanOrPayment
        ? `Restricted by Grain plan or quota (HTTP 402)${sanitizedDetail ? `: ${sanitizedDetail}` : '.'}`
        : `Grain API returned HTTP 402${sanitizedDetail ? `: ${sanitizedDetail}` : '.'}`
    };
  }

  if (httpStatus === 403) {
    const confirmsPermissionRestriction =
      rawErrorField === 'forbidden' ||
      rawErrorField.includes('permission') ||
      rawErrorField.includes('scope') ||
      rawErrorField.includes('access_denied') ||
      rawErrorField.includes('restricted') ||
      rawErrorField.includes('not_allowed') ||
      /forbidden|permission|scope|access|restricted|workspace|plan/i.test(sanitizedDetail);
    const code =
      operation === 'recording_transcript'
        ? confirmsPermissionRestriction
          ? 'TRANSCRIPT_RESTRICTED'
          : 'UPSTREAM_ERROR'
        : confirmsPermissionRestriction
        ? 'ACCESS_RESTRICTED'
        : 'UPSTREAM_ERROR';
    return {
      ok: false,
      capabilityState: confirmsPermissionRestriction ? 'restricted' : 'failed',
      errorCode: code,
      errorMessage: confirmsPermissionRestriction
        ? `Permission restriction confirmed by Grain (HTTP 403)${sanitizedDetail ? `: ${sanitizedDetail}` : '.'}`
        : `Grain API returned HTTP 403${sanitizedDetail ? `: ${sanitizedDetail}` : '.'}`
    };
  }

  if (httpStatus === 404) {
    return {
      ok: false,
      capabilityState: 'failed',
      errorCode: 'RECORDING_INACCESSIBLE',
      errorMessage: sanitizedDetail || 'Recording is no longer accessible or was deleted (HTTP 404).'
    };
  }

  if (httpStatus === 429 || rawErrorField === 'rate_limited' || rawErrorField === 'too_many_requests') {
    return {
      ok: false,
      capabilityState: 'failed',
      errorCode: 'RATE_LIMITED',
      errorMessage: `Grain API rate limit reached (HTTP 429).${retryAfter ? ` Retry after ${retryAfter}s.` : ''}`
    };
  }

  if (httpStatus === 0 || httpStatus === 502 || httpStatus === 503 || httpStatus === 504 || rawErrorField === 'network_error') {
    return {
      ok: false,
      capabilityState: 'failed',
      errorCode: 'NETWORK_ERROR',
      errorMessage: sanitizedDetail || 'Connection failure while contacting Grain API.'
    };
  }

  return {
    ok: false,
    capabilityState: 'failed',
    errorCode: 'UPSTREAM_ERROR',
    errorMessage: sanitizedDetail || `Grain API request failed (HTTP ${httpStatus}).`
  };
}

/** Shared 20s timeout for Grain HTTP calls (P1-N1): a hung request must never
 *  leave the lesson report stuck in `loading` forever. Falls back to a manual
 *  AbortController on runtimes without `AbortSignal.timeout`. */
export function grainFetchTimeoutSignal(timeoutMs = 20000): AbortSignal {
  const maybeTimeout = (AbortSignal as unknown as { timeout?: (ms: number) => AbortSignal }).timeout;
  if (typeof maybeTimeout === 'function') return maybeTimeout(timeoutMs);
  const controller = new AbortController();
  setTimeout(() => controller.abort(), timeoutMs);
  return controller.signal;
}

export async function executeScopedGrainOperation(options: {
  operation: GrainBridgeOperation;
  recordingId?: string;
  payload?: any;
  signal?: AbortSignal;
}): Promise<{
  ok: boolean;
  httpStatus: number;
  retryAfter?: string;
  data?: any;
  errorCode?: string;
  errorMessage?: string;
  capabilityState?: GrainCapabilityState;
  requestBodyJson?: string;
}> {
  const runtime = detectGrainRuntime();
  if (runtime === 'unsupported') {
    return {
      ok: false,
      httpStatus: 0,
      errorCode: 'UNSUPPORTED_RUNTIME',
      errorMessage: 'Grain integration is not supported in this runtime.',
      capabilityState: 'unsupported'
    };
  }

  const canonical = buildCanonicalGrainRequestBody(options.operation, options.payload);
  if (!canonical.valid) {
    return {
      ok: false,
      httpStatus: 400,
      errorCode: canonical.errorCode || 'BAD_REQUEST',
      errorMessage: canonical.errorMessage || 'Invalid Grain request body.',
      capabilityState: 'failed'
    };
  }

  const payloadJson = canonical.bodyJson || '{}';
  const payloadObj = canonical.bodyObject || {};

  try {
    let rawResult: GrainBridgeOperationResult;

    if (grainServiceTestAdapter?.executeOperation) {
      rawResult = await grainServiceTestAdapter.executeOperation({
        operation: options.operation,
        recordingId: options.recordingId,
        payload: payloadObj,
        payloadJson
      });
    } else if (runtime === 'electron') {
      rawResult = await (window as any).electronBridge.grain.executeOperation({
        operation: options.operation,
        recordingId: options.recordingId,
        payloadJson
      });
    } else if (runtime === 'android') {
      rawResult = await invokeAndroidGrainOperation({
        operation: options.operation,
        recordingId: options.recordingId,
        payloadJson
      });
    } else {
      const headers = await buildWebProxyAuthHeaders();
      const res = await fetch('/api/grain/execute', {
        method: 'POST',
        signal: options.signal ?? grainFetchTimeoutSignal(),
        headers,
        body: JSON.stringify({
          operation: options.operation,
          recordingId: options.recordingId,
          payload: payloadObj
        })
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        const proxyStatus = res.status;
        return {
          ok: false,
          httpStatus: proxyStatus,
          errorCode: String(errBody?.code || (proxyStatus === 400 ? 'BAD_REQUEST' : 'PROXY_ERROR')),
          errorMessage: redactGrainSecrets(errBody?.error || `HTTP ${proxyStatus}`),
          capabilityState: 'failed',
          requestBodyJson: payloadJson
        };
      }
      rawResult = await res.json();
    }

    const status = Number(rawResult?.httpStatus || 0);
    let parsedData: any = null;
    if (typeof rawResult?.bodyText === 'string' && rawResult.bodyText.trim()) {
      try {
        parsedData = JSON.parse(rawResult.bodyText);
      } catch {
        parsedData = { rawText: rawResult.bodyText.slice(0, 500) };
      }
    }

    const classified = classifyGrainOperationOutcome({
      operation: options.operation,
      httpStatus: status,
      parsedData,
      retryAfter: rawResult?.retryAfter
    });

    if (classified.ok) {
      return {
        ok: true,
        httpStatus: status,
        retryAfter: rawResult?.retryAfter,
        data: parsedData,
        capabilityState: classified.capabilityState,
        requestBodyJson: payloadJson
      };
    }

    return {
      ok: false,
      httpStatus: status,
      retryAfter: rawResult?.retryAfter,
      errorCode: classified.errorCode || 'UPSTREAM_ERROR',
      errorMessage: classified.errorMessage || 'Grain API request failed.',
      capabilityState: classified.capabilityState,
      requestBodyJson: payloadJson
    };
  } catch (err: any) {
    return {
      ok: false,
      httpStatus: 0,
      errorCode: String(err?.code || 'NETWORK_ERROR'),
      errorMessage: redactGrainSecrets(err?.message || 'Network error while contacting Grain API.'),
      capabilityState: 'failed',
      requestBodyJson: payloadJson
    };
  }
}

/**
 * Executes the 4-step Recording Discovery diagnostic isolation sequence (Section 3):
 * - Test A: POST recordings with body "{}"
 * - Test B: POST recordings with '{"include":{"participants":true}}'
 * - Test C: POST recordings with a valid documented filter inside "filter"
 * - Test D: Test cursor pagination only if Test A returns a valid cursor
 *
 * Records sanitized status, error code, message, recordings array presence, and cursor presence.
 * Never logs or exposes recording titles, participant names, emails, tokens, or private details.
 */
export async function runGrainRecordingDiscoveryDiagnostics(): Promise<{
  steps: GrainDiscoveryDiagnosticStepResult[];
  testAResponseData: any;
  testBResponseData: any;
}> {
  const steps: GrainDiscoveryDiagnosticStepResult[] = [];

  const runSingleStep = async (
    testId: GrainDiscoveryDiagnosticStepResult['testId'],
    description: string,
    payload: Record<string, any>
  ): Promise<{ step: GrainDiscoveryDiagnosticStepResult; data: any }> => {
    const startMs = Date.now();
    const res = await executeScopedGrainOperation({
      operation: 'list_recordings',
      payload
    });
    const durationMs = Math.max(1, Date.now() - startMs);
    const recordingsArr = Array.isArray(res.data?.recordings)
      ? res.data.recordings
      : Array.isArray(res.data?.data)
      ? res.data.data
      : null;
    const hasRecordingsArray = Array.isArray(recordingsArr);
    const recordingsCount = hasRecordingsArray ? recordingsArr.length : 0;
    const cursorVal = res.data?.cursor ?? res.data?.next_cursor ?? null;
    const hasCursor = typeof cursorVal === 'string' && cursorVal.trim().length > 0;

    const sanitizedMessage = res.ok
      ? `HTTP ${res.httpStatus} OK — recordings array present (${recordingsCount} recording(s)), cursor: ${hasCursor ? 'present' : 'null'}`
      : redactGrainSecrets(res.errorMessage || `HTTP ${res.httpStatus} failed`);

    return {
      step: {
        testId,
        description,
        requestBody: res.requestBodyJson || JSON.stringify(payload),
        httpStatus: res.httpStatus,
        errorCode: res.ok ? null : res.errorCode || 'FAILED',
        sanitizedMessage,
        hasRecordingsArray,
        recordingsCount,
        hasCursor,
        durationMs
      },
      data: res.data
    };
  };

  // Test A: Minimal "{}" request
  const resA = await runSingleStep('Test A', 'Minimal POST /_/public-api/v2/recordings with "{}"', {});
  steps.push(resA.step);

  // Test B: Documented include '{"include":{"participants":true}}'
  const resB = await runSingleStep(
    'Test B',
    'POST /_/public-api/v2/recordings with {"include":{"participants":true}}',
    { include: { participants: true } }
  );
  steps.push(resB.step);

  // Test C: Valid documented filter inside "filter"
  const resC = await runSingleStep(
    'Test C',
    'POST /_/public-api/v2/recordings with documented filter {"filter":{"title_search":"a"}}',
    { filter: { title_search: 'a' } }
  );
  steps.push(resC.step);

  // Test D: Cursor pagination ONLY if Test A returned a valid cursor
  const firstCursor =
    typeof resA.data?.cursor === 'string' && resA.data.cursor.trim()
      ? resA.data.cursor.trim()
      : typeof resA.data?.next_cursor === 'string' && resA.data.next_cursor.trim()
      ? resA.data.next_cursor.trim()
      : null;

  if (firstCursor) {
    const resD = await runSingleStep(
      'Test D',
      'POST /_/public-api/v2/recordings cursor pagination test',
      { cursor: firstCursor }
    );
    steps.push(resD.step);
  } else {
    steps.push({
      testId: 'Test D',
      description: 'POST /_/public-api/v2/recordings cursor pagination test',
      requestBody: '{"cursor":"<none>"}',
      httpStatus: 200,
      errorCode: null,
      sanitizedMessage: 'Skipped: Test A did not return a next-page cursor (all recordings fit on page 1).',
      hasRecordingsArray: false,
      recordingsCount: 0,
      hasCursor: false,
      durationMs: 0,
      skipped: true
    });
  }

  return {
    steps,
    testAResponseData: resA.data,
    testBResponseData: resB.data
  };
}

/**
 * Probes actual account capabilities via `GET /_/public-api/v2/token-info`,
 * the 4-step Recording Discovery diagnostic sequence (`POST /_/public-api/v2/recordings`),
 * and (only if at least one recording exists) `POST /_/public-api/v2/recordings/:id` and
 * `GET /_/public-api/v2/recordings/:id/transcript`.
 * Never marks an untested capability as `available_tested`.
 */
export async function testAndProbeGrainConnection(): Promise<{
  connected: boolean;
  state: GrainIntegrationMetaState;
  error?: string;
}> {
  const capabilities = createDefaultCapabilityReport();
  capabilities.probedAt = new Date().toISOString();

  // 1. Validate Token Info
  const tokenRes = await executeScopedGrainOperation({ operation: 'token_info' });
  if (!tokenRes.ok || !tokenRes.data) {
    capabilities.tokenAuthentication = tokenRes.capabilityState || 'failed';
    const state = saveGrainIntegrationMeta({
      connected: false,
      capabilities,
      lastProbeRecordingsCount: null,
      lastDiagnostics: [],
      lastError: tokenRes.errorMessage || 'Token validation failed.',
      lastErrorCode: tokenRes.errorCode || 'INVALID_TOKEN'
    });
    return { connected: false, state, error: state.lastError || undefined };
  }

  capabilities.tokenAuthentication = 'available_tested';
  const scope = String(tokenRes.data.scope || tokenRes.data.type || 'personal').toLowerCase();
  const isPersonalScope = scope.includes('personal');
  capabilities.personalApiScope = isPersonalScope ? 'available_tested' : 'unknown';

  // 2. Run 4-Step Recording Discovery Isolation Sequence (Test A, Test B, Test C, Test D)
  const diag = await runGrainRecordingDiscoveryDiagnostics();
  const stepA = diag.steps[0];
  const stepB = diag.steps[1];
  const stepD = diag.steps[3];

  // If Test A failed, classify accurately using Section 5 rules (never classify 400 bad_request as restricted!)
  if (!stepA || stepA.errorCode !== null) {
    const failedOutcome = classifyGrainOperationOutcome({
      operation: 'list_recordings',
      httpStatus: stepA?.httpStatus || 0,
      parsedData: diag.testAResponseData
    });
    capabilities.recordingDiscovery = failedOutcome.capabilityState;
    if (stepA?.httpStatus === 401) {
      capabilities.tokenAuthentication = 'failed';
    }
    const state = saveGrainIntegrationMeta({
      connected: stepA?.httpStatus !== 401,
      tokenScope: scope,
      grainUserId: tokenRes.data.user_id ? String(tokenRes.data.user_id) : null,
      tokenName: tokenRes.data.name ? String(tokenRes.data.name) : null,
      lastProbeRecordingsCount: null,
      lastDiagnostics: diag.steps,
      capabilities,
      lastError: stepA?.sanitizedMessage || failedOutcome.errorMessage || 'Recording discovery failed.',
      lastErrorCode: stepA?.errorCode || failedOutcome.errorCode || 'BAD_REQUEST'
    });
    return { connected: state.connected, state, error: state.lastError || undefined };
  }

  // Test A succeeded with HTTP 200 and a valid recordings array (even if 0 recordings!)
  capabilities.recordingDiscovery = 'available_tested';

  const rawRecordingsA = Array.isArray(diag.testAResponseData?.recordings)
    ? diag.testAResponseData.recordings
    : Array.isArray(diag.testAResponseData?.data)
    ? diag.testAResponseData.data
    : [];

  const rawRecordingsB = Array.isArray(diag.testBResponseData?.recordings)
    ? diag.testBResponseData.recordings
    : Array.isArray(diag.testBResponseData?.data)
    ? diag.testBResponseData.data
    : [];

  const effectiveRecordings = rawRecordingsB.length > 0 ? rawRecordingsB : rawRecordingsA;

  // Pagination classification
  if (stepD && !stepD.skipped && stepD.errorCode === null && stepD.hasRecordingsArray) {
    capabilities.pagination = 'available_tested';
  } else if ('cursor' in (diag.testAResponseData || {}) || 'next_cursor' in (diag.testAResponseData || {})) {
    capabilities.pagination = effectiveRecordings.length > 0 ? 'available_untested' : 'unknown';
  } else {
    capabilities.pagination = 'unknown';
  }

  if (effectiveRecordings.length > 0) {
    const sample = effectiveRecordings[0];
    const sampleId = String(sample?.id || '').trim();

    const hasUrl = Boolean(sample?.public_url || sample?.url || sample?.share_url);
    capabilities.recordingUrls = hasUrl ? 'available_tested' : 'unknown';

    if (stepB && stepB.errorCode === null && Array.isArray(sample?.participants)) {
      capabilities.participants = 'available_tested';
    } else if (stepB && (stepB.httpStatus === 402 || stepB.httpStatus === 403)) {
      capabilities.participants = 'restricted';
    } else {
      capabilities.participants = 'unknown';
    }

    // Probe Recording Details with calendar_event and ai_summary on the first recording
    if (sampleId) {
      const detailRes = await executeScopedGrainOperation({
        operation: 'recording_details',
        recordingId: sampleId,
        payload: {
          include: {
            participants: true,
            ai_summary: true,
            calendar_event: true
          }
        }
      });

      const detailObj = detailRes.ok && detailRes.data ? detailRes.data : sample;
      const hasCalendarOrZoom = Boolean(
        detailObj?.calendar_event ||
          detailObj?.zoom_meeting_url ||
          detailObj?.meeting_url ||
          detailObj?.source === 'zoom'
      );
      capabilities.zoomCalendarMetadata = hasCalendarOrZoom ? 'available_tested' : 'unknown';

      const summaryText = extractGrainAiSummaryText(detailObj?.ai_summary);
      if (summaryText) {
        capabilities.aiSummaries = 'available_tested';
      } else if (detailObj && 'ai_summary' in detailObj) {
        capabilities.aiSummaries = 'available_untested';
      } else if (detailRes.httpStatus === 402 || detailRes.httpStatus === 403) {
        capabilities.aiSummaries = detailRes.capabilityState || 'restricted';
      } else {
        capabilities.aiSummaries = 'unknown';
      }

      // Probe Transcript access on the sample recording
      const trRes = await executeScopedGrainOperation({
        operation: 'recording_transcript',
        recordingId: sampleId
      });
      if (trRes.ok && trRes.data) {
        capabilities.transcriptAccess = 'available_tested';
      } else if (trRes.httpStatus === 402 || trRes.httpStatus === 403) {
        capabilities.transcriptAccess = trRes.capabilityState || 'restricted';
      } else {
        capabilities.transcriptAccess = 'unknown';
      }
    }
  } else {
    // HTTP 200 with 0 recordings: Recording Discovery is available_tested (with 0 results),
    // while per-recording capabilities remain 'unknown' (never marked available merely because auth succeeded).
    capabilities.recordingUrls = 'unknown';
    capabilities.zoomCalendarMetadata = 'unknown';
    capabilities.participants = 'unknown';
    capabilities.aiSummaries = 'unknown';
    capabilities.transcriptAccess = 'unknown';
  }

  const state = saveGrainIntegrationMeta({
    connected: true,
    hasToken: true,
    tokenScope: scope,
    grainUserId: tokenRes.data.user_id ? String(tokenRes.data.user_id) : null,
    tokenName: tokenRes.data.name ? String(tokenRes.data.name) : null,
    lastProbeRecordingsCount: effectiveRecordings.length,
    lastDiagnostics: diag.steps,
    capabilities,
    lastError: null,
    lastErrorCode: null
  });

  return { connected: true, state };
}
