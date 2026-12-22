import type { Express, Request, Response } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  extractBearerToken,
  hasQueryCredential,
  isStrictLoopbackRequest,
  isTeacherProxyAllowed,
  isTrustedPreviewSessionRequest,
  LEGACY_LOCAL_VAULT_UIDS,
  loadOrCreateMasterKeyFile,
  PROXY_RATE_BUCKET_MAX_KEYS,
  PROXY_SESSION_MAX_ENTRIES,
  PROXY_VAULT_MAX_ENTRIES,
  pruneBoundedProxyMap,
  readBoundedUpstreamText,
  resolveTeacherUid,
  VaultPersistResult,
  VerifyFirebaseIdTokenFn,
  writeFileAtomicSync
} from './grainServerProxy.js';

/** calendar #5: real IANA zone names only — a typo must never be
 * stored as the default or sent to Zoom/Google as a TZID. */
export function isValidIanaTimezone(tz: unknown): boolean {
  const clean = typeof tz === 'string' ? tz.trim() : '';
  if (!clean || clean.length > 64) return false;
  // Round23: Intl also accepts raw UTC offsets ('+02:00'), which are
  // not IANA names and Zoom's timezone field rejects them upstream.
  if (/^[+-]\d/.test(clean)) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: clean });
    return true;
  } catch {
    return false;
  }
}

export const ZOOM_OAUTH_TOKEN_URL = 'https://zoom.us/oauth/token';
export const ZOOM_API_BASE_URL = 'https://api.zoom.us/v2';

export interface ZoomServerCredentialsPayload {
  accountId: string;
  clientId: string;
  clientSecret: string;
  defaultTimezone: string;
  planType?: 'basic' | 'licensed' | 'unknown';
  isBasicPlan?: boolean;
  hostEmail?: string;
  hostUserId?: string;
  updatedAt: string;
}

export interface EncryptedZoomVaultEntry {
  ivB64: string;
  authTagB64: string;
  ciphertextB64: string;
  maskedAccountId: string;
  maskedClientId: string;
  defaultTimezone: string;
  planType?: 'basic' | 'licensed' | 'unknown';
  isBasicPlan?: boolean;
  hostEmail?: string;
  updatedAt: string;
}

export type ZoomUpstreamFetchFn = (
  url: string,
  init: {
    method: string;
    headers: Record<string, string>;
    body?: string;
    signal?: AbortSignal;
    redirect?: 'manual';
  }
) => Promise<{
  status: number;
  headers?: Record<string, string> | { get: (k: string) => string | null };
  body?: any;
  text: () => Promise<string>;
}>;

let customZoomUpstreamFetch: ZoomUpstreamFetchFn | null = null;

export function __setZoomServerUpstreamFetchForTesting(fn: ZoomUpstreamFetchFn | null): void {
  customZoomUpstreamFetch = fn;
}

const LOCAL_ZOOM_SESSION_HMAC_SECRET = crypto.randomBytes(32);
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

interface ActiveZoomSessionRecord {
  sessionId: string;
  uid: string;
  issuedAt: number;
  expiresAt: number;
  revoked: boolean;
}

const activeZoomSessions = new Map<string, ActiveZoomSessionRecord>();
const inMemoryZoomVault = new Map<string, EncryptedZoomVaultEntry>();
// Review17 #27: cache entries carry a fingerprint of the credentials
// they were minted from. A slow token fetch for the OLD account that
// finishes after a new account is connected must not pair the new
// credentials with the old account's token (meetings would be created
// in the old account until expiry).
const cachedZoomAccessTokens = new Map<
  string,
  { accessToken: string; expiresAtMs: number; credsFingerprint: string }
>();

function zoomCredsFingerprint(creds: ZoomServerCredentialsPayload): string {
  return crypto
    .createHash('sha256')
    .update(`${creds.accountId}\n${creds.clientId}\n${creds.clientSecret}`, 'utf8')
    .digest('hex');
}

// Per-UID sliding-window rate limiter & sequential queue support
const zoomRateLimitBuckets = new Map<string, number[]>();
const ZOOM_RATE_LIMIT_MAX = 40;
const ZOOM_RATE_LIMIT_WINDOW_MS = 60 * 1000;

// Review15 #23: bound every Zoom in-memory map (see grainServerProxy).
const ZOOM_CACHED_TOKEN_MAX_ENTRIES = 1000;
let zoomRateBucketMaxKeys = PROXY_RATE_BUCKET_MAX_KEYS;
let zoomSessionMaxEntries = PROXY_SESSION_MAX_ENTRIES;
let zoomVaultMaxEntries = PROXY_VAULT_MAX_ENTRIES;
let zoomCachedTokenMaxEntries = ZOOM_CACHED_TOKEN_MAX_ENTRIES;

/** Test hook: shrink Zoom map caps so eviction is observable. */
export function __setZoomMapCapsForTesting(caps: {
  rateBuckets?: number;
  sessions?: number;
  vault?: number;
  cachedTokens?: number;
}): void {
  const saneCap = (n: number, fallback: number) =>
    Number.isFinite(n) && n > 0 ? Math.max(1, Math.floor(n)) : fallback;
  if (caps.rateBuckets !== undefined) zoomRateBucketMaxKeys = saneCap(caps.rateBuckets, PROXY_RATE_BUCKET_MAX_KEYS);
  if (caps.sessions !== undefined) zoomSessionMaxEntries = saneCap(caps.sessions, PROXY_SESSION_MAX_ENTRIES);
  if (caps.vault !== undefined) zoomVaultMaxEntries = saneCap(caps.vault, PROXY_VAULT_MAX_ENTRIES);
  if (caps.cachedTokens !== undefined) zoomCachedTokenMaxEntries = saneCap(caps.cachedTokens, ZOOM_CACHED_TOKEN_MAX_ENTRIES);
}

/** Test hook: current Zoom in-memory map sizes. */
export function __getZoomMapSizesForTesting(): {
  rateBuckets: number;
  sessions: number;
  vault: number;
  cachedTokens: number;
} {
  return {
    rateBuckets: zoomRateLimitBuckets.size,
    sessions: activeZoomSessions.size,
    vault: inMemoryZoomVault.size,
    cachedTokens: cachedZoomAccessTokens.size
  };
}

function checkZoomRateLimit(bucketKey: string): { allowed: boolean; retryAfterSeconds?: number } {
  const now = Date.now();
  const cutoff = now - ZOOM_RATE_LIMIT_WINDOW_MS;
  pruneBoundedProxyMap(zoomRateLimitBuckets, zoomRateBucketMaxKeys, (ts) => !ts.some((t) => t > cutoff));
  const existing = (zoomRateLimitBuckets.get(bucketKey) || []).filter((ts) => ts > cutoff);
  if (existing.length >= ZOOM_RATE_LIMIT_MAX) {
    const oldest = existing[0] || now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + ZOOM_RATE_LIMIT_WINDOW_MS - now) / 1000));
    zoomRateLimitBuckets.set(bucketKey, existing);
    return { allowed: false, retryAfterSeconds };
  }
  existing.push(now);
  zoomRateLimitBuckets.set(bucketKey, existing);
  return { allowed: true };
}

/**
 * Tenth review: every authenticated Zoom route shares the per-uid
 * bucket — status/test/settings/disconnect/meeting list/get/delete
 * were unrate-limited (test-connection mints OAuth tokens + probes
 * the profile, meetings burn Zoom quota). Returns true if limited
 * (response already sent).
 */
function zoomRateLimited(res: Response, uid: string, scope: string): boolean {
  const rate = checkZoomRateLimit(`${scope}:${uid}`);
  if (rate.allowed) return false;
  res.setHeader('Retry-After', String(rate.retryAfterSeconds || 30));
  res.status(429).json({ error: 'Rate limit exceeded. Please wait briefly.', code: 'RATE_LIMITED' });
  return true;
}

// R38: synced/vault flag spellings ('false'/'لا'/'نعم'/1/fullwidth).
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
// R41: numeric request/upstream shapes (Arabic/fullwidth/string);
// boolean never invents 1 (basic-plan type, duration, page_size).
const numShape41 = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const t = v.normalize('NFKC').replace(/[\u0660-\u0669\u06F0-\u06F9]/g,
    (d) => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660))).trim();
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null;
};
// R43: meeting ids in Arabic/fullwidth digits were stripped to a
// different (or empty) id; fold digits, keep only real digits.
const zoomMeetingId43 = (v: unknown): string =>
  String(v ?? '').normalize('NFKC')
    .replace(/[\u0660-\u0669\u06F0-\u06F9]/g,
      (d) => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660)))
    .replace(/[^0-9]/g, '');
const isCloudRecording43 = (v: unknown): boolean =>
  typeof v === 'string' && v.normalize('NFKC').trim().toLowerCase() === 'cloud';
function isZoomVercelRuntime(): boolean {
  return process.env.VERCEL === '1' || Boolean(process.env.VERCEL_ENV);
}

function parseZoomMasterKeyFromEnv(): Buffer | null {
  const envKey = String(process.env.ZOOM_VAULT_MASTER_KEY || process.env.GRAIN_VAULT_MASTER_KEY || '').trim();
  if (!envKey) return null;
  if (/^[0-9a-fA-F]{64}$/.test(envKey)) {
    return Buffer.from(envKey, 'hex');
  }
  // Review14 #36: weak passphrase env values are refused, not hashed
  // into a brute-forceable key (see grainServerProxy).
  if (/^[A-Za-z0-9+/]{43}=$/.test(envKey)) {
    const b64 = Buffer.from(envKey, 'base64');
    if (b64.length === 32 && b64.toString('base64') === envKey) return b64;
  }
  return null;
}

export function isZoomVercelMissingEnvKey(): boolean {
  return isZoomVercelRuntime() && !parseZoomMasterKeyFromEnv();
}

