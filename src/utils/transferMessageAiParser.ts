/**
 * AI transfer-message parser — Auto Payment Detection, Phase 1.5 (2026-12-11).
 *
 * Understands transfer messages (InstaPay + Vodafone Cash, Arabic or
 * English) WITHOUT memorising a fixed format per message: the message text
 * is sent to the SAME free-tier Gemini path the app already uses
 * (`generateAiText` in src/services/aiLogicService.ts — Firebase AI Logic,
 * Gemini Developer API, no API key, no second AI path), and the model must
 * answer with strict JSON. The answer is VALIDATED here — any invalid or
 * missing field means null, never a guess.
 *
 * Abdo approved this on 2026-12-11 ("سواء بالعربي أو الانجلش بقا كدة كدة
 * عندنا Ai يفهم" / "أيوة هي و كمان بتاعت الانستا باي"), superseding the
 * old plan rule "no external AI for messages" (plan §7/§13). Rules that
 * did NOT change: the full message text is NEVER stored (only the
 * extracted fields), and nothing is ever recorded as paid without the
 * teacher's one-tap confirmation.
 *
 * Behaviour:
 * - Inbound only: direction must be "inbound"; outbound/unknown → null.
 * - Channel must be instapay / vodafonecash / bank; "unknown" → null.
 * - Amount must be a positive number; 0 / missing / non-numeric → null.
 * - Sender name + reference (dedup key) are required; a Vodafone Cash
 *   result without a valid sender phone → null (the phone is the wallet
 *   sender's identity).
 * - Currency, when the model reports one, must be EGP; otherwise null.
 * - AI unavailable / offline / quota / invalid JSON → null. The caller
 *   (autoPaymentDetectionService) falls through to the regex parsers and
 *   never blocks the report flow.
 * - The model is injected (`generateText`) so tests mock it; the real
 *   Gemini API is NEVER called from tests.
 */

import { generateAiText } from '../services/aiLogicService';
import { normalizeSearchText } from './nameUtils';
import { normalizeArabicIndicDigits, parseAmountText } from './instapaySmsParser';
import { isEgyptianMobile, normalizePhoneDigits } from './vodafoneCashSmsParser';

export type AiTransferChannel = 'instapay' | 'vodafonecash' | 'bank' | 'unknown';

export type AiTransferDirection = 'inbound' | 'outbound' | 'unknown';

export interface AiParsedTransfer {
  source: 'instapay' | 'vodafonecash' | 'bank';
  amount: number;
  senderName: string;
  senderNameNormalized: string;
  /** Sender wallet phone (Vodafone Cash), 11 digits starting with 01. */
  senderPhone?: string;
  /** Receiving wallet number (Vodafone Cash), when the message states it. */
  walletNumber?: string;
  /** Last 4 digits of the receiving account (InstaPay), when stated. */
  accountLast4?: string;
  /** Reference / transaction id — the dedup key. */
  reference: string;
  transferDateIso: string;
  /** Filled in by the caller from the real SMS sender ID. */
  senderId: string;
  parsedBy: 'ai';
}

export type AiGenerateText = (prompt: string) => Promise<string>;

/**
 * Strict prompt: the model extracts ONLY what the message states, in
 * JSON only. "null" for anything not stated — never a guess, never a
 * value copied from an example. Works for Arabic and English messages.
 */
export function buildTransferMessagePrompt(messageText: string): string {
  return [
    'You parse ONE money-transfer notification SMS (Arabic or English) for a teacher in Egypt.',
    'Extract ONLY what this message states. Never guess, never invent, never copy values from any example.',
    'Reply with JSON ONLY, no other text, no markdown fences, exactly this shape:',
    '{"channel":"instapay|vodafonecash|bank|unknown","direction":"inbound|outbound|unknown","amount":number|null,"currency":"EGP"|null,"senderName":string|null,"senderPhone":string|null,"walletNumber":string|null,"accountLast4":string|null,"reference":string|null,"dateTime":string|null}',
    'Rules:',
    '1. channel: "instapay" for InstaPay / instant-transfer bank messages, "vodafonecash" for Vodafone Cash wallet messages, "bank" for any other bank transfer message, "unknown" if it is not a transfer message at all.',
    '2. direction: "inbound" ONLY when the money was RECEIVED into the teacher\'s account/wallet (Arabic: تم استلام / إلى حسابك / على رقم محفظتك; English: received / credited to your account/wallet). "outbound" when the teacher SENT money. "unknown" when unclear.',
    '3. amount: the transferred amount as a plain number (no currency symbol, no commas). null when not stated. 0 is not a transfer amount.',
    '4. currency: "EGP" when the message states Egyptian pounds (جنيه / جم / EGP / LE). null when not stated.',
    '5. senderName: the full name of the person who sent the money, exactly as written. null when not stated.',
    '6. senderPhone: the sender\'s 11-digit Egyptian mobile (starts with 01) when stated, digits only. null otherwise.',
    '7. walletNumber: the receiving wallet number when the message states it. null otherwise.',
    '8. accountLast4: the last 4 digits of the receiving account when the message states them (e.g. "account ending ****3322"). null otherwise.',
    '9. reference: the transaction/reference number exactly as written (letters and/or digits). null when not stated.',
    '10. dateTime: the transaction date and time as written in the message (keep the original format, e.g. "11-12-2026 09:59" or "14:42 26-11-01"). null when not stated.',
    '11. If the message is not a transfer notification at all (OTP, ad, greeting, ordinary chat), answer channel "unknown", direction "unknown" and null for every other field.',
    'Message:',
    '---',
    messageText.trim(),
    '---',
  ].join('\n');
}

