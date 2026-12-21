/**
 * School logo upload validation + downscale (N9-C6).
 *
 * The logo input previously accepted any file: a multi-MB photo picked
 * as the logo was stored raw as base64 in settings, bloating the
 * settings blob and the P2P workspace sync chunks (750KB/chunk cap).
 * Validation is pure (unit-tested); the downscale needs the DOM and
 * runs only in the browser, falling back to the original data URL if
 * the canvas path fails.
 *
 * Review20 pass9 core #5: byte cap alone does not bound DECODED
 * size — a small crafted/panorama logo (20000x5000 solid-colour PNG
 * well under 1 MiB) full-decoded via `new Image()` to hundreds of
 * MB before the 512px downscale, and a small-enough data URL was
 * stored (and rendered everywhere) with no dimension check at all.
 * Dimensions are now probed from the header bytes BEFORE any
 * decode/storage; over-cap logos are refused with a coded error
 * (the previous logo stays untouched), and accepted logos decode
 * resized via createImageBitmap where available.
 */
import {
  dataUrlApproxBytes as guardDataUrlApproxBytes,
  IMAGE_DECODE_MAX_EDGE_PX,
  IMAGE_DECODE_MAX_PIXELS,
  imageDimensionsTooLargeError,
  isImageDimensionWithinDecodeCap,
  probeBlobImageDimensions,
  probeImageDimensions,
  scaledDimensions,
  type ImageDimensions,
} from './fileImportGuards';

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
  reason?: 'type' | 'size' | 'dimensions';
  width?: number;
  height?: number;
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

/** Trilingual refusal for an over-cap-dimension logo (ar/en/de). */
export function schoolLogoDimensionsTooLargeMessage(dims: ImageDimensions): string {
  return (
    `أبعاد صورة الشعار كبيرة جدًا (${dims.width}×${dims.height}) — الحد الأقصى ${IMAGE_DECODE_MAX_EDGE_PX} بكسل للضلع و${Math.round(IMAGE_DECODE_MAX_PIXELS / 1000000)} مليون بكسل إجمالاً، اختر شعارًا أصغر أبعادًا. ` +
    `Logo image dimensions too large (${dims.width}x${dims.height}) — max ${IMAGE_DECODE_MAX_EDGE_PX}px per edge and ${Math.round(IMAGE_DECODE_MAX_PIXELS / 1000000)} megapixels total, pick a smaller-dimension logo. ` +
    `Logo-Bildabmessungen zu groß (${dims.width}x${dims.height}) — max. ${IMAGE_DECODE_MAX_EDGE_PX}px pro Kante und ${Math.round(IMAGE_DECODE_MAX_PIXELS / 1000000)} Megapixel insgesamt, bitte ein Logo mit kleineren Abmessungen wählen.`
  );
}

/**
 * Pass9 #5: header dimension check for a logo File/Blob, before it
 * is read as a data URL or decoded. Unprobeable headers (e.g. SVG
 * without numeric width/height) pass here and are bounded by the
 * byte cap + the downscale decode below.
 */
export async function validateSchoolLogoDimensions(
  file: Blob
): Promise<SchoolLogoValidation> {
  const dims = await probeBlobImageDimensions(file);
  if (dims && !isImageDimensionWithinDecodeCap(dims)) {
    return { ok: false, reason: 'dimensions', width: dims.width, height: dims.height };
  }
  return { ok: true, width: dims?.width, height: dims?.height };
}

/** Rough byte size of a data URL. R23R8: delegate to the shared
 * guard — the local 0.75 formula undercounted non-base64 (SVG text)
 * payloads and let oversized logos past the byte cap. */
export function dataUrlApproxBytes(dataUrl: string): number {
  if (typeof dataUrl !== 'string' || !/^data:/i.test(dataUrl)) {
    return typeof dataUrl === 'string' ? dataUrl.length : 0;
  }
  return guardDataUrlApproxBytes(dataUrl);
}