function getZoomVaultUnavailableError(): string {
  return 'Zoom vault encryption key not configured. Set ZOOM_VAULT_MASTER_KEY in Vercel environment variables.';
}

function getZoomVaultStorageDir(): string {
  if (isZoomVercelRuntime()) {
    return path.join(os.tmpdir(), 'glueck-aistudio');
  }
  return path.join(process.cwd(), '.aistudio');
}

function getZoomMasterKeyFilePath(): string {
  return path.join(getZoomVaultStorageDir(), 'zoom-vault-master.key');
}

function getZoomVaultFilePath(): string {
  return path.join(getZoomVaultStorageDir(), 'zoom-server-vault.enc.json');
}

function loadOrCreateZoomMasterKey(): Buffer | null {
  try {
    const envKeyBuf = parseZoomMasterKeyFromEnv();
    if (envKeyBuf) {
      return envKeyBuf;
    }

    if (isZoomVercelRuntime()) {
      return null;
    }

    // Review17 #10: corrupt existing key file = unavailable, never
    // overwritten (see loadOrCreateMasterKeyFile).
    return loadOrCreateMasterKeyFile(getZoomMasterKeyFilePath());
  } catch {
    if (isZoomVercelRuntime()) {
      return null;
    }
    return crypto.randomBytes(32);
  }
}

let zoomMasterKey: Buffer | null = loadOrCreateZoomMasterKey();
let forceZoomMasterKeyUnavailableForTesting = false;

export function __setZoomVaultMasterKeyUnavailableForTesting(unavailable: boolean): void {
  forceZoomMasterKeyUnavailableForTesting = unavailable;
}

export function __resetZoomServerVaultForTesting(): void {
  inMemoryZoomVault.clear();
  cachedZoomAccessTokens.clear();
  activeZoomSessions.clear();
  zoomRateLimitBuckets.clear();
  forceZoomMasterKeyUnavailableForTesting = false;
  forceZoomVaultPersistFailureForTesting = false;
  zoomRateBucketMaxKeys = PROXY_RATE_BUCKET_MAX_KEYS;
  zoomSessionMaxEntries = PROXY_SESSION_MAX_ENTRIES;
  zoomVaultMaxEntries = PROXY_VAULT_MAX_ENTRIES;
  zoomCachedTokenMaxEntries = ZOOM_CACHED_TOKEN_MAX_ENTRIES;
}

export function isZoomVaultEncryptionAvailable(): boolean {
  if (forceZoomMasterKeyUnavailableForTesting) return false;
  const envKeyBuf = parseZoomMasterKeyFromEnv();
  if (envKeyBuf && envKeyBuf.length === 32) {
    zoomMasterKey = envKeyBuf;
    return true;
  }
  if (isZoomVercelRuntime()) {
    zoomMasterKey = null;
    return false;
  }
  if (!zoomMasterKey || zoomMasterKey.length !== 32) {
    zoomMasterKey = loadOrCreateZoomMasterKey();
  }
  return Boolean(zoomMasterKey && zoomMasterKey.length === 32);
}

function normalizeZoomCredentialInput(rawInput: unknown): string {
  let str = String(rawInput ?? '')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00A0]/g, '')
    .trim();
  str = str.replace(/^["'`]+|["'`]+$/g, '').trim();
  return str.replace(/\s+/g, '');
}

function maskCredentialValue(val: string): string {
  const clean = String(val || '').trim();
  if (clean.length <= 6) return '••••••';
  return `${clean.slice(0, 3)}••••••••${clean.slice(-4)}`;
}

function encryptZoomPayloadForVault(payload: ZoomServerCredentialsPayload, uid?: string): EncryptedZoomVaultEntry {
  if (!isZoomVaultEncryptionAvailable() || !zoomMasterKey) {
    const err = new Error('Zoom server encryption master key unavailable.');
    (err as any).code = 'ENCRYPTION_UNAVAILABLE';
    throw err;
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', zoomMasterKey, iv);
  if (uid) cipher.setAAD(Buffer.from(`gluck-vault-v1:${uid}`, 'utf8')); // #36 owner binding
  const jsonText = JSON.stringify(payload);
  const encrypted = Buffer.concat([cipher.update(jsonText, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    ivB64: iv.toString('base64'),
    authTagB64: authTag.toString('base64'),
    ciphertextB64: encrypted.toString('base64'),
    maskedAccountId: maskCredentialValue(payload.accountId),
    maskedClientId: maskCredentialValue(payload.clientId),
    defaultTimezone: payload.defaultTimezone || 'Africa/Cairo',
    planType: payload.planType || 'unknown',
    isBasicPlan: payload.isBasicPlan,
    hostEmail: payload.hostEmail,
    updatedAt: payload.updatedAt
  };
}

function decryptZoomPayloadFromVault(
  entry: EncryptedZoomVaultEntry,
  uid?: string
): ZoomServerCredentialsPayload | null {
  if (!isZoomVaultEncryptionAvailable() || !zoomMasterKey) return null;
  const tryDecrypt = (aadUid?: string): ZoomServerCredentialsPayload | null => {
    try {
      const iv = Buffer.from(entry.ivB64, 'base64');
      const authTag = Buffer.from(entry.authTagB64, 'base64');
      const ciphertext = Buffer.from(entry.ciphertextB64, 'base64');
      const decipher = crypto.createDecipheriv('aes-256-gcm', zoomMasterKey!, iv);
      if (aadUid) decipher.setAAD(Buffer.from(`gluck-vault-v1:${aadUid}`, 'utf8'));
      decipher.setAuthTag(authTag);
      const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
      return JSON.parse(decrypted.toString('utf8')) as ZoomServerCredentialsPayload;
    } catch {
      return null;
    }
  };
  if (uid) {
    const bound = tryDecrypt(uid);
    if (bound) return bound;
    const legacy = tryDecrypt(undefined);
    if (legacy && inMemoryZoomVault.get(uid) === entry) {
      inMemoryZoomVault.set(uid, encryptZoomPayloadForVault(legacy, uid));
      persistZoomVaultToDisk();
    }
    return legacy;
  }
  return tryDecrypt(undefined);
}

function loadZoomVaultFromDisk(): void {
  try {
    const filePath = getZoomVaultFilePath();
    if (!fs.existsSync(filePath)) return;
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      for (const [uid, entry] of Object.entries(parsed)) {
        if (entry && typeof entry === 'object' && (entry as any).ciphertextB64) {
          inMemoryZoomVault.set(uid, entry as EncryptedZoomVaultEntry);
        }
      }
    }
  } catch {
    // Ignore unreadable vault file
  }
}

/**
 * S8-140: returns whether the vault is DURABLY stored. On Vercel the
 * vault file lives in os.tmpdir() (gone on instance recycle), so it is
 * never durable there; a failed write is not durable anywhere. Callers
 * reporting "saved" must check this.
 * Review15 #24: detailed result distinguishes a failed write (old
 * file still holds the credential) from ephemeral tmpdir storage.
 */
let forceZoomVaultPersistFailureForTesting = false;

/** Test hook: make vault persists fail like a disk error. */
export function __setZoomVaultPersistFailureForTesting(fail: boolean): void {
  forceZoomVaultPersistFailureForTesting = fail;
}

function persistZoomVaultToDiskDetailed(): VaultPersistResult {
  if (forceZoomVaultPersistFailureForTesting) return 'failed';
  try {
    const filePath = getZoomVaultFilePath();
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    }
    const obj: Record<string, EncryptedZoomVaultEntry> = {};
    for (const [uid, entry] of inMemoryZoomVault.entries()) {
      obj[uid] = entry;
    }
    writeFileAtomicSync(filePath, JSON.stringify(obj, null, 2));
    return isZoomVercelRuntime() ? 'ephemeral' : 'durable';
  } catch {
    return 'failed';
  }
}

function persistZoomVaultToDisk(): boolean {
  return persistZoomVaultToDiskDetailed() === 'durable';
}

export function isZoomVaultStorageDurable(): boolean {
  return !isZoomVercelRuntime();
}

loadZoomVaultFromDisk();

// S7-64: same env-gated, non-production, Origin-required preview gate as
// Grain (see isTrustedPreviewSessionRequest). No header-only trust.
export function isTrustedZoomPreviewRequest(req: Request): boolean {
  return (
    isTrustedPreviewSessionRequest(req, 'x-zoom-local-client') ||
    isTrustedPreviewSessionRequest(req, 'x-grain-local-client')
  );
}

/**
 * S7-64 migration, Zoom twin of migrateLegacyLocalGrainVaultEntry:
 * teacher-only move of legacy local_* Zoom credentials to his Firebase
 * uid + purge of the predictable keys; untouched until he signs in.
 */
export function migrateLegacyLocalZoomVaultEntry(
  uid: string,
  options?: { localDevice?: boolean }
): boolean {
  const isTeacher = Boolean(uid) && uid === resolveTeacherUid();
  const isLocalDevice = Boolean(options?.localDevice) && uid.startsWith('local_');
  if (!isTeacher && !isLocalDevice) return false;
  const legacy = LEGACY_LOCAL_VAULT_UIDS.filter(
    (k) => k !== uid && inMemoryZoomVault.has(k)
  );
  let changed = false;
  if (!inMemoryZoomVault.has(uid)) {
    const localKeys = [...inMemoryZoomVault.keys()].filter(
      (k) => k.startsWith('local_') && k !== uid
    );
    const source = legacy[0] || (localKeys.length === 1 ? localKeys[0] : undefined);
    if (source) {
      const movedCreds = decryptZoomPayloadFromVault(inMemoryZoomVault.get(source)!, source);
      inMemoryZoomVault.set(
        uid,
        movedCreds ? encryptZoomPayloadForVault(movedCreds, uid) : inMemoryZoomVault.get(source)!
      );
      inMemoryZoomVault.delete(source);
      cachedZoomAccessTokens.delete(source);
      changed = true;
    }
  }
  for (const k of legacy) {
    if (inMemoryZoomVault.delete(k)) changed = true;
    cachedZoomAccessTokens.delete(k);
  }
  if (changed) persistZoomVaultToDisk();
  return changed;
}

export function createLocalZoomSessionToken(deviceId: string): string {
  const cleanDevice =
    String(deviceId || 'local_teacher')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .trim()
      .slice(0, 48) || 'local_teacher';
  const uid = `local_${cleanDevice}`;
  const sessionId = crypto.randomBytes(24).toString('hex');
  const issuedAt = Date.now();
  const expiresAt = issuedAt + SESSION_TTL_MS;
  const payload = `${cleanDevice}.${sessionId}.${issuedAt}`;
  const sig = crypto.createHmac('sha256', LOCAL_ZOOM_SESSION_HMAC_SECRET).update(payload).digest('hex');

  pruneBoundedProxyMap(activeZoomSessions, zoomSessionMaxEntries, (r) => r.revoked || r.expiresAt <= issuedAt);
  activeZoomSessions.set(sessionId, {
    sessionId,
    uid,
    issuedAt,
    expiresAt,
    revoked: false
  });
  return `${payload}.${sig}`;
}

/** Review13 #44: disconnect must invalidate local sessions (Grain twin). */
export function revokeZoomSessionsForUser(uid: string): void {
  for (const [sid, record] of activeZoomSessions.entries()) {
    if (record.uid === uid) {
      record.revoked = true;
      activeZoomSessions.delete(sid);
    }
  }
}

function verifyLocalZoomSessionToken(token: string): { valid: boolean; uid?: string } {
  const parts = String(token || '').trim().split('.');
  if (parts.length !== 4) return { valid: false };
  const [deviceId, sessionId, issuedAtStr, sig] = parts;
  const issuedAt = Number(issuedAtStr);
  if (!deviceId || !sessionId || !Number.isFinite(issuedAt)) return { valid: false };

  const activeSession = activeZoomSessions.get(sessionId);
  if (!activeSession || activeSession.revoked) return { valid: false };

  const now = Date.now();
  if (now > activeSession.expiresAt || Math.abs(now - issuedAt) > SESSION_TTL_MS) {
    activeZoomSessions.delete(sessionId);
    return { valid: false };
  }

  const expectedSig = crypto
    .createHmac('sha256', LOCAL_ZOOM_SESSION_HMAC_SECRET)
    .update(`${deviceId}.${sessionId}.${issuedAtStr}`)
    .digest('hex');

  try {
    const a = Buffer.from(sig, 'hex');
    const b = Buffer.from(expectedSig, 'hex');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return { valid: false };
    const expectedUid = `local_${deviceId}`;
    if (activeSession.uid !== expectedUid) return { valid: false };
    return { valid: true, uid: expectedUid };
  } catch {
    return { valid: false };
  }
}

async function resolveAuthenticatedZoomUser(
  req: Request,
  verifyFirebaseIdToken: VerifyFirebaseIdTokenFn
): Promise<{ authenticated: boolean; uid?: string; status?: number; error?: string }> {
  if (hasQueryCredential(req.query)) {
    return {
      authenticated: false,
      status: 400,
      error: 'Credentials in query parameters are strictly forbidden.'
    };
  }

  const authHeader = String(req.headers.authorization || '').trim();
  const requestedOwnerUid = String(req.headers['x-owner-uid'] || req.body?.ownerUid || '').trim();

  const idToken = extractBearerToken(authHeader);
  if (idToken) {
    const verification = await verifyFirebaseIdToken(idToken);
    if (!verification.isValid || !verification.payload?.sub) {
      return { authenticated: false, status: 401, error: verification.error || 'Invalid Firebase ID token' };
    }
    const verifiedUid = verification.payload.sub;
    if (requestedOwnerUid && requestedOwnerUid !== verifiedUid) {
      return { authenticated: false, status: 403, error: 'Forbidden: UID mismatch' };
    }
    // Review18 #29: teacher-only proxy/vault (see isTeacherProxyAllowed
    // in grainServerProxy — one gate for both proxies).
    if (!isTeacherProxyAllowed(verifiedUid)) {
      return {
        authenticated: false,
        status: 403,
        error: 'Forbidden: the Zoom proxy is available to the teacher account only'
      };
    }
    migrateLegacyLocalZoomVaultEntry(verifiedUid);
    return { authenticated: true, uid: verifiedUid };
  }

  const localSessionToken = String(
    req.headers['x-zoom-session-token'] || req.headers['x-grain-session-token'] || ''
  ).trim();
  if (localSessionToken) {
    if (!isStrictLoopbackRequest(req) && !isTrustedZoomPreviewRequest(req)) {
      return { authenticated: false, status: 403, error: 'Forbidden remote session token' };
    }
    const verifiedLocal = verifyLocalZoomSessionToken(localSessionToken);
    if (verifiedLocal.valid && verifiedLocal.uid) {
      migrateLegacyLocalZoomVaultEntry(verifiedLocal.uid, { localDevice: true });
      return { authenticated: true, uid: verifiedLocal.uid };
    }
  }

  return {
    authenticated: false,
    status: 401,
    error: 'Authentication required for Zoom backend operations.'
  };
}

/**
 * Preserves 64-bit numeric Zoom meeting IDs as JSON strings BEFORE JSON.parse
 * so JavaScript IEEE-754 number parsing can never truncate large IDs.
 */
function parseZoomJsonSafeIds(rawText: string): any {
  const safeText = String(rawText || '').replace(
    /("id"\s*:\s*)(\d{8,25})(\s*[,}\]])/g,
    '$1"$2"$3'
  );
  return JSON.parse(safeText);
}