/** Strips markdown fences the model may wrap around its JSON answer. */
export function stripAiJsonFences(text: string): string {
  return String(text || '')
    .replace(/^```[a-zA-Z]*\s*$/gm, '')
    .replace(/```$/gm, '')
    .trim();
}

const pad2 = (n: number) => String(n).padStart(2, '0');

function fallbackIso(fallbackMs: number): string {
  const d = new Date(fallbackMs);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}:00`;
}

/**
 * Normalizes the model's dateTime string into "YYYY-MM-DDTHH:MM:00".
 * Understands ISO, DD-MM-YYYY HH:MM, YYYY-MM-DD HH:MM, YY-MM-DD HH:MM,
 * "HH:MM YY-MM-DD" (Vodafone Cash shape) and DD/MM/YYYY HH:MM.
 * Anything else → the receive-time fallback.
 */
export function normalizeAiDateTime(raw: unknown, fallbackMs: number): string {
  const text = String(raw || '').trim();
  if (!text) return fallbackIso(fallbackMs);
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}T${iso[4]}:${iso[5]}:00`;
  const isoDateOnly = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoDateOnly) return `${isoDateOnly[1]}-${isoDateOnly[2]}-${isoDateOnly[3]}T00:00:00`;
  // Vodafone Cash shape, time first: "14:42 26-11-05" = 1 Nov 2026, 14:42.
  const timeFirstYmd = text.match(/^(\d{2}):(\d{2}) (\d{2})-(\d{2})-(\d{2})$/);
  if (timeFirstYmd) return `20${timeFirstYmd[3]}-${timeFirstYmd[4]}-${timeFirstYmd[5]}T${timeFirstYmd[1]}:${timeFirstYmd[2]}:00`;
  const dmy = text.match(/^(\d{2})[-/](\d{2})[-/](\d{4})(?:[T ](\d{2}):(\d{2}))?/);
  if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}T${dmy[4] || '00'}:${dmy[5] || '00'}:00`;
  const ymd = text.match(/^(\d{2})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
  if (ymd) return `20${ymd[1]}-${ymd[2]}-${ymd[3]}T${ymd[4] || '00'}:${ymd[5] || '00'}:00`;
  const timeOnly = text.match(/^(\d{2}):(\d{2})$/);
  if (timeOnly) {
    const d = new Date(fallbackMs);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${timeOnly[1]}:${timeOnly[2]}:00`;
  }
  return fallbackIso(fallbackMs);
}

function parseAiAmount(raw: unknown): number | null {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw <= 0) return null;
    return Math.round(raw * 100) / 100;
  }
  if (typeof raw === 'string') {
    const cleaned = normalizeArabicIndicDigits(raw.trim())
      .replace(/[٬,]/g, '')
      .replace(/[٫]/g, '.')
      .replace(/\s+/g, '');
    if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
    const value = Number(cleaned);
    if (!Number.isFinite(value) || value <= 0) return null;
    return Math.round(value * 100) / 100;
  }
  return null;
}

function cleanAiString(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  return value ? value : null;
}

/**
 * P2-15: canonical dedup form of a transfer reference — Arabic-Indic
 * digits folded to ASCII, lower-cased, every non-alphanumeric
 * separator dropped. The AI may return "AB-123" / "ab 123" for the
 * same transaction the regex parser reads as "ab123"; without one
 * canonical form the dedup missed and the same transfer could be
 * confirmed twice.
 */
