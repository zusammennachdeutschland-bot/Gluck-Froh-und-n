/**
 * Parent portal — teacher-side service (browser only).
 *
 * - Token map: LOCAL ONLY (`dl_parent_portal_tokens`: {studentId: token}) —
 *   never inside the synced student record, never via P2P. The report-send
 *   path looks the token up from this map; if a token was created on another
 *   device and has not synced here yet, the link line is silently skipped
 *   for that send (accepted).
 * - Token documents live in Firestore `parent_portal_tokens/{token}` with the
 *   exact keys {token, studentId, ownerUid, createdAt, revoked, lastSnapshotAt}
 *   (no parentPhone, no lastUsedAt). Writes go through
 *   executeSafeFirestoreWrite so a quota cooldown never crashes the UI.
 * - Snapshot documents live in `parent_portal_snapshots/{studentId}`.
 */
import {
  FieldPath,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  type QueryConstraint,
  setDoc,
  updateDoc,
  where
} from 'firebase/firestore';
import {
  auth,
  db,
  executeSafeFirestoreWrite,
  fetchHomeworkApi,
  getHomeworkAuthToken,
  getVercelPublicDomain,
  isFirestoreWriteQuotaExhaustedToday
} from './firebaseCloudSync';
import {
  buildParentPortalLink,
  generateParentPortalToken,
  getFamilyStudentIds,
  isValidParentPortalTokenFormat,
  normalizeParentPortalTokenDoc,
  normalizePortalStudentIds,
  pickReusableParentPortalToken,
  portalTokenDocsToDetach,
  verifyFamilyMergeTokens,
  type ParentPortalTokenDoc
} from './parentPortalToken';
import { safeLocalStorageSetItem } from '../services/storageService';
import { isDeletedRecord } from '../utils/studentGroupGuards.js'; // Round33
import { recordFirestoreRead } from './firestoreReadFreshness';
import { requestPortalRepublish } from './portalPublishEvents';
import { normalizeRecordingStartDatetime } from './recordingStartTime';

// Re-exported for callers that already hold a token (e.g. StudentProfileModal).
export { buildParentPortalLink };
import type { ParentPortalSnapshotDoc } from './parentPortalTypes';

export const PARENT_PORTAL_TOKEN_MAP_KEY = 'dl_parent_portal_tokens';
/** Team30 #10: owner uid the local token map belongs to. */
export const PARENT_PORTAL_TOKEN_MAP_OWNER_KEY = 'dl_parent_portal_tokens_owner';

/** Team30 #18/#12: short-lived validated token-doc cache so publish
 * validation costs at most one read per token per minute. Cleared on
 * every local mutation (create/detach/merge/revoke/logout). */
const validatedTokenDocCache = new Map<string, { doc: ParentPortalTokenDoc | null; atMs: number }>();
const VALIDATED_TOKEN_DOC_TTL_MS = 60 * 1000;

function currentTeacherUid(): string {
  try {
    return auth?.currentUser?.uid || '';
  } catch {
    return '';
  }
}

/** Team30 #10: drop the whole local token map (logout/account switch). */
export function clearLocalParentPortalTokens(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(PARENT_PORTAL_TOKEN_MAP_KEY);
    localStorage.removeItem(PARENT_PORTAL_TOKEN_MAP_OWNER_KEY);
  } catch {
    // Ignore storage errors.
  }
  validatedTokenDocCache.clear();
}

function stampLocalTokenMapOwner(uid: string): void {
  if (!uid || typeof window === 'undefined') return;
  try {
    if (localStorage.getItem(PARENT_PORTAL_TOKEN_MAP_OWNER_KEY) !== uid) {
      safeLocalStorageSetItem(PARENT_PORTAL_TOKEN_MAP_OWNER_KEY, uid);
    }
  } catch {
    // Ignore storage errors.
  }
}

// ---------------------------------------------------------------------------
// Local-only token map
// ---------------------------------------------------------------------------