async function performZoomFetch(
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string },
  retriesLeft = 3,
  attempt = 0,
  opts: { allowAmbiguousRetry?: boolean } = {}
): Promise<{ status: number; bodyText: string; retryAfter?: string }> {
  // S8-141 (Electron F26, ported): after a NETWORK exception the
  // outcome is unknown — the request may have succeeded server-side
  // while the response was lost. Retrying a POST then mints a duplicate
  // Zoom meeting, so POSTs are never retried after an ambiguous failure
  // unless the caller opts in (OAuth token mint creates nothing).
  // Review17 #26: a 5xx RESPONSE to a create POST is ambiguous too —
  // a gateway 502 can arrive after Zoom already created the meeting —
  // so non-idempotent POSTs retry only on 429 (rejected, nothing
  // created). Idempotent methods keep the 429/5xx retry.
  const method = String(init.method || 'GET').toUpperCase();
  const allowAmbiguousRetry = opts.allowAmbiguousRetry === true || method !== 'POST';
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);
  try {
    const fetcher: ZoomUpstreamFetchFn = customZoomUpstreamFetch || ((url, init) => fetch(url, init));
    const resp = await fetcher(url, {
      ...init,
      signal: controller.signal,
      // Review 2026-12-14 #33: never follow redirects with the
      // Authorization header attached, and never read an unbounded
      // upstream body (see readBoundedUpstreamText).
      redirect: 'manual'
    });
    if (resp.status >= 300 && resp.status < 400) {
      return {
        status: 502,
        bodyText: JSON.stringify({
          message: 'Upstream redirect refused for security (Authorization header is never forwarded across redirects).',
          code: 'REDIRECT_FORBIDDEN'
        })
      };
    }
    const text = await readBoundedUpstreamText(resp);
    if (text === null) {
      return {
        status: 502,
        bodyText: JSON.stringify({
          message: 'Upstream response exceeded the maximum allowed size.',
          code: 'UPSTREAM_BODY_TOO_LARGE'
        })
      };
    }
    let retryAfter: string | undefined;
    if (resp.headers) {
      retryAfter =
        typeof (resp.headers as any).get === 'function'
          ? (resp.headers as any).get('retry-after') || undefined
          : (resp.headers as Record<string, string>)['retry-after'];
    }

    const retryableStatus =
      resp.status === 429 || (resp.status >= 500 && allowAmbiguousRetry);
    if (retryableStatus && retriesLeft > 0) {
      const parsedRetrySec = retryAfter ? (numShape41(retryAfter) ?? NaN) : NaN; // R41
      const backoffMs = Number.isFinite(parsedRetrySec) && parsedRetrySec > 0
        ? Math.min(5000, Math.max(250, parsedRetrySec * 1000))
        : Math.min(4000, 350 * Math.pow(2, attempt));
      const effectiveWaitMs = customZoomUpstreamFetch ? Math.min(25, backoffMs) : backoffMs;
      await new Promise((r) => setTimeout(r, effectiveWaitMs));
      return performZoomFetch(url, init, retriesLeft - 1, attempt + 1, opts);
    }

    return { status: resp.status, bodyText: text, retryAfter };
  } catch (err: any) {
    if (retriesLeft > 0 && allowAmbiguousRetry) {
      const backoffMs = customZoomUpstreamFetch ? 15 : Math.min(3000, 400 * Math.pow(2, attempt));
      await new Promise((r) => setTimeout(r, backoffMs));
      return performZoomFetch(url, init, retriesLeft - 1, attempt + 1, opts);
    }
    return {
      status: 502,
      bodyText: JSON.stringify({ message: err?.message || 'Zoom network timeout' })
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

/** Review23 round5: expires_in was only floored, never capped —
 * Infinity (JSON 1e999) or a huge finite value cached the access
 * token effectively forever (the prune predicate never fired and a
 * revoked token kept replaying until a 401 forced refresh). Zoom
 * S2S tokens live ~1h; clamp to [120s, 2h], default 1h. */
export function parseZoomTokenExpiresInSec(raw: unknown): number {
  const n = numShape41(raw) ?? NaN; // R41
  if (!Number.isFinite(n) || n <= 0) return 3600;
  return Math.min(7200, Math.max(120, Math.floor(n)));
}

async function getZoomAccessTokenForUid(
  uid: string,
  creds: ZoomServerCredentialsPayload,
  forceRefresh = false
): Promise<{ ok: boolean; accessToken?: string; status?: number; error?: string }> {
  const fingerprint = zoomCredsFingerprint(creds);
  const cached = cachedZoomAccessTokens.get(uid);
  if (
    !forceRefresh &&
    cached &&
    cached.credsFingerprint === fingerprint &&
    cached.expiresAtMs > Date.now() + 5 * 60 * 1000
  ) {
    return { ok: true, accessToken: cached.accessToken };
  }

  const basicAuth = Buffer.from(`${creds.clientId}:${creds.clientSecret}`, 'utf8').toString('base64');
  const formBody = `grant_type=account_credentials&account_id=${encodeURIComponent(creds.accountId)}`;

  const res = await performZoomFetch(ZOOM_OAUTH_TOKEN_URL, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basicAuth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json'
    },
    body: formBody
    // S8-141: minting a token creates no duplicate resource.
  }, 3, 0, { allowAmbiguousRetry: true });

  if (res.status < 200 || res.status >= 300) {
    let zoomReason = 'Zoom Server-to-Server OAuth authentication failed.';
    try {
      const parsed = JSON.parse(res.bodyText);
      zoomReason = parsed.reason || parsed.error_description || parsed.message || zoomReason;
    } catch {
      // Ignore non-JSON body
    }
    const detailedError = `${zoomReason} (Tip: Ensure your Zoom Server-to-Server app is Activated in the Zoom App Marketplace, Account ID / Client ID / Client Secret are correctly placed in their respective fields, and required scopes like meeting:write:admin and user:read:admin are added).`;
    return { ok: false, status: res.status, error: detailedError };
  }

  try {
    const parsed = JSON.parse(res.bodyText);
    const accessToken = String(parsed.access_token || '').trim();
    const expiresInSec = parseZoomTokenExpiresInSec(parsed.expires_in);
    if (!accessToken) {
      return { ok: false, status: 502, error: 'Zoom OAuth response omitted access_token.' };
    }
    pruneBoundedProxyMap(cachedZoomAccessTokens, zoomCachedTokenMaxEntries, (t) => t.expiresAtMs <= Date.now());
    cachedZoomAccessTokens.set(uid, {
      accessToken,
      expiresAtMs: Date.now() + expiresInSec * 1000,
      credsFingerprint: fingerprint
    });
    return { ok: true, accessToken };
  } catch {
    return { ok: false, status: 502, error: 'Invalid JSON response from Zoom OAuth server.' };
  }
}

