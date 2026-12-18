/**
 * Utility functions for formatting phone numbers and building WhatsApp wa.me links.
 * Supports both traditional phone numbers and WhatsApp usernames (e.g. @username or username).
 */

/**
 * Normalizes Eastern Arabic (٠-٩) and Persian (۰-۹) numerals into standard ASCII digits (0-9).
 */
export function normalizeDigits(input?: string | null): string {
  if (!input) return '';
  return input
    .toString()
    .replace(/[٠۰]/g, '0')
    .replace(/[١۱]/g, '1')
    .replace(/[٢۲]/g, '2')
    .replace(/[٣۳]/g, '3')
    .replace(/[٤۴]/g, '4')
    .replace(/[٥۵]/g, '5')
    .replace(/[٦۶]/g, '6')
    .replace(/[٧۷]/g, '7')
    .replace(/[٨۸]/g, '8')
    .replace(/[٩۹]/g, '9');
}

/**
 * Cleans a phone number for HTML `tel:` links, preserving leading + and converting Arabic digits.
 */
export function cleanPhoneNumberForTel(phone?: string | null): string {
  if (!phone) return '';
  const normalized = normalizeDigits(phone);
  return normalized.replace(/[^0-9+]/g, '');
}

/**
 * Checks if a contact value is a WhatsApp username rather than a traditional phone number.
 * WhatsApp usernames typically start with '@' or contain alphabetic characters.
 */
export function isWhatsAppUsername(contact?: string | null): boolean {
  if (!contact) return false;
  const trimmed = contact.toString().trim();
  if (trimmed.startsWith('@')) return true;
  // If it contains letters, it's definitely a username
  return /[a-zA-Z]/.test(trimmed);
}

/**
 * Cleans a WhatsApp username by stripping leading '@' and invalid characters.
 */
export function cleanWhatsAppUsername(contact?: string | null): string {
  if (!contact) return '';
  let trimmed = contact.toString().trim();
  if (trimmed.startsWith('@')) {
    trimmed = trimmed.substring(1);
  }
  return trimmed.replace(/[^a-zA-Z0-9._]/g, '');
}

/**
 * Formats a contact (phone or username) for user-friendly display in UI.
 * e.g., "@username" for usernames, or the phone number for phones.
 */
export function formatContactDisplay(contact?: string | null): string {
  if (!contact) return '';
  const trimmed = contact.toString().trim();
  if (isWhatsAppUsername(trimmed)) {
    const clean = cleanWhatsAppUsername(trimmed);
    return clean ? `@${clean}` : trimmed;
  }
  return trimmed;
}

/**
 * Formats phone numbers into a clean international number for WhatsApp wa.me links.
 * If the input is a WhatsApp username, returns the cleaned username.
 * Strips plus signs, dashes, spaces, brackets, leading '00', and adds default country codes
 * for local Egyptian (01x -> 201x) and German (015x/016x/017x -> 491x) numbers if needed.
 * Also handles numbers entered with country code + leading zero (e.g. +20 011... -> 2011...).
 */