export function listLocalParentPortalTokens(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    // Team30 #10: a previous account's map must never be served under
    // a new account (studentId collision). Mismatch drops the map;
    // a legacy map with no owner stamp is adopted by the signed-in
    // teacher once (pre-owner-stamp installs keep working), after
    // which mismatch protection applies. Logout clears both keys.
    const uid = currentTeacherUid();
    const owner = localStorage.getItem(PARENT_PORTAL_TOKEN_MAP_OWNER_KEY) || '';
    if (uid && owner && owner !== uid) {
      clearLocalParentPortalTokens();
      return {};
    }
    if (uid && !owner && localStorage.getItem(PARENT_PORTAL_TOKEN_MAP_KEY)) {
      stampLocalTokenMapOwner(uid);
    }
    const raw = localStorage.getItem(PARENT_PORTAL_TOKEN_MAP_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, string> = {};
    for (const [studentId, token] of Object.entries(parsed)) {
      if (typeof token === 'string' && isValidParentPortalTokenFormat(token)) {
        out[studentId] = token;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function getLocalParentPortalToken(studentId: string): string | null {
  if (!studentId) return null;
  return listLocalParentPortalTokens()[studentId] || null;
}

export function setLocalParentPortalToken(studentId: string, token: string): void {
  if (typeof window === 'undefined' || !studentId) return;
  // Review23 R21: a junk token overwrote the stored valid one, and
  // listLocalParentPortalTokens then filtered the junk out — the
  // live link silently vanished from every later report.
  if (!isValidParentPortalTokenFormat(token)) return;
  try {
    const map = listLocalParentPortalTokens();
    map[studentId] = token;
    // Quota-safe write (2026-12-03): raw setItem throws QuotaExceededError
    // on a full WebView localStorage and the old silent catch dropped the
    // whole map write — publishing then failed with "no local token" even
    // though the server docs were loaded. The safe writer evicts heavy keys
    // and retries, and reports failure instead of swallowing it.
    if (!safeLocalStorageSetItem(PARENT_PORTAL_TOKEN_MAP_KEY, JSON.stringify(map))) {
      console.warn('Parent portal: could not persist local token map (storage full?)');
    } else {
      stampLocalTokenMapOwner(currentTeacherUid());
    }
  } catch {
    // Ignore storage errors — the Firestore doc is the source of truth.
  }
}

export function removeLocalParentPortalToken(studentId: string): void {
  if (typeof window === 'undefined' || !studentId) return;
  try {
    const map = listLocalParentPortalTokens();
    delete map[studentId];
    if (!safeLocalStorageSetItem(PARENT_PORTAL_TOKEN_MAP_KEY, JSON.stringify(map))) {
      console.warn('Parent portal: could not persist local token map removal (storage full?)');
    }
  } catch {
    // Ignore storage errors.
  }
}

/**
 * S9 (sixth pass): refresh the local token map from Firestore — the
 * source of truth — on snapshot publish / report send, not only when the
 * portal management page loads. Tokens are bearer secrets, so they are
 * NEVER put in the P2P delta; this one-shot Firestore query is the only
 * cross-device path. Throttled to one query per 60 s per process so a
 * burst of sends does not hammer Firestore; failures are silent (the
 * caller falls back to whatever the local map already holds).
 */
let lastTokenRefreshAtMs = 0;
let tokenRefreshInFlight: Promise<number> | null = null;
export const PORTAL_TOKEN_REFRESH_THROTTLE_MS = 60 * 1000;

export async function refreshLocalParentPortalTokensFromFirestore(
  opts?: { force?: boolean }
): Promise<number> {
  if (typeof window === 'undefined') return 0;
  // Review20 army18: single-flight — a burst of sends/publishes each
  // fired its own token query, and the throttle stamp was set BEFORE
  // the read, so one failed/offline attempt suppressed retries for a
  // full minute and kept serving the pre-rotation (stale) token.
  if (tokenRefreshInFlight) return tokenRefreshInFlight;
  const now = Date.now();
  if (!opts?.force && now - lastTokenRefreshAtMs < PORTAL_TOKEN_REFRESH_THROTTLE_MS) return 0;
  tokenRefreshInFlight = (async () => {
    try {
      const uid = auth?.currentUser?.uid || '';
      if (!uid) return 0;
      const docs = await listParentPortalTokens(uid, { activeOnly: true });
      lastTokenRefreshAtMs = Date.now();
      return syncLocalParentPortalTokens(docs);
    } catch {
      return 0;
    } finally {
      tokenRefreshInFlight = null;
    }
  })();
  return tokenRefreshInFlight;
}

/**
 * Merge server-side tokens into the local map (management page load).
 * Returns how many map entries this call (re)wrote. Callers must NOT
 * assume the map worked: on a full localStorage the write can still fail,
 * and the return value + the warning below are the only visible signal
 * (the old void version swallowed storage errors, so a map that never
 * persisted looked identical to a healthy one until publishing failed as
 * "no local token" — 2026-12-03, 21:59 bulk run with 70 live links).
 */
export function syncLocalParentPortalTokens(docs: ParentPortalTokenDoc[]): number {
  if (typeof window === 'undefined') return 0;
  try {
    const map = listLocalParentPortalTokens();
    let restored = 0;
    const wanted = new Set<string>();
    // S8-109: docs arrive in arbitrary order — an older duplicate must
    // not overwrite the newest/family token, and entries the server no
    // longer covers (revoked / removed from family) must be dropped,
    // not kept forever pointing at a dead link. `docs` is the owner's
    // full token list at every call site (management load, refresh).
    // Team30 #10: never merge another account's docs into this map.
    const uid = currentTeacherUid();
    const active = (docs || []).filter(
      (d) =>
        d &&
        !d.revoked &&
        isValidParentPortalTokenFormat(d.token) &&
        d.studentId &&
        (!uid || d.ownerUid === uid)
    );
    const coveredIds = new Set<string>();
    for (const d of active) for (const id of getFamilyStudentIds(d)) if (id) coveredIds.add(id);
    for (const id of coveredIds) {
      const pick = pickReusableParentPortalToken(active, id);
      if (!pick) continue;
      wanted.add(id);
      if (map[id] !== pick.reuse.token) restored += 1;
      map[id] = pick.reuse.token;
    }
    for (const id of Object.keys(map)) {
      if (!wanted.has(id)) delete map[id];
    }
    if (!safeLocalStorageSetItem(PARENT_PORTAL_TOKEN_MAP_KEY, JSON.stringify(map))) {
      console.warn(
        'Parent portal: local token map could not be saved (storage full?) — publishing falls back to the server token docs'
      );
      return 0;
    }
    stampLocalTokenMapOwner(uid);
    const stillMissing = [...wanted].filter((id) => !listLocalParentPortalTokens()[id]);
    if (stillMissing.length > 0) {
      console.warn(
        'Parent portal: token sync could not restore',
        stillMissing.length,
        'student(s):',
        stillMissing.join(',')
      );
    }
    return restored;
  } catch {
    return 0;
  }
}

// ---------------------------------------------------------------------------
// Portal link
// ---------------------------------------------------------------------------


/**
 * Team30 #25: strip any EXISTING portal-link line that is not the
 * current link. A report text already carrying the previous (revoked)
 * link used to go out with two links, dead one first — dedupe only
 * matched the exact current link. Lines carrying the current link
 * stay (idempotent re-insert).
 */
const PORTAL_LINK_IN_TEXT_RE = /https?:\/\/\S*?#\/parent\/[A-Za-z0-9]{12}\b|https?:\/\/\S*?\/parent\/[A-Za-z0-9]{12}\b/g;
export function stripStalePortalLinkLines(text: string, currentLink: string | null): string {
  if (!text) return text;
  const lines = String(text).split('\n');
  const kept: string[] = [];
  for (const line of lines) {
    const found = line.match(PORTAL_LINK_IN_TEXT_RE);
    if (!found) { kept.push(line); continue; }
    const stale = found.filter((link) => link !== currentLink);
    if (!stale.length) { kept.push(line); continue; }
    // Round-12: remove only the stale link itself (plus any
    // sub-page suffix), never the whole line — report text sharing
    // the line («الواجب صفحة 5 والرابط القديم <link> شوفه») used
    // to be deleted with it. A line left as just the link label
    // («رابط المتابعة:») is still dropped whole.
    let out = line;
    for (const link of stale) {
      // Round-13: take the sub-page/query suffix glued to the
      // stale link with it («…/homework?x=1» survived whole
      // because the suffix cleanup below was blocked by '?').
      const esc = link.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      out = out.replace(
        new RegExp(`${esc}(?:\\/(?:homework|recordings|attendance|grades|home))?(?:\\?[^\\s)\\]،,]*)?`, 'g'),
        ''
      );
    }
    out = out
      .replace(/\/(?:homework|recordings|attendance|grades|home)(?=\s|$|[)\].،,])/g, '')
      .replace(/\s{2,}/g, ' ')
      .replace(/\s+([،,.])/g, '$1')
      // Round-14: residue of a removed link — «رابط المتابعة:.»,
      // «()», a leading «،» — never rides into the report.
      // Round-16: «<link>» angle brackets and a leading «|» too.
      .replace(/<\s*>/g, '')
      .replace(/^[\s،,.()[\]<>|]+/, '')
      .replace(/\(\s*\)/g, '')
      // Round-15: WhatsApp-bold / markdown label residue
      // («*رابط المتابعة:*», «[رابط المتابعة](…)» -> «رابط
      // المتابعة]») and the conjunction two stale links leave
      // behind («<old> و <old> والواجب» -> «و والواجب»).
      // Round-18: بوابة المتابعة / متابعة ولي الأمر / Portal
      // labels, and 📎 — the emoji class needs the u flag, else
      // 📎 (sharing 👈's high surrogate) lost half and left a
      // lone surrogate in the report.
      .replace(/\[?\s*\*{0,2}\s*(?:رابط بوابة أولياء الأمور|بوابة أولياء الأمور|رابط بوابة الأهل|بوابة الأهل|صفحة الطالب|بوابة الطالب|صفحة ولي الأمر|بوابة ولي الأمر|المتابعة من هنا|من هنا(?=\s*[:：])|رابط المتابعة|رابط البوابة|رابط ولي الأمر|بوابة ولي الأمر|بوابة المتابعة|متابعة ولي الأمر|لينك المتابعة|لينك البوابة|لينك ولي الأمر|رابط الطالب|صفحة المتابعة|المتابعة|[Ff]ollow[- ]?up\s+[Ll]ink|[Pp]arent\s+[Pp]ortal\s+[Ll]ink|[Pp]arent\s+[Pp]ortal|[Pp]ortal\s+link|[Pp]ortal)\s*[👇⬆️⬇️👉👈👆🔗📎]*\s*\]?\s*\*{0,2}\s*[:：-]?\s*\*{0,2}\s*/gu, '')
      .replace(/^[\s،,.()[\]<>|\-–—•👇⬆️⬇️👉👈👆🔗📎]+/u, '')
      .replace(/\s*[-–—]\s+(?=[\u0600-\u06FF])/, ' ')
      .replace(/^\s*و\s+/, '')
      .trim();
    // Round-16: a label-only line («رابط المتابعة👇») whose stale
    // link sat on the NEXT line is orphaned once that link goes.
    if (kept.length && /^(?:تابع من هنا|تابع هنا|المتابعة من هنا)\s*[👇⬆️⬇️👉👈👆🔗📎]*\s*[:：-]?\s*$|^(?:[-–—•]\s*)?[👇⬆️⬇️👉👈👆🔗📎]*\s*\*{0,2}\s*(?:رابط بوابة أولياء الأمور|بوابة أولياء الأمور|رابط بوابة الأهل|بوابة الأهل|صفحة الطالب|بوابة الطالب|صفحة ولي الأمر|بوابة ولي الأمر|المتابعة من هنا|من هنا(?=\s*[:：])|رابط المتابعة|رابط البوابة|رابط ولي الأمر|بوابة ولي الأمر|بوابة المتابعة|متابعة ولي الأمر|لينك المتابعة|لينك البوابة|لينك ولي الأمر|رابط الطالب|صفحة المتابعة|المتابعة|[Ff]ollow[- ]?up\s+[Ll]ink|[Pp]arent\s+[Pp]ortal\s+[Ll]ink|[Pp]arent\s+[Pp]ortal|[Pp]ortal\s+link|[Pp]ortal)\s*\*{0,2}\s*[:：-]?\s*[👇⬆️⬇️👉👈👆🔗📎\s]*$/u.test(kept[kept.length - 1].trim()))
      kept.pop();
    if (!out || /^(رابط بوابة أولياء الأمور|بوابة أولياء الأمور|رابط بوابة الأهل|بوابة الأهل|صفحة الطالب|بوابة الطالب|صفحة ولي الأمر|بوابة ولي الأمر|المتابعة من هنا|من هنا|رابط المتابعة|رابط البوابة|رابط ولي الأمر|بوابة ولي الأمر|بوابة المتابعة|متابعة ولي الأمر|لينك المتابعة|لينك البوابة|لينك ولي الأمر|رابط الطالب|صفحة المتابعة|المتابعة|[Ff]ollow[- ]?up\s+[Ll]ink|[Pp]arent\s+[Pp]ortal\s+[Ll]ink|[Pp]arent\s+[Pp]ortal|[Pp]ortal\s+link|[Pp]ortal|رابط|الرابط)\s*[:：.👇⬆️⬇️👉👈👆🔗📎-]*$/u.test(out)) continue;
    kept.push(out);
  }
  // Collapse blank lines left behind by a removed link line (max
  // one), and a doubled separator («---\n---») the removed link
  // line sat between (round-18).
  return kept.join('\n').replace(/\n{3,}/g, '\n\n')
    .replace(/(^|\n)([-–—]{3,})\n\2(?=\n|$)/g, '$1$2');
}

export function buildParentPortalLinkForStudent(studentId: string): string | null {
  const token = getLocalParentPortalToken(studentId);
  if (!token) return null;
  return buildParentPortalLink(getVercelPublicDomain(), token);
}

/**
 * Append the fixed portal link line to a WhatsApp message at SEND time only.
 * Returns the text unchanged when the student has no token — the caller must
 * never block the send. The saved report copy stays clean (the line is added
 * to a local variable, never to the stored text).
 */
export function appendParentPortalLinkLine(
  text: string,
  studentId?: string | null,
  // 2026-12-03: callers that already hold the server token doc pass its
  // token directly (validated) instead of depending on the local map.
  tokenOverride?: string | null
): string {
  if (!studentId) return text;
  // Review23 R21: null/undefined report text crashed on
  // clean.includes once a link existed — send must never block.
  const safeText = typeof text === 'string' ? text : '';
  const link =
    tokenOverride && isValidParentPortalTokenFormat(tokenOverride)
      ? buildParentPortalLink(getVercelPublicDomain(), tokenOverride)
      : buildParentPortalLinkForStudent(studentId);
  if (!link) return text;
  const clean = stripStalePortalLinkLines(safeText, link);
  if (clean.includes(link)) return clean;
  return `${clean}\nرابط المتابعة: ${link}`;
}

/**
 * Insert the fixed portal link line with the student-data header at the
 * BEGINNING of an individual parent report (2026-12-08, Abdo: "نخليه في
 * الأول مع البيانات" — instead of appended at the end). Same send-time
 * rules as appendParentPortalLinkLine: no token = text unchanged, never
 * block the send, saved copy stays clean. The header block is the
 * greeting/intro/student/date/time/cycle lines before the first blank
 * line or body section; the link lands right after it.
 */
export function insertParentPortalLinkLineAtStudentData(
  text: string,
  studentId?: string | null,
  tokenOverride?: string | null
): string {
  if (!studentId) return text;
  // Review23 R21: null/undefined report text crashed on
  // clean.includes once a link existed — send must never block.
  const safeText = typeof text === 'string' ? text : '';
  const link =
    tokenOverride && isValidParentPortalTokenFormat(tokenOverride)
      ? buildParentPortalLink(getVercelPublicDomain(), tokenOverride)
      : buildParentPortalLinkForStudent(studentId);
  if (!link) return text;
  const clean = stripStalePortalLinkLines(safeText, link);
  if (clean.includes(link)) return clean;
  const linkLine = `رابط المتابعة: ${link}`;
  const lines = clean.split('\n');
  const isHeaderLine = (line: string): boolean =>
    /^(السلام عليكم|Guten Tag|Guten Morgen|Good |Hello|📊|👤|📅|⏰|🔢|🇩🇪|⚡)/.test(line) ||
    /(تقرير|كبسولة|Report|Bericht)/.test(line) && /[:🇩🇪]\s*$/.test(line);
  let insertAt = 0;
  for (let i = 0; i < Math.min(lines.length, 10); i += 1) {
    const line = lines[i].trim();
    if (!line) break;
    if (!isHeaderLine(line)) break;
    insertAt = i + 1;
  }
  if (insertAt === 0) return `${linkLine}\n${clean}`;
  lines.splice(insertAt, 0, linkLine);
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Token documents (Firestore, teacher device)
// ---------------------------------------------------------------------------

/**
 * Review20 pass2 #15: the link operation PARTIALLY landed — a live
 * token exists (created/reused/merged family link) but an old duplicate
 * or merged-away link could not be revoked and is still live. Callers
 * must treat this as "link is live, old link still live too": show /
 * publish the token and warn, never report total creation failure and
 * never stop a sibling merge loop halfway.
 */
export class ParentPortalPartialError extends Error {
  readonly partial = true as const;
  readonly token: string;
  constructor(message: string, token: string) {
    super(message);
    this.name = 'ParentPortalPartialError';
    this.token = token;
  }
}

export function isParentPortalPartialError(
  err: unknown
): err is ParentPortalPartialError {
  return (
    err instanceof ParentPortalPartialError ||
    Boolean(
      err &&
        typeof err === 'object' &&
        (err as { partial?: unknown }).partial === true &&
        typeof (err as { token?: unknown }).token === 'string'
    )
  );
}

/**
 * Review20 pass2 #2: archived = does not exist — minting/reusing a
 * portal link for an archived student reopens the exact window the
 * archive sweep closes. Callers that know the student's status pass it
 * in; the service refuses before any read/write. (Callers without the
 * status — profile modal, MCP executor, management page — already
 * guard archived themselves.)
 */
export function assertPortalStudentNotArchived(studentStatus?: string | null, studentArchived?: boolean | null): void {
  // Round-10: legacy archived:true with status 'active' is archived.
  if (studentStatus === 'archived' || studentArchived === true) {
    throw new Error('الطالب مؤرشف — رابط البوابة متوقف ولا يمكن إنشاء رابط جديد له.');
  }
}

/** Team30 #5: deleted = archived for the portal, even when the
 * record still says status:'active' (cascade delete shape). */
export function assertPortalStudentNotDeleted(studentDeleted?: boolean | null): void {
  if (studentDeleted === true) {
    throw new Error('الطالب محذوف — رابط البوابة متوقف ولا يمكن إنشاء رابط جديد له.');
  }
}

function requireTeacherUid(): string {
  const uid = auth?.currentUser?.uid || '';
  if (!uid) throw new Error('يجب تسجيل الدخول أولاً.');
  return uid;
}

/** Team30 #7: a write timeout is ambiguous — the write may still
 * land. Before reporting failure, read back and let `verify` decide
 * whether the intended state is already there. */
function isWriteTimeoutError(err: unknown): boolean {
  return /timed out/i.test(err instanceof Error ? err.message : String(err));
}

async function writeWithTimeoutReconcile<T>(
  write: () => Promise<T>,
  verifyLanded: () => Promise<boolean>
): Promise<T | undefined> {
  try {
    return await executeSafeFirestoreWrite(write);
  } catch (err) {
    if (isWriteTimeoutError(err)) {
      try {
        if (await verifyLanded()) return undefined;
      } catch {
        // Read-back failed too — report the original timeout.
      }
    }
    throw err;
  }
}

const TOKEN_COLLISION = 'parent-portal-token-collision';

/**
 * Team30 #1/#8: detach a SET of students from ONE token doc inside a
 * Firestore transaction — the doc is re-read inside the transaction
 * and the remaining-ids plan recomputed from that fresh read, so two
 * parallel sibling archives can no longer resurrect each other
 * (both read [A,B,C], A writes [B,C], B writes [A,C]). Solo/last
 * student → revoke; family → only the named ids leave, siblings keep
 * the link, primary re-points to the first remaining sibling.
 * Already-revoked / not-covering / gone = success (idempotent).
 */
async function detachStudentsFromTokenDoc(
  token: string,
  studentIds: string[],
  ownerUid: string
): Promise<void> {
  const removeIds = new Set(normalizePortalStudentIds(studentIds));
  if (!isValidParentPortalTokenFormat(token) || removeIds.size === 0) return;
  const ref = doc(db, 'parent_portal_tokens', token);
  await writeWithTimeoutReconcile(
    () =>
      runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return;
        const current = normalizeParentPortalTokenDoc({
          ...(snap.data() || {}),
          token: (snap.data() || {}).token || token
        });
        if (!current || current.revoked) return;
        if (current.ownerUid !== ownerUid) {
          throw new Error('رابط البوابة مش بتاع حسابك — مش هنلمسه.');
        }
        const covered = getFamilyStudentIds(current);
        if (!covered.some((id) => removeIds.has(id))) return;
        const remainingIds = covered.filter((id) => !removeIds.has(id));
        const stamps = { ...(current.lastSnapshotAtByStudent || {}) };
        for (const id of removeIds) delete stamps[id];
        if (remainingIds.length === 0) {
          tx.update(ref, { revoked: true, lastSnapshotAtByStudent: stamps });
        } else {
          tx.update(ref, {
            studentIds: remainingIds,
            studentId: remainingIds[0],
            lastSnapshotAtByStudent: stamps
          });
        }
      }),
    async () => {
      const after = await getParentPortalTokenDocStrict(token);
      return (
        !after ||
        after.revoked ||
        !getFamilyStudentIds(after).some((id) => removeIds.has(id))
      );
    }
  );
  validatedTokenDocCache.delete(token);
}

/** Detach students from every listed doc except `keepToken`.
 * Returns true when any detach failed (old link may still be live). */
async function detachFromOtherTokenDocs(
  docs: ParentPortalTokenDoc[],
  studentIds: string[],
  keepToken: string,
  ownerUid: string
): Promise<boolean> {
  const ids = normalizePortalStudentIds(studentIds);
  const targets = new Map<string, ParentPortalTokenDoc>();
  for (const id of ids) {
    for (const d of portalTokenDocsToDetach(docs, id, keepToken)) {
      targets.set(d.token, d);
    }
  }
  let failed = false;
  for (const target of targets.values()) {
    try {
      await detachStudentsFromTokenDoc(target.token, ids, ownerUid);
    } catch (err) {
      console.warn('Parent portal: could not detach student(s) from token doc:', err);
      failed = true;
    }
  }
  return failed;
}

async function createTokenDoc(
  studentId: string,
  ownerUid: string,
  attempts = 8
): Promise<string> {
  // generateParentPortalToken throws when crypto.getRandomValues is
  // unavailable (insecure context) — callers catch and show an error.
  for (let i = 0; i < attempts; i += 1) {
    const token = generateParentPortalToken();
    const ref = doc(db, 'parent_portal_tokens', token);
    const now = new Date().toISOString();
    try {
      // Team30 #8: create-if-absent inside a transaction — the old
      // get-then-set could overwrite (reassign/revive) a doc created
      // between the check and the write.
      await writeWithTimeoutReconcile(
        () =>
          runTransaction(db, async (tx) => {
            const existing = await tx.get(ref);
            if (existing.exists()) throw new Error(TOKEN_COLLISION);
            tx.set(ref, {
              token,
              studentId,
              ownerUid,
              createdAt: now,
              revoked: false,
              lastSnapshotAt: null
            } satisfies ParentPortalTokenDoc);
          }),
        async () => {
          const after = await getParentPortalTokenDocStrict(token);
          return Boolean(
            after &&
              !after.revoked &&
              after.ownerUid === ownerUid &&
              getFamilyStudentIds(after).includes(studentId)
          );
        }
      );
    } catch (err) {
      if (err instanceof Error && err.message === TOKEN_COLLISION) continue;
      throw err;
    }
    validatedTokenDocCache.delete(token);
    return token;
  }
  throw new Error('تعذر إنشاء رابط فريد — حاول مرة أخرى.');
}

/** Create a fixed portal link for a student (on demand, per student). */
export async function createParentPortalToken(
  studentId: string,
  opts?: { studentStatus?: string | null; studentDeleted?: boolean | null; studentArchived?: boolean | null }
): Promise<string> {
  assertPortalStudentNotArchived(opts?.studentStatus);
  assertPortalStudentNotArchived(undefined, opts?.studentArchived); // Round-10 legacy flag
  assertPortalStudentNotDeleted(opts?.studentDeleted);
  const ownerUid = requireTeacherUid();
  // S8-109: the local map is only a cache — returning its token
  // unverified handed back a revoked/rotated (dead) link. The server
  // list decides: reuse the active token covering this student
  // (family first, then newest), mint only when none is active. A
  // failed server read fails closed instead of minting a duplicate.
  let serverDocs: ParentPortalTokenDoc[];
  try {
    const docs = await listParentPortalTokens(ownerUid, { activeOnly: true });
    serverDocs = docs.filter(
      (d) => d && !d.revoked && getFamilyStudentIds(d).includes(studentId)
    );
  } catch (err) {
    console.warn('Parent portal: could not verify server tokens:', err);
    throw new Error('تعذر التحقق من الرابط الحالي — حاول مرة أخرى.');
  }
  const reusable = pickReusableParentPortalToken(serverDocs, studentId);
  if (reusable) {
    // Team30 #6: clean EVERY other live doc covering this student,
    // not just duplicate solo docs — a duplicate family doc loses
    // only this student, its siblings keep their link. A cleanup
    // failure stays a LIVE second link: record + republish first,
    // then throw the partial error naming it.
    const cleanupFailed = await detachFromOtherTokenDocs(
      serverDocs,
      [studentId],
      reusable.reuse.token,
      ownerUid
    );
    setLocalParentPortalToken(studentId, reusable.reuse.token);
    if (serverDocs.length > 1) requestPortalRepublish();
    if (cleanupFailed) {
      throw new ParentPortalPartialError(
        'الرابط الحالي شغال، بس تعذّر إيقاف رابط قديم مكرر لنفس الطالب — الرابط القديم لسه شغال. حاول مرة أخرى عشان يتلغي.',
        reusable.reuse.token
      );
    }
    return reusable.reuse.token;
  }
  removeLocalParentPortalToken(studentId);
  const token = await createTokenDoc(studentId, ownerUid);
  setLocalParentPortalToken(studentId, token);
  // A brand-new link has NO snapshot yet — without a publish pass the
  // parent opens it to "no data" until the next lesson save/cancel.
  requestPortalRepublish();
  return token;
}

/**
 * S8-21: detach ONE student from every active token doc covering them
 * without killing siblings. Throws on any failed write. Server list
 * is the source of truth; an unreadable list throws (never guess
 * solo vs family from the local map). Team30 #1: each doc detach is
 * transactional (see detachStudentsFromTokenDoc).
 */
async function detachStudentFromPortalTokens(
  ownerUid: string,
  studentId: string,
  excludeToken?: string
): Promise<void> {
  let serverDocs: ParentPortalTokenDoc[];
  try {
    const docs = await listParentPortalTokens(ownerUid, { activeOnly: true });
    serverDocs = docs.filter(
      (d) =>
        d &&
        !d.revoked &&
        d.token !== excludeToken &&
        getFamilyStudentIds(d).includes(studentId)
    );
  } catch (err) {
    console.warn('Parent portal: could not list server tokens:', err);
    throw new Error('تعذر إيقاف الرابط القديم — لم يتم إنشاء رابط جديد');
  }
  const failed = await detachFromOtherTokenDocs(
    serverDocs,
    [studentId],
    excludeToken || '',
    ownerUid
  );
  if (failed) {
    throw new Error('تعذر إيقاف الرابط القديم — لم يتم إنشاء رابط جديد');
  }
}

/** Regenerate: create the new solo link FIRST (Team30 #7 — a create
 * failure used to leave the student with no link at all after the
 * detach), then detach this student from every old doc (siblings
 * keep theirs — S8-21). A detach failure is a partial error: the new
 * link is live and recorded, the old one is named still-live. */
export async function regenerateParentPortalToken(
  studentId: string,
  opts?: { studentStatus?: string | null; studentDeleted?: boolean | null; studentArchived?: boolean | null }
): Promise<string> {
  assertPortalStudentNotArchived(opts?.studentStatus);
  assertPortalStudentNotArchived(undefined, opts?.studentArchived); // Round-10 legacy flag
  assertPortalStudentNotDeleted(opts?.studentDeleted);
  const ownerUid = requireTeacherUid();
  // Verify the server list is readable BEFORE minting, so an
  // unreadable list never leaves a duplicate behind.
  let oldDocs: ParentPortalTokenDoc[];
  try {
    const docs = await listParentPortalTokens(ownerUid, { activeOnly: true });
    oldDocs = docs.filter(
      (d) => d && !d.revoked && getFamilyStudentIds(d).includes(studentId)
    );
  } catch {
    throw new Error('تعذر إيقاف الرابط القديم — لم يتم إنشاء رابط جديد');
  }
  const token = await createTokenDoc(studentId, ownerUid);
  const detachFailed = await detachFromOtherTokenDocs(
    oldDocs,
    [studentId],
    token,
    ownerUid
  );
  setLocalParentPortalToken(studentId, token);
  // The snapshot still carries the old token stamp; a publish pass
  // re-stamps it with the new token (hash includes portalToken, so
  // the dedupe cannot skip it).
  requestPortalRepublish();
  if (detachFailed) {
    throw new ParentPortalPartialError(
      'الرابط الجديد جاهز وشغال، بس تعذّر إيقاف الرابط القديم — الرابط القديم لسه شغال. حاول مرة أخرى عشان يتلغي.',
      token
    );
  }
  return token;
}

/**
 * Revoke a student's portal link (S8-21: siblings on a family link keep
 * theirs — only this student is detached), snapshot deleted, local map
 * entry removed. Returns true ONLY when the server writes landed; on
 * failure the local token is KEPT (the link is still live).
 */
export async function revokeParentPortalToken(studentId: string): Promise<boolean> {
  const ownerUid = auth?.currentUser?.uid || '';
  if (!ownerUid) return false;
  try {
    await detachStudentFromPortalTokens(ownerUid, studentId);
  } catch {
    return false;
  }
  removeLocalParentPortalToken(studentId);
  // Review22 P2: snapshot-delete failure propagates as ok=false so
  // the caller/publisher sweep retries instead of claiming clean.
  return deleteParentPortalSnapshot(studentId);
}

/**
 * Review #26 (2026-12-06): archiving a student revokes their portal
 * access — solo token revoked, family token loses only this student,
 * snapshot deleted. Returns true ONLY when every server write
 * landed; on ANY failure the local token is KEPT so the publisher
 * sweep retries. Never throws.
 */
export async function revokePortalAccessForArchivedStudent(
  studentId: string,
  ownerUid?: string
): Promise<boolean> {
  const cleanId = String(studentId || '').trim();
  if (!cleanId) return false;
  try {
    const uid = String(ownerUid || '').trim() || auth?.currentUser?.uid || '';
    if (!uid) return false;
    let serverDocs: ParentPortalTokenDoc[];
    try {
      const docs = await listParentPortalTokens(uid, { activeOnly: true });
      serverDocs = (docs || []).filter(
        (d) => d && !d.revoked && getFamilyStudentIds(d).includes(cleanId)
      );
    } catch {
      return false;
    }
    if (serverDocs.length > 0) {
      const failed = await detachFromOtherTokenDocs(serverDocs, [cleanId], '', uid);
      if (failed) return false;
    }
    removeLocalParentPortalToken(cleanId);
    return deleteParentPortalSnapshot(cleanId);
  } catch {
    return false;
  }
}

/**
 * Team30 #1/#28: bulk archive/delete revoke — ONE active-token list
 * for the whole batch (the old per-student calls each re-listed
 * every token doc, in parallel, racing on family docs). Detaches
 * are transactional per doc and sequential here; snapshots deleted
 * per student. Returns the ids that are fully clean.
 */
export async function revokePortalAccessForArchivedStudents(
  studentIds: string[],
  ownerUid?: string
): Promise<string[]> {
  const ids = normalizePortalStudentIds(studentIds);
  if (ids.length === 0) return [];
  const uid = String(ownerUid || '').trim() || auth?.currentUser?.uid || '';
  if (!uid) return [];
  let docs: ParentPortalTokenDoc[];
  try {
    docs = await listParentPortalTokens(uid, { activeOnly: true });
  } catch {
    return [];
  }
  const clean: string[] = [];
  for (const id of ids) {
    const covering = docs.filter(
      (d) => d && !d.revoked && getFamilyStudentIds(d).includes(id)
    );
    const failed =
      covering.length > 0
        ? await detachFromOtherTokenDocs(covering, [id], '', uid)
        : false;
    if (failed) continue;
    removeLocalParentPortalToken(id);
    if (await deleteParentPortalSnapshot(id)) clean.push(id);
  }
  return clean;
}

/**
 * Merge two (or more) students under ONE family token (sibling
 * confirmation). Team30 #1/#6/#7: the keep+merge writes run in ONE
 * transaction (re-read + re-verify inside, so a concurrent archive/
 * merge cannot be overwritten), then the merged students are
 * detached from every OTHER live doc (duplicates included), with a
 * partial error if any old link survives. Snapshots are per-student
 * and are NOT touched.
 */
export const MAX_PARENT_PORTAL_FAMILY_STUDENTS = 8;

export async function mergeParentPortalTokensIntoFamily(
  keepToken: string,
  mergeToken: string,
  studentIds: string[]
): Promise<string> {
  const ownerUid = requireTeacherUid();
  const ids = normalizePortalStudentIds(studentIds);
  if (!isValidParentPortalTokenFormat(keepToken) || ids.length < 2) {
    throw new Error('دمج الإخوات محتاج رابطين وطالبين على الأقل.');
  }
  if (ids.length > MAX_PARENT_PORTAL_FAMILY_STUDENTS) {
    throw new Error(
      `رابط العائلة الواحد بيغطي ${MAX_PARENT_PORTAL_FAMILY_STUDENTS} طلاب بالكتير، ودول ${ids.length} طالب على نفس رقم ولي الأمر — لو الرقم غلط عند حد فيهم عدّله الأول، أو قسّمهم على رابطين.`
    );
  }
  const keepRef = doc(db, 'parent_portal_tokens', keepToken);
  const mergeRef =
    mergeToken && mergeToken !== keepToken && isValidParentPortalTokenFormat(mergeToken)
      ? doc(db, 'parent_portal_tokens', mergeToken)
      : null;
  await writeWithTimeoutReconcile(
    () =>
      runTransaction(db, async (tx) => {
        const keepSnap = await tx.get(keepRef);
        const mergeSnap = mergeRef ? await tx.get(mergeRef) : null;
        const keepDoc = keepSnap.exists()
          ? normalizeParentPortalTokenDoc({
              ...(keepSnap.data() || {}),
              token: (keepSnap.data() || {}).token || keepToken
            })
          : null;
        const mergeDoc =
          mergeSnap && mergeSnap.exists()
            ? normalizeParentPortalTokenDoc({
                ...(mergeSnap.data() || {}),
                token: (mergeSnap.data() || {}).token || mergeToken
              })
            : null;
        // OLD-C4 + Team30 #23: both docs verified (incl. keep-doc
        // outside coverage) against the FRESH in-transaction reads.
        const { revokeMerge } = verifyFamilyMergeTokens(keepDoc, mergeDoc, ownerUid, ids);
        tx.update(keepRef, { studentIds: ids, studentId: ids[0] });
        if (revokeMerge && mergeRef && mergeDoc) {
          const remainingIds = getFamilyStudentIds(mergeDoc).filter(
            (id) => !ids.includes(id)
          );
          if (remainingIds.length === 0) {
            tx.update(mergeRef, { revoked: true });
          } else {
            tx.update(mergeRef, {
              studentIds: remainingIds,
              studentId: remainingIds[0]
            });
          }
        }
      }),
    async () => {
      const after = await getParentPortalTokenDocStrict(keepToken);
      return Boolean(
        after &&
          !after.revoked &&
          ids.every((id) => getFamilyStudentIds(after).includes(id))
      );
    }
  );
  validatedTokenDocCache.delete(keepToken);
  if (mergeToken) validatedTokenDocCache.delete(mergeToken);
  // Team30 #6: detach the merged students from every other live doc
  // (duplicate solo/family links), not just the named merge token.
  let cleanupFailed = false;
  try {
    const docs = await listParentPortalTokens(ownerUid, { activeOnly: true });
    cleanupFailed = await detachFromOtherTokenDocs(docs, ids, keepToken, ownerUid);
  } catch (err) {
    console.warn('Parent portal: could not list tokens for merge cleanup:', err);
    cleanupFailed = true;
  }
  for (const id of ids) {
    setLocalParentPortalToken(id, keepToken);
  }
  requestPortalRepublish();
  if (cleanupFailed) {
    throw new ParentPortalPartialError(
      'الدمج تم والإخوات بقوا على الرابط العائلي، بس تعذّر إيقاف رابط قديم — الرابط القديم لسه شغال. حاول الدمج مرة أخرى عشان يتلغي.',
      keepToken
    );
  }
  return keepToken;
}

/**
 * Token docs owned by this teacher. Team30 #28: callers that only
 * need LIVE docs pass activeOnly (revoked history is never read);
 * management passes a limit so revoked history cannot grow the read
 * unbounded. Team30 #23: every doc is normalized (trimmed ids,
 * primary first); malformed docs are dropped, never half-trusted.
 */
export async function listParentPortalTokens(
  ownerUid: string,
  opts?: { activeOnly?: boolean; limit?: number }
): Promise<ParentPortalTokenDoc[]> {
  if (!ownerUid) return [];
  const constraints: QueryConstraint[] = [where('ownerUid', '==', ownerUid)];
  if (opts?.activeOnly) constraints.push(where('revoked', '==', false));
  if (opts?.limit && opts.limit > 0) constraints.push(limit(opts.limit));
  const q = query(collection(db, 'parent_portal_tokens'), ...constraints);
  const snap = await getDocs(q);
  const out: ParentPortalTokenDoc[] = [];
  for (const d of snap.docs || []) {
    const raw = d.data() || {};
    const normalized = normalizeParentPortalTokenDoc({
      ...raw,
      token: raw.token || d.id
    });
    if (normalized) out.push(normalized);
  }
  // S13: a successful token-doc read is a successful Firestore read of
  // portal state — stamp it so the staleness indicator knows.
  recordFirestoreRead('portal');
  return out;
}

/** Read one token doc by token. THROWS on a failed read so callers can
 * tell "doc is gone/revoked" (null / revoked) apart from "could not
 * verify" (network) — the profile must never treat an unverifiable
 * local token as live, nor delete a live one on a network blip. */
export async function getParentPortalTokenDocStrict(
  token: string
): Promise<ParentPortalTokenDoc | null> {
  if (!isValidParentPortalTokenFormat(token)) return null;
  const snap = await getDoc(doc(db, 'parent_portal_tokens', token));
  if (!snap.exists()) return null;
  const raw = snap.data() || {};
  return normalizeParentPortalTokenDoc({ ...raw, token: raw.token || token });
}

/** Read one token doc by token (for the profile-modal "last update" line). */
export async function getParentPortalTokenDoc(
  token: string
): Promise<ParentPortalTokenDoc | null> {
  try {
    return await getParentPortalTokenDocStrict(token);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// "I paid" notices (B6) — teacher-side, via the API (Admin SDK)
// ---------------------------------------------------------------------------

/** One parent "I paid" notice — Firestore parent_payment_notices/{id}.
 * Same shape as ParentPaymentNotice in src/api/expressApp.ts (server). */
export interface ParentPaymentNotice {
  id: string;
  ownerUid: string;
  studentId: string;
  studentName: string;
  parentName: string | null;
  /** Amount shown on the portal at confirm time — informational only. */
  amountDue: number;
  paymentStatus: string;
  createdAt: string;
  handled: boolean;
  handledAt: string | null;
}

/**
 * List "I paid" notices for this teacher (unhandled first, newest first —
 * the server sorts). Teacher UI reads via the API, never Firestore
 * directly, so no firestore.rules change is needed for this collection.
 * Throws on failure — the management page shows its own error + retry.
 */
export async function listParentPaymentNotices(): Promise<ParentPaymentNotice[]> {
  const idToken = await getHomeworkAuthToken();
  const res = await fetchHomeworkApi('/api/parent/payment-notices', {
    headers: { Authorization: `Bearer ${idToken}` }
  });
  if (!res.ok) {
    throw new Error('تعذر تحميل تأكيدات الدفع — حاول مرة أخرى.');
  }
  const data = (await res.json()) as any;
  if (!Array.isArray(data?.notices)) return [];
  return data.notices.filter(
    (n: any) => n && typeof n.id === 'string' && typeof n.studentId === 'string'
  );
}

/**
 * Mark ONE notice handled — dismiss ONLY. This never touches any payment
 * or finance record; Abdo records the payment himself. Returns false when
 * the call fails (the notice stays visible).
 */
export async function markParentPaymentNoticeHandled(noticeId: string): Promise<boolean> {
  const id = String(noticeId || '').trim();
  if (!id) return false;
  let idToken: string;
  try {
    idToken = await getHomeworkAuthToken();
  } catch {
    return false;
  }
  try {
    const res = await fetchHomeworkApi(
      `/api/parent/payment-notices/${encodeURIComponent(id)}/handle`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}` }
      }
    );
    if (!res.ok) return false;
    const data = (await res.json()) as any;
    return data?.success === true;
  } catch {
    return false;
  }
}

/**
 * P9 (fifth-pass review 2026-12-07): retract (removed=true) or
 * un-retract (removed=false) a recording's mirrors. The server sets
 * the `removed` flag on recording_mirrors/{grainId} through the Admin
 * SDK — the teacher app cannot write that collection directly
 * (firestore.rules: owner-only get-by-id). The runners read the flag:
 * they never (re-)upload a removed recording and delete the provider
 * artifacts it still holds. `meta` carries the title/startDatetime
 * the seed needs to age the doc; omit it when unknown (the flag alone
 * still stops uploads from the 48h Grain list). Returns false when the
 * call fails — the caller tells the teacher the mirrors were NOT
 * retracted. Never throws.
 */
/**
 * Round32: normalize the retract meta CLIENT-side too (the server has
 * since R31). seg.startDatetime is typed string but at runtime can be
 * epoch s/ms, a Firestore {seconds} object or Arabic-digit ISO from
 * Dexie/P2P/backup round-trips — sent raw, junk/secret-shaped starts
 * and unbounded titles rode the wire and only the server's copy was
 * clean. Title trims + bounds to the server's 512; an unparseable
 * start is omitted (the flag alone still stops uploads), never sent.
 */
export function buildRecordingMirrorRetractPayload(
  removed: boolean,
  meta?: { title?: unknown; startDatetime?: unknown }
): { removed: boolean; title?: string; startDatetime?: string } {
  const title = typeof meta?.title === 'string' ? meta.title.trim().slice(0, 512) : '';
  const startDatetime = normalizeRecordingStartDatetime(meta?.startDatetime);
  return {
    removed,
    ...(title ? { title } : {}),
    ...(startDatetime ? { startDatetime } : {})
  };
}

export async function setRecordingMirrorRemoved(
  grainRecordingId: string,
  removed: boolean,
  meta?: { title?: unknown; startDatetime?: unknown }
): Promise<boolean> {
  const id = String(grainRecordingId || '').trim();
  if (!id) return false;
  let idToken: string;
  try {
    idToken = await getHomeworkAuthToken();
  } catch {
    return false;
  }
  try {
    const res = await fetchHomeworkApi(
      `/api/teacher/recordings/${encodeURIComponent(id)}/retract`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
        body: JSON.stringify(buildRecordingMirrorRetractPayload(removed, meta))
      }
    );
    if (!res.ok) return false;
    const data = (await res.json()) as any;
    return data?.success === true;
  } catch {
    return false;
  }
}

// --- One-tap record from an "I paid" notice (2026-12-03) ------------------
// The parent's tap only creates the notice — it never records anything.
// When ABDO taps the notice button, the payment is recorded through the
// SAME markCyclePaymentPaid path the Finance screen uses (same
// PaymentRecord + income transaction + lesson updates), then the notice is
// dismissed. Amount = the amount shown on the portal at confirm time.

/** Payload for markCyclePaymentPaid built from a parent "I paid" notice. */
export interface NoticePaymentInput {
  studentId: string;
  studentName: string;
  groupId: string;
  groupName: string;
  amountDue: number;
  amountPaid: number;
  lessonDates: string[];
  lessonIds: string[];
  notes: string;
  accountId?: string;
  // R1-5 (2026-12-06): the open record this notice settles, when one
  // exists — without it markCyclePaymentPaid mints a second paid record
  // while the original debt stays open.
  existingPaymentRecordId?: string;
}

export type NoticePaymentBuildResult =
  | { ok: true; input: NoticePaymentInput }
  | { ok: false; reason: 'no-price' | 'no-student' };

export function buildNoticePaymentInput(
  notice: ParentPaymentNotice,
  student: { id: string; name?: string; groupId?: string } | undefined | null,
  group:
    | { id?: string; name?: string; defaultFinanceAccountId?: string }
    | undefined
    | null,
  financeAccounts: Array<{ id: string; deleted?: boolean }> = [],
  payments: Array<{
    id: string;
    studentId?: string;
    status?: string;
    amountDue?: number;
    amountPaid?: number;
    discountAmount?: number;
    lessonIds?: string[];
    lessonId?: string;
    lessonDates?: string[];
    paymentType?: string;
    deleted?: boolean;
    dueDate?: string;
    createdAt?: string;
  }> = []
): NoticePaymentBuildResult {
  // P2-3 / BUG-09: a 0-amount must never be recorded as paid — a missing
  // price is "no price", not "0 due". Fall back to manual recording.
  if (!notice || (notice.amountDue ?? 0) <= 0) return { ok: false, reason: 'no-price' };
  if (!student?.id) return { ok: false, reason: 'no-student' };
  // Same account priority as the manual Finance flow (getCardAccountId):
  // the group's default account when it is still a live account, else let
  // markCyclePaymentPaid fall back to the first live account.
  const groupDefault = group?.defaultFinanceAccountId;
  const accountId =
    groupDefault && financeAccounts.some((a) => a.id === groupDefault && !isDeletedRecord(a))
      ? groupDefault
      : undefined;
  // R1-5 (2026-12-06): settle the student's ACTUAL open record for this
  // payment — never mint a second paid record beside it. The old input
  // carried no lessonIds and no existingPaymentRecordId, so
  // markCyclePaymentPaid created a brand-new paid record while the original
  // due record stayed open: the money was recorded but the debt remained,
  // and the same amount could be paid twice. Match order: an open record
  // whose remaining balance equals the noticed amount, then an open record
  // whose amountDue equals it, then the oldest open record. With no open
  // record the new-record path (below) is correct — there is no debt to
  // settle, e.g. the due cycle was never materialised as a record.
  const openCandidates = (payments || []).filter(
    (p) =>
      p &&
      !isDeletedRecord(p) && // Round33 variant tombstone
      p.studentId === student.id &&
      p.status !== 'paid' &&
      p.status !== 'exempted' &&
      p.paymentType !== 'exemption' &&
      p.paymentType !== 'advance_payment'
  );
  const remainingOf = (p: (typeof openCandidates)[number]): number =>
    Math.max(0, Math.round(((Number(p.amountDue) || 0) - (Number(p.amountPaid) || 0) - (Number(p.discountAmount) || 0)) * 100) / 100);
  const byDate = (p: (typeof openCandidates)[number]): string =>
    p.dueDate || p.createdAt || '9999-99-99';
  const openRecord =
    openCandidates.find((p) => remainingOf(p) === notice.amountDue) ||
    openCandidates.find((p) => (Number(p.amountDue) || 0) === notice.amountDue) ||
    openCandidates.slice().sort((a, b) => byDate(a).localeCompare(byDate(b)))[0];
  const openLessonIds = openRecord
    ? [
        ...(openRecord.lessonIds || []),
        ...(openRecord.lessonId ? [openRecord.lessonId] : []),
      ].filter((id) => id && !id.startsWith('virtual_'))
    : [];
  return {
    ok: true,
    input: {
      studentId: student.id,
      studentName: notice.studentName || student.name || '',
      groupId: group?.id || student.groupId || '',
      groupName: group?.name || '',
      amountDue: openRecord ? (Number(openRecord.amountDue) || notice.amountDue) : notice.amountDue,
      amountPaid: notice.amountDue,
      lessonDates: openRecord ? (openRecord.lessonDates || []) : [],
      lessonIds: openLessonIds,
      notes: 'تأكيد دفع من البوابة (ولي الأمر ضغط "أنا دفعت")',
      ...(accountId ? { accountId } : {}),
      ...(openRecord ? { existingPaymentRecordId: openRecord.id } : {}),
    },
  };
}

/** True when the student already has a paid record for the same amount
 * today — guards the retry-after-failed-dismiss path from recording the
 * same payment twice in Finance. */
/** Review16 #5: the same-day guard may only swallow a notice when NO
 * open record remains for it to settle. Two cycles at the same price
 * paid the same day: the second notice still has its own open record,
 * so it is a genuine payment, not a retry duplicate. Pure.
 *
 * Review18 #1: an open record is not the only evidence. When the
 * second cycle's debt is only DERIVED (no materialised record), the
 * guard still swallowed the notice: cycle 1 (1600) recorded manually
 * in the morning, the parent then pays cycle 2 (1600) and sends the
 * notice — the same-day same-amount record closed it unrecorded.
 * The notice's own creation time separates the cases: a payment
 * recorded BEFORE the notice existed cannot be this notice's
 * recording, so the notice is a new payment and must record (the
 * teacher's tap is the confirmation). Only a same-amount payment
 * recorded at/after the notice was created can be the retry-after-
 * failed-dismiss duplicate. Legacy payments with no usable timestamp
 * keep the old guard. Pure. */
export function shouldSkipNoticeAsAlreadyRecorded(
  payments: Parameters<typeof hasSameDayPaidRecord>[0],
  studentId: string,
  amount: number,
  today: string,
  hasOpenRecordToSettle: boolean,
  noticeCreatedAt?: string | null
): boolean {
  if (hasOpenRecordToSettle) return false;
  const noticeMs = noticeCreatedAt ? Date.parse(noticeCreatedAt) : NaN;
  if (!Number.isFinite(noticeMs)) {
    return hasSameDayPaidRecord(payments, studentId, amount, today);
  }
  return (payments || []).some((p: any) => {
    if (!p || p.studentId !== studentId || p.status !== 'paid') return false;
    if ((p.amountPaid ?? 0) !== amount || p.paidDate !== today) return false;
    const recordedMs = typeof p.updatedAt === 'number' && p.updatedAt > 0
      ? p.updatedAt
      : (p.createdAt ? Date.parse(p.createdAt) : NaN);
    // No timestamp evidence: keep the retry guard for this record.
    if (!Number.isFinite(recordedMs)) return true;
    return recordedMs >= noticeMs;
  });
}

export function hasSameDayPaidRecord(
  payments:
    | Array<{ studentId?: string; status?: string; amountPaid?: number; paidDate?: string }>
    | undefined
    | null,
  studentId: string,
  amount: number,
  today: string
): boolean {
  if (!payments || !studentId || !today) return false;
  return payments.some(
    (p) =>
      p &&
      p.studentId === studentId &&
      p.status === 'paid' &&
      (p.amountPaid ?? 0) === amount &&
      p.paidDate === today
  );
}

// ---------------------------------------------------------------------------
// Snapshot publish
// ---------------------------------------------------------------------------

/**
 * Cheap content hash (FNV-1a over the JSON) for per-student dedupe.
 * `lastUpdatedAt` is stamped fresh on every build, so it MUST NOT enter
 * the hash — otherwise the hash changes on every pass and the dedupe never
 * skips an unchanged student (2026-11-30 P0: the timestamp inside the
 * hashed object defeated the dedupe and republished every tokened student
 * every 60s, ~19,200 writes/day). JSON.stringify drops undefined-valued
 * keys, so overriding it with undefined removes it from the hashed JSON.
 * `portalToken` deliberately STAYS in the hash: after a regenerate/merge
 * the content is unchanged but the snapshot doc still carries the revoked
 * token stamp the rules bind to — excluding it let the dedupe skip the
 * re-stamp forever. Callers must stamp snapshot.portalToken BEFORE hashing
 * (the publisher hook does).
 */
export function hashParentPortalSnapshot(snapshot: ParentPortalSnapshotDoc): string {
  // Team30 #16: ancestor-set cycle detection (the old WeakSet marked
  // SHARED non-circular references __circular, hiding real changes in
  // a shared sub-object) + a 64-bit-class double hash (the old 32-bit
  // FNV collision skipped a real change). Non-JSON values are marked
  // distinctly (NaN/Infinity/BigInt never collapse to null).
  const stringify = (value: unknown, ancestors: Set<object>): string => {
    if (value === null) return 'null';
    if (typeof value === 'number') {
      return Number.isFinite(value) ? String(value) : `__nonfinite_${value}`;
    }
    if (typeof value === 'bigint') return `__bigint_${value.toString()}`;
    if (typeof value === 'string') return JSON.stringify(value);
    if (typeof value === 'boolean') return String(value);
    if (value === undefined) return '__undefined';
    if (typeof value === 'object') {
      if (ancestors.has(value)) return '__circular';
      ancestors.add(value);
      try {
        if (Array.isArray(value)) {
          return `[${value.map((item) => stringify(item, ancestors)).join(',')}]`;
        }
        const entries = Object.entries(value as Record<string, unknown>)
          .filter(([, v]) => v !== undefined)
          .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
          .map(([k, v]) => `${JSON.stringify(k)}:${stringify(v, ancestors)}`);
        return `{${entries.join(',')}}`;
      } finally {
        ancestors.delete(value);
      }
    }
    return JSON.stringify(String(value));
  };
  const { lastUpdatedAt: _ignored, ...rest } = snapshot as ParentPortalSnapshotDoc &
    Record<string, unknown>;
  void _ignored;
  const json = stringify(rest, new Set());
  let hash1 = 0x811c9dc5;
  let hash2 = 0x01000193;
  for (let i = 0; i < json.length; i += 1) {
    const code = json.charCodeAt(i);
    hash1 ^= code;
    hash1 = Math.imul(hash1, 0x01000193);
    hash2 = Math.imul(hash2 ^ code, 0x85ebca6b);
    hash2 ^= hash2 >>> 13;
  }
  return `fnv1a:${(hash1 >>> 0).toString(16)}:${(hash2 >>> 0).toString(16)}:${json.length}`;
}

/**
 * Publish steps with injectable writes — the split try/catch lives here so
 * a failure names WHICH write failed (snapshot vs token update) in the
 * onError message. Production callers use publishParentPortalSnapshot
 * below, which passes the real Firestore writes; tests pass stubs so each
 * branch can be failed independently.
 */
export async function publishParentPortalSnapshotWithWrites(
  snapshot: ParentPortalSnapshotDoc,
  onError: ((err: unknown) => void) | undefined,
  token: string,
  writeSnapshot: (snapshot: ParentPortalSnapshotDoc) => Promise<void>,
  updateToken: (token: string, nowIso: string, studentId: string) => Promise<void>
): Promise<boolean> {
  const reason = (err: unknown): string => (err instanceof Error ? err.message : String(err));
  // Review 2026-12-14: stamp the owning portal token into the snapshot
  // doc itself so firestore.rules can bind the snapshot to its token.
  const stampedSnapshot: ParentPortalSnapshotDoc = { ...snapshot, portalToken: token };
  try {
    await writeWithTimeoutReconcile(
      () => writeSnapshot(stampedSnapshot),
      async () => parentPortalSnapshotExists(snapshot.studentId)
    );
  } catch (err) {
    console.warn('Parent portal snapshot publish failed (snapshot write):', err);
    console.warn('Parent portal rejected snapshot:', JSON.stringify(stampedSnapshot));
    onError?.(new Error(`snapshot write failed: ${reason(err)}`));
    return false;
  }
  try {
    await executeSafeFirestoreWrite(() =>
      updateToken(token, new Date().toISOString(), snapshot.studentId)
    );
  } catch (err) {
    console.warn('Parent portal snapshot publish failed (token update):', err);
    onError?.(new Error(`token update failed: ${reason(err)}`));
    return false;
  }
  return true;
}

/** Team30 #16: does the snapshot doc still exist server-side? The
 * hash dedupe uses this so a server-deleted snapshot is re-created
 * instead of skipped forever. Throws on a failed read. */
export async function parentPortalSnapshotExists(studentId: string): Promise<boolean> {
  if (!studentId) return false;
  const snap = await getDoc(doc(db, 'parent_portal_snapshots', studentId));
  return snap.exists();
}

/**
 * Team30 #12/#18: resolve a publish token that is VERIFIED live,
 * owned by this teacher, and covering this student. Known docs (when
 * the caller already loaded them) are checked without a read;
 * otherwise one strict read, cached 60s per token. A dead local
 * entry is evicted and the server refresh gets one chance to heal
 * it. Returns null (with onError) instead of publishing under a
 * revoked/foreign/wrong-student stamp.
 */
async function resolveVerifiedPublishToken(
  studentId: string,
  tokenOverride: string | null | undefined,
  knownTokenDocs: ParentPortalTokenDoc[] | undefined,
  onError?: (err: unknown) => void
): Promise<string | null> {
  const uid = currentTeacherUid();
  const verify = async (candidate: string): Promise<boolean> => {
    const known = (knownTokenDocs || []).find((d) => d && d.token === candidate);
    let tokenDoc: ParentPortalTokenDoc | null;
    if (known) {
      tokenDoc = known;
    } else {
      const cached = validatedTokenDocCache.get(candidate);
      if (cached && Date.now() - cached.atMs < VALIDATED_TOKEN_DOC_TTL_MS) {
        tokenDoc = cached.doc;
      } else {
        tokenDoc = await getParentPortalTokenDocStrict(candidate);
        validatedTokenDocCache.set(candidate, { doc: tokenDoc, atMs: Date.now() });
      }
    }
    return Boolean(
      tokenDoc &&
        !tokenDoc.revoked &&
        (!uid || tokenDoc.ownerUid === uid) &&
        getFamilyStudentIds(tokenDoc).includes(studentId)
    );
  };
  const candidate =
    tokenOverride && isValidParentPortalTokenFormat(tokenOverride)
      ? tokenOverride
      : getLocalParentPortalToken(studentId);
  // No docs available to verify against: format-valid candidate
  // proceeds and firestore.rules token proof is the guard (a read
  // per publish would burn quota; the publisher hook validates
  // against server docs on permission-denied — Team30 #12).
  if (candidate && knownTokenDocs === undefined) return candidate;
  if (candidate) {
    try {
      if (await verify(candidate)) return candidate;
    } catch (err) {
      onError?.(new Error(`could not verify portal token: ${err instanceof Error ? err.message : String(err)}`));
      return null;
    }
    // Dead/foreign/wrong-student: evict the local entry so the pass
    // stops retrying it every minute, then try the server refresh.
    if (getLocalParentPortalToken(studentId) === candidate) {
      removeLocalParentPortalToken(studentId);
    }
    validatedTokenDocCache.delete(candidate);
  }
  await refreshLocalParentPortalTokensFromFirestore();
  const refreshed = getLocalParentPortalToken(studentId);
  if (refreshed && knownTokenDocs === undefined) return refreshed;
  if (refreshed && refreshed !== candidate) {
    try {
      if (await verify(refreshed)) return refreshed;
    } catch (err) {
      onError?.(new Error(`could not verify portal token: ${err instanceof Error ? err.message : String(err)}`));
      return null;
    }
    removeLocalParentPortalToken(studentId);
  }
  onError?.(new Error('no local token for student'));
  return null;
}

export async function publishParentPortalSnapshot(
  snapshot: ParentPortalSnapshotDoc,
  onError?: (err: unknown) => void,
  tokenOverride?: string | null,
  opts?: { knownTokenDocs?: ParentPortalTokenDoc[] }
): Promise<boolean> {
  if (!snapshot?.studentId) {
    onError?.(new Error('no student id'));
    return false;
  }
  if (isFirestoreWriteQuotaExhaustedToday()) {
    onError?.(new Error('quota cooldown active'));
    return false;
  }
  const token = await resolveVerifiedPublishToken(
    snapshot.studentId,
    tokenOverride,
    opts?.knownTokenDocs,
    onError
  );
  if (!token) return false;
  return publishParentPortalSnapshotWithWrites(
    snapshot,
    onError,
    token,
    (s) => setDoc(doc(db, 'parent_portal_snapshots', s.studentId), s),
    // Team30 #18: shared stamp + THIS student's own stamp (FieldPath
    // so a studentId containing a dot cannot split the path).
    (t, now, studentId) =>
      updateDoc(
        doc(db, 'parent_portal_tokens', t),
        'lastSnapshotAt',
        now,
        new FieldPath('lastSnapshotAtByStudent', studentId),
        now
      )
  );
}

/** Delete one student's snapshot doc (used on revoke). Review22 P2:
 * returns false on failure instead of swallowing it — revoke callers
 * propagate ok=false and the publisher sweep retries the delete. */
export async function deleteParentPortalSnapshot(studentId: string): Promise<boolean> {
  if (!studentId) return true;
  try {
    await executeSafeFirestoreWrite(() =>
      deleteDoc(doc(db, 'parent_portal_snapshots', studentId))
    );
    return true;
  } catch (err) {
    console.warn('Parent portal: could not delete snapshot doc:', err);
    return false;
  }
}

/**
 * Push 17 — display-only grouping for the parent portal's "latest
 * payments" list. The stored records are NOT changed (no dedupe, no
 * migration): identical rows (same amount AND same date) are folded into
 * one line with a count, so a doubled payment reads as "400 × 2" instead
 * of two identical lines. Consecutive rows only — the history is
 * newest-first, so same-day duplicates are always adjacent. Rows are
 * compared by amount + date only (the snapshot's paymentHistory entries
 * carry no record id); two genuinely separate payments of the same amount
 * on the same day fold the same way, which is the honest reading: same
 * amount, same day, paid together.
 */
export interface GroupedPaymentHistoryRow {
  date: string;
  amount: number;
  count: number;
  /** A8 (sixth-pass 2026-12-07): true when the grouped entries are
   * partial payments (status 'partial'), not full ones. */
  partial?: boolean;
}

export function groupPaymentHistoryRows(
  history: Array<{ date: string; amount: number; status?: string }> | undefined | null
): GroupedPaymentHistoryRow[] {
  if (!history || history.length === 0) return [];
  const rows: GroupedPaymentHistoryRow[] = [];
  for (const entry of history) {
    const date = String(entry?.date || '');
    const amount = Number(entry?.amount);
    if (!date || !Number.isFinite(amount)) continue;
    // A8: a partial payment never merges with a full payment of the same
    // date + amount — the marker must survive the grouping.
    const partial = (entry as { status?: string })?.status === 'partial';
    const last = rows[rows.length - 1];
    if (last && last.date === date && last.amount === amount && !!last.partial === partial) {
      last.count += 1;
    } else {
      rows.push({ date, amount, count: 1, ...(partial ? { partial: true } : {}) });
    }
  }
  return rows;
}
