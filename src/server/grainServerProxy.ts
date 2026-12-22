import type { Express, Request, Response } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';

export const GRAIN_API_ORIGIN = 'https://api.grain.com';
export const GRAIN_API_VERSION = '2026-10-01';
const SAFE_RECORDING_ID_REGEX = /^[a-zA-Z0-9_-]{4,128}$/;

export type GrainAllowedOperation =
  | 'token_info'
  | 'list_recordings'
  | 'recording_details'
  | 'recording_transcript';

const ALLOWED_OPERATIONS = new Set<GrainAllowedOperation>([
  'token_info',
  'list_recordings',
  'recording_details',
  'recording_transcript'
]);

export interface EncryptedEntry {
  ivB64: string;
  authTagB64: string;
  ciphertextB64: string;
  maskedToken: string;
  updatedAt: string;
}

/**
 * Review13 #43: atomic file write (tmp in same dir + fsync + rename) —
 * a crash mid-write can no longer truncate the vault/key file.
 * Residual (architectural): the local master-key file still sits
 * beside the ciphertext in .aistudio/; env key on Vercel avoids that.
 */
export function writeFileAtomicSync(filePath: string, data: string): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const tmp = path.join(dir, `.${path.basename(filePath)}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`);
  try {
    const fd = fs.openSync(tmp, 'w', 0o600);
    try {
      fs.writeFileSync(fd, data, 'utf8');
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmp, filePath);
  } catch (err) {
    try { fs.unlinkSync(tmp); } catch {}
    throw err;
  }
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
function isVercelRuntime(): boolean {
  return process.env.VERCEL === '1' || Boolean(process.env.VERCEL_ENV);
}

function parseGrainMasterKeyFromEnv(): Buffer | null {
  const envKey = String(process.env.GRAIN_VAULT_MASTER_KEY || '').trim();
  if (!envKey) return null;
  if (/^[0-9a-fA-F]{64}$/.test(envKey)) {
    return Buffer.from(envKey, 'hex');
  }
  // Review14 #36: a weak passphrase env value was silently SHA-256'd
  // into a key (offline-brute-forceable). Only a real 32-byte key in
  // hex or canonical base64 is accepted; anything else = not configured.
  if (/^[A-Za-z0-9+/]{43}=$/.test(envKey)) {
    const b64 = Buffer.from(envKey, 'base64');
    if (b64.length === 32 && b64.toString('base64') === envKey) return b64;
  }
  return null;
}

export function isGrainVercelMissingEnvKey(): boolean {
  return isVercelRuntime() && !parseGrainMasterKeyFromEnv();
}

function getGrainVaultUnavailableError(): string {
  return 'Grain vault encryption key not configured. Set GRAIN_VAULT_MASTER_KEY in Vercel environment variables.';
}

function getVaultStorageDir(): string {
  if (isVercelRuntime()) {
    return path.join(os.tmpdir(), 'glueck-aistudio');
  }
  return path.join(process.cwd(), '.aistudio');
}

function getMasterKeyFilePath(): string {
  return path.join(getVaultStorageDir(), 'grain-vault-master.key');
}

/**
 * Part 3 (FIX-2B): Strong random 32-byte encryption master key.
 * - Loaded from `process.env.GRAIN_VAULT_MASTER_KEY` (hex/base64).
 * - On Vercel serverless, NEVER creates/relies on ephemeral `os.tmpdir()` key files; fails explicitly if env key is missing.
 * - In local/desktop runtimes, persists in `.aistudio/grain-vault-master.key` (mode 0o600).
 * - Never hardcoded in source code, never logged, stable across server restarts.
 */
/**
 * Review17 #10: load the local master-key file, creating it ONLY when
 * absent. An existing but corrupt/unreadable key file returns null
 * (vault unavailable, surfaced to the teacher) and is NEVER
 * overwritten — the old code silently replaced it with a fresh key,
 * making every credential encrypted under the previous key
 * unrecoverable. Creation is exclusive ('wx') so a racing process
 * cannot clobber a key another process just created; the loser
 * re-reads the winner's key.
 */
export function loadOrCreateMasterKeyFile(keyPath: string): Buffer | null {
  const readExisting = (): Buffer | null => {
    const existingHex = fs.readFileSync(keyPath, 'utf8').trim();
    return /^[0-9a-fA-F]{64}$/.test(existingHex) ? Buffer.from(existingHex, 'hex') : null;
  };
  if (fs.existsSync(keyPath)) {
    try {
      return readExisting();
    } catch {
      return null;
    }
  }
  const dir = path.dirname(keyPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
  const randomKey = crypto.randomBytes(32);
  try {
    fs.writeFileSync(keyPath, randomKey.toString('hex'), { flag: 'wx', mode: 0o600 });
    return randomKey;
  } catch (err: any) {
    if (err?.code === 'EEXIST') {
      try {
        return readExisting();
      } catch {
        return null;
      }
    }
    throw err;
  }
}

function loadOrCreateVaultMasterKey(): Buffer | null {
  try {
    const envKeyBuf = parseGrainMasterKeyFromEnv();
    if (envKeyBuf) {
      return envKeyBuf;
    }

    if (isVercelRuntime()) {
      return null;
    }

    return loadOrCreateMasterKeyFile(getMasterKeyFilePath());
  } catch {
    if (isVercelRuntime()) {
      return null;
    }
    // Fallback to ephemeral process random key only in non-Vercel read-only local containers
    return crypto.randomBytes(32);
  }
}

let vaultMasterKey: Buffer | null = loadOrCreateVaultMasterKey();
let forceMasterKeyUnavailableForTesting = false;

export function __setVaultMasterKeyUnavailableForTesting(unavailable: boolean): void {
  forceMasterKeyUnavailableForTesting = unavailable;
}

const LOCAL_SESSION_HMAC_SECRET = crypto.randomBytes(32);

interface ActiveGrainSessionRecord {
  sessionId: string;
  uid: string;
  issuedAt: number;
  expiresAt: number;
  revoked: boolean;
}

const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const activeGrainSessions = new Map<string, ActiveGrainSessionRecord>();

// Sliding-window rate limiter per UID / IP (Part 3 — FIX-2D & FIX-2E)
const rateLimitBuckets = new Map<string, number[]>();
let rateLimitMaxRequestsPerWindow = 60;
let rateLimitWindowMs = 60 * 1000;

/**
 * Review15 #23: the Grain/Zoom in-memory maps grew without bound for
 * the life of an instance — rotating self-registered accounts minted
 * fresh rate-limit buckets, local sessions, vault entries and cached
 * tokens forever. Every map is now capped: expired entries sweep
 * first, then oldest-inserted. Caps are far above the real
 * single-teacher population, so eviction only drops cold entries.
 * Shared with zoomServerProxy.
 */
export const PROXY_RATE_BUCKET_MAX_KEYS = 5000;
export const PROXY_SESSION_MAX_ENTRIES = 1000;
export const PROXY_VAULT_MAX_ENTRIES = 100;
let grainRateBucketMaxKeys = PROXY_RATE_BUCKET_MAX_KEYS;
let grainSessionMaxEntries = PROXY_SESSION_MAX_ENTRIES;
let grainVaultMaxEntries = PROXY_VAULT_MAX_ENTRIES;

/** Evict expired (per predicate), then oldest, until size < maxEntries. */
export function pruneBoundedProxyMap<K, V>(
  map: Map<K, V>,
  maxEntries: number,
  isExpired?: (value: V) => boolean
): void {
  // Round8: NaN/Infinity maxEntries made every comparison false —
  // the bound silently stopped bounding. Sanitize to a real cap.
  const cap = Number.isFinite(maxEntries) && maxEntries > 0
    ? Math.floor(maxEntries) : PROXY_RATE_BUCKET_MAX_KEYS;
  maxEntries = cap;
  if (map.size < maxEntries) return;
  if (isExpired) {
    for (const [key, value] of map) {
      if (isExpired(value)) map.delete(key);
      if (map.size < maxEntries) return;
    }
  }
  while (map.size >= maxEntries) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
}

/** Test hook: shrink Grain map caps so eviction is observable. */
export function __setGrainMapCapsForTesting(caps: {
  rateBuckets?: number;
  sessions?: number;
  vault?: number;
}): void {
  const saneCap = (n: number, fallback: number) =>
    Number.isFinite(n) && n > 0 ? Math.max(1, Math.floor(n)) : fallback;
  if (caps.rateBuckets !== undefined) grainRateBucketMaxKeys = saneCap(caps.rateBuckets, PROXY_RATE_BUCKET_MAX_KEYS);
  if (caps.sessions !== undefined) grainSessionMaxEntries = saneCap(caps.sessions, PROXY_SESSION_MAX_ENTRIES);
  if (caps.vault !== undefined) grainVaultMaxEntries = saneCap(caps.vault, PROXY_VAULT_MAX_ENTRIES);
}

/** Test hook: current Grain in-memory map sizes. */
export function __getGrainMapSizesForTesting(): {
  rateBuckets: number;
  sessions: number;
  vault: number;
} {
  return {
    rateBuckets: rateLimitBuckets.size,
    sessions: activeGrainSessions.size,
    vault: inMemoryEncryptedVault.size
  };
}

export function __setGrainProxyRateLimitForTesting(maxRequests: number, windowMs = 60000): void {
  // Round8: NaN max/window disabled the limiter (comparisons false).
  rateLimitMaxRequestsPerWindow = Number.isFinite(maxRequests) && maxRequests > 0 ? Math.floor(maxRequests) : 60;
  rateLimitWindowMs = Number.isFinite(windowMs) && windowMs > 0 ? Math.max(100, Math.floor(windowMs)) : 60 * 1000;
  rateLimitBuckets.clear();
}

export function checkGrainProxyRateLimit(bucketKey: string): { allowed: boolean; retryAfterSeconds?: number } {
  const now = Date.now();
  const cutoff = now - rateLimitWindowMs;
  // Review15 #23: bound the bucket map (rotating uids/IPs).
  pruneBoundedProxyMap(rateLimitBuckets, grainRateBucketMaxKeys, (ts) => !ts.some((t) => t > cutoff));
  const existing = (rateLimitBuckets.get(bucketKey) || []).filter((ts) => ts > cutoff);
  if (existing.length >= rateLimitMaxRequestsPerWindow) {
    const oldest = existing[0] || now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + rateLimitWindowMs - now) / 1000));
    rateLimitBuckets.set(bucketKey, existing);
    return { allowed: false, retryAfterSeconds };
  }
  existing.push(now);
  rateLimitBuckets.set(bucketKey, existing);
  return { allowed: true };
}

