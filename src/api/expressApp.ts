import express from 'express';
import crypto from 'crypto';
import {
  evaluateNormalizedGrammarAnswer,
  normalizeGermanGrammarAnswer,
  normalizeGrammarContent,
  normalizeLernstudioSet,
  scrambleOrderingTokensDeterministic,
  stripHeavyGrammarMediaForSync
} from '../shared/grammarEngine.js';
import {
  SUBJECT_PROMPTS,
  buildVerbSentenceGapExercise,
  getVerbById,
  getVerbByInfinitive,
  resolveVerbPraesensForm
} from '../shared/verbEngine.js';
import {
  getAuthoritativeAssignment,
  getAuthoritativeShortLink,
  hasRevokedShortLinkForAssignment,
  getAuthoritativeFirestore,
  getParentPortalToken,
  getParentPortalSnapshot,
  listSubmissionsByStudentId,
  listAssignmentsByGroup,
  listAuthoritativeAssignmentsDetailed,
  listAuthoritativeAssignmentsPage,
  saveAuthoritativeAssignment,
  restoreAuthoritativeHomeworkShortLink,
  regenerateAuthoritativeHomeworkShortLink,
  softDeleteAuthoritativeAssignment,
  getAuthoritativeSubmission,
  listAuthoritativeSubmissionsDetailed,
  listAuthoritativeSubmissionsPage,
  saveAuthoritativeSubmission,
  recordDuplicateAttemptConflict,
  deleteAuthoritativeSubmissionsForStudent,
  getAuthoritativePublishedSet,
  listAuthoritativePublishedSets,
  saveAuthoritativePublishedSet,
  isBuiltinCurriculumSetId,
  invalidateServerAssignmentCache,
  isSafeFirestoreDocId,
  resetAdminFirestoreForTesting
} from '../server/firebaseAdmin.js';
import { extractBearerToken, registerGrainServerRoutes } from '../server/grainServerProxy.js';
import { registerZoomServerRoutes } from '../server/zoomServerProxy.js';
import { handleMcpRequest } from './mcpServer.js';
import {
  emptyParentPortalDto,
  type ParentPortalDto,
  type ParentPortalHomeworkDtoRow
} from '../shared/parentPortalTypes.js';
import type { HomeworkLinkedRecording } from '../shared/homeworkTypes.js';
import { getFamilyStudentIds } from '../shared/parentPortalToken.js';
import {
  buildDailymotionEmbedUrl,
  getCompleteProviderUrls,
  getProviderMirror,
  isRecordingHostUrl,
  isZoomJoinUrl,
  loadRecordingMirrorStates,
  stripRemovedRecordingEntry,
  resolveRecordingUrlWithMirror
} from '../shared/recordingMirrorCore.js';
import { parseMirrorSettings } from '../shared/mirrorSettingsCore.js';
import { normalizeRecordingStartDatetime } from '../shared/recordingStartTime.js';
import { isHomeworkClosedByDate, parseHomeworkDateMs } from '../shared/homeworkDeadline.js';
import { isSafePublicImageUrl } from '../shared/shortLinkSanitizer.js';

const app = express();
// Review14 #30: trust exactly ONE proxy hop ONLY where a proxy actually
// exists (Vercel edge, or explicit TRUST_PROXY=1 behind a reverse
// proxy). Unconditional `trust proxy: 1` on a directly-exposed
// self-hosted server let any client spoof X-Forwarded-For and pick a
// fresh rate-limit bucket per request. Never raise above 1.
export function shouldTrustProxy(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.VERCEL === '1' || env.VERCEL_ENV || env.TRUST_PROXY === '1') return true;
  // Local test/dev only (tests simulate the proxy hop via XFF). A
  // production or bundled self-hosted server without a proxy must NOT
  // trust X-Forwarded-For — it is client-spoofable there.
  return (env.NODE_ENV === 'test' || env.NODE_ENV === 'development') && !String(process.argv[1] || '').endsWith('server.cjs');
}
app.set('trust proxy', shouldTrustProxy() ? 1 : false);
// Review14 #29: every API response is authenticated or capability-
// bearing — no-store by default (handlers may still tighten). TTS
// overrides to private caching below, never public.
app.use('/api', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  next();
});

/**
 * Review14 #7: publishing authority (create homework/short link,
 * publish a set) is the teacher account only — any self-registered
 * Firebase account could otherwise publish on the official domain
 * under a teacher-suggesting name. Same enforcement pattern as the
 * recordings retract route: always when a teacher uid env is set or
 * in production/Vercel/bundled server; bare local dev stays open so
 * local testing is not silently broken. Firestore rules pin the
 * direct-write path unconditionally (isTeacher).
 */
function teacherUid(): string {
  return (
    String(process.env.MCP_TEACHER_UID || '').trim() ||
    String(process.env.TEACHER_UID || '').trim() ||
    'oGDnAuh9HMYRklNcfTmlGpkyT3r1'
  );
}

/**
 * Strict teacher identity, enforced in EVERY runtime. The Boody Groq
 * proxies spend a real (free-tier) quota behind a server secret, so
 * they must not inherit the publish gate's bare-local-dev leniency:
 * any self-registered Firebase account reaching a dev/self-hosted
 * instance with GROQ_API_KEY set could otherwise burn the quota.
 */
export function isTeacherUid(uid: string): boolean {
  return Boolean(uid) && uid === teacherUid();
}

export function isTeacherPublishAllowed(uid: string): boolean {
  const enforce =
    Boolean(String(process.env.MCP_TEACHER_UID || process.env.TEACHER_UID || '').trim()) ||
    process.env.NODE_ENV === 'production' ||
    process.env.VERCEL === '1' ||
    Boolean(process.env.VERCEL_ENV) ||
    String(process.argv[1] || '').endsWith('server.cjs');
  return !enforce || isTeacherUid(uid);
}

/**
 * Review13 #45: never return raw internal error messages to clients.
 * Curated 4xx messages (validation/conflict/limit, thrown with an
 * explicit status) pass through; anything else (Firestore/network
 * internals) is logged server-side and answered generically.
 */
export function clientErrorMessage(err: any, fallback: string): string {
  const status = Number(err?.status);
  if (Number.isFinite(status) && status >= 400 && status < 500 && typeof err?.message === 'string' && err.message) {
    return err.message;
  }
  if (err) console.error('[expressApp]', fallback, err);
  return fallback;
}
// S7-68: body size scoped by path. The old global 50mb parser ran
// before every limiter/auth check, so an unauthenticated 50MB body was
// fully parsed before any rejection. Public/portal/homework-submit
// payloads are small (answers, tokens): 2mb is generous. Only the
// authenticated bulk paths keep a large limit — workspace delta
// legitimately carries up to 10M chars of chunks, teacher assignments
// and published sets can embed set snapshots/media.
// Review13 #14: homework submissions are unauthenticated student
// traffic — they no longer get the 25mb parser (answers are small;
// 2mb is generous). Remaining large paths all require a Bearer token,
// gated below BEFORE parsing.
const LARGE_BODY_PATHS = [
  '/api/workspace/delta',
  '/api/teacher/assignments',
  '/api/homework/sets'
];
// Review23 R21: Express routing is case-insensitive and trailing-slash
// tolerant, but every gate below compared req.path case-sensitively —
// POST /API/PARENT/RESOLVE (or /api/tts/) reached the handler with NO
// pre-parse rate limit, and /API/HOMEWORK/SETS skipped the Bearer
// pre-gate. Gates must classify the same path the router will match.
export function normalizeGatePath(rawPath: unknown): string {
  const lower = String(rawPath || '').toLowerCase().replace(/\/+$/, '');
  return lower || '/';
}
const smallJsonParser = express.json({ limit: '2mb' });
const largeJsonParser = express.json({ limit: '25mb' });
app.use((req, res, next) => {
  // Tenth review: don't parse a 25mb body for a request that will 401.
  // Teacher assignments + workspace delta always require a Bearer token
  // (checked again cryptographically in the handlers); reject the
  // tokenless case before any body parsing. Student submission paths
  // stay unauthenticated by design and are not gated here.
  // Review13 #14: per-IP rate limits run BEFORE body parsing, so a
  // flood of huge bodies is rejected without parsing them first.
  // (Bucket maps/functions are declared below; handlers run after
  // module init, so referencing them here is safe.)
  const gatePath = normalizeGatePath(req.path);
  try {
    const ip = getHomeworkClientIp(req);
    // Review15 #7: EVERY large/expensive route gets a per-IP ceiling
    // BEFORE body parsing. Workspace delta (25mb parser) previously had
    // none here — a fake Bearer header was enough to make the server
    // parse 25MB per request, unlimited — and TTS/Grain/Zoom/MCP (2mb)
    // were only limited inside their handlers, after parsing + auth.
    // Ceilings mirror or generously exceed the in-handler per-uid/IP
    // caps so legitimate teacher traffic (sync bursts, two devices
    // behind one NAT, game TTS) never trips them.
    const limited = req.method === 'OPTIONS' ? null :
      gatePath.startsWith('/api/homework')
        ? checkHomeworkRateLimit(ip)
        : gatePath.startsWith('/api/parent')
          ? checkParentPortalRateLimit(ip)
          : gatePath.startsWith('/api/teacher')
            ? checkSlidingWindowLimit(teacherRateLimitBuckets, ip, teacherRateLimitMaxRequests)
            : gatePath === '/api/workspace/delta' || gatePath.startsWith('/api/workspace/')
              ? checkEarlyIpRateLimit('workspace', ip, 240)
              : gatePath.startsWith('/api/grain')
                ? checkEarlyIpRateLimit('grain', ip, 300)
                : gatePath.startsWith('/api/zoom')
                  ? checkEarlyIpRateLimit('zoom', ip, 300)
                  : gatePath.startsWith('/api/mcp')
                    // 600/min pre-parse flood bound; the MCP handler's
                    // own 60/min/IP stays the authoritative limit (an
                    // early 60 would double-count the same bucket).
                    ? checkEarlyIpRateLimit('mcp', ip, 600)
                    : gatePath === '/api/tts'
                      ? checkEarlyIpRateLimit('tts', ip, 480)
                      : gatePath === '/api/boody/groq'
                        ? checkEarlyIpRateLimit('boody-groq', ip, 60)
                        : gatePath === '/api/boody/transcribe'
                          ? checkEarlyIpRateLimit('boody-transcribe', ip, 60)
                        : null;
    if (limited && !limited.allowed) {
      res.setHeader('Retry-After', String(limited.retryAfterSeconds || 60));
      return res.status(429).json({ success: false, error: 'Too many requests. Please wait a minute.' });
    }
  } catch (err) {
    console.warn('Early rate limit check failed (failing open):', err);
  }
  if (
    (gatePath === '/api/workspace/delta' ||
      gatePath === '/api/teacher/assignments' ||
      gatePath === '/api/homework/sets') &&
    req.method !== 'GET' &&
    req.method !== 'HEAD' &&
    req.method !== 'OPTIONS' &&
    !extractBearerToken(req.headers.authorization)
  ) {
    return res.status(401).json({ error: 'Unauthorized: Firebase Bearer token is required' });
  }
  const large = LARGE_BODY_PATHS.some(
    (path) => gatePath === path || gatePath.startsWith(`${path}/`)
  );
  (large ? largeJsonParser : smallJsonParser)(req, res, next);
});
app.use(express.urlencoded({ limit: '1mb', extended: true }));
// Clean JSON for parser rejections (413 oversize / 400 malformed)
// instead of Express's default HTML error page.
app.use((err: any, _req: any, res: any, next: any) => {
  if (err?.type === 'entity.too.large' || err?.status === 413) {
    return res.status(413).json({ success: false, error: 'Request body too large' });
  }
  if (err?.type === 'entity.parse.failed' || err instanceof SyntaxError) {
    return res.status(400).json({ success: false, error: 'Malformed JSON body' });
  }
  return next(err);
});

const allowedAppOrigins = new Set<string>([
  'https://localhost', 'capacitor://localhost', 'ionic://localhost',
  // Review23 R22: the pinned production domain is always its own
  // allowed origin — relying on VERCEL_PROJECT_PRODUCTION_URL being
  // exposed to the function meant an env change 403'd every POST
  // from the PC web app (browsers send Origin on same-origin POSTs).
  'https://gluck-froh-und-n-br5l.vercel.app'
]);

const addConfiguredOrigin = (value?: string) => {
  const raw = String(value || '').trim();
  if (!raw) return;
  try {
    const url = new URL(raw.includes('://') ? raw : `https://${raw}`);
    allowedAppOrigins.add(url.origin);
  } catch {
    // Ignore malformed deployment URL configuration.
  }
};

addConfiguredOrigin(process.env.APP_URL);
addConfiguredOrigin(process.env.VERCEL_URL);
addConfiguredOrigin(process.env.VERCEL_PROJECT_PRODUCTION_URL);

/**
 * Review21 team11: a loopback Origin is allowed in EVERY runtime, not
 * only outside production. The bundled self-hosted server
 * (NODE_ENV=production, HOST=127.0.0.1 — server.ts's default bind)
 * serves the app from http://localhost:<port>, so gating loopback on
 * NODE_ENV made every browser API call from its own page 403. A web
 * page cannot forge its Origin header, so a loopback Origin really is
 * a page served from this machine; a remote site's Origin never
 * matches. Non-loopback origins still need the configured allowlist.
 * CrossD: in production only THIS server's own port is trusted — any
 * other local page (another dev server the teacher happens to open)
 * could otherwise mint a loopback Grain/Zoom session token, whose
 * issuance trusts loopback socket + loopback Origin. Dev keeps any
 * port (Vite preview on 5173 etc.); a custom production origin can
 * still be allowlisted via APP_URL.
 */
export function isAllowedAppOrigin(origin: string): boolean {
  if (!origin) return true;
  if (allowedAppOrigins.has(origin)) return true;
  const m = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::(\d+))?$/i.exec(origin);
  if (!m) return false;
  if (process.env.NODE_ENV !== 'production') return true;
  const parsedPort = Number(process.env.PORT);
  const ownPort = Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort <= 65535
    ? parsedPort
    : 3000; // server.ts default
  return Number(m[2]) === ownPort;
}

app.use((req, res, next) => {
  const origin = typeof req.headers?.origin === 'string' ? req.headers.origin.trim() : '';
  const isAllowedOrigin = isAllowedAppOrigin(origin);
  // Electron serves the app from file://, whose serialized Origin is
  // the literal 'null' — Boody's Groq/voice proxies were therefore
  // 403 for every desktop call. Allow 'null' ONLY on those two
  // teacher-token-authenticated routes (no cookies are involved, and
  // a sandboxed third-party frame still has no teacher ID token);
  // every other route keeps rejecting it. Credentials are not echoed
  // for 'null': ACAO 'null' + credentials would be both invalid and
  // broader than needed.
  const gatePath = normalizeGatePath(req.path);
  const isBoodyProxyPath = gatePath === '/api/boody/groq' || gatePath === '/api/boody/transcribe';
  const isNullOriginBoody = origin === 'null' && isBoodyProxyPath;

  if (origin && !isAllowedOrigin && !isNullOriginBoody) {
    return res.status(403).json({ error: 'Origin is not allowed' });
  }
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    if (!isNullOriginBoody) {
      res.setHeader('Access-Control-Allow-Credentials', 'true');
    }
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Owner-Uid, X-Grain-Session-Token, X-Grain-Local-Client, X-Zoom-Session-Token, X-Zoom-Local-Client');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

// Per-IP sliding-window rate limiter for the public homework API, copied from
// the Grain proxy pattern (grainServerProxy.ts checkGrainProxyRateLimit).
// Homework routes are unauthenticated student traffic, so the limit is generous
// (600/min/IP: a whole class behind one school NAT can submit at once) — it
// exists to stop floods that would burn the Firestore free quota, not to police
// normal use. The check-answer oracle gets its own stricter per-link cap below.
const homeworkRateLimitBuckets = new Map<string, number[]>();
let homeworkRateLimitMaxRequests = 600;
let homeworkRateLimitWindowMs = 60 * 1000;
// L22: the in-memory rate-limit maps and the portal DTO cache grow forever
// per serverless instance — entries are filtered on access but never
// deleted, so one-off IPs/tokens accumulate without bound. Each map is
// capped: once it passes the cap, expired entries are swept and the
// oldest-inserted keys are evicted. The caps are generous (far above the
// real peer/parent population) so eviction only ever drops cold entries.
let rateLimitBucketMapMaxKeys = 5000;
let parentPortalDtoCacheMaxEntries = 1000;

/** Test hook: lowers the in-memory map caps so eviction is observable. */
export function __setInMemoryMapCapsForTesting(maxBucketKeys: number, maxDtoEntries: number): void {
  rateLimitBucketMapMaxKeys = Math.max(1, maxBucketKeys);
  parentPortalDtoCacheMaxEntries = Math.max(1, maxDtoEntries);
  homeworkRateLimitBuckets.clear();
  parentPortalRateLimitBuckets.clear();
  checkAnswerAttemptBuckets.clear();
  parentPortalDtoCache.clear();
}

/** Test hook: current in-memory map sizes. */
export function __getInMemoryMapSizesForTesting(): {
  homeworkRateLimitBuckets: number;
  parentPortalRateLimitBuckets: number;
  checkAnswerAttemptBuckets: number;
  parentPortalDtoCache: number;
} {
  return {
    homeworkRateLimitBuckets: homeworkRateLimitBuckets.size,
    parentPortalRateLimitBuckets: parentPortalRateLimitBuckets.size,
    checkAnswerAttemptBuckets: checkAnswerAttemptBuckets.size,
    parentPortalDtoCache: parentPortalDtoCache.size
  };
}

/**
 * Drops fully-expired buckets, then oldest-inserted keys, until the map
 * is back under its cap. Only runs when the map is over the cap, so the
 * per-request cost is a single size comparison in the common case.
 */
function evictStaleRateLimitBuckets(map: Map<string, number[]>, cutoffMs: number): void {
  // L22: the map must stay bounded AT the cap — evicting down to cap-1
  // makes room for the key the caller is about to insert.
  if (map.size < rateLimitBucketMapMaxKeys) return;
  for (const [key, timestamps] of map) {
    if (!timestamps.some((ts) => ts > cutoffMs)) map.delete(key);
    if (map.size < rateLimitBucketMapMaxKeys) return;
  }
  while (map.size >= rateLimitBucketMapMaxKeys) {
    const oldestKey = map.keys().next().value;
    if (oldestKey === undefined) break;
    map.delete(oldestKey);
  }
}

export function __setHomeworkRateLimitForTesting(maxRequests: number, windowMs = 60000): void {
  homeworkRateLimitMaxRequests = Math.max(1, maxRequests);
  homeworkRateLimitWindowMs = Math.max(100, windowMs);
  homeworkRateLimitBuckets.clear();
  checkAnswerAttemptBuckets.clear();
}

function checkHomeworkRateLimit(bucketKey: string): { allowed: boolean; retryAfterSeconds?: number } {
  const now = Date.now();
  const cutoff = now - homeworkRateLimitWindowMs;
  evictStaleRateLimitBuckets(homeworkRateLimitBuckets, cutoff);
  const existing = (homeworkRateLimitBuckets.get(bucketKey) || []).filter((ts) => ts > cutoff);
  if (existing.length >= homeworkRateLimitMaxRequests) {
    const oldest = existing[0] || now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + homeworkRateLimitWindowMs - now) / 1000));
    homeworkRateLimitBuckets.set(bucketKey, existing);
    return { allowed: false, retryAfterSeconds };
  }
  existing.push(now);
  homeworkRateLimitBuckets.set(bucketKey, existing);
  return { allowed: true };
}

function getHomeworkClientIp(req: any): string {
  // Trust only the real proxy: with `trust proxy` set to 1 above, Express's
  // req.ip is the address the Vercel edge appended to X-Forwarded-For, so a
  // client-supplied first XFF entry can no longer pick a fresh rate-limit
  // bucket per request. req.ip's getter throws when the request has no
  // socket (e.g. the in-process mock fetch used by tests, which calls
  // app.handle with a plain object) — fall back to the LAST XFF entry (the
  // one a trusted proxy appends) and then to the socket address.
  try {
    const trustedIp = typeof req.ip === 'string' ? req.ip.trim() : '';
    if (trustedIp) return trustedIp;
  } catch {}
  try {
    const forwarded = String(req.headers?.['x-forwarded-for'] || '')
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);
    if (forwarded.length > 0 && shouldTrustProxy()) return forwarded[forwarded.length - 1]; // R14-30: XFF only behind a real proxy
    const sockAddr = req?.socket?.remoteAddress || req?.connection?.remoteAddress;
    if (sockAddr) return String(sockAddr);
  } catch {}
  return 'unknown';
}

// Tighter per-IP sliding-window limiter for the parent portal (60/min/IP):
// parent traffic is a handful of families, not a whole class behind one NAT.
// Deliberately separate from the 600/min homework limiter above.
const parentPortalRateLimitBuckets = new Map<string, number[]>();
const PARENT_PORTAL_RATE_LIMIT_MAX = 60;
const PARENT_PORTAL_RATE_LIMIT_WINDOW_MS = 60 * 1000;

function checkParentPortalRateLimit(bucketKey: string): { allowed: boolean; retryAfterSeconds?: number } {
  const now = Date.now();
  const cutoff = now - PARENT_PORTAL_RATE_LIMIT_WINDOW_MS;
  evictStaleRateLimitBuckets(parentPortalRateLimitBuckets, cutoff);
  const existing = (parentPortalRateLimitBuckets.get(bucketKey) || []).filter((ts) => ts > cutoff);
  if (existing.length >= PARENT_PORTAL_RATE_LIMIT_MAX) {
    const oldest = existing[0] || now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + PARENT_PORTAL_RATE_LIMIT_WINDOW_MS - now) / 1000));
    parentPortalRateLimitBuckets.set(bucketKey, existing);
    return { allowed: false, retryAfterSeconds };
  }
  existing.push(now);
  parentPortalRateLimitBuckets.set(bucketKey, existing);
  return { allowed: true };
}

// S7-68: rate limits for /api/tts (per Firebase uid, checked in the
// handler after verification) and /api/teacher/* (per IP here, before
// auth work). Generous ceilings: TTS in games can fire per word
// (240/min/uid), teacher sync/retract bursts stay far under 300/min/IP.
const ttsRateLimitBuckets = new Map<string, number[]>();
const teacherRateLimitBuckets = new Map<string, number[]>();
let ttsRateLimitMaxRequests = 240;
let teacherRateLimitMaxRequests = 300;
const TTS_TEACHER_RATE_LIMIT_WINDOW_MS = 60 * 1000;

export function __setTtsRateLimitForTesting(maxRequests: number): void {
  ttsRateLimitMaxRequests = Math.max(1, maxRequests);
  ttsRateLimitBuckets.clear();
}
export function __setTeacherRateLimitForTesting(maxRequests: number): void {
  teacherRateLimitMaxRequests = Math.max(1, maxRequests);
  teacherRateLimitBuckets.clear();
}

// Review15 #7: pre-parse per-IP buckets for workspace/Grain/Zoom/MCP/TTS
// (see the body-parser middleware above). One map, scope-prefixed keys,
// same bounded-eviction sliding window as the other limiters.
const earlyIpRateLimitBuckets = new Map<string, number[]>();
let earlyIpRateLimitOverrideForTesting: number | null = null;

/** Test hook: force every early-IP scope to one ceiling (null restores). */
export function __setEarlyIpRateLimitForTesting(maxRequests: number | null): void {
  earlyIpRateLimitOverrideForTesting =
    maxRequests === null ? null : Math.max(1, maxRequests);
  earlyIpRateLimitBuckets.clear();
}

function checkEarlyIpRateLimit(
  scope: string,
  ip: string,
  maxRequests: number
): { allowed: boolean; retryAfterSeconds?: number } {
  return checkSlidingWindowLimit(
    earlyIpRateLimitBuckets,
    `early:${scope}:${ip}`,
    earlyIpRateLimitOverrideForTesting ?? maxRequests
  );
}

function checkSlidingWindowLimit(
  buckets: Map<string, number[]>,
  bucketKey: string,
  maxRequests: number
): { allowed: boolean; retryAfterSeconds?: number } {
  const now = Date.now();
  const cutoff = now - TTS_TEACHER_RATE_LIMIT_WINDOW_MS;
  evictStaleRateLimitBuckets(buckets, cutoff);
  const existing = (buckets.get(bucketKey) || []).filter((ts) => ts > cutoff);
  if (existing.length >= maxRequests) {
    const oldest = existing[0] || now;
    buckets.set(bucketKey, existing);
    return {
      allowed: false,
      retryAfterSeconds: Math.max(
        1,
        Math.ceil((oldest + TTS_TEACHER_RATE_LIMIT_WINDOW_MS - now) / 1000)
      )
    };
  }
  existing.push(now);
  buckets.set(bucketKey, existing);
  return { allowed: true };
}

// MCP server for Muse / Gemini / Instinct (POST /api/mcp only; Bearer
// token auth + its own 60/min/IP rate limit inside the handler).
app.use('/api/mcp', handleMcpRequest);

// /api/homework/check-answer is an answer-key oracle: anyone holding a shortId
// can probe it question by question. Cap probes per link + IP so enumerating a
// whole assignment key is slow, while a real student (one check per question,
// a ~100-question homework) never hits it.
//
// G4 (sixth-pass 2026-12-07): the flat 300/link bucket alone does NOT stop
// enumeration — a 4-option question costs at most 3 probes, so a whole
// 100-question key fits in 300 probes and a 20–40-question homework in
// 60–120. A second, per-question bucket caps probes at 2–3 checks per
// (link, question) per hour: a legitimate student checks a question once
// (twice if they fix a typo), an enumerator runs dry after 3 guesses on
// the first few questions. Both buckets must pass before grading.
const checkAnswerAttemptBuckets = new Map<string, number[]>();
const checkAnswerPerQuestionBuckets = new Map<string, number[]>();
let checkAnswerMaxAttemptsPerWindow = 300;
let checkAnswerMaxAttemptsPerQuestionPerWindow = 3;
let checkAnswerWindowMs = 60 * 60 * 1000;

export function __setCheckAnswerAttemptCapForTesting(maxAttempts: number, windowMs = 60 * 60 * 1000, perQuestionMaxAttempts = 3): void {
  checkAnswerMaxAttemptsPerWindow = Math.max(1, maxAttempts);
  checkAnswerMaxAttemptsPerQuestionPerWindow = Math.max(1, perQuestionMaxAttempts);
  checkAnswerWindowMs = Math.max(100, windowMs);
  checkAnswerAttemptBuckets.clear();
  checkAnswerPerQuestionBuckets.clear();
}

function checkAttemptBucket(
  buckets: Map<string, number[]>,
  bucketKey: string,
  maxAttempts: number
): { allowed: boolean; retryAfterSeconds?: number; consumedAt?: number } {
  const now = Date.now();
  const cutoff = now - checkAnswerWindowMs;
  evictStaleRateLimitBuckets(buckets, cutoff);
  const existing = (buckets.get(bucketKey) || []).filter((ts) => ts > cutoff);
  if (existing.length >= maxAttempts) {
    const oldest = existing[0] || now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + checkAnswerWindowMs - now) / 1000));
    buckets.set(bucketKey, existing);
    return { allowed: false, retryAfterSeconds };
  }
  existing.push(now);
  buckets.set(bucketKey, existing);
  return { allowed: true, consumedAt: now };
}

/** Review13 #37: give back a consumed attempt (empty/invalid probe). */
function refundAttemptBucket(buckets: Map<string, number[]>, bucketKey: string, consumedAt?: number): void {
  if (!consumedAt) return;
  const existing = buckets.get(bucketKey);
  if (!existing) return;
  const idx = existing.indexOf(consumedAt);
  if (idx >= 0) existing.splice(idx, 1);
  buckets.set(bucketKey, existing);
}

function checkCheckAnswerAttemptCap(bucketKey: string): { allowed: boolean; retryAfterSeconds?: number; consumedAt?: number } {
  return checkAttemptBucket(checkAnswerAttemptBuckets, bucketKey, checkAnswerMaxAttemptsPerWindow);
}

function checkCheckAnswerPerQuestionCap(bucketKey: string): { allowed: boolean; retryAfterSeconds?: number; consumedAt?: number } {
  return checkAttemptBucket(checkAnswerPerQuestionBuckets, bucketKey, checkAnswerMaxAttemptsPerQuestionPerWindow);
}

// Authoritative Firestore helpers (short-TTL process-local assignment lookup cache in firebaseAdmin)
export function resetServerMemoryCacheOnly(): void {
  invalidateServerAssignmentCache();
}

export function resetHomeworkStoresForTesting(): void {
  resetAdminFirestoreForTesting();
}

async function getServerAssignment(id: string): Promise<any | null> {
  return await getAuthoritativeAssignment(id);
}

async function listServerAssignments(ownerUid: string) {
  // Review18 #27: detailed form carries the truncation marker.
  return await listAuthoritativeAssignmentsDetailed(ownerUid);
}

async function saveServerAssignment(normalized: any, verifiedUid: string): Promise<any> {
  return await saveAuthoritativeAssignment(normalized, verifiedUid);
}

async function listServerSubmissions(ownerUid: string, assignmentId?: string | null) {
  // Review18 #27: detailed form carries the truncation marker.
  return await listAuthoritativeSubmissionsDetailed(ownerUid, assignmentId);
}

async function saveServerSubmission(sub: any, targetHw: any): Promise<{ submission: any; isIdempotentRetry?: boolean }> {
  try {
    return await saveAuthoritativeSubmission(sub, targetHw);
  } catch (err: any) {
    // N9-F4: a duplicate-attempt rejection is teacher-visible evidence —
    // someone may have filed a completed homework under this child's name
    // and locked the real child out of that attempt. Record the conflict
    // (fire-and-forget; logging never fails the submission response) so
    // get_homework_status can surface it with the conflicting id.
    if (err?.code === 'DUPLICATE_ATTEMPT') {
      recordDuplicateAttemptConflict({
        ownerUid: String(targetHw?.ownerUid || sub?.ownerUid || ''),
        assignmentId: String(targetHw?.id || sub?.assignmentId || ''),
        assignmentTitle: String(targetHw?.title || sub?.assignmentTitle || ''),
        studentId: sub?.studentId ? String(sub.studentId) : undefined,
        participantId: sub?.participantId ? String(sub.participantId) : undefined,
        studentName: String(sub?.studentName || ''),
        attemptNumber: Number(sub?.attemptNumber || 1),
        conflictingSubmissionId: String(err?.conflictingSubmissionId || ''),
        conflictingCompletedAt: String(err?.conflictingCompletedAt || ''),
        rejectedScore: typeof sub?.scorePercentage === 'number' ? sub.scorePercentage : undefined
      }).catch(() => {});
    }
    throw err;
  }
}

// 1. Health check
app.all('/api/health', (req, res) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.status(200).json({ status: 'ok' });
});

// Review15 #26: the Google TTS fetch had no timeout (a hung upstream
// held the serverless function to the platform limit) and the whole
// response was buffered unbounded. 500 chars of speech is well under
// 1MB of MP3; 2MB is a generous hard cap, read as a stream.
export const TTS_UPSTREAM_MAX_BYTES = 2 * 1024 * 1024;
let ttsUpstreamTimeoutMs = 10 * 1000;

/** Test hook: shrink the TTS upstream timeout so abort is observable. */
export function __setTtsUpstreamTimeoutForTesting(timeoutMs: number): void {
  ttsUpstreamTimeoutMs = Math.max(10, timeoutMs);
}

async function readBoundedTtsAudio(response: any): Promise<Buffer | null> {
  const declared = Number(
    typeof response?.headers?.get === 'function'
      ? response.headers.get('content-length')
      : response?.headers?.['content-length']
  );
  if (Number.isFinite(declared) && declared > TTS_UPSTREAM_MAX_BYTES) return null;
  const reader = response?.body?.getReader?.();
  if (reader) {
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > TTS_UPSTREAM_MAX_BYTES) {
          try { await reader.cancel(); } catch {}
          return null;
        }
        chunks.push(value);
      }
    }
    return Buffer.concat(chunks.map((c) => Buffer.from(c)));
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  return buffer.byteLength > TTS_UPSTREAM_MAX_BYTES ? null : buffer;
}

// 3. TTS Proxy Endpoint
app.get('/api/tts', async (req, res) => {
  const authHeader = String(req.headers.authorization || '');
  const bearerToken = extractBearerToken(authHeader);
  if (!bearerToken) {
    return res.status(401).json({ error: 'Unauthorized: Firebase Bearer token is required for TTS' });
  }

  const verification = await verifyFirebaseIdToken(bearerToken);
  if (!verification.isValid || !verification.payload) {
    return res.status(401).json({
      error: 'Unauthorized: Invalid Firebase ID token'
    });
  }

  // S7-68: per-uid TTS cap (after auth, so the bucket is the account,
  // not a shared NAT IP; 240/min keeps game pronunciation bursts fine).
  const ttsRate = checkSlidingWindowLimit(
    ttsRateLimitBuckets,
    `tts:${verification.payload.sub}`,
    ttsRateLimitMaxRequests
  );
  if (!ttsRate.allowed) {
    res.setHeader('Retry-After', String(ttsRate.retryAfterSeconds || 60));
    return res.status(429).json({ error: 'Too many TTS requests. Please wait a minute.' });
  }
  // Review14 #34: per-uid alone is bypassed by rotating self-registered
  // accounts — a per-IP ceiling (2x the uid cap, NAT-friendly) binds too.
  const ttsIpRate = checkSlidingWindowLimit(
    ttsRateLimitBuckets,
    `tts-ip:${getHomeworkClientIp(req)}`,
    ttsRateLimitMaxRequests * 2
  );
  if (!ttsIpRate.allowed) {
    res.setHeader('Retry-After', String(ttsIpRate.retryAfterSeconds || 60));
    return res.status(429).json({ error: 'Too many TTS requests. Please wait a minute.' });
  }

  try {
    const text = ((req.query.text as string) || '').trim();
    const lang = ((req.query.lang as string) || 'de').trim();
    if (!text) {
      return res.status(400).json({ error: 'Missing text parameter' });
    }
    if (text.length > 500) {
      return res.status(400).json({ error: 'Text parameter exceeds maximum length of 500 characters' });
    }
    const allowedLangs = new Set(['de', 'ar', 'en', 'de-DE', 'ar-SA', 'en-US']);
    if (!allowedLangs.has(lang)) {
      return res.status(400).json({ error: 'Unsupported language code' });
    }
    const encoded = encodeURIComponent(text);
    const ttsUrl = `https://translate.googleapis.com/translate_tts?client=gtx&sl=${lang}&tl=${lang}&dt=t&q=${encoded}`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), ttsUpstreamTimeoutMs);
    let buffer: Buffer | null;
    try {
      const response = await fetch(ttsUrl, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          Referer: 'https://translate.google.com/',
        },
        signal: controller.signal
      });
      if (!response.ok) {
        return res.status(response.status).send('TTS fetch failed');
      }
      buffer = await readBoundedTtsAudio(response);
    } finally {
      clearTimeout(timeoutId);
    }
    if (buffer === null) {
      return res.status(502).json({ error: 'TTS upstream response exceeded the maximum allowed size' });
    }
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Cache-Control', 'private, max-age=86400'); // #29: authenticated, never shared-cache
    res.send(buffer);
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      return res.status(504).json({ error: 'TTS upstream timed out' });
    }
    console.error('TTS endpoint error:', err);
    res.status(500).json({ error: 'TTS failed' });
  }
});


