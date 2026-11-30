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
  getVercelPublicDomain,
  isFirestoreWriteQuotaExhaustedToday
} from './firebaseCloudSync';
import {
  buildParentPortalLink,
  generateParentPortalToken,
  getFamilyStudentIds,
  isValidParentPortalTokenFormat,
  type ParentPortalTokenDoc
} from './parentPortalToken';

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
    localStorage.setItem(PARENT_PORTAL_TOKEN_MAP_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors — the Firestore doc is the source of truth.
  }
}

export function removeLocalParentPortalToken(studentId: string): void {
  if (typeof window === 'undefined' || !studentId) return;
  try {
    const map = listLocalParentPortalTokens();
    delete map[studentId];
    localStorage.setItem(PARENT_PORTAL_TOKEN_MAP_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors.
  }
}

/** Merge server-side tokens into the local map (management page load). */
export function syncLocalParentPortalTokens(docs: ParentPortalTokenDoc[]): void {
  if (typeof window === 'undefined') return;
  try {
    const map = listLocalParentPortalTokens();
    for (const d of docs) {
      if (d && !d.revoked && isValidParentPortalTokenFormat(d.token) && d.studentId) {
        // Family token: every covered student maps to the same link, so
        // reports and snapshot publishing find it for each child.
        for (const id of getFamilyStudentIds(d)) {
          map[id] = d.token;
        }
      }
    }
    localStorage.setItem(PARENT_PORTAL_TOKEN_MAP_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors.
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
export function appendParentPortalLinkLine(text: string, studentId?: string | null): string {
  if (!studentId) return text;
  const link = buildParentPortalLinkForStudent(studentId);
  if (!link) return text;
  return `${text}\nرابط المتابعة: ${link}`;
}

// ---------------------------------------------------------------------------
// Token documents (Firestore, teacher device)
// ---------------------------------------------------------------------------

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
export async function createParentPortalToken(studentId: string): Promise<string> {
  const ownerUid = requireTeacherUid();
  const existing = getLocalParentPortalToken(studentId);
  if (existing) return existing;
  const token = await createTokenDoc(studentId, ownerUid);
  setLocalParentPortalToken(studentId, token);
  return token;
}

/** Regenerate: revoke the old token doc, create a new one. */
export async function regenerateParentPortalToken(studentId: string): Promise<string> {
  const ownerUid = requireTeacherUid();
  const oldToken = getLocalParentPortalToken(studentId);
  if (oldToken) {
    try {
      await executeSafeFirestoreWrite(() =>
        updateDoc(doc(db, 'parent_portal_tokens', oldToken), { revoked: true })
      );
    } catch (err) {
      console.warn('Parent portal: could not revoke old token doc:', err);
    }
  }
  const token = await createTokenDoc(studentId, ownerUid);
  setLocalParentPortalToken(studentId, token);
  return token;
}

/**
 * Revoke a student's portal link: token doc marked revoked, snapshot deleted,
 * local map entry removed. The old link resolves to a uniform 404 afterwards.
 */
export async function revokeParentPortalToken(studentId: string): Promise<void> {
  const token = getLocalParentPortalToken(studentId);
  if (token) {
    try {
      await executeSafeFirestoreWrite(() =>
        updateDoc(doc(db, 'parent_portal_tokens', token), { revoked: true })
      );
    } catch (err) {
      console.warn('Parent portal: could not revoke token doc:', err);
    }
  }
  removeLocalParentPortalToken(studentId);
  try {
    await executeSafeFirestoreWrite(() =>
      deleteDoc(doc(db, 'parent_portal_snapshots', studentId))
    );
  } catch (err) {
    console.warn('Parent portal: could not delete snapshot doc:', err);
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
export async function mergeParentPortalTokensIntoFamily(
  keepToken: string,
  mergeToken: string,
  studentIds: string[]
): Promise<string> {
  requireTeacherUid();
  const ids = [...new Set((studentIds || []).filter(Boolean))];
  if (!isValidParentPortalTokenFormat(keepToken) || ids.length < 2) {
    throw new Error('دمج الإخوات محتاج رابطين وطالبين على الأقل.');
  }
  // The kept doc must already exist (created for its student); update it
  // with the full family list.
  await executeSafeFirestoreWrite(() =>
    updateDoc(doc(db, 'parent_portal_tokens', keepToken), { studentIds: ids })
  );
  if (mergeToken && mergeToken !== keepToken) {
    try {
      await executeSafeFirestoreWrite(() =>
        updateDoc(doc(db, 'parent_portal_tokens', mergeToken), { revoked: true })
      );
    } catch (err) {
      console.warn('Parent portal: could not revoke merged token doc:', err);
    }
  }
  for (const id of ids) {
    setLocalParentPortalToken(id, keepToken);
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
  return out;
}

/** Read one token doc by token (for the profile-modal "last update" line). */
export async function getParentPortalTokenDoc(
  token: string
): Promise<ParentPortalTokenDoc | null> {
  if (!isValidParentPortalTokenFormat(token)) return null;
  try {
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
  } catch {
    return null;
  }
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
 */
export function hashParentPortalSnapshot(snapshot: ParentPortalSnapshotDoc): string {
  const json = JSON.stringify({ ...snapshot, lastUpdatedAt: undefined });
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
 */
export async function publishParentPortalSnapshot(
  snapshot: ParentPortalSnapshotDoc
): Promise<boolean> {
  if (!snapshot?.studentId) return false;
  if (isFirestoreWriteQuotaExhaustedToday()) return false;
  const token = getLocalParentPortalToken(snapshot.studentId);
  if (!token) return false;
  try {
    await executeSafeFirestoreWrite(() =>
      setDoc(doc(db, 'parent_portal_snapshots', snapshot.studentId), snapshot)
    );
    const now = new Date().toISOString();
    await executeSafeFirestoreWrite(() =>
      updateDoc(doc(db, 'parent_portal_tokens', token), { lastSnapshotAt: now })
    );
    return true;
  } catch (err) {
    console.warn('Parent portal snapshot publish failed (will retry):', err);
    return false;
  }
}

/** Delete one student's snapshot doc (used on revoke). */
export async function deleteParentPortalSnapshot(studentId: string): Promise<void> {
  if (!studentId) return;
  try {
    await executeSafeFirestoreWrite(() =>
      deleteDoc(doc(db, 'parent_portal_snapshots', studentId))
    );
  } catch (err) {
    console.warn('Parent portal: could not delete snapshot doc:', err);
  }
}
