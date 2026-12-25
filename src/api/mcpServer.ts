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
  SET_STUDENT_CURRICULUMS_MAX_BATCH,
  SET_STUDENT_SCHOOLS_MAX_BATCH,
  STUDENT_CURRICULUM_TYPE_MAX_CHARS,
  STUDENT_SCHOOL_MAX_CHARS,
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
    return typeof value === 'string' && value.length > 0;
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
  const match = /^Bearer\s+(.+)$/.exec(header.trim());
  if (!match) return null;
  const presented = match[1].trim();
  if (!presented) return null;
  for (const { envVar, clientId } of MCP_CLIENT_TOKENS) {
    const expected = process.env[envVar];
    if (typeof expected === 'string' && expected.length > 0 && tokensEqual(presented, expected)) {
      return clientId;
    }
  }
  return null;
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
  evictStaleMcpRateLimitBuckets(cutoff);
  const existing = (mcpRateLimitBuckets.get(bucketKey) || []).filter((ts) => ts > cutoff);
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
 * The student's school as published in the snapshot (student.school).
 * Snapshots published before the field existed lack it — those read as
 * null, never invented; the value appears after one republication.
 */
function studentSchoolOfSnapshot(snap: ParentPortalSnapshotDoc): string | null {
  const school = (snap.student as { school?: unknown } | undefined)?.school;
  return typeof school === 'string' && school.trim() ? school.trim() : null;
}

/**
 * The student's curriculum type as published in the snapshot
 * (student.curriculumType), same rule as school: snapshots published
 * before the field existed lack it — those read as null, never
 * invented; the value appears after one republication.
 */
function studentCurriculumTypeOfSnapshot(snap: ParentPortalSnapshotDoc): string | null {
  const curriculumType = (snap.student as { curriculumType?: unknown } | undefined)?.curriculumType;
  return typeof curriculumType === 'string' && curriculumType.trim() ? curriculumType.trim() : null;
}

/**
 * list_students allowlist: ONLY id / name / grade / level / group / school / curriculumType.
 * Never phone numbers, payment details, or tokens.
 */
