import { TeacherProfile } from '../types';

/**
 * Returns the teacher's English / German name, specially formatted for certificates and formal diplomas.
 * Prioritizes displayNameEn, nameEn, then displayName.
 */
export function getTeacherEnglishName(
  profile?: TeacherProfile | null,
  fallback: string = 'Teacher'
): string {
  // R2-F: a generic placeholder stored on the profile ('Teacher',
  // 'Lehrkraft') or passed as fallback must never sign parent-facing
  // text — branding always shows the real name (Team34 rule, applied
  // at this choke point so every caller inherits it).
  const pick = (v?: string | null) => (v && !isGenericTeacherName(v) ? v.trim() : '');
  if (!profile) return pick(fallback) || TEACHER_BRAND_NAME;
  // R23 R14: Arabic script stored in the English field is not an
  // English name either.
  const enRaw = pick(profile.displayNameEn) || pick(profile.nameEn);
  const en = /[A-Za-z]/.test(enRaw) ? enRaw : '';
  if (en) return en;

  const base = pick(profile.displayName) || pick((profile as any).name);
  // R23 R14: an Arabic-only displayName signed English/German
  // certificates and parent text, ignoring the caller's brand
  // fallback. A mixed name (Latin + Arabic) is a real name and wins;
  // Arabic-only falls through to fallback/brand.
  if (base && /[A-Za-z]/.test(base)) {
    return base;
  }
  return pick(fallback) || TEACHER_BRAND_NAME;
}

/**
 * Returns the teacher's Arabic name, specially formatted for parent reports, invoices, and WhatsApp summaries.
 * Prioritizes displayNameAr, nameAr, then displayName.
 */
export function getTeacherArabicName(
  profile?: TeacherProfile | null,
  fallback: string = 'المعلم'
): string {
  const pick = (v?: string | null) => (v && !isGenericTeacherName(v) ? v.trim() : '');
  if (!profile) return pick(fallback) || TEACHER_BRAND_NAME_AR;
  const arRaw = pick(profile.displayNameAr) || pick(profile.nameAr);
  const ar = /[\u0600-\u06FF]/.test(arRaw) ? arRaw : '';
  if (ar) return ar;

  const base = pick(profile.displayName) || pick((profile as any).name);
  // R23 R14: mirror — a Latin-only displayName signed Arabic parent
  // reports, ignoring the Arabic brand fallback.
  if (base && /[\u0600-\u06FF]/.test(base)) {
    return base;
  }
  return pick(fallback) || TEACHER_BRAND_NAME_AR;
}

/**
 * Team34 (2026-12-21): branding ALWAYS shows — logo, teacher name and
 * signature on every certificate / PDF / student surface. The profile
 * name fields start empty and old code persisted generic placeholders
 * ('Teacher', 'Lehrer/in', 'المعلم', …) as the certificate signer, so a
 * blank/generic value must resolve to the real brand name instead of
 * printing a placeholder (or, for whitespace, nothing at all).
 */
export const TEACHER_BRAND_NAME = 'Herr Abdul-rahman Ghareeb';
export const TEACHER_BRAND_NAME_AR = 'أ. عبد الرحمن غريب';

const GENERIC_TEACHER_PLACEHOLDERS = new Set([
  'teacher',
  'instructor',
  'authorized instructor',
  'lehrkraft',
  'fachlehrkraft',
  'lehrer/in',
  'lehrer',
  'deutschlehrer',
  'المعلم',
  'المعلم المشرف',
  'المشرف التقني',
  'المعلم الفاضل',
  'المعلم المعتمد',
  'الأستاذ الفاضل',
  'توقيع المعلم',
  'أ. المعلم',
  'الاستاذ',
  'الأستاذ'
]);

/** True for empty/whitespace/generic-placeholder teacher names. */
export function isGenericTeacherName(value?: string | null): boolean {
  // R23 R14: 'Teacher.' / 'Authorized   Instructor' / 'المعلم.'
  // slipped past the exact-match set and signed as a real name.
  const trimmed = (typeof value === 'string' ? value : '')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[.。!؟?]+$/u, '')
    .trim();
  return !trimmed || GENERIC_TEACHER_PLACEHOLDERS.has(trimmed.toLowerCase());
}

/**
 * The name that signs a certificate: the first real (non-generic)
 * teacher/instructor name, else the brand name in the certificate's
 * language. Never returns empty or a generic placeholder.
 */
export function resolveCertificateTeacherName(
  certificate: { teacherName?: string | null; instructorName?: string | null } | null | undefined,
  language?: string | null
): string {
  for (const candidate of [certificate?.teacherName, certificate?.instructorName]) {
    if (!isGenericTeacherName(candidate)) return (candidate as string).trim();
  }
  return language === 'ar' ? TEACHER_BRAND_NAME_AR : TEACHER_BRAND_NAME;
}
