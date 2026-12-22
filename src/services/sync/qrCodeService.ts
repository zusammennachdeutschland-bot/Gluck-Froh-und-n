import jsQR from 'jsqr';
import QRCode from 'qrcode';
import { PAIRING_PIN_TTL_MS } from '../../types';
import {
  QR_IMAGE_MAX_DIMENSION_PX,
  isImageDimensionWithinDecodeCap,
  isQrImageFileSizeValid,
  probeBlobImageDimensions,
  scaledDimensions,
} from '../../utils/fileImportGuards';

/**
 * QR Code SVG generator (`qrcode` package) and decoder service for P2P Device Pairing.
 * Uses hardware W3C BarcodeDetector when available and jsQR pure-JS Canvas decoder as fallback.
 */

export interface QrPairingData {
  app: 'glueck';
  v: number;
  deviceId: string;
  deviceName: string;
  pin: string;
  ts: number;
}

export interface ParseResult {
  valid: boolean;
  error?: string;
  expired?: boolean;
  payload?: {
    deviceId: string;
    deviceName: string;
    pin: string;
    version: number;
    timestamp: number;
  };
}

// R45 helpers are below (foldQrDigits40/qrNum40/qrStampMs40, hoisted
// function consts evaluated at call time).
export function createPairingPayload(
  deviceId: string,
  deviceName: string,
  pin: string,
  version = 2,
  // R18-37: the PIN's real issue time. The host screen re-rendered the
  // payload with Date.now() on every render, so an expired PIN kept
  // producing a QR that looked freshly issued.
  issuedAtMs: number = Date.now()
): string {
  const version45 = qrNum40(version);
  const ts45 = qrStampMs40(issuedAtMs);
  const data: QrPairingData = {
    app: 'glueck',
    v: version45 !== null && Number.isSafeInteger(version45) && version45 > 0 && version45 <= 100
      ? version45 : 2, // R45 Arabic/string version
    deviceId: String(deviceId ?? '').trim(),
    deviceName: String(deviceName ?? '').trim(),
    pin: foldQrDigits40(String(pin ?? '')).replace(/\D/g, '').slice(0, 6), // R45 Arabic PIN stripped
    ts: Number.isFinite(ts45) && ts45 > 0 ? ts45 : Date.now()
  };
  return JSON.stringify(data);
}

/** R18-37: expired when missing/invalid, older than maxAgeMs, or
 * stamped further in the future than the clock-skew allowance. */
export const PAIRING_QR_CLOCK_SKEW_MS = 60_000;
export function isPairingTimestampExpired(
  timestamp: number,
  maxAgeMs: number = PAIRING_PIN_TTL_MS,
  now: number = Date.now()
): boolean {
  // R45: Arabic/string stamp, TTL and now read expired/invalid.
  const ts45 = qrStampMs40(timestamp);
  const max45 = qrNum40(maxAgeMs);
  const now45 = qrStampMs40(now);
  if (!Number.isFinite(ts45) || ts45 <= 0) return true;
  if (!Number.isFinite(now45) || now45 <= 0) return true;
  if (ts45 - now45 > PAIRING_QR_CLOCK_SKEW_MS) return true;
  if (max45 === null || max45 < 0) return true;
  return now45 - ts45 > max45;
}


// R40: pairing payload shapes from other keyboards/tools — Arabic/
// fullwidth PIN digits rejected, ISO/seconds/{seconds} ts expired,
// app ' Glueck ' foreign, version '٢' reset.
const foldQrDigits40 = (s: string): string => s.normalize('NFKC')
  .replace(/[\u0660-\u0669\u06F0-\u06F9]/g,
    (d) => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660)));
const qrNum40 = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && /^\d+(\.\d+)?$/.test(foldQrDigits40(v.trim()))) return Number(foldQrDigits40(v.trim()));
  return null;
};
const qrStampMs40 = (v: unknown): number => {
  const norm = (n: number): number => !Number.isFinite(n) || n <= 0 ? NaN
    : n >= 1e9 && n <= 4.2e9 ? Math.round(n * 1000) : Math.round(n);
  const direct = qrNum40(v);
  if (direct !== null) return norm(direct);
  if (typeof v === 'string' && v.trim()) return norm(Date.parse(foldQrDigits40(v.trim())));
  if (v && typeof v === 'object') {
    const sec = qrNum40((v as any).seconds) ?? qrNum40((v as any)._seconds);
    if (sec !== null && sec > 0) return norm(sec * 1000);
  }
  return NaN;
};

