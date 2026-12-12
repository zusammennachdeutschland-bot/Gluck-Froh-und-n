/**
 * Parent portal tokens — pure helpers (no Firestore / no React).
 *
 * A portal token is a fixed, per-student, 12-character code. It is the ONLY
 * credential a parent needs. The portal link is
 *   {vercelOrigin}/#/parent/{TOKEN}
 * with the token in the URL HASH fragment — fragments are never sent to the
 * server, so the token never lands in Vercel access logs. The parent page
 * reads the token from `window.location.hash` and resolves it via
 * `POST /api/parent/resolve` with the token in the JSON body.
 *
 * Security properties:
 * - 12 chars from a 57-char alphabet (~70 bits of entropy) — not guessable.
 * - Generated ONLY via `crypto.getRandomValues` (throws when unavailable —
 *   never `Math.random`); the creation UI catches that throw.
 * - The token doc in Firestore holds NO parent contact data (no parentPhone,
 *   no lastUsedAt) — only { token, studentId, ownerUid, createdAt, revoked,
 *   lastSnapshotAt }. A leaked token doc cannot be used to contact a parent.
 * - Regenerating a token revokes the old one (the old doc is marked
 *   revoked: true); the old link then resolves to a uniform 404.
 */

// 57-char alphabet (no 0/O, 1/I/l, to survive being read aloud / typed).
// NOTE: .js extension — this file is imported by the server (api/index.ts),
// which the Vercel smoke test compiles under NodeNext; extensionless
// relative imports fail there (TS2835).
import { formatWhatsAppPhone } from '../utils/phoneUtils.js';

export const PARENT_PORTAL_TOKEN_ALPHABET =
  'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

export const PARENT_PORTAL_TOKEN_LENGTH = 12;

/**
 * Generate a fresh random 12-char portal token.
 * Throws when `crypto.getRandomValues` is unavailable (insecure context) —
 * callers (the token-creation UI) must catch and show an error.
 */
export function generateParentPortalToken(length: number = PARENT_PORTAL_TOKEN_LENGTH): string {
  const cryptoObj = (globalThis as any)?.crypto;
  if (!cryptoObj || typeof cryptoObj.getRandomValues !== 'function') {
    throw new Error('Secure random generation is unavailable in this context.');
  }
  const bytes = new Uint8Array(length);
  cryptoObj.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += PARENT_PORTAL_TOKEN_ALPHABET[bytes[i] % PARENT_PORTAL_TOKEN_ALPHABET.length];
  }
  return out;
}

/** A token is exactly 12 chars from the 57-char alphabet. */
export function isValidParentPortalTokenFormat(token: unknown): token is string {
  if (typeof token !== 'string') return false;
  if (token.length !== PARENT_PORTAL_TOKEN_LENGTH) return false;
  for (const ch of token) {
    if (!PARENT_PORTAL_TOKEN_ALPHABET.includes(ch)) return false;
  }
  return true;
}

/** Portal link for a token, under the teacher's Vercel domain (hash fragment). */
export function buildParentPortalLink(domain: string, token: string): string {
  const base = String(domain || '').replace(/\/+$/, '');
  return `${base}/#/parent/${token}`;
}

/** Portal sub-pages under one token: #/parent/<token>[/<page>]. */
export type ParentPortalSubPage = 'home' | 'recordings' | 'homework' | 'grades' | 'attendance';

const PORTAL_SUB_PAGES: ParentPortalSubPage[] = [
  'home',
  'recordings',
  'homework',
  'grades',
  'attendance'
];

/**
 * Which portal sub-page a location shows. The segment after the token is
 * the page; missing or unknown segments fall back to the home overview.
 * An invalid token is never a sub-page — it falls back to home (the page
 * itself then shows "link not found").
 * A `?...` query after the segment is ignored for routing
 * (#/parent/<token>/grades?foo=1 is the 'grades' page).
 */
