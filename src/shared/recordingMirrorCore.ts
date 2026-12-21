/**
 * BROWSER-FREE CORE of recordingMirrors (split 2026-12-06).
 *
 * Pure mirror parsing / URL resolution only — NO Firebase, NO dynamic
 * imports. The Vercel serverless entry (src/api/expressApp.ts) imports
 * THIS module so the NodeNext compile stays clean and the Lambda bundle
 * stays browser-free (see src/tests/vercelServerlessApiSmoke.test.ts:
 * the browser Firebase client sync module must never be compiled into
 * the server graph).
 *
 * The client wrapper src/shared/recordingMirrors.ts re-exports
 * everything here and adds the browser default Firestore reader
 * (readMirrorDocFromFirestore) for loadRecordingMirrors /
 * loadRecordingMirrorsForLessons / hasAnyRecordingMirror — all client
 * callers keep importing from there with unchanged signatures. The
 * server always passes its own Admin-SDK reader explicitly.
 */

import { normalizeRecordingStartDatetime } from './recordingStartTime.js';

/**
 * Grain -> YouTube / Dailymotion recording mirrors (2026-12-05).
 *
 * The scheduled GitHub Actions job downloads each new Grain recording,
 * uploads it to Abdo's YouTube channel as Unlisted and/or to Dailymotion
 * as a private video, and writes one document per recording into
 * Firestore `recording_mirrors/{grainId}` (v2 shape):
 *   { ownerUid, grainRecordingId, title, startDatetime, durationSeconds,
 *     mediaType, part, providers: { youtube?: { videoId, url,
 *     playlistTitle, status, createdAt, updatedAt }, dailymotion?:
 *     { videoId, url, privateId, playlistTitle, status, createdAt,
 *     updatedAt }, telegram?: { channelId, messageId, url, status,
 *     createdAt, updatedAt } }, createdAt, updatedAt }
 * Pre-v2 docs carry the flat YouTube shape instead:
 *   { ownerUid, grainRecordingId, youtubeVideoId, youtubeUrl, title,
 *     startDatetime, durationSeconds, mediaType, status, createdAt,
 *     updatedAt }
 * The script writes through the Firebase Admin SDK; the client NEVER
 * writes this collection (see firestore.rules — owner-only get-by-id,
 * no client writes). The one client-visible write goes through the
 * server instead: POST /api/teacher/recordings/:grainId/retract sets
 * `removed: true` on the doc when the teacher deletes the recording
 * from the Grain library (P9, fifth-pass review 2026-12-07). A removed
 * doc parses as NO mirror here (parseRecordingMirrorDoc returns null)
 * and the runners delete the provider artifacts instead of uploading
 * — the flag stays on the doc so the recording never re-queues.
 *
 * A provider mirror is complete ONLY when its status === 'complete' AND
 * its url is non-empty (a real watch URL for that provider). The script
 * writes 'uploaded' right after the insert and upgrades to 'complete'
 * only after processing AND playlisting succeed, so 'uploaded' /
 * 'processing' / 'failed' / missing all mean "no mirror yet" for that
 * provider. Dailymotion URL = https://www.dailymotion.com/video/<k-id>
 * (the k-prefixed private id); YouTube URL =
 * https://www.youtube.com/watch?v=<id>.
 *
 * This module is the single place that knows how to read a mirror and
 * how to swap a Grain URL for a mirror URL. Every reader — the
 * portal snapshot publisher, the parent report, the recordings library
 * page, and the republish trigger — goes through here so the swap rule
 * stays identical everywhere:
 *   - a provider mirror with status === 'complete' and a real URL is
 *     usable for that provider;
 *   - resolveRecordingUrlWithMirror returns the PRIMARY provider's URL
 *     (per mirror_settings, default 'youtube') when complete, else
 *     the OTHER provider's URL when complete, else the current URL;
 *   - otherwise -> keep the Grain URL (fallback, never a broken link);
 *   - a URL the teacher already pasted as YouTube is never overwritten
 *     (unless it IS this recording's own complete mirror URL — N42:
 *     then it re-resolves against the live primary provider);
 *   - a Grain URL that is NOT this slot's stored Grain recording is
 *     never swapped (the mirror belongs to the recording id, not to
 *     whatever text happens to sit in the field).
 *
 * No listeners, no polling: every read is a one-shot getDoc per Grain
 * recording id, capped by the caller. No Firebase import in this core
 * at all — the Firestore read lives in the client wrapper
 * (recordingMirrors.ts) and the caller passes its reader in, so
 * importing this module never pulls the Firebase SDK into a pure-logic
 * consumer (including the Vercel serverless entry).
 */

/** One provider's mirror inside a v2 `recording_mirrors` doc. */
// Round26: synced/imported status spellings (' Cancelled ', ' Archived ')
// classify like the canonical token, as lessons-domain normToken does.
// Round30: separator spellings ('needs-update', 'in progress') and US
// 'canceled' canonicalize like backupEngine does for imported rows.
const normStatusTok = (v: unknown): string => {
  const t = typeof v === 'string' ? v.trim().toLowerCase().replace(/[\s-]+/g, '_').replace(/^_+|_+$/g, '') : '';
  return t === 'canceled' ? 'cancelled' : t;
};

// Round32: mirror docs are written by three runners + the server and
// seeded/imported by hand — the `removed` tombstone arrives as
// 'true'/1/'yes' too. ===true re-uploaded a retracted recording to
// parents; Python truthy deleted a live one's artifacts on 'false'.
// Same flag semantics as grainService.isRemovedFlag (R31).
const isRemovedFlag = (v: unknown): boolean =>
  v === true || v === 1 ||
  (typeof v === 'string' && ['true', 'yes', '1'].includes(v.trim().toLowerCase()));

// Round32: numeric mirror fields (durationSeconds/part/attempts/
// telegram ids) round-trip as numeric/Arabic-digit strings through
// seeded/imported docs; typeof-number dropped them (attempts reset
// = re-upload forever). Boolean is never a number (true != 1s/part1).
const numShape = (v: unknown): number | undefined => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  if (typeof v !== 'string' || !v.trim()) return undefined;
  const t = v.trim().replace(/[٠-٩۰-۹０-９]/g, (d) => {
    const c = d.charCodeAt(0);
    return String(c - (c >= 0xff10 ? 0xff10 : c >= 0x06f0 ? 0x06f0 : 0x0660));
  });
  if (!/^-?\d+(\.\d+)?$/.test(t)) return undefined;
  const n = Number(t);
  return Number.isFinite(n) ? n : undefined;
};

export interface ProviderMirror {
  videoId?: string;
  url: string;
  /** Telegram only: the message id inside the channel. */
  messageId?: number;
  /** Telegram only: the numeric channel id (negative, -100...). */
  channelId?: number;
  /** Dailymotion only: the k-prefixed private id (also the id in url). */
  privateId?: string;
  playlistTitle?: string;
  /** YouTube only: the group's playlist id (runner-written since
   * 2026-12-10) so the parent report can link the playlist. */
  playlistId?: string;
  status?: string;
}

/** Telegram upload status as written by scripts/telegram-mirror.py
 * (TG-APP-STATUS, 2026-12-06): 'complete' (message posted, url = the
 * t.me/c link), 'uploading' (a run started the download+upload),
 * 'held' (schedule unconfirmed — no channel, no upload yet), 'failed'
 * (per-recording error; reason carries the sanitised error), 'blocked'
 * (Telegram flood-wait — the run retries after the block lifts).
 * Unlike providers.telegram (complete-only), this is kept for ANY
 * status, so the teacher app can show uploading / held / failed — a
 * doc whose only entry is a held Telegram upload still parses (see
 * parseRecordingMirrorDoc). */