// 3b. Boody Groq proxy (2026-12-20, Abdo: key in Vercel, never GitHub —
// the repo is public — and never on the device). The GROQ_API_KEY env
// var exists only on Vercel; this route is Firebase-authenticated,
// teacher-only, and rate-limited so the free Groq quota cannot be
// burned by anyone who finds the URL. Model is pinned server-side; the
// client sends only the prompt. Missing key -> 503 and the client
// falls back to free Gemini, so shipping this before the secret is set
// changes nothing for the teacher.
const boodyGroqRateLimitBuckets = new Map<string, number[]>();
/**
 * Review23: Groq replies were read with upstream.json() — unbounded
 * buffering of a third-party body inside the serverless function
 * (the TTS route already caps its upstream read). A chat reply is
 * capped at 3072 completion tokens and a transcript is short text,
 * so 1MB is generous; oversize/malformed reads as null and the
 * caller answers its existing sanitized 502 (Gemini fallback).
 */
export const BOODY_GROQ_UPSTREAM_MAX_BYTES = 1024 * 1024;
export async function readBoundedUpstreamJson(response: any): Promise<any | null> {
  try {
    const declared = Number(
      typeof response?.headers?.get === 'function'
        ? response.headers.get('content-length')
        : response?.headers?.['content-length']
    );
    if (Number.isFinite(declared) && declared > BOODY_GROQ_UPSTREAM_MAX_BYTES) return null;
    const reader = response?.body?.getReader?.();
    let text: string;
    if (reader) {
      const chunks: Uint8Array[] = [];
      let total = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          total += value.byteLength;
          if (total > BOODY_GROQ_UPSTREAM_MAX_BYTES) {
            try { await reader.cancel(); } catch {}
            return null;
          }
          chunks.push(value);
        }
      }
      text = Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
    } else {
      text = await response.text();
      if (Buffer.byteLength(text, 'utf8') > BOODY_GROQ_UPSTREAM_MAX_BYTES) return null;
    }
    return JSON.parse(text);
  } catch {
    return null;
  }
}
const BOODY_GROQ_MODEL = 'openai/gpt-oss-120b';
// Matches the client's GROQ_MAX_PROMPT_CHARS and the prompt builder's
// own <60k bound: at 48k a legitimate full-data prompt was 413'd
// before Groq ever saw it, so the heavy brain silently never ran.
const BOODY_GROQ_MAX_PROMPT_CHARS = 64_000;
app.post('/api/boody/groq', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store'); // Team20: prompt reply never cached
  const authHeader = String(req.headers.authorization || '');
  const bearerToken = extractBearerToken(authHeader);
  if (!bearerToken) {
    return res.status(401).json({ error: 'Unauthorized: Firebase Bearer token is required' });
  }
  const verification = await verifyFirebaseIdToken(bearerToken);
  if (!verification.isValid || !verification.payload) {
    return res.status(401).json({ error: 'Unauthorized: Invalid Firebase ID token' });
  }
  if (!isTeacherUid(verification.payload.sub)) {
    return res.status(403).json({ error: 'Forbidden: teacher account only' });
  }
  // Validate + secret check BEFORE consuming rate-limit budget: a
  // 400/413/503 (incl. the pre-secret period, when every turn falls
  // back to Gemini) must not burn the teacher's 20/min allowance.
  const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt : '';
  if (!prompt.trim()) {
    return res.status(400).json({ error: 'Missing prompt' });
  }
  if (prompt.length > BOODY_GROQ_MAX_PROMPT_CHARS) {
    return res.status(413).json({ error: 'Prompt too large' });
  }
  const apiKey = String(process.env.GROQ_API_KEY || '').trim();
  if (!apiKey) {
    return res.status(503).json({ error: 'groq-not-configured' });
  }
  const uidRate = checkSlidingWindowLimit(
    boodyGroqRateLimitBuckets,
    `boody-groq:${verification.payload.sub}`,
    20
  );
  if (!uidRate.allowed) {
    res.setHeader('Retry-After', String(uidRate.retryAfterSeconds || 60));
    return res.status(429).json({ error: 'Too many Boody requests. Please wait a minute.' });
  }
  const ipRate = checkSlidingWindowLimit(
    boodyGroqRateLimitBuckets,
    `boody-groq-ip:${getHomeworkClientIp(req)}`,
    40
  );
  if (!ipRate.allowed) {
    res.setHeader('Retry-After', String(ipRate.retryAfterSeconds || 60));
    return res.status(429).json({ error: 'Too many Boody requests. Please wait a minute.' });
  }
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 45_000);
  try {
    const upstream = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: BOODY_GROQ_MODEL,
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.2,
        max_completion_tokens: 3072,
      }),
      signal: controller.signal,
      redirect: 'error', // Team20: a redirect must never carry the key onward
    });
    if (!upstream.ok) {
      // Sanitized: status only, never the upstream body or the key.
      // Team20: release the unread body instead of holding the socket.
      try { await upstream.body?.cancel(); } catch {}
      return res.status(upstream.status === 429 ? 429 : 502).json({
        error: upstream.status === 429 ? 'groq-quota' : 'groq-upstream-failed',
      });
    }
    const data: any = await readBoundedUpstreamJson(upstream);
    // A length-truncated reply is unparseable JSON downstream and
    // would NOT fall back to Gemini (the router only falls back on
    // failure) — surface it as a failure so Gemini answers instead.
    if (data?.choices?.[0]?.finish_reason === 'length') {
      return res.status(502).json({ error: 'groq-truncated' });
    }
    // Team20: any other non-'stop' finish (content_filter, tool_calls,
    // ...) is likewise an incomplete reply the router would NOT fall
    // back from — surface it as a failure so Gemini answers instead.
    const finishReason = data?.choices?.[0]?.finish_reason;
    if (finishReason != null && finishReason !== 'stop') {
      return res.status(502).json({ error: 'groq-incomplete' });
    }
    const text = String(data?.choices?.[0]?.message?.content || '').trim();
    if (!text) {
      return res.status(502).json({ error: 'groq-empty' });
    }
    return res.status(200).json({ text, via: 'groq', model: BOODY_GROQ_MODEL });
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      return res.status(504).json({ error: 'groq-upstream-timeout' });
    }
    console.error('Boody Groq proxy error:', err?.message || err);
    return res.status(502).json({ error: 'groq-upstream-failed' });
  } finally {
    clearTimeout(timeoutId);
  }
});

// 3c. Boody voice ears (2026-12-20, Abdo: Groq Whisper). Same trust
// shape as the Groq brain proxy above: GROQ_API_KEY only as a Vercel
// env secret, Firebase-authenticated, teacher-only, rate-limited.
// The client sends one short mic recording as base64 JSON (2mb small
// parser caps it; ~60s of opus is ~250KB); the model is pinned
// server-side to whisper-large-v3-turbo with Arabic forced, so a
// leaked URL cannot burn the free quota or pick another model.
// Audio and transcript are never logged or stored. Missing key ->
// 503 and the client says so honestly (typed chat unaffected).
const BOODY_WHISPER_MODEL = 'whisper-large-v3-turbo';
const BOODY_AUDIO_MIME_EXT: Record<string, string> = {
  'audio/webm': 'webm',
  'audio/mp4': 'mp4',
  'audio/ogg': 'ogg',
  'audio/mpeg': 'mp3',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/m4a': 'm4a',
  'audio/x-m4a': 'm4a',
};
const BOODY_AUDIO_MAX_BASE64_CHARS = 1_500_000; // ~1.1MB decoded
app.post('/api/boody/transcribe', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store'); // Team20: transcript never cached
  const authHeader = String(req.headers.authorization || '');
  const bearerToken = extractBearerToken(authHeader);
  if (!bearerToken) {
    return res.status(401).json({ error: 'Unauthorized: Firebase Bearer token is required' });
  }
  const verification = await verifyFirebaseIdToken(bearerToken);
  if (!verification.isValid || !verification.payload) {
    return res.status(401).json({ error: 'Unauthorized: Invalid Firebase ID token' });
  }
  if (!isTeacherUid(verification.payload.sub)) {
    return res.status(403).json({ error: 'Forbidden: teacher account only' });
  }
  // Validate + secret check BEFORE consuming rate-limit budget (same
  // reasoning as the Groq brain route above).
  const mimeType = String(req.body?.mimeType || '').split(';')[0].trim().toLowerCase();
  const ext = BOODY_AUDIO_MIME_EXT[mimeType];
  const audioBase64 = typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64 : '';
  if (!ext || !audioBase64) {
    return res.status(400).json({ error: 'Missing or unsupported audio' });
  }
  if (audioBase64.length > BOODY_AUDIO_MAX_BASE64_CHARS) {
    return res.status(413).json({ error: 'Audio too large' });
  }
  // Strict base64: Buffer.from is lenient (mid-string '=' padding or
  // stray whitespace would silently decode to garbage sent upstream).
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(audioBase64)) {
    return res.status(400).json({ error: 'Invalid audio encoding' });
  }
  const audio = Buffer.from(audioBase64, 'base64');
  if (audio.length < 1000) {
    return res.status(400).json({ error: 'Audio too short' });
  }
  if (audio.length > 1_200_000) {
    return res.status(413).json({ error: 'Audio too large' });
  }
  const apiKey = String(process.env.GROQ_API_KEY || '').trim();
  if (!apiKey) {
    return res.status(503).json({ error: 'groq-not-configured' });
  }
  const uidRate = checkSlidingWindowLimit(
    boodyGroqRateLimitBuckets,
    `boody-transcribe:${verification.payload.sub}`,
    20
  );
  if (!uidRate.allowed) {
    res.setHeader('Retry-After', String(uidRate.retryAfterSeconds || 60));
    return res.status(429).json({ error: 'Too many Boody voice requests. Please wait a minute.' });
  }
  const ipRate = checkSlidingWindowLimit(
    boodyGroqRateLimitBuckets,
    `boody-transcribe-ip:${getHomeworkClientIp(req)}`,
    30
  );
  if (!ipRate.allowed) {
    res.setHeader('Retry-After', String(ipRate.retryAfterSeconds || 60));
    return res.status(429).json({ error: 'Too many Boody voice requests. Please wait a minute.' });
  }
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 45_000);
  try {
    const form = new FormData();
    form.append('file', new Blob([audio], { type: mimeType }), `boody-voice.${ext}`);
    form.append('model', BOODY_WHISPER_MODEL);
    form.append('language', 'ar');
    form.append('temperature', '0');
    form.append('response_format', 'json');
    form.append(
      'prompt',
      'محادثة بالعربي المصري مع مساعد مدرس لغة ألمانية. كلام عن طلاب ومجموعات وحصص ومواعيد وفلوس وواجبات.'
    );
    const upstream = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
      signal: controller.signal,
      redirect: 'error', // Team20: a redirect must never carry the key/audio onward
    });
    if (!upstream.ok) {
      // Sanitized: status only, never the upstream body or the key.
      try { await upstream.body?.cancel(); } catch {}
      return res.status(upstream.status === 429 ? 429 : 502).json({
        error: upstream.status === 429 ? 'groq-quota' : 'groq-upstream-failed',
      });
    }
    const data: any = await readBoundedUpstreamJson(upstream);
    const text = String(data?.text || '').trim();
    if (!text) {
      return res.status(502).json({ error: 'transcribe-empty' });
    }
    return res.status(200).json({ text, via: 'groq-whisper', model: BOODY_WHISPER_MODEL });
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      return res.status(504).json({ error: 'groq-upstream-timeout' });
    }
    console.error('Boody transcribe proxy error:', err?.message || err);
    return res.status(502).json({ error: 'groq-upstream-failed' });
  } finally {
    clearTimeout(timeoutId);
  }
});

// Round27: variant audience spellings downgraded group homework to
// open (roster stripped, anyone submits) / upgraded open to group.
const normAudienceTok27 = (v: unknown): string => typeof v === 'string' ? v.trim().toLowerCase() : '';
function resolveServerAudienceMode(hw: any): 'open' | 'group' {
  if (!hw) return 'open';
  if (normAudienceTok27(hw.audienceMode) === 'open') return 'open';
  if (normAudienceTok27(hw.audienceMode) === 'group') return 'group';
  const gid = String(hw.groupId || '').trim();
  if (gid && normAudienceTok27(gid) !== 'all') return 'group';
  return 'open';
}

function normalizeServerAssignment(hw: any): any {
  if (!hw || typeof hw !== 'object') return hw;
  const mode = resolveServerAudienceMode(hw);
  if (mode === 'open') {
    const copy = { ...hw, audienceMode: 'open' };
    delete copy.groupId;
    delete copy.groupName;
    delete copy.assignedStudents;
    // Legacy field removed in the single-push cleanup: never expose it in the DTO.
    delete copy.hideTeacherBranding;
    return copy;
  }
  const targetGroupId = String(hw.groupId || '').trim();
  const byId = new Map<string, any>();
  if (Array.isArray(hw.assignedStudents)) {
    for (const raw of hw.assignedStudents) {
      if (!raw) continue;
      const cleanId = String(raw.id || '').trim();
      const cleanName = String(raw.name || '').trim();
      if (!cleanId || !cleanName) continue;
      if (raw.groupId && targetGroupId && String(raw.groupId).trim() !== targetGroupId) continue;
      if (!byId.has(cleanId)) {
        byId.set(cleanId, {
          id: cleanId,
          name: cleanName,
          ...(raw.code ? { code: raw.code } : {}),
          ...(raw.groupId || targetGroupId ? { groupId: String(raw.groupId || targetGroupId).trim() } : {})
        });
      }
    }
  }
  const grouped = {
    ...hw,
    audienceMode: 'group',
    groupId: targetGroupId && normAudienceTok27(targetGroupId) !== 'all' ? targetGroupId : undefined,
    groupName: hw.groupName ? String(hw.groupName).trim() : undefined,
    assignedStudents: Array.from(byId.values())
  };
  // Legacy field removed in the single-push cleanup: never expose it in the DTO.
  delete grouped.hideTeacherBranding;
  return grouped;
}

// Round26: synced/imported status spellings (' Cancelled ', ' Archived ')
// classify like the canonical token, as lessons-domain normToken does.
// Round30: separator spellings ('needs-update', 'in progress') and US
// 'canceled' canonicalize like backupEngine does for imported rows.
const normStatusTok = (v: unknown): string => {
  // R38: fullwidth/ZW spellings ('Ｃｌｏｓｅｄ') slipped the raw fold.
  const t = typeof v === 'string'
    ? v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '')
        .trim().toLowerCase().replace(/[\s-]+/g, '_').replace(/^_+|_+$/g, '')
    : '';
  return t === 'canceled' ? 'cancelled' : t;
};

// Round33: variant flags (deleted:'true', revoked:'yes',
// isActive:'false') kept deleted/revoked homework open to parents.
// R38: Arabic-digit/Arabic/fullwidth spellings parity with
// firebaseAdmin srvFlag (R37) — deleted:'١'/'أيوه' stayed open here.
const boolishServerFlag = (v: unknown): boolean =>
  v === true || v === 1 ||
  ['true', 'yes', 'on', 'y', '1', '١', 'نعم', 'أيوه', 'ايوه'].includes(normStatusTok(v));
const isFalseServerFlag = (v: unknown): boolean =>
  v === false || v === 0 ||
  ['false', 'no', 'off', 'n', '0', '٠', 'لا'].includes(normStatusTok(v));

function isServerAssignmentOpen(hw: any): boolean {
  if (!hw || !hw.id) return false;
  if (boolishServerFlag(hw.deleted) || boolishServerFlag(hw.isDeleted) || boolishServerFlag(hw.revoked)
    || boolishServerFlag(hw.archived) || boolishServerFlag(hw.isArchived)) return false;
  if (isFalseServerFlag(hw.isActive)) return false;
  if (['closed', 'is_closed', 'deleted', 'is_deleted', 'revoked', 'archived', 'is_archived',
    'مغلق', 'محذوف', 'مؤرشف', 'geschlossen', 'gelöscht', 'archiviert'].includes(normStatusTok(hw.status))) return false;
  // S7-34: shared rule — deadline is a hard close at Africa/Cairo
  // end-of-day; dueDate keeps its 14-day grace. Client uses the same helper.
  if (isHomeworkClosedByDate(hw)) return false;
  return true;
}

/**
 * Review17 #9: link-capability authorization for public homework
 * routes. Knowing the assignmentId alone is NOT a credential when the
 * assignment carries a link credential: a matching current shortId
 * authorizes; otherwise a configured shareToken must match; and when
 * there is no shareToken but a shortId exists (legacy assignments),
 * the current shortId is required — the old code checked nothing in
 * that case, so rotating/revoking the short link could not cut off
 * anyone who had learned the assignmentId. Only an assignment with
 * neither credential stays open by id (nothing to revoke).
 */
/**
 * Review23 (MCP/security/server): link credentials (shortId/shareToken)
 * were compared with ===, leaking prefix length through response
 * timing to anyone probing the public homework routes. Hash both
 * sides and compare in constant time, same shape as the MCP token
 * compare. Exported for the regression test.
 */
export function credentialEquals(presented: string, expected: string): boolean {
  if (!presented || !expected) return false;
  const a = crypto.createHash('sha256').update(presented, 'utf8').digest();
  const b = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(a, b);
}

export function isHomeworkLinkAuthorized(
  hw: any,
  providedShortId: string,
  providedToken: string
): boolean {
  const configuredShareToken =
    hw?.shareToken !== undefined && hw?.shareToken !== null ? String(hw.shareToken).trim() : '';
  const configuredShortId =
    hw?.shortId !== undefined && hw?.shortId !== null ? String(hw.shortId).trim() : '';
  if (configuredShortId && providedShortId && credentialEquals(providedShortId, configuredShortId)) return true;
  if (configuredShareToken) return Boolean(providedToken) && credentialEquals(providedToken, configuredShareToken);
  if (configuredShortId) return false;
  return true;
}

/** Test hook: direct access to the assignment-open rule (G3 deadline fix). */
export function __isServerAssignmentOpenForTesting(hw: any): boolean {
  return isServerAssignmentOpen(hw);
}

/**
 * Dedicated public set-snapshot sanitizer.
 * Strictly allowlists student-facing study fields and vocabulary cards.
 * Strips all answer keys (customExercises.correctAnswer, answer-revealing explanation),
 * teacher metadata (ownerUid, ownerEmail, assignedGroupId, isArchived), internal IDs, and PII.
 * Never mutates the original snapshot or stored assignment.
 */
const ANSWER_KEY_FIELDS = new Set([
  'correctAnswer', 'acceptedAnswers', 'answerKey', 'teacherNotes'
]);

/** Recursively drop answer-key fields (bounded depth, no mutation). */
function stripAnswerKeysDeep(value: any, depth = 0): any {
  if (!value || typeof value !== 'object' || depth > 8) return value;
  if (Array.isArray(value)) return value.map((v) => stripAnswerKeysDeep(v, depth + 1));
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(value)) {
    if (ANSWER_KEY_FIELDS.has(k)) continue;
    out[k] = stripAnswerKeysDeep(v, depth + 1);
  }
  return out;
}

export function sanitizePublicSetSnapshot(rawSnapshot: any): any {
  if (!rawSnapshot || typeof rawSnapshot !== 'object') return null;

  // 1. Sanitize items array (allow only vocabulary study fields)
  const rawItems = Array.isArray(rawSnapshot.items) ? rawSnapshot.items : [];
  const sanitizedItems = rawItems.map((item: any) => {
    if (!item || typeof item !== 'object') return {};
    const cleanItem: any = {
      id: String(item.id || ''),
      german: String(item.german || ''),
      arabic: String(item.arabic || '')
    };
    if (item.article) cleanItem.article = item.article;
    if (item.english) cleanItem.english = String(item.english);
    if (item.plural) cleanItem.plural = String(item.plural);
    if (item.exampleSentenceGerman) cleanItem.exampleSentenceGerman = String(item.exampleSentenceGerman);
    if (item.exampleSentenceArabic) cleanItem.exampleSentenceArabic = String(item.exampleSentenceArabic);
    if (isSafePublicImageUrl(item.imageUrl)) cleanItem.imageUrl = String(item.imageUrl).trim(); // #38 external hosts learn student IPs
    if (item.emoji) cleanItem.emoji = String(item.emoji);
    if (item.missingLetterWord) cleanItem.missingLetterWord = String(item.missingLetterWord);
    if (Array.isArray(item.sentence4Elements)) {
      cleanItem.sentence4Elements = item.sentence4Elements.slice(0, 4).map(String);
    }
    if (item.wordType) cleanItem.wordType = item.wordType;
    if (item.conjugation && typeof item.conjugation === 'object') {
      cleanItem.conjugation = item.conjugation;
    }
    if (item.category) cleanItem.category = String(item.category);
    if (item.verbId) cleanItem.verbId = String(item.verbId);
    if (Array.isArray(item.classifications)) {
      cleanItem.classifications = item.classifications.map(String);
    }
    if (item.separablePrefix) cleanItem.separablePrefix = String(item.separablePrefix);
    if (item.preposition) cleanItem.preposition = String(item.preposition);
    if (item.prepositionCase) cleanItem.prepositionCase = String(item.prepositionCase);
    if (Array.isArray(item.syllables)) {
      cleanItem.syllables = item.syllables.map(String);
    }
    return cleanItem;
  });

  // 2. Sanitize customExercises array (NEVER expose correctAnswer or answer-revealing explanation!)
  const sanitizePublicExercise = (ex: any, idx: number, includeItemRef = false) => {
    if (!ex || typeof ex !== 'object') return {};
    const type = String(ex.type || 'multiple_choice').trim();
    const cleanEx: any = {
      id: String(ex.id || ''),
      type,
      question: String(ex.question || ex.sentenceWithBlank || ex.faultySentence || ex.prompt || '')
    };
    if (ex.prompt) cleanEx.prompt = String(ex.prompt);
    if (ex.sentenceWithBlank) cleanEx.sentenceWithBlank = String(ex.sentenceWithBlank);
    if (ex.faultySentence) cleanEx.faultySentence = String(ex.faultySentence);
    if (type === 'sentence_ordering') {
      const expectedOrder = String(ex.correctAnswer || '').trim().split(/\s+/).filter(Boolean);
      const rawTokens =
        Array.isArray(ex.tokens) && ex.tokens.length >= 2
          ? ex.tokens.map((t: any) => String(t || '').trim()).filter(Boolean)
          : expectedOrder;
      if (rawTokens.length > 0) {
        cleanEx.tokens = scrambleOrderingTokensDeterministic(
          rawTokens,
          String(ex.id || `ex_${idx}`),
          expectedOrder.length >= 2 ? expectedOrder : undefined
        );
      }
    } else if (Array.isArray(ex.tokens)) {
      cleanEx.tokens = ex.tokens.map(String);
    }
    if (Array.isArray(ex.options)) {
      cleanEx.options = ex.options.map(String);
    }
    if (includeItemRef && ex.itemRefId) {
      cleanEx.itemRefId = String(ex.itemRefId);
    }
    if (ex.source) cleanEx.source = String(ex.source);
    if (ex.ruleRef) cleanEx.ruleRef = String(ex.ruleRef);
    if (ex.isUncertain) cleanEx.isUncertain = true;
    if (ex.uncertaintyReason) cleanEx.uncertaintyReason = String(ex.uncertaintyReason);
    // STRICTLY OMIT: correctAnswer, acceptedAnswers, explanation, explanationAr/De/En, teacherNotes, answerKey
    return cleanEx;
  };

  const rawExercises = Array.isArray(rawSnapshot.customExercises) ? rawSnapshot.customExercises : [];
  const sanitizedExercises = rawExercises.map((ex: any, idx: number) => sanitizePublicExercise(ex, idx, true));

  const sanitizedSnapshot: any = {
    id: String(rawSnapshot.id || ''),
    title: String(rawSnapshot.title || ''),
    level: rawSnapshot.level || 'A1',
    topic: String(rawSnapshot.topic || rawSnapshot.category || ''),
    difficulty: rawSnapshot.difficulty || 'medium',
    items: sanitizedItems
  };

  if (rawSnapshot.category) sanitizedSnapshot.category = String(rawSnapshot.category);
  if (rawSnapshot.setKind) sanitizedSnapshot.setKind = String(rawSnapshot.setKind);
  if (rawSnapshot.contentOrigin) sanitizedSnapshot.contentOrigin = String(rawSnapshot.contentOrigin);
  if (Array.isArray(rawSnapshot.verbIds)) {
    sanitizedSnapshot.verbIds = rawSnapshot.verbIds.map(String);
  }
  if (rawSnapshot.hasArticles !== undefined) sanitizedSnapshot.hasArticles = Boolean(rawSnapshot.hasArticles);
  if (rawSnapshot.sentenceBuilderSupported !== undefined) {
    sanitizedSnapshot.sentenceBuilderSupported = Boolean(rawSnapshot.sentenceBuilderSupported);
  }
  if (sanitizedExercises.length > 0) {
    sanitizedSnapshot.customExercises = sanitizedExercises;
  }

  // 3. Sanitize grammarContent (allow study rules/examples + student prompts; NEVER leak correctAnswer/acceptedAnswers/explanations)
  if (rawSnapshot.grammarContent && typeof rawSnapshot.grammarContent === 'object') {
    const gc = rawSnapshot.grammarContent;
    const cleanGrammarExercises = Array.isArray(gc.exercises)
      ? gc.exercises.map((ex: any, idx: number) => sanitizePublicExercise(ex, idx, false))
      : [];

    sanitizedSnapshot.grammarContent = {
      lessonTitle: String(gc.lessonTitle || rawSnapshot.title || ''),
      ...(gc.lessonTitleAr ? { lessonTitleAr: String(gc.lessonTitleAr) } : {}),
      ...(gc.lessonTitleDe ? { lessonTitleDe: String(gc.lessonTitleDe) } : {}),
      ...(gc.lessonTitleEn ? { lessonTitleEn: String(gc.lessonTitleEn) } : {}),
      grammarTopic: String(gc.grammarTopic || rawSnapshot.topic || ''),
      ...(gc.grammarTopicAr ? { grammarTopicAr: String(gc.grammarTopicAr) } : {}),
      ...(gc.grammarTopicDe ? { grammarTopicDe: String(gc.grammarTopicDe) } : {}),
      ...(gc.grammarTopicEn ? { grammarTopicEn: String(gc.grammarTopicEn) } : {}),
      explanationAr: String(gc.explanationAr || ''),
      ...(gc.explanationDe ? { explanationDe: String(gc.explanationDe) } : {}),
      ...(gc.explanationEn ? { explanationEn: String(gc.explanationEn) } : {}),
      // Review15 #5: rules/examples are study content, but strip any
      // answer-key fields a set embedded in them before serving.
      rules: Array.isArray(gc.rules) ? gc.rules.map((r: any) => stripAnswerKeysDeep(r)) : [],
      examples: Array.isArray(gc.examples) ? gc.examples.map((e: any) => stripAnswerKeysDeep(e)) : [],
      exercises: cleanGrammarExercises,
      origin: gc.origin === 'builtin' ? 'builtin' : 'teacher_created',
      ...(Array.isArray(gc.pageImageRefs)
        ? {
            pageImageRefs: gc.pageImageRefs.map((ref: any) => {
              const cleanRef: any = {};
              for (const k of ['id','fileName','mimeType','sizeBytes','width','height','pageOrder','localStorageKey','checksum']) {
                if (ref && ref[k] !== undefined) cleanRef[k] = ref[k];
              }
              return cleanRef;
            })
          }
        : {}),
      ...(gc.sourceBookInfo ? { sourceBookInfo: String(gc.sourceBookInfo) } : {})
    };
  }

  // STRICTLY EXCLUDED: ownerUid, ownerEmail, assignedGroupId, isArchived, createdAt, updatedAt, credentials, PII
  return sanitizedSnapshot;
}

export function toPublicAssignmentDto(hw: any): any {
  if (!hw || typeof hw !== 'object') return hw;
  const normalized = normalizeServerAssignment(hw);
  const mode = resolveServerAudienceMode(normalized);

  const publicDto: any = {
    id: String(normalized.id || ''),
    ...(normalized.shortId ? { shortId: String(normalized.shortId).trim() } : {}),
    title: String(normalized.title || ''),
    createdAt: String(normalized.createdAt || ''),
    isActive: Boolean(normalized.isActive),
    audienceMode: mode,
    allowedGameModes: Array.isArray(normalized.allowedGameModes) ? normalized.allowedGameModes : ['classic_quiz'],
    questionCount: typeof normalized.questionCount === 'number' ? normalized.questionCount : undefined,
    ...(typeof normalized.targetQuestionCount === 'number'
      ? { targetQuestionCount: normalized.targetQuestionCount }
      : {}),
    ...(Array.isArray(normalized.questionTypes) ? { questionTypes: normalized.questionTypes } : {}),
    ...(normalized.questionTypeCounts && typeof normalized.questionTypeCounts === 'object'
      ? { questionTypeCounts: normalized.questionTypeCounts }
      : {}),
    ...(Array.isArray(normalized.selectedItemIds) ? { selectedItemIds: normalized.selectedItemIds } : {}),
    ...(normalized.contentSource ? { contentSource: String(normalized.contentSource) } : {}),
    ...(Array.isArray(normalized.selectedVerbGroupIds)
      ? { selectedVerbGroupIds: normalized.selectedVerbGroupIds }
      : {}),
    ...(Array.isArray(normalized.selectedVerbIds)
      ? { selectedVerbIds: normalized.selectedVerbIds }
      : {}),
    ...(Array.isArray(normalized.verbSnapshot)
      ? { verbSnapshot: JSON.parse(JSON.stringify(normalized.verbSnapshot)) }
      : {}),
    ...(normalized.verbSubjectPoolMode
      ? { verbSubjectPoolMode: String(normalized.verbSubjectPoolMode) }
      : {}),
    ...(normalized.flowMode ? { flowMode: String(normalized.flowMode) } : {}),
    ...(normalized.blooketMode ? { blooketMode: String(normalized.blooketMode) } : {}),
    maxAttempts: typeof normalized.maxAttempts === 'number' ? normalized.maxAttempts : undefined,
    // R38: epoch/{seconds} deadline shapes were dropped from the DTO
    // (player saw no close while the server closed it). Strings pass
    // through; other shapes canonicalize to the same instant as ISO.
    ...(typeof normalized.deadline === 'string' && normalized.deadline.trim()
      ? { deadline: normalized.deadline.trim() }
      : Number.isFinite(parseHomeworkDateMs(normalized.deadline))
        ? { deadline: new Date(parseHomeworkDateMs(normalized.deadline)).toISOString() }
        : {}),
    // Review19 #13: the student player applies the SAME
    // isHomeworkClosedByDate rule to this DTO. Carrying `deadline`
    // without `dueDate`/`manualReopenedAt` made a manually reopened
    // assignment read as closed on the device (server served it
    // open), and the player marked the link revoked locally.
    ...(typeof normalized.dueDate === 'string' && normalized.dueDate.trim()
      ? { dueDate: normalized.dueDate.trim() }
      : Number.isFinite(parseHomeworkDateMs(normalized.dueDate))
        ? { dueDate: new Date(parseHomeworkDateMs(normalized.dueDate)).toISOString() }
        : {}),
    // R38: string/{seconds}/seconds-epoch reopen stamps canonicalize
    // to epoch ms; junk drops instead of riding raw.
    ...(Number.isFinite(parseHomeworkDateMs(normalized.manualReopenedAt)) &&
    parseHomeworkDateMs(normalized.manualReopenedAt) > 0
      ? { manualReopenedAt: parseHomeworkDateMs(normalized.manualReopenedAt) }
      : {}),
    ...(typeof normalized.timeLimitMinutes === 'number' &&
    Number.isFinite(normalized.timeLimitMinutes) &&
    normalized.timeLimitMinutes > 0
      ? { timeLimitMinutes: normalized.timeLimitMinutes }
      : {}),
    // R38: allowReplay:'false'/'لا'/0 served true — replay reopened
    // after the teacher turned it off. Variant-aware, default on.
    allowReplay: boolishServerFlag(normalized.allowReplay)
      ? true
      : isFalseServerFlag(normalized.allowReplay) ? false : true,
    setSnapshot: sanitizePublicSetSnapshot(normalized.setSnapshot),
    ...(normalized.status ? { status: String(normalized.status) } : {})
  };

  if (mode === 'group') {
    publicDto.groupId = String(normalized.groupId || '');
    publicDto.groupName = String(normalized.groupName || '');
    // Explicitly sanitize assignedStudents: expose only student name and public group affiliation; never expose access codes, passwords, credentials, or PII.
    if (Array.isArray(normalized.assignedStudents)) {
      publicDto.assignedStudents = normalized.assignedStudents.map((st: any) => ({
        id: String(st.id || ''),
        name: String(st.name || ''),
        groupId: String(st.groupId || normalized.groupId || '')
      }));
    } else {
      publicDto.assignedStudents = [];
    }
  }

  return publicDto;
}

function sanitizePublicAssignmentInfo(hw: any): any {
  return toPublicAssignmentDto(hw);
}

function validateServerSubmission(hw: any, body: any): {
  valid: boolean;
  status?: number;
  error?: string;
  audienceMode: 'open' | 'group';
  normalizedStudentId?: string;
  normalizedParticipantId?: string;
  normalizedStudentName?: string;
  normalizedGroupId?: string;
} {
  const cleanSubmittedName = String(body?.studentName || '').trim();
  // Review15 #27: open-homework identity fields were stored unbounded
  // (name / participantId / attempt secret at hundreds of KB, riding
  // every submission list and export). Reject overlong values outright
  // — silently truncating an identity or secret would break matching
  // and attempt ownership. Caps match firestore.rules and the stored
  // denormalized fields; real names/ids/secrets are far below them.
  if (
    cleanSubmittedName.length > 150 ||
    String(body?.participantId || '').trim().length > 128 ||
    String(body?.studentId || '').trim().length > 128 ||
    String(body?.attemptSecret || '').trim().length > 120
  ) {
    return {
      valid: false,
      status: 400,
      error: 'Submission identity fields exceed the maximum allowed length',
      audienceMode: resolveServerAudienceMode(hw)
    };
  }
  if (!hw || !hw.id) {
    return {
      valid: false,
      status: 404,
      error: 'Assignment not found',
      audienceMode: 'open'
    };
  }
  if (!isServerAssignmentOpen(hw)) {
    return {
      valid: false,
      status: 403,
      error: 'Assignment is closed or inactive and no longer accepts submissions',
      audienceMode: resolveServerAudienceMode(hw)
    };
  }

  const normalizedHw = normalizeServerAssignment(hw);
  const mode = resolveServerAudienceMode(normalizedHw);

  if (mode === 'group') {
    const targetGroupId = String(normalizedHw.groupId || '').trim();
    if (!targetGroupId || normAudienceTok27(targetGroupId) === 'all') {
      return {
        valid: false,
        status: 403,
        error: 'Group assignment is missing a valid groupId',
        audienceMode: 'group'
      };
    }
    const roster: any[] = Array.isArray(normalizedHw.assignedStudents) ? normalizedHw.assignedStudents : [];
    if (roster.length === 0) {
      return {
        valid: false,
        status: 403,
        error: 'Group student roster is unavailable for this assignment',
        audienceMode: 'group'
      };
    }
    const submittedStudentId = String(body?.studentId || '').trim();
    if (!submittedStudentId) {
      return {
        valid: false,
        status: 403,
        error: 'studentId is required for a group-restricted homework assignment',
        audienceMode: 'group'
      };
    }
    if (body?.groupId && String(body.groupId).trim() !== targetGroupId) {
      return {
        valid: false,
        status: 403,
        error: 'Submitted groupId does not match assignment groupId',
        audienceMode: 'group'
      };
    }
    const matchedStudent = roster.find((s) => s.id === submittedStudentId);
    if (!matchedStudent) {
      return {
        valid: false,
        status: 403,
        error: 'Student does not belong to the assigned group',
        audienceMode: 'group'
      };
    }
    if (!cleanSubmittedName || cleanSubmittedName.toLowerCase() !== String(matchedStudent.name).trim().toLowerCase()) {
      return {
        valid: false,
        status: 403,
        error: 'Submitted studentName does not match registered student record',
        audienceMode: 'group'
      };
    }
    return {
      valid: true,
      audienceMode: 'group',
      normalizedStudentId: matchedStudent.id,
      normalizedParticipantId: undefined,
      normalizedStudentName: String(matchedStudent.name).trim(),
      normalizedGroupId: targetGroupId
    };
  }

  // Open mode ('open')
  if (!cleanSubmittedName) {
    return {
      valid: false,
      status: 400,
      error: 'Participant name is required for open homework',
      audienceMode: 'open'
    };
  }
  const pid =
    String(body?.participantId || '').trim() ||
    `pid_${String(body?.id || `${body?.assignmentId || 'hw'}_${cleanSubmittedName}`).trim().slice(0, 48)}`;
  return {
    valid: true,
    audienceMode: 'open',
    normalizedStudentId: undefined,
    normalizedParticipantId: pid,
    normalizedStudentName: cleanSubmittedName,
    normalizedGroupId: undefined
  };
}

