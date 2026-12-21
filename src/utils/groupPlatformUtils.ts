import type { Group } from '../types';

/** Platform a meeting URL belongs to, by domain. Null when unrecognized. */
export function detectMeetingLinkPlatform(url?: string | null): 'zoom' | 'meet' | null {
  const value = typeof url === 'string' ? url.trim().toLowerCase() : '';
  if (!value) return null;
  // Review21: match the HOST, not a substring — "evil.com/zoom.us/j/1"
  // and "evil.com/meet.google.com" are not Zoom/Meet links and must
  // never be sent to parents as the meeting link.
  let host = '';
  try {
    const parsed = new URL(/^[a-z][a-z0-9+.-]*:\/\//.test(value) ? value : `https://${value}`);
    // Round9: javascript://zoom.us/… and ftp://meet.google.com/…
    // detected as meeting links and were handed out raw. Only
    // http(s), no userinfo, no non-default port.
    if ((parsed.protocol !== 'https:' && parsed.protocol !== 'http:')
      || parsed.username || parsed.password || parsed.port) return null;
    // Round24: trailing-dot FQDN (zoom.us.) is the same host —
    // recordingLinkUtils already stripped the root dot, this did not.
    host = parsed.hostname.replace(/\.$/, '');
  } catch {
    return null;
  }
  if (host === 'meet.google.com') return 'meet';
  // Team28: zoom.com is a real Zoom host (normalizeCanonicalZoomJoinUrl
  // accepts it) — detection must agree or a valid zoom.com link reads
  // as garbage here while canonicalizing fine elsewhere.
  if (host === 'zoom.us' || host.endsWith('.zoom.us') || host === 'zoom.com' || host.endsWith('.zoom.com')) return 'zoom';
  return null;
}

/**
 * Which online platform a group's lessons run on.
 * A permanent link whose domain contradicts the toggle wins over the
 * toggle: a Meet link pasted into the Zoom-Link field means the family
 * meets on Meet — reminders must send that link and Zoom must not be
 * auto-created (2026-12-10, Asser group). Vice versa for a Zoom link in
 * the Meet field. Otherwise explicit onlinePlatform wins; legacy groups
 * with it unset and only a Meet link stored are Meet (GroupForm inference).
 */
// R23R25: stored toggle arrives padded/capitalised from sync/import
// (' Meet ' read as Zoom — wrong link sent, Zoom auto-created for a
// Meet group); stored links may be non-strings and crashed .trim().
const normPlatform25 = (v: unknown): string => typeof v === 'string' ? v.trim().toLowerCase() : '';
const linkText25 = (v: unknown): string => typeof v === 'string' ? v.trim() : '';

export function getGroupOnlinePlatform(group?: Partial<Group> | null): 'zoom' | 'meet' {
  const zoomFieldPlatform = detectMeetingLinkPlatform(group?.zoomLink);
  const meetFieldPlatform = detectMeetingLinkPlatform(group?.meetLink);
  if (zoomFieldPlatform === 'meet' && meetFieldPlatform !== 'meet') return 'meet';
  if (meetFieldPlatform === 'zoom' && zoomFieldPlatform !== 'zoom') return 'zoom';
  const toggle = normPlatform25(group?.onlinePlatform);
  if (toggle === 'meet' || toggle === 'zoom') return toggle;
  if (linkText25(group?.meetLink) && !linkText25(group?.zoomLink)) return 'meet';
  return 'zoom';
}

export function isMeetGroup(group?: Partial<Group> | null): boolean {
  return getGroupOnlinePlatform(group) === 'meet';
}

/** The group's meeting link for its chosen platform (Meet link for Meet groups, Zoom link otherwise).
 * R1-24 (2026-12-06): a Meet group must NEVER fall back to its stale Zoom
 * link — a group switched from Zoom to Meet whose Meet link is not pasted
 * yet shows NO link (so the teacher is prompted to paste it) instead of
 * sending parents to the wrong platform's meeting.
 * Mismatch (2026-12-10): the permanent link is used as-is from whichever
 * field holds it when its domain contradicts the toggle. */
export function getGroupMeetingLink(group?: Partial<Group> | null): string {
  if (!group) return '';
  const zoomLink = linkText25(group.zoomLink);
  const meetLink = linkText25(group.meetLink);
  // Team28: an unrecognized non-empty value ("not a link", a phone
  // number, a recording URL) is NOT a meeting link. Returning it raw
  // made resolveCanonicalZoomLinkStatus report it 'approved' and
  // reminders sent garbage to parents. No recognized link = '' so
  // the teacher is prompted to paste a real one.
  if (isMeetGroup(group)) {
    if (detectMeetingLinkPlatform(meetLink) === 'meet') return meetLink;
    if (detectMeetingLinkPlatform(zoomLink) === 'meet') return zoomLink;
    return '';
  }
  if (detectMeetingLinkPlatform(zoomLink) === 'zoom') return zoomLink;
  if (detectMeetingLinkPlatform(meetLink) === 'zoom') return meetLink;
  // Review21: symmetric to R1-24 — a Zoom group never falls back to a
  // stale Meet link either; no Zoom link yet means NO link.
  return '';
}
