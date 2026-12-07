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

export {
  buildMirrorProviderSavePayload,
  parseMirrorSettings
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
 * One-shot mirror-settings load. Never throws: a missing doc, a denied
 * read, or a Firestore error all mean the default provider.
 */
export async function loadMirrorProvider(
  readDoc: MirrorSettingsReader = readMirrorSettingsDocFromFirestore
): Promise<MirrorSettings> {
  try {
    return parseMirrorSettings(await readDoc());
  } catch {
    return { provider: DEFAULT_MIRROR_PROVIDER };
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
}