/**
 * Review15 #5: a published set's raw payload contains the answer key
 * (customExercises/grammarContent correctAnswer). Any self-registered
 * account could read it here (and directly in Firestore — rules now
 * pin raw reads to owner/teacher too) and learn the answers to
 * homework built on the set. Raw sets go only to their owner and the
 * teacher account; everyone else gets the same allowlisted snapshot
 * students receive in the homework DTO (study items + prompts, no
 * correctAnswer), so set-based homework/study keeps working.
 * isTeacherPublishAllowed carries the same enforcement gating as
 * publishing (env/production/Vercel/bundled; bare local dev open).
 */
export function sanitizeSetForRequester(set: any, requesterUid: string): any {
  if (!set || typeof set !== 'object') return set;
  const ownerUid = String(set.createdByUid || '').trim();
  if ((ownerUid && ownerUid === requesterUid) || isTeacherPublishAllowed(requesterUid)) {
    return set;
  }
  const clean = sanitizePublicSetSnapshot(set) || { id: String(set.id || ''), title: String(set.title || ''), items: [] };
  return {
    ...clean,
    published: set.published !== false,
    ...(set.updatedAtIso ? { updatedAtIso: String(set.updatedAtIso) } : {})
  };
}

// Shared Published Custom Learning Sets (Synced once from Android; raw
// reads owner/teacher-only, other accounts get the sanitized snapshot)
app.all('/api/homework/sets', async (req, res) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  const authHeader = String(req.headers.authorization || '');
  const bearerToken = extractBearerToken(authHeader);

  if (!bearerToken) {
    return res.status(401).json({
      error: 'Unauthorized: Firebase Bearer token is required to access shared learning sets',
      sets: []
    });
  }

  const verification = await verifyFirebaseIdToken(bearerToken);
  if (!verification.isValid || !verification.payload) {
    return res.status(401).json({
      error: 'Unauthorized: Invalid Firebase ID token',
      sets: []
    });
  }
  const verifiedUid = verification.payload.sub;

  if (req.method === 'GET') {
    const querySetId = req.query.setId ? String(req.query.setId).trim() : '';
    if (querySetId) {
      try {
        const foundSet = await getAuthoritativePublishedSet(querySetId, { includeUnpublished: true });
        if (!foundSet) {
          return res.status(404).json({ error: 'Published learning set not found' });
        }
        if (foundSet.published === false && String(foundSet.createdByUid || '').trim() !== verifiedUid) {
          return res.status(403).json({ error: 'Forbidden: Learning set is private/unpublished' });
        }
        return res.json({ set: sanitizeSetForRequester(foundSet, verifiedUid) });
      } catch (err: any) {
        return res.status(err?.status || 500).json({ error: clientErrorMessage(err, 'Failed to fetch learning set') });
      }
    }
    const limit = req.query.limit ? Number(req.query.limit) : undefined;
    const cursor = req.query.cursor ? String(req.query.cursor).trim() : undefined;
    try {
      const page = await listAuthoritativePublishedSets({
        limit,
        cursor,
        requesterUid: verifiedUid
      });
      return res.json({
        ...page,
        sets: page.sets.map((set: any) => sanitizeSetForRequester(set, verifiedUid))
      });
    } catch (err: any) {
      return res.status(err?.status || 500).json({
        error: clientErrorMessage(err, 'Failed to list published learning sets'),
        sets: []
      });
    }
  }

  if (req.method === 'POST') {
    const body = req.body || {};
    const setPayload = body.set && typeof body.set === 'object' ? body.set : body;
    if (!setPayload || !setPayload.id) {
      return res.status(400).json({
        success: false,
        error: 'Set payload with a valid id is required'
      });
    }
    if (isBuiltinCurriculumSetId(String(setPayload.id))) {
      return res.status(400).json({
        success: false,
        error: 'Built-in curriculum sets are bundled locally and do not need cloud publishing'
      });
    }
    // The set owner is always the verified Bearer token — a client-supplied
    // createdByUid is never trusted (an attacker would simply omit it or send
    // their own uid). saveAuthoritativePublishedSet also rejects overwriting a
    // set owned by a different teacher, published or not.
    // Review14 #7: publishing a set is teacher-only.
    // CROSS165-X10: unpublished drafts are teacher-only too — FIX165-J
    // pinned draft create/update to the teacher in firestore.rules
    // (unbounded 500k-char drafts burn the shared quota), but this
    // route writes via the Admin SDK, which bypasses rules, so any
    // self-registered account could still fill lernstudio_sets with
    // drafts here. Single-teacher app: no other account saves sets.
    if (!isTeacherPublishAllowed(verifiedUid)) {
      return res.status(403).json({
        success: false,
        error: 'Forbidden: only the teacher account can save learning sets'
      });
    }
    setPayload.createdByUid = verifiedUid;
    try {
      const result = await saveAuthoritativePublishedSet(setPayload, verifiedUid);
      return res.json({ success: true, ...result });
    } catch (err: any) {
      return res.status(err?.status || 500).json({
        success: false,
        error: clientErrorMessage(err, 'Failed to publish custom learning set')
      });
    }
  }

  return res.status(405).json({ error: 'Method not allowed' });
});

app.get('/api/homework/sets/:setId', async (req, res) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  const authHeader = String(req.headers.authorization || '');
  const bearerToken = extractBearerToken(authHeader);

  if (!bearerToken) {
    return res.status(401).json({
      error: 'Unauthorized: Firebase Bearer token is required to read learning sets'
    });
  }

  const verification = await verifyFirebaseIdToken(bearerToken);
  if (!verification.isValid || !verification.payload) {
    return res.status(401).json({
      error: 'Unauthorized: Invalid Firebase ID token'
    });
  }
  const verifiedUid = verification.payload.sub;

  const setId = String(req.params.setId || '').trim();
  if (!setId) {
    return res.status(400).json({ error: 'Set id is required' });
  }

  try {
    const foundSet = await getAuthoritativePublishedSet(setId, { includeUnpublished: true });
    if (!foundSet) {
      return res.status(404).json({ error: 'Published learning set not found or unpublished' });
    }
    if (foundSet.published === false && String(foundSet.createdByUid || '').trim() !== verifiedUid) {
      return res.status(403).json({ error: 'Forbidden: Learning set is private/unpublished' });
    }
    return res.json({ set: sanitizeSetForRequester(foundSet, verifiedUid) });
  } catch (err: any) {
    return res.status(err?.status || 500).json({ error: clientErrorMessage(err, 'Failed to fetch learning set') });
  }
});

app.all('/api/teacher/assignments', async (req, res) => {
  const authHeader = String(req.headers.authorization || '');
  const bearerToken = extractBearerToken(authHeader);

  if (!bearerToken) {
    return res.status(401).json({
      error: 'Unauthorized: Firebase Bearer token is required to access teacher assignments',
      assignments: []
    });
  }

  const verification = await verifyFirebaseIdToken(bearerToken);
  if (!verification.isValid || !verification.payload) {
    return res.status(401).json({
      error: 'Unauthorized: Invalid Firebase ID token',
      assignments: []
    });
  }
  const verifiedUid = verification.payload.sub;

  if (req.method === 'GET') {
    const requestedOwnerUid = String(req.query.ownerUid || req.headers['x-owner-uid'] || '').trim();
    if (requestedOwnerUid && requestedOwnerUid !== verifiedUid) {
      return res.status(403).json({
        error: 'Forbidden: ownerUid does not match authenticated Firebase token',
        assignments: []
      });
    }
    const ownerUid = verifiedUid;
    const hasPagination = req.query.limit !== undefined || req.query.cursor !== undefined;
    try {
      if (hasPagination) {
        const limit = req.query.limit ? Number(req.query.limit) : 50;
        const cursor = req.query.cursor ? String(req.query.cursor).trim() : undefined;
        const page = await listAuthoritativeAssignmentsPage(ownerUid, { limit, cursor });
        return res.json({
          assignments: page.assignments.map(normalizeServerAssignment),
          nextCursor: page.nextCursor,
          hasMore: page.hasMore
        });
      }
      // Review18 #27: never present the capped newest-500 as the
      // whole list — truncated/hasMore/nextCursor say there is more
      // and where the paginated form continues.
      const detailed = await listServerAssignments(ownerUid);
      return res.json({
        assignments: detailed.assignments.map(normalizeServerAssignment),
        truncated: detailed.truncated,
        hasMore: detailed.truncated,
        nextCursor: detailed.nextCursor
      });
    } catch (err: any) {
      return res.status(err?.status || 500).json({
        error: clientErrorMessage(err, 'Failed to list teacher assignments'),
        assignments: []
      });
    }
  }

  if (req.method === 'DELETE') {
    const id = String(req.query.id || req.body?.id || '').trim();
    if (!id) return res.status(400).json({ success: false, error: 'Homework id is required' });
    try {
      const deleted = await softDeleteAuthoritativeAssignment(id, verifiedUid);
      return res.json({
        success: true,
        deleted: true,
        assignmentId: deleted.id,
        revokedShortIds: deleted.revokedShortIds || [],
        submissionsPreserved: true
      });
    } catch (err: any) {
      return res.status(err?.status || 500).json({ success: false, error: clientErrorMessage(err, 'Failed to delete homework') });
    }
  }
  if (req.method === 'POST') {
    // Review14 #7: creating/updating homework + its short link is
    // teacher-only (see isTeacherPublishAllowed).
    if (!isTeacherPublishAllowed(verifiedUid)) {
      return res.status(403).json({
        success: false,
        error: 'Forbidden: only the teacher account can publish homework'
      });
    }
    const body = req.body || {};
    const bodyOwnerUid = String(body.ownerUid || req.headers['x-owner-uid'] || '').trim();
    if (bodyOwnerUid && bodyOwnerUid !== verifiedUid) {
      return res.status(403).json({
        success: false,
        error: 'Forbidden: Assignment ownerUid does not match authenticated Firebase token'
      });
    }
    const effectiveOwnerUid = verifiedUid;
    const requestedAction = typeof body.action === 'string' ? body.action.trim() : '';

    if (requestedAction === 'restore_link') {
      const targetId = String(body.id || body.assignmentId || '').trim();
      if (!targetId) {
        return res.status(400).json({ success: false, error: 'Assignment id is required' });
      }
      try {
        const result = await restoreAuthoritativeHomeworkShortLink(
          targetId,
          effectiveOwnerUid,
          body.originalShortId ? String(body.originalShortId).trim() : undefined
        );
        return res.json({
          success: true,
          action: 'restore_link',
          assignment: normalizeServerAssignment(result.assignment),
          shortId: result.restoredShortId,
          previousShortId: result.previousShortId
        });
      } catch (err: any) {
        return res.status(err?.status || 500).json({
          success: false,
          code: err?.code,
          error: clientErrorMessage(err, 'Failed to restore original short link')
        });
      }
    }

    if (requestedAction === 'regenerate_link') {
      const targetId = String(body.id || body.assignmentId || '').trim();
      if (!targetId) {
        return res.status(400).json({ success: false, error: 'Assignment id is required' });
      }
      try {
        const result = await regenerateAuthoritativeHomeworkShortLink(
          targetId,
          effectiveOwnerUid,
          body.newShortId ? String(body.newShortId).trim() : undefined
        );
        return res.json({
          success: true,
          action: 'regenerate_link',
          assignment: normalizeServerAssignment(result.assignment),
          shortId: result.newShortId,
          previousShortId: result.previousShortId,
          originalShortId: result.originalShortId
        });
      } catch (err: any) {
        return res.status(err?.status || 500).json({
          success: false,
          code: err?.code,
          error: clientErrorMessage(err, 'Failed to generate new short link')
        });
      }
    }

    if (normAudienceTok27(body.audienceMode) === 'group') {
      const gid = String(body.groupId || '').trim();
      if (!gid || normAudienceTok27(gid) === 'all') {
        return res.status(400).json({
          success: false,
          error: 'يجب تحديد مجموعة صالحة عند اختيار جروب معين.'
        });
      }
    }
    const normalized = normalizeServerAssignment({
      ...body,
      ownerUid: effectiveOwnerUid
    });
    delete normalized.ownerEmail;

    // Resolve published set server-side when setId is supplied without inline items
    const explicitSetId = typeof body.setId === 'string' ? body.setId.trim() : '';
    const requestedSetId = String(explicitSetId || normalized.setSnapshot?.id || '').trim();
    const hasInlineItems = Array.isArray(normalized.setSnapshot?.items) && normalized.setSnapshot.items.length > 0;
    const hasInlineExercises = Array.isArray(normalized.setSnapshot?.customExercises) && normalized.setSnapshot.customExercises.length > 0;
    const hasInlineGrammar = Boolean(
      normalized.setSnapshot?.grammarContent &&
        ((Array.isArray(normalized.setSnapshot.grammarContent.exercises) &&
          normalized.setSnapshot.grammarContent.exercises.length > 0) ||
          (Array.isArray(normalized.setSnapshot.grammarContent.rules) &&
            normalized.setSnapshot.grammarContent.rules.length > 0) ||
          (Array.isArray(normalized.setSnapshot.grammarContent.examples) &&
            normalized.setSnapshot.grammarContent.examples.length > 0))
    );
    const hasCallerSnapshot = Boolean(body.setSnapshot && typeof body.setSnapshot === 'object');
    const isVerbOnlySource = normAudienceTok27(normalized.contentSource) === 'verb' || normAudienceTok27(normalized.contentSource) === 'verbs'; // Round27: homework stores 'verb' (homeworkTypes), 'verbs' is the set token
    const isGrammarSource = normAudienceTok27(normalized.contentSource) === 'grammar';
    if (
      requestedSetId &&
      !hasInlineItems &&
      !hasInlineExercises &&
      !hasInlineGrammar &&
      !isVerbOnlySource &&
      !isGrammarSource
    ) {
      try {
        const resolvedSet = await getAuthoritativePublishedSet(requestedSetId, { includeUnpublished: true });
        if (!resolvedSet) {
          if (explicitSetId || !hasCallerSnapshot) {
            return res.status(404).json({
              success: false,
              error: 'Published learning set not found or unpublished'
            });
          }
        } else {
          if (resolvedSet.published === false && String(resolvedSet.createdByUid || '').trim() !== effectiveOwnerUid) {
            return res.status(403).json({
              success: false,
              error: 'Forbidden: Learning set is unpublished'
            });
          }
          normalized.setSnapshot = resolvedSet;
          if (!normalized.title && resolvedSet.title) {
            normalized.title = resolvedSet.title;
          }
          if (!normalized.questionCount && Array.isArray(resolvedSet.items)) {
            normalized.questionCount = resolvedSet.items.length;
          }
        }
      } catch (err: any) {
        if (explicitSetId || !hasCallerSnapshot) {
          return res.status(err?.status || 500).json({
            success: false,
            error: clientErrorMessage(err, 'Failed to resolve published learning set')
          });
        }
      }
    }

    // S8-117: never report success for an assignment that was not saved.
    if (!normalized.id || !String(normalized.id).trim()) {
      return res.status(400).json({ success: false, error: 'Assignment id is required' });
    }
    try {
      const saved = await saveServerAssignment(normalized, effectiveOwnerUid);
      return res.json({ success: true, assignment: saved });
    } catch (err: any) {
      return res.status(err?.status || 500).json({
        success: false,
        error: clientErrorMessage(err, 'Failed to persist assignment to database')
      });
    }
  }
  return res.status(405).json({ success: false, error: 'Method not allowed' });
});

app.all('/api/homework/submissions', async (req, res) => {
  if (req.method === 'GET') {
    const authHeader = String(req.headers.authorization || '');
    const bearerToken = extractBearerToken(authHeader);

    if (!bearerToken) {
      return res.status(401).json({
        error: 'Unauthorized: Firebase Bearer token is required to list submissions',
        submissions: []
      });
    }

    const verification = await verifyFirebaseIdToken(bearerToken);
    if (!verification.isValid || !verification.payload) {
      return res.status(401).json({
        error: 'Unauthorized: Invalid Firebase ID token',
        submissions: []
      });
    }
    const verifiedUid = verification.payload.sub;

    const assignmentId = req.query.assignmentId ? String(req.query.assignmentId).trim() : null;
    const requestedOwnerUid = String(req.query.ownerUid || req.headers['x-owner-uid'] || '').trim();

    if (requestedOwnerUid && requestedOwnerUid !== verifiedUid) {
      return res.status(403).json({
        error: 'Forbidden: ownerUid does not match authenticated Firebase token',
        submissions: []
      });
    }
    const ownerUid = verifiedUid;

    try {
      if (assignmentId) {
        const targetHw = await getServerAssignment(assignmentId);
        if (targetHw && targetHw.ownerUid && String(targetHw.ownerUid).trim() !== ownerUid) {
          return res.status(403).json({
            error: 'Forbidden: Assignment belongs to another teacher account',
            submissions: []
          });
        }
      }
      const hasPagination = req.query.limit !== undefined || req.query.cursor !== undefined;
      if (hasPagination) {
        const limit = req.query.limit ? Number(req.query.limit) : 100;
        const cursor = req.query.cursor ? String(req.query.cursor).trim() : undefined;
        const page = await listAuthoritativeSubmissionsPage(ownerUid, assignmentId, { limit, cursor });
        return res.json({
          submissions: page.submissions,
          nextCursor: page.nextCursor,
          hasMore: page.hasMore
        });
      }
      // Review18 #27: same honest truncation marker as assignments.
      const detailed = await listServerSubmissions(ownerUid, assignmentId);
      return res.json({
        submissions: detailed.submissions,
        truncated: detailed.truncated,
        hasMore: detailed.truncated,
        nextCursor: detailed.nextCursor
      });
    } catch (err: any) {
      return res.status(err?.status || 500).json({
        error: clientErrorMessage(err, 'Failed to list submissions'),
        submissions: []
      });
    }
  }
  if (req.method === 'POST') {
    const body = req.body || {};
    const providedShortId = String(body.shortId || req.query.shortId || '').trim();
    // V-05: Never trust client-supplied body.assignmentFallback; require a server-known assignment
    let targetHw: any = null;
    try {
      targetHw = await getServerAssignment(body.assignmentId);
    } catch (err: any) {
      return res.status(err?.status || 500).json({
        success: false,
        error: clientErrorMessage(err, 'Failed to load assignment from database')
      });
    }
    if (!targetHw) {
      let wasRevoked = false;
      try {
        if (providedShortId) {
          const shortResolved = await getAuthoritativeShortLink(providedShortId);
          wasRevoked = shortResolved.status === 'revoked';
        }
        if (!wasRevoked && body.assignmentId) {
          wasRevoked = await hasRevokedShortLinkForAssignment(String(body.assignmentId));
        }
      } catch {
        wasRevoked = false;
      }
      return res.status(wasRevoked ? 403 : 404).json({
        success: false,
        error: wasRevoked
          ? 'Assignment has been deleted or its link has been revoked and no longer accepts submissions'
          : 'Assignment not found'
      });
    }
    if (!isServerAssignmentOpen(targetHw)) {
      return res.status(403).json({
        success: false,
        error: 'Assignment is closed or inactive and no longer accepts submissions'
      });
    }

    // Review17 #9: assignmentId alone is not a credential (see
    // isHomeworkLinkAuthorized).
    if (
      !isHomeworkLinkAuthorized(
        targetHw,
        providedShortId,
        String(body.token || body.shareToken || req.query.token || '').trim()
      )
    ) {
      return res.status(403).json({
        success: false,
        error: 'Forbidden: Valid share token is required to submit to this assignment'
      });
    }

    const hwOwnerUid = String(targetHw?.ownerUid || '').trim();
    const bodyOwnerUid = String(body?.ownerUid || '').trim();
    if (hwOwnerUid && bodyOwnerUid && hwOwnerUid !== bodyOwnerUid) {
      return res.status(403).json({
        success: false,
        error: 'Submission ownerUid does not match assignment ownerUid'
      });
    }
    const check = validateServerSubmission(targetHw, body);
    if (!check.valid) {
      return res.status(check.status || 403).json({
        success: false,
        error: check.error || 'Submission validation failed'
      });
    }
    const resolvedOwnerUid = hwOwnerUid || bodyOwnerUid || undefined;
    const rawResponses = Array.isArray(body.responses) ? body.responses : [];
    const graded = await gradeServerHomeworkResponses(targetHw, rawResponses, {
      requireKnownQuestion: true
    });
    if (!graded.valid) {
      return res.status(graded.status || 400).json({
        success: false,
        error: graded.error || 'Invalid question or exercise reference in submission'
      });
    }
    // Score and rewards are computed ONLY from the server-verified responses:
    // the client's score / goldEarned / xpEarned / maxStreak are never trusted.
    const serverRewards = computeServerRewards(graded.verifiedResponses);
    const routeIsInProgress = body.status === 'in_progress' && !body.completedAt;
    const serverTotalQ = resolveHomeworkScoreDenominator(
      targetHw, graded.verifiedResponses.length, body.totalQuestions, routeIsInProgress
    );
    const serverPct =
      serverTotalQ > 0
        ? Math.round((serverRewards.correctCount / serverTotalQ) * 100)
        : 0;
    const cleanSub: any = {
      ...pickClientSubmissionFields(body, routeIsInProgress, targetHw),
      // Review12 #9: always store an explicit status — a completed
      // submission with status omitted (completedAt only) evaded every
      // status=='completed' count, including the per-assignment cap.
      status: routeIsInProgress ? 'in_progress' : 'completed',
      ...(resolvedOwnerUid ? { ownerUid: resolvedOwnerUid } : {}),
      audienceMode: check.audienceMode,
      studentId: check.normalizedStudentId,
      participantId: check.normalizedParticipantId,
      groupId: check.normalizedGroupId,
      studentName: check.normalizedStudentName,
      responses: graded.verifiedResponses,
      totalQuestions: serverTotalQ,
      correctAnswersCount: serverRewards.correctCount,
      scorePercentage: serverPct,
      accuracyPercent: serverPct,
      accuracy: serverPct,
      score: serverRewards.correctCount,
      goldEarned: serverRewards.goldEarned,
      xpEarned: serverRewards.xpEarned,
      maxStreak: serverRewards.maxStreak,
      attemptNumber:
        typeof body.attemptNumber === 'number' && Number.isFinite(body.attemptNumber) && body.attemptNumber >= 1
          ? Math.floor(body.attemptNumber)
          : 1
    };

    // Review16 #39: the alt path trusted the client's assignmentTitle/
    // groupName and raw timeSpentSeconds (the main submit path derives
    // time from the window and never stores a client title). Server
    // values win; time is window-derived exactly like /submit.
    if (targetHw.title) cleanSub.assignmentTitle = String(targetHw.title).slice(0, 300);
    else delete cleanSub.assignmentTitle;
    if (targetHw.groupName) cleanSub.groupName = String(targetHw.groupName).slice(0, 200);
    else delete cleanSub.groupName;
    cleanSub.timeSpentSeconds = computeServerSubmissionTimeSpent({
      isInProgress: routeIsInProgress,
      hasExplicitTimeSpent:
        typeof body.timeSpentSeconds === 'number' && Number.isFinite(body.timeSpentSeconds) && body.timeSpentSeconds > 0,
      clientTimeSpentSeconds: Number(body.timeSpentSeconds) || NaN,
      startMs: Date.parse(cleanSub.startedAt),
      endMs: routeIsInProgress ? Date.now() : Date.parse(cleanSub.completedAt),
      totalQuestions: serverTotalQ
    }).timeSpentSeconds;
    cleanSub.serverReceivedAt = new Date().toISOString();

    // S8-117: never report success for a submission that was not saved.
    if (!cleanSub.id || !String(cleanSub.id).trim()) {
      return res.status(400).json({ success: false, error: 'Submission id is required' });
    }
    try {
      const result = await saveServerSubmission(cleanSub, targetHw);
      return res.json({
        success: true,
        submission: result.submission,
        ...(result.isIdempotentRetry ? { isIdempotentRetry: true } : {})
      });
    } catch (err: any) {
      return res.status(err?.status || 500).json({
        success: false,
        error: clientErrorMessage(err, 'Failed to persist submission to database'),
        // N9-F4: name the submission that already holds this attempt, so
        // the caller (and the teacher, via the conflict record) can tell
        // the child which submission blocks them instead of a bare 409.
        ...(err?.code === 'DUPLICATE_ATTEMPT' && err?.conflictingSubmissionId
          ? { code: 'DUPLICATE_ATTEMPT', conflictingSubmissionId: err.conflictingSubmissionId }
          : {})
      });
    }
  }
  return res.status(405).json({ success: false, error: 'Method not allowed' });
});

// Teacher-requested erasure of one student's homework data: deletes every
// submission of that student for one assignment from the server store. The
// teacher's own device purges its local copies via deleteStudentHomeworkData()
// (homeworkStorageSync.ts); the student's device keeps only its local,
// unsynced copy until it next syncs.
app.delete('/api/homework/student-data', async (req, res) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  const authHeader = String(req.headers.authorization || '');
  const bearerToken = extractBearerToken(authHeader);
  if (!bearerToken) {
    return res.status(401).json({ success: false, error: 'Unauthorized: Firebase Bearer token is required' });
  }
  const verification = await verifyFirebaseIdToken(bearerToken);
  if (!verification.isValid || !verification.payload) {
    return res.status(401).json({
      success: false,
      error: 'Unauthorized: Invalid Firebase ID token'
    });
  }
  const verifiedUid = verification.payload.sub;
  const body = req.body || {};
  const assignmentId = String(body.assignmentId || '').trim();
  const studentId = String(body.studentId || '').trim();
  const participantId = String(body.participantId || '').trim();
  if (!assignmentId || (!studentId && !participantId)) {
    return res.status(400).json({
      success: false,
      error: 'assignmentId and studentId or participantId are required'
    });
  }
  try {
    const result = await deleteAuthoritativeSubmissionsForStudent(verifiedUid, assignmentId, {
      ...(studentId ? { studentId } : {}),
      ...(participantId ? { participantId } : {})
    });
    return res.json({ success: true, ...result });
  } catch (err: any) {
    return res.status(err?.status || 500).json({
      success: false,
      error: clientErrorMessage(err, 'Failed to delete student homework data')
    });
  }
});

app.get('/api/homework/short/:shortId', async (req, res) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  const shortId = String(req.params.shortId || '').trim();
  if (!shortId || !/^[A-Za-z0-9]{6,10}$/.test(shortId)) {
    return res.status(400).json({
      error: 'رمز رابط الواجب المختصر غير صالح.',
      status: 'invalid_id'
    });
  }
  try {
    const resolved = await getAuthoritativeShortLink(shortId);
    if (resolved.status === 'invalid_id') {
      return res.status(400).json({
        error: 'رمز رابط الواجب المختصر غير صالح.',
        status: 'invalid_id'
      });
    }
    if (resolved.status === 'revoked') {
      return res.status(410).json({
        error: 'هذا الواجب تم حذفه أو إيقاف رابطه من قِبل المعلم.',
        status: 'revoked'
      });
    }
    if (resolved.status === 'not_found' || !resolved.assignment) {
      return res.status(404).json({
        error: 'رابط الواجب غير موجود أو منتهي الصلاحية.',
        status: 'not_found'
      });
    }
    if (!isServerAssignmentOpen(resolved.assignment)) {
      return res.status(410).json({
        error: 'هذا الواجب مغلق أو غير متاح حالياً من قِبل المعلم.',
        status: 'revoked'
      });
    }
    return res.json({
      status: 'resolved',
      shortId,
      assignment: sanitizePublicAssignmentInfo({ ...resolved.assignment, shortId })
    });
  } catch (err: any) {
    return res.status(err?.status || 500).json({
      error: clientErrorMessage(err, 'Short link lookup unavailable'),
      status: 'network_error'
    });
  }
});

app.get('/api/homework/info', async (req, res) => {
  // Never let a browser/CDN reuse an old public assignment response after teacher deletion.
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  const shortIdParam = req.query.shortId ? String(req.query.shortId).trim() : '';
  if (shortIdParam) {
    try {
      const resolved = await getAuthoritativeShortLink(shortIdParam);
      if (resolved.status === 'invalid_id') {
        return res.status(400).json({ error: 'رمز رابط الواجب المختصر غير صالح.', status: 'invalid_id' });
      }
      if (resolved.status === 'revoked') {
        return res.status(410).json({ error: 'هذا الواجب تم حذفه أو إيقاف رابطه من قِبل المعلم.', status: 'revoked' });
      }
      if (resolved.status === 'not_found' || !resolved.assignment) {
        return res.status(404).json({ error: 'Assignment not found', status: 'not_found' });
      }
      if (!isServerAssignmentOpen(resolved.assignment)) {
        return res.status(403).json({ error: 'Assignment is closed or inactive', status: 'revoked' });
      }
      return res.json(sanitizePublicAssignmentInfo({ ...resolved.assignment, shortId: shortIdParam }));
    } catch (err: any) {
      return res.status(err?.status || 500).json({ error: clientErrorMessage(err, 'Assignment lookup unavailable') });
    }
  }

  const id = String(req.query.id || '').trim();
  const token = req.query.token !== undefined && req.query.token !== null ? String(req.query.token).trim() : '';
  let found: any = null;
  try {
    found = await getServerAssignment(id);
  } catch (err: any) {
    return res.status(err?.status || 500).json({ error: clientErrorMessage(err, 'Assignment lookup unavailable') });
  }
  if (!found) {
    let wasRevoked = false;
    try {
      wasRevoked = await hasRevokedShortLinkForAssignment(id);
    } catch {
      wasRevoked = false;
    }
    return res.status(wasRevoked ? 403 : 404).json({
      error: wasRevoked ? 'Assignment has been deleted or its link has been revoked' : 'Assignment not found'
    });
  }
  if (!isServerAssignmentOpen(found)) {
    return res.status(403).json({ error: 'Assignment is closed or inactive' });
  }

  // Review17 #9: assignmentId alone is not a credential when a link
  // credential exists (see isHomeworkLinkAuthorized).
  // (A shortId query param is handled by the short-link branch above;
  // this id-addressed path authorizes by shareToken only.)
  if (!isHomeworkLinkAuthorized(found, '', token)) {
    return res.status(403).json({ error: 'Forbidden: Valid share token is required to access this assignment' });
  }

  return res.json(sanitizePublicAssignmentInfo(found));
});

// ============================================================================
// PARENT PORTAL — POST /api/parent/resolve
// ============================================================================
// The ONLY data path for parents: the parent browser never reads Firestore
// directly. Token arrives in the JSON body (never in path/query), and an
// invalid / unknown / revoked token returns the SAME uniform 404 (no oracle).

const PARENT_PORTAL_NOT_FOUND = { error: 'الرابط غير موجود أو تم إيقافه.', status: 'not_found' };

// Short in-memory cache for fully built parent portal DTOs, keyed by token
// (45s TTL). Team30 #21: a cache hit still verifies the TOKEN DOC first
// (one read) — revocation/archive/family-removal stops the link
// immediately, not up to 45s later. The cache still saves the
// snapshot + submissions reads and the DTO build. The 60/min/IP rate
// limiter (app.use('/api/parent')) still runs before this handler, so the
// cache never bypasses rate limiting. DTOs are deep-copied in and out so a
// caller can never mutate the cached entry.
const PARENT_PORTAL_DTO_CACHE_TTL_MS = 45 * 1000;
const parentPortalDtoCache = new Map<string, { dto: ParentPortalDto; cachedAtMs: number }>();

/**
 * L22: bounds the portal DTO cache. Expired entries are swept first,
 * then the oldest-inserted entries are evicted until the cache is back
 * under its cap. Only runs when the cache is at/over the cap.
 */
function evictStaleDtoCacheEntries(): void {
  if (parentPortalDtoCache.size < parentPortalDtoCacheMaxEntries) return;
  const now = Date.now();
  for (const [key, entry] of parentPortalDtoCache) {
    if (now - entry.cachedAtMs >= PARENT_PORTAL_DTO_CACHE_TTL_MS) parentPortalDtoCache.delete(key);
    if (parentPortalDtoCache.size < parentPortalDtoCacheMaxEntries) return;
  }
  while (parentPortalDtoCache.size >= parentPortalDtoCacheMaxEntries) {
    const oldestKey = parentPortalDtoCache.keys().next().value;
    if (oldestKey === undefined) break;
    parentPortalDtoCache.delete(oldestKey);
  }
}

app.post('/api/parent/resolve', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
  if (!token) {
    return res.status(404).json(PARENT_PORTAL_NOT_FOUND);
  }
  // Optional second step: the parent picked one child of a family token.
  const requestedStudentId =
    typeof req.body?.studentId === 'string' ? req.body.studentId.trim() : '';
  const cacheKey = requestedStudentId ? `${token}:${requestedStudentId}` : token;
  let resolved: Awaited<ReturnType<typeof getParentPortalToken>>;
  try {
    resolved = await getParentPortalToken(token);
  } catch (err) {
    console.error('Parent portal token lookup failed:', err);
    return res.status(500).json({ error: 'تعذر تحميل البوابة الآن — حاول مرة أخرى.', status: 'unavailable' });
  }
  if (resolved.status !== 'resolved' || !resolved.doc) {
    return res.status(404).json(PARENT_PORTAL_NOT_FOUND);
  }
  // Family token: one link covers several students. The parent picks a child
  // first (lightweight list: name + group only, from the snapshots), then
  // the page resolves again with { token, studentId }. A studentId that is
  // NOT on this token returns the same uniform 404 as an unknown token —
  // the caller must never learn which ids a token covers.
  const familyIds = getFamilyStudentIds(resolved.doc);
  if (requestedStudentId) {
    if (!familyIds.includes(requestedStudentId)) {
      return res.status(404).json(PARENT_PORTAL_NOT_FOUND);
    }
  } else if (familyIds.length > 1) {
    try {
      const students = [];
      for (const id of familyIds) {
        let snap = null;
        try {
          snap = await getParentPortalSnapshot(id, resolved.doc.ownerUid);
        } catch {
          snap = null;
        }
        students.push({
          studentId: id,
          name: String(snap?.student?.name || ''),
          ...(String((snap as any)?.student?.nameAr || '').trim()
            ? { nameAr: String((snap as any).student.nameAr).trim().slice(0, 200) }
            : {}),
          ...(String((snap as any)?.student?.nameEn || '').trim()
            ? { nameEn: String((snap as any).student.nameEn).trim().slice(0, 200) }
            : {}),
          groupName: String(snap?.student?.groupName || ''),
          // A10 (sixth-pass 2026-12-07): avatar for the child picker —
          // http(s) only, re-checked here (the snapshot already filters,
          // but the picker reads the raw snapshot field).
          ...(sanitizePortalAvatarUrl((snap as any)?.student?.avatarUrl)
            ? { avatarUrl: sanitizePortalAvatarUrl((snap as any).student.avatarUrl) }
            : {})
        });
      }
      return res.json({ students });
    } catch (err) {
      console.error('Parent portal family picker failed:', err);
      return res.status(500).json({ error: 'تعذر تحميل البوابة الآن — حاول مرة أخرى.', status: 'unavailable' });
    }
  }
  const targetStudentId = requestedStudentId || familyIds[0];
  // Team30 #21: token verified live + covering THIS student above;
  // only now may the cached DTO be served.
  const cachedDto = parentPortalDtoCache.get(cacheKey);
  if (cachedDto) {
    const ageMs = Date.now() - cachedDto.cachedAtMs;
    if (ageMs >= 0 && ageMs < PARENT_PORTAL_DTO_CACHE_TTL_MS) {
      return res.json(JSON.parse(JSON.stringify(cachedDto.dto)));
    }
    parentPortalDtoCache.delete(cacheKey);
  }
  try {
    const dto = await buildParentPortalDto(targetStudentId, resolved.doc.ownerUid);
    evictStaleDtoCacheEntries();
    parentPortalDtoCache.set(cacheKey, { dto: JSON.parse(JSON.stringify(dto)), cachedAtMs: Date.now() });
    return res.json(dto);
  } catch (err) {
    console.error('Parent portal DTO build failed:', err);
    return res.status(500).json({ error: 'تعذر تحميل البوابة الآن — حاول مرة أخرى.', status: 'unavailable' });
  }
});