function studentSummary(snap: ParentPortalSnapshotDoc): {
  id: string;
  name: string;
  grade: string | null;
  level: string | null;
  group: string;
  school: string | null;
  curriculumType: string | null;
} {
  return {
    id: snap.studentId,
    name: snap.student?.name ?? '',
    grade: snap.student?.grade ?? null,
    level: snap.level?.current ?? null,
    group: snap.student?.groupName ?? '',
    school: studentSchoolOfSnapshot(snap),
    curriculumType: studentCurriculumTypeOfSnapshot(snap)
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
// Write path: one queue handler shared by all 29 command tools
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
  let total = 0;
  const stack: unknown[] = [payload];
  let nodes = 0;
  while (stack.length > 0) {
    const v = stack.pop();
    if (++nodes > 5000) return false;
    if (typeof v === 'string') {
      if (v.length > TEACHER_COMMAND_MAX_STRING_CHARS) return false;
      total += v.length;
      if (total > TEACHER_COMMAND_MAX_PAYLOAD_CHARS) return false;
    } else if (Array.isArray(v)) {
      if (v.length > 500) return false;
      stack.push(...v);
    } else if (v && typeof v === 'object') {
      stack.push(...Object.values(v as Record<string, unknown>));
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
      school: z
        .string()
        .trim()
        .min(1)
        .max(STUDENT_SCHOOL_MAX_CHARS)
        .optional()
        .describe("Student's school name (free text), if known."),
      curriculumType: z
        .string()
        .trim()
        .min(1)
        .max(STUDENT_CURRICULUM_TYPE_MAX_CHARS)
        .optional()
        .describe("Student's curriculum type / book series (free text, e.g. Dabei), if known. Never invent one."),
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
    description: `Queue editing a student's data (name, parent phone, package price, payment plan, bundle size, school, curriculumType, notes). packagePrice is the student's package price (customBundlePrice). school is the student's school name (free text); an empty school clears it. curriculumType is the student's curriculum type / book series (free text, e.g. Dabei); an empty curriculumType clears it. Never invent a curriculumType. Each changed field is shown old → new in the on-device confirmation. ${QUEUE_NOTE}`,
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
        school: z
          .string()
          .trim()
          .max(STUDENT_SCHOOL_MAX_CHARS)
          .optional()
          .describe("New school name (free text). An empty string clears the stored school."),
        curriculumType: z
          .string()
          .trim()
          .max(STUDENT_CURRICULUM_TYPE_MAX_CHARS)
          .optional()
          .describe('New curriculum type / book series (free text, e.g. Dabei). An empty string clears the stored curriculum type.'),
        notes: z.string().max(2000).optional().describe('New notes.')
      })
      .refine(
        (v) =>
          v.name !== undefined ||
          v.parentPhone !== undefined ||
          v.packagePrice !== undefined ||
          v.paymentPlan !== undefined ||
          v.bundleSize !== undefined ||
          v.school !== undefined ||
          v.curriculumType !== undefined ||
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
    type: 'set_student_schools',
    title: 'Set Student Schools',
    description: `Queue setting the school of existing students in ONE confirmation batch of at most ${SET_STUDENT_SCHOOLS_MAX_BATCH} students — the card lists every student with old school → new school before anything is saved. Backfill in batches: a list longer than ${SET_STUDENT_SCHOOLS_MAX_BATCH} is refused, so split a larger backfill into batches of ${SET_STUDENT_SCHOOLS_MAX_BATCH} or fewer and queue each batch separately (one confirmation card per batch). All-or-nothing: an unknown or archived studentId refuses the whole batch and nothing changes. Each studentId may appear once per batch. Clearing a school is update_student with school: "". ${QUEUE_NOTE}`,
    inputSchema: z.object({
      entries: z
        .array(
          z.object({
            studentId: z.string().max(200).min(1).describe('Student id (from list_students).'),
            school: z
              .string()
              .trim()
              .min(1)
              .max(STUDENT_SCHOOL_MAX_CHARS)
              .describe("The student's school name (free text).")
          })
        )
        .min(1, 'Give at least one student.')
        .max(
          SET_STUDENT_SCHOOLS_MAX_BATCH,
          `At most ${SET_STUDENT_SCHOOLS_MAX_BATCH} students per batch — split larger backfills into batches of ${SET_STUDENT_SCHOOLS_MAX_BATCH} or fewer and queue each batch separately.`
        )
        .refine((v) => new Set(v.map((e) => e.studentId)).size === v.length, {
          message: 'Each studentId may appear once per batch.'
        })
        .describe(`Students and their schools, 1-${SET_STUDENT_SCHOOLS_MAX_BATCH} per batch.`)
    })
  },
  {
    type: 'set_student_curriculums',
    title: 'Set Student Curriculums',
    description: `Queue setting the curriculum type of existing students in ONE confirmation batch of at most ${SET_STUDENT_CURRICULUMS_MAX_BATCH} students — the card lists every student with old curriculum type → new curriculum type before anything is saved. Backfill in batches: a list longer than ${SET_STUDENT_CURRICULUMS_MAX_BATCH} is refused, so split a larger backfill into batches of ${SET_STUDENT_CURRICULUMS_MAX_BATCH} or fewer and queue each batch separately (one confirmation card per batch). All-or-nothing: an unknown or archived studentId refuses the whole batch and nothing changes. Each studentId may appear once per batch. Never invent a curriculum type — only record what the teacher said. Clearing a curriculum type is update_student with curriculumType: "". ${QUEUE_NOTE}`,
    inputSchema: z.object({
      entries: z
        .array(
          z.object({
            studentId: z.string().max(200).min(1).describe('Student id (from list_students).'),
            curriculumType: z
              .string()
              .trim()
              .min(1)
              .max(STUDENT_CURRICULUM_TYPE_MAX_CHARS)
              .describe("The student's curriculum type / book series (free text, e.g. Dabei).")
          })
        )
        .min(1, 'Give at least one student.')
        .max(
          SET_STUDENT_CURRICULUMS_MAX_BATCH,
          `At most ${SET_STUDENT_CURRICULUMS_MAX_BATCH} students per batch — split larger backfills into batches of ${SET_STUDENT_CURRICULUMS_MAX_BATCH} or fewer and queue each batch separately.`
        )
        .refine((v) => new Set(v.map((e) => e.studentId)).size === v.length, {
          message: 'Each studentId may appear once per batch.'
        })
        .describe(`Students and their curriculum types, 1-${SET_STUDENT_CURRICULUMS_MAX_BATCH} per batch.`)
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
  'groupInviteLink'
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
  if (/token|secret|password|passwd|api[-_]?key|private[-_]?key|credential|bearer/i.test(key)) return true;
  // CROSS165-X10: auth/cookie/session/otp/pin and *Key variants
  // (authorization, cookie, sessionId, authKey, encryptionKey,
  // signingKey, accessKey, pinCode, otpCode) survived the substring
  // list above. Anchored so author/keyboard/categoryKey stay.
  if (/(^|[_-])(auth|authorization|cookie|session|otp|pin)([_-]|$)/i.test(key)) return true;
  if (/(auth|authorization|cookie|session|otp|pin)(key|code|id|value)$/i.test(key)) return true;
  return /(?:api|private|secret|access|encryption|signing|master|ssh|auth|session)[-_]?key(?:id|value)?$/i.test(key);
}

/**
 * Review 2026-12-14 #35: the same live links can hide inside free-text
 * string values (a note/description/answer carrying a Zoom join URL or
 * a Grain recording URL under an innocent key). Redact those URLs in
 * every exported string, in both modes.
 */
function redactLiveLinksFromText(value: string): string {
  return value
    // Tenth review: YouTube (unlisted recording links), Telegram invite/
    // channel links, Dailymotion, parent-portal token links and
    // homework short links hid in free text under innocent keys.
    .replace(
      /https?:\/\/[^\s"']*(?:zoom\.us|grain\.com|meet\.google\.com|youtube\.com|youtu\.be|t\.me|telegram\.me|dailymotion\.com|dai\.ly|chat\.whatsapp\.com|whatsapp\.com\/channel)[^\s"']*/gi,
      '[link-redacted]'
    )
    // calendar #7: scheme-less WhatsApp group invite / channel links.
    .replace(/(?:https?:\/\/)?chat\.whatsapp\.com\/[^\s"']*/gi, '[link-redacted]')
    .replace(/(?:https?:\/\/)?(?:www\.)?whatsapp\.com\/channel\/[^\s"']*/gi, '[link-redacted]')
    // Review 2026-12-15 P3-40: scheme-less spellings of the same live
    // links (youtube.com/watch?v=…, youtu.be/…, t.me/…, grain.com/…,
    // meet.google.com/…, dailymotion.com/…, dai.ly/…, zoom.us/…)
    // survived because only zoom.us had a scheme-less pattern.
    .replace(
      /(?:https?:\/\/)?(?:www\.)?(?:[a-z0-9-]+\.)?(?:zoom\.us|grain\.com|meet\.google\.com|youtube\.com|youtu\.be|t\.me|telegram\.me|dailymotion\.com|dai\.ly)\/[^\s"']*/gi,
      '[link-redacted]'
    )
    .replace(/https?:\/\/[^\s"']*(?:\/parent\b|portal[^\s"']*[?&]token=|Herr-Abdul-rahman\/[A-Za-z0-9]{6,10}\b)[^\s"']*/gi, '[link-redacted]')
    // P3-40: scheme-less portal/short links on any host
    // (example.com/parent?token=…, example.com/Herr-Abdul-rahman/AbC123).
    .replace(
      /(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[^\s"'?#]*)?(?:\?[^\s"']*token=[^\s"']*|\/parent\b[^\s"']*|\/Herr-Abdul-rahman\/[A-Za-z0-9]{6,10}\b[^\s"']*)/gi,
      '[link-redacted]'
    )
    .replace(/\bHerr-Abdul-rahman\/[A-Za-z0-9]{6,10}\b/g, '[link-redacted]')
    // Review14 #39: bare credentials in free text (no link, no key):
    // Grain PATs, Bearer headers, JWTs, and labelled token/secret pairs.
    .replace(/\bgrain_pat_[A-Za-z0-9._~+/=-]+/gi, '[token-redacted]')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, 'Bearer [token-redacted]')
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, '[token-redacted]')
    // FIX165-J (team15 P3): camelCase/compound labels (accessToken: …,
    // clientSecret=…, "refreshToken": "…") evaded the \b-anchored
    // exact-label pattern. Any label containing a credential word,
    // optionally quoted (JSON), is redacted.
    .replace(
      // CROSS165-X10: authorization/cookie/bearer/session/auth-key
      // labels too (bearer: <value> evaded the Bearer<space> pattern).
      /\b([A-Za-z0-9_-]*(?:token|secret|password|passwd|api[_-]?key|private[_-]?key|credential|authorization|cookie|bearer|session|(?:auth|encryption|signing|access|master|ssh)[_-]?key)[A-Za-z0-9_-]*)["']?\s*[:=]\s*["']?[^\s"',}]+/gi,
      '$1=[token-redacted]'
    )
    .replace(/([?&](?:token|shareToken|portalToken)=)[^&\s"']+/gi, '$1[token-redacted]');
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
  const sep = '[\\s.\\-()]*';
  const digit = '[0-9\\u0660-\\u0669\\u06F0-\\u06F9]';
  const phonePattern = new RegExp(
    `(?<![0-9\\u0660-\\u0669\\u06F0-\\u06F9])(?:\\+?(?:20|\\u0662\\u0660|\\u06F2\\u06F0)|(?:0020|\\u0660\\u0660\\u0662\\u0660|\\u06F0\\u06F0\\u06F2\\u06F0)|[0\\u0660\\u06F0])?${sep}[1\\u0661\\u06F1]${digit}(?:${sep}${digit}){8}(?![0-9\\u0660-\\u0669\\u06F0-\\u06F9])`,
    'g'
  );
  return value
    .replace(/(?:https?:\/\/)?wa\.me\/[^\s"']+/gi, '[phone-redacted]')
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
      const collectStrings = (v: unknown, d: number): void => {
        if (d > 30 || out.size >= 5000) return;
        if (typeof v === 'string') {
          if (v.trim().length >= 6) out.add(v.trim());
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
        out[key] = walk(val);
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
      out[key] = summarizeExportValue(val);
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
      // Review18 #24: answer-key/credential keys (correctAnswer,
      // acceptedAnswers, shortId, recordings, explanation*, ...) are
      // redacted too — a pending create-set/create-homework command
      // must not hand its answer key to another MCP client.
      if (/phone|link|url|token|secret|password|pwd/i.test(key) || isCredentialExportKey(key)) {
        out[key] = '[redacted]';
        continue;
      }
      out[key] = redactPendingCommandDetails(val, depth + 1);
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
        'List every student with id, name, grade, level, group, school and curriculumType (school/curriculumType are null when none is recorded yet). Use this first to get valid student ids for the other tools. Returns only id/name/grade/level/group/school/curriculumType — never phone numbers, payment details, or tokens.',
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
        'Get one student\'s snapshot: school (student.school, null when none is recorded yet), curriculumType (student.curriculumType, null when none is recorded yet), attendance, homework, payment status, grades, level and next lessons (portal token and recording links are never returned here — use list_recordings for recordings). Use list_students to find the studentId.',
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
      const stripped = stripPhoneKeys(stripCredentialKeys(snap)) as Record<string, unknown>;
      // student.school / student.curriculumType are always present in
      // the answer (null when none is recorded / the snapshot predates
      // the field), so a caller never has to guess whether missing
      // means "not recorded".
      const student = (stripped.student ?? {}) as Record<string, unknown>;
      stripped.student = {
        ...student,
        school: studentSchoolOfSnapshot(snap),
        curriculumType: studentCurriculumTypeOfSnapshot(snap)
      };
      return textResult(stripped);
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
            name: String(a?.name ?? ''),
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

  for (const def of WRITE_TOOL_DEFS) {
    server.registerTool(
      def.type,
      {
        title: def.title,
        description: def.description,
        inputSchema: def.inputSchema,
        annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false }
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
