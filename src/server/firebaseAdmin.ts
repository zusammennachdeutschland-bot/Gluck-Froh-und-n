/**
 * Server-only Firebase Admin SDK module for Glueck.
 * Provides authoritative, durable persistence for assignments, short links,
 * published custom learning sets, and student submissions on Vercel Serverless and Node.js environments.
 *
 * NEVER import this file from frontend client code.
 */

import { initializeApp, getApps, getApp, cert, applicationDefault, App } from 'firebase-admin/app';
import { getFirestore, Firestore } from 'firebase-admin/firestore';
import { FIREBASE_CONFIG } from '../shared/firebaseConfig.js';
import { DEFAULT_LERNSTUDIO_SETS } from '../data/defaultLernstudioSets.js';
import crypto from 'crypto';
import {
  isValidParentPortalTokenFormat,
  normalizeParentPortalTokenDoc,
  normalizePortalStudentIds
} from '../shared/parentPortalToken.js';
import type { ParentPortalTokenDoc } from '../shared/parentPortalToken.js';
import type { ParentPortalSnapshotDoc } from '../shared/parentPortalTypes.js';
import { sanitizeShortLinkAssignmentSnapshot } from '../shared/shortLinkSanitizer.js';
import { isHomeworkClosedByDate } from '../shared/homeworkDeadline.js';

const BUILTIN_CURRICULUM_SET_MAP = new Map<string, any>(
  DEFAULT_LERNSTUDIO_SETS.map((s) => [String(s.id).toLowerCase(), s])
);

export function isBuiltinCurriculumSetId(setId: string): boolean {
  // R23 R37: parity with client R36 — cased/fullwidth/ZW builtin ids
  // read as custom sets server-side and could be written to Firestore.
  const clean = String(setId || '').normalize('NFKC')
    .replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase();
  if (!clean) return false;
  return (
    clean.startsWith('curric_') ||
    clean.startsWith('set_def_') ||
    BUILTIN_CURRICULUM_SET_MAP.has(clean)
  );
}

// R23 R37: server parity with client hwDoc predicates (R35). Raw
// deleted===true / isActive===false / status==='closed' readers served
// a synced variant tombstone (deleted:'نعم', status:'مغلق',
// published:'لا', isActive:'لا') live to students/parents while the
// client hid it. One variant-aware predicate set for every reader.
const srvKey = (v: unknown): string =>
  typeof v === 'string'
    ? v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '')
        .trim().toLowerCase().replace(/[\s-]+/g, '_')
    : '';
const srvFlag = (v: unknown): boolean =>
  v === true || v === 1 ||
  ['true', 'yes', 'on', '1', '١', 'نعم', 'أيوه', 'ايوه'].includes(srvKey(v));
const srvActiveVal = (v: unknown): boolean | null =>
  srvFlag(v) ? true
  : v === false || v === 0 ||
    ['false', 'no', 'off', '0', '٠', 'لا'].includes(srvKey(v))
    ? false : null;
const srvStamp = (v: unknown): boolean =>
  v === true || (typeof v === 'number' && Number.isFinite(v) && v > 0) ||
  (typeof v === 'string' &&
    !['', 'false', 'no', 'off', '0', 'null', 'undefined', 'لا'].includes(srvKey(v)));
const SRV_DELETED_STATUSES = ['deleted', 'is_deleted', 'archived', 'is_archived',
  'revoked', 'محذوف', 'مؤرشف', 'gelöscht', 'archiviert'];
const SRV_CLOSED_STATUSES = ['closed', 'is_closed', 'مغلق', 'geschlossen'];
const SRV_COMPLETED_STATUSES = ['completed', 'complete', 'done', 'finished',
  'مكتملة', 'مكتمل', 'abgeschlossen', 'fertig'];
const srvStatusIn = (v: unknown, list: string[]): boolean => list.includes(srvKey(v));
// R23 R38: synced counts ('١' maxAttempts, '٤' target) read NaN —
// one-attempt homework granted 50, denominator fell back to client.
const srvNumber = (v: unknown): number => {
  if (typeof v === 'number') return v;
  if (typeof v !== 'string' || !v.trim()) return NaN;
  return Number(v.normalize('NFKC').trim()
    .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10))
    .replace('٫', '.'));
};
const srvDeleted = (r: any): boolean => !!r && typeof r === 'object' && (
  srvFlag(r.deleted) || srvFlag(r.isDeleted) || srvFlag(r.archived) ||
  srvFlag(r.isArchived) || srvFlag(r.revoked) ||
  srvStamp(r.deletedAt) || srvStamp(r.archivedAt) || srvStamp(r.revokedAt) ||
  srvStatusIn(r.status, SRV_DELETED_STATUSES));
const srvArchived = (r: any): boolean => !!r && typeof r === 'object' && (
  srvFlag(r.archived) || srvFlag(r.isArchived) || srvStamp(r.archivedAt) ||
  srvStatusIn(r.status, ['archived', 'is_archived', 'مؤرشف', 'archiviert']));
const srvCompleted = (r: any): boolean => !!r && typeof r === 'object' && (
  srvStatusIn(r.status, SRV_COMPLETED_STATUSES) ||
  (!srvKey(r.status) && srvStamp(r.completedAt)));
/** Published only on an explicit true-variant in either layer and no
 * false-variant in either (Review16 #15, variant-aware). */
const srvPublished = (a: any, b: any): boolean =>
  (srvActiveVal(a?.published) === true || srvActiveVal(b?.published) === true) &&
  srvActiveVal(a?.published) !== false && srvActiveVal(b?.published) !== false;

/**
 * Review23: attemptSecret is the credential that overwrites an
 * in-progress submission — compare it in constant time (hash both
 * sides first), never with !== prefix timing.
 */
export function attemptSecretEquals(presented: string, expected: string): boolean {
  if (!presented || !expected) return false;
  const a = crypto.createHash('sha256').update(presented, 'utf8').digest();
  const b = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(a, b);
}

/** Review14 #31: a doc id containing '/' becomes a subcollection path in
 * Firestore (collection.doc('a/b') addresses a/b), so ids reaching .doc()
 * must be single-segment. Legacy ids with dots/colons stay readable. */
export function isSafeFirestoreDocId(id: unknown): boolean {
  const clean = String(id ?? '').trim();
  return clean.length >= 1 && clean.length <= 256 && !clean.includes('/') &&
    !/[\u0000-\u001f\u007f]/.test(clean) && clean !== '.' && clean !== '..' &&
    !/^__.*__$/.test(clean);
}
function assertSafeFirestoreDocId(id: string, label: string): void {
  if (!isSafeFirestoreDocId(id)) {
    const err: any = new Error(`Invalid ${label} id`);
    err.status = 400;
    throw err;
  }
}

// ============================================================================
// IN-MEMORY FIRESTORE TEST DOUBLE (Explicit test environments only)
// ============================================================================
type QueryFilter = { field: string; op: string; value: any };

/** In-memory mock filter semantics (Review17 #28: range ops included,
 * so an expiresAt > now query behaves like Firestore's). */
function matchesQueryFilter(actual: any, op: string, value: any): boolean {
  switch (op) {
    case '==': return actual === value;
    case '!=': return actual !== value;
    case '>': return actual !== undefined && actual !== null && actual > value;
    case '>=': return actual !== undefined && actual !== null && actual >= value;
    case '<': return actual !== undefined && actual !== null && actual < value;
    case '<=': return actual !== undefined && actual !== null && actual <= value;
    default: return true;
  }
}
type QueryOrder = { field: string; dir: 'asc' | 'desc' };

export class InMemoryAdminFirestore {
  private assignments = new Map<string, any>();
  private submissions = new Map<string, any>();
  private shortLinks = new Map<string, any>();
  private lernstudioSets = new Map<string, any>();
  private portalTokens = new Map<string, any>();
  private portalSnapshots = new Map<string, any>();
  private teacherCommands = new Map<string, any>();
  private financeSnapshots = new Map<string, any>();
  private studentDataTombstones = new Map<string, any>();
  // N9-F4: duplicate-attempt conflict records (collection
  // `homework_submission_conflicts`) — its own store, never the
  // submissions store (resolveStore used to fall unknown collections back
  // to submissions, which would have polluted submission reads).
  private submissionConflicts = new Map<string, any>();
  private docReadCounts = new Map<string, number>();
  private collectionReadCounts = new Map<string, number>();
  // N9-F15: docs returned by collection queries (query .get()), counted
  // separately from doc .get()s so the bounded max-attempts scan is
  // observable in tests without disturbing the existing doc counters.
  private queryDocReadCounts = new Map<string, number>();
  private shouldFailWrites = false;
  private failureErrorMessage = 'Simulated Firestore persistence failure';

  public clear(): void {
    this.assignments.clear();
    this.submissions.clear();
    this.shortLinks.clear();
    this.lernstudioSets.clear();
    this.portalTokens.clear();
    this.portalSnapshots.clear();
    this.teacherCommands.clear();
    this.financeSnapshots.clear();
    this.studentDataTombstones.clear();
    this.submissionConflicts.clear();
    this.docReadCounts.clear();
    this.collectionReadCounts.clear();
    this.queryDocReadCounts.clear();
    this.shouldFailWrites = false;
    invalidateServerAssignmentCache();
  }

  public getReadCount(collectionName: string, docId?: string): number {
    if (docId !== undefined) {
      return this.docReadCounts.get(`${collectionName}/${docId}`) || 0;
    }
    return this.collectionReadCounts.get(collectionName) || 0;
  }

  /** N9-F15: docs returned by collection-query .get()s for one collection. */
  public getQueryReadCount(collectionName: string): number {
    return this.queryDocReadCounts.get(collectionName) || 0;
  }

  public resetReadCounts(): void {
    this.docReadCounts.clear();
    this.collectionReadCounts.clear();
    this.queryDocReadCounts.clear();
  }

  public setSimulateFailure(fail: boolean, message?: string): void {
    this.shouldFailWrites = fail;
    if (message) this.failureErrorMessage = message;
  }

  public getAssignmentsMap(): Map<string, any> {
    return this.assignments;
  }

  public getSubmissionsMap(): Map<string, any> {
    return this.submissions;
  }

  public getShortLinksMap(): Map<string, any> {
    return this.shortLinks;
  }

  public getSetsMap(): Map<string, any> {
    return this.lernstudioSets;
  }

  public getPortalTokensMap(): Map<string, any> {
    return this.portalTokens;
  }

  public getPortalSnapshotsMap(): Map<string, any> {
    return this.portalSnapshots;
  }

  /** MCP command inbox docs (collection `teacher_commands`). */
  public getTeacherCommandsMap(): Map<string, any> {
    return this.teacherCommands;
  }

  /** Teacher-published Finance snapshot docs (collection `finance_snapshots`). */
  public getFinanceSnapshotsMap(): Map<string, any> {
    return this.financeSnapshots;
  }

  /** Duplicate-attempt conflict docs (collection `homework_submission_conflicts`, N9-F4). */
  public getSubmissionConflictsMap(): Map<string, any> {
    return this.submissionConflicts;
  }

  private resolveStore(name: string): Map<string, any> {
    if (name === 'homework_assignments') return this.assignments;
    if (name === 'homework_short_links') return this.shortLinks;
    if (name === 'lernstudio_sets') return this.lernstudioSets;
    if (name === 'parent_portal_tokens') return this.portalTokens;
    if (name === 'parent_portal_snapshots') return this.portalSnapshots;
    if (name === 'teacher_commands') return this.teacherCommands;
    if (name === 'finance_snapshots') return this.financeSnapshots;
    if (name === 'homework_student_data_tombstones') return this.studentDataTombstones;
    if (name === 'homework_submission_conflicts') return this.submissionConflicts;
    return this.submissions;
  }

  private createQueryChain(
    store: Map<string, any>,
    collectionName: string,
    filters: QueryFilter[] = [],
    orders: QueryOrder[] = [],
    cursorVal: any = undefined,
    limitCount?: number
  ) {
    const chain = {
      where: (field: string, op: string, value: any) =>
        this.createQueryChain(
          store,
          collectionName,
          [...filters, { field, op, value }],
          orders,
          cursorVal,
          limitCount
        ),
      orderBy: (field: string, dir: 'asc' | 'desc' = 'asc') =>
        this.createQueryChain(
          store,
          collectionName,
          filters,
          [...orders, { field, dir }],
          cursorVal,
          limitCount
        ),
      startAfter: (cursor: any) =>
        this.createQueryChain(store, collectionName, filters, orders, cursor, limitCount),
      limit: (n: number) =>
        this.createQueryChain(store, collectionName, filters, orders, cursorVal, n),
      // Count aggregation (Admin SDK AggregateQuery): returns only the
      // count, no document data — mirrors real billing (not a doc read),
      // so queryDocReadCounts is deliberately not incremented.
      count: () => ({
        get: async () => {
          let count = 0;
          for (const data of store.values()) {
            let matches = true;
            for (const f of filters) {
              if (!matchesQueryFilter(data[f.field], f.op, f.value)) { matches = false; break; }
            }
            if (matches) count += 1;
          }
          return { data: () => ({ count }) };
        }
      }),
      get: async () => {
        let rows: { id: string; raw: any }[] = [];
        for (const [id, data] of store.entries()) {
          let matches = true;
          for (const f of filters) {
            if (!matchesQueryFilter(data[f.field], f.op, f.value)) {
              matches = false;
              break;
            }
          }
          if (matches) {
            rows.push({ id, raw: data });
          }
        }

        if (orders.length > 0) {
          rows.sort((a, b) => {
            for (const o of orders) {
              const av = a.raw[o.field] ?? '';
              const bv = b.raw[o.field] ?? '';
              if (av < bv) return o.dir === 'desc' ? 1 : -1;
              if (av > bv) return o.dir === 'desc' ? -1 : 1;
            }
            return a.id.localeCompare(b.id);
          });
        }

        if (cursorVal !== undefined && cursorVal !== null) {
          const cursorId =
            typeof cursorVal === 'object' && typeof cursorVal.id === 'string'
              ? cursorVal.id
              : null;
          if (cursorId) {
            const idx = rows.findIndex((r) => r.id === cursorId);
            if (idx >= 0) {
              rows = rows.slice(idx + 1);
            } else if (orders.length > 0 && typeof cursorVal.data === 'function') {
              // Review15 #6 + Review16 #14 (merged): a cursor snapshot
              // need not match this query's filters (e.g. an own-draft
              // cursor paging the published query) and the cursor doc
              // may have been deleted after the page was read (erasure
              // paging) — real Firestore startAfter(snapshot) cursors
              // on the orderBy field values, so mirror that with an
              // (orderValues..., id) tuple comparison instead of
              // silently restarting from the newest/first row.
              const cursorData = cursorVal.data() || {};
              rows = rows.filter((r) => {
                for (const o of orders) {
                  const av = r.raw[o.field] ?? '';
                  const bv = cursorData[o.field] ?? '';
                  if (av < bv) return o.dir === 'desc';
                  if (av > bv) return o.dir !== 'desc';
                }
                return r.id.localeCompare(cursorId) > 0;
              });
            }
          } else if (orders.length > 0) {
            const primary = orders[0];
            rows = rows.filter((r) => {
              const val = r.raw[primary.field] ?? '';
              return primary.dir === 'desc' ? val < cursorVal : val > cursorVal;
            });
          }
        }

        if (typeof limitCount === 'number' && limitCount >= 0) {
          rows = rows.slice(0, limitCount);
        }

        const docs = rows.map((r) => ({
          exists: true,
          id: r.id,
          ref: { id: r.id },
          data: () => JSON.parse(JSON.stringify(r.raw))
        }));
        // N9-F15: count docs a query actually returns (the max-attempts
        // scan's read bound is observable through getQueryReadCount).
        this.queryDocReadCounts.set(
          collectionName,
          (this.queryDocReadCounts.get(collectionName) || 0) + docs.length
        );
        return { docs, empty: docs.length === 0, size: docs.length };
      }
    };
    return chain;
  }

  collection(name: string) {
    return this.buildCollection(this.resolveStore(name), name);
  }

  /**
   * Subcollection support for the in-memory mock — no subcollection
   * exists: the real Admin SDK supports subcollections on any doc
   * natively, but the mock throws, so a test that needs one fails
   * loudly instead of silently reading nothing.
   */
  private buildCollection(store: Map<string, any>, name: string) {
    const parent = this;
    const baseChain = this.createQueryChain(store, name);

    return {
      doc: (id: string) => {
        const ref: any = {
          id,
          get: async () => {
            parent.collectionReadCounts.set(name, (parent.collectionReadCounts.get(name) || 0) + 1);
            parent.docReadCounts.set(`${name}/${id}`, (parent.docReadCounts.get(`${name}/${id}`) || 0) + 1);
            const data = store.get(id);
            return {
              exists: !!data,
              id,
              data: () => (data ? JSON.parse(JSON.stringify(data)) : undefined)
            };
          },
          set: async (data: any, options?: { merge?: boolean }) => {
            if (parent.shouldFailWrites) {
              throw new Error(parent.failureErrorMessage);
            }
            const existing = store.get(id) || {};
            const merged = options?.merge ? { ...existing, ...data } : { ...data };
            store.set(id, JSON.parse(JSON.stringify(merged)));
            if (name === 'homework_assignments') {
              invalidateServerAssignmentCache(id);
            } else if (
              name === 'homework_short_links' &&
              merged &&
              (srvDeleted(merged) || srvActiveVal(merged.isActive) === false) &&
              merged.assignmentId
            ) {
              invalidateServerAssignmentCache(String(merged.assignmentId));
            }
          },
          // S8-26: atomic create (Admin SDK semantics) for notice dedupe.
          create: async (data: any) => {
            if (parent.shouldFailWrites) {
              throw new Error(parent.failureErrorMessage);
            }
            if (store.has(id)) {
              throw Object.assign(new Error('Document already exists'), { code: 6 });
            }
            store.set(id, JSON.parse(JSON.stringify({ ...data })));
          },
          delete: async () => {
            if (parent.shouldFailWrites) {
              throw new Error(parent.failureErrorMessage);
            }
            store.delete(id);
            if (name === 'homework_assignments') {
              invalidateServerAssignmentCache(id);
            }
          }
        };
        ref.collection = (subName: string) => {
          throw new Error(
            `InMemoryAdminFirestore: subcollection ${name}/${id}/${subName} is not supported in tests`
          );
        };
        return ref;
      },
      where: baseChain.where,
      orderBy: baseChain.orderBy,
      limit: baseChain.limit,
      get: baseChain.get
    };
  }

  async runTransaction<T>(updateFunction: (transaction: any) => Promise<T>): Promise<T> {
    if (this.shouldFailWrites) {
      throw new Error(this.failureErrorMessage);
    }
    const transaction = {
      get: async (target: any) => target.get(),
      set: (docRef: any, data: any, options?: any) => docRef.set(data, options),
      delete: (docRef: any) => docRef.delete()
    };
    return await updateFunction(transaction);
  }
}

let customAdminDbOverride: any = null;
let defaultInMemoryDb: InMemoryAdminFirestore | null = null;

// Short-lived in-memory caches on Vercel warm instances to minimize repeated Admin SDK reads
// Review18 #25: the published-set cache held a warm copy for 5 minutes
// with no revalidation, so a set unpublished/deleted from the device
// (or another instance) kept being served long after it was pulled.
// Bound the staleness to the same 45s window the assignment lookup
// cache already accepts; a save through this instance still refreshes
// the entry immediately (saveAuthoritativePublishedSet).
export const SET_CACHE_TTL_MS = 45 * 1000;
const serverPublishedSetCache = new Map<
  string,
  { set: any; updatedAtIso: string; hash: string; cachedAtMs: number }