/** Probe dimensions from a data URL's header bytes (no decode). */
export function probeDataUrlImageDimensions(dataUrl: string): ImageDimensions | null {
  const comma = dataUrl.indexOf(',');
  if (comma < 0) return null;
  const header = dataUrl.slice(0, comma);
  const body = dataUrl.slice(comma + 1);
  try {
    if (/;base64/i.test(header)) {
      // Header probe needs at most 1 MiB of bytes (~1.4M base64 chars).
      const slice = body.slice(0, 1400000);
      const binary = atob(slice.slice(0, slice.length - (slice.length % 4)));
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      return probeImageDimensions(bytes);
    }
    // Non-base64 (e.g. SVG text): numeric width/height attributes.
    const text = decodeURIComponent(body.slice(0, 8192));
    const w = /\bwidth\s*=\s*["']?([\d.]+)/i.exec(text);
    const h = /\bheight\s*=\s*["']?([\d.]+)/i.exec(text);
    if (w && h) return { width: Math.round(parseFloat(w[1])), height: Math.round(parseFloat(h[1])) };
    return null;
  } catch {
    return null;
  }
}

function dataUrlToBlob(dataUrl: string, mimeType: string): Blob | null {
  const comma = dataUrl.indexOf(',');
  if (comma < 0) return null;
  try {
    const binary = atob(dataUrl.slice(comma + 1));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes as BlobPart], { type: mimeType || 'image/png' });
  } catch {
    return null;
  }
}

/**
 * Downscale a data-URL image to SCHOOL_LOGO_MAX_DIMENSION_PX (aspect
 * preserved, same MIME type) via canvas. Returns the original data URL
 * unchanged when already small enough, when there is no DOM, or when
 * the canvas path fails.
 *
 * Pass9 #5: throws a coded IMAGE_DIMENSIONS_TOO_LARGE error when the
 * header dimensions exceed the decode cap (checked before the
 * small-enough early return, so a tiny panorama is never stored),
 * and refuses data URLs over the byte cap the same way — the caller
 * keeps the previous logo instead of storing/decoding this one.
 */
export async function downscaleSchoolLogoDataUrl(dataUrl: string, mimeType: string): Promise<string> {
  const probedDims = probeDataUrlImageDimensions(dataUrl);
  if (probedDims && !isImageDimensionWithinDecodeCap(probedDims)) {
    throw imageDimensionsTooLargeError(probedDims);
  }
  if (dataUrlApproxBytes(dataUrl) > SCHOOL_LOGO_MAX_BYTES) {
    throw imageDimensionsTooLargeError(probedDims || { width: 0, height: 0 });
  }
  if (dataUrlApproxBytes(dataUrl) <= SCHOOL_LOGO_DOWNSCALE_BYTES) return dataUrl;
  try {
    if (typeof document === 'undefined') return dataUrl;
    // Resized decode when header dimensions are known and exceed the
    // stored edge — no full-resolution bitmap is materialized.
    let source: CanvasImageSource | null = null;
    let sourceWidth = 0;
    let sourceHeight = 0;
    let bitmap: ImageBitmap | null = null;
    if (
      probedDims &&
      Math.max(probedDims.width, probedDims.height) > SCHOOL_LOGO_MAX_DIMENSION_PX &&
      typeof createImageBitmap === 'function'
    ) {
      const blob = dataUrlToBlob(dataUrl, mimeType);
      if (blob) {
        const target = scaledDimensions(probedDims.width, probedDims.height, SCHOOL_LOGO_MAX_DIMENSION_PX);
        bitmap = await createImageBitmap(blob, {
          resizeWidth: target.width,
          resizeHeight: target.height,
          resizeQuality: 'high',
        }).catch(() => null);
        if (bitmap) {
          source = bitmap;
          sourceWidth = bitmap.width;
          sourceHeight = bitmap.height;
        }
      }
    }
    if (!source) {
      if (typeof Image === 'undefined') return dataUrl;
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error('logo image failed to load'));
        image.src = dataUrl;
      });
      source = img;
      sourceWidth = img.naturalWidth;
      sourceHeight = img.naturalHeight;
    }
    try {
      const scale = Math.min(1, SCHOOL_LOGO_MAX_DIMENSION_PX / Math.max(sourceWidth, sourceHeight, 1));
      if (scale >= 1) return dataUrl;
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(sourceWidth * scale));
      canvas.height = Math.max(1, Math.round(sourceHeight * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) return dataUrl;
      ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL(mimeType || 'image/png');
    } finally {
      bitmap?.close?.();
    }
  } catch (err) {
    // Dimension refusals above already threw; canvas/decode failures
    // keep the historical never-throws fallback.
    if (err && typeof err === 'object' && (err as { code?: unknown }).code === 'IMAGE_DIMENSIONS_TOO_LARGE') throw err;
    return dataUrl;
  }
}
