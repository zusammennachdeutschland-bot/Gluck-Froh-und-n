/**
 * Payment-method lines for parent-facing messages (Team 15, 2026-12-21).
 *
 * One builder for every place that tells a parent HOW to pay — the
 * payment reminder, the Settings "share payment details" text — so the
 * destinations can never drift apart again (the reminder used to omit
 * them entirely while Settings printed «غير محدد» placeholders).
 *
 * Rules:
 * - Only CONFIGURED destinations are listed. Empty / whitespace /
 *   placeholder values («غير محدد», "not specified", …) never reach a
 *   parent — a placeholder line is worse than no line.
 * - Values are trimmed; the stored profile value is never mutated here.
 * - The bare phone number is listed only when neither InstaPay nor
 *   Vodafone Cash is configured (otherwise it duplicates the wallet /
 *   InstaPay destination and parents guess which one to use).
 * - WhatsApp is not a payment destination; it is included only when
 *   the caller explicitly asks (the Settings share text).
 */

export interface PaymentMethodsProfile {
  phone?: string | null;
  instaPayId?: string | null;
  vodafoneCashNumber?: string | null;
  bankAccount?: string | null;
  paymentLink?: string | null;
  whatsappNumber?: string | null;
}

const PLACEHOLDER_VALUES = new Set([
  'غير محدد', 'غير محددة', 'لا يوجد', 'none', 'n/a', 'na',
  'not specified', 'not set', '-', '—',
  // R23R11: the other placeholder spellings parents actually got.
  'غير متوفر', 'غير متاح', 'مش متاح', 'لا توجد', 'لا شيء', 'keine angabe',
  'nicht angegeben', 'keine', 'unavailable', 'tbd',
]);

function cleanMethodValue(raw: string | null | undefined): string {
  // R23R11: a junk-typed profile value (synced object/boolean) was
  // String()-ified into '[object Object]'/'true' and sent to parents
  // as the payment destination, suppressing the phone fallback.
  if (typeof raw !== 'string' && !(typeof raw === 'number' && Number.isFinite(raw))) return '';
  const value = String(raw).trim();
  if (!value) return '';
  // Review23 round5: "غير محدد." (trailing punctuation, the form the
  // report templates themselves write) slipped past the exact set —
  // the parent got the placeholder as their InstaPay destination AND
  // the real phone fallback was suppressed by its presence.
  // R23R11: bracketed/dashed placeholders ('(غير محدد)', '- غير محدد')
  // slipped past the exact set too.
  const probe = value.toLowerCase()
    .replace(/^[\s\(\[\{\-—–]+/u, '')
    .replace(/[.!؟?،,؛;:\s\)\]\}\-—–]+$/u, '').trim();
  if (!probe || PLACEHOLDER_VALUES.has(probe)) return '';
  // R29: a 0 destination ("0"/numeric 0) was listed and suppressed
  // the real phone fallback — 0 is never a payment destination.
  if (/^0+$/.test(probe)) return '';
  return value;
}

const LABELS = {
  ar: {
    instapay: '💳 InstaPay',
    vodafone: '💸 فودافون كاش',
    bank: '🏦 الحساب البنكي',
    link: '🔗 رابط الدفع',
    phone: '📱 رقم الهاتف',
    whatsapp: '💬 واتساب',
  },
  en: {
    instapay: '💳 InstaPay',
    vodafone: '💸 Vodafone Cash',
    bank: '🏦 Bank account',
    link: '🔗 Payment link',
    phone: '📱 Phone',
    whatsapp: '💬 WhatsApp',
  },
  de: {
    instapay: '💳 InstaPay',
    vodafone: '💸 Vodafone Cash',
    bank: '🏦 Bankkonto',
    link: '🔗 Zahlungslink',
    phone: '📱 Telefon',
    whatsapp: '💬 WhatsApp',
  },
} as const;

/** Configured payment destinations as `label: value` lines (may be []). */
export function buildPaymentMethodLines(
  profile: PaymentMethodsProfile | null | undefined,
  language: 'ar' | 'en' | 'de' = 'ar',
  options?: { includeWhatsapp?: boolean }
): string[] {
  if (!profile) return [];
  // R29: language variants ('DE', 'de-DE') fell back to Arabic lines.
  const langKey = String(language || 'ar').trim().toLowerCase().split(/[-_]/)[0];
  const labels = (LABELS as any)[langKey] || LABELS.ar;
  const instaPayId = cleanMethodValue(profile.instaPayId);
  const vodafoneCashNumber = cleanMethodValue(profile.vodafoneCashNumber);
  const bankAccount = cleanMethodValue(profile.bankAccount);
  // R23R11: only an http(s) link is a payment link — a javascript:/
  // data: value typed/pasted into Settings must not be forwarded to
  // parents as the place to pay.
  const rawLink = cleanMethodValue(profile.paymentLink);
  const paymentLink = /^https?:\/\/[^\s]+$/i.test(rawLink) ? rawLink : '';
  const phone = cleanMethodValue(profile.phone);
  const whatsappNumber = cleanMethodValue(profile.whatsappNumber);

  const lines: string[] = [];
  if (instaPayId) lines.push(`${labels.instapay}: ${instaPayId}`);
  if (vodafoneCashNumber) lines.push(`${labels.vodafone}: ${vodafoneCashNumber}`);
  if (bankAccount) lines.push(`${labels.bank}: ${bankAccount}`);
  if (paymentLink) lines.push(`${labels.link}: ${paymentLink}`);
  if (phone && !instaPayId && !vodafoneCashNumber) {
    lines.push(`${labels.phone}: ${phone}`);
  }
  // R29: includeWhatsapp:'false' (synced string) is truthy.
  if (options?.includeWhatsapp === true && whatsappNumber) {
    lines.push(`${labels.whatsapp}: ${whatsappNumber}`);
  }
  return lines;
}

/** True when at least one real payment destination is configured. */
export function hasConfiguredPaymentMethod(
  profile: PaymentMethodsProfile | null | undefined
): boolean {
  return buildPaymentMethodLines(profile).length > 0;
}
