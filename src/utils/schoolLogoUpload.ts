/**
 * School logo upload validation + downscale (N9-C6).
 *
 * The logo input previously accepted any file: a multi-MB photo picked
 * as the logo was stored raw as base64 in settings, bloating the
 * settings blob and the P2P workspace sync chunks (750KB/chunk cap).
 * Validation is pure (unit-tested); the downscale needs the DOM and
 * runs only in the browser, falling back to the original data URL if
 * the canvas path fails.
 */

/** Hard reject above this size (base64 inflates it by ~4/3 on top). */
export const SCHOOL_LOGO_MAX_BYTES = 1024 * 1024; // 1 MB
/** Downscale (same format) when the stored data URL would exceed this. */
export const SCHOOL_LOGO_DOWNSCALE_BYTES = 500 * 1024; // ~500 KB
/** Downscaled logo is at most this wide/tall (aspect preserved). */
export const SCHOOL_LOGO_MAX_DIMENSION_PX = 512;

export type SchoolLogoValidation = {
  ok: boolean;
  /** Present only when ok is false. Flat (not a discriminated union):
   * this project compiles with strictNullChecks off, under which
   * `!check.ok` does NOT narrow a `{ ok: true } | { ok: false }`
   * union, so `check.reason` would not typecheck. */
  reason?: 'type' | 'size';
};

/**
 * Pure check: the file must be an image and at most SCHOOL_LOGO_MAX_BYTES.
 * `file` is typed loosely so tests can pass plain { type, size } objects.
 */
export function validateSchoolLogoFile(file: { type?: string; size?: number }): SchoolLogoValidation {
  const type = typeof file?.type === 'string' ? file.type : '';
  if (!type.toLowerCase().startsWith('image/')) return { ok: false, reason: 'type' };
  const size = typeof file?.size === 'number' ? file.size : 0;
  if (!(size > 0) || size > SCHOOL_LOGO_MAX_BYTES) return { ok: false, reason: 'size' };
  return { ok: true };
}

/** Rough byte size of a base64 data URL (4 chars ≈ 3 bytes). */
export function dataUrlApproxBytes(dataUrl: string): number {
  const comma = dataUrl.indexOf(',');
  const body = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
  return Math.floor(body.length * 0.75);
}

/**
 * Downscale a data-URL image to SCHOOL_LOGO_MAX_DIMENSION_PX (aspect
 * preserved, same MIME type) via canvas. Returns the original data URL
 * unchanged when already small enough, when there is no DOM, or when
 * the canvas path fails — never throws.
 */
export async function downscaleSchoolLogoDataUrl(dataUrl: string, mimeType: string): Promise<string> {
  if (dataUrlApproxBytes(dataUrl) <= SCHOOL_LOGO_DOWNSCALE_BYTES) return dataUrl;
  try {
    if (typeof document === 'undefined' || typeof Image === 'undefined') return dataUrl;
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('logo image failed to load'));
      image.src = dataUrl;
    });
    const scale = Math.min(1, SCHOOL_LOGO_MAX_DIMENSION_PX / Math.max(img.naturalWidth, img.naturalHeight, 1));
    if (scale >= 1) return dataUrl;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return dataUrl;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL(mimeType || 'image/png');
  } catch {
    return dataUrl;
  }
}
