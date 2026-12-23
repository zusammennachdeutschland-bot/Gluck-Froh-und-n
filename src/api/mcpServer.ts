/**
 * MCP server for the Gluck teacher app — one Streamable HTTP endpoint
 * (POST /api/mcp) serving Muse, Gemini (AI Studio) and Instinct.
 *
 * Architecture (see ~/workspace/review/mcp-plan-ar.md):
 *   AI client --Bearer token--> this server --Admin SDK--> Firestore
 *   Reads come from the teacher-published parent-portal snapshots
 *   (parent_portal_snapshots) and the published learning sets
 *   (lernstudio_sets). Writes NEVER touch app state directly: each write
 *   tool queues ONE doc in the `teacher_commands` inbox; the teacher app
 *   listens, shows a confirmation card, and only executes on the
 *   teacher's on-device tap.
 *
 * Transport note (SDK v2, @modelcontextprotocol/server 2.4.0): the v1
 * `StreamableHTTPServerTransport` class does not exist in this SDK
 * version. The v2 entry point is `createMcpHandler(factory)`, which
 * builds a fresh McpServer per HTTP request (stateless) and serves it
 * through a web-standard `fetch(request, { parsedBody })` handler — the
 * `parsedBody` option exists exactly for bodies already parsed by
 * `express.json()`. A small adapter below converts Express req/res to a
 * WHATWG Request/Response. GET on the endpoint is answered 405 by the
 * handler itself (stateless legacy posture); the Express wrapper also
 * rejects non-POST methods before auth so the 405 is unconditional.
 *
 * Auth: one Bearer token per client, from env vars ONLY
 * (MCP_TOKEN_MUSE / MCP_TOKEN_GEMINI / MCP_TOKEN_INSTINCT). Compared in
 * constant time (sha256 both sides, then timingSafeEqual). FAIL CLOSED:
 * when no token env var is set at all, every request is rejected 401.
 * Env is read per request, never once at module load, so tests can set
 * tokens. Tokens are never logged.
 *
 * NEVER import this file from frontend client code.
 */

import crypto from 'node:crypto';
import { createMcpHandler, McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import {
  TEACHER_COMMANDS_COLLECTION,
  TEACHER_COMMAND_TTL_MS,
  TEACHER_COMMAND_MAX_STRING_CHARS,
  TEACHER_COMMAND_MAX_PAYLOAD_CHARS,
  type TeacherCommandDoc,
  type TeacherCommandType
} from '../shared/teacherCommands.js';
import {
  getAuthoritativeFirestore,
  getAuthoritativePublishedSet,
  getParentPortalSnapshot,
  listAllSubmissionsByOwner,
  listAuthoritativeAssignmentsDetailed,
  listAuthoritativePublishedSets,
  listHomeworkSubmissionConflicts,
  listPortalTokensByOwnerDetailed,
  listPortalTokensForExport
} from '../server/firebaseAdmin.js';
import type { ParentPortalSnapshotDoc } from '../shared/parentPortalTypes.js';
import { FINANCE_SNAPSHOTS_COLLECTION } from '../shared/financeSnapshotTypes.js';
import type { FinanceSnapshot } from '../shared/financeSnapshotTypes.js';
import type { GradeLevel } from '../types/index.js';

// Applies [pattern, replacement] pairs in order — the loop form of a long
// .replace() chain (giant chains overflow tsc's stack; see TSC-FIX D).
const applyReplacements = (
  value: string,
  replacements: ReadonlyArray<readonly [RegExp, string | ((substring: string, ...args: any[]) => string)]>,
): string => {
  let result = value;
  for (const [pattern, replacement] of replacements) {
    result = typeof replacement === 'string'
      ? result.replace(pattern, replacement)
      : result.replace(pattern, replacement);
  }
  return result;
};


// ============================================================================
// Auth (per-request env reads; constant-time compare; fail closed)
// ============================================================================

export type McpClientId = 'muse' | 'gemini' | 'instinct';

const MCP_CLIENT_TOKENS: Array<{ envVar: string; clientId: McpClientId }> = [
  { envVar: 'MCP_TOKEN_MUSE', clientId: 'muse' },
  { envVar: 'MCP_TOKEN_GEMINI', clientId: 'gemini' },
  { envVar: 'MCP_TOKEN_INSTINCT', clientId: 'instinct' }
];

function sha256(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

function tokensEqual(presented: string, expected: string): boolean {
  // Hash both sides first so timingSafeEqual always sees equal lengths.
  return crypto.timingSafeEqual(sha256(presented), sha256(expected));
}

/** True when at least one client token env var is set (non-empty). */
export function isMcpAuthConfigured(): boolean {
  return MCP_CLIENT_TOKENS.some(({ envVar }) => {
    const value = process.env[envVar];
    // R23R8: a whitespace-only env value is not a configured token.
    return typeof value === 'string' && value.trim().length > 0;
  });
}

/**
 * Match the Authorization: Bearer <token> header against the configured
 * client tokens. Returns the matched client id, or null for a missing,
 * malformed or unknown token. The 401 message is deliberately generic:
 * it never says which client (if any) was expected.
 */
export function authenticateMcpRequest(req: any): McpClientId | null {
  const header = req?.headers?.authorization;
  if (typeof header !== 'string') return null;
  // Team38: auth scheme is case-insensitive (RFC 9110); presented token
  // is length-capped before hashing.
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  if (!match) return null;
  const presented = match[1].trim();
  if (!presented || presented.length > 1024) return null;
  // Team38: compare against EVERY configured token without early exit
  // (timing must not reveal which client matched / its position), and
  // fail closed when the same token value is configured for two
  // clients — createdBy attribution would otherwise be a guess.
  let matched: McpClientId | null = null;
  let ambiguous = false;
  for (const { envVar, clientId } of MCP_CLIENT_TOKENS) {
    // R23R8: env values pasted into Vercel often carry a trailing
    // newline/space; the presented token is trimmed, so trim the
    // expected side too or that client can never authenticate.
    const expected = process.env[envVar]?.trim();
    if (typeof expected === 'string' && expected.length > 0 && tokensEqual(presented, expected)) {
      if (matched !== null && matched !== clientId) ambiguous = true;
      matched = clientId;
    }
  }
  return ambiguous ? null : matched;
}

// ============================================================================
// Rate limit: 60/min/IP, sliding window (mirrors checkParentPortalRateLimit
// in expressApp.ts — separate bucket map, same shape).
// ============================================================================

const MCP_RATE_LIMIT_MAX = 60;
const MCP_RATE_LIMIT_WINDOW_MS = 60 * 1000;

let mcpRateLimitMaxRequests = MCP_RATE_LIMIT_MAX;
let mcpRateLimitWindowMs = MCP_RATE_LIMIT_WINDOW_MS;
const mcpRateLimitBuckets = new Map<string, number[]>();
// F21 (fourth pass, same root cause as L22): the MCP bucket map grew
// forever per serverless instance — entries were filtered on access but
// keys were never deleted. Mirror the expressApp L22 fix: once the map
// passes its cap, expired buckets are swept and the oldest-inserted keys
// are evicted. The cap is far above the real client population, so
// eviction only ever drops cold entries.
let mcpRateLimitBucketMapMaxKeys = 5000;

/** Test hook: lowers the bucket-map cap so eviction is observable. */
export function __setMcpRateLimitBucketCapForTesting(maxKeys: number): void {
  mcpRateLimitBucketMapMaxKeys = Math.max(1, maxKeys);
}

/** Test hook: current bucket-map size. */
export function __getMcpRateLimitBucketCountForTesting(): number {
  return mcpRateLimitBuckets.size;
}

/**
 * Drops fully-expired buckets, then oldest-inserted keys, until the map
 * is back under its cap. Only runs when the map is over the cap, so the
 * per-request cost is a single size comparison in the common case.
 * (Same shape as evictStaleRateLimitBuckets in expressApp.ts — kept
 * local because expressApp imports this module, so importing the helper
 * from there would be a cycle.)
 */
function evictStaleMcpRateLimitBuckets(cutoffMs: number): void {
  // The map must stay bounded AT the cap — evicting down to cap-1
  // makes room for the key the caller is about to insert.
  if (mcpRateLimitBuckets.size < mcpRateLimitBucketMapMaxKeys) return;
  for (const [key, timestamps] of mcpRateLimitBuckets) {
    if (!timestamps.some((ts) => ts > cutoffMs)) mcpRateLimitBuckets.delete(key);
    if (mcpRateLimitBuckets.size < mcpRateLimitBucketMapMaxKeys) return;
  }
  while (mcpRateLimitBuckets.size >= mcpRateLimitBucketMapMaxKeys) {
    const oldestKey = mcpRateLimitBuckets.keys().next().value;
    if (oldestKey === undefined) break;
    mcpRateLimitBuckets.delete(oldestKey);
  }
}

export function __setMcpRateLimitForTesting(maxRequests: number, windowMs = 60000): void {
  mcpRateLimitMaxRequests = Math.max(1, maxRequests);
  mcpRateLimitWindowMs = Math.max(100, windowMs);
  mcpRateLimitBuckets.clear();
}

export function __resetMcpRateLimitForTesting(): void {
  mcpRateLimitMaxRequests = MCP_RATE_LIMIT_MAX;
  mcpRateLimitWindowMs = MCP_RATE_LIMIT_WINDOW_MS;
  mcpRateLimitBucketMapMaxKeys = 5000;
  mcpRateLimitBuckets.clear();
}

function checkMcpRateLimit(bucketKey: string): { allowed: boolean; retryAfterSeconds?: number } {
  const now = Date.now();
  const cutoff = now - mcpRateLimitWindowMs;
  // F21: evict stale buckets before inserting, so the map stays bounded.
  // R23R9: only a NEW key grows the map. Evicting for an existing key
  // could evict the caller's own (oldest-inserted, at-limit) bucket and
  // reset its counter — a limit bypass under map pressure.
  if (!mcpRateLimitBuckets.has(bucketKey)) evictStaleMcpRateLimitBuckets(cutoff);
  const existing = (mcpRateLimitBuckets.get(bucketKey) || []).filter((ts) => ts > cutoff);
  // R23R9: touch — Map.set on an existing key keeps its insertion
  // position, so eviction dropped active oldest-inserted clients
  // instead of cold ones. Re-insert so eviction is least-recently-used.
  mcpRateLimitBuckets.delete(bucketKey);
  if (existing.length >= mcpRateLimitMaxRequests) {
    const oldest = existing[0] || now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + mcpRateLimitWindowMs - now) / 1000));
    mcpRateLimitBuckets.set(bucketKey, existing);
    return { allowed: false, retryAfterSeconds };
  }
  existing.push(now);
  mcpRateLimitBuckets.set(bucketKey, existing);
  return { allowed: true };
}

function getMcpClientIp(req: any): string {
  // Same trust model as expressApp: `trust proxy` is 1, so req.ip is the
  // address the Vercel edge appended. Fall back to the LAST XFF entry and
  // then the socket address (mirrors getHomeworkClientIp).
  try {
    const trustedIp = typeof req.ip === 'string' ? req.ip.trim() : '';
    if (trustedIp) return trustedIp;
  } catch {}
  try {
    const forwarded = String(req.headers?.['x-forwarded-for'] || '')
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);
    const trustProxy = process.env.VERCEL === '1' || !!process.env.VERCEL_ENV || process.env.TRUST_PROXY === '1' || process.env.NODE_ENV === 'test' || process.env.NODE_ENV === 'development';
    if (forwarded.length > 0 && trustProxy) return forwarded[forwarded.length - 1]; // R14-30
    const sockAddr = req?.socket?.remoteAddress || req?.connection?.remoteAddress;
    if (sockAddr) return String(sockAddr);
  } catch {}
  return 'unknown';
}

// ============================================================================
// Tool result helpers
// ============================================================================

type ToolTextResult = {
  content: Array<{ type: 'text'; text: string }>;
  isError?: boolean;
};

function textResult(data: unknown): ToolTextResult {
  return {
    content: [{ type: 'text', text: typeof data === 'string' ? data : JSON.stringify(data, null, 2) }]
  };
}

function errorResult(message: string): ToolTextResult {
  return { content: [{ type: 'text', text: message }], isError: true };
}

const UNKNOWN_STUDENT_ERROR = 'Unknown studentId — call list_students first to get valid student ids.';
const UNKNOWN_GROUP_ERROR = 'Unknown groupId — call list_students first to see the students and their groups.';

/** Publisher cap: each snapshot's paymentHistory keeps only the 5 newest
 * paid entries (parentPortalSnapshotPublisher.ts: `merged.slice(0, 5)`).
 * get_finance_summary uses it to decide whether the cap may hide a
 * payment in the queried months (see the Fix #3 comment there). */
const PAYMENT_HISTORY_CAP_PER_STUDENT = 5;

/** Owner-scoped reads fail closed without MCP_TEACHER_UID, exactly like
 * queueTeacherCommand / get_pending_commands. Returns the trimmed uid, or
 * an error result when it is not configured. */
function getOwnerUidOrError(): string | ToolTextResult {
  const ownerUid = process.env.MCP_TEACHER_UID;
  if (typeof ownerUid !== 'string' || ownerUid.trim().length === 0) {
    return errorResult(
      'MCP_TEACHER_UID is not configured on the server, so this data cannot be listed. Ask the teacher to set it and try again.'
    );
  }
  return ownerUid.trim();
}

function isErrorResult(value: string | ToolTextResult): value is ToolTextResult {
  return typeof value !== 'string';
}

/** Strict YYYY-MM-DD: regex + real calendar date (rejects 2026-02-30). */
function isValidDate(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/** Strict YYYY-MM (01-12). */
function isValidMonth(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

/**
 * Review17 #29: the teacher's month is the Africa/Cairo month, not UTC.
 * In the first hours of a Cairo month the UTC month is still the
 * previous one, so the default finance summary presented last month
 * as current. en-CA gives YYYY-MM-DD in the given zone.
 */
export function cairoMonthString(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  })
    .format(now)
    .slice(0, 7);
}

function previousMonth(month: string): string {
  const year = Number(month.slice(0, 4));
  const mon = Number(month.slice(5, 7));
  const prev = mon === 1 ? { y: year - 1, m: 12 } : { y: year, m: mon - 1 };
  return `${prev.y}-${String(prev.m).padStart(2, '0')}`;
}

// ============================================================================
// Read data access (Admin SDK helpers + snapshot collection)
// ============================================================================

// Finance snapshot shape lives in src/shared/financeSnapshotTypes.ts
// (pure types + collection name, no imports) so the app publisher and
// this server share the one definition without pulling the browser
// Firestore client into the serverless bundle.

/**
 * S7-67: owner-scoped + bounded. The old whole-collection get() leaked
 * any future second teacher's students to MCP clients and burned a
 * full-collection read per call. Owner = MCP_TEACHER_UID (the same env
 * the finance/command tools already require — Abdo's uid); unset fails
 * closed by throwing, which callers surface as a read error. The
 * publisher stamps ownerUid on every snapshot; a pre-ownerUid snapshot
 * (if any survives) reappears after one republication
 * ("Alle Daten aktualisieren"). Limit 500 >> the ~29-student roster.
 */
const MCP_SNAPSHOT_LIST_LIMIT = 500;
/**
 * army22 #9: probe one past the cap so truncation is SIGNALLED, never
 * silent — every consumer presenting totals/counts as complete now
 * carries snapshotsTruncated (export: truncated.snapshots), mirroring
 * the Review18 #26 token fix.
 */
async function listAllSnapshotsDetailed(): Promise<{
  snapshots: ParentPortalSnapshotDoc[];
  truncated: boolean;
  docsRead: number;
}> {
  const ownerUid = getOwnerUidOrError();
  if (isErrorResult(ownerUid)) {
    throw new Error('MCP_TEACHER_UID is not configured');
  }
  const db = getAuthoritativeFirestore();
  const snap = await db
    .collection('parent_portal_snapshots')
    .where('ownerUid', '==', ownerUid)
    .limit(MCP_SNAPSHOT_LIST_LIMIT + 1)
    .get();
  const docs: any[] = snap.docs || [];
  const truncated = docs.length > MCP_SNAPSHOT_LIST_LIMIT;
  const snapshots = docs
    .slice(0, MCP_SNAPSHOT_LIST_LIMIT)
    .map((d: any) => d.data())
    .filter((s: any) => s && s.ownerUid === ownerUid && typeof s.studentId === 'string' && s.student && typeof s.student.name === 'string');
  return { snapshots, truncated, docsRead: Math.min(docs.length, MCP_SNAPSHOT_LIST_LIMIT) };
}

async function listAllSnapshots(): Promise<ParentPortalSnapshotDoc[]> {
  return (await listAllSnapshotsDetailed()).snapshots;
}

/**
 * list_students allowlist: ONLY id / name / grade / level / group.
 * Never phone numbers, payment details, or tokens.
 */
function studentSummary(snap: ParentPortalSnapshotDoc): {
  id: string;
  name: string;
  grade: string | null;
  level: string | null;
  group: string;
} {
  return {
    id: snap.studentId,
    name: snap.student?.name ?? '',
    grade: snap.student?.grade ?? null,
    level: snap.level?.current ?? null,
    group: snap.student?.groupName ?? ''
  };
}

function paymentSummary(snap: ParentPortalSnapshotDoc): {
  studentId: string;
  name: string;
  group: string;
  paid: boolean;
  payment: { status: string; amountDue: number };
  cycle: { current: number; total: number } | null;
  lastPayment: { date: string; amount: number } | null;
  paymentHistory: Array<{ date: string; amount: number }>;
} {
  const status = String(snap.payment?.status ?? 'pending');
  return {
    studentId: snap.studentId,
    name: snap.student?.name ?? '',
    group: snap.student?.groupName ?? '',
    paid: status === 'paid',
    payment: { status, amountDue: Number(snap.payment?.amountDue ?? 0) },
    cycle: snap.cycle ?? null,
    lastPayment: snap.lastPayment ?? null,
    paymentHistory: Array.isArray(snap.paymentHistory) ? snap.paymentHistory : []
  };
}

function nextLessonsOf(snap: ParentPortalSnapshotDoc): Array<{ date: string; time: string; type: string; title: string }> {
  if (Array.isArray(snap.nextLessons) && snap.nextLessons.length > 0) return snap.nextLessons;
  if (snap.nextLesson) return [snap.nextLesson];
  return [];
}

async function loadSnapshotOrError(studentId: string): Promise<ParentPortalSnapshotDoc | ToolTextResult> {
  // S7-67: same owner scope for single reads — another teacher's
  // studentId must read as unknown, never as data.
  const ownerUid = getOwnerUidOrError();
  if (isErrorResult(ownerUid)) return ownerUid;
  let snap: ParentPortalSnapshotDoc | null;
  try {
    snap = await getParentPortalSnapshot(studentId, ownerUid);
  } catch {
    return errorResult('Could not read student data right now. Try again later.');
  }
  if (!snap || snap.ownerUid !== ownerUid) return errorResult(UNKNOWN_STUDENT_ERROR);
  return snap;
}

/** Narrow the loadSnapshotOrError union: `in` alone cannot narrow an
 * optional property, so check the value explicitly. */
function isToolError(value: ParentPortalSnapshotDoc | ToolTextResult): value is ToolTextResult {
  return (value as ToolTextResult).isError === true;
}

// ============================================================================
// Write path: one queue handler shared by all 27 command tools
// ============================================================================

/**
 * N9-C2: canonical JSON for idempotency-key derivation — object keys
 * sorted recursively, so two payloads that differ only in key order
 * hash the same. (firebaseAdmin has its own copy; this one stays local
 * to the MCP server.)
 */
function stableStringifyForIdempotency(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringifyForIdempotency(item)).join(',')}]`;
  }
  const keys = Object.keys(value as Record<string, unknown>)
    .filter((k) => (value as Record<string, unknown>)[k] !== undefined)
    .sort();
  return `{${keys
    .map((k) => `${JSON.stringify(k)}:${stableStringifyForIdempotency((value as Record<string, unknown>)[k])}`)
    .join(',')}}`;
}

/**
 * Review16 #37: identical retries within 10 minutes of the original
 * command's createdAt dedupe (sliding window). The old fixed 10-minute
 * BUCKET in the key broke at the boundary: a retry 1 minute later
 * across a bucket edge minted a second confirmation card.
 */
const IDEMPOTENCY_WINDOW_MS = 10 * 60 * 1000;

/**
 * N9-C2: derive the idempotency key for a queued command. A client may
 * pass its own `idempotencyKey` string in the payload (a future schema
 * addition; zod strips unknown keys today, so clients cannot send one
 * yet — the derived key covers retries until then). Otherwise the key
 * is a hash of type + canonical payload (no time bucket — Review16
 * #37), so an MCP client retry after a timeout — or the AI re-issuing
 * the same call — lands on the same doc instead of a second pending
 * card. The queue handler chains past decided or >10-minute-old
 * pending docs, so a genuinely new identical action still queues.
 */
function deriveCommandIdempotencyKey(
  type: TeacherCommandType,
  payload: Record<string, unknown>
): string {
  const clientKey =
    typeof payload.idempotencyKey === 'string' && payload.idempotencyKey.trim()
      ? payload.idempotencyKey.trim()
      : null;
  if (clientKey) {
    // Review19 #15: firestore.rules caps idempotencyKey at 512 chars —
    // a long client key would make every device write-back fail. Keep
    // short keys readable, hash long ones to a bounded form.
    return clientKey.length <= 128
      ? `client:${clientKey}`
      : `client:${crypto.createHash('sha256').update(clientKey, 'utf8').digest('hex')}`;
  }
  const material = `${type}\n${stableStringifyForIdempotency(payload)}`;
  return `auto:${crypto.createHash('sha256').update(material, 'utf8').digest('hex')}`;
}

/** Tenth review: hard cap on unconfirmed commands awaiting the teacher. */
const MAX_PENDING_TEACHER_COMMANDS = 50;
// Review12 #19: pending scan window inside the queue transaction.
// Larger than the cap so expired docs can be cleaned in batches; a
// full window with room under the cap still blocks (unseen docs past
// the window might be unexpired) after deleting the expired batch,
// so retries make progress without the app ever opening.
const PENDING_TEACHER_COMMAND_SCAN_LIMIT = 200;

/**
 * Review20 P3-1: mirror the device validator's payload caps
 * (teacherCommands.payloadWithinSizeCaps: ≤10,000 chars per string,
 * ≤100,000 total string chars, ≤5,000 nodes, ≤500 per array). The MCP
 * zod schemas allow far more (e.g. create_learning_set 200 words with
 * full conjugations ≈720k chars), so a schema-valid call used to
 * queue fine, then the device marked it failed:payload_too_large
 * without ever showing the confirmation card. Reject here, before
 * writing, with a clear error the AI client can act on.
 */
export function teacherCommandPayloadWithinDeviceCaps(payload: unknown): boolean {
  // Team38: mirror the device caps exactly, including object-key
  // lengths and the depth bound (see payloadWithinSizeCaps).
  let total = 0;
  const stack: Array<{ v: unknown; depth: number }> = [{ v: payload, depth: 0 }];
  let nodes = 0;
  while (stack.length > 0) {
    const { v, depth } = stack.pop() as { v: unknown; depth: number };
    if (++nodes > 5000 || depth > 20) return false;
    if (typeof v === 'string') {
      if (v.length > TEACHER_COMMAND_MAX_STRING_CHARS) return false;
      total += v.length;
      if (total > TEACHER_COMMAND_MAX_PAYLOAD_CHARS) return false;
    } else if (Array.isArray(v)) {
      if (v.length > 500) return false;
      for (const item of v) stack.push({ v: item, depth: depth + 1 });
    } else if (v && typeof v === 'object') {
      for (const [key, val] of Object.entries(v as Record<string, unknown>)) {
        if (key.length > TEACHER_COMMAND_MAX_STRING_CHARS) return false;
        total += key.length;
        if (total > TEACHER_COMMAND_MAX_PAYLOAD_CHARS) return false;
        stack.push({ v: val, depth: depth + 1 });
      }
    }
  }
  return true;
}

async function queueTeacherCommand(
  clientId: McpClientId,
  type: TeacherCommandType,
  payload: Record<string, unknown>
): Promise<ToolTextResult> {
  // Fail closed: without the teacher's uid the app listener cannot know
  // whose inbox this is, so nothing is written at all.
  const ownerUid = process.env.MCP_TEACHER_UID;
  if (typeof ownerUid !== 'string' || ownerUid.trim().length === 0) {
    return errorResult(
      'MCP_TEACHER_UID is not configured on the server, so the command was not queued. Ask the teacher to set it and try again.'
    );
  }
  const cleanOwnerUid = ownerUid.trim();
  if (!teacherCommandPayloadWithinDeviceCaps(payload)) {
    return errorResult(
      `The ${type} payload is too large for the teacher app (limits: ${TEACHER_COMMAND_MAX_PAYLOAD_CHARS} total characters, ${TEACHER_COMMAND_MAX_STRING_CHARS} per string). Nothing was queued and no confirmation card will appear. Split it into smaller calls (e.g. fewer words per learning set) and try again.`
    );
  }
  let idempotencyKey = deriveCommandIdempotencyKey(type, payload);
  try {
    const db = getAuthoritativeFirestore();
    // Chain passes: each pass that finds the identical earlier command
    // DECIDED (applied/rejected/failed), expired, or pending for over
    // the 10-minute window derives the next key and retries — a legit
    // repeat of e.g. the same payment after the first was confirmed
    // must queue a fresh card instead of being swallowed as a
    // duplicate (tenth review; Review16 #37: the old 2-pass cap
    // swallowed the legitimate THIRD identical command). A young
    // pending doc still dedupes. Bounded at 25 chain links.
    for (let pass = 0; pass < 25; pass += 1) {
      const commandId = `cmd_${crypto.createHash('sha256').update(idempotencyKey, 'utf8').digest('hex').slice(0, 32)}`;
      const ref = db.collection(TEACHER_COMMANDS_COLLECTION).doc(commandId);
      const now = new Date();
      const doc: TeacherCommandDoc = {
        id: commandId,
        type,
        payload,
        status: 'pending',
        createdAt: now.toISOString(),
        expiresAt: new Date(now.getTime() + TEACHER_COMMAND_TTL_MS).toISOString(),
        createdBy: clientId,
        ownerUid: cleanOwnerUid,
        idempotencyKey
      };
      // Review12 #19: cap check + create in ONE transaction. The old
      // query-then-create let concurrent distinct commands all observe
      // <50 pending and all create, blowing past the cap. Inside the
      // transaction the pending query and the new doc are atomic
      // (Firestore serializable transactions retry on contention, and
      // the recount then sees the winner). Expired pending docs never
      // count toward the cap — the old count included them, so 50
      // expired commands blocked queueing until the teacher next
      // opened the app — and a full scan window deletes its expired
      // batch so total pending docs stay bounded.
      const outcome: any = await db.runTransaction(async (t: any) => {
        const existingSnap = await t.get(ref);
        const existing: any = existingSnap?.exists ? existingSnap.data() : null;
        if (existing && existing.ownerUid !== cleanOwnerUid) {
          // Never overwrite another owner's doc under a colliding id.
          return { kind: 'error' };
        }
        if (existing) {
          const expiresMs = Date.parse(String(existing.expiresAt ?? ''));
          const expiredPending =
            existing.status === 'pending' &&
            Number.isFinite(expiresMs) &&
            expiresMs <= now.getTime();
          // Review19 #38: a 'claimed' doc whose expiry has passed is
          // dead — the app died mid-execution and will never finish
          // it. Chain past it like a decided doc instead of deduping
          // every re-issue as "duplicate" forever. An unparseable
          // expiresAt still dedupes (fail safe, no double execution).
          const expiredClaimed =
            existing.status === 'claimed' &&
            Number.isFinite(expiresMs) &&
            expiresMs <= now.getTime();
          if (!expiredPending && !expiredClaimed && existing.status === 'claimed') {
            // Review17 #7: 'claimed' is mid-execution on the device, not
            // decided — a retry landing then must dedupe, or a second
            // confirmation card queues and confirming both can execute
            // the operation twice.
            return { kind: 'duplicate', existing };
          }
          if (existing.status === 'pending' && !expiredPending) {
            // Sliding window (Review16 #37): dedupe only while the
            // original is young; an identical action issued later is
            // a genuinely new command and chains past it. A missing/
            // unparseable createdAt dedupes (fail safe, no double card).
            const createdMs = Date.parse(String(existing.createdAt ?? ''));
            const youngPending =
              !Number.isFinite(createdMs) || now.getTime() - createdMs < IDEMPOTENCY_WINDOW_MS;
            if (youngPending) return { kind: 'duplicate', existing };
          }
          return { kind: 'decided', existing };
        }
        const pendingSnap = await t.get(
          db
            .collection(TEACHER_COMMANDS_COLLECTION)
            .where('ownerUid', '==', cleanOwnerUid)
            .where('status', '==', 'pending')
            .limit(PENDING_TEACHER_COMMAND_SCAN_LIMIT)
        );
        const pendingDocs = pendingSnap.docs || [];
        let unexpiredPending = 0;
        const expiredPendingIds: string[] = [];
        for (const pendingDoc of pendingDocs) {
          const data: any = pendingDoc.data() || {};
          const expiresMs = Date.parse(String(data.expiresAt ?? ''));
          if (Number.isFinite(expiresMs) && expiresMs <= now.getTime()) {
            // The doc being overwritten below is not also deleted.
            if (pendingDoc.id !== commandId) expiredPendingIds.push(pendingDoc.id);
          } else {
            unexpiredPending += 1;
          }
        }
        if (unexpiredPending >= MAX_PENDING_TEACHER_COMMANDS) return { kind: 'full' };
        if (pendingDocs.length >= PENDING_TEACHER_COMMAND_SCAN_LIMIT) {
          // Unseen docs past the window might still be unexpired, so
          // do not create on a partial count. Delete this expired
          // batch (bounding total pending docs) and let the caller
          // retry; the next scan sees further. Expired docs below a
          // full window are left for the app to expire on open — they
          // simply never count toward the cap.
          for (const expiredId of expiredPendingIds) {
            t.delete(db.collection(TEACHER_COMMANDS_COLLECTION).doc(expiredId));
          }
          return { kind: 'cleanup' };
        }
        t.set(ref, doc);
        return { kind: 'queued' };
      });
      if (outcome.kind === 'duplicate') {
        const existing = outcome.existing;
        return textResult({
          commandId: existing.id,
          status: existing.status,
          duplicate: true,
          note:
            existing.status === 'pending'
              ? 'already queued — this is the same command as an earlier call, so no second confirmation card was created'
              : `already queued earlier (now ${existing.status}) — no second confirmation card was created`
        });
      }
      if (outcome.kind === 'decided') {
        // Review19 #15: hash the chain link instead of appending
        // `:after:<id>:<status>` — appending grew the key ~45 chars
        // per repeat, and past the 512-char firestore.rules cap the
        // device's status write-back was rejected, leaving the
        // command pending and re-executable from another device.
        // The hashed key is bounded (~69 chars) at any chain depth
        // and still deterministic for the same predecessor.
        idempotencyKey = `auto:${crypto
          .createHash('sha256')
          .update(`${idempotencyKey}:after:${outcome.existing.id}:${outcome.existing.status}`, 'utf8')
          .digest('hex')}`;
        continue;
      }
      if (outcome.kind === 'full') {
        return errorResult(
          `There are already ${MAX_PENDING_TEACHER_COMMANDS} commands waiting for the teacher's confirmation — nothing was queued. Ask the teacher to confirm or reject some first.`
        );
      }
      if (outcome.kind === 'cleanup') {
        return errorResult(
          'The confirmation inbox held many expired commands, which were cleaned up — nothing was queued yet. Try again.'
        );
      }
      if (outcome.kind !== 'queued') {
        return errorResult('Could not queue the command right now — nothing was written. Try again later.');
      }
      return textResult({
        commandId: doc.id,
        status: 'pending',
        note: 'awaits the teacher confirmation on the device'
      });
    }
    return errorResult('Could not queue the command right now — nothing was written. Try again later.');
  } catch {
    return errorResult('Could not queue the command right now — nothing was written. Try again later.');
  }
}

/** Test hook: queue path (pending cap / expiry cleanup) without HTTP. */
export const __queueTeacherCommandForTesting = queueTeacherCommand;

/**
 * Review17 #28: live pending commands, oldest first. Expiry is filtered
 * in the QUERY (expiresAt > now, ISO strings compare chronologically),
 * not after a limit — the old limit(200)-then-filter let >200 expired
 * docs fill the window and hide newer live commands. Needs the
 * teacher_commands (ownerUid, status, expiresAt) composite index in
 * firestore.indexes.json. The in-memory re-check stays as belt and
 * braces (unparsable expiresAt never surfaces).
 */
export async function listLivePendingTeacherCommands(ownerUid: string): Promise<any[]> {
  const db = getAuthoritativeFirestore();
  const now = Date.now();
  const snap = await db
    .collection(TEACHER_COMMANDS_COLLECTION)
    .where('ownerUid', '==', ownerUid)
    .where('status', '==', 'pending')
    .where('expiresAt', '>', new Date(now).toISOString())
    .limit(200)
    .get();
  return ((snap.docs || []) as any[])
    .map((d: any) => d.data())
    .filter((doc: any) => {
      if (!doc || doc.ownerUid !== ownerUid) return false;
      const expiresMs = Date.parse(String(doc.expiresAt ?? ''));
      return Number.isFinite(expiresMs) && expiresMs > now;
    })
    .sort((a: any, b: any) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
}

// ============================================================================
// Input schemas
// ============================================================================

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const dateString = (description: string) =>
  z
    .string()
    .regex(DATE_RE, 'Use YYYY-MM-DD.')
    .refine(isValidDate, 'Use a real YYYY-MM-DD date.')
    .describe(description);

// GradeLevel values copied from src/types/index.ts (keep in sync).
const GRADE_LEVELS: GradeLevel[] = [
  'Grade 1', 'Grade 2', 'Grade 3', 'Grade 4', 'Grade 5', 'Grade 6',
  'Grade 7', 'Grade 8', 'Grade 9', 'Grade 10', 'Grade 11', 'Grade 12',
  'Klasse 5', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'
];
const gradeLevelSchema = z.enum(GRADE_LEVELS as [GradeLevel, ...GradeLevel[]]);

const studentOrGroupSchema = z
  .object({
    studentId: z.string().max(200).min(1).optional().describe('Student id (from list_students).'),
    groupId: z.string().max(200).min(1).optional().describe('Group id (from get_student).')
  })
  .refine((v) => Boolean(v.studentId || v.groupId), {
    message: 'Give studentId or groupId (or both).'
  });

const QUEUE_NOTE =
  'This only queues the command in Firestore — nothing changes until the teacher confirms it on the device (on-device confirmation card).';

// One entry per TEACHER_COMMAND_TYPES value EXCEPT extend_homework_deadline
// and block_date: both are deliberately DISABLED (no MCP tool, and the
// on-device executors refuse stale queued docs — see
// teacherCommandExecutors.ts). Do not re-add them here without lifting
// that disable. The input schema mirrors TeacherCommandPayloads for
// that type (see src/shared/teacherCommands.ts).
const WRITE_TOOL_DEFS: Array<{
  type: TeacherCommandType;
  title: string;
  description: string;
  inputSchema: z.ZodObject<z.ZodRawShape>;
}> = [
  {
    type: 'promote_students',
    title: 'Promote Students',
    description: `Queue promoting all students to the next grade. ${QUEUE_NOTE}`,
    inputSchema: z.object({
      exceptStudentIds: z
        .array(z.string().max(500).min(1))
        .max(500)
        .optional()
        .describe('Student ids to exclude from the promotion (e.g. students who repeat the grade). Max 500.')
    })
  },
  {
    type: 'change_group_time',
    title: 'Change Group Time',
    description: `Queue changing a group's weekday and time. If the weekday is one the group already has, only that day's time changes. If it is a new weekday and the group meets on exactly one day, the group MOVES to the new weekday (old day removed, future lessons and the Zoom/Calendar series move with it, same link). If the group meets on several days and the weekday is new, the command is refused — it cannot tell which day should move. ${QUEUE_NOTE}`,
    inputSchema: z.object({
      groupId: z.string().max(200).min(1).describe('Group id (from get_student).'),
      weekday: z.number().int().min(0).max(6).describe('Weekday: 0 = Sunday, 1 = Monday, …, 6 = Saturday.'),
      time: z
        .string()
        .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must be HH:MM (24h), e.g. "15:00".')
        .describe('New lesson time HH:MM (24h), e.g. "15:00".')
    })
  },
  {
    type: 'record_payment',
    title: 'Record Payment',
    description: `Queue recording that a student paid. The payment settles the student's oldest due amounts first (FIFO); any excess becomes prepaid lesson credit. Refused when nothing is due, when the student is archived, or when the same amount was already recorded today. The amount and student are shown in the on-device confirmation — this is money, so confirmation is mandatory. A 0 amount is rejected: a 0-amount lesson can never be marked paid. ${QUEUE_NOTE}`,
    inputSchema: z.object({
      studentId: z.string().max(200).min(1).describe('Student id (from list_students).'),
      amount: z
        .number()
        .finite()
        .positive()
        .describe('Amount paid, in EGP. Must be greater than 0 — 0 is rejected and can never mark a lesson paid.'),
      method: z.string().max(50).min(1).optional().describe('Payment method, e.g. "cash".'),
      notes: z.string().max(2000).optional().describe('Optional note shown in the confirmation.')
    })
  },
  {
    type: 'create_homework',
    title: 'Create Homework',
    description: `Queue creating homework for ONE group (or students of one group) from a vocab or mixed learning set only — grammar and verb sets are refused, create those in the app. No due date: homework is created open, without a deadline (set one in the app if needed); passing dueDate is refused. Attempts are unlimited (the app default). The set is shown in the confirmation. Portal: the homework appears in the parent portal only after the teacher links it to a lesson report in the app (the report's online-homework picker) — the portal snapshot is built from lesson reports, so an unlinked homework is invisible there. ${QUEUE_NOTE}`,
    inputSchema: z
      .object({
        groupId: z.string().max(200).min(1).optional().describe('Group id (from get_student).'),
        studentIds: z.array(z.string().max(500).min(1)).max(200).optional().describe('Student ids (from list_students) — all must be in ONE group. Max 200.'),
        setId: z.string().max(200).min(1).describe('Learning set id (from search_sets) — vocab or mixed only.'),
        dueDate: dateString('Not applied — homework is created without a deadline; passing dueDate is refused.').optional(),
        title: z.string().max(300).min(1).optional().describe('Homework title.')
      })
      .refine((v) => Boolean(v.groupId || (v.studentIds && v.studentIds.length > 0)), {
        message: 'Give groupId or studentIds — homework needs someone to go to.'
      })
  },
  {
    type: 'reschedule_lesson',
    title: 'Reschedule Lesson',
    description: `Queue moving one lesson to a new date and time (the whole group's schedule is unchanged — use change_group_time for that). The lesson's online Zoom meeting is patched to the new date/time (same meeting, same link); if the Zoom patch fails the command fails and the lesson is not moved. A target time that conflicts with another lesson is refused. ${QUEUE_NOTE}`,
    inputSchema: z.object({
      lessonId: z.string().max(200).min(1).describe('Lesson id.'),
      newDate: dateString('New lesson date (YYYY-MM-DD).'),
      newTime: z
        .string()
        .regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, 'Time as HH:MM, e.g. "17:30".')
        .optional()
        .describe('New lesson time (HH:MM). Omit to keep the lesson\'s current time.')
    })
  },
  {
    type: 'cancel_lesson',
    title: 'Cancel Lesson',
    description: `Queue cancelling one lesson. The lesson and group are shown in the confirmation. A completed lesson cannot be cancelled — its report, attendance and payment are kept. ${QUEUE_NOTE}`,
    inputSchema: z.object({
      lessonId: z.string().max(200).min(1).describe('Lesson id.'),
      notes: z.string().max(2000).optional().describe('Optional reason shown in the confirmation.')
    })
  },
  {
    type: 'add_student',
    title: 'Add Student',
    description: `Queue adding a new student. All data is shown in the confirmation before anything is saved. A group is required — the app refuses students without one — and the certificate name (English/Latin letters) is required, or German certificates fall back to Arabic. ${QUEUE_NOTE}`,
    inputSchema: z.object({
      name: z.string().max(300).min(1).describe('Student full name.'),
      grade: gradeLevelSchema.describe('School grade or CEFR level.'),
      groupId: z.string().max(200).min(1).describe('Group id to place the student in (from get_student). Required — the app refuses students without a group.'),
      certificateName: z.string().max(200).min(1).describe('Student name in English/Latin letters for certificates. Required — the app blocks saving without it.'),
      parentPhone: z.string().max(32).min(1).describe("Parent's phone number (needed for the parent portal link)."),
      phone: z.string().max(32).min(1).optional().describe("Student's own phone number, if any."),
      parentName: z.string().max(200).min(1).optional().describe("Parent's name, if known."),
      gender: z.enum(['male', 'female']).optional().describe("Student's gender, if known."),
      scheduleRecurrence: z.enum(['weekly', 'biweekly_a', 'biweekly_b']).optional().describe('Lesson recurrence: weekly (default), biweekly_a (Week A), or biweekly_b (Week B).'),
      notes: z.string().max(2000).optional().describe('Optional notes about the student.')
    })
  },
  {
    type: 'prepare_parent_reports',
    title: 'Prepare Parent Reports',
    description: `Queue preparing parent reports into the dispatch queue. This only PREPARES them — sending is always the teacher's own tap. Reports already waiting in the queue are skipped, not duplicated. Each report includes the lesson's online homework link and the previous homework results when available. Completed lessons with no report (no explanation, no homework) are skipped, not queued as empty reports. Students without a parent phone are warned — they can never receive the report. ${QUEUE_NOTE}`,
    inputSchema: z.object({
      groupId: z.string().max(200).min(1).optional().describe('Group id (from get_student). Omit for all groups.'),
      date: dateString('Report date (YYYY-MM-DD). Omit for today.').optional()
    })
  },
  {
    type: 'generate_certificate',
    title: 'Generate Certificate',
    description: `Queue issuing a certificate PDF for a student who completed a cycle — refused when the student's current cycle is not complete, and refused for German/English without a Latin name. The certificate record is saved in the app before the PDF is built, and attendance is counted the same way the app counts it (a student missing from a lesson's attendance list is never counted present). This only builds the PDF — sending is the teacher's own tap. ${QUEUE_NOTE}`,
    inputSchema: z.object({
      studentId: z.string().max(200).min(1).describe('Student id (from list_students).'),
      certificateName: z
        .string()
        .min(1)
        .max(200)
        .optional()
        .describe('Latin name printed on a German/English certificate (e.g. "Ali Ahmed"). Falls back to the student\'s stored certificate name. Required when the language is German/English and the student has no stored Latin name.'),
      language: z
        .enum(['de', 'en', 'ar'])
        .optional()
        .describe('Certificate language (default "de", the app default). "ar" proceeds in Arabic with the student\'s own name and needs no Latin name.')
    })
  },
  {
    type: 'move_student_to_group',
    title: 'Move Student to Group',
    description: `Queue moving a student from one group to another. ${QUEUE_NOTE}`,
    inputSchema: z.object({
      studentId: z.string().max(200).min(1).describe('Student id (from list_students).'),
      toGroupId: z.string().max(200).min(1).describe('Destination group id (from get_student).')
    })
  },
  {
    type: 'regenerate_portal_link',
    title: 'Regenerate Portal Link',
    description: `Queue generating a fresh parent-portal link for a student (e.g. when the old link stopped working). The old link stops working as soon as the new one is created, so SEND THE NEW LINK to the parent afterwards — the tool never returns the link itself, open it from the app. A family-shared link (siblings on one link) is refused on-device: regenerate the family link from the portal management page in the app instead. ${QUEUE_NOTE}`,
    inputSchema: z.object({
      studentId: z.string().max(200).min(1).describe('Student id (from list_students).')
    })
  },
  {
    type: 'send_payment_reminder',
    title: 'Send Payment Reminder',
    description: `Queue preparing a payment reminder in the dispatch queue. This only PREPARES it — sending is always the teacher's own tap. It covers ALL due cycles for the student, not just the first. A reminder already sent today, or already waiting in the queue, is skipped, not duplicated. ${QUEUE_NOTE}`,
    inputSchema: z.object({
      studentId: z.string().max(200).min(1).describe('Student id (from list_students).')
    })
  },
  {
    type: 'create_learning_set',
    title: 'Create Learning Set',
    description: `Queue creating a learning set (words + type + series/grade). Level is A1, A2 or a school grade (Grade 1-12, Klasse 5) — B1 or above is refused here, not queued as "pending". Title max 300 chars. Series is a series id (sonnenschein, dabei, beste_freunde, deutsch_profis, schritte, ping_pong, general); display names like "Sonnenschein" are normalized on-device. Edition is the stage inside the series (e.g. grade3 for Sonnenschein, A1.2 for Dabei) or derived from the grade. A grammar set needs grammar content (an explanation and/or at least one exercise) — without it the command is refused, like the app's own set form. The set kind is derived from the content (verbs with conjugation/verbId, nouns with articles, grammar content), not just trusted from type. The app validates the content on-device before creating (max A2, kids-safe, at most 200 words); the confirmation shows the name, type, word count and a coverage summary. ${QUEUE_NOTE}`,
    inputSchema: z.object({
      title: z.string().min(1).max(300).describe('Set title (max 300 characters).'),
      type: z.enum(['vocab', 'verbs', 'grammar', 'mixed']).describe('Set type (the final kind is derived from the content on-device).'),
      level: z
        .enum(['A1', 'A2', 'Grade 1', 'Grade 2', 'Grade 3', 'Grade 4', 'Grade 5', 'Grade 6', 'Grade 7', 'Grade 8', 'Grade 9', 'Grade 10', 'Grade 11', 'Grade 12', 'Klasse 5'])
        .describe('Level of the set: A1, A2 or a school grade. B1 or above is refused.'),
      series: z.string().max(50).min(1).optional().describe('Book series id: sonnenschein, dabei, beste_freunde, deutsch_profis, schritte, ping_pong or general (display names like "Sonnenschein" are normalized on-device).'),
      edition: z.string().max(50).min(1).optional().describe('Stage inside the series, e.g. grade3 for Sonnenschein, A1.2 for Dabei. Derived from the grade when omitted and unambiguous.'),
      grade: gradeLevelSchema.optional().describe('School grade the set is for.'),
      grammar: z
        .object({
          explanation: z.string().max(5000).min(1).optional().describe('Grammar explanation (Arabic or German). Required for grammar sets unless exercises are given.'),
          exercises: z
            .array(
              z.object({
                question: z.string().max(1000).min(1).describe('Exercise question.'),
                correctAnswer: z.string().max(1000).min(1).describe('Correct answer.'),
                options: z.array(z.string().max(500)).max(10).optional().describe('Answer options for multiple-choice.'),
              }),
            )
            .max(100)
            .optional()
            .describe('Grammar exercises (max 100).'),
        })
        .optional()
        .describe('Grammar content — required when type is grammar.'),
      words: z
        .array(
          z.object({
            de: z.string().max(200).min(1).describe('German word.'),
            ar: z.string().max(200).optional().describe('Arabic gloss.'),
            article: z.string().max(10).optional().describe('Article (der/die/das), when the word is a noun.'),
            wordType: z.enum(['noun', 'verb']).optional().describe('Explicit word type, when known.'),
            verbId: z.string().max(200).optional().describe('Verb library id, when the word is a known verb.'),
            conjugation: z
              .object({
                ich: z.string().max(500).optional(),
                du: z.string().max(500).optional(),
                er_sie_es: z.string().max(500).optional(),
                wir: z.string().max(500).optional(),
                ihr: z.string().max(500).optional(),
                sie_Sie: z.string().max(500).optional(),
              })
              .optional()
              .describe('Conjugation forms, when the word is a verb.'),
          }),
        )
        .min(1)
        .max(200)
        .describe('Words in the set: at least 1, at most 200.')
    })
  },
  {
    type: 'create_set',
    title: 'Create Set',
    description: `Queue creating a new learning set (title = name, topic = lesson, grade as given; level defaults to A1 for school grades; set type defaults to vocab). The new set id is returned in the command result message after confirmation. The confirmation shows the name, grade and lesson. ${QUEUE_NOTE}`,
    inputSchema: z.object({
      name: z.string().max(300).min(1).describe('Name (title) of the new set.'),
      grade: gradeLevelSchema.describe('School grade or CEFR level the set is for.'),
      lesson: z.string().max(300).min(1).describe('Lesson topic of the set, e.g. "Lektion 5 — Familie".')
    })
  },
  {
    type: 'update_set',
    title: 'Update Set',
    description: `Queue editing an existing learning set (name, grade and/or lesson). Fails on-device if the set does not exist — it never creates a replacement. The confirmation shows the set id and the new values. ${QUEUE_NOTE}`,
    inputSchema: z
      .object({
        setId: z.string().max(200).min(1).describe('Set id (from search_sets).'),
        name: z.string().max(300).min(1).optional().describe('New name (title) of the set.'),
        grade: gradeLevelSchema.optional().describe('New school grade or CEFR level of the set.'),
        lesson: z.string().max(300).min(1).optional().describe('New lesson topic of the set.')
      })
      .refine((v) => v.name !== undefined || v.grade !== undefined || v.lesson !== undefined, {
        message: 'Give name, grade or lesson — something has to change.'
      })
  },
  {
    type: 'add_set_words',
    title: 'Add Set Words',
    description: `Queue appending words to an existing learning set. Each word is validated on-device (kids-safe, max A2); the command fails if the set does not exist. The confirmation shows the set name, the number of words being added and the first word. Deep content validation happens on-device — this tool only checks the shape and the 1..200 word count. ${QUEUE_NOTE}`,
    inputSchema: z.object({
      setId: z.string().max(200).min(1).describe('Set id (from search_sets).'),
      words: z
        .array(
          z.object({
            german: z.string().max(200).min(1).describe('German word.'),
            arabic: z.string().max(200).optional().describe('Arabic gloss.'),
            article: z.string().max(10).optional().describe('Article (der/die/das), when the word is a noun.'),
            sentence: z.string().max(500).optional().describe('Example sentence using the word.'),
            emoji: z.string().max(16).optional().describe('Emoji shown with the word.')
          })
        )
        .min(1)
        .max(200)
        .describe('Words to append: at least 1, at most 200.')
    })
  },
  {
    type: 'update_set_word',
    title: 'Update Set Word',
    description: `Queue editing one word in an existing learning set. Fails on-device if the set or the word does not exist. The confirmation shows the word being changed. ${QUEUE_NOTE}`,
    inputSchema: z
      .object({
        setId: z.string().max(200).min(1).describe('Set id (from search_sets).'),
        wordId: z.string().max(200).min(1).describe('Id of the word to edit.'),
        german: z.string().max(200).min(1).optional().describe('New German word.'),
        arabic: z.string().max(200).optional().describe('New Arabic gloss.'),
        article: z.string().max(10).optional().describe('New article (der/die/das), when the word is a noun.'),
        sentence: z.string().max(500).optional().describe('New example sentence using the word.'),
        emoji: z.string().max(16).optional().describe('New emoji shown with the word.')
      })
      .refine(
        (v) =>
          v.german !== undefined ||
          v.arabic !== undefined ||
          v.article !== undefined ||
          v.sentence !== undefined ||
          v.emoji !== undefined,
        { message: 'Give german, arabic, article, sentence or emoji — something has to change.' }
      )
  },
  {
    type: 'delete_set_word',
    title: 'Delete Set Word',
    description: `Queue deleting one word from a learning set. Fails on-device if the set or the word does not exist. The confirmation shows the word being deleted. ${QUEUE_NOTE}`,
    inputSchema: z.object({
      setId: z.string().max(200).min(1).describe('Set id (from search_sets).'),
      wordId: z.string().max(200).min(1).describe('Id of the word to delete.')
    })
  },
  {
    type: 'update_payment_record',
    title: 'Update Payment Record',
    description: `Queue editing the amount and/or paid date of one existing payment record (a 0 amount makes the record unpaid — a 0-amount lesson can never be paid). The linked Finance income transaction is adjusted by the same amount (down when the amount drops, up when it rises), and the on-device confirmation states the Finance change. The record, student, old and new values are shown in the on-device confirmation. ${QUEUE_NOTE}`,
    inputSchema: z
      .object({
        recordId: z.string().max(200).min(1).describe('Payment record id (from get_payments_overview records[].recordId).'),
        amount: z
          .number()
          .finite()
          .min(0)
          .optional()
          .describe('New amount paid, in EGP (>= 0; 0 makes the record unpaid).'),
        paidDate: dateString('New paid date (YYYY-MM-DD).').optional()
      })
      .refine((v) => v.amount !== undefined || v.paidDate !== undefined, {
        message: 'Give amount or paidDate (or both) — something has to change.'
      })
  },
  {
    type: 'delete_payment_record',
    title: 'Delete Payment Record',
    description: `Queue soft-deleting one payment record (its lessons become unpaid in Finance). The linked Finance income transaction is reduced by the record's amount with the record (deleted when fully covered), and the on-device confirmation states the Finance change. The record, student, amount and affected lessons are shown in the on-device confirmation. ${QUEUE_NOTE}`,
    inputSchema: z.object({
      recordId: z.string().max(200).min(1).describe('Payment record id (from get_payments_overview records[].recordId).')
    })
  },
  {
    type: 'update_student',
    title: 'Update Student',
    description: `Queue editing a student's data (name, parent phone, package price, payment plan, bundle size, notes). packagePrice is the student's package price (customBundlePrice). Each changed field is shown old → new in the on-device confirmation. ${QUEUE_NOTE}`,
    inputSchema: z
      .object({
        studentId: z.string().max(200).min(1).describe('Student id (from list_students).'),
        name: z.string().max(300).min(1).optional().describe('New student full name.'),
        parentPhone: z.string().max(32).min(1).optional().describe("New parent's phone number."),
        packagePrice: z
          .number()
          .finite()
          .min(0)
          .optional()
          .describe('New package price in EGP (>= 0). Applies to future cycles, the portal and reminders.'),
        paymentPlan: z
          .enum(['per_lesson', '4_lessons', '8_lessons', '12_lessons', 'custom_bundle'])
          .optional()
          .describe('New payment plan.'),
        bundleSize: z
          .number()
          .int()
          .min(1)
          .optional()
          .describe('New lessons per package (>= 1).'),
        notes: z.string().max(2000).optional().describe('New notes.')
      })
      .refine(
        (v) =>
          v.name !== undefined ||
          v.parentPhone !== undefined ||
          v.packagePrice !== undefined ||
          v.paymentPlan !== undefined ||
          v.bundleSize !== undefined ||
          v.notes !== undefined,
        { message: 'Give at least one field to change.' }
      )
  },
  {
    type: 'cancel_pending_command',
    title: 'Cancel Pending Command',
    description: `Queue cancelling a still-pending command before the teacher confirms it (e.g. a payment queued by mistake). The server embeds a best-effort summary of the target (type, student name, creation time) into the queued payload so the confirmation card can show what is being cancelled; the executor still re-reads the target's live status and fails honestly if it is no longer pending. ${QUEUE_NOTE}`,
    inputSchema: z.object({
      targetCommandId: z.string().max(200).min(1).describe('Id of the pending command to cancel (from get_pending_commands). Never its own id.')
    })
  },
  {
    type: 'complete_lesson',
    title: 'Complete Lesson',
    description: `Queue completing a lesson and saving its report (attendance + per-student level + what was taught + homework + recording link). Runs through the app's own save — it completes the lesson, strips absent students' grades, and publishes the portal snapshot. Students not listed in attendance default to present. This NEVER touches payment — record payment separately. A cancelled lesson cannot be completed. ${QUEUE_NOTE}`,
    inputSchema: z.object({
      lessonId: z.string().max(200).min(1).describe('Lesson id (from get_next_lessons).'),
      attendance: z
        .record(z.string().min(1).max(200), z.enum(['present', 'absent', 'late']))
        .refine((v) => Object.keys(v).length >= 1 && Object.keys(v).length <= 200, { message: 'Give attendance for 1-200 students.' })
        .describe('Attendance per student id: present, absent or late. Unlisted students of the lesson default to present.'),
      taught: z.string().max(2000).optional().describe('What was taught (shown in the report and the portal).'),
      homework: z.string().max(2000).optional().describe('Homework assigned in this lesson.'),
      recordingLink: z.string().max(500).optional().describe('Recording link for the lesson (e.g. Grain/Zoom).'),
      performance: z
        .record(z.string().min(1).max(200), z.object({ level: z.enum(['needs_support', 'developing', 'good', 'very_good', 'excellent']).optional() }))
        .refine((v) => Object.keys(v).length <= 200, { message: 'At most 200 students.' })
        .optional()
        .describe('Per-student level (needs_support, developing, good, very_good, excellent). Richer per-student fields stay in the app.')
    })
  },
  {
    type: 'publish_portal_snapshot',
    title: 'Publish Portal Snapshot',
    description: `Queue republishing portal data — one student, or all students who already have a portal link (students without a link are skipped, not failed). Same as the teacher tapping "Alle Daten aktualisieren" in the portal management page. ${QUEUE_NOTE}`,
    inputSchema: z
      .object({
        studentId: z.string().max(200).min(1).optional().describe('Student id (from list_students).'),
        all: z.boolean().optional().describe('true to republish every student with a portal link.')
      })
      .refine((v) => Boolean(v.studentId) !== (v.all === true), {
        message: 'Give exactly one of studentId or all:true.'
      })
  },
  {
    type: 'add_lesson',
    title: 'Add Lesson',
    description: `Queue adding ONE extra lesson (no repetition). The price is computed from the group's real price, never invented; a time that overlaps another lesson or duplicates this group at the same date+time is refused. ${QUEUE_NOTE}`,
    inputSchema: z.object({
      groupId: z.string().max(200).min(1).describe('Group id (from get_student).'),
      date: dateString('Lesson date (YYYY-MM-DD). Today or later.'),
      time: z
        .string()
        .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must be HH:MM (24h).')
        .describe('Start time HH:MM (24h).'),
      durationMinutes: z.number().int().min(15).max(240).optional().describe('Duration in minutes (15–240). Defaults to the group duration, else 60.'),
      type: z.enum(['online', 'offline']).optional().describe('online or offline. Defaults to the group type.'),
      studentId: z.string().max(200).min(1).optional().describe('Student id, for a 1:1 lesson. Must belong to the group.'),
      title: z.string().max(300).optional().describe('Lesson title. Defaults to the student or group name.')
    })
  },
  {
    type: 'delete_lesson',
    title: 'Delete Lesson',
    description: `Queue soft-deleting ONE lesson (undo in recently-deleted on the device). A lesson whose payment is recorded is refused — delete it in the app instead. A deleted lesson's Zoom meeting is NOT deleted; the result says so. ${QUEUE_NOTE}`,
    inputSchema: z.object({
      lessonId: z.string().max(200).min(1).describe('Lesson id (from get_next_lessons).')
    })
  },
  {
    type: 'edit_group',
    title: 'Edit Group',
    description: `Queue editing a group (name, lessons per cycle, prices, lesson duration, Zoom/Meet link). sessionCount 1 flips the group to per-lesson billing — the card warns about that. Schedule days/recurrence are not covered; use change_group_time for the time of one weekday. Every changed field is shown old → new in the on-device confirmation. ${QUEUE_NOTE}`,
    inputSchema: z
      .object({
        groupId: z.string().max(200).min(1).describe('Group id (from get_student).'),
        name: z.string().max(300).min(1).optional().describe('New group name.'),
        sessionCount: z
          .number()
          .int()
          .min(1)
          .max(52)
          .optional()
          .describe('New lessons per cycle (1–52). 1 means per-lesson billing; e.g. 8 for an 8-lesson package.'),
        monthlyPackagePrice: z.number().finite().min(0).optional().describe('New package price in EGP (>= 0).'),
        pricePerSession: z.number().finite().min(0).optional().describe('New price per lesson in EGP (>= 0).'),
        lessonDurationMinutes: z.number().int().min(15).max(240).optional().describe('New lesson duration in minutes (15–240).'),
        zoomLink: z.string().max(500).optional().describe('New Zoom link for the group.'),
        meetLink: z.string().max(500).optional().describe('New Google Meet link for the group.')
      })
      .refine(
        (v) =>
          v.name !== undefined ||
          v.sessionCount !== undefined ||
          v.monthlyPackagePrice !== undefined ||
          v.pricePerSession !== undefined ||
          v.lessonDurationMinutes !== undefined ||
          v.zoomLink !== undefined ||
          v.meetLink !== undefined,
        { message: 'Give at least one field to change.' }
      )
  },
  {
    type: 'set_lesson_session_number',
    title: 'Set Lesson Session Number',
    description: `Queue anchoring ONE lesson at a session number inside its package cycle (the pencil correction): e.g. sessionNumber 3 on an 8-lesson cycle makes that lesson 3/8 and the following lessons resequence 4/8, 5/8, ... The number must not exceed the cycle length; a cancelled lesson is refused. This NEVER changes money, prices or payments. The lesson and old -> new number are shown in the on-device confirmation. ${QUEUE_NOTE}`,
    inputSchema: z.object({
      lessonId: z.string().max(200).min(1).describe('Lesson id (from get_next_lessons).'),
      sessionNumber: z.number().int().min(1).max(52).describe('Session number inside the cycle (1..cycle length, e.g. 3 for 3/8).')
    })
  }
];

/** Test hook: write-tool input schemas (Review16 #40 bounds). */
export const __writeToolDefsForTesting = WRITE_TOOL_DEFS;

// ============================================================================
// export_backup (fix #4): sections, summary mode, logging.
// ============================================================================

/** The six exportable sections (also the `section` filter values). */
const EXPORT_SECTIONS = ['snapshots', 'tokens', 'assignments', 'submissions', 'commands', 'sets'] as const;
type ExportSection = (typeof EXPORT_SECTIONS)[number];

/**
 * Free-text keys removed from every section in summary mode (the
 * default): teacher note texts and recording links. `feedback` is the
 * snapshot teacher note, `taught` the taught-text, `recordings` the
 * lesson-recording links, `writtenText`/`description` assignment text,
 * `responses` student answers, `notes`/`note` command notes.
 */
const EXPORT_SUMMARY_STRIPPED_KEYS = new Set([
  'feedback',
  // Tenth review: summary mode stripped the current note/taught text
  // but exported feedbackHistory/taughtHistory verbatim.
  'feedbackHistory',
  'taughtHistory',
  'taught',
  'recordings',
  'writtenText',
  'description',
  'notes',
  'note',
  'responses'
]);

/**
 * N9-C1: credential / answer-key fields that must NEVER leave the server
 * in export_backup, in EITHER mode. `shareToken` is the credential that
 * submits homework as any student, `attemptSecret` the credential that
 * overwrites an in-progress submission, `ownerEmail` owner PII, and the
 * answer-key fields are the homework answers themselves (the public
 * short-link DTO strips exactly these — see
 * src/shared/shortLinkSanitizer.ts — and export_backup must not leak
 * what the public link deliberately hides). Applied to the whole export
 * (all six sections), after the summary/phone strips, so a credential
 * nested anywhere — assignment, submission, set payload, command payload
 * — is dropped. `responses` (student answers) is deliberately NOT in
 * this list: it is the student's own work, not the answer key.
 */
const EXPORT_CREDENTIAL_STRIPPED_KEYS = new Set([
  'shareToken',
  'attemptSecret',
  'ownerEmail',
  'correctAnswer',
  'acceptedAnswers',
  'explanation',
  'explanationAr',
  'explanationDe',
  'explanationEn',
  'answerKey',
  'teacherNotes',
  // Review 2026-12-14 #35: live-link credentials. `shortId`/
  // `originalShortId` ARE the homework link (anyone holding one can
  // open/submit the assignment), `portalToken` is the parent-portal
  // credential, and recording/Zoom/Meet links grant access to lesson
  // recordings and live meetings. Summary mode already dropped
  // `recordings`; full mode exported all of these. Now stripped in
  // BOTH modes, at any depth.
  'shortId',
  'originalShortId',
  'portalToken',
  'recordings',
  'recordingLink',
  'recordingLinks',
  'linkedRecording',
  'linkedRecordings',
  'zoomLink',
  'zoomUrl',
  'joinUrl',
  'startUrl',
  'meetLink',
  'grainLink',
  'grainUrl',
  // Tenth review: recording/portal link variants under other key names.
  'youtubeUrl',
  'youtubeLink',
  'telegramUrl',
  'telegramLink',
  'portalUrl',
  'portalLink',
  'shortUrl',
  'shortLink',
  'homeworkUrl',
  'dailymotionUrl',
  // calendar #7: a WhatsApp group invite is a live-access link —
  // anyone holding it can join the parents' group.
  'whatsAppGroupLink',
  'whatsappGroupLink',
  'whatsAppInviteLink',
  'whatsappInviteLink',
  'groupInviteLink',
  // R23R20: the app's own live-link key names — recordingUrl /
  // recordingLink2 / grainRecordingUrl (grainMeta + report), the
  // Zoom/Meet join spellings (zoomJoinUrl, meetingLink,
  // zoomMeetingLink/Url, defaultZoomLink/defaultMeetLink,
  // resolvedZoomLink), the homework shareUrl, the Telegram invite
  // link and the Dailymotion embed URL survived the strip (only
  // recordingLink/zoomLink/meetLink were listed). avatarUrl /
  // imageUrl / schoolLogoUrl / baseUrl / signatureUrl stay.
  'recordingUrl',
  'recordingUrlPart2',
  'recordingLink2',
  'grainRecordingUrl',
  'lessonRecordingLink',
  'lessonRecordingLink2',
  'zoomJoinUrl',
  'meetingLink',
  'zoomMeetingLink',
  'zoomMeetingUrl',
  'defaultZoomLink',
  'defaultMeetLink',
  'resolvedZoomLink',
  'dailymotionEmbedUrl',
  'shareUrl',
  'telegramInviteLink'
]);

/** True for a credential/answer-key field name (exact match, any
 *  `explanation*` variant, or — FIX165-J team15 P3 — any key whose
 *  name CONTAINS a credential word: apiKey, accessToken,
 *  refreshToken, clientSecret, privateKey, password, … used to
 *  survive the exact-key list when pasted into a note/set/command
 *  payload). */
function isCredentialExportKey(key: string): boolean {
  // The export's own `tokens` SECTION name is structural, not a
  // credential — its rows are still walked and their `token` values
  // stripped. (Substring matching below would delete the section.)
  if (key === 'tokens') return false;
  if (EXPORT_CREDENTIAL_STRIPPED_KEYS.has(key)) return true;
  if (key.toLowerCase().startsWith('explanation')) return true;
  if (/token|secret|password|passwd|passcode|passphrase|api[-_]?key|private[-_]?key|credential|bearer/i.test(key)) return true;
  // R23R3: pwd / *Code credential spellings (pwd, verificationCode,
  // recoveryCode, accessCode, securityCode, loginCode) survived both
  // the key strip and the free-text label redactor below.
  if (/(^|[_-])pwd([_-]|$)|pwd(value|hash)$/i.test(key)) return true;
  if (/(verification|recovery|access|security|login|confirmation|reset)[-_]?code$/i.test(key)) return true;
  // CROSS165-X10: auth/cookie/session/otp/pin and *Key variants
  // (authorization, cookie, sessionId, authKey, encryptionKey,
  // signingKey, accessKey, pinCode, otpCode) survived the substring
  // list above. Anchored so author/keyboard/categoryKey stay.
  if (/(^|[_-])(auth|authorization|cookie|session|otp|pin)([_-]|$)/i.test(key)) return true;
  if (/(auth|authorization|cookie|session|otp|pin)(key|code|id|value)$/i.test(key)) return true;
  // R23R7: jwt/hmac and *Pass spellings (userPass, dbPass, loginPass)
  // survived the key strip and leaked in export/pending details.
  if (/(^|[_-])(jwt|hmac|pass)([_-]|$)/i.test(key)) return true;
  if (/(jwt|hmac)(value|token|signature)?$/i.test(key)) return true;
  if (/(user|db|admin|login|account|wifi|mail)[-_]?pass(word)?$/i.test(key)) return true;
  // R23R8: userPin / totp / connectionString / databaseUrl /
  // seedPhrase spellings survived the strip.
  if (/(^|[_-])(totp|mnemonic)([_-]|$)|totp(code|secret|value)?$/i.test(key)) return true;
  if (/pin$/i.test(key) && !/^(spin|twin|join|main|domain|origin|login|admin|margin|padding|begin)$/i.test(key)) return true;
  if (/^(connectionstring|databaseurl|redisurl|mongouri|dsn|seedphrase)$/i.test(key.replace(/[-_]/g, ''))) return true;
  // R23R9: a webhook URL's path is the credential (Discord/Slack).
  if (/webhook[-_]?(url|link|uri)?$/i.test(key)) return true;
  // R23R12: cookie as SUFFIX (sessionCookie/authCookie), backupCodes,
  // recoveryPhrase and oneTimeCode survived the anchored patterns.
  if (/(session|auth|login)[-_]?(cookie|cookies)$/i.test(key)) return true;
  if (/^(backup[-_]?codes?|recovery[-_]?(phrase|codes?)|one[-_]?time[-_]?code)$/i.test(key)) return true;
  // R23R13: pairing/invite codes (pairing IS the P2P credential),
  // totp/auth/mfa seeds, account/license/activation/service-account
  // keys and encryptionSalt survived. Anchored so categoryKey /
  // monkey / keyboard stay.
  if (/(pairing|invite)[-_]?code$/i.test(key)) return true;
  if (/(totp|auth|mfa|two[-_]?factor)[-_]?(seed|salt)$/i.test(key)) return true;
  if (/^encryption[-_]?salt$/i.test(key)) return true;
  // R23R14: TOTP enrolment URIs embed the seed (otpauthUrl/totpUri),
  // magic/reset/invite/login links are live credentials, join/room
  // codes admit to meetings, and a webhook signature authenticates
  // payloads. Anchored so teacherSignature/roomName/inviteCount stay.
  if (/^(otpauth|totp)[-_]?(url|uri|link)$/i.test(key)) return true;
  if (/^(magic|reset|invite|login|signin|sign[-_]?in)[-_]?(link|url)$/i.test(key)) return true;
  if (/^(join|room|meeting|class)[-_]?(code|pin)$/i.test(key)) return true;
  if (/^(webhook|request|payload)[-_]?(signature|sig)$/i.test(key)) return true;
  // R23R15: sentryDsn (the DSN embeds the ingest key; only bare
  // `dsn` was stripped) and push/subscription endpoints (the URL
  // itself is the push credential). apiEndpoint/vapidPublicKey stay.
  if (/dsn$/i.test(key)) return true;
  if (/^(push|subscription)[-_]?endpoint$/i.test(key)) return true;
  // R23R16: auth/authorization/cookie *Header values are the
  // credential itself (the anchored auth/cookie patterns demanded a
  // separator or key/code/id suffix), service-role/consumer and
  // provider *Key spellings (groq/zoom/grain/gemini…) survived, as
  // did a keystore blob and the payment destinations
  // (bankAccount/instaPayId/vodafoneCashNumber — shared with parents
  // in reports, but not export/pending-command material).
  // Anchored so categoryKey/dayKey/vapidPublicKey/publishableKey stay.
  if (/^(auth|authorization|cookie|session)[-_]?headers?$/i.test(key)) return true;
  if (/^keystore$/i.test(key)) return true;
  if (/^(bank[-_]?account|instapay[-_]?id|vodafone[-_]?cash[-_]?number)$/i.test(key)) return true;
  // R23R17: the IBAN itself, card number/CVV, national-id/passport/
  // tax-id and recovery-key values survived (bankAccount was R16).
  // Suffix-matched on the separator-stripped key so teacherIbanNumber
  // / studentNationalId go too; cardName/nationalGrade stay.
  if (/(iban(number)?|card(number|no|num)|cvv|cvc|nationalid|passport(number|no|num)?|taxid|recoverykey)$/i
    .test(key.replace(/[-_]/g, ''))) return true;
  // R23R18: sender wallet number (auto-payment transfers), the other
  // Egyptian cash wallets, ownerUid and model/expected answer keys
  // survived (R16 stripped instaPay/vodafoneCash only). Anchored so
  // walletName stays.
  if (/^(wallet[-_]?number|orange[-_]?cash[-_]?number|etisalat[-_]?cash[-_]?number|owner[-_]?uid|(model|expected|sample)[-_]?answer)$/i.test(key)) return true;
  // R23R19: server/service/admin/host/vapid/push *Key spellings
  // (fcmServerKey, Zoom hostKey, zoomSdkKey), a service-account
  // blob and plural answer-key fields (correctAnswers/markScheme/
  // solution) survived. Anchored so correctAnswersCount/hostName/
  // serviceName/solutionCount/vapidPublicKey stay.
  if (/^(correct[-_]?answers|mark[-_]?scheme|solutions?)$/i.test(key)) return true;
  if (/service[-_]?account(json|key|file)?$/i.test(key)) return true;
  // R23R20: answer-key plurals (expectedAnswers/modelAnswers —
  // R18/R19 singular/plural correct only), answerExplanation
  // (explanation* was prefix-only), correctOption, credential
  // hashes (authHash/pinHash), a Grain meet code, mnemonicPhrase
  // (mnemonic needed a separator) and recoverySeed survived.
  if (/(model|expected|sample)[-_]?answers?$/i.test(key)) return true;
  if (/explanation(text|ar|de|en)?$/i.test(key)) return true;
  if (/^correct[-_]?(option|choice|index)/i.test(key)) return true;
  if (/(auth|pin|otp|session|credential)[-_]?hash$/i.test(key)) return true;
  if (/meet[-_]?code$/i.test(key)) return true;
  if (/mnemonic/i.test(key)) return true;
  if (/(recovery|backup|wallet|master)[-_]?seed$/i.test(key)) return true;
  // R23R21: the rest of the app's live-link field family survived
  // (hangoutLink/conferenceJoinUrls Calendar Meet joins, meetUrl,
  // groupLink, newJoinUrl/previousZoomUrl/recordingUrls/
  // storedGrainUrl/onlineHomeworkShareUrl/telegramInviteLinks/
  // activeStudentPortalLink …), as did embedUrl (recording embed),
  // whatsappUrl (wa.me/<phone>) and paymentLink (payment
  // destination). Boolean flags (hasZoomJoinUrl/includePortalLinks)
  // and innocent urls (avatar/image/maps/audio/photo/logo/
  // download) stay.
  if (/^(hangout[-_]?link|meet[-_]?url|group[-_]?link|embed[-_]?url|whatsapp[-_]?url|payment[-_]?link)$/i.test(key)) return true;
  if (!/^(has|is|include|no|valid|expected)/i.test(key)
    && /(recording|zoom|meet|meeting|grain|portal|homework|youtube|dailymotion|telegram|whatsapp|join|share|invite)[a-z0-9]*[-_]?(url|link)s?$/i.test(key)) return true;
  // R23R22: onlineHomeworkShortId IS the homework shortId under a
  // longer name (only exact 'shortId' was stripped), recording-link
  // digit suffixes (existingRecordingLink2/recordingLink3 — the
  // pattern above demands url/link at the very end), WhatsApp
  // usernames (a contact handle, phone-equivalent), a full
  // accountNumber, Zoom host/account emails (ownerEmail was exact
  // only) and Zoom meeting ids (meetCode's sibling) survived.
  // Anchored so financeAccountId/matchedGroupId/avatarUrl stay.
  if (/short[-_]?id$/i.test(key)) return true;
  if (/(recording|zoom|meet|meeting|grain|portal|homework|youtube|dailymotion|telegram|whatsapp|join|share|invite)[a-z0-9]*[-_]?(url|link)\d+$/i.test(key)) return true;
  if (/^(parent|student|whatsapp)[-_]?username$/i.test(key)) return true;
  if (/(bank[-_]?)?account[-_]?(number|no|num)$/i.test(key)) return true;
  if (/^(host|account|owner)[-_]?email$/i.test(key)) return true;
  if (/zoom[a-z]*[-_]?id$/i.test(key)) return true;
  // R23R23: contact channels that do not contain 'phone' survived —
  // the app's own whatsappNumber (profile/settings), mobile/contact/
  // telephone numbers, telegram/instagram handles (R22 stripped
  // parent/student/whatsapp usernames only) and parent/student/
  // teacher/contact/guardian emails (R22 host/account/owner only).
  // Anchored so contactName/whatsappEnabled/emailVerified stay.
  if (/^(whatsapp|mobile|contact|telephone|cell)[-_]?number$/i.test(key)) return true;
  if (/^(telegram|instagram|signal|viber)[-_]?(username|handle)$/i.test(key)) return true;
  if (/^(parent|student|teacher|contact|guardian|mother|father)[-_]?email$/i.test(key)) return true;
  // R23R24: prefixed contact channels (fatherMobile,
  // motherWhatsappNumber, parentEmailAddress, emergencyNumber), the
  // app's own bare meetingId (R22 stripped zoom*Id only), payment
  // destinations (instapayNumber/fawryCode), answer-key variants
  // (correctAnswerText/modelResponse) and singular private notes
  // (teacherNote; teacherNotes was exact-only) survived. Anchored so
  // meetingTitle/answerCount/noteText/contactName stay.
  if (/^(parent|student|teacher|contact|guardian|mother|father|emergency)[-_]?(mobile|whatsapp([-_]?number)?|email[-_]?address|number)$/i.test(key)) return true;
  if (/^email[-_]?address$/i.test(key)) return true;
  if (/^(meeting|conference|webinar)[-_]?id$/i.test(key)) return true;
  if (/^(instapay|fawry|aman|meeza|vodafone[-_]?cash|orange[-_]?cash|etisalat[-_]?cash)[-_]?(number|code|id)$/i.test(key)) return true;
  // Team9 real 2026-12-22: bare wallet keys (vodafoneCash/orangeCash/
  // etisalatCash/meeza/fawry as the whole key, value = the wallet
  // number) survived the key strip — only suffixed forms stripped.
  if (/^(vodafone[-_]?cash|orange[-_]?cash|etisalat[-_]?cash|meeza|fawry|aman|masary|instapay)$/i.test(key)) return true;
  if (/^(correct[-_]?answer[-_]?text|(model|expected|sample)[-_]?response)$/i.test(key)) return true;
  if (/^(teacher|private|internal|admin|supervisor)[-_]?note$/i.test(key)) return true;
  // R23R25: prefixed mobile/telephone spellings
  // (parentMobileNumber/guardianTelephone/emergencyContactNumber),
  // home/work/office numbers, messenger ids, work/personal/recovery/
  // login emails, portal/homework/session codes, payment
  // destinations under address/handle/swift/routing names,
  // answer-key variants, plural/confidential notes and the
  // anyone-with-link family beyond R21 (classroom/course/lesson/
  // session/calendar/drive/document/file/report/invoice/certificate
  // links, attachmentUrl) survived. Anchored so sessionNumber/
  // courseName/reportTitle/answerCount/noteText stay.
  if (/^(parent|student|teacher|contact|guardian|mother|father|emergency)[-_]?(mobile[-_]?number|telephone([-_]?number)?|contact[-_]?number)$/i.test(key)) return true;
  if (/^(home|work|office|school)[-_]?number$/i.test(key)) return true;
  if (/^(telegram|whatsapp|messenger|signal|viber)[-_]?(id|number)$/i.test(key)) return true;
  if (/^(work|personal|school|backup|recovery|login|user|admin)[-_]?email$/i.test(key)) return true;
  if (/^(portal|homework|session|group|course|student)[-_]?code$/i.test(key)) return true;
  if (/^(instapay|wallet)[-_]?(address|handle)$/i.test(key)) return true;
  if (/^(swift[-_]?code|routing[-_]?number)$/i.test(key)) return true;
  if (/^(answer[-_]?text|(model|expected|sample)[-_]?solution|marking[-_]?scheme|solution[-_]?text|worked[-_]?solution)$/i.test(key)) return true;
  if (/^(confidential|sensitive)[-_]?notes?$/i.test(key)) return true;
  if (/^(teacher|private|internal|admin|supervisor)[-_]?notes$/i.test(key)) return true;
  if (/^(classroom|course|lesson|session|calendar|drive|document|file|report|invoice|certificate)[-_]?links?$/i.test(key)) return true;
  if (/^(attachment|document|report|invoice|certificate)[-_]?url$/i.test(key)) return true;
  // R23R26: phone/cell spellings without the R23-R25 shapes
  // (emergencyPhoneNumber, parentCell, home/work/office/schoolPhone),
  // emergencyEmail, answer-text variants (expected/modelAnswerText,
  // markingGuide), the comment family of private notes, the
  // anyone-with-link *Url family beyond R25 plus download/attachment/
  // folder/guest/access/student/teacher/parent links, messenger/
  // payment usernames+handles, and ibanValue/nationalIdNumber/
  // passportId survived. Anchored so phoneEnabled/cellName/
  // commentCount/downloadCount/avatarUrl stay.
  if (/^(emergency[-_]?phone[-_]?number|(home|work|office|school)[-_]?phone)$/i.test(key)) return true;
  if (/^(parent|student|teacher|contact|guardian|mother|father|emergency)[-_]?(cell([-_]?number)?|phone[-_]?number)$/i.test(key)) return true;
  if (/^emergency[-_]?email$/i.test(key)) return true;
  if (/^((model|expected|sample)[-_]?answer[-_]?text|marking[-_]?guide)$/i.test(key)) return true;
  if (/^(teacher|private|internal|admin|supervisor|confidential|sensitive)[-_]?comments?$/i.test(key)) return true;
  if (/^(classroom|course|lesson|session|calendar|drive|folder|group|student|teacher|guest|access|open|file|download)[-_]?url$/i.test(key)) return true;
  if (/^(download|attachment|folder|guest|access|open|student|teacher|parent|guardian)[-_]?links?$/i.test(key)) return true;
  if (/^(messenger|instapay|wallet|payment)[-_]?username$/i.test(key)) return true;
  if (/^(payment|bank|cash|instapay|wallet)[-_]?handle$/i.test(key)) return true;
  if (/^(payment[-_]?address|iban[-_]?value|national[-_]?id[-_]?number|passport[-_]?id)$/i.test(key)) return true;
  // R23R27: bare contact channels (mobile/telephone/cell/email/
  // username/handle), relative-prefixed channels (siblingPhone,
  // grandmotherEmail, auntMobile), answer-guide/rubric/response
  // variants, hidden/personal/staff/manager notes, *Uri and the
  // worksheet/exam/booking/schedule/result/attendance/payment/
  // checkout link family, and ssn/driver-license/card-holder/
  // card-expiry survived. Anchored so headphone/microphone/
  // emailVerified/phoneEnabled/avatarUrl/websiteUrl/helpUrl stay.
  if (/^(mobile|telephone|cell|email|username|handle)$/i.test(key)) return true;
  if (/^(sibling|brother|sister|uncle|aunt|grandmother|grandfather|grandparent|relative|family|friend|neighbor|driver|bus)[-_]?(phone|mobile|telephone|cell|email|whatsapp([-_]?number)?)$/i.test(key)) return true;
  if (/^(answer|solution)[-_]?(guide|rubric|sheet|key)$/i.test(key)) return true;
  if (/^marking[-_]?key$/i.test(key)) return true;
  if (/^(correct|expected|model|sample)[-_]?responses$/i.test(key)) return true;
  if (/^(hidden|personal|staff|manager|director|counselor)[-_]?(notes?|comments?)$/i.test(key)) return true;
  if (/^(classroom|course|lesson|session|calendar|drive|folder|group|student|teacher|guest|access|open|file|download|portal|homework|meeting|zoom|grain|share|invite|join)[-_]?(uri|href)$/i.test(key)) return true;
  if (/^(worksheet|exam|quiz|form|survey|booking|schedule|timetable|result|attendance|payment|checkout|receipt|contract|agreement|consent|registration|enrollment|application)[-_]?(links?|url)$/i.test(key)) return true;
  if (/^(ssn|social[-_]?security[-_]?(number|no|num)?|driver[-_]?licen[cs]e([-_]?(number|no|num))?|card[-_]?(holder|expiry|expiration))$/i.test(key)) return true;
  // R23R28: bare social/contact channels (whatsapp/telegram/signal/
  // discord/facebook/instagram/… — R27 stripped bare mobile/email/
  // username only), guardian/emergency contact channels, account-
  // holder/security-question/mother-maiden-name and device
  // identifiers survived. Anchored so whatsappEnabled/deviceName/
  // youtubeTitle stay. Address/DOB/medical stay (product call).
  if (/^(whatsapp|telegram|signal|viber|skype|discord|facebook|instagram|twitter|linkedin|youtube|tiktok|snapchat|messenger)$/i.test(key)) return true;
  if (/^(guardian|emergency)[-_]?(phone|mobile|telephone|cell|email|contact|number)$/i.test(key)) return true;
  if (/^(emergency[-_]?contact|next[-_]?of[-_]?kin|account[-_]?holder|security[-_]?question|mother[-_]?maiden[-_]?name)$/i.test(key)) return true;
  if (/^(device[-_]?id|imei|mac[-_]?address|ip[-_]?address|fingerprint|face[-_]?id|voice[-_]?print)$/i.test(key)) return true;
  // R23R29: bare phone/tel (R27 stripped bare mobile/email only)
  // and prefixed tel, the Zoom host credential family (zak/
  // hostStartUrl/start_url/join_url), uid/userId/firebaseUid
  // (ownerUid was R18), walletId, cardLast4/cvvCode, private-note/
  // comment text, answer-key rubric/steps/example spellings,
  // facebookUrl/youtubeChannel, device installation/advertising/
  // serial/bluetooth/wifi identifiers, payment routing/swift/bic/
  // branch codes and the national-id family beyond R17/R27
  // survived. Anchored so phoneEnabled/startTime/userName/
  // walletName/solutionCount/facebookEnabled/serialCount stay.
  // Address/DOB/medical/salary stay (product call).
  if (/^(phone|tel|contact[-_]?phone|(parent|student|teacher|contact|guardian|mother|father|emergency)[-_]?(tel|telephone))$/i.test(key)) return true;
  if (/^(zak|zoom[-_]?zak|host[-_]?start[-_]?url|start[-_]?url|join[-_]?url)$/i.test(key)) return true;
  if (/^(uid|user[-_]?id|firebase[-_]?uid|wallet[-_]?id)$/i.test(key)) return true;
  if (/^(card[-_]?last[-_]?4|cvv[-_]?code|cvc[-_]?code)$/i.test(key)) return true;
  if (/^(private|teacher|internal|admin|supervisor|confidential|sensitive|hidden|personal|staff|manager)[-_]?(note|comment)[-_]?text$/i.test(key)) return true;
  if (/^(grading[-_]?rubric|solution[-_]?steps|worked[-_]?example|(model|expected|sample)[-_]?(answer[-_]?steps|example|steps))$/i.test(key)) return true;
  if (/^(facebook|youtube|instagram|twitter|linkedin|tiktok|snapchat|discord|telegram|whatsapp)[-_]?(url|link|channel)$/i.test(key)) return true;
  if (/^(installation[-_]?id|advertising[-_]?id|serial[-_]?number|bluetooth[-_]?address|wifi[-_]?ssid|ssid|bssid)$/i.test(key)) return true;
  if (/^(routing[-_]?code|swift[-_]?bic|bic|branch[-_]?code)$/i.test(key)) return true;
  if (/^(passport[-_]?expiry|visa[-_]?number|emirates[-_]?id|civil[-_]?id|iqama[-_]?number|residence[-_]?permit|work[-_]?permit)$/i.test(key)) return true;
  // R23R30: bare parentPhone/studentPhone/phoneNumber (only the
  // phoneNumber-suffixed prefixed forms were known), security
  // answer / mother-maiden, carrier wallet numbers, whatsapp/
  // telegram phone, home/office email, social/chat ids, answer-
  // index/right-answer keys, private remarks, host email address,
  // calendar ids, wifi/network keys, SIM/device identifiers,
  // swift/bic/sort codes, holder names, national-id/passport
  // values, tax/vat numbers and parent/teacher/share/guest/entry
  // codes survived. Anchored so bankName/phoneCount/taxRate/
  // sortOrder/chatTitle/calendarName/wifiEnabled stay.
  // Address/DOB/medical/salary/lat-long stay (product call).
  if (/^(parent|student|teacher|father|mother|guardian|emergency|contact|whatsapp|telegram)[-_]?(phone|tel)$/i.test(key)) return true;
  if (/^(phone[-_]?number|msisdn|(phone|mobile|contact)[-_]?no)$/i.test(key)) return true;
  if (/^(security[-_]?answer|mother[-_]?maiden)$/i.test(key)) return true;
  if (/^(vodafone|orange|etisalat|we)[-_]?number$/i.test(key)) return true;
  if (/^((home|office)[-_]?email([-_]?address)?|gmail[-_]?address)$/i.test(key)) return true;
  if (/^(facebook|instagram|telegram|whatsapp|messenger|discord)[-_]?id$/i.test(key)) return true;
  if (/^(telegram|whatsapp|messenger|group)?[-_]?chat[-_]?id$/i.test(key)) return true;
  if (/^(correct[-_]?answer[-_]?index|answer[-_]?index|right[-_]?answer|key[-_]?answer|answers[-_]?key)$/i.test(key)) return true;
  if (/^(private|internal|teacher|confidential|sensitive|hidden|personal|staff|manager)[-_]?remarks$/i.test(key)) return true;
  if (/^(host|account|owner|zoom[-_]?host)[-_]?email([-_]?address)?$/i.test(key)) return true;
  if (/^(google[-_]?calendar|calendar)[-_]?id$/i.test(key)) return true;
  if (/^(wifi|network|router)[-_]?key$/i.test(key)) return true;
  if (/^(sim[-_]?number|iccid|imsi|android[-_]?id|idfa|idfv|gaid)$/i.test(key)) return true;
  if (/^(swift|bic[-_]?code|sort[-_]?code)$/i.test(key)) return true;
  if (/^(account|card)[-_]?holder[-_]?name$/i.test(key)) return true;
  if (/^(national[-_]?id[-_]?value|passport[-_]?value|tax[-_]?number|vat[-_]?number)$/i.test(key)) return true;
  if (/^(parent|teacher|share|guest|entry)[-_]?code$/i.test(key)) return true;
  // R23R31: alternate/personal/landline/cell/mobile phone
  // spellings, social handles beyond R23, zoomCode, bare
  // creditCard/debitCard, the identity-number family,
  // teacherOnlyNotes, anyone-with-link host link keys
  // (dropbox/mega/icloud/notion/canva/loom), private/conference/
  // webinar urls, streamKey, host/google/auth ids and payment
  // destinations (crypto/paypal/beneficiary/recipient/payout)
  // survived. Anchored so landlineEnabled/cellName/mobileCount/
  // handleCount/zoomTitle/cardName/identityVerified/noteText/
  // linkCount/streamTitle/hostName/userName/cryptoName/
  // paypalEnabled/accountName stay.
  // Address/DOB/medical/salary/family/lat-long stay (product call).
  if (/^(emergency[-_]?contact[-_]?phone|(alternate|secondary|personal|cell|mobile)[-_]?phone|landline|whatsapp[-_]?mobile)$/i.test(key)) return true;
  if (/^(tiktok|snapchat|discord|twitter|linkedin|youtube|facebook|instagram|telegram|signal|viber|messenger)[-_]?handle$/i.test(key)) return true;
  if (/^zoom[-_]?code$/i.test(key)) return true;
  if (/^(credit|debit)[-_]?card$/i.test(key)) return true;
  if (/^(national|identity|license)[-_]?number$/i.test(key)) return true;
  if (/^id[-_]?number$/i.test(key)) return true;
  if (/^(teacher|staff|admin|supervisor)[-_]?only[-_]?notes?$/i.test(key)) return true;
  if (/^(dropbox|mega|icloud|notion|canva|loom|box|wetransfer|mediafire|gofile|sharepoint|onedrive|vimeo|streamable|figma|miro)[-_]?(link|url)$/i.test(key)) return true;
  if (/^(private|conference|webinar|livestream|stream)[-_]?(url|link)$/i.test(key)) return true;
  if (/^stream[-_]?key$/i.test(key)) return true;
  if (/^(host|google[-_]?user)[-_]?id$/i.test(key)) return true;
  if (/^auth[-_]?uid$/i.test(key)) return true;
  if (/^(crypto|bitcoin|usdt|ethereum)[-_]?address$/i.test(key)) return true;
  if (/^paypal[-_]?(email|handle|address)$/i.test(key)) return true;
  if (/^(beneficiary|recipient|payout)[-_]?account$/i.test(key)) return true;
  if (/^private[-_]?email$/i.test(key)) return true;
  // R23R32: cryptoWallet (R31 stripped cryptoAddress only), social
  // profile/username/tag spellings beyond R23/R31, the Zoom
  // personal-meeting-id family and referral/promo/gift-card/voucher
  // codes survived. Anchored so walletName/promoCount/profileName
  // stay. Address/DOB/medical/salary/family/lat-long stay (product
  // call).
  if (/^crypto[-_]?wallet$/i.test(key)) return true;
  if (/^(facebook|instagram|twitter|linkedin|youtube|tiktok|snapchat|discord|telegram|whatsapp|messenger|signal|viber)[-_]?(profile|username|tag)$/i.test(key)) return true;
  if (/^(personal[-_]?meeting[-_]?id|pmi)$/i.test(key)) return true;
  if (/^(referral|promo|gift[-_]?card|voucher)[-_]?code$/i.test(key)) return true;
  // R23R33: payment handles (venmo/cashapp/paypal-username/wise/
  // binance/cliq), social handles beyond R32 (threads/bluesky/
  // mastodon/reddit/twitch/spotify/github), meeting ids (teams/
  // webex/jitsi room), discount/coupon/activation/license/product/
  // registration/unlock/door/gate/alarm codes+keys, principal/hod/
  // observer notes, teams/webex/jitsi/discord/calendly/padlet/
  // kahoot links, employee/staff/civil/military ids, fawry
  // reference, beneficiary/iban holder, webinar code, crypto seed/
  // seed+recovery words, private-notes/mark-scheme text, contact
  // spellings (parentWhatsapp/motherPhoneNumber/fatherEmailAddress/
  // emergencyContactEmail/studentEmailAddress/guardianMobileNumber/
  // homeTelephone/workMobile/personalNumber/secondary+alternate+
  // backup email/login+account username/calendarEmail), drive-
  // folder/folder/share/invite ids, the join-code family, school
  // code, ibanNo/bankIban/accountIban/cardPan/panNumber/cardCvv2
  // and mfa/two-factor/authenticator codes survived. Anchored so
  // walletName/linkCount/noteText/hostName/cardName/avatarUrl/
  // courseName/sessionNumber/taxRate/bankName stay. Address/DOB/
  // medical/salary/family/lat-long stay (product call).
  if (/^(venmo|cash[-_]?app|paypal|wise|binance|cliq)[-_]?(handle|tag|username|id|alias)$/i.test(key)) return true;
  if (/^(cashtag|cliq[-_]?alias)$/i.test(key)) return true;
  if (/^(threads|bluesky|mastodon|reddit|twitch|spotify|github)[-_]?(handle|username)$/i.test(key)) return true;
  if (/^(teams|webex)[-_]?meeting[-_]?(id|number)$/i.test(key)) return true;
  if (/^jitsi[-_]?room$/i.test(key)) return true;
  if (/^(discount|coupon|activation|license|registration|unlock|door|gate|alarm|webinar|school)[-_]?code$/i.test(key)) return true;
  if (/^(product|registration)[-_]?key$/i.test(key)) return true;
  if (/^(principal|hod|observer)[-_]?notes?$/i.test(key)) return true;
  if (/^(teams|webex|jitsi|calendly|padlet|kahoot)[-_]?link$/i.test(key)) return true;
  if (/^discord[-_]?invite$/i.test(key)) return true;
  if (/^(employee|staff)[-_]?id$/i.test(key)) return true;
  if (/^(civil|military)[-_]?(number|id)$/i.test(key)) return true;
  if (/^fawry[-_]?reference$/i.test(key)) return true;
  if (/^(beneficiary[-_]?name|iban[-_]?holder)$/i.test(key)) return true;
  if (/^(crypto[-_]?seed|seed[-_]?words|recovery[-_]?words)$/i.test(key)) return true;
  if (/^(private[-_]?notes[-_]?text|mark[-_]?scheme[-_]?text)$/i.test(key)) return true;
  if (/^parent[-_]?whatsapp$/i.test(key)) return true;
  if (/^(mother|father|guardian)[-_]?(phone[-_]?number|email[-_]?address|mobile[-_]?number)$/i.test(key)) return true;
  if (/^(emergency[-_]?contact|student)[-_]?(email[-_]?address|email)$/i.test(key)) return true;
  if (/^(home[-_]?telephone|work[-_]?mobile|personal[-_]?number)$/i.test(key)) return true;
  if (/^(secondary|alternate|backup)[-_]?email([-_]?address)?$/i.test(key)) return true;
  if (/^(login|account)[-_]?username$/i.test(key)) return true;
  if (/^calendar[-_]?email$/i.test(key)) return true;
  if (/^(drive[-_]?folder|folder|share|invite)[-_]?id$/i.test(key)) return true;
  if (/^(class|course|group|student)[-_]?join[-_]?code$/i.test(key)) return true;
  if (/^(iban[-_]?no|bank[-_]?iban|account[-_]?iban|card[-_]?pan|pan[-_]?number|card[-_]?cvv2)$/i.test(key)) return true;
  if (/^(mfa|two[-_]?factor|authenticator)[-_]?code$/i.test(key)) return true;
  // R23R34: wallet providers beyond R33 (payeer/skrill/neteller/
  // perfectMoney/webmoney/advcash/orangeMoney/wePay/valu),
  // pinterest/x handles, zoomPmi, classroom/teams/webex/exam/test/
  // quiz/assignment/submission codes, scratchCodes, national-
  // insurance/tax-id/driving-licence, bankAccountHolder, cvvNumber,
  // transitNumber, publicKeyFingerprint/gpgKey/decryptionKey,
  // drive-file/dropbox-path/s3/storage/file/local paths,
  // deviceSerial/imeiNumber/ipv4+ipv6, group-invite/workspace
  // links and paymentQrCode/qrCodeData/barcodeData/nfc+rfid tag
  // ids survived. Anchored so examTitle/fileName/storageUsed/
  // qrEnabled/taxRate stay. Address/DOB/medical/salary/family/
  // lat-long stay (product call).
  if (/^(payeer|skrill|neteller|perfect[-_]?money|webmoney|advcash|orange[-_]?money|we[-_]?pay|valu)[-_]?(id|email|purse|wallet|number|account)?$/i.test(key)) return true;
  if (/^(pinterest[-_]?(username|handle)|x[-_]?handle)$/i.test(key)) return true;
  if (/^zoom[-_]?pmi$/i.test(key)) return true;
  if (/^(classroom|teams|webex|exam|test|quiz|assignment|submission)[-_]?code$/i.test(key)) return true;
  if (/^scratch[-_]?codes?$/i.test(key)) return true;
  if (/^(national[-_]?insurance|tax[-_]?id|driving[-_]?(licence|license))[-_]?(number)?$/i.test(key)) return true;
  if (/^bank[-_]?account[-_]?holder$/i.test(key)) return true;
  if (/^(cvv[-_]?number|transit[-_]?number)$/i.test(key)) return true;
  if (/^(public[-_]?key[-_]?fingerprint|gpg[-_]?key|decryption[-_]?key)$/i.test(key)) return true;
  if (/^((google[-_]?)?drive[-_]?file([-_]?id)?|dropbox[-_]?path|s3[-_]?(bucket|key)|storage[-_]?path|file[-_]?path|local[-_]?path)$/i.test(key)) return true;
  if (/^(device[-_]?serial|imei[-_]?number|ipv[46][-_]?address)$/i.test(key)) return true;
  if (/^(whatsapp[-_]?group[-_]?invite|discord[-_]?server[-_]?invite|slack[-_]?workspace|signal[-_]?group[-_]?link)$/i.test(key)) return true;
  if (/^(payment[-_]?qr[-_]?code|qr[-_]?code[-_]?data|barcode[-_]?data|(nfc|rfid)[-_]?tag[-_]?id)$/i.test(key)) return true;
  // R23R35: payment handles beyond R34 (revolut/zelle/monzo/bunq/
  // n26/chime/apple+google+samsung pay, metamask/trust wallet),
  // social profiles, pickup/dismissal/locker/safe/vault/wifi
  // codes, beneficiary/recipient/payout/refund destinations,
  // device serials, esim/bluetooth/wifi-mac, filesystem paths
  // and teams/webex/jitsi/slack/signal/calendly/padlet/kahoot/
  // schoology/seesaw/classdojo urls survived. Anchored so
  // pickupTime/lockerNumber/teamsName/pathName stay. Address/
  // DOB/medical/salary/family/lat-long stay (product call).
  if (/^(revolut[-_]?(tag|username)|zelle[-_]?(email|number)|monzo[-_]?me|(bunq|n26|chime)[-_]?account|(apple|google|samsung)[-_]?pay[-_]?id|(metamask|trust[-_]?wallet)[-_]?address)$/i.test(key)) return true;
  if (/^(threads|bluesky|mastodon|reddit|twitch|spotify|github)[-_]?profile$/i.test(key)) return true;
  if (/^(gitlab|behance|medium)[-_]?username$/i.test(key)) return true;
  if (/^(substack|patreon)[-_]?url$/i.test(key)) return true;
  if (/^(pickup|dismissal|vault|wifi|hotspot)[-_]?code$/i.test(key)) return true;
  if (/^(locker|safe)[-_]?combination$/i.test(key)) return true;
  if (/^(beneficiary|recipient|payout)[-_]?email$/i.test(key)) return true;
  if (/^refund[-_]?account$/i.test(key)) return true;
  if (/^(watch|tablet|laptop|phone|sim)[-_]?serial$/i.test(key)) return true;
  if (/^(esim[-_]?id|bluetooth[-_]?id|(wifi|ethernet)[-_]?mac)$/i.test(key)) return true;
  if (/^(backup|download|documents|appdata|cache|temp|absolute|full|real)[-_]?path$/i.test(key)) return true;
  if (/^home[-_]?directory$/i.test(key)) return true;
  if (/^(teams|webex|jitsi|slack|signal|calendly|padlet|kahoot)[-_]?url$/i.test(key)) return true;
  if (/^(schoology|seesaw|classdojo)[-_]?link$/i.test(key)) return true;
  // R23R36: wise/payoneer/airtm accounts, solana/crypto-wallet
  // addresses, intercom/mailbox codes, pinterest/x profiles,
  // youtubeChannelId, whatsappBusinessNumber and imessage/
  // facetime ids survived. Anchored so accountName/channelName/
  // youtubeTitle/mailboxCount stay. Address/DOB/medical/salary/
  // family/lat-long stay (product call).
  if (/^(wise|payoneer|airtm)[-_]?account$/i.test(key)) return true;
  if (/^(solana|crypto[-_]?wallet)[-_]?address$/i.test(key)) return true;
  if (/^(intercom|mailbox)[-_]?code$/i.test(key)) return true;
  if (/^(pinterest|x)[-_]?profile$/i.test(key)) return true;
  if (/^youtube[-_]?channel[-_]?id$/i.test(key)) return true;
  if (/^whatsapp[-_]?business[-_]?number$/i.test(key)) return true;
  if (/^(imessage|facetime)[-_]?id$/i.test(key)) return true;
  // R23R37: revolut/binance/coinbase/kraken accounts, ledger/
  // trezor addresses, slack/teams user ids, moodle/canvas
  // usernames, paypalMeLink and zelleRecipient survived.
  // Anchored so accountName/teamsName/recipientName stay.
  if (/^(revolut|binance|coinbase|kraken)[-_]?account$/i.test(key)) return true;
  if (/^(ledger|trezor)[-_]?address$/i.test(key)) return true;
  if (/^(slack|teams)[-_]?user[-_]?id$/i.test(key)) return true;
  if (/^(moodle|canvas)[-_]?username$/i.test(key)) return true;
  if (/^paypal[-_]?me[-_]?link$/i.test(key)) return true;
  if (/^zelle[-_]?recipient$/i.test(key)) return true;
  // R23R38: more exchange accounts, wallet-provider/coin
  // addresses, provider user ids, LMS usernames and payment
  // links/handles survived. Anchored so accountName/walletName/
  // youtubeTitle stay. Address/DOB scope stays (product call).
  if (/^(kucoin|bybit|okx|bitfinex|gemini|huobi|bitstamp)[-_]?account$/i.test(key)) return true;
  if (/^(exodus|phantom|solflare|keplr|btc|eth|sol|xrp|doge|ltc|ada|dot|bnb)[-_]?address$/i.test(key)) return true;
  if (/^(discord|telegram|whatsapp|apple|microsoft|grain|notion|figma|github|gitlab)[-_]?user[-_]?id$/i.test(key)) return true;
  if (/^(blackboard|schoology|seesaw|classdojo|edmodo|kahoot|quizizz)[-_]?username$/i.test(key)) return true;
  if (/^(venmo|cash[-_]?app|wise|revolut)[-_]?link$/i.test(key)) return true;
  if (/^(zelle[-_]?handle|teacher[-_]?wallet)$/i.test(key)) return true;
  // R23R38b: mexc/gate/bitget accounts, wallet-provider
  // addresses (rainbow/coinbaseWallet/binanceWallet/okxWallet/
  // ledgerWallet/trezorWallet), provider usernames (skype/zoom/
  // teams/slack/notion/figma — discord/telegram/whatsapp/social
  // usernames were already stripped) and revolutHandle survived.
  if (/^(mexc|gate|bitget)[-_]?account$/i.test(key)) return true;
  if (/^(rainbow|coinbase[-_]?wallet|binance[-_]?wallet|okx[-_]?wallet|ledger[-_]?wallet|trezor[-_]?wallet)[-_]?address$/i.test(key)) return true;
  if (/^(skype|zoom|teams|slack|notion|figma)[-_]?username$/i.test(key)) return true;
  if (/^revolut[-_]?handle$/i.test(key)) return true;
  // R23R39: more exchange accounts (crypto.com/bitmart/lbank/
  // phemex/deribit), wallet-provider addresses (safepal/
  // atomic/guarda/coinomi/edge/blueWallet/samourai/wasabi/
  // electrum), coin addresses, messenger usernames (imo/
  // wechat/line/kakao) and payment links/handles survived.
  // Anchored so accountName/walletName/linkTitle stay.
  if (/^(crypto[-_]?com|bitmart|lbank|phemex|deribit)[-_]?account$/i.test(key)) return true;
  if (/^(safepal|atomic|guarda|coinomi|edge|blue[-_]?wallet|samourai|wasabi|electrum)[-_]?address$/i.test(key)) return true;
  if (/^(xmr|zec|dash|bch|trx|near|atom|algo|vet|fil|icp|hbar|egl|sand|mana|axs|link|uni|aave|maker|comp|crv|snx|yfi|sushi)[-_]?address$/i.test(key)) return true;
  if (/^(imo|wechat|line|kakao)[-_]?username$/i.test(key)) return true;
  if (/^(paypal[-_]?link|(skrill|neteller|payeer|advcash)[-_]?handle)$/i.test(key)) return true;
  // R23R40: more exchange accounts (bingx/exmo/whitebit),
  // wallet-provider addresses (jaxx/mycelium/bread/green),
  // coin addresses (matic/avax/shib/ton/sui/apt/arb/op/inj/
  // sei/tia/pepe/wif/bonk/floki) and neobank handles
  // (monzo/n26/bunq/starling) survived. Anchored so
  // accountName/walletName/addressName stay.
  if (/^(bingx|exmo|whitebit)[-_]?account$/i.test(key)) return true;
  if (/^(jaxx|mycelium|bread|green)[-_]?address$/i.test(key)) return true;
  if (/^(matic|avax|shib|ton|sui|apt|arb|op|inj|sei|tia|pepe|wif|bonk|floki)[-_]?address$/i.test(key)) return true;
  if (/^(monzo|n26|bunq|starling)[-_]?handle$/i.test(key)) return true;
  // R23R41: more exchange accounts (gateio/coinex/xt/
  // ascendex/bitrue/probit/digifinex), coin addresses (etc/
  // xlm/cro/ftm/one/kava/zil/waves/iota/neo/qtum/eos/xtz/
  // theta) and payment handles (tide/curve/payoneer/
  // airwallex) survived. Anchored so accountName/walletName/
  // addressName stay.
  if (/^(gateio|coinex|xt|ascendex|bitrue|probit|digifinex)[-_]?account$/i.test(key)) return true;
  if (/^(etc|xlm|cro|ftm|one|kava|zil|waves|iota|neo|qtum|eos|xtz|theta)[-_]?address$/i.test(key)) return true;
  if (/^(tide|curve|payoneer|airwallex)[-_]?handle$/i.test(key)) return true;
  // R23R42: more exchange accounts (poloniex/bittrex/htx/luno/
  // bitpanda/swissborg/nexo), exchange handles (kraken/
  // coinbase/okx/bybit/kucoin) and stablecoin/wrapped coin
  // addresses (gusd/busd/tusd/usdc/dai/wbtc/steth) survived.
  if (/^(poloniex|bittrex|htx|luno|bitpanda|swissborg|nexo)[-_]?account$/i.test(key)) return true;
  if (/^(kraken|coinbase|okx|bybit|kucoin)[-_]?handle$/i.test(key)) return true;
  if (/^(gusd|busd|tusd|usdc|dai|wbtc|steth)[-_]?address$/i.test(key)) return true;
  // R23R43: more exchange accounts (tapbit/zoomex), neobank
  // accounts (relai/strike) and wallet-pay handles (applePay/
  // googlePay/samsungPay) survived. Anchored so accountName/
  // walletName/addressName stay.
  if (/^(tapbit|zoomex|relai|strike)[-_]?account$/i.test(key)) return true;
  if (/^(apple|google|samsung)[-_]?pay[-_]?handle$/i.test(key)) return true;
  // R23R44: more exchange/neobank accounts (bitvavo/coinmetro/
  // vivid) survived. Anchored so accountName stays.
  if (/^(bitvavo|coinmetro|vivid)[-_]?account$/i.test(key)) return true;
  // R23R45: more fintech/broker accounts (uphold/etoro/
  // tradeRepublic/scalable/monzo/starling/sofi/varo/
  // airwallex/mercury/brex/ramp) survived. Anchored so
  // accountName stays.
  if (/^(uphold|etoro|trade[-_]?republic|scalable|monzo|starling|sofi|varo|airwallex|mercury|brex|ramp)[-_]?account$/i.test(key)) return true;
  // R23R46: wallet/pay accounts (metamask/ledger/trezor/
  // phantom/trustWallet/exodus/atomicWallet/safepal/tangem/
  // cashApp/venmo/zelle/applePay/googlePay/samsungPay/
  // alipay/wechatPay/paytm/phonePe/momo/mpesa/fawry/aman/
  // masary/meeza/instapay/vodafoneCash/etisalatCash/
  // orangeCash) survived. Anchored so accountName stays.
  if (/^(metamask|ledger|trezor|phantom|trust[-_]?wallet|exodus|atomic[-_]?wallet|safepal|tangem|cash[-_]?app|venmo|zelle|apple[-_]?pay|google[-_]?pay|samsung[-_]?pay|alipay|wechat[-_]?pay|paytm|phone[-_]?pe|momo|mpesa|fawry|aman|masary|meeza|instapay|vodafone[-_]?cash|etisalat[-_]?cash|orange[-_]?cash)[-_]?account$/i.test(key)) return true;
  // R23R47: broker/bank accounts (dave/albert/moneyLion/
  // brigit/earnin/cleo/greenlight/copper/fidelity/schwab/
  // vanguard/robinhood/webull/acorns/stash/betterment/
  // wealthfront/tastytrade/interactiveBrokers/degiro/flatex/
  // consors/comdirect/dkb/postbank/sparkasse/volksbank/
  // commerzbank/deutscheBank/hsbc/barclays/lloyds/natwest/
  // santander/bbva/bnp/ubs/raiffeisen/cib/nbe/banqueMisr/
  // qnb/alexBank) survived. Anchored so accountName stays.
  if (/^(dave|albert|money[-_]?lion|brigit|earnin|cleo|greenlight|copper|fidelity|schwab|vanguard|robinhood|webull|acorns|stash|betterment|wealthfront|tastytrade|interactive[-_]?brokers|degiro|flatex|consors|comdirect|dkb|postbank|sparkasse|volksbank|commerzbank|deutsche[-_]?bank|hsbc|barclays|lloyds|natwest|santander|bbva|bnp|ubs|raiffeisen|cib|nbe|banque[-_]?misr|qnb|alex[-_]?bank)[-_]?account$/i.test(key)) return true;
  // R23R48: US-bank/broker accounts (chase/citi/amex/
  // trading212/ally/capitalOne/wellsFargo/bankOfAmerica/
  // discover/marcus/goldman/morganStanley/merrill/
  // edwardJones/raymondJames/ameriprise/prudential/
  // metlife/smartbroker/finanzen/justtrade/nextmarkets/
  // captrader/lynx/saxo/ig/cmc/plus500/xtb/admirals/
  // pepperstone/oanda/forex/celsius/blockfi) survived.
  // Anchored so accountName/chaseName stays.
  if (/^(chase|citi|amex|trading212|ally|capital[-_]?one|wells[-_]?fargo|bank[-_]?of[-_]?america|discover|marcus|goldman|morgan[-_]?stanley|merrill|edward[-_]?jones|raymond[-_]?james|ameriprise|prudential|metlife|smartbroker|finanzen|justtrade|nextmarkets|captrader|lynx|saxo|ig|cmc|plus500|xtb|admirals|pepperstone|oanda|forex|celsius|blockfi)[-_]?account$/i.test(key)) return true;
  // R23R49: regional bank/wallet accounts (mashreq/
  // emiratesNbd/adcb/fab/rakbank/alrajhi/snb/riyad/albilad/
  // alinma/bankMuscat/nbk/kfh/gulfBank/arabBank/bankOfJordan/
  // cairoAmman/housingBank/saib/adib/faisal/albaraka/egBank/
  // suezCanalBank/midBank/attijari/creditAgricole/qnbAlahli/
  // blom/audi/byblos/fransabank/bankMed/zainCash/paymob/opay/
  // palmpay/airtelMoney/tigoPesa/ecocash/wave/chippercash/
  // flutterwave/paystack/dpo/pesapal) survived. Anchored so
  // accountName/mashreqName stays.
  if (/^(mashreq|emirates[-_]?nbd|adcb|fab|rakbank|alrajhi|snb|riyad|albilad|alinma|bank[-_]?muscat|nbk|kfh|gulf[-_]?bank|arab[-_]?bank|bank[-_]?of[-_]?jordan|cairo[-_]?amman|housing[-_]?bank|saib|adib|faisal|albaraka|eg[-_]?bank|suez[-_]?canal[-_]?bank|mid[-_]?bank|attijari|credit[-_]?agricole|qnb[-_]?alahli|blom|audi|byblos|fransabank|bank[-_]?med|zain[-_]?cash|paymob|opay|palmpay|airtel[-_]?money|tigo[-_]?pesa|ecocash|wave|chippercash|flutterwave|paystack|dpo|pesapal)[-_]?account$/i.test(key)) return true;
  // R23R50: European/Asian bank + wallet accounts (ing/
  // creditSuisse/bnpParibas/societeGenerale/unicredit/intesa/
  // caixaBank/abnAmro/rabobank/nordea/danskeBank/swedbank/seb/
  // handelsbanken/kbc/ersteBank/paysera/bkash/nagad/easypaisa/
  // jazzcash/mtnMomo/citibank/tdBank/rbc/scotiabank/bmo/anz/
  // westpac/nab/commonwealthBank/dbs/ocbc/uob/maybank/cimb/
  // bca/mandiri/bri/bni/kasikorn/scb/bangkokBank/vietcombank/
  // bidv/techcombank/bdo/bpi/metrobank/sbi/hdfc/icici/
  // axisBank/kotak/pnb) survived. Anchored so ingName stays.
  if (/^(ing|credit[-_]?suisse|bnp[-_]?paribas|societe[-_]?generale|unicredit|intesa|caixa[-_]?bank|abn[-_]?amro|rabobank|nordea|danske[-_]?bank|swedbank|seb|handelsbanken|kbc|erste[-_]?bank|paysera|bkash|nagad|easypaisa|jazzcash|mtn[-_]?momo|citibank|td[-_]?bank|rbc|scotiabank|bmo|anz|westpac|nab|commonwealth[-_]?bank|dbs|ocbc|uob|maybank|cimb|bca|mandiri|bri|bni|kasikorn|scb|bangkok[-_]?bank|vietcombank|bidv|techcombank|bdo|bpi|metrobank|sbi|hdfc|icici|axis[-_]?bank|kotak|pnb)[-_]?account$/i.test(key)) return true;
  // R23R51: LatAm/Irish/Middle-East/African bank + wallet
  // accounts (itau/bradesco/banorte/bancolombia/falabella/
  // nubank/pix/spei/halifax/tsb/aib/bankOfIreland/ulsterBank/
  // riyadBank/bankAlbilad/faisalBank/burgan/ahliUnited/nbo/
  // absa/fnb/standardBank/nedbank/capitec/gtbank/accessBank/
  // zenithBank/uba/firstBank/kcb/equityBank/safaricom)
  // survived. Anchored so itauName stays.
  if (/^(itau|bradesco|banorte|bancolombia|falabella|nu[-_]?bank|pix|spei|halifax|tsb|aib|bank[-_]?of[-_]?ireland|ulster[-_]?bank|riyad[-_]?bank|bank[-_]?albilad|faisal[-_]?bank|burgan|ahli[-_]?united|nbo|absa|fnb|standard[-_]?bank|nedbank|capitec|gtbank|access[-_]?bank|zenith[-_]?bank|uba|first[-_]?bank|kcb|equity[-_]?bank|safaricom)[-_]?account$/i.test(key)) return true;
  // R23R52: East-Asian/NZ/South-Asian bank accounts (mizuho/
  // mufg/smbc/rakutenBank/kbKookmin/shinhan/woori/hanaBank/
  // nhBank/icbc/ccb/bankOfChina/bankOfCommunications/
  // postalSavings/pingAn/citic/everbright/minsheng/spdb/
  // hangSeng/ctbc/cathayUnited/esun/fubon/huaNan/landBank/
  // changHwa/kiwibank/asb/bnz/hbl/ubl/mcb/bankAlfalah/
  // meezan/dutchBangla/bracBank/commercialBank/sampath)
  // survived. Anchored so mizuhoName stays.
  if (/^(mizuho|mufg|smbc|rakuten[-_]?bank|kb[-_]?kookmin|shinhan|woori|hana[-_]?bank|nh[-_]?bank|icbc|ccb|bank[-_]?of[-_]?china|bank[-_]?of[-_]?communications|postal[-_]?savings|ping[-_]?an|citic|everbright|minsheng|spdb|hang[-_]?seng|ctbc|cathay[-_]?united|esun|fubon|hua[-_]?nan|land[-_]?bank|chang[-_]?hwa|kiwibank|asb|bnz|hbl|ubl|mcb|bank[-_]?alfalah|meezan|dutch[-_]?bangla|brac[-_]?bank|commercial[-_]?bank|sampath)[-_]?account$/i.test(key)) return true;
  // R23R53: Egypt/Gulf/Oceania/fintech bank accounts
  // (cibEgypt/nationalBankOfEgypt/banqueDuCaire/
  // housingAndDevelopment/arabAfrican/hsbcEgypt/
  // creditAgricoleEgypt/kfhEgypt/bankAudiEgypt/
  // dubaiIslamic/dohaBank/qatarNational/emiratesIslamic/
  // abuDhabiCommercial/firstAbuDhabi/saudiNational/
  // commbank/bendigo/suncorp/opBank/aktia/tide/
  // starlingBank/monzoBank/revolutBank) survived. Anchored
  // so cibEgyptName stays.
  if (/^(cib[-_]?egypt|national[-_]?bank[-_]?of[-_]?egypt|banque[-_]?du[-_]?caire|housing[-_]?and[-_]?development|arab[-_]?african|hsbc[-_]?egypt|credit[-_]?agricole[-_]?egypt|kfh[-_]?egypt|bank[-_]?audi[-_]?egypt|dubai[-_]?islamic|doha[-_]?bank|qatar[-_]?national|emirates[-_]?islamic|abu[-_]?dhabi[-_]?commercial|first[-_]?abu[-_]?dhabi|saudi[-_]?national|commbank|bendigo|suncorp|op[-_]?bank|aktia|tide|starling[-_]?bank|monzo[-_]?bank|revolut[-_]?bank)[-_]?account$/i.test(key)) return true;
  // R23R54: Egypt/Gulf/fintech bank accounts (bankMisr/
  // saibEgypt/ebankEgypt/attijariwafaEgypt/alBarakaEgypt/
  // faisalIslamicEgypt/abuDhabiIslamicEgypt/mashreqEgypt/
  // blomEgypt/ahliUnitedEgypt/arabBankEgypt/
  // bankOfAlexandria/qnbEgypt/commercialInternational/
  // unitedBankEgypt/nasserSocialBank/alinmaBank/burganBank/
  // warbaBank/boubyanBank/masrafAlRayan/dukhanBank/
  // sharjahIslamic/ajmanBank/mashreqBank/wiseBank/n26Bank/
  // bunqBank/qontoBank/mercuryBank/brexBank/bluevineBank/
  // novoBank/liliBank) survived. Anchored so bankMisrName
  // stays.
  if (/^(bank[-_]?misr|saib[-_]?egypt|ebank[-_]?egypt|attijariwafa[-_]?egypt|al[-_]?baraka[-_]?egypt|faisal[-_]?islamic[-_]?egypt|abu[-_]?dhabi[-_]?islamic[-_]?egypt|mashreq[-_]?egypt|blom[-_]?egypt|ahli[-_]?united[-_]?egypt|arab[-_]?bank[-_]?egypt|bank[-_]?of[-_]?alexandria|qnb[-_]?egypt|commercial[-_]?international|united[-_]?bank[-_]?egypt|nasser[-_]?social[-_]?bank|alinma[-_]?bank|burgan[-_]?bank|warba[-_]?bank|boubyan[-_]?bank|masraf[-_]?al[-_]?rayan|dukhan[-_]?bank|sharjah[-_]?islamic|ajman[-_]?bank|mashreq[-_]?bank|wise[-_]?bank|n26[-_]?bank|bunq[-_]?bank|qonto[-_]?bank|mercury[-_]?bank|brex[-_]?bank|bluevine[-_]?bank|novo[-_]?bank|lili[-_]?bank)[-_]?account$/i.test(key)) return true;
  // R23R55: Egypt-suffixed/Gulf/Levant/Maghreb/Europe bank
  // accounts (qatarNationalEgypt/emiratesNbdEgypt/
  // abuDhabiCommercialEgypt/saudiNationalBank/alRajhiBank/
  // sabbBank/anbBank/bankAljazira/nationalBankKuwait/
  // commercialBankKuwait/qatarIslamic/ahliBankQatar/
  // bankDhofar/nationalBankOman/arabBankJordan/
  // cairoAmmanBank/housingBankJordan/bankAudi/
  // blomBankLebanon/byblosBank/creditLibanais/
  // attijariBank/banquePopulaire/bmceBank/bankOfAfrica/
  // sparkasseBank/raiffeisenBank/ingBank/belfiusBank/
  // kbcBank/santanderBank/bbvaBank/unicreditBank/
  // intesaBank/bancaIntesa/nordeaBank/otpBank/mbank/
  // pekaoBank/pkoBank/ceskaSporitelna/csobBank/tatraBank/
  // vubBank) survived. Anchored so qatarNationalEgyptName
  // stays.
  if (/^(qatar[-_]?national[-_]?egypt|emirates[-_]?nbd[-_]?egypt|abu[-_]?dhabi[-_]?commercial[-_]?egypt|saudi[-_]?national[-_]?bank|al[-_]?rajhi[-_]?bank|sabb[-_]?bank|anb[-_]?bank|bank[-_]?aljazira|national[-_]?bank[-_]?kuwait|commercial[-_]?bank[-_]?kuwait|qatar[-_]?islamic|ahli[-_]?bank[-_]?qatar|bank[-_]?dhofar|national[-_]?bank[-_]?oman|arab[-_]?bank[-_]?jordan|cairo[-_]?amman[-_]?bank|housing[-_]?bank[-_]?jordan|bank[-_]?audi|blom[-_]?bank[-_]?lebanon|byblos[-_]?bank|credit[-_]?libanais|attijari[-_]?bank|banque[-_]?populaire|bmce[-_]?bank|bank[-_]?of[-_]?africa|sparkasse[-_]?bank|raiffeisen[-_]?bank|ing[-_]?bank|belfius[-_]?bank|kbc[-_]?bank|santander[-_]?bank|bbva[-_]?bank|unicredit[-_]?bank|intesa[-_]?bank|banca[-_]?intesa|nordea[-_]?bank|otp[-_]?bank|mbank|pekao[-_]?bank|pko[-_]?bank|ceska[-_]?sporitelna|csob[-_]?bank|tatra[-_]?bank|vub[-_]?bank)[-_]?account$/i.test(key)) return true;
  // R23R56: full-name bank accounts (commercial
  // InternationalBank/housingAndDevelopmentBank/
  // arabAfricanBank/creditAgricoleBank/qnbAlahliBank/
  // ahliUnitedBank/firstAbuDhabiBank/abuDhabiIslamicBank/
  // dubaiIslamicBank/emiratesIslamicBank/
  // sharjahIslamicBank/commercialBankOfDubai/
  // nationalBankOfFujairah/ahliBankOman/
  // soharInternationalBank/bankNizwa/gulfBankKuwait/
  // kuwaitFinanceHouse/saudiBritishBank/
  // saudiInvestmentBank/arabNationalBank/
  // qatarNationalBank/dohaBankQatar/masrafAlRayanBank/
  // arabBankPalestine/bankOfPalestine/jordanKuwaitBank/
  // jordanIslamicBank/fransabankLebanon/bankMedLebanon/
  // creditLibanaisBank/attijariwafaBank/
  // banquePopulaireMorocco/cihBank/cfgBank/
  // sparkasseBerlin/berlinerSparkasse/hamburgerSparkasse/
  // stadtsparkasse/kreissparkasse/volksbankBerlin/ingDiba/
  // dkbBank/consorsBank/comdirectBank/flatexBank/
  // tradeRepublicBank/scalableBank/vividBank/pentaBank/
  // holviBank/kontistBank/finomBank) survived. Anchored so
  // commercialInternationalBankName stays.
  if (/^(commercial[-_]?international[-_]?bank|housing[-_]?and[-_]?development[-_]?bank|arab[-_]?african[-_]?bank|credit[-_]?agricole[-_]?bank|qnb[-_]?alahli[-_]?bank|ahli[-_]?united[-_]?bank|first[-_]?abu[-_]?dhabi[-_]?bank|abu[-_]?dhabi[-_]?islamic[-_]?bank|dubai[-_]?islamic[-_]?bank|emirates[-_]?islamic[-_]?bank|sharjah[-_]?islamic[-_]?bank|commercial[-_]?bank[-_]?of[-_]?dubai|national[-_]?bank[-_]?of[-_]?fujairah|ahli[-_]?bank[-_]?oman|sohar[-_]?international[-_]?bank|bank[-_]?nizwa|gulf[-_]?bank[-_]?kuwait|kuwait[-_]?finance[-_]?house|saudi[-_]?british[-_]?bank|saudi[-_]?investment[-_]?bank|arab[-_]?national[-_]?bank|qatar[-_]?national[-_]?bank|doha[-_]?bank[-_]?qatar|masraf[-_]?al[-_]?rayan[-_]?bank|arab[-_]?bank[-_]?palestine|bank[-_]?of[-_]?palestine|jordan[-_]?kuwait[-_]?bank|jordan[-_]?islamic[-_]?bank|fransabank[-_]?lebanon|bank[-_]?med[-_]?lebanon|credit[-_]?libanais[-_]?bank|attijariwafa[-_]?bank|banque[-_]?populaire[-_]?morocco|cih[-_]?bank|cfg[-_]?bank|sparkasse[-_]?berlin|berliner[-_]?sparkasse|hamburger[-_]?sparkasse|stadtsparkasse|kreissparkasse|volksbank[-_]?berlin|ing[-_]?diba|dkb[-_]?bank|consors[-_]?bank|comdirect[-_]?bank|flatex[-_]?bank|trade[-_]?republic[-_]?bank|scalable[-_]?bank|vivid[-_]?bank|penta[-_]?bank|holvi[-_]?bank|kontist[-_]?bank|finom[-_]?bank)[-_]?account$/i.test(key)) return true;
  // R23R57: anchored bank accounts (misrIranBank/
  // egyptianGulfBank/bankOfSharjah/alHilalBank/noorBank/
  // ziraatBank/vakifBank/halkBank/garantiBank/akBank/
  // yapiKrediBank/denizBank/odeaBank/ecobankBank/ubaBank/
  // absaBank/capitecBank/tideBank/dbsBank/ocbcBank/
  // uobBank/cimbBank/maybankBank/hsbcBank/barclaysBank/
  // lloydsBank/natwestBank/sabadellBank/bankinterBank/
  // bnpParibasBank/societeGeneraleBank/creditMutuelBank/
  // laBanquePostaleBank/rabobankBank/abnAmroBank/
  // unicreditAustriaBank) survived. Anchored so
  // misrIranBankName stays.
  if (/^(misr[-_]?iran[-_]?bank|egyptian[-_]?gulf[-_]?bank|bank[-_]?of[-_]?sharjah|al[-_]?hilal[-_]?bank|noor[-_]?bank|ziraat[-_]?bank|vakif[-_]?bank|halk[-_]?bank|garanti[-_]?bank|ak[-_]?bank|yapi[-_]?kredi[-_]?bank|deniz[-_]?bank|odea[-_]?bank|ecobank[-_]?bank|uba[-_]?bank|absa[-_]?bank|capitec[-_]?bank|tide[-_]?bank|dbs[-_]?bank|ocbc[-_]?bank|uob[-_]?bank|cimb[-_]?bank|maybank[-_]?bank|hsbc[-_]?bank|barclays[-_]?bank|lloyds[-_]?bank|natwest[-_]?bank|sabadell[-_]?bank|bankinter[-_]?bank|bnp[-_]?paribas[-_]?bank|societe[-_]?generale[-_]?bank|credit[-_]?mutuel[-_]?bank|la[-_]?banque[-_]?postale[-_]?bank|rabobank[-_]?bank|abn[-_]?amro[-_]?bank|unicredit[-_]?austria[-_]?bank)[-_]?account$/i.test(key)) return true;
  // R23R58: anchored bank/broker accounts
  // (commerzbankBank/postbankBank/volksbankBank/
  // oberbankBank/etoroBank/plus500Bank/saxoBank/
  // degiroBank/interactiveBrokersBank/charlesSchwabBank/
  // fidelityBank/vanguardBank/robinhoodBank/webullBank/
  // tastytradeBank/ameritradeBank/etradeBank/merrillBank/
  // morganStanleyBank/goldmanSachsBank/jpmorganBank/
  // citibankBank/wellsFargoBank/bankOfAmericaBank/
  // capitalOneBank/allyBank/discoverBank/usBank/pncBank/
  // truistBank/fifthThirdBank/regionsBank/keyBank/
  // citizensBank) and generic broker/trading/depot/
  // custody/margin/futures/options/crypto/wallet accounts
  // + broker/brokerage/trading ids + depot number
  // survived. Anchored so commerzbankBankName stays.
  if (/^(commerzbank[-_]?bank|postbank[-_]?bank|volksbank[-_]?bank|oberbank[-_]?bank|etoro[-_]?bank|plus500[-_]?bank|saxo[-_]?bank|degiro[-_]?bank|interactive[-_]?brokers[-_]?bank|charles[-_]?schwab[-_]?bank|fidelity[-_]?bank|vanguard[-_]?bank|robinhood[-_]?bank|webull[-_]?bank|tastytrade[-_]?bank|ameritrade[-_]?bank|etrade[-_]?bank|merrill[-_]?bank|morgan[-_]?stanley[-_]?bank|goldman[-_]?sachs[-_]?bank|jpmorgan[-_]?bank|citibank[-_]?bank|wells[-_]?fargo[-_]?bank|bank[-_]?of[-_]?america[-_]?bank|capital[-_]?one[-_]?bank|ally[-_]?bank|discover[-_]?bank|us[-_]?bank|pnc[-_]?bank|truist[-_]?bank|fifth[-_]?third[-_]?bank|regions[-_]?bank|key[-_]?bank|citizens[-_]?bank|broker|brokerage|trading|investment|securities|depot|custody|margin|futures|options|crypto|wallet)[-_]?account$/i.test(key)) return true;
  // R23R59: anchored bank accounts (swedbankBank/sebBank/
  // handelsbankenBank/chimeBank/sofiBank/marcusBank/
  // americanExpressBank/amexBank/paypalBank/venmoBank/
  // cashAppBank/zelleBank) and generic savings/checking/
  // current/deposit/loan/mortgage/pension/retirement/ira/
  // isa/tfsa/rrsp/superannuation/provident/salary/payroll/
  // escrow/trust/settlement/clearing/nostro/vostro accounts
  // survived. Anchored so swedbankBankName stays.
  if (/^(swedbank[-_]?bank|seb[-_]?bank|handelsbanken[-_]?bank|chime[-_]?bank|sofi[-_]?bank|marcus[-_]?bank|american[-_]?express[-_]?bank|amex[-_]?bank|paypal[-_]?bank|venmo[-_]?bank|cash[-_]?app[-_]?bank|zelle[-_]?bank|savings|checking|current|deposit|loan|mortgage|pension|retirement|ira|isa|tfsa|rrsp|superannuation|provident|salary|payroll|escrow|trust|settlement|clearing|nostro|vostro)[-_]?account$/i.test(key)) return true;
  // R23R60: anchored bank accounts (ubsBank/chaseBank) and
  // generic merchant/business/joint/student/foreign/
  // offshore/numbered/sweep/money-market/time-deposit/
  // fixed-deposit/recurring-deposit/provident-fund/
  // gratuity/endowment accounts survived. Anchored so
  // ubsBankName stays.
  if (/^(ubs[-_]?bank|chase[-_]?bank)[-_]?account$/i.test(key)) return true;
  if (/^(merchant|business|joint|student|foreign|offshore|numbered|sweep|money[-_]?market|time[-_]?deposit|fixed[-_]?deposit|recurring[-_]?deposit|provident[-_]?fund|gratuity|endowment)[-_]?account$/i.test(key)) return true;
  // R23R61: anchored nationwide/paypal/alAhly accounts and
  // generic operating/reserve/emergency/education/health/
  // tax/credit/debit/prepaid/virtual/iban/payment/billing/
  // vendor/supplier/customer/client/employee/expense/
  // revenue/charity/donation/zakat/waqf accounts survived.
  // Anchored so nationwideName stays.
  if (/^(nationwide|paypal|al[-_]?ahly)[-_]?account$/i.test(key)) return true;
  // R23R62: anchored metro/atom/oakNorth/shawbrook/
  // aldermore/paragon/closeBrothers/investec/cynergy/zopa/
  // tandem/monese/plum/chip/moneybox/freetrade/lightyear/
  // americanExpress/dinersClub/unionPay/jcb/maestro/visa/
  // mastercard accounts and generic personal/youth/senior/
  // premium/basic/online/mobile/cash/seller/buyer/donor/
  // grant/fund/budget/project accounts survived. Anchored
  // so metroName stays.
  if (/^(metro|atom|oak[-_]?north|shawbrook|aldermore|paragon|close[-_]?brothers|investec|cynergy|zopa|tandem|monese|plum|chip|moneybox|freetrade|lightyear|american[-_]?express|diners[-_]?club|union[-_]?pay|jcb|maestro|visa|mastercard)[-_]?account$/i.test(key)) return true;
  if (/^(personal|youth|senior|premium|basic|online|mobile|cash|seller|buyer|donor|grant|fund|budget|project)[-_]?account$/i.test(key)) return true;
  if (/^(operating|reserve|emergency|education|health|tax|credit|debit|prepaid|virtual|iban|payment|billing|vendor|supplier|customer|client|employee|expense|revenue|charity|donation|zakat|waqf)[-_]?account$/i.test(key)) return true;
  // R23R63: anchored cibc/td/rbs/qonto/deutsche/danske/dnb/
  // belfius/triodos/stripe/adyen/westernUnion/moneyGram/
  // baraka/dib/sabb accounts and generic treasury/
  // receivable/payable/suspense/correspondent/omnibus/
  // segregated/pooled/restricted/blocked/frozen/dormant/
  // inactive/closed/overdrawn/delinquent/provision/
  // accrual/deferred/capital/equity/dividend/interest/fee/
  // commission/wage/bonus/petty-cash/revolving/installment/
  // lease/factoring/bill/note/bond/share/stock/mutual-fund/
  // etf/e-money/stored-value/gift-card/loyalty/points/
  // miles/reward/cashback/rebate/refund/chargeback/dispute/
  // insurance/claim/annuity accounts survived. Anchored so
  // cibcName stays.
  if (/^(cibc|td|rbs|qonto|deutsche|danske|dnb|belfius|triodos|stripe|adyen|western[-_]?union|money[-_]?gram|baraka|dib|sabb)[-_]?account$/i.test(key)) return true;
  if (/^(treasury|receivable|payable|suspense|correspondent|omnibus|segregated|pooled|restricted|blocked|frozen|dormant|inactive|closed|overdrawn|delinquent|provision|accrual|deferred|capital|equity|dividend|interest|fee|commission|wage|bonus|petty[-_]?cash|revolving|installment|lease|factoring|bill|note|bond|share|stock|mutual[-_]?fund|etf|e[-_]?money|stored[-_]?value|gift[-_]?card|loyalty|points|miles|reward|cashback|rebate|refund|chargeback|dispute|insurance|claim|annuity)[-_]?account$/i.test(key)) return true;
  // R23R64: anchored Canadian bank accounts (bmoBank/
  // scotiabankBank/rbcBank/tdBankBank/cibcBank/desjardins/
  // nationalBankCanada/laurentian/hsbcCanada/tangerine/
  // simplii/eqBank/motusbank/alterna/meridian/coastCapital/
  // vancity/servus/atb/manulife/sunLife/greatWest/
  // canadaLife/iaFinancial) and generic accounting accounts
  // (accrued/deferredRevenue/unearned/allowance/contra/
  // clearingHouse/lorro/mirror/shadow/control/subledger/
  // generalLedger/journal/trialBalance/income/cost/profit/
  // loss/gain/retainedEarnings/shareCapital/treasuryStock/
  // commonStock/preferredStock/bondPayable/notePayable/
  // accountsPayable/accountsReceivable/inventory/
  // prepaidExpense/accruedExpense/accruedRevenue/
  // deferredExpense/unearnedRevenue/goodwill/intangible/
  // tangible/fixedAsset/currentAsset/currentLiability/
  // longTermDebt/shortTermDebt/suspenseLedger) survived.
  // Anchored so bmoName stays.
  if (/^(bmo[-_]?bank|scotiabank[-_]?bank|rbc[-_]?bank|td[-_]?bank[-_]?bank|cibc[-_]?bank|desjardins|desjardins[-_]?bank|desjardins[-_]?financial|national[-_]?bank[-_]?canada|laurentian|laurentian[-_]?bank|hsbc[-_]?canada|icici[-_]?canada|sbi[-_]?canada|bank[-_]?of[-_]?china[-_]?canada|tangerine|tangerine[-_]?bank|simplii|simplii[-_]?financial|eq[-_]?bank|motusbank|alterna|alterna[-_]?bank|meridian|meridian[-_]?bank|coast[-_]?capital|vancity|servus|atb|atb[-_]?financial|manulife|manulife[-_]?bank|sun[-_]?life|great[-_]?west|canada[-_]?life|ia[-_]?financial)[-_]?account$/i.test(key)) return true;
  if (/^(accrued|deferred[-_]?revenue|unearned|allowance|contra|clearing[-_]?house|lorro|mirror|shadow|control|subledger|general[-_]?ledger|journal|trial[-_]?balance|income|cost|profit|loss|gain|retained[-_]?earnings|share[-_]?capital|treasury[-_]?stock|common[-_]?stock|preferred[-_]?stock|bond[-_]?payable|note[-_]?payable|accounts[-_]?payable|accounts[-_]?receivable|inventory|prepaid[-_]?expense|accrued[-_]?expense|accrued[-_]?revenue|deferred[-_]?expense|unearned[-_]?revenue|goodwill|intangible|tangible|fixed[-_]?asset|current[-_]?asset|current[-_]?liability|long[-_]?term[-_]?debt|short[-_]?term[-_]?debt|suspense[-_]?ledger)[-_]?account$/i.test(key)) return true;
  // R23R65: anchored bank accounts (bofa/truist/
  // fifthThird/huntington/goldmanSachs/standardChartered/
  // anzBank/nabBank/sbiBank/hdfcBank/iciciBank/kotakBank)
  // and generic accounting accounts (rent/utility/vat/
  // sales/purchase/discount/shipping/depreciation/
  // amortization/overdraft/creditCard/debitCard/
  // bankCharges/badDebt/drawing/openingBalance/
  // closingBalance) survived. Anchored so bofaName stays.
  if (/^(bofa|truist|fifth[-_]?third|huntington|goldman[-_]?sachs|standard[-_]?chartered|anz[-_]?bank|nab[-_]?bank|sbi[-_]?bank|hdfc[-_]?bank|icici[-_]?bank|kotak[-_]?bank)[-_]?account$/i.test(key)) return true;
  if (/^(rent|utility|vat|sales|purchase|discount|shipping|depreciation|amortization|overdraft|credit[-_]?card|debit[-_]?card|bank[-_]?charges|bad[-_]?debt|drawing|opening[-_]?balance|closing[-_]?balance)[-_]?account$/i.test(key)) return true;
  // R23R66: anchored bank accounts (pnc/regions/citizens/
  // jpmorgan/schwabBank/varomoney/currentBank/daveBank/
  // albertBank/moneyLionBank/brigitBank/earninBank/
  // cleoBank/greenlightBank/copperBank) and generic
  // accounting accounts (receivables/payables/accruals/
  // electricity/water/internet/phone/fuel/maintenance/
  // marketing/advertising) survived. Anchored so pncName
  // stays.
  if (/^(pnc|regions|citizens|jpmorgan|schwab[-_]?bank|varomoney|current[-_]?bank|dave[-_]?bank|albert[-_]?bank|money[-_]?lion[-_]?bank|brigit[-_]?bank|earnin[-_]?bank|cleo[-_]?bank|greenlight[-_]?bank|copper[-_]?bank)[-_]?account$/i.test(key)) return true;
  if (/^(receivables|payables|accruals|electricity|water|internet|phone|fuel|maintenance|marketing|advertising)[-_]?account$/i.test(key)) return true;
  // R23R67: anchored bank accounts (mtBank/step) and
  // generic accounting accounts (wages/utilities/taxes/
  // expenses/purchases/asset(s)/liability/overtime/
  // training/travel/transport/food/clothing) survived.
  // Anchored so mtBankName/stepName stay.
  if (/^(mt[-_]?bank|step)[-_]?account$/i.test(key)) return true;
  if (/^(wages|utilities|taxes|expenses|purchases|assets?|liability|overtime|training|travel|transport|food|clothing)[-_]?account$/i.test(key)) return true;
  // R23R68: anchored bank accounts (mAndT/synchrony/
  // greenDot/netSpend/commerz/commonwealth) and generic
  // school accounts (tuition/fees/dues/teacher/school/
  // class/course/lesson/exam/book/uniform/bus/meal/
  // lunch/snack/supply/supplies/equipment/repair/
  // cleaning/security/electric/gas) survived. Anchored
  // so mAndTName stays.
  if (/^(m[-_]?and[-_]?t|synchrony|green[-_]?dot|net[-_]?spend|commerz|commonwealth)[-_]?account$/i.test(key)) return true;
  if (/^(tuition|fees|dues|teacher|school|class|course|lesson|exam|book|uniform|bus|meal|lunch|snack|supply|supplies|equipment|repair|cleaning|security|electric|gas)[-_]?account$/i.test(key)) return true;
  // R23R69: anchored Japanese bank accounts (sumitomo/
  // mitsubishi/resona/shinsei/aozora/norinchukin/
  // shinkin/joyo/chiba/yokohama/shizuoka/hachijuni/
  // gunma/ashikaga/hyakugo/nanto/senshu/kiyo/hiroshima/
  // yamaguchi/iyo) and generic school accounts (parent/
  // guardian/library/laboratory/lab/computer/art/music/
  // sports/cafeteria/canteen/kindergarten/nursery/
  // primary/secondary/university/college/dormitory/
  // hostel) survived. Anchored so sumitomoName stays.
  if (/^(sumitomo|mitsubishi|resona|shinsei|aozora|norinchukin|shinkin|joyo|chiba|yokohama|shizuoka|hachijuni|gunma|ashikaga|hyakugo|nanto|senshu|kiyo|hiroshima|yamaguchi|iyo)[-_]?account$/i.test(key)) return true;
  if (/^(parent|guardian|library|laboratory|lab|computer|art|music|sports|cafeteria|canteen|kindergarten|nursery|primary|secondary|university|college|dormitory|hostel)[-_]?account$/i.test(key)) return true;
  // R23R70: anchored Japanese regional bank accounts
  // (fukuoka/nishi/hokkoku/tohoku/hokuriku/shikoku/
  // kyushu/okinawa/kagoshima/miyazaki/oita/saga/
  // nagasaki/kumamoto/ehime/kochi/tokushima/kagawa/
  // okayama/tottori/shimane/fukui/ishikawa/toyama/
  // nagano/yamanashi/gifu/mie/shiga/nara/wakayama) and
  // generic school accounts (principal/admin/staff/
  // classroom/activity) survived. Anchored so
  // fukuokaName stays.
  if (/^(fukuoka|nishi|hokkoku|tohoku|hokuriku|shikoku|kyushu|okinawa|kagoshima|miyazaki|oita|saga|nagasaki|kumamoto|ehime|kochi|tokushima|kagawa|okayama|tottori|shimane|fukui|ishikawa|toyama|nagano|yamanashi|gifu|mie|shiga|nara|wakayama)[-_]?account$/i.test(key)) return true;
  if (/^(principal|admin|staff|classroom|activity)[-_]?account$/i.test(key)) return true;
  // R23R71: anchored Indian bank accounts (axis/
  // yesbank/idfc/bandhan/rbl/federal/canara/punjab/
  // unionbank/indianbank/uco/centralbank/bankofindia/
  // bankofbaroda/maharashtra/allahabad/syndicate/
  // vijaya/dena/corporation/oriental/andhra) survived.
  // Anchored so axisName stays.
  if (/^(axis|yesbank|idfc|bandhan|rbl|federal|canara|punjab|unionbank|indianbank|uco|centralbank|bankofindia|bankofbaroda|maharashtra|allahabad|syndicate|vijaya|dena|corporation|oriental|andhra)[-_]?account$/i.test(key)) return true;
  // R23R72: anchored FR/ES/DE/AU bank accounts
  // (macquarie/societe/creditmutuel/lcl/caisse/
  // boursorama/fortuneo/hellobank/orangebank/
  // hypovereins/bankinter/sabadell/tomorrow/nikel)
  // survived. Anchored so macquarieName stays.
  if (/^(macquarie|societe|creditmutuel|lcl|caisse|boursorama|fortuneo|hellobank|orangebank|hypovereins|bankinter|sabadell|tomorrow|nikel)[-_]?account$/i.test(key)) return true;
  // R23R73: anchored UK/ES/DE bank accounts (c24/
  // firstdirect/cahoot/skipton/yorkshire/leeds/
  // klarna/curve/caixa/abanca/kutxabank/unicaja/
  // ibercaja/openbank) survived. Anchored so c24Name stays.
  if (/^(c24|firstdirect|cahoot|skipton|yorkshire|leeds|klarna|curve|caixa|abanca|kutxabank|unicaja|ibercaja|openbank)[-_]?account$/i.test(key)) return true;
  // R23R74: anchored DE/ES bank accounts (solaris/
  // kutxa/laboral/evo/pibank/myinvestor/bnext/b100/
  // imagin/imaginbank) survived. Anchored so
  // solarisName stays.
  if (/^(solaris|kutxa|laboral|evo|pibank|myinvestor|bnext|b100|imagin|imaginbank)[-_]?account$/i.test(key)) return true;
  // R23R75: anchored fintech/KR bank accounts (relay/
  // grasshopper/rho/column/synctera/evolve/jenius/
  // linebank/kakao/toss) survived; *Name stays.
  if (/^(relay|grasshopper|rho|column|synctera|evolve|jenius|linebank|kakao|toss)[-_]?account$/i.test(key)) return true;
  // R23R76: anchored fintech bank accounts (novo/
  // bluevine/lili/found/unit/slash/arc/empower/square/
  // shopify) and *BankAccount spellings (ramp/relay/rho/
  // column/grasshopper/synctera/evolve/jenius/kakao/
  // toss/found/unit/slash/arc/airwallex) survived;
  // *Name stays.
  if (/^(novo|bluevine|lili|found|unit|slash|arc|empower|square|shopify|ramp[-_]?bank|relay[-_]?bank|rho[-_]?bank|column[-_]?bank|grasshopper[-_]?bank|synctera[-_]?bank|evolve[-_]?bank|jenius[-_]?bank|kakao[-_]?bank|toss[-_]?bank|found[-_]?bank|unit[-_]?bank|slash[-_]?bank|arc[-_]?bank|airwallex[-_]?bank)[-_]?account$/i.test(key)) return true;
  // R23R77: anchored bank accounts (axos/etrade/koho)
  // and *BankAccount spellings (axos/tdameritrade/
  // koho/wealthsimple) survived; *Name stays.
  if (/^(axos|etrade|koho|axos[-_]?bank|tdameritrade[-_]?bank|koho[-_]?bank|wealthsimple[-_]?bank)[-_]?account$/i.test(key)) return true;
  // R23R78: anchored broker/retirement accounts
  // (charlesschwab/tdameritrade/ameritrade/ibkr/
  // wealthsimple/questrade/moomoo/firstrade/
  // allyinvest/merrilledge/lpl/voya/tiaa/
  // northwesternmutual) and questradeBank/ibkrBank
  // *Account spellings survived; *Name stays.
  if (/^(charles[-_]?schwab|td[-_]?ameritrade|ameritrade|ibkr|wealthsimple|questrade|moomoo|firstrade|ally[-_]?invest|merrill[-_]?edge|lpl|voya|tiaa|northwestern[-_]?mutual|questrade[-_]?bank|ibkr[-_]?bank)[-_]?account$/i.test(key)) return true;
  // R23R79: anchored broker/advisor accounts
  // (publicinvest/m1finance/publiccom/m1/
  // fidelityinvestments/tradestation/thinkorswim/
  // tastyworks/scottrade/sharebuilder/
  // capitaloneinvesting/cetera/kestra/osaic/avantax)
  // and publicinvestBank/m1financeBank *Account
  // spellings survived; *Name stays.
  if (/^(public[-_]?invest|m1[-_]?finance|public[-_]?com|m1|fidelity[-_]?investments|trade[-_]?station|thinkorswim|tastyworks|scottrade|sharebuilder|capital[-_]?one[-_]?investing|cetera|kestra|osaic|avantax|publicinvest[-_]?bank|m1finance[-_]?bank)[-_]?account$/i.test(key)) return true;
  // R23R80: stashBank/acornsBank/bettermentBank/
  // wealthfrontBank *Account spellings survived
  // (plain stash/acorns/betterment/wealthfront held);
  // *Name stays.
  if (/^(stash[-_]?bank|acorns[-_]?bank|betterment[-_]?bank|wealthfront[-_]?bank)[-_]?account$/i.test(key)) return true;
  // R23R81: titan/arkin/titaninvest/sofiinvest/
  // acornsinvest *Account spellings survived
  // (sofi/acorns plain held); *Name stays.
  if (/^(titan|arkin|titan[-_]?invest|sofi[-_]?invest|acorns[-_]?invest)[-_]?account$/i.test(key)) return true;
  // R23R82: public/sigfig/compound/origin/facet
  // *Account spellings survived (titan, wealthsimple,
  // publicinvest held); *Name stays.
  if (/^(public|sigfig|compound|origin|facet)[-_]?account$/i.test(key)) return true;
  // R23R83: ellevest *Account survived
  // (goldmansachs/marcus/ally held); *Name stays.
  if (/^(ellevest|goldmansachs|marcus|ally)[-_]?account$/i.test(key)) return true;
  // R23R84: suntrust/bbt/comerica/zions *Account
  // survived (discover/capitalone/citi/wellsfargo
  // held); *Name stays.
  if (/^(suntrust|bbt|comerica|zions)[-_]?account$/i.test(key)) return true;
  // R23R85: firsthorizon/synovus/webster/oldnational
  // *Account survived (regions/fifththird/keybank/pnc
  // held); *Name stays.
  if (/^(firsthorizon|synovus|webster|oldnational)[-_]?account$/i.test(key)) return true;
  // R23R86: huntingtonBank/m&t/m&tBank/mt *Account
  // spellings survived (regions/fifththird/
  // huntington/mtbank plain held); *Name stays.
  if (/^(huntington[-_]?bank|m&t[-_]?bank|m&t|mt)[-_]?account$/i.test(key)) return true;
  // R23R87: keybankBank/key *Account spellings survived
  // (truist/pnc/keybank/citizens plain + *BankAccount
  // held); *Name stays.
  if (/^(keybank[-_]?bank|key)[-_]?account$/i.test(key)) return true;
  // R23R88: Canadian-bank *Acct/*Number/*AcctNumber/
  // *AcctNo/*BankAcct/*BankNumber/*BankBankAccount
  // (bmo/td/tdbank/rbc/scotia/scotiabank) and
  // scotiaAccount survived (*Account/*BankAccount/
  // *AccountNumber held); plain bank keys and *Name stay.
  if (/^(bmo|td|td[-_]?bank|rbc|scotia|scotiabank)([-_]?bank){0,2}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  // R23R89: Egyptian-bank *Acct/*Number/*AcctNumber/
  // *AcctNo/*BankAccount/*BankAcct/*BankNumber/
  // *BankBankAccount (cib/qnb/nbe/banquemisr)
  // survived (*Account held); plain keys/*Name stay.
  if (/^(cib|qnb|nbe|banque[-_]?misr)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true; // R23R91 triple-bank *BankBankBankAccount
  // R23R90: Egyptian-bank misr/ahly/aaib/fab (plus
  // alahly/bankmisr) *Account/*Acct/*Number/
  // *AcctNumber/*AcctNo/*BankAccount/*BankAcct/
  // *BankNumber/*BankBankAccount survived
  // (fabAccount/alahlyAccount/bankMisrAccount held);
  // plain keys and *Name stay.
  if (/^(misr|ahly|aaib|fab|al[-_]?ahly|bank[-_]?misr)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  // R23R91: fabEgypt/aaibEgypt (plus misr/ahly/
  // alahly/bankmisr Egypt) plain and *Account/*Acct/
  // *Number/*BankAccount kin, and triple-bank
  // misrBankBankBankAccount, survived; *Name and
  // plain misr/ahly/fab keys stay.
  if (/^(misr|ahly|aaib|fab|al[-_]?ahly|bank[-_]?misr)[-_]?egypt(([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no)))?$/i.test(key)) return true;
  // R23R92: UK-bank hsbc/barclays/lloyds/natwest
  // *Acct/*Number/*AcctNumber/*AcctNo/*BankAcct/
  // *BankNumber/*BankBankAccount/*BankBankBankAccount
  // and *Uk/*UkAccount/*UkAcct/*BankUkAccount kin
  // survived (*Account/*BankAccount held); plain bank
  // keys and *Name stay.
  if (/^(hsbc|barclays|lloyds|natwest)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(hsbc|barclays|lloyds|natwest)([-_]?bank)?[-_]?uk([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R93: Spanish-bank santander/bbva/caixa/ing
  // *Acct/*Number/*AcctNumber/*AcctNo/*BankAccount/
  // *BankAcct/*BankNumber/*BankBankAccount/
  // *BankBankBankAccount and *Spain/*SpainAccount/
  // *SpainAcct/*Espana/*EspanaAccount/*BankSpainAccount
  // kin survived (*Account held); plain bank keys
  // and *Name stay.
  if (/^(santander|bbva|caixa|ing)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(santander|bbva|caixa|ing)([-_]?bank)?[-_]?(spain|espana)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R94: French-bank bnp/paribas/creditAgricole/
  // societeGenerale *Acct/*Number/*AcctNumber/
  // *AcctNo/*BankAccount/*BankAcct/*BankNumber/
  // *BankBankAccount/*BankBankBankAccount and
  // *France/*FranceAccount/*FranceAcct/*Frankreich/
  // *FrankreichAccount/*BankFranceAccount kin
  // survived (*Account held); plain bank keys and
  // *Name stay.
  if (/^(bnp|paribas|credit[-_]?agricole|societe[-_]?generale)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(bnp|paribas|credit[-_]?agricole|societe[-_]?generale)([-_]?bank)?[-_]?(france|frankreich)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R95: Italian-bank unicredit/intesa/mediobanca/
  // bper *Acct/*Number/*AcctNumber/*AcctNo/
  // *BankAccount/*BankAcct/*BankNumber/
  // *BankBankAccount/*BankBankBankAccount and *Italy/
  // *ItalyAccount/*ItalyAcct/*Italia/*ItaliaAccount/
  // *BankItalyAccount kin survived (unicredit/intesa
  // *Account held); plain bank keys and *Name stay.
  if (/^(unicredit|intesa|mediobanca|bper)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(unicredit|intesa|mediobanca|bper)([-_]?bank)?[-_]?(italy|italia)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R96: Dutch-bank abnAmro/rabobank/asnBank/
  // snsBank *Acct/*Number/*AcctNumber/*AcctNo/
  // *BankAccount/*BankAcct/*BankNumber/
  // *BankBankAccount/*BankBankBankAccount and
  // *Netherlands/*NetherlandsAccount/*NetherlandsAcct/
  // *Nederland/*NederlandAccount/
  // *BankNetherlandsAccount kin survived
  // (abnAmro/rabobank *Account held); plain bank
  // keys and *Name stay.
  if (/^(abn[-_]?amro|rabobank|asn[-_]?bank|sns[-_]?bank)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(abn[-_]?amro|rabobank|asn[-_]?bank|sns[-_]?bank)([-_]?bank)?[-_]?(netherlands|nederland)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R97: Belgian-bank kbc/belfius/argenta/crelan
  // *Acct/*Number/*AcctNumber/*AcctNo/*BankAccount/
  // *BankAcct/*BankNumber/*BankBankAccount/
  // *BankBankBankAccount and *Belgium/
  // *BelgiumAccount/*BelgiumAcct/*Belgique/
  // *BelgiqueAccount/*BankBelgiumAccount kin
  // survived (kbc/belfius *Account held); plain
  // bank keys and *Name stay.
  if (/^(kbc|belfius|argenta|crelan)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(kbc|belfius|argenta|crelan)([-_]?bank)?[-_]?(belgium|belgique)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R98: Luxembourg-bank spuerkeess/bil/bgl/
  // banqueLuxembourg *Account/*Acct/*Number/
  // *AcctNumber/*AcctNo/*BankAccount/*BankAcct/
  // *BankNumber/*BankBankAccount/
  // *BankBankBankAccount and *Luxembourg/
  // *LuxembourgAccount/*LuxembourgAcct/*Luxemburg/
  // *LuxemburgAccount/*BankLuxembourgAccount kin
  // survived; plain bank keys and *Name stay.
  if (/^(spuerkeess|bil|bgl|banque[-_]?luxembourg)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(spuerkeess|bil|bgl|banque[-_]?luxembourg)([-_]?bank)?[-_]?(luxembourg|luxemburg)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R99: Swiss-bank ubs/postfinance/raiffeisen/zkb
  // *Account/*Acct/*Number/*AcctNumber/*AcctNo/
  // *BankAccount/*BankAcct/*BankNumber/
  // *BankBankAccount/*BankBankBankAccount and
  // *Switzerland/*SwitzerlandAccount/*SwitzerlandAcct/
  // *Schweiz/*SchweizAccount/*BankSwitzerlandAccount
  // kin survived; plain bank keys and *Name stay.
  if (/^(ubs|postfinance|raiffeisen|zkb)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(ubs|postfinance|raiffeisen|zkb)([-_]?bank)?[-_]?(switzerland|schweiz)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R100: Austrian-bank erste/bawag/hypo/bankAustria
  // *Account/*Acct/*Number/*AcctNumber/*AcctNo/
  // *BankAccount/*BankAcct/*BankNumber/
  // *BankBankAccount/*BankBankBankAccount and *Austria/
  // *AustriaAccount/*AustriaAcct/*Oesterreich/
  // *OesterreichAccount/*BankAustriaAccount kin
  // survived; plain bank keys and *Name stay.
  if (/^(erste|bawag|hypo|bank[-_]?austria)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(erste|bawag|hypo|bank[-_]?austria)([-_]?bank)?[-_]?(austria|oesterreich|österreich)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R101: Czech-bank csob/ceska/fio/airbank
  // *Account/*Acct/*Number/*AcctNumber/*AcctNo/
  // *BankAccount/*BankAcct/*BankNumber/
  // *BankBankAccount/*BankBankBankAccount and *Czech/
  // *CzechAccount/*CzechAcct/*Cesko/*CeskoAccount/
  // *BankCzechAccount kin survived; plain bank keys
  // and *Name stay.
  if (/^(csob|ceska|fio|airbank)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(csob|ceska|fio|airbank)([-_]?bank)?[-_]?(czech|cesko|česko)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R102: Slovak-bank tatra/vub/slovenska/postova
  // *Account/*Acct/*Number/*AcctNumber/*AcctNo/
  // *BankAccount/*BankAcct/*BankNumber/
  // *BankBankAccount/*BankBankBankAccount and *Slovakia/
  // *SlovakiaAccount/*SlovakiaAcct/*Slovensko/
  // *SlovenskoAccount/*BankSlovakiaAccount kin survived;
  // plain bank keys and *Name stay.
  if (/^(tatra|vub|slovenska|postova)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(tatra|vub|slovenska|postova)([-_]?bank)?[-_]?(slovakia|slovensko)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R103: Hungarian-bank granit/khbank/magnet/takarek
  // *Account/*Acct/*Number/*AcctNumber/*AcctNo/
  // *BankAccount/*BankAcct/*BankNumber/
  // *BankBankAccount/*BankBankBankAccount and *Hungary/
  // *HungaryAccount/*HungaryAcct/*Magyar/*MagyarAccount/
  // *BankHungaryAccount kin survived; plain bank keys
  // and *Name stay.
  if (/^(granit|khbank|magnet|takarek)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(granit|khbank|magnet|takarek)([-_]?bank)?[-_]?(hungary|magyar)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R104: Romanian-bank bcr/brd/btbank/cecbank
  // *Account/*Acct/*Number/*AcctNumber/*AcctNo/
  // *BankAccount/*BankAcct/*BankNumber/
  // *BankBankAccount/*BankBankBankAccount and *Romania/
  // *RomaniaAccount/*RomaniaAcct/*Romana/
  // *RomanaAccount/*BankRomaniaAccount kin survived;
  // plain bank keys and *Name stay.
  if (/^(bcr|brd|btbank|cecbank)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(bcr|brd|btbank|cecbank)([-_]?bank)?[-_]?(romania|romana)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R105: Bulgarian-bank dsk/ubb/fibank/postbank
  // *Account/*Acct/*Number/*AcctNumber/*AcctNo/
  // *BankAccount/*BankAcct/*BankNumber/
  // *BankBankAccount/*BankBankBankAccount and *Bulgaria/
  // *BulgariaAccount/*BulgariaAcct/*Bulgarian/
  // *BulgarianAccount/*BankBulgariaAccount kin survived;
  // plain bank keys and *Name stay.
  if (/^(dsk|ubb|fibank|postbank)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(dsk|ubb|fibank|postbank)([-_]?bank)?[-_]?(bulgaria|bulgarian)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R106: Greek-bank alpha/eurobank/nbg/piraeus
  // *Account/*Acct/*Number/*AcctNumber/*AcctNo/
  // *BankAccount/*BankAcct/*BankNumber/
  // *BankBankAccount/*BankBankBankAccount and *Greece/
  // *GreeceAccount/*GreeceAcct/*Greek/*GreekAccount/
  // *BankGreeceAccount kin survived; plain bank keys
  // and *Name stay.
  if (/^(alpha|eurobank|nbg|piraeus)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(alpha|eurobank|nbg|piraeus)([-_]?bank)?[-_]?(greece|greek)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R107: Turkish-bank garanti/isbank/yapikredi/
  // ziraat/teb *Account/*Acct/*Number/*AcctNumber/
  // *AcctNo/*BankAccount/*BankAcct/*BankNumber/
  // *BankBankAccount/*BankBankBankAccount and
  // *Turkey/*TurkeyAccount/*TurkeyAcct/*Turkish/
  // *TurkishAccount/*BankTurkeyAccount kin survived;
  // plain bank keys and *Name stay.
  if (/^(garanti|isbank|yapikredi|ziraat|teb)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(garanti|isbank|yapikredi|ziraat|teb)([-_]?bank)?[-_]?(turkey|turkish)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R108: Israeli-bank leumi/hapoalim/mizrahi/fibi
  // *Account/*Acct/*Number/*AcctNumber/*AcctNo/
  // *BankAccount/*BankAcct/*BankNumber/
  // *BankBankAccount/*BankBankBankAccount and
  // leumi/hapoalim/discount/mizrahi/fibi *Israel/
  // *IsraelAccount/*IsraelAcct/*Israeli/
  // *IsraeliAccount/*BankIsraelAccount kin survived;
  // plain bank keys and *Name stay.
  if (/^(leumi|hapoalim|mizrahi|fibi)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(leumi|hapoalim|discount|mizrahi|fibi)([-_]?bank)?[-_]?(israel|israeli)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R109: Cypriot bankofcyprus/hellenic/astrobank
  // *Account/*Acct/*Number/*AcctNumber/*AcctNo/
  // *BankAccount/*BankAcct/*BankNumber/
  // *BankBankAccount/*BankBankBankAccount and
  // bankofcyprus/hellenic/astrobank/eurobank *Cyprus/
  // *CyprusAccount/*CyprusAcct/*Cypriot/
  // *CypriotAccount/*BankCyprusAccount kin survived;
  // plain bank keys and *Name stay.
  if (/^(bankofcyprus|hellenic|astrobank)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(bankofcyprus|hellenic|astrobank|eurobank)([-_]?bank)?[-_]?(cyprus|cypriot)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R110: Lebanese blombank/audi/byblos/fransabank
  // *Account/*Acct/*Number/*AcctNumber/*AcctNo/
  // *BankAccount/*BankAcct/*BankNumber/
  // *BankBankAccount/*BankBankBankAccount and
  // blombank/audi/byblos/fransabank/bankaudi
  // *Lebanon/*LebanonAccount/*LebanonAcct/
  // *Lebanese/*LebaneseAccount/*BankLebanonAccount
  // kin survived; plain bank keys and *Name stay.
  if (/^(blombank|audi|byblos|fransabank)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(blombank|audi|byblos|fransabank|bankaudi)([-_]?bank)?[-_]?(lebanon|lebanese)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R111: Jordanian arabbank/housingbank/
  // capitalbank *Account/*Acct/*Number/*AcctNumber/
  // *AcctNo/*BankAccount/*BankAcct/*BankNumber/
  // *BankBankAccount/*BankBankBankAccount and
  // arabbank/housingbank/capitalbank/bankofjordan
  // *Jordan/*JordanAccount/*JordanAcct/*Jordanian/
  // *JordanianAccount/*BankJordanAccount kin
  // survived; plain bank keys and *Name stay.
  if (/^(arabbank|housingbank|capitalbank)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(arabbank|housingbank|capitalbank|bankofjordan)([-_]?bank)?[-_]?(jordan|jordanian)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R112: Iraqi rafidain/rasheed/tradebank
  // *Account/*Acct/*Number/*AcctNumber/*AcctNo/
  // *BankAccount/*BankAcct/*BankNumber/
  // *BankBankAccount/*BankBankBankAccount and
  // rafidain/rasheed/tradebank/bankofiraq *Iraq/
  // *IraqAccount/*IraqAcct/*Iraqi/*IraqiAccount/
  // *BankIraqAccount kin survived; plain/*Name stay.
  if (/^(rafidain|rasheed|tradebank)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(rafidain|rasheed|tradebank|bankofiraq)([-_]?bank)?[-_]?(iraq|iraqi)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R113: Syrian commercialbank/realestatebank/
  // savingsbank *Account/*Acct/*Number/*AcctNumber/
  // *AcctNo/*BankAccount/*BankAcct/*BankNumber/
  // *BankBankAccount/*BankBankBankAccount and
  // commercialbank/realestatebank/savingsbank/
  // bankofsyria *Syria/*SyriaAccount/*SyriaAcct/
  // *Syrian/*SyrianAccount/*BankSyriaAccount kin
  // survived; plain/*Name stay.
  if (/^(commercialbank|realestatebank|savingsbank)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(commercialbank|realestatebank|savingsbank|bankofsyria)([-_]?bank)?[-_]?(syria|syrian)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R114: Kuwaiti burgan/warba/boubyan
  // *Account/*Acct/*Number/*AcctNumber/*AcctNo/
  // *BankAccount/*BankAcct/*BankNumber/
  // *BankBankAccount/*BankBankBankAccount and
  // burgan/warba/boubyan/bankofkuwait *Kuwait/
  // *KuwaitAccount/*KuwaitAcct/*Kuwaiti/
  // *KuwaitiAccount/*BankKuwaitAccount kin
  // survived; plain/*Name stay.
  if (/^(burgan|warba|boubyan)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(burgan|warba|boubyan|bankofkuwait)([-_]?bank)?[-_]?(kuwait|kuwaiti)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R115: Qatari alrayan/alkhaliji/qib *Account/
  // *Acct/*Number/*AcctNumber/*AcctNo/*BankAccount/
  // *BankAcct/*BankNumber/*BankBankAccount/
  // *BankBankBankAccount and alrayan/alkhaliji/qib/
  // bankofqatar *Qatar/*QatarAccount/*QatarAcct/
  // *Qatari/*QatariAccount/*BankQatarAccount kin
  // survived; plain/*Name stay.
  if (/^(alrayan|alkhaliji|qib)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(alrayan|alkhaliji|qib|bankofqatar)([-_]?bank)?[-_]?(qatar|qatari)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R116: Omani bankmuscat/bankdhofar/banknizwa
  // and Bahraini bbk/nbb/ithmaar *Account/*Acct/
  // *Number/*AcctNumber/*AcctNo/*BankAccount/
  // *BankAcct/*BankNumber/*BankBankAccount/
  // *BankBankBankAccount and bankmuscat/bankdhofar/
  // banknizwa/bankofoman *Oman/*OmanAccount/
  // *OmanAcct/*Omani/*OmaniAccount/*BankOmanAccount,
  // bbk/nbb/ithmaar/bankofbahrain *Bahrain/
  // *BahrainAccount/*BahrainAcct/*Bahraini/
  // *BahrainiAccount/*BankBahrainAccount kin
  // survived; plain/*Name stay.
  if (/^(bankmuscat|bankdhofar|banknizwa)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(bankmuscat|bankdhofar|banknizwa|bankofoman)([-_]?bank)?[-_]?(oman|omani)([-_]?(account|acct))?$/i.test(key)) return true;
  if (/^(bbk|nbb|ithmaar)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(bbk|nbb|ithmaar|bankofbahrain)([-_]?bank)?[-_]?(bahrain|bahraini)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R117: Saudi alrajhi/snb/riyad and Emirati
  // emiratesnbd/adcb/mashreq *Account/*Acct/*Number/
  // *AcctNumber/*AcctNo/*BankAccount/*BankAcct/
  // *BankNumber/*BankBankAccount/
  // *BankBankBankAccount and alrajhi/snb/riyad/
  // bankofsaudi *Saudi/*SaudiAccount/*SaudiAcct/
  // *SaudiArabian/*SaudiArabianAccount/
  // *BankSaudiAccount, emiratesnbd/adcb/mashreq/
  // bankofemirates *Emirates/*EmiratesAccount/
  // *EmiratesAcct/*Emirati/*EmiratiAccount/
  // *BankEmiratesAccount kin survived (plain
  // *Account spellings held); plain/*Name stay.
  if (/^(alrajhi|snb|riyad)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(alrajhi|snb|riyad|bankofsaudi)([-_]?bank)?[-_]?(saudi|saudiarabian)([-_]?(account|acct))?$/i.test(key)) return true;
  if (/^(emiratesnbd|adcb|mashreq)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(emiratesnbd|adcb|mashreq|bankofemirates)([-_]?bank)?[-_]?(emirates|emirati)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R118: Moroccan attijari/bmce/cih and Tunisian
  // stb/biat/amenbank *Account/*Acct/*Number/
  // *AcctNumber/*AcctNo/*BankAccount/*BankAcct/
  // *BankNumber/*BankBankAccount/
  // *BankBankBankAccount and attijari/bmce/cih/
  // bankofmorocco *Morocco/*MoroccoAccount/
  // *MoroccoAcct/*Moroccan/*MoroccanAccount/
  // *BankMoroccoAccount, stb/biat/amenbank/
  // bankoftunisia *Tunisia/*TunisiaAccount/
  // *TunisiaAcct/*Tunisian/*TunisianAccount/
  // *BankTunisiaAccount kin survived; plain/*Name stay.
  if (/^(attijari|bmce|cih)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(attijari|bmce|cih|bankofmorocco)([-_]?bank)?[-_]?(morocco|moroccan)([-_]?(account|acct))?$/i.test(key)) return true;
  if (/^(stb|biat|amenbank)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(stb|biat|amenbank|bankoftunisia)([-_]?bank)?[-_]?(tunisia|tunisian)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R119: Algerian bna/bea/cpa and Libyan
  // jumhouria/wahda/sahara *Account/*Acct/*Number/
  // *AcctNumber/*AcctNo/*BankAccount/*BankAcct/
  // *BankNumber/*BankBankAccount/
  // *BankBankBankAccount and bna/bea/cpa/
  // bankofalgeria *Algeria/*AlgeriaAccount/
  // *AlgeriaAcct/*Algerian/*AlgerianAccount/
  // *BankAlgeriaAccount, jumhouria/wahda/sahara/
  // bankoflibya *Libya/*LibyaAccount/*LibyaAcct/
  // *Libyan/*LibyanAccount/*BankLibyaAccount kin
  // survived; plain/*Name stay.
  if (/^(bna|bea|cpa)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(bna|bea|cpa|bankofalgeria)([-_]?bank)?[-_]?(algeria|algerian)([-_]?(account|acct))?$/i.test(key)) return true;
  if (/^(jumhouria|wahda|sahara)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(jumhouria|wahda|sahara|bankoflibya)([-_]?bank)?[-_]?(libya|libyan)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R120: Sudanese khartoum/omdurman/bluenile and
  // Yemeni tadhamon/cacbank/yemenbank *Account/
  // *Acct/*Number/*AcctNumber/*AcctNo/
  // *BankAccount/*BankAcct/*BankNumber/
  // *BankBankAccount/*BankBankBankAccount and
  // khartoum/omdurman/bluenile/bankofsudan *Sudan/
  // *SudanAccount/*SudanAcct/*Sudanese/
  // *SudaneseAccount/*BankSudanAccount,
  // tadhamon/cacbank/yemenbank/bankofyemen *Yemen/
  // *YemenAccount/*YemenAcct/*Yemeni/
  // *YemeniAccount/*BankYemenAccount kin survived;
  // plain/*Name stay.
  if (/^(khartoum|omdurman|bluenile)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(khartoum|omdurman|bluenile|bankofsudan)([-_]?bank)?[-_]?(sudan|sudanese)([-_]?(account|acct))?$/i.test(key)) return true;
  if (/^(tadhamon|cacbank|yemenbank)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(tadhamon|cacbank|yemenbank|bankofyemen)([-_]?bank)?[-_]?(yemen|yemeni)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R121: Mauritanian bpm/bnm/bmci and Somali
  // dahabshiil/salaambank/premierbank *Account/
  // *Acct/*Number/*AcctNumber/*AcctNo/
  // *BankAccount/*BankAcct/*BankNumber/
  // *BankBankAccount/*BankBankBankAccount and
  // bpm/bnm/bmci/bankofmauritania *Mauritania/
  // *MauritaniaAccount/*MauritaniaAcct/*Mauritanian/
  // *MauritanianAccount/*BankMauritaniaAccount,
  // dahabshiil/salaambank/premierbank/bankofsomalia
  // *Somalia/*SomaliaAccount/*SomaliaAcct/*Somali/
  // *SomaliAccount/*BankSomaliaAccount kin survived;
  // plain/*Name stay.
  if (/^(bpm|bnm|bmci)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(bpm|bnm|bmci|bankofmauritania)([-_]?bank)?[-_]?(mauritania|mauritanian)([-_]?(account|acct))?$/i.test(key)) return true;
  if (/^(dahabshiil|salaambank|premierbank)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(dahabshiil|salaambank|premierbank|bankofsomalia)([-_]?bank)?[-_]?(somalia|somali)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R122: Djiboutian bcimr/salaamafrican/
  // cacdjibouti and Comorian bfc/eximcomoros/snpsf
  // *Account/*Acct/*Number/*AcctNumber/*AcctNo/
  // *BankAccount/*BankAcct/*BankNumber/
  // *BankBankAccount/*BankBankBankAccount and
  // bcimr/salaamafrican/cacdjibouti/bankofdjibouti
  // *Djibouti/*DjiboutiAccount/*DjiboutiAcct/
  // *Djiboutian/*DjiboutianAccount/
  // *BankDjiboutiAccount, bfc/eximcomoros/snpsf/
  // bankofcomoros *Comoros/*ComorosAccount/
  // *ComorosAcct/*Comorian/*ComorianAccount/
  // *BankComorosAccount kin survived;
  // plain/*Name stay.
  if (/^(bcimr|salaamafrican|cacdjibouti)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(bcimr|salaamafrican|cacdjibouti|bankofdjibouti)([-_]?bank)?[-_]?(djibouti|djiboutian)([-_]?(account|acct))?$/i.test(key)) return true;
  if (/^(bfc|eximcomoros|snpsf)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(bfc|eximcomoros|snpsf|bankofcomoros)([-_]?bank)?[-_]?(comoros|comorian)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R123: Palestinian quds/pib/arabislamic and
  // Eritrean himbol/hcbe/cberitrea *Account/*Acct/
  // *Number/*AcctNumber/*AcctNo/*BankAccount/
  // *BankAcct/*BankNumber/*BankBankAccount/
  // *BankBankBankAccount and quds/pib/arabislamic/
  // bankofpalestine *Palestine/*PalestineAccount/
  // *PalestineAcct/*Palestinian/*PalestinianAccount/
  // *BankPalestineAccount, himbol/hcbe/cberitrea/
  // bankoferitrea *Eritrea/*EritreaAccount/
  // *EritreaAcct/*Eritrean/*EritreanAccount/
  // *BankEritreaAccount kin survived; plain/*Name stay.
  if (/^(quds|pib|arabislamic)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(quds|pib|arabislamic|bankofpalestine)([-_]?bank)?[-_]?(palestine|palestinian)([-_]?(account|acct))?$/i.test(key)) return true;
  if (/^(himbol|hcbe|cberitrea)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(himbol|hcbe|cberitrea|bankoferitrea)([-_]?bank)?[-_]?(eritrea|eritrean)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R124: Ethiopian dashen/awash/abyssinia and
  // Kenyan ncba/dtbkenya/familybank *Account/*Acct/
  // *Number/*AcctNumber/*AcctNo/*BankAccount/
  // *BankAcct/*BankNumber/*BankBankAccount/
  // *BankBankBankAccount and dashen/awash/abyssinia/
  // bankofethiopia *Ethiopia/*EthiopiaAccount/
  // *EthiopiaAcct/*Ethiopian/*EthiopianAccount/
  // *BankEthiopiaAccount, ncba/dtbkenya/familybank/
  // bankofkenya *Kenya/*KenyaAccount/*KenyaAcct/
  // *Kenyan/*KenyanAccount/*BankKenyaAccount kin
  // survived; plain/*Name stay.
  if (/^(dashen|awash|abyssinia)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(dashen|awash|abyssinia|bankofethiopia)([-_]?bank)?[-_]?(ethiopia|ethiopian)([-_]?(account|acct))?$/i.test(key)) return true;
  if (/^(ncba|dtbkenya|familybank)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(ncba|dtbkenya|familybank|bankofkenya)([-_]?bank)?[-_]?(kenya|kenyan)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R125: Ugandan stanbic/centenary/dfcu and
  // Tanzanian crdb/nmb/nbc *Account/*Acct/
  // *Number/*AcctNumber/*AcctNo/*BankAccount/
  // *BankAcct/*BankNumber/*BankBankAccount/
  // *BankBankBankAccount and stanbic/centenary/
  // dfcu/bankofuganda *Uganda/*UgandaAccount/
  // *UgandaAcct/*Ugandan/*UgandanAccount/
  // *BankUgandaAccount, crdb/nmb/nbc/
  // bankoftanzania *Tanzania/*TanzaniaAccount/
  // *TanzaniaAcct/*Tanzanian/*TanzanianAccount/
  // *BankTanzaniaAccount kin survived;
  // plain/*Name stay.
  if (/^(stanbic|centenary|dfcu)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(stanbic|centenary|dfcu|bankofuganda)([-_]?bank)?[-_]?(uganda|ugandan)([-_]?(account|acct))?$/i.test(key)) return true;
  if (/^(crdb|nmb|nbc)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(crdb|nmb|nbc|bankoftanzania)([-_]?bank)?[-_]?(tanzania|tanzanian)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R126: Rwandan bankofkigali/cogebanque/
  // bprbank and Burundian bancobu/
  // interbankburundi/bcb *Account/*Acct/
  // *Number/*AcctNumber/*AcctNo/*BankAccount/
  // *BankAcct/*BankNumber/*BankBankAccount/
  // *BankBankBankAccount and bankofkigali/
  // cogebanque/bprbank/bankofrwanda *Rwanda/
  // *RwandaAccount/*RwandaAcct/*Rwandan/
  // *RwandanAccount/*BankRwandaAccount, bancobu/
  // interbankburundi/bcb/bankofburundi *Burundi/
  // *BurundiAccount/*BurundiAcct/*Burundian/
  // *BurundianAccount/*BankBurundiAccount kin
  // survived; plain/*Name stay.
  if (/^(bankofkigali|cogebanque|bprbank)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(bankofkigali|cogebanque|bprbank|bankofrwanda)([-_]?bank)?[-_]?(rwanda|rwandan)([-_]?(account|acct))?$/i.test(key)) return true;
  if (/^(bancobu|interbankburundi|bcb)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(bancobu|interbankburundi|bcb|bankofburundi)([-_]?bank)?[-_]?(burundi|burundian)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R127: Zambian zanaco/atlasmara/zicb and
  // Malawian nbm/nbs/fdhbank *Account/*Acct/
  // *Number/*AcctNumber/*AcctNo/*BankAccount/
  // *BankAcct/*BankNumber/*BankBankAccount/
  // *BankBankBankAccount and zanaco/atlasmara/
  // zicb/bankofzambia *Zambia/*ZambiaAccount/
  // *ZambiaAcct/*Zambian/*ZambianAccount/
  // *BankZambiaAccount, nbm/nbs/fdhbank/
  // bankofmalawi *Malawi/*MalawiAccount/
  // *MalawiAcct/*Malawian/*MalawianAccount/
  // *BankMalawiAccount kin survived;
  // plain/*Name stay.
  if (/^(zanaco|atlasmara|zicb)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(zanaco|atlasmara|zicb|bankofzambia)([-_]?bank)?[-_]?(zambia|zambian)([-_]?(account|acct))?$/i.test(key)) return true;
  if (/^(nbm|nbs|fdhbank)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(nbm|nbs|fdhbank|bankofmalawi)([-_]?bank)?[-_]?(malawi|malawian)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R128: Mozambican bim/bci/mozabanco and
  // Malagasy bni/boamadagascar/bmoi *Account/*Acct/
  // *Number/*AcctNumber/*AcctNo/*BankAccount/
  // *BankAcct/*BankNumber/*BankBankAccount/
  // *BankBankBankAccount and bim/bci/
  // mozabanco/bankofmozambique *Mozambique/*MozambiqueAccount/
  // *MozambiqueAcct/*Mozambican/*MozambicanAccount/
  // *BankMozambiqueAccount, bni/boamadagascar/bmoi/
  // bankofmadagascar *Madagascar/*MadagascarAccount/
  // *MadagascarAcct/*Malagasy/*MalagasyAccount/
  // *BankMadagascarAccount kin survived;
  // plain/*Name stay.
  if (/^(bim|bci|mozabanco)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(bim|bci|mozabanco|bankofmozambique)([-_]?bank)?[-_]?(mozambique|mozambican)([-_]?(account|acct))?$/i.test(key)) return true;
  if (/^(bni|boamadagascar|bmoi)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(bni|boamadagascar|bmoi|bankofmadagascar)([-_]?bank)?[-_]?(madagascar|malagasy)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R129: Mauritian mcb/sbm/maubank and
  // Seychellois nouvobanq/absaseychelles/
  // seychellescommercialbank *Account/*Acct/
  // *Number/*AcctNumber/*AcctNo/*BankAccount/
  // *BankAcct/*BankNumber/*BankBankAccount/
  // *BankBankBankAccount and mcb/sbm/maubank/
  // bankofmauritius *Mauritius/*MauritiusAccount/
  // *MauritiusAcct/*Mauritian/*MauritianAccount/
  // *BankMauritiusAccount, nouvobanq/absaseychelles/
  // seychellescommercialbank/bankofseychelles
  // *Seychelles/*SeychellesAccount/*SeychellesAcct/
  // *Seychellois/*SeychelloisAccount/
  // *BankSeychellesAccount kin survived
  // (mcbAccount already stripped generically);
  // plain/*Name stay.
  if (/^(mcb|sbm|maubank)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(mcb|sbm|maubank|bankofmauritius)([-_]?bank)?[-_]?(mauritius|mauritian)([-_]?(account|acct))?$/i.test(key)) return true;
  if (/^(nouvobanq|absaseychelles|seychellescommercialbank)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(nouvobanq|absaseychelles|seychellescommercialbank|bankofseychelles)([-_]?bank)?[-_]?(seychelles|seychellois)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R130: Comorian biccomoros/
  // eximbankcomoros/bdc *Account/*Acct/*Number/
  // *AcctNumber/*AcctNo/*BankAccount/*BankAcct/
  // *BankNumber/*BankBankAccount/
  // *BankBankBankAccount and biccomoros/
  // eximbankcomoros/bdc/bankofcomoros *Comoros/
  // *ComorosAccount/*ComorosAcct/*Comorian/
  // *ComorianAccount/*BankComorosAccount kin
  // survived (mcbAccount held); plain/*Name stay.
  if (/^(biccomoros|eximbankcomoros|bdc)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(biccomoros|eximbankcomoros|bdc|bankofcomoros)([-_]?bank)?[-_]?(comoros|comorian)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R131: Djiboutian salaam/cac *Account/*Acct/
  // *Number/*AcctNumber/*AcctNo/*BankAccount/
  // *BankAcct/*BankNumber/*BankBankAccount/
  // *BankBankBankAccount and salaam/cac/
  // bankofdjibouti *Djibouti/*DjiboutiAccount/
  // *DjiboutiAcct/*Djiboutian/*DjiboutianAccount/
  // *BankDjiboutiAccount kin survived
  // (bcimrAccount held); plain/*Name stay.
  if (/^(salaam|cac)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(salaam|cac|bankofdjibouti)([-_]?bank)?[-_]?(djibouti|djiboutian)([-_]?(account|acct))?$/i.test(key)
    && !/^cacdjibouti$/.test(key)) return true; // bare lowercase cacdjibouti stays (R122); cacDjibouti strips (R131)
  // R23R132: Eritrean commercialbankoferitrea/eidb
  // *Account/*Acct/*Number/*AcctNumber/*AcctNo/
  // *BankAccount/*BankAcct/*BankNumber/
  // *BankBankAccount/*BankBankBankAccount and
  // commercialbankoferitrea/eidb/bankoferitrea
  // *Eritrea/*EritreaAccount/*EritreaAcct/
  // *Eritrean/*EritreanAccount/
  // *BankEritreaAccount kin survived
  // (himbolAccount held); plain/*Name stay.
  if (/^(commercialbankoferitrea|eidb)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(commercialbankoferitrea|eidb|bankoferitrea)([-_]?bank)?[-_]?(eritrea|eritrean)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R133: Eritrean housingandcommercebankoferitrea/
  // eritreaninvestmentanddevelopmentbank *Account/
  // *Acct/*Number/*AcctNumber/*AcctNo/*BankAccount/
  // *BankAcct/*BankNumber/*BankBankAccount/
  // *BankBankBankAccount and both + bankoferitrea
  // *Eritrea/*EritreaAccount/*EritreaAcct/*Eritrean/
  // *EritreanAccount/*BankEritreaAccount kin survived
  // (commercialbankoferitreaAccount held); plain/*Name stay.
  if (/^(housingandcommercebankoferitrea|eritreaninvestmentanddevelopmentbank)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(housingandcommercebankoferitrea|eritreaninvestmentanddevelopmentbank|bankoferitrea)([-_]?bank)?[-_]?(eritrea|eritrean)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R134: Eritrean nationalbankoferitrea/
  // centralbankoferitrea/bankofasmara (and
  // bankoferitrea itself) *Account/*Acct/*Number/
  // *AcctNumber/*AcctNo/*BankAccount/*BankAcct/
  // *BankNumber/*BankBankAccount/
  // *BankBankBankAccount and all four
  // *Eritrea/*EritreaAccount/*EritreaAcct/
  // *Eritrean/*EritreanAccount/
  // *BankEritreaAccount/*Asmara/*AsmaraAccount/
  // *AsmaraAcct/*BankAsmaraAccount kin survived
  // (housingandcommercebankoferitreaAccount held);
  // plain/*Name stay.
  if (/^(nationalbankoferitrea|centralbankoferitrea|bankofasmara|bankoferitrea)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(nationalbankoferitrea|centralbankoferitrea|bankofasmara|bankoferitrea)([-_]?bank)?[-_]?(eritrea|eritrean|asmara)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R135: Ethiopian commercialbankofethiopia/
  // ethiopiancommercialbank/bankofabyssinia
  // *Account/*Acct/*Number/*AcctNumber/*AcctNo/
  // *BankAccount/*BankAcct/*BankNumber/
  // *BankBankAccount/*BankBankBankAccount and
  // *Ethiopia/*EthiopiaAccount/*EthiopiaAcct/
  // *Ethiopian/*EthiopianAccount/
  // *BankEthiopiaAccount/*Abyssinia/
  // *AbyssiniaAccount/*AbyssiniaAcct/
  // *BankAbyssiniaAccount kin survived
  // (Eritrean kin held); plain/*Name stay.
  if (/^(commercialbankofethiopia|ethiopiancommercialbank|bankofabyssinia)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(commercialbankofethiopia|ethiopiancommercialbank|bankofabyssinia)([-_]?bank)?[-_]?(ethiopia|ethiopian|abyssinia)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R136: Djibouti bankofdjibouti/
  // banquecentralededjibouti *Account/*Acct/
  // *Number/*AcctNumber/*AcctNo/*BankAccount/
  // *BankAcct/*BankNumber/*BankBankAccount/
  // *BankBankBankAccount and *Djibouti/
  // *DjiboutiAccount/*DjiboutiAcct/*Djiboutian/
  // *DjiboutianAccount/*DjiboutianAcct/
  // *BankDjiboutiAccount kin survived
  // (Ethiopian kin held); plain/*Name stay.
  if (/^(bankofdjibouti|banquecentralededjibouti)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(bankofdjibouti|banquecentralededjibouti)([-_]?bank)?[-_]?(djibouti|djiboutian)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R137: Somalia bankofsomalia/
  // centralbankofsomalia *Account/*Acct/*Number/
  // *AcctNumber/*AcctNo/*BankAccount/*BankAcct/
  // *BankNumber/*BankBankAccount/
  // *BankBankBankAccount and *Somalia/
  // *SomaliaAccount/*SomaliaAcct/*Somali/
  // *SomaliAccount/*SomaliAcct/
  // *BankSomaliaAccount kin survived (Djibouti
  // kin held; bankofsomaliaSomalia kin already
  // stripped); plain/*Name stay.
  if (/^(bankofsomalia|centralbankofsomalia)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(bankofsomalia|centralbankofsomalia)([-_]?bank)?[-_]?(somalia|somali)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R138: somalicentralbank/
  // centralbanksomalia *Account/*Acct/*Number/
  // *AcctNumber/*AcctNo/*BankAccount/*BankAcct/
  // *BankNumber/*BankBankAccount/
  // *BankBankBankAccount and *Somalia/
  // *SomaliaAccount/*SomaliaAcct/*Somali/
  // *SomaliAccount/*SomaliAcct/
  // *BankSomaliaAccount kin survived
  // (bankofsomalia kin held); plain/*Name stay.
  if (/^(somalicentralbank|centralbanksomalia)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(somalicentralbank|centralbanksomalia)([-_]?bank)?[-_]?(somalia|somali)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R139: somaliabank/banksomalia
  // *Account/*Acct/*Number/*AcctNumber/*AcctNo/
  // *BankAccount/*BankAcct/*BankNumber/
  // *BankBankAccount/*BankBankBankAccount and
  // *Somalia/*SomaliaAccount/*SomaliaAcct/
  // *Somali/*SomaliAccount/*SomaliAcct/
  // *BankSomaliaAccount kin survived
  // (somalicentralbank kin held); plain/*Name stay.
  if (/^(somaliabank|banksomalia)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(somaliabank|banksomalia)([-_]?bank)?[-_]?(somalia|somali)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R140: somalibank/banksomali/
  // somalicentral/centralbanksomali/
  // eritreabank/bankeritrea *Account/*Acct/
  // *Number/*AcctNumber/*AcctNo/*BankAccount/
  // *BankAcct/*BankNumber/*BankBankAccount/
  // *BankBankBankAccount and *Somalia/
  // *SomaliaAccount/*SomaliaAcct/*Somali/
  // *SomaliAccount/*SomaliAcct/
  // *BankSomaliaAccount/*BankSomaliAccount/
  // *Eritrea/*EritreaAccount/*EritreaAcct/
  // *Eritrean/*EritreanAccount/*EritreanAcct/
  // *BankEritreaAccount kin survived
  // (somaliabank kin held); plain/*Name stay.
  if (/^(somalibank|banksomali|somalicentral|centralbanksomali|eritreabank|bankeritrea)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(somalibank|banksomali|somalicentral|centralbanksomali|eritreabank|bankeritrea)([-_]?bank)?[-_]?(somalia|somali|eritrea|eritrean)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R141: djiboutibank/bankdjibouti +
  // somalilandbank/banksomaliland *Account/*Acct/
  // *Number/*AcctNumber/*AcctNo/*BankAccount/
  // *BankAcct/*BankNumber/*BankBankAccount/
  // *BankBankBankAccount and *Djibouti/
  // *DjiboutiAccount/*DjiboutiAcct/*Djiboutian/
  // *DjiboutianAccount/*DjiboutianAcct/
  // *BankDjiboutiAccount/*Somaliland/
  // *SomalilandAccount/*SomalilandAcct/
  // *BankSomalilandAccount kin survived
  // (somalibank kin held); plain/*Name stay.
  if (/^(djiboutibank|bankdjibouti|somalilandbank|banksomaliland)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(djiboutibank|bankdjibouti|somalilandbank|banksomaliland)([-_]?bank)?[-_]?(djibouti|djiboutian|somaliland)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R142: centralbankdjibouti/djibouticentral +
  // somalilandcentral/centralsomaliland *Account/*Acct/
  // *Number/*AcctNumber/*AcctNo/*BankAccount/
  // *BankAcct/*BankNumber/*BankBankAccount/
  // *BankBankBankAccount and *Djibouti/
  // *DjiboutiAccount/*DjiboutiAcct/*Djiboutian/
  // *DjiboutianAccount/*DjiboutianAcct/
  // *BankDjiboutiAccount/*Somaliland/
  // *SomalilandAccount/*SomalilandAcct/
  // *BankSomalilandAccount/*Central/*CentralAccount/
  // *CentralAcct/*BankCentralAccount kin survived
  // (djiboutibank kin held); plain/*Name stay.
  if (/^(centralbankdjibouti|djibouticentral|somalilandcentral|centralsomaliland)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(centralbankdjibouti|djibouticentral|somalilandcentral|centralsomaliland)([-_]?bank)?[-_]?(djibouti|djiboutian|somaliland|central)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R143: centralbanksomaliland/somalilandcentralbank +
  // djibouticentralbank/centraldjiboutibank *Account/*Acct/
  // *Number/*AcctNumber/*AcctNo/*BankAccount/*BankAcct/
  // *BankNumber/*BankBankAccount/*BankBankBankAccount and
  // *Djibouti/*DjiboutiAccount/*DjiboutiAcct/*Djiboutian/
  // *DjiboutianAccount/*DjiboutianAcct/*BankDjiboutiAccount/
  // *Somaliland/*SomalilandAccount/*SomalilandAcct/
  // *BankSomalilandAccount/*Central/*CentralAccount/
  // *CentralAcct/*BankCentralAccount kin survived
  // (centralbankdjibouti kin held); plain/*Name stay.
  if (/^(centralbanksomaliland|somalilandcentralbank|djibouticentralbank|centraldjiboutibank)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(centralbanksomaliland|somalilandcentralbank|djibouticentralbank|centraldjiboutibank)([-_]?bank)?[-_]?(djibouti|djiboutian|somaliland|central)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R144: bankcentraldjibouti/djiboutibankcentral +
  // bankcentralsomaliland/somalilandbankcentral *Account/*Acct/
  // *Number/*AcctNumber/*AcctNo/*BankAccount/*BankAcct/
  // *BankNumber/*BankBankAccount/*BankBankBankAccount and
  // *Djibouti/*DjiboutiAccount/*DjiboutiAcct/*Djiboutian/
  // *DjiboutianAccount/*DjiboutianAcct/*BankDjiboutiAccount/
  // *Somaliland/*SomalilandAccount/*SomalilandAcct/
  // *BankSomalilandAccount/*Central/*CentralAccount/
  // *CentralAcct/*BankCentralAccount kin survived
  // (centralbanksomaliland kin held); plain/*Name stay.
  if (/^(bankcentraldjibouti|djiboutibankcentral|bankcentralsomaliland|somalilandbankcentral)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(bankcentraldjibouti|djiboutibankcentral|bankcentralsomaliland|somalilandbankcentral)([-_]?bank)?[-_]?(djibouti|djiboutian|somaliland|central)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R145: bankdjibouticentral/banksomalilandcentral
  // *Account/*Acct/*Number/*AcctNumber/*AcctNo/*BankAccount/
  // *BankAcct/*BankNumber/*BankBankAccount/*BankBankBankAccount
  // and *Djibouti/*DjiboutiAccount/*DjiboutiAcct/*Djiboutian/
  // *DjiboutianAccount/*DjiboutianAcct/*BankDjiboutiAccount/
  // *Somaliland/*SomalilandAccount/*SomalilandAcct/
  // *BankSomalilandAccount/*Central/*CentralAccount/
  // *CentralAcct/*BankCentralAccount kin survived
  // (centralsomalilandbankAcct held); plain/*Name stay.
  if (/^(bankdjibouticentral|banksomalilandcentral)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(bankdjibouticentral|banksomalilandcentral)([-_]?bank)?[-_]?(djibouti|djiboutian|somaliland|central)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R146: centralsomalilandbank deeper kin
  // *BankBankBankAccount/*BankDjiboutiAccount/
  // *BankSomalilandAccount/*BankCentralAccount
  // survived (centralsomalilandbankAccount +
  // centraldjiboutibank deeper kin held);
  // plain/*Name stay.
  // R23R147: centralsomalilandbank deeper kin
  // *BankBankBankBankAccount/*BankBankDjiboutiAccount/
  // *BankBankSomalilandAccount/*BankBankCentralAccount
  // survived (*BankBankBankAccount held); plain/*Name stay.
  // R23R159: centralsomalilandbank deeper kin
  // *Bank×16Account/*Bank×14Djibouti/Somaliland/
  // CentralAccount survived (*Bank×15Account +
  // *Bank×13DjiboutiAccount held); plain/*Name stay.
  // R23R158: centralsomalilandbank deeper kin
  // *Bank×15Account/*Bank×13Djibouti/Somaliland/
  // CentralAccount survived (*Bank×14Account +
  // *Bank×12DjiboutiAccount held); plain/*Name stay.
  // R23R157: centralsomalilandbank deeper kin
  // *Bank×14Account/*Bank×12Djibouti/Somaliland/
  // CentralAccount survived (*Bank×13Account +
  // *Bank×11DjiboutiAccount held); plain/*Name stay.
  // R23R156: centralsomalilandbank deeper kin
  // *Bank×13Account/*Bank×11Djibouti/Somaliland/
  // CentralAccount survived (*Bank×12Account +
  // *Bank×10DjiboutiAccount held); plain/*Name stay.
  // R23R155: centralsomalilandbank deeper kin
  // *Bank×12Account/*Bank×10Djibouti/Somaliland/
  // CentralAccount survived (*Bank×11Account +
  // *Bank×9DjiboutiAccount held); plain/*Name stay.
  // R23R154: centralsomalilandbank deeper kin
  // *Bank×11Account/*Bank×9Djibouti/Somaliland/
  // CentralAccount survived (*Bank×10Account +
  // *Bank×8DjiboutiAccount held); plain/*Name stay.
  // R23R153: centralsomalilandbank deeper kin
  // *Bank×10Account/*Bank×8Djibouti/Somaliland/
  // CentralAccount survived (*Bank×9Account +
  // *Bank×7DjiboutiAccount held); plain/*Name stay.
  // R23R152: centralsomalilandbank deeper kin
  // *Bank×9Account/*Bank×7Djibouti/Somaliland/
  // CentralAccount survived (*Bank×8Account +
  // *Bank×6DjiboutiAccount held); plain/*Name stay.
  // R23R151: centralsomalilandbank deeper kin
  // *Bank×8Account/*Bank×6Djibouti/Somaliland/
  // CentralAccount survived (*Bank×7Account +
  // *Bank×5DjiboutiAccount held); plain/*Name stay.
  // R23R150: centralsomalilandbank deeper kin
  // *Bank×7Account/*Bank×5Djibouti/Somaliland/
  // CentralAccount survived (*Bank×6Account +
  // *Bank×4DjiboutiAccount held); plain/*Name stay.
  // R23R149: centralsomalilandbank deeper kin
  // *BankBankBankBankBankBankAccount/*BankBankBank-
  // BankDjiboutiAccount/*BankBankBankBankCentral-
  // Account survived (*BankBankBankBankBankAccount
  // held); plain/*Name stay.
  // R23R148: centralsomalilandbank deeper kin
  // *BankBankBankBankBankAccount/*BankBankBankDjibouti-
  // Account/*BankBankBankCentralAccount survived
  // (*BankBankBankBankAccount held); plain/*Name stay.
  // R23R160: centralsomalilandbank deeper kin
  // *Bank×17Account/*Bank×15Djibouti/Somaliland/
  // CentralAccount survived (*Bank×16Account +
  // *Bank×14DjiboutiAccount held); plain/*Name stay.
  // R23R161: *Bank×18Account/*Bank×16Djibouti/
  // Somaliland/CentralAccount survived — any repeat
  // count now (plain/*Name still stay: suffix needed).
  if (/^centralsomalilandbank([-_]?bank)*[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^centralsomalilandbank([-_]?bank)*[-_]?(djibouti|djiboutian|somaliland|central)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R162: *Bank repeat pattern-held; fresh kin
  // centralbankofsomaliland/bankofsomaliland
  // *Account/*Acct/*Number/*BankAccount/*BankAcct/
  // *Somaliland(Account/Acct)/*DjiboutiAccount/
  // *CentralAccount/*AcctNumber/*AcctNo survived
  // (bankofdjibouti/centralbankofsomalia held);
  // plain/*Name stay.
  if (/^(centralbankofsomaliland|bankofsomaliland)([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^(centralbankofsomaliland|bankofsomaliland)([-_]?bank)?[-_]?(somaliland|djibouti|central)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R163: fresh kin centralbankofdjibouti
  // *Account/*Acct/*Number/*BankAccount/*BankAcct/
  // *Djibouti(Account/Acct)/*SomalilandAccount/
  // *CentralAccount/*AcctNumber/*AcctNo survived
  // (bankofdjibouti held); plain/*Name stay.
  if (/^centralbankofdjibouti([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^centralbankofdjibouti([-_]?bank)?[-_]?(somaliland|djibouti|central)([-_]?(account|acct))?$/i.test(key)) return true;
  // R23R164: fresh kin centralbankofethiopia
  // *Account/*Acct/*Number/*BankAccount/*BankAcct/
  // *Ethiopia(Account/Acct)/*AbyssiniaAccount/
  // *DjiboutiAccount/*SomalilandAccount/
  // *CentralAccount/*AcctNumber/*AcctNo survived
  // (centralbankofdjibouti held); plain/*Name stay.
  if (/^centralbankofethiopia([-_]?bank){0,3}[-_]?(account|acct|number|acct[-_]?(number|no))$/i.test(key)) return true;
  if (/^centralbankofethiopia([-_]?bank)?[-_]?(ethiopia|ethiopian|abyssinia|djibouti|somaliland|central)([-_]?(account|acct))?$/i.test(key)) return true;
  if (/^(broker|brokerage|trading)[-_]?id$/i.test(key)) return true;
  if (/^depot[-_]?number$/i.test(key)) return true;
  return /(?:api|private|secret|access|encryption|signing|master|ssh|auth|session|account|service[-_]?account|service[-_]?role|consumer|license|activation|vault|device|shared|client|server|service|admin|host|vapid|push|sdk|grading|pairing|invite|join|room|meeting|class|groq|gemini|openai|anthropic|zoom|grain|perplexity|cerebras|fireworks|stripe|twilio|sendgrid|mailgun)[-_]?key(?:id|value)?$/i.test(key);
}

/**
 * Review 2026-12-14 #35: the same live links can hide inside free-text
 * string values (a note/description/answer carrying a Zoom join URL or
 * a Grain recording URL under an innocent key). Redact those URLs in
 * every exported string, in both modes.
 */
function redactLiveLinksFromText(value: string): string {
  return applyReplacements(value, [
    // R23R9: a PEM private-key block pasted into a note leaked whole
    // (the label pattern needs `privateKey:` — PEM has spaces/dashes),
    // as did URL userinfo credentials (postgres://user:pass@host) and
    // Discord/Slack webhook URLs, whose path IS the credential.
    [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, '[token-redacted]'],
    // Real-scenario 2026-12-22: a bare/spaced IBAN in a note leaked —
    // the IBAN label pattern ate only the first group (EG38) and left
    // the rest reconstructable, and "حسابي EG38…" leaked whole. An
    // InstaPay handle (name@instapay) is a payment destination too.
    [/\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){2,7}(?:[ ]?[A-Z0-9]{1,3})?\b/g,
      (m) => { const s = m.replace(/ /g, ''); return s.length >= 15 && s.length <= 34 ? '[token-redacted]' : m; }],
    [/\b[A-Za-z0-9._%+-]+@instapay\b/gi, '[token-redacted]'],
    // Team9 real 2026-12-22: the InstaPay payment LINK he sends
    // parents (ipn.eg/S/<name>/instapay/<code>, scheme or not) and
    // instapay:// deep links leaked whole — only the @instapay
    // handle was redacted. The link IS a payment destination.
    [/(?:https?:\/\/)?(?:www\.)?ipn\.eg\/[^\s"']*/gi, '[link-redacted]'],
    [/instapay:\/\/[^\s"']*/gi, '[link-redacted]'],
    // Team9 real: labelled pairing/sync codes (the one-action device
    // pairing credential) and Fawry payment codes leaked in notes —
    // no label pattern knew كود الاقتران/المزامنة/فوري or pairing
    // code. Value must contain a digit so ordinary prose
    // («كود المزامنة مطلوب») stays.
    [/((?:كود|رمز)\s+(?:الاقتران|المزامنة|فوري|أمان|امان)|pairing\s+code|sync\s+code|fawry\s+code)(\s*[:=]\s*|\s+)("[^"]*"|'[^']*'|[^\s"',}]+)/gi,
      (m, label, sep, value) => /\d/.test(String(value)) ? `${label}${sep}[token-redacted]` : m],
    // Team9 real: a bare Egyptian national ID (14 digits: century
    // 2/3 + YYMMDD + governorate/serial/check) typed into a note
    // leaked — only the الرقم القومي label redacted. Validate the
    // birth-date part so ordinary 14-digit numbers stay.
    [/\b[23]\d{13}\b/g, (m) => {
      const mm = Number(m.slice(3, 5)); const dd = Number(m.slice(5, 7));
      return mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31 ? '[token-redacted]' : m;
    }],
    // R23R15: empty-user userinfo (redis://:pass@host) — the
    // username group demanded a character, so the password leaked.
    [/\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@\"']*:[^\s/@\"']+@/gi, '[token-redacted]@'],
    // R23R18: token-only userinfo (Sentry DSN https://<key>@host,
    // git https://<token>@github.com) has no colon, so it leaked;
    // Zapier/IFTTT/Make webhook paths are credentials like Discord's.
    [/\b([a-z][a-z0-9+.-]*:\/\/)[A-Za-z0-9._~%+-]{8,}@/gi, '$1[token-redacted]@'],
    [/(?:https?:\/\/)?(?:hooks\.zapier\.com\/hooks\/catch|maker\.ifttt\.com\/trigger|hook\.[a-z0-9-]+\.make\.com)\/[^\s\"']*/gi, '[link-redacted]'],
    [/(?:https?:\/\/)?(?:discord(?:app)?\.com\/api\/webhooks|hooks\.slack\.com\/services)\/[^\s\"']*/gi, '[link-redacted]'],
    // Tenth review: YouTube (unlisted recording links), Telegram invite/
    // channel links, Dailymotion, parent-portal token links and
    // homework short links hid in free text under innocent keys.
    [/https?:\/\/[^\s"']*(?:zoom\.us|grain\.com|meet\.google\.com|youtube\.com|youtu\.be|t\.me|telegram\.me|dailymotion\.com|dai\.ly|chat\.whatsapp\.com|whatsapp\.com\/channel)[^\s"']*/gi, '[link-redacted]'],
    // calendar #7: scheme-less WhatsApp group invite / channel links.
    [/(?:https?:\/\/)?chat\.whatsapp\.com\/[^\s"']*/gi, '[link-redacted]'],
    [/(?:https?:\/\/)?(?:www\.)?whatsapp\.com\/channel\/[^\s"']*/gi, '[link-redacted]'],
    // Review 2026-12-15 P3-40: scheme-less spellings of the same live
    // links (youtube.com/watch?v=…, youtu.be/…, t.me/…, grain.com/…,
    // meet.google.com/…, dailymotion.com/…, dai.ly/…, zoom.us/…)
    // survived because only zoom.us had a scheme-less pattern.
    [/(?:https?:\/\/)?(?:www\.)?(?:[a-z0-9-]+\.)?(?:zoom\.us|grain\.com|meet\.google\.com|youtube\.com|youtu\.be|t\.me|telegram\.me|dailymotion\.com|dai\.ly)\/[^\s"']*/gi, '[link-redacted]'],
    [/https?:\/\/[^\s"']*(?:\/parent\b|portal[^\s"']*[?&]token=|Herr-Abdul-rahman\/[A-Za-z0-9]{6,10}\b)[^\s"']*/gi, '[link-redacted]'],
    // P3-40: scheme-less portal/short links on any host
    // (example.com/parent?token=…, example.com/Herr-Abdul-rahman/AbC123).
    [/(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[^\s"'?#]*)?(?:\?[^\s"']*token=[^\s"']*|\/parent\b[^\s"']*|\/Herr-Abdul-rahman\/[A-Za-z0-9]{6,10}\b[^\s"']*)/gi, '[link-redacted]'],
    [/\bHerr-Abdul-rahman\/[A-Za-z0-9]{6,10}\b/g, '[link-redacted]'],
    // Review14 #39: bare credentials in free text (no link, no key):
    // Grain PATs, Bearer headers, JWTs, and labelled token/secret pairs.
    [/\bgrain_pat_[A-Za-z0-9._~+/=-]+/gi, '[token-redacted]'],
    // R23R8: bare provider API keys pasted into a note with no label
    // (GitHub/Google/Groq/Slack/AWS/OpenAI shapes) survived.
    [/\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g, '[token-redacted]'],
    [/\bgithub_pat_[A-Za-z0-9_]{20,}\b/g, '[token-redacted]'],
    [/\bAIza[A-Za-z0-9_-]{30,}\b/g, '[token-redacted]'], [/\bgsk_[A-Za-z0-9]{30,}\b/g, '[token-redacted]'],
    [/\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g, '[token-redacted]'], [/\bAKIA[A-Z0-9]{16}\b/g, '[token-redacted]'],
    [/\bsk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{24,}\b/g, '[token-redacted]'],
    // R23R10: more bare provider secrets (Google OAuth/client-secret,
    // GitLab, HuggingFace, xAI, SendGrid, Telegram bot, AWS session
    // key, DigitalOcean, Shopify, npm) leaked whole from notes.
    [/\bGOCSPX-[A-Za-z0-9_-]{20,}\b/g, '[token-redacted]'],
    [/\bya29\.[A-Za-z0-9_-]{20,}/g, '[token-redacted]'],
    [/\bglpat-[A-Za-z0-9_-]{20,}\b/g, '[token-redacted]'], [/\bhf_[A-Za-z0-9]{30,}\b/g, '[token-redacted]'],
    [/\bxai-[A-Za-z0-9_-]{30,}\b/g, '[token-redacted]'],
    [/\bSG\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{40,}\b/g, '[token-redacted]'],
    [/\b\d{8,10}:AA[A-Za-z0-9_-]{32,}\b/g, '[token-redacted]'], [/\bASIA[A-Z0-9]{16}\b/g, '[token-redacted]'],
    [/\bdop_v1_[a-f0-9]{60,}\b/g, '[token-redacted]'],
    [/\bshp(?:at|ca|pa|ss)_[a-f0-9]{30,}\b/g, '[token-redacted]'],
    [/\bnpm_[A-Za-z0-9]{30,}\b/g, '[token-redacted]'],
    // R23R11: Stripe webhook/restricted keys, Linear, Notion and
    // Supabase service keys pasted bare into a note leaked whole.
    [/\bwhsec_[A-Za-z0-9]{20,}\b/g, '[token-redacted]'],
    [/\brk_(?:live|test)_[A-Za-z0-9]{20,}\b/g, '[token-redacted]'],
    [/\blin_api_[A-Za-z0-9]{20,}\b/g, '[token-redacted]'], [/\bntn_[A-Za-z0-9]{20,}\b/g, '[token-redacted]'],
    [/\bsbp_[A-Za-z0-9]{20,}\b/g, '[token-redacted]'],
    // R23R12: Stripe secret keys use underscores (sk_live_… — the
    // sk- dash pattern above missed them), HTTP Basic credentials,
    // Google refresh tokens (1//0…) and Facebook access tokens
    // (EAA…) leaked whole from notes.
    [/\bsk_(?:live|test)_[A-Za-z0-9]{16,}\b/g, '[token-redacted]'],
    [/\bBasic\s+[A-Za-z0-9+/]{8,}={0,2}/gi, 'Basic [token-redacted]'],
    [/\b1\/\/[0-9A-Za-z_-]{20,}/g, '[token-redacted]'], [/\bEAA[A-Za-z0-9]{20,}\b/g, '[token-redacted]'],
    // R23R14: an otpauth:// enrolment URI embeds the TOTP seed,
    // generic credential query params (?secret=/?api_key=/
    // ?signature=) leaked, and bare Replicate/Resend/Tavily/
    // Firecrawl/PlanetScale/Sentry/PostHog/Pinecone/Doppler/Vault
    // keys pasted into a note leaked whole.
    [/otpauth:\/\/[^\s"']*/gi, '[token-redacted]'],
    [/([?&](?:secret|api[-_]?key|apikey|auth|signature|sig|password|passwd)=)[^&\s"']+/gi, '$1[token-redacted]'],
    [/\br8_[A-Za-z0-9]{20,}\b/g, '[token-redacted]'], [/\bre_[A-Za-z0-9_]{20,}\b/g, '[token-redacted]'],
    [/\btvly-[A-Za-z0-9_-]{16,}\b/g, '[token-redacted]'], [/\bfc-[a-f0-9]{24,}\b/gi, '[token-redacted]'],
    [/\bpscale_(?:tkn|pw|oauth)_[A-Za-z0-9_-]{16,}\b/g, '[token-redacted]'],
    [/\bsntrys_[A-Za-z0-9._-]{16,}/g, '[token-redacted]'], [/\bphx_[A-Za-z0-9]{24,}\b/g, '[token-redacted]'],
    [/\bpcsk_[A-Za-z0-9_-]{24,}\b/g, '[token-redacted]'],
    [/\bdp\.(?:st|pt|sa|ct)\.[A-Za-z0-9._-]{16,}/g, '[token-redacted]'],
    [/\bhv[sb]\.[A-Za-z0-9_-]{16,}\b/g, '[token-redacted]'],
    // R23R15: Slack app tokens (xapp-, xox* was covered), Twilio
    // SK+hex, Mailgun key-+hex and FCM server keys (AAAA…:APA91b…)
    // pasted bare into a note leaked whole.
    [/\bxapp-[A-Za-z0-9-]{10,}\b/g, '[token-redacted]'], [/\bSK[0-9a-f]{32}\b/g, '[token-redacted]'],
    [/\bkey-[0-9a-f]{32}\b/g, '[token-redacted]'],
    [/\bAAAA[A-Za-z0-9_-]{20,}:APA91b[A-Za-z0-9_-]{20,}/g, '[token-redacted]'],
    // R23R16: Perplexity/Cerebras/Fireworks keys, a PayPal access
    // token (A21AA…) and Discord bot/mfa tokens pasted bare into a
    // note leaked whole.
    [/\bpplx-[A-Za-z0-9_-]{20,}\b/g, '[token-redacted]'], [/\bcsk-[A-Za-z0-9_-]{20,}\b/g, '[token-redacted]'],
    [/\bfw_[A-Za-z0-9_-]{20,}\b/g, '[token-redacted]'], [/\bA21AA[A-Za-z0-9_-]{40,}/g, '[token-redacted]'],
    [/\bmfa\.[A-Za-z0-9_-]{40,}/g, '[token-redacted]'],
    // R23R18: Supabase secret keys (sb_secret_, the service-role
    // successor), Paddle and Polar API keys pasted bare leaked.
    [/\bsb_secret_[A-Za-z0-9_-]{16,}\b/g, '[token-redacted]'],
    [/\bpdl_(?:live|test)_apikey_[A-Za-z0-9_-]{16,}\b/g, '[token-redacted]'],
    [/\bpolar_oat_[A-Za-z0-9_-]{16,}\b/g, '[token-redacted]'],
    [/\b[A-Za-z0-9_-]{24,}\.[A-Za-z0-9_-]{6}\.[A-Za-z0-9_-]{27,}\b/g, '[token-redacted]'],
    // R23R19: signed-URL signatures (X-Amz-/X-Goog-Signature — the
    // generic param pattern demanded ?& immediately before the name)
    // and anyone-with-link sharing URLs (Drive/Docs/Dropbox/
    // OneDrive/MEGA, Calendar private iCal) leaked whole.
    [/([?&](?:[A-Za-z0-9_-]*signature|[A-Za-z0-9_-]*credential|awsaccesskeyid)=)[^&\s"']+/gi, '$1[token-redacted]'],
    // R23R21: scheme-less spellings of the R19/R20 anyone-with-link
    // hosts leaked whole (only https:// forms were redacted), as
    // did Notion/Canva/Miro/Google-Chat share links.
    [/(?:https?:\/\/)?(?:drive|docs)\.google\.com\/(?:file\/d|document\/d|spreadsheets\/d|presentation\/d|drive\/folders)\/[^\s"']*/gi, '[link-redacted]'],
    [/(?:https?:\/\/)?(?:www\.)?dropbox\.com\/(?:s|scl\/fi)\/[^\s"']*/gi, '[link-redacted]'],
    [/(?:https?:\/\/)?(?:1drv\.ms|mega\.nz\/(?:file|folder))\/[^\s"']*/gi, '[link-redacted]'],
    [/(?:https?:\/\/)?calendar\.google\.com\/calendar\/ical\/[^\s"']*\/private-[^\s"']*/gi, '[link-redacted]'],
    [/(?:https?:\/\/)?(?:www\.)?(?:notion\.so|notion\.site|canva\.com\/design|miro\.com\/app\/board|chat\.google\.com\/(?:room|dm))\/[^\s"']*/gi, '[link-redacted]'],
    // R23R20: other meeting/invite anyone-with-link URLs leaked
    // whole (Teams meetup-join, Webex, Jitsi/Whereby room names,
    // Discord/Slack/Signal invites, Figma file links), as did the
    // Telegram bot API URL (bot token in the path) and generic
    // webhook paths (Airtable genericWebhook, n8n /webhook/…),
    // whose path IS the credential like Discord/Slack webhooks.
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:teams\.microsoft\.com\/l\/meetup-join|webex\.com|meet\.jit\.si|whereby\.com)\/[^\s"']*/gi, '[link-redacted]'],
    [/(?:https?:\/\/)?(?:discord\.gg|discord\.com\/invite|join\.slack\.com\/[^\s"']*shared_invite|signal\.group)\/[^\s"']*/gi, '[link-redacted]'],
    [/(?:https?:\/\/)?(?:www\.)?figma\.com\/(?:file|design|proto)\/[^\s"']*/gi, '[link-redacted]'],
    [/(?:https?:\/\/)?api\.telegram\.org\/bot[^\s"']*/gi, '[link-redacted]'],
    [/https?:\/\/[^\s"']*webhook[^\s"']*/gi, '[link-redacted]'],
    // R23R22: anyone-with-link share hosts beyond Drive/Dropbox
    // (Box/Loom/WeTransfer/MediaFire/Gofile/SharePoint/Airtable/
    // iCloud), recording hosts (Vimeo/Streamable) and link
    // shorteners (which can hide any of the above) leaked whole,
    // scheme and scheme-less.
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:box\.com\/s|loom\.com\/share|we\.tl\/t-|mediafire\.com\/file|gofile\.io\/d|sharepoint\.com\/:[a-z]:|airtable\.com\/shr|icloud\.com\/iclouddrive)[^\s"']*/gi, '[link-redacted]'],
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:vimeo\.com|streamable\.com|bit\.ly|tinyurl\.com|t\.co|rb\.gy|shorturl\.at)\/[^\s"']+/gi, '[link-redacted]'],
    // R23R33: booking/classroom/form/file-share anyone-with-link
    // hosts (calendly/padlet/kahoot/quizizz/forms.gle/typeform/
    // doodle/trello-invite/file.io/tmpfiles/swisstransfer/
    // pcloud.link/calendar-cid/classroom/discord-channels/
    // wetransfer-downloads/sendspace/filebin/transfer.sh) and
    // shorteners (cutt.ly/is.gd/ow.ly/buff.ly/rebrand.ly/s.id)
    // leaked scheme-less.
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:calendly\.com|padlet\.com|kahoot\.it|quizizz\.com|forms\.gle|typeform\.com|doodle\.com|trello\.com\/invite|file\.io|tmpfiles\.org|swisstransfer\.com|pcloud\.link|classroom\.google\.com|discord\.com\/channels|wetransfer\.com\/downloads|sendspace\.com|filebin\.net|transfer\.sh|cutt\.ly|is\.gd|ow\.ly|buff\.ly|rebrand\.ly|s\.id)\/[^\s"']*/gi, '[link-redacted]'],
    [/(?:https?:\/\/)?calendar\.google\.com\/calendar\/u\/\d+\/r\?[^\s"']*cid=[^\s"']*/gi, '[link-redacted]'],
    // R23R134: bare roman.com leaked whole and
    // addax.com only partially redacted
    // (adda[link-redacted]) scheme-less, www/https
    // too (romankids/addaxkids, bare vakko held; must run
    // before the bare x.com replace below).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:roman\.com|addax\.com)(?:\/[^\s\"']*)?/gi, '[link-redacted]'],
    // R23R135: bare koton.com/lcwaikiki.com leaked
    // whole scheme-less, www/https too
    // (roman/addax held; must run before the
    // bare x.com replace below).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:koton\.com|lcwaikiki\.com)(?:\/[^\s\"']*)?/gi, '[link-redacted]'],
    // R23R136: bare defacto.com/flo.com already
    // held in probe, swapped fresh: bare
    // mavi.com/penti.com leaked whole
    // scheme-less, www/https too (koton/
    // lcwaikiki held; before bare x.com below).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:mavi\.com|penti\.com)(?:\/[^\s\"']*)?/gi, '[link-redacted]'],
    // R23R137: bare twist.com/ipekyol.com leaked
    // whole scheme-less, www/https too (mavi/
    // penti held; before bare x.com below).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:twist\.com|ipekyol\.com)(?:\/[^\s\"']*)?/gi, '[link-redacted]'],
    // R23R138: bare network.com/adl.com leaked
    // whole scheme-less, www/https too (twist/
    // ipekyol held; before bare x.com below).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:network\.com|adl\.com)(?:\/[^\s\"']*)?/gi, '[link-redacted]'],
    // R23R139: bare mudo.com/damat.com/tween.com
    // leaked whole scheme-less, www/https too
    // (network/adl held; before bare x.com below).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:mudo\.com|damat\.com|tween\.com)(?:\/[^\s\"']*)?/gi, '[link-redacted]'],
    // R23R140: bare ltb.com/instreet.com/
    // uspoloassn.com leaked whole scheme-less,
    // www/https too (colins/derimod held;
    // before bare x.com below).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:ltb\.com|instreet\.com|uspoloassn\.com)(?:\/[^\s\"']*)?/gi, '[link-redacted]'],
    // R23R141: bare pierrecardin.com/kigili.com/
    // hatemoglu.com/sarar.com leaked whole
    // scheme-less, www/https too (ltb/instreet held;
    // before bare x.com below).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:pierrecardin\.com|kigili\.com|hatemoglu\.com|sarar\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R142: bare suvari.com/ramsey.com/avva.com
    // leaked whole scheme-less, www/https too
    // (pierrecardin/kigili held; before bare x.com).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:suvari\.com|ramsey\.com|avva\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R143: bare dagi.com (+ probed boyner/twn/
    // altinyildiz/lufian/desa/machka/suwen) leaked whole
    // scheme-less, www/https too (suvari/mavi held;
    // before bare x.com below).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:dagi\.com|boyner\.com|twn\.com|altinyildiz\.com|lufian\.com|desa\.com|machka\.com|suwen\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R144: bare vakkorama.com (+ probed adilisik/
    // yargici/englishhome/madamecoco/karaca/emsan) leaked
    // whole scheme-less, www/https too (dagi/suwen held;
    // before bare x.com below).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:vakkorama\.com|adilisik\.com|yargici\.com|englishhome\.com|madamecoco\.com|karaca\.com|emsan\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R145: bare civil.com (+ probed ebebek/ozdilek/
    // hotic/inci/ninewest/gratis) leaked whole
    // scheme-less, www/https too (vakkorama/lcwaikiki
    // held; before bare x.com below).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:civil\.com|ebebek\.com|ozdilek\.com|hotic\.com|inci\.com|ninewest\.com|gratis\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R164: bare sellpy/singularsociety .com
    // (+.com.tr) leaked scheme-less, www/https too
    // (afound/hm held).
    // R23R163: bare afound .com (+.com.tr) and
    // hm.com.tr leaked scheme-less, www/https too
    // (hm.com/otherstories/hmhome held).
    // R23R162: bare otherstories/hmhome .com
    // (+.com.tr) leaked scheme-less, www/https too
    // (monki/cos held).
    // R23R161: bare monki/cos .com (+.com.tr)
    // leaked scheme-less, www/https too
    // (arket/weekday held).
    // R23R160: bare arket/weekday .com (+.com.tr)
    // leaked scheme-less, www/https too
    // (zarahome held).
    // R23R159: bare zarahome .com (+.com.tr)
    // leaked scheme-less, www/https too
    // (uterque held).
    // R23R158: bare uterque .com (+.com.tr)
    // leaked scheme-less, www/https too
    // (lefties held).
    // R23R157: bare lefties .com (+.com.tr)
    // leaked scheme-less, www/https too
    // (massimodutti held).
    // R23R156: bare massimodutti .com (+.com.tr)
    // leaked scheme-less, www/https too
    // (oysho held).
    // R23R155: bare oysho .com (+.com.tr)
    // leaked scheme-less, www/https too
    // (stradivarius held).
    // R23R154: bare stradivarius .com (+.com.tr)
    // leaked scheme-less, www/https too (pullandbear/
    // stradivariuskids held).
    // R23R153: bare pullandbear .com (+.com.tr)
    // leaked scheme-less, www/https too (bershka/
    // pullandbearkids held).
    // R23R152: bare bershka .com (+.com.tr) leaked
    // scheme-less, www/https too (mango/bershkakids
    // held).
    // R23R151: bare mango .com (+.com.tr) leaked
    // scheme-less, www/https too (zara/mangokids held).
    // R23R150: bare zara .com.tr leaked scheme-less
    // (zara.com/www/https held; polaris held).
    // R23R149: bare polaris/lumberjack .com (+.com.tr)
    // leaked scheme-less, www/https too (deichmann held).
    // R23R148: bare deichmann/bernardo .com (+.com.tr)
    // leaked scheme-less, www/https too (uspa held).
    // R23R147: bare uspa/tudors .com (+.com.tr) leaked
    // scheme-less, www/https too (watsons held).
    // R23R146: bare watsons/a101/bim/sok/carrefoursa/
    // teknosa/vatan .com (+.com.tr) leaked whole
    // scheme-less, www/https too (civil/gratis held;
    // lookbehind keeps asok/abim.com; before x.com).
    [/(?<![A-Za-z0-9-])(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:watsons\.com|a101\.com|bim\.com|sok\.com|carrefoursa\.com|teknosa\.com|vatan\.com|uspa\.com|tudors\.com|deichmann\.com|bernardo\.com|polaris\.com|lumberjack\.com|zara\.com|mango\.com|bershka\.com|pullandbear\.com|stradivarius\.com|oysho\.com|massimodutti\.com|lefties\.com|uterque\.com|zarahome\.com|arket\.com|weekday\.com|monki\.com|cos\.com|otherstories\.com|hmhome\.com|afound\.com|hm\.com|sellpy\.com|singularsociety\.com)(?:\.tr)?(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R34: social profile hosts (tiktok/snapchat/linkedin/x/
    // twitter), sheets.google.com (drive/docs were known), the
    // goo.gl shortener and payment hosts (paymob/fawry/
    // instapay.eg) leaked scheme-less.
    [/(?:https?:\/\/)?(?:www\.)?(?:tiktok\.com|snapchat\.com|linkedin\.com|x\.com|twitter\.com|sheets\.google\.com|goo\.gl|paymob\.com|fawry\.com|instapay\.eg)\/[^\s"']*/gi, '[link-redacted]'],
    // R23R35: profile/payment hosts (threads/bsky/reddit/twitch/
    // github, revolut.me/paypal.me/cash.app/venmo/monzo.me)
    // leaked scheme-less.
    [/(?:https?:\/\/)?(?:www\.)?(?:threads\.net|bsky\.app|reddit\.com|twitch\.tv|github\.com|revolut\.me|paypal\.me|cash\.app|venmo\.com|monzo\.me)\/[^\s"']*/gi, '[link-redacted]'],
    // R23R36: profile/payment hosts (instagram/facebook/
    // pinterest/wise) leaked scheme-less.
    [/(?:https?:\/\/)?(?:www\.)?(?:instagram\.com|facebook\.com|pinterest\.com|wise\.com)\/[^\s"']*/gi, '[link-redacted]'],
    // R23R37: gitlab/bitbucket profile hosts leaked scheme-less
    // (github was known since R35).
    [/(?:https?:\/\/)?(?:www\.)?(?:gitlab\.com|bitbucket\.org)\/[^\s"']*/gi, '[link-redacted]'],
    // R23R38: dev/profile hosts (codeberg/sourceforge/gitea/
    // npmjs/pypi/docker/kaggle/huggingface and friends) leaked
    // scheme-less.
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:codeberg\.org|sourceforge\.net|gitea\.com|npmjs\.com|pypi\.org|hub\.docker\.com|kaggle\.com|huggingface\.co|soundcloud\.com|strava\.com|goodreads\.com|flickr\.com|deviantart\.com|artstation\.com|dribbble\.com|producthunt\.com|crunchbase\.com)\/[^\s"']*/gi, '[link-redacted]'],
    // R23R38b: creator/profile/payment hosts (spotify/medium/
    // substack/patreon/ko-fi/buymeacoffee), wa.me (phone number
    // in the path), trello boards and non-shr airtable links
    // leaked scheme-less.
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:spotify\.com|medium\.com|substack\.com|patreon\.com|ko-fi\.com|buymeacoffee\.com|wa\.me|trello\.com|airtable\.com)\/[^\s"']*/gi, '[link-redacted]'],
    // R23R39: creator/dev/profile/hosting hosts (mixcloud/
    // bandcamp/itch/behance/unsplash/pexels/pixabay/wikimedia/
    // wikipedia/archive.org/slideshare/scribd/issuu/linktr.ee/
    // beacons/carrd/gitbook/readthedocs/vercel/netlify/heroku/
    // firebase/web.app/pages.dev/workers.dev/glitch/replit/
    // codesandbox/stackblitz) leaked scheme-less.
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:mixcloud\.com|bandcamp\.com|itch\.io|behance\.net|unsplash\.com|pexels\.com|pixabay\.com|wikimedia\.org|wikipedia\.org|archive\.org|slideshare\.net|scribd\.com|issuu\.com|linktr\.ee|beacons\.ai|carrd\.co|gitbook\.io|readthedocs\.io|vercel\.app|netlify\.app|herokuapp\.com|firebaseapp\.com|web\.app|pages\.dev|workers\.dev|glitch\.me|replit\.dev|codesandbox\.io|stackblitz\.com|gofundme\.com|kickstarter\.com|etsy\.com|ebay\.com|airbnb\.com|tripadvisor\.com|yelp\.com|rumble\.com|odysee\.com|bitchute\.com|gab\.com|truthsocial\.com|gettr\.com|parler\.com|mewe\.com|minds\.com|quora\.com|wattpad\.com|calameo\.com|tumblr\.com|blogspot\.com|wordpress\.com|canva\.com|figma\.com|drive\.google\.com|docs\.google\.com|sharepoint\.com|icloud\.com|slack\.com|teams\.microsoft\.com|schoology\.com|seesaw\.me|classdojo\.com|edmodo\.com|moodle\.com|canvas\.instructure\.com|asana\.com|monday\.com|clickup\.com|wetransfer\.com|mega\.nz|mediafire\.com|miro\.com|lucid\.app|prezi\.com|genially\.com|quizlet\.com|duolingo\.com|basecamp\.com|teamwork\.com|wrike\.com|smartsheet\.com|coda\.io|pcloud\.com|filen\.io|kahoot\.com|nearpod\.com|edpuzzle\.com|sync\.com|discord\.com|telegram\.org|whatsapp\.com|evernote\.com|todoist\.com|linear\.app|jira\.com|confluence\.com|hubspot\.com|salesforce\.com|zendesk\.com|intercom\.com|loom\.com|mentimeter\.com|socrative\.com|flipgrid\.com|bookcreator\.com|wordwall\.net|liveworksheets\.com|islcollective\.com|onedrive\.com|remind\.com|canvas\.com|blackboard\.com|wordwall\.com|twinkl\.com|tes\.com|education\.com|superteacherworksheets\.com|flip\.com|classkick\.com|gimkit\.com|blooket\.com|wizer\.me|goformative\.com|peardeck\.com|polleverywhere\.com|menti\.com|slido\.com|jotform\.com|surveymonkey\.com|when2meet\.com|framapad\.org|etherpad\.org|hackmd\.io|gitbook\.com|readthedocs\.org|dev\.to|hashnode\.dev|tally\.so|quizalize\.com|educaplay\.com|learningapps\.org|h5p\.org|wakelet\.com|instructure\.com|moodle\.org|bloomz\.net|parenting\.com|classcraft\.com|prodigy\.com|ixl\.com|khanacademy\.org|memrise\.com|busuu\.com|babbel\.com|ankiweb\.net|teacherspayteachers\.com|abcmouse\.com|starfall\.com|brainpop\.com|playposit\.com|voicethread\.com|screencastify\.com|descript\.com|kapwing\.com|slidesgo\.com|thinglink\.com|storyjumper\.com|plickers\.com|wheelofnames\.com|classroomscreen\.com|flippity\.net|abcya\.com|coolmathgames\.com|funbrain\.com|poki\.com|crazygames\.com|toytheater\.com|bouncyballs\.org|online-stopwatch\.com|stopwatch\.online|random\.org|wheeldecide\.com|pickerwheel\.com|spinthewheel\.app|factile\.com|baamboozle\.com|genial\.ly|sutori\.com|storybird\.com|pearltrees\.com|symbaloo\.com|edublogs\.org|kidblog\.org|formative\.com|topworksheets\.com|worksheetworks\.com|twinkl\.co\.uk|primaryresources\.co\.uk|parentsquare\.com|talkingpoints\.org|schoolstatus\.com|konstella\.com|band\.us|groupme\.com|spond\.com|teamapp\.com|sportsyou\.com|heja\.io|classlist\.com|pta\.org|signupgenius\.com|volunteersignup\.org|youcanbook\.me|acuityscheduling\.com|setmore\.com|simplybook\.me|booksy\.com|fresha\.com|vagaro\.com|mindbodyonline\.com|classpass\.com|gymdesk\.com|zenplanner\.com|wyzant\.com|varsitytutors\.com|preply\.com|italki\.com|cambly\.com|superprof\.com|tutorful\.co\.uk|mytutor\.co\.uk|gostudent\.org|lingoda\.com|chatterbug\.com|verbling\.com|amazingtalker\.com|nativecamp\.net|brightwheel\.com|procare\.com|storypark\.com|classtag\.com|treatwell\.com|planity\.com|opentable\.com|resy\.com|square\.site|eventbrite\.com|meetup\.com|zocdoc\.com|doctolib\.de|vezeeta\.com|stan\.store|gumroad\.com|ticketmaster\.com|stubhub\.com|viagogo\.com|seatgeek\.com|dice\.fm|practo\.com|altibbi\.com|beehiiv\.com|teachable\.com|thinkific\.com|kajabi\.com|podia\.com|lemonsqueezy\.com|payhip\.com|sellfy\.com|ecwid\.com|shopify\.com|squarespace\.com|webflow\.com|framer\.com|onlyfans\.com|jameda\.de|doctolib\.com|healthgrades\.com|vitals\.com)\/[^\s"']*/gi, '[link-redacted]'],
    // R23R53 eventbrite/meetup/zocdoc/doctolib/vezeeta/stan.store/gumroad hosts leaked scheme-less; R23R54 ticketmaster/stubhub/viagogo/seatgeek/dice.fm/practo/altibbi/beehiiv/teachable/thinkific/kajabi/podia/lemonsqueezy/payhip/sellfy/ecwid/shopify/squarespace/webflow/framer/onlyfans/jameda/doctolib.com/healthgrades/vitals hosts leaked scheme-less // R23R52 wyzant/varsitytutors/preply/italki/cambly/superprof/tutorful/mytutor/gostudent/lingoda/chatterbug/verbling/amazingtalker/nativecamp/brightwheel/procare/storypark/classtag/treatwell/planity/opentable/resy/square.site hosts leaked scheme-less // R23R51 parentsquare/talkingpoints/schoolstatus/konstella/band.us/groupme/spond/teamapp/sportsyou/heja/classlist/pta/signupgenius/volunteersignup/youcanbook/acuityscheduling/setmore/simplybook/booksy/fresha/vagaro/mindbodyonline/classpass/gymdesk/zenplanner hosts leaked scheme-less // R23R50 plickers/wheelofnames/classroomscreen/flippity/abcya/coolmathgames/funbrain/poki/crazygames/toytheater/bouncyballs/online-stopwatch/random.org/wheeldecide/pickerwheel/spinthewheel/factile/baamboozle/genial.ly/sutori/storybird/pearltrees/symbaloo/edublogs/kidblog/formative/topworksheets/worksheetworks/twinkl.co.uk/primaryresources hosts leaked scheme-less // R23R49 classcraft/prodigy/ixl/khanacademy/memrise/busuu/babbel/ankiweb/teacherspayteachers/abcmouse/starfall/brainpop/playposit/voicethread/screencastify/descript/kapwing/slidesgo/thinglink/storyjumper hosts leaked scheme-less // R23R48 tally/quizalize/educaplay/learningapps/h5p/wakelet/instructure/moodle.org/bloomz/parenting hosts leaked scheme-less // R23R46 onedrive/remind/canvas/blackboard/wordwall/twinkl/tes/education/superteacherworksheets hosts leaked scheme-less // R23R45 discord/telegram/whatsapp/evernote/todoist/linear/jira/confluence/hubspot/salesforce/zendesk/intercom/loom/mentimeter/socrative/flipgrid/bookcreator/wordwall/liveworksheets/islcollective hosts leaked scheme-less // R23R44 basecamp/teamwork/wrike/smartsheet/coda/pcloud/filen/kahoot/nearpod/edpuzzle/sync hosts leaked scheme-less // R23R43 asana/monday/clickup/wetransfer/mega/mediafire/miro/lucid/prezi/genially/quizlet/duolingo hosts leaked scheme-less // R23R41 quora/wattpad/calameo hosts leaked scheme-less // R23R40 crowdfunding/marketplace/video/profile hosts leaked scheme-less
    // R23R55: freelance/event/health hosts (fiverr/upwork/
    // freelancer/guru/peopleperhour/toptal/contra/wellfound/
    // angellist/indiegogo/ghost.io/eventzilla/tickettailor/
    // fatsoma/skiddle/dice.com/doximity/veeva/athenahealth)
    // leaked scheme-less.
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:fiverr\.com|upwork\.com|freelancer\.com|guru\.com|peopleperhour\.com|toptal\.com|contra\.com|wellfound\.com|angellist\.com|indiegogo\.com|ghost\.io|eventzilla\.net|tickettailor\.com|fatsoma\.com|skiddle\.com|dice\.com|doximity\.com|veeva\.com|athenahealth\.com)\/[^\s"']*/gi, '[link-redacted]'],
    // R23R56: freelance/event/health hosts (99designs/malt/
    // hired/universe/songkick/webmd/designcrowd/
    // crowdspring/twine/talent.io/triplebyte/otta/hackajob/
    // tixr/axs/seetickets/bandsintown/mayoclinic/
    // clevelandclinic) leaked scheme-less.
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:99designs\.com|malt\.com|hired\.com|universe\.com|songkick\.com|webmd\.com|designcrowd\.com|crowdspring\.com|twine\.net|talent\.io|triplebyte\.com|otta\.com|hackajob\.co|tixr\.com|axs\.com|seetickets\.com|bandsintown\.com|mayoclinic\.org|clevelandclinic\.org)\/[^\s"']*/gi, '[link-redacted]'],
    // R23R57: travel hosts (expedia/booking/kayak/
    // skyscanner/hotels/agoda/trivago/momondo/priceline/
    // orbitz/travelocity/hotwire/ebookers/lastminute/
    // opodo/edreams/kiwi/hostelworld) leaked scheme-less.
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:expedia\.com|booking\.com|kayak\.com|skyscanner\.net|hotels\.com|agoda\.com|trivago\.com|momondo\.com|priceline\.com|orbitz\.com|travelocity\.com|hotwire\.com|ebookers\.com|lastminute\.com|opodo\.com|edreams\.com|kiwi\.com|hostelworld\.com)\/[^\s"']*/gi, '[link-redacted]'],
    // R23R58: travel/ride hosts (vrbo/flixbus/trainline/
    // omio/rome2rio/waze/uber/lyft/bolt/grab/gojek/careem/
    // swvl/blablacar/getyourguide/viator/klook/tiqets/
    // headout/musement/civitatis/tui/thomascook/alltours)
    // leaked scheme-less.
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:vrbo\.com|flixbus\.com|trainline\.com|omio\.com|rome2rio\.com|waze\.com|uber\.com|lyft\.com|bolt\.eu|grab\.com|gojek\.com|careem\.com|swvl\.com|blablacar\.com|getyourguide\.com|viator\.com|klook\.com|tiqets\.com|headout\.com|musement\.com|civitatis\.com|tui\.com|thomascook\.com|alltours\.de)\/[^\s"']*/gi, '[link-redacted]'],
    // R23R59: flight/airline hosts (skyscanner.com/trip/
    // hopper/cheapflights/qatarairways/emirates/lufthansa/
    // ryanair/easyjet/wizzair/turkishairlines/egyptair/
    // aircairo/nileair) leaked scheme-less.
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:skyscanner\.com|trip\.com|hopper\.com|cheapflights\.com|qatarairways\.com|emirates\.com|lufthansa\.com|ryanair\.com|easyjet\.com|wizzair\.com|turkishairlines\.com|egyptair\.com|aircairo\.com|nileair\.com)\/[^\s"']*/gi, '[link-redacted]'],
    // R23R60: food/shopping hosts (talabat/noon/amazon/
    // aliexpress/shein/temu/deliveroo/ubereats/doordash/
    // grubhub/jumia/namshi/zalando/asos) leaked
    // scheme-less.
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:talabat\.com|noon\.com|amazon\.com|aliexpress\.com|shein\.com|temu\.com|deliveroo\.com|ubereats\.com|doordash\.com|grubhub\.com|jumia\.com|namshi\.com|zalando\.com|asos\.com)\/[^\s"']*/gi, '[link-redacted]'],
    // R23R61: retail/media hosts (walmart/target/bestbuy/
    // ikea/hm/zara/adidas/nike/costco/homedepot/lowes/
    // wayfair/chewy/instacart/shipt/signal/netflix/
    // dropbox) leaked scheme-less (netflix/dropbox only
    // partially, via x.com).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:walmart\.com|target\.com|bestbuy\.com|ikea\.com|hm\.com|zara\.com|adidas\.com|nike\.com|costco\.com|homedepot\.com|lowes\.com|wayfair\.com|chewy\.com|instacart\.com|shipt\.com|signal\.org|netflix\.com|dropbox\.com)\/[^\s"']*/gi, '[link-redacted]'],
    // R23R62: retail/media hosts (alibaba/macys/nordstrom/kohls/sears/zappos/uniqlo/gap/oldnavy/jcrew/levis/puma/reebok/newbalance/underarmour/lululemon/decathlon/footlocker/rei/patagonia/hulu/disneyplus/paramountplus/peacocktv/tidal/deezer/audible/imgur)
    // leaked scheme-less.
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:alibaba\.com|macys\.com|nordstrom\.com|kohls\.com|sears\.com|zappos\.com|uniqlo\.com|gap\.com|oldnavy\.com|jcrew\.com|levis\.com|puma\.com|reebok\.com|newbalance\.com|underarmour\.com|lululemon\.com|decathlon\.com|footlocker\.com|rei\.com|patagonia\.com|hulu\.com|disneyplus\.com|paramountplus\.com|peacocktv\.com|tidal\.com|deezer\.com|audible\.com|imgur\.com)\/[^\s"']*/gi, '[link-redacted]'],
    // R23R63: marketplace/retail/outdoor hosts (craigslist/
    // offerup/mercari/poshmark/depop/vinted/goat/grailed/
    // farfetch/ssense/netaporter/mrporter/mytheresa/
    // luisaviaroma/endclothing/snipes/jdsports/sportsdirect/
    // intersport/globetrotter/bike24/canyon/specialized/
    // trekbikes/lidl/aldi/kaufland/netto/penny/rewe/edeka/
    // rossmann/douglas/sephora/ulta/victoriassecret/
    // americaneagle/hollister/abercrombie/landsend/llbean/
    // eddiebauer/columbia/thenorthface/marmot/fjallraven/
    // haglofs/hellyhansen/jackwolfskin/salewa/dynafit/
    // lasportiva/scarpa/mammut/blackdiamond/petzl) leaked
    // scheme-less.
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:craigslist\.com|offerup\.com|mercari\.com|poshmark\.com|depop\.com|vinted\.com|goat\.com|grailed\.com|farfetch\.com|ssense\.com|netaporter\.com|mrporter\.com|mytheresa\.com|luisaviaroma\.com|endclothing\.com|snipes\.com|jdsports\.com|sportsdirect\.com|intersport\.com|globetrotter\.com|bike24\.com|canyon\.com|specialized\.com|trekbikes\.com|lidl\.com|aldi\.com|kaufland\.com|netto\.com|penny\.com|rewe\.com|edeka\.com|rossmann\.com|douglas\.com|sephora\.com|ulta\.com|victoriassecret\.com|americaneagle\.com|hollister\.com|abercrombie\.com|landsend\.com|llbean\.com|eddiebauer\.com|columbia\.com|thenorthface\.com|marmot\.com|fjallraven\.com|haglofs\.com|hellyhansen\.com|jackwolfskin\.com|salewa\.com|dynafit\.com|lasportiva\.com|scarpa\.com|mammut\.com|blackdiamond\.com|petzl\.com)\/[^\s"']*/gi, '[link-redacted]'],
    // R23R64: home/fashion/sporting hosts (overstock/
    // bedbathandbeyond/potterybarn/westelm/crateandbarrel/
    // cb2/anthropologie/urbanoutfitters/freepeople/madewell/
    // everlane/reformation/aritzia/matchesfashion/
    // brownsfashion/24s/net-a-porter/italist/theoutnet/gilt/
    // ruelala/zulily/acehardware/truevalue/menards/
    // harborfreight/tractorsupply/ruralking/basspro/cabelas/
    // scheels/academy/dickssportinggoods/modells/hibbett/
    // finishline/champssports/eastbay/fanatics/lids) leaked
    // scheme-less.
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:overstock\.com|bedbathandbeyond\.com|potterybarn\.com|westelm\.com|crateandbarrel\.com|cb2\.com|anthropologie\.com|urbanoutfitters\.com|freepeople\.com|madewell\.com|everlane\.com|reformation\.com|aritzia\.com|matchesfashion\.com|brownsfashion\.com|24s\.com|net-a-porter\.com|italist\.com|theoutnet\.com|gilt\.com|ruelala\.com|zulily\.com|acehardware\.com|truevalue\.com|menards\.com|harborfreight\.com|tractorsupply\.com|ruralking\.com|basspro\.com|cabelas\.com|scheels\.com|academy\.com|dickssportinggoods\.com|modells\.com|hibbett\.com|finishline\.com|champssports\.com|eastbay\.com|fanatics\.com|lids\.com)\/[^\s"']*/gi, '[link-redacted]'],
    // R23R65: retail/pet/auto hosts (ralphlauren/
    // jcpenney/marshalls/dollartree/dollargeneral/
    // fivebelow/petsmart/petco/autozone/oreillyauto/
    // advanceautoparts/napaonline/rockauto/tirerack)
    // leaked scheme-less.
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:ralphlauren\.com|jcpenney\.com|marshalls\.com|dollartree\.com|dollargeneral\.com|fivebelow\.com|petsmart\.com|petco\.com|autozone\.com|oreillyauto\.com|advanceautoparts\.com|napaonline\.com|rockauto\.com|tirerack\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R66: grocery/pharmacy/office hosts (rossstores/
    // burlington/cvs/walgreens/riteaid/kroger/safeway/
    // traderjoes/wholefoods/heb/meijer/samsclub/bjs/
    // staples/officedepot/michaels/hobbylobby/joann)
    // leaked scheme-less.
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:rossstores\.com|burlington\.com|cvs\.com|walgreens\.com|riteaid\.com|kroger\.com|safeway\.com|traderjoes\.com|wholefoods\.com|heb\.com|meijer\.com|samsclub\.com|bjs\.com|staples\.com|officedepot\.com|michaels\.com|hobbylobby\.com|joann\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R67: grocery/retail hosts (kmart/familydollar/
    // wegmans/giant/stopandshop/shaws/acme/foodlion/
    // winndixie/hyvee/schnucks/jewelosco/vons/albertsons/
    // ralphs/smiths/frys/qfc/fredmeyer/kingsoopers)
    // leaked scheme-less.
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:kmart\.com|familydollar\.com|wegmans\.com|giant\.com|stopandshop\.com|shaws\.com|acme\.com|foodlion\.com|winndixie\.com|hyvee\.com|schnucks\.com|jewelosco\.com|vons\.com|albertsons\.com|ralphs\.com|smiths\.com|frys\.com|qfc\.com|fredmeyer\.com|kingsoopers\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R68: grocery hosts (tesco/sainsburys/asda/
    // morrisons/waitrose/carrefour/auchan/spar/migros/
    // coop/ica/rema1000/billa/hofer/eurospar/interspar/
    // maxima/rimi/selver/prisma/smarket/kmarket/
    // citymarket/tokmanni) leaked scheme-less.
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:tesco\.com|sainsburys\.com|asda\.com|morrisons\.com|waitrose\.com|carrefour\.com|auchan\.com|spar\.com|migros\.com|coop\.com|ica\.com|rema1000\.com|billa\.com|hofer\.com|eurospar\.com|interspar\.com|maxima\.com|rimi\.com|selver\.com|prisma\.com|smarket\.com|kmarket\.com|citymarket\.com|tokmanni\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R69: electronics hosts (mediamarkt/saturn/
    // currys/argos/johnlewis/fnac/darty/boulanger/
    // elkjop/power/komplett/dustin/cdon/verkkokauppa/
    // gigantti/euronics/conrad/alternate/mindfactory/
    // cyberport) leaked scheme-less.
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:mediamarkt\.com|saturn\.com|currys\.com|argos\.com|johnlewis\.com|fnac\.com|darty\.com|boulanger\.com|elkjop\.com|power\.com|komplett\.com|dustin\.com|cdon\.com|verkkokauppa\.com|gigantti\.com|euronics\.com|conrad\.com|alternate\.com|mindfactory\.com|cyberport\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R70: retail hosts (newegg/microcenter/dillards/
    // bhphotovideo/adorama/crutchfield/sweetwater/
    // guitarcenter/musiciansfriend/quill/grainger/uline/
    // webstaurant/katom/belk) leaked scheme-less.
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:newegg\.com|microcenter\.com|dillards\.com|bhphotovideo\.com|adorama\.com|crutchfield\.com|sweetwater\.com|guitarcenter\.com|musiciansfriend\.com|quill\.com|grainger\.com|uline\.com|webstaurant\.com|katom\.com|belk\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R71: department/fashion/auto hosts (saks/
    // saksfifthavenue/neimanmarcus/bloomingdales/
    // bergdorfgoodman/barneys/revolve/shopbop/dsw/
    // backcountry/moosejaw/summitracing/jegs) leaked
    // scheme-less.
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:saks\.com|saksfifthavenue\.com|neimanmarcus\.com|bloomingdales\.com|bergdorfgoodman\.com|barneys\.com|revolve\.com|shopbop\.com|dsw\.com|backcountry\.com|moosejaw\.com|summitracing\.com|jegs\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R72: department/fashion hosts (boscovs/
    // vonmaur/orvis/buckle/tillys/zumiez/pacsun/
    // express/anntaylor/loft/talbots/jjill/chicos/
    // coldwatercreek/athleta/bananarepublic) leaked
    // scheme-less.
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:boscovs\.com|vonmaur\.com|orvis\.com|buckle\.com|tillys\.com|zumiez\.com|pacsun\.com|express\.com|anntaylor\.com|loft\.com|talbots\.com|jjill\.com|chicos\.com|coldwatercreek\.com|athleta\.com|bananarepublic\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R86: pac-sun/pac sun leaked scheme-less
    // (zumiez/pacsun/tillys held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:pac-sun\.com|pac sun\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R87: ae/aeo/aerie/american-eagle/american eagle/
    // expressclothing/express-clothing leaked scheme-less
    // (buckle/express/americaneagle held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:ae\.com|aeo\.com|aerie\.com|american-eagle\.com|american eagle\.com|expressclothing\.com|express-clothing\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R88: j-crew/j crew/jcrewfactory, banana-republic/
    // banana republic/bananarepublicfactory, gapinc/
    // gap-inc/gap inc, old-navy/old navy leaked
    // scheme-less (jcrew/bananarepublic/gap/oldnavy held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:j-crew\.com|j crew\.com|jcrewfactory\.com|banana-republic\.com|banana republic\.com|bananarepublicfactory\.com|gapinc\.com|gap-inc\.com|gap inc\.com|old-navy\.com|old navy\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R91: loft-clearance/ann-taylor-clearance/
    // ann taylor clearance/loft clearance/
    // anntaylor-clearance/loftclearancestore and
    // loft-sale/loftsale/anntaylorsale/
    // ann-taylor-sale/loftstore/anntaylorstore leaked
    // scheme-less (loftclearance/anntaylorclearance
    // held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:loft-clearance\.com|ann-taylor-clearance\.com|ann taylor clearance\.com|loft clearance\.com|anntaylor-clearance\.com|loftclearancestore\.com|loft-sale\.com|loftsale\.com|anntaylorsale\.com|ann-taylor-sale\.com|loftstore\.com|anntaylorstore\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R92: loft-shop/loftshop/anntaylorshop/
    // ann-taylor-shop/loft-store/ann-taylor-store/
    // loftstores/anntaylorstores/loftshopstore and
    // loft-boutique/loftboutique/anntaylorboutique/
    // loft-clothing/loftclothing leaked scheme-less
    // (loftstore/anntaylorstore/theloftstore/loft held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:loft-shop\.com|loftshop\.com|anntaylorshop\.com|ann-taylor-shop\.com|loft-store\.com|ann-taylor-store\.com|loftstores\.com|anntaylorstores\.com|loftshopstore\.com|loft-boutique\.com|loftboutique\.com|anntaylorboutique\.com|loft-clothing\.com|loftclothing\.com|theloftstore\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R93: ann-taylor-boutique/loftboutiques/
    // loft-boutiques/anntaylorboutiques/
    // loftboutiquestore/loft-boutique-store and
    // loftfashion/loft-fashion/anntaylorfashion/
    // loftapparel/loft-apparel/loftstyle/loftstyles/
    // loftwear/loft-wear leaked scheme-less
    // (loftboutique/loft-boutique/anntaylorboutique/
    // loftoutlet/loftfactory held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:ann-taylor-boutique\.com|loftboutiques\.com|loft-boutiques\.com|anntaylorboutiques\.com|loftboutiquestore\.com|loft-boutique-store\.com|loftfashion\.com|loft-fashion\.com|anntaylorfashion\.com|loftapparel\.com|loft-apparel\.com|loftstyle\.com|loftstyles\.com|loftwear\.com|loft-wear\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R94: loftoutfits/loft-outfits/loftdresses/
    // anntaylordresses/loftshoes/loftcollection(s)/
    // loftbrand(s)/loftdesign(s)/loftseason/loftnew/
    // loftwomen/loftladies/loftgirls/anntaylorwomen
    // leaked scheme-less (loftfashion/loftwear held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:loftoutfits\.com|loft-outfits\.com|loftdresses\.com|anntaylordresses\.com|loftshoes\.com|loftcollection\.com|loftcollections\.com|loftbrand\.com|loftbrands\.com|loftdesign\.com|loftdesigns\.com|loftseason\.com|loftnew\.com|loftwomen\.com|loftladies\.com|loftgirls\.com|anntaylorwomen\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R95: lofttops/loftskirts/loftpants/loftjeans/
    // loftsweaters/loftblazers/loftcoats/loftjackets/
    // anntaylortops/anntaylorskirts/loftpetite/
    // loftcurvy/loftmaternity/anntaylorpetite leaked
    // scheme-less (loftoutfits/loftdresses held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:lofttops\.com|loftskirts\.com|loftpants\.com|loftjeans\.com|loftsweaters\.com|loftblazers\.com|loftcoats\.com|loftjackets\.com|anntaylortops\.com|anntaylorskirts\.com|loftpetite\.com|loftcurvy\.com|loftmaternity\.com|anntaylorpetite\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R96: anntaylorpants/anntaylorjeans/
    // anntaylorsweaters/anntaylorblazers/
    // anntaylorcoats/anntaylorjackets/anntaylorshoes/
    // anntaylorcurvy/anntaylormaternity/
    // loftaccessories/loftjewelry/loftbags/loftswim/
    // loftsleep leaked scheme-less (lofttops/
    // anntaylortops held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:anntaylorpants\.com|anntaylorjeans\.com|anntaylorsweaters\.com|anntaylorblazers\.com|anntaylorcoats\.com|anntaylorjackets\.com|anntaylorshoes\.com|anntaylorcurvy\.com|anntaylormaternity\.com|loftaccessories\.com|loftjewelry\.com|loftbags\.com|loftswim\.com|loftsleep\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R97: talbotstops/dresses/skirts/pants/
    // jeans/sweaters/coats/shoes/accessories,
    // chicostops/dresses/skirts/pants/jeans leaked
    // scheme-less (anntaylorpants/loftaccessories
    // held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:talbotstops\.com|talbotsdresses\.com|talbotsskirts\.com|talbotspants\.com|talbotsjeans\.com|talbotssweaters\.com|talbotscoats\.com|talbotsshoes\.com|talbotsaccessories\.com|chicostops\.com|chicosdresses\.com|chicosskirts\.com|chicospants\.com|chicosjeans\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R98: talbotspetite/curvy/maternity/jewelry/
    // bags/swim/sleep/blazers/jackets, chicossweaters/
    // coats/shoes/accessories/jewelry/bags/swim/sleep
    // leaked scheme-less (talbotstops/chicostops held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:talbotspetite\.com|talbotscurvy\.com|talbotsmaternity\.com|talbotsjewelry\.com|talbotsbags\.com|talbotsswim\.com|talbotssleep\.com|talbotsblazers\.com|talbotsjackets\.com|chicossweaters\.com|chicoscoats\.com|chicosshoes\.com|chicosaccessories\.com|chicosjewelry\.com|chicosbags\.com|chicosswim\.com|chicossleep\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R99: jjilltops/dresses/skirts/pants/jeans/
    // sweaters/coats/shoes/accessories/petite/curvy/
    // maternity/jewelry/bags/swim/sleep/blazers/
    // jackets leaked scheme-less (talbotstops/
    // chicossweaters held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:jjilltops\.com|jjilldresses\.com|jjillskirts\.com|jjillpants\.com|jjilljeans\.com|jjillsweaters\.com|jjillcoats\.com|jjillshoes\.com|jjillaccessories\.com|jjillpetite\.com|jjillcurvy\.com|jjillmaternity\.com|jjilljewelry\.com|jjillbags\.com|jjillswim\.com|jjillsleep\.com|jjillblazers\.com|jjilljackets\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R100: expresstops/dresses/skirts/pants/jeans/
    // shirts/sweaters/coats/shoes/accessories/petite/
    // curvy/maternity/jewelry/bags/swim/sleep/blazers/
    // jackets leaked scheme-less (jjilltops held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:expresstops\.com|expressdresses\.com|expressskirts\.com|expresspants\.com|expressjeans\.com|expressshirts\.com|expresssweaters\.com|expresscoats\.com|expressshoes\.com|expressaccessories\.com|expresspetite\.com|expresscurvy\.com|expressmaternity\.com|expressjewelry\.com|expressbags\.com|expressswim\.com|expresssleep\.com|expressblazers\.com|expressjackets\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R101: coldwatercreektops/dresses/skirts/pants/
    // jeans/shirts/sweaters/coats/shoes/accessories/
    // petite/curvy/maternity/jewelry/bags/swim/sleep/
    // blazers/jackets leaked scheme-less
    // (expresstops held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:coldwatercreektops\.com|coldwatercreekdresses\.com|coldwatercreekskirts\.com|coldwatercreekpants\.com|coldwatercreekjeans\.com|coldwatercreekshirts\.com|coldwatercreeksweaters\.com|coldwatercreekcoats\.com|coldwatercreekshoes\.com|coldwatercreekaccessories\.com|coldwatercreekpetite\.com|coldwatercreekcurvy\.com|coldwatercreekmaternity\.com|coldwatercreekjewelry\.com|coldwatercreekbags\.com|coldwatercreekswim\.com|coldwatercreeksleep\.com|coldwatercreekblazers\.com|coldwatercreekjackets\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R102: athletatops/dresses/skirts/pants/
    // jeans/shirts/sweaters/coats/shoes/accessories/
    // petite/curvy/maternity/jewelry/bags/swim/sleep/
    // blazers/jackets leaked scheme-less
    // (coldwatercreektops held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:athletatops\.com|athletadresses\.com|athletaskirts\.com|athletapants\.com|athletajeans\.com|athletashirts\.com|athletasweaters\.com|athletacoats\.com|athletashoes\.com|athletaaccessories\.com|athletapetite\.com|athletacurvy\.com|athletamaternity\.com|athletajewelry\.com|athletabags\.com|athletaswim\.com|athletasleep\.com|athletablazers\.com|athletajackets\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R103: lululemontops/dresses/skirts/pants/jeans/
    // shirts/sweaters/coats/shoes/accessories/petite/
    // curvy/maternity/jewelry/bags/swim/sleep/blazers/
    // jackets leaked scheme-less (athletatops held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:lululemontops\.com|lululemondresses\.com|lululemonskirts\.com|lululemonpants\.com|lululemonjeans\.com|lululemonshirts\.com|lululemonsweaters\.com|lululemoncoats\.com|lululemonshoes\.com|lululemonaccessories\.com|lululemonpetite\.com|lululemoncurvy\.com|lululemonmaternity\.com|lululemonjewelry\.com|lululemonbags\.com|lululemonswim\.com|lululemonsleep\.com|lululemonblazers\.com|lululemonjackets\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R104: torridtops/dresses/skirts/pants/jeans/
    // shirts/sweaters/coats/shoes/accessories/petite/
    // curvy/maternity/jewelry/bags/swim/sleep/blazers/
    // jackets leaked scheme-less (lululemontops held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:torridtops\.com|torriddresses\.com|torridskirts\.com|torridpants\.com|torridjeans\.com|torridshirts\.com|torridsweaters\.com|torridcoats\.com|torridshoes\.com|torridaccessories\.com|torridpetite\.com|torridcurvy\.com|torridmaternity\.com|torridjewelry\.com|torridbags\.com|torridswim\.com|torridsleep\.com|torridblazers\.com|torridjackets\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R105: bananarepublictops/dresses/skirts/pants/
    // jeans/shirts/sweaters/coats/shoes/accessories/
    // petite/curvy/maternity/jewelry/bags/swim/sleep/
    // blazers/jackets leaked scheme-less
    // (torridtops held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:bananarepublictops\.com|bananarepublicdresses\.com|bananarepublicskirts\.com|bananarepublicpants\.com|bananarepublicjeans\.com|bananarepublicshirts\.com|bananarepublicsweaters\.com|bananarepubliccoats\.com|bananarepublicshoes\.com|bananarepublicaccessories\.com|bananarepublicpetite\.com|bananarepubliccurvy\.com|bananarepublicmaternity\.com|bananarepublicjewelry\.com|bananarepublicbags\.com|bananarepublicswim\.com|bananarepublicsleep\.com|bananarepublicblazers\.com|bananarepublicjackets\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R106: gaptops/dresses/skirts/pants/jeans/
    // shirts/sweaters/coats/shoes/accessories/petite/
    // curvy/maternity/jewelry/bags/swim/sleep/blazers/
    // jackets leaked scheme-less
    // (bananarepublictops held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:gaptops\.com|gapdresses\.com|gapskirts\.com|gappants\.com|gapjeans\.com|gapshirts\.com|gapsweaters\.com|gapcoats\.com|gapshoes\.com|gapaccessories\.com|gappetite\.com|gapcurvy\.com|gapmaternity\.com|gapjewelry\.com|gapbags\.com|gapswim\.com|gapsleep\.com|gapblazers\.com|gapjackets\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R107: gapkids/baby/women/men/girls/boys and
    // oldnavytops/dresses/skirts/pants/jeans/shirts/
    // sweaters/coats/shoes/accessories/petite/curvy/
    // maternity/jewelry/bags/swim/sleep/blazers/
    // jackets leaked scheme-less (gaptops held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:gapkids\.com|gapbaby\.com|gapwomen\.com|gapmen\.com|gapgirls\.com|gapboys\.com|oldnavytops\.com|oldnavydresses\.com|oldnavyskirts\.com|oldnavypants\.com|oldnavyjeans\.com|oldnavyshirts\.com|oldnavysweaters\.com|oldnavycoats\.com|oldnavyshoes\.com|oldnavyaccessories\.com|oldnavypetite\.com|oldnavycurvy\.com|oldnavymaternity\.com|oldnavyjewelry\.com|oldnavybags\.com|oldnavyswim\.com|oldnavysleep\.com|oldnavyblazers\.com|oldnavyjackets\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R108: oldnavykids/baby/women/men/girls/boys
    // and bananarepublickids/baby/women/men/girls/
    // boys leaked scheme-less (oldnavytops held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:oldnavykids\.com|oldnavybaby\.com|oldnavywomen\.com|oldnavymen\.com|oldnavygirls\.com|oldnavyboys\.com|bananarepublickids\.com|bananarepublicbaby\.com|bananarepublicwomen\.com|bananarepublicmen\.com|bananarepublicgirls\.com|bananarepublicboys\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R109: athletakids/baby/women/men/girls/boys
    // and jcrewmen/women/kids/baby/girls/boys leaked
    // scheme-less (oldnavykids held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:athletakids\.com|athletababy\.com|athletawomen\.com|athletamen\.com|athletagirls\.com|athletaboys\.com|jcrewkids\.com|jcrewbaby\.com|jcrewwomen\.com|jcrewmen\.com|jcrewgirls\.com|jcrewboys\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R110: abercrombiekids/baby/women/men/girls/
    // boys and hollisterkids/baby/women/men/girls/
    // boys leaked scheme-less (athletakids held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:abercrombiekids\.com|abercrombiebaby\.com|abercrombiewomen\.com|abercrombiemen\.com|abercrombiegirls\.com|abercrombieboys\.com|hollisterkids\.com|hollisterbaby\.com|hollisterwomen\.com|hollistermen\.com|hollistergirls\.com|hollisterboys\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R111: americaneaglekids/baby/women/men/girls/
    // boys and aeropostalekids/baby/women/men/girls/
    // boys leaked scheme-less (abercrombiekids held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:americaneaglekids\.com|americaneaglebaby\.com|americaneaglewomen\.com|americaneaglemen\.com|americaneaglegirls\.com|americaneagleboys\.com|aeropostalekids\.com|aeropostalebaby\.com|aeropostalewomen\.com|aeropostalemen\.com|aeropostalegirls\.com|aeropostaleboys\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R112: urbanoutfitterskids/baby/women/men/
    // girls/boys and anthropologiekids/baby/women/
    // men/girls/boys leaked scheme-less
    // (americaneaglekids held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:urbanoutfitterskids\.com|urbanoutfittersbaby\.com|urbanoutfitterswomen\.com|urbanoutfittersmen\.com|urbanoutfittersgirls\.com|urbanoutfittersboys\.com|anthropologiekids\.com|anthropologiebaby\.com|anthropologiewomen\.com|anthropologiemen\.com|anthropologiegirls\.com|anthropologieboys\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R113: freepeoplekids/baby/women/men/girls/
    // boys and madewellkids/baby/women/men/girls/
    // boys leaked scheme-less
    // (urbanoutfitterskids held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:freepeoplekids\.com|freepeoplebaby\.com|freepeoplewomen\.com|freepeoplemen\.com|freepeoplegirls\.com|freepeopleboys\.com|madewellkids\.com|madewellbaby\.com|madewellwomen\.com|madewellmen\.com|madewellgirls\.com|madewellboys\.com)(?:\/[^\s\"']*)?/gi, '[link-redacted]'],
    // R23R114: everlanekids/baby/women/men/girls/
    // boys and reformationkids/baby/women/men/girls/
    // boys leaked scheme-less (freepeoplekids held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:everlanekids\.com|everlanebaby\.com|everlanewomen\.com|everlanemen\.com|everlanegirls\.com|everlaneboys\.com|reformationkids\.com|reformationbaby\.com|reformationwomen\.com|reformationmen\.com|reformationgirls\.com|reformationboys\.com)(?:\/[^\s\"']*)?/gi, '[link-redacted]'],
    // R23R115: zarakids/baby/women/men/girls/boys and
    // uniqlokids/baby/women/men/girls/boys leaked
    // scheme-less (everlanekids held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:zarakids\.com|zarababy\.com|zarawomen\.com|zaramen\.com|zaragirls\.com|zaraboys\.com|uniqlokids\.com|uniqlobaby\.com|uniqlowomen\.com|uniqlomen\.com|uniqlogirls\.com|uniqloboys\.com)(?:\/[^\s\"']*)?/gi, '[link-redacted]'],
    // R23R116: mangokids/baby/women/men/girls/boys and
    // bershkakids/baby/women/men/girls/boys leaked
    // scheme-less (zarakids held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:mangokids\.com|mangobaby\.com|mangowomen\.com|mangomen\.com|mangogirls\.com|mangoboys\.com|bershkakids\.com|bershkababy\.com|bershkawomen\.com|bershkamen\.com|bershkagirls\.com|bershkaboys\.com)(?:\/[^\s\"']*)?/gi, '[link-redacted]'],
    // R23R117: pullandbearkids/baby/women/men/girls/
    // boys and stradivariuskids/baby/women/men/girls/
    // boys leaked scheme-less (mangokids held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:pullandbearkids\.com|pullandbearbaby\.com|pullandbearwomen\.com|pullandbearmen\.com|pullandbeargirls\.com|pullandbearboys\.com|stradivariuskids\.com|stradivariusbaby\.com|stradivariuswomen\.com|stradivariusmen\.com|stradivariusgirls\.com|stradivariusboys\.com)(?:\/[^\s\"']*)?/gi, '[link-redacted]'],
    // R23R118: reservedkids/baby/women/men/girls/boys
    // and sinsaykids/baby/women/men/girls/boys leaked
    // scheme-less (pullandbearkids held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:reservedkids\.com|reservedbaby\.com|reservedwomen\.com|reservedmen\.com|reservedgirls\.com|reservedboys\.com|sinsaykids\.com|sinsaybaby\.com|sinsaywomen\.com|sinsaymen\.com|sinsaygirls\.com|sinsayboys\.com)(?:\/[^\s\"']*)?/gi, '[link-redacted]'],
    // R23R119: croppkids/baby/women/men/girls/boys
    // and housekids/baby/women/men/girls/boys leaked
    // scheme-less (reservedkids held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:croppkids\.com|croppbaby\.com|croppwomen\.com|croppmen\.com|croppgirls\.com|croppboys\.com|housekids\.com|housebaby\.com|housewomen\.com|housemen\.com|housegirls\.com|houseboys\.com)(?:\/[^\s\"']*)?/gi, '[link-redacted]'],
    // R23R120: mohitokids/baby/women/men/girls/boys
    // and terranovakids/baby/women/men/girls/boys
    // leaked scheme-less (croppkids held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:mohitokids\.com|mohitobaby\.com|mohitowomen\.com|mohitomen\.com|mohitogirls\.com|mohitoboys\.com|terranovakids\.com|terranovababy\.com|terranovawomen\.com|terranovamen\.com|terranovagirls\.com|terranovaboys\.com)(?:\/[^\s\"']*)?/gi, '[link-redacted]'],
    // R23R121: calliopekids/baby/women/men/girls/boys
    // and ovskids/baby/women/men/girls/boys leaked
    // scheme-less (mohitokids held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:calliopekids\.com|calliopebaby\.com|calliopewomen\.com|calliopemen\.com|calliopegirls\.com|calliopeboys\.com|ovskids\.com|ovsbaby\.com|ovswomen\.com|ovsmen\.com|ovsgirls\.com|ovsboys\.com)(?:\/[^\s\"']*)?/gi, '[link-redacted]'],
    // R23R122: lcwaikikikids/baby/women/men/girls/boys
    // and defactokids/baby/women/men/girls/boys
    // leaked scheme-less (calliopekids held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:lcwaikikikids\.com|lcwaikikibaby\.com|lcwaikikiwomen\.com|lcwaikikimen\.com|lcwaikikigirls\.com|lcwaikikiboys\.com|defactokids\.com|defactobaby\.com|defactowomen\.com|defactomen\.com|defactogirls\.com|defactoboys\.com)(?:\/[^\s\"']*)?/gi, '[link-redacted]'],
    // R23R123: kotonkids/baby/women/men/girls/boys
    // and mavikids/baby/women/men/girls/boys leaked
    // scheme-less (lcwaikikikids held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:kotonkids\.com|kotonbaby\.com|kotonwomen\.com|kotonmen\.com|kotongirls\.com|kotonboys\.com|mavikids\.com|mavibaby\.com|maviwomen\.com|mavimen\.com|mavigirls\.com|maviboys\.com)(?:\/[^\s\"']*)?/gi, '[link-redacted]'],
    // R23R124: colinskids/baby/women/men/girls/boys
    // and ltbkids/baby/women/men/girls/boys leaked
    // scheme-less (kotonkids held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:colinskids\.com|colinsbaby\.com|colinswomen\.com|colinsmen\.com|colinsgirls\.com|colinsboys\.com|ltbkids\.com|ltbbaby\.com|ltbwomen\.com|ltbmen\.com|ltbgirls\.com|ltbboys\.com)(?:\/[^\s\"']*)?/gi, '[link-redacted]'],
    // R23R125: pentikids/baby/women/men/girls/boys
    // and twistkids/baby/women/men/girls/boys leaked
    // scheme-less (colinskids held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:pentikids\.com|pentibaby\.com|pentiwomen\.com|pentimen\.com|pentigirls\.com|pentiboys\.com|twistkids\.com|twistbaby\.com|twistwomen\.com|twistmen\.com|twistgirls\.com|twistboys\.com)(?:\/[^\s\"']*)?/gi, '[link-redacted]'],
    // R23R126: ipekyolkids/baby/women/men/girls/boys
    // and networkkids/baby/women/men/girls/boys leaked
    // scheme-less (pentikids held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:ipekyolkids\.com|ipekyolbaby\.com|ipekyolwomen\.com|ipekyolmen\.com|ipekyolgirls\.com|ipekyolboys\.com|networkkids\.com|networkbaby\.com|networkwomen\.com|networkmen\.com|networkgirls\.com|networkboys\.com)(?:\/[^\s\"']*)?/gi, '[link-redacted]'],
    // R23R127: adlkids/baby/women/men/girls/boys
    // and perspectivekids/baby/women/men/girls/boys
    // leaked scheme-less (ipekyolkids held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:adlkids\.com|adlbaby\.com|adlwomen\.com|adlmen\.com|adlgirls\.com|adlboys\.com|perspectivekids\.com|perspectivebaby\.com|perspectivewomen\.com|perspectivemen\.com|perspectivegirls\.com|perspectiveboys\.com)(?:\/[^\s\"']*)?/gi, '[link-redacted]'],
    // R23R128: vakkokids/baby/women/men/girls/boys
    // and beymenkids/baby/women/men/girls/boys
    // leaked scheme-less (adlkids held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:vakkokids\.com|vakkobaby\.com|vakkowomen\.com|vakkomen\.com|vakkogirls\.com|vakkoboys\.com|beymenkids\.com|beymenbaby\.com|beymenwomen\.com|beymenmen\.com|beymengirls\.com|beymenboys\.com)(?:\/[^\s\"']*)?/gi, '[link-redacted]'],
    // R23R129: derimodkids/baby/women/men/girls/boys
    // and flokids/baby/women/men/girls/boys
    // leaked scheme-less (vakkokids held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:derimodkids\.com|derimodbaby\.com|derimodwomen\.com|derimodmen\.com|derimodgirls\.com|derimodboys\.com|flokids\.com|flobaby\.com|flowomen\.com|flomen\.com|flogirls\.com|floboys\.com)(?:\/[^\s\"']*)?/gi, '[link-redacted]'],
    // R23R130: addaxkids/baby/women/men/girls/boys
    // and romankids/baby/women/men/girls/boys
    // leaked scheme-less (derimodkids held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:addaxkids\.com|addaxbaby\.com|addaxwomen\.com|addaxmen\.com|addaxgirls\.com|addaxboys\.com|romankids\.com|romanbaby\.com|romanwomen\.com|romanmen\.com|romangirls\.com|romanboys\.com)(?:\/[^\s\"']*)?/gi, '[link-redacted]'],
    // R23R131: bare defacto.com/colins.com leaked
    // scheme-less (defactokids/colinskids and
    // demographic kin already held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:defacto\.com|colins\.com)(?:\/[^\s\"']*)?/gi, '[link-redacted]'],
    // R23R132: bare derimod.com/flo.com leaked
    // scheme-less (derimodkids/flokids and
    // bare defacto/colins already held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:derimod\.com|flo\.com)(?:\/[^\s\"']*)?/gi, '[link-redacted]'],
    // R23R133: bare vakko.com/beymen.com leaked
    // scheme-less (vakkokids/beymenkids and
    // bare derimod/flo already held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:vakko\.com|beymen\.com)(?:\/[^\s\"']*)?/gi, '[link-redacted]'],
    // R23R90: loft-outlet/anntayloroutlet/
    // ann-taylor-outlet/ann taylor outlet/
    // theloftoutlet/loftoutletstore/
    // anntaylorloftoutlet/loftclearance/
    // anntaylorclearance leaked scheme-less
    // (loftoutlet/loft outlet/loft held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:loft-outlet\.com|anntayloroutlet\.com|ann-taylor-outlet\.com|ann taylor outlet\.com|theloftoutlet\.com|loftoutletstore\.com|anntaylorloftoutlet\.com|loftclearance\.com|anntaylorclearance\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R89: ann taylor/anntaylorloft/loftann/
    // loftoutlet/loft outlet/anntaylorfactory/
    // ann-taylor-factory/ann taylor factory/
    // loftfactory/the loft leaked scheme-less
    // (anntaylor/ann-taylor/loft held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:ann taylor\.com|anntaylorloft\.com|loftann\.com|loftoutlet\.com|loft outlet\.com|anntaylorfactory\.com|ann-taylor-factory\.com|ann taylor factory\.com|loftfactory\.com|the loft\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R73: fashion hosts (vineyardvines/
    // lillypulitzer/tommybahama/calvinklein/guess/
    // skechers/nordstromrack/casper/purple) leaked
    // scheme-less.
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:vineyardvines\.com|lillypulitzer\.com|tommybahama\.com|calvinklein\.com|guess\.com|skechers\.com|nordstromrack\.com|casper\.com|purple\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R74: furniture hosts (article/burrow/
    // floyddetroit/allmodern/jossandmain/birchlane/
    // perigold/wayfairprofessional/ashleyfurniture/
    // roomstogo/bobsdiscountfurniture/
    // valuecityfurniture/raymourflanigan/havertys/
    // ethanallen/lazboy/bassett/arhaus/
    // restorationhardware/rh/designwithinreach/dwr/
    // roomandboard/modani/scandinaviandesigns) leaked
    // scheme-less.
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:article\.com|burrow\.com|floyddetroit\.com|allmodern\.com|jossandmain\.com|birchlane\.com|perigold\.com|wayfairprofessional\.com|ashleyfurniture\.com|roomstogo\.com|bobsdiscountfurniture\.com|valuecityfurniture\.com|raymourflanigan\.com|havertys\.com|ethanallen\.com|lazboy\.com|bassett\.com|arhaus\.com|restorationhardware\.com|rh\.com|designwithinreach\.com|dwr\.com|roomandboard\.com|modani\.com|scandinaviandesigns\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R75: furniture/mattress hosts (joybird/apt2b/
    // polyandbark/castlery/koala/nectar/dreamcloud/
    // saatva/leesa/tuftandneedle/zinus/lucid/avocado/
    // nolah/amerisleep/layla/linenspa/modway/
    // signaturedesign/ashley/livingspaces/maidenhome/
    // interiordefine/serenaandlily/rejuvenation/
    // schoolhouse/ylighting/lumens/circalighting/
    // visualcomfort/ferguson/signaturehardware/
    // hayneedle/grandinroad/frontgate/ballarddesigns/
    // horchow/homegoods/biglots) leaked scheme-less.
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:joybird\.com|apt2b\.com|polyandbark\.com|castlery\.com|koala\.com|nectar\.com|dreamcloud\.com|saatva\.com|leesa\.com|tuftandneedle\.com|zinus\.com|lucid\.com|avocado\.com|nolah\.com|amerisleep\.com|layla\.com|linenspa\.com|modway\.com|signaturedesign\.com|ashley\.com|livingspaces\.com|maidenhome\.com|interiordefine\.com|serenaandlily\.com|rejuvenation\.com|schoolhouse\.com|ylighting\.com|lumens\.com|circalighting\.com|visualcomfort\.com|ferguson\.com|signaturehardware\.com|hayneedle\.com|grandinroad\.com|frontgate\.com|ballarddesigns\.com|horchow\.com|homegoods\.com|biglots\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R76: home/farm hosts (houzz/williams-sonoma/
    // williamssonoma/surlatable/potterybarnkids/pbteen/
    // markandgraham/northerntool/fleetfarm/
    // blainsfarmandfleet/farmandfleet/orscheln/atwoods/
    // bomgaars/runnings/coastalfarm) leaked scheme-less.
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:houzz\.com|williams-sonoma\.com|williamssonoma\.com|surlatable\.com|potterybarnkids\.com|pbteen\.com|markandgraham\.com|northerntool\.com|fleetfarm\.com|blainsfarmandfleet\.com|farmandfleet\.com|orscheln\.com|atwoods\.com|bomgaars\.com|runnings\.com|coastalfarm\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R77: hyphenated home hosts (crate-and-barrel/
    // west-elm/pottery-barn/sur-la-table/bed-bath-and-
    // beyond/big-lots) and pier1/pier-1/worldmarket/
    // costplusworldmarket/homesense leaked scheme-less.
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:crate-and-barrel\.com|west-elm\.com|pottery-barn\.com|sur-la-table\.com|bed-bath-and-beyond\.com|big-lots\.com|pier1\.com|pier-1\.com|worldmarket\.com|costplusworldmarket\.com|homesense\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R78: home hosts (containerstore/
    // thecontainerstore/organizedliving/zgallerie/
    // z-gallerie/onekingslane/eq3/floyd) leaked
    // scheme-less.
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:containerstore\.com|thecontainerstore\.com|organizedliving\.com|zgallerie\.com|z-gallerie\.com|onekingslane\.com|eq3\.com|floyd\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R79: home hosts (garnethill/garnet-hill/
    // sundancecatalog/sundance-catalog/
    // peruvianconnection/peruvian-connection/
    // ballard-designs/front-gate) leaked scheme-less.
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:garnethill\.com|garnet-hill\.com|sundancecatalog\.com|sundance-catalog\.com|peruvianconnection\.com|peruvian-connection\.com|ballard-designs\.com|front-gate\.com)(?:\/[^\s"']*)?/gi, '[link-redacted]'],
    // R23R80: home hosts (softsurroundings/
    // soft-surroundings/territoryahead/territory-ahead/
    // johnnywas/johnny-was) leaked scheme-less.
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:softsurroundings\.com|soft-surroundings\.com|territoryahead\.com|territory-ahead\.com|johnnywas\.com|johnny-was\.com)(?:\/[^\s\"']*)?/gi, '[link-redacted]'],
    // R23R81: home hosts (coldwater-creek/
    // whitehouseblackmarket/white-house-black-market/
    // whitehouse-blackmarket) leaked scheme-less
    // (coldwatercreek/chicos held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:coldwater-creek\.com|whitehouseblackmarket\.com|white-house-black-market\.com|whitehouse-blackmarket\.com)(?:\/[^\s\"']*)?/gi, '[link-redacted]'],
    // R23R82: fashion hosts (soma/whbm/ann-taylor)
    // leaked scheme-less (chicos/anntaylor/loft held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:soma\.com|whbm\.com|ann-taylor\.com)(?:\/[^\s\"']*)?/gi, '[link-redacted]'],
    // R23R83: fashion hosts (lane bryant/lanebryant/
    // catherines/avenue) leaked scheme-less
    // (loft/anntaylor held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:lane[ -]?bryant\.com|catherines\.com|avenue\.com)(?:\/[^\s\"']*)?/gi, '[link-redacted]'],
    // R23R84: fashion hosts (torrid/hottopic/boxlunch)
    // leaked scheme-less (lanebryant held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:torrid\.com|hot[ -]?topic\.com|box[ -]?lunch\.com)(?:\/[^\s\"']*)?/gi, '[link-redacted]'],
    // R23R85: fashion hosts (journeys/vans/converse)
    // leaked scheme-less (zumiez/tillys/buckle held).
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?(?:journeys\.com|vans\.com|converse\.com)(?:\/[^\s\"']*)?/gi, '[link-redacted]'],
    // R23R23: anyone-with-link share/invite/join/reset paths on a
    // generic host (token-shaped segment: 8+ chars carrying a digit,
    // so /join/class stays), Drive open?id=, OneDrive resid, Google
    // Photos / iCloud share links and a bare contact email in a note
    // leaked whole.
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}\/(?:share|invite|join|reset|verify|download|files|private|view|watch|embed|portal|homework|assignment|recording|meet|room|session|auth|login|activate|confirm|magic|classroom|course|lesson|report|certificate|invoice|document|folder|group|student|teacher|open|access|guest|student-portal|parent-portal|homework-assignment|share-link|invite-link|join-meeting|calendar|drive|file|worksheet|exam|quiz|form|survey|booking|schedule|timetable|result|attendance|payment|checkout|receipt|contract|agreement|consent|registration|enrollment|application|meeting|class|guardian|family|invitation|shared|submission|grade|grades|score|enroll|register|signup|webinar|channel|chat|call|video|transcript|assignments|submissions|recordings|lessons|students|groups|parents|certificates|reports|invoices|payments|tokens|keys|secrets|credentials|accounts|users|profiles|admin|dashboard|export|backup|restore|verify-email|password-reset|forgot-password|two-factor|mfa|otp|pin)\/(?=[A-Za-z0-9_-]*\d)[A-Za-z0-9_-]{8,}[^\s"']*/gi, '[link-redacted]'],
    // R23R24/R25/R27/R28/R29 more token paths (plurals + auth/admin)
    // R23R24: credential query params (?file=/?download=/?share=/
    // ?invite=/?access=) leaked the same anyone-with-link value.
    [/([?&](?:file|download|share|invite|access|room|meeting|portal|homework|assignment|recording|session|student|parent|guest|classroom|course|lesson|report|certificate|document|folder|group|teacher|open|calendar|drive|login|verify|confirm|activate|reset|magic|worksheet|exam|quiz|form|survey|booking|schedule|timetable|result|attendance|payment|checkout|receipt|contract|agreement|consent|registration|enrollment|application|join|meet|class|hash|checksum|sid|st|se|sp|sv|sr|sk|spr|srt|ss|sip|expires|exp)=)(?=[A-Za-z0-9_-]*\d)[A-Za-z0-9_-]{8,}/gi, '$1[token-redacted]'],
    // R23R25/R27/R28/R29 more params (Azure SAS)
    [/(?:https?:\/\/)?(?:drive|docs)\.google\.com\/open\?[^\s"']*/gi, '[link-redacted]'],
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)?onedrive\.live\.com\/[^\s"']*/gi, '[link-redacted]'],
    [/(?:https?:\/\/)?(?:photos\.app\.goo\.gl|photos\.google\.com\/share|share\.icloud\.com)\/[^\s"']*/gi, '[link-redacted]'],
    [/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[email-redacted]'],
    // R23R22: bare Razorpay/Brevo/Flutterwave secret keys.
    [/\brzp_(?:live|test)_[A-Za-z0-9]{10,}\b/g, '[token-redacted]'],
    [/\bxkeysib-[A-Za-z0-9_-]{16,}\b/g, '[token-redacted]'],
    [/\bFLWSECK(?:_TEST)?-[A-Za-z0-9_-]{10,}\b/g, '[token-redacted]'],
    // R23R19: an IBAN / payment card typed into a note leaked whole
    // (R17 stripped the keys only). Mod-97 / Luhn validated so
    // ordinary digit runs and ids stay.
    // R23R22: a lowercase IBAN and Amex (4-6-5) / dotted card
    // groupings leaked — only uppercase IBAN + 4-4-4-4 cards matched.
    [/\b[A-Za-z]{2}\d{2}(?: ?[A-Za-z0-9]{4}){2,7}(?: ?[A-Za-z0-9]{1,3})?\b/g, (m) => {
      const compact = m.replace(/ /g, '').toUpperCase();
      if (compact.length < 15 || compact.length > 34) return m;
      const rearranged = compact.slice(4) + compact.slice(0, 4);
      let rem = 0;
      for (const ch of rearranged) {
        const v = ch >= 'A' && ch <= 'Z' ? String(ch.charCodeAt(0) - 55) : ch;
        for (const d of v) rem = (rem * 10 + Number(d)) % 97;
      }
      return rem === 1 ? '[token-redacted]' : m;
    }],
    [/\b(?:\d{4}(?:[ .-]\d{4}){2,3}(?:[ .-]\d{1,4})?|\d{4}[ -]\d{6}[ -]\d{5})\b/g, (m) => {
      const digits = m.replace(/\D/g, '');
      if (digits.length < 13 || digits.length > 19) return m;
      let sum = 0;
      for (let i = 0; i < digits.length; i++) {
        let d = Number(digits[digits.length - 1 - i]);
        if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9; }
        sum += d;
      }
      return sum % 10 === 0 ? '[token-redacted]' : m;
    }],
    // R23R8: quoted labelled values may contain spaces
    // ("password": "my secret phrase") — the unquoted pattern below
    // stopped at the first space and leaked the rest.
    [/\b([A-Za-z0-9_-]*(?:token|secret|password|passwd|passcode|passphrase|pwd|api[_-]?key|private[_-]?key|credential|authorization|cookie|bearer|session|jwt|hmac)[A-Za-z0-9_-]*)["']?\s*[:=]\s*(["'])[^"']*\2/gi, '$1=[token-redacted]'],
    [/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, 'Bearer [token-redacted]'],
    [/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, '[token-redacted]'],
    // R23R12: OAuth callback params (access_token/refresh_token/
    // id_token/client_secret, and Google's code=4/0…) leaked in URLs.
    // R23R17: fragment params and generic credential query
    // params too — before the label pattern below, whose value
    // class would otherwise eat the following &state= param.
    [/([?&](?:token|shareToken|portalToken|access_token|refresh_token|id_token|client_secret)=)[^&\s"']+/gi, '$1[token-redacted]'],
    [/([?&#](?:access_token|refresh_token|id_token|auth_token|session_id|sessionid|key|code|otp)=)[^&\s"']+/gi, '$1[token-redacted]'],
    [/([?&]code=)4\/[^&\s"']+/g, '$1[token-redacted]'],
    // FIX165-J (team15 P3): camelCase/compound labels (accessToken: …,
    // clientSecret=…, "refreshToken": "…") evaded the \b-anchored
    // exact-label pattern. Any label containing a credential word,
    // optionally quoted (JSON), is redacted.
    [/\b([A-Za-z0-9_-]*(?:token|secret|password|passwd|passcode|passphrase|pwd|verification[_-]?code|recovery[_-]?code|access[_-]?code|security[_-]?code|login[_-]?code|api[_-]?key|private[_-]?key|credential|authorization|cookie|bearer|session|jwt|hmac|(?:auth|encryption|signing|access|master|ssh)[_-]?key)[A-Za-z0-9_-]*)["']?\s*[:=]\s*["']?(?:\[token-redacted\]|[^\s"',}]+)/gi, '$1=[token-redacted]'],
    // R23R13: pin/otp/totp/pass/userPass/pairingCode/seedPhrase/
    // AccountKey labels leaked their values whole (the key strip knew
    // pin/totp since R7/R8; the label redactor never learned them).
    // Whole-label anchored so compass:/passing: ordinary text stays.
    [/\b(pin|otp|totp|pass|user[-_]?pass|db[-_]?pass|admin[-_]?pass|login[-_]?pass|account[-_]?pass|wifi[-_]?pass|mail[-_]?pass|pairing[-_]?code|invite[-_]?code|seed[-_]?phrase|account[-_]?key|license[-_]?key|activation[-_]?key)["']?\s*[:=]\s*(["'])[^"']*\2/gi, '$1=[token-redacted]'],
    [/\b(pin|otp|totp|pass|user[-_]?pass|db[-_]?pass|admin[-_]?pass|login[-_]?pass|account[-_]?pass|wifi[-_]?pass|mail[-_]?pass|pairing[-_]?code|invite[-_]?code|seed[-_]?phrase|account[-_]?key|license[-_]?key|activation[-_]?key)["']?\s*[:=]\s*["']?[^\s"',}]+/gi, '$1=[token-redacted]'],
    // R23R46: Einmalpasswort/Anmeldecode/كود الأمان/كود
    // تسجيل الدخول/رمز الأمان/رمز التفعيل/رمز الاسترداد
    // and spaced Security/One-time/Access/Login/Sign-in/
    // Reset/Secret/Auth/OTP code labels leaked whole.
    // R23R45: Freischaltcode/Aktivierungscode/
    // Wiederherstellungscode/Bestätigungscode/كود التفعيل/
    // كود الاسترداد and spaced Recovery/Activation/
    // Verification code labels leaked whole.
    // R23R44: Sicherheitscode/Passwortfrage/Einmalcode labels
    // leaked whole the same way.
    // R23R17: Arabic/German credential labels (كلمة السر / كلمة
    // المرور / الرقم السري / كود التحقق / Passwort / Kennwort)
    // leaked whole — the label redactor was English-only.
    // R23R22: the Egyptian loanword الباسورد, رمز التحقق / كود
    // الدخول and German 'Passwort lautet' leaked the same way.
    [/(^|[\s,;])(كود\s+التحقق\s+من\s+الهوية|كلمة\s+(?:السر|المرور)|الرقم\s+السري|كود\s+التحقق|رمز\s+التحقق|كود\s+الدخول|رمز\s+الدخول|الباسوورد|الباسورد|باسورد|passwort|kennwort|sicherheitscode|passwortfrage|einmalcode|freischaltcode|aktivierungscode|wiederherstellungscode|bestätigungscode|كود\s+التفعيل|كود\s+الاسترداد|recovery\s+code|activation\s+code|verification\s+code|einmalpasswort|anmeldecode|كود\s+الأمان|كود\s+تسجيل\s+الدخول|رمز\s+الأمان|رمز\s+التفعيل|رمز\s+الاسترداد|security\s+code|one-time\s+code|access\s+code|login\s+code|sign-in\s+code|reset\s+code|secret\s+code|auth\s+code|otp\s+code|verifizierungscode|prüfcode|freischaltpin|confirmation\s+code|2fa\s+code|mfa\s+code|totp\s+code)(\s*[:=]\s*)(["'])[^"']*\4/gi, '$1$2$3[token-redacted]'],
    [/(^|[\s,;])(كود\s+التحقق\s+من\s+الهوية|كلمة\s+(?:السر|المرور)|الرقم\s+السري|كود\s+التحقق|رمز\s+التحقق|كود\s+الدخول|رمز\s+الدخول|الباسوورد|الباسورد|باسورد|passwort|kennwort|sicherheitscode|passwortfrage|einmalcode|freischaltcode|aktivierungscode|wiederherstellungscode|bestätigungscode|كود\s+التفعيل|كود\s+الاسترداد|recovery\s+code|activation\s+code|verification\s+code|einmalpasswort|anmeldecode|كود\s+الأمان|كود\s+تسجيل\s+الدخول|رمز\s+الأمان|رمز\s+التفعيل|رمز\s+الاسترداد|security\s+code|one-time\s+code|access\s+code|login\s+code|sign-in\s+code|reset\s+code|secret\s+code|auth\s+code|otp\s+code|verifizierungscode|prüfcode|freischaltpin|confirmation\s+code|2fa\s+code|mfa\s+code|totp\s+code)(\s*[:=]\s*)["']?[^\s"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R48: TAN labels (Einmalpin/TAN/mTAN/photoTAN/
    // pushTAN/chipTAN) leaked whole. Descriptive values stay.
    [/\b(einmalpin|phototan|pushtan|chiptan|mtan|tan)(\s+(?:is|ist|lautet)\s+|\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s"',}]+)/gi, (m, label, sep, value) => /^(required|expired|invalid|missing|correct|incorrect|wrong|empty|set|changed|reset|the|a|an|erforderlich|falsch|abgelaufen|ungueltig|ungültig|leer|gesetzt)$/i
        .test(String(value).replace(/^["']|["'.,]$/g, ''))
        ? m : `${label}${sep}[token-redacted]`],
    // R23R49: unlock/recovery labels (Freigabecode/
    // Entsperrcode/Sperrcode/Backup-Code/Notfallcode/Pincode/
    // recovery key/backup code/unlock code/passkey/decryption
    // key/seed/mnemonic phrase/عبارة الاسترداد/عبارة المرور/
    // مفتاح الاسترداد/كود سري/رمز سري/عبارة البذرة/مفتاح
    // خاص) leaked whole. Colon/equals only, so descriptive
    // "backup code is required" stays.
    [/(^|[\s,;])(freigabecode|entsperrcode|sperrcode|backup[- ]code|notfallcode|pincode|recovery\s+key|unlock\s+code|passkey|decryption\s+key|seed|mnemonic\s+phrase|عبارة\s+الاسترداد|عبارة\s+المرور|مفتاح\s+الاسترداد|كود\s+سري|رمز\s+سري|عبارة\s+البذرة|المفتاح\s+الخاص|مفتاح\s+خاص)(\s*[:=]\s*)["']?[^\s"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R50: signing/device labels (مفتاح التوقيع/
    // Geheimschlüssel/Privatschlüssel/Hauptpasswort/
    // Tresorpasswort/entry code/vault code/upload key/puk
    // code/PUK/Gerätepasswort/Bildschirmsperre/
    // Entsperrmuster/رمز قفل الشاشة/بيانات تسجيل الدخول)
    // leaked whole. Colon/equals only, so descriptive
    // "entry code is required" stays.
    [/(^|[\s,;])(مفتاح\s+التوقيع|geheimschlüssel|privatschlüssel|hauptpasswort|tresorpasswort|entry\s+code|vault\s+code|upload\s+key|puk\s+code|puk|gerätepasswort|bildschirmsperre|entsperrmuster|رمز\s+قفل\s+الشاشة|بيانات\s+تسجيل\s+الدخول)(\s*[:=]\s*)["']?[^\s"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R51: access/lock labels (مفتاح الدخول/
    // Zugangsschlüssel/lock code/keycode/Safe-Code/
    // Hauptschlüssel/Generalschlüssel/رمز فتح القفل/
    // Schließcode/Öffnungscode/combination code) leaked
    // whole. Colon/equals only, so descriptive "lock code is
    // required" stays.
    [/(^|[\s,;])(مفتاح\s+الدخول|zugangsschlüssel|lock\s+code|keycode|safe[- ]code|hauptschlüssel|generalschlüssel|رمز\s+فتح\s+القفل|schließcode|öffnungscode|combination\s+code)(\s*[:=]\s*)["']?[^\s"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R61: wallet/purse/handbag/vorhängeschloss/
    // geldbörsen/brieftaschen/كود المحفظة/key code labels
    // leaked whole (in the alternation below).
    // R23R52: keypad/router labels (keypad code/entry/pin,
    // garage door/opener code, remote/fob code, smart/door
    // lock code, Routerpasswort/Netzwerkpasswort/
    // Türschlosscode/Garagentorcode/Fernbedienungscode,
    // رمز الريموت/كود الريموت/رمز باب الجراج/كلمة سر
    // الشبكة/باسورد الشبكة) leaked whole. R23R54: lock/
    // luggage/building labels (lock combination/padlock/
    // luggage/suitcase/briefcase/buzzer/elevator/lift/
    // parking/storage/mailbox/garage/building code, vault
    // combination, رمز الجراج/رمز العمارة/كود العمارة,
    // Briefkastencode/Schließfachcode/Spindcode) leaked
    // whole too. Colon/equals only,
    // so descriptive "keypad code is required" stays.
    [/(^|[\s,;])(keypad\s+code|keypad\s+entry|keypad\s+pin|garage\s+door\s+code|garage\s+opener\s+code|opener\s+code|remote\s+code|fob\s+code|key\s+fob\s+code|smart\s+lock\s+code|door\s+lock\s+code|routerpasswort|netzwerkpasswort|türschlosscode|garagentorcode|fernbedienungscode|رمز\s+الريموت|كود\s+الريموت|رمز\s+باب\s+الجراج|كلمة\s+سر\s+الشبكة|باسورد\s+الشبكة|lockbox\s+code|padlock\s+combination|combination\s+lock|alarmanlagencode|رمز\s+القفل|lock\s+combination|padlock\s+code|luggage\s+code|suitcase\s+code|briefcase\s+code|رمز\s+الجراج|رمز\s+العمارة|كود\s+العمارة|buzzer\s+code|elevator\s+code|lift\s+code|parking\s+code|storage\s+code|mailbox\s+code|briefkastencode|schließfachcode|spindcode|vault\s+combination|garage\s+code|building\s+code|cabinet\s+code|drawer\s+code|gate\s+combination|رمز\s+الدولاب|كود\s+الدولاب|schrankcode|klingelcode|kellercode|dachbodencode|wardrobe\s+code|closet\s+code|pantry\s+code|cellar\s+code|attic\s+code|roof\s+code|shed\s+code|fence\s+code|pool\s+code|gym\s+code|office\s+code|lab\s+code|رمز\s+البدروم|كود\s+البدروم|رمز\s+السطح|كود\s+السطح|كود\s+الحديقة|رمز\s+المسبح|كود\s+المسبح|رمز\s+المكتب|كود\s+المكتب|رمز\s+المختبر|kellerschlüsselcode|dachcode|gartencode|poolcode|bürocode|klassenzimmercode|laborcode|safe\s+deposit\s+code|deposit\s+box\s+code|رمز\s+صندوق\s+الأمانات|schließfachnummer|locker\s+combination|cabinet\s+combination|drawer\s+combination|wardrobe\s+combination|رمز\s+خزانة\s+الملابس|كود\s+خزانة\s+الملابس|bedroom\s+code|bathroom\s+code|kitchen\s+code|living\s+room\s+code|balcony\s+code|terrace\s+code|garden\s+gate\s+code|front\s+door\s+combination|back\s+door\s+code|side\s+door\s+code|entrance\s+code|stairwell\s+code|hallway\s+code|corridor\s+code|رمز\s+غرفة\s+النوم|كود\s+غرفة\s+النوم|رمز\s+الحمام|كود\s+الحمام|رمز\s+المطبخ|كود\s+المطبخ|رمز\s+البلكونة|كود\s+التراس|رمز\s+المدخل|كود\s+المدخل|رمز\s+السلم|كود\s+السلم|schlafzimmercode|badezimmercode|küchencode|wohnzimmercode|balkoncode|terrassencode|eingangscode|treppenhauscode|flurcode|haustürcode|hintertürcode|seiteneingangscode|strongbox\s+code|cash\s+box\s+code|money\s+box\s+code|study\s+code|nursery\s+code|playroom\s+code|basement\s+code|storage\s+room\s+code|laundry\s+room\s+code|guest\s+room\s+code|dining\s+room\s+code|كود\s+المخزن|رمز\s+المخزن|كود\s+غرفة\s+الأطفال|كود\s+الأوضة|رمز\s+الأوضة|كود\s+أوضة\s+النوم|bürcode|arbeitszimmercode|kinderzimmercode|abstellraumcode|speisekammercode|gästezimmercode|esszimmercode|backpack\s+code|toolbox\s+code|كود\s+بوابة|رمز\s+بوابة|كود\s+الدرج|رمز\s+الدرج|كود\s+الشنطة|رمز\s+الشنطة|كود\s+الشنط|fahrradschlosscode|zahlenschlosscode|taschencode|rucksackcode|werkzeugcode|koffer\s+code|taschen\s+code|كود\s+الشقة|رمز\s+الشقة|كود\s+العربية|رمز\s+العربية|كود\s+السيارة|رمز\s+السيارة|كود\s+الموتوسيكل|رمز\s+الموتوسيكل|haustürschlosscode|wohnungstürcode|autocode|motorradcode|fahrradcode|zahlenschloss\s+code|tresor\s+code|car\s+code|bike\s+code|bag\s+code|koffercode|koffer\s+code|gepäckcode|fahrradschlosscode|motorradschlosscode|autoschlüsselcode|كود\s+الشنطة|رمز\s+الشنطة|كود\s+الحقيبة|luggage\s+code|backpack\s+code|rucksackcode|wallet\s+code|purse\s+code|handbag\s+code|vorhängeschlosscode|vorhaengeschlosscode|geldbörsencode|brieftaschencode|كود\s+المحفظة|رمز\s+المحفظة|key\s+code)(\s*[:=]\s*)["']?[^\s"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R62: alarm/zutritts/kombinations/keybox code and
    // رمز/كود الوصول labels leaked whole. Colon/equals
    // only, so descriptive "alarmcode is required" stays.
    [/(^|[\s,;])(alarmcode|zutrittscode|kombinationscode|keybox\s+code|رمز\s+الوصول|كود\s+الوصول)(\s*[:=]\s*)["']?[^\s"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R63: pass/apartment/house/home/room/hotel/safebox
    // code and كود/رمز الدراجة/الفندق/الإنتركم labels leaked
    // whole. Colon/equals only, so descriptive "pass code
    // is required" stays.
    [/(^|[\s,;])(pass\s+code|apartment\s+code|house\s+code|home\s+code|room\s+code|hotel\s+code|safebox\s+code|كود\s+الدراجة|رمز\s+الدراجة|كود\s+الفندق|رمز\s+الفندق|كود\s+الإنتركم|رمز\s+الإنتركم)(\s*[:=]\s*)["']?[^\s"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R64: shower/sauna/jacuzzi/hot-tub/tennis-court/
    // basketball-court/football-pitch/stadium/arena/theatre/
    // cinema/museum/library code and كود/رمز غرفة تبديل
    // الملابس/الدش/الساونا/الملعب/المكتبة/المسرح labels
    // leaked whole. Colon/equals only, so descriptive
    // "shower code is required" stays.
    [/(^|[\s,;])(shower\s+code|sauna\s+code|jacuzzi\s+code|hot\s+tub\s+code|tennis\s+court\s+code|basketball\s+court\s+code|football\s+pitch\s+code|stadium\s+code|arena\s+code|theatre\s+code|cinema\s+code|museum\s+code|library\s+code|كود\s+غرفة\s+تبديل\s+الملابس|رمز\s+غرفة\s+تبديل\s+الملابس|كود\s+الدش|رمز\s+الدش|كود\s+الساونا|رمز\s+الساونا|كود\s+الملعب|رمز\s+الملعب|كود\s+المكتبة|رمز\s+المكتبة|كود\s+المسرح|رمز\s+المسرح)(\s*[:=]\s*)["']?[^\s"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R65: fitness/spa/massage/yoga-studio/
    // dance-studio/roof-deck/courtyard/playground/
    // kindergarten code and كود/رمز حمام السباحة/الجيم/
    // المختبر/الحضانة labels leaked whole. Colon/equals
    // only, so descriptive "spa code is required" stays.
    [/(^|[\s,;])(fitness\s+code|spa\s+code|massage\s+code|yoga\s+studio\s+code|dance\s+studio\s+code|roof\s+deck\s+code|courtyard\s+code|playground\s+code|kindergarten\s+code|كود\s+حمام\s+السباحة|رمز\s+حمام\s+السباحة|كود\s+الجيم|رمز\s+الجيم|كود\s+المختبر|رمز\s+المختبر|كود\s+الحضانة|رمز\s+الحضانة)(\s*[:=]\s*)["']?[^\s"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R66: garden/clubhouse/warehouse/factory code and
    // كود الصالة الرياضية/المعمل/الموقف labels leaked
    // whole. Colon/equals only, so descriptive "garden
    // code is required" stays.
    [/(^|[\s,;])(garden\s+code|clubhouse\s+code|warehouse\s+code|factory\s+code|كود\s+الصالة\s+الرياضية|كود\s+المعمل|كود\s+الموقف)(\s*[:=]\s*)["']?[^\s"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R67: clinic/hospital/pharmacy/school/university/
    // theater/restaurant/cafe/airport/station/mall/shop/
    // store/market/bakery/salon/barber code and كود
    // المستشفى/العيادة/الصيدلية/المدرسة/الجامعة/المتحف/
    // السينما/المطعم/الكافيه/المطار/المحطة/المول/المحل/
    // السوق/المخبز/الصالون/الحلاق labels leaked whole.
    // Colon/equals only, so descriptive stays.
    [/(^|[\s,;])(clinic\s+code|hospital\s+code|pharmacy\s+code|school\s+code|university\s+code|theater\s+code|restaurant\s+code|cafe\s+code|airport\s+code|station\s+code|mall\s+code|shop\s+code|store\s+code|market\s+code|bakery\s+code|salon\s+code|barber\s+code|كود\s+المستشفى|كود\s+العيادة|كود\s+الصيدلية|كود\s+المدرسة|كود\s+الجامعة|كود\s+المتحف|كود\s+السينما|كود\s+المطعم|كود\s+الكافيه|كود\s+المطار|كود\s+المحطة|كود\s+المول|كود\s+المحل|كود\s+السوق|كود\s+المخبز|كود\s+الصالون|كود\s+الحلاق)(\s*[:=]\s*)["']?[^\s"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R68: park/zoo/beach/resort/farm code and كود
    // المبنى/المصنع/المزرعة/الشاطئ/حديقة الحيوان labels
    // leaked whole. Colon/equals only, so descriptive
    // "park code is required" stays.
    [/(^|[\s,;])(park\s+code|zoo\s+code|beach\s+code|resort\s+code|farm\s+code|كود\s+المبنى|كود\s+المصنع|كود\s+المزرعة|كود\s+الشاطئ|كود\s+حديقة\s+الحيوان)(\s*[:=]\s*)["']?[^\s"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R69: mosque/church/temple/synagogue/chapel code
    // and كود المسجد/الكنيسة/المعبد/المصلى/دار العبادة
    // labels leaked whole. Colon/equals only, so
    // descriptive "mosque code is required" stays.
    [/(^|[\s,;])(mosque\s+code|church\s+code|temple\s+code|synagogue\s+code|chapel\s+code|كود\s+المسجد|كود\s+الكنيسة|كود\s+المعبد|كود\s+المصلى|كود\s+دار\s+العبادة)(\s*[:=]\s*)["']?[^\s"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R70: club/gymnasium code and كود النادي labels
    // leaked whole. Colon/equals only, so descriptive
    // "club code is required" stays.
    [/(^|[\s,;])(club\s+code|gymnasium\s+code|كود\s+النادي)(\s*[:=]\s*)["']?[^\s"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R71: bibliothekscode/saunacode labels leaked
    // whole. Colon/equals only, so descriptive
    // "saunacode is required" stays.
    [/(^|[\s,;])(bibliothekscode|saunacode)(\s*[:=]\s*)["']?[^\s"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R91: appliance kennzahl/entsperrpin/
    // pin-nummer/pin nummer/code nummer labels
    // (spülmaschine/waschmaschine/trockner/herd/
    // backofen/geschirrspüler/mikrowelle/
    // kaffeemaschine/staubsauger/bügeleisen/toaster/
    // wasserkocher, gefrierschränke kennzahl,
    // gefrierschrank-kennzahl) leaked whole
    // (gefrierschrank/kühlschrank kennzahl held).
    // R23R72: garagen-/briefkasten-/tresor-/spindpin,
    // garagen-/tresorschlüssel, zugangs-/eintritts-/
    // mitglieds-/spind-/bibliotheksnummer labels leaked
    // whole. Colon/equals only, so descriptive
    // "tresorpin is required" stays.
    [/(^|[\s,;])(spülmaschine\s+kennzahl|spülmaschinen\s+kennzahl|waschmaschine\s+kennzahl|waschmaschinen\s+kennzahl|trockner\s+kennzahl|herd\s+kennzahl|backofen\s+kennzahl|geschirrspüler\s+kennzahl|mikrowelle\s+kennzahl|kaffeemaschine\s+kennzahl|kaffeemaschinen\s+kennzahl|staubsauger\s+kennzahl|bügeleisen\s+kennzahl|toaster\s+kennzahl|wasserkocher\s+kennzahl|spülmaschine\s+entsperrpin|spülmaschinen\s+entsperrpin|waschmaschine\s+entsperrpin|waschmaschinen\s+entsperrpin|trockner\s+entsperrpin|herd\s+entsperrpin|backofen\s+entsperrpin|geschirrspüler\s+entsperrpin|mikrowelle\s+entsperrpin|kaffeemaschine\s+entsperrpin|staubsauger\s+entsperrpin|bügeleisen\s+entsperrpin|toaster\s+entsperrpin|wasserkocher\s+entsperrpin|spülmaschine\s+pin-nummer|spülmaschinen\s+pin\s+nummer|waschmaschine\s+pin-nummer|waschmaschinen\s+pin\s+nummer|trockner\s+pin-nummer|trockner\s+code\s+nummer|herd\s+pin-nummer|herd\s+pin\s+nummer|backofen\s+pin\s+nummer|backofen\s+code\s+nummer|geschirrspüler\s+code\s+nummer|geschirrspüler\s+pin-nummer|mikrowelle\s+pin-nummer|kaffeemaschine\s+pin\s+nummer|staubsauger\s+code\s+nummer|spülmaschine\s+pin\s+nummer|waschmaschine\s+pin\s+nummer|trockner\s+pin\s+nummer|herd\s+code\s+nummer|backofen\s+pin-nummer|geschirrspüler\s+pin\s+nummer|gefrierschränke\s+kennzahl|gefrierschrank-kennzahl|kühlschrank\s+kennzahl|kühlschrankkennzahl|kühlschrank-kennzahl|kuehlschrank\s+kennzahl|kuehlschrankkennzahl|kühlschränke\s+kennzahl|kühlschrank\s+entsperrpin|kühlschrankentsperrpin|kühlschrank\s+pin-nummer|kühlschrank\s+pin\s+nummer|kühlschrank\s+code\s+nummer|gefrierschrank\s+zugang|gefrierschrankzugang|gefrierschrank-zugang|gefrierschrank\s+schluessel|gefrierschrankschluessel|gefrierschrank-schluessel|gefrierschränke\s+schlüssel|gefrierschränkeschlüssel|gefrierschrank\s+kennzahl|gefrierschrankkennzahl|gefrierschrank\s+entsperrpin|gefrierschrankentsperrpin|gefrierschrank\s+pin-nummer|gefrierschrank\s+pin\s+nummer|gefrierschrank\s+code\s+nummer|kühlschrank\s+zugang|kühlschrankzugang|kühlschrank\s+schluessel|kühlschrankschluessel|kühlschrank\s+code|kühlschrankcode|kühlschrank-code|kühlschränke\s+code|kühlschränkecode|kühlschränke-code|kühlschränke\s+schlüssel|kühlschränkeschlüssel|kuehlschrank\s+code|kuehlschrankcode|kuehlschrank-code|kuehlschrank\s+schlüssel|kuehlschrankschlüssel|gefrierschrank\s+code|gefrierschrankcode|gefrierschrank-code|gefrierschrank\s+schlüssel|gefrierschrankschlüssel|gefrierschrankpasswort|gefrierschrankpin|spülmaschinenpasswort|spülmaschinepasswort|spülmaschinenpin|spülmaschinepin|spülmaschinenschlüssel|spülmaschineschlüssel|spülmaschinen\s+schlüssel|spülmaschine\s+schlüssel|spülmaschinen\s+code|spülmaschine\s+code|spülmaschinencode|spülmaschinen-code|spülmaschine-code|herd\s+code|herdcode|herd-code|geschirrspüler\s+code|geschirrspülercode|geschirrspüler-code|backofen\s+code|backofencode|backofen-code|waschmaschinen\s+schlüssel|waschmaschinen-schlüssel|trockner-schlüssel|waschmaschinen\s+code|trockner\s+code|waschmaschinencode|trocknercode|waschmaschinen-code|trockner-code|staubsaugerpasswort|bügeleisenpasswort|staubsaugerpin|bügeleisenpin|staubsaugerschlüssel|bügeleisenschlüssel|staubsauger\s+schlüssel|bügeleisen\s+schlüssel|toasterpasswort|wasserkocherpasswort|toasterpin|wasserkocherpin|toasterschlüssel|wasserkocherschlüssel|toaster\s+schlüssel|wasserkocher\s+schlüssel|mikrowellenpasswort|kaffeemaschinenpasswort|mikrowellenpin|kaffeemaschinenpin|mikrowellenschlüssel|kaffeemaschinenschlüssel|mikrowellen\s+schlüssel|kaffeemaschinen\s+schlüssel|herdpasswort|backofenpasswort|herdpin|backofenpin|herdschlüssel|backofenschlüssel|herd\s+schlüssel|backofen\s+schlüssel|geschirrspülerpasswort|kühlschrankpasswort|geschirrspülerpin|kühlschrankpin|geschirrspülerschlüssel|kühlschrankschlüssel|geschirrspüler\s+schlüssel|kühlschrank\s+schlüssel|waschmaschinenpasswort|waschmaschinepasswort|trocknerpasswort|waschmaschinenpin|trocknerpin|waschmaschinenschlüssel|trocknerschlüssel|waschmaschine\s+schlüssel|trockner\s+schlüssel|druckerschlüssel|kameraschlüssel|fernsehschlüssel|konsolenschlüssel|spielkonsolenschlüssel|drucker\s+schlüssel|kamera\s+schlüssel|druckerpin|kamerapin|fernsehpin|konsolenpin|spielkonsolenpin|fernseherpasswort|fernsehgerätpasswort|spielkonsolepasswort|konsolepasswort|druckergerätpasswort|fernseherpin|spielkonsolepin|konsolepin|fernseher\s+schlüssel|spielkonsole\s+schlüssel|modemschlüssel|routerschlüssel|sicherheitsschlüssel|eintrittsschlüssel|internetschlüssel|modem\s+schlüssel|router\s+schlüssel|modempin|internetpasswort|internetcode|wificode|wi-fi\s+code|router\s+code|modem\s+code|spindschlüssel|türschlüssel|handypasswort|computerpasswort|laptoppasswort|tablettpasswort|smartphonepasswort|tabletpasswort|modempasswort|druckerpasswort|kamerapasswort|fernsehpasswort|spielkonsolenpasswort|konsolenpasswort|handy\s+schlüssel|computer\s+schlüssel|laptop\s+schlüssel|haustür\s+schlüssel|garagen\s+schlüssel|handy\s+code|computer\s+code|einladungscode|gutscheincode|rabattcode|aktionscode|routercode|modemcode|druckercode|kameracode|zugangspin|eintrittspin|sicherheitspin|schlüsselpin|safepin|kofferpin|autopin|motorradpin|routerpin|handypass|computerpass|wlanpass|garagenpin|briefkastenpin|tresorpin|spindpin|garagenschlüssel|tresorschlüssel|zugangsnummer|eintrittsnummer|mitgliedsnummer|spindnummer|bibliotheksnummer|fahrradpin|kellerpin|haustürpin|türpin|schrankpin|fahrradschlüssel|kellerschlüssel|haustürschlüssel|schrankschlüssel|kassennummer|kundennummer|bestellnummer|rechnungsnummer|ticketnummer|handycode|laptopcode|tablettcode|computercode|wlanpasswort|wifipasswort|netzwerkschlüssel|kofferschlüssel|safeschlüssel|briefkastenschlüssel|handyschlüssel|autoschlüssel|motorradschlüssel|wlan\s+schlüssel|fahrradschloss|zahlenschloss|tabletcode|smartphonecode|handypin|laptoppin|tablettpin|computerpin|wlanpin|wifipin|netzwerkpin|zahlencode|wlan\s+code|garagenpasswort|haustürpasswort|türpasswort|kellerpasswort|schrankpasswort|spindpasswort|briefkastenpasswort|fahrradpasswort|vorhängeschloss|bügelschloss|kettenschloss|faltschloss|rahmenschloss|speichenschloss|garagenschloss|kellerschloss|haustürschloss|türschloss|schrankschloss|spindschloss|briefkastenschloss|tresorschloss|safeschloss|kofferschloss|autoschloss|motorradschloss|handyschloss|laptopschloss|computerschloss|tablettschloss|netzwerkschloss|wlanschlüssel|wifischlüssel)(\s*[:=]\s*)["']?[^\s"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R92: appliance zugang labels (spülmaschine/
    // waschmaschine/trockner/herd/backofen/
    // geschirrspüler/mikrowelle/kaffeemaschine/
    // staubsauger/bügeleisen/toaster/wasserkocher,
    // gefrierschränke/kühlschränke zugang,
    // kühlschrank-zugang; spaced/joined/hyphenated)
    // leaked whole (gefrierschrank/kühlschrank zugang
    // held). Colon/equals only, so descriptive
    // "spülmaschine zugang is required" stays.
    [/(^|[\s,;])(spülmaschinen\s+zugang|spülmaschinenzugang|spülmaschinen-zugang|spülmaschine\s+zugang|spülmaschinezugang|spülmaschine-zugang|waschmaschinen\s+zugang|waschmaschinenzugang|waschmaschinen-zugang|waschmaschine\s+zugang|waschmaschinezugang|waschmaschine-zugang|trockner\s+zugang|trocknerzugang|trockner-zugang|herd\s+zugang|herdzugang|herd-zugang|backofen\s+zugang|backofenzugang|backofen-zugang|geschirrspüler\s+zugang|geschirrspülerzugang|geschirrspüler-zugang|mikrowelle\s+zugang|mikrowellezugang|mikrowelle-zugang|kaffeemaschinen\s+zugang|kaffeemaschinenzugang|kaffeemaschinen-zugang|kaffeemaschine\s+zugang|kaffeemaschinezugang|kaffeemaschine-zugang|staubsauger\s+zugang|staubsaugerzugang|staubsauger-zugang|bügeleisen\s+zugang|bügeleisenzugang|bügeleisen-zugang|toaster\s+zugang|toasterzugang|toaster-zugang|wasserkocher\s+zugang|wasserkocherzugang|wasserkocher-zugang|gefrierschränke\s+zugang|gefrierschränkezugang|gefrierschränke-zugang|kühlschränke\s+zugang|kühlschränkezugang|kühlschränke-zugang|kühlschrank-zugang)(\s*[:=]\s*)["']?[^\s"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R93: appliance kennzahl joined/hyphenated
    // and kennzahlen plural labels (spülmaschine/
    // waschmaschine/trockner/herd/backofen/
    // geschirrspüler/mikrowelle/kaffeemaschine/
    // staubsauger/bügeleisen/toaster/wasserkocher,
    // gefrierschränke/kühlschränke/gefrierschrank/
    // kühlschrank) leaked whole (spaced kennzahl
    // held). Colon/equals only.
    [/(^|[\s,;])(spülmaschinenkennzahl|spülmaschinen-kennzahl|spülmaschinen\s+kennzahlen|spülmaschinenkennzahlen|spülmaschinen-kennzahlen|spülmaschinekennzahl|spülmaschine-kennzahl|spülmaschine\s+kennzahlen|spülmaschinekennzahlen|spülmaschine-kennzahlen|waschmaschinenkennzahl|waschmaschinen-kennzahl|waschmaschinen\s+kennzahlen|waschmaschinenkennzahlen|waschmaschinen-kennzahlen|waschmaschinekennzahl|waschmaschine-kennzahl|waschmaschine\s+kennzahlen|waschmaschinekennzahlen|waschmaschine-kennzahlen|trocknerkennzahl|trockner-kennzahl|trockner\s+kennzahlen|trocknerkennzahlen|trockner-kennzahlen|herdkennzahl|herd-kennzahl|herd\s+kennzahlen|herdkennzahlen|herd-kennzahlen|backofenkennzahl|backofen-kennzahl|backofen\s+kennzahlen|backofenkennzahlen|backofen-kennzahlen|geschirrspülerkennzahl|geschirrspüler-kennzahl|geschirrspüler\s+kennzahlen|geschirrspülerkennzahlen|geschirrspüler-kennzahlen|mikrowellekennzahl|mikrowelle-kennzahl|mikrowelle\s+kennzahlen|mikrowellekennzahlen|mikrowelle-kennzahlen|kaffeemaschinenkennzahl|kaffeemaschinen-kennzahl|kaffeemaschinen\s+kennzahlen|kaffeemaschinenkennzahlen|kaffeemaschinen-kennzahlen|kaffeemaschinekennzahl|kaffeemaschine-kennzahl|kaffeemaschine\s+kennzahlen|kaffeemaschinekennzahlen|kaffeemaschine-kennzahlen|staubsaugerkennzahl|staubsauger-kennzahl|staubsauger\s+kennzahlen|staubsaugerkennzahlen|staubsauger-kennzahlen|bügeleisenkennzahl|bügeleisen-kennzahl|bügeleisen\s+kennzahlen|bügeleisenkennzahlen|bügeleisen-kennzahlen|toasterkennzahl|toaster-kennzahl|toaster\s+kennzahlen|toasterkennzahlen|toaster-kennzahlen|wasserkocherkennzahl|wasserkocher-kennzahl|wasserkocher\s+kennzahlen|wasserkocherkennzahlen|wasserkocher-kennzahlen|gefrierschränkekennzahl|gefrierschränke-kennzahl|gefrierschränke\s+kennzahlen|gefrierschränkekennzahlen|gefrierschränke-kennzahlen|kühlschränkekennzahl|kühlschränke-kennzahl|kühlschränke\s+kennzahlen|kühlschränkekennzahlen|kühlschränke-kennzahlen|gefrierschrankkennzahl|gefrierschrank-kennzahl|gefrierschrank\s+kennzahlen|gefrierschrankkennzahlen|gefrierschrank-kennzahlen|kühlschrankkennzahl|kühlschrank-kennzahl|kühlschrank\s+kennzahlen|kühlschrankkennzahlen|kühlschrank-kennzahlen)(\s*[:=]\s*)["']?[^\s"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R94: appliance kennnummer spaced/joined/
    // hyphenated and kennnummern plural labels
    // (spülmaschine/waschmaschine/trockner/herd/
    // backofen/geschirrspüler/mikrowelle/
    // kaffeemaschine/staubsauger/bügeleisen/toaster/
    // wasserkocher, gefrierschränke/kühlschränke/
    // gefrierschrank/kühlschrank) leaked whole
    // (kennzahl held). Colon/equals only.
    [/(^|[\s,;])(spülmaschine\s+kennnummer|spülmaschinekennnummer|spülmaschine-kennnummer|spülmaschine\s+kennnummern|spülmaschinekennnummern|spülmaschine-kennnummern|spülmaschinen\s+kennnummer|spülmaschinenkennnummer|spülmaschinen-kennnummer|spülmaschinen\s+kennnummern|spülmaschinenkennnummern|spülmaschinen-kennnummern|waschmaschine\s+kennnummer|waschmaschinekennnummer|waschmaschine-kennnummer|waschmaschine\s+kennnummern|waschmaschinekennnummern|waschmaschine-kennnummern|waschmaschinen\s+kennnummer|waschmaschinenkennnummer|waschmaschinen-kennnummer|waschmaschinen\s+kennnummern|waschmaschinenkennnummern|waschmaschinen-kennnummern|trockner\s+kennnummer|trocknerkennnummer|trockner-kennnummer|trockner\s+kennnummern|trocknerkennnummern|trockner-kennnummern|herd\s+kennnummer|herdkennnummer|herd-kennnummer|herd\s+kennnummern|herdkennnummern|herd-kennnummern|backofen\s+kennnummer|backofenkennnummer|backofen-kennnummer|backofen\s+kennnummern|backofenkennnummern|backofen-kennnummern|geschirrspüler\s+kennnummer|geschirrspülerkennnummer|geschirrspüler-kennnummer|geschirrspüler\s+kennnummern|geschirrspülerkennnummern|geschirrspüler-kennnummern|mikrowelle\s+kennnummer|mikrowellekennnummer|mikrowelle-kennnummer|mikrowelle\s+kennnummern|mikrowellekennnummern|mikrowelle-kennnummern|kaffeemaschine\s+kennnummer|kaffeemaschinekennnummer|kaffeemaschine-kennnummer|kaffeemaschine\s+kennnummern|kaffeemaschinekennnummern|kaffeemaschine-kennnummern|kaffeemaschinen\s+kennnummer|kaffeemaschinenkennnummer|kaffeemaschinen-kennnummer|kaffeemaschinen\s+kennnummern|kaffeemaschinenkennnummern|kaffeemaschinen-kennnummern|staubsauger\s+kennnummer|staubsaugerkennnummer|staubsauger-kennnummer|staubsauger\s+kennnummern|staubsaugerkennnummern|staubsauger-kennnummern|bügeleisen\s+kennnummer|bügeleisenkennnummer|bügeleisen-kennnummer|bügeleisen\s+kennnummern|bügeleisenkennnummern|bügeleisen-kennnummern|toaster\s+kennnummer|toasterkennnummer|toaster-kennnummer|toaster\s+kennnummern|toasterkennnummern|toaster-kennnummern|wasserkocher\s+kennnummer|wasserkocherkennnummer|wasserkocher-kennnummer|wasserkocher\s+kennnummern|wasserkocherkennnummern|wasserkocher-kennnummern|gefrierschränke\s+kennnummer|gefrierschränkekennnummer|gefrierschränke-kennnummer|gefrierschränke\s+kennnummern|gefrierschränkekennnummern|gefrierschränke-kennnummern|kühlschränke\s+kennnummer|kühlschränkekennnummer|kühlschränke-kennnummer|kühlschränke\s+kennnummern|kühlschränkekennnummern|kühlschränke-kennnummern|gefrierschrank\s+kennnummer|gefrierschrankkennnummer|gefrierschrank-kennnummer|gefrierschrank\s+kennnummern|gefrierschrankkennnummern|gefrierschrank-kennnummern|kühlschrank\s+kennnummer|kühlschrankkennnummer|kühlschrank-kennnummer|kühlschrank\s+kennnummern|kühlschrankkennnummern|kühlschrank-kennnummern)(\s*[:=]\s*)["']?[^\s"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R95: appliance kennung spaced/joined/
    // hyphenated and kennungen plural labels
    // (spülmaschine/waschmaschine/trockner/herd/
    // backofen/geschirrspüler/mikrowelle/
    // kaffeemaschine/staubsauger/bügeleisen/toaster/
    // wasserkocher, gefrierschränke/kühlschränke/
    // gefrierschrank/kühlschrank) leaked whole
    // (kennnummer held). Colon/equals only.
    [/(^|[\s,;])((?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?kennung(?:en)?)(\s*[:=]\s*)["']?[^\s"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R96: appliance seriennummer spaced/joined/
    // hyphenated and seriennummern plural labels
    // (spülmaschine/waschmaschine/trockner/herd/
    // backofen/geschirrspüler/mikrowelle/
    // kaffeemaschine/staubsauger/bügeleisen/toaster/
    // wasserkocher, gefrierschränke/kühlschränke/
    // gefrierschrank/kühlschrank) leaked whole
    // (kennung held). Colon/equals only.
    [/(^|[\s,;])((?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?seriennummer(?:n)?)(\s*[:=]\s*)["']?[^\s"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R97: appliance typennummer spaced/joined/
    // hyphenated and typennummern plural labels
    // (spülmaschine/waschmaschine/trockner/herd/
    // backofen/geschirrspüler/mikrowelle/
    // kaffeemaschine/staubsauger/bügeleisen/
    // toaster/wasserkocher, gefrierschränke/
    // kühlschränke/gefrierschrank/kühlschrank)
    // leaked whole (seriennummer held).
    // Colon/equals only.
    [/(^|[\s,;])((?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?typennummer(?:n)?)(\s*[:=]\s*)["']?[^\s"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R98: appliance modellnummer spaced/joined/
    // hyphenated and modellnummern plural labels
    // (spülmaschine/waschmaschine/trockner/herd/
    // backofen/geschirrspüler/mikrowelle/
    // kaffeemaschine/staubsauger/bügeleisen/
    // toaster/wasserkocher, gefrierschränke/
    // kühlschränke/gefrierschrank/kühlschrank)
    // leaked whole (typennummer held).
    // Colon/equals only.
    [/(^|[\s,;])((?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?modellnummer(?:n)?)(\s*[:=]\s*)["']?[^\s"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R99: appliance gerätenummer spaced/joined/
    // hyphenated and gerätenummern plural labels
    // (spülmaschine/waschmaschine/trockner/herd/
    // backofen/geschirrspüler/mikrowelle/
    // kaffeemaschine/staubsauger/bügeleisen/
    // toaster/wasserkocher, gefrierschränke/
    // kühlschränke/gefrierschrank/kühlschrank)
    // leaked whole (modellnummer held).
    // Colon/equals only.
    [/(^|[\s,;])((?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?gerätenummer(?:n)?)(\s*[:=]\s*)["']?[^\s"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R100: appliance artikelnummer spaced/joined/
    // hyphenated and artikelnummern plural labels
    // (spülmaschine/waschmaschine/trockner/herd/
    // backofen/geschirrspüler/mikrowelle/
    // kaffeemaschine/staubsauger/bügeleisen/toaster/
    // wasserkocher, gefrierschränke/kühlschränke/
    // gefrierschrank/kühlschrank) leaked whole
    // (gerätenummer held). Colon/equals only.
    [/(^|[\s,;])((?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?artikelnummer(?:n)?)(\s*[:=]\s*)["']?[^\s"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R101: appliance produktnummer spaced/joined/
    // hyphenated and produktnummern plural labels
    // (spülmaschine/waschmaschine/trockner/herd/
    // backofen/geschirrspüler/mikrowelle/
    // kaffeemaschine/staubsauger/bügeleisen/toaster/
    // wasserkocher, gefrierschränke/kühlschränke/
    // gefrierschrank/kühlschrank) leaked whole
    // (artikelnummer held). Colon/equals only.
    [/(^|[\s,;])((?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?produktnummer(?:n)?)(\s*[:=]\s*)["']?[^\s"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R102: appliance liefernummer spaced/joined/
    // hyphenated and liefernummern plural labels
    // (spülmaschine/waschmaschine/trockner/herd/
    // backofen/geschirrspüler/mikrowelle/
    // kaffeemaschine/staubsauger/bügeleisen/toaster/
    // wasserkocher, gefrierschränke/kühlschränke/
    // gefrierschrank/kühlschrank) leaked whole
    // (produktnummer held). Colon/equals only.
    [/(^|[\s,;])((?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?liefernummer(?:n)?)(\s*[:=]\s*)["']?[^\s"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R103: appliance auftragsnummer spaced/joined/
    // hyphenated and auftragsnummern plural labels
    // (spülmaschine/waschmaschine/trockner/herd/
    // backofen/geschirrspüler/mikrowelle/
    // kaffeemaschine/staubsauger/bügeleisen/toaster/
    // wasserkocher, gefrierschränke/kühlschränke/
    // gefrierschrank/kühlschrank) leaked whole
    // (liefernummer held). Colon/equals only.
    [/(^|[\s,;])((?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?auftragsnummer(?:n)?)(\s*[:=]\s*)["']?[^\s"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R104: appliance versandnummer spaced/joined/
    // hyphenated and versandnummern plural labels
    // (spülmaschine/waschmaschine/trockner/herd/
    // backofen/geschirrspüler/mikrowelle/
    // kaffeemaschine/staubsauger/bügeleisen/toaster/
    // wasserkocher, gefrierschränke/kühlschränke/
    // gefrierschrank/kühlschrank) leaked whole
    // (auftragsnummer held). Colon/equals only.
    [/(^|[\s,;])((?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?versandnummer(?:n)?)(\s*[:=]\s*)["']?[^\s"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R105: appliance sendungsnummer spaced/joined/
    // hyphenated and sendungsnummern plural labels
    // (spülmaschine/waschmaschine/trockner/herd/
    // backofen/geschirrspüler/mikrowelle/
    // kaffeemaschine/staubsauger/bügeleisen/toaster/
    // wasserkocher, gefrierschränke/kühlschränke/
    // gefrierschrank/kühlschrank) leaked whole
    // (versandnummer held). Colon/equals only.
    [/(^|[\s,;])((?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?sendungsnummer(?:n)?)(\s*[:=]\s*)["']?[^\s"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R106: appliance paketnummer spaced/joined/
    // hyphenated and paketnummern plural labels
    // (spülmaschine/waschmaschine/trockner/herd/
    // backofen/geschirrspüler/mikrowelle/
    // kaffeemaschine/staubsauger/bügeleisen/toaster/
    // wasserkocher, gefrierschränke/kühlschränke/
    // gefrierschrank/kühlschrank) leaked whole
    // (sendungsnummer held). Colon/equals only.
    [/(^|[\s,;])((?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?paketnummer(?:n)?)(\s*[:=]\s*)["']?[^\s"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R107: appliance lieferungsnummer spaced/
    // joined/hyphenated and lieferungsnummern plural
    // labels leaked whole (paketnummer held).
    // Colon/equals only.
    [/(^|[\s,;])((?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?lieferungsnummer(?:n)?)(\s*[:=]\s*)["']?[^\s"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R108: appliance vertragsnummer spaced/joined/
    // hyphenated and vertragsnummern plural labels
    // leaked whole (lieferungsnummer held).
    // Colon/equals only.
    [/(^|[\s,;])((?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?vertragsnummer(?:n)?)(\s*[:=]\s*)["']?[^\s"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R109: appliance kundennummer joined/
    // hyphenated and kundennummern plural labels
    // leaked whole (spaced kundennummer held).
    // Colon/equals only.
    [/(^|[\s,;])((?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?kundennummer(?:n)?)(\s*[:=]\s*)["']?[^\s"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R110: appliance mitgliedsnummer joined/
    // hyphenated and mitgliedsnummern plural labels
    // leaked whole (spaced mitgliedsnummer held).
    // Colon/equals only.
    [/(^|[\s,;])((?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?mitgliedsnummer(?:n)?)(\s*[:=]\s*)["']?[^\s"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R111: appliance abonnentennummer joined/
    // hyphenated and abonnentennummern plural labels
    // leaked whole (spaced abonnentennummer held).
    // Colon/equals only.
    [/(^|[\s,;])((?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?abonnentennummer(?:n)?)(\s*[:=]\s*)["']?[^\s"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R112: appliance lesernummer spaced/joined/
    // hyphenated and lesernummern plural labels
    // leaked whole (abonnentennummer held).
    // Colon/equals only.
    [/(^|[\s,;])((?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?lesernummer(?:n)?)(\s*[:=]\s*)["']?[^\s"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R113: appliance teilnehmernummer spaced/joined/
    // hyphenated and teilnehmernummern plural labels
    // leaked whole (lesernummer held).
    // Colon/equals only.
    [/(^|[\s,;])((?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?teilnehmernummer(?:n)?)(\s*[:=]\s*)[\"']?[^\s\"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R114: appliance besuchernummer spaced/joined/
    // hyphenated and besuchernummern plural labels
    // leaked whole (teilnehmernummer held).
    // Colon/equals only.
    [/(^|[\s,;])((?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?besuchernummer(?:n)?)(\s*[:=]\s*)[\"']?[^\s\"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R115: appliance gastnummer spaced/joined/
    // hyphenated and gastnummern plural labels leaked
    // whole (besuchernummer held). Colon/equals only.
    [/(^|[\s,;])((?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?gastnummer(?:n)?)(\s*[:=]\s*)[\"']?[^\s\"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R116: appliance kundenkartennummer compound
    // spaced/joined/hyphenated, kundenkarte(n) nummer
    // spaced/hyphenated and kundenkartennummern plural
    // labels leaked whole (gastnummer held).
    // Colon/equals only.
    [/(^|[\s,;])((?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?kundenkarten?(?:\s+|-)?nummer(?:n)?)(\s*[:=]\s*)[\"']?[^\s\"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R117: appliance bonuskartennummer compound
    // spaced/joined/hyphenated, bonuskarte(n) nummer
    // spaced/hyphenated and bonuskartennummern plural
    // labels leaked whole (kundenkartennummer held).
    // Colon/equals only.
    [/(^|[\s,;])((?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?bonuskarten?(?:\s+|-)?nummer(?:n)?)(\s*[:=]\s*)[\"']?[^\s\"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R118: appliance treuekartennummer compound
    // spaced/joined/hyphenated, treuekarte(n) nummer
    // spaced/hyphenated and treuekartennummern plural
    // labels leaked whole (bonuskartennummer held).
    // Colon/equals only.
    [/(^|[\s,;])((?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?treuekarten?(?:\s+|-)?nummer(?:n)?)(\s*[:=]\s*)[\"']?[^\s\"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R119: appliance sammelkartennummer compound
    // spaced/joined/hyphenated, sammelkarte(n) nummer
    // spaced/hyphenated and sammelkartennummern plural
    // labels leaked whole (treuekartennummer held).
    // Colon/equals only.
    [/(^|[\s,;])((?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?sammelkarten?(?:\s+|-)?nummer(?:n)?)(\s*[:=]\s*)[\"']?[^\s\"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R120: appliance punktekartennummer compound
    // spaced/joined/hyphenated, punktekarte(n) nummer
    // spaced/hyphenated and punktekartennummern
    // plural labels leaked whole
    // (sammelkartennummer held). Colon/equals only.
    [/(^|[\s,;])((?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?punktekarten?(?:\s+|-)?nummer(?:n)?)(\s*[:=]\s*)[\"']?[^\s\"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R121: appliance rabattkartennummer compound
    // spaced/joined/hyphenated, rabattkarte(n) nummer
    // spaced/hyphenated and rabattkartennummern
    // plural labels leaked whole
    // (punktekartennummer held). Colon/equals only.
    [/(^|[\s,;])((?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?rabattkarten?(?:\s+|-)?nummer(?:n)?)(\s*[:=]\s*)[\"']?[^\s\"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R122: appliance vorteilskartennummer compound
    // spaced/joined/hyphenated, vorteilskarte(n) nummer
    // spaced/hyphenated and vorteilskartennummern
    // plural labels leaked whole
    // (rabattkartennummer held). Colon/equals only.
    [/(^|[\s,;])((?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?vorteilskarten?(?:\s+|-)?nummer(?:n)?)(\s*[:=]\s*)[\"']?[^\s\"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R123: appliance geschenkkartennummer compound
    // spaced/joined/hyphenated, geschenkkarte(n) nummer
    // spaced/hyphenated and geschenkkartennummern
    // plural labels leaked whole
    // (vorteilskartennummer held). Colon/equals only.
    [/(^|[\s,;])((?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?geschenkkarten?(?:\s+|-)?nummer(?:n)?)(\s*[:=]\s*)[\"']?[^\s\"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R124: appliance mitgliedskartennummer compound
    // spaced/joined/hyphenated, mitgliedskarte(n) nummer
    // spaced/hyphenated and mitgliedskartennummern
    // plural labels leaked whole
    // (geschenkkartennummer held). Colon/equals only.
    [/(^|[\s,;])((?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?mitgliedskarten?(?:\s+|-)?nummer(?:n)?)(\s*[:=]\s*)[\"']?[^\s\"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R125: appliance prämienkartennummer compound
    // spaced/joined/hyphenated, prämienkarte(n) nummer
    // spaced/hyphenated and prämienkartennummern
    // plural labels leaked whole
    // (mitgliedskartennummer held). Colon/equals only.
    [/(^|[\s,;])((?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?prämienkarten?(?:\s+|-)?nummer(?:n)?)(\s*[:=]\s*)[\"']?[^\s\"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R126: appliance aktionskartennummer compound
    // spaced/joined/hyphenated, aktionskarte(n) nummer
    // spaced/hyphenated and aktionskartennummern
    // plural labels leaked whole
    // (prämienkartennummer held). Colon/equals only.
    [/(^|[\s,;])((?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?aktionskarten?(?:\s+|-)?nummer(?:n)?)(\s*[:=]\s*)[\"']?[^\s\"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R127: appliance stempelkartennummer compound
    // spaced/joined/hyphenated, stempelkarte(n) nummer
    // spaced/hyphenated and stempelkartennummern
    // plural labels leaked whole
    // (aktionskartennummer held). Colon/equals only.
    [/(^|[\s,;])((?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?stempelkarten?(?:\s+|-)?nummer(?:n)?)(\s*[:=]\s*)[\"']?[^\s\"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R128: appliance gutscheinkartennummer compound
    // spaced/joined/hyphenated, gutscheinkarte(n) nummer
    // spaced/hyphenated and gutscheinkartennummern
    // plural labels leaked whole
    // (stempelkartennummer held). Colon/equals only.
    [/(^|[\s,;])((?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?gutscheinkarten?(?:\s+|-)?nummer(?:n)?)(\s*[:=]\s*)[\"']?[^\s\"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R129: appliance servicekartennummer compound
    // spaced/joined/hyphenated, servicekarte(n) nummer
    // spaced/hyphenated and servicekartennummern
    // plural labels leaked whole
    // (gutscheinkartennummer held). Colon/equals only.
    [/(^|[\s,;])((?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?servicekarten?(?:\s+|-)?nummer(?:n)?)(\s*[:=]\s*)[\"']?[^\s\"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R130: appliance garantiekartennummer
    // compound spaced/joined/hyphenated,
    // garantiekarte(n) nummer spaced/hyphenated
    // and garantiekartennummern plural labels
    // leaked whole (servicekartennummer held).
    // Colon/equals only.
    [/(^|[\s,;])((?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?garantiekarten?(?:\s+|-)?nummer(?:n)?)(\s*[:=]\s*)[\"']?[^\s\"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R131: appliance versicherungskartennummer
    // compound spaced/joined/hyphenated,
    // versicherungskarte(n) nummer spaced/hyphenated
    // and versicherungskartennummern plural labels
    // leaked whole (garantiekartennummer held).
    // Colon/equals only.
    [/(^|[\s,;])((?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?versicherungskarten?(?:\s+|-)?nummer(?:n)?)(\s*[:=]\s*)[\"']?[^\s\"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R132: appliance gesundheitskartennummer
    // compound spaced/joined/hyphenated,
    // gesundheitskarte(n) nummer spaced/hyphenated
    // and gesundheitskartennummern plural labels
    // leaked whole (versicherungskartennummer held).
    // Colon/equals only.
    [/(^|[\s,;])((?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?gesundheitskarten?(?:\s+|-)?nummer(?:n)?)(\s*[:=]\s*)[\"']?[^\s\"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R133: appliance krankenkassenkartennummer
    // compound spaced/joined/hyphenated,
    // krankenkassenkarte(n) nummer spaced/hyphenated
    // and krankenkassenkartennummern plural labels
    // leaked whole (gesundheitskartennummer held).
    // Colon/equals only.
    [/(^|[\s,;])((?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?krankenkassenkarten?(?:\s+|-)?nummer(?:n)?)(\s*[:=]\s*)[\"']?[^\s\"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R134: appliance pflegekassenkartennummer
    // compound spaced/joined/hyphenated,
    // pflegekassenkarte(n) nummer spaced/hyphenated
    // and pflegekassenkartennummern plural labels
    // leaked whole (krankenkassenkartennummer held).
    // Colon/equals only.
    [/(^|[\s,;])((?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?pflegekassenkarten?(?:\s+|-)?nummer(?:n)?)(\s*[:=]\s*)[\"']?[^\s\"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R135: appliance rentenkassenkartennummer
    // compound spaced/joined/hyphenated,
    // rentenkassenkarte(n) nummer spaced/hyphenated
    // and rentenkassenkartennummern plural labels
    // leaked whole (pflegekassenkartennummer held).
    // Colon/equals only.
    [/(^|[\s,;])((?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?rentenkassenkarten?(?:\s+|-)?nummer(?:n)?)(\s*[:=]\s*)[\"']?[^\s\"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R136: appliance familienkassenkartennummer
    // compound spaced/joined/hyphenated,
    // familienkassenkarte(n) nummer spaced/
    // hyphenated and familienkassenkartennummern
    // plural labels leaked whole
    // (rentenkassenkartennummer held).
    // Colon/equals only.
    [/(^|[\s,;])((?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?familienkassenkarten?(?:\s+|-)?nummer(?:n)?)(\s*[:=]\s*)[\"']?[^\s\"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R137: appliance kinderkassenkartennummer
    // compound spaced/joined/hyphenated,
    // kinderkassenkarte(n) nummer spaced/
    // hyphenated, kinderkassenkartennummern
    // plural and bare kinderkassenkartennummer
    // labels leaked whole
    // (familienkassenkartennummer held).
    // Colon/equals only.
    [/(^|[\s,;])((?:(?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?)?kinderkassenkarten?(?:\s+|-)?nummer(?:n)?)(\s*[:=]\s*)[\"']?[^\s\"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R138: appliance jugendkassenkartennummer
    // compound spaced/joined/hyphenated,
    // jugendkassenkarte(n) nummer spaced/
    // hyphenated, jugendkassenkartennummern
    // plural and bare jugendkassenkartennummer
    // labels leaked whole
    // (kinderkassenkartennummer held).
    // Colon/equals only.
    [/(^|[\s,;])((?:(?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?)?jugendkassenkarten?(?:\s+|-)?nummer(?:n)?)(\s*[:=]\s*)[\"']?[^\s\"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R139: appliance seniorenkassenkartennummer
    // compound spaced/joined/hyphenated,
    // seniorenkassenkarte(n) nummer spaced/
    // hyphenated, seniorenkassenkartennummern
    // plural and bare seniorenkassenkartennummer
    // labels leaked whole
    // (jugendkassenkartennummer held).
    // Colon/equals only.
    [/(^|[\s,;])((?:(?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?)?seniorenkassenkarten?(?:\s+|-)?nummer(?:n)?)(\s*[:=]\s*)[\"']?[^\s\"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R140: appliance rentnerkassenkartennummer
    // compound spaced/joined/hyphenated,
    // rentnerkassenkarte(n) nummer spaced/
    // hyphenated, rentnerkassenkartennummern
    // plural and bare rentnerkassenkartennummer
    // labels leaked whole
    // (seniorenkassenkartennummer held).
    // Colon/equals only.
    [/(^|[\s,;])((?:(?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?)?rentnerkassenkarten?(?:\s+|-)?nummer(?:n)?)(\s*[:=]\s*)[\"']?[^\s\"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R141: appliance arbeitslosen-/
    // studentenkassenkartennummer compound spaced/
    // joined/hyphenated, ...karte(n) nummer spaced/
    // hyphenated, ...nummern plural and bare labels
    // leaked whole (rentnerkassenkartennummer held).
    // Colon/equals only.
    [/(^|[\s,;])((?:(?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?)?(?:arbeitslosen|studenten)kassenkarten?(?:\s+|-)?nummer(?:n)?)(\s*[:=]\s*)["']?[^\s"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R142: appliance eltern-/witwenkassenkarten-
    // nummer compound spaced/joined/hyphenated,
    // ...karte(n) nummer spaced/hyphenated,
    // ...nummern plural and bare labels leaked whole
    // (arbeitslosenkassenkartennummer held).
    // Colon/equals only.
    [/(^|[\s,;])((?:(?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?)?(?:eltern|witwen)kassenkarten?(?:\s+|-)?nummer(?:n)?)(\s*[:=]\s*)["']?[^\s"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R143: appliance waisenkassenkarten-
    // nummer compound spaced/joined/hyphenated,
    // ...karte(n) nummer spaced/hyphenated,
    // ...nummern plural and bare labels leaked whole
    // (witwenkassenkartennummer held).
    // Colon/equals only.
    [/(^|[\s,;])((?:(?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?)?(?:waisen)kassenkarten?(?:\s+|-)?nummer(?:n)?)(\s*[:=]\s*)["']?[^\s"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R144: appliance invalidenkassenkarten-
    // nummer compound spaced/joined/hyphenated,
    // ...karte(n) nummer spaced/hyphenated,
    // ...nummern plural and bare labels leaked whole
    // (waisenkassenkartennummer held).
    // Colon/equals only.
    [/(^|[\s,;])((?:(?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?)?(?:invaliden)kassenkarten?(?:\s+|-)?nummer(?:n)?)(\s*[:=]\s*)["']?[^\s"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R145: appliance alters-/berufskassenkarten-
    // nummer compound spaced/joined/hyphenated,
    // ...karte(n) nummer spaced/hyphenated,
    // ...nummern plural and bare labels leaked whole
    // (invalidenkassenkartennummer held).
    // Colon/equals only.
    [/(^|[\s,;])((?:(?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?)?(?:alters|berufs)kassenkarten?(?:\s+|-)?nummer(?:n)?)(\s*[:=]\s*)["']?[^\s"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R164: appliance oberstudiendirektorin-
    // kassenkartennummer compound + bare labels
    // leaked whole (schuldirektorin- held).
    // R23R163: appliance schuldirektorin-/
    // oberstudiendirektor-kassenkartennummer
    // compound + bare labels leaked whole
    // (studiendirektorin-/schuldirektor- held).
    // R23R162: appliance studiendirektorin-/
    // schuldirektor-kassenkartennummer compound +
    // bare labels leaked whole (schulrektorin-/
    // studiendirektor- held).
    // R23R161: appliance schulrektorin-/
    // studiendirektor-kassenkartennummer compound +
    // bare labels leaked whole (direktorin-/
    // schulrektor- held).
    // R23R160: appliance direktorin-/
    // schulrektor-kassenkartennummer compound +
    // bare labels leaked whole (schulleiter-/
    // direktor- held).
    // R23R159: appliance schulleiter-/
    // direktor-kassenkartennummer compound +
    // bare labels leaked whole (oberrektorin-/
    // schulleiterin- held).
    // R23R158: appliance oberrektorin-/
    // schulleiterin-kassenkartennummer compound +
    // bare labels leaked whole (rektorin- held).
    // R23R157: appliance rektorin-/prorektorin-
    // kassenkartennummer compound + bare labels
    // leaked whole (oberrektor-/konrektorin- held).
    // R23R156: appliance oberrektor-/konrektorin-
    // kassenkartennummer compound + bare labels
    // leaked whole (vizekonrektor- held).
    // R23R155: appliance vizekonrektor-
    // kassenkartennummer compound + bare labels
    // leaked whole (konrektor- held).
    // R23R154: appliance konrektor-
    // kassenkartennummer compound + bare labels
    // leaked whole (prorektor- held).
    // R23R153: appliance prorektor-
    // kassenkartennummer compound + bare labels
    // leaked whole (rektor- held).
    // R23R152: appliance rektor-
    // kassenkartennummer compound + bare labels
    // leaked whole (lehrer- held).
    // R23R151: appliance lehrer-
    // kassenkartennummer compound + bare labels
    // leaked whole (schüler- held).
    // R23R150: appliance schüler-
    // kassenkartennummer compound + bare labels
    // leaked whole (arbeiter- held).
    // R23R149: appliance arbeiter-/angestellten-
    // kassenkartennummer compound + bare labels
    // leaked whole (selbständigen- held).
    // R23R148: appliance selbständigen-/freiberufler-/
    // handwerkerkassenkartennummer compound + bare
    // labels leaked whole (mutterschafts- held).
    // R23R147: appliance mutterschafts-/vaterschafts-/
    // beamtenkassenkartennummer compound + karte(n)
    // nummer/nummern/bare leaked (unfall-/sozial- held).
    // R23R146: appliance unfall-/sozial-/
    // gesundheitskassenkartennummer compound
    // spaced/joined/hyphenated, ...karte(n) nummer
    // spaced/hyphenated, ...nummern plural and bare
    // labels leaked whole (alters-/berufs- held).
    // Colon/equals only.
    [/(^|[\s,;])((?:(?:spülmaschinen?|waschmaschinen?|trockner|herd|backofen|geschirrspüler|mikrowelle|kaffeemaschinen?|staubsauger|bügeleisen|toaster|wasserkocher|gefrierschränke|kühlschränke|gefrierschrank|kühlschrank)(?:\s+|-)?)?(?:unfall|sozial|gesundheits|mutterschafts|vaterschafts|beamten|selbstst(?:ä|ae)ndigen|selbst(?:ä|ae)ndigen|freiberufler|handwerker|arbeiter|angestellten|schüler|lehrer|schulleiter|oberstudiendirektorin|schuldirektorin|oberstudiendirektor|studiendirektorin|schuldirektor|schulrektorin|studiendirektor|direktorin|schulrektor|direktor|oberrektorin|schulleiterin|prorektorin|rektorin|oberrektor|konrektorin|vizekonrektor|konrektor|prorektor|rektor)kassenkarten?(?:\s+|-)?nummer(?:n)?)(\s*[:=]\s*)["']?[^\s"',}]+/gi, '$1$2$3[token-redacted]'],
    // R23R19: "password is X\" (no colon/equals) leaked in English,
    // Arabic (هي/هو) and German (ist). Descriptive/status values
    // (required/expired/…) stay.
    [/\b(password|passwd|passcode|passphrase|pwd|otp|pin|totp|secret|token|api[-_ ]?key|access[-_ ]?code|verification[-_ ]?code|one[-_ ]?time[-_ ]?code)(\s+is\s+)("[^"]*"|'[^']*'|[^\s"',}]+)/gi, (m, label, sep, value) => /^(required|expired|invalid|missing|correct|incorrect|wrong|empty|set|changed|reset|the|a|an|not|now|still|already|being|used|stored|saved|hashed|encrypted)$/i
        .test(String(value).replace(/^["']|["'.,]$/g, '')) ? m : `${label}${sep}[token-redacted]`],
    [/(كود\s+التحقق\s+من\s+الهوية|كلمة\s+(?:السر|المرور)|الرقم\s+السري|كود\s+التحقق|رمز\s+التحقق|كود\s+الدخول|رمز\s+الدخول|الباسوورد|الباسورد|باسورد)(\s+(?:هي|هو)\s+)("[^"]*"|'[^']*'|[^\s"',}]+)/g, '$1$2[token-redacted]'],
    [/\b(passwort|kennwort)(\s+(?:ist|lautet)\s+)("[^"]*"|'[^']*'|[^\s"',}]+)/gi, (m, label, sep, value) => /^(erforderlich|falsch|abgelaufen|ungueltig|ungültig|leer|gesetzt)$/i
        .test(String(value).replace(/^["']|["'.,]$/g, '')) ? m : `${label}${sep}[token-redacted]`],
    // R23R23: qualified/possessive label forms leaked whole —
    // Egyptian الباسورد بتاعي / كلمة السر بتاعتي, German compounds
    // and qualifiers (Zoom-Passwort:, Passwort für Zoom:,
    // Meeting-Kennwort:) and English 'password for zoom is'.
    [/(كود\s+التحقق\s+من\s+الهوية|كلمة\s+(?:السر|المرور)|الرقم\s+السري|كود\s+التحقق|رمز\s+التحقق|كود\s+الدخول|رمز\s+الدخول|الباسوورد|الباسورد|باسورد)(\s+(?:بتاعي|بتاعتي|بتاعه|بتاعها|بتاعنا)\s+)("[^"]*"|'[^']*'|[^\s"',}]+)/g, '$1$2[token-redacted]'],
    [/\b([A-Za-z]+[-_])?(passwort|kennwort)(\s+(?:für|fuer)\s+[A-Za-z]+)?(\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s"',}]+)/gi, '$1$2$3$4[token-redacted]'],
    [/\b(password|passwd|passcode|passphrase|pwd)(\s+for\s+[A-Za-z]+\s+is\s+)("[^"]*"|'[^']*'|[^\s"',}]+)/gi, '$1$2[token-redacted]'],
    // R23R31: qualifier/is-eaten labels — كلمة سر الحصة ate الحصة
    // as the value, username/PIN code/reset password ate is/link,
    // Kennwort für meinen Zoom-Account / password for my account
    // ate the qualifier — and بيانات الدخول/الحساب, اسم المستخدم,
    // محفظتي, رابط تسجيل الدخول/إعادة تعيين/خاص/سري/الدعوة,
    // magic/private/secret link, رمز دخول الحصة, الرقم السري
    // للحساب, /secret/ + /reset-password/ token paths and bare
    // pypi-/vercel_ keys leaked whole. Descriptive values stay.
    // R23R32: join code / host key / swift-BIC labels and Arabic
    // كود الانضمام / كلمة مرور الزوم (الزوم eaten as the value)
    // leaked whole. Descriptive values stay.
    [/\b(join\s+code|host\s+key|swift|bic)(\s+(?:is|ist|lautet)\s+|\s*[:=]\s*|\s+)("[^"]*"|'[^']*'|[^\s"',}]+)/gi, (m, label, sep, value) => /^(required|expired|invalid|missing|correct|incorrect|wrong|empty|set|changed|reset|is|was|the|a|an|not|now)$/i
        .test(String(value).replace(/^["']|["'.,]$/g, ''))
        ? m : `${label}${sep}[token-redacted]`],
    [/((?:كود|رمز)\s+الانضمام|كلمة\s+مرور\s+(?:الزوم|الاجتماع|الحصة))(\s*[:=]\s*|\s+)("[^"]*"|'[^']*'|[^\s"',}]+)/g, (m, label, sep, value) => /^(مطلوب|منتهي|غلط|صح|هي|هو)$/.test(String(value))
        ? m : `${label}${sep}[token-redacted]`],
    // R23R33: meeting-number / teams / door / alarm / safe /
    // locker / gate / discount / coupon / referral / gift-card /
    // voucher labels (EN+AR) and instapay-handle leaked whole.
    // Descriptive values stay.
    [/\b(meeting\s+number|teams\s+code|door\s+code|alarm\s+code|safe\s+code|locker\s+code|gate\s+code|discount\s+code|coupon\s+code|referral\s+code|gift\s+card|voucher|instapay\s+handle)(\s+(?:is|ist|lautet)\s+|\s*[:=]\s*|\s+)("[^"]*"|'[^']*'|[^\s"',}]+)/gi, (m, label, sep, value) => /^(required|expired|invalid|missing|correct|incorrect|wrong|empty|set|changed|reset|is|was|the|a|an|not|now)$/i
        .test(String(value).replace(/^["']|["'.,]$/g, ''))
        ? m : `${label}${sep}[token-redacted]`],
    [/(رقم\s+الاجتماع|كود\s+التيمز|كود\s+الباب|كود\s+الخزنة|كود\s+البوابة|كود\s+الخصم)(\s*[:=]\s*|\s+)("[^"]*"|'[^']*'|[^\s"',}]+)/g, (m, label, sep, value) => /^(مطلوب|منتهي|غلط|صح|هي|هو)$/.test(String(value))
        ? m : `${label}${sep}[token-redacted]`],
    // R23R34: exam/quiz/meet code, zoom pmi / personal meeting
    // id and mother-maiden-name labels (EN+AR), bare رقم سري
    // (الرقم السري was known) and رقم الكارت leaked whole.
    // Descriptive values stay.
    [/\b(exam\s+code|quiz\s+code|meet\s+code|zoom\s+pmi|personal\s+meeting\s+id|mother\s+maiden\s+name)(\s+(?:is|ist|lautet)\s+|\s*[:=]\s*|\s+)("[^"]*"|'[^']*'|[^\s"',}]+)/gi, (m, label, sep, value) => /^(required|expired|invalid|missing|correct|incorrect|wrong|empty|set|changed|reset|is|was|the|a|an|not|now)$/i
        .test(String(value).replace(/^["']|["'.,]$/g, ''))
        ? m : `${label}${sep}[token-redacted]`],
    [/(كود\s+الامتحان|كود\s+الكويز|رقم\s+سري|رقم\s+الكارت|اسم\s+الأم\s+قبل\s+الزواج)(\s*[:=]\s*|\s+)("[^"]*"|'[^']*'|[^\s"',}]+)/g, (m, label, sep, value) => /^(مطلوب|منتهي|غلط|صح|هي|هو)$/.test(String(value))
        ? m : `${label}${sep}[token-redacted]`],
    // R23R35: pickup/dismissal/wifi/hotspot code, safe
    // combination, security answer, account number and Arabic
    // كود الاستلام/الخزانة/الواي فاي, رقم الحساب, إجابة سؤال
    // الأمان labels leaked whole. Descriptive values stay.
    [/\b(pickup\s+code|dismissal\s+code|wifi\s+code|hotspot\s+code|safe\s+combination|security\s+answer|account\s+number|intercom\s+code|security\s+question|alarmanlage\s+code|tresorcode|geburtsname\s+der\s+mutter|schlosscode|türcode|aufzugcode|garagencode|netzwerkcode|vorname\s+der\s+mutter|haustürcode|eingangscode|eintrittscode|safe-kombination|tresorkombination|bankkontonummer|kontonummer|iban-nummer|iban|torcode|hoftorcode|schlüsselcode|safecode|steuernummer|sozialversicherungsnummer|krankenversicherungsnummer|führerscheinnummer|geburtsort|erste\s+schule|name\s+des\s+ersten\s+haustiers|mädchenname\s+der\s+mutter|reisepassnummer|ausweisnummer|wlan-schlüssel|gartentorcode|personalausweisnummer|bankleitzahl|lieblingsessen|geburtsdatum|versicherungsnummer|patientennummer|kreditkartennummer|steueridentifikationsnummer|lieblingsfarbe|geheimzahl|geheimcode|pin-code|sicherheitsfrage)(\s+(?:is|ist|lautet)\s+|\s*[:=]\s*|\s+)("[^"]*"|'[^']*'|[^\s"',}]+)/gi, (m, label, sep, value) => /^(required|expired|invalid|missing|correct|incorrect|wrong|empty|set|changed|reset|is|was|the|a|an|not|now)$/i
        .test(String(value).replace(/^["']|["'.,]$/g, ''))
        ? m : `${label}${sep}[token-redacted]`],
    [/(كود\s+الاستلام|كود\s+الخزانة|كود\s+الواي\s+فاي|رقم\s+الحساب(?:\s+(?:البنكي|البنك))?|رقم\s+حساب\s+البنك|إجابة\s+سؤال\s+الأمان|كود\s+الإنذار|رمز\s+الخزنة|رقم\s+الخزنة|كلمة\s+سر\s+الخزنة|اسم\s+عائلة\s+الأم|رقم\s+الإنذار|رمز\s+الإنذار|كود\s+القفل|رقم\s+القفل|كود\s+المصعد|رمز\s+المصعد|كود\s+الجراج|كود\s+الشبكة|رمز\s+الشبكة\s+اللاسلكية|اسم\s+الأم\s+الأول|رمز\s+الباب|رقم\s+بطاقة\s+الهوية|رقم\s+الهوية|رمز\s+الكراج|رمز\s+البوابة|رقم\s+الضريبة|رقم\s+التأمين\s+الاجتماعي|رقم\s+التأمين\s+الصحي|رقم\s+رخصة\s+القيادة|مكان\s+الولادة|محل\s+الميلاد|أول\s+مدرسة|اسم\s+أول\s+حيوان\s+أليف|رمز\s+الحديقة|رقم\s+المحمول\s+السري|أول\s+حيوان\s+أليف|الأكلة\s+المفضلة|تاريخ\s+الميلاد|رقم\s+التأمين|رقم\s+الملف\s+الطبي|رقم\s+التأمينات|اللون\s+المفضل|رقم\s+السر|رقم\s+البطاقة\s+الشخصية|رقم\s+الفيزا)(\s*[:=]\s*|\s+)("[^"]*"|'[^']*'|[^\s"',}]+)/g, (m, label, sep, value) => /^(مطلوب|منتهي|غلط|صح|هي|هو)$/.test(String(value))
        ? m : `${label}${sep}[token-redacted]`],
    [/\bpypi-[A-Za-z0-9_-]{20,}\b/g, '[token-redacted]'],
    [/\bvercel_[A-Za-z0-9_-]{16,}\b/g, '[token-redacted]'],
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}\/(?:secret|reset-password)\/(?=[A-Za-z0-9_-]*\d)[A-Za-z0-9_-]{8,}[^\s"']*/gi, '[link-redacted]'],
    [/(كلمة\s+سر\s+(?:الحصة|حساب\s+الزوم|الدرس|الفصل|المحاضرة)|باسورد\s+(?:الحصة|الدرس|الفصل)|بيانات\s+(?:الدخول|الحساب)|اسم\s+المستخدم|رقم\s+محفظتي|محفظتي|رابط\s+(?:تسجيل\s+الدخول|إعادة\s+تعيين|خاص|سري|الدعوة|المشاركة)|رمز\s+دخول\s+الحصة|الرقم\s+السري\s+للحساب)(\s*[:=]\s*|\s+)("[^"]*"|'[^']*'|[^\s"',}]+)/g, (m, label, sep, value) => /^(مطلوب|منتهي|غلط|صح|هي|هو)$/.test(String(value))
        ? m : `${label}${sep}[token-redacted]`],
    [/\b(username|user\s+name|benutzername|nutzername|pin\s+code|reset\s+password\s+link|magic\s+link|private\s+link|secret\s+link)(\s+(?:is|ist|lautet)\s+|\s*[:=]\s*|\s+)("[^"]*"|'[^']*'|[^\s"',}]+)/gi, (m, label, sep, value) => /^(required|expired|invalid|missing|correct|incorrect|wrong|empty|set|changed|reset|is|was|the|a|an|not|now|erforderlich|falsch|abgelaufen|ungültig|leer|gesetzt)$/i
        .test(String(value).replace(/^["']|["'.,]$/g, ''))
        ? m : `${label}${sep}[token-redacted]`],
    [/\b(passwort|kennwort)(\s+(?:für|fuer)\s+(?:meinen|meine|meinem|das|den|die|dem)?\s*[A-Za-zÄÖÜäöüß-]+)(\s*[:=]\s*|\s+)("[^"]*"|'[^']*'|[^\s"',}]+)/gi, (m, label, qual, sep, value) => /^(erforderlich|falsch|abgelaufen|ungueltig|ungültig|leer|gesetzt)$/i
        .test(String(value).replace(/^["']|["'.,]$/g, ''))
        ? m : `${label}${qual}${sep}[token-redacted]`],
    [/\b(password|passwd|passcode|passphrase|pwd)(\s+for\s+(?:my|the|your)\s+[A-Za-z]+(?:\s+[A-Za-z]+)?)(\s+(?:is\s+)?|\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s"',}]+)/gi, (m, label, qual, sep, value) => /^(required|expired|invalid|missing|correct|incorrect|wrong|empty|set|changed|reset|is|was)$/i
        .test(String(value).replace(/^["']|["'.,]$/g, ''))
        ? m : `${label}${qual}${sep}[token-redacted]`],
    // R23R26: كلمة سر الاجتماع — must run before the R24 pattern
    // below, which eats الاجتماع as the value and leaks the real one.
    [/(كلمة\s+سر\s+الاجتماع)(\s*[:=]\s*|\s+)("[^"]*"|'[^']*'|[^\s"',}]+)/g, '$1$2[token-redacted]'],
    // R23R30: multi-word qualifiers were eaten as the value and
    // the real secret leaked after it — كلمة سر الواي فاي (الواي
    // eaten), Kennwort für Zoom (für eaten), Passwort des
    // Meetings, رقم حسابي البنكي (البنكي eaten), الرقم القومي
    // بتاعي (possessive eaten). Must run before the R24/R28/R29
    // label patterns below.
    [/(كلمة\s+سر\s+الواي\s+فاي|رمز\s+الواي\s+فاي|كود\s+الواي\s+فاي|باسورد\s+الواي\s+فاي|كلمة\s+سر\s+الوايفاي)(\s*[:=]\s*|\s+)("[^"]*"|'[^']*'|[^\s"',}]+)/g, '$1$2[token-redacted]'],
    [/\b(passwort|kennwort)(\s+(?:für|fuer)(?:\s+(?:das|den|die|dem))?\s+[A-Za-zÄÖÜäöüß-]+|\s+(?:des|der|dem)\s+[A-Za-zÄÖÜäöüß-]+)(\s*[:=]\s*|\s+)("[^"]*"|'[^']*'|[^\s"',}]+)/gi, (m, label, qual, sep, value) => /^(erforderlich|falsch|abgelaufen|ungueltig|ungültig|leer|gesetzt)$/i
        .test(String(value).replace(/^["']|["'.,]$/g, ''))
        ? m : `${label}${qual}${sep}[token-redacted]`],
    [/(رقم\s+حسابي\s+البنكي|حسابي\s+البنكي|رقم\s+الحساب\s+البنكي|رقم\s+الحساب|رقم\s+بطاقتي|الرقم\s+القومي\s+(?:بتاعي|بتاعتي|بتاعه|بتاعها|بتاعنا))(\s*[:=]\s*|\s+)("[^"]*"|'[^']*'|[^\s"',}]+)/g, '$1$2[token-redacted]'],
    // R23R24: الرمز السري / رمز الدخول / كود التأكيد / رمز التأكيد,
    // qualified Arabic labels (باسورد الزوم, كلمة سر الزوم:) and
    // possessive + هي (هي was eaten as the value, leaking the real
    // one) leaked whole.
    [/(الرمز\s+السري|رمز\s+الدخول|كود\s+التأكيد|رمز\s+التأكيد|كلمة\s+سر)(\s+(?:بتاعي|بتاعتي|بتاعه|بتاعها|بتاعنا))?(\s+(?:هي|هو))?((?:\s+[^\s"',}:]+)?\s*[:=]\s*|\s+(?:لل[^\s"',}:]+\s+)?)("[^"]*"|'[^']*'|[^\s"',}]+)/g, '$1$2$3$4[token-redacted]'],
    [/(الباسوورد|الباسورد|باسورد|كلمة\s+(?:السر|المرور))(\s+[^\s"',}:]+){1,3}(\s*[:=]\s*|\s+)("[^"]*"|'[^']*'|[^\s"',}]+)/g, (m, label, _qual, sep, value) => /^(هي|هو)$/.test(String(value)) ? m
        : `${label}${_qual}${sep}[token-redacted]`],
    // R23R24: English/German label + dash (password - X, Passwort — X),
    // bare qualified label (Zoom/wifi password X) and
    // verification/OTP code X leaked whole. Descriptive values stay.
    [/\b(password|passwd|passcode|passphrase|pwd|passwort|kennwort)(\s*[-—–]\s*)("[^"]*"|'[^']*'|[^\s"',}]+)/gi, '$1$2[token-redacted]'],
    [/\b((?:zoom|wifi|wi-fi|meeting|grain)\s+)?(password|passwd|passcode|passphrase)(\s+)("[^"]*"|'[^']*'|[^\s"',}]+)/gi, (m, qual, label, sep, value) => !qual
        ? m
        : /^(required|expired|invalid|missing|correct|incorrect|wrong|empty|set|changed|reset|the|a|an|not|now|still|already|being|used|stored|saved|hashed|encrypted|is)$/i
          .test(String(value).replace(/^["']|["'.,]$/g, ''))
          ? m : `${qual || ''}${label}${sep}[token-redacted]`],
    [/\b(verification|otp|one[- ]?time|access|login|security)\s+code(\s+)("[^"]*"|'[^']*'|[^\s"',}]+)/gi, (m, label, sep, value) => /^(required|expired|invalid|missing|correct|incorrect|wrong|empty|set|changed|reset|is|was)$/i
        .test(String(value).replace(/^["']|["'.,]$/g, ''))
        ? m : `${label} code${sep}[token-redacted]`],
    // R23R25: رمز الزوم / كود الزوم / رمز الدخول للزوم, English
    // Zoom/meeting/room/class code X, 'password for the zoom
    // meeting is X' and German 'Passwort für das Zoom-Meeting:'
    // leaked whole. Descriptive values stay.
    [/(رمز|كود)(\s+(?:الزوم|الدخول\s+للزوم|الاجتماع|الحصة))(\s+(?:بتاعي|بتاعتي|بتاعه|بتاعها|بتاعنا))?(\s*[:=]\s*|\s+)("[^"]*"|'[^']*'|[^\s"',}]+)/g, (m, label, qual, poss, sep, value) => /^(مطلوب|منتهي|غلط|صح)$/.test(String(value))
        ? m : `${label}${qual}${poss || ''}${sep}[token-redacted]`],
    [/\b(zoom|meeting|room|class)\s+code(\s+(?:is\s+)?)("[^"]*"|'[^']*'|[^\s"',}]+)/gi, (m, label, sep, value) => /^(required|expired|invalid|missing|correct|incorrect|wrong|empty|set|changed|reset|is|was)$/i
        .test(String(value).replace(/^["']|["'.,]$/g, ''))
        ? m : `${label} code${sep}[token-redacted]`],
    [/\b(password|passwd|passcode|passphrase|pwd)(\s+for\s+(?:the\s+)?[A-Za-z]+(?:\s+[A-Za-z]+)?\s+is\s+)("[^"]*"|'[^']*'|[^\s"',}]+)/gi, '$1$2[token-redacted]'],
    [/\b(passwort|kennwort)(\s+(?:für|fuer)\s+(?:das\s+|den\s+|die\s+)?[A-Za-z]+(?:-[A-Za-z]+)?)(\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s"',}]+)/gi, '$1$2$3[token-redacted]'],
    // R23R26: كود الدرس / رمز الغرفة / رمز الكلاس, German
    // Zugangscode / Meeting-Code / Zoom-Code / Raumcode, payment
    // destinations (رقم المحفظة / رقم انستاباي / حساب انستاباي /
    // رقم فودافون كاش), كلمة سر الاجتماع (the qualifier was eaten
    // as the value, leaking the real one) and رمز دخول الاجتماع
    // leaked whole. Descriptive values stay.
    [/(رمز|كود)(\s+(?:الدرس|الغرفة|الكلاس|دخول\s+الاجتماع))(\s*[:=]\s*|\s+)("[^"]*"|'[^']*'|[^\s"',}]+)/g, (m, label, qual, sep, value) => /^(مطلوب|منتهي|غلط|صح)$/.test(String(value))
        ? m : `${label}${qual}${sep}[token-redacted]`],
    [/\b(Zugangscode|Meeting-Code|Zoom-Code|Raumcode|Klassencode)(\s*[:=]\s*|\s+)("[^"]*"|'[^']*'|[^\s"',}]+)/gi, (m, label, sep, value) => /^(erforderlich|falsch|abgelaufen|ungueltig|ungültig|leer|gesetzt)$/i
        .test(String(value).replace(/^["']|["'.,]$/g, ''))
        ? m : `${label}${sep}[token-redacted]`],
    [/(رقم\s+(?:المحفظة|انستاباي|إنستاباي|فودافون\s+كاش|أورانج\s+كاش|اتصالات\s+كاش)|حساب\s+(?:انستاباي|إنستاباي))(\s+(?:بتاعي|بتاعتي|بتاعه|بتاعها|بتاعنا))?(\s*[:=]\s*|\s+)("[^"]*"|'[^']*'|[^\s"',}]+)/g, '$1$2$3[token-redacted]'],
    [/(كلمة\s+سر\s+الاجتماع)(\s*[:=]\s*|\s+)("[^"]*"|'[^']*'|[^\s"',}]+)/g, '$1$2[token-redacted]'],
    // R23R26: spaced key labels (secret key is / access key: /
    // private key: / api key is) — the label patterns demanded
    // api[-_]?key with no space.
    [/\b(secret|access|private|api|encryption|signing|master)\s+key(\s+is\s+|\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s"',}]+)/gi, (m, label, sep, value) => /^(required|expired|invalid|missing|correct|incorrect|wrong|empty|set|changed|reset|the|a|an|not|now|still|already|being|used|stored|saved|hashed|encrypted)$/i
        .test(String(value).replace(/^["']|["'.,]$/g, ''))
        ? m : `${label} key${sep}[token-redacted]`],
    // R23R27: كود المحاضرة / كود الفصل / رمز الفصل / كود الطالب,
    // payment/identity destinations (رقم الحساب البنكي / رقم البطاقة /
    // الرقم القومي / رقم جواز السفر), German Zugangslink/
    // Einladungslink/Beitrittslink and English classroom/course/
    // lesson/student/portal/homework/session/group code leaked whole.
    // Descriptive values stay.
    [/(رمز|كود)(\s+(?:المحاضرة|الفصل|الطالب))(\s*[:=]\s*|\s+)("[^"]*"|'[^']*'|[^\s"',}]+)/g, (m, label, qual, sep, value) => /^(مطلوب|منتهي|غلط|صح)$/.test(String(value))
        ? m : `${label}${qual}${sep}[token-redacted]`],
    [/(رقم\s+(?:الحساب\s+البنكي|البطاقة(?:\s+البنكية)?|جواز\s+السفر)|الرقم\s+القومي)(\s*[:=]\s*|\s+)("[^"]*"|'[^']*'|[^\s"',}]+)/g, '$1$2[token-redacted]'],
    [/\b(Zugangslink|Einladungslink|Beitrittslink|classroom\s+code|course\s+code|lesson\s+code|student\s+code|portal\s+code|homework\s+code|session\s+code|group\s+code)(\s*[:=]\s*|\s+)("[^"]*"|'[^']*'|[^\s"',}]+)/gi, (m, label, sep, value) => /^(required|expired|invalid|missing|correct|incorrect|wrong|empty|set|changed|reset|is|was|erforderlich|falsch|abgelaufen|ungültig|leer|gesetzt)$/i
        .test(String(value).replace(/^["']|["'.,]$/g, ''))
        ? m : `${label}${sep}[token-redacted]`],
    // R23R28: bare credential labels with no colon/is (password X,
    // كلمة السر X, Passwort X), spaced token phrases (secret key X,
    // access token X — R26 needed is/colon), Arabic link labels
    // (رابط الاجتماع/الحصة/الدرس/ولي الأمر) and German
    // Einladungscode/Sitzungslink/Besprechungslink leaked whole.
    // Descriptive values stay.
    [/\b(password|passwd|passcode|passphrase|pwd|otp|pin|totp|passwort|kennwort|einladungscode|sitzungslink|besprechungslink)(\s+)("[^"]*"|'[^']*'|[^\s"',}]+)/gi, (m, label, sep, value) => /^(required|expired|invalid|missing|correct|incorrect|wrong|empty|set|changed|reset|is|was|the|a|an|not|now|erforderlich|falsch|abgelaufen|ungültig|leer|gesetzt)$/i
        .test(String(value).replace(/^["']|["'.,]$/g, ''))
        ? m : `${label}${sep}[token-redacted]`],
    [/\b((?:secret|private|api)\s+(?:key|secret)|(?:auth|access|refresh|session)\s+token)(\s+)("[^"]*"|'[^']*'|[^\s"',}]+)/gi, (m, label, sep, value) => /^(required|expired|invalid|missing|correct|incorrect|wrong|empty|set|changed|reset|is|was|the|a|an|not|now)$/i
        .test(String(value).replace(/^["']|["'.,]$/g, ''))
        ? m : `${label}${sep}[token-redacted]`],
    [/(كلمة\s+(?:السر|المرور)|رمز\s+التحقق|كود\s+التحقق|رابط\s+(?:الاجتماع|الحصة|الدرس|ولي\s+الأمر|الزوم|البوابة))(\s+)("[^"]*"|'[^']*'|[^\s"',}]+)/g, (m, label, sep, value) => /^(مطلوب|منتهي|غلط|صح|هي|هو)$/.test(String(value))
        ? m : `${label}${sep}[token-redacted]`],
    // R23R29: Arabic link labels beyond R28 (رابط الواجب/التسجيل/
    // الفيديو/المحاضرة/الفصل/الطالب/المجموعة/الكورس/الشهادة/
    // التقرير), possessive كود/رمز/رقم المحفظة بتاعي (the possessive
    // was eaten as the value), حساب بنكي/رقم حسابي/الآيبان, German
    // Zugangsdaten/Anmeldedaten/Benutzername and English username/
    // login/credentials/pass phrase/recovery phrase/seed phrase/
    // ssh key labels leaked whole. Descriptive values stay.
    [/(رابط\s+(?:الواجب|التسجيل|الفيديو|المحاضرة|الفصل|الطالب|المجموعة|الكورس|الشهادة|التقرير|الدفع|المشاركة))(\s+)("[^"]*"|'[^']*'|[^\s"',}]+)/g, (m, label, sep, value) => /^(مطلوب|منتهي|غلط|صح|هي|هو)$/.test(String(value))
        ? m : `${label}${sep}[token-redacted]`],
    [/((?:كود|رمز)\s+(?:الزوم|الاجتماع|الحصة|الدرس)|رقم\s+المحفظة)(\s+(?:بتاعي|بتاعتي|بتاعه|بتاعها|بتاعنا)\s+)("[^"]*"|'[^']*'|[^\s"',}]+)/g, '$1$2[token-redacted]'],
    [/(حساب\s+بنكي|رقم\s+حسابي|الآيبان|ايبان|آيبان)(\s*[:=]\s*|\s+)("[^"]*"|'[^']*'|[^\s"',}]+)/g, (m, label, sep, value) => /^(مطلوب|منتهي|غلط|صح|هي|هو)$/.test(String(value))
        ? m : `${label}${sep}[token-redacted]`],
    [/\b(Zugangsdaten|Anmeldedaten|Benutzername|Nutzername|username|user\s+name|login|credentials|pass\s+phrase|recovery\s+phrase|seed\s+phrase|ssh\s+key)(\s*[:=]\s*|\s+)("[^"]*"|'[^']*'|[^\s"',}]+)/gi, (m, label, sep, value) => /^(required|expired|invalid|missing|correct|incorrect|wrong|empty|set|changed|reset|is|was|the|a|an|not|now|erforderlich|falsch|abgelaufen|ungültig|leer|gesetzt)$/i
        .test(String(value).replace(/^["']|["'.,]$/g, ''))
        ? m : `${label}${sep}[token-redacted]`],
    // R23R30: parent/teacher/share codes, wallet-account labels,
    // join/meeting/invite link labels, Arabic دخول/انضمام link
    // labels, *_code query params, short /p/ /s/ /go/ token paths,
    // cvv/national-id/passport labels, api.whatsapp.com phone
    // links and Facebook profile-id links leaked whole.
    [/(كود\s+ولي\s+الأمر|رمز\s+ولي\s+الأمر|كود\s+المعلم|رمز\s+المعلم|حساب\s+(?:فودافون|أورانج|اتصالات)\s+كاش|محفظة\s+(?:فودافون|أورانج|اتصالات)|رابط\s+(?:الدخول|الانضمام))(\s*[:=]\s*|\s+)("[^"]*"|'[^']*'|[^\s"',}]+)/g, '$1$2[token-redacted]'],
    [/\b(parent\s+code|teacher\s+code|share\s+code|join\s+link|meeting\s+link|invite\s+link)(\s*[:=]\s*|\s+)("[^"]*"|'[^']*'|[^\s"',}]+)/gi, (m, label, sep, value) => /^(required|expired|invalid|missing|correct|incorrect|wrong|empty|set|changed|reset|is|was)$/i
        .test(String(value).replace(/^["']|["'.,]$/g, ''))
        ? m : `${label}${sep}[token-redacted]`],
    [/([?&](?:share|join|room|class|auth|parent|teacher|guest|entry)[-_]?code=)[^&\s"']+/gi, '$1[token-redacted]'],
    [/(?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}\/(?:p|s|go)\/(?=[A-Za-z0-9_-]*\d)[A-Za-z0-9_-]{8,}[^\s"']*/gi, '[link-redacted]'],
    [/\b(cvv|cvc|national\s+id|passport\s+(?:number|no|num))(\s*[:=]\s*|\s+)("[^"]*"|'[^']*'|[^\s"',}]+)/gi, '$1$2[token-redacted]'],
    [/(?:https?:\/\/)?api\.whatsapp\.com\/[^\s"']*/gi, '[phone-redacted]'],
    [/(?:https?:\/\/)?(?:www\.)?facebook\.com\/profile\.php\?[^\s"']*/gi, '[link-redacted]'],
  ]);
}

/**
 * N41: redact Egyptian phone numbers inside free-text string values, so
 * a number typed into a note / description / answer (a key that does not
 * contain 'phone') cannot leak in full-mode export_backup. wa.me URLs
 * are redacted whole first — their digits would otherwise survive as a
 * bare `wa.me/[redacted]` link. Key-name stripping is unchanged.
 *
 * Review 2026-12-15 P3-40: spaced/dashed spellings (0100 123 4567,
 * +20 100-123-4567, 0020 100 123 4567) and Arabic-Indic digits
 * (٠١٠٠١٢٣٤٥٦٧) survived the old contiguous-digit pattern. Separators
 * (space, dash, dot, parentheses) are now allowed between digit
 * groups, and digit boundaries keep long ids/timestamps that merely
 * contain a phone-shaped substring from being mangled.
 */
function redactPhonesFromText(value: string): string {
  const sep = '[\\s.\\-()/]*'; // R23R7: slash-grouped numbers too
  const digit = '[0-9\\u0660-\\u0669\\u06F0-\\u06F9]';
  const phonePattern = new RegExp(
    // R23R23: country code + trunk zero typed bare without '+'
    // (2001001234567, 20 0100 … — the wa.me spelling) survived; the
    // +-prefixed twin was caught by the international pattern below.
    `(?<![0-9\\u0660-\\u0669\\u06F0-\\u06F9])(?:(?:\\+?(?:20|\\u0662\\u0660|\\u06F2\\u06F0)|(?:0020|\\u0660\\u0660\\u0662\\u0660|\\u06F0\\u06F0\\u06F2\\u06F0))(?:${sep}[0\\u0660\\u06F0])?|[0\\u0660\\u06F0])?${sep}[1\\u0661\\u06F1]${sep}${digit}(?:${sep}${digit}){8}(?![0-9\\u0660-\\u0669\\u06F0-\\u06F9])`,
    'g'
  );
  // R23R22: a zero-width joiner inside a number and fullwidth
  // digits (０１００…) hid it from every pattern below.
  value = value
    .replace(/(?<=[0-9\u0660-\u0669\u06F0-\u06F9\uFF10-\uFF19])[\u200B-\u200D\u2060\uFEFF]+(?=[0-9\u0660-\u0669\u06F0-\u06F9\uFF10-\uFF19])/g, '')
    .replace(/[\uFF10-\uFF19]/g, (d) => String(d.charCodeAt(0) - 0xFF10));
  return value
    .replace(/(?:https?:\/\/)?wa\.me\/[^\s"']+/gi, '[phone-redacted]')
    // R23R15: international numbers — a German parent number was
    // half-redacted by the Egyptian pattern below (leaving +49) and
    // a US number survived whole. +CC / 00CC with 8-15 digits
    // redact whole first; short amounts (+1500) stay.
    // R23R16: the same international number in Arabic-Indic/Persian
    // digits (+٤٩…) was half-redacted by the Egyptian pattern below.
    .replace(new RegExp(
      `(?<![0-9\\u0660-\\u0669\\u06F0-\\u06F9])(?:\\+|00|\\u0660\\u0660|\\u06F0\\u06F0)${digit}(?:[\\s.()/-]*${digit}){7,14}(?![0-9\\u0660-\\u0669\\u06F0-\\u06F9])`,
      'g'),
      (m) => {
        const digits = m.replace(/[^0-9\u0660-\u0669\u06F0-\u06F9]/g, '');
        return digits.length >= 8 && digits.length <= 15 ? '[phone-redacted]' : m;
      })
    // R23R18: Egyptian landlines (Cairo 02 + 8 digits, Alexandria
    // 03 + 7) typed into a note survived — only mobiles redacted.
    // R23R22: other-governorate landlines (Tanta 040, Mansoura 050,
    // Ismailia 064, Assiut 088, Qalyubia 013…) survived too — only
    // 02/03 areas matched. Validate the national shape in the
    // callback so mobiles (01x) and dates stay for their patterns.
    .replace(new RegExp(
      `(?<![0-9\\u0660-\\u0669\\u06F0-\\u06F9])(?:(?:\\+|00)?${digit}${digit}${sep})?[0\\u0660\\u06F0](?:[23\\u0662\\u0663\\u06F2\\u06F3]|[4-9\\u0664-\\u0669\\u06F4-\\u06F9]${digit}|[1\\u0661\\u06F1][3\\u0663\\u06F3])(?:${sep}${digit}){6,8}(?![0-9\\u0660-\\u0669\\u06F0-\\u06F9])`,
      'g'),
      (m) => {
        const ascii = m.replace(/[^0-9\u0660-\u0669\u06F0-\u06F9]/g, '')
          .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660))
          .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x6F0));
        const national = ascii.startsWith('0020') ? `0${ascii.slice(4)}`
          : (ascii.startsWith('20') && ascii.length >= 10 ? `0${ascii.slice(2)}` : ascii);
        return /^0(?:2\d{8}|3\d{7,8}|[4-9]\d\d{6,7}|13\d{6,7})$/.test(national)
          ? '[phone-redacted]' : m;
      })
    .replace(phonePattern, '[phone-redacted]');
}

export const __redactLiveLinksFromTextForTesting = redactLiveLinksFromText;
export const __redactPhonesFromTextForTesting = redactPhonesFromText;

/** Recursively drop credential/answer-key fields (arrays walked too). */
function collectCredentialValues(value: unknown, out: Set<string>, depth = 0): void {
  if (depth > 30 || out.size >= 5000 || value === null || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    for (const item of value) collectCredentialValues(item, out, depth + 1);
    return;
  }
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (isCredentialExportKey(key) || key === 'token') {
      // CROSS165-X10: credential values nested in arrays/objects
      // (refreshTokens: ['…']) were stripped with their key but never
      // collected, so a bare copy in a note survived redaction.
      // R23R11: a numeric PIN (987654) or short password ('a1b2')
      // was stripped with its key but never collected, so a bare
      // copy typed into a note leaked. PIN/password/code keys get
      // the shorter floor; other credentials keep >= 6 so common
      // words under e.g. a token label are not redacted everywhere.
      const minLen = /pass|pin|otp|code/i.test(key) ? 4 : 6;
      const collectStrings = (v: unknown, d: number): void => {
        if (d > 30 || out.size >= 5000) return;
        if (typeof v === 'string') {
          if (v.trim().length >= minLen) out.add(v.trim());
          return;
        }
        if (typeof v === 'number' && Number.isFinite(v)) {
          const asText = String(v);
          if (asText.length >= minLen) out.add(asText);
          return;
        }
        if (Array.isArray(v)) v.forEach((item) => collectStrings(item, d + 1));
        else if (v !== null && typeof v === 'object') {
          Object.values(v as Record<string, unknown>).forEach((item) => collectStrings(item, d + 1));
        }
      };
      collectStrings(val, depth + 1);
    }
    collectCredentialValues(val, out, depth + 1);
  }
}

function stripCredentialKeys(value: unknown, knownSecrets: string[] = []): unknown {
  // Review14 #39: a bare token typed into a note/description/answer
  // survived key stripping. Collect every credential VALUE present in
  // the export (plus caller-supplied ones, e.g. portal tokens whose
  // values never enter the output) and redact exact occurrences in
  // every remaining string.
  const secrets = new Set<string>(
    knownSecrets.map((v) => String(v || '').trim()).filter((v) => v.length >= 6)
  );
  collectCredentialValues(value, secrets);
  const sortedSecrets = [...secrets].sort((a, b) => b.length - a.length);
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') {
      let out = redactLiveLinksFromText(v);
      for (const secret of sortedSecrets) {
        if (out.includes(secret)) out = out.split(secret).join('[token-redacted]');
      }
      return out;
    }
    if (Array.isArray(v)) return v.map(walk);
    if (v !== null && typeof v === 'object') {
      const out: Record<string, unknown> = {};
      for (const [key, val] of Object.entries(v as Record<string, unknown>)) {
        if (isCredentialExportKey(key)) continue;
        // Team38: the key itself can be the secret (phone/link-shaped
        // map key) — same guard as redactPendingCommandDetails.
        const safeKey =
          redactPhonesFromText(key) !== key || redactLiveLinksFromText(key) !== key
            ? '[redacted-key]'
            : key;
        // R23R11: '__proto__' assigned normally vanishes into the
        // prototype — the export silently lost that section.
        if (safeKey === '__proto__') {
          Object.defineProperty(out, safeKey, { value: walk(val), enumerable: true, writable: true, configurable: true });
        } else out[safeKey] = walk(val);
      }
      return out;
    }
    return v;
  };
  return walk(value);
}
export const __stripCredentialKeysForTesting = stripCredentialKeys;

/** Recursively drop the summary-stripped keys (arrays walked too). */
function summarizeExportValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(summarizeExportValue);
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (EXPORT_SUMMARY_STRIPPED_KEYS.has(key)) continue;
      if (key === '__proto__') {
        Object.defineProperty(out, key, { value: summarizeExportValue(val), enumerable: true, writable: true, configurable: true });
      } else out[key] = summarizeExportValue(val);
    }
    return out;
  }
  return value;
}

/**
 * Summary form of a portal snapshot: note text and recording links are
 * gone, but the caller still learns that they exist (counts/flag).
 */
function summarizeSnapshot(snap: any): any {
  const recordings = Array.isArray(snap?.recordings) ? snap.recordings : [];
  const stripped = summarizeExportValue(snap) as Record<string, unknown>;
  return { ...stripped, recordingsCount: recordings.length, hasTeacherNote: snap?.feedback != null };
}

// ============================================================================
// Server factory: a fresh McpServer per HTTP request (stateless).
// The matched client id is closed over so write tools can stamp createdBy.
// ============================================================================

/**
 * Review13 #41: get_pending_commands must not hand full payloads (meeting
 * links, notes, phone-adjacent text) to any MCP client. Minimise:
 * sensitive keys dropped at any depth, long strings truncated, arrays
 * capped — enough to identify the command, not to replay it.
 */
export function redactPendingCommandDetails(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') {
    // Review18 #24: key-name redaction alone leaked live links typed
    // into free-text notes (a Zoom/portal URL under `note`) to every
    // MCP client. Redact link/phone/token shapes inside the string
    // itself — the same redactors export_backup uses — plus ANY
    // remaining URL: pending details only need to identify the
    // command, never to carry a usable link.
    const redacted = redactPhonesFromText(redactLiveLinksFromText(value))
      .replace(/https?:\/\/[^\s"']+/gi, '[link-redacted]')
      .replace(/\bwww\.[^\s"']+/gi, '[link-redacted]');
    return redacted.length > 200 ? `${redacted.slice(0, 200)}…` : redacted;
  }
  if (Array.isArray(value)) {
    if (depth > 3) return `[${value.length} items]`;
    const capped = value.slice(0, 20).map((v) => redactPendingCommandDetails(v, depth + 1));
    return value.length > 20 ? [...capped, `…+${value.length - 20} more`] : capped;
  }
  if (value !== null && typeof value === 'object') {
    if (depth > 3) return '[…]';
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      // Team38: the KEY itself can be the secret (a phone number or a
      // live link used as a map key) — redact secret-shaped keys.
      const safeKey =
        redactPhonesFromText(key) !== key || redactLiveLinksFromText(key) !== key
          ? '[redacted-key]'
          : key;
      // Review18 #24: answer-key/credential keys (correctAnswer,
      // acceptedAnswers, shortId, recordings, explanation*, ...) are
      // redacted too — a pending create-set/create-homework command
      // must not hand its answer key to another MCP client.
      const assignPending = (value: unknown) => {
        if (safeKey === '__proto__') {
          Object.defineProperty(out, safeKey, { value, enumerable: true, writable: true, configurable: true });
        } else out[safeKey] = value;
      };
      if (/phone|link|url|token|secret|password|pwd/i.test(key) || isCredentialExportKey(key)) {
        assignPending('[redacted]');
        continue;
      }
      assignPending(redactPendingCommandDetails(val, depth + 1));
    }
    return out;
  }
  return value;
}

export function createMcpServer(clientId: McpClientId): McpServer {
  const server = new McpServer({ name: 'gluck-teacher-mcp', version: '1.0.0' });

  // ---- Read tools (17) ------------------------------------------------------

  // redactPhonesFromText lives at module level (below the export
  // helpers) so it is unit-testable; see its comment there.

  /**
   * Strip every key containing 'phone' (case-insensitive) at any depth.
   * Command payloads can carry parentPhone (e.g. add_student) and phone
   * numbers must NEVER be returned by a read tool. Arrays are walked too;
   * string values are also phone-redacted (N41: free text can carry a
   * number under a non-phone key); other primitives pass through unchanged.
   */
  function stripPhoneKeys(value: unknown): unknown {
    if (typeof value === 'string') return redactPhonesFromText(value);
    if (Array.isArray(value)) return value.map(stripPhoneKeys);
    if (value !== null && typeof value === 'object') {
      const out: Record<string, unknown> = {};
      for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
        if (key.toLowerCase().includes('phone')) continue;
        out[key] = stripPhoneKeys(val);
      }
      return out;
    }
    return value;
  }

  /**
   * Word shape shared by get_sets (includeWords) and get_set_words:
   * german / arabic / article (der/die/das, null when the item has none) /
   * sentence (exampleSentenceGerman, else legacy `example`, else '') /
   * emoji (null when the item has none) / order (1-based index in items).
   */
  function setWordList(set: any): Array<{
    german: string;
    arabic: string;
    article: string | null;
    sentence: string;
    emoji: string | null;
    order: number;
  }> {
    const items = Array.isArray(set?.items) ? set.items : [];
    return items.map((item: any, idx: number) => ({
      german: String(item?.german ?? ''),
      arabic: String(item?.arabic ?? ''),
      article: item?.article ? String(item.article) : null,
      sentence: String(item?.exampleSentenceGerman ?? item?.example ?? ''),
      emoji: item?.emoji ? String(item.emoji) : null,
      order: idx + 1
    }));
  }

  server.registerTool(
    'list_students',
    {
      title: 'List Students',
      description:
        'List every student with id, name, grade, level and group. Use this first to get valid student ids for the other tools. Returns only id/name/grade/level/group — never phone numbers, payment details, or tokens.',
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
    },
    async () => {
      try {
        const { snapshots: snaps, truncated: snapshotsTruncated } = await listAllSnapshotsDetailed();
        const students = snaps.map(studentSummary).sort((a, b) => a.name.localeCompare(b.name));
        return textResult({
          students,
          count: students.length,
          snapshotsTruncated,
          ...(snapshotsTruncated
            ? { scope: 'Snapshot list was capped at 500 docs — students beyond the cap are not shown; count is partial.' }
            : {})
        });
      } catch {
        return errorResult('Could not read students right now. Try again later.');
      }
    }
  );

  server.registerTool(
    'get_student',
    {
      title: 'Get Student',
      description:
        'Get one student\'s snapshot: attendance, homework, payment status, grades, level and next lessons (portal token and recording links are never returned here — use list_recordings for recordings). Use list_students to find the studentId.',
      inputSchema: z.object({
        studentId: z.string().max(200).min(1).describe('Student id (from list_students).')
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
    },
    async ({ studentId }) => {
      const snap = await loadSnapshotOrError(studentId);
      if (isToolError(snap)) return snap;
      // Tenth review #9: the snapshot doc stamps portalToken (and
      // carries recording/short links) — returning it raw handed every
      // MCP client the parent-portal credential. Strip credential keys
      // + live links + phones exactly like export_backup; recording
      // links stay available through the dedicated list_recordings tool.
      return textResult(stripPhoneKeys(stripCredentialKeys(snap)));
    }
  );

  server.registerTool(
    'who_paid_for_lesson',
    {
      title: 'Who Paid for Lesson',
      description:
        'Who paid for a lesson / payment cycle: pass studentId for one student, or groupId for every student in the group. Params: studentId (one student) or groupId (whole group); lessonDate (YYYY-MM-DD, optional) names the lesson the question is about. The snapshot only carries the CURRENT cycle, so the answer is each student\'s current-cycle payment status (paid true/false, amountDue, cycle position, last payment, payment history); lessonDate is echoed back and does not change the cycle shown.',
      inputSchema: studentOrGroupSchema.extend({
        lessonDate: dateString('Lesson date the question is about (YYYY-MM-DD). Optional.').optional()
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
    },
    async ({ studentId, groupId, lessonDate }) => {
      try {
        if (studentId) {
          const snap = await loadSnapshotOrError(studentId);
          if (isToolError(snap)) return snap;
          return textResult({
            lessonDate: lessonDate ?? null,
            note: lessonDate
              ? 'Payment snapshots carry the current cycle only; the status shown is the current cycle.'
              : undefined,
            student: paymentSummary(snap)
          });
        }
        const { snapshots: snaps, truncated: snapshotsTruncated } = await listAllSnapshotsDetailed();
        const members = snaps.filter((s) => s.groupId === groupId);
        if (members.length === 0) return errorResult(UNKNOWN_GROUP_ERROR);
        return textResult({
          groupId,
          group: members[0]?.student?.groupName ?? '',
          lessonDate: lessonDate ?? null,
          note: lessonDate
            ? 'Payment snapshots carry the current cycle only; the status shown is the current cycle.'
            : undefined,
          students: members.map(paymentSummary),
          snapshotsTruncated
        });
      } catch {
        return errorResult('Could not read payment data right now. Try again later.');
      }
    }
  );

  server.registerTool(
    'list_recordings',
    {
      title: 'List Recordings',
      description:
        'Past lesson recordings (video links only, never live join links) for one student (studentId) or a whole group (groupId). Give at least one of studentId / groupId.',
      inputSchema: studentOrGroupSchema,
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
    },
    async ({ studentId, groupId }) => {
      try {
        let snaps: ParentPortalSnapshotDoc[];
        let snapshotsTruncated = false;
        if (studentId) {
          const snap = await loadSnapshotOrError(studentId);
          if (isToolError(snap)) return snap;
          snaps = [snap];
        } else {
          const detailed = await listAllSnapshotsDetailed();
          snapshotsTruncated = detailed.truncated;
          snaps = detailed.snapshots.filter((s) => s.groupId === groupId);
          if (snaps.length === 0) return errorResult(UNKNOWN_GROUP_ERROR);
        }
        return textResult({
          students: snaps.map((s) => ({
            studentId: s.studentId,
            name: s.student?.name ?? '',
            recordings: Array.isArray(s.recordings) ? s.recordings : []
          })),
          snapshotsTruncated
        });
      } catch {
        return errorResult('Could not read recordings right now. Try again later.');
      }
    }
  );

  server.registerTool(
    'get_next_lessons',
    {
      title: 'Get Next Lessons',
      description:
        'Next lesson(s) for one student (studentId) or a whole group (groupId). Give at least one of studentId / groupId.',
      inputSchema: studentOrGroupSchema,
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
    },
    async ({ studentId, groupId }) => {
      try {
        let snaps: ParentPortalSnapshotDoc[];
        let snapshotsTruncated = false;
        if (studentId) {
          const snap = await loadSnapshotOrError(studentId);
          if (isToolError(snap)) return snap;
          snaps = [snap];
        } else {
          const detailed = await listAllSnapshotsDetailed();
          snapshotsTruncated = detailed.truncated;
          snaps = detailed.snapshots.filter((s) => s.groupId === groupId);
          if (snaps.length === 0) return errorResult(UNKNOWN_GROUP_ERROR);
        }
        return textResult({
          students: snaps.map((s) => ({
            studentId: s.studentId,
            name: s.student?.name ?? '',
            nextLessons: nextLessonsOf(s)
          })),
          snapshotsTruncated
        });
      } catch {
        return errorResult('Could not read lessons right now. Try again later.');
      }
    }
  );

  server.registerTool(
    'search_sets',
    {
      title: 'Search Learning Sets',
      description:
        'Search the published learning sets by title substring (case-insensitive). Returns id, title, category and last update only — not the set contents.',
      inputSchema: z.object({
        query: z.string().min(1).max(200).describe('Text to match against set titles.'),
        limit: z.number().int().min(1).max(50).default(20).describe('Maximum number of sets to return (default 20, max 50).')
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
    },
    async ({ query, limit }) => {
      try {
        // listAuthoritativePublishedSets caps at 100 and pages newest-first;
        // filter the newest 100 in code and say so when there are more.
        // Review15 #6: published-only filtering happens in Firestore, so
        // stranger drafts no longer crowd this window to zero.
        const { sets, hasMore } = await listAuthoritativePublishedSets({ limit: 100 });
        const needle = query.toLowerCase();
        const matched = sets
          .filter((s: any) => String(s.title || '').toLowerCase().includes(needle))
          .slice(0, limit)
          .map((s: any) => ({
            id: String(s.id || ''),
            title: String(s.title || ''),
            ...(s.category ? { category: String(s.category) } : {}),
            ...(s.updatedAtIso ? { updatedAtIso: String(s.updatedAtIso) } : {})
          }));
        return textResult({
          query,
          count: matched.length,
          searchedNewest: 100,
          hasMoreSetsBeyondSearch: hasMore,
          sets: matched
        });
      } catch {
        return errorResult('Could not search sets right now. Try again later.');
      }
    }
  );

  server.registerTool(
    'get_sets',
    {
      title: 'Get Learning Sets',
      description:
        'List the teacher\'s learning sets, newest first, with optional grade / lesson filters. Returns id, name, grade, lesson, wordCount and createdAt per set; words only when includeWords is true. Reads Firestore-synced sets only (lernstudio_sets): the teacher\'s own sets — published and unpublished — plus other teachers\' published sets. A set that exists only on the phone and was never synced is invisible here.',
      inputSchema: z.object({
        grade: gradeLevelSchema.optional().describe('School grade or CEFR level to filter by (exact match).'),
        lesson: z.string().min(1).max(200).optional().describe('Topic substring to match (case-insensitive).'),
        includeWords: z.boolean().default(false).describe('Include the set words (default false).'),
        limit: z.number().int().min(1).max(50).default(20).describe('Maximum number of sets to return (default 20, max 50).')
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
    },
    async ({ grade, lesson, includeWords, limit }) => {
      const ownerUid = getOwnerUidOrError();
      if (isErrorResult(ownerUid)) return ownerUid;
      try {
        // listAuthoritativePublishedSets caps at 100 and pages newest-first;
        // filter the newest 100 in code and say so when there are more.
        // requesterUid = owner: the teacher also sees his own unpublished
        // sets, not only published ones.
        const { sets, hasMore } = await listAuthoritativePublishedSets({ limit: 100, requesterUid: ownerUid });
        const needle = lesson ? lesson.toLowerCase() : null;
        const matched = sets
          .filter(
            (s: any) =>
              (!grade || String(s.grade || '') === grade) &&
              (!needle || String(s.topic || '').toLowerCase().includes(needle))
          )
          .slice(0, limit)
          .map((s: any) => ({
            id: String(s.id || ''),
            name: String(s.title || ''),
            grade: s.grade ? String(s.grade) : null,
            lesson: s.topic ? String(s.topic) : null,
            wordCount: Array.isArray(s.items) ? s.items.length : 0,
            createdAt: String(s.createdAt || s.updatedAtIso || ''),
            ...(includeWords ? { words: setWordList(s) } : {})
          }));
        return textResult({
          count: matched.length,
          searchedNewest: 100,
          hasMoreSetsBeyondSearch: hasMore,
          sets: matched
        });
      } catch {
        return errorResult('Could not list sets right now. Try again later.');
      }
    }
  );

  server.registerTool(
    'get_set_words',
    {
      title: 'Get Set Words',
      description:
        'Words of one learning set (id from get_sets): german, arabic, article, sentence, emoji and 1-based order per word. Reads Firestore-synced sets only (lernstudio_sets): the teacher\'s own sets — published and unpublished — plus other teachers\' published sets. A set that exists only on the phone and was never synced is invisible here.',
      inputSchema: z.object({
        setId: z.string().max(200).min(1).describe('Learning set id (from get_sets).')
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
    },
    async ({ setId }) => {
      const ownerUid = getOwnerUidOrError();
      if (isErrorResult(ownerUid)) return ownerUid;
      try {
        // Single doc read, same owner rule as the /api/homework/sets route:
        // an unpublished set belongs to its creator only.
        const set = await getAuthoritativePublishedSet(setId, { includeUnpublished: true });
        if (!set) return errorResult('Set not found — check the id from get_sets.');
        if (set.published === false && String(set.createdByUid || '').trim() !== ownerUid) {
          return errorResult('Set not found — check the id from get_sets.');
        }
        const words = setWordList(set);
        return textResult({
          setId: String(set.id || setId),
          name: String(set.title || ''),
          wordCount: words.length,
          words
        });
      } catch {
        return errorResult('Could not read set words right now. Try again later.');
      }
    }
  );

  server.registerTool(
    'get_payments_overview',
    {
      title: 'Get Payments Overview',
      description:
        'Who has paid and who has not, for every student: current-cycle payment status, amount due, last payment date, and the record-level payment history (recordId, status, lesson ids, amount, paid date, creation time) — so duplicate payment records can be told apart. Optional filters: studentId (one student), from/to (YYYY-MM-DD, inclusive, on paidDate). Records are the last 5 payment-history entries per student from published snapshots; record ids appear only for snapshots published after push 17 — republication (lesson save/cancel or "Alle Daten aktualisieren") backfills them. Report-derived entries (payment known only from a lesson report) have recordId null. Reads the teacher-published parent-portal snapshots only, never phone numbers.',
      inputSchema: z.object({
        studentId: z.string().max(200).min(1).optional().describe('Student id (from list_students). Omit for all students.'),
        from: dateString('Only records paid on or after this date (YYYY-MM-DD). Optional.').optional(),
        to: dateString('Only records paid on or before this date (YYYY-MM-DD). Optional.').optional()
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
    },
    async ({ studentId, from, to }) => {
      if (from !== undefined && !isValidDate(from)) {
        return errorResult('Invalid "from" date — use a real YYYY-MM-DD date.');
      }
      if (to !== undefined && !isValidDate(to)) {
        return errorResult('Invalid "to" date — use a real YYYY-MM-DD date.');
      }
      try {
        const { snapshots: snaps, truncated: snapshotsTruncated } = await listAllSnapshotsDetailed();
        let filtered = snaps;
        if (studentId) {
          filtered = snaps.filter((s) => s.studentId === studentId);
          if (filtered.length === 0) return errorResult(UNKNOWN_STUDENT_ERROR);
        }
        let totalRecords = 0;
        const students = filtered
          .map((snap) => {
            const status = String(snap.payment?.status ?? 'pending');
            const history = Array.isArray(snap.paymentHistory) ? snap.paymentHistory : [];
            // from/to filter on paidDate (entry.date), inclusive.
            const inRange = history.filter((entry) => {
              const date = String(entry.date || '');
              if (from && date < from) return false;
              if (to && date > to) return false;
              return true;
            });
            totalRecords += inRange.length;
            return {
              studentId: snap.studentId,
              name: snap.student?.name ?? '',
              group: snap.student?.groupName ?? '',
              paid: status === 'paid',
              amount: Number(snap.payment?.amountDue ?? 0),
              lastPaymentDate: snap.lastPayment?.date ?? null,
              cycle: snap.cycle ?? null,
              // Record ids appear only for snapshots published after push
              // 17; older snapshots return null ids / empty lessonIds until
              // republished. Report-derived entries (payment known only
              // from a lesson report) have recordId null — that is how you
              // tell them apart. status is the entry's real status when
              // present, 'paid' otherwise (entries are paid-only by
              // construction: the publisher emits only paid records and
              // paid report details).
              records: inRange.map((entry) => ({
                recordId: entry.id ?? null,
                id: entry.id ?? null,
                studentId: snap.studentId,
                studentName: snap.student?.name ?? '',
                amount: Number(entry.amount ?? 0),
                status: entry.status ?? 'paid',
                paidDate: entry.date,
                createdAt: entry.createdAt ?? null,
                lessonIds: Array.isArray(entry.lessonIds) ? entry.lessonIds : []
              }))
            };
          })
          .sort((a, b) => a.name.localeCompare(b.name));
        return textResult({
          students,
          count: students.length,
          snapshotsTruncated,
          totalRecords,
          reads: { parent_portal_snapshots: snaps.length },
          scope:
            'Records are the last 5 payment-history entries per student from published snapshots; older records are not visible. Record ids appear only for snapshots published after push 17; republication (lesson save/cancel or "Alle Daten aktualisieren") backfills them. Report-derived entries (payment known only from a lesson report) have recordId null.'
        });
      } catch {
        return errorResult('Could not read payment data right now. Try again later.');
      }
    }
  );

  server.registerTool(
    'get_finance_summary',
    {
      title: 'Get Finance Summary',
      description:
        'Monthly revenue from the last-5-per-student payment history in published snapshots, plus the previous month for comparison. The response carries truncated=true when a student at the 5-record cap may hide older payments in these months — then the total is a lower bound, not the full revenue. Expenses are device-local Finance data the server cannot see, so expenses is null and net equals revenue. Optional month (YYYY-MM, default = current Africa/Cairo month).',
      inputSchema: z.object({
        month: z
          .string()
          .regex(/^\d{4}-\d{2}$/, 'Use YYYY-MM.')
          .optional()
          .describe('Month to summarise (YYYY-MM). Omit for the current month.')
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
    },
    async ({ month }) => {
      const targetMonth = month ?? cairoMonthString();
      if (!isValidMonth(targetMonth)) {
        return errorResult('Invalid "month" — use a real YYYY-MM month (01-12).');
      }
      const prevMonth = previousMonth(targetMonth);
      try {
        const { snapshots: snaps, truncated: snapshotsTruncated } = await listAllSnapshotsDetailed();
        let revenue = 0;
        let prevRevenue = 0;
        // Fix #3: the server sums EVERY payment record the snapshots hold
        // — there is no fuller server-side source (Finance records live on
        // the phone; no `payments` collection exists). But each snapshot's
        // paymentHistory is capped at 5 entries by the publisher
        // (parentPortalSnapshotPublisher.ts: `merged.slice(0, 5)`, newest
        // first), so older payments may have rolled off. truncated=true
        // when the cap may hide a payment in THESE months: a capped
        // student can only hide one when its oldest kept entry is still
        // inside (or after) the queried window — anything rolled off is
        // older than that entry, so when the oldest kept entry predates
        // the window, no payment in these months can be hidden.
        let recordsCounted = 0;
        let studentsAtCap = 0;
        let truncated = false;
        const windowStart = `${prevMonth}-01`;
        for (const snap of snaps) {
          const history = Array.isArray(snap.paymentHistory) ? snap.paymentHistory : [];
          if (history.length >= PAYMENT_HISTORY_CAP_PER_STUDENT) {
            studentsAtCap += 1;
            const dated = history
              .map((entry: any) => String(entry?.date || ''))
              .filter((date) => date.length >= 10)
              .sort();
            const oldestKept = dated.length > 0 ? dated[0] : null;
            if (oldestKept === null || oldestKept >= windowStart) truncated = true;
          }
          for (const entry of history) {
            const date = String(entry.date || '');
            const amount = Number(entry.amount ?? 0) || 0;
            if (date.startsWith(targetMonth)) {
              revenue += amount;
              recordsCounted += 1;
            } else if (date.startsWith(prevMonth)) {
              prevRevenue += amount;
              recordsCounted += 1;
            }
          }
        }
        return textResult({
          month: targetMonth,
          revenue,
          expenses: null,
          net: revenue,
          previousMonth: { month: prevMonth, revenue: prevRevenue },
          revenueChange: revenue - prevRevenue,
          truncated: truncated || snapshotsTruncated,
          snapshotsTruncated,
          studentsAtCap,
          recordsCounted,
          reads: { parent_portal_snapshots: snaps.length },
          scope:
            'Revenue is computed from the last-5-per-student payment history in published snapshots; ' +
            (truncated
              ? 'at least one student is at the 5-record cap and older payments that rolled off the cap could fall in these months, so this total is a lower bound — the full revenue may be higher. '
              : 'no payment in these months is hidden by the 5-record cap, so this total covers every payment the snapshots hold for the period. ') +
            'Expenses are device-local Finance data the server cannot see — net equals revenue here.'
        });
      } catch {
        return errorResult('Could not read finance data right now. Try again later.');
      }
    }
  );

  server.registerTool(
    'get_finance_accounts',
    {
      title: 'Get Finance Accounts',
      description:
        'Per-account Finance balances from the teacher app\'s published snapshot (finance_snapshots/{ownerUid}): stored baseline (initialBalance), true opening balance (openingBalance, null when none is recorded), transaction sum/count, computed balance (initialBalance + transactions) and the balance the app displays, each with a balanceCheck verdict against the TRUE opening (mismatch = suspected legacy doubled balance, N15; inconclusive = no true opening recorded, so the N15 check cannot run — never reported as clean) and the legacy mismatch flag (displayedBalance != computedBalance). Each account carries its type (credit = debt owed, not an asset) and currency (amounts are in that currency, never assumed EGP; legacy snapshots without them read as bank/EGP). inconclusiveAccounts lists the accounts whose N15 check is inconclusive. Returns snapshotMissing:true when the app has not published a snapshot yet — never invents data. Read-only, one doc read.',
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
    },
    async () => {
      const ownerUid = getOwnerUidOrError();
      if (isErrorResult(ownerUid)) return ownerUid;
      try {
        const db = getAuthoritativeFirestore();
        const snap = await db.collection(FINANCE_SNAPSHOTS_COLLECTION).doc(ownerUid).get();
        if (!snap.exists) {
          return textResult({
            snapshotMissing: true,
            accounts: [],
            mismatchedAccounts: [],
            inconclusiveAccounts: [],
            reads: { finance_snapshots: 1 },
            scope:
              'No finance snapshot has been published by the teacher app yet (finance_snapshots/{ownerUid} is missing) — ask the teacher to open the app so it publishes one, then try again. Nothing here is estimated.'
          });
        }
        const data: FinanceSnapshot = (snap.data() || {}) as FinanceSnapshot;
        const rawAccounts: any[] = Array.isArray(data.accounts) ? data.accounts : [];
        const accounts = rawAccounts.map((a: any) => {
          // P1 (fifth-pass 2026-12-07): the snapshot publishes the stored
          // baseline (initialBalance) AND the true opening (openingBalance)
          // as separate fields. The N15 check runs against the true
          // opening only — displayed vs openingBalance + transactions —
          // because the old flag (displayed != computed) could never fire
          // on a doubled account: both sides derive from the same
          // corrupted initialBalance.
          // Legacy docs (published before this change) carry no
          // initialBalance/balanceCheck, and their openingBalance IS the
          // initialBalance: for those, mismatch keeps the old rule
          // (displayed != computed) — a real discrepancy is still a real
          // mismatch — but a legacy account that agrees is
          // 'inconclusive', never 'clean', because no true opening is on
          // file to prove it.
          const isLegacyDoc = typeof a?.initialBalance !== 'number' || !Number.isFinite(a.initialBalance);
          const initialBalance = isLegacyDoc
            ? Number(a?.openingBalance ?? 0) || 0
            : a.initialBalance;
          // A legacy doc's openingBalance IS its initialBalance (the old
          // publisher wrote the baseline under that name) — it is NOT a
          // true opening, so it must not be re-published as one.
          const openingBalance =
            isLegacyDoc
              ? null
              : typeof a?.openingBalance === 'number' && Number.isFinite(a.openingBalance)
                ? a.openingBalance
                : null;
          const transactionSum = Number(a?.transactionSum ?? 0) || 0;
          // computedBalance is the snapshot's own figure; fall back to
          // opening + transactions when the publisher did not stamp it.
          const computedBalance =
            typeof a?.computedBalance === 'number' && Number.isFinite(a.computedBalance)
              ? a.computedBalance
              : initialBalance + transactionSum;
          const displayedBalance = Number(a?.displayedBalance ?? 0) || 0;
          const legacyMismatch = displayedBalance !== computedBalance;
          let balanceCheck: 'clean' | 'mismatch' | 'inconclusive';
          if (
            typeof a?.balanceCheck === 'string' &&
            (a.balanceCheck === 'clean' || a.balanceCheck === 'mismatch' || a.balanceCheck === 'inconclusive')
          ) {
            balanceCheck = a.balanceCheck;
          } else if (isLegacyDoc) {
            balanceCheck = legacyMismatch ? 'mismatch' : 'inconclusive';
          } else if (openingBalance === null) {
            balanceCheck = 'inconclusive';
          } else {
            balanceCheck = displayedBalance !== openingBalance + transactionSum ? 'mismatch' : 'clean';
          }
          return {
            id: String(a?.id ?? ''),
            // Team9 real: an account NAMED with its wallet number /
            // InstaPay handle («فودافون كاش 0100…») handed the payment
            // destination to every MCP client — this tool never ran
            // the phone/link redactors over the name.
            name: redactPhonesFromText(redactLiveLinksFromText(String(a?.name ?? ''))),
            // Review16 #25: type/currency — credit = debt owed, amounts
            // are in `currency`, never assumed EGP. Legacy snapshots
            // without them read as bank/EGP (the old assumption, now
            // explicit instead of silent).
            type: typeof a?.type === 'string' && a.type ? a.type : 'bank',
            currency: typeof a?.currency === 'string' && a.currency ? a.currency : 'EGP',
            initialBalance,
            openingBalance,
            transactionSum,
            transactionCount: typeof a?.transactionCount === 'number' ? a.transactionCount : 0,
            computedBalance,
            displayedBalance,
            balanceCheck,
            // N15: mismatch = the true-opening check failed. The legacy
            // displayed != computed comparison is NOT the N15 signal (P1).
            mismatch: balanceCheck === 'mismatch'
          };
        });
        const mismatchedAccounts = accounts.filter((a) => a.mismatch).map((a) => a.id);
        const inconclusiveAccounts = accounts.filter((a) => a.balanceCheck === 'inconclusive').map((a) => a.id);
        return textResult({
          snapshotMissing: false,
          accounts,
          mismatchedAccounts,
          inconclusiveAccounts,
          updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : null,
          reads: { finance_snapshots: 1 },
          scope:
            'Balances are the teacher app\'s published Finance snapshot (one doc per teacher), not live Finance records — the app republishes it from the device. mismatch=true means the balance the app displays differs from the TRUE opening balance + transactions for that account (suspected legacy doubled balance, N15). inconclusiveAccounts are accounts with no true opening balance recorded, so the N15 check cannot run on them — they are NOT proven clean, and a doubled balance on one of them would not show up here.'
        });
      } catch {
        return errorResult('Could not read finance accounts right now. Try again later.');
      }
    }
  );

  server.registerTool(
    'get_homework_status',
    {
      title: 'Get Homework Status',
      description:
        'Homework assignments with per-student submission status: who submitted (completed submission), who is still pending, submitted/pending counts. Optional filters: assignmentId (one assignment) or groupId (one group). Students are listed only when the assignment carries an assigned-students snapshot (group mode); open-mode assignments list no roster and their submissions are counted as unmatched. Reads homework_assignments (1 query) + homework_submissions (1 query, cap 500).',
      inputSchema: z.object({
        assignmentId: z.string().max(200).min(1).optional().describe('Homework assignment id. Omit for all assignments.'),
        groupId: z.string().max(200).min(1).optional().describe('Group id (from get_student). Omit for all groups.')
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
    },
    async ({ assignmentId, groupId }) => {
      const ownerUid = getOwnerUidOrError();
      if (isErrorResult(ownerUid)) return ownerUid;
      try {
        // Review18 #27: probe past the cap in the query itself; the
        // old limit-501-then-filter-deleted could hide truncation.
        const { assignments, truncated: assignmentsTruncated } =
          await listAuthoritativeAssignmentsDetailed(ownerUid, { limit: 500 });
        const { submissions, truncated, docsRead } = await listAllSubmissionsByOwner(ownerUid, 500);
        let filtered = assignments;
        if (assignmentId) filtered = filtered.filter((a: any) => String(a.id) === assignmentId);
        if (groupId) filtered = filtered.filter((a: any) => String(a.groupId || '') === groupId);
        const filteredIds = new Set(filtered.map((a: any) => String(a.id)));
        // Newest completed submission per (assignmentId, studentId).
        const completedByKey = new Map<string, any>();
        for (const sub of submissions) {
          if (sub.status !== 'completed' || !sub.assignmentId || !sub.studentId) continue;
          const key = `${sub.assignmentId}::${sub.studentId}`;
          const prev = completedByKey.get(key);
          if (!prev || String(sub.completedAt || '') > String(prev.completedAt || '')) {
            completedByKey.set(key, sub);
          }
        }
        let unmatchedSubmissions = 0;
        for (const sub of submissions) {
          const assignmentKnown = filteredIds.has(String(sub.assignmentId || ''));
          if (!assignmentKnown || !sub.studentId) {
            unmatchedSubmissions += 1;
            continue;
          }
          const assignment = filtered.find((a: any) => String(a.id) === String(sub.assignmentId));
          const roster: any[] = Array.isArray(assignment?.assignedStudents) ? assignment.assignedStudents : [];
          if (roster.length > 0 && !roster.some((r: any) => String(r.id) === String(sub.studentId))) {
            unmatchedSubmissions += 1;
          }
        }
        const out = filtered.map((a: any) => {
          const roster: any[] = Array.isArray(a.assignedStudents) ? a.assignedStudents : [];
          const assigned = roster.map((r: any) => {
            const studentId = String(r.id);
            const done = completedByKey.get(`${String(a.id)}::${studentId}`);
            return {
              studentId,
              studentName: String(r.name ?? ''),
              submitted: Boolean(done),
              submittedDate: done ? String(done.completedAt || '') || null : null,
              score: done ? (typeof done.scorePercentage === 'number' ? done.scorePercentage : null) : null
            };
          });
          const submittedCount = assigned.filter((s: any) => s.submitted).length;
          return {
            assignmentId: String(a.id),
            title: String(a.title || ''),
            groupId: a.groupId ? String(a.groupId) : null,
            groupName: a.groupName ? String(a.groupName) : null,
            dueDate: a.dueDate
              ? String(a.dueDate).slice(0, 10)
              : a.deadline
                ? String(a.deadline).slice(0, 10)
                : null,
            assigned,
            submittedCount,
            pendingCount: assigned.length - submittedCount
          };
        });
        // N9-F4: duplicate-attempt rejections, surfaced to the teacher with
        // the conflicting submission id — a child locked out of an attempt
        // by a submission filed under their name shows up here (and only
        // deleting the conflicting submission recovers the attempt).
        let duplicateAttemptConflicts: any[] = [];
        try {
          const conflicts = await listHomeworkSubmissionConflicts(ownerUid, 50);
          duplicateAttemptConflicts = conflicts
            .filter((c: any) => {
              if (assignmentId) return String(c.assignmentId || '') === assignmentId;
              if (groupId) return filteredIds.has(String(c.assignmentId || ''));
              return true;
            })
            .map((c: any) => ({
              assignmentId: String(c.assignmentId || ''),
              assignmentTitle: c.assignmentTitle ? String(c.assignmentTitle) : null,
              studentId: String(c.studentId || c.participantId || ''),
              studentName: String(c.studentName || ''),
              attemptNumber: Number(c.attemptNumber || 1),
              conflictingSubmissionId: String(c.conflictingSubmissionId || ''),
              conflictingCompletedAt: c.conflictingCompletedAt ? String(c.conflictingCompletedAt) : null,
              rejectedAt: c.rejectedAt ? String(c.rejectedAt) : null,
              rejectionCount: Number(c.rejectionCount || 1)
            }));
        } catch {
          duplicateAttemptConflicts = [];
        }
        return textResult({
          assignments: out,
          unmatchedSubmissions,
          duplicateAttemptConflicts,
          truncated: truncated || assignmentsTruncated,
          reads: { homework_assignments: assignments.length, homework_submissions: docsRead },
          scope:
            'Assignments and submissions as stored in Firestore; a student counts as submitted only with a completed submission. Students are listed only when the assignment carries an assigned-students snapshot (group mode). unmatchedSubmissions counts submissions that could not be attributed to a listed student (open-mode submissions without a studentId, submissions for assignments outside the filter, or students no longer on the assignment roster). duplicateAttemptConflicts lists students whose completed submission was rejected because another completed submission already holds that attempt number — the conflictingSubmissionId names the submission to inspect or delete.' +
            (truncated ? ' The submissions list was capped at 500 — counts may be partial.' : '')
        });
      } catch {
        return errorResult('Could not read homework data right now. Try again later.');
      }
    }
  );

  server.registerTool(
    'get_debts',
    {
      title: 'Get Debts',
      description:
        'Students who still owe money in the current cycle (payment status not paid and amountDue > 0), most-owed first, with the total owed. Reads the teacher-published parent-portal snapshots only.',
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
    },
    async () => {
      try {
        const { snapshots: snaps, truncated: snapshotsTruncated } = await listAllSnapshotsDetailed();
        const debts = snaps
          .filter((snap) => String(snap.payment?.status ?? 'pending') !== 'paid' && Number(snap.payment?.amountDue ?? 0) > 0)
          .map((snap) => ({
            studentId: snap.studentId,
            name: snap.student?.name ?? '',
            group: snap.student?.groupName ?? '',
            amountDue: Number(snap.payment?.amountDue ?? 0),
            lastPaymentDate: snap.lastPayment?.date ?? null,
            cycle: snap.cycle ?? null
          }))
          .sort((a, b) => b.amountDue - a.amountDue || a.name.localeCompare(b.name));
        return textResult({
          debts,
          totalOwed: debts.reduce((sum, d) => sum + d.amountDue, 0),
          count: debts.length,
          snapshotsTruncated,
          reads: { parent_portal_snapshots: snaps.length },
          scope:
            'Current cycle only — snapshots carry the current cycle, not history; a student with no due cycle is not listed.'
        });
      } catch {
        return errorResult('Could not read debt data right now. Try again later.');
      }
    }
  );

  server.registerTool(
    'get_attendance_summary',
    {
      title: 'Get Attendance Summary',
      description:
        'Attendance totals per student (present / absent / late, total, rate) and per-group aggregates. Rates are cumulative totals from the latest published snapshot — they cannot be period-filtered. Optional from/to (YYYY-MM-DD) filter only the recent-lessons list (attendance.last) returned per student. Rate counts late as attended: (present+late)/total.',
      inputSchema: z.object({
        from: dateString('Only recent lessons on or after this date (YYYY-MM-DD). Optional.').optional(),
        to: dateString('Only recent lessons on or before this date (YYYY-MM-DD). Optional.').optional()
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
    },
    async ({ from, to }) => {
      if (from !== undefined && !isValidDate(from)) {
        return errorResult('Invalid "from" date — use a real YYYY-MM-DD date.');
      }
      if (to !== undefined && !isValidDate(to)) {
        return errorResult('Invalid "to" date — use a real YYYY-MM-DD date.');
      }
      try {
        const { snapshots: snaps, truncated: snapshotsTruncated } = await listAllSnapshotsDetailed();
        const rateOf = (present: number, late: number, total: number): number | null =>
          total === 0 ? null : Math.round(((present + late) / total) * 10000) / 10000;
        const students = snaps
          .map((snap) => {
            const att = snap.attendance ?? { present: 0, absent: 0, late: 0, last: [] };
            const present = Number(att.present ?? 0) || 0;
            const absent = Number(att.absent ?? 0) || 0;
            const late = Number(att.late ?? 0) || 0;
            const total = present + absent + late;
            const recent = (Array.isArray(att.last) ? att.last : []).filter((e: any) => {
              const date = String(e?.date || '');
              if (from && date < from) return false;
              if (to && date > to) return false;
              return true;
            });
            return {
              studentId: snap.studentId,
              name: snap.student?.name ?? '',
              group: snap.student?.groupName ?? '',
              present,
              absent,
              late,
              total,
              rate: rateOf(present, late, total),
              recent
            };
          })
          .sort((a, b) => a.name.localeCompare(b.name));
        const byGroup = new Map<string, { groupId: string; groupName: string; students: number; present: number; late: number; total: number }>();
        for (const snap of snaps) {
          const att = snap.attendance ?? { present: 0, absent: 0, late: 0 };
          const present = Number(att.present ?? 0) || 0;
          const absent = Number(att.absent ?? 0) || 0;
          const late = Number(att.late ?? 0) || 0;
          const entry = byGroup.get(snap.groupId) ?? {
            groupId: snap.groupId,
            groupName: snap.student?.groupName ?? '',
            students: 0,
            present: 0,
            late: 0,
            total: 0
          };
          entry.students += 1;
          entry.present += present;
          entry.late += late;
          entry.total += present + absent + late;
          byGroup.set(snap.groupId, entry);
        }
        const groups = [...byGroup.values()]
          .map((g) => ({ groupId: g.groupId, groupName: g.groupName, students: g.students, rate: rateOf(g.present, g.late, g.total) }))
          .sort((a, b) => a.groupName.localeCompare(b.groupName));
        return textResult({
          students,
          groups,
          snapshotsTruncated,
          reads: { parent_portal_snapshots: snaps.length },
          scope:
            'Rates are cumulative totals from the latest published snapshot; from/to filters only the recent-lessons list, the totals cannot be period-filtered. Rate counts late as attended: (present+late)/total.'
        });
      } catch {
        return errorResult('Could not read attendance data right now. Try again later.');
      }
    }
  );

  server.registerTool(
    'export_backup',
    {
      title: 'Export Backup',
      description:
        'Export the Firestore-visible data (snapshots, portal-link metadata, homework assignments + submissions, teacher commands, published sets) as one JSON backup. Filters narrow the export: studentId (one student), groupId (one group), section (one of snapshots/tokens/assignments/submissions/commands/sets). Default is SUMMARY mode: teacher note texts (snapshot feedback and taught text, assignment written text, submission answers, command notes) and recording links are removed; pass full: true for the complete data (note texts included). Every call is logged (caller, time, filter, mode). Token VALUES are redacted (metadata only) and phone numbers are stripped. Homework submit credentials (shareToken, attemptSecret), shortId homework links, portalToken, recording/Zoom/Meet links, ownerEmail and answer-key fields are stripped in BOTH modes — full mode never restores them. Full Finance transactions/accounts and raw lessons are device-local and are NOT in this export.',
      inputSchema: z.object({
        studentId: z.string().max(200).min(1).optional().describe('Only data for this student.'),
        groupId: z.string().max(200).min(1).optional().describe('Only data for this group.'),
        section: z
          .enum(EXPORT_SECTIONS)
          .optional()
          .describe('Only this section of the export (snapshots, tokens, assignments, submissions, commands or sets).'),
        full: z
          .boolean()
          .optional()
          .describe('Set true for the full export (note texts included; live links/credentials still stripped). Default false = summary.')
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
    },
    async ({ studentId, groupId, section, full }) => {
      const ownerUid = getOwnerUidOrError();
      if (isErrorResult(ownerUid)) return ownerUid;
      const mode = full === true ? 'full' : 'summary';
      const filter: Record<string, string> = {
        ...(studentId ? { studentId } : {}),
        ...(groupId ? { groupId } : {}),
        ...(section ? { section } : {})
      };
      try {
        const db = getAuthoritativeFirestore();
        const want = (name: ExportSection) => !section || section === name;
        // Group filters resolve through related collections: tokens carry
        // no groupId (resolved via the student's snapshot) and submissions
        // carry no groupId (resolved via their assignment), so those
        // collections are read too when a groupId filter is set, even
        // when the section filter excludes them from the output.
        const snapsDetailed = want('snapshots') || groupId
          ? await listAllSnapshotsDetailed()
          : { snapshots: [] as ParentPortalSnapshotDoc[], truncated: false, docsRead: 0 };
        const allSnaps = snapsDetailed.snapshots;
        const snapshotsTruncated = snapsDetailed.truncated;
        // Review16 #13: redaction secrets must be REAL token values,
        // fetched regardless of the section filter (a bare token in a
        // snapshot note leaks even when tokens are not exported). One
        // query serves metadata + values.
        const {
          tokens: allTokenMeta,
          tokenValues: portalTokenValues,
          truncated: tokensTruncated,
          docsRead: tokensRead
        } = await listPortalTokensForExport(ownerUid);
        const allTokens = want('tokens') ? allTokenMeta : [];
        // Review18 #27: honest truncation from the query probe.
        const { assignments: allAssignments, truncated: assignmentsTruncated } =
          want('assignments') || (section === 'submissions' && !!groupId)
            ? await listAuthoritativeAssignmentsDetailed(ownerUid, { limit: 500 })
            : { assignments: [], truncated: false };
        const {
          submissions: allSubmissions,
          truncated: submissionsTruncated,
          docsRead: submissionsRead
        } = want('submissions')
          ? await listAllSubmissionsByOwner(ownerUid, 500)
          : { submissions: [], truncated: false, docsRead: 0 };
        const commandDocs = want('commands')
          ? (((await db
              .collection(TEACHER_COMMANDS_COLLECTION)
              .where('ownerUid', '==', ownerUid)
              // S8-111: newest first — the old unordered limit+slice
              // dropped an arbitrary 200. Needs the composite index in
              // firestore.indexes.json (publish it).
              .orderBy('createdAt', 'desc')
              .limit(201)
              .get()).docs || []) as any[])
          : [];
        const commandsTruncated = commandDocs.length > 200;
        const allCommands = commandDocs.slice(0, 200).map((d: any) => d.data());
        // Review15 #6: published filtering happens in Firestore, so
        // stranger drafts cannot crowd the export window to zero.
        const { sets: allSets, hasMore: setsTruncated } = want('sets')
          ? await listAuthoritativePublishedSets({ limit: 100 })
          : { sets: [], hasMore: false };

        const snapGroupByStudent = new Map(allSnaps.map((s) => [s.studentId, s.groupId]));
        const assignmentGroupById = new Map(
          allAssignments.map((a: any) => [String(a?.id ?? ''), String(a?.groupId ?? '')])
        );
        const snaps = want('snapshots')
          ? allSnaps.filter(
              (s) => (!studentId || s.studentId === studentId) && (!groupId || s.groupId === groupId)
            )
          : [];
        const tokens = want('tokens')
          ? allTokens.filter((t: any) => {
              const covered = [t.studentId, ...(Array.isArray(t.studentIds) ? t.studentIds : [])];
              return (
                (!studentId || covered.includes(studentId)) &&
                (!groupId || covered.some((id: any) => snapGroupByStudent.get(String(id)) === groupId))
              );
            })
          : [];
        const assignments = want('assignments')
          ? allAssignments.filter(
              (a: any) =>
                (!studentId ||
                  (Array.isArray(a.assignedStudents) &&
                    a.assignedStudents.some((s: any) => s?.id === studentId))) &&
                (!groupId || String(a?.groupId ?? '') === groupId)
            )
          : [];
        const submissions = want('submissions')
          ? allSubmissions.filter(
              (s: any) =>
                (!studentId || String(s?.studentId ?? '') === studentId) &&
                (!groupId || assignmentGroupById.get(String(s?.assignmentId ?? '')) === groupId)
            )
          : [];
        const commands = want('commands')
          ? allCommands.filter((c: any) => {
              const p = c?.payload ?? {};
              const studentIds = [p.studentId, ...(Array.isArray(p.studentIds) ? p.studentIds : [])];
              const groupIds = [p.groupId, p.toGroupId];
              return (
                (!studentId || studentIds.includes(studentId)) && (!groupId || groupIds.includes(groupId))
              );
            })
          : [];
        // Sets are shared learning content, not scoped to a student or
        // group: a student/group filter leaves them unfiltered.
        const sets = want('sets') ? allSets : [];

        const tokenMeta = tokens.map((t) => ({
          studentId: t.studentId,
          ...(t.studentIds ? { studentIds: t.studentIds } : {}),
          createdAt: t.createdAt,
          revoked: t.revoked,
          lastSnapshotAt: t.lastSnapshotAt
        }));
        const outSnaps = mode === 'summary' ? snaps.map(summarizeSnapshot) : snaps;
        // N9-C1: credentials + answer keys are stripped in BOTH modes —
        // stripCredentialKeys runs over the assembled export last, after
        // the summary/phone strips, so no mode can leak them.
        const outData = stripCredentialKeys(
          {
          snapshots: stripPhoneKeys(outSnaps),
          tokens: tokenMeta,
          assignments: stripPhoneKeys(
            mode === 'summary' ? assignments.map((a: any) => summarizeExportValue(a)) : assignments
          ),
          submissions: stripPhoneKeys(
            mode === 'summary' ? submissions.map((s: any) => summarizeExportValue(s)) : submissions
          ),
          commands: stripPhoneKeys(
            mode === 'summary' ? commands.map((c: any) => summarizeExportValue(c)) : commands
          ),
          sets: stripPhoneKeys(sets)
          },
          // #39 + Review16 #13: portal token values never enter the
          // output, but a bare copy inside a note must still be
          // redacted. (The old list read t.token off metadata rows
          // that never carry it — always empty strings.)
          portalTokenValues
        ) as {
          snapshots: unknown;
          tokens: unknown;
          assignments: unknown;
          submissions: unknown;
          commands: unknown;
          sets: unknown;
        };
        const counts = {
          snapshots: { count: outSnaps.length, reads: allSnaps.length },
          tokens: { count: tokenMeta.length, reads: allTokens.length },
          assignments: { count: assignments.length, reads: allAssignments.length },
          submissions: { count: submissions.length, reads: submissionsRead },
          commands: { count: commands.length, reads: commandDocs.length },
          sets: { count: sets.length, reads: allSets.length }
        };
        const scopedMatched =
          snaps.length + tokens.length + assignments.length + submissions.length + commands.length;
        const scopeParts = [
          'Firestore-visible data only. Full Finance transactions/accounts and raw lessons are device-local and are NOT in this export; groups appear only as snapshot groupId/groupName (no groups collection exists). Token values are redacted. Homework credentials (shareToken, attemptSecret), shortId links, portalToken, recording/Zoom/Meet links, ownerEmail and answer-key fields are stripped in both modes.',
          mode === 'summary'
            ? 'Summary mode (default): teacher note texts are removed; pass full: true for the complete export. Recording/Zoom links and shortId links are removed in both modes.'
            : 'Full mode: note texts are included. Recording/Zoom links and shortId links are still removed.',
          section ? `Section filter: only the "${section}" section is included.` : '',
          studentId || groupId
            ? 'Sets are shared learning content, not scoped to a student or group, and are included unfiltered.'
            : '',
          (studentId || groupId) && scopedMatched === 0
            ? `No data matched the filter${studentId ? ` for student ${studentId}` : ''}${groupId ? ` in group ${groupId}` : ''}.`
            : ''
        ];
        console.log(
          `[mcp] export_backup client=${clientId} mode=${mode} filter=${JSON.stringify(filter)} counts=${JSON.stringify({
            snapshots: outSnaps.length,
            tokens: tokenMeta.length,
            assignments: assignments.length,
            submissions: submissions.length,
            commands: commands.length,
            sets: sets.length
          })} at=${new Date().toISOString()}`
        );
        return textResult({
          exportedAt: new Date().toISOString(),
          mode,
          filter,
          collections: counts,
          // Review18 #26: tokens join the truncation map — a partial
          // token list must never present as a complete backup.
          truncated: { snapshots: snapshotsTruncated, submissions: submissionsTruncated, commands: commandsTruncated, sets: setsTruncated, assignments: assignmentsTruncated, tokens: tokensTruncated },
          data: outData,
          reads: {
            parent_portal_snapshots: allSnaps.length,
            parent_portal_tokens: tokensRead,
            homework_assignments: allAssignments.length,
            homework_submissions: submissionsRead,
            teacher_commands: commandDocs.length,
            lernstudio_sets: allSets.length
          },
          scope: scopeParts.filter(Boolean).join(' ')
        });
      } catch {
        return errorResult('Could not export data right now. Try again later.');
      }
    }
  );

  server.registerTool(
    'list_portal_links',
    {
      title: 'List Portal Links',
      description:
        'Metadata of every parent-portal link (one row per student covered by a link — a family link appears once per child): student, creation time, revoked flag, last snapshot time, whether a snapshot exists. Link metadata only — the token/link itself is never returned.',
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
    },
    async () => {
      const ownerUid = getOwnerUidOrError();
      if (isErrorResult(ownerUid)) return ownerUid;
      try {
        // Review18 #26: surface truncation instead of silently
        // dropping links past the 500-doc cap.
        const { tokens, truncated: tokensTruncated, docsRead: tokensRead } =
          await listPortalTokensByOwnerDetailed(ownerUid);
        // Lazy snapshot read, like get_pending_commands: only when at
        // least one token exists, and only to resolve student names.
        let byStudentId: Map<string, ParentPortalSnapshotDoc> | null = null;
        let snapshotsRead = 0;
        let snapshotsTruncated = false;
        if (tokens.length > 0) {
          const detailed = await listAllSnapshotsDetailed();
          const snaps = detailed.snapshots;
          snapshotsTruncated = detailed.truncated;
          snapshotsRead = snaps.length;
          byStudentId = new Map(snaps.map((s) => [s.studentId, s]));
        }
        const links: Array<{
          studentId: string;
          studentName: string | null;
          createdAt: string;
          revoked: boolean;
          lastSnapshotAt: string | null;
          hasSnapshot: boolean;
        }> = [];
        for (const token of tokens) {
          const covered = [token.studentId, ...(token.studentIds ?? [])].filter(
            (id, idx, arr) => id && arr.indexOf(id) === idx
          );
          for (const studentId of covered) {
            const snap = byStudentId?.get(studentId);
            links.push({
              studentId,
              studentName: snap ? (snap.student?.name ?? '') : null,
              createdAt: token.createdAt,
              revoked: token.revoked,
              lastSnapshotAt: token.lastSnapshotAt,
              hasSnapshot: Boolean(snap)
            });
          }
        }
        links.sort((a, b) => (a.studentName ?? a.studentId).localeCompare(b.studentName ?? b.studentId));
        return textResult({
          links,
          count: links.length,
          activeCount: links.filter((l) => l.revoked !== true).length,
          truncated: tokensTruncated || snapshotsTruncated,
          snapshotsTruncated,
          reads: { parent_portal_tokens: tokensRead, parent_portal_snapshots: snapshotsRead },
          scope:
            'Link metadata only — the token/link itself is never returned.' +
            (tokensTruncated
              ? ' The token list was capped at 500 docs — older/revoked links beyond the cap are not shown.'
              : '')
        });
      } catch {
        return errorResult('Could not list portal links right now. Try again later.');
      }
    }
  );

  server.registerTool(
    'get_pending_commands',
    {
      title: 'Get Pending Commands',
      description:
        'Commands waiting for the teacher\'s on-device confirmation: live (unexpired) pending commands from the teacher_commands inbox, oldest first. Returns command id, type, student (best-effort id + name), minimised command details, and creation time. Phone numbers and links/tokens are stripped/redacted from the details at any depth and long texts are truncated. Read-only: it only reads — it never writes or changes any command.',
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
    },
    async () => {
      // Fail closed, exactly like queueTeacherCommand: without the
      // teacher's uid the inbox cannot be scoped to its owner.
      const ownerUid = process.env.MCP_TEACHER_UID;
      if (typeof ownerUid !== 'string' || ownerUid.trim().length === 0) {
        return errorResult(
          'MCP_TEACHER_UID is not configured on the server, so pending commands cannot be listed. Ask the teacher to set it and try again.'
        );
      }
      try {
        // S8-110 + Review17 #28: owner-scoped, expiry-filtered and
        // bounded in the query itself (see listLivePendingTeacherCommands).
        const live = await listLivePendingTeacherCommands(ownerUid.trim());
        // Resolve payload.studentId -> {id, name} from the snapshots, only
        // when at least one live command actually carries a studentId.
        let byStudentId: Map<string, ParentPortalSnapshotDoc> | null = null;
        let snapshotsTruncated = false;
        const resolveStudent = async (
          payload: Record<string, unknown>
        ): Promise<{ id: string | null; name: string } | null> => {
          const studentId = typeof payload.studentId === 'string' ? payload.studentId : '';
          const studentName = typeof payload.studentName === 'string' ? payload.studentName : '';
          if (studentId) {
            if (!byStudentId) {
              const detailed = await listAllSnapshotsDetailed();
              snapshotsTruncated = detailed.truncated;
              byStudentId = new Map(detailed.snapshots.map((s) => [s.studentId, s]));
            }
            const found = byStudentId.get(studentId);
            if (found) return { id: found.studentId, name: found.student?.name ?? '' };
            return { id: studentId, name: studentName };
          }
          if (studentName) return { id: null, name: studentName };
          return null;
        };
        const commands = [];
        for (const doc of live) {
          const payload =
            doc.payload && typeof doc.payload === 'object' ? (doc.payload as Record<string, unknown>) : {};
          commands.push({
            commandId: doc.id,
            type: doc.type,
            createdBy: typeof doc.createdBy === 'string' ? doc.createdBy : null,
            student: await resolveStudent(payload),
            // Review18 #24: stripCredentialKeys first so credential
            // VALUES copied bare into a note are redacted too, then
            // the minimiser caps depth/length and redacts links.
            details: redactPendingCommandDetails(stripCredentialKeys(stripPhoneKeys(payload))),
            createdAt: doc.createdAt
          });
        }
        return textResult({ commands, snapshotsTruncated });
      } catch {
        return errorResult('Could not read pending commands right now. Try again later.');
      }
    }
  );

  // ---- Write tools (27): one per enabled TEACHER_COMMAND_TYPES entry ------
  // Each tool only queues a command doc; execution needs the teacher's
  // on-device tap. Input schemas mirror TeacherCommandPayloads.

  /**
   * cancel_pending_command queues like the others, but first embeds a
   * best-effort targetSummary {type, studentName, createdAt} into the
   * queued payload so the confirmation card can show WHAT is being
   * cancelled. The target is read with the same pending + owner +
   * unexpired filter as get_pending_commands; if it is not found/pending
   * at queue time, the command is still queued with targetSummary null
   * and the executor fails honestly. The executor NEVER trusts
   * targetSummary for the decision — it re-reads the live status.
   */
  async function queueCancelPendingCommand(
    args: Record<string, unknown>
  ): Promise<ToolTextResult> {
    const ownerUid = process.env.MCP_TEACHER_UID;
    if (typeof ownerUid !== 'string' || ownerUid.trim().length === 0) {
      return queueTeacherCommand(clientId, 'cancel_pending_command', args);
    }
    const targetCommandId = String(args.targetCommandId ?? '');
    // Review14 #31: an id with '/' would address a subcollection.
    if (!targetCommandId || targetCommandId.includes('/') || targetCommandId.length > 256) {
      return queueTeacherCommand(clientId, 'cancel_pending_command', args);
    }
    let targetSummary: { type: string; studentName: string | null; createdAt: string } | null = null;
    try {
      const db = getAuthoritativeFirestore();
      const targetSnap = await db.collection(TEACHER_COMMANDS_COLLECTION).doc(targetCommandId).get();
      if (targetSnap.exists) {
        const doc: any = targetSnap.data() || {};
        const expiresMs = Date.parse(String(doc.expiresAt ?? ''));
        const isLivePending =
          doc.status === 'pending' &&
          doc.ownerUid === ownerUid.trim() &&
          Number.isFinite(expiresMs) &&
          expiresMs > Date.now();
        if (isLivePending) {
          const payload =
            doc.payload && typeof doc.payload === 'object' ? (doc.payload as Record<string, unknown>) : {};
          let studentName: string | null = null;
          if (typeof payload.studentName === 'string' && payload.studentName) {
            studentName = payload.studentName;
          } else if (typeof payload.studentId === 'string' && payload.studentId) {
            const snaps = await listAllSnapshots();
            const found = snaps.find((s) => s.studentId === payload.studentId);
            studentName = found ? (found.student?.name ?? null) : null;
          }
          targetSummary = {
            type: String(doc.type ?? ''),
            studentName,
            createdAt: String(doc.createdAt ?? '')
          };
        }
      }
    } catch {
      // Best-effort only: a failed lookup must not block queueing.
      targetSummary = null;
    }
    return queueTeacherCommand(clientId, 'cancel_pending_command', { ...args, targetSummary });
  }

  // Team38: destructive write tools must SAY so — MCP clients use
  // destructiveHint for auto-approval decisions, and claiming false
  // for deletes/cancels/link-regeneration invited silent queueing.
  const DESTRUCTIVE_COMMAND_TYPES = new Set<TeacherCommandType>([
    'promote_students',
    'cancel_lesson',
    'delete_lesson',
    'delete_payment_record',
    'delete_set_word',
    'regenerate_portal_link',
    'cancel_pending_command',
    'update_payment_record',
    'move_student_to_group'
  ]);
  for (const def of WRITE_TOOL_DEFS) {
    server.registerTool(
      def.type,
      {
        title: def.title,
        description: def.description,
        inputSchema: def.inputSchema,
        annotations: {
          readOnlyHint: false,
          destructiveHint: DESTRUCTIVE_COMMAND_TYPES.has(def.type),
          idempotentHint: false,
          openWorldHint: false
        }
      },
      async (args) =>
        def.type === 'cancel_pending_command'
          ? queueCancelPendingCommand(args as Record<string, unknown>)
          : queueTeacherCommand(clientId, def.type, args as Record<string, unknown>)
    );
  }

  return server;
}

// ============================================================================
// Express mount: POST /api/mcp only; GET (and any other method) -> 405.
// Auth + rate limit run here, before the MCP handler.
// ============================================================================

export async function handleMcpRequest(req: any, res: any): Promise<void> {
  try {
    // Team38: exact path only. app.use('/api/mcp') also matches
    // /api/mcp/<anything>; those subpaths are not MCP endpoints.
    const rawPath = String(req.originalUrl || req.url || '/api/mcp').split('?')[0];
    if (rawPath !== '/api/mcp' && rawPath !== '/api/mcp/') {
      res.status(404).json({ error: 'Not found.' });
      return;
    }
    // POST only — the Streamable HTTP endpoint has no GET/DELETE semantics.
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      res.status(405).json({ error: 'Method not allowed — POST /api/mcp only.' });
      return;
    }

    // Rate limit (60/min/IP) before auth, so floods never reach the compare.
    const rateCheck = checkMcpRateLimit(getMcpClientIp(req));
    if (!rateCheck.allowed) {
      res.setHeader('Retry-After', String(rateCheck.retryAfterSeconds || 60));
      res.status(429).json({ error: 'Too many requests — wait a minute and try again.' });
      return;
    }

    // Fail closed: no tokens configured -> reject everything.
    if (!isMcpAuthConfigured()) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }
    const clientId = authenticateMcpRequest(req);
    if (!clientId) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }

    // Per-request handler: the factory closes over the authenticated
    // client id (for createdBy), and createMcpHandler builds a fresh
    // McpServer for this one request (stateless, no session storage).
    const handler = createMcpHandler(() => createMcpServer(clientId), {
      onerror: (error) => {
        // Reporting only — never log tokens (none reach this path anyway).
        console.error('MCP handler error:', error?.message || error);
      }
    });

    // Adapt Express req/res to the web-standard fetch handler. The body
    // was already parsed by express.json() — pass it as parsedBody so the
    // handler never re-reads the stream.
    const protocol = req.protocol || 'http';
    const host = typeof req.get === 'function' ? req.get('host') : req.headers?.host;
    const url = `${protocol}://${host || 'localhost'}${req.originalUrl || req.url || '/api/mcp'}`;
    const headers = new Headers();
    for (const [key, value] of Object.entries(req.headers || {})) {
      if (typeof value === 'string') headers.set(key, value);
      else if (Array.isArray(value)) headers.set(key, value.join(', '));
    }
    const webRequest = new Request(url, { method: 'POST', headers });
    const webResponse = await handler.fetch(webRequest, { parsedBody: req.body });

    res.status(webResponse.status);
    webResponse.headers.forEach((value: string, key: string) => {
      if (key.toLowerCase() === 'content-length') return;
      res.setHeader(key, value);
    });
    const bodyText = await webResponse.text();
    res.send(bodyText);
  } catch (err) {
    // Generic 500 — never leak internals (or tokens) in the response.
    console.error('MCP endpoint error:', err instanceof Error ? err.message : err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Internal error.' });
    } else {
      try {
        res.end();
      } catch {}
    }
  }
}