export function extractParentPortalSubPage(
  pathname: string,
  hash: string
): ParentPortalSubPage {
  if (!extractParentPortalTokenFromLocation(pathname, hash)) return 'home';
  const hashPath = String(hash || '').replace(/^#/, '').split('?')[0];
  const hashMatch = hashPath.match(/^\/parent\/[A-Za-z0-9]+\/([A-Za-z0-9_-]+)\/?$/);
  const segment = hashMatch ? hashMatch[1] : null;
  if (segment && (PORTAL_SUB_PAGES as string[]).includes(segment)) {
    return segment as ParentPortalSubPage;
  }
  const pathNoQuery = String(pathname || '').split('?')[0];
  const pathMatch = pathNoQuery.match(/^\/parent\/[A-Za-z0-9]+\/([A-Za-z0-9_-]+)\/?$/);
  const pathSegment = pathMatch ? pathMatch[1] : null;
  if (pathSegment && (PORTAL_SUB_PAGES as string[]).includes(pathSegment)) {
    return pathSegment as ParentPortalSubPage;
  }
  return 'home';
}

/** Extract a portal token from a `#/parent/<token>` hash (or /parent/ path). */
export function extractParentPortalTokenFromLocation(
  pathname: string,
  hash: string
): string | null {
  const hashPath = String(hash || '').replace(/^#/, '');
  // A `?...` query may follow the token or the sub-page segment
  // (#/parent/<token>/grades?foo=1) — strip it before matching.
  const hashNoQuery = hashPath.split('?')[0];
  // An optional sub-page segment may follow the token (#/parent/<token>/grades).
  const hashMatch = hashNoQuery.match(/^\/parent\/([A-Za-z0-9]+)(?:\/[A-Za-z0-9_-]+)?\/?$/);
  if (hashMatch && isValidParentPortalTokenFormat(hashMatch[1])) return hashMatch[1];
  const frag = new URLSearchParams(
    hashPath.startsWith('?') ? hashPath : `?${hashPath}`
  ).get('token');
  if (frag && isValidParentPortalTokenFormat(frag)) return frag;
  const pathNoQuery = String(pathname || '').split('?')[0];
  const pathMatch = pathNoQuery.match(/^\/parent\/([A-Za-z0-9]+)(?:\/[A-Za-z0-9_-]+)?\/?$/);
  if (pathMatch && isValidParentPortalTokenFormat(pathMatch[1])) return pathMatch[1];
  return null;
}

/** One parent-portal token document (Firestore: parent_portal_tokens/{token}). */
export interface ParentPortalTokenDoc {
  token: string;
  studentId: string;
  ownerUid: string;
  createdAt: string;
  revoked: boolean;
  lastSnapshotAt: string | null;
  /**
   * Family token: every student covered by this one link. Optional for
   * back-compat — a token without it covers exactly `studentId` (the
   * original single-student behaviour). When present it MUST contain
   * studentId as its first element.
   */
  studentIds?: string[];
}

/** All students one token covers (family token or the single student). */
export function getFamilyStudentIds(doc: ParentPortalTokenDoc): string[] {
  if (Array.isArray(doc.studentIds) && doc.studentIds.length > 0) {
    const ids = doc.studentIds.filter((id) => typeof id === 'string' && id.trim());
    return ids.length > 0 ? ids : [doc.studentId];
  }
  return [doc.studentId];
}

/**
 * Review #26 (2026-12-06): what archiving ONE student does to a token doc.
 * An archived student is treated as not currently existing, so their portal
 * access must go — but a FAMILY token covers siblings too, and revoking it
 * would kill their links as well. Pure (no Firestore) so the rule is
 * unit-testable:
 * - the doc does not cover this student → 'none' (nothing to do);
 * - the doc covers ONLY this student → 'revoke' the whole token;
 * - the doc covers this student PLUS siblings → 'remove-from-family':
 *   drop the id from studentIds (remainingIds keeps the doc's order, so
 *   the first remaining id becomes the primary studentId).
 */
export function planArchivedStudentTokenCleanup(
  doc: ParentPortalTokenDoc,
  studentId: string
): { action: 'revoke' | 'remove-from-family' | 'none'; remainingIds: string[] } {
  const cleanId = String(studentId || '').trim();
  const familyIds = getFamilyStudentIds(doc);
  if (!cleanId || !familyIds.includes(cleanId)) {
    return { action: 'none', remainingIds: familyIds };
  }
  const remainingIds = familyIds.filter((id) => id !== cleanId);
  if (remainingIds.length === 0) {
    return { action: 'revoke', remainingIds: [] };
  }
  return { action: 'remove-from-family', remainingIds };
}

export function isParentPortalTokenDoc(value: unknown): value is ParentPortalTokenDoc {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.token === 'string' &&
    typeof v.studentId === 'string' &&
    typeof v.ownerUid === 'string' &&
    typeof v.createdAt === 'string' &&
    typeof v.revoked === 'boolean' &&
    (v.studentIds === undefined ||
      (Array.isArray(v.studentIds) &&
        v.studentIds.every((id) => typeof id === 'string' && id.length >= 1)))
  );
}

/**
 * Portal data counts as stale when the snapshot is older than ~48h.
 * A snapshot with NO (or unparseable) stamp predates stamping — an
 * old/migrated snapshot whose age is unknown — so it counts as stale
 * too: otherwise the ">48h" badge could never appear for exactly the
 * snapshots it exists for (F-P2-9).
 */
export const PARENT_PORTAL_STALE_AFTER_MS = 48 * 60 * 60 * 1000;

export function isPortalSnapshotStale(
  lastUpdatedAt: string | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!lastUpdatedAt) return true;
  const t = new Date(lastUpdatedAt).getTime();
  if (Number.isNaN(t)) return true;
  return nowMs - t > PARENT_PORTAL_STALE_AFTER_MS;
}

/**
 * OLD-C1 — pick the server token to reuse when the local token map has
 * no entry for a student. The local map is only a cache: clearing it
 * (or a new device) must not mint a second valid server token while the
 * first still works, so creation first reuses what the server already
 * holds for this student.
 *
 * - A family link covers siblings too, so it wins over a single-student
 *   token even when the single token is newer.
 * - `revoke` lists pre-existing duplicate single-student tokens only:
 *   revoking a family token would cut off the siblings it covers.
 * Returns null when no active server token covers the student.
 */
