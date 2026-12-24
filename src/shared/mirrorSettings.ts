/**
 * Client wrapper around ./mirrorSettingsCore (split 2026-12-06).
 *
 * Re-exports every pure helper from the browser-free core and adds
 * loadMirrorProvider / saveMirrorProvider with the browser Firestore
 * reader/writer, so all existing client callers keep importing from here
 * with unchanged signatures. The server MUST import the core directly
 * (src/api/expressApp.ts) — importing this wrapper would pull the browser
 * firebaseCloudSync into the Vercel serverless NodeNext compile (TS2835
 * + the bundle-isolation guard in vercelServerlessApiSmoke.test.ts).
 */
import {
  buildMirrorProviderSavePayload,
  parseMirrorSettings,
  isMirrorProvider,
  DEFAULT_MIRROR_PROVIDER,
  MIRROR_SETTINGS_COLLECTION,
  MIRROR_SETTINGS_DOC
} from './mirrorSettingsCore.js';
import type {
  MirrorProvider,
  MirrorSettings,
  MirrorSettingsReader,
  MirrorSettingsWriter,
  MirrorProviderSavePayload,
  SaveMirrorProviderOverrides
} from './mirrorSettingsCore.js';
import { recordFirestoreRead } from './firestoreReadFreshness';

export {
  buildMirrorProviderSavePayload,
  parseMirrorSettings,
  isMirrorProvider
} from './mirrorSettingsCore.js';

export {
  DEFAULT_MIRROR_PROVIDER,
  MIRROR_SETTINGS_COLLECTION,
  MIRROR_SETTINGS_DOC
} from './mirrorSettingsCore.js';

export type {
  MirrorProvider,
  MirrorSettings,
  MirrorSettingsReader,
  MirrorSettingsWriter,
  MirrorProviderSavePayload,
  SaveMirrorProviderOverrides
} from './mirrorSettingsCore.js';

/** Default reader: one-shot getDoc of doc(db, 'mirror_settings', 'provider'). */
async function readMirrorSettingsDocFromFirestore(): Promise<unknown | null> {
  const [{ doc, getDoc }, { db }] = await Promise.all([
    import('firebase/firestore'),
    import('./firebaseCloudSync')
  ]);
  const snap = await getDoc(doc(db, MIRROR_SETTINGS_COLLECTION, MIRROR_SETTINGS_DOC));
  return snap.exists() ? snap.data() : null;
}

/**
 * S4 (sixth-pass 2026-12-07): local cache of the teacher's provider
 * choice. The P2P settings record carries the choice between devices
 * (see AppContext `mirrorProvider`), and the receiving device writes it
 * here — so an offline device still resolves recordings to the chosen
 * provider instead of the default. Firestore stays authoritative
 * whenever it is readable; this cache is only the offline fallback.
 * Never holds the runner-owned `dailymotionPlayerId` (Firestore-only).
 */
export const MIRROR_PROVIDER_LOCAL_CACHE_KEY = 'dl_mirror_provider';

/** Dispatched by saveMirrorProvider after a successful Firestore write. */
export const MIRROR_PROVIDER_CHANGED_EVENT = 'gluck-mirror-provider-changed';

export function getCachedMirrorProviderLocally(): MirrorProvider | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(MIRROR_PROVIDER_LOCAL_CACHE_KEY);
    return isMirrorProvider(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function cacheMirrorProviderLocally(provider: MirrorProvider): void {
  if (!isMirrorProvider(provider)) return;
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(MIRROR_PROVIDER_LOCAL_CACHE_KEY, provider);
  } catch {
    // Ignore storage errors — Firestore remains the source of truth.
  }
}

/**
 * One-shot mirror-settings load. Never throws: a missing doc, a denied
 * read, or a Firestore error all mean the locally cached (P2P-synced)
 * provider when one exists, else the default provider.
 */
export async function loadMirrorProvider(
  readDoc: MirrorSettingsReader = readMirrorSettingsDocFromFirestore
): Promise<MirrorSettings> {
  try {
    const data = await readDoc();
    // S13: the read resolved — Firestore was reachable, so the mirror
    // state on this device is as fresh as this moment (even when the doc
    // itself is missing, which just means "no choice saved yet").
    recordFirestoreRead('mirror');
    if (data === null || data === undefined) {
      const cached = getCachedMirrorProviderLocally();
      return { provider: cached ?? DEFAULT_MIRROR_PROVIDER };
    }
    return parseMirrorSettings(data);
  } catch {
    const cached = getCachedMirrorProviderLocally();
    return { provider: cached ?? DEFAULT_MIRROR_PROVIDER };
  }
}
/**
 * Writes ONLY { provider, ownerUid?, updatedAt } with merge to
 * mirror_settings/provider. `ownerUid` comes from the app's standard
 * signed-in teacher UID accessor, getCurrentHomeworkOwnerUid() from
 * ./firebaseCloudSync (sync, string | null — the same accessor AppContext,
 * useSyncedHomeworkData and the teacher-command executors use for
 * Firestore writes); `updatedAt` is the Firestore serverTimestamp()
 * sentinel. Both are resolved lazily, only when the caller did not
 * inject them, so importing this module never pulls in Firebase.
 */
export async function saveMirrorProvider(
  provider: MirrorProvider,
  overrides: SaveMirrorProviderOverrides = {}
): Promise<void> {
  let ownerUid = overrides.ownerUid;
  let updatedAt = overrides.updatedAt;
  let writeDoc = overrides.writeDoc;
  if (ownerUid === undefined || updatedAt === undefined || !writeDoc) {
    const [{ doc, setDoc, serverTimestamp }, { db, getCurrentHomeworkOwnerUid }] =
      await Promise.all([import('firebase/firestore'), import('./firebaseCloudSync')]);
    if (ownerUid === undefined) ownerUid = getCurrentHomeworkOwnerUid();
    if (updatedAt === undefined) updatedAt = serverTimestamp();
    if (!writeDoc) {
      const ref = doc(db, MIRROR_SETTINGS_COLLECTION, MIRROR_SETTINGS_DOC);
      writeDoc = (payload: MirrorProviderSavePayload) => setDoc(ref, payload, { merge: true });
    }
  }
  await writeDoc(buildMirrorProviderSavePayload(provider, ownerUid ?? null, updatedAt));
  // S4: keep a local copy and tell AppContext, so the choice travels in
  // the P2P settings record to the paired device (which caches it the
  // same way on receipt). Only runs after the Firestore write succeeds
  // — a failed save must not advertise a choice that never landed.
  cacheMirrorProviderLocally(provider);
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(
        new CustomEvent(MIRROR_PROVIDER_CHANGED_EVENT, { detail: { provider } })
      );
    }
  } catch {
    // Ignore — the Firestore write and the local cache already landed.
  }
}
