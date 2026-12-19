/**
 * InstaPay SMS parser — Auto Payment Detection, Phase 1 (2026-12-11),
 * content-based since 2026-12-11 (CIB fix).
 *
 * Parses inbound InstaPay transfer SMS on-device only. Pure functions, no
 * storage, no network, no AI. Only extracted fields ever leave this module
 * (the full message text is never stored — see
 * src/services/autoPaymentDetectionService.ts).
 *
 * Real-format fixture (ANONYMISED — the reference / account digits below
 * are invented test values, never the real ones from the plan):
 *   «يرجى العلم انه تم تنفيذ تحويل لحظي بمبلغ 100.00 جم إلى حسابك المنتهي
 *    بـ ********7788 من أحمد محمد علي حسن برقم مرجعي ab12cd34ef56
 *    بتاريخ 11-12-2026 09:59 للمزيد، برجاء الاتصال بـ 19666»
 *
 * Rules (plan §2/§5/§7):
 * - Inbound only: «إلى حسابك» = وارد. «من حسابك» = صادر → rejected.
 * - Amount accepts 100 / 100.00 / 1,200.00 and Arabic-Indic digits (١٢٠٠).
 * - Reference is alphanumeric (not digits-only) — the dedup key.
 * - Amount 0 never matches / never parses as a transfer.
 *
 * Content-based detection (2026-12-11, CIB fix): there is NO sender
 * named "InstaPay" on the teacher's phone — every InstaPay notification
 * arrives from his bank (CIB, sender ID "CIB"). The old sender-ID
 * whitelist dropped all of them before the parser ever ran, so InstaPay
 * scans returned zero while Vodafone Cash (whose sender IDs do exist)
 * worked. Detection is now purely content-based: a message is an
 * InstaPay transfer when its BODY matches the strict instant-transfer
 * shape below (amount + inbound + sender name + reference), whatever
 * the sender ID is. The sender-ID list below is kept only as a legacy
 * helper and is no longer a gate anywhere.
 */

import { normalizeSearchText } from './nameUtils';

export type InstaPayTransferSource = 'instapay';

export interface ParsedInstaPayTransfer {
  source: InstaPayTransferSource;
  /** Amount in EGP, always > 0. */
  amount: number;
  /** Sender name exactly as written in the SMS. */
  senderName: string;
  /** Normalized sender name (tashkeel/alef/ya/teh unified) for matching. */
  senderNameNormalized: string;
  /** Alphanumeric reference, lower-cased — the dedup key. */
  reference: string;
  /** Transfer date/time from the message (ISO), or the receive time. */
  transferDateIso: string;
  /** Last 4 digits of the receiving account, when present. */
  accountLast4?: string;
  /** Raw sender ID the SMS arrived from (e.g. "InstaPay"). */
  senderId: string;
}

export type InstaPayParseFailureReason =
  | 'not_a_transfer'
  | 'outbound'
  | 'unknown_direction'
  | 'missing_amount'
  | 'zero_amount'
  | 'missing_sender_name'
  | 'missing_reference';

export type InstaPayParseResult =
  | { ok: true; transfer: ParsedInstaPayTransfer }
  | { ok: false; reason: InstaPayParseFailureReason };

/**
 * Legacy InstaPay sender IDs (Phase 1). No sender named "InstaPay" exists
 * on the teacher's phone — InstaPay notifications arrive from his bank
 * (CIB) — so this list is NO LONGER A GATE anywhere. It is kept only so
 * old callers/tests can still recognise the historical IDs; detection is
 * content-based (see parseInstaPaySmsBody).
 */
export const KNOWN_INSTAPAY_SENDER_IDS: readonly string[] = [
  'instapay',
  'ipay',
  'insta pay',
];

/** Legacy helper: true when the SMS sender ID is a historical InstaPay sender. Not a gate. */
export function isKnownInstaPaySender(senderId?: string | null): boolean {
  if (!senderId) return false;
  const normalized = senderId.trim().toLowerCase().replace(/[\s_-]+/g, ' ');
  return KNOWN_INSTAPAY_SENDER_IDS.some(
    (known) => normalized === known || normalized.includes(known)
  );
}