export function normalizeTransferReference(raw: unknown): string {
  return normalizeArabicIndicDigits(String(raw ?? ''))
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Cross-checks extracted fields against the message text itself
 * (review16 #2): the model can hallucinate an amount/reference/name
 * that never appears in the SMS, and the teacher's confirmation tap
 * must not be the only guard. Amount must equal a number token in
 * the message (Arabic-Indic digits and ٬/٫ separators normalized the
 * same way the regex parsers read them); reference must appear in
 * canonical form; sender name must appear after the same search
 * normalization used for matching. Returns false on any mismatch.
 */
function aiFieldsAppearInMessage(
  messageText: string,
  fields: { amount: number; reference: string; senderName: string; senderPhone: string | null }
): boolean {
  const normalized = normalizeArabicIndicDigits(messageText)
    .replace(/[٬]/g, ',')
    .replace(/[٫]/g, '.');
  const amountTokens = normalized.match(/\d[\d,]*(?:\.\d+)?/g) || [];
  if (!amountTokens.some((token) => parseAmountText(token) === fields.amount)) return false;
  if (!normalizeTransferReference(messageText).includes(fields.reference)) return false;
  const collapse = (s: string) => normalizeSearchText(s).replace(/\s+/g, ' ').trim();
  if (!collapse(messageText).includes(collapse(fields.senderName))) return false;
  // The wallet sender phone is the sender identity — a hallucinated
  // one would misattribute the transfer, so it must appear too.
  if (fields.senderPhone && !normalizePhoneDigits(messageText).includes(fields.senderPhone)) {
    return false;
  }
  return true;
}

/**
 * Validates one parsed model answer. Returns the transfer or null —
 * never a partial/guessed transfer. When `messageText` is given (the
 * production path always passes it), the extracted amount /
 * reference / sender name / sender phone are cross-checked against
 * the message and a mismatch means null (caller falls to regex).
 * Optional walletNumber/accountLast4 that do not appear in the
 * message are dropped, not trusted.
 */
export function validateAiTransferJson(
  rawText: string,
  senderId: string,
  receivedAtMs: number = Date.now(),
  messageText?: string
): AiParsedTransfer | null {
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(stripAiJsonFences(rawText)) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;

  const channel = parsed.channel;
  if (channel !== 'instapay' && channel !== 'vodafonecash' && channel !== 'bank') {
    return null;
  }
  if (parsed.direction !== 'inbound') return null;

  const amount = parseAiAmount(parsed.amount);
  if (amount === null) return null;

  const currency = cleanAiString(parsed.currency);
  if (currency && !/^(egp|le|جنيه|جم|egyptian pounds?)$/i.test(currency)) return null;

  const senderName = cleanAiString(parsed.senderName);
  if (!senderName) return null;

  const referenceRaw = cleanAiString(parsed.reference);
  const reference = referenceRaw ? normalizeTransferReference(referenceRaw) : '';
  if (!reference) return null;

  const senderPhoneRaw = cleanAiString(parsed.senderPhone);
  const senderPhone = senderPhoneRaw ? normalizePhoneDigits(senderPhoneRaw).slice(0, 11) : null;
  if (senderPhone && !isEgyptianMobile(senderPhone)) return null;
  // A wallet transfer without the sender's phone has no sender identity.
  if (channel === 'vodafonecash' && !senderPhone) return null;

  const walletRaw = cleanAiString(parsed.walletNumber);
  let walletNumber = walletRaw ? normalizePhoneDigits(walletRaw).slice(0, 11) : null;
  if (walletNumber && !isEgyptianMobile(walletNumber)) return null;

  const last4Raw = cleanAiString(parsed.accountLast4);
  let accountLast4 = last4Raw ? normalizeArabicIndicDigits(last4Raw).replace(/\D/g, '').slice(-4) : null;
  if (last4Raw && (!accountLast4 || accountLast4.length !== 4)) return null;

  if (messageText !== undefined) {
    if (!aiFieldsAppearInMessage(messageText, { amount, reference, senderName, senderPhone })) {
      return null;
    }
    // Optional fields: drop (never trust) values absent from the text.
    const messageDigits = normalizePhoneDigits(messageText);
    if (walletNumber && !messageDigits.includes(walletNumber)) walletNumber = null;
    if (accountLast4 && !messageDigits.includes(accountLast4)) accountLast4 = null;
  }

  return {
    source: channel,
    amount,
    senderName,
    senderNameNormalized: normalizeSearchText(senderName),
    ...(senderPhone ? { senderPhone } : {}),
    ...(walletNumber ? { walletNumber } : {}),
    ...(accountLast4 ? { accountLast4 } : {}),
    reference,
    transferDateIso: normalizeAiDateTime(parsed.dateTime, receivedAtMs),
    senderId: (senderId || '').trim(),
    parsedBy: 'ai',
  };
}

export interface AiParseOptions {
  /** Injected text generator (tests pass a mock; default is the free Gemini path). */
  generateText?: AiGenerateText;
  /** Real SMS sender ID, carried through onto the result. */
  senderId?: string;
  /** Phone receive time, used when the message carries no date. */
  receivedAtMs?: number;
}

/**
 * Sends one transfer message to the free Gemini path and returns the
 * validated structured transfer — or null when the AI is unavailable,
 * fails, or its answer is invalid/incomplete. Never throws for AI
 * failures: the caller falls through to the regex parsers.
 */
export async function parseTransferMessageWithAi(
  messageText: string,
  opts: AiParseOptions = {}
): Promise<AiParsedTransfer | null> {
  const text = (messageText || '').trim();
  if (!text) return null;
  const generateText = opts.generateText ?? generateAiText;
  let raw: string;
  try {
    raw = await generateText(buildTransferMessagePrompt(text));
  } catch {
    return null;
  }
  if (!raw || !raw.trim()) return null;
  return validateAiTransferJson(raw, opts.senderId || '', opts.receivedAtMs ?? Date.now(), text);
}
