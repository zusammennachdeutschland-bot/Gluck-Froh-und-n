/**
 * Vodafone Cash SMS parser — Auto Payment Detection, Phase 1.5 (2026-12-11).
 *
 * Parses inbound Vodafone Cash transfer SMS on-device only. Pure
 * functions, no storage, no network, no AI. Only extracted fields ever
 * leave this module (the full message text is never stored — see
 * src/services/autoPaymentDetectionService.ts).
 *
 * Real-format fixture (ANONYMISED — every value below is invented test
 * data in the real message shape; never the real phone numbers, names or
 * transaction id from Abdo's message):
 *   «تم استلام مبلغ 300 جنيه من رقم 01000000001 المسجل بإسم أحمد محمد علي
 *    حسن على رقم محفظتك 01000000002. رصيدك الحالي: 1500.50 جنيه.
 *    تاريخ العملية: 14:42 26-11-05. رقم العملية: 012345678901»
 *
 * Rules (plan §2/§5/§7, Vodafone Cash shape):
 * - Inbound only: «تم استلام» = received. «تم تحويل» / «تم إرسال» =
 *   sent → rejected.
 * - Amount accepts 300 / 300.00 / 1,200.00 and Arabic-Indic digits (٣٠٠).
 * - Transaction id is the 12-digit «رقم العملية» — the dedup key.
 * - Sender phone (11 digits) is the sender identity for wallets.
 * - The post-transaction balance («رصيدك الحالي») is read and IGNORED.
 * - The message date «تاريخ العملية: HH:MM YY-MM-DD» is read as
 *   year-month-day (26-11-01 = 1 Nov 2026); a DD-MM-YYYY shape is also
 *   accepted. The exact year convention is flagged for on-device
 *   verification (see the build record).
 * - Amount 0 never matches / never parses as a transfer.
 * - Sender must be a whitelisted Vodafone Cash sender ID; anything else
 *   is ignored entirely (never stored).
 */

import { normalizeSearchText } from './nameUtils';
import { normalizeArabicIndicDigits, parseAmountText } from './instapaySmsParser';

export type VodafoneCashTransferSource = 'vodafonecash';

export interface ParsedVodafoneCashTransfer {
  source: VodafoneCashTransferSource;
  /** Amount in EGP, always > 0. */
  amount: number;
  /** Sender name exactly as written in the SMS (Arabic or Latin). */
  senderName: string;
  /** Normalized sender name (tashkeel/alef/ya/teh unified) for matching. */
  senderNameNormalized: string;
  /** Sender wallet phone, 11 digits starting with 01 — the sender identity. */
  senderPhone: string;
  /** Receiving wallet number (Abdo's wallet) from the message. */
  walletNumber: string;
  /** Transaction id («رقم العملية»), digits — the dedup key. */
  reference: string;
  /** Transfer date/time from the message (ISO), or the receive time. */
  transferDateIso: string;
  /** Raw sender ID the SMS arrived from (e.g. "VF-Cash"). */
  senderId: string;
}

export type VodafoneCashParseFailureReason =
  | 'unknown_sender'
  | 'not_a_transfer'
  | 'outbound'
  | 'unknown_direction'
  | 'missing_amount'
  | 'zero_amount'
  | 'missing_sender_name'
  | 'missing_sender_phone'
  | 'missing_wallet_number'
  | 'missing_reference';

export type VodafoneCashParseResult =
  | { ok: true; transfer: ParsedVodafoneCashTransfer }
  | { ok: false; reason: VodafoneCashParseFailureReason };

/**
 * Whitelisted Vodafone Cash sender IDs (Phase 1.5).
 *
 * The SMS sender IDs for Vodafone Cash notifications are documented by
 * the independent Masareef tracker as: VODAFONECASH, VFCASH, VF-CASH and
 * VODAFONE (https://www.mohamedgado.com/projects/masareef/banks/en/vodafone-cash
 * — "SMS sender name: VODAFONECASH VFCASH VF-CASH VODAFONE").
 * That is a third-party source, NOT Vodafone's own documentation, so the
 * exact sender ID on Abdo's phone is still owed an on-device check:
 * the real VF Cash SMS on his phone shows which of these four it is.
 * The bare "vodafone" entry is kept because it is documented, but the
 * parser below still requires the exact VF Cash message shape, so a
 * generic Vodafone promo from that sender can never parse as a transfer.
 */
export const KNOWN_VODAFONE_CASH_SENDER_IDS: readonly string[] = [
  'vodafonecash',
  'vfcash',
  'vf-cash',
  'vodafone',
];

/** True when the SMS sender ID is a known Vodafone Cash sender. */
export function isKnownVodafoneCashSender(senderId?: string | null): boolean {
  if (!senderId) return false;
  // Team15: exact match after removing separators only. The old
  // substring check let any sender CONTAINING "vodafone"
  // ("NotVodafone", "VodafoneEgyptPromo") through the whitelist.
  const compact = senderId.trim().toLowerCase().replace(/[\s_-]+/g, '');
  return KNOWN_VODAFONE_CASH_SENDER_IDS.some(
    (known) => compact === known.replace(/[\s_-]+/g, '')
  );
}

