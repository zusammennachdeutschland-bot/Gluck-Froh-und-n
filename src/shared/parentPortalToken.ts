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
import { isLiveActiveRecord } from '../utils/studentGroupGuards.js'; // Round33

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
  // Team30 #9: length is pinned to the token contract (12) — a caller
  // passing 0/negative/huge used to mint an unusable or giant token.
  // Rejection sampling: 256 = 4*57 + 28, so plain `byte % 57`
  // over-represented the first 28 alphabet chars. Bytes >= 228
  // (4*57) are redrawn, making every char exactly equiprobable.
  void length;
  const alphabetSize = PARENT_PORTAL_TOKEN_ALPHABET.length;
  const limit = Math.floor(256 / alphabetSize) * alphabetSize;
  let out = '';
  while (out.length < PARENT_PORTAL_TOKEN_LENGTH) {
    const bytes = new Uint8Array(PARENT_PORTAL_TOKEN_LENGTH * 2);
    cryptoObj.getRandomValues(bytes);
    for (const byte of bytes) {
      if (byte >= limit) continue;
      out += PARENT_PORTAL_TOKEN_ALPHABET[byte % alphabetSize];
      if (out.length >= PARENT_PORTAL_TOKEN_LENGTH) break;
    }
  }
  return out;
}

/**
 * Team30 #23: ONE normalization for student-id lists (merge ids, token
 * doc studentIds, server list) — trim, drop blanks/non-strings, dedupe
 * keeping first occurrence. `" id "` and `"id"` are the same student
 * everywhere, never two entries reaching the rules.
 */
