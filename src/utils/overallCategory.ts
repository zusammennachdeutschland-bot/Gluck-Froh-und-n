/**
 * R2-F (Team35 partial): observation overallCategory was stored in the
 * UI language at save time and printed verbatim in other-language
 * reports (an Arabic category on an English PDF and vice versa).
 * The band is a pure function of the score (ObservationFormModal
 * thresholds); a stored label in any of the three languages maps back
 * to its band, so display always renders in the surface's language.
 */
export type OverallCategoryBand = 'excellent' | 'very_good' | 'good' | 'needs_improvement';

const BAND_LABELS: Record<OverallCategoryBand, { ar: string; en: string; de: string }> = {
  excellent: { ar: 'ممتاز', en: 'Excellent', de: 'Ausgezeichnet' },
  very_good: { ar: 'جيد جداً', en: 'Very Good', de: 'Sehr Gut' },
  good: { ar: 'جيد', en: 'Good', de: 'Gut' },
  needs_improvement: { ar: 'يحتاج تطوير', en: 'Needs Improvement', de: 'Verbesserungsbedürftig' },
};

const asciiDigits = (v: string): string =>
  v.replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660))
   .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x6f0));

export function overallCategoryBandForScore(score: unknown): OverallCategoryBand | null {
  // R23 R7: Number(null)/Number('')/Number(false) are all 0 — a
  // MISSING score read as a real 0 and overrode the stored label
  // ('Excellent' printed as 'Needs Improvement'). Only a real number
  // or a non-empty numeric string counts as a score.
  // R23 R28: an Arabic-digit score ('٧٥') read as missing, and a
  // fraction ('45/90') read as its numerator (45 = 'good' instead of
  // the scaled 37.5/75). Fractions scale onto the /75 bands.
  let n = NaN;
  if (typeof score === 'number') n = score;
  else if (typeof score === 'string' && score.trim() !== '') {
    const text = asciiDigits(score.trim());
    const fraction = text.match(/^(-?\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/);
    if (fraction && Number(fraction[2]) > 0) {
      n = (Number(fraction[1]) / Number(fraction[2])) * 75;
    } else {
      n = Number(text.replace(/%$/, ''));
      if (text.endsWith('%') && Number.isFinite(n)) n = (n / 100) * 75;
    }
  }
  if (!Number.isFinite(n)) return null;
  if (n >= 68) return 'excellent';
  if (n >= 55) return 'very_good';
  if (n >= 40) return 'good';
  return 'needs_improvement';
}

const normalizeLabel = (v: unknown): string =>
  String(v ?? '')
    .normalize('NFC')
    .trim()
    .toLowerCase()
    .replace(/[\u064b-\u0652]/g, '') // Arabic tanwin/diacritics
    .replace(/جداً|جدا/g, 'جدا')
    .replace(/ß/g, 'ss')
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue')
    .replace(/[\s_-]+/g, ' ')
    .trim();

export function overallCategoryBandForLabel(label: unknown): OverallCategoryBand | null {
  // R23 R28: 'جيد جدا' (no hamza), the band key itself ('very_good')
  // and spacing variants never matched a stored label.
  const text = normalizeLabel(label);
  if (!text) return null;
  for (const [band, labels] of Object.entries(BAND_LABELS) as Array<[OverallCategoryBand, { ar: string; en: string; de: string }]>) {
    if (normalizeLabel(band) === text) return band;
    if (Object.values(labels).some((l) => normalizeLabel(l) === text)) return band;
  }
  return null;
}

/**
 * Localised category for display/print. Score wins when present (it is
 * the source of truth); otherwise the stored label's band is rendered
 * in `lang`. Unknown label with no score passes through unchanged.
 */
export function localizeOverallCategory(
  storedLabel: unknown,
  score: unknown,
  lang: string,
): string {
  const band = overallCategoryBandForScore(score) ?? overallCategoryBandForLabel(storedLabel);
  if (!band) return String(storedLabel || '').trim();
  // R23 R28: ' AR ' / 'de-DE' fell back to English.
  const langKey = String(lang || '').trim().toLowerCase();
  const key = langKey.startsWith('ar') || langKey === 'arabic' ? 'ar'
    : langKey.startsWith('de') || langKey === 'german' || langKey === 'deutsch'
      ? 'de' : 'en';
  return BAND_LABELS[band][key];
}
