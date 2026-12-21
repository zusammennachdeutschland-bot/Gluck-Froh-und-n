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
  const data: QrPairingData = {
    app: 'glueck',
    v: version,
    deviceId: deviceId.trim(),
    deviceName: deviceName.trim(),
    pin: pin.replace(/\D/g, '').slice(0, 6),
    ts: issuedAtMs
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
  if (!Number.isFinite(timestamp) || timestamp <= 0) return true;
  if (timestamp - now > PAIRING_QR_CLOCK_SKEW_MS) return true;
  // Review23 round6: NaN/negative maxAge made every QR immortal
  // (age > NaN is false); an invalid TTL is expired, never infinite.
  if (!Number.isFinite(maxAgeMs) || maxAgeMs < 0 || !Number.isFinite(now)) return true;
  return now - timestamp > maxAgeMs;
}

export function parsePairingPayload(raw: string, maxAgeMs = PAIRING_PIN_TTL_MS): ParseResult {
  if (!raw || typeof raw !== 'string') {
    return { valid: false, error: 'Empty or invalid QR code data' };
  }

  const trimmed = raw.trim();

  if (/^\d{6}$/.test(trimmed)) {
    return {
      valid: true,
      payload: {
        deviceId: '',
        deviceName: 'Companion Device',
        pin: trimmed,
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
    if (parsed.app !== undefined && parsed.app !== 'glueck') {
      return { valid: false, error: 'Unrecognized QR code format. Please scan an authentic pairing code.' };
    }
    const rawPin = (parsed.pin ?? parsed.pairingPin ?? '').toString().trim();
    const pin = /^\d{6}$/.test(rawPin) ? rawPin : '';
    if (!pin) {
      return { valid: false, error: 'Missing or invalid 6-digit security PIN in QR code' };
    }

    // Review23 round6: object ids stringified to "[object Object]"
    // and unbounded names/versions rode into pairing + storage.
    const rawDeviceId = typeof parsed.deviceId === 'string' ? parsed.deviceId
      : typeof parsed.id === 'string' ? parsed.id : '';
    const deviceId = rawDeviceId.trim().slice(0, 128);
    const rawDeviceName = typeof parsed.deviceName === 'string' ? parsed.deviceName
      : typeof parsed.name === 'string' ? parsed.name : 'Companion Device';
    const deviceName = (rawDeviceName.trim() || 'Companion Device').slice(0, 80);
    const rawVersion = Number(parsed.v || parsed.version || 2);
    const version = Number.isSafeInteger(rawVersion) && rawVersion > 0 && rawVersion <= 100 ? rawVersion : 2;
    const timestamp = Number(parsed.ts || parsed.timestamp);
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
    if (trimmed.startsWith('glueck://')) {
      try {
        const urlStr = trimmed.replace('glueck://', 'http://glueck/');
        const url = new URL(urlStr);
        const pin = (url.searchParams.get('pin') || '').trim();
        const deviceId = (url.searchParams.get('id') || url.searchParams.get('deviceId') || '').trim().slice(0, 128);
        const deviceName = ((url.searchParams.get('name') || 'Companion Device').trim() || 'Companion Device').slice(0, 80);
        const ts = Number(url.searchParams.get('ts'));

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
  // Round9: NaN/Infinity/negative size produced a broken NaN-viewBox
  // svg instead of a scannable pairing code.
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
  return Boolean(
    source &&
      typeof source === 'object' &&
      source.data instanceof Uint8ClampedArray &&
      typeof source.width === 'number' &&
      typeof source.height === 'number'
  );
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