export function pickReusableParentPortalToken(
  docs: ParentPortalTokenDoc[],
  studentId: string
): { reuse: ParentPortalTokenDoc; revoke: ParentPortalTokenDoc[] } | null {
  if (!studentId) return null;
  const active = (docs || []).filter(
    (d) =>
      d &&
      !d.revoked &&
      isValidParentPortalTokenFormat(d.token) &&
      getFamilyStudentIds(d).includes(studentId)
  );
  if (active.length === 0) return null;
  const byCreatedDesc = [...active].sort((a, b) =>
    String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
  );
  const reuse =
    byCreatedDesc.find((d) => getFamilyStudentIds(d).length > 1) || byCreatedDesc[0];
  const revoke = active.filter(
    (d) => d.token !== reuse.token && getFamilyStudentIds(d).length <= 1
  );
  return { reuse, revoke };
}

/** Result of verifying a sibling-merge before it revokes anything. */
export interface FamilyMergeVerification {
  /** False when the merged-away doc is already gone/revoked — nothing to revoke. */
  revokeMerge: boolean;
}

/**
 * OLD-C4 — verify BOTH token docs before a sibling merge revokes
 * anything. The kept token must exist, belong to this teacher, not be
 * revoked, and cover at least one of the merged students; the
 * merged-away token gets the same owner/coverage check before it is
 * revoked, and must not cover a student outside the merge (revoking it
 * would cut that student off). Throws (Arabic, UI-facing) on any
 * failure — callers verify before writing, so a bad merge never
 * half-applies.
 */
export function verifyFamilyMergeTokens(
  keepDoc: ParentPortalTokenDoc | null,
  mergeDoc: ParentPortalTokenDoc | null,
  ownerUid: string,
  studentIds: string[]
): FamilyMergeVerification {
  const ids = [...new Set((studentIds || []).filter(Boolean))];
  if (!keepDoc) {
    throw new Error('الرابط المحتفَظ به مش موجود — حدّث الصفحة وحاول مرة أخرى.');
  }
  if (keepDoc.revoked) {
    throw new Error('الرابط المحتفَظ به موقوف — اختار رابط تاني.');
  }
  if (!ownerUid || keepDoc.ownerUid !== ownerUid) {
    throw new Error('الرابط المحتفَظ به مش بتاع حسابك.');
  }
  if (!getFamilyStudentIds(keepDoc).some((id) => ids.includes(id))) {
    throw new Error('الرابط المحتفَظ به مش بيغطي أي طالب من المجموعة دي.');
  }
  if (!mergeDoc) return { revokeMerge: false };
  if (mergeDoc.revoked) return { revokeMerge: false };
  if (mergeDoc.ownerUid !== ownerUid) {
    throw new Error('الرابط التاني مش بتاع حسابك — مش هنلغي رابط معلم تاني.');
  }
  if (!getFamilyStudentIds(mergeDoc).some((id) => ids.includes(id))) {
    throw new Error('الرابط التاني مش بيغطي أي طالب من المجموعة دي.');
  }
  if (!getFamilyStudentIds(mergeDoc).every((id) => ids.includes(id))) {
    throw new Error('الرابط التاني بيغطي طالب برّه المجموعة دي — مش هنلغيه.');
  }
  return { revokeMerge: true };
}

// ---------------------------------------------------------------------------
// Siblings (one family link per parent)
// ---------------------------------------------------------------------------

/**
 * Normalize a parent phone for sibling matching: Egyptian local numbers
 * (01x…), international form (+20 1x…), spaces/dashes and Arabic digits
 * all collapse to the same key, so "0115…" and "+20115…" match. A WhatsApp
 * username normalizes to itself. Empty / unparseable → '' (never groups).
 */
export function normalizeParentPhoneForFamily(phone?: string | null): string {
  if (!phone) return '';
  return formatWhatsAppPhone(phone).trim();
}

export interface SiblingGroup {
  /** Normalized parent phone shared by the group. */
  phone: string;
  students: { id: string; name: string; parentPhone?: string | null }[];
}

/**
 * Find groups of 2+ ACTIVE students sharing one normalized parent phone —
 * candidate siblings. Archived students are ignored. Pure function, so the
 * management page and the tests share exactly this logic.
 */
export function findSiblingGroups(
  students: { id: string; name: string; parentPhone?: string | null; status?: string; deleted?: boolean }[]
): SiblingGroup[] {
  const byPhone = new Map<string, SiblingGroup>();
  for (const s of students || []) {
    if (!s || s.status === 'archived' || s.deleted) continue;
    const phone = normalizeParentPhoneForFamily(s.parentPhone);
    if (!phone) continue;
    const existing = byPhone.get(phone);
    if (existing) {
      if (!existing.students.some((x) => x.id === s.id)) {
        existing.students.push({ id: s.id, name: s.name || '', parentPhone: s.parentPhone });
      }
    } else {
      byPhone.set(phone, {
        phone,
        students: [{ id: s.id, name: s.name || '', parentPhone: s.parentPhone }]
      });
    }
  }
  return [...byPhone.values()].filter((g) => g.students.length >= 2);
}