// PARENT PORTAL — B6 "I paid" (POST /api/parent/confirm-payment +
// teacher list/handle endpoints below)
// ============================================================================
// The portal's read-only v1 is broken for this ONE button only: a parent
// confirms they paid. The button changes NO number, status, or record —
// it writes a NOTICE document (parent_payment_notices) that the teacher
// sees in the portal management page and dismisses after recording the
// payment himself. The write goes through the Admin SDK, which bypasses
// firestore.rules entirely, so NO rules change is needed for the portal
// write. Teacher list + "mark handled" go through Bearer-auth endpoints
// (same pattern as GET /api/homework/submissions), so no rules change is
// needed for those either. The parent response carries NO student data
// and NO finance data — just { success: true }.

export const PARENT_PAYMENT_NOTICES_COLLECTION = 'parent_payment_notices';

/** One parent "I paid" notice — Firestore parent_payment_notices/{id}. */
export interface ParentPaymentNotice {
  id: string;
  // Review14 #28: the raw portal token is NEVER stored on the notice
  // (it leaked back in the teacher list); studentId traces the link.
  ownerUid: string;
  studentId: string;
  studentName: string;
  /** Not known from the snapshot — always null for now. */
  parentName: string | null;
  /** Amount shown on the portal at confirm time — informational only. */
  amountDue: number;
  /** Snapshot payment.status at confirm time — informational only. */
  paymentStatus: string;
  /** S8-26: cycle identity at confirm time (dedupe scope). */
  cycleCurrent?: number | null;
  cycleTotal?: number | null;
  createdAt: string;
  handled: boolean;
  handledAt: string | null;
}

/** Build the notice document for one confirmed payment (pure, testable). */
export function buildParentPaymentNotice(input: {
  id: string;
  ownerUid: string;
  studentId: string;
  studentName: string;
  parentName?: string | null;
  amountDue: number;
  paymentStatus: string;
  cycleCurrent?: number | null;
  cycleTotal?: number | null;
  createdAt?: string;
}): ParentPaymentNotice {
  return {
    id: String(input.id),
    ownerUid: String(input.ownerUid),
    studentId: String(input.studentId),
    studentName: String(input.studentName || ''),
    parentName:
      typeof input.parentName === 'string' && input.parentName.trim()
        ? input.parentName.trim()
        : null,
    amountDue:
      Number.isFinite(Number(input.amountDue)) && Number(input.amountDue) >= 0
        ? Number(input.amountDue)
        : 0,
    paymentStatus: String(input.paymentStatus || 'pending'),
    cycleCurrent: typeof input.cycleCurrent === 'number' ? input.cycleCurrent : null,
    cycleTotal: typeof input.cycleTotal === 'number' ? input.cycleTotal : null,
    createdAt: input.createdAt || new Date().toISOString(),
    handled: false,
    handledAt: null
  };
}

/** Normalize a raw notice doc (defensive read for the teacher list). */
export function normalizeParentPaymentNotice(raw: any): ParentPaymentNotice | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || '').trim();
  const studentId = String(raw.studentId || '').trim();
  const ownerUid = String(raw.ownerUid || '').trim();
  if (!id || !studentId || !ownerUid) return null;
  return {
    id,
    ownerUid,
    studentId,
    studentName: String(raw.studentName || ''),
    parentName:
      typeof raw.parentName === 'string' && raw.parentName.trim()
        ? raw.parentName.trim()
        : null,
    amountDue:
      Number.isFinite(Number(raw.amountDue)) && Number(raw.amountDue) >= 0
        ? Number(raw.amountDue)
        : 0,
    paymentStatus: String(raw.paymentStatus || 'pending'),
    cycleCurrent: typeof raw.cycleCurrent === 'number' ? raw.cycleCurrent : null,
    cycleTotal: typeof raw.cycleTotal === 'number' ? raw.cycleTotal : null,
    createdAt: String(raw.createdAt || ''),
    handled: raw.handled === true,
    handledAt: typeof raw.handledAt === 'string' ? raw.handledAt : null
  };
}

/** Unhandled first, newest first — what the teacher sees on top. */
export function sortParentPaymentNotices(
  notices: ParentPaymentNotice[]
): ParentPaymentNotice[] {
  return [...notices].sort((a, b) => {
    if (a.handled !== b.handled) return a.handled ? 1 : -1;
    const at = Date.parse(a.createdAt || '') || 0;
    const bt = Date.parse(b.createdAt || '') || 0;
    if (bt !== at) return bt - at;
    return String(a.id).localeCompare(String(b.id));
  });
}

/**
 * M30 (2026-12-06): fetch ALL of one teacher's payment-notice docs.
 * The old `.limit(100)` with no orderBy silently dropped everything past
 * the first 100 docs in arbitrary order — unhandled notices were crowded
 * out by handled ones, and the dedupe check could miss a live notice.
 * Pages of 500 by document ID (orderBy '__name__' + startAfter cursors)
 * keep the single-field query (no composite index needed) and return
 * every doc; callers filter/sort in code as before.
 */
export async function listAllParentPaymentNoticesForOwner(
  ownerUid: string
): Promise<Array<{ id: string; data: any }>> {
  const db = getAuthoritativeFirestore();
  const out: Array<{ id: string; data: any }> = [];
  let cursor: any = null;
  for (;;) {
    let q: any = db
      .collection(PARENT_PAYMENT_NOTICES_COLLECTION)
      .where('ownerUid', '==', String(ownerUid).trim())
      .orderBy('__name__')
      .limit(500);
    if (cursor) q = q.startAfter(cursor);
    const snap = await q.get();
    const docs = snap.docs || [];
    for (const d of docs) out.push({ id: d.id, data: d.data() || {} });
    // Review14 #9: hard total cap — handled notices are deleted, so
    // 500 live notices is far beyond one teacher; paging forever let
    // repeated calls burn the Firestore quota.
    if (docs.length < 500 || out.length >= 500) break;
    cursor = docs[docs.length - 1];
  }
  return out;
}

/**
 * S8-26: an "I paid" notice dedupes only against the SAME amount +
 * status + cycle. The old any-unhandled-notice rule swallowed a later
 * cycle's confirmation while an older notice sat unhandled. Legacy
 * notices without cycle fields match on amount+status only.
 */
export function isSameParentPaymentNoticeScope(
  notice: Pick<ParentPaymentNotice, 'amountDue' | 'paymentStatus' | 'cycleCurrent' | 'cycleTotal'>,
  scope: { amountDue: number; paymentStatus: string; cycleCurrent?: number | null; cycleTotal?: number | null }
): boolean {
  if (Number(notice.amountDue) !== Number(scope.amountDue)) return false;
  if (String(notice.paymentStatus || '') !== String(scope.paymentStatus || '')) return false;
  if (typeof notice.cycleCurrent === 'number' && typeof scope.cycleCurrent === 'number' && notice.cycleCurrent !== scope.cycleCurrent) return false;
  if (typeof notice.cycleTotal === 'number' && typeof scope.cycleTotal === 'number' && notice.cycleTotal !== scope.cycleTotal) return false;
  return true;
}

/** Deterministic notice id for one scope+snapshot: concurrent taps race
 * on create() and exactly one wins (atomic), instead of check-then-set. */
export function parentPaymentNoticeId(scope: {
  ownerUid: string; studentId: string; amountDue: number; paymentStatus: string;
  cycleCurrent?: number | null; cycleTotal?: number | null; snapshotUpdatedAt?: string;
}): string {
  const raw = [scope.ownerUid, scope.studentId, scope.amountDue, scope.paymentStatus,
    scope.cycleCurrent ?? '', scope.cycleTotal ?? '', scope.snapshotUpdatedAt || ''].join('|');
  return `ppn_${crypto.createHash('sha256').update(raw, 'utf8').digest('hex').slice(0, 40)}`;
}

/** Unhandled notices of ONE student (dedupe check for confirm-payment). */
async function listUnhandledParentPaymentNotices(
  ownerUid: string,
  studentId: string
): Promise<ParentPaymentNotice[]> {
  // Tenth review: dedupe needs only THIS student's unhandled notices —
  // the old code paged through every notice the teacher ever received
  // on each parent tap (quota burn grows with history). Equality-only
  // filters need no composite index; fall back to the full scan if the
  // targeted query is unavailable (e.g. index still building).
  try {
    const db = getAuthoritativeFirestore();
    const snap = await db
      .collection(PARENT_PAYMENT_NOTICES_COLLECTION)
      .where('ownerUid', '==', String(ownerUid).trim())
      .where('studentId', '==', String(studentId).trim())
      .where('handled', '==', false)
      .limit(50)
      .get();
    const out: ParentPaymentNotice[] = [];
    for (const d of snap.docs || []) {
      const n = normalizeParentPaymentNotice({ ...(d.data() || {}), id: d.id });
      if (n && !n.handled) out.push(n);
    }
    return out;
  } catch {
    const docs = await listAllParentPaymentNoticesForOwner(ownerUid);
    const out: ParentPaymentNotice[] = [];
    for (const d of docs) {
      const n = normalizeParentPaymentNotice({ ...d.data, id: d.id });
      if (n && !n.handled && n.studentId === String(studentId).trim()) out.push(n);
    }
    return out;
  }
}

app.post('/api/parent/confirm-payment', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
  if (!token) {
    return res.status(404).json(PARENT_PORTAL_NOT_FOUND);
  }
  // Family token: the parent must have picked a child — confirming "for the
  // family" would file the notice under the wrong child.
  const requestedStudentId =
    typeof req.body?.studentId === 'string' ? req.body.studentId.trim() : '';
  let resolved: Awaited<ReturnType<typeof getParentPortalToken>>;
  try {
    resolved = await getParentPortalToken(token);
  } catch (err) {
    console.error('Parent portal confirm-payment token lookup failed:', err);
    return res.status(500).json({
      success: false,
      error: 'تعذر إرسال التأكيد الآن — حاول مرة أخرى.'
    });
  }
  if (resolved.status !== 'resolved' || !resolved.doc) {
    return res.status(404).json(PARENT_PORTAL_NOT_FOUND);
  }
  const familyIds = getFamilyStudentIds(resolved.doc);
  if (requestedStudentId) {
    if (!familyIds.includes(requestedStudentId)) {
      return res.status(404).json(PARENT_PORTAL_NOT_FOUND);
    }
  } else if (familyIds.length > 1) {
    return res.status(400).json({
      success: false,
      error: 'اختار الطفل الأول — التأكيد لازم يكون لطالب محدد.'
    });
  }
  const targetStudentId = requestedStudentId || familyIds[0];
  // The snapshot is the source of the student name + the amount the parent
  // saw. S7-22: no snapshot / nothing due now = no notice (the guard
  // below) — a 0-amount notice must never be filed.
  let snapshot: Awaited<ReturnType<typeof getParentPortalSnapshot>> = null;
  try {
    snapshot = await getParentPortalSnapshot(targetStudentId, resolved.doc.ownerUid);
  } catch (err) {
    console.warn('Parent portal confirm-payment snapshot lookup failed:', err);
    snapshot = null;
  }
  const studentName = String(snapshot?.student?.name || '');
  const amountDue = Number(snapshot?.payment?.amountDue) || 0;
  const paymentStatus = String(snapshot?.payment?.status || 'pending');
  if (!canParentConfirmPayment(snapshot?.payment, (snapshot as any)?.cycle)) {
    // Review20 army18: 409 is a CONTRACT, not a retryable error —
    // nothing is due now (already recorded / cycle not due), so the
    // client must stop offering retry and refresh instead. `code`
    // lets it tell this apart from a generic failure.
    return res.status(409).json({
      success: false,
      code: 'nothing_due',
      error: 'لا يوجد مبلغ مستحق الآن — التأكيد لم يُرسَل.'
    });
  }
  try {
    const db = getAuthoritativeFirestore();
    // S8-26: idempotent per amount+status+cycle (not per student): a
    // repeat tap for the same due amount dedupes, a later cycle (or a
    // changed amount) files its own notice even while an older one is
    // still unhandled.
    const cycleCurrent = typeof (snapshot as any)?.cycle?.current === 'number' ? (snapshot as any).cycle.current : null;
    const cycleTotal = typeof (snapshot as any)?.cycle?.total === 'number' ? (snapshot as any).cycle.total : null;
    const scope = { amountDue, paymentStatus, cycleCurrent, cycleTotal };
    const existing = await listUnhandledParentPaymentNotices(
      resolved.doc.ownerUid,
      targetStudentId
    );
    if (!existing.some((n) => isSameParentPaymentNoticeScope(n, scope))) {
      const notice = buildParentPaymentNotice({
        id: parentPaymentNoticeId({
          ownerUid: resolved.doc.ownerUid,
          studentId: targetStudentId,
          ...scope,
          snapshotUpdatedAt: String(snapshot?.lastUpdatedAt || '')
        }),
        ownerUid: resolved.doc.ownerUid,
        studentId: targetStudentId,
        studentName,
        parentName: null,
        amountDue,
        paymentStatus,
        cycleCurrent,
        cycleTotal
      });
      try {
        // Atomic create: two concurrent taps cannot both file.
        await db.collection(PARENT_PAYMENT_NOTICES_COLLECTION).doc(notice.id).create(notice);
      } catch (err: any) {
        const code = String(err?.code ?? '');
        if (code !== '6' && !/already.?exists/i.test(String(clientErrorMessage(err, '')))) throw err;
        // Same deterministic id exists: if it was already handled, this
        // is a fresh confirmation for a still-due amount — file a new
        // notice under a random id; if unhandled, it is the dedupe hit.
        const prior = await db.collection(PARENT_PAYMENT_NOTICES_COLLECTION).doc(notice.id).get();
        if (prior.exists && (prior.data() || {}).handled === true) {
          const again = { ...notice, id: `ppn_${crypto.randomUUID()}` };
          await db.collection(PARENT_PAYMENT_NOTICES_COLLECTION).doc(again.id).create(again);
        }
      }
    }
    // Deliberately minimal: no student data, no finance data — just the
    // confirmation. The button changes nothing on the portal itself.
    return res.json({ success: true });
  } catch (err) {
    console.error('Parent portal confirm-payment write failed:', err);
    return res.status(500).json({
      success: false,
      error: 'تعذر إرسال التأكيد الآن — حاول مرة أخرى.'
    });
  }
});

// Teacher-side: list "I paid" notices (Bearer auth, ownerUid-scoped —
// same pattern as GET /api/homework/submissions). No firestore.rules
// change: the Admin SDK reads, the teacher never reads Firestore directly.
app.get('/api/parent/payment-notices', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  const authHeader = String(req.headers.authorization || '');
  const bearerToken = extractBearerToken(authHeader);
  if (!bearerToken) {
    return res.status(401).json({
      error: 'Unauthorized: Firebase Bearer token is required',
      notices: []
    });
  }
  const verification = await verifyFirebaseIdToken(bearerToken);
  if (!verification.isValid || !verification.payload) {
    return res.status(401).json({
      error: 'Unauthorized: Invalid Firebase ID token',
      notices: []
    });
  }
  const ownerUid = verification.payload.sub;
  try {
    // M30: paginated full fetch — the teacher list must see every notice,
    // never just the first 100 docs in arbitrary order.
    const docs = await listAllParentPaymentNoticesForOwner(ownerUid);
    const notices: ParentPaymentNotice[] = [];
    for (const d of docs) {
      const n = normalizeParentPaymentNotice({ ...d.data, id: d.id });
      if (n) notices.push(n);
    }
    return res.json({ notices: sortParentPaymentNotices(notices) });
  } catch (err: any) {
    return res.status(err?.status || 500).json({
      error: clientErrorMessage(err, 'Failed to list payment notices'),
      notices: []
    });
  }
});

// Teacher-side: mark ONE notice handled. Dismiss ONLY — this DELETES the
// notice doc and touches NO payment or finance record; Abdo records the
// payment himself. M30 (2026-12-06): handled docs used to be kept forever
// (handled=true), accumulating until the 100-doc list cap crowded live
// notices out. The teacher UI shows unhandled only, so a handled notice
// has no reader left — deleting it is the dismiss.
app.post('/api/parent/payment-notices/:id/handle', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  const authHeader = String(req.headers.authorization || '');
  const bearerToken = extractBearerToken(authHeader);
  if (!bearerToken) {
    return res.status(401).json({
      success: false,
      error: 'Unauthorized: Firebase Bearer token is required'
    });
  }
  const verification = await verifyFirebaseIdToken(bearerToken);
  if (!verification.isValid || !verification.payload) {
    return res.status(401).json({
      success: false,
      error: 'Unauthorized: Invalid Firebase ID token'
    });
  }
  const ownerUid = verification.payload.sub;
  const noticeId = String(req.params.id || '').trim();
  if (!isSafeFirestoreDocId(noticeId)) {
    return res.status(400).json({ success: false, error: 'Notice id is required' });
  }
  try {
    const db = getAuthoritativeFirestore();
    const ref = db.collection(PARENT_PAYMENT_NOTICES_COLLECTION).doc(noticeId);
    const snap = await ref.get();
    if (!snap.exists) {
      return res.status(404).json({ success: false, error: 'Notice not found' });
    }
    const raw = snap.data() || {};
    // Owner check first: a teacher must never dismiss another teacher's notice.
    if (String(raw.ownerUid || '') !== ownerUid) {
      return res.status(403).json({
        success: false,
        error: "Forbidden: Notice belongs to another teacher account"
      });
    }
    await ref.delete();
    return res.json({ success: true, id: noticeId });
  } catch (err: any) {
    return res.status(err?.status || 500).json({
      success: false,
      error: clientErrorMessage(err, 'Failed to mark notice handled')
    });
  }
});

// Teacher-side: retract (or un-retract) a recording's mirrors.
// P9 (fifth-pass review 2026-12-07): deleting a recording from the
// Grain library must retract its mirrors — the video stays on YouTube
// / Dailymotion / Telegram otherwise. The teacher app cannot write
// recording_mirrors directly (firestore.rules: owner-only get-by-id,
// no client writes), so this endpoint sets the `removed` flag through
// the Admin SDK — same pattern as GET /api/parent/payment-notices
// (Bearer auth, ownerUid-scoped, no firestore.rules change). The
// runners read the flag: they never (re-)upload a removed recording
// and delete the provider artifacts it still holds. The flag stays on
// the doc (deleting the doc would let the next run re-upload the
// recording from the Grain list); `removed: false` clears it again
// when the teacher restores the recording. Creating the doc when none
// exists is deliberate: a recording deleted before its first mirror
// attempt has no doc yet, and the flag is what stops the next run
// from uploading it anyway. Idempotent: repeating the same call
// rewrites the same fields.
app.post('/api/teacher/recordings/:grainId/retract', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  const authHeader = String(req.headers.authorization || '');
  const bearerToken = extractBearerToken(authHeader);
  if (!bearerToken) {
    return res.status(401).json({
      success: false,
      error: 'Unauthorized: Firebase Bearer token is required'
    });
  }
  const verification = await verifyFirebaseIdToken(bearerToken);
  if (!verification.isValid || !verification.payload) {
    return res.status(401).json({
      success: false,
      error: 'Unauthorized: Invalid Firebase ID token'
    });
  }
  const ownerUid = verification.payload.sub;
  // S7-66: retract is teacher-only. Any signed-in Firebase account
  // could otherwise pre-create a `removed` mirror doc under its own
  // uid, permanently blocking the teacher's upload (runner honours
  // removed; teacher's own retract then 403s on the foreign owner).
  // Review15 #22: this gate was a hand copy of the publish gate that
  // missed the bundled-server (server.cjs) production check — a
  // bundled deployment without NODE_ENV/env let any account retract.
  // Reuse isTeacherPublishAllowed so the two gates can never drift.
  if (!isTeacherPublishAllowed(ownerUid)) {
    return res.status(403).json({
      success: false,
      error: 'Forbidden: only the teacher account can retract recording mirrors'
    });
  }
  const grainId = String(req.params.grainId || '').trim();
  if (!isSafeFirestoreDocId(grainId)) {
    return res.status(400).json({ success: false, error: 'Recording id is required' });
  }
  const removed = req.body?.removed;
  if (typeof removed !== 'boolean') {
    return res.status(400).json({ success: false, error: '`removed` must be a boolean' });
  }
  const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 512) : '';
  // Round31: normalize any start shape; junk/secret-shaped text must
  // not be stamped onto the mirror doc the runners/portal read.
  const startDatetime = normalizeRecordingStartDatetime(req.body?.startDatetime);
  try {
    const db = getAuthoritativeFirestore();
    const ref = db.collection('recording_mirrors').doc(grainId);
    const snap = await ref.get();
    if (snap.exists) {
      const raw = snap.data() || {};
      // Owner check first: a teacher must never retract another
      // teacher's mirror. A doc WITHOUT ownerUid (e.g. a Telegram-only
      // doc — the TG runner's seed fields carry no ownerUid) is
      // claimable: the write below stamps the caller's uid on it.
      if (raw.ownerUid && String(raw.ownerUid) !== ownerUid) {
        return res.status(403).json({
          success: false,
          error: 'Forbidden: Recording belongs to another teacher account'
        });
      }
    }
    const nowIso = new Date().toISOString();
    await ref.set(
      {
        grainRecordingId: grainId,
        ownerUid,
        removed,
        removedAt: nowIso,
        ...(title ? { title } : {}),
        ...(startDatetime ? { startDatetime } : {}),
        updatedAt: nowIso
      },
      { merge: true }
    );
    return res.json({ success: true, grainRecordingId: grainId, removed });
  } catch (err: any) {
    return res.status(err?.status || 500).json({
      success: false,
      error: clientErrorMessage(err, 'Failed to retract recording mirrors')
    });
  }
});

/**
 * Build the parent portal DTO field-by-field (allowlist only).
 * Deliberately NOT derived from toPublicAssignmentDto: that DTO carries the
 * set snapshot / roster, which a parent must never see.
 * Sources: teacher snapshot (identity, open homework + written text,
 * attendance, next lesson, payment, feedback) + live group assignments
 * (source of truth for group homework, incl. assignments not linked to any
 * report) + live submissions (done / score / attempts / completedAt).
 * NEVER included: responses / answer keys, rosters / other students,
 * Zoom/Meet links, phone numbers, finance accounts/transactions.
 */
/** YYYY-MM-DD part of an assignment createdAt (ISO), null when unusable. */
function assignmentDatePart(createdAt: unknown): string | null {
  const raw = createdAt ? String(createdAt) : '';
  return /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : null;
}

/**
 * B7 — sanitize a linked recording for the parent DTO: allowlist only the
 * five HomeworkLinkedRecording fields, and only when the URL is a real
 * http(s) link. Anything else yields undefined, so the row renders exactly
 * as before (no recording link). Pure — covered by portalPaymentNotice tests.
 */
export function sanitizePortalLinkedRecording(raw: unknown): HomeworkLinkedRecording | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const rec = raw as Record<string, unknown>;
  const url = typeof rec.url === 'string' ? rec.url.trim() : '';
  if (!/^https?:\/\//i.test(url) || /\s/.test(url)) return undefined;
  // Round32: ANY https URL passed — a Zoom host-start link (zak= host
  // token) or join link sitting in linkedRecording reached parents.
  // zak never parents; a join link is not a recording.
  if (isZoomJoinUrl(url)) return undefined;
  try {
    if (new URL(url).searchParams.has('zak')) return undefined;
  } catch {
    return undefined;
  }
  const out: HomeworkLinkedRecording = {
    id: typeof rec.id === 'string' ? rec.id.trim().slice(0, 256) : '',
    url
  };
  if (typeof rec.title === 'string' && rec.title.trim()) {
    out.title = rec.title.trim().slice(0, 512);
  }
  // Round32: epoch/Firestore/Arabic recordedAt dropped or junk passed
  // raw to the portal; normalize like every recording start (R31).
  const recordedAt = normalizeRecordingStartDatetime(rec.recordedAt);
  if (recordedAt) out.recordedAt = recordedAt;
  if (typeof rec.sourcePlatform === 'string' && rec.sourcePlatform.trim()) {
    out.sourcePlatform = rec.sourcePlatform.trim().toLowerCase().slice(0, 64);
  }
  return out;
}

/**
 * S7-22 (seventh-pass 2026-12-09): server-side "I paid" guard. The page
 * hides the button when nothing is due, but a stale page / direct POST
 * with a valid token filed notices for 0-amount, paid, exempted and
 * not-yet-due cycles. A notice is allowed ONLY for a real amount due
 * NOW: amountDue > 0, status neither paid nor exempted, and cycleDue
 * not false (absent cycleDue = old snapshot, derived like the DTO).
 * No snapshot at all = nothing due = reject.
 */
export function canParentConfirmPayment(
  payment:
    | { status?: unknown; amountDue?: unknown; cycleDue?: unknown; dueTiming?: unknown }
    | null
    | undefined,
  cycle?: { current?: unknown; total?: unknown } | null
): boolean {
  if (!payment) return false;
  const amountDue = Number(payment.amountDue);
  if (!Number.isFinite(amountDue) || amountDue <= 0) return false;
  const status = normStatusTok(payment.status) || 'pending';
  if (status === 'paid' || status === 'exempted') return false;
  if (payment.cycleDue !== false) return true;
  // Review20 fix3 (army18 P3-5): ONE contract with the presentation
  // layer (resolvePortalPaymentPresentation). cycleDue=false alone no
  // longer rejects the states where the page deliberately shows the
  // amount + "I paid" button — a mid-cycle partial, an upfront cycle,
  // a per-lesson student (no cycle), and a completed on-completion
  // cycle. The only rejected cycleDue=false state is the neutral one
  // (on-completion, still running, nothing paid yet), where the page
  // hides the button.
  if (status === 'partial') return true;
  if (normStatusTok(payment.dueTiming) === 'upfront') return true;
  if (!cycle) return true;
  const total = Number(cycle.total);
  const current = Number(cycle.current);
  return Number.isFinite(total) && total > 0 && Number.isFinite(current) && current >= total;
}

/**
 * S7-26 (seventh-pass 2026-12-09): stable opaque course guest key.
 * The course profile key used to be the raw studentId (family link) or
 * a hash of the portal token (solo link), so one child had two course
 * profiles and rotating the token orphaned the solo one. The server now
 * derives ONE key per student from ownerUid + studentId: identical via
 * solo link, family link and after token rotation, and the digest
 * never reveals the token. (Review20 P2-1: the two ids are NOT secret
 * — see the HMAC note in derivePortalCourseGuestKey.) Migration: course progress saved locally on the
 * course origin under the OLD keys (studentId / token-hash) cannot be
 * moved by the portal (different origin storage) — it stays under the
 * old profile; every visit from now on lands on this one stable key.
 */
/** Minimum accepted PORTAL_COURSE_GUEST_SECRET length. A short
 * human-typed secret is brute-forceable offline against one known
 * guest key, which would be WORSE than legacy: it looks protected
 * and is not. Generate 32+ random bytes (64 hex chars). */
export const PORTAL_COURSE_GUEST_SECRET_MIN_LENGTH = 32;
let warnedWeakGuestSecret = false;

export function derivePortalCourseGuestKey(
  ownerUid: string,
  studentId: string,
  secretOverride?: string
): string {
  // Review20 P2-1: ownerUid (literal in the public firestore.rules) and
  // studentId (served in group-homework DTOs) are NOT secret, so the
  // plain v1 hash is computable by anyone holding a group link. When
  // the server-only PORTAL_COURSE_GUEST_SECRET env var is set (same
  // env-secret pattern as GRAIN_VAULT_MASTER_KEY), derive with HMAC so
  // the key cannot be computed off-server. WITHOUT the env var the
  // legacy v1 derivation is preserved byte-for-byte, so existing course
  // progress is never orphaned silently: setting the secret is Abdo's
  // explicit call, and it rotates every guest key once (progress saved
  // under the old keys stays under the old profile).
  // Code-ready (2026-12-21): the ONLY remaining step is manual —
  // set PORTAL_COURSE_GUEST_SECRET (32+ random chars) as a Vercel
  // Production secret and redeploy. Until then legacy keys keep
  // working; the moment it is set, every key rotates once to HMAC.
  const owner = String(ownerUid || '').trim();
  const student = String(studentId || '').trim();
  // No ids = no profile: never mint a shared empty-id guest key that
  // unrelated children would collide on. '' lets the DTO/page fall
  // back instead of opening someone else's course profile.
  if (!owner || !student) return '';
  const rawSecret = String(
    secretOverride !== undefined ? secretOverride : process.env.PORTAL_COURSE_GUEST_SECRET || ''
  ).trim();
  const secret = rawSecret.length >= PORTAL_COURSE_GUEST_SECRET_MIN_LENGTH ? rawSecret : '';
  if (rawSecret && !secret && !warnedWeakGuestSecret) {
    warnedWeakGuestSecret = true;
    console.error(
      `PORTAL_COURSE_GUEST_SECRET is set but shorter than ${PORTAL_COURSE_GUEST_SECRET_MIN_LENGTH} chars — ignoring it (legacy guest keys) until a strong secret is set.`
    );
  }
  // Round2 (Team31 partial): colon-joined material collides across
  // pairs when an id itself contains ':' (owner "a:b"+student "c" vs
  // owner "a"+student "b:c"). Length-prefix ONLY colon-bearing ids:
  // colon-free ids (every real Firebase uid / student id) keep the
  // exact legacy material, so no existing course profile rotates,
  // and the v2 material (many colons) can never equal a legacy one
  // (exactly one colon, since neither legacy id contains one).
  const material =
    owner.includes(':') || student.includes(':')
      ? `gluck-course-guest-v2:${owner.length}:${owner}:${student.length}:${student}`
      : `gluck-course-guest-v1:${owner}:${student}`;
  const digest = secret
    ? crypto.createHmac('sha256', secret).update(`gluck-course-guest-v2:${material}`, 'utf8').digest('hex')
    : crypto.createHash('sha256').update(material, 'utf8').digest('hex');
  return `s${digest.slice(0, 32)}`;
}

/**
 * Review20 P3-2: the publisher only ever publishes http(s) avatars
 * (isPublishableAvatarUrl; data URLs never leave the device), so the
 * server DTO must gate avatars with an http(s)-only check. The old
 * gate used isSafePublicImageUrl (data:image/ or /path only — the
 * homework-image helper, #38), the exact complement, which dropped
 * every real avatar. Keep isSafePublicImageUrl for set/homework
 * images; avatars use this.
 */
export function sanitizePortalAvatarUrl(value: unknown): string {
  const url = typeof value === 'string' ? value.trim() : '';
  if (!url || url.length > 2048) return '';
  return /^https?:\/\//i.test(url) ? url : '';
}

/**
 * S7-20 (seventh-pass 2026-12-09): a live group assignment with a
 * recorded roster is visible ONLY to rostered students — matching
 * groupId alone leaked a 2-of-6 assignment to the other parents (who
 * then hit the submission 403). An empty/absent roster is a legacy
 * whole-group assignment and stays visible to the group.
 */
export function isLiveAssignmentVisibleToPortalStudent(a: any, studentId: string): boolean {
  const roster = Array.isArray(a?.assignedStudents) ? a.assignedStudents : [];
  const ids = roster.map((st: any) => String(st?.id || '').trim()).filter(Boolean);
  if (ids.length === 0) return true;
  return ids.includes(String(studentId || '').trim());
}

/**
 * Review14 #40: a snapshot homework row keeps its shortId link only
 * while the LIVE assignment still admits this student. Snapshot rows
 * for assignments outside the newest-50 group list (or after a group
 * move) were never re-checked, so a student removed from the roster
 * still saw a working homework link in the portal.
 */
export function isPortalHomeworkRowStillVisible(
  a: any,
  studentId: string,
  ownerUid: string,
  groupId: string
): boolean {
  if (!a || boolishServerFlag(a.deleted) || boolishServerFlag(a.isDeleted) || boolishServerFlag(a.revoked) || isFalseServerFlag(a.isActive) || normStatusTok(a.status) === 'closed' || normStatusTok(a.status) === 'deleted' || normStatusTok(a.status) === 'revoked') return false;
  if (ownerUid && String(a.ownerUid || '').trim() !== ownerUid) return false;
  if (!isLiveAssignmentVisibleToPortalStudent(a, studentId)) return false;
  const roster = Array.isArray(a.assignedStudents) ? a.assignedStudents : [];
  const hasRoster = roster.some((st: any) => String(st?.id || '').trim());
  const assignmentGroupId = String(a.groupId || '').trim();
  // Rostered rows are governed by the roster; unrostered group rows
  // only while the student is still in that group.
  if (!hasRoster && assignmentGroupId && groupId && assignmentGroupId !== groupId) return false;
  return true;
}

/**
 * S7-25 (seventh-pass 2026-12-09): a live unlinked assignment reads
 * "upcoming" only while it is recent or its deadline is still ahead;
 * a months-old undone assignment is pending, not upcoming.
 */
export function isLiveHomeworkUpcoming(a: any, now: Date = new Date()): boolean {
  const deadlineRaw = a?.deadline ? String(a.deadline) : a?.dueDate ? String(a.dueDate) : '';
  const deadlineMs = deadlineRaw ? Date.parse(deadlineRaw) : Number.NaN;
  if (Number.isFinite(deadlineMs) && deadlineMs >= now.getTime() - 24 * 60 * 60 * 1000) return true;
  const createdMs = a?.createdAt ? Date.parse(String(a.createdAt)) : Number.NaN;
  if (!Number.isFinite(createdMs)) return true;
  return now.getTime() - createdMs <= 30 * 24 * 60 * 60 * 1000;
}

/** S7-25: newest-first homework rows, capped — the header done/total
 * ratio is computed from this same capped set on the page. */
export function capPortalHomeworkRows<T extends { date: string | null }>(rows: T[]): T[] {
  // CROSS165-X4: sort by the PARSED calendar date, not the raw string —
  // a DD.MM.YYYY row ('31.12.2026') lexicographically beat every ISO
  // row and crowded the newest-10 cap; invalid/undated rows go last.
  return [...rows]
    .sort((a, b) => portalLessonYmd(b.date).localeCompare(portalLessonYmd(a.date)))
    .slice(0, 10);
}

