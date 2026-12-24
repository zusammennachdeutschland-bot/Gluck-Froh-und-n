import React from 'react';
import { createRoot } from 'react-dom/client';
import { loadJsPdf } from './loadJsPdf';
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Toast } from '@capacitor/toast';
import { Dialog } from '@capacitor/dialog';
import { CertificateRecord } from '../types';
import { ensureDecorativeFonts } from '../shared/decorativeFonts';
import { CertificateRenderer } from '../components/certificates/templates/CertificateRenderer';
import { buildWhatsAppUrl, openWhatsAppUrl } from './phoneUtils';
import { saveToPhoneSubfolderAndRegister, shareFileNative, APP_ROOT_FOLDER } from '../services/downloadedFilesService';
import { renderWithHtml2Canvas } from './html2canvasColorSanitize';
import { captureElementToCanvas } from './domCapture';
import { resolveCertificateTeacherName, TEACHER_BRAND_NAME } from './teacherUtils';
// Color conversion/sanitization lives in html2canvasColorSanitize (shared by
// every canvas exporter); re-exported here for existing importers.
export {
  sanitizeModernCssColors,
  convertColorToStandard,
  oklchToRgb,
  oklabToRgb
} from './html2canvasColorSanitize';

export const CERTIFICATES_FOLDER_NAME = `${APP_ROOT_FOLDER}/Certificates`;

/** Review20 fix26 #6: whitespace-only title/recipient counts as empty. */
export function nonEmptyCertText(value: string | undefined | null, fallback: string): string {
  // R23 R26: a junk-typed stored title/recipient crashed the export.
  // R23 R38b: invisible-only (ZWSP/tatweel) title/recipient passed
  // as non-empty and printed blank — branding must always show.
  const trimmed = typeof value === 'string'
    ? value.replace(/[\u200b-\u200f\u2060\ufeff\u0640\u061c]/g, '').trim() : '';
  return trimmed || (typeof fallback === 'string' ? fallback : '');
}

/**
 * Review20 fix26 #1: share/WhatsApp failures were silent — the helpers
 * returned false and most callers discard the boolean, so a failed
 * render/share looked like nothing happened. Surface it here, once,
 * for every caller.
 */
async function notifyCertShareFailure(what: string): Promise<void> {
  try {
    await Toast.show({
      text: `⚠️ تعذّرت ${what} — لم يتم إرسال الشهادة. حاول مرة أخرى أو احفظها أولاً من زر الحفظ.`,
      duration: 'long'
    });
  } catch {
    // toast is best-effort; the false return still reaches callers
  }
}

export interface ExportCertificateOptions {
  filename?: string;
  format?: 'png' | 'jpeg' | 'pdf';
  quality?: number;
  scale?: number;
  notifyOnSuccess?: boolean;
  elementId?: string;
}

/**
 * Converts a base64 data URL into a binary Blob efficiently without high RAM pressure.
 */
export function dataUrlToBlob(dataUrl: string): Blob {
  try {
    const comma = dataUrl.indexOf(',');
    if (comma < 0) throw new Error('Invalid data URL');
    const header = dataUrl.slice(0, comma);
    const payload = dataUrl.slice(comma + 1);
    const mimeMatch = header.match(/^data:([^;,]*)/i);
    const mime = (mimeMatch && mimeMatch[1]) || 'application/octet-stream';
    // Review21: non-base64 data URLs were atob()'d into an empty blob
    // and callers reported a successful download of a 0-byte file.
    // CrossC: ";base64" need not be last (";base64;charset=utf-8"),
    // and an empty payload is still a 0-byte "success" — throw.
    if (!/;base64(?:;|$)/i.test(header.trim())) {
      const text = decodeURIComponent(payload);
      if (!text) throw new Error('Invalid data URL');
      return new Blob([text], { type: mime });
    }
    if (!payload.trim()) throw new Error('Invalid data URL');
    const bstr = atob(payload);
    let n = bstr.length;
    const u8arr = new Uint8Array(n);
    while (n--) {
      u8arr[n] = bstr.charCodeAt(n);
    }
    return new Blob([u8arr], { type: mime });
  } catch (err) {
    // Review21: never hand back an empty blob as if it were the file —
    // a failed conversion must fail the export, not save 0 bytes.
    console.error('Error converting dataUrl to Blob:', err);
    throw err instanceof Error ? err : new Error('Invalid data URL');
  }
}

/**
 * Review21: one filename sanitizer for every certificate export.
 * Recipient/title text carried path separators (share path), control
 * chars, trailing dots/spaces (Windows), reserved device names and
 * Arabic titles long enough to exceed the 255-byte filename limit —
 * the native write then failed (or wrote into a subfolder).
 */
export function sanitizeCertificateFilename(raw: string, ext: string): string {
  // CrossC: the extension was trusted raw — an ext carrying "/" (via
  // saveFileToNativeFolder's filename parsing) reintroduced a path.
  const cleanExt =
    String(ext || '')
      .normalize('NFKC')
      .replace(/^\./, '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .slice(0, 10) || 'bin';
  let base = String(raw || 'Certificate').normalize('NFKC')
    // R23R20: bidi-override / isolate / zero-width chars spoofed
    // the visible extension (Ahmed<RLO>fdp.pdf reads reversed).
    // R23R21: ALM, deprecated format chars and C1 controls too.
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u206F\uFEFF\u00AD\u061C\uFFF9-\uFFFB]/g, '')
    .replace(/[/\\?%*:|"<>\u0000-\u001F\u007F-\u009F]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/[. _]+$/g, '')
    .replace(/^\.+/, '');
  if (!base) base = 'Certificate';
  // R23 R13: Windows reserves the stem before the FIRST dot too —
  // 'con.txt' (saved as con.txt.pdf) was still a reserved name.
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(base)) {
    base = base.replace(/^[^.]+/, (stem) => `${stem}_cert`);
  }
  // Cap by UTF-8 bytes (Arabic = 2 bytes/char), keeping the extension.
  const enc = new TextEncoder();
  const budget = 200 - cleanExt.length - 1;
  while (enc.encode(base).length > budget && base.length > 1) {
    // CrossC: drop a whole code point — slice(0,-1) could split a
    // surrogate pair (emoji in a long title) leaving a lone surrogate.
    base = [...base].slice(0, -1).join('').replace(/[. ]+$/g, '');
  }
  return `${base}.${cleanExt}`;
}

