/**
 * Recording-mirror provider settings (Grain → YouTube / Dailymotion).
 *
 * Firestore: collection `mirror_settings`, document id `provider`:
 *   { provider: 'youtube' | 'dailymotion' | 'both',
 *     ownerUid, dailymotionPlayerId?, updatedAt }
 *
 * Ownership rules (contract with the runner + portal):
 * - The RUNNER writes `dailymotionPlayerId`; the app NEVER writes it.
 * - The Settings picker writes ONLY `provider` (+ `ownerUid` + `updatedAt`)
 *   with merge, so it can never clobber the runner-owned player id.
 * - Missing / invalid doc → default provider `dailymotion`.
 *
 * Firebase is imported LAZILY (dynamic import, same pattern as
 * readMirrorDocFromFirestore in recordingMirrors.ts) so importing this
 * module never pulls the Firebase SDK into a pure-logic consumer.
 */

export type MirrorProvider = 'youtube' | 'dailymotion' | 'both';

export const MIRROR_SETTINGS_COLLECTION = 'mirror_settings';
export const MIRROR_SETTINGS_DOC = 'provider';

export const DEFAULT_MIRROR_PROVIDER: MirrorProvider = 'dailymotion';

export interface MirrorSettings {
  provider: MirrorProvider;
  dailymotionPlayerId?: string;
  ownerUid?: string;
  updatedAt?: unknown;
}

/** One-shot doc reader (injected in tests so they never touch Firestore). */
export type MirrorSettingsReader = () => Promise<unknown | null>;

/** Payload the Settings picker writes (merge). `updatedAt` is the Firestore server-timestamp sentinel in production. */
export interface MirrorProviderSavePayload {
  provider: MirrorProvider;
  ownerUid?: string;
  updatedAt: unknown;
}

/** Test seam: replaces the Firestore setDoc write. Receives the exact payload that would be written. */
export type MirrorSettingsWriter = (payload: MirrorProviderSavePayload) => Promise<void>;

/** Optional overrides for saveMirrorProvider — all test seams; the app calls it with one argument. */
export interface SaveMirrorProviderOverrides {
  /** Replaces the Firestore setDoc write. */
  writeDoc?: MirrorSettingsWriter;
  /** Replaces getCurrentHomeworkOwnerUid(). `null` = signed out (key omitted). */
  ownerUid?: string | null;
  /** Replaces serverTimestamp(). */
  updatedAt?: unknown;
}

function isMirrorProvider(value: unknown): value is MirrorProvider {
  return value === 'youtube' || value === 'dailymotion' || value === 'both';
}

/**
 * Pure, defensive parse: non-object, missing provider, or an unknown
 * provider string all fall back to { provider: DEFAULT_MIRROR_PROVIDER }.
 * Never throws.
 */
export function parseMirrorSettings(data: unknown): MirrorSettings {
  const fallback: MirrorSettings = { provider: DEFAULT_MIRROR_PROVIDER };
  if (!data || typeof data !== 'object') return fallback;
  const record = data as Record<string, unknown>;
  const provider = isMirrorProvider(record.provider) ? record.provider : DEFAULT_MIRROR_PROVIDER;
  const out: MirrorSettings = { provider };
  if (typeof record.dailymotionPlayerId === 'string' && record.dailymotionPlayerId.trim()) {
    out.dailymotionPlayerId = record.dailymotionPlayerId.trim();
  }
  if (typeof record.ownerUid === 'string' && record.ownerUid.trim()) {
    out.ownerUid = record.ownerUid.trim();
  }
  if (record.updatedAt !== undefined) {
    out.updatedAt = record.updatedAt;
  }
  return out;
}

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
 * Pure payload builder for the Settings picker write: ONLY provider
 * (+ ownerUid when signed in + updatedAt), so the merge can never
 * clobber the runner-owned `dailymotionPlayerId`. `ownerUid` is omitted
 * entirely when null (Firestore rejects `undefined` values).
 */
export function buildMirrorProviderSavePayload(
  provider: MirrorProvider,
  ownerUid: string | null,
  updatedAt: unknown
): MirrorProviderSavePayload {
  const cleanUid = typeof ownerUid === 'string' ? ownerUid.trim() : '';
  return {
    provider,
    ...(cleanUid ? { ownerUid: cleanUid } : {}),
    updatedAt
  };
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
