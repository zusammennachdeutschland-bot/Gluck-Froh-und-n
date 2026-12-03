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
  type TeacherCommandDoc,
  type TeacherCommandType
} from '../shared/teacherCommands.js';
import {
  getAuthoritativeFirestore,
  getParentPortalSnapshot,
  listAuthoritativePublishedSets
} from '../server/firebaseAdmin.js';
import type { ParentPortalSnapshotDoc } from '../shared/parentPortalTypes.js';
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

export function __setMcpRateLimitForTesting(maxRequests: number, windowMs = 60000): void {
  mcpRateLimitMaxRequests = Math.max(1, maxRequests);
  mcpRateLimitWindowMs = Math.max(100, windowMs);
  mcpRateLimitBuckets.clear();
}

export function __resetMcpRateLimitForTesting(): void {
  mcpRateLimitMaxRequests = MCP_RATE_LIMIT_MAX;
  mcpRateLimitWindowMs = MCP_RATE_LIMIT_WINDOW_MS;
  mcpRateLimitBuckets.clear();
}

function checkMcpRateLimit(bucketKey: string): { allowed: boolean; retryAfterSeconds?: number } {
  const now = Date.now();
  const cutoff = now - mcpRateLimitWindowMs;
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
    if (forwarded.length > 0) return forwarded[forwarded.length - 1];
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

// ============================================================================
// Read data access (Admin SDK helpers + snapshot collection)
// ============================================================================

async function listAllSnapshots(): Promise<ParentPortalSnapshotDoc[]> {
  const db = getAuthoritativeFirestore();
  const snap = await db.collection('parent_portal_snapshots').get();
  const docs: any[] = snap.docs || [];
  return docs
    .map((d: any) => d.data())
    .filter((s: any) => s && typeof s.studentId === 'string' && s.student && typeof s.student.name === 'string');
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
  let snap: ParentPortalSnapshotDoc | null;
  try {
    snap = await getParentPortalSnapshot(studentId);
  } catch {
    return errorResult('Could not read student data right now. Try again later.');
  }
  if (!snap) return errorResult(UNKNOWN_STUDENT_ERROR);
  return snap;
}

/** Narrow the loadSnapshotOrError union: `in` alone cannot narrow an
 * optional property, so check the value explicitly. */
function isToolError(value: ParentPortalSnapshotDoc | ToolTextResult): value is ToolTextResult {
  return (value as ToolTextResult).isError === true;
}

// ============================================================================
// Write path: one queue handler shared by all 17 command tools
// ============================================================================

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
  const now = new Date();
  const doc: TeacherCommandDoc = {
    id: crypto.randomUUID(),
    type,
    payload,
    status: 'pending',
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + TEACHER_COMMAND_TTL_MS).toISOString(),
    createdBy: clientId,
    ownerUid: ownerUid.trim()
  };
  try {
    const db = getAuthoritativeFirestore();
    await db.collection(TEACHER_COMMANDS_COLLECTION).doc(doc.id).set(doc);
  } catch {
    return errorResult('Could not queue the command right now — nothing was written. Try again later.');
  }
  return textResult({
    commandId: doc.id,
    status: 'pending',
    note: 'awaits the teacher confirmation on the device'
  });
}

// ============================================================================
// Input schemas
// ============================================================================

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const dateString = (description: string) =>
  z.string().regex(DATE_RE, 'Use YYYY-MM-DD.').describe(description);

// GradeLevel values copied from src/types/index.ts (keep in sync).
const GRADE_LEVELS: GradeLevel[] = [
  'Grade 1', 'Grade 2', 'Grade 3', 'Grade 4', 'Grade 5', 'Grade 6',
  'Grade 7', 'Grade 8', 'Grade 9', 'Grade 10', 'Grade 11', 'Grade 12',
  'Klasse 5', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'
];
const gradeLevelSchema = z.enum(GRADE_LEVELS as [GradeLevel, ...GradeLevel[]]);

const studentOrGroupSchema = z
  .object({
    studentId: z.string().min(1).optional().describe('Student id (from list_students).'),
    groupId: z.string().min(1).optional().describe('Group id (from get_student).')
  })
  .refine((v) => Boolean(v.studentId || v.groupId), {
    message: 'Give studentId or groupId (or both).'
  });

