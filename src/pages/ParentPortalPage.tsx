/**
 * Parent portal page — public, read-only except the B6 "I paid" button
 * (POST /api/parent/confirm-payment, files a notice for the teacher only).
 * Route: #/parent/<token> (token in the URL hash fragment, never in path/query).
 * Data comes ONLY from POST /api/parent/resolve (token in the JSON body).
 * The parent browser never reads Firestore directly.
 *
 * Redesign v4 (approved 2026-11-28): language picker first (ar/de/en,
 * remembered), professional compact layout, CSS-only animations, bottom bar
 * opening sub-pages under the same token (#/parent/<token>[/<page>]),
 * recordings of past lessons (video links only — never a live meeting
 * link), grades, academic level + skills, cycle position, homework
 * completion, last payment, what was taught. The DTO is fetched once per
 * token and shared across sub-pages; placeholder "no homework" rows are
 * filtered out here too, so a stale snapshot can never show them.
 *
 * App-design re-skin (approved 2026-11-29, preview
 * ~/workspace/review/portal-app-design-preview.html): the teacher app's
 * tokens — page #f8fafc, cards #ffffff, border #e2e8f0, blue #3b82f6
 * default accent, font-black headings, rounded-2xl cards + shadow,
 * sticky app-style header, floating glass dock bottom bar. Dark mode
 * follows the app's dark tokens (page #000000, surface #0a0c10).
 * Accent picker (2026-11-29): the parent picks one of the app's accent
 * colors on the first-visit language screen; the choice is stored in
 * localStorage ('parent-portal-accent') and re-themes the page via CSS
 * variables (light + dark variants); a palette button in the header
 * changes it later. Each browser keeps its own choice — it never
 * touches the teacher's dl_accent_color and never leaks to another
 * parent.
 *
 * Design option (2026-12-11, Abdo: the new design is an OPTION, never
 * forced): the portal offers the current design ('classic', the default)
 * and Direction 1 "Warm Gold Editorial" ('gold': navy #0F1E33 + gold
 * #C9A227 + cream #F7F2E8, serif German headings). The switch lives UP
 * TOP in the header palette panel, next to the accent colours — not in
 * settings, not at the bottom. Stored per-parent in localStorage
 * ('parent-portal-design'); missing/invalid means classic, so the portal
 * renders exactly as before until the parent opts in. The page applies
 * it as one `pp-gold` class on .pp-root; every gold rule is scoped under
 * .pp-root.pp-gold, so with the toggle off no gold rule can match.
 *
 * Unslop pass 2026-11-28 (light slop / polish mode — direction kept, craft
 * tightened): one digit system (Western digits everywhere, dates use
 * numberingSystem 'latn'), no uppercase tracked labels, no trailing periods
 * on short interface strings, filled accent buttons use --pp-on-accent so
 * dark-mode contrast passes, level dot colors darkened to 4.5:1, trend bars
 * neutral except the latest (accent), radii/spacing on the 4px scale.
 * Bottom bar: the app's floating glass dock (rounded 26px, backdrop-blur,
 * translucent), pinned above the viewport bottom on every sub-page,
 * content clearance calc(96px + safe-area) so it never covers content;
 * active tab unmistakable — accent text on a soft accent pill. Entrance
 * fade is opacity-only so the fixed bar never jumps on load (a transform
 * on the wrapping ancestor would re-parent it during the animation).
 * Direction — Product: a read-only page where a parent follows one child's
 * German lessons. Character: calm, exact, a little warm. World: the
 * teacher's app — cool slate, blue ink, a gold crest. Moments: the
 * teacher's crest in the header (real brand, gold #D4AF37, untouched);
 * the attendance ring and the level dot in the parent's chosen accent.
 * Signature: the floating glass dock; status as quiet colored text,
 * never pills.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TeacherCrestLogo } from '../shared/components/TeacherCrestLogo';
import { fetchHomeworkApi, getVercelPublicDomain } from '../shared/firebaseCloudSync';
import {
  extractParentPortalSubPage,
  extractParentPortalTokenFromLocation,
  familyChoiceStorageKey,
  type ParentPortalSubPage
} from '../shared/parentPortalToken';

export { familyChoiceStorageKey };
import { buildShortHomeworkShareUrl } from '../shared/homeworkStorageSync';
import {
  dedupePortalHomeworkText,
  filterPortalHomeworkRows
} from '../services/parentPortalSnapshotPublisher';
import { groupPaymentHistoryRows } from '../shared/parentPortalService';
import {
  classifyParentConfirmPaymentResponse,
  formatRemainingLessons,
  resolvePortalPaymentPresentation
} from '../shared/parentPortalPaymentPresentation';
import type {
  ParentPortalDto,
  ParentPortalHomeworkDtoRow,
  ParentPortalRecordingEntry
} from '../shared/parentPortalTypes';
import {
  normalizeParentPortalDto,
  normalizeParentPortalFamilyList,
  portalStudentDisplayName
} from '../shared/parentPortalTypes';
import { isGrainHostUrl, isRecordingHostUrl } from '../shared/recordingMirrors';
import { maybeStartParentPortalTour } from '../utils/parentPortalTour';

type PortalLang = 'ar' | 'de' | 'en';
type PortalState =
  | { kind: 'loading' }
  | { kind: 'not_found' }
  | { kind: 'no_snapshot' }
  | { kind: 'error'; message: string }
  | { kind: 'pick_child'; students: { studentId: string; name: string; nameAr?: string; nameEn?: string; groupName: string; avatarUrl?: string }[] }
  | { kind: 'ready'; dto: ParentPortalDto };

const LANG_STORAGE_KEY = 'parent-portal-lang';


// --- Parent accent picker (2026-11-29, Abdo: same colors as the teacher
// app, offered on the first-visit language screen) ---
// The palette is the app's own AccentColor list (src/types/index.ts:360)
// with the exact hex values from the app's PRESET_MAP
// (src/utils/colorUtils.ts:189-209). Stored under its own key so a
// parent's choice never touches the teacher's dl_accent_color and never
// leaks to another parent — each browser keeps its own choice.
export const PORTAL_ACCENT_KEY = 'parent-portal-accent';

export const PORTAL_ACCENTS: { key: string; name: string; hex: string }[] = [
  { key: 'blue', name: 'Blue', hex: '#3b82f6' },
  { key: 'green', name: 'Green', hex: '#22c55e' },
  { key: 'purple', name: 'Purple', hex: '#a855f7' },
  { key: 'orange', name: 'Orange', hex: '#f97316' },
  { key: 'red', name: 'Red', hex: '#ef4444' },
  { key: 'teal', name: 'Teal', hex: '#14b8a6' },
  { key: 'indigo', name: 'Indigo', hex: '#6366f1' },
  { key: 'rose', name: 'Rose', hex: '#f43f5e' },
  { key: 'amber', name: 'Amber', hex: '#f59e0b' },
  { key: 'emerald', name: 'Emerald', hex: '#10b981' },
  { key: 'fuchsia', name: 'Fuchsia', hex: '#d946ef' },
  { key: 'cyan', name: 'Cyan', hex: '#06b6d4' },
  { key: 'violet', name: 'Violet', hex: '#8b5cf6' },
  { key: 'slate', name: 'Slate', hex: '#64748b' },
  { key: 'pink', name: 'Pink', hex: '#ec4899' },
  { key: 'lime', name: 'Lime', hex: '#84cc16' },
  { key: 'darkblue', name: 'Navy', hex: '#1e40af' },
  { key: 'white', name: 'White', hex: '#ffffff' }
];

const PORTAL_ACCENT_DEFAULT = 'blue';

function portalHexToRgb(hex: string): { r: number; g: number; b: number } {
  let h = hex.trim().replace(/^#/, '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  if (!/^[0-9A-Fa-f]{6}$/.test(h)) return { r: 59, g: 130, b: 246 };
  const n = parseInt(h, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function portalYiq(hex: string): number {
  const { r, g, b } = portalHexToRgb(hex);
  return (r * 299 + g * 587 + b * 114) / 1000;
}

function portalAdjustBrightness(hex: string, percent: number): string {
  const { r, g, b } = portalHexToRgb(hex);
  const f = 1 + percent / 100;
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  const to2 = (v: number) => clamp(v).toString(16).padStart(2, '0');
  return `#${to2(r * f)}${to2(g * f)}${to2(b * f)}`;
}

function portalRgba(hex: string, alpha: number): string {
  const { r, g, b } = portalHexToRgb(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}

// WCAG 2.1 contrast (review P1-2, 2026-11-29): the old YIQ >= 150 rule
// picked white text that fails the 4.5:1 AA minimum on 11 of the 18
// accents — including the default blue (3.68:1). Text colors are now
// chosen by the REAL relative-luminance contrast ratio:
// - on-accent text is whichever of black/white scores higher (for any
//   color that maximum is >= ~4.58:1, so all 18 buttons pass AA);
// - accent text on light backgrounds is the accent darkened just enough
//   to reach 4.5:1 against its soft fill (10% accent over white — the
//   strictest light background it sits on: the active bottom-bar tab);
// - accent text in dark mode is the dark accent lightened just enough
//   to reach 4.5:1 against its soft fill (20% accent over #0a0c10).
// (The app's own colorUtils.ts still uses YIQ — the portal does not
// share that code, so fixing the portal alone is enough here.)
function portalRelativeLuminance(hex: string): number {
  const { r, g, b } = portalHexToRgb(hex);
  const lin = (c: number): number => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function portalContrastRatio(fgHex: string, bgHex: string): number {
  const l1 = portalRelativeLuminance(fgHex);
  const l2 = portalRelativeLuminance(bgHex);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

// Black or white, whichever reads better on the accent (real WCAG ratio).
function portalBestOnAccentColor(accentHex: string): string {
  return portalContrastRatio('#ffffff', accentHex) >=
    portalContrastRatio('#000000', accentHex)
    ? '#ffffff'
    : '#000000';
}

// The opaque color of `hex` at `alpha` over `bgHex` (what rgba() over a
// solid background actually looks like).
function portalBlendOver(hex: string, alpha: number, bgHex: string): string {
  const fg = portalHexToRgb(hex);
  const bg = portalHexToRgb(bgHex);
  const mix = (f: number, b: number) => Math.round(alpha * f + (1 - alpha) * b);
  const to2 = (v: number) => v.toString(16).padStart(2, '0');
  return `#${to2(mix(fg.r, bg.r))}${to2(mix(fg.g, bg.g))}${to2(mix(fg.b, bg.b))}`;
}

// Darken just enough to read on a light background (>= 4.5:1), 5% steps;
// darkest slate fallback (always passes on white).
function portalDarkenToContrast(hex: string, bgHex: string): string {
  for (let pct = 0; pct <= 90; pct += 5) {
    const c = portalAdjustBrightness(hex, -pct);
    if (portalContrastRatio(c, bgHex) >= 4.5) return c;
  }
  return '#0f172a';
}

// Lighten just enough to read on a dark background (>= 4.5:1), 5% steps;
// white fallback (always passes on black).
function portalLightenToContrast(hex: string, bgHex: string): string {
  for (let pct = 0; pct <= 90; pct += 5) {
    const c = portalAdjustBrightness(hex, pct);
    if (portalContrastRatio(c, bgHex) >= 4.5) return c;
  }
  return '#ffffff';
}

/**
 * Light + dark CSS-variable values for one accent key. Unknown keys fall
 * back to blue. The page sets these as --pp-acc-* on .pp-root; the
 * stylesheet maps them onto --pp-accent / --pp-on-accent / ... and the
 * dark media query swaps in the -d variants (inline custom properties
 * cannot be overridden by a stylesheet rule, so the indirection is
 * required).
 */
export function resolvePortalAccentVars(key: string): Record<string, string> {
  const found = PORTAL_ACCENTS.find((a) => a.key === key);
  const hex = found ? found.hex : '#3b82f6';
  const isWhite = hex.toLowerCase() === '#ffffff';
  // White accent (like the app): dark slate in light mode, white in dark mode.
  const lightAccent = isWhite ? '#0f172a' : hex;
  const lightOn = portalBestOnAccentColor(lightAccent);
  // Accent text sits on white cards AND on the 10% soft fill of the
  // active bottom-bar tab — darken against the soft fill, the stricter
  // of the two backgrounds.
  const lightSoftBg = portalBlendOver(lightAccent, 0.1, '#ffffff');
  const lightText = isWhite ? '#0f172a' : portalDarkenToContrast(hex, lightSoftBg);
  const darkAccent =
    isWhite ? '#ffffff' : portalYiq(hex) < 110 ? portalAdjustBrightness(hex, 50) : hex;
  const darkOn = portalBestOnAccentColor(darkAccent);
  // Dark-mode accent text sits on the near-black card AND on the 20%
  // soft fill of the active tab — lighten the dark accent against the
  // soft fill, the stricter of the two.
  const darkSoftBg = portalBlendOver(darkAccent, 0.2, '#0a0c10');
  const darkText = isWhite ? '#ffffff' : portalLightenToContrast(darkAccent, darkSoftBg);
  return {
    '--pp-acc-l': lightAccent,
    '--pp-acc-on-l': lightOn,
    '--pp-acc-soft-l': portalRgba(lightAccent, 0.1),
    '--pp-acc-bord-l': portalRgba(lightAccent, 0.2),
    '--pp-acc-text-l': lightText,
    '--pp-acc-d': darkAccent,
    '--pp-acc-on-d': darkOn,
    '--pp-acc-soft-d': portalRgba(darkAccent, 0.2),
    '--pp-acc-bord-d': portalRgba(darkAccent, 0.3),
    '--pp-acc-text-d': darkText
  };
}

export function loadSavedPortalAccent(): string {
  try {
    const v = window.localStorage.getItem(PORTAL_ACCENT_KEY);
    if (v && PORTAL_ACCENTS.some((a) => a.key === v)) return v;
  } catch {
    // Storage unavailable — default blue.
  }
  return PORTAL_ACCENT_DEFAULT;
}

export function savePortalAccent(key: string): void {
  const next = PORTAL_ACCENTS.some((a) => a.key === key) ? key : PORTAL_ACCENT_DEFAULT;
  try {
    window.localStorage.setItem(PORTAL_ACCENT_KEY, next);
  } catch {
    // Ignore storage failures — the page still works for this visit.
  }
}

// --- Parent design option (2026-12-11, Abdo: the Warm Gold Editorial
// design is an OPTION, never forced) ---
// 'classic' = the current design (the default); 'gold' = Direction 1
// "Warm Gold Editorial" (redesign-directions-2026-12-11.md + preview
// a-portal-home.png): cream ground, navy ink, gold accents, serif German
// headings. The switch lives in the header palette panel, next to the
// accent colours. Stored per-parent under its own key so it never touches
// the teacher's settings and never leaks to another parent — each browser
// keeps its own choice. Missing/invalid storage means classic.
export const PORTAL_DESIGN_KEY = 'parent-portal-design';