/**
 * Helper to trigger standard web browser file download
 */
function triggerWebDownload(blob: Blob, filename: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  setTimeout(() => {
    if (document.body.contains(link)) {
      document.body.removeChild(link);
    }
    URL.revokeObjectURL(objectUrl);
  }, 1000);
}

/**
 * Ensures the dedicated certificates folder exists on the device storage.
 */
export async function ensureCertificatesFolderExists(): Promise<{ success: boolean; path: string; directory: Directory }> {
  if (!Capacitor.isNativePlatform()) {
    return { success: true, path: 'Downloads', directory: Directory.Documents };
  }

  // 1. Try Directory.Documents (Standard Android Documents directory)
  try {
    await Filesystem.mkdir({
      path: CERTIFICATES_FOLDER_NAME,
      directory: Directory.Documents,
      recursive: true
    });
    return { success: true, path: `Documents/${CERTIFICATES_FOLDER_NAME}`, directory: Directory.Documents };
  } catch (err1: any) {
    if (err1?.message?.includes('exists') || err1?.code === 'OS-DIR-EXISTS') {
      return { success: true, path: `Documents/${CERTIFICATES_FOLDER_NAME}`, directory: Directory.Documents };
    }
    console.warn('Directory.Documents mkdir notice:', err1);
  }

  // 2. Try Directory.ExternalStorage
  try {
    await Filesystem.mkdir({
      path: CERTIFICATES_FOLDER_NAME,
      directory: Directory.ExternalStorage,
      recursive: true
    });
    return { success: true, path: `ExternalStorage/${CERTIFICATES_FOLDER_NAME}`, directory: Directory.ExternalStorage };
  } catch (err2: any) {
    if (err2?.message?.includes('exists')) {
      return { success: true, path: `ExternalStorage/${CERTIFICATES_FOLDER_NAME}`, directory: Directory.ExternalStorage };
    }
    console.warn('Directory.ExternalStorage mkdir notice:', err2);
  }

  // 3. Fallback to Directory.Data (App-specific storage)
  try {
    await Filesystem.mkdir({
      path: CERTIFICATES_FOLDER_NAME,
      directory: Directory.Data,
      recursive: true
    });
    return { success: true, path: `AppStorage/${CERTIFICATES_FOLDER_NAME}`, directory: Directory.Data };
  } catch {
    return { success: true, path: `Cache/${CERTIFICATES_FOLDER_NAME}`, directory: Directory.Cache };
  }
}

/**
 * Saves a file directly to the dedicated phone folder without opening any share dialog.
 */
export async function saveFileToNativeFolder(
  filename: string,
  base64Data: string,
  mimeType: string
): Promise<{ success: boolean; path: string; uri?: string }> {
  if (!Capacitor.isNativePlatform()) {
    return { success: false, path: '' };
  }

  // Review21: filename is a path segment, never a path.
  filename = sanitizeCertificateFilename(filename.replace(/\.[^.]*$/, ''), (filename.match(/\.([^.]*)$/)?.[1] || 'bin'));
  const cleanBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
  const folderInfo = await ensureCertificatesFolderExists();

  try {
    const res = await Filesystem.writeFile({
      path: `${CERTIFICATES_FOLDER_NAME}/${filename}`,
      data: cleanBase64,
      directory: folderInfo.directory,
      recursive: true
    });
    return { success: true, path: `${folderInfo.path}/${filename}`, uri: res.uri };
  } catch (err: any) {
    console.warn(`Failed writing to ${folderInfo.path}, trying Cache fallback:`, err);
    try {
      const res = await Filesystem.writeFile({
        path: filename,
        data: cleanBase64,
        directory: Directory.Cache,
        recursive: true
      });
      return { success: true, path: `Cache/${filename}`, uri: res.uri };
    } catch (fallbackErr) {
      console.error('All native file write attempts failed:', fallbackErr);
      throw fallbackErr;
    }
  }
}