/** Normalizes a phone fragment to ASCII digits, keeping digits only. */
export function normalizePhoneDigits(raw: string | undefined | null): string {
  return normalizeArabicIndicDigits(raw || '').replace(/\D/g, '');
}

/** True for an 11-digit Egyptian mobile starting with 01. */
export function isEgyptianMobile(digits: string): boolean {
  return /^01\d{9}$/.test(digits);
}

/**
 * CROSS165-X10: fold Egyptian country-code prefixes to the local
 * 01… form (mirrors foldEgyptianPhone in transferMessageAiParser,
 * which the AI path already used). The regex fallback sliced the
 * first 11 digits, so a +20/0020 sender or wallet number failed
 * isEgyptianMobile and the whole offline parse died.
 */
export function foldEgyptianPhoneDigits(raw: string | undefined | null): string {
  let digits = normalizePhoneDigits(raw);
  if (digits.startsWith('0020')) digits = digits.slice(4);
  else if (digits.startsWith('20') && digits.length === 12) digits = digits.slice(2);
  if (/^1\d{9}$/.test(digits)) digits = `0${digits}`;
  // R29: never truncate — a 12-digit sender sliced to 11 became a
  // different valid-looking wallet identity. Extra digits stay and
  // fail isEgyptianMobile, so the parse rejects instead of guessing.
  return digits;
}

// R29: colon/space-grouped amount, على محفظتك wallet, space/hyphen
// grouped txn id captured whole (truncating 0123 4567… to "0123"
// collided dedup keys), txn label without colon.
const AMOUNT_RE = /مبلغ\s*:?\s*([0-9٠-٩۰-۹][0-9٠-٩۰-۹,.,٬٫]*(?:\s\d{3})*)\s*(?:جنيه|جم|ج\.م\.?)/;
const SENDER_PHONE_RE = /من رقم\s*(\+?[0-9٠-٩۰-۹][0-9٠-٩۰-۹\s-]*)/;
const SENDER_NAME_RE = /المسجل\s+ب[إا]سم\s+(.+?)\s+على (?:رقم )?محفظتك/;
const WALLET_RE = /على (?:رقم )?محفظتك\s*(\+?[0-9٠-٩۰-۹][0-9٠-٩۰-۹\s-]*)/;
const TXN_RE = /رقم العملية\s*:?\s*([0-9٠-٩۰-۹]+(?:[\s-][0-9٠-٩۰-۹]+)*)/;
const stripArabicMarks = (t: string) => t.replace(/[ـً-ٰٟ]/g, '');
/** «تاريخ العملية: 14:42 26-11-01» — HH:MM then YY-MM-DD. The
 * (?!\d) guard is load-bearing (P3-37): without it this pattern
 * prefix-matches a DD-MM-YYYY date ("05-11-2026" → yy=05, dd=20)
 * and the DMY shape below never gets a chance. */
const DATE_YMD_RE = /تاريخ العملية:\s*(\d{2}):(\d{2})\s+(\d{2})-(\d{2})-(\d{2})(?!\d)/;
/** Fallback date shape «تاريخ العملية: 14:42 01-11-2026» — HH:MM DD-MM-YYYY. */
const DATE_DMY_RE = /تاريخ العملية:\s*(\d{2}):(\d{2})\s+(\d{2})-(\d{2})-(\d{4})(?!\d)/;