export interface TelegramMirrorStatus {
  status: 'complete' | 'uploading' | 'held' | 'failed' | 'blocked' | 'ignored';
  /** t.me/c message link — only present for 'complete'. */
  url?: string;
  /** Runner reason: hold reason ('session unconfirmed', ...) or the
   * sanitised failure reason. Shown as a tooltip only, never a link. */
  reason?: string;
}

export interface ProviderMirrorStatus {
  status: 'complete' | 'uploading' | 'uploaded' | 'processing' | 'failed' | 'ignored' | 'held' | 'blocked';
  reason?: string;
  /** FIX165-G (30 P3): runner processing-failure count. 'failed' is
   * terminal only at MIRROR_MAX_PROCESSING_ATTEMPTS; below that the
   * runner retries/re-uploads. */
  processingAttempts?: number;
}

/** Keep in sync with MAX_PROCESSING_ATTEMPTS in scripts/grainMirrorCommon.mjs. */
export const MIRROR_MAX_PROCESSING_ATTEMPTS = 3;

export interface RecordingMirror {
  grainRecordingId: string;
  youtubeVideoId?: string;
  /** Legacy flat YouTube URL (pre-v2 docs) — also populated from
   * providers.youtube when a v2 doc carries it. Absent on DM-only v2
   * docs; use getProviderMirror / getCompleteProviderUrls instead of
   * reading this field directly. */
  youtubeUrl?: string;
  title?: string;
  startDatetime?: string;
  durationSeconds?: number;
  mediaType?: string;
  /** Legacy flat status (pre-v2 docs) — 'complete' when the flat / v2
   * YouTube mirror is complete. Absent on DM-only v2 docs. */
  status?: string;
  /** Which part of the lesson this recording is (v2 docs; 3+ for
   * multi-segment lessons — Team27: parse dropped part 3+). */
  part?: number;
  ownerUid?: string;
  /** Per-provider mirrors (v2 docs). A provider entry is present only
   * when that provider has a COMPLETE mirror — parseRecordingMirrorDoc
   * drops incomplete providers, so every entry here is usable. */
  providers?: {
    youtube?: ProviderMirror;
    dailymotion?: ProviderMirror;
    telegram?: ProviderMirror;
  };
  /** Telegram upload status for the recordings page (TG-APP-STATUS):
   * present whenever the runner wrote ANY providers.telegram entry,
   * complete or not — so 'uploading' / 'held' / 'failed' / 'blocked'
   * are visible too, not just complete uploads. */
  telegramStatus?: TelegramMirrorStatus;
  /** army20 #3: YouTube/Dailymotion runner state for ANY status, like
   * telegramStatus — an ignored (nonstandard title, terminal) or
   * failed entry must not render as "pending" forever. */
  youtubeStatus?: ProviderMirrorStatus;
  dailymotionStatus?: ProviderMirrorStatus;
}

/** A mirror is usable only when the script finished it: status ===
 * 'complete' (processing done AND playlisted) plus a real YouTube
 * watch URL. 'uploaded' means the insert succeeded but processing /
 * playlisting may still be pending — the video may not be watchable
 * yet — so it counts as "no mirror yet", exactly like 'processing',
 * 'failed', or a missing status. */
