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
import type { ParentPortalTokenDoc } from '../shared/parentPortalToken';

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
  const refresh = useCallback(async () => {
    // S8-107: only the latest refresh may apply — overlapping refreshes
    // (auth change + manual) used to race and an older result could
    // overwrite newer tokens.
    const seq = ++refreshSeqRef.current;
    const uid = auth?.currentUser?.uid || '';
    if (!uid) {
      setTokens([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const docs = await listParentPortalTokens(uid);
      if (seq !== refreshSeqRef.current) return;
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
        await refresh();
        return token;
      } catch (err) {
        // Review20 pass2 #15: a partial error means a live link exists —
        // refresh so the list shows it, then rethrow for the warning.
        await refresh().catch(() => {});
        throw err;
      }
    },
    [refresh]
  );

  const regenerateFor = useCallback(
    async (studentId: string, studentStatus?: string | null) => {
      try {
        const token = await regenerateParentPortalToken(studentId, { studentStatus });
        await refresh();
        return token;
      } catch (err) {
        await refresh().catch(() => {});
        throw err;
      }
    },
    [refresh]
  );

  const revokeFor = useCallback(
    async (studentId: string) => {
      // Honest result (2026-12-03): callers must only toast success when
      // the server revoke actually landed — revokeParentPortalToken
      // returns false when the write failed.
      const ok = await revokeParentPortalToken(studentId);
      await refresh();
      return ok;
    },
    [refresh]
  );

  const mergeFamily = useCallback(
    async (keepToken: string, mergeToken: string, studentIds: string[]) => {
      try {
        const token = await mergeParentPortalTokensIntoFamily(keepToken, mergeToken, studentIds);
        await refresh();
        return token;
      } catch (err) {
        // Partial merge (family link live, old link not revoked) still
        // changed server state — refresh before the caller continues.
        await refresh().catch(() => {});
        throw err;
      }
    },
    [refresh]
  );

  const tokenFor = useCallback((studentId: string) => {
    return getLocalParentPortalToken(studentId);
  }, []);

  return { tokens, loading, error, refresh, createFor, regenerateFor, revokeFor, mergeFamily, tokenFor };
}
