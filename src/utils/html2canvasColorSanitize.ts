/**
 * html2canvas (1.4.1) only parses rgb()/rgba()/hsl()/hsla()/hex/named
 * colors. Anything else — oklch(), oklab(), lab(), lch(), hwb(),
 * color(), color-mix(), light-dark() — throws
 *   Attempting to parse an unsupported color function "color"
 * and the whole PDF/PNG export dies (device bug 2026-12-18: certificate
 * PDF + PNG export, screenshots 431336-431338).
 *
 * Why the old sanitizer did not stop it: Tailwind v4 + the theme's
 * color-mix() variables make Chrome serialize COMPUTED colors as
 * `color(srgb r g b / a)` (and oklch stays oklch). The old converter
 * round-tripped those through a canvas 2d fillStyle — but Chrome
 * returns `color(srgb …)` / `color-mix(…)` from fillStyle unchanged,
 * so the "sanitized" value still contained color() and html2canvas
 * threw. Verified in headless Chrome.
 *
 * Fix: convert modern colors to rgb()/rgba() mathematically (no
 * canvas), and in html2canvas's onclone bake the sanitized COMPUTED
 * value inline for every color-bearing property html2canvas parses
 * (background-image gradients and text-decoration-color included —
 * the old property list missed those). Stylesheet text is NOT
 * rewritten: html2canvas only reads computed styles, and rewriting
 * rules containing var() destroyed colors (var() is unresolvable in
 * raw text, so those declarations became transparent).
 *
 * Every html2canvas call site must go through renderWithHtml2Canvas
 * so no exporter can regress: certificate, school/master schedule,
 * observation + term-visit reports, weekly plan, Lernstudio sheets.
 * (The lesson report card is hand-built SVG with hex fills — no
 * html2canvas, not affected.)
 */
// Hang hunt team 5 (2026-12-24): html2canvas (~200 KB) is loaded
// dynamically inside renderWithHtml2CanvasOnce. A static import here
// dragged it (with jspdf, in vendor-export-pdf) into the first-entry
// parse of every tab that statically reaches an export util
// (Schedule/Students/Finance/Settings/Hod/Lernstudio), although it
// only runs on an actual export tap.
import type html2canvas from 'html2canvas';

type Rgba = [number, number, number, number]; // r,g,b 0..255, a 0..1

const clamp01 = (v: number) => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));
const clamp255 = (v: number) => Math.max(0, Math.min(255, Math.round(Number.isFinite(v) ? v : 0)));

export function rgbaToCss([r, g, b, a]: Rgba): string {
  const alpha = clamp01(a);
  if (alpha >= 0.999) return `rgb(${clamp255(r)}, ${clamp255(g)}, ${clamp255(b)})`;
  return `rgba(${clamp255(r)}, ${clamp255(g)}, ${clamp255(b)}, ${Number(alpha.toFixed(4))})`;
}

/** Component that may be a number, a percentage of `pctBase`, or `none`. */
function component(token: string | undefined, pctBase: number): number {
  if (!token || token === 'none') return 0;
  const t = token.trim();
  if (t.endsWith('%')) return (parseFloat(t) / 100) * pctBase;
  const v = parseFloat(t);
  return Number.isFinite(v) ? v : 0;
}

function alphaComponent(token: string | undefined): number {
  if (!token || token === 'none') return 1;
  const t = token.trim();
  const v = t.endsWith('%') ? parseFloat(t) / 100 : parseFloat(t);
  return Number.isFinite(v) ? clamp01(v) : 1;
}

function hueComponent(token: string | undefined): number {
  if (!token || token === 'none') return 0;
  const t = token.trim().toLowerCase();
  const v = parseFloat(t);
  if (!Number.isFinite(v)) return 0;
  if (t.endsWith('rad')) return (v * 180) / Math.PI;
  if (t.endsWith('turn')) return v * 360;
  if (t.endsWith('grad')) return v * 0.9;
  return v;
}

/** Split a color function body into channel tokens + alpha token. */
function splitChannels(body: string): { channels: string[]; alpha?: string } {
  const [main, alphaPart] = body.split('/').map(s => s.trim());
  const channels = main.includes(',')
    ? main.split(',').map(s => s.trim()).filter(Boolean)
    : main.split(/\s+/).filter(Boolean);
  let alpha = alphaPart;
  if (!alpha && channels.length === 4) alpha = channels.pop();
  return { channels, alpha };
}