/** S7-27: non-negative integer counter from a possibly corrupt snapshot. */
export function clampPortalCount(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/** S7-27: teacher grade is 0-10 or nothing (99/10 never renders). */
export function sanitizePortalGrade(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 10
    ? value
    : null;
}

/** S7-27: score percent clamped to 0-100; unusable values stay null. */
export function clampPortalPercent(value: unknown): number | null {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : null;
}

/** S7-27: provider/recording URLs leave the server only as http(s). */
export function sanitizePortalHttpUrl(value: unknown): string {
  const url = typeof value === 'string' ? value.trim() : '';
  return /^https?:\/\//i.test(url) ? url : '';
}

/**
 * FIX165-G (09 P2): a snapshot is only republished on teacher events,
 * so its "next lesson" goes stale as time passes. Filter to today-or-
 * later in Africa/Cairo (server runs UTC) BEFORE trimming to one, so
 * a stale snapshot self-heals to the following lesson it already
 * carries. Date-only comparison: today's earlier lesson may stay.
 * Unparseable dates are dropped (cleanLesson already drops dateless).
 */
export function cairoTodayYmd(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Africa/Cairo',
    year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function portalLessonYmd(raw: unknown): string {
  const s = String(raw || '').trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const dmy = iso ? null : s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})/);
  if (!iso && !dmy) return '';
  const y = Number(iso ? iso[1] : dmy![3]);
  const mo = Number(iso ? iso[2] : dmy![2]);
  const d = Number(iso ? iso[3] : dmy![1]);
  // CROSS165-X4: reject impossible calendar dates — '2026-99-99'
  // string-compared as far-future and blocked the real next lesson.
  const probe = new Date(Date.UTC(y, mo - 1, d));
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== mo - 1 || probe.getUTCDate() !== d) {
    return '';
  }
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function pickUpcomingPortalNextLessons<T extends { date?: unknown }>(
  rows: readonly T[] | null | undefined,
  fallback: T | null | undefined,
  todayYmd: string = cairoTodayYmd()
): T[] {
  const upcoming = (Array.isArray(rows) ? rows : []).filter((l) => {
    const ymd = portalLessonYmd(l?.date);
    return !!ymd && ymd >= todayYmd;
  });
  // CROSS165-X4: earliest upcoming wins even if a legacy/manual
  // snapshot stored rows out of order (publisher sorts, DTO must not
  // trust it), and an earlier fallback beats a later first row.
  const fbYmd = portalLessonYmd(fallback?.date);
  const candidates = [
    ...upcoming,
    ...(fallback && fbYmd && fbYmd >= todayYmd ? [fallback] : [])
  ].sort((a, b) => {
    const byDate = portalLessonYmd(a?.date).localeCompare(portalLessonYmd(b?.date));
    if (byDate !== 0) return byDate;
    return String((a as any)?.time || '').localeCompare(String((b as any)?.time || ''));
  });
  return candidates.slice(0, 1);
}

async function buildParentPortalDto(studentId: string, ownerUid: string): Promise<ParentPortalDto> {
  const snapshot = await getParentPortalSnapshot(studentId, ownerUid);
  // snapshot == null returns a DTO with empty fields, NOT a 404: the link is
  // valid, the teacher simply has not published data for this student yet.
  const dto = emptyParentPortalDto();
  // F-P2-9: no snapshot published yet — there is no "last updated" to
  // report, and stamping "now" here would show today's date for data
  // that was never published. The page treats the empty stamp as stale.
  dto.lastUpdatedAt = '';
  // S7-26: one stable opaque course guest key per student (see
  // derivePortalCourseGuestKey) — solo/family/rotated links agree.
  dto.courseGuestKey = derivePortalCourseGuestKey(ownerUid, studentId);

  if (snapshot) {
    // A6/A10 (sixth-pass 2026-12-07): grade was already published in the
    // snapshot but dropped here — pass it through; avatarUrl likewise
    // (http(s) only, re-checked server-side — a data URL never leaves
    // the server). Both are optional on old snapshots.
    const snapGrade = String((snapshot as any).student?.grade || '').trim();
    const snapAvatar = String((snapshot as any).student?.avatarUrl || '').trim();
    dto.student = {
      name: String(snapshot.student?.name || ''),
      ...(String((snapshot as any).student?.nameAr || '').trim()
        ? { nameAr: String((snapshot as any).student.nameAr).trim().slice(0, 200) }
        : {}),
      ...(String((snapshot as any).student?.nameEn || '').trim()
        ? { nameEn: String((snapshot as any).student.nameEn).trim().slice(0, 200) }
        : {}),
      groupName: String(snapshot.student?.groupName || ''),
      ...(snapGrade ? { grade: snapGrade } : {}),
      ...(sanitizePortalAvatarUrl(snapAvatar) ? { avatarUrl: sanitizePortalAvatarUrl(snapAvatar) } : {})
    };
    const att = snapshot.attendance || ({} as any);
    dto.attendance = {
      present: clampPortalCount(att.present),
      absent: clampPortalCount(att.absent),
      late: clampPortalCount(att.late),
      cancelled: clampPortalCount(att.cancelled),
      // A7 (sixth-pass 2026-12-07): attendance cap 10 → 20, matching the
      // publisher and the rules (attendance.last ≤ 20).
      last: Array.isArray(att.last)
        ? att.last.slice(0, 20).map((e: any) => ({
            date: String(e?.date || ''),
            ...(e?.title ? { title: String(e.title) } : {}),
            status:
              normStatusTok(e?.status) === 'absent' || normStatusTok(e?.status) === 'late' ? normStatusTok(e?.status) : 'present'
          }))
        : []
    };
    dto.nextLesson = snapshot.nextLesson
      ? {
          date: String(snapshot.nextLesson.date || ''),
          time: String(snapshot.nextLesson.time || ''),
          type: String(snapshot.nextLesson.type || ''),
          title: String(snapshot.nextLesson.title || '')
        }
      : null;
    // W2 (payment-due timing flag): pass the publisher's dueTiming /
    // cycleDue through. Old snapshots lack both fields — default to the
    // OLD behaviour so they render EXACTLY as today until republished:
    // timing 'on_completion', and due whenever an amount is actually
    // owed (amountDue > 0 and status neither 'paid' nor 'exempted').
    // Each field defaults independently: a snapshot that DOES carry
    // cycleDue is trusted verbatim (the publisher is the source of
    // truth); only its absence falls back to the derivation above.
    const dtoPaymentStatus = String(snapshot.payment?.status || 'pending');
    const rawAmountDue = Number(snapshot.payment?.amountDue);
    const dtoPaymentAmountDue =
      Number.isFinite(rawAmountDue) && rawAmountDue > 0 ? rawAmountDue : 0;
    const dtoPaymentDueTiming =
      normStatusTok(snapshot.payment?.dueTiming) === 'upfront' ? 'upfront' : 'on_completion';
    const dtoPaymentCycleDue =
      typeof snapshot.payment?.cycleDue === 'boolean'
        ? snapshot.payment.cycleDue
        : dtoPaymentAmountDue > 0 &&
          dtoPaymentStatus !== 'paid' &&
          dtoPaymentStatus !== 'exempted';
    dto.payment = {
      status: dtoPaymentStatus,
      amountDue: dtoPaymentAmountDue,
      dueTiming: dtoPaymentDueTiming,
      cycleDue: dtoPaymentCycleDue,
      // A3 (sixth-pass 2026-12-07): full cycle fee + paid-so-far, passed
      // through only when the snapshot carries a real cycle price.
      // cyclePaid may legitimately be 0 ("paid 0") — include it whenever
      // cycleTotal is present and finite.
      ...(Number.isFinite(Number((snapshot as any).payment?.cycleTotal)) &&
      Number((snapshot as any).payment?.cycleTotal) > 0 &&
      Number.isFinite(Number((snapshot as any).payment?.cyclePaid)) &&
      Number((snapshot as any).payment?.cyclePaid) >= 0
        ? {
            cycleTotal: Number((snapshot as any).payment.cycleTotal),
            cyclePaid: Number((snapshot as any).payment.cyclePaid),
            // Review19 #35: discount passes through so fee − discount
            // − paid = due adds up on the portal.
            ...(Number.isFinite(Number((snapshot as any).payment?.cycleDiscount)) &&
            Number((snapshot as any).payment?.cycleDiscount) > 0
              ? { cycleDiscount: Number((snapshot as any).payment.cycleDiscount) }
              : {})
          }
        : {})
    };
    dto.feedback =
      snapshot.feedback && typeof snapshot.feedback.text === 'string' && snapshot.feedback.text.trim()
        ? { text: String(snapshot.feedback.text) }
        : null;
    // F-P2-9: never invent "now" for a missing/invalid stamp — an old or
    // migrated snapshot without lastUpdatedAt keeps an empty stamp, and
    // the page treats it as stale so the ">48h" badge can appear.
    const stamp =
      typeof snapshot.lastUpdatedAt === 'string' ? snapshot.lastUpdatedAt.trim() : '';
    dto.lastUpdatedAt = stamp && !Number.isNaN(Date.parse(stamp)) ? stamp : '';

    // Redesign fields (all optional on old snapshots — sanitize defensively).
    const snapAny: any = snapshot as any;
    dto.cycle =
      snapAny.cycle && Number.isFinite(Number(snapAny.cycle.current)) && Number.isFinite(Number(snapAny.cycle.total)) && Number(snapAny.cycle.current) >= 1 && Number(snapAny.cycle.total) >= 1
        ? {
            current: clampPortalCount(snapAny.cycle.current),
            total: clampPortalCount(snapAny.cycle.total)
          }
        : null;
    const cleanGrades = (rows: any, cap: number) =>
      (Array.isArray(rows) ? rows : [])
        .slice(0, cap)
        .map((g: any) => ({
          date: String(g?.date || ''),
          ...(g?.title ? { title: String(g.title) } : {}),
          grade: Number(g?.grade)
        }))
        .filter((g: any) => g.date && Number.isFinite(g.grade) && g.grade >= 0 && g.grade <= 10);
    dto.dictationGrades = cleanGrades(snapAny.dictationGrades, 3);
    dto.examGrades = cleanGrades(snapAny.examGrades, 2);
    dto.homeworkGrades = cleanGrades(snapAny.homeworkGrades, 3);
    const LEVEL_VALUES = new Set(['needs_support', 'developing', 'good', 'very_good', 'excellent']);
    dto.level =
      snapAny.level && LEVEL_VALUES.has(String(snapAny.level.current || ''))
        ? {
            current: String(snapAny.level.current),
            date: String(snapAny.level.date || ''),
            trend: (Array.isArray(snapAny.level.trend) ? snapAny.level.trend : [])
              .slice(0, 4)
              .map((v: any) => Number(v))
              .filter((v: number) => Number.isFinite(v) && v >= 1 && v <= 5)
          }
        : null;
    dto.skills = (Array.isArray(snapAny.skills) ? snapAny.skills : [])
      .slice(0, 8)
      .map((s: any) => ({ key: String(s?.key || ''), value: Number(s?.value) }))
      .filter((s: any) => s.key && Number.isFinite(s.value) && s.value >= 0 && s.value <= 10);
    dto.taught =
      typeof snapAny.taught === 'string' && snapAny.taught.trim()
        ? String(snapAny.taught).slice(0, 2000)
        : null;
    const cleanLesson = (l: any) =>
      l && l.date
        ? {
            date: String(l.date || ''),
            time: String(l.time || ''),
            type: String(l.type || ''),
            title: String(l.title || '')
          }
        : null;
    // Abdo (2026-12-10): portal shows exactly one upcoming lesson.
    // (Snapshot keeps up to 3 for MCP; the portal DTO trims to 1.)
    // FIX165-G (09 P2): drop past entries first (stale snapshot), so
    // the following future lesson in the snapshot is shown instead.
    dto.nextLessons = pickUpcomingPortalNextLessons(
      (Array.isArray(snapAny.nextLessons) ? snapAny.nextLessons : [])
        .map(cleanLesson)
        .filter(Boolean) as NonNullable<ParentPortalDto['nextLessons']>,
      dto.nextLesson
    );
    dto.nextLesson = dto.nextLessons[0] || null;
    dto.lastPayment =
      snapAny.lastPayment && snapAny.lastPayment.date && Number.isFinite(Number(snapAny.lastPayment.amount)) && Number(snapAny.lastPayment.amount) >= 0
        ? { date: String(snapAny.lastPayment.date), amount: Number(snapAny.lastPayment.amount) }
        : null;
    // Payment history: same {date, amount} sanitization as lastPayment,
    // newest first, max 5. Old snapshots lack the field → empty array.
    // A8 (sixth-pass 2026-12-07): the partial marker passes through —
    // the DTO used to strip entries to {date, amount}, so a partial
    // payment was indistinguishable from a full one.
    dto.paymentHistory = (Array.isArray(snapAny.paymentHistory) ? snapAny.paymentHistory : [])
      .slice(0, 5)
      .map((p: any) => ({
        date: String(p?.date || ''),
        amount: Number(p?.amount),
        ...(normStatusTok(p?.status) === 'partial' ? { status: 'partial' as const } : normStatusTok(p?.status) === 'paid' ? { status: 'paid' as const } : {})
      }))
      .filter((p: any) => p.date && Number.isFinite(p.amount) && p.amount >= 0);
    // A2/A4/A5 (sixth-pass 2026-12-07): certificates, teacher-note
    // history and taught history — sanitized, capped like the snapshot,
    // absent on old snapshots.
    dto.certificates = (Array.isArray(snapAny.certificates) ? snapAny.certificates : [])
      .slice(0, 5)
      .map((c: any) => ({
        title: String(c?.title || ''),
        type: String(c?.type || ''),
        issueDate: String(c?.issueDate || '').slice(0, 10),
        ...(typeof c?.score === 'string' && c.score.trim() ? { score: String(c.score) } : {})
      }))
      .filter((c: any) => c.title || c.type);
    dto.feedbackHistory = (Array.isArray(snapAny.feedbackHistory) ? snapAny.feedbackHistory : [])
      .slice(0, 3)
      .map((f: any) => ({ date: String(f?.date || '').slice(0, 10), text: String(f?.text || '') }))
      .filter((f: any) => f.date && f.text.trim());
    dto.taughtHistory = (Array.isArray(snapAny.taughtHistory) ? snapAny.taughtHistory : [])
      .slice(0, 5)
      .map((h: any) => ({
        date: String(h?.date || '').slice(0, 10),
        ...(h?.title ? { title: String(h.title) } : {}),
        text: String(h?.text || '')
      }))
      .filter((h: any) => h.date && h.text.trim());
    dto.homeworkCompletion =
      snapAny.homeworkCompletion &&
      Number.isFinite(Number(snapAny.homeworkCompletion.done)) &&
      Number.isFinite(Number(snapAny.homeworkCompletion.total)) &&
      Number(snapAny.homeworkCompletion.total) >= 1 &&
      Number(snapAny.homeworkCompletion.done) >= 0 &&
      Number(snapAny.homeworkCompletion.done) <= Number(snapAny.homeworkCompletion.total)
        ? { done: Number(snapAny.homeworkCompletion.done), total: Number(snapAny.homeworkCompletion.total) }
        : null;
    // R1-2 (2026-12-06): the DTO used to carry only {date, title, url,
    // telegramUrl} — the per-provider mirror URLs were dropped here, so
    // the Server 1 / Server 2 / Grain buttons could never render in the
    // portal. The map now carries ALL SIX fields: url, grainUrl,
    // youtubeUrl, dailymotionUrl, dailymotionEmbedUrl, telegramUrl.
    // R1-28: cap 20 (was 5) — the portal page shows 5 + a show-all toggle.
    dto.recordings = (Array.isArray(snapAny.recordings) ? snapAny.recordings : [])
      .slice(0, 20)
      .map((r: any) => ({
        date: String(r?.date || ''),
        title: String(r?.title || ''),
        url: sanitizePortalHttpUrl(r?.url),
        grainUrl: sanitizePortalHttpUrl(r?.grainUrl),
        youtubeUrl: sanitizePortalHttpUrl(r?.youtubeUrl),
        dailymotionUrl: sanitizePortalHttpUrl(r?.dailymotionUrl),
        dailymotionEmbedUrl: sanitizePortalHttpUrl(r?.dailymotionEmbedUrl),
        telegramUrl: sanitizePortalHttpUrl(r?.telegramUrl),
        grainRecordingId: String(r?.grainRecordingId || '')
      }))
      // A legacy snapshot may carry a homework/material link as the
      // recording url (Jungen 5C Nov 13, 2026-12-09): drop entries with
      // no recording-host url and no provider mirror, and repair the
      // default url to YouTube-first when a mirror exists.
      .map((r: any) => {
        if (!isRecordingHostUrl(r.url)) {
          r.url = r.youtubeUrl || r.dailymotionUrl || r.telegramUrl || r.grainUrl || r.url;
        }
        return r;
      })
      .filter(
        (r: any) =>
          r.date &&
          r.title &&
          /^https?:\/\//i.test(r.url) &&
          (isRecordingHostUrl(r.url) || r.youtubeUrl || r.dailymotionUrl || r.telegramUrl)
      );

    // R1-13 (2026-12-06): resolve the CURRENT mirror state live at
    // request time, so a mirror the runner completed after the last
    // teacher publish still reaches parents on their next visit — no
    // manual "update all" needed. The snapshot URLs stay the fallback
    // when the live read fails or a recording has no mirror doc (the
    // overlay only rewrites entries with a live complete mirror).
    const liveMirrorIds = [
      ...new Set(
        (dto.recordings as any[])
          .map((r) => String(r.grainRecordingId || ''))
          .filter((id) => isSafeFirestoreDocId(id))
      )
    ];
    if (liveMirrorIds.length > 0) {
      try {
        const liveDb = getAuthoritativeFirestore();
        // S7-9: distinguish removed from missing — a removed
        // recording's stale snapshot provider links are withdrawn
        // below instead of standing until the next republish.
        const liveStates = await loadRecordingMirrorStates(liveMirrorIds, async (id) => {
          const mSnap = await liveDb.collection('recording_mirrors').doc(id).get();
          return mSnap.exists ? mSnap.data() : null;
        });
        const liveMirrors = new Map(
          [...liveStates.entries()]
            .filter(([, st]) => st.kind === 'mirror')
            .map(([id, st]) => [id, (st as { kind: 'mirror'; mirror: any }).mirror])
        );
        // YouTube is the portal primary/default server (2026-12-09),
        // whatever mirror_settings says; other servers stay options.
        const livePrimary: 'youtube' | 'dailymotion' = 'youtube';
        let livePlayerId: string | undefined;
        try {
          const sSnap = await liveDb.collection('mirror_settings').doc('provider').get();
          const settings = parseMirrorSettings(sSnap.exists ? sSnap.data() : null);
          livePlayerId = settings.dailymotionPlayerId || undefined;
        } catch {
          // Defaults stand — the overlay still applies the live mirrors.
        }
        for (const rec of dto.recordings as any[]) {
          const gid = String(rec.grainRecordingId || '');
          if (gid && liveStates.get(gid)?.kind === 'removed') {
            stripRemovedRecordingEntry(rec);
            continue;
          }
          const mirror = gid ? liveMirrors.get(gid) : undefined;
          if (!mirror) continue;
          const urls = getCompleteProviderUrls(mirror);
          const dm = getProviderMirror(mirror, 'dailymotion');
          const dmPrivateId =
            dm?.privateId ||
            (urls.dailymotion
              ? urls.dailymotion.split('/video/')[1]?.split(/[?#/]/)[0] || ''
              : '');
          rec.url = resolveRecordingUrlWithMirror({
            currentUrl: rec.url,
            grainRecordingUrl: rec.grainUrl,
            grainRecordingId: gid,
            mirrors: liveMirrors,
            primaryProvider: livePrimary
          });
          if (!isRecordingHostUrl(rec.url)) {
            rec.url = urls.youtube || urls.dailymotion || urls.telegram || rec.url;
          }
          rec.youtubeUrl = urls.youtube || '';
          rec.dailymotionUrl = urls.dailymotion || '';
          rec.telegramUrl = urls.telegram || '';
          rec.dailymotionEmbedUrl =
            dm && livePlayerId ? buildDailymotionEmbedUrl(livePlayerId, dmPrivateId) : '';
        }
        dto.recordings = (dto.recordings as any[]).filter((r) => r.url);
      } catch (err) {
        console.warn('Parent portal live-mirror overlay failed:', err);
      }
    }
    // The Grain id served its server-side purpose — never expose it.
    for (const rec of dto.recordings as any[]) delete rec.grainRecordingId;
  }

  // Homework rows: snapshot rows first (they carry the written text), keyed
  // by assignmentId so live data can enrich them; open (unlinked) rows stay
  // separate.
  const rowsByAssignmentId = new Map<string, ParentPortalHomeworkDtoRow>();
  const openRows: ParentPortalHomeworkDtoRow[] = [];
  for (const row of snapshot?.openHomework || []) {
    const dtoRow: ParentPortalHomeworkDtoRow = {
      assignmentId: row.assignmentId ? String(row.assignmentId) : null,
      // Empty title is deliberate when title == writtenText (deduped at
      // publish): the body carries the text once, no generic label.
      title: String(row.title || ''),
      writtenText: String(row.writtenText || ''),
      date: (row as any).date ? String((row as any).date) : null,
      deadline: row.deadline ? String(row.deadline) : null,
      done: row.done === true,
      upcoming: (row as any).upcoming === true && row.done !== true,
      grade: sanitizePortalGrade((row as any).grade),
      scorePercent: null,
      attempts: 0,
      completedAt: null,
      shortId: row.shortId ? String(row.shortId) : null
    };
    // FIX165-G (09 P3): snapshot rows are newest-first — keep the
    // FIRST (newest) row per assignment; overwriting kept the older
    // re-assignment's stale date/done/grade.
    if (dtoRow.assignmentId) {
      if (!rowsByAssignmentId.has(dtoRow.assignmentId)) {
        rowsByAssignmentId.set(dtoRow.assignmentId, dtoRow);
      }
    } else openRows.push(dtoRow);
  }

  // Live group assignments (45s-cached): enrich linked rows, add unlinked ones.
  const groupId = String(snapshot?.groupId || '');
  // Telegram (Server 3, 2026-12-06): the family's invite link for the
  // group's private channel. Read server-side from
  // telegram_channels/{groupId} (fallback: 'name:<slug>'); the DTO is
  // already per-token/per-child, so serving families[studentId] here
  // keeps the existing per-child visibility rule. Never logged.
  // NOTE: this builder receives the token's student id as its `studentId`
  // parameter (snapAny is scoped inside the snapshot block above), so
  // the lookup uses that parameter, not the snapshot doc.
  dto.telegramInviteLink = null;
  try {
    const tgStudentId = String(studentId || '');
    const tgGroupName = String(dto.student?.groupName || '');
    // Review23 round20: mirror telegram-mirror.py slugify_group_key
    // exactly — plain truncation missed the doc for >64-char slugs
    // (hash suffix) and Arabic-only names ('unnamed-<hash>').
    const tgRawSlug = tgGroupName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    const tgHash = crypto.createHash('sha256').update(tgGroupName, 'utf8').digest('hex').slice(0, 8);
    const tgSlug = !tgGroupName.trim()
      ? ''
      : tgRawSlug && tgRawSlug.length <= 64
        ? tgRawSlug
        : tgRawSlug
          ? `${tgRawSlug.slice(0, 55).replace(/-+$/, '')}-${tgHash}`
          : `unnamed-${tgHash}`;
    const tgKeys = groupId ? [groupId, `name:${tgSlug}`] : [`name:${tgSlug}`];
    for (const tgKey of tgKeys) {
      if (!tgKey || tgKey === 'name:' || !isSafeFirestoreDocId(tgKey)) continue; // #31
      const tgSnap = await getAuthoritativeFirestore().collection('telegram_channels').doc(tgKey).get();
      if (!tgSnap.exists) continue;
      // N9-F13: the slug key is a legacy fallback for channels created
      // before groupId docs existed. Once the groupId doc is FOUND, never
      // fall through to the slug — two groups can share a slug
      // (case/punctuation), and the slug doc could serve another group's
      // private channel link. The slug is tried only when no groupId is
      // known, or when the groupId doc is missing entirely.
      const isGroupIdDoc = groupId !== '' && tgKey === groupId;
      const tgData: any = tgSnap.data() || {};
      const tgLink = sanitizePortalHttpUrl(tgData?.families?.[tgStudentId]?.inviteLink);
      if (tgLink) { dto.telegramInviteLink = tgLink; break; }
      if (isGroupIdDoc) break;
    }
  } catch (err) {
    console.warn('Parent portal telegram invite lookup failed:', err);
    dto.telegramInviteLink = null;
  }
  const liveSeenAssignmentIds = new Set<string>();
  // Review19 #40: assignments first seen live (no snapshot row yet)
  // that are already locked/closed/deleted. If no completed
  // submission turns up below, their row is dropped before the cap —
  // a homework created and locked before the next snapshot publish
  // showed as undone with no link, crowded the newest-10 cap and
  // skewed the done/total ratio. Snapshot rows keep their history.
  const lockedNewAssignmentIds = new Set<string>();
  if (groupId) {
    let groupAssignments: any[] = [];
    try {
      groupAssignments = await listAssignmentsByGroup(ownerUid, groupId);
    } catch (err) {
      console.warn('Parent portal group-assignments lookup failed:', err);
      groupAssignments = [];
    }
    for (const a of groupAssignments) {
      const assignmentId = String(a?.id || '');
      if (!assignmentId) continue;
      liveSeenAssignmentIds.add(assignmentId);
      // S7-20: rostered assignment for other students only — skip it and
      // drop any snapshot row linked to it (its entry link would 403).
      if (!isLiveAssignmentVisibleToPortalStudent(a, studentId)) {
        rowsByAssignmentId.delete(assignmentId);
        continue;
      }
      const existing = rowsByAssignmentId.get(assignmentId);
      const title = String(a?.title || existing?.title || '');
      const deadline = a?.deadline
        ? String(a.deadline)
        : a?.dueDate
          ? String(a.dueDate)
          : existing?.deadline || null;
      const shortId = a?.shortId ? String(a.shortId) : existing?.shortId || null;
      // B7 — the linked recording (if the teacher set one) rides on the live
      // assignment, not on the snapshot row: copy it sanitized into the row
      // in BOTH branches below, so the portal can show "watch first, then solve".
      const linkedRecording = sanitizePortalLinkedRecording(a?.linkedRecording);
      if (existing) {
        existing.title = title;
        existing.deadline = deadline;
        // #40: a closed/deleted live assignment keeps its history row
        // but loses the entry link.
        existing.shortId = isPortalHomeworkRowStillVisible(a, studentId, ownerUid, groupId)
          ? shortId
          : null;
        if (linkedRecording) existing.linkedRecording = linkedRecording;
      } else {
        const stillVisible = isPortalHomeworkRowStillVisible(a, studentId, ownerUid, groupId);
        if (!stillVisible) lockedNewAssignmentIds.add(assignmentId);
        rowsByAssignmentId.set(assignmentId, {
          assignmentId,
          title,
          writtenText: String(a?.description || a?.instructions || ''),
          date: assignmentDatePart(a?.createdAt),
          deadline,
          done: false,
          upcoming: isLiveHomeworkUpcoming(a),
          grade: null,
          scorePercent: null,
          attempts: 0,
          completedAt: null,
          // Review16 #36: the new-row branch served the link
          // unconditionally — a closed/locked assignment showed a dead
          // homework link. Same visibility gate as the existing row.
          shortId: isPortalHomeworkRowStillVisible(a, studentId, ownerUid, groupId)
            ? shortId
            : null,
          ...(linkedRecording ? { linkedRecording } : {})
        });
      }
    }
  }

  // Review14 #40: snapshot rows the live group list did not cover
  // (older than newest 50, group moved, no group) get one live check
  // each before their shortId link is served; unverifiable rows keep
  // the written text but lose the link.
  await Promise.all(
    [...rowsByAssignmentId.entries()]
      .filter(([assignmentId, row]) => row.shortId && !liveSeenAssignmentIds.has(assignmentId))
      .map(async ([assignmentId, row]) => {
        let live: any = null;
        try {
          live = await getAuthoritativeAssignment(assignmentId);
        } catch {
          live = null;
        }
        if (!isPortalHomeworkRowStillVisible(live, studentId, ownerUid, groupId)) {
          row.shortId = null;
          delete row.linkedRecording;
        } else if (live?.shortId) {
          row.shortId = String(live.shortId);
        }
      })
  );

  // Live submissions (defense in depth: enforce token.ownerUid === submission.ownerUid).
  let submissions: any[] = [];
  try {
    // P2-14 (re-review 2026-12-01): pass the assignment ids + the oldest
    // assignment date so the lookup pages past the 100-doc owner-wide cap
    // instead of crowding out this student's newest attempt.
    const dtoAssignmentIds = [...rowsByAssignmentId.keys()];
    const dtoAssignmentDates = [...rowsByAssignmentId.values()]
      .map((r) => r.date)
      .filter((d): d is string => !!d)
      .sort();
    submissions = await listSubmissionsByStudentId(ownerUid, studentId, {
      assignmentIds: dtoAssignmentIds,
      sinceIso: dtoAssignmentDates[0] || undefined
    });
  } catch (err) {
    console.warn('Parent portal submissions lookup failed:', err);
    submissions = [];
  }
  for (const sub of submissions) {
    if (String(sub?.ownerUid || '') !== ownerUid) continue;
    const assignmentId = String(sub?.assignmentId || '');
    if (!assignmentId) continue;
    const row = rowsByAssignmentId.get(assignmentId);
    if (!row) continue; // submission for an assignment the parent never sees — skip
    // X-P1-8: a mid-solving save (status 'in_progress', completedAt '') is NOT
    // a finished homework — only an explicitly 'completed' submission counts
    // as done. Otherwise the parent portal shows "done ✅" for homework the
    // child only started.
    if (String(sub?.status || '') !== 'completed') continue;
    const rawScore =
      sub?.accuracyPercent !== undefined && sub?.accuracyPercent !== null
        ? Number(sub.accuracyPercent)
        : sub?.score !== undefined && sub?.score !== null
          ? Number(sub.score)
          : null;
    row.done = true;
    row.upcoming = false;
    row.attempts = Math.max(row.attempts, clampPortalCount(sub?.attemptNumber) || 1);
    const completedAt = sub?.completedAt ? String(sub.completedAt) : null;
    // X-P2-1: submissions arrive newest-first, but scorePercent was
    // overwritten on every iteration, so it ended up as the OLDEST attempt's
    // score (40% then 90% showed 40%). Latest attempt wins — same guard as
    // completedAt: only the newest completed submission sets the score.
    // P2-11 (re-review 2026-12-01): a scoreless newest attempt must NOT lock
    // the score to null — leave completedAt/scorePercent untouched so the
    // newest SCORED attempt below can still set them.
    if (completedAt && (!row.completedAt || completedAt > row.completedAt)) {
      if (rawScore !== null && Number.isFinite(rawScore)) {
        row.completedAt = completedAt;
        row.scorePercent = clampPortalPercent(rawScore);
      }
    } else if (!row.completedAt && !completedAt && row.scorePercent === null) {
      // Legacy completed submission with no completedAt: keep the first one
      // seen (newest-first order) so a score is shown at all.
      row.scorePercent = rawScore !== null ? clampPortalPercent(rawScore) : null;
    }
  }

  // Review19 #40: drop locked-before-snapshot rows that no completed
  // submission redeemed (see lockedNewAssignmentIds above).
  for (const assignmentId of lockedNewAssignmentIds) {
    const row = rowsByAssignmentId.get(assignmentId);
    if (row && !row.done) rowsByAssignmentId.delete(assignmentId);
  }

  // R1-18 (2026-12-06): newest first. Snapshot rows used to come first
  // (in snapshot order) with live unlinked assignments appended AFTER
  // them — so the newest homework (a live assignment not yet in any
  // snapshot) sat last, hidden behind "show all" until the next publish
  // moved it into the snapshot. Date desc, undated rows last.
  // S7-25: cap at the newest 10 — months of live assignments used to
  // pile up under "show all" and inflate the header done/total ratio.
  dto.homework = capPortalHomeworkRows([...rowsByAssignmentId.values(), ...openRows]);

  return dto;
}

/** Test hook: portal DTO builder (Review19 #40 locked-row drop). */
export const __buildParentPortalDtoForTesting = buildParentPortalDto;

async function resolveAuthoritativeAssignmentSnapshot(targetHw: any): Promise<any> {
  let setSnapshot = targetHw?.setSnapshot || {};
  const fallbackSetId = String(targetHw?.setId || setSnapshot?.id || '').trim();
  if (
    fallbackSetId &&
    (!Array.isArray(setSnapshot?.items) || setSnapshot.items.length === 0) &&
    (!Array.isArray(setSnapshot?.customExercises) || setSnapshot.customExercises.length === 0) &&
    (!Array.isArray(setSnapshot?.grammarContent?.exercises) || setSnapshot.grammarContent.exercises.length === 0)
  ) {
    try {
      // Assignment already references this set (teacher-assigned), so a
      // legacy set without explicit published still hydrates for its students.
      const hydratedSet = await getAuthoritativePublishedSet(fallbackSetId, { includeUnpublished: true });
      if (hydratedSet) setSnapshot = hydratedSet;
    } catch {
      // Keep existing empty snapshot fallback
    }
  }
  return setSnapshot;
}

// --- Server-side verb re-grading (P0-2) ---
// Verb questions used to pass the client's isCorrect straight through.
// The server now recomputes the expected conjugated form from the assignment's
// verb data (the verbSnapshot embedded in the assignment, or the built-in verb
// library) and the subject slot, and compares the student's answer to it.

type ServerVerbEntry = {
  id: string;
  infinitive: string;
  praesens: Record<string, string>;
  exampleGerman?: string;
  isSeparable?: boolean;
  separablePrefix?: string;
};

function normalizeGermanWordForMatch(value: string): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/^(der|die|das)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function verbEntryToServerVerb(entry: any): ServerVerbEntry | null {
  if (!entry || typeof entry !== 'object') return null;
  const praesens =
    entry.praesens && typeof entry.praesens === 'object'
      ? entry.praesens
      : entry.conjugation && typeof entry.conjugation === 'object'
        ? entry.conjugation
        : null;
  if (!praesens || typeof praesens.ich !== 'string') return null;
  const infinitive = String(entry.infinitive || entry.german || '').trim();
  if (!infinitive) return null;
  return {
    id: String(entry.id || entry.verbId || infinitive).trim(),
    infinitive,
    praesens,
    ...(typeof entry.exampleGerman === 'string' ? { exampleGerman: entry.exampleGerman } : {}),
    ...(typeof entry.isSeparable === 'boolean' ? { isSeparable: entry.isSeparable } : {}),
    ...(typeof entry.separablePrefix === 'string' ? { separablePrefix: entry.separablePrefix } : {})
  };
}

function resolveServerVerb(r: any, targetHw: any, setSnapshot: any): ServerVerbEntry | null {
  const verbId = String(r.verbId || r.itemId || '').trim();
  const infinitive = String(r.infinitive || '').trim();
  if (!verbId && !infinitive) return null;
  // 1. Assignment-embedded verb snapshot (covers custom verbs the teacher picked)
  const snapshotVerbs = Array.isArray(targetHw?.verbSnapshot) ? targetHw.verbSnapshot : [];
  for (const entry of snapshotVerbs) {
    const v = verbEntryToServerVerb(entry);
    if (!v) continue;
    if ((verbId && v.id === verbId) || (infinitive && v.infinitive.toLowerCase() === infinitive.toLowerCase())) {
      return v;
    }
  }
  // 2. Built-in verb library (2,200+ verbs with validated praesens forms)
  try {
    const libVerb =
      (verbId ? getVerbById(verbId) : undefined) || (infinitive ? getVerbByInfinitive(infinitive) : undefined);
    if (libVerb) {
      const v = verbEntryToServerVerb(libVerb);
      if (v) return v;
    }
  } catch {
    // Library lookup is pure data; never fail grading on it.
  }
  // 3. Set-snapshot items carrying conjugation data (custom set verbs)
  const items = Array.isArray(setSnapshot?.items) ? setSnapshot.items : [];
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const itemId = String(item.id || '').trim();
    const itemGerman = String(item.german || '').trim();
    if (
      (verbId && itemId === verbId) ||
      (infinitive && itemGerman.toLowerCase() === infinitive.toLowerCase())
    ) {
      const v = verbEntryToServerVerb(item);
      if (v) return v;
    }
  }
  return null;
}

const VERB_PRONOUN_SLOT_BY_BARE_LABEL: Record<string, string> = {
  ich: 'ich',
  du: 'du',
  er: 'er_sie_es',
  es: 'er_sie_es',
  wir: 'wir',
  ihr: 'ihr',
  Sie: 'sie_Sie'
};

function resolveVerbSubjectSlot(r: any): string | null {
  const subjectRaw = String(r.subject || '').trim();
  if (subjectRaw) {
    const byDisplay = SUBJECT_PROMPTS.find((p: any) => p.displayLabel === subjectRaw);
    if (byDisplay) return byDisplay.slot;
    // labelDe is ambiguous for 'sie' (she/they share it), so only use it when
    // exactly one prompt carries that label.
    const byLabel = SUBJECT_PROMPTS.filter((p: any) => p.labelDe === subjectRaw);
    if (byLabel.length === 1) return byLabel[0].slot;
    const bare = VERB_PRONOUN_SLOT_BY_BARE_LABEL[subjectRaw];
    if (bare) return bare;
  }
  // Fall back to the first word of germanWord ("ich spielt" -> labelDe "ich")
  const germanWord = String(r.germanWord || '').trim();
  if (germanWord) {
    const firstToken = germanWord.split(/\s+/)[0] || '';
    const byLabel = SUBJECT_PROMPTS.filter((p: any) => p.labelDe === firstToken);
    if (byLabel.length === 1) return byLabel[0].slot;
    const bare = VERB_PRONOUN_SLOT_BY_BARE_LABEL[firstToken];
    if (bare) return bare;
  }
  return null;
}

function gradeVerbResponse(
  r: any,
  verb: ServerVerbEntry,
  studentAns: string
): { ok: boolean; isCorrect?: boolean; error?: string } {
  const qType = String(r.questionType || r.type || '');
  const normalizedAns = studentAns.trim().toLowerCase();
  if (qType === 'verb_sentence') {
    if (!verb.exampleGerman || !verb.exampleGerman.trim()) {
      return { ok: false, error: 'Verb sentence question cannot be re-graded: no example sentence on the server' };
    }
    const exercise = buildVerbSentenceGapExercise(
      {
        ...verb,
        arabic: '',
        exampleArabic: '',
        level: 'A1',
        classifications: [],
        isReflexive: false,
        topics: [],
        meta: {}
      } as any
    );
    return {
      ok: true,
      isCorrect: normalizedAns === String(exercise.correctAnswer).trim().toLowerCase()
    };
  }
  // verb_conjugation (default for verb questions)
  const slot = resolveVerbSubjectSlot(r);
  if (!slot) {
    return { ok: false, error: 'Unknown verb subject: the conjugated form cannot be verified' };
  }
  const expected = resolveVerbPraesensForm(verb as any, slot as any);
  if (!expected) {
    return { ok: false, error: 'Unknown verb form for this subject' };
  }
  return { ok: true, isCorrect: normalizedAns === String(expected).trim().toLowerCase() };
}

// Derives the expected answer for a vocabulary question from the server's set
// item and the question type. Returns undefined when the type cannot be
// re-graded from set data (true_false needs the shown pairing's truth value;
// syllables need the tile assembly) — callers must then NOT guess.
function deriveExpectedVocabAnswer(itemMatch: any, type: string, expectedField: any): string | undefined {
  const t = String(type || '').toLowerCase();
  const field = String(expectedField || '');
  if (t.includes('article') || t.includes('der_die_das') || t === 'article_quiz' || field === 'article') {
    const explicitArticle = typeof itemMatch.article === 'string' ? itemMatch.article.trim() : '';
    const extractedMatch =
      !explicitArticle && typeof itemMatch.german === 'string'
        ? itemMatch.german.trim().match(/^(der|die|das)\s+/i)
        : null;
    return explicitArticle || (extractedMatch ? extractedMatch[1].toLowerCase() : undefined);
  }
  if (t.includes('missing') || field === 'missingLetterWord') {
    return itemMatch.missingLetterWord || itemMatch.german;
  }
  if (t.includes('sentence') || t.includes('order') || field === 'exampleSentenceGerman') {
    return (
      itemMatch.exampleSentenceGerman ||
      (Array.isArray(itemMatch.sentence4Elements) ? itemMatch.sentence4Elements.join(' ') : itemMatch.german)
    );
  }
  if (t === 'mc_de_ar' || t.includes('arabic') || field === 'arabic') {
    return itemMatch.arabic;
  }
  if (t === 'listen_choose') {
    return itemMatch.german && itemMatch.arabic ? `${itemMatch.german} — (${itemMatch.arabic})` : undefined;
  }
  if (
    t === 'choice_2' ||
    t === 'choice_all' ||
    t === 'mc_ar_de' ||
    t === 'full_word' ||
    t.includes('german') ||
    t.includes('vocab') ||
    t.includes('translation') ||
    field === 'german'
  ) {
    return itemMatch.german;
  }
  return undefined;
}

// Computes the server-side reward fields from verified responses only.
// The gold feature was removed from the UI, but the teacher report still shows
// "points" per submission; the server awards a flat 10 points per verified
// correct answer and the longest verified correct streak, so a forged client
// value can never inflate them.
function computeServerRewards(verifiedResponses: any[]): {
  goldEarned: number;
  xpEarned: number;
  maxStreak: number;
  correctCount: number;
} {
  let correctCount = 0;
  let maxStreak = 0;
  let run = 0;
  for (const r of verifiedResponses) {
    if (r && r.isCorrect) {
      correctCount += 1;
      run += 1;
      if (run > maxStreak) maxStreak = run;
    } else {
      run = 0;
    }
  }
  return { goldEarned: correctCount * 10, xpEarned: correctCount * 10, maxStreak, correctCount };
}

// S7-33: a completed (incl. early-finish/time-up) submission is scored
// against the assignment's expected question total, never just the answered
// count (1 correct of 40 answered-1 used to read 100%). The client's
// declared total is only a fallback when the assignment carries no total;
// it can lower the percentage, never raise it above the expected total.
export function resolveHomeworkScoreDenominator(
  targetHw: any,
  answeredCount: number,
  clientTotalQuestions: unknown,
  isInProgress: boolean
): number {
  const answered = Math.max(0, Math.floor(Number(answeredCount) || 0));
  const expected = Math.max(
    Math.floor(Number(targetHw?.targetQuestionCount) || 0),
    Math.floor(Number(targetHw?.questionCount) || 0)
  );
  const clientTotal = Math.max(0, Math.floor(Number(clientTotalQuestions) || 0));
  if (isInProgress) return Math.max(answered, expected, clientTotal);
  if (expected > 0) return Math.max(answered, expected);
  return Math.max(answered, clientTotal);
}
export const __resolveHomeworkScoreDenominatorForTesting = resolveHomeworkScoreDenominator;

// S7-28: derive the missing letter(s) from the set item + the indices the
// player now records. Legacy in-flight checkpoints have no missingIndex for
// missing_letter: that answer is unverifiable (client value kept, flagged
// serverVerified:false) rather than systematically marked wrong.
// missing_two_letters legacy correct answers record the full word, so the
// full word / word-only / derived letters are all accepted there.
function deriveMissingLetterAcceptedAnswers(
  itemMatch: any,
  r: any,
  type: string
): { verifiable: boolean; accepted: string[] } {
  const german = String(itemMatch?.german || '').trim();
  const wordOnly = german.replace(/^(der|die|das)\s+/i, '').trim();
  const norm = (v: string) => v.trim().toLowerCase();
  if (type.includes('missing_two')) {
    const indices = Array.isArray(r?.missingIndices)
      ? r.missingIndices.filter((i: any) => Number.isInteger(i) && i >= 0 && i < wordOnly.length)
      : [];
    const letters = indices.map((i: number) => wordOnly[i]).join('');
    // Team31: no valid indices = unverifiable, exactly like
    // missing_letter. The old code still accepted the full word as
    // server-verified, so deleting the indices bypassed the
    // index-less claimed-correct cap (Review18 #6) via missing_two.
    if (!german || indices.length === 0) return { verifiable: false, accepted: [] };
    return { verifiable: true, accepted: [letters, german, wordOnly].filter(Boolean).map(norm) };
  }
  const idx = r?.missingIndex;
  if (Number.isInteger(idx) && idx >= 0 && idx < wordOnly.length) {
    return { verifiable: true, accepted: [norm(wordOnly[idx])] };
  }
  return { verifiable: false, accepted: [] };
}

/** Review13 #14: hard cap on answers per submission (real homework << this). */
export const MAX_HOMEWORK_RESPONSES = 1000;

const RESPONSE_STRING_FIELDS: Record<string, number> = {
  questionId: 200, questionType: 100, type: 100, mode: 100, germanWord: 500,
  promptText: 2000, studentAnswer: 2000, selectedAnswer: 2000, answer: 2000,
  submittedAnswer: 2000, text: 2000, correctAnswer: 2000, verbId: 200,
  infinitive: 200, subject: 100, sentence: 2000, exerciseId: 200, itemId: 200,
  expectedField: 100, grammarType: 100, explanation: 2000, id: 200
};

/**
 * Review13 #12: stored responses are allowlisted + length-capped — a
 * client field can no longer bloat the submission doc toward 900KB.
 */
export function sanitizeHomeworkResponse(r: any): any {
  if (!r || typeof r !== 'object') return r;
  const out: Record<string, any> = {};
  for (const [field, cap] of Object.entries(RESPONSE_STRING_FIELDS)) {
    if (typeof r[field] === 'string') out[field] = r[field].slice(0, cap);
  }
  if (typeof r.isCorrect === 'boolean') out.isCorrect = r.isCorrect;
  if (typeof r.isVerbQuestion === 'boolean') out.isVerbQuestion = r.isVerbQuestion;
  if (typeof r.serverVerified === 'boolean') out.serverVerified = r.serverVerified;
  if (typeof r.clientIsCorrect === 'boolean') out.clientIsCorrect = r.clientIsCorrect;
  if (Number.isFinite(r.timeSpentSeconds)) out.timeSpentSeconds = Math.max(0, Math.min(14400, Number(r.timeSpentSeconds)));
  if (Number.isInteger(r.missingIndex)) out.missingIndex = r.missingIndex;
  if (Array.isArray(r.missingIndices)) {
    out.missingIndices = r.missingIndices.filter((i: any) => Number.isInteger(i)).slice(0, 20);
  }
  return out;
}

/** Review13 #12: gamification snapshot allowlist (no arbitrary blob). */
export function sanitizeGamificationSnapshot(value: any): any | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const out: Record<string, any> = {};
  for (const f of ['points', 'streak', 'maxStreak', 'timeRemainingSeconds', 'initialTimerSeconds', 'freezeRemainingSeconds', 'slowMotionRemainingSeconds', 'slowMotionTickParity']) {
    if (Number.isFinite(value[f])) out[f] = Math.max(-100000, Math.min(100000, Number(value[f])));
  }
  for (const f of ['doublePointsActive', 'pendingBonusRound']) {
    if (typeof value[f] === 'boolean') out[f] = value[f];
  }
  for (const f of ['processedQuestionIds', 'appliedBonusRoundIds']) {
    if (Array.isArray(value[f])) out[f] = value[f].filter((v: any) => typeof v === 'string').map((v: string) => v.slice(0, 200)).slice(0, 500);
  }
  if (Array.isArray(value.bonusHistory)) {
    out.bonusHistory = value.bonusHistory.slice(0, 50).map((entry: any) => {
      if (!entry || typeof entry !== 'object') return {};
      const clean: Record<string, any> = {};
      for (const [k, v] of Object.entries(entry)) {
        if (typeof v === 'string') clean[k] = v.slice(0, 200);
        else if (Number.isFinite(v)) clean[k] = Number(v);
      }
      return clean;
    });
  }
  return out;
}

