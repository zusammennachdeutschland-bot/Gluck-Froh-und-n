/**
 * THE single WhatsApp sending module (refactor 2026-12-11, candidate 3).
 *
 * Everything that opens a WhatsApp chat routes through here:
 * - URL building (`buildWhatsAppUrl`) — phone/username normalisation lives
 *   in phoneUtils; this module owns the wa.me shape.
 * - Opening (`openWhatsAppUrl` / `sendWhatsAppToPhone` / `sendWhatsAppText` /
 *   `sendWhatsAppToGroup` / `openWhatsAppPicker`) — one `window.open` call
 *   site, so a future native open (Capacitor Browser/App) swaps in here.
 * - Individual addressing (`whatsappDirectPhone`) — the jid digits the
 *   native plugin puts in the `jid` extra (`<digits>@s.whatsapp.net`).
 * - Group addressing (`resolveGroupInviteLink`) — a group has no phone, so
 *   no jid / wa.me URL can ever name its chat; only a real
 *   `chat.whatsapp.com/…` invite link opens the group directly.
 * - Business vs regular app addressing — the native plugin tries the
 *   WhatsApp packages in `WHATSAPP_PACKAGES` order (Business first); for a
 *   group it first tries the app that handles the group's invite link
 *   (that is where the group lives). See
 *   android/app/src/main/java/com/glueck/app/WhatsAppDirectSharePlugin.java
 *   — the order here mirrors its PACKAGES array; keep both in sync.
 * - Image share (`shareImageToWhatsAppChat`) — the native plugin call that
 *   sends the report-card PNG straight into the chat (or the share sheet
 *   fallback lives in the caller, reportCardShare).
 *
 * Behaviour is byte-identical to the old scattered call sites: the URL
 * builder and the address validators moved here verbatim.
 */
import { registerPlugin } from '@capacitor/core';
import { formatWhatsAppPhone, isWhatsAppUsername } from './phoneUtils';

/** WhatsApp app packages, Business first — mirrors the native plugin. */
export const WHATSAPP_BUSINESS_PACKAGE = 'com.whatsapp.w4b';
export const WHATSAPP_PACKAGE = 'com.whatsapp';
export const WHATSAPP_PACKAGES = [WHATSAPP_BUSINESS_PACKAGE, WHATSAPP_PACKAGE] as const;

/** The teacher's own WhatsApp number (Abdo) — one source, used by the
 *  portal ("contact the teacher") and Settings ("contact us") links. */
export const TEACHER_WHATSAPP_PHONE = '201156435802';
export const TEACHER_WHATSAPP_URL = 'https://wa.me/201156435802';
/** Byte-identical to the old Settings link (comma and Ü left unencoded,
 *  exactly as the link shipped — wa.me decodes it to the same text). */
export const TEACHER_WHATSAPP_CONTACT_URL =
  'https://wa.me/201156435802?text=Hallo%20Mr.%20Abdul%20Rahman,%20ich%20nutze%20die%20GLÜCK%20App!';

/** Bare wa.me URL — opens WhatsApp with the contact picker. */
export const WHATSAPP_PICKER_URL = 'https://wa.me/';

/**
 * Builds a valid wa.me WhatsApp URL with encoded message text.
 * Works seamlessly with both phone numbers and WhatsApp usernames.
 * If phone number / username is invalid or missing, returns a wa.me URL with just the text parameter
 * so WhatsApp allows choosing a contact manually.
 * (Moved verbatim from phoneUtils — the builder lives here now.)
 */
export function buildWhatsAppUrl(phone?: string | null, text?: string): string {
  const formattedPhone = formatWhatsAppPhone(phone);
  const encodedText = text ? encodeURIComponent(text) : '';

  if (formattedPhone) {
    return encodedText
      ? `https://wa.me/${formattedPhone}?text=${encodedText}`
      : `https://wa.me/${formattedPhone}`;
  }

  return encodedText
    ? `https://wa.me/?text=${encodedText}`
    : `https://wa.me/`;
}

/**
 * The one place that opens a WhatsApp URL. Every `window.open` for
 * WhatsApp in the app goes through here (pass `features` only where a
 * call site already did — Lernstudio homework links use
 * 'noopener,noreferrer').
 */
export function openWhatsAppUrl(url: string, features?: string): Window | null {
  if (!url) return null;
  return window.open(url, '_blank', features);
}