/** Split on top-level commas (paren-aware). */
function splitTopLevel(body: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (ch === ',' && depth === 0) {
      parts.push(body.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(body.slice(start).trim());
  return parts.filter(Boolean);
}

// ---------------------------------------------------------------- sRGB core

const linearToSrgb255 = (x: number) => {
  const c = clamp01(x);
  const v = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  return clamp255(v * 255);
};
const srgb255ToLinear = (v: number) => {
  const c = clamp01(v / 255);
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
};

function linearSrgbToRgba(r: number, g: number, b: number, a: number): Rgba {
  return [linearToSrgb255(r), linearToSrgb255(g), linearToSrgb255(b), a];
}
function rgbaToLinearSrgb([r, g, b]: Rgba): [number, number, number] {
  return [srgb255ToLinear(r), srgb255ToLinear(g), srgb255ToLinear(b)];
}

// XYZ (D65) <-> linear sRGB
function xyzD65ToRgba(x: number, y: number, z: number, a: number): Rgba {
  return linearSrgbToRgba(
    3.2404542 * x - 1.5371385 * y - 0.4985314 * z,
    -0.9692660 * x + 1.8760108 * y + 0.0415560 * z,
    0.0556434 * x - 0.2040259 * y + 1.0572252 * z,
    a
  );
}
function rgbaToXyzD65(rgba: Rgba): [number, number, number] {
  const [r, g, b] = rgbaToLinearSrgb(rgba);
  return [
    0.4124564 * r + 0.3575761 * g + 0.1804375 * b,
    0.2126729 * r + 0.7151522 * g + 0.0721750 * b,
    0.0193339 * r + 0.1191920 * g + 0.9503041 * b
  ];
}
// Bradford D50 <-> D65
const xyzD50ToD65 = ([x, y, z]: [number, number, number]): [number, number, number] => [
  0.9555766 * x - 0.0230393 * y + 0.0631636 * z,
  -0.0282895 * x + 1.0099416 * y + 0.0210077 * z,
  0.0122982 * x - 0.0204830 * y + 1.3299098 * z
];
const xyzD65ToD50 = ([x, y, z]: [number, number, number]): [number, number, number] => [
  1.0478112 * x + 0.0228866 * y - 0.0501270 * z,
  0.0295424 * x + 0.9904844 * y - 0.0170491 * z,
  -0.0092345 * x + 0.0150436 * y + 0.7521316 * z
];

// ---------------------------------------------------------------- OKLab/LCH

function oklabToRgba(L: number, a: number, b: number, alpha: number): Rgba {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.2914855480 * b;
  const l = l_ ** 3, m = m_ ** 3, s = s_ ** 3;
  return linearSrgbToRgba(
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
    alpha
  );
}
function rgbaToOklab(rgba: Rgba): [number, number, number] {
  const [r, g, b] = rgbaToLinearSrgb(rgba);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s
  ];
}

// ---------------------------------------------------------------- CIE Lab/LCH (D50)

const D50: [number, number, number] = [0.96422, 1.0, 0.82521];
const labF = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
const labFInv = (t: number) => (t ** 3 > 216 / 24389 ? t ** 3 : (116 * t - 16) * 27 / 24389);

function labToRgba(L: number, a: number, b: number, alpha: number): Rgba {
  const fy = (L + 16) / 116;
  const xyz50: [number, number, number] = [
    D50[0] * labFInv(fy + a / 500),
    D50[1] * (L > 24389 / 27 * (216 / 24389) ? fy ** 3 : L * 27 / 24389),
    D50[2] * labFInv(fy - b / 200)
  ];
  const [x, y, z] = xyzD50ToD65(xyz50);
  return xyzD65ToRgba(x, y, z, alpha);
}
function rgbaToLab(rgba: Rgba): [number, number, number] {
  const [x, y, z] = xyzD65ToD50(rgbaToXyzD65(rgba));
  const fx = labF(x / D50[0]), fy = labF(y / D50[1]), fz = labF(z / D50[2]);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

// ---------------------------------------------------------------- HSL / HWB

function hslToRgba(h: number, s: number, l: number, a: number): Rgba {
  const hue = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = l - c / 2;
  const seg = Math.floor(hue / 60) % 6;
  const rgb = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][seg];
  return [clamp255((rgb[0] + m) * 255), clamp255((rgb[1] + m) * 255), clamp255((rgb[2] + m) * 255), a];
}
function rgbaToHsl([r, g, b]: Rgba): [number, number, number] {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
  else if (max === gn) h = ((bn - rn) / d + 2) * 60;
  else h = ((rn - gn) / d + 4) * 60;
  return [h, s, l];
}
function hwbToRgba(h: number, w: number, bl: number, a: number): Rgba {
  if (w + bl >= 1) {
    const gray = clamp255((w / (w + bl)) * 255);
    return [gray, gray, gray, a];
  }
  const [r, g, b] = hslToRgba(h, 1, 0.5, 1);
  const f = 1 - w - bl;
  return [clamp255(r * f + w * 255), clamp255(g * f + w * 255), clamp255(b * f + w * 255), a];
}
function rgbaToHwb(rgba: Rgba): [number, number, number] {
  const [h] = rgbaToHsl(rgba);
  return [h, Math.min(rgba[0], rgba[1], rgba[2]) / 255, 1 - Math.max(rgba[0], rgba[1], rgba[2]) / 255];
}

// ---------------------------------------------------------------- named colors

const NAMED: Record<string, Rgba> = {
  transparent: [0, 0, 0, 0], black: [0, 0, 0, 1], silver: [192, 192, 192, 1],
  gray: [128, 128, 128, 1], grey: [128, 128, 128, 1], white: [255, 255, 255, 1],
  maroon: [128, 0, 0, 1], red: [255, 0, 0, 1], purple: [128, 0, 128, 1],
  fuchsia: [255, 0, 255, 1], green: [0, 128, 0, 1], lime: [0, 255, 0, 1],
  olive: [128, 128, 0, 1], yellow: [255, 255, 0, 1], navy: [0, 0, 128, 1],
  blue: [0, 0, 255, 1], teal: [0, 128, 128, 1], aqua: [0, 255, 255, 1],
  orange: [255, 165, 0, 1], gold: [255, 215, 0, 1], pink: [255, 192, 203, 1],
  brown: [165, 42, 42, 1], coral: [255, 127, 80, 1], crimson: [220, 20, 60, 1],
  indigo: [75, 0, 130, 1], ivory: [255, 255, 240, 1], khaki: [240, 230, 140, 1],
  lavender: [230, 230, 250, 1], magenta: [255, 0, 255, 1], salmon: [250, 128, 114, 1],
  skyblue: [135, 206, 235, 1], slateblue: [106, 90, 205, 1], slategray: [112, 128, 144, 1],
  steelblue: [70, 130, 180, 1], tomato: [255, 99, 71, 1], turquoise: [64, 224, 208, 1],
  violet: [238, 130, 238, 1], rebeccapurple: [102, 51, 153, 1]
};

/**
 * Last-resort canvas conversion for color names/keywords the table
 * above does not know. The result is only accepted when Chrome
 * serializes it back as rgb()/rgba()/hex — for modern functions
 * Chrome echoes them unchanged, which is exactly the bug being fixed,
 * so those are rejected here.
 */
function canvasFallback(colorStr: string): Rgba | null {
  if (typeof document === 'undefined') return null;
  try {
    const ctx = document.createElement('canvas').getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = 'rgb(1, 2, 3)';
    ctx.fillStyle = colorStr;
    const res = String(ctx.fillStyle);
    if (/^(rgb|rgba|#)/i.test(res)) return parseColorToRgba(res);
    return null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- color-mix

type MixSpace = 'srgb' | 'srgb-linear' | 'oklab' | 'oklch' | 'lab' | 'lch' | 'hsl' | 'hwb' | 'xyz' | 'xyz-d65' | 'xyz-d50';

function rgbaToSpace(rgba: Rgba, space: MixSpace): [number, number, number] {
  switch (space) {
    case 'srgb': return [rgba[0] / 255, rgba[1] / 255, rgba[2] / 255];
    case 'srgb-linear': return rgbaToLinearSrgb(rgba);
    case 'oklab': return rgbaToOklab(rgba);
    case 'oklch': {
      const [L, a, b] = rgbaToOklab(rgba);
      return [L, Math.hypot(a, b), (Math.atan2(b, a) * 180) / Math.PI];
    }
    case 'lab': return rgbaToLab(rgba);
    case 'lch': {
      const [L, a, b] = rgbaToLab(rgba);
      return [L, Math.hypot(a, b), (Math.atan2(b, a) * 180) / Math.PI];
    }
    case 'hsl': return rgbaToHsl(rgba);
    case 'hwb': return rgbaToHwb(rgba);
    case 'xyz-d50': return xyzD65ToD50(rgbaToXyzD65(rgba));
    default: return rgbaToXyzD65(rgba);
  }
}

function spaceToRgba([c1, c2, c3]: [number, number, number], space: MixSpace, alpha: number): Rgba {
  switch (space) {
    case 'srgb': return [clamp255(c1 * 255), clamp255(c2 * 255), clamp255(c3 * 255), alpha];
    case 'srgb-linear': return linearSrgbToRgba(c1, c2, c3, alpha);
    case 'oklab': return oklabToRgba(c1, c2, c3, alpha);
    case 'oklch': {
      const rad = (c3 * Math.PI) / 180;
      return oklabToRgba(c1, c2 * Math.cos(rad), c2 * Math.sin(rad), alpha);
    }
    case 'lab': return labToRgba(c1, c2, c3, alpha);
    case 'lch': {
      const rad = (c3 * Math.PI) / 180;
      return labToRgba(c1, c2 * Math.cos(rad), c2 * Math.sin(rad), alpha);
    }
    case 'hsl': return hslToRgba(c1, clamp01(c2), clamp01(c3), alpha);
    case 'hwb': return hwbToRgba(c1, clamp01(c2), clamp01(c3), alpha);
    case 'xyz-d50': {
      const [x, y, z] = xyzD50ToD65([c1, c2, c3]);
      return xyzD65ToRgba(x, y, z, alpha);
    }
    default: return xyzD65ToRgba(c1, c2, c3, alpha);
  }
}

const POLAR_SPACES: MixSpace[] = ['oklch', 'lch', 'hsl', 'hwb'];
const HUE_INDEX: Partial<Record<MixSpace, number>> = { oklch: 2, lch: 2, hsl: 0, hwb: 0 };

function adjustHues(h1: number, h2: number, method: string): [number, number] {
  let a = ((h1 % 360) + 360) % 360;
  let b = ((h2 % 360) + 360) % 360;
  if (method === 'longer') {
    if (Math.abs(b - a) < 180) { if (b > a) a += 360; else b += 360; }
  } else if (method === 'increasing') {
    if (b < a) b += 360;
  } else if (method === 'decreasing') {
    if (a < b) a += 360;
  } else { // shorter (default)
    if (b - a > 180) a += 360;
    else if (a - b > 180) b += 360;
  }
  return [a, b];
}

function parseColorMix(body: string): Rgba | null {
  const parts = splitTopLevel(body);
  if (parts.length !== 3) return null;
  const head = parts[0].toLowerCase().split(/\s+/).filter(Boolean);
  if (head[0] !== 'in' || !head[1]) return null;
  const space = (['srgb', 'srgb-linear', 'oklab', 'oklch', 'lab', 'lch', 'hsl', 'hwb', 'xyz', 'xyz-d65', 'xyz-d50']
    .includes(head[1]) ? head[1] : 'srgb') as MixSpace;
  const hueMethod = head.find(t => ['shorter', 'longer', 'increasing', 'decreasing'].includes(t)) || 'shorter';

  const parseOperand = (raw: string): { rgba: Rgba; pct: number | null } | null => {
    const trimmed = raw.trim();
    let colorStr = trimmed;
    let pct: number | null = null;
    const pctFirst = trimmed.match(/^(-?[\d.]+)%\s+(.*)$/s);
    const pctLast = trimmed.match(/^(.*?)\s+(-?[\d.]+)%$/s);
    if (pctFirst) {
      pct = parseFloat(pctFirst[1]);
      colorStr = pctFirst[2].trim();
    } else if (pctLast) {
      colorStr = pctLast[1].trim();
      pct = parseFloat(pctLast[2]);
    }
    const rgba = parseColorToRgba(colorStr);
    return rgba ? { rgba, pct } : null;
  };

  const first = parseOperand(parts[1]);
  const second = parseOperand(parts[2]);
  if (!first || !second) return null;

  let p1 = first.pct, p2 = second.pct;
  if (p1 === null && p2 === null) { p1 = 50; p2 = 50; }
  else if (p1 === null) p1 = 100 - (p2 as number);
  else if (p2 === null) p2 = 100 - p1;
  const sum = p1 + p2;
  if (sum <= 0) return [0, 0, 0, 0];
  const alphaMultiplier = sum < 100 ? sum / 100 : 1;
  const w1 = p1 / sum, w2 = p2 / sum;

  const a1 = first.rgba[3], a2 = second.rgba[3];
  const alpha = (a1 * w1 + a2 * w2) * alphaMultiplier;

  let coords1 = rgbaToSpace(first.rgba, space);
  let coords2 = rgbaToSpace(second.rgba, space);
  const hueIdx = HUE_INDEX[space];
  if (hueIdx !== undefined) {
    // Powerless hue (achromatic / fully transparent) adopts the other hue.
    const powerless = (coords: [number, number, number], a: number) =>
      a === 0 || (space === 'oklch' || space === 'lch' ? coords[1] < 1e-4 : space === 'hsl' ? coords[1] < 1e-4 : coords[1] + coords[2] >= 0.9999);
    if (powerless(coords1, a1) && !powerless(coords2, a2)) { coords1 = [...coords1] as typeof coords1; coords1[hueIdx] = coords2[hueIdx]; }
    if (powerless(coords2, a2) && !powerless(coords1, a1)) { coords2 = [...coords2] as typeof coords2; coords2[hueIdx] = coords1[hueIdx]; }
    const [h1, h2] = adjustHues(coords1[hueIdx], coords2[hueIdx], hueMethod);
    coords1 = [...coords1] as typeof coords1; coords1[hueIdx] = h1;
    coords2 = [...coords2] as typeof coords2; coords2[hueIdx] = h2;
  }

  const mixed: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    if (i === hueIdx) {
      mixed[i] = coords1[i] * w1 + coords2[i] * w2;
    } else {
      // Premultiplied-alpha interpolation (CSS Color 5).
      const premixed = coords1[i] * a1 * w1 + coords2[i] * a2 * w2;
      const denom = a1 * w1 + a2 * w2;
      mixed[i] = denom > 0 ? premixed / denom : 0;
    }
  }
  return spaceToRgba(mixed, space, clamp01(alpha));
}

// ---------------------------------------------------------------- color()

function parseColorFunction(body: string): Rgba | null {
  const tokens = body.trim().split(/\s+/).filter(Boolean);
  const space = (tokens[0] || '').toLowerCase();
  const rest = tokens.slice(1).join(' ');
  const { channels, alpha: alphaTok } = splitChannels(rest);
  if (channels.length < 3) return null;
  const alpha = alphaComponent(alphaTok);
  const c = channels.map(t => component(t, 1));

  switch (space) {
    case 'srgb':
      return [clamp255(c[0] * 255), clamp255(c[1] * 255), clamp255(c[2] * 255), alpha];
    case 'srgb-linear':
      return linearSrgbToRgba(c[0], c[1], c[2], alpha);
    case 'display-p3': {
      // gamma-encoded P3 -> linear P3 -> XYZ D65 -> sRGB
      const lin = c.map(v => srgb255ToLinear(clamp01(v) * 255));
      return xyzD65ToRgba(
        0.4865709 * lin[0] + 0.2656677 * lin[1] + 0.1982173 * lin[2],
        0.2289746 * lin[0] + 0.6917385 * lin[1] + 0.0792869 * lin[2],
        0.0 * lin[0] + 0.0451134 * lin[1] + 1.0439444 * lin[2],
        alpha
      );
    }
    case 'rec2020': {
      const lin = c.map(v => Math.pow(clamp01(v), 2.4));
      return xyzD65ToRgba(
        0.6369580 * lin[0] + 0.1446169 * lin[1] + 0.1688810 * lin[2],
        0.2627002 * lin[0] + 0.6779981 * lin[1] + 0.0593017 * lin[2],
        0.0 * lin[0] + 0.0280727 * lin[1] + 1.0609851 * lin[2],
        alpha
      );
    }
    case 'a98-rgb': {
      const lin = c.map(v => Math.pow(clamp01(v), 563 / 256));
      return xyzD65ToRgba(
        0.57667 * lin[0] + 0.18556 * lin[1] + 0.18823 * lin[2],
        0.29734 * lin[0] + 0.62736 * lin[1] + 0.07529 * lin[2],
        0.02703 * lin[0] + 0.07069 * lin[1] + 0.99134 * lin[2],
        alpha
      );
    }
    case 'prophoto-rgb': {
      const lin = c.map(v => Math.pow(clamp01(v), 1.8));
      const [x, y, z] = xyzD50ToD65([
        0.79767 * lin[0] + 0.13519 * lin[1] + 0.03135 * lin[2],
        0.28804 * lin[0] + 0.71187 * lin[1] + 0.00009 * lin[2],
        0.0 * lin[0] + 0.0 * lin[1] + 0.82521 * lin[2]
      ]);
      return xyzD65ToRgba(x, y, z, alpha);
    }
    case 'xyz':
    case 'xyz-d65':
      return xyzD65ToRgba(c[0], c[1], c[2], alpha);
    case 'xyz-d50': {
      const [x, y, z] = xyzD50ToD65([c[0], c[1], c[2]]);
      return xyzD65ToRgba(x, y, z, alpha);
    }
    default:
      return null;
  }
}

// ---------------------------------------------------------------- top-level parse

/** Parse any CSS color html2canvas might choke on into RGBA, or null. */
export function parseColorToRgba(colorStr: string): Rgba | null {
  if (!colorStr || typeof colorStr !== 'string') return null;
  const str = colorStr.trim();
  const lower = str.toLowerCase();

  const named = NAMED[lower];
  if (named) return [...named] as Rgba;

  if (lower.startsWith('#')) {
    const hex = lower.slice(1);
    if (/^[0-9a-f]{3,8}$/.test(hex)) {
      const expand = (s: string) => parseInt(s.length === 1 ? s + s : s, 16);
      if (hex.length === 3 || hex.length === 4) {
        return [expand(hex[0]), expand(hex[1]), expand(hex[2]), hex.length === 4 ? expand(hex[3]) / 255 : 1];
      }
      if (hex.length === 6 || hex.length === 8) {
        return [
          parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16),
          hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1
        ];
      }
    }
    return null;
  }

  const fnMatch = lower.match(/^([a-z-]+)\((.*)\)$/s);
  if (!fnMatch) return canvasFallback(str);
  const fn = fnMatch[1];
  const body = str.slice(str.indexOf('(') + 1, -1);

  switch (fn) {
    case 'rgb':
    case 'rgba': {
      const { channels, alpha } = splitChannels(body);
      if (channels.length < 3) return null;
      return [
        clamp255(component(channels[0], 255)),
        clamp255(component(channels[1], 255)),
        clamp255(component(channels[2], 255)),
        alphaComponent(alpha)
      ];
    }
    case 'hsl':
    case 'hsla': {
      const { channels, alpha } = splitChannels(body);
      if (channels.length < 3) return null;
      return hslToRgba(hueComponent(channels[0]), clamp01(component(channels[1], 1)), clamp01(component(channels[2], 1)), alphaComponent(alpha));
    }
    case 'hwb': {
      const { channels, alpha } = splitChannels(body);
      if (channels.length < 3) return null;
      return hwbToRgba(hueComponent(channels[0]), clamp01(component(channels[1], 1)), clamp01(component(channels[2], 1)), alphaComponent(alpha));
    }
    case 'oklch': {
      const { channels, alpha } = splitChannels(body);
      if (channels.length < 3) return null;
      const L = component(channels[0], 1);
      const C = channels[1].trim().endsWith('%') ? component(channels[1], 0.4) : component(channels[1], 1);
      const rad = (hueComponent(channels[2]) * Math.PI) / 180;
      return oklabToRgba(L, C * Math.cos(rad), C * Math.sin(rad), alphaComponent(alpha));
    }
    case 'oklab': {
      const { channels, alpha } = splitChannels(body);
      if (channels.length < 3) return null;
      const a = channels[1].trim().endsWith('%') ? component(channels[1], 0.4) : component(channels[1], 1);
      const b = channels[2].trim().endsWith('%') ? component(channels[2], 0.4) : component(channels[2], 1);
      return oklabToRgba(component(channels[0], 1), a, b, alphaComponent(alpha));
    }
    case 'lab': {
      const { channels, alpha } = splitChannels(body);
      if (channels.length < 3) return null;
      const a = channels[1].trim().endsWith('%') ? component(channels[1], 125) : component(channels[1], 1);
      const b = channels[2].trim().endsWith('%') ? component(channels[2], 125) : component(channels[2], 1);
      return labToRgba(component(channels[0], 100), a, b, alphaComponent(alpha));
    }
    case 'lch': {
      const { channels, alpha } = splitChannels(body);
      if (channels.length < 3) return null;
      const C = channels[1].trim().endsWith('%') ? component(channels[1], 150) : component(channels[1], 1);
      const rad = (hueComponent(channels[2]) * Math.PI) / 180;
      return labToRgba(component(channels[0], 100), C * Math.cos(rad), C * Math.sin(rad), alphaComponent(alpha));
    }
    case 'color':
      return parseColorFunction(body);
    case 'color-mix':
      return parseColorMix(body);
    case 'light-dark': {
      // Export clones are forced to light mode; take the light value.
      const parts = splitTopLevel(body);
      return parts.length ? parseColorToRgba(parts[0]) : null;
    }
    default:
      return canvasFallback(str);
  }
}

/** Convert one modern CSS color to rgb()/rgba(); fallback if unparseable. */
export function convertColorToStandard(colorStr: string, fallback = 'rgba(255, 255, 255, 1)'): string {
  const rgba = parseColorToRgba(colorStr);
  return rgba ? rgbaToCss(rgba) : fallback;
}

export function oklchToRgb(oklchStr: string): string {
  return convertColorToStandard(oklchStr, '#000000');
}
export function oklabToRgb(oklabStr: string): string {
  return convertColorToStandard(oklabStr, '#000000');
}

const MODERN_COLOR_RE = /(oklch|oklab|color-mix|color|lab|lch|hwb|light-dark)\(/i;

export function hasModernCssColor(value: string): boolean {
  return !!value && (MODERN_COLOR_RE.test(value) || /\bin\s+(oklab|oklch|lab|lch|hsl|hwb|srgb|srgb-linear|display-p3|xyz)/i.test(value));
}

/**
 * Replace every modern color function in a CSS value (a single color,
 * a gradient, a shadow list, a filter…) with rgb()/rgba(), and strip
 * gradient color-interpolation methods (`linear-gradient(to right in
 * oklab, …)` — Tailwind v4 emits those; html2canvas's gradient parser
 * does not understand them). Unparseable functions (e.g. containing
 * var()) become transparent rather than leaking through and crashing
 * the export — computed styles never contain var(), so in the clone
 * bake below this fallback is unreachable in practice.
 */
export function sanitizeModernCssColors(cssValue: string): string {
  if (!cssValue || typeof cssValue !== 'string') return cssValue;
  if (!hasModernCssColor(cssValue)) return cssValue;

  let result = '';
  let i = 0;
  const fnStart = /(oklch|oklab|color-mix|light-dark|color|lab|lch|hwb)\(/gi;
  let match: RegExpExecArray | null;
  while ((match = fnStart.exec(cssValue)) !== null) {
    const start = match.index;
    // Not a function start if glued to an identifier (e.g. --my-color().
    const prev = start > 0 ? cssValue[start - 1] : '';
    if (/[-\w]/.test(prev)) continue;
    // Balanced-paren scan for the function body.
    let depth = 0;
    let end = -1;
    for (let j = start + match[0].length - 1; j < cssValue.length; j++) {
      if (cssValue[j] === '(') depth++;
      else if (cssValue[j] === ')') {
        depth--;
        if (depth === 0) { end = j; break; }
      }
    }
    if (end === -1) break;
    result += cssValue.slice(i, start);
    const fnText = cssValue.slice(start, end + 1);
    const rgba = parseColorToRgba(fnText);
    result += rgba ? rgbaToCss(rgba) : 'rgba(0, 0, 0, 0)';
    i = end + 1;
    fnStart.lastIndex = i;
  }
  result += cssValue.slice(i);

  // Strip gradient interpolation: "in oklab", "in srgb longer hue", …
  result = result.replace(
    /\s+in\s+(srgb-linear|srgb|display-p3|a98-rgb|prophoto-rgb|rec2020|oklab|oklch|lab|lch|hsl|hwb|xyz-d50|xyz-d65|xyz)(\s+(shorter|longer|increasing|decreasing)\s+hue)?/gi,
    ''
  );
  return result;
}

// ---------------------------------------------------------------- clone baking

/**
 * Every color-bearing property html2canvas 1.4.1 parses from computed
 * style (CSSParsedDeclaration), plus a few it may read indirectly.
 * background-image and text-decoration-color were missing from the
 * old list — Tailwind gradients/shadows leaked through them.
 */
const COLOR_BEARING_PROPS = [
  'color',
  'background-color',
  'background-image',
  'border-top-color',
  'border-right-color',
  'border-bottom-color',
  'border-left-color',
  'outline-color',
  'box-shadow',
  'text-shadow',
  'text-decoration-color',
  '-webkit-text-stroke-color',
  '-webkit-text-fill-color',
  'caret-color',
  'column-rule-color',
  'fill',
  'stroke',
  'stop-color',
  'flood-color',
  'lighting-color',
  'filter',
  // Review20 crossF P3-7: html2canvas parses list-style-image too — a
  // gradient list marker with modern colors would throw.
  'list-style-image',
  // Review21: gradient borders/masks/decorations carry modern colors
  // html2canvas also parses (border-image, mask) or may read via the
  // shorthand; bake them like background-image.
  'border-image-source',
  'mask-image',
  '-webkit-mask-image',
  'text-decoration'
];

function bakeElementColors(el: Element, win: Window): void {
  let comp: CSSStyleDeclaration;
  try {
    comp = win.getComputedStyle(el);
  } catch {
    return;
  }
  if (!comp) return;
  const style = (el as HTMLElement).style;
  if (!style || typeof style.setProperty !== 'function') return;
  for (const prop of COLOR_BEARING_PROPS) {
    let val = '';
    try {
      val = comp.getPropertyValue(prop);
    } catch {
      continue;
    }
    if (val && hasModernCssColor(val)) {
      style.setProperty(prop, sanitizeModernCssColors(val), 'important');
    }
  }
}

/**
 * Sanitize an html2canvas clone: bake sanitized computed colors inline
 * on html/body (html2canvas parses their background) and on the whole
 * captured subtree. Pseudo-elements are real elements in the clone
 * (html2canvas materializes ::before/::after with copied computed
 * styles), so the subtree walk covers them too.
 */
export function sanitizeClonedDocumentForHtml2Canvas(
  clonedDoc: Document,
  clonedElement?: Element | null
): void {
  const win = clonedDoc.defaultView;
  if (!win) return;
  if (clonedDoc.documentElement) bakeElementColors(clonedDoc.documentElement, win);
  if (clonedDoc.body) bakeElementColors(clonedDoc.body, win);
  const root = clonedElement || clonedDoc.body;
  if (!root) return;
  bakeElementColors(root, win);
  root.querySelectorAll('*').forEach(el => bakeElementColors(el, win));
}

type Html2CanvasOptions = Parameters<typeof html2canvas>[1];

/**
 * The one way to call html2canvas in this app. Adds clone color
 * sanitization (chaining any caller onclone) and guards the LIVE
 * document's html/body background: html2canvas parses those from the
 * owner document before honoring backgroundColor, so a theme whose
 * --background is a color-mix would throw even with a perfect clone.
 * The live inline value is only touched when it actually contains a
 * modern color, and is restored exactly afterwards.
 */
// Review20 fix26 #2: renders are serialized. The live-document guard
// below mutates html/body inline background and restores it after;
// two parallel renders raced it — the second saw the first's
// sanitized value (no restorer of its own, or captured the sanitized
// value as 'previous'), so the first restore could re-expose a modern
// color mid-render or leave the live document permanently sanitized.
let renderQueue: Promise<unknown> = Promise.resolve();

export function renderWithHtml2Canvas(
  element: HTMLElement,
  options: Html2CanvasOptions = {}
): Promise<HTMLCanvasElement> {
  const run = renderQueue.then(
    () => renderWithHtml2CanvasOnce(element, options),
    () => renderWithHtml2CanvasOnce(element, options)
  );
  // Keep the chain alive after a failed render without swallowing
  // the failure for this caller.
  renderQueue = run.catch(() => undefined);
  return run;
}

async function renderWithHtml2CanvasOnce(
  element: HTMLElement,
  options: Html2CanvasOptions = {}
): Promise<HTMLCanvasElement> {
  const doc = element.ownerDocument;
  const restorers: Array<() => void> = [];
  if (doc?.defaultView) {
    for (const el of [doc.documentElement, doc.body]) {
      if (!el) continue;
      try {
        const bg = doc.defaultView.getComputedStyle(el).backgroundColor;
        if (bg && hasModernCssColor(bg)) {
          const prevValue = el.style.getPropertyValue('background-color');
          const prevPriority = el.style.getPropertyPriority('background-color');
          el.style.setProperty('background-color', sanitizeModernCssColors(bg), 'important');
          restorers.push(() => {
            if (prevValue) el.style.setProperty('background-color', prevValue, prevPriority);
            else el.style.removeProperty('background-color');
          });
        }
      } catch {
        // best effort only
      }
    }
  }
  try {
    const { default: html2canvas } = await import('html2canvas');
    return await html2canvas(element, {
      ...options,
      onclone: (clonedDoc, clonedElement) => {
        if (options?.onclone) options.onclone(clonedDoc, clonedElement);
        sanitizeClonedDocumentForHtml2Canvas(clonedDoc, clonedElement as Element);
      }
    });
  } finally {
    restorers.forEach(restore => restore());
  }
}