export function isCompleteRecordingMirror(data: unknown): data is RecordingMirror {
  if (!data || typeof data !== 'object') return false;
  const d = data as Record<string, unknown>;
  if (normStatusTok(d.status) !== 'complete') return false;
  const url = typeof d.youtubeUrl === 'string' ? d.youtubeUrl.trim() : '';
  if (!url || !/^https:\/\//i.test(url)) return false;
  if (!isYouTubeWatchUrl(url)) return false;
  return true;
}

/** S7-9: true only for an existing doc the teacher retracted
 * (`removed: true`) — distinct from a missing doc, which parses the
 * same (null) but must NOT strip a snapshot entry's links. */
export function isRemovedRecordingMirrorDoc(data: unknown): boolean {
  return !!data && typeof data === 'object' && isRemovedFlag((data as Record<string, unknown>).removed);
}

export type RecordingMirrorState =
  | { kind: 'mirror'; mirror: RecordingMirror }
  | { kind: 'removed' }
  | { kind: 'missing' };

/** S7-9: one-shot mirror states distinguishing removed from missing,
 * for the portal live overlay (a removed recording's stale snapshot
 * provider links must be withdrawn, a missing doc's must stand). */
export async function loadRecordingMirrorStates(
  grainRecordingIds: readonly string[],
  readDoc: MirrorDocReader
): Promise<Map<string, RecordingMirrorState>> {
  const out = new Map<string, RecordingMirrorState>();
  const ids = Array.from(
    new Set((grainRecordingIds || []).map((id) => String(id || '').trim()).filter(Boolean))
  );
  await Promise.all(
    ids.map(async (id) => {
      try {
        const data = await readDoc(id);
        if (isRemovedRecordingMirrorDoc(data)) out.set(id, { kind: 'removed' });
        else {
          const mirror = parseRecordingMirrorDoc(id, data);
          out.set(id, mirror ? { kind: 'mirror', mirror } : { kind: 'missing' });
        }
      } catch {
        out.set(id, { kind: 'missing' });
      }
    })
  );
  return out;
}

/** S7-9: withdraw every provider link (and the default url) from a
 * stale snapshot recording entry whose mirror was removed. The entry
 * then fails the portal's recording-host filter on republish; until
 * then parents see no dead server buttons. */
export function stripRemovedRecordingEntry(entry: {
  url?: string;
  youtubeUrl?: string;
  dailymotionUrl?: string;
  dailymotionEmbedUrl?: string;
  telegramUrl?: string;
}): void {
  entry.youtubeUrl = '';
  entry.dailymotionUrl = '';
  entry.dailymotionEmbedUrl = '';
  entry.telegramUrl = '';
  entry.url = '';
}

export function parseRecordingMirrorDoc(
  grainRecordingId: string,
  data: unknown
): RecordingMirror | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;

  // P9 (fifth-pass review 2026-12-07): a retracted mirror is no
  // mirror. The teacher deleted the recording from the Grain library,
  // so no reader — portal snapshot, parent report, recordings library,
  // DTO live overlay — may use its provider URLs anymore, even in the
  // window before the runners delete the artifacts. The `removed` flag
  // stays on the doc (the runners need it); only the parsed view drops.
  if (isRemovedFlag(d.removed)) return null;

  // Nested v2 providers (Dailymotion mirror, 2026-12-05): only a
  // provider with status === 'complete' AND a real watch URL counts.
  const rawProviders =
    d.providers && typeof d.providers === 'object'
      ? (d.providers as Record<string, unknown>)
      : null;
  const v2Youtube =
    rawProviders && isCompleteProviderMirror(rawProviders.youtube, 'youtube')
      ? (rawProviders.youtube as unknown as Record<string, unknown>)
      : null;
  const v2Dailymotion =
    rawProviders && isCompleteProviderMirror(rawProviders.dailymotion, 'dailymotion')
      ? (rawProviders.dailymotion as unknown as Record<string, unknown>)
      : null;
  const v2Telegram =
    rawProviders && isCompleteProviderMirror(rawProviders.telegram, 'telegram')
      ? (rawProviders.telegram as unknown as Record<string, unknown>)
      : null;

  // Legacy flat YouTube shape (pre-v2 docs): a complete flat mirror
  // becomes providers.youtube, and the flat fields are kept on the
  // returned object exactly as before.
  const flatComplete = isCompleteRecordingMirror(data);

  const providers: { youtube?: ProviderMirror; dailymotion?: ProviderMirror; telegram?: ProviderMirror } = {};
  let youtubeUrl: string | undefined;
  let youtubeVideoId: string | undefined;
  let flatStatus: string | undefined;
  if (v2Youtube) {
    providers.youtube = toProviderMirror(v2Youtube);
    youtubeUrl = providers.youtube.url;
    youtubeVideoId = providers.youtube.videoId;
    flatStatus = 'complete';
  } else if (flatComplete) {
    youtubeUrl = (d.youtubeUrl as string).trim();
    youtubeVideoId =
      typeof d.youtubeVideoId === 'string' && d.youtubeVideoId.trim()
        ? d.youtubeVideoId.trim()
        : undefined;
    flatStatus = 'complete';
    providers.youtube = {
      ...(youtubeVideoId ? { videoId: youtubeVideoId } : {}),
      url: youtubeUrl,
      ...(typeof d.playlistTitle === 'string' && d.playlistTitle.trim()
        ? { playlistTitle: d.playlistTitle.trim() }
        : {}),
      ...(typeof d.playlistId === 'string' && d.playlistId.trim()
        ? { playlistId: d.playlistId.trim() }
        : {}),
      status: 'complete'
    };
  }
  if (v2Dailymotion) {
    providers.dailymotion = toProviderMirror(v2Dailymotion);
  }
  if (v2Telegram) {
    providers.telegram = toProviderMirror(v2Telegram);
  }
  // TG-APP-STATUS: keep the raw Telegram status for ANY runner state,
  // not just 'complete' — the recordings page shows uploading / held /
  // failed too. A doc whose only entry is a held Telegram upload still
  // parses (the null-gate below admits it), because right now that is
  // the common case: most recordings have no complete YouTube /
  // Dailymotion mirror yet. Unknown statuses are ignored (no status).
  let telegramStatus: TelegramMirrorStatus | undefined;
  const rawTelegram =
    rawProviders && rawProviders.telegram && typeof rawProviders.telegram === 'object'
      ? (rawProviders.telegram as Record<string, unknown>)
      : null;
  if (rawTelegram) {
    const rawStatus = normStatusTok(rawTelegram.status);
    if (
      rawStatus === 'complete' ||
      rawStatus === 'uploading' ||
      rawStatus === 'held' ||
      rawStatus === 'failed' ||
      rawStatus === 'blocked' ||
      rawStatus === 'ignored'
    ) {
      telegramStatus = {
        status: rawStatus,
        ...(typeof rawTelegram.url === 'string' && rawTelegram.url.trim()
          ? { url: rawTelegram.url.trim() }
          : {}),
        ...(typeof rawTelegram.reason === 'string' && rawTelegram.reason.trim()
          ? { reason: rawTelegram.reason.trim() }
          : {})
      };
    }
  }
  // army20 #3: keep YouTube/Dailymotion status for any runner state
  // (ignored = nonstandard title, terminal; failed = terminal
  // processing failure; uploading/uploaded/processing = in flight),
  // exactly like telegramStatus above. Legacy flat status counts too.
  const parseProviderStatus = (
    raw: unknown
  ): ProviderMirrorStatus | undefined => {
    if (!raw || typeof raw !== 'object') return undefined;
    const entry = raw as Record<string, unknown>;
    const rawStatus = normStatusTok(entry.status);
    if (
      rawStatus === 'complete' ||
      rawStatus === 'uploading' ||
      rawStatus === 'uploaded' ||
      rawStatus === 'processing' ||
      rawStatus === 'failed' ||
      rawStatus === 'ignored' ||
      rawStatus === 'held' ||
      rawStatus === 'blocked'
    ) {
      return {
        status: rawStatus,
        ...(typeof entry.reason === 'string' && entry.reason.trim()
          ? { reason: entry.reason.trim() }
          : {}),
        ...(numShape(entry.processingAttempts) !== undefined &&
        numShape(entry.processingAttempts)! >= 0
          ? { processingAttempts: Math.floor(numShape(entry.processingAttempts)!) }
          : {})
      };
    }
    return undefined;
  };
  const youtubeStatus =
    parseProviderStatus(rawProviders?.youtube) ||
    (typeof d.status === 'string' && normStatusTok(d.status) !== 'complete'
      ? parseProviderStatus({ status: d.status, reason: d.reason })
      : undefined);
  const dailymotionStatus = parseProviderStatus(rawProviders?.dailymotion);

  // No provider complete -> no mirror (an 'uploaded' video may not be
  // watchable yet and may not be in its playlist, so it must never
  // replace the Grain link — same rule as the legacy shape) — UNLESS
  // the runner recorded a Telegram status: the recordings page needs
  // that state even with no complete provider.
  if (!providers.youtube && !providers.dailymotion && !providers.telegram && !telegramStatus && !youtubeStatus && !dailymotionStatus) return null;

  return {
    grainRecordingId,
    ...(youtubeVideoId ? { youtubeVideoId } : {}),
    ...(youtubeUrl ? { youtubeUrl } : {}),
    ...(typeof d.title === 'string' && d.title.trim() ? { title: d.title.trim() } : {}),
    // Round31: epoch/Firestore/Arabic starts dropped, junk/secret-shaped
    // strings passed through to portal/library readers.
    ...(normalizeRecordingStartDatetime(d.startDatetime)
      ? { startDatetime: normalizeRecordingStartDatetime(d.startDatetime) }
      : {}),
    // Team27: NaN/negative/huge durations poisoned budget + display math.
    ...(numShape(d.durationSeconds) !== undefined && numShape(d.durationSeconds)! >= 0
      ? { durationSeconds: Math.min(numShape(d.durationSeconds)!, 48 * 3600) }
      : {}),
    ...(typeof d.mediaType === 'string' && d.mediaType.trim()
      ? { mediaType: d.mediaType.trim().toLowerCase() }
      : {}),
    ...(numShape(d.part) !== undefined && Number.isInteger(numShape(d.part)) && numShape(d.part)! >= 1 && numShape(d.part)! <= 99
      ? { part: numShape(d.part)! }
      : {}),
    ...(typeof d.ownerUid === 'string' && d.ownerUid.trim()
      ? { ownerUid: d.ownerUid.trim() }
      : {}),
    ...(flatStatus ? { status: flatStatus } : {}),
    providers,
    ...(telegramStatus ? { telegramStatus } : {}),
    ...(youtubeStatus ? { youtubeStatus } : {}),
    ...(dailymotionStatus ? { dailymotionStatus } : {})
  };
}

/** True for https://www.dailymotion.com/video/<k-private-id> URLs. */
export function isDailymotionVideoUrl(rawUrl?: string | null): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const u = new URL(rawUrl.trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    const host = u.hostname.toLowerCase().replace(/\.$/, '');
    if (host !== 'dailymotion.com' && !host.endsWith('.dailymotion.com')) return false;
    return /^\/video\/k[A-Za-z0-9_-]+\/?$/.test(u.pathname);
  } catch {
    return false;
  }
}

/** True for https://t.me/c/<channel-id>/<message-id> links (private channels). */
export function isTelegramMessageLink(rawUrl?: string | null): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  // Review23 round4: channel/message ids start at 1 — t.me/c/0/0
  // counted as a complete mirror and the dead link replaced the
  // Grain fallback in parent reports.
  const m = /^https:\/\/t\.me\/c\/(\d+)\/(\d+)$/.exec(rawUrl.trim());
  return !!m && Number(m[1]) > 0 && Number(m[2]) > 0;
}