>();

/**
 * Process-local server assignment lookup cache (45s TTL, within the 30–60s window).
 * Reduces repeated Firestore `homework_assignments/{id}` reads across student Started events,
 * progress checkpoints, exit beacons, and final submissions on the same warm Vercel instance.
 *
 * Multi-instance Vercel limitation:
 * This Map is strictly process-local per serverless instance. An edit, deactivation, or deletion
 * performed on another instance (or directly from Android to Firestore) will not immediately
 * evict entries in other warm instances until the 45s TTL expires.
 */
export const SERVER_ASSIGNMENT_CACHE_TTL_MS = 45 * 1000;
// Group-assignments cache for the parent portal ONLY (listAssignmentsByGroup).
// Deliberately separate from SERVER_ASSIGNMENT_CACHE_TTL_MS: that 45s TTL is
// shared with getAuthoritativeAssignment (homework player path, where
// freshness matters more). Assignments change rarely (a few per day), and
// snapshot-linked rows stay live anyway, so a 5-minute delay for a newly
// created unlinked assignment appearing in the portal is acceptable.
export const SERVER_GROUP_ASSIGNMENTS_CACHE_TTL_MS = 5 * 60 * 1000;
const serverAssignmentLookupCache = new Map<
  string,
  { assignment: any; cachedAtMs: number }
>();
// Declared with the other warm caches (used by listAssignmentsByGroup).
const serverGroupAssignmentsCache = new Map<
  string,
  { assignments: any[]; cachedAtMs: number }
>();

// Review12 #20: every warm-instance cache is size-bounded. TTL expiry
// alone never shrank these Maps — expired entries were only deleted
// when that exact key was accessed again, so distinct set/assignment/
// group ids accumulated for the life of the instance (each entry can
// carry a full set/assignment snapshot). Caps are far above one
// teacher's active sets/assignments/groups; eviction drops expired
// entries first, then oldest-inserted.
export const SERVER_PUBLISHED_SET_CACHE_MAX_ENTRIES = 100;
export const SERVER_ASSIGNMENT_CACHE_MAX_ENTRIES = 200;
export const SERVER_GROUP_ASSIGNMENTS_CACHE_MAX_ENTRIES = 100;

/** Insert into a TTL cache, sweeping expired + oldest beyond the cap. */
export function setBoundedServerCacheEntry<V extends { cachedAtMs: number }>(
  cache: Map<string, V>,
  key: string,
  value: V,
  ttlMs: number,
  maxEntries: number,
  nowMs: number = Date.now()
): void {
  cache.delete(key); // re-insert refreshes recency
  for (const [existingKey, entry] of cache) {
    if (nowMs - entry.cachedAtMs >= ttlMs) cache.delete(existingKey);
  }
  while (cache.size >= Math.max(1, maxEntries)) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
  }
  cache.set(key, value);
}

/** Test hook: current warm-cache sizes (bounded-cache verification). */
export function __getServerCacheSizesForTesting(): {
  publishedSets: number;
  assignments: number;
  groupAssignments: number;
} {
  return {
    publishedSets: serverPublishedSetCache.size,
    assignments: serverAssignmentLookupCache.size,
    groupAssignments: serverGroupAssignmentsCache.size
  };
}

function isCacheableServerAssignment(assignment: any): boolean {
  if (!assignment || typeof assignment !== 'object' || !assignment.id) return false;
  if (srvDeleted(assignment) || srvFlag(assignment.revoked)) return false;
  if (srvActiveVal(assignment.isActive) === false) return false;
  if (srvStatusIn(assignment.status, [...SRV_CLOSED_STATUSES, ...SRV_DELETED_STATUSES])) return false;
  // S7-34: same shared Cairo deadline/dueDate rule as the API + client.
  if (isHomeworkClosedByDate(assignment)) return false;
  return true;
}

/** Test hook: direct access to the cacheability rule (G3 deadline fix). */
export function __isCacheableServerAssignmentForTesting(assignment: any): boolean {
  return isCacheableServerAssignment(assignment);
}

export function invalidateServerAssignmentCache(assignmentId?: string): void {
  if (!assignmentId) {
    serverAssignmentLookupCache.clear();
    return;
  }
  const cleanId = String(assignmentId || '').trim();
  if (cleanId) {
    serverAssignmentLookupCache.delete(cleanId);
  }
}

export function getServerAssignmentCacheEntryForTesting(
  assignmentId: string
): { assignment: any; cachedAtMs: number } | null {
  const cleanId = String(assignmentId || '').trim();
  const entry = serverAssignmentLookupCache.get(cleanId);
  if (!entry) return null;
  return {
    assignment: JSON.parse(JSON.stringify(entry.assignment)),
    cachedAtMs: entry.cachedAtMs
  };
}

export function isNonTestDeploymentOrVercel(): boolean {
  if (process.env.VERCEL === '1') return true;
  if (process.env.VERCEL_ENV !== undefined && process.env.VERCEL_ENV !== '') return true;
  const nodeEnv = process.env.NODE_ENV;
  if (nodeEnv === 'production' || nodeEnv === 'staging' || nodeEnv === 'preview') return true;
  return false;
}

export function isExplicitTestEnvironment(): boolean {
  if ((globalThis as any).__TEST_ENV__ === false) {
    return false;
  }
  return (
    process.env.NODE_ENV === 'test' ||
    process.env.VITEST === 'true' ||
    process.env.JEST_WORKER_ID !== undefined ||
    process.env.IS_TEST_SUITE === '1' ||
    Boolean((globalThis as any).__TEST_ENV__) ||
    (Array.isArray(process.argv) && process.argv.some((arg) => arg.includes('.test.') || arg.includes('/tests/')))
  );
}

export function setAdminFirestoreOverrideForTesting(db: any): void {
  if (isNonTestDeploymentOrVercel()) {
    throw new Error('Forbidden: Cannot set test database override in production, staging, preview, or Vercel environments.');
  }
  if (!isExplicitTestEnvironment()) {
    throw new Error('Forbidden: Test database override can only be set in an explicit test environment.');
  }
  customAdminDbOverride = db;
  serverPublishedSetCache.clear();
  serverAssignmentLookupCache.clear();
  serverGroupAssignmentsCache.clear();
}

export function resetAdminFirestoreForTesting(): void {
  customAdminDbOverride = null;
  serverPublishedSetCache.clear();
  serverAssignmentLookupCache.clear();
  serverGroupAssignmentsCache.clear();
  if (defaultInMemoryDb) {
    defaultInMemoryDb.clear();
  }
}

export function getInMemoryAdminFirestore(): InMemoryAdminFirestore {
  if (isNonTestDeploymentOrVercel()) {
    throw new Error('Forbidden: Cannot instantiate InMemoryAdminFirestore in production, staging, preview, or Vercel deployments.');
  }
  if (!isExplicitTestEnvironment()) {
    throw new Error('Forbidden: InMemoryAdminFirestore can only be instantiated in an explicit test environment.');
  }

  if (!defaultInMemoryDb) {
    defaultInMemoryDb = new InMemoryAdminFirestore();
  }
  return defaultInMemoryDb;
}

export function hasFirebaseAdminCredentials(): boolean {
  if (process.env.FIREBASE_SERVICE_ACCOUNT || process.env.FIREBASE_SERVICE_ACCOUNT_KEY) {
    return true;
  }
  if (process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY) {
    return true;
  }
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    return true;
  }
  if (process.env.FIRESTORE_EMULATOR_HOST) {
    return true;
  }
  return false;
}

let cachedAdminApp: App | null = null;
let cachedAdminFirestore: Firestore | null = null;

function initializeAdminApp(): App {
  if (getApps().length > 0) {
    return getApp();
  }

  const projectId = process.env.FIREBASE_PROJECT_ID || FIREBASE_CONFIG.projectId;

  const saKeyJson = process.env.FIREBASE_SERVICE_ACCOUNT || process.env.FIREBASE_SERVICE_ACCOUNT_KEY;
  if (saKeyJson) {
    try {
      const parsed = JSON.parse(saKeyJson);
      return initializeApp({
        credential: cert(parsed),
        projectId: parsed.project_id || projectId
      });
    } catch (err: any) {
      throw new Error(`Invalid FIREBASE_SERVICE_ACCOUNT JSON: ${err?.message || err}`);
    }
  }

  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKeyRaw = process.env.FIREBASE_PRIVATE_KEY;
  if (clientEmail && privateKeyRaw) {
    const privateKey = privateKeyRaw.replace(/\\n/g, '\n');
    return initializeApp({
      credential: cert({
        projectId,
        clientEmail,
        privateKey
      }),
      projectId
    });
  }

  if (process.env.GOOGLE_APPLICATION_CREDENTIALS || process.env.GCP_PROJECT) {
    return initializeApp({
      credential: applicationDefault(),
      projectId
    });
  }

  if (process.env.FIRESTORE_EMULATOR_HOST) {
    return initializeApp({ projectId });
  }

  throw new Error(
    'Firebase Admin credentials missing: Please configure FIREBASE_SERVICE_ACCOUNT or FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY in Vercel environment variables.'
  );
}

export function getAuthoritativeFirestore(): any {
  const isDeployment = isNonTestDeploymentOrVercel();

  if (isDeployment) {
    customAdminDbOverride = null;

    const hasCreds = hasFirebaseAdminCredentials();
    if (!hasCreds) {
      throw new Error(
        'Firebase Admin credentials missing: Please configure FIREBASE_SERVICE_ACCOUNT or FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY in Vercel environment variables.'
      );
    }

    if (cachedAdminFirestore) {
      return cachedAdminFirestore;
    }
    if (!cachedAdminApp) {
      cachedAdminApp = initializeAdminApp();
    }
    const dbId = process.env.FIREBASE_DATABASE_ID || FIREBASE_CONFIG.firestoreDatabaseId;
    const db = getFirestore(cachedAdminApp, dbId);
    db.settings({ ignoreUndefinedProperties: true });
    cachedAdminFirestore = db;
    return cachedAdminFirestore;
  }

  if (customAdminDbOverride) {
    if (!isExplicitTestEnvironment()) {
      customAdminDbOverride = null;
      throw new Error('Forbidden: Test override is only permitted in an explicit test environment.');
    }
    return customAdminDbOverride;
  }

  const hasCreds = hasFirebaseAdminCredentials();
  if (!hasCreds) {
    const isTest = isExplicitTestEnvironment();
    if (!isTest) {
      throw new Error(
        'Firebase Admin credentials missing: Firebase Admin SDK requires credentials in production and non-test environments. ' +
        'Please configure FIREBASE_SERVICE_ACCOUNT or FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY in environment variables.'
      );
    }
    return getInMemoryAdminFirestore();
  }

  if (cachedAdminFirestore) {
    return cachedAdminFirestore;
  }

  if (!cachedAdminApp) {
    cachedAdminApp = initializeAdminApp();
  }

  const dbId = process.env.FIREBASE_DATABASE_ID || FIREBASE_CONFIG.firestoreDatabaseId;
  const db = getFirestore(cachedAdminApp, dbId);
  db.settings({ ignoreUndefinedProperties: true });
  cachedAdminFirestore = db;
  return cachedAdminFirestore;
}

const MAX_NESTED_DEPTH = 100;
function assertNestedDepth(depth: number): void {
  if (depth > MAX_NESTED_DEPTH) {
    const err: any = new Error('Payload nesting is too deep');
    err.status = 400;
    throw err;
  }
}

export function cleanForFirestore<T extends Record<string, any>>(obj: T, depth = 0): T {
  assertNestedDepth(depth);
  const result: Record<string, any> = {};
  for (const [key, val] of Object.entries(obj)) {
    if (val !== undefined) {
      if (val !== null && typeof val === 'object' && !Array.isArray(val) && !(val instanceof Date)) {
        result[key] = cleanForFirestore(val, depth + 1);
      } else {
        result[key] = val;
      }
    }
  }
  return result as T;
}