function messageDateToIso(
  ymd: RegExpMatchArray | null,
  dmy: RegExpMatchArray | null,
  fallbackMs: number
): string {
  if (!Number.isFinite(fallbackMs)) fallbackMs = Date.now();
  const valid = (yyyy: string, mm: string, dd: string, hh: string, min: string): string | null => {
    const [y, mo, d, h, mi] = [yyyy, mm, dd, hh, min].map(Number);
    if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
    const date = new Date(y, mo - 1, d, h, mi);
    if (date.getFullYear() !== y || date.getMonth() !== mo - 1 || date.getDate() !== d) return null;
    // Team15: mirror the AI parser's proximity window (-90d / +2d
    // vs receive time) — a far-off message date must not become
    // the payment's paidDate; fall back to the receive time.
    const deltaMs = date.getTime() - fallbackMs;
    if (deltaMs > 2 * 24 * 60 * 60 * 1000 || deltaMs < -90 * 24 * 60 * 60 * 1000) return null;
    return `${yyyy}-${mm}-${dd}T${hh}:${min}:00`;
  };
  // DMY first: its 4-digit year is unambiguous.
  if (dmy) {
    const [, hh, min, dd, mm, yyyy] = dmy;
    const iso = valid(yyyy, mm, dd, hh, min);
    if (iso) return iso;
  }
  if (ymd) {
    const [, hh, min, yy, mm, dd] = ymd;
    const iso = valid(`20${yy}`, mm, dd, hh, min);
    if (iso) return iso;
  }
  // Review23 round6: corrupt receive time must not stamp NaN dates.
  const d = new Date(Number.isFinite(fallbackMs) ? fallbackMs : Date.now());
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`;
}

/**
 * Parses one SMS. `receivedAtMs` is the phone's receive time, used only
 * as a fallback when the message carries no date.
 */
export function parseVodafoneCashSms(
  senderId: string | undefined | null,
  body: string | undefined | null,
  receivedAtMs: number = Date.now()
): VodafoneCashParseResult {
  const text = stripArabicMarks((body || '').trim());
  if (!isKnownVodafoneCashSender(senderId)) {
    return { ok: false, reason: 'unknown_sender' };
  }
  if (!text || !/مبلغ|جنيه/.test(text)) {
    return { ok: false, reason: 'not_a_transfer' };
  }
  // Direction: «تم استلام» = inbound. «تم تحويل» / «تم إرسال» = outbound.
  const inbound = /تم (?:استلام|الاستلام|الإستلام)/.test(text);
  const outbound = /تم (?:تحويل|إرسال|ارسال|خصم)/.test(text);
  // Team15: a sent-money marker anywhere wins — a message carrying
  // both «تم تحويل» and «تم استلام» is not a clean inbound parent
  // payment and must not reach the confirmation card as one.
  if (outbound) return { ok: false, reason: 'outbound' };
  if (!inbound) return { ok: false, reason: 'unknown_direction' };

  const amountMatch = text.match(AMOUNT_RE);
  if (!amountMatch) return { ok: false, reason: 'missing_amount' };
  const amount = parseAmountText(amountMatch[1]);
  if (amount === null) return { ok: false, reason: 'missing_amount' };
  // 0 never matches, never parses as a transfer (plan §5, durable rule).
  if (amount <= 0) return { ok: false, reason: 'zero_amount' };

  const phoneMatch = text.match(SENDER_PHONE_RE);
  const senderPhone = foldEgyptianPhoneDigits(phoneMatch?.[1]);
  if (!phoneMatch || !isEgyptianMobile(senderPhone)) {
    return { ok: false, reason: 'missing_sender_phone' };
  }

  const nameMatch = text.match(SENDER_NAME_RE);
  const senderName = (nameMatch?.[1] || '').trim().replace(/[،,؛;.\s]+$/u, '').trim();
  if (!senderName) return { ok: false, reason: 'missing_sender_name' };

  const walletMatch = text.match(WALLET_RE);
  const walletNumber = foldEgyptianPhoneDigits(walletMatch?.[1]);
  if (!walletMatch || !isEgyptianMobile(walletNumber)) {
    return { ok: false, reason: 'missing_wallet_number' };
  }

  const txnMatch = text.match(TXN_RE);
  const reference = normalizeArabicIndicDigits(txnMatch?.[1] || '').replace(/[^0-9]/g, '');
  if (!reference) return { ok: false, reason: 'missing_reference' };

  // Team15: the date may be written in Arabic-Indic digits.
  const digitText = normalizeArabicIndicDigits(text);
  const transferDateIso = messageDateToIso(
    digitText.match(DATE_YMD_RE),
    digitText.match(DATE_DMY_RE),
    receivedAtMs
  );

  return {
    ok: true,
    transfer: {
      source: 'vodafonecash',
      amount,
      senderName,
      senderNameNormalized: normalizeSearchText(senderName),
      senderPhone,
      walletNumber,
      reference,
      transferDateIso,
      senderId: (senderId || '').trim(),
    },
  };
}

/**
 * Lightweight inbound-transfer markers — the cheap offline gate that
 * decides whether a Vodafone-sender message may reach the AI layer
 * at all (review16 #3), mirroring hasInstaPayArabicMarkers. Without
 * it every Vodafone OTP/balance/promo was sent to the AI (external
 * exposure + quota burn). Arabic: «تم استلام» + «مبلغ» + a digit.
 * English: received + Vodafone Cash/wallet + a digit. Outbound
 * («تم تحويل») and non-transfer mail never pass. NOT a parse — the
 * full shape is still required by parseVodafoneCashSms / the
 * validated AI answer.
 */
export function hasVodafoneCashTransferMarkers(body: string | undefined | null): boolean {
  const text = stripArabicMarks((body || '').trim());
  if (!text || !/[0-9٠-٩۰-۹]/.test(text)) return false;
  if (/تم (?:تحويل|إرسال|ارسال|خصم)/.test(text)) return false;
  if (/تم (?:استلام|الاستلام|الإستلام)/.test(text) && /مبلغ/.test(text)) return true;
  const lower = text.toLowerCase();
  // R29: "you sent … recipient received it in their wallet" passed.
  if (/you sent|sent from|debited/.test(lower)) return false;
  return /received/.test(lower) && /(vodafone cash|wallet)/.test(lower);
}

/** Convenience wrapper returning the transfer or null. */
export function parseVodafoneCashSmsOrNull(
  senderId: string | undefined | null,
  body: string | undefined | null,
  receivedAtMs: number = Date.now()
): ParsedVodafoneCashTransfer | null {
  const result = parseVodafoneCashSms(senderId, body, receivedAtMs);
  return result.ok ? result.transfer : null;
}