// Ensure CanvasGradient & Context2D are protected against non-finite values (NaN/Infinity)
if (typeof window !== 'undefined') {
  if (typeof CanvasGradient !== 'undefined' && CanvasGradient.prototype) {
    const cgProto = CanvasGradient.prototype as any;
    if (!cgProto._safeAddColorStopPatched) {
      const origAddColorStop = cgProto.addColorStop;
      cgProto.addColorStop = function (offset: number, color: string) {
        let safeOffset = offset;
        if (typeof safeOffset !== 'number' || !Number.isFinite(safeOffset) || Number.isNaN(safeOffset)) {
          safeOffset = 0;
        } else if (safeOffset < 0) {
          safeOffset = 0;
        } else if (safeOffset > 1) {
          safeOffset = 1;
        }
        try {
          return origAddColorStop.call(this, safeOffset, color);
        } catch {
          try {
            return origAddColorStop.call(this, safeOffset, 'rgba(0,0,0,0)');
          } catch {
            // Ignore if unable to add stop
          }
        }
      };
      cgProto._safeAddColorStopPatched = true;
    }
  }

  if (typeof CanvasRenderingContext2D !== 'undefined' && CanvasRenderingContext2D.prototype) {
    const ctxProto = CanvasRenderingContext2D.prototype as any;
    if (!ctxProto._safeCanvasGradientPatched) {
      const origLinear = ctxProto.createLinearGradient;
      ctxProto.createLinearGradient = function (x0: number, y0: number, x1: number, y1: number) {
        const safeX0 = Number.isFinite(x0) ? x0 : 0;
        const safeY0 = Number.isFinite(y0) ? y0 : 0;
        const safeX1 = Number.isFinite(x1) ? x1 : 0;
        const safeY1 = Number.isFinite(y1) ? y1 : 0;
        return origLinear.call(this, safeX0, safeY0, safeX1, safeY1);
      };

      const origRadial = ctxProto.createRadialGradient;
      ctxProto.createRadialGradient = function (x0: number, y0: number, r0: number, x1: number, y1: number, r1: number) {
        const safeX0 = Number.isFinite(x0) ? x0 : 0;
        const safeY0 = Number.isFinite(y0) ? y0 : 0;
        const safeR0 = Number.isFinite(r0) ? Math.max(0, r0) : 0;
        const safeX1 = Number.isFinite(x1) ? x1 : 0;
        const safeY1 = Number.isFinite(y1) ? y1 : 0;
        const safeR1 = Number.isFinite(r1) ? Math.max(0, r1) : 0;
        return origRadial.call(this, safeX0, safeY0, safeR0, safeX1, safeY1, safeR1);
      };
      ctxProto._safeCanvasGradientPatched = true;
    }
  }
}

/**
 * Certificate-specific clone prep before html2canvas rendering: force
 * light mode, make the capture target visible, pin certificate fonts.
 * Modern-color sanitization (oklch/color()/color-mix -> rgb) is done
 * by renderWithHtml2Canvas for every exporter — see
 * html2canvasColorSanitize.ts. Stylesheet text is deliberately NOT
 * rewritten and stylesheet <link>s are NOT duplicated into the clone:
 * html2canvas clones the whole document (links included) and only
 * reads computed styles; rewriting rules containing var() turned
 * those colors transparent.
 */
function sanitizeClonedDocument(clonedDoc: Document, targetEl?: HTMLElement | null): void {
  clonedDoc.documentElement.classList.remove('dark');
  if (clonedDoc.body) {
    clonedDoc.body.classList.remove('dark');
    clonedDoc.body.style.backgroundColor = '#ffffff';
  }

  if (targetEl) {
    targetEl.style.opacity = '1';
    targetEl.style.visibility = 'visible';
    targetEl.style.display = 'block';
    // Duck-typed style access: clone elements live in the html2canvas
    // iframe realm, so `instanceof HTMLElement` (main realm) is false
    // for them — that silently disabled the old clone color bake.
    targetEl.querySelectorAll('*').forEach(node => {
      const style = (node as HTMLElement).style;
      if (style) {
        style.animation = 'none';
        style.transition = 'none';
      }
    });
  }

  if (clonedDoc.head) {
    const styleElem = clonedDoc.createElement('style');
    styleElem.id = 'cloned-cert-fonts-and-shaping';
    styleElem.textContent = `
      .font-arabic-serif {
        font-family: 'Amiri', 'Traditional Arabic', 'Scheherazade New', 'Cairo', serif !important;
        font-feature-settings: "liga" 1, "calt" 1, "dlig" 1 !important;
        text-rendering: geometricPrecision !important;
        -webkit-font-smoothing: antialiased !important;
      }
      .font-arabic-sans {
        font-family: 'Cairo', 'Alexandria', 'Plus Jakarta Sans', system-ui, sans-serif !important;
        font-feature-settings: "liga" 1, "calt" 1 !important;
        text-rendering: geometricPrecision !important;
        -webkit-font-smoothing: antialiased !important;
      }
      .font-arabic-signature {
        font-family: 'Aref Ruqaa', 'Amiri', 'Alexandria', serif !important;
        font-feature-settings: "liga" 1, "calt" 1 !important;
        text-rendering: geometricPrecision !important;
      }
      .font-cert-serif {
        font-family: 'Cinzel', 'Playfair Display', Georgia, serif !important;
      }
      .font-cert-sans {
        font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif !important;
      }
      .font-signature, .font-handwriting {
        font-family: 'Dancing Script', 'Great Vibes', 'Alex Brush', 'Caveat', 'Pinyon Script', cursive, 'Brush Script MT', italic !important;
      }
    `;
    clonedDoc.head.appendChild(styleElem);
  }
}


/**
 * Team34: wait until every <img> in the capture subtree actually has
 * pixels (crest logo, custom background, signature image). Polling —
 * not one-shot onload/onerror — because the crest swaps webp -> png on
 * error and a broken image is `complete` with naturalWidth 0; settling
 * early captured a PDF without the logo.
 */
async function waitForCertificateImages(container: HTMLElement): Promise<void> {
  const images = Array.from(container.querySelectorAll('img'));
  if (images.length === 0) return;
  const deadline = Date.now() + 2500;
  await Promise.all(images.map(async img => {
    while (Date.now() < deadline) {
      if (img.complete && img.naturalWidth > 0) return;
      await new Promise(res => setTimeout(res, 60));
    }
  }));
}

/**
 * Robust helper to render any certificate to an HTMLCanvasElement.
 * Automatically mounts an offscreen container if the target element is hidden or not present in DOM.
 */