const QUEUE_NOTE =
  'This only queues the command in Firestore — nothing changes until the teacher confirms it on the device (on-device confirmation card).';

// One entry per TEACHER_COMMAND_TYPES value. The input schema mirrors
// TeacherCommandPayloads for that type (see src/shared/teacherCommands.ts).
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
        .array(z.string().min(1))
        .optional()
        .describe('Student ids to exclude from the promotion (e.g. students who repeat the grade).')
    })
  },
  {
    type: 'change_group_time',
    title: 'Change Group Time',
    description: `Queue changing a group's weekday and time. ${QUEUE_NOTE}`,
    inputSchema: z.object({
      groupId: z.string().min(1).describe('Group id (from get_student).'),
      weekday: z.number().int().min(0).max(6).describe('Weekday: 0 = Sunday, 1 = Monday, …, 6 = Saturday.'),
      time: z.string().min(1).describe('New lesson time, e.g. "15:00".')
    })
  },
  {
    type: 'record_payment',
    title: 'Record Payment',
    description: `Queue recording that a student paid. The amount and student are shown in the on-device confirmation — this is money, so confirmation is mandatory. A 0 amount is rejected: a 0-amount lesson can never be marked paid. ${QUEUE_NOTE}`,
    inputSchema: z.object({
      studentId: z.string().min(1).describe('Student id (from list_students).'),
      amount: z
        .number()
        .finite()
        .positive()
        .describe('Amount paid, in EGP. Must be greater than 0 — 0 is rejected and can never mark a lesson paid.'),
      method: z.string().min(1).optional().describe('Payment method, e.g. "cash".'),
      notes: z.string().optional().describe('Optional note shown in the confirmation.')
    })
  },
  {
    type: 'create_homework',
    title: 'Create Homework',
    description: `Queue creating homework for a group or for specific students. The set and due date are shown in the confirmation. ${QUEUE_NOTE}`,
    inputSchema: z
      .object({
        groupId: z.string().min(1).optional().describe('Group id (from get_student).'),
        studentIds: z.array(z.string().min(1)).optional().describe('Student ids (from list_students).'),
        setId: z.string().min(1).describe('Learning set id (from search_sets).'),
        dueDate: dateString('Due date (YYYY-MM-DD).').optional(),
        title: z.string().min(1).optional().describe('Homework title.')
      })
      .refine((v) => Boolean(v.groupId || (v.studentIds && v.studentIds.length > 0)), {
        message: 'Give groupId or studentIds — homework needs someone to go to.'
      })
  },
  {
    type: 'reschedule_lesson',
    title: 'Reschedule Lesson',
    description: `Queue moving one lesson to a new date (the whole group's schedule is unchanged — use change_group_time for that). ${QUEUE_NOTE}`,
    inputSchema: z.object({
      lessonId: z.string().min(1).describe('Lesson id.'),
      newDate: dateString('New lesson date (YYYY-MM-DD).')
    })
  },
  {
    type: 'cancel_lesson',
    title: 'Cancel Lesson',
    description: `Queue cancelling one lesson. The lesson and group are shown in the confirmation. ${QUEUE_NOTE}`,
    inputSchema: z.object({
      lessonId: z.string().min(1).describe('Lesson id.'),
      notes: z.string().optional().describe('Optional reason shown in the confirmation.')
    })
  },
  {
    type: 'add_student',
    title: 'Add Student',
    description: `Queue adding a new student. All data is shown in the confirmation before anything is saved. ${QUEUE_NOTE}`,
    inputSchema: z.object({
      name: z.string().min(1).describe('Student full name.'),
      grade: gradeLevelSchema.describe('School grade or CEFR level.'),
      groupId: z.string().min(1).optional().describe('Group id to place the student in (from get_student).'),
      parentPhone: z.string().min(1).describe("Parent's phone number (needed for the parent portal link)."),
      phone: z.string().min(1).optional().describe("Student's own phone number, if any.")
    })
  },
  {
    type: 'prepare_parent_reports',
    title: 'Prepare Parent Reports',
    description: `Queue preparing parent reports into the dispatch queue. This only PREPARES them — sending is always the teacher's own tap. ${QUEUE_NOTE}`,
    inputSchema: z.object({
      groupId: z.string().min(1).optional().describe('Group id (from get_student). Omit for all groups.'),
      date: dateString('Report date (YYYY-MM-DD). Omit for today.').optional()
    })
  },
  {
    type: 'generate_certificate',
    title: 'Generate Certificate',
    description: `Queue issuing a certificate PDF for a student who completed a cycle. This only builds the PDF — sending is the teacher's own tap. ${QUEUE_NOTE}`,
    inputSchema: z.object({
      studentId: z.string().min(1).describe('Student id (from list_students).')
    })
  },
  {
    type: 'move_student_to_group',
    title: 'Move Student to Group',
    description: `Queue moving a student from one group to another. ${QUEUE_NOTE}`,
    inputSchema: z.object({
      studentId: z.string().min(1).describe('Student id (from list_students).'),
      toGroupId: z.string().min(1).describe('Destination group id (from get_student).')
    })
  },
  {
    type: 'assign_course_lesson',
    title: 'Assign Course Lesson',
    description: `Queue assigning a lesson from the self-study course as homework. ${QUEUE_NOTE}`,
    inputSchema: z
      .object({
        studentId: z.string().min(1).optional().describe('Student id (from list_students).'),
        groupId: z.string().min(1).optional().describe('Group id (from get_student).'),
        lessonId: z.string().min(1).describe('Course lesson id.')
      })
      .refine((v) => Boolean(v.studentId || v.groupId), {
        message: 'Give studentId or groupId — the lesson needs someone to go to.'
      })
  },
  {
    type: 'extend_homework_deadline',
    title: 'Extend Homework Deadline',
    description: `Queue extending a homework assignment's due date. ${QUEUE_NOTE}`,
    inputSchema: z.object({
      assignmentId: z.string().min(1).describe('Homework assignment id.'),
      newDueDate: dateString('New due date (YYYY-MM-DD).')
    })
  },
  {
    type: 'open_level_for_student',
    title: 'Open Level for Student',
    description: `Queue opening a higher course level (B1/B2, normally closed until the teacher opens it) for one student. ${QUEUE_NOTE}`,
    inputSchema: z.object({
      studentId: z.string().min(1).describe('Student id (from list_students).'),
      level: z.enum(['B1', 'B2']).describe('Level to open for this student.')
    })
  },
  {
    type: 'regenerate_portal_link',
    title: 'Regenerate Portal Link',
    description: `Queue generating a fresh parent-portal link for a student (e.g. when the old link stopped working). ${QUEUE_NOTE}`,
    inputSchema: z.object({
      studentId: z.string().min(1).describe('Student id (from list_students).')
    })
  },
  {
    type: 'send_payment_reminder',
    title: 'Send Payment Reminder',
    description: `Queue preparing a payment reminder in the dispatch queue. This only PREPARES it — sending is always the teacher's own tap. ${QUEUE_NOTE}`,
    inputSchema: z.object({
      studentId: z.string().min(1).describe('Student id (from list_students).')
    })
  },
  {
    type: 'block_date',
    title: 'Block Date',
    description: `Queue recording a holiday — no lessons on that date. ${QUEUE_NOTE}`,
    inputSchema: z.object({
      date: dateString('Date to block (YYYY-MM-DD).'),
      reason: z.string().optional().describe('Optional reason, e.g. "Eid holiday".')
    })
  },
  {
    type: 'create_learning_set',
    title: 'Create Learning Set',
    description: `Queue creating a learning set (words + type + series/grade). The app validates the content on-device before creating (max A2, kids-safe, at most 200 words); the confirmation shows the name, type, word count and the first 5 words. Deep content validation happens on-device — this tool only checks the shape and the 1..200 word count. ${QUEUE_NOTE}`,
    inputSchema: z.object({
      title: z.string().min(1).describe('Set title.'),
      type: z.enum(['vocab', 'verbs', 'grammar', 'mixed']).describe('Set type.'),
      level: gradeLevelSchema.describe('Level of the set.'),
      series: z.string().min(1).optional().describe('Book series, e.g. "Sonnenschein".'),
      grade: gradeLevelSchema.optional().describe('School grade the set is for.'),
      words: z
        .array(
          z.object({
            de: z.string().min(1).describe('German word.'),
            ar: z.string().optional().describe('Arabic gloss.'),
            article: z.string().optional().describe('Article (der/die/das), when the word is a noun.')
          })
        )
        .min(1)
        .max(200)
        .describe('Words in the set: at least 1, at most 200.')
    })
  }
];