/**
 * Per-provider completeness (v2 shape): status === 'complete' AND a
 * non-empty real watch URL for that provider. 'uploaded' / 'processing'
 * / 'failed' / missing all mean "no mirror yet" for that provider.
 */
export function isCompleteProviderMirror(
  data: unknown,
  provider: 'youtube' | 'dailymotion' | 'telegram'
): data is ProviderMirror {
  if (!data || typeof data !== 'object') return false;
  const d = data as Record<string, unknown>;
  if (normStatusTok(d.status) !== 'complete') return false;
  const url = typeof d.url === 'string' ? d.url.trim() : '';
  if (!url || !/^https:\/\//i.test(url)) return false;
  if (provider === 'youtube') return isYouTubeWatchUrl(url);
  if (provider === 'telegram') return isTelegramMessageLink(url);
  return isDailymotionVideoUrl(url);
}

/** Normalises one (already completeness-checked) provider entry. */
function toProviderMirror(raw: Record<string, unknown>): ProviderMirror {
  const url = (raw.url as string).trim();
  return {
    ...(typeof raw.videoId === 'string' && raw.videoId.trim()
      ? { videoId: raw.videoId.trim() }
      : {}),
    // Team27: NaN/fractional ids are not Telegram ids.
    ...(numShape(raw.messageId) !== undefined && Number.isInteger(numShape(raw.messageId)) && numShape(raw.messageId)! > 0
      ? { messageId: numShape(raw.messageId)! }
      : {}),
    ...(numShape(raw.channelId) !== undefined && Number.isInteger(numShape(raw.channelId)) && numShape(raw.channelId)! !== 0
      ? { channelId: numShape(raw.channelId)! }
      : {}),
    url,
    ...(typeof raw.privateId === 'string' && raw.privateId.trim()
      ? { privateId: raw.privateId.trim() }
      : {}),
    ...(typeof raw.playlistTitle === 'string' && raw.playlistTitle.trim()
      ? { playlistTitle: raw.playlistTitle.trim() }
      : {}),
    ...(typeof raw.playlistId === 'string' && raw.playlistId.trim()
      ? { playlistId: raw.playlistId.trim() }
      : {}),
    ...(normStatusTok(raw.status) ? { status: normStatusTok(raw.status) } : {})
  };
}

/**
 * The complete mirror for one provider, or null. Prefers the nested v2
 * entry; for YouTube it also accepts the legacy flat shape (status ===
 * 'complete' + a real YouTube URL on the mirror itself), so hand-built
 * legacy mirrors keep working.
 */
export function getProviderMirror(
  mirror: RecordingMirror | null | undefined,
  provider: 'youtube' | 'dailymotion' | 'telegram'
): ProviderMirror | null {
  if (!mirror || typeof mirror !== 'object') return null;
  const nested = mirror.providers?.[provider];
  if (nested && isCompleteProviderMirror(nested, provider)) return nested;
  if (provider === 'youtube' && isCompleteRecordingMirror(mirror)) {
    return {
      ...(mirror.youtubeVideoId ? { videoId: mirror.youtubeVideoId } : {}),
      url: mirror.youtubeUrl as string,
      ...(typeof mirror.status === 'string' ? { status: mirror.status } : {})
    };
  }
  return null;
}

/** Complete mirror URLs per provider (only complete providers appear). */
export function getCompleteProviderUrls(
  mirror: RecordingMirror | null | undefined
): { youtube?: string; dailymotion?: string; telegram?: string } {
  const out: { youtube?: string; dailymotion?: string; telegram?: string } = {};
  const yt = getProviderMirror(mirror, 'youtube');
  if (yt) out.youtube = yt.url;
  const dm = getProviderMirror(mirror, 'dailymotion');
  if (dm) out.dailymotion = dm.url;
  const tg = getProviderMirror(mirror, 'telegram');
  if (tg) out.telegram = tg.url;
  return out;
}

/** True when ANY provider has a complete mirror for this recording. */
export function hasAnyCompleteMirror(mirror: RecordingMirror | null | undefined): boolean {
  return (
    getProviderMirror(mirror, 'youtube') !== null ||
    getProviderMirror(mirror, 'dailymotion') !== null ||
    getProviderMirror(mirror, 'telegram') !== null
  );
}

/**
 * Dailymotion geo-player embed URL for the portal (iframe):
 * https://geo.dailymotion.com/player/{playerId}.html?video={privateId}.
 * Returns '' when either part is missing/invalid — the portal then
 * falls back to the plain video link. privateId must be the k-prefixed
 * private id (the id in the Dailymotion watch URL).
 */
export function buildDailymotionEmbedUrl(
  playerId: string | null | undefined,
  privateId: string | null | undefined
): string {
  const player = typeof playerId === 'string' ? playerId.trim() : '';
  const priv = typeof privateId === 'string' ? privateId.trim() : '';
  if (!player || !/^[A-Za-z0-9_-]+$/.test(player)) return '';
  if (!priv || !/^k[A-Za-z0-9]+$/.test(priv)) return '';
  return `https://geo.dailymotion.com/player/${player}.html?video=${priv}`;
}

// Review23 round3: reserved path segments are never video ids, in
// any URL shape (round2 covered youtu.be/playlist only — the embed
// builder embedded `playlist`, and shorts/embed/clip shapes counted
// a reserved segment as a complete mirror).
const YOUTUBE_RESERVED_SEGMENTS = new Set([
  'playlist', 'watch', 'channel', 'shorts', 'live', 'embed', 'v',
  'clip', 'results', 'feed', 'gaming', 'music', 'premium', 'account',
]);

/**
 * In-app YouTube player embed URL (2026-12-09) for a complete mirror's
 * watch URL. Only real YouTube hosts with a well-formed video id
 * produce an embed; anything else returns '' and the caller falls back
 * to the external link. youtube-nocookie host, rel=0, autoplay on open
 * (the player only mounts after the teacher taps play).
 */
export function buildYoutubeEmbedUrl(rawUrl?: string | null): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  try {
    const u = new URL(rawUrl.trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
    const host = u.hostname.toLowerCase().replace(/\.$/, '');
    const isYoutuBe = host === 'youtu.be' || host.endsWith('.youtu.be');
    const isYoutube = host === 'youtube.com' || host.endsWith('.youtube.com');
    if (!isYoutuBe && !isYoutube) return '';
    let videoId = '';
    if (isYoutuBe) {
      videoId = u.pathname.split('/').filter(Boolean)[0] || '';
    } else if (u.pathname === '/watch') {
      videoId = u.searchParams.get('v') || '';
    } else {
      const parts = u.pathname.split('/').filter(Boolean);
      if (['embed', 'shorts', 'live', 'v', 'clip'].includes(parts[0] || '')) {
        videoId = parts[1] || '';
      }
    }
    if (!/^[A-Za-z0-9_-]{6,20}$/.test(videoId) || YOUTUBE_RESERVED_SEGMENTS.has(videoId)) return '';
    return `https://www.youtube-nocookie.com/embed/${videoId}?rel=0&autoplay=1`;
  } catch {
    return '';
  }
}

/**
 * True only for a YouTube VIDEO url (watch?v= / youtu.be/<id> /
 * shorts|live|embed|v/<id>, any subdomain). Team E1 2026-12-21: the
 * old host-only check counted a playlist/channel/home URL as a
 * "complete" mirror, so resolveRecordingUrlWithMirror swapped the
 * Grain link for a page that is not the recording. The id token is
 * not length-pinned (runner ids are 11 chars; short tokens in stored
 * docs still name a video slot, unlike a playlist/channel path).
 */
export function isYouTubeWatchUrl(rawUrl?: string | null): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const u = new URL(rawUrl.trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    const host = u.hostname.toLowerCase().replace(/\.$/, '');
    const isYoutuBe = host === 'youtu.be' || host.endsWith('.youtu.be');
    const isYoutube = host === 'youtube.com' || host.endsWith('.youtube.com');
    if (!isYoutuBe && !isYoutube) return false;
    const parts = u.pathname.split('/').filter(Boolean);
    let videoId = '';
    if (isYoutuBe) {
      // Review23 round2: youtu.be/playlist?list=… / youtu.be/watch?v=…
      // named a reserved segment, not a video id, and counted complete.
      videoId = YOUTUBE_RESERVED_SEGMENTS.has(parts[0] || '') ? '' : parts[0] || '';
    } else if (u.pathname === '/watch') {
      videoId = u.searchParams.get('v') || '';
    } else if (['embed', 'shorts', 'live', 'v', 'clip'].includes(parts[0] || '')) {
      videoId = parts[1] || '';
    }
    return /^[A-Za-z0-9_-]+$/.test(videoId) && !YOUTUBE_RESERVED_SEGMENTS.has(videoId);
  } catch {
    return false;
  }
}

