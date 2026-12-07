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
 * First recording-host URL found in free text (e.g. the edited parent
 * report message), or undefined when the text holds no recording link.
 * Material links (LearningApps, Drive, Docs, WhatsApp, anything else)
 * are never returned — there is no catch-all fallback.
 */
export function pickRecordingLinkFromMessageText(
  text: string | undefined | null
): string | undefined {
  if (!text) return undefined;
  const urls: string[] = text.match(/https?:\/\/[^\s\n\r"']+/g) || [];
  return urls.find((u) => isRecordingLinkUrl(u));
}
