/**
 * S13 (sixth pass): "mirror/portal state may be stale" indicator.
 *
 * Shows ONLY when the device is offline or the last successful Firestore
 * read of mirror/portal state is older than 1 hour (or never happened).
 * While online with a fresh read it renders nothing.
 *
 * Honest scope (see src/shared/firestoreReadFreshness.ts): the timestamp
 * is the last successful one-shot Firestore read of `recording_mirrors` /
 * `mirror_settings` ('mirror') or `parent_portal_tokens` ('portal'). It
 * says nothing about P2P-synced lesson data or about Grain itself — only
 * that the mirror/portal chips on this screen may not reflect the latest
 * cloud state.
 */
import React, { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import {
  FIRESTORE_READ_RECORDED_EVENT,
  getMirrorPortalFreshness
} from '../shared/firestoreReadFreshness';

export const MirrorPortalStalenessNote: React.FC<{ scope?: 'mirror' | 'portal' }> = ({ scope }) => {
  const [online, setOnline] = useState<boolean>(
    () => typeof navigator === 'undefined' || navigator.onLine !== false
  );
  const [, setTick] = useState(0);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    const onReadRecorded = () => setTick((t) => t + 1);
    window.addEventListener(FIRESTORE_READ_RECORDED_EVENT, onReadRecorded);
    const interval = setInterval(() => setTick((t) => t + 1), 60 * 1000);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener(FIRESTORE_READ_RECORDED_EVENT, onReadRecorded);
      clearInterval(interval);
    };
  }, []);

  const { mirror, portal, stalest: stalestAny } = getMirrorPortalFreshness();
  // Review20 pass2 P3-5: each page reports only its own scope — the
  // recordings banner was topping Parent Portal management too.
  const stalest = scope === 'mirror' ? mirror : scope === 'portal' ? portal : stalestAny;
  const show = !online || stalest.isStale;
  if (!show) return null;

  const lastReadText =
    stalest.lastReadAt === null
      ? 'لم تتم قراءتها بعد من هذا الجهاز'
      : `آخر قراءة ناجحة: ${new Date(stalest.lastReadAt).toLocaleString('ar-EG', {
          day: '2-digit',
          month: '2-digit',
          hour: '2-digit',
          minute: '2-digit'
        })}${stalest.ageHours !== null ? ` (منذ ${stalest.ageHours} ساعة)` : ''}`;
  const scopeText = (scope ?? stalest.scope) === 'mirror' ? 'التسجيلات (YouTube / Telegram)' : 'البوابة (الروابط)';

  return (
    <div
      className="flex items-start gap-2 rounded-xl border border-amber-300/70 bg-amber-50 dark:bg-amber-950/40 dark:border-amber-700/60 px-3 py-2 text-[12px] font-bold text-amber-800 dark:text-amber-200"
      role="status"
    >
      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
      <span>
        {online
          ? `حالة ${scopeText} قد تكون قديمة — ${lastReadText}.`
          : `أنت غير متصل — حالة ${scopeText} المعروضة من آخر قراءة، وقد تكون قديمة. ${lastReadText}.`}
        {' '}الحالة المزامنة بين الجهازين (الحصص والطلاب) غير مشمولة بهذا التنبيه.
      </span>
    </div>
  );
};