export type PortalDesign = 'classic' | 'gold';

const PORTAL_DESIGN_DEFAULT: PortalDesign = 'classic';

// Warm Gold Editorial tokens (light + dark), the single source of truth:
// the <style> block interpolates them under .pp-root.pp-gold, and the
// tests assert their contrast from this same object. Every text pair
// scores >= 4.5:1 (WCAG AA) — verified in portalDesignToggle20261211.
// Gold #C9A227 with navy #0F1E33 on-accent text is 6.92:1; accent text
// is a darkened gold (#7A5F16) in light mode and a lightened gold
// (#D4AF37) in dark mode, never the raw gold on a light background.
export const PORTAL_GOLD_TOKENS: {
  light: Record<string, string>;
  dark: Record<string, string>;
} = {
  light: {
    '--pp-page': '#F7F2E8',
    '--pp-card': '#FFFDF7',
    '--pp-text': '#0F1E33',
    '--pp-secondary': '#33415C',
    '--pp-muted': '#6E6A5E',
    '--pp-border': '#E3D5B8',
    '--pp-accent': '#C9A227',
    '--pp-on-accent': '#0F1E33',
    '--pp-accent-soft': 'rgba(201,162,39,.10)',
    '--pp-accent-border': 'rgba(201,162,39,.35)',
    '--pp-accent-text': '#7A5F16',
    '--pp-good': '#065F46',
    '--pp-warn': '#92400E',
    '--pp-bad': '#B91C1C'
  },
  dark: {
    '--pp-page': '#0F1E33',
    '--pp-card': '#16283F',
    '--pp-text': '#F7F2E8',
    '--pp-secondary': '#D8DEE9',
    '--pp-muted': '#9AA7BD',
    '--pp-border': 'rgba(201,162,39,.28)',
    '--pp-accent': '#C9A227',
    '--pp-on-accent': '#0F1E33',
    '--pp-accent-soft': 'rgba(201,162,39,.20)',
    '--pp-accent-border': 'rgba(201,162,39,.45)',
    '--pp-accent-text': '#D4AF37',
    '--pp-good': '#4cc38a',
    '--pp-warn': '#fbbf24',
    '--pp-bad': '#f87171'
  }
};

/** One `k:v;` string from a token map — interpolated into the <style> block. */
function portalCssVars(vars: Record<string, string>): string {
  return Object.entries(vars)
    .map(([k, v]) => `${k}:${v};`)
    .join(' ');
}

export function loadSavedPortalDesign(): PortalDesign {
  try {
    const v = window.localStorage.getItem(PORTAL_DESIGN_KEY);
    if (v === 'gold' || v === 'classic') return v;
  } catch {
    // Storage unavailable — the classic design.
  }
  return PORTAL_DESIGN_DEFAULT;
}

export function savePortalDesign(next: string): void {
  const value: PortalDesign = next === 'gold' ? 'gold' : 'classic';
  try {
    window.localStorage.setItem(PORTAL_DESIGN_KEY, value);
  } catch {
    // Ignore storage failures — the page still works for this visit.
  }
}
const TEACHER_WHATSAPP_URL = 'https://wa.me/201156435802';

/** Standalone Herr Abdul-rahman course portal — opened in the browser, never embedded. */
const COURSE_PORTAL_URL = 'https://herr-abdul-rahman.vercel.app';

/**
 * LEGACY guest key for the course site (?guest=), kept only as a
 * fallback for a DTO from an older server. S7-26: the server now sends
 * dto.courseGuestKey — one stable opaque key per student, identical via
 * solo link, family link and after token rotation. This legacy key
 * (raw studentId for a family pick, token hash for a solo link) split
 * one child into two course profiles; progress saved under it on the
 * course origin cannot be migrated from here (different origin), so it
 * stays under the old profile and new visits use the server key. NEVER
 * the token itself, or the course link would leak portal access.
 */
const courseGuestKey = (studentId: string | null, tok: string | null): string => {
  if (studentId) return studentId.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
  if (!tok) return '';
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < tok.length; i++) {
    const ch = tok.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `t${(h2 >>> 0).toString(16)}${(h1 >>> 0).toString(16)}`;
};

const LEVEL_LABELS: Record<PortalLang, Record<string, string>> = {
  ar: {
    excellent: 'ممتاز',
    very_good: 'جيد جداً',
    good: 'جيد',
    developing: 'يتطور',
    needs_support: 'يحتاج دعم'
  },
  de: {
    excellent: 'Ausgezeichnet',
    very_good: 'Sehr gut',
    good: 'Gut',
    developing: 'In Entwicklung',
    needs_support: 'Braucht Unterstützung'
  },
  en: {
    excellent: 'Excellent',
    very_good: 'Very good',
    good: 'Good',
    developing: 'Developing',
    needs_support: 'Needs support'
  }
};

const SKILL_LABELS: Record<PortalLang, Record<string, string>> = {
  ar: {
    speaking: 'التحدث',
    reading: 'القراءة',
    writing: 'الكتابة',
    understanding: 'الفهم',
    participation: 'المشاركة',
    focus: 'التركيز',
    memorization: 'حفظ الكلمات',
    listening: 'الاستماع'
  },
  de: {
    speaking: 'Sprechen',
    reading: 'Lesen',
    writing: 'Schreiben',
    understanding: 'Verstehen',
    participation: 'Teilnahme',
    focus: 'Konzentration',
    memorization: 'Wortschatz',
    listening: 'Hören'
  },
  en: {
    speaking: 'Speaking',
    reading: 'Reading',
    writing: 'Writing',
    understanding: 'Understanding',
    participation: 'Participation',
    focus: 'Focus',
    memorization: 'Memorization',
    listening: 'Listening'
  }
};

const PAYMENT_LABELS: Record<PortalLang, Record<string, string>> = {
  ar: { paid: 'مدفوع', pending: 'بانتظار الدفع', partial: 'مدفوع جزئياً', exempted: 'معفي', not_paid: 'لم يُدفع', due: 'مستحق' },
  de: { paid: 'Bezahlt', pending: 'Ausstehend', partial: 'Teilweise bezahlt', exempted: 'Befreit', not_paid: 'Nicht bezahlt', due: 'Fällig' },
  en: { paid: 'Paid', pending: 'Pending', partial: 'Partially paid', exempted: 'Exempted', not_paid: 'Not paid', due: 'Due' }
};

const T: Record<PortalLang, Record<string, string>> = {
  ar: {
    portal: 'بوابة متابعة الطالب',
    teacher: 'Herr Abdul-rahman',
    pickLang: 'اختاري لغة العرض',
    pickLangSub: 'Choose your language · Wähle deine Sprache',
    pickColor: 'اختاري لون الصفحة',
    designPick: 'شكل البوابة',
    designClassic: 'التصميم الحالي',
    designGold: 'التصميم الذهبي',
    designGoldColorsNote: 'الألوان تخص التصميم الحالي',
    loading: 'جارٍ تحميل البوابة…',
    notFound: 'الرابط غير موجود أو تم إيقافه',
    notFoundHint: 'اطلب رابط جديد من المعلم',
    noSnapshot: 'البيانات لسه متجهزتش',
    noSnapshotHint: 'الرابط صحيح، لكن بيانات الطالب لسه متنشرتش — اطلب من المعلم يحدّث البيانات',
    errorTitle: 'حصل خطأ',
    errorGeneric: 'تعذر تحميل البوابة الآن — تحقق من الإنترنت ثم حاول مرة أخرى',
    tooMany: 'طلبات كثيرة جداً — يرجى الانتظار دقيقة ثم المحاولة مرة أخرى',
    level: 'المستوى الأكاديمي',
    latestEval: 'آخر تقييم',
    skills: 'المهارات',
    grades: 'الدرجات',
    dictation: 'الإملاء',
    homeworkGrade: 'الواجب',
    exam: 'الامتحان',
    dictationAvg: 'متوسط الإملاء',
    homeworkAvg: 'متوسط الواجب',
    examAvg: 'متوسط الامتحان',
    certificates: 'الشهادات',
    noCertificates: 'لا توجد شهادات بعد',
    noGrades: 'لا توجد درجات بعد',
    homework: 'الهومورك',
    completion: 'إنجاز الواجب',
    ofLast: 'من آخر',
    showAll: 'عرض كل الواجبات',
    hideAll: 'إخفاء الواجبات القديمة',
    viewAllRec: 'عرض كل التسجيلات',
    hideRec: 'عرض تسجيلات أقل',
    viewAllAtt: 'عرض كل الحصص',
    hideAtt: 'عرض حصص أقل',
    noHw: 'لا يوجد هومورك حالياً',
    done: 'تم',
    pending: 'لسه',
    upcoming: 'الواجب الجاي',
    attempts: 'المحاولات',
    enterHw: 'ادخل الواجب',
    watchFirst: 'شاهد التسجيل أولاً ثم حل الواجب',
    deadlineUntil: 'حتى',
    attendance: 'الحضور',
    noAttendance: 'لا توجد حصص بعد',
    present: 'حاضر',
    late: 'متأخر',
    absent: 'غائب',
    lesson: 'حصة',
    recordings: 'التسجيلات',
    watch: 'شاهد التسجيل',
    server1: 'سيرفر 1 (يوتيوب)',
    server2: 'سيرفر 2 (ديليموشن)',
    server3: 'سيرفر 3 (تيليجرام)',
    joinTelegram: 'انضم لقناة المجموعة (تيليجرام)',
    serverGrain: 'سيرفر Grain',
    noRecordings: 'لا توجد تسجيلات بعد',
    nextLessons: 'الحصة الجاية',
    noNext: 'لا توجد حصة قادمة مجدولة',
    online: 'أونلاين',
    offline: 'حضوري',
    taught: 'ما تم شرحه في آخر حصة',
    taughtHistory: 'ما تم شرحه في الحصص السابقة',
    payment: 'الدفع',
    amountDue: 'المبلغ المستحق',
    cycleFee: 'رسوم الدورة',
    cyclePaid: 'المدفوع منها',
    cycleDiscount: 'الخصم',
    partial: 'دفعة جزئية',
    paymentNoPrice: 'الرسوم لم تُحدَّد بعد',
    paymentNoPriceSub: 'المعلم لسه ما حدّدش رسوم الدورة — هتظهر هنا أول ما تتحدد.',
    paymentDueOnCompletion: 'الدفع مع اكتمال السايكل',
    paymentDueAtCycleEnd: 'مع اكتمال السايكل',
    iPaid: 'أنا دفعت',
    paidSent: 'تم إرسال التأكيد',
    paidSentSub: 'المعلم هيشوف التأكيد ويسجّل الدفع',
    paidError: 'تعذّر الإرسال — حاول مرة أخرى',
    paidNothingDue: 'لا يوجد مبلغ مستحق الآن — حدّث الصفحة عشان تشوف آخر حالة',
    lastPayment: 'آخر دفعة',
    paymentHistory: 'آخر المدفوعات',
    currency: 'جنيه',
    feedback: 'آخر ملاحظة من المعلم',
    previousNotes: 'ملاحظات سابقة',
    noFeedback: 'لا توجد ملاحظة بعد',
    updated: 'آخر تحديث',
    retry: 'حاول مرة أخرى',
    refresh: 'تحديث',
    pickChild: 'مين اللي عايز تتابعه؟',
    pickChildSub: 'اختار واحد من ولادك عشان تشوف بياناته',
    switchChild: 'تبديل الطفل',
    studentFallback: 'طالب',
    privacy: 'الرابط خاص بطفلك فقط — لا تشاركه مع أحد',
    contact: 'تواصل مع المعلم',
    navHome: 'الرئيسية',
    navRec: 'التسجيلات',
    navHw: 'الواجب',
    navGr: 'الدرجات',
    navAtt: 'الحضور',
    navCourse: 'الكورس',
    cycle: 'الحصة',
    cycleOf: 'من',
  },
  de: {
    portal: 'Elternportal',
    teacher: 'Herr Abdul-rahman',
    pickLang: 'Sprache wählen',
    pickLangSub: 'Choose your language · اختاري لغة العرض',
    pickColor: 'Farbe wählen',
    designPick: 'Portal-Design',
    designClassic: 'Klassisch',
    designGold: 'Gold-Editorial',
    designGoldColorsNote: 'Farben gelten für das klassische Design',
    loading: 'Portal wird geladen…',
    notFound: 'Der Link existiert nicht oder wurde deaktiviert',
    notFoundHint: 'Bitte frage den Lehrer nach einem neuen Link',
    noSnapshot: 'Die Daten sind noch nicht bereit',
    noSnapshotHint: 'Der Link ist richtig, aber die Daten wurden noch nicht veröffentlicht — bitte den Lehrer um eine Aktualisierung',
    errorTitle: 'Ein Fehler ist aufgetreten',
    errorGeneric: 'Das Portal konnte nicht geladen werden — bitte Internet prüfen und erneut versuchen',
    tooMany: 'Zu viele Anfragen — bitte eine Minute warten und erneut versuchen',
    level: 'Akademisches Niveau',
    latestEval: 'Letzte Bewertung',
    skills: 'Fähigkeiten',
    grades: 'Noten',
    dictation: 'Diktat',
    homeworkGrade: 'Hausaufgabe',
    exam: 'Prüfung',
    dictationAvg: 'Diktat-Durchschnitt',
    homeworkAvg: 'Hausaufgaben-Durchschnitt',
    examAvg: 'Prüfungs-Durchschnitt',
    certificates: 'Zertifikate',
    noCertificates: 'Noch keine Zertifikate',
    noGrades: 'Keine Noten',
    homework: 'Hausaufgaben',
    completion: 'Hausaufgaben-Quote',
    ofLast: 'von',
    showAll: 'Alle Hausaufgaben anzeigen',
    hideAll: 'Ältere ausblenden',
    viewAllRec: 'Alle Aufzeichnungen anzeigen',
    hideRec: 'Weniger Aufzeichnungen anzeigen',
    viewAllAtt: 'Alle Stunden anzeigen',
    hideAtt: 'Weniger Stunden anzeigen',
    noHw: 'Keine Hausaufgaben',
    done: 'Erledigt',
    pending: 'Offen',
    upcoming: 'Nächste Hausaufgabe',
    attempts: 'Versuche',
    enterHw: 'Hausaufgabe öffnen',
    watchFirst: 'Erst Aufnahme ansehen, dann Hausaufgabe lösen',
    deadlineUntil: 'bis',
    attendance: 'Anwesenheit',
    noAttendance: 'Noch keine Stunden',
    present: 'Anwesend',
    late: 'Verspätet',
    absent: 'Abwesend',
    lesson: 'Stunde',
    recordings: 'Aufzeichnungen',
    watch: 'Ansehen',
    server1: 'Server 1 (YouTube)',
    server2: 'Server 2 (Dailymotion)',
    server3: 'Server 3 (Telegram)',
    joinTelegram: 'Gruppenkanal beitreten (Telegram)',
    serverGrain: 'Grain-Server',
    noRecordings: 'Keine Aufzeichnungen',
    nextLessons: 'Nächste Stunde',
    noNext: 'Keine Stunde geplant',
    online: 'Online',
    offline: 'Präsenz',
    taught: 'Zuletzt behandelter Stoff',
    taughtHistory: 'Früher behandelter Stoff',
    payment: 'Zahlung',
    amountDue: 'Offener Betrag',
    cycleFee: 'Kursgebühr',
    cyclePaid: 'Bereits gezahlt',
    cycleDiscount: 'Rabatt',
    partial: 'Teilzahlung',
    paymentNoPrice: 'Gebühr noch nicht festgelegt',
    paymentNoPriceSub: 'Der Lehrer hat die Kursgebühr noch nicht festgelegt — sie erscheint hier, sobald sie gesetzt ist.',
    paymentDueOnCompletion: 'Zahlung bei Zyklusende',
    paymentDueAtCycleEnd: 'bei Zyklusende',
    iPaid: 'Ich habe bezahlt',
    paidSent: 'Bestätigung gesendet',
    paidSentSub: 'Der Lehrer sieht die Bestätigung und trägt die Zahlung ein',
    paidError: 'Senden fehlgeschlagen — bitte erneut versuchen',
    paidNothingDue: 'Aktuell ist kein Betrag fällig — bitte Seite aktualisieren',
    lastPayment: 'Letzte Zahlung',
    paymentHistory: 'Letzte Zahlungen',
    currency: '£',
    feedback: 'Neueste Notiz',
    previousNotes: 'Frühere Notizen',
    noFeedback: 'Keine Notiz',
    updated: 'Zuletzt aktualisiert',
    retry: 'Erneut versuchen',
    refresh: 'Aktualisieren',
    pickChild: 'Welches Kind möchtest du verfolgen?',
    pickChildSub: 'Wähle eines deiner Kinder, um seine Daten zu sehen',
    switchChild: 'Kind wechseln',
    studentFallback: 'Schüler',
    privacy: 'Dieser Link ist nur für dein Kind — bitte nicht teilen.',
    contact: 'Lehrer kontaktieren',
    navHome: 'Start',
    navRec: 'Aufzeichnungen',
    navHw: 'Hausaufgaben',
    navGr: 'Noten',
    navAtt: 'Anwesenheit',
    navCourse: 'Kurs',
    cycle: 'Stunde',
    cycleOf: 'von',
  },
  en: {
    portal: 'Parent Portal',
    teacher: 'Herr Abdul-rahman',
    pickLang: 'Choose your language',
    pickLangSub: 'اختاري لغة العرض · Wähle deine Sprache',
    pickColor: 'Choose a color',
    designPick: 'Portal design',
    designClassic: 'Classic',
    designGold: 'Gold editorial',
    designGoldColorsNote: 'Colors apply to the classic design',
    loading: 'Loading the portal…',
    notFound: 'The link does not exist or was disabled',
    notFoundHint: 'Please ask the teacher for a new link',
    noSnapshot: 'The data is not ready yet',
    noSnapshotHint: 'The link is correct, but the student data has not been published yet — please ask the teacher to update it',
    errorTitle: 'Something went wrong',
    errorGeneric: 'The portal could not be loaded — please check your internet and try again',
    tooMany: 'Too many requests — please wait a minute and try again',
    level: 'Academic Level',
    latestEval: 'Latest evaluation',
    skills: 'Skills',
    grades: 'Grades',
    dictation: 'Dictation',
    homeworkGrade: 'Homework',
    exam: 'Exam',
    dictationAvg: 'Dictation average',
    homeworkAvg: 'Homework average',
    examAvg: 'Exam average',
    certificates: 'Certificates',
    noCertificates: 'No certificates yet',
    noGrades: 'No grades yet',
    homework: 'Homework',
    completion: 'Homework completion',
    ofLast: 'of last',
    showAll: 'Show all homework',
    hideAll: 'Hide older homework',
    viewAllRec: 'Show all recordings',
    hideRec: 'Show fewer recordings',
    viewAllAtt: 'Show all lessons',
    hideAtt: 'Show fewer lessons',
    noHw: 'No homework right now',
    done: 'Done',
    pending: 'Pending',
    upcoming: 'Upcoming homework',
    attempts: 'Attempts',
    enterHw: 'Open homework',
    watchFirst: 'Watch the recording first, then solve the homework',
    deadlineUntil: 'until',
    attendance: 'Attendance',
    noAttendance: 'No lessons yet',
    present: 'Present',
    late: 'Late',
    absent: 'Absent',
    lesson: 'Lesson',
    recordings: 'Recordings',
    watch: 'Watch',
    server1: 'Server 1 (YouTube)',
    server2: 'Server 2 (Dailymotion)',
    server3: 'Server 3 (Telegram)',
    joinTelegram: 'Join the group channel (Telegram)',
    serverGrain: 'Grain server',
    noRecordings: 'No recordings yet',
    nextLessons: 'Next Lesson',
    noNext: 'No lesson scheduled',
    online: 'Online',
    offline: 'In-Person',
    taught: 'Covered in the last lesson',
    taughtHistory: 'Covered in earlier lessons',
    payment: 'Payment',
    amountDue: 'Amount due',
    cycleFee: 'Cycle fee',
    cyclePaid: 'Paid so far',
    cycleDiscount: 'Discount',
    partial: 'Partial payment',
    paymentNoPrice: 'Fee not set yet',
    paymentNoPriceSub: 'The teacher hasn\'t set the cycle fee yet — it will appear here as soon as it is set.',
    paymentDueOnCompletion: 'Payment at cycle end',
    paymentDueAtCycleEnd: 'at cycle end',
    iPaid: 'I paid',
    paidSent: 'Confirmation sent',
    paidSentSub: 'The teacher will see the confirmation and record the payment',
    paidError: 'Could not send — please try again',
    paidNothingDue: 'Nothing is due right now — refresh to see the latest status',
    lastPayment: 'Last payment',
    paymentHistory: 'Recent payments',
    currency: 'EGP',
    feedback: 'Latest Note',
    previousNotes: 'Previous notes',
    noFeedback: 'No note yet',
    updated: 'Last updated',
    retry: 'Try again',
    refresh: 'Refresh',
    pickChild: 'Which child do you want to follow?',
    pickChildSub: 'Choose one of your children to see their progress',
    switchChild: 'Switch child',
    studentFallback: 'Student',
    privacy: 'This link is only for your child — please don’t share it.',
    contact: 'Contact teacher',
    navHome: 'Home',
    navRec: 'Recordings',
    navHw: 'Homework',
    navGr: 'Grades',
    navAtt: 'Attendance',
    navCourse: 'Course',
    cycle: 'Lesson',
    cycleOf: 'of',
  }
};