function stableCanonicalStringify(value: any, depth = 0): string {
  // Review14 #32: deeply nested client JSON used to recurse until the
  // process died with a stack overflow; reject past a sane depth.
  assertNestedDepth(depth);
  if (value === null || value === undefined) return 'null';
  if (typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableCanonicalStringify(item, depth + 1)).join(',')}]`;
  }
  const keys = Object.keys(value)
    .filter((k) => value[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableCanonicalStringify(value[k], depth + 1)}`).join(',')}}`;
}
export const __stableCanonicalStringifyForTesting = stableCanonicalStringify;

function decodeAssignmentDocument(raw: any): any {
  if (!raw || typeof raw !== 'object') return null;
  let payload: any = {};
  if (typeof raw.payloadJson === 'string') {
    try { payload = JSON.parse(raw.payloadJson); } catch { payload = {}; }
  }
  const decoded = { ...payload, ...raw };
  decoded.id = String(raw.id || payload.id || '');
  decoded.ownerUid = String(raw.ownerUid || payload.ownerUid || '').trim();
  decoded.isActive = srvActiveVal(raw.isActive) ?? (srvActiveVal(payload.isActive) !== false);
  decoded.deleted = srvDeleted(raw) || srvDeleted(payload);
  if (decoded.deleted) {
    decoded.isActive = false;
    decoded.status = 'deleted';
  }
  delete decoded.payloadJson;
  return decoded;
}

// S8-143: server (Admin SDK) writes bypass the firestore.rules
// payloadJson cap, so an oversized payload used to sail through until
// it hit Firestore's 1 MiB document limit as an opaque failure. Check
// the serialized size up front and fail with a clear 413 instead.
// Review16 #42: the cap was 900_000 while firestore.rules caps every
// payloadJson at 500000 — the server happily stored 500-900k payloads
// that every later client-side write of the same doc then failed
// against the rules. Aligned DOWN to the rules value (bytes <= 500k
// implies chars <= 500k, so a server-stored doc always passes the
// client rules too). Raising both together needs a rules publish.
export const MAX_SERVER_PAYLOAD_JSON_BYTES = 500_000;
export function assertServerPayloadJsonSize(payloadJson: string, label: string): string {
  if (Buffer.byteLength(payloadJson, 'utf8') > MAX_SERVER_PAYLOAD_JSON_BYTES) {
    const err: any = new Error(`${label} payload is too large to store (over ${MAX_SERVER_PAYLOAD_JSON_BYTES} bytes)`);
    err.status = 413;
    err.code = 'PAYLOAD_TOO_LARGE';
    throw err;
  }
  return payloadJson;
}

function encodeAssignmentDocument(assignment: any): Record<string, any> {
  return cleanForFirestore({
    id: assignment.id,
    ownerUid: assignment.ownerUid,
    title: String(assignment.title || 'Hausaufgabe').slice(0, 290),
    createdAt: String(assignment.createdAt || new Date().toISOString()).slice(0, 60),
    isActive: srvActiveVal(assignment.isActive) !== false && !srvDeleted(assignment),
    ...(srvDeleted(assignment) ? { deleted: true, deletedAt: assignment.deletedAt || new Date().toISOString() } : {}),
    payloadJson: assertServerPayloadJsonSize(JSON.stringify(assignment), 'Assignment')
  });
}

function decodeSubmissionDocument(raw: any): any {
  if (!raw || typeof raw !== 'object') return null;
  let payload: any = {};
  if (typeof raw.payloadJson === 'string') {
    try { payload = JSON.parse(raw.payloadJson); } catch { payload = {}; }
  }
  const decoded = { ...payload, ...raw };
  decoded.id = String(raw.id || payload.id || '');
  decoded.assignmentId = String(raw.assignmentId || payload.assignmentId || '');
  decoded.ownerUid = String(raw.ownerUid || payload.ownerUid || '').trim();
  delete decoded.payloadJson;
  return decoded;
}

function encodeSubmissionDocument(submission: any): Record<string, any> {
  return cleanForFirestore({
    id: submission.id,
    assignmentId: submission.assignmentId,
    ownerUid: submission.ownerUid,
    studentName: String(submission.studentName || 'طالب').slice(0, 140),
    score: Math.max(0, Math.min(100000, Number(submission.score ?? submission.correctAnswersCount) || 0)),
    accuracyPercent: Math.max(0, Math.min(100, Number(submission.accuracyPercent ?? submission.scorePercentage ?? submission.accuracy) || 0)),
    completedAt: String(submission.completedAt || ''),
    status: String(submission.status || 'in_progress'),
    // N9-F15: denormalize the student key + attempt number to top-level
    // fields. The max-attempts / duplicate-attempt query filters on
    // (ownerUid, assignmentId, studentId) — before this, studentId lived
    // only inside payloadJson, so the filtered query could never match a
    // stored doc and every duplicate sailed through with 0 priors found.
    // decodeSubmissionDocument merges {...payload, ...raw}, so these fields
    // (same values as the payload) change nothing for readers.
    ...(String(submission.studentId || '').trim()
      ? { studentId: String(submission.studentId).trim().slice(0, 128) }
      : {}),
    ...(String(submission.participantId || '').trim()
      ? { participantId: String(submission.participantId).trim().slice(0, 128) }
      : {}),
    ...(Number.isFinite(Number(submission.attemptNumber))
      ? { attemptNumber: Math.max(1, Math.floor(Number(submission.attemptNumber))) }
      : {}),
    ...(submission.attemptSecret ? { attemptSecret: String(submission.attemptSecret).slice(0, 120) } : {}),
    payloadJson: assertServerPayloadJsonSize(JSON.stringify(submission), 'Submission')
  });
}

function encodeShortLinkDocument(assignment: any, verifiedOwnerUid: string): Record<string, any> {
  const shortId = String(assignment.shortId || '').trim();
  const isActive = srvActiveVal(assignment.isActive) !== false && !srvDeleted(assignment) && !srvStatusIn(assignment.status, SRV_CLOSED_STATUSES);
  const nowIso = new Date().toISOString();
  // The public short-link document (homework_short_links/{shortId}) is
  // readable WITHOUT auth, so it must never contain the answer key.
  // Sanitize with the SAME function the client writer uses (single source of
  // truth in src/shared/shortLinkSanitizer.ts): it strips correctAnswer /
  // acceptedAnswers / all explanation* fields / teacherNotes / answerKey from
  // every exercise, drops shareToken + ownerEmail, and reduces
  // assignedStudents to { id, name, groupId }. The previous server code only
  // deleted shareToken + ownerEmail, leaking the full answer key to anyone
  // holding the homework link.
  const publicSafeCopy = cleanForFirestore(
    sanitizeShortLinkAssignmentSnapshot(
      { ...assignment, ownerUid: verifiedOwnerUid, isActive },
      verifiedOwnerUid
    )
  );
  return cleanForFirestore({
    shortId,
    assignmentId: String(assignment.id).trim(),
    ownerUid: verifiedOwnerUid,
    isActive,
    ...(srvDeleted(assignment) ? { deleted: true } : {}),
    createdAt: String(assignment.createdAt || nowIso).slice(0, 60),
    updatedAt: nowIso.slice(0, 60),
    payloadJson: isActive
      ? assertServerPayloadJsonSize(JSON.stringify(publicSafeCopy), 'Short link')
      : JSON.stringify({ revoked: true, deleted: srvDeleted(assignment) })
  });
}

/** Review14 #37: sanitizing + truncating set ids at 120 chars made
 * distinct ids collide on one doc. Ids that survive sanitizing intact
 * keep their id; altered/overlong ids get a deterministic hash suffix
 * of the ORIGINAL id, so distinct originals stay distinct docs. */
export function sanitizeSetIdForStorage(rawId: unknown): string {
  const raw = String(rawId || '').trim();
  const clean = raw.replace(/[^a-zA-Z0-9_-]/g, '_');
  if (clean === raw && clean.length <= 120) return clean;
  const hash = crypto.createHash('sha256').update(raw, 'utf8').digest('hex').slice(0, 16);
  return `${clean.slice(0, 103)}_${hash}`;
}

function sanitizeSetForStorage(rawSet: any, verifiedUid: string): any {
  const cleanId = sanitizeSetIdForStorage(rawSet.id);
  const copy = cleanForFirestore({
    ...rawSet,
    id: cleanId,
    title: String(rawSet.title || 'Set').trim().slice(0, 290),
    published: srvActiveVal(rawSet.published) !== false,
    createdByUid: String(rawSet.createdByUid || verifiedUid).trim().slice(0, 128)
  });
  delete copy.ownerEmail;
  delete copy.ownerUid;
  delete copy.cloudSynced;
  return copy;
}

function computePublishedSetHash(setObj: any): string {
  const normalized = { ...setObj };
  delete normalized.updatedAtIso;
  delete normalized.cloudSynced;
  delete normalized.ownerEmail;
  return stableCanonicalStringify(normalized);
}

// ============================================================================
// PUBLISHED CUSTOM LEARNING SETS (Shared Across Authenticated Teachers + Vercel)
// Built-in sets are bundled natively and never stored in or read from Firestore.
// ============================================================================

export async function getAuthoritativePublishedSet(
  setId: string,
  options?: { includeUnpublished?: boolean }
): Promise<any | null> {
  const rawId = String(setId || '').trim();
  if (!rawId) return null;

  // 1. Built-in curriculum sets are served from bundle with 0 Firestore reads
  const builtin = BUILTIN_CURRICULUM_SET_MAP.get(rawId.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase());
  if (builtin) {
    return JSON.parse(JSON.stringify(builtin));
  }

  const cleanId = sanitizeSetIdForStorage(rawId);
  // 2. Warm server cache check (expired entry swept on access, #20 —
  // otherwise a deleted/unpublished set's stale entry lived forever).
  const cached = serverPublishedSetCache.get(cleanId);
  if (cached && Date.now() - cached.cachedAtMs < SET_CACHE_TTL_MS) {
    if (srvActiveVal(cached.set?.published) === false && !options?.includeUnpublished) {
      return null;
    }
    return JSON.parse(JSON.stringify(cached.set));
  }
  if (cached) serverPublishedSetCache.delete(cleanId);

  const db = getAuthoritativeFirestore();
  const snap = await db.collection('lernstudio_sets').doc(cleanId).get();
  if (!snap.exists) return null;

  const raw = snap.data() || {};
  if (srvDeleted(raw)) return null;
  if (srvActiveVal(raw.published) === false && !options?.includeUnpublished) return null;

  let parsed: any = {};
  if (typeof raw.payloadJson === 'string') {
    try { parsed = JSON.parse(raw.payloadJson); } catch { parsed = {}; }
  }
  const merged = cleanForFirestore({
    ...parsed,
    id: String(raw.id || parsed.id || cleanId),
    title: String(raw.title || parsed.title || 'Set'),
    ...(raw.category || parsed.category ? { category: String(raw.category || parsed.category) } : {}),
    // Review16 #15: missing `published` (legacy doc) is NOT public —
    // only an explicit true counts, matching the Firestore rules.
    published: srvPublished(raw, parsed),
    ...(raw.createdByUid || parsed.createdByUid ? { createdByUid: String(raw.createdByUid || parsed.createdByUid) } : {}),
    ...(raw.createdByTeacherName || parsed.createdByTeacherName
      ? { createdByTeacherName: String(raw.createdByTeacherName || parsed.createdByTeacherName) }
      : {}),
    updatedAtIso: String(raw.updatedAtIso || parsed.updatedAtIso || '')
  });
  delete merged.ownerEmail;
  if (srvDeleted(merged) || srvArchived(merged)) {
    return null;
  }
  if (srvActiveVal(merged.published) === false && !options?.includeUnpublished) {
    return null;
  }

  setBoundedServerCacheEntry(serverPublishedSetCache, cleanId, {
    set: merged,
    updatedAtIso: merged.updatedAtIso || '',
    hash: computePublishedSetHash(merged),
    cachedAtMs: Date.now()
  }, SET_CACHE_TTL_MS, SERVER_PUBLISHED_SET_CACHE_MAX_ENTRIES);

  return JSON.parse(JSON.stringify(merged));
}

export async function listAuthoritativePublishedSets(options?: {
  limit?: number;
  cursor?: string;
  requesterUid?: string;
}): Promise<{ sets: any[]; nextCursor: string | null; hasMore: boolean }> {
  const safeLimit = Math.max(1, Math.min(100, Number(options?.limit) || 25));
  const db = getAuthoritativeFirestore();
  const requesterUid = String(options?.requesterUid || '').trim();

  // Review15 #6: the old query ordered the WHOLE collection newest-first,
  // limited to safeLimit+1, and only then dropped other accounts'
  // unpublished drafts in memory — ~100 fresh stranger drafts filled the
  // window and the teacher's sets vanished from the server list and MCP
  // search/get_sets. Filter in Firestore instead: published sets via the
  // existing (published, updatedAtIso) composite index, plus the
  // requester's own sets (drafts included) via the single-field
  // createdByUid index. No new composite index is required: the own-sets
  // query is unordered (bounded, sorted in memory below), so this works
  // against the indexes already deployed.
  let cursorSnap: any = null;
  let cursorTuple: { updatedAtIso: string; id: string } | null = null;
  if (options?.cursor) {
    if (!isSafeFirestoreDocId(options.cursor)) return { sets: [], nextCursor: null, hasMore: false };
    cursorSnap = await db.collection('lernstudio_sets').doc(String(options.cursor).trim()).get();
    // Review17 #22: a deleted cursor doc must terminate pagination,
    // not silently restart at page 1 (same rule as submissions S7-40).
    if (!cursorSnap.exists) return { sets: [], nextCursor: null, hasMore: false };
    const cursorRaw = cursorSnap.data() || {};
    cursorTuple = {
      updatedAtIso: String(cursorRaw.updatedAtIso || ''),
      id: String(options.cursor).trim()
    };
  }
  const isAfterCursor = (updatedAtIso: string, id: string): boolean => {
    if (!cursorTuple) return true;
    if (updatedAtIso !== cursorTuple.updatedAtIso) return updatedAtIso < cursorTuple.updatedAtIso;
    return id > cursorTuple.id;
  };

  const byId = new Map<string, any>();
  const acceptRow = (d: any): boolean => {
    const raw = d.data() || {};
    if (srvDeleted(raw)) return false;
    let parsed: any = {};
    if (typeof raw.payloadJson === 'string') {
      try { parsed = JSON.parse(raw.payloadJson); } catch { parsed = {}; }
    }
    if (srvDeleted(parsed) || srvArchived(parsed)) return false;
    const isPublished = srvPublished(raw, parsed); // Review16 #15
    const creatorUid = String(raw.createdByUid || parsed.createdByUid || '').trim();
    // Defence in depth: never surface another account's draft, whatever
    // a query returned (e.g. a legacy doc whose raw published flag and
    // payload disagree).
    if (!isPublished && creatorUid !== requesterUid) return false;
    const updatedAtIso = String(raw.updatedAtIso || parsed.updatedAtIso || '');
    const setId = String(raw.id || parsed.id || d.id);
    if (!isAfterCursor(updatedAtIso, setId)) return false;
    if (byId.has(setId)) return false;
    const clean = cleanForFirestore({
      ...parsed,
      id: setId,
      title: String(raw.title || parsed.title || 'Set'),
      published: isPublished,
      ...(creatorUid ? { createdByUid: creatorUid } : {}),
      ...(raw.createdByTeacherName || parsed.createdByTeacherName
        ? { createdByTeacherName: String(raw.createdByTeacherName || parsed.createdByTeacherName) }
        : {}),
      updatedAtIso
    });
    delete clean.ownerEmail;
    byId.set(setId, clean);
    return true;
  };

  // Review19 #39: deleted/archived rows are filtered in memory, so a
  // single limit+51 window full of recent tombstones returned a short
  // page with hasMore=false and older live sets became unreachable.
  // Page the published stream until safeLimit+1 LIVE rows are in hand
  // (one extra proves hasMore) or the stream is exhausted (a short
  // batch). Tombstones can delay the answer, never falsify it.
  const batchLimit = safeLimit + 51;
  let livePublished = 0;
  let batchCursor: any = cursorSnap;
  for (;;) {
    let publishedQuery: any = db
      .collection('lernstudio_sets')
      .where('published', '==', true)
      .orderBy('updatedAtIso', 'desc');
    if (batchCursor) publishedQuery = publishedQuery.startAfter(batchCursor);
    const snap = await publishedQuery.limit(batchLimit).get();
    const docs = snap.docs || [];
    for (const d of docs) {
      if (acceptRow(d)) livePublished += 1;
    }
    if (docs.length < batchLimit || livePublished > safeLimit) break;
    batchCursor = docs[docs.length - 1];
  }

  if (requesterUid) {
    // Bounded own-sets read (a teacher's library is dozens of sets; 1000
    // is far above it). Unordered on purpose — see index note above.
    const ownSnap = await db
      .collection('lernstudio_sets')
      .where('createdByUid', '==', requesterUid)
      .limit(1000)
      .get();
    for (const d of ownSnap.docs || []) acceptRow(d);
  }

  const merged = [...byId.values()].sort((a, b) => {
    const byUpdated = String(b.updatedAtIso || '').localeCompare(String(a.updatedAtIso || ''));
    return byUpdated !== 0 ? byUpdated : String(a.id).localeCompare(String(b.id));
  });
  const page = merged.slice(0, safeLimit);
  const hasMore = merged.length > safeLimit;
  return {
    sets: page,
    nextCursor: hasMore && page.length > 0 ? String(page[page.length - 1].id) : null,
    hasMore
  };
}

export async function saveAuthoritativePublishedSet(
  setItem: any,
  verifiedOwnerUid: string
): Promise<{ set: any; deduplicated: boolean; wrote: boolean }> {
  if (!setItem || !setItem.id) {
    const err: any = new Error('Set must contain a valid id');
    err.status = 400;
    throw err;
  }
  if (!verifiedOwnerUid) {
    const err: any = new Error('Unauthorized: verified user is required');
    err.status = 401;
    throw err;
  }
  const rawId = String(setItem.id).trim();
  if (isBuiltinCurriculumSetId(rawId)) {
    const err: any = new Error('Built-in curriculum sets cannot be written to Firestore');
    err.status = 400;
    throw err;
  }
  if (srvArchived(setItem)) {
    const err: any = new Error('Archived sets cannot be published');
    err.status = 400;
    throw err;
  }

  // The stored set is always owned by the verified caller: a client-supplied
  // createdByUid is never trusted (the /api/homework/sets route already forces
  // it from the Bearer token; this is defence in depth for direct callers).
  const clean = sanitizeSetForStorage(setItem, verifiedOwnerUid);
  clean.createdByUid = verifiedOwnerUid;
  const contentHash = computePublishedSetHash(clean);
  // S8-116: no cache-only dedup here — a set deleted from Firestore (e.g.
  // from the teacher's device) must be rewritten on republish even when this
  // warm instance still caches the identical content. The transaction below
  // dedups against the actual document.

  const db = getAuthoritativeFirestore();
  const docRef = db.collection('lernstudio_sets').doc(clean.id);

  // Owner check + dedup + write run inside one transaction so a concurrent
  // writer cannot slip past the ownership check. An existing document owned
  // by a different teacher is rejected whether it is published or not.
  let dedupedSet: any = null;
  let dedupedUpdatedAtIso = '';
  const nowIso = new Date().toISOString().slice(0, 64);
  const docPayload = cleanForFirestore({
    id: clean.id,
    title: String(clean.title || 'Set').slice(0, 120),
    category: String(clean.category || clean.topic || 'general').slice(0, 45),
    published: srvActiveVal(clean.published) !== false,
    createdByUid: verifiedOwnerUid,
    ...(clean.createdByTeacherName
      ? { createdByTeacherName: String(clean.createdByTeacherName).slice(0, 140) }
      : {}),
    payloadJson: assertServerPayloadJsonSize(JSON.stringify(clean), 'Learning set'),
    updatedAtIso: nowIso
  });

  await db.runTransaction(async (transaction: any) => {
    const existingSnap = await transaction.get(docRef);
    if (existingSnap.exists) {
      const existingRaw = existingSnap.data() || {};
      // Review 2026-12-14 #32: the owner check used to be skipped for
      // deleted docs and for ownerless docs, so any signed-in teacher
      // could take over another teacher's deleted set id (resurrecting
      // it under their own uid) or claim a legacy ownerless set. The
      // owner is now resolved from the doc or its payload and enforced
      // regardless of the deleted flag; a doc with NO provable owner
      // cannot be claimed through this route at all (it needs a manual
      // console fix), while the rightful owner can still republish /
      // resurrect their own deleted set.
      let existingOwner = String(existingRaw.createdByUid || '').trim();
      if (!existingOwner && typeof existingRaw.payloadJson === 'string') {
        try {
          existingOwner = String(JSON.parse(existingRaw.payloadJson)?.createdByUid || '').trim();
        } catch {}
      }
      if (!existingOwner || existingOwner !== verifiedOwnerUid) {
        const err: any = new Error(
          existingOwner
            ? 'Forbidden: Cannot overwrite a learning set owned by another teacher'
            : 'Forbidden: Existing learning set has no provable owner and cannot be claimed'
        );
        err.status = 403;
        throw err;
      }
      if (!srvDeleted(existingRaw) && typeof existingRaw.payloadJson === 'string') {
        try {
          const existingParsed = JSON.parse(existingRaw.payloadJson);
          const existingNormalized = sanitizeSetForStorage(
            {
              ...existingParsed,
              published: srvActiveVal(existingRaw.published) !== false,
              createdByUid: existingRaw.createdByUid || existingParsed.createdByUid
            },
            existingRaw.createdByUid || verifiedOwnerUid
          );
          if (computePublishedSetHash(existingNormalized) === contentHash) {
            dedupedSet = existingNormalized;
            dedupedUpdatedAtIso = String(existingRaw.updatedAtIso || '');
            return;
          }
        } catch {
          // Proceed with overwrite
        }
      }
    }
    transaction.set(docRef, docPayload);
  });

  if (dedupedSet) {
    setBoundedServerCacheEntry(serverPublishedSetCache, clean.id, {
      set: dedupedSet,
      updatedAtIso: dedupedUpdatedAtIso,
      hash: contentHash,
      cachedAtMs: Date.now()
    }, SET_CACHE_TTL_MS, SERVER_PUBLISHED_SET_CACHE_MAX_ENTRIES);
    return { set: dedupedSet, deduplicated: true, wrote: false };
  }

  const storedSet = { ...clean, updatedAtIso: nowIso };
  setBoundedServerCacheEntry(serverPublishedSetCache, clean.id, {
    set: storedSet,
    updatedAtIso: nowIso,
    hash: contentHash,
    cachedAtMs: Date.now()
  }, SET_CACHE_TTL_MS, SERVER_PUBLISHED_SET_CACHE_MAX_ENTRIES);

  return { set: storedSet, deduplicated: false, wrote: true };
}

// ============================================================================
// AUTHORITATIVE ASSIGNMENT & SHORT LINK OPERATIONS
// ============================================================================

export async function getAuthoritativeAssignment(
  id: string,
  options?: { bypassCache?: boolean }
): Promise<any | null> {
  if (!id || typeof id !== 'string') return null;
  const cleanId = id.trim();
  if (!isSafeFirestoreDocId(cleanId)) return null;

  if (!options?.bypassCache) {
    const cached = serverAssignmentLookupCache.get(cleanId);
    if (cached) {
      const ageMs = Date.now() - cached.cachedAtMs;
      if (
        ageMs >= 0 &&
        ageMs < SERVER_ASSIGNMENT_CACHE_TTL_MS &&
        isCacheableServerAssignment(cached.assignment)
      ) {
        return JSON.parse(JSON.stringify(cached.assignment));
      }
      serverAssignmentLookupCache.delete(cleanId);
    }
  }

  const db = getAuthoritativeFirestore();
  const snap = await db.collection('homework_assignments').doc(cleanId).get();
  if (!snap.exists) {
    serverAssignmentLookupCache.delete(cleanId);
    return null;
  }
  const decoded = decodeAssignmentDocument(snap.data());
  if (isCacheableServerAssignment(decoded)) {
    setBoundedServerCacheEntry(serverAssignmentLookupCache, cleanId, {
      assignment: JSON.parse(JSON.stringify(decoded)),
      cachedAtMs: Date.now()
    }, SERVER_ASSIGNMENT_CACHE_TTL_MS, SERVER_ASSIGNMENT_CACHE_MAX_ENTRIES);
  } else {
    serverAssignmentLookupCache.delete(cleanId);
  }
  return decoded;
}

/**
 * Checks whether any revoked short link exists for the given assignmentId.
 * Used when an assignment document has already been canonically deleted so
 * old student links or late submissions still receive a clear closed/revoked rejection.
 */
export async function hasRevokedShortLinkForAssignment(assignmentId: string): Promise<boolean> {
  const cleanId = String(assignmentId || '').trim();
  if (!cleanId) return false;
  const db = getAuthoritativeFirestore();
  try {
    const snap = await db
      .collection('homework_short_links')
      .where('assignmentId', '==', cleanId)
      .limit(5)
      .get();
    for (const docSnap of snap.docs || []) {
      const data = docSnap.data() || {};
      if (srvDeleted(data) || srvActiveVal(data.isActive) === false) {
        invalidateServerAssignmentCache(cleanId);
        return true;
      }
    }
  } catch {
    // Ignore fallback lookup errors
  }
  return false;
}

export async function getAuthoritativeShortLink(shortId: string): Promise<{
  status: 'resolved' | 'revoked' | 'not_found' | 'invalid_id';
  shortId: string;
  assignmentId?: string;
  assignment?: any;
}> {
  const cleanShortId = String(shortId || '').trim();
  if (!cleanShortId || !/^[A-Za-z0-9]{6,10}$/.test(cleanShortId)) {
    return { status: 'invalid_id', shortId: cleanShortId };
  }
  const db = getAuthoritativeFirestore();
  const shortSnap = await db.collection('homework_short_links').doc(cleanShortId).get();
  if (!shortSnap.exists) {
    return { status: 'not_found', shortId: cleanShortId };
  }

  const rawShort = shortSnap.data() || {};
  const targetAssignmentId = String(rawShort.assignmentId || '').trim();
  if (srvDeleted(rawShort) || srvActiveVal(rawShort.isActive) === false) {
    if (targetAssignmentId) {
      invalidateServerAssignmentCache(targetAssignmentId);
    }
    return { status: 'revoked', shortId: cleanShortId, assignmentId: targetAssignmentId || undefined };
  }

  // Fast path: 1 Firestore read when homework_short_links/{shortId} already holds an active snapshot.
  // The shareToken is NOT read from the public short-link document (it must
  // never be stored there); it is taken from the owner-only parent assignment
  // document instead, so token enforcement keeps working for shortId lookups.
  if (typeof rawShort.payloadJson === 'string') {
    try {
      const parsed = JSON.parse(rawShort.payloadJson);
      if (srvFlag(parsed?.revoked) || srvDeleted(parsed) || srvActiveVal(parsed?.isActive) === false || srvStatusIn(parsed?.status, SRV_CLOSED_STATUSES)) {
        const revokedTargetId = targetAssignmentId || parsed?.id;
        if (revokedTargetId) {
          invalidateServerAssignmentCache(String(revokedTargetId));
        }
        return { status: 'revoked', shortId: cleanShortId, assignmentId: revokedTargetId };
      }
      if (parsed && parsed.id && parsed.setSnapshot) {
        // S8-120: the snapshot alone must not resolve the link — verify the
        // parent assignment still exists, is open, and still owns this
        // shortId. A deleted/closed parent revokes the link even when the
        // short-link snapshot was never updated.
        const parentId = targetAssignmentId || String(parsed.id).trim();
        if (String(parsed.id).trim() !== parentId) {
          return { status: 'revoked', shortId: cleanShortId, assignmentId: parentId };
        }
        const parentHw = await getAuthoritativeAssignment(parentId, { bypassCache: true });
        if (
          !parentHw ||
          srvDeleted(parentHw) ||
          srvActiveVal(parentHw.isActive) === false ||
          srvStatusIn(parentHw.status, SRV_CLOSED_STATUSES) ||
          (parentHw.shortId && String(parentHw.shortId).trim() !== cleanShortId) ||
          (rawShort.ownerUid &&
            parentHw.ownerUid &&
            String(rawShort.ownerUid).trim() !== String(parentHw.ownerUid).trim())
        ) {
          invalidateServerAssignmentCache(parentId);
          return { status: 'revoked', shortId: cleanShortId, assignmentId: parentId };
        }
        const parentShareToken =
          parentHw.shareToken !== undefined && parentHw.shareToken !== null
            ? String(parentHw.shareToken).trim()
            : '';
        // Review18 #23: the short-link snapshot is a COPY. When the
        // parent doc was updated alone (deadline moved, a student
        // removed, questions changed) and the snapshot write failed
        // or never ran, serving `parsed` kept the stale version live
        // for students. The parent was just read fresh above, so
        // serve IT — run through the same public sanitizer that
        // produced the snapshot, so the shape (and answer-key
        // stripping) is identical, only current. The snapshot's
        // setSnapshot is kept only when the parent carries none at
        // all (legacy parent whose questions live solely in the
        // snapshot); a parent that HAS a setSnapshot (even emptied)
        // always wins.
        const freshPublic = cleanForFirestore(
          sanitizeShortLinkAssignmentSnapshot(
            {
              ...parentHw,
              ...(parentHw.setSnapshot === undefined && parsed.setSnapshot
                ? { setSnapshot: parsed.setSnapshot }
                : {}),
              ownerUid: String(rawShort.ownerUid || parentHw.ownerUid || '').trim(),
              isActive: true
            },
            String(rawShort.ownerUid || parentHw.ownerUid || '').trim()
          )
        );
        return {
          status: 'resolved',
          shortId: cleanShortId,
          assignmentId: String(parsed.id),
          assignment: {
            ...freshPublic,
            shortId: cleanShortId,
            ...(rawShort.ownerUid ? { ownerUid: String(rawShort.ownerUid).trim() } : {}),
            ...(parentShareToken ? { shareToken: parentShareToken } : {})
          }
        };
      }
    } catch {
      // Fall through to parent assignment lookup
    }
  }

  if (targetAssignmentId) {
    const parentHw = await getAuthoritativeAssignment(targetAssignmentId);
    if (parentHw) {
      if (
        srvDeleted(parentHw) ||
        srvActiveVal(parentHw.isActive) === false ||
        srvStatusIn(parentHw.status, SRV_CLOSED_STATUSES) ||
        (parentHw.shortId && String(parentHw.shortId).trim() !== cleanShortId)
      ) {
        invalidateServerAssignmentCache(targetAssignmentId);
        return { status: 'revoked', shortId: cleanShortId, assignmentId: targetAssignmentId };
      }
      return {
        status: 'resolved',
        shortId: cleanShortId,
        assignmentId: parentHw.id,
        assignment: { ...parentHw, shortId: cleanShortId }
      };
    }
  }

  return { status: 'not_found', shortId: cleanShortId };
}

// ============================================================================
// PARENT PORTAL (بوابة متابعة الطالب لولي الأمر)
// ============================================================================

/**
 * Resolve a parent portal token to its token document.
 * Pattern mirrors getAuthoritativeShortLink. The API layer maps `revoked`
 * to the same uniform 404 as `not_found`/`invalid_id` (no oracle).
 */
export async function getParentPortalToken(token: string): Promise<{
  status: 'resolved' | 'revoked' | 'not_found' | 'invalid_id';
  token: string;
  doc?: ParentPortalTokenDoc;
}> {
  const cleanToken = String(token || '').trim();
  if (!isValidParentPortalTokenFormat(cleanToken)) {
    return { status: 'invalid_id', token: cleanToken };
  }
  const db = getAuthoritativeFirestore();
  const snap = await db.collection('parent_portal_tokens').doc(cleanToken).get();
  if (!snap.exists) {
    return { status: 'not_found', token: cleanToken };
  }
  const raw = snap.data() || {};
  if (srvFlag(raw.revoked)) {
    return { status: 'revoked', token: cleanToken };
  }
  // Team30 #23: one normalization client+server (trimmed ids,
  // primary first, strict fields) — untrimmed studentIds no longer
  // reach the family-membership check.
  const doc = normalizeParentPortalTokenDoc({ ...raw, token: cleanToken });
  if (!doc) {
    return { status: 'not_found', token: cleanToken };
  }
  return { status: 'resolved', token: cleanToken, doc };
}

/**
 * Push 19 (MCP): list every parent-portal token doc owned by one teacher.
 * ONE query (`parent_portal_tokens` where ownerUid). The token STRING is
 * never returned — only the metadata the MCP list_portal_links /
 * export_backup tools may show (studentId(s), createdAt, revoked,
 * lastSnapshotAt). Callers must never reconstruct a link from this.
 */
export interface PortalTokenMetadata {
  studentId: string;
  studentIds?: string[];
  ownerUid: string;
  createdAt: string;
  revoked: boolean;
  lastSnapshotAt: string | null;
}

export const PORTAL_TOKEN_LIST_CAP = 500;

async function queryPortalTokenDocs(
  ownerUid: string
): Promise<{ docs: any[]; truncated: boolean; docsRead: number }> {
  if (!ownerUid || typeof ownerUid !== 'string') {
    return { docs: [], truncated: false, docsRead: 0 };
  }
  const db = getAuthoritativeFirestore();
  // S8-110: bounded read (roster is ~29; 500 is far above it).
  // Review18 #26: probe one past the cap — accumulated revoked tokens
  // past 500 used to vanish from the MCP list/export silently, with
  // no marker that the list was partial.
  const snap = await db
    .collection('parent_portal_tokens')
    .where('ownerUid', '==', ownerUid.trim())
    .limit(PORTAL_TOKEN_LIST_CAP + 1)
    .get();
  const docs = (snap.docs || []) as any[];
  const truncated = docs.length > PORTAL_TOKEN_LIST_CAP;
  return {
    docs: truncated ? docs.slice(0, PORTAL_TOKEN_LIST_CAP) : docs,
    truncated,
    docsRead: docs.length
  };
}

function portalTokenMetadataFromDocs(docs: any[]): PortalTokenMetadata[] {
  return docs
    .map((d: any) => d.data() || {})
    .filter((raw: any) => typeof raw.studentId === 'string' && raw.studentId.trim())
    .map((raw: any) => ({
      studentId: String(raw.studentId).trim(),
      ...(Array.isArray(raw.studentIds) && raw.studentIds.length > 0
        ? {
            studentIds: normalizePortalStudentIds(raw.studentIds)
          }
        : {}),
      ownerUid: String(raw.ownerUid || ''),
      createdAt: String(raw.createdAt || ''),
      revoked: srvFlag(raw.revoked),
      lastSnapshotAt: typeof raw.lastSnapshotAt === 'string' ? raw.lastSnapshotAt : null
    }));
}

export async function listPortalTokensByOwner(ownerUid: string): Promise<PortalTokenMetadata[]> {
  const { docs } = await queryPortalTokenDocs(ownerUid);
  return portalTokenMetadataFromDocs(docs);
}

/** Review18 #26: same list with an honest truncation marker. */
export async function listPortalTokensByOwnerDetailed(ownerUid: string): Promise<{
  tokens: PortalTokenMetadata[];
  truncated: boolean;
  docsRead: number;
}> {
  const { docs, truncated, docsRead } = await queryPortalTokenDocs(ownerUid);
  return { tokens: portalTokenMetadataFromDocs(docs), truncated, docsRead };
}

/**
 * Review16 #13: portal token VALUES for export redaction ONLY.
 * listPortalTokensByOwner deliberately never returns the token string,
 * so export_backup's known-secrets list (built from t.token) was always
 * empty strings and a bare token copied into a note leaked. The token
 * is the doc id. Callers must use these solely to redact output —
 * never return, log, or store them anywhere else.
 */
export async function listPortalTokensForExport(ownerUid: string): Promise<{
  tokens: PortalTokenMetadata[];
  tokenValues: string[];
  truncated: boolean;
  docsRead: number;
}> {
  // ONE query serves both the metadata section and the redaction
  // secrets (export_backup's read budget counts this collection once).
  // Review18 #26: truncated/docsRead ride along so the export can
  // declare a partial token list instead of presenting it as whole.
  const { docs, truncated, docsRead } = await queryPortalTokenDocs(ownerUid);
  return {
    tokens: portalTokenMetadataFromDocs(docs),
    tokenValues: docs
      .map((d: any) => String(d.id || '').trim())
      .filter((v: string) => v.length >= 6),
    truncated,
    docsRead
  };
}

/** Read the teacher-published snapshot for one student (null when none). */
export async function getParentPortalSnapshot(
  studentId: string,
  ownerUid?: string
): Promise<ParentPortalSnapshotDoc | null> {
  const cleanId = String(studentId || '').trim();
  if (!isSafeFirestoreDocId(cleanId)) return null;
  const db = getAuthoritativeFirestore();
  const snap = await db.collection('parent_portal_snapshots').doc(cleanId).get();
  if (!snap.exists) return null;
  const raw = snap.data() || {};
  if (String(raw.studentId || '') !== cleanId) return null;
  // S8-5: the snapshot doc id is just the studentId, so any signed-in
  // account could squat/read another teacher's student id. When the
  // caller knows the token owner, a snapshot owned by anyone else is
  // treated as absent — never served in a DTO/picker/payment notice.
  const cleanOwner = String(ownerUid || '').trim();
  if (cleanOwner && String(raw.ownerUid || '').trim() !== cleanOwner) return null;
  return raw as ParentPortalSnapshotDoc;
}


/**
 * Submissions of ONE student, newest first.
 *
 * DEVIATION from the plan (§2/§4): the planned composite index
 * (ownerUid, studentId, completedAt) is NOT added to firestore.indexes.json
 * and is NOT attempted here — `studentId` is NOT a stored top-level field on
 * homework_submissions (it lives only inside payloadJson), so that index
 * could never match anything. Instead this uses the EXISTING index
 * (ownerUid ASC, completedAt DESC) with .limit(100) and filters studentId in
 * code from the decoded document. The 100-doc cap keeps a single parent
 * visit far below quota even for the busiest teacher.
 *
 * P2-14 (re-review 2026-12-01): the single 100-doc page could crowd out
 * this student's newest attempt on a busy account (the 100 newest
 * owner-wide submissions can all belong to other students). So this pages
 * with startAfter until every target assignment has a completed submission
 * from this student, or until the page is older than every target
 * assignment (a submission cannot predate its assignment), or a 5-page /
 * 500-doc cap. Typical case still stops on page 1. Pass assignmentIds +
 * sinceIso from the DTO builder.
 *
 * P2-8 (review 2026-12-02): the paging above had three quota holes.
 * (a) The date stop compared the page's oldest FULL completedAt timestamp
 * ('2026-11-28T08:00:00.000Z') against the date-only sinceIso
 * ('2026-11-28') — compare DATE to DATE instead, so the stop means what
 * its comment says (the page predates every target assignment).
 * (b) With no sinceIso at all (every assignment lacks a date) the date
 * stop could never fire, so any assignment without a completed attempt
 * made the lookup scan all 5 pages (500 docs) on EVERY portal visit.
 * Now a page that adds no doc of this student stops the scan when there
 * is no date bound. Trade-off, stated plainly: an attempt buried past a
 * student-empty page is missed when assignments have no dates at all —
 * the DTO always passes sinceIso when any assignment has a date, so this
 * only bites fully dateless assignment lists, and the alternative is the
 * 500-doc scan on every visit.
 * (c) Without ANY opts the old code did NOT keep the single-page
 * behaviour its comment claimed — neither stop could fire, so any caller
 * without opts silently scanned up to 5 pages. No-opts callers are now
 * capped at ONE page, and the comment says so.
 */
export async function listSubmissionsByStudentId(
  ownerUid: string,
  studentId: string,
  opts?: { assignmentIds?: string[]; sinceIso?: string }
): Promise<any[]> {
  if (!ownerUid || !studentId) return [];
  const db = getAuthoritativeFirestore();
  const cleanStudentId = String(studentId).trim();
  const targetIds =
    opts?.assignmentIds && opts.assignmentIds.length > 0
      ? new Set(
          opts.assignmentIds.map((id) => String(id || '').trim()).filter(Boolean)
        )
      : null;
  const sinceIso =
    opts?.sinceIso && /^\d{4}-\d{2}-\d{2}/.test(opts.sinceIso) ? opts.sinceIso : null;
  const covered = new Set<string>();
  const out: any[] = [];
  const MAX_PAGES = 5;
  // P2-8 (review 2026-12-02): no opts at all → ONE page, the old
  // single-page behaviour (the previous code scanned up to 5 pages here
  // because neither stop below could ever fire without opts).
  const maxPages = targetIds || sinceIso ? MAX_PAGES : 1;
  let cursor: any = null;
  for (let page = 0; page < maxPages; page++) {
    let q: any = db
      .collection('homework_submissions')
      .where('ownerUid', '==', String(ownerUid).trim())
      .orderBy('completedAt', 'desc')
      .limit(100);
    if (cursor) q = q.startAfter(cursor);
    const snap = await q.get();
    const docs = snap.docs || [];
    if (docs.length === 0) break;
    cursor = docs[docs.length - 1];
    let pageStudentDocs = 0;
    for (const d of docs) {
      const decoded = decodeSubmissionDocument(d.data());
      if (!decoded || srvDeleted(decoded)) continue;
      if (String(decoded.studentId || '').trim() !== cleanStudentId) continue;
      pageStudentDocs += 1;
      out.push(decoded);
      if (
        srvCompleted(decoded) &&
        targetIds &&
        targetIds.has(String(decoded.assignmentId || ''))
      ) {
        covered.add(String(decoded.assignmentId));
      }
    }
    // Every target assignment has this student's completed attempt: the
    // newest per assignment is already in hand (global desc order).
    if (targetIds && targetIds.size > 0 && covered.size >= targetIds.size) break;
    // The page's oldest submission predates every target assignment: no
    // later doc can belong to them. Only trusted for ISO dates — legacy
    // non-ISO completedAt values sort unpredictably, so they never stop us.
    // P2-8: compare DATE to DATE (lastCompletedAt.slice(0, 10)) — the
    // full timestamp against a date-only sinceIso never expressed "the
    // page predates the oldest assignment".
    const lastCompletedAt = String(
      (docs[docs.length - 1].data() as any)?.completedAt || ''
    );
    if (
      sinceIso &&
      /^\d{4}-\d{2}-\d{2}/.test(lastCompletedAt) &&
      lastCompletedAt.slice(0, 10) < sinceIso
    ) {
      break;
    }
    // P2-8: no date bound at all (every assignment lacks a date) — a page
    // with no doc of this student ends the scan instead of paging through
    // up to 500 owner-wide docs on every portal visit.
    if (!sinceIso && pageStudentDocs === 0) break;
  }
  return out;
}

/**
 * Group homework assignments (ownerUid + groupId), 5-minute in-memory cache.
 * Source of truth for group homework, including assignments not linked to
 * any lesson report.
 *
 * DEVIATION from the plan (§4): `groupId` is NOT a stored top-level field on
 * homework_assignments (it lives only inside payloadJson), so a
 * where('groupId', '==', ...) query would return nothing. Pages the owner's
 * assignments newest-first, filtering groupId in code, until 50 of THIS
 * group are collected (Review16 #36; bounded 20 pages). Never uses the
 * uncapped listAuthoritativeAssignments().
 */
export async function listAssignmentsByGroup(
  ownerUid: string,
  groupId: string
): Promise<any[]> {
  if (!ownerUid || !groupId) return [];
  const key = `${String(ownerUid).trim()}::${String(groupId).trim()}`;
  const cached = serverGroupAssignmentsCache.get(key);
  if (cached) {
    const ageMs = Date.now() - cached.cachedAtMs;
    if (ageMs >= 0 && ageMs < SERVER_GROUP_ASSIGNMENTS_CACHE_TTL_MS) {
      return JSON.parse(JSON.stringify(cached.assignments));
    }
    serverGroupAssignmentsCache.delete(key);
  }
  const cleanGroupId = String(groupId).trim();
  // Review16 #36: this took the newest 50 assignments OWNER-WIDE and
  // filtered by group afterwards, so 50 newer assignments for other
  // groups made this group's homework vanish from the portal. Page
  // until 50 of THIS group are collected (bounded: 20 pages / 1000
  // docs, cached 5 min like before).
  const assignments: any[] = [];
  let cursor: string | undefined;
  for (let pageNo = 0; pageNo < 20 && assignments.length < 50; pageNo += 1) {
    const page = await listAuthoritativeAssignmentsPage(String(ownerUid).trim(), {
      limit: 50,
      ...(cursor ? { cursor } : {})
    });
    for (const a of page.assignments || []) {
      if (String(a?.groupId || '').trim() === cleanGroupId) assignments.push(a);
      if (assignments.length >= 50) break;
    }
    if (!page.hasMore || !page.nextCursor) break;
    cursor = page.nextCursor;
  }
  setBoundedServerCacheEntry(serverGroupAssignmentsCache, key, {
    assignments: JSON.parse(JSON.stringify(assignments)),
    cachedAtMs: Date.now()
  }, SERVER_GROUP_ASSIGNMENTS_CACHE_TTL_MS, SERVER_GROUP_ASSIGNMENTS_CACHE_MAX_ENTRIES);
  return assignments;
}

export async function listAuthoritativeAssignmentsPage(
  ownerUid: string,
  options?: { limit?: number; cursor?: string }
): Promise<{ assignments: any[]; nextCursor: string | null; hasMore: boolean }> {
  if (!ownerUid || typeof ownerUid !== 'string') {
    return { assignments: [], nextCursor: null, hasMore: false };
  }
  const db = getAuthoritativeFirestore();
  const safeLimit = Math.max(1, Math.min(200, Number(options?.limit) || 50));

  let q: any = db
    .collection('homework_assignments')
    .where('ownerUid', '==', ownerUid.trim())
    .orderBy('createdAt', 'desc');
  if (options?.cursor) {
    if (!isSafeFirestoreDocId(options.cursor)) return { assignments: [], nextCursor: null, hasMore: false };
    const cursorSnap = await db.collection('homework_assignments').doc(String(options.cursor).trim()).get();
    // Review17 #22: deleted cursor terminates, never restarts at page 1.
    if (!cursorSnap.exists) return { assignments: [], nextCursor: null, hasMore: false };
    q = q.startAfter(cursorSnap);
  }
  q = q.limit(safeLimit + 1);

  const snap = await q.get();
  const docs = snap.docs || [];
  const hasMore = docs.length > safeLimit;
  const pageDocs = hasMore ? docs.slice(0, safeLimit) : docs;
  const assignments = pageDocs
    .map((d: any) => decodeAssignmentDocument(d.data()))
    .filter((assignment: any) => assignment && !srvDeleted(assignment));

  const lastDoc = pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null;
  return {
    assignments,
    nextCursor: hasMore && lastDoc ? lastDoc.id : null,
    hasMore
  };
}

export async function listAuthoritativeAssignments(
  ownerUid: string,
  options?: { limit?: number }
): Promise<any[]> {
  const { assignments } = await listAuthoritativeAssignmentsDetailed(ownerUid, options);
  return assignments;
}

/**
 * Review18 #27: the unpaginated list silently stopped at the cap —
 * consumers treated the newest 500 as the whole list. Probe one past
 * the cap and report truncated + a cursor the paginated endpoint can
 * continue from. (Deleted rows are filtered after the probe, so
 * `assignments` may hold fewer than cap rows while truncated is
 * still true — the marker stays honest either way.)
 */
export async function listAuthoritativeAssignmentsDetailed(
  ownerUid: string,
  options?: { limit?: number }
): Promise<{ assignments: any[]; truncated: boolean; nextCursor: string | null; docsRead: number }> {
  if (!ownerUid || typeof ownerUid !== 'string') {
    return { assignments: [], truncated: false, nextCursor: null, docsRead: 0 };
  }
  const db = getAuthoritativeFirestore();
  // Review14 #9: never an unbounded list — repeated calls burned the
  // Firestore quota. Default cap 500 newest; paginated callers use
  // listAuthoritativeAssignmentsPage.
  const cap = options?.limit && Number.isFinite(options.limit)
    ? Math.min(1000, Math.max(1, Math.floor(options.limit)))
    : 500;
  const snap = await db
    .collection('homework_assignments')
    .where('ownerUid', '==', ownerUid.trim())
    .orderBy('createdAt', 'desc')
    .limit(cap + 1)
    .get();
  const docs = snap.docs || [];
  const truncated = docs.length > cap;
  const pageDocs = truncated ? docs.slice(0, cap) : docs;
  const assignments = pageDocs
    .map((d: any) => decodeAssignmentDocument(d.data()))
    .filter((assignment: any) => assignment && !srvDeleted(assignment));
  const lastDoc = pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null;
  return {
    assignments,
    truncated,
    nextCursor: truncated && lastDoc ? String(lastDoc.id) : null,
    docsRead: docs.length
  };
}

export async function saveAuthoritativeAssignment(assignment: any, verifiedOwnerUid: string): Promise<any> {
  if (!assignment || !assignment.id) {
    throw new Error('Assignment must contain a valid id');
  }
  if (!verifiedOwnerUid) {
    throw new Error('Unauthorized: verified ownerUid is required');
  }

  const cleanId = String(assignment.id).trim();
  assertSafeFirestoreDocId(cleanId, 'assignment');
  const cleanShortId = assignment.shortId ? String(assignment.shortId).trim() : '';
  if (cleanShortId && !/^[A-Za-z0-9]{6,10}$/.test(cleanShortId)) {
    const err: any = new Error('Invalid shortId format: must be 6-10 alphanumeric characters');
    err.status = 400;
    throw err;
  }

  invalidateServerAssignmentCache(cleanId);

  const db = getAuthoritativeFirestore();
  const docRef = db.collection('homework_assignments').doc(cleanId);
  // Review19 #41: an update that omits shortId (a stale second device
  // syncing a pre-link copy) must not revoke the live link or strip
  // the id — the existing shortId is preserved inside the transaction
  // below. Only an explicit different shortId rotates the link.
  let effectiveShortId = cleanShortId;
  let preservedShortId = false;
  let cleaned = cleanForFirestore({
    ...assignment,
    id: cleanId,
    ...(cleanShortId ? { shortId: cleanShortId } : {}),
    ...(assignment.originalShortId || cleanShortId
      ? { originalShortId: String(assignment.originalShortId || cleanShortId).trim() }
      : {}),
    ownerUid: verifiedOwnerUid,
    isActive: srvActiveVal(assignment.isActive) !== false && !srvStatusIn(assignment.status, SRV_CLOSED_STATUSES) && !srvDeleted(assignment),
    updatedAt: new Date().toISOString()
  });
  delete cleaned.ownerEmail;

  await db.runTransaction(async (transaction: any) => {
    const existingSnap = await transaction.get(docRef);
    let previousShortId = '';
    if (existingSnap.exists) {
      const existing = decodeAssignmentDocument(existingSnap.data());
      if (String(existing?.ownerUid || '').trim() !== verifiedOwnerUid) {
        const err: any = new Error('Forbidden: This homework ID belongs to another account or an unclaimed legacy record.');
        err.status = 403;
        throw err;
      }
      if (srvDeleted(existing)) {
        const err: any = new Error('This homework was deleted and cannot be reactivated. Create a new homework instead.');
        err.status = 410;
        throw err;
      }
      previousShortId = existing?.shortId ? String(existing.shortId).trim() : '';
      if (!cleanShortId && previousShortId && /^[A-Za-z0-9]{6,10}$/.test(previousShortId)) {
        effectiveShortId = previousShortId;
        preservedShortId = true;
        cleaned = { ...cleaned, shortId: previousShortId };
      }
      const preservedOriginalShortId = String(
        existing?.originalShortId || previousShortId || cleaned.originalShortId || cleanShortId || ''
      ).trim();
      if (preservedOriginalShortId) {
        cleaned = { ...cleaned, originalShortId: preservedOriginalShortId };
      }
    }
    if (!existingSnap.exists) {
      // S7-37: every read happens before any write in this transaction
      // (Firestore requires reads-before-writes).
      const revokedSnap = await transaction.get(
        db.collection('homework_short_links').where('assignmentId', '==', cleanId).limit(5)
      );
      for (const rDoc of revokedSnap.docs || []) {
        const rData = rDoc.data() || {};
        if (srvDeleted(rData)) {
          const err: any = new Error('This homework was deleted and cannot be reactivated. Create a new homework instead.');
          err.status = 410;
          throw err;
        }
      }
    }
    const shortRef = effectiveShortId
      ? db.collection('homework_short_links').doc(effectiveShortId)
      : null;
    let preservedLinkTombstoned = false;
    if (shortRef) {
      const existingShortSnap = await transaction.get(shortRef);
      if (existingShortSnap.exists) {
        const shortData = existingShortSnap.data() || {};
        if (
          String(shortData.assignmentId || '').trim() !== cleanId ||
          String(shortData.ownerUid || '').trim() !== verifiedOwnerUid
        ) {
          const err: any = new Error('Conflict: Short homework code is already in use by another assignment.');
          err.status = 409;
          err.code = 'SHORT_ID_COLLISION';
          throw err;
        }
        // A preserved (omitted-in-update) id must not resurrect a
        // link the teacher deliberately revoked: keep the id on the
        // assignment, leave the tombstone doc untouched.
        if (preservedShortId && srvDeleted(shortData)) preservedLinkTombstoned = true;
        // If this short link was permanently deleted (as opposed to merely closed/paused), never allow recreating a deleted assignment under it
        if (!existingSnap.exists && srvDeleted(shortData) && String(shortData.assignmentId || '').trim() === cleanId) {
          const err: any = new Error('This homework was deleted and its short link is permanently revoked.');
          err.status = 410;
          throw err;
        }
      }
    }
    // S7-37: read the previous short link BEFORE the writes below.
    const oldShortRef =
      previousShortId && previousShortId !== effectiveShortId && /^[A-Za-z0-9]{6,10}$/.test(previousShortId)
        ? db.collection('homework_short_links').doc(previousShortId)
        : null;
    const oldShortSnap = oldShortRef ? await transaction.get(oldShortRef) : null;
    const oldShortData = oldShortSnap?.exists ? oldShortSnap.data() || {} : null;
    const encoded = encodeAssignmentDocument(cleaned);
    transaction.set(docRef, encoded);
    if (shortRef && !preservedLinkTombstoned) {
      transaction.set(shortRef, encodeShortLinkDocument(cleaned, verifiedOwnerUid));
    }
    if (oldShortRef) {
      if (
        !oldShortData ||
        (String(oldShortData.ownerUid || '').trim() === verifiedOwnerUid &&
          String(oldShortData.assignmentId || '').trim() === cleanId)
      ) {
        transaction.set(oldShortRef, {
          shortId: previousShortId,
          assignmentId: cleanId,
          ownerUid: verifiedOwnerUid,
          isActive: false,
          deleted: true,
          createdAt: String(cleaned.createdAt || new Date().toISOString()).slice(0, 60),
          updatedAt: new Date().toISOString().slice(0, 60),
          payloadJson: JSON.stringify({ revoked: true, deleted: true })
        });
      }
    }
  });

  if (isCacheableServerAssignment(cleaned)) {
    setBoundedServerCacheEntry(serverAssignmentLookupCache, cleanId, {
      assignment: JSON.parse(JSON.stringify(cleaned)),
      cachedAtMs: Date.now()
    }, SERVER_ASSIGNMENT_CACHE_TTL_MS, SERVER_ASSIGNMENT_CACHE_MAX_ENTRIES);
  } else {
    invalidateServerAssignmentCache(cleanId);
  }

  return cleaned;
}

const SERVER_SHORT_ID_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

function generateServerUniqueShortId(length = 7, excludedIds?: Iterable<string>): string {
  const excluded = new Set<string>();
  if (excludedIds) {
    for (const id of excludedIds) {
      if (id) excluded.add(String(id).trim());
    }
  }
  const safeLen = Math.min(10, Math.max(6, Math.floor(length || 7)));
  for (let attempt = 0; attempt < 32; attempt++) {
    const bytes = crypto.randomBytes(safeLen);
    let candidate = '';
    for (let i = 0; i < safeLen; i++) {
      candidate += SERVER_SHORT_ID_ALPHABET[bytes[i] % SERVER_SHORT_ID_ALPHABET.length];
    }
    if (!excluded.has(candidate)) {
      return candidate;
    }
  }
  throw new Error('Failed to generate a unique short link code');
}

/**
 * Restores the original short-link ID and record (`homework_short_links/{originalShortId}`)
 * for an existing online assignment without creating a new assignment or resetting student progress.
 * Verifies assignment ownership and ensures the original shortId is not occupied by another assignment.
 */
export async function restoreAuthoritativeHomeworkShortLink(
  assignmentId: string,
  verifiedOwnerUid: string,
  preferredOriginalShortId?: string
): Promise<{
  assignment: any;
  restoredShortId: string;
  previousShortId: string;
}> {
  const cleanId = String(assignmentId || '').trim();
  const cleanOwnerUid = String(verifiedOwnerUid || '').trim();
  assertSafeFirestoreDocId(cleanId, 'assignment');
  if (!cleanId) {
    const err: any = new Error('Assignment id is required');
    err.status = 400;
    throw err;
  }
  if (!cleanOwnerUid) {
    const err: any = new Error('Unauthorized: verified ownerUid is required');
    err.status = 401;
    throw err;
  }

  invalidateServerAssignmentCache(cleanId);
  const db = getAuthoritativeFirestore();
  const docRef = db.collection('homework_assignments').doc(cleanId);

  let restoredAssignment: any = null;
  let restoredShortId = '';
  let previousShortId = '';

  await db.runTransaction(async (transaction: any) => {
    const existingSnap = await transaction.get(docRef);
    if (!existingSnap.exists) {
      const err: any = new Error('Assignment not found');
      err.status = 404;
      throw err;
    }
    const existing = decodeAssignmentDocument(existingSnap.data());
    if (String(existing?.ownerUid || '').trim() !== cleanOwnerUid) {
      const err: any = new Error('Forbidden: You do not own this assignment');
      err.status = 403;
      throw err;
    }
    if (srvDeleted(existing) || srvStatusIn(existing?.status, SRV_DELETED_STATUSES)) {
      const err: any = new Error('This homework was deleted and its link cannot be restored');
      err.status = 410;
      throw err;
    }

    previousShortId = existing?.shortId ? String(existing.shortId).trim() : '';
    const storedOriginalShortId = existing?.originalShortId ? String(existing.originalShortId).trim() : '';
    const cleanPreferred = preferredOriginalShortId ? String(preferredOriginalShortId).trim() : '';

    if (
      cleanPreferred &&
      storedOriginalShortId &&
      cleanPreferred !== storedOriginalShortId &&
      cleanPreferred !== previousShortId
    ) {
      const err: any = new Error('Requested shortId does not match the assignment original shortId');
      err.status = 400;
      throw err;
    }

    const targetShortId = storedOriginalShortId || cleanPreferred || previousShortId;
    if (!targetShortId || !/^[A-Za-z0-9]{6,10}$/.test(targetShortId)) {
      const err: any = new Error('Original short-link ID is unavailable or invalid');
      err.status = 400;
      throw err;
    }

    const shortRef = db.collection('homework_short_links').doc(targetShortId);
    const existingShortSnap = await transaction.get(shortRef);
    if (existingShortSnap.exists) {
      const shortData = existingShortSnap.data() || {};
      const shortAssignmentId = String(shortData.assignmentId || '').trim();
      const shortOwnerUid = String(shortData.ownerUid || '').trim();
      if (
        (shortAssignmentId && shortAssignmentId !== cleanId) ||
        (shortOwnerUid && shortOwnerUid !== cleanOwnerUid)
      ) {
        const err: any = new Error('Conflict: Original short-link ID is occupied by another assignment');
        err.status = 409;
        err.code = 'SHORT_ID_COLLISION';
        throw err;
      }
    }

    let oldShortData: any = null;
    const oldShortRef =
      previousShortId && previousShortId !== targetShortId && /^[A-Za-z0-9]{6,10}$/.test(previousShortId)
        ? db.collection('homework_short_links').doc(previousShortId)
        : null;
    if (oldShortRef) {
      const oldShortSnap = await transaction.get(oldShortRef);
      if (oldShortSnap.exists) {
        oldShortData = oldShortSnap.data() || {};
      }
    }

    restoredShortId = targetShortId;
    restoredAssignment = cleanForFirestore({
      ...existing,
      id: cleanId,
      shortId: targetShortId,
      originalShortId: storedOriginalShortId || targetShortId,
      ownerUid: cleanOwnerUid,
      isActive: srvActiveVal(existing.isActive) !== false && !srvStatusIn(existing.status, SRV_CLOSED_STATUSES),
      updatedAt: new Date().toISOString()
    });
    delete restoredAssignment.ownerEmail;

    transaction.set(docRef, encodeAssignmentDocument(restoredAssignment));
    transaction.set(shortRef, encodeShortLinkDocument(restoredAssignment, cleanOwnerUid));

    if (
      oldShortRef &&
      (!oldShortData ||
        (String(oldShortData.ownerUid || '').trim() === cleanOwnerUid &&
          String(oldShortData.assignmentId || '').trim() === cleanId))
    ) {
      transaction.set(oldShortRef, {
        shortId: previousShortId,
        assignmentId: cleanId,
        ownerUid: cleanOwnerUid,
        isActive: false,
        deleted: true,
        createdAt: String(restoredAssignment.createdAt || new Date().toISOString()).slice(0, 60),
        updatedAt: new Date().toISOString().slice(0, 60),
        payloadJson: JSON.stringify({ revoked: true, deleted: true })
      });
    }
  });

  if (restoredAssignment && isCacheableServerAssignment(restoredAssignment)) {
    setBoundedServerCacheEntry(serverAssignmentLookupCache, cleanId, {
      assignment: JSON.parse(JSON.stringify(restoredAssignment)),
      cachedAtMs: Date.now()
    }, SERVER_ASSIGNMENT_CACHE_TTL_MS, SERVER_ASSIGNMENT_CACHE_MAX_ENTRIES);
  } else {
    invalidateServerAssignmentCache(cleanId);
  }

  return {
    assignment: restoredAssignment,
    restoredShortId,
    previousShortId
  };
}

/**
 * Generates a new unique short-link ID for an existing online assignment,
 * makes the new link canonical, and revokes the previous short link atomically
 * while preserving the assignment ID, content, and all student submissions.
 */
export async function regenerateAuthoritativeHomeworkShortLink(
  assignmentId: string,
  verifiedOwnerUid: string,
  requestedNewShortId?: string
): Promise<{
  assignment: any;
  newShortId: string;
  previousShortId: string;
  originalShortId: string;
}> {
  const cleanId = String(assignmentId || '').trim();
  const cleanOwnerUid = String(verifiedOwnerUid || '').trim();
  assertSafeFirestoreDocId(cleanId, 'assignment');
  if (!cleanId) {
    const err: any = new Error('Assignment id is required');
    err.status = 400;
    throw err;
  }
  if (!cleanOwnerUid) {
    const err: any = new Error('Unauthorized: verified ownerUid is required');
    err.status = 401;
    throw err;
  }

  invalidateServerAssignmentCache(cleanId);
  const db = getAuthoritativeFirestore();
  const docRef = db.collection('homework_assignments').doc(cleanId);

  const triedShortIds = new Set<string>();
  let updatedAssignment: any = null;
  let confirmedNewShortId = '';
  let previousShortId = '';
  let originalShortId = '';

  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      await db.runTransaction(async (transaction: any) => {
        const existingSnap = await transaction.get(docRef);
        if (!existingSnap.exists) {
          const err: any = new Error('Assignment not found');
          err.status = 404;
          throw err;
        }
        const existing = decodeAssignmentDocument(existingSnap.data());
        if (String(existing?.ownerUid || '').trim() !== cleanOwnerUid) {
          const err: any = new Error('Forbidden: You do not own this assignment');
          err.status = 403;
          throw err;
        }
        if (srvDeleted(existing) || srvStatusIn(existing?.status, SRV_DELETED_STATUSES)) {
          const err: any = new Error('This homework was deleted and cannot generate a new link');
          err.status = 410;
          throw err;
        }

        previousShortId = existing?.shortId ? String(existing.shortId).trim() : '';
        originalShortId = String(existing?.originalShortId || previousShortId || '').trim();
        if (previousShortId) triedShortIds.add(previousShortId);
        if (originalShortId) triedShortIds.add(originalShortId);

        const cleanRequested =
          attempt === 0 && requestedNewShortId ? String(requestedNewShortId).trim() : '';
        if (cleanRequested && !/^[A-Za-z0-9]{6,10}$/.test(cleanRequested)) {
          const err: any = new Error('Invalid requested shortId format');
          err.status = 400;
          throw err;
        }
        const candidateShortId =
          cleanRequested && !triedShortIds.has(cleanRequested)
            ? cleanRequested
            : generateServerUniqueShortId(7, triedShortIds);
        triedShortIds.add(candidateShortId);

        const newShortRef = db.collection('homework_short_links').doc(candidateShortId);
        const newShortSnap = await transaction.get(newShortRef);
        if (newShortSnap.exists) {
          const err: any = new Error('Conflict: Generated short code is already in use');
          err.status = 409;
          err.code = 'SHORT_ID_COLLISION';
          throw err;
        }

        let oldShortData: any = null;
        const oldShortRef =
          previousShortId && previousShortId !== candidateShortId && /^[A-Za-z0-9]{6,10}$/.test(previousShortId)
            ? db.collection('homework_short_links').doc(previousShortId)
            : null;
        if (oldShortRef) {
          const oldShortSnap = await transaction.get(oldShortRef);
          if (oldShortSnap.exists) {
            oldShortData = oldShortSnap.data() || {};
          }
        }

        confirmedNewShortId = candidateShortId;
        const resolvedOriginalShortId = originalShortId || candidateShortId;
        originalShortId = resolvedOriginalShortId;

        updatedAssignment = cleanForFirestore({
          ...existing,
          id: cleanId,
          shortId: candidateShortId,
          originalShortId: resolvedOriginalShortId,
          ownerUid: cleanOwnerUid,
          isActive: srvActiveVal(existing.isActive) !== false && !srvStatusIn(existing.status, SRV_CLOSED_STATUSES),
          updatedAt: new Date().toISOString()
        });
        delete updatedAssignment.ownerEmail;

        transaction.set(docRef, encodeAssignmentDocument(updatedAssignment));
        transaction.set(newShortRef, encodeShortLinkDocument(updatedAssignment, cleanOwnerUid));

        if (
          oldShortRef &&
          (!oldShortData ||
            (String(oldShortData.ownerUid || '').trim() === cleanOwnerUid &&
              String(oldShortData.assignmentId || '').trim() === cleanId))
        ) {
          transaction.set(oldShortRef, {
            shortId: previousShortId,
            assignmentId: cleanId,
            ownerUid: cleanOwnerUid,
            isActive: false,
            deleted: true,
            createdAt: String(updatedAssignment.createdAt || new Date().toISOString()).slice(0, 60),
            updatedAt: new Date().toISOString().slice(0, 60),
            payloadJson: JSON.stringify({ revoked: true, deleted: true })
          });
        }
      });
      break;
    } catch (err: any) {
      if (err?.code === 'SHORT_ID_COLLISION' && !requestedNewShortId && attempt < 5) {
        continue;
      }
      throw err;
    }
  }

  if (updatedAssignment && isCacheableServerAssignment(updatedAssignment)) {
    setBoundedServerCacheEntry(serverAssignmentLookupCache, cleanId, {
      assignment: JSON.parse(JSON.stringify(updatedAssignment)),
      cachedAtMs: Date.now()
    }, SERVER_ASSIGNMENT_CACHE_TTL_MS, SERVER_ASSIGNMENT_CACHE_MAX_ENTRIES);
  } else {
    invalidateServerAssignmentCache(cleanId);
  }

  return {
    assignment: updatedAssignment,
    newShortId: confirmedNewShortId,
    previousShortId,
    originalShortId
  };
}

/**
 * Canonical Assignment Deletion:
 * 1. Verify ownership on the assignment and any linked homework_short_links.
 * 2. Revoke ALL associated homework_short_links FIRST (fail-closed if revocation fails).
 * 3. Delete the homework_assignments document ONLY AFTER short links are revoked.
 * 4. NEVER delete historical homework_submissions (preserved for teacher reports & audit history).
 * 5. Idempotent on retries if already deleted.
 */
export async function deleteAuthoritativeAssignmentCanonical(id: string, verifiedOwnerUid: string): Promise<{
  id: string;
  deleted: true;
  isActive: false;
  status: 'deleted';
  revokedShortIds: string[];
  alreadyDeleted?: boolean;
}> {
  if (!id || !verifiedOwnerUid) {
    const err: any = new Error('Assignment id and authenticated owner are required');
    err.status = 400;
    throw err;
  }

  const cleanId = String(id).trim();
  assertSafeFirestoreDocId(cleanId, 'assignment');
  const db = getAuthoritativeFirestore();
  const docRef = db.collection('homework_assignments').doc(cleanId);

  const snap = await docRef.get();
  let existing: any = null;
  if (snap.exists) {
    existing = decodeAssignmentDocument(snap.data());
    if (existing.ownerUid !== verifiedOwnerUid) {
      const err: any = new Error('Forbidden: This homework belongs to another teacher account');
      err.status = 403;
      throw err;
    }
  }

  // Discover all short links referencing this assignmentId
  const shortIdsToRevoke = new Set<string>();
  const existingShortId = existing?.shortId ? String(existing.shortId).trim() : '';
  if (existingShortId && /^[A-Za-z0-9]{6,10}$/.test(existingShortId)) {
    shortIdsToRevoke.add(existingShortId);
  }

  const linkedShortSnap = await db
    .collection('homework_short_links')
    .where('assignmentId', '==', cleanId)
    .limit(50)
    .get();
  for (const sDoc of linkedShortSnap.docs || []) {
    const sData = sDoc.data() || {};
    if (sData.ownerUid && String(sData.ownerUid).trim() !== verifiedOwnerUid) {
      // Tenth review #10: a foreign-owned short-link doc that merely
      // POINTS at this assignmentId (squatted via the old rules, which
      // allowed any assignmentId) must not block the owner deleting
      // their own assignment. Skip it — never revoke/touch a foreign
      // doc; once the assignment is gone it resolves as not-found.
      // (An assignment whose own shortId field points at a foreign
      // link to a DIFFERENT assignment still throws below, #19.)
      continue;
    }
    if (sDoc.id && /^[A-Za-z0-9]{6,10}$/.test(sDoc.id)) {
      shortIdsToRevoke.add(sDoc.id);
    }
  }

  invalidateServerAssignmentCache(cleanId);

  if (!snap.exists && shortIdsToRevoke.size === 0) {
    // Idempotent when already canonically deleted and no dangling short links remain
    return {
      id: cleanId,
      deleted: true,
      isActive: false,
      status: 'deleted',
      revokedShortIds: [],
      alreadyDeleted: true
    };
  }

  // If the assignment existed without a shortId, synthesize a deterministic 8-char revocation key
  // so link revocation is always recorded in homework_short_links prior to deleting the assignment doc.
  let syntheticShortId = '';
  if (snap.exists && shortIdsToRevoke.size === 0) {
    let hash = 2166136261;
    for (let i = 0; i < cleanId.length; i++) {
      hash ^= cleanId.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    syntheticShortId = `Rv${(hash >>> 0).toString(36).toUpperCase().padStart(6, '0').slice(0, 6)}`;
    shortIdsToRevoke.add(syntheticShortId);
  }

  const nowIso = new Date().toISOString().slice(0, 60);
  const createdAt = String(existing?.createdAt || nowIso).slice(0, 60);
  const revokedShortIds: string[] = [];
  const tombstoneMeta = cleanForFirestore({
    revoked: true,
    deleted: true,
    id: cleanId,
    ...(existing?.title ? { title: String(existing.title).slice(0, 140) } : {}),
    ...(existing?.groupName ? { groupName: String(existing.groupName).slice(0, 120) } : {}),
    ...(existing?.audienceMode ? { audienceMode: existing.audienceMode } : {}),
    ...(typeof existing?.questionCount === 'number' ? { questionCount: existing.questionCount } : {})
  });

  // Step 1: Revoke ALL associated short links FIRST. Abort deletion if any revocation fails.
  // Review 2026-12-14 #19: existing.shortId was trusted blindly — an
  // assignment whose shortId field pointed at ANOTHER teacher's live
  // short link overwrote (revoked) that link on deletion. Each revoke
  // now runs in a transaction that re-reads the short-link doc and
  // refuses to touch one owned by someone else or pointing at a
  // different assignment. The synthetic Rv… key is the one exception:
  // it is not a real link, so a collision there is skipped, not fatal.
  for (const sid of shortIdsToRevoke) {
    const shortRef = db.collection('homework_short_links').doc(sid);
    let revoked = false;
    await db.runTransaction(async (transaction: any) => {
      const shortSnap = await transaction.get(shortRef);
      if (shortSnap.exists) {
        const shortData = shortSnap.data() || {};
        const shortOwner = String(shortData.ownerUid || '').trim();
        const shortAssignmentId = String(shortData.assignmentId || '').trim();
        const foreign =
          (shortOwner && shortOwner !== verifiedOwnerUid) ||
          (shortAssignmentId && shortAssignmentId !== cleanId);
        if (foreign) {
          if (sid === syntheticShortId) return;
          // Tenth review #10: foreign squat pointing AT this assignment
          // (same assignmentId) — skip revoking it, deletion proceeds.
          if (shortOwner && shortOwner !== verifiedOwnerUid && shortAssignmentId === cleanId) return;
          const err: any = new Error(
            'Forbidden: Short link referenced by this assignment belongs to another teacher account'
          );
          err.status = 403;
          throw err;
        }
      }
      transaction.set(shortRef, {
        shortId: sid,
        assignmentId: cleanId,
        ownerUid: verifiedOwnerUid,
        isActive: false,
        deleted: true,
        createdAt,
        updatedAt: nowIso,
        payloadJson: JSON.stringify(tombstoneMeta)
      });
      revoked = true;
    });
    if (revoked) revokedShortIds.push(sid);
  }

  // Step 2: Only after short links are confirmed revoked, delete homework_assignments/{id}
  if (snap.exists) {
    await docRef.delete();
  }

  invalidateServerAssignmentCache(cleanId);

  // Step 3: Preserve all historical homework_submissions (no deletes emitted here!)
  return {
    id: cleanId,
    deleted: true,
    isActive: false,
    status: 'deleted',
    revokedShortIds,
    alreadyDeleted: !snap.exists
  };
}

export async function softDeleteAuthoritativeAssignment(id: string, verifiedOwnerUid: string): Promise<any> {
  return await deleteAuthoritativeAssignmentCanonical(id, verifiedOwnerUid);
}

// ============================================================================
// AUTHORITATIVE SUBMISSION OPERATIONS & STRICT IMMUTABILITY
// ============================================================================

export async function getAuthoritativeSubmission(id: string): Promise<any | null> {
  if (!id || typeof id !== 'string' || !isSafeFirestoreDocId(id)) return null;
  const db = getAuthoritativeFirestore();
  const snap = await db.collection('homework_submissions').doc(id.trim()).get();
  if (!snap.exists) return null;
  return decodeSubmissionDocument(snap.data());
}

export async function listAuthoritativeSubmissionsPage(
  ownerUid: string,
  assignmentId?: string | null,
  options?: { limit?: number; cursor?: string }
): Promise<{ submissions: any[]; nextCursor: string | null; hasMore: boolean }> {
  if (!ownerUid || typeof ownerUid !== 'string') {
    return { submissions: [], nextCursor: null, hasMore: false };
  }
  const db = getAuthoritativeFirestore();
  const safeLimit = Math.max(1, Math.min(200, Number(options?.limit) || 100));

  let q: any = db
    .collection('homework_submissions')
    .where('ownerUid', '==', ownerUid.trim());
  if (assignmentId) {
    q = q.where('assignmentId', '==', String(assignmentId).trim());
  }
  q = q.orderBy('completedAt', 'desc');
  if (options?.cursor) {
    if (!isSafeFirestoreDocId(options.cursor)) return { submissions: [], nextCursor: null, hasMore: false };
    const cursorSnap = await db.collection('homework_submissions').doc(String(options.cursor).trim()).get();
    if (!cursorSnap.exists) {
      // S7-40: a vanished cursor must terminate pagination, not restart at
      // page 1 with hasMore=true (load-more loop).
      return { submissions: [], nextCursor: null, hasMore: false };
    }
    q = q.startAfter(cursorSnap);
  }
  q = q.limit(safeLimit + 1);

  const snap = await q.get();
  const docs = snap.docs || [];
  const hasMore = docs.length > safeLimit;
  const pageDocs = hasMore ? docs.slice(0, safeLimit) : docs;
  const submissions = pageDocs
    .map((d: any) => decodeSubmissionDocument(d.data()))
    .filter(Boolean);

  const lastDoc = pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null;
  return {
    submissions,
    nextCursor: hasMore && lastDoc ? lastDoc.id : null,
    hasMore
  };
}

export async function listAuthoritativeSubmissions(
  ownerUid: string,
  assignmentId?: string | null
): Promise<any[]> {
  const { submissions } = await listAuthoritativeSubmissionsDetailed(ownerUid, assignmentId);
  return submissions;
}

/** Review18 #27: unpaginated submissions list with truncation marker. */
export async function listAuthoritativeSubmissionsDetailed(
  ownerUid: string,
  assignmentId?: string | null,
  options?: { limit?: number }
): Promise<{ submissions: any[]; truncated: boolean; nextCursor: string | null; docsRead: number }> {
  if (!ownerUid || typeof ownerUid !== 'string') {
    return { submissions: [], truncated: false, nextCursor: null, docsRead: 0 };
  }
  const db = getAuthoritativeFirestore();
  // Review14 #9: bounded like listAllSubmissionsByOwner (500 newest);
  // paginated callers use listAuthoritativeSubmissionsPage.
  const cap = options?.limit && Number.isFinite(options.limit)
    ? Math.min(1000, Math.max(1, Math.floor(options.limit)))
    : 500;
  let q: any = db
    .collection('homework_submissions')
    .where('ownerUid', '==', ownerUid.trim());
  if (assignmentId) {
    q = q.where('assignmentId', '==', String(assignmentId).trim());
  }
  const snap = await q.orderBy('completedAt', 'desc').limit(cap + 1).get();
  const docs = snap.docs || [];
  const truncated = docs.length > cap;
  const pageDocs = truncated ? docs.slice(0, cap) : docs;
  const lastDoc = pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null;
  return {
    submissions: pageDocs.map((d: any) => decodeSubmissionDocument(d.data())).filter(Boolean),
    truncated,
    nextCursor: truncated && lastDoc ? String(lastDoc.id) : null,
    docsRead: docs.length
  };
}

/**
 * Push 19 (MCP get_homework_status / export_backup): list ALL homework
 * submissions for one owner with ONE query, capped at 500 docs.
 * `truncated: true` means the cap cut the list — the caller must say so in
 * its scope note instead of silently reporting a partial total.
 * `docsRead` is the number of docs the query actually returned (cap + 1
 * probe doc when truncated), so the caller can report honest read counts.
 */
export async function listAllSubmissionsByOwner(
  ownerUid: string,
  cap = 500
): Promise<{ submissions: any[]; truncated: boolean; docsRead: number }> {
  if (!ownerUid || typeof ownerUid !== 'string') {
    return { submissions: [], truncated: false, docsRead: 0 };
  }
  const db = getAuthoritativeFirestore();
  const safeCap = Math.max(1, Math.min(500, Number(cap) || 500));
  // Review18 #28: order BEFORE the cap — the unordered limit kept an
  // arbitrary (effectively random) subset, so counts/export could
  // drop the newest submissions and keep ancient ones. Newest-first
  // matches listAuthoritativeSubmissions and uses the existing
  // (ownerUid, completedAt desc) composite index; in-progress docs
  // carry completedAt '' and sort last, never excluded.
  const snap = await db
    .collection('homework_submissions')
    .where('ownerUid', '==', ownerUid.trim())
    .orderBy('completedAt', 'desc')
    .limit(safeCap + 1)
    .get();
  const docs = snap.docs || [];
  const truncated = docs.length > safeCap;
  const pageDocs = truncated ? docs.slice(0, safeCap) : docs;
  return {
    submissions: pageDocs.map((d: any) => decodeSubmissionDocument(d.data())).filter(Boolean),
    truncated,
    docsRead: docs.length
  };
}

function normalizeResponsesForComparison(responses: any): any[] {
  if (!Array.isArray(responses)) return [];
  return responses.map((r: any) => {
    if (!r || typeof r !== 'object') return r ?? null;
    return {
      questionId: String(r.questionId ?? r.exerciseId ?? r.itemId ?? r.id ?? ''),
      questionType: String(r.questionType ?? r.type ?? ''),
      germanWord: String(r.germanWord ?? ''),
      studentAnswer: String(r.studentAnswer ?? r.selectedAnswer ?? r.answer ?? r.submittedAnswer ?? r.text ?? ''),
      correctAnswer: String(r.correctAnswer ?? ''),
      isCorrect: srvFlag(r.isCorrect),
      timeSpentSeconds: Number(r.timeSpentSeconds ?? 0),
      ...(srvFlag(r.isVerbQuestion) ? { isVerbQuestion: true } : {}),
      ...(r.verbId ? { verbId: String(r.verbId) } : {}),
      ...(r.infinitive ? { infinitive: String(r.infinitive) } : {}),
      ...(r.subject ? { subject: String(r.subject) } : {}),
      ...(r.sentence ? { sentence: String(r.sentence) } : {})
    };
  });
}

function normalizeGamificationForComparison(gam: any): string {
  if (!gam || typeof gam !== 'object') return 'null';
  return stableCanonicalStringify(cleanForFirestore(gam));
}

export function areCompletedSubmissionsIdentical(existing: any, incoming: any): boolean {
  if (!existing || !incoming) return false;
  const incomingIsCompleted =
    srvCompleted(incoming);
  if (!incomingIsCompleted) {
    // Downgrading a completed submission back to in_progress is strictly forbidden
    return false;
  }

  if (String(existing.assignmentId || '').trim() !== String(incoming.assignmentId || '').trim()) {
    return false;
  }
  if (
    String(existing.studentName || '').trim().toLowerCase() !==
    String(incoming.studentName || '').trim().toLowerCase()
  ) {
    return false;
  }
  if (String(existing.studentId || '') !== String(incoming.studentId || '')) return false;
  if (String(existing.participantId || '') !== String(incoming.participantId || '')) return false;
  if (String(existing.groupId || '') !== String(incoming.groupId || '')) return false;
  if (String(existing.audienceMode || 'open') !== String(incoming.audienceMode || 'open')) return false;
  if (Number(existing.attemptNumber || 1) !== Number(incoming.attemptNumber || 1)) return false;
  if (srvFlag(existing.completedStudyPhase) !== srvFlag(incoming.completedStudyPhase)) return false;

  // Scores, accuracy, gold, streak, XP, question counts
  if (Number(existing.score ?? existing.correctAnswersCount ?? 0) !== Number(incoming.score ?? incoming.correctAnswersCount ?? 0)) return false;
  if (Number(existing.correctAnswersCount ?? existing.score ?? 0) !== Number(incoming.correctAnswersCount ?? incoming.score ?? 0)) return false;
  if (Number(existing.accuracyPercent ?? existing.scorePercentage ?? existing.accuracy ?? 0) !== Number(incoming.accuracyPercent ?? incoming.scorePercentage ?? incoming.accuracy ?? 0)) return false;
  if (Number(existing.scorePercentage ?? existing.accuracyPercent ?? existing.accuracy ?? 0) !== Number(incoming.scorePercentage ?? incoming.accuracyPercent ?? incoming.accuracy ?? 0)) return false;
  if (Number(existing.totalQuestions ?? 0) !== Number(incoming.totalQuestions ?? 0)) return false;
  if (Number(existing.goldEarned ?? 0) !== Number(incoming.goldEarned ?? 0)) return false;
  if (Number(existing.maxStreak ?? 0) !== Number(incoming.maxStreak ?? 0)) return false;
  if (Number(existing.xpEarned ?? 0) !== Number(incoming.xpEarned ?? 0)) return false;

  // Explicit timestamps and duration (allow omission when caller did not supply timestamps, but reject mismatched values)
  if (
    incoming.startedAt &&
    !incoming._serverDefaultedStartedAt &&
    existing.startedAt &&
    String(existing.startedAt) !== String(incoming.startedAt)
  ) {
    return false;
  }
  if (
    incoming.completedAt &&
    !incoming._serverDefaultedCompletedAt &&
    existing.completedAt &&
    String(existing.completedAt) !== String(incoming.completedAt)
  ) {
    return false;
  }
  if (
    typeof incoming.timeSpentSeconds === 'number' &&
    !incoming._serverComputedTimeSpent &&
    typeof existing.timeSpentSeconds === 'number' &&
    Math.round(existing.timeSpentSeconds) !== Math.round(incoming.timeSpentSeconds)
  ) {
    return false;
  }

  // Deep comparison of gamification state & bonus card results
  if (
    normalizeGamificationForComparison(existing.gamification) !==
    normalizeGamificationForComparison(incoming.gamification)
  ) {
    return false;
  }

  // Deep comparison of all answer & response content
  const existingResponses = normalizeResponsesForComparison(existing.responses);
  const incomingResponses = normalizeResponsesForComparison(incoming.responses);
  if (stableCanonicalStringify(existingResponses) !== stableCanonicalStringify(incomingResponses)) {
    return false;
  }

  return true;
}

// S7-36: erasure tombstone id (hashed; no raw student id in the doc id).
export function studentDataTombstoneId(ownerUid: string, assignmentId: string, kind: string, value: string): string {
  return crypto.createHash('sha256').update(`${ownerUid}::${assignmentId}::${kind}::${value}`).digest('hex');
}

/**
 * Review12 #9: hard cap on completed submissions per OPEN assignment.
 * Open mode has no roster — rotating participantId/name minted
 * unlimited completed docs (up to ~900KB each), burning Firestore
 * quota and growing the teacher's submission list without bound; the
 * per-student maxAttempts cap cannot see rotating identities. 500 is
 * far above a real open class (dozens of participants × a few
 * attempts). Group assignments are roster-bounded already and exempt.
 * Uses the existing (ownerUid, assignmentId, status) composite index
 * (firestore.indexes.json, same index as the in-progress cap); while
 * that index is not yet deployed in the console, the fallback counts
 * all statuses with a threshold raised by the in-progress cap, so the
 * effective bound is 500 with the index and ≤700 without it.
 */
export const MAX_COMPLETED_SUBMISSIONS_PER_OPEN_ASSIGNMENT = 500;

export async function saveAuthoritativeSubmission(
  submission: any,
  parentAssignment: any
): Promise<{ submission: any; isIdempotentRetry?: boolean }> {
  if (!submission || !submission.id) {
    throw new Error('Submission must contain a valid id');
  }
  if (!parentAssignment || !parentAssignment.id) {
    const err: any = new Error('Parent assignment not found');
    err.status = 404;
    throw err;
  }

  const assignmentOwnerUid = String(parentAssignment.ownerUid || '').trim();
  if (!assignmentOwnerUid || srvDeleted(parentAssignment) || srvFlag(parentAssignment.revoked) || srvActiveVal(parentAssignment.isActive) === false || srvStatusIn(parentAssignment.status, [...SRV_CLOSED_STATUSES, ...SRV_DELETED_STATUSES])) {
    const err: any = new Error('Assignment is unavailable or has no valid teacher owner');
    err.status = 403;
    throw err;
  }

  const subId = String(submission.id).trim();
  assertSafeFirestoreDocId(subId, 'submission');
  const db = getAuthoritativeFirestore();
  const docRef = db.collection('homework_submissions').doc(subId);

  const serverFlags = {
    _serverDefaultedStartedAt: Boolean(submission._serverDefaultedStartedAt),
    _serverDefaultedCompletedAt: Boolean(submission._serverDefaultedCompletedAt),
    _serverComputedTimeSpent: Boolean(submission._serverComputedTimeSpent)
  };

  const parentTitle = String(submission.assignmentTitle || parentAssignment.title || '').trim();
  const parentGroupName = String(submission.groupName || parentAssignment.groupName || '').trim();
  const cleaned = cleanForFirestore({
    ...submission,
    id: subId,
    assignmentId: String(parentAssignment.id).trim(),
    ...(parentTitle ? { assignmentTitle: parentTitle } : {}),
    ...(parentGroupName ? { groupName: parentGroupName } : {}),
    ...(parentAssignment.audienceMode || submission.audienceMode
      ? { audienceMode: parentAssignment.audienceMode || submission.audienceMode }
      : {}),
    ...(assignmentOwnerUid ? { ownerUid: assignmentOwnerUid } : {}),
    updatedAt: new Date().toISOString()
  });
  delete cleaned.assignmentFallback;
  delete cleaned.ownerEmail;
  // Review15 #27: identity fields are length-capped at the single write
  // point (the API routes reject overlong values with 400 first; this
  // bounds direct callers too). payloadJson embeds the whole cleaned
  // object, so an uncapped name/participantId/attemptSecret rode every
  // list/export at hundreds of KB. Caps match firestore.rules
  // (studentName <= 150, attemptSecret <= 128) and the top-level
  // denormalized fields in encodeSubmissionDocument.
  if (typeof cleaned.studentName === 'string') cleaned.studentName = cleaned.studentName.trim().slice(0, 150);
  if (typeof cleaned.participantId === 'string') cleaned.participantId = cleaned.participantId.trim().slice(0, 128);
  if (typeof cleaned.studentId === 'string') cleaned.studentId = cleaned.studentId.trim().slice(0, 128);
  if (typeof cleaned.attemptSecret === 'string') cleaned.attemptSecret = cleaned.attemptSecret.trim().slice(0, 120);
  delete cleaned._serverDefaultedStartedAt;
  delete cleaned._serverDefaultedCompletedAt;
  delete cleaned._serverComputedTimeSpent;

  // Scores and rewards are derived ONLY from the stored responses' isCorrect
  // flags, here at the single write point — a caller can never store a
  // gold/score that disagrees with the answers it stores. The API routes
  // already grade responses server-side before calling here, so for API
  // submissions this is idempotent; for direct callers it keeps rewards
  // consistent with the stored answers. Mirrors the /api/homework/submit
  // route: completed => totalQuestions is the answered count, in-progress
  // keeps the larger declared total; score is the correct-answer COUNT.
  const storedResponses = Array.isArray(cleaned.responses) ? cleaned.responses : [];
  // R23 R38: isCorrect:'false'/'لا' (truthy) scored gold; 'نعم' must count.
  const derivedCorrectCount = storedResponses.filter((r: any) => r && srvFlag(r.isCorrect)).length;
  let derivedMaxStreak = 0;
  let derivedRun = 0;
  for (const r of storedResponses) {
    if (r && srvFlag(r.isCorrect)) {
      derivedRun += 1;
      if (derivedRun > derivedMaxStreak) derivedMaxStreak = derivedRun;
    } else {
      derivedRun = 0;
    }
  }
  const storedIsCompleted = srvCompleted(cleaned);
  // S7-33: completed denominator is the assignment's expected total when
  // known (early finish 1/40 must not become 100%); client total only as
  // fallback for assignments without a stored total.
  const expectedTotalQuestions = Math.max(
    Math.floor(srvNumber(parentAssignment.targetQuestionCount) || 0),
    Math.floor(srvNumber(parentAssignment.questionCount) || 0)
  );
  const derivedTotalQuestions = storedIsCompleted
    ? Math.max(storedResponses.length, expectedTotalQuestions > 0 ? expectedTotalQuestions : srvNumber(cleaned.totalQuestions) || 0)
    : Math.max(storedResponses.length, expectedTotalQuestions, srvNumber(cleaned.totalQuestions) || 0);
  const derivedPct =
    derivedTotalQuestions > 0 ? Math.round((derivedCorrectCount / derivedTotalQuestions) * 100) : 0;
  cleaned.totalQuestions = derivedTotalQuestions;
  cleaned.correctAnswersCount = derivedCorrectCount;
  cleaned.scorePercentage = derivedPct;
  cleaned.accuracyPercent = derivedPct;
  cleaned.accuracy = derivedPct;
  cleaned.score = derivedCorrectCount;
  cleaned.goldEarned = derivedCorrectCount * 10;
  cleaned.xpEarned = derivedCorrectCount * 10;
  cleaned.maxStreak = derivedMaxStreak;

  let isIdempotentRetry = false;
  let storedResult: any = cleaned;

  // Server-side maxAttempts enforcement. The assignment's maxAttempts is the
  // only authority: the client-sent attemptNumber is informational and the
  // client-side count (localStorage) is trivially reset, so neither is trusted.
  // Only completed submissions count; an in-progress doc (or an abandoned one)
  // never consumes an attempt. A new doc for the same student + attempt number
  // is a duplicate and is rejected as well.
  const rawMaxAttempts = srvNumber(parentAssignment.maxAttempts);
  const configuredMaxAttempts = Number.isFinite(rawMaxAttempts)
    ? Math.floor(rawMaxAttempts) : NaN;
  // S7-29: allowReplay=false means exactly one completed attempt, whatever
  // maxAttempts says (mirrors the player).
  // Tenth review: maxAttempts unset used to mean UNLIMITED completed
  // submissions per student (quota spam with rotating submission ids).
  // Replay stays generous by default, but bounded: 50 completions per
  // student per assignment is far above any real homework replay.
  const DEFAULT_MAX_COMPLETED_SUBMISSIONS = 50;
  const effectiveMaxAttempts =
    srvActiveVal(parentAssignment.allowReplay) === false
      ? 1
      : Number.isFinite(configuredMaxAttempts) && configuredMaxAttempts >= 1
        ? configuredMaxAttempts
        : DEFAULT_MAX_COMPLETED_SUBMISSIONS;
  const maxAttemptsEnforced = Number.isFinite(effectiveMaxAttempts) && effectiveMaxAttempts >= 1;
  const incomingIsCompleted =
    srvCompleted(cleaned);
  // Review12 #9: store an explicit status so status=='completed'
  // counts (below) can never be evaded by omitting the field.
  if (incomingIsCompleted && !cleaned.status) cleaned.status = 'completed';
  // Tenth review: legacy/open submissions carry neither studentId nor
  // participantId — keying attempt checks on those alone let name-only
  // submissions bypass maxAttempts/duplicate checks entirely. Fall back
  // to the normalized student name (the identity open mode actually has).
  const incomingStudentNameKey = String(cleaned.studentName || '').trim().toLowerCase();
  const incomingStudentKey =
    String(cleaned.studentId || '').trim() ||
    String(cleaned.participantId || '').trim() ||
    (incomingStudentNameKey ? `name:${incomingStudentNameKey}` : '');
  const incomingAttemptNumber = srvNumber(cleaned.attemptNumber) || 1;

  await db.runTransaction(async (t: any) => {
    const existingSnap = await t.get(docRef);
    const existingDecoded = existingSnap.exists
      ? decodeSubmissionDocument(existingSnap.data()) || existingSnap.data()
      : null;
    const existingIsCompleted = Boolean(
      existingDecoded &&
        srvCompleted(existingDecoded)
    );
    // S7-36: an erased student's old submission (started at/before the
    // erasure) must not be resurrected by another device re-uploading its
    // local copy. A genuinely new attempt started after erasure is allowed.
    const tombstoneRefs: any[] = [];
    if (String(cleaned.studentId || '').trim()) {
      tombstoneRefs.push(db.collection('homework_student_data_tombstones').doc(
        studentDataTombstoneId(assignmentOwnerUid, String(parentAssignment.id).trim(), 'studentId', String(cleaned.studentId).trim())
      ));
    }
    if (String(cleaned.participantId || '').trim()) {
      tombstoneRefs.push(db.collection('homework_student_data_tombstones').doc(
        studentDataTombstoneId(assignmentOwnerUid, String(parentAssignment.id).trim(), 'participantId', String(cleaned.participantId).trim())
      ));
    }
    for (const ref of tombstoneRefs) {
      const tombSnap = await t.get(ref);
      if (!tombSnap.exists) continue;
      const deletedAtMs = Number(tombSnap.data()?.deletedAtMs || 0);
      const startedAtMs = Date.parse(String(cleaned.startedAt || ''));
      // Tenth review: a client-claimed FUTURE startedAt used to sail
      // past the tombstone and resurrect erased data. A start time
      // beyond a small clock-skew window is not a genuine new attempt.
      const startedInFuture = Number.isFinite(startedAtMs) && startedAtMs > Date.now() + 5 * 60 * 1000;
      if (!existingIsCompleted && (!Number.isFinite(startedAtMs) || startedAtMs <= deletedAtMs || startedInFuture)) {
        const err: any = new Error('Gone: This student homework data was erased by the teacher');
        err.status = 410;
        err.code = 'STUDENT_DATA_ERASED';
        throw err;
      }
    }
    // Review 2026-12-15 P2-23: in-progress docs were unlimited — anyone
    // holding a homework link could mint rotating-id checkpoint docs
    // (up to ~900 KB each) and burn the Firestore quota. A legitimate
    // student reuses ONE checkpoint doc per attempt (updates hit the
    // existing-doc path below), so cap NEW in-progress docs per student
    // (5: a few devices/attempts) and per assignment (200: a whole
    // class mid-homework, several times over). Completed submissions
    // keep their own maxAttempts cap above; transitioning an existing
    // checkpoint to completed is never blocked here.
    if (!incomingIsCompleted && !existingSnap.exists) {
      const MAX_IN_PROGRESS_PER_STUDENT = 5;
      const MAX_IN_PROGRESS_PER_ASSIGNMENT = 200;
      const buildInProgressQuery = (filtered: boolean) => {
        let q: any = db
          .collection('homework_submissions')
          .where('ownerUid', '==', assignmentOwnerUid)
          .where('assignmentId', '==', String(parentAssignment.id).trim());
        if (filtered) q = q.where('status', '==', 'in_progress');
        return q.limit(MAX_IN_PROGRESS_PER_ASSIGNMENT + 1);
      };
      let inProgressSnap: any;
      try {
        inProgressSnap = await t.get(buildInProgressQuery(true));
      } catch (err: any) {
        // (ownerUid, assignmentId, status) composite index may still be
        // building — fall back to the two-field query and count
        // in-progress docs in memory rather than failing the save.
        const missingIndex = err?.code === 9 || /index/i.test(String(err?.message || ''));
        if (!missingIndex) throw err;
        inProgressSnap = await t.get(buildInProgressQuery(false));
      }
      let inProgressTotal = 0;
      let inProgressForStudent = 0;
      for (const priorDoc of inProgressSnap?.docs || []) {
        const prior = decodeSubmissionDocument(priorDoc.data());
        if (!prior || String(prior.id || priorDoc.id) === subId) continue;
        const priorCompleted =
          srvCompleted(prior);
        if (priorCompleted) continue;
        inProgressTotal += 1;
        const priorStudentKey =
          String(prior.studentId || '').trim() || String(prior.participantId || '').trim();
        const priorNameKey = String(prior.studentName || '').trim().toLowerCase();
        const sameStudent =
          (cleaned.studentId && prior.studentId === cleaned.studentId) ||
          (cleaned.participantId && prior.participantId === cleaned.participantId) ||
          (priorStudentKey && priorStudentKey === incomingStudentKey) ||
          (!priorStudentKey &&
            !cleaned.studentId &&
            !cleaned.participantId &&
            priorNameKey !== '' &&
            priorNameKey === incomingStudentNameKey);
        if (sameStudent) inProgressForStudent += 1;
      }
      if (
        inProgressForStudent >= MAX_IN_PROGRESS_PER_STUDENT ||
        inProgressTotal >= MAX_IN_PROGRESS_PER_ASSIGNMENT
      ) {
        const limitErr: any = new Error(
          'Too many in-progress submissions for this homework. Finish or discard an earlier attempt first.'
        );
        limitErr.status = 429;
        limitErr.code = 'IN_PROGRESS_LIMIT_REACHED';
        throw limitErr;
      }
    }

    // Review12 #9: completed-per-assignment cap for open homework
    // (see MAX_COMPLETED_SUBMISSIONS_PER_OPEN_ASSIGNMENT). Counted
    // inside the transaction with a count aggregation (no document
    // data read; ~1 billed read per 1000 index entries) so concurrent
    // rotating-identity submissions cannot all pass a stale count.
    // An idempotent retry of an already-completed doc is exempt (it
    // is already inside the count); a checkpoint transitioning to
    // completed is counted.
    const isOpenAudience =
      String(cleaned.audienceMode || parentAssignment.audienceMode || 'open') !== 'group';
    if (incomingIsCompleted && !existingIsCompleted && isOpenAudience) {
      const cap = MAX_COMPLETED_SUBMISSIONS_PER_OPEN_ASSIGNMENT;
      const buildCountQuery = (filtered: boolean) => {
        let q: any = db
          .collection('homework_submissions')
          .where('ownerUid', '==', assignmentOwnerUid)
          .where('assignmentId', '==', String(parentAssignment.id).trim());
        if (filtered) q = q.where('status', '==', 'completed');
        return q;
      };
      const isMissingIndex = (err: any) =>
        err?.code === 9 || /index/i.test(String(err?.message || ''));
      let overCap = false;
      try {
        const countSnap = await t.get(buildCountQuery(true).count());
        overCap = Number(countSnap?.data?.()?.count || 0) >= cap;
      } catch (err: any) {
        if (!isMissingIndex(err)) throw err;
        try {
          // Index not deployed yet: count every status and raise the
          // threshold by the per-assignment in-progress cap (200), so
          // in-progress checkpoints alone can never trip this.
          const totalSnap = await t.get(buildCountQuery(false).count());
          overCap = Number(totalSnap?.data?.()?.count || 0) >= cap + 200;
        } catch (fallbackErr: any) {
          if (!isMissingIndex(fallbackErr)) throw fallbackErr;
          // Last resort: bounded doc scan. A full window means the
          // assignment already holds cap+200 submissions — over cap
          // by any accounting.
          const scanSnap = await t.get(buildCountQuery(false).limit(cap + 201));
          const docs = scanSnap?.docs || [];
          if (docs.length >= cap + 201) {
            overCap = true;
          } else {
            let completedTotal = 0;
            for (const priorDoc of docs) {
              const prior = decodeSubmissionDocument(priorDoc.data());
              if (!prior || String(prior.id || priorDoc.id) === subId) continue;
              if (srvCompleted(prior)) {
                completedTotal += 1;
              }
            }
            overCap = completedTotal >= cap;
          }
        }
      }
      if (overCap) {
        const limitErr: any = new Error(
          `Too many completed submissions for this homework (limit ${cap}). Ask the teacher to create a new homework link.`
        );
        limitErr.status = 429;
        limitErr.code = 'COMPLETED_LIMIT_REACHED';
        throw limitErr;
      }
    }

    // S7-29: count completions also when an in-progress checkpoint doc
    // transitions to completed (the normal player path), not only for a
    // brand-new completed doc.
    // S8-43: without an enforced attempt limit there is nothing to count —
    // scanning every submission of the assignment on each completion only
    // burned Firestore reads. Duplicate-attempt rejection below therefore
    // applies when a limit is enforced (allowReplay=false counts as 1).
    if (incomingIsCompleted && !existingIsCompleted && incomingStudentKey && maxAttemptsEnforced) {
      // N9-F15: bound the scan to THIS student (and to maxAttempts+1 docs)
      // — the old query read EVERY submission of the assignment on each
      // completion. The student filter needs the
      // (ownerUid, assignmentId, studentId) / (ownerUid, assignmentId,
      // participantId) composite indexes (firestore.indexes.json); while
      // an index is still building, the filtered query fails with
      // FAILED_PRECONDITION — fall back to the unfiltered scan rather
      // than failing the submission.
      const studentFilterField = cleaned.studentId
        ? 'studentId'
        : (cleaned.participantId ? 'participantId' : null);
      const studentFilterValue = studentFilterField === 'studentId'
        ? String(cleaned.studentId).trim()
        : (studentFilterField === 'participantId' ? String(cleaned.participantId).trim() : '');
      const priorLimit = effectiveMaxAttempts + 1;
      const buildPriorQuery = (filtered: boolean, limit?: number) => {
        let q: any = db
          .collection('homework_submissions')
          .where('ownerUid', '==', assignmentOwnerUid)
          .where('assignmentId', '==', String(parentAssignment.id).trim());
        if (filtered && studentFilterField && studentFilterValue) {
          q = q.where(studentFilterField, '==', studentFilterValue);
        }
        // No limit = exact full scan (only the rare re-scan below uses it).
        return typeof limit === 'number' ? q.limit(limit) : q;
      };
      // Count this student's completions in one snapshot; returns the
      // conflicting doc when this attempt number is already completed.
      const countPriorCompletions = (snap: any): {
        completedCount: number;
        sawInProgress: boolean;
        conflictingDoc: any | null;
      } => {
        let completedCount = 0;
        let sawInProgress = false;
        let conflictingDoc: any | null = null;
        for (const priorDoc of snap?.docs || []) {
          const prior = decodeSubmissionDocument(priorDoc.data());
          if (!prior || String(prior.id || priorDoc.id) === subId) continue;
          const priorCompleted =
            srvCompleted(prior);
          if (!priorCompleted) {
            sawInProgress = true;
            continue;
          }
          const priorStudentKey =
            String(prior.studentId || '').trim() || String(prior.participantId || '').trim();
          const priorNameKey = String(prior.studentName || '').trim().toLowerCase();
          const sameStudent =
            (cleaned.studentId && prior.studentId === cleaned.studentId) ||
            (cleaned.participantId && prior.participantId === cleaned.participantId) ||
            (priorStudentKey && priorStudentKey === incomingStudentKey) ||
            (!priorStudentKey &&
              !cleaned.studentId &&
              !cleaned.participantId &&
              priorNameKey !== '' &&
              priorNameKey === incomingStudentNameKey);
          if (!sameStudent) continue;
          if (Number(prior.attemptNumber || 1) === incomingAttemptNumber) {
            conflictingDoc = { id: String(prior.id || priorDoc.id), completedAt: String(prior.completedAt || '') };
            continue;
          }
          completedCount += 1;
        }
        return { completedCount, sawInProgress, conflictingDoc };
      };
      let priorSnap: any;
      try {
        priorSnap = await t.get(buildPriorQuery(true, priorLimit));
      } catch (err: any) {
        const missingIndex = err?.code === 9 || /index/i.test(String(err?.message || ''));
        if (!missingIndex) throw err;
        priorSnap = await t.get(buildPriorQuery(false, priorLimit));
      }
      let outcome = countPriorCompletions(priorSnap);
      // The limit can hide a completed duplicate behind in-progress docs
      // (a full window with an in-progress doc in it): re-scan unfiltered
      // for exactness in that rare case rather than letting a duplicate
      // attempt through.
      if (
        !outcome.conflictingDoc &&
        (priorSnap?.docs?.length || 0) >= priorLimit &&
        outcome.sawInProgress &&
        outcome.completedCount < effectiveMaxAttempts
      ) {
        // Review13 #39: BOUNDED rescan — completed-only via the
        // (ownerUid, assignmentId, status) index, never an unbounded
        // scan of every submission. With a student filter the window
        // is this student's completions (exact); name-only identity
        // gets a 501-doc completed window (the open-assignment
        // completed cap is 500, so that window is exhaustive there;
        // group rosters are far smaller in practice).
        const buildCompletedQuery = (withStudent: boolean) => {
          let q: any = db
            .collection('homework_submissions')
            .where('ownerUid', '==', assignmentOwnerUid)
            .where('assignmentId', '==', String(parentAssignment.id).trim())
            .where('status', '==', 'completed');
          if (withStudent && studentFilterField && studentFilterValue) {
            q = q.where(studentFilterField, '==', studentFilterValue);
            return q.limit(priorLimit);
          }
          return q.limit(Math.max(priorLimit, MAX_COMPLETED_SUBMISSIONS_PER_OPEN_ASSIGNMENT + 1));
        };
        try {
          priorSnap = await t.get(buildCompletedQuery(true));
        } catch (err: any) {
          const missingIndex = err?.code === 9 || /index/i.test(String(err?.message || ''));
          if (!missingIndex) throw err;
          priorSnap = await t.get(buildCompletedQuery(false));
        }
        const rescanned = countPriorCompletions(priorSnap);
        // Legacy completed docs without a status field are invisible
        // to the status query — keep whichever view saw more.
        if (rescanned.conflictingDoc || rescanned.completedCount > outcome.completedCount) {
          outcome = rescanned;
        }
      }
      if (outcome.conflictingDoc) {
        const dupErr: any = new Error(
          'Conflict: A completed submission already exists for this student and attempt number'
        );
        dupErr.status = 409;
        dupErr.code = 'DUPLICATE_ATTEMPT';
        // N9-F4: name the submission that already holds this attempt, so
        // the teacher can find (and, if it was filed under the wrong
        // name, delete) the conflicting record instead of only knowing
        // the child is locked out.
        dupErr.conflictingSubmissionId = outcome.conflictingDoc.id;
        dupErr.conflictingCompletedAt = outcome.conflictingDoc.completedAt;
        throw dupErr;
      }
      if (maxAttemptsEnforced && outcome.completedCount >= effectiveMaxAttempts) {
        const limitErr: any = new Error(
          `Forbidden: Maximum number of attempts (${effectiveMaxAttempts}) reached for this homework`
        );
        limitErr.status = 403;
        limitErr.code = 'MAX_ATTEMPTS_REACHED';
        throw limitErr;
      }
    }

    if (existingSnap.exists) {
      const existing = decodeSubmissionDocument(existingSnap.data()) || existingSnap.data();

      // 1. Verify ownerUid
      const existingOwner = String(existing.ownerUid || '').trim();
      if (existingOwner !== assignmentOwnerUid) {
        const err: any = new Error('Forbidden: Cannot overwrite submission belonging to another teacher account');
        err.status = 403;
        throw err;
      }

      // S8-119: an in-progress doc must not be moved to another assignment
      // or re-attributed to another student under the same submission id.
      const existingAssignmentId = String(existing.assignmentId || '').trim();
      if (
        existingAssignmentId &&
        existingAssignmentId !== String(parentAssignment.id).trim()
      ) {
        const err: any = new Error('Forbidden: Cannot move a submission to another assignment');
        err.status = 403;
        throw err;
      }
      for (const identityField of ['studentId', 'participantId'] as const) {
        const existingIdentity = String(existing[identityField] || '').trim();
        const incomingIdentity = String(cleaned[identityField] || '').trim();
        if (existingIdentity && incomingIdentity !== existingIdentity) {
          const err: any = new Error(`Forbidden: Cannot change ${identityField} on an existing submission`);
          err.status = 403;
          throw err;
        }
      }

      // 2. Verify studentName
      const existingName = String(existing.studentName || '').trim().toLowerCase();
      const incomingName = String(cleaned.studentName || '').trim().toLowerCase();
      if (existingName && incomingName && existingName !== incomingName) {
        const err: any = new Error('Forbidden: Cannot change studentName on an existing submission');
        err.status = 403;
        throw err;
      }

      // 3. Verify attemptSecret
      if (
        existing.attemptSecret &&
        !attemptSecretEquals(
          String(cleaned.attemptSecret || '').trim(),
          String(existing.attemptSecret).trim()
        )
      ) {
        const err: any = new Error('Forbidden: Invalid attemptSecret for existing submission');
        err.status = 403;
        throw err;
      }

      // 4. Strict Completed Immutability & Semantic Idempotency
      const existingCompleted =
        srvCompleted(existing);
      if (existingCompleted) {
        const isIdentical = areCompletedSubmissionsIdentical(existing, {
          ...cleaned,
          ...serverFlags
        });

        if (isIdentical) {
          isIdempotentRetry = true;
          storedResult = existing;
          return;
        }

        const err: any = new Error(
          'Conflict: Completed submission is locked and cannot be modified or overwritten'
        );
        err.status = 409;
        err.code = 'SUBMISSION_ALREADY_COMPLETED';
        throw err;
      }
    }

    t.set(docRef, encodeSubmissionDocument(cleaned));
  });

  return { submission: storedResult, isIdempotentRetry };
}

// ============================================================================
// DUPLICATE-ATTEMPT CONFLICTS (N9-F4)
// ============================================================================

/**
 * N9-F4: persist a duplicate-attempt rejection as a teacher-visible
 * conflict record. A classmate (or anyone forwarded the link) can file a
 * completed homework under another child's name — the roster is public
 * and group-mode validation is only studentId + name — and the real
 * child is then locked out of that attempt (409 DUPLICATE_ATTEMPT).
 * Full prevention needs per-student secret links (out-of-band
 * distribution — a product change, not this fix): until then the
 * rejection is recorded here with the conflicting submission id, and
 * get_homework_status surfaces it to the teacher. One doc per
 * (assignment, student, attempt); repeat rejections bump rejectionCount.
 * Server-side only (Admin SDK) — no Firestore rules change. Never throws:
 * conflict logging must never fail the submission response.
 */
// Review13 #38: one conflict write per (assignment, student, attempt)
// per 10 minutes per instance — a duplicate-rejection flood must not
// become a Firestore write per request. rejectionCount therefore
// counts windows, not raw rejections (teacher signal unchanged).
const duplicateConflictLastWriteMs = new Map<string, number>();
const DUPLICATE_CONFLICT_WRITE_THROTTLE_MS = 10 * 60 * 1000;
export function __resetDuplicateConflictThrottleForTesting(): void {
  duplicateConflictLastWriteMs.clear();
}

export async function recordDuplicateAttemptConflict(conflict: {
  ownerUid: string;
  assignmentId: string;
  assignmentTitle?: string;
  studentId?: string;
  participantId?: string;
  studentName?: string;
  attemptNumber?: number;
  conflictingSubmissionId: string;
  conflictingCompletedAt?: string;
  rejectedScore?: number;
}): Promise<void> {
  const ownerUid = String(conflict.ownerUid || '').trim();
  const assignmentId = String(conflict.assignmentId || '').trim();
  const studentKey = String(conflict.studentId || conflict.participantId || '').trim();
  if (!ownerUid || !assignmentId || !studentKey || !conflict.conflictingSubmissionId) return;
  const nowIso = new Date().toISOString();
  const attemptNumber = Math.max(1, Math.floor(Number(conflict.attemptNumber) || 1));
  // Review17 #23: the old docId sanitised ids by collapsing every
  // non-alphanumeric run to '_' and truncating at 120 chars, so
  // distinct (assignment, student) pairs — and even different owners
  // with the same ids — collapsed onto one conflict doc. Hash the
  // exact tuple instead; the fields themselves stay on the doc.
  const docId = `conflict_${crypto
    .createHash('sha256')
    .update(JSON.stringify([ownerUid, assignmentId, studentKey, attemptNumber]), 'utf8')
    .digest('hex')}`;
  const lastWrite = duplicateConflictLastWriteMs.get(docId) || 0;
  if (Date.now() - lastWrite < DUPLICATE_CONFLICT_WRITE_THROTTLE_MS) return;
  if (duplicateConflictLastWriteMs.size > 5000) duplicateConflictLastWriteMs.clear();
  duplicateConflictLastWriteMs.set(docId, Date.now());
  try {
    const db = getAuthoritativeFirestore();
    const ref = db.collection('homework_submission_conflicts').doc(docId);
    const existing = await ref.get().catch(() => null);
    const prevCount = Number(existing?.exists ? (existing.data()?.rejectionCount || 0) : 0);
    await ref.set({
      ownerUid,
      assignmentId,
      ...(conflict.assignmentTitle ? { assignmentTitle: String(conflict.assignmentTitle).slice(0, 200) } : {}),
      studentId: conflict.studentId ? String(conflict.studentId) : '',
      ...(conflict.participantId ? { participantId: String(conflict.participantId) } : {}),
      studentName: String(conflict.studentName || ''),
      attemptNumber,
      conflictingSubmissionId: String(conflict.conflictingSubmissionId),
      ...(conflict.conflictingCompletedAt ? { conflictingCompletedAt: String(conflict.conflictingCompletedAt) } : {}),
      ...(typeof conflict.rejectedScore === 'number' ? { rejectedScore: conflict.rejectedScore } : {}),
      rejectedAt: nowIso,
      ...(prevCount === 0 ? { firstRejectedAt: nowIso } : {}),
      updatedAt: nowIso,
      rejectionCount: prevCount + 1
    }, { merge: true });
  } catch {
    // Conflict logging must never fail the submission response.
  }
}

/**
 * N9-F4: list duplicate-attempt conflicts for one teacher, newest first.
 * Review17 #23: order BEFORE the limit in the query — the old
 * limit(100)-then-sort hid the newest conflict once >100 records
 * existed. Needs the homework_submission_conflicts (ownerUid,
 * rejectedAt desc) composite index in firestore.indexes.json.
 */
export async function listHomeworkSubmissionConflicts(ownerUid: string, limit = 50): Promise<any[]> {
  const cleanOwner = String(ownerUid || '').trim();
  if (!cleanOwner) return [];
  const db = getAuthoritativeFirestore();
  const snap = await db
    .collection('homework_submission_conflicts')
    .where('ownerUid', '==', cleanOwner)
    .orderBy('rejectedAt', 'desc')
    .limit(100)
    .get();
  const rows = (snap.docs || []).map((d: any) => ({ id: d.id, ...(d.data() || {}) }));
  rows.sort((a: any, b: any) => {
    const av = String(a.rejectedAt || a.updatedAt || '');
    const bv = String(b.rejectedAt || b.updatedAt || '');
    if (av < bv) return 1;
    if (av > bv) return -1;
    return 0;
  });
  return rows.slice(0, Math.max(0, limit));
}

// ============================================================================
// STUDENT DATA DELETION (teacher-requested erasure)
// ============================================================================

/**
 * Deletes every submission of one student for one assignment, as requested by
 * the owning teacher (e.g. a parent asks for their child's homework data to be
 * removed). Only the assignment's owner may call this (enforced by the route);
 * the local-device copies are purged by the client helper
 * deleteStudentHomeworkData() in homeworkStorageSync.ts.
 */
export async function deleteAuthoritativeSubmissionsForStudent(
  ownerUid: string,
  assignmentId: string,
  identifier: { studentId?: string; participantId?: string }
): Promise<{ deletedCount: number; deletedIds: string[]; complete: boolean }> {
  const cleanOwner = String(ownerUid || '').trim();
  const cleanAssignmentId = String(assignmentId || '').trim();
  const cleanStudentId = String(identifier?.studentId || '').trim();
  const cleanParticipantId = String(identifier?.participantId || '').trim();
  if (!cleanOwner || !cleanAssignmentId || (!cleanStudentId && !cleanParticipantId)) {
    const err: any = new Error('ownerUid, assignmentId and studentId or participantId are required');
    err.status = 400;
    throw err;
  }
  const parentHw = await getAuthoritativeAssignment(cleanAssignmentId);
  // Review19 #16: deleting a homework deliberately RETAINS its
  // submissions, but erasure then 404'd on the missing assignment —
  // the retained data could never be erased. A missing assignment no
  // longer blocks erasure: the scan below is already scoped to
  // ownerUid == caller, so only the caller's own submissions can be
  // deleted, and the tombstone is keyed by the caller's uid too.
  if (parentHw && String(parentHw.ownerUid || '').trim() !== cleanOwner) {
    const err: any = new Error('Forbidden: Assignment belongs to another teacher account');
    err.status = 403;
    throw err;
  }

  const db = getAuthoritativeFirestore();
  // S7-36: write tombstone(s) FIRST so another teacher/student device
  // re-uploading its local copy cannot resurrect the erased data.
  const deletedAtMs = Date.now();
  const tombstoneKinds: Array<[string, string]> = [];
  if (cleanStudentId) tombstoneKinds.push(['studentId', cleanStudentId]);
  if (cleanParticipantId) tombstoneKinds.push(['participantId', cleanParticipantId]);
  for (const [kind, value] of tombstoneKinds) {
    await db
      .collection('homework_student_data_tombstones')
      .doc(studentDataTombstoneId(cleanOwner, cleanAssignmentId, kind, value))
      .set({
        ownerUid: cleanOwner,
        assignmentId: cleanAssignmentId,
        kind,
        deletedAtMs,
        deletedAt: new Date(deletedAtMs).toISOString()
      });
  }
  // Review16 #14: this read ONE page of 1000 and reported success —
  // a student's submissions past the first 1000 (of the whole
  // assignment) survived an erasure request. Cursor-page through ALL
  // of the assignment's submissions; if the safety bound is ever hit,
  // fail loudly instead of reporting a partial erasure as done.
  const deletedIds: string[] = [];
  const PAGE_SIZE = 1000;
  const MAX_PAGES = 100;
  let cursor: any = null;
  let complete = false;
  for (let pageNo = 0; pageNo < MAX_PAGES; pageNo += 1) {
    let q: any = db
      .collection('homework_submissions')
      .where('ownerUid', '==', cleanOwner)
      .where('assignmentId', '==', cleanAssignmentId)
      .orderBy('completedAt', 'asc')
      .limit(PAGE_SIZE);
    if (cursor) q = q.startAfter(cursor);
    const snap = await q.get();
    const docs = snap.docs || [];
    if (docs.length === 0) {
      complete = true;
      break;
    }
    cursor = docs[docs.length - 1];
    for (const docSnap of docs) {
      const decoded = decodeSubmissionDocument(docSnap.data());
      if (!decoded) continue;
      const matchesStudent =
        (cleanStudentId && String(decoded.studentId || '').trim() === cleanStudentId) ||
        (cleanParticipantId && String(decoded.participantId || '').trim() === cleanParticipantId);
      if (!matchesStudent) continue;
      // Delete by the actual doc id, never a stored id field (#31).
      await db.collection('homework_submissions').doc(docSnap.id).delete();
      deletedIds.push(docSnap.id);
    }
    if (docs.length < PAGE_SIZE) {
      complete = true;
      break;
    }
  }
  if (!complete) {
    const err: any = new Error(
      'Student data deletion did not finish scanning all submissions; run it again to continue.'
    );
    err.status = 507;
    err.code = 'DELETION_INCOMPLETE';
    throw err;
  }
  return { deletedCount: deletedIds.length, deletedIds, complete };
}