/**
 * Review13 #12/#13: client submission fields are allowlisted and
 * timestamps clamped — arbitrary fields (up to ~900KB) and year-2999
 * completedAt can no longer be stored.
 */
/**
 * Review16 #39: client timestamps were only clamped against the FUTURE,
 * so a submission could be backdated to before the assignment existed
 * (falsifying lateness/history). Floor them at the assignment's
 * creation time when known; the routes also stamp serverReceivedAt
 * (server clock) so receipt time is never client-claimed. A backdate
 * inside [assignmentCreatedAt, now] (offline completion synced later)
 * remains possible by design — serverReceivedAt is the audit truth.
 */
export function clampClientTimestampToAssignment(
  value: unknown,
  assignmentCreatedAt: unknown,
  nowMs: number = Date.now()
): string {
  const clamped = clampClientTimestamp(value, nowMs);
  const floorMs = typeof assignmentCreatedAt === 'string' ? Date.parse(assignmentCreatedAt) : NaN;
  if (!Number.isFinite(floorMs) || floorMs > nowMs) return clamped;
  return new Date(Math.max(Date.parse(clamped), floorMs)).toISOString();
}

export function pickClientSubmissionFields(body: any, isInProgress: boolean, targetHw?: any): Record<string, any> {
  const nowIso = new Date().toISOString();
  const gamification = sanitizeGamificationSnapshot(body?.gamification);
  const startedAt = body?.startedAt ? clampClientTimestampToAssignment(body.startedAt, targetHw?.createdAt) : nowIso;
  const completedAt = isInProgress ? '' : body?.completedAt ? clampClientTimestampToAssignment(body.completedAt, targetHw?.createdAt) : nowIso;
  // Team31: each timestamp was clamped independently, so a future
  // startedAt + past completedAt stored start AFTER completion.
  const orderedStartedAt =
    completedAt && Date.parse(startedAt) > Date.parse(completedAt) ? completedAt : startedAt;
  return {
    ...(typeof body?.id === 'string' && body.id.trim() ? { id: body.id.trim().slice(0, 200) } : {}),
    ...(typeof body?.assignmentId === 'string' ? { assignmentId: body.assignmentId.slice(0, 200) } : {}),
    ...(typeof body?.assignmentTitle === 'string' ? { assignmentTitle: body.assignmentTitle.slice(0, 300) } : {}),
    ...(typeof body?.groupName === 'string' ? { groupName: body.groupName.slice(0, 200) } : {}),
    ...(typeof body?.attemptSecret === 'string' && body.attemptSecret.trim()
      ? { attemptSecret: body.attemptSecret.trim().slice(0, 120) }
      : {}),
    startedAt: orderedStartedAt,
    completedAt,
    updatedAt: nowIso,
    timeSpentSeconds: Number.isFinite(body?.timeSpentSeconds)
      ? Math.max(0, Math.min(14400, Math.round(Number(body.timeSpentSeconds))))
      : 0,
    completedStudyPhase: Boolean(body?.completedStudyPhase),
    ...(gamification ? { gamification } : {})
  };
}

/** Review13 #13: future client timestamps clamp to server time. */
export function clampClientTimestamp(value: unknown, nowMs: number = Date.now()): string {
  const ms = typeof value === 'string' ? Date.parse(value) : NaN;
  if (!Number.isFinite(ms)) return new Date(nowMs).toISOString();
  // 5-minute clock-skew allowance, then clamp (year-2999 poison).
  return new Date(Math.min(ms, nowMs + 5 * 60 * 1000)).toISOString();
}

async function gradeServerHomeworkResponses(
  targetHw: any,
  responses: any[],
  options?: { requireKnownQuestion?: boolean }
): Promise<{ valid: boolean; status?: number; error?: string; verifiedResponses: any[] }> {
  // Review13 #14: cap before any grading work (quadratic blow-up guard).
  if (Array.isArray(responses) && responses.length > MAX_HOMEWORK_RESPONSES) {
    return { valid: false, status: 413, error: 'Too many answers in submission', verifiedResponses: [] };
  }
  const setSnapshot = await resolveAuthoritativeAssignmentSnapshot(targetHw);
  const serverCustomExercises = Array.isArray(setSnapshot?.customExercises) ? setSnapshot.customExercises : [];
  const serverGrammarExercises = Array.isArray(setSnapshot?.grammarContent?.exercises)
    ? setSnapshot.grammarContent.exercises
    : [];
  const allExercises = [...serverGrammarExercises, ...serverCustomExercises].filter(
    (ex: any) => ex && typeof ex === 'object' && ex.id !== undefined && ex.id !== null
  );
  const selectedGrammarIds = Array.isArray(targetHw?.selectedGrammarExerciseIds)
    ? targetHw.selectedGrammarExerciseIds.map((id: any) => String(id).trim()).filter(Boolean)
    : [];
  // Review13 #42: fail CLOSED — a selection matching nothing means
  // nothing is gradeable, not everything.
  const allowedExerciseIds = selectedGrammarIds.length > 0 ? new Set(selectedGrammarIds) : null;

  const serverItems = Array.isArray(setSnapshot?.items) ? setSnapshot.items : [];
  const selectedItemIds = Array.isArray(targetHw?.selectedItemIds)
    ? targetHw.selectedItemIds.map((id: any) => String(id).trim()).filter(Boolean)
    : [];
  const allowedItemIds = selectedItemIds.length > 0 ? new Set(selectedItemIds) : null;

  const selectedVerbIds = Array.isArray(targetHw?.selectedVerbIds)
    ? targetHw.selectedVerbIds.map((id: any) => String(id).trim()).filter(Boolean)
    : [];
  const snapshotVerbIds = Array.isArray(targetHw?.verbSnapshot)
    ? targetHw.verbSnapshot.map((v: any) => String(v?.id || '').trim()).filter(Boolean)
    : [];
  const allowedVerbIds =
    selectedVerbIds.length > 0 || snapshotVerbIds.length > 0
      ? new Set([...selectedVerbIds, ...snapshotVerbIds])
      : null;

  // Review13 #11: verified answers from a content source the teacher
  // never assigned must not count (vocab-only homework + 20 easy verb
  // conjugations from the library = 20/20). Sources: grammar exercises,
  // verbs, vocab items. Legacy assignments without questionTypes keep
  // the old behaviour (nothing to check against).
  const listedQuestionTypes = Array.isArray(targetHw?.questionTypes)
    ? targetHw.questionTypes.map((t: any) => String(t).trim().toLowerCase()).filter(Boolean)
    : [];
  const VOCAB_QUESTION_TYPES = [
    'true_false', 'choice_2', 'choice_all', 'syllables', 'missing_letter',
    'missing_two_letters', 'full_word', 'mc_de_ar', 'listen_choose',
    'mc_ar_de', 'article_quiz'
  ];
  const grammarAssigned =
    listedQuestionTypes.length === 0 ||
    listedQuestionTypes.includes('grammar_exercise') ||
    selectedGrammarIds.length > 0;
  const verbAssigned =
    listedQuestionTypes.length === 0 ||
    listedQuestionTypes.includes('verb_conjugation') ||
    listedQuestionTypes.includes('verb_sentence') ||
    selectedVerbIds.length > 0 ||
    snapshotVerbIds.length > 0;
  const vocabAssigned =
    listedQuestionTypes.length === 0 ||
    listedQuestionTypes.some((t: string) => VOCAB_QUESTION_TYPES.includes(t)) ||
    selectedItemIds.length > 0;
  const unassignedType = (): { valid: false; status: number; error: string; verifiedResponses: any[] } => ({
    valid: false,
    status: 400,
    error: 'Question type was not assigned in this homework',
    verifiedResponses: []
  });

  // Review13 #14: indexed lookups — grading was O(answers x items).
  const exerciseById = new Map<string, any>();
  for (const ex of allExercises) {
    const idStr = String(ex.id).trim();
    if (idStr && !exerciseById.has(idStr)) exerciseById.set(idStr, ex);
  }
  const itemById = new Map<string, any>();
  const itemByWord = new Map<string, any>();
  for (const it of serverItems) {
    if (!it || typeof it !== 'object') continue;
    const idStr = String(it.id ?? '').trim();
    if (idStr && !itemById.has(idStr)) itemById.set(idStr, it);
    const word = normalizeGermanWordForMatch(String(it.german || ''));
    if (word && !itemByWord.has(word)) itemByWord.set(word, it);
  }
  const findExerciseMatch = (r: any): any | undefined => {
    const exId = r.exerciseId !== undefined && r.exerciseId !== null ? String(r.exerciseId).trim() : '';
    const itId = r.itemId !== undefined && r.itemId !== null ? String(r.itemId).trim() : '';
    const qId = r.questionId !== undefined && r.questionId !== null ? String(r.questionId).trim() : '';
    const fallbackId = r.id !== undefined && r.id !== null ? String(r.id).trim() : '';
    if (exId && exerciseById.has(exId)) return exerciseById.get(exId);
    if (itId && exerciseById.has(itId)) return exerciseById.get(itId);
    if (qId) {
      if (exerciseById.has(qId)) return exerciseById.get(qId);
      if (qId.startsWith('gram_')) {
        const rest = qId.slice('gram_'.length);
        if (exerciseById.has(rest)) return exerciseById.get(rest);
        // gram_<id>_<suffix>: longest known id that prefixes rest.
        let best: any;
        for (const [idStr, ex] of exerciseById) {
          if (rest.startsWith(`${idStr}_`) && (!best || idStr.length > String(best.id).trim().length)) best = ex;
        }
        if (best) return best;
      }
    }
    if (fallbackId) {
      if (exerciseById.has(fallbackId)) return exerciseById.get(fallbackId);
      if (fallbackId.startsWith('gram_')) return exerciseById.get(fallbackId.slice('gram_'.length));
    }
    return undefined;
  };

  // S7-31 + tenth review #6: dedupe on the CANONICAL question identity
  // grading itself resolves — never on the client-chosen questionId.
  // The old code deduped by questionId when present and only used the
  // content identity when it was absent, so repeating one known-correct
  // answer with fabricated rotating questionIds scored N/N = 100%.
  // Identity = server-resolved exercise/item/verb + canonical answer,
  // plus only the dimensions grading itself uses to derive a DIFFERENT
  // expected answer: the answer-field category for item/verb questions
  // (type synonyms like choice_2/mc_ar_de/full_word all derive the same
  // expected german answer, so they are ONE question) and the verb
  // subject slot (verb_conjugation only).
  // Review12 #3: client-chosen type/letter indices must never mint a
  // fresh identity where grading ignores them. Exercise grading reads
  // only correctAnswer (type/category/missing indices are ignored), so
  // an exercise identity is exercise + canonical answer ONLY — rotating
  // article/missing/sentence/... types (with rotating indices) used to
  // count one known answer many times. Missing-letter indices are
  // client-chosen and missing_two grading accepts the full word for ANY
  // indices, so indices are dropped for items too: rotating them with
  // the known word scored 40/40. Distinct items, distinct answer-field
  // stages and distinct verb subjects still count separately.
  const answerCategoryOf = (r: any): string => {
    // Review19 #12: the category must mirror the fields GRADING reads,
    // in grading's precedence — vocab grading reads `type` first
    // (then questionType, then mode) and ignores expectedField for
    // canonical vocab types, while this used to read questionType
    // first and always honour expectedField. Rotating the ignored
    // questionType/expectedField spellings (article/missing/arabic/
    // listen/syllables/true_false/...) around one fixed type minted a
    // fresh dedupe identity per spelling, so one known correct word
    // filled a whole stage.
    // Verb branch precedence is questionType-first (gradeVerbResponse
    // and isVerbQ both read questionType || type, exact spelling).
    const verbType = String(r.questionType || r.type || '');
    // Review14 #33: gradeVerbResponse checks verb_sentence FIRST, so
    // the category must too — toggling isVerbQuestion on a sentence
    // probe minted a parallel verb_conjugation bucket (per subject!)
    // for the same sentence answer key.
    if (verbType === 'verb_sentence') return 'verb_sentence';
    if (r.isVerbQuestion || verbType === 'verb_conjugation') return 'verb_conjugation';
    const t = String(r.type || r.questionType || r.mode || '').trim().toLowerCase();
    const field = VOCAB_QUESTION_TYPES.includes(t)
      ? ''
      : String(r.expectedField || '').trim();
    // Order mirrors grading: syllables first, then the missing-letter
    // branch, then deriveExpectedVocabAnswer's article/sentence/
    // arabic/listen chain.
    if (t === 'syllables') return 'syllables';
    if (t.includes('missing') || field === 'missingLetterWord') return 'missing';
    if (t.includes('article') || t.includes('der_die_das') || t === 'article_quiz' || field === 'article') return 'article';
    if (t.includes('sentence') || t.includes('order') || field === 'exampleSentenceGerman') return 'sentence';
    if (t === 'mc_de_ar' || t.includes('arabic') || field === 'arabic') return 'arabic';
    if (t === 'listen_choose') return 'listen';
    if (t === 'true_false') return 'true_false';
    return 'german';
  };
  // Review16 #35: two DIFFERENT accepted answers to the same grammar
  // exercise (correctAnswer + an acceptedAnswers variant) minted two
  // identities and both counted correct. Any answer grading accepts
  // collapses to one identity; a genuinely different (wrong) answer
  // still counts as a repeat attempt.
  const exerciseAnswerIdentity = (r: any, exercise: any): string => {
    const raw = String(
      r.selectedAnswer ?? r.studentAnswer ?? r.answer ?? r.submittedAnswer ?? r.text ?? ''
    );
    if (exercise.correctAnswer === undefined || exercise.correctAnswer === null) {
      return raw.trim().toLowerCase().replace(/\s+/g, ' ');
    }
    const accepted = evaluateNormalizedGrammarAnswer(raw, {
      correctAnswer: String(exercise.correctAnswer),
      acceptedAnswers: Array.isArray(exercise.acceptedAnswers)
        ? exercise.acceptedAnswers.map(String)
        : undefined
    });
    return accepted ? '__accepted_correct__' : normalizeGermanGrammarAnswer(raw);
  };
  const seenCanonicalIdentities = new Set<string>();
  const seenQuestionIds = new Set<string>();
  // Review17 #8: canonical question key WITHOUT the answer, per kept
  // response — the correct-count cap below uses it so different
  // accepted forms of the same answer cannot each count.
  const canonicalQuestionKeyByResponse = new WeakMap<object, { questionKey: string; base: string; category: string }>();
  const dedupedResponses = (Array.isArray(responses) ? responses : []).filter((r: any) => {
    if (!r || typeof r !== 'object') return true;
    // Same client questionId twice is the same question (S7-31, first
    // wins) — but a fresh questionId no longer buys a fresh count:
    // the canonical identity below decides regardless of questionId.
    const qid = String(r.questionId || '').trim();
    if (qid) {
      if (seenQuestionIds.has(qid)) return false;
      seenQuestionIds.add(qid);
    }
    const category = answerCategoryOf(r);
    const exercise = findExerciseMatch(r);
    let base = '';
    if (exercise) {
      base = `ex:${String(exercise.id).trim()}`;
    } else if (category === 'verb_conjugation' || category === 'verb_sentence') {
      const verb = resolveServerVerb(r, targetHw, setSnapshot);
      base = `verb:${verb ? verb.id : String(r.verbId || r.itemId || r.infinitive || '').trim().toLowerCase()}`;
    } else {
      const byId = r.itemId ? itemById.get(String(r.itemId).trim()) : undefined;
      const wanted = r.germanWord ? normalizeGermanWordForMatch(r.germanWord) : '';
      const item = byId || (wanted ? itemByWord.get(wanted) : undefined);
      base = item
        ? `item:${String(item.id).trim()}`
        : `raw:${String(r.exerciseId || r.itemId || r.verbId || r.id || '').trim()}:${wanted}`;
    }
    const questionKey = [
      base,
      // Exercise grading ignores the claimed type entirely (see above).
      exercise ? '' : category,
      // Missing indices themselves never key identity (rotation), but
      // an indexed (server-verifiable) missing answer and a legacy
      // no-index (unverifiable) one are different grading paths, so
      // they stay distinct — at most one extra identity, never N.
      !exercise && category === 'missing'
        ? Number.isInteger(r.missingIndex) ||
          (Array.isArray(r.missingIndices) && r.missingIndices.length > 0)
          ? 'indexed'
          : 'legacy'
        : '',
      !exercise && category === 'verb_conjugation' ? resolveVerbSubjectSlot(r) || '' : ''
    ].join(':');
    const identity = [
      questionKey,
      // Same canonical question with a DIFFERENT answer is a legit
      // repeat attempt and counts; repeating the same (correct) answer
      // is the forgery and counts once. Case/space variants collapse.
      // Review 2026-12-15 P1-2: canonicalize with the SAME function
      // grading uses. Grammar grading strips trailing punctuation and
      // unifies typographic quotes/dashes (normalizeGermanGrammarAnswer),
      // so "bin" / "bin." / "bin!" are one correct answer — the old
      // trim/lowercase identity counted them as three distinct correct
      // answers (100% from one known answer). Verb/item grading does
      // NOT strip punctuation, so non-exercise answers keep the plain
      // identity (a punctuation variant there is a different, usually
      // wrong, attempt).
      exercise
        ? exerciseAnswerIdentity(r, exercise)
        : String(r.selectedAnswer ?? r.studentAnswer ?? r.answer ?? r.submittedAnswer ?? r.text ?? '')
            .trim()
            .toLowerCase()
            .replace(/\s+/g, ' ')
    ].join(':');
    // No identity at all: nothing to dedup on, but also nothing the
    // server can verify — requireKnownQuestion rejects these below.
    if (!identity.replace(/[:]/g, '').replace(/^(ex|verb|item|raw|german)+/, '')) return true;
    if (seenCanonicalIdentities.has(identity)) return false;
    seenCanonicalIdentities.add(identity);
    canonicalQuestionKeyByResponse.set(r, { questionKey, base, category: exercise ? '' : category });
    return true;
  });
  const stageCount = Array.isArray(targetHw?.questionTypes) && targetHw.questionTypes.length > 0
    ? new Set(targetHw.questionTypes).size : 7;
  const plausibleCap = Math.max(
    Math.floor(Number(targetHw?.targetQuestionCount) || 0),
    Math.floor(Number(targetHw?.questionCount) || 0),
    serverItems.length * (Math.max(1, stageCount) + 6) +
      (Array.isArray(targetHw?.verbSnapshot) ? targetHw.verbSnapshot.length * 6 : 0) +
      allExercises.length
  );
  const cappedResponses = plausibleCap > 0 ? dedupedResponses.slice(0, plausibleCap) : dedupedResponses;

  const verifiedResponses: any[] = [];
  // Review18 #5: the per-stage verified-correct cap below must key on
  // the stage GRADING actually used, never on a client-chosen type
  // spelling. Grading reads r.type first while the cap read
  // r.questionType first, so type='article_quiz' +
  // questionType='full_word' graded the easy article answer but
  // consumed the full_word stage count (and a whitespace-padded
  // ' full_word' escaped the canonical-type expectedField guard
  // while the cap trimmed it back to full_word). Record the canonical
  // stage per graded response and cap on that.
  const canonicalStageByResponse = new WeakMap<object, string>();
  for (const r of cappedResponses) {
    if (!r || typeof r !== 'object') {
      verifiedResponses.push(r);
      continue;
    }
    const targetQId = r.exerciseId || r.questionId || r.itemId || r.id;
    const qType = String(r.questionType || r.type || '');
    const isVerbQ = Boolean(r.isVerbQuestion || qType === 'verb_conjugation' || qType === 'verb_sentence');

    const matchedExercise = findExerciseMatch(r);
    if (matchedExercise && !grammarAssigned) return unassignedType();
    if (matchedExercise) {
      if (allowedExerciseIds && !allowedExerciseIds.has(String(matchedExercise.id).trim())) {
        return {
          valid: false,
          status: 400,
          error: 'Unassigned grammar exercise ID referenced in request',
          verifiedResponses: []
        };
      }
      if (matchedExercise.correctAnswer !== undefined && matchedExercise.correctAnswer !== null) {
        const studentAns = String(
          r.selectedAnswer ?? r.studentAnswer ?? r.answer ?? r.submittedAnswer ?? r.text ?? ''
        ).trim();
        const isActuallyCorrect = evaluateNormalizedGrammarAnswer(studentAns, {
          correctAnswer: String(matchedExercise.correctAnswer),
          acceptedAnswers: Array.isArray(matchedExercise.acceptedAnswers)
            ? matchedExercise.acceptedAnswers.map(String)
            : undefined
        });
        const cleanedR = { ...sanitizeHomeworkResponse(r), isCorrect: isActuallyCorrect, serverVerified: true };
        delete cleanedR.pendingServerGrading;
        canonicalStageByResponse.set(cleanedR, 'grammar_exercise');
        verifiedResponses.push(cleanedR);
        continue;
      }
    } else if (
      !isVerbQ &&
      (r.exerciseId ||
        qType === 'grammar_exercise' ||
        r.grammarType ||
        (allExercises.length > 0 && serverItems.length === 0))
    ) {
      return {
        valid: false,
        status: 400,
        error: 'Unknown or unassigned grammar exercise ID',
        verifiedResponses: []
      };
    }

    // Verb questions are ALWAYS re-graded on the server now: the client's
    // isCorrect is never trusted for them. A verb the server cannot resolve
    // (not in the assignment snapshot, the verb library, or the set) rejects
    // the whole submission instead of silently trusting the client.
    if (isVerbQ) {
      if (!verbAssigned) return unassignedType();
      // Exact verb stage when verb stages are listed (conjugation-only
      // homework must not be answered with verb_sentence, or vice versa).
      const verbStage = qType === 'verb_sentence' ? 'verb_sentence' : 'verb_conjugation';
      if (
        (listedQuestionTypes.includes('verb_conjugation') || listedQuestionTypes.includes('verb_sentence')) &&
        !listedQuestionTypes.includes(verbStage)
      ) {
        return unassignedType();
      }
      const verb = resolveServerVerb(r, targetHw, setSnapshot);
      if (!verb) {
        return {
          valid: false,
          status: 400,
          error: 'Unknown or unassigned verb reference in request',
          verifiedResponses: []
        };
      }
      if (allowedVerbIds && !allowedVerbIds.has(verb.id)) {
        return {
          valid: false,
          status: 400,
          error: 'Unassigned verb ID referenced in request',
          verifiedResponses: []
        };
      }
      const studentAns = String(
        r.selectedAnswer ?? r.studentAnswer ?? r.answer ?? r.submittedAnswer ?? r.text ?? ''
      ).trim();
      const graded = gradeVerbResponse(r, verb, studentAns);
      if (!graded.ok) {
        return {
          valid: false,
          status: 400,
          error: graded.error || 'Verb question could not be re-graded on the server',
          verifiedResponses: []
        };
      }
      const cleanedR = {
        ...sanitizeHomeworkResponse(r),
        isCorrect: Boolean(graded.isCorrect),
        serverVerified: true,
        isVerbQuestion: true,
        ...(r.verbId ? { verbId: String(r.verbId) } : {}),
        ...(r.infinitive ? { infinitive: String(r.infinitive) } : {}),
        ...(r.subject ? { subject: String(r.subject) } : {}),
        ...(r.sentence ? { sentence: String(r.sentence) } : {})
      };
      delete cleanedR.pendingServerGrading;
      canonicalStageByResponse.set(cleanedR, verbStage);
      verifiedResponses.push(cleanedR);
      continue;
    }

    // Vocabulary re-grading: resolve the item by explicit itemId when present
    // (the client sends it since the fix-all batch), otherwise by the german
    // word the question asked about. A claimed itemId that does not exist is
    // rejected.
    // Review18 #5: trim — ' full_word' must be the canonical stage
    // everywhere (grading, claimed-stage check, stage-count cap), not
    // a non-canonical spelling that re-enables expectedField.
    const type = String(r.type || r.questionType || r.mode || '').trim().toLowerCase();
    if (!matchedExercise && !vocabAssigned) return unassignedType();
    // Review16 #12: vocabAssigned only proved SOME vocab stage was
    // assigned — the hardest stage (full_word, write the word) could be
    // answered as the easiest (article_quiz, der/die/das) and server-
    // verified correct. The claimed stage itself must be listed (the
    // verb branch already exact-checks its stage the same way).
    // Synonym spellings map to the stage whose answer they derive.
    // Review18 #5: claimedStage is computed unconditionally — it is
    // also the stage-count cap key for this response.
    const claimedStage = VOCAB_QUESTION_TYPES.includes(type)
      ? type
      : type.includes('article') || type.includes('der_die_das') || r.expectedField === 'article'
        ? 'article_quiz'
        : type.includes('missing_two')
          ? 'missing_two_letters'
          : type.includes('missing') || r.expectedField === 'missingLetterWord'
            ? 'missing_letter'
            : type.includes('arabic') || r.expectedField === 'arabic'
              ? 'mc_de_ar'
              : type.includes('listen')
                ? 'listen_choose'
                : '';
    if (!matchedExercise) {
      const listedVocabTypes = listedQuestionTypes.filter((t: string) =>
        VOCAB_QUESTION_TYPES.includes(t)
      );
      if (listedVocabTypes.length > 0 && claimedStage && !listedVocabTypes.includes(claimedStage)) {
        return unassignedType();
      }
    }
    const studentAns = String(
      r.selectedAnswer ?? r.studentAnswer ?? r.answer ?? r.submittedAnswer ?? r.text ?? ''
    ).trim();
    let itemMatch: any = undefined;
    if (r.itemId && serverItems.length > 0) {
      itemMatch = itemById.get(String(r.itemId).trim());
      if (!itemMatch) {
        return {
          valid: false,
          status: 400,
          error: 'Unknown or unassigned vocabulary item ID',
          verifiedResponses: []
        };
      }
    } else if (!r.itemId && r.germanWord && serverItems.length > 0) {
      const wanted = normalizeGermanWordForMatch(r.germanWord);
      if (wanted) itemMatch = itemByWord.get(wanted);
    }
    if (itemMatch) {
      if (allowedItemIds && !allowedItemIds.has(String(itemMatch.id).trim())) {
        return {
          valid: false,
          status: 400,
          error: 'Unassigned vocabulary item ID referenced in request',
          verifiedResponses: []
        };
      }
      if (type === 'syllables') {
        // Review 2026-12-14 #7: syllables ARE server-verifiable — the
        // player records the assembled word (germanWord on success, the
        // attempted tiles joined on failure). Re-grade against the set
        // item instead of keeping the client's isCorrect.
        const german = String(itemMatch.german || '').trim();
        const wordOnly = german.replace(/^(der|die|das)\s+/i, '').trim();
        const syllableJoin = Array.isArray(itemMatch.syllables)
          ? itemMatch.syllables.map(String).join('')
          : '';
        const accepted = [german, wordOnly, syllableJoin]
          .filter(Boolean)
          .map((v) => v.trim().toLowerCase());
        const cleanedR = {
          ...sanitizeHomeworkResponse(r),
          isCorrect: accepted.includes(studentAns.trim().toLowerCase()),
          serverVerified: true
        };
        delete cleanedR.pendingServerGrading;
        canonicalStageByResponse.set(cleanedR, claimedStage || type);
        verifiedResponses.push(cleanedR);
        continue;
      }
      if (
        type.includes('missing') ||
        (!VOCAB_QUESTION_TYPES.includes(type) && r.expectedField === 'missingLetterWord')
      ) {
        const missing = deriveMissingLetterAcceptedAnswers(itemMatch, r, type || 'missing_letter');
        if (missing.verifiable) {
          const cleanedR = {
            ...sanitizeHomeworkResponse(r),
            isCorrect: missing.accepted.includes(studentAns.trim().toLowerCase()),
            serverVerified: true
          };
          delete cleanedR.pendingServerGrading;
          canonicalStageByResponse.set(cleanedR, claimedStage || type);
          verifiedResponses.push(cleanedR);
          continue;
        }
        // Legacy missing_letter without missingIndex: fall through to the
        // unverified path (allowed under requireKnownQuestion below).
      } else {
      // Review16 #12: expectedField is a legacy hint for non-canonical
      // types only — type=full_word + expectedField=article used to
      // re-grade the write-the-word stage against der/die/das.
      const expected = deriveExpectedVocabAnswer(
        itemMatch,
        type,
        VOCAB_QUESTION_TYPES.includes(type) ? undefined : r.expectedField
      );
      if (expected !== undefined && expected !== null) {
        const isActuallyCorrect = studentAns.toLowerCase() === String(expected).trim().toLowerCase();
        const cleanedR = { ...sanitizeHomeworkResponse(r), isCorrect: isActuallyCorrect, serverVerified: true };
        delete cleanedR.pendingServerGrading;
        canonicalStageByResponse.set(cleanedR, claimedStage || type);
        verifiedResponses.push(cleanedR);
        continue;
      }
      // Item resolved but the question type is not verifiable from set data
      // (true_false: the shown pairing's truth value is not in the
      // response): fall through to the unverified path below.
      }
    }

    if (options?.requireKnownQuestion) {
      // Inherently unverifiable question types have no server-side answer key
      // (true_false cannot be derived from set data; syllables now can and
      // are re-graded above), and neither does a matched grammar exercise
      // without a correctAnswer. Rejecting those would break legitimate
      // homework that contains them, so they keep the client's value flagged
      // serverVerified: false below — bounded by the per-type unverified cap
      // after the loop. Everything else must resolve against the snapshot.
      const unverifiableType = type === 'true_false' || type.includes('missing');
      const matchedExerciseWithoutKey = Boolean(matchedExercise);
      // An unverifiable claim must still name a real item/exercise from
      // the snapshot — a fabricated itemId/germanWord cannot mint
      // client-claimed correct answers (review 2026-12-14 #7).
      const unverifiableResolved =
        unverifiableType && (Boolean(itemMatch) || matchedExerciseWithoutKey || serverItems.length === 0);
      if (!unverifiableResolved && !matchedExerciseWithoutKey) {
        return {
          valid: false,
          status: 400,
          error: 'Question could not be resolved against assignment snapshot',
          verifiedResponses: []
        };
      }
    }
    // RESIDUAL GAP (P0-2, documented): responses the server cannot resolve
    // against the assignment snapshot (a true_false question, a legacy
    // missing-letter checkpoint, or a grammar exercise without an answer
    // key) still carry the client's isCorrect, marked serverVerified: false
    // so the teacher-facing data can tell them apart. requireKnownQuestion
    // (used by the submit routes) rejects every other unresolvable response
    // instead of trusting it, and the cap below bounds how many claimed
    // correct answers can count.
    verifiedResponses.push({ ...sanitizeHomeworkResponse(r), serverVerified: false });
  }

  // Review17 #8: cap CORRECT answers per canonical question. The
  // dedupe identity includes the answer text, so every accepted FORM
  // of one known answer counted as an independent question (exercise
  // acceptedAnswers variants; missing-two letters/full-word/word-only;
  // syllables german/word-only/joined) — one known word could fill
  // the grade.
  // Round2 (Team31 partial, now fixed): this cap used to switch OFF
  // whenever questionTypeCounts carried ANY value >= 0 — a partial
  // counts map ({choice_2: 0}) left every undeclared stage unbounded
  // and one word counted 8x. The cap now always applies; the
  // per-question allowance is the number of LISTED stages mapping to
  // the question's answer category (missing_letter + missing_two both
  // legitimately ask the same word once; choice_2 + full_word both
  // derive the german answer), because stage counts are clamped to
  // the word count at creation (resolveStageQuestionCount), so one
  // canonical question legitimately earns at most one correct per
  // listed stage in its category. Unlisted/legacy: allowance 1.
  // verifiedResponses[i] is the graded copy of cappedResponses[i]
  // (the loop above pushes exactly one entry per response).
  {
    const categoryAllowance = new Map<string, number>();
    if (Array.isArray(targetHw?.questionTypes)) {
      for (const t of new Set(targetHw.questionTypes.map((x: any) => String(x).trim().toLowerCase()).filter(Boolean))) {
        const cat = answerCategoryOf({ questionType: t, type: t });
        categoryAllowance.set(cat, (categoryAllowance.get(cat) || 0) + 1);
      }
    }
    const perQuestionCap = 1;
    const correctByQuestionKey = new Map<string, number>();
    const correctByBase = new Map<string, number>();
    // One word legitimately earns at most one correct per assigned
    // stage; submitting it in every answer-form category (article /
    // german / arabic / missing / syllables / listen / sentence...)
    // must not exceed the stage count either.
    const perBaseCap = perQuestionCap * Math.max(1, stageCount);
    for (let i = 0; i < verifiedResponses.length; i += 1) {
      const r = verifiedResponses[i];
      if (!r || typeof r !== 'object' || !r.isCorrect) continue;
      const source = cappedResponses[i];
      const identity =
        source && typeof source === 'object'
          ? canonicalQuestionKeyByResponse.get(source)
          : undefined;
      if (!identity) continue;
      const usedKey = correctByQuestionKey.get(identity.questionKey) || 0;
      const usedBase = correctByBase.get(identity.base) || 0;
      // A verb legitimately earns one per subject slot (+ sentence).
      const baseCap = identity.base.startsWith('verb:')
        ? perQuestionCap * 7
        : perBaseCap;
      const keyCap = Math.max(perQuestionCap, categoryAllowance.get(identity.category) || 0);
      if (usedKey >= keyCap || usedBase >= baseCap) {
        r.clientIsCorrect = true;
        r.isCorrect = false;
      } else {
        correctByQuestionKey.set(identity.questionKey, usedKey + 1);
        correctByBase.set(identity.base, usedBase + 1);
      }
    }
  }

  // Review 2026-12-14 #7: bound client-claimed (serverVerified:false)
  // correct answers to the share that question type can legitimately
  // occupy — questionTypeCounts when the assignment carries it, else an
  // even stage share of the assignment total (a type the assignment does
  // not list at all gets zero). Excess claims keep the client's value in
  // clientIsCorrect for the teacher view but no longer count as correct,
  // so claiming every answer true_false/missing can never reach 100%.
  const assignmentTotal = Math.max(
    Math.floor(Number(targetHw?.targetQuestionCount) || 0),
    Math.floor(Number(targetHw?.questionCount) || 0)
  );
  const listedTypes = Array.isArray(targetHw?.questionTypes)
    ? targetHw.questionTypes.map((t: any) => String(t).trim().toLowerCase()).filter(Boolean)
    : [];
  // Review12 #3 (same class): bucket by the grading CATEGORY, never the
  // exact client type string — rotating missing_1/missing_2/... (or any
  // invented synonym) used to mint a fresh cap bucket per claim.
  // Declared counts of every listed type mapping to the category are
  // summed, so legit stage shares are unchanged in total.
  const declaredCapByCategory = new Map<string, number>();
  if (targetHw?.questionTypeCounts && typeof targetHw.questionTypeCounts === 'object') {
    for (const [declaredType, declaredValue] of Object.entries(targetHw.questionTypeCounts)) {
      const count = Number(declaredValue);
      if (!Number.isFinite(count) || count < 0) continue;
      const declaredCategory = answerCategoryOf({ questionType: declaredType });
      declaredCapByCategory.set(
        declaredCategory,
        (declaredCapByCategory.get(declaredCategory) || 0) + Math.floor(count)
      );
    }
  }
  const listedCategories = new Set(listedTypes.map((t: string) => answerCategoryOf({ questionType: t })));
  const unverifiedCorrectByType = new Map<string, number>();
  for (const r of verifiedResponses) {
    if (!r || typeof r !== 'object' || r.serverVerified !== false || !r.isCorrect) continue;
    const type = String(r.questionType || r.type || r.mode || '').trim().toLowerCase() || 'unknown';
    const category = answerCategoryOf(r);
    let cap: number;
    if (category === 'missing') {
      // Review18 #6: a missing-letter answer WITHOUT its index is
      // unverifiable by construction — and deleting the index is
      // exactly how a client turned the stage into claimed-correct
      // answers (100% when missing was the whole homework, since the
      // declared/even-share cap then covered every claim). The
      // current player always records missingIndex, so an index-less
      // claim never counts correct; the client's value survives in
      // clientIsCorrect for the teacher view. (Indexed missing
      // answers are server-verified above and never reach this loop;
      // true_false keeps its capped allowance — its pairing is
      // inherently unrecorded.)
      cap = 0;
    } else if (declaredCapByCategory.has(category)) {
      cap = declaredCapByCategory.get(category)!;
    } else if (listedTypes.length > 0 && !listedCategories.has(category)) {
      // Grammar exercises without a key are not a listed stage type; cap
      // them at the exercise count instead of zero. Only the grammar
      // category (grammar_exercise maps to 'german') gets that allowance:
      // rotating into article/missing/... categories must not multiply it.
      cap =
        (type === 'grammar_exercise' || r.exerciseId) && category === 'german'
          ? allExercises.length
          : 0;
    } else if (assignmentTotal > 0) {
      cap = Math.ceil(assignmentTotal / Math.max(1, stageCount));
    } else {
      cap = Math.max(serverItems.length, allExercises.length, 1);
    }
    const used = unverifiedCorrectByType.get(category) || 0;
    if (used >= cap) {
      r.clientIsCorrect = true;
      r.isCorrect = false;
    } else {
      unverifiedCorrectByType.set(category, used + 1);
    }
  }

  // Review13 #11 (counts): when the assignment declares per-type
  // counts, verified correct answers beyond that exact type's declared
  // share stop counting (easy-type substitution cannot fill the
  // grade), and a type that is neither declared nor listed gets zero.
  if (targetHw?.questionTypeCounts && typeof targetHw.questionTypeCounts === 'object') {
    const declaredCaps = new Map<string, number>();
    for (const [declaredType, declaredValue] of Object.entries(targetHw.questionTypeCounts)) {
      const count = Number(declaredValue);
      if (!Number.isFinite(count) || count < 0) continue;
      const key = String(declaredType).trim().toLowerCase();
      declaredCaps.set(key, (declaredCaps.get(key) || 0) + Math.floor(count));
    }
    const usedByKey = new Map<string, number>();
    for (const r of verifiedResponses) {
      if (!r || typeof r !== 'object' || r.serverVerified !== true || !r.isCorrect) continue;
      // Review18 #5: cap on the stage grading used (see
      // canonicalStageByResponse), not the client-spelled type fields.
      const key =
        canonicalStageByResponse.get(r) ||
        String(r.questionType || r.type || r.mode || '').trim().toLowerCase();
      let cap: number | undefined;
      if (declaredCaps.has(key)) cap = declaredCaps.get(key);
      else if (listedQuestionTypes.length > 0 && !listedQuestionTypes.includes(key)) cap = 0;
      if (cap === undefined) continue;
      const used = usedByKey.get(key) || 0;
      if (used >= cap) {
        r.clientIsCorrect = true;
        r.isCorrect = false;
      } else {
        usedByKey.set(key, used + 1);
      }
    }
  }

  return { valid: true, verifiedResponses };
}