export function formatWhatsAppPhone(phone?: string | null): string {
  if (!phone) return '';
  const trimmed = normalizeDigits(phone.toString()).trim();

  // If it's a WhatsApp username, return cleaned username
  if (isWhatsAppUsername(trimmed)) {
    return cleanWhatsAppUsername(trimmed);
  }
  
  // Strip all non-digit characters
  let cleaned = trimmed.replace(/\D/g, '');
  if (!cleaned) return '';

  // Remove leading '00'
  if (cleaned.startsWith('00')) {
    cleaned = cleaned.substring(2);
  }

  // Fix country code + redundant zero, e.g. +20 011... -> 20011... -> 2011...
  if (/^2001[0125]/.test(cleaned)) {
    cleaned = '20' + cleaned.substring(3);
  }

  // Fix German country code + redundant zero, e.g. +49 017... -> 49017... -> 4917...
  if (/^4901[567]/.test(cleaned)) {
    cleaned = '49' + cleaned.substring(3);
  }

  // Handle local numbers starting with a single '0'
  if (cleaned.startsWith('0')) {
    // Review20 #31: German mobiles are 11-12 digits; a 12-digit
    // 015x/016x/017x cannot be Egyptian (always 11), so it is German.
    // An 11-digit 015x stays Egyptian (WE) — genuinely ambiguous and
    // this is an Egyptian teacher's roster; +49 form disambiguates.
    if (/^01[567][0-9]{9}$/.test(cleaned)) {
      cleaned = '49' + cleaned.substring(1);
    }
    // Egyptian mobile numbers: 11 digits starting with 010, 011, 012, 015
    else if (/^01[0125][0-9]{8}$/.test(cleaned)) {
      cleaned = '2' + cleaned; // e.g. 01120980854 -> 201120980854
    } 
    // German mobile numbers: e.g. 015x, 016x, 017x (usually 11-12 digits)
    else if (/^01[567][0-9]{8,9}$/.test(cleaned)) {
      cleaned = '49' + cleaned.substring(1); // e.g. 01701234567 -> 491701234567
    } 
    // General Egyptian 01 mobile numbers if 11 digits
    else if (cleaned.startsWith('01') && cleaned.length === 11) {
      cleaned = '2' + cleaned;
    }
    // Review20 #31: any other 0-prefixed number (landline, unknown
    // country) is NOT guessed by stripping the zero — that produced a
    // wrong-country WhatsApp number. Reject it as unusable.
    else {
      return '';
    }
  }
  // Handle Egyptian numbers entered without leading 0 and without country code (10 digits starting with 10, 11, 12, 15)
  else if (/^1[0125][0-9]{8}$/.test(cleaned)) {
    cleaned = '20' + cleaned; // e.g. 1120980854 -> 201120980854
  }

  return cleaned;
}

/**
 * True only in the Electron PC build (preload exposes electronBridge).
 * Android (Capacitor) and the plain web build never set it, so their
 * WhatsApp links stay exactly as before.
 */
export function isElectronDesktop(): boolean {
  return typeof window !== 'undefined'
    && Boolean((window as unknown as { electronBridge?: { isElectron?: boolean } }).electronBridge?.isElectron);
}

/**
 * Web (Vercel) opt-in, 2026-12-17: Abdo uses the Vercel web build on
 * his PC, not the Electron build, so the Electron-only scheme above
 * never reached him. This device-local setting (Settings → Parent
 * Message Templates) makes the browser hand whatsapp:// links to the
 * registered desktop client (ZapFast) instead of WhatsApp Web.
 * localStorage only — never synced, so the phone cannot inherit it —
 * and hard-off inside the native Android app even if the flag were
 * somehow set there: mobile behaviour is unchanged.
 */
export const WHATSAPP_EXTERNAL_APP_STORAGE_KEY = 'gluck_whatsapp_external_app';

export function isWhatsAppExternalAppEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
    if (cap?.isNativePlatform?.()) return false;
    return window.localStorage.getItem(WHATSAPP_EXTERNAL_APP_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setWhatsAppExternalAppEnabled(enabled: boolean): void {
  try {
    if (enabled) window.localStorage.setItem(WHATSAPP_EXTERNAL_APP_STORAGE_KEY, '1');
    else window.localStorage.removeItem(WHATSAPP_EXTERNAL_APP_STORAGE_KEY);
  } catch { /* storage full/blocked: setting just does not stick */ }
}

/**
 * Strict RFC 3986 encoding for WhatsApp text. encodeURIComponent
 * leaves ! ' ( ) * unescaped; those survive wa.me but can be mangled
 * on the whatsapp:// path (browser -> xdg-open -> desktop entry ->
 * ZapFast), and WhatsApp formatting itself uses *bold* / _italic_.
 * Escape them too so the composer receives the exact text. Lone
 * surrogates (broken emoji in stored text) become U+FFFD instead of
 * encodeURIComponent throwing URIError and killing the send.
 */
export function encodeWhatsAppText(text: string): string {
  const safe = text.replace(
    /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g,
    '\uFFFD',
  );
  return encodeURIComponent(safe).replace(
    /[!'()*]/g,
    (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'),
  );
}

function useExternalWhatsAppApp(options?: { electronDesktop?: boolean; externalApp?: boolean }): boolean {
  return (options?.electronDesktop ?? isElectronDesktop())
    || (options?.externalApp ?? isWhatsAppExternalAppEnabled());
}

/**
 * Builds a WhatsApp URL with encoded message text.
 * In the Electron PC build, or in the web build with the external-app
 * setting on, a numeric phone becomes whatsapp://send?phone=… so the
 * OS/browser hands it to the registered desktop WhatsApp client
 * (e.g. ZapFast on Linux) instead of WhatsApp Web. Android and web
 * with the setting off keep https://wa.me/… unchanged. Usernames and
 * the no-phone contact picker stay on wa.me everywhere — the desktop
 * scheme handler only accepts a numeric phone (6-15 digits).
 */
export function buildWhatsAppUrl(
  phone?: string | null,
  text?: string,
  options?: { electronDesktop?: boolean; externalApp?: boolean },
): string {
  const formattedPhone = formatWhatsAppPhone(phone);
  const encodedText = text ? encodeWhatsAppText(text) : '';

  if (formattedPhone && useExternalWhatsAppApp(options) && /^\d{6,15}$/.test(formattedPhone)) {
    return encodedText
      ? `whatsapp://send?phone=${formattedPhone}&text=${encodedText}`
      : `whatsapp://send?phone=${formattedPhone}`;
  }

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
 * Group invite link for opening: with the external app in play
 * (Electron, or web setting on) a chat.whatsapp.com invite becomes
 * https://web.whatsapp.com/accept?code=… — the whatsapp://chat scheme is not reliably handed to ZapFast on Abdo's PC (browser offers xdg-open, then Kio Client errors 'Could not read file whatsapp://chat/?code=…'), so group invites use the WhatsApp Web accept page, which opens the group directly; otherwise the
 * invite link is returned untouched. Anything that is not a valid
 * invite link is returned as-is (callers validate before opening).
 */
/** Review20 pass2 #3: canonical WhatsApp group invite validation.
 * Only https://chat.whatsapp.com/<code> (or /invite/<code>) is a group
 * invite; anything else (example.com, wa.me, bare host) is rejected so
 * no save/open path can store or open an unverified destination. */
export function resolveGroupInviteLink(link?: string | null): string {
  if (!link) return '';
  let l = link.trim();
  if (!l) return '';
  if (!/^https?:\/\//i.test(l)) l = `https://${l}`;
  try {
    const u = new URL(l);
    if (u.hostname.toLowerCase() !== 'chat.whatsapp.com') return '';
    const code = u.pathname.replace(/^\//, '').replace(/^invite\//i, '').replace(/\/+$/, '');
    if (/^[A-Za-z0-9_-]{10,64}$/.test(code)) return l;
  } catch { /* not a URL */ }
  return '';
}

export function buildWhatsAppGroupUrl(
  inviteLink?: string | null,
  options?: { electronDesktop?: boolean; externalApp?: boolean },
): string {
  const link = resolveGroupInviteLink(inviteLink);
  if (!link) return '';
  if (!useExternalWhatsAppApp(options)) return link;
  const code = new URL(link).pathname.replace(/^\//, '').replace(/^invite\//i, '').replace(/\/+$/, '');
  return `https://web.whatsapp.com/accept?code=${encodeURIComponent(code)}`;
}

/** Review20 #14: a contact is only sendable when it is a plausible
 * international number (7-15 digits, matching timelineCardUtils) or a
 * username of at least 2 chars containing a letter. '123456', '0100'
 * and '@a' are not contacts. */
export function isValidWhatsAppContact(cleanForUrl: string, isUsername: boolean): boolean {
  if (isUsername) return /^[a-zA-Z0-9._]{2,}$/.test(cleanForUrl) && /[a-zA-Z]/.test(cleanForUrl);
  return /^\d{7,15}$/.test(cleanForUrl);
}

/** Review20 #9: group invite links carry no text — the clipboard is
 * the only carrier. Await the copy and open ONLY on success, so a
 * failed/delayed write never leaves stale clipboard text to paste
 * into a parents' group. Returns false when nothing was opened. */
export async function copyTextThenOpenWhatsApp(text: string, url: string): Promise<boolean> {
  if (!url) return false;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    return false;
  }
  openWhatsAppUrl(url);
  return true;
}

/**
 * Opens a WhatsApp URL built above. whatsapp:// goes through the
 * current tab (the browser prompts to open the desktop client and
 * the app page stays put); window.open(…, '_blank') on an external
 * scheme would leave a blank tab behind on every send. wa.me links
 * keep the established new-tab behaviour exactly.
 */
/** Anchor target for a built WhatsApp URL: same-tab for whatsapp://
 * (no blank tab), new tab for wa.me as before. */
export function whatsAppLinkTarget(url: string): '_blank' | undefined {
  return url.startsWith('whatsapp://') ? undefined : '_blank';
}

export function openWhatsAppUrl(url: string): void {
  if (typeof window === 'undefined' || !url) return;
  if (url.startsWith('whatsapp://')) {
    window.location.href = url;
  } else {
    window.open(url, '_blank');
  }
}

export interface ResolvedWhatsAppContact {
  contact: string;       // raw or cleaned contact (phone or @username)
  cleanForUrl: string;   // formatted for wa.me URL
  isUsername: boolean;   // true if username
  display: string;       // user-friendly display (e.g. "@username" or formatted phone)
  type: 'parent' | 'student' | 'none';
  hasContact: boolean;   // true if any contact exists
}

export interface ResolveContactOptions {
  /** Review20 #24: parent-only messages (payment reminders, MCP
   * parent reports) must never fall back to the student's number. */
  parentOnly?: boolean;
  quickParentPhone?: string | null;
  quickStudentPhone?: string | null;
  defaultPhone?: string | null;
  preferStudent?: boolean;
  targetRecipient?: 'parent' | 'student' | 'auto';
}

/**
 * Resolves the best WhatsApp contact for a student with smart fallback:
 * Supports targetRecipient ('student' | 'parent') or preferStudent flag.
 * Parent Phone > Parent Username > Student Phone > Student Username > Quick Fallbacks.
 * Ensures if student is targeted, student phone/username is used first!
 */
export function resolveStudentWhatsAppContact(
  student?: {
    parentPhone?: string | null;
    parentUsername?: string | null;
    parentContactType?: string | null;
    studentPhone?: string | null;
    studentUsername?: string | null;
    studentContactType?: string | null;
  } | null,
  fallback?: ResolveContactOptions
): ResolvedWhatsAppContact {
  const isMeaningful = (val?: string | null): boolean => {
    if (!val) return false;
    const t = val.trim();
    return t !== '' && t !== '-' && t !== '—' && t.toLowerCase() !== 'null' && t.toLowerCase() !== 'undefined';
  };

  const shouldPreferStudent = Boolean(fallback?.preferStudent || fallback?.targetRecipient === 'student');

  const sPhone = (student?.studentPhone && isMeaningful(student.studentPhone) ? student.studentPhone.trim() : '') ||
    (fallback?.quickStudentPhone && isMeaningful(fallback.quickStudentPhone) ? fallback.quickStudentPhone.trim() : '');
  const sUser = student?.studentUsername && isMeaningful(student.studentUsername) ? student.studentUsername.trim() : '';

  const pPhone = (student?.parentPhone && isMeaningful(student.parentPhone) ? student.parentPhone.trim() : '') ||
    (fallback?.quickParentPhone && isMeaningful(fallback.quickParentPhone) ? fallback.quickParentPhone.trim() : '');
  const pUser = student?.parentUsername && isMeaningful(student.parentUsername) ? student.parentUsername.trim() : '';

  // 1. If student is explicitly preferred or targeted, check student contact first!
  if (shouldPreferStudent && !fallback?.parentOnly) {
    if (sPhone) {
      const isUser = isWhatsAppUsername(sPhone) || student?.studentContactType === 'username';
      const clean = formatWhatsAppPhone(sPhone);
      if (isValidWhatsAppContact(clean, isUser)) return {
        contact: sPhone,
        cleanForUrl: clean,
        isUsername: isUser,
        display: formatContactDisplay(sPhone),
        type: 'student',
        hasContact: true
      };
    }
    if (sUser) {
      const clean = cleanWhatsAppUsername(sUser);
      if (isValidWhatsAppContact(clean, true)) return {
        contact: `@${clean}`,
        cleanForUrl: clean,
        isUsername: true,
        display: `@${clean}`,
        type: 'student',
        hasContact: true
      };
    }
  }

  // 2. Check parent phone
  if (pPhone) {
    const isUser = isWhatsAppUsername(pPhone) || student?.parentContactType === 'username';
    const clean = formatWhatsAppPhone(pPhone);
    if (isValidWhatsAppContact(clean, isUser)) return {
      contact: pPhone,
      cleanForUrl: clean,
      isUsername: isUser,
      display: formatContactDisplay(pPhone),
      type: 'parent',
      hasContact: true
    };
  }

  // 3. Check parent username
  if (pUser) {
    const clean = cleanWhatsAppUsername(pUser);
    if (isValidWhatsAppContact(clean, true)) return {
      contact: `@${clean}`,
      cleanForUrl: clean,
      isUsername: true,
      display: `@${clean}`,
      type: 'parent',
      hasContact: true
    };
  }

  // 4. Fallback to student phone if not checked yet
  if (!shouldPreferStudent && !fallback?.parentOnly && sPhone) {
    const isUser = isWhatsAppUsername(sPhone) || student?.studentContactType === 'username';
    const clean = formatWhatsAppPhone(sPhone);
    if (isValidWhatsAppContact(clean, isUser)) return {
      contact: sPhone,
      cleanForUrl: clean,
      isUsername: isUser,
      display: formatContactDisplay(sPhone),
      type: 'student',
      hasContact: true
    };
  }

  // 5. Fallback to student username
  if (!shouldPreferStudent && !fallback?.parentOnly && sUser) {
    const clean = cleanWhatsAppUsername(sUser);
    if (isValidWhatsAppContact(clean, true)) return {
      contact: `@${clean}`,
      cleanForUrl: clean,
      isUsername: true,
      display: `@${clean}`,
      type: 'student',
      hasContact: true
    };
  }

  // 6. Default fallback
  const dPhone = fallback?.defaultPhone && isMeaningful(fallback.defaultPhone) ? fallback.defaultPhone.trim() : '';
  if (dPhone) {
    const isUser = isWhatsAppUsername(dPhone);
    const clean = formatWhatsAppPhone(dPhone);
    if (isValidWhatsAppContact(clean, isUser)) return {
      contact: dPhone,
      cleanForUrl: clean,
      isUsername: isUser,
      display: formatContactDisplay(dPhone),
      type: 'parent',
      hasContact: true
    };
  }

  return {
    contact: '',
    cleanForUrl: '',
    isUsername: false,
    display: '',
    type: 'none',
    hasContact: false
  };
}