/** Open WhatsApp with no recipient — the teacher picks the chat. */
export function openWhatsAppPicker(): Window | null {
  return openWhatsAppUrl(WHATSAPP_PICKER_URL);
}

/** Build + open a chat with one phone/username, optionally prefilled. */
export function sendWhatsAppToPhone(phone?: string | null, text?: string): Window | null {
  return openWhatsAppUrl(buildWhatsAppUrl(phone, text));
}

/** Build + open WhatsApp with prefilled text only — the teacher picks the chat. */
export function sendWhatsAppText(text?: string): Window | null {
  return openWhatsAppUrl(buildWhatsAppUrl('', text));
}

/**
 * The api.whatsapp.com share URL (`/send?text=…`) — same picker intent
 * as `wa.me/?text=…`, kept as its own builder because the observation
 * print flows historically use this host. Behaviour-identical to the
 * old hand-rolled template literals (same host, same encoding).
 */
export function buildWhatsAppApiShareUrl(text?: string): string {
  return `https://api.whatsapp.com/send?text=${encodeURIComponent(text || '')}`;
}

/**
 * Open a WhatsApp GROUP: the validated invite link opens the group
 * directly; without one, the wa.me picker opens with the text prefilled
 * so the teacher picks the group by hand. (An invite link cannot
 * prefill text — callers copy it to the clipboard first, as before.)
 */
export function sendWhatsAppToGroup(inviteLink?: string | null, text?: string): Window | null {
  const link = resolveGroupInviteLink(inviteLink);
  return openWhatsAppUrl(link || buildWhatsAppUrl('', text));
}

/** Phone usable as a WhatsApp chat jid, or '' (username/group/none). Pure. */
export function whatsappDirectPhone(recipientPhone?: string | null): string {
  if (!recipientPhone || isWhatsAppUsername(recipientPhone)) return '';
  const digits = formatWhatsAppPhone(recipientPhone).replace(/[^0-9]/g, '');
  return digits.length >= 7 ? digits : '';
}

/**
 * Group WhatsApp invite link usable as a direct deep-link into the
 * group's chat (Abdo 2026-12-11: tapping "An WhatsApp-Gruppe senden"
 * made him search for the group instead of opening it). A group has
 * no phone, so no `jid` / wa.me URL can ever name its chat — the
 * invite link (https://chat.whatsapp.com/…) is the ONLY address that
 * opens the group directly. Anything else (a wa.me link, a bare code,
 * a non-WhatsApp URL) is rejected so the send never silently falls
 * back to the contact picker. Pure — unit-tested.
 * (Moved verbatim from reportCardShare — group addressing lives here now.)
 */
export function resolveGroupInviteLink(link?: string | null): string {
  if (!link) return '';
  let l = link.trim();
  if (!l) return '';
  if (!/^https?:\/\//i.test(l)) l = `https://${l}`;
  try {
    const u = new URL(l);
    if (u.hostname.toLowerCase() === 'chat.whatsapp.com') return l;
  } catch { /* not a URL */ }
  return '';
}

interface WhatsAppDirectSharePlugin {
  shareImageToChat(options: { fileUri: string; phone: string; caption?: string; inviteLink?: string }): Promise<{ package: string }>;
}
const WhatsAppDirectShare = registerPlugin<WhatsAppDirectSharePlugin>('WhatsAppDirectShare');

/**
 * Share an image file straight into a WhatsApp chat via the native
 * plugin. Addressing happens here, in one place: the raw phone is
 * reduced to jid digits (`whatsappDirectPhone`) and the raw group link
 * is validated (`resolveGroupInviteLink`) before either reaches the
 * plugin. The plugin then tries the WhatsApp packages in
 * `WHATSAPP_PACKAGES` order (Business first), or — for a group with no
 * jid — the app that handles the group's invite link first. Returns
 * the package the image went to; rejects when no WhatsApp app can
 * take it (callers fall back to the generic share sheet).
 */
export async function shareImageToWhatsAppChat(options: {
  fileUri: string;
  phone?: string | null;
  caption?: string;
  inviteLink?: string | null;
}): Promise<{ package: string }> {
  const inviteLink = resolveGroupInviteLink(options.inviteLink);
  return WhatsAppDirectShare.shareImageToChat({
    fileUri: options.fileUri,
    phone: whatsappDirectPhone(options.phone),
    ...(options.caption ? { caption: options.caption } : {}),
    ...(inviteLink ? { inviteLink } : {})
  });
}