const CANCELLED_LABEL: Record<PortalLang, (n: number) => string> = {
  ar: (n) => (n === 1 ? 'حصة اتلغت' : n === 2 ? 'حصتان اتلغوا' : `${n} حصص اتلغوا`),
  de: (n) => `${n} ${n === 1 ? 'Stunde' : 'Stunden'} abgesagt`,
  en: (n) => `${n} ${n === 1 ? 'lesson' : 'lessons'} cancelled`
};

const LOCALES: Record<PortalLang, string> = { ar: 'ar-EG', de: 'de-DE', en: 'en-GB' };

function loadSavedLang(): PortalLang | null {
  try {
    const v = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (v === 'ar' || v === 'de' || v === 'en') return v;
  } catch {
    // Storage unavailable — the picker shows every visit.
  }
  return null;
}

/**
 * Review 13 #30: a date-only value is a calendar date, not an instant.
 * Parsing it as LOCAL midnight then formatting in Africa/Cairo shifted
 * it a day back for parents east of Cairo. Date-only values (ISO or
 * DD/MM/YYYY) are built at UTC noon and formatted in UTC, so the
 * printed day is always the stored day; real datetimes keep Cairo.
 */
function parsePortalDate(value: string): { date: Date; dateOnly: boolean } | null {
  const raw = String(value || '').trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw);
  if (iso || dmy) {
    const [y, m, d] = iso
      ? [Number(iso[1]), Number(iso[2]), Number(iso[3])]
      : [Number(dmy![3]), Number(dmy![2]), Number(dmy![1])];
    const date = new Date(Date.UTC(y, m - 1, d, 12));
    return Number.isNaN(date.getTime()) ? null : { date, dateOnly: true };
  }
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? null : { date, dateOnly: false };
}

function formatDate(value: string, lang: PortalLang): string {
  try {
    const parsed = parsePortalDate(value);
    if (!parsed) return value;
    return parsed.date.toLocaleDateString(LOCALES[lang], {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      timeZone: parsed.dateOnly ? 'UTC' : 'Africa/Cairo',
      numberingSystem: 'latn'
    });
  } catch {
    return value;
  }
}

function formatDateShort(value: string, lang: PortalLang): string {
  try {
    const parsed = parsePortalDate(value);
    if (!parsed) return value;
    return parsed.date.toLocaleDateString(LOCALES[lang], {
      day: 'numeric',
      month: 'short',
      timeZone: parsed.dateOnly ? 'UTC' : 'Africa/Cairo',
      numberingSystem: 'latn'
    });
  } catch {
    return value;
  }
}

function formatDateTime(iso: string, lang: PortalLang): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString(LOCALES[lang], {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Africa/Cairo',
      numberingSystem: 'latn'
    });
  } catch {
    return iso;
  }
}

function firstNameOf(name: string): string {
  return (name || '').trim().split(/\s+/)[0] || name || '';
}

/**
 * Mirror fields on a recording entry (Grain→Dailymotion plan 2026-12-05).
 * The app agent owns ParentPortalRecordingEntry in shared/parentPortalTypes;
 * this alias keeps the reader compiling until those fields land on the
 * shared type — at merge it is the same shape as the contract.
 */
type RecordingEntryWithMirrors = ParentPortalRecordingEntry & {
  grainUrl?: string;
  youtubeUrl?: string;
  dailymotionUrl?: string;
  dailymotionEmbedUrl?: string;
  telegramUrl?: string;
};

/** Which server buttons a recording row shows (DM plan 2026-12-05). */
export interface RecordingServerButtons {
  /** Old snapshots (url only): the single Watch link, exactly as before. */
  showWatch: boolean;
  showYoutube: boolean;
  showDailymotion: boolean;
  /** Telegram mirror (Server 3) — t.me/c message link when complete. */
  showTelegram: boolean;
  /** Only when NO mirror is complete AND a Grain URL is known. */
  showGrain: boolean;
  youtubeUrl: string | null;
  dailymotionUrl: string | null;
  telegramUrl: string | null;
  /** Baked Dailymotion player embed URL (Player ID required) —
   *  null when missing: the row falls back to an external DM link. */
  dailymotionEmbedUrl: string | null;
  /** grainUrl when known, else the entry url. */
  grainUrl: string;
}

/** Grain free-plan retention: a Grain share link dies 30 days after the
 * lesson (R1-23, 2026-12-06). */
export const GRAIN_LINK_RETENTION_DAYS = 30;

/** True when the recording date is more than 30 days before `nowMs`. */
export function isGrainRecordingExpired(date: string, nowMs: number = Date.now()): boolean {
  const ms = Date.parse(date.length === 10 ? `${date}T00:00:00` : date);
  if (Number.isNaN(ms)) return false;
  return nowMs - ms > GRAIN_LINK_RETENTION_DAYS * 24 * 60 * 60 * 1000;
}

// Only http(s) may become an href/iframe src — a javascript:/data: value
// in a snapshot/DTO row must never execute in the portal origin on tap.
export function safePortalHttpUrl(value: unknown): string {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  return /^https?:\/\//i.test(trimmed) ? trimmed : '';
}

/**
 * Pure server-button decision for one portal recording row. The Grain
 * button disappears once ANY mirror (YouTube, Dailymotion or Telegram) is complete;
 * an entry with only `url` (old snapshots) renders the single Watch link.
 * Never throws; blank strings count as absent.
 * R1-23: a Grain link older than the 30-day retention is DEAD — it is
 * never offered as a working button (nor as the Watch fallback), so a
 * dead video cannot look available. A complete mirror, or a non-Grain
 * `url` (e.g. a teacher-pasted YouTube link), still renders.
 * `nowMs` is injectable so tests can pin "today".
 */
export function resolveRecordingServerButtons(
  rec: ParentPortalRecordingEntry,
  nowMs: number = Date.now()
): RecordingServerButtons {
  const r = rec as RecordingEntryWithMirrors;
  const youtubeUrl = safePortalHttpUrl(r.youtubeUrl);
  const dailymotionUrl = safePortalHttpUrl(r.dailymotionUrl);
  const telegramUrl = safePortalHttpUrl(r.telegramUrl);
  const dailymotionEmbedUrl = safePortalHttpUrl(r.dailymotionEmbedUrl);
  const grainUrl = safePortalHttpUrl(r.grainUrl) || safePortalHttpUrl(rec.url);
  const hasMirror = Boolean(youtubeUrl || dailymotionUrl || telegramUrl);
  const grainExpired = isGrainRecordingExpired(rec.date, nowMs);
  const hasGrainUrl = Boolean(safePortalHttpUrl(r.grainUrl)) && !grainExpired;
  // The plain Watch link is only a fallback for a LIVE url: when the
  // entry's only url is an expired Grain link, there is nothing to watch.
  const urlIsDeadGrain = grainExpired && isGrainHostUrl(rec.url);
  // A legacy polluted url (homework/material link) is never a Watch
  // target (Jungen 5C Nov 13, 2026-12-09).
  const urlIsRecording = isRecordingHostUrl(rec.url);
  return {
    showWatch: !hasMirror && !hasGrainUrl && !urlIsDeadGrain && urlIsRecording,
    showYoutube: Boolean(youtubeUrl),
    showDailymotion: Boolean(dailymotionUrl),
    showTelegram: Boolean(telegramUrl),
    showGrain: !hasMirror && hasGrainUrl,
    youtubeUrl: youtubeUrl || null,
    dailymotionUrl: dailymotionUrl || null,
    telegramUrl: telegramUrl || null,
    dailymotionEmbedUrl: dailymotionEmbedUrl || null,
    grainUrl
  };
}

