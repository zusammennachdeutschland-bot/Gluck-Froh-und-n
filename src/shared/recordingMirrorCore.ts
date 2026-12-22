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

// Applies [pattern, replacement] pairs in order — the loop form of a long
// .replace() chain (giant chains overflow tsc's stack; see TSC-FIX D).
const applyReplacements = (
  value: string,
  replacements: ReadonlyArray<readonly [RegExp, string | ((substring: string, ...args: any[]) => string)]>,
): string => {
  let result = value;
  for (const [pattern, replacement] of replacements) {
    result = typeof replacement === 'string'
      ? result.replace(pattern, replacement)
      : result.replace(pattern, replacement);
  }
  return result;
};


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
  // R38 parity: fullwidth/ZW/Arabic status ('Ｃｏｍｐｌｅｔｅ','مكتملة')
  // read not-complete in TS/JS/Py alike — runner re-uploaded it.
  const t = typeof v === 'string'
    ? v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase().replace(/[\s-]+/g, '_').replace(/^_+|_+$/g, '')
    : '';
  const ar: Record<string,string> = {'مكتملة':'complete','مكتمل':'complete','متجاهل':'ignored','تم_الرفع':'uploaded','فشل':'failed','محظور':'blocked','جاري_الرفع':'uploading','قيد_المعالجة':'processing','معلق':'pending'};
  return ar[t] || (t === 'canceled' ? 'cancelled' : t);
};

