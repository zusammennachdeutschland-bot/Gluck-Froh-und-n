/**
 * useParentPortalTokens — teacher-side hook for the portal management page
 * and the student-profile token section.
 *
 * Loads the teacher's token docs with ONE Firestore query
 * (parent_portal_tokens where ownerUid == uid) and syncs them into the
 * local-only token map (so report sends find tokens created on any device
 * once this page has loaded).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '../shared/firebaseCloudSync';
import {
  createParentPortalToken,
  getLocalParentPortalToken,
  listParentPortalTokens,
  mergeParentPortalTokensIntoFamily,
  regenerateParentPortalToken,
  revokeParentPortalToken,
  syncLocalParentPortalTokens
} from '../shared/parentPortalService';
import {
  applyPortalTokenMutation,
  pickReusableParentPortalToken,
  type ParentPortalTokenDoc
} from '../shared/parentPortalToken';
import { isParentPortalPartialError } from '../shared/parentPortalService';

export interface UseParentPortalTokensResult {
  tokens: ParentPortalTokenDoc[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  createFor: (studentId: string, studentStatus?: string | null) => Promise<string>;
  regenerateFor: (studentId: string, studentStatus?: string | null) => Promise<string>;
  revokeFor: (studentId: string) => Promise<boolean>;
  mergeFamily: (keepToken: string, mergeToken: string, studentIds: string[]) => Promise<string>;
  tokenFor: (studentId: string) => string | null;
}

export function useParentPortalTokens(enabled = true): UseParentPortalTokensResult {
  const [tokens, setTokens] = useState<ParentPortalTokenDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refreshSeqRef = useRef(0);
  // Review20 army18 (stale token after rotate): mirror of `tokens` for
  // tokenFor, plus optimistic application of server-accepted mutations
  // so a slow/failed refresh never resurrects the pre-rotation link.
  const tokensRef = useRef<ParentPortalTokenDoc[]>([]);
  const applyMutation = useCallback((mutation: Parameters<typeof applyPortalTokenMutation>[1]) => {
    setTokens((prev) => {
      const next = applyPortalTokenMutation(prev, mutation);
      tokensRef.current = next;
      return next;
    });
  }, []);
  const refresh = useCallback(async () => {
    // S8-107: only the latest refresh may apply — overlapping refreshes
    // (auth change + manual) used to race and an older result could
    // overwrite newer tokens.
    const seq = ++refreshSeqRef.current;
    const uid = auth?.currentUser?.uid || '';
    if (!uid) {
      tokensRef.current = [];
      setTokens([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const docs = await listParentPortalTokens(uid);
      if (seq !== refreshSeqRef.current) return;
      tokensRef.current = docs;
      setTokens(docs);
      syncLocalParentPortalTokens(docs);
    } catch (err: any) {
      if (seq !== refreshSeqRef.current) return;
      setError(err?.message || 'تعذر تحميل روابط البوابة.');
    } finally {
      if (seq === refreshSeqRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Gated callers (dispatch queue modal, mounted in several views)
    // load token docs only while open — no Firestore query on mount.
    if (!enabled) return;
    let cancelled = false;
    void refresh();
    const unsub = onAuthStateChanged(auth, () => {
      if (!cancelled) void refresh();
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, [refresh, enabled]);

  const createFor = useCallback(
    async (studentId: string, studentStatus?: string | null) => {
      try {
        const token = await createParentPortalToken(studentId, { studentStatus });
        applyMutation({ kind: 'created', studentId, token, ownerUid: auth?.currentUser?.uid || '' });
        await refresh();
        return token;
      } catch (err) {
        // Review20 pass2 #15: a partial error means a live link exists —
        // refresh so the list shows it, then rethrow for the warning.
        if (isParentPortalPartialError(err)) {
          applyMutation({ kind: 'created', studentId, token: err.token, ownerUid: auth?.currentUser?.uid || '' });
        }
        await refresh().catch(() => {});
        throw err;
      }
    },
    [refresh, applyMutation]
  );

  const regenerateFor = useCallback(
    async (studentId: string, studentStatus?: string | null) => {
      try {
        const token = await regenerateParentPortalToken(studentId, { studentStatus });
        applyMutation({ kind: 'regenerated', studentId, token, ownerUid: auth?.currentUser?.uid || '' });
        await refresh();
        return token;
      } catch (err) {
        await refresh().catch(() => {});
        throw err;
      }
    },
    [refresh, applyMutation]
  );

  const revokeFor = useCallback(
    async (studentId: string) => {
      // Honest result (2026-12-03): callers must only toast success when
      // the server revoke actually landed — revokeParentPortalToken
      // returns false when the write failed.
      const ok = await revokeParentPortalToken(studentId);
      if (ok) applyMutation({ kind: 'revoked', studentId });
      await refresh();
      return ok;
    },
    [refresh, applyMutation]
  );

  const mergeFamily = useCallback(
    async (keepToken: string, mergeToken: string, studentIds: string[]) => {
      try {
        const token = await mergeParentPortalTokensIntoFamily(keepToken, mergeToken, studentIds);
        applyMutation({ kind: 'merged', keepToken: token, mergeToken, studentIds });
        await refresh();
        return token;
      } catch (err) {
        // Partial merge (family link live, old link not revoked) still
        // changed server state — refresh before the caller continues.
        if (isParentPortalPartialError(err)) {
          applyMutation({ kind: 'merged', keepToken: err.token, studentIds });
        }
        await refresh().catch(() => {});
        throw err;
      }
    },
    [refresh, applyMutation]
  );

  const tokenFor = useCallback((studentId: string) => {
    // Loaded/optimistic docs win over the local map: after a rotation
    // the map can still hold the revoked token until sync lands.
    const pick = pickReusableParentPortalToken(tokensRef.current, studentId);
    if (pick) return pick.reuse.token;
    if (tokensRef.current.length > 0) return null;
    return getLocalParentPortalToken(studentId);
  }, []);

  return { tokens, loading, error, refresh, createFor, regenerateFor, revokeFor, mergeFamily, tokenFor };
}
