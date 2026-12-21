// Color conversion & custom accent utility functions

export interface RGB {
  r: number;
  g: number;
  b: number;
}

export interface HSV {
  h: number; // 0 - 360
  s: number; // 0 - 100
  v: number; // 0 - 100
}

export interface ColorShade {
  name: string;
  nameAr: string;
  nameDe: string;
  hex: string;
  presetKey?: string;
}

/** Fix165-L: localized shade name (was English-only in every UI language). */
export function localizedShadeName(shade: ColorShade, language: string): string {
  const lang = (typeof language === 'string' ? language : '')
    .trim().toLowerCase().split(/[-_]/)[0];
  return lang === 'ar' ? shade.nameAr : lang === 'de' ? shade.nameDe : shade.name;
}

export interface ColorFamily {
  id: string;
  nameAr: string;
  nameEn: string;
  nameDe: string;
  icon: string;
  shades: ColorShade[];
}

// Convert HEX string (#RRGGBB or #RGB) to RGB object
export function hexToRgb(hexStr: string): RGB {
  // R18: junk-typed hex crashed; #RRGGBBAA fell back to blue.
  let hex = (typeof hexStr === 'string' ? hexStr : '').trim().replace(/^#/, '');
  if (hex.length === 8) hex = hex.slice(0, 6);
  if (hex.length === 4) hex = hex.slice(0, 3);
  if (hex.length === 3) {
    hex = hex.split('').map(c => c + c).join('');
  }
  if (!/^[0-9A-Fa-f]{6}$/.test(hex)) {
    return { r: 59, g: 130, b: 246 }; // Default blue fallback
  }
  const num = parseInt(hex, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

// Convert RGB object to HEX string (#RRGGBB)
export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Number.isFinite(n)
    ? Math.max(0, Math.min(255, Math.round(n))) : 0;
  const toHex = (n: number) => clamp(n).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

// Convert HSV (h: 0-360, s: 0-100, v: 0-100) to RGB
export function hsvToRgb(h: number, s: number, v: number): RGB {
  const finiteOr0 = (n: number) => (Number.isFinite(n) ? n : 0);
  const sNorm = Math.max(0, Math.min(100, finiteOr0(s))) / 100;
  const vNorm = Math.max(0, Math.min(100, finiteOr0(v))) / 100;
  const hNorm = ((finiteOr0(h) % 360) + 360) % 360;

  const c = vNorm * sNorm;
  const x = c * (1 - Math.abs(((hNorm / 60) % 2) - 1));
  const m = vNorm - c;

  let r = 0, g = 0, b = 0;
  if (hNorm >= 0 && hNorm < 60) {
    r = c; g = x; b = 0;
  } else if (hNorm >= 60 && hNorm < 120) {
    r = x; g = c; b = 0;
  } else if (hNorm >= 120 && hNorm < 180) {
    r = 0; g = c; b = x;
  } else if (hNorm >= 180 && hNorm < 240) {
    r = 0; g = x; b = c;
  } else if (hNorm >= 240 && hNorm < 300) {
    r = x; g = 0; b = c;
  } else {
    r = c; g = 0; b = x;
  }

  return {
    r: Math.round((r + m) * 255),
    g: Math.round((g + m) * 255),
    b: Math.round((b + m) * 255),
  };
}

// Convert RGB (0-255) to HSV
export function rgbToHsv(r: number, g: number, b: number): HSV {
  const clamp255 = (n: number) => Number.isFinite(n)
    ? Math.max(0, Math.min(255, n)) : 0;
  const rNorm = clamp255(r) / 255;
  const gNorm = clamp255(g) / 255;
  const bNorm = clamp255(b) / 255;

  const max = Math.max(rNorm, gNorm, bNorm);
  const min = Math.min(rNorm, gNorm, bNorm);
  const diff = max - min;

  let h = 0;
  if (diff !== 0) {
    if (max === rNorm) {
      h = ((gNorm - bNorm) / diff) % 6;
    } else if (max === gNorm) {
      h = (bNorm - rNorm) / diff + 2;
    } else {
      h = (rNorm - gNorm) / diff + 4;
    }
    h = Math.round(h * 60);
    if (h < 0) h += 360;
  }

  const s = max === 0 ? 0 : Math.round((diff / max) * 100);
  const v = Math.round(max * 100);

  return { h, s, v };
}

// Adjust HEX brightness
export function adjustColorBrightness(hexStr: string, percent: number): string {
  const { r, g, b } = hexToRgb(hexStr);
  const factor = 1 + percent / 100;
  return rgbToHex(r * factor, g * factor, b * factor);
}

// WCAG 2.x relative luminance (problem 39, 2026-12-14: the old YIQ>=150
// threshold picked white text on 11 of the 18 accent presets below the
// AA 4.5:1 ratio). Picking black-or-white by true contrast ratio always
// reaches >= ~4.58:1, so every accent foreground passes AA.
export function relativeLuminance(hexStr: string): number {
  const { r, g, b } = hexToRgb(hexStr);
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** WCAG contrast ratio between two hex colours, 1..21. */
export function contrastRatio(hexA: string, hexB: string): number {
  const la = relativeLuminance(hexA);
  const lb = relativeLuminance(hexB);
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

// Contrasting text colour (#000000 or #ffffff) on an accent background:
// whichever truly contrasts more (AA >= 4.5:1 for every colour).
export function getContrastTextColor(hexStr: string): string {
  return contrastRatio(hexStr, '#000000') >= contrastRatio(hexStr, '#ffffff')
    ? '#000000'
    : '#ffffff';
}

// Readable text colour on a light (white) background: keep the accent
// hue, darken in steps until it reaches AA 4.5:1 against white.
export function getReadableTextForLightMode(hexStr: string): string {
  if (contrastRatio(hexStr, '#ffffff') >= 4.5) return hexStr;
  let { r, g, b } = hexToRgb(hexStr);
  for (let i = 0; i < 40; i++) {
    r *= 0.88; g *= 0.88; b *= 0.88;
    const candidate = rgbToHex(r, g, b);
    if (contrastRatio(candidate, '#ffffff') >= 4.5) return candidate;
  }
  return '#0f172a';
}

// Apply dynamic surface tokens for Tinted Light & Dark modes so surfaces always match the active accent
function syncThemeSurfaceTokens(root: HTMLElement, effectivePrimary: string, isDark: boolean) {
  const isTinted = root.classList.contains('tinted');
  const isAmoled = root.classList.contains('amoled') || root.getAttribute('data-amoled') === 'true';

  if (isTinted && !isDark) {
    root.style.setProperty('--background', `color-mix(in srgb, ${effectivePrimary} 7%, #f8fafc)`);
    root.style.setProperty('--surface', `color-mix(in srgb, ${effectivePrimary} 3.5%, #ffffff)`);
    root.style.setProperty('--surface-hover', `color-mix(in srgb, ${effectivePrimary} 8.5%, #f1f5f9)`);
    root.style.setProperty('--surface-border', `color-mix(in srgb, ${effectivePrimary} 20%, #e2e8f0)`);
    root.style.setProperty('--surface-border-soft', `color-mix(in srgb, ${effectivePrimary} 12%, #f1f5f9)`);
    root.style.setProperty('--text-main', '#0f172a');
    root.style.setProperty('--text-muted', `color-mix(in srgb, ${effectivePrimary} 30%, #64748b)`);
  } else if (isDark && !isAmoled) {
    root.style.setProperty('--surface', `color-mix(in srgb, ${effectivePrimary} 4%, #0a0c10)`);
    root.style.setProperty('--surface-hover', `color-mix(in srgb, ${effectivePrimary} 8%, #12131a)`);
    root.style.setProperty('--surface-border', `color-mix(in srgb, ${effectivePrimary} 15%, #1e293b)`);
    root.style.setProperty('--surface-border-soft', `color-mix(in srgb, ${effectivePrimary} 8%, #161821)`);
    root.style.removeProperty('--background');
    root.style.removeProperty('--text-main');
    root.style.removeProperty('--text-muted');
  } else {
    root.style.removeProperty('--background');
    root.style.removeProperty('--surface');
    root.style.removeProperty('--surface-hover');
    root.style.removeProperty('--surface-border');
    root.style.removeProperty('--surface-border-soft');
    root.style.removeProperty('--text-main');
    root.style.removeProperty('--text-muted');
  }
}

// Apply accent color to document root (CSS variables or standard class)
export function applyAccentToDocument(colorKeyOrHex: string) {
  const PRESET_CLASSES = [
    'accent-blue', 'accent-green', 'accent-purple', 'accent-orange', 'accent-red',
    'accent-teal', 'accent-indigo', 'accent-rose', 'accent-amber', 'accent-emerald',
    'accent-fuchsia', 'accent-cyan', 'accent-violet', 'accent-slate', 'accent-pink',
    'accent-lime', 'accent-darkblue', 'accent-white', 'accent-black'
  ];

  // Remove existing preset classes
  PRESET_CLASSES.forEach(cls => document.documentElement.classList.remove(cls));

  const root = document.documentElement;
  const isDark = root.classList.contains('dark') || root.classList.contains('amoled');

  const PRESET_MAP: Record<string, string> = {
    blue: '#3b82f6',
    green: '#22c55e',
    purple: '#a855f7',
    orange: '#f97316',
    red: '#ef4444',
    teal: '#14b8a6',
    indigo: '#6366f1',
    rose: '#f43f5e',
    amber: '#f59e0b',
    emerald: '#10b981',
    fuchsia: '#d946ef',
    cyan: '#06b6d4',
    violet: '#8b5cf6',
    slate: '#64748b',
    pink: '#ec4899',
    lime: '#84cc16',
    darkblue: '#1e40af',
    white: '#ffffff',
    black: '#000000',
  };

  let hex = '#3b82f6';
  const cleanKey = colorKeyOrHex.replace(/^accent-/, '').replace(/^hex-/, '').trim();

  if (PRESET_MAP[cleanKey]) {
    hex = PRESET_MAP[cleanKey];
    root.classList.add(`accent-${cleanKey}`);
  } else {
    let raw = cleanKey;
    if (!raw.startsWith('#')) raw = `#${raw}`;
    if (/^#[0-9A-Fa-f]{6}$/.test(raw) || /^#[0-9A-Fa-f]{3}$/.test(raw)) {
      hex = raw;
    }
  }

  const normalizedHex = hex.toLowerCase();
  const rgb = hexToRgb(hex);

  // Boody wears the theme (device 2026-12-19: colour never changed):
  // most palette shades are stored as raw hex, so no accent-* class is
  // added and the CSS hue rules never matched. Derive the robot's
  // outfit filter from the actual accent hex for EVERY accent —
  // preset, shade, or custom picker colour. Base outfit is red (~2°).
  {
    const r = rgb.r / 255, g = rgb.g / 255, b = rgb.b / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    let hue = 0;
    if (d > 0) {
      if (max === r) hue = ((g - b) / d) % 6;
      else if (max === g) hue = (b - r) / d + 2;
      else hue = (r - g) / d + 4;
      hue *= 60; if (hue < 0) hue += 360;
    }
    const sat = max === 0 ? 0 : d / max;
    const filter = sat < 0.12
      ? `saturate(0) brightness(${max > 0.85 ? 1.3 : max < 0.2 ? 0.62 : 0.95})`
      : `hue-rotate(${Math.round(hue - 2)}deg) saturate(${Math.min(1.6, Math.max(0.55, sat / 0.75)).toFixed(2)})`;
    root.style.setProperty('--boody-filter', filter);
  }
  const yiq = (rgb.r * 299 + rgb.g * 587 + rgb.b * 114) / 1000;

  const isWhiteAccent = yiq >= 240 || normalizedHex === '#ffffff' || normalizedHex === '#fff' || cleanKey === 'white';
  const isBlackAccent = yiq <= 45 || normalizedHex === '#000000' || normalizedHex === '#000' || cleanKey === 'black';

  if (isWhiteAccent) {
    if (isDark) {
      root.style.setProperty('--primary', '#ffffff');
      root.style.setProperty('--primary-fg', '#000000');
      root.style.setProperty('--primary-hover', '#f1f5f9');
      root.style.setProperty('--primary-soft', 'rgba(255, 255, 255, 0.16)');
      root.style.setProperty('--primary-border', 'rgba(255, 255, 255, 0.32)');
      root.style.setProperty('--primary-glow', '#ffffff');
      root.style.setProperty('--primary-text', '#ffffff');
      syncThemeSurfaceTokens(root, '#94a3b8', true);
    } else {
      root.style.setProperty('--primary', '#0f172a');
      root.style.setProperty('--primary-fg', '#ffffff');
      root.style.setProperty('--primary-hover', '#1e293b');
      root.style.setProperty('--primary-soft', 'rgba(15, 23, 42, 0.1)');
      root.style.setProperty('--primary-border', 'rgba(15, 23, 42, 0.22)');
      root.style.setProperty('--primary-glow', '#0f172a');
      root.style.setProperty('--primary-text', '#0f172a');
      syncThemeSurfaceTokens(root, '#475569', false);
    }
    return;
  }

  if (isBlackAccent) {
    if (isDark) {
      root.style.setProperty('--primary', '#ffffff');
      root.style.setProperty('--primary-fg', '#000000');
      root.style.setProperty('--primary-hover', '#f1f5f9');
      root.style.setProperty('--primary-soft', 'rgba(255, 255, 255, 0.16)');
      root.style.setProperty('--primary-border', 'rgba(255, 255, 255, 0.32)');
      root.style.setProperty('--primary-glow', '#ffffff');
      root.style.setProperty('--primary-text', '#ffffff');
      syncThemeSurfaceTokens(root, '#94a3b8', true);
    } else {
      root.style.setProperty('--primary', '#000000');
      root.style.setProperty('--primary-fg', '#ffffff');
      root.style.setProperty('--primary-hover', '#18181b');
      root.style.setProperty('--primary-soft', 'rgba(0, 0, 0, 0.1)');
      root.style.setProperty('--primary-border', 'rgba(0, 0, 0, 0.22)');
      root.style.setProperty('--primary-glow', '#000000');
      root.style.setProperty('--primary-text', '#000000');
      syncThemeSurfaceTokens(root, '#334155', false);
    }
    return;
  }

  let effectivePrimary = hex;
  let fg = getContrastTextColor(hex);
  let primaryText = hex;

  if (isDark) {
    // In Dark Mode, if accent color is dark (YIQ < 110), lighten --primary and --primary-text so buttons and text pop on dark bg
    if (yiq < 110) {
      effectivePrimary = adjustColorBrightness(hex, 50);
      fg = getContrastTextColor(effectivePrimary);
      primaryText = adjustColorBrightness(hex, 70);
    } else {
      primaryText = hex;
    }
  } else {
    // Light mode: ensure readable text color for light backgrounds
    primaryText = getReadableTextForLightMode(hex);
  }

  // Hover must move AWAY from the foreground colour or contrast drops
  // below AA: lighten under black text, darken under white text.
  const hoverHex = fg === '#000000' ? adjustColorBrightness(effectivePrimary, 12) : adjustColorBrightness(effectivePrimary, -12);
  const effRgb = hexToRgb(effectivePrimary);

  root.style.setProperty('--primary', effectivePrimary);
  root.style.setProperty('--primary-fg', fg);
  root.style.setProperty('--primary-hover', hoverHex);
  root.style.setProperty('--primary-soft', fg === '#000000' ? `rgba(${effRgb.r}, ${effRgb.g}, ${effRgb.b}, 0.22)` : `rgba(${effRgb.r}, ${effRgb.g}, ${effRgb.b}, 0.12)`);
  root.style.setProperty('--primary-border', fg === '#000000' ? `rgba(${effRgb.r}, ${effRgb.g}, ${effRgb.b}, 0.35)` : `rgba(${effRgb.r}, ${effRgb.g}, ${effRgb.b}, 0.26)`);
  root.style.setProperty('--primary-glow', effectivePrimary);
  root.style.setProperty('--primary-text', primaryText);

  syncThemeSurfaceTokens(root, effectivePrimary, isDark);
}

// Comprehensive Huge Palette with Color Families, Shades & Tints
export const COLOR_FAMILIES: ColorFamily[] = [
  {
    id: 'monochrome',
    nameAr: 'الأبيض والمونوكروم',
    nameEn: 'Monochrome & White',
    nameDe: 'Monochrom & Weiß',
    icon: '⚪',
    shades: [
      { name: 'Pure White', nameAr: 'أبيض نقي', nameDe: 'Reinweiß', hex: '#ffffff', presetKey: 'white' },
      { name: 'Off White', nameAr: 'أبيض مكسور', nameDe: 'Gebrochenes Weiß', hex: '#f8fafc' },
      { name: 'Soft Snow', nameAr: 'ثلج ناعم', nameDe: 'Sanfter Schnee', hex: '#f1f5f9' },
      { name: 'Platinum', nameAr: 'بلاتيني', nameDe: 'Platin', hex: '#e2e8f0' },
      { name: 'Silver Gray', nameAr: 'رمادي فضي', nameDe: 'Silbergrau', hex: '#cbd5e1' },
      { name: 'Slate', nameAr: 'رمادي أردوازي', nameDe: 'Schiefer', hex: '#64748b', presetKey: 'slate' },
      { name: 'Charcoal', nameAr: 'فحمي', nameDe: 'Anthrazit', hex: '#334155' },
      { name: 'Pure Black', nameAr: 'أسود نقي', nameDe: 'Reinschwarz', hex: '#000000' },
    ]
  },
  {
    id: 'blues',
    nameAr: 'الأزرق والسماوي',
    nameEn: 'Blues & Ocean',
    nameDe: 'Blau & Ozean',
    icon: '💙',
    shades: [
      { name: 'Sky 300', nameAr: 'سماوي 300', nameDe: 'Himmelblau 300', hex: '#7dd3fc' },
      { name: 'Light Blue', nameAr: 'أزرق فاتح', nameDe: 'Hellblau', hex: '#38bdf8' },
      { name: 'Classic Blue', nameAr: 'أزرق كلاسيكي', nameDe: 'Klassisches Blau', hex: '#3b82f6', presetKey: 'blue' },
      { name: 'Royal Blue', nameAr: 'أزرق ملكي', nameDe: 'Königsblau', hex: '#2563eb' },
      { name: 'Cobalt', nameAr: 'كوبالت', nameDe: 'Kobalt', hex: '#1d4ed8' },
      { name: 'Deep Navy', nameAr: 'كحلي عميق', nameDe: 'Tiefes Marineblau', hex: '#1e40af', presetKey: 'darkblue' },
      { name: 'Midnight', nameAr: 'منتصف الليل', nameDe: 'Mitternacht', hex: '#1e3a8a' },
      { name: 'Ice Blue', nameAr: 'أزرق جليدي', nameDe: 'Eisblau', hex: '#a5f3fc' },
    ]
  },
  {
    id: 'greens',
    nameAr: 'الأخضر والزمردي',
    nameEn: 'Greens & Emerald',
    nameDe: 'Grün & Smaragd',
    icon: '💚',
    shades: [
      { name: 'Mint 300', nameAr: 'نعناعي 300', nameDe: 'Minze 300', hex: '#6ee7b7' },
      { name: 'Emerald', nameAr: 'زمردي', nameDe: 'Smaragd', hex: '#10b981', presetKey: 'emerald' },
      { name: 'Fresh Green', nameAr: 'أخضر منعش', nameDe: 'Frisches Grün', hex: '#22c55e', presetKey: 'green' },
      { name: 'Forest', nameAr: 'غابات', nameDe: 'Waldgrün', hex: '#15803d' },
      { name: 'Deep Jade', nameAr: 'يشم عميق', nameDe: 'Tiefes Jade', hex: '#047857' },
      { name: 'Sage', nameAr: 'مريمية', nameDe: 'Salbei', hex: '#84a98c' },
      { name: 'Lime', nameAr: 'ليموني', nameDe: 'Limette', hex: '#84cc16', presetKey: 'lime' },
      { name: 'Neon Lime', nameAr: 'ليموني نيون', nameDe: 'Neon-Limette', hex: '#a3e635' },
    ]
  },
  {
    id: 'purples',
    nameAr: 'البنفسجي واللافندر',
    nameEn: 'Purples & Violet',
    nameDe: 'Violett & Lila',
    icon: '💜',
    shades: [
      { name: 'Soft Lavender', nameAr: 'لافندر ناعم', nameDe: 'Sanftes Lavendel', hex: '#c084fc' },
      { name: 'Violet', nameAr: 'بنفسجي', nameDe: 'Violett', hex: '#8b5cf6', presetKey: 'violet' },
      { name: 'Purple', nameAr: 'أرجواني', nameDe: 'Lila', hex: '#a855f7', presetKey: 'purple' },
      { name: 'Deep Plum', nameAr: 'برقوقي عميق', nameDe: 'Tiefes Pflaume', hex: '#7e22ce' },
      { name: 'Indigo', nameAr: 'نيلي', nameDe: 'Indigo', hex: '#6366f1', presetKey: 'indigo' },
      { name: 'Royal Purple', nameAr: 'بنفسجي ملكي', nameDe: 'Königslila', hex: '#6b21a8' },
      { name: 'Mulberry', nameAr: 'توتي', nameDe: 'Maulbeere', hex: '#581c87' },
      { name: 'Grape', nameAr: 'عنبي', nameDe: 'Traube', hex: '#4c1d95' },
    ]
  },
  {
    id: 'pinks',
    nameAr: 'الوردي والفوشيا',
    nameEn: 'Pinks & Fuchsia',
    nameDe: 'Pink & Fuchsia',
    icon: '💖',
    shades: [
      { name: 'Blush Pink', nameAr: 'وردي خجول', nameDe: 'Zartes Rosa', hex: '#f472b6' },
      { name: 'Vibrant Pink', nameAr: 'وردي نابض', nameDe: 'Lebhaftes Pink', hex: '#ec4899', presetKey: 'pink' },
      { name: 'Hot Pink', nameAr: 'وردي ساخن', nameDe: 'Knallpink', hex: '#db2777' },
      { name: 'Rose', nameAr: 'وردي', nameDe: 'Rosé', hex: '#f43f5e', presetKey: 'rose' },
      { name: 'Fuchsia', nameAr: 'فوشيا', nameDe: 'Fuchsia', hex: '#d946ef', presetKey: 'fuchsia' },
      { name: 'Deep Magenta', nameAr: 'ماجنتا عميق', nameDe: 'Tiefes Magenta', hex: '#c026d3' },
      { name: 'Raspberry', nameAr: 'توت العليق', nameDe: 'Himbeere', hex: '#be123c' },
      { name: 'Coral Rose', nameAr: 'وردي مرجاني', nameDe: 'Korallenrosa', hex: '#fb7185' },
    ]
  },
  {
    id: 'reds',
    nameAr: 'الأحمر والقرمزي',
    nameEn: 'Reds & Crimson',
    nameDe: 'Rot & Karmesin',
    icon: '❤️',
    shades: [
      { name: 'Light Salmon', nameAr: 'سلموني فاتح', nameDe: 'Helles Lachs', hex: '#fca5a5' },
      { name: 'Coral Red', nameAr: 'أحمر مرجاني', nameDe: 'Korallenrot', hex: '#f87171' },
      { name: 'Bright Red', nameAr: 'أحمر ساطع', nameDe: 'Leuchtendes Rot', hex: '#ef4444', presetKey: 'red' },
      { name: 'Crimson', nameAr: 'قرمزي', nameDe: 'Karmesin', hex: '#dc2626' },
      { name: 'Ruby', nameAr: 'ياقوتي', nameDe: 'Rubin', hex: '#b91c1c' },
      { name: 'Brick', nameAr: 'طوبي', nameDe: 'Ziegelrot', hex: '#991b1b' },
      { name: 'Dark Maroon', nameAr: 'عنابي داكن', nameDe: 'Dunkles Kastanienbraun', hex: '#7f1d1d' },
      { name: 'Fire Engine', nameAr: 'أحمر إطفاء', nameDe: 'Feuerwehrrot', hex: '#ff2a2a' },
    ]
  },
  {
    id: 'oranges',
    nameAr: 'البرتقالي والعنبر',
    nameEn: 'Oranges & Amber',
    nameDe: 'Orange & Bernstein',
    icon: '🧡',
    shades: [
      { name: 'Peach', nameAr: 'خوخي', nameDe: 'Pfirsich', hex: '#ff2d55' },
      { name: 'Bright Orange', nameAr: 'برتقالي ساطع', nameDe: 'Leuchtendes Orange', hex: '#f97316', presetKey: 'orange' },
      { name: 'Sunset', nameAr: 'غروب', nameDe: 'Sonnenuntergang', hex: '#ea580c' },
      { name: 'Burnt Orange', nameAr: 'برتقالي محروق', nameDe: 'Gebranntes Orange', hex: '#c2410c' },
      { name: 'Amber', nameAr: 'كهرماني', nameDe: 'Bernstein', hex: '#f59e0b', presetKey: 'amber' },
      { name: 'Warm Yellow', nameAr: 'أصفر دافئ', nameDe: 'Warmes Gelb', hex: '#eab308' },
      { name: 'Gold Amber', nameAr: 'ذهبي كهرماني', nameDe: 'Goldbernstein', hex: '#d97706' },
      { name: 'Rust', nameAr: 'صدئي', nameDe: 'Rost', hex: '#9a3412' },
    ]
  },
  {
    id: 'cyans',
    nameAr: 'التركواز والتيل',
    nameEn: 'Cyans & Teal',
    nameDe: 'Türkis & Teal',
    icon: '🩵',
    shades: [
      { name: 'Light Cyan', nameAr: 'سماوي فاتح', nameDe: 'Helles Cyan', hex: '#67e8f9' },
      { name: 'Electric Cyan', nameAr: 'سماوي كهربائي', nameDe: 'Elektrisches Cyan', hex: '#06b6d4', presetKey: 'cyan' },
      { name: 'Aqua', nameAr: 'مائي', nameDe: 'Aqua', hex: '#22d3ee' },
      { name: 'Teal', nameAr: 'أخضر مزرق', nameDe: 'Petrol', hex: '#14b8a6', presetKey: 'teal' },
      { name: 'Deep Teal', nameAr: 'أخضر مزرق عميق', nameDe: 'Tiefes Petrol', hex: '#0d9488' },
      { name: 'Dark Cyan', nameAr: 'سماوي داكن', nameDe: 'Dunkles Cyan', hex: '#0e7490' },
      { name: 'Seafoam', nameAr: 'رغوة البحر', nameDe: 'Meeresschaum', hex: '#5eead4' },
      { name: 'Ocean Teal', nameAr: 'أخضر محيطي', nameDe: 'Ozean-Petrol', hex: '#115e59' },
    ]
  },
  {
    id: 'grays',
    nameAr: 'الرمادي والسلات',
    nameEn: 'Grays & Slates',
    nameDe: 'Grau & Schiefer',
    icon: '🩶',
    shades: [
      { name: 'Light Slate', nameAr: 'أردوازي فاتح', nameDe: 'Helles Schiefer', hex: '#94a3b8' },
      { name: 'Slate', nameAr: 'رمادي أردوازي', nameDe: 'Schiefer', hex: '#64748b', presetKey: 'slate' },
      { name: 'Cool Gray', nameAr: 'رمادي بارد', nameDe: 'Kühles Grau', hex: '#475569' },
      { name: 'Charcoal', nameAr: 'فحمي', nameDe: 'Anthrazit', hex: '#334155' },
      { name: 'Zinc', nameAr: 'زنك', nameDe: 'Zink', hex: '#52525b' },
      { name: 'Dark Graphite', nameAr: 'غرافيت داكن', nameDe: 'Dunkler Graphit', hex: '#1f2937' },
      { name: 'Titanium', nameAr: 'تيتانيوم', nameDe: 'Titan', hex: '#374151' },
      { name: 'Steel', nameAr: 'فولاذي', nameDe: 'Stahl', hex: '#6b7280' },
    ]
  }
];
