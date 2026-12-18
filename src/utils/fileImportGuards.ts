/**
 * Review20 pass7 core #5: pre-read size gates for the remaining file
 * imports (certificate background, student-document image, QR-image
 * upload). Pass6 gated the page-images bundle surfaces; these three
 * still read/decode the whole file first, so a wrong/huge pick (a
 * several-hundred-MB image, a misnamed video with an image type)
 * hung/OOMed the WebView instead of refusing instantly — and the
 * certificate path persisted the uncapped data URL into synced
 * storage, aggravating the near-full localStorage.
 *
 * Every handler checks `file.size` against these caps BEFORE any
 * readAsDataURL/createImageBitmap/decode, and refuses with a
 * localized (ar/en/de) message naming the limit.
 */

/** Certificate background: raw pick ceiling before readAsDataURL. */
export const CERTIFICATE_BACKGROUND_MAX_RAW_BYTES = 10 * 1024 * 1024;
/** Certificate background: stored data-URL ceiling after downscale. */
export const CERTIFICATE_BACKGROUND_MAX_STORED_BYTES = 1536 * 1024;
/** Certificate background: longest stored edge (A4 landscape print). */
export const CERTIFICATE_BACKGROUND_MAX_DIMENSION_PX = 1920;

/**
 * Student-document image: raw pick ceiling before compression reads
 * the whole file. The stored document cap stays 2 MB (enforced on
 * the compressed result in AppContext.uploadStudentDocument).
 */
export const STUDENT_DOCUMENT_IMAGE_MAX_RAW_BYTES = 15 * 1024 * 1024;

/** QR-image upload: raw pick ceiling before createImageBitmap. */
export const QR_IMAGE_MAX_BYTES = 10 * 1024 * 1024;
/** QR decode: longest canvas edge handed to BarcodeDetector/jsQR. */
export const QR_IMAGE_MAX_DIMENSION_PX = 1600;

function isFileSizeWithinCap(size: unknown, capBytes: number): boolean {
  return typeof size === 'number' && Number.isFinite(size) && size >= 0 && size <= capBytes;
}

export function isCertificateBackgroundFileSizeValid(size: unknown): boolean {
  return isFileSizeWithinCap(size, CERTIFICATE_BACKGROUND_MAX_RAW_BYTES);
}

export function isStudentDocumentImageRawSizeValid(size: unknown): boolean {
  return isFileSizeWithinCap(size, STUDENT_DOCUMENT_IMAGE_MAX_RAW_BYTES);
}

export function isQrImageFileSizeValid(size: unknown): boolean {
  return isFileSizeWithinCap(size, QR_IMAGE_MAX_BYTES);
}

/** Approximate decoded byte size of a base64 data URL (0 if not one). */
export function dataUrlApproxBytes(dataUrl: string | undefined | null): number {
  if (!dataUrl || typeof dataUrl !== 'string') return 0;
  const comma = dataUrl.indexOf(',');
  if (!dataUrl.startsWith('data:') || comma < 0) return 0;
  const base64 = dataUrl.slice(comma + 1);
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

export function isCertificateBackgroundStoredSizeValid(dataUrl: string | undefined | null): boolean {
  if (!dataUrl || !dataUrl.startsWith('data:')) return true; // remote/preset URL: nothing stored locally
  return dataUrlApproxBytes(dataUrl) <= CERTIFICATE_BACKGROUND_MAX_STORED_BYTES;
}

/** Aspect-preserving downscale target; never upscales, min 1px edges. */
export function scaledDimensions(
  width: number,
  height: number,
  maxDimensionPx: number
): { width: number; height: number; scaled: boolean } {
  const w = Math.max(0, Math.floor(width) || 0);
  const h = Math.max(0, Math.floor(height) || 0);
  if (!w || !h || !Number.isFinite(maxDimensionPx) || maxDimensionPx <= 0) {
    return { width: w, height: h, scaled: false };
  }
  const longest = Math.max(w, h);
  if (longest <= maxDimensionPx) return { width: w, height: h, scaled: false };
  const scale = maxDimensionPx / longest;
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale)),
    scaled: true,
  };
}

/**
 * Review20 pass8 core #5: byte caps do not bound DECODED size — a
 * small solid-colour PNG/panorama (e.g. 20000x5000, a few hundred KB)
 * full-decodes to hundreds of MB of bitmap in the WebView before any
 * canvas downscale applies. Dimensions are therefore probed from the
 * file HEADER (no decode) and refused over a pixel/edge cap; below
 * the cap the surfaces decode with createImageBitmap resize options
 * where available so the full bitmap is never materialized either.
 * 64 MP ≈ 256 MB RGBA worst case; 16384px is the common WebView
 * texture/canvas edge limit.
 */
export const IMAGE_DECODE_MAX_PIXELS = 64 * 1000 * 1000;
export const IMAGE_DECODE_MAX_EDGE_PX = 16384;
/** Header bytes read for the dimension probe (JPEG SOF sits after
 * APPn segments; 1 MiB covers pathological EXIF/thumbnail chains). */
export const IMAGE_HEADER_PROBE_BYTES = 1024 * 1024;