export const ParentPortalPage: React.FC = () => {
  const [state, setState] = useState<PortalState>({ kind: 'loading' });
  const [lang, setLang] = useState<PortalLang | null>(() => loadSavedLang());
  const [accent, setAccent] = useState<string>(() => loadSavedPortalAccent());
  const [design, setDesign] = useState<PortalDesign>(() => loadSavedPortalDesign());
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [showAllHw, setShowAllHw] = useState(false);
  // R1-28 (2026-12-06): recordings show the newest 5 first; the rest
  // need one tap (the DTO/snapshot carry 20 now).
  const [showAllRec, setShowAllRec] = useState(false);
  // A7 (sixth-pass 2026-12-07): same show-all pattern for attendance —
  // newest 5 first, the rest (up to 20) one tap away.
  const [showAllAtt, setShowAllAtt] = useState(false);
  // Dailymotion in-portal player: index of the recording card whose DM
  // iframe is open (home preview and recordings tab never render together,
  // so one index covers both — they share renderRecRow).
  const [expandedDmIdx, setExpandedDmIdx] = useState<number | null>(null);
  // Sub-page from the hash (#/parent/<token>[/<page>]); the DTO is fetched
  // once per token and shared across sub-pages — tab navigation never
  // refetches, it only switches the page.
  const [activeTab, setActiveTab] = useState<ParentPortalSubPage>(() =>
    extractParentPortalSubPage(window.location.pathname, window.location.hash)
  );
  const [token, setToken] = useState<string | null>(null);
  // B6 "I paid" — local UI state only. The button writes a NOTICE on the
  // server (POST /api/parent/confirm-payment); it never changes any number,
  // status, or record shown on the portal.
  const [paidState, setPaidState] = useState<'idle' | 'sending' | 'sent' | 'error' | 'nothing_due'>('idle');
  const lastTokenRef = useRef<string | null>(null);
  // Family token: the children list from the picker step (for "switch child").
  const [familyStudents, setFamilyStudents] = useState<
    { studentId: string; name: string; nameAr?: string; nameEn?: string; groupName: string; avatarUrl?: string }[] | null
  >(null);
  // The child currently shown (null = single-student token).
  const currentStudentIdRef = useRef<string | null>(null);
  // S8-25: monotonic resolve sequence — superseded by a newer link/child
  // (switching children keeps the same token)
  // must invalidate an in-flight resolve for the previous child.
  const resolveSeqRef = useRef(0);
  // S7-26: server-derived stable course guest key from the DTO.
  const courseGuestKeyRef = useRef<string | null>(null);

  const uiLang: PortalLang = lang || 'ar';
  const t = T[uiLang];
  const dir = uiLang === 'ar' ? 'rtl' : 'ltr';

  const chooseLang = (next: PortalLang) => {
    setLang(next);
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, next);
    } catch {
      // Ignore storage failures — the page still works for this visit.
    }
  };

  const chooseAccent = (next: string) => {
    const key = PORTAL_ACCENTS.some((a) => a.key === next) ? next : 'blue';
    setAccent(key);
    savePortalAccent(key);
    setPaletteOpen(false);
  };

  // Design option (2026-12-11): classic (default) or Warm Gold Editorial.
  // The gold design forces the gold accent, so the colour dots below only
  // re-theme the classic design while gold is on — the hint in the panel
  // says so, and the saved accent still applies when switching back.
  const chooseDesign = (next: PortalDesign) => {
    setDesign(next);
    savePortalDesign(next);
    setPaletteOpen(false);
  };

  // Light + dark accent values, applied as --pp-acc-* on .pp-root by shell().
  const accentVars = useMemo(() => resolvePortalAccentVars(accent), [accent]);
  const currentAccentHex =
    PORTAL_ACCENTS.find((a) => a.key === accent)?.hex || '#3b82f6';

  const renderAccentDots = () => (
    <div className="pp-dots" role="group" aria-label={t.pickColor}>
      {PORTAL_ACCENTS.map((a) => (
        <button
          key={a.key}
          type="button"
          data-accent={a.key}
          className={`pp-dot${accent === a.key ? ' on' : ''}`}
          style={{ '--dot': a.hex } as React.CSSProperties}
          title={a.name}
          aria-label={a.name}
          aria-pressed={accent === a.key}
          onClick={() => chooseAccent(a.key)}
        />
      ))}
    </div>
  );

  // Per-child UI state must never leak to a sibling: an expanded
  // Dailymotion player (autoplay iframe) or a show-all list opened for
  // one child reopened on the next child's same-index row.
  const resetPerChildUi = useCallback(() => {
    setShowAllHw(false);
    setShowAllRec(false);
    setShowAllAtt(false);
    setExpandedDmIdx(null);
    setPaletteOpen(false);
  }, []);

  const resolve = useCallback(async (studentId?: string) => {
    const seq = ++resolveSeqRef.current;
    resetPerChildUi();
    const tok = extractParentPortalTokenFromLocation(
      window.location.pathname,
      window.location.hash
    );
    if (!tok) {
      // Review20 fix3 (army18 P3-7): a portal route with no/garbage
      // token must not keep the previous child's DTO (or picker, guest
      // key, paid state) alive under the new URL.
      lastTokenRef.current = null;
      currentStudentIdRef.current = null;
      courseGuestKeyRef.current = null;
      setFamilyStudents(null);
      setToken(null);
      setPaidState('idle');
      setState({ kind: 'not_found' });
      return;
    }
    // R1-15 (2026-12-06): opening a second family's link in the SAME
    // tab must never show the first family's names — not even briefly.
    // A token change drops the previous family's picker list / picked
    // child immediately (before the fetch), and a response that arrives
    // after ANOTHER token took over is discarded instead of overwriting
    // the new family's page (the old resolve had no such guard, so a
    // slow first response could replace the second family's DTO).
    if (tok !== lastTokenRef.current) {
      setFamilyStudents(null);
      currentStudentIdRef.current = null;
      courseGuestKeyRef.current = null;
    }
    lastTokenRef.current = tok;
    setToken(tok);
    setState({ kind: 'loading' });
    // A fresh resolve (new link / switched child) clears the B6 "I paid"
    // confirmation — it belongs to the previous child/visit.
    setPaidState('idle');
    // Team30 #22: terminal/transient failure states clear per-family
    // state — switch-child must not reopen the picker for a dead
    // token, and a remembered choice for a removed child is dropped.
    const clearFamilyState = (dropRemembered: boolean) => {
      setFamilyStudents(null);
      currentStudentIdRef.current = null;
      courseGuestKeyRef.current = null;
      if (dropRemembered) {
        try {
          window.sessionStorage.removeItem(familyChoiceStorageKey(tok));
        } catch {
          // Ignore storage failures.
        }
      }
    };
    try {
      const res = await fetchHomeworkApi('/api/parent/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(studentId ? { token: tok, studentId } : { token: tok })
      });
      if (lastTokenRef.current !== tok || resolveSeqRef.current !== seq) return; // superseded
      if (res.status === 404) {
        clearFamilyState(true);
        setState({ kind: 'not_found' });
        return;
      }
      if (res.status === 429) {
        clearFamilyState(false);
        setState({
          kind: 'error',
          message: T[loadSavedLang() || 'ar'].tooMany
        });
        return;
      }
      if (!res.ok) {
        clearFamilyState(false);
        setState({
          kind: 'error',
          message: T[loadSavedLang() || 'ar'].errorGeneric
        });
        return;
      }
      const data = (await res.json()) as any;
      if (lastTokenRef.current !== tok || resolveSeqRef.current !== seq) return; // superseded while parsing
      // Family token: the server returns the children list first — the
      // parent picks one child, then we resolve again with that studentId.
      if (Array.isArray(data?.students)) {
        // Review20 army18: drop malformed/duplicate picker entries.
        const list = normalizeParentPortalFamilyList(data.students);
        if (list.length === 0) {
          clearFamilyState(true);
          setState({ kind: 'no_snapshot' });
          return;
        }
        setFamilyStudents(list);
        if (!studentId) {
          // Remembered choice (this browser): skip the picker.
          let remembered: string | null = null;
          try {
            remembered = window.sessionStorage.getItem(familyChoiceStorageKey(tok));
          } catch {
            remembered = null;
          }
          if (remembered && list.some((s) => s.studentId === remembered)) {
            currentStudentIdRef.current = remembered;
            void resolve(remembered);
            return;
          }
          if (remembered) {
            // Remembered child was removed from the family link.
            try {
              window.sessionStorage.removeItem(familyChoiceStorageKey(tok));
            } catch {
              // Ignore storage failures.
            }
          }
        }
        setState({ kind: 'pick_child', students: list });
        return;
      }
      // Review20 army18: normalize the DTO at the boundary — a
      // malformed field must degrade, not crash the parent page, and
      // the course guest key must never echo the raw token.
      const dto = normalizeParentPortalDto(data, tok);
      if (!dto) {
        clearFamilyState(false);
        setState({ kind: 'no_snapshot' });
        return;
      }
      currentStudentIdRef.current = studentId || null;
      courseGuestKeyRef.current = dto.courseGuestKey || null;
      if (studentId) {
        try {
          window.sessionStorage.setItem(familyChoiceStorageKey(tok), studentId);
        } catch {
          // Ignore storage failures.
        }
      }
      setState({ kind: 'ready', dto });
    } catch (err) {
      if (resolveSeqRef.current !== seq) return; // superseded child/link
      clearFamilyState(false);
      setState({
        kind: 'error',
        message:
          err instanceof Error && err.message
            ? err.message
            : T[loadSavedLang() || 'ar'].errorGeneric
      });
    }
  }, [resetPerChildUi]);

  const switchChild = useCallback(() => {
    resolveSeqRef.current += 1; // invalidate any in-flight resolve
    resetPerChildUi();
    setPaidState('idle');
    const tok = lastTokenRef.current;
    if (tok) {
      try {
        window.sessionStorage.removeItem(familyChoiceStorageKey(tok));
      } catch {
        // Ignore storage failures.
      }
    }
    currentStudentIdRef.current = null;
    courseGuestKeyRef.current = null;
    if (familyStudents && familyStudents.length > 1) {
      setState({ kind: 'pick_child', students: familyStudents });
    } else {
      void resolve();
    }
  }, [familyStudents, resolve, resetPerChildUi]);

  // B6 "I paid": confirm to the teacher that this child was paid for. The
  // server files a NOTICE only — the portal's numbers and status stay
  // exactly as they are until the teacher records the payment himself.
  // Family token: the picked child (currentStudentIdRef) is sent so the
  // notice lands on the right child.
  const confirmPayment = useCallback(async () => {
    const tok = token || lastTokenRef.current;
    // S8-25: pin the child at tap time; a switch mid-flight must not
    // file (or display) the confirmation under the other child.
    const pinnedStudentId = currentStudentIdRef.current;
    if (!tok || paidState === 'sending' || paidState === 'sent' || paidState === 'nothing_due') return;
    setPaidState('sending');
    try {
      const res = await fetchHomeworkApi('/api/parent/confirm-payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          pinnedStudentId ? { token: tok, studentId: pinnedStudentId } : { token: tok }
        )
      });
      const data = (await res.json().catch(() => null)) as any;
      if (currentStudentIdRef.current !== pinnedStudentId || lastTokenRef.current !== tok) return;
      // Review20 army18: 409 nothing_due is not a retryable error —
      // the amount stopped being due; say so instead of "try again".
      setPaidState(classifyParentConfirmPaymentResponse(res.status, data));
    } catch {
      if (currentStudentIdRef.current === pinnedStudentId && lastTokenRef.current === tok) {
        setPaidState('error');
      }
    }
  }, [token, paidState]);

  useEffect(() => {
    void resolve();
    const onHash = () => {
      // Switching sub-pages only switches the page — the DTO is fetched
      // once per token. A different token (new link) refetches.
      setActiveTab(
        extractParentPortalSubPage(window.location.pathname, window.location.hash)
      );
      const nextToken = extractParentPortalTokenFromLocation(
        window.location.pathname,
        window.location.hash
      );
      // Review20 fix3 (army18 P3-7): ANY token change refetches —
      // including to a malformed/missing token, which resolve() lands
      // on not_found with the previous DTO cleared. Same token (sub-
      // page switch) still does not refetch.
      if (nextToken !== lastTokenRef.current) {
        void resolve();
      }
    };
    window.addEventListener('hashchange', onHash);
    window.addEventListener('popstate', onHash);
    return () => {
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('popstate', onHash);
    };
  }, [resolve]);

  // A new sub-page always starts at the top.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [activeTab]);

  // Driver.js first-visit tour (2026-12-20): once per device, only
  // after the parent picked a language and the home page is ready.
  useEffect(() => {
    if (!lang || state.kind !== 'ready' || activeTab !== 'home') return;
    const timer = window.setTimeout(() => {
      void maybeStartParentPortalTour(uiLang);
    }, 600);
    return () => window.clearTimeout(timer);
  }, [lang, state.kind, activeTab, uiLang]);

  const goToTab = (tab: ParentPortalSubPage) => {
    const tok =
      token ||
      extractParentPortalTokenFromLocation(window.location.pathname, window.location.hash);
    if (!tok) return;
    const next = tab === 'home' ? `#/parent/${tok}` : `#/parent/${tok}/${tab}`;
    if (window.location.hash === next) return;
    window.location.hash = next;
  };

  // Open the standalone course in the browser as this student's own local
  // guest profile (?guest= only): the course saves the guest's lessons
  // locally on this device, per student, with no login and no picker.
  // R1-27 (2026-12-06): the child's FULL NAME used to travel in the URL
  // (?guest=<id>&name=<full name>) — visible in history, shared links
  // and server logs. The guest key alone identifies the profile; the
  // course site must not require `name`.
  const openCourse = () => {
    // S7-26: prefer the server's stable per-student key; the legacy
    // studentId/token-hash key is only for an older server's DTO.
    const key =
      courseGuestKeyRef.current || courseGuestKey(currentStudentIdRef.current, token);
    const q = new URLSearchParams();
    if (key) q.set('guest', key);
    const url = q.toString() ? `${COURSE_PORTAL_URL}?${q.toString()}` : COURSE_PORTAL_URL;
    window.open(url, '_blank');
  };

  const shell = (children: React.ReactNode) => (
    <div
      dir={dir}
      lang={LOCALES[uiLang]}
      className={design === 'gold' ? 'pp-root pp-gold' : 'pp-root'}
      style={accentVars as React.CSSProperties}
    >
      <style>{`
        .pp-root { --pp-page:#f8fafc; --pp-card:#ffffff; --pp-text:#0f172a; --pp-secondary:#334155; --pp-muted:#64748b; --pp-border:#e2e8f0; --pp-accent:var(--pp-acc-l); --pp-on-accent:var(--pp-acc-on-l); --pp-accent-soft:var(--pp-acc-soft-l); --pp-accent-border:var(--pp-acc-bord-l); --pp-accent-text:var(--pp-acc-text-l); --pp-good:#059669; --pp-warn:#d97706; --pp-bad:#ef4444; min-height:100dvh; background:var(--pp-page); color:var(--pp-text); font-family:'Alexandria','Cairo',system-ui,sans-serif; letter-spacing:0; }
        @media (prefers-color-scheme: dark) { .pp-root { --pp-page:#000000; --pp-card:#0a0c10; --pp-text:#f8fafc; --pp-secondary:#e2e8f0; --pp-muted:#94a3b8; --pp-border:rgba(255,255,255,.08); --pp-accent:var(--pp-acc-d); --pp-on-accent:var(--pp-acc-on-d); --pp-accent-soft:var(--pp-acc-soft-d); --pp-accent-border:var(--pp-acc-bord-d); --pp-accent-text:var(--pp-acc-text-d); --pp-good:#4cc38a; --pp-warn:#fbbf24; --pp-bad:#f87171; } }
        .pp-wrap { max-width:640px; margin:0 auto; padding:24px 16px calc(96px + env(safe-area-inset-bottom, 0px)); animation:pp-fade .35s cubic-bezier(0.22,1,0.36,1); }
        /* Header (Abdo 2026-12-10): logo + one-line title/subtitle, clean
           segmented language control, tidy accent dot. No wrapping —
           title block flexes and ellipsizes instead of breaking lines. */
        .pp-head { position:sticky; top:0; z-index:30; display:flex; align-items:center; gap:8px; margin:0 -16px; padding:8px 12px; background:var(--pp-card); border-bottom:1px solid var(--pp-border); box-shadow:0 1px 2px rgba(15,23,42,.04); }
        .pp-head-title { flex:1 1 auto; min-width:0; }
        .pp-head h1 { font-size:15px; font-weight:900; letter-spacing:0; line-height:1.25; margin:0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
        .pp-head p { font-size:11.5px; font-weight:600; color:var(--pp-muted); margin:1px 0 0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
        .pp-lswitch { margin-inline-start:auto; display:flex; gap:2px; flex:none; padding:2px; border:1px solid var(--pp-border); border-radius:999px; background:var(--pp-page); }
        /* Driver.js tour popover in Arabic (class set in parentPortalTour). */
        .driver-popover.pp-tour-rtl { direction:rtl; text-align:right; font-family:'Alexandria','Cairo',system-ui,sans-serif; }
        .driver-popover.pp-tour-rtl .driver-popover-close-btn { right:auto; left:0; }
        .pp-lswitch button { min-width:44px; min-height:44px; border:none; background:transparent; color:var(--pp-muted); border-radius:999px; padding:0 8px; font-size:12.5px; font-weight:800; cursor:pointer; font-family:inherit; }
        .pp-lswitch button.on { background:var(--pp-accent); color:var(--pp-on-accent); }
        .pp-palbtn { width:44px; height:44px; flex:none; border-radius:50%; border:none; background:transparent; cursor:pointer; padding:0; display:flex; align-items:center; justify-content:center; }
        .pp-palbtn .pp-paldot { width:24px; height:24px; border-radius:50%; border:2px solid var(--pp-card); box-shadow:0 0 0 1px var(--pp-border); }
        .pp-palpanel { position:absolute; top:calc(100% + 8px); inset-inline-end:0; width:min(280px, calc(100vw - 32px)); background:var(--pp-card); border:1px solid var(--pp-border); border-radius:16px; box-shadow:0 8px 30px rgba(0,0,0,.12); padding:12px; z-index:40; }
        .pp-palpanel p { font-size:13px; font-weight:700; color:var(--pp-text); margin:0 0 8px; }
        .pp-palpanel .pp-dots { margin-top:0; }
        .pp-child { margin:20px 0 4px; font-size:22px; font-weight:900; letter-spacing:-.01em; line-height:1.3; }
        /* A10 (sixth-pass 2026-12-07): student avatar in the header /
           child picker — round, cropped, theme border. */
        .pp-childrow { display:flex; align-items:center; gap:12px; margin:20px 0 4px; }
        .pp-childrow .pp-child { margin:0; }
        .pp-avatar { width:56px; height:56px; border-radius:50%; object-fit:cover; border:2px solid var(--pp-border); flex:none; }
        .pp-picker-avatar { width:40px; height:40px; border-radius:50%; object-fit:cover; vertical-align:middle; margin-inline-end:8px; }
        .pp-stats { font-size:12px; font-weight:500; color:var(--pp-muted); line-height:1.7; margin:0 0 16px; font-variant-numeric:tabular-nums; }
        .pp-stats b { color:var(--pp-secondary); font-weight:700; }
        .pp-card { background:var(--pp-card); border:1px solid var(--pp-border); border-radius:16px; padding:16px; margin-bottom:12px; box-shadow:0 1px 2px rgba(15,23,42,.05); }
        .pp-card h2 { font-size:13px; font-weight:800; color:var(--pp-text); margin:0 0 10px; }
        .pp-next { border-inline-start:3px solid var(--pp-accent); }
        .pp-row { padding:8px 0; border-top:1px solid var(--pp-border); }
        .pp-row:first-of-type { border-top:none; }
        .pp-title { font-size:15px; font-weight:700; line-height:1.7; margin:0; }
        .pp-text { font-size:15px; font-weight:400; line-height:1.7; margin:4px 0 0; color:var(--pp-secondary); white-space:pre-wrap; }
        .pp-status { font-size:13px; font-weight:700; line-height:1.7; font-variant-numeric:tabular-nums; }
        .pp-good { color:var(--pp-good); } .pp-warn { color:var(--pp-warn); } .pp-bad { color:var(--pp-bad); } .pp-muted { color:var(--pp-muted); }
        .pp-btn { display:inline-flex; align-items:center; justify-content:center; min-height:44px; box-sizing:border-box; margin-top:8px; padding:8px 16px; border-radius:12px; background:var(--pp-accent); color:var(--pp-on-accent); font-size:14px; font-weight:700; text-decoration:none; line-height:1.6; border:none; cursor:pointer; font-family:inherit; box-shadow:0 1px 2px rgba(15,23,42,.12); }
        .pp-btn.ghost { background:transparent; color:var(--pp-accent-text); border:1px solid var(--pp-accent-border); box-shadow:none; }
        .pp-updated { font-size:13px; color:var(--pp-muted); line-height:1.7; text-align:center; margin-top:24px; font-variant-numeric:tabular-nums; }
        .pp-rec-card { background:var(--pp-card); border:1px solid var(--pp-border); border-radius:16px; padding:0 0 16px; margin-bottom:14px; overflow:hidden; box-shadow:0 1px 2px rgba(15,23,42,.05); }
        .pp-rec-card:last-of-type { margin-bottom:0; }
        .pp-rec-thumb { position:relative; aspect-ratio:16 / 9; background:radial-gradient(120% 130% at 50% 0%, #1c2436 0%, #0d1117 55%, #07090c 100%); display:flex; align-items:center; justify-content:center; }
        .pp-rec-body { padding:14px 16px 0; }
        .pp-rec-title { font-size:15px; font-weight:700; line-height:1.5; margin:0; }
        .pp-rec-card .pp-btn { margin-top:12px; border-radius:999px; padding:9px 18px; margin-inline-end:8px; }
        .pp-rec-player { position:relative; aspect-ratio:16 / 9; margin-top:12px; border-radius:12px; overflow:hidden; background:#000; }
        .pp-rec-player iframe { position:absolute; inset:0; width:100%; height:100%; border:0; }
        .pp-rec-list { margin-bottom:12px; }
        .pp-rec-list h2 { font-size:13px; font-weight:800; color:var(--pp-text); margin:0 0 10px; }
        .pp-center { text-align:center; padding:64px 16px; }
        .pp-center h1 { font-size:20px; font-weight:800; letter-spacing:-.01em; line-height:1.35; margin:16px 0 8px; }
        .pp-center p { font-size:15px; font-weight:400; line-height:1.7; color:var(--pp-secondary); margin:0; }
        .pp-spinner { width:28px; height:28px; margin:0 auto; border-radius:50%; border:2px solid var(--pp-border); border-top-color:var(--pp-accent); animation:pp-spin 1s linear infinite; }
        .pp-skel-wrap { width:min(420px,90vw); margin:0 auto 14px; display:grid; gap:10px; }
        .pp-skel { position:relative; overflow:hidden; border-radius:14px; background:var(--pp-accent-soft, var(--pp-border)); animation:pp-skel-pulse 1.4s ease-in-out infinite; }
        .pp-skel::after { content:''; position:absolute; inset:0; background:linear-gradient(100deg,transparent 30%,rgba(255,255,255,.4) 50%,transparent 70%); transform:translateX(-100%); animation:pp-skel-shimmer 1.4s ease-in-out infinite; }
        .pp-skel-title { height:22px; width:55%; margin:0 auto; }
        .pp-skel-card { height:76px; }
        .pp-skel-line { height:14px; width:75%; margin:0 auto; }
        @keyframes pp-skel-pulse { 0%,100%{opacity:1} 50%{opacity:.65} }
        @keyframes pp-skel-shimmer { 100%{transform:translateX(100%)} }
        @keyframes pp-spin { to { transform:rotate(360deg); } }
        @keyframes pp-fade { from { opacity:0; } to { opacity:1; } }
        /* OLD-C5: respect prefers-reduced-motion — no fade-in, no spinning
           loader, no sliding bars/rings; the spinner stays as a static
           ring next to the loading text. */
        @media (prefers-reduced-motion: reduce) {
          .pp-wrap { animation:none; }
          .pp-spinner { animation:none; }
          /* Problem 38 (2026-12-14): the loading skeleton's pulse +
             shimmer ignored reduced-motion. Static blocks instead. */
          .pp-skel, .pp-skel::after { animation:none; }
          .pp-ring .fg, .pp-scorebar i, .pp-skillbar i { transition:none; }
          .pp-lang:active { transform:none; }
        }
        .pp-ringwrap { display:flex; align-items:center; gap:16px; }
        .pp-ring { width:72px; height:72px; flex:none; }
        .pp-ring circle { fill:none; stroke-width:7; }
        .pp-ring .bg { stroke:var(--pp-border); }
        .pp-ring .fg { stroke:var(--pp-accent); stroke-linecap:round; transition:stroke-dashoffset .5s cubic-bezier(0.22,1,0.36,1); transform:rotate(-90deg); transform-origin:center; }
        .pp-ringtxt { font-size:16px; font-weight:800; }
        .pp-ringtxt small { display:block; font-size:13px; font-weight:500; color:var(--pp-secondary); }
        .pp-scorebar { height:8px; border-radius:4px; background:var(--pp-border); margin-top:8px; overflow:hidden; }
        .pp-scorebar i { display:block; height:100%; background:var(--pp-accent); border-radius:4px; transition:width .5s cubic-bezier(0.22,1,0.36,1); }
        .pp-lvl { display:flex; align-items:center; gap:12px; }
        .pp-lvldot { width:48px; height:48px; border-radius:50%; flex:none; display:flex; align-items:center; justify-content:center; font-size:20px; font-weight:800; color:var(--pp-on-accent); background:var(--pp-accent); box-shadow:0 1px 2px rgba(15,23,42,.2); }
        .pp-lvlname { font-size:17px; font-weight:800; margin:0; }
        .pp-lvlsub { font-size:13px; color:var(--pp-secondary); margin:2px 0 0; }
        .pp-trend { display:flex; gap:4px; margin-top:12px; }
        .pp-trend i { flex:1; height:8px; border-radius:4px; background:var(--pp-border); }
        .pp-skill { display:flex; align-items:center; gap:10px; padding:4px 0; font-size:13px; }
        .pp-skill span { width:84px; flex:none; color:var(--pp-secondary); }
        .pp-skillbar { flex:1; height:8px; border-radius:4px; background:var(--pp-border); overflow:hidden; }
        .pp-skillbar i { display:block; height:100%; background:var(--pp-accent); border-radius:4px; transition:width .5s cubic-bezier(0.22,1,0.36,1); }
        .pp-skill b { width:28px; text-align:end; flex:none; font-weight:700; font-variant-numeric:tabular-nums; }
        .pp-gradesub { font-size:12px; font-weight:700; color:var(--pp-secondary); margin:12px 0 2px; }
        .pp-gradesub:first-child { margin-top:0; }
        .pp-grade { display:flex; justify-content:space-between; align-items:baseline; gap:8px; padding:8px 0; border-bottom:1px solid var(--pp-border); font-size:14px; }
        .pp-grade:last-child { border-bottom:none; }
        .pp-grade b { font-size:14px; font-weight:700; font-variant-numeric:tabular-nums; }
        .pp-bar { position:fixed; left:50%; transform:translateX(-50%); bottom:calc(12px + env(safe-area-inset-bottom,0px)); width:min(640px, calc(100% - 24px)); z-index:20; display:flex; gap:2px; background:rgba(255,255,255,.78); -webkit-backdrop-filter:blur(6px) saturate(1.25); backdrop-filter:blur(6px) saturate(1.25); border:1px solid rgba(255,255,255,.6); outline:1px solid var(--pp-border); border-radius:26px; box-shadow:0 8px 30px rgba(0,0,0,.08), inset 0 1px 1px rgba(255,255,255,.4); padding:6px 8px; }
        .pp-bar button { min-height:44px; flex:1 1 auto; min-width:0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; border:1px solid transparent; background:transparent; color:var(--pp-muted); font-size:12px; font-weight:700; line-height:1.3; padding:8px 2px; cursor:pointer; border-radius:999px; font-family:inherit; }
        .pp-bar button svg { display:block; margin:0 auto; }
        .pp-bar button.on { color:var(--pp-accent-text); font-weight:700; background:var(--pp-accent-soft); border-color:var(--pp-accent-border); }
        /* Dark-mode bar override MUST stay after the base .pp-bar rules:
           same specificity, so source order decides. Defined before the
           base rule it was dead code and the light slab showed in dark mode. */
        @media (prefers-color-scheme: dark) { .pp-bar { background:rgba(10,12,16,.72); border-color:rgba(255,255,255,.1); outline-color:rgba(255,255,255,.08); } }
        /* 6 text tabs must fit on a phone: let buttons shrink below their
           label width (min-width:0 above) and tighten the bar on narrow
           screens. Buttons size to their label (flex:1 1 auto) so short
           labels give room to long ones; ellipsis is a last-resort guard
           only — no label should truncate in EN/AR at phone widths.
           German labels are much longer, so they get one step smaller. */
        @media (max-width:480px) { .pp-bar { gap:1px; padding:5px 4px; width:calc(100% - 8px); } .pp-bar button { font-size:11px; padding:8px 0; } .pp-root:lang(de) .pp-bar button { font-size:9.5px; } }
        @media (max-width:380px) { .pp-bar button { font-size:10px; } .pp-root:lang(de) .pp-bar button { font-size:9px; } }
        .pp-foot { border-top:1px solid var(--pp-border); padding:16px; font-size:13px; color:var(--pp-secondary); text-align:center; line-height:1.7; }
        .pp-foot .pp-btn { margin:8px 4px 0; }
        .pp-picker { text-align:center; padding:48px 16px 32px; }
        .pp-picker h1 { font-size:20px; font-weight:800; letter-spacing:-.01em; line-height:1.35; margin:16px 0 4px; }
        .pp-picker p { font-size:14px; font-weight:400; color:var(--pp-secondary); margin:0 0 24px; }
        .pp-lang { display:block; width:100%; padding:16px; margin:8px 0; border-radius:12px; border:1px solid var(--pp-border); background:var(--pp-card); color:var(--pp-text); font-size:16px; font-weight:700; cursor:pointer; text-align:center; font-family:inherit; }
        .pp-lang small { display:block; font-size:13px; font-weight:400; color:var(--pp-secondary); margin-top:2px; }
        .pp-lang:active { transform:scale(.98); }
        .pp-pickcolor { margin-top:24px; }
        .pp-pickcolor p { font-size:14px; font-weight:700; color:var(--pp-text); margin:0; }
        .pp-dots { display:flex; flex-wrap:wrap; gap:2px; justify-content:center; margin-top:12px; }
        /* 44px touch target, 28px visual dot (was a 28px target). */
        .pp-dot { width:44px; height:44px; border-radius:50%; border:none; background:transparent; cursor:pointer; padding:0; flex:none; display:flex; align-items:center; justify-content:center; }
        .pp-dot::after { content:''; width:28px; height:28px; border-radius:50%; background:var(--dot); border:1px solid var(--pp-border); box-sizing:border-box; }
        .pp-dot.on::after { outline:2px solid var(--pp-text); outline-offset:2px; }
        /* --- Warm Gold Editorial (Direction 1, 2026-12-11) — OPT-IN only.
           Every gold rule is scoped under .pp-root.pp-gold, so the classic
           design (no pp-gold class) renders exactly as before. Tokens come
           from PORTAL_GOLD_TOKENS (single source of truth, also used by
           the contrast tests); the rest is literal CSS. --- */
        .pp-root.pp-gold { ${portalCssVars(PORTAL_GOLD_TOKENS.light)} }
        @media (prefers-color-scheme: dark) { .pp-root.pp-gold { ${portalCssVars(PORTAL_GOLD_TOKENS.dark)} } }
        /* Serif German headings (Arabic falls back to the sans — Georgia
           has no Arabic glyphs, so Arabic text is untouched). */
        .pp-root.pp-gold .pp-child { font-family:Georgia,'Noto Serif','Times New Roman',serif; font-size:32px; font-weight:700; }
        .pp-root.pp-gold .pp-head h1 { font-family:Georgia,'Noto Serif','Times New Roman',serif; font-size:16px; }
        .pp-root.pp-gold .pp-rec-list h2 { font-family:Georgia,'Noto Serif','Times New Roman',serif; font-size:20px; font-weight:700; }
        /* Gold grade badge next to the student name (preview: "Grade 5 • A1"). */
        .pp-root.pp-gold .pp-gradebadge { display:inline-block; background:var(--pp-accent); color:var(--pp-on-accent); border-radius:999px; padding:2px 10px; font-size:12.5px; font-weight:800; }
        /* Gold hairline cards + navy recording thumbs + chunkier gold bars. */
        .pp-root.pp-gold .pp-card, .pp-root.pp-gold .pp-rec-card { border-color:var(--pp-accent-border); box-shadow:0 1px 3px rgba(15,30,51,.06); }
        .pp-root.pp-gold .pp-head { border-bottom-color:var(--pp-accent-border); }
        .pp-root.pp-gold .pp-rec-thumb { background:radial-gradient(120% 130% at 50% 0%, #1b3355 0%, #0f1e33 60%, #0a1626 100%); }
        .pp-root.pp-gold .pp-skillbar, .pp-root.pp-gold .pp-scorebar { height:10px; }
        /* Warm glass dock in gold mode (dark override after the base dark
           bar rule, same as the PP-D1 fix — source order decides). */
        .pp-root.pp-gold .pp-bar { background:rgba(255,253,247,.85); border-color:var(--pp-accent-border); }
        @media (prefers-color-scheme: dark) { .pp-root.pp-gold .pp-bar { background:rgba(22,40,63,.78); border-color:rgba(201,162,39,.35); outline-color:rgba(201,162,39,.28); } }
        /* Gold-only focus ring — the classic design keeps its own behaviour. */
        .pp-root.pp-gold button:focus-visible, .pp-root.pp-gold a:focus-visible { outline:2px solid var(--pp-accent-text); outline-offset:2px; }
        /* Design switch (header palette panel) — two-button segmented
           control, same pattern as the language switch, 44px targets. */
        .pp-designseg { margin-top:16px; padding-top:12px; border-top:1px solid var(--pp-border); }
        .pp-designseg > p { font-size:13px; font-weight:700; color:var(--pp-text); margin:0 0 8px; }
        .pp-designseg .pp-seg { display:flex; gap:2px; padding:2px; border:1px solid var(--pp-border); border-radius:999px; background:var(--pp-page); }
        .pp-designseg .pp-seg button { flex:1; min-height:44px; border:none; background:transparent; color:var(--pp-muted); border-radius:999px; padding:0 8px; font-size:13px; font-weight:800; cursor:pointer; font-family:inherit; }
        .pp-designseg .pp-seg button.on { background:var(--pp-accent); color:var(--pp-on-accent); }
        .pp-palpanel p.pp-designhint { font-size:12px; font-weight:400; color:var(--pp-muted); margin:8px 0 0; }
      `}</style>
      <div className="pp-wrap">{children}</div>
    </div>
  );

  // --- Language picker (first screen, before any content) ---
  if (!lang) {
    return shell(
      <div className="pp-picker">
        <TeacherCrestLogo size="sm" />
        <h1>{T.ar.pickLang} · Choose · Wählen</h1>
        <p>{T.ar.pickLangSub}</p>
        <button type="button" lang="ar" className="pp-lang" onClick={() => chooseLang('ar')}>
          العربية<small>بوابة متابعة الطالب</small>
        </button>
        <button type="button" lang="de" className="pp-lang" onClick={() => chooseLang('de')}>
          Deutsch<small>Elternportal</small>
        </button>
        <button type="button" lang="en" className="pp-lang" onClick={() => chooseLang('en')}>
          English<small>Parent Portal</small>
        </button>
        <div className="pp-pickcolor">
          <p>اختاري لون الصفحة · Choose a color · Farbe wählen</p>
          {renderAccentDots()}
        </div>
      </div>
    );
  }

  if (state.kind === 'loading') {
    return shell(
      <div className="pp-center">
        <div className="pp-skel-wrap" aria-busy="true">
          <div className="pp-skel pp-skel-title" />
          <div className="pp-skel pp-skel-card" />
          <div className="pp-skel pp-skel-card" />
          <div className="pp-skel pp-skel-line" />
        </div>
        <h1>{t.loading}</h1>
      </div>
    );
  }

  if (state.kind === 'not_found') {
    return shell(
      <div className="pp-center">
        <TeacherCrestLogo size="sm" />
        <h1>{t.notFound}</h1>
        <p>{t.notFoundHint}</p>
      </div>
    );
  }

  if (state.kind === 'pick_child') {
    return shell(
      <div className="pp-picker">
        <TeacherCrestLogo size="sm" />
        <h1>{t.pickChild}</h1>
        <p>{t.pickChildSub}</p>
        {state.students.map((s) => (
          <button
            key={s.studentId}
            type="button"
            className="pp-lang"
            onClick={() => void resolve(s.studentId)}
          >
            {s.avatarUrl ? (
              <img className="pp-picker-avatar" src={s.avatarUrl} alt="" />
            ) : null}
            {portalStudentDisplayName(s, uiLang) || t.studentFallback}
            {s.groupName ? (
              <small>
                <bdi>{s.groupName}</bdi>
              </small>
            ) : null}
          </button>
        ))}
      </div>
    );
  }

  if (state.kind === 'no_snapshot') {
    return shell(
      <div className="pp-center">
        <TeacherCrestLogo size="sm" />
        <h1>{t.noSnapshot}</h1>
        <p>{t.noSnapshotHint}</p>
        <button type="button" className="pp-btn" onClick={() => void resolve()}>
          {t.retry}
        </button>
      </div>
    );
  }

  if (state.kind === 'error') {
    return shell(
      <div className="pp-center">
        <TeacherCrestLogo size="sm" />
        <h1>{t.errorTitle}</h1>
        <p>{state.message}</p>
        <button type="button" className="pp-btn" onClick={() => void resolve()}>
          {t.retry}
        </button>
      </div>
    );
  }

  const dto = state.dto;
  // A stale snapshot (written by an older client) can still contain
  // placeholder "no homework" rows — the page never renders them.
  const homework = filterPortalHomeworkRows(dto.homework);
  const att = dto.attendance;
  const attTotal = att.present + att.absent + att.late;
  // R1-17 (2026-12-06): a student with no lessons yet has NO attendance
  // rate — the old `: 100` fallback rendered a full ring with "100%"
  // next to a 0/0 count. null = no rate; the ring stays empty and the
  // sections below render "no lessons yet" instead of counts.
  const attPct = attTotal > 0 ? Math.round((att.present / attTotal) * 100) : null;
  const hwDone = homework.filter((h) => h.done).length;
  // P2-4 (re-review 2026-12-01): a "pending" with no amount is not a
  // pending payment — it means the fee was never set. Show an honest
  // "fee not set yet" state (neutral, no "I paid" button — there is
  // nothing to pay) instead of a bare "pending" badge with no amount and
  // no action.
  // P2-7 (review 2026-12-02): an old stored snapshot may lack amountDue
  // entirely — `undefined <= 0` is false, which hid the honest "fee not
  // set yet" state. Normalize once and use it for every comparison below.
  const paymentAmountDue = dto.payment.amountDue ?? 0;
  const paymentNoPrice =
    paymentAmountDue <= 0 &&
    (dto.payment.status === 'pending' || dto.payment.status === 'due');
  // W3 (2026-12-04): cycle-progress bar + due-timing presentation. The
  // DTO carries dueTiming/cycleDue (W2); the helper defaults cover old
  // snapshots, which keep rendering exactly as today.
  // paymentLabel/paymentClass below are the ONE status shown in BOTH the
  // header stats and the payment card, so the two can never disagree.
  const paymentCycle = dto.cycle ?? null;
  const paymentPresentation = resolvePortalPaymentPresentation({
    status: dto.payment.status,
    amountDue: paymentAmountDue,
    dueTiming: dto.payment.dueTiming,
    cycleDue: dto.payment.cycleDue,
    cycle: paymentCycle
  });
  const paymentLabel = paymentNoPrice
    ? t.paymentNoPrice
    : paymentPresentation.useNeutralLabel
      ? t.paymentDueAtCycleEnd
      : PAYMENT_LABELS[uiLang][dto.payment.status] || dto.payment.status;
  const paymentClass = paymentNoPrice
    ? 'pp-muted'
    : paymentPresentation.useNeutralLabel
      ? 'pp-muted'
      : dto.payment.status === 'paid' || dto.payment.status === 'exempted'
        ? 'pp-good'
        : 'pp-warn';
  const levelLabel = dto.level ? LEVEL_LABELS[uiLang][dto.level.current] || dto.level.current : null;
  const scoredHw = homework
    .filter((h) => h.scorePercent !== null && h.scorePercent !== undefined)
    .slice(0, 3);
  // Abdo (2026-12-10): exactly ONE upcoming lesson in the portal —
  // slice here so even old snapshots carrying 3 render only the next.
  const nextLessons =
    dto.nextLessons && dto.nextLessons.length > 0
      ? dto.nextLessons.slice(0, 1)
      : dto.nextLesson
        ? [dto.nextLesson]
        : [];
  const ringCirc = 2 * Math.PI * 30;
  const ringOff = attPct === null ? ringCirc : ringCirc * (1 - attPct / 100);
  const displayName = portalStudentDisplayName(dto.student, uiLang);
  const firstName = firstNameOf(displayName);

  const header = (
    <header className="pp-head">
      <TeacherCrestLogo size="xs" />
      <div className="pp-head-title">
        <h1>{t.portal}</h1>
        <p>
          <bdi>{t.teacher}</bdi>
        </p>
      </div>
      <div className="pp-lswitch" role="group" aria-label="Language / Sprache / اللغة">
        <button type="button" lang="ar" aria-label="العربية" aria-pressed={uiLang === 'ar'} className={uiLang === 'ar' ? 'on' : ''} onClick={() => chooseLang('ar')}>
          ع
        </button>
        <button type="button" lang="de" aria-label="Deutsch" aria-pressed={uiLang === 'de'} className={uiLang === 'de' ? 'on' : ''} onClick={() => chooseLang('de')}>
          DE
        </button>
        <button type="button" lang="en" aria-label="English" aria-pressed={uiLang === 'en'} className={uiLang === 'en' ? 'on' : ''} onClick={() => chooseLang('en')}>
          EN
        </button>
      </div>
      <button
        type="button"
        className="pp-palbtn"
        aria-label={t.pickColor}
        aria-haspopup="true"
        aria-expanded={paletteOpen}
        aria-controls="pp-palette-panel"
        onClick={() => setPaletteOpen((v) => !v)}
      >
        <span className="pp-paldot" style={{ background: currentAccentHex }} />
      </button>
      {paletteOpen ? (
        <div className="pp-palpanel" id="pp-palette-panel" role="group" aria-label={t.pickColor}>
          <p>{t.pickColor}</p>
          {renderAccentDots()}
          {/* Design option (2026-12-11, Abdo): up top, together with the
              colours — classic (default) or Warm Gold Editorial. */}
          <div className="pp-designseg">
            <p>{t.designPick}</p>
            <div className="pp-seg" role="group" aria-label={t.designPick}>
              <button
                type="button"
                data-design="classic"
                className={design === 'classic' ? 'on' : ''}
                aria-pressed={design === 'classic'}
                onClick={() => chooseDesign('classic')}
              >
                {t.designClassic}
              </button>
              <button
                type="button"
                data-design="gold"
                className={design === 'gold' ? 'on' : ''}
                aria-pressed={design === 'gold'}
                onClick={() => chooseDesign('gold')}
              >
                {t.designGold}
              </button>
            </div>
            {design === 'gold' ? (
              <p className="pp-designhint">{t.designGoldColorsNote}</p>
            ) : null}
          </div>
        </div>
      ) : null}
    </header>
  );

  // --- Row renderers (shared by the full pages and the home previews) ---
  // B7 — the linked recording arrives on the homework row once the server
  // allowlist copies `linkedRecording` from the assignment into the DTO row
  // (buildParentPortalDto). Read defensively: rows published before that
  // change simply have no recording and render exactly as before.
  const getLinkedRecording = (hw: ParentPortalHomeworkDtoRow): { url: string; title: string } | null => {
    const rec = (hw as unknown as { linkedRecording?: unknown }).linkedRecording;
    if (!rec || typeof rec !== 'object') return null;
    const url = (rec as { url?: unknown }).url;
    const safeUrl = safePortalHttpUrl(url);
    if (!safeUrl) return null;
    const title = (rec as { title?: unknown }).title;
    return { url: safeUrl, title: typeof title === 'string' ? title : '' };
  };

  const renderHwRow = (hw: ParentPortalHomeworkDtoRow, idx: number) => {
    const linkedRec = getLinkedRecording(hw);
    // Title == body (report save copies the homework text into both) shows
    // ONCE — deduping here heals already-published snapshots and live
    // assignment rows without a republish. Date/status/grade unchanged.
    const { title: hwTitle, writtenText: hwText } = dedupePortalHomeworkText(
      hw.title,
      hw.writtenText
    );
    return (
    <div className="pp-row" key={hw.assignmentId || `open-${idx}`}>
      {hwTitle || hw.date ? (
        <p className="pp-title">
          {hwTitle}
          {hw.date ? (
            <span className="pp-muted">
              {hwTitle ? ' · ' : ''}
              {formatDate(hw.date, uiLang)}
            </span>
          ) : null}
        </p>
      ) : null}
      {hwText ? <p className="pp-text">{hwText}</p> : null}
      <p className="pp-status">
        {hw.done ? (
          <span className="pp-good">
            {t.done}
            {hw.scorePercent !== null && hw.scorePercent !== undefined
              ? ` · ${hw.scorePercent}%`
              : ''}
          </span>
        ) : (
          <span className="pp-warn">
            {hw.upcoming ? t.upcoming : t.pending}
            {hw.deadline ? ` · ${t.deadlineUntil} ${formatDate(hw.deadline, uiLang)}` : ''}
          </span>
        )}
        {hw.grade !== null && hw.grade !== undefined ? (
          <span className="pp-muted">
            {' '}
            · {t.homeworkGrade}: {hw.grade} / 10
          </span>
        ) : null}
        {hw.attempts > 0 ? (
          <span className="pp-muted">
            {' '}
            · {t.attempts}: {hw.attempts}
          </span>
        ) : null}
      </p>
      {hw.scorePercent !== null && hw.scorePercent !== undefined ? (
        <div className="pp-scorebar">
          <i style={{ width: `${Math.min(100, Math.max(0, hw.scorePercent))}%` }} />
        </div>
      ) : null}
      {linkedRec ? (
        <a
          className="pp-btn"
          href={linkedRec.url}
          target="_blank"
          rel="noopener noreferrer"
        >
          🎥 {t.watchFirst}
          {linkedRec.title ? ` — ${linkedRec.title}` : ''}
        </a>
      ) : null}
      {hw.shortId ? (
        <a
          className="pp-btn"
          href={buildShortHomeworkShareUrl(hw.shortId, getVercelPublicDomain())}
        >
          {t.enterHw}
        </a>
      ) : null}
    </div>
    );
  };

  const renderRecRow = (rec: ParentPortalRecordingEntry, idx: number) => {
    const servers = resolveRecordingServerButtons(rec);
    const dmOpen = expandedDmIdx === idx;
    return (
    <div className="pp-rec-card" key={`rec-${idx}`}>
      <div className="pp-rec-thumb">
        <TeacherCrestLogo size="lg" />
      </div>
      <div className="pp-rec-body">
        <p className="pp-rec-title">
          {rec.title} · {formatDate(rec.date, uiLang)}
        </p>
        {servers.showWatch ? (
          <a
            className="pp-btn"
            href={safePortalHttpUrl(rec.url)}
            target="_blank"
            rel="noopener noreferrer"
          >
            ▶&nbsp;{t.watch}
          </a>
        ) : (
          <>
            {servers.showYoutube && servers.youtubeUrl ? (
              <a
                className="pp-btn"
                href={servers.youtubeUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                {t.server1}
              </a>
            ) : null}
            {servers.showDailymotion ? (
              servers.dailymotionEmbedUrl ? (
                <button
                  type="button"
                  className="pp-btn"
                  aria-expanded={dmOpen}
                  onClick={() => setExpandedDmIdx(dmOpen ? null : idx)}
                >
                  {t.server2}
                </button>
              ) : (
                <a
                  className="pp-btn"
                  href={servers.dailymotionUrl ?? rec.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {t.server2}
                </a>
              )
            ) : null}
            {servers.showTelegram && servers.telegramUrl ? (
              <a
                className="pp-btn"
                href={servers.telegramUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                {t.server3}
              </a>
            ) : null}
            {servers.showGrain ? (
              <a
                className="pp-btn"
                href={servers.grainUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                {t.serverGrain}
              </a>
            ) : null}
            {dmOpen && servers.dailymotionEmbedUrl ? (
              <div className="pp-rec-player">
                <iframe
                  src={servers.dailymotionEmbedUrl}
                  title={`${rec.title} · ${t.server2}`}
                  allow="autoplay; fullscreen; picture-in-picture"
                  allowFullScreen
                />
              </div>
            ) : null}
          </>
        )}
      </div>
    </div>
    );
  };

  // --- Sections: each bottom-bar tab is its own page under the token ---
  const childCard = (
    <div>
      <div className="pp-childrow">
        {dto.student.avatarUrl ? (
          <img className="pp-avatar" src={dto.student.avatarUrl} alt="" />
        ) : null}
        <h2 className="pp-child">{displayName}</h2>
      </div>
      <p className="pp-stats">
        {dto.student.groupName ? (
          <>
            <bdi>{dto.student.groupName}</bdi> ·{' '}
          </>
        ) : null}
        {dto.student.grade ? (
          <>
            <bdi className="pp-gradebadge">{dto.student.grade}</bdi> ·{' '}
          </>
        ) : null}
        {attTotal > 0 ? (
          <>
            {t.attendance} <b>{att.present}/{attTotal}</b> ·{' '}
          </>
        ) : null}
        {homework.length > 0 ? (
          <>
            {t.homework} <b>{hwDone}/{homework.length}</b> ·{' '}
          </>
        ) : null}
        {t.payment}:{' '}
        <span className={paymentClass}>{paymentLabel}</span>
        {dto.cycle ? (
          <>
            {' '}· <span className="pp-muted">{t.cycle} {dto.cycle.current} {t.cycleOf} {dto.cycle.total}</span>
          </>
        ) : null}
      </p>
      {familyStudents && familyStudents.length > 1 ? (
        <button type="button" className="pp-btn ghost" onClick={switchChild}>
          {t.switchChild}
        </button>
      ) : null}
    </div>
  );

  const levelCard =
    dto.level && levelLabel ? (
      <section className="pp-card">
        <h2>{t.level}</h2>
        <div className="pp-lvl">
          <div className="pp-lvldot">
            {levelLabel.charAt(0)}
          </div>
          <div>
            <p className="pp-lvlname">{levelLabel}</p>
            <p className="pp-lvlsub">
              {t.latestEval} · {dto.level.date ? formatDateShort(dto.level.date, uiLang) : ''}
            </p>
          </div>
        </div>
        {dto.level.trend.length > 0 ? (
          <div className="pp-trend">
            {dto.level.trend.map((v, i) => (
              <i
                key={i}
                style={{
                  background:
                    i === dto.level.trend.length - 1
                      ? 'var(--pp-accent)'
                      : 'var(--pp-muted)',
                  opacity:
                    i === dto.level.trend.length - 1 ? 1 : 0.35 + (v / 5) * 0.45
                }}
              />
            ))}
          </div>
        ) : null}
        {dto.skills && dto.skills.length > 0 ? (
          <div style={{ marginTop: 12 }}>
            <h2 style={{ marginBottom: 4 }}>{t.skills}</h2>
            {dto.skills.map((s) => (
              <div className="pp-skill" key={s.key}>
                <span>{SKILL_LABELS[uiLang][s.key] || s.key}</span>
                <div className="pp-skillbar">
                  <i style={{ width: `${(s.value / 10) * 100}%` }} />
                </div>
                <b>{s.value}/10</b>
              </div>
            ))}
          </div>
        ) : null}
      </section>
    ) : null;

  // A9 (sixth-pass 2026-12-07): average of the grades already displayed
  // in a group, one decimal. Pure page computation — no new data.
  const gradeAverage = (rows: { grade: number }[] | undefined): string | null => {
    if (!rows || rows.length === 0) return null;
    const sum = rows.reduce((acc, g) => acc + (Number(g.grade) || 0), 0);
    return (sum / rows.length).toFixed(1);
  };

  const gradesSection = (
    <section className="pp-card">
      <h2>{t.grades}</h2>
      {(!dto.dictationGrades || dto.dictationGrades.length === 0) &&
      (!dto.examGrades || dto.examGrades.length === 0) &&
      (!dto.homeworkGrades || dto.homeworkGrades.length === 0) &&
      scoredHw.length === 0 &&
      (!dto.certificates || dto.certificates.length === 0) ? (
        <p className="pp-text" style={{ marginTop: 0 }}>
          {t.noGrades}
        </p>
      ) : (
        <>
          {dto.dictationGrades && dto.dictationGrades.length > 0 ? (
            <>
              <div className="pp-gradesub">{t.dictation}</div>
              {dto.dictationGrades.map((g, i) => (
                <div className="pp-grade" key={`d-${i}`}>
                  <span>{formatDateShort(g.date, uiLang)}</span>
                  <b>{g.grade} / 10</b>
                </div>
              ))}
              {gradeAverage(dto.dictationGrades) !== null ? (
                <p className="pp-status" style={{ margin: '6px 0 0' }}>
                  <span className="pp-muted">
                    {t.dictationAvg}: {gradeAverage(dto.dictationGrades)} / 10
                  </span>
                </p>
              ) : null}
            </>
          ) : null}
          {dto.homeworkGrades && dto.homeworkGrades.length > 0 ? (
            <>
              <div className="pp-gradesub">{t.homeworkGrade}</div>
              {dto.homeworkGrades.map((g, i) => (
                <div className="pp-grade" key={`h-${i}`}>
                  <span>{formatDateShort(g.date, uiLang)}</span>
                  <b>{g.grade} / 10</b>
                </div>
              ))}
              {gradeAverage(dto.homeworkGrades) !== null ? (
                <p className="pp-status" style={{ margin: '6px 0 0' }}>
                  <span className="pp-muted">
                    {t.homeworkAvg}: {gradeAverage(dto.homeworkGrades)} / 10
                  </span>
                </p>
              ) : null}
            </>
          ) : null}
          {scoredHw.length > 0 ? (
            <>
              {/* R1-16 (2026-12-06): these are ONLINE HOMEWORK scores
                  (accuracy of a homework attempt), not quiz/test grades —
                  the old "Quiz" subheading made parents read them as
                  exam grades. Same homework label as the teacher-entered
                  homework grades above. */}
              <div className="pp-gradesub">{t.homeworkGrade}</div>
              {scoredHw.map((h, i) => (
                <div className="pp-grade" key={`q-${i}`}>
                  <span>{h.title}</span>
                  <b>{h.scorePercent}%</b>
                </div>
              ))}
            </>
          ) : null}
          {dto.examGrades && dto.examGrades.length > 0 ? (
            <>
              <div className="pp-gradesub">{t.exam}</div>
              {dto.examGrades.map((g, i) => (
                <div className="pp-grade" key={`e-${i}`}>
                  <span>{formatDateShort(g.date, uiLang)}</span>
                  <b>{g.grade} / 10</b>
                </div>
              ))}
              {gradeAverage(dto.examGrades) !== null ? (
                <p className="pp-status" style={{ margin: '6px 0 0' }}>
                  <span className="pp-muted">
                    {t.examAvg}: {gradeAverage(dto.examGrades)} / 10
                  </span>
                </p>
              ) : null}
            </>
          ) : null}
          {/* A2 (sixth-pass 2026-12-07): earned certificates — list only,
              no download link (no stored PDF URL exists). */}
          {dto.certificates && dto.certificates.length > 0 ? (
            <>
              <div className="pp-gradesub">{t.certificates}</div>
              {dto.certificates.map((c, i) => (
                <div className="pp-grade" key={`c-${i}`}>
                  <span>
                    {c.title}
                    {c.type ? ` · ${c.type}` : ''}
                    {c.score ? ` · ${c.score}` : ''}
                  </span>
                  <b>{c.issueDate ? formatDateShort(c.issueDate, uiLang) : ''}</b>
                </div>
              ))}
            </>
          ) : null}
        </>
      )}
    </section>
  );

  const homeworkSection = (
    <section className="pp-card">
      <h2>{t.homework}</h2>
      {dto.homeworkCompletion ? (
        <p className="pp-status" style={{ margin: '0 0 8px' }}>
          <span className="pp-good">
            {t.completion}: {dto.homeworkCompletion.done} {t.ofLast} {dto.homeworkCompletion.total}
          </span>
        </p>
      ) : null}
      {homework.length === 0 ? (
        <p className="pp-text">{t.noHw}</p>
      ) : (
        <>
          {(showAllHw ? homework : homework.slice(0, 1)).map((hw, idx) =>
            renderHwRow(hw, idx)
          )}
          {homework.length > 1 ? (
            <button
              type="button"
              className="pp-btn ghost"
              onClick={() => setShowAllHw((v) => !v)}
            >
              {showAllHw ? t.hideAll : `${t.showAll} (${homework.length - 1})`}
            </button>
          ) : null}
        </>
      )}
    </section>
  );

  // R1-17: no lessons yet → no ring, no 0/0 counts, just the honest note.
  const attendanceSummary =
    attTotal === 0 ? (
      <p className="pp-text pp-muted" style={{ margin: '12px 0 0' }}>
        {t.noAttendance}
      </p>
    ) : (
    <>
      <div className="pp-ringwrap">
        <svg className="pp-ring" viewBox="0 0 72 72">
          <circle className="bg" cx="36" cy="36" r="30" />
          <circle
            className="fg"
            cx="36"
            cy="36"
            r="30"
            strokeDasharray={ringCirc.toFixed(1)}
            strokeDashoffset={ringOff.toFixed(1)}
          />
        </svg>
        <div className="pp-ringtxt">
          {attPct}% {t.present}
          <small>
            {att.present} / {attTotal} · {t.attendance}
          </small>
        </div>
      </div>
      <p className="pp-status" style={{ margin: '12px 0 0' }}>
        <span className="pp-good">
          {t.present} {att.present}
        </span>
        {' · '}
        <span className="pp-warn">
          {t.late} {att.late}
        </span>
        {' · '}
        <span className="pp-bad">
          {t.absent} {att.absent}
        </span>
        {(att.cancelled ?? 0) > 0 ? (
          <span className="pp-muted">
            {' · '}
            {CANCELLED_LABEL[uiLang](att.cancelled ?? 0)}
          </span>
        ) : null}
      </p>
    </>
  );

  const attendanceSection = (
    <section className="pp-card">
      <h2>{t.attendance}</h2>
      {attendanceSummary}
      {att.last.length > 0
        ? (showAllAtt ? att.last : att.last.slice(0, 5)).map((entry, idx) => (
            <div className="pp-row" key={`${entry.date}-${idx}`}>
              <p className="pp-title" style={{ fontSize: 14 }}>
                {entry.title || t.lesson} · {formatDate(entry.date, uiLang)}
              </p>
              <p
                className={`pp-status ${entry.status === 'present' ? 'pp-good' : entry.status === 'late' ? 'pp-warn' : 'pp-bad'}`}
                style={{ margin: '2px 0 0' }}
              >
                {entry.status === 'absent' ? t.absent : entry.status === 'late' ? t.late : t.present}
              </p>
            </div>
          ))
        : null}
      {att.last.length > 5 ? (
        <button
          type="button"
          className="pp-btn ghost"
          onClick={() => setShowAllAtt((v) => !v)}
        >
          {showAllAtt ? t.hideAtt : `${t.viewAllAtt} (${att.last.length - 5})`}
        </button>
      ) : null}
    </section>
  );

  const recordingsSection = (
    <section className="pp-rec-list">
      <h2>{t.recordings}</h2>
      {safePortalHttpUrl(dto.telegramInviteLink) ? (
        <a
          className="pp-btn"
          href={safePortalHttpUrl(dto.telegramInviteLink)}
          target="_blank"
          rel="noopener noreferrer"
          style={{ marginBottom: 8 }}
        >
          {t.joinTelegram}
        </a>
      ) : null}
      {!dto.recordings || dto.recordings.length === 0 ? (
        <p className="pp-text" style={{ marginTop: 0 }}>
          {t.noRecordings}
        </p>
      ) : (
        <>
          {(showAllRec ? dto.recordings : dto.recordings.slice(0, 5)).map((rec, idx) =>
            renderRecRow(rec, idx)
          )}
          {dto.recordings.length > 5 ? (
            <button
              type="button"
              className="pp-btn ghost"
              onClick={() => setShowAllRec((v) => !v)}
            >
              {showAllRec ? t.hideRec : `${t.viewAllRec} (${dto.recordings.length - 5})`}
            </button>
          ) : null}
        </>
      )}
    </section>
  );

  const nextLessonsSection = (
    <section className="pp-card pp-next">
      <h2>{t.nextLessons}</h2>
      {nextLessons.length === 0 ? (
        <p className="pp-text">{t.noNext}</p>
      ) : (
        nextLessons.map((nl, idx) => (
          <div className="pp-row" key={`nl-${idx}`}>
            <p className="pp-title" style={{ fontSize: 14 }}>
              {nl.title ? `${nl.title} · ` : ''}
              {formatDate(nl.date, uiLang)}
            </p>
            <p className="pp-text" style={{ marginTop: 2 }}>
              {nl.time}
              {/* R1-25 (2026-12-06): the lesson type is NEVER rendered raw —
                  the old `nl.type === 'online' ? t.online : nl.type` showed
                  the literal English words "group" (publisher fallback for
                  a group without a type) and "offline" to parents. Only
                  the two real LessonTypes get a translated label; anything
                  else renders no suffix at all. */}
              {nl.type === 'online' ? ` · ${t.online}` : nl.type === 'offline' ? ` · ${t.offline}` : ''}
            </p>
          </div>
        ))
      )}
    </section>
  );

  // A5: taughtHistory[0] is the newest lesson (== dto.taught when the
  // snapshot is fresh) — the history list below skips it so the newest
  // text is never shown twice. If dto.taught is missing (old snapshot),
  // the history renders in full instead.
  const taughtRest =
    dto.taughtHistory && dto.taughtHistory.length > 0
      ? dto.taught
        ? dto.taughtHistory.slice(1)
        : dto.taughtHistory
      : [];
  const taughtSection = dto.taught || taughtRest.length > 0 ? (
    <section className="pp-card">
      <h2>{t.taught}</h2>
      {dto.taught ? (
        <p className="pp-text" style={{ marginTop: 0 }}>
          {dto.taught}
        </p>
      ) : null}
      {/* A5 (sixth-pass 2026-12-07): "what was taught" for earlier
          lessons, with dates. */}
      {taughtRest.length > 0 ? (
        <>
          <div className="pp-gradesub">{t.taughtHistory}</div>
          {taughtRest.map((h, idx) => (
            <div className="pp-row" key={`th-${idx}`}>
              <p className="pp-title" style={{ fontSize: 14 }}>
                {h.title ? `${h.title} · ` : ''}
                {formatDate(h.date, uiLang)}
              </p>
              <p className="pp-text" style={{ marginTop: 2 }}>
                {h.text}
              </p>
            </div>
          ))}
        </>
      ) : null}
    </section>
  ) : null;

  const paymentSection = (
    <section className="pp-card">
      <h2>{t.payment}</h2>
      {paymentPresentation.nothingDueYet && paymentCycle ? (
        // On-completion cycle still running, nothing paid yet: the cycle
        // position IS the status — no "pending" label, no amount line, no
        // "I paid" button (same pattern as the fee-not-set case: there is
        // nothing to pay). Bar + neutral line, as in the replica preview.
        <>
          <p className="pp-status" style={{ margin: 0 }}>
            {t.cycle} {paymentCycle.current} {t.cycleOf} {paymentCycle.total}
          </p>
          <div className="pp-scorebar">
            <i style={{ width: `${paymentPresentation.cyclePct}%` }} />
          </div>
          <p className="pp-status" style={{ marginTop: 8 }}>
            <span className="pp-muted">
              {t.paymentDueOnCompletion} ·{' '}
              {formatRemainingLessons(paymentPresentation.lessonsRemaining, uiLang)}
            </span>
          </p>
        </>
      ) : (
        <>
          <p className="pp-status" style={{ margin: 0 }}>
            <span className={paymentClass}>{paymentLabel}</span>
            {paymentPresentation.showAmountDue ? (
              <span className="pp-muted">
                {' '}
                · {t.amountDue}: {paymentAmountDue} {t.currency}
              </span>
            ) : null}
          </p>
          {/* A3 (sixth-pass 2026-12-07): full cycle fee + paid-so-far
              next to the amount due — only when a real cycle price
              exists (the DTO omits both fields otherwise). */}
          {dto.payment.cycleTotal !== undefined && dto.payment.cycleTotal > 0 ? (
            <p className="pp-status" style={{ margin: '8px 0 0' }}>
              <span className="pp-muted">
                {t.cycleFee}: {dto.payment.cycleTotal} {t.currency} ·{' '}
                {/* Review19 #35: discount shown so the numbers add up. */}
                {dto.payment.cycleDiscount !== undefined && dto.payment.cycleDiscount > 0 ? (
                  <>{t.cycleDiscount}: {dto.payment.cycleDiscount} {t.currency} ·{' '}</>
                ) : null}
                {t.cyclePaid}: {dto.payment.cyclePaid ?? 0} {t.currency} ·{' '}
                {t.amountDue}: {paymentAmountDue} {t.currency}
              </span>
            </p>
          ) : null}
          {paymentCycle ? (
            <>
              <p className="pp-status" style={{ margin: '8px 0 0' }}>
                {t.cycle} {paymentCycle.current} {t.cycleOf} {paymentCycle.total}
              </p>
              <div className="pp-scorebar">
                <i style={{ width: `${paymentPresentation.cyclePct}%` }} />
              </div>
            </>
          ) : null}
          {paymentNoPrice ? (
            <p className="pp-status" style={{ marginTop: 4 }}>
              <span className="pp-muted">{t.paymentNoPriceSub}</span>
            </p>
          ) : null}
        </>
      )}
      {dto.paymentHistory && dto.paymentHistory.length > 0 ? (
        <div style={{ marginTop: 8 }}>
          <p className="pp-status" style={{ margin: 0 }}>
            <span className="pp-muted">{t.paymentHistory}</span>
          </p>
          {groupPaymentHistoryRows(dto.paymentHistory).map((row, idx) => (
            <p className="pp-status" key={`ph-${idx}`} style={{ marginTop: 4 }}>
              <span className="pp-muted">
                {formatDateShort(row.date, uiLang)} · {row.amount} {t.currency}
                {row.count > 1 ? ` × ${row.count}` : ''}
                {row.partial ? ` · ${t.partial}` : ''}
              </span>
            </p>
          ))}
        </div>
      ) : dto.lastPayment ? (
        <p className="pp-status" style={{ marginTop: 8 }}>
          <span className="pp-muted">
            {t.lastPayment}: {formatDateShort(dto.lastPayment.date, uiLang)} ·{' '}
            {dto.lastPayment.amount} {t.currency}
          </span>
        </p>
      ) : null}
      {/* B6 "I paid" — the portal's only write. It files a NOTICE for the
          teacher; it never changes the status or amount shown above. Shown
          only while a real amount is due (paymentAmountDue > 0 — the
          0-amount guard, P2-3) and the due state allows it
          (showIPaidButton follows the due state); the flow itself is
          unchanged. */}
      {paymentPresentation.showIPaidButton ? (paymentAmountDue > 0 ? (
        paidState === 'sent' ? (
          <p className="pp-status" style={{ marginTop: 12 }}>
            <span className="pp-good">✓ {t.paidSent}</span>
            <span className="pp-muted" style={{ display: 'block', marginTop: 4 }}>
              {t.paidSentSub}
            </span>
          </p>
        ) : (
          <div style={{ marginTop: 12 }}>
            <button
              type="button"
              className="pp-btn"
              disabled={paidState === 'sending' || paidState === 'nothing_due'}
              onClick={() => void confirmPayment()}
            >
              {paidState === 'sending' ? `${t.iPaid}…` : t.iPaid}
            </button>
            {paidState === 'error' ? (
              <p className="pp-muted" style={{ marginTop: 8 }}>
                {t.paidError}
              </p>
            ) : paidState === 'nothing_due' ? (
              <p className="pp-muted" style={{ marginTop: 8 }}>
                {t.paidNothingDue}
              </p>
            ) : null}
          </div>
        )
      ) : null) : null}
    </section>
  );

  const feedbackSection = (
    <section className="pp-card">
      <h2>{t.feedback}</h2>
      {dto.feedback?.text ? (
        <p className="pp-text" style={{ marginTop: 0 }}>
          {dto.feedback.text}
        </p>
      ) : (
        <p className="pp-text" style={{ marginTop: 0 }}>
          {t.noFeedback}
        </p>
      )}
      {/* A4 (sixth-pass 2026-12-07): teacher-note history — entry [0] is
          the latest note shown above, so only the previous two render
          here, with dates. */}
      {dto.feedbackHistory && dto.feedbackHistory.length > 1 ? (
        <>
          <div className="pp-gradesub">{t.previousNotes}</div>
          {dto.feedbackHistory.slice(1).map((f, idx) => (
            <div className="pp-row" key={`fh-${idx}`}>
              <p className="pp-title" style={{ fontSize: 14 }}>
                {formatDate(f.date, uiLang)}
              </p>
              <p className="pp-text" style={{ marginTop: 2 }}>
                {f.text}
              </p>
            </div>
          ))}
        </>
      ) : null}
    </section>
  );

  // Home previews: latest homework row + first recordings, linking to their pages.
  const homeworkPreview =
    homework.length > 0 ? (
      <section className="pp-card">
        <h2>{t.homework}</h2>
        {renderHwRow(homework[0], 0)}
        {homework.length > 1 ? (
          <button
            type="button"
            className="pp-btn ghost"
            onClick={() => goToTab('homework')}
          >
            {`${t.showAll} (${homework.length - 1})`}
          </button>
        ) : null}
      </section>
    ) : null;

  const recordingsPreview =
    dto.recordings && dto.recordings.length > 0 ? (
      <section className="pp-card">
        <h2>{t.recordings}</h2>
        {dto.recordings.slice(0, 2).map((rec, idx) => renderRecRow(rec, idx))}
        {dto.recordings.length > 2 ? (
          <button
            type="button"
            className="pp-btn ghost"
            onClick={() => goToTab('recordings')}
          >
            {t.viewAllRec}
          </button>
        ) : null}
      </section>
    ) : null;

  return shell(
    <>
      {header}

      {/* Review 13 #60: child identity + switch button on EVERY tab —
          with siblings, grades/homework must never be readable as the
          other child's. */}
      {childCard}

      {activeTab === 'home' ? (
        <>
          {levelCard}
          {nextLessonsSection}
          <section className="pp-card">
            <h2>{t.attendance}</h2>
            {attendanceSummary}
          </section>
          {homeworkPreview}
          {recordingsPreview}
          {taughtSection}
          {feedbackSection}
          {paymentSection}
        </>
      ) : null}
      {activeTab === 'grades' ? gradesSection : null}
      {activeTab === 'homework' ? homeworkSection : null}
      {activeTab === 'attendance' ? attendanceSection : null}
      {activeTab === 'recordings' ? recordingsSection : null}

      <p className="pp-updated">
        {t.updated}: {dto.lastUpdatedAt ? formatDateTime(dto.lastUpdatedAt, uiLang) : '—'}{' '}
        <button
          type="button"
          className="pp-btn ghost"
          onClick={() => void resolve(currentStudentIdRef.current || undefined)}
        >
          {t.refresh}
        </button>
      </p>

      <footer className="pp-foot">
        <div>
          {uiLang === 'ar'
            ? `الرابط خاص بـ${firstName} فقط — لا تشاركه مع أحد`
            : uiLang === 'de'
              ? `Dieser Link ist nur für ${firstName} — bitte nicht teilen.`
              : `This link is only for ${firstName} — please don’t share it.`}
        </div>
        <a className="pp-btn" href={TEACHER_WHATSAPP_URL} target="_blank" rel="noopener noreferrer">
          WhatsApp · {t.contact}
        </a>
      </footer>

      {/* Bottom bar — opens a sub-page under the same token, never scrolls */}
      <nav className="pp-bar">
        <button type="button" className={activeTab === 'home' ? 'on' : ''} aria-current={activeTab === 'home' ? 'page' : undefined} onClick={() => goToTab('home')}>
          {t.navHome}
        </button>
        <button type="button" className={activeTab === 'recordings' ? 'on' : ''} aria-current={activeTab === 'recordings' ? 'page' : undefined} onClick={() => goToTab('recordings')}>
          {t.navRec}
        </button>
        <button type="button" className={activeTab === 'homework' ? 'on' : ''} aria-current={activeTab === 'homework' ? 'page' : undefined} onClick={() => goToTab('homework')}>
          {t.navHw}
        </button>
        <button type="button" className={activeTab === 'grades' ? 'on' : ''} aria-current={activeTab === 'grades' ? 'page' : undefined} onClick={() => goToTab('grades')}>
          {t.navGr}
        </button>
        <button type="button" className={activeTab === 'attendance' ? 'on' : ''} aria-current={activeTab === 'attendance' ? 'page' : undefined} onClick={() => goToTab('attendance')}>
          {t.navAtt}
        </button>
        <button type="button" onClick={openCourse}>
          {t.navCourse}
        </button>
      </nav>
    </>
  );
};