/**
 * Narrow host check for Grain recording pages. The canonical classifier
 * is isGrainRecordingUrl in grainService (it also rejects API paths,
 * transcripts and raw files); this host-only check is just the guard
 * used when a lesson has no stored Grain URL to compare against, so a
 * non-Grain link is never swapped for a mirror.
 */
export function isGrainHostUrl(rawUrl?: string | null): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const u = new URL(rawUrl.trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    const host = u.hostname.toLowerCase().replace(/\.$/, '');
    if (host === 'api.grain.com' || host === 'api.grain.co') return false;
    return (
      host === 'grain.com' ||
      host.endsWith('.grain.com') ||
      host === 'grain.co' ||
      host.endsWith('.grain.co')
    );
  } catch {
    return false;
  }
}

/**
 * True when the URL lives on a recording host (Grain, Zoom, YouTube,
 * Loom, Vimeo, Dailymotion, Telegram). Homework short links, Drive /
 * LearningApps material links and everything else are NOT recordings —
 * a legacy polluted recordingLink holding one of those must never
 * publish or render as a lesson recording (Jungen 5C Nov 13 card,
 * 2026-12-09: Watch opened an old homework link). Same host list as
 * RECORDING_LINK_HOSTS in utils/recordingLinkUtils, plus the mirror
 * providers; kept here so the server DTO can use it too.
 */