/** Converts Arabic-Indic (٠-٩) and Persian (۰-۹) digits to ASCII 0-9. */
export function normalizeArabicIndicDigits(text: string): string {
  return (text || '')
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
 * Parses an amount string that may use '.' as decimal separator and ','
 * as thousands separator, or Arabic-Indic digits. A lone ',' followed by
 * 1–2 digits is read as a decimal separator (100,50 → 100.50); followed
 * by exactly 3 digits it is a thousands separator (1,200 → 1200).
 * Returns null when the text is not a parseable positive number.
 */
export function parseAmountText(raw: string | undefined | null): number | null {
  if (!raw) return null;
  let text = normalizeArabicIndicDigits(raw.trim())
    .replace(/[٬]/g, ',') // Arabic thousands separator
    .replace(/[٫]/g, '.') // Arabic decimal separator
    .replace(/\s+/g, '');
  if (!/^\d[\d,.]*\d$|^\d$/.test(text)) return null;
  if (text.includes('.') && text.includes(',')) {
    // 1,200.00 — commas are thousands separators.
    text = text.replace(/,/g, '');
  } else if (text.includes(',')) {
    const parts = text.split(',');
    if (parts.length === 2 && parts[1].length <= 2) {
      // 100,50 — decimal comma.
      text = `${parts[0]}.${parts[1]}`;
    } else {
      text = text.replace(/,/g, '');
    }
  }
  const value = Number(text);
  if (!Number.isFinite(value) || value < 0) return null;
  return Math.round(value * 100) / 100;
}

// Review21: Arabic thousands (٬) / decimal (٫) separators belong in
// the capture too — parseAmountText already understands them, but the
// regex stopped before them and the whole transfer failed to parse.
const AMOUNT_RE = /بمبلغ\s*([0-9٠-٩۰-۹][0-9٠-٩۰-۹,.,٬٫]*)\s*جم/;
const SENDER_NAME_RE = /من\s+(.+?)\s+برقم مرجعي/;
const REFERENCE_RE = /برقم مرجعي\s*([A-Za-z0-9]+)/;
const DATE_RE = /بتاريخ\s*(\d{2})-(\d{2})-(\d{4})\s+(\d{2}):(\d{2})/;
const ACCOUNT_LAST4_RE = /المنتهي بـ\s*\*+\s*(\d{4})/;

function messageDateToIso(match: RegExpMatchArray | null, fallbackMs: number): string {
  if (match) {
    const [, dd, mm, yyyy, hh, min] = match;
    // Review21: an impossible date (99-99-2026) must not be stored as
    // a bogus ISO string — fall back to the receive time.
    const probe = new Date(Number(yyyy), Number(mm) - 1, Number(dd), Number(hh), Number(min));
    if (probe.getFullYear() === Number(yyyy) && probe.getMonth() === Number(mm) - 1
      && probe.getDate() === Number(dd) && probe.getHours() === Number(hh)
      && probe.getMinutes() === Number(min)) {
      return `${yyyy}-${mm}-${dd}T${hh}:${min}:00`;
    }
  }
  const d = new Date(fallbackMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`;
}

/**
 * Parses one SMS by CONTENT only — the sender ID is never a gate (the
 * teacher's InstaPay notices arrive from his bank, sender "CIB", and no
 * "InstaPay" sender exists on his phone). `receivedAtMs` is the phone's
 * receive time, used only as a fallback when the message carries no date.
 * A message parses only when it matches the strict instant-transfer
 * shape: «تحويل لحظي» + «إلى حسابك» + amount + sender name + reference.
 * This is the OFFLINE FALLBACK for the AI-first path (see
 * parseTransferMessage in autoPaymentDetectionService) — never primary.
 */
export function parseInstaPaySmsBody(
  body: string | undefined | null,
  receivedAtMs: number = Date.now()
): InstaPayParseResult {
  const text = (body || '').trim();
  if (!text || !/تحويل/.test(text)) {
    return { ok: false, reason: 'not_a_transfer' };
  }
  // Direction is decided by the preposition, never by the word «تحويل»
  // alone (plan §2): «إلى حسابك» = inbound, «من حسابك» = outbound.
  const inbound = /إلى حسابك|الي حسابك/.test(text);
  const outbound = /من حسابك/.test(text);
  if (outbound && !inbound) return { ok: false, reason: 'outbound' };
  if (!inbound) return { ok: false, reason: 'unknown_direction' };

  const amountMatch = text.match(AMOUNT_RE);
  if (!amountMatch) return { ok: false, reason: 'missing_amount' };
  const amount = parseAmountText(amountMatch[1]);
  if (amount === null) return { ok: false, reason: 'missing_amount' };
  // 0 never matches, never parses as a transfer (plan §5, durable rule).
  if (amount <= 0) return { ok: false, reason: 'zero_amount' };

  const nameMatch = text.match(SENDER_NAME_RE);
  const senderName = (nameMatch?.[1] || '').trim().replace(/[،,؛;.\s]+$/u, '').trim();
  if (!senderName) return { ok: false, reason: 'missing_sender_name' };

  const refMatch = text.match(REFERENCE_RE);
  const reference = (refMatch?.[1] || '').trim().toLowerCase();
  if (!reference) return { ok: false, reason: 'missing_reference' };

  const accountLast4 = text.match(ACCOUNT_LAST4_RE)?.[1];
  const transferDateIso = messageDateToIso(text.match(DATE_RE), receivedAtMs);

  return {
    ok: true,
    transfer: {
      source: 'instapay',
      amount,
      senderName,
      senderNameNormalized: normalizeSearchText(senderName),
      reference,
      transferDateIso,
      ...(accountLast4 ? { accountLast4 } : {}),
      senderId: '',
    },
  };
}

/**
 * Lightweight Arabic instant-transfer markers — the cheap offline gate
 * that decides whether a message may reach the AI layer at all. This
 * is NOT a parse: it only checks the two wording markers («تحويل لحظي»
 * + «إلى حسابك»). The full strict parse (amount + sender + reference)
 * lives in parseInstaPaySmsBody and is the offline FALLBACK when the
 * AI is unavailable — never the primary path.
 */
export function hasInstaPayArabicMarkers(body: string | undefined | null): boolean {
  const text = (body || '').trim();
  if (!text) return false;
  return /تحويل لحظي/.test(text) && /إلى حسابك|الي حسابك/.test(text);
}

/**
 * English InstaPay wording markers. No real English bank message has
 * been collected yet, so English has no regex parser — this is only the
 * strict gate that lets an English-looking instant-transfer message
 * reach the AI layer (which understands English); the AI answer is
 * still fully validated and any failure means null, never a guess.
 */
export function hasInstaPayEnglishMarkers(body: string | undefined | null): boolean {
  const text = (body || '').trim().toLowerCase();
  if (!text) return false;
  return (
    /instant transfer/.test(text) &&
    /to your (account|wallet)/.test(text) &&
    /reference/.test(text) &&
    /\d/.test(text)
  );
}

/** True when the body is an InstaPay transfer by content (Arabic strict parse, or English markers for the AI path). */
export function isInstaPayTransferBody(body: string | undefined | null): boolean {
  return parseInstaPaySmsBody(body).ok || hasInstaPayEnglishMarkers(body);
}

/**
 * Legacy wrapper kept for existing callers: parses by content, sender
 * ignored — the senderId is only carried onto the result for display.
 */
export function parseInstaPaySms(
  senderId: string | undefined | null,
  body: string | undefined | null,
  receivedAtMs: number = Date.now()
): InstaPayParseResult {
  const result = parseInstaPaySmsBody(body, receivedAtMs);
  if (!result.ok) return result;
  return {
    ok: true,
    transfer: { ...result.transfer, senderId: (senderId || '').trim() },
  };
}

/** Convenience wrapper returning the transfer or null. */
export function parseInstaPaySmsOrNull(
  senderId: string | undefined | null,
  body: string | undefined | null,
  receivedAtMs: number = Date.now()
): ParsedInstaPayTransfer | null {
  const result = parseInstaPaySms(senderId, body, receivedAtMs);
  return result.ok ? result.transfer : null;
}