export const __gradeServerHomeworkResponsesForTesting = gradeServerHomeworkResponses;

/**
 * Review 2026-12-15 P2-22: canonical check-answer probe identity.
 * Grading resolves an exercise from `gram_<id>` AND any
 * `gram_<id>_<suffix>` alias (findExerciseMatch), and resolves a verb
 * by infinitive case-insensitively — so the per-question cap bucket
 * must collapse every spelling grading treats as the same question:
 *  - `gram_<id>_a` / `gram_<id>_b` / `gram_<id>_0_1` -> `<id>`
 *    (resolved against the assignment's known exercise ids when
 *    available, longest match wins so ids containing underscores
 *    survive; unknown ids strip trailing `_<segment>`s, which only
 *    ever merges buckets — stricter, never looser);
 *  - infinitive / id casing -> lowercase (merging case variants only
 *    ever makes the cap stricter for ids grading treats as distinct).
 */
export function canonicalCheckAnswerProbeId(raw: unknown, knownExerciseIds: string[] = []): string {
  const value = String(raw || '').trim();
  if (!value) return '';
  if (value.startsWith('gram_')) {
    const rest = value.slice('gram_'.length);
    const known = knownExerciseIds
      .map((id) => String(id || '').trim())
      .filter(Boolean)
      .sort((a, b) => b.length - a.length)
      .find((id) => rest === id || rest.startsWith(`${id}_`));
    if (known) return known.toLowerCase();
    return rest.replace(/(_[^_]+)+$/, '').toLowerCase() || rest.toLowerCase();
  }
  return value.toLowerCase();
}

/**
 * Review18 #30: one question, one probe bucket — however it is named.
 * Grading resolves a vocab item by itemId OR by germanWord, and a verb
 * by verbId OR infinitive, so probing 3x by item id then 3x by the
 * german word (swapping the question's identifying field) bought 6
 * attempts against the same answer key under a cap of 3. Resolve
 * every naming to the server item/verb it grades against and bucket
 * on that canonical id; unknown names keep their canonicalised
 * spelling (they grade against nothing, and merging only ever makes
 * the cap stricter).
 */
export function resolveCanonicalCheckAnswerProbeIds(
  body: any,
  setSnapshot: any,
  verbSnapshot: any,
  knownExerciseIds: string[] = []
): string[] {
  const items = Array.isArray(setSnapshot?.items) ? setSnapshot.items : [];
  const itemById = new Map<string, any>();
  const itemByWord = new Map<string, any>();
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const id = String(item.id ?? '').trim();
    if (id && !itemById.has(id)) itemById.set(id, item);
    const word = normalizeGermanWordForMatch(String(item.german || ''));
    if (word && !itemByWord.has(word)) itemByWord.set(word, item);
  }
  const resolveItemId = (rawId: unknown, rawWord: unknown): string => {
    const id = String(rawId || '').trim();
    if (id && itemById.has(id)) return id.toLowerCase();
    const word = rawWord ? normalizeGermanWordForMatch(String(rawWord)) : '';
    const byWord = word ? itemByWord.get(word) : undefined;
    if (byWord) return String(byWord.id ?? '').trim().toLowerCase();
    return '';
  };
  const resolveVerbId = (rawId: unknown, rawInfinitive: unknown): string => {
    const verb = resolveServerVerb(
      { verbId: rawId, infinitive: rawInfinitive },
      { verbSnapshot: Array.isArray(verbSnapshot) ? verbSnapshot : [] },
      setSnapshot
    );
    return verb ? String(verb.id).trim().toLowerCase() : '';
  };

  const ids: string[] = [];
  const push = (v: string) => {
    if (v && !ids.includes(v)) ids.push(v);
  };
  // Exercise naming (gram_<id> aliases collapse in the canonicaliser).
  push(canonicalCheckAnswerProbeId(body?.exerciseId, knownExerciseIds));
  push(canonicalCheckAnswerProbeId(body?.questionId, knownExerciseIds));
  // Vocab item naming: itemId and germanWord are the SAME question.
  const itemId = resolveItemId(body?.itemId, body?.germanWord);
  if (itemId) {
    push(itemId);
  } else {
    push(canonicalCheckAnswerProbeId(body?.itemId, knownExerciseIds));
    if (body?.germanWord) {
      push(`word:${normalizeGermanWordForMatch(String(body.germanWord))}`);
    }
  }
  // Verb naming: verbId and infinitive are the SAME question. (A verb
  // resolved through the item list shares the item's id, so it also
  // collapses with the item bucket above.)
  const verbId = resolveVerbId(body?.verbId || body?.itemId, body?.infinitive);
  if (verbId) {
    push(verbId);
  } else {
    push(canonicalCheckAnswerProbeId(body?.verbId, knownExerciseIds));
    push(canonicalCheckAnswerProbeId(body?.infinitive, knownExerciseIds));
  }
  return ids;
}

app.post('/api/homework/check-answer', async (req, res) => {
  const body = req.body || {};
  const providedShortId = String(body.shortId || req.query.shortId || '').trim();
  const assignmentId = String(body.assignmentId || body.homeworkId || '').trim();
  let targetHw: any = null;
  let shortLinkAssignmentId = '';
  try {
    if (assignmentId) {
      targetHw = await getServerAssignment(assignmentId);
    } else if (providedShortId) {
      const resolved = await getAuthoritativeShortLink(providedShortId);
      if (resolved.status === 'resolved' && resolved.assignment) {
        targetHw = resolved.assignment;
        shortLinkAssignmentId = String(resolved.assignmentId || resolved.assignment.id || '').trim();
      } else if (resolved.status === 'revoked') {
        return res.status(403).json({ success: false, error: 'Assignment link revoked' });
      }
    }
  } catch (err: any) {
    return res.status(err?.status || 500).json({
      success: false,
      error: clientErrorMessage(err, 'Failed to load assignment from database')
    });
  }

  if (!targetHw) {
    return res.status(404).json({ success: false, error: 'Assignment not found' });
  }
  if (!isServerAssignmentOpen(targetHw)) {
    return res.status(403).json({ success: false, error: 'Assignment is closed or inactive' });
  }

  // Review17 #9: assignmentId alone is not a credential (see
  // isHomeworkLinkAuthorized).
  if (
    !isHomeworkLinkAuthorized(
      targetHw,
      providedShortId,
      String(body.token || body.shareToken || req.query.token || '').trim()
    )
  ) {
    return res.status(403).json({
      success: false,
      error: 'Forbidden: Valid share token is required'
    });
  }

  // Review19 #42: a short-link-only probe graded against the SANITIZED
  // public snapshot, whose grammar exercises carry no correctAnswer —
  // every grammar answer came back wrong, while the same probe with
  // an assignmentId (parent doc, answer keys intact) graded fine.
  // The link is authorized above; now hydrate the parent assignment
  // for grading only (never served). The parent must be the same
  // assignment, still open, and still own this shortId (or authorize
  // via its shareToken); otherwise the sanitized copy stands.
  if (shortLinkAssignmentId) {
    try {
      const parentHw = await getServerAssignment(shortLinkAssignmentId);
      if (
        parentHw &&
        String(parentHw.id || '').trim() === shortLinkAssignmentId &&
        isServerAssignmentOpen(parentHw) &&
        isHomeworkLinkAuthorized(
          { ...parentHw, shortId: parentHw.shortId || providedShortId },
          providedShortId,
          String(body.token || body.shareToken || req.query.token || '').trim()
        )
      ) {
        targetHw = {
          ...parentHw,
          shortId: String(parentHw.shortId || providedShortId).trim(),
          // Legacy parent whose questions live only in the short-link
          // snapshot keeps that snapshot (vocab still grades).
          ...(parentHw.setSnapshot === undefined && targetHw.setSnapshot
            ? { setSnapshot: targetHw.setSnapshot }
            : {})
        };
      }
    } catch {
      // Sanitized copy stands — vocab/verb probes still grade.
    }
  }

  // Answer-key oracle cap: one probe per question is legitimate, enumerating
  // the whole key is not. 300 probes per link + IP per hour is far above any
  // real homework (one check per question, ~100 questions max) — but on its
  // own it still allows full enumeration (3 probes/question), so a second
  // per-question bucket (3 checks per question per hour, G4) does the real
  // work: an enumerator stalls on the first questions instead of walking
  // the whole key. Both caps are enforced before grading.
  // Review 2026-12-14 #18: key BOTH buckets on the SERVER-resolved
  // assignment id, never on client-supplied identifiers. The old key used
  // providedShortId first, so rotating a fake shortId (with the real
  // assignmentId) minted a fresh bucket per probe; alternating
  // shortId/assignmentId addressing did the same.
  // Review13 #37: empty answers never burn the check limit (a class
  // behind one school NAT must not lock itself out for an hour).
  const studentAnswer = String(
    body.selectedAnswer ?? body.studentAnswer ?? body.answer ?? body.submittedAnswer ?? ''
  ).trim();
  if (!studentAnswer) {
    return res.status(400).json({ success: false, error: 'Student answer is required' });
  }
  const linkBucketKey = `${String(targetHw.id || assignmentId || providedShortId)}:${getHomeworkClientIp(req)}`;
  const oracleCheck = checkCheckAnswerAttemptCap(linkBucketKey);
  if (!oracleCheck.allowed) {
    res.setHeader('Retry-After', String(oracleCheck.retryAfterSeconds || 3600));
    return res.status(429).json({
      success: false,
      error: 'تم تجاوز عدد محاولات التحقق المسموح به لهذا الرابط — يرجى المحاولة لاحقاً.'
    });
  }
  // S8-115: key the per-question cap on the identity grading actually uses
  // (exerciseId/itemId), not the client-chosen questionId — rotating
  // questionId with a fixed itemId must not mint fresh probe buckets.
  // Review 2026-12-14 #18: canonicalize every client-controlled part, or
  // rotating aliases mints fresh buckets for the SAME answer key:
  //  - exercise ids accept gram_<id> / gram_<id>_<suffix> aliases in
  //    grading, so strip that prefix/suffix here;
  //  - questionType/expectedField have many synonym spellings that all
  //    derive the same expected answer (german/vocab/translation/...),
  //    so collapse them to the answer-field category grading derives;
  //  - missingIndex only distinguishes a probe for missing-letter
  //    questions, so it is dropped for every other category.
  // Grading matches an exercise by ANY of exerciseId/itemId/questionId,
  // so bucket on EVERY id present: rotating a fake exerciseId while the
  // real itemId stays fixed still drains the itemId bucket.
  // P2-22: resolve gram_<id>_<suffix> aliases against the assignment's
  // actual exercise ids (same snapshot grading resolves from), and
  // lowercase every id — infinitive casing (Sein/sein/SEIN) used to
  // mint a fresh per-question bucket per spelling. germanWord is a
  // grading identity too (item match by word when no itemId), so its
  // normalized form drains a bucket as well: rotating fake ids while
  // the word stays fixed no longer buys fresh probes.
  const probeSnapshot = await resolveAuthoritativeAssignmentSnapshot(targetHw).catch(() => null);
  const knownExerciseIds = [
    ...(Array.isArray(probeSnapshot?.grammarContent?.exercises) ? probeSnapshot.grammarContent.exercises : []),
    ...(Array.isArray(probeSnapshot?.customExercises) ? probeSnapshot.customExercises : [])
  ]
    .map((ex: any) => String(ex?.id || '').trim())
    .filter(Boolean);
  // Review18 #30: resolve itemId/germanWord and verbId/infinitive to
  // the one server question they grade against (see helper above).
  const canonicalProbeIds = resolveCanonicalCheckAnswerProbeIds(
    body,
    probeSnapshot,
    targetHw?.verbSnapshot,
    knownExerciseIds
  );
  // Team31: bucket category must use GRADING's type precedence —
  // verb branch reads questionType first, vocab grading reads type
  // first. questionType='article_quiz' + type='full_word' graded the
  // german word but drained the article bucket (fresh probes).
  const rawProbeQuestionType = String(body.questionType || '').trim().toLowerCase();
  const probeType =
    rawProbeQuestionType === 'verb_sentence' || rawProbeQuestionType === 'verb_conjugation'
      ? rawProbeQuestionType
      : String(body.type || body.questionType || '').trim().toLowerCase();
  // Review18 #5/#30: grading ignores expectedField for canonical
  // vocab types, so the bucket category must too — full_word probes
  // with expectedField=article graded the german word but drained a
  // separate 'article' bucket (6 attempts, cap 3).
  const CANONICAL_PROBE_VOCAB_TYPES = new Set([
    'true_false', 'choice_2', 'choice_all', 'syllables', 'missing_letter',
    'missing_two_letters', 'full_word', 'mc_de_ar', 'listen_choose',
    'mc_ar_de', 'article_quiz'
  ]);
  const probeField = CANONICAL_PROBE_VOCAB_TYPES.has(probeType)
    ? ''
    : String(body.expectedField || '').trim();
  const probeCategory =
    probeType === 'verb_sentence'
      ? 'verb_sentence'
      : probeType === 'verb_conjugation' || body.isVerbQuestion
        ? 'verb_conjugation'
        : probeType.includes('article') || probeType.includes('der_die_das') || probeType === 'article_quiz' || probeField === 'article'
      ? 'article'
      : probeType.includes('missing') || probeField === 'missingLetterWord'
        ? 'missing'
        : probeType.includes('sentence') || probeType.includes('order') || probeField === 'exampleSentenceGerman'
          ? 'sentence'
          : probeType === 'mc_de_ar' || probeType.includes('arabic') || probeField === 'arabic'
            ? 'arabic'
            : probeType === 'listen_choose'
              ? 'listen'
              : probeType === 'syllables'
                ? 'syllables'
                : probeType === 'true_false'
                  ? 'true_false'
                  : 'german';
  // Review12 #7: the bucket suffix must match grading semantics, like
  // the dedupe identity (#3). A probe resolving to a known exercise is
  // graded ONLY against that exercise's correctAnswer — claimed type
  // and letter indices are ignored, so they must not key the bucket
  // (rotating them bought ~29 probes against a cap of 3). Missing
  // indices never key a bucket (client-chosen; missing_two accepts the
  // full word for any indices). Categories grading accepts the german
  // word for (syllables, sentence fallback, missing_two) share the
  // 'german' bucket instead of minting parallel buckets for one key.
  const knownExerciseIdSet = new Set(knownExerciseIds.map((id) => id.toLowerCase()));
  const isExerciseProbe = canonicalProbeIds.some((id) => knownExerciseIdSet.has(id));
  const probeBucketCategory = isExerciseProbe
    ? ''
    : probeCategory === 'syllables' ||
        probeCategory === 'sentence' ||
        probeType.includes('missing_two')
      ? 'german'
      : probeCategory;
  const probeKeySuffix = [
    probeBucketCategory,
    // Tenth review #7: subject/sentence used to be in the bucket key
    // while grading never received them — rotating a fake subject
    // minted a fresh per-question bucket for the same answer key.
    // Grading distinguishes verb_conjugation probes ONLY by the
    // canonical subject slot (aliases collapse); verb_sentence grading
    // ignores the client sentence entirely, so it never keys a bucket.
    !isExerciseProbe && probeCategory === 'verb_conjugation'
      ? resolveVerbSubjectSlot(body) || ''
      : ''
  ].join(':');
  const consumedPerQuestion: Array<{ key: string; consumedAt?: number }> = [];
  const refundCheckAnswerAttempts = () => {
    refundAttemptBucket(checkAnswerAttemptBuckets, linkBucketKey, oracleCheck.consumedAt);
    for (const c of consumedPerQuestion) {
      refundAttemptBucket(checkAnswerPerQuestionBuckets, c.key, c.consumedAt);
    }
  };
  for (const probeId of canonicalProbeIds.length > 0 ? canonicalProbeIds : ['']) {
    const key = `${linkBucketKey}:${probeId}:${probeKeySuffix}`;
    const perQuestionCheck = checkCheckAnswerPerQuestionCap(key);
    if (!perQuestionCheck.allowed) {
      refundCheckAnswerAttempts();
      res.setHeader('Retry-After', String(perQuestionCheck.retryAfterSeconds || 3600));
      return res.status(429).json({
        success: false,
        error: 'تم تجاوز عدد محاولات التحقق المسموح به لهذا السؤال — يرجى المحاولة لاحقاً.'
      });
    }
    consumedPerQuestion.push({ key, consumedAt: perQuestionCheck.consumedAt });
  }

  const graded = await gradeServerHomeworkResponses(
    targetHw,
    [
      {
        questionId: body.questionId,
        exerciseId: body.exerciseId,
        itemId: body.itemId,
        verbId: body.verbId,
        infinitive: body.infinitive,
        germanWord: body.germanWord,
        subject: body.subject,
        isVerbQuestion: body.isVerbQuestion,
        questionType: body.questionType || body.type || 'grammar_exercise',
        grammarType: body.grammarType,
        expectedField: body.expectedField,
        missingIndex: body.missingIndex,
        missingIndices: body.missingIndices,
        selectedAnswer: studentAnswer
      }
    ],
    { requireKnownQuestion: true }
  );

  if (!graded.valid) {
    // Review13 #37: an invalid/unresolvable probe reveals no answer
    // key — it must not burn the class's shared limit.
    refundCheckAnswerAttempts();
    return res.status(graded.status || 400).json({
      success: false,
      error: graded.error || 'Unknown or unassigned question'
    });
  }

  return res.json({
    success: true,
    isCorrect: Boolean(graded.verifiedResponses[0]?.isCorrect)
  });
});

/**
 * N9-F14: server-side time spent for a homework submission. The client's
 * timeSpentSeconds is never taken on trust — a student could claim 1s for
 * a full homework. The value is DERIVED from the startedAt→completedAt
 * window (bounded below by the 1s/5s floor and above by a 4h sanity
 * maximum); the client value is ignored whenever the window is usable.
 * Only when the window itself is unusable (garbage/missing times) does
 * the client value survive, capped at the same 4h maximum — and without
 * either, the per-question estimate (4s/question) is the fallback.
 * Floors: 1s in-progress, 5s completed. Pure — unit-tested in
 * src/tests/ninthFHomeworkCloud.test.ts.
 */
export function computeServerSubmissionTimeSpent(args: {
  isInProgress: boolean;
  hasExplicitTimeSpent: boolean;
  clientTimeSpentSeconds: number;
  startMs: number;
  endMs: number;
  totalQuestions: number;
}): { timeSpentSeconds: number; wasClamped: boolean } {
  const MAX_ATTEMPT_SECONDS = 4 * 60 * 60;
  const minSeconds = args.isInProgress ? 1 : 5;
  const windowSeconds =
    Number.isFinite(args.startMs) && Number.isFinite(args.endMs) && args.endMs >= args.startMs
      ? Math.round((args.endMs - args.startMs) / 1000)
      : NaN;
  const clientSeconds =
    args.hasExplicitTimeSpent && Number.isFinite(args.clientTimeSpentSeconds)
      ? Math.round(args.clientTimeSpentSeconds)
      : NaN;
  if (Number.isFinite(windowSeconds) && windowSeconds >= 0) {
    const derived = Math.max(minSeconds, Math.min(windowSeconds, MAX_ATTEMPT_SECONDS));
    return { timeSpentSeconds: derived, wasClamped: Number.isFinite(clientSeconds) && clientSeconds !== derived };
  }
  // No usable window: fall back to the client value capped at the sane
  // maximum, else the per-question estimate.
  const fallbackWindowSeconds = Math.max(0, Math.round((args.totalQuestions || 0) * 4));
  if (Number.isFinite(clientSeconds)) {
    const capped = Math.max(minSeconds, Math.min(clientSeconds, MAX_ATTEMPT_SECONDS));
    return { timeSpentSeconds: capped, wasClamped: capped !== clientSeconds };
  }
  return {
    timeSpentSeconds: Math.max(minSeconds, Math.min(fallbackWindowSeconds, MAX_ATTEMPT_SECONDS)),
    wasClamped: false
  };
}