export function isRecordingHostUrl(rawUrl?: string | null): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const u = new URL(rawUrl.trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    const host = u.hostname.toLowerCase().replace(/\.$/, '');
    if (host === 'api.grain.com' || host === 'api.grain.co') return false;
    return [
      'grain.com',
      'grain.co',
      'zoom.us',
      // Round23: zoom.com is a real Zoom host everywhere else in the
      // app (canonicalizer, platform detection) — a zoom.com/rec
      // recording was dropped here as "not a recording host".
      'zoom.com',
      'youtube.com',
      'youtu.be',
      'loom.com',
      'vimeo.com',
      'dailymotion.com',
      't.me'
    ].some((h) => host === h || host.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

/**
 * Minimal lesson shape the swap needs (structural — Lesson satisfies it).
 * recordingLink(2) live on the lesson AND on its report; grainMeta holds
 * the matched Grain recording ids (part 1: recordingId, part 2:
 * recordingIdPart2 — both are stored by the matcher, see grainService).
 */
export interface LessonRecordingLinkSource {
  recordingLink?: string | null;
  recordingLink2?: string | null;
  report?: {
    recordingLink?: string | null;
    recordingLink2?: string | null;
  } | null;
  grainMeta?: {
    recordingId?: string | null;
    recordingUrl?: string | null;
    recordingIdPart2?: string | null;
    recordingUrlPart2?: string | null;
  } | null;
  /**
   * Optional ordering fields (a full Lesson carries both): the mirror
   * loader sorts newest-first on `${date}T${time}` (N19) so a read cap
   * keeps the most recent lessons. Sources without them keep their
   * input order (they sort as the empty key, i.e. last).
   */
  date?: string | null;
  time?: string | null;
}

/**
 * Which Grain recording id backs the URL the portal/report would show
 * for this lesson — same precedence as the snapshot publisher:
 * report.recordingLink -> report.recordingLink2 -> lesson.recordingLink.
 * (lesson.recordingLink2 is never consulted by the publisher, so it is
 * not consulted here either.) Returns null when the chosen slot has no
 * stored Grain id — then no mirror can apply and the URL stays as-is.
 */
export function getLessonSnapshotRecordingGrainId(
  lesson: LessonRecordingLinkSource | null | undefined
): { grainRecordingId: string; grainRecordingUrl: string; slot: 'part1' | 'part2' } | null {
  if (!lesson) return null;
  const reportLink1 = String(lesson.report?.recordingLink || '').trim();
  const reportLink2 = String(lesson.report?.recordingLink2 || '').trim();
  const lessonLink1 = String(lesson.recordingLink || '').trim();
  if (reportLink1) {
    const id = String(lesson.grainMeta?.recordingId || '').trim();
    if (!id) return null;
    return {
      grainRecordingId: id,
      grainRecordingUrl: String(lesson.grainMeta?.recordingUrl || '').trim(),
      slot: 'part1'
    };
  }
  if (reportLink2) {
    const id = String(lesson.grainMeta?.recordingIdPart2 || '').trim();
    if (!id) return null;
    return {
      grainRecordingId: id,
      grainRecordingUrl: String(lesson.grainMeta?.recordingUrlPart2 || '').trim(),
      slot: 'part2'
    };
  }
  if (lessonLink1) {
    const id = String(lesson.grainMeta?.recordingId || '').trim();
    if (!id) return null;
    return {
      grainRecordingId: id,
      grainRecordingUrl: String(lesson.grainMeta?.recordingUrl || '').trim(),
      slot: 'part1'
    };
  }
  return null;
}

/**
 * Both recording slots of a lesson, in slot order (N5, third-pass
 * review 2026-12-07): part 1 (report.recordingLink, else the lesson's
 * own recordingLink) and — when it exists — part 2
 * (report.recordingLink2, else the matched part-2 Grain URL). A slot is
 * listed when it has a URL to show, even when its Grain id is missing
 * (then no mirror can apply and the URL stays as-is); `grainRecordingId`
 * is '' for such a slot. Part 2 is skipped when its URL duplicates the
 * part-1 URL. Unlike getLessonSnapshotRecordingGrainId (which returns
 * the single slot the old publisher picked), this is what the snapshot
 * publisher and the id collector use so the last ~20 min of a 60-min
 * Zoom lesson reaches parents with its own entry and its own mirror
 * resolution.
 */
export function getLessonSnapshotRecordingGrainIds(
  lesson: LessonRecordingLinkSource | null | undefined
): Array<{
  grainRecordingId: string;
  grainRecordingUrl: string;
  slot: 'part1' | 'part2';
  url: string;
}> {
  if (!lesson) return [];
  const out: Array<{
    grainRecordingId: string;
    grainRecordingUrl: string;
    slot: 'part1' | 'part2';
    url: string;
  }> = [];
  // Review20 army20 #2: SAME slot rule as the snapshot publisher,
  // including the grainMeta fallback for part 1 (Review12 #14 fixed
  // only the publisher, so the prefetch never fetched the part-1
  // mirror and the slot dropped whenever the Grain link was not
  // public-verified). A slot known only by its Grain id (no URL
  // anywhere) is listed too — its complete mirror is the recording.
  const grainId1 = String(lesson.grainMeta?.recordingId || '').trim();
  const grainUrl1 = String(lesson.grainMeta?.recordingUrl || '').trim();
  const rawUrl1 = String(lesson.report?.recordingLink || lesson.recordingLink || '').trim();
  const url1 =
    rawUrl1 && isRecordingHostUrl(rawUrl1) && !isZoomJoinUrl(rawUrl1)
      ? rawUrl1
      : grainUrl1 || rawUrl1;
  if (url1 || grainId1) {
    out.push({
      grainRecordingId: grainId1,
      grainRecordingUrl: grainUrl1,
      slot: 'part1',
      url: url1
    });
  }
  const grainId2 = String(lesson.grainMeta?.recordingIdPart2 || '').trim();
  const grainUrl2 = String(lesson.grainMeta?.recordingUrlPart2 || '').trim();
  const rawUrl2 = String(lesson.report?.recordingLink2 || lesson.recordingLink2 || '').trim();
  const url2 =
    rawUrl2 && isRecordingHostUrl(rawUrl2) && !isZoomJoinUrl(rawUrl2)
      ? rawUrl2
      : grainUrl2 || rawUrl2;
  if ((url2 && url2 !== url1) || (grainId2 && grainId2 !== grainId1 && !url2)) {
    out.push({
      grainRecordingId: grainId2,
      grainRecordingUrl: grainUrl2,
      slot: 'part2',
      url: url2 === url1 ? '' : url2
    });
  }
  return out;
}

/**
 * Maps a mirror_settings provider to the single-URL primary provider
 * for resolveRecordingUrlWithMirror: 'youtube' and 'both' use YouTube
 * (Server 1); only an explicit 'dailymotion' uses Dailymotion. S4
 * (sixth-pass 2026-12-07): 'both' used to map to Dailymotion, but
 * Dailymotion has been account-blocked with 403 since 2026-12-05, so
 * the single `url` pointed parents at the dead provider whenever both
 * mirrors existed. Unknown / missing values also fall back to
 * 'youtube' now (same default as DEFAULT_MIRROR_PROVIDER).
 */
export function resolveMirrorPrimaryProvider(
  provider: string | null | undefined
): 'youtube' | 'dailymotion' {
  return normStatusTok(provider) === 'dailymotion' ? 'dailymotion' : 'youtube';
}

/**
 * Pure swap: the PRIMARY provider's URL when that provider has a
 * complete mirror for this slot's Grain recording, else the OTHER
 * provider's URL when complete, else a complete Telegram mirror URL
 * (last resort — a join-gated permanent t.me/c/… link beats the Grain
 * link that dies in 30 days; the portal already surfaces the channel
 * invite via the Server 3 button), else the current URL unchanged
 * (Grain fallback). Never throws, never returns an empty string for a
 * non-empty input. Default primary is 'youtube' (mirror_settings
 * default — see DEFAULT_MIRROR_PROVIDER in mirrorSettings.ts).
 */
/** True for a Zoom meeting JOIN url (never a recording link). */
export function isZoomJoinUrl(url: string): boolean {
  // Team27: /s/ is the HOST start link (zak= host token) and /wc/ the
  // web-client join — both sat in recording fields unpublished-checked
  // and could reach parents. http shape counts too.
  // Round23: the regex knew only zoom.us with ONE subdomain label —
  // a zoom.com host-start link (zak=…) in the recording field was
  // not recognised as a join, so it never yielded to the stored
  // Grain recording and could reach parents. Parse the URL and
  // accept every Zoom host the canonicalizer accepts.
  try {
    const u = new URL(String(url || '').trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    const host = u.hostname.toLowerCase().replace(/\.$/, '');
    const isZoomHost = host === 'zoom.us' || host.endsWith('.zoom.us')
      || host === 'zoomgov.us' || host.endsWith('.zoomgov.us')
      || host === 'zoom.com' || host.endsWith('.zoom.com');
    if (!isZoomHost) return false;
    return /^\/(j|my|w|s|wc)\//i.test(u.pathname);
  } catch {
    return false;
  }
}

/** Group YouTube playlist URL from the first mirror carrying a
 * runner-written playlistId; '' when none is stored (never invented). */
export function resolveYoutubePlaylistUrl(
  mirrors: ReadonlyMap<string, RecordingMirror> | null | undefined,
  grainRecordingIds: readonly (string | null | undefined)[]
): string {
  if (!mirrors) return '';
  for (const id of grainRecordingIds || []) {
    const key = String(id || '').trim();
    if (!key) continue;
    const pid = mirrors.get(key)?.providers?.youtube?.playlistId?.trim() || '';
    if (/^[A-Za-z0-9_-]{10,64}$/.test(pid)) {
      return `https://www.youtube.com/playlist?list=${pid}`;
    }
  }
  return '';
}

/** Emoji channel lines for the parent report (Abdo 2026-12-10:
 * Telegram + YouTube in the report, with emojis). Only validated
 * t.me / youtube URLs are emitted; missing links are omitted. */
export function formatReportChannelLinks(args: {
  telegramUrl?: string | null;
  youtubeUrl?: string | null;
  lang: 'ar' | 'en' | 'de';
}): string {
  // Team27: internal whitespace/newlines injected extra report lines
  // after a valid-looking prefix; a real channel URL has none.
  const tgRaw = String(args.telegramUrl || '').trim();
  const ytRaw = String(args.youtubeUrl || '').trim();
  const tg = /\s/.test(tgRaw) ? '' : tgRaw;
  const yt = /\s/.test(ytRaw) ? '' : ytRaw;
  const lines: string[] = [];
  if (/^https:\/\/t\.me\//i.test(tg)) {
    lines.push(
      args.lang === 'en'
        ? `✈️ Telegram channel: ${tg}`
        : args.lang === 'de'
          ? `✈️ Telegram-Kanal: ${tg}`
          : `✈️ قناة التيليجرام: ${tg}`
    );
  }
  if (/^https:\/\/(www\.)?youtube\.com\//i.test(yt)) {
    lines.push(
      args.lang === 'en'
        ? `▶️ YouTube channel: ${yt}`
        : args.lang === 'de'
          ? `▶️ YouTube-Kanal: ${yt}`
          : `▶️ قناة اليوتيوب: ${yt}`
    );
  }
  return lines.length ? `\n\n${lines.join('\n')}` : '';
}

export function resolveRecordingUrlWithMirror(args: {
  currentUrl: string;
  grainRecordingUrl?: string | null;
  grainRecordingId?: string | null;
  mirrors?: ReadonlyMap<string, RecordingMirror> | null;
  primaryProvider?: 'youtube' | 'dailymotion';
}): string {
  let current = String(args.currentUrl || '').trim();
  // 2026-12-10 (Abdo: recognized Grain recording missing from the sent
  // report): an empty field — or a Zoom JOIN url sitting in the
  // recording field — must not hide the recognized Grain recording.
  // Fall back to this slot's stored Grain URL; the mirror swap below
  // then applies as usual. A teacher-typed recording link is untouched.
  const storedGrain = String(args.grainRecordingUrl || '').trim();
  if ((!current || isZoomJoinUrl(current)) && storedGrain) current = storedGrain;
  if (!current) {
    // No field value and no stored Grain URL: a complete mirror for
    // this recording id is still the recording — surface it.
    const gid = String(args.grainRecordingId || '').trim();
    const m = gid && args.mirrors ? args.mirrors.get(gid) : undefined;
    if (m) {
      const urls = getCompleteProviderUrls(m);
      return urls.youtube || urls.dailymotion || urls.telegram || '';
    }
    return '';
  }
  const grainId = String(args.grainRecordingId || '').trim();
  if (!grainId || !args.mirrors) return current;
  const mirror = args.mirrors.get(grainId);
  if (!mirror) return current;
  // N42 (third-pass review 2026-12-07): when the shown URL is one of
  // THIS mirror's own complete provider URLs, it belongs to this
  // recording — re-resolve it against the live primary instead of
  // pinning `url` to the old primary until the next teacher publish
  // (e.g. the snapshot's url is a Dailymotion link from when DM was
  // primary, and Settings now says YouTube). Anything else keeps the
  // guards below: a teacher-pasted YouTube link, or a Grain URL that
  // is not this slot's stored recording, is never swapped.
  const ownProviderUrls = new Set(Object.values(getCompleteProviderUrls(mirror)));
  if (!ownProviderUrls.has(current)) {
    // The teacher already pasted a YouTube link: keep exactly that video.
    if (isYouTubeWatchUrl(current)) return current;
    const storedGrainUrl = String(args.grainRecordingUrl || '').trim();
    if (storedGrainUrl) {
      // Only swap when the shown URL IS this slot's stored Grain recording.
      // A different Grain URL pasted into the field belongs to another
      // recording and must keep its own link.
      if (current !== storedGrainUrl) return current;
    } else if (!isGrainHostUrl(current)) {
      return current;
    }
  }
  // S4 (sixth-pass 2026-12-07): an omitted primary used to mean
  // Dailymotion; Dailymotion is account-blocked since 2026-12-05, so the
  // default is YouTube (Server 1). A Dailymotion-only complete mirror
  // still resolves via the `otherMirror` fallback below.
  const primary: 'youtube' | 'dailymotion' =
    args.primaryProvider === 'dailymotion' ? 'dailymotion' : 'youtube';
  const primaryMirror = getProviderMirror(mirror, primary);
  if (primaryMirror) return primaryMirror.url;
  const otherMirror = getProviderMirror(
    mirror,
    primary === 'youtube' ? 'dailymotion' : 'youtube'
  );
  if (otherMirror) return otherMirror.url;
  // F15: Telegram-only complete mirror is the last-resort fallback —
  // the bare t.me/c/… link only plays for a parent who joined the
  // channel, but the portal already surfaces the channel invite via
  // the Server 3 button, and a join-gated permanent link beats the
  // Grain link that dies in 30 days.
  const telegramMirror = getProviderMirror(mirror, 'telegram');
  if (telegramMirror) return telegramMirror.url;
  return current;
}

/** Grain ids for a list of lessons (up to two per lesson — part 1 +
 * part 2, N5 — deduped, capped). */
export function collectLessonGrainRecordingIds(
  lessons: readonly (LessonRecordingLinkSource | null | undefined)[],
  maxIds = 5
): string[] {
  // Team27: NaN cap never compared >=, so the read cap vanished.
  maxIds = Number.isFinite(maxIds) ? Math.max(0, Math.floor(maxIds)) : 5;
  const out: string[] = [];
  const seen = new Set<string>();
  for (const lesson of lessons || []) {
    if (out.length >= maxIds) break;
    for (const found of getLessonSnapshotRecordingGrainIds(lesson)) {
      if (out.length >= maxIds) break;
      if (!found.grainRecordingId || seen.has(found.grainRecordingId)) continue;
      seen.add(found.grainRecordingId);
      out.push(found.grainRecordingId);
    }
  }
  return out;
}

/** One-shot doc reader (injected in tests so they never touch Firestore). */
export type MirrorDocReader = (grainRecordingId: string) => Promise<unknown | null>;

/**
 * One-shot mirror lookup for a list of Grain recording ids. Returns
 * mirrors with at least one complete provider (YouTube and/or
 * Dailymotion and/or Telegram — see parseRecordingMirrorDoc), plus docs
 * that carry a Telegram upload status ('held' / 'uploading' /
 * 'failed' / 'blocked') even with no complete provider, so the
 * recordings page can show the Telegram state. Never throws and never
 * returns a partial mirror: a missing doc, a denied read, a failed
 * upload, or a Firestore error all mean "no mirror" — the caller falls
 * back to the Grain URL. NOTE: map size no longer means "has a
 * complete mirror" (a held-only Telegram doc is in the map) — use
 * hasAnyCompleteMirror per value, or hasAnyRecordingMirror.
 */
export async function loadRecordingMirrors(
  grainRecordingIds: readonly string[],
  readDoc: MirrorDocReader
): Promise<Map<string, RecordingMirror>> {
  const out = new Map<string, RecordingMirror>();
  const ids = Array.from(
    new Set((grainRecordingIds || []).map((id) => String(id || '').trim()).filter(Boolean))
  );
  if (ids.length === 0) return out;
  try {
    const results = await Promise.all(
      ids.map(async (id) => {
        try {
          return { id, mirror: parseRecordingMirrorDoc(id, await readDoc(id)) };
        } catch {
          return { id, mirror: null as RecordingMirror | null };
        }
      })
    );
    for (const { id, mirror } of results) {
      if (mirror) out.set(id, mirror);
    }
  } catch {
    // Unreachable in practice (per-doc errors are caught above) — but a
    // mirror lookup must never break a publish, a report, or a page.
    return out;
  }
  return out;
}

/**
 * Newest-first ordering key for a lesson source (`${date}T${time}` —
 * same shape as the snapshot publisher's lessonKey). N19: the loader
 * enforces newest-first itself instead of assuming the caller passed
 * the lessons in that order — a read cap must keep the most recent
 * lessons, not the oldest.
 */
function lessonNewestFirstKey(
  lesson: LessonRecordingLinkSource | null | undefined
): string {
  return `${lesson?.date || ''}T${lesson?.time || '00:00'}`;
}

/**
 * Mirror lookup for whole lessons: collects each lesson's snapshot Grain
 * ids (part 1 + part 2, N5) and reads those docs, capped at `maxReads`
 * reads. The lessons are sorted newest-first HERE (N19), so the cap
 * keeps the most recent ones even when the caller passes
 * storage-ordered (oldest-first) history.
 */
export async function loadRecordingMirrorsForLessons(
  lessons: readonly (LessonRecordingLinkSource | null | undefined)[],
  maxReads = 60,
  readDoc: MirrorDocReader
): Promise<Map<string, RecordingMirror>> {
  const newestFirst = [...(lessons || [])].sort((a, b) => {
    const ka = lessonNewestFirstKey(a);
    const kb = lessonNewestFirstKey(b);
    return ka < kb ? 1 : ka > kb ? -1 : 0;
  });
  return loadRecordingMirrors(
    collectLessonGrainRecordingIds(
      newestFirst,
      Number.isFinite(maxReads) ? Math.max(0, Math.floor(maxReads)) : 60
    ),
    readDoc
  );
}

/**
 * Per-provider status for the recordings library page, from one parsed
 * mirror (null = no mirror). 'uploaded' means that provider has a
 * complete mirror (processing done AND playlisted); anything else is
 * 'pending' — the recording is not watchable on that provider yet.
 */
export function getRecordingProviderStatus(
  mirror: RecordingMirror | null | undefined,
  provider: 'youtube' | 'dailymotion'
): {
  status: 'uploaded' | 'uploading' | 'failed' | 'ignored' | 'pending';
  url: string | null;
  reason?: string;
  processingAttempts?: number;
  /** FIX165-G (30 P3): failed but below the attempt cap — runner retries. */
  willRetry?: boolean;
} {
  const pm = getProviderMirror(mirror, provider);
  if (pm) return { status: 'uploaded', url: pm.url };
  // army20 #3: surface the runner's terminal/in-flight state instead
  // of calling everything "pending" forever.
  const raw = provider === 'youtube' ? mirror?.youtubeStatus : mirror?.dailymotionStatus;
  if (normStatusTok(raw?.status) === 'ignored') {
    return { status: 'ignored', url: null, ...(raw.reason ? { reason: raw.reason } : {}) };
  }
  if (normStatusTok(raw?.status) === 'failed') {
    return {
      status: 'failed',
      url: null,
      ...(raw.reason ? { reason: raw.reason } : {}),
      ...(typeof raw.processingAttempts === 'number'
        ? { processingAttempts: raw.processingAttempts }
        : {}),
      // Mirrors isTerminalProcessingFailure: terminal only at the cap.
      willRetry: !(typeof raw.processingAttempts === 'number' && raw.processingAttempts >= MIRROR_MAX_PROCESSING_ATTEMPTS)
    };
  }
  if (normStatusTok(raw?.status) === 'uploading' || normStatusTok(raw?.status) === 'uploaded' || normStatusTok(raw?.status) === 'processing') {
    return { status: 'uploading', url: null };
  }
  return { status: 'pending', url: null };
}

/** Per-recording YouTube status for the recordings library page. */
export function getRecordingYoutubeStatus(
  grainRecordingId: string | null | undefined,
  mirrors: ReadonlyMap<string, RecordingMirror> | null | undefined
): {
  status: 'uploaded' | 'uploading' | 'failed' | 'ignored' | 'pending';
  youtubeUrl: string | null;
  reason?: string;
  processingAttempts?: number;
  willRetry?: boolean;
} {
  const id = String(grainRecordingId || '').trim();
  const mirror = id && mirrors ? mirrors.get(id) : undefined;
  const s = getRecordingProviderStatus(mirror ?? null, 'youtube');
  return {
    status: s.status,
    youtubeUrl: s.status === 'uploaded' ? s.url : null,
    ...(s.reason ? { reason: s.reason } : {}),
    ...(typeof s.processingAttempts === 'number' ? { processingAttempts: s.processingAttempts } : {}),
    ...(s.willRetry !== undefined ? { willRetry: s.willRetry } : {})
  };
}

/** Per-recording Dailymotion status for the recordings library page. */
export function getRecordingDailymotionStatus(
  grainRecordingId: string | null | undefined,
  mirrors: ReadonlyMap<string, RecordingMirror> | null | undefined
): {
  status: 'uploaded' | 'uploading' | 'failed' | 'ignored' | 'pending';
  dailymotionUrl: string | null;
  reason?: string;
  processingAttempts?: number;
  willRetry?: boolean;
} {
  const id = String(grainRecordingId || '').trim();
  const mirror = id && mirrors ? mirrors.get(id) : undefined;
  const s = getRecordingProviderStatus(mirror ?? null, 'dailymotion');
  return {
    status: s.status,
    dailymotionUrl: s.status === 'uploaded' ? s.url : null,
    ...(s.reason ? { reason: s.reason } : {}),
    ...(typeof s.processingAttempts === 'number' ? { processingAttempts: s.processingAttempts } : {}),
    ...(s.willRetry !== undefined ? { willRetry: s.willRetry } : {})
  };
}

/** Per-recording Telegram upload status for the recordings library page.
 * The runner writes one providers.telegram entry per recording:
 * 'complete' (+ a real t.me/c link), 'uploading', 'held', 'failed',
 * 'blocked' (Telegram flood-wait — shown as held: not uploaded yet,
 * retried after the block lifts). No entry at all means the runner
 * has not seen the recording yet ('pending'). A 'complete' entry
 * whose url is not a real t.me/c link is treated as pending, never
 * as an uploaded link. */
export function getRecordingTelegramStatus(
  grainRecordingId: string | null | undefined,
  mirrors: ReadonlyMap<string, RecordingMirror> | null | undefined
): {
  status: 'uploaded' | 'uploading' | 'held' | 'failed' | 'pending' | 'ignored';
  telegramUrl: string | null;
  reason?: string;
} {
  const id = String(grainRecordingId || '').trim();
  const mirror = id && mirrors ? mirrors.get(id) : undefined;
  const tg = mirror?.telegramStatus;
  if (!tg) return { status: 'pending', telegramUrl: null };
  if (normStatusTok(tg.status) === 'complete') {
    const url = typeof tg.url === 'string' ? tg.url.trim() : '';
    if (url && isTelegramMessageLink(url)) return { status: 'uploaded', telegramUrl: url };
    return { status: 'pending', telegramUrl: null };
  }
  if (normStatusTok(tg.status) === 'uploading') return { status: 'uploading', telegramUrl: null };
  if (normStatusTok(tg.status) === 'failed') {
    return { status: 'failed', telegramUrl: null, ...(tg.reason ? { reason: tg.reason } : {}) };
  }
  if (normStatusTok(tg.status) === 'ignored') {
    return { status: 'ignored', telegramUrl: null, ...(tg.reason ? { reason: tg.reason } : {}) };
  }
  // 'held' and 'blocked' (flood-wait): not uploaded yet, retried later.
  return { status: 'held', telegramUrl: null, ...(tg.reason ? { reason: tg.reason } : {}) };
}

/** True when at least one of the ids already has a complete mirror on
 * ANY provider (YouTube, Dailymotion, or Telegram). A Telegram-only
 * doc ('held' / 'uploading' / 'failed') does NOT count — the map may
 * hold such docs since TG-APP-STATUS, so size alone is not the test.
 */
export async function hasAnyRecordingMirror(
  grainRecordingIds: readonly string[],
  readDoc: MirrorDocReader
): Promise<boolean> {
  try {
    const found = await loadRecordingMirrors(grainRecordingIds, readDoc);
    for (const mirror of found.values()) {
      if (hasAnyCompleteMirror(mirror)) return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * army20 #3: client twin of scripts/grainMirrorCommon.mjs
 * isStandardizedMirrorTitle — only "{Weekday} - {HH:mm} - {Group}"
 * (English or German weekday) may enter a mirror upload queue. The
 * library validates before writing an upload request so it never
 * promises an upload the runner will terminally ignore.
 */
export function isStandardizedMirrorTitle(title: string | null | undefined): boolean {
  const clean = String(title || '')
    .trim()
    .replace(/\s+[—–-]\s+\d{4}-\d{2}-\d{2}(\s+[—–-]\s+الجزء\s+\S+)?$/, '')
    .replace(/\s+[—–-]\s+الجزء\s+\S+$/, '')
    .trim();
  const m =
    /^(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sonntag|Montag|Dienstag|Mittwoch|Donnerstag|Freitag|Samstag)\s*-\s*(\d{1,2}):(\d{2})\s*-\s*(.+)$/i.exec(
      clean
    );
  if (!m) return false;
  const hour = Number(m[2]);
  const minute = Number(m[3]);
  const groupName = m[4].trim();
  if (hour > 23 || minute > 59 || !groupName) return false;
  // Team27 parity with grainMirrorCommon: punctuation-only or
  // control-char group segments are not real groups.
  if (!/[\p{L}\p{N}]/u.test(groupName) || /[\u0000-\u001f\u007f]/.test(groupName)) return false;
  if (/الجزء/.test(groupName) || /\(Part \d+\)\s*$/i.test(groupName) || /\d{4}-\d{2}-\d{2}|\d{2}\.\d{2}\.\d{4}/.test(groupName)) {
    return false;
  }
  return true;
}