// ============================================================================
// Server factory: a fresh McpServer per HTTP request (stateless).
// The matched client id is closed over so write tools can stamp createdBy.
// ============================================================================

export function createMcpServer(clientId: McpClientId): McpServer {
  const server = new McpServer({ name: 'gluck-teacher-mcp', version: '1.0.0' });

  // ---- Read tools (9) ------------------------------------------------------

  /**
   * Strip every key containing 'phone' (case-insensitive) at any depth.
   * Command payloads can carry parentPhone (e.g. add_student) and phone
   * numbers must NEVER be returned by a read tool. Arrays are walked too;
   * primitives pass through unchanged.
   */
  function stripPhoneKeys(value: unknown): unknown {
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
        const snaps = await listAllSnapshots();
        const students = snaps.map(studentSummary).sort((a, b) => a.name.localeCompare(b.name));
        return textResult({ students, count: students.length });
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
        'Get one student\'s full snapshot: attendance, homework, payment status, grades, level, next lessons and past recordings. Use list_students to find the studentId.',
      inputSchema: z.object({
        studentId: z.string().min(1).describe('Student id (from list_students).')
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
    },
    async ({ studentId }) => {
      const snap = await loadSnapshotOrError(studentId);
      if (isToolError(snap)) return snap;
      return textResult(snap);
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
        const snaps = await listAllSnapshots();
        const members = snaps.filter((s) => s.groupId === groupId);
        if (members.length === 0) return errorResult(UNKNOWN_GROUP_ERROR);
        return textResult({
          groupId,
          group: members[0]?.student?.groupName ?? '',
          lessonDate: lessonDate ?? null,
          note: lessonDate
            ? 'Payment snapshots carry the current cycle only; the status shown is the current cycle.'
            : undefined,
          students: members.map(paymentSummary)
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
        if (studentId) {
          const snap = await loadSnapshotOrError(studentId);
          if (isToolError(snap)) return snap;
          snaps = [snap];
        } else {
          snaps = (await listAllSnapshots()).filter((s) => s.groupId === groupId);
          if (snaps.length === 0) return errorResult(UNKNOWN_GROUP_ERROR);
        }
        return textResult({
          students: snaps.map((s) => ({
            studentId: s.studentId,
            name: s.student?.name ?? '',
            recordings: Array.isArray(s.recordings) ? s.recordings : []
          }))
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
        if (studentId) {
          const snap = await loadSnapshotOrError(studentId);
          if (isToolError(snap)) return snap;
          snaps = [snap];
        } else {
          snaps = (await listAllSnapshots()).filter((s) => s.groupId === groupId);
          if (snaps.length === 0) return errorResult(UNKNOWN_GROUP_ERROR);
        }
        return textResult({
          students: snaps.map((s) => ({
            studentId: s.studentId,
            name: s.student?.name ?? '',
            nextLessons: nextLessonsOf(s)
          }))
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
    'get_course_progress',
    {
      title: 'Get Course Progress',
      description:
        'Progress of a student in the self-study course (lessons done, grades). NOTE: course progress sync (Phase 2 of the course plan) is not live yet — progress is local-only on the device, so this tool reports that it is unavailable rather than inventing progress data.',
      inputSchema: z.object({
        studentId: z.string().min(1).describe('Student id (from list_students).')
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
    },
    async ({ studentId }) => {
      // The course_attempts / course_progress collections do not exist in
      // this codebase yet (verified: no matches in src/). Never invent data.
      const snap = await loadSnapshotOrError(studentId);
      if (isToolError(snap)) return snap;
      return textResult({
        studentId,
        available: false,
        note: 'course progress sync is not live yet; progress is local-only on the device'
      });
    }
  );

  server.registerTool(
    'get_payments_overview',
    {
      title: 'Get Payments Overview',
      description:
        'Who has paid and who has not, for every student: current-cycle payment status, amount due, last payment date, and the record-level payment history (record id, lesson ids, amount, paid date, creation time) — so duplicate payment records can be told apart. Reads the teacher-published parent-portal snapshots only, never phone numbers. NOTE: full record ids appear only for snapshots published after this push; older snapshots return null ids and empty lessonIds until they are republished.',
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
    },
    async () => {
      try {
        const snaps = await listAllSnapshots();
        const students = snaps
          .map((snap) => {
            const status = String(snap.payment?.status ?? 'pending');
            const history = Array.isArray(snap.paymentHistory) ? snap.paymentHistory : [];
            return {
              studentId: snap.studentId,
              name: snap.student?.name ?? '',
              group: snap.student?.groupName ?? '',
              paid: status === 'paid',
              amount: Number(snap.payment?.amountDue ?? 0),
              lastPaymentDate: snap.lastPayment?.date ?? null,
              // Full record ids appear only for snapshots published after
              // this push; older snapshots return null ids / empty lessonIds.
              records: history.map((entry) => ({
                id: entry.id ?? null,
                lessonIds: Array.isArray(entry.lessonIds) ? entry.lessonIds : [],
                amount: Number(entry.amount ?? 0),
                paidDate: entry.date,
                createdAt: entry.createdAt ?? null
              }))
            };
          })
          .sort((a, b) => a.name.localeCompare(b.name));
        return textResult({ students, count: students.length });
      } catch {
        return errorResult('Could not read payment data right now. Try again later.');
      }
    }
  );

  server.registerTool(
    'get_pending_commands',
    {
      title: 'Get Pending Commands',
      description:
        'Commands waiting for the teacher\'s on-device confirmation: live (unexpired) pending commands from the teacher_commands inbox, oldest first. Returns command id, type, student (best-effort id + name), the command details, and creation time. Phone numbers are stripped from the details at any depth. Read-only: it only reads — it never writes or changes any command.',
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
        const db = getAuthoritativeFirestore();
        const snap = await db
          .collection(TEACHER_COMMANDS_COLLECTION)
          .where('status', '==', 'pending')
          .get();
        const now = Date.now();
        const live = ((snap.docs || []) as any[])
          .map((d: any) => d.data())
          .filter((doc: any) => {
            if (!doc || doc.ownerUid !== ownerUid.trim()) return false;
            // Unexpired only; docs with unparsable expiresAt are skipped.
            const expiresMs = Date.parse(String(doc.expiresAt ?? ''));
            return Number.isFinite(expiresMs) && expiresMs > now;
          })
          .sort((a: any, b: any) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
        // Resolve payload.studentId -> {id, name} from the snapshots, only
        // when at least one live command actually carries a studentId.
        let byStudentId: Map<string, ParentPortalSnapshotDoc> | null = null;
        const resolveStudent = async (
          payload: Record<string, unknown>
        ): Promise<{ id: string | null; name: string } | null> => {
          const studentId = typeof payload.studentId === 'string' ? payload.studentId : '';
          const studentName = typeof payload.studentName === 'string' ? payload.studentName : '';
          if (studentId) {
            if (!byStudentId) {
              const snaps = await listAllSnapshots();
              byStudentId = new Map(snaps.map((s) => [s.studentId, s]));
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
            details: stripPhoneKeys(payload),
            createdAt: doc.createdAt
          });
        }
        return textResult({ commands });
      } catch {
        return errorResult('Could not read pending commands right now. Try again later.');
      }
    }
  );

  // ---- Write tools (17): one per TEACHER_COMMAND_TYPES entry --------------
  // Each tool only queues a command doc; execution needs the teacher's
  // on-device tap. Input schemas mirror TeacherCommandPayloads.

  for (const def of WRITE_TOOL_DEFS) {
    server.registerTool(
      def.type,
      {
        title: def.title,
        description: def.description,
        inputSchema: def.inputSchema,
        annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false }
      },
      async (args) => queueTeacherCommand(clientId, def.type, args as Record<string, unknown>)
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
