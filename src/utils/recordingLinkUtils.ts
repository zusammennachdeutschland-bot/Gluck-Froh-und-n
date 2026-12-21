/**
 * P19 (fifth-pass 2026-12-07): the parent-report modal used to harvest the
 * FIRST url out of the edited message text into `recordingLink` — so a
 * pasted worksheet / LearningApps / Drive material link became the lesson's
 * "recording" and was later printed as "🎥 رابط تسجيل الحصة" in parent
 * reports and listed in the portal recordings. Only a URL on a recording
 * host may be auto-saved as a recording link. Drive is deliberately NOT
 * a recording host (it is a material host, same as Docs/LearningApps).
 */

/** Hosts whose URLs are recording links (exact host or any subdomain). */
export const RECORDING_LINK_HOSTS: readonly string[] = [
  'grain.co',
  'grain.com',
  'zoom.us',
  // Round23: zoom.com parity with the Zoom canonicalizer — its
  // /rec/ recordings were unharvestable and its join links were
  // not recognised as joins by the guards below.
  'zoom.com',
  'youtube.com',
  'youtu.be',
  'loom.com',
  'vimeo.com'
];

/** True when the URL's hostname is a recording host (or a subdomain of one). */
function parseHttpUrl(url: unknown): URL | null {
  if (!url || typeof url !== 'string') return null;
  try {
    const u = new URL(url.trim());
    // Round16: javascript:/ftp: URLs can carry a recording hostname —
    // only http(s) links may ever be harvested/published as recordings.
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    return u;
  } catch {
    return null;
  }
}

function hostOf(u: URL): string {
  // Trailing-dot FQDN (youtube.com.) is the same host.
  return u.hostname.toLowerCase().replace(/\.$/, '');
}

export function isRecordingLinkUrl(url: string): boolean {
  const u = parseHttpUrl(url);
  if (!u) return false;
  const hostname = hostOf(u);
  return RECORDING_LINK_HOSTS.some(
    (host) => hostname === host || hostname.endsWith(`.${host}`)
  );
}

/**
 * Round16: a recording HOST is not a recording — channel pages,
 * homepages and pricing pages printed in a report footer were harvested
 * as "the lesson recording". Only recording-shaped paths qualify.
 */
function isRecordingShapedUrl(url: string): boolean {
  const u = parseHttpUrl(url);
  if (!u) return false;
  const host = hostOf(u);
  const path = u.pathname;
  const seg = path.split('/').filter(Boolean);
  if (host === 'grain.co' || host.endsWith('.grain.co') || host === 'grain.com' || host.endsWith('.grain.com')) {
    return seg.length >= 1;
  }
  if (host === 'zoom.us' || host.endsWith('.zoom.us') || host === 'zoom.com' || host.endsWith('.zoom.com')) {
    return path.toLowerCase().startsWith('/rec/') && seg.length >= 2;
  }
  if (host === 'youtu.be') return seg.length >= 1;
  if (host === 'youtube.com' || host.endsWith('.youtube.com')) {
    if (path === '/watch') return Boolean(u.searchParams.get('v'));
    return ['shorts', 'live', 'embed', 'v'].includes(seg[0] || '') && seg.length >= 2;
  }
  if (host === 'loom.com' || host.endsWith('.loom.com')) {
    return ['share', 'embed'].includes(seg[0] || '') && seg.length >= 2;
  }
  if (host === 'vimeo.com' || host.endsWith('.vimeo.com')) {
    return /^\d+$/.test(seg[0] || '') || (seg[0] === 'video' && /^\d+$/.test(seg[1] || ''));
  }
  return false;
}

/**
 * Review 12 #15/#21: a Zoom JOIN link (zoom.us/j/…, /s/…, /w/…, /my/…)
 * sits on a recording host but is a live-meeting door, never a
 * recording — only zoom.us/rec/… is a recording. Harvesting/publishing
 * a join link as "the recording" sends parents into the meeting room.
 */
export function isZoomJoinLinkUrl(url: string): boolean {
  const u = parseHttpUrl(url);
  if (!u) return false;
  const host = hostOf(u);
  if (host !== 'zoom.us' && !host.endsWith('.zoom.us')
    && host !== 'zoom.com' && !host.endsWith('.zoom.com')) return false;
  return !u.pathname.toLowerCase().startsWith('/rec/');
}

/**
 * Review 12 #15: a YouTube playlist link (…/playlist?list=… or any
 * watch URL carrying list=) names a collection — e.g. the channel
 * playlist printed in a report footer — not this lesson's recording.
 */
export function isPlaylistLinkUrl(url: string): boolean {
  const u = parseHttpUrl(url);
  if (!u) return false;
  const host = hostOf(u);
  if (host !== 'youtube.com' && !host.endsWith('.youtube.com') && host !== 'youtu.be') return false;
  return u.pathname.toLowerCase().startsWith('/playlist') || u.searchParams.has('list');
}

/**
 * First recording-host URL found in free text (e.g. the edited parent
 * report message), or undefined when the text holds no recording link.
 * Material links (LearningApps, Drive, Docs, WhatsApp, anything else)
 * are never returned — there is no catch-all fallback.
 *
 * Review 12 #15: Zoom join links and playlist links are skipped, as is
 * any URL in `excludeUrls` (the caller passes the part-2 link, so the
 * part-2 URL printed first in the message is never harvested into the
 * part-1 slot).
 */
export function pickRecordingLinkFromMessageText(
  text: string | undefined | null,
  excludeUrls: Array<string | undefined | null> = []
): string | undefined {
  if (!text || typeof text !== 'string') return undefined;
  // Round16: Arabic punctuation and angle/markdown brackets stuck to the
  // harvested URL; an excluded part-2 link differing only by a trailing
  // slash/punctuation was harvested into the part-1 slot.
  const stripTail = (u: string) => u.replace(/[).,;:!?\u060C\u061B\u061F>\]}]+$/, '');
  const normalizeForExclude = (u: string) => stripTail(u.trim()).replace(/\/+$/, '');
  const excluded = new Set(
    (Array.isArray(excludeUrls) ? excludeUrls : [])
      .map((u) => normalizeForExclude(String(u || '')))
      .filter(Boolean)
  );
  const urls: string[] = (text.match(/https?:\/\/[^\s\n\r"'<>]+/g) || []).map(stripTail);
  return urls.find(
    (u) =>
      isRecordingLinkUrl(u) &&
      isRecordingShapedUrl(u) &&
      !isZoomJoinLinkUrl(u) &&
      !isPlaylistLinkUrl(u) &&
      !excluded.has(normalizeForExclude(u))
  );
}