export function normalizePortalStudentIds(ids: unknown): string[] {
  if (!Array.isArray(ids)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of ids) {
    if (typeof raw !== 'string') continue;
    const id = raw.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/**
 * Team30 #23: normalize one raw token doc (client list, single read,
 * server resolve) — trimmed ids, primary first, strict field types.
 * Returns null when the doc cannot be a real token doc (empty
 * token/student/owner, malformed stamp fields).
 */
export function normalizeParentPortalTokenDoc(raw: unknown): ParentPortalTokenDoc | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const v = raw as Record<string, unknown>;
  const token = typeof v.token === 'string' ? v.token.trim() : '';
  const studentId = typeof v.studentId === 'string' ? v.studentId.trim() : '';
  const ownerUid = typeof v.ownerUid === 'string' ? v.ownerUid.trim() : '';
  if (!isValidParentPortalTokenFormat(token) || !studentId || !ownerUid) return null;
  // Round18: revoked must be a real boolean — a string 'true'/1 from a
  // hand-edited or migrated doc used to normalize to revoked:false and
  // RESURRECT the link on the server resolve path.
  if (typeof v.revoked !== 'boolean') return null;
  const createdAt = typeof v.createdAt === 'string' ? v.createdAt.trim() : '';
  const ids = normalizePortalStudentIds(v.studentIds);
  const familyIds = ids.length > 0
    ? [studentId, ...ids.filter((id) => id !== studentId)]
    : [];
  const covered = new Set(familyIds.length > 0 ? familyIds : [studentId]);
  const stamps: Record<string, string> = {};
  if (v.lastSnapshotAtByStudent && typeof v.lastSnapshotAtByStudent === 'object' && !Array.isArray(v.lastSnapshotAtByStudent)) {
    for (const [id, stamp] of Object.entries(v.lastSnapshotAtByStudent as Record<string, unknown>)) {
      const cleanId = id.trim();
      // Round18: only parseable stamps for covered students — junk or a
      // stranger's stamp must not read as this child's freshness.
      if (cleanId && covered.has(cleanId) && typeof stamp === 'string' && Number.isFinite(Date.parse(stamp))) {
        stamps[cleanId] = stamp.trim();
      }
    }
  }
  const lastSnapshotAt =
    typeof v.lastSnapshotAt === 'string' && Number.isFinite(Date.parse(v.lastSnapshotAt))
      ? v.lastSnapshotAt.trim()
      : null;
  return {
    token,
    studentId,
    ownerUid,
    createdAt,
    revoked: v.revoked,
    lastSnapshotAt,
    ...(familyIds.length > 0 ? { studentIds: familyIds } : {}),
    ...(Object.keys(stamps).length > 0 ? { lastSnapshotAtByStudent: stamps } : {})
  };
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


/**
 * Team30 #22: sessionStorage key for the remembered family choice —
 * HASHED, so the raw portal token never sits in storage keys.
 */
export function familyChoiceStorageKey(tok: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < tok.length; i++) {
    const ch = tok.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `parent-portal-family-choice:t${(h2 >>> 0).toString(16)}${(h1 >>> 0).toString(16)}`;
}

/** Portal link for a token, under the teacher's Vercel domain (hash fragment). */
export function buildParentPortalLink(domain: string, token: string): string {
  // Round18: only an http(s) origin + a well-formed token may mint a
  // link — a javascript:/userinfo/path-carrying domain or a junk token
  // used to produce a clickable broken/foreign URL sent to parents.
  // '' signals "no link" to callers that already treat falsy as absent.
  if (!isValidParentPortalTokenFormat(token)) return '';
  let url: URL;
  try {
    url = new URL(String(domain || '').trim());
  } catch {
    return '';
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
  if (url.username || url.password || !url.hostname) return '';
  return `${url.origin}/#/parent/${token}`;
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
  const token = extractParentPortalTokenFromLocation(pathname, hash);
  if (!token) return 'home';
  // Round18: the sub-page segment must sit behind the SAME token that
  // resolved — a hash token with no page plus a pathname naming a
  // different token's /grades used to route to that page.
  const hashPath = String(hash || '').replace(/^#/, '').split('?')[0];
  const hashMatch = hashPath.match(/^\/parent\/([A-Za-z0-9]+)\/([A-Za-z0-9_-]+)\/?$/);
  if (hashMatch && hashMatch[1] === token && (PORTAL_SUB_PAGES as string[]).includes(hashMatch[2])) {
    return hashMatch[2] as ParentPortalSubPage;
  }
  if (hashMatch && hashMatch[1] === token) return 'home';
  const pathNoQuery = String(pathname || '').split('?')[0];
  const pathMatch = pathNoQuery.match(/^\/parent\/([A-Za-z0-9]+)\/([A-Za-z0-9_-]+)\/?$/);
  if (pathMatch && pathMatch[1] === token && (PORTAL_SUB_PAGES as string[]).includes(pathMatch[2])) {
    return pathMatch[2] as ParentPortalSubPage;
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
  /**
   * Team30 #18: per-student publish stamps. A family token's shared
   * lastSnapshotAt made every child look fresh when one sibling's
   * publish succeeded and another's failed; management reads this map
   * for the child's own stamp (falling back to lastSnapshotAt only
   * for solo docs / pre-map docs).
   */
  lastSnapshotAtByStudent?: Record<string, string>;
}

/** Team30 #18: the publish stamp for ONE student on a token doc. */
export function portalSnapshotStampForStudent(
  doc: ParentPortalTokenDoc | null | undefined,
  studentId: string
): string | null {
  if (!doc) return null;
  const own = doc.lastSnapshotAtByStudent?.[String(studentId || '').trim()];
  if (typeof own === 'string' && own.trim() && Number.isFinite(Date.parse(own))) return own.trim();
  // Round18: a present-but-junk own stamp on a family doc is still not
  // freshness, and the shared stamp may be a sibling's (below).
  // Family doc with no per-student stamp: the shared stamp may be a
  // sibling's publish — never present it as this child's freshness.
  if (getFamilyStudentIds(doc).length > 1) return null;
  return doc.lastSnapshotAt ?? null;
}

/**
 * Team30 #6: every OTHER active doc covering this student — the
 * cleanup set for create-reuse. Solo docs get revoked, family docs
 * only lose this student (siblings keep theirs); the old code only
 * revoked duplicate solo docs, so a leaked family link lived forever
 * beside the current one.
 */
export function portalTokenDocsToDetach(
  docs: ParentPortalTokenDoc[],
  studentId: string,
  keepToken: string
): ParentPortalTokenDoc[] {
  const cleanId = String(studentId || '').trim();
  if (!cleanId) return [];
  return (docs || []).filter(
    (d) =>
      d &&
      !d.revoked &&
      d.token !== keepToken &&
      isValidParentPortalTokenFormat(d.token) &&
      getFamilyStudentIds(d).includes(cleanId)
  );
}

/** Team30 #23: parsed-date compare for token docs — a malformed or
 * far-future createdAt must not win the duplicate pick forever.
 * Malformed stamps sort oldest; future stamps clamp to now. */
export function comparePortalTokenDocsByCreatedDesc(
  a: ParentPortalTokenDoc,
  b: ParentPortalTokenDoc,
  nowMs: number = Date.now()
): number {
  const cap = Number.isFinite(nowMs) ? nowMs : Date.now();
  const stamp = (d: ParentPortalTokenDoc): number => {
    const t = Date.parse(String(d?.createdAt || ''));
    if (!Number.isFinite(t)) return -Infinity;
    return Math.min(t, cap);
  };
  const diff = stamp(b) - stamp(a);
  if (Number.isFinite(diff) && diff !== 0) return diff;
  return String(a.token).localeCompare(String(b.token));
}

/** All students one token covers (family token or the single student). */
export function getFamilyStudentIds(doc: ParentPortalTokenDoc): string[] {
  const primary = typeof doc?.studentId === 'string' ? doc.studentId.trim() : '';
  if (Array.isArray(doc?.studentIds) && doc.studentIds.length > 0) {
    // Review20 army18: a malformed family doc (duplicate ids, blanks, or
    // a primary studentId missing from studentIds) must not double-count
    // a child in the picker or drop the primary child from their own
    // link. Dedupe, trim, and keep the primary first (the doc contract).
    const seen = new Set<string>();
    const ids: string[] = [];
    for (const raw of doc.studentIds) {
      if (typeof raw !== 'string') continue;
      const id = raw.trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      ids.push(id);
    }
    if (primary && !seen.has(primary)) ids.unshift(primary);
    else if (primary && ids[0] !== primary) {
      return [primary, ...ids.filter((id) => id !== primary)];
    }
    return ids.length > 0 ? ids : primary ? [primary] : [];
  }
  return primary ? [primary] : [];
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
  // Team30 #23: strict guard — empty token/student/owner, a malformed
  // token, duplicate/blank studentIds, or a non-string stamp field
  // are NOT a token doc (the old guard accepted all of those).
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const v = value as Record<string, unknown>;
  if (!isValidParentPortalTokenFormat(v.token)) return false;
  if (typeof v.studentId !== 'string' || !v.studentId.trim() || v.studentId !== v.studentId.trim()) return false;
  if (typeof v.ownerUid !== 'string' || !v.ownerUid.trim() || v.ownerUid !== v.ownerUid.trim()) return false;
  if (typeof v.createdAt !== 'string' || !v.createdAt) return false;
  if (typeof v.revoked !== 'boolean') return false;
  if (
    v.lastSnapshotAt !== undefined &&
    v.lastSnapshotAt !== null &&
    (typeof v.lastSnapshotAt !== 'string' || !Number.isFinite(Date.parse(v.lastSnapshotAt)))
  ) {
    return false;
  }
  if (v.studentIds !== undefined) {
    if (!Array.isArray(v.studentIds)) return false;
    const ids = normalizePortalStudentIds(v.studentIds);
    if (ids.length !== v.studentIds.length) return false;
    if (!ids.includes((v.studentId as string).trim())) return false;
  }
  if (v.lastSnapshotAtByStudent !== undefined) {
    if (
      !v.lastSnapshotAtByStudent ||
      typeof v.lastSnapshotAtByStudent !== 'object' ||
      Array.isArray(v.lastSnapshotAtByStudent)
    ) {
      return false;
    }
    for (const [id, stamp] of Object.entries(v.lastSnapshotAtByStudent as Record<string, unknown>)) {
      if (!id.trim() || id !== id.trim()) return false;
      if (typeof stamp !== 'string' || !Number.isFinite(Date.parse(stamp))) return false;
    }
  }
  return true;
}

/**
 * Portal data counts as stale when the snapshot is older than ~48h.
 * A snapshot with NO (or unparseable) stamp predates stamping — an
 * old/migrated snapshot whose age is unknown — so it counts as stale
 * too: otherwise the ">48h" badge could never appear for exactly the
 * snapshots it exists for (F-P2-9).
 */
/** Review20 fix3 (army18 P2-1): is this token doc a LIVE link covering
 * the student? Missing/revoked/not-covering (removed from a family
 * token on the paired device) all mean the local copy is dead and must
 * never be shown/copied/sent/published as live. */
export function isLivePortalTokenDocForStudent(
  doc: ParentPortalTokenDoc | null | undefined,
  studentId: string
): boolean {
  const cleanId = String(studentId || '').trim();
  return Boolean(
    doc && doc.revoked === false && cleanId && getFamilyStudentIds(doc).includes(cleanId)
  );
}

export const PARENT_PORTAL_STALE_AFTER_MS = 48 * 60 * 60 * 1000;

/** Clock-skew allowance before a future stamp counts as malformed. */
export const PORTAL_STAMP_FUTURE_SKEW_MS = 5 * 60 * 1000;

export function isPortalSnapshotStale(
  lastUpdatedAt: string | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!lastUpdatedAt || !Number.isFinite(nowMs)) return true;
  const t = new Date(lastUpdatedAt).getTime();
  if (Number.isNaN(t)) return true;
  // Review20 army18: a far-future stamp (corrupt snapshot / wrong device
  // clock at publish) read as "fresh" forever and suppressed the stale
  // warning permanently. Beyond a small skew it is malformed = stale.
  if (t - nowMs > PORTAL_STAMP_FUTURE_SKEW_MS) return true;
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
  // Review20 army18: duplicate docs with equal/missing createdAt picked
  // by Firestore return order — different devices could reuse (and
  // revoke) different duplicates. Token tie-break makes the pick
  // identical everywhere for the same doc set.
  const byCreatedDesc = [...active].sort(comparePortalTokenDocsByCreatedDesc);
  const reuse =
    byCreatedDesc.find((d) => getFamilyStudentIds(d).length > 1) || byCreatedDesc[0];
  const revoke = active.filter(
    (d) => d.token !== reuse.token && getFamilyStudentIds(d).length <= 1
  );
  return { reuse, revoke };
}

/**
 * Review20 army18: ONE student→token-doc map for every teacher surface.
 * The management page built its own map last-doc-wins in Firestore
 * return order, so with duplicate active docs it could display/copy/
 * publish a different (older) link than create/reuse would pick.
 * Active pick = pickReusableParentPortalToken (family first, newest,
 * deterministic); revoked fallback = newest revoked (same tie-break),
 * only where no active doc covers the student.
 */
export function buildTokensByStudentMap(
  docs: ParentPortalTokenDoc[]
): Map<string, ParentPortalTokenDoc> {
  const map = new Map<string, ParentPortalTokenDoc>();
  const valid = (docs || []).filter(
    (d) => d && isValidParentPortalTokenFormat(d.token) && getFamilyStudentIds(d).length > 0
  );
  const covered = new Set<string>();
  for (const d of valid) for (const id of getFamilyStudentIds(d)) covered.add(id);
  for (const id of covered) {
    const pick = pickReusableParentPortalToken(valid, id);
    if (pick) map.set(id, pick.reuse);
  }
  const revoked = valid
    .filter((d) => d.revoked)
    .sort(comparePortalTokenDocsByCreatedDesc);
  for (const d of revoked) {
    for (const id of getFamilyStudentIds(d)) {
      if (!map.has(id)) map.set(id, d);
    }
  }
  return map;
}

export type PortalTokenMutation =
  | { kind: 'created' | 'regenerated'; studentId: string; token: string; ownerUid?: string }
  | { kind: 'revoked'; studentId: string }
  | { kind: 'merged'; keepToken: string; mergeToken?: string; studentIds: string[] };

/**
 * Review20 army18 (stale token after rotate): apply a mutation that the
 * SERVER already accepted to the local doc list, so the UI never keeps
 * showing/copying the pre-rotation link while the follow-up refresh is
 * slow or fails. The refresh still overwrites with server truth.
 * Detach semantics mirror the service: solo doc → revoked, family doc
 * → student removed (siblings keep the link).
 */
export function applyPortalTokenMutation(
  docs: ParentPortalTokenDoc[],
  mutation: PortalTokenMutation,
  nowIso: string = new Date().toISOString()
): ParentPortalTokenDoc[] {
  const detach = (list: ParentPortalTokenDoc[], studentId: string) =>
    list.map((d) => {
      if (!d || d.revoked) return d;
      const plan = planArchivedStudentTokenCleanup(d, studentId);
      if (plan.action === 'revoke') return { ...d, revoked: true };
      if (plan.action === 'remove-from-family') {
        return { ...d, studentIds: plan.remainingIds, studentId: plan.remainingIds[0] };
      }
      return d;
    });
  if (mutation.kind === 'revoked') return detach(docs || [], mutation.studentId);
  if (mutation.kind === 'merged') {
    const ids = normalizePortalStudentIds(mutation.studentIds);
    // Round18: an empty merge changes nothing, a revoked keep doc is
    // never resurrected, and keep===merge must not revoke the kept link.
    if (ids.length === 0 || !isValidParentPortalTokenFormat(mutation.keepToken)) {
      return [...(docs || [])];
    }
    return (docs || []).map((d) => {
      if (!d) return d;
      if (d.token === mutation.keepToken) {
        if (d.revoked) return d;
        return { ...d, studentIds: ids, studentId: ids[0] };
      }
      if (mutation.mergeToken && mutation.mergeToken !== mutation.keepToken && d.token === mutation.mergeToken) {
        return { ...d, revoked: true };
      }
      return d;
    });
  }
  // created / regenerated: a regenerated link detaches the old docs
  // first; a created link may be a reuse of an existing doc (then the
  // list already holds it and nothing is detached).
  // Round18: junk created/regenerated mutations add nothing, and a
  // token already present (even revoked) is never duplicated/revived.
  if (!isValidParentPortalTokenFormat(mutation.token) || !String(mutation.studentId || '').trim()) {
    return [...(docs || [])];
  }
  const alreadyKnown = (docs || []).some((d) => d && d.token === mutation.token);
  const base =
    mutation.kind === 'regenerated' && !alreadyKnown
      ? detach(docs || [], mutation.studentId)
      : [...(docs || [])];
  if (alreadyKnown) return base;
  return [
    ...base,
    {
      token: mutation.token,
      studentId: mutation.studentId,
      ownerUid: mutation.ownerUid || '',
      createdAt: nowIso,
      revoked: false,
      lastSnapshotAt: null
    }
  ];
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
  const ids = normalizePortalStudentIds(studentIds);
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
  // Team30 #23: the keep-doc outside-coverage check lives HERE, not
  // only in the service caller — overwriting studentIds would
  // silently drop that sibling from the family link.
  if (!getFamilyStudentIds(keepDoc).every((id) => ids.includes(id))) {
    throw new Error(
      'الرابط المحتفَظ به بيغطي طالب برّه مجموعة الدمج دي — الدمج هيوقّع الطالب ده من الرابط، فمش هنكمل. حدّث الصفحة وراجع روابط الإخوات الأول.'
    );
  }
  if (!mergeDoc) return { revokeMerge: false };
  // Round18: merging a link into itself revokes nothing.
  if (mergeDoc.token === keepDoc.token) return { revokeMerge: false };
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
  students: { id: string; name: string; parentPhone?: string | null; status?: string; deleted?: boolean; archived?: boolean }[]
): SiblingGroup[] {
  const byPhone = new Map<string, SiblingGroup>();
  for (const s of students || []) {
    // Team30 #24: legacy archived:true with status:'active' is still
    // archived (Boody's guard already checked both).
    if (!s || typeof s.id !== 'string' || !s.id.trim()) continue;
    if (!isLiveActiveRecord(s)) continue; // Round33 variant archived/deleted
    const phone = normalizeParentPhoneForFamily(s.parentPhone);
    // Team30 #24: only a plausible phone groups siblings — a short/
    // invalid number or a username form shared by two students is
    // not evidence they are siblings (one-tap family link to
    // unrelated parents). Plausible = 10-15 digits after
    // normalization (Egyptian mobile 12, international up to 15).
    if (!/^\d{10,15}$/.test(phone)) continue;
    const existing = byPhone.get(phone);
    if (existing) {
      if (!existing.students.some((x) => x.id === s.id.trim())) {
        existing.students.push({ id: s.id.trim(), name: s.name || '', parentPhone: s.parentPhone });
      }
    } else {
      byPhone.set(phone, {
        phone,
        students: [{ id: s.id.trim(), name: s.name || '', parentPhone: s.parentPhone }]
      });
    }
  }
  return [...byPhone.values()].filter((g) => g.students.length >= 2);
}