async function probeZoomHostUserProfile(
  accessToken: string
): Promise<{
  ok: boolean;
  email?: string;
  userId?: string;
  planType: 'basic' | 'licensed' | 'unknown';
  isBasicPlan: boolean;
  status: number;
  error?: string;
}> {
  const res = await performZoomFetch(`${ZOOM_API_BASE_URL}/users/me`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json'
    }
  });

  if (res.status < 200 || res.status >= 300) {
    let msg = `Zoom /users/me check returned HTTP ${res.status}`;
    try {
      const parsed = JSON.parse(res.bodyText);
      msg = parsed.message || msg;
    } catch {}
    return {
      ok: res.status === 400 || res.status === 403 ? false : false,
      planType: 'unknown',
      isBasicPlan: false,
      status: res.status,
      error: msg
    };
  }

  try {
    const u = JSON.parse(res.bodyText);
    // Zoom user.type: 1 = Basic (free 40m group cap), 2 = Licensed, 3 = On-Prem
    const userType = numShape41(u.type) ?? NaN; // R41
    const planType: 'basic' | 'licensed' | 'unknown' =
      userType === 1 ? 'basic' : userType >= 2 ? 'licensed' : 'unknown';
    return {
      ok: true,
      email: typeof u.email === 'string' ? u.email : undefined,
      userId: typeof u.id === 'string' ? u.id : undefined,
      planType,
      isBasicPlan: planType === 'basic',
      status: res.status
    };
  } catch {
    return {
      ok: true,
      planType: 'unknown',
      isBasicPlan: false,
      status: res.status
    };
  }
}

/** FIX165-A (final review 14 P2): refresh-once-and-retry on an
 * upstream 401 for EVERY meeting route. List/delete already did
 * this (and native/Electron do it for all routes — Electron F27),
 * but create/PATCH/GET on the web/Vercel proxy — the PC path the
 * teacher actually uses — returned a misleading 502 and kept
 * replaying the stale cached S2S token until its cache entry aged
 * out (~55 min). A 401 means the attempt definitively did NOT
 * create/change anything, so retrying even the create POST after
 * a forced token refresh is safe (no duplicate meeting). */
async function performZoomFetchWithTokenRefresh(
  uid: string,
  creds: ZoomServerCredentialsPayload,
  accessToken: string,
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string }
): Promise<{ status: number; bodyText: string; retryAfter?: string }> {
  const withAuth = (token: string) => ({
    ...init,
    headers: { ...init.headers, Authorization: `Bearer ${token}` }
  });
  let apiRes = await performZoomFetch(url, withAuth(accessToken));
  if (apiRes.status === 401) {
    const refreshed = await getZoomAccessTokenForUid(uid, creds, true);
    if (refreshed.ok && refreshed.accessToken && refreshed.accessToken !== accessToken) {
      apiRes = await performZoomFetch(url, withAuth(refreshed.accessToken));
    }
  }
  return apiRes;
}