app.post('/api/homework/submit', async (req, res) => {
  const rawBody = req.body || {};
  const body =
    rawBody.submission && typeof rawBody.submission === 'object'
      ? { ...rawBody, ...rawBody.submission, assignmentId: rawBody.submission.assignmentId || rawBody.submission.homeworkId || rawBody.assignmentId || rawBody.homeworkId }
      : { ...rawBody, assignmentId: rawBody.assignmentId || rawBody.homeworkId };
  const providedShortId = String(body.shortId || req.query.shortId || '').trim();
  // V-05: Never accept untrusted client-supplied body.assignmentFallback
  let targetHw: any = null;
  try {
    targetHw = await getServerAssignment(body.assignmentId);
  } catch (err: any) {
    return res.status(err?.status || 500).json({
      success: false,
      error: clientErrorMessage(err, 'Failed to load assignment from database')
    });
  }
  if (!targetHw) {
    let wasRevoked = false;
    try {
      if (providedShortId) {
        const shortResolved = await getAuthoritativeShortLink(providedShortId);
        wasRevoked = shortResolved.status === 'revoked';
      }
      if (!wasRevoked && body.assignmentId) {
        wasRevoked = await hasRevokedShortLinkForAssignment(String(body.assignmentId));
      }
    } catch {
      wasRevoked = false;
    }
    return res.status(wasRevoked ? 403 : 404).json({
      success: false,
      error: wasRevoked
        ? 'Assignment has been deleted or its link has been revoked and no longer accepts submissions'
        : 'Assignment not found'
    });
  }
  if (!isServerAssignmentOpen(targetHw)) {
    return res.status(403).json({
      success: false,
      error: 'Assignment is closed or inactive and no longer accepts submissions'
    });
  }

  // Strict Share Token / ShortId Capability Enforcement:
  // Review17 #9: assignmentId alone is not a credential (see
  // isHomeworkLinkAuthorized).
  if (
    !isHomeworkLinkAuthorized(
      targetHw,
      providedShortId,
      String(body.token || body.shareToken || req.query.token || '').trim()
    )
  ) {
    return res.status(403).json({
      success: false,
      error: 'Forbidden: Valid share token is required to submit to this assignment'
    });
  }

  const hwOwnerUid = String(targetHw?.ownerUid || '').trim();
  const bodyOwnerUid = String(body?.ownerUid || '').trim();
  if (hwOwnerUid && bodyOwnerUid && hwOwnerUid !== bodyOwnerUid) {
    return res.status(403).json({
      success: false,
      error: 'Submission ownerUid does not match assignment ownerUid'
    });
  }
  const check = validateServerSubmission(targetHw, body);
  if (!check.valid) {
    return res.status(check.status || 403).json({
      success: false,
      error: check.error || 'Submission rejected'
    });
  }

  const responses = Array.isArray(body.responses) ? body.responses : [];
  const graded = await gradeServerHomeworkResponses(targetHw, responses, {
    requireKnownQuestion: true
  });
  if (!graded.valid) {
    return res.status(graded.status || 400).json({
      success: false,
      error: graded.error || 'Invalid question or exercise reference in submission'
    });
  }
  const verifiedResponses = graded.verifiedResponses;

  const isInProgress = body.status === 'in_progress' && !body.completedAt;
  const correctCount = verifiedResponses.filter((r: any) => r && r.isCorrect).length;
  const totalQ = resolveHomeworkScoreDenominator(
    targetHw, verifiedResponses.length, body.totalQuestions, isInProgress
  );
  const pct = totalQ > 0 ? Math.round((correctCount / totalQ) * 100) : 0;
  const nowIso = new Date().toISOString();
  const hasExplicitStartedAt = typeof body.startedAt === 'string' && body.startedAt.trim().length > 0;
  const hasExplicitCompletedAt = typeof body.completedAt === 'string' && body.completedAt.trim().length > 0;
  const hasExplicitTimeSpent =
    typeof body.timeSpentSeconds === 'number' &&
    Number.isFinite(body.timeSpentSeconds) &&
    body.timeSpentSeconds > 0;
  const effectiveCompletedAt = isInProgress
    ? ''
    : hasExplicitCompletedAt
      ? clampClientTimestampToAssignment(body.completedAt, targetHw?.createdAt)
      : nowIso;
  const rawStartMs = hasExplicitStartedAt
    ? Date.parse(clampClientTimestampToAssignment(body.startedAt, targetHw?.createdAt))
    : Date.now() - totalQ * 4000;
  // Team31: never store startedAt after completedAt (independent
  // clamping allowed it); the window then also stays usable for time.
  const startMs =
    !isInProgress && effectiveCompletedAt
      ? Math.min(rawStartMs, Date.parse(effectiveCompletedAt))
      : rawStartMs;
  const endMs = !isInProgress && hasExplicitCompletedAt ? new Date(effectiveCompletedAt).getTime() : Date.now();
  // N9-F14: never trust the client's timeSpentSeconds on its own — see
  // computeServerSubmissionTimeSpent (window-bounded, 4h-capped).
  const { timeSpentSeconds, wasClamped: timeSpentWasClamped } = computeServerSubmissionTimeSpent({
    isInProgress,
    hasExplicitTimeSpent,
    clientTimeSpentSeconds: hasExplicitTimeSpent ? Math.round(body.timeSpentSeconds) : NaN,
    startMs,
    endMs,
    totalQuestions: totalQ
  });
  const resolvedOwnerUid = hwOwnerUid || bodyOwnerUid || undefined;

  // Rewards are computed ONLY from the server-verified responses: the client's
  // goldEarned / xpEarned / maxStreak are ignored (a forged value can never
  // inflate them). attemptNumber stays client-supplied but is informational
  // only — maxAttempts is enforced by counting stored submissions server-side.
  const serverRewards = computeServerRewards(verifiedResponses);

  const submission: any = {
    id: (typeof body.id === 'string' && body.id.trim() ? body.id.trim().slice(0, 200) : `sub_${body.assignmentId || 'hw'}_${Date.now()}`),
    assignmentId: body.assignmentId,
    ...(resolvedOwnerUid ? { ownerUid: resolvedOwnerUid } : {}),
    ...(body.attemptSecret ? { attemptSecret: String(body.attemptSecret).trim().slice(0, 120) } : {}), // Review15 #27
    audienceMode: check.audienceMode,
    studentId: check.normalizedStudentId,
    participantId: check.normalizedParticipantId,
    groupId: check.normalizedGroupId,
    studentName: check.normalizedStudentName,
    attemptNumber: Math.max(1, Math.min(1000, Math.floor(Number(body.attemptNumber) || 1))),
    status: isInProgress ? 'in_progress' : 'completed',
    startedAt: hasExplicitStartedAt
      ? new Date(startMs).toISOString()
      : nowIso,
    completedAt: effectiveCompletedAt,
    // Review16 #39: server-clock receipt stamp (see clamp helper).
    serverReceivedAt: nowIso,
    updatedAt: nowIso,
    timeSpentSeconds,
    totalQuestions: totalQ,
    correctAnswersCount: correctCount,
    scorePercentage: pct,
    accuracyPercent: pct,
    score: correctCount,
    accuracy: pct,
    goldEarned: serverRewards.goldEarned,
    xpEarned: serverRewards.xpEarned,
    maxStreak: serverRewards.maxStreak,
    completedStudyPhase: Boolean(body.completedStudyPhase),
    ...(sanitizeGamificationSnapshot(body.gamification)
      ? { gamification: sanitizeGamificationSnapshot(body.gamification) }
      : {}),
    responses: verifiedResponses,
    _serverDefaultedStartedAt: !hasExplicitStartedAt,
    _serverDefaultedCompletedAt: !isInProgress && !hasExplicitCompletedAt,
    _serverComputedTimeSpent: !hasExplicitTimeSpent || timeSpentWasClamped
  };

  try {
    const result = await saveServerSubmission(submission, targetHw);
    return res.json({
      success: true,
      submission: result.submission,
      ...(result.isIdempotentRetry ? { isIdempotentRetry: true } : {})
    });
  } catch (err: any) {
    return res.status(err?.status || 500).json({
      success: false,
      error: clientErrorMessage(err, 'Failed to persist submission to database'),
      // N9-F4: name the submission that already holds this attempt, so
      // the player (and the teacher, via the conflict record) can tell
      // the child which submission blocks them instead of a bare 409.
      ...(err?.code === 'DUPLICATE_ATTEMPT' && err?.conflictingSubmissionId
        ? { code: 'DUPLICATE_ATTEMPT', conflictingSubmissionId: err.conflictingSubmissionId }
        : {})
    });
  }
});

// 6. P2P-Style Workspace Delta Relay Store (per workspaceId) with Mandatory Firebase ID Token Cryptographic Verification
// S8-118: bounded in every dimension — per-entry TTL, per-workspace and
// global byte caps with oldest-first eviction, a workspace-count cap, and a
// per-uid POST rate limit. Previously only per-request caps existed, so the
// store grew without bound for the life of the server process.
interface WorkspaceRelayEntry { chunk: any; storedAtMs: number; bytes: number }
const workspaceChunksRelayStore = new Map<string, Map<string, WorkspaceRelayEntry>>();
const WORKSPACE_RELAY_TTL_MS = 24 * 60 * 60 * 1000;
const WORKSPACE_RELAY_MAX_WORKSPACES = 100;
const WORKSPACE_RELAY_MAX_BYTES_PER_WORKSPACE = 32 * 1024 * 1024;
const WORKSPACE_RELAY_MAX_TOTAL_BYTES = 96 * 1024 * 1024;
const workspaceRelayRateLimitBuckets = new Map<string, number[]>();
let workspaceRelayMaxPostsPerMinute = 120;
// Review14 #27: GET (up to 32MB per response) and DELETE were
// unrate-limited; only POST had a bucket.
let workspaceRelayMaxReadsPerMinute = 60;
export function __setWorkspaceRelayRateLimitForTesting(maxPosts: number, maxReads: number): void {
  workspaceRelayMaxPostsPerMinute = Math.max(1, maxPosts);
  workspaceRelayMaxReadsPerMinute = Math.max(1, maxReads);
  workspaceRelayRateLimitBuckets.clear();
}

/**
 * Review12 #8: strip a relay chunk to EXACTLY the fields
 * isValidWorkspaceChunk allows (firestore.rules hasOnly list). The
 * relay used to store the raw client object while counting only
 * payloadChunk bytes, so one chunk carrying a ~24MB extra field
 * counted as ~0 bytes and a self-registered account could flood the
 * warm instance past every byte cap. Unknown fields are dropped
 * (never stored, never returned on GET); ownerUid/ownerEmail survive
 * only as bounded strings. Returns null for a non-object chunk.
 */
export function sanitizeWorkspaceRelayChunk(chunk: any): Record<string, any> | null {
  if (!chunk || typeof chunk !== 'object' || Array.isArray(chunk)) return null;
  const clean: Record<string, any> = {
    id: chunk.id,
    categoryKey: chunk.categoryKey,
    chunkIndex: chunk.chunkIndex,
    totalChunks: chunk.totalChunks,
    updatedAtMs: chunk.updatedAtMs,
    updatedAtIso: chunk.updatedAtIso,
    deviceId: chunk.deviceId,
    payloadChunk: chunk.payloadChunk
  };
  if (typeof chunk.ownerUid === 'string' && chunk.ownerUid.length <= 128) {
    clean.ownerUid = chunk.ownerUid;
  }
  if (typeof chunk.ownerEmail === 'string' && chunk.ownerEmail.length <= 254) {
    clean.ownerEmail = chunk.ownerEmail;
  }
  return clean;
}

function pruneWorkspaceRelayStore(nowMs: number = Date.now()): void {
  for (const [wsId, docsMap] of workspaceChunksRelayStore) {
    for (const [chunkId, entry] of docsMap) {
      if (nowMs - entry.storedAtMs > WORKSPACE_RELAY_TTL_MS) docsMap.delete(chunkId);
    }
    if (docsMap.size === 0) workspaceChunksRelayStore.delete(wsId);
  }
  // Global byte cap: evict oldest entries across all workspaces.
  let totalBytes = 0;
  for (const docsMap of workspaceChunksRelayStore.values()) {
    for (const entry of docsMap.values()) totalBytes += entry.bytes;
  }
  while (totalBytes > WORKSPACE_RELAY_MAX_TOTAL_BYTES) {
    let oldestWs: string | null = null;
    let oldestChunk: string | null = null;
    let oldestAt = Infinity;
    for (const [wsId, docsMap] of workspaceChunksRelayStore) {
      for (const [chunkId, entry] of docsMap) {
        if (entry.storedAtMs < oldestAt) {
          oldestAt = entry.storedAtMs;
          oldestWs = wsId;
          oldestChunk = chunkId;
        }
      }
    }
    if (!oldestWs || !oldestChunk) break;
    const docsMap = workspaceChunksRelayStore.get(oldestWs)!;
    totalBytes -= docsMap.get(oldestChunk)?.bytes || 0;
    docsMap.delete(oldestChunk);
    if (docsMap.size === 0) workspaceChunksRelayStore.delete(oldestWs);
  }
  while (workspaceChunksRelayStore.size > WORKSPACE_RELAY_MAX_WORKSPACES) {
    const oldestWs = workspaceChunksRelayStore.keys().next().value;
    if (oldestWs === undefined) break;
    workspaceChunksRelayStore.delete(oldestWs);
  }
}

export function __getWorkspaceRelayStatsForTesting(): { workspaces: number; chunks: number; totalBytes: number } {
  pruneWorkspaceRelayStore();
  let chunks = 0;
  let totalBytes = 0;
  for (const docsMap of workspaceChunksRelayStore.values()) {
    chunks += docsMap.size;
    for (const entry of docsMap.values()) totalBytes += entry.bytes;
  }
  return { workspaces: workspaceChunksRelayStore.size, chunks, totalBytes };
}

export interface FirebaseTokenPayload {
  iss: string;
  aud: string;
  sub: string;
  user_id?: string;
  email?: string;
  exp: number;
  iat?: number;
  auth_time: number;
  [key: string]: any;
}

let cachedGoogleCerts: Record<string, string> | null = null;
let cachedGoogleCertsExpiry = 0;
// S8-139: an unknown kid in a forged JWT must not force a Google cert
// fetch on every request. Unknown-kid refreshes are cooled down, all
// fetches are time-boxed, and concurrent fetches share one flight.
const GOOGLE_CERTS_UNKNOWN_KID_COOLDOWN_MS = 60_000;
const GOOGLE_CERTS_FETCH_TIMEOUT_MS = 5_000;
let lastUnknownKidRefreshAtMs = 0;
let googleCertsFetchInFlight: Promise<Record<string, string> | null> | null = null;

export function resetGooglePublicCertsCacheForTesting(): void {
  cachedGoogleCerts = null;
  cachedGoogleCertsExpiry = 0;
  lastUnknownKidRefreshAtMs = 0;
  googleCertsFetchInFlight = null;
}

export function setGooglePublicCertsCacheForTesting(certs: Record<string, string> | null, expiryMs: number): void {
  cachedGoogleCerts = certs;
  cachedGoogleCertsExpiry = expiryMs;
}

export async function fetchGooglePublicCerts(): Promise<Record<string, string> | null> {
  if (googleCertsFetchInFlight) return googleCertsFetchInFlight;
  googleCertsFetchInFlight = fetchGooglePublicCertsOnce().finally(() => {
    googleCertsFetchInFlight = null;
  });
  return googleCertsFetchInFlight;
}

async function fetchGooglePublicCertsOnce(): Promise<Record<string, string> | null> {
  try {
    const res = await fetch(
      'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com',
      { signal: AbortSignal.timeout(GOOGLE_CERTS_FETCH_TIMEOUT_MS) }
    );
    if (!res.ok) {
      console.warn(`Failed to fetch Google public certs: HTTP ${res.status}`);
      return null;
    }
    const data = (await res.json()) as Record<string, string>;
    const cc = res.headers.get('cache-control') || '';
    const match = cc.match(/max-age=(\d+)/i);
    // Respect Cache-Control max-age directly without imposing an artificial minimum beyond declared header
    const maxAgeSeconds = match ? parseInt(match[1], 10) : 3600;
    cachedGoogleCerts = data;
    cachedGoogleCertsExpiry = Date.now() + (maxAgeSeconds * 1000);
    return data;
  } catch (err) {
    console.warn('Network error fetching Google public certs:', err);
    return null;
  }
}

export async function getGooglePublicCerts(kid?: string): Promise<Record<string, string>> {
  const now = Date.now();
  const isCacheExpired = !cachedGoogleCerts || now >= cachedGoogleCertsExpiry;

  if (isCacheExpired) {
    const freshCerts = await fetchGooglePublicCerts();
    if (!freshCerts) {
      // If certificates expired and remote fetch fails, reject token verification immediately - NEVER use expired certificates!
      cachedGoogleCerts = null;
      cachedGoogleCertsExpiry = 0;
      return {};
    }
  } else if (kid && !cachedGoogleCerts[kid]) {
    // Certificate rotation: if requested kid is missing, attempt to
    // refresh — but at most once per cooldown window (S8-139), so a
    // stream of forged tokens with random kids cannot amplify into a
    // cert fetch per request. A genuinely rotated kid is picked up
    // within the cooldown (or at cache expiry, whichever is first).
    if (now - lastUnknownKidRefreshAtMs < GOOGLE_CERTS_UNKNOWN_KID_COOLDOWN_MS) {
      return cachedGoogleCerts || {};
    }
    lastUnknownKidRefreshAtMs = now;
    const freshCerts = await fetchGooglePublicCerts();
    if (!freshCerts && now >= cachedGoogleCertsExpiry) {
      cachedGoogleCerts = null;
      cachedGoogleCertsExpiry = 0;
      return {};
    }
  }

  // Ensure we never return certificates if cache is expired
  if (now >= cachedGoogleCertsExpiry) {
    cachedGoogleCerts = null;
    return {};
  }

  return cachedGoogleCerts || {};
}

/**
 * Review17 #24: injective email -> legacy workspace id encoding.
 * The old normalisation collapsed every symbol to '_' and truncated
 * at 90 chars, so different verified emails (a.b@x / a_b@x / a-b@x,
 * or long addresses sharing a prefix) shared one workspace with full
 * read/write/delete. Escapes are prefix-free ('_' always starts an
 * escape) and nothing is truncated, so distinct emails always map to
 * distinct ids. MUST stay identical to emailToWorkspaceId in
 * src/shared/firebaseCloudSync.ts. Note: ids change vs the old scheme,
 * so pre-fix legacy relay buckets are orphaned (the relay is
 * ephemeral and the uid workspace is primary; Firestore rules already
 * deny the legacy path).
 */
export function emailToLegacyWorkspaceId(email: string): string {
  const clean = (email || '').trim().toLowerCase();
  if (!clean) return '';
  let out = 'ws_';
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (/[a-z0-9]/.test(ch)) out += ch;
    else if (ch === '_') out += '__';
    else if (ch === '.') out += '_d';
    else if (ch === '@') out += '_a';
    else if (ch === '-') out += '_h';
    else if (ch === '+') out += '_p';
    else out += `_x${clean.charCodeAt(i).toString(16).padStart(4, '0')}`;
  }
  return out;
}

export async function verifyFirebaseIdToken(
  token: string,
  expectedProjectId = 'glueck-c8621',
  certsOverride?: Record<string, string>
): Promise<{
  isValid: boolean;
  payload: FirebaseTokenPayload | null;
  error?: string;
}> {
  if (!token || typeof token !== 'string') {
    return { isValid: false, payload: null, error: 'Token is missing or empty' };
  }
  // S8-139: bound token size before any parsing/crypto work. Real
  // Firebase ID tokens are ~1-2 KB even with custom claims.
  if (token.length > 16384) {
    return { isValid: false, payload: null, error: 'Token is too large' };
  }

  const parts = token.split('.');
  if (parts.length !== 3) {
    return { isValid: false, payload: null, error: 'Malformed JWT format: Expected 3 dot-separated segments' };
  }

  // 1. Parse and validate JWT Header
  let header: { alg?: string; kid?: string; typ?: string };
  try {
    const headerStr = Buffer.from(parts[0], 'base64url').toString('utf8');
    header = JSON.parse(headerStr);
  } catch {
    return { isValid: false, payload: null, error: 'Malformed JWT header' };
  }

  if (!header || typeof header !== 'object') {
    return { isValid: false, payload: null, error: 'JWT header is not an object' };
  }

  if (header.alg !== 'RS256') {
    return { isValid: false, payload: null, error: `Invalid signing algorithm: Expected RS256, got ${header.alg}` };
  }

  if (!header.kid || typeof header.kid !== 'string' || header.kid.trim() === '' || header.kid.length > 128) {
    return { isValid: false, payload: null, error: 'Missing or empty kid in JWT header' };
  }

  // 2. Retrieve public certificate (mandatory, with key rotation handling)
  let cert: string | undefined;
  if (certsOverride) {
    cert = certsOverride[header.kid];
  } else {
    const certs = await getGooglePublicCerts(header.kid);
    cert = certs[header.kid];
  }

  if (!cert) {
    return {
      isValid: false,
      payload: null,
      error: `Matching Google public certificate unavailable for kid: ${header.kid}`
    };
  }

  // 3. Cryptographic Signature Verification (MANDATORY - NEVER ACCEPT UNVERIFIED TOKEN)
  try {
    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${parts[0]}.${parts[1]}`);
    const isSignatureValid = verifier.verify(cert, parts[2], 'base64url');
    if (!isSignatureValid) {
      return {
        isValid: false,
        payload: null,
        error: 'Cryptographic signature verification failed: Signature does not match public key'
      };
    }
  } catch (verifyErr: any) {
    return {
      isValid: false,
      payload: null,
      error: `Cryptographic signature verification error: ${verifyErr?.message || 'Verification exception'}`
    };
  }

  // 4. Parse and validate JWT Payload Claims (Only evaluated after signature is cryptographically verified)
  let payload: FirebaseTokenPayload;
  try {
    const payloadStr = Buffer.from(parts[1], 'base64url').toString('utf8');
    payload = JSON.parse(payloadStr);
  } catch {
    return { isValid: false, payload: null, error: 'Malformed JWT payload' };
  }

  if (!payload || typeof payload !== 'object') {
    return { isValid: false, payload: null, error: 'JWT payload is not an object' };
  }

  const nowSec = Math.floor(Date.now() / 1000);

  // Audience must match Firebase project ID
  if (payload.aud !== expectedProjectId) {
    return {
      isValid: false,
      payload: null,
      error: `Invalid token audience: Expected ${expectedProjectId}, got ${payload.aud}`
    };
  }

  // Issuer must match https://securetoken.google.com/<projectId>
  if (payload.iss !== `https://securetoken.google.com/${expectedProjectId}`) {
    return {
      isValid: false,
      payload: null,
      error: `Invalid token issuer: Expected https://securetoken.google.com/${expectedProjectId}, got ${payload.iss}`
    };
  }

  // Subject (UID) must be non-empty string <= 128 chars
  if (!payload.sub || typeof payload.sub !== 'string' || payload.sub.length > 128) {
    return { isValid: false, payload: null, error: 'Invalid or missing token subject (sub/uid)' };
  }

  // Expiration check (with 5 seconds grace for minor clock drift)
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec - 5) {
    return { isValid: false, payload: null, error: 'Token has expired' };
  }

  // Issued at (iat) check (tolerance up to 60s in future for clock skew)
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 60) {
    return { isValid: false, payload: null, error: 'Token issued in the future (iat)' };
  }

  // Mandatory auth_time check: must be a valid finite number and cannot be in the future (within 60s tolerance)
  if (typeof payload.auth_time !== 'number' || !Number.isFinite(payload.auth_time)) {
    return { isValid: false, payload: null, error: 'Missing or invalid mandatory token auth_time' };
  }
  if (payload.auth_time > nowSec + 60) {
    return { isValid: false, payload: null, error: 'Token auth_time is in the future' };
  }

  return { isValid: true, payload };
}

app.all('/api/workspace/delta', async (req, res) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');

  // 1. Extract Bearer token from Authorization header
  const authHeader = req.headers.authorization || '';
  const token = extractBearerToken(authHeader);

  if (!token) {
    return res.status(401).json({
      error: 'Unauthorized: Valid Firebase ID token is required to access workspace relay.'
    });
  }

  // 2. Verify token claims and signature
  const verification = await verifyFirebaseIdToken(token);
  if (!verification.isValid || !verification.payload) {
    return res.status(401).json({
      error: 'Unauthorized: Invalid Firebase ID token'
    });
  }

  const authenticatedUid = verification.payload.sub;
  // Tenth review #8: the legacy ws_<email> workspace is an identity
  // claim on that mailbox — only a VERIFIED email may claim it. An
  // unverified email/password signup naming the teacher's address
  // used to read/write/delete the teacher's relay workspace.
  const legacyId =
    verification.payload.email && verification.payload.email_verified === true
      ? emailToLegacyWorkspaceId(verification.payload.email)
      : null;
  const allowedWorkspaceIds = new Set<string>([authenticatedUid]);
  if (legacyId) allowedWorkspaceIds.add(legacyId);

  // 3. Handle GET
  if (req.method === 'GET') {
    const relayReadCheck = checkSlidingWindowLimit(
      workspaceRelayRateLimitBuckets,
      `${authenticatedUid}:get`,
      workspaceRelayMaxReadsPerMinute
    );
    if (!relayReadCheck.allowed) {
      res.setHeader('Retry-After', String(relayReadCheck.retryAfterSeconds || 60));
      return res.status(429).json({ error: 'Too many workspace relay reads. Please wait a minute.' });
    }
    const workspaceId = String(req.query.workspaceId || '').trim();
    if (!workspaceId) {
      return res.status(400).json({ error: 'Missing workspaceId' });
    }
    if (!allowedWorkspaceIds.has(workspaceId)) {
      return res.status(403).json({ error: 'Forbidden: You do not have permission to read this workspace relay.' });
    }
    // Review13 #36: GETs are rate-limited like POSTs, and callers may
    // page with ?limit=&cursor= (chunk id) instead of pulling the
    // whole ~32MB workspace every time. No limit = legacy full read
    // (the current sync client expects every chunk in one response;
    // truncating it silently would lose sync data).
    const relayGetCheck = checkSlidingWindowLimit(
      workspaceRelayRateLimitBuckets,
      `get:${authenticatedUid}`,
      workspaceRelayMaxPostsPerMinute
    );
    if (!relayGetCheck.allowed) {
      res.setHeader('Retry-After', String(relayGetCheck.retryAfterSeconds || 60));
      return res.status(429).json({ error: 'Too many workspace relay reads. Please wait a minute.' });
    }
    pruneWorkspaceRelayStore();
    const docsMap = workspaceChunksRelayStore.get(workspaceId);
    const allDocs = docsMap ? Array.from(docsMap.values()).map((entry) => entry.chunk) : [];
    if (req.query.limit !== undefined || req.query.cursor !== undefined) {
      const limit = Math.max(1, Math.min(200, Math.floor(Number(req.query.limit) || 50)));
      const cursor = String(req.query.cursor || '');
      // Review16 #38 + Review17 #22 (merged): an unknown/evicted/
      // deleted cursor must never silently restart from page 1
      // (findIndex -1 + 1 = 0). The explicit 410 tells the client to
      // restart pagination deliberately instead of treating an empty
      // page as the end and silently losing the remaining docs.
      const cursorIndex = cursor ? allDocs.findIndex((d: any) => String(d?.id || '') === cursor) : -1;
      if (cursor && cursorIndex < 0) {
        return res.status(410).json({
          success: false,
          error: 'Workspace relay cursor is no longer available; restart pagination.',
          code: 'CURSOR_EXPIRED'
        });
      }
      const start = cursor ? cursorIndex + 1 : 0;
      const docs = allDocs.slice(start, start + limit);
      const hasMore = start + docs.length < allDocs.length;
      return res.json({
        success: true,
        docs,
        hasMore,
        nextCursor: hasMore && docs.length > 0 ? String(docs[docs.length - 1]?.id || '') : null,
        total: allDocs.length
      });
    }
    return res.json({ success: true, docs: allDocs });
  }

  // 4. Handle POST
  if (req.method === 'POST') {
    // FIX165-J (team15 P2): relay writes are teacher-only, same gate
    // as publishing. Any self-registered account could otherwise post
    // 10M-char deltas at 120/min and fill the global relay caps,
    // evicting the teacher's sync chunks (oldest-first across ALL
    // workspaces). GET/DELETE stay owner-scoped: they can only touch
    // the caller's own workspace and cannot fill the store.
    if (!isTeacherPublishAllowed(authenticatedUid)) {
      return res.status(403).json({ error: 'Forbidden: Workspace relay writes are teacher-only.' });
    }
    const relayCheck = checkSlidingWindowLimit(
      workspaceRelayRateLimitBuckets,
      `${authenticatedUid}:post`,
      workspaceRelayMaxPostsPerMinute
    );
    if (!relayCheck.allowed) {
      res.setHeader('Retry-After', String(relayCheck.retryAfterSeconds || 60));
      return res.status(429).json({ error: 'Too many workspace relay posts. Please wait a minute.' });
    }
    const { workspaceId, chunks } = req.body || {};
    if (!workspaceId || !Array.isArray(chunks)) {
      return res.status(400).json({ error: 'Invalid delta payload' });
    }
    if (!allowedWorkspaceIds.has(workspaceId)) {
      return res.status(403).json({ error: 'Forbidden: You do not have permission to write to this workspace relay.' });
    }

    // Validate every chunk against the same shape as the Firestore rules'
    // isValidWorkspaceChunk() and cap count/size: the relay stores chunks in
    // process memory, so an unbounded POST could exhaust it.
    const MAX_DELTA_CHUNKS = 200;
    const MAX_CHUNK_CHARS = 750000;
    const MAX_TOTAL_CHUNK_CHARS = 10000000;
    if (chunks.length > MAX_DELTA_CHUNKS) {
      return res.status(413).json({ error: `Too many chunks: at most ${MAX_DELTA_CHUNKS} per request` });
    }
    let totalChars = 0;
    for (const chunk of chunks) {
      const validChunk =
        chunk &&
        typeof chunk === 'object' &&
        typeof chunk.id === 'string' &&
        chunk.id.length >= 1 &&
        chunk.id.length <= 128 &&
        typeof chunk.categoryKey === 'string' &&
        chunk.categoryKey.length >= 1 &&
        chunk.categoryKey.length <= 100 &&
        Number.isFinite(chunk.chunkIndex) &&
        chunk.chunkIndex >= 0 &&
        chunk.chunkIndex <= 200 &&
        Number.isFinite(chunk.totalChunks) &&
        chunk.totalChunks >= 1 &&
        chunk.totalChunks <= 200 &&
        Number.isFinite(chunk.updatedAtMs) &&
        chunk.updatedAtMs >= 0 &&
        typeof chunk.updatedAtIso === 'string' &&
        chunk.updatedAtIso.length >= 1 &&
        chunk.updatedAtIso.length <= 64 &&
        typeof chunk.deviceId === 'string' &&
        chunk.deviceId.length >= 1 &&
        chunk.deviceId.length <= 100 &&
        typeof chunk.payloadChunk === 'string' &&
        chunk.payloadChunk.length <= MAX_CHUNK_CHARS;
      if (!validChunk) {
        return res.status(400).json({ error: 'Invalid workspace chunk: chunk shape does not match isValidWorkspaceChunk' });
      }
      totalChars += chunk.payloadChunk.length;
      if (totalChars > MAX_TOTAL_CHUNK_CHARS) {
        return res.status(413).json({ error: 'Delta payload too large' });
      }
      // Verify chunk ownership to prevent chunk injection
      if (chunk?.ownerUid && chunk.ownerUid !== authenticatedUid) {
        return res.status(403).json({ error: 'Forbidden: Injected chunk ownerUid does not match authenticated user.' });
      }
    }

    pruneWorkspaceRelayStore();
    let docsMap = workspaceChunksRelayStore.get(workspaceId);
    if (!docsMap) {
      docsMap = new Map<string, WorkspaceRelayEntry>();
      workspaceChunksRelayStore.set(workspaceId, docsMap);
    }
    const nowMs = Date.now();
    for (const chunk of chunks) {
      // Review12 #8: store ONLY the allowlisted fields and count the
      // actual serialized size of what is retained.
      const cleanChunk = sanitizeWorkspaceRelayChunk(chunk);
      if (cleanChunk && cleanChunk.id) {
        docsMap.set(cleanChunk.id, {
          chunk: cleanChunk,
          storedAtMs: nowMs,
          bytes: Buffer.byteLength(JSON.stringify(cleanChunk), 'utf8')
        });
      }
    }
    // Per-workspace byte cap: evict this workspace's oldest chunks first.
    let workspaceBytes = 0;
    for (const entry of docsMap.values()) workspaceBytes += entry.bytes;
    while (workspaceBytes > WORKSPACE_RELAY_MAX_BYTES_PER_WORKSPACE && docsMap.size > 0) {
      let oldestChunk: string | null = null;
      let oldestAt = Infinity;
      for (const [chunkId, entry] of docsMap) {
        if (entry.storedAtMs < oldestAt) {
          oldestAt = entry.storedAtMs;
          oldestChunk = chunkId;
        }
      }
      if (!oldestChunk) break;
      workspaceBytes -= docsMap.get(oldestChunk)?.bytes || 0;
      docsMap.delete(oldestChunk);
    }
    if (docsMap.size === 0) workspaceChunksRelayStore.delete(workspaceId);
    pruneWorkspaceRelayStore(nowMs);
    // Review16 #38: storedCount reported chunks.length (submitted)
    // even when eviction/prune had already dropped some of them —
    // fake success the sync client trusted. Count what is actually
    // retained after every cap ran, and fail honestly on partial loss.
    const retainedMap = workspaceChunksRelayStore.get(workspaceId);
    const submittedIds = new Set(chunks.map((c: any) => String(c.id)));
    const retainedCount = [...submittedIds].filter((id) => retainedMap?.has(id)).length;
    if (retainedCount < submittedIds.size) {
      return res.status(507).json({
        success: false,
        error: 'Workspace relay storage cap reached; not all chunks were retained.',
        code: 'RELAY_STORAGE_FULL',
        storedCount: retainedCount,
        submittedCount: submittedIds.size,
        evictedCount: submittedIds.size - retainedCount
      });
    }
    return res.json({ success: true, storedCount: retainedCount, submittedCount: submittedIds.size });
  }

  // 5. Handle DELETE
  if (req.method === 'DELETE') {
    const relayDeleteCheck = checkSlidingWindowLimit(
      workspaceRelayRateLimitBuckets,
      `${authenticatedUid}:delete`,
      workspaceRelayMaxReadsPerMinute
    );
    if (!relayDeleteCheck.allowed) {
      res.setHeader('Retry-After', String(relayDeleteCheck.retryAfterSeconds || 60));
      return res.status(429).json({ error: 'Too many workspace relay deletes. Please wait a minute.' });
    }
    const workspaceId = String(req.query.workspaceId || '').trim();
    if (!workspaceId) {
      return res.status(400).json({ error: 'Missing workspaceId' });
    }
    if (!allowedWorkspaceIds.has(workspaceId)) {
      return res.status(403).json({ error: 'Forbidden: You do not have permission to delete this workspace relay.' });
    }
    const had = workspaceChunksRelayStore.has(workspaceId);
    workspaceChunksRelayStore.delete(workspaceId);
    return res.json({ success: true, cleared: had });
  }

  // Review16 #38: unsupported methods reported fake success.
  return res.status(405).json({ success: false, error: 'Method not allowed' });
});



// Register authenticated server-side Grain Personal API proxy routes
registerGrainServerRoutes(app, verifyFirebaseIdToken);

// Register authenticated server-side Zoom Server-to-Server OAuth & Meeting proxy routes
registerZoomServerRoutes(app, verifyFirebaseIdToken);

// Review21 team11: an unknown /api/* path (or a known path with an
// unhandled method) must answer JSON 404 here. Without this it fell
// through to the self-hosted server's SPA catch-all (server.ts
// app.get('*') -> index.html with HTTP 200), so a mistyped/removed API
// route looked like success to clients parsing the body, and on
// Vercel it returned Express's default HTML 404. Registered last, so
// every real route above still wins; non-/api paths are untouched
// (the SPA/static layer owns them).
app.use('/api', (_req, res) => {
  res.status(404).json({ success: false, error: 'Not found' });
});

export default app;