export interface ImageDimensions {
  width: number;
  height: number;
}

export function isImageDimensionWithinDecodeCap(
  dims: ImageDimensions | null | undefined
): boolean {
  if (!dims) return true; // unprobeable header: decode path decides
  const { width, height } = dims;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return false;
  }
  return (
    width <= IMAGE_DECODE_MAX_EDGE_PX &&
    height <= IMAGE_DECODE_MAX_EDGE_PX &&
    width * height <= IMAGE_DECODE_MAX_PIXELS
  );
}

const u16be = (b: Uint8Array, o: number) => (b[o] << 8) | b[o + 1];
const u16le = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
const u32be = (b: Uint8Array, o: number) =>
  ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
const u24le = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8) | (b[o + 2] << 16);
const ascii = (b: Uint8Array, o: number, len: number) =>
  String.fromCharCode(...b.subarray(o, o + len));

/**
 * Parse pixel dimensions from image header bytes WITHOUT decoding.
 * PNG (IHDR), JPEG (SOF0-15 scan), WebP (VP8/VP8L/VP8X), GIF.
 * Returns null when the format/header is not recognized (caller
 * falls back to the bounded decode path — an unrecognized file
 * fails decode on its own).
 */
export function probeImageDimensions(bytes: Uint8Array): ImageDimensions | null {
  if (!bytes || bytes.length < 10) return null;
  // PNG: 8-byte signature, IHDR width/height big-endian at 16/20.
  if (
    bytes.length >= 24 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    ascii(bytes, 12, 4) === 'IHDR'
  ) {
    return { width: u32be(bytes, 16), height: u32be(bytes, 20) };
  }
  // BMP: DIB header width/height int32 LE at 18/22 (height may be
  // negative for top-down bitmaps).
  if (bytes.length >= 26 && ascii(bytes, 0, 2) === 'BM') {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return { width: Math.abs(dv.getInt32(18, true)), height: Math.abs(dv.getInt32(22, true)) };
  }
  // GIF: logical screen size little-endian at 6/8.
  if (ascii(bytes, 0, 3) === 'GIF') {
    return { width: u16le(bytes, 6), height: u16le(bytes, 8) };
  }
  // WebP: RIFF/WEBP, then VP8 (lossy), VP8L (lossless) or VP8X.
  if (bytes.length >= 30 && ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') {
    const chunk = ascii(bytes, 12, 4);
    if (chunk === 'VP8X') {
      return { width: u24le(bytes, 24) + 1, height: u24le(bytes, 27) + 1 };
    }
    if (chunk === 'VP8L' && bytes[20] === 0x2f) {
      const bits =
        bytes[21] | (bytes[22] << 8) | (bytes[23] << 16) | (bytes[24] << 24);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    if (chunk === 'VP8 ' && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
      return { width: u16le(bytes, 26) & 0x3fff, height: u16le(bytes, 28) & 0x3fff };
    }
    return null;
  }
  // JPEG: walk segments to a Start-Of-Frame marker.
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let o = 2;
    while (o + 4 <= bytes.length) {
      if (bytes[o] !== 0xff) return null;
      let marker = bytes[o + 1];
      while (marker === 0xff && o + 2 < bytes.length) {
        o++;
        marker = bytes[o + 1];
      }
      // Standalone markers (SOI/EOI/RSTn/TEM) carry no length.
      if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
        o += 2;
        continue;
      }
      const segLen = u16be(bytes, o + 2);
      if (segLen < 2) return null;
      const isSof =
        marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
      if (isSof) {
        if (o + 9 > bytes.length) return null;
        return { width: u16be(bytes, o + 7), height: u16be(bytes, o + 5) };
      }
      if (marker === 0xda) return null; // SOS before SOF: malformed
      o += 2 + segLen;
    }
    return null;
  }
  return null;
}

/** Read only the header slice of a Blob and probe its dimensions. */
export async function probeBlobImageDimensions(
  blob: Blob
): Promise<ImageDimensions | null> {
  try {
    const slice = blob.slice(0, Math.min(blob.size, IMAGE_HEADER_PROBE_BYTES));
    const buf = await slice.arrayBuffer();
    return probeImageDimensions(new Uint8Array(buf));
  } catch {
    return null;
  }
}

/** Error code thrown by bounded-decode surfaces over the cap. */
export const IMAGE_DIMENSIONS_TOO_LARGE_CODE = 'IMAGE_DIMENSIONS_TOO_LARGE';

export function imageDimensionsTooLargeError(dims: ImageDimensions): Error {
  const err = new Error(
    `${IMAGE_DIMENSIONS_TOO_LARGE_CODE}: ${dims.width}x${dims.height}`
  ) as Error & { code: string; width: number; height: number };
  err.code = IMAGE_DIMENSIONS_TOO_LARGE_CODE;
  err.width = dims.width;
  err.height = dims.height;
  return err;
}

export function isImageDimensionsTooLargeError(err: unknown): boolean {
  return Boolean(
    err &&
      typeof err === 'object' &&
      (err as { code?: unknown }).code === IMAGE_DIMENSIONS_TOO_LARGE_CODE
  );
}