let inMemoryEncryptedVault = new Map<string, EncryptedEntry>();

// Test hook for unit/security tests to intercept outgoing Grain API fetch calls without real network
export type GrainUpstreamFetchFn = (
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

/**
 * Review 2026-12-14 #33: upstream bodies were read with an unbounded
 * response.text() — a hostile/broken upstream could stream gigabytes
 * into the serverless instance. Read with a hard byte cap (streaming
 * when the body supports it, length-checked fallback for test mocks).
 * Returns null when the cap is exceeded. Shared with zoomServerProxy.
 */
export const UPSTREAM_BODY_MAX_BYTES = 5 * 1024 * 1024;
export async function readBoundedUpstreamText(
  response: any,
  maxBytes: number = UPSTREAM_BODY_MAX_BYTES
): Promise<string | null> {
  // Round8: NaN/Infinity maxBytes made `total > maxBytes` forever
  // false — the unbounded read this helper exists to prevent.
  if (!Number.isFinite(maxBytes) || maxBytes <= 0) maxBytes = UPSTREAM_BODY_MAX_BYTES;
  // R43: Arabic/fullwidth content-length read NaN, cap bypassed.
  const declaredRaw = typeof response?.headers?.get === 'function'
    ? response.headers.get('content-length')
    : response?.headers?.['content-length'];
  const declaredText = typeof declaredRaw === 'string'
    ? declaredRaw.normalize('NFKC').trim()
      .replace(/[\u0660-\u0669\u06F0-\u06F9]/g,
        (d: string) => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660)))
    : '';
  const declared = typeof declaredRaw === 'number' ? declaredRaw
    : /^\d+$/.test(declaredText) ? Number(declaredText) : NaN;
  if (Number.isFinite(declared) && declared > maxBytes) return null;
  const reader = response?.body?.getReader?.();
  if (reader) {
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          try { await reader.cancel(); } catch {}
          return null;
        }
        chunks.push(value);
      }
    }
    return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
  }
  const text = await response.text();
  return Buffer.byteLength(String(text || ''), 'utf8') > maxBytes ? null : String(text || '');
}

let customUpstreamFetch: GrainUpstreamFetchFn | null = null;

export function __setGrainServerUpstreamFetchForTesting(fn: GrainUpstreamFetchFn | null): void {
  customUpstreamFetch = fn;
}

export function __resetGrainServerVaultForTesting(): void {
  inMemoryEncryptedVault.clear();
  activeGrainSessions.clear();
  rateLimitBuckets.clear();
  forceMasterKeyUnavailableForTesting = false;
  forceVaultPersistFailureForTesting = false;
  rateLimitMaxRequestsPerWindow = 60;
  rateLimitWindowMs = 60 * 1000;
  grainRateBucketMaxKeys = PROXY_RATE_BUCKET_MAX_KEYS;
  grainSessionMaxEntries = PROXY_SESSION_MAX_ENTRIES;
  grainVaultMaxEntries = PROXY_VAULT_MAX_ENTRIES;
}

function getVaultFilePath(): string {
  return path.join(getVaultStorageDir(), 'grain-server-vault.enc.json');
}

function loadVaultFromDisk(): void {
  try {
    const filePath = getVaultFilePath();
    if (!fs.existsSync(filePath)) return;
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      for (const [uid, entry] of Object.entries(parsed)) {
        if (entry && typeof entry === 'object' && (entry as any).ciphertextB64) {
          inMemoryEncryptedVault.set(uid, entry as EncryptedEntry);
        }
      }
    }
  } catch {
    // Ignore unreadable vault file
  }
}

/**
 * S8-140: returns whether the vault is DURABLY stored. On Vercel the
 * vault file lives in os.tmpdir() — it vanishes on instance recycle —
 * so a write there is never durable, and a failed write anywhere is
 * not durable either. Callers that report "saved" must check this
 * instead of claiming success from the in-memory copy alone.
 *
 * Review15 #24: disconnect needs to tell a FAILED write (old vault
 * file still holds the credential; it returns on restart) apart from
 * an ephemeral-tmpdir write (memory + tmp copy both deleted; nothing
 * survives a recycle). persistVaultToDiskDetailed exposes that;
 * the boolean wrapper keeps the connect-path semantics.
 */
export type VaultPersistResult = 'durable' | 'ephemeral' | 'failed';
let forceVaultPersistFailureForTesting = false;

/** Test hook: make the next vault persists fail like a disk error. */
export function __setGrainVaultPersistFailureForTesting(fail: boolean): void {
  forceVaultPersistFailureForTesting = fail;
}

function persistVaultToDiskDetailed(): VaultPersistResult {
  if (forceVaultPersistFailureForTesting) return 'failed';
  try {
    const filePath = getVaultFilePath();
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    }
    const obj: Record<string, EncryptedEntry> = {};
    for (const [uid, entry] of inMemoryEncryptedVault.entries()) {
      obj[uid] = entry;
    }
    writeFileAtomicSync(filePath, JSON.stringify(obj, null, 2));
    return isVercelRuntime() ? 'ephemeral' : 'durable';
  } catch {
    return 'failed';
  }
}

function persistVaultToDisk(): boolean {
  return persistVaultToDiskDetailed() === 'durable';
}

export function isGrainVaultStorageDurable(): boolean {
  return !isVercelRuntime();
}

loadVaultFromDisk();

