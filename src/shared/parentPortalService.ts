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
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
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
  pickReusableParentPortalToken,
  planArchivedStudentTokenCleanup,
  verifyFamilyMergeTokens,
  type ParentPortalTokenDoc
} from './parentPortalToken';
import { safeLocalStorageSetItem } from '../services/storageService';
import { recordFirestoreRead } from './firestoreReadFreshness';
import { requestPortalRepublish } from './portalPublishEvents';

// Re-exported for callers that already hold a token (e.g. StudentProfileModal).
export { buildParentPortalLink };
import type { ParentPortalSnapshotDoc } from './parentPortalTypes';

export const PARENT_PORTAL_TOKEN_MAP_KEY = 'dl_parent_portal_tokens';

// ---------------------------------------------------------------------------
// Local-only token map
// ---------------------------------------------------------------------------

export function listLocalParentPortalTokens(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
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
      const docs = await listParentPortalTokens(uid);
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
    const active = (docs || []).filter(
      (d) => d && !d.revoked && isValidParentPortalTokenFormat(d.token) && d.studentId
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
  const link =
    tokenOverride && isValidParentPortalTokenFormat(tokenOverride)
      ? buildParentPortalLink(getVercelPublicDomain(), tokenOverride)
      : buildParentPortalLinkForStudent(studentId);
  if (!link || text.includes(link)) return text;
  return `${text}\nرابط المتابعة: ${link}`;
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
  const link =
    tokenOverride && isValidParentPortalTokenFormat(tokenOverride)
      ? buildParentPortalLink(getVercelPublicDomain(), tokenOverride)
      : buildParentPortalLinkForStudent(studentId);
  if (!link || text.includes(link)) return text;
  const linkLine = `رابط المتابعة: ${link}`;
  const lines = text.split('\n');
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
  if (insertAt === 0) return `${linkLine}\n${text}`;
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
export function assertPortalStudentNotArchived(studentStatus?: string | null): void {
  if (studentStatus === 'archived') {
    throw new Error('الطالب مؤرشف — رابط البوابة متوقف ولا يمكن إنشاء رابط جديد له.');
  }
}

function requireTeacherUid(): string {
  const uid = auth?.currentUser?.uid || '';
  if (!uid) throw new Error('يجب تسجيل الدخول أولاً.');
  return uid;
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
    const existing = await getDoc(ref);
    if (existing.exists()) continue; // collision — regenerate
    const now = new Date().toISOString();
    await executeSafeFirestoreWrite(() =>
      setDoc(ref, {
        token,
        studentId,
        ownerUid,
        createdAt: now,
        revoked: false,
        lastSnapshotAt: null
      } satisfies ParentPortalTokenDoc)
    );
    return token;
  }
  throw new Error('تعذر إنشاء رابط فريد — حاول مرة أخرى.');
}

/** Create a fixed portal link for a student (on demand, per student). */
export async function createParentPortalToken(
  studentId: string,
  opts?: { studentStatus?: string | null }
): Promise<string> {
  assertPortalStudentNotArchived(opts?.studentStatus);
  const ownerUid = requireTeacherUid();
  // S8-109: the local map is only a cache — returning its token
  // unverified handed back a revoked/rotated (dead) link. The server
  // list decides: reuse the active token covering this student
  // (family first, then newest), mint only when none is active. A
  // failed server read fails closed instead of minting a duplicate.
  let serverDocs: ParentPortalTokenDoc[];
  try {
    const docs = await listParentPortalTokens(ownerUid);
    serverDocs = docs.filter(
      (d) => d && !d.revoked && getFamilyStudentIds(d).includes(studentId)
    );
  } catch (err) {
    console.warn('Parent portal: could not verify server tokens:', err);
    throw new Error('تعذر التحقق من الرابط الحالي — حاول مرة أخرى.');
  }
  const reusable = pickReusableParentPortalToken(serverDocs, studentId);
  if (reusable) {
    // Review20 P2-3: a duplicate that fails to revoke stays a LIVE
    // second link — never swallow that and report success (same
    // honest-failure rule as detach/revoke below). The reusable token
    // is still recorded locally + republished first, then we throw
    // naming that the old duplicate link is still live.
    let duplicateRevokeFailed = false;
    for (const extra of reusable.revoke) {
      try {
        await executeSafeFirestoreWrite(() =>
          updateDoc(doc(db, 'parent_portal_tokens', extra.token), { revoked: true })
        );
      } catch (err) {
        console.warn('Parent portal: could not revoke duplicate token doc:', err);
        duplicateRevokeFailed = true;
      }
    }
    setLocalParentPortalToken(studentId, reusable.reuse.token);
    // Duplicates were just revoked above; if the snapshot was stamped
    // with one of them, a pass re-stamps it (dedupe skips when unchanged).
    if (reusable.revoke.length > 0) requestPortalRepublish({ studentIds: [studentId] });
    if (duplicateRevokeFailed) {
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
  requestPortalRepublish({ studentIds: [studentId] });
  return token;
}

/**
 * S8-21: detach ONE student from every active token doc covering them
 * without killing siblings: a solo doc is revoked, a family doc only
 * loses this student from studentIds (primary re-points to the first
 * remaining sibling). Throws on any failed write — callers must not
 * mint/claim success over a half-detached state. Server list is the
 * source of truth; an unreadable list throws (never guess solo vs
 * family from the local map).
 */
async function detachStudentFromPortalTokens(
  ownerUid: string,
  studentId: string
): Promise<void> {
  let serverDocs: ParentPortalTokenDoc[];
  try {
    const docs = await listParentPortalTokens(ownerUid);
    serverDocs = docs.filter(
      (d) => d && !d.revoked && getFamilyStudentIds(d).includes(studentId)
    );
  } catch (err) {
    console.warn('Parent portal: could not list server tokens:', err);
    throw new Error('تعذر إيقاف الرابط القديم — لم يتم إنشاء رابط جديد');
  }
  for (const tokenDoc of serverDocs) {
    const plan = planArchivedStudentTokenCleanup(tokenDoc, studentId);
    try {
      if (plan.action === 'revoke') {
        await executeSafeFirestoreWrite(() =>
          updateDoc(doc(db, 'parent_portal_tokens', tokenDoc.token), { revoked: true })
        );
      } else if (plan.action === 'remove-from-family') {
        await executeSafeFirestoreWrite(() =>
          updateDoc(doc(db, 'parent_portal_tokens', tokenDoc.token), {
            studentIds: plan.remainingIds,
            studentId: plan.remainingIds[0]
          })
        );
      }
    } catch (err) {
      console.warn('Parent portal: could not detach student from token doc:', err);
      throw new Error('تعذر إيقاف الرابط القديم — لم يتم إنشاء رابط جديد');
    }
  }
}

/** Regenerate: detach this student from their old link (siblings keep
 * theirs — S8-21), then create a new solo one. */
export async function regenerateParentPortalToken(
  studentId: string,
  opts?: { studentStatus?: string | null }
): Promise<string> {
  assertPortalStudentNotArchived(opts?.studentStatus);
  const ownerUid = requireTeacherUid();
  // Honest failure (2026-12-03): a failed detach throws before minting,
  // so the old link never stays live next to a new one.
  try {
    await detachStudentFromPortalTokens(ownerUid, studentId);
  } catch {
    throw new Error('تعذر إيقاف الرابط القديم — لم يتم إنشاء رابط جديد');
  }
  const token = await createTokenDoc(studentId, ownerUid);
  setLocalParentPortalToken(studentId, token);
  // The snapshot still carries the REVOKED token stamp; a publish pass
  // re-stamps it with the new token (hash includes portalToken, so the
  // dedupe cannot skip it).
  requestPortalRepublish({ studentIds: [studentId] });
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
 * Review #26 (2026-12-06): archiving a student revokes their portal access.
 * An archived student is treated as NOT currently existing, so the parent
 * link must stop working (the server then answers the uniform 404 for the
 * token — revoked solo tokens 404, and a student removed from a family
 * token's studentIds 404s on the studentId-vs-token check). The frozen
 * snapshot is deleted too, so no stale data stays served. Historical
 * Finance / lesson data is NOT touched — this only removes live access.
 *
 * Solo token → the doc is revoked. Family token → only this student is
 * removed from studentIds (and studentId re-points to the first remaining
 * sibling), so the siblings keep their link. Returns true ONLY when every
 * server write landed; on ANY failure the local token is KEPT (same
 * honesty rule as revokeParentPortalToken) so the publisher sweep retries
 * instead of the app claiming a link is dead while it is still live.
 * Never throws: callers fire-and-forget this from the archive actions.
 */
export async function revokePortalAccessForArchivedStudent(
  studentId: string,
  ownerUid?: string
): Promise<boolean> {
  const cleanId = String(studentId || '').trim();
  if (!cleanId) return false;
  try {
    // The server list is the source of truth for solo-vs-family: without
    // the token doc we cannot tell a family token from a solo one, and
    // revoking a family token would kill the siblings' links. No uid, or
    // an unreadable server list, aborts — the publisher sweep retries on
    // the next pass instead of guessing.
    const uid = String(ownerUid || '').trim() || auth?.currentUser?.uid || '';
    if (!uid) return false;
    let serverDocs: ParentPortalTokenDoc[];
    try {
      const docs = await listParentPortalTokens(uid);
      serverDocs = (docs || []).filter(
        (d) => d && !d.revoked && getFamilyStudentIds(d).includes(cleanId)
      );
    } catch {
      return false;
    }
    if (serverDocs.length === 0) {
      // No live server doc covers this student: the link is already dead
      // (revoked, or the doc is gone) — just drop the stale local entry
      // and the frozen snapshot. No server write to attempt.
      removeLocalParentPortalToken(cleanId);
      return deleteParentPortalSnapshot(cleanId);
    }
    let allOk = true;
    for (const tokenDoc of serverDocs) {
      const plan = planArchivedStudentTokenCleanup(tokenDoc, cleanId);
      try {
        if (plan.action === 'revoke') {
          await executeSafeFirestoreWrite(() =>
            updateDoc(doc(db, 'parent_portal_tokens', tokenDoc.token), { revoked: true })
          );
        } else if (plan.action === 'remove-from-family') {
          await executeSafeFirestoreWrite(() =>
            updateDoc(doc(db, 'parent_portal_tokens', tokenDoc.token), {
              studentIds: plan.remainingIds,
              studentId: plan.remainingIds[0]
            })
          );
        }
      } catch (err) {
        console.warn('Parent portal: could not revoke archived student portal access:', err);
        allOk = false;
      }
    }
    if (!allOk) return false;
    removeLocalParentPortalToken(cleanId);
    // Review22 P2: a failed snapshot delete is NOT clean — return
    // false; the publisher's !live branch retries the delete.
    return deleteParentPortalSnapshot(cleanId);
  } catch {
    return false;
  }
}

/**
 * Merge two (or more) students under ONE family token (sibling confirmation).
 * - The kept token doc gains studentIds: [all ids]. This write needs the
 *   UPDATED firestore.rules (studentIds added to the token validator) —
 *   until Abdo republishes the rules to the ai-studio database, Firestore
 *   denies it with permission-denied.
 * - The merged-away token doc is revoked (its old link 404s afterwards).
 * - Every covered student maps to the kept token locally, so reports send
 *   the family link and snapshots publish for each child.
 * Snapshots are per-student and are NOT touched — each child keeps their own.
 */
export const MAX_PARENT_PORTAL_FAMILY_STUDENTS = 8;

export async function mergeParentPortalTokensIntoFamily(
  keepToken: string,
  mergeToken: string,
  studentIds: string[]
): Promise<string> {
  const ownerUid = requireTeacherUid();
  const ids = [...new Set((studentIds || []).filter(Boolean))];
  if (!isValidParentPortalTokenFormat(keepToken) || ids.length < 2) {
    throw new Error('دمج الإخوات محتاج رابطين وطالبين على الأقل.');
  }
  // Review20 P3-3(a): firestore.rules caps studentIds at 8. Without
  // this pre-check a 9+ sibling merge always died permission-denied
  // and the UI misdiagnosed it as "publish the rules first".
  if (ids.length > MAX_PARENT_PORTAL_FAMILY_STUDENTS) {
    throw new Error(
      `رابط العائلة الواحد بيغطي ${MAX_PARENT_PORTAL_FAMILY_STUDENTS} طلاب بالكتير، ودول ${ids.length} طالب على نفس رقم ولي الأمر — لو الرقم غلط عند حد فيهم عدّله الأول، أو قسّمهم على رابطين.`
    );
  }
  // OLD-C4: verify BOTH token docs BEFORE revoking anything — the kept
  // token must exist, belong to this teacher, not be revoked, and cover
  // one of the merged students; the merged-away token gets the same
  // owner/coverage check before it is revoked. Verified before any write,
  // so a bad merge never half-applies.
  const keepDoc = await getParentPortalTokenDoc(keepToken);
  const mergeDoc =
    mergeToken && mergeToken !== keepToken
      ? await getParentPortalTokenDoc(mergeToken)
      : null;
  const { revokeMerge } = verifyFamilyMergeTokens(keepDoc, mergeDoc, ownerUid, ids);
  // Review20 P3-3(b/c): the KEPT doc must not cover a student outside
  // this merge either — overwriting studentIds would silently drop
  // that sibling from the family link (and when the outside student
  // is the primary studentId, the rules deny the write mid-merge,
  // after earlier siblings were already revoked). Checked BEFORE any
  // write, mirroring the merged-away check in verifyFamilyMergeTokens.
  if (keepDoc && !getFamilyStudentIds(keepDoc).every((id) => ids.includes(id))) {
    throw new Error(
      'الرابط المحتفَظ به بيغطي طالب برّه مجموعة الدمج دي — الدمج هيوقّع الطالب ده من الرابط، فمش هنكمل. حدّث الصفحة وراجع روابط الإخوات الأول.'
    );
  }
  // The kept doc must already exist (created for its student); update it
  // with the full family list. Review20 P3-3(b): re-point the primary
  // studentId to ids[0] in the same write (rules require studentId ∈
  // studentIds; the doc contract wants it first).
  await executeSafeFirestoreWrite(() =>
    updateDoc(doc(db, 'parent_portal_tokens', keepToken), { studentIds: ids, studentId: ids[0] })
  );
  // Review20 P2-3: a merged-away token that fails to revoke stays a
  // LIVE old link. Record the family locally + republish first (the
  // merge itself landed), then throw naming that the old link is
  // still live instead of toasting "بقوا على رابط واحد".
  let mergedRevokeFailed = false;
  if (revokeMerge && mergeToken && mergeToken !== keepToken) {
    try {
      await executeSafeFirestoreWrite(() =>
        updateDoc(doc(db, 'parent_portal_tokens', mergeToken), { revoked: true })
      );
    } catch (err) {
      console.warn('Parent portal: could not revoke merged token doc:', err);
      mergedRevokeFailed = true;
    }
  }
  for (const id of ids) {
    setLocalParentPortalToken(id, keepToken);
  }
  // Merged-away children's snapshots still carry their revoked token
  // stamp — republish re-stamps every covered child with the family token.
  requestPortalRepublish({ studentIds: ids });
  if (mergedRevokeFailed) {
    throw new ParentPortalPartialError(
      'الدمج تم والإخوات بقوا على الرابط العائلي، بس تعذّر إيقاف الرابط القديم — الرابط القديم لسه شغال. حاول الدمج مرة أخرى عشان يتلغي.',
      keepToken
    );
  }
  return keepToken;
}

/** One Firestore query: all token docs owned by this teacher (≤ ~22 docs). */
export async function listParentPortalTokens(
  ownerUid: string
): Promise<ParentPortalTokenDoc[]> {
  if (!ownerUid) return [];
  const q = query(
    collection(db, 'parent_portal_tokens'),
    where('ownerUid', '==', ownerUid)
  );
  const snap = await getDocs(q);
  const out: ParentPortalTokenDoc[] = [];
  for (const d of snap.docs || []) {
    const raw = d.data() || {};
    out.push({
      token: String(raw.token || d.id),
      studentId: String(raw.studentId || ''),
      ownerUid: String(raw.ownerUid || ''),
      createdAt: String(raw.createdAt || ''),
      revoked: raw.revoked === true,
      lastSnapshotAt: typeof raw.lastSnapshotAt === 'string' ? raw.lastSnapshotAt : null,
      ...(Array.isArray(raw.studentIds) && raw.studentIds.length > 0
        ? {
            studentIds: raw.studentIds
              .filter((id: any) => typeof id === 'string' && id.trim())
              .map((id: string) => String(id))
          }
        : {})
    });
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
  {
    const snap = await getDoc(doc(db, 'parent_portal_tokens', token));
    if (!snap.exists()) return null;
    const raw = snap.data() || {};
    return {
      token: String(raw.token || token),
      studentId: String(raw.studentId || ''),
      ownerUid: String(raw.ownerUid || ''),
      createdAt: String(raw.createdAt || ''),
      revoked: raw.revoked === true,
      lastSnapshotAt: typeof raw.lastSnapshotAt === 'string' ? raw.lastSnapshotAt : null,
      ...(Array.isArray(raw.studentIds) && raw.studentIds.length > 0
        ? {
            studentIds: raw.studentIds
              .filter((id: any) => typeof id === 'string' && id.trim())
              .map((id: string) => String(id))
          }
        : {})
    };
  }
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
export async function setRecordingMirrorRemoved(
  grainRecordingId: string,
  removed: boolean,
  meta?: { title?: string; startDatetime?: string }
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
        body: JSON.stringify({
          removed,
          ...(meta?.title ? { title: meta.title } : {}),
          ...(meta?.startDatetime ? { startDatetime: meta.startDatetime } : {})
        })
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
    groupDefault && financeAccounts.some((a) => a.id === groupDefault && !a.deleted)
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
      !p.deleted &&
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
  // Review20 army18 (malformed DTO): a snapshot carrying NaN/Infinity
  // hashed identically to one carrying null (JSON collapses both), so
  // the dedupe could skip a real change; BigInt/circular values threw
  // and killed the publish pass. Mark non-JSON values distinctly.
  const seen = new WeakSet<object>();
  const json = JSON.stringify({ ...snapshot, lastUpdatedAt: undefined }, (_key, value) => {
    if (typeof value === 'number' && !Number.isFinite(value)) return `__nonfinite_${value}`;
    if (typeof value === 'bigint') return `__bigint_${value.toString()}`;
    if (value && typeof value === 'object') {
      if (seen.has(value)) return '__circular';
      seen.add(value);
    }
    return value;
  });
  let hash = 0x811c9dc5;
  for (let i = 0; i < json.length; i += 1) {
    hash ^= json.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `fnv1a:${(hash >>> 0).toString(16)}:${json.length}`;
}

/**
 * Publish one student's snapshot (2 writes: snapshot doc + token
 * lastSnapshotAt). Returns false when skipped (no token / quota cooldown /
 * offline) so the caller keeps the dirty flag and retries after cooldown.
 * `onError` (optional) receives the thrown error when a write fails, so
 * bulk callers can surface the real reason instead of a bare "failed" —
 * and it is ALSO called for the silent skips (quota cooldown / no local
 * token), which previously returned false without any reason and left the
 * bulk toast unable to say WHY nothing published (2026-12-03: "Updated 0"
 * with no error suffix).
 * `tokenOverride` (optional): callers that already hold the server token
 * doc pass its token directly. The local map is only a cache and has
 * proven it can be empty on-device even when the server docs are loaded
 * (21:59 bulk run: "no local token for student" with 70 live links) —
 * depending on it made the whole bulk loop fail. The map stays as the
 * fallback for callers with no docs (e.g. the auto-publisher hook).
 */
/**
 * Publish steps with injectable writes — the split try/catch lives here so
 * a failure names WHICH write failed (snapshot vs token update) in the
 * onError message. Production callers use publishParentPortalSnapshot
 * below, which passes the real Firestore writes; tests pass stubs so each
 * branch can be failed independently (the live SDK uses gRPC, so the token
 * branch cannot be forced to fail any other way in a test).
 * The underlying Firestore reason is preserved after the prefix, so the
 * management page still shows it (e.g. "snapshot write failed:
 * 7 PERMISSION_DENIED: Missing or insufficient permissions.").
 */
export async function publishParentPortalSnapshotWithWrites(
  snapshot: ParentPortalSnapshotDoc,
  onError: ((err: unknown) => void) | undefined,
  token: string,
  writeSnapshot: (snapshot: ParentPortalSnapshotDoc) => Promise<void>,
  updateToken: (token: string, nowIso: string) => Promise<void>
): Promise<boolean> {
  const reason = (err: unknown): string => (err instanceof Error ? err.message : String(err));
  // Review 2026-12-14: stamp the owning portal token into the snapshot
  // doc itself so firestore.rules can bind the snapshot to its token.
  const stampedSnapshot: ParentPortalSnapshotDoc = { ...snapshot, portalToken: token };
  try {
    await executeSafeFirestoreWrite(() => writeSnapshot(stampedSnapshot));
  } catch (err) {
    // On-device console only: the rejected payload, so the next failure is
    // diagnosable without guessing which value the rules rejected.
    console.warn('Parent portal snapshot publish failed (snapshot write):', err);
    console.warn('Parent portal rejected snapshot:', JSON.stringify(stampedSnapshot));
    onError?.(new Error(`snapshot write failed: ${reason(err)}`));
    return false;
  }
  try {
    await executeSafeFirestoreWrite(() => updateToken(token, new Date().toISOString()));
  } catch (err) {
    console.warn('Parent portal snapshot publish failed (token update):', err);
    onError?.(new Error(`token update failed: ${reason(err)}`));
    return false;
  }
  return true;
}

export async function publishParentPortalSnapshot(
  snapshot: ParentPortalSnapshotDoc,
  onError?: (err: unknown) => void,
  tokenOverride?: string | null
): Promise<boolean> {
  if (!snapshot?.studentId) {
    onError?.(new Error('no student id'));
    return false;
  }
  if (isFirestoreWriteQuotaExhaustedToday()) {
    onError?.(new Error('quota cooldown active'));
    return false;
  }
  // Review20 army18: never stamp a snapshot with a malformed override
  // token (stale/garbage caller value) — fall back to the local map /
  // server refresh path instead of publishing under a dead stamp.
  const token =
    tokenOverride && isValidParentPortalTokenFormat(tokenOverride)
      ? tokenOverride
      : getLocalParentPortalToken(snapshot.studentId);
  if (!token) {
    // S9 (sixth pass): the local map is only a cache, refreshed before on
    // management-page load alone — a token created/regenerated on the
    // paired device was missing here, so publishing failed with "no local
    // token". Refresh once from Firestore (throttled) and retry the map
    // before giving up. Tokens never travel over P2P.
    await refreshLocalParentPortalTokensFromFirestore();
    const refreshedToken = getLocalParentPortalToken(snapshot.studentId);
    if (!refreshedToken) {
      onError?.(new Error('no local token for student'));
      return false;
    }
    return publishParentPortalSnapshotWithWrites(
      snapshot,
      onError,
      refreshedToken,
      (s) => setDoc(doc(db, 'parent_portal_snapshots', s.studentId), s),
      (t, now) => updateDoc(doc(db, 'parent_portal_tokens', t), { lastSnapshotAt: now })
    );
  }
  return publishParentPortalSnapshotWithWrites(
    snapshot,
    onError,
    token,
    (s) => setDoc(doc(db, 'parent_portal_snapshots', s.studentId), s),
    (t, now) => updateDoc(doc(db, 'parent_portal_tokens', t), { lastSnapshotAt: now })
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
