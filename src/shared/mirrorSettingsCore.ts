/**
 * BROWSER-FREE CORE of mirrorSettings (split 2026-12-06).
 *
 * Pure provider-settings parsing / payload building only — NO Firebase,
 * NO dynamic imports. The Vercel serverless entry (src/api/expressApp.ts)
 * imports THIS module so the NodeNext compile stays clean and the Lambda
 * bundle stays browser-free (see
 * src/tests/vercelServerlessApiSmoke.test.ts).
 *
 * The client wrapper src/shared/mirrorSettings.ts re-exports everything
 * here and adds loadMirrorProvider / saveMirrorProvider with the browser
 * Firestore reader/writer. All client callers keep importing from there
 * with unchanged signatures.
 */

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
 * - Missing / invalid doc → default provider `youtube` (Server 1).
 *   S4 (sixth-pass 2026-12-07): the old default was `dailymotion`, but
 *   Dailymotion has been account-blocked with 403 since 2026-12-05, so
 *   an offline / denied read silently resolved every recording URL to
 *   the dead provider. YouTube is Server 1 and the safe fallback.
 *
 * No Firebase import in this core at all — the Firestore read/write
 * live in the client wrapper (mirrorSettings.ts), so importing this
 * module never pulls the Firebase SDK into a pure-logic consumer
 * (including the Vercel serverless entry).
 */

export type MirrorProvider = 'youtube' | 'dailymotion' | 'both';

export const MIRROR_SETTINGS_COLLECTION = 'mirror_settings';
export const MIRROR_SETTINGS_DOC = 'provider';

export const DEFAULT_MIRROR_PROVIDER: MirrorProvider = 'youtube';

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

function isCleanMirrorOwnerUid(value: string): boolean {
  const clean = value.trim();
  return clean.length > 0 && clean.length <= 128 && !/[\s\u0000-\u001f\u007f/]/.test(clean);
}

export function isMirrorProvider(value: unknown): value is MirrorProvider {
  return value === 'youtube' || value === 'dailymotion' || value === 'both';
}

// R23R16: case/whitespace variants ('Both', ' DAILYMOTION ') reset
// the provider to youtube on read and on write.
function normalizeMirrorProvider(value: unknown): MirrorProvider {
  // R41: fullwidth/ZW/Arabic provider spellings reset to youtube.
  const t = typeof value === 'string'
    ? value.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase()
        .replace(/[\s-]+/g, '_')
    : '';
  const ar41: Record<string, MirrorProvider> = {
    'يوتيوب': 'youtube', 'دايلي_موشن': 'dailymotion', 'ديلي_موشن': 'dailymotion',
    'الاتنين': 'both', 'الاثنين': 'both', 'كلاهما': 'both' };
  return ar41[t] || (isMirrorProvider(t) ? t : DEFAULT_MIRROR_PROVIDER);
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
  const provider = normalizeMirrorProvider(record.provider);
  const out: MirrorSettings = { provider };
  // Round8: an unbounded / path-shaped player id or owner uid from a
  // corrupt doc rode into embed URLs and snapshot payloads verbatim.
  // Player ids are the embed builder's charset; uids carry no
  // whitespace/control/slash. Anything else is dropped, not trusted.
  if (typeof record.dailymotionPlayerId === 'string'
    && /^[A-Za-z0-9_-]{1,64}$/.test(record.dailymotionPlayerId.trim())) {
    out.dailymotionPlayerId = record.dailymotionPlayerId.trim();
  }
  if (typeof record.ownerUid === 'string' && isCleanMirrorOwnerUid(record.ownerUid)) {
    out.ownerUid = record.ownerUid.trim();
  }
  if (record.updatedAt !== undefined) {
    out.updatedAt = record.updatedAt;
  }
  return out;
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
  const cleanUid = typeof ownerUid === 'string' && isCleanMirrorOwnerUid(ownerUid) ? ownerUid.trim() : '';
  return {
    // Round8: a runtime-invalid provider was written to Firestore
    // verbatim and every reader then fell back to youtube while the
    // picker believed the write landed. Default it at the write.
    provider: normalizeMirrorProvider(provider),
    ...(cleanUid ? { ownerUid: cleanUid } : {}),
    updatedAt
  };
}