export async function renderCertificateToCanvas(
  target: HTMLElement | string | Partial<CertificateRecord>,
  scale?: number,
  preferredElementId?: string
): Promise<HTMLCanvasElement> {
  // Yield thread immediately so React UI updates spinner state
  await new Promise(resolve => setTimeout(resolve, 50));

  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error('Certificate rendering timed out after 20 seconds')), 20000);
  });

  const isNative = Capacitor.isNativePlatform();
  const isMobile = isNative || (typeof window !== 'undefined' && window.innerWidth < 768);
  // Scale 2.0 produces razor-sharp 2400x1697 master A4 print quality
  const chosenScale = scale ? scale : (isMobile ? 1.75 : 2.0);

  const renderPromise = (async () => {
    let elementToCapture: HTMLElement | null = null;
    let tempContainer: HTMLDivElement | null = null;
    let rootToUnmount: ReturnType<typeof createRoot> | null = null;

    try {
      // 1. If target is a CertificateRecord object, ALWAYS render in master 1200px A4 container
      // This ensures 100% full-resolution, crisp typography, auto-fit name calculations, and no dependency on fullscreen/modal size!
      const isTargetRecord = typeof target === 'object' && !(target instanceof HTMLElement);

      if (isTargetRecord) {
        const certData: Partial<CertificateRecord> = target;

        tempContainer = document.createElement('div');
        tempContainer.id = `temp-cert-export-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        tempContainer.style.position = 'fixed';
        tempContainer.style.top = '0';
        tempContainer.style.left = '0';
        tempContainer.style.width = '1200px';
        tempContainer.style.height = '848px';
        tempContainer.style.zIndex = '-9999';
        tempContainer.style.opacity = '0.01';
        tempContainer.style.pointerEvents = 'none';
        tempContainer.style.backgroundColor = '#ffffff';

        document.body.appendChild(tempContainer);

        rootToUnmount = createRoot(tempContainer);
        rootToUnmount.render(
          React.createElement(
            'div',
            { 
              className: 'w-[1200px] h-[848px] bg-white p-0 m-0 overflow-hidden box-border',
              style: { width: '1200px', height: '848px', boxSizing: 'border-box' }
            },
            React.createElement(CertificateRenderer, {
              certificate: certData,
              elementId: `inner-render-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
              className: 'w-[1200px] h-[848px] max-w-none shadow-none rounded-none'
            })
          )
        );

        // Wait for React 19 render pass and layout measurement
        await new Promise(resolve => setTimeout(resolve, 250));

        await waitForCertificateImages(tempContainer);

        elementToCapture = (tempContainer.firstElementChild as HTMLElement) || tempContainer;
      } else {
        // 2. If target is a string ID or HTMLElement
        if (preferredElementId) {
          elementToCapture = document.getElementById(preferredElementId);
        }
        if (!elementToCapture && typeof target === 'string') {
          elementToCapture = document.getElementById(target);
        }
        if (!elementToCapture && target instanceof HTMLElement) {
          elementToCapture = target;
        }

        const isElementUsable =
          elementToCapture &&
          document.body.contains(elementToCapture) &&
          elementToCapture.offsetWidth > 0 &&
          elementToCapture.offsetHeight > 0;

        if (!isElementUsable || !elementToCapture) {
          throw new Error('عنصر الشهادة غير متوفر في الصفحة للمعالجة (Certificate element not found in DOM)');
        }
        // Team34: element-id exports never waited for images — a crest
        // still loading (or mid webp->png swap) captured as a blank
        // medallion. Same wait as the record path.
        await waitForCertificateImages(elementToCapture);
      }

      await ensureDecorativeFonts();
      // Guarantee all web fonts are fully loaded before capture
      if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
        try {
          await document.fonts.ready;
        } catch {
          // continue
        }
      }

      await new Promise(resolve => setTimeout(resolve, 100));

      const captureWidth = elementToCapture.offsetWidth || 1200;
      const captureHeight = elementToCapture.offsetHeight || 848;

      // Primary: modern-screenshot (browser-painted clone, identical
      // look incl. Arabic RTL + teacher crest). Any failure falls
      // back to the html2canvas path below, unchanged — see
      // domCapture.ts for the safety contract.
      const canvas = await captureElementToCanvas(elementToCapture, {
        scale: chosenScale,
        width: captureWidth,
        height: captureHeight,
        backgroundColor: '#ffffff',
        fallback: async () => {
      try {
        return await renderWithHtml2Canvas(elementToCapture, {
          scale: chosenScale,
          useCORS: true,
          allowTaint: false,
          imageTimeout: 10000,
          logging: false,
          backgroundColor: '#ffffff',
          width: captureWidth,
          height: captureHeight,
          onclone: (clonedDoc, clonedElement) => {
            sanitizeClonedDocument(clonedDoc, clonedElement as HTMLElement);
          }
        });
      } catch (firstErr) {
        console.warn('Initial html2canvas render encountered an issue, running safety fallback pass:', firstErr);
        try {
          // Review20 pass3 learning #2: NEVER sanitize the LIVE document —
          // it removed the dark class, forced a white body background,
          // appended duplicate stylesheet clones and baked inline styles
          // into the on-screen preview, with no restore. The retry's
          // onclone below already sanitizes the html2canvas clone.
          return await renderWithHtml2Canvas(elementToCapture, {
            scale: Math.min(chosenScale, 1.5),
            useCORS: true,
            allowTaint: true,
            imageTimeout: 15000,
            logging: false,
            backgroundColor: '#ffffff',
            width: captureWidth,
            height: captureHeight,
            onclone: (clonedDoc, clonedElement) => {
              sanitizeClonedDocument(clonedDoc, clonedElement as HTMLElement);
            }
          });
        } catch (secondErr) {
          console.error('All html2canvas render attempts failed:', secondErr);
          throw secondErr;
        }
      }
        }
      });

      return canvas;
    } finally {
      // Review20 fix26 #5: cleanup runs even when createRoot/render
      // threw before rootToUnmount was set, and immediately — the old
      // deferred cleanup leaked the container if the page navigated
      // or the timeout race rejected first.
      if (rootToUnmount) {
        try {
          rootToUnmount.unmount();
        } catch (err) {
          console.warn('Error unmounting offscreen cert root:', err);
        }
      }
      if (tempContainer && document.body.contains(tempContainer)) {
        try {
          document.body.removeChild(tempContainer);
        } catch (err) {
          console.warn('Error removing offscreen cert container:', err);
        }
      }
    }
  })();

  try {
    return await Promise.race([renderPromise, timeoutPromise]);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

/**
 * Downloads / Saves a certificate as PNG or JPEG image.
 * On Native Android: Saves directly into phone Documents/AGS_Certificates folder without opening Share.
 * On Web: Downloads directly to browser Downloads.
 */
export async function exportCertificateAsImage(
  target: HTMLElement | string | Partial<CertificateRecord>,
  filename = 'Certificate',
  format: 'png' | 'jpeg' = 'png',
  options: { notifyOnSuccess?: boolean; elementId?: string } = {}
): Promise<{ success: boolean; path?: string }> {
  try {
    const canvas = await renderCertificateToCanvas(target, undefined, options.elementId);
    const mimeType = format === 'jpeg' ? 'image/jpeg' : 'image/png';
    const dataUrl = canvas.toDataURL(mimeType, 0.98);
    const ext = format === 'jpeg' ? 'jpg' : 'png';
    const safeFilename = sanitizeCertificateFilename(filename, ext);

    const studentName = typeof target === 'object' && !(target instanceof HTMLElement)
      ? (target.recipientName || target.studentName || '')
      : '';
    const certTitle = typeof target === 'object' && !(target instanceof HTMLElement)
      ? nonEmptyCertText(target.courseOrLevelTitle, nonEmptyCertText(target.title, filename))
      : filename;

    const reg = await saveToPhoneSubfolderAndRegister({
      title: `شهادة: ${certTitle}${studentName ? ` - ${studentName}` : ''}`,
      fileName: safeFilename,
      category: 'certificates',
      actionType: 'download_image',
      format: ext,
      base64OrDataUrl: dataUrl,
      studentName,
      showNativeToast: options.notifyOnSuccess !== false
    });

    if (Capacitor.isNativePlatform()) {
      return { success: true, path: reg.fullStoragePath };
    }

    // Web Fallback using Blob URL
    const blob = dataUrlToBlob(dataUrl);
    triggerWebDownload(blob, safeFilename);
    return { success: true, path: reg.fullStoragePath };
  } catch (error) {
    console.error('Error exporting certificate as image:', error);
    throw error;
  }
}

/**
 * Exports / Saves a certificate as a high quality vector-embedded PDF (A4 Landscape).
 * On Native Android: Saves directly into phone Documents/Gluck_Lernstudio/Certificates folder.
 * On Web: Downloads directly to browser Downloads.
 */
export async function exportCertificateAsPdf(
  target: HTMLElement | string | Partial<CertificateRecord>,
  filename = 'Certificate',
  options: { notifyOnSuccess?: boolean; elementId?: string } = {}
): Promise<{ success: boolean; path?: string }> {
  try {
    const canvas = await renderCertificateToCanvas(target, undefined, options.elementId);
    const imgData = canvas.toDataURL('image/jpeg', 0.96);

    const jsPDF = await loadJsPdf();
    const pdf = new jsPDF({
      orientation: 'landscape',
      unit: 'mm',
      format: 'a4'
    });

    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    pdf.addImage(imgData, 'JPEG', 0, 0, pageWidth, pageHeight, undefined, 'FAST');

    const safeFilename = sanitizeCertificateFilename(filename, 'pdf');
    const pdfBase64 = pdf.output('datauristring');

    const studentName = typeof target === 'object' && !(target instanceof HTMLElement)
      ? (target.recipientName || target.studentName || '')
      : '';
    const certTitle = typeof target === 'object' && !(target instanceof HTMLElement)
      ? nonEmptyCertText(target.courseOrLevelTitle, nonEmptyCertText(target.title, filename))
      : filename;

    const reg = await saveToPhoneSubfolderAndRegister({
      title: `شهادة PDF: ${certTitle}${studentName ? ` - ${studentName}` : ''}`,
      fileName: safeFilename,
      category: 'certificates',
      actionType: 'download_pdf',
      format: 'pdf',
      base64OrDataUrl: pdfBase64,
      studentName,
      showNativeToast: options.notifyOnSuccess !== false
    });

    if (Capacitor.isNativePlatform()) {
      return { success: true, path: reg.fullStoragePath };
    }

    // Web fallback using Blob URL
    const pdfBlob = pdf.output('blob');
    triggerWebDownload(pdfBlob, safeFilename);
    return { success: true, path: reg.fullStoragePath };
  } catch (error) {
    console.error('Error exporting certificate as PDF:', error);
    throw error;
  }
}

/**
 * Dedicated function to save a certificate into the dedicated phone folder with full details and alert dialog.
 */
export async function saveCertificateToPhoneFolder(
  target: HTMLElement | string | Partial<CertificateRecord>,
  format: 'pdf' | 'png' = 'pdf',
  options: { filename?: string; elementId?: string } = {}
): Promise<{ success: boolean; path: string; message: string }> {
  const recipient = typeof target === 'object' && !(target instanceof HTMLElement)
    ? nonEmptyCertText(target.recipientName, nonEmptyCertText(target.studentName, 'Student'))
    : 'Student';
  const title = typeof target === 'object' && !(target instanceof HTMLElement)
    ? nonEmptyCertText(target.courseOrLevelTitle, nonEmptyCertText(target.title, 'Certificate'))
    : 'Certificate';

  const baseFilename = options.filename || `${recipient}_${title}`.replace(/\s+/g, '_');

  try {
    let resultPath = '';
    if (format === 'pdf') {
      const res = await exportCertificateAsPdf(target, baseFilename, { notifyOnSuccess: false, elementId: options.elementId });
      resultPath = res.path || `${baseFilename}.pdf`;
    } else {
      const res = await exportCertificateAsImage(target, baseFilename, 'png', { notifyOnSuccess: false, elementId: options.elementId });
      resultPath = res.path || `${baseFilename}.png`;
    }

    const successMessage = Capacitor.isNativePlatform()
      ? `تم حفظ الشهادة بنجاح في مجلد الهاتف:\n📁 ${resultPath}\n\nيمكنك العثور عليها بسهولة في تطبيق "الملفات" (Files) أو من صفحة "الملفات المحملة" بالإعدادات.`
      : `تم تحميل الشهادة بنجاح إلى مجلد التنزيلات بجهازك (${resultPath})`;

    if (Capacitor.isNativePlatform()) {
      try {
        await Dialog.alert({
          title: '✅ تم الحفظ في مجلد الشهادات',
          message: successMessage,
          buttonTitle: 'حسناً'
        });
      } catch {
        await Toast.show({ text: `✅ تم الحفظ في: ${resultPath}`, duration: 'long' });
      }
    }

    return {
      success: true,
      path: resultPath,
      message: successMessage
    };
  } catch (err: any) {
    console.error('Error in saveCertificateToPhoneFolder:', err);
    const errorMsg = err?.message || 'حدث خطأ أثناء حفظ الشهادة في الهاتف.';
    if (Capacitor.isNativePlatform()) {
      try {
        await Dialog.alert({
          title: '⚠️ خطأ في الحفظ',
          message: errorMsg,
          buttonTitle: 'إغلاق'
        });
      } catch {
        // ignore
      }
    }
    throw err;
  }
}

/**
 * Batch saves all provided certificates into the dedicated phone folder.
 */
export async function saveAllCertificatesToPhoneFolder(
  certificatesList: CertificateRecord[],
  format: 'pdf' | 'png' = 'pdf',
  onProgress?: (current: number, total: number, studentName: string) => void
): Promise<{ success: boolean; savedCount: number; failedCount: number; failedNames: string[]; folderPath: string }> {
  if (!certificatesList || certificatesList.length === 0) {
    return { success: false, savedCount: 0, failedCount: 0, failedNames: [], folderPath: '' };
  }

  const folderInfo = await ensureCertificatesFolderExists();
  let savedCount = 0;
  // Review18 #22: failures were swallowed — the summary mentioned
  // only the saved count, so 3 missing certificates out of 10 went
  // unnoticed. Count and name them for the summary.
  const failedNames: string[] = [];

  for (let i = 0; i < certificatesList.length; i++) {
    const cert = certificatesList[i];
    const recipient = nonEmptyCertText(cert.recipientName, nonEmptyCertText(cert.studentName, 'Student'));
    const title = nonEmptyCertText(cert.courseOrLevelTitle, nonEmptyCertText(cert.title, 'Certificate'));
    // Review21: a legacy cert without id crashed the WHOLE batch here
    // (outside the per-cert try) after earlier certs were saved.
    const filename = `${recipient}_${title}_${String(cert.id || '').slice(-4)}`.replace(/\s+/g, '_');

    if (onProgress) {
      onProgress(i + 1, certificatesList.length, recipient);
    }

    try {
      if (format === 'pdf') {
        await exportCertificateAsPdf(cert, filename, { notifyOnSuccess: false });
      } else {
        await exportCertificateAsImage(cert, filename, 'png', { notifyOnSuccess: false });
      }
      savedCount++;
    } catch (err) {
      failedNames.push(recipient);
      console.warn(`Failed to export certificate for ${recipient}:`, err);
    }

    // Yield thread to keep UI smooth
    await new Promise(resolve => setTimeout(resolve, 80));
  }

  return {
    success: savedCount > 0 && failedNames.length === 0,
    savedCount,
    failedCount: failedNames.length,
    failedNames,
    folderPath: folderInfo.path
  };
}

/**
 * Review20 #15: unique per-download filename — recipient+title alone
 * silently overwrote the previous file when a corrected certificate
 * (same student/title, new score) was downloaded again.
 */
export function buildCertificateDownloadFilename(cert: Partial<CertificateRecord>): string {
  // R23 R27: a null cert or numeric id (synced record) crashed the
  // download before the sanitizer ever ran.
  const safe: Partial<CertificateRecord> = cert && typeof cert === 'object' ? cert : {};
  const recipient = nonEmptyCertText(safe.recipientName, nonEmptyCertText(safe.studentName, 'Student'));
  const title = nonEmptyCertText(safe.courseOrLevelTitle, nonEmptyCertText(safe.title, 'Certificate'));
  const idText = typeof safe.id === 'string' || (typeof safe.id === 'number' && Number.isFinite(safe.id))
    ? String(safe.id).trim() : '';
  const idSuffix = idText ? `_${idText.slice(-4)}` : '';
  const stamp = new Date().toISOString().replace(/[-:.]/g, '').replace('T', '_').replace('Z', '');
  return `${recipient}_${title}${idSuffix}_${stamp}`.replace(/\s+/g, '_');
}

/**
 * Helper to download PDF for a CertificateRecord
 */
export async function downloadCertificatePDF(
  cert: Partial<CertificateRecord>,
  elementId?: string
): Promise<{ success: boolean; path?: string }> {
  return exportCertificateAsPdf(cert, buildCertificateDownloadFilename(cert), { elementId });
}

/**
 * Helper to download Image for a CertificateRecord
 */
export async function downloadCertificateImage(
  cert: Partial<CertificateRecord>,
  format: 'png' | 'jpeg' = 'png',
  elementId?: string
): Promise<{ success: boolean; path?: string }> {
  return exportCertificateAsImage(cert, buildCertificateDownloadFilename(cert), format, { elementId });
}

/**
 * Dedicated Share function: Always saves into Gluck_Lernstudio/Certificates BEFORE opening native Share sheet.
 */
export async function shareCertificate(
  target: HTMLElement | string | Partial<CertificateRecord>,
  title = 'Student Certificate',
  recipientName = 'Student',
  format: 'pdf' | 'png' = 'png',
  elementId?: string
): Promise<boolean> {
  title = nonEmptyCertText(title, 'Student Certificate');
  recipientName = nonEmptyCertText(recipientName, 'Student');
  try {
    const safeBase = `Certificate_${recipientName.replace(/\s+/g, '_')}`;

    if (format === 'pdf') {
      const canvas = await renderCertificateToCanvas(target, undefined, elementId);
      const imgData = canvas.toDataURL('image/jpeg', 0.96);
      const jsPDF = await loadJsPdf();
      const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      pdf.addImage(imgData, 'JPEG', 0, 0, pdf.internal.pageSize.getWidth(), pdf.internal.pageSize.getHeight(), undefined, 'FAST');
      const safeFilename = sanitizeCertificateFilename(safeBase, 'pdf');
      const pdfDataUri = pdf.output('datauristring');

      const reg = await saveToPhoneSubfolderAndRegister({
        title: `شهادة PDF: ${title} - ${recipientName}`,
        fileName: safeFilename,
        category: 'certificates',
        actionType: 'whatsapp',
        format: 'pdf',
        base64OrDataUrl: pdfDataUri,
        studentName: recipientName,
        showNativeToast: true
      });

      if (Capacitor.isNativePlatform()) {
        if (!reg.nativeUri) {
          await notifyCertShareFailure('مشاركة الشهادة');
          return false;
        }
        const shareResult = await shareFileNative(reg.nativeUri, safeFilename, 'مشاركة شهادة PDF');
        // 'failed': the helper already showed a clear error toast; the file
        // stays saved in Documents/Gluck_Lernstudio/Certificates.
        return shareResult !== 'failed';
      }

      // Direct Web download to phone internal Downloads folder
      triggerWebDownload(pdf.output('blob'), safeFilename);
      return true;
    } else {
      const canvas = await renderCertificateToCanvas(target, undefined, elementId);
      const dataUrl = canvas.toDataURL('image/png', 0.95);
      const safeFilename = sanitizeCertificateFilename(safeBase, 'png');

      const reg = await saveToPhoneSubfolderAndRegister({
        title: `شهادة: ${title} - ${recipientName}`,
        fileName: safeFilename,
        category: 'certificates',
        actionType: 'whatsapp',
        format: 'png',
        base64OrDataUrl: dataUrl,
        studentName: recipientName,
        showNativeToast: true
      });

      if (Capacitor.isNativePlatform()) {
        if (!reg.nativeUri) {
          await notifyCertShareFailure('مشاركة الشهادة');
          return false;
        }
        const shareResult = await shareFileNative(reg.nativeUri, safeFilename, 'مشاركة صورة الشهادة');
        // 'failed': the helper already showed a clear error toast; the file
        // stays saved in Documents/Gluck_Lernstudio/Certificates.
        return shareResult !== 'failed';
      }

      // Direct Web download to phone internal Downloads folder
      triggerWebDownload(dataUrlToBlob(dataUrl), safeFilename);
      return true;
    }
  } catch (error: any) {
    if (error?.message?.includes('canceled') || error?.message?.includes('cancelled') || error?.code === 'CANCELLED') {
      return true;
    }
    console.error('Error sharing certificate:', error);
    await notifyCertShareFailure('مشاركة الشهادة');
    return false;
  }
}

/**
 * Sends certificate with image and formatted congratulatory text to WhatsApp.
 * Always saves the certificate file into Documents/Gluck_Lernstudio/Certificates BEFORE sharing on WhatsApp!
 */
export async function sendCertificateWhatsApp(
  firstArg: string | Partial<CertificateRecord>,
  secondArg?: string,
  thirdArg?: string,
  fourthArg = TEACHER_BRAND_NAME
): Promise<boolean> {
  let recipientName = 'Student';
  let title = 'Certificate';
  let phoneNumber: string | undefined;
  let teacherName = TEACHER_BRAND_NAME;
  let certRecord: Partial<CertificateRecord> | undefined;

  if (typeof firstArg === 'string') {
    recipientName = firstArg || 'Student';
    title = secondArg || 'Certificate';
    phoneNumber = thirdArg;
    teacherName = fourthArg || TEACHER_BRAND_NAME;
  } else if (firstArg && typeof firstArg === 'object') {
    certRecord = firstArg;
    recipientName = firstArg.recipientName || firstArg.studentName || 'Student';
    title = firstArg.courseOrLevelTitle || firstArg.title || 'Zertifikat';
    teacherName = resolveCertificateTeacherName(firstArg, firstArg.language);
    phoneNumber = secondArg || (firstArg as any).parentPhone || (firstArg as any).studentPhone;
  }

  recipientName = nonEmptyCertText(recipientName, 'Student');
  title = nonEmptyCertText(title, 'Zertifikat');
  teacherName = resolveCertificateTeacherName({ teacherName }, certRecord?.language);
  const isArabic = /[\u0600-\u06FF]/.test(recipientName) || /[\u0600-\u06FF]/.test(title) || certRecord?.language === 'ar';
  
  let message = '';
  if (isArabic) {
    message = `🎓 *تهانينا للطالب/ـة: ${recipientName}* 🎉\n\nنبارك لك حصولك على شهادة التقدير والتميز:\n✨ *"${title}"* ✨\n\nمع أطيب التمنيات بدوام التفوق والنجاح دائماً 👏\nمع تحيات: *${/^(أ\.|أ\/|أستاذ|الأستاذ)/.test(teacherName) ? teacherName : `أ/ ${teacherName}`}*`;
  } else if (certRecord?.language === 'en') {
    message = `🎓 *Congratulations ${recipientName}!* 🎉\n\nYou have successfully earned the certificate: *"${title}"* 🌟\n\nBest wishes for continued success,\n*${teacherName}*`;
  } else {
    message = `🎓 *Herzlichen Glückwunsch ${recipientName}!* 🎉\n\nDu hast erfolgreich das Zertifikat *"${title}"* erhalten. 🌟\n\nBeste Grüße und weiterhin viel Erfolg,\n*${teacherName}*`;
  }

  const safeFilename = sanitizeCertificateFilename(`Zertifikat_${recipientName}`, 'png');

  try {
    // 1. Render certificate to high-res Master A4 canvas
    const target = certRecord || {
      recipientName,
      studentName: recipientName,
      title,
      courseOrLevelTitle: title,
      teacherName,
      instructorName: teacherName
    };
    const canvas = await renderCertificateToCanvas(target);
    const dataUrl = canvas.toDataURL('image/png', 0.95);
    const blob = dataUrlToBlob(dataUrl);

    // 2. ALWAYS save to phone internal storage folder (Documents/Gluck_Lernstudio/Certificates) and register BEFORE sharing!
    const reg = await saveToPhoneSubfolderAndRegister({
      title: `شهادة واتساب: ${title} - ${recipientName}`,
      fileName: safeFilename,
      category: 'certificates',
      actionType: 'whatsapp',
      format: 'png',
      base64OrDataUrl: dataUrl,
      studentName: recipientName,
      recipientPhone: phoneNumber,
      textContent: message,
      showNativeToast: true
    });

    // 3. Native Mobile Platform (Android / iOS via Capacitor)
    if (Capacitor.isNativePlatform()) {
      if (!reg.nativeUri) {
        await notifyCertShareFailure('إرسال الشهادة عبر واتساب');
        return false;
      }
      const shareResult = await shareFileNative(reg.nativeUri, safeFilename, 'إرسال الشهادة عبر واتساب');
      if (shareResult === 'shared') {
        // WhatsApp text is a SEPARATE step, after the file share succeeds —
        // never in the same share call (text turns the share into text-only).
        openWhatsAppUrl(buildWhatsAppUrl(phoneNumber, message));
        return true;
      }
      // 'cancelled': the user dismissed the sheet — nothing more to do.
      // 'failed': the helper already showed a clear error toast; do not fall
      // back to a text-only WhatsApp share. The file stays saved in Certificates.
      return shareResult === 'cancelled';
    }

    // 4. Web Share API with File (Mobile Chrome on Android, iOS Safari, etc.)
    if (typeof navigator !== 'undefined' && navigator.share && typeof navigator.canShare === 'function') {
      try {
        const file = new File([blob], safeFilename, { type: 'image/png' });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: `شهادة ${recipientName}`,
            text: message,
            files: [file]
          });
          return true;
        }
      } catch (shareErr: any) {
        if (
          shareErr?.name === 'AbortError' ||
          shareErr?.message?.includes('cancel') ||
          shareErr?.message?.includes('canceled') ||
          shareErr?.message?.includes('cancelled') ||
          shareErr?.code === 20
        ) {
          return true;
        }
        console.warn('Web share gesture timed out or unsupported, continuing to clipboard & download fallback:', shareErr);
      }
    }

    // 5. Desktop Web Browser Fallback:
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && typeof ClipboardItem !== 'undefined') {
        await navigator.clipboard.write([
          new ClipboardItem({ 'image/png': blob })
        ]);
      }
    } catch (clipErr) {
      console.warn('Could not copy image to clipboard:', clipErr);
    }

    // Trigger download of the image file
    triggerWebDownload(blob, safeFilename);

    // Open WhatsApp Web with the pre-filled message
    const url = buildWhatsAppUrl(phoneNumber, message);
    openWhatsAppUrl(url);
    return true;
  } catch (err) {
    console.error('Error in sendCertificateWhatsApp:', err);
    // Review20 fix26 #1: do NOT open a text-only WhatsApp chat when the
    // certificate render/save failed — it looked like a successful send
    // with the certificate silently missing.
    await notifyCertShareFailure('إرسال الشهادة عبر واتساب');
    return false;
  }
}

export const shareCertificateWhatsApp = sendCertificateWhatsApp;
