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
  'youtube.com',
  'youtu.be',
  'loom.com',
  'vimeo.com'
];

/** True when the URL's hostname is a recording host (or a subdomain of one). */
export function isRecordingLinkUrl(url: string): boolean {
  if (!url || typeof url !== 'string') return false;
  let hostname = '';
  try {
    hostname = new URL(url).hostname.toLowerCase();
  } catch {
    return false;
  }
  return RECORDING_LINK_HOSTS.some(
    (host) => hostname === host || hostname.endsWith(`.${host}`)
  );
}

/**
 * Review 12 #15/#21: a Zoom JOIN link (zoom.us/j/…, /s/…, /w/…, /my/…)
 * sits on a recording host but is a live-meeting door, never a
 * recording — only zoom.us/rec/… is a recording. Harvesting/publishing
 * a join link as "the recording" sends parents into the meeting room.
 */
export function isZoomJoinLinkUrl(url: string): boolean {
  if (!url || typeof url !== 'string') return false;
  try {
    const u = new URL(url.trim());
    const host = u.hostname.toLowerCase();
    if (host !== 'zoom.us' && !host.endsWith('.zoom.us')) return false;
    return !u.pathname.toLowerCase().startsWith('/rec/');
  } catch {
    return false;
  }
}

/**
 * Review 12 #15: a YouTube playlist link (…/playlist?list=… or any
 * watch URL carrying list=) names a collection — e.g. the channel
 * playlist printed in a report footer — not this lesson's recording.
 */
export function isPlaylistLinkUrl(url: string): boolean {
  if (!url || typeof url !== 'string') return false;
  try {
    const u = new URL(url.trim());
    const host = u.hostname.toLowerCase();
    if (host !== 'youtube.com' && !host.endsWith('.youtube.com') && host !== 'youtu.be') return false;
    return u.pathname.toLowerCase().startsWith('/playlist') || u.searchParams.has('list');
  } catch {
    return false;
  }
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
  if (!text) return undefined;
  const excluded = new Set(excludeUrls.map((u) => String(u || '').trim()).filter(Boolean));
  const urls: string[] = (text.match(/https?:\/\/[^\s\n\r"']+/g) || []).map((u) =>
    u.replace(/[).,;]+$/, '')
  );
  return urls.find(
    (u) =>
      isRecordingLinkUrl(u) &&
      !isZoomJoinLinkUrl(u) &&
      !isPlaylistLinkUrl(u) &&
      !excluded.has(u)
  );
}