// Round32: mirror docs are written by three runners + the server and
// seeded/imported by hand — the `removed` tombstone arrives as
// 'true'/1/'yes' too. ===true re-uploaded a retracted recording to
// parents; Python truthy deleted a live one's artifacts on 'false'.
// Same flag semantics as grainService.isRemovedFlag (R31).
const isRemovedFlag = (v: unknown): boolean =>
  v === true || v === 1 ||
  // R38: grainService knew نعم/١/on/fullwidth, mirror readers did not.
  (typeof v === 'string' && ['true', 'yes', 'on', 'y', '1', '١', 'نعم', 'أيوه', 'ايوه']
    .includes(v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase()));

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
  // R48 parity with the runner (grainMirrorCommon/Python, R47): Arabic
  // weekday, en/em-dash separators, dot-time, seconds tail and
  // Arabic-Indic time digits are standardized there — rejecting them
  // here meant the library never queued what the runner would upload.
  const clean = applyReplacements(String(title || '').normalize('NFKC') // R50 fullwidth time
    .replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0x06f0 ? 0x06f0 : 0x0660)))
    .trim(), [
    // R121: Part#2 before generic suffix ate #2 and left Part.
    [/\s+(?:[-–—]\s*)?(?:Part|Teil)\s*#\s*\d+\s*[;,.!?…:]*$/i, ''],
    // R50 parity: Teil suffix + German-date suffix strip like runner.
    [/\s*(?:(?:[-–—]\s*)?[-–—|:·•/_*~+;,،]\s*(?:(?:Video|Recording|Session)\s+Part\s+\d+|(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)\s+part|(?:Teil|Part|Episode|Folge|Aufnahme|Recording|Sitzung|Session|Lesson|Lektion|Stunde|Video|Clip|Segment|Section|Abschnitt|Aufzeichnung|Mitschnitt|Chapter|Kapitel|Unit|Einheit|Modul|Module)\s*(?:[-_~|/+:@%&;?<>\\]?|[\^*$!•·◦●○▪▫‣⁃–—◆◇■□▲△★☆➤→►✦✧❖⬢⬣✿❀➔➜⟶➥➦➧➨➩➪➫➬➭➮➯➱➲➳➴➵➶➷➸➹➺➻➼➽➾➿➰])(?:\(|\)|\[|\]|{|}|"|,|'|«|»|‹|›|“|”|‘|’|„|؛|،)?\s*(?:\d+(?:\s*(?:of|von|\/)\s*\d+)?|I{1,3}|IV|VI{0,3}|IX|X|one|two|three|four|five|six|eins|zwei|drei|vier|fünf|fuenf|sechs)|(?:Teil|Part)\s*[\(\[\{]\s*\d+\s*[\)\]\}]|(?:Teil|Part)\s*(?:#|:|=|\.)\s*\d+|\{\s*\d+\s*\/\s*\d+\s*\}|[\(\[\{]\s*\d+\s+(?:of|von)\s+\d+\s*[\)\]\}]|[\(\[]\s*\d+\s*\/\s*\d+\s*[\)\]]|Pt\.?\s*\d+|(?:No\.?|Nr\.?|Nummer|Number|رقم)\s*(?:\d+|one|two|three|eins|zwei|drei|اثنين|اتنين|ثلاثة|تلاتة)|\d+\s*\/\s*\d+|\d+\s+(?:von|of)\s+\d+|\(\s*\d+\s*\)|\[\s*\d+\s*\]|\d+\.\s*Teil|\d+(?:st|nd|rd|th)\s+part|(?:erster|zweiter|dritter)\s+Teil|(?:الحلقة|التسجيل|الحصة|الدرس|الجلسة|المقطع|القسم|الفيديو|حلقة|تسجيل|مقطع|قسم|فيديو|جلسة|حصة|درس|محاضرة|لقاء|مقابلة|شرح|جزء|بارت)\s+\S+)|(?:[-–—]\s*)?\[\s*(?:Teil|Part)\s+\d+\s*\]|(?:[-–—]\s*)?\{\s*(?:Teil|Part)\s+\d+\s*\}|(?:[-–—]\s*)?#\s*\d+|(?:[-–—]\s*)?\(\s*Teil\s+\d+\s*\)|(?:[-–—]\s*)?[«"\']\s*(?:Teil|Part)\s+\d+\s*[»"\']|(?:[-–—]\s*)(?:Teil|Part)\s*\d+\s*[\)\]]|(?:[-–—]\s*)?\(\s*(?:Teil|Part)\s+\d+)\s*[;,.!?…:]*$/i, ''],
    // R51 Part/[Teil]
    [/\s+[—–-]\s+(?:\d{4}-\d{2}-\d{2}|\d{2}\.\d{2}\.\d{4})(\s+[—–-]\s+الجزء\s*[-:]?\s*\S+)?$/, ''],
    [/\s+[—–-]\s+الجزء\s*[-:]?\s*\S+(?:\s+من\s+\S+)?$/, ''],
    [/\s*(?:(?:[-–—]\s*)?[-–—|:·•/_*~+;,،]\s*(?:(?:Video|Recording|Session)\s+Part\s+\d+|(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)\s+part|(?:Teil|Part|Episode|Folge|Aufnahme|Recording|Sitzung|Session|Lesson|Lektion|Stunde|Video|Clip|Segment|Section|Abschnitt|Aufzeichnung|Mitschnitt|Chapter|Kapitel|Unit|Einheit|Modul|Module)\s*(?:[-_~|/+:@%&;?<>\\]?|[\^*$!•·◦●○▪▫‣⁃–—◆◇■□▲△★☆➤→►✦✧❖⬢⬣✿❀➔➜⟶➥➦➧➨➩➪➫➬➭➮➯➱➲➳➴➵➶➷➸➹➺➻➼➽➾➿➰])(?:\(|\)|\[|\]|{|}|"|,|'|«|»|‹|›|“|”|‘|’|„|؛|،)?\s*(?:\d+(?:\s*(?:of|von|\/)\s*\d+)?|I{1,3}|IV|VI{0,3}|IX|X|one|two|three|four|five|six|eins|zwei|drei|vier|fünf|fuenf|sechs)|(?:Teil|Part)\s*[\(\[\{]\s*\d+\s*[\)\]\}]|(?:Teil|Part)\s*(?:#|:|=|\.)\s*\d+|\{\s*\d+\s*\/\s*\d+\s*\}|[\(\[\{]\s*\d+\s+(?:of|von)\s+\d+\s*[\)\]\}]|[\(\[]\s*\d+\s*\/\s*\d+\s*[\)\]]|Pt\.?\s*\d+|(?:No\.?|Nr\.?|Nummer|Number|رقم)\s*(?:\d+|one|two|three|eins|zwei|drei|اثنين|اتنين|ثلاثة|تلاتة)|\d+\s*\/\s*\d+|\d+\s+(?:von|of)\s+\d+|\(\s*\d+\s*\)|\[\s*\d+\s*\]|\d+\.\s*Teil|\d+(?:st|nd|rd|th)\s+part|(?:erster|zweiter|dritter)\s+Teil|(?:الحلقة|التسجيل|الحصة|الدرس|الجلسة|المقطع|القسم|الفيديو|حلقة|تسجيل|مقطع|قسم|فيديو|جلسة|حصة|درس|محاضرة|لقاء|مقابلة|شرح|جزء|بارت)\s+\S+)|(?:[-–—]\s*)?\[\s*(?:Teil|Part)\s+\d+\s*\]|(?:[-–—]\s*)?\{\s*(?:Teil|Part)\s+\d+\s*\}|(?:[-–—]\s*)?#\s*\d+|(?:[-–—]\s*)?\(\s*Teil\s+\d+\s*\)|(?:[-–—]\s*)?[«"\']\s*(?:Teil|Part)\s+\d+\s*[»"\']|(?:[-–—]\s*)(?:Teil|Part)\s*\d+\s*[\)\]]|(?:[-–—]\s*)?\(\s*(?:Teil|Part)\s+\d+)\s*[;,.!?…:]*$/i, ''],
    // R51 Part/[Teil]
    [/\s+(?:Part|Teil)\s*➬\s*\d+\s*[;,.!?…:]*$/i, ''],
    // R77 dash-less Part➬2
    [/\s+(?:Part|Teil)\s*➭\s*\d+\s*[;,.!?…:]*$/i, ''],
    // R78 dash-less Part➭2
    [/\s+(?:Part|Teil)\s*➮\s*\d+\s*[;,.!?…:]*$/i, ''],
    // R79 dash-less Part➮2
    [/\s+(?:Part|Teil)\s*➯\s*\d+\s*[;,.!?…:]*$/i, ''],
    // R80 dash-less Part➯2
    [/\s+(?:Part|Teil)\s*➲\s*\d+\s*[;,.!?…:]*$/i, ''],
    // R81 dash-less Part➲2
    [/\s+(?:Part|Teil)\s*➳\s*\d+\s*[;,.!?…:]*$/i, ''],
    // R82 dash-less Part➳2
    [/\s+(?:Part|Teil)\s*➴\s*\d+\s*[;,.!?…:]*$/i, ''],
    // R83 dash-less Part➴2
    [/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s*➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿|(?:Part|Teil)\s*➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰|(?:Part|Teil)\s*➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰|(?:Part|Teil)\s*➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿|(?:Part|Teil)\s*➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿|(?:Part|Teil)\s*➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰|(?:Part|Teil)\s*➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿|(?:Part|Teil)\s*➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰|(?:Part|Teil)\s*➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿|(?:Part|Teil)\s*➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰|(?:Part|Teil)\s*➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰|(?:Part|Teil)\s*➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿|(?:Part|Teil)\s*➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿|(?:Part|Teil)\s*➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰|(?:Part|Teil)\s*➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿|(?:Part|Teil)\s*➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰|(?:Part|Teil)\s*➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿|(?:Part|Teil)\s*➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰|(?:Part|Teil)\s*➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰|(?:Part|Teil)\s*➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿|(?:Part|Teil)\s*➿➿➿➿➿➿➿➿➿➿➿➿➿➿➿|(?:Part|Teil)\s*➰➰➰➰➰➰➰➰➰➰➰➰➰➰➰|(?:Part|Teil)\s*➿➰➿➰➿➰➿➰➿➰➿➰➿➰➿|(?:Part|Teil)\s*➰➿➰➿➰➿➰➿➰➿➰➿➰➿➰|(?:Part|Teil)\s*➿➿➿➿➿➿➿➿➿➿➿➿➿➿|(?:Part|Teil)\s*➰➰➰➰➰➰➰➰➰➰➰➰➰➰|(?:Part|Teil)\s*➿➰➿➰➿➰➿➰➿➰➿➰➿➰|(?:Part|Teil)\s*➰➿➰➿➰➿➰➿➰➿➰➿➰➿|(?:Part|Teil)\s*➿➿➿➿➿➿➿➿➿➿➿➿➿|(?:Part|Teil)\s*➰➰➰➰➰➰➰➰➰➰➰➰➰|(?:Part|Teil)\s*➿➰➿➰➿➰➿➰➿➰➿➰➿|(?:Part|Teil)\s*➰➿➰➿➰➿➰➿➰➿➰➿➰|(?:Part|Teil)\s*➿➿➿➿➿➿➿➿➿➿➿➿|(?:Part|Teil)\s*➰➰➰➰➰➰➰➰➰➰➰➰|(?:Part|Teil)\s*➿➰➿➰➿➰➿➰➿➰➿➰|(?:Part|Teil)\s*➰➿➰➿➰➿➰➿➰➿➰➿|(?:Part|Teil)\s*➿➿➿➿➿➿➿➿➿➿➿|(?:Part|Teil)\s*➰➰➰➰➰➰➰➰➰➰➰|(?:Part|Teil)\s*➿➰➿➰➿➰➿➰➿➰➿|(?:Part|Teil)\s*➰➿➰➿➰➿➰➿➰➿➰|(?:Part|Teil)\s*➿➿➿➿➿➿➿➿➿➿|(?:Part|Teil)\s*➰➰➰➰➰➰➰➰➰➰|(?:Part|Teil)\s*➿➰➿➰➿➰➿➰➿➰|(?:Part|Teil)\s*➰➿➰➿➰➿➰➿➰➿|(?:Part|Teil)\s*➿➿➿➿➿➿➿➿➿|(?:Part|Teil)\s*➰➰➰➰➰➰➰➰➰|(?:Part|Teil)\s*➿➰➿➰➿➰➿➰➿|(?:Part|Teil)\s*➰➿➰➿➰➿➰➿➰|(?:Part|Teil)\s*➿➿➿➿➿➿➿➿|(?:Part|Teil)\s*➰➰➰➰➰➰➰➰|(?:Part|Teil)\s*➿➰➿➰➿➰➿➰|(?:Part|Teil)\s*➰➿➰➿➰➿➰➿|(?:Part|Teil)\s*➿➿➿➿➿➿➿|(?:Part|Teil)\s*➰➰➰➰➰➰➰|(?:Part|Teil)\s*➿➰➿➰➿➰➿|(?:Part|Teil)\s*➰➿➰➿➰➿➰|(?:Part|Teil)\s*➿➿➿➿➿➿|(?:Part|Teil)\s*➰➰➰➰➰➰|(?:Part|Teil)\s*➿➰➿➰➿➰|(?:Part|Teil)\s*➰➿➰➿➰➿|(?:Part|Teil)\s*➿➿➿➿➿|(?:Part|Teil)\s*➰➰➰➰➰|(?:Part|Teil)\s*➿➰➿➰➿|(?:Part|Teil)\s*➰➿➰➿➰|(?:Part|Teil)\s*➿➿➿➿|(?:Part|Teil)\s*➰➰➰➰|(?:Part|Teil)\s*➿➰➿➰|(?:Part|Teil)\s*➰➿➰➿|(?:Part|Teil)\s*➿➿➿|(?:Part|Teil)\s*➰➰➰|(?:Part|Teil)\s*➿➰➿|(?:Part|Teil)\s*➰➿➰|(?:Part|Teil)\s*➿➿|(?:Part|Teil)\s*➰➰|(?:Part|Teil)\s*➰➿|(?:Part|Teil)\s*➿➰|(?:Part|Teil)\s*[➵➶➷➸➹➺➻➼➽➾➿➰])\s*\d+\s*[;,.!?…:]*$/i, ''],
    // R97 Part➰➿2 // R96 Part➿➰2 // R92 dash-less Part➽2; R91 Part➼2; R90 Part➻2; R89 Part➺2; R88 ➹; R84/R85/R86/R87 ➵➶➷➸
    // R118: Part/Teil + any run of ➿/➰ (×22 and beyond);
    // '(Part-2)' has no loop arrow and stays terminal.
    [/\s+(?:[-–—]\s*)?(?:Part|Teil)\s*[➿➰]+\s*\d+\s*[;,.!?…:]*$/i, ''],
    // R119: Part➿×23 itself passes (generic); dash-before-digit
    // and ➔-run kin polluted the runner group.
    [/\s+(?:[-–—]\s*)?(?:Part|Teil)\s*(?:[➿➰]+\s*[-–—]|➔+\s*[-–—]?)\s*\d+\s*[;,.!?…:]*$/i, ''],
    // R120: any arrow-glyph run and bare space/dash Part-2/Part 2
    // suffix polluted the group; '(Part-2)' stays terminal.
    [/\s+(?:[-–—]\s*)?(?:Part|Teil)\s*(?:[➜➤➢➣➥➦➧➨➩➪➫➬➭➮➯➱➲➳➴➵➶➷➸➹➺➻➼➽➾➔➿➰→►▶➡]+\s*[-–—]?|[-–—]|\s)\s*\d+\s*[;,.!?…:]*$/i, ''],
    // R121: bare Part_2/Part:2/Part.2/Part/2/Part#2, Part (2)/
    // Part [2], {Part 2} polluted the group; {Part-2}/جزء-2
    // stay terminal like [Part-2]/الجزء-2 (standardized only).
    [/\s+(?:[-–—]\s*)?(?:Part|Teil)\s*(?:[_:./#]|\s*[\(\[]\s*)\s*\d+\s*[\)\]]?\s*[;,.!?…:]*$/i, ''],
    [/\s+\{(?:Part|Teil)\s+\d+\}\s*[;,.!?…:]*$/i, ''],
    // R122: bare Part+2/Part~2/Part=2/Part@2/Part%2/Part&2/
    // Part*2/Part|2/Part\2/Part;2/Part,2/Part<2>/Part{2}/
    // Part−2/Part·2/Part•2 and glued Part2 polluted the group;
    // bracketed-whole (Part+2)/[Part+2]/{Part+2}/جزء+2 stay
    // terminal like (Part-2) at 20:20 (standardized only).
    [/\s+(?:[-–—]\s*)?(?:Part|Teil)\s*(?:[+~=@%&*|\\;،,<>−·•^$?!'\"`…]|\.{3}|\s*[\{<]\s*)\s*\d+\s*[\}>]?\s*[;,.!?…:]*$/i, ''],
    // R124 bare Part…2
    [/\s+(?:[-–—]\s*)?(?:Part|Teil)\d+\s*[;,.!?…:]*$/i, ''],
    // R123: bare Part^2/Part$2/Part?2/Part!2/Part'2/Part"2/
    // Part`2 (separator class above) and جزء ٢/جزء ثاني/جزء2
    // polluted the group; (Part^2)/[Part^2]/جزء^2 stay terminal.
    [/\s+(?:[-–—]\s*)?جزء\s*(?:\d+|أول|الأول|الاول|الأولى|ثان|ثاني|الثاني|ثالث|الثالث|رابع|خامس|سادس|سابع|ثامن|تاسع|عاشر|أخير|أخيرة|آخر|أخر|نهائي|نهائية|ختامي|ختامية|حادي عشر|حادية عشرة|ثاني عشر|ثانية عشرة|الحادي عشر|الثاني عشر)\s*[;,.!?…:]*$/, ''],
    // R124 جزء أخير/سادس…عاشر, R126 جزء ثان/الأول/نهائي/ختامي
    // R126: bare Part 2 of 2/Teil 2 von 2/Part two/Teil zwei/
    // Part final/last/Teil letzter polluted the group;
    // (Part;2) terminal (standardized only).
    [/\s+(?:[-–—]\s*)?(?:Part\s+\d+\s+of\s+\d+|Teil\s+\d+\s+von\s+\d+)\s*[;,.!?…:]*$/i, ''],
    // R127: bare Part first/Teil erster, Part 2/2, Part II/
    // Teil II polluted the group; {جزء:2} terminal.
    [/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:first|erster|II|III|IV|V)|(?:Part|Teil)\s+\d+\s*\/\s*\d+)\s*[;,.!?…:]*$/i, ''],
    // R128: bare Part third/fourth, Teil dritter/vierter,
    // جزء 2/2 and الجزء <digit> polluted the group;
    // [جزء،2] terminal (standardized only).
    [/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|zweiter|dritter|vierter|fünfter|sechster|siebter|achter|neunter|zehnter)|جزء\s+\d+\s*\/\s*\d+|الجزء\s+\d+)\s*[;,.!?…:]*$/i, ''],
    // R129: bare الجزء الثاني/الثالث/الأخير, جزء 2 من 2,
    // Part II/II and جزء/الجزء II polluted the group;
    // [جزء+2] terminal (standardized only).
    [/\s+(?:[-–—]\s*)?(?:الجزء\s+(?:الأول|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر|الأخير|النهائي)|جزء\s+\d+\s+من\s+\d+|(?:Part|Teil)\s+(?:II|III|IV|V)\s*\/\s*(?:II|III|IV|V)|(?:جزء|الجزء)\s+(?:II|III|IV|V))\s*[;,.!?…:]*$/i, ''],
    // R130: bare Part VI..X, Part/Teil III of/von III, جزء
    // الثالث من الثالث, Part third of third, Part No./number,
    // جزء/الجزء رقم, Part 1st/2nd/3rd, جزء تاني/تالت, الجزء
    // التاني/التالت/الختامي polluted the group; [جزء+2] terminal.
    [/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:VI|VII|VIII|IX|X)|(?:Part|Teil)\s+(?:II|III|IV|V|VI|VII|VIII|IX|X)\s+(?:of|von)\s+(?:II|III|IV|V|VI|VII|VIII|IX|X)|جزء\s+(?:الثاني|الثالث|الرابع|الخامس)\s+من\s+(?:الثاني|الثالث|الرابع|الخامس)|Part\s+(?:second|third|fourth|fifth)\s+of\s+(?:second|third|fourth|fifth)|(?:Part|Teil)\s+(?:No\.?|number|Nummer)\s+\d+|(?:جزء|الجزء)\s+رقم\s+\d+|Part\s+\d+(?:st|nd|rd|th)|جزء\s+(?:تاني|تالت)|الجزء\s+(?:التاني|التالت|الختامي))\s*[;,.!?…:]*$/i, ''],
    // R131: bare Part/Teil XI..XX, Part XI of XI, الجزء
    // الحادي عشر kin, Part eleventh/twelfth, Teil
    // elfter/zwölfter, جزء/الجزء تامن, جزء السادس من
    // السادس kin, Part sixth of sixth kin; [جزء+2] terminal.
    [/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:XI|XII|XIII|XIV|XV|XVI|XVII|XVIII|XIX|XX)|(?:Part|Teil)\s+(?:XI|XII|XIII|XIV|XV|XVI)\s+(?:of|von)\s+(?:XI|XII|XIII|XIV|XV|XVI)|الجزء\s+(?:الحادي|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع)\s+عشر|(?:Part|Teil)\s+(?:eleventh|twelfth|elfter|zwölfter)|جزء\s+تامن|الجزء\s+التامن|جزء\s+(?:السادس|السابع|الثامن|التاسع|العاشر)\s+من\s+(?:السادس|السابع|الثامن|التاسع|العاشر)|Part\s+(?:sixth|seventh|eighth|ninth|tenth)\s+of\s+(?:sixth|seventh|eighth|ninth|tenth))\s*[;,.!?…:]*$/i, ''],
    // R132: bare Part/Teil XXI..XXX, Part XXI of XXI,
    // الجزء الحادي والعشرون kin, Part twenty-first kin,
    // Teil einundzwanzigster kin, جزء واحد وعشرين;
    // [جزء+2] terminal.
    [/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:XXI|XXII|XXIII|XXIV|XXV|XXX)|(?:Part|Teil)\s+(?:XXI|XXII|XXIII)\s+(?:of|von)\s+(?:XXI|XXII|XXIII)|الجزء\s+(?:الحادي|الثاني|الثالث|الرابع|الخامس|الواحد)\s+والعشر(?:ون|ين)|Part\s+(?:twenty-first|twenty-second|twenty-third)|Teil\s+(?:einundzwanzigster|zweiundzwanzigster|dreiundzwanzigster)|جزء\s+واحد\s+وعشرين|جزء\s+(?:الحادي|الثاني|الثالث)\s+والعشرين\s+من\s+(?:الحادي|الثاني|الثالث)\s+والعشرين|Part\s+(?:twenty-first|twenty-second)\s+of\s+(?:twenty-first|twenty-second))\s*[;,.!?…:]*$/i, ''],
    // R133: bare Part/Teil XXVI..XXIX/XXXI..XXXV/XL, Part XXXI
    // of XXXI, الجزء السادس والعشرون kin, الجزء الحادي والثلاثون
    // kin, Part twenty-sixth/thirty-first kin, Teil
    // sechsundzwanzigster/einunddreißigster kin, جزء واحد
    // وثلاثين; [جزء+2] terminal.
    [/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:XXVI|XXVII|XXVIII|XXIX|XXXI|XXXII|XXXIII|XXXIV|XXXV|XL)|(?:Part|Teil)\s+(?:XXXI|XXXII|XXXIII)\s+(?:of|von)\s+(?:XXXI|XXXII|XXXIII)|الجزء\s+(?:السادس|السابع|الثامن|التاسع)\s+والعشر(?:ون|ين)|الجزء\s+(?:الحادي|الثاني|الثالث|الرابع|الخامس|الواحد)\s+والثلاث(?:ون|ين)|Part\s+(?:twenty-sixth|twenty-seventh|twenty-eighth|twenty-ninth|thirty-first|thirty-second|thirty-third)|Teil\s+(?:sechsundzwanzigster|siebenundzwanzigster|achtundzwanzigster|neunundzwanzigster|einunddreißigster|zweiunddreißigster|dreiunddreißigster)|جزء\s+واحد\s+وثلاثين|جزء\s+(?:الحادي|الثاني|الثالث)\s+والثلاثين\s+من\s+(?:الحادي|الثاني|الثالث)\s+والثلاثين|Part\s+(?:thirty-first|thirty-second|thirty-third)\s+of\s+(?:thirty-first|thirty-second|thirty-third))\s*[;,.!?…:]*$/i, ''],
    // R134: bare Part/Teil XXXVI..XXXIX/XLI..XLV/L, Part XXXVI
    // of XXXVI, الجزء السادس والثلاثون kin, الجزء الحادي
    // والأربعون kin, Part thirty-sixth/forty-first kin, Teil
    // sechsunddreißigster/einundvierzigster kin, جزء ستة
    // وثلاثين; [جزء+2] terminal.
    [/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:XXXVI|XXXVII|XXXVIII|XXXIX|XLI|XLII|XLIII|XLIV|XLV|L)|(?:Part|Teil)\s+(?:XXXVI|XXXVII|XXXVIII)\s+(?:of|von)\s+(?:XXXVI|XXXVII|XXXVIII)|الجزء\s+(?:السادس|السابع|الثامن|التاسع)\s+والثلاث(?:ون|ين)|الجزء\s+(?:الحادي|الثاني)\s+والأربع(?:ون|ين)|Part\s+(?:thirty-sixth|thirty-seventh|thirty-eighth|thirty-ninth|forty-first)|Teil\s+(?:sechsunddreißigster|siebenunddreißigster|achtunddreißigster|neununddreißigster|einundvierzigster)|جزء\s+(?:ستة|سبعة)\s+وثلاثين|جزء\s+(?:السادس|السابع)\s+والثلاثين\s+من\s+(?:السادس|السابع)\s+والثلاثين|Part\s+(?:thirty-sixth|thirty-seventh)\s+of\s+(?:thirty-sixth|thirty-seventh))\s*[;,.!?…:]*$/i, ''],
    // R135: bare Part/Teil XLVI..XLIX/LI/LII, Part XLVI of XLVI,
    // الجزء الثالث والأربعون kin, Part forty-sixth/fifty-first
    // kin, Teil sechsundvierzigster/einundfünfzigster kin, جزء
    // ثلاثة وأربعين; [جزء+2] terminal.
    [/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:XLVI|XLVII|XLVIII|XLIX|LI|LII)|(?:Part|Teil)\s+(?:XLVI|XLVII|XLVIII)\s+(?:of|von)\s+(?:XLVI|XLVII|XLVIII)|الجزء\s+(?:الثالث|الرابع|الخامس|السادس)\s+والأربع(?:ون|ين)|Part\s+(?:forty-sixth|forty-seventh|forty-eighth|forty-ninth|fifty-first|fifty-second)|Teil\s+(?:sechsundvierzigster|siebenundvierzigster|achtundvierzigster|neunundvierzigster|einundfünfzigster|zweiundfünfzigster)|جزء\s+(?:ثلاثة|أربعة)\s+وأربعين|جزء\s+(?:الثالث|الرابع)\s+والأربعين\s+من\s+(?:الثالث|الرابع)\s+والأربعين|Part\s+(?:forty-sixth|forty-seventh)\s+of\s+(?:forty-sixth|forty-seventh))\s*[;,.!?…:]*$/i, ''],
    // R137: bare Part/Teil LXI..LXX, Part LXI of LXI, الجزء
    // الثالث والخمسون kin, الجزء الستون kin, Part
    // sixty-first/seventieth kin, Teil einundsechzigster/
    // siebzigster kin, جزء تسعة وأربعين..ستين; [جزء+2] terminal.
    [/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:LXI|LXII|LXIII|LXIV|LXV|LXVI|LXVII|LXVIII|LXIX|LXX)|(?:Part|Teil)\s+(?:LXI|LXII|LXIII)\s+(?:of|von)\s+(?:LXI|LXII|LXIII)|الجزء\s+(?:(?:الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع)\s+والخمس(?:ون|ين)|الست(?:ون|ين)|(?:الحادي|الثاني|الثالث)\s+والست(?:ون|ين))|Part\s+(?:sixty-first|sixty-second|sixty-third|sixty-fourth|sixty-fifth|sixty-sixth|sixty-seventh|sixty-eighth|sixty-ninth|seventieth)|Teil\s+(?:einundsechzigster|zweiundsechzigster|dreiundsechzigster|vierundsechzigster|fünfundsechzigster|sechsundsechzigster|siebenundsechzigster|achtundsechzigster|neunundsechzigster|siebzigster)|جزء\s+(?:(?:تسعة|عشرة)\s+وأربعين|خمسين|(?:واحد|اتنين|تلاتة|أربعة|خمسة|ستة|سبعة|تمانية|تسعة)\s+وخمسين|ستين)|جزء\s+(?:الثالث|الرابع)\s+والخمسين\s+من\s+(?:الثالث|الرابع)\s+والخمسين|Part\s+(?:sixty-first|sixty-second)\s+of\s+(?:sixty-first|sixty-second))\s*[;,.!?…:]*$/i, ''],
    // R139: bare Part/Teil LXXXI..XC, Part LXXXI of LXXXI,
    // الجزء الرابع والسبعون kin, الجزء الثمانون kin, Part
    // eighty-first/ninetieth kin, Teil einundachtzigster/
    // neunzigster kin, جزء اتنين وسبعين..ثمانين;
    // [جزء+2] terminal.
    [/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:LXXXI|LXXXII|LXXXIII|LXXXIV|LXXXV|LXXXVI|LXXXVII|LXXXVIII|LXXXIX|XC)|(?:Part|Teil)\s+(?:LXXXI|LXXXII|LXXXIII)\s+(?:of|von)\s+(?:LXXXI|LXXXII|LXXXIII)|الجزء\s+(?:(?:الرابع|الخامس|السادس|السابع|الثامن|التاسع)\s+والسبع(?:ون|ين)|الثمان(?:ون|ين)|(?:الحادي|الثاني|الثالث)\s+والثمان(?:ون|ين))|Part\s+(?:eighty-first|eighty-second|eighty-third|eighty-fourth|eighty-fifth|eighty-sixth|eighty-seventh|eighty-eighth|eighty-ninth|ninetieth)|Teil\s+(?:einundachtzigster|zweiundachtzigster|dreiundachtzigster|vierundachtzigster|fünfundachtzigster|sechsundachtzigster|siebenundachtzigster|achtundachtzigster|neunundachtzigster|neunzigster)|جزء\s+(?:(?:اتنين|تلاتة|أربعة|خمسة|ستة|سبعة|تمانية|تسعة)\s+وسبعين|ثمانين|واحد\s+وثمانين)|جزء\s+(?:الرابع|الخامس)\s+والسبعين\s+من\s+(?:الرابع|الخامس)\s+والسبعين|Part\s+(?:eighty-first|eighty-second)\s+of\s+(?:eighty-first|eighty-second))\s*[;,.!?…:]*$/i, ''],
    // R140: bare Part/Teil XCI..C, Part XCI of XCI,
    // الجزء الرابع والثمانون kin, الجزء التسعون kin, Part
    // ninety-first/hundredth kin, Teil einundneunzigster/
    // hundertster kin, جزء اتنين وتمانين..تسعين;
    // [جزء+2] terminal.
    [/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:XCI|XCII|XCIII|XCIV|XCV|XCVI|XCVII|XCVIII|XCIX|C)|(?:Part|Teil)\s+(?:XCI|XCII|XCIII)\s+(?:of|von)\s+(?:XCI|XCII|XCIII)|الجزء\s+(?:(?:الرابع|الخامس|السادس|السابع|الثامن|التاسع)\s+والثمان(?:ون|ين)|التسع(?:ون|ين)|(?:الحادي|الثاني|الثالث)\s+والتسع(?:ون|ين))|Part\s+(?:ninety-first|ninety-second|ninety-third|ninety-fourth|ninety-fifth|ninety-sixth|ninety-seventh|ninety-eighth|ninety-ninth|hundredth)|Teil\s+(?:einundneunzigster|zweiundneunzigster|dreiundneunzigster|vierundneunzigster|fünfundneunzigster|sechsundneunzigster|siebenundneunzigster|achtundneunzigster|neunundneunzigster|hundertster)|جزء\s+(?:(?:اتنين|تلاتة|أربعة|خمسة|ستة|سبعة|تمانية|تسعة)\s+وتمانين|تسعين|واحد\s+وتسعين)|جزء\s+(?:الرابع|الخامس)\s+والثمانين\s+من\s+(?:الرابع|الخامس)\s+والثمانين|Part\s+(?:ninety-first|ninety-second)\s+of\s+(?:ninety-first|ninety-second))\s*[;,.!?…:]*$/i, ''],
    // R141: bare Part/Teil CI..CX, Part CI of CI,
    // الجزء الرابع والتسعون kin, الجزء المائة kin, Part
    // hundred-first/hundred-tenth kin, Teil einhunderterster/
    // einhundertzehnter kin, جزء اتنين وتسعين..مية;
    // [جزء+2] terminal.
    [/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CI|CII|CIII|CIV|CV|CVI|CVII|CVIII|CIX|CX)|(?:Part|Teil)\s+(?:CI|CII|CIII)\s+(?:of|von)\s+(?:CI|CII|CIII)|الجزء\s+(?:(?:الرابع|الخامس|السادس|السابع|الثامن|التاسع)\s+والتسع(?:ون|ين)|المائة|(?:الحادي|الثاني|الثالث)\s+والمائة)|Part\s+(?:hundred-first|hundred-second|hundred-third|hundred-fourth|hundred-fifth|hundred-sixth|hundred-seventh|hundred-eighth|hundred-ninth|hundred-tenth)|Teil\s+(?:einhunderterster|einhundertzweiter|einhundertdritter|einhundertvierter|einhundertfünfter|einhundertsechster|einhundertsiebter|einhundertachter|einhundertneunter|einhundertzehnter)|جزء\s+(?:(?:اتنين|تلاتة|أربعة|خمسة|ستة|سبعة|تمانية|تسعة)\s+وتسعين|مية|(?:واحد|اتنين|تلاتة)\s+ومية)|جزء\s+(?:الرابع|الخامس)\s+والتسعين\s+من\s+(?:الرابع|الخامس)\s+والتسعين|Part\s+(?:hundred-first|hundred-second)\s+of\s+(?:hundred-first|hundred-second))\s*[;,.!?…:]*$/i, ''],
    // R142: bare Part/Teil CXI..CXX, Part CXI of CXI,
    // الجزء الرابع والمائة kin, الجزء الثالث عشر والمائة kin,
    // Part hundred-eleventh/hundred-twentieth kin, Teil
    // einhundertelfter/einhundertzwanzigster kin, جزء أربعة..
    // تلتاشر ومية; [جزء+2] terminal.
    [/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CXI|CXII|CXIII|CXIV|CXV|CXVI|CXVII|CXVIII|CXIX|CXX)|(?:Part|Teil)\s+(?:CXI|CXII|CXIII)\s+(?:of|von)\s+(?:CXI|CXII|CXIII)|الجزء\s+(?:(?:الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر)\s+والمائة|(?:الحادي|الثاني|الثالث)\s+عشر\s+والمائة)|Part\s+(?:hundred-eleventh|hundred-twelfth|hundred-thirteenth|hundred-fourteenth|hundred-fifteenth|hundred-sixteenth|hundred-seventeenth|hundred-eighteenth|hundred-nineteenth|hundred-twentieth)|Teil\s+(?:einhundertelfter|einhundertzwölfter|einhundertdreizehnter|einhundertvierzehnter|einhundertfünfzehnter|einhundertsechzehnter|einhundertsiebzehnter|einhundertachtzehnter|einhundertneunzehnter|einhundertzwanzigster)|جزء\s+(?:(?:أربعة|خمسة|ستة|سبعة|تمانية|تسعة|عشرة|حداشر|اتناشر|تلتاشر)\s+ومية)|جزء\s+(?:الرابع|الخامس)\s+والمائة\s+من\s+(?:الرابع|الخامس)\s+والمائة|Part\s+(?:hundred-eleventh|hundred-twelfth)\s+of\s+(?:hundred-eleventh|hundred-twelfth))\s*[;,.!?…:]*$/i, ''],
    // R164: bare Part/Teil CCCXXXI..CCCXL, Part CCCXXXI of CCCXXXI,
    // الجزء الحادي والثلاثون والثلاثمائة kin, Part three-hundred-thirty-first
    // kin, Teil dreihunderteinunddreißigster kin, جزء واحد وتلاتين وتلتمية
    // kin; [جزء+2] terminal.
    [/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CCCXXXVIII|CCCXXXIII|CCCXXXVII|CCCXXXII|CCCXXXIV|CCCXXXVI|CCCXXXIX|CCCXXXI|CCCXXXV|CCCXL)|(?:Part|Teil)\s+(?:CCCXXXI|CCCXXXII|CCCXXXIII)\s+(?:of|von)\s+(?:CCCXXXI|CCCXXXII|CCCXXXIII)|الجزء\s+(?:(?:الحادي والثلاثون|الثاني والثلاثون|الثالث والثلاثون|الرابع والثلاثون|الخامس والثلاثون|السادس والثلاثون|السابع والثلاثون|الثامن والثلاثون|التاسع والثلاثون|الأربعون)\s+والثلاثمائة)|Part\s+(?:three-hundred-(?:thirty-first|thirty-second|thirty-third|thirty-fourth|thirty-fifth|thirty-sixth|thirty-seventh|thirty-eighth|thirty-ninth|fortieth))|Teil\s+(?:dreihundert(?:einunddreißigster|zweiunddreißigster|dreiunddreißigster|vierunddreißigster|fünfunddreißigster|sechsunddreißigster|siebenunddreißigster|achtunddreißigster|neununddreißigster|vierzigster))|جزء\s+(?:(?:واحد وتلاتين|اتنين وتلاتين|تلاتة وتلاتين|أربعة وتلاتين|خمسة وتلاتين|ستة وتلاتين|سبعة وتلاتين|تمانية وتلاتين|تسعة وتلاتين|أربعين)\s+وتلتمية)|جزء\s+(?:الحادي والثلاثون|الثاني والثلاثون)\s+والثلاثمائة\s+من\s+(?:الحادي والثلاثون|الثاني والثلاثون)\s+والثلاثمائة|Part\s+(?:three-hundred-thirty-first|three-hundred-thirty-second)\s+of\s+(?:three-hundred-thirty-first|three-hundred-thirty-second))\s*[;,.!?…:]*$/i, ''],
    // R163: bare Part/Teil CCCXXI..CCCXXX, Part CCCXXI of CCCXXI,
    // الجزء الحادي والعشرون والثلاثمائة kin, Part three-hundred-twenty-first
    // kin, Teil dreihunderteinundzwanzigster kin, جزء واحد وعشرين وتلتمية
    // kin; [جزء+2] terminal.
    [/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CCCXXVIII|CCCXXIII|CCCXXVII|CCCXXII|CCCXXIV|CCCXXVI|CCCXXIX|CCCXXI|CCCXXV|CCCXXX)|(?:Part|Teil)\s+(?:CCCXXI|CCCXXII|CCCXXIII)\s+(?:of|von)\s+(?:CCCXXI|CCCXXII|CCCXXIII)|الجزء\s+(?:(?:الحادي والعشرون|الثاني والعشرون|الثالث والعشرون|الرابع والعشرون|الخامس والعشرون|السادس والعشرون|السابع والعشرون|الثامن والعشرون|التاسع والعشرون|الثلاثون)\s+والثلاثمائة)|Part\s+(?:three-hundred-(?:twenty-first|twenty-second|twenty-third|twenty-fourth|twenty-fifth|twenty-sixth|twenty-seventh|twenty-eighth|twenty-ninth|thirtieth))|Teil\s+(?:dreihundert(?:einundzwanzigster|zweiundzwanzigster|dreiundzwanzigster|vierundzwanzigster|fünfundzwanzigster|sechsundzwanzigster|siebenundzwanzigster|achtundzwanzigster|neunundzwanzigster|dreißigster))|جزء\s+(?:(?:واحد وعشرين|اتنين وعشرين|تلاتة وعشرين|أربعة وعشرين|خمسة وعشرين|ستة وعشرين|سبعة وعشرين|تمانية وعشرين|تسعة وعشرين|تلاتين)\s+وتلتمية)|جزء\s+(?:الحادي والعشرون|الثاني والعشرون)\s+والثلاثمائة\s+من\s+(?:الحادي والعشرون|الثاني والعشرون)\s+والثلاثمائة|Part\s+(?:three-hundred-twenty-first|three-hundred-twenty-second)\s+of\s+(?:three-hundred-twenty-first|three-hundred-twenty-second))\s*[;,.!?…:]*$/i, ''],
    // R162: bare Part/Teil CCCXI..CCCXX, Part CCCXI of CCCXI,
    // الجزء الحادي عشر والثلاثمائة kin, Part three-hundred-eleventh
    // kin, Teil dreihundertelfter kin, جزء حداشر وتلتمية
    // kin; [جزء+2] terminal.
    [/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CCCXVIII|CCCXIII|CCCXVII|CCCXII|CCCXIV|CCCXVI|CCCXIX|CCCXI|CCCXV|CCCXX)|(?:Part|Teil)\s+(?:CCCXI|CCCXII|CCCXIII)\s+(?:of|von)\s+(?:CCCXI|CCCXII|CCCXIII)|الجزء\s+(?:(?:الحادي عشر|الثاني عشر|الثالث عشر|الرابع عشر|الخامس عشر|السادس عشر|السابع عشر|الثامن عشر|التاسع عشر|العشرون)\s+والثلاثمائة)|Part\s+(?:three-hundred-(?:eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth|eighteenth|nineteenth|twentieth))|Teil\s+(?:dreihundert(?:elfter|zwölfter|dreizehnter|vierzehnter|fünfzehnter|sechzehnter|siebzehnter|achtzehnter|neunzehnter|zwanzigster))|جزء\s+(?:(?:حداشر|اتناشر|تلتاشر|أربعتاشر|خمستاشر|ستاشر|سبعتاشر|تمنتاشر|تسعتاشر|عشرين)\s+وتلتمية)|جزء\s+(?:الحادي عشر|الثاني عشر)\s+والثلاثمائة\s+من\s+(?:الحادي عشر|الثاني عشر)\s+والثلاثمائة|Part\s+(?:three-hundred-eleventh|three-hundred-twelfth)\s+of\s+(?:three-hundred-eleventh|three-hundred-twelfth))\s*[;,.!?…:]*$/i, ''],
    // R161: bare Part/Teil CCCI..CCCX, Part CCCI of CCCI,
    // الجزء الحادي والثلاثمائة kin, Part three-hundred-first
    // kin, Teil dreihunderterster kin, جزء واحد وتلتمية
    // kin; [جزء+2] terminal.
    [/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CCCVIII|CCCIII|CCCVII|CCCII|CCCIV|CCCVI|CCCIX|CCCI|CCCV|CCCX)|(?:Part|Teil)\s+(?:CCCI|CCCII|CCCIII)\s+(?:of|von)\s+(?:CCCI|CCCII|CCCIII)|الجزء\s+(?:(?:الحادي|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر)\s+والثلاثمائة)|Part\s+(?:three-hundred-(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth))|Teil\s+(?:dreihundert(?:erster|zweiter|dritter|vierter|fünfter|sechster|siebter|achter|neunter|zehnter))|جزء\s+(?:(?:واحد|اتنين|تلاتة|أربعة|خمسة|ستة|سبعة|تمانية|تسعة|عشرة)\s+وتلتمية)|جزء\s+(?:الحادي|الثاني)\s+والثلاثمائة\s+من\s+(?:الحادي|الثاني)\s+والثلاثمائة|Part\s+(?:three-hundred-first|three-hundred-second)\s+of\s+(?:three-hundred-first|three-hundred-second))\s*[;,.!?…:]*$/i, ''],
    // R160: bare Part/Teil CCXCI..CCC, Part CCXCI of CCXCI,
    // الجزء الحادي والتسعون والمائتان kin, الجزء الثلاثمائة
    // kin, Part two-hundred-ninety-first/three-hundredth kin,
    // Teil zweihunderteinundneunzigster/dreihundertster
    // kin, جزء واحد وتسعين وميتين..تلتمية; [جزء+2] terminal.
    [/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CCXCVIII|CCXCIII|CCXCVII|CCXCII|CCXCIV|CCXCVI|CCXCIX|CCXCI|CCXCV|CCC)|(?:Part|Teil)\s+(?:CCXCI|CCXCII|CCXCIII)\s+(?:of|von)\s+(?:CCXCI|CCXCII|CCXCIII)|الجزء\s+(?:(?:الحادي والتسعون|الثاني والتسعون|الثالث والتسعون|الرابع والتسعون|الخامس والتسعون|السادس والتسعون|السابع والتسعون|الثامن والتسعون|التاسع والتسعون)\s+والمائتان)|الجزء\s+الثلاثمائة|Part\s+(?:two-hundred-(?:ninety-first|ninety-second|ninety-third|ninety-fourth|ninety-fifth|ninety-sixth|ninety-seventh|ninety-eighth|ninety-ninth))|Part\s+three-hundredth|Teil\s+(?:zweihundert(?:einundneunzigster|zweiundneunzigster|dreiundneunzigster|vierundneunzigster|fünfundneunzigster|sechsundneunzigster|siebenundneunzigster|achtundneunzigster|neunundneunzigster))|Teil\s+dreihundertster|جزء\s+(?:(?:واحد وتسعين|اتنين وتسعين|تلاتة وتسعين|أربعة وتسعين|خمسة وتسعين|ستة وتسعين|سبعة وتسعين|تمانية وتسعين|تسعة وتسعين)\s+وميتين)|جزء\s+تلتمية|جزء\s+(?:الحادي والتسعون|الثاني والتسعون)\s+والمائتان\s+من\s+(?:الحادي والتسعون|الثاني والتسعون)\s+والمائتان|Part\s+(?:two-hundred-ninety-first|two-hundred-ninety-second)\s+of\s+(?:two-hundred-ninety-first|two-hundred-ninety-second))\s*[;,.!?…:]*$/i, ''],
    // R159: bare Part/Teil CCLXXXI..CCXC, Part CCLXXXI of CCLXXXI,
    // الجزء الحادي والثمانون والمائتان kin, الجزء التسعون والمائتان
    // kin, Part two-hundred-eighty-first/ninetieth kin,
    // Teil zweihunderteinundachtzigster/zweihundertneunzigster
    // kin, جزء واحد وتمانين وميتين..تسعين وميتين; [جزء+2] terminal.
    [/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CCLXXXVIII|CCLXXXIII|CCLXXXVII|CCLXXXII|CCLXXXIV|CCLXXXVI|CCLXXXIX|CCLXXXI|CCLXXXV|CCXC)|(?:Part|Teil)\s+(?:CCLXXXI|CCLXXXII|CCLXXXIII)\s+(?:of|von)\s+(?:CCLXXXI|CCLXXXII|CCLXXXIII)|الجزء\s+(?:(?:الحادي والثمانون|الثاني والثمانون|الثالث والثمانون|الرابع والثمانون|الخامس والثمانون|السادس والثمانون|السابع والثمانون|الثامن والثمانون|التاسع والثمانون|التسعون)\s+والمائتان)|Part\s+(?:two-hundred-(?:eighty-first|eighty-second|eighty-third|eighty-fourth|eighty-fifth|eighty-sixth|eighty-seventh|eighty-eighth|eighty-ninth|ninetieth))|Teil\s+(?:zweihundert(?:einundachtzigster|zweiundachtzigster|dreiundachtzigster|vierundachtzigster|fünfundachtzigster|sechsundachtzigster|siebenundachtzigster|achtundachtzigster|neunundachtzigster|neunzigster))|جزء\s+(?:(?:واحد وتمانين|اتنين وتمانين|تلاتة وتمانين|أربعة وتمانين|خمسة وتمانين|ستة وتمانين|سبعة وتمانين|تمانية وتمانين|تسعة وتمانين|تسعين)\s+وميتين)|جزء\s+(?:الحادي والثمانون|الثاني والثمانون)\s+والمائتان\s+من\s+(?:الحادي والثمانون|الثاني والثمانون)\s+والمائتان|Part\s+(?:two-hundred-eighty-first|two-hundred-eighty-second)\s+of\s+(?:two-hundred-eighty-first|two-hundred-eighty-second))\s*[;,.!?…:]*$/i, ''],
    // R158: bare Part/Teil CCLXXI..CCLXXX, Part CCLXXI of CCLXXI,
    // الجزء الحادي والسبعون والمائتان kin, الجزء الثمانون والمائتان
    // kin, Part two-hundred-seventy-first/eightieth kin,
    // Teil zweihunderteinundsiebzigster/zweihundertachtzigster
    // kin, جزء واحد وسبعين وميتين..تمانين وميتين; [جزء+2] terminal.
    [/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CCLXXVIII|CCLXXIII|CCLXXVII|CCLXXII|CCLXXIV|CCLXXVI|CCLXXIX|CCLXXI|CCLXXV|CCLXXX)|(?:Part|Teil)\s+(?:CCLXXI|CCLXXII|CCLXXIII)\s+(?:of|von)\s+(?:CCLXXI|CCLXXII|CCLXXIII)|الجزء\s+(?:(?:الحادي والسبعون|الثاني والسبعون|الثالث والسبعون|الرابع والسبعون|الخامس والسبعون|السادس والسبعون|السابع والسبعون|الثامن والسبعون|التاسع والسبعون|الثمانون)\s+والمائتان)|Part\s+(?:two-hundred-(?:seventy-first|seventy-second|seventy-third|seventy-fourth|seventy-fifth|seventy-sixth|seventy-seventh|seventy-eighth|seventy-ninth|eightieth))|Teil\s+(?:zweihundert(?:einundsiebzigster|zweiundsiebzigster|dreiundsiebzigster|vierundsiebzigster|fünfundsiebzigster|sechsundsiebzigster|siebenundsiebzigster|achtundsiebzigster|neunundsiebzigster|achtzigster))|جزء\s+(?:(?:واحد وسبعين|اتنين وسبعين|تلاتة وسبعين|أربعة وسبعين|خمسة وسبعين|ستة وسبعين|سبعة وسبعين|تمانية وسبعين|تسعة وسبعين|تمانين)\s+وميتين)|جزء\s+(?:الحادي والسبعون|الثاني والسبعون)\s+والمائتان\s+من\s+(?:الحادي والسبعون|الثاني والسبعون)\s+والمائتان|Part\s+(?:two-hundred-seventy-first|two-hundred-seventy-second)\s+of\s+(?:two-hundred-seventy-first|two-hundred-seventy-second))\s*[;,.!?…:]*$/i, ''],
    // R157: bare Part/Teil CCLXI..CCLXX, Part CCLXI of CCLXI,
    // الجزء الحادي والستون والمائتان kin, الجزء السبعون والمائتان
    // kin, Part two-hundred-sixty-first/seventieth kin,
    // Teil zweihunderteinundsechzigster/zweihundertsiebzigster
    // kin, جزء واحد وستين وميتين..سبعين وميتين; [جزء+2] terminal.
    [/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CCLXVIII|CCLXIII|CCLXVII|CCLXII|CCLXIV|CCLXVI|CCLXIX|CCLXI|CCLXV|CCLXX)|(?:Part|Teil)\s+(?:CCLXI|CCLXII|CCLXIII)\s+(?:of|von)\s+(?:CCLXI|CCLXII|CCLXIII)|الجزء\s+(?:(?:الحادي والستون|الثاني والستون|الثالث والستون|الرابع والستون|الخامس والستون|السادس والستون|السابع والستون|الثامن والستون|التاسع والستون|السبعون)\s+والمائتان)|Part\s+(?:two-hundred-(?:sixty-first|sixty-second|sixty-third|sixty-fourth|sixty-fifth|sixty-sixth|sixty-seventh|sixty-eighth|sixty-ninth|seventieth))|Teil\s+(?:zweihundert(?:einundsechzigster|zweiundsechzigster|dreiundsechzigster|vierundsechzigster|fünfundsechzigster|sechsundsechzigster|siebenundsechzigster|achtundsechzigster|neunundsechzigster|siebzigster))|جزء\s+(?:(?:واحد وستين|اتنين وستين|تلاتة وستين|أربعة وستين|خمسة وستين|ستة وستين|سبعة وستين|تمانية وستين|تسعة وستين|سبعين)\s+وميتين)|جزء\s+(?:الحادي والستون|الثاني والستون)\s+والمائتان\s+من\s+(?:الحادي والستون|الثاني والستون)\s+والمائتان|Part\s+(?:two-hundred-sixty-first|two-hundred-sixty-second)\s+of\s+(?:two-hundred-sixty-first|two-hundred-sixty-second))\s*[;,.!?…:]*$/i, ''],
    // R156: bare Part/Teil CCLI..CCLX, Part CCLI of CCLI,
    // الجزء الحادي والخمسون والمائتان kin, الجزء الستون والمائتان
    // kin, Part two-hundred-fifty-first/sixtieth kin,
    // Teil zweihunderteinundfünfzigster/zweihundertsechzigster
    // kin, جزء واحد وخمسين وميتين..ستين وميتين; [جزء+2] terminal.
    [/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CCLVIII|CCLIII|CCLVII|CCLII|CCLIV|CCLVI|CCLIX|CCLI|CCLV|CCLX)|(?:Part|Teil)\s+(?:CCLI|CCLII|CCLIII)\s+(?:of|von)\s+(?:CCLI|CCLII|CCLIII)|الجزء\s+(?:(?:الحادي والخمسون|الثاني والخمسون|الثالث والخمسون|الرابع والخمسون|الخامس والخمسون|السادس والخمسون|السابع والخمسون|الثامن والخمسون|التاسع والخمسون|الستون)\s+والمائتان)|Part\s+(?:two-hundred-(?:fifty-first|fifty-second|fifty-third|fifty-fourth|fifty-fifth|fifty-sixth|fifty-seventh|fifty-eighth|fifty-ninth|sixtieth))|Teil\s+(?:zweihundert(?:einundfünfzigster|zweiundfünfzigster|dreiundfünfzigster|vierundfünfzigster|fünfundfünfzigster|sechsundfünfzigster|siebenundfünfzigster|achtundfünfzigster|neunundfünfzigster|sechzigster))|جزء\s+(?:(?:واحد وخمسين|اتنين وخمسين|تلاتة وخمسين|أربعة وخمسين|خمسة وخمسين|ستة وخمسين|سبعة وخمسين|تمانية وخمسين|تسعة وخمسين|ستين)\s+وميتين)|جزء\s+(?:الحادي والخمسون|الثاني والخمسون)\s+والمائتان\s+من\s+(?:الحادي والخمسون|الثاني والخمسون)\s+والمائتان|Part\s+(?:two-hundred-fifty-first|two-hundred-fifty-second)\s+of\s+(?:two-hundred-fifty-first|two-hundred-fifty-second))\s*[;,.!?…:]*$/i, ''],
    // R155: bare Part/Teil CCXLI..CCL, Part CCXLI of CCXLI,
    // الجزء الحادي والأربعون والمائتان kin, الجزء الخمسون والمائتان
    // kin, Part two-hundred-forty-first/fiftieth kin,
    // Teil zweihunderteinundvierzigster/zweihundertfünfzigster
    // kin, جزء واحد وأربعين وميتين..خمسين وميتين; [جزء+2] terminal.
    [/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CCXLVIII|CCXLIII|CCXLVII|CCXLII|CCXLIV|CCXLVI|CCXLIX|CCXLI|CCXLV|CCL)|(?:Part|Teil)\s+(?:CCXLI|CCXLII|CCXLIII)\s+(?:of|von)\s+(?:CCXLI|CCXLII|CCXLIII)|الجزء\s+(?:(?:الحادي والأربعون|الثاني والأربعون|الثالث والأربعون|الرابع والأربعون|الخامس والأربعون|السادس والأربعون|السابع والأربعون|الثامن والأربعون|التاسع والأربعون|الخمسون)\s+والمائتان)|Part\s+(?:two-hundred-(?:forty-first|forty-second|forty-third|forty-fourth|forty-fifth|forty-sixth|forty-seventh|forty-eighth|forty-ninth|fiftieth))|Teil\s+(?:zweihundert(?:einundvierzigster|zweiundvierzigster|dreiundvierzigster|vierundvierzigster|fünfundvierzigster|sechsundvierzigster|siebenundvierzigster|achtundvierzigster|neunundvierzigster|fünfzigster))|جزء\s+(?:(?:واحد وأربعين|اتنين وأربعين|تلاتة وأربعين|أربعة وأربعين|خمسة وأربعين|ستة وأربعين|سبعة وأربعين|تمانية وأربعين|تسعة وأربعين|خمسين)\s+وميتين)|جزء\s+(?:الحادي والأربعون|الثاني والأربعون)\s+والمائتان\s+من\s+(?:الحادي والأربعون|الثاني والأربعون)\s+والمائتان|Part\s+(?:two-hundred-forty-first|two-hundred-forty-second)\s+of\s+(?:two-hundred-forty-first|two-hundred-forty-second))\s*[;,.!?…:]*$/i, ''],
    // R154: bare Part/Teil CCXXXI..CCXL, Part CCXXXI of CCXXXI,
    // الجزء الحادي والثلاثون والمائتان kin, الجزء الأربعون والمائتان
    // kin, Part two-hundred-thirty-first/fortieth kin,
    // Teil zweihunderteinunddreißigster/zweihundertvierzigster
    // kin, جزء واحد وتلاتين وميتين..أربعين وميتين; [جزء+2] terminal.
    [/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CCXXXVIII|CCXXXIII|CCXXXVII|CCXXXII|CCXXXIV|CCXXXVI|CCXXXIX|CCXXXI|CCXXXV|CCXL)|(?:Part|Teil)\s+(?:CCXXXI|CCXXXII|CCXXXIII)\s+(?:of|von)\s+(?:CCXXXI|CCXXXII|CCXXXIII)|الجزء\s+(?:(?:الحادي والثلاثون|الثاني والثلاثون|الثالث والثلاثون|الرابع والثلاثون|الخامس والثلاثون|السادس والثلاثون|السابع والثلاثون|الثامن والثلاثون|التاسع والثلاثون|الأربعون)\s+والمائتان)|Part\s+(?:two-hundred-(?:thirty-first|thirty-second|thirty-third|thirty-fourth|thirty-fifth|thirty-sixth|thirty-seventh|thirty-eighth|thirty-ninth|fortieth))|Teil\s+(?:zweihundert(?:einunddreißigster|zweiunddreißigster|dreiunddreißigster|vierunddreißigster|fünfunddreißigster|sechsunddreißigster|siebenunddreißigster|achtunddreißigster|neununddreißigster|vierzigster))|جزء\s+(?:(?:واحد وتلاتين|اتنين وتلاتين|تلاتة وتلاتين|أربعة وتلاتين|خمسة وتلاتين|ستة وتلاتين|سبعة وتلاتين|تمانية وتلاتين|تسعة وتلاتين|أربعين)\s+وميتين)|جزء\s+(?:الحادي والثلاثون|الثاني والثلاثون)\s+والمائتان\s+من\s+(?:الحادي والثلاثون|الثاني والثلاثون)\s+والمائتان|Part\s+(?:two-hundred-thirty-first|two-hundred-thirty-second)\s+of\s+(?:two-hundred-thirty-first|two-hundred-thirty-second))\s*[;,.!?…:]*$/i, ''],
    // R153: bare Part/Teil CCXXI..CCXXX, Part CCXXI of CCXXI,
    // الجزء الحادي والعشرون والمائتان kin, الجزء الثلاثون والمائتان
    // kin, Part two-hundred-twenty-first/thirtieth kin,
    // Teil zweihunderteinundzwanzigster/zweihundertdreißigster
    // kin, جزء واحد وعشرين وميتين..تلاتين وميتين; [جزء+2] terminal.
    [/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CCXXVIII|CCXXIII|CCXXVII|CCXXII|CCXXIV|CCXXVI|CCXXIX|CCXXI|CCXXV|CCXXX)|(?:Part|Teil)\s+(?:CCXXI|CCXXII|CCXXIII)\s+(?:of|von)\s+(?:CCXXI|CCXXII|CCXXIII)|الجزء\s+(?:(?:الحادي والعشرون|الثاني والعشرون|الثالث والعشرون|الرابع والعشرون|الخامس والعشرون|السادس والعشرون|السابع والعشرون|الثامن والعشرون|التاسع والعشرون|الثلاثون)\s+والمائتان)|Part\s+(?:two-hundred-(?:twenty-first|twenty-second|twenty-third|twenty-fourth|twenty-fifth|twenty-sixth|twenty-seventh|twenty-eighth|twenty-ninth|thirtieth))|Teil\s+(?:zweihundert(?:einundzwanzigster|zweiundzwanzigster|dreiundzwanzigster|vierundzwanzigster|fünfundzwanzigster|sechsundzwanzigster|siebenundzwanzigster|achtundzwanzigster|neunundzwanzigster|dreißigster))|جزء\s+(?:(?:واحد وعشرين|اتنين وعشرين|تلاتة وعشرين|أربعة وعشرين|خمسة وعشرين|ستة وعشرين|سبعة وعشرين|تمانية وعشرين|تسعة وعشرين|تلاتين)\s+وميتين)|جزء\s+(?:الحادي والعشرون|الثاني والعشرون)\s+والمائتان\s+من\s+(?:الحادي والعشرون|الثاني والعشرون)\s+والمائتان|Part\s+(?:two-hundred-twenty-first|two-hundred-twenty-second)\s+of\s+(?:two-hundred-twenty-first|two-hundred-twenty-second))\s*[;,.!?…:]*$/i, ''],
    // R152: bare Part/Teil CCXI..CCXX, Part CCXI of CCXI,
    // الجزء الحادي عشر والمائتان kin, الجزء العشرون والمائتان
    // kin, Part two-hundred-eleventh/twentieth kin,
    // Teil zweihundertelfter/zweihundertzwanzigster
    // kin, جزء حداشر وميتين..عشرين وميتين; [جزء+2] terminal.
    [/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CCXI|CCXII|CCXIII|CCXIV|CCXV|CCXVI|CCXVII|CCXVIII|CCXIX|CCXX)|(?:Part|Teil)\s+(?:CCXI|CCXII|CCXIII)\s+(?:of|von)\s+(?:CCXI|CCXII|CCXIII)|الجزء\s+(?:(?:الحادي عشر|الثاني عشر|الثالث عشر|الرابع عشر|الخامس عشر|السادس عشر|السابع عشر|الثامن عشر|التاسع عشر|العشرون)\s+والمائتان)|Part\s+(?:two-hundred-(?:eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth|eighteenth|nineteenth|twentieth))|Teil\s+(?:zweihundert(?:elfter|zwölfter|dreizehnter|vierzehnter|fünfzehnter|sechzehnter|siebzehnter|achtzehnter|neunzehnter|zwanzigster))|جزء\s+(?:(?:حداشر|اتناشر|تلتاشر|أربعتاشر|خمستاشر|ستاشر|سبعتاشر|تمنتاشر|تسعتاشر|عشرين)\s+وميتين)|جزء\s+(?:الحادي عشر|الثاني عشر)\s+والمائتان\s+من\s+(?:الحادي عشر|الثاني عشر)\s+والمائتان|Part\s+(?:two-hundred-eleventh|two-hundred-twelfth)\s+of\s+(?:two-hundred-eleventh|two-hundred-twelfth))\s*[;,.!?…:]*$/i, ''],
    // R151: bare Part/Teil CCI..CCX, Part CCI of CCI,
    // الجزء الحادي والمائتان kin, الجزء العاشر والمائتان
    // kin, Part two-hundred-first/tenth kin,
    // Teil zweihunderterster/zweihundertzehnter
    // kin, جزء واحد وميتين..عشرة وميتين; [جزء+2] terminal.
    [/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CCI|CCII|CCIII|CCIV|CCV|CCVI|CCVII|CCVIII|CCIX|CCX)|(?:Part|Teil)\s+(?:CCI|CCII|CCIII)\s+(?:of|von)\s+(?:CCI|CCII|CCIII)|الجزء\s+(?:(?:الحادي|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر)\s+والمائتان)|Part\s+(?:two-hundred-(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth))|Teil\s+(?:zweihundert(?:erster|zweiter|dritter|vierter|fünfter|sechster|siebter|achter|neunter|zehnter))|جزء\s+(?:(?:واحد|اتنين|تلاتة|أربعة|خمسة|ستة|سبعة|تمانية|تسعة|عشرة)\s+وميتين)|جزء\s+(?:الحادي|الثاني)\s+والمائتان\s+من\s+(?:الحادي|الثاني)\s+والمائتان|Part\s+(?:two-hundred-first|two-hundred-second)\s+of\s+(?:two-hundred-first|two-hundred-second))\s*[;,.!?…:]*$/i, ''],
    // R150: bare Part/Teil CXCI..CC, Part CXCI of CXCI,
    // الجزء الحادي والتسعون والمائة kin, الجزء المائتان
    // kin, Part hundred-ninety-first/two-hundredth kin,
    // Teil einhunderteinundneunzigster/zweihundertster
    // kin, جزء واحد وتسعين..ميتين; [جزء+2] terminal.
    [/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CXCI|CXCII|CXCIII|CXCIV|CXCV|CXCVI|CXCVII|CXCVIII|CXCIX|CC)|(?:Part|Teil)\s+(?:CXCI|CXCII|CXCIII)\s+(?:of|von)\s+(?:CXCI|CXCII|CXCIII)|الجزء\s+(?:(?:الحادي|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع)\s+والتسعون\s+والمائة|المائتان)|Part\s+(?:hundred-ninety-(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)|two-hundredth)|Teil\s+(?:einhundert(?:einund|zweiund|dreiund|vierund|fünfund|sechsund|siebenund|achtund|neunund)neunzigster|zweihundertster)|جزء\s+(?:(?:واحد\s+وتسعين|اتنين\s+وتسعين|تلاتة\s+وتسعين|أربعة\s+وتسعين|خمسة\s+وتسعين|ستة\s+وتسعين|سبعة\s+وتسعين|تمانية\s+وتسعين|تسعة\s+وتسعين)\s+ومية|ميتين)|جزء\s+(?:الحادي|الثاني)\s+والتسعون\s+والمائة\s+من\s+(?:الحادي|الثاني)\s+والتسعون\s+والمائة|Part\s+(?:hundred-ninety-first|hundred-ninety-second)\s+of\s+(?:hundred-ninety-first|hundred-ninety-second))\s*[;,.!?…:]*$/i, ''],
    // R149: bare Part/Teil CLXXXI..CXC, Part CLXXXI of CLXXXI,
    // الجزء الحادي والثمانون والمائة kin, الجزء التسعون
    // والمائة kin, Part hundred-eighty-first/
    // hundred-ninetieth kin, Teil einhunderteinundachtzigster/
    // einhundertneunzigster kin, جزء واحد وتمانين..تسعين
    // ومية; [جزء+2] terminal.
    [/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CLXXXI|CLXXXII|CLXXXIII|CLXXXIV|CLXXXV|CLXXXVI|CLXXXVII|CLXXXVIII|CLXXXIX|CXC)|(?:Part|Teil)\s+(?:CLXXXI|CLXXXII|CLXXXIII)\s+(?:of|von)\s+(?:CLXXXI|CLXXXII|CLXXXIII)|الجزء\s+(?:(?:الحادي|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع)\s+والثمانون\s+والمائة|التسعون\s+والمائة)|Part\s+(?:hundred-eighty-(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)|hundred-ninetieth)|Teil\s+(?:einhundert(?:einund|zweiund|dreiund|vierund|fünfund|sechsund|siebenund|achtund|neunund)achtzigster|einhundertneunzigster)|جزء\s+(?:(?:واحد\s+وتمانين|اتنين\s+وتمانين|تلاتة\s+وتمانين|أربعة\s+وتمانين|خمسة\s+وتمانين|ستة\s+وتمانين|سبعة\s+وتمانين|تمانية\s+وتمانين|تسعة\s+وتمانين|تسعين)\s+ومية)|جزء\s+(?:الحادي|الثاني)\s+والثمانون\s+والمائة\s+من\s+(?:الحادي|الثاني)\s+والثمانون\s+والمائة|Part\s+(?:hundred-eighty-first|hundred-eighty-second)\s+of\s+(?:hundred-eighty-first|hundred-eighty-second))\s*[;,.!?…:]*$/i, ''],
    // R148: bare Part/Teil CLXXI..CLXXX, Part CLXXI of CLXXI,
    // الجزء الحادي والسبعون والمائة kin, الجزء الثمانون
    // والمائة kin, Part hundred-seventy-first/
    // hundred-eightieth kin, Teil einhunderteinundsiebzigster/
    // einhundertachtzigster kin, جزء واحد وسبعين..ثمانين
    // ومية; [جزء+2] terminal.
    [/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CLXXI|CLXXII|CLXXIII|CLXXIV|CLXXV|CLXXVI|CLXXVII|CLXXVIII|CLXXIX|CLXXX)|(?:Part|Teil)\s+(?:CLXXI|CLXXII|CLXXIII)\s+(?:of|von)\s+(?:CLXXI|CLXXII|CLXXIII)|الجزء\s+(?:(?:الحادي|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع)\s+والسبعون\s+والمائة|الثمانون\s+والمائة)|Part\s+(?:hundred-seventy-(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)|hundred-eightieth)|Teil\s+(?:einhundert(?:einund|zweiund|dreiund|vierund|fünfund|sechsund|siebenund|achtund|neunund)siebzigster|einhundertachtzigster)|جزء\s+(?:(?:واحد\s+وسبعين|اتنين\s+وسبعين|تلاتة\s+وسبعين|أربعة\s+وسبعين|خمسة\s+وسبعين|ستة\s+وسبعين|سبعة\s+وسبعين|تمانية\s+وسبعين|تسعة\s+وسبعين|ثمانين)\s+ومية)|جزء\s+(?:الحادي|الثاني)\s+والسبعون\s+والمائة\s+من\s+(?:الحادي|الثاني)\s+والسبعون\s+والمائة|Part\s+(?:hundred-seventy-first|hundred-seventy-second)\s+of\s+(?:hundred-seventy-first|hundred-seventy-second))\s*[;,.!?…:]*$/i, ''],
    // R147: bare Part/Teil CLXI..CLXX, Part CLXI of CLXI,
    // الجزء الحادي والستون والمائة kin, الجزء السبعون
    // والمائة kin, Part hundred-sixty-first/
    // hundred-seventieth kin, Teil einhunderteinundsechzigster/
    // einhundertsiebzigster kin, جزء واحد وستين..سبعين
    // ومية; [جزء+2] terminal.
    [/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CLXI|CLXII|CLXIII|CLXIV|CLXV|CLXVI|CLXVII|CLXVIII|CLXIX|CLXX)|(?:Part|Teil)\s+(?:CLXI|CLXII|CLXIII)\s+(?:of|von)\s+(?:CLXI|CLXII|CLXIII)|الجزء\s+(?:(?:الحادي|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع)\s+والستون\s+والمائة|السبعون\s+والمائة)|Part\s+(?:hundred-sixty-(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)|hundred-seventieth)|Teil\s+(?:einhundert(?:einund|zweiund|dreiund|vierund|fünfund|sechsund|siebenund|achtund|neunund)sechzigster|einhundertsiebzigster)|جزء\s+(?:(?:واحد\s+وستين|اتنين\s+وستين|تلاتة\s+وستين|أربعة\s+وستين|خمسة\s+وستين|ستة\s+وستين|سبعة\s+وستين|تمانية\s+وستين|تسعة\s+وستين|سبعين)\s+ومية)|جزء\s+(?:الحادي|الثاني)\s+والستون\s+والمائة\s+من\s+(?:الحادي|الثاني)\s+والستون\s+والمائة|Part\s+(?:hundred-sixty-first|hundred-sixty-second)\s+of\s+(?:hundred-sixty-first|hundred-sixty-second))\s*[;,.!?…:]*$/i, ''],
    // R146: bare Part/Teil CLI..CLX, Part CLI of CLI,
    // الجزء الحادي والخمسون والمائة kin, الجزء الستون
    // والمائة kin, Part hundred-fifty-first/
    // hundred-sixtieth kin, Teil einhunderteinundfünfzigster/
    // einhundertsechzigster kin, جزء واحد وخمسين..ستين
    // ومية; [جزء+2] terminal.
    [/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CLI|CLII|CLIII|CLIV|CLV|CLVI|CLVII|CLVIII|CLIX|CLX)|(?:Part|Teil)\s+(?:CLI|CLII|CLIII)\s+(?:of|von)\s+(?:CLI|CLII|CLIII)|الجزء\s+(?:(?:الحادي|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع)\s+والخمسون\s+والمائة|الستون\s+والمائة)|Part\s+(?:hundred-fifty-(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)|hundred-sixtieth)|Teil\s+(?:einhundert(?:einund|zweiund|dreiund|vierund|fünfund|sechsund|siebenund|achtund|neunund)fünfzigster|einhundertsechzigster)|جزء\s+(?:(?:واحد\s+وخمسين|اتنين\s+وخمسين|تلاتة\s+وخمسين|أربعة\s+وخمسين|خمسة\s+وخمسين|ستة\s+وخمسين|سبعة\s+وخمسين|تمانية\s+وخمسين|تسعة\s+وخمسين|ستين)\s+ومية)|جزء\s+(?:الحادي|الثاني)\s+والخمسون\s+والمائة\s+من\s+(?:الحادي|الثاني)\s+والخمسون\s+والمائة|Part\s+(?:hundred-fifty-first|hundred-fifty-second)\s+of\s+(?:hundred-fifty-first|hundred-fifty-second))\s*[;,.!?…:]*$/i, ''],
    // R145: bare Part/Teil CXLI..CL, Part CXLI of CXLI,
    // الجزء الحادي والأربعون والمائة kin, الجزء الخمسون
    // والمائة kin, Part hundred-forty-first/
    // hundred-fiftieth kin, Teil einhunderteinundvierzigster/
    // einhundertfünfzigster kin, جزء واحد وأربعين..خمسين
    // ومية; [جزء+2] terminal.
    [/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CXLI|CXLII|CXLIII|CXLIV|CXLV|CXLVI|CXLVII|CXLVIII|CXLIX|CL)|(?:Part|Teil)\s+(?:CXLI|CXLII|CXLIII)\s+(?:of|von)\s+(?:CXLI|CXLII|CXLIII)|الجزء\s+(?:(?:الحادي|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع)\s+والأربعون\s+والمائة|الخمسون\s+والمائة)|Part\s+(?:hundred-forty-(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)|hundred-fiftieth)|Teil\s+(?:einhundert(?:einund|zweiund|dreiund|vierund|fünfund|sechsund|siebenund|achtund|neunund)vierzigster|einhundertfünfzigster)|جزء\s+(?:(?:واحد\s+وأربعين|اتنين\s+وأربعين|تلاتة\s+وأربعين|أربعة\s+وأربعين|خمسة\s+وأربعين|ستة\s+وأربعين|سبعة\s+وأربعين|تمانية\s+وأربعين|تسعة\s+وأربعين|خمسين)\s+ومية)|جزء\s+(?:الحادي|الثاني)\s+والأربعون\s+والمائة\s+من\s+(?:الحادي|الثاني)\s+والأربعون\s+والمائة|Part\s+(?:hundred-forty-first|hundred-forty-second)\s+of\s+(?:hundred-forty-first|hundred-forty-second))\s*[;,.!?…:]*$/i, ''],
    // R144: bare Part/Teil CXXXI..CXL, Part CXXXI of CXXXI,
    // الجزء الرابع والعشرون والمائة kin, الجزء الثالث
    // والثلاثون والمائة kin, Part hundred-thirty-first/
    // hundred-fortieth kin, Teil einhunderteinunddreißigster/
    // einhundertvierzigster kin, جزء أربعة وعشرين..تلاتة
    // وتلاتين ومية; [جزء+2] terminal.
    [/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CXXXI|CXXXII|CXXXIII|CXXXIV|CXXXV|CXXXVI|CXXXVII|CXXXVIII|CXXXIX|CXL)|(?:Part|Teil)\s+(?:CXXXI|CXXXII|CXXXIII)\s+(?:of|von)\s+(?:CXXXI|CXXXII|CXXXIII)|الجزء\s+(?:(?:الرابع|الخامس|السادس|السابع|الثامن|التاسع)\s+والعشرون\s+والمائة|الثلاثون\s+والمائة|(?:الحادي|الثاني|الثالث)\s+والثلاثون\s+والمائة)|Part\s+(?:hundred-thirty-(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)|hundred-fortieth)|Teil\s+(?:einhundert(?:einund|zweiund|dreiund|vierund|fünfund|sechsund|siebenund|achtund|neunund)dreißigster|einhundertvierzigster)|جزء\s+(?:(?:أربعة\s+وعشرين|خمسة\s+وعشرين|ستة\s+وعشرين|سبعة\s+وعشرين|تمانية\s+وعشرين|تسعة\s+وعشرين|تلاتين|واحد\s+وتلاتين|اتنين\s+وتلاتين|تلاتة\s+وتلاتين)\s+ومية)|جزء\s+(?:الرابع|الخامس)\s+والعشرون\s+والمائة\s+من\s+(?:الرابع|الخامس)\s+والعشرون\s+والمائة|Part\s+(?:hundred-thirty-first|hundred-thirty-second)\s+of\s+(?:hundred-thirty-first|hundred-thirty-second))\s*[;,.!?…:]*$/i, ''],
    // R143: bare Part/Teil CXXI..CXXX, Part CXXI of CXXI,
    // الجزء الرابع عشر والمائة kin, الجزء الثالث والعشرون
    // والمائة kin, Part hundred-twenty-first/hundred-
    // thirtieth kin, Teil einhunderteinundzwanzigster/
    // einhundertdreißigster kin, جزء أربعتاشر..تلاتة
    // وعشرين ومية; [جزء+2] terminal.
    [/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:CXXI|CXXII|CXXIII|CXXIV|CXXV|CXXVI|CXXVII|CXXVIII|CXXIX|CXXX)|(?:Part|Teil)\s+(?:CXXI|CXXII|CXXIII)\s+(?:of|von)\s+(?:CXXI|CXXII|CXXIII)|الجزء\s+(?:(?:الرابع|الخامس|السادس|السابع|الثامن|التاسع)\s+عشر\s+والمائة|العشرون\s+والمائة|(?:الحادي|الثاني|الثالث)\s+والعشرون\s+والمائة)|Part\s+(?:hundred-twenty-(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)|hundred-thirtieth)|Teil\s+(?:einhundert(?:einund|zweiund|dreiund|vierund|fünfund|sechsund|siebenund|achtund|neunund)zwanzigster|einhundertdreißigster)|جزء\s+(?:(?:أربعتاشر|خمستاشر|ستاشر|سبعتاشر|تمنتاشر|تسعتاشر|عشرين|واحد\s+وعشرين|اتنين\s+وعشرين|تلاتة\s+وعشرين)\s+ومية)|جزء\s+(?:الرابع|الخامس)\s+عشر\s+والمائة\s+من\s+(?:الرابع|الخامس)\s+عشر\s+والمائة|Part\s+(?:hundred-twenty-first|hundred-twenty-second)\s+of\s+(?:hundred-twenty-first|hundred-twenty-second))\s*[;,.!?…:]*$/i, ''],
    // R138: bare Part/Teil LXXI..LXXX, Part LXXI of LXXI, الجزء
    // الرابع والستون kin, الجزء السبعون kin, Part
    // seventy-first/eightieth kin, Teil einundsiebzigster/
    // achtzigster kin, جزء واحد وستين..سبعين; [جزء+2] terminal.
    [/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:LXXI|LXXII|LXXIII|LXXIV|LXXV|LXXVI|LXXVII|LXXVIII|LXXIX|LXXX)|(?:Part|Teil)\s+(?:LXXI|LXXII|LXXIII)\s+(?:of|von)\s+(?:LXXI|LXXII|LXXIII)|الجزء\s+(?:(?:الرابع|الخامس|السادس|السابع|الثامن|التاسع)\s+والست(?:ون|ين)|السبع(?:ون|ين)|(?:الحادي|الثاني|الثالث)\s+والسبع(?:ون|ين))|Part\s+(?:seventy-first|seventy-second|seventy-third|seventy-fourth|seventy-fifth|seventy-sixth|seventy-seventh|seventy-eighth|seventy-ninth|eightieth)|Teil\s+(?:einundsiebzigster|zweiundsiebzigster|dreiundsiebzigster|vierundsiebzigster|fünfundsiebzigster|sechsundsiebzigster|siebenundsiebzigster|achtundsiebzigster|neunundsiebzigster|achtzigster)|جزء\s+(?:(?:واحد|اتنين|تلاتة|أربعة|خمسة|ستة|سبعة|تمانية|تسعة)\s+وستين|سبعين|واحد\s+وسبعين)|جزء\s+(?:الرابع|الخامس)\s+والستين\s+من\s+(?:الرابع|الخامس)\s+والستين|Part\s+(?:seventy-first|seventy-second)\s+of\s+(?:seventy-first|seventy-second))\s*[;,.!?…:]*$/i, ''],
    // R136: bare Part/Teil LIII..LX, Part LIII of LIII, الجزء
    // السابع والأربعون kin, الجزء الخمسون kin, Part
    // fifty-third/sixtieth kin, Teil dreiundfünfzigster/
    // sechzigster kin, جزء سبعة وأربعين; [جزء+2] terminal.
    [/\s+(?:[-–—]\s*)?(?:(?:Part|Teil)\s+(?:LIII|LIV|LV|LVI|LVII|LVIII|LIX|LX)|(?:Part|Teil)\s+(?:LIII|LIV|LV)\s+(?:of|von)\s+(?:LIII|LIV|LV)|الجزء\s+(?:(?:السابع|الثامن|التاسع)\s+والأربع(?:ون|ين)|الخمس(?:ون|ين)|(?:الحادي|الثاني)\s+والخمس(?:ون|ين))|Part\s+(?:fifty-third|fifty-fourth|fifty-fifth|fifty-sixth|fifty-seventh|fifty-eighth|fifty-ninth|sixtieth)|Teil\s+(?:dreiundfünfzigster|vierundfünfzigster|fünfundfünfzigster|sechsundfünfzigster|siebenundfünfzigster|achtundfünfzigster|neunundfünfzigster|sechzigster)|جزء\s+(?:سبعة|تمانية)\s+وأربعين|جزء\s+(?:السابع|الثامن)\s+والأربعين\s+من\s+(?:السابع|الثامن)\s+والأربعين|Part\s+(?:fifty-third|fifty-fourth)\s+of\s+(?:fifty-third|fifty-fourth))\s*[;,.!?…:]*$/i, ''],
    [/\s+(?:[-–—]\s*)?(?:Part|Teil)\s+(?:one|two|three|four|five|six|seven|eight|nine|ten|eins|zwei|drei|vier|fünf|fuenf|sechs|sieben|acht|neun|zehn|final|last|letzter|letzte|letztes|erste|zweite|dritte)\s*[;,.!?…:]*$/i, ''],
    [/\s+(?:Part|Teil)\s*➱\s*\d+\s*[;,.!?…:]*$/i, ''],
  ]) // R81 dash-less Part➱2 parity
    .trim();
  const m =
    /^(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sonntag|Montag|Dienstag|Mittwoch|Donnerstag|Freitag|Samstag|الأحد|الاحد|الاثنين|الثلاثاء|الثلاثا|الأربعاء|الاربعاء|الخميس|الجمعة|الجمعه|السبت)\s*[-–—]\s*(\d{1,2})[:.](\d{2})(?::(\d{2}))?\s*[-–—]\s*(.+)$/i.exec(
      clean
    );
  if (!m) return false;
  const hour = Number(m[2]);
  const minute = Number(m[3]);
  const second = m[4] === undefined ? 0 : Number(m[4]);
  const groupName = m[5].trim();
  if (hour > 23 || minute > 59 || second > 59 || !groupName) return false;
  // Team27 parity with grainMirrorCommon: punctuation-only or
  // control-char group segments are not real groups.
  if (!/[\p{L}\p{N}]/u.test(groupName) || /[\u0000-\u001f\u007f]/.test(groupName)) return false;
  if (/[\(\[\{]جزء\s*[^0-9\s\)\]\}]\s*\d+[\)\]\}]\s*$/.test(groupName)) return false; // R128 [جزء،2] terminal
  if (/الجزء/.test(groupName) || /(?:^|\s)جزء\s*[-:]\s*\d+\s*$/.test(groupName) /* R121 جزء-2 terminal */ || /\(Part[\s-]\d+\)\s*$/i.test(groupName) || /[\(\[\{](?:Part|Teil)[\s-]\d+[\)\]\}]\s*$/i.test(groupName) /* R120 (Teil-2)/[Part-2], R121 {Part-2} terminal */ || /[\(\[\{](?:Part|Teil)\s*[+~=@%&*|\\;،,<>−·•^$?!'\"`_:./#…–—]\s*\d+[\)\]\}]\s*$|[\(\[\{](?:Part|Teil)\s*\.{3}\s*\d+[\)\]\}]\s*$/i.test(groupName) /* R122 (Part+2) terminal, R124 (Part:2)/(Part…2) terminal */ || /(?:^|\s)جزء\s*(?:[+~=@%&*|\\;،,<>−·•^$?!'\"`_#/.…–—]|\.{3})\s*\d+\s*$/.test(groupName) /* R122 جزء+2 terminal, R124 جزء_2 terminal */ || /(?:^|\s)جزء\s*[\(\[\{]\s*\d+\s*[\)\]\}]\s*$/.test(groupName) /* R124 جزء (2) terminal */ || /[\(\[\{]جزء\s*[;:,]\s*\d+[\)\]\}]\s*$/.test(groupName) /* R127 {جزء:2} terminal */ || /(?:^|\s)جزء\s*$/.test(groupName) /* R124 bare جزء fragment (جزء#2) terminal */ || /\d{4}-\d{2}-\d{2}|\d{2}\.\d{2}\.\d{4}/.test(groupName)) {
    return false;
  }
  return true;
}
