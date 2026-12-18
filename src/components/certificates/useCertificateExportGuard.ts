/**
 * Certs P2-2 (review20 fix3): certificate export icons were
 * fire-and-forget — no busy state (double-tap queued duplicate
 * renders/downloads), no catch (download/save throw -> unhandled
 * rejection, silent on web), no feedback. Render serialization in
 * html2canvasColorSanitize fixed the live-bg race; this guard adds
 * the missing busy/feedback layer for icon callers
 * (CertificateCenter + student-profile icons).
 *
 * One export at a time per surface: `run(key, fn)` is a no-op while
 * any export is busy (synchronous ref, so a same-tick double tap
 * cannot slip through before state lands). `busyKey` drives the
 * spinner/disabled look on the tapped icon; failures land in
 * `feedbackMsg` (render it in a live region). Share/WhatsApp
 * helpers already toast their own failures and return false instead
 * of throwing, so a false result is not re-reported here.
 */
import { useRef, useState } from 'react';
import { useLocalToast } from '../../shared/useLocalToast';

export function useCertificateExportGuard(errorMessage: string) {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const busyRef = useRef(false);
  const { toastMsg: feedbackMsg, showToast } = useLocalToast(4000);

  const run = async (key: string, fn: () => Promise<unknown>): Promise<void> => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusyKey(key);
    try {
      await fn();
    } catch (err) {
      console.error('[Certificate export]', err);
      showToast(errorMessage);
    } finally {
      busyRef.current = false;
      setBusyKey(null);
    }
  };

  return { busyKey, isBusy: busyKey !== null, run, feedbackMsg };
}
