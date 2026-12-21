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
  const cleaned = String(text || '')
    .replace(/^```[a-zA-Z]*\s*$/gm, '')
    .replace(/```$/gm, '')
    .trim();
  // R29: prose around the JSON ("Here is the result: {...}") made
  // JSON.parse fail and dropped a real transfer to the regex path.
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  return start >= 0 && end > start ? cleaned.slice(start, end + 1) : cleaned;
}

const pad2 = (n: number) => String(n).padStart(2, '0');

function fallbackIso(fallbackMs: number): string {
  // R29: NaN/Infinity receive time stamped "NaN-NaN-NaN…" paidDate.
  const d = new Date(Number.isFinite(fallbackMs) ? fallbackMs : Date.now());
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}:00`;
}

/**
 * Normalizes the model's dateTime string into "YYYY-MM-DDTHH:MM:00".
 * Understands ISO, DD-MM-YYYY HH:MM, YYYY-MM-DD HH:MM, YY-MM-DD HH:MM,
 * "HH:MM YY-MM-DD" (Vodafone Cash shape) and DD/MM/YYYY HH:MM.
 * Anything else → the receive-time fallback.
 */
export function normalizeAiDateTime(raw: unknown, fallbackMs: number): string {
  if (!Number.isFinite(fallbackMs)) fallbackMs = Date.now();
  // R29: Arabic-Indic digits in the model's date fell to receive time.
  const text = normalizeArabicIndicDigits(String(raw || '').trim());
  if (!text) return fallbackIso(fallbackMs);
  // army22 #4 remainder: shape alone is not a date — '2026-13-99T99:99'
  // and far-future '2099-01-01' passed straight through. Validate the
  // components (real calendar day, 00-23/00-59) and proximity to the
  // receive time (scan window is 7 days; allow a generous 90 days back (retention)
  // and 2 days forward for clock/timezone skew), else fall back.
  const checked = (y: number, mo: number, d: number, hh: number, mm: number): string => {
    if (mo < 1 || mo > 12 || d < 1 || d > 31 || hh > 23 || mm > 59) return fallbackIso(fallbackMs);
    const dt = new Date(y, mo - 1, d, hh, mm, 0);
    if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) {
      return fallbackIso(fallbackMs);
    }
    const deltaMs = dt.getTime() - fallbackMs;
    if (deltaMs > 2 * 24 * 60 * 60 * 1000 || deltaMs < -90 * 24 * 60 * 60 * 1000) {
      return fallbackIso(fallbackMs);
    }
    return `${y}-${pad2(mo)}-${pad2(d)}T${pad2(hh)}:${pad2(mm)}:00`;
  };
  const iso = text.match(/^(\d{4})[-/](\d{2})[-/](\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/);
  if (iso) return checked(+iso[1], +iso[2], +iso[3], +iso[4], +iso[5]);
  const isoDateOnly = text.match(/^(\d{4})[-/](\d{2})[-/](\d{2})$/);
  if (isoDateOnly) return checked(+isoDateOnly[1], +isoDateOnly[2], +isoDateOnly[3], 0, 0);
  // Vodafone Cash shape, time first: "14:42 26-11-05" = 1 Nov 2026, 14:42.
  const timeFirstYmd = text.match(/^(\d{2}):(\d{2}) (\d{2})-(\d{2})-(\d{2})$/);
  if (timeFirstYmd) return checked(2000 + +timeFirstYmd[3], +timeFirstYmd[4], +timeFirstYmd[5], +timeFirstYmd[1], +timeFirstYmd[2]);
  const dmy = text.match(/^(\d{2})[-/](\d{2})[-/](\d{4})(?:[T ](\d{2}):(\d{2}))?/);
  if (dmy) return checked(+dmy[3], +dmy[2], +dmy[1], +(dmy[4] || 0), +(dmy[5] || 0));
  const ymd = text.match(/^(\d{2})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
  if (ymd) return checked(2000 + +ymd[1], +ymd[2], +ymd[3], +(ymd[4] || 0), +(ymd[5] || 0));
  const timeOnly = text.match(/^(\d{2}):(\d{2})$/);
  if (timeOnly) {
    const d = new Date(fallbackMs);
    return checked(d.getFullYear(), d.getMonth() + 1, d.getDate(), +timeOnly[1], +timeOnly[2]);
  }
  return fallbackIso(fallbackMs);
}

/**
 * army22 #4 remainder: fold Egyptian country-code prefixes before the
 * 11-digit check — '+201012345678' / '00201012345678' (exactly how
 * many SMS write it) became '20101234567', failed isEgyptianMobile
 * and killed the whole parse.
 */
export function foldEgyptianPhone(raw: string): string {
  let digits = normalizePhoneDigits(raw);
  if (digits.startsWith('0020')) digits = digits.slice(4);
  else if (digits.startsWith('20') && digits.length === 12) digits = digits.slice(2);
  if (/^1\d{9}$/.test(digits)) digits = `0${digits}`;
  // R29: never truncate — extra digits stay and fail the mobile
  // check instead of becoming a different valid-looking sender.
  return digits;
}

function parseAiAmount(raw: unknown): number | null {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw <= 0) return null;
    const rounded = Math.round(raw * 100) / 100;
    // R29: 0.004 rounded to a 0.00 "transfer" — 0 never parses.
    return rounded > 0 ? rounded : null;
  }
  if (typeof raw === 'string') {
    // R29: "٣٠٠ جنيه" / "300 EGP" / EU "1.200,50" were rejected;
    // strip currency words and let parseAmountText read grouping.
    const cleaned = normalizeArabicIndicDigits(raw.trim())
      .replace(/جنيهًا|جنيه|جم|ج\.م\.?|EGP|LE/gi, '')
      .trim();
    const value = parseAmountText(cleaned);
    if (value === null || value <= 0) return null;
    return value;
  }
  return null;
}

function cleanAiString(raw: unknown): string | null {
  // R29: the model often emits reference/phone/last4 as JSON numbers
  // (12345678901) — rejecting them dropped the whole transfer.
  if (typeof raw === 'number' && Number.isFinite(raw)) raw = String(raw);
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
  // R29: when the message states currency-adjacent amounts, the
  // transfer amount must be one of THOSE — matching only the year
  // (2026) or a phone fragment proved nothing.
  // R30 (R29 partial): the BALANCE/FEE amount is currency-adjacent
  // too ("رصيدك الحالي: 1500.50 جنيه", "رسوم العملية: 5 جنيه",
  // "your balance is 1500.50 EGP") — a model picking it over the
  // real 300 booked the balance as the transfer. A currency amount
  // labelled balance/fee (label close before it with no other
  // number in between, or right after it) is not a transfer
  // candidate. It still passes when the same value ALSO appears as
  // the transfer amount (balance coincidentally equals it, or the
  // transfer amount is stated without a currency word) — position,
  // not value, is excluded, so real transfers are not rejected.
  const nonTransferLabel = /(رصيد|balance|رسوم|مصاريف|عمولة|fees?|charges?)/gi;
  const isLabelledNonTransfer = (start: number, end: number): boolean => {
    const before = normalized.slice(Math.max(0, start - 48), start);
    let last: RegExpMatchArray | null = null;
    for (const m of before.matchAll(nonTransferLabel)) last = m;
    if (last && last.index !== undefined) {
      const between = before.slice(last.index + last[0].length);
      if (between.length <= 30 && !/\d/.test(between)) return true;
    }
    const after = normalized.slice(end, end + 28);
    return /^\s*(?:جنيه|جم|ج\.م|EGP|LE)?\s*[:\-]?\s*(رصيد|balance|رسوم|مصاريف|عمولة|fees?|charges?)\b/i.test(after);
  };
  const currencyOccurrences = [
    ...normalized.matchAll(/(\d[\d,.]*\d|\d)\s*(?:جنيه|جم|ج\.م|EGP|LE\b)/gi),
    ...normalized.matchAll(/(?:EGP|LE)\s*(\d[\d,.]*\d|\d)/gi),
  ].map((m) => {
    const start = (m.index ?? 0) + m[0].indexOf(m[1]);
    return { value: parseAmountText(m[1]), start, end: start + m[1].length };
  });
  const candidates = currencyOccurrences.filter((o) => !isLabelledNonTransfer(o.start, o.end));
  if (candidates.some((o) => o.value === fields.amount)) {
    // Transfer amount stated with its currency — proven.
  } else if (candidates.length > 0) {
    return false;
  } else {
    // No unlabelled currency amount: the amount must match a plain
    // number token that is not itself a labelled balance/fee token.
    const excludedRanges = currencyOccurrences
      .filter((o) => isLabelledNonTransfer(o.start, o.end))
      .map((o) => [o.start, o.end] as const);
    const plainHit = [...normalized.matchAll(/\d[\d,.]*\d|\d/g)].some((m) => {
      const start = m.index ?? 0;
      if (excludedRanges.some(([s, e]) => start >= s && start < e)) return false;
      return parseAmountText(m[0]) === fields.amount;
    });
    if (!plainHit) return false;
  }
  // army22 transfer validation: a short reference ("123") appears
  // inside almost any phone/account number — it cannot be the dedup
  // key, and substring-matching it proves nothing. Real references
  // are longer; require >= 6 canonical chars.
  if (fields.reference.length < 6) return false;
  if (!normalizeTransferReference(messageText).includes(fields.reference)) return false;
  // R30 (R29 partial): substring matching let a single token pass
  // from inside a longer word ("حمد" inside "أحمد") or from an
  // unrelated mention. The sender name must appear as whole words;
  // a ONE-word sender must additionally sit in sender context
  // (من / باسم / from / sender … before it, أرسل / sent after it) —
  // a real "من أحمد" still passes, a stray first name does not.
  const wordsOf = (s: string): string[] =>
    normalizeSearchText(s).match(/[\p{L}\p{N}]+/gu) || [];
  const messageWords = wordsOf(messageText);
  const senderWords = wordsOf(fields.senderName);
  if (senderWords.length === 0) return false;
  const occurrences: number[] = [];
  for (let i = 0; i + senderWords.length <= messageWords.length; i++) {
    if (senderWords.every((w, k) => messageWords[i + k] === w)) occurrences.push(i);
  }
  if (occurrences.length === 0) return false;
  if (senderWords.length === 1) {
    const beforeCues = new Set(['من', 'باسم', 'المرسل', 'مرسل', 'from', 'sender']);
    const afterCues = new Set(['ارسل', 'sent', 'transferred']);
    // Words allowed between cue and name ("من السيد أحمد",
    // "من رقم 0100 أحمد", "from Mr Ahmed") — a name word in
    // between means this token is the 2nd+ word of a stated full
    // name ("باسم أحمد محمد"), not a one-word sender.
    const betweenOk = new Set(['رقم', 'السيد', 'السيده', 'حساب', 'محفظه', 'mr', 'mrs', 'miss', 'account', 'number', 'phone']);
    const inSenderContext = occurrences.some((i) => {
      if (afterCues.has(messageWords[i + 1] || '')) return true;
      for (let d = 1; d <= 4 && i - d >= 0; d++) {
        if (!beforeCues.has(messageWords[i - d])) continue;
        const between = messageWords.slice(i - d + 1, i);
        if (between.every((w) => betweenOk.has(w) || /^\d+$/.test(w))) return true;
      }
      return false;
    });
    if (!inSenderContext) return false;
  }
  // The wallet sender phone is the sender identity — a hallucinated
  // one would misattribute the transfer, so it must appear too.
  if (fields.senderPhone) {
    const messageDigits = normalizePhoneDigits(messageText);
    const variants = [
      fields.senderPhone,
      `20${fields.senderPhone.slice(1)}`,
      `0020${fields.senderPhone.slice(1)}`
    ];
    if (!variants.some((v) => messageDigits.includes(v))) return false;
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

  // R29: variant tokens ("Vodafone_Cash", " Inbound ") rejected real
  // transfers; normalize separators/case like every other reader.
  const channelToken = String(parsed.channel ?? '').trim().toLowerCase().replace(/[\s_-]+/g, '');
  const channel = channelToken === 'instapay' ? 'instapay'
    : channelToken === 'vodafonecash' ? 'vodafonecash'
    : channelToken === 'bank' ? 'bank' : null;
  if (!channel) return null;
  if (String(parsed.direction ?? '').trim().toLowerCase() !== 'inbound') return null;

  const amount = parseAiAmount(parsed.amount);
  if (amount === null) return null;

  const currency = cleanAiString(parsed.currency);
  if (currency && !/^(egp|le\.?|جنيه( مصري)?|جم|ج\.م\.?|egyptian pounds?)$/i.test(currency)) return null;
  // army22 + R29: the message stating a foreign currency (and no EGP)
  // must not book as EGP — even when the model claims EGP.
  if (messageText !== undefined) {
    const foreign = /\b(USD|EUR|GBP|SAR|AED|KWD|QAR|dollars?|euros?)\b|\$|€|£/i.test(messageText);
    const egpStated = /EGP|جنيه|جم|\bLE\b/i.test(messageText);
    if (foreign && !egpStated) return null;
  }

  const senderName = cleanAiString(parsed.senderName);
  if (!senderName || /^\d+$/.test(senderName)) return null;

  const referenceRaw = cleanAiString(parsed.reference);
  const reference = referenceRaw ? normalizeTransferReference(referenceRaw) : '';
  if (!reference) return null;

  const senderPhoneRaw = cleanAiString(parsed.senderPhone);
  const senderPhone = senderPhoneRaw ? foldEgyptianPhone(senderPhoneRaw) : null;
  if (senderPhone && !isEgyptianMobile(senderPhone)) return null;
  // A wallet transfer without the sender's phone has no sender identity.
  if (channel === 'vodafonecash' && !senderPhone) return null;

  const walletRaw = cleanAiString(parsed.walletNumber);
  let walletNumber = walletRaw ? foldEgyptianPhone(walletRaw) : null;
  if (walletNumber && !isEgyptianMobile(walletNumber)) return null;

  const last4Raw = cleanAiString(parsed.accountLast4);
  // army22: exactly 4 digits — a full account number truncated to
  // last-4 could match the wrong finance account.
  const last4Digits = last4Raw ? normalizeArabicIndicDigits(last4Raw).replace(/\D/g, '') : '';
  let accountLast4 = last4Digits.length === 4 ? last4Digits : null;
  if (last4Raw && !accountLast4) return null;

  if (messageText !== undefined) {
    if (!aiFieldsAppearInMessage(messageText, { amount, reference, senderName, senderPhone })) {
      return null;
    }
    // Optional fields: drop (never trust) values absent from the text.
    const messageDigits = normalizePhoneDigits(messageText);
    if (
      walletNumber &&
      !messageDigits.includes(walletNumber) &&
      !messageDigits.includes(`20${walletNumber.slice(1)}`) &&
      !messageDigits.includes(`0020${walletNumber.slice(1)}`)
    ) walletNumber = null;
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

export type AiParseOutcome = 'parsed' | 'answered-rejected' | 'unavailable';

export interface AiParseOptions {
  /** Injected text generator (tests pass a mock; default is the free Gemini path). */
  generateText?: AiGenerateText;
  /**
   * army22 #3: distinguishes a model ANSWER that was rejected
   * (cacheable — same body, same verdict) from unavailable/quota
   * (never cache — a later scan must retry).
   */
  onOutcome?: (outcome: AiParseOutcome) => void;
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
    opts.onOutcome?.('unavailable');
    return null;
  }
  if (!raw || !raw.trim()) {
    opts.onOutcome?.('unavailable');
    return null;
  }
  const validated = validateAiTransferJson(raw, opts.senderId || '', opts.receivedAtMs ?? Date.now(), text);
  opts.onOutcome?.(validated ? 'parsed' : 'answered-rejected');
  return validated;
}
