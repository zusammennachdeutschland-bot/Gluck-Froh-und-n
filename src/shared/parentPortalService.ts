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
  // R44: mint lagged sweep/publisher — expelled/inactive/
  // suspended/disabled/blocked/paused/on_hold/hidden and
  // transferred/deceased statuses minted a live link.
  // R43: graduated/dismissed/left/quit/withdrawn statuses (and
  // Arabic spellings) minted/reused a live link — only the exact
  // 'archived' string was refused.
  const status43 = typeof studentStatus === 'string'
    ? studentStatus.normalize('NFKC').trim().toLowerCase().replace(/[\s-]+/g, '_') : '';
  if (studentArchived === true
    || ['archived', 'is_archived', 'مؤرشف', 'مؤرشفة',
      'graduated', 'متخرجة', 'متخرجه', 'متخرج', 'تخرجت', 'اتخرجت',
      'خريجة', 'خريجه', 'خريج', 'dismissed', 'left', 'quit',
      'withdrawn', 'dropped', 'dropped_out', 'deleted',
      'expelled', 'مطرود', 'مطرودة', 'مفصول', 'مفصولة', 'مفصوله',
      'inactive', 'غير_نشط', 'غير_نشطة', 'suspended', 'موقوف', 'موقوفة',
      'disabled', 'معطل', 'معطلة', 'deactivated', 'blocked', 'محظور',
      'محظورة', 'banned', 'frozen', 'مجمد', 'مجمدة', 'paused', 'متوقف',
      'متوقفة', 'on_hold', 'hidden', 'revoked', 'منسحب', 'منسحبة',
      'transferred', 'انتقلت', 'انتقل', 'منقولة', 'منقول',
      'deceased', 'متوفية', 'متوفي', 'توفيت', 'توفي',
      'on_leave', 'إجازة', 'في_إجازة', 'postponed', 'مؤجلة', 'مؤجل',
      'deferred', 'beurlaubt',
      // R46: vacation/break/excluded + mint lag terminated/
      // removed/trashed/مستبعدة/سابت/ملغية minted a live link.
      'vacation', 'أجازة', 'في_أجازة', 'on_break', 'break', 'استراحة',
      'في_استراحة', 'excluded', 'unenrolled', 'غير_مسجلة', 'غير_مسجل',
      'former', 'alumni', 'sabbatical', 'gap_year', 'leave_of_absence',
      'medical_leave', 'إجازة_مرضية', 'منقطعة', 'منقطع', 'انقطعت', 'انقطع',
      'terminated', 'removed', 'trashed', 'مستبعدة', 'مستبعد',
      'سابت', 'ساب', 'ترك', 'تاركة', 'تارك', 'ملغية', 'ملغي',
      // R47: waitlist/trial/rejected/disappeared/course-done.
      'waitlisted', 'waitlist', 'قائمة_انتظار', 'في_قائمة_الانتظار',
      'trial', 'تجريبية', 'تجريبي', 'في_فترة_تجريبية', 'فترة_تجريبية',
      'probation', 'pending_approval', 'pending_enrollment',
      'بانتظار_الموافقة', 'not_started', 'لسه_ما_بدأتش', 'ما_بدأتش',
      'rejected', 'مرفوضة', 'مرفوض', 'denied', 'deregistered',
      'unregistered', 'no_show', 'never_showed', 'ما_جاتش_خالص',
      'disappeared', 'اختفت', 'اختفى', 'lost_contact', 'انقطع_الاتصال',
      'unreachable', 'مش_بترد', 'مش_بيرد', 'moved_abroad', 'سافرت_بره',
      'سافر_بره', 'relocated', 'changed_school', 'انتقلت_لمدرسة_تانية',
      'course_completed', 'completed_course', 'خلصت_الكورس', 'خلص_الكورس',
      // R48: opted-out/subscription-cancelled/expired family.
      'opted_out', 'opt_out', 'unsubscribed', 'subscription_cancelled',
      'cancelled_subscription', 'subscription_expired', 'membership_expired',
      'expired', 'lapsed', 'not_renewed', 'non_renewed',
      'enrollment_cancelled', 'cancelled_enrollment', 'offboarded',
      'separated', 'ألغت_الاشتراك', 'الغت_الاشتراك', 'اشتراكها_خلص',
      'انتهى_اشتراكها', 'مامتها_سحبتها', 'سحبت_اشتراكها',
      // R49: disenrolled/kicked/graduate/access-revoked family.
      'disenrolled', 'dis_enrolled', 'graduate', 'course_done',
      'done_with_course', 'no_longer_enrolled', 'not_enrolled', 'unenrollment',
      'dropped_course', 'left_course', 'left_group', 'removed_from_group',
      'kicked_out', 'kicked', 'barred', 'blacklisted', 'denied_access',
      'access_revoked', 'portal_revoked', 'link_revoked', 'revoked_link',
      'token_revoked', 'expulsion', 'suspension', 'withdrawal',
      'اتسحبت', 'انسحبت', 'انسحب', 'خرجت_من_الكورس', 'سابت_الكورس',
      'سابت_المجموعة', 'مشيت_من_الكورس', 'اتشالت', 'اتشالت_من_المجموعة',
      'ممنوعة', 'ممنوع', 'محظورة_من_البوابة', 'رابطها_اتلغى', 'رابطه_اتلغى',
      'ما_جددتش', 'ما_جددت', 'لم_تجدد', 'abgemeldet', 'gekündigt',
      'ausgetreten', 'inaktiv', 'gesperrt', 'storniert', 'ausgeschieden',
      'abgebrochen',
      // R50: expelled-student/account-closed/membership-cancelled.
      'expelled_student', 'deactivated_account', 'frozen_account',
      'membership_cancelled', 'plan_cancelled', 'removed_student',
      'student_removed', 'account_closed', 'closed_account',
      'membership_ended', 'registration_cancelled',
      'اتفصلت', 'اتفصل', 'اتوقفت', 'اتوقف',
      'حسابها_اتقفل', 'حسابه_اتقفل', 'اشتراكها_اتلغى', 'اشتراكه_اتلغى',
      'عضويتها_اتلغت', 'عضويته_اتلغت', 'اتلغى_اشتراكها', 'اتلغى_اشتراكه',
      'حسابها_مقفول', 'حسابه_مقفول', 'ausgeschlossen', 'deaktiviert',
      'mitgliedschaft_gekündigt', 'vom_kurs_entfernt',
      'aus_dem_kurs_entfernt', 'konto_geschlossen',
      // R51: account-suspended/enrollment-ended/access-expired.
      'account_suspended', 'account_blocked', 'account_disabled', 'account_deleted', 'deleted_account', 'dropped_student', 'inactive_student', 'suspended_student', 'blocked_student', 'enrollment_ended', 'enrollment_expired', 'access_expired', 'access_disabled', 'portal_disabled', 'portal_blocked', 'link_disabled', 'plan_expired', 'plan_ended', 'subscription_ended', 'registration_ended', 'اتطردت', 'اتطرد', 'حسابها_اتعطل', 'حسابه_اتعطل', 'حسابها_اتحظر', 'حسابه_اتحظر', 'حسابها_اتمسح', 'حسابه_اتمسح', 'اشتراكها_انتهى', 'اشتراكه_انتهى', 'عضويتها_انتهت', 'عضويته_انتهت', 'تسجيلها_اتلغى', 'تسجيله_اتلغى', 'رابطها_اتقفل', 'رابطه_اتقفل', 'اتمنعت_من_البوابة', 'اتمنع_من_البوابة', 'konto_deaktiviert', 'konto_gesperrt', 'abonnement_gekündigt', 'vertrag_gekündigt',
      // R52: contract-terminated/withdrawn-student/left-school/
      // banned-student/suspended-account family.
      'termination', 'contract_terminated', 'membership_terminated', 'membership_canceled', 'enrollment_canceled', 'withdrawn_student', 'student_withdrawn', 'left_school', 'dropout', 'permission_revoked', 'banned_student', 'suspended_account', 'disabled_account', 'blocked_account', 'archived_student', 'student_archived', 'deleted_student', 'student_deleted', 'inactive_account', 'account_inactive', 'اترفدت', 'اترفد', 'اتفصلت_من_المدرسة', 'اتفصل_من_المدرسة', 'سحبت_ملفها', 'سحب_ملفه', 'سابت_المدرسة', 'ساب_المدرسة', 'مشيت_من_المدرسة', 'مشي_من_المدرسة', 'عقدها_اتفسخ', 'عقده_اتفسخ', 'عقدها_انتهى', 'عقده_انتهى', 'حسابها_اتجمد', 'حسابه_اتجمد', 'اتجمد_حسابها', 'اتجمد_حسابه', 'رابطها_اتسحب', 'رابطه_اتسحب', 'صلاحيتها_اتسحبت', 'صلاحيته_اتسحبت', 'اتحذفت', 'اتحذف', 'vertrag_beendet', 'mitgliedschaft_beendet', 'konto_gelöscht', 'zugang_gesperrt', 'zugang_widerrufen', 'aus_der_schule_ausgetreten', 'schulabgang', 'enrollment_terminated', 'registration_canceled', 'membership_revoked', 'access_terminated', 'account_terminated', 'pupil_removed', 'course_dropped', 'resigned', 'contract_cancelled', 'contract_canceled', 'subscription_terminated', 'terminated_student', 'student_terminated', 'student_blocked', 'account_frozen', 'اتشالت_من_الكورس', 'اتشال_من_الكورس', 'انسحبت_من_الكورس', 'انسحب_من_الكورس', 'اتمنعت_من_الدخول', 'اتمنع_من_الدخول', 'ممنوعة_من_الدخول', 'ممنوع_من_الدخول', 'kurs_abgebrochen', 'vom_kurs_abgemeldet', 'teilnahme_beendet', 'enrollment_revoked', 'registration_revoked', 'pupil_withdrawn', 'student_expelled', 'student_dismissed', 'removed_from_course', 'deactivated_student', 'student_deactivated', 'account_deactivated', 'portal_access_revoked', 'ساب_الكورس', 'schule_verlassen', 'vom_unterricht_ausgeschlossen', 'pupil_expelled', 'pupil_dismissed', 'pupil_deactivated', 'pupil_suspended', 'student_suspended', 'student_banned', 'student_frozen', 'course_terminated', 'course_cancelled', 'course_ended', 'withdrawn_from_course', 'student_left', 'participant_removed', 'member_removed', 'membership_suspended', 'portal_suspended', 'access_suspended', 'link_suspended', 'اتفصلت_من_الكورس', 'اتطردت_من_الكورس', 'انسحبت_من_المجموعة', 'حسابها_اتوقف', 'رابطها_اتجمد', 'تسجيلها_انتهى', 'vom_kurs_ausgeschlossen', 'aus_der_gruppe_entfernt', 'zugang_entzogen', 'konto_eingefroren', 'learner_removed', 'learner_expelled', 'learner_suspended', 'trainee_removed', 'candidate_withdrawn', 'enrollee_removed', 'subscription_suspended', 'plan_suspended', 'billing_cancelled', 'access_blocked', 'account_banned', 'user_deleted', 'profile_deleted', 'اتقفل_حسابها', 'عضويتها_اتوقفت', 'تسجيلها_اتجمد', 'zugang_blockiert', 'zugang_deaktiviert', 'teilnahme_abgebrochen', 'aus_dem_kurs_geworfen', 'member_suspended', 'student_dropped', 'dropped_out_student', 'login_disabled', 'login_blocked', 'signin_disabled', 'account_locked', 'account_removed', 'access_denied', 'student_barred', 'اتشطبت_عضويتها', 'اتقفلت_عضويتها', 'اتمنعت_من_الكورس', 'ممنوعة_من_الكورس', 'ممنوع_من_الكورس', 'anmeldung_storniert', 'abmeldung_erfolgt', 'zugang_verweigert', 'enrollment_withdrawn', 'registration_withdrawn', 'course_access_revoked', 'portal_access_disabled', 'parent_access_revoked', 'student_unenrolled', 'unenrolled_student', 'membership_lapsed', 'subscription_lapsed', 'removed_from_portal', 'portal_removed', 'link_revoked_student', 'اتلغت_عضويتها_من_الكورس', 'اتسحبت_من_البوابة', 'اتقفل_رابطها', 'رابطها_اتعطل', 'حسابها_اتقفل_نهائيا', 'حسابه_اتقفل_نهائيا', 'مفصولة_من_الكورس', 'مفصول_من_الكورس', 'اتشطبت_من_الكورس', 'اتشطب_من_الكورس', 'kurszugang_widerrufen', 'zugang_zum_kurs_entzogen', 'teilnahme_gekündigt', 'anmeldung_widerrufen', 'vom_portal_entfernt', 'schüler_abgemeldet', 'expelled_from_school', 'banned_from_portal', 'course_access_terminated', 'portal_access_terminated', 'parent_access_terminated', 'profile_deactivated', 'user_deactivated', 'portal_deactivated', 'access_deactivated', 'ممنوعة_من_البوابة', 'ممنوع_من_البوابة', 'اتحظرت_من_البوابة', 'اتحظر_من_البوابة', 'قيدها_اتلغى', 'قيده_اتلغى', 'اتحذفت_من_البوابة', 'اتحذف_من_البوابة', 'kurszugang_gesperrt', 'schüler_ausgeschlossen', 'schülerin_ausgeschlossen', 'portalzugang_gesperrt', 'learner_withdrawn', 'pupil_banned', 'member_deactivated', 'member_terminated', 'parent_blocked', 'guardian_blocked', 'family_removed', 'family_blocked', 'seat_revoked', 'place_revoked', 'spot_cancelled', 'class_access_revoked', 'lesson_access_revoked', 'group_access_revoked', 'removed_from_class', 'expelled_from_course', 'banned_from_course', 'barred_from_portal', 'blacklisted_student', 'allowlist_removed', 'whitelist_removed', 'اتحطت_في_القايمة_السودا', 'اتمنعت_من_الحصص', 'محرومة_من_الدخول', 'اتلغى_مكانها', 'مكانها_اتلغى', 'حجزها_اتلغى', 'اتسحب_مكانها', 'vom_unterricht_abgemeldet', 'gruppenzugang_gesperrt', 'zugang_zum_portal_entzogen', 'schülerin_abgemeldet', 'kursplatz_gekündigt', 'platz_storniert', 'dropped_from_course', 'enrolment_terminated', 'portal_access_denied', 'kicked_from_group', 'removed_from_roster', 'roster_removed', 'withdrawn_from_school', 'permanently_excluded', 'اتشطبت_من_المجموعة', 'اتشطب_من_المجموعة', 'اتشالت_من_الكشف', 'اتشال_من_الكشف', 'endgültig_ausgeschlossen', 'aus_dem_kurs_ausgeschlossen', 'course_access_suspended', 'portal_login_disabled', 'student_disenrolled', 'class_removed', 'group_removed', 'seat_cancelled', 'place_cancelled', 'booking_revoked', 'guardian_access_revoked', 'parent_portal_revoked', 'portal_link_revoked', 'portal_link_disabled', 'student_closed', 'enrollment_closed', 'removed_from_classroom', 'expelled_from_group', 'banned_from_group', 'اتلغى_تسجيلها', 'اتسحب_قيدها', 'اتشالت_من_الفصل', 'اتطردت_من_المجموعة', 'اتقفلت_من_البوابة', 'اتمنعت_من_المجموعة', 'kursplatz_storniert', 'teilnahme_ausgeschlossen', 'vom_portal_ausgeschlossen', 'schüler_entfernt', 'admission_revoked', 'admission_cancelled', 'seat_withdrawn', 'place_withdrawn', 'spot_revoked', 'spot_withdrawn', 'class_access_suspended', 'lesson_access_suspended', 'group_access_suspended', 'kicked_from_course', 'kicked_from_class', 'barred_from_class', 'barred_from_course', 'barred_from_group', 'excluded_from_class', 'excluded_from_group', 'excluded_from_course', 'disenrolled_from_course', 'dropped_from_class', 'dropped_from_group', 'parent_access_disabled', 'guardian_access_disabled', 'student_suspended_from_course', 'class_dropped', 'booking_cancelled', 'seat_terminated', 'enrollment_suspended', 'registration_suspended', 'guardian_suspended', 'family_suspended', 'اتلغى_قيدها', 'اتسحب_تسجيلها', 'اتطردت_من_الكلاس', 'اتمنعت_من_الكلاس', 'مكانها_اتسحب', 'حجزها_اتشال', 'اتحظرت_من_المجموعة', 'anmeldung_gekündigt', 'kurszugang_entfernt', 'gruppenplatz_storniert', 'teilnehmer_entfernt', 'teilnehmerin_entfernt', 'aus_der_klasse_entfernt', 'klassenplatz_storniert', 'course_banned', 'class_banned', 'group_banned', 'login_suspended', 'course_blocked', 'class_blocked', 'group_blocked', 'اتشالت_من_القايمة', 'اتشالت_من_القائمة', 'اتحذفت_من_الكورس', 'اتمنعت_من_الحضور', 'اتوقف_اشتراكها', 'اتحظرت_من_الحضور', 'teilnahme_storniert', 'zugang_entfernt', 'teilnahme_gekündigt', 'kurszugang_gesperrt', 'class_suspended', 'group_suspended', 'lesson_suspended', 'session_suspended', 'attendance_suspended', 'zoom_banned', 'meeting_banned', 'zoom_blocked', 'class_expired', 'group_expired', 'removed_from_lesson', 'lesson_removed', 'session_removed', 'group_dropped', 'اتسحب_منها_الرابط', 'اتسحب_منه_الرابط', 'اتلغت_عضويتها', 'اتلغت_عضويته', 'اتوقف_حسابها', 'اتوقف_حسابه', 'اتوقفت_حصصها', 'اتوقفت_حصصه', 'اتلغت_حصصها', 'اتلغت_حصصه', 'اتمنعت_من_الزوم', 'اتمنع_من_الزوم', 'اتحظرت_من_الزوم', 'اتحظر_من_الزوم', 'اتسحبت_من_الحصة', 'اتسحب_من_الحصة', 'اتشالت_من_الحصة', 'اتشال_من_الحصة', 'abmeldung', 'zugang_abgelaufen', 'anmeldung_abgelaufen', 'teilnahme_abgelaufen', 'kurs_abgelaufen', 'portal_banned', 'portal_expired', 'portal_deleted', 'portal_access_suspended', 'portal_access_expired', 'parent_portal_suspended', 'family_access_revoked', 'اتوقف_رابط_البوابة', 'اتلغى_رابط_البوابة', 'اتحظر_رابطها', 'اتحظر_رابطه', 'بوابتها_اتقفلت', 'بوابته_اتقفلت', 'بوابتها_اتلغت', 'بوابته_اتلغت', 'رابط_ولي_الأمر_اتلغى', 'portalzugang_entfernt', 'elternzugang_gesperrt', 'elternportal_gesperrt', 'familienzugang_entfernt', 'portal_link_suspended', 'portal_link_expired', 'portal_link_deleted', 'parent_access_suspended', 'guardian_portal_revoked', 'family_portal_suspended', 'اتوقف_رابطها', 'اتوقف_رابطه', 'رابط_البوابة_اتقفل', 'بوابة_ولي_الأمر_اتلغت', 'اتحظر_رابط_ولي_الأمر', 'elternportal_entfernt', 'portalzugang_gelöscht', 'familienportal_gesperrt', 'elternlink_entfernt', 'portal_account_disabled', 'parent_portal_disabled', 'family_link_revoked', 'student_portal_suspended', 'portal_link_blocked', 'parent_link_expired', 'اتعطل_رابط_البوابة', 'رابط_ولي_الأمر_اتعطل', 'اتقفل_حساب_ولي_الأمر', 'بوابة_الطالب_اتلغت', 'رابط_الأسرة_اتوقف', 'اتعطلت_بوابة_ولي_الأمر', 'portal_link_gelöscht', 'familienlink_entfernt', 'portal_konto_deaktiviert', 'familienportal_entfernt', 'guardian_link_revoked', 'parent_account_disabled', 'family_portal_disabled', 'student_link_blocked', 'portal_access_blocked', 'parent_portal_blocked', 'اتقفل_رابط_ولي_الأمر', 'بوابة_الأسرة_اتعطلت', 'حساب_الطالب_اتعطل', 'رابط_الطالب_اتلغى', 'اتعطل_حساب_الأسرة', 'بوابة_ولي_الأمر_اتقفلت', 'elternkonto_deaktiviert', 'familienlink_gesperrt', 'schülerportal_entfernt', 'portalzugang_deaktiviert', 'parent_link_revoked', 'student_portal_revoked', 'guardian_portal_disabled', 'parent_access_blocked', 'family_access_disabled', 'student_account_blocked', 'guardian_account_disabled', 'parent_suspended', 'portal_terminated', 'elternlink_gesperrt', 'familienportal_deaktiviert', 'schülerkonto_gesperrt', 'guardianzugang_gesperrt', 'familienkonto_deaktiviert', 'حساب_ولي_الأمر_اتقفل', 'بوابة_الطالب_اتعطلت', 'رابط_الأسرة_اتلغى', 'حساب_الأسرة_اتقفل', 'بوابة_ولي_الأمر_اتعطلت', 'اتلغى_رابط_الأسرة', 'اتعطل_رابط_الطالب', 'family_portal_revoked', 'student_access_revoked', 'family_link_disabled', 'parent_account_blocked', 'حساب_الطالب_اتقفل', 'اتقفل_حساب_الطالب', 'رابط_الطالب_اتعطل', 'elternportal_deaktiviert', 'schülerportal_deaktiviert', 'elternkonto_gesperrt', 'familienzugang_gesperrt', 'parent_portal_terminated', 'family_account_blocked', 'student_portal_disabled', 'parent_link_disabled', 'بوابة_الأسرة_اتقفلت', 'اتقفلت_بوابة_ولي_الأمر', 'اتعطل_حساب_ولي_الأمر', 'بوابة_الطالب_اتقفلت', 'elternzugang_deaktiviert', 'schülerlink_gesperrt', 'familienlink_deaktiviert', 'schülerzugang_gesperrt', 'family_account_suspended', 'student_portal_blocked', 'parent_link_suspended', 'بوابة_الأسرة_اتلغت', 'اتلغت_بوابة_ولي_الأمر', 'اتوقف_حساب_ولي_الأمر', 'حساب_الأسرة_اتوقف', 'schülerlink_deaktiviert', 'schülerzugang_deaktiviert', 'elternlink_deaktiviert', 'familienzugang_deaktiviert', 'guardian_link_suspended', 'family_link_suspended', 'student_account_suspended', 'parent_account_suspended', 'حساب_الأسرة_اتلغى', 'رابط_ولي_الأمر_اتوقف', 'بوابة_الطالب_اتوقفت', 'حساب_ولي_الأمر_اتلغى', 'familienkonto_gesperrt', 'schülerkonto_deaktiviert', 'elternportal_blockiert', 'familienportal_blockiert', 'guardian_link_blocked', 'family_link_blocked', 'student_link_suspended', 'parent_link_blocked', 'حساب_الطالب_اتوقف', 'رابط_الأسرة_اتعطل', 'بوابة_ولي_الأمر_اتوقفت', 'حساب_الأسرة_اتعطل', 'schülerportal_blockiert', 'elternkonto_blockiert', 'familienlink_blockiert', 'schülerlink_blockiert', 'guardian_access_suspended', 'family_access_suspended', 'student_access_suspended', 'guardian_access_blocked', 'family_access_blocked', 'student_access_blocked', 'guardian_portal_suspended', 'حساب_ولي_الأمر_اتوقف', 'حساب_ولي_الأمر_اتعطل', 'بوابة_الأسرة_اتوقفت', 'رابط_الطالب_اتوقف', 'schülerportal_gesperrt', 'schuelerportal_gesperrt' /* R76 */, 'family_portal_blocked', 'بوابة_الأسرة_اتقفلت_نهائيا' /* R77 */, 'schuelerportal_blockiert', 'schülerportal_blockiert', 'بوابة_الطالب_اتقفلت_نهائيا' /* R78 */, 'guardian_portal_blocked', 'vormundportal_blockiert', 'vormund_portal_blockiert', 'بوابة_ولي_الأمر_اتقفلت_نهائيا' /* R79 */, 'رابط_الأسرة_اتقفل', 'رابط_الأسرة_اتقفل_نهائيا', 'familien_link_blockiert' /* R80 */, 'رابط_الطالب_اتقفل', 'رابط_الطالب_اتقفل_نهائيا', 'schuelerlink_blockiert', 'رابط_ولي_الأمر_اتقفل', 'رابط_ولي_الأمر_اتقفل_نهائيا', 'vormundlink_blockiert' /* R82 */, 'وصول_الأسرة_اتقفل', 'وصول_الأسرة_اتقفل_نهائيا', 'familienzugang_blockiert' /* R83 */, 'وصول_ولي_الأمر_اتقفل', 'وصول_ولي_الأمر_اتقفل_نهائيا', 'vormundzugang_blockiert', 'guardians_access_blocked', 'vormundzugang_gesperrt', 'وصول_ولي_الامر_اتقفل', 'وصول_ولي_الامر_اتقفل_نهائيا' /* R90 */, 'parents_access_blocked', 'parents_portal_access_blocked', 'elternzugang_blockiert', 'وصول_الوالدين_اتقفل', 'وصول_الوالدين_اتقفل_نهائيا', 'وصول_الوالد_اتقفل', 'وصول_الوالد_اتقفل_نهائيا' /* R91 */, 'student_access_gesperrt', 'students_access_gesperrt', 'student_portal_access_gesperrt', 'schuelerzugang_gesperrt', 'schuelerzugang_blockiert', 'وصول_الطالب_اتقفل', 'وصول_الطالب_اتقفل_نهائيا', 'وصول_طالب_اتقفل_نهائيا' /* R92 */, 'family_access_gesperrt', 'families_access_gesperrt', 'family_portal_access_gesperrt', 'familienzugang_gesperrt', 'familienzugang_blockiert', 'وصول_الأسرة_اتقفل', 'وصول_الأسرة_اتقفل_نهائيا', 'وصول_أسرة_اتقفل_نهائيا' /* R93 */, 'guardian_access_gesperrt', 'guardians_access_gesperrt', 'guardian_portal_access_gesperrt', 'vormundzugang_gesperrt', 'vormundzugang_blockiert', 'وصول_الوصي_اتقفل', 'وصول_الوصي_اتقفل_نهائيا', 'وصول_وصي_اتقفل_نهائيا' /* R94 */, 'vormund_access_gesperrt', 'vormunds_access_gesperrt', 'vormund_portal_access_gesperrt', 'وصول_الولي_اتقفل', 'وصول_الولي_اتقفل_نهائيا', 'وصول_ولي_اتقفل_نهائيا' /* R95 */, 'eltern_access_gesperrt', 'elterns_access_gesperrt', 'eltern_portal_access_gesperrt', 'وصول_الأهل_اتقفل', 'وصول_الأهل_اتقفل_نهائيا', 'وصول_أهل_اتقفل_نهائيا' /* R96 */, 'familie_access_gesperrt', 'familie_portalzugang_gesperrt', 'familie_portal_access_gesperrt', 'familiezugang_gesperrt', 'familiezugang_blockiert', 'وصول_العيلة_اتقفل', 'وصول_العيلة_اتقفل_نهائيا', 'وصول_عيلة_اتقفل_نهائيا', 'kinder_access_gesperrt', 'kinder_portalzugang_gesperrt', 'kinder_portal_access_gesperrt', 'kinderzugang_gesperrt', 'kinderzugang_blockiert', 'وصول_الأولاد_اتقفل', 'وصول_الأولاد_اتقفل_نهائيا', 'وصول_أولاد_اتقفل_نهائيا' /* R98 */, 'schueler_access_gesperrt', 'schueler_portalzugang_gesperrt', 'schueler_portal_access_gesperrt' /* R99 */, 'lehrer_access_gesperrt', 'lehrer_portalzugang_gesperrt', 'lehrer_portal_access_gesperrt', 'lehrerzugang_gesperrt', 'lehrerzugang_blockiert', 'وصول_المدرس_اتقفل', 'وصول_المدرس_اتقفل_نهائيا', 'وصول_مدرس_اتقفل_نهائيا' /* R100 */, 'diener_access_gesperrt', 'diener_portalzugang_gesperrt', 'diener_portal_access_gesperrt', 'dienerzugang_gesperrt', 'dienerzugang_blockiert', 'وصول_الخادم_اتقفل', 'وصول_الخادم_اتقفل_نهائيا', 'weber_access_gesperrt', 'schmidt_access_gesperrt', 'mueller_access_gesperrt', 'weber_portalzugang_gesperrt', 'schmidt_portalzugang_gesperrt', 'mueller_portalzugang_gesperrt', 'weber_portal_access_gesperrt', 'schmidt_portal_access_gesperrt', 'mueller_portal_access_gesperrt', 'weberzugang_gesperrt', 'schmidtzugang_gesperrt', 'muellerzugang_gesperrt', 'weberzugang_blockiert', 'schmidtzugang_blockiert', 'muellerzugang_blockiert', 'وصول_النساج_اتقفل', 'وصول_الحداد_اتقفل', 'وصول_الطحان_اتقفل', 'وصول_النساج_اتقفل_نهائيا', 'وصول_الحداد_اتقفل_نهائيا', 'وصول_الطحان_اتقفل_نهائيا', 'وصول_نساج_اتقفل_نهائيا', 'وصول_حداد_اتقفل_نهائيا', 'وصول_طحان_اتقفل_نهائيا', 'وصول_صاحب_النول_اتقفل_نهائيا', 'وصول_صاحب_الورشة_اتقفل_نهائيا', 'وصول_صاحب_الطاحونة_اتقفل_نهائيا', 'وصول_نساجة_اتقفل_نهائيا', 'وصول_حدادة_اتقفل_نهائيا', 'وصول_طحانة_اتقفل_نهائيا', 'وصول_النساجة_اتقفل_نهائيا', 'وصول_الحدادة_اتقفل_نهائيا', 'وصول_الطحانة_اتقفل_نهائيا', 'وصول_الجزارة_اتقفل', 'وصول_الجزارة_اتقفل_نهائيا', 'وصول_جزارة_اتقفل_نهائيا', 'وصول_صاحب_الملحمة_اتقفل', 'وصول_صاحب_الملحمة_اتقفل_نهائيا', 'وصول_صاحب_المجزر_اتقفل', 'وصول_صاحب_المجزر_اتقفل_نهائيا', 'وصول_صاحبة_الملحمة_اتقفل_نهائيا', 'وصول_صاحبة_المجزر_اتقفل_نهائيا', 'وصول_الخبازة_اتقفل', 'وصول_الخبازة_اتقفل_نهائيا', 'وصول_خبازة_اتقفل_نهائيا', 'وصول_صاحب_المخبز_اتقفل', 'وصول_صاحب_المخبز_اتقفل_نهائيا', 'وصول_صاحب_الفرن_اتقفل', 'وصول_صاحب_الفرن_اتقفل_نهائيا', 'وصول_صاحبة_المخبز_اتقفل_نهائيا', 'وصول_صاحبة_الفرن_اتقفل_نهائيا', 'وصول_صاحب_المركب_اتقفل_نهائيا', 'وصول_الصيادة_اتقفل_نهائيا', 'fischer_access_gesperrt', 'fischer_portalzugang_gesperrt', 'fischer_portal_access_gesperrt', 'fischerzugang_gesperrt', 'fischerzugang_blockiert', 'وصول_السماك_اتقفل', 'وصول_السماك_اتقفل_نهائيا', 'وصول_سماك_اتقفل_نهائيا', 'وصول_الصياد_البحري_اتقفل_نهائيا', 'وصول_صياد_السمك_اتقفل_نهائيا', 'وصول_سماكة_اتقفل_نهائيا', 'وصول_السماكة_اتقفل_نهائيا', 'jaeger_access_gesperrt', 'jaeger_portalzugang_gesperrt', 'jaeger_portal_access_gesperrt', 'jaegerzugang_gesperrt', 'jaegerzugang_blockiert', 'وصول_الصياد_اتقفل', 'وصول_الصياد_اتقفل_نهائيا', 'وصول_صياد_اتقفل_نهائيا', 'وصول_القناص_اتقفل_نهائيا', 'وصول_صيادة_اتقفل_نهائيا', 'konditor_access_gesperrt', 'konditor_portalzugang_gesperrt', 'konditor_portal_access_gesperrt', 'konditorzugang_gesperrt', 'konditorzugang_blockiert', 'وصول_الحلواني_اتقفل', 'وصول_الحلواني_اتقفل_نهائيا', 'وصول_حلواني_اتقفل_نهائيا', 'وصول_صانع_الحلويات_اتقفل_نهائيا', 'وصول_حلوانية_اتقفل_نهائيا', 'وصول_الحلوانية_اتقفل', 'وصول_الحلوانية_اتقفل_نهائيا', 'وصول_صاحب_محل_الحلويات_اتقفل', 'وصول_صاحب_محل_الحلويات_اتقفل_نهائيا', 'وصول_صاحبة_محل_الحلويات_اتقفل_نهائيا' /* R130 */, 'metzger_access_gesperrt', 'metzger_portalzugang_gesperrt', 'metzger_portal_access_gesperrt', 'metzgerzugang_gesperrt', 'metzgerzugang_blockiert', 'وصول_القصاب_اتقفل', 'وصول_قصابة_اتقفل_نهائيا', 'وصول_قصابية_اتقفل_نهائيا', 'schuster_access_gesperrt', 'schuster_portalzugang_gesperrt', 'schuster_portal_access_gesperrt', 'schusterzugang_gesperrt', 'schusterzugang_blockiert', 'وصول_الإسكافي_اتقفل', 'وصول_الإسكافي_اتقفل_نهائيا', 'وصول_إسكافي_اتقفل_نهائيا', 'وصول_صانع_الأحذية_اتقفل_نهائيا', 'وصول_مصلح_الأحذية_اتقفل_نهائيا', 'وصول_الإسكافية_اتقفل_نهائيا', 'وصول_إسكافية_اتقفل_نهائيا', 'وصول_صاحب_محل_الأحذية_اتقفل', 'وصول_صاحب_محل_الأحذية_اتقفل_نهائيا', 'وصول_صاحبة_محل_الأحذية_اتقفل', 'وصول_صاحبة_محل_الأحذية_اتقفل_نهائيا' /* R131 */, 'schneider_access_gesperrt', 'schneider_portalzugang_gesperrt', 'schneider_portal_access_gesperrt', 'schneiderzugang_gesperrt', 'schneiderzugang_blockiert', 'وصول_الخياط_اتقفل', 'وصول_الخياط_اتقفل_نهائيا', 'وصول_خياط_اتقفل_نهائيا', 'وصول_الترزي_اتقفل_نهائيا', 'وصول_ترزي_اتقفل_نهائيا', 'وصول_الخياطة_اتقفل_نهائيا', 'وصول_خياطة_اتقفل_نهائيا', 'وصول_الخياطة_اتقفل', 'وصول_خياطة_اتقفل', 'وصول_صاحب_محل_الملابس_اتقفل', 'وصول_صاحب_محل_الملابس_اتقفل_نهائيا', 'وصول_صاحبة_محل_الملابس_اتقفل', 'وصول_صاحبة_محل_الملابس_اتقفل_نهائيا' /* R132 */, 'fleischer_access_gesperrt', 'fleischer_portalzugang_gesperrt', 'fleischer_portal_access_gesperrt', 'fleischerzugang_gesperrt', 'fleischerzugang_blockiert', 'وصول_الجزار_اتقفل', 'وصول_الجزار_اتقفل_نهائيا', 'وصول_جزار_اتقفل_نهائيا', 'وصول_القصاب_اتقفل_نهائيا', 'وصول_قصاب_اتقفل_نهائيا', 'وصول_اللحام_اتقفل_نهائيا', 'وصول_لحام_اتقفل_نهائيا', 'وصول_اللحام_اتقفل', 'وصول_لحام_اتقفل', 'وصول_اللحامة_اتقفل_نهائيا', 'وصول_لحامة_اتقفل_نهائيا', 'وصول_اللحامة_اتقفل', 'وصول_لحامة_اتقفل', 'وصول_صاحب_محل_اللحوم_اتقفل', 'وصول_صاحب_محل_اللحوم_اتقفل_نهائيا', 'وصول_صاحبة_محل_اللحوم_اتقفل', 'وصول_صاحبة_محل_اللحوم_اتقفل_نهائيا' /* R133 */, 'وصول_الفران_اتقفل', 'وصول_فران_اتقفل', 'وصول_الفرانة_اتقفل_نهائيا', 'وصول_فرانة_اتقفل_نهائيا', 'وصول_الفرانة_اتقفل', 'وصول_فرانة_اتقفل', 'وصول_صاحبة_المخبز_اتقفل' /* R134 */, 'baecker_access_gesperrt', 'baecker_portalzugang_gesperrt', 'baecker_portal_access_gesperrt', 'baeckerzugang_gesperrt', 'baeckerzugang_blockiert', 'وصول_الخباز_اتقفل', 'وصول_الخباز_اتقفل_نهائيا', 'وصول_خباز_اتقفل_نهائيا', 'وصول_الفران_اتقفل_نهائيا', 'وصول_فران_اتقفل_نهائيا', 'kellner_access_gesperrt', 'kellner_portalzugang_gesperrt', 'kellner_portal_access_gesperrt', 'kellnerzugang_gesperrt', 'kellnerzugang_blockiert', 'وصول_الجرسون_اتقفل', 'وصول_الجرسون_اتقفل_نهائيا', 'وصول_جرسون_اتقفل_نهائيا', 'وصول_الجرسونة_اتقفل', 'وصول_الجرسونة_اتقفل_نهائيا', 'وصول_جرسونة_اتقفل_نهائيا', 'وصول_صاحب_المطعم_اتقفل', 'وصول_صاحب_المطعم_اتقفل_نهائيا', 'وصول_صاحبة_المطعم_اتقفل_نهائيا' /* R129 */, 'koch_access_gesperrt', 'koch_portalzugang_gesperrt', 'koch_portal_access_gesperrt', 'kochzugang_gesperrt', 'kochzugang_blockiert', 'وصول_الطباخ_اتقفل', 'وصول_الطباخ_اتقفل_نهائيا', 'وصول_طباخ_اتقفل_نهائيا', 'وصول_الشيف_اتقفل_نهائيا', 'وصول_شيف_اتقفل_نهائيا' /* R113 */, 'وصول_الطباخة_اتقفل', 'وصول_الطباخة_اتقفل_نهائيا', 'وصول_طباخة_اتقفل_نهائيا', 'وصول_صاحب_المطبخ_اتقفل', 'وصول_صاحب_المطبخ_اتقفل_نهائيا', 'وصول_صاحبة_المطبخ_اتقفل_نهائيا' /* R128 */, 'gaertner_access_gesperrt', 'gaertner_portalzugang_gesperrt', 'gaertner_portal_access_gesperrt', 'gaertnerzugang_gesperrt', 'gaertnerzugang_blockiert', 'وصول_الجنايني_اتقفل', 'وصول_الجنايني_اتقفل_نهائيا', 'وصول_جنايني_اتقفل_نهائيا', 'وصول_بستاني_اتقفل_نهائيا', 'وصول_البستاني_اتقفل_نهائيا' /* R112 */, 'وصول_البستاني_اتقفل', 'وصول_بستاني_اتقفل', 'وصول_البستانية_اتقفل_نهائيا', 'وصول_بستانية_اتقفل_نهائيا', 'وصول_البستانية_اتقفل', 'وصول_بستانية_اتقفل', 'وصول_الجناينية_اتقفل_نهائيا', 'وصول_جناينية_اتقفل_نهائيا', 'وصول_الجناينية_اتقفل', 'وصول_جناينية_اتقفل', 'وصول_صاحب_المشتل_اتقفل_نهائيا', 'وصول_صاحبة_المشتل_اتقفل_نهائيا', 'وصول_صاحب_المشتل_اتقفل', 'وصول_صاحبة_المشتل_اتقفل' /* R135 */, 'putzfrau_access_gesperrt', 'putzfrau_portalzugang_gesperrt', 'putzfrau_portal_access_gesperrt', 'putzfrauzugang_gesperrt', 'putzfrauzugang_blockiert', 'وصول_عاملة_النظافة_اتقفل', 'وصول_عاملة_النظافة_اتقفل_نهائيا', 'وصول_عاملة_نظافة_اتقفل_نهائيا' /* R111 */, 'وصول_المنظفة_اتقفل', 'وصول_المنظفة_اتقفل_نهائيا', 'وصول_منظفة_اتقفل', 'وصول_منظفة_اتقفل_نهائيا', 'وصول_عاملة_التنظيف_اتقفل', 'وصول_عاملة_التنظيف_اتقفل_نهائيا', 'وصول_عاملة_تنظيف_اتقفل_نهائيا', 'وصول_صاحبة_شركة_النظافة_اتقفل', 'وصول_صاحبة_شركة_النظافة_اتقفل_نهائيا', 'وصول_صاحب_شركة_النظافة_اتقفل', 'وصول_صاحب_شركة_النظافة_اتقفل_نهائيا', 'وصول_الشغالة_اتقفل', 'وصول_الشغالة_اتقفل_نهائيا', 'وصول_شغالة_اتقفل', 'وصول_شغالة_اتقفل_نهائيا', 'وصول_عاملة_نظافة_اتقفل' /* R136 */, 'magd_access_gesperrt', 'magd_portalzugang_gesperrt', 'magd_portal_access_gesperrt', 'magdzugang_gesperrt', 'magdzugang_blockiert', 'وصول_الخادمة_اتقفل', 'وصول_الخادمة_اتقفل_نهائيا', 'وصول_خادمة_اتقفل_نهائيا' /* R110 */, 'وصول_خادمة_اتقفل', 'وصول_الخدامة_اتقفل', 'وصول_الخدامة_اتقفل_نهائيا', 'وصول_خدامة_اتقفل', 'وصول_خدامة_اتقفل_نهائيا', 'وصول_عاملة_المنزل_اتقفل', 'وصول_عاملة_المنزل_اتقفل_نهائيا', 'وصول_عاملة_منزل_اتقفل_نهائيا', 'وصول_مدبرة_المنزل_اتقفل', 'وصول_مدبرة_المنزل_اتقفل_نهائيا', 'وصول_مدبرة_منزل_اتقفل_نهائيا', 'وصول_صاحبة_مكتب_الخدمة_اتقفل', 'وصول_صاحبة_مكتب_الخدمة_اتقفل_نهائيا', 'وصول_صاحب_مكتب_الخدمة_اتقفل', 'وصول_صاحب_مكتب_الخدمة_اتقفل_نهائيا' /* R137 */, 'knecht_access_gesperrt', 'knecht_portalzugang_gesperrt', 'knecht_portal_access_gesperrt', 'knechtzugang_gesperrt', 'knechtzugang_blockiert', 'وصول_العامل_اتقفل', 'وصول_العامل_اتقفل_نهائيا', 'وصول_عامل_اتقفل_نهائيا' /* R109 */, 'وصول_خادم_اتقفل_نهائيا' /* R108 */, 'وصول_الأجير_اتقفل', 'وصول_الأجير_اتقفل_نهائيا', 'وصول_أجير_اتقفل', 'وصول_أجير_اتقفل_نهائيا', 'وصول_عامل_المنزل_اتقفل', 'وصول_عامل_المنزل_اتقفل_نهائيا', 'وصول_عامل_منزل_اتقفل_نهائيا', 'وصول_مدبر_المنزل_اتقفل', 'وصول_مدبر_المنزل_اتقفل_نهائيا', 'وصول_مدبر_منزل_اتقفل_نهائيا', 'وصول_الصبي_اتقفل', 'وصول_الصبي_اتقفل_نهائيا', 'وصول_صبي_اتقفل', 'وصول_صبي_اتقفل_نهائيا', 'وصول_خادم_اتقفل' /* R138 */, 'وصول_الغلام_اتقفل', 'وصول_الغلام_اتقفل_نهائيا', 'وصول_غلام_اتقفل', 'وصول_غلام_اتقفل_نهائيا', 'وصول_التابع_اتقفل', 'وصول_التابع_اتقفل_نهائيا', 'وصول_تابع_اتقفل', 'وصول_تابع_اتقفل_نهائيا', 'وصول_المملوك_اتقفل', 'وصول_المملوك_اتقفل_نهائيا', 'وصول_مملوك_اتقفل', 'وصول_مملوك_اتقفل_نهائيا' /* R139 */, 'وصول_الوصيف_اتقفل', 'وصول_الوصيف_اتقفل_نهائيا', 'وصول_وصيف_اتقفل', 'وصول_وصيف_اتقفل_نهائيا', 'وصول_العبد_اتقفل', 'وصول_العبد_اتقفل_نهائيا', 'وصول_عبد_اتقفل', 'وصول_عبد_اتقفل_نهائيا', 'وصول_السايس_اتقفل', 'وصول_السايس_اتقفل_نهائيا', 'وصول_سايس_اتقفل', 'وصول_سايس_اتقفل_نهائيا' /* R140 */, 'وصول_المرافق_اتقفل', 'وصول_المرافق_اتقفل_نهائيا', 'وصول_مرافق_اتقفل', 'وصول_مرافق_اتقفل_نهائيا', 'وصول_المساعد_اتقفل', 'وصول_المساعد_اتقفل_نهائيا', 'وصول_مساعد_اتقفل', 'وصول_مساعد_اتقفل_نهائيا', 'وصول_الخادم_المنزلي_اتقفل', 'وصول_الخادم_المنزلي_اتقفل_نهائيا', 'وصول_خادم_منزلي_اتقفل', 'وصول_خادم_منزلي_اتقفل_نهائيا' /* R141 */, 'وصول_المعاون_اتقفل', 'وصول_المعاون_اتقفل_نهائيا', 'وصول_معاون_اتقفل', 'وصول_معاون_اتقفل_نهائيا', 'وصول_الخادم_الشخصي_اتقفل', 'وصول_الخادم_الشخصي_اتقفل_نهائيا', 'وصول_خادم_شخصي_اتقفل', 'وصول_خادم_شخصي_اتقفل_نهائيا', 'وصول_المرافق_المنزلي_اتقفل', 'وصول_المرافق_المنزلي_اتقفل_نهائيا', 'وصول_مرافق_منزلي_اتقفل', 'وصول_مرافق_منزلي_اتقفل_نهائيا' /* R142 */, 'وصول_الخادم_الخاص_اتقفل', 'وصول_الخادم_الخاص_اتقفل_نهائيا', 'وصول_خادم_خاص_اتقفل', 'وصول_خادم_خاص_اتقفل_نهائيا', 'وصول_المرافق_الشخصي_اتقفل', 'وصول_المرافق_الشخصي_اتقفل_نهائيا', 'وصول_مرافق_شخصي_اتقفل', 'وصول_مرافق_شخصي_اتقفل_نهائيا', 'وصول_المعاون_المنزلي_اتقفل', 'وصول_المعاون_المنزلي_اتقفل_نهائيا', 'وصول_معاون_منزلي_اتقفل', 'وصول_معاون_منزلي_اتقفل_نهائيا' /* R143 */, 'وصول_الخادم_المقيم_اتقفل', 'وصول_الخادم_المقيم_اتقفل_نهائيا', 'وصول_خادم_مقيم_اتقفل', 'وصول_خادم_مقيم_اتقفل_نهائيا', 'وصول_المرافق_الخاص_اتقفل', 'وصول_المرافق_الخاص_اتقفل_نهائيا', 'وصول_مرافق_خاص_اتقفل', 'وصول_مرافق_خاص_اتقفل_نهائيا', 'وصول_المعاون_الشخصي_اتقفل', 'وصول_المعاون_الشخصي_اتقفل_نهائيا', 'وصول_معاون_شخصي_اتقفل', 'وصول_معاون_شخصي_اتقفل_نهائيا' /* R144 */, 'وصول_الخادم_الأمين_اتقفل', 'وصول_الخادم_الأمين_اتقفل_نهائيا', 'وصول_خادم_أمين_اتقفل', 'وصول_خادم_أمين_اتقفل_نهائيا', 'وصول_المرافق_المقيم_اتقفل', 'وصول_المرافق_المقيم_اتقفل_نهائيا', 'وصول_مرافق_مقيم_اتقفل', 'وصول_مرافق_مقيم_اتقفل_نهائيا', 'وصول_المعاون_الخاص_اتقفل', 'وصول_المعاون_الخاص_اتقفل_نهائيا', 'وصول_معاون_خاص_اتقفل', 'وصول_معاون_خاص_اتقفل_نهائيا' /* R145 */, 'وصول_الخادم_النبيل_اتقفل', 'وصول_الخادم_الأمين_اتقفل_نهائيا', 'وصول_الخادم_الأمين_اتقفل', 'وصول_خادم_أمين_اتقفل_نهائيا', 'وصول_خادم_أمين_اتقفل', 'وصول_المرافق_الشريف_اتقفل_نهائيا', 'وصول_المرافق_الشريف_اتقفل', 'وصول_مرافق_شريف_اتقفل_نهائيا', 'وصول_مرافق_شريف_اتقفل', 'وصول_المعاون_النبيل_اتقفل_نهائيا', 'وصول_المعاون_النبيل_اتقفل', 'وصول_معاون_نبيل_اتقفل_نهائيا', 'وصول_معاون_نبيل_اتقفل' /* R151 */, 'وصول_المعاون_الشريف_اتقفل_نهائيا', 'وصول_المعاون_الشريف_اتقفل', 'وصول_معاون_شريف_اتقفل_نهائيا', 'وصول_معاون_شريف_اتقفل' /* R152 */, 'وصول_الخادم_الكريم_اتقفل_نهائيا', 'وصول_الخادم_الكريم_اتقفل', 'وصول_خادم_كريم_اتقفل_نهائيا', 'وصول_خادم_كريم_اتقفل', 'وصول_المرافق_الكريم_اتقفل_نهائيا', 'وصول_المرافق_الكريم_اتقفل', 'وصول_مرافق_كريم_اتقفل_نهائيا', 'وصول_مرافق_كريم_اتقفل', 'وصول_المعاون_الكريم_اتقفل_نهائيا', 'وصول_المعاون_الكريم_اتقفل', 'وصول_معاون_كريم_اتقفل_نهائيا', 'وصول_معاون_كريم_اتقفل' /* R153 */, 'وصول_الخادم_الطيب_اتقفل_نهائيا', 'وصول_الخادم_الطيب_اتقفل', 'وصول_خادم_طيب_اتقفل_نهائيا', 'وصول_خادم_طيب_اتقفل', 'وصول_المرافق_الطيب_اتقفل_نهائيا', 'وصول_المرافق_الطيب_اتقفل', 'وصول_مرافق_طيب_اتقفل_نهائيا', 'وصول_مرافق_طيب_اتقفل', 'وصول_المعاون_الطيب_اتقفل_نهائيا', 'وصول_المعاون_الطيب_اتقفل', 'وصول_معاون_طيب_اتقفل_نهائيا', 'وصول_معاون_طيب_اتقفل' /* R154 */, 'وصول_الخادم_البشوش_اتقفل_نهائيا', 'وصول_الخادم_البشوش_اتقفل', 'وصول_خادم_بشوش_اتقفل_نهائيا', 'وصول_خادم_بشوش_اتقفل', 'وصول_المرافق_البشوش_اتقفل_نهائيا', 'وصول_المرافق_البشوش_اتقفل', 'وصول_مرافق_بشوش_اتقفل_نهائيا', 'وصول_مرافق_بشوش_اتقفل', 'وصول_المعاون_البشوش_اتقفل_نهائيا', 'وصول_المعاون_البشوش_اتقفل', 'وصول_معاون_بشوش_اتقفل_نهائيا', 'وصول_معاون_بشوش_اتقفل' /* R155 */, 'وصول_الخادم_الودود_اتقفل_نهائيا', 'وصول_الخادم_الودود_اتقفل', 'وصول_خادم_ودود_اتقفل_نهائيا', 'وصول_خادم_ودود_اتقفل', 'وصول_المرافق_الودود_اتقفل_نهائيا', 'وصول_المرافق_الودود_اتقفل', 'وصول_مرافق_ودود_اتقفل_نهائيا', 'وصول_مرافق_ودود_اتقفل', 'وصول_المعاون_الودود_اتقفل_نهائيا', 'وصول_المعاون_الودود_اتقفل', 'وصول_معاون_ودود_اتقفل_نهائيا', 'وصول_معاون_ودود_اتقفل' /* R156 */, 'وصول_الخادم_اللطيف_اتقفل_نهائيا', 'وصول_الخادم_اللطيف_اتقفل', 'وصول_خادم_لطيف_اتقفل_نهائيا', 'وصول_خادم_لطيف_اتقفل', 'وصول_المرافق_اللطيف_اتقفل_نهائيا', 'وصول_المرافق_اللطيف_اتقفل', 'وصول_مرافق_لطيف_اتقفل_نهائيا', 'وصول_مرافق_لطيف_اتقفل', 'وصول_المعاون_اللطيف_اتقفل_نهائيا', 'وصول_المعاون_اللطيف_اتقفل', 'وصول_معاون_لطيف_اتقفل_نهائيا', 'وصول_معاون_لطيف_اتقفل' /* R158 */, 'وصول_الخادم_الرقيق_اتقفل_نهائيا', 'وصول_الخادم_الرقيق_اتقفل', 'وصول_خادم_رقيق_اتقفل_نهائيا', 'وصول_خادم_رقيق_اتقفل', 'وصول_المرافق_الرقيق_اتقفل_نهائيا', 'وصول_المرافق_الرقيق_اتقفل', 'وصول_مرافق_رقيق_اتقفل_نهائيا', 'وصول_مرافق_رقيق_اتقفل', 'وصول_المعاون_الرقيق_اتقفل_نهائيا', 'وصول_المعاون_الرقيق_اتقفل', 'وصول_معاون_رقيق_اتقفل_نهائيا', 'وصول_معاون_رقيق_اتقفل' /* R159 */, 'وصول_الخادم_الوديع_اتقفل_نهائيا', 'وصول_الخادم_الوديع_اتقفل', 'وصول_خادم_وديع_اتقفل_نهائيا', 'وصول_خادم_وديع_اتقفل', 'وصول_المرافق_الوديع_اتقفل_نهائيا', 'وصول_المرافق_الوديع_اتقفل', 'وصول_مرافق_وديع_اتقفل_نهائيا', 'وصول_مرافق_وديع_اتقفل', 'وصول_المعاون_الوديع_اتقفل_نهائيا', 'وصول_المعاون_الوديع_اتقفل', 'وصول_معاون_وديع_اتقفل_نهائيا', 'وصول_معاون_وديع_اتقفل' /* R160 */, 'وصول_الخادم_المهذب_اتقفل_نهائيا', 'وصول_الخادم_المهذب_اتقفل', 'وصول_خادم_مهذب_اتقفل_نهائيا', 'وصول_خادم_مهذب_اتقفل', 'وصول_المرافق_المهذب_اتقفل_نهائيا', 'وصول_المرافق_المهذب_اتقفل', 'وصول_مرافق_مهذب_اتقفل_نهائيا', 'وصول_مرافق_مهذب_اتقفل', 'وصول_المعاون_المهذب_اتقفل_نهائيا', 'وصول_المعاون_المهذب_اتقفل', 'وصول_معاون_مهذب_اتقفل_نهائيا', 'وصول_معاون_مهذب_اتقفل' /* R161 */, 'وصول_الخادم_المتواضع_اتقفل_نهائيا', 'وصول_الخادم_المتواضع_اتقفل', 'وصول_خادم_متواضع_اتقفل_نهائيا', 'وصول_خادم_متواضع_اتقفل', 'وصول_المرافق_المتواضع_اتقفل_نهائيا', 'وصول_المرافق_المتواضع_اتقفل', 'وصول_مرافق_متواضع_اتقفل_نهائيا', 'وصول_مرافق_متواضع_اتقفل', 'وصول_المعاون_المتواضع_اتقفل_نهائيا', 'وصول_المعاون_المتواضع_اتقفل', 'وصول_معاون_متواضع_اتقفل_نهائيا', 'وصول_معاون_متواضع_اتقفل' /* R162 */, 'وصول_الخادم_الوقور_اتقفل_نهائيا', 'وصول_الخادم_الوقور_اتقفل', 'وصول_خادم_وقور_اتقفل_نهائيا', 'وصول_خادم_وقور_اتقفل', 'وصول_المرافق_الوقور_اتقفل_نهائيا', 'وصول_المرافق_الوقور_اتقفل', 'وصول_مرافق_وقور_اتقفل_نهائيا', 'وصول_مرافق_وقور_اتقفل', 'وصول_المعاون_الوقور_اتقفل_نهائيا', 'وصول_المعاون_الوقور_اتقفل', 'وصول_معاون_وقور_اتقفل_نهائيا', 'وصول_معاون_وقور_اتقفل' /* R163 */, 'وصول_الخادم_المحترم_اتقفل_نهائيا', 'وصول_الخادم_المحترم_اتقفل', 'وصول_خادم_محترم_اتقفل_نهائيا', 'وصول_خادم_محترم_اتقفل', 'وصول_المرافق_المحترم_اتقفل_نهائيا', 'وصول_المرافق_المحترم_اتقفل', 'وصول_مرافق_محترم_اتقفل_نهائيا', 'وصول_مرافق_محترم_اتقفل', 'وصول_المعاون_المحترم_اتقفل_نهائيا', 'وصول_المعاون_المحترم_اتقفل', 'وصول_معاون_محترم_اتقفل_نهائيا', 'وصول_معاون_محترم_اتقفل' /* R164 */, 'وصول_الخادم_الرزين_اتقفل_نهائيا', 'وصول_الخادم_الرزين_اتقفل', 'وصول_خادم_رزين_اتقفل_نهائيا', 'وصول_خادم_رزين_اتقفل', 'وصول_المرافق_الرزين_اتقفل_نهائيا', 'وصول_المرافق_الرزين_اتقفل', 'وصول_مرافق_رزين_اتقفل_نهائيا', 'وصول_مرافق_رزين_اتقفل', 'وصول_المعاون_الرزين_اتقفل_نهائيا', 'وصول_المعاون_الرزين_اتقفل', 'وصول_معاون_رزين_اتقفل_نهائيا', 'وصول_معاون_رزين_اتقفل' /* R165 */, 'وصول_الخادم_الحنون_اتقفل_نهائيا', 'وصول_الخادم_الحنون_اتقفل', 'وصول_خادم_حنون_اتقفل_نهائيا', 'وصول_خادم_حنون_اتقفل', 'وصول_المرافق_الحنون_اتقفل_نهائيا', 'وصول_المرافق_الحنون_اتقفل', 'وصول_مرافق_حنون_اتقفل_نهائيا', 'وصول_مرافق_حنون_اتقفل', 'وصول_المعاون_الحنون_اتقفل_نهائيا', 'وصول_المعاون_الحنون_اتقفل', 'وصول_معاون_حنون_اتقفل_نهائيا', 'وصول_معاون_حنون_اتقفل' /* R157 */ /* R155 */, 'وصول_الخادم_الشريف_اتقفل_نهائيا', 'وصول_الخادم_الشريف_اتقفل', 'وصول_خادم_شريف_اتقفل_نهائيا', 'وصول_خادم_شريف_اتقفل', 'وصول_المرافق_النبيل_اتقفل_نهائيا', 'وصول_المرافق_النبيل_اتقفل', 'وصول_مرافق_نبيل_اتقفل_نهائيا', 'وصول_مرافق_نبيل_اتقفل', 'وصول_المعاون_الصادق_اتقفل_نهائيا', 'وصول_المعاون_الصادق_اتقفل', 'وصول_معاون_صادق_اتقفل_نهائيا', 'وصول_معاون_صادق_اتقفل', 'وصول_الخادم_النبيل_اتقفل_نهائيا', 'وصول_خادم_نبيل_اتقفل', 'وصول_خادم_نبيل_اتقفل_نهائيا', 'وصول_المرافق_الصادق_اتقفل', 'وصول_المرافق_الصادق_اتقفل_نهائيا', 'وصول_مرافق_صادق_اتقفل', 'وصول_مرافق_صادق_اتقفل_نهائيا', 'وصول_المعاون_المخلص_اتقفل', 'وصول_المعاون_المخلص_اتقفل_نهائيا', 'وصول_معاون_مخلص_اتقفل', 'وصول_معاون_مخلص_اتقفل_نهائيا' /* R149 */, 'وصول_الخادم_الصادق_اتقفل', 'وصول_الخادم_الصادق_اتقفل_نهائيا', 'وصول_خادم_صادق_اتقفل', 'وصول_خادم_صادق_اتقفل_نهائيا', 'وصول_المرافق_المخلص_اتقفل', 'وصول_المرافق_المخلص_اتقفل_نهائيا', 'وصول_مرافق_مخلص_اتقفل', 'وصول_مرافق_مخلص_اتقفل_نهائيا', 'وصول_المعاون_الوفي_اتقفل', 'وصول_المعاون_الوفي_اتقفل_نهائيا', 'وصول_معاون_وفي_اتقفل', 'وصول_معاون_وفي_اتقفل_نهائيا' /* R148 */, 'وصول_الخادم_المخلص_اتقفل', 'وصول_الخادم_المخلص_اتقفل_نهائيا', 'وصول_خادم_مخلص_اتقفل', 'وصول_خادم_مخلص_اتقفل_نهائيا', 'وصول_المرافق_الوفي_اتقفل', 'وصول_المرافق_الوفي_اتقفل_نهائيا', 'وصول_مرافق_وفي_اتقفل', 'وصول_مرافق_وفي_اتقفل_نهائيا', 'وصول_المعاون_الأمين_اتقفل', 'وصول_المعاون_الأمين_اتقفل_نهائيا', 'وصول_معاون_أمين_اتقفل', 'وصول_معاون_أمين_اتقفل_نهائيا' /* R147 */, 'وصول_الخادم_الوفي_اتقفل', 'وصول_الخادم_الوفي_اتقفل_نهائيا', 'وصول_خادم_وفي_اتقفل', 'وصول_خادم_وفي_اتقفل_نهائيا', 'وصول_المرافق_الأمين_اتقفل', 'وصول_المرافق_الأمين_اتقفل_نهائيا', 'وصول_مرافق_أمين_اتقفل', 'وصول_مرافق_أمين_اتقفل_نهائيا', 'وصول_المعاون_المقيم_اتقفل', 'وصول_المعاون_المقيم_اتقفل_نهائيا', 'وصول_معاون_مقيم_اتقفل', 'وصول_معاون_مقيم_اتقفل_نهائيا' /* R146 */, 'portier_access_gesperrt', 'portier_portalzugang_gesperrt', 'portier_portal_access_gesperrt', 'portierzugang_gesperrt', 'portierzugang_blockiert', 'وصول_الحاجب_اتقفل', 'وصول_الحاجب_اتقفل_نهائيا', 'وصول_حاجب_اتقفل_نهائيا' /* R107 */, 'waechter_access_gesperrt', 'waechter_portalzugang_gesperrt', 'waechter_portal_access_gesperrt', 'waechterzugang_gesperrt', 'waechterzugang_blockiert', 'وصول_الحارس_اتقفل', 'وصول_الحارس_اتقفل_نهائيا', 'وصول_حارس_اتقفل_نهائيا' /* R106 */, 'pfoertner_access_gesperrt', 'pfoertner_portalzugang_gesperrt', 'pfoertner_portal_access_gesperrt', 'pfoertnerzugang_gesperrt', 'pfoertnerzugang_blockiert', 'وصول_البواب_اتقفل', 'وصول_البواب_اتقفل_نهائيا', 'وصول_بواب_اتقفل_نهائيا' /* R105 */, 'hausmeister_access_gesperrt', 'hausmeister_portalzugang_gesperrt', 'hausmeister_portal_access_gesperrt', 'hausmeisterzugang_gesperrt', 'hausmeisterzugang_blockiert', 'وصول_المشرف_اتقفل', 'وصول_المشرف_اتقفل_نهائيا', 'وصول_مشرف_اتقفل_نهائيا' /* R104 */, 'sekretaer_access_gesperrt', 'sekretaer_portalzugang_gesperrt', 'sekretaer_portal_access_gesperrt', 'sekretaerzugang_gesperrt', 'sekretaerzugang_blockiert', 'وصول_السكرتير_اتقفل', 'وصول_السكرتير_اتقفل_نهائيا', 'وصول_سكرتير_اتقفل_نهائيا' /* R103 */, 'rektor_access_gesperrt', 'direktor_access_gesperrt', 'rektor_portalzugang_gesperrt', 'direktor_portalzugang_gesperrt', 'rektor_portal_access_gesperrt', 'direktor_portal_access_gesperrt', 'rektorzugang_gesperrt', 'direktorzugang_gesperrt', 'rektorzugang_blockiert', 'direktorzugang_blockiert' /* R102 */, 'وصول_المدير_اتقفل', 'وصول_الناظر_اتقفل', 'وصول_المدير_اتقفل_نهائيا', 'وصول_الناظر_اتقفل_نهائيا', 'وصول_مدير_اتقفل_نهائيا', 'وصول_ناظر_اتقفل_نهائيا' /* R101 */ /* R97 */,  'family_portal_access_blocked', 'وصول_بوابة_الأسرة_اتقفل', 'وصول_بوابة_الأسرة_اتقفل_نهائيا', 'familienportalzugang_blockiert' /* R85 */, 'guardian_portal_access_blocked', 'وصول_بوابة_ولي_الأمر_اتقفل', 'وصول_بوابة_ولي_الأمر_اتقفل_نهائيا', 'vormundportalzugang_blockiert', 'parent_portal_access_blocked', 'وصول_بوابة_الوالدين_اتقفل', 'وصول_بوابة_الوالدين_اتقفل_نهائيا', 'elternportalzugang_blockiert', 'student_portal_access_blocked', 'وصول_بوابة_الطالب_اتقفل', 'وصول_بوابة_الطالب_اتقفل_نهائيا', 'schuelerportalzugang_blockiert' /* R88 */] /* R75 */ /* R74 */ /* R73 */ /* R72 */ /* R71 */ /* R70 */ /* R69 */ /* R68 */ /* R67 */ // R56+R57+R58+R59+R60+R61+R62+R63+R64+R65+R66
      .includes(status43)) { // R45/R46/R47
    throw new Error('الطالب مؤرشف/متخرج — رابط البوابة متوقف ولا يمكن إنشاء رابط جديد له.');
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