export function parsePairingPayload(raw: string, maxAgeMs = PAIRING_PIN_TTL_MS): ParseResult {
  if (!raw || typeof raw !== 'string') {
    return { valid: false, error: 'Empty or invalid QR code data' };
  }

  const trimmed = raw.trim();

  if (/^\d{6}$/.test(foldQrDigits40(trimmed))) {
    return {
      valid: true,
      payload: {
        deviceId: '',
        deviceName: 'Companion Device',
        pin: foldQrDigits40(trimmed),
        version: 1,
        timestamp: Date.now()
      }
    };
  }

  try {
    const parsed = JSON.parse(trimmed);
    if (!parsed || typeof parsed !== 'object') {
      return { valid: false, error: 'Malformed pairing metadata' };
    }

    // Team7 2026-12-21: a foreign app's QR, or a mangled PIN
    // (letters around digits / 7 digits), must not pair — stripping
    // and truncating silently manufactured a valid-looking code.
    if (parsed.app !== undefined && !(typeof parsed.app === 'string' && parsed.app.normalize('NFKC').trim().toLowerCase() === 'glueck')) { // R40
      return { valid: false, error: 'Unrecognized QR code format. Please scan an authentic pairing code.' };
    }
    const rawPin = foldQrDigits40((parsed.pin ?? parsed.pairingPin ?? '').toString().trim()); // R40
    const pin = /^\d{6}$/.test(rawPin) ? rawPin : '';
    if (!pin) {
      return { valid: false, error: 'Missing or invalid 6-digit security PIN in QR code' };
    }

    // Review23 round6: object ids stringified to "[object Object]"
    // and unbounded names/versions rode into pairing + storage.
    const rawDeviceId = typeof parsed.deviceId === 'string' || typeof parsed.deviceId === 'number'
      ? String(parsed.deviceId)
      : typeof parsed.id === 'string' || typeof parsed.id === 'number' ? String(parsed.id) : ''; // R45
    const deviceId = rawDeviceId.trim().slice(0, 128);
    const rawDeviceName = typeof parsed.deviceName === 'string' ? parsed.deviceName
      : typeof parsed.name === 'string' ? parsed.name : 'Companion Device';
    const deviceName = (rawDeviceName.trim() || 'Companion Device').slice(0, 80);
    const rawVersion = qrNum40(parsed.v ?? parsed.version) ?? 2; // R40
    const version = Number.isSafeInteger(rawVersion) && rawVersion > 0 && rawVersion <= 100 ? rawVersion : 2;
    const timestamp = qrStampMs40(parsed.ts ?? parsed.timestamp); // R40
    // R18-37: a future timestamp never expired (age stayed negative),
    // and a missing/invalid one defaulted to now. Both are expired;
    // small clock skew between the two devices is tolerated.
    const isExpired = isPairingTimestampExpired(timestamp, maxAgeMs);

    return {
      valid: true,
      expired: isExpired,
      payload: {
        deviceId,
        deviceName,
        pin,
        version,
        timestamp
      }
    };
  } catch {
    // Review23 round2: the URL fallback kept the old strip/truncate
    // behaviour the JSON path dropped (pin=1234567 or pin=abc123456
    // manufactured a valid code) and accepted any foreign URL that
    // merely contained pin=. Only our scheme + an exact 6-digit PIN.
    if (/^glueck:\/\//i.test(trimmed.normalize('NFKC'))) { // R45 scheme case/fullwidth
      try {
        const urlStr = trimmed.normalize('NFKC').replace(/^glueck:\/\//i, 'http://glueck/');
        const url = new URL(urlStr);
        const pin = foldQrDigits40((url.searchParams.get('pin') || '').trim()); // R40
        const deviceId = (url.searchParams.get('id') || url.searchParams.get('deviceId') || '').trim().slice(0, 128);
        const deviceName = ((url.searchParams.get('name') || 'Companion Device').trim() || 'Companion Device').slice(0, 80);
        const ts = qrStampMs40(url.searchParams.get('ts')); // R40

        if (/^\d{6}$/.test(pin)) {
          return {
            valid: true,
            expired: isPairingTimestampExpired(ts, maxAgeMs),
            payload: {
              deviceId,
              deviceName,
              pin,
              version: 2,
              timestamp: ts
            }
          };
        }
      } catch {}
    }

    return { valid: false, error: 'Unrecognized QR code format. Please scan an authentic pairing code.' };
  }
}

/**
 * QR matrix via the `qrcode` package (MIT, small-safe-batch
 * 2026-12-20) replacing the hand-rolled ISO 18004 generator.
 * ECC level L as before; payload/expiry and jsQR decoding are
 * unchanged, so old and new pairing codes cross-scan.
 */
export function createQrMatrix(text: string): boolean[][] {
  const qr = QRCode.create(text, { errorCorrectionLevel: 'L' });
  const n = qr.modules.size;
  const matrix: boolean[][] = [];
  for (let r = 0; r < n; r++) {
    const row: boolean[] = [];
    for (let c = 0; c < n; c++) row.push(qr.modules.get(r, c) === 1);
    matrix.push(row);
  }
  return matrix;
}

export function generateQrSvg(text: string, size = 200): string {
  size = qrNum40(size) ?? 200; // R45 Arabic/string size
  if (!Number.isFinite(size) || size <= 0) size = 200;
  size = Math.min(2048, Math.max(32, Math.round(size)));
  let matrix: boolean[][];
  try {
    matrix = createQrMatrix(text);
  } catch {
    return ''; // payload too large for a QR code: no image, no crash
  }
  const n = matrix.length;
  const cellSize = size / (n + 8);
  const offset = cellSize * 4;
  let rects = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (matrix[r][c]) {
        const x = (offset + c * cellSize).toFixed(2);
        const y = (offset + r * cellSize).toFixed(2);
        const w = (cellSize + 0.05).toFixed(2);
        const h = (cellSize + 0.05).toFixed(2);
        rects += `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#0f172a"/>`;
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" shape-rendering="crispEdges">
    <rect width="${size}" height="${size}" fill="#ffffff" rx="12"/>
    ${rects}
  </svg>`;
}

// --- Multi-Platform QR Detection Engine (BarcodeDetector + jsQR fallback) ---

export function hasNativeBarcodeDetector(): boolean {
  return typeof window !== 'undefined' && 'BarcodeDetector' in window;
}

export function canScanQrWithCamera(): boolean {
  if (hasNativeBarcodeDetector()) return true;
  if (typeof document !== 'undefined') return true;
  return false;
}

function isImageDataLike(source: any): source is { data: Uint8ClampedArray; width: number; height: number } {
  const w45 = qrNum40(source?.width); const h45 = qrNum40(source?.height); // R45
  if (source && typeof source === 'object' && source.data instanceof Uint8ClampedArray
    && w45 !== null && h45 !== null && w45 > 0 && h45 > 0) {
    source.width = w45; source.height = h45; return true;
  }
  return false;
}

function isBlobLike(source: unknown): source is Blob {
  return (typeof Blob !== 'undefined' && source instanceof Blob) ||
    (typeof File !== 'undefined' && source instanceof File);
}

/**
 * Review20 pass7 core #5: draw a decode source onto a canvas bounded
 * to QR_IMAGE_MAX_DIMENSION_PX on the longest edge, so a full-res
 * photo never becomes a full-size canvas/ImageData for jsQR.
 */
function drawBoundedCanvas(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number
): HTMLCanvasElement | null {
  if (!sourceWidth || !sourceHeight || typeof document === 'undefined') return null;
  const target = scaledDimensions(sourceWidth, sourceHeight, QR_IMAGE_MAX_DIMENSION_PX);
  const canvas = document.createElement('canvas');
  canvas.width = target.width;
  canvas.height = target.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(source, 0, 0, target.width, target.height);
  return canvas;
}

/**
 * Review20 pass8 core #5: decode a QR image blob bounded — header
 * dimension probe + cap refusal first (a small panorama used to
 * full-decode before the bounded canvas), then createImageBitmap
 * with resize options to the decode edge where the dimensions are
 * known. Returns null on refusal/unavailability (caller falls back
 * or reports no QR found, same as the byte-size gate).
 */
async function decodeBoundedQrBitmap(source: Blob): Promise<ImageBitmap | null> {
  if (typeof createImageBitmap !== 'function') return null;
  const dims = await probeBlobImageDimensions(source);
  // Unprobeable header (exotic/corrupt format): refuse rather than
  // full-decode unbounded — QR photos are PNG/JPEG/WebP/GIF/BMP.
  if (!dims || !isImageDimensionWithinDecodeCap(dims)) return null;
  try {
    if (Math.max(dims.width, dims.height) > QR_IMAGE_MAX_DIMENSION_PX) {
      const target = scaledDimensions(dims.width, dims.height, QR_IMAGE_MAX_DIMENSION_PX);
      return await createImageBitmap(source, {
        resizeWidth: target.width,
        resizeHeight: target.height,
        resizeQuality: 'high',
      });
    }
    return await createImageBitmap(source);
  } catch {
    return null;
  }
}

async function extractImageDataForJsQr(
  source: HTMLVideoElement | HTMLCanvasElement | ImageBitmap | ImageData | Blob | File
): Promise<{ data: Uint8ClampedArray; width: number; height: number } | null> {
  if (isImageDataLike(source)) {
    return source;
  }

  if (typeof document === 'undefined') {
    return null;
  }

  // Size gate BEFORE createImageBitmap decodes the whole file
  // (PairingWizard surfaces the honest ar/en/de refusal; this is
  // the backstop for any other caller).
  if (isBlobLike(source) && !isQrImageFileSizeValid(source.size)) {
    return null;
  }

  let canvas: HTMLCanvasElement | null = null;
  if (typeof HTMLCanvasElement !== 'undefined' && source instanceof HTMLCanvasElement) {
    canvas = drawBoundedCanvas(source, source.width, source.height);
  } else if (typeof HTMLVideoElement !== 'undefined' && source instanceof HTMLVideoElement) {
    canvas = drawBoundedCanvas(source, source.videoWidth, source.videoHeight);
  } else if (isBlobLike(source)) {
    const bmp = await decodeBoundedQrBitmap(source);
    if (bmp) {
      try {
        canvas = drawBoundedCanvas(bmp, bmp.width, bmp.height);
      } finally {
        bmp.close?.();
      }
    }
  } else if (typeof ImageBitmap !== 'undefined' && source instanceof ImageBitmap) {
    canvas = drawBoundedCanvas(source, source.width, source.height);
  }

  if (!canvas) return null;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

export async function scanQrFromSource(
  source: HTMLVideoElement | HTMLCanvasElement | ImageBitmap | ImageData | Blob | File
): Promise<string | null> {
  // Review20 pass7 core #5: refuse an oversized upload before any
  // decode (the wizard shows the localized size refusal).
  if (isBlobLike(source) && !isQrImageFileSizeValid(source.size)) {
    return null;
  }
  if (hasNativeBarcodeDetector()) {
    try {
      const barcodeDetector = new (window as any).BarcodeDetector({ formats: ['qr_code'] });
      let inputSource: any = source;
      let bitmapToClose: ImageBitmap | null = null;
      if (isBlobLike(source)) {
        const bmp = await decodeBoundedQrBitmap(source);
        if (!bmp) return null;
        bitmapToClose = bmp;
        // Detect on the bounded canvas, not the full-res bitmap.
        inputSource = drawBoundedCanvas(bmp, bmp.width, bmp.height) || bmp;
      }
      try {
        const barcodes = await barcodeDetector.detect(inputSource);
        if (barcodes && barcodes.length > 0) {
          return barcodes[0].rawValue || barcodes[0].displayValue || null;
        }
      } finally {
        bitmapToClose?.close?.();
      }
    } catch (e) {
      console.warn('[QrScanner] BarcodeDetector notice, falling back to jsQR:', e);
    }
  }

  try {
    const imgData = await extractImageDataForJsQr(source);
    if (!imgData) return null;
    const decoded = jsQR(imgData.data, imgData.width, imgData.height, {
      inversionAttempts: 'attemptBoth'
    });
    return decoded?.data || null;
  } catch (e) {
    console.warn('[QrScanner] jsQR decode notice:', e);
    return null;
  }
}
