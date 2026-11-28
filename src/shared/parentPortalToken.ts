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
 */
export function extractParentPortalSubPage(
  pathname: string,
  hash: string
): ParentPortalSubPage {
  if (!extractParentPortalTokenFromLocation(pathname, hash)) return 'home';
  const hashPath = String(hash || '').replace(/^#/, '');
  const hashMatch = hashPath.match(/^\/parent\/[A-Za-z0-9]+\/([A-Za-z0-9_-]+)\/?$/);
  const segment = hashMatch ? hashMatch[1] : null;
  if (segment && (PORTAL_SUB_PAGES as string[]).includes(segment)) {
    return segment as ParentPortalSubPage;
  }
  const pathMatch = String(pathname || '').match(/^\/parent\/[A-Za-z0-9]+\/([A-Za-z0-9_-]+)\/?$/);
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
  // An optional sub-page segment may follow the token (#/parent/<token>/grades).
  const hashMatch = hashPath.match(/^\/parent\/([A-Za-z0-9]+)(?:\/[A-Za-z0-9_-]+)?\/?$/);
  if (hashMatch && isValidParentPortalTokenFormat(hashMatch[1])) return hashMatch[1];
  const frag = new URLSearchParams(
    hashPath.startsWith('?') ? hashPath : `?${hashPath}`
  ).get('token');
  if (frag && isValidParentPortalTokenFormat(frag)) return frag;
  const pathMatch = String(pathname || '').match(/^\/parent\/([A-Za-z0-9]+)(?:\/[A-Za-z0-9_-]+)?\/?$/);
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
}

export function isParentPortalTokenDoc(value: unknown): value is ParentPortalTokenDoc {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.token === 'string' &&
    typeof v.studentId === 'string' &&
    typeof v.ownerUid === 'string' &&
    typeof v.createdAt === 'string' &&
    typeof v.revoked === 'boolean'
  );
}