export function normalizeServerGrainTokenInput(rawInput: unknown): string {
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

export function maskGrainTokenString(token: string): string {
  const clean = normalizeServerGrainTokenInput(token);
  if (clean.length <= 12) return 'grain_pat_••••';
  return `grain_pat_••••••••${clean.slice(-4)}`;
}

export function isServerVaultEncryptionAvailable(): boolean {
  if (forceMasterKeyUnavailableForTesting) return false;
  const envKeyBuf = parseGrainMasterKeyFromEnv();
  if (envKeyBuf && envKeyBuf.length === 32) {
    vaultMasterKey = envKeyBuf;
    return true;
  }
  if (isVercelRuntime()) {
    vaultMasterKey = null;
    return false;
  }
  if (!vaultMasterKey || vaultMasterKey.length !== 32) {
    vaultMasterKey = loadOrCreateVaultMasterKey();
  }
  return Boolean(vaultMasterKey && vaultMasterKey.length === 32);
}

export function encryptGrainTokenForVault(rawToken: string, uid?: string): EncryptedEntry {
  if (!isServerVaultEncryptionAvailable() || !vaultMasterKey) {
    const err = new Error('Server encryption master key is unavailable; refusing to store plaintext token.');
    (err as any).code = 'ENCRYPTION_UNAVAILABLE';
    throw err;
  }
  const clean = String(rawToken || '').trim();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', vaultMasterKey, iv);
  // Review14 #36: bind the entry to its owner uid (AAD) so vault
  // entries cannot be swapped between accounts.
  if (uid) cipher.setAAD(Buffer.from(`gluck-vault-v1:${uid}`, 'utf8'));
  const encrypted = Buffer.concat([cipher.update(clean, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    ivB64: iv.toString('base64'),
    authTagB64: authTag.toString('base64'),
    ciphertextB64: encrypted.toString('base64'),
    maskedToken: maskGrainTokenString(clean),
    updatedAt: new Date().toISOString()
  };
}

export function decryptGrainTokenFromVault(entry: EncryptedEntry, uid?: string): string | null {
  if (!isServerVaultEncryptionAvailable() || !vaultMasterKey) {
    return null;
  }
  const tryDecrypt = (aadUid?: string): string | null => {
    try {
      const iv = Buffer.from(entry.ivB64, 'base64');
      const authTag = Buffer.from(entry.authTagB64, 'base64');
      const ciphertext = Buffer.from(entry.ciphertextB64, 'base64');
      const decipher = crypto.createDecipheriv('aes-256-gcm', vaultMasterKey!, iv);
      if (aadUid) decipher.setAAD(Buffer.from(`gluck-vault-v1:${aadUid}`, 'utf8'));
      decipher.setAuthTag(authTag);
      return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    } catch {
      return null;
    }
  };
  if (uid) {
    const bound = tryDecrypt(uid);
    if (bound !== null) return bound;
    // Legacy pre-AAD entry: accept once, then re-encrypt bound to the
    // owner so the swap window closes on first read.
    const legacy = tryDecrypt(undefined);
    if (legacy !== null && inMemoryEncryptedVault.get(uid) === entry) {
      inMemoryEncryptedVault.set(uid, encryptGrainTokenForVault(legacy, uid));
      persistVaultToDisk();
    }
    return legacy;
  }
  return tryDecrypt(undefined);
}

/**
 * Part 3 (FIX-2D): Strong random session ID bound to user/device, stored in active session store
 * with expiration and immediate revocation on disconnect.
 */
export function createLocalTeacherSessionToken(deviceId: string): string {
  const cleanDevice = String(deviceId || 'local_teacher')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .trim()
    .slice(0, 48) || 'local_teacher';
  const uid = `local_${cleanDevice}`;
  const sessionId = crypto.randomBytes(24).toString('hex');
  const issuedAt = Date.now();
  const expiresAt = issuedAt + SESSION_TTL_MS;
  const payload = `${cleanDevice}.${sessionId}.${issuedAt}`;
  const sig = crypto
    .createHmac('sha256', LOCAL_SESSION_HMAC_SECRET)
    .update(payload)
    .digest('hex');

  // Review15 #23: sweep expired sessions and cap the map before insert.
  pruneBoundedProxyMap(activeGrainSessions, grainSessionMaxEntries, (r) => r.revoked || r.expiresAt <= issuedAt);
  activeGrainSessions.set(sessionId, {
    sessionId,
    uid,
    issuedAt,
    expiresAt,
    revoked: false
  });

  return `${payload}.${sig}`;
}

export function revokeGrainSessionsForUser(uid: string): void {
  for (const [sid, record] of activeGrainSessions.entries()) {
    if (record.uid === uid) {
      record.revoked = true;
      activeGrainSessions.delete(sid);
    }
  }
}

export function verifyLocalTeacherSessionToken(token: string): { valid: boolean; uid?: string } {
  const parts = String(token || '').trim().split('.');
  if (parts.length !== 4) return { valid: false };
  const [deviceId, sessionId, issuedAtStr, sig] = parts;
  const issuedAt = Number(issuedAtStr);
  if (!deviceId || !sessionId || !Number.isFinite(issuedAt)) return { valid: false };

  const activeSession = activeGrainSessions.get(sessionId);
  if (!activeSession || activeSession.revoked) {
    return { valid: false };
  }
  const now = Date.now();
  if (now > activeSession.expiresAt || Math.abs(now - issuedAt) > SESSION_TTL_MS) {
    activeGrainSessions.delete(sessionId);
    return { valid: false };
  }

  const expectedSig = crypto
    .createHmac('sha256', LOCAL_SESSION_HMAC_SECRET)
    .update(`${deviceId}.${sessionId}.${issuedAtStr}`)
    .digest('hex');
  try {
    const a = Buffer.from(sig, 'hex');
    const b = Buffer.from(expectedSig, 'hex');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return { valid: false };
    }
    const expectedUid = `local_${deviceId}`;
    if (activeSession.uid !== expectedUid) {
      return { valid: false };
    }
    return { valid: true, uid: expectedUid };
  } catch {
    return { valid: false };
  }
}

/**
 * Part 3 (FIX-2A): Strict loopback validation.
 * - Inspects `req.socket.remoteAddress` directly (never trusting spoofed `X-Forwarded-For`, `X-Real-IP`, or `Host` alone).
 * - Rejects requests that carry proxy forwarding headers (`x-forwarded-for`, `x-real-ip`, `forwarded`) from non-local origins.
 * - Validates `Origin` header when present to ensure it is a local origin.
 */
export function isStrictLoopbackRequest(req: Request): boolean {
  const socketIp = String(req.socket?.remoteAddress || '').trim();
  const isLoopbackSocket =
    socketIp === '127.0.0.1' ||
    socketIp === '::1' ||
    socketIp === '::ffff:127.0.0.1' ||
    /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(socketIp) ||
    /^::ffff:127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(socketIp);

  if (!isLoopbackSocket) {
    return false;
  }

  // If a reverse proxy injected forwarding headers for a non-loopback client, do not treat as direct local loopback
  const xff = String(req.headers['x-forwarded-for'] || '').trim();
  const xRealIp = String(req.headers['x-real-ip'] || '').trim();
  const forwarded = String(req.headers['forwarded'] || '').trim();
  if (xff || xRealIp || forwarded) {
    // Review23 round5: only the FIRST XFF entry was checked and
    // X-Real-IP was ignored whenever XFF was present — behind a
    // loopback reverse proxy, a remote client spoofing
    // "X-Forwarded-For: 127.0.0.1" (the proxy appends the real IP
    // after it / sets X-Real-IP to it) still read as loopback and
    // could mint a local teacher session. Every hop named by either
    // header must be loopback.
    const isLoopbackIp = (ip: string): boolean =>
      ip === '::1' ||
      /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(ip) ||
      /^::ffff:127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(ip);
    const xffHops = xff ? xff.split(',').map((h) => h.trim()) : [];
    const forwardedIsLoopback =
      !forwarded &&
      xffHops.every((h) => h !== '' && isLoopbackIp(h)) &&
      (!xRealIp || isLoopbackIp(xRealIp));
    if (!forwardedIsLoopback) {
      return false;
    }
  }

  // Validate Origin header if present
  const originHeader = String(req.headers.origin || '').trim();
  if (originHeader) {
    try {
      const parsedOrigin = new URL(originHeader);
      const hn = parsedOrigin.hostname.toLowerCase();
      // Review23 round5: scheme was unchecked (ftp://localhost
      // passed) and the rest of 127.0.0.0/8 was refused although the
      // socket check accepts it.
      if (parsedOrigin.protocol !== 'http:' && parsedOrigin.protocol !== 'https:') {
        return false;
      }
      if (hn !== 'localhost' && hn !== '[::1]' && !/^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(hn)) {
        return false;
      }
    } catch {
      return false;
    }
  }

  return true;
}

/**
 * S7-64: the teacher's Firebase uid. Env wins (MCP_TEACHER_UID is already
 * the server-side teacher identity for MCP; TEACHER_UID accepted too);
 * the fallback is the same uid the mirror runners hardcode as OWNER_UID
 * (scripts/grainMirrorCommon.mjs — a uid is an identifier, not a secret,
 * and it is already in the public repo). Used to gate legacy-vault
 * migration so only the teacher can claim pre-fix local_* credentials.
 */
export function resolveTeacherUid(): string {
  return (
    String(process.env.MCP_TEACHER_UID || '').trim() ||
    String(process.env.TEACHER_UID || '').trim() ||
    'oGDnAuh9HMYRklNcfTmlGpkyT3r1'
  );
}

/** Predictable pre-S7-64 local-session vault keys (fixed client device ids). */
export const LEGACY_LOCAL_VAULT_UIDS = ['local_web_teacher', 'local_local_teacher'] as const;

/**
 * Review18 #29: the Grain/Zoom proxy + vault on the teacher's server
 * accepted ANY self-registered Firebase account — a stranger could
 * store their own credentials in the teacher's vault and burn the
 * official domain as a free proxy (no access to the teacher's own
 * credentials, but quota/abuse on his host). Teacher-only, with the
 * same enforcement pattern as homework publishing
 * (isTeacherPublishAllowed): enforced whenever a teacher uid env is
 * set, in production, on Vercel, or in the bundled server; bare
 * local dev stays open so local testing is not silently broken.
 * Local loopback/preview sessions (local_* uids, mintable only from
 * a verified loopback socket or the env-gated preview path) are the
 * teacher's own device flow and always pass.
 */
export function isTeacherProxyAllowed(uid: string): boolean {
  const cleanUid = String(uid || '').trim();
  if (!cleanUid) return false;
  if (cleanUid.startsWith('local_')) return true;
  const enforce =
    Boolean(String(process.env.MCP_TEACHER_UID || process.env.TEACHER_UID || '').trim()) ||
    process.env.NODE_ENV === 'production' ||
    isVercelRuntime() ||
    String(process.argv[1] || '').endsWith('server.cjs');
  return !enforce || cleanUid === resolveTeacherUid();
}

/**
 * S7-64: trusted-preview sessions are OFF by default. The old branch
 * trusted a constant client header (shipped in the bundle) and treated a
 * MISSING Origin as trusted, so any curl could mint a session for the
 * predictable local_web_teacher vault uid in production. Now it needs
 * ALL of: explicit server opt-in ALLOW_TRUSTED_PREVIEW_SESSIONS=1,
 * a non-production runtime (never Vercel), the client header, and a
 * present preview/local Origin. The teacher's real flow is unaffected:
 * signed-in web/Android use Firebase Bearer (preferred in
 * grainService/zoomService) or the native bridge; the local session is
 * only the no-Firebase-sign-in loopback-dev fallback.
 */
export function isTrustedPreviewSessionRequest(req: Request, headerName: string): boolean {
  if (process.env.ALLOW_TRUSTED_PREVIEW_SESSIONS !== '1') return false;
  if (process.env.NODE_ENV === 'production' || isVercelRuntime()) return false;
  const clientHeader = String(req.headers[headerName] || '').trim();
  if (clientHeader !== 'glueck-web') return false;
  const originHeader = String(req.headers.origin || req.headers.referer || '').trim();
  if (!originHeader) return false;
  try {
    const parsed = new URL(originHeader);
    const hn = parsed.hostname.toLowerCase();
    return (
      hn === 'localhost' ||
      hn === '127.0.0.1' ||
      hn === '[::1]' ||
      hn.endsWith('.run.app')
    );
  } catch {
    return false;
  }
}

export function isTrustedPreviewContainerRequest(req: Request): boolean {
  return isTrustedPreviewSessionRequest(req, 'x-grain-local-client');
}

/**
 * S7-64 migration: move a legacy local_* Grain vault entry to the
 * teacher's Firebase uid, then purge every legacy key. Teacher-only —
 * any other authenticated user claiming it would be the exact hijack
 * this fix closes. If the teacher already has an entry under his uid,
 * the legacy copy is stale and is simply purged. No-op otherwise, so
 * existing local_* data survives untouched until the teacher next
 * signs in with Firebase (then it follows him to his uid).
 */
export function migrateLegacyLocalGrainVaultEntry(
  uid: string,
  options?: { localDevice?: boolean }
): boolean {
  // Two trusted callers only: the teacher's Firebase sign-in, or a
  // verified local session (strict loopback / env-gated preview — a
  // remote caller can neither mint nor use one in production).
  const isTeacher = Boolean(uid) && uid === resolveTeacherUid();
  const isLocalDevice = Boolean(options?.localDevice) && uid.startsWith('local_');
  if (!isTeacher && !isLocalDevice) return false;
  const legacy = LEGACY_LOCAL_VAULT_UIDS.filter(
    (k) => k !== uid && inMemoryEncryptedVault.has(k)
  );
  let changed = false;
  if (!inMemoryEncryptedVault.has(uid)) {
    // Prefer a legacy predictable key; otherwise, when exactly one
    // local_* entry exists (e.g. under the new random device id, or
    // the old fixed id after a device-id change), it is this
    // machine's entry and follows the caller. Ambiguous multiples
    // are left alone.
    const localKeys = [...inMemoryEncryptedVault.keys()].filter(
      (k) => k.startsWith('local_') && k !== uid
    );
    const source = legacy[0] || (localKeys.length === 1 ? localKeys[0] : undefined);
    if (source) {
      // #36 AAD: rebind to the target uid (raw move would not decrypt).
      const movedToken = decryptGrainTokenFromVault(inMemoryEncryptedVault.get(source)!, source);
      inMemoryEncryptedVault.set(
        uid,
        movedToken !== null
          ? encryptGrainTokenForVault(movedToken, uid)
          : inMemoryEncryptedVault.get(source)!
      );
      inMemoryEncryptedVault.delete(source);
      changed = true;
    }
  }
  for (const k of legacy) {
    if (inMemoryEncryptedVault.delete(k)) changed = true;
  }
  if (changed) persistVaultToDisk();
  return changed;
}

export type VerifyFirebaseIdTokenFn = (
  idToken: string
) => Promise<{ isValid: boolean; payload?: { sub: string; email?: string }; error?: string }>;

/** Review23 R22: RFC 7235 auth scheme is case-insensitive and allows
 * 1*SP — "bearer <valid>" was rejected by every handler here, in the
 * Zoom proxy and in expressApp (mcpServer already accepted it), while
 * an empty "Bearer " passed expressApp's pre-parse large-body gate.
 * One extractor for all three so they can never drift again. Returns
 * null for a missing/empty/non-Bearer header. */
export function extractBearerToken(authHeader: unknown): string | null {
  const m = /^Bearer +([^\s]+)$/i.exec(String(authHeader || '').trim());
  return m ? m[1] : null;
}

/** Review23 R22: credential-shaped query params are forbidden on both
 * proxies (URLs land in logs) — Zoom only rejected clientSecret /
 * access_token while Grain rejected token / sessionToken, so the same
 * leaked-credential URL was 400 on one and silently accepted (401
 * later) on the other. Case-insensitive key scan; next_page_token
 * (Zoom pagination) is not a credential and stays allowed. */
const QUERY_CREDENTIAL_KEYS = new Set([
  'token', 'sessiontoken', 'session_token', 'access_token', 'accesstoken',
  'clientsecret', 'client_secret', 'apikey', 'api_key', 'password',
  'secret', 'authorization', 'idtoken', 'id_token', 'refreshtoken',
  'refresh_token', 'zak', 'pwd'
]);
export function hasQueryCredential(query: unknown): boolean {
  if (!query || typeof query !== 'object') return false;
  return Object.keys(query as Record<string, unknown>)
    .some((k) => QUERY_CREDENTIAL_KEYS.has(k.toLowerCase()));
}

async function resolveAuthenticatedGrainUser(
  req: Request,
  verifyFirebaseIdToken: VerifyFirebaseIdTokenFn
): Promise<{ authenticated: boolean; uid?: string; status?: number; error?: string }> {
  // Never allow tokens in query string (Part 3 — FIX-2D)
  if (hasQueryCredential(req.query)) {
    return {
      authenticated: false,
      status: 400,
      error: 'Credentials or session tokens in URL query parameters are strictly forbidden.'
    };
  }

  const authHeader = String(req.headers.authorization || '').trim();
  const requestedOwnerUid = String(req.headers['x-owner-uid'] || req.body?.ownerUid || req.query?.ownerUid || '').trim();

  const idToken = extractBearerToken(authHeader);
  if (idToken) {
    // Reject if someone passes a raw Grain token as Bearer to the proxy
    if (idToken.startsWith('grain_pat_')) {
      return {
        authenticated: false,
        status: 401,
        error: 'Raw Grain tokens must never be sent in Authorization headers from the browser.'
      };
    }
    const verification = await verifyFirebaseIdToken(idToken);
    if (!verification.isValid || !verification.payload?.sub) {
      return {
        authenticated: false,
        status: 401,
        error: `Unauthorized: ${verification.error || 'Invalid Firebase ID token'}`
      };
    }
    const verifiedUid = verification.payload.sub;
    if (requestedOwnerUid && requestedOwnerUid !== verifiedUid) {
      return {
        authenticated: false,
        status: 403,
        error: 'Forbidden: requested ownerUid does not match authenticated Firebase user'
      };
    }
    // Review18 #29: teacher-only proxy/vault (see isTeacherProxyAllowed).
    if (!isTeacherProxyAllowed(verifiedUid)) {
      return {
        authenticated: false,
        status: 403,
        error: 'Forbidden: the Grain proxy is available to the teacher account only'
      };
    }
    migrateLegacyLocalGrainVaultEntry(verifiedUid);
    return { authenticated: true, uid: verifiedUid };
  }

  const localSessionToken = String(req.headers['x-grain-session-token'] || '').trim();
  if (localSessionToken) {
    if (!isStrictLoopbackRequest(req) && !isTrustedPreviewContainerRequest(req)) {
      return {
        authenticated: false,
        status: 403,
        error: 'Forbidden: local session tokens are only accepted from verified loopback sockets.'
      };
    }
    const verifiedLocal = verifyLocalTeacherSessionToken(localSessionToken);
    if (verifiedLocal.valid && verifiedLocal.uid) {
      migrateLegacyLocalGrainVaultEntry(verifiedLocal.uid, { localDevice: true });
      if (requestedOwnerUid && requestedOwnerUid !== verifiedLocal.uid) {
        return {
          authenticated: false,
          status: 403,
          error: 'Forbidden: session UID mismatch'
        };
      }
      return { authenticated: true, uid: verifiedLocal.uid };
    }
  }

  return {
    authenticated: false,
    status: 401,
    error: 'Authentication required: provide a valid Firebase Bearer token or local teacher session token.'
  };
}

/**
 * Part 3 (FIX-2C): Strict user isolation.
 * Retrieves only the token explicitly stored for `uid` (never falling back to another user's token).
 */
function getDecryptedTokenForUser(uid: string): { token: string | null; maskedToken: string | null } {
  const entry = inMemoryEncryptedVault.get(uid);
  if (entry) {
    const decrypted = decryptGrainTokenFromVault(entry, uid);
    if (decrypted) {
      return { token: decrypted, maskedToken: entry.maskedToken };
    }
  }
  return { token: null, maskedToken: null };
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOP_LEVEL_FORBIDDEN_FILTER_KEYS = [
  'after_datetime',
  'before_datetime',
  'title_search',
  'participant_scope',
  'attendance',
  'team',
  'meeting_type'
] as const;

const ALLOWED_LIST_RECORDINGS_TOP_KEYS = new Set(['cursor', 'filter', 'include']);
const ALLOWED_RECORDING_DETAILS_TOP_KEYS = new Set(['include']);
const ALLOWED_FILTER_KEYS = new Set([
  'before_datetime',
  'after_datetime',
  'participant_scope',
  'title_search',
  'team',
  'meeting_type',
  'attendance'
]);

const DOCUMENTED_BOOLEAN_INCLUDE_KEYS = [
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

const ALLOWED_INCLUDE_KEYS = new Set<string>([
  ...DOCUMENTED_BOOLEAN_INCLUDE_KEYS,
  'ai_template_sections'
]);

export function normalizeGrainIso8601Timestamp(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  // Review23 round7: bare Date.parse accepted "Jan 5 2026",
  // "2026/01/05" and rolled 2026-02-31 over to Mar 3 — a mangled
  // filter bound silently queried a DIFFERENT window and recordings
  // outside it never synced. Only a real ISO-8601 calendar date/time
  // (the shape Grain itself emits) may become a filter bound.
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(Z|[+-]\d{2}:?\d{2})?)?$/.exec(trimmed);
  if (!m) return undefined;
  const [, y, mo, d, hh, mi, ss] = m;
  const probe = new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d)));
  if (probe.getUTCFullYear() !== Number(y) || probe.getUTCMonth() !== Number(mo) - 1
    || probe.getUTCDate() !== Number(d)) return undefined;
  if (hh !== undefined && (Number(hh) > 23 || Number(mi) > 59 || Number(ss || 0) > 59)) return undefined;
  const ms = Date.parse(trimmed);
  if (!Number.isFinite(ms)) return undefined;
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export function sanitizeGrainRecordingFilter(rawFilter: unknown): Record<string, any> | undefined {
  if (!rawFilter || typeof rawFilter !== 'object' || Array.isArray(rawFilter)) {
    return undefined;
  }
  const f = rawFilter as Record<string, unknown>;
  const out: Record<string, any> = {};

  const beforeDt = normalizeGrainIso8601Timestamp(f.before_datetime);
  if (beforeDt) out.before_datetime = beforeDt;

  const afterDt = normalizeGrainIso8601Timestamp(f.after_datetime);
  if (afterDt) out.after_datetime = afterDt;

  // R43: padded/case/fullwidth enum variants dropped the filter.
  const enum43 = (v: unknown) => typeof v === 'string'
    ? v.normalize('NFKC').trim().toLowerCase() : '';
  if (enum43(f.attendance) === 'hosted' || enum43(f.attendance) === 'attended') {
    out.attendance = enum43(f.attendance);
  }
  if (enum43(f.participant_scope) === 'internal' || enum43(f.participant_scope) === 'external') {
    out.participant_scope = enum43(f.participant_scope);
  }

  if (typeof f.title_search === 'string' && f.title_search.trim()) {
    out.title_search = f.title_search.trim().slice(0, 200); // #35 bounded upstream field
  }

  if (typeof f.team === 'string' && UUID_REGEX.test(f.team.trim())) {
    out.team = f.team.trim();
  }

  if (typeof f.meeting_type === 'string' && UUID_REGEX.test(f.meeting_type.trim())) {
    out.meeting_type = f.meeting_type.trim();
  }

  return Object.keys(out).length > 0 ? out : undefined;
}

export function sanitizeGrainRecordingInclude(rawInclude: unknown): Record<string, any> | undefined {
  if (!rawInclude || typeof rawInclude !== 'object' || Array.isArray(rawInclude)) {
    return undefined;
  }
  const inc = rawInclude as Record<string, unknown>;
  const out: Record<string, any> = {};

  for (const key of DOCUMENTED_BOOLEAN_INCLUDE_KEYS) {
    if (boolishFlag38(inc[key]) === true) { // R38 include 'true' dropped
      out[key] = true;
    }
  }

  // Documented in 2026-10-01: ai_template_sections is an object { format?: 'json' | 'markdown' | 'text', allowed_sections?: string[] }
  if (inc.ai_template_sections && typeof inc.ai_template_sections === 'object' && !Array.isArray(inc.ai_template_sections)) {
    const ats = inc.ai_template_sections as Record<string, unknown>;
    const cleanAts: Record<string, any> = {};
    const format43 = typeof ats.format === 'string'
      ? ats.format.normalize('NFKC').trim().toLowerCase() : ''; // R43
    if (format43 === 'json' || format43 === 'markdown' || format43 === 'text') {
      cleanAts.format = format43;
    } else {
      cleanAts.format = 'json';
    }
    if (Array.isArray(ats.allowed_sections)) {
      const sections = [...new Set(ats.allowed_sections // R43 dedupe padded
        .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        .map((s) => s.normalize('NFKC').trim().slice(0, 100)))]
        .slice(0, 20); // #35 bounded count + length
      if (sections.length > 0) {
        cleanAts.allowed_sections = sections;
      }
    }
    out.ai_template_sections = cleanAts;
  } else if (boolishFlag38(inc.ai_template_sections) === true) {
    out.ai_template_sections = { format: 'json' };
  }

  return Object.keys(out).length > 0 ? out : undefined;
}

export function buildWhitelistedGrainTarget(options: {
  operation: string;
  recordingId?: string;
  bodyPayload?: any;
  rawRequestBody?: any;
}): {
  valid: boolean;
  error?: string;
  code?: string;
  url?: string;
  method?: 'GET' | 'POST';
  bodyString?: string;
} {
  const rawBody = options.rawRequestBody || {};
  // Strictly forbid any caller from supplying arbitrary URLs, hosts, or methods
  if (
    rawBody.url !== undefined ||
    rawBody.targetUrl !== undefined ||
    rawBody.host !== undefined ||
    rawBody.endpoint !== undefined ||
    rawBody.path !== undefined ||
    rawBody.method !== undefined
  ) {
    return {
      valid: false,
      code: 'ARBITRARY_URL_FORBIDDEN',
      error: 'Arbitrary URLs, hosts, paths, or HTTP methods are strictly forbidden on the Grain proxy.'
    };
  }

  const operation = String(options.operation || '').normalize('NFKC')
    .trim().toLowerCase() as GrainAllowedOperation; // R43 variant
  if (!ALLOWED_OPERATIONS.has(operation)) {
    return {
      valid: false,
      code: 'UNSUPPORTED_OPERATION',
      error: `Unsupported Grain operation: ${operation || 'empty'}`
    };
  }

  let endpointPath = '';
  let method: 'GET' | 'POST' = 'GET';
  let sanitizedBody: Record<string, any> | undefined;

  if (operation === 'token_info') {
    endpointPath = '/_/public-api/v2/token-info';
    method = 'GET';
  } else if (operation === 'list_recordings') {
    endpointPath = '/_/public-api/v2/recordings';
    method = 'POST';
    const p = options.bodyPayload && typeof options.bodyPayload === 'object' && !Array.isArray(options.bodyPayload)
      ? options.bodyPayload
      : {};

    // Reject top-level filter fields (must be nested inside "filter")
    for (const forbiddenTopKey of TOP_LEVEL_FORBIDDEN_FILTER_KEYS) {
      if (p[forbiddenTopKey] !== undefined) {
        return {
          valid: false,
          code: 'INVALID_TOP_LEVEL_FILTER',
          error: `Field "${forbiddenTopKey}" must be nested inside "filter", not sent as a top-level field.`
        };
      }
    }

    // Part 6 (FIX-5): Reject any unknown top-level field
    for (const key of Object.keys(p)) {
      if (!ALLOWED_LIST_RECORDINGS_TOP_KEYS.has(key)) {
        return {
          valid: false,
          code: 'UNKNOWN_FIELD_FORBIDDEN',
          error: `Unknown top-level field "${key}" is not allowed in list_recordings.`
        };
      }
    }

    // Reject unknown filter keys
    if (p.filter !== undefined) {
      if (!p.filter || typeof p.filter !== 'object' || Array.isArray(p.filter)) {
        return {
          valid: false,
          code: 'INVALID_FILTER_OBJECT',
          error: '"filter" must be a plain JSON object.'
        };
      }
      for (const fKey of Object.keys(p.filter)) {
        if (!ALLOWED_FILTER_KEYS.has(fKey)) {
          return {
            valid: false,
            code: 'UNKNOWN_FILTER_FIELD',
            error: `Unknown filter field "${fKey}" is not allowed in Grain API v2.`
          };
        }
      }
    }

    // Reject unknown include keys
    if (p.include !== undefined) {
      if (!p.include || typeof p.include !== 'object' || Array.isArray(p.include)) {
        return {
          valid: false,
          code: 'INVALID_INCLUDE_OBJECT',
          error: '"include" must be a plain JSON object.'
        };
      }
      for (const incKey of Object.keys(p.include)) {
        if (!ALLOWED_INCLUDE_KEYS.has(incKey)) {
          return {
            valid: false,
            code: 'UNKNOWN_INCLUDE_FIELD',
            error: `Unknown include field "${incKey}" is not allowed in Grain API v2.`
          };
        }
      }
    }

    if (typeof p.cursor === 'string' && p.cursor.trim().length > 512) {
      return { valid: false, code: 'INVALID_CURSOR', error: 'Cursor is too long.' }; // #35
    }
    sanitizedBody = {};
    if (typeof p.cursor === 'string' && p.cursor.trim()) {
      sanitizedBody.cursor = p.cursor.trim();
    }
    const cleanFilter = sanitizeGrainRecordingFilter(p.filter);
    if (cleanFilter) {
      sanitizedBody.filter = cleanFilter;
    }
    const cleanInclude = sanitizeGrainRecordingInclude(p.include);
    if (cleanInclude) {
      sanitizedBody.include = cleanInclude;
    }
  } else if (operation === 'recording_details') {
    const recId = String(options.recordingId || '').trim();
    if (!SAFE_RECORDING_ID_REGEX.test(recId)) {
      return {
        valid: false,
        code: 'INVALID_RECORDING_ID',
        error: 'A valid alphanumeric recordingId is required for recording_details.'
      };
    }
    endpointPath = `/_/public-api/v2/recordings/${recId}`;
    method = 'POST';
    const p = options.bodyPayload && typeof options.bodyPayload === 'object' && !Array.isArray(options.bodyPayload)
      ? options.bodyPayload
      : {};

    for (const key of Object.keys(p)) {
      if (!ALLOWED_RECORDING_DETAILS_TOP_KEYS.has(key)) {
        return {
          valid: false,
          code: 'UNKNOWN_FIELD_FORBIDDEN',
          error: `Unknown top-level field "${key}" is not allowed in recording_details.`
        };
      }
    }

    if (p.include !== undefined) {
      if (!p.include || typeof p.include !== 'object' || Array.isArray(p.include)) {
        return {
          valid: false,
          code: 'INVALID_INCLUDE_OBJECT',
          error: '"include" must be a plain JSON object.'
        };
      }
      for (const incKey of Object.keys(p.include)) {
        if (!ALLOWED_INCLUDE_KEYS.has(incKey)) {
          return {
            valid: false,
            code: 'UNKNOWN_INCLUDE_FIELD',
            error: `Unknown include field "${incKey}" is not allowed in Grain API v2.`
          };
        }
      }
    }

    sanitizedBody = {};
    const cleanInclude = sanitizeGrainRecordingInclude(p.include);
    if (cleanInclude) {
      sanitizedBody.include = cleanInclude;
    }
  } else if (operation === 'recording_transcript') {
    const recId = String(options.recordingId || '').trim();
    if (!SAFE_RECORDING_ID_REGEX.test(recId)) {
      return {
        valid: false,
        code: 'INVALID_RECORDING_ID',
        error: 'A valid alphanumeric recordingId is required for recording_transcript.'
      };
    }
    endpointPath = `/_/public-api/v2/recordings/${recId}/transcript`;
    method = 'GET';
  }

  const resolvedUrl = new URL(endpointPath, GRAIN_API_ORIGIN);
  if (resolvedUrl.origin !== GRAIN_API_ORIGIN || resolvedUrl.pathname.includes('..')) {
    return {
      valid: false,
      code: 'ARBITRARY_URL_FORBIDDEN',
      error: 'Resolved URL violates Grain origin policy.'
    };
  }

  return {
    valid: true,
    url: resolvedUrl.toString(),
    method,
    bodyString: method === 'POST' ? JSON.stringify(sanitizedBody || {}) : undefined
  };
}

async function executeUpstreamGrainRequest(options: {
  url: string;
  method: 'GET' | 'POST';
  token: string;
  bodyString?: string;
}): Promise<{
  httpStatus: number;
  retryAfter?: string;
  bodyText: string;
}> {
  const maxAttempts = 2;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 12000);
    try {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${options.token}`,
        'Public-Api-Version': GRAIN_API_VERSION,
        Accept: 'application/json'
      };
      if (options.method === 'POST') {
        headers['Content-Type'] = 'application/json';
      }

      const upstreamFetch = customUpstreamFetch || ((url, init) => fetch(url, init));
      const response = await upstreamFetch(options.url, {
        method: options.method,
        headers,
        body: options.bodyString,
        signal: controller.signal,
        // Review 2026-12-14 #33: fetch follows redirects by default, so
        // the 3xx check below was dead code and the Authorization
        // header could be forwarded to a redirect target. Manual mode
        // makes the refusal real.
        redirect: 'manual'
      } as any);

      // Part 3 (FIX-2E): Reject 3xx redirects immediately without following
      if (response.status >= 300 && response.status < 400) {
        return {
          httpStatus: 502,
          bodyText: JSON.stringify({
            error: 'Upstream redirect refused for security (Authorization header is never forwarded across redirects).',
            code: 'REDIRECT_FORBIDDEN'
          })
        };
      }

      const bodyText = await readBoundedUpstreamText(response);
      if (bodyText === null) {
        return {
          httpStatus: 502,
          bodyText: JSON.stringify({
            error: 'Upstream response exceeded the maximum allowed size.',
            code: 'UPSTREAM_BODY_TOO_LARGE'
          })
        };
      }
      const retryAfter = typeof (response.headers as any)?.get === 'function' ? (response.headers as any).get('retry-after') || undefined : undefined;

      if ((response.status === 502 || response.status === 503 || response.status === 504) && attempt < maxAttempts) {
        continue;
      }

      return {
        httpStatus: response.status,
        retryAfter,
        bodyText
      };
    } catch {
      if (attempt < maxAttempts) {
        continue;
      }
      return {
        httpStatus: 502,
        bodyText: JSON.stringify({
          error: 'Network timeout or connection failure while contacting Grain API.',
          code: 'NETWORK_ERROR'
        })
      };
    } finally {
      clearTimeout(timeoutId);
    }
  }

  return {
    httpStatus: 502,
    bodyText: JSON.stringify({ error: 'Upstream Grain request failed.', code: 'NETWORK_ERROR' })
  };
}

export function registerGrainServerRoutes(
  app: Express,
  verifyFirebaseIdToken: VerifyFirebaseIdTokenFn
): void {
  // 1. Issue a local loopback teacher session token (only when accessed from verified loopback socket or trusted preview container)
  app.post('/api/grain/session', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    if (!isStrictLoopbackRequest(req) && !isTrustedPreviewContainerRequest(req)) {
      return res.status(403).json({
        error: 'Local session tokens can only be issued to direct loopback connections. Use Firebase Bearer auth on remote hosts.',
        code: 'FORBIDDEN_REMOTE_SESSION'
      });
    }
    const socketBucket = `session_ip:${req.socket?.remoteAddress || 'local'}`;
    const rate = checkGrainProxyRateLimit(socketBucket);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSeconds || 60));
      return res.status(429).json({
        error: 'Too many session token requests. Please wait before retrying.',
        code: 'RATE_LIMITED'
      });
    }

    const deviceId = String(req.body?.deviceId || 'local_teacher')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .trim()
      .slice(0, 48) || 'local_teacher';
    const sessionToken = createLocalTeacherSessionToken(deviceId);
    return res.status(200).json({
      sessionToken,
      ownerUid: `local_${deviceId}`
    });
  });

  // 2. Get Grain connection & vault status for the authenticated user
  app.get('/api/grain/status', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    const authResult = await resolveAuthenticatedGrainUser(req, verifyFirebaseIdToken);
    if (!authResult.authenticated || !authResult.uid) {
      return res.status(authResult.status || 401).json({
        error: authResult.error || 'Unauthorized',
        code: 'UNAUTHORIZED'
      });
    }
    // Tenth review: status/disconnect were unrate-limited.
    const statusRate = checkGrainProxyRateLimit(`status:${authResult.uid}`);
    if (!statusRate.allowed) {
      res.setHeader('Retry-After', String(statusRate.retryAfterSeconds || 60));
      return res.status(429).json({ error: 'Rate limit exceeded. Please wait briefly.', code: 'RATE_LIMITED' });
    }

    const keyMissingOnVercel = isGrainVercelMissingEnvKey();
    const encryptionReady = isServerVaultEncryptionAvailable();
    // S8-140: on Vercel the vault file is ephemeral tmpdir storage, so
    // secure storage is declared unavailable rather than pretending a
    // save would survive an instance recycle.
    const durableStorage = isGrainVaultStorageDurable();
    const { token, maskedToken } = encryptionReady
      ? getDecryptedTokenForUser(authResult.uid)
      : { token: null, maskedToken: null };
    return res.status(200).json({
      supported: encryptionReady && durableStorage,
      secureStorageAvailable: encryptionReady && durableStorage,
      durableStorage,
      keyConfigured: !keyMissingOnVercel,
      runtime: isVercelRuntime() ? 'vercel' : 'web',
      hasToken: Boolean(token),
      maskedToken: token ? maskedToken : null,
      ...(keyMissingOnVercel
        ? {
            code: 'VAULT_KEY_NOT_CONFIGURED',
            error: getGrainVaultUnavailableError()
          }
        : !durableStorage
          ? {
              code: 'VAULT_STORAGE_EPHEMERAL',
              error: 'Server vault storage is ephemeral on this host; connect Grain from the Android or desktop app instead.'
            }
          : {})
    });
  });

  // 3. Save Personal Access Token into server-side AES-256-GCM encrypted vault
  app.post('/api/grain/connect', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    const authResult = await resolveAuthenticatedGrainUser(req, verifyFirebaseIdToken);
    if (!authResult.authenticated || !authResult.uid) {
      return res.status(authResult.status || 401).json({
        error: authResult.error || 'Unauthorized',
        code: 'UNAUTHORIZED'
      });
    }

    const rate = checkGrainProxyRateLimit(`connect:${authResult.uid}`);
    // Review15 #23: per-uid alone is bypassed by rotating accounts
    // (Zoom connect already binds per-IP; Grain did not).
    const connectIpRate = checkGrainProxyRateLimit(
      `connect-ip:${String((req as any).ip || req.socket?.remoteAddress || 'unknown')}`
    );
    if (!rate.allowed || !connectIpRate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSeconds || 60));
      return res.status(429).json({
        saved: false,
        error: 'Rate limit exceeded for token connection attempts.',
        code: 'RATE_LIMITED'
      });
    }

    if (!isServerVaultEncryptionAvailable()) {
      const missingEnvKey = isGrainVercelMissingEnvKey();
      return res.status(503).json({
        saved: false,
        error: missingEnvKey
          ? getGrainVaultUnavailableError()
          : 'Server encryption master key is unavailable (key not configured); refusing to store token insecurely.',
        code: missingEnvKey ? 'VAULT_KEY_NOT_CONFIGURED' : 'SECURE_STORAGE_UNAVAILABLE'
      });
    }

    // S8-140 + Review16 #41 order: on ephemeral (Vercel tmpdir) storage
    // the connect can never persist — refuse BEFORE sending the token
    // upstream for verification.
    if (!isGrainVaultStorageDurable()) {
      return res.status(503).json({
        saved: false,
        error: 'Server vault storage is not durable on this host; connect Grain from the Android or desktop app instead.',
        code: 'VAULT_STORAGE_EPHEMERAL'
      });
    }

    const rawToken = normalizeServerGrainTokenInput(req.body?.token);
    // Tenth review: bound the vault input (real PATs are < 200 chars).
    if (!rawToken || rawToken.length < 6 || rawToken.length > 500) {
      return res.status(400).json({
        saved: false,
        error: 'Invalid Grain Personal Access Token format.',
        code: 'INVALID_TOKEN_FORMAT'
      });
    }

    // Review15 #23: bound vault entries. Refuse a NEW uid at the cap
    // rather than evicting an existing credential (the teacher's entry
    // must never silently vanish); re-connecting an existing uid is
    // always allowed. Re-checked after verification below, since the
    // verify await lets concurrent new uids pass this check together.
    if (!inMemoryEncryptedVault.has(authResult.uid) && inMemoryEncryptedVault.size >= grainVaultMaxEntries) {
      return res.status(503).json({
        saved: false,
        error: 'Server vault is full; disconnect an unused account first.',
        code: 'VAULT_FULL'
      });
    }
    // Review16 #41: the token was saved unverified and the UI showed
    // "connected" for any 6+ char string. Verify against Grain's
    // token-info endpoint BEFORE saving; an invalid token (401/403)
    // or an unreachable Grain (5xx/network) saves nothing.
    const previousEntry = inMemoryEncryptedVault.get(authResult.uid);
    const verifyTarget = buildWhitelistedGrainTarget({ operation: 'token_info' });
    const verifyRes = verifyTarget.valid && verifyTarget.url
      ? await executeUpstreamGrainRequest({ url: verifyTarget.url, method: 'GET', token: rawToken })
      : { httpStatus: 502, bodyText: '' };
    if (verifyRes.httpStatus === 401 || verifyRes.httpStatus === 403) {
      return res.status(401).json({
        saved: false,
        error: 'Grain rejected this token. Check the Personal Access Token and try again.',
        code: 'TOKEN_INVALID'
      });
    }
    if (verifyRes.httpStatus < 200 || verifyRes.httpStatus >= 300) {
      return res.status(502).json({
        saved: false,
        error: 'Could not verify the token with Grain right now; nothing was saved. Try again later.',
        code: 'TOKEN_VERIFY_FAILED'
      });
    }
    // Disconnect/reconnect during verification wins (same race class
    // as Zoom Review16 #15): never overwrite a changed vault entry.
    if (inMemoryEncryptedVault.get(authResult.uid) !== previousEntry) {
      return res.status(409).json({
        saved: false,
        error: 'Grain connection changed while verifying; connect again.',
        code: 'CREDENTIALS_CHANGED'
      });
    }

    // Review15 #23 re-check (merge): concurrent new uids could all
    // pass the pre-verify cap check during the verify await.
    if (!inMemoryEncryptedVault.has(authResult.uid) && inMemoryEncryptedVault.size >= grainVaultMaxEntries) {
      return res.status(503).json({
        saved: false,
        error: 'Server vault is full; disconnect an unused account first.',
        code: 'VAULT_FULL'
      });
    }
    const encrypted = encryptGrainTokenForVault(rawToken, authResult.uid);
    inMemoryEncryptedVault.set(authResult.uid, encrypted);
    if (!persistVaultToDisk()) {
      // S8-140: never report saved:true for a vault that only lives in
      // memory / ephemeral tmpdir. Roll back to the previous entry.
      if (previousEntry) inMemoryEncryptedVault.set(authResult.uid, previousEntry);
      else inMemoryEncryptedVault.delete(authResult.uid);
      return res.status(503).json({
        saved: false,
        error: 'Server vault storage is not durable on this host; connect Grain from the Android or desktop app instead.',
        code: 'VAULT_STORAGE_EPHEMERAL'
      });
    }

    return res.status(200).json({
      saved: true,
      hasToken: true,
      maskedToken: encrypted.maskedToken,
      secureStorageAvailable: true
    });
  });

  // 4. Disconnect & purge saved token from server-side encrypted vault + revoke active sessions
  app.post('/api/grain/disconnect', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    const authResult = await resolveAuthenticatedGrainUser(req, verifyFirebaseIdToken);
    if (!authResult.authenticated || !authResult.uid) {
      return res.status(authResult.status || 401).json({
        error: authResult.error || 'Unauthorized',
        code: 'UNAUTHORIZED'
      });
    }
    // Tenth review: status/disconnect were unrate-limited.
    const disconnectRate = checkGrainProxyRateLimit(`disconnect:${authResult.uid}`);
    if (!disconnectRate.allowed) {
      res.setHeader('Retry-After', String(disconnectRate.retryAfterSeconds || 60));
      return res.status(429).json({ error: 'Rate limit exceeded. Please wait briefly.', code: 'RATE_LIMITED' });
    }

    inMemoryEncryptedVault.delete(authResult.uid);
    revokeGrainSessionsForUser(authResult.uid);
    const persistResult = persistVaultToDiskDetailed();
    // Review15 #24: never claim disconnected when the delete did not
    // reach disk — the old vault file still holds the credential and
    // it returns on restart. The in-memory copy stays deleted (this
    // instance stops using it); the error tells the client the
    // disconnect is not durable and must be retried.
    if (persistResult === 'failed') {
      return res.status(503).json({
        disconnected: false,
        hasToken: false,
        durable: false,
        error: 'Disconnect could not be saved to the server vault; the saved token may return after a server restart. Please retry.',
        code: 'VAULT_PERSIST_FAILED'
      });
    }

    return res.status(200).json({
      disconnected: true,
      hasToken: false,
      durable: persistResult === 'durable'
    });
  });

  // 5. Execute a strictly whitelisted Grain Personal API v2 operation
  app.post('/api/grain/execute', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    const authResult = await resolveAuthenticatedGrainUser(req, verifyFirebaseIdToken);
    if (!authResult.authenticated || !authResult.uid) {
      return res.status(authResult.status || 401).json({
        error: authResult.error || 'Unauthorized',
        code: 'UNAUTHORIZED'
      });
    }

    const rate = checkGrainProxyRateLimit(`exec:${authResult.uid}`);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSeconds || 60));
      return res.status(429).json({
        error: 'Too many Grain API requests. Please wait before retrying.',
        code: 'RATE_LIMITED'
      });
    }

    const validation = buildWhitelistedGrainTarget({
      operation: req.body?.operation,
      recordingId: req.body?.recordingId,
      bodyPayload: req.body?.payload,
      rawRequestBody: req.body
    });

    if (!validation.valid || !validation.url || !validation.method) {
      return res.status(400).json({
        error: validation.error || 'Invalid Grain proxy request',
        code: validation.code || 'BAD_REQUEST'
      });
    }

    if (!isServerVaultEncryptionAvailable()) {
      const missingEnvKey = isGrainVercelMissingEnvKey();
      return res.status(503).json({
        error: missingEnvKey
          ? getGrainVaultUnavailableError()
          : 'Server encryption master key is unavailable (key not configured).',
        code: missingEnvKey ? 'VAULT_KEY_NOT_CONFIGURED' : 'SECURE_STORAGE_UNAVAILABLE'
      });
    }

    const { token } = getDecryptedTokenForUser(authResult.uid);
    if (!token) {
      return res.status(401).json({
        error: 'Grain Personal Access Token is not configured for this account.',
        code: 'TOKEN_MISSING'
      });
    }

    const upstreamResult = await executeUpstreamGrainRequest({
      url: validation.url,
      method: validation.method,
      token,
      bodyString: validation.bodyString
    });

    return res.status(200).json({
      httpStatus: upstreamResult.httpStatus,
      retryAfter: upstreamResult.retryAfter,
      bodyText: upstreamResult.bodyText
    });
  });
}


