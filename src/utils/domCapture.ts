/**
 * DOM capture for certificate / report export (2026-12-21).
 *
 * Primary engine: modern-screenshot (MIT, ~55 KB ESM, zero deps).
 * It clones the subtree into an SVG <foreignObject> and lets the
 * browser itself lay out / paint it, so Tailwind v4 oklch() /
 * color-mix() colors, Arabic RTL shaping and gradients render
 * exactly as on screen — none of the 802-line color-sanitizing
 * patch layer html2canvas 1.4.1 needs (html2canvasColorSanitize.ts,
 * kept for the exporters that still use html2canvas).
 *
 * Safety contract — export must never break or silently change:
 *  - Any failure, timeout, blank/tainted/wrong-size canvas, broken
 *    <img> in the subtree, or a known-offline device falls back to
 *    the caller's existing html2canvas path, unchanged.
 *    (Offline matters: modern-screenshot embeds webfonts by
 *    fetching their CSS/files; offline that embed fails and text
 *    would silently fall back to a different font, while
 *    html2canvas uses the fonts already loaded in the document.)
 *  - The live document is never mutated. Offscreen positioning
 *    (left:-9999px report container, opacity:0.01 cert stage) is
 *    neutralized on the CLONE via the style override, so the
 *    captured root lands at the canvas origin fully visible.
 *  - Captures are serialized: two exports at once on a phone would
 *    double the peak canvas memory for no benefit.
 */

export interface DomCaptureOptions {
  scale: number;
  width: number;
  height: number;
  backgroundColor?: string;
  /** Overall budget for the modern engine before falling back. */
  timeoutMs?: number;
  /** Existing html2canvas path; runs on any modern-engine failure. */
  fallback: () => Promise<HTMLCanvasElement>;
}

let captureQueue: Promise<unknown> = Promise.resolve();

export function captureElementToCanvas(
  element: HTMLElement,
  options: DomCaptureOptions
): Promise<HTMLCanvasElement> {
  const run = captureQueue.then(
    () => captureOnce(element, options),
    () => captureOnce(element, options)
  );
  captureQueue = run.catch(() => undefined);
  return run;
}

async function captureOnce(
  element: HTMLElement,
  options: DomCaptureOptions
): Promise<HTMLCanvasElement> {
  try {
    return await captureWithModernScreenshot(element, options);
  } catch (err) {
    console.warn('modern-screenshot capture failed, falling back to html2canvas:', err);
    return options.fallback();
  }
}

async function captureWithModernScreenshot(
  element: HTMLElement,
  options: DomCaptureOptions
): Promise<HTMLCanvasElement> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('offline: font embed would silently change typography');
  }
  // A broken / still-loading image would be replaced by a transparent
  // placeholder by modern-screenshot (e.g. a missing teacher crest).
  // The html2canvas path is the known behaviour for that case.
  const images = Array.from(element.querySelectorAll('img'));
  if (images.some(img => !img.complete || img.naturalWidth === 0)) {
    throw new Error('subtree contains an unloaded/broken image');
  }
  // Cross-origin <img> (e.g. a remote custom certificate background):
  // modern-screenshot re-fetches it and silently substitutes a
  // transparent placeholder if CORS refuses, while the html2canvas
  // path is today's known behaviour. Local / data: / blob: images
  // (teacher crest, school logo) embed reliably.
  const origin = typeof location !== 'undefined' ? location.origin : '';
  if (images.some(img => /^https?:\/\//i.test(img.src) && !img.src.startsWith(origin + '/'))) {
    throw new Error('subtree contains a cross-origin image');
  }

  const { domToCanvas } = await import('modern-screenshot');
  // 10s leaves room for the html2canvas fallback inside the
  // certificate exporter's own 20s overall timeout.
  const timeoutMs = options.timeoutMs ?? 10000;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`modern-screenshot timed out after ${timeoutMs}ms`)),
      timeoutMs
    );
  });
  try {
    const canvas = await Promise.race([
      domToCanvas(element, {
        scale: options.scale,
        width: options.width,
        height: options.height,
        backgroundColor: options.backgroundColor ?? '#ffffff',
        timeout: timeoutMs,
        style: {
          opacity: '1',
          visibility: 'visible',
          left: '0px',
          top: '0px',
          right: 'auto',
          bottom: 'auto',
          margin: '0',
          transform: 'none'
        },
        onCloneEachNode: cloned => {
          const style = (cloned as HTMLElement).style;
          if (style) {
            style.animation = 'none';
            style.transition = 'none';
          }
        }
      }),
      timeout
    ]);
    assertUsableCanvas(canvas, options);
    return canvas;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Reject a canvas that would produce a broken export downstream:
 * wrong size, fully blank (clone landed off-canvas), or tainted
 * (toDataURL would throw later, after the user thinks it saved).
 */
function assertUsableCanvas(canvas: HTMLCanvasElement, options: DomCaptureOptions): void {
  const expectedW = Math.round(options.width * options.scale);
  const expectedH = Math.round(options.height * options.scale);
  if (
    Math.abs(canvas.width - expectedW) > 2 ||
    Math.abs(canvas.height - expectedH) > 2
  ) {
    throw new Error(
      `capture size ${canvas.width}x${canvas.height} != expected ${expectedW}x${expectedH}`
    );
  }
  // Downscale to a 24x24 probe and read it once; getImageData
  // throws on a tainted canvas, which also lands in fallback.
  const probe = document.createElement('canvas');
  probe.width = 24;
  probe.height = 24;
  const ctx = probe.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('capture canvas has no 2d context');
  ctx.drawImage(canvas, 0, 0, 24, 24);
  const data = ctx.getImageData(0, 0, 24, 24).data;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] > 0 && (data[i] < 250 || data[i + 1] < 250 || data[i + 2] < 250)) {
      return; // real content
    }
  }
  throw new Error('capture canvas is blank');
}