export function registerZoomServerRoutes(
  app: Express,
  verifyFirebaseIdToken: VerifyFirebaseIdTokenFn
): void {
  // 1. Issue local teacher session token for direct loopback / preview requests
  app.post('/api/zoom/session', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    if (!isStrictLoopbackRequest(req) && !isTrustedZoomPreviewRequest(req)) {
      return res.status(403).json({ error: 'Forbidden remote session request', code: 'FORBIDDEN_REMOTE_SESSION' });
    }
    const bucket = `zoom_sess:${req.socket?.remoteAddress || 'local'}`;
    const rate = checkZoomRateLimit(bucket);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSeconds || 30));
      return res.status(429).json({ error: 'Too many session requests', code: 'RATE_LIMITED' });
    }
    const deviceId = String(req.body?.deviceId || 'local_teacher')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 48) || 'local_teacher';
    const sessionToken = createLocalZoomSessionToken(deviceId);
    return res.status(200).json({ sessionToken, ownerUid: `local_${deviceId}` });
  });

  // 2. Get masked Zoom vault & plan status (NEVER returns clientSecret or OAuth tokens)
  app.get('/api/zoom/status', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    const authResult = await resolveAuthenticatedZoomUser(req, verifyFirebaseIdToken);
    if (!authResult.authenticated || !authResult.uid) {
      return res.status(authResult.status || 401).json({ error: authResult.error || 'Unauthorized' });
    }
    if (zoomRateLimited(res, authResult.uid, 'status')) return;
    const keyMissingOnVercel = isZoomVercelMissingEnvKey();
    const vaultReady = isZoomVaultEncryptionAvailable();
    // S8-140: Vercel tmpdir vault storage is ephemeral — declare it.
    const durableStorage = isZoomVaultStorageDurable();
    if (!vaultReady) {
      return res.status(200).json({
        secureStorageAvailable: false,
        durableStorage,
        keyConfigured: !keyMissingOnVercel,
        hasCredentials: false,
        defaultTimezone: 'Africa/Cairo',
        planType: 'unknown',
        isBasicPlan: false,
        maxMeetingMinutes: null,
        code: keyMissingOnVercel ? 'VAULT_KEY_NOT_CONFIGURED' : 'SECURE_STORAGE_UNAVAILABLE',
        error: keyMissingOnVercel
          ? getZoomVaultUnavailableError()
          : 'Zoom server encryption master key not configured.'
      });
    }

    const entry = inMemoryZoomVault.get(authResult.uid);
    const decrypted = entry ? decryptZoomPayloadFromVault(entry, authResult.uid) : null;
    if (!entry || !decrypted) {
      return res.status(200).json({
        secureStorageAvailable: vaultReady && durableStorage,
        durableStorage,
        ...(durableStorage ? {} : { code: 'VAULT_STORAGE_EPHEMERAL' }),
        keyConfigured: true,
        hasCredentials: false,
        credentialsUnreadable: Boolean(entry && !decrypted),
        defaultTimezone: 'Africa/Cairo',
        planType: 'unknown',
        isBasicPlan: false,
        maxMeetingMinutes: null
      });
    }

    return res.status(200).json({
      secureStorageAvailable: vaultReady && durableStorage,
      durableStorage,
      ...(durableStorage ? {} : { code: 'VAULT_STORAGE_EPHEMERAL' }),
      keyConfigured: true,
      hasCredentials: true,
      maskedAccountId: entry.maskedAccountId,
      maskedClientId: entry.maskedClientId,
      defaultTimezone: entry.defaultTimezone || 'Africa/Cairo',
      planType: entry.planType || 'unknown',
      isBasicPlan: boolishFlag38(entry.isBasicPlan) === true,
      maxMeetingMinutes: entry.isBasicPlan ? 40 : null,
      hostEmail: entry.hostEmail || null,
      updatedAt: entry.updatedAt
    });
  });

  // 3. Connect & encrypt Zoom Server-to-Server OAuth credentials into backend vault
  app.post('/api/zoom/connect', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    const authResult = await resolveAuthenticatedZoomUser(req, verifyFirebaseIdToken);
    if (!authResult.authenticated || !authResult.uid) {
      return res.status(authResult.status || 401).json({ error: authResult.error || 'Unauthorized' });
    }

    // Review 2026-12-14 #34: connect had NO rate limit — each call
    // mints a Zoom OAuth token + profile probe, so it was an unbounded
    // credential-guessing / quota-burn oracle. Same per-uid bucket
    // pattern as Grain connect and Zoom meeting creation.
    const connectRate = checkZoomRateLimit(`connect:${authResult.uid}`);
    // Review14 #34: per-uid alone is bypassed by rotating accounts.
    const connectIpRate = checkZoomRateLimit(
      `connect-ip:${String((req as any).ip || req.socket?.remoteAddress || 'unknown')}`
    );
    if (!connectRate.allowed || !connectIpRate.allowed) {
      res.setHeader('Retry-After', String(connectRate.retryAfterSeconds || connectIpRate.retryAfterSeconds || 30));
      return res.status(429).json({
        saved: false,
        connected: false,
        error: 'Too many Zoom connect attempts. Please wait briefly.',
        code: 'RATE_LIMITED'
      });
    }

    if (!isZoomVaultEncryptionAvailable()) {
      const missingEnvKey = isZoomVercelMissingEnvKey();
      return res.status(503).json({
        saved: false,
        error: missingEnvKey
          ? getZoomVaultUnavailableError()
          : 'Server encryption master key not configured; refusing insecure storage.',
        code: missingEnvKey ? 'VAULT_KEY_NOT_CONFIGURED' : 'SECURE_STORAGE_UNAVAILABLE'
      });
    }

    const accountId = normalizeZoomCredentialInput(req.body?.accountId);
    const clientId = normalizeZoomCredentialInput(req.body?.clientId);
    const clientSecret = normalizeZoomCredentialInput(req.body?.clientSecret);
    const defaultTimezone = String(req.body?.defaultTimezone || 'Africa/Cairo').trim() || 'Africa/Cairo';

    // Tenth review: bound vault inputs (real Zoom ids/secrets are
    // well under 200 chars; timezone names under 64).
    if (
      accountId.length < 6 || accountId.length > 200 ||
      clientId.length < 6 || clientId.length > 200 ||
      clientSecret.length < 8 || clientSecret.length > 500 ||
      !isValidIanaTimezone(defaultTimezone)
    ) {
      return res.status(400).json({
        saved: false,
        error: 'Account ID, Client ID, and Client Secret are required and appear too short.'
      });
    }

    const tempCreds: ZoomServerCredentialsPayload = {
      accountId,
      clientId,
      clientSecret,
      defaultTimezone,
      updatedAt: new Date().toISOString()
    };

    // Immediately verify OAuth credentials before saving cleanly.
    // Review 2026-12-14 #34: remember the previously cached token so a
    // failed connect restores it — the old code deleted it up front and,
    // on the persist-failure rollback below, restored the old VAULT
    // entry while the cache held a token minted from the NEW (unsaved)
    // credentials, so later calls paired old creds with a foreign token.
    const previousCachedToken = cachedZoomAccessTokens.get(authResult.uid);
    const restoreCachedToken = () => {
      if (previousCachedToken) cachedZoomAccessTokens.set(authResult.uid!, previousCachedToken);
      else cachedZoomAccessTokens.delete(authResult.uid!);
    };
    cachedZoomAccessTokens.delete(authResult.uid);
    const tokenRes = await getZoomAccessTokenForUid(authResult.uid, tempCreds, true);
    if (!tokenRes.ok || !tokenRes.accessToken) {
      restoreCachedToken();
      return res.status(tokenRes.status === 400 || tokenRes.status === 401 ? 401 : 502).json({
        saved: false,
        connected: false,
        error: tokenRes.error || 'Zoom Server-to-Server OAuth verification failed.'
      });
    }

    const profileRes = await probeZoomHostUserProfile(tokenRes.accessToken);
    const finalCreds: ZoomServerCredentialsPayload = {
      ...tempCreds,
      planType: profileRes.ok ? profileRes.planType : 'unknown',
      isBasicPlan: profileRes.ok ? profileRes.isBasicPlan : false,
      hostEmail: profileRes.email,
      hostUserId: profileRes.userId
    };

    // Review15 #23: refuse a NEW uid at the vault cap rather than
    // evicting an existing credential.
    if (!inMemoryZoomVault.has(authResult.uid) && inMemoryZoomVault.size >= zoomVaultMaxEntries) {
      restoreCachedToken();
      return res.status(503).json({
        saved: false,
        connected: false,
        error: 'Server vault is full; disconnect an unused account first.',
        code: 'VAULT_FULL'
      });
    }
    const encrypted = encryptZoomPayloadForVault(finalCreds, authResult.uid);
    const previousEntry = inMemoryZoomVault.get(authResult.uid);
    inMemoryZoomVault.set(authResult.uid, encrypted);
    if (!persistZoomVaultToDisk()) {
      // S8-140: never saved:true from memory/ephemeral tmpdir alone.
      // Roll the cached token back with the vault entry (#34) so the
      // pair never mismatches.
      if (previousEntry) inMemoryZoomVault.set(authResult.uid, previousEntry);
      else inMemoryZoomVault.delete(authResult.uid);
      restoreCachedToken();
      return res.status(503).json({
        saved: false,
        connected: false,
        error: 'Server vault storage is not durable on this host; connect Zoom from the Android or desktop app instead.',
        code: 'VAULT_STORAGE_EPHEMERAL'
      });
    }

    return res.status(200).json({
      saved: true,
      connected: true,
      maskedAccountId: encrypted.maskedAccountId,
      maskedClientId: encrypted.maskedClientId,
      defaultTimezone: finalCreds.defaultTimezone,
      planType: finalCreds.planType,
      isBasicPlan: boolishFlag38(finalCreds.isBasicPlan) === true,
      maxMeetingMinutes: finalCreds.isBasicPlan ? 40 : null,
      hostEmail: finalCreds.hostEmail || null
    });
  });

  // 4. Test saved Zoom S2S connection & inspect plan tier
  app.post('/api/zoom/test-connection', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    const authResult = await resolveAuthenticatedZoomUser(req, verifyFirebaseIdToken);
    if (!authResult.authenticated || !authResult.uid) {
      return res.status(authResult.status || 401).json({ error: authResult.error || 'Unauthorized' });
    }
    if (zoomRateLimited(res, authResult.uid, 'test')) return;

    if (!isZoomVaultEncryptionAvailable()) {
      const missingEnvKey = isZoomVercelMissingEnvKey();
      return res.status(503).json({
        connected: false,
        error: missingEnvKey ? getZoomVaultUnavailableError() : 'Zoom server encryption master key not configured.',
        code: missingEnvKey ? 'VAULT_KEY_NOT_CONFIGURED' : 'SECURE_STORAGE_UNAVAILABLE'
      });
    }

    const entry = inMemoryZoomVault.get(authResult.uid);
    if (!entry) {
      return res.status(404).json({ connected: false, error: 'Zoom credentials are not configured.' });
    }
    const creds = decryptZoomPayloadFromVault(entry, authResult.uid);
    if (!creds) {
      return res.status(500).json({ connected: false, error: 'Failed to decrypt Zoom credentials.' });
    }

    const tokenRes = await getZoomAccessTokenForUid(authResult.uid, creds, true);
    if (!tokenRes.ok || !tokenRes.accessToken) {
      return res.status(200).json({
        connected: false,
        error: tokenRes.error || 'OAuth token refresh failed.'
      });
    }

    const profileRes = await probeZoomHostUserProfile(tokenRes.accessToken);
    // Review16 #15: disconnect during the token/profile awaits deleted
    // the vault entry — the unconditional set below resurrected the
    // credentials the user had just purged. Only write back when the
    // entry is still the exact one this test started from; a changed
    // or deleted entry means disconnect/reconnect won the race.
    if (inMemoryZoomVault.get(authResult.uid) !== entry) {
      cachedZoomAccessTokens.delete(authResult.uid);
      return res.status(409).json({
        connected: false,
        error: 'Zoom credentials changed while testing; test again.',
        code: 'CREDENTIALS_CHANGED'
      });
    }
    if (profileRes.ok) {
      const updatedCreds: ZoomServerCredentialsPayload = {
        ...creds,
        planType: profileRes.planType,
        isBasicPlan: profileRes.isBasicPlan,
        hostEmail: profileRes.email || creds.hostEmail,
        hostUserId: profileRes.userId || creds.hostUserId
      };
      // Review17 #27 (same race): only write back when the vault still
      // holds the entry this test started from — a connect that landed
      // meanwhile must not be overwritten with the old credentials.
      if (inMemoryZoomVault.get(authResult.uid) === entry) {
        inMemoryZoomVault.set(authResult.uid, encryptZoomPayloadForVault(updatedCreds, authResult.uid));
        persistZoomVaultToDisk();
      }
    }

    return res.status(200).json({
      connected: true,
      planType: profileRes.planType,
      isBasicPlan: profileRes.isBasicPlan,
      maxMeetingMinutes: profileRes.isBasicPlan ? 40 : null,
      hostEmail: profileRes.email || creds.hostEmail || null,
      defaultTimezone: creds.defaultTimezone || 'Africa/Cairo',
      profileCheckWarning: profileRes.ok ? null : profileRes.error
    });
  });

  // 5. Update non-secret Zoom settings (defaultTimezone)
  app.patch('/api/zoom/settings', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    const authResult = await resolveAuthenticatedZoomUser(req, verifyFirebaseIdToken);
    if (!authResult.authenticated || !authResult.uid) {
      return res.status(authResult.status || 401).json({ error: authResult.error || 'Unauthorized' });
    }
    if (zoomRateLimited(res, authResult.uid, 'settings')) return;

    if (!isZoomVaultEncryptionAvailable()) {
      const missingEnvKey = isZoomVercelMissingEnvKey();
      return res.status(503).json({
        saved: false,
        error: missingEnvKey ? getZoomVaultUnavailableError() : 'Zoom server encryption master key not configured.',
        code: missingEnvKey ? 'VAULT_KEY_NOT_CONFIGURED' : 'SECURE_STORAGE_UNAVAILABLE'
      });
    }

    const defaultTimezone = String(req.body?.defaultTimezone || 'Africa/Cairo').trim().slice(0, 64) || 'Africa/Cairo';
    if (!isValidIanaTimezone(defaultTimezone)) {
      return res.status(400).json({
        saved: false,
        error: `Invalid timezone: ${defaultTimezone}. Use an IANA name like Africa/Cairo.`,
        code: 'INVALID_TIMEZONE'
      });
    }
    const entry = inMemoryZoomVault.get(authResult.uid);
    if (!entry) {
      // S8-140: nothing was stored — do not report saved:true.
      return res.status(404).json({
        saved: false,
        defaultTimezone,
        error: 'Zoom credentials are not configured.',
        code: 'CREDENTIALS_MISSING'
      });
    }
    const creds = decryptZoomPayloadFromVault(entry, authResult.uid);
    if (!creds) {
      return res.status(500).json({ saved: false, error: 'Failed to update settings in vault.' });
    }
    const nextCreds: ZoomServerCredentialsPayload = {
      ...creds,
      defaultTimezone,
      updatedAt: new Date().toISOString()
    };
    inMemoryZoomVault.set(authResult.uid, encryptZoomPayloadForVault(nextCreds, authResult.uid));
    if (!persistZoomVaultToDisk()) {
      inMemoryZoomVault.set(authResult.uid, entry);
      return res.status(503).json({
        saved: false,
        defaultTimezone: creds.defaultTimezone || 'Africa/Cairo',
        error: 'Server vault storage is not durable on this host.',
        code: 'VAULT_STORAGE_EPHEMERAL'
      });
    }
    return res.status(200).json({ saved: true, defaultTimezone });
  });

  // 6. Disconnect & purge encrypted Zoom credentials from vault
  app.post('/api/zoom/disconnect', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    const authResult = await resolveAuthenticatedZoomUser(req, verifyFirebaseIdToken);
    if (!authResult.authenticated || !authResult.uid) {
      return res.status(authResult.status || 401).json({ error: authResult.error || 'Unauthorized' });
    }
    if (zoomRateLimited(res, authResult.uid, 'disconnect')) return;
    revokeZoomSessionsForUser(authResult.uid);
    inMemoryZoomVault.delete(authResult.uid);
    cachedZoomAccessTokens.delete(authResult.uid);
    const persistResult = persistZoomVaultToDiskDetailed();
    // Review15 #24: never claim disconnected when the delete did not
    // reach disk (credential returns on restart). In-memory copies
    // stay deleted; the client is told to retry.
    if (persistResult === 'failed') {
      return res.status(503).json({
        disconnected: false,
        hasCredentials: false,
        durable: false,
        error: 'Disconnect could not be saved to the server vault; the saved credentials may return after a server restart. Please retry.',
        code: 'VAULT_PERSIST_FAILED'
      });
    }
    return res.status(200).json({
      disconnected: true,
      hasCredentials: false,
      durable: persistResult === 'durable'
    });
  });

  // 7. Create recurring fixed-time Zoom meeting (type = 8)
  app.post('/api/zoom/meetings/create', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    const authResult = await resolveAuthenticatedZoomUser(req, verifyFirebaseIdToken);
    if (!authResult.authenticated || !authResult.uid) {
      return res.status(authResult.status || 401).json({ error: authResult.error || 'Unauthorized' });
    }

    const rate = checkZoomRateLimit(`create:${authResult.uid}`);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSeconds || 30));
      return res.status(429).json({ error: 'Rate limit exceeded. Please wait briefly.', code: 'RATE_LIMITED' });
    }

    if (!isZoomVaultEncryptionAvailable()) {
      const missingEnvKey = isZoomVercelMissingEnvKey();
      return res.status(503).json({
        error: missingEnvKey ? getZoomVaultUnavailableError() : 'Zoom server encryption master key not configured.',
        code: missingEnvKey ? 'VAULT_KEY_NOT_CONFIGURED' : 'SECURE_STORAGE_UNAVAILABLE'
      });
    }

    const entry = inMemoryZoomVault.get(authResult.uid);
    const creds = entry ? decryptZoomPayloadFromVault(entry, authResult.uid) : null;
    if (!creds) {
      return res.status(401).json({ error: 'Zoom credentials are not configured.', code: 'CREDENTIALS_MISSING' });
    }

    const tokenRes = await getZoomAccessTokenForUid(authResult.uid, creds);
    if (!tokenRes.ok || !tokenRes.accessToken) {
      return res.status(tokenRes.status === 401 || tokenRes.status === 403 ? tokenRes.status : 502).json({ error: tokenRes.error || 'OAuth token unavailable.' });
    }

    const topic = String(req.body?.topic || '').trim().slice(0, 200);
    const startTime = String(req.body?.startTime || '').trim().slice(0, 64);
    const duration = Math.max(15, Math.min(300, numShape41(req.body?.duration) || 60));
    const timezone = String(req.body?.timezone || creds.defaultTimezone || 'Africa/Cairo').trim().slice(0, 64) || 'Africa/Cairo';
    if (!isValidIanaTimezone(timezone)) {
      return res.status(400).json({ error: `Invalid timezone: ${timezone}.`, code: 'INVALID_TIMEZONE' });
    }
    const weeklyDay = Math.max(1, Math.min(7, numShape41(req.body?.weeklyDay) || 2));
    const repeatInterval = numShape41(req.body?.repeatInterval) === 2 ? 2 : 1;

    if (!topic || !startTime) {
      return res.status(400).json({ error: 'topic and startTime are required to create a Zoom meeting.' });
    }

    const meetingBody = {
      topic,
      type: 8,
      start_time: startTime,
      duration,
      timezone,
      recurrence: {
        type: 2,
        repeat_interval: repeatInterval,
        weekly_days: String(weeklyDay),
        end_times: 50
      },
      settings: {
        host_video: true,
        participant_video: true,
        join_before_host: false,
        mute_upon_entry: true,
        waiting_room: boolishFlag38(req.body?.waitingRoom) === true, // R38
        auto_recording: isCloudRecording43(req.body?.autoRecording) ? 'cloud' : 'none' // R43 variant
      }
    };

    let apiRes = await performZoomFetchWithTokenRefresh(
      authResult.uid, creds, tokenRes.accessToken,
      `${ZOOM_API_BASE_URL}/users/me/meetings`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(meetingBody)
      }
    );
    // Free host: no cloud recording — retry without it instead of failing create.
    if ((apiRes.status < 200 || apiRes.status >= 300)
        && /cloud recording is not available/i.test(apiRes.bodyText || '')
        && meetingBody.settings.auto_recording === 'cloud') {
      const retryBody = { ...meetingBody, settings: { ...meetingBody.settings, auto_recording: 'none' } };
      apiRes = await performZoomFetchWithTokenRefresh(
        authResult.uid, creds, tokenRes.accessToken,
        `${ZOOM_API_BASE_URL}/users/me/meetings`,
        { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(retryBody) });
    }

    if (apiRes.status < 200 || apiRes.status >= 300) {
      let msg = `Zoom API error (HTTP ${apiRes.status})`;
      try {
        const errObj = JSON.parse(apiRes.bodyText);
        msg = errObj.message || msg;
      } catch {}
      return res.status(apiRes.status === 429 || apiRes.status === 401 || apiRes.status === 403 ? apiRes.status : 502).json({ error: msg, httpStatus: apiRes.status });
    }

    try {
      const m = parseZoomJsonSafeIds(apiRes.bodyText);
      return res.status(200).json({
        zoomMeetingId: String(m.id || ''),
        joinUrl: String(m.join_url || ''),
        startUrl: typeof m.start_url === 'string' ? m.start_url : undefined,
        meetingPasscode: typeof m.password === 'string' ? m.password : undefined,
        topic: String(m.topic || topic),
        timezone: String(m.timezone || timezone),
        hostEmail: creds.hostEmail || undefined,
        planWarning40Min: boolishFlag38(creds.isBasicPlan) === true && duration >= 41
      });
    } catch {
      return res.status(502).json({ error: 'Invalid JSON returned by Zoom API.' });
    }
  });

  // 7b. List Zoom meetings for the connected host account (GET /v2/users/me/meetings?type=scheduled&page_size=300)
  app.get('/api/zoom/meetings', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    const authResult = await resolveAuthenticatedZoomUser(req, verifyFirebaseIdToken);
    if (!authResult.authenticated || !authResult.uid) {
      return res.status(authResult.status || 401).json({ error: authResult.error || 'Unauthorized' });
    }
    if (zoomRateLimited(res, authResult.uid, 'meetings-list')) return;

    if (!isZoomVaultEncryptionAvailable()) {
      const missingEnvKey = isZoomVercelMissingEnvKey();
      return res.status(503).json({
        error: missingEnvKey ? getZoomVaultUnavailableError() : 'Zoom server encryption master key not configured.',
        code: missingEnvKey ? 'VAULT_KEY_NOT_CONFIGURED' : 'SECURE_STORAGE_UNAVAILABLE'
      });
    }

    const entry = inMemoryZoomVault.get(authResult.uid);
    const creds = entry ? decryptZoomPayloadFromVault(entry, authResult.uid) : null;
    if (!creds) {
      return res.status(401).json({ error: 'Zoom credentials are not configured.', code: 'CREDENTIALS_MISSING' });
    }

    const tokenRes = await getZoomAccessTokenForUid(authResult.uid, creds);
    if (!tokenRes.ok || !tokenRes.accessToken) {
      return res.status(tokenRes.status === 401 || tokenRes.status === 403 ? tokenRes.status : 502).json({
        error: tokenRes.error || 'OAuth token unavailable.',
        code: tokenRes.status === 401 ? 'ZOOM_UNAUTHORIZED' : 'TOKEN_UNAVAILABLE'
      });
    }

    const rawType = String(req.query?.type || 'scheduled').trim().toLowerCase();
    const meetingListType =
      rawType === 'live' || rawType === 'upcoming' || rawType === 'upcoming_meetings' || rawType === 'scheduled'
        ? rawType
        : 'scheduled';
    const parsedSize = numShape41(req.query?.page_size) ?? 300; // R41
    const pageSize = Number.isFinite(parsedSize) ? Math.max(1, Math.min(300, Math.floor(parsedSize))) : 300;
    const nextPageToken = String(req.query?.next_page_token || '').trim().slice(0, 500);

    const qs = new URLSearchParams();
    qs.set('type', meetingListType);
    qs.set('page_size', String(pageSize));
    if (nextPageToken) {
      qs.set('next_page_token', nextPageToken);
    }

    const apiRes = await performZoomFetchWithTokenRefresh(
      authResult.uid, creds, tokenRes.accessToken,
      `${ZOOM_API_BASE_URL}/users/me/meetings?${qs.toString()}`,
      { method: 'GET', headers: { Accept: 'application/json' } }
    );

    if (apiRes.status < 200 || apiRes.status >= 300) {
      let msg = `Zoom list meetings error (HTTP ${apiRes.status})`;
      let zoomCode: number | undefined;
      try {
        const errObj = JSON.parse(apiRes.bodyText);
        msg = errObj.message || msg;
        zoomCode = numShape41(errObj.code) ?? undefined; // R43 string/Arabic code
      } catch {}
      const outStatus =
        apiRes.status === 401 || apiRes.status === 403 || apiRes.status === 404 || apiRes.status === 429 || apiRes.status === 400
          ? apiRes.status
          : apiRes.status >= 500
          ? apiRes.status
          : 502;
      if (apiRes.retryAfter) {
        res.setHeader('Retry-After', apiRes.retryAfter);
      }
      return res.status(outStatus).json({
        error: msg,
        zoomCode,
        httpStatus: apiRes.status,
        code:
          outStatus === 401
            ? 'ZOOM_UNAUTHORIZED'
            : outStatus === 403
            ? 'ZOOM_FORBIDDEN'
            : outStatus === 429
            ? 'RATE_LIMITED'
            : 'ZOOM_LIST_ERROR'
      });
    }

    try {
      const parsed = parseZoomJsonSafeIds(apiRes.bodyText);
      const rawMeetings = Array.isArray(parsed?.meetings) ? parsed.meetings : [];
      const meetings = rawMeetings
        .filter((m: any) => m && m.id !== undefined && m.id !== null)
        .map((m: any) => ({
          id: zoomMeetingId43(m.id) || String(m.id), // R43
          uuid: typeof m.uuid === 'string' ? m.uuid : undefined,
          hostId: typeof m.host_id === 'string' ? m.host_id : undefined,
          topic: typeof m.topic === 'string' ? m.topic : '',
          type: numShape41(m.type) || 2, // R41
          startTime: typeof m.start_time === 'string' ? m.start_time : undefined,
          duration: numShape41(m.duration) ?? undefined, // R41
          timezone: typeof m.timezone === 'string' ? m.timezone : undefined,
          createdAt: typeof m.created_at === 'string' ? m.created_at : undefined,
          joinUrl: typeof m.join_url === 'string' ? m.join_url : undefined,
          status:
            meetingListType === 'live'
              ? 'started'
              : typeof m.status === 'string'
              ? m.status
              : undefined
        }));

      return res.status(200).json({
        meetings,
        nextPageToken: typeof parsed?.next_page_token === 'string' ? parsed.next_page_token : '',
        pageCount: numShape41(parsed?.page_count) ?? 1, // R41
        pageSize: numShape41(parsed?.page_size) ?? pageSize,
        totalRecords: numShape41(parsed?.total_records) ?? meetings.length,
        hostEmail: creds.hostEmail || null,
        hostScope: 'single_connected_host'
      });
    } catch {
      return res.status(502).json({ error: 'Invalid JSON returned by Zoom list meetings API.' });
    }
  });

  // 8. Update existing recurring Zoom meeting (PATCH /meetings/:meetingId)
  app.patch('/api/zoom/meetings/:meetingId', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    const authResult = await resolveAuthenticatedZoomUser(req, verifyFirebaseIdToken);
    if (!authResult.authenticated || !authResult.uid) {
      return res.status(authResult.status || 401).json({ error: authResult.error || 'Unauthorized' });
    }
    // Review13 #35: same per-uid limit as sibling meeting routes.
    if (zoomRateLimited(res, authResult.uid, 'meetings-patch')) return;

    const meetingId = zoomMeetingId43(req.params?.meetingId); // R43
    if (!meetingId || meetingId.length < 8 || meetingId.length > 20) {
      return res.status(400).json({ error: 'Valid numeric Zoom meetingId is required.' });
    }

    // R20-calendar1: single-occurrence reschedule — forward occurrenceId
    // as Zoom's ?occurrence_id= so only that occurrence moves, never the
    // series. Fail-closed (pass2): a present-but-malformed id rejects
    // the request instead of silently PATCHing the whole series.
    const occurrenceId = String(req.body?.occurrenceId || '').trim();
    if (occurrenceId && !/^[A-Za-z0-9_-]{1,64}$/.test(occurrenceId)) {
      return res.status(400).json({
        error: 'Invalid occurrenceId; the meeting series was NOT moved.',
        code: 'INVALID_OCCURRENCE_ID'
      });
    }
    const occurrenceQs = occurrenceId
      ? `?occurrence_id=${encodeURIComponent(occurrenceId)}`
      : '';

    if (!isZoomVaultEncryptionAvailable()) {
      const missingEnvKey = isZoomVercelMissingEnvKey();
      return res.status(503).json({
        error: missingEnvKey ? getZoomVaultUnavailableError() : 'Zoom server encryption master key not configured.',
        code: missingEnvKey ? 'VAULT_KEY_NOT_CONFIGURED' : 'SECURE_STORAGE_UNAVAILABLE'
      });
    }

    const entry = inMemoryZoomVault.get(authResult.uid);
    const creds = entry ? decryptZoomPayloadFromVault(entry, authResult.uid) : null;
    if (!creds) {
      return res.status(401).json({ error: 'Zoom credentials are not configured.' });
    }

    const tokenRes = await getZoomAccessTokenForUid(authResult.uid, creds);
    if (!tokenRes.ok || !tokenRes.accessToken) {
      return res.status(tokenRes.status === 401 || tokenRes.status === 403 ? tokenRes.status : 502).json({ error: tokenRes.error || 'OAuth token unavailable.' });
    }

    // Review17 #25: presence-based PATCH — only fields the caller
    // actually sent go upstream. The old body always carried default
    // duration/timezone/recurrence/waiting_room, so a topic-only edit
    // silently reset the meeting's real settings. (The app's own
    // callers send every field, so their behaviour is unchanged;
    // recurrence is sent only when weeklyDay/repeatInterval is given,
    // and type:8 only alongside recurrence, as Zoom requires the pair
    // for recurring meetings.)
    const body = req.body || {};
    const has = (k: string) => body[k] !== undefined && body[k] !== null && body[k] !== '';
    const topic = String(body.topic || '').trim().slice(0, 200);
    const startTime = String(body.startTime || '').trim();
    const duration = Math.max(15, Math.min(300, numShape41(body.duration) || 60));

    const patchBody: Record<string, any> = { settings: {} };
    if (topic) patchBody.topic = topic;
    if (startTime) patchBody.start_time = startTime;
    if (has('duration')) patchBody.duration = duration;
    if (has('timezone')) {
      const patchTz = String(body.timezone).trim().slice(0, 64);
      if (!isValidIanaTimezone(patchTz)) {
        return res.status(400).json({ error: `Invalid timezone: ${patchTz}.`, code: 'INVALID_TIMEZONE' });
      }
      patchBody.timezone = patchTz;
    }
    if (has('weeklyDay') || has('repeatInterval')) {
      const weeklyDay = Math.max(1, Math.min(7, numShape41(body.weeklyDay) || 2));
      const repeatInterval = numShape41(body.repeatInterval) === 2 ? 2 : 1;
      patchBody.type = 8;
      patchBody.recurrence = {
        type: 2,
        repeat_interval: repeatInterval,
        weekly_days: String(weeklyDay),
        end_times: 50
      };
    }
    if (boolishFlag38(body.waitingRoom) !== undefined) { // R38 'true' string
      patchBody.settings.waiting_room = boolishFlag38(body.waitingRoom);
    }
    // OLD-ZOOM-REC: a pre-existing meeting updated via PATCH must get cloud
    // auto-recording like a newly created one, or its recording never arrives
    // via Grain. Only ever ADD it: when the caller does not ask for 'cloud',
    // leave the setting untouched — never send 'none', which would switch off
    // recording on a meeting that already had it.
    if (isCloudRecording43(req.body?.autoRecording)) { // R43
      patchBody.settings.auto_recording = 'cloud';
    }
    if (Object.keys(patchBody.settings).length === 0) delete patchBody.settings;

    let apiRes = await performZoomFetchWithTokenRefresh(
      authResult.uid, creds, tokenRes.accessToken,
      `${ZOOM_API_BASE_URL}/meetings/${encodeURIComponent(meetingId)}${occurrenceQs}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(patchBody)
      }
    );
    // Free host: cloud recording unavailable must not block resync.
    if ((apiRes.status < 200 || apiRes.status >= 300)
        && /cloud recording is not available/i.test(apiRes.bodyText || '')
        && patchBody.settings?.auto_recording === 'cloud') {
      const retryBody = { ...patchBody, settings: { ...patchBody.settings } };
      delete retryBody.settings.auto_recording;
      if (Object.keys(retryBody.settings).length === 0) delete retryBody.settings;
      apiRes = await performZoomFetchWithTokenRefresh(
        authResult.uid, creds, tokenRes.accessToken,
        `${ZOOM_API_BASE_URL}/meetings/${encodeURIComponent(meetingId)}${occurrenceQs}`,
        { method: 'PATCH', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(retryBody) });
    }

    if (apiRes.status < 200 || apiRes.status >= 300) {
      let msg = `Zoom PATCH error (HTTP ${apiRes.status})`;
      try {
        const errObj = JSON.parse(apiRes.bodyText);
        msg = errObj.message || msg;
      } catch {}
      return res.status(apiRes.status === 404 || apiRes.status === 401 || apiRes.status === 403 || apiRes.status === 429 ? apiRes.status : 502).json({ error: msg, httpStatus: apiRes.status });
    }

    return res.status(200).json({
      updated: true,
      zoomMeetingId: meetingId,
      topic: topic || undefined,
      planWarning40Min: boolishFlag38(creds.isBasicPlan) === true && duration >= 41
    });
  });

  // 9. Inspect meeting & obtain fresh short-lived host start_url on demand
  app.get('/api/zoom/meetings/:meetingId', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    const authResult = await resolveAuthenticatedZoomUser(req, verifyFirebaseIdToken);
    if (!authResult.authenticated || !authResult.uid) {
      return res.status(authResult.status || 401).json({ error: authResult.error || 'Unauthorized' });
    }
    if (zoomRateLimited(res, authResult.uid, 'meetings-get')) return;

    const meetingId = zoomMeetingId43(req.params?.meetingId); // R43
    if (!meetingId || meetingId.length < 8 || meetingId.length > 20) {
      return res.status(400).json({ error: 'Valid numeric Zoom meetingId is required.' });
    }

    if (!isZoomVaultEncryptionAvailable()) {
      const missingEnvKey = isZoomVercelMissingEnvKey();
      return res.status(503).json({
        error: missingEnvKey ? getZoomVaultUnavailableError() : 'Zoom server encryption master key not configured.',
        code: missingEnvKey ? 'VAULT_KEY_NOT_CONFIGURED' : 'SECURE_STORAGE_UNAVAILABLE'
      });
    }

    const entry = inMemoryZoomVault.get(authResult.uid);
    const creds = entry ? decryptZoomPayloadFromVault(entry, authResult.uid) : null;
    if (!creds) {
      return res.status(401).json({ error: 'Zoom credentials are not configured.' });
    }

    const tokenRes = await getZoomAccessTokenForUid(authResult.uid, creds);
    if (!tokenRes.ok || !tokenRes.accessToken) {
      return res.status(tokenRes.status === 401 || tokenRes.status === 403 ? tokenRes.status : 502).json({ error: tokenRes.error || 'OAuth token unavailable.' });
    }

    const apiRes = await performZoomFetchWithTokenRefresh(
      authResult.uid, creds, tokenRes.accessToken,
      `${ZOOM_API_BASE_URL}/meetings/${encodeURIComponent(meetingId)}`,
      { method: 'GET', headers: { Accept: 'application/json' } }
    );

    if (apiRes.status < 200 || apiRes.status >= 300) {
      let msg = `Zoom inspect error (HTTP ${apiRes.status})`;
      try {
        const errObj = JSON.parse(apiRes.bodyText);
        msg = errObj.message || msg;
      } catch {}
      const outStatus =
        apiRes.status === 404 || apiRes.status === 401 || apiRes.status === 403 || apiRes.status === 429
          ? apiRes.status
          : apiRes.status >= 500
          ? apiRes.status
          : 502;
      if (apiRes.retryAfter) {
        res.setHeader('Retry-After', apiRes.retryAfter);
      }
      return res.status(outStatus).json({
        error: msg,
        exists: apiRes.status !== 404,
        httpStatus: apiRes.status
      });
    }

    try {
      const m = parseZoomJsonSafeIds(apiRes.bodyText);
      const rawRecurrence = m.recurrence && typeof m.recurrence === 'object' ? m.recurrence : undefined;
      const recurrence = rawRecurrence
        ? {
            type: numShape41(rawRecurrence.type) ?? undefined, // R43
            repeatInterval:
              numShape41(rawRecurrence.repeat_interval)
              ?? numShape41(rawRecurrence.repeatInterval)
              ?? undefined, // R43
            weeklyDays:
              rawRecurrence.weekly_days !== undefined && rawRecurrence.weekly_days !== null
                ? String(rawRecurrence.weekly_days)
                : rawRecurrence.weeklyDays !== undefined && rawRecurrence.weeklyDays !== null
                ? String(rawRecurrence.weeklyDays)
                : undefined
          }
        : undefined;
      const occurrences = Array.isArray(m.occurrences)
        ? m.occurrences.slice(0, 200).map((occ: any) => ({
            occurrenceId: occ?.occurrence_id !== undefined ? String(occ.occurrence_id) : undefined,
            startTime: typeof occ?.start_time === 'string' ? occ.start_time : undefined,
            duration: numShape41(occ?.duration) ?? undefined, // R43
            status: typeof occ?.status === 'string' ? occ.status : undefined
          }))
        : undefined;
      return res.status(200).json({
        exists: true,
        zoomMeetingId: String(m.id || meetingId),
        uuid: typeof m.uuid === 'string' ? m.uuid : undefined,
        type: numShape41(m.type) ?? undefined, // R43
        topic: String(m.topic || ''),
        joinUrl: String(m.join_url || ''),
        startUrl: typeof m.start_url === 'string' ? m.start_url : undefined,
        meetingPasscode: typeof m.password === 'string' ? m.password : undefined,
        startTime: typeof m.start_time === 'string' ? m.start_time : undefined,
        duration: numShape41(m.duration) ?? undefined, // R43
        timezone: typeof m.timezone === 'string' ? m.timezone : undefined,
        recurrence,
        occurrences,
        status: typeof m.status === 'string' ? m.status : 'waiting'
      });
    } catch {
      return res.status(502).json({ error: 'Invalid JSON returned from Zoom.' });
    }
  });

  // 10. Delete Zoom meeting series (NEVER passes occurrence_id; propagates 401/403/429/5xx faithfully)
  app.delete('/api/zoom/meetings/:meetingId', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    const authResult = await resolveAuthenticatedZoomUser(req, verifyFirebaseIdToken);
    if (!authResult.authenticated || !authResult.uid) {
      return res.status(authResult.status || 401).json({ error: authResult.error || 'Unauthorized' });
    }
    if (zoomRateLimited(res, authResult.uid, 'meetings-delete')) return;

    const meetingId = zoomMeetingId43(req.params?.meetingId); // R43
    if (!meetingId || meetingId.length < 8 || meetingId.length > 20) {
      return res.status(400).json({ error: 'Valid numeric Zoom meetingId is required.' });
    }

    if (!isZoomVaultEncryptionAvailable()) {
      const missingEnvKey = isZoomVercelMissingEnvKey();
      return res.status(503).json({
        error: missingEnvKey ? getZoomVaultUnavailableError() : 'Zoom server encryption master key not configured.',
        code: missingEnvKey ? 'VAULT_KEY_NOT_CONFIGURED' : 'SECURE_STORAGE_UNAVAILABLE'
      });
    }

    const entry = inMemoryZoomVault.get(authResult.uid);
    const creds = entry ? decryptZoomPayloadFromVault(entry, authResult.uid) : null;
    if (!creds) {
      return res.status(401).json({ error: 'Zoom credentials are not configured.' });
    }

    const tokenRes = await getZoomAccessTokenForUid(authResult.uid, creds);
    if (!tokenRes.ok || !tokenRes.accessToken) {
      return res.status(tokenRes.status === 401 || tokenRes.status === 403 ? tokenRes.status : 502).json({
        error: tokenRes.error || 'OAuth token unavailable.'
      });
    }

    const apiRes = await performZoomFetchWithTokenRefresh(
      authResult.uid, creds, tokenRes.accessToken,
      `${ZOOM_API_BASE_URL}/meetings/${encodeURIComponent(meetingId)}`,
      { method: 'DELETE', headers: { Accept: 'application/json' } }
    );

    if (apiRes.status === 404) {
      return res.status(404).json({
        deleted: false,
        alreadyDeletedCandidate: true,
        zoomMeetingId: meetingId,
        httpStatus: 404,
        error: 'Zoom meeting not found (HTTP 404).'
      });
    }

    if (apiRes.status !== 204 && (apiRes.status < 200 || apiRes.status >= 300)) {
      let msg = `Zoom DELETE error (HTTP ${apiRes.status})`;
      let zoomCode: number | undefined;
      try {
        const errObj = JSON.parse(apiRes.bodyText);
        msg = errObj.message || msg;
        zoomCode = numShape41(errObj.code) ?? undefined; // R43 string/Arabic code
      } catch {}
      const outStatus =
        apiRes.status === 401 || apiRes.status === 403 || apiRes.status === 429 || apiRes.status === 400
          ? apiRes.status
          : apiRes.status >= 500
          ? apiRes.status
          : 502;
      if (apiRes.retryAfter) {
        res.setHeader('Retry-After', apiRes.retryAfter);
      }
      return res.status(outStatus).json({
        error: msg,
        zoomCode,
        httpStatus: apiRes.status,
        code:
          outStatus === 401
            ? 'ZOOM_UNAUTHORIZED'
            : outStatus === 403
            ? 'ZOOM_FORBIDDEN'
            : outStatus === 429
            ? 'RATE_LIMITED'
            : 'ZOOM_DELETE_ERROR'
      });
    }

    return res.status(200).json({ deleted: true, zoomMeetingId: meetingId, httpStatus: apiRes.status });
  });
}
