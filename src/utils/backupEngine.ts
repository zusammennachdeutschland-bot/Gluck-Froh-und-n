import { 
  Student, Group, Lesson, PaymentRecord, NotificationItem, 
  TeacherProfile, NotificationSettings, InspirationSettings, InspirationMessage, TodoItem,
  CertificateRecord, SchoolSettings, StageManager, StageSecretary, VisitRecord, BookletObservation,
  WeeklyPlanStatusRecord, StageReportRecord, StageFollowUpRecord, Complaint, StudentActionPlan,
  Teacher, ParentComplaint, HodGermanStudent, AICertificateBackground, SchoolNote,
  FinanceAccount, FinanceCategory, FinanceTransaction, FinanceRecurring, FinanceInstallment,
  RecentlyDeletedData, PurgedRecordTombstone, GrainGroupLearningRecord
} from '../types';
import { LernstudioSet } from '../types/lernstudio';
import { normalizeLernstudioSet } from '../shared/grammarEngine';
import { stableStringify } from './gradesNudge';
import { formatLocalDate, normalizeDateToISO, parseHumanNumber } from './timeUtils';

// Applies [pattern, replacement] pairs in order — the loop form of a long
// .replace() chain (giant chains overflow tsc's stack; see TSC-FIX D).
const applyReplacements = (
  value: string,
  replacements: ReadonlyArray<readonly [RegExp, string | ((substring: string, ...args: any[]) => string)]>,
): string => {
  let result = value;
  for (const [pattern, replacement] of replacements) {
    result = typeof replacement === 'string'
      ? result.replace(pattern, replacement)
      : result.replace(pattern, replacement);
  }
  return result;
};

export { parseHumanNumber };
import { DEFAULT_LERNSTUDIO_SETS } from '../data/defaultLernstudioSets';
import { DEFAULT_NOTIFICATION_SETTINGS, INITIAL_INSPIRATION_SETTINGS } from '../data/initialData';
import {
  mergeEntities,
  mergeRecentlyDeleted,
  mergePurgedTombstones,
  mergeDismissedDashboardLessons,
  enforcePurgedTombstonesOnWorkspace,
  isExplicitlyRestoredAfterPurge,
  parseTimestampMs,
  WorkspaceMutableState
} from '../services/sync/mergeEngine';
import { sanitizeEntityForGrainPrivacy, sanitizeGrainLessonMetadata, sanitizeGrainGroupLearningRecord } from '../services/grainService';
import { storage } from '../services/storageService';
import { isDispatchedSentKey } from './whatsappQueueUtils';
import { sanitizeBackupLocalState } from '../services/backupLocalState';
import { normalizeDigits } from './phoneUtils';


/** R20-data10: an ISO-string / numeric-string updatedAt is a real
 * timestamp — parse it instead of re-stamping Date.now(), which made
 * every restored record win LWW merges over newer edits. */
export function parseUpdatedAt(val: unknown, fallback: number = Date.now()): number {
  // R20P2-15: epoch SECONDS (1735689600) is not milliseconds — as ms
  // it lands in 1970 and loses every merge. Values in the plausible
  // seconds range are scaled up.
  // R23R42: epoch microseconds/nanoseconds fell back to "now"
  // (a stale copy won merges) — scale them down like seconds.
  const scale = (n: number): number => (n >= 1e9 && n < 1e11
    ? Math.round(n * 1000)
    : n >= 1e14 && n < 1e16 ? Math.round(n / 1000)
    : n >= 1e17 && n < 1e19 ? Math.round(n / 1e6) : n);
  // Round2-D: a far-future updatedAt in a backup won every merge
  // forever after restore (same poison parseTimestampMs now guards
  // on the sync path). Beyond clock skew it is not evidence: fall
  // back like an invalid stamp.
  const sane = (ms: number): number =>
    ms > 0 && ms <= Date.now() + 5 * 60 * 1000 ? ms : fallback;
  // R23R52: a compact date (20251221 / 21122025 / 12212025)
  // parsed as a 1970 epoch-ms stamp and lost every merge.
  // Compact-shaped values are dates (day-first when both
  // fields could be a month, like DD/MM/YYYY); impossible
  // compact dates fall back instead of becoming 1970 stamps.
  const compact = (digits: string, hh = 0, mi = 0, ss = 0): number | null => {
    let yy = 0; let mo = 0; let dd = 0;
    if (/^(?:19|20)\d{6}$/.test(digits)) {
      yy = Number(digits.slice(0, 4)); mo = Number(digits.slice(4, 6));
      dd = Number(digits.slice(6, 8));
    } else if (/^\d{4}(?:19|20)\d{2}$/.test(digits)) {
      yy = Number(digits.slice(4));
      const a = Number(digits.slice(0, 2)); const b = Number(digits.slice(2, 4));
      if (a > 12) { dd = a; mo = b; }
      else if (b > 12) { mo = a; dd = b; }
      else { dd = a; mo = b; }
    } else return null;
    if (hh > 23 || mi > 59 || ss > 59) return null;
    const dt = new Date(yy, mo - 1, dd, hh, mi, ss);
    return dt.getFullYear() === yy && dt.getMonth() === mo - 1
      && dt.getDate() === dd ? sane(dt.getTime()) : null;
  };
  const compactShaped = (digits: string): boolean =>
    /^(?:19|20)\d{6}$/.test(digits) || /^\d{4}(?:19|20)\d{2}$/.test(digits);
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
    if (Number.isInteger(val) && compactShaped(String(val)))
      return compact(String(val)) ?? fallback;
    return sane(scale(val));
  }
  if (typeof val === 'string' && val.trim()) {
    let t = normalizeDigits(val.trim()); // R23R19: Arabic-digit dates
    // R23R160: حلول أغسق/أدعس/أكمه/أدجن kin (PM-ish)
    // fell back — fold to مساء before the day-part
    // capture patterns below (أدجن was partial).
    t = t.replace(/(\d{1,2}:\d{2}(?::\d{2})?)\s+(?:(?:عند|مع|في|وقت) حلول |حلول |في |عند |وقت )?(?:أغسق|الأغسق|أدعس|الأدعس|أكمه|الأكمه|أدجن|الأدجن|أدله|الأدله|أغلس|الأغلس|أحمس|الأحمس|أسحف|الأسحف|أدبس|الأدبس|أغدر|الأغدر|أغين|الأغين|أكحب|الأكحب|أطلس|الأطلس|أليل|الأليل)$/, '$1 مساء'); // R23R163 أغين/أكحب kin; R23R162 أحمس/أسحف/أدبس/أغدر kin
    // R23R56: a compact date with an h-time (20251221T22h30)
    // fell back — fold before the compact checks below.
    t = t.replace(/^(\d{8})T(\d{1,2})h(\d{2})?m?$/i,
      (m, d, h, mi) => (Number(h) <= 23 && Number(mi || 0) <= 59
        ? `${d}T${h.padStart(2, '0')}:${mi || '00'}` : m));
    const compactMatch = t.match(/^(\d{8})(?:[T ](\d{2})(?::?(\d{2}))?(?::?(\d{2}))?)?$/);
    if (compactMatch && compactShaped(compactMatch[1]))
      return compact(compactMatch[1], Number(compactMatch[2] || 0),
        Number(compactMatch[3] || 0), Number(compactMatch[4] || 0)) ?? fallback;
    // R23R54: a compact datetime (2025122122) fell back to
    // "now" — the 10-digit form is YYYYMMDDHH, not an epoch.
    // R23R55: a compact datetime with minutes/seconds
    // (202512212230 read as a 1976 epoch, 20251221223015
    // fell back to "now") the same way.
    const compactDt = t.match(/^(\d{8})(\d{2})(?:(\d{2})(?:(\d{2}))?)?$/);
    if (compactDt && compactShaped(compactDt[1]))
      return compact(compactDt[1], Number(compactDt[2]),
        Number(compactDt[3] || 0), Number(compactDt[4] || 0)) ?? fallback;
    // R23R53: an ISO week date (2025-W51-7 / 2025W517) and an
    // ordinal date (2025-355 / 2025355) fell back to "now" and
    // a stale copy won merges; impossible week/ordinal dates
    // fall back instead of rolling into the next year.
    // R23R54: a week date with no weekday (2025-W51 = its
    // Monday) and week/ordinal dates with a time
    // (2025-W51-7T22 / 2025-355T22 / 2025-355 10pm) fell
    // back to "now" the same way.
    const timeSuffix = (suffix: string | undefined):
      { hh: number; mi: number; ss?: number } | null => {
      if (!suffix) return { hh: 0, mi: 0 };
      // R23R55: week/ordinal seconds (2025-W51-7T22:30:15)
      // and an ordinal h-time (2025-355 22h30) fell back.
      // R23R56: a compact time after a week/ordinal date
      // (2025-355T2230 / 2025-W51-7T2230) fell back.
      const ct = suffix.match(/^(\d{2})(\d{2})(\d{2})?$/);
      if (ct) {
        const hh3 = Number(ct[1]); const mi3 = Number(ct[2]);
        const ss3 = Number(ct[3] || 0);
        return hh3 <= 23 && mi3 <= 59 && ss3 <= 59
          ? { hh: hh3, mi: mi3, ss: ss3 } : null;
      }
      const hm = suffix.match(/^(\d{1,2})h(\d{2})?m?$/i);
      if (hm) {
        const hh2 = Number(hm[1]); const mi2 = Number(hm[2] || 0);
        return hh2 <= 23 && mi2 <= 59 ? { hh: hh2, mi: mi2, ss: 0 } : null;
      }
      const m = suffix.match(/^(\d{1,2})(?::(\d{2})(?::(\d{2}))?)?\s*(am|pm)?$/i);
      if (!m) return null;
      let hh = Number(m[1]); const mi = Number(m[2] || 0);
      const ss = Number(m[3] || 0);
      if (mi > 59 || ss > 59) return null;
      if (m[4]) {
        if (hh < 1 || hh > 12) return null;
        hh = m[4].toLowerCase() === 'pm'
          ? (hh === 12 ? 12 : hh + 12) : (hh === 12 ? 0 : hh);
      } else if (hh > 23) return null;
      return { hh, mi, ss };
    };
    const weekMatch = t.match(/^(\d{4})-?W(\d{2})(?:-?(\d))?(?:[T ](.+))?$/i);
    if (weekMatch) {
      const yy = Number(weekMatch[1]); const ww = Number(weekMatch[2]);
      const wd = weekMatch[3] ? Number(weekMatch[3]) : 1;
      const tm = timeSuffix(weekMatch[4]);
      if (!tm) return fallback;
      if (ww < 1 || ww > 53 || wd < 1 || wd > 7) return fallback;
      const jan4 = new Date(yy, 0, 4);
      const monday = new Date(yy, 0, 4 - ((jan4.getDay() + 6) % 7)
        + (ww - 1) * 7 + (wd - 1));
      // Week 53 exists only when the ISO year has 53 weeks.
      const dec28 = new Date(yy, 11, 28);
      const isoWeeks = Math.round(((new Date(yy, 11, 28 - ((dec28.getDay() + 6) % 7)).getTime()
        - new Date(yy, 0, 4 - ((jan4.getDay() + 6) % 7)).getTime()) / 604800000)) + 1;
      if (ww > isoWeeks) return fallback;
      monday.setHours(tm.hh, tm.mi, tm.ss || 0, 0);
      return sane(monday.getTime());
    }
    const ordinalMatch = t.match(/^(\d{4})-?(\d{3})(?:[T ](.+))?$/);
    if (ordinalMatch && /^(?:19|20)/.test(ordinalMatch[1])) {
      const yy = Number(ordinalMatch[1]); const doy = Number(ordinalMatch[2]);
      const leap = yy % 4 === 0 && (yy % 100 !== 0 || yy % 400 === 0);
      if (doy < 1 || doy > (leap ? 366 : 365)) return fallback;
      const tm = timeSuffix(ordinalMatch[3]);
      if (!tm) return fallback;
      return sane(new Date(yy, 0, doy, tm.hh, tm.mi, tm.ss || 0).getTime());
    }
    // R23R53: a YMD stamp with an hour only (2025-12-21T22) or
    // a bare am/pm hour (2025-12-21 10pm) fell back to "now".
    t = t.replace(/^(\d{4}-\d{1,2}-\d{1,2})[T ](\d{1,2})$/,
      (m, d, h) => (Number(h) <= 23 ? `${d}T${h.padStart(2, '0')}:00` : m))
      // R23R54: a slash YMD with an hour only (2025/12/21 22),
      // an h-notation time (2025-12-21 22h30) and spaced/T
      // am-pm times (2025-12-21 10 pm / 2025-12-21T10:30pm)
      // fell back to "now" the same way.
      .replace(/^(\d{4})\/(\d{1,2})\/(\d{1,2})[T ](\d{1,2})$/,
        (m, y, mo, dd, h) => (Number(mo) >= 1 && Number(mo) <= 12
          && Number(dd) >= 1 && Number(dd) <= 31 && Number(h) <= 23
          ? `${y}-${mo.padStart(2, '0')}-${dd.padStart(2, '0')}T${h.padStart(2, '0')}:00`
          : m))
      .replace(/^(\d{4}-\d{1,2}-\d{1,2})[T ](\d{1,2})h(\d{2})?m?$/i,
        (m, d, h, mi) => (Number(h) <= 23 && Number(mi || 0) <= 59
          ? `${d}T${h.padStart(2, '0')}:${mi || '00'}` : m))
      .replace(/^(\d{4}-\d{1,2}-\d{1,2})[T ](\d{1,2})(?::(\d{2}))?\s*(am|pm)$/i,
        (m, d, h, mi, ap) => {
          const hh = Number(h);
          if (hh < 1 || hh > 12 || Number(mi || 0) > 59) return m;
          const h24 = ap.toLowerCase() === 'pm'
            ? (hh === 12 ? 12 : hh + 12) : (hh === 12 ? 0 : hh);
          return `${d}T${String(h24).padStart(2, '0')}:${mi || '00'}`;
        })
      // R23R56: slash/dotted YMD h-time (2025/12/21 22h30),
      // a compact date h-time (20251221T22h30), underscore
      // datetimes (2025_12_21_22_30 / 21_12_2025_22_30), a
      // compact time after a date (2025-12-21T2230 /
      // 21/12/2025 2230 read 22:00), am-pm seconds
      // (2025-12-21 10:30:15pm) and a comma/at before the
      // time (2025-12-21, 22:30) fell back / read wrong.
      .replace(/^(\d{8})T(\d{1,2})h(\d{2})?m?$/i,
        (m, d, h, mi) => (Number(h) <= 23 && Number(mi || 0) <= 59
          ? `${d}T${h.padStart(2, '0')}:${mi || '00'}` : m))
      .replace(/^(\d{4})[/.](\d{1,2})[/.](\d{1,2})[T ](\d{1,2})h(\d{2})?m?$/i,
        (m, y, mo, dd, h, mi) => (Number(mo) >= 1 && Number(mo) <= 12
          && Number(dd) >= 1 && Number(dd) <= 31 && Number(h) <= 23
          && Number(mi || 0) <= 59
          ? `${y}-${mo.padStart(2, '0')}-${dd.padStart(2, '0')}T${h.padStart(2, '0')}:${mi || '00'}`
          : m))
      .replace(/^(\d{4})_(\d{1,2})_(\d{1,2})_(\d{1,2})_(\d{2})(?:_(\d{2}))?$/,
        (m, y, mo, dd, h, mi, ss) => (Number(mo) >= 1 && Number(mo) <= 12
          && Number(dd) >= 1 && Number(dd) <= 31 && Number(h) <= 23
          && Number(mi) <= 59 && Number(ss || 0) <= 59
          ? `${y}-${mo.padStart(2, '0')}-${dd.padStart(2, '0')}T${h.padStart(2, '0')}:${mi}${ss ? `:${ss}` : ''}`
          : m))
      .replace(/^(\d{1,2})_(\d{1,2})_(\d{4})_(\d{1,2})_(\d{2})(?:_(\d{2}))?$/,
        (m, dd, mo, y, h, mi, ss) => (Number(mo) >= 1 && Number(mo) <= 12
          && Number(dd) >= 1 && Number(dd) <= 31 && Number(h) <= 23
          && Number(mi) <= 59 && Number(ss || 0) <= 59
          ? `${y}-${mo.padStart(2, '0')}-${dd.padStart(2, '0')}T${h.padStart(2, '0')}:${mi}${ss ? `:${ss}` : ''}`
          : m))
      .replace(/^(\d{4}-\d{1,2}-\d{1,2})[T ](\d{2})(\d{2})(\d{2})?$/,
        (m, d, h, mi, ss) => (Number(h) <= 23 && Number(mi) <= 59
          && Number(ss || 0) <= 59
          ? `${d}T${h}:${mi}${ss ? `:${ss}` : ''}` : m))
      .replace(/^(\d{4})[/.](\d{1,2})[/.](\d{1,2})[T ](\d{2})(\d{2})(\d{2})?$/,
        (m, y, mo, dd, h, mi, ss) => (Number(mo) >= 1 && Number(mo) <= 12
          && Number(dd) >= 1 && Number(dd) <= 31 && Number(h) <= 23
          && Number(mi) <= 59 && Number(ss || 0) <= 59
          ? `${y}-${mo.padStart(2, '0')}-${dd.padStart(2, '0')}T${h}:${mi}${ss ? `:${ss}` : ''}`
          : m))
      .replace(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})[T ](\d{2})(\d{2})(\d{2})?$/,
        (m, dd, mo, y, h, mi, ss) => (Number(mo) >= 1 && Number(mo) <= 12
          && Number(dd) >= 1 && Number(dd) <= 31 && Number(h) <= 23
          && Number(mi) <= 59 && Number(ss || 0) <= 59
          ? `${y}-${mo.padStart(2, '0')}-${dd.padStart(2, '0')}T${h}:${mi}${ss ? `:${ss}` : ''}`
          : m))
      .replace(/^(\d{4}-\d{1,2}-\d{1,2})[T ](\d{1,2}):(\d{2}):(\d{2})\s*(am|pm)$/i,
        (m, d, h, mi, ss, ap) => {
          const hh = Number(h);
          if (hh < 1 || hh > 12 || Number(mi) > 59
            || Number(ss) > 59) return m;
          const h24 = ap.toLowerCase() === 'pm'
            ? (hh === 12 ? 12 : hh + 12) : (hh === 12 ? 0 : hh);
          return `${d}T${String(h24).padStart(2, '0')}:${mi}:${ss}`;
        })
      .replace(/^(\d{4}-\d{1,2}-\d{1,2}),\s+(\d)/, '$1 $2')
      .replace(/^(\d{4}-\d{1,2}-\d{1,2})\s+at\s+(\d)/i, '$1T$2')
      // R23R55: slash/dotted YMD am-pm or hour-only times
      // (2025/12/21 10pm / 2025.12.21 22), a DMY h-time
      // (21/12/2025 22h30 read 22:00) fell back / read wrong.
      .replace(/^(\d{4})[/.](\d{1,2})[/.](\d{1,2})[T ](\d{1,2})(?::(\d{2}))?\s*(am|pm)$/i,
        (m, y, mo, dd, h, mi, ap) => {
          const hh = Number(h);
          if (Number(mo) < 1 || Number(mo) > 12 || Number(dd) < 1
            || Number(dd) > 31 || hh < 1 || hh > 12
            || Number(mi || 0) > 59) return m;
          const h24 = ap.toLowerCase() === 'pm'
            ? (hh === 12 ? 12 : hh + 12) : (hh === 12 ? 0 : hh);
          return `${y}-${mo.padStart(2, '0')}-${dd.padStart(2, '0')}T${String(h24).padStart(2, '0')}:${mi || '00'}`;
        })
      .replace(/^(\d{4})\.(\d{1,2})\.(\d{1,2})[T ](\d{1,2})$/,
        (m, y, mo, dd, h) => (Number(mo) >= 1 && Number(mo) <= 12
          && Number(dd) >= 1 && Number(dd) <= 31 && Number(h) <= 23
          ? `${y}-${mo.padStart(2, '0')}-${dd.padStart(2, '0')}T${h.padStart(2, '0')}:00`
          : m))
      .replace(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})[T ](\d{1,2})h(\d{2})?m?$/i,
        (m, dd, mo, y, h, mi) => (Number(mo) >= 1 && Number(mo) <= 12
          && Number(dd) >= 1 && Number(dd) <= 31 && Number(h) <= 23
          && Number(mi || 0) <= 59
          ? `${y}-${mo.padStart(2, '0')}-${dd.padStart(2, '0')}T${h.padStart(2, '0')}:${mi || '00'}`
          : m));
    // R23R57: dotted DMY h-time/compact (21.12.2025 22h30
    // read midnight), an underscore before the time
    // (2025-12-21_22:30), a dash time (2025-12-21 22-30 /
    // 21-12-2025 22-30 read midnight) and space YMD with
    // an h-time (2025 12 21 22h30) fell back / read wrong.
    t = t.replace(/^(\d{1,2})\.(\d{1,2})\.(\d{4})[T ](\d{1,2})h(\d{2})?m?$/i,
        (m, dd, mo, y, h, mi) => (Number(mo) >= 1 && Number(mo) <= 12
          && Number(dd) >= 1 && Number(dd) <= 31 && Number(h) <= 23
          && Number(mi || 0) <= 59
          ? `${y}-${mo.padStart(2, '0')}-${dd.padStart(2, '0')}T${h.padStart(2, '0')}:${mi || '00'}`
          : m))
      .replace(/^(\d{1,2})\.(\d{1,2})\.(\d{4})[T ](\d{2})(\d{2})(\d{2})?$/,
        (m, dd, mo, y, h, mi, ss) => (Number(mo) >= 1 && Number(mo) <= 12
          && Number(dd) >= 1 && Number(dd) <= 31 && Number(h) <= 23
          && Number(mi) <= 59 && Number(ss || 0) <= 59
          ? `${y}-${mo.padStart(2, '0')}-${dd.padStart(2, '0')}T${h}:${mi}${ss ? `:${ss}` : ''}`
          : m))
      .replace(/^(\d{4})[/._-](\d{1,2})[/._-](\d{1,2})_(\d{1,2}):(\d{2})(?::(\d{2}))?$/,
        (m, y, mo, dd, h, mi, ss) => (Number(mo) >= 1 && Number(mo) <= 12
          && Number(dd) >= 1 && Number(dd) <= 31 && Number(h) <= 23
          && Number(mi) <= 59 && Number(ss || 0) <= 59
          ? `${y}-${mo.padStart(2, '0')}-${dd.padStart(2, '0')}T${h.padStart(2, '0')}:${mi}${ss ? `:${ss}` : ''}`
          : m))
      .replace(/^(\d{1,2})[/._-](\d{1,2})[/._-](\d{4})_(\d{1,2}):(\d{2})(?::(\d{2}))?$/,
        (m, dd, mo, y, h, mi, ss) => (Number(mo) >= 1 && Number(mo) <= 12
          && Number(dd) >= 1 && Number(dd) <= 31 && Number(h) <= 23
          && Number(mi) <= 59 && Number(ss || 0) <= 59
          ? `${y}-${mo.padStart(2, '0')}-${dd.padStart(2, '0')}T${h.padStart(2, '0')}:${mi}${ss ? `:${ss}` : ''}`
          : m))
      .replace(/^(\d{4})[/._-](\d{1,2})[/._-](\d{1,2})[T ](\d{1,2})-(\d{2})$/,
        (m, y, mo, dd, h, mi) => (Number(mo) >= 1 && Number(mo) <= 12
          && Number(dd) >= 1 && Number(dd) <= 31 && Number(h) <= 23
          && Number(mi) <= 59
          ? `${y}-${mo.padStart(2, '0')}-${dd.padStart(2, '0')}T${h.padStart(2, '0')}:${mi}`
          : m))
      .replace(/^(\d{1,2})-(\d{1,2})-(\d{4})[T ](\d{1,2})-(\d{2})$/,
        (m, dd, mo, y, h, mi) => (Number(mo) >= 1 && Number(mo) <= 12
          && Number(dd) >= 1 && Number(dd) <= 31 && Number(h) <= 23
          && Number(mi) <= 59
          ? `${y}-${mo.padStart(2, '0')}-${dd.padStart(2, '0')}T${h.padStart(2, '0')}:${mi}`
          : m))
      .replace(/^(\d{4}) (\d{1,2}) (\d{1,2}) (\d{1,2})h(\d{2})?m?$/i,
        (m, y, mo, dd, h, mi) => (Number(mo) >= 1 && Number(mo) <= 12
          && Number(dd) >= 1 && Number(dd) <= 31 && Number(h) <= 23
          && Number(mi || 0) <= 59
          ? `${y}-${mo.padStart(2, '0')}-${dd.padStart(2, '0')}T${h.padStart(2, '0')}:${mi || '00'}`
          : m));
    // R23R58: an underscore date with an h-time
    // (2025_12_21 22h30 / 21_12_2025_22h30), an underscore
    // before an h-time (2025-12-21_22h30 / 21.12.2025_22h30),
    // a dash before the time (21.12.2025-22:30 /
    // 2025-12-21-22:30 / 21-12-2025-22:30) and an Arabic
    // day-part after a numeric date (2025-12-21 10:30 مساء /
    // 2025/12/21 10:30 مساء / 2025-12-21 10:30 صباحا) fell
    // back to "now" and a stale copy won merges.
    t = t.replace(/^(\d{4})_(\d{1,2})_(\d{1,2})[ _](\d{1,2})h(\d{2})?m?$/i,
        (m, y, mo, dd, h, mi) => (Number(mo) >= 1 && Number(mo) <= 12
          && Number(dd) >= 1 && Number(dd) <= 31 && Number(h) <= 23
          && Number(mi || 0) <= 59
          ? `${y}-${mo.padStart(2, '0')}-${dd.padStart(2, '0')}T${h.padStart(2, '0')}:${mi || '00'}`
          : m))
      .replace(/^(\d{1,2})_(\d{1,2})_(\d{4})[ _](\d{1,2})h(\d{2})?m?$/i,
        (m, dd, mo, y, h, mi) => (Number(mo) >= 1 && Number(mo) <= 12
          && Number(dd) >= 1 && Number(dd) <= 31 && Number(h) <= 23
          && Number(mi || 0) <= 59
          ? `${y}-${mo.padStart(2, '0')}-${dd.padStart(2, '0')}T${h.padStart(2, '0')}:${mi || '00'}`
          : m))
      .replace(/^(\d{4})[/._-](\d{1,2})[/._-](\d{1,2})_(\d{1,2})h(\d{2})?m?$/i,
        (m, y, mo, dd, h, mi) => (Number(mo) >= 1 && Number(mo) <= 12
          && Number(dd) >= 1 && Number(dd) <= 31 && Number(h) <= 23
          && Number(mi || 0) <= 59
          ? `${y}-${mo.padStart(2, '0')}-${dd.padStart(2, '0')}T${h.padStart(2, '0')}:${mi || '00'}`
          : m))
      .replace(/^(\d{1,2})[/._-](\d{1,2})[/._-](\d{4})_(\d{1,2})h(\d{2})?m?$/i,
        (m, dd, mo, y, h, mi) => (Number(mo) >= 1 && Number(mo) <= 12
          && Number(dd) >= 1 && Number(dd) <= 31 && Number(h) <= 23
          && Number(mi || 0) <= 59
          ? `${y}-${mo.padStart(2, '0')}-${dd.padStart(2, '0')}T${h.padStart(2, '0')}:${mi || '00'}`
          : m))
      .replace(/^(\d{4})[/._-](\d{1,2})[/._-](\d{1,2})-(\d{1,2}):(\d{2})(?::(\d{2}))?$/,
        (m, y, mo, dd, h, mi, ss) => (Number(mo) >= 1 && Number(mo) <= 12
          && Number(dd) >= 1 && Number(dd) <= 31 && Number(h) <= 23
          && Number(mi) <= 59 && Number(ss || 0) <= 59
          ? `${y}-${mo.padStart(2, '0')}-${dd.padStart(2, '0')}T${h.padStart(2, '0')}:${mi}${ss ? `:${ss}` : ''}`
          : m))
      .replace(/^(\d{1,2})[/._-](\d{1,2})[/._-](\d{4})-(\d{1,2}):(\d{2})(?::(\d{2}))?$/,
        (m, dd, mo, y, h, mi, ss) => (Number(mo) >= 1 && Number(mo) <= 12
          && Number(dd) >= 1 && Number(dd) <= 31 && Number(h) <= 23
          && Number(mi) <= 59 && Number(ss || 0) <= 59
          ? `${y}-${mo.padStart(2, '0')}-${dd.padStart(2, '0')}T${h.padStart(2, '0')}:${mi}${ss ? `:${ss}` : ''}`
          : m))
      .replace(/^(\d{4})[/._-](\d{1,2})[/._-](\d{1,2})[T _](\d{1,2}):(\d{2})\s*(صباحا|صباحاً|مساءا|مساء|مساءً|ليلا|ليلاً|بالليل|ظهرا|ظهراً|الظهر|عصرا|عصراً|العصر|بعد الظهر|مغربا|مغرباً|المغرب|عشاء)$/,
        (m, y, mo, dd, h, mi, ap) => {
          const hh = Number(h);
          if (Number(mo) < 1 || Number(mo) > 12 || Number(dd) < 1
            || Number(dd) > 31 || hh < 1 || hh > 12
            || Number(mi) > 59) return m;
          // R23R62: 10:30 الظهر/ظهرا read 22:30 (noon-ish: >=10 stays).
          const h24 = /^(ظهرا|ظهراً|الظهر)$/.test(ap)
            ? (hh >= 10 ? hh : hh + 12)
            : /^(مساءا|مساء|ليلا|ليلاً|بالليل|عصرا|عصراً|العصر|بعد الظهر|مغربا|مغرباً|المغرب|عشاء)/.test(ap)
            ? (hh === 12 ? 12 : hh + 12) : (hh === 12 ? 0 : hh);
          return `${y}-${mo.padStart(2, '0')}-${dd.padStart(2, '0')}T${String(h24).padStart(2, '0')}:${mi}`;
        })
      .replace(/^(\d{1,2})[/._-](\d{1,2})[/._-](\d{4})[T _](\d{1,2}):(\d{2})\s*(صباحا|صباحاً|مساءا|مساء|مساءً|ليلا|ليلاً|بالليل|ظهرا|ظهراً|الظهر|عصرا|عصراً|العصر|بعد الظهر|مغربا|مغرباً|المغرب|عشاء)$/,
        (m, dd, mo, y, h, mi, ap) => {
          const hh = Number(h);
          if (Number(mo) < 1 || Number(mo) > 12 || Number(dd) < 1
            || Number(dd) > 31 || hh < 1 || hh > 12
            || Number(mi) > 59) return m;
          // R23R62: 10:30 الظهر/ظهرا read 22:30 (noon-ish: >=10 stays).
          const h24 = /^(ظهرا|ظهراً|الظهر)$/.test(ap)
            ? (hh >= 10 ? hh : hh + 12)
            : /^(مساءا|مساء|ليلا|ليلاً|بالليل|عصرا|عصراً|العصر|بعد الظهر|مغربا|مغرباً|المغرب|عشاء)/.test(ap)
            ? (hh === 12 ? 12 : hh + 12) : (hh === 12 ? 0 : hh);
          return `${y}-${mo.padStart(2, '0')}-${dd.padStart(2, '0')}T${String(h24).padStart(2, '0')}:${mi}`;
        });
    // R23R59: a T/dash before an h-time (2025_12_21T22h30 /
    // 2025-12-21-22h30) and Arabic day-parts ليلا/بالليل/
    // ظهرا/عصرا/بعد الظهر/مغربا/عشاء (above) fell back to
    // "now" and a stale copy won merges.
    t = t.replace(/^(\d{4})[/._-](\d{1,2})[/._-](\d{1,2})[T-](\d{1,2})h(\d{2})?m?$/i,
        (m, y, mo, dd, h, mi) => (Number(mo) >= 1 && Number(mo) <= 12
          && Number(dd) >= 1 && Number(dd) <= 31 && Number(h) <= 23
          && Number(mi || 0) <= 59
          ? `${y}-${mo.padStart(2, '0')}-${dd.padStart(2, '0')}T${h.padStart(2, '0')}:${mi || '00'}`
          : m))
      .replace(/^(\d{1,2})[/._-](\d{1,2})[/._-](\d{4})[T-](\d{1,2})h(\d{2})?m?$/i,
        (m, dd, mo, y, h, mi) => (Number(mo) >= 1 && Number(mo) <= 12
          && Number(dd) >= 1 && Number(dd) <= 31 && Number(h) <= 23
          && Number(mi || 0) <= 59
          ? `${y}-${mo.padStart(2, '0')}-${dd.padStart(2, '0')}T${h.padStart(2, '0')}:${mi || '00'}`
          : m));
    // R23R60: a dot time (10.30 pm / 2025-12-21_22.30 /
    // T22.30 / 22.30 Uhr), an h-time with am/pm (10h30pm),
    // German day-parts abends/morgens/nachmittags/mittags/
    // nachts and Arabic فجرا/الفجر/قبل الظهر/بعد العصر/قبل
    // المغرب/منتصف الليل/الصبح fell back to "now".
    t = t.replace(/^(\d{4})[/._-](\d{1,2})[/._-](\d{1,2})[T _-](\d{1,2})\.(\d{2})\s*(am|pm|uhr)?$/i,
        (m, y, mo, dd, h, mi, ap) => {
          const hh = Number(h);
          if (Number(mo) < 1 || Number(mo) > 12 || Number(dd) < 1
            || Number(dd) > 31 || Number(mi) > 59) return m;
          let h24 = hh;
          if (ap && /^(am|pm)$/i.test(ap)) {
            if (hh < 1 || hh > 12) return m;
            h24 = ap.toLowerCase() === 'pm'
              ? (hh === 12 ? 12 : hh + 12) : (hh === 12 ? 0 : hh);
          } else if (hh > 23) return m;
          return `${y}-${mo.padStart(2, '0')}-${dd.padStart(2, '0')}T${String(h24).padStart(2, '0')}:${mi}`;
        })
      .replace(/^(\d{1,2})[/._-](\d{1,2})[/._-](\d{4})[T _-](\d{1,2})\.(\d{2})\s*(am|pm|uhr)?$/i,
        (m, dd, mo, y, h, mi, ap) => {
          const hh = Number(h);
          if (Number(mo) < 1 || Number(mo) > 12 || Number(dd) < 1
            || Number(dd) > 31 || Number(mi) > 59) return m;
          let h24 = hh;
          if (ap && /^(am|pm)$/i.test(ap)) {
            if (hh < 1 || hh > 12) return m;
            h24 = ap.toLowerCase() === 'pm'
              ? (hh === 12 ? 12 : hh + 12) : (hh === 12 ? 0 : hh);
          } else if (hh > 23) return m;
          return `${y}-${mo.padStart(2, '0')}-${dd.padStart(2, '0')}T${String(h24).padStart(2, '0')}:${mi}`;
        })
      .replace(/^(\d{4})[/._-](\d{1,2})[/._-](\d{1,2})[T _-](\d{1,2})h(\d{2})?\s*(am|pm)$/i,
        (m, y, mo, dd, h, mi, ap) => {
          const hh = Number(h);
          if (Number(mo) < 1 || Number(mo) > 12 || Number(dd) < 1
            || Number(dd) > 31 || hh < 1 || hh > 12
            || Number(mi || 0) > 59) return m;
          const h24 = ap.toLowerCase() === 'pm'
            ? (hh === 12 ? 12 : hh + 12) : (hh === 12 ? 0 : hh);
          return `${y}-${mo.padStart(2, '0')}-${dd.padStart(2, '0')}T${String(h24).padStart(2, '0')}:${mi || '00'}`;
        })
      .replace(/^(\d{4})[/._-](\d{1,2})[/._-](\d{1,2})[T _](\d{1,2}):(\d{2})\s*(abends|morgens|vormittags|nachmittags|mittags|nachts|فجرا|فجراً|الفجر|قبل الظهر|بعد العصر|قبل المغرب|منتصف الليل|الصبح)$/i,
        (m, y, mo, dd, h, mi, ap) => {
          const hh = Number(h);
          if (Number(mo) < 1 || Number(mo) > 12 || Number(dd) < 1
            || Number(dd) > 31 || hh < 1 || hh > 12
            || Number(mi) > 59) return m;
          const a = ap.toLowerCase();
          let h24: number;
          if (a === 'منتصف الليل') { if (hh !== 12) return m; h24 = 0; }
          else if (a === 'قبل الظهر') h24 = hh;
          else if (a === 'mittags') h24 = hh >= 10 ? hh : hh + 12; // R23R62 10:30 mittags read 22:30
          else if (/^(abends|nachmittags|بعد العصر|قبل المغرب)$/.test(a))
            h24 = hh === 12 ? 12 : hh + 12;
          else if (a === 'nachts') h24 = hh === 12 ? 0 : hh + 12;
          else h24 = hh === 12 ? 0 : hh;
          return `${y}-${mo.padStart(2, '0')}-${dd.padStart(2, '0')}T${String(h24).padStart(2, '0')}:${mi}`;
        });
    // R23R61: a.m./p.m. after a numeric date (2025-12-21
    // 10:30 p.m. fell back; 21.12.2025 10:30 p.m. read
    // 10:30), Arabic ص/م after a YMD date (10:30م), a colon
    // Uhr time (22:30 Uhr) / hour-Uhr-minute (22 Uhr 30)
    // and الساعة before an Arabic day-part time fell back
    // to "now" and a stale copy won merges.
    t = t.replace(/^(\d{4})[/._-](\d{1,2})[/._-](\d{1,2})[T _-](\d{1,2}):(\d{2})(?::(\d{2}))?\s*(a\.m\.|p\.m\.|ص|م)$/i,
        (m, y, mo, dd, h, mi, ss, ap) => {
          const hh = Number(h);
          if (Number(mo) < 1 || Number(mo) > 12 || Number(dd) < 1
            || Number(dd) > 31 || hh < 1 || hh > 12
            || Number(mi) > 59 || Number(ss || 0) > 59) return m;
          const pm = /^(p\.m\.|م)$/i.test(ap);
          const h24 = pm ? (hh === 12 ? 12 : hh + 12)
            : (hh === 12 ? 0 : hh);
          return `${y}-${mo.padStart(2, '0')}-${dd.padStart(2, '0')}T${String(h24).padStart(2, '0')}:${mi}${ss ? `:${ss}` : ''}`;
        })
      .replace(/^(\d{1,2})[/._-](\d{1,2})[/._-](\d{4})[T _-](\d{1,2}):(\d{2})(?::(\d{2}))?\s*(a\.m\.|p\.m\.)$/i,
        (m, dd, mo, y, h, mi, ss, ap) => {
          const hh = Number(h);
          if (Number(mo) < 1 || Number(mo) > 12 || Number(dd) < 1
            || Number(dd) > 31 || hh < 1 || hh > 12
            || Number(mi) > 59 || Number(ss || 0) > 59) return m;
          const h24 = /^p/i.test(ap)
            ? (hh === 12 ? 12 : hh + 12) : (hh === 12 ? 0 : hh);
          return `${y}-${mo.padStart(2, '0')}-${dd.padStart(2, '0')}T${String(h24).padStart(2, '0')}:${mi}${ss ? `:${ss}` : ''}`;
        })
      .replace(/^(\d{4})[/._-](\d{1,2})[/._-](\d{1,2})[T _-](\d{1,2})(?::(\d{2}))?\s*uhr(?:\s+(\d{2}))?$/i,
        (m, y, mo, dd, h, mi, mi2) => {
          const mins = mi || mi2 || '00';
          if (Number(mo) < 1 || Number(mo) > 12 || Number(dd) < 1
            || Number(dd) > 31 || Number(h) > 23
            || Number(mins) > 59) return m;
          return `${y}-${mo.padStart(2, '0')}-${dd.padStart(2, '0')}T${h.padStart(2, '0')}:${mins}`;
        })
      .replace(/^(\d{1,2})[/._-](\d{1,2})[/._-](\d{4})[T _-](\d{1,2})(?::(\d{2}))?\s*uhr(?:\s+(\d{2}))?$/i,
        (m, dd, mo, y, h, mi, mi2) => {
          const mins = mi || mi2 || '00';
          if (Number(mo) < 1 || Number(mo) > 12 || Number(dd) < 1
            || Number(dd) > 31 || Number(h) > 23
            || Number(mins) > 59) return m;
          return `${y}-${mo.padStart(2, '0')}-${dd.padStart(2, '0')}T${h.padStart(2, '0')}:${mins}`;
        })
      .replace(/^(\d{4})[/._-](\d{1,2})[/._-](\d{1,2})[T _-]الساعة\s+(\d{1,2}):(\d{2})\s*(صباحا|صباحاً|مساءا|مساء|مساءً|ليلا|ليلاً|ظهرا|ظهراً|عصرا|عصراً|مغربا|مغرباً|ص|م)$/,
        (m, y, mo, dd, h, mi, ap) => {
          const hh = Number(h);
          if (Number(mo) < 1 || Number(mo) > 12 || Number(dd) < 1
            || Number(dd) > 31 || hh < 1 || hh > 12
            || Number(mi) > 59) return m;
          const pm = /^(مساءا|مساء|ليلا|ليلاً|عصرا|عصراً|مغربا|مغرباً|م)/.test(ap);
          const h24 = /^(ظهرا|ظهراً|الظهر)$/.test(ap)
            ? (hh >= 10 ? hh : hh + 12) // R23R62 noon-ish
            : pm ? (hh === 12 ? 12 : hh + 12)
            : (hh === 12 ? 0 : hh);
          return `${y}-${mo.padStart(2, '0')}-${dd.padStart(2, '0')}T${String(h24).padStart(2, '0')}:${mi}`;
        });
    // R23R62: a dash before the time (2025-12-21 - 22:30),
    // (في) الساعة before a plain/day-part time, في المساء/
    // في الصباح/في الليل, um after a YMD date (and um +
    // German day-part after DMY), vormittags and a DMY
    // German day-part fell back / read wrong.
    const r62 = (y: string, mo: string, dd: string, h: string,
      mi: string, ss: string | undefined,
      ap: string | undefined): string | null => {
      const hh = Number(h); const a = (ap || '').toLowerCase();
      if (Number(mo) < 1 || Number(mo) > 12 || Number(dd) < 1
        || Number(dd) > 31 || Number(mi) > 59
        || Number(ss || 0) > 59) return null;
      let h24: number;
      if (!a || a === 'uhr') {
        if (hh > 23) return null;
        h24 = hh;
      } else {
        if (hh < 1 || hh > 12) return null;
        // R23R64: noon/at noon fell back (noon-ish, like mittags).
        if (/^(ظهرا|ظهراً|الظهر|mittags|noon|at noon|midday|at midday|after noon|around noon|near noon|وقت الظهر|منتصف النهار|mittag|بعد الضهر|before lunch|قبل الغدا|vor dem mittagessen|am mittag|عند الظهر|um mittag|at noontime|noontime|lunchtime|at lunchtime|zur mittagszeit|mittagszeit|وقت الغداء|عند الغداء|عند حلول الظهر|مع حلول الظهر|الظهيرة|وقت الظهيرة|عند الظهيرة|عند حلول الظهيرة|مع حلول الظهيرة|عند حلول منتصف النهار|مع حلول منتصف النهار|في الظهيرة|في ظهيرة|وقت ظهيرة|عند ظهيرة|ظهيرة)$/.test(a)) // R23R89 bare ظهيرة noon-ish // R23R88 عند/مع حلول الظهيرة/منتصف النهار, الظهيرة noon-ish // R23R83 عند/مع حلول الظهر noon-ish // R23R72 before-lunch noon-ish // R23R70 بعد الضهر fell back // R23R66 after/around/near noon/وقت الظهر/منتصف النهار/mittag fell back; R23R65 midday/at midday fell back
          h24 = hh >= 10 ? hh : hh + 12;
        else if (a === 'nachts' || a === 'في الليل'
          || a === 'at night' || a === 'in der nacht'
          // R23R64: night/in the night/midnight fell back.
          || a === 'night' || a === 'in the night'
          || a === 'midnight' || a === 'late night'
          || a === 'الليل' || a === 'وقت الليل'
          || a === 'mitternachts' || a === 'early night'
          || a === 'before midnight' || a === 'vor mitternacht'
          || a === 'am späten abend' || a === 'mitternacht'
          // R23R76: at midnight/um Mitternacht fell back.
          || a === 'at midnight' || a === 'um mitternacht'
          // R23R89: عند/مع حلول منتصف الليل and kin fell back.
          || a === 'عند حلول منتصف الليل'
          || a === 'مع حلول منتصف الليل'
          || a === 'عند منتصف الليل'
          || a === 'وقت منتصف الليل'
          || a === 'حلول منتصف الليل'
          || a === 'في منتصف الليل') // R23R71 mitternacht fell back // R23R69 early night/before midnight/vor Mitternacht/am späten Abend fell back; R23R68 mitternachts fell back; R23R67 الليل/وقت الليل fell back; R23R66 late night fell back; R23R63 at night/in der Nacht
          h24 = hh === 12 ? 0 : hh + 12;
        // R23R137: حلول/وقت/عند/مع/في حلول أكهب/الأكهب,
        // في/عند/وقت أكهب/الأكهب, bare أكهب/الأكهب fell
        // back to now (PM-ish; حلول أكدر held).
        // R23R138: حلول/وقت/عند/مع/في حلول أربد/الأربد,
        // في/عند/وقت أربد/الأربد, bare أربد/الأربد fell
        // back to now (PM-ish; حلول أكهب held).
        // R23R139: حلول/وقت/عند/مع/في حلول أرمد/الأرمد,
        // في/عند/وقت أرمد/الأرمد, bare أرمد/الأرمد fell
        // back to now (PM-ish; حلول أربد held).
        // R23R140: حلول/وقت/عند/مع/في حلول أرعد/الأرعد,
        // في/عند/وقت أرعد/الأرعد, bare أرعد/الأرعد fell
        // back to now (PM-ish; حلول أرمد held).
        // R23R141: حلول/وقت/عند/مع/في حلول أبرق/الأبرق,
        // في/عند/وقت أبرق/الأبرق, bare أبرق/الأبرق fell
        // back to now (PM-ish; حلول أرعد held).
        // R23R142: حلول/وقت/عند/مع/في حلول أبلق/الأبلق,
        // في/عند/وقت أبلق/الأبلق, bare أبلق/الأبلق fell
        // back to now (PM-ish; حلول أبرق held).
        // R23R143: حلول/وقت/عند/مع/في حلول أرقش/الأرقش,
        // في/عند/وقت أرقش/الأرقش, bare أرقش/الأرقش fell
        // back to now (PM-ish; حلول أبلق held).
        // R23R144: حلول/وقت/عند/مع/في حلول أرقط/الأرقط,
        // في/عند/وقت أرقط/الأرقط, bare أرقط/الأرقط fell
        // back to now (PM-ish; حلول أرقش held).
        // R23R145: حلول/وقت/في حلول أدهم, في/عند/وقت
        // أدهم fell back to now (PM-ish; bare أدهم +
        // الأدهم forms held; أكحل/أغبر still absent).
        // R23R146: حلول/وقت/في حلول أكحل/أغبر,
        // في/عند/وقت أكحل/أغبر, bare أغبر fell back
        // to now (PM-ish; bare أكحل + الأكحل/الأغبر
        // forms held).
        // R23R160: حلول/وقت/في حلول أغسق/أدعس/أكمه/
        // أدجن, في/عند/وقت أغسق/أدعس/أكمه/أدجن fell
        // back to now (PM-ish; الأغسق/الأدعس/الأكمه/
        // الأدجن/عند+مع حلول/bare/أغتم held — أدجن
        // was partial-pattern).
        // R23R159: حلول/وقت/في حلول أغتم/أحوم/أسدف,
        // في/عند/وقت أغتم/أحوم/أسدف fell back to now
        // (PM-ish; الأغتم/الأحوم/الأسدف/عند+مع حلول/
        // bare/أجون held).
        // R23R158: حلول/وقت/في حلول أجون/أكلف/أدلم,
        // في/عند/وقت أجون/أكلف/أدلم fell back to now
        // (PM-ish; الأجون/الأكلف/الأدلم/عند+مع حلول/
        // bare/أغبس held).
        // R23R157: حلول/وقت/في حلول أغبس/أفحم/أسفع,
        // في/عند/وقت أغبس/أفحم/أسفع fell back to now
        // (PM-ish; الأغبس/الأفحم/الأسفع/عند+مع حلول/
        // bare/أسود held).
        // R23R156: حلول/وقت/في حلول أسود/أحلك/أدعج,
        // في/عند/وقت أسود/أحلك/أدعج fell back to now
        // (PM-ish; الأسود/الأحلك/الأدعج/عند+مع حلول/
        // bare/أظلم held).
        // R23R155: حلول/وقت/في حلول أظلم,
        // في/عند/وقت أظلم fell back to now
        // (PM-ish; الأظلم/عند+مع حلول أظلم/أقتم held).
        // R23R154: حلول/وقت/في حلول أقتم,
        // في/عند/وقت أقتم fell back to now
        // (PM-ish; الأقتم/عند+مع حلول أقتم/أعتم held).
        // R23R153: حلول/وقت/عند/مع/في حلول أعتم,
        // في/عند/وقت أعتم, bare أعتم fell back to now
        // (PM-ish; الأعتم/أكدر held).
        // R23R151: حلول/وقت/عند/مع/في حلول أغبش/الأغبش,
        // في/عند/وقت أغبش/الأغبش, bare أغبش/الأغبش
        // kin fell back to now (PM-ish; أصحر held).
        // R23R150: حلول/وقت/عند/مع/في حلول أصحر/الأصحر,
        // في/عند/وقت أصحر/الأصحر, bare أصحر/الأصحر
        // kin fell back to now (PM-ish; أكمت held).
        // R23R149: حلول/وقت/عند/مع/في حلول أكمت/الأكمت,
        // في/عند/وقت أكمت/الأكمت, bare أكمت/الأكمت
        // kin fell back to now (PM-ish; أدغم held).
        // R23R148: حلول/وقت/عند/مع/في حلول أدغم/الأدغم,
        // في/عند/وقت أدغم/الأدغم, bare أدغم/الأدغم
        // kin fell back to now (PM-ish; أطحل held).
        // R23R147: حلول/وقت/في حلول أدكن/أطحل,
        // في/عند/وقت أدكن/أطحل, bare أطحل + الأطحل
        // kin fell back to now (PM-ish; bare أدكن +
        // عند/مع حلول أدكن + الأدكن forms held).
        else if (/^(?:(?:عند|مع|في|وقت) حلول |حلول |في |عند |وقت )?(?:أغسق|الأغسق|أدعس|الأدعس|أكمه|الأكمه|أدجن|الأدجن|أدله|الأدله|أغلس|الأغلس|أحمس|الأحمس|أسحف|الأسحف|أدبس|الأدبس|أغدر|الأغدر|أغين|الأغين|أكحب|الأكحب|أطلس|الأطلس|أليل|الأليل)$/.test(a)) // R23R163 أغين/أكحب; R23R162 أحمس/أسحف/أدبس/أغدر
          h24 = hh === 12 ? 12 : hh + 12;
        else if (/^(pm|p\.m\.|م|مساءا|مساء|مساءً|ليلا|ليلاً|بالليل|عصرا|عصراً|مغربا|مغرباً|في المساء|abends|nachmittags|evening|in the evening|am abend|late evening|afternoon|in the afternoon|early evening|late afternoon|dusk|sunset|العشاء|twilight|nightfall|sundown|early afternoon|وقت المغرب|spätabends|المساء|وقت المساء|وقت العصر|وقت العشاء|mid afternoon|spätnachmittags|قبل العصر|بعد المغرب|بعد العشاء|قبل العشاء|mid evening|am frühen abend|قبل النوم|bedtime|vor dem schlafen|بعد العشا|قبل العشا|after dinner|before dinner|vor dem abendessen|nach dem abendessen|after sunset|vor sonnenuntergang|nach sonnenuntergang|بعد الغدا|after lunch|nach dem mittagessen|after supper|before supper|vor dem abendbrot|nach dem abendbrot|بعد الشاي|قبل الشاي|after tea|before tea|nach dem tee|vor dem tee|بعد الإفطار|قبل الإفطار|وقت الإفطار|after iftar|before iftar|am nachmittag|عند المغرب|عند العصر|عند العشاء|عند العشا|وقت العشا|before bed|at dusk|عند الغروب|وقت الغروب|قبل الغروب|بعد الغروب|before sunset|am späten nachmittag|am frühen nachmittag|at bedtime|at sunset|bei sonnenuntergang|zum sonnenuntergang|at nightfall|at twilight|bei dämmerung|at evening|bei nacht|bei einbruch der nacht|bei nachteinbruch|at sundown|عند غروب الشمس|مع الغروب|مع غروب الشمس|عند حلول الليل|مع حلول الليل|عند حلول الظلام|مع حلول الظلام|عند حلول المساء|مع حلول المساء|عند حلول المغرب|مع حلول المغرب|عند حلول العشاء|مع حلول العشاء|عند حلول العصر|مع حلول العصر|عند حلول الليلة|مع حلول الليلة|عند حلول العتمة|مع حلول العتمة|عند حلول الغروب|مع حلول الغروب|عند حلول الشفق|مع حلول الشفق|عند حلول الأصيل|مع حلول الأصيل|حلول الأصيل|وقت حلول الأصيل|عند حلول أصيل|مع حلول أصيل|في حلول الأصيل|في الأصيل|عند الأصيل|وقت الأصيل|الأصيل|أصيل|عند حلول الغسق|مع حلول الغسق|حلول الغسق|وقت حلول الغسق|عند حلول غسق|مع حلول غسق|في حلول الغسق|في الغسق|عند الغسق|وقت الغسق|الغسق|غسق|حلول العتمة|وقت حلول العتمة|عند حلول عتمة|مع حلول عتمة|في حلول العتمة|في العتمة|عند العتمة|وقت العتمة|العتمة|عتمة|حلول الظلام|وقت حلول الظلام|عند حلول ظلام|مع حلول ظلام|في حلول الظلام|في الظلام|عند الظلام|وقت الظلام|الظلام|ظلام|حلول الشفق|وقت حلول الشفق|عند حلول شفق|مع حلول شفق|في حلول الشفق|في الشفق|عند الشفق|وقت الشفق|الشفق|شفق|عند حلول العشية|مع حلول العشية|حلول العشية|وقت حلول العشية|عند حلول عشية|مع حلول عشية|في حلول العشية|في العشية|عند العشية|وقت العشية|العشية|عشية|عند حلول الظلمة|مع حلول الظلمة|حلول الظلمة|وقت حلول الظلمة|عند حلول ظلمة|مع حلول ظلمة|في حلول الظلمة|في الظلمة|عند الظلمة|وقت الظلمة|الظلمة|ظلمة|عند حلول الدجى|مع حلول الدجى|حلول الدجى|وقت حلول الدجى|عند حلول دجى|مع حلول دجى|في حلول الدجى|في الدجى|عند الدجى|وقت الدجى|الدجى|دجى|عند حلول الديجور|مع حلول الديجور|حلول الديجور|وقت حلول الديجور|عند حلول ديجور|مع حلول ديجور|في حلول الديجور|في الديجور|عند الديجور|وقت الديجور|الديجور|ديجور|عند حلول الحندس|مع حلول الحندس|حلول الحندس|وقت حلول الحندس|عند حلول حندس|مع حلول حندس|في حلول الحندس|في الحندس|عند الحندس|وقت الحندس|الحندس|حندس|عند حلول السدفة|مع حلول السدفة|حلول السدفة|وقت حلول السدفة|عند حلول سدفة|مع حلول سدفة|في حلول السدفة|في السدفة|عند السدفة|وقت السدفة|السدفة|سدفة|عند حلول الغيهب|مع حلول الغيهب|حلول الغيهب|وقت حلول الغيهب|عند حلول غيهب|مع حلول غيهب|في حلول الغيهب|في الغيهب|عند الغيهب|وقت الغيهب|الغيهب|غيهب|عند حلول الدجن|مع حلول الدجن|حلول الدجن|وقت حلول الدجن|عند حلول دجن|مع حلول دجن|في حلول الدجن|في الدجن|عند الدجن|وقت الدجن|الدجن|دجن|عند حلول الحلكة|مع حلول الحلكة|حلول الحلكة|وقت حلول الحلكة|عند حلول حلكة|مع حلول حلكة|في حلول الحلكة|في الحلكة|عند الحلكة|وقت الحلكة|الحلكة|حلكة|عند حلول الغيهبان|مع حلول الغيهبان|حلول الغيهبان|وقت حلول الغيهبان|عند حلول غيهبان|مع حلول غيهبان|في حلول الغيهبان|في الغيهبان|عند الغيهبان|وقت الغيهبان|الغيهبان|غيهبان|عند حلول الطخياء|مع حلول الطخياء|حلول الطخياء|وقت حلول الطخياء|عند حلول طخياء|مع حلول طخياء|في حلول الطخياء|في الطخياء|عند الطخياء|وقت الطخياء|الطخياء|طخياء|عند حلول العسعس|مع حلول العسعس|حلول العسعس|وقت حلول العسعس|عند حلول عسعس|مع حلول عسعس|في حلول العسعس|في العسعس|عند العسعس|وقت العسعس|العسعس|عسعس|عند حلول الحلك|مع حلول الحلك|حلول الحلك|وقت حلول الحلك|عند حلول حلك|مع حلول حلك|في حلول الحلك|في الحلك|عند الحلك|وقت الحلك|الحلك|حلك|عند حلول القتام|مع حلول القتام|حلول القتام|وقت حلول القتام|عند حلول قتام|مع حلول قتام|في حلول القتام|في القتام|عند القتام|وقت القتام|القتام|قتام|عند حلول الغلس|مع حلول الغلس|حلول الغلس|وقت حلول الغلس|عند حلول غلس|مع حلول غلس|في حلول الغلس|في الغلس|عند الغلس|وقت الغلس|الغلس|غلس|عند حلول الدجنة|مع حلول الدجنة|حلول الدجنة|وقت حلول الدجنة|عند حلول دجنة|مع حلول دجنة|في حلول الدجنة|في الدجنة|عند الدجنة|وقت الدجنة|الدجنة|دجنة|عند حلول الغطش|مع حلول الغطش|حلول الغطش|وقت حلول الغطش|عند حلول غطش|مع حلول غطش|في حلول الغطش|في الغطش|عند الغطش|وقت الغطش|الغطش|غطش|عند حلول الدامس|مع حلول الدامس|حلول الدامس|وقت حلول الدامس|عند حلول دامس|مع حلول دامس|في حلول الدامس|في الدامس|عند الدامس|وقت الدامس|الدامس|دامس|عند حلول السحم|مع حلول السحم|حلول السحم|وقت حلول السحم|عند حلول سحم|مع حلول سحم|حلول سحم|وقت حلول سحم|في حلول سحم|في سحم|عند سحم|وقت سحم|في حلول السحم|في السحم|عند السحم|وقت السحم|السحم|سحم|عند حلول الظلماء|مع حلول الظلماء|حلول الظلماء|وقت حلول الظلماء|عند حلول ظلماء|مع حلول ظلماء|في حلول الظلماء|في الظلماء|عند الظلماء|وقت الظلماء|الظلماء|ظلماء|عند حلول الدهماء|مع حلول الدهماء|حلول الدهماء|وقت حلول الدهماء|عند حلول دهماء|مع حلول دهماء|في حلول الدهماء|في الدهماء|عند الدهماء|وقت الدهماء|الدهماء|دهماء|عند حلول الغتمة|مع حلول الغتمة|حلول الغتمة|وقت حلول الغتمة|عند حلول غتمة|مع حلول غتمة|في حلول الغتمة|في الغتمة|عند الغتمة|وقت الغتمة|الغتمة|غتمة|عند حلول البهيم|مع حلول البهيم|حلول البهيم|وقت حلول البهيم|عند حلول بهيم|مع حلول بهيم|في حلول البهيم|في البهيم|عند البهيم|وقت البهيم|البهيم|بهيم|عند حلول الحالك|مع حلول الحالك|حلول الحالك|وقت حلول الحالك|عند حلول حالك|مع حلول حالك|في حلول الحالك|في الحالك|عند الحالك|وقت الحالك|الحالك|حالك|عند حلول الغاسق|مع حلول الغاسق|حلول الغاسق|وقت حلول الغاسق|عند حلول غاسق|مع حلول غاسق|في حلول الغاسق|في الغاسق|عند الغاسق|وقت الغاسق|الغاسق|غاسق|عند حلول المدلهم|مع حلول المدلهم|حلول المدلهم|وقت حلول المدلهم|عند حلول مدلهم|مع حلول مدلهم|في حلول المدلهم|في المدلهم|عند المدلهم|وقت المدلهم|المدلهم|مدلهم|عند حلول المعتم|مع حلول المعتم|حلول المعتم|وقت حلول المعتم|عند حلول معتم|مع حلول معتم|في حلول المعتم|في المعتم|عند المعتم|وقت المعتم|المعتم|معتم|عند حلول المظلم|مع حلول المظلم|حلول المظلم|وقت حلول المظلم|عند حلول مظلم|مع حلول مظلم|في حلول المظلم|في المظلم|عند المظلم|وقت المظلم|المظلم|مظلم|عند حلول الداجي|مع حلول الداجي|حلول الداجي|وقت حلول الداجي|عند حلول داجي|مع حلول داجي|في حلول الداجي|في الداجي|عند الداجي|وقت الداجي|الداجي|داجي|عند حلول الأدجن|مع حلول الأدجن|حلول الأدجن|وقت حلول الأدجن|عند حلول أدجن|مع حلول أدجن|في حلول الأدجن|في الأدجن|عند الأدجن|وقت الأدجن|الأدجن|أدجن|عند حلول الأدهم|مع حلول الأدهم|حلول الأدهم|وقت حلول الأدهم|عند حلول أدهم|مع حلول أدهم|في حلول الأدهم|في الأدهم|عند الأدهم|وقت الأدهم|الأدهم|حلول أدهم|وقت حلول أدهم|في حلول أدهم|في أدهم|عند أدهم|وقت أدهم|أدهم|عند حلول دهم|مع حلول دهم|حلول دهم|وقت حلول دهم|في حلول دهم|في دهم|عند دهم|وقت دهم|دهم|عند حلول الأحلك|مع حلول الأحلك|حلول الأحلك|وقت حلول الأحلك|عند حلول أحلك|مع حلول أحلك|في حلول الأحلك|في الأحلك|عند الأحلك|وقت الأحلك|الأحلك|حلول أحلك|وقت حلول أحلك|في حلول أحلك|في أحلك|عند أحلك|وقت أحلك|أحلك|عند حلول الأدعج|مع حلول الأدعج|حلول الأدعج|وقت حلول الأدعج|عند حلول أدعج|مع حلول أدعج|في حلول الأدعج|في الأدعج|عند الأدعج|وقت الأدعج|الأدعج|حلول أدعج|وقت حلول أدعج|في حلول أدعج|في أدعج|عند أدعج|وقت أدعج|أدعج|عند حلول أغتم|مع حلول أغتم|حلول أغتم|وقت حلول أغتم|في حلول أغتم|في أغتم|عند أغتم|وقت أغتم|أغتم|عند حلول الأغتم|مع حلول الأغتم|حلول الأغتم|وقت حلول الأغتم|في حلول الأغتم|في الأغتم|عند الأغتم|وقت الأغتم|الأغتم|عند حلول أحوم|مع حلول أحوم|حلول أحوم|وقت حلول أحوم|في حلول أحوم|في أحوم|عند أحوم|وقت أحوم|أحوم|عند حلول الأحوم|مع حلول الأحوم|حلول الأحوم|وقت حلول الأحوم|في حلول الأحوم|في الأحوم|عند الأحوم|وقت الأحوم|الأحوم|عند حلول أسدف|مع حلول أسدف|حلول أسدف|وقت حلول أسدف|في حلول أسدف|في أسدف|عند أسدف|وقت أسدف|أسدف|عند حلول الأسدف|مع حلول الأسدف|حلول الأسدف|وقت حلول الأسدف|في حلول الأسدف|في الأسدف|عند الأسدف|وقت الأسدف|الأسدف|عند حلول أجون|مع حلول أجون|حلول أجون|وقت حلول أجون|في حلول أجون|في أجون|عند أجون|وقت أجون|أجون|عند حلول الأجون|مع حلول الأجون|حلول الأجون|وقت حلول الأجون|في حلول الأجون|في الأجون|عند الأجون|وقت الأجون|الأجون|عند حلول أكلف|مع حلول أكلف|حلول أكلف|وقت حلول أكلف|في حلول أكلف|في أكلف|عند أكلف|وقت أكلف|أكلف|عند حلول الأكلف|مع حلول الأكلف|حلول الأكلف|وقت حلول الأكلف|في حلول الأكلف|في الأكلف|عند الأكلف|وقت الأكلف|الأكلف|عند حلول أدلم|مع حلول أدلم|حلول أدلم|وقت حلول أدلم|في حلول أدلم|في أدلم|عند أدلم|وقت أدلم|أدلم|عند حلول الأدلم|مع حلول الأدلم|حلول الأدلم|وقت حلول الأدلم|في حلول الأدلم|في الأدلم|عند الأدلم|وقت الأدلم|الأدلم|عند حلول الأغبس|مع حلول الأغبس|حلول الأغبس|وقت حلول الأغبس|عند حلول أغبس|مع حلول أغبس|في حلول الأغبس|في الأغبس|عند الأغبس|وقت الأغبس|الأغبس|أغبس|عند حلول الأظلم|مع حلول الأظلم|حلول الأظلم|وقت حلول الأظلم|عند حلول أظلم|مع حلول أظلم|في حلول الأظلم|في الأظلم|عند الأظلم|وقت الأظلم|الأظلم|حلول أظلم|وقت حلول أظلم|في حلول أظلم|في أظلم|عند أظلم|وقت أظلم|أظلم|عند حلول الأسحم|مع حلول الأسحم|حلول الأسحم|وقت حلول الأسحم|عند حلول أسحم|مع حلول أسحم|حلول أسحم|وقت حلول أسحم|في حلول أسحم|في أسحم|عند أسحم|وقت أسحم|في حلول الأسحم|في الأسحم|عند الأسحم|وقت الأسحم|الأسحم|أسحم|عند حلول الأقتم|مع حلول الأقتم|حلول الأقتم|وقت حلول الأقتم|عند حلول أقتم|مع حلول أقتم|في حلول الأقتم|في الأقتم|عند الأقتم|وقت الأقتم|حلول أقتم|وقت حلول أقتم|في حلول أقتم|في أقتم|عند أقتم|وقت أقتم|الأقتم|أقتم|عند حلول الأدكن|مع حلول الأدكن|حلول الأدكن|وقت حلول الأدكن|عند حلول أدكن|مع حلول أدكن|في حلول الأدكن|في الأدكن|عند الأدكن|وقت الأدكن|الأدكن|أدكن|عند حلول الأفحم|مع حلول الأفحم|حلول الأفحم|وقت حلول الأفحم|عند حلول أفحم|مع حلول أفحم|في حلول الأفحم|في الأفحم|عند الأفحم|وقت الأفحم|الأفحم|أفحم|عند حلول الأسفع|مع حلول الأسفع|حلول الأسفع|وقت حلول الأسفع|عند حلول أسفع|مع حلول أسفع|في حلول الأسفع|في الأسفع|عند الأسفع|وقت الأسفع|الأسفع|أسفع|عند حلول الأسود|مع حلول الأسود|حلول الأسود|وقت حلول الأسود|عند حلول أسود|مع حلول أسود|في حلول الأسود|في الأسود|عند الأسود|وقت الأسود|الأسود|حلول أسود|وقت حلول أسود|في حلول أسود|في أسود|عند أسود|وقت أسود|أسود|عند حلول الأكحل|مع حلول الأكحل|حلول الأكحل|وقت حلول الأكحل|عند حلول أكحل|مع حلول أكحل|في حلول الأكحل|في الأكحل|عند الأكحل|وقت الأكحل|الأكحل|أكحل|عند حلول الأجون|مع حلول الأجون|حلول الأجون|وقت حلول الأجون|عند حلول جون|مع حلول جون|في حلول الأجون|في الأجون|عند الأجون|وقت الأجون|الأجون|جون|عند حلول الأكلف|مع حلول الأكلف|حلول الأكلف|وقت حلول الأكلف|عند حلول كلف|مع حلول كلف|في حلول الأكلف|في الأكلف|عند الأكلف|وقت الأكلف|عند حلول الأدلم|مع حلول الأدلم|حلول الأدلم|وقت حلول الأدلم|عند حلول دلم|مع حلول دلم|في حلول الأدلم|في الأدلم|عند الأدلم|وقت الأدلم|الأدلم|دلم|عند حلول الأغبش|مع حلول الأغبش|حلول الأغبش|وقت حلول الأغبش|عند حلول غبش|مع حلول غبش|في حلول الأغبش|في الأغبش|عند الأغبش|وقت الأغبش|الأغبش|غبش|عند حلول الأدبس|مع حلول الأدبس|حلول الأدبس|وقت حلول الأدبس|عند حلول دبس|مع حلول دبس|في حلول الأدبس|في الأدبس|عند الأدبس|وقت الأدبس|الأدبس|دبس|عند حلول الأطخم|مع حلول الأطخم|حلول الأطخم|وقت حلول الأطخم|عند حلول طخم|مع حلول طخم|في حلول الأطخم|في الأطخم|عند الأطخم|وقت الأطخم|الأطخم|طخم|عند حلول الأعتم|مع حلول الأعتم|حلول الأعتم|وقت حلول الأعتم|عند حلول عتم|مع حلول عتم|في حلول الأعتم|في الأعتم|عند الأعتم|وقت الأعتم|الأعتم|عتم|حلول أعتم|وقت حلول أعتم|عند حلول أعتم|مع حلول أعتم|في حلول أعتم|في أعتم|عند أعتم|وقت أعتم|أعتم|عند حلول الأغدر|مع حلول الأغدر|حلول الأغدر|وقت حلول الأغدر|عند حلول غدر|مع حلول غدر|في حلول الأغدر|في الأغدر|عند الأغدر|وقت الأغدر|الأغدر|غدر|عند حلول الأغتم|مع حلول الأغتم|عند حلول الأعكر|مع حلول الأعكر|حلول الأغتم|وقت حلول الأغتم|عند حلول غتم|مع حلول غتم|في حلول الأغتم|في الأغتم|عند الأغتم|وقت الأغتم|الأغتم|غتم|حلول الأعكر|وقت حلول الأعكر|عند حلول عكر|مع حلول عكر|في حلول الأعكر|في الأعكر|عند الأعكر|وقت الأعكر|الأعكر|عكر|عند حلول الأكدر|مع حلول الأكدر|عند حلول الأدمس|مع حلول الأدمس|حلول الأكدر|وقت حلول الأكدر|عند حلول كدر|مع حلول كدر|حلول أكدر|وقت حلول أكدر|عند حلول أكدر|مع حلول أكدر|في حلول أكدر|في أكدر|عند أكدر|وقت أكدر|في حلول الأكدر|في الأكدر|عند الأكدر|وقت الأكدر|الأكدر|أكدر|كدر|حلول الأكهب|وقت حلول الأكهب|عند حلول الأكهب|مع حلول الأكهب|في حلول الأكهب|في الأكهب|عند الأكهب|وقت الأكهب|حلول أكهب|وقت حلول أكهب|عند حلول أكهب|مع حلول أكهب|في حلول أكهب|في أكهب|عند أكهب|وقت أكهب|الأكهب|أكهب|حلول الأربد|وقت حلول الأربد|عند حلول الأربد|مع حلول الأربد|في حلول الأربد|في الأربد|عند الأربد|وقت الأربد|حلول أربد|وقت حلول أربد|عند حلول أربد|مع حلول أربد|في حلول أربد|في أربد|عند أربد|وقت أربد|الأربد|أربد|حلول الأرمد|وقت حلول الأرمد|عند حلول الأرمد|مع حلول الأرمد|في حلول الأرمد|في الأرمد|عند الأرمد|وقت الأرمد|حلول أرمد|وقت حلول أرمد|عند حلول أرمد|مع حلول أرمد|في حلول أرمد|في أرمد|عند أرمد|وقت أرمد|الأرمد|أرمد|حلول الأرعد|وقت حلول الأرعد|عند حلول الأرعد|مع حلول الأرعد|في حلول الأرعد|في الأرعد|عند الأرعد|وقت الأرعد|حلول أرعد|وقت حلول أرعد|عند حلول أرعد|مع حلول أرعد|في حلول أرعد|في أرعد|عند أرعد|وقت أرعد|الأرعد|أرعد|حلول الأبرق|وقت حلول الأبرق|عند حلول الأبرق|مع حلول الأبرق|في حلول الأبرق|في الأبرق|عند الأبرق|وقت الأبرق|حلول أبرق|وقت حلول أبرق|عند حلول أبرق|مع حلول أبرق|في حلول أبرق|في أبرق|عند أبرق|وقت أبرق|الأبرق|أبرق|حلول الأبلق|وقت حلول الأبلق|عند حلول الأبلق|مع حلول الأبلق|في حلول الأبلق|في الأبلق|عند الأبلق|وقت الأبلق|الأبلق|حلول أبلق|وقت حلول أبلق|عند حلول أبلق|مع حلول أبلق|في حلول أبلق|في أبلق|عند أبلق|وقت أبلق|أبلق|حلول الأرقش|وقت حلول الأرقش|عند حلول الأرقش|مع حلول الأرقش|في حلول الأرقش|في الأرقش|عند الأرقش|وقت الأرقش|الأرقش|حلول أرقش|وقت حلول أرقش|عند حلول أرقش|مع حلول أرقش|في حلول أرقش|في أرقش|عند أرقش|وقت أرقش|أرقش|حلول الأرقط|وقت حلول الأرقط|عند حلول الأرقط|مع حلول الأرقط|في حلول الأرقط|في الأرقط|عند الأرقط|وقت الأرقط|الأرقط|حلول أرقط|وقت حلول أرقط|عند حلول أرقط|مع حلول أرقط|في حلول أرقط|في أرقط|عند أرقط|وقت أرقط|أرقط|حلول الأدمس|وقت حلول الأدمس|عند حلول دمس|مع حلول دمس|في حلول الأدمس|في الأدمس|عند الأدمس|وقت الأدمس|الأدمس|دمس|عند حلول الأدهس|مع حلول الأدهس|عند حلول الأدكن|مع حلول الأدكن|حلول الأدهس|وقت حلول الأدهس|عند حلول دهس|مع حلول دهس|في حلول الأدهس|في الأدهس|عند الأدهس|وقت الأدهس|الأدهس|دهس|حلول الأدكن|وقت حلول الأدكن|عند حلول دكن|مع حلول دكن|في حلول الأدكن|في الأدكن|عند الأدكن|وقت الأدكن|الأدكن|دكن|عند حلول الأكمه|مع حلول الأكمه|عند حلول الأغشى|مع حلول الأغشى|حلول الأكمه|وقت حلول الأكمه|عند حلول كمه|مع حلول كمه|في حلول الأكمه|في الأكمه|عند الأكمه|وقت الأكمه|الأكمه|كمه|حلول الأغشى|وقت حلول الأغشى|عند حلول غشى|مع حلول غشى|في حلول الأغشى|في الأغشى|عند الأغشى|وقت الأغشى|الأغشى|غشى|عند حلول الأعشى|مع حلول الأعشى|حلول الأعشى|وقت حلول الأعشى|عند حلول عشى|مع حلول عشى|في حلول الأعشى|في الأعشى|عند الأعشى|وقت الأعشى|الأعشى|عشى|عند حلول الأحوى|مع حلول الأحوى|حلول الأحوى|وقت حلول الأحوى|عند حلول حوى|مع حلول حوى|في حلول الأحوى|في الأحوى|عند الأحوى|وقت الأحوى|الأحوى|حوى|عند حلول الأغبر|مع حلول الأغبر|حلول الأغبر|وقت حلول الأغبر|عند حلول غبر|مع حلول غبر|في حلول الأغبر|في الأغبر|عند الأغبر|وقت الأغبر|الأغبر|غبر|الأكلف|كلف|الأسحم|أسحم|الأكدر|أكدر|الأكهب|أكهب|الأربد|أربد|حلول أكحل|وقت حلول أكحل|في حلول أكحل|في أكحل|عند أكحل|وقت أكحل|حلول أغبر|وقت حلول أغبر|عند حلول أغبر|مع حلول أغبر|في حلول أغبر|في أغبر|عند أغبر|وقت أغبر|أغبر|حلول أدكن|وقت حلول أدكن|في حلول أدكن|في أدكن|عند أدكن|وقت أدكن|عند حلول الأطحل|مع حلول الأطحل|حلول الأطحل|وقت حلول الأطحل|في حلول الأطحل|في الأطحل|عند الأطحل|وقت الأطحل|الأطحل|حلول أطحل|وقت حلول أطحل|عند حلول أطحل|مع حلول أطحل|في حلول أطحل|في أطحل|عند أطحل|وقت أطحل|أطحل|حلول أدغم|وقت حلول أدغم|عند حلول أدغم|مع حلول أدغم|في حلول أدغم|في أدغم|عند أدغم|وقت أدغم|أدغم|حلول الأدغم|وقت حلول الأدغم|عند حلول الأدغم|مع حلول الأدغم|في حلول الأدغم|في الأدغم|عند الأدغم|وقت الأدغم|الأدغم|حلول أكمت|وقت حلول أكمت|عند حلول أكمت|مع حلول أكمت|في حلول أكمت|في أكمت|عند أكمت|وقت أكمت|أكمت|حلول الأكمت|وقت حلول الأكمت|عند حلول الأكمت|مع حلول الأكمت|في حلول الأكمت|في الأكمت|عند الأكمت|وقت الأكمت|الأكمت|حلول أصحر|وقت حلول أصحر|عند حلول أصحر|مع حلول أصحر|في حلول أصحر|في أصحر|عند أصحر|وقت أصحر|أصحر|حلول الأصحر|وقت حلول الأصحر|عند حلول الأصحر|مع حلول الأصحر|في حلول الأصحر|في الأصحر|عند الأصحر|وقت الأصحر|الأصحر|حلول أغبش|وقت حلول أغبش|عند حلول أغبش|مع حلول أغبش|في حلول أغبش|في أغبش|عند أغبش|وقت أغبش|أغبش|حلول الأغبش|وقت حلول الأغبش|عند حلول الأغبش|مع حلول الأغبش|في حلول الأغبش|في الأغبش|عند الأغبش|وقت الأغبش|الأغبش|حلول أغبس|وقت حلول أغبس|في حلول أغبس|في أغبس|عند أغبس|وقت أغبس|حلول أفحم|وقت حلول أفحم|في حلول أفحم|في أفحم|عند أفحم|وقت أفحم|حلول أسفع|وقت حلول أسفع|في حلول أسفع|في أسفع|عند أسفع|وقت أسفع)$/.test(a)) // R23R133 حلول/وقت/في/عند دهم fell back (PM; الأدهم/أدهم held) // R23R132 حلول/وقت/في/عند الأغبر/غبر fell back (PM; الأحوى held) // R23R131 حلول/وقت/في/عند الأحوى/حوى fell back (PM; الأكلف held) // R23R127 عند/مع/حلول/وقت حلول الأكدر/الأدمس and kin fell back (PM, عند حلول الأغتم held) // R23R121 عند/مع/حلول/وقت حلول الأسود/الأكحل and kin PM (عند حلول الأفحم held) // R23R120 عند/مع/حلول/وقت حلول الأفحم/الأسفع and kin PM (عند حلول الأقتم held) // R23R113 عند/مع/حلول/وقت حلول الغاسق/المدلهم and kin PM (عند حلول البهيم held) // R23R112 عند/مع/حلول/وقت حلول البهيم/الحالك and kin PM (عند حلول الدهماء held) // R23R111 عند/مع/حلول/وقت حلول الدهماء/الغتمة, عند/مع حلول دهماء/غتمة, في حلول الدهماء/الغتمة, في/عند/وقت الدهماء/الغتمة, bare الدهماء/دهماء/الغتمة/غتمة PM (عند حلول السحم held) // R23R110 عند/مع/حلول/وقت حلول السحم/الظلماء, عند/مع حلول سحم/ظلماء, في حلول السحم/الظلماء, في/عند/وقت السحم/الظلماء, bare السحم/سحم/الظلماء/ظلماء PM (عند حلول الغطش held) // R23R107 عند/مع/حلول/وقت حلول الحلك/القتام, عند/مع حلول حلك/قتام, في حلول الحلك/القتام, في/عند/وقت الحلك/القتام, bare الحلك/حلك/القتام/قتام PM (عند حلول الطخياء held) // R23R106 عند/مع/حلول/وقت حلول الطخياء/العسعس, عند/مع حلول طخياء/عسعس, في حلول الطخياء/العسعس, في/عند/وقت الطخياء/العسعس, bare الطخياء/طخياء/العسعس/عسعس PM (عند حلول الحلكة held) // R23R105 عند/مع/حلول/وقت حلول الحلكة/الغيهبان, عند/مع حلول حلكة/غيهبان, في حلول الحلكة/الغيهبان, في/عند/وقت الحلكة/الغيهبان, bare الحلكة/حلكة/الغيهبان/غيهبان PM (عند حلول الغيهب held) // R23R104 عند/مع/حلول/وقت حلول الغيهب/الدجن, عند/مع حلول غيهب/دجن, في حلول الغيهب/الدجن, في/عند/وقت الغيهب/الدجن, bare الغيهب/غيهب/الدجن/دجن PM (عند حلول السدفة held) // R23R94 عند/مع/حلول/وقت حلول الغسق, عند/مع حلول غسق, في حلول الغسق, في/عند/وقت الغسق, bare الغسق/غسق PM (عند حلول الأصيل held) // R23R93 عند/مع/حلول/وقت حلول الأصيل, عند/مع حلول أصيل, في حلول الأصيل, في/عند/وقت الأصيل, bare الأصيل/أصيل PM (عند حلول العصر held) // R23R86 عند/مع حلول الليلة/العتمة PM (عند/مع حلول الليل held) // R23R84 عند/مع حلول العصر PM // R23R80 عند/مع حلول المغرب, عند/مع بزوغ الصباح fell back // R23R79 عند/مع حلول المساء fell back // R23R78 عند/مع حلول الليل/الظلام fell back // R23R76 at nightfall/twilight, bei Dämmerung/Nacht/Einbruch der Nacht/Nachteinbruch, at evening fell back // R23R75 at bedtime/at sunset/bei/zum Sonnenuntergang fell back // R23R74 عند العصر/العشاء/العشا, before bed, at dusk, الغروب, before sunset, am späten/frühen Nachmittag fell back // R23R72 lunch/supper/abendbrot PM // R23R71 بعد/قبل العشا/after/before dinner/vor/nach dem Abendessen/after sunset/vor/nach Sonnenuntergang fell back // R23R70 am frühen Abend/قبل النوم/bedtime/vor dem Schlafen fell back // R23R69 mid evening fell back; R23R68 قبل العصر/بعد المغرب/بعد/قبل العشاء fell back; R23R67 المساء/وقت العصر/العشاء/mid afternoon/spätnachmittags fell back; R23R66 twilight/nightfall/sundown/early afternoon/وقت المغرب/spätabends fell back; R23R65 early evening/late afternoon/dusk/sunset/العشاء fell back; R23R64 late evening/afternoon fell back; R23R63 evening/am Abend
          h24 = hh === 12 ? 12 : hh + 12;
        else h24 = hh === 12 ? 0 : hh;
      }
      return `${y}-${mo.padStart(2, '0')}-${dd.padStart(2, '0')}T${String(h24).padStart(2, '0')}:${mi}${ss ? `:${ss}` : ''}`;
    };
    t = t.replace(/^(\d{4})[/._-](\d{1,2})[/._-](\d{1,2})\s+-\s+(\d{1,2}):(\d{2})(?::(\d{2}))?$/,
        (m, y, mo, dd, h, mi, ss) => r62(y, mo, dd, h, mi, ss, undefined) || m)
      .replace(/^(\d{1,2})[/._-](\d{1,2})[/._-](\d{4})\s+-\s+(\d{1,2}):(\d{2})(?::(\d{2}))?$/,
        (m, dd, mo, y, h, mi, ss) => r62(y, mo, dd, h, mi, ss, undefined) || m)
      .replace(/^(\d{4})[/._-](\d{1,2})[/._-](\d{1,2})[T _-](?:في\s+)?الساعة\s+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(صباحا|صباحاً|مساءا|مساء|مساءً|ليلا|ليلاً|بالليل|ظهرا|ظهراً|الظهر|عصرا|عصراً|مغربا|مغرباً|ص|م))?$/,
        (m, y, mo, dd, h, mi, ss, ap) => r62(y, mo, dd, h, mi, ss, ap) || m)
      .replace(/^(\d{1,2})[/._-](\d{1,2})[/._-](\d{4})[T _-](?:في\s+)?الساعة\s+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(صباحا|صباحاً|مساءا|مساء|مساءً|ليلا|ليلاً|بالليل|ظهرا|ظهراً|الظهر|عصرا|عصراً|مغربا|مغرباً|ص|م))?$/,
        (m, dd, mo, y, h, mi, ss, ap) => r62(y, mo, dd, h, mi, ss, ap) || m)
      .replace(/^(\d{4})[/._-](\d{1,2})[/._-](\d{1,2})[T _-](\d{1,2}):(\d{2})\s+(في المساء|في الصباح|في الليل)$/,
        (m, y, mo, dd, h, mi, ap) => r62(y, mo, dd, h, mi, undefined, ap) || m)
      .replace(/^(\d{1,2})[/._-](\d{1,2})[/._-](\d{4})[T _-](\d{1,2}):(\d{2})\s+(في المساء|في الصباح|في الليل)$/,
        (m, dd, mo, y, h, mi, ap) => r62(y, mo, dd, h, mi, undefined, ap) || m)
      .replace(/^(\d{4})[/._-](\d{1,2})[/._-](\d{1,2})[T _,،]+um\s+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(uhr|abends|morgens|vormittags|nachmittags|mittags|nachts))?$/i,
        (m, y, mo, dd, h, mi, ss, ap) => r62(y, mo, dd, h, mi, ss, ap) || m)
      .replace(/^(\d{1,2})[/._-](\d{1,2})[/._-](\d{4})[T _,،]+um\s+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(uhr|abends|morgens|vormittags|nachmittags|mittags|nachts))?$/i,
        (m, dd, mo, y, h, mi, ss, ap) => r62(y, mo, dd, h, mi, ss, ap) || m)
      .replace(/^(\d{1,2})[/._-](\d{1,2})[/._-](\d{4})[T _-](\d{1,2}):(\d{2})\s*(abends|morgens|vormittags|nachmittags|mittags|nachts)$/i,
        (m, dd, mo, y, h, mi, ap) => r62(y, mo, dd, h, mi, undefined, ap) || m);
    // R23R63: an en/em dash, pipe, brackets or parentheses
    // before the time (2025-12-21 – 22:30 / | 22:30 /
    // [22:30] / (22:30) read midnight) and English/German
    // day-parts evening/in the evening/at night/morning/
    // in the morning/früh/frühmorgens/am Abend/am Morgen/
    // in der Nacht fell back / read wrong.
    t = t.replace(/^(\d{4})[/._-](\d{1,2})[/._-](\d{1,2})\s*(?:[–—|]|\[|\()\s*(\d{1,2}):(\d{2})(?::(\d{2}))?\s*[\])]?$/,
        (m, y, mo, dd, h, mi, ss) => r62(y, mo, dd, h, mi, ss, undefined) || m)
      .replace(/^(\d{1,2})[/._-](\d{1,2})[/._-](\d{4})\s*(?:[–—|]|\[|\()\s*(\d{1,2}):(\d{2})(?::(\d{2}))?\s*[\])]?$/,
        (m, dd, mo, y, h, mi, ss) => r62(y, mo, dd, h, mi, ss, undefined) || m)
      .replace(/^(\d{4})[/._-](\d{1,2})[/._-](\d{1,2})[T _-](\d{1,2}):(\d{2})(?::(\d{2}))?\s+(evening|in the evening|at night|morning|in the morning|früh|frühmorgens|am abend|am morgen|in der nacht)$/i,
        (m, y, mo, dd, h, mi, ss, ap) => r62(y, mo, dd, h, mi, ss, ap) || m)
      .replace(/^(\d{1,2})[/._-](\d{1,2})[/._-](\d{4})[T _-](\d{1,2}):(\d{2})(?::(\d{2}))?\s+(evening|in the evening|at night|morning|in the morning|früh|frühmorgens|am abend|am morgen|in der nacht)$/i,
        (m, dd, mo, y, h, mi, ss, ap) => r62(y, mo, dd, h, mi, ss, ap) || m)
      // R23R64: braces/angle/tilde/backslash/semicolon/colon
      // (and DMY @) before the time fell back / read midnight,
      // and night/late-evening/early-/late-morning/afternoon/
      // noon/midnight day-parts fell back.
      .replace(/^(\d{4})[/._-](\d{1,2})[/._-](\d{1,2})\s*(?:[{<~\\;:@_+/^`*#%&=?!$,])\s*(\d{1,2}):(\d{2})(?::(\d{2}))?\s*[}>]?$/, // R23R66 caret/backtick before time fell back; R23R65 underscore/plus/slash before time fell back
        (m, y, mo, dd, h, mi, ss) => r62(y, mo, dd, h, mi, ss, undefined) || m)
      .replace(/^(\d{1,2})[/._-](\d{1,2})[/._-](\d{4})\s*(?:[{<~\\;:@_+/^`*#%&=?!$,])\s*(\d{1,2}):(\d{2})(?::(\d{2}))?\s*[}>]?$/, // R23R66 DMY punctuation before time read midnight; R23R65 DMY underscore/plus/slash read midnight
        (m, dd, mo, y, h, mi, ss) => r62(y, mo, dd, h, mi, ss, undefined) || m)
      .replace(/^(\d{4})[/._-](\d{1,2})[/._-](\d{1,2})[T _-](\d{1,2}):(\d{2})(?::(\d{2}))?\s+(in the afternoon|in the night|late evening|early morning|late morning|afternoon|at noon|midnight|night|noon|early evening|late afternoon|dusk|sunset|العشاء|at midday|midday|dawn|sunrise|الشروق|twilight|nightfall|sundown|late night|early afternoon|وقت المغرب|spätabends|early dawn|before sunrise|at dawn|at sunrise|وقت الفجر|الضحى|before noon|after noon|around noon|near noon|وقت الظهر|منتصف النهار|mittag|المساء|الليل|الصباح|وقت العصر|وقت العشاء|وقت الصباح|وقت المساء|وقت الليل|mid morning|mid afternoon|spätnachmittags|spätmorgens|قبل العصر|بعد المغرب|بعد العشاء|قبل العشاء|mitternachts|قبل الفجر|بعد الفجر|mid evening|early night|before midnight|after midnight|am späten abend|vor mitternacht|nach mitternacht|am frühen morgen|am frühen abend|قبل النوم|bedtime|vor dem schlafen|قبل الشروق|بعد الشروق|after sunrise|vor sonnenaufgang|nach sonnenaufgang|قبل الضهر|بعد الضهر|vor mittag|بعد العشا|قبل العشا|after dinner|before dinner|vor dem abendessen|nach dem abendessen|after dawn|before dawn|vor der dämmerung|nach der dämmerung|after sunset|vor sonnenuntergang|nach sonnenuntergang|بعد الفطار|قبل الفطار|after breakfast|before breakfast|vor dem frühstück|nach dem frühstück|بعد الغدا|قبل الغدا|after lunch|before lunch|vor dem mittagessen|nach dem mittagessen|after supper|before supper|vor dem abendbrot|nach dem abendbrot|at daybreak|bei tagesanbruch|بعد الشاي|قبل الشاي|after tea|before tea|nach dem tee|vor dem tee|بعد السحور|قبل السحور|وقت السحور|بعد الإفطار|قبل الإفطار|وقت الإفطار|after iftar|before iftar|am mittag|am nachmittag|عند الفجر|عند المغرب|عند الظهر|mitternacht|عند العصر|عند العشاء|عند العشا|وقت العشا|before bed|at dusk|عند الغروب|وقت الغروب|قبل الغروب|بعد الغروب|before sunset|am späten nachmittag|am frühen nachmittag|عند الشروق|وقت الشروق|عند الضحى|وقت الضحى|بعد الضحى|قبل الضحى|mid-morning|am späten vormittag|spätvormittags|وقت السحر|عند السحر|at bedtime|at sunset|bei sonnenuntergang|zum sonnenuntergang|في الضحى|bei sonnenaufgang|zum sonnenaufgang|am vormittag|at nightfall|at twilight|bei dämmerung|at evening|bei nacht|bei einbruch der nacht|bei nachteinbruch|bei tagesbeginn|bei morgengrauen|at midnight|um mitternacht|at sunup|daybreak|at first light|first light|at crack of dawn|crack of dawn|عند طلوع الشمس|عند بزوغ الشمس|مع الشروق|مع طلوع الشمس|at morning|at sundown|عند غروب الشمس|مع الغروب|مع غروب الشمس|um mittag|at noontime|noontime|lunchtime|at lunchtime|zur mittagszeit|mittagszeit|وقت الغداء|عند الغداء|عند بزوغ الفجر|مع بزوغ الشمس|مع بزوغ الفجر|عند طلوع الفجر|مع طلوع الفجر|عند بزوغ النهار|مع بزوغ النهار|عند حلول الليل|مع حلول الليل|عند حلول الظلام|مع حلول الظلام|عند طلوع النهار|مع طلوع النهار|عند طلوع الصباح|مع طلوع الصباح|عند حلول المساء|مع حلول المساء|عند بزوغ الصباح|مع بزوغ الصباح|عند حلول المغرب|مع حلول المغرب|عند حلول العشاء|مع حلول العشاء|عند حلول الفجر|مع حلول الفجر|عند حلول الصباح|مع حلول الصباح|عند حلول الصبح|مع حلول الصبح|عند حلول الظهر|مع حلول الظهر|عند حلول النهار|مع حلول النهار|عند حلول العصر|مع حلول العصر|عند حلول الليلة|مع حلول الليلة|عند حلول العتمة|مع حلول العتمة|عند حلول الغروب|مع حلول الغروب|عند حلول الشفق|مع حلول الشفق|الظهيرة|وقت الظهيرة|عند الظهيرة|عند حلول الظهيرة|مع حلول الظهيرة|عند حلول منتصف النهار|مع حلول منتصف النهار|في الظهيرة|في ظهيرة|وقت ظهيرة|عند ظهيرة|ظهيرة|عند حلول منتصف الليل|مع حلول منتصف الليل|عند منتصف الليل|وقت منتصف الليل|حلول منتصف الليل|في منتصف الليل|حلول الفجر|في الفجر|وقت حلول الفجر|عند حلول فجر|مع حلول فجر|في حلول الفجر|فجر|عند حلول الشروق|مع حلول الشروق|حلول الشروق|في الشروق|وقت حلول الشروق|عند حلول شروق|مع حلول شروق|في حلول الشروق|شروق|عند حلول الضحى|مع حلول الضحى|حلول الضحى|وقت حلول الضحى|عند حلول ضحى|مع حلول ضحى|في حلول الضحى|ضحى|عند حلول الأصيل|مع حلول الأصيل|حلول الأصيل|وقت حلول الأصيل|عند حلول أصيل|مع حلول أصيل|في حلول الأصيل|في الأصيل|عند الأصيل|وقت الأصيل|الأصيل|أصيل|عند حلول الغسق|مع حلول الغسق|حلول الغسق|وقت حلول الغسق|عند حلول غسق|مع حلول غسق|في حلول الغسق|في الغسق|عند الغسق|وقت الغسق|الغسق|غسق|حلول العتمة|وقت حلول العتمة|عند حلول عتمة|مع حلول عتمة|في حلول العتمة|في العتمة|عند العتمة|وقت العتمة|العتمة|عتمة|حلول الظلام|وقت حلول الظلام|عند حلول ظلام|مع حلول ظلام|في حلول الظلام|في الظلام|عند الظلام|وقت الظلام|الظلام|ظلام|حلول الشفق|وقت حلول الشفق|عند حلول شفق|مع حلول شفق|في حلول الشفق|في الشفق|عند الشفق|وقت الشفق|الشفق|شفق|عند حلول العشية|مع حلول العشية|حلول العشية|وقت حلول العشية|عند حلول عشية|مع حلول عشية|في حلول العشية|في العشية|عند العشية|وقت العشية|العشية|عشية|عند حلول الظلمة|مع حلول الظلمة|حلول الظلمة|وقت حلول الظلمة|عند حلول ظلمة|مع حلول ظلمة|في حلول الظلمة|في الظلمة|عند الظلمة|وقت الظلمة|الظلمة|ظلمة|عند حلول الدجى|مع حلول الدجى|حلول الدجى|وقت حلول الدجى|عند حلول دجى|مع حلول دجى|في حلول الدجى|في الدجى|عند الدجى|وقت الدجى|الدجى|دجى|عند حلول الديجور|مع حلول الديجور|حلول الديجور|وقت حلول الديجور|عند حلول ديجور|مع حلول ديجور|في حلول الديجور|في الديجور|عند الديجور|وقت الديجور|الديجور|ديجور|عند حلول الحندس|مع حلول الحندس|حلول الحندس|وقت حلول الحندس|عند حلول حندس|مع حلول حندس|في حلول الحندس|في الحندس|عند الحندس|وقت الحندس|الحندس|حندس|عند حلول السدفة|مع حلول السدفة|حلول السدفة|وقت حلول السدفة|عند حلول سدفة|مع حلول سدفة|في حلول السدفة|في السدفة|عند السدفة|وقت السدفة|السدفة|سدفة|عند حلول الغيهب|مع حلول الغيهب|حلول الغيهب|وقت حلول الغيهب|عند حلول غيهب|مع حلول غيهب|في حلول الغيهب|في الغيهب|عند الغيهب|وقت الغيهب|الغيهب|غيهب|عند حلول الدجن|مع حلول الدجن|حلول الدجن|وقت حلول الدجن|عند حلول دجن|مع حلول دجن|في حلول الدجن|في الدجن|عند الدجن|وقت الدجن|الدجن|دجن|عند حلول الحلكة|مع حلول الحلكة|حلول الحلكة|وقت حلول الحلكة|عند حلول حلكة|مع حلول حلكة|في حلول الحلكة|في الحلكة|عند الحلكة|وقت الحلكة|الحلكة|حلكة|عند حلول الغيهبان|مع حلول الغيهبان|حلول الغيهبان|وقت حلول الغيهبان|عند حلول غيهبان|مع حلول غيهبان|في حلول الغيهبان|في الغيهبان|عند الغيهبان|وقت الغيهبان|الغيهبان|غيهبان|عند حلول الطخياء|مع حلول الطخياء|حلول الطخياء|وقت حلول الطخياء|عند حلول طخياء|مع حلول طخياء|في حلول الطخياء|في الطخياء|عند الطخياء|وقت الطخياء|الطخياء|طخياء|عند حلول العسعس|مع حلول العسعس|حلول العسعس|وقت حلول العسعس|عند حلول عسعس|مع حلول عسعس|في حلول العسعس|في العسعس|عند العسعس|وقت العسعس|العسعس|عسعس|عند حلول الحلك|مع حلول الحلك|حلول الحلك|وقت حلول الحلك|عند حلول حلك|مع حلول حلك|في حلول الحلك|في الحلك|عند الحلك|وقت الحلك|الحلك|حلك|عند حلول القتام|مع حلول القتام|حلول القتام|وقت حلول القتام|عند حلول قتام|مع حلول قتام|في حلول القتام|في القتام|عند القتام|وقت القتام|القتام|قتام|عند حلول الغلس|مع حلول الغلس|حلول الغلس|وقت حلول الغلس|عند حلول غلس|مع حلول غلس|في حلول الغلس|في الغلس|عند الغلس|وقت الغلس|الغلس|غلس|عند حلول الدجنة|مع حلول الدجنة|حلول الدجنة|وقت حلول الدجنة|عند حلول دجنة|مع حلول دجنة|في حلول الدجنة|في الدجنة|عند الدجنة|وقت الدجنة|الدجنة|دجنة|عند حلول الغطش|مع حلول الغطش|حلول الغطش|وقت حلول الغطش|عند حلول غطش|مع حلول غطش|في حلول الغطش|في الغطش|عند الغطش|وقت الغطش|الغطش|غطش|عند حلول الدامس|مع حلول الدامس|حلول الدامس|وقت حلول الدامس|عند حلول دامس|مع حلول دامس|في حلول الدامس|في الدامس|عند الدامس|وقت الدامس|الدامس|دامس|عند حلول السحم|مع حلول السحم|حلول السحم|وقت حلول السحم|عند حلول سحم|مع حلول سحم|حلول سحم|وقت حلول سحم|في حلول سحم|في سحم|عند سحم|وقت سحم|في حلول السحم|في السحم|عند السحم|وقت السحم|السحم|سحم|عند حلول الظلماء|مع حلول الظلماء|حلول الظلماء|وقت حلول الظلماء|عند حلول ظلماء|مع حلول ظلماء|في حلول الظلماء|في الظلماء|عند الظلماء|وقت الظلماء|الظلماء|ظلماء|عند حلول الدهماء|مع حلول الدهماء|حلول الدهماء|وقت حلول الدهماء|عند حلول دهماء|مع حلول دهماء|في حلول الدهماء|في الدهماء|عند الدهماء|وقت الدهماء|الدهماء|دهماء|عند حلول الغتمة|مع حلول الغتمة|حلول الغتمة|وقت حلول الغتمة|عند حلول غتمة|مع حلول غتمة|في حلول الغتمة|في الغتمة|عند الغتمة|وقت الغتمة|الغتمة|غتمة|عند حلول البهيم|مع حلول البهيم|حلول البهيم|وقت حلول البهيم|عند حلول بهيم|مع حلول بهيم|في حلول البهيم|في البهيم|عند البهيم|وقت البهيم|البهيم|بهيم|عند حلول الحالك|مع حلول الحالك|حلول الحالك|وقت حلول الحالك|عند حلول حالك|مع حلول حالك|في حلول الحالك|في الحالك|عند الحالك|وقت الحالك|الحالك|حالك|عند حلول الغاسق|مع حلول الغاسق|حلول الغاسق|وقت حلول الغاسق|عند حلول غاسق|مع حلول غاسق|في حلول الغاسق|في الغاسق|عند الغاسق|وقت الغاسق|الغاسق|غاسق|عند حلول المدلهم|مع حلول المدلهم|حلول المدلهم|وقت حلول المدلهم|عند حلول مدلهم|مع حلول مدلهم|في حلول المدلهم|في المدلهم|عند المدلهم|وقت المدلهم|المدلهم|مدلهم|عند حلول المعتم|مع حلول المعتم|حلول المعتم|وقت حلول المعتم|عند حلول معتم|مع حلول معتم|في حلول المعتم|في المعتم|عند المعتم|وقت المعتم|المعتم|معتم|عند حلول المظلم|مع حلول المظلم|حلول المظلم|وقت حلول المظلم|عند حلول مظلم|مع حلول مظلم|في حلول المظلم|في المظلم|عند المظلم|وقت المظلم|المظلم|مظلم|عند حلول الداجي|مع حلول الداجي|حلول الداجي|وقت حلول الداجي|عند حلول داجي|مع حلول داجي|في حلول الداجي|في الداجي|عند الداجي|وقت الداجي|الداجي|داجي|عند حلول الأدجن|مع حلول الأدجن|حلول الأدجن|وقت حلول الأدجن|عند حلول أدجن|مع حلول أدجن|في حلول الأدجن|في الأدجن|عند الأدجن|وقت الأدجن|الأدجن|أدجن|عند حلول الأدهم|مع حلول الأدهم|حلول الأدهم|وقت حلول الأدهم|عند حلول أدهم|مع حلول أدهم|في حلول الأدهم|في الأدهم|عند الأدهم|وقت الأدهم|الأدهم|حلول أدهم|وقت حلول أدهم|في حلول أدهم|في أدهم|عند أدهم|وقت أدهم|أدهم|عند حلول دهم|مع حلول دهم|حلول دهم|وقت حلول دهم|في حلول دهم|في دهم|عند دهم|وقت دهم|دهم|عند حلول الأحلك|مع حلول الأحلك|حلول الأحلك|وقت حلول الأحلك|عند حلول أحلك|مع حلول أحلك|في حلول الأحلك|في الأحلك|عند الأحلك|وقت الأحلك|الأحلك|حلول أحلك|وقت حلول أحلك|في حلول أحلك|في أحلك|عند أحلك|وقت أحلك|أحلك|عند حلول الأدعج|مع حلول الأدعج|حلول الأدعج|وقت حلول الأدعج|عند حلول أدعج|مع حلول أدعج|في حلول الأدعج|في الأدعج|عند الأدعج|وقت الأدعج|الأدعج|حلول أدعج|وقت حلول أدعج|في حلول أدعج|في أدعج|عند أدعج|وقت أدعج|أدعج|عند حلول أغتم|مع حلول أغتم|حلول أغتم|وقت حلول أغتم|في حلول أغتم|في أغتم|عند أغتم|وقت أغتم|أغتم|عند حلول الأغتم|مع حلول الأغتم|حلول الأغتم|وقت حلول الأغتم|في حلول الأغتم|في الأغتم|عند الأغتم|وقت الأغتم|الأغتم|عند حلول أحوم|مع حلول أحوم|حلول أحوم|وقت حلول أحوم|في حلول أحوم|في أحوم|عند أحوم|وقت أحوم|أحوم|عند حلول الأحوم|مع حلول الأحوم|حلول الأحوم|وقت حلول الأحوم|في حلول الأحوم|في الأحوم|عند الأحوم|وقت الأحوم|الأحوم|عند حلول أسدف|مع حلول أسدف|حلول أسدف|وقت حلول أسدف|في حلول أسدف|في أسدف|عند أسدف|وقت أسدف|أسدف|عند حلول الأسدف|مع حلول الأسدف|حلول الأسدف|وقت حلول الأسدف|في حلول الأسدف|في الأسدف|عند الأسدف|وقت الأسدف|الأسدف|عند حلول أجون|مع حلول أجون|حلول أجون|وقت حلول أجون|في حلول أجون|في أجون|عند أجون|وقت أجون|أجون|عند حلول الأجون|مع حلول الأجون|حلول الأجون|وقت حلول الأجون|في حلول الأجون|في الأجون|عند الأجون|وقت الأجون|الأجون|عند حلول أكلف|مع حلول أكلف|حلول أكلف|وقت حلول أكلف|في حلول أكلف|في أكلف|عند أكلف|وقت أكلف|أكلف|عند حلول الأكلف|مع حلول الأكلف|حلول الأكلف|وقت حلول الأكلف|في حلول الأكلف|في الأكلف|عند الأكلف|وقت الأكلف|الأكلف|عند حلول أدلم|مع حلول أدلم|حلول أدلم|وقت حلول أدلم|في حلول أدلم|في أدلم|عند أدلم|وقت أدلم|أدلم|عند حلول الأدلم|مع حلول الأدلم|حلول الأدلم|وقت حلول الأدلم|في حلول الأدلم|في الأدلم|عند الأدلم|وقت الأدلم|الأدلم|عند حلول الأغبس|مع حلول الأغبس|حلول الأغبس|وقت حلول الأغبس|عند حلول أغبس|مع حلول أغبس|في حلول الأغبس|في الأغبس|عند الأغبس|وقت الأغبس|الأغبس|أغبس|عند حلول الأظلم|مع حلول الأظلم|حلول الأظلم|وقت حلول الأظلم|عند حلول أظلم|مع حلول أظلم|في حلول الأظلم|في الأظلم|عند الأظلم|وقت الأظلم|الأظلم|حلول أظلم|وقت حلول أظلم|في حلول أظلم|في أظلم|عند أظلم|وقت أظلم|أظلم|عند حلول الأسحم|مع حلول الأسحم|حلول الأسحم|وقت حلول الأسحم|عند حلول أسحم|مع حلول أسحم|حلول أسحم|وقت حلول أسحم|في حلول أسحم|في أسحم|عند أسحم|وقت أسحم|في حلول الأسحم|في الأسحم|عند الأسحم|وقت الأسحم|الأسحم|أسحم|عند حلول الأقتم|مع حلول الأقتم|حلول الأقتم|وقت حلول الأقتم|عند حلول أقتم|مع حلول أقتم|في حلول الأقتم|في الأقتم|عند الأقتم|وقت الأقتم|حلول أقتم|وقت حلول أقتم|في حلول أقتم|في أقتم|عند أقتم|وقت أقتم|الأقتم|أقتم|عند حلول الأدكن|مع حلول الأدكن|حلول الأدكن|وقت حلول الأدكن|عند حلول أدكن|مع حلول أدكن|في حلول الأدكن|في الأدكن|عند الأدكن|وقت الأدكن|الأدكن|أدكن|عند حلول الأفحم|مع حلول الأفحم|حلول الأفحم|وقت حلول الأفحم|عند حلول أفحم|مع حلول أفحم|في حلول الأفحم|في الأفحم|عند الأفحم|وقت الأفحم|الأفحم|أفحم|عند حلول الأسفع|مع حلول الأسفع|حلول الأسفع|وقت حلول الأسفع|عند حلول أسفع|مع حلول أسفع|في حلول الأسفع|في الأسفع|عند الأسفع|وقت الأسفع|الأسفع|أسفع|عند حلول الأسود|مع حلول الأسود|حلول الأسود|وقت حلول الأسود|عند حلول أسود|مع حلول أسود|في حلول الأسود|في الأسود|عند الأسود|وقت الأسود|الأسود|حلول أسود|وقت حلول أسود|في حلول أسود|في أسود|عند أسود|وقت أسود|أسود|عند حلول الأكحل|مع حلول الأكحل|حلول الأكحل|وقت حلول الأكحل|عند حلول أكحل|مع حلول أكحل|في حلول الأكحل|في الأكحل|عند الأكحل|وقت الأكحل|الأكحل|أكحل|عند حلول الأجون|مع حلول الأجون|حلول الأجون|وقت حلول الأجون|عند حلول جون|مع حلول جون|في حلول الأجون|في الأجون|عند الأجون|وقت الأجون|الأجون|جون|عند حلول الأكلف|مع حلول الأكلف|حلول الأكلف|وقت حلول الأكلف|عند حلول كلف|مع حلول كلف|في حلول الأكلف|في الأكلف|عند الأكلف|وقت الأكلف|عند حلول الأدلم|مع حلول الأدلم|حلول الأدلم|وقت حلول الأدلم|عند حلول دلم|مع حلول دلم|في حلول الأدلم|في الأدلم|عند الأدلم|وقت الأدلم|الأدلم|دلم|عند حلول الأغبش|مع حلول الأغبش|حلول الأغبش|وقت حلول الأغبش|عند حلول غبش|مع حلول غبش|في حلول الأغبش|في الأغبش|عند الأغبش|وقت الأغبش|الأغبش|غبش|عند حلول الأدبس|مع حلول الأدبس|حلول الأدبس|وقت حلول الأدبس|عند حلول دبس|مع حلول دبس|في حلول الأدبس|في الأدبس|عند الأدبس|وقت الأدبس|الأدبس|دبس|عند حلول الأطخم|مع حلول الأطخم|حلول الأطخم|وقت حلول الأطخم|عند حلول طخم|مع حلول طخم|في حلول الأطخم|في الأطخم|عند الأطخم|وقت الأطخم|الأطخم|طخم|عند حلول الأعتم|مع حلول الأعتم|حلول الأعتم|وقت حلول الأعتم|عند حلول عتم|مع حلول عتم|في حلول الأعتم|في الأعتم|عند الأعتم|وقت الأعتم|الأعتم|عتم|حلول أعتم|وقت حلول أعتم|عند حلول أعتم|مع حلول أعتم|في حلول أعتم|في أعتم|عند أعتم|وقت أعتم|أعتم|عند حلول الأغدر|مع حلول الأغدر|حلول الأغدر|وقت حلول الأغدر|عند حلول غدر|مع حلول غدر|في حلول الأغدر|في الأغدر|عند الأغدر|وقت الأغدر|الأغدر|غدر|عند حلول الأغتم|مع حلول الأغتم|عند حلول الأعكر|مع حلول الأعكر|حلول الأغتم|وقت حلول الأغتم|عند حلول غتم|مع حلول غتم|في حلول الأغتم|في الأغتم|عند الأغتم|وقت الأغتم|الأغتم|غتم|حلول الأعكر|وقت حلول الأعكر|عند حلول عكر|مع حلول عكر|في حلول الأعكر|في الأعكر|عند الأعكر|وقت الأعكر|الأعكر|عكر|عند حلول الأكدر|مع حلول الأكدر|عند حلول الأدمس|مع حلول الأدمس|حلول الأكدر|وقت حلول الأكدر|عند حلول كدر|مع حلول كدر|حلول أكدر|وقت حلول أكدر|عند حلول أكدر|مع حلول أكدر|في حلول أكدر|في أكدر|عند أكدر|وقت أكدر|في حلول الأكدر|في الأكدر|عند الأكدر|وقت الأكدر|الأكدر|أكدر|كدر|حلول الأكهب|وقت حلول الأكهب|عند حلول الأكهب|مع حلول الأكهب|في حلول الأكهب|في الأكهب|عند الأكهب|وقت الأكهب|حلول أكهب|وقت حلول أكهب|عند حلول أكهب|مع حلول أكهب|في حلول أكهب|في أكهب|عند أكهب|وقت أكهب|الأكهب|أكهب|حلول الأربد|وقت حلول الأربد|عند حلول الأربد|مع حلول الأربد|في حلول الأربد|في الأربد|عند الأربد|وقت الأربد|حلول أربد|وقت حلول أربد|عند حلول أربد|مع حلول أربد|في حلول أربد|في أربد|عند أربد|وقت أربد|الأربد|أربد|حلول الأرمد|وقت حلول الأرمد|عند حلول الأرمد|مع حلول الأرمد|في حلول الأرمد|في الأرمد|عند الأرمد|وقت الأرمد|حلول أرمد|وقت حلول أرمد|عند حلول أرمد|مع حلول أرمد|في حلول أرمد|في أرمد|عند أرمد|وقت أرمد|الأرمد|أرمد|حلول الأرعد|وقت حلول الأرعد|عند حلول الأرعد|مع حلول الأرعد|في حلول الأرعد|في الأرعد|عند الأرعد|وقت الأرعد|حلول أرعد|وقت حلول أرعد|عند حلول أرعد|مع حلول أرعد|في حلول أرعد|في أرعد|عند أرعد|وقت أرعد|الأرعد|أرعد|حلول الأبرق|وقت حلول الأبرق|عند حلول الأبرق|مع حلول الأبرق|في حلول الأبرق|في الأبرق|عند الأبرق|وقت الأبرق|حلول أبرق|وقت حلول أبرق|عند حلول أبرق|مع حلول أبرق|في حلول أبرق|في أبرق|عند أبرق|وقت أبرق|الأبرق|أبرق|حلول الأبلق|وقت حلول الأبلق|عند حلول الأبلق|مع حلول الأبلق|في حلول الأبلق|في الأبلق|عند الأبلق|وقت الأبلق|الأبلق|حلول أبلق|وقت حلول أبلق|عند حلول أبلق|مع حلول أبلق|في حلول أبلق|في أبلق|عند أبلق|وقت أبلق|أبلق|حلول الأرقش|وقت حلول الأرقش|عند حلول الأرقش|مع حلول الأرقش|في حلول الأرقش|في الأرقش|عند الأرقش|وقت الأرقش|الأرقش|حلول أرقش|وقت حلول أرقش|عند حلول أرقش|مع حلول أرقش|في حلول أرقش|في أرقش|عند أرقش|وقت أرقش|أرقش|حلول الأرقط|وقت حلول الأرقط|عند حلول الأرقط|مع حلول الأرقط|في حلول الأرقط|في الأرقط|عند الأرقط|وقت الأرقط|الأرقط|حلول أرقط|وقت حلول أرقط|عند حلول أرقط|مع حلول أرقط|في حلول أرقط|في أرقط|عند أرقط|وقت أرقط|أرقط|حلول الأدمس|وقت حلول الأدمس|عند حلول دمس|مع حلول دمس|في حلول الأدمس|في الأدمس|عند الأدمس|وقت الأدمس|الأدمس|دمس|عند حلول الأدهس|مع حلول الأدهس|عند حلول الأدكن|مع حلول الأدكن|حلول الأدهس|وقت حلول الأدهس|عند حلول دهس|مع حلول دهس|في حلول الأدهس|في الأدهس|عند الأدهس|وقت الأدهس|الأدهس|دهس|حلول الأدكن|وقت حلول الأدكن|عند حلول دكن|مع حلول دكن|في حلول الأدكن|في الأدكن|عند الأدكن|وقت الأدكن|الأدكن|دكن|عند حلول الأكمه|مع حلول الأكمه|عند حلول الأغشى|مع حلول الأغشى|حلول الأكمه|وقت حلول الأكمه|عند حلول كمه|مع حلول كمه|في حلول الأكمه|في الأكمه|عند الأكمه|وقت الأكمه|الأكمه|كمه|حلول الأغشى|وقت حلول الأغشى|عند حلول غشى|مع حلول غشى|في حلول الأغشى|في الأغشى|عند الأغشى|وقت الأغشى|الأغشى|غشى|عند حلول الأعشى|مع حلول الأعشى|حلول الأعشى|وقت حلول الأعشى|عند حلول عشى|مع حلول عشى|في حلول الأعشى|في الأعشى|عند الأعشى|وقت الأعشى|الأعشى|عشى|عند حلول الأحوى|مع حلول الأحوى|حلول الأحوى|وقت حلول الأحوى|عند حلول حوى|مع حلول حوى|في حلول الأحوى|في الأحوى|عند الأحوى|وقت الأحوى|الأحوى|حوى|عند حلول الأغبر|مع حلول الأغبر|حلول الأغبر|وقت حلول الأغبر|عند حلول غبر|مع حلول غبر|في حلول الأغبر|في الأغبر|عند الأغبر|وقت الأغبر|الأغبر|غبر|الأكلف|كلف|الأسحم|أسحم|الأكدر|أكدر|الأكهب|أكهب|الأربد|أربد|حلول أكحل|وقت حلول أكحل|في حلول أكحل|في أكحل|عند أكحل|وقت أكحل|حلول أغبر|وقت حلول أغبر|عند حلول أغبر|مع حلول أغبر|في حلول أغبر|في أغبر|عند أغبر|وقت أغبر|أغبر|حلول أدكن|وقت حلول أدكن|في حلول أدكن|في أدكن|عند أدكن|وقت أدكن|عند حلول الأطحل|مع حلول الأطحل|حلول الأطحل|وقت حلول الأطحل|في حلول الأطحل|في الأطحل|عند الأطحل|وقت الأطحل|الأطحل|حلول أطحل|وقت حلول أطحل|عند حلول أطحل|مع حلول أطحل|في حلول أطحل|في أطحل|عند أطحل|وقت أطحل|أطحل|حلول أدغم|وقت حلول أدغم|عند حلول أدغم|مع حلول أدغم|في حلول أدغم|في أدغم|عند أدغم|وقت أدغم|أدغم|حلول الأدغم|وقت حلول الأدغم|عند حلول الأدغم|مع حلول الأدغم|في حلول الأدغم|في الأدغم|عند الأدغم|وقت الأدغم|الأدغم|حلول أكمت|وقت حلول أكمت|عند حلول أكمت|مع حلول أكمت|في حلول أكمت|في أكمت|عند أكمت|وقت أكمت|أكمت|حلول الأكمت|وقت حلول الأكمت|عند حلول الأكمت|مع حلول الأكمت|في حلول الأكمت|في الأكمت|عند الأكمت|وقت الأكمت|الأكمت|حلول أصحر|وقت حلول أصحر|عند حلول أصحر|مع حلول أصحر|في حلول أصحر|في أصحر|عند أصحر|وقت أصحر|أصحر|حلول الأصحر|وقت حلول الأصحر|عند حلول الأصحر|مع حلول الأصحر|في حلول الأصحر|في الأصحر|عند الأصحر|وقت الأصحر|الأصحر|حلول أغبش|وقت حلول أغبش|عند حلول أغبش|مع حلول أغبش|في حلول أغبش|في أغبش|عند أغبش|وقت أغبش|أغبش|حلول الأغبش|وقت حلول الأغبش|عند حلول الأغبش|مع حلول الأغبش|في حلول الأغبش|في الأغبش|عند الأغبش|وقت الأغبش|الأغبش|حلول أغبس|وقت حلول أغبس|في حلول أغبس|في أغبس|عند أغبس|وقت أغبس|حلول أفحم|وقت حلول أفحم|في حلول أفحم|في أفحم|عند أفحم|وقت أفحم|حلول أسفع|وقت حلول أسفع|في حلول أسفع|في أسفع|عند أسفع|وقت أسفع)$/i, // R23R111 عند حلول الدهماء/الغتمة and kin fell back (PM) // R23R110 عند حلول السحم/الظلماء and kin fell back (PM) // R23R107 عند حلول الحلك/القتام and kin fell back (PM) // R23R106 عند حلول الطخياء/العسعس and kin fell back (PM) // R23R105 عند حلول الحلكة/الغيهبان and kin fell back (PM) // R23R104 عند حلول الغيهب/الدجن and kin fell back (PM) // R23R94 عند حلول الغسق and kin fell back (PM) // R23R93 عند حلول الأصيل and kin fell back (PM) // R23R92 عند/مع/حلول/وقت حلول الضحى, عند/مع حلول ضحى, في حلول الضحى, bare ضحى fell back (الضحى/عند الضحى held AM) // R23R91 عند/مع/حلول/في/وقت حلول الشروق, عند/مع حلول شروق, bare شروق fell back (الشروق/عند الشروق held AM) // R23R90 حلول/في/وقت حلول الفجر, عند/مع حلول فجر, bare فجر fell back (عند/مع حلول الفجر held AM) // R23R86 عند/مع حلول الليلة/العتمة fell back // R23R84 عند/مع حلول النهار/العصر fell back // R23R83 عند/مع حلول الصباح/الظهر fell back // R23R80 عند/مع بزوغ الصباح, عند/مع حلول المغرب fell back // R23R79 عند/مع طلوع النهار/الصباح, عند/مع حلول المساء fell back // R23R78 عند بزوغ الفجر, مع بزوغ الشمس/الفجر/النهار, عند/مع طلوع الفجر, عند/مع حلول الليل/الظلام fell back // R23R76 at nightfall/twilight/evening/midnight, bei Dämmerung/Nacht/Tagesbeginn/Morgengrauen, um Mitternacht fell back // R23R75 at bedtime/sunset, bei/zum Sonnenunter/aufgang, في الضحى, am Vormittag fell back // R23R74 عند العصر/الشروق/الضحى/السحر/الغروب, before bed/sunset, at dusk, mid-morning, spätvormittags fell back // R23R71 dinner/dawn/sunset/mitternacht day-parts fell back // R23R70 am frühen Abend/قبل النوم/bedtime/قبل/بعد الشروق/after sunrise/vor/nach Sonnenaufgang/قبل/بعد الضهر/vor Mittag fell back // R23R69 قبل/بعد الفجر/mid-evening/early-night/before/after-midnight/am späten Abend/vor/nach Mitternacht/am frühen Morgen fell back // R23R68 قبل العصر/بعد المغرب/العشاء/mitternachts fell back; R23R66 twilight/late-night/early-dawn/before-noon/after-noon day-parts fell back; R23R65 early-evening/dusk/midday/dawn day-parts fell back
        (m, y, mo, dd, h, mi, ss, ap) => r62(y, mo, dd, h, mi, ss, ap) || m)
      .replace(/^(\d{1,2})[/._-](\d{1,2})[/._-](\d{4})[T _-](\d{1,2}):(\d{2})(?::(\d{2}))?\s+(in the afternoon|in the night|late evening|early morning|late morning|afternoon|at noon|midnight|night|noon|early evening|late afternoon|dusk|sunset|العشاء|at midday|midday|dawn|sunrise|الشروق|twilight|nightfall|sundown|late night|early afternoon|وقت المغرب|spätabends|early dawn|before sunrise|at dawn|at sunrise|وقت الفجر|الضحى|before noon|after noon|around noon|near noon|وقت الظهر|منتصف النهار|mittag|المساء|الليل|الصباح|وقت العصر|وقت العشاء|وقت الصباح|وقت المساء|وقت الليل|mid morning|mid afternoon|spätnachmittags|spätmorgens|قبل العصر|بعد المغرب|بعد العشاء|قبل العشاء|mitternachts|قبل الفجر|بعد الفجر|mid evening|early night|before midnight|after midnight|am späten abend|vor mitternacht|nach mitternacht|am frühen morgen|am frühen abend|قبل النوم|bedtime|vor dem schlafen|قبل الشروق|بعد الشروق|after sunrise|vor sonnenaufgang|nach sonnenaufgang|قبل الضهر|بعد الضهر|vor mittag|بعد العشا|قبل العشا|after dinner|before dinner|vor dem abendessen|nach dem abendessen|after dawn|before dawn|vor der dämmerung|nach der dämmerung|after sunset|vor sonnenuntergang|nach sonnenuntergang|بعد الفطار|قبل الفطار|after breakfast|before breakfast|vor dem frühstück|nach dem frühstück|بعد الغدا|قبل الغدا|after lunch|before lunch|vor dem mittagessen|nach dem mittagessen|after supper|before supper|vor dem abendbrot|nach dem abendbrot|at daybreak|bei tagesanbruch|بعد الشاي|قبل الشاي|after tea|before tea|nach dem tee|vor dem tee|بعد السحور|قبل السحور|وقت السحور|بعد الإفطار|قبل الإفطار|وقت الإفطار|after iftar|before iftar|am mittag|am nachmittag|عند الفجر|عند المغرب|عند الظهر|mitternacht|عند العصر|عند العشاء|عند العشا|وقت العشا|before bed|at dusk|عند الغروب|وقت الغروب|قبل الغروب|بعد الغروب|before sunset|am späten nachmittag|am frühen nachmittag|عند الشروق|وقت الشروق|عند الضحى|وقت الضحى|بعد الضحى|قبل الضحى|mid-morning|am späten vormittag|spätvormittags|وقت السحر|عند السحر|at bedtime|at sunset|bei sonnenuntergang|zum sonnenuntergang|في الضحى|bei sonnenaufgang|zum sonnenaufgang|am vormittag|at nightfall|at twilight|bei dämmerung|at evening|bei nacht|bei einbruch der nacht|bei nachteinbruch|bei tagesbeginn|bei morgengrauen|at midnight|um mitternacht|at sunup|daybreak|at first light|first light|at crack of dawn|crack of dawn|عند طلوع الشمس|عند بزوغ الشمس|مع الشروق|مع طلوع الشمس|at morning|at sundown|عند غروب الشمس|مع الغروب|مع غروب الشمس|um mittag|at noontime|noontime|lunchtime|at lunchtime|zur mittagszeit|mittagszeit|وقت الغداء|عند الغداء|عند بزوغ الفجر|مع بزوغ الشمس|مع بزوغ الفجر|عند طلوع الفجر|مع طلوع الفجر|عند بزوغ النهار|مع بزوغ النهار|عند حلول الليل|مع حلول الليل|عند حلول الظلام|مع حلول الظلام|عند طلوع النهار|مع طلوع النهار|عند طلوع الصباح|مع طلوع الصباح|عند حلول المساء|مع حلول المساء|عند بزوغ الصباح|مع بزوغ الصباح|عند حلول المغرب|مع حلول المغرب|عند حلول العشاء|مع حلول العشاء|عند حلول الفجر|مع حلول الفجر|عند حلول الصباح|مع حلول الصباح|عند حلول الصبح|مع حلول الصبح|عند حلول الظهر|مع حلول الظهر|عند حلول النهار|مع حلول النهار|عند حلول العصر|مع حلول العصر|عند حلول الليلة|مع حلول الليلة|عند حلول العتمة|مع حلول العتمة|عند حلول الغروب|مع حلول الغروب|عند حلول الشفق|مع حلول الشفق|الظهيرة|وقت الظهيرة|عند الظهيرة|عند حلول الظهيرة|مع حلول الظهيرة|عند حلول منتصف النهار|مع حلول منتصف النهار|في الظهيرة|في ظهيرة|وقت ظهيرة|عند ظهيرة|ظهيرة|عند حلول منتصف الليل|مع حلول منتصف الليل|عند منتصف الليل|وقت منتصف الليل|حلول منتصف الليل|في منتصف الليل|حلول الفجر|في الفجر|وقت حلول الفجر|عند حلول فجر|مع حلول فجر|في حلول الفجر|فجر|عند حلول الشروق|مع حلول الشروق|حلول الشروق|في الشروق|وقت حلول الشروق|عند حلول شروق|مع حلول شروق|في حلول الشروق|شروق|عند حلول الضحى|مع حلول الضحى|حلول الضحى|وقت حلول الضحى|عند حلول ضحى|مع حلول ضحى|في حلول الضحى|ضحى|عند حلول الأصيل|مع حلول الأصيل|حلول الأصيل|وقت حلول الأصيل|عند حلول أصيل|مع حلول أصيل|في حلول الأصيل|في الأصيل|عند الأصيل|وقت الأصيل|الأصيل|أصيل|عند حلول الغسق|مع حلول الغسق|حلول الغسق|وقت حلول الغسق|عند حلول غسق|مع حلول غسق|في حلول الغسق|في الغسق|عند الغسق|وقت الغسق|الغسق|غسق|حلول العتمة|وقت حلول العتمة|عند حلول عتمة|مع حلول عتمة|في حلول العتمة|في العتمة|عند العتمة|وقت العتمة|العتمة|عتمة|حلول الظلام|وقت حلول الظلام|عند حلول ظلام|مع حلول ظلام|في حلول الظلام|في الظلام|عند الظلام|وقت الظلام|الظلام|ظلام|حلول الشفق|وقت حلول الشفق|عند حلول شفق|مع حلول شفق|في حلول الشفق|في الشفق|عند الشفق|وقت الشفق|الشفق|شفق|عند حلول العشية|مع حلول العشية|حلول العشية|وقت حلول العشية|عند حلول عشية|مع حلول عشية|في حلول العشية|في العشية|عند العشية|وقت العشية|العشية|عشية|عند حلول الظلمة|مع حلول الظلمة|حلول الظلمة|وقت حلول الظلمة|عند حلول ظلمة|مع حلول ظلمة|في حلول الظلمة|في الظلمة|عند الظلمة|وقت الظلمة|الظلمة|ظلمة|عند حلول الدجى|مع حلول الدجى|حلول الدجى|وقت حلول الدجى|عند حلول دجى|مع حلول دجى|في حلول الدجى|في الدجى|عند الدجى|وقت الدجى|الدجى|دجى|عند حلول الديجور|مع حلول الديجور|حلول الديجور|وقت حلول الديجور|عند حلول ديجور|مع حلول ديجور|في حلول الديجور|في الديجور|عند الديجور|وقت الديجور|الديجور|ديجور|عند حلول الحندس|مع حلول الحندس|حلول الحندس|وقت حلول الحندس|عند حلول حندس|مع حلول حندس|في حلول الحندس|في الحندس|عند الحندس|وقت الحندس|الحندس|حندس|عند حلول السدفة|مع حلول السدفة|حلول السدفة|وقت حلول السدفة|عند حلول سدفة|مع حلول سدفة|في حلول السدفة|في السدفة|عند السدفة|وقت السدفة|السدفة|سدفة|عند حلول الغيهب|مع حلول الغيهب|حلول الغيهب|وقت حلول الغيهب|عند حلول غيهب|مع حلول غيهب|في حلول الغيهب|في الغيهب|عند الغيهب|وقت الغيهب|الغيهب|غيهب|عند حلول الدجن|مع حلول الدجن|حلول الدجن|وقت حلول الدجن|عند حلول دجن|مع حلول دجن|في حلول الدجن|في الدجن|عند الدجن|وقت الدجن|الدجن|دجن|عند حلول الحلكة|مع حلول الحلكة|حلول الحلكة|وقت حلول الحلكة|عند حلول حلكة|مع حلول حلكة|في حلول الحلكة|في الحلكة|عند الحلكة|وقت الحلكة|الحلكة|حلكة|عند حلول الغيهبان|مع حلول الغيهبان|حلول الغيهبان|وقت حلول الغيهبان|عند حلول غيهبان|مع حلول غيهبان|في حلول الغيهبان|في الغيهبان|عند الغيهبان|وقت الغيهبان|الغيهبان|غيهبان|عند حلول الطخياء|مع حلول الطخياء|حلول الطخياء|وقت حلول الطخياء|عند حلول طخياء|مع حلول طخياء|في حلول الطخياء|في الطخياء|عند الطخياء|وقت الطخياء|الطخياء|طخياء|عند حلول العسعس|مع حلول العسعس|حلول العسعس|وقت حلول العسعس|عند حلول عسعس|مع حلول عسعس|في حلول العسعس|في العسعس|عند العسعس|وقت العسعس|العسعس|عسعس|عند حلول الحلك|مع حلول الحلك|حلول الحلك|وقت حلول الحلك|عند حلول حلك|مع حلول حلك|في حلول الحلك|في الحلك|عند الحلك|وقت الحلك|الحلك|حلك|عند حلول القتام|مع حلول القتام|حلول القتام|وقت حلول القتام|عند حلول قتام|مع حلول قتام|في حلول القتام|في القتام|عند القتام|وقت القتام|القتام|قتام|عند حلول الغلس|مع حلول الغلس|حلول الغلس|وقت حلول الغلس|عند حلول غلس|مع حلول غلس|في حلول الغلس|في الغلس|عند الغلس|وقت الغلس|الغلس|غلس|عند حلول الدجنة|مع حلول الدجنة|حلول الدجنة|وقت حلول الدجنة|عند حلول دجنة|مع حلول دجنة|في حلول الدجنة|في الدجنة|عند الدجنة|وقت الدجنة|الدجنة|دجنة|عند حلول الغطش|مع حلول الغطش|حلول الغطش|وقت حلول الغطش|عند حلول غطش|مع حلول غطش|في حلول الغطش|في الغطش|عند الغطش|وقت الغطش|الغطش|غطش|عند حلول الدامس|مع حلول الدامس|حلول الدامس|وقت حلول الدامس|عند حلول دامس|مع حلول دامس|في حلول الدامس|في الدامس|عند الدامس|وقت الدامس|الدامس|دامس|عند حلول السحم|مع حلول السحم|حلول السحم|وقت حلول السحم|عند حلول سحم|مع حلول سحم|حلول سحم|وقت حلول سحم|في حلول سحم|في سحم|عند سحم|وقت سحم|في حلول السحم|في السحم|عند السحم|وقت السحم|السحم|سحم|عند حلول الظلماء|مع حلول الظلماء|حلول الظلماء|وقت حلول الظلماء|عند حلول ظلماء|مع حلول ظلماء|في حلول الظلماء|في الظلماء|عند الظلماء|وقت الظلماء|الظلماء|ظلماء|عند حلول الدهماء|مع حلول الدهماء|حلول الدهماء|وقت حلول الدهماء|عند حلول دهماء|مع حلول دهماء|في حلول الدهماء|في الدهماء|عند الدهماء|وقت الدهماء|الدهماء|دهماء|عند حلول الغتمة|مع حلول الغتمة|حلول الغتمة|وقت حلول الغتمة|عند حلول غتمة|مع حلول غتمة|في حلول الغتمة|في الغتمة|عند الغتمة|وقت الغتمة|الغتمة|غتمة|عند حلول البهيم|مع حلول البهيم|حلول البهيم|وقت حلول البهيم|عند حلول بهيم|مع حلول بهيم|في حلول البهيم|في البهيم|عند البهيم|وقت البهيم|البهيم|بهيم|عند حلول الحالك|مع حلول الحالك|حلول الحالك|وقت حلول الحالك|عند حلول حالك|مع حلول حالك|في حلول الحالك|في الحالك|عند الحالك|وقت الحالك|الحالك|حالك|عند حلول الغاسق|مع حلول الغاسق|حلول الغاسق|وقت حلول الغاسق|عند حلول غاسق|مع حلول غاسق|في حلول الغاسق|في الغاسق|عند الغاسق|وقت الغاسق|الغاسق|غاسق|عند حلول المدلهم|مع حلول المدلهم|حلول المدلهم|وقت حلول المدلهم|عند حلول مدلهم|مع حلول مدلهم|في حلول المدلهم|في المدلهم|عند المدلهم|وقت المدلهم|المدلهم|مدلهم|عند حلول المعتم|مع حلول المعتم|حلول المعتم|وقت حلول المعتم|عند حلول معتم|مع حلول معتم|في حلول المعتم|في المعتم|عند المعتم|وقت المعتم|المعتم|معتم|عند حلول المظلم|مع حلول المظلم|حلول المظلم|وقت حلول المظلم|عند حلول مظلم|مع حلول مظلم|في حلول المظلم|في المظلم|عند المظلم|وقت المظلم|المظلم|مظلم|عند حلول الداجي|مع حلول الداجي|حلول الداجي|وقت حلول الداجي|عند حلول داجي|مع حلول داجي|في حلول الداجي|في الداجي|عند الداجي|وقت الداجي|الداجي|داجي|عند حلول الأدجن|مع حلول الأدجن|حلول الأدجن|وقت حلول الأدجن|عند حلول أدجن|مع حلول أدجن|في حلول الأدجن|في الأدجن|عند الأدجن|وقت الأدجن|الأدجن|أدجن|عند حلول الأدهم|مع حلول الأدهم|حلول الأدهم|وقت حلول الأدهم|عند حلول أدهم|مع حلول أدهم|في حلول الأدهم|في الأدهم|عند الأدهم|وقت الأدهم|الأدهم|حلول أدهم|وقت حلول أدهم|في حلول أدهم|في أدهم|عند أدهم|وقت أدهم|أدهم|عند حلول دهم|مع حلول دهم|حلول دهم|وقت حلول دهم|في حلول دهم|في دهم|عند دهم|وقت دهم|دهم|عند حلول الأحلك|مع حلول الأحلك|حلول الأحلك|وقت حلول الأحلك|عند حلول أحلك|مع حلول أحلك|في حلول الأحلك|في الأحلك|عند الأحلك|وقت الأحلك|الأحلك|حلول أحلك|وقت حلول أحلك|في حلول أحلك|في أحلك|عند أحلك|وقت أحلك|أحلك|عند حلول الأدعج|مع حلول الأدعج|حلول الأدعج|وقت حلول الأدعج|عند حلول أدعج|مع حلول أدعج|في حلول الأدعج|في الأدعج|عند الأدعج|وقت الأدعج|الأدعج|حلول أدعج|وقت حلول أدعج|في حلول أدعج|في أدعج|عند أدعج|وقت أدعج|أدعج|عند حلول أغتم|مع حلول أغتم|حلول أغتم|وقت حلول أغتم|في حلول أغتم|في أغتم|عند أغتم|وقت أغتم|أغتم|عند حلول الأغتم|مع حلول الأغتم|حلول الأغتم|وقت حلول الأغتم|في حلول الأغتم|في الأغتم|عند الأغتم|وقت الأغتم|الأغتم|عند حلول أحوم|مع حلول أحوم|حلول أحوم|وقت حلول أحوم|في حلول أحوم|في أحوم|عند أحوم|وقت أحوم|أحوم|عند حلول الأحوم|مع حلول الأحوم|حلول الأحوم|وقت حلول الأحوم|في حلول الأحوم|في الأحوم|عند الأحوم|وقت الأحوم|الأحوم|عند حلول أسدف|مع حلول أسدف|حلول أسدف|وقت حلول أسدف|في حلول أسدف|في أسدف|عند أسدف|وقت أسدف|أسدف|عند حلول الأسدف|مع حلول الأسدف|حلول الأسدف|وقت حلول الأسدف|في حلول الأسدف|في الأسدف|عند الأسدف|وقت الأسدف|الأسدف|عند حلول أجون|مع حلول أجون|حلول أجون|وقت حلول أجون|في حلول أجون|في أجون|عند أجون|وقت أجون|أجون|عند حلول الأجون|مع حلول الأجون|حلول الأجون|وقت حلول الأجون|في حلول الأجون|في الأجون|عند الأجون|وقت الأجون|الأجون|عند حلول أكلف|مع حلول أكلف|حلول أكلف|وقت حلول أكلف|في حلول أكلف|في أكلف|عند أكلف|وقت أكلف|أكلف|عند حلول الأكلف|مع حلول الأكلف|حلول الأكلف|وقت حلول الأكلف|في حلول الأكلف|في الأكلف|عند الأكلف|وقت الأكلف|الأكلف|عند حلول أدلم|مع حلول أدلم|حلول أدلم|وقت حلول أدلم|في حلول أدلم|في أدلم|عند أدلم|وقت أدلم|أدلم|عند حلول الأدلم|مع حلول الأدلم|حلول الأدلم|وقت حلول الأدلم|في حلول الأدلم|في الأدلم|عند الأدلم|وقت الأدلم|الأدلم|عند حلول الأغبس|مع حلول الأغبس|حلول الأغبس|وقت حلول الأغبس|عند حلول أغبس|مع حلول أغبس|في حلول الأغبس|في الأغبس|عند الأغبس|وقت الأغبس|الأغبس|أغبس|عند حلول الأظلم|مع حلول الأظلم|حلول الأظلم|وقت حلول الأظلم|عند حلول أظلم|مع حلول أظلم|في حلول الأظلم|في الأظلم|عند الأظلم|وقت الأظلم|الأظلم|حلول أظلم|وقت حلول أظلم|في حلول أظلم|في أظلم|عند أظلم|وقت أظلم|أظلم|عند حلول الأسحم|مع حلول الأسحم|حلول الأسحم|وقت حلول الأسحم|عند حلول أسحم|مع حلول أسحم|حلول أسحم|وقت حلول أسحم|في حلول أسحم|في أسحم|عند أسحم|وقت أسحم|في حلول الأسحم|في الأسحم|عند الأسحم|وقت الأسحم|الأسحم|أسحم|عند حلول الأقتم|مع حلول الأقتم|حلول الأقتم|وقت حلول الأقتم|عند حلول أقتم|مع حلول أقتم|في حلول الأقتم|في الأقتم|عند الأقتم|وقت الأقتم|حلول أقتم|وقت حلول أقتم|في حلول أقتم|في أقتم|عند أقتم|وقت أقتم|الأقتم|أقتم|عند حلول الأدكن|مع حلول الأدكن|حلول الأدكن|وقت حلول الأدكن|عند حلول أدكن|مع حلول أدكن|في حلول الأدكن|في الأدكن|عند الأدكن|وقت الأدكن|الأدكن|أدكن|عند حلول الأفحم|مع حلول الأفحم|حلول الأفحم|وقت حلول الأفحم|عند حلول أفحم|مع حلول أفحم|في حلول الأفحم|في الأفحم|عند الأفحم|وقت الأفحم|الأفحم|أفحم|عند حلول الأسفع|مع حلول الأسفع|حلول الأسفع|وقت حلول الأسفع|عند حلول أسفع|مع حلول أسفع|في حلول الأسفع|في الأسفع|عند الأسفع|وقت الأسفع|الأسفع|أسفع|عند حلول الأسود|مع حلول الأسود|حلول الأسود|وقت حلول الأسود|عند حلول أسود|مع حلول أسود|في حلول الأسود|في الأسود|عند الأسود|وقت الأسود|الأسود|حلول أسود|وقت حلول أسود|في حلول أسود|في أسود|عند أسود|وقت أسود|أسود|عند حلول الأكحل|مع حلول الأكحل|حلول الأكحل|وقت حلول الأكحل|عند حلول أكحل|مع حلول أكحل|في حلول الأكحل|في الأكحل|عند الأكحل|وقت الأكحل|الأكحل|أكحل|عند حلول الأجون|مع حلول الأجون|حلول الأجون|وقت حلول الأجون|عند حلول جون|مع حلول جون|في حلول الأجون|في الأجون|عند الأجون|وقت الأجون|الأجون|جون|عند حلول الأكلف|مع حلول الأكلف|حلول الأكلف|وقت حلول الأكلف|عند حلول كلف|مع حلول كلف|في حلول الأكلف|في الأكلف|عند الأكلف|وقت الأكلف|عند حلول الأدلم|مع حلول الأدلم|حلول الأدلم|وقت حلول الأدلم|عند حلول دلم|مع حلول دلم|في حلول الأدلم|في الأدلم|عند الأدلم|وقت الأدلم|الأدلم|دلم|عند حلول الأغبش|مع حلول الأغبش|حلول الأغبش|وقت حلول الأغبش|عند حلول غبش|مع حلول غبش|في حلول الأغبش|في الأغبش|عند الأغبش|وقت الأغبش|الأغبش|غبش|عند حلول الأدبس|مع حلول الأدبس|حلول الأدبس|وقت حلول الأدبس|عند حلول دبس|مع حلول دبس|في حلول الأدبس|في الأدبس|عند الأدبس|وقت الأدبس|الأدبس|دبس|عند حلول الأطخم|مع حلول الأطخم|حلول الأطخم|وقت حلول الأطخم|عند حلول طخم|مع حلول طخم|في حلول الأطخم|في الأطخم|عند الأطخم|وقت الأطخم|الأطخم|طخم|عند حلول الأعتم|مع حلول الأعتم|حلول الأعتم|وقت حلول الأعتم|عند حلول عتم|مع حلول عتم|في حلول الأعتم|في الأعتم|عند الأعتم|وقت الأعتم|الأعتم|عتم|حلول أعتم|وقت حلول أعتم|عند حلول أعتم|مع حلول أعتم|في حلول أعتم|في أعتم|عند أعتم|وقت أعتم|أعتم|عند حلول الأغدر|مع حلول الأغدر|حلول الأغدر|وقت حلول الأغدر|عند حلول غدر|مع حلول غدر|في حلول الأغدر|في الأغدر|عند الأغدر|وقت الأغدر|الأغدر|غدر|عند حلول الأغتم|مع حلول الأغتم|عند حلول الأعكر|مع حلول الأعكر|حلول الأغتم|وقت حلول الأغتم|عند حلول غتم|مع حلول غتم|في حلول الأغتم|في الأغتم|عند الأغتم|وقت الأغتم|الأغتم|غتم|حلول الأعكر|وقت حلول الأعكر|عند حلول عكر|مع حلول عكر|في حلول الأعكر|في الأعكر|عند الأعكر|وقت الأعكر|الأعكر|عكر|عند حلول الأكدر|مع حلول الأكدر|عند حلول الأدمس|مع حلول الأدمس|حلول الأكدر|وقت حلول الأكدر|عند حلول كدر|مع حلول كدر|حلول أكدر|وقت حلول أكدر|عند حلول أكدر|مع حلول أكدر|في حلول أكدر|في أكدر|عند أكدر|وقت أكدر|في حلول الأكدر|في الأكدر|عند الأكدر|وقت الأكدر|الأكدر|أكدر|كدر|حلول الأكهب|وقت حلول الأكهب|عند حلول الأكهب|مع حلول الأكهب|في حلول الأكهب|في الأكهب|عند الأكهب|وقت الأكهب|حلول أكهب|وقت حلول أكهب|عند حلول أكهب|مع حلول أكهب|في حلول أكهب|في أكهب|عند أكهب|وقت أكهب|الأكهب|أكهب|حلول الأربد|وقت حلول الأربد|عند حلول الأربد|مع حلول الأربد|في حلول الأربد|في الأربد|عند الأربد|وقت الأربد|حلول أربد|وقت حلول أربد|عند حلول أربد|مع حلول أربد|في حلول أربد|في أربد|عند أربد|وقت أربد|الأربد|أربد|حلول الأرمد|وقت حلول الأرمد|عند حلول الأرمد|مع حلول الأرمد|في حلول الأرمد|في الأرمد|عند الأرمد|وقت الأرمد|حلول أرمد|وقت حلول أرمد|عند حلول أرمد|مع حلول أرمد|في حلول أرمد|في أرمد|عند أرمد|وقت أرمد|الأرمد|أرمد|حلول الأرعد|وقت حلول الأرعد|عند حلول الأرعد|مع حلول الأرعد|في حلول الأرعد|في الأرعد|عند الأرعد|وقت الأرعد|حلول أرعد|وقت حلول أرعد|عند حلول أرعد|مع حلول أرعد|في حلول أرعد|في أرعد|عند أرعد|وقت أرعد|الأرعد|أرعد|حلول الأبرق|وقت حلول الأبرق|عند حلول الأبرق|مع حلول الأبرق|في حلول الأبرق|في الأبرق|عند الأبرق|وقت الأبرق|حلول أبرق|وقت حلول أبرق|عند حلول أبرق|مع حلول أبرق|في حلول أبرق|في أبرق|عند أبرق|وقت أبرق|الأبرق|أبرق|حلول الأبلق|وقت حلول الأبلق|عند حلول الأبلق|مع حلول الأبلق|في حلول الأبلق|في الأبلق|عند الأبلق|وقت الأبلق|الأبلق|حلول أبلق|وقت حلول أبلق|عند حلول أبلق|مع حلول أبلق|في حلول أبلق|في أبلق|عند أبلق|وقت أبلق|أبلق|حلول الأرقش|وقت حلول الأرقش|عند حلول الأرقش|مع حلول الأرقش|في حلول الأرقش|في الأرقش|عند الأرقش|وقت الأرقش|الأرقش|حلول أرقش|وقت حلول أرقش|عند حلول أرقش|مع حلول أرقش|في حلول أرقش|في أرقش|عند أرقش|وقت أرقش|أرقش|حلول الأرقط|وقت حلول الأرقط|عند حلول الأرقط|مع حلول الأرقط|في حلول الأرقط|في الأرقط|عند الأرقط|وقت الأرقط|الأرقط|حلول أرقط|وقت حلول أرقط|عند حلول أرقط|مع حلول أرقط|في حلول أرقط|في أرقط|عند أرقط|وقت أرقط|أرقط|حلول الأدمس|وقت حلول الأدمس|عند حلول دمس|مع حلول دمس|في حلول الأدمس|في الأدمس|عند الأدمس|وقت الأدمس|الأدمس|دمس|عند حلول الأدهس|مع حلول الأدهس|عند حلول الأدكن|مع حلول الأدكن|حلول الأدهس|وقت حلول الأدهس|عند حلول دهس|مع حلول دهس|في حلول الأدهس|في الأدهس|عند الأدهس|وقت الأدهس|الأدهس|دهس|حلول الأدكن|وقت حلول الأدكن|عند حلول دكن|مع حلول دكن|في حلول الأدكن|في الأدكن|عند الأدكن|وقت الأدكن|الأدكن|دكن|عند حلول الأكمه|مع حلول الأكمه|عند حلول الأغشى|مع حلول الأغشى|حلول الأكمه|وقت حلول الأكمه|عند حلول كمه|مع حلول كمه|في حلول الأكمه|في الأكمه|عند الأكمه|وقت الأكمه|الأكمه|كمه|حلول الأغشى|وقت حلول الأغشى|عند حلول غشى|مع حلول غشى|في حلول الأغشى|في الأغشى|عند الأغشى|وقت الأغشى|الأغشى|غشى|عند حلول الأعشى|مع حلول الأعشى|حلول الأعشى|وقت حلول الأعشى|عند حلول عشى|مع حلول عشى|في حلول الأعشى|في الأعشى|عند الأعشى|وقت الأعشى|الأعشى|عشى|عند حلول الأحوى|مع حلول الأحوى|حلول الأحوى|وقت حلول الأحوى|عند حلول حوى|مع حلول حوى|في حلول الأحوى|في الأحوى|عند الأحوى|وقت الأحوى|الأحوى|حوى|عند حلول الأغبر|مع حلول الأغبر|حلول الأغبر|وقت حلول الأغبر|عند حلول غبر|مع حلول غبر|في حلول الأغبر|في الأغبر|عند الأغبر|وقت الأغبر|الأغبر|غبر|الأكلف|كلف|الأسحم|أسحم|الأكدر|أكدر|الأكهب|أكهب|الأربد|أربد|حلول أكحل|وقت حلول أكحل|في حلول أكحل|في أكحل|عند أكحل|وقت أكحل|حلول أغبر|وقت حلول أغبر|عند حلول أغبر|مع حلول أغبر|في حلول أغبر|في أغبر|عند أغبر|وقت أغبر|أغبر|حلول أدكن|وقت حلول أدكن|في حلول أدكن|في أدكن|عند أدكن|وقت أدكن|عند حلول الأطحل|مع حلول الأطحل|حلول الأطحل|وقت حلول الأطحل|في حلول الأطحل|في الأطحل|عند الأطحل|وقت الأطحل|الأطحل|حلول أطحل|وقت حلول أطحل|عند حلول أطحل|مع حلول أطحل|في حلول أطحل|في أطحل|عند أطحل|وقت أطحل|أطحل|حلول أدغم|وقت حلول أدغم|عند حلول أدغم|مع حلول أدغم|في حلول أدغم|في أدغم|عند أدغم|وقت أدغم|أدغم|حلول الأدغم|وقت حلول الأدغم|عند حلول الأدغم|مع حلول الأدغم|في حلول الأدغم|في الأدغم|عند الأدغم|وقت الأدغم|الأدغم|حلول أكمت|وقت حلول أكمت|عند حلول أكمت|مع حلول أكمت|في حلول أكمت|في أكمت|عند أكمت|وقت أكمت|أكمت|حلول الأكمت|وقت حلول الأكمت|عند حلول الأكمت|مع حلول الأكمت|في حلول الأكمت|في الأكمت|عند الأكمت|وقت الأكمت|الأكمت|حلول أصحر|وقت حلول أصحر|عند حلول أصحر|مع حلول أصحر|في حلول أصحر|في أصحر|عند أصحر|وقت أصحر|أصحر|حلول الأصحر|وقت حلول الأصحر|عند حلول الأصحر|مع حلول الأصحر|في حلول الأصحر|في الأصحر|عند الأصحر|وقت الأصحر|الأصحر|حلول أغبش|وقت حلول أغبش|عند حلول أغبش|مع حلول أغبش|في حلول أغبش|في أغبش|عند أغبش|وقت أغبش|أغبش|حلول الأغبش|وقت حلول الأغبش|عند حلول الأغبش|مع حلول الأغبش|في حلول الأغبش|في الأغبش|عند الأغبش|وقت الأغبش|الأغبش|حلول أغبس|وقت حلول أغبس|في حلول أغبس|في أغبس|عند أغبس|وقت أغبس|حلول أفحم|وقت حلول أفحم|في حلول أفحم|في أفحم|عند أفحم|وقت أفحم|حلول أسفع|وقت حلول أسفع|في حلول أسفع|في أسفع|عند أسفع|وقت أسفع)$/i, // R23R111 عند حلول الدهماء/الغتمة and kin fell back (PM) // R23R110 عند حلول السحم/الظلماء and kin fell back (PM) // R23R107 عند حلول الحلك/القتام and kin fell back (PM) // R23R106 عند حلول الطخياء/العسعس and kin fell back (PM) // R23R105 عند حلول الحلكة/الغيهبان and kin fell back (PM) // R23R104 عند حلول الغيهب/الدجن and kin fell back (PM) // R23R94 عند حلول الغسق and kin fell back (PM) // R23R93 عند حلول الأصيل and kin fell back (PM) // R23R92 عند/مع/حلول/وقت حلول الضحى, عند/مع حلول ضحى, في حلول الضحى, bare ضحى fell back (الضحى/عند الضحى held AM) // R23R91 عند/مع/حلول/في/وقت حلول الشروق, عند/مع حلول شروق, bare شروق fell back (الشروق/عند الشروق held AM) // R23R90 حلول/في/وقت حلول الفجر, عند/مع حلول فجر, bare فجر fell back (عند/مع حلول الفجر held AM) // R23R86 عند/مع حلول الليلة/العتمة fell back // R23R84 عند/مع حلول النهار/العصر fell back // R23R83 عند/مع حلول الصباح/الظهر fell back // R23R80 عند/مع بزوغ الصباح, عند/مع حلول المغرب fell back // R23R79 عند/مع طلوع النهار/الصباح, عند/مع حلول المساء fell back // R23R78 عند بزوغ الفجر, مع بزوغ الشمس/الفجر/النهار, عند/مع طلوع الفجر, عند/مع حلول الليل/الظلام fell back // R23R76 at nightfall/twilight/evening/midnight, bei Dämmerung/Nacht/Tagesbeginn/Morgengrauen, um Mitternacht fell back // R23R75 at bedtime/sunset, bei/zum Sonnenunter/aufgang, في الضحى, am Vormittag fell back // R23R74 عند العصر/الشروق/الضحى/السحر/الغروب, before bed/sunset, at dusk, mid-morning, spätvormittags fell back // R23R71 dinner/dawn/sunset/mitternacht day-parts fell back // R23R70 am frühen Abend/قبل النوم/bedtime/قبل/بعد الشروق/after sunrise/vor/nach Sonnenaufgang/قبل/بعد الضهر/vor Mittag fell back // R23R69 قبل/بعد الفجر/mid-evening/early-night/before/after-midnight/am späten Abend/vor/nach Mitternacht/am frühen Morgen fell back
        (m, dd, mo, y, h, mi, ss, ap) => r62(y, mo, dd, h, mi, ss, ap) || m);
    // R23R52: underscore/space-separated YMD/DMY (2025_12_21 /
    // 21 12 2025) fell back to "now" — fold to the dashed/
    // slashed spellings the checks below already validate.
    t = t.replace(/^(\d{4})[_ ](\d{1,2})[_ ](\d{1,2})(?=$|[T ])/, '$1-$2-$3')
      .replace(/^(\d{1,2})[_ ](\d{1,2})[_ ](\d{4}|\d{2})(?=$|[T ,،])/, '$1/$2/$3')
      // R23R55: underscore/space YMD with an hour only
      // (2025_12_21 22 / 2025 12 21 22) folded to a dashed
      // date whose bare hour then fell back to "now".
      .replace(/^(\d{4}-\d{1,2}-\d{1,2})[T ](\d{1,2})$/,
        (m, d, h) => (Number(h) <= 23 ? `${d}T${h.padStart(2, '0')}:00` : m))
      // R23R56: underscore/space YMD with am-pm minutes
      // (2025_12_21 10:30pm) folded to a dashed date whose
      // am-pm time then fell back to "now".
      .replace(/^(\d{4}-\d{1,2}-\d{1,2})[T ](\d{1,2})(?::(\d{2}))?(?::(\d{2}))?\s*(am|pm)$/i,
        (m, d, h, mi, ss, ap) => {
          const hh = Number(h);
          if (hh < 1 || hh > 12 || Number(mi || 0) > 59
            || Number(ss || 0) > 59) return m;
          const h24 = ap.toLowerCase() === 'pm'
            ? (hh === 12 ? 12 : hh + 12) : (hh === 12 ? 0 : hh);
          return `${d}T${String(h24).padStart(2, '0')}:${mi || '00'}${ss ? `:${ss}` : ''}`;
        });
    if (/^\d+(\.\d+)?$/.test(t)) { const n = Number(t); if (n > 0) return sane(scale(n)); }
    // R23R11: Date.parse is wildly lenient — 'junk2' parses as a
    // 2001 date, so a corrupt updatedAt became a real (old) stamp
    // and beat the createdAt fallback in dedupe/merge comparisons.
    // Only date-shaped strings may parse.
    // R23R44: Arabic/German month-name dates (21 ديسمبر 2026 /
    // 21. Dezember 2026) fell back to "now" — a stale copy won
    // merges — while the English month-name form parsed.
    const arDeMonths: Record<string, number> = {
      'يناير': 1, 'فبراير': 2, 'مارس': 3, 'أبريل': 4, 'ابريل': 4,
      'مايو': 5, 'يونيو': 6, 'يوليو': 7, 'أغسطس': 8, 'اغسطس': 8,
      'سبتمبر': 9, 'أكتوبر': 10, 'اكتوبر': 10, 'نوفمبر': 11,
      'ديسمبر': 12, januar: 1, februar: 2, 'märz': 3, maerz: 3,
      april: 4, mai: 5, juni: 6, juli: 7, august: 8,
      september: 9, oktober: 10, november: 11, dezember: 12,
      // R23R45: Levantine month names (شباط/آذار/نيسان/أيار/
      // حزيران/تموز/آب/أيلول) and the German abbreviation
      // Dez. fell back to "now" the same way.
      'شباط': 2, 'آذار': 3, 'اذار': 3, 'نيسان': 4, 'أيار': 5,
      'ايار': 5, 'حزيران': 6, 'تموز': 7, 'آب': 8, 'اب': 8,
      'أيلول': 9, 'ايلول': 9, dez: 12,
      // R23R47: English month names (21 December 2025 10pm)
      // fell back to "now" the same way.
      january: 1, february: 2, march: 3, may: 5, june: 6,
      july: 7, october: 10,
      december: 12, jan: 1, feb: 2, mar: 3,
      apr: 4, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10,
      nov: 11, dec: 12,
    };
    // R23R45: two-word Levantine months (كانون الأول/الثاني،
    // تشرين الأول/الثاني) never matched the one-word month
    // group — fold them to the Egyptian name first.
    const t2 = applyReplacements(t, [
      [/كانون\s+الأول/g, 'ديسمبر'], [/كانون\s+الثاني/g, 'يناير'], [/تشرين\s+الأول/g, 'أكتوبر'],
      [/تشرين\s+الثاني/g, 'نوفمبر'],
      // R23R48: a weekday prefix (الأحد 21 ديسمبر / Sonntag,
      // 21. Dezember), an h-time (10h00) or an a.m./p.m.
      // day-part fell back to "now" the same way.
      [/^(?:الأحد|الاثنين|الإثنين|الثلاثاء|الأربعاء|الخميس|الجمعة|السبت|sonntag|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sunday|monday|tuesday|wednesday|thursday|friday|saturday)\.?[،,]?\s+(?:den\s+)?/i, ''],
      // R23R49 Sonntag den / الأحد، weekday prefix fell back
      [/\b(\d{1,2})\s*o'clock\b/gi, '$1:00'],
      // R23R49 o'clock time fell back
      // R23R50: ordinal-of (21st of December), hyphen/slash
      // month-name (21-Dec-2025 / 21/Dec/2025), year-first
      // month-name (2025 December 21) and a spelled Arabic
      // hour (الساعة العاشرة) fell back to "now" the same way.
      [/^(\d{1,2})(?:st|nd|rd|th)\s+of\s+/i, '$1 '],
      [/^(\d{1,2})[-/]([A-Za-zÄä\u0600-\u06FF]+)[-/](\d{4})/, '$1 $2 $3'],
      // R23R52 Arabic-month slash/hyphen (21/ديسمبر/2025) fell back
      [/^([\u0600-\u06FF]+)[-/](\d{1,2})[-/](\d{4})/, '$2 $1 $3'],
      [/^(\d{4})\s+([A-Za-zÄä\u0600-\u06FF]+)\s+(\d{1,2})(?=\s|$)/, '$3 $2 $1'],
      [/الساعة\s+الحادية\s+عشرة/g, 'الساعة 11'], [/الساعة\s+الثانية\s+عشرة/g, 'الساعة 12'],
      [/الساعة\s+الواحدة/g, 'الساعة 1'], [/الساعة\s+الثانية/g, 'الساعة 2'], [/الساعة\s+الثالثة/g, 'الساعة 3'],
      [/الساعة\s+الرابعة/g, 'الساعة 4'], [/الساعة\s+الخامسة/g, 'الساعة 5'], [/الساعة\s+السادسة/g, 'الساعة 6'],
      [/الساعة\s+السابعة/g, 'الساعة 7'], [/الساعة\s+الثامنة/g, 'الساعة 8'], [/الساعة\s+التاسعة/g, 'الساعة 9'],
      [/الساعة\s+العاشرة/g, 'الساعة 10'], [/\b(\d{1,2})h(\d{2})m\b/g, '$1:$2'],
      // R23R56 22h30m after a month-name date fell back
      [/\b(\d{1,2})h(\d{2})\b/g, '$1:$2'], [/\ba\.m\./gi, 'am'], [/\bp\.m\./gi, 'pm'],
    ]);
    // R23R45: a comma/um/الساعة before the time (21. Dezember
    // 2025, 10:00 / … um 10:00 / … الساعة 10:00) and a dotted
    // month abbreviation (21. Dez. 2025) fell back too.
    // R23R46: a trailing Uhr, an Arabic صباحا/مساء day-part
    // (الساعة 10 مساء = 22:00, minutes optional) or a 2-digit
    // year (21. Dezember 25) fell back too.
    // R23R47: an Arabic comma after month/year, an ordinal
    // day (21st December), an apostrophe 2-digit year
    // (Dezember ’25), a dotted time (10.00 Uhr) or am/pm
    // fell back too.
    const arDe = t2.match(/^(\d{1,2})(?:st|nd|rd|th)?\.?\s+([\u0600-\u060B\u060D-\u06FF]+|[A-Za-zÄä]+)\.?[،,]?\s+(['’]?\d{4}|['’]\d{2}|\d{2})(?:[،,]?\s+(?:um\s+|at\s+|الساعة\s+)?(\d{1,2})(?:[:.](\d{2})(?:[:.](\d{2}))?)?(?:\s*(Uhr|صباحا|صباحاً|مساء|مساءً|ص|م|am|pm|AM|PM))?)?$/)
      || t2.match(/^([\u0600-\u060B\u060D-\u06FF]+|[A-Za-zÄä]+)\.?\s+(\d{1,2})(?:st|nd|rd|th)?[،,]?\s+(['’]?\d{4}|['’]\d{2}|\d{2})(?:[،,]?\s+(?:um\s+|at\s+|الساعة\s+)?(\d{1,2})(?:[:.](\d{2})(?:[:.](\d{2}))?)?(?:\s*(Uhr|صباحا|صباحاً|مساء|مساءً|ص|م|am|pm|AM|PM))?)?$/);
    if (arDe) {
      const dayFirst = /^\d/.test(t2);
      const dd = Number(dayFirst ? arDe[1] : arDe[2]);
      const mm = arDeMonths[(dayFirst ? arDe[2] : arDe[1]).toLowerCase()];
      const yyDigits = arDe[3].replace(/\D/g, '');
      const yy = yyDigits.length === 2
        ? (Number(yyDigits) >= 70 ? 1900 + Number(yyDigits) : 2000 + Number(yyDigits))
        : Number(yyDigits);
      if (mm) {
        let hh = Number(arDe[4] || 0);
        const dayPart = arDe[7] || '';
        if (/^(صباحا|صباحاً|مساء|مساءً|ص|م)$/.test(dayPart) && hh > 12)
          return fallback;
        if (/^(am|pm)$/i.test(dayPart) && (hh > 12 || hh < 1))
          return fallback;
        if (/^pm$/i.test(dayPart) && hh < 12) hh += 12;
        if (/^am$/i.test(dayPart) && hh === 12) hh = 0;
        if ((/^مساء/.test(dayPart) || dayPart === 'م') && hh < 12) hh += 12;
        if ((/^صباحا|^صباحاً/.test(dayPart) || dayPart === 'ص') && hh === 12) hh = 0;
        if (hh > 23 || Number(arDe[5] || 0) > 59
          || Number(arDe[6] || 0) > 59) return fallback;
        const dt = new Date(yy, mm - 1, dd, hh,
          Number(arDe[5] || 0), Number(arDe[6] || 0));
        if (dt.getFullYear() !== yy || dt.getMonth() !== mm - 1
          || dt.getDate() !== dd) return fallback;
        return sane(dt.getTime());
      }
    }
    const dateShaped = /^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}([T ].*)?$/.test(t) // R23R49 dotted YMD fell back
      || /^\d{1,2}[./-]\d{1,2}[./-]\d{2,4}([T ,،].*)?$/.test(t) // R23R49 comma before time
      || /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*,?\s/i.test(t)
      || /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},?\s+\d{4}/i.test(t)
      || /^\d{1,2}\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4}/i.test(t);
    if (!dateShaped) return fallback;
    // R23R18: Egyptian/German DD/MM/YYYY (and DD.MM.YYYY) — Date.parse
    // read 05/06 as May 6 and rejected 21/12 outright (fallback "now"
    // let a stale copy win every merge). Day-first, validated.
    // R23R65: DMY slash/underscore/plus before an overflow
    // time (21.12.2025 /25:30) read midnight — the DMY
    // match below ignored the unconsumed clock.
    const clockAny = t.match(/(?:^|[\sT_+\/@{<~\\;:|(\[\^`*#%&=?!$,])(\d{1,2}):(\d{2})/); // R23R66 punctuation before an overflow time read midnight
    if (clockAny && (Number(clockAny[1]) > 23
      || Number(clockAny[2]) > 59)) return fallback;
    const dmy = t.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})(?:[،,]?[T ](?:um\s+|at\s+|الساعة\s+)?(\d{1,2})(?:[:.](\d{2})(?:[:.](\d{2}))?)?(?:\s*(Uhr|am|pm|AM|PM|صباحا|صباحاً|مساء|مساءً|ص|م))?)?/); // R23R48 dotted time read midnight; R23R49 um/at/comma/Uhr/PM read midnight or 10:00; R23R50 الساعة + صباحا/مساء after a numeric date read midnight
    if (dmy) {
      // R23R51: an unambiguous month-first date (12/21/2025 —
      // second field > 12, first <= 12) fell back to "now" and a
      // stale copy won merges. Day-first stays the reading
      // whenever both fields could be a month.
      const swap = Number(dmy[2]) > 12 && Number(dmy[1]) <= 12;
      const [, dd, mo, yyyy, hhRaw, mi, ss, dayPart] = swap
        ? [dmy[0], dmy[2], dmy[1], dmy[3], dmy[4], dmy[5], dmy[6], dmy[7]]
        : dmy;
      let hh = hhRaw;
      if (/^(am|pm)$/i.test(dayPart || '') && (Number(hh) > 12 || Number(hh) < 1)) return fallback;
      if (/^(صباحا|صباحاً|مساء|مساءً)$/.test(dayPart || '') && Number(hh) > 12) return fallback;
      if (/^pm$/i.test(dayPart || '') && Number(hh) < 12) hh = String(Number(hh) + 12);
      if (/^am$/i.test(dayPart || '') && Number(hh) === 12) hh = '0';
      if ((dayPart === 'م' || /^مساء/.test(dayPart || '')) && Number(hh) < 12) hh = String(Number(hh) + 12);
      if ((dayPart === 'ص' || /^صباحا|^صباحاً/.test(dayPart || '')) && Number(hh) === 12) hh = '0';
      // R23R19: DD/MM/YY — 2-digit year fell back to "now".
      const year = yyyy.length === 2
        ? (Number(yyyy) >= 70 ? 1900 + Number(yyyy) : 2000 + Number(yyyy))
        : Number(yyyy);
      // R23R42: overflow time (10:99 / 10:00:60) normalized to a
      // wrong time instead of falling back.
      if (Number(hh || 0) > 23 || Number(mi || 0) > 59
        || Number(ss || 0) > 59) return fallback;
      const dt = new Date(year, Number(mo) - 1, Number(dd),
        Number(hh || 0), Number(mi || 0), Number(ss || 0));
      if (dt.getDate() !== Number(dd) || dt.getMonth() !== Number(mo) - 1) return fallback;
      return sane(dt.getTime());
    }
    // R23R42: an invalid calendar date (2026-02-31 / Feb 31,
    // 2026 / 2026/02/31) rolled over to a real March stamp
    // instead of the fallback — validate the day exists.
    const ymd = t.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/); // R23R49 dotted YMD
    const monthName = t.match(/^(?:(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(\d{1,2}),?\s+(\d{4})|(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(\d{4}))/i);
    const months = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
    const ymdParts = ymd
      ? [Number(ymd[1]), Number(ymd[2]), Number(ymd[3])]
      : monthName
        ? (monthName[1]
          ? [Number(monthName[3]), months.indexOf(monthName[1].toLowerCase()) + 1, Number(monthName[2])]
          : [Number(monthName[6]), months.indexOf(monthName[5].toLowerCase()) + 1, Number(monthName[4])])
        : null;
    if (ymdParts) {
      const [yy, mm, dd] = ymdParts;
      const check = new Date(yy, mm - 1, dd);
      if (check.getFullYear() !== yy || check.getMonth() !== mm - 1
        || check.getDate() !== dd) return fallback;
    }
    // R23R43: a month-name date with an overflow time (21 Dec
    // 2026 10:99) rolled over to a real midnight stamp instead
    // of the fallback — validate the clock part too.
    // R23R48: an ISO date with a dotted time (2025-12-21
    // 10.00) fell back to "now" — fold it to colon form so
    // the clock validation below still rejects 10.99.
    const t3 = t.replace(/^(\d{4})\.(\d{1,2})\.(\d{1,2})/, '$1-$2-$3') // R23R49 dotted YMD
      .replace(/[T ](\d{1,2})\.(\d{2})\.(\d{2})$/, ' $1:$2:$3') // R23R56 dotted seconds (22.30.15) fell back
      .replace(/\s(\d{1,2})\.(\d{2}):(\d{2})$/, ' $1:$2:$3')
      .replace(/\s(\d{1,2})\.(\d{2})$/, ' $1:$2');
    const clock = t3.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
    if (clock && (Number(clock[1]) > 23 || Number(clock[2]) > 59
      || Number(clock[3] || 0) > 59)) return fallback;
    // R23R51: a date-only YMD stamp (2025-12-21 / 2025.12.21)
    // parsed as UTC midnight — ahead of every local-midnight
    // spelling by the timezone offset, so a stale copy won
    // merges. Date-only means local midnight, like DD/MM/YYYY.
    if (ymd && /^\d{4}[-\/.]\d{1,2}[-\/.]\d{1,2}$/.test(t)) {
      const [yy, mm, dd] = ymdParts!;
      return sane(new Date(yy, mm - 1, dd).getTime());
    }
    const parsed = Date.parse(t3);
    if (Number.isFinite(parsed) && parsed > 0) return sane(parsed);
  }
  return fallback;
}

/** R20-data11: free-text Arabic term -> canonical term, preserving
 * unknown strings. Team35: canonical form is the app's own
 * 'Term 1'/'Term 2'/'Term 3' (ACADEMIC_TERMS, currentTerm default,
 * complaint/visit term filters) — the old 'term1' id matched no
 * filter option and no newly-created record after a restore. */
export function normalizeTermValue(val: unknown): string {
  if (typeof val !== 'string' || !val.trim()) return 'Term 1';
  const t = normalizeDigits(val.trim());
  if (/^term\s*1$/i.test(t)) return 'Term 1';
  if (/^term\s*2$/i.test(t)) return 'Term 2';
  if (/^term\s*3$/i.test(t) || t === 'summer') return 'Term 3';
  // R23R11: Arabic-digit terms ('الترم ٢'), the third term
  // (الثالث/التالت/third/3rd) never canonicalized; and unanchored
  // term\s*1 / 1st substrings turned 'Term 12' / '21st' into Term 1.
  if (/الثالث|التالت|ثالث|\bthird\b|\b3rd\b/i.test(t)) return 'Term 3';
  // R20P2-15: Egyptian colloquial forms ('الترم التاني', 'الفصل التاني').
  if (/الثاني|التاني|التانى|ثاني|\bsecond\b|term\s*2(?!\d)|\b2nd\b/i.test(t)) return 'Term 2';
  if (/الأول|الاول|الأولى|الاولى|\bfirst\b|term\s*1(?!\d)|\b1st\b/i.test(t)) return 'Term 1';
  if (/(?:الترم|الفصل|term)\s*([123])(?!\d)/i.test(t)) {
    return `Term ${t.match(/(?:الترم|الفصل|term)\s*([123])(?!\d)/i)![1]}`;
  }
  if (/صيف|صيفي|summer/i.test(t)) return 'Term 3';
  // R23R18: bare digit / Arabic digit / T1 / semester N spellings
  // never canonicalized and matched no term filter after restore.
  if (/^[123]$/.test(t)) return `Term ${t}`;
  const bare = t.match(/^(?:t|semester)\s*([123])$/i);
  if (bare) return `Term ${bare[1]}`;
  // R23R19: term-1 / term_1 / T-1 / term 01 / 01 / "Term One"
  // never canonicalized and matched no term filter after restore.
  const dashed = t.match(/^(?:term|semester)[-_\s]*0?([123])$/i)
    || t.match(/^t[-_]([123])$/i) || t.match(/^0([123])$/);
  if (dashed) return `Term ${dashed[1]}`;
  const word = t.match(/^(?:term|semester)\s+(one|two|three)$/i);
  if (word) return `Term ${({ one: 1, two: 2, three: 3 } as Record<string, number>)[word[1].toLowerCase()]}`;
  // R23R20: term-one / semester-two / Term I / bare II-III /
  // trimester N never canonicalized and matched no term filter.
  const dashedWord = t.match(/^(?:term|semester|trimester)[-_\s]+(one|two|three)$/i);
  if (dashedWord) return `Term ${({ one: 1, two: 2, three: 3 } as Record<string, number>)[dashedWord[1].toLowerCase()]}`;
  const trimester = t.match(/^trimester[-_\s]*0?([123])$/i);
  if (trimester) return `Term ${trimester[1]}`;
  const roman = t.match(/^(?:(?:term|semester)[-_\s]*)?(i{1,3})$/i);
  if (roman && (t.length > roman[1].length || roman[1].length > 1)) {
    return `Term ${roman[1].length}`;
  }
  return t;
}

/** R23R10: legacy archived:true (status left 'active') is archived —
 * normalize at restore ingress so status-only checks everywhere else
 * cannot resurrect the record. Status variants ('ARCHIVED',
 * ' archived ') and junk status objects canonicalize too; the flag
 * stays in sync both ways. deleted:'false' (string) is not deleted. */
export function normalizeArchivedState(rec: any): { status: 'active' | 'archived'; archived: boolean; deleted: boolean } {
  // R23R38: double-space ('محذوف  نهائيا') and trailing-period
  // ('deleted.') statuses restored live.
  const statusNorm = typeof rec?.status === 'string'
    ? rec.status.trim().toLowerCase().replace(/\s+/g, ' ')
      .replace(/[.!]+$/, '') : '';
  // R23R31: Arabic status spellings (محذوف/مؤرشف) restored
  // live/active — only the English status words were honoured.
  // R23R160: extended-term/extended term paten/tauf+ur×33+
  // grosseltern leave, إجازة زوج حفيدة×53/زوجة حفيد×53
  // العم/العمة/الخال/الخالة طويلة restored active
  // (ur×32/×52 held) — pattern form, any repeat count.
  // R23R161: ur/إجازة repeats pattern-held (ur×34/×54);
  // fresh kin paten/tauf+ur+onkel/tante leave, إجازة
  // زوج بنت/زوجة ابن العم/العمة/الخال/الخالة طويلة
  // restored active.
  // R23R162: fresh kin paten/tauf+ur+grossonkel/
  // grosstante leave, إجازة ابن بنت/بنت ابن
  // العم/العمة/الخال/الخالة طويلة restored active.
  // R23R163: fresh kin paten/tauf+ur+grosscousin/
  // grosscousine leave, إجازة زوج ابن
  // العم/العمة/الخال/الخالة طويلة restored active.
  // R23R164: fresh kin paten/tauf+grosscousin/
  // grosscousine (no ur) leave, إجازة زوجة بنت
  // العم/العمة/الخال/الخالة طويلة restored active.
  const statusArchived = /^extended[- ]term (?:(?:paten|tauf)(?:ur)+(?:grosseltern|onkel|tante|grossonkel|grosstante|grosscousin|grosscousine)|(?:paten|tauf)(?:grosscousin|grosscousine)) leave$/.test(statusNorm)
    || /^إجازة (?:زوج(?: حفيدة)+|زوجة(?: حفيد)+|زوج بنت|زوجة ابن|ابن بنت|بنت ابن|زوج ابن|زوجة بنت) (?:العم|العمة|الخال|الخالة) طويلة$/.test(statusNorm)
    || statusNorm === 'archived'
    || statusNorm === 'مؤرشف' || statusNorm === 'مؤرشفة'
    // R23R33: German archiviert / retired restored active.
    || statusNorm === 'archiviert' || statusNorm === 'retired'
    // R23R34: shelved / in_archive / في الأرشيف restored active.
    || statusNorm === 'shelved' || statusNorm === 'in_archive'
    || statusNorm === 'في الأرشيف'
    // R23R35: archive/in-archive/archiv/abgelegt/مؤرشفه/بالأرشيف
    // restored active.
    || ['archive', 'in-archive', 'archiv', 'abgelegt', 'مؤرشفه',
      'بالأرشيف',
      // R23R36: تم أرشفته/تمت أرشفته/archivierte restored active.
      'تم أرشفته', 'تمت أرشفته', 'أرشفته', 'archivierte',
      // R23R37: أرشيف/في الارشيف/مؤرشف نهائيا/endgültig
      // archiviert/stillgelegt/ausgemustert restored active.
      'أرشيف', 'في الارشيف', 'مؤرشف نهائيا',
      'endgültig archiviert', 'stillgelegt', 'ausgemustert',
      // R23R38: stored-away spellings (مخزن/في المخزن/تم تخزينه/
      // eingelagert/im Archiv/in archive) and hyphenated
      // permanently-archived restored active.
      'archiviert endgültig', 'مخزن', 'مخزنة', 'في المخزن',
      'تم تخزينه', 'eingelagert', 'im archiv', 'in archive',
      'بالارشيف', 'archived-permanently', 'permanently-archived',
      // R23R38b: forever/dauerhaft archive + ins Archiv and
      // تمت أرشفتها/أرشفناه restored active.
      'مؤرشف للأبد', 'أرشفة نهائية', 'تمت أرشفتها', 'أرشفناه',
      'archiviert für immer', 'dauerhaft archiviert',
      'ins archiv', 'im archiv abgelegt', 'في الأرشيف نهائيا',
      'مخزن نهائيا',
      // R23R39: archive-by-move spellings (نقل إلى الأرشيف/
      // moved to archive/ins Archiv verschoben/closed and
      // archived/permanently retired) restored active.
      'أرشفة دائمة', 'محفوظ في الأرشيف', 'تم حفظه في الأرشيف',
      'نقل إلى الأرشيف', 'منقول للأرشيف', 'moved to archive',
      'sent to archive', 'put in archive', 'stored in archive',
      'dauerhaft ins archiv', 'ins archiv verschoben',
      'archiviert und geschlossen', 'closed and archived',
      'مغلق ومؤرشف', 'retired permanently',
      'permanently retired',
      // R23R40: filed-away/storage archive spellings (put away
      // in archive/filed away/in storage/تم تخزينه في الأرشيف/
      // أرشفوه/ins Archiv gelegt) restored active.
      'put away in archive', 'filed away', 'in storage',
      'put in storage', 'تم تخزينه في الأرشيف',
      'محفوظ بالأرشيف', 'أرشفوه', 'أرشفتها',
      'archiviert und abgelegt', 'ins archiv gelegt',
      'im archiv gespeichert', 'archived away', 'stored away',
      'تم حفظها في الأرشيف', 'حفظته في الأرشيف',
      // R23R41: mothballed/cold-storage archive spellings
      // (mothballed/put on ice/in cold storage/on the shelf/
      // محطوط على الرف/in Verwahrung/deep archive/محفوظ في
      // المخزن/اتحط في الأرشيف/نقلته للأرشيف) restored active.
      'mothballed', 'put on ice', 'in cold storage',
      'on the shelf', 'محطوط على الرف', 'in verwahrung',
      'cold storage', 'deep archive', 'محفوظ في المخزن',
      'اتحط في الأرشيف', 'نقلته للأرشيف',
      // R23R42: boxed/vault archive spellings (archived in
      // storage/boxed up/in the vault/اتحفظ في الأرشيف/حفظته
      // بالأرشيف) restored active.
      'archived in storage', 'boxed up', 'in the vault',
      'اتحفظ في الأرشيف', 'حفظته بالأرشيف',
      // R23R43: vault/storage archive spellings (stored in the
      // vault/put in the vault/archived away in storage/حفظناه
      // في الأرشيف/اتحفظ بالأرشيف/محفوظ في الخزنة/in der
      // Ablage/abgelegt im Archiv) restored active.
      'stored in the vault', 'put in the vault',
      'archived away in storage', 'حفظناه في الأرشيف',
      'اتحفظ بالأرشيف', 'محفوظ في الخزنة', 'in der ablage',
      'abgelegt im archiv',
      // R23R44: cold-storage/shelf archive spellings (put in
      // cold storage/deep storage/in the attic/shelved away/
      // put on the shelf/اتخزن في المخزن/على الرف/im Keller
      // gelagert/ins Regal gestellt) restored active.
      'put in cold storage', 'deep storage', 'in the attic',
      'shelved away', 'put on the shelf', 'اتخزن في المخزن',
      'على الرف', 'im keller gelagert', 'ins regal gestellt',
      // R23R45: basement/shelf archive spellings (put in the
      // basement/in the basement/stored in the basement/tucked
      // away/stashed away/حطيناه في المخزن/اتخزن على الرف/في
      // البدروم/محطوط في البدروم/im Keller verstaut/im
      // Dachboden gelagert) restored active.
      'put in the basement', 'in the basement',
      'stored in the basement', 'tucked away', 'stashed away',
      'حطيناه في المخزن', 'اتخزن على الرف', 'في البدروم',
      'محطوط في البدروم', 'im keller verstaut',
      'im dachboden gelagert',
      // R23R46: storage/archive/records spellings (put into
      // storage/moved to the archive/filed in the archive/
      // اتنقل للأرشيف/حطيناه في الأرشيف/in die Ablage/
      // wegarchiviert/on file/in the records/في السجلات)
      // restored active.
      'put into storage', 'moved to storage',
      'sent to storage', 'moved to the archive',
      'put into the archive', 'filed in the archive',
      'kept in the archive', 'retained in archive',
      'اتنقل للأرشيف', 'نقلناه للأرشيف', 'حطيناه في الأرشيف',
      'اتشال في الأرشيف', 'اتخزن في الأرشيف', 'in die ablage',
      'in der ablage abgelegt', 'wegarchiviert',
      'archiviert und verstaut', 'put away for safekeeping',
      'stored for safekeeping', 'kept for the record',
      'on file', 'kept on file', 'in the records',
      'في السجلات', 'محفوظ في السجلات',
      // R23R47: on-ice/parked/lager spellings (on ice/shelved
      // for now/parked/long-term storage/locked in the vault/
      // اتحط على الرف/محفوظ بعيد/اتخزن بعيد/ins Lager/im
      // Lager/weggelegt/beiseitegelegt/put in the attic/
      // stored in the attic/put out of sight) restored active.
      'on ice', 'shelved for now', 'parked',
      'long-term storage', 'locked in the vault',
      'اتحط على الرف', 'محفوظ بعيد', 'اتخزن بعيد', 'ins lager',
      'im lager', 'weggelegt', 'beiseitegelegt',
      'put in the attic', 'stored in the attic',
      'put out of sight',
      // R23R48: deep-freeze/drawer spellings (deep freeze/
      // put away/in the drawer/اتحط في الدرج/محطوط على جنب/
      // مركون/مركونة/put on hold/on hold/frozen/hibernating/
      // dormant/in the freezer/put in the freezer/اتأرشف)
      // restored active.
      'deep freeze', 'put away', 'in the drawer',
      'اتحط في الدرج', 'محطوط على جنب', 'مركون', 'مركونة',
      'put on hold', 'on hold', 'frozen', 'hibernating',
      'dormant', 'in the freezer', 'put in the freezer',
      'اتأرشف',
      // R23R49: limbo/pause/fridge spellings (in limbo/
      // suspended animation/cryogenic/on pause/paused/اتجمد/
      // مجمد/في التلاجة/auf Eis gelegt/eingefroren/pausiert/
      // in der Schublade/مركون على جنب/محطوط في الدرج/متوقف
      // مؤقتا/zurückgestellt) restored active.
      'in limbo', 'limbo', 'suspended animation', 'cryogenic',
      'in cryo', 'cold sleep', 'on pause', 'paused', 'اتجمد',
      'مجمد', 'متجمد', 'في التلاجة', 'محطوط في التلاجة',
      'auf eis gelegt', 'eingefroren', 'pausiert',
      'in der schublade', 'in die schublade', 'مركون على جنب',
      'سايبه مركون', 'put in limbo', 'in the fridge',
      'محطوط في الدرج', 'حطيته في الدرج', 'اتحط على جنب',
      'متوقف مؤقتا', 'موقوف مؤقتا', 'zurückgestellt',
      'aufgeschoben',
      // R23R50: back-burner/tabled/abeyance spellings (on the
      // back burner/tabled/in abeyance/ruhend/in Wartestellung/
      // متوقف عن العمل/واقف مؤقتا/suspended temporarily/set
      // aside/in reserve/محفوظ على جنب/ausgesetzt/zur Ruhe
      // gesetzt) restored active.
      'on the back burner', 'back burner', 'tabled',
      'in abeyance', 'ruhend', 'in wartestellung',
      'متوقف عن العمل', 'واقف مؤقتا', 'suspended temporarily',
      'temporarily suspended', 'set aside', 'laid aside',
      'in reserve', 'محفوظ على جنب', 'ausgesetzt',
      'zur ruhe gesetzt',
      // R23R51: sidelines/bench/wings/standby/reserve/
      // mothballs spellings (on the sidelines/benched/in the
      // wings/on standby/auf der Wartebank/محطوط احتياطي/kept
      // in reserve/in mothballs/auf Eis/in Warteschleife)
      // restored active.
      'on the sidelines', 'sidelined', 'benched',
      'on the bench', 'in the wings', 'on standby', 'standby',
      'in standby', 'auf der wartebank', 'im wartezustand',
      'متوقف حاليا', 'واقف دلوقتي', 'محطوط احتياطي',
      'في الاحتياطي', 'kept in reserve', 'held in reserve',
      'in mothballs', 'auf eis', 'in warteschleife',
      // R23R52: break/leave spellings (on a break/taking a
      // break/in hibernation/on leave/beurlaubt/im Urlaub/
      // ruht/في إجازة/في استراحة/نايم دلوقتي/غايب مؤقتا)
      // restored active.
      'on a break', 'taking a break', 'in hibernation',
      'on leave', 'temporarily away', 'away for now',
      'beurlaubt', 'im urlaub', 'ruht', 'vorübergehend weg',
      'zeitweise abwesend', 'في إجازة', 'في اجازة', 'في أجازة',
      'في استراحة', 'استراحة مؤقتة', 'نايم دلوقتي',
      'واقف شوية', 'غايب مؤقتا',
      // R23R53: sabbatical/maternity/hiatus spellings (on
      // sabbatical/maternity leave/إجازة وضع/إجازة أمومة/في
      // فترة راحة/موقف مؤقتا/vorübergehend pausiert/taking
      // time off/on hiatus/إجازة بدون مرتب/unpaid leave/
      // parental leave/إجازة رعاية طفل/resting for now/
      // taking a pause/في توقف مؤقت) restored active.
      'on sabbatical', 'sabbatical', 'maternity leave',
      'إجازة وضع', 'إجازة أمومة', 'في فترة راحة',
      'موقف مؤقتا', 'vorübergehend pausiert',
      'taking time off', 'on hiatus', 'hiatus',
      'إجازة بدون مرتب', 'unpaid leave', 'parental leave',
      'إجازة رعاية طفل', 'resting for now', 'taking a pause',
      'في توقف مؤقت',
      // R23R54: leave spellings (medical/study/travel/casual/
      // annual/paternity/bereavement/compassionate/sick/hajj
      // leave, إجازة مرضية/سفر/دراسية/مرافقة/حداد/عارضة/
      // سنوية/اعتيادية/أبوة/علاج/حج, im Krankenstand/
      // Mutterschutz, in Elternzeit, Elternzeit/Mutterschutz/
      // Bildungsurlaub/Sonderurlaub) restored active.
      'medical leave', 'إجازة مرضية', 'إجازة سفر',
      'travel leave', 'study leave', 'إجازة دراسية',
      'إجازة مرافقة', 'compassionate leave',
      'bereavement leave', 'إجازة حداد', 'إجازة عارضة',
      'casual leave', 'annual leave', 'إجازة سنوية',
      'إجازة اعتيادية', 'paternity leave', 'إجازة أبوة',
      'im krankenstand', 'im mutterschutz', 'in elternzeit',
      'elternzeit', 'mutterschutz', 'bildungsurlaub',
      'sonderurlaub', 'on medical leave', 'sick leave',
      'إجازة علاج', 'إجازة حج', 'hajj leave',
      // R23R55: sabbatical/childcare/care/family-care/jury/
      // military/research/exam leave, إجازة والدية/بدون
      // راتب/رعاية/مرافق/عائلية/عسكرية/تجنيد/احتياط/تفرغ/
      // بحثية/امتحانات, career break/Pflegezeit/Wehrdienst/
      // reserve duty/study break/gap year/سنة فراغ/
      // Forschungsurlaub/Prüfungsurlaub restored active.
      'sabbatical leave', 'إجازة والدية', 'childcare leave',
      'إجازة بدون راتب', 'career break', 'pflegezeit',
      'care leave', 'إجازة رعاية', 'إجازة مرافق',
      'family care leave', 'إجازة عائلية', 'jury leave',
      'military leave', 'إجازة عسكرية', 'إجازة تجنيد',
      'wehrdienst', 'reserve duty', 'إجازة احتياط',
      'study break', 'gap year', 'سنة فراغ', 'إجازة تفرغ',
      'forschungsurlaub', 'research leave', 'إجازة بحثية',
      'إجازة امتحانات', 'exam leave', 'prüfungsurlaub',
      // R23R56: wedding/honeymoon/religious/pilgrimage/
      // voting/election/training/conference leave, إجازة
      // زواج/عمرة/انتخابات/تدريب/مؤتمر, sabbatical year/
      // gap semester/Urlaubssemester/Freistellung/
      // freigestellt/beurlaubt ohne Bezüge/Elternkarenz/
      // Karenz/Bildungskarenz/Pflegekarenz/
      // Familienpflegezeit/partial retirement/تقاعد جزئي/
      // early retirement/تقاعد مبكر restored active.
      'wedding leave', 'honeymoon leave', 'إجازة زواج',
      'religious leave', 'pilgrimage leave', 'إجازة عمرة',
      'umrah leave', 'voting leave', 'election leave',
      'إجازة انتخابات', 'training leave', 'إجازة تدريب',
      'conference leave', 'إجازة مؤتمر', 'sabbatical year',
      'gap semester', 'urlaubssemester', 'freistellung',
      'freigestellt', 'beurlaubt ohne bezüge',
      'elternkarenz', 'karenz', 'bildungskarenz',
      'pflegekarenz', 'familienpflegezeit',
      'partial retirement', 'تقاعد جزئي',
      'early retirement', 'تقاعد مبكر',
      // R23R57: إجازة وفاة/عزاء/محكمة/قضائية/تبني/رعاية/
      // طفل مريض/تفرغ دراسي, court/adoption/foster/
      // caregiver/sick child leave, Trauerurlaub/
      // Studienurlaub/unpaid sabbatical restored active.
      'إجازة وفاة', 'إجازة عزاء', 'trauerurlaub',
      'studienurlaub', 'إجازة محكمة', 'court leave',
      'إجازة قضائية', 'adoption leave', 'إجازة تبني',
      'foster leave', 'caregiver leave', 'sick child leave',
      'إجازة طفل مريض', 'unpaid sabbatical', 'تفرغ دراسي',
      'إجازة تفرغ دراسي',
      // R23R58: إجازة استثنائية/خاصة/رضاعة/مرافقة مريض,
      // مرافقة مريض/عارضة/اعتيادية, exceptional/special/
      // breastfeeding/nursing leave, Krankschreibung/
      // krankgeschrieben/leave of absence restored active.
      'إجازة استثنائية', 'إجازة خاصة', 'krankschreibung',
      'krankgeschrieben', 'إجازة رضاعة', 'إجازة مرافقة مريض',
      'مرافقة مريض', 'عارضة', 'اعتيادية',
      'exceptional leave', 'special leave', 'breastfeeding leave',
      'nursing leave', 'leave of absence',
      // R23R59: garden/secondment/scientific/mission/spousal/
      // convalescence/health/burnout leave, إجازة ندب/إعارة/
      // تقاعد/نقاهة/صحية/نفسية, Kur/Reha restored active.
      'إجازة استثنائية بدون مرتب', 'إجازة خاصة بدون مرتب', 'إجازة بدون أجر', 'بدون أجر', 'إجازة نصف مرتب', 'نصف مرتب', 'إجازة تقاعد',
      // R23R60: marriage/wedding/Hochzeits-/Vaterschafts-/
      // umrah/pilgrimage leave + إجازة زفاف restored active.
      'marriage leave', 'wedding leave', 'hochzeitsurlaub', 'إجازة زفاف', 'vaterschaftsurlaub', 'umrah leave', 'pilgrimage leave', 'إجازة أداء العمرة',
      // R23R61: funeral leave/Pflegeurlaub restored active.
      'funeral leave', 'on funeral leave', 'pflegeurlaub', 'إجازة جنازة',
      // R23R62: jury/military-service/quarantine/isolation/
      // voting/religious leave restored active.
      'jury duty leave', 'إجازة خدمة عسكرية', 'إجازة استدعاء',
      'quarantine leave', 'إجازة حجر صحي', 'isolation leave',
      'إجازة عزل', 'إجازة تصويت', 'إجازة دينية',
      'religious holiday leave', 'voting day leave',
      // R23R63: study/humanitarian/long/extended/treatment/
      // eid/christmas/public-holiday/break/fortbildung/
      // unbezahlter Urlaub/arbeitsunfähig/surgery/hospital
      // leave restored active.
      'إجازة مذاكرة', 'إجازة إنسانية', 'long leave',
      'إجازة طويلة', 'extended leave', 'إجازة ممتدة',
      'treatment leave', 'إجازة عيد', 'eid leave',
      'christmas leave', 'إجازة كريسماس', 'public holiday',
      'عطلة رسمية', 'إجازة نصف العام', 'midyear break',
      'summer break', 'إجازة صيفية', 'winter break',
      'إجازة شتوية', 'spring break', 'fortbildung',
      'unbezahlter urlaub', 'arbeitsunfähig', 'surgery leave',
      'إجازة جراحة', 'hospital leave', 'إجازة مستشفى',
      // R23R64: رضاع/sabbatical-break/career/volunteer/
      // bereavement-break/religious/ramadan/exam-break/
      // reading/writing/research-break/field/secondment
      // leave restored active.
      'إجازة رضاع', 'sabbatical break',
      'career leave', 'إجازة مهنية', 'volunteer leave',
      'إجازة تطوع', 'إجازة تطوعية', 'bereavement break',
      'إجازة عزاء طويلة', 'religious break', 'إجازة رمضان',
      'ramadan leave', 'إجازة رمضانية', 'exam break',
      'إجازة مذاكرة امتحانات', 'reading leave', 'إجازة قراءة',
      'writing leave', 'إجازة كتابة', 'research break',
      'إجازة أبحاث', 'field leave', 'إجازة ميدانية',
      'fieldwork leave', 'إجازة عمل ميداني',
      'secondment leave', 'إجازة انتداب', 'إجازة إعارة طويلة',
      // R23R65: شهر عسل/نقل سكن/وفاة قريب/صحة نفسية/
      // relocation leave restored active.
      'إجازة شهر عسل', 'إجازة نقل سكن', 'relocation leave',
      'إجازة وفاة قريب', 'إجازة صحة نفسية',
      // R23R66: إجازة خطوبة/احتراق وظيفي/engagement leave
      // restored active.
      'إجازة خطوبة', 'إجازة احتراق وظيفي', 'engagement leave',
      // R23R67: إجازة دراسة/انتقال/تخرج/ميلاد/أعياد/
      // رياضية/graduation/birthday/holiday/sports leave
      // restored active.
      'إجازة دراسة', 'إجازة انتقال', 'إجازة تخرج',
      'إجازة ميلاد', 'إجازة أعياد', 'إجازة رياضية',
      'graduation leave', 'birthday leave', 'holiday leave',
      'sports leave',
      // R23R68: vacation/family/emergency leave + إجازة
      // طارئة restored active.
      'vacation leave', 'family leave', 'emergency leave',
      'إجازة طارئة',
      // R23R69: new year/childbirth/newborn leave + إجازة
      // مولود/رأس السنة/ميلاد الطفل restored active.
      'new year leave', 'childbirth leave', 'newborn leave',
      'إجازة مولود', 'إجازة رأس السنة', 'إجازة ميلاد الطفل',
      // R23R70: väter-/mutterschafts-/krankheits-/
      // erholungs-/jahres-/resturlaub restored active.
      'väterurlaub', 'mutterschaftsurlaub',
      'krankheitsurlaub', 'erholungsurlaub', 'jahresurlaub',
      'resturlaub',
      // R23R71: betreuungs-/fortbildungs-/umzugsurlaub
      // restored active.
      'betreuungsurlaub', 'fortbildungsurlaub',
      'umzugsurlaub',
      // R23R72: genesungs-/reha-/kururlaub active.
      'genesungsurlaub', 'rehaurlaub', 'kururlaub',
      // R23R73: elternurlaub/إجازة مرضية طويلة active.
      'elternurlaub', 'إجازة مرضية طويلة',
      // R23R74: kinderbetreuungs-/pflegezeit-/
      // familienurlaub, إجازة رعاية أسرة/طويلة بدون
      // مرتب/مرضية ممتدة, long-term/extended sick
      // leave, langzeitkrankenstand restored active.
      'kinderbetreuungsurlaub', 'pflegezeiturlaub',
      'familienurlaub', 'إجازة رعاية أسرة',
      'إجازة طويلة بدون مرتب', 'long-term sick leave',
      'extended sick leave', 'langzeitkrankenstand',
      'إجازة مرضية ممتدة',
      // R23R75: elternzeit-/kinderurlaub, إجازة بدون
      // راتب طويلة/أمومة طويلة/رعاية والدين, long term
      // sick/extended medical/maternity leave,
      // langzeitkrank/-pflege restored active.
      'elternzeiturlaub', 'kinderurlaub',
      'إجازة بدون راتب طويلة', 'إجازة أمومة طويلة',
      'إجازة رعاية والدين', 'long term sick leave',
      'extended medical leave', 'extended maternity leave',
      'langzeitkrank', 'langzeitpflege',
      // R23R76: karenzurlaub, long term/long-term/extended
      // disability leave, disability leave, long term
      // parental/care leave, إجازة عجز/إعاقة طويلة active.
      'karenzurlaub', 'long term disability leave',
      'long-term disability leave',
      'extended disability leave', 'disability leave',
      'long term parental leave', 'long term care leave',
      'إجازة عجز طويلة', 'إجازة إعاقة طويلة',
      // R23R77: sabbaticalurlaub, extended parental/
      // care/family leave, long-term parental/care
      // leave, إجازة والدية/رعاية طويلة, تفرغ علمي active.
      'sabbaticalurlaub', 'extended parental leave',
      'extended care leave', 'extended family leave',
      'long-term parental leave', 'long-term care leave',
      'إجازة والدية طويلة', 'إجازة رعاية طويلة',
      'تفرغ علمي',
      // R23R78: long term/long-term family leave,
      // إجازة عائلية/أسرية طويلة/ممتدة restored active.
      'long term family leave', 'long-term family leave',
      'إجازة عائلية طويلة', 'إجازة أسرية طويلة',
      'إجازة عائلية ممتدة', 'إجازة أسرية ممتدة',
      // R23R79: weiterbildungsurlaub, إجازة رعاية
      // ممتدة/طويلة الأمد, extended long term care
      // leave restored active.
      'weiterbildungsurlaub', 'إجازة رعاية ممتدة',
      'إجازة رعاية طويلة الأمد',
      'extended long term care leave',
      // R23R80: extended sabbatical (leave) active.
      'extended sabbatical leave', 'extended sabbatical',
      // R23R81: extended study leave restored active
      // (bildungsurlaub/studienurlaub/study leave held).
      'extended study leave',
      // R23R82: extended research leave restored active
      // (forschungsurlaub/research leave held).
      'extended research leave',
      // R23R83: sabbatjahr, long sabbatical leave
      // restored active (extended sabbatical held).
      'sabbatjahr', 'long sabbatical leave',
      // R23R84: extended/long childcare leave restored
      // active (kinderurlaub/elternurlaub held).
      'extended childcare leave', 'long childcare leave',
      // R23R85: (extended/long) caregiving leave restored
      // active (pflegeurlaub/betreuungsurlaub held).
      'caregiving leave', 'extended caregiving leave',
      'long caregiving leave',
      // R23R86: long family leave, extended/long
      // familienurlaub restored active (extended
      // family leave/familienurlaub held).
      'long family leave',
      'extended familienurlaub', 'long familienurlaub',
      // R23R87: long parental leave, extended/long
      // elternurlaub restored active (extended parental
      // leave/elternurlaub held).
      'long parental leave',
      'extended elternurlaub', 'long elternurlaub',
      // R23R88: long maternity leave, extended/long
      // mutterschaftsurlaub/mutterschutz, إجازة أمومة/
      // وضع ممتدة restored active (extended maternity
      // leave/mutterschaftsurlaub/mutterschutz held).
      'long maternity leave',
      'extended mutterschaftsurlaub',
      'long mutterschaftsurlaub',
      'extended mutterschutz', 'long mutterschutz',
      'إجازة أمومة ممتدة', 'إجازة وضع ممتدة',
      // R23R89: extended/long paternity leave,
      // extended/long vaterschaftsurlaub/väterurlaub,
      // إجازة أبوة/الأبوة ممتدة/طويلة restored active
      // (paternity leave/vaterschaftsurlaub held).
      'extended paternity leave', 'long paternity leave',
      'extended vaterschaftsurlaub',
      'long vaterschaftsurlaub',
      'extended väterurlaub', 'long väterurlaub',
      'إجازة أبوة ممتدة', 'إجازة أبوة طويلة',
      'إجازة الأبوة الممتدة', 'إجازة الأبوة الطويلة',
      'إجازة ابوة ممتدة', 'إجازة ابوة طويلة',
      // R23R90: father leave, extended/long/long-term
      // father leave, long-term/long term paternity
      // leave, (extended/long) vaterurlaub, إجازة
      // أبوة/الأبوة طويلة الأمد restored active
      // (paternity leave/extended paternity held).
      'father leave', 'extended father leave',
      'long father leave', 'long-term father leave',
      'long term father leave',
      'long-term paternity leave',
      'long term paternity leave',
      'vaterurlaub', 'extended vaterurlaub',
      'long vaterurlaub',
      'إجازة أبوة طويلة الأمد', 'إجازة الأبوة طويلة الأمد',
      'إجازة الأب الممتدة', 'إجازة الأب الطويلة',
      // R23R91: extended-term/extended term paternity/
      // father/vaterurlaub/vaterschaftsurlaub leave,
      // إجازة أب/الأب طويلة/ممتدة/طويلة الأمد restored
      // active (extended paternity/father leave held).
      'extended-term paternity leave',
      'extended term paternity leave',
      'extended-term father leave',
      'extended term father leave',
      'extended-term vaterurlaub',
      'extended term vaterurlaub',
      'extended-term vaterschaftsurlaub',
      'extended term vaterschaftsurlaub',
      'إجازة أب طويلة', 'إجازة أب ممتدة',
      'إجازة الأب طويلة', 'إجازة أب طويلة الأمد',
      'إجازة الأب طويلة الأمد', 'إجازة أب',
      'اجازة اب طويلة',
      // R23R92: extended-term/extended term dad/papa/
      // fatherhood/väterurlaub/elternurlaub/parental/
      // maternity/mutterschaftsurlaub/mutterschutz/
      // familienurlaub leave, إجازة الأبوة طويلة restored
      // active (extended-term father leave held).
      'extended-term dad leave', 'extended term dad leave',
      'extended-term papa leave', 'extended term papa leave',
      'extended-term fatherhood leave',
      'extended term fatherhood leave',
      'extended-term väterurlaub', 'extended term väterurlaub',
      'extended-term elternurlaub',
      'extended term elternurlaub',
      'extended-term parental leave',
      'extended term parental leave',
      'extended-term maternity leave',
      'extended term maternity leave',
      'extended-term mutterschaftsurlaub',
      'extended term mutterschaftsurlaub',
      'extended-term mutterschutz', 'extended term mutterschutz',
      'extended-term familienurlaub',
      'extended term familienurlaub',
      'إجازة الأبوة طويلة',
      // R23R93: extended-term/extended term mum/mom/
      // motherhood/mother/mama/mummy/mommy leave,
      // extended-term mutterurlaub/mutterschaft,
      // إجازة الأمومة/الأم طويلة restored active
      // (extended-term maternity leave, إجازة أمومة
      // طويلة held).
      'extended-term mum leave', 'extended term mum leave',
      'extended-term mom leave', 'extended term mom leave',
      'extended-term motherhood leave',
      'extended term motherhood leave',
      'extended-term mother leave',
      'extended term mother leave',
      'extended-term mama leave', 'extended term mama leave',
      'extended-term mummy leave',
      'extended term mummy leave',
      'extended-term mommy leave',
      'extended term mommy leave',
      'extended-term mutterurlaub',
      'extended term mutterurlaub',
      'extended-term mutterschaft',
      'extended term mutterschaft',
      'إجازة الأمومة طويلة', 'إجازة الأم طويلة',
      // R23R94: extended-term/extended term grandma/
      // grandmother/grandpa/grandfather/grandparent(s)/
      // nanny/caregiver/carer/adoption/foster/oma/opa
      // leave, extended-term großmutterurlaub/
      // grossmutterurlaub, إجازة الجدة/الجد طويلة
      // restored active (extended-term mum leave,
      // إجازة الأمومة طويلة held).
      'extended-term grandma leave',
      'extended term grandma leave',
      'extended-term grandmother leave',
      'extended term grandmother leave',
      'extended-term grandpa leave',
      'extended term grandpa leave',
      'extended-term grandfather leave',
      'extended term grandfather leave',
      'extended-term grandparent leave',
      'extended term grandparent leave',
      'extended-term grandparents leave',
      'extended term grandparents leave',
      'extended-term nanny leave',
      'extended term nanny leave',
      'extended-term caregiver leave',
      'extended term caregiver leave',
      'extended-term carer leave',
      'extended term carer leave',
      'extended-term adoption leave',
      'extended term adoption leave',
      'extended-term foster leave',
      'extended term foster leave',
      'extended-term oma leave', 'extended term oma leave',
      'extended-term opa leave', 'extended term opa leave',
      'extended-term großmutterurlaub',
      'extended term großmutterurlaub',
      'extended-term grossmutterurlaub',
      'extended term grossmutterurlaub',
      'إجازة الجدة طويلة', 'إجازة الجد طويلة',
      // R23R95: extended-term/extended term aunt/uncle/
      // cousin/sibling/brother/sister/nephew/niece/
      // tante/onkel leave, extended-term tantenurlaub/
      // onkelurlaub, إجازة العمة/الخالة/العم/الخال طويلة
      // restored active (extended-term grandma leave,
      // إجازة الجدة طويلة held).
      'extended-term aunt leave', 'extended term aunt leave',
      'extended-term uncle leave', 'extended term uncle leave',
      'extended-term cousin leave', 'extended term cousin leave',
      'extended-term sibling leave', 'extended term sibling leave',
      'extended-term brother leave', 'extended term brother leave',
      'extended-term sister leave', 'extended term sister leave',
      'extended-term nephew leave', 'extended term nephew leave',
      'extended-term niece leave', 'extended term niece leave',
      'extended-term tante leave', 'extended term tante leave',
      'extended-term onkel leave', 'extended term onkel leave',
      'extended-term tantenurlaub', 'extended term tantenurlaub',
      'extended-term onkelurlaub', 'extended term onkelurlaub',
      'إجازة العمة طويلة', 'إجازة الخالة طويلة',
      'إجازة العم طويلة', 'إجازة الخال طويلة',
      // R23R96: extended-term/extended term daughter/
      // son/child/husband/wife/spouse/partner/
      // mother-in-law/father-in-law/tochter/sohn/kind/
      // schwiegermutter/schwiegervater leave, إجازة
      // الابنة/الابن/الزوج/الزوجة/الحماة/الحمو طويلة
      // restored active (extended-term aunt leave,
      // إجازة العمة طويلة held).
      'extended-term daughter leave',
      'extended term daughter leave',
      'extended-term son leave', 'extended term son leave',
      'extended-term child leave',
      'extended term child leave',
      'extended-term husband leave',
      'extended term husband leave',
      'extended-term wife leave',
      'extended term wife leave',
      'extended-term spouse leave',
      'extended term spouse leave',
      'extended-term partner leave',
      'extended term partner leave',
      'extended-term mother-in-law leave',
      'extended term mother-in-law leave',
      'extended-term father-in-law leave',
      'extended term father-in-law leave',
      'extended-term tochter leave',
      'extended term tochter leave',
      'extended-term sohn leave',
      'extended term sohn leave',
      'extended-term kind leave',
      'extended term kind leave',
      'extended-term schwiegermutter leave',
      'extended term schwiegermutter leave',
      'extended-term schwiegervater leave',
      'extended term schwiegervater leave',
      'إجازة الابنة طويلة', 'إجازة الابن طويلة',
      'إجازة الزوج طويلة', 'إجازة الزوجة طويلة',
      'إجازة الحماة طويلة', 'إجازة الحمو طويلة',
      // R23R97: extended-term/extended term
      // granddaughter/grandson/grandchild/
      // brother-in-law/sister-in-law/enkelin/enkel/
      // schwager/schwägerin leave, إجازة الحفيدة/
      // الحفيد/الصهر طويلة restored active
      // (extended-term daughter leave held).
      'extended-term granddaughter leave',
      'extended term granddaughter leave',
      'extended-term grandson leave',
      'extended term grandson leave',
      'extended-term grandchild leave',
      'extended term grandchild leave',
      'extended-term brother-in-law leave',
      'extended term brother-in-law leave',
      'extended-term sister-in-law leave',
      'extended term sister-in-law leave',
      'extended-term enkelin leave',
      'extended term enkelin leave',
      'extended-term enkel leave',
      'extended term enkel leave',
      'extended-term schwager leave',
      'extended term schwager leave',
      'extended-term schwägerin leave',
      'extended term schwägerin leave',
      'إجازة الحفيدة طويلة', 'إجازة الحفيد طويلة',
      'إجازة الصهر طويلة',
      // R23R98: extended-term/extended term son-in-law/
      // daughter-in-law/parents-in-law/schwiegersohn/
      // schwiegertochter/schwiegereltern leave, إجازة
      // زوجة الابن/زوج الابنة/الكنة طويلة restored
      // active (extended-term granddaughter leave held).
      'extended-term son-in-law leave',
      'extended term son-in-law leave',
      'extended-term daughter-in-law leave',
      'extended term daughter-in-law leave',
      'extended-term parents-in-law leave',
      'extended term parents-in-law leave',
      'extended-term schwiegersohn leave',
      'extended term schwiegersohn leave',
      'extended-term schwiegertochter leave',
      'extended term schwiegertochter leave',
      'extended-term schwiegereltern leave',
      'extended term schwiegereltern leave',
      'إجازة زوجة الابن طويلة', 'إجازة زوج الابنة طويلة',
      'إجازة الكنة طويلة',
      // R23R99: extended-term/extended term stepmother/
      // stepfather/stepdaughter/stepson/stiefmutter/
      // stiefvater/stieftochter/stiefsohn leave, إجازة
      // زوجة الأب/زوج الأم/ابن الزوجة/بنت الزوجة/ابن
      // الزوج/بنت الزوج طويلة restored active
      // (extended-term son-in-law leave held).
      'extended-term stepmother leave',
      'extended term stepmother leave',
      'extended-term stepfather leave',
      'extended term stepfather leave',
      'extended-term stepdaughter leave',
      'extended term stepdaughter leave',
      'extended-term stepson leave',
      'extended term stepson leave',
      'extended-term stiefmutter leave',
      'extended term stiefmutter leave',
      'extended-term stiefvater leave',
      'extended term stiefvater leave',
      'extended-term stieftochter leave',
      'extended term stieftochter leave',
      'extended-term stiefsohn leave',
      'extended term stiefsohn leave',
      'إجازة زوجة الأب طويلة', 'إجازة زوج الأم طويلة',
      'إجازة ابن الزوجة طويلة', 'إجازة بنت الزوجة طويلة',
      'إجازة ابن الزوج طويلة', 'إجازة بنت الزوج طويلة',
      // R23R100: extended-term/extended term half-brother/
      // half-sister/halbbruder/halbschwester leave, إجازة
      // الأخ غير الشقيق/الأخت غير الشقيقة/الأخ من الأم/
      // الأخت من الأم/الأخ من الأب/الأخت من الأب طويلة
      // restored active (extended-term stepmother leave
      // held).
      'extended-term half-brother leave',
      'extended term half-brother leave',
      'extended-term half-sister leave',
      'extended term half-sister leave',
      'extended-term halbbruder leave',
      'extended term halbbruder leave',
      'extended-term halbschwester leave',
      'extended term halbschwester leave',
      'إجازة الأخ غير الشقيق طويلة',
      'إجازة الأخت غير الشقيقة طويلة',
      'إجازة الأخ من الأم طويلة', 'إجازة الأخت من الأم طويلة',
      'إجازة الأخ من الأب طويلة', 'إجازة الأخت من الأب طويلة',
      // R23R101: extended-term/extended term stepbrother/
      // stepsister/stiefbruder/stiefschwester leave, إجازة
      // الأخ/الأخت من زوجة الأب/من زوج الأم طويلة restored
      // active (extended-term half-brother leave held).
      'extended-term stepbrother leave',
      'extended term stepbrother leave',
      'extended-term stepsister leave',
      'extended term stepsister leave',
      'extended-term stiefbruder leave',
      'extended term stiefbruder leave',
      'extended-term stiefschwester leave',
      'extended term stiefschwester leave',
      'إجازة الأخ من زوجة الأب طويلة',
      'إجازة الأخت من زوجة الأب طويلة',
      'إجازة الأخ من زوج الأم طويلة',
      'إجازة الأخت من زوج الأم طويلة',
      // R23R102: extended-term/extended term stepparent/
      // stepparents/stepchild/stepchildren/stiefeltern/
      // stiefkind/stiefkinder leave, إجازة أبناء الزوجة/
      // أبناء الزوج/أولاد الزوجة/أولاد الزوج طويلة restored
      // active (extended-term stepbrother leave held).
      'extended-term stepparent leave',
      'extended term stepparent leave',
      'extended-term stepparents leave',
      'extended term stepparents leave',
      'extended-term stepchild leave',
      'extended term stepchild leave',
      'extended-term stepchildren leave',
      'extended term stepchildren leave',
      'extended-term stiefeltern leave',
      'extended term stiefeltern leave',
      'extended-term stiefkind leave',
      'extended term stiefkind leave',
      'extended-term stiefkinder leave',
      'extended term stiefkinder leave',
      'إجازة أبناء الزوجة طويلة',
      'إجازة أبناء الزوج طويلة',
      'إجازة أولاد الزوجة طويلة',
      'إجازة أولاد الزوج طويلة',
      // R23R103: extended-term/extended term stepfamily/
      // stepfamilies/stieffamilie/step-grandparent/
      // stepgrandparent/step-grandmother/step-grandfather/
      // stiefgroßmutter/stiefgrossmutter/stiefgroßvater/
      // stiefgrossvater leave, إجازة جدة/جد الزوجة/الزوج
      // طويلة restored active (stepparent leave held).
      'extended-term stepfamily leave',
      'extended term stepfamily leave',
      'extended-term stepfamilies leave',
      'extended term stepfamilies leave',
      'extended-term stieffamilie leave',
      'extended term stieffamilie leave',
      'extended-term step-grandparent leave',
      'extended term step-grandparent leave',
      'extended-term stepgrandparent leave',
      'extended term stepgrandparent leave',
      'extended-term step-grandmother leave',
      'extended term step-grandmother leave',
      'extended-term step-grandfather leave',
      'extended term step-grandfather leave',
      'extended-term stiefgroßmutter leave',
      'extended term stiefgroßmutter leave',
      'extended-term stiefgrossmutter leave',
      'extended term stiefgrossmutter leave',
      'extended-term stiefgroßvater leave',
      'extended term stiefgroßvater leave',
      'extended-term stiefgrossvater leave',
      'extended term stiefgrossvater leave',
      'إجازة جدة الزوجة طويلة',
      'إجازة جد الزوجة طويلة',
      'إجازة جدة الزوج طويلة',
      'إجازة جد الزوج طويلة',
      // R23R104: extended-term/extended term step-uncle/
      // stepuncle/step-aunt/stepaunt/step-nephew/
      // stepnephew/step-niece/stepniece/stiefonkel/
      // stieftante/stiefneffe/stiefnichte leave, إجازة
      // عم/عمة/خال/خالة الزوجة/الزوج طويلة restored
      // active (stepfamily leave held).
      'extended-term step-uncle leave',
      'extended term step-uncle leave',
      'extended-term stepuncle leave',
      'extended term stepuncle leave',
      'extended-term step-aunt leave',
      'extended term step-aunt leave',
      'extended-term stepaunt leave',
      'extended term stepaunt leave',
      'extended-term step-nephew leave',
      'extended term step-nephew leave',
      'extended-term stepnephew leave',
      'extended term stepnephew leave',
      'extended-term step-niece leave',
      'extended term step-niece leave',
      'extended-term stepniece leave',
      'extended term stepniece leave',
      'extended-term stiefonkel leave',
      'extended term stiefonkel leave',
      'extended-term stieftante leave',
      'extended term stieftante leave',
      'extended-term stiefneffe leave',
      'extended term stiefneffe leave',
      'extended-term stiefnichte leave',
      'extended term stiefnichte leave',
      'إجازة عم الزوجة طويلة',
      'إجازة عم الزوج طويلة',
      'إجازة عمة الزوجة طويلة',
      'إجازة عمة الزوج طويلة',
      'إجازة خال الزوجة طويلة',
      'إجازة خال الزوج طويلة',
      'إجازة خالة الزوجة طويلة',
      'إجازة خالة الزوج طويلة',
      // R23R105: extended-term/extended term step-cousin/
      // stepcousin/stiefcousin/stiefcousine leave, إجازة
      // ابن/بنت العم/العمة/الخال/الخالة طويلة restored
      // active (step-uncle leave held).
      'extended-term step-cousin leave',
      'extended term step-cousin leave',
      'extended-term stepcousin leave',
      'extended term stepcousin leave',
      'extended-term stiefcousin leave',
      'extended term stiefcousin leave',
      'extended-term stiefcousine leave',
      'extended term stiefcousine leave',
      'إجازة ابن العم طويلة',
      'إجازة بنت العم طويلة',
      'إجازة ابن العمة طويلة',
      'إجازة بنت العمة طويلة',
      'إجازة ابن الخال طويلة',
      'إجازة بنت الخال طويلة',
      'إجازة ابن الخالة طويلة',
      'إجازة بنت الخالة طويلة',
      // R23R106: extended-term/extended term
      // step-godparent/step-godfather/step-godmother/
      // stepgodparent/stepgodfather/stepgodmother/
      // stiefpate/stiefpatin leave, إجازة زوجة العم/زوج
      // العمة/زوجة الخال/زوج الخالة طويلة restored
      // active (step-cousin leave held).
      'extended-term step-godparent leave',
      'extended term step-godparent leave',
      'extended-term step-godfather leave',
      'extended term step-godfather leave',
      'extended-term step-godmother leave',
      'extended term step-godmother leave',
      'extended-term stepgodparent leave',
      'extended term stepgodparent leave',
      'extended-term stepgodfather leave',
      'extended term stepgodfather leave',
      'extended-term stepgodmother leave',
      'extended term stepgodmother leave',
      'extended-term stiefpate leave',
      'extended term stiefpate leave',
      'extended-term stiefpatin leave',
      'extended term stiefpatin leave',
      'إجازة زوجة العم طويلة',
      'إجازة زوج العمة طويلة',
      'إجازة زوجة الخال طويلة',
      'إجازة زوج الخالة طويلة',
      // R23R107: extended-term/extended term
      // step-godson/step-goddaughter/stepgodson/
      // stepgoddaughter/stiefpatensohn/
      // stiefpatentochter leave, إجازة حفيد/حفيدة
      // العم/العمة/الخال/الخالة طويلة restored
      // active (step-godparent leave held).
      'extended-term step-godson leave',
      'extended term step-godson leave',
      'extended-term step-goddaughter leave',
      'extended term step-goddaughter leave',
      'extended-term stepgodson leave',
      'extended term stepgodson leave',
      'extended-term stepgoddaughter leave',
      'extended term stepgoddaughter leave',
      'extended-term stiefpatensohn leave',
      'extended term stiefpatensohn leave',
      'extended-term stiefpatentochter leave',
      'extended term stiefpatentochter leave',
      'إجازة حفيد العم طويلة',
      'إجازة حفيدة العم طويلة',
      'إجازة حفيد العمة طويلة',
      'إجازة حفيدة العمة طويلة',
      'إجازة حفيد الخال طويلة',
      'إجازة حفيدة الخال طويلة',
      'إجازة حفيد الخالة طويلة',
      'إجازة حفيدة الخالة طويلة',
      // R23R108: extended-term/extended term
      // step-godchild/step-godchildren/stepgodchild/
      // stepgodchildren/stiefpatenkind/
      // stiefpatenkinder leave, إجازة زوج حفيدة/زوجة
      // حفيد العم/العمة/الخال/الخالة طويلة restored
      // active (step-godson leave held).
      'extended-term step-godchild leave',
      'extended term step-godchild leave',
      'extended-term step-godchildren leave',
      'extended term step-godchildren leave',
      'extended-term stepgodchild leave',
      'extended term stepgodchild leave',
      'extended-term stepgodchildren leave',
      'extended term stepgodchildren leave',
      'extended-term stiefpatenkind leave',
      'extended term stiefpatenkind leave',
      'extended-term stiefpatenkinder leave',
      'extended term stiefpatenkinder leave',
      'إجازة زوج حفيدة العم طويلة',
      'إجازة زوج حفيدة العمة طويلة',
      'إجازة زوج حفيدة الخال طويلة',
      'إجازة زوج حفيدة الخالة طويلة',
      'إجازة زوجة حفيد العم طويلة',
      'إجازة زوجة حفيد العمة طويلة',
      'إجازة زوجة حفيد الخال طويلة',
      'إجازة زوجة حفيد الخالة طويلة',
      // R23R109: extended-term/extended term godchild/
      // godchildren/godson/goddaughter/patenkind/
      // patenkinder leave, إجازة زوج حفيدة حفيدة/زوجة
      // حفيد حفيد العم/العمة/الخال/الخالة طويلة restored
      // active (step-godchild leave held).
      'extended-term godchild leave',
      'extended term godchild leave',
      'extended-term godchildren leave',
      'extended term godchildren leave',
      'extended-term godson leave',
      'extended term godson leave',
      'extended-term goddaughter leave',
      'extended term goddaughter leave',
      'extended-term patenkind leave',
      'extended term patenkind leave',
      'extended-term patenkinder leave',
      'extended term patenkinder leave',
      'إجازة زوج حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد الخالة طويلة',
      // R23R110: extended-term/extended term godfather/
      // godmother/godparent/godparents/pate/patin/
      // paten/taufpate/taufpatin leave, إجازة زوج
      // حفيدة حفيدة حفيدة/زوجة حفيد حفيد حفيد
      // العم/العمة/الخال/الخالة طويلة restored
      // active (godchild leave held).
      'extended-term godfather leave',
      'extended term godfather leave',
      'extended-term godmother leave',
      'extended term godmother leave',
      'extended-term godparent leave',
      'extended term godparent leave',
      'extended-term godparents leave',
      'extended term godparents leave',
      'extended-term pate leave',
      'extended term pate leave',
      'extended-term patin leave',
      'extended term patin leave',
      'extended-term paten leave',
      'extended term paten leave',
      'extended-term taufpate leave',
      'extended term taufpate leave',
      'extended-term taufpatin leave',
      'extended term taufpatin leave',
      'إجازة زوج حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد الخالة طويلة',
      // R23R111: extended-term/extended term step-
      // godfather/step-godmother/step-godparent/
      // step-godparents/pateneltern/taufeltern/
      // patenvater/patenmutter leave, إجازة زوج حفيدة
      // حفيدة حفيدة حفيدة/زوجة حفيد حفيد حفيد حفيد
      // العم/العمة/الخال/الخالة طويلة restored
      // active (godfather leave held).
      'extended-term step-godfather leave',
      'extended term step-godfather leave',
      'extended-term step-godmother leave',
      'extended term step-godmother leave',
      'extended-term step-godparent leave',
      'extended term step-godparent leave',
      'extended-term step-godparents leave',
      'extended term step-godparents leave',
      'extended-term pateneltern leave',
      'extended term pateneltern leave',
      'extended-term taufeltern leave',
      'extended term taufeltern leave',
      'extended-term patenvater leave',
      'extended term patenvater leave',
      'extended-term patenmutter leave',
      'extended term patenmutter leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد الخالة طويلة',
      // R23R112: extended-term/extended term
      // patensohn/patentochter/taufsohn/tauftochter/
      // taufkind/taufkinder leave, إجازة زوج حفيدة×5/
      // زوجة حفيد×5 العم/العمة/الخال/الخالة طويلة
      // restored active (pateneltern leave held).
      'extended-term patensohn leave',
      'extended term patensohn leave',
      'extended-term patentochter leave',
      'extended term patentochter leave',
      'extended-term taufsohn leave',
      'extended term taufsohn leave',
      'extended-term tauftochter leave',
      'extended term tauftochter leave',
      'extended-term taufkind leave',
      'extended term taufkind leave',
      'extended-term taufkinder leave',
      'extended term taufkinder leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
      // R23R113: extended-term/extended term
      // patenonkel/patentante/patentanten/taufonkel/
      // tauftante/tauftanten leave, إجازة زوج حفيدة×6/
      // زوجة حفيد×6 العم/العمة/الخال/الخالة طويلة
      // restored active (patensohn leave held).
      'extended-term patenonkel leave',
      'extended term patenonkel leave',
      'extended-term patentante leave',
      'extended term patentante leave',
      'extended-term patentanten leave',
      'extended term patentanten leave',
      'extended-term taufonkel leave',
      'extended term taufonkel leave',
      'extended-term tauftante leave',
      'extended term tauftante leave',
      'extended-term tauftanten leave',
      'extended term tauftanten leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
      // R23R114: extended-term/extended term
      // patenbruder/patenschwester/patenschwestern/
      // taufbruder/taufschwester/taufschwestern leave,
      // إجازة زوج حفيدة×7/زوجة حفيد×7 العم/العمة/
      // الخال/الخالة طويلة restored active
      // (patenonkel leave held).
      'extended-term patenbruder leave',
      'extended term patenbruder leave',
      'extended-term patenschwester leave',
      'extended term patenschwester leave',
      'extended-term patenschwestern leave',
      'extended term patenschwestern leave',
      'extended-term taufbruder leave',
      'extended term taufbruder leave',
      'extended-term taufschwester leave',
      'extended term taufschwester leave',
      'extended-term taufschwestern leave',
      'extended term taufschwestern leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
      // R23R115: extended-term/extended term
      // patenfamilie/tauffamilie/taufmutter/taufvater/
      // patenoma/patenopa leave, إجازة زوج حفيدة×8/
      // زوجة حفيد×8 العم/العمة/الخال/الخالة طويلة
      // restored active (patenbruder leave held).
      'extended-term patenfamilie leave',
      'extended term patenfamilie leave',
      'extended-term tauffamilie leave',
      'extended term tauffamilie leave',
      'extended-term taufmutter leave',
      'extended term taufmutter leave',
      'extended-term taufvater leave',
      'extended term taufvater leave',
      'extended-term patenoma leave',
      'extended term patenoma leave',
      'extended-term patenopa leave',
      'extended term patenopa leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
      // R23R116: extended-term/extended term
      // taufoma/taufopa/patencousin/patencousine/
      // taufcousin/taufcousine leave, إجازة زوج حفيدة×9/
      // زوجة حفيد×9 العم/العمة/الخال/الخالة طويلة
      // restored active (patenfamilie leave held).
      'extended-term taufoma leave',
      'extended term taufoma leave',
      'extended-term taufopa leave',
      'extended term taufopa leave',
      'extended-term patencousin leave',
      'extended term patencousin leave',
      'extended-term patencousine leave',
      'extended term patencousine leave',
      'extended-term taufcousin leave',
      'extended term taufcousin leave',
      'extended-term taufcousine leave',
      'extended term taufcousine leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
      // R23R117: extended-term/extended term
      // patenneffe/patennichte/taufneffe/taufnichte/
      // patengrossmutter/taufgrossmutter leave,
      // إجازة زوج حفيدة×10/زوجة حفيد×10 العم/العمة/
      // الخال/الخالة طويلة restored active
      // (taufoma leave held).
      'extended-term patenneffe leave',
      'extended term patenneffe leave',
      'extended-term patennichte leave',
      'extended term patennichte leave',
      'extended-term taufneffe leave',
      'extended term taufneffe leave',
      'extended-term taufnichte leave',
      'extended term taufnichte leave',
      'extended-term patengrossmutter leave',
      'extended term patengrossmutter leave',
      'extended-term taufgrossmutter leave',
      'extended term taufgrossmutter leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
      // R23R118: extended-term/extended term
      // patengrossvater/taufgrossvater leave,
      // إجازة زوج حفيدة×11/زوجة حفيد×11 العم/العمة/
      // الخال/الخالة طويلة restored active
      // (patengrossmutter leave held).
      'extended-term patengrossvater leave',
      'extended term patengrossvater leave',
      'extended-term taufgrossvater leave',
      'extended term taufgrossvater leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
      // R23R119: extended-term/extended term
      // patengrosseltern/taufgrosseltern leave,
      // إجازة زوج حفيدة×12/زوجة حفيد×12 العم/العمة/
      // الخال/الخالة طويلة restored active
      // (patengrossvater leave held).
      'extended-term patengrosseltern leave',
      'extended term patengrosseltern leave',
      'extended-term taufgrosseltern leave',
      'extended term taufgrosseltern leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
      // R23R120: extended-term/extended term
      // patenurgrosseltern/taufurgrosseltern leave,
      // إجازة زوج حفيدة×13/زوجة حفيد×13 العم/العمة/
      // الخال/الخالة طويلة restored active
      // (patengrosseltern leave held).
      'extended-term patenurgrosseltern leave',
      'extended term patenurgrosseltern leave',
      'extended-term taufurgrosseltern leave',
      'extended term taufurgrosseltern leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
      // R23R121: extended-term/extended term
      // patenurgrossvater/taufurgrossvater leave,
      // إجازة زوج حفيدة×14/زوجة حفيد×14 العم/العمة/
      // الخال/الخالة طويلة restored active
      // (patenurgrosseltern leave held).
      'extended-term patenurgrossvater leave',
      'extended term patenurgrossvater leave',
      'extended-term taufurgrossvater leave',
      'extended term taufurgrossvater leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
      // R23R122: extended-term/extended term
      // patenurgrossmutter/taufurgrossmutter leave,
      // إجازة زوج حفيدة×15/زوجة حفيد×15 العم/العمة/
      // الخال/الخالة طويلة restored active
      // (patenurgrossvater leave held).
      'extended-term patenurgrossmutter leave',
      'extended term patenurgrossmutter leave',
      'extended-term taufurgrossmutter leave',
      'extended term taufurgrossmutter leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
      // R23R123: extended-term/extended term
      // patenururgrosseltern/taufururgrosseltern leave,
      // إجازة زوج حفيدة×16/زوجة حفيد×16 العم/العمة/
      // الخال/الخالة طويلة restored active
      // (patenurgrossmutter leave held).
      'extended-term patenururgrosseltern leave',
      'extended term patenururgrosseltern leave',
      'extended-term taufururgrosseltern leave',
      'extended term taufururgrosseltern leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
      // R23R124: extended-term/extended term
      // patenururgrossvater/taufururgrossvater leave,
      // إجازة زوج حفيدة×17/زوجة حفيد×17 العم/العمة/
      // الخال/الخالة طويلة restored active
      // (patenururgrosseltern leave held).
      'extended-term patenururgrossvater leave',
      'extended term patenururgrossvater leave',
      'extended-term taufururgrossvater leave',
      'extended term taufururgrossvater leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
      // R23R125: extended-term/extended term
      // patenururgrossmutter/taufururgrossmutter leave,
      // إجازة زوج حفيدة×18/زوجة حفيد×18 العم/العمة/
      // الخال/الخالة طويلة restored active
      // (patenururgrossvater leave held).
      'extended-term patenururgrossmutter leave',
      'extended term patenururgrossmutter leave',
      'extended-term taufururgrossmutter leave',
      'extended term taufururgrossmutter leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
      // R23R126: extended-term/extended term
      // patenurururgrosseltern/taufurururgrosseltern leave,
      // إجازة زوج حفيدة×19/زوجة حفيد×19 العم/العمة/
      // الخال/الخالة طويلة restored active
      // (patenururgrossmutter leave held).
      'extended-term patenurururgrosseltern leave',
      'extended term patenurururgrosseltern leave',
      'extended-term taufurururgrosseltern leave',
      'extended term taufurururgrosseltern leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
            // R23R127: extended-term/extended term
      // patenurururgrossvater/taufurururgrossvater leave,
      // إجازة زوج حفيدة×20/زوجة حفيد×20 العم/العمة/
      // الخال/الخالة طويلة restored active
      // (patenurururgrosseltern leave held).
      'extended-term patenurururgrossvater leave',
      'extended term patenurururgrossvater leave',
      'extended-term taufurururgrossvater leave',
      'extended term taufurururgrossvater leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
            // R23R128: extended-term/extended term
      // patenurururgrossmutter/taufurururgrossmutter leave,
      // إجازة زوج حفيدة×21/زوجة حفيد×21 العم/العمة/
      // الخال/الخالة طويلة restored active
      // (patenurururgrossvater leave held).
      'extended-term patenurururgrossmutter leave',
      'extended term patenurururgrossmutter leave',
      'extended-term taufurururgrossmutter leave',
      'extended term taufurururgrossmutter leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
                  // R23R129: extended-term/extended term
      // patenururururgrosseltern/
      // taufururururgrosseltern leave,
      // إجازة زوج حفيدة×22/زوجة حفيد×22 العم/العمة/
      // الخال/الخالة طويلة restored active
      // (patenurururgrossmutter leave held).
      'extended-term patenururururgrosseltern leave',
      'extended term patenururururgrosseltern leave',
      'extended-term taufururururgrosseltern leave',
      'extended term taufururururgrosseltern leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
                  // R23R130: extended-term/extended term
      // patenururururgrossvater/
      // taufururururgrossvater leave,
      // إجازة زوج حفيدة×23/زوجة حفيد×23 العم/العمة/
      // الخال/الخالة طويلة restored active
      // (patenururururgrosseltern leave held).
      'extended-term patenururururgrossvater leave',
      'extended term patenururururgrossvater leave',
      'extended-term taufururururgrossvater leave',
      'extended term taufururururgrossvater leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
      // R23R131: extended-term/extended term
      // patenururururgrossmutter/
      // taufururururgrossmutter leave,
      // إجازة زوج حفيدة×24/زوجة حفيد×24 العم/العمة/
      // الخال/الخالة طويلة restored active
      // (patenururururgrossvater leave held).
      'extended-term patenururururgrossmutter leave',
      'extended term patenururururgrossmutter leave',
      'extended-term taufururururgrossmutter leave',
      'extended term taufururururgrossmutter leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
      // R23R132: extended-term/extended term
      // patenurururururgrossmutter/
      // taufurururururgrossmutter leave,
      // إجازة زوج حفيدة×25/زوجة حفيد×25 العم/العمة/
      // الخال/الخالة طويلة restored active
      // (patenururururgrossmutter leave held).
      'extended-term patenurururururgrossmutter leave',
      'extended term patenurururururgrossmutter leave',
      'extended-term taufurururururgrossmutter leave',
      'extended term taufurururururgrossmutter leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
      // R23R133: extended-term/extended term
      // patenururururururgrosseltern/
      // taufururururururgrosseltern leave,
      // إجازة زوج حفيدة×26/زوجة حفيد×26 العم/العمة/
      // الخال/الخالة طويلة restored active
      // (patenurururururgrossmutter leave held).
      'extended-term patenururururururgrosseltern leave',
      'extended term patenururururururgrosseltern leave',
      'extended-term taufururururururgrosseltern leave',
      'extended term taufururururururgrosseltern leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
      // R23R134: extended-term/extended term
      // patenurururururururgrosseltern (7x ur)/
      // taufurururururururgrosseltern leave,
      // إجازة زوج حفيدة×27/زوجة حفيد×27 العم/العمة/
      // الخال/الخالة طويلة restored active
      // (6x ur paten...grosseltern leave held).
      'extended-term patenurururururururgrosseltern leave',
      'extended term patenurururururururgrosseltern leave',
      'extended-term taufurururururururgrosseltern leave',
      'extended term taufurururururururgrosseltern leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
      // R23R135: extended-term/extended term
      // patenururururururururgrosseltern (8x ur)/
      // taufururururururururgrosseltern leave,
      // إجازة زوج حفيدة×28/زوجة حفيد×28 العم/العمة/
      // الخال/الخالة طويلة restored active
      // (7x ur paten...grosseltern leave held).
      'extended-term patenururururururururgrosseltern leave',
      'extended term patenururururururururgrosseltern leave',
      'extended-term taufururururururururgrosseltern leave',
      'extended term taufururururururururgrosseltern leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
      // R23R136: extended-term/extended term
      // paten+ur×9+grosseltern/tauf+ur×9+grosseltern
      // leave, إجازة زوج حفيدة×29/زوجة حفيد×29
      // العم/العمة/الخال/الخالة طويلة restored
      // active (8x ur/×28 held).
      'extended-term patenurururururururururgrosseltern leave',
      'extended term patenurururururururururgrosseltern leave',
      'extended-term taufurururururururururgrosseltern leave',
      'extended term taufurururururururururgrosseltern leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
      // R23R137: extended-term/extended term
      // paten+ur×10+grosseltern/tauf+ur×10+grosseltern
      // leave, إجازة زوج حفيدة×30/زوجة حفيد×30
      // العم/العمة/الخال/الخالة طويلة restored
      // active (9x ur/×29 held).
      'extended-term patenururururururururururgrosseltern leave',
      'extended term patenururururururururururgrosseltern leave',
      'extended-term taufururururururururururgrosseltern leave',
      'extended term taufururururururururururgrosseltern leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
      // R23R138: extended-term/extended term
      // paten+ur×11+grosseltern/tauf+ur×11+grosseltern
      // leave, إجازة زوج حفيدة×31/زوجة حفيد×31
      // العم/العمة/الخال/الخالة طويلة restored
      // active (10x ur/×30 held).
      'extended-term patenurururururururururururgrosseltern leave',
      'extended term patenurururururururururururgrosseltern leave',
      'extended-term taufurururururururururururgrosseltern leave',
      'extended term taufurururururururururururgrosseltern leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
      // R23R139: extended-term/extended term
      // paten+ur×12+grosseltern/tauf+ur×12+grosseltern
      // leave, إجازة زوج حفيدة×32/زوجة حفيد×32
      // العم/العمة/الخال/الخالة طويلة restored
      // active (11x ur/×31 held).
      'extended-term patenururururururururururururgrosseltern leave',
      'extended term patenururururururururururururgrosseltern leave',
      'extended-term taufururururururururururururgrosseltern leave',
      'extended term taufururururururururururururgrosseltern leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
      // R23R140: extended-term/extended term
      // paten+ur×13+grosseltern/tauf+ur×13+grosseltern
      // leave, إجازة زوج حفيدة×33/زوجة حفيد×33
      // العم/العمة/الخال/الخالة طويلة restored
      // active (12x ur/×32 held).
      'extended-term patenurururururururururururururgrosseltern leave',
      'extended term patenurururururururururururururgrosseltern leave',
      'extended-term taufurururururururururururururgrosseltern leave',
      'extended term taufurururururururururururururgrosseltern leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
      // R23R141: extended-term/extended term
      // paten+ur×14+grosseltern/tauf+ur×14+grosseltern
      // leave, إجازة زوج حفيدة×34/زوجة حفيد×34
      // العم/العمة/الخال/الخالة طويلة restored
      // active (13x ur/×33 held).
      'extended-term patenururururururururururururururgrosseltern leave',
      'extended term patenururururururururururururururgrosseltern leave',
      'extended-term taufururururururururururururururgrosseltern leave',
      'extended term taufururururururururururururururgrosseltern leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
      // R23R142: extended-term/extended term
      // paten+ur×15+grosseltern/tauf+ur×15+grosseltern
      // leave, إجازة زوج حفيدة×35/زوجة حفيد×35
      // العم/العمة/الخال/الخالة طويلة restored
      // active (14x ur/×34 held).
      'extended-term patenurururururururururururururururgrosseltern leave',
      'extended term patenurururururururururururururururgrosseltern leave',
      'extended-term taufurururururururururururururururgrosseltern leave',
      'extended term taufurururururururururururururururgrosseltern leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
            // R23R143: extended-term/extended term
      // paten+ur×16+grosseltern/tauf+ur×16+grosseltern
      // leave, إجازة زوج حفيدة×36/زوجة حفيد×36
      // العم/العمة/الخال/الخالة طويلة restored
      // active (15x ur/×35 held).
      'extended-term patenururururururururururururururururgrosseltern leave',
      'extended term patenururururururururururururururururgrosseltern leave',
      'extended-term taufururururururururururururururururgrosseltern leave',
      'extended term taufururururururururururururururururgrosseltern leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
      // R23R144: extended-term/extended term
      // paten+ur×17+grosseltern/tauf+ur×17+grosseltern
      // leave, إجازة زوج حفيدة×37/زوجة حفيد×37
      // العم/العمة/الخال/الخالة طويلة restored
      // active (16x ur/×36 held).
      'extended-term patenurururururururururururururururururgrosseltern leave',
      'extended term patenurururururururururururururururururgrosseltern leave',
      'extended-term taufurururururururururururururururururgrosseltern leave',
      'extended term taufurururururururururururururururururgrosseltern leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
      // R23R145: extended-term/extended term
      // paten+ur×18+grosseltern/tauf+ur×18+grosseltern
      // leave, إجازة زوج حفيدة×38/زوجة حفيد×38
      // العم/العمة/الخال/الخالة طويلة restored
      // active (17x ur/×37 held).
      'extended-term patenururururururururururururururururururgrosseltern leave',
      'extended term patenururururururururururururururururururgrosseltern leave',
      'extended-term taufururururururururururururururururururgrosseltern leave',
      'extended term taufururururururururururururururururururgrosseltern leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
      // R23R146: extended-term/extended term
      // paten+ur×19+grosseltern/tauf+ur×19+grosseltern
      // leave, إجازة زوج حفيدة×39/زوجة حفيد×39
      // العم/العمة/الخال/الخالة طويلة restored
      // active (18x ur/×38 held).
      'extended-term patenurururururururururururururururururururgrosseltern leave',
      'extended term patenurururururururururururururururururururgrosseltern leave',
      'extended-term taufurururururururururururururururururururgrosseltern leave',
      'extended term taufurururururururururururururururururururgrosseltern leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
      // R23R159: extended-term/extended term
      // paten+ur×32+grosseltern/tauf+ur×32+grosseltern
      // leave, إجازة زوج حفيدة×52/زوجة حفيد×52
      // العم/العمة/الخال/الخالة طويلة restored
      // active (31x ur/×51 held).
      'extended-term patenururururururururururururururururururururururururururururururururgrosseltern leave',
      'extended term patenururururururururururururururururururururururururururururururururgrosseltern leave',
      'extended-term taufururururururururururururururururururururururururururururururururgrosseltern leave',
      'extended term taufururururururururururururururururururururururururururururururururgrosseltern leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
      // R23R158: extended-term/extended term
      // paten+ur×31+grosseltern/tauf+ur×31+grosseltern
      // leave, إجازة زوج حفيدة×51/زوجة حفيد×51
      // العم/العمة/الخال/الخالة طويلة restored
      // active (30x ur/×50 held).
      'extended-term patenurururururururururururururururururururururururururururururururgrosseltern leave',
      'extended term patenurururururururururururururururururururururururururururururururgrosseltern leave',
      'extended-term taufurururururururururururururururururururururururururururururururgrosseltern leave',
      'extended term taufurururururururururururururururururururururururururururururururgrosseltern leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
      // R23R157: extended-term/extended term
      // paten+ur×30+grosseltern/tauf+ur×30+grosseltern
      // leave, إجازة زوج حفيدة×50/زوجة حفيد×50
      // العم/العمة/الخال/الخالة طويلة restored
      // active (29x ur/×49 held).
      'extended-term patenururururururururururururururururururururururururururururururgrosseltern leave',
      'extended term patenururururururururururururururururururururururururururururururgrosseltern leave',
      'extended-term taufururururururururururururururururururururururururururururururgrosseltern leave',
      'extended term taufururururururururururururururururururururururururururururururgrosseltern leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
      // R23R156: extended-term/extended term
      // paten+ur×29+grosseltern/tauf+ur×29+grosseltern
      // leave, إجازة زوج حفيدة×49/زوجة حفيد×49
      // العم/العمة/الخال/الخالة طويلة restored
      // active (28x ur/×48 held).
      'extended-term patenurururururururururururururururururururururururururururururgrosseltern leave',
      'extended term patenurururururururururururururururururururururururururururururgrosseltern leave',
      'extended-term taufurururururururururururururururururururururururururururururgrosseltern leave',
      'extended term taufurururururururururururururururururururururururururururururgrosseltern leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
      // R23R155: extended-term/extended term
      // paten+ur×28+grosseltern/tauf+ur×28+grosseltern
      // leave, إجازة زوج حفيدة×48/زوجة حفيد×48
      // العم/العمة/الخال/الخالة طويلة restored
      // active (27x ur/×47 held).
      'extended-term patenururururururururururururururururururururururururururururgrosseltern leave',
      'extended term patenururururururururururururururururururururururururururururgrosseltern leave',
      'extended-term taufururururururururururururururururururururururururururururgrosseltern leave',
      'extended term taufururururururururururururururururururururururururururururgrosseltern leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
      // R23R154: extended-term/extended term
      // paten+ur×27+grosseltern/tauf+ur×27+grosseltern
      // leave, إجازة زوج حفيدة×47/زوجة حفيد×47
      // العم/العمة/الخال/الخالة طويلة restored
      // active (26x ur/×46 held).
      'extended-term patenurururururururururururururururururururururururururururgrosseltern leave',
      'extended term patenurururururururururururururururururururururururururururgrosseltern leave',
      'extended-term taufurururururururururururururururururururururururururururgrosseltern leave',
      'extended term taufurururururururururururururururururururururururururururgrosseltern leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
      // R23R153: extended-term/extended term
      // paten+ur×26+grosseltern/tauf+ur×26+grosseltern
      // leave, إجازة زوج حفيدة×46/زوجة حفيد×46
      // العم/العمة/الخال/الخالة طويلة restored
      // active (25x ur/×45 held).
      'extended-term patenururururururururururururururururururururururururururgrosseltern leave',
      'extended term patenururururururururururururururururururururururururururgrosseltern leave',
      'extended-term taufururururururururururururururururururururururururururgrosseltern leave',
      'extended term taufururururururururururururururururururururururururururgrosseltern leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
      // R23R152: extended-term/extended term
      // paten+ur×25+grosseltern/tauf+ur×25+grosseltern
      // leave, إجازة زوج حفيدة×45/زوجة حفيد×45
      // العم/العمة/الخال/الخالة طويلة restored
      // active (24x ur/×44 held).
      'extended-term patenurururururururururururururururururururururururururgrosseltern leave',
      'extended term patenurururururururururururururururururururururururururgrosseltern leave',
      'extended-term taufurururururururururururururururururururururururururgrosseltern leave',
      'extended term taufurururururururururururururururururururururururururgrosseltern leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
      // R23R151: extended-term/extended term
      // paten+ur×24+grosseltern/tauf+ur×24+grosseltern
      // leave, إجازة زوج حفيدة×44/زوجة حفيد×44
      // العم/العمة/الخال/الخالة طويلة restored
      // active (23x ur/×43 held).
      'extended-term patenururururururururururururururururururururururururgrosseltern leave',
      'extended term patenururururururururururururururururururururururururgrosseltern leave',
      'extended-term taufururururururururururururururururururururururururgrosseltern leave',
      'extended term taufururururururururururururururururururururururururgrosseltern leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
      // R23R150: extended-term/extended term
      // paten+ur×23+grosseltern/tauf+ur×23+grosseltern
      // leave, إجازة زوج حفيدة×43/زوجة حفيد×43
      // العم/العمة/الخال/الخالة طويلة restored
      // active (22x ur/×42 held).
      'extended-term patenurururururururururururururururururururururururgrosseltern leave',
      'extended-term taufurururururururururururururururururururururururgrosseltern leave',
      'extended term patenurururururururururururururururururururururururgrosseltern leave',
      'extended term taufurururururururururururururururururururururururgrosseltern leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
      // R23R149: extended-term/extended term
      // paten+ur×22+grosseltern/tauf+ur×22+grosseltern
      // leave, إجازة زوج حفيدة×42/زوجة حفيد×42
      // العم/العمة/الخال/الخالة طويلة restored
      // active (21x ur/×41 held).
      'extended-term patenururururururururururururururururururururururgrosseltern leave',
      'extended-term taufururururururururururururururururururururururgrosseltern leave',
      'extended term patenururururururururururururururururururururururgrosseltern leave',
      'extended term taufururururururururururururururururururururururgrosseltern leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
      // R23R148: extended-term/extended term
      // paten+ur×21+grosseltern/tauf+ur×21+grosseltern
      // leave, إجازة زوج حفيدة×41/زوجة حفيد×41
      // العم/العمة/الخال/الخالة طويلة restored
      // active (20x ur/×40 held).
      'extended-term patenurururururururururururururururururururururgrosseltern leave',
      'extended term patenurururururururururururururururururururururgrosseltern leave',
      'extended-term taufurururururururururururururururururururururgrosseltern leave',
      'extended term taufurururururururururururururururururururururgrosseltern leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
      // R23R147: extended-term/extended term
      // paten+ur×20+grosseltern/tauf+ur×20+grosseltern
      // leave, إجازة زوج حفيدة×40/زوجة حفيد×40
      // العم/العمة/الخال/الخالة طويلة restored
      // active (19x ur/×39 held).
      'extended-term patenururururururururururururururururururururgrosseltern leave',
      'extended term patenururururururururururururururururururururgrosseltern leave',
      'extended-term taufururururururururururururururururururururgrosseltern leave',
      'extended term taufururururururururururururururururururururgrosseltern leave',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العم طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة العمة طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخال طويلة',
      'إجازة زوج حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة حفيدة الخالة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العم طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد العمة طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخال طويلة',
      'إجازة زوجة حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد حفيد الخالة طويلة',
      'pre-retirement leave', 'garden leave', 'إجازة تفرغ علمي', 'scientific leave', 'إجازة مهمة علمية', 'mission leave', 'إجازة ندب', 'secondment', 'abordnung', 'abgeordnet', 'إجازة إعارة', 'on secondment', 'إجازة مرافقة زوج', 'spousal leave', 'إجازة مرافقة زوجة', 'إجازة سفر للعلاج', 'treatment abroad leave', 'إجازة علاج بالخارج', 'kur', 'in kur', 'reha', 'in reha', 'rehabilitation leave', 'إجازة تأهيل', 'إجازة نقاهة', 'convalescence leave', 'إجازة استشفاء', 'إجازة راحة طبية', 'medical rest leave', 'إجازة صحية', 'health leave', 'إجازة نفسية', 'mental health leave', 'إجازة إجهاد', 'burnout leave', 'إجازة إرهاق']
      .includes(statusNorm);
  // R23R17: archived:'true' / deleted:'True' (string spellings)
  // restored active/live — only the boolean flag was honoured.
  // R23R20: isArchived (the Lernstudio/express spelling),
  // status:'deleted' and yes/on/y flag spellings restored
  // active/live too — archived records must never resurrect.
  // R23R21: isDeleted (the sync spelling) and numeric-string '1'
  // restored live too.
  const boolish = (v: unknown): boolean =>
    v === true || v === 1
    || (typeof v === 'string'
      // R23R34: Arabic/German yes (نعم/ايوه/ja) and the self-word
      // spellings (deleted:'deleted', archived:'archived')
      // restored live/active — the shared guard knew نعم already.
      && ['true', 'yes', 'on', 'y', '1', 'نعم', 'ايوه', 'أيوه', 'ja',
        // R23R37: t/✓/صح/wahr/١ flag spellings restored live.
        't', '✓', '✔', 'صح', 'wahr', '١',
        // R23R38: checkbox spellings (x/✅/☑/checked), si/oui and
        // numeric 1.0/01 restored live; trailing punctuation
        // (نعم./ja!/TRUE.) too.
        'x', '✅', '☑', 'checked', 'si', 'oui', '1.0', '01',
        // R23R38b: VS16 checkbox forms (✔️/☑️), تمام/أكيد/
        // jawohl/sí/sim/evet/yep/yeah and 01.0/1,0 restored live.
        '✔️', '☑️', 'تمام', 'أكيد', 'jawohl', 'sí', 'sim',
        'evet', 'yep', 'yeah', '01.0', '1,0',
        // R23R39: VS15 checkbox forms (✔︎/☑︎), 🗸/🗹/👍,
        // تماماً/ماشي/حاضر/طبعا/بالتأكيد, gewiss/klar/genau/
        // stimmt, correct/affirmative/yup/aye/okay and ۱/①/１
        // restored live.
        '✔︎', '☑︎', '🗸', '🗹', '👍', '👍🏽', 'تماماً', 'ماشي',
        'حاضر', 'طبعا', 'طبعاً', 'بالتأكيد', 'gewiss',
        'sicherlich', 'klar', 'genau', 'richtig', 'stimmt',
        'correct', 'right', 'affirmative', 'yup', 'aye',
        'okey', 'okay', '۱', '①', '１',
        // R23R40: 🆗/👌/💯/✅︎, أيوا/آه/طيب/خلاص,
        // selbstverständlich/natürlich/sicher, definitely/
        // certainly/sure and ⑴/⒈/𝟏/𝟙 restored live.
        '🆗', '👌', '💯', '✅︎', 'أيوا', 'ايوا', 'آه', 'اه',
        'طيب', 'خلاص', 'selbstverständlich', 'natürlich',
        'freilich', 'sicher', 'absolut', 'definitely',
        'certainly', 'sure', '⑴', '⒈', '𝟏', '𝟙',
        // R23R41: 🟢/تمام التمام/اكيد/②/Ⅰ/ⅰ/⓵/❶/➊/yes
        // please restored live.
        '🟢', 'تمام التمام', 'اكيد', '②', 'Ⅰ', 'ⅰ', '⓵',
        '❶', '➊', 'yes please',
        // R23R42: 🟩/👍👍 restored live.
        '🟩', '👍👍',
        // R23R43: doubled boolish (🟢🟢/✅✅/✔✔/👌👌/☑☑)
        // and تمام جدا/ايوه صح/ja klar/yes yes restored live.
        '🟢🟢', '✅✅', '✔✔', '👌👌', '☑☑', 'تمام جدا',
        'ايوه صح', 'ja klar', 'yes yes',
        // R23R44: doubled boolish (yep yep/ok ok/ja ja/تمام
        // تمام/ايوه ايوه/نعم نعم/🆗🆗) restored live.
        'yep yep', 'ok ok', 'ja ja', 'تمام تمام', 'ايوه ايوه',
        'نعم نعم', '🆗🆗',
        // R23R45: doubled boolish (sure sure/klar klar/ماشي
        // ماشي/طيب طيب/أكيد أكيد/صح صح/💯💯/✔️✔️) restored live.
        'sure sure', 'klar klar', 'ماشي ماشي', 'طيب طيب',
        'أكيد أكيد', 'صح صح', '💯💯', '✔️✔️',
        // R23R46: yup yup/yeah yeah/absolutely/of course/for
        // sure/طبعا طبعا/حاضر حاضر/من عيني/تمام اوي/ايوه
        // تمام/alles klar/👍🏻/✅✅✅/🟢🟢🟢/okay okay/roger
        // restored live.
        'yup yup', 'yeah yeah', 'absolutely', 'of course',
        'for sure', 'طبعا طبعا', 'حاضر حاضر', 'من عيني',
        'تمام اوي', 'ايوه تمام', 'alles klar', '👍🏻',
        '✅✅✅', '🟢🟢🟢', 'okay okay', 'roger',
        // R23R47: sure thing/you bet/by all means/na klar/
        // uh huh/mm hmm/positive restored live.
        'sure thing', 'you bet', 'by all means', 'na klar',
        'uh huh', 'mm hmm', 'positive',
        // R23R48: roger that/10-4/naturally/klar doch/أيوه
        // طبعا/موافق/ok dokey/yeppers/yea/surely/indeed/
        // without doubt/حتما/بالطبع restored live.
        'roger that', '10-4', 'naturally', 'klar doch',
        'أيوه طبعا', 'موافق', 'ok dokey', 'yeppers', 'yea',
        'surely', 'indeed', 'without doubt', 'حتما', 'بالطبع',
        // R23R49: you betcha/absolutely yes/oh yes/righto/
        // okey dokey/will do/without a doubt/ja sicher/aber
        // ja/اكيد طبعا/من غير شك/بلا شك/مؤكد/aye aye live.
        'you betcha', 'absolutely yes', 'yes indeed', 'oh yes',
        'heck yes', 'darn right', 'righto', 'okey dokey',
        'okidoki', 'will do', 'can do', 'count on it',
        'without a doubt', 'no doubt', 'undoubtedly',
        'ja sicher', 'ja genau', 'aber ja', 'na sicher',
        'اكيد طبعا', 'طبعا اكيد', 'من غير شك', 'بلا شك', 'مؤكد',
        'ايوه اكيد', 'certainly yes', 'sure can', 'too right',
        'yessir', 'yes sir', 'aye aye',
        // R23R50: copy that/uh-huh/mm-hmm/yuppers/اكيد اكيد/
        // you got it/consider it done/logisch/ايوه طبعا/أيوه
        // أكيد restored live.
        'copy that', 'uh-huh', 'mm-hmm', 'yuppers', 'اكيد اكيد',
        'you got it', 'consider it done', 'logisch',
        'ايوه طبعا', 'أيوه أكيد',
        // R23R51: okey-dokey/righty-o/selbstredend/لا شك/ايوه
        // يا فندم/roger dodger restored live.
        'okey-dokey', 'okay-dokey', 'righty-o', 'okey doke',
        'selbstredend', 'versteht sich', 'لا شك', 'من غير كلام',
        'ايوه يا فندم', 'حاضر يا فندم', 'roger dodger',
        'yessum', 'ja freilich', 'aber sicher', 'طبعا يا فندم',
        'اكيد يا فندم',
        // R23R52: تمام يا فندم/حاضر يا باشا/من عينيا/على راسي/
        // affirmative sir/aber gewiss/ja doch restored live.
        'تمام يا فندم', 'ماشي يا فندم', 'حاضر يا باشا',
        'ايوه يا باشا', 'تمام يا باشا', 'من عينيا', 'على راسي',
        'حاضرين', 'موافقين', 'affirmative sir', 'yes maam',
        'aber gewiss', 'gewiss doch', 'na klar doch', 'oh ja',
        'ja doch', 'freilich ja', 'selbstverständlich ja',
        'you got it boss', 'sure can do',
        // R23R53: أكيد طبعا/طبعا أكيد/indeed yes/ganz sicher
        // ja/natürlich ja/of course yes restored live.
        'أكيد طبعا', 'طبعا أكيد', 'indeed yes',
        'ganz sicher ja', 'natürlich ja', 'of course yes',
        // R23R54: surely yes/yes surely/تمام أكيد/أكيد تمام/
        // ja natürlich/sicher ja/gewiss ja/definitely yes/
        // absolutely certainly/ايوه أكيد طبعا/طبعا ايوه/yes
        // of course/jawohl ja/klar doch ja restored live.
        'surely yes', 'yes surely', 'تمام أكيد', 'أكيد تمام',
        'ja natürlich', 'sicher ja', 'gewiss ja',
        'definitely yes', 'absolutely certainly',
        'ايوه أكيد طبعا', 'طبعا ايوه', 'yes of course',
        'jawohl ja', 'klar doch ja',
        // R23R55: yep sure/sure yep/ايوه طبعا أكيد/doch ja/
        // yes absolutely/yes certainly/تمام طبعا/طبعا تمام/
        // ماشي أكيد/أكيد ماشي/ok surely/surely ok/klar ja/
        // genau ja/right yes/yes right/true yes/yes true live.
        'yep sure', 'sure yep', 'ايوه طبعا أكيد', 'doch ja',
        'yes absolutely', 'yes certainly', 'تمام طبعا',
        'طبعا تمام', 'ماشي أكيد', 'أكيد ماشي', 'ok surely',
        'surely ok', 'klar ja', 'genau ja', 'right yes',
        'yes right', 'true yes', 'yes true',
        // R23R56: yeah sure/sure yeah/yep absolutely/ok yes/
        // okay yes/jawohl ja/genau doch/sicher doch/ايوه
        // حاضر/تمام حاضر/ماشي حاضر/طبعا حاضر/أكيد حاضر live.
        'yeah sure', 'sure yeah', 'yep absolutely',
        'absolutely yep', 'ok yes', 'yes ok', 'okay yes',
        'yes okay', 'jawohl ja', 'ja jawohl', 'genau doch',
        'doch genau', 'sicher doch', 'doch sicher',
        'ايوه حاضر', 'حاضر ايوه', 'تمام حاضر', 'حاضر تمام',
        'ماشي حاضر', 'طبعا حاضر', 'أكيد حاضر',
        // R23R57: yes yes yes/ja ja ja/doch doch/genau
        // genau/sicher sicher/absolutely absolutely/
        // jawohl jawohl/تمام يا فندم حاضر live.
        'yes yes yes', 'ja ja ja', 'doch doch',
        'genau genau', 'sicher sicher',
        'absolutely absolutely', 'jawohl jawohl',
        'تمام يا فندم حاضر',
        // R23R58: أيوه doubled/with حاضر/تمام/نعم/أكيد/
        // طبعا/ماشي restored live.
        'أيوه أيوه', 'أيوه حاضر', 'تمام أيوه',
        'أيوه تمام', 'حاضر أيوه', 'نعم أيوه',
        'أيوه نعم', 'أكيد أيوه', 'طبعا أيوه',
        'ماشي أيوه',
        // R23R59: أيوه صح/نعم حاضر/تمام ماشي/ja bitte/
        // genau richtig restored live.
        'أيوه صح', 'صح أيوه', 'أيوه ماشي', 'أيوه حاضر تمام', 'أيوه تمام حاضر', 'نعم حاضر', 'نعم تمام', 'نعم أكيد', 'نعم طبعا', 'تمام نعم', 'حاضر نعم', 'أكيد نعم', 'طبعا نعم', 'ماشي نعم', 'حاضر أكيد', 'حاضر طبعا', 'حاضر ماشي', 'تمام ماشي', 'ماشي تمام', 'طبعا ماشي', 'تمام طبعا أكيد', 'ja bitte', 'ja gern', 'ja gerne', 'ja danke', 'doch bitte', 'klar bitte', 'sicher bitte', 'genau richtig', 'richtig genau', 'stimmt genau', 'genau stimmt',
        // R23R60: أيوه بالضبط/نعم بالفعل/نعم صحيح/doch
        // natürlich restored live.
        'أيوه بالضبط', 'بالضبط أيوه', 'نعم بالفعل', 'أيوه بالفعل', 'نعم بالضبط', 'نعم صحيح', 'صحيح نعم', 'doch natürlich', 'natürlich doch',
        // R23R61: yes definitely/نعم بالتأكيد/ja absolut/
        // yes for sure restored live.
        'yes definitely', 'yes definitely yes', 'نعم بالتأكيد',
        'أيوه بالتأكيد', 'بالتأكيد أيوه', 'ja absolut',
        'absolut ja', 'yes for sure', 'for sure yes',
        'ja doch doch',
        // R23R62: نعم فعلا/yes correct/تمام صح restored live.
        'نعم فعلا', 'فعلا نعم', 'yes correct', 'correct yes',
        'تمام صح', 'صح تمام',
        // R23R63: نعم حتما/ja gewiss/نعم بلا شك/yes truly/
        // نعم حقا restored live.
        'نعم حتما', 'حتما نعم', 'ja gewiss', 'نعم بلا شك',
        'بلا شك نعم', 'yes truly', 'truly yes', 'نعم حقا',
        'حقا نعم',
        // R23R64: نعم قطعا/ja sicher doch/نعم يقينا/نعم
        // والله/yes absolutely truly restored live.
        'نعم قطعا', 'قطعا نعم', 'ja sicher doch',
        'نعم بالتأكيد حقا', 'yes absolutely truly', 'نعم يقينا',
        'يقينا نعم', 'ja freilich doch', 'نعم والله',
        'والله نعم', 'yes indeed truly',
        // R23R65: نعم بكل تأكيد/ja gewiss/unbedingt/klar
        // doch/yes certainly/definitely/of course truly/
        // نعم أكيد أكيد restored live.
        'نعم بكل تأكيد', 'بكل تأكيد نعم', 'ja gewiss doch',
        'ja unbedingt doch', 'yes certainly truly',
        'yes definitely truly', 'نعم أكيد أكيد',
        'ja klar doch', 'yes of course truly',
        // R23R66: بالتأكيد نعم/ja natürlich doch/yes surely
        // truly restored live.
        'بالتأكيد نعم', 'ja natürlich doch',
        'yes surely truly',
        // R23R67: بالتأكيد طبعا/تمام بالتأكيد restored live.
        'بالتأكيد طبعا', 'تمام بالتأكيد',
        // R23R68: أكيداً/حتماً/قطعا/دون شك/auf jeden
        // fall/اه طبعا/آه أكيد/أيوا أكيد restored live.
        'أكيداً', 'حتماً', 'قطعا', 'قطعاً', 'دون شك',
        'auf jeden fall', 'اه طبعا', 'آه أكيد',
        'أيوا أكيد', 'ايوا طبعا',
        // R23R69: يقيناً/يقينا/بلا/دون أدنى شك/بكل يقين/
        // auf alle Fälle/in jedem Fall/اه اكيد/آه طبعا/
        // aber natürlich/natürlich aber restored live.
        'يقيناً', 'يقينا', 'بلا أدنى شك', 'دون أدنى شك',
        'بكل يقين', 'auf alle fälle', 'in jedem fall',
        'اه اكيد', 'آه طبعا', 'aber natürlich',
        'natürlich aber',
        // R23R70: بدون شك/طبعاً طبعاً/مليون في المية/
        // zweifellos/ohne zweifel/ganz/absolut sicher/
        // bestimmt/hundert prozent/100% restored live.
        'بدون شك', 'طبعاً طبعاً', 'مليون في المية',
        'zweifellos', 'ohne zweifel', 'ganz sicher',
        'absolut sicher', 'bestimmt', 'hundert prozent',
        '100%',
        // R23R71: kein/ohne jeden Zweifel, zweifelsohne,
        // مفيش/ما فيش شك, مليون المية, tausend Prozent,
        // hundred percent, positively, ganz gewiss, mit
        // Sicherheit, بكل تأكيد restored live.
        'kein zweifel', 'ohne jeden zweifel',
        'zweifelsohne', 'مفيش شك', 'ما فيش شك',
        'مليون المية', 'tausend prozent',
        'hundred percent', 'positively', 'ganz gewiss',
        'mit sicherheit', 'بكل تأكيد',
        // R23R72: völlig sicher/متأكد تماما/أكيد مية في
        // المية/one hundred/100 percent/ja auf jeden
        // fall/ganz bestimmt/bestimmt ja restored live.
        'völlig sicher', 'متأكد تماما', 'أكيد مية في المية',
        'one hundred percent', '100 percent',
        'ja auf jeden fall', 'ganz bestimmt', 'bestimmt ja',
        // R23R73: 100% sicher/sicher zu 100%/مؤكد مية
        // في المية/أكيد مية بالمئة/ja zu 100 prozent/
        // definitiv ja/ja definitiv restored live.
        '100% sicher', 'sicher zu 100%',
        'مؤكد مية في المية', 'أكيد مية بالمئة',
        'ja zu 100 prozent', 'definitiv ja', 'ja definitiv',
        // R23R74: sicher zu hundert prozent,
        // hundertprozentig sicher, مؤكد مية بالمئة, ja
        // zu hundert prozent, definitiv/absolut/ganz
        // definitiv, متأكد مية في المية, يقينا أكيد live.
        'sicher zu hundert prozent',
        'hundertprozentig sicher', 'مؤكد مية بالمئة',
        'ja zu hundert prozent', 'definitiv',
        'absolut definitiv', 'ganz definitiv',
        'متأكد مية في المية', 'يقينا أكيد',
        // R23R75: hundert prozent sicher/sicher hundert
        // prozent/ja hundert prozent/hundertprozentig ja,
        // مؤكد/متأكد مائة بالمائة/في المائة, يقينا صحيح,
        // sicher zu/100 prozent sicher, مؤكد 100 بالمئة live.
        'hundert prozent sicher', 'sicher hundert prozent',
        'ja hundert prozent', 'hundertprozentig ja',
        'مؤكد مائة بالمائة', 'متأكد مائة في المائة',
        'يقينا صحيح', 'sicher zu 100 prozent',
        '100 prozent sicher', 'مؤكد 100 بالمئة',
        // R23R76: مؤكد مائة في المائة, متأكد مائة بالمائة,
        // مؤكد/متأكد مئة في المئة/بالمئة, totally/
        // absolutely sure, 100/one hundred percent sure,
        // مؤكد تماما live.
        'مؤكد مائة في المائة', 'متأكد مائة بالمائة',
        'مؤكد مئة في المئة', 'متأكد مئة بالمئة',
        'totally sure', 'absolutely sure',
        '100 percent sure', 'one hundred percent sure',
        'مؤكد تماما',
        // R23R77: متأكد/مؤكد مائة في المية, متأكد مية
        // بالمئة/في المئة, أكيد مائة في المائة,
        // definitely/really/very sure, متأكد جدا/أوي live.
        'متأكد مائة في المية', 'مؤكد مائة في المية',
        'متأكد مية بالمئة', 'متأكد مية في المئة',
        'أكيد مائة في المائة', 'definitely sure',
        'really sure', 'very sure', 'متأكد جدا',
        'متأكد أوي',
        // R23R78: مؤكد مية في المئة, متأكد مائة بالمئة,
        // pretty/quite/so sure, متأكد قوي/خالص live.
        'مؤكد مية في المئة', 'متأكد مائة بالمئة',
        'pretty sure', 'quite sure', 'so sure',
        'متأكد قوي', 'متأكد خالص',
        // R23R79: متأكد/مؤكد/أكيد مائة في المئة,
        // متأكد مئة في المئة live.
        'متأكد مائة في المئة', 'مؤكد مائة في المئة',
        'أكيد مائة في المئة', 'متأكد مئة في المئة',
        // R23R84: أكيد/مؤكد مئة في المئة live.
        'أكيد مئة في المئة', 'مؤكد مئة في المئة',
        // R23R85: مؤكد/أكيد مئة/مائة بالمئة live.
        'مؤكد مئة بالمئة', 'أكيد مئة بالمئة',
        'مؤكد مائة بالمئة', 'أكيد مائة بالمئة',
        'deleted', 'archived']
        .includes(v.trim().toLowerCase().replace(/[.!]+$/, '')));
  // R23R22: archivedAt/deletedAt timestamps (the other common
  // spelling of the same fact) restored live — a non-empty stamp
  // is an archive/delete that happened, whatever status says.
  const hasStamp = (v: unknown): boolean =>
    (typeof v === 'number' && Number.isFinite(v) && v > 0)
    || (typeof v === 'string' && v.trim() !== ''
      && !['0', 'false', 'null', 'undefined'].includes(v.trim().toLowerCase()));
  // R23R31: deletedFlag/archivedFlag/tombstone/isTombstone field
  // spellings restored live/active too.
  const archived = [
    () => [
    'archived', 'isArchived', 'archivedFlag', 'isRetired', 'retired',
    // R23R34: shelved flag / archiveDate stamp restored active.
    'isShelved', 'shelved',
    // R23R35: snake_case is_archived/archived_at restored active.
    'is_archived',
  ].some((field) => boolish(rec?.[field])),
    () => statusArchived,
    () => [
    'archivedAt', 'archived_at',
    // R23R36: archived_on/archive_date stamps restored active.
    'archived_on', 'archive_date',
  ].some((field) => hasStamp(rec?.[field])),
    // R23R37: permanentlyArchived + archivedTimestamp/
    // dateArchived stamps restored active.
    () => boolish(rec?.permanentlyArchived), () => hasStamp(rec?.archivedTimestamp),
    () => hasStamp(rec?.dateArchived), () => hasStamp(rec?.date_archived),
    // R23R38: archiveFlag/archived_flag/is_shelved/permanently_
    // archived flags and archived_date/archiveTimestamp/
    // dateRetired/shelvedAt stamps restored active.
    () => [
    'archiveFlag', 'archived_flag', 'is_shelved', 'permanently_archived', 'isPermanentlyArchived',
    // R23R38b: isArchivedRecord/archiveRecord/isRetiredRecord
    // flags and archivedOn/archiveOn/retiredOn/shelvedOn stamps
    // restored active.
    'isArchivedRecord', 'archiveRecord', 'isRetiredRecord',
    // R23R39: moved/sent/stored-to-archive flags and stamps
    // restored active.
    'storedInArchive', 'movedToArchive', 'sentToArchive', 'isClosedAndArchived', 'closedAndArchived',
  ].some((field) => boolish(rec?.[field])),
    () => hasStamp(rec?.movedToArchiveAt), () => hasStamp(rec?.sentToArchiveAt),
    () => hasStamp(rec?.closedAndArchivedAt),
    // R23R40: filed-away/in-storage flags and stamps restored
    // active.
    () => [
    'isFiledAway', 'filedAway', 'inStorage', 'putInStorage', 'isInStorage', 'storedAway', 'isStoredAway',
  ].some((field) => boolish(rec?.[field])),
    () => [
    'filedAwayAt', 'inStorageAt', 'putInStorageAt', 'storedAwayAt',
  ].some((field) => hasStamp(rec?.[field])),
    // R23R41: mothballed/cold-storage/on-shelf flags and
    // stamps restored active.
    () => [
    'isMothballed', 'mothballed', 'inColdStorage', 'isInColdStorage', 'onShelf', 'isOnShelf',
    // R23R42: boxed/vault flags and stamps restored active.
    'isBoxedUp', 'boxedUp', 'inVault', 'isInVault',
  ].some((field) => boolish(rec?.[field])),
    () => hasStamp(rec?.boxedUpAt), () => hasStamp(rec?.vaultedAt),
    // R23R43: vault/boxed flags and stamps restored active.
    () => [
    'isVaulted', 'vaulted', 'storedInVault', 'isStoredInVault', 'boxed', 'isBoxed',
    // R23R44: coldStored flag restored active.
    'coldStored', 'isColdStored',
    // R23R45: attic/basement/shelved-away flags and stamps
    // restored active.
    'isInAttic', 'inAttic', 'shelvedAway', 'isShelvedAway', 'inBasement', 'isInBasement',
  ].some((field) => boolish(rec?.[field])),
    () => [
    'atticAt', 'shelvedAwayAt', 'basementAt', 'coldStoredAt',
  ].some((field) => hasStamp(rec?.[field])),
    // R23R46: on-file/records flags and stamps restored active.
    () => [
    'isOnFile', 'onFile', 'keptOnFile', 'inRecords', 'storedForSafekeeping',
  ].some((field) => boolish(rec?.[field])),
    () => hasStamp(rec?.onFileAt), () => hasStamp(rec?.keptOnFileAt),
    // R23R47: parked/on-ice flags and stamps restored active.
    () => [
    'isParked', 'parked', 'isOnIce', 'onIce',
  ].some((field) => boolish(rec?.[field])),
    () => hasStamp(rec?.onIceAt), () => hasStamp(rec?.parkedAt),
    // R23R48: stashed/frozen/dormant/hibernating flags and
    // stamps restored active.
    () => [
    'isStashed', 'stashed', 'isFrozen', 'frozen', 'isDormant', 'dormant', 'isHibernating', 'hibernating',
  ].some((field) => boolish(rec?.[field])),
    () => [
    'stashedAt', 'frozenAt', 'putAwayAt', 'dormantAt', 'hibernatingAt',
  ].some((field) => hasStamp(rec?.[field])),
    // R23R49: paused/limbo flags and stamps restored active.
    () => [
    'isPaused', 'paused', 'isLimbo', 'inLimbo',
  ].some((field) => boolish(rec?.[field])),
    () => hasStamp(rec?.pausedAt), () => hasStamp(rec?.limboAt),
    // R23R50: on-hold/tabled/set-aside flags and stamps
    // restored active.
    () => [
    'isOnHold', 'onHold', 'isTabled', 'tabled', 'backBurner', 'isSetAside', 'setAside',
  ].some((field) => boolish(rec?.[field])),
    () => [
    'onHoldAt', 'tabledAt', 'hibernatedAt', 'setAsideAt',
  ].some((field) => hasStamp(rec?.[field])),
    // R23R51: sidelined/benched/standby/in-reserve flags and
    // stamps restored active.
    () => [
    'isSidelined', 'sidelined', 'isBenched', 'benched', 'onStandby', 'isOnStandby', 'inReserve',
    'isInReserve',
  ].some((field) => boolish(rec?.[field])),
    () => [
    'sidelinedAt', 'benchedAt', 'standbyAt', 'inReserveAt', 'inVaultAt', 'boxedAt', 'storedInVaultAt',
    'mothballedAt', 'dateShelved', 'coldStorageAt', 'archivedOn', 'archiveOn', 'retiredOn', 'shelvedOn',
    'archived_date', 'archiveTimestamp', 'dateRetired', 'retirementDate', 'shelvedAt', 'archivingDate',
  ].some((field) => hasStamp(rec?.[field])),
    // R23R52: on-break/resting/on-leave flags and stamps
    // restored active.
    () => [
    'isOnBreak', 'onBreak', 'isResting', 'resting', 'isOnLeave', 'onLeave',
  ].some((field) => boolish(rec?.[field])),
    () => hasStamp(rec?.onBreakAt), () => hasStamp(rec?.restingAt), () => hasStamp(rec?.onLeaveAt),
    // R23R53: sabbatical/hiatus/maternity flags and stamps
    // restored active.
    () => [
    'isOnSabbatical', 'onSabbatical', 'isOnHiatus', 'onHiatus', 'isMaternityLeave', 'maternityLeave',
  ].some((field) => boolish(rec?.[field])),
    () => hasStamp(rec?.sabbaticalAt), () => hasStamp(rec?.hiatusAt), () => hasStamp(rec?.maternityLeaveAt),
    // R23R54: medical/study/paternity/annual/sick/bereavement
    // leave flags and stamps restored active.
    () => [
    'isOnMedicalLeave', 'medicalLeave', 'isOnStudyLeave', 'studyLeave', 'isPaternityLeave', 'paternityLeave',
    'isOnAnnualLeave', 'annualLeave', 'isOnSickLeave', 'sickLeave', 'isBereavementLeave', 'bereavementLeave',
  ].some((field) => boolish(rec?.[field])),
    () => [
    'medicalLeaveAt', 'studyLeaveAt', 'paternityLeaveAt', 'annualLeaveAt', 'sickLeaveAt',
    'bereavementLeaveAt',
  ].some((field) => hasStamp(rec?.[field])),
    // R23R55: sabbatical/parental/unpaid/care/military/
    // childcare/family/exam leave flags and stamps restored
    // active.
    () => [
    'isOnSabbaticalLeave', 'sabbaticalLeave', 'isOnParentalLeave', 'parentalLeave', 'isOnUnpaidLeave',
    'unpaidLeave', 'isOnCareLeave', 'careLeave', 'isOnMilitaryLeave', 'militaryLeave', 'isOnChildcareLeave',
    'childcareLeave', 'isOnFamilyLeave', 'familyLeave', 'isOnExamLeave', 'examLeave',
  ].some((field) => boolish(rec?.[field])),
    () => [
    'sabbaticalLeaveAt', 'parentalLeaveAt', 'unpaidLeaveAt', 'careLeaveAt', 'militaryLeaveAt',
    'childcareLeaveAt', 'familyLeaveAt', 'examLeaveAt',
  ].some((field) => hasStamp(rec?.[field])),
    // R23R56: wedding/honeymoon/religious/pilgrimage/
    // voting/election/training/conference leave, sabbatical
    // year/gap semester/freigestellt/karenz/partial+early
    // retirement flags and stamps restored active.
    () => [
    'isOnWeddingLeave', 'weddingLeave', 'isOnHoneymoonLeave', 'honeymoonLeave', 'isOnReligiousLeave',
    'religiousLeave', 'isOnPilgrimageLeave', 'pilgrimageLeave', 'isOnVotingLeave', 'votingLeave',
    'isOnElectionLeave', 'electionLeave', 'isOnTrainingLeave', 'trainingLeave', 'isOnConferenceLeave',
    'conferenceLeave', 'isOnSabbaticalYear', 'sabbaticalYear', 'gapSemester', 'isGapSemester',
    'isFreigestellt', 'freigestellt', 'isOnKarenz', 'karenz', 'partialRetirement', 'isPartialRetirement',
    'earlyRetirement', 'isEarlyRetirement',
  ].some((field) => boolish(rec?.[field])),
    () => [
    'weddingLeaveAt', 'honeymoonLeaveAt', 'religiousLeaveAt', 'pilgrimageLeaveAt', 'votingLeaveAt',
    'electionLeaveAt', 'trainingLeaveAt', 'conferenceLeaveAt', 'sabbaticalYearAt', 'gapSemesterAt',
    'freigestelltAt', 'karenzAt', 'partialRetirementAt', 'earlyRetirementAt',
  ].some((field) => hasStamp(rec?.[field])),
    // R23R57: bereavement/compassionate/hajj/sonderurlaub/
    // adoption/caregiver/court leave flags+stamps active.
    () => [
    'isOnBereavementLeave', 'isOnCompassionateLeave', 'compassionateLeave', 'isOnHajjLeave', 'hajjLeave',
    'isOnSonderurlaub', 'sonderurlaub', 'isOnAdoptionLeave', 'adoptionLeave', 'isOnCaregiverLeave',
    'caregiverLeave', 'isOnCourtLeave', 'courtLeave',
  ].some((field) => boolish(rec?.[field])),
    () => [
    'compassionateLeaveAt', 'hajjLeaveAt', 'sonderurlaubAt', 'adoptionLeaveAt', 'caregiverLeaveAt',
    'courtLeaveAt',
  ].some((field) => hasStamp(rec?.[field])),
    // R23R58: maternity/marriage/exceptional/special/
    // leave-of-absence/sabbatical/breastfeeding/nursing/
    // casual leave flags+stamps restored active.
    () => [
    'isOnMaternityLeave', 'isOnMarriageLeave', 'marriageLeave', 'isOnExceptionalLeave', 'exceptionalLeave',
    'isOnSpecialLeave', 'specialLeave', 'leaveOfAbsence', 'onLeaveOfAbsence', 'isOnLeaveOfAbsence',
    'sabbatical', 'breastfeedingLeave', 'isOnBreastfeedingLeave', 'nursingLeave', 'isOnNursingLeave',
    'casualLeave', 'isOnCasualLeave',
  ].some((field) => boolish(rec?.[field])),
    () => [
    'marriageLeaveAt', 'exceptionalLeaveAt', 'specialLeaveAt', 'leaveOfAbsenceAt', 'breastfeedingLeaveAt',
    'nursingLeaveAt', 'casualLeaveAt',
  ].some((field) => hasStamp(rec?.[field])),
    // R23R59: garden/secondment/convalescence/health/
    // burnout/scientific/mission/spousal/rehabilitation
    // leave flags+stamps restored active.
    () => [
    'isOnGardenLeave', 'gardenLeave', 'isOnSecondment', 'secondment', 'isOnPartialRetirement',
    'isOnConvalescenceLeave', 'convalescenceLeave', 'isOnHealthLeave', 'healthLeave', 'isOnMentalHealthLeave',
    'mentalHealthLeave', 'isOnBurnoutLeave', 'burnoutLeave', 'isOnScientificLeave', 'scientificLeave',
    'isOnMissionLeave', 'missionLeave', 'isOnSpousalLeave', 'spousalLeave', 'isOnRehabilitationLeave',
    'rehabilitationLeave', 'onGardenLeave', 'onSecondment',
  ].some((field) => boolish(rec?.[field])),
    () => [
    'gardenLeaveAt', 'secondmentAt', 'convalescenceLeaveAt', 'healthLeaveAt', 'mentalHealthLeaveAt',
    'burnoutLeaveAt', 'scientificLeaveAt', 'missionLeaveAt', 'spousalLeaveAt', 'rehabilitationLeaveAt',
  ].some((field) => hasStamp(rec?.[field])),
    // R23R60: wedding/umrah/pilgrimage leave flags+stamps
    // restored active.
    () => [
    'isOnWeddingLeave', 'weddingLeave', 'onWeddingLeave', 'isOnUmrahLeave', 'umrahLeave', 'onUmrahLeave',
    'isOnPilgrimageLeave', 'pilgrimageLeave',
  ].some((field) => boolish(rec?.[field])),
    () => hasStamp(rec?.weddingLeaveAt), () => hasStamp(rec?.umrahLeaveAt),
    () => hasStamp(rec?.pilgrimageLeaveAt),
    // R23R61: funeral leave flags+stamp restored active.
    () => boolish(rec?.isOnFuneralLeave), () => boolish(rec?.funeralLeave),
    () => boolish(rec?.onFuneralLeave), () => hasStamp(rec?.funeralLeaveAt),
    // R23R62: onMilitaryLeave + quarantine flags/stamp active.
    () => [
    'onMilitaryLeave', 'isOnQuarantineLeave', 'quarantineLeave', 'onQuarantineLeave',
  ].some((field) => boolish(rec?.[field])),
    () => hasStamp(rec?.quarantineLeaveAt),
    // R23R63: sabbatical/exam/sick/special/parental/
    // training/research leave flags restored active.
    () => [
    'onSabbaticalLeave', 'isOnSabbaticalLeave', 'onExamLeave', 'onSickLeave', 'onSpecialLeave',
    'onParentalLeave', 'onTrainingLeave', 'isOnResearchLeave', 'researchLeave', 'onResearchLeave',
    // R23R64: career/volunteer/ramadan/reading/writing/
    // fieldwork leave flags restored active.
    'onCareerBreak', 'onVolunteerLeave', 'volunteerLeave', 'onRamadanLeave', 'onReadingLeave',
    'onWritingLeave', 'onFieldworkLeave', 'isOnCareerLeave', 'careerLeave', 'onCareerLeave',
    // R23R65: hajj/honeymoon/relocation/conference/
    // caregiver/adoption/mental-health/burnout flags
    // restored active.
    'onHajjLeave', 'onHoneymoonLeave', 'onRelocationLeave', 'onConferenceLeave', 'onCaregiverLeave',
    'onAdoptionLeave', 'onMentalHealthLeave', 'onBurnoutLeave',
    // R23R66: engagement/travel/pilgrimage/maternity/
    // paternity/annual/bereavement/compassionate flags
    // restored active.
    'onEngagementLeave', 'onTravelLeave', 'onPilgrimageLeave', 'onMaternityLeave', 'onPaternityLeave',
    'onAnnualLeave', 'onBereavementLeave', 'onCompassionateLeave',
    // R23R67: study/unpaid/graduation/birthday/holiday/
    // religious/sports/care/childcare/medical flags
    // restored active.
    'onStudyLeave', 'onUnpaidLeave', 'onGraduationLeave', 'onBirthdayLeave', 'onHolidayLeave',
    'onReligiousLeave', 'onSportsLeave', 'onCareLeave', 'onChildcareLeave', 'onMedicalLeave',
    // R23R68: marriage/vacation/family/emergency flags
    // restored active.
    'onMarriageLeave', 'onVacationLeave', 'onFamilyLeave', 'onEmergencyLeave',
    // R23R69: jury-duty/court/foster/isolation/voting/
    // sick-child leave flags restored active.
    'onJuryDutyLeave', 'onCourtLeave', 'onFosterLeave', 'onIsolationLeave', 'onVotingLeave',
    'onSickChildLeave',
  ].some((field) => boolish(rec?.[field])),
    () => hasStamp(rec?.retiredAt), () => hasStamp(rec?.archiveDate),
  ].some((check) => check());
  // R23R32: trashed/removed/purged/erased/void spellings (status,
  // flag and *At stamp forms) restored live — the same delete fact
  // under its other common names. cancelled/hidden/disabled stay
  // undecided (product calls).
  // R23R33: gone/wiped/destroyed/disposed/expunged, German
  // gelöscht/entfernt and Arabic اتمسح/اتحذف/ممسوح (status, flag
  // and *At stamp forms) restored live the same way.
  // R23R160: taijutsuka/taijutsukas permanently
  // deleted/removed/erased/wiped restored live
  // (ninjutsuka held).
  const statusDeleted = /^(?:taijutsukas?|iaijutsukas?|battojutsukas?|shurikenjutsukas?|hojutsukas?|kyujutsukas?|jojutsukas?|aikijutsukas?|kusarigamajutsukas?) permanently (?:deleted|removed|erased|wiped)$/.test(statusNorm) // R23R163 kyujutsuka/jojutsuka(s); R23R162 shurikenjutsuka/hojutsuka(s)
    || ['deleted', 'محذوف', 'محذوفة', 'trashed',
    'removed', 'purged', 'erased', 'void', 'voided', 'gone', 'wiped',
    'destroyed', 'disposed', 'expunged', 'gelöscht', 'entfernt',
    'اتمسح', 'اتحذف', 'ممسوح',
    // R23R34: soft_deleted (all separators — the codebase's own
    // term), discarded, in_trash/trash, Arabic اتشال/انحذف/
    // تم حذفه and German vernichtet restored live.
    'soft_deleted', 'soft-deleted', 'soft deleted', 'discarded',
    'in_trash', 'trash', 'اتشال', 'انحذف', 'تم حذفه',
    'vernichtet',
    // R23R35: bin/recycle family, Arabic سلة المهملات/في السلة/
    // تم مسحه and German Papierkorb/geloescht restored live.
    'binned', 'in_bin', 'recycle_bin', 'recycled',
    'سلة المهملات', 'في السلة', 'تم مسحه', 'papierkorb',
    'im papierkorb', 'geloescht',
    // R23R36: hard/permanent-delete, softDeleted, trash-can,
    // محذوفه, weggeworfen/gelöschte, removed_from_system
    // restored live.
    'hard_deleted', 'permanently_deleted', 'deleted_permanently',
    'softdeleted', 'in trash can', 'trash_can', 'محذوفه',
    'weggeworfen', 'gelöschte', 'removed_from_system',
    // R23R37: permanent/force-delete, محذوف نهائيا/حذف نهائي
    // and endgültig/dauerhaft gelöscht restored live.
    'permanent_delete', 'force_deleted', 'forcedeleted',
    'محذوف نهائيا', 'حذف نهائي', 'تم حذفه نهائيا',
    'endgültig gelöscht', 'dauerhaft gelöscht',
    // R23R38: hyphen spellings of the known statuses (the hod
    // reading already folded '-' to '_'), forever/دائم/للأبد,
    // unwiderruflich/endgültig entfernt, eliminated/
    // annihilated/obliterated and تم إزالته/مزال restored live.
    'force-deleted', 'permanent-delete', 'permanently-deleted',
    'hard-deleted', 'removed-permanently', 'deleted-forever',
    'delete-forever', 'in-trash', 'recycle-bin',
    'محذوف للأبد', 'حذف دائم', 'محذوف دائما', 'تم إزالته', 'مزال',
    'unwiderruflich gelöscht', 'endgültig entfernt',
    'dauerhaft entfernt', 'für immer gelöscht',
    'gelöscht endgültig', 'eliminated', 'annihilated',
    'obliterated',
    // R23R38b: تمت إزالته/محذوف من النظام/تم الحذف/انمسح,
    // aus dem System gelöscht/in den Papierkorb/trash-can,
    // permanently removed/removed forever and tanween
    // نهائياً/محذوفة نهائيا restored live.
    'تمت إزالته', 'تمت إزالتها', 'محذوف من النظام',
    'حذف من النظام', 'تم حذفه من النظام', 'تم الحذف',
    'تم الحذف نهائيا', 'انمسح', 'اتمسحت', 'محذوف نهائياً',
    'حذف نهائيا', 'محذوفة نهائيا',
    'aus dem system gelöscht', 'in den papierkorb',
    'trash-can', 'permanently removed', 'removed forever',
    'gelöscht für immer', 'endgültig vernichtet',
    'ausgelöscht', 'getilgt', 'radiert',
    // R23R39: space permanent-delete spellings, first-person
    // Arabic deletes (مسحته/حذفته/شيلته/أزلته), محذوف بالكامل/
    // إلغاء نهائي, komplett/vollständig gelöscht, in den Müll/
    // entsorgt/thrown away/junked/scrapped and gone forever/
    // no longer exists/لم يعد موجودا restored live.
    'deleted permanently', 'permanently erased',
    'erased forever', 'wiped out', 'annihilated forever',
    'مسحته', 'مسحناه', 'حذفته', 'حذفناه', 'شيلته', 'شلناه',
    'أزلته', 'ازالته نهائيا', 'محذوف بالكامل', 'حذف كلي',
    'إلغاء نهائي', 'ملغي نهائيا', 'zerstört',
    'komplett gelöscht', 'vollständig gelöscht',
    'gänzlich entfernt', 'restlos entfernt', 'in den müll',
    'im müll', 'entsorgt', 'thrown away', 'junked',
    'scrapped', 'trashed forever', 'gone forever',
    'no longer exists', 'does not exist',
    'nicht mehr vorhanden', 'existiert nicht mehr',
    'لم يعد موجودا', 'غير موجود نهائيا',
    // R23R40: for-good/completely/tossed/dumped/shredded and
    // Arabic خالص/نهائيا first-person + beseitigt/in den
    // Abfall spellings restored live.
    'wiped clean', 'cleared out', 'deleted for good',
    'gone for good', 'removed for good', 'erased completely',
    'completely erased', 'totally deleted', 'fully deleted',
    'disposed of', 'thrown out', 'tossed', 'dumped',
    'deleted from system', 'removed from database',
    'beseitigt', 'endgültig beseitigt', 'in den abfall',
    'im abfall', 'مسحته نهائيا', 'حذفته نهائيا',
    'شيلته خالص', 'اتمسح خالص', 'محذوف خالص',
    'اتحذف نهائيا', 'محذوف من قاعدة البيانات',
    'تم حذفه من قاعدة البيانات', 'gelöscht und entfernt',
    'permanently wiped', 'wiped permanently',
    'destroyed permanently', 'permanently destroyed',
    'shredded',
    // R23R41: bin/trash/forever spellings (in the bin/ditched/
    // nuked/vaporized/sent to trash/in the trash/محطوط في
    // الزبالة/رميته في الزبالة/اترمى/في سلة المهملات/gelöscht
    // und entsorgt/in die Tonne/killed off/wiped off/erased
    // from existence/deleted forever/اتمسح للأبد/auf immer
    // gelöscht) restored live.
    'in the bin', 'ditched', 'nuked', 'vaporized',
    'sent to trash', 'in trash', 'in the trash',
    'محطوط في الزبالة', 'رميته في الزبالة', 'اترمى',
    'في سلة المهملات', 'gelöscht und entsorgt',
    'in die tonne', 'killed off', 'wiped off',
    'erased from existence', 'deleted forever',
    'اتمسح للأبد', 'auf immer gelöscht',
    // R23R42: garbage/dumpster/bin spellings (in the garbage/
    // thrown in the trash/put in the bin/sent to the bin/in
    // the dumpster/محطوط في الزباله/رميته/اترمى في الزبالة/
    // weggeschmissen/in den Müll geworfen) restored live.
    'in the garbage', 'thrown in the trash', 'put in the bin',
    'sent to the bin', 'in the dumpster', 'محطوط في الزباله',
    'رميته', 'اترمى في الزبالة', 'weggeschmissen',
    'in den müll geworfen',
    // R23R43: dumpster/garbage/bin spellings (sent to the
    // dumpster/put in the garbage/thrown in the bin/tossed in
    // the trash/في الزبالة/اترمى في الزباله/رميتها/رميناه/in
    // den Abfall geworfen/in die Tonne geworfen/weggeworfen
    // und entsorgt) restored live.
    'sent to the dumpster', 'put in the garbage',
    'thrown in the bin', 'tossed in the trash', 'في الزبالة',
    'اترمى في الزباله', 'رميتها', 'رميناه',
    'in den abfall geworfen', 'in die tonne geworfen',
    'weggeworfen und entsorgt',
    // R23R44: shredder/incinerator spellings (sent to the
    // shredder/put through the shredder/incinerated/burned
    // it/torn up/ripped up/في المفرمة/اتفرم/اتحرق/اتقطع
    // واترمي/in den Reißwolf geworfen/geschreddert/verbrannt)
    // restored live.
    'sent to the shredder', 'put through the shredder',
    'incinerated', 'burned it', 'torn up', 'ripped up',
    'في المفرمة', 'اتفرم', 'اتحرق', 'اتقطع واترمي',
    'in den reißwolf geworfen', 'geschreddert', 'verbrannt',
    // R23R45: burn/shred spellings (fed to the shredder/
    // shredded it/burnt/burnt up/set on fire/torched/ripped
    // to pieces/torn to shreds/في المحرقة/حرقته/ولعت فيه/
    // قطعته ورميته/zerrissen/in Flammen aufgegangen) restored
    // live.
    'fed to the shredder', 'shredded it', 'burnt', 'burnt up',
    'set on fire', 'torched', 'ripped to pieces',
    'torn to shreds', 'في المحرقة', 'حرقته', 'ولعت فيه',
    'قطعته ورميته', 'zerrissen', 'in flammen aufgegangen',
    // R23R46: got-rid-of/oblivion spellings (threw it away/
    // got rid of it/اتخلصت منه/شيلته من عندي/ausgemistet/
    // für immer entfernt/spurlos verschwunden/weg damit/
    // removed completely/scrubbed/flushed/sent to oblivion/
    // written off/struck off/crossed out) restored live.
    'threw it away', 'got rid of it', 'gotten rid of',
    'اتخلصت منه', 'تخلصت منه', 'شيلته من عندي',
    'مسحته من عندي', 'رميته بعيد', 'ausgemistet',
    'entsorgt und gelöscht', 'für immer entfernt',
    'restlos gelöscht', 'spurlos verschwunden', 'weg damit',
    'gelöscht und weg', 'removed completely',
    'completely removed', 'wiped from the system',
    'scrubbed', 'flushed', 'sent to oblivion',
    'written off', 'struck off', 'crossed out',
    // R23R47: binned/trashed/dumped-it spellings (binned it/
    // put it in the bin/trashed it/dumped it/ditched it/
    // chucked it/tossed it out/kicked it out/purged from the
    // system/in den Papierkorb geworfen/ausradiert/حطيته في
    // الزبالة/اتشال نهائيا/sent to the trash/put in the
    // trash/ceased to exist/erased from history/wiped off
    // the map) restored live.
    'binned it', 'put it in the bin', 'trashed it',
    'dumped it', 'ditched it', 'chucked it', 'tossed it out',
    'kicked it out', 'purged from the system',
    'in den papierkorb geworfen', 'ausradiert',
    'حطيته في الزبالة', 'اتشال نهائيا', 'sent to the trash',
    'put in the trash', 'ceased to exist',
    'erased from history', 'wiped off the map',
    // R23R48: flushed/packing/boot spellings (flushed it/
    // sent it packing/showed it the door/gave it the boot/
    // wiped it out/rubbed out/scrapped it/junked it/tore it
    // up/ripped it up/مسحته نهائي/حذفته خالص/شيلته من
    // البرنامج/demolished/pulverized/atomized/exterminated/
    // liquidated/terminated with prejudice) restored live.
    'flushed it', 'sent it packing', 'showed it the door',
    'gave it the boot', 'wiped it out', 'rubbed out',
    'scrapped it', 'junked it', 'tore it up', 'ripped it up',
    'مسحته نهائي', 'حذفته خالص', 'شيلته من البرنامج',
    'demolished', 'pulverized', 'atomized', 'exterminated',
    'liquidated', 'terminated with prejudice',
    // R23R49: drain/banish/boot spellings (wiped from
    // existence/down the drain/banished/exiled/cast out/
    // thrown overboard/deep-sixed/eighty-sixed/kicked to the
    // curb/shown the door/booted/ejected/expelled/اترمى برا/
    // مسحته من الوجود/اختفى نهائيا/اتشطب/مشطوب/gestrichen/
    // ausgetragen/aus der Liste gestrichen) restored live.
    'wiped from existence', 'down the drain',
    'sent down the drain', 'banished', 'exiled', 'cast out',
    'thrown overboard', 'deep-sixed', 'deep sixed',
    'eighty-sixed', '86ed', 'kicked to the curb',
    'shown the door', 'booted out', 'booted', 'ejected',
    'expelled', 'اترمى برا', 'رميته برا', 'مسحته من الوجود',
    'اختفى نهائيا', 'اتشطب', 'مشطوب', 'شطبته', 'gestrichen',
    'ausgetragen', 'رميته في الشارع', 'اترمى في الشارع',
    'شيلته من الوجود', 'محيته من الوجود',
    'aus der liste gestrichen', 'von der liste gestrichen',
    // R23R50: packing/boot/aside spellings (sent packing/
    // given the boot/kicked out the door/cast aside/اتمسح من
    // السيستم/verstoßen/rausgeworfen/اتشال من السيستم/مسحته
    // خالص/dead and gone/does not exist anymore/مش موجود
    // خلاص/انتهى خلاص) restored live.
    'sent packing', 'given the boot', 'kicked out the door',
    'cast aside', 'اتمسح من السيستم', 'verstoßen',
    'rausgeworfen', 'اتشال من السيستم', 'مسحته خالص',
    'dead and gone', 'does not exist anymore', 'مش موجود خلاص',
    'انتهى خلاص',
    // R23R51: kicked-out spellings (booted out the door/kicked
    // out/thrown out the door/pushed out/forced out/driven
    // out/chased out/run out of town/sent away/turned away/
    // turfed out/chucked out/اتطرد/طردته/مشيته/
    // rausgeschmissen/vor die Tür gesetzt/hinausgeworfen/
    // verbannt/ausgewiesen/gone missing forever/vanished
    // forever/اختفى للأبد/never existed/لم يوجد أصلا)
    // restored live.
    'booted out the door', 'kicked out', 'thrown out the door',
    'pushed out', 'forced out', 'driven out', 'chased out',
    'run out of town', 'sent away', 'turned away',
    'turfed out', 'chucked out', 'اتطرد', 'طردته',
    'طردته برا', 'مشيته', 'rausgeschmissen',
    'vor die tür gesetzt', 'hinausgeworfen', 'verbannt',
    'ausgewiesen', 'gone missing forever', 'vanished forever',
    'disappeared forever', 'اختفى للأبد', 'مش موجود للأبد',
    'never existed', 'لم يوجد أصلا',
    // R23R52: heave-ho/ousted spellings (given the heave-ho/
    // heaved out/thrown to the curb/cast away/deported/
    // ousted/struck from the register/kicked out for good/
    // اترفد/رفدته/فصلته/طرد نهائي/rausgeflogen/
    // ausgeschlossen/exmatrikuliert/weg für immer/endgültig
    // ausgewiesen) restored live.
    'given the heave-ho', 'heaved out', 'thrown to the curb',
    'cast away', 'deported', 'ousted',
    'struck from the register', 'kicked out for good',
    'expelled for good', 'اترفد', 'رفدته', 'فصلته',
    'طرد نهائي', 'مطرود نهائيا', 'rausgeflogen',
    'ausgeschlossen', 'exmatrikuliert', 'weg für immer',
    'für immer weg', 'endgültig ausgewiesen',
    'dauerhaft ausgeschlossen',
    // R23R53: roll/register spellings (removed from roll/
    // crossed off the list/wiped from the register/محذوف من
    // السجل/اتشال من القايمة/gelöscht worden/never coming
    // back/مش راجع تاني/خلاص مشي نهائي/dropped from the
    // roster/erased from the system/شطبناها/اتشطبت) live.
    'removed from roll', 'crossed off the list',
    'wiped from the register', 'محذوف من السجل',
    'اتشال من القايمة', 'gelöscht worden',
    'never coming back', 'مش راجع تاني', 'خلاص مشي نهائي',
    'dropped from the roster', 'erased from the system',
    'شطبناها', 'اتشطبت',
    // R23R54: roll/register spellings (struck from the roll/
    // taken off the register/off the roster/off the list/
    // removed/deleted from the list/شطب من السجل/اتشال من
    // السجل/محذوف من القائمة/شطبوه/aus dem Register
    // gestrichen/aus der Kartei gelöscht/von der Rolle
    // gestrichen/not coming back/gone and not returning/مش
    // هييجي تاني/خلاص سابنا/left/quit for good/removed from
    // the roster/struck off the roll/انشطب/محذوف من الكشف/
    // اتشال من الكشف) restored live.
    'struck from the roll', 'taken off the register',
    'off the roster', 'off the list', 'removed from the list',
    'deleted from the list', 'شطب من السجل', 'اتشال من السجل',
    'محذوف من القائمة', 'شطبوه', 'aus dem register gestrichen',
    'aus der kartei gelöscht', 'von der rolle gestrichen',
    'not coming back', 'gone and not returning',
    'مش هييجي تاني', 'خلاص سابنا', 'left for good',
    'quit for good', 'removed from the roster',
    'struck off the roll', 'انشطب', 'محذوف من الكشف',
    'اتشال من الكشف',
    // R23R55: deregister/expel/quit-school spellings
    // (deregistered/de-registered/taken off roll/off roll/
    // name removed from register/شطب اسمه/اتشطب اسمه/حذف
    // اسمه من الكشف/استبعاد نهائي/فصل نهائي/منقطع نهائيا/
    // ترك الدراسة نهائيا/abgemeldet/ausgeschult/Schule
    // verlassen/endgültig abgemeldet/expelled permanently/
    // permanently expelled/disenrolled/unenrolled/removed
    // from school/kicked out of school/اترفد نهائيا/مفصول
    // نهائيا/استبعد نهائيا/شطب نهائي/never returning/ساب
    // المدرسة نهائيا/ترك المدرسة/quit school/dropped out
    // permanently/permanent dropout/vom Unterricht
    // ausgeschlossen) restored live.
    'deregistered', 'de-registered', 'taken off roll',
    'off roll', 'name removed from register', 'شطب اسمه',
    'اتشطب اسمه', 'حذف اسمه من الكشف', 'استبعاد نهائي',
    'فصل نهائي', 'منقطع نهائيا', 'ترك الدراسة نهائيا',
    'abgemeldet', 'ausgeschult', 'schule verlassen',
    'endgültig abgemeldet', 'expelled permanently',
    'permanently expelled', 'disenrolled', 'unenrolled',
    'removed from school', 'kicked out of school',
    'اترفد نهائيا', 'مفصول نهائيا', 'استبعد نهائيا',
    'شطب نهائي', 'never returning', 'ساب المدرسة نهائيا',
    'ترك المدرسة', 'quit school', 'dropped out permanently',
    'permanent dropout', 'vom unterricht ausgeschlossen',
    // R23R56: school-expulsion spellings (struck off
    // register/removed from register/name struck off/off
    // the register/deregistration/permanently disenrolled/
    // unenrolled permanently/expelled from school/
    // dismissed from school/permanently dismissed/school
    // expulsion/طرد من المدرسة/مطرود من المدرسة/فصل من
    // المدرسة/مفصول من المدرسة/استبعاد من المدرسة/شطب من
    // المدرسة/حذف من المدرسة/منقطع عن الدراسة نهائيا/ترك
    // التعليم نهائيا/ساب التعليم/von der Schule verwiesen/
    // der Schule verwiesen/Schulverweis/endgültig
    // ausgeschlossen/von der Schule ausgeschlossen/aus der
    // Schule ausgeschlossen/Schule endgültig verlassen/
    // endgültig die Schule verlassen) restored live.
    'struck off register', 'removed from register',
    'name struck off', 'off the register', 'deregistration',
    'permanently disenrolled', 'disenrolled permanently',
    'unenrolled permanently', 'expelled from school',
    'dismissed from school', 'permanently dismissed',
    'school expulsion', 'طرد من المدرسة',
    'مطرود من المدرسة', 'فصل من المدرسة',
    'مفصول من المدرسة', 'استبعاد من المدرسة',
    'شطب من المدرسة', 'حذف من المدرسة',
    'منقطع عن الدراسة نهائيا', 'ترك التعليم نهائيا',
    'ساب التعليم', 'von der schule verwiesen',
    'der schule verwiesen', 'schulverweis',
    'endgültig ausgeschlossen',
    'von der schule ausgeschlossen',
    'aus der schule ausgeschlossen',
    'schule endgültig verlassen',
    'endgültig die schule verlassen',
    // R23R57: permanent-removal spellings (removed from
    // school roll/permanently removed from school/
    // permanent expulsion/طرد نهائي من المدرسة/شطب نهائي
    // من السجل/dauerhaft ausgeschlossen/endgültiger
    // Schulverweis/student record purged) restored live.
    'removed from school roll', 'name removed from roll',
    'permanently removed from school',
    'permanent school exclusion',
    'excluded from school permanently',
    'طرد نهائي من المدرسة', 'فصل نهائي من المدرسة',
    'شطب نهائي من السجل', 'حذف نهائي من السجلات',
    'منقطع نهائيا عن المدرسة', 'ترك المدرسة نهائيا',
    'محذوف نهائيا من السجل', 'انتهت علاقته بالمدرسة نهائيا',
    'dauerhaft ausgeschlossen', 'endgültiger schulverweis',
    'von der schule entfernt',
    'aus der schülerliste gestrichen',
    'endgültig von der schule abgemeldet',
    'schulausschluss endgültig', 'permanent expulsion',
    'expulsion permanent',
    'removed from enrollment permanently',
    'enrollment terminated permanently',
    'student record purged', 'record permanently erased',
    // R23R58: register/قيد spellings (struck off the
    // register/removed from the register/off the school
    // register/شطب من كشوف المدرسة/حذف من كشوف الطلاب/
    // استبعاد نهائي من المدرسة/قيد ملغي/vom Schulbesuch
    // ausgeschlossen/aus der Klasse entfernt/Schülerakte
    // gelöscht/permanently deregistered/record wiped/file
    // purged/no longer enrolled) restored live.
    'struck off the register', 'removed from the register', 'off the school register',
    'شطب من كشوف المدرسة', 'حذف من كشوف الطلاب', 'استبعاد نهائي من المدرسة',
    'منتهية قيده', 'انتهى قيده بالمدرسة', 'ألغي قيده',
    'إلغاء قيد الطالب', 'قيد ملغي', 'vom schulbesuch ausgeschlossen',
    'aus der klasse entfernt', 'schülerakte gelöscht', 'permanently deregistered',
    'deregistered permanently', 'record wiped', 'file purged',
    'no longer enrolled', 'not enrolled anymore', 'enrollment cancelled permanently',
    // R23R59: withdrawn/سحب ملفه/نقل من المدرسة/تم فصله/
    // record/account/profile/data deleted/struck off roll/
    // شطب من السجلات/enrollment terminated/registration
    // cancelled/Akte/Daten/Konto/Profil gelöscht live.
    'withdrawn from school', 'سحب ملفه', 'سحب ملف الطالب', 'نقل من المدرسة', 'غادر المدرسة نهائيا', 'تم فصله', 'انقطع عن الدراسة', 'dauerhaft abgemeldet', 'record deleted', 'account deleted', 'profile deleted', 'data deleted', 'removed permanently', 'struck off roll', 'off the roll', 'شطب من السجلات', 'حذف من السجلات', 'تم استبعاده', 'تم شطبه', 'محذوف نهائيا من المدرسة', 'enrollment terminated', 'terminated enrollment', 'registration cancelled', 'registration canceled', 'cancelled registration', 'deregistration complete', 'withdrawal complete', 'left the school permanently', 'school leaving final', 'akte gelöscht', 'daten gelöscht', 'konto gelöscht', 'profil gelöscht',
    // R23R60: removed from enrollment/dropped out/استبعد
    // من المدرسة/حذف حسابه/account closed/profile removed/
    // record erased/registration terminated live.
    'removed from enrollment', 'dropped out', 'dropped out of school', 'استبعد من المدرسة', 'تم استبعاده من المدرسة', 'حذف حسابه', 'أغلق حسابه', 'حذف ملفه', 'account closed', 'profile removed', 'record erased', 'data erased', 'account erased', 'profile erased', 'data removed', 'record removed', 'registration terminated', 'enrollment cancelled', 'enrollment canceled', 'أزيل من السجلات', 'رفع اسمه من السجلات',
    // R23R61: school withdrawal/transferred out/left the
    // school/enrollment ended/admission cancelled/user
    // deleted/student removed/حذف الطالب/سحب الملف/غادر
    // المدرسة/إلغاء التسجيل/von der Schule abgemeldet/
    // Schulabgang/Datensatz gelöscht restored live.
    'school withdrawal', 'transferred out', 'left the school',
    'enrollment ended', 'admission cancelled',
    'admission canceled', 'admission withdrawn',
    'user deleted', 'student removed', 'removed student',
    'حذف الطالب', 'تم حذف الطالب', 'سحب الملف',
    'غادر المدرسة', 'انقطع عن المدرسة', 'تم شطب الاسم',
    'إلغاء التسجيل', 'الغاء القيد', 'إنهاء القيد',
    'von der schule abgemeldet', 'schulabgang',
    'ausgeschieden', 'datensatz gelöscht',
    // R23R62: student expelled/تم طرد الطالب/membership
    // cancelled/إلغاء العضوية/account terminated/user
    // removed/تم حذف الحساب restored live.
    'student expelled', 'تم طرد الطالب',
    'تم فصله من المدرسة', 'membership cancelled',
    'membership canceled', 'membership terminated',
    'إلغاء العضوية', 'تم إلغاء العضوية',
    'mitgliedschaft gekündigt', 'account terminated',
    'user removed', 'تم حذف الحساب', 'حذف المستخدم',
    // R23R63: student dismissed/فصل الطالب/إلغاء الاشتراك/
    // subscription/contract ended/فسخ العقد/konto
    // geschlossen/vertrag gekündigt/unregistered/student
    // withdrawn/سحب التسجيل/إلغاء القبول/admission revoked/
    // name removed/record purged/account wiped live.
    'student dismissed', 'فصل الطالب', 'إلغاء الاشتراك',
    'subscription cancelled', 'subscription canceled',
    'subscription terminated', 'membership ended',
    'contract terminated', 'contract cancelled',
    'contract canceled', 'تم إنهاء العقد', 'فسخ العقد',
    'konto geschlossen', 'mitgliedschaft beendet',
    'vertrag gekündigt', 'unregistered',
    'student withdrawn', 'سحب التسجيل', 'إلغاء القبول',
    'admission revoked', 'enrollment revoked',
    'تم سحب القبول', 'name removed', 'شطب الاسم من السجل',
    'record purged', 'data purged', 'account wiped',
    // R23R64: permanently suspended/expulsion final/تم
    // إنهاء اشتراكه/membership revoked/account deactivated
    // permanently/registration revoked/enrollment
    // withdrawn/konto gekündigt/subscription ended/record
    // expunged/profile purged restored live.
    'student suspended permanently',
    'permanently suspended', 'تم إيقاف الطالب نهائيا',
    'expulsion final', 'final expulsion', 'تم إنهاء اشتراكه',
    'اشتراكه انتهى نهائيا', 'membership revoked',
    'تم إلغاء عضويته', 'account deactivated permanently',
    'deactivated permanently', 'تم تعطيل الحساب نهائيا',
    'registration revoked', 'تم سحب تسجيله',
    'enrollment withdrawn', 'student deregistered',
    'تم إلغاء قيده نهائيا', 'konto gekündigt',
    'vertrag beendet', 'mitgliedschaft gekündigt endgültig',
    'abonnement gekündigt', 'subscription ended',
    'plan cancelled permanently', 'تم فسخ اشتراكه',
    'حذف اشتراكه', 'record expunged', 'file expunged',
    'data expunged', 'profile purged', 'user purged',
    'student purged',
    // R23R65: expelled/dismissed permanently, تم طرد/فصل
    // الطالب نهائيا, account/membership/subscription/
    // contract terminated, تم إنهاء الحساب/عضويته/الاشتراك,
    // تم حذف ملفه/إلغاء تسجيله/فسخ العقد/إغلاق الحساب/
    // مسح البيانات/إزالة الطالب نهائيا, record destroyed,
    // data wiped, konto gelöscht/vertrag gekündigt
    // endgültig restored live.
    'student expelled permanently',
    'permanently expelled', 'تم طرد الطالب نهائيا',
    'تم فصل الطالب نهائيا', 'dismissed permanently',
    'تم إنهاء الحساب', 'profile deleted permanently',
    'تم حذف ملفه نهائيا', 'تم إلغاء تسجيله نهائيا',
    'تم إنهاء عضويته', 'تم إنهاء الاشتراك',
    'contract terminated permanently',
    'تم فسخ العقد نهائيا', 'user account closed permanently',
    'تم إغلاق الحساب نهائيا', 'record destroyed',
    'تم إتلاف السجل', 'data wiped', 'تم مسح البيانات نهائيا',
    'student removed permanently', 'تمت إزالة الطالب نهائيا',
    'konto gelöscht endgültig',
    'vertrag gekündigt endgültig',
    // R23R66: banned/blacklisted/deported/revoked/erased/
    // voided permanently, تم حظر/سحب التسجيل/العضوية/
    // الصلاحية/محو الملف/البيانات/إلغاء القيد/الاشتراك/
    // إبطال العقد/تطهير السجل/ترحيل الطالب نهائيا,
    // konto gesperrt endgültig restored live.
    'student banned permanently', 'تم حظر الطالب نهائيا',
    'account banned permanently', 'تم حظر الحساب نهائيا',
    'تم إلغاء القيد نهائيا',
    'registration revoked permanently',
    'تم سحب التسجيل نهائيا',
    'student blacklisted permanently',
    'تم إدراج الطالب في القائمة السوداء نهائيا',
    'profile erased permanently', 'تم محو الملف نهائيا',
    'membership revoked permanently',
    'تم سحب العضوية نهائيا',
    'subscription cancelled permanently',
    'تم إلغاء الاشتراك نهائيا',
    'contract voided permanently', 'تم إبطال العقد نهائيا',
    'تم تطهير السجل', 'data erased permanently',
    'تم محو البيانات نهائيا', 'konto gesperrt endgültig',
    'student deported permanently',
    'تم ترحيل الطالب نهائيا', 'access revoked permanently',
    'تم سحب الصلاحية نهائيا',
    // R23R67: disenrolled/struck off/record purged/
    // account/membership/subscription/access terminated/
    // deregistered/registration cancelled/withdrawn
    // permanently, تم إنهاء التسجيل/الحساب/العضوية/
    // الاشتراك/العقد/شطب الطالب/حذف السجل/الملف/
    // استبعاد الطالب/قطع الصلاحية/إلغاء تسجيل الطالب/
    // سحب الطالب نهائيا, konto gekündigt/schüler
    // ausgeschlossen endgültig restored live.
    'student disenrolled permanently',
    'تم إنهاء التسجيل نهائيا',
    'student struck off permanently',
    'تم شطب الطالب نهائيا',
    'تم شطب قيد الطالب',
    'record purged permanently',
    'تم حذف السجل نهائيا',
    'account terminated permanently',
    'تم إنهاء الحساب نهائيا',
    'تم استبعاد الطالب نهائيا',
    'membership terminated permanently',
    'تم إنهاء العضوية نهائيا',
    'subscription terminated permanently',
    'تم إنهاء الاشتراك نهائيا',
    'تم إنهاء العقد نهائيا',
    'access terminated permanently',
    'تم قطع الصلاحية نهائيا',
    'تم حذف الملف نهائيا',
    'konto gekündigt endgültig',
    'schüler ausgeschlossen endgültig',
    'student deregistered permanently',
    'تم إلغاء تسجيل الطالب نهائيا',
    'registration cancelled permanently',
    'تم إلغاء التسجيل نهائيا',
    'student withdrawn permanently',
    'تم سحب الطالب نهائيا',
    // R23R68: enrollment/admission revoked, account
    // closed, membership cancelled, unregistered, name
    // removed from register permanently, تم إلغاء
    // الالتحاق/العضوية/الحساب/العقد/الصلاحية/حذف اسم
    // الطالب من السجل/إنهاء الخدمة نهائيا, schüler
    // abgemeldet/konto geschlossen endgültig live.
    'enrollment revoked permanently',
    'admission revoked permanently',
    'account closed permanently',
    'membership cancelled permanently',
    'student unregistered permanently',
    'name removed from register permanently',
    'تم إلغاء الالتحاق نهائيا', 'تم إلغاء العضوية نهائيا',
    'تم إلغاء الحساب نهائيا', 'تم إلغاء العقد نهائيا',
    'تم إلغاء الصلاحية نهائيا',
    'تم حذف اسم الطالب من السجل نهائيا',
    'تم إنهاء الخدمة نهائيا',
    'schüler abgemeldet endgültig',
    'konto geschlossen endgültig',
    // R23R69: admission cancelled, profile deactivated/
    // removed, membership suspended, account frozen
    // permanently, تم إلغاء القبول/إيقاف العضوية/حذف
    // قيد الطالب/إنهاء التعاقد/إيقاف قيد الطالب/تجميد
    // الحساب/حذف حساب الطالب نهائيا, schüler
    // exmatrikuliert/konto deaktiviert/mitgliedschaft
    // beendet endgültig restored live.
    'admission cancelled permanently',
    'profile deactivated permanently',
    'membership suspended permanently',
    'account frozen permanently',
    'profile removed permanently',
    'تم إلغاء القبول نهائيا', 'تم إيقاف العضوية نهائيا',
    'تم حذف قيد الطالب نهائيا', 'تم إنهاء التعاقد نهائيا',
    'تم إيقاف قيد الطالب نهائيا', 'تم تجميد الحساب نهائيا',
    'تم حذف حساب الطالب نهائيا',
    'schüler exmatrikuliert endgültig',
    'konto deaktiviert endgültig',
    'mitgliedschaft beendet endgültig',
    // R23R70: enrollment/registration withdrawn, student
    // dismissed permanently, تم شطب قيد الطالب/حذف ملف
    // الطالب نهائيا, registrierung storniert/
    // mitgliedschaft/profil gelöscht endgültig live.
    'enrollment withdrawn permanently',
    'registration withdrawn permanently',
    'student dismissed permanently',
    'تم شطب قيد الطالب نهائيا', 'تم حذف ملف الطالب نهائيا',
    'registrierung storniert endgültig',
    'mitgliedschaft gelöscht endgültig',
    'profil gelöscht endgültig',
    // R23R71: تم إلغاء اشتراك/إغلاق حساب/منع الطالب
    // نهائيا, zugang gesperrt/entzogen, anmeldung
    // gelöscht, einschreibung storniert endgültig,
    // account blocked permanently restored live.
    'تم إلغاء اشتراك الطالب نهائيا',
    'تم إغلاق حساب الطالب نهائيا', 'تم منع الطالب نهائيا',
    'zugang gesperrt endgültig',
    'zugang entzogen endgültig',
    'anmeldung gelöscht endgültig',
    'einschreibung storniert endgültig',
    'account blocked permanently',
    // R23R72: konto/zugang endgültig geschlossen,
    // profil endgültig entfernt, benutzerkonto/
    // datensatz gelöscht endgültig, record deleted/
    // subscription ended permanently, حذف/إلغاء نهائي
    // للحساب/للاشتراك, mitgliedschaft endgültig beendet live.
    'konto endgültig geschlossen',
    'profil endgültig entfernt',
    'zugang endgültig geschlossen',
    'benutzerkonto gelöscht endgültig',
    'datensatz gelöscht endgültig',
    'record deleted permanently', 'حذف نهائي للحساب',
    'إلغاء نهائي للاشتراك',
    'mitgliedschaft endgültig beendet',
    'subscription ended permanently',
    // R23R73: profil endgültig gelöscht, zugang
    // endgültig entfernt, account permanently closed,
    // profile permanently deleted, user permanently
    // removed, حذف نهائي للملف, إلغاء نهائي للحساب,
    // mitgliedschaft endgültig gekündigt, vertrag
    // endgültig beendet, data permanently erased live.
    'profil endgültig gelöscht',
    'zugang endgültig entfernt',
    'account permanently closed',
    'profile permanently deleted',
    'user permanently removed', 'حذف نهائي للملف',
    'إلغاء نهائي للحساب',
    'mitgliedschaft endgültig gekündigt',
    'vertrag endgültig beendet',
    'data permanently erased',
    // R23R74: account permanently erased, profile
    // permanently removed, user/data permanently
    // deleted, konto/zugang endgültig gelöscht, vertrag
    // endgültig gekündigt, حذف نهائي للبيانات/للمستخدم,
    // إغلاق نهائي للحساب, تم حذف الحساب نهائيا,
    // subscription/membership permanently cancelled,
    // account permanently terminated restored live.
    'account permanently erased',
    'profile permanently removed',
    'user permanently deleted',
    'data permanently deleted',
    'konto endgültig gelöscht',
    'zugang endgültig gelöscht',
    'vertrag endgültig gekündigt', 'حذف نهائي للبيانات',
    'حذف نهائي للمستخدم', 'إغلاق نهائي للحساب',
    'تم حذف الحساب نهائيا',
    'subscription permanently cancelled',
    'membership permanently cancelled',
    'account permanently terminated',
    // R23R75: account/data/record permanently wiped,
    // student permanently removed, zugang endgültig
    // gesperrt, benutzer/daten endgültig gelöscht,
    // subscription/membership permanently terminated,
    // account permanently cancelled, تم حذف البيانات
    // نهائيا, إغلاق نهائي للاشتراك restored live.
    'account permanently wiped',
    'data permanently wiped', 'record permanently wiped',
    'student permanently removed',
    'zugang endgültig gesperrt',
    'benutzer endgültig gelöscht',
    'daten endgültig gelöscht',
    'subscription permanently terminated',
    'membership permanently terminated',
    'account permanently cancelled',
    'تم حذف البيانات نهائيا', 'إغلاق نهائي للاشتراك',
    // R23R76: profile/user permanently erased/wiped,
    // تم محو الحساب نهائيا, محو الحساب نهائيا, تم مسح
    // الحساب نهائيا restored live.
    'profile permanently erased',
    'user permanently erased',
    'profile permanently wiped', 'user permanently wiped',
    'تم محو الحساب نهائيا', 'محو الحساب نهائيا',
    'تم مسح الحساب نهائيا',
    // R23R77: workspace/account permanently
    // deleted/erased/wiped, إغلاق الحساب نهائيا,
    // حساب مغلق نهائيا, تم حذف مساحة العمل نهائيا live.
    'workspace permanently deleted',
    'account permanently deleted',
    'workspace permanently erased',
    'workspace permanently wiped',
    'إغلاق الحساب نهائيا', 'حساب مغلق نهائيا',
    'تم حذف مساحة العمل نهائيا',
    // R23R78: organization/organisation/institution
    // permanently deleted/erased/wiped, تم حذف
    // المؤسسة/المنظمة نهائيا, حذف المؤسسة نهائيا,
    // المؤسسة محذوفة نهائيا, تم محو/إغلاق المؤسسة
    // نهائيا restored live.
    'organization permanently deleted',
    'organization permanently erased',
    'organization permanently wiped',
    'organisation permanently deleted',
    'institution permanently deleted',
    'تم حذف المؤسسة نهائيا', 'تم حذف المنظمة نهائيا',
    'حذف المؤسسة نهائيا', 'المؤسسة محذوفة نهائيا',
    'تم محو المؤسسة نهائيا', 'إغلاق المؤسسة نهائيا',
    // R23R79: team permanently deleted/erased/wiped,
    // تم حذف الفريق نهائيا, حذف الفريق نهائيا, الفريق
    // محذوف نهائيا, تم محو/إغلاق الفريق نهائيا live.
    'team permanently deleted',
    'team permanently erased', 'team permanently wiped',
    'تم حذف الفريق نهائيا', 'حذف الفريق نهائيا',
    'الفريق محذوف نهائيا', 'تم محو الفريق نهائيا',
    'إغلاق الفريق نهائيا',
    // R23R80: group permanently deleted/erased/wiped,
    // تم حذف المجموعة نهائيا, حذف المجموعة نهائيا,
    // المجموعة محذوفة نهائيا, تم محو/إغلاق المجموعة
    // نهائيا live.
    'group permanently deleted',
    'group permanently erased', 'group permanently wiped',
    'تم حذف المجموعة نهائيا', 'حذف المجموعة نهائيا',
    'المجموعة محذوفة نهائيا', 'تم محو المجموعة نهائيا',
    'إغلاق المجموعة نهائيا',
    // R23R81: channel permanently deleted/erased/wiped,
    // تم حذف القناة نهائيا, حذف القناة نهائيا, القناة
    // محذوفة نهائيا, تم محو/إغلاق القناة نهائيا live.
    'channel permanently deleted',
    'channel permanently erased', 'channel permanently wiped',
    'تم حذف القناة نهائيا', 'حذف القناة نهائيا',
    'القناة محذوفة نهائيا', 'تم محو القناة نهائيا',
    'إغلاق القناة نهائيا',
    // R23R82: server permanently deleted/erased/wiped,
    // تم حذف الخادم نهائيا, حذف الخادم نهائيا, الخادم
    // محذوف نهائيا, تم محو/إغلاق الخادم نهائيا live.
    'server permanently deleted',
    'server permanently erased', 'server permanently wiped',
    'تم حذف الخادم نهائيا', 'حذف الخادم نهائيا',
    'الخادم محذوف نهائيا', 'تم محو الخادم نهائيا',
    'إغلاق الخادم نهائيا',
    // R23R83: database permanently deleted/erased/
    // wiped, تم حذف قاعدة البيانات نهائيا, حذف قاعدة
    // البيانات نهائيا, قاعدة البيانات محذوفة نهائيا,
    // تم محو/إغلاق قاعدة البيانات نهائيا live.
    'database permanently deleted',
    'database permanently erased', 'database permanently wiped',
    'تم حذف قاعدة البيانات نهائيا', 'حذف قاعدة البيانات نهائيا',
    'قاعدة البيانات محذوفة نهائيا', 'تم محو قاعدة البيانات نهائيا',
    'إغلاق قاعدة البيانات نهائيا',
    // R23R84: backup permanently deleted/erased/wiped,
    // تم حذف النسخة الاحتياطية نهائيا, حذف النسخة
    // الاحتياطية نهائيا, النسخة الاحتياطية محذوفة
    // نهائيا, تم محو/إغلاق النسخة الاحتياطية نهائيا live.
    'backup permanently deleted',
    'backup permanently erased', 'backup permanently wiped',
    'تم حذف النسخة الاحتياطية نهائيا',
    'حذف النسخة الاحتياطية نهائيا',
    'النسخة الاحتياطية محذوفة نهائيا',
    'تم محو النسخة الاحتياطية نهائيا',
    'إغلاق النسخة الاحتياطية نهائيا',
    // R23R85: snapshot permanently deleted/erased/wiped,
    // تم حذف اللقطة نهائيا, حذف اللقطة نهائيا, اللقطة
    // محذوفة نهائيا, تم محو/إغلاق اللقطة نهائيا live.
    'snapshot permanently deleted',
    'snapshot permanently erased', 'snapshot permanently wiped',
    'تم حذف اللقطة نهائيا',
    'حذف اللقطة نهائيا',
    'اللقطة محذوفة نهائيا',
    'تم محو اللقطة نهائيا',
    'إغلاق اللقطة نهائيا',
    // R23R86: archive permanently deleted/erased/wiped,
    // تم حذف الأرشيف نهائيا, حذف الأرشيف نهائيا, الأرشيف
    // محذوف نهائيا, تم محو/إغلاق الأرشيف نهائيا live.
    'archive permanently deleted',
    'archive permanently erased', 'archive permanently wiped',
    'تم حذف الأرشيف نهائيا',
    'حذف الأرشيف نهائيا',
    'الأرشيف محذوف نهائيا',
    'تم محو الأرشيف نهائيا',
    'إغلاق الأرشيف نهائيا',
    // R23R87: folder permanently deleted/erased/wiped,
    // تم حذف المجلد نهائيا, حذف المجلد نهائيا, المجلد
    // محذوف نهائيا, تم محو/إغلاق المجلد نهائيا live.
    'folder permanently deleted',
    'folder permanently erased', 'folder permanently wiped',
    'تم حذف المجلد نهائيا', 'حذف المجلد نهائيا',
    'المجلد محذوف نهائيا', 'تم محو المجلد نهائيا',
    'إغلاق المجلد نهائيا',
    // R23R88: directory permanently deleted/erased/
    // wiped, تم حذف الدليل نهائيا, حذف الدليل نهائيا,
    // الدليل محذوف نهائيا, تم محو/إغلاق الدليل نهائيا live.
    'directory permanently deleted',
    'directory permanently erased',
    'directory permanently wiped',
    'تم حذف الدليل نهائيا', 'حذف الدليل نهائيا',
    'الدليل محذوف نهائيا', 'تم محو الدليل نهائيا',
    'إغلاق الدليل نهائيا',
    // R23R89: registry permanently deleted/erased/
    // wiped, تم حذف السجل نهائيا, حذف السجل نهائيا,
    // السجل محذوف نهائيا, تم محو/إغلاق السجل نهائيا live.
    'registry permanently deleted',
    'registry permanently erased',
    'registry permanently wiped',
    'تم حذف السجل نهائيا', 'حذف السجل نهائيا',
    'السجل محذوف نهائيا', 'تم محو السجل نهائيا',
    'إغلاق السجل نهائيا',
    // R23R90: record permanently deleted/removed,
    // تم مسح/مسح السجل نهائيا, السجل ممسوح نهائيا,
    // تم إتلاف/إلغاء السجل نهائيا and نهائياً spellings
    // restored live (record permanently erased/wiped,
    // تم حذف السجل نهائيا held).
    'record permanently deleted',
    'record permanently removed',
    'records permanently deleted',
    'تم مسح السجل نهائيا', 'مسح السجل نهائيا',
    'السجل ممسوح نهائيا', 'تم إتلاف السجل نهائيا',
    'تم إلغاء السجل نهائيا', 'إلغاء السجل نهائيا',
    'تم حذف السجل نهائياً', 'حذف السجل نهائياً',
    'السجل محذوف نهائياً', 'تم محو السجل نهائياً',
    'إغلاق السجل نهائياً',
    // R23R91: entry/entries permanently deleted/
    // removed/erased/wiped, تم حذف/حذف القيد نهائيا
    // and kin restored live (record permanently
    // deleted, تم حذف السجل نهائيا held).
    'entry permanently deleted',
    'entry permanently removed',
    'entry permanently erased',
    'entry permanently wiped',
    'entries permanently deleted',
    'entries permanently removed',
    'تم حذف القيد نهائيا', 'حذف القيد نهائيا',
    'القيد محذوف نهائيا', 'تم مسح القيد نهائيا',
    'مسح القيد نهائيا', 'القيد ممسوح نهائيا',
    'تم إتلاف القيد نهائيا', 'تم محو القيد نهائيا',
    'إغلاق القيد نهائيا',
    'تم حذف القيد نهائياً', 'حذف القيد نهائياً',
    'القيد محذوف نهائياً',
    // R23R92: item/items permanently deleted/removed/
    // erased/wiped, تم حذف/حذف البند نهائيا and kin
    // restored live (entry permanently deleted held).
    'item permanently deleted', 'item permanently removed',
    'item permanently erased', 'item permanently wiped',
    'items permanently deleted', 'items permanently removed',
    'items permanently erased', 'items permanently wiped',
    'تم حذف البند نهائيا', 'حذف البند نهائيا',
    'البند محذوف نهائيا', 'تم مسح البند نهائيا',
    'مسح البند نهائيا', 'البند ممسوح نهائيا',
    'تم إتلاف البند نهائيا', 'تم محو البند نهائيا',
    'إغلاق البند نهائيا',
    'تم حذف البند نهائياً', 'حذف البند نهائياً',
    'البند محذوف نهائياً',
    // R23R93: object/objects permanently deleted/
    // removed/erased/wiped, تم حذف/حذف العنصر نهائيا
    // and kin restored live (item permanently
    // deleted, تم حذف البند نهائيا held).
    'object permanently deleted',
    'object permanently removed',
    'object permanently erased',
    'object permanently wiped',
    'objects permanently deleted',
    'objects permanently removed',
    'objects permanently erased',
    'objects permanently wiped',
    'تم حذف العنصر نهائيا', 'حذف العنصر نهائيا',
    'العنصر محذوف نهائيا', 'تم مسح العنصر نهائيا',
    'مسح العنصر نهائيا', 'العنصر ممسوح نهائيا',
    'تم إتلاف العنصر نهائيا', 'تم محو العنصر نهائيا',
    'إغلاق العنصر نهائيا',
    'تم حذف العنصر نهائياً', 'حذف العنصر نهائياً',
    'العنصر محذوف نهائياً',
    // R23R94: document/documents permanently deleted/
    // removed/erased/wiped, تم حذف/حذف المستند نهائيا
    // and kin restored live (object permanently
    // deleted, تم حذف العنصر نهائيا held).
    'document permanently deleted',
    'document permanently removed',
    'document permanently erased',
    'document permanently wiped',
    'documents permanently deleted',
    'documents permanently removed',
    'documents permanently erased',
    'documents permanently wiped',
    'تم حذف المستند نهائيا', 'حذف المستند نهائيا',
    'المستند محذوف نهائيا', 'تم مسح المستند نهائيا',
    'مسح المستند نهائيا', 'المستند ممسوح نهائيا',
    'تم إتلاف المستند نهائيا', 'تم محو المستند نهائيا',
    'إغلاق المستند نهائيا',
    'تم حذف المستند نهائياً', 'حذف المستند نهائياً',
    'المستند محذوف نهائياً',
    // R23R95: file/files permanently deleted/removed/
    // erased/wiped, تم حذف/حذف الملف نهائيا and kin
    // restored live (document permanently deleted,
    // تم حذف المستند نهائيا held).
    'file permanently deleted', 'file permanently removed',
    'file permanently erased', 'file permanently wiped',
    'files permanently deleted', 'files permanently removed',
    'files permanently erased', 'files permanently wiped',
    'تم حذف الملف نهائيا', 'حذف الملف نهائيا',
    'الملف محذوف نهائيا', 'تم مسح الملف نهائيا',
    'مسح الملف نهائيا', 'الملف ممسوح نهائيا',
    'تم إتلاف الملف نهائيا', 'تم محو الملف نهائيا',
    'إغلاق الملف نهائيا',
    'تم حذف الملف نهائياً', 'حذف الملف نهائياً',
    'الملف محذوف نهائياً',
    // R23R96: folder permanently removed, folders
    // permanently deleted/removed/erased/wiped, تم
    // مسح/مسح المجلد نهائيا and kin restored live
    // (folder permanently deleted, تم حذف المجلد
    // نهائيا, file permanently deleted held).
    'folder permanently removed',
    'folders permanently deleted',
    'folders permanently removed',
    'folders permanently erased',
    'folders permanently wiped',
    'تم مسح المجلد نهائيا', 'مسح المجلد نهائيا',
    'المجلد ممسوح نهائيا', 'تم إتلاف المجلد نهائيا',
    'تم محو المجلد نهائيا',
    'تم حذف المجلد نهائياً', 'حذف المجلد نهائياً',
    'المجلد محذوف نهائياً',
    // R23R97: attachment/attachments permanently
    // deleted/removed/erased/wiped, تم حذف/مسح
    // المرفق نهائيا and kin restored live (folder
    // permanently deleted held).
    'attachment permanently deleted',
    'attachment permanently removed',
    'attachment permanently erased',
    'attachment permanently wiped',
    'attachments permanently deleted',
    'attachments permanently removed',
    'attachments permanently erased',
    'attachments permanently wiped',
    'تم حذف المرفق نهائيا', 'حذف المرفق نهائيا',
    'المرفق محذوف نهائيا', 'تم مسح المرفق نهائيا',
    'مسح المرفق نهائيا', 'المرفق ممسوح نهائيا',
    'تم إتلاف المرفق نهائيا', 'تم محو المرفق نهائيا',
    'إغلاق المرفق نهائيا',
    'تم حذف المرفق نهائياً', 'حذف المرفق نهائياً',
    'المرفق محذوف نهائياً',
    // R23R98: image/images permanently deleted/removed/
    // erased/wiped, تم حذف/مسح الصورة نهائيا and kin
    // restored live (attachment permanently deleted held).
    'image permanently deleted', 'image permanently removed',
    'image permanently erased', 'image permanently wiped',
    'images permanently deleted', 'images permanently removed',
    'images permanently erased', 'images permanently wiped',
    'تم حذف الصورة نهائيا', 'حذف الصورة نهائيا',
    'الصورة محذوفة نهائيا', 'تم مسح الصورة نهائيا',
    'مسح الصورة نهائيا', 'الصورة ممسوحة نهائيا',
    'تم إتلاف الصورة نهائيا', 'تم محو الصورة نهائيا',
    'إغلاق الصورة نهائيا',
    'تم حذف الصورة نهائياً', 'حذف الصورة نهائياً',
    'الصورة محذوفة نهائياً',
    // R23R99: photo/photos permanently deleted/
    // removed/erased/wiped restored live (image
    // permanently deleted held).
    'photo permanently deleted', 'photo permanently removed',
    'photo permanently erased', 'photo permanently wiped',
    'photos permanently deleted', 'photos permanently removed',
    'photos permanently erased', 'photos permanently wiped',
    // R23R100: picture/pictures permanently deleted/
    // removed/erased/wiped restored live (photo
    // permanently deleted held).
    'picture permanently deleted', 'picture permanently removed',
    'picture permanently erased', 'picture permanently wiped',
    'pictures permanently deleted', 'pictures permanently removed',
    'pictures permanently erased', 'pictures permanently wiped',
    // R23R101: video/videos permanently deleted/removed/
    // erased/wiped restored live (picture permanently
    // deleted held).
    'video permanently deleted', 'video permanently removed',
    'video permanently erased', 'video permanently wiped',
    'videos permanently deleted', 'videos permanently removed',
    'videos permanently erased', 'videos permanently wiped',
    // R23R102: audio/audios permanently deleted/removed/
    // erased/wiped restored live (video permanently
    // deleted held).
    'audio permanently deleted', 'audio permanently removed',
    'audio permanently erased', 'audio permanently wiped',
    'audios permanently deleted', 'audios permanently removed',
    'audios permanently erased', 'audios permanently wiped',
    // R23R103: recording/recordings permanently deleted/
    // removed/erased/wiped restored live (audio
    // permanently deleted held).
    'recording permanently deleted', 'recording permanently removed',
    'recording permanently erased', 'recording permanently wiped',
    'recordings permanently deleted', 'recordings permanently removed',
    'recordings permanently erased', 'recordings permanently wiped',
    // R23R104: voice/voices/clip/clips permanently
    // deleted/removed/erased/wiped restored live
    // (recording permanently deleted held).
    'voice permanently deleted', 'voice permanently removed',
    'voice permanently erased', 'voice permanently wiped',
    'voices permanently deleted', 'voices permanently removed',
    'voices permanently erased', 'voices permanently wiped',
    'clip permanently deleted', 'clip permanently removed',
    'clip permanently erased', 'clip permanently wiped',
    'clips permanently deleted', 'clips permanently removed',
    'clips permanently erased', 'clips permanently wiped',
    // R23R105: memo/memos/note/notes permanently
    // deleted/removed/erased/wiped restored live
    // (voice permanently deleted held).
    'memo permanently deleted', 'memo permanently removed',
    'memo permanently erased', 'memo permanently wiped',
    'memos permanently deleted', 'memos permanently removed',
    'memos permanently erased', 'memos permanently wiped',
    'note permanently deleted', 'note permanently removed',
    'note permanently erased', 'note permanently wiped',
    'notes permanently deleted', 'notes permanently removed',
    'notes permanently erased', 'notes permanently wiped',
    // R23R106: letter/letters/message/messages
    // permanently deleted/removed/erased/wiped restored
    // live (memo permanently deleted held).
    'letter permanently deleted', 'letter permanently removed',
    'letter permanently erased', 'letter permanently wiped',
    'letters permanently deleted', 'letters permanently removed',
    'letters permanently erased', 'letters permanently wiped',
    'message permanently deleted', 'message permanently removed',
    'message permanently erased', 'message permanently wiped',
    'messages permanently deleted', 'messages permanently removed',
    'messages permanently erased', 'messages permanently wiped',
    // R23R107: email/emails/text/texts permanently
    // deleted/removed/erased/wiped restored live
    // (letter permanently deleted held).
    'email permanently deleted', 'email permanently removed',
    'email permanently erased', 'email permanently wiped',
    'emails permanently deleted', 'emails permanently removed',
    'emails permanently erased', 'emails permanently wiped',
    'text permanently deleted', 'text permanently removed',
    'text permanently erased', 'text permanently wiped',
    'texts permanently deleted', 'texts permanently removed',
    'texts permanently erased', 'texts permanently wiped',
    // R23R108: post/posts/comment/comments permanently
    // deleted/removed/erased/wiped restored live
    // (email permanently deleted held).
    'post permanently deleted', 'post permanently removed',
    'post permanently erased', 'post permanently wiped',
    'posts permanently deleted', 'posts permanently removed',
    'posts permanently erased', 'posts permanently wiped',
    'comment permanently deleted', 'comment permanently removed',
    'comment permanently erased', 'comment permanently wiped',
    'comments permanently deleted', 'comments permanently removed',
    'comments permanently erased', 'comments permanently wiped',
    // R23R109: story/stories/reel/reels permanently
    // deleted/removed/erased/wiped restored live
    // (post permanently deleted held).
    'story permanently deleted',
    'story permanently removed',
    'story permanently erased',
    'story permanently wiped',
    'stories permanently deleted',
    'stories permanently removed',
    'stories permanently erased',
    'stories permanently wiped',
    'reel permanently deleted',
    'reel permanently removed',
    'reel permanently erased',
    'reel permanently wiped',
    'reels permanently deleted',
    'reels permanently removed',
    'reels permanently erased',
    'reels permanently wiped',
    // R23R110: album/albums/playlist/playlists
    // permanently deleted/removed/erased/wiped
    // restored live (story permanently deleted held).
    'album permanently deleted',
    'album permanently removed',
    'album permanently erased',
    'album permanently wiped',
    'albums permanently deleted',
    'albums permanently removed',
    'albums permanently erased',
    'albums permanently wiped',
    'playlist permanently deleted',
    'playlist permanently removed',
    'playlist permanently erased',
    'playlist permanently wiped',
    'playlists permanently deleted',
    'playlists permanently removed',
    'playlists permanently erased',
    'playlists permanently wiped',
    // R23R111: channel/channels/group/groups
    // permanently deleted/removed/erased/wiped
    // restored live (album permanently deleted held).
    'channel permanently deleted',
    'channel permanently removed',
    'channel permanently erased',
    'channel permanently wiped',
    'channels permanently deleted',
    'channels permanently removed',
    'channels permanently erased',
    'channels permanently wiped',
    'group permanently deleted',
    'group permanently removed',
    'group permanently erased',
    'group permanently wiped',
    'groups permanently deleted',
    'groups permanently removed',
    'groups permanently erased',
    'groups permanently wiped',
    // R23R112: page/pages/profiles permanently
    // deleted/removed/erased/wiped restored live
    // (profile/channel permanently deleted held).
    'page permanently deleted',
    'page permanently removed',
    'page permanently erased',
    'page permanently wiped',
    'pages permanently deleted',
    'pages permanently removed',
    'pages permanently erased',
    'pages permanently wiped',
    'profiles permanently deleted',
    'profiles permanently removed',
    'profiles permanently erased',
    'profiles permanently wiped',
    // R23R113: account/accounts/user/users permanently
    // deleted/removed/erased/wiped restored live
    // (page/profiles permanently deleted held).
    'account permanently deleted',
    'account permanently removed',
    'account permanently erased',
    'account permanently wiped',
    'accounts permanently deleted',
    'accounts permanently removed',
    'accounts permanently erased',
    'accounts permanently wiped',
    'user permanently deleted',
    'user permanently removed',
    'user permanently erased',
    'user permanently wiped',
    'users permanently deleted',
    'users permanently removed',
    'users permanently erased',
    'users permanently wiped',
    // R23R114: member/members/visitor/visitors
    // permanently deleted/removed/erased/wiped
    // restored live (account/users held).
    'member permanently deleted',
    'member permanently removed',
    'member permanently erased',
    'member permanently wiped',
    'members permanently deleted',
    'members permanently removed',
    'members permanently erased',
    'members permanently wiped',
    'visitor permanently deleted',
    'visitor permanently removed',
    'visitor permanently erased',
    'visitor permanently wiped',
    'visitors permanently deleted',
    'visitors permanently removed',
    'visitors permanently erased',
    'visitors permanently wiped',
    // R23R115: participant/participants/attendee/
    // attendees permanently deleted/removed/erased/
    // wiped restored live (member/visitors held).
    'participant permanently deleted',
    'participant permanently removed',
    'participant permanently erased',
    'participant permanently wiped',
    'participants permanently deleted',
    'participants permanently removed',
    'participants permanently erased',
    'participants permanently wiped',
    'attendee permanently deleted',
    'attendee permanently removed',
    'attendee permanently erased',
    'attendee permanently wiped',
    'attendees permanently deleted',
    'attendees permanently removed',
    'attendees permanently erased',
    'attendees permanently wiped',
    // R23R116: guest/guests/subscriber/subscribers
    // permanently deleted/removed/erased/wiped
    // restored live (participant/attendees held).
    'guest permanently deleted',
    'guest permanently removed',
    'guest permanently erased',
    'guest permanently wiped',
    'guests permanently deleted',
    'guests permanently removed',
    'guests permanently erased',
    'guests permanently wiped',
    'subscriber permanently deleted',
    'subscriber permanently removed',
    'subscriber permanently erased',
    'subscriber permanently wiped',
    'subscribers permanently deleted',
    'subscribers permanently removed',
    'subscribers permanently erased',
    'subscribers permanently wiped',
    // R23R117: follower/followers/friend/friends
    // permanently deleted/removed/erased/wiped
    // restored live (guest/subscribers held).
    'follower permanently deleted',
    'follower permanently removed',
    'follower permanently erased',
    'follower permanently wiped',
    'followers permanently deleted',
    'followers permanently removed',
    'followers permanently erased',
    'followers permanently wiped',
    'friend permanently deleted',
    'friend permanently removed',
    'friend permanently erased',
    'friend permanently wiped',
    'friends permanently deleted',
    'friends permanently removed',
    'friends permanently erased',
    'friends permanently wiped',
    // R23R118: viewer/viewers/listener/listeners
    // permanently deleted/removed/erased/wiped
    // restored live (follower/friends held).
    'viewer permanently deleted',
    'viewer permanently removed',
    'viewer permanently erased',
    'viewer permanently wiped',
    'viewers permanently deleted',
    'viewers permanently removed',
    'viewers permanently erased',
    'viewers permanently wiped',
    'listener permanently deleted',
    'listener permanently removed',
    'listener permanently erased',
    'listener permanently wiped',
    'listeners permanently deleted',
    'listeners permanently removed',
    'listeners permanently erased',
    'listeners permanently wiped',
    // R23R119: reader/readers/spectator/spectators
    // permanently deleted/removed/erased/wiped
    // restored live (viewer/listeners held).
    'reader permanently deleted',
    'reader permanently removed',
    'reader permanently erased',
    'reader permanently wiped',
    'readers permanently deleted',
    'readers permanently removed',
    'readers permanently erased',
    'readers permanently wiped',
    'spectator permanently deleted',
    'spectator permanently removed',
    'spectator permanently erased',
    'spectator permanently wiped',
    'spectators permanently deleted',
    'spectators permanently removed',
    'spectators permanently erased',
    'spectators permanently wiped',
    // R23R120: observer/observers/onlooker/onlookers
    // permanently deleted/removed/erased/wiped
    // restored live (reader/spectators held).
    'observer permanently deleted',
    'observer permanently removed',
    'observer permanently erased',
    'observer permanently wiped',
    'observers permanently deleted',
    'observers permanently removed',
    'observers permanently erased',
    'observers permanently wiped',
    'onlooker permanently deleted',
    'onlooker permanently removed',
    'onlooker permanently erased',
    'onlooker permanently wiped',
    'onlookers permanently deleted',
    'onlookers permanently removed',
    'onlookers permanently erased',
    'onlookers permanently wiped',
    // R23R121: bystander/bystanders/witness/witnesses
    // permanently deleted/removed/erased/wiped
    // restored live (observer/onlookers held).
    'bystander permanently deleted',
    'bystander permanently removed',
    'bystander permanently erased',
    'bystander permanently wiped',
    'bystanders permanently deleted',
    'bystanders permanently removed',
    'bystanders permanently erased',
    'bystanders permanently wiped',
    'witness permanently deleted',
    'witness permanently removed',
    'witness permanently erased',
    'witness permanently wiped',
    'witnesses permanently deleted',
    'witnesses permanently removed',
    'witnesses permanently erased',
    'witnesses permanently wiped',
    // R23R122: passerby/passersby/eyewitness/
    // eyewitnesses permanently deleted/removed/
    // erased/wiped restored live (bystander/
    // witnesses held).
    'passerby permanently deleted',
    'passerby permanently removed',
    'passerby permanently erased',
    'passerby permanently wiped',
    'passersby permanently deleted',
    'passersby permanently removed',
    'passersby permanently erased',
    'passersby permanently wiped',
    'eyewitness permanently deleted',
    'eyewitness permanently removed',
    'eyewitness permanently erased',
    'eyewitness permanently wiped',
    'eyewitnesses permanently deleted',
    'eyewitnesses permanently removed',
    'eyewitnesses permanently erased',
    'eyewitnesses permanently wiped',
    // R23R123: audience/audiences/pedestrian/
    // pedestrians permanently deleted/removed/
    // erased/wiped restored live (passerby/
    // eyewitnesses held).
    'audience permanently deleted',
    'audience permanently removed',
    'audience permanently erased',
    'audience permanently wiped',
    'audiences permanently deleted',
    'audiences permanently removed',
    'audiences permanently erased',
    'audiences permanently wiped',
    'pedestrian permanently deleted',
    'pedestrian permanently removed',
    'pedestrian permanently erased',
    'pedestrian permanently wiped',
    'pedestrians permanently deleted',
    'pedestrians permanently removed',
    'pedestrians permanently erased',
    'pedestrians permanently wiped',
    // R23R124: commuter/commuters/traveler/
    // travelers permanently deleted/removed/
    // erased/wiped restored live (audience/
    // pedestrians held).
    'commuter permanently deleted',
    'commuter permanently removed',
    'commuter permanently erased',
    'commuter permanently wiped',
    'commuters permanently deleted',
    'commuters permanently removed',
    'commuters permanently erased',
    'commuters permanently wiped',
    'traveler permanently deleted',
    'traveler permanently removed',
    'traveler permanently erased',
    'traveler permanently wiped',
    'travelers permanently deleted',
    'travelers permanently removed',
    'travelers permanently erased',
    'travelers permanently wiped',
    // R23R125: passenger/passengers/tourist/
    // tourists permanently deleted/removed/
    // erased/wiped restored live (commuter/
    // travelers held).
    'passenger permanently deleted',
    'passenger permanently removed',
    'passenger permanently erased',
    'passenger permanently wiped',
    'passengers permanently deleted',
    'passengers permanently removed',
    'passengers permanently erased',
    'passengers permanently wiped',
    'tourist permanently deleted',
    'tourist permanently removed',
    'tourist permanently erased',
    'tourist permanently wiped',
    'tourists permanently deleted',
    'tourists permanently removed',
    'tourists permanently erased',
    'tourists permanently wiped',
    // R23R126: driver/drivers/rider/
    // riders permanently deleted/removed/
    // erased/wiped restored live (passenger/
    // tourists held).
    'driver permanently deleted',
    'driver permanently removed',
    'driver permanently erased',
    'driver permanently wiped',
    'drivers permanently deleted',
    'drivers permanently removed',
    'drivers permanently erased',
    'drivers permanently wiped',
    'rider permanently deleted',
    'rider permanently removed',
    'rider permanently erased',
    'rider permanently wiped',
    'riders permanently deleted',
    'riders permanently removed',
    'riders permanently erased',
    'riders permanently wiped',
    // R23R127: conductor/conductors/operator/
    // operators permanently deleted/removed/
    // erased/wiped restored live (driver/
    // riders held).
    'conductor permanently deleted',
    'conductor permanently removed',
    'conductor permanently erased',
    'conductor permanently wiped',
    'conductors permanently deleted',
    'conductors permanently removed',
    'conductors permanently erased',
    'conductors permanently wiped',
    'operator permanently deleted',
    'operator permanently removed',
    'operator permanently erased',
    'operator permanently wiped',
    'operators permanently deleted',
    'operators permanently removed',
    'operators permanently erased',
    'operators permanently wiped',
    // R23R128: pilot/pilots/captain/
    // captains permanently deleted/removed/
    // erased/wiped restored live (conductor/
    // operators held).
    'pilot permanently deleted',
    'pilot permanently removed',
    'pilot permanently erased',
    'pilot permanently wiped',
    'pilots permanently deleted',
    'pilots permanently removed',
    'pilots permanently erased',
    'pilots permanently wiped',
    'captain permanently deleted',
    'captain permanently removed',
    'captain permanently erased',
    'captain permanently wiped',
    'captains permanently deleted',
    'captains permanently removed',
    'captains permanently erased',
    'captains permanently wiped',
    // R23R129: crew/crews/sailor/
    // sailors permanently deleted/removed/
    // erased/wiped restored live (pilot/
    // captains held).
    'crew permanently deleted',
    'crew permanently removed',
    'crew permanently erased',
    'crew permanently wiped',
    'crews permanently deleted',
    'crews permanently removed',
    'crews permanently erased',
    'crews permanently wiped',
    'sailor permanently deleted',
    'sailor permanently removed',
    'sailor permanently erased',
    'sailor permanently wiped',
    'sailors permanently deleted',
    'sailors permanently removed',
    'sailors permanently erased',
    'sailors permanently wiped',
    // R23R130: traveller/travellers permanently
    // deleted/removed/erased/wiped restored live
    // (traveler/travelers, crew held).
    'traveller permanently deleted',
    'traveller permanently removed',
    'traveller permanently erased',
    'traveller permanently wiped',
    'travellers permanently deleted',
    'travellers permanently removed',
    'travellers permanently erased',
    'travellers permanently wiped',
    // R23R131: cyclist/cyclists permanently
    // deleted/removed/erased/wiped restored live
    // (passenger/passengers, traveller held).
    'cyclist permanently deleted',
    'cyclist permanently removed',
    'cyclist permanently erased',
    'cyclist permanently wiped',
    'cyclists permanently deleted',
    'cyclists permanently removed',
    'cyclists permanently erased',
    'cyclists permanently wiped',
    // R23R132: motorist/motorists/walker/walkers
    // permanently deleted/removed/erased/wiped
    // restored live (cyclist/cyclists held).
    'motorist permanently deleted',
    'motorist permanently removed',
    'motorist permanently erased',
    'motorist permanently wiped',
    'motorists permanently deleted',
    'motorists permanently removed',
    'motorists permanently erased',
    'motorists permanently wiped',
    'walker permanently deleted',
    'walker permanently removed',
    'walker permanently erased',
    'walker permanently wiped',
    'walkers permanently deleted',
    'walkers permanently removed',
    'walkers permanently erased',
    'walkers permanently wiped',
    // R23R133: jogger/joggers/runner/runners
    // permanently deleted/removed/erased/wiped
    // restored live (motorist/walker held).
    'jogger permanently deleted',
    'jogger permanently removed',
    'jogger permanently erased',
    'jogger permanently wiped',
    'joggers permanently deleted',
    'joggers permanently removed',
    'joggers permanently erased',
    'joggers permanently wiped',
    'runner permanently deleted',
    'runner permanently removed',
    'runner permanently erased',
    'runner permanently wiped',
    'runners permanently deleted',
    'runners permanently removed',
    'runners permanently erased',
    'runners permanently wiped',
    // R23R134: sprinter/sprinters permanently
    // deleted/removed/erased/wiped restored
    // live (jogger/runner held).
    'sprinter permanently deleted',
    'sprinter permanently removed',
    'sprinter permanently erased',
    'sprinter permanently wiped',
    'sprinters permanently deleted',
    'sprinters permanently removed',
    'sprinters permanently erased',
    'sprinters permanently wiped',
    // R23R135: athlete/athletes permanently
    // deleted/removed/erased/wiped restored
    // live (sprinter held).
    'athlete permanently deleted',
    'athlete permanently removed',
    'athlete permanently erased',
    'athlete permanently wiped',
    'athletes permanently deleted',
    'athletes permanently removed',
    'athletes permanently erased',
    'athletes permanently wiped',
    // R23R136: gymnast/gymnasts permanently
    // deleted/removed/erased/wiped restored
    // live (athlete held).
    'gymnast permanently deleted',
    'gymnast permanently removed',
    'gymnast permanently erased',
    'gymnast permanently wiped',
    'gymnasts permanently deleted',
    'gymnasts permanently removed',
    'gymnasts permanently erased',
    'gymnasts permanently wiped',
    // R23R137: swimmer/swimmers permanently
    // deleted/removed/erased/wiped restored
    // live (gymnast held).
    'swimmer permanently deleted',
    'swimmer permanently removed',
    'swimmer permanently erased',
    'swimmer permanently wiped',
    'swimmers permanently deleted',
    'swimmers permanently removed',
    'swimmers permanently erased',
    'swimmers permanently wiped',
    // R23R138: diver/divers permanently
    // deleted/removed/erased/wiped restored
    // live (swimmer held).
    'diver permanently deleted',
    'diver permanently removed',
    'diver permanently erased',
    'diver permanently wiped',
    'divers permanently deleted',
    'divers permanently removed',
    'divers permanently erased',
    'divers permanently wiped',
    // R23R139: boxer/boxers permanently
    // deleted/removed/erased/wiped restored
    // live (diver held).
    'boxer permanently deleted',
    'boxer permanently removed',
    'boxer permanently erased',
    'boxer permanently wiped',
    'boxers permanently deleted',
    'boxers permanently removed',
    'boxers permanently erased',
    'boxers permanently wiped',
    // R23R140: wrestler/wrestlers permanently
    // deleted/removed/erased/wiped restored
    // live (boxer held).
    'wrestler permanently deleted',
    'wrestler permanently removed',
    'wrestler permanently erased',
    'wrestler permanently wiped',
    'wrestlers permanently deleted',
    'wrestlers permanently removed',
    'wrestlers permanently erased',
    'wrestlers permanently wiped',
    // R23R141: judoka/judokas permanently
    // deleted/removed/erased/wiped restored
    // live (wrestler held).
    'judoka permanently deleted',
    'judoka permanently removed',
    'judoka permanently erased',
    'judoka permanently wiped',
    'judokas permanently deleted',
    'judokas permanently removed',
    'judokas permanently erased',
    'judokas permanently wiped',
    // R23R142: karateka/karatekas permanently
    // deleted/removed/erased/wiped restored
    // live (judoka held).
    'karateka permanently deleted',
    'karateka permanently removed',
    'karateka permanently erased',
    'karateka permanently wiped',
    'karatekas permanently deleted',
    'karatekas permanently removed',
    'karatekas permanently erased',
    'karatekas permanently wiped',
    // R23R143: aikidoka/aikidokas permanently
    // deleted/removed/erased/wiped restored
    // live (karateka held).
    'aikidoka permanently deleted',
    'aikidoka permanently removed',
    'aikidoka permanently erased',
    'aikidoka permanently wiped',
    'aikidokas permanently deleted',
    'aikidokas permanently removed',
    'aikidokas permanently erased',
    'aikidokas permanently wiped',
    // R23R144: kendoka/kendokas permanently
    // deleted/removed/erased/wiped restored
    // live (aikidoka held).
    'kendoka permanently deleted',
    'kendoka permanently removed',
    'kendoka permanently erased',
    'kendoka permanently wiped',
    'kendokas permanently deleted',
    'kendokas permanently removed',
    'kendokas permanently erased',
    'kendokas permanently wiped',
    // R23R145: kyudoka/kyudokas permanently
    // deleted/removed/erased/wiped restored
    // live (kendoka held).
    'kyudoka permanently deleted',
    'kyudoka permanently removed',
    'kyudoka permanently erased',
    'kyudoka permanently wiped',
    'kyudokas permanently deleted',
    'kyudokas permanently removed',
    'kyudokas permanently erased',
    'kyudokas permanently wiped',
    // R23R146: iaidoka/iaidokas permanently
    // deleted/removed/erased/wiped restored
    // live (kyudoka held).
    'iaidoka permanently deleted',
    'iaidoka permanently removed',
    'iaidoka permanently erased',
    'iaidoka permanently wiped',
    'iaidokas permanently deleted',
    'iaidokas permanently removed',
    'iaidokas permanently erased',
    'iaidokas permanently wiped',
    // R23R148: naginatadoka/naginatadokas permanently
    // deleted/removed/erased/wiped restored
    // live (jodoka held).
    'naginatadoka permanently deleted',
    'naginatadoka permanently removed',
    'naginatadoka permanently erased',
    'naginatadoka permanently wiped',
    'naginatadokas permanently deleted',
    'naginatadokas permanently removed',
    'naginatadokas permanently erased',
    'naginatadokas permanently wiped',
    // R23R159: ninjutsuka/ninjutsukas permanently
    // deleted/removed/erased/wiped restored live
    // (sojutsuka held).
    'ninjutsuka permanently deleted',
    'ninjutsuka permanently removed',
    'ninjutsuka permanently erased',
    'ninjutsuka permanently wiped',
    'ninjutsukas permanently deleted',
    'ninjutsukas permanently removed',
    'ninjutsukas permanently erased',
    'ninjutsukas permanently wiped',
    // R23R158: sojutsuka/sojutsukas permanently
    // deleted/removed/erased/wiped restored live
    // (kenjutsuka/bojutsuka held).
    'sojutsuka permanently deleted',
    'sojutsuka permanently removed',
    'sojutsuka permanently erased',
    'sojutsuka permanently wiped',
    'sojutsukas permanently deleted',
    'sojutsukas permanently removed',
    'sojutsukas permanently erased',
    'sojutsukas permanently wiped',
    // R23R157: kenjutsuka/kenjutsukas/bojutsuka/
    // bojutsukas permanently deleted/removed/erased/
    // wiped restored live (wudoka/budoka held).
    'kenjutsuka permanently deleted',
    'kenjutsuka permanently removed',
    'kenjutsuka permanently erased',
    'kenjutsuka permanently wiped',
    'kenjutsukas permanently deleted',
    'kenjutsukas permanently removed',
    'kenjutsukas permanently erased',
    'kenjutsukas permanently wiped',
    'bojutsuka permanently deleted',
    'bojutsuka permanently removed',
    'bojutsuka permanently erased',
    'bojutsuka permanently wiped',
    'bojutsukas permanently deleted',
    'bojutsukas permanently removed',
    'bojutsukas permanently erased',
    'bojutsukas permanently wiped',
    // R23R156: wudoka/wudokas/budoka/budokas
    // permanently deleted/removed/erased/wiped
    // restored live (shodoka held).
    'wudoka permanently deleted',
    'wudoka permanently removed',
    'wudoka permanently erased',
    'wudoka permanently wiped',
    'wudokas permanently deleted',
    'wudokas permanently removed',
    'wudokas permanently erased',
    'wudokas permanently wiped',
    'budoka permanently deleted',
    'budoka permanently removed',
    'budoka permanently erased',
    'budoka permanently wiped',
    'budokas permanently deleted',
    'budokas permanently removed',
    'budokas permanently erased',
    'budokas permanently wiped',
    // R23R155: shodoka/shodokas permanently
    // deleted/removed/erased/wiped restored
    // live (naginataka/jujutsuka held).
    'shodoka permanently deleted',
    'shodoka permanently removed',
    'shodoka permanently erased',
    'shodoka permanently wiped',
    'shodokas permanently deleted',
    'shodokas permanently removed',
    'shodokas permanently erased',
    'shodokas permanently wiped',
    // R23R154: naginataka/naginatakas permanently
    // deleted/removed/erased/wiped restored
    // live (jujutsuka/naginatadoka held).
    'naginataka permanently deleted',
    'naginataka permanently removed',
    'naginataka permanently erased',
    'naginataka permanently wiped',
    'naginatakas permanently deleted',
    'naginatakas permanently removed',
    'naginatakas permanently erased',
    'naginatakas permanently wiped',
    // R23R153: jujutsuka/jujutsukas permanently
    // deleted/removed/erased/wiped restored
    // live (judoka/kobudoka held).
    'jujutsuka permanently deleted',
    'jujutsuka permanently removed',
    'jujutsuka permanently erased',
    'jujutsuka permanently wiped',
    'jujutsukas permanently deleted',
    'jujutsukas permanently removed',
    'jujutsukas permanently erased',
    'jujutsukas permanently wiped',
    // R23R152: kobudoka/kobudokas permanently
    // deleted/removed/erased/wiped restored
    // live (taekwondoka held).
    'kobudoka permanently deleted',
    'kobudoka permanently removed',
    'kobudoka permanently erased',
    'kobudoka permanently wiped',
    'kobudokas permanently deleted',
    'kobudokas permanently removed',
    'kobudokas permanently erased',
    'kobudokas permanently wiped',
    // R23R151: taekwondoka/taekwondokas permanently
    // deleted/removed/erased/wiped restored
    // live (kendoka held).
    'taekwondoka permanently deleted',
    'taekwondoka permanently removed',
    'taekwondoka permanently erased',
    'taekwondoka permanently wiped',
    'taekwondokas permanently deleted',
    'taekwondokas permanently removed',
    'taekwondokas permanently erased',
    'taekwondokas permanently wiped',
    // R23R150: hapkidoka/hapkidokas permanently
    // deleted/removed/erased/wiped restored
    // live (sumoka held).
    'hapkidoka permanently deleted',
    'hapkidoka permanently removed',
    'hapkidoka permanently erased',
    'hapkidoka permanently wiped',
    'hapkidokas permanently deleted',
    'hapkidokas permanently removed',
    'hapkidokas permanently erased',
    'hapkidokas permanently wiped',
    // R23R149: sumoka/sumokas permanently
    // deleted/removed/erased/wiped restored
    // live (naginatadoka held).
    'sumoka permanently deleted',
    'sumoka permanently removed',
    'sumoka permanently erased',
    'sumoka permanently wiped',
    'sumokas permanently deleted',
    'sumokas permanently removed',
    'sumokas permanently erased',
    'sumokas permanently wiped',
    // R23R147: jodoka/jodokas permanently
    // deleted/removed/erased/wiped restored
    // live (iaidoka held).
    'jodoka permanently deleted',
    'jodoka permanently removed',
    'jodoka permanently erased',
    'jodoka permanently wiped',
    'jodokas permanently deleted',
    'jodokas permanently removed',
    'jodokas permanently erased',
    'jodokas permanently wiped']
    .includes(statusNorm);
  return {
    status: archived ? 'archived' : 'active',
    archived,
    deleted: [
      () => [
      'deleted', 'isDeleted', 'deletedFlag', 'tombstone', 'isTombstone', 'isTrashed', 'trashed', 'isRemoved',
      'removed', 'isVoid', 'voided', 'isGone', 'gone', 'isWiped', 'wiped', 'isDestroyed', 'destroyed',
      'isDisposed', 'disposed',
      // R23R34: discarded/inTrash flags and discardedAt/
      // deletionDate/dateDeleted stamps restored live.
      'isDiscarded', 'discarded', 'inTrash', 'isInTrash',
      // R23R35: snake_case is_deleted and bin/recycle flags and
      // deleted_at/soft_deleted_at/binnedAt/recycledAt stamps
      // restored live.
      'is_deleted', 'isBinned', 'binned', 'inBin', 'isRecycled',
    ].some((field) => boolish(rec?.[field])),
      () => statusDeleted,
      () => [
      'deletedAt', 'deleted_at', 'soft_deleted_at', 'binnedAt', 'recycledAt', 'trashedAt', 'removedAt',
      'purgedAt', 'erasedAt', 'voidedAt', 'goneAt', 'wipedAt', 'destroyedAt', 'disposedAt', 'discardedAt',
      'deletionDate', 'dateDeleted',
    ].some((field) => hasStamp(rec?.[field])),
      // R23R36: softDeleted/hardDeleted/recycle-bin flags and
      // deleted_on/deletion_date/removal/trashed_at stamps
      // restored live.
      () => [
      'softDeleted', 'isSoftDeleted', 'hardDeleted', 'permanentlyDeleted', 'isInRecycleBin', 'inRecycleBin',
    ].some((field) => boolish(rec?.[field])),
      () => [
      'deleted_on', 'deletion_date', 'removalDate', 'removed_on', 'trashed_at', 'recycleBinAt',
    ].some((field) => hasStamp(rec?.[field])),
      // R23R37: forceDeleted flags and force/permanently-deleted
      // + deletedTimestamp stamps restored live.
      () => boolish(rec?.forceDeleted), () => boolish(rec?.isForceDeleted),
      () => hasStamp(rec?.forceDeletedAt), () => hasStamp(rec?.permanentlyDeletedAt),
      // R23R38: erased/purged/expunged/void and snake_case flags
      // and deletion/removal/purge stamps restored live.
      () => [
      'isErased', 'erased', 'isPurged', 'purged', 'isPermanentlyDeleted', 'permanently_deleted',
      'is_force_deleted', 'force_delete', 'deletionFlag', 'removedFlag', 'is_expunged', 'expunged',
      'isVoided', 'void', 'in_trash', 'is_in_trash',
      // R23R38b: *Record/tombstoned/trash-can/recycleBin flags
      // and removed/trashed/purge/erased/voided stamps (the
      // *Timestamp/*Time/date* spellings) restored live.
      'isRemovedRecord', 'removedRecord', 'isTrashedRecord', 'deleteFlag', 'tombstoned', 'isTombstoned',
      'inTrashCan', 'isInTrashCan', 'recycleBin', 'isRecycleBin',
      // R23R39: scrapped/junked/annihilated/eliminated/
      // obliterated and permanent/hard/force-deletion flags
      // and date*/elimination/hard-delete stamps restored live.
      'isScrapped', 'scrapped', 'isJunked', 'junked', 'goneForever', 'noLongerExists', 'doesNotExist',
      'isAnnihilated', 'isEliminated', 'eliminated', 'isObliterated', 'obliterated', 'permanentDeletion',
      'hardDeletion', 'forceDeletion', 'isHardDeleted', 'hardDeleteFlag',
    ].some((field) => boolish(rec?.[field])),
      () => [
      'scrappedAt', 'dateWiped', 'dateDestroyed', 'dateDiscarded', 'eliminationDate', 'annihilationDate',
      'obliterationDate', 'hardDeleteDate', 'permanentDeletionDate', 'forceDeleteDate', 'discardDate',
    ].some((field) => hasStamp(rec?.[field])),
      // R23R40: tossed/dumped/shredded/for-good flags and
      // tossed/dumped/shredded/disposal stamps restored live.
      () => [
      'isTossed', 'tossed', 'isDumped', 'dumped', 'disposedOf', 'deletedForGood', 'goneForGood', 'isShredded',
      'shredded',
    ].some((field) => boolish(rec?.[field])),
      () => [
      'tossedAt', 'dumpedAt', 'dateTossed', 'dateDumped', 'disposalDate', 'shreddedAt', 'dateShredded',
    ].some((field) => hasStamp(rec?.[field])),
      // R23R41: ditched/nuked/sent-to-trash flags and
      // junked/ditched stamps restored live.
      () => [
      'isDitched', 'ditched', 'isNuked', 'sentToTrash',
      // R23R42: garbage/bin flags and stamps restored live.
      'isInGarbage', 'inGarbage', 'sentToBin', 'putInBin',
    ].some((field) => boolish(rec?.[field])),
      () => hasStamp(rec?.garbageAt), () => hasStamp(rec?.dumpsterAt),
      // R23R43: dumpster/garbage flags and bin/garbage stamps
      // restored live.
      () => [
      'isInDumpster', 'inDumpster', 'sentToGarbage', 'putInGarbage', 'thrownInTrash',
      // R23R44: incinerated/torn flags and stamps restored live.
      'isIncinerated', 'incinerated', 'tornUp', 'isTornUp',
    ].some((field) => boolish(rec?.[field])),
      () => hasStamp(rec?.incineratedAt), () => hasStamp(rec?.burnedAt),
      // R23R45: burned/torched/ripped flags and stamps restored
      // live.
      () => [
      'isBurned', 'burned', 'isTorched', 'torched', 'rippedUp', 'isRippedUp',
    ].some((field) => boolish(rec?.[field])),
      () => [
      'burnedUpAt', 'torchedAt', 'rippedUpAt', 'tornUpAt',
    ].some((field) => hasStamp(rec?.[field])),
      // R23R46: thrown-away/expunged/written-off flags and
      // stamps restored live.
      () => [
      'isThrownAway', 'thrownAway', 'isExpunged', 'inPapierkorb', 'isWrittenOff', 'writtenOff', 'struckOff',
      'isScrubbed',
    ].some((field) => boolish(rec?.[field])),
      () => [
      'thrownAwayAt', 'eliminatedAt', 'writtenOffAt', 'struckOffAt', 'nukedAt',
      // R23R47 nukedAt restored live
      // R23R48: flushed/annihilated/obliterated/demolished/
      // vaporized stamps restored live.
      'flushedAt', 'annihilatedAt', 'obliteratedAt', 'demolishedAt', 'vaporizedAt',
    ].some((field) => hasStamp(rec?.[field])),
      // R23R49: banished/ejected/expelled flags+stamps live.
      () => [
      'isBanished', 'banished', 'isStruckOff', 'isEjected', 'ejected', 'isExpelled', 'expelled',
    ].some((field) => boolish(rec?.[field])),
      () => [
      'banishedAt', 'struckOffAt', 'ejectedAt', 'expelledAt', 'bootedAt', 'sentToBinAt', 'putInBinAt',
      'inGarbageAt', 'junkedAt', 'ditchedAt', 'removedTimestamp', 'trashedTimestamp', 'deletedDateTime',
      'deletionTime', 'removalTime', 'purgeTimestamp', 'datePurged', 'dateErased', 'erasedDate', 'voidedDate',
      'dateVoided', 'deletionTimestamp', 'removalTimestamp', 'purgeDate', 'dateRemoved', 'removal_date',
      'trashDate', 'inTrashAt', 'erased_on', 'purged_on', 'expungedAt', 'voidDate', 'dateTrashed',
    ].some((field) => hasStamp(rec?.[field])),
      // R23R52: ousted/deported/expelled-for-good flags and
      // stamps restored live.
      () => [
      'isOusted', 'ousted', 'isDeported', 'deported', 'isExpelledForGood', 'expelledForGood',
    ].some((field) => boolish(rec?.[field])),
      () => [
      'oustedAt', 'deportedAt', 'expelledForGoodAt', 'deletedTimestamp',
    ].some((field) => hasStamp(rec?.[field])),
    ].some((check) => check()),
  };
}

/** R20-data6: one record per id. Renaming the duplicate at boot
 * orphaned every reference; keeping both broke merge maps.
 * R20-fix3 (army16 P3-5): the winner is the NEWEST copy, not the
 * first — a duplicated backup whose later copy is the newer edit (or
 * a deleted:true tombstone) used to restore the stale first copy and
 * resurrect a soft-deleted record in replace mode. Tombstone wins
 * ties; position stays at the first occurrence (deterministic). */
export function dedupeById<T extends { id?: unknown; updatedAt?: unknown; createdAt?: unknown; deleted?: unknown }>(arr: T[]): T[] {
  const indexById = new Map<string, number>();
  const out: T[] = [];
  // R23R11: a junk updatedAt hid a valid createdAt (parse fallback 0
  // won the comparison slot), so the stale duplicate beat the newer
  // copy. Fall through to createdAt when updatedAt is unparseable.
  const stampOf = (item: T): number =>
    parseUpdatedAt(item?.updatedAt, 0) || parseUpdatedAt(item?.createdAt, 0);
  const isTombstone = (item: T): boolean =>
    item?.deleted === true || item?.deleted === 1
    // R23R17: deleted:'True' lost ties to the live copy.
    // R23R20: deleted:'yes'/'on' and status:'deleted' too (the
    // spellings normalizeArchivedState now accepts).
    // R23R21: isDeleted / deleted:'1' too.
    || (item as any)?.isDeleted === true || (item as any)?.isDeleted === 1
    // R23R22: isDeleted:'yes' and a deletedAt stamp lost ties too.
    || (typeof (item as any)?.isDeleted === 'string'
      && ['true', 'yes', 'on', 'y', '1'].includes((item as any).isDeleted.trim().toLowerCase()))
    || (typeof (item as any)?.deletedAt === 'number' && (item as any).deletedAt > 0)
    // R23R23: deletedAt:'0'/'false'/'null' is not a stamp (the
    // normalizeArchivedState rule) — it counted as a tombstone here
    // and beat the live copy on a tie.
    || (typeof (item as any)?.deletedAt === 'string' && (item as any).deletedAt.trim() !== ''
      && !['0', 'false', 'null', 'undefined'].includes((item as any).deletedAt.trim().toLowerCase()))
    || (typeof item?.deleted === 'string'
      && ['true', 'yes', 'on', 'y', '1'].includes(item.deleted.trim().toLowerCase()))
    // R23R31: deletedFlag/tombstone and Arabic محذوف lost ties too.
    || normalizeArchivedState(item).deleted
    || (typeof (item as any)?.status === 'string'
      && (item as any).status.trim().toLowerCase() === 'deleted');
  for (const item of arr) {
    const id = typeof item?.id === 'string' ? item.id.trim() : (typeof item?.id === 'number' && Number.isFinite(item.id) ? String(item.id) : '');
    if (!id) { out.push(item); continue; }
    // Team25: a numeric id (homework/todos/zoom rows pass raw) must
    // become the string every merge map / reference uses, or the same
    // record keys differently in different collections. Round2-D:
    // a whitespace id keyed differently too (' s1' vs 's1' both
    // survived dedupe, then merge maps collapsed them arbitrarily).
    const normalizedItem = item?.id === id ? item : { ...item, id };
    const existingIdx = indexById.get(id);
    if (existingIdx === undefined) {
      indexById.set(id, out.length);
      out.push(normalizedItem);
      continue;
    }
    const existing = out[existingIdx];
    const itemStamp = stampOf(item);
    const existingStamp = stampOf(existing);
    const itemWins = itemStamp > existingStamp
      // R23R11: deleted:'true'/1 tombstones (the spellings
      // normalizeArchivedState accepts) lost ties to the live copy.
      || (itemStamp === existingStamp && isTombstone(item) && !isTombstone(existing))
      // R23R23: an archived duplicate lost the tie to the live copy
      // (order-dependent resurrection; archived never resurrects).
      // A tombstone still outranks an archived copy.
      || (itemStamp === existingStamp && !isTombstone(existing)
        && normalizeArchivedState(item).archived
        && !normalizeArchivedState(existing).archived);
    if (itemWins) out[existingIdx] = normalizedItem;
  }
  return out;
}

/** R20P2-8: inline data: avatars are capped in TOTAL, not only per
 * student — ~7 large photos produced a backup over the 25MB import
 * limit (unrestorable) and bloated dl_students. Largest avatars are
 * dropped first until the total fits the budget. Pure. */
export const INLINE_AVATAR_TOTAL_BUDGET_CHARS = 8_000_000;
/** R20-fix3 (army16 P3-6): the 8 MB budget above is an EXPORT guard
 * (new backups must stay restorable). On IMPORT the file already
 * passed the 25 MB gate and dl_students lives in IndexedDB (the
 * localStorage mirror is capped/skipped at 512 KB), so capping a
 * 15 MB older backup at 8 MB silently deleted student photos that
 * already fit. Import only caps above this storage-driven ceiling,
 * and the validator reports how many photos were dropped. */
export const INLINE_AVATAR_IMPORT_BUDGET_CHARS = 20_000_000;
export function capInlineAvatars<T extends { avatarUrl?: unknown }>(
  students: T[],
  totalBudget: number = INLINE_AVATAR_TOTAL_BUDGET_CHARS
): T[] {
  const list = Array.isArray(students) ? students : [];
  // Team25: a NaN budget made `total <= budget` always false and
  // dropped EVERY inline avatar; negative is the export loop's
  // explicit strip-all (budget 0), anything else falls back.
  if (!Number.isFinite(totalBudget) || totalBudget < 0) {
    totalBudget = INLINE_AVATAR_TOTAL_BUDGET_CHARS;
  }
  // R23R9: the data: scheme is case-insensitive (and URL parsing
  // strips leading whitespace) — 'DATA:image/…' avatars escaped
  // the cap entirely and bloated the backup past the import limit.
  // R23R42: tab/newline inside the scheme (da\tta:) — browsers
  // strip them from URLs — escaped the cap entirely.
  // R23R43: a leading C0 control (URL parsers strip leading
  // C0/space) escaped the cap the same way.
  const sizes = list.map(st => (typeof st?.avatarUrl === 'string' && /^[\s\x00-\x1f]*d[\t\r\n]*a[\t\r\n]*t[\t\r\n]*a[\t\r\n]*:/i.test(st.avatarUrl) ? st.avatarUrl.length : 0));
  let total = sizes.reduce((a, b) => a + b, 0);
  if (total <= totalBudget) return list;
  const order = sizes.map((size, i) => ({ size, i })).filter(x => x.size > 0).sort((a, b) => b.size - a.size);
  const drop = new Set<number>();
  for (const { size, i } of order) {
    if (total <= totalBudget) break;
    drop.add(i); total -= size;
  }
  return list.map((st, i) => (drop.has(i) ? { ...st, avatarUrl: undefined } : st));
}

export const MAX_BACKUP_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25MB max backup file size (#14)

export function isBackupFileSizeValid(sizeBytes: number): boolean {
  return typeof sizeBytes === 'number' && !isNaN(sizeBytes) && sizeBytes >= 0 && sizeBytes <= MAX_BACKUP_FILE_SIZE_BYTES;
}

// X-P2-7: serialize a backup payload COMPACTLY (no pretty-print whitespace,
// which inflated exports) and measure its exact on-disk size BEFORE anything
// is written, so a backup that import would refuse (> MAX_BACKUP_FILE_SIZE_BYTES)
// is never exported successfully in the first place. Size is measured in
// UTF-8 bytes — the real file size — which is >= the char length the import
// gate checks, so anything that passes this export check is guaranteed
// importable.
export function serializeBackupPayload(payload: unknown): { jsonString: string; sizeBytes: number } {
  // R23R42: a payload JSON.stringify cannot serialize
  // (undefined/function) reported exportable with an undefined
  // jsonString — normalize to '' and let the size check refuse.
  // R23R43: a BigInt/circular payload threw out of the size
  // check instead of reporting unexportable.
  let jsonString = '';
  try { jsonString = JSON.stringify(payload) ?? ''; } catch { jsonString = ''; }
  const sizeBytes = typeof TextEncoder !== 'undefined'
    ? new TextEncoder().encode(jsonString).length
    : jsonString.length;
  return { jsonString, sizeBytes };
}

export function checkBackupPayloadSize(payload: unknown): { jsonString: string; sizeBytes: number; exportable: boolean } {
  const { jsonString, sizeBytes } = serializeBackupPayload(payload);
  return { jsonString, sizeBytes, exportable: jsonString !== '' && isBackupFileSizeValid(sizeBytes) };
}

export type BackupCategory = 
  | 'students'
  | 'groups'
  | 'attendance'
  | 'homework'
  | 'exams'
  | 'financial'
  | 'schedule'
  | 'school_hod'
  | 'availability'
  | 'settings'
  | 'templates'
  | 'meeting_links'
  | 'reports'
  | 'dashboard'
  | 'notifications'
  | 'certificates'
  | 'school_notes'
  | 'lernstudio';

export const ALL_BACKUP_CATEGORIES: { id: BackupCategory; labelKey: string; labelEn: string; labelAr: string; labelDe: string; icon: string; descriptionEn: string; descriptionAr: string }[] = [
  { id: 'students', labelKey: 'students', labelEn: 'Students', labelAr: 'الطلاب', labelDe: 'Schüler', icon: 'User', descriptionEn: 'All student profiles, parents, & notes', descriptionAr: 'جميع ملفات الطلاب وأولياء الأمور والملاحظات' },
  { id: 'groups', labelKey: 'groups', labelEn: 'Groups', labelAr: 'المجموعات', labelDe: 'Gruppen', icon: 'Users', descriptionEn: 'Groups, schedules, packages, & prices', descriptionAr: 'المجموعات والمواعيد والأسعار والحيّز الزمني' },
  { id: 'attendance', labelKey: 'attendance', labelEn: 'Attendance Records', labelAr: 'سجلات الحضور', labelDe: 'Anwesenheitsdaten', icon: 'CheckSquare', descriptionEn: 'Detailed attendance status per lesson', descriptionAr: 'سجلات الحضور والغياب والتأخير للحصص' },
  { id: 'homework', labelKey: 'homework', labelEn: 'Homework Records', labelAr: 'سجلات الواجبات', labelDe: 'Hausaufgabendaten', icon: 'BookOpen', descriptionEn: 'Homework completion & assignments', descriptionAr: 'سجلات متابعة وتسليم الواجبات المنزلية' },
  { id: 'exams', labelKey: 'exams', labelEn: 'Exams & Quiz Scores', labelAr: 'الدرجات والاختبارات', labelDe: 'Prüfungen & Testergebnisse', icon: 'Award', descriptionEn: 'Quiz, exam, and participation scores', descriptionAr: 'درجات الاختبارات القصيرة والامتحانات والتفاعل' },
  { id: 'financial', labelKey: 'financial', labelEn: 'Financial Records & Payments', labelAr: 'المدفوعات والسجلات المالية', labelDe: 'Finanzdaten & Zahlungen', icon: 'DollarSign', descriptionEn: 'Payment transactions, dues, & balances', descriptionAr: 'سجلات الدفع والرسوم المستحقة والمتحصلات' },
  { id: 'schedule', labelKey: 'schedule', labelEn: 'Schedule & Lessons', labelAr: 'الجدول والحصص', labelDe: 'Zeitplan & Lektionen', icon: 'Calendar', descriptionEn: 'Scheduled, completed, & past lessons', descriptionAr: 'جميع الحصص المجدولة والمكتملة والتاريخية' },
  { id: 'lernstudio', labelKey: 'lernstudio', labelEn: 'Lernstudio Sets & Vocab', labelAr: 'مجموعات Lernstudio والمفردات', labelDe: 'Lernstudio-Sets & Vokabeln', icon: 'Gamepad2', descriptionEn: 'Custom vocabulary sets, items, & exercises', descriptionAr: 'مجموعات المفردات والكلمات والتمارين المخصصة' },
  { id: 'school_hod', labelKey: 'school_hod', labelEn: 'School & HOD Hub', labelAr: 'إدارة المدرسة ورئيس القسم', labelDe: 'Schule & Fachleiter-Hub', icon: 'GraduationCap', descriptionEn: 'School, stage managers, secretaries, visits, reports, follow-ups, complaints, action plans, & weekly plans', descriptionAr: 'بيانات المدرسة، مديري المراحل، السكرتيرات، الزيارات والتوجيه، التقارير والمتابعة، الشكاوى، وخطط علاج الطلاب' },
  { id: 'school_notes', labelKey: 'school_notes', labelEn: 'School & Lesson Notes', labelAr: 'ملاحظات الحصص والفصول والطلاب', labelDe: 'Schul- & Lektionsnotizen', icon: 'FileText', descriptionEn: 'All class, student, and lesson notes', descriptionAr: 'جميع ملاحظات الفصول والطلاب والحصص المدرسية' },
  { id: 'certificates', labelKey: 'certificates', labelEn: 'Certificates & Honors', labelAr: 'الشهادات والتكريمات', labelDe: 'Zertifikate & Ehrungen', icon: 'Trophy', descriptionEn: 'All issued certificates & student honors', descriptionAr: 'سجلات وتواريخ وتفاصيل جميع الشهادات والتكريمات' },
  { id: 'availability', labelKey: 'availability', labelEn: 'Teacher Working Hours', labelAr: 'ساعات العمل والإتاحة', labelDe: 'Arbeitszeiten des Lehrers', icon: 'Clock', descriptionEn: 'Weekly working hours & availability rules', descriptionAr: 'ساعات العمل الأسبوعية وأيام العطلات' },
  { id: 'settings', labelKey: 'settings', labelEn: 'App Settings', labelAr: 'إعدادات التطبيق', labelDe: 'App-Einstellungen', icon: 'Settings', descriptionEn: 'Theme, language, currency, & profile details', descriptionAr: 'اللغة والمظهر والعملة وملف المعلم' },
  { id: 'templates', labelKey: 'templates', labelEn: 'WhatsApp Message Templates', labelAr: 'قوالب واتساب', labelDe: 'WhatsApp-Nachrichtenvorlagen', icon: 'MessageSquare', descriptionEn: 'Custom messaging templates for parents', descriptionAr: 'قوالب الرسائل المخصصة لأولياء الأمور' },
  { id: 'meeting_links', labelKey: 'meeting_links', labelEn: 'Meeting Links (Zoom / Meet)', labelAr: 'روابط الاجتماعات (زوم / ميت)', labelDe: 'Meeting-Links (Zoom / Meet)', icon: 'Video', descriptionEn: 'Default Zoom & Google Meet links', descriptionAr: 'روابط زوم وجوجل ميت الافتراضية' },
  { id: 'reports', labelKey: 'reports', labelEn: 'Reports & Statistics', labelAr: 'التقارير والإحصائيات', labelDe: 'Berichte & Statistiken', icon: 'FileText', descriptionEn: 'Generated parent summaries & reports', descriptionAr: 'تقارير الحصص والملخصات المطبوعة' },
  { id: 'dashboard', labelKey: 'dashboard', labelEn: 'Dashboard Preferences', labelAr: 'تفضيلات الشاشة الرئيسية', labelDe: 'Dashboard-Einstellungen', icon: 'Layout', descriptionEn: 'Dismissed widget cards & layout options', descriptionAr: 'إعدادات البطاقات والخيارات المعروضة' },
  { id: 'notifications', labelKey: 'notifications', labelEn: 'Notifications & Reminders', labelAr: 'الإشعارات والتذكيرات', labelDe: 'Benachrichtigungen & Erinnerungen', icon: 'Bell', descriptionEn: 'Notification logs & reminder rules', descriptionAr: 'سجل التنبيهات وإعدادات التذكير' },
];

export interface SmartBackupPayload {
  app: 'TeacherAssistant';
  version: string;
  timestamp: string;
  backupType: 'Full' | 'Partial';
  encrypted: boolean;
  categories: BackupCategory[];
  counts: {
    students: number;
    groups: number;
    lessons: number;
    attendance: number;
    homework: number;
    exams: number;
    payments: number;
    notifications: number;
    todos: number;
    lernstudioSets?: number;
    certificates?: number;
    schoolRecords?: number;
    schoolNotes?: number;
    stageManagers?: number;
    stageSecretaries?: number;
    visitRecords?: number;
    weeklyPlans?: number;
    stageReports?: number;
    stageFollowUps?: number;
    staffAttendance?: number;
    complaints?: number;
    actionPlans?: number;
    financeAccounts?: number;
    financeTransactions?: number;
    [key: string]: number | undefined;
  };
  metadata?: {
    teacherName?: string;
    totalRecords?: number;
    estimatedSizeKb?: number;
  };
  encryptedData?: string;
  data?: {
    profile?: TeacherProfile;
    schoolSettings?: SchoolSettings;
    groups?: Group[];
    students?: Student[];
    lessons?: Lesson[];
    payments?: PaymentRecord[];
    notifications?: NotificationItem[];
    notificationSettings?: NotificationSettings;
    inspirationSettings?: InspirationSettings;
    inspirationMessages?: InspirationMessage[];
    todos?: TodoItem[];
    certificates?: CertificateRecord[];
    schoolNotes?: SchoolNote[];
    lernstudioSets?: LernstudioSet[];
    financeAccounts?: FinanceAccount[];
    financeCategories?: FinanceCategory[];
    financeTransactions?: FinanceTransaction[];
    financeRecurring?: FinanceRecurring[];
    financeInstallments?: FinanceInstallment[];
    workingHours?: any;
    parentMessageTemplates?: Record<string, string>;
    meetingLinks?: { defaultZoomLink?: string; defaultMeetLink?: string };
    dashboardPrefs?: any;
  };
}

export interface RestoreAnalysisResult {
  isValid: boolean;
  isEncrypted: boolean;
  version: string;
  timestamp: string;
  backupType: 'Full' | 'Partial';
  categories: BackupCategory[];
  counts: {
    students: number;
    groups: number;
    lessons: number;
    attendance: number;
    homework: number;
    exams: number;
    payments: number;
    notifications: number;
    lernstudioSets?: number;
    settingsIncluded: boolean;
  };
  impact: {
    addStudents: number;
    updateStudents: number;
    addGroups: number;
    updateGroups: number;
    addLessons: number;
    updateLessons: number;
    addPayments: number;
    updatePayments: number;
    duplicateEntries: number;
    conflicts: number;
  };
  payload?: SmartBackupPayload;
  errorMessage?: string;
}

export interface RestoreHistoryEntry {
  id: string;
  timestamp: string;
  backupName: string;
  mode: 'smart' | 'merge' | 'replace';
  categories: BackupCategory[];
  status: 'success' | 'rolled_back' | 'failed';
  totalRecordsAdded: number;
  totalRecordsUpdated: number;
  notes?: string;
}

// R23R31: password equivalence was one-directional — decrypt
// strips tatweel/fullwidth/NBSP/Persian/diacritic/zero-width
// mangling from the TYPED password, so a password SET with those
// spellings could never be typed back plain. Encrypt now stores
// this canonical form (the same equivalence decrypt already
// applied: ة/ه, ي/ى, hamza seats, ß/ss, Arabic digits); decrypt
// tries canonical(typed) first, then the legacy variants, so
// backups encrypted before this still open.
const canonicalBackupPassword = (password: string): string =>
  normalizeDigits(applyReplacements(applyReplacements(password
    // R23R33: tag chars, variation selectors beyond U+FE0F, emoji
    // skin tones and keycap marks survived canonicalization, so a
    // password set with them could never be typed back plain.
    .replace(/[ـً-ٰٟ\u200B-\u200F\u2060\uFEFF\u00AD\u180E\u061C\u034F\uFFF9-\uFFFB\uFE00-\uFE0F\u202A-\u202E\u2066-\u2069\u20E3\u{E0000}-\u{E00FF}\u{1F3FB}-\u{1F3FF}]/gu, '')
    // R23R32: internal whitespace runs (double space / tab typed
    // at restore) never matched the single-space password.
    .replace(/[\u00A0\u202F]/g, ' ').replace(/\s+/g, ' ').trim(), [
    // R23R40: ℀/℁/℅/℆/℉/℻ NFKC-fold to a/c, a/s, c/o, c/u,
    // °F, FAX before any plain-reading replace could see them,
    // and Ω/℧ typed ohm/mho read as wrong password. Fold the
    // symbols themselves, before NFKC.
    [/℀/g, 'ac'], [/℁/g, 'as'], [/℅/g, 'co'], [/℆/g, 'cu'], [/℉/g, 'F'], [/℻/g, 'fax'], [/Ω/g, 'ohm'],
    [/℧/g, 'mho'],
    // R23R41: ™/℡/℠ NFKC-fold to TM/TEL/SM before any
    // plain-reading replace could see them (typed tm/tel/sm
    // read as wrong password), and ℘ typed P likewise. Fold
    // the symbols and both typed cases, before NFKC.
    [/™/g, 'tm'], [/TM/g, 'tm'], [/℡/g, 'tel'], [/TEL/g, 'tel'], [/℠/g, 'sm'], [/SM/g, 'sm'], [/℘/g, 'P'],
    // R23R42: ℂ/ℍ/№/K typed in the other case (c/h/no/k), Ω
    // typed ohm, ℃ typed C, ⅋ typed & and ⅍ typed a/s read as
    // wrong password — fold both readings before NFKC.
    [/ℂ/g, 'c'], [/ℍ/g, 'h'], [/№/g, 'no'], [/K/g, 'k'], [/Ω/g, 'ohm'], [/℃/g, 'C'], [/⅋/g, '&'],
    [/⅍/g, 'a/s'],
    // R23R43: multi-letter letterlike readings typed in the
    // other case (№ typed No/NO, Ω typed OHM, ℧ typed MHO, ℈
    // typed SC, ℔ typed LB, ℥ typed OZ, ℞ typed rx, ⅀ typed
    // SUM, ℅ typed CO, ℆ typed CU, ℀ typed AC, ℁ typed AS)
    // read as wrong password — fold both readings before NFKC.
    [/No/g, 'no'], [/NO/g, 'no'], [/OHM/g, 'ohm'], [/MHO/g, 'mho'], [/SC/g, 'sc'], [/LB/g, 'lb'],
    [/OZ/g, 'oz'], [/rx/g, 'Rx'], [/SUM/g, 'sum'], [/CO/g, 'co'], [/CU/g, 'cu'], [/AC/g, 'ac'], [/AS/g, 'as'],
    // R23R44: double-circled/negative-circled digits and
    // letters typed plain (⓵ typed 1, ⓿ typed 0, ⓫–⓴ typed
    // 11–20, ❶/➊/➀ typed 1, 🅰 typed A, 🅱 typed B) read as
    // wrong password — no NFKC decomposition reaches them.
    [/⓵/g, '1'], [/⓶/g, '2'], [/⓷/g, '3'], [/⓸/g, '4'], [/⓹/g, '5'], [/⓺/g, '6'], [/⓻/g, '7'], [/⓼/g, '8'],
    [/⓽/g, '9'], [/⓾/g, '10'], [/⓿/g, '0'], [/⓫/g, '11'], [/⓬/g, '12'], [/⓭/g, '13'], [/⓮/g, '14'],
    [/⓯/g, '15'], [/⓰/g, '16'], [/⓱/g, '17'], [/⓲/g, '18'], [/⓳/g, '19'], [/⓴/g, '20'], [/[❶➊➀]/g, '1'],
    [/[❷➋➁]/g, '2'], [/[❸➌➂]/g, '3'], [/[❹➍➃]/g, '4'], [/[❺➎➄]/g, '5'], [/[❻➏➅]/g, '6'], [/[❼➐➆]/g, '7'],
    [/[❽➑➇]/g, '8'], [/[❾➒➈]/g, '9'], [/[❿➓➉]/g, '10'], [/🅰/g, 'A'], [/🅱/g, 'B'],
    // R23R45: parenthesized digits ⑴–⒇ and dotted digits
    // ⒈–⒛ typed plain read as wrong password — no NFKC
    // decomposition reaches them either.
    [/⑴/g, '1'], [/⑵/g, '2'], [/⑶/g, '3'], [/⑷/g, '4'], [/⑸/g, '5'], [/⑹/g, '6'], [/⑺/g, '7'], [/⑻/g, '8'],
    [/⑼/g, '9'], [/⑽/g, '10'], [/⑾/g, '11'], [/⑿/g, '12'], [/⒀/g, '13'], [/⒁/g, '14'], [/⒂/g, '15'],
    [/⒃/g, '16'], [/⒄/g, '17'], [/⒅/g, '18'], [/⒆/g, '19'], [/⒇/g, '20'], [/⒈/g, '1'], [/⒉/g, '2'],
    [/⒊/g, '3'], [/⒋/g, '4'], [/⒌/g, '5'], [/⒍/g, '6'], [/⒎/g, '7'], [/⒏/g, '8'], [/⒐/g, '9'], [/⒑/g, '10'],
    [/⒒/g, '11'], [/⒓/g, '12'], [/⒔/g, '13'], [/⒕/g, '14'], [/⒖/g, '15'], [/⒗/g, '16'], [/⒘/g, '17'],
    [/⒙/g, '18'], [/⒚/g, '19'], [/⒛/g, '20'],
    // R23R46: negative squared/circled letters typed plain
    // (🅲 typed C, 🆉 typed Z, 🅐 typed A) and 🔟 typed 10
    // read as wrong password — no NFKC reaches them either.
    [/🅲/g, 'C'], [/🅳/g, 'D'], [/🅴/g, 'E'], [/🅵/g, 'F'], [/🅶/g, 'G'], [/🅷/g, 'H'], [/🅸/g, 'I'],
    [/🅹/g, 'J'], [/🅺/g, 'K'], [/🅻/g, 'L'], [/🅼/g, 'M'], [/🅽/g, 'N'], [/🅾/g, 'O'], [/🅿/g, 'P'],
    [/🆀/g, 'Q'], [/🆁/g, 'R'], [/🆂/g, 'S'], [/🆃/g, 'T'], [/🆄/g, 'U'], [/🆅/g, 'V'], [/🆆/g, 'W'],
    [/🆇/g, 'X'], [/🆈/g, 'Y'], [/🆉/g, 'Z'], [/🅐/g, 'A'], [/🅑/g, 'B'], [/🅒/g, 'C'], [/🅓/g, 'D'],
    [/🅔/g, 'E'], [/🅕/g, 'F'], [/🅖/g, 'G'], [/🅗/g, 'H'], [/🅘/g, 'I'], [/🅙/g, 'J'], [/🅚/g, 'K'],
    [/🅛/g, 'L'], [/🅜/g, 'M'], [/🅝/g, 'N'], [/🅞/g, 'O'], [/🅟/g, 'P'], [/🅠/g, 'Q'], [/🅡/g, 'R'],
    [/🅢/g, 'S'], [/🅣/g, 'T'], [/🅤/g, 'U'], [/🅥/g, 'V'], [/🅦/g, 'W'], [/🅧/g, 'X'], [/🅨/g, 'Y'],
    [/🅩/g, 'Z'], [/🔟/g, '10'],
    // R23R47: parenthesized letters typed plain (🄐 typed A,
    // ⒜ typed a) read as wrong password — NFKC gives (A).
    [/🄐/g, 'A'], [/🄑/g, 'B'], [/🄒/g, 'C'], [/🄓/g, 'D'], [/🄔/g, 'E'], [/🄕/g, 'F'], [/🄖/g, 'G'],
    [/🄗/g, 'H'], [/🄘/g, 'I'], [/🄙/g, 'J'], [/🄚/g, 'K'], [/🄛/g, 'L'], [/🄜/g, 'M'], [/🄝/g, 'N'],
    [/🄞/g, 'O'], [/🄟/g, 'P'], [/🄠/g, 'Q'], [/🄡/g, 'R'], [/🄢/g, 'S'], [/🄣/g, 'T'], [/🄤/g, 'U'],
    [/🄥/g, 'V'], [/🄦/g, 'W'], [/🄧/g, 'X'], [/🄨/g, 'Y'], [/🄩/g, 'Z'], [/⒜/g, 'a'], [/⒝/g, 'b'],
    [/⒞/g, 'c'], [/⒟/g, 'd'], [/⒠/g, 'e'], [/⒡/g, 'f'], [/⒢/g, 'g'], [/⒣/g, 'h'], [/⒤/g, 'i'], [/⒥/g, 'j'],
    [/⒦/g, 'k'], [/⒧/g, 'l'], [/⒨/g, 'm'], [/⒩/g, 'n'], [/⒪/g, 'o'], [/⒫/g, 'p'], [/⒬/g, 'q'], [/⒭/g, 'r'],
    [/⒮/g, 's'], [/⒯/g, 't'], [/⒰/g, 'u'], [/⒱/g, 'v'], [/⒲/g, 'w'], [/⒳/g, 'x'], [/⒴/g, 'y'], [/⒵/g, 'z'],
    // R23R48: squared letters typed plain (🄰 typed A) and
    // regional indicators typed plain (🇦 typed A) read as
    // wrong password — no NFKC reaches either range.
    [/🆎/g, 'AB'], [/🆑/g, 'CL'], [/🆒/g, 'COOL'], [/🆓/g, 'FREE'], [/🆔/g, 'ID'], [/🆖/g, 'NG'],
    [/🆗/g, 'OK'], [/🆘/g, 'SOS'], [/🆙/g, 'UP'], [/🆚/g, 'VS'], [/🔞/g, '18'],
    // R23R49 word buttons + 🔞 typed plain
    // R23R50: sign/media symbols typed plain (🚾 WC/♈ aries/
    // ☮ peace/✝ cross/☪ crescent/🕉 om/✡ star/♿ wheelchair/
    // 🚹 men/🚺 women/🚻 restroom/🚼 baby/🛂 passport/⚠
    // warning/⛔ no entry/🚫 prohibited/☢ radioactive/☣
    // biohazard/⬆ up/⬇ down/➡ right/⬅ left/🔼 up/🔽 down/
    // ▶ play/⏸ pause/⏹ stop/⏺ record/⏭ next/⏮ previous/
    // 🔀 shuffle/🔁 repeat/🔂 repeat one) read as wrong
    // password — no NFKC reaches them (VS16 optional).
    [/🚾/g, 'WC'], [/♈️?/g, 'aries'], [/☮️?/g, 'peace'], [/✝️?/g, 'cross'], [/☪️?/g, 'crescent'],
    [/🕉️?/g, 'om'], [/✡️?/g, 'star'], [/♿️?/g, 'wheelchair'], [/🚹/g, 'men'], [/🚺/g, 'women'],
    [/🚻/g, 'restroom'], [/🚼/g, 'baby'], [/🛂/g, 'passport'], [/⚠️?/g, 'warning'], [/⛔/g, 'no entry'],
    [/🚫/g, 'prohibited'], [/☢️?/g, 'radioactive'], [/☣️?/g, 'biohazard'], [/⬆️?/g, 'up'], [/⬇️?/g, 'down'],
    [/➡️?/g, 'right'], [/⬅️?/g, 'left'], [/🔼/g, 'up'], [/🔽/g, 'down'], [/▶️?/g, 'play'], [/⏸️?/g, 'pause'],
    [/⏹️?/g, 'stop'], [/⏺️?/g, 'record'], [/⏭️?/g, 'next'], [/⏮️?/g, 'previous'], [/🔀/g, 'shuffle'],
    [/🔁/g, 'repeat'], [/🔂/g, 'repeat one'],
    // R23R51: weather/object symbols typed plain (☀ sun/☁
    // cloud/☂ umbrella/☃ snowman/☄ comet/★ star/☎ phone/☕
    // coffee/⚽ football/⛅ sun cloud/⛈ storm/⛪ church/⛰
    // mountain/⛲ fountain/⛳ golf/⛵ sailboat/⛺ tent/⛽
    // fuel/✂ scissors/✈ plane/✉ mail/✏ pencil/✔ check/✖
    // x/❄ snowflake/❤ heart/➕ plus/➖ minus/➗ divide/➰
    // loop) read as wrong password — no NFKC reaches them
    // (VS16 optional).
    [/☀️?/g, 'sun'], [/☁️?/g, 'cloud'], [/☂️?/g, 'umbrella'], [/☃️?/g, 'snowman'], [/☄️?/g, 'comet'],
    [/★/g, 'star'], [/☆/g, 'star'], [/☎️?/g, 'phone'], [/☕️?/g, 'coffee'], [/⚽️?/g, 'football'],
    [/⚾️?/g, 'baseball'], [/⛄️?/g, 'snowman'], [/⛅️?/g, 'sun cloud'], [/⛈️?/g, 'storm'], [/⛏️?/g, 'pick'],
    [/⛑️?/g, 'helmet'], [/⛓️?/g, 'chains'], [/⛩️?/g, 'shrine'], [/⛪️?/g, 'church'], [/⛰️?/g, 'mountain'],
    [/⛱️?/g, 'umbrella'], [/⛲️?/g, 'fountain'], [/⛳️?/g, 'golf'], [/⛴️?/g, 'ferry'], [/⛵️?/g, 'sailboat'],
    [/⛷️?/g, 'skier'], [/⛸️?/g, 'skate'], [/⛹️?/g, 'basketball'], [/⛺️?/g, 'tent'], [/⛽️?/g, 'fuel'],
    [/✂️?/g, 'scissors'], [/✈️?/g, 'plane'], [/✉️?/g, 'mail'], [/✏️?/g, 'pencil'], [/✒️?/g, 'pen'],
    [/✔️?/g, 'check'], [/✖️?/g, 'x'], [/✳️?/g, 'asterisk'], [/✴️?/g, 'star'], [/❄️?/g, 'snowflake'],
    [/❇️?/g, 'sparkle'], [/❤️?/g, 'heart'], [/➕️?/g, 'plus'], [/➖️?/g, 'minus'], [/➗️?/g, 'divide'],
    [/➰️?/g, 'loop'], [/➿️?/g, 'loop'],
    // R23R52: zodiac/chess/suit/music/planet symbols typed
    // plain (♉ taurus…♓ pisces/♔ king/♕ queen/♖ rook/♗
    // bishop/♘ knight/♙ pawn/♠ spade/♥ heart/♦ diamond/♣
    // club/♩ quarter note/♪ note/♫ music/♭ flat/♮ natural/
    // ♯ sharp/𝄞 treble clef/☿ mercury/♀ venus/♂ mars/♃
    // jupiter/♄ saturn/♅ uranus/♆ neptune/♇ pluto/☯ yin
    // yang) read as wrong password — no NFKC reaches them,
    // and ♥ folded to ❤ only after ❤ had folded to heart.
    [/♉️?/g, 'taurus'], [/♊️?/g, 'gemini'], [/♋️?/g, 'cancer'], [/♌️?/g, 'leo'], [/♍️?/g, 'virgo'],
    [/♎️?/g, 'libra'], [/♏️?/g, 'scorpio'], [/♐️?/g, 'sagittarius'], [/♑️?/g, 'capricorn'],
    [/♒️?/g, 'aquarius'], [/♓️?/g, 'pisces'], [/[♔♚]/g, 'king'], [/[♕♛]/g, 'queen'], [/[♖♜]/g, 'rook'],
    [/[♗♝]/g, 'bishop'], [/[♘♞]/g, 'knight'], [/[♙♟]/g, 'pawn'], [/♠️?/g, 'spade'], [/[♥♡]/g, 'heart'],
    [/[♦♢]/g, 'diamond'], [/[♣♧]/g, 'club'], [/♩/g, 'quarter note'], [/♪/g, 'note'], [/[♫♬]/g, 'music'],
    [/♭/g, 'flat'], [/♮/g, 'natural'], [/♯/g, 'sharp'], [/𝄞/g, 'treble clef'], [/𝄢/g, 'bass clef'],
    [/☿/g, 'mercury'], [/♀️?/g, 'venus'], [/♂️?/g, 'mars'], [/♃/g, 'jupiter'], [/♄/g, 'saturn'],
    [/♅/g, 'uranus'], [/♆/g, 'neptune'], [/♇/g, 'pluto'], [/☯️?/g, 'yin yang'],
    // R23R53: dice/arrow/math/currency/shape/keyboard/misc
    // symbols typed plain (⚀ one…⚅ six/↑ up arrow/∞
    // infinity/√ square root/÷ divide/± plus minus/≠ not
    // equal/° degree/€ euro/£ pound/¥ yen/¢ cent/● circle/
    // ■ square/▲ triangle/⌘ command/⌥ option/⇧ shift/⚖
    // scales/⚓ anchor/⚙ gear) read as
    // wrong password — no NFKC reaches them.
    [/⚀/g, 'one'], [/⚁/g, 'two'], [/⚂/g, 'three'], [/⚃/g, 'four'], [/⚄/g, 'five'], [/⚅/g, 'six'],
    [/↑/g, 'up arrow'], [/↓/g, 'down arrow'], [/←/g, 'left arrow'], [/→/g, 'right arrow'], [/∞/g, 'infinity'],
    [/√/g, 'square root'], [/÷/g, 'divide'], [/±/g, 'plus minus'], [/≠/g, 'not equal'], [/°/g, 'degree'],
    [/€/g, 'euro'], [/£/g, 'pound'], [/¥/g, 'yen'], [/¢/g, 'cent'], [/●/g, 'circle'], [/■/g, 'square'],
    [/▲/g, 'triangle'], [/⌘/g, 'command'], [/⌥/g, 'option'], [/⇧/g, 'shift'], [/⚖️?/g, 'scales'],
    [/⚓️?/g, 'anchor'], [/⚙️?/g, 'gear'],
    // R23R54: weather/hand/religion/misc symbols typed plain
    // (☇ lightning/☉ sun/☏ phone/☐ ballot box/☒ ballot box
    // with x/☓ saltire/☔ umbrella/☘ shamrock/☚ left hand/
    // ☛ right hand/☜ left pointer/☝ point up/☞ right
    // pointer/☟ point down/☠ skull/☡ caution/☤ caduceus/
    // ☥ ankh/☦ orthodox cross/☧ chi rho/☭ hammer and
    // sickle/☸ wheel of dharma/☹ frown/☺ smile/☼ sun/☽
    // moon/☾ moon/♁ earth/♨ hot springs/♻ recycle/♾
    // infinity/⚔ crossed swords/⚕ medical/⚗ alembic/⚛
    // atom/⚜ fleur de lis/⚡ lightning/⚰ coffin/⚱ funeral
    // urn/⚿ key/⛎ ophiuchus/⛤ pentagram/⛫ castle/⛼
    // headstone/⛾ cup) read as wrong password — no NFKC
    // reaches them.
    [/☇/g, 'lightning'], [/☉/g, 'sun'], [/☏/g, 'phone'], [/☐/g, 'ballot box'], [/☒/g, 'ballot box with x'],
    [/☓/g, 'saltire'], [/☔️?/g, 'umbrella'], [/☘️?/g, 'shamrock'], [/☚/g, 'left hand'], [/☛/g, 'right hand'],
    [/☜/g, 'left pointer'], [/☝️?/g, 'point up'], [/☞/g, 'right pointer'], [/☟/g, 'point down'],
    [/☠️?/g, 'skull'], [/☡/g, 'caution'], [/☤/g, 'caduceus'], [/☥/g, 'ankh'], [/☦️?/g, 'orthodox cross'],
    [/☧/g, 'chi rho'], [/☭/g, 'hammer and sickle'], [/☸️?/g, 'wheel of dharma'], [/☹️?/g, 'frown'],
    [/☺️?/g, 'smile'], [/☼/g, 'sun'], [/☽/g, 'moon'], [/☾/g, 'moon'], [/♁/g, 'earth'],
    [/♨️?/g, 'hot springs'], [/♻️?/g, 'recycle'], [/♾️?/g, 'infinity'], [/⚔️?/g, 'crossed swords'],
    [/⚕️?/g, 'medical'], [/⚗️?/g, 'alembic'], [/⚛️?/g, 'atom'], [/⚜️?/g, 'fleur de lis'], [/⚡/g, 'lightning'],
    [/⚰️?/g, 'coffin'], [/⚱️?/g, 'funeral urn'], [/⚿/g, 'key'], [/⛎/g, 'ophiuchus'], [/⛤/g, 'pentagram'],
    [/⛫/g, 'castle'], [/⛼/g, 'headstone'], [/⛾/g, 'cup'],
    // R23R55: astro/religion/game/misc symbols typed plain
    // (☈ thunderstorm/☊ ascending node/☋ descending node/
    // ☌ conjunction/☍ opposition/☑ ballot box with check/
    // ☖☗ shogi/☙ floral heart/☨ cross of lorraine/☩ cross
    // of jerusalem/☫ farsi/☬ khanda/☰-☷ trigrams/☻ smile/
    // ♤ spade/♰♱ cross/♲♳ recycle/⚆-⚉ circle/⚊⚋
    // monogram/⚌-⚏ digram/⚞⚟ three lines/⚭ marriage/⚮
    // divorce/⚯ unmarried/⚲ neuter/⚳ ceres/⚴ pallas/⚵
    // juno/⚶ vesta/⚷ chiron/⚸ black moon/⚹ sextile/⚺
    // semisextile/⚻ quincunx/⚼ sesquiquadrate/⚐⚑ flag/⚒
    // hammer and pick/⚚ staff of hermes/⚝ star/⚢ female/
    // ⚣ male/⚧ transgender/⚪⚫ circle/⛆ rain)
    // read as wrong password.
    [/☈/g, 'thunderstorm'], [/☊/g, 'ascending node'], [/☋/g, 'descending node'], [/☌/g, 'conjunction'],
    [/☍/g, 'opposition'], [/☑️?/g, 'ballot box with check'], [/[☖☗]/g, 'shogi'], [/☙/g, 'floral heart'],
    [/☨/g, 'cross of lorraine'], [/☩/g, 'cross of jerusalem'], [/☫/g, 'farsi'], [/☬/g, 'khanda'],
    [/☰/g, 'trigram heaven'], [/☱/g, 'trigram lake'], [/☲/g, 'trigram fire'], [/☳/g, 'trigram thunder'],
    [/☴/g, 'trigram wind'], [/☵/g, 'trigram water'], [/☶/g, 'trigram mountain'], [/☷/g, 'trigram earth'],
    [/☻/g, 'smile'], [/♤/g, 'spade'], [/[♰♱]/g, 'cross'], [/[♲♳]/g, 'recycle'], [/[⚆⚇⚈⚉]/g, 'circle'],
    [/[⚊⚋]/g, 'monogram'], [/[⚌⚍⚎⚏]/g, 'digram'], [/[⚞⚟]/g, 'three lines'], [/⚭/g, 'marriage'],
    [/⚮/g, 'divorce'], [/⚯/g, 'unmarried'], [/⚲/g, 'neuter'], [/⚳/g, 'ceres'], [/⚴/g, 'pallas'],
    [/⚵/g, 'juno'], [/⚶/g, 'vesta'], [/⚷/g, 'chiron'], [/⚸/g, 'black moon'], [/⚹/g, 'sextile'],
    [/⚺/g, 'semisextile'], [/⚻/g, 'quincunx'], [/⚼/g, 'sesquiquadrate'], [/[⚐⚑]/g, 'flag'],
    [/⚒️?/g, 'hammer and pick'], [/⚚/g, 'staff of hermes'], [/⚝/g, 'star'], [/⚢/g, 'female'], [/⚣/g, 'male'],
    [/⚧️?/g, 'transgender'], [/[⚪⚫]/g, 'circle'], [/⛆/g, 'rain'],
    // R23R56: checker/traffic/dingbat symbols typed plain
    // (⛀⛂ checker/⛁⛃ checker king/⛉⛊ shogi/⛋ diamond
    // square/⛌ crossing lanes/⛍ disabled car/⛐ car
    // sliding/⛕ one way/⛖⛗ two way/⛚ drive slow/⛛
    // triangle/⛜ no entry/⛝ saltire square/⛞ falling
    // diagonal/⛟ truck/⛠ restricted entry/⛨ shield cross/
    // ⛭⛮ gear/⛯ lighthouse/⛶ square corners/⛻ bank/⛿
    // flag/✀✁✃✄ scissors/✆ phone/✇ tape drive/✊ fist/✋
    // hand/✌ victory/✍ writing hand/✎✐ pencil/✑ nib/✓
    // check/✕✗✘ x/✚✛✜✞✟✠ cross/✢✣✤✱✲✻❋ asterisk/
    // ✥✦✧✩✪✫✬✭✮✯✰✵✶✷✸✹✺✼❉❊ star/✨ sparkles/✾✿❀❁❃
    // flower/❂❍ circle/❅❆ snowflake/❈ sparkle/❏❐❑❒
    // square/❖ diamond/❘❙❚ bar/❛❜❝❞❡ quote/❢
    // exclamation/❣ heart exclamation/❥ heart/❦❧ floral
    // heart) read as wrong password.
    [/[⛀⛂]/g, 'checker'], [/[⛁⛃]/g, 'checker king'], [/[⛉⛊]/g, 'shogi'], [/⛋/g, 'diamond square'],
    [/⛌/g, 'crossing lanes'], [/⛍/g, 'disabled car'], [/⛐/g, 'car sliding'], [/⛕/g, 'one way'],
    [/[⛖⛗]/g, 'two way'], [/⛚/g, 'drive slow'], [/⛛/g, 'triangle'], [/⛜/g, 'no entry'],
    [/⛝/g, 'saltire square'], [/⛞/g, 'falling diagonal'], [/⛟/g, 'truck'], [/⛠/g, 'restricted entry'],
    [/⛨/g, 'shield cross'], [/[⛭⛮]/g, 'gear'], [/⛯/g, 'lighthouse'], [/⛶/g, 'square corners'], [/⛻/g, 'bank'],
    [/⛿/g, 'flag'], [/[✀✁✃✄]/g, 'scissors'], [/✆/g, 'phone'], [/✇/g, 'tape drive'], [/✊️?/g, 'fist'],
    [/✋️?/g, 'hand'], [/✌️?/g, 'victory'], [/✍️?/g, 'writing hand'], [/[✎✐]/g, 'pencil'], [/✑/g, 'nib'],
    [/✓/g, 'check'], [/[✕✗✘]/g, 'x'], [/[✚✛✜✞✟✠]/g, 'cross'], [/[✢✣✤✱✲✻❋]/g, 'asterisk'],
    [/[✥✦✧✩✪✫✬✭✮✯✰✵✶✷✸✹✺✼❉❊]/g, 'star'], [/✨/g, 'sparkles'], [/[✾✿❀❁❃]/g, 'flower'], [/[❂❍]/g, 'circle'],
    [/[❅❆]/g, 'snowflake'], [/❈/g, 'sparkle'], [/[❏❐❑❒]/g, 'square'], [/❖/g, 'diamond'], [/[❘❙❚]/g, 'bar'],
    [/[❛❜❝❞❡]/g, 'quote'], [/❢/g, 'exclamation'], [/❣️?/g, 'heart exclamation'], [/❥/g, 'heart'],
    [/[❦❧]/g, 'floral heart'],
    // R23R57: keyboard/media symbols typed plain (⌫
    // delete/⎋ escape/⏎ return/⇪ caps lock/⌃ control/⌦
    // forward delete/⏰ alarm clock/⏱ stopwatch/⏳
    // hourglass/⌂ home/⌁ electric/⌀ diameter/⎇ alt/⏏
    // eject/⏯ play pause) read as wrong password.
    [/⌫/g, 'delete'], [/⎋/g, 'escape'], [/⏎/g, 'return'], [/⇪/g, 'caps lock'], [/⌃/g, 'control'],
    [/⌦/g, 'forward delete'], [/⏰️?/g, 'alarm clock'], [/⏱️?/g, 'stopwatch'], [/⏳/g, 'hourglass'],
    [/⌂/g, 'home'], [/⌁/g, 'electric'], [/⌀/g, 'diameter'], [/⎇/g, 'alt'], [/⏏️?/g, 'eject'],
    [/⏯️?/g, 'play pause'],
    // R23R58: media/transport symbols typed plain (⏪
    // rewind/⏩ fast forward/⏴ reverse/⏵ play/⏶ up/⏷
    // down/◀ back/△▽◁▷ triangle/▼ down/◄ left/► right/
    // ↩ back/↪ forward/⌚ watch/⏲
    // timer) read as wrong password.
    [/⏪️?/g, 'rewind'], [/⏩️?/g, 'fast forward'], [/⏴️?/g, 'reverse'], [/⏵️?/g, 'play'], [/⏶️?/g, 'up'],
    [/⏷️?/g, 'down'], [/◀️?/g, 'back'], [/[△▽◁▷]/g, 'triangle'], [/↩️?/g, 'back'], [/↪️?/g, 'forward'],
    [/▼/g, 'down'], [/◄/g, 'left'], [/►/g, 'right'], [/⌚️?/g, 'watch'], [/⏲️?/g, 'timer'],
    // R23R59: ⌛ hourglass/🔔 bell/🔕🔇 mute/🔊🔉🔈 volume
    // typed plain read as wrong password; ⏰
    // typed 'alarm' (not 'alarm clock') too.
    [/⌛️?/g, 'hourglass'], [/🔔/g, 'bell'], [/(?:🔕|🔇)/g, 'mute'], [/(?:🔊|🔉|🔈)/g, 'volume'],
    [/alarm clock/g, 'alarm'],
    // R23R60: device/object symbols typed plain (🕐 clock/
    // 📱 phone/mobile/💻 laptop/computer/🔑 key/🔐🔒
    // lock/locked/⭐ star/🔥 fire/💡 bulb/📚 book/🎓
    // graduation/📞 phone/✉ email/⚙ settings/🔍 search/
    // 📅 calendar/💰 money/🏠 home/🚗 car) read as wrong
    // password.
    [/[🕐-🕧]️?/gu, 'clock'], [/(?:📱|📞)/g, 'phone'], [/mobile/g, 'phone'], [/💻/g, 'laptop'],
    [/computer/g, 'laptop'], [/🔑/g, 'key'], [/(?:🔐|🔒)/g, 'lock'], [/locked/g, 'lock'], [/⭐️?/g, 'star'],
    [/🔥/g, 'fire'], [/💡/g, 'bulb'], [/📚/g, 'book'], [/🎓/g, 'graduation'], [/✉️?/g, 'mail'],
    [/email/g, 'mail'], [/⚙️?/g, 'gear'], [/settings/g, 'gear'], [/🔍/g, 'search'], [/📅/g, 'calendar'],
    [/💰/g, 'money'], [/🏠/g, 'home'], [/🚗/g, 'car'],
    // R23R61: nature/animal/food/object symbols typed plain
    // (🌙 moon/🌟 star/💙 heart/🐱 cat/🐶 dog/🐦 bird/🐟
    // fish/🌸 flower/🌹 rose/🌳 tree/🍎 apple/🍌 banana/🍵
    // tea/🎵 music/🎸 guitar/⚽ soccer/🏀 basketball/🚀
    // rocket/🚲 bike/bicycle/⛵ boat/🏫 school/🏥 hospital/
    // 🏦 bank/🕌 mosque/📖 book/🖊 pen/💡 idea/🔥 hot/❄
    // snow/🌧 rain/🌈 rainbow/👑 crown/king/💎 diamond/🎁
    // gift/🎂 cake/🍕 pizza/🍔 burger) read as wrong
    // password.
    [/🌙️?/g, 'moon'], [/🌟/g, 'star'], [/(?:💙|💚|💛|💜|🖤|🤍|🧡|🤎|💗|💖)/g, 'heart'], [/🐱/g, 'cat'],
    [/🐶/g, 'dog'], [/🐦/g, 'bird'], [/🐟/g, 'fish'], [/🌸/g, 'flower'], [/🌹/g, 'rose'], [/🌳/g, 'tree'],
    [/🍎/g, 'apple'], [/🍌/g, 'banana'], [/🍵/g, 'tea'], [/(?:🎵|🎶)/g, 'music'], [/🎸/g, 'guitar'],
    [/soccer/g, 'football'], [/🏀/g, 'basketball'], [/🚀/g, 'rocket'], [/🚲/g, 'bike'], [/bicycle/g, 'bike'],
    [/(?<!sail)boat/g, 'sailboat'], [/🏫/g, 'school'], [/🏥/g, 'hospital'], [/🏦/g, 'bank'],
    [/🕌/g, 'mosque'], [/📖/g, 'book'], [/🖊️?/g, 'pen'], [/idea/g, 'bulb'], [/hot/g, 'fire'],
    [/snow(?!flake)/g, 'snowflake'], [/🌧️?/g, 'rain'], [/⚡️?/g, 'lightning'], [/🌈/g, 'rainbow'],
    [/👑/g, 'crown'], [/king/g, 'crown'], [/💎/g, 'diamond'], [/🎁/g, 'gift'], [/🎂/g, 'cake'],
    [/🍕/g, 'pizza'], [/🍔/g, 'burger'],
    // R23R62: animal/food/object symbols typed plain read
    // as wrong password (lion/tiger/bear/panda/koala/frog/
    // monkey/chicken/duck/owl/butterfly/bee/turtle/snake/
    // elephant/giraffe/zebra/horse/cow/pig/sheep/grapes/
    // strawberry/cherry/peach/pineapple/mango/lemon/orange/
    // carrot/corn/bread/cheese/egg/honey/beer/wine/balloon/
    // hat/glasses/airplane/train/house/earth/world/wave/
    // ocean/mountain/palm).
    [/🦁/g, 'lion'], [/🐯/g, 'tiger'], [/🐻/g, 'bear'], [/🐼/g, 'panda'], [/🐨/g, 'koala'], [/🐸/g, 'frog'],
    [/🐵/g, 'monkey'], [/🐔/g, 'chicken'], [/🦆/g, 'duck'], [/🦉/g, 'owl'], [/🦋/g, 'butterfly'],
    [/🐝/g, 'bee'], [/🐢/g, 'turtle'], [/🐍/g, 'snake'], [/🐘/g, 'elephant'], [/🦒/g, 'giraffe'],
    [/🦓/g, 'zebra'], [/🐴/g, 'horse'], [/🐮/g, 'cow'], [/🐷/g, 'pig'], [/🐑/g, 'sheep'], [/🍇/g, 'grapes'],
    [/🍓/g, 'strawberry'], [/🍒/g, 'cherry'], [/🍑/g, 'peach'], [/🍍/g, 'pineapple'], [/🥭/g, 'mango'],
    [/🍋/g, 'lemon'], [/🍊/g, 'orange'], [/🥕/g, 'carrot'], [/🌽/g, 'corn'], [/🍞/g, 'bread'],
    [/🧀/g, 'cheese'], [/🥚/g, 'egg'], [/🍯/g, 'honey'], [/🍺/g, 'beer'], [/🍷/g, 'wine'], [/🎈/g, 'balloon'],
    [/🎩/g, 'hat'], [/👓/g, 'glasses'], [/airplane/g, 'plane'], [/🚂/g, 'train'], [/house/g, 'home'],
    [/🌍/g, 'earth'], [/world/g, 'earth'], [/🌊/g, 'wave'], [/ocean/g, 'wave'], [/🏔️?/g, 'mountain'],
    [/🌴/g, 'palm'],
    // R23R63: animal/food/object symbols typed plain read
    // as wrong password (fox/wolf/mouse/hamster/rabbit/bat/
    // eagle/parrot/penguin/shark/octopus/crab/whale/
    // dolphin/crocodile/dragon/unicorn/pear/watermelon/
    // kiwi/tomato/avocado/potato/onion/garlic/broccoli/
    // cucumber/mushroom/peanut/fries/popcorn/bacon/waffle/
    // pancake/donut/cookie/cupcake/chocolate/candy/milk/
    // juice/soda/champagne/cocktail/tennis/volleyball/
    // rugby/taxi/bus/truck/tractor/helicopter/beach/island/
    // desert/volcano/office/hotel/castle/tower/bridge/
    // sunset/city/night/galaxy/fireworks/party/trophy/gold/
    // silver/bronze/medal/ticket/art/microphone/headphones/
    // piano/drum/trumpet/violin/keyboard/camera/tv/radio/
    // battery/plug/flashlight/candle/dollar/euro/pound/card/
    // toolbox/wrench/hammer/magnet/bomb/knife/shield/
    // crystal/telescope/microscope/pill/blood/door/chair/
    // bed/teddy/mirror/window/luggage/compass/map/brick/
    // rock/wood/planet/droplet).
    [/🦊/g, 'fox'], [/🐺/g, 'wolf'], [/🐭/g, 'mouse'], [/🐹/g, 'hamster'], [/🐰/g, 'rabbit'], [/🦇/g, 'bat'],
    [/🦅/g, 'eagle'], [/🦜/g, 'parrot'], [/🐧/g, 'penguin'], [/🦈/g, 'shark'], [/🐙/g, 'octopus'],
    [/🦀/g, 'crab'], [/🐳/g, 'whale'], [/🐬/g, 'dolphin'], [/🐊/g, 'crocodile'], [/🐉/g, 'dragon'],
    [/🦄/g, 'unicorn'], [/🍐/g, 'pear'], [/🍉/g, 'watermelon'], [/🥝/g, 'kiwi'], [/🍅/g, 'tomato'],
    [/🥑/g, 'avocado'], [/🥔/g, 'potato'], [/🧅/g, 'onion'], [/🧄/g, 'garlic'], [/🥦/g, 'broccoli'],
    [/🥒/g, 'cucumber'], [/🍄/g, 'mushroom'], [/🥜/g, 'peanut'], [/🍟/g, 'fries'], [/🍿/g, 'popcorn'],
    [/🥓/g, 'bacon'], [/🧇/g, 'waffle'], [/🥞/g, 'pancake'], [/🍩/g, 'donut'], [/🍪/g, 'cookie'],
    [/🧁/g, 'cupcake'], [/🍫/g, 'chocolate'], [/🍬/g, 'candy'], [/🥛/g, 'milk'], [/🧃/g, 'juice'],
    [/🥤/g, 'soda'], [/🍾/g, 'champagne'], [/🍸/g, 'cocktail'], [/🎾/g, 'tennis'], [/🏐/g, 'volleyball'],
    [/🏉/g, 'rugby'], [/🚕/g, 'taxi'], [/🚌/g, 'bus'], [/🚚/g, 'truck'], [/🚜/g, 'tractor'],
    [/🚁/g, 'helicopter'], [/🏖️?/g, 'beach'], [/🏝️?/g, 'island'], [/🏜️?/g, 'desert'], [/🌋/g, 'volcano'],
    [/🏢/g, 'office'], [/🏨/g, 'hotel'], [/🏰/g, 'castle'], [/🗼/g, 'tower'], [/🌉/g, 'bridge'],
    [/🌇/g, 'sunset'], [/🌆/g, 'city'], [/🌃/g, 'night'], [/🌌/g, 'galaxy'], [/🎆/g, 'fireworks'],
    [/🎉/g, 'party'], [/🏆/g, 'trophy'], [/🥇/g, 'gold'], [/🥈/g, 'silver'], [/🥉/g, 'bronze'],
    [/🏅/g, 'medal'], [/🎫/g, 'ticket'], [/🎨/g, 'art'], [/🎤/g, 'microphone'], [/🎧/g, 'headphones'],
    [/🎹/g, 'piano'], [/🥁/g, 'drum'], [/🎺/g, 'trumpet'], [/🎻/g, 'violin'], [/⌨️?/g, 'keyboard'],
    [/📷/g, 'camera'], [/📺/g, 'tv'], [/📻/g, 'radio'], [/🔋/g, 'battery'], [/🔌/g, 'plug'],
    [/🔦/g, 'flashlight'], [/🕯️?/g, 'candle'], [/💵/g, 'dollar'], [/💶/g, 'euro'], [/💷/g, 'pound'],
    [/💳/g, 'card'], [/🧰/g, 'toolbox'], [/🔧/g, 'wrench'], [/🔨/g, 'hammer'], [/🧲/g, 'magnet'],
    [/💣/g, 'bomb'], [/🔪/g, 'knife'], [/🛡️?/g, 'shield'], [/🔮/g, 'crystal'], [/🔭/g, 'telescope'],
    [/🔬/g, 'microscope'], [/💊/g, 'pill'], [/🩸/g, 'blood'], [/🚪/g, 'door'], [/🪑/g, 'chair'],
    [/🛏️?/g, 'bed'], [/🧸/g, 'teddy'], [/🪞/g, 'mirror'], [/🪟/g, 'window'], [/🧳/g, 'luggage'],
    [/🧭/g, 'compass'], [/🗺️?/g, 'map'], [/🧱/g, 'brick'], [/🪨/g, 'rock'], [/🪵/g, 'wood'],
    [/🪐/g, 'planet'], [/💧/g, 'droplet'],
    // R23R64: animal/food/object symbols typed plain read
    // as wrong password (rhino/hippo/kangaroo/sloth/otter/
    // skunk/badger/hedgehog/squirrel/beaver/bison/ox/cow/
    // pig/goat/deer/dog/cat/rooster/turkey/peacock/swan/
    // flamingo/dove/bunny/raccoon/eggplant/lettuce/hotdog/
    // sushi/icecream/socks/gloves/scarf).
    [/🦏/g, 'rhino'], [/🦛/g, 'hippo'], [/🦘/g, 'kangaroo'], [/🦥/g, 'sloth'], [/🦦/g, 'otter'],
    [/🦨/g, 'skunk'], [/🦡/g, 'badger'], [/🦔/g, 'hedgehog'], [/🐿️?/g, 'squirrel'], [/🦫/g, 'beaver'],
    [/🦬/g, 'bison'], [/🐂/g, 'ox'], [/🐄/g, 'cow'], [/🐖/g, 'pig'], [/🐐/g, 'goat'], [/🦌/g, 'deer'],
    [/🐕/g, 'dog'], [/🐈/g, 'cat'], [/🐓/g, 'rooster'], [/🦃/g, 'turkey'], [/🦚/g, 'peacock'],
    [/🦢/g, 'swan'], [/🦩/g, 'flamingo'], [/🕊️?/g, 'dove'], [/🐇/g, 'bunny'], [/🦝/g, 'raccoon'],
    [/🍆/g, 'eggplant'], [/🥬/g, 'lettuce'], [/🌭/g, 'hotdog'], [/🍣/g, 'sushi'], [/🍦/g, 'icecream'],
    [/🧦/g, 'socks'], [/🧤/g, 'gloves'], [/🧣/g, 'scarf'],
    // R23R65: animal/object symbols typed plain read as
    // wrong password (lizard/dinosaur/squid/shrimp/fish/
    // ladybug/ant/spider/scorpion/taco/water).
    [/🦎/g, 'lizard'], [/🦖/g, 'dinosaur'], [/🦑/g, 'squid'], [/🦐/g, 'shrimp'], [/🐠/g, 'fish'],
    [/🐞/g, 'ladybug'], [/🐜/g, 'ant'], [/🕷️?/g, 'spider'], [/🦂/g, 'scorpion'], [/🌮/g, 'taco'],
    [/water(?!melon)/g, 'droplet'],
    // R23R66: animal/object symbols typed plain read as
    // wrong password (lobster/oyster/seal/mosquito/
    // cricket/cockroach/fly/bug/microbe/cactus/pine/
    // sunflower).
    [/🦞/g, 'lobster'], [/🦪/g, 'oyster'], [/🦭/g, 'seal'], [/🦟/g, 'mosquito'], [/🦗/g, 'cricket'],
    [/🪳/g, 'cockroach'], [/🪰/g, 'fly'], [/🐛/g, 'bug'], [/🦠/g, 'microbe'], [/🌵/g, 'cactus'],
    [/🌲/g, 'pine'], [/🌻/g, 'sunflower'],
    // R23R67: animal/object symbols typed plain read as
    // wrong password (chick/snail/tulip/daisy/jellyfish/
    // coral/dodo/goose/rat/worm/shell/chestnut).
    [/🐤/g, 'chick'], [/🐌/g, 'snail'], [/🌷/g, 'tulip'], [/🌼/g, 'daisy'], [/🪼/g, 'jellyfish'],
    [/🪸/g, 'coral'], [/🦤/g, 'dodo'], [/🪿/g, 'goose'], [/🐀/g, 'rat'], [/🪱/g, 'worm'], [/🐚/g, 'shell'],
    [/🌰/g, 'chestnut'],
    // R23R68: animal/object symbols typed plain read as
    // wrong password (llama/mammoth/feather/nest/clover/
    // herb/leaf/leaves/maple/wheat/bouquet/blossom/
    // hibiscus/wilted/lotus/hyacinth).
    [/🦙/g, 'llama'], [/🦣/g, 'mammoth'], [/🪶/g, 'feather'], [/🪺/g, 'nest'], [/🍀/g, 'clover'],
    [/🌿/g, 'herb'], [/🍃/g, 'leaf'], [/🍂/g, 'leaves'], [/🍁/g, 'maple'], [/🌾/g, 'wheat'],
    [/💐/g, 'bouquet'], [/blossom/g, 'flower'], [/🌺/g, 'hibiscus'], [/🥀/g, 'wilted'], [/🪷/g, 'lotus'],
    [/🪻/g, 'hyacinth'],
    // R23R69: plant/christmas/beans/ginger/peas/pepper/
    // yam/croissant/baguette/pancakes/bagel/pretzel/
    // butter/champagne/bottle/teapot symbols typed plain
    // read as wrong password.
    [/🪴/g, 'plant'], [/🎄/g, 'christmas'], [/🫘/g, 'beans'], [/🫚/g, 'ginger'], [/🫛/g, 'peas'],
    [/🫑/g, 'pepper'], [/🍠/g, 'yam'], [/🥐/g, 'croissant'], [/🥖/g, 'baguette'], [/pancakes/g, 'pancake'],
    [/🥯/g, 'bagel'], [/🥨/g, 'pretzel'], [/🧈/g, 'butter'], [/🥂/g, 'champagne'],
    // R23R76: champagne-bottle/baby-bottle typed plain
    // read as wrong password (bottle->champagne below).
    [/champagne bottle/g, 'champagne'], [/baby bottle/g, 'babybottle'], [/bottle/g, 'champagne'],
    [/babychampagne/g, 'babybottle'], [/🫖/g, 'teapot'],
    // R23R70: seedling/evergreen/cherries/coconut/
    // blueberries/melon/dumpling/shrimp/bento/ramen/
    // spaghetti/burrito/salad/salt/can symbols typed
    // plain read as wrong password.
    [/🌱/g, 'seedling'], [/evergreen/g, 'pine'], [/cherries/g, 'cherry'], [/🥥/g, 'coconut'],
    [/🫐/g, 'blueberries'], [/🍈/g, 'melon'], [/🥟/g, 'dumpling'], [/🍤/g, 'shrimp'], [/🍱/g, 'bento'],
    [/🍜/g, 'ramen'], [/🍝/g, 'spaghetti'], [/🌯/g, 'burrito'], [/🥗/g, 'salad'], [/🧂/g, 'salt'],
    [/🥫/g, 'can'],
    // R23R71: tangerine/olive/coco/lime/chili/sweet
    // potato/sandwich symbols typed plain read as
    // wrong password.
    [/tangerine/g, 'orange'], [/🫒/g, 'olive'], [/coco(?!nut)/g, 'coconut'], [/lemon\u200d?🟩/g, 'lime'],
    [/🌶️?/g, 'chili'], [/chilli/g, 'chili'], [/sweet potato/g, 'yam'], [/🥪/g, 'sandwich'],
    // R23R72: blueberry (🫐=blueberries) / fried egg
    // (🍳) typed plain read as wrong password.
    [/blueberry/g, 'blueberries'], [/🍳/g, 'fried egg'],
    // R23R73: hot-dog/birthday-cake/ice-cream/lollipop
    // symbols typed plain read as wrong password.
    [/fire dog/g, 'hotdog'],
    // 'hot'->'fire' above
    [/birthday cake/g, 'cake'], [/ice cream/g, 'icecream'], [/🍭/g, 'lollipop'],
    // R23R74: hamburger/french-fries/doughnut synonyms
    // and cake/shaved-ice/ice-cream/custard/juice-box/
    // chicken/meat/steak/noodles/soup/bowl symbols
    // typed plain read as wrong password.
    [/hamburger/g, 'burger'], [/french fries/g, 'fries'], [/doughnut/g, 'donut'], [/🍰/g, 'cake'],
    [/shaved ice/g, 'shavedice'], [/🍧/g, 'shavedice'], [/🍨/g, 'icecream'], [/🍮/g, 'custard'],
    [/juice box/g, 'juice'], [/🍗/g, 'chicken'], [/🍖/g, 'meat'], [/🥩/g, 'steak'], [/noodles/g, 'ramen'],
    [/🍲/g, 'soup'], [/🥣/g, 'bowl'],
    // R23R75: pita/falafel/paella/rice-cracker/rice-ball/
    // rice/curry/oden/fish-cake/moon-cake/dango/fortune-
    // cookie/takeout/soft-serve symbols typed plain read
    // as wrong password.
    [/rice cracker/g, 'ricecracker'], [/🍘/g, 'ricecracker'], [/rice ball/g, 'riceball'], [/🍙/g, 'riceball'],
    [/fish cake/g, 'fishcake'], [/🍥/g, 'fishcake'], [/moon cake/g, 'mooncake'], [/🥮/g, 'mooncake'],
    [/fortune cookie/g, 'fortunecookie'], [/🥠/g, 'fortunecookie'], [/soft serve/g, 'icecream'],
    // 🍦=icecream above
    [/🥙/g, 'pita'], [/🧆/g, 'falafel'], [/🥘/g, 'paella'], [/🍚/g, 'rice'], [/🍛/g, 'curry'],
    [/🍢/g, 'oden'], [/🍡/g, 'dango'], [/🥡/g, 'takeout'],
    // R23R76: bubble-tea/tropical-drink/champagne-bottle/
    // cup-with-straw/sake/tumbler/clinking-beer/baby-
    // bottle symbols typed plain read as wrong password.
    [/bubble tea/g, 'bubbletea'], [/🧋/g, 'bubbletea'], [/tropical drink/g, 'tropicaldrink'],
    [/🍹/g, 'tropicaldrink'], [/cup with straw/g, 'soda'],
    // 🥤=soda above
    [/clincrown beer/g, 'clinkingbeer'],
    // king->crown above
    [/clinking beer/g, 'clinkingbeer'], [/🍻/g, 'clinkingbeer'], [/🍶/g, 'sake'], [/🥃/g, 'tumbler'],
    [/🍼/g, 'babybottle'],
    // R23R77: mate/cheers/clinking-glasses/wine-glass/
    // cocktail-glass/beer-mug/glass-of-milk/ice(-cube)/
    // whisky/whiskey/teacup/cup-of-tea typed plain
    // read as wrong password.
    [/clincrown glasses/g, 'champagne'],
    // king->crown above
    [/clinking glasses/g, 'champagne'],
    // 🥂=champagne above
    [/cheers/g, 'champagne'], [/wine glass/g, 'wine'],
    // 🍷=wine above
    [/cocktail glass/g, 'cocktail'],
    // 🍸=cocktail above
    [/beer mug/g, 'beer'],
    // 🍺=beer above
    [/glass of milk/g, 'milk'],
    // 🥛=milk above
    [/whisky/g, 'tumbler'],
    // 🥃=tumbler above
    [/whiskey/g, 'tumbler'], [/cup of tea/g, 'tea'],
    // 🍵=tea above
    [/teacup/g, 'tea'], [/ice cube/g, 'ice'], [/🧉/g, 'mate'], [/🧊/g, 'ice'],
    // R23R78: beverage-box/lemon-fruit/orange-fruit/
    // red-apple/green-apple/pear-fruit/kiwi-fruit
    // typed plain read as wrong password.
    [/beverage box/g, 'juice'],
    // 🧃=juice above
    [/lemon fruit/g, 'lemon'],
    // 🍋=lemon above
    [/orange fruit/g, 'orange'],
    // 🍊=orange above
    [/red apple/g, 'apple'],
    // 🍎=apple above
    [/green apple/g, 'apple'], [/🍏/g, 'apple'], [/pear fruit/g, 'pear'],
    // 🍐=pear above
    [/kiwi fruit/g, 'kiwi'],
    // 🥝=kiwi above
    // R23R79: cherry/cherries-fruit, strawberry-
    // fruit/strawberries, blueberry/blueberries-
    // fruit, mango-fruit/mangoes/mangos typed plain
    // read as wrong password.
    [/cherry fruit/g, 'cherry'],
    // 🍒=cherry above
    [/strawberries/g, 'strawberry'], [/strawberry fruit/g, 'strawberry'],
    [/blueberries fruit/g, 'blueberries'], [/mangoes/g, 'mango'], [/mangos/g, 'mango'],
    [/mango fruit/g, 'mango'],
    // 🥭=mango above
    // R23R80: pineapple-fruit/pineapples, coconut-
    // fruit/coconuts, melon-fruit/melons, watermelon-
    // fruit/watermelons typed plain wrong password.
    [/watermelon fruit/g, 'watermelon'], [/watermelons/g, 'watermelon'], [/pineapple fruit/g, 'pineapple'],
    [/pineapples/g, 'pineapple'], [/coconut fruit/g, 'coconut'], [/coconuts/g, 'coconut'],
    [/melon fruit/g, 'melon'], [/melons/g, 'melon'],
    // R23R81: grapes-fruit/grape, peach-fruit/peaches,
    // olive-fruit/olives, avocado-fruit/avocados typed
    // plain read as wrong password.
    [/grapes fruit/g, 'grapes'],
    // 🍇=grapes above
    [/grape tomato/g, 'tomato'],
    // R23R104 before grape->grapes
    [/grape(?!s)/g, 'grapes'], [/peach fruit/g, 'peach'],
    // 🍑=peach above
    [/peaches/g, 'peach'], [/olive fruit/g, 'olive'],
    // 🫒=olive above
    [/olives/g, 'olive'], [/avocado fruit/g, 'avocado'],
    // 🥑=avocado above
    [/avocados/g, 'avocado'],
    // R23R82: tomato-fruit/tomatoes, carrot-fruit/
    // carrots, corn-fruit/corns typed plain read as
    // wrong password.
    [/tomato fruit/g, 'tomato'],
    // 🍅=tomato above
    [/tomatoes/g, 'tomato'], [/carrot fruit/g, 'carrot'],
    // 🥕=carrot above
    [/carrots/g, 'carrot'], [/corn fruit/g, 'corn'],
    // 🌽=corn above
    [/corns/g, 'corn'],
    // R23R83: potato-fruit/potatoes, sweet-potato-
    // fruit/sweet potatoes/sweetpotato, cucumber-
    // fruit/cucumbers, lettuce-fruit/lettuces typed
    // plain read as wrong password.
    [/yam fruit/g, 'yam'],
    // 🍠=yam; sweet potato folded above
    [/yames/g, 'yam'],
    // sweet potatoes folded above
    [/sweetpotato/g, 'yam'], [/potato fruit/g, 'potato'],
    // 🥔=potato above
    [/potatoes/g, 'potato'], [/cucumber fruit/g, 'cucumber'],
    // 🥒=cucumber above
    [/cucumbers/g, 'cucumber'], [/lettuce fruit/g, 'lettuce'],
    // 🥬=lettuce above
    [/lettuces/g, 'lettuce'],
    // R23R84: bell-pepper/bell peppers/peppers/capsicum,
    // garlics/garlic-fruit/bulb, onions/onion-fruit typed
    // plain read as wrong password.
    [/bell pepper fruit/g, 'pepper'],
    // 🫑=pepper above
    [/bell peppers/g, 'pepper'], [/bell pepper/g, 'pepper'], [/peppers/g, 'pepper'], [/capsicum/g, 'pepper'],
    [/garlic fruit/g, 'garlic'],
    // 🧄=garlic above
    [/garlic bulb/g, 'garlic'], [/garlics/g, 'garlic'], [/onion fruit/g, 'onion'],
    // 🧅=onion above
    [/onions/g, 'onion'],
    // R23R85: mushrooms/mushroom-fruit, peanuts/
    // peanut-fruit/groundnut(s), chestnuts/chestnut-
    // fruit typed plain read as wrong password.
    [/mushroom fruit/g, 'mushroom'],
    // 🍄=mushroom above
    [/mushrooms/g, 'mushroom'], [/peanut fruit/g, 'peanut'],
    // 🥜=peanut above
    [/groundnuts/g, 'peanut'], [/groundnut/g, 'peanut'], [/peanuts/g, 'peanut'],
    [/chestnut fruit/g, 'chestnut'],
    // 🌰=chestnut above
    [/chestnuts/g, 'chestnut'],
    // R23R86: bean/bean-fruit, pea/pea-pod/peapod(s),
    // broccolis/broccoli-fruit typed plain read as
    // wrong password (🫘=beans, 🫛=peas, 🥦=broccoli).
    [/bean fruit/g, 'beans'], [/bean(?![a-z])/g, 'beans'], [/pea pods/g, 'peas'], [/pea pod/g, 'peas'],
    [/peapods/g, 'peas'], [/peapod/g, 'peas'], [/pea(?![a-z])/g, 'peas'], [/broccoli fruit/g, 'broccoli'],
    [/broccolis/g, 'broccoli'],
    // R23R87: eggplants/aubergine(s)/egg plant(s),
    // capsicums/green pepper(s) typed plain read as
    // wrong password (eggplant/pepper/carrot held).
    [/eggplant fruit/g, 'eggplant'], [/eggplants/g, 'eggplant'], [/aubergines/g, 'eggplant'],
    [/aubergine/g, 'eggplant'], [/egg plants/g, 'eggplant'], [/egg plant/g, 'eggplant'],
    [/capsicums/g, 'pepper'], [/peppers/g, 'pepper'],
    // capsicum fold above leaves peppers
    [/green peppers/g, 'pepper'], [/green pepper/g, 'pepper'],
    // R23R88: green cucumber/cucumber slice(s), green/
    // black olive(s)/olive branch, red/cherry tomato(es)
    // typed plain read as wrong password (cucumber(s)/
    // olive(s)/tomato(es) held; plurals folded above).
    [/green cucumber/g, 'cucumber'], [/cucumber slices/g, 'cucumber'], [/cucumber slice/g, 'cucumber'],
    [/green olive/g, 'olive'], [/black olive/g, 'olive'], [/olive branch/g, 'olive'],
    [/red tomato/g, 'tomato'], [/cherry tomato/g, 'tomato'],
    // R23R89: pickle(s)/pickled cucumber, tomato
    // slice(s), red/white/yellow onion(s), onion
    // slice(s) typed plain read as wrong password
    // (cucumber(s)/tomato(es)/onion(s) held).
    [/pickled cucumber/g, 'cucumber'], [/pickles/g, 'cucumber'], [/pickle/g, 'cucumber'],
    [/tomato slices/g, 'tomato'], [/tomato slice/g, 'tomato'], [/red onion/g, 'onion'],
    [/white onion/g, 'onion'], [/yellow onion/g, 'onion'], [/onion slices/g, 'onion'],
    [/onion slice/g, 'onion'],
    // R23R90: garlic clove(s)/head(s), roasted/fresh
    // garlic, garlic slice(s), ginger root(s), fresh/
    // ground/powdered ginger, ginger slice(s)/powder,
    // gingers typed plain read as wrong password
    // (🧄 garlic/garlic bulb, 🫚 ginger held).
    [/garlic cloves/g, 'garlic'], [/garlic clove/g, 'garlic'], [/garlic heads/g, 'garlic'],
    [/garlic head/g, 'garlic'], [/roasted garlic/g, 'garlic'], [/fresh garlic/g, 'garlic'],
    [/garlic slices/g, 'garlic'], [/garlic slice/g, 'garlic'], [/ginger roots/g, 'ginger'],
    [/ginger root/g, 'ginger'], [/fresh ginger/g, 'ginger'], [/ground ginger/g, 'ginger'],
    [/powdered ginger/g, 'ginger'], [/ginger powder/g, 'ginger'], [/ginger slices/g, 'ginger'],
    [/ginger slice/g, 'ginger'], [/gingers/g, 'ginger'],
    // R23R91: chili pepper(s), red/green/hot/dried/
    // fresh chili, chili slice(s), chilis/chillies/
    // chile(s), jalapeno; red/yellow/orange/sweet/
    // stuffed/roasted/fresh pepper, pepper slice(s)
    // typed plain read as wrong password (🫑 pepper/
    // bell pepper, 🌶 chili/chilli held). Chili folds
    // first so chili pepper never lands on pepper.
    [/chili peppers/g, 'chili'], [/chili pepper/g, 'chili'], [/red chili/g, 'chili'],
    [/green chili/g, 'chili'], [/hot chili/g, 'chili'], [/fire chili/g, 'chili'],
    // 'hot'->'fire' above
    [/dried chili/g, 'chili'], [/fresh chili/g, 'chili'], [/chili slices/g, 'chili'],
    [/chili slice/g, 'chili'], [/chilis/g, 'chili'], [/chillies/g, 'chili'], [/chilies/g, 'chili'],
    // 'chilli'->'chili' above
    [/chiles/g, 'chili'], [/chile/g, 'chili'], [/jalapeño/g, 'chili'], [/jalapeno/g, 'chili'],
    [/red pepper/g, 'pepper'], [/yellow pepper/g, 'pepper'], [/orange pepper/g, 'pepper'],
    [/sweet pepper/g, 'pepper'], [/stuffed pepper/g, 'pepper'], [/roasted pepper/g, 'pepper'],
    [/fresh pepper/g, 'pepper'], [/pepper slices/g, 'pepper'], [/pepper slice/g, 'pepper'],
    // R23R105: hot pepper(s) ('hot'->'fire' above),
    // roast/roasted/grilled/baked/stuffed/thai/bird eye
    // chili, chili flakes/flake/powder/sauce/oil/soup/
    // salad, serrano, habanero, cayenne (pepper); baked
    // bell pepper, roast/baked/mini pepper typed plain
    // read as wrong password (🌶 chili/chili pepper,
    // 🫑 pepper/bell pepper held).
    [/fire peppers/g, 'chili'], [/fire pepper/g, 'chili'], [/roast chili/g, 'chili'],
    [/roasted chili/g, 'chili'], [/grilled chili/g, 'chili'], [/baked chili/g, 'chili'],
    [/stuffed chili/g, 'chili'], [/thai chili/g, 'chili'], [/bird eye chili/g, 'chili'],
    [/chili flakes/g, 'chili'], [/chili flake/g, 'chili'], [/chili powder/g, 'chili'],
    [/chili sauce/g, 'chili'], [/chili oil/g, 'chili'], [/chili soup/g, 'chili'], [/chili salad/g, 'chili'],
    [/serrano/g, 'chili'], [/habanero/g, 'chili'], [/cayenne pepper/g, 'chili'], [/cayenne/g, 'chili'],
    [/baked bell pepper/g, 'pepper'], [/roast pepper/g, 'pepper'], [/baked pepper/g, 'pepper'],
    [/mini pepper/g, 'pepper'],
    // R23R106: roast/baked/mini/stuffed/fried/cooked/
    // shredded/grated/wild/lemon/armenian/smashed/
    // marinated cucumber, cucumber water/rolls/roll;
    // roast/roasted/grilled/baked/stuffed/mini/baby/
    // red/wild/cooked/fried/wilted lettuce, lettuce
    // slices/soup/hearts/heart/cups/cup, romaine, bibb
    // lettuce, oak leaf lettuce, shredded/chopped/
    // crisp/tender lettuce typed plain read as wrong
    // password (🥒 cucumber/cucumber slices, 🥬 lettuce/
    // fresh lettuce held).
    [/roast cucumber/g, 'cucumber'], [/baked cucumber/g, 'cucumber'], [/mini cucumber/g, 'cucumber'],
    [/stuffed cucumber/g, 'cucumber'], [/fried cucumber/g, 'cucumber'], [/cooked cucumber/g, 'cucumber'],
    [/shredded cucumber/g, 'cucumber'], [/grated cucumber/g, 'cucumber'], [/wild cucumber/g, 'cucumber'],
    [/lemon cucumber/g, 'cucumber'], [/armenian cucumber/g, 'cucumber'], [/smashed cucumber/g, 'cucumber'],
    [/marinated cucumber/g, 'cucumber'], [/cucumber droplet/g, 'cucumber'],
    // 'water'->'droplet' above
    [/cucumber rolls/g, 'cucumber'], [/cucumber roll/g, 'cucumber'], [/roast lettuce/g, 'lettuce'],
    [/roasted lettuce/g, 'lettuce'], [/grilled lettuce/g, 'lettuce'], [/baked lettuce/g, 'lettuce'],
    [/stuffed lettuce/g, 'lettuce'], [/mini lettuce/g, 'lettuce'], [/baby lettuce/g, 'lettuce'],
    [/red lettuce/g, 'lettuce'], [/wild lettuce/g, 'lettuce'], [/cooked lettuce/g, 'lettuce'],
    [/fried lettuce/g, 'lettuce'], [/wilted lettuce/g, 'lettuce'], [/lettuce slices/g, 'lettuce'],
    [/lettuce soup/g, 'lettuce'], [/lettuce hearts/g, 'lettuce'], [/lettuce heart/g, 'lettuce'],
    [/lettuce cups/g, 'lettuce'], [/lettuce cup/g, 'lettuce'], [/romaine lettuce/g, 'lettuce'],
    [/romaine/g, 'lettuce'], [/bibb lettuce/g, 'lettuce'], [/oak leaf lettuce/g, 'lettuce'],
    [/shredded lettuce/g, 'lettuce'], [/chopped lettuce/g, 'lettuce'], [/crisp lettuce/g, 'lettuce'],
    [/tender lettuce/g, 'lettuce'],
    // R23R107: roast/baked/grilled/steamed/fried/
    // cooked/shredded/chopped/mini/baby broccoli,
    // broccoli florets/floret/soup/salad/stems/stem;
    // roast/roasted/baked/grilled/fried/cooked/
    // minced/chopped/crushed/black/wild garlic,
    // garlic cloves/clove/butter/bread typed plain
    // read as wrong password (🥦 broccoli,
    // 🧄 garlic held).
    [/roast broccoli/g, 'broccoli'], [/baked broccoli/g, 'broccoli'], [/grilled broccoli/g, 'broccoli'],
    [/steamed broccoli/g, 'broccoli'], [/fried broccoli/g, 'broccoli'], [/cooked broccoli/g, 'broccoli'],
    [/shredded broccoli/g, 'broccoli'], [/chopped broccoli/g, 'broccoli'], [/mini broccoli/g, 'broccoli'],
    [/baby broccoli/g, 'broccoli'], [/broccoli florets/g, 'broccoli'], [/broccoli floret/g, 'broccoli'],
    [/broccoli soup/g, 'broccoli'], [/broccoli salad/g, 'broccoli'], [/broccoli stems/g, 'broccoli'],
    [/broccoli stem/g, 'broccoli'], [/roast garlic/g, 'garlic'], [/roasted garlic/g, 'garlic'],
    [/baked garlic/g, 'garlic'], [/grilled garlic/g, 'garlic'], [/fried garlic/g, 'garlic'],
    [/cooked garlic/g, 'garlic'], [/minced garlic/g, 'garlic'], [/chopped garlic/g, 'garlic'],
    [/crushed garlic/g, 'garlic'], [/black garlic/g, 'garlic'], [/wild garlic/g, 'garlic'],
    [/garlic cloves/g, 'garlic'], [/garlic clove/g, 'garlic'], [/garlic butter/g, 'garlic'],
    [/garlic bread/g, 'garlic'],
    // R23R108: ripe/fresh/sliced/diced/mashed/hass
    // avocado, avocado toast/salad/slices/slice/
    // halves/half; stuffed/pitted/sliced/marinated/
    // kalamata/castelvetrano/manzanilla/picholine
    // olive typed plain read as wrong password
    // (🥑 avocado, 🫒 olive held).
    [/ripe avocado/g, 'avocado'], [/fresh avocado/g, 'avocado'], [/sliced avocado/g, 'avocado'],
    [/diced avocado/g, 'avocado'], [/mashed avocado/g, 'avocado'], [/hass avocado/g, 'avocado'],
    [/avocado toast/g, 'avocado'], [/avocado salad/g, 'avocado'], [/avocado slices/g, 'avocado'],
    [/avocado slice/g, 'avocado'], [/avocado halves/g, 'avocado'], [/avocado half/g, 'avocado'],
    [/stuffed olive/g, 'olive'], [/pitted olive/g, 'olive'], [/sliced olive/g, 'olive'],
    [/marinated olive/g, 'olive'], [/kalamata olive/g, 'olive'], [/castelvetrano olive/g, 'olive'],
    [/manzanilla olive/g, 'olive'], [/picholine olive/g, 'olive'],
    // R23R109: fresh/young coconut, coconut milk/
    // water/flakes/oil/cream, shredded/desiccated/
    // half coconut; fresh/sliced/diced/crushed/
    // beefsteak tomato typed plain read as wrong
    // password (🥥 coconut, 🍅 tomato held).
    [/fresh coconut/g, 'coconut'], [/young coconut/g, 'coconut'], [/coconut milk/g, 'coconut'],
    [/coconut water/g, 'coconut'], [/coconut droplet/g, 'coconut'],
    // 'water'->'droplet' above
    [/coconut flakes/g, 'coconut'], [/shredded coconut/g, 'coconut'], [/desiccated coconut/g, 'coconut'],
    [/coconut oil/g, 'coconut'], [/coconut cream/g, 'coconut'], [/half coconut/g, 'coconut'],
    [/fresh tomato/g, 'tomato'], [/sliced tomato/g, 'tomato'], [/diced tomato/g, 'tomato'],
    [/crushed tomato/g, 'tomato'], [/beefsteak tomato/g, 'tomato'],
    // R23R110: fresh/ripe/sliced/half/golden kiwi,
    // kiwi slices/slice, fresh kiwis, kiwis; fresh/
    // ripe/sliced/half/wild strawberry, strawberry
    // slices/slice, fresh strawberries typed plain
    // read as wrong password (🥝 kiwi, 🍓 strawberry
    // held).
    [/fresh kiwis/g, 'kiwi'], [/fresh kiwi/g, 'kiwi'], [/ripe kiwi/g, 'kiwi'], [/sliced kiwi/g, 'kiwi'],
    [/half kiwi/g, 'kiwi'], [/golden kiwi/g, 'kiwi'], [/kiwi slices/g, 'kiwi'], [/kiwi slice/g, 'kiwi'],
    [/kiwis/g, 'kiwi'], [/fresh strawberries/g, 'strawberry'], [/fresh strawberry/g, 'strawberry'],
    [/ripe strawberry/g, 'strawberry'], [/sliced strawberry/g, 'strawberry'],
    [/half strawberry/g, 'strawberry'], [/wild strawberry/g, 'strawberry'],
    [/strawberry slices/g, 'strawberry'], [/strawberry slice/g, 'strawberry'],
    // R23R111: fresh/ripe/sweet/red/green/black/
    // seedless grapes; fresh/ripe/sliced/half/
    // seedless watermelon, watermelon slices/slice,
    // fresh watermelons typed plain read as wrong
    // password (🍇 grapes, 🍉 watermelon held).
    [/fresh grapes/g, 'grapes'], [/ripe grapes/g, 'grapes'], [/sweet grapes/g, 'grapes'],
    [/red grapes/g, 'grapes'], [/green grapes/g, 'grapes'], [/black grapes/g, 'grapes'],
    [/seedless grapes/g, 'grapes'], [/fresh watermelon/g, 'watermelon'], [/ripe watermelon/g, 'watermelon'],
    [/sliced watermelon/g, 'watermelon'], [/half watermelon/g, 'watermelon'],
    [/seedless watermelon/g, 'watermelon'], [/watermelon slices/g, 'watermelon'],
    [/watermelon slice/g, 'watermelon'],
    // R23R112: fresh/ripe/sweet/sliced/half orange,
    // orange slices/slice, fresh oranges; fresh/ripe/
    // sliced/half/sour lemon, lemon slices/slice/
    // wedges/wedge, fresh lemons typed plain read as
    // wrong password (🍊 orange, 🍋 lemon held).
    [/fresh oranges/g, 'orange'], [/fresh orange/g, 'orange'], [/ripe orange/g, 'orange'],
    [/sweet orange/g, 'orange'], [/sliced orange/g, 'orange'], [/half orange/g, 'orange'],
    [/orange slices/g, 'orange'], [/orange slice/g, 'orange'], [/fresh lemons/g, 'lemon'],
    [/fresh lemon/g, 'lemon'], [/ripe lemon/g, 'lemon'], [/sliced lemon/g, 'lemon'], [/half lemon/g, 'lemon'],
    [/sour lemon/g, 'lemon'], [/lemon slices/g, 'lemon'], [/lemon slice/g, 'lemon'],
    [/lemon wedges/g, 'lemon'], [/lemon wedge/g, 'lemon'],
    // R23R113: fresh/ripe/sliced/half/yellow banana,
    // banana slices/slice, fresh bananas; fresh/ripe/
    // sliced/half/sweet pineapple, pineapple slices/
    // slice/chunks/chunk, fresh pineapples typed plain
    // read as wrong password (🍌 banana, 🍍 pineapple held).
    [/fresh bananas/g, 'banana'], [/fresh banana/g, 'banana'], [/ripe banana/g, 'banana'],
    [/sliced banana/g, 'banana'], [/half banana/g, 'banana'], [/yellow banana/g, 'banana'],
    [/banana slices/g, 'banana'], [/banana slice/g, 'banana'], [/fresh pineapples/g, 'pineapple'],
    [/fresh pineapple/g, 'pineapple'], [/ripe pineapple/g, 'pineapple'], [/sliced pineapple/g, 'pineapple'],
    [/half pineapple/g, 'pineapple'], [/sweet pineapple/g, 'pineapple'], [/pineapple slices/g, 'pineapple'],
    [/pineapple slice/g, 'pineapple'], [/pineapple chunks/g, 'pineapple'], [/pineapple chunk/g, 'pineapple'],
    // R23R114: fresh/ripe/sliced/half/sweet mango,
    // mango slices/slice/chunks/chunk, fresh mangoes;
    // fresh/ripe/sliced/half/sweet peach, peach
    // slices/slice, fresh peaches typed plain read as
    // wrong password (🥭 mango, 🍑 peach held).
    [/fresh mangoes/g, 'mango'], [/fresh mango/g, 'mango'], [/ripe mango/g, 'mango'],
    [/sliced mango/g, 'mango'], [/half mango/g, 'mango'], [/sweet mango/g, 'mango'],
    [/mango slices/g, 'mango'], [/mango slice/g, 'mango'], [/mango chunks/g, 'mango'],
    [/mango chunk/g, 'mango'], [/fresh peaches/g, 'peach'], [/fresh peach/g, 'peach'],
    [/ripe peach/g, 'peach'], [/sliced peach/g, 'peach'], [/half peach/g, 'peach'], [/sweet peach/g, 'peach'],
    [/peach slices/g, 'peach'], [/peach slice/g, 'peach'],
    // R23R115: fresh/ripe/sliced/half/sweet apple,
    // apple slices/slice, fresh apples; fresh/ripe/
    // sliced/half/sweet pear, pear slices/slice,
    // fresh pears typed plain read as wrong password
    // (apple/pear held).
    [/fresh apples/g, 'apple'], [/fresh apple/g, 'apple'], [/ripe apple/g, 'apple'],
    [/sliced apple/g, 'apple'], [/half apple/g, 'apple'], [/sweet apple/g, 'apple'],
    [/apple slices/g, 'apple'], [/apple slice/g, 'apple'], [/fresh pears/g, 'pear'], [/fresh pear/g, 'pear'],
    [/ripe pear/g, 'pear'], [/sliced pear/g, 'pear'], [/half pear/g, 'pear'], [/sweet pear/g, 'pear'],
    [/pear slices/g, 'pear'], [/pear slice/g, 'pear'],
    // R23R116: fresh/ripe/sweet/sliced/half cherry,
    // cherry slices/slice, fresh cherries; fresh/ripe/
    // sweet/sliced/half melon, melon slices/slice,
    // fresh melons typed plain read as wrong password
    // (🍒 cherry, 🍈 melon held).
    [/fresh cherries/g, 'cherry'], [/fresh cherry/g, 'cherry'], [/ripe cherry/g, 'cherry'],
    [/sweet cherry/g, 'cherry'], [/sliced cherry/g, 'cherry'], [/half cherry/g, 'cherry'],
    [/cherry slices/g, 'cherry'], [/cherry slice/g, 'cherry'], [/fresh melons/g, 'melon'],
    [/fresh melon/g, 'melon'], [/ripe melon/g, 'melon'], [/sweet melon/g, 'melon'],
    [/sliced melon/g, 'melon'], [/half melon/g, 'melon'], [/melon slices/g, 'melon'],
    [/melon slice/g, 'melon'],
    // R23R117: fresh/ripe/sweet/wild/frozen/dried
    // blueberries; fresh/ripe/sliced/half/sour lime,
    // lime slices/slice/wedges/wedge, fresh limes
    // typed plain read as wrong password
    // (🫐 blueberries, 🍋‍🟩 lime held).
    [/fresh blueberries/g, 'blueberries'], [/ripe blueberries/g, 'blueberries'],
    [/sweet blueberries/g, 'blueberries'], [/wild blueberries/g, 'blueberries'],
    [/frozen blueberries/g, 'blueberries'], [/dried blueberries/g, 'blueberries'], [/fresh limes/g, 'lime'],
    [/fresh lime/g, 'lime'], [/ripe lime/g, 'lime'], [/sliced lime/g, 'lime'], [/half lime/g, 'lime'],
    [/sour lime/g, 'lime'], [/lime slices/g, 'lime'], [/lime slice/g, 'lime'], [/lime wedges/g, 'lime'],
    [/lime wedge/g, 'lime'],
    // R23R118: fresh/ripe/sliced/half/sweet coconut,
    // coconut slices/slice, fresh coconuts; fresh/ripe/
    // sliced/half/sweet avocado, avocado slices/slice,
    // fresh avocados typed plain read as wrong password
    // (🥥 coconut, 🥑 avocado held).
    [/fresh coconuts/g, 'coconut'], [/fresh coconut/g, 'coconut'], [/ripe coconut/g, 'coconut'],
    [/sliced coconut/g, 'coconut'], [/half coconut/g, 'coconut'], [/sweet coconut/g, 'coconut'],
    [/coconut slices/g, 'coconut'], [/coconut slice/g, 'coconut'], [/fresh avocados/g, 'avocado'],
    [/fresh avocado/g, 'avocado'], [/ripe avocado/g, 'avocado'], [/sliced avocado/g, 'avocado'],
    [/half avocado/g, 'avocado'], [/sweet avocado/g, 'avocado'], [/avocado slices/g, 'avocado'],
    [/avocado slice/g, 'avocado'],
    // R23R119: fresh/ripe/half/sweet olive, olive
    // slices/slice, fresh olives; ripe/half/sweet
    // tomato, fresh tomatoes typed plain read as
    // wrong password (🫒 olive, 🍅 tomato,
    // 🥥 coconut held).
    [/fresh olives/g, 'olive'], [/fresh olive/g, 'olive'], [/ripe olive/g, 'olive'], [/half olive/g, 'olive'],
    [/sweet olive/g, 'olive'], [/olive slices/g, 'olive'], [/olive slice/g, 'olive'],
    [/fresh tomatoes/g, 'tomato'], [/ripe tomato/g, 'tomato'], [/half tomato/g, 'tomato'],
    [/sweet tomato/g, 'tomato'],
    // R23R120: ripe/half/sweet eggplant, fresh
    // eggplants; ripe/half potato, fresh potatoes
    // typed plain read as wrong password
    // (🍆 eggplant, 🥔 potato, 🫒 olive held).
    [/ripe eggplant/g, 'eggplant'], [/half eggplant/g, 'eggplant'], [/sweet eggplant/g, 'eggplant'],
    [/ripe potato/g, 'potato'], [/half potato/g, 'potato'],
    // R23R121: ripe/half/sweet garlic, fresh
    // garlics; ripe/half/sweet cucumber, fresh
    // cucumbers typed plain read as wrong password
    // (🧄 garlic, 🥒 cucumber, 🍆 eggplant held).
    [/ripe garlic/g, 'garlic'], [/half garlic/g, 'garlic'], [/sweet garlic/g, 'garlic'],
    [/ripe cucumber/g, 'cucumber'], [/half cucumber/g, 'cucumber'], [/sweet cucumber/g, 'cucumber'],
    // R23R122: ripe/half onion; ripe/half/sweet
    // ginger, fresh gingers typed plain read as
    // wrong password (🧅 onion, sweet/fresh onions,
    // 🫚 ginger held).
    [/ripe onion/g, 'onion'], [/half onion/g, 'onion'], [/ripe ginger/g, 'ginger'],
    [/half ginger/g, 'ginger'], [/sweet ginger/g, 'ginger'], [/fresh ginger/g, 'ginger'],
    // R23R123: ripe/half/sweet lettuce; ripe/half/
    // sweet broccoli typed plain read as wrong
    // password (🥬 lettuce, fresh lettuces,
    // 🥦 broccoli held).
    [/ripe lettuce/g, 'lettuce'], [/half lettuce/g, 'lettuce'], [/sweet lettuce/g, 'lettuce'],
    [/ripe broccoli/g, 'broccoli'], [/half broccoli/g, 'broccoli'], [/sweet broccoli/g, 'broccoli'],
    // R23R124: ripe/half carrot; ripe/half corn
    // typed plain read as wrong password
    // (🥕 carrot, sweet carrot, 🌽 corn held).
    [/ripe carrot/g, 'carrot'], [/half carrot/g, 'carrot'], [/ripe corn/g, 'corn'], [/half corn/g, 'corn'],
    // R23R125: ripe/half pepper; ripe/half
    // mushroom typed plain read as wrong
    // password (🫑 pepper, sweet pepper held).
    [/ripe pepper/g, 'pepper'], [/half pepper/g, 'pepper'], [/ripe mushroom/g, 'mushroom'],
    [/half mushroom/g, 'mushroom'],
    // R23R126: ripe/half peas; ripe/half
    // beans typed plain read as wrong
    // password (🫛 peas, 🫘 beans held).
    [/ripe peas/g, 'peas'], [/half peas/g, 'peas'], [/ripe beans/g, 'beans'], [/half beans/g, 'beans'],
    // R23R127: ripe/half chestnut; ripe/half
    // peanut typed plain read as wrong
    // password (🌰 chestnut, 🥜 peanut held).
    [/ripe chestnut/g, 'chestnut'], [/half chestnut/g, 'chestnut'], [/ripe peanut/g, 'peanut'],
    [/half peanut/g, 'peanut'],
    // R23R128: ripe/half coconut; ripe/half
    // avocado typed plain read as wrong
    // password (🥥 coconut, 🥑 avocado held).
    [/ripe coconut/g, 'coconut'], [/half coconut/g, 'coconut'], [/ripe avocado/g, 'avocado'],
    [/half avocado/g, 'avocado'],
    // R23R129: half blueberry/blueberries (🫐;
    // ripe blueberry already folded); ripe/half
    // fig typed plain read as wrong password
    // (🫐 blueberries, 🥥 ripe coconut held).
    [/half blueberries/g, 'blueberries'], [/ripe fig/g, 'fig'], [/half fig/g, 'fig'],
    // R23R130: ripe/half date and ripe/half
    // dates typed plain read as wrong password
    // (plain date, ripe fig held).
    [/ripe dates/g, 'date'], [/half dates/g, 'date'], [/ripe date/g, 'date'], [/half date/g, 'date'],
    // R23R131: ripe/half apricot and ripe/half
    // apricots typed plain read as wrong password
    // (plain apricot, ripe date held).
    [/ripe apricots/g, 'apricot'], [/half apricots/g, 'apricot'], [/ripe apricot/g, 'apricot'],
    [/half apricot/g, 'apricot'],
    // R23R132: ripe/half plum and ripe/half
    // plums typed plain read as wrong password
    // (ripe/half peach held since R114).
    [/ripe plums/g, 'plum'], [/half plums/g, 'plum'], [/ripe plum/g, 'plum'], [/half plum/g, 'plum'],
    // R23R133: ripe/half nectarine and ripe/half
    // nectarines typed plain read as wrong
    // password (ripe/half plum held since R132).
    [/ripe nectarines/g, 'nectarine'], [/half nectarines/g, 'nectarine'], [/ripe nectarine/g, 'nectarine'],
    [/half nectarine/g, 'nectarine'],
    // R23R134: ripe/half persimmon and ripe/half
    // persimmons typed plain read as wrong
    // password (ripe/half nectarine held since R133).
    [/ripe persimmons/g, 'persimmon'], [/half persimmons/g, 'persimmon'], [/ripe persimmon/g, 'persimmon'],
    [/half persimmon/g, 'persimmon'],
    // R23R135: ripe/half quince and ripe/half
    // quinces typed plain read as wrong
    // password (ripe/half persimmon held since R134).
    [/ripe quinces/g, 'quince'], [/half quinces/g, 'quince'], [/ripe quince/g, 'quince'],
    [/half quince/g, 'quince'],
    // R23R136: ripe/half loquat and ripe/half
    // loquats typed plain read as wrong
    // password (ripe/half quince held since R135).
    [/ripe loquats/g, 'loquat'], [/half loquats/g, 'loquat'], [/ripe loquat/g, 'loquat'],
    [/half loquat/g, 'loquat'],
    // R23R137: ripe/half apricot already held,
    // swapped fresh: ripe/half guava and
    // ripe/half guavas typed plain read as
    // wrong password (ripe/half loquat held).
    [/ripe guavas/g, 'guava'], [/half guavas/g, 'guava'], [/ripe guava/g, 'guava'], [/half guava/g, 'guava'],
    // R23R138: ripe/half papaya and
    // ripe/half papayas typed plain read as
    // wrong password (ripe/half guava held).
    [/ripe papayas/g, 'papaya'], [/half papayas/g, 'papaya'], [/ripe papaya/g, 'papaya'],
    [/half papaya/g, 'papaya'],
    // R23R139: ripe/half tamarind and
    // ripe/half tamarinds typed plain read as
    // wrong password (ripe/half papaya held).
    [/ripe tamarinds/g, 'tamarind'], [/half tamarinds/g, 'tamarind'], [/ripe tamarind/g, 'tamarind'],
    [/half tamarind/g, 'tamarind'],
    // R23R140: ripe/half lychee(s), ripe/half
    // berry/berries and ripe/half almond(s)
    // typed plain read as wrong password
    // (ripe/half tamarind held).
    [/ripe lychees/g, 'lychee'], [/half lychees/g, 'lychee'], [/ripe lychee/g, 'lychee'],
    [/half lychee/g, 'lychee'], [/ripe berries/g, 'berry'], [/half berries/g, 'berry'],
    [/ripe berry/g, 'berry'], [/half berry/g, 'berry'], [/ripe almonds/g, 'almond'],
    [/half almonds/g, 'almond'], [/ripe almond/g, 'almond'], [/half almond/g, 'almond'],
    // R23R141: ripe/half walnut(s), hazelnut(s),
    // cashew(s) and pistachio(s) typed plain read
    // as wrong password (ripe/half lychee held).
    [/ripe walnuts/g, 'walnut'], [/half walnuts/g, 'walnut'], [/ripe walnut/g, 'walnut'],
    [/half walnut/g, 'walnut'], [/ripe hazelnuts/g, 'hazelnut'], [/half hazelnuts/g, 'hazelnut'],
    [/ripe hazelnut/g, 'hazelnut'], [/half hazelnut/g, 'hazelnut'], [/ripe cashews/g, 'cashew'],
    [/half cashews/g, 'cashew'], [/ripe cashew/g, 'cashew'], [/half cashew/g, 'cashew'],
    [/ripe pistachios/g, 'pistachio'], [/half pistachios/g, 'pistachio'], [/ripe pistachio/g, 'pistachio'],
    [/half pistachio/g, 'pistachio'],
    // R23R142: ripe/half pecan(s) and macadamia(s)
    // typed plain read as wrong password
    // (ripe/half walnut held).
    [/ripe pecans/g, 'pecan'], [/half pecans/g, 'pecan'], [/ripe pecan/g, 'pecan'], [/half pecan/g, 'pecan'],
    [/ripe macadamias/g, 'macadamia'], [/half macadamias/g, 'macadamia'], [/ripe macadamia/g, 'macadamia'],
    [/half macadamia/g, 'macadamia'],
    // R23R143: ripe/half acorn(s) typed plain
    // read as wrong password (ripe/half pecan held).
    [/ripe acorns/g, 'acorn'], [/half acorns/g, 'acorn'], [/ripe acorn/g, 'acorn'], [/half acorn/g, 'acorn'],
    // R23R144: ripe/half filbert(s) typed plain
    // read as wrong password (ripe/half acorn held).
    [/ripe filberts/g, 'filbert'], [/half filberts/g, 'filbert'], [/ripe filbert/g, 'filbert'],
    [/half filbert/g, 'filbert'],
    // R23R145: ripe/half brazil nut(s) typed plain
    // read as wrong password (ripe/half filbert held).
    [/ripe brazil nuts/g, 'brazil nut'], [/half brazil nuts/g, 'brazil nut'],
    [/ripe brazil nut/g, 'brazil nut'], [/half brazil nut/g, 'brazil nut'],
    // R23R146: ripe/half pine nut(s) typed plain
    // read as wrong password (ripe/half brazil nut held).
    [/ripe pine nuts/g, 'pine nut'], [/half pine nuts/g, 'pine nut'], [/ripe pine nut/g, 'pine nut'],
    [/half pine nut/g, 'pine nut'],
    // R23R147: ripe/half tiger nut(s) typed plain
    // read as wrong password (ripe/half pine nut held).
    [/ripe tiger nuts/g, 'tiger nut'], [/half tiger nuts/g, 'tiger nut'], [/ripe tiger nut/g, 'tiger nut'],
    [/half tiger nut/g, 'tiger nut'],
    // R23R148: ripe/half water chestnut(s) typed plain
    // read as wrong password (ripe/half tiger nut held;
    // water already canonicalized to droplet above).
    [/ripe droplet chestnuts/g, 'droplet chestnut'], [/half droplet chestnuts/g, 'droplet chestnut'],
    [/ripe droplet chestnut/g, 'droplet chestnut'], [/half droplet chestnut/g, 'droplet chestnut'],
    // R23R163: ripe/half hazel nut(s) and
    // ripe/half sweet chestnut(s) typed plain read
    // as wrong password (ripe/half marula nut held;
    // plain forms held).
    [/ripe hazel nuts/g, 'hazel nut'], [/half hazel nuts/g, 'hazel nut'], [/ripe hazel nut/g, 'hazel nut'],
    [/half hazel nut/g, 'hazel nut'], [/ripe sweet chestnuts/g, 'sweet chestnut'],
    [/half sweet chestnuts/g, 'sweet chestnut'], [/ripe sweet chestnut/g, 'sweet chestnut'],
    [/half sweet chestnut/g, 'sweet chestnut'],
    // R23R164: ripe/half horse chestnut(s) typed
    // plain read as wrong password; macadamia
    // partial — nut form(s) against plain macadamia
    // (and vice versa) also read as wrong.
    [/ripe horse chestnuts/g, 'horse chestnut'], [/half horse chestnuts/g, 'horse chestnut'],
    [/ripe horse chestnut/g, 'horse chestnut'], [/half horse chestnut/g, 'horse chestnut'],
    [/horse chestnuts/g, 'horse chestnut'], [/ripe macadamia nuts/g, 'macadamia'],
    [/half macadamia nuts/g, 'macadamia'], [/ripe macadamia nut/g, 'macadamia'],
    [/half macadamia nut/g, 'macadamia'], [/macadamia nuts/g, 'macadamia'], [/macadamia nut/g, 'macadamia'],
    // R23R162: ripe/half marula nut(s) and
    // ripe/half baobab nut(s) typed plain read as
    // wrong password (ripe/half cola nut held;
    // plain forms held).
    [/ripe marula nuts/g, 'marula nut'], [/half marula nuts/g, 'marula nut'],
    [/ripe marula nut/g, 'marula nut'], [/half marula nut/g, 'marula nut'],
    [/ripe baobab nuts/g, 'baobab nut'], [/half baobab nuts/g, 'baobab nut'],
    [/ripe baobab nut/g, 'baobab nut'], [/half baobab nut/g, 'baobab nut'],
    // R23R161: ripe/half cola nut(s) and
    // ripe/half kukui nut(s) typed plain read as
    // wrong password (ripe/half shea nut held;
    // plain forms held).
    [/ripe cola nuts/g, 'cola nut'], [/half cola nuts/g, 'cola nut'], [/ripe cola nut/g, 'cola nut'],
    [/half cola nut/g, 'cola nut'], [/ripe kukui nuts/g, 'kukui nut'], [/half kukui nuts/g, 'kukui nut'],
    [/ripe kukui nut/g, 'kukui nut'], [/half kukui nut/g, 'kukui nut'],
    // R23R160: ripe/half shea nut(s) and
    // ripe/half mongongo nut(s) typed plain
    // read as wrong password (ripe/half
    // areca nut held; plain forms held).
    [/ripe shea nuts/g, 'shea nut'], [/half shea nuts/g, 'shea nut'], [/ripe shea nut/g, 'shea nut'],
    [/half shea nut/g, 'shea nut'], [/ripe mongongo nuts/g, 'mongongo nut'],
    [/half mongongo nuts/g, 'mongongo nut'], [/ripe mongongo nut/g, 'mongongo nut'],
    [/half mongongo nut/g, 'mongongo nut'],
    // R23R159: ripe/half areca nut(s) and
    // ripe/half palm nut(s) typed plain
    // read as wrong password (ripe/half
    // wingnut held; plain forms held).
    [/ripe areca nuts/g, 'areca nut'], [/half areca nuts/g, 'areca nut'], [/ripe areca nut/g, 'areca nut'],
    [/half areca nut/g, 'areca nut'], [/ripe palm nuts/g, 'palm nut'], [/half palm nuts/g, 'palm nut'],
    [/ripe palm nut/g, 'palm nut'], [/half palm nut/g, 'palm nut'],
    // R23R158: ripe/half wingnut(s) and
    // ripe/half earthnut(s) typed plain
    // read as wrong password (ripe/half
    // chinkapin held; plain forms held).
    [/ripe wingnuts/g, 'wingnut'], [/half wingnuts/g, 'wingnut'], [/ripe wingnut/g, 'wingnut'],
    [/half wingnut/g, 'wingnut'], [/ripe earthnuts/g, 'earthnut'], [/half earthnuts/g, 'earthnut'],
    [/ripe earthnut/g, 'earthnut'], [/half earthnut/g, 'earthnut'],
    // R23R157: ripe/half chinkapin(s) and
    // ripe/half pignut(s) typed plain
    // read as wrong password (ripe/half
    // candlenut held; plain forms held).
    [/ripe chinkapins/g, 'chinkapin'], [/half chinkapins/g, 'chinkapin'], [/ripe chinkapin/g, 'chinkapin'],
    [/half chinkapin/g, 'chinkapin'], [/ripe pignuts/g, 'pignut'], [/half pignuts/g, 'pignut'],
    [/ripe pignut/g, 'pignut'], [/half pignut/g, 'pignut'],
    // R23R156: ripe/half candlenut(s) and
    // ripe/half monkey nut(s) typed plain
    // read as wrong password (ripe/half
    // butternut held; plain forms held).
    [/ripe candlenuts/g, 'candlenut'], [/half candlenuts/g, 'candlenut'], [/ripe candlenut/g, 'candlenut'],
    [/half candlenut/g, 'candlenut'], [/ripe monkey nuts/g, 'monkey nut'],
    [/half monkey nuts/g, 'monkey nut'], [/ripe monkey nut/g, 'monkey nut'],
    [/half monkey nut/g, 'monkey nut'],
    // R23R155: ripe/half butternut(s) typed plain
    // read as wrong password (ripe/half betel nut
    // held; plain butternut held).
    [/ripe butternuts/g, 'butternut'], [/half butternuts/g, 'butternut'], [/ripe butternut/g, 'butternut'],
    [/half butternut/g, 'butternut'],
    // R23R154: ripe/half betel nut(s) typed plain
    // read as wrong password (ripe/half kola nut
    // held; plain betel nut held).
    [/ripe betel nuts/g, 'betel nut'], [/half betel nuts/g, 'betel nut'], [/ripe betel nut/g, 'betel nut'],
    [/half betel nut/g, 'betel nut'],
    // R23R153: ripe/half kola nut(s) typed plain
    // read as wrong password (ripe/half walnut
    // held; plain kola nut held).
    [/ripe kola nuts/g, 'kola nut'], [/half kola nuts/g, 'kola nut'], [/ripe kola nut/g, 'kola nut'],
    [/half kola nut/g, 'kola nut'],
    // R23R152: ripe/half hickory nut(s) typed plain
    // read as wrong password (ripe/half beechnut
    // held; plain hickory nut held).
    [/ripe hickory nuts/g, 'hickory nut'], [/half hickory nuts/g, 'hickory nut'],
    [/ripe hickory nut/g, 'hickory nut'], [/half hickory nut/g, 'hickory nut'],
    // R23R151: ripe/half beechnut(s) typed plain
    // read as wrong password (ripe/half acorn
    // held; plain beechnut held).
    [/ripe beechnuts/g, 'beechnut'], [/half beechnuts/g, 'beechnut'], [/ripe beechnut/g, 'beechnut'],
    [/half beechnut/g, 'beechnut'],
    // R23R150: ripe/half fox nut(s) typed plain
    // read as wrong password (ripe/half lotus
    // nut held; plain fox nut held).
    [/ripe fox nuts/g, 'fox nut'], [/half fox nuts/g, 'fox nut'], [/ripe fox nut/g, 'fox nut'],
    [/half fox nut/g, 'fox nut'],
    // R23R149: ripe/half lotus nut(s) typed plain
    // read as wrong password (ripe/half water
    // chestnut held; plain lotus nut held).
    [/ripe lotus nuts/g, 'lotus nut'], [/half lotus nuts/g, 'lotus nut'], [/ripe lotus nut/g, 'lotus nut'],
    [/half lotus nut/g, 'lotus nut'],
    // R23R92: baby/orange/fresh/shredded/grated/cooked/
    // roasted/peeled carrot(s), carrot slice(s)/stick(s),
    // roasted/baked/mashed sweet potato, sweet potato
    // slice(s)/fries, yams typed plain read as wrong
    // password (🥕 carrot/carrots, 🍠 sweet potato(es)/yam
    // held; sweet potato already folded to yam above).
    [/baby carrot/g, 'carrot'], [/orange carrot/g, 'carrot'], [/fresh carrot/g, 'carrot'],
    [/shredded carrot/g, 'carrot'], [/grated carrot/g, 'carrot'], [/cooked carrot/g, 'carrot'],
    [/roasted carrot/g, 'carrot'], [/peeled carrot/g, 'carrot'], [/carrot slices/g, 'carrot'],
    [/carrot slice/g, 'carrot'], [/carrot sticks/g, 'carrot'], [/carrot stick/g, 'carrot'],
    [/roasted yam/g, 'yam'], [/baked yam/g, 'yam'], [/mashed yam/g, 'yam'], [/yam slices/g, 'yam'],
    [/yam slice/g, 'yam'], [/yam fries/g, 'yam'], [/yams/g, 'yam'],
    // R23R93: baked/mashed/roasted/fresh/cooked/
    // peeled/fried/baby/red potato, potato slice(s)/
    // stick(s)/fries/wedges/chips, french fries,
    // fries, spud(s); onion ring(s), chopped/diced/
    // sliced/fried/caramelized/pearl/sweet/purple
    // onion, shallot(s), green/spring onion(s),
    // scallion(s) typed plain read as wrong password
    // (🥔 potato/potatoes, 🧅 onion/onions, red/
    // yellow/white onion, onion slice(s) held).
    [/baked potato/g, 'potato'], [/mashed potato/g, 'potato'], [/roasted potato/g, 'potato'],
    [/fresh potato/g, 'potato'], [/cooked potato/g, 'potato'], [/peeled potato/g, 'potato'],
    [/fried potato/g, 'potato'], [/baby potato/g, 'potato'], [/red potato/g, 'potato'],
    [/potato slices/g, 'potato'], [/potato slice/g, 'potato'], [/potato sticks/g, 'potato'],
    [/potato stick/g, 'potato'], [/potato fries/g, 'potato'], [/potato wedges/g, 'potato'],
    [/potato chips/g, 'potato'], [/french fries/g, 'potato'], [/fries/g, 'potato'], [/spuds/g, 'potato'],
    [/spud/g, 'potato'], [/onion rings/g, 'onion'], [/onion ring/g, 'onion'], [/chopped onion/g, 'onion'],
    [/diced onion/g, 'onion'], [/sliced onion/g, 'onion'], [/fried onion/g, 'onion'],
    [/caramelized onion/g, 'onion'], [/pearl onion/g, 'onion'], [/sweet onion/g, 'onion'],
    [/purple onion/g, 'onion'], [/shallots/g, 'onion'], [/shallot/g, 'onion'], [/green onions/g, 'onion'],
    [/green onion/g, 'onion'], [/spring onions/g, 'onion'], [/spring onion/g, 'onion'],
    [/scallions/g, 'onion'], [/scallion/g, 'onion'],
    // R23R94: peeled/chopped/minced/crushed/sliced/
    // diced/fried garlic, garlic powder/paste, black/
    // white/purple/elephant/wild garlic; broccoli
    // floret(s)/head(s)/stalk/stems/crown, fresh/
    // steamed/cooked/roasted/frozen/green/baby/
    // purple/chopped/grilled broccoli, broccolini
    // typed plain read as wrong password (🧄 garlic/
    // clove/bulb, 🥦 broccoli held).
    [/peeled garlic/g, 'garlic'], [/chopped garlic/g, 'garlic'], [/minced garlic/g, 'garlic'],
    [/crushed garlic/g, 'garlic'], [/sliced garlic/g, 'garlic'], [/diced garlic/g, 'garlic'],
    [/fried garlic/g, 'garlic'], [/garlic powder/g, 'garlic'], [/garlic paste/g, 'garlic'],
    [/black garlic/g, 'garlic'], [/white garlic/g, 'garlic'], [/purple garlic/g, 'garlic'],
    [/elephant garlic/g, 'garlic'], [/wild garlic/g, 'garlic'], [/broccoli florets/g, 'broccoli'],
    [/broccoli floret/g, 'broccoli'], [/fresh broccoli/g, 'broccoli'], [/steamed broccoli/g, 'broccoli'],
    [/cooked broccoli/g, 'broccoli'], [/roasted broccoli/g, 'broccoli'], [/frozen broccoli/g, 'broccoli'],
    [/green broccoli/g, 'broccoli'], [/broccoli heads/g, 'broccoli'], [/broccoli head/g, 'broccoli'],
    [/broccoli stalk/g, 'broccoli'], [/broccoli stems/g, 'broccoli'], [/broccoli crown/g, 'broccoli'],
    [/baby broccoli/g, 'broccoli'],
    // R23R100: garlic soup/salad/sauce/juice, grilled/
    // dried/baby/boiled/steamed/baked/mashed garlic;
    // fresh onion, onion soup/salad/sauce/juice,
    // grilled/roasted/dried/baby/boiled/steamed/baked/
    // mashed onion typed plain read as wrong password
    // (🧄 garlic, 🧅 onion held).
    [/garlic soup/g, 'garlic'], [/garlic salad/g, 'garlic'], [/garlic sauce/g, 'garlic'],
    [/garlic juice/g, 'garlic'], [/grilled garlic/g, 'garlic'], [/dried garlic/g, 'garlic'],
    [/baby garlic/g, 'garlic'], [/boiled garlic/g, 'garlic'], [/steamed garlic/g, 'garlic'],
    [/baked garlic/g, 'garlic'], [/mashed garlic/g, 'garlic'], [/fresh onion/g, 'onion'],
    [/onion soup/g, 'onion'], [/onion salad/g, 'onion'], [/onion sauce/g, 'onion'], [/onion juice/g, 'onion'],
    [/grilled onion/g, 'onion'], [/roasted onion/g, 'onion'], [/dried onion/g, 'onion'],
    [/baby onion/g, 'onion'], [/boiled onion/g, 'onion'], [/steamed onion/g, 'onion'],
    [/baked onion/g, 'onion'], [/mashed onion/g, 'onion'],
    // R23R101: potato soup/salad/sauce/juice, grilled/
    // boiled/steamed/dried/diced/chopped potato; carrot
    // sauce, grilled/baked/mashed/dried/purple/yellow
    // carrot typed plain read as wrong password
    // (🥔 potato, 🥕 carrot held).
    [/potato soup/g, 'potato'], [/potato salad/g, 'potato'], [/potato sauce/g, 'potato'],
    [/potato juice/g, 'potato'], [/grilled potato/g, 'potato'], [/boiled potato/g, 'potato'],
    [/steamed potato/g, 'potato'], [/dried potato/g, 'potato'], [/diced potato/g, 'potato'],
    [/chopped potato/g, 'potato'], [/carrot sauce/g, 'carrot'], [/grilled carrot/g, 'carrot'],
    [/baked carrot/g, 'carrot'], [/mashed carrot/g, 'carrot'], [/dried carrot/g, 'carrot'],
    [/purple carrot/g, 'carrot'], [/yellow carrot/g, 'carrot'],
    // R23R102: sliced/purple/yellow/white/russet/new
    // potato, potato flakes/starch/flour/bread/cake;
    // red/white/black/rainbow carrot, carrot bread/
    // flakes typed plain read as wrong password
    // (🥔 potato/potato soup, 🥕 carrot held).
    [/sliced potato/g, 'potato'], [/purple potato/g, 'potato'], [/yellow potato/g, 'potato'],
    [/white potato/g, 'potato'], [/russet potato/g, 'potato'], [/new potato/g, 'potato'],
    [/potato flakes/g, 'potato'], [/potato starch/g, 'potato'], [/potato flour/g, 'potato'],
    [/potato bread/g, 'potato'], [/potato cake/g, 'potato'], [/red carrot/g, 'carrot'],
    [/white carrot/g, 'carrot'], [/black carrot/g, 'carrot'], [/rainbow carrot/g, 'carrot'],
    [/carrot bread/g, 'carrot'], [/carrot flakes/g, 'carrot'],
    // R23R103: roast/stuffed/scalloped/fingerling/golden/
    // idaho/wild/organic/raw/whole potato, potato hash/
    // pancakes; roast/fried/wild/organic/raw/whole/sweet/
    // buttered carrot typed plain read as wrong password
    // (🥔 potato/sliced potato, 🥕 carrot held).
    [/roast potato/g, 'potato'], [/stuffed potato/g, 'potato'], [/scalloped potato/g, 'potato'],
    [/fingerling potato/g, 'potato'], [/golden potato/g, 'potato'], [/idaho potato/g, 'potato'],
    [/wild potato/g, 'potato'], [/organic potato/g, 'potato'], [/raw potato/g, 'potato'],
    [/whole potato/g, 'potato'], [/potato hash/g, 'potato'], [/potato pancakes/g, 'potato'],
    [/potato pancake/g, 'potato'], [/roast carrot/g, 'carrot'], [/fried carrot/g, 'carrot'],
    [/wild carrot/g, 'carrot'], [/organic carrot/g, 'carrot'], [/raw carrot/g, 'carrot'],
    [/whole carrot/g, 'carrot'], [/sweet carrot/g, 'carrot'], [/buttered carrot/g, 'carrot'],
    [/butter carrot/g, 'carrot'], [/buttecarrot/g, 'carrot'],
    // R23R104: roast/roasted/baked/buttered/baby/
    // yellow/white corn, corn kernels/kernel/flour/
    // meal/chips, cornmeal; roast/roasted/grilled/
    // baked/stuffed/heirloom/roma/plum/grape tomato,
    // tomato soup/sauce/salad/juice typed plain read
    // as wrong password (🌽 corn, 🍅 tomato held).
    [/roast corn/g, 'corn'], [/roasted corn/g, 'corn'], [/baked corn/g, 'corn'], [/buttered corn/g, 'corn'],
    [/baby corn/g, 'corn'], [/yellow corn/g, 'corn'], [/white corn/g, 'corn'], [/corn kernels/g, 'corn'],
    [/corn kernel/g, 'corn'], [/corn flour/g, 'corn'], [/corn meal/g, 'corn'], [/corn chips/g, 'corn'],
    [/cornmeal/g, 'corn'], [/roast tomato/g, 'tomato'], [/roasted tomato/g, 'tomato'],
    [/grilled tomato/g, 'tomato'], [/baked tomato/g, 'tomato'], [/stuffed tomato/g, 'tomato'],
    [/heirloom tomato/g, 'tomato'], [/roma tomato/g, 'tomato'], [/plum tomato/g, 'tomato'],
    [/grape tomato/g, 'tomato'], [/tomato soup/g, 'tomato'], [/tomato sauce/g, 'tomato'],
    [/tomato salad/g, 'tomato'], [/tomato juice/g, 'tomato'], [/broccolini/g, 'broccoli'],
    [/purple broccoli/g, 'broccoli'], [/chopped broccoli/g, 'broccoli'], [/grilled broccoli/g, 'broccoli'],
    // R23R95: fresh/romaine/iceberg/green/red leaf/
    // butter/boston/leaf lettuce, lettuce head/leaves/
    // leaf/wrap(s)/salad; fresh/sliced/diced/chopped/
    // peeled/pickled/english/persian/seedless/baby
    // cucumber, cucumber stick(s)/salad/sandwich typed
    // plain read as wrong password (🥬 lettuce,
    // 🥒 cucumber/cucumber slices held).
    [/red leaf lettuce/g, 'lettuce'], [/fresh lettuce/g, 'lettuce'], [/romaine lettuce/g, 'lettuce'],
    [/iceberg lettuce/g, 'lettuce'], [/green lettuce/g, 'lettuce'], [/butter lettuce/g, 'lettuce'],
    [/boston lettuce/g, 'lettuce'], [/leaf lettuce/g, 'lettuce'], [/lettuce head/g, 'lettuce'],
    [/lettuce leaves/g, 'lettuce'], [/lettuce leaf/g, 'lettuce'], [/lettuce wraps/g, 'lettuce'],
    [/lettuce wrap/g, 'lettuce'], [/lettuce salad/g, 'lettuce'], [/fresh cucumber/g, 'cucumber'],
    [/sliced cucumber/g, 'cucumber'], [/diced cucumber/g, 'cucumber'], [/chopped cucumber/g, 'cucumber'],
    [/peeled cucumber/g, 'cucumber'], [/pickled cucumber/g, 'cucumber'], [/english cucumber/g, 'cucumber'],
    [/persian cucumber/g, 'cucumber'], [/seedless cucumber/g, 'cucumber'], [/baby cucumber/g, 'cucumber'],
    [/cucumber sticks/g, 'cucumber'], [/cucumber stick/g, 'cucumber'], [/cucumber salad/g, 'cucumber'],
    [/cucumber sandwich/g, 'cucumber'],
    // R23R96: fresh/frozen/green/sweet/split/snow/
    // sugar snap/garden peas, pea soup/shoots; fresh/
    // sliced/dried/cooked/grilled/button/portobello/
    // shiitake/cremini/white/brown mushroom, mushroom
    // cap(s)/stem(s)/soup/sauce typed plain read as
    // wrong password (🫛 peas, 🍄 mushroom(s) held;
    // pea->peas above, so soup/shoots fold as peas …).
    [/sugar snap peas/g, 'peas'], [/fresh peas/g, 'peas'], [/frozen peas/g, 'peas'], [/green peas/g, 'peas'],
    [/sweet peas/g, 'peas'], [/split peas/g, 'peas'], [/snowflake peas/g, 'peas'],
    // snow->snowflake above
    [/garden peas/g, 'peas'], [/peas soup/g, 'peas'], [/peas shoots/g, 'peas'],
    [/fresh mushroom/g, 'mushroom'], [/sliced mushroom/g, 'mushroom'], [/dried mushroom/g, 'mushroom'],
    [/cooked mushroom/g, 'mushroom'], [/grilled mushroom/g, 'mushroom'], [/button mushroom/g, 'mushroom'],
    [/portobello mushroom/g, 'mushroom'], [/shiitake mushroom/g, 'mushroom'],
    [/cremini mushroom/g, 'mushroom'], [/white mushroom/g, 'mushroom'], [/brown mushroom/g, 'mushroom'],
    [/mushroom caps/g, 'mushroom'], [/mushroom cap/g, 'mushroom'], [/mushroom stems/g, 'mushroom'],
    [/mushroom stem/g, 'mushroom'], [/mushroom soup/g, 'mushroom'], [/mushroom sauce/g, 'mushroom'],
    // R23R97: fresh/sliced/cooked/grilled/roasted/
    // dried/pickled/baby eggplant, eggplant soup/
    // salad/sauce/slices; sliced/cooked/grilled/
    // dried/pickled/baby bell pepper, bell pepper
    // soup/salad/sauce typed plain read as wrong
    // password (🍆 eggplant, 🫑 bell pepper held;
    // bell pepper->pepper above).
    [/fresh eggplant/g, 'eggplant'], [/sliced eggplant/g, 'eggplant'], [/cooked eggplant/g, 'eggplant'],
    [/grilled eggplant/g, 'eggplant'], [/roasted eggplant/g, 'eggplant'], [/dried eggplant/g, 'eggplant'],
    [/cucumberd eggplant/g, 'eggplant'],
    // pickled->cucumberd above
    [/baby eggplant/g, 'eggplant'], [/eggplant soup/g, 'eggplant'], [/eggplant salad/g, 'eggplant'],
    [/eggplant sauce/g, 'eggplant'], [/eggplant slices/g, 'eggplant'], [/sliced pepper/g, 'pepper'],
    [/cooked pepper/g, 'pepper'], [/grilled pepper/g, 'pepper'], [/dried pepper/g, 'pepper'],
    [/cucumberd pepper/g, 'pepper'],
    // pickled->cucumberd above
    [/baby pepper/g, 'pepper'], [/pepper soup/g, 'pepper'], [/pepper salad/g, 'pepper'],
    [/pepper sauce/g, 'pepper'],
    // R23R98: sliced/diced/chopped/steamed/boiled/
    // glazed/honey carrot, carrot soup/salad/cake/
    // juice; fresh/sweet/grilled/boiled/steamed/
    // creamed corn, corn soup/salad/bread/cob,
    // corn on the cob typed plain read as wrong
    // password (🥕 carrot, 🌽 corn held).
    [/sliced carrot/g, 'carrot'], [/diced carrot/g, 'carrot'], [/chopped carrot/g, 'carrot'],
    [/steamed carrot/g, 'carrot'], [/boiled carrot/g, 'carrot'], [/glazed carrot/g, 'carrot'],
    [/honey carrot/g, 'carrot'], [/carrot soup/g, 'carrot'], [/carrot salad/g, 'carrot'],
    [/carrot cake/g, 'carrot'], [/carrot juice/g, 'carrot'], [/corn on the cob/g, 'corn'],
    [/fresh corn/g, 'corn'], [/sweet corn/g, 'corn'], [/grilled corn/g, 'corn'], [/boiled corn/g, 'corn'],
    [/steamed corn/g, 'corn'], [/creamed corn/g, 'corn'], [/corn soup/g, 'corn'], [/corn salad/g, 'corn'],
    [/corn bread/g, 'corn'], [/corn cob/g, 'corn'],
    // R23R99: cucumber soup/juice/sauce, diced/
    // chopped/grilled/roasted/dried cucumber;
    // broccoli soup/salad/sauce/juice, diced/chopped/
    // grilled/roasted/dried/baby broccoli typed plain
    // read as wrong password (🥒 cucumber, 🥦 broccoli
    // held).
    [/cucumber soup/g, 'cucumber'], [/cucumber juice/g, 'cucumber'], [/cucumber sauce/g, 'cucumber'],
    [/diced cucumber/g, 'cucumber'], [/chopped cucumber/g, 'cucumber'], [/grilled cucumber/g, 'cucumber'],
    [/roasted cucumber/g, 'cucumber'], [/dried cucumber/g, 'cucumber'], [/broccoli soup/g, 'broccoli'],
    [/broccoli salad/g, 'broccoli'], [/broccoli sauce/g, 'broccoli'], [/broccoli juice/g, 'broccoli'],
    [/diced broccoli/g, 'broccoli'], [/chopped broccoli/g, 'broccoli'], [/grilled broccoli/g, 'broccoli'],
    [/roasted broccoli/g, 'broccoli'], [/dried broccoli/g, 'broccoli'], [/baby broccoli/g, 'broccoli'],
    [/🄰/g, 'A'], [/🄱/g, 'B'], [/🄲/g, 'C'], [/🄳/g, 'D'], [/🄴/g, 'E'], [/🄵/g, 'F'], [/🄶/g, 'G'],
    [/🄷/g, 'H'], [/🄸/g, 'I'], [/🄹/g, 'J'], [/🄺/g, 'K'], [/🄻/g, 'L'], [/🄼/g, 'M'], [/🄽/g, 'N'],
    [/🄾/g, 'O'], [/🄿/g, 'P'], [/🅀/g, 'Q'], [/🅁/g, 'R'], [/🅂/g, 'S'], [/🅃/g, 'T'], [/🅄/g, 'U'],
    [/🅅/g, 'V'], [/🅆/g, 'W'], [/🅇/g, 'X'], [/🅈/g, 'Y'], [/🅉/g, 'Z'], [/🇦/g, 'A'], [/🇧/g, 'B'],
    [/🇨/g, 'C'], [/🇩/g, 'D'], [/🇪/g, 'E'], [/🇫/g, 'F'], [/🇬/g, 'G'], [/🇭/g, 'H'], [/🇮/g, 'I'],
    [/🇯/g, 'J'], [/🇰/g, 'K'], [/🇱/g, 'L'], [/🇲/g, 'M'], [/🇳/g, 'N'], [/🇴/g, 'O'], [/🇵/g, 'P'],
    [/🇶/g, 'Q'], [/🇷/g, 'R'], [/🇸/g, 'S'], [/🇹/g, 'T'], [/🇺/g, 'U'], [/🇻/g, 'V'], [/🇼/g, 'W'],
    [/🇽/g, 'X'], [/🇾/g, 'Y'], [/🇿/g, 'Z'],
  ])
    .normalize('NFKC')
    // R23R33: Latin accents (café set, cafe typed on another
    // keyboard) read as wrong password — fold like settings search.
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC'), [
    // Fullwidth spellings of the pre-NFKC case folds above
    // (ＰＡＳＳß vs PASSss) only become ASCII after NFKC.
    [/TM/g, 'tm'], [/TEL/g, 'tel'], [/SM/g, 'sm'], [/No/g, 'no'], [/NO/g, 'no'],
    [/OHM/g, 'ohm'], [/MHO/g, 'mho'], [/SC/g, 'sc'], [/LB/g, 'lb'], [/OZ/g, 'oz'],
    [/CO/g, 'co'], [/CU/g, 'cu'], [/AC/g, 'ac'], [/AS/g, 'as'],
    [/æ/g, 'ae'], [/Æ/g, 'Ae'], [/œ/g, 'oe'], [/Œ/g, 'Oe'], [/ø/g, 'o'], [/Ø/g, 'O'], [/ð/g, 'd'],
    [/Ð/g, 'D'], [/þ/g, 'th'], [/Þ/g, 'Th'], [/ł/g, 'l'], [/Ł/g, 'L'], [/đ/g, 'd'], [/Đ/g, 'D'], [/ی/g, 'ي'],
    [/ک/g, 'ك'],
    // R23R34: Turkish dotless ı typed i, Persian پ/چ/گ/ڤ typed
    // ب/ج/ك/ف, ♥ typed ❤ and ½ (NFKC: 1⁄2) typed 1/2 read as
    // wrong password.
    [/ı/g, 'i'], [/پ/g, 'ب'], [/چ/g, 'ج'], [/گ/g, 'ك'], [/ڤ/g, 'ف'], [/♥/g, '❤'], [/⁄/g, '/'],
    // R23R35: Urdu ھ/ے typed ه/ي, retroflex ٹ/ڈ/ڑ typed ت/د/ر,
    // ⭐ typed ★, ✔ typed ✓ and Greek final sigma ς typed σ
    // read as wrong password.
    [/ھ/g, 'ه'], [/ے/g, 'ي'], [/ٹ/g, 'ت'], [/ڈ/g, 'د'], [/ڑ/g, 'ر'], [/⭐/g, '★'], [/✔/g, '✓'], [/ς/g, 'σ'],
    [/ة/g, 'ه'], [/ى/g, 'ي'],
    // R23R36: hamza seats typed as their carrier (ؤ typed و,
    // ئ typed ي — folding both to ء never met the carrier),
    // Hebrew final ם typed מ, Pashto ښ typed خ and Kurdish
    // ڕ/ڵ typed ر/ل read as wrong password. Legacy ء-canonical
    // backups still open via the decrypt variants below.
    [/ؤ/g, 'و'], [/ئ/g, 'ي'], [/ם/g, 'מ'], [/ښ/g, 'خ'], [/ڕ/g, 'ر'], [/ڵ/g, 'ل'],
    // R23R37: stroke letters ħ/ŋ/ŧ typed as their base h/n/t
    // (ł/đ were known) read as wrong password.
    [/ħ/g, 'h'], [/Ħ/g, 'H'], [/ŋ/g, 'n'], [/Ŋ/g, 'N'], [/ŧ/g, 't'], [/Ŧ/g, 'T'],
    // R23R38: Hebrew final forms typed as their regular letter
    // (ך/ן/ף/ץ — only ם was known), stroke letters ĸ/ƒ/ƀ/ƈ/ƌ/
    // ƚ/ƞ/Ƥ/Ƭ typed as their base and Kurdish ە/ۆ/ێ typed
    // ه/و/ي read as wrong password.
    [/ך/g, 'כ'], [/ן/g, 'נ'], [/ף/g, 'פ'], [/ץ/g, 'צ'], [/ĸ/g, 'k'], [/ƒ/g, 'f'], [/ƀ/g, 'b'], [/ƈ/g, 'c'],
    [/ƌ/g, 'd'], [/ƚ/g, 'l'], [/ƞ/g, 'n'], [/Ƥ/g, 'P'], [/Ƭ/g, 'T'], [/ە/g, 'ه'], [/ۆ/g, 'و'], [/ێ/g, 'ي'],
    // R23R38b: letterlike symbols with no NFKC decomposition
    // (℮/ℇ/℗/℞/℟/℣/℥/℩/Ⅎ/℻/ℼ/ℽ/ℾ/ℿ) typed as their plain
    // reading read as wrong password.
    [/℮/g, 'e'], [/ℇ/g, 'e'], [/℗/g, 'P'], [/℞/g, 'Rx'], [/℟/g, 'R'], [/℣/g, 'V'], [/℥/g, 'oz'], [/℩/g, 'i'],
    [/Ⅎ/g, 'F'], [/℻/g, 'fax'], [/FAX/g, 'fax'],
    // R23R40 ℻ typed fax or FAX
    [/ℼ/g, 'pi'], [/ℽ/g, 'gamma'], [/ℾ/g, 'Gamma'], [/ℿ/g, 'Pi'],
    // R23R39: the remaining no-NFKC letterlikes (℄/℈/℔/ℵ/ℶ/
    // ℷ/ℸ/℺/⅀/⅁/⅂/⅃/⅄) typed as their plain reading read as
    // wrong password.
    [/℄/g, 'L'], [/℈/g, 'sc'], [/℔/g, 'lb'], [/ℵ/g, 'alef'], [/ℶ/g, 'bet'], [/ℷ/g, 'gimel'], [/ℸ/g, 'dalet'],
    [/℺/g, 'Q'], [/⅀/g, 'sum'], [/⅁/g, 'G'], [/⅂/g, 'L'], [/⅃/g, 'L'], [/⅄/g, 'Y'],
    // ℵ/ℶ/ℷ/ℸ/⅀ NFKC-fold to א/ב/ג/ד/∑ before the replaces
    // above ever see them — fold those readings too.
    [/א/g, 'alef'], [/ב/g, 'bet'], [/ג/g, 'gimel'], [/ד/g, 'dalet'], [/∑/g, 'sum'],
    // ℇ/ℼ/ℽ/ℾ/ℿ NFKC-fold to Ɛ/π/γ/Γ/Π before the replaces
    // above ever see them — fold those readings too.
    [/[Ɛɛ]/g, 'e'], [/π/g, 'pi'], [/γ/g, 'gamma'], [/Γ/g, 'Gamma'], [/Π/g, 'Pi'], [/[إأآٱ]/g, 'ا'],
    [/ß/g, 'ss'], [/ẞ/g, 'ss'],
  ]));

// Helper: Encrypt standard string strictly using Web Crypto API (AES-256-GCM)
export async function encryptBackupData(dataObj: any, password?: string): Promise<string> {
  const jsonString = JSON.stringify(dataObj);
  if (!password) {
    return jsonString;
  }
  // Team25: a whitespace-only password used to silently produce a
  // PLAIN backup behind a password-protect toggle. Refuse instead.
  if (password.trim() === '') {
    throw new Error('Encryption password must not be blank.');
  }

  const cryptoObj = (typeof window !== 'undefined' && window.crypto)
    ? window.crypto
    : (typeof globalThis !== 'undefined' ? (globalThis as any).crypto : undefined);

  if (!cryptoObj || !cryptoObj.subtle) {
    throw new Error('Web Crypto API (crypto.subtle) is required for backup encryption.');
  }

  const enc = new TextEncoder();
  // R23R31: store the canonical form (see above); a password that
  // canonicalizes to nothing (tatweel-only) keeps its raw form.
  const passBytes = enc.encode(canonicalBackupPassword(password) || password);
  const dataBytes = enc.encode(jsonString);

  const keyMaterial = await cryptoObj.subtle.importKey(
    'raw', passBytes, { name: 'PBKDF2' }, false, ['deriveBits', 'deriveKey']
  );
  const salt = cryptoObj.getRandomValues(new Uint8Array(16));
  const iv = cryptoObj.getRandomValues(new Uint8Array(12));

  const key = await cryptoObj.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt']
  );

  const encryptedBuffer = await cryptoObj.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    dataBytes
  );

  const combined = new Uint8Array(salt.length + iv.length + encryptedBuffer.byteLength);
  combined.set(salt, 0);
  combined.set(iv, salt.length);
  combined.set(new Uint8Array(encryptedBuffer), salt.length + iv.length);

  // S7-41: chunked base64 — spreading the whole ciphertext into
  // String.fromCharCode throws RangeError on real-sized workspaces.
  // The output is byte-identical plain base64 of salt|iv|ciphertext,
  // so existing encrypted backups decrypt unchanged (and vice versa).
  let binary = '';
  const CHUNK_SIZE = 0x8000; // 32 KB
  for (let i = 0; i < combined.length; i += CHUNK_SIZE) {
    binary += String.fromCharCode(...combined.subarray(i, i + CHUNK_SIZE));
  }
  return btoa(binary);
}

// Helper: Decrypt string using Web Crypto API, or fallback to legacy Salted XOR + Base64 with warning
export async function decryptBackupData(encryptedStr: string, password?: string): Promise<any> {
  if (typeof encryptedStr !== 'string' || !encryptedStr) {
    throw new Error('Invalid encryption password or corrupted file.');
  }
  // R23R20: a BOM-prefixed backup file (Windows editor / email
  // round-trip) failed JSON.parse / atob — a valid backup read as
  // corrupt or wrong-password.
  encryptedStr = encryptedStr.replace(/^\uFEFF/, '').trim();
  // R23R22: a payload pasted with surrounding quotes or as a
  // data: URI (share-sheet / chat round-trip) read as wrong
  // password — unwrap both before parsing/decrypting.
  if (/^"[^"]*"$/.test(encryptedStr) || /^'[^']*'$/.test(encryptedStr)) {
    encryptedStr = encryptedStr.slice(1, -1).trim();
  }
  // R23R23: a payload pasted inside a markdown code fence (the
  // other chat round-trip wrapper) read as wrong password too.
  encryptedStr = encryptedStr
    .replace(/^```[A-Za-z0-9_-]*\s*\n?/, '')
    .replace(/\n?```\s*$/, '')
    .trim();
  encryptedStr = encryptedStr.replace(/^data:[^;,]*;base64,/i, '');
  // R23R28: a URL-encoded payload (chat/email round-trip rewrites
  // +/= as %2B/%3D) read as wrong password.
  if (/%[0-9A-Fa-f]{2}/.test(encryptedStr)
    && !encryptedStr.trimStart().startsWith('{')) {
    try { encryptedStr = decodeURIComponent(encryptedStr); } catch { /* keep raw */ }
  }
  if (!password) {
    return JSON.parse(encryptedStr);
  }
  if (password.trim() === '') {
    throw new Error('Invalid encryption password or corrupted file.');
  }

  const cryptoObj = (typeof window !== 'undefined' && window.crypto)
    ? window.crypto
    : (typeof globalThis !== 'undefined' ? (globalThis as any).crypto : undefined);

  const isExplicitXor = encryptedStr.startsWith('XOR:');
  // R23R21: a base64url-mangled payload (chat/email round-trip
  // rewrites +/ to -_ and drops padding) read as wrong password.
  // Normalize to standard base64 before atob (both AES + XOR).
  const rawPayload = isExplicitXor ? encryptedStr.slice(4) : encryptedStr;
  const cleanPayload = /^[A-Za-z0-9\-_]+={0,2}$/.test(rawPayload.replace(/\s+/g, ''))
    ? rawPayload.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/')
      .padEnd(Math.ceil(rawPayload.replace(/\s+/g, '').length / 4) * 4, '=')
    : rawPayload;

  // R23R22: the same password typed on another keyboard can arrive
  // in the other Unicode normalization (NFC vs NFD é) and read as
  // wrong password — try the typed form, then NFC, then NFD.
  // R23R23: the same keyboard switch turns Arabic/Persian digits
  // into Latin ones (pw١٢٣ typed pw123) — try the digit-folded form.
  const passwordVariants = [...new Set([
    // R23R31: canonical form first (new backups), legacy variants
    // below still open pre-canonical backups.
    ...(canonicalBackupPassword(password)
      ? [canonicalBackupPassword(password)] : []),
    // R23R52: backups encrypted when ♥ canonicalized to ❤
    // (and ❤ stayed raw before R51) still open typed plain.
    password.replace(/♥/g, '❤'),
    canonicalBackupPassword(password).replace(/heart/g, '❤'),
    password, password.normalize('NFC'), password.normalize('NFD'),
    normalizeDigits(password),
    password.replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]),
    // R23R24: pasted with surrounding spaces / typed fullwidth.
    password.trim(), password.normalize('NFKC'), password.trim().normalize('NFKC'),
    // R23R25: pasted with an invisible zero-width/BOM character or a
    // non-breaking space (chat round-trip) read as wrong password.
    password.replace(/[\u200B-\u200F\u2060\uFEFF\u00AD]/g, ''),
    password.replace(/[\u00A0\u202F]/g, ' '),
    // R23R26: combined mangling (zero-width + NBSP + padding
    // together) — each variant above applied only one transform.
    password.replace(/[\u200B-\u200F\u2060\uFEFF\u00AD]/g, '')
      .replace(/[\u00A0\u202F]/g, ' ').trim().normalize('NFKC'),
    // R23R27: bidi/tag format chars + Arabic-Indic digits + fullwidth
    // letters together — the R26 combined variant stripped only
    // zero-width/NBSP and never folded digits.
    normalizeDigits(password
      .replace(/[\u200B-\u200F\u2060\uFEFF\u00AD\u202A-\u202E\u2066-\u2069\u{E0000}-\u{E00FF}]/gu, '')
      .replace(/[\u00A0\u202F]/g, ' ').trim().normalize('NFKC')),
    // R23R28: tatweel/Arabic-diacritic keyboard spelling of the
    // same Arabic password (كلمــة١٢٣ for كلمة123) read as wrong.
    normalizeDigits(password.replace(/[ـً-ٰٟ]/g, '')),
    // R23R29: ة/ه, ي/ى, hamza-seat and ß/ss keyboard variants, and
    // combined tatweel+padding+fullwidth+digit mangling (the R28
    // variant applied tatweel/digits only), read as wrong password.
    password.replace(/ة/g, 'ه').replace(/ى/g, 'ي')
      .replace(/[إأآ]/g, 'ا').replace(/ß/g, 'ss'),
    password.replace(/ه/g, 'ة').replace(/ي/g, 'ى'),
    password.replace(/ss/g, 'ß'),
    normalizeDigits(password
      .replace(/[ـً-ٰٟ\u200B-\u200F\u2060\uFEFF\u00AD]/g, '')
      .replace(/[\u00A0\u202F]/g, ' ').trim().normalize('NFKC')),
    // R23R30: combined mangling across families (ة + Arabic digits,
    // tatweel + ة, fullwidth + ß) — each variant above applied one
    // family only; Persian ی/ک keyboard, hamza-seat مسؤول/مسئول,
    // invisible format chars (U+180E/U+061C/U+034F/annotation) and
    // an emoji variation selector read as wrong password too.
    (() => {
      const base = password
        .replace(/[ـً-ٰٟ\u200B-\u200F\u2060\uFEFF\u00AD\u180E\u061C\u034F\uFFF9-\uFFFB\uFE0F\u202A-\u202E\u2066-\u2069]/g, '')
        .replace(/[\u00A0\u202F]/g, ' ').trim().normalize('NFKC')
        .replace(/ی/g, 'ي').replace(/ک/g, 'ك');
      return normalizeDigits(base
        .replace(/ة/g, 'ه').replace(/ى/g, 'ي')
        .replace(/[إأآ]/g, 'ا').replace(/ß/g, 'ss'));
    })(),
    (() => {
      const base = password
        .replace(/[ـً-ٰٟ\u200B-\u200F\u2060\uFEFF\u00AD\u180E\u061C\u034F\uFFF9-\uFFFB\uFE0F]/g, '')
        .replace(/[\u00A0\u202F]/g, ' ').trim().normalize('NFKC');
      return normalizeDigits(base
        .replace(/ه/g, 'ة').replace(/ي/g, 'ى').replace(/ss/g, 'ß'));
    })(),
    password.replace(/ئ/g, 'ؤ'),
    password.replace(/ؤ/g, 'ئ'),
    // R23R36: backups encrypted with the old ء-canonical form
    // (ؤ/ئ folded to ء) still open when typed plain.
    canonicalBackupPassword(password).replace(/و/g, 'ؤ').replace(/ي/g, 'ئ'),
    canonicalBackupPassword(password).replace(/[وي]/g, 'ء'),
    // R23R36: مسؤول/مسئول seat swap still meets (canonical now
    // folds seats to carriers; the seat is ONE position, so
    // single-position carrier swaps + legacy ء at one position
    // are variants — swapping every و/ي overshoots مسؤول).
    ...(() => {
      const c = canonicalBackupPassword(password);
      const out: string[] = [];
      [...c].forEach((ch, i) => {
        if (ch === 'و' || ch === 'ي') {
          out.push(c.slice(0, i) + (ch === 'و' ? 'ي' : 'و') + c.slice(i + 1));
          out.push(c.slice(0, i) + 'ء' + c.slice(i + 1));
        }
      });
      return out.slice(0, 24);
    })(),
    password.replace(/[\u180E\u061C\u034F\uFFF9-\uFFFB\uFE0F]/g, ''),
    // R23R42: ℘ canonicalizes to P — typed p meets it via a
    // single-position p/P swap (folding every P broke legacy
    // XOR backups whose password carries a capital P).
    // R23R43: the other letterlikes typed in the other case
    // (ℂ typed C, ℍ typed H, K typed K, ℃ typed c, ℄/⅂ typed
    // l, ℺ typed q, ⅁ typed g, ⅄ typed y, ℮ typed E, ℟ typed
    // r, ℣ typed v, ℩ typed I, Ⅎ/℉ typed f) meet the same way.
    ...(() => {
      const c = canonicalBackupPassword(password);
      const out: string[] = [];
      [...c].forEach((ch, i) => {
        if ('pPcChHkKlLqQgGyYeErRvViIfF'.includes(ch))
          out.push(c.slice(0, i)
            + (ch === ch.toLowerCase() ? ch.toUpperCase() : ch.toLowerCase())
            + c.slice(i + 1));
      });
      return out.slice(0, 48);
    })(),
  ])];
  for (const pw of passwordVariants) {
  if (!isExplicitXor && cryptoObj && cryptoObj.subtle) {
    try {
      const binaryString = atob(cleanPayload);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      if (bytes.length > 28) {
        const salt = bytes.slice(0, 16);
        const iv = bytes.slice(16, 28);
        const ciphertext = bytes.slice(28);

        const enc = new TextEncoder();
        const passBytes = enc.encode(pw);

        const keyMaterial = await cryptoObj.subtle.importKey(
          'raw', passBytes, { name: 'PBKDF2' }, false, ['deriveBits', 'deriveKey']
        );

        const key = await cryptoObj.subtle.deriveKey(
          {
            name: 'PBKDF2',
            salt,
            iterations: 100000,
            hash: 'SHA-256',
          },
          keyMaterial,
          { name: 'AES-GCM', length: 256 },
          false,
          ['decrypt']
        );

        const decryptedBuffer = await cryptoObj.subtle.decrypt(
          { name: 'AES-GCM', iv },
          key,
          ciphertext
        );

        const dec = new TextDecoder();
        return JSON.parse(dec.decode(decryptedBuffer));
      }
    } catch {
      // May be a legacy XOR-encoded backup; try legacy decoder below
    }
  }

  // Legacy salted XOR decoding (backward compatibility for older backups only)
  try {
    const rawStr = decodeURIComponent(atob(cleanPayload));
    const salt = pw + '_TA_SALT_2026';
    let result = '';
    for (let i = 0; i < rawStr.length; i++) {
      const charCode = rawStr.charCodeAt(i) ^ salt.charCodeAt(i % salt.length);
      result += String.fromCharCode(charCode);
    }
    const parsedLegacy = JSON.parse(result);
    console.warn('[Security Warning] Decrypted legacy XOR-encoded backup. Re-export this backup to upgrade to AES-256-GCM encryption.');
    return parsedLegacy;
  } catch {
    // Wrong password (or wrong normalization) — try the next variant.
  }
  }
  if (!cryptoObj || !cryptoObj.subtle) {
    throw new Error('Web Crypto API (crypto.subtle) is required to decrypt backups.');
  }
  throw new Error('Invalid encryption password or corrupted file.');
}

// Calculate sizes and records
export function calculateBackupStats(
  selectedCategories: BackupCategory[],
  appState: {
    students: Student[];
    groups: Group[];
    lessons: Lesson[];
    payments: PaymentRecord[];
    notifications: NotificationItem[];
    profile: TeacherProfile;
    notificationSettings?: NotificationSettings;
    inspirationSettings?: InspirationSettings;
    inspirationMessages?: InspirationMessage[];
    todos?: TodoItem[];
    certificates?: CertificateRecord[];
    hodStudents?: HodGermanStudent[];
    hodComplaints?: Complaint[];
    hodActionPlans?: StudentActionPlan[];
    hodVisits?: VisitRecord[];
    schoolNotes?: SchoolNote[];
    lernstudioSets?: LernstudioSet[];
    financeAccounts?: FinanceAccount[];
    financeCategories?: FinanceCategory[];
    financeTransactions?: FinanceTransaction[];
    financeRecurring?: FinanceRecurring[];
    financeInstallments?: FinanceInstallment[];
  }
) {
  let studentCount = 0;
  let groupCount = 0;
  let lessonCount = 0;
  let attendanceCount = 0;
  let homeworkCount = 0;
  let examCount = 0;
  let paymentCount = 0;
  let notificationCount = 0;
  let todoCount = 0;
  let schoolRecordCount = 0;
  let certificateCount = 0;
  let schoolNotesCount = 0;
  let lernstudioSetCount = 0;
  let financeCount = 0;
  // Team25: duplicate category ids (file-claimed / double toggle)
  // inflated coverage past 100% and broke the Full check.
  // R23R9: unknown ids counted too — all-but-one real categories
  // plus a bogus id labelled the backup Full at 100% coverage.
  const knownCategoryIds = new Set(ALL_BACKUP_CATEGORIES.map((c) => c.id));
  // R23R19: null / non-array state crashed the stats instead of
  // reporting zeroes.
  if (!Array.isArray(selectedCategories)) selectedCategories = [];
  if (!appState || typeof appState !== 'object') appState = {} as typeof appState;
  const len = (v: unknown): number => (Array.isArray(v) ? v.length : 0);
  selectedCategories = [...new Set(selectedCategories)]
    .filter((c) => knownCategoryIds.has(c));

  if (selectedCategories.includes('students')) studentCount = len(appState.students);
  if (selectedCategories.includes('groups')) groupCount = len(appState.groups);
  if (selectedCategories.includes('schedule')) lessonCount = len(appState.lessons);
  if (selectedCategories.includes('lernstudio') && appState.lernstudioSets) lernstudioSetCount = appState.lernstudioSets.length;
  if (selectedCategories.includes('financial')) {
    paymentCount = len(appState.payments);
    financeCount = (appState.financeAccounts?.length || 0) + 
      (appState.financeCategories?.length || 0) + 
      (appState.financeTransactions?.length || 0) + 
      (appState.financeRecurring?.length || 0) + 
      (appState.financeInstallments?.length || 0);
  }
  if (selectedCategories.includes('notifications')) notificationCount = len(appState.notifications);
  if (selectedCategories.includes('settings')) todoCount = len(appState.todos);
  if (selectedCategories.includes('certificates')) certificateCount = len(appState.certificates);
  if (selectedCategories.includes('school_notes')) schoolNotesCount = len(appState.schoolNotes);
  
  if (selectedCategories.includes('attendance')) {
    attendanceCount = (Array.isArray(appState.lessons) ? appState.lessons : []).filter(l => l.report?.attendanceStatus || l.report?.studentAttendance).length;
  }
  if (selectedCategories.includes('homework')) {
    homeworkCount = (Array.isArray(appState.lessons) ? appState.lessons : []).filter(l => l.report?.homeworkStatus || l.report?.homeworkTitle).length;
  }
  if (selectedCategories.includes('exams')) {
    examCount = (Array.isArray(appState.lessons) ? appState.lessons : []).filter(l => 
      l.report?.quizScore !== undefined || 
      l.report?.examScore !== undefined || 
      l.report?.dictationScore || 
      l.report?.arabicExamScore
    ).length;
  }

  const school = appState.profile?.schoolSettings;
  const hodSt = appState.hodStudents?.length || 0;
  const hodCmp = appState.hodComplaints?.length || 0;
  const hodAct = appState.hodActionPlans?.length || 0;
  const hodVis = appState.hodVisits?.length || 0;

  if (selectedCategories.includes('school_hod') || selectedCategories.includes('settings')) {
    const schoolBase = school ? (
      (school.stageManagers?.length || 0) +
      (school.stageSecretaries?.length || 0) +
      (school.visitRecords?.length || 0) +
      (school.weeklyPlanStatuses?.length || 0) +
      (school.stageReports?.length || 0) +
      (school.stageFollowUps?.length || 0) +
      (school.teachers?.length || 0) +
      (school.complaints?.length || 0) +
      (school.actionPlans?.length || 0) +
      (school.parentComplaints?.length || 0) +
      (school.staffAttendanceRecords?.length || 0)
    ) : 0;
    schoolRecordCount = schoolBase + hodSt + hodCmp + hodAct + hodVis;
  }

  const totalRecords = studentCount + groupCount + lessonCount + paymentCount + financeCount + notificationCount + todoCount + schoolRecordCount + certificateCount + schoolNotesCount + lernstudioSetCount;
  
  // Estimate size KB (~150 bytes per student, 200 per lesson, 180 per payment, 250 per school/HOD record)
  const estimatedSizeBytes = Math.max(
    1024,
    (studentCount * 180) + (groupCount * 250) + (lessonCount * 320) + (paymentCount * 220) + (financeCount * 200) + (notificationCount * 160) + (todoCount * 120) + (schoolRecordCount * 250) + (certificateCount * 300) + (schoolNotesCount * 220) + (lernstudioSetCount * 500) + 1500
  );
  
  const estimatedSizeKb = Math.round(estimatedSizeBytes / 1024);
  const isFull = selectedCategories.length === ALL_BACKUP_CATEGORIES.length;

  return {
    studentCount,
    groupCount,
    lessonCount,
    attendanceCount,
    homeworkCount,
    examCount,
    paymentCount,
    notificationCount,
    todoCount,
    schoolRecordCount,
    totalRecords,
    estimatedSizeKb,
    isFull,
    coveragePercentage: Math.round((selectedCategories.length / ALL_BACKUP_CATEGORIES.length) * 100)
  };
}

// Generate formatted Backup filename
export function generateBackupFilename(isFull: boolean, now: Date = new Date()): string {
  // R23R19: an invalid Date produced a NaN filename.
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) now = new Date();
  const dateStr = formatLocalDate(now);
  const hours = String(now.getHours()).padStart(2, '0');
  const mins = String(now.getMinutes()).padStart(2, '0');
  // R13-50: minute precision made two exports in the same minute
  // overwrite each other on disk — seconds + milliseconds keep every
  // export a distinct file.
  const secs = String(now.getSeconds()).padStart(2, '0');
  const millis = String(now.getMilliseconds()).padStart(3, '0');
  const typeTag = isFull ? 'Full' : 'Partial';
  return `TeacherAssistant_Backup_${typeTag}_${dateStr}_${hours}-${mins}-${secs}-${millis}.json`;
}

/**
 * F1 (fourth-pass review 2026-12-07): which payload keys each export
 * category contributes. A category with no keys here is stats-only /
 * derived (attendance + exams live inside lessons; reports + dashboard
 * are not exportable data) and is excluded from the completeness check.
 */
export const BACKUP_CATEGORY_PAYLOAD_KEYS: Partial<Record<BackupCategory, string[]>> = {
  students: ['students'],
  groups: ['groups'],
  schedule: ['lessons', 'prunedLessonIds', 'activeLessonSessionState', 'recentlyDeleted'],
  financial: ['payments', 'financeAccounts', 'financeCategories', 'financeTransactions', 'financeRecurring', 'financeInstallments', 'financeNotifications'],
  notifications: ['notifications', 'notificationSettings'],
  certificates: ['certificates'],
  school_notes: ['schoolNotes'],
  lernstudio: ['lernstudioSets'],
  settings: ['profile', 'schoolSettings', 'notificationSettings', 'inspirationSettings', 'inspirationMessages', 'todos', 'lernstudioSets', 'theme', 'accentColor', 'reportLanguage', 'mobileBottomNavOrder', 'sidebarNavOrder', 'customAiBackgrounds', 'pickerNames', 'dispatchedSentState', 'localState'],
  availability: ['workingHours'],
  templates: ['parentMessageTemplates'],
  meeting_links: ['meetingLinks', 'zoomMeetingRecords', 'zoomMeetingHistory', 'grainRecordingMatches', 'groupWeeklySessions', 'grainGroupLearningRecords'],
  school_hod: ['schoolSettings', 'hodStudents', 'hodComplaints', 'hodActionPlans', 'hodVisits'],
  homework: ['homeworkAssignments', 'homeworkSubmissions'],
  dashboard: ['dismissedDashboardLessons']
};

/**
 * F1: a file may only be labelled `Full` when every selected category
 * that has payload keys actually contributed at least one of them. This
 * is the guard that would have caught the homework omission: the
 * Homework category was selectable (and counted) while the export never
 * wrote its keys, so the file claimed a category it never carried.
 */
export function isBackupPayloadCompleteForCategories(
  payloadData: Record<string, unknown>,
  selectedCategories: BackupCategory[]
): boolean {
  for (const category of selectedCategories) {
    const keys = BACKUP_CATEGORY_PAYLOAD_KEYS[category];
    if (!keys || keys.length === 0) continue;
    // S8-39: EVERY key must be present — one key used to mask a whole
    // missing section (e.g. meetingLinks without zoom records).
    const contributed = keys.every(
      (key) => Object.prototype.hasOwnProperty.call(payloadData, key) && payloadData[key] !== undefined
    );
    if (!contributed) return false;
  }
  return true;
}

/**
 * F7 (fourth-pass review 2026-12-07): every BackupData section a file
 * can carry, and the export category that gates it in the advanced
 * (selective) restore. Sections whose category is not selected are the
 * ones the chosen restore mode will not apply — the caller surfaces
 * them as a warning instead of restoring silently without them.
 * `syncQueue` is sync metadata, never a user section, so it is excluded.
 */
export const BACKUP_SECTION_CATEGORY: { key: string; category: BackupCategory; label: string }[] = [
  { key: 'students', category: 'students', label: 'Students' },
  { key: 'groups', category: 'groups', label: 'Groups' },
  { key: 'lessons', category: 'schedule', label: 'Lessons' },
  { key: 'payments', category: 'financial', label: 'Payments' },
  { key: 'financeAccounts', category: 'financial', label: 'Finance accounts' },
  { key: 'financeCategories', category: 'financial', label: 'Finance categories' },
  { key: 'financeTransactions', category: 'financial', label: 'Finance transactions' },
  { key: 'financeRecurring', category: 'financial', label: 'Recurring finance entries' },
  { key: 'financeInstallments', category: 'financial', label: 'Finance installments' },
  { key: 'financeNotifications', category: 'financial', label: 'Finance notifications' },
  { key: 'homeworkAssignments', category: 'homework', label: 'Homework assignments' },
  { key: 'homeworkSubmissions', category: 'homework', label: 'Homework submissions' },
  { key: 'notifications', category: 'notifications', label: 'Notifications' },
  { key: 'notificationSettings', category: 'notifications', label: 'Notification settings' },
  { key: 'certificates', category: 'certificates', label: 'Certificates' },
  { key: 'schoolNotes', category: 'school_notes', label: 'School notes' },
  { key: 'lernstudioSets', category: 'lernstudio', label: 'Lernstudio sets' },
  { key: 'profile', category: 'settings', label: 'Teacher profile' },
  { key: 'schoolSettings', category: 'settings', label: 'School settings' },
  { key: 'inspirationSettings', category: 'settings', label: 'Inspiration settings' },
  { key: 'inspirationMessages', category: 'settings', label: 'Inspiration messages' },
  { key: 'todos', category: 'settings', label: 'To-dos' },
  { key: 'theme', category: 'settings', label: 'Theme' },
  { key: 'accentColor', category: 'settings', label: 'Accent color' },
  { key: 'reportLanguage', category: 'settings', label: 'Report language' },
  { key: 'mobileBottomNavOrder', category: 'settings', label: 'Bottom nav order' },
  { key: 'sidebarNavOrder', category: 'settings', label: 'Sidebar nav order' },
  { key: 'customAiBackgrounds', category: 'settings', label: 'Custom AI backgrounds' },
  { key: 'pickerNames', category: 'settings', label: 'Saved picker names' },
  { key: 'localState', category: 'settings', label: 'Worship & Boody state' },
  { key: 'dispatchedSentState', category: 'settings', label: 'Sent-message markers' },
  { key: 'workingHours', category: 'availability', label: 'Working hours' },
  { key: 'parentMessageTemplates', category: 'templates', label: 'WhatsApp message templates' },
  { key: 'meetingLinks', category: 'meeting_links', label: 'Meeting links' },
  { key: 'zoomMeetingRecords', category: 'meeting_links', label: 'Zoom meeting records' },
  { key: 'zoomMeetingHistory', category: 'meeting_links', label: 'Zoom meeting history' },
  { key: 'grainRecordingMatches', category: 'meeting_links', label: 'Grain recording matches' },
  { key: 'groupWeeklySessions', category: 'meeting_links', label: 'Weekly Zoom sessions' },
  { key: 'grainGroupLearningRecords', category: 'meeting_links', label: 'Grain group learning records' },
  { key: 'hodStudents', category: 'school_hod', label: 'HOD students' },
  { key: 'hodComplaints', category: 'school_hod', label: 'HOD complaints' },
  { key: 'hodActionPlans', category: 'school_hod', label: 'HOD action plans' },
  { key: 'hodVisits', category: 'school_hod', label: 'HOD visits' },
  { key: 'dismissedDashboardLessons', category: 'dashboard', label: 'Dismissed dashboard lessons' },
  { key: 'prunedLessonIds', category: 'schedule', label: 'Pruned lesson ids' },
  { key: 'activeLessonSessionState', category: 'schedule', label: 'Active lesson session' }
  // NB: `recentlyDeleted` is deliberately absent — the restore paths merge
  // the tombstones unconditionally (for the purge sweep) before any
  // category is applied, so it is never a "skipped" section.
];

/**
 * F7: labels of the sections present in the file that the selected
 * categories will NOT restore. Empty = the restore applies everything
 * the file carries.
 */
export function listSkippedBackupSections(
  rawPayload: any,
  selectedCategories: BackupCategory[]
): string[] {
  const selected = new Set(selectedCategories);
  const skipped: string[] = [];
  for (const section of BACKUP_SECTION_CATEGORY) {
    if (selected.has(section.category)) continue;
    if (hasBackupSection(rawPayload, section.key)) skipped.push(section.label);
  }
  return skipped;
}

// Analyze backup payload against current app state
export interface ValidationResult {
  isValid: boolean;
  errorMessage?: string;
  /** R20-fix3: non-fatal restore losses the UI must surface (never silent). */
  warnings?: string[];
  /** Student photos dropped by the import avatar ceiling, if any. */
  droppedAvatarCount?: number;
  version: string;
  data: {
    profile?: TeacherProfile;
    groups: Group[];
    students: Student[];
    lessons: Lesson[];
    payments: PaymentRecord[];
    notifications: NotificationItem[];
    notificationSettings?: NotificationSettings;
    inspirationSettings?: InspirationSettings;
    inspirationMessages?: InspirationMessage[];
    todos?: TodoItem[];
    certificates?: CertificateRecord[];
    [key: string]: any;
  };
  sanitizedData?: {
    [key: string]: any;
  };
}

/** R18-35: student documents restored from a backup used to pass
 * through untouched — oversized data URLs (upload cap is 2 MB),
 * unbounded counts, and exotic URL schemes (javascript:, file:)
 * reached the download button as-is. Mirror the upload rules here:
 * per-document size cap, count cap, scheme + type whitelists. */
export const MAX_STUDENT_DOCUMENTS_PER_STUDENT = 100;
export const MAX_STUDENT_DOCUMENT_BYTES = 2 * 1024 * 1024;
// base64 inflates by 4/3; allow the data: header on top.
const MAX_DOCUMENT_DATA_URL_CHARS = Math.ceil(MAX_STUDENT_DOCUMENT_BYTES * 4 / 3) + 256;
const SAFE_DOCUMENT_DATA_MIME = /^data:(application\/pdf|image\/(png|jpe?g|gif|webp)|application\/msword|application\/vnd\.openxmlformats-officedocument\.[a-z.]+|text\/plain);base64,/i;

export function sanitizeStudentDocuments(raw: unknown): any[] {
  if (!Array.isArray(raw)) return [];
  const out: any[] = [];
  const seenIds = new Set<string>();
  for (const doc of raw) {
    if (out.length >= MAX_STUDENT_DOCUMENTS_PER_STUDENT) break;
    if (!doc || typeof doc !== 'object' || Array.isArray(doc)) continue;
    const url = typeof doc.url === 'string' ? doc.url.trim() : '';
    const dataUrl = typeof doc.dataUrl === 'string' ? doc.dataUrl.trim() : '';
    const isSafeUrl = (u: string): boolean =>
      SAFE_DOCUMENT_DATA_MIME.test(u) && u.length <= MAX_DOCUMENT_DATA_URL_CHARS ||
      (/^https?:\/\//i.test(u) && u.length <= 4096);
    // The download href is doc.url; dataUrl is the stored copy. Either
    // one present must be safe, and at least one must exist.
    if (!url && !dataUrl) continue;
    if (url && !isSafeUrl(url)) continue;
    if (dataUrl && !isSafeUrl(dataUrl)) continue;
    // R20-data14: a missing/duplicate document id used to delete the
    // document; mint a fresh id instead.
    let id = typeof doc.id === 'string' && doc.id.trim() ? doc.id.trim().slice(0, 128)
      : (typeof doc.id === 'number' && Number.isFinite(doc.id) ? String(doc.id) : ''); // R23R30
    if (!id || seenIds.has(id)) id = `doc_imp_${Date.now()}_${out.length}_${Math.random().toString(36).slice(2, 8)}`;
    seenIds.add(id);
    out.push({
      id,
      fileName: (typeof doc.fileName === 'string' ? doc.fileName : 'document')
        .replace(/[\\/\u0000-\u001f]/g, '_').slice(0, 200) || 'document',
      fileType: ['pdf', 'image', 'doc'].includes(doc.fileType) ? doc.fileType : 'doc',
      fileSize: typeof doc.fileSize === 'string' ? doc.fileSize.slice(0, 32) : (typeof doc.fileSize === 'number' && Number.isFinite(doc.fileSize) ? String(doc.fileSize) : ''), // R20-data14
      uploadedAt: typeof doc.uploadedAt === 'string' ? doc.uploadedAt.slice(0, 64) : '',
      url: url || dataUrl,
      ...(dataUrl ? { dataUrl } : {}),
      ...(typeof doc.storageKey === 'string' && doc.storageKey ? { storageKey: doc.storageKey.slice(0, 256) } : {}),
      ...(typeof doc.mimeType === 'string' && doc.mimeType ? { mimeType: doc.mimeType.slice(0, 128) } : {}),
      category: ['homework', 'exam', 'doc'].includes(doc.category) ? doc.category : 'doc'
    });
  }
  return out;
}

/**
 * P17 (fifth-pass 2026-12-07): sanitize the backup's dispatched-sent-state
 * section — a Record<key, raw JSON string>. Only known sent-state keys
 * survive, values must be strings holding a JSON object, and the section
 * is bounded (count + per-value size) so a crafted backup cannot flood
 * localStorage on restore. Returns undefined for a missing / empty /
 * wholly-invalid section, so the restore skips it like any absent section.
 */
export function sanitizeDispatchedSentState(raw: unknown): Record<string, string> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const MAX_SENT_STATE_ENTRIES = 10000;
  const MAX_SENT_STATE_VALUE_BYTES = 64 * 1024;
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (Object.keys(out).length >= MAX_SENT_STATE_ENTRIES) break;
    if (!isDispatchedSentKey(key)) continue;
    if (typeof value !== 'string' || value.length > MAX_SENT_STATE_VALUE_BYTES) continue;
    try {
      const parsed: unknown = JSON.parse(value);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue;
    } catch {
      continue;
    }
    out[key] = value;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * R23R3: settings sections were spread raw via ...data (notification /
 * inspiration settings + messages, workingHours, profile scalars).
 * Restore applies them verbatim (setNotificationSettings(data…) with
 * no default merge, unlike the sync path), so a corrupt-but-parseable
 * section crashed render/effects immediately — e.g.
 * lessonReminderMinutesBefore.toString() on a missing field, or
 * lessonReminder.enabled on a string category — until a reload let
 * the boot sanitizer repair storage. Sanitize shapes here, at the
 * same boundary R23R2 fixed for theme/homework; absent sections stay
 * undefined so partial restore still skips them.
 */
const isPlainRecord = (v: unknown): v is Record<string, any> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const strField = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);
// R23R14: legacy 'true'/'false' string spellings on settings
// booleans inverted meaning (masterEnabled:'false' restored ON,
// presence active:'true' restored a day off). Strings only —
// numeric 1 stays junk per R23R6 (weeklyReportSent:1 -> false).
// R23R17: case/whitespace variants ('True', ' FALSE ') still
// inverted/lost meaning — only exact lowercase was recognised.
const boolString = (v: unknown): boolean | undefined => {
  if (typeof v !== 'string') return undefined;
  const t = v.trim().toLowerCase();
  return t === 'true' ? true : (t === 'false' ? false : undefined);
};
const boolField = (v: unknown, fallback: boolean): boolean =>
  typeof v === 'boolean' ? v : (boolString(v) ?? fallback);
const optBoolField = (v: unknown): boolean | undefined =>
  typeof v === 'boolean' ? v : boolString(v);
// R23R14: case-variant enum spellings ('LATE_ARRIVAL', 'RESOLVED',
// 'SENT') failed exact gates and reset to defaults — a late arrival
// restored as a full absence, a resolved complaint as new.
const enumField = <T extends string>(
  v: unknown, allowed: readonly T[], fallback: T,
  aliases?: Record<string, T>
): T => {
  // R23R20: hyphen/space spellings ('loud-bell', 'in-app',
  // 'favorites only', 'partially-completed', 'not sent') reset to
  // defaults — every allowed value here is underscore-spelled.
  // R23R21: 'n/a' (slash) reset too, and synonym spellings
  // (done/partial/acknowledged/closed/favourites) need aliases.
  const t = typeof v === 'string'
    ? v.trim().toLowerCase().replace(/[-\s]+/g, '_').replace(/\//g, '') : '';
  if ((allowed as readonly string[]).includes(t)) return t as T;
  return (aliases && aliases[t]) || fallback;
};
// R23R26: optional enum fields spread raw via ...g/...s/...l —
// 'Package'/'باقة'/'Male'/'أنثى' kept spellings exact-match
// consumers (=== 'package', === 'female') miss. Absent/junk stays
// undefined; never invent a value the backup did not carry.
const optEnumField = <T extends string>(
  v: unknown, allowed: readonly T[], aliases?: Record<string, T>
): T | undefined => {
  const r = enumField(v, [...allowed, '__none__'] as const, '__none__', aliases);
  return r === '__none__' ? undefined : r as T;
};
const recurrenceField = (v: unknown) => optEnumField(v,
  ['weekly', 'biweekly_a', 'biweekly_b'] as const,
  { biweekly: 'biweekly_a', every_two_weeks: 'biweekly_a',
    'كل_أسبوعين': 'biweekly_a', 'أسبوعي': 'weekly' });
const paymentStatusAliases = {
  partially_paid: 'partial', overdue: 'due', 'مدفوع': 'paid',
  'مدفوعة': 'paid', 'جزئي': 'partial', 'مدفوع_جزئيا': 'partial',
  'غير_مدفوع': 'not_paid', 'معفي': 'exempted', 'معفاة': 'exempted',
  'مستحق': 'due', 'متأخر': 'due', 'قيد_الانتظار': 'pending',
} as const;
// R23R16: numeric fields spelled in Arabic/Persian digits ('٣',
// '٥٠', '٣٫٥') reset to defaults/0 on restore — period numbers
// became 0 (invisible to strict-equality lookups), counts/durations/
// ratings/minutes were lost. That is the legacy spelling visit/staff
// periods already accept (R12/R13); an ASCII string number stays
// junk per R23R6, so only strings actually carrying Arabic/Persian
// digits are parsed.
const finiteField = (v: unknown): number | undefined => {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && /[\u0660-\u0669\u06F0-\u06F9]/.test(v)) {
    const t = normalizeDigits(v.trim()).replace(/\u066B/g, '.').replace(/\u066C/g, '');
    if (/^-?\d+(\.\d+)?$/.test(t)) {
      const n = Number(t);
      if (Number.isFinite(n)) return n;
    }
  }
  return undefined;
};
// R23R12: Boolean('false') === true tombstoned live supervision /
// school-note records on restore (R10 fixed students/groups only).
// Same truth set as normalizeArchivedState.
const deletedFlag = (v: unknown): boolean =>
  v === true || v === 1 || boolString(v) === true // R23R17 'True'
  // R23R21: yes/on/y/'1' — the spellings normalizeArchivedState
  // accepts — resurrected deleted supervision/school records here.
  || (typeof v === 'string'
    && ['yes', 'on', 'y', '1'].includes(v.trim().toLowerCase()));
// R23R22: supervision/school records carrying isDeleted or a
// deletedAt stamp (not deleted) resurrected — deletedFlag only
// ever saw the one field. Whole-record twin for those call sites.
const deletedRecordFlag = (rec: any): boolean =>
  // R23R32: one reading — this twin kept missing spellings
  // normalizeArchivedState already knew (trashed/removed/void…),
  // resurrecting supervision/core records the student path caught.
  normalizeArchivedState(rec).deleted;
// R23R12: overallScore is /75 in every supervision screen; restore
// kept 99 / -5 and skewed averages / printed 99/75.
const overallScoreField = (v: unknown): number | undefined => {
  const n = finiteField(v);
  return n === undefined ? undefined : Math.max(0, Math.min(75, n));
};
// R23R12: periodNumber kept Arabic digits / fractions / 99 —
// Number('٣') is NaN in every downstream period lookup.
const periodNumberField = (v: unknown): string => {
  const raw = typeof v === 'number' && Number.isFinite(v)
    ? v
    : (typeof v === 'string' ? Number(normalizeDigits(v.trim())) : NaN);
  return Number.isFinite(raw) && raw > 0
    ? String(Math.max(1, Math.min(16, Math.round(raw)))) : '1';
};
// R23R13: supervision dates kept impossible ('2026-02-31' — Invalid
// Date / March in print) and variant ('31.12.2026' — never matches an
// ISO month filter) strings verbatim. Canonicalize via the same
// normalizeDateToISO complaint dates already use; '' when unusable.
const isoDateField = (v: unknown): string =>
  typeof v === 'string' ? normalizeDateToISO(v.trim()) : '';
// R23R13: HOD import recognises girl/female/أنثى/بنت, but restore only
// exact 'Girl' — every other spelling restored as Boy.
const hodGenderField = (v: unknown): 'Girl' | 'Boy' => {
  const g = typeof v === 'string' ? v.trim().toLowerCase() : '';
  // R23R17: 'F' / انثى (no hamza) / طالبة / weiblich restored as Boy.
  return g === 'girl' || g === 'female' || g === 'f' || g === 'أنثى'
    || g === 'انثى' || g === 'بنت' || g === 'طالبة' || g === 'طالبه'
    || g === 'weiblich' || g === 'mädchen' ? 'Girl' : 'Boy';
};
// R23R13: a numeric dayKey (1) passed the /^[0-6]$/ test by coercion
// and was kept as a NUMBER — every consumer compares === '1'.
// R23R17: legacy Sunday=7 (R7 workingDays) dropped from every
// other day map — a Sunday-off presence/schedule restored as a
// working Sunday. Canonical '0' wins over legacy '7' on collision
// (callers process legacy entries first).
const DAY_NAME_TO_KEY: Record<string, string> = {
  sun: '0', sunday: '0', so: '0', sonntag: '0', 'الأحد': '0', 'الاحد': '0',
  mon: '1', monday: '1', mo: '1', montag: '1', 'الاثنين': '1', 'الإثنين': '1', 'الأثنين': '1',
  tue: '2', tues: '2', tuesday: '2', di: '2', dienstag: '2', 'الثلاثاء': '2',
  wed: '3', wednesday: '3', mi: '3', mittwoch: '3', 'الأربعاء': '3', 'الاربعاء': '3',
  thu: '4', thur: '4', thurs: '4', thursday: '4', do: '4', donnerstag: '4', 'الخميس': '4',
  fri: '5', friday: '5', fr: '5', freitag: '5', 'الجمعة': '5', 'الجمعه': '5',
  sat: '6', saturday: '6', sa: '6', samstag: '6', 'السبت': '6',
};
const canonicalDayKey = (k: string): string => {
  const s = normalizeDigits(k.trim());
  if (s === '7') return '0';
  if (/^[0-6]$/.test(s)) return s;
  // R23R19: name-keyed day maps ('Mon', 'Mon.', 'الجمعه', German
  // 'Di') were dropped whole on restore.
  return DAY_NAME_TO_KEY[s.toLowerCase().replace(/\.$/, '')] || '';
};
const dayKeyField = (v: unknown): string => {
  const s = typeof v === 'number' && Number.isInteger(v) ? String(v)
    : (typeof v === 'string' ? v : '');
  return canonicalDayKey(s) || '0';
};
// Numeric-only (R23R6: a string count is junk, not a number to parse;
// R23R16: Arabic/Persian-digit spellings parse via finiteField).
const clampIntField = (v: unknown, min: number, max: number): number | undefined => {
  const n = finiteField(v) ?? NaN;
  return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : undefined;
};
// Team25: restored links/avatars are rendered as href/src in the
// app and the parent portal. Only http(s) (and data:image for
// avatars/backgrounds) may survive a restore — javascript:/file:
// and friends are dropped, as are absurdly long non-data URLs.
const safeHttpLink = (v: unknown): string | undefined => {
  if (typeof v !== 'string') return undefined;
  const t = v.trim();
  return /^https?:\/\/[^\s]{1,2048}$/i.test(t) ? t : undefined;
};
const safeAvatarUrl = (v: unknown): string | undefined => {
  if (typeof v !== 'string' || !v.trim()) return undefined;
  const t = v.trim();
  if (/^data:image\//i.test(t)) return t.length <= 4_000_000 ? t : undefined;
  return safeHttpLink(t);
};
// R23R11: legacy supervision/settings times ('7:30', '2:30 PM',
// Arabic digits + م, '7:5') failed the strict HH:MM gate and were
// silently replaced by defaults on restore — the teacher's actual
// arrival/period/working times changed without a word. Normalize
// the variants the app itself has written over the years; genuinely
// invalid values (25:00, 7:60, 13 PM) still fall back to defaults.
const hhMmField = (v: unknown): string | undefined => {
  if (typeof v !== 'string') return undefined;
  const t = normalizeDigits(v.trim());
  // R23R16: German dot notation ('7.30', optionally '7.30 Uhr').
  // R23R17: German markers (nachmittags/abends/morgens/vormittags).
  // R23R18: tanwin-after-alif (صباحاً, the keyboard spelling),
  // ظهراً/عصراً/ليلاً/فجراً and German mittags/nachts too.
  // R23R28: hour-only spellings ('6pm', '٥ م', '17 Uhr', '5 مساءً')
  // failed the minutes-required gate and fell back to defaults.
  const m = t.match(/^(\d{1,2})(?:[:.](\d{1,2}))?(?:\s*(?:Uhr\s*)?(AM|PM|A\.M\.?|P\.M\.?|بعد الضهر|بعد الظهر|منتصف الليل|نص الليل|صباحًا|صباحاً|صباحا|الصبح|مساءً|مساءاً|مساء|ظهراً|ظهرا|الضهر|عصراً|عصرا|ليلاً|ليلا|فجراً|فجرا|المغرب|مغرباً|العشاء|العشا|ص|م|nachmittags|abends|morgens|vormittags|mittags|nachts)?)?\.?$/i); // R23R19: p.m w/o dot + colloquial day-parts
  if (!m) return undefined;
  let hh = Number(m[1]);
  const mm = m[2] === undefined ? 0 : Number(m[2]);
  if (mm > 59) return undefined;
  const marker = (m[3] || '').toLowerCase();
  const isMidnight = marker.includes('منتصف الليل') || marker.includes('نص الليل');
  const isPm = !isMidnight && (marker.startsWith('p') || marker === 'م' || marker.startsWith('مساء')
    || marker.includes('ظهر') || marker.includes('ضهر') || marker.startsWith('عصر') || marker.startsWith('ليل')
    || marker.includes('مغرب') || marker.includes('عشا')
    || marker === 'nachmittags' || marker === 'abends'
    || marker === 'mittags' || marker === 'nachts');
  const isAm = isMidnight || marker.startsWith('a') || marker === 'ص' || marker.startsWith('صباح')
    || marker.includes('صبح') || marker.startsWith('فجر')
    || marker === 'morgens' || marker === 'vormittags';
  if (isPm || isAm) {
    if (hh < 1 || hh > 12) return undefined;
    if (isPm && hh < 12) hh += 12;
    if (isAm && hh === 12) hh = 0;
  } else if (hh > 23) return undefined;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
};

// R23R28: group/student schedule fields spread raw via ...g/...s —
// lowercase/Arabic/abbreviated/numeric scheduleDays, '5:00 PM'
// scheduleTime, Arabic-keyed scheduleDayTimes and junk schedules
// slots restored verbatim; time inputs and exact English day-name
// lookups miss them, so standing lessons silently fail to generate.
const ENGLISH_DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday',
  'Thursday', 'Friday', 'Saturday'];
const dayNameField = (v: unknown): string | undefined => {
  const s = typeof v === 'number' && Number.isInteger(v) ? String(v)
    : (typeof v === 'string' ? v : '');
  const key = canonicalDayKey(s);
  return key ? ENGLISH_DAY_NAMES[Number(key)] : undefined;
};
const scheduleDaysField = (v: unknown): string[] | undefined => {
  const raw = Array.isArray(v) ? v
    : (typeof v === 'string' && v.trim() ? v.split(/[,،]/) : undefined);
  if (!raw) return undefined;
  return [...new Set(raw.map(dayNameField).filter((d): d is string => !!d))];
};
const scheduleDayTimesField = (v: unknown): Record<string, string> | undefined => {
  if (!isPlainRecord(v)) return undefined;
  const out: Record<string, string> = {};
  for (const [day, time] of Object.entries(v)) {
    const name = dayNameField(day);
    const hm = hhMmField(time);
    if (name && hm) out[name] = hm;
  }
  return out;
};
const schedulesField = (v: unknown): Array<Record<string, any>> => {
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>();
  const out: Array<Record<string, any>> = [];
  for (const slot of v) {
    if (!isPlainRecord(slot)) continue;
    const day = dayNameField(slot.day);
    const time = hhMmField(slot.time);
    if (!day || !time || seen.has(`${day}|${time}`)) continue;
    seen.add(`${day}|${time}`);
    out.push({ ...slot, day, time });
  }
  return out;
};

/**
 * R23R4: supervision nested shapes. The top-level hodActionPlans
 * sanitizer rewrote the real StudentActionPlan shape (actionSteps /
 * weaknessAreas are string[]) into a singular string — every restore
 * permanently deleted the treatment steps and left actionSteps=''
 * for ActionPlansView/print .map/.join to crash on. The nested copy
 * under schoolSettings.actionPlans kept raw elements instead (object
 * entries crash React render + search .toLowerCase). One shared
 * sanitizer for both copies; legacy singular/string forms migrate.
 */
// R23R15: supervision timestamps in epoch SECONDS filed records in
// 1970 and far-future stamps misfiled by years — parseUpdatedAt
// scales/guards updatedAt, complaint/stage timestamps never did.
// NaN when unusable so callers fall back to their date/now.
const epochMsField = (v: unknown): number => {
  const n = typeof v === 'number' && Number.isFinite(v) ? v
    : (typeof v === 'string' && /^\d+(\.\d+)?$/.test(v.trim()) ? Number(v.trim()) : NaN);
  if (!Number.isFinite(n) || n <= 0) return NaN;
  const ms = n >= 1e9 && n < 1e11 ? Math.round(n * 1000) : n;
  return ms <= Date.now() + 5 * 60 * 1000 ? ms : NaN;
};
// R23R15: day-map keys in Arabic digits ('١') were dropped whole
// from presence/schedule/customDurations.
const dayMapKey = (k: string): string => normalizeDigits(k.trim());
const stringArrayField = (v: unknown): string[] => {
  if (Array.isArray(v)) return v.filter((x): x is string => typeof x === 'string');
  if (typeof v === 'string' && v.trim()) return [v];
  return [];
};
// R23R29: homeworkAssignments/Submissions, groupWeeklySessions,
// zoomMeetingRecords/History and grainRecordingMatches were the
// last dedupe-only raw collections — variant deleted/archived
// flags resurrected or hid live rows, padded reference ids broke
// every lookup, enum spellings ('Closed'/'Biweekly_B'/'Confirmed')
// missed exact consumers, javascript: links and boolean counts
// (invented 1) restored verbatim, id-less rows never deduped.
// Type the known fields; unknown fields ride along via spread.
const numField = (v: unknown): number | undefined => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = parseHumanNumber(v);
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined; // boolean/object never invents a number
};
const clampNumField = (v: unknown, min: number, max: number): number | undefined => {
  const n = numField(v);
  return n === undefined ? undefined : Math.max(min, Math.min(max, n));
};
const boolishField = (v: unknown): boolean | undefined => {
  if (deletedFlag(v)) return true;
  if (v === false || v === 0) return false;
  if (typeof v === 'string'
    && ['false', 'no', 'off', 'n', '0'].includes(v.trim().toLowerCase())) return false;
  return undefined;
};
// R23R30: numeric-id rows regenerated ids in every collection
// that still used the string-only ternary (supervision included)
// and numeric references dropped to '' — legacy numeric-id
// backups restored with every link broken. refField is the one
// id/reference reading (numeric kept as its string).
const refField = (v: unknown): string | undefined => {
  if (typeof v === 'string' && v.trim()) return v.trim();
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return undefined;
};
const tzField = (v: unknown): string | undefined => {
  const tz = strField(v)?.trim();
  if (!tz) return undefined;
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: tz })
      .resolvedOptions().timeZone;
  } catch { return undefined; }
};
const rawRowBase = (x: any, prefix: string, i: number,
  refKeys: string[]): any => {
  const state = normalizeArchivedState(x);
  const out: any = {
    ...x,
    id: refField(x.id) || `${prefix}_imp_${i}`,
    deleted: deletedRecordFlag(x),
  };
  if (state.archived) out.archived = true;
  else if ('archived' in x || 'isArchived' in x) out.archived = false;
  if ('isArchived' in x) out.isArchived = state.archived;
  // Junk stamps are not tombstones (deletedAt:'undefined').
  const junkStamp = (v: unknown): boolean => typeof v === 'string'
    && ['0', 'false', 'null', 'undefined', ''].includes(v.trim().toLowerCase());
  if (!out.deleted && junkStamp(x.deletedAt)) out.deletedAt = undefined;
  if (!state.archived && junkStamp(x.archivedAt)) out.archivedAt = undefined;
  for (const k of refKeys) if (k in x) out[k] = refField(x[k]);
  if ('updatedAt' in x) {
    out.updatedAt = parseUpdatedAt(x.updatedAt, 0) || undefined;
  }
  return out;
};
const rawRows = (raw: unknown): any[] | undefined => Array.isArray(raw)
  ? raw.filter((x: any) => x && typeof x === 'object' && !Array.isArray(x))
  : undefined;

const sanitizeHomeworkAssignments = (raw: unknown): any[] | undefined => {
  const rows = rawRows(raw);
  if (!rows) return undefined;
  return dedupeById(rows.map((x: any, i: number) => {
    const base = rawRowBase(x, 'hw', i,
      ['groupId', 'setId', 'courseLessonId', 'ownerUid', 'shortId',
        'originalShortId', 'shareToken']);
    const archived = base.archived === true
      || (typeof x.status === 'string'
        && x.status.trim().toLowerCase() === 'archived');
    if (archived) base.archived = true;
    let status = enumField(x.status, ['active', 'closed', 'deleted'] as const,
      'active', { 'مغلق': 'closed', 'مغلقة': 'closed', 'محذوف': 'deleted',
        'محذوفة': 'deleted', 'نشط': 'active', 'نشطة': 'active',
        archived: 'closed', revoked: 'closed', inactive: 'closed' });
    const isActive = !base.deleted && !archived
      && boolishField(x.isActive) !== false && status === 'active';
    if (base.deleted) status = 'deleted';
    else if (!isActive && status === 'active') status = 'closed';
    return {
      ...base,
      title: strField(x.title) ?? '',
      status,
      isActive,
      audienceMode: optEnumField(x.audienceMode, ['open', 'group'] as const,
        { 'مفتوح': 'open', 'مجموعة': 'group', group_mode: 'group' }),
      contentSource: optEnumField(x.contentSource,
        ['vocab', 'verb', 'mixed', 'grammar', 'course_lesson'] as const,
        { verbs: 'verb', vocabulary: 'vocab', words: 'vocab' }),
      flowMode: optEnumField(x.flowMode,
        ['teacher_then_quiz', 'quiz_only'] as const),
      blooketMode: optEnumField(x.blooketMode,
        ['gold_quest', 'tower_energy', 'classic_quiz'] as const),
      verbSubjectPoolMode: optEnumField(x.verbSubjectPoolMode,
        ['pronouns_and_names', 'pronouns_only'] as const),
      questionCount: clampNumField(x.questionCount, 0, 10000),
      targetQuestionCount: clampNumField(x.targetQuestionCount, 0, 10000),
      timeLimitMinutes: clampNumField(x.timeLimitMinutes, 0, 10000),
      maxAttempts: clampNumField(x.maxAttempts, 0, 10000),
      allowReplay: boolishField(x.allowReplay),
      includeGrammarStudy: boolishField(x.includeGrammarStudy),
      cloudSynced: boolishField(x.cloudSynced),
      cloudCreatePending: boolishField(x.cloudCreatePending),
      deadline: isoDateField(x.deadline) || undefined,
      dueDate: isoDateField(x.dueDate) || undefined,
      manualReopenedAt: numField(x.manualReopenedAt),
      groupName: strField(x.groupName),
      selectedItemIds: Array.isArray(x.selectedItemIds)
        ? [...new Set(stringArrayField(x.selectedItemIds)
            .map((s) => s.trim()).filter(Boolean))] : undefined,
      selectedGrammarExerciseIds: Array.isArray(x.selectedGrammarExerciseIds)
        ? [...new Set(stringArrayField(x.selectedGrammarExerciseIds)
            .map((s) => s.trim()).filter(Boolean))] : undefined,
      selectedVerbGroupIds: Array.isArray(x.selectedVerbGroupIds)
        ? [...new Set(stringArrayField(x.selectedVerbGroupIds)
            .map((s) => s.trim()).filter(Boolean))] : undefined,
      selectedVerbIds: Array.isArray(x.selectedVerbIds)
        ? [...new Set(stringArrayField(x.selectedVerbIds)
            .map((s) => s.trim()).filter(Boolean))] : undefined,
      allowedGameModes: Array.isArray(x.allowedGameModes)
        ? stringArrayField(x.allowedGameModes) : undefined,
      assignedStudents: Array.isArray(x.assignedStudents)
        ? x.assignedStudents
            .filter((s: any) => s && typeof s === 'object' && !Array.isArray(s))
            .map((s: any) => ({
              ...s,
              id: refField(s.id),
              studentId: refField(s.studentId),
              groupId: refField(s.groupId),
              name: strField(s.name),
              code: strField(s.code),
              deleted: deletedRecordFlag(s),
              archived: normalizeArchivedState(s).archived,
            }))
        : undefined,
    };
  }));
};

const sanitizeHomeworkSubmissions = (raw: unknown): any[] | undefined => {
  const rows = rawRows(raw);
  if (!rows) return undefined;
  return dedupeById(rows.map((x: any, i: number) => {
    const base = rawRowBase(x, 'sub', i,
      ['assignmentId', 'studentId', 'participantId', 'groupId', 'ownerUid']);
    return {
      ...base,
      assignmentTitle: strField(x.assignmentTitle),
      groupName: strField(x.groupName),
      studentName: strField(x.studentName) ?? '',
      audienceMode: optEnumField(x.audienceMode, ['open', 'group'] as const,
        { 'مفتوح': 'open', 'مجموعة': 'group', group_mode: 'group' }),
      status: optEnumField(x.status, ['in_progress', 'completed'] as const,
        { done: 'completed', finished: 'completed', 'مكتمل': 'completed',
          'تم': 'completed', 'قيد_التنفيذ': 'in_progress',
          'جارٍ': 'in_progress', started: 'in_progress' }),
      attemptNumber: clampNumField(x.attemptNumber, 1, 10000),
      timeSpentSeconds: clampNumField(x.timeSpentSeconds, 0, 10000000),
      totalQuestions: clampNumField(x.totalQuestions, 0, 10000),
      correctAnswersCount: clampNumField(x.correctAnswersCount, 0, 10000),
      scorePercentage: clampNumField(x.scorePercentage, 0, 100),
      score: clampNumField(x.score, 0, 1000000),
      accuracy: clampNumField(x.accuracy, 0, 100),
      accuracyPercent: clampNumField(x.accuracyPercent, 0, 100),
      goldEarned: clampNumField(x.goldEarned, 0, 1000000),
      xpEarned: clampNumField(x.xpEarned, 0, 1000000),
      maxStreak: clampNumField(x.maxStreak, 0, 10000),
      completedStudyPhase: boolishField(x.completedStudyPhase),
      cloudSynced: boolishField(x.cloudSynced),
      startedAt: strField(x.startedAt),
      completedAt: strField(x.completedAt),
      responses: Array.isArray(x.responses)
        ? x.responses
            .filter((r: any) => r && typeof r === 'object' && !Array.isArray(r))
            .map((r: any) => ({
              ...r,
              questionId: refField(r.questionId),
              isCorrect: boolishField(r.isCorrect) ?? false,
              timeSpentSeconds: clampNumField(r.timeSpentSeconds, 0, 10000000),
            }))
        : undefined,
    };
  }));
};

const sanitizeGroupWeeklySessions = (raw: unknown): any[] | undefined => {
  const rows = rawRows(raw);
  if (!rows) return undefined;
  return dedupeById(rows.map((x: any, i: number) => {
    const base = rawRowBase(x, 'gws', i,
      ['groupId', 'zoomMeetingRecordId', 'zoomMeetingId',
        'googleCalendarEventId', 'googleCalendarIcalUid']);
    const weekdayName = dayNameField(x.weekday)
      || dayNameField(x.weekdayName);
    return {
      ...base,
      groupNameSnapshot: strField(x.groupNameSnapshot),
      weekday: weekdayName ? ENGLISH_DAY_NAMES.indexOf(weekdayName)
        : undefined,
      weekdayName,
      startTime: hhMmField(x.startTime),
      durationMinutes: clampNumField(x.durationMinutes, 1, 1440),
      timezone: tzField(x.timezone),
      recurrence: recurrenceField(x.recurrence),
      sessionCode: strField(x.sessionCode)?.trim(),
      standardizedTitle: strField(x.standardizedTitle),
      zoomJoinUrl: safeHttpLink(x.zoomJoinUrl),
      zoomPasscode: strField(x.zoomPasscode),
      zoomHostEmail: strField(x.zoomHostEmail)?.trim(),
      meetingSource: optEnumField(x.meetingSource,
        ['zoom_api', 'manual', 'legacy_migrated'] as const,
        { zoom: 'zoom_api', api: 'zoom_api', legacy: 'legacy_migrated',
          migrated: 'legacy_migrated' }),
      syncState: optEnumField(x.syncState,
        ['pending', 'synced', 'needs_update', 'error', 'manual_only',
          'manual'] as const,
        { 'تمت_المزامنة': 'synced', 'قيد_الانتظار': 'pending' }),
      sessionMode: optEnumField(x.sessionMode, ['online', 'offline'] as const,
        { zoom: 'online', meet: 'online', 'أونلاين': 'online',
          'اونلاين': 'online', 'حضوري': 'offline', in_person: 'offline',
          onsite: 'offline' }),
      locationAddress: strField(x.locationAddress),
      calendarEventUid: strField(x.calendarEventUid)?.trim(),
      calendarSyncStatus: optEnumField(x.calendarSyncStatus,
        ['not_synced', 'synced', 'needs_update', 'error'] as const),
      planWarning40Min: boolishField(x.planWarning40Min),
      lastError: strField(x.lastError),
      lastSyncError: strField(x.lastSyncError),
      calendarSyncError: strField(x.calendarSyncError),
    };
  }));
};

const sanitizeZoomMeetingRecords = (raw: unknown): any[] | undefined => {
  const rows = rawRows(raw);
  if (!rows) return undefined;
  return dedupeById(rows.map((x: any, i: number) => {
    const base = rawRowBase(x, 'zmr', i,
      ['sessionId', 'groupId', 'zoomMeetingId', 'supersededByMeetingId']);
    let status = optEnumField(x.status,
      ['active', 'outdated', 'replaced', 'superseded', 'deleted'] as const,
      { 'محذوف': 'deleted', 'نشط': 'active', 'مستبدل': 'replaced',
        'قديم': 'outdated' });
    if (status === 'deleted') base.deleted = true;
    else if (base.deleted) status = 'deleted';
    return {
      ...base,
      status,
      joinUrl: safeHttpLink(x.joinUrl),
      meetingPasscode: strField(x.meetingPasscode),
      topic: strField(x.topic),
      startTime: hhMmField(x.startTime),
      durationMinutes: clampNumField(x.durationMinutes, 1, 1440),
      timezone: tzField(x.timezone),
      meetingType: numField(x.meetingType) === 8 ? 8 : undefined,
      recurrenceWeeklyDay: clampNumField(x.recurrenceWeeklyDay, 1, 7),
      recurrenceRepeatInterval: numField(x.recurrenceRepeatInterval) === 2
        ? 2 : (numField(x.recurrenceRepeatInterval) === 1 ? 1 : undefined),
      hostEmail: strField(x.hostEmail)?.trim(),
      planWarning40Min: boolishField(x.planWarning40Min),
      syncedAt: strField(x.syncedAt),
    };
  }));
};

const sanitizeZoomMeetingHistory = (raw: unknown): any[] | undefined => {
  const rows = rawRows(raw);
  if (!rows) return undefined;
  return dedupeById(rows.map((x: any, i: number) => ({
    ...rawRowBase(x, 'zmh', i,
      ['sessionId', 'groupId', 'previousZoomMeetingId',
        'newZoomMeetingId']),
    action: optEnumField(x.action,
      ['created', 'created_by_zoom', 'verified_existing',
        'migrated_replace', 'replaced_by_migration', 'manual_override',
        'schedule_changed', 'group_renamed', 'regenerated', 'unlinked',
        'cleanup_archived', 'cleanup_rebuilt'] as const),
    previousJoinUrl: safeHttpLink(x.previousJoinUrl),
    newJoinUrl: safeHttpLink(x.newJoinUrl),
    previousTopic: strField(x.previousTopic),
    newTopic: strField(x.newTopic),
    reason: strField(x.reason),
    recordedAt: strField(x.recordedAt),
  })));
};

const sanitizeGrainRecordingMatches = (raw: unknown): any[] | undefined => {
  const rows = rawRows(raw);
  if (!rows) return undefined;
  return dedupeById(rows.map((x: any, i: number) => ({
    ...rawRowBase(x, 'grm', i,
      ['recordingId', 'grainRecordingId', 'zoomMeetingId', 'sessionId',
        'lessonId', 'matchedLessonId', 'groupId', 'matchedGroupId',
        'matchedZoomMeetingId']),
    grainRecordingTitle: strField(x.grainRecordingTitle),
    grainRecordingUrl: safeHttpLink(x.grainRecordingUrl),
    sessionCode: strField(x.sessionCode)?.trim(),
    matchTier: optEnumField(x.matchTier,
      ['zoom_meeting_id', 'meet_code', 'standardized_topic',
        'date_and_session', 'calendar_uid', 'metadata_heuristic'] as const),
    confidenceLevel: optEnumField(x.confidenceLevel,
      ['high', 'medium', 'low'] as const,
      { 'عالية': 'high', 'متوسطة': 'medium', 'منخفضة': 'low' }),
    confidenceScore: clampNumField(x.confidenceScore, 0, 100),
    matchedTopic: strField(x.matchedTopic),
    status: optEnumField(x.status,
      ['auto_assigned', 'auto_matched', 'suggested', 'confirmed',
        'rejected'] as const,
      { 'مؤكد': 'confirmed', 'مرفوض': 'rejected', 'مقترح': 'suggested' }),
    reasons: Array.isArray(x.reasons)
      ? stringArrayField(x.reasons).map((s) => s.trim()).filter(Boolean)
      : [],
    matchedAt: strField(x.matchedAt),
    evaluatedAt: strField(x.evaluatedAt),
  })));
};

export function sanitizeActionPlanRecord(a: any, idx: number): StudentActionPlan {
  const weakness = stringArrayField(a.weaknessAreas);
  return {
    ...a,
    id: refField(a.id) || `ap_imp_${idx}`,
    studentId: refField(a.studentId) || '',
    studentNameAr: strField(a.studentNameAr) || strField(a.studentName) || '',
    studentNameEn: strField(a.studentNameEn) || '',
    gradeClass: strField(a.gradeClass) || strField(a.className) || '',
    className: strField(a.className),
    teacherId: refField(a.teacherId) || '',
    teacherName: strField(a.teacherName) || '',
    weaknessAreas: weakness.length > 0 ? weakness : stringArrayField(a.weaknessArea),
    actionSteps: stringArrayField(a.actionSteps),
    startDate: isoDateField(a.startDate) || formatLocalDate(), // R23R13
    term: normalizeTermValue(a.term), // R23R19: only supervision term never normalized
    // R23R17: padded ' resolved ' restored ACTIVE.
    // R23R20: closed/done/مغلق/تم الحل restored ACTIVE too.
    // R23R21: completed/finished, German erledigt/abgeschlossen
    // and منجز/مكتمل too.
    status: ['RESOLVED', 'CLOSED', 'DONE', 'COMPLETED', 'FINISHED',
      'ERLEDIGT', 'ABGESCHLOSSEN', 'مغلق', 'تم الحل', 'تم الإغلاق', 'منجز', 'مكتمل',
      'تم', 'منتهية', 'مغلقة', 'انتهت', 'تم الانتهاء', 'انتهى', 'أغلقت', 'تمت', 'أنجزت', 'تم إنجازها',
      // R23R30: تم حلها/منجزة/مكتملة/اكتملت/تم إغلاقها/تم إنهاؤها/حلت
      // restored ACTIVE.
      'تم حلها', 'منجزة', 'مكتملة', 'اكتملت', 'تم إغلاقها', 'تم إنهاؤها', 'حلت',
      // R23R31: اكتمل/أنجز/أغلق/حُلت forms restored ACTIVE.
      'اكتمل', 'أنجز', 'تم إنجازه', 'أغلق', 'حُلت', 'تم حل المشكلة',
      'انتهت المتابعة', 'أتمت', 'اكتملت الخطة',
      // R23R34: تم التنفيذ/نفذت/umgesetzt restored ACTIVE.
      'تم التنفيذ', 'نفذت', 'UMGESETZT', 'خلصت', 'FERTIGGESTELLT',
      // R23R36: أنجزتها/خلصناها/fertig/تم إنجاز الخطة restored ACTIVE.
      'أنجزتها', 'خلصناها', 'FERTIG', 'تم إنجاز الخطة',
      // R23R37: خلصتها/أنهيتها restored ACTIVE.
      'خلصتها', 'أنهيتها',
      // R23R38: أنجزناها/كملناها restored ACTIVE.
      'أنجزناها', 'تم إنجازها بنجاح', 'انتهينا منها', 'كملناها',
      'أكملتها',
      // R23R38b: أنهيناها/كملتها/تم تنفيذها/durchgeführt ACTIVE.
      'أنهيناها', 'كملتها', 'تم تنفيذها', 'نفذناها',
      // R23R39: أنجزناه/أكملناه/خلصناه/انتهينا منه/تم تنفيذ
      // الخطة/نفذتها restored ACTIVE.
      'أنجزناه', 'أكملناه', 'خلصناه', 'انتهينا منه',
      'تم تنفيذ الخطة', 'نفذتها',
      // R23R40: أنجزناها بالكامل/كملناه/أنهيناه/تم إنجازه
      // بالكامل/fertiggestellt worden restored ACTIVE.
      'أنجزناها بالكامل', 'كملناه', 'أنهيناه',
      'تم إنجازه بالكامل', 'FERTIGGESTELLT WORDEN',
      'ABGESCHLOSSEN UND UMGESETZT',
      // R23R41: خلصنا/تم تنفيذه restored ACTIVE.
      'خلصنا', 'تم تنفيذه',
      // R23R42: تم تنفيذ الخطة بالكامل/أنجزنا الخطة/abgeschlossen
      // und erledigt restored ACTIVE.
      'تم تنفيذ الخطة بالكامل', 'أنجزنا الخطة',
      'ABGESCHLOSSEN UND ERLEDIGT',
      // R23R43: أنجزت الخطة/تم إنجاز الخطة/Plan abgeschlossen/
      // vollständig umgesetzt/نفذنا الخطة restored ACTIVE.
      'أنجزت الخطة', 'تم إنجاز الخطة', 'PLAN ABGESCHLOSSEN',
      'VOLLSTÄNDIG UMGESETZT', 'نفذنا الخطة',
      // R23R44: Ziele erreicht/حققت أهدافها restored ACTIVE.
      'ZIELE ERREICHT', 'حققت أهدافها',
      // R23R45: أهدافها تحققت/Alle Ziele erreicht/اكتملت بنجاح
      // restored ACTIVE.
      'أهدافها تحققت', 'ALLE ZIELE ERREICHT', 'اكتملت بنجاح',
      // R23R46: انتهت بنجاح/خلصت بنجاح/erfolgreich
      // abgeschlossen/Ziele vollständig erreicht ACTIVE.
      'انتهت بنجاح', 'خلصت بنجاح',
      'ERFOLGREICH ABGESCHLOSSEN',
      'ZIELE VOLLSTÄNDIG ERREICHT',
      // R23R47: اكتملت الأهداف/goals achieved/أنجزت بنجاح/
      // completed successfully restored ACTIVE.
      'اكتملت الأهداف', 'تحققت الأهداف', 'GOALS ACHIEVED',
      'OBJECTIVES MET', 'تم تحقيق الهدف', 'أنجزت بنجاح',
      'COMPLETED SUCCESSFULLY', 'FINISHED SUCCESSFULLY',
      'انتهت الخطة', // R23R48 انتهت الخطة restored ACTIVE
      // R23R49: اكتملت الخطة بنجاح/plan completed restored ACTIVE.
      'اكتملت الخطة بنجاح', 'تم تنفيذها بالكامل',
      'PLAN COMPLETED', 'FULLY IMPLEMENTED',
      'VOLLSTÄNDIG DURCHGEFÜHRT', 'أنجزت الخطة بالكامل',
      'خلصت الخطة',
      // R23R50: أنجزت بالكامل/done and dusted restored ACTIVE.
      'أنجزت بالكامل', 'DONE AND DUSTED', 'خلصت تماما',
      'تمت بنجاح',
      // R23R51: انتهت تماما/fertig erledigt/all done/تمت
      // المهمة/task done restored ACTIVE.
      'انتهت تماما', 'FERTIG ERLEDIGT', 'ALL DONE',
      'تم إنجازها بالكامل', 'COMPLETED FULLY', 'تمت المهمة',
      'AUFGABE ERLEDIGT', 'TASK DONE', 'FINISHED COMPLETELY',
      // R23R52: خلصت المهمة/job done restored ACTIVE.
      'خلصت المهمة', 'أنهيت المهمة', 'تم تنفيذ المهمة',
      'MISSION ACCOMPLISHED', 'WORK COMPLETED', 'JOB DONE',
      'اكتملت تماما', 'المهمة خلصت', 'AUFGABE ABGESCHLOSSEN',
      // R23R53: المهمة انتهت/task finished/تم إنجاز المهمة
      // restored ACTIVE.
      'المهمة انتهت', 'TASK FINISHED', 'تم إنجاز المهمة',
      // R23R54: انتهت المهمة/task completed/أنجزت المهمة/
      // action completed restored ACTIVE.
      'انتهت المهمة', 'TASK COMPLETED', 'أنجزت المهمة',
      'ACTION COMPLETED',
      // R23R55: action done/أنجز المهمة/completed task/
      // finished task/خلصنا المهمة/المهمة خلصت خلاص/task
      // is done/action is complete/Aufgabe ist erledigt/
      // انجزنا المهمة restored ACTIVE.
      'ACTION DONE', 'أنجز المهمة', 'COMPLETED TASK',
      'FINISHED TASK', 'خلصنا المهمة', 'المهمة خلصت خلاص',
      'TASK IS DONE', 'ACTION IS COMPLETE',
      'AUFGABE IST ERLEDIGT', 'انجزنا المهمة',
      // R23R56: action finished/المهمة أنجزت/task
      // accomplished/mission done/خلصنا الشغل/Arbeit
      // erledigt/Aufgabe fertig/تم إنجاز العمل ACTIVE.
      'ACTION FINISHED', 'المهمة أنجزت',
      'TASK ACCOMPLISHED', 'MISSION DONE', 'خلصنا الشغل',
      'الشغل خلص', 'ARBEIT ERLEDIGT', 'AUFGABE FERTIG',
      'ACTION ACCOMPLISHED', 'تم إنجاز العمل', 'العمل أنجز',
      // R23R57: الشغلانة خلصت/اتعملت خلاص/erledigt und
      // fertig/executed already/task wrapped up/wrapped
      // up/انتهينا من الشغل restored ACTIVE.
      'الشغلانة خلصت', 'اتعملت خلاص', 'ERLEDIGT UND FERTIG',
      'EXECUTED ALREADY', 'TASK WRAPPED UP', 'WRAPPED UP',
      'انتهينا من الشغل', 'انتهينا', 'نفذنا',
      'DONE ALREADY', 'ALREADY DONE', 'COMPLETED ALREADY',
      'انتهى الشغل', // R23R58 انتهينا/done already restored ACTIVE
      // R23R59: أنجزنا/finished already/work done/خلص
      // الشغل restored ACTIVE.
      'أنجزنا', 'تم الإنجاز', 'FINISHED ALREADY', 'ALREADY FINISHED', 'WORK DONE', 'خلص الشغل', 'خلصنا منه',
      'اكتمل العمل', 'العمل اكتمل', 'WORK IS DONE',
      'تم إكمال العمل', 'أكملنا العمل', 'ARBEIT FERTIG', // R23R60 اكتمل العمل/work is done restored ACTIVE
      'تمت الخطة', 'الخطة اكتملت', 'العمل انتهى', 'انتهى العمل', 'الخطة خلصت', 'WORK FINISHED', 'ALLES ERLEDIGT', 'أنجز العمل', // R23R61 تمت الخطة/العمل انتهى restored ACTIVE
      'DURCHGEFÜHRT', 'PLAN DONE', 'تنفيذ الخطة تم', 'الخطة أنجزت', 'PLAN FINISHED', 'PLAN ERLEDIGT', 'خلصنا الخطة', 'PLAN FERTIG', 'COMPLETED PLAN', 'أنهينا الخطة', 'الخطة انتهت', 'PLAN COMPLETE', 'FERTIG MIT DEM PLAN', 'انتهينا من الخطة', 'أكملنا الخطة', 'PLAN IS DONE', 'PLAN IS COMPLETE', 'PLAN IS FINISHED', 'PLAN IST FERTIG', 'DIE PLAN IST FERTIG', 'PLAN WURDE ABGESCHLOSSEN', 'أُنجزت الخطة', 'انجزت الخطة', 'تم إكمال الخطة', 'PLAN EXECUTED', 'EXECUTION COMPLETE', 'FULLY DONE', 'VOLLSTÄNDIG ERLEDIGT', 'KOMPLETT FERTIG', 'GANZ FERTIG', 'أنهيت الخطة', 'أكملت الخطة', 'TASK COMPLETE', 'تم الانتهاء من الخطة', 'تم إنهاء الخطة', 'MISSION COMPLETE', 'WORK COMPLETE', 'PLAN ACCOMPLISHED', 'GOAL ACHIEVED', 'TARGET REACHED', 'ZIEL ERREICHT', 'GOAL COMPLETED', 'GOAL REACHED', 'ZIEL FERTIG', 'OBJECTIVE COMPLETED', 'هدف تحقق', 'OBJECTIVE ACHIEVED', 'تحقق الهدف', 'TARGET MET', 'ZIEL ERFÜLLT', 'OBJECTIVE MET', 'TARGET ACHIEVED', 'GOAL MET', 'OBJECTIVE FULFILLED', 'TARGET FULFILLED',
      // R23R76: the plan is finished/done, plan/the plan
      // is ready, der plan ist fertig counted ACTIVE.
      'THE PLAN IS FINISHED', 'THE PLAN IS DONE',
      'PLAN IS READY', 'THE PLAN IS READY',
      'DER PLAN IST FERTIG'] // R23R75 objective met/target achieved/goal met/objective/target fulfilled ACTIVE // R23R74 objective achieved/تحقق الهدف/target met/ziel erfüllt ACTIVE // R23R73 goal reached/ziel fertig/objective completed/هدف تحقق ACTIVE // R23R72 target reached/ziel erreicht/goal completed ACTIVE // R23R71 plan accomplished/goal achieved ACTIVE // R23R70 تم إنهاء الخطة/mission/work complete ACTIVE // R23R69 أنهيت/أكملت الخطة/task complete/تم الانتهاء من الخطة ACTIVE // R23R68 أُنجزت/انجزت/تم إكمال الخطة/plan executed/fully done ACTIVE // R23R67 انتهينا/أكملنا الخطة/plan is done/complete/finished/ist fertig ACTIVE // R23R66 أنهينا الخطة/الخطة انتهت/plan complete/fertig mit dem Plan ACTIVE; R23R65 خلصنا الخطة/plan fertig/completed plan ACTIVE; R23R64 plan erledigt ACTIVE; R23R63 الخطة أنجزت/plan finished ACTIVE; R23R62 plan done/تنفيذ الخطة تم ACTIVE
      .includes(String(a.status || '').trim().toUpperCase()) ? 'RESOLVED' : 'ACTIVE',
    weeklyLogs: (Array.isArray(a.weeklyLogs) ? a.weeklyLogs : [])
      .filter((l: any) => isPlainRecord(l))
      .map((l: any) => ({
        ...l,
        weekNumber: clampIntField(l.weekNumber, 1, 60) ?? 1, // R23R13
        logDate: isoDateField(l.logDate),
        // R23R19: non-enum progress spellings kept verbatim.
        progress: typeof l.progress === 'string' && l.progress.includes('ملحوظ')
          ? 'تحسن ملحوظ (تم الإغلاق)'
          : (typeof l.progress === 'string' && l.progress.includes('تدريجي')
            ? 'تحسن تدريجي بسيط' : 'لم يتحسن'),
        notes: strField(l.notes)
      })),
    reportedAsResolved: optBoolField(a.reportedAsResolved), // R23R14
    updatedAt: parseUpdatedAt(a.updatedAt),
    deleted: deletedRecordFlag(a)
  } as StudentActionPlan;
}
/** R23R4: stage-follow-up teacher rows were raw — a null row crashed
 *  the stage print, and string "counts" interpolated unescaped into
 *  its HTML (stored XSS via a crafted backup). Type every field. */
function sanitizeTeacherStageEvaluation(td: any): any {
  // R23R15: negative counts / a 999 average printed verbatim.
  const num = (v: unknown) => Math.max(0, finiteField(v) ?? 0);
  const avgScore = (() => {
    const rawAvg = finiteField(td.visitsAvgScore)
      ?? (typeof td.visitsAvgScore === 'string' && /^\d+(\.\d+)?$/.test(td.visitsAvgScore.trim())
        ? Number(td.visitsAvgScore.trim()) : undefined);
    return rawAvg === undefined ? 0 : Math.max(0, Math.min(75, rawAvg));
  })();
  return {
    ...td,
    teacherId: refField(td.teacherId) || '',
    teacherName: strField(td.teacherName) || '',
    assignedClasses: stringArrayField(td.assignedClasses),
    totalSessions: num(td.totalSessions),
    visitsCount: num(td.visitsCount),
    visitsAvgScore: avgScore,
    complaintsCount: num(td.complaintsCount),
    curriculumAdherence: strField(td.curriculumAdherence),
    bookletChecking: strField(td.bookletChecking),
    classroomManagement: strField(td.classroomManagement),
    punctuality: strField(td.punctuality),
    complaintsStatus: strField(td.complaintsStatus),
    customNotes: strField(td.customNotes),
    absencesCount: finiteField(td.absencesCount) === undefined ? undefined : Math.max(0, finiteField(td.absencesCount)!),
    lateArrivalsCount: finiteField(td.lateArrivalsCount) === undefined ? undefined : Math.max(0, finiteField(td.lateArrivalsCount)!),
    earlyLeavesCount: finiteField(td.earlyLeavesCount) === undefined ? undefined : Math.max(0, finiteField(td.earlyLeavesCount)!),
    delayMinutes: finiteField(td.delayMinutes) === undefined ? undefined : Math.max(0, finiteField(td.delayMinutes)!),
    disciplineScore: finiteField(td.disciplineScore) === undefined ? undefined : Math.max(0, finiteField(td.disciplineScore)!)
  };
}
function sanitizeGradesContent(v: unknown): any[] {
  return (Array.isArray(v) ? v : [])
    .filter((g: any) => isPlainRecord(g))
    .map((g: any) => ({
      ...g,
      gradeName: strField(g.gradeName) || '',
      ka: strField(g.ka), s1: strField(g.s1), s2: strField(g.s2),
      ha: strField(g.ha), quiz: strField(g.quiz), hinweis: strField(g.hinweis)
    }));
}

/**
 * R23R6: top-level hodComplaints typed only legacy fields
 * (studentName/description/date/status) while the real Complaint
 * fields (studentNameAr/reason/actionTaken/…) spread raw — an object
 * value crashed the complaints search (.toLowerCase) and render.
 * The nested schoolSettings.complaints copy typed them but missed
 * studentId/className/weeklyReport*. One shared sanitizer for both.
 */
const COMPLAINT_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];
// R23R20: an Arabic month name (أكتوبر) or numeric-string month
// ('3' / '٣') was ignored and the complaint misfiled to the
// resolved date's month.
const COMPLAINT_MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const complaintMonthField = (v: unknown): string | undefined => {
  if (typeof v === 'number' && v >= 1 && v <= 12) return COMPLAINT_MONTHS[v - 1];
  if (typeof v !== 'string') return undefined;
  const t = v.trim();
  const en = COMPLAINT_MONTHS.find((m) => m.toLowerCase() === t.toLowerCase());
  if (en) return en;
  const arIdx = COMPLAINT_MONTHS_AR.indexOf(t);
  if (arIdx >= 0) return COMPLAINT_MONTHS[arIdx];
  // R23R21: abbreviated (Oct/Sept), German (Oktober/März),
  // hamza-less Arabic (اكتوبر) and yyyy-mm / mm-yyyy months were
  // ignored and the complaint misfiled to the date's month.
  const lower = t.toLowerCase().replace(/\.$/, '');
  const abbrev: Record<string, number> = {
    jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7,
    sep: 8, sept: 8, oct: 9, nov: 10, dec: 11,
    januar: 0, februar: 1, märz: 2, maerz: 2, mai: 4, juni: 5,
    juli: 6, oktober: 9, dezember: 11,
  };
  if (abbrev[lower] !== undefined) return COMPLAINT_MONTHS[abbrev[lower]];
  const arFolded = COMPLAINT_MONTHS_AR
    .findIndex((m) => m.replace(/[إأآ]/g, 'ا') === t.replace(/[إأآ]/g, 'ا'));
  if (arFolded >= 0) return COMPLAINT_MONTHS[arFolded];
  const ym = normalizeDigits(t).match(/^(?:\d{4}[-/](\d{1,2})|(\d{1,2})[-/]\d{4})$/);
  if (ym) {
    const mNum = Number(ym[1] ?? ym[2]);
    if (mNum >= 1 && mNum <= 12) return COMPLAINT_MONTHS[mNum - 1];
  }
  const num = Number(normalizeDigits(t));
  return /^\d{1,2}$/.test(normalizeDigits(t)) && num >= 1 && num <= 12
    ? COMPLAINT_MONTHS[num - 1] : undefined;
};
export function sanitizeComplaintRecord(c: any, idx: number): Complaint {
  // R23R12: a junk/impossible timestamp was kept verbatim and month
  // fell back to the CURRENT month, misfiling the complaint in
  // month filters/reports. Resolve one valid instant (timestamp,
  // then legacy date, then now) and derive date/month from it;
  // a valid explicit month still wins.
  const epochMs = epochMsField(c.timestamp);
  const tsMs = Number.isFinite(epochMs)
    ? epochMs
    : (typeof c.timestamp === 'string' && normalizeDateToISO(c.timestamp.slice(0, 10))
      && Number.isFinite(Date.parse(c.timestamp))
      && Date.parse(c.timestamp) <= Date.now() + 5 * 60 * 1000
      ? Date.parse(c.timestamp) : NaN);
  const dateIso = typeof c.date === 'string' ? normalizeDateToISO(c.date) : '';
  const resolved = Number.isFinite(tsMs)
    ? new Date(tsMs)
    : (dateIso ? new Date(`${dateIso}T12:00:00`) : new Date());
  const resolvedDate = dateIso || formatLocalDate(resolved);
  return {
    ...c,
    id: refField(c.id) || `comp_imp_${idx}`,
    // R23R20: a padded / hyphenated direction flipped the complaint.
    // R23R21: arrow (student->teacher) and Arabic (طالب إلى معلم)
    // directions flipped it too — student named before teacher wins.
    direction: (() => {
      const raw = String(c.direction || '');
      const norm = raw.trim().toUpperCase().replace(/[-\s]+/g, '_');
      if (norm === 'STUDENT_TO_TEACHER') return 'STUDENT_TO_TEACHER';
      const sIdx = norm.indexOf('STUDENT');
      const tIdx = norm.indexOf('TEACHER');
      if (sIdx >= 0 && tIdx >= 0) {
        return sIdx < tIdx ? 'STUDENT_TO_TEACHER' : 'TEACHER_TO_STUDENT';
      }
      const arS = raw.indexOf('طالب');
      const arT = Math.max(raw.indexOf('معلم'), raw.indexOf('مدرس'));
      return arS >= 0 && arT >= 0 && arS < arT
        ? 'STUDENT_TO_TEACHER' : 'TEACHER_TO_STUDENT';
    })(),
    teacherId: refField(c.teacherId) || '',
    teacherName: strField(c.teacherName) || '',
    studentId: refField(c.studentId) || '',
    studentNameAr: strField(c.studentNameAr) || strField(c.studentName) || '',
    studentNameEn: strField(c.studentNameEn) || '',
    gradeClass: strField(c.gradeClass) || strField(c.className) || '',
    className: strField(c.className),
    reason: strField(c.reason) || strField(c.description) || '',
    actionTaken: strField(c.actionTaken) || '',
    notes: strField(c.notes),
    timestamp: resolved.toISOString(),
    term: normalizeTermValue(c.term),
    month: complaintMonthField(c.month) ?? COMPLAINT_MONTHS[resolved.getMonth()],
    weeklyReportSent: boolField(c.weeklyReportSent, false), // R23R14 'true' lost -> report re-sent
    weeklyReportDate: typeof c.weeklyReportDate === 'string' && c.weeklyReportDate.trim()
      ? c.weeklyReportDate : null,
    // Legacy mirrors other screens still read.
    studentName: strField(c.studentName) || strField(c.studentNameAr) || '',
    description: strField(c.description) || strField(c.reason) || '',
    date: resolvedDate,
    status: typeof c.status === 'string' && c.status.trim() ? c.status : 'pending',
    updatedAt: parseUpdatedAt(c.updatedAt),
    deleted: deletedRecordFlag(c)
  } as Complaint;
}

/**
 * R23R6: visit rating fields (cm_/ts_/se_/bc_ prefixed, ObservationRating
 * 0–5) spread raw in BOTH hodVisits and schoolSettings.visitRecords —
 * an object rating crashed the visit preview render ({object}/5) and
 * a string rating concatenated in the score sum. Type every field.
 */
const VISIT_RATING_FIELDS = [
  'cm_organization', 'cm_control', 'cm_time', 'cm_respect',
  'ts_objectives', 'ts_aids', 'ts_participation', 'ts_questions', 'ts_clarity',
  'se_participation', 'se_interaction', 'se_rules',
  'bc_regularity', 'bc_quality', 'bc_compliance'
] as const;
export function sanitizeVisitRecord(v: any, idx: number): VisitRecord {
  const ratings: Record<string, number | undefined> = {};
  for (const field of VISIT_RATING_FIELDS) {
    const n = finiteField(v[field]);
    ratings[field] = n !== undefined && n >= 0 && n <= 5 ? Math.round(n) : undefined;
  }
  return {
    ...v,
    ...ratings,
    id: refField(v.id) || `vis_imp_${idx}`,
    teacherId: refField(v.teacherId) || '',
    teacherName: strField(v.teacherName) || 'Teacher',
    className: strField(v.className) || strField(v.class) || '',
    class: strField(v.class),
    term: normalizeTermValue(v.term),
    // R23R13: impossible/variant visitedDate canonicalized; a valid
    // legacy date wins over an impossible visitedDate.
    visitedDate: isoDateField(v.visitedDate) || isoDateField(v.date) || formatLocalDate(),
    date: isoDateField(v.date) || undefined,
    periodNumber: periodNumberField(v.periodNumber),
    lessonTopic: strField(v.lessonTopic) || strField(v.focusAreas) || '',
    focusAreas: strField(v.focusAreas),
    notes: strField(v.notes),
    overallScore: overallScoreField(v.overallScore),
    overallCategory: strField(v.overallCategory),
    consolidatedNotes: strField(v.consolidatedNotes),
    weeklyReportSent: optBoolField(v.weeklyReportSent), // R23R14
    weeklyReportDate: strField(v.weeklyReportDate),
    isDownloaded: optBoolField(v.isDownloaded),
    downloadedAt: strField(v.downloadedAt),
    updatedAt: parseUpdatedAt(v.updatedAt),
    deleted: deletedRecordFlag(v)
  } as VisitRecord;
}

export function sanitizeNotificationSettings(raw: unknown): NotificationSettings | undefined {
  if (!isPlainRecord(raw)) return undefined;
  const d = DEFAULT_NOTIFICATION_SETTINGS;
  const category = (v: unknown, fallback: typeof d.lessonReminder) => {
    const c = isPlainRecord(v) ? v : {};
    return {
      enabled: boolField(c.enabled, fallback.enabled),
      // R23R15: case variants ('BELL'/'HIGH') reset to defaults.
      sound: enumField(c.sound, ['default', 'beep', 'chime', 'bell', 'gentle'] as const, fallback.sound),
      priority: enumField(c.priority, ['low', 'normal', 'high', 'max'] as const, fallback.priority)
    };
  };
  const minutes = finiteField(raw.lessonReminderMinutesBefore);
  const alarmSecs = finiteField(raw.alarmDurationSeconds);
  const snooze = finiteField(raw.alarmAutoSnoozeMinutes);
  return {
    masterEnabled: boolField(raw.masterEnabled, d.masterEnabled),
    lessonReminder: category(raw.lessonReminder, d.lessonReminder),
    lessonStart: category(raw.lessonStart, d.lessonStart),
    paymentDue: category(raw.paymentDue, d.paymentDue),
    dailySummary: category(raw.dailySummary, d.dailySummary),
    attendanceReminder: category(raw.attendanceReminder, d.attendanceReminder),
    schoolLessonReminder: category(raw.schoolLessonReminder, d.schoolLessonReminder!),
    lessonReminderMinutesBefore: minutes !== undefined
      ? Math.max(1, Math.min(720, Math.round(minutes)))
      : d.lessonReminderMinutesBefore,
    alarmModeEnabled: boolField(raw.alarmModeEnabled, d.alarmModeEnabled!),
    alarmDurationSeconds: alarmSecs !== undefined
      ? Math.max(5, Math.min(3600, Math.round(alarmSecs)))
      : d.alarmDurationSeconds,
    alarmTone: enumField(raw.alarmTone,
      ['digital', 'loud_bell', 'radar', 'gentle_chime'] as const, d.alarmTone),
    alarmAutoSnoozeMinutes: snooze !== undefined
      ? Math.max(1, Math.min(120, Math.round(snooze)))
      : d.alarmAutoSnoozeMinutes,
    dailySummaryTime: hhMmField(raw.dailySummaryTime) || d.dailySummaryTime,
    dailySummaryIncludeLessons: boolField(raw.dailySummaryIncludeLessons, d.dailySummaryIncludeLessons),
    dailySummaryIncludeIncome: boolField(raw.dailySummaryIncludeIncome, d.dailySummaryIncludeIncome),
    dailySummaryIncludePendingPayments: boolField(
      raw.dailySummaryIncludePendingPayments, d.dailySummaryIncludePendingPayments)
  };
}

export function sanitizeInspirationSettings(raw: unknown): InspirationSettings | undefined {
  if (!isPlainRecord(raw)) return undefined;
  const d = INITIAL_INSPIRATION_SETTINGS;
  return {
    // R23R15: case variants reset inspiration settings to defaults.
    frequency: enumField(raw.frequency,
      ['disabled', 'daily', 'before_first_lesson', 'random_daily'] as const, d.frequency),
    displayMethod: enumField(raw.displayMethod,
      ['notification', 'in_app', 'both'] as const, d.displayMethod),
    source: enumField(raw.source, ['all', 'favorites_only'] as const, d.source,
      { favourites_only: 'favorites_only', favorites: 'favorites_only', favourites: 'favorites_only' }),
    lastShownDate: strField(raw.lastShownDate),
    lastShownMessageId: refField(raw.lastShownMessageId)
  };
}

export function sanitizeInspirationMessages(raw: unknown): InspirationMessage[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  return raw
    .filter((m) => isPlainRecord(m) && typeof m.text === 'string' && m.text.trim())
    .map((m, i) => ({
      id: refField(m.id) || `insp_imp_${i}`,
      text: m.text,
      isFavorite: boolField(m.isFavorite, false),
      isCustom: boolField(m.isCustom, false),
      createdAt: strField(m.createdAt)
    }));
}

export function sanitizeWorkingHours(raw: unknown):
  { workingDays: number[]; startTime: string; endTime: string } | undefined {
  if (!isPlainRecord(raw)) return undefined;
  const days = Array.isArray(raw.workingDays)
    // R23R7: legacy 1=Mon..7=Sun spelling — the only consumer
    // (SetupWizard) keys Sunday as 0, so a stored 7 selected no day
    // and finish() marked every day off. Normalize 7 -> 0.
    // R23R15: string/Arabic-digit days ('1', '٢') restored as no
    // working days at all (planner workingDays learned this in R13).
    ? [...new Set(raw.workingDays
        .map((d: unknown) => (typeof d === 'number' && Number.isInteger(d) ? d
          : (typeof d === 'string' && /^\d$/.test(normalizeDigits(d.trim()))
            ? Number(normalizeDigits(d.trim()))
            // R23R18: day names ('Mon', 'tuesday', 'الأربعاء')
            // restored as no working days at all.
            : (typeof d === 'string'
              // R23R19: 'Mon.' / الجمعه / German Di/Mi/Do/Fr/Sa/So.
              ? (DAY_NAME_TO_KEY[d.trim().toLowerCase().replace(/\.$/, '')] !== undefined
                  ? Number(DAY_NAME_TO_KEY[d.trim().toLowerCase().replace(/\.$/, '')])
                  : -1)
              : -1))))
        .filter((d: number) => d >= 0 && d <= 7)
        .map((d: number) => (d === 7 ? 0 : d)))]
    : [];
  return {
    workingDays: days,
    startTime: hhMmField(raw.startTime) || '09:00',
    endTime: hhMmField(raw.endTime) || '21:00'
  };
}

function sanitizeWeeklyWorkingHours(raw: unknown): TeacherProfile['weeklyWorkingHours'] {
  if (!isPlainRecord(raw)) return undefined;
  const out: Record<string, { isOff: boolean; startTime: string; endTime: string }> = {};
  // R23R17: Arabic-digit / legacy-7 day keys dropped whole.
  const entries = Object.entries(raw)
    .map(([k, entry]) => ({ rawKey: normalizeDigits(k.trim()), day: canonicalDayKey(k), entry }))
    .filter((e) => e.day && isPlainRecord(e.entry))
    .sort((a, b) => Number(b.rawKey === '7') - Number(a.rawKey === '7'));
  for (const { day, entry } of entries) {
    out[day] = {
      isOff: boolField((entry as any).isOff, false),
      startTime: hhMmField((entry as any).startTime) || '09:00',
      endTime: hhMmField((entry as any).endTime) || '21:00'
    };
  }
  return Object.keys(out).length > 0
    ? (out as TeacherProfile['weeklyWorkingHours'])
    : undefined;
}

export function validateAndSanitizeBackupPayload(rawParsed: any): ValidationResult {
  if (!rawParsed || typeof rawParsed !== 'object' || Array.isArray(rawParsed)) {
    return {
      isValid: false,
      errorMessage: 'Invalid backup file structure: expected a JSON object.',
      version: '1.0.0',
      data: { groups: [], students: [], lessons: [], payments: [], notifications: [] }
    };
  }

  // Version check. Team25: 'v3.0.0' / an object version parsed to
  // NaN and sailed through the >2 gate — a future-format backup was
  // restored by an app that does not understand it. Only a plain
  // numeric (optionally v-prefixed) major is acceptable when a
  // version is present at all.
  const rawVersion = rawParsed.version ?? rawParsed.data?.version;
  const version = rawVersion === undefined || rawVersion === null || rawVersion === ''
    ? '1.0.0'
    // R23R22: an Arabic-digit version ('٢') parsed NaN and was
    // refused as unsupported.
    : normalizeDigits(String(rawVersion));
  const majorMatch = /^\s*v?(\d+)(?:\.|$)/i.exec(version);
  const majorVersion = majorMatch ? parseInt(majorMatch[1], 10) : NaN;
  if (Number.isNaN(majorVersion) || majorVersion > 2) {
    return {
      isValid: false,
      errorMessage: `Unsupported backup version (v${version}). Please update the app to restore this backup.`,
      version,
      data: { groups: [], students: [], lessons: [], payments: [], notifications: [] }
    };
  }

  // R19-6: a present-but-corrupt wrapper (`data: "…"`, `data: []`,
  // `data: 42`, `data: null`) with valid collections BESIDE it used
  // to pass as a valid backup of empty lists: `data` became the
  // corrupt value, every collection read as absent, and a replace
  // restore applied the emptiness — wiping students/groups/lessons
  // instead of refusing the file. A wrapper that is present must be
  // a plain object; only a genuinely absent wrapper means the
  // legacy flat shape.
  if (
    Object.prototype.hasOwnProperty.call(rawParsed, 'data') &&
    rawParsed.data !== undefined &&
    (!rawParsed.data || typeof rawParsed.data !== 'object' || Array.isArray(rawParsed.data))
  ) {
    return {
      isValid: false,
      errorMessage: 'Invalid backup file structure: the data section is corrupted.',
      version,
      data: { groups: [], students: [], lessons: [], payments: [], notifications: [] }
    };
  }

  const data = rawParsed.data || rawParsed;

  // Team25: a payload carrying NO recognizable backup section ({},
  // {foo:1}, an encrypted wrapper whose data never decrypted) used
  // to validate as a good backup of empty lists — simple restore
  // reported success over nothing, and the erase-device gate
  // counted an empty cloud copy as protection. Refuse it.
  const recognizedSectionKeys = new Set<string>([
    ...BACKUP_SECTION_CATEGORY.map((sec) => sec.key),
    'recentlyDeleted', 'financeNotifications', 'schoolSettings'
  ]);
  const hasRecognizedSection = Object.keys(data).some(
    (key) => recognizedSectionKeys.has(key) && data[key] !== undefined
  );
  if (!hasRecognizedSection) {
    return {
      isValid: false,
      errorMessage: 'Invalid backup file structure: no backup sections found.',
      version,
      data: { groups: [], students: [], lessons: [], payments: [], notifications: [] }
    };
  }

  // Collection array type checks
  const collectionsToCheck = [
    { key: 'students', label: 'students' },
    { key: 'groups', label: 'groups' },
    { key: 'lessons', label: 'lessons' },
    { key: 'payments', label: 'payments' },
    { key: 'notifications', label: 'notifications' },
    { key: 'todos', label: 'todos' },
    { key: 'inspirationMessages', label: 'inspirationMessages' },
    { key: 'certificates', label: 'certificates' },
    { key: 'hodStudents', label: 'hodStudents' },
    { key: 'hodComplaints', label: 'hodComplaints' },
    { key: 'hodActionPlans', label: 'hodActionPlans' },
    { key: 'hodVisits', label: 'hodVisits' },
    { key: 'customAiBackgrounds', label: 'customAiBackgrounds' },
    { key: 'schoolNotes', label: 'schoolNotes' },
    { key: 'lernstudioSets', label: 'lernstudioSets' },
    { key: 'financeAccounts', label: 'financeAccounts' },
    { key: 'financeCategories', label: 'financeCategories' },
    { key: 'financeTransactions', label: 'financeTransactions' },
    { key: 'financeRecurring', label: 'financeRecurring' },
    { key: 'financeInstallments', label: 'financeInstallments' },
    { key: 'grainGroupLearningRecords', label: 'grainGroupLearningRecords' },
    { key: 'groupWeeklySessions', label: 'groupWeeklySessions' },
    { key: 'zoomMeetingRecords', label: 'zoomMeetingRecords' },
    { key: 'zoomMeetingHistory', label: 'zoomMeetingHistory' },
    { key: 'grainRecordingMatches', label: 'grainRecordingMatches' },
    // R23R2: homework/picker/pruned sections were spread raw via
    // ...data below — a corrupt non-array section passed validation
    // and crashed (or wrote garbage) mid-restore instead of being
    // refused up front like every other collection.
    { key: 'homeworkAssignments', label: 'homeworkAssignments' },
    { key: 'homeworkSubmissions', label: 'homeworkSubmissions' },
    { key: 'pickerNames', label: 'pickerNames' },
    { key: 'prunedLessonIds', label: 'prunedLessonIds' }
  ];

  for (const col of collectionsToCheck) {
    const val = data[col.key];
    // Team25: present-but-null is corruption, not absence — it
    // sanitized to [] while hasBackupSection() still claimed the
    // section, so a replace restore wiped the live collection.
    if (val !== undefined && !Array.isArray(val)) {
      return {
        isValid: false,
        errorMessage: `Invalid backup format: '${col.label}' must be an array, but received ${val === null ? 'null' : typeof val}.`,
        version,
        data: { groups: [], students: [], lessons: [], payments: [], notifications: [] }
      };
    }
  }

  const sanitizeNumber = (val: any, fallback: number = 0): number => {
    if (typeof val === 'number') {
      return Number.isFinite(val) && !isNaN(val) ? val : fallback;
    }
    if (typeof val === 'string' && val.trim() !== '') {
      const parsed = parseHumanNumber(val);
      return Number.isFinite(parsed) && !isNaN(parsed) ? parsed : fallback;
    }
    return fallback;
  };

  const sanitizeOptionalNumber = (val: any): number | undefined => {
    if (val === undefined || val === null) return undefined;
    if (typeof val === 'number') {
      return Number.isFinite(val) && !isNaN(val) ? val : undefined;
    }
    if (typeof val === 'string' && val.trim() !== '') {
      const parsed = parseHumanNumber(val);
      return Number.isFinite(parsed) && !isNaN(parsed) ? parsed : undefined;
    }
    return undefined;
  };

  // Sanitize Groups first so we have the full identity map for legacy backup compatibility
  const rawGroups: any[] = Array.isArray(data.groups) ? data.groups : [];
  const sanitizedGroups: Group[] = [];
  const groupNameToIdMap = new Map<string, string>();
  const validGroupIds = new Set<string>();

  for (let i = 0; i < rawGroups.length; i++) {
    const g = rawGroups[i];
    if (!g || typeof g !== 'object' || Array.isArray(g)) continue;

    const id = refField(g.id) || `grp_imp_${Date.now()}_${i}`;
    const name = typeof g.name === 'string' ? g.name : 'Unnamed Group';

    validGroupIds.add(id);
    if (name && name.trim()) {
      groupNameToIdMap.set(name.trim().toLowerCase(), id);
    }

    sanitizedGroups.push({
      ...g,
      id,
      name,
      grade: typeof g.grade === 'string' ? g.grade : '',
      subject: typeof g.subject === 'string' ? g.subject : '',
      // R23R23: 'Online'/'zoom'/أونلاين group types restored offline
      // (exact lowercase gate) — Zoom link/calendar behaviour flipped.
      type: (typeof g.type === 'string'
        && ['online', 'zoom', 'meet', 'remote', 'virtual', 'أونلاين', 'اونلاين', 'عن_بعد', 'عن بعد', // R23R24 virtual
          'distance', 'e-learning', 'elearning', 'teams', 'webex', 'تعليم عن بعد'] // R23R25
          .includes(g.type.trim().toLowerCase())) ? 'online' : 'offline',
      sessionCount: sanitizeNumber(g.sessionCount, 0),
      pricePerSession: sanitizeNumber(g.pricePerSession, 0),
      monthlyPackagePrice: sanitizeNumber(g.monthlyPackagePrice, 0),
      startingSessionNumber: sanitizeNumber(g.startingSessionNumber, 1),
      cycleAnchorLessonId: refField(g.cycleAnchorLessonId),
      // R23R28: anchor date/time + schedule fields spread raw.
      cycleAnchorDate: isoDateField(g.cycleAnchorDate) || undefined,
      cycleAnchorTime: hhMmField(g.cycleAnchorTime),
      scheduleDays: scheduleDaysField(g.scheduleDays),
      scheduleTime: hhMmField(g.scheduleTime),
      scheduleDayTimes: scheduleDayTimesField(g.scheduleDayTimes),
      biweeklyAnchorDate: isoDateField(g.biweeklyAnchorDate) || undefined,
      students: Array.isArray(g.students)
        ? g.students.filter((x: any) => typeof x === 'string') : undefined,
      address: strField(g.address),
      level: strField(g.level),
      cycleAnchorSessionNumber: sanitizeOptionalNumber(g.cycleAnchorSessionNumber),
      price: sanitizeNumber(g.price, 0),
      ...normalizeArchivedState(g), // R23R10 legacy archived:true
      // R23R26: enum fields spread raw (see optEnumField).
      paymentModel: optEnumField(g.paymentModel,
        ['per_session', 'package'] as const,
        { per_lesson: 'per_session', bundle: 'package', 'باقة': 'package',
          'بالحصة': 'per_session' }),
      scheduleRecurrence: recurrenceField(g.scheduleRecurrence),
      onlinePlatform: optEnumField(g.onlinePlatform,
        ['zoom', 'meet'] as const,
        { google_meet: 'meet', 'جوجل_ميت': 'meet', 'ميت': 'meet',
          'زوم': 'zoom', 'زووم': 'zoom' }),
      paymentCycle: optEnumField(g.paymentCycle,
        ['per_lesson', '4_lessons', '8_lessons', '12_lessons', 'monthly'] as const,
        { per_session: 'per_lesson', 'شهري': 'monthly',
          'بالحصة': 'per_lesson' }),
      // R23R27: mode/links/durations/color spread raw — 'Online' mode
      // missed exact checks, javascript:/file: group links persisted
      // as hrefs, string durations concatenated, object color crashed
      // style interpolation.
      mode: (typeof g.mode === 'string'
        && ['online', 'zoom', 'meet', 'remote', 'virtual', 'أونلاين', 'اونلاين',
          'عن_بعد', 'عن بعد', 'distance', 'e-learning', 'elearning', 'teams',
          'webex', 'تعليم عن بعد'].includes(g.mode.trim().toLowerCase()))
        ? 'online' as const
        : (typeof g.mode === 'string' && g.mode.trim() ? 'offline' as const : undefined),
      zoomLink: safeHttpLink(g.zoomLink),
      meetLink: safeHttpLink(g.meetLink),
      whatsAppGroupLink: safeHttpLink(g.whatsAppGroupLink),
      lessonDurationMinutes: sanitizeOptionalNumber(g.lessonDurationMinutes),
      duration: sanitizeOptionalNumber(g.duration),
      color: typeof g.color === 'string' && g.color.trim() ? g.color : '#2563eb',
      schedules: schedulesField(g.schedules) // R23R28 canonical slots
    });
  }

  // Sanitize Students
  const rawStudents: any[] = Array.isArray(data.students) ? data.students : [];
  const sanitizedStudents: Student[] = [];
  // R20-fix3 (army16 P3-6): per-student avatar drops count toward
  // the same surfaced warning as the total-ceiling drops.
  let droppedAvatarCount = 0;
  for (let i = 0; i < rawStudents.length; i++) {
    const s = rawStudents[i];
    if (!s || typeof s !== 'object' || Array.isArray(s)) continue;

    const id = refField(s.id) || `st_imp_${Date.now()}_${i}`;
    const name = typeof s.name === 'string' ? s.name : (s.name ? String(s.name) : 'Unnamed Student');
    
    // Legacy fallback: if groupId is missing but groupName matches an existing group
    let groupId = refField(s.groupId) || '';
    if ((!groupId || !validGroupIds.has(groupId)) && typeof s.groupName === 'string' && s.groupName.trim()) {
      const mappedId = groupNameToIdMap.get(s.groupName.trim().toLowerCase());
      if (mappedId) {
        groupId = mappedId;
      }
    }

    // R20-data9: keep data:image avatars up to a generous cap.
    // Team25: non-data avatars were unchecked — javascript:/file:
    // URLs and multi-MB strings persisted verbatim.
    const rawAvatar = typeof s.avatarUrl === 'string' && s.avatarUrl.trim() ? s.avatarUrl : undefined;
    let avatarUrl = safeAvatarUrl(s.avatarUrl);
    if (rawAvatar && !avatarUrl) {
      droppedAvatarCount++;
    }

    sanitizedStudents.push({
      ...s,
      id,
      name,
      groupId,
      certificateName: typeof s.certificateName === 'string' && s.certificateName.trim() ? s.certificateName.trim() : (!/[\u0600-\u06FF]/.test(name) ? name : ''),
      parentPhone: typeof s.parentPhone === 'string' ? s.parentPhone : '',
      studentPhone: typeof s.studentPhone === 'string' ? s.studentPhone : '',
      notes: typeof s.notes === 'string' ? s.notes : '',
      avatarUrl,
      attendanceRate: sanitizeOptionalNumber(s.attendanceRate),
      homeworkRate: sanitizeOptionalNumber(s.homeworkRate),
      examAverage: sanitizeOptionalNumber(s.examAverage),
      customBalance: sanitizeOptionalNumber(s.customBalance),
      ...normalizeArchivedState(s), // R23R10 legacy archived:true
      // R23R26: enum fields spread raw (see optEnumField).
      gender: optEnumField(s.gender, ['male', 'female'] as const,
        { m: 'male', f: 'female', boy: 'male', girl: 'female',
          'ذكر': 'male', 'أنثى': 'female', 'انثى': 'female',
          'ولد': 'male', 'بنت': 'female', 'طالب': 'male',
          'طالبة': 'female', weiblich: 'female', 'männlich': 'male' }),
      parentContactType: optEnumField(s.parentContactType,
        ['phone', 'username'] as const),
      studentContactType: optEnumField(s.studentContactType,
        ['phone', 'username'] as const),
      paymentStatus: optEnumField(s.paymentStatus,
        ['paid', 'pending', 'partial', 'exempted', 'not_paid', 'due'] as const,
        paymentStatusAliases),
      paymentDueTiming: optEnumField(s.paymentDueTiming,
        ['upfront', 'on_completion'] as const,
        { in_advance: 'upfront', advance: 'upfront', 'مقدما': 'upfront',
          'مقدماً': 'upfront', 'عند_الانتهاء': 'on_completion',
          'بعد_الانتهاء': 'on_completion' }),
      scheduleRecurrence: recurrenceField(s.scheduleRecurrence),
      // R23R27: paymentPlan + money/count fields spread raw —
      // 'Custom-Bundle' missed === 'custom_bundle' and string amounts
      // concatenated in balance sums.
      paymentPlan: optEnumField(s.paymentPlan,
        ['per_lesson', '4_lessons', '8_lessons', '12_lessons',
          'custom_bundle'] as const,
        { per_session: 'per_lesson', bundle: 'custom_bundle',
          'بالحصة': 'per_lesson', 'باقة': 'custom_bundle' }),
      pricePerLesson: sanitizeOptionalNumber(s.pricePerLesson),
      bundleSize: sanitizeOptionalNumber(s.bundleSize),
      customBundlePrice: sanitizeOptionalNumber(s.customBundlePrice),
      advanceBalance: sanitizeOptionalNumber(s.advanceBalance),
      monthlyFee: sanitizeOptionalNumber(s.monthlyFee),
      packageProgress: sanitizeOptionalNumber(s.packageProgress),
      totalLessonsCount: sanitizeOptionalNumber(s.totalLessonsCount),
      completedLessonsCount: sanitizeOptionalNumber(s.completedLessonsCount),
      // R23R28: object grade/parentName crashed render; schedule
      // fields and a variant joinedDate spread raw.
      grade: strField(s.grade) || '',
      parentName: strField(s.parentName) || '',
      joinedDate: isoDateField(s.joinedDate) || undefined,
      scheduleDays: scheduleDaysField(s.scheduleDays),
      scheduleTime: hhMmField(s.scheduleTime),
      documents: sanitizeStudentDocuments(s.documents)
    });
  }

  // Sanitize Lessons
  const rawLessons: any[] = Array.isArray(data.lessons) ? data.lessons : [];
  const sanitizedLessons: Lesson[] = [];
  for (let i = 0; i < rawLessons.length; i++) {
    const l = rawLessons[i];
    if (!l || typeof l !== 'object' || Array.isArray(l)) continue;

    const id = refField(l.id) || `les_imp_${Date.now()}_${i}`;
    // R23R28: variant/junk lesson dates spread raw — a '22/12/2026'
    // lesson never matched the ISO calendar day and vanished.
    const date = isoDateField(l.date) || formatLocalDate();
    // R23R25: exact-lowercase gate reset 'Cancelled'/'COMPLETED'/
    // 'in-progress'/Arabic states to scheduled — a cancelled lesson
    // resurrected on restore.
    const status = enumField(l.status,
      ['scheduled', 'in_progress', 'completed', 'cancelled', 'pending_action', 'moved'] as const,
      'scheduled',
      { canceled: 'cancelled', done: 'completed', pending: 'pending_action',
        'ملغية': 'cancelled', 'ملغي': 'cancelled', 'مكتملة': 'completed',
        'منجزة': 'completed', 'تمت': 'completed', 'مجدولة': 'scheduled',
        'جارية': 'in_progress', 'قيد_التنفيذ': 'in_progress',
        'منقولة': 'moved', 'مؤجلة': 'moved' });

    // Legacy fallback: if groupId is missing but groupName matches an existing group
    let groupId = refField(l.groupId) || '';
    if ((!groupId || !validGroupIds.has(groupId)) && typeof l.groupName === 'string' && l.groupName.trim()) {
      const mappedId = groupNameToIdMap.get(l.groupName.trim().toLowerCase());
      if (mappedId) {
        groupId = mappedId;
      }
    }

    let groupName = typeof l.groupName === 'string' ? l.groupName : '';
    if (groupId && validGroupIds.has(groupId)) {
      const targetGroup = sanitizedGroups.find(g => g.id === groupId);
      if (targetGroup) {
        groupName = targetGroup.name;
      }
    }

    let report = l.report;
    if (report && typeof report === 'object') {
      report = sanitizeEntityForGrainPrivacy({
        ...report,
        // R23R27: report statuses + per-student maps spread raw —
        // 'Present'/'Completed'/'حاضر'/'Yes' missed exact-match
        // consumers and string amountPaid concatenated.
        attendanceStatus: optEnumField(report.attendanceStatus,
          ['present', 'absent', 'late'] as const,
          { 'حاضر': 'present', 'حضور': 'present', 'غائب': 'absent',
            'غياب': 'absent', 'متأخر': 'late', 'تأخير': 'late' }),
        homeworkStatus: optEnumField(report.homeworkStatus,
          ['assigned', 'completed', 'not_completed'] as const,
          { done: 'completed', 'مكتمل': 'completed', 'تم': 'completed',
            'غير_مكتمل': 'not_completed', 'لم_يكتمل': 'not_completed' }),
        studentAttendance: isPlainRecord(report.studentAttendance)
          ? Object.fromEntries(Object.entries(report.studentAttendance)
              .map(([k, val]) => [k, optEnumField(val,
                ['present', 'absent', 'late'] as const,
                { 'حاضر': 'present', 'حضور': 'present', 'غائب': 'absent',
                  'غياب': 'absent', 'متأخر': 'late', 'تأخير': 'late' })])
              .filter(([, val]) => val !== undefined))
          : undefined,
        studentHomeworkDone: isPlainRecord(report.studentHomeworkDone)
          ? Object.fromEntries(Object.entries(report.studentHomeworkDone)
              .map(([k, val]) => [k, optEnumField(val,
                ['yes', 'no', 'none'] as const,
                { 'نعم': 'yes', 'لا': 'no', 'بدون': 'none',
                  'لا_يوجد': 'none' })])
              .filter(([, val]) => val !== undefined))
          : undefined,
        paymentStatus: optEnumField(report.paymentStatus,
          ['paid', 'pending', 'partial', 'exempted', 'not_paid', 'due'] as const,
          paymentStatusAliases),
        // R23R32: per-student payment map spread raw — 'Paid'/
        // 'مدفوع' missed exact-match consumers, '1,600'/'٤٠٠'
        // counted 0 and boolean true survived as invented money.
        studentPayments: isPlainRecord(report.studentPayments)
          ? Object.fromEntries(Object.entries(report.studentPayments)
              .filter(([, val]) => isPlainRecord(val))
              .map(([k, val]: [string, any]) => [k, {
                ...val,
                status: enumField(val.status,
                  ['paid', 'pending', 'partial', 'exempted', 'not_paid', 'due'] as const,
                  'pending', paymentStatusAliases),
                amount: Math.max(0, sanitizeNumber(val.amount, 0)),
              }]))
          : undefined,
        amountPaid: sanitizeOptionalNumber(report.amountPaid),
        quizScore: sanitizeOptionalNumber(report.quizScore),
        examScore: sanitizeOptionalNumber(report.examScore),
        dictationScore: sanitizeOptionalNumber(report.dictationScore),
        arabicExamScore: sanitizeOptionalNumber(report.arabicExamScore),
        recordingLink: safeHttpLink(report.recordingLink),
        recordingLink2: safeHttpLink(report.recordingLink2),
        zoomMeetingLink: safeHttpLink(report.zoomMeetingLink),
        grainMeta: sanitizeGrainLessonMetadata(report.grainMeta)
      });
    }

    const rec1 = safeHttpLink(l.recordingLink) || report?.recordingLink || undefined;
    const rec2 = safeHttpLink(l.recordingLink2) || report?.recordingLink2 || undefined;
    const zoomLink = safeHttpLink(l.zoomMeetingLink) || report?.zoomMeetingLink || undefined;
    const cleanGrainMeta = sanitizeGrainLessonMetadata(l.grainMeta || report?.grainMeta);

    sanitizedLessons.push(sanitizeEntityForGrainPrivacy({
      ...l,
      id,
      date,
      time: hhMmField(l.time), // R23R28 '5:00 PM' spread raw
      status,
      groupId,
      groupName: groupName || l.groupName,
      studentId: refField(l.studentId),
      // R23R26: enum fields spread raw (see optEnumField).
      type: (typeof l.type === 'string'
        && ['online', 'zoom', 'meet', 'remote', 'virtual', 'أونلاين', 'اونلاين',
          'عن_بعد', 'عن بعد', 'distance', 'e-learning', 'elearning', 'teams',
          'webex', 'تعليم عن بعد'].includes(l.type.trim().toLowerCase()))
        ? 'online' : 'offline',
      paymentStatus: enumField(l.paymentStatus,
        ['paid', 'pending', 'partial', 'exempted', 'not_paid', 'due'] as const,
        'pending', paymentStatusAliases),
      offlinePaymentAction: optEnumField(l.offlinePaymentAction,
        ['paid_now', 'will_pay_next', 'partially_paid', 'not_paid'] as const,
        { 'دفع_الآن': 'paid_now', 'سيدفع_لاحقا': 'will_pay_next',
          'دفع_جزئي': 'partially_paid', 'لم_يدفع': 'not_paid' }),
      biweeklyWeek: (typeof l.biweeklyWeek === 'string'
        && ['a', 'b'].includes(l.biweeklyWeek.trim().toLowerCase()))
        ? l.biweeklyWeek.trim().toUpperCase() as 'A' | 'B' : undefined,
      scheduleRecurrence: recurrenceField(l.scheduleRecurrence),
      sessionNumber: sanitizeOptionalNumber(l.sessionNumber),
      price: sanitizeOptionalNumber(l.price),
      // R23R27: string amounts/duration/totalSessions concatenated
      // or NaN'd downstream; javascript: meetingLink persisted.
      durationMinutes: sanitizeOptionalNumber(l.durationMinutes),
      duration: sanitizeOptionalNumber(l.duration),
      amountDue: sanitizeOptionalNumber(l.amountDue),
      amountPaid: sanitizeOptionalNumber(l.amountPaid),
      totalSessionsInPackage: sanitizeOptionalNumber(l.totalSessionsInPackage),
      meetingLink: safeHttpLink(l.meetingLink),
      recordingLink: rec1,
      recordingLink2: rec2,
      // Team25: unconditional — the conditional spread left the raw
      // ...l zoomMeetingLink/grainMeta in place when sanitization
      // rejected them.
      zoomMeetingLink: zoomLink,
      grainMeta: cleanGrainMeta,
      report,
      deleted: deletedRecordFlag(l) // R23R25 tombstone spellings
    }));
  }

  // Sanitize Payments
  const rawPayments: any[] = Array.isArray(data.payments) ? data.payments : [];
  const sanitizedPayments: PaymentRecord[] = [];
  for (let i = 0; i < rawPayments.length; i++) {
    const p = rawPayments[i];
    if (!p || typeof p !== 'object' || Array.isArray(p)) continue;

    const id = refField(p.id) || `pay_imp_${Date.now()}_${i}`;
    // R20-data3: real PaymentStatus set — exempted/partial/not_paid/due
    // used to collapse to 'pending' (phantom debts after restore).
    // R23R25: 'Paid'/'partially-paid'/'مدفوع' reset to pending —
    // a settled payment restored as phantom debt.
    const status = enumField(p.status,
      ['paid', 'pending', 'partial', 'exempted', 'not_paid', 'due'] as const,
      'pending',
      { partially_paid: 'partial', overdue: 'due', 'مدفوع': 'paid',
        'مدفوعة': 'paid', 'جزئي': 'partial', 'مدفوع_جزئيا': 'partial',
        'غير_مدفوع': 'not_paid', 'معفي': 'exempted', 'معفاة': 'exempted',
        'مستحق': 'due', 'متأخر': 'due', 'قيد_الانتظار': 'pending' });

    let groupId = refField(p.groupId) || '';
    if ((!groupId || !validGroupIds.has(groupId)) && typeof p.groupName === 'string' && p.groupName.trim()) {
      const mappedId = groupNameToIdMap.get(p.groupName.trim().toLowerCase());
      if (mappedId) {
        groupId = mappedId;
      }
    }
    if (!groupId && refField(p.studentId)) {
      const student = sanitizedStudents.find(s => s.id === refField(p.studentId));
      if (student && student.groupId) {
        groupId = student.groupId;
      }
    }

    sanitizedPayments.push({
      ...p,
      id,
      status,
      studentId: refField(p.studentId) || '',
      groupId,
      amountDue: Math.max(0, sanitizeNumber(p.amountDue, 0)),
      amountPaid: Math.max(0, sanitizeNumber(p.amountPaid, 0)),
      discountAmount: Math.max(0, sanitizeNumber(p.discountAmount, 0)),
      bundleSize: Math.max(0, sanitizeNumber(p.bundleSize, 0)),
      // R23R32: amount/advanceAmount/refundAmount/remainingBalance/
      // cycleNumber spread raw — grouped/Arabic money ('1,600'/'٤٠٠')
      // stayed a string (0 in Number() consumers, recorded cash
      // lost) and boolean true survived as invented money. Optional
      // fields: boolean/junk drops to undefined, never 1 EGP.
      amount: sanitizeOptionalNumber(p.amount) === undefined
        ? undefined : Math.max(0, sanitizeOptionalNumber(p.amount)!),
      advanceAmount: sanitizeOptionalNumber(p.advanceAmount) === undefined
        ? undefined : Math.max(0, sanitizeOptionalNumber(p.advanceAmount)!),
      refundAmount: sanitizeOptionalNumber(p.refundAmount) === undefined
        ? undefined : Math.max(0, sanitizeOptionalNumber(p.refundAmount)!),
      remainingBalance: sanitizeOptionalNumber(p.remainingBalance) === undefined
        ? undefined : Math.max(0, sanitizeOptionalNumber(p.remainingBalance)!),
      cycleNumber: sanitizeOptionalNumber(p.cycleNumber),
      lessonIds: Array.isArray(p.lessonIds) ? p.lessonIds.filter((lid: any) => typeof lid === 'string') : [],
      deleted: deletedRecordFlag(p) // R23R25 tombstone spellings
    });
  }

  // Sanitize Notifications
  const rawNotifications: any[] = Array.isArray(data.notifications) ? data.notifications : [];
  const sanitizedNotifications: NotificationItem[] = [];
  for (let i = 0; i < rawNotifications.length; i++) {
    const n = rawNotifications[i];
    if (!n || typeof n !== 'object' || Array.isArray(n)) continue;

    const id = refField(n.id) || `notif_imp_${Date.now()}_${i}`;
    sanitizedNotifications.push({
      ...n,
      id,
      title: typeof n.title === 'string' ? n.title : 'Notification',
      message: typeof n.message === 'string' ? n.message : '',
      // R23R26: 'Payment'/'دفع' spread raw for exact-match consumers.
      type: enumField(n.type, ['reminder', 'payment', 'system'] as const,
        'system',
        { 'دفع': 'payment', 'تذكير': 'reminder', 'نظام': 'system' }),
      // R23R13: junk date survived (Invalid Date in the list) and
      // read:'false' rendered read via Boolean('false').
      date: typeof n.date === 'string' && Number.isFinite(Date.parse(n.date))
        ? n.date : new Date().toISOString(),
      read: n.read === true || n.read === 1 || boolString(n.read) === true,
      deleted: deletedRecordFlag(n) // R23R25 tombstone spellings
    });
  }

  // Sanitize Certificates
  const rawCertificates: any[] = Array.isArray(data.certificates) ? data.certificates : [];
  const sanitizedCertificates: CertificateRecord[] = [];
  for (let i = 0; i < rawCertificates.length; i++) {
    const c = rawCertificates[i];
    if (!c || typeof c !== 'object' || Array.isArray(c)) continue;

    const id = refField(c.id) || `cert_imp_${Date.now()}_${i}`;
    sanitizedCertificates.push({
      ...c,
      id,
      studentId: refField(c.studentId) || '',
      studentName: typeof c.studentName === 'string' ? c.studentName : 'Student',
      // R23R5: recipientName fell back to the RAW studentName — an
      // object studentName survived as an object recipientName and
      // crashed every certificate template render. Same for the
      // type/language/template keys (object values reached lookups).
      recipientName: typeof c.recipientName === 'string' && c.recipientName.trim()
        ? c.recipientName
        : (typeof c.studentName === 'string' && c.studentName.trim() ? c.studentName : 'Student'),
      // R23R27: 'Outstanding Achievement'/'Royal-Emerald' kept case/
      // separator spellings template lookups (underscore keys) miss.
      certificateType: typeof c.certificateType === 'string' && c.certificateType.trim()
        ? c.certificateType.trim().toLowerCase().replace(/[-\s]+/g, '_')
        : 'achievement',
      // R23R26: 'Arabic'/'DE' spread raw — templates compare === 'ar'.
      language: enumField(c.language, ['en', 'de', 'ar'] as const, 'en',
        { arabic: 'ar', german: 'de', english: 'en', 'عربي': 'ar',
          'العربية': 'ar', 'ألماني': 'de', 'الألمانية': 'de',
          'إنجليزي': 'en' }),
      template: typeof c.template === 'string' && c.template.trim()
        ? (/^ai_bg_/i.test(c.template.trim()) ? c.template.trim()
          : c.template.trim().toLowerCase().replace(/[-\s]+/g, '_'))
        : 'classic',
      title: typeof c.title === 'string' ? c.title : 'Certificate of Achievement',
      description: typeof c.description === 'string' ? c.description : '',
      issueDate: typeof c.issueDate === 'string' ? c.issueDate : formatLocalDate(),
      createdAt: parseUpdatedAt(c.createdAt),
      deleted: deletedRecordFlag(c) // R23R25 tombstone spellings
    });
  }

  // Sanitize HOD German Students
  const rawHodStudents: any[] = Array.isArray(data.hodStudents) ? data.hodStudents : (Array.isArray(data.schoolSettings?.germanStudents) ? data.schoolSettings.germanStudents : []);
  const sanitizedHodStudents: HodGermanStudent[] = [];
  for (let i = 0; i < rawHodStudents.length; i++) {
    const s = rawHodStudents[i];
    if (!s || typeof s !== 'object' || Array.isArray(s)) continue;
    const id = refField(s.id) || `hod_st_${Date.now()}_${i}`;
    const nameAr = typeof s.nameAr === 'string' && s.nameAr.trim() ? s.nameAr.trim() : (typeof s.name === 'string' ? s.name.trim() : 'طالب جديد');
    const nameEn = typeof s.nameEn === 'string' && s.nameEn.trim() ? s.nameEn.trim() : (typeof s.name === 'string' ? s.name.trim() : 'New Student');
    const gradeClass = typeof s.gradeClass === 'string' && s.gradeClass.trim() ? s.gradeClass.trim().toUpperCase() : (typeof s.className === 'string' ? s.className.trim().toUpperCase() : '10A');
    const gender = hodGenderField(s.gender); // R23R13
    const busLine = typeof s.busLine === 'string' ? s.busLine : 'N/A';

    sanitizedHodStudents.push({
      ...s,
      id,
      name: typeof s.name === 'string' ? s.name : nameAr,
      nameAr,
      nameEn,
      gradeClass,
      gender,
      secondLanguage: 'German',
      busLine,
      stage: typeof s.stage === 'string' ? s.stage : 'primary',
      grade: typeof s.grade === 'string' ? s.grade : 'Grade 1',
      className: gradeClass,
      // R23R10: legacy archived:true wins over status 'active';
      // other free-string statuses preserved, junk -> 'active'.
      status: normalizeArchivedState(s).archived ? 'archived'
        : (typeof s.status === 'string' && s.status.trim() ? s.status.trim() : 'active'),
      archived: normalizeArchivedState(s).archived,
      gpa: finiteField(s.gpa), // R23R6: object gpa spread raw
      createdAt: strField(s.createdAt),
      updatedAt: parseUpdatedAt(s.updatedAt),
      deleted: normalizeArchivedState(s).deleted
    });
  }

  // Sanitize HOD Complaints
  const rawHodComplaints: any[] = Array.isArray(data.hodComplaints) ? data.hodComplaints : [];
  const sanitizedHodComplaints: Complaint[] = [];
  for (let i = 0; i < rawHodComplaints.length; i++) {
    const c = rawHodComplaints[i];
    if (!c || typeof c !== 'object' || Array.isArray(c)) continue;
    sanitizedHodComplaints.push(sanitizeComplaintRecord(c, i)); // R23R6
  }

  // Sanitize HOD Student Action Plans
  const rawHodActionPlans: any[] = Array.isArray(data.hodActionPlans) ? data.hodActionPlans : [];
  const sanitizedHodActionPlans: StudentActionPlan[] = [];
  for (let i = 0; i < rawHodActionPlans.length; i++) {
    const a = rawHodActionPlans[i];
    if (!a || typeof a !== 'object' || Array.isArray(a)) continue;
    // R23R4: shared sanitizer — the old shape rewrote actionSteps[]
    // to '' (steps lost + .map/.join crash after restore).
    sanitizedHodActionPlans.push(sanitizeActionPlanRecord(a, i));
  }

  // Sanitize HOD Visit Records
  const rawHodVisits: any[] = Array.isArray(data.hodVisits) ? data.hodVisits : [];
  const sanitizedHodVisits: VisitRecord[] = [];
  for (let i = 0; i < rawHodVisits.length; i++) {
    const v = rawHodVisits[i];
    if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
    sanitizedHodVisits.push(sanitizeVisitRecord(v, i)); // R23R6
  }

  // Sanitize Custom AI Backgrounds
  const rawCustomBg: any[] = Array.isArray(data.customAiBackgrounds) ? data.customAiBackgrounds : [];
  const sanitizedCustomBg: AICertificateBackground[] = [];
  for (let i = 0; i < rawCustomBg.length; i++) {
    const bg = rawCustomBg[i];
    if (!bg || typeof bg !== 'object' || Array.isArray(bg)) continue;
    const id = refField(bg.id) || `ai_bg_${Date.now()}_${i}`;
    // R23R13: NaN/negative createdAt kept verbatim.
    const createdAtNum = typeof bg.createdAt === 'number' && Number.isFinite(bg.createdAt) && bg.createdAt > 0
      ? bg.createdAt : Date.now();
    sanitizedCustomBg.push({
      ...bg,
      id,
      name: typeof bg.name === 'string' ? bg.name : 'Custom Background',
      // Team25: same scheme/size rule as avatars (stored cap for
      // generated backgrounds is ~1.5MB; 8M chars is generous).
      // R23R13: the https branch had NO length cap — a multi-MB
      // "URL" persisted verbatim like the avatar bug Team25 fixed.
      dataUrl: typeof bg.dataUrl === 'string' &&
        ((/^data:image\//i.test(bg.dataUrl) && bg.dataUrl.length <= 8_000_000) ||
          (/^https?:\/\//i.test(bg.dataUrl) && bg.dataUrl.length <= 4096))
        ? bg.dataUrl : '',
      createdAt: createdAtNum,
      updatedAt: parseUpdatedAt(bg.updatedAt, createdAtNum),
      deleted: deletedRecordFlag(bg)
    });
  }

  // Sanitize School Notes
  const rawSchoolNotes: any[] = Array.isArray(data.schoolNotes) ? data.schoolNotes : [];
  const sanitizedSchoolNotes: SchoolNote[] = [];
  for (let i = 0; i < rawSchoolNotes.length; i++) {
    const n = rawSchoolNotes[i];
    if (!n || typeof n !== 'object' || Array.isArray(n)) continue;
    const id = refField(n.id) || `note_${Date.now()}_${i}`;
    sanitizedSchoolNotes.push({
      ...n,
      id,
      // R23R25: 'Student'/طالب/فصل restored as a lesson note.
      type: enumField(n.type, ['class', 'student', 'lesson'] as const, 'lesson',
        { 'per_student': 'student', 'für_jeden_schüler': 'student', 'للطالب': 'student', 'per_pupil': 'student', 'لكل_ولد_وبنت': 'student', 'لكل_ولد': 'student', 'كل_الأولاد': 'student', 'لكل_طالبة': 'student', 'للتلاميذ': 'student', 'للطلاب': 'student', 'for_each_student': 'student', 'student_note': 'student', 'schülernotiz': 'student', 'pro_schüler': 'student', 'je_schüler': 'student', 'للطالبات': 'student', 'للتلميذات': 'student', 'for_every_student': 'student', 'je_student': 'student', 'pro_student': 'student', 'schülerbezogen': 'student', 'للطالبة': 'student', 'für_schüler': 'student', 'für_schülerinnen': 'student', 'for_pupils': 'student', 'schülerbezogene': 'student', 'للتلميذة': 'student', 'für_die_schülerin': 'student', 'für_kinder': 'student', 'for_kids': 'student', 'for_children': 'student', 'kindbezogene': 'student', 'student_related': 'student', 'pupil_related': 'student', 'للتلميذ': 'student', 'für_den_schüler': 'student', 'for_student': 'student', 'for_students': 'student', 'for_pupil': 'student', 'kindbezogen': 'student', 'للولد': 'student', 'للبنت': 'student', 'للأولاد': 'student', 'للبنات': 'student', 'für_den_jungen': 'student', 'für_das_mädchen': 'student', 'for_boy': 'student', 'for_girl': 'student', 'for_boys': 'student', 'for_girls': 'student', 'jungenbezogene': 'student', 'mädchenbezogene': 'student', 'عن_التلميذ': 'student', 'بخصوص_التلميذ': 'student', 'عن_الطالب': 'student', 'بخصوص_الطالب': 'student', 'for_the_student': 'student', 'about_the_student': 'student', 'about_student': 'student', 'schuelerbezogen': 'student', 'عن_الطلاب': 'student', 'بخصوص_التلاميذ': 'student', 'عن_التلاميذ': 'student', 'عن_طالب': 'student', 'بخصوص_طالب': 'student', 'about_pupils': 'student', 'about_the_pupil': 'student', 'schuelerbezogene': 'student', 'عن_الأولاد': 'student', 'بخصوص_الأولاد': 'student', 'بخصوص_العيال': 'student', 'عن_العيال': 'student', 'بخصوص_الأطفال': 'student', 'عن_الأطفال': 'student', 'about_kids': 'student', 'about_children': 'student', 'kinderbezogene': 'student', 'بخصوص_الولاد': 'student', 'عن_الولاد': 'student', 'بخصوص_البنات': 'student', 'about_the_boys': 'student', 'about_the_girls': 'student', 'بخصوص_الطلاب': 'student', 'about_the_students': 'student', 'über_die_schüler': 'student', 'about_the_pupils': 'student', 'über_die_kinder': 'student', 'عن_الطالبات': 'student', 'regarding_students': 'student', 'über_die_schülerinnen': 'student', 'über_die_mädchen': 'student', 'عن_البنات': 'student', 'regarding_pupils': 'student', 'about_schoolchildren': 'student', 'عن_التلميذات': 'student', 'über_die_jungen': 'student', 'about_learners': 'student', 'regarding_children': 'student', // R23R75 über die Jungen/about learners/regarding children lesson note // R23R74 über die Mädchen/عن البنات/regarding pupils/about schoolchildren/عن التلميذات lesson note // R23R73 about the pupils/über die Kinder/عن الطالبات/regarding students/über die Schülerinnen lesson note // R23R72 بخصوص الطلاب/about the students/über die Schüler lesson note // R23R71 بخصوص/عن الولاد/البنات/about the boys/girls lesson note // R23R70 بخصوص/عن العيال/الأطفال/about kids/children/kinderbezogene lesson note // R23R69 بخصوص/عن التلاميذ/طالب/about pupils/the pupil/schuelerbezogene/عن/بخصوص الأولاد lesson note // R23R68 عن/بخصوص التلميذ/الطالب/for/about the student lesson note // R23R67 للتلميذ/für den Schüler/for student(s)/pupil/kindbezogen/للولد/للبنت/for boy/girl lesson note // R23R66 للتلميذة/für die Schülerin/für Kinder/for kids/children/kindbezogene/student-related lesson note; R23R65 للطالبة/für Schüler/for pupils lesson note; R23R64 للطالبات/for every student/je student lesson note; R23R63 لكل طالبة/for each student lesson note; R23R62 per student/للطالب lesson note
         'لكل_التلميذات': 'student', 'جميع_التلميذات': 'student', 'for_each_pupil': 'student', 'alle_kinder': 'student', 'كل_الأطفال': 'student', 'لجميع_الأطفال': 'student', 'jeder_lernende': 'student', // R23R61 لكل ولد/كل الأولاد restored as a lesson note; R23R60 لكل التلميذات/alle Kinder/كل الأطفال
          'طالب': 'student', 'فصل': 'class', 'صف': 'class',
          'حصة': 'lesson', 'درس': 'lesson',
          // R23R55: لكل الطلاب/all students/whole class/كل
          // الفصل restored as a lesson note.
          'لكل_الطلاب': 'student', 'all_students': 'student', 'جميع_الطلاب': 'student', 'الطلاب_كلهم': 'student', 'whole_class': 'student', 'الفصل_كله': 'student', 'die_ganze_klasse': 'student', 'entire_class': 'student', 'كل_الفصل': 'student', 'لطلاب_الفصل_كلهم': 'student', 'for_the_whole_class': 'student', 'an_die_ganze_klasse': 'student', 'كل_طلاب_الفصل': 'student', 'students_of_the_class': 'student', 'لجميع_الطلاب_والطالبات': 'student', 'all_the_students': 'student', 'كل_الطلاب_والطالبات': 'student', 'alle_schülerinnen_und_schüler': 'student', 'students_and_pupils': 'student', 'الطلاب_والطالبات_كلهم': 'student', 'for_all_pupils': 'student', 'لكل_تلميذ': 'student', 'every_pupil': 'student', 'طلاب_المدرسة_كلهم': 'student', 'pupils_of_the_class': 'student', 'تلاميذ_الفصل_كلهم': 'student', 'لكل_الطلبة': 'student', 'لجميع_الطلبة': 'student', 'an_alle_lernenden': 'student', 'for_every_learner': 'student', 'all_learners': 'student', 'لكل_المتعلمين': 'student', 'جميع_المتعلمين': 'student', 'alle_lernenden': 'student', 'students_of_the_school': 'student', 'طلبة_المدرسة_كلهم': 'student', 'alle_schülerinnen': 'student', 'لجميع_التلاميذ': 'student', 'لكل_التلاميذ': 'student', 'طلبة_المدرسة': 'student', 'alle_schueler': 'student', 'für_alle_schüler': 'student', 'لجميع_التلاميذ_والطلاب': 'student', 'students_all': 'student', 'each_student': 'student', 'لكل_طالب': 'student', 'كل_التلاميذ': 'student', 'جميع_التلاميذ': 'student' }), // R23R59 alle schueler/كل التلاميذ restored as a lesson note; R23R58 alle Schülerinnen/طلبة المدرسة restored as a lesson note; R23R57 لكل الطلبة/all learners/alle Lernenden restored as a lesson note; R23R56 لجميع الطلاب والطالبات/all the students restored as a lesson note
      text: typeof n.text === 'string' ? n.text : '',
      // R23R13: junk createdAt / NaN version survived.
      createdAt: typeof n.createdAt === 'string' && Number.isFinite(Date.parse(n.createdAt))
        ? n.createdAt : new Date().toISOString(),
      updatedAt: parseUpdatedAt(n.updatedAt),
      deleted: deletedRecordFlag(n),
      version: typeof n.version === 'number' && Number.isFinite(n.version) && n.version > 0
        ? Math.round(n.version) : 1,
      // R23R30: pinned:'false' counted pinned, a string tags value
      // crashed HodHub search, numeric teacherId never matched.
      pinned: deletedFlag(n.pinned),
      tags: [...new Set(stringArrayField(n.tags).map((t) => t.trim()).filter(Boolean))],
      teacherId: refField(n.teacherId),
      teacherName: strField(n.teacherName),
      classId: refField(n.classId),
      className: typeof n.className === 'string' ? n.className : undefined,
      studentId: refField(n.studentId),
      studentName: typeof n.studentName === 'string' ? n.studentName : undefined,
      lessonId: refField(n.lessonId),
      subjectName: typeof n.subjectName === 'string' ? n.subjectName : undefined,
      date: isoDateField(n.date) || undefined, // R23R13
      periodNumber: clampIntField(n.periodNumber, 1, 16)
    });
  }

  // Sanitize Finance Accounts
  const rawFinanceAccounts: any[] = Array.isArray(data.financeAccounts) ? data.financeAccounts : [];
  const sanitizedFinanceAccounts: FinanceAccount[] = [];
  for (let i = 0; i < rawFinanceAccounts.length; i++) {
    const acc = rawFinanceAccounts[i];
    if (!acc || typeof acc !== 'object' || Array.isArray(acc)) continue;
    const id = refField(acc.id) || `facc_imp_${Date.now()}_${i}`;
    sanitizedFinanceAccounts.push({
      ...acc,
      id,
      name: typeof acc.name === 'string' ? acc.name : 'Account',
      // R23R25: 'Bank'/محفظة/credit-card reset to cash.
      type: enumField(acc.type,
        ['cash', 'bank', 'wallet', 'credit', 'investment', 'other'] as const, 'cash',
        { credit_card: 'credit', 'محفظة': 'wallet', 'بنك': 'bank',
          'بنكي': 'bank', 'نقدي': 'cash', 'استثمار': 'investment',
          'ائتمان': 'credit' }),
      openingBalance: sanitizeNumber(acc.openingBalance, 0),
      currentBalance: sanitizeNumber(acc.currentBalance, 0),
      // Army12 #7: every other numeric account field too — a string
      // initialBalance concatenated with each transaction amount
      // ("1000" + 500 = 1000500), and string investment totals did
      // the same in the generation loops.
      initialBalance: sanitizeOptionalNumber(acc.initialBalance),
      initialCapital: sanitizeOptionalNumber(acc.initialCapital),
      totalContributions: sanitizeOptionalNumber(acc.totalContributions),
      accumulatedReturns: sanitizeOptionalNumber(acc.accumulatedReturns),
      creditLimit: sanitizeOptionalNumber(acc.creditLimit),
      annualInterestRate: sanitizeOptionalNumber(acc.annualInterestRate),
      annualRate: sanitizeOptionalNumber(acc.annualRate),
      recurringContributionAmount: sanitizeOptionalNumber(acc.recurringContributionAmount),
      // Marker dates: keep only a real calendar date, else absent
      // (a garbage/empty nextContributionDate silently stopped
      // generation forever — army12 #6).
      nextContributionDate: normalizeDateToISO(String(acc.nextContributionDate || '').substring(0, 10)) || undefined,
      lastCompoundedDate: normalizeDateToISO(String(acc.lastCompoundedDate || '').substring(0, 10)) || undefined,
      investmentAccrualStartDate: normalizeDateToISO(String(acc.investmentAccrualStartDate || '').substring(0, 10)) || undefined,
      // R23R27: lowercase 'egp' stayed lowercase in every amount
      // (profile currency learned this in R15, account never did).
      currency: (() => { const cur = typeof acc.currency === 'string'
          ? acc.currency.trim() : '';
        return cur ? (/^[A-Za-z]{3}$/.test(cur) ? cur.toUpperCase() : cur)
          : 'EGP'; })(),
      createdAt: typeof acc.createdAt === 'string' ? acc.createdAt : new Date().toISOString(),
      updatedAt: parseUpdatedAt(acc.updatedAt),
      deleted: deletedRecordFlag(acc), // R23R23 finance tombstone spellings
      version: typeof acc.version === 'number' ? acc.version : 1
    });
  }

  // Sanitize Finance Categories
  const rawFinanceCategories: any[] = Array.isArray(data.financeCategories) ? data.financeCategories : [];
  const sanitizedFinanceCategories: FinanceCategory[] = [];
  for (let i = 0; i < rawFinanceCategories.length; i++) {
    const cat = rawFinanceCategories[i];
    if (!cat || typeof cat !== 'object' || Array.isArray(cat)) continue;
    const id = refField(cat.id) || `fcat_imp_${Date.now()}_${i}`;
    sanitizedFinanceCategories.push({
      ...cat,
      id,
      name: typeof cat.name === 'string' ? cat.name : 'Category',
      // R23R25: 'Expense'/مصروف reset to income.
      type: enumField(cat.type, ['income', 'expense', 'transfer'] as const, 'income',
        { 'مصروف': 'expense', 'مصروفات': 'expense', 'إيراد': 'income',
          'دخل': 'income', 'تحويل': 'transfer' }),
      createdAt: typeof cat.createdAt === 'string' ? cat.createdAt : new Date().toISOString(),
      updatedAt: parseUpdatedAt(cat.updatedAt),
      deleted: deletedRecordFlag(cat), // R23R23
      version: typeof cat.version === 'number' ? cat.version : 1
    });
  }

  // Sanitize Finance Transactions
  const rawFinanceTransactions: any[] = Array.isArray(data.financeTransactions) ? data.financeTransactions : [];
  const sanitizedFinanceTransactions: FinanceTransaction[] = [];
  for (let i = 0; i < rawFinanceTransactions.length; i++) {
    const tx = rawFinanceTransactions[i];
    if (!tx || typeof tx !== 'object' || Array.isArray(tx)) continue;
    const id = refField(tx.id) || `ftx_imp_${Date.now()}_${i}`;
    sanitizedFinanceTransactions.push({
      ...tx,
      id,
      // R20-data4: investment_return/adjustment are real types; a
      // negative adjustment keeps its sign; a missing accountId is
      // NOT invented as acc_main_cash.
      // R23R25: 'EXPENSE'/مصروف reset to income.
      type: enumField(tx.type,
        ['income', 'expense', 'transfer', 'adjustment', 'investment_return'] as const,
        'income',
        { 'مصروف': 'expense', 'إيراد': 'income', 'دخل': 'income',
          'تحويل': 'transfer', 'تسوية': 'adjustment',
          'عائد_استثمار': 'investment_return' }),
      // R20P2-9: a negative investment_return is a real loss — keep
      // its sign like adjustment instead of clipping it to 0.
      amount: (['adjustment', 'investment_return', 'تسوية', 'عائد_استثمار'].includes(
        String(tx.type || '').trim().toLowerCase().replace(/[-\s]+/g, '_')))
        ? sanitizeNumber(tx.amount, 0) : Math.max(0, sanitizeNumber(tx.amount, 0)),
      accountId: refField(tx.accountId) || '',
      // R20P2-9: quarantine-mark orphans (no/unknown account) instead
      // of inventing one — income readers exclude them, UI can surface.
      ...((typeof tx.accountId !== 'string' || !tx.accountId || !sanitizedFinanceAccounts.some(a => a.id === tx.accountId))
        ? { orphanedAccount: true } : {}),
      toAccountId: refField(tx.toAccountId),
      categoryId: refField(tx.categoryId),
      date: typeof tx.date === 'string' ? tx.date : formatLocalDate(),
      note: typeof tx.note === 'string' ? tx.note : '',
      relatedStudentId: refField(tx.relatedStudentId),
      relatedPaymentId: refField(tx.relatedPaymentId),
      createdAt: typeof tx.createdAt === 'string' ? tx.createdAt : new Date().toISOString(),
      updatedAt: parseUpdatedAt(tx.updatedAt),
      deleted: deletedRecordFlag(tx), // R23R23
      version: typeof tx.version === 'number' ? tx.version : 1
    });
  }

  // Sanitize Finance Recurring
  const rawFinanceRecurring: any[] = Array.isArray(data.financeRecurring) ? data.financeRecurring : [];
  const sanitizedFinanceRecurring: FinanceRecurring[] = [];
  for (let i = 0; i < rawFinanceRecurring.length; i++) {
    const rec = rawFinanceRecurring[i];
    if (!rec || typeof rec !== 'object' || Array.isArray(rec)) continue;
    const id = refField(rec.id) || `frec_imp_${Date.now()}_${i}`;
    sanitizedFinanceRecurring.push({
      ...rec,
      id,
      name: typeof rec.name === 'string' ? rec.name : 'Recurring',
      amount: Math.max(0, sanitizeNumber(rec.amount, 0)),
      categoryId: refField(rec.categoryId) || '',
      accountId: refField(rec.accountId) || '', // R20-data4: never invent an account
      ...((typeof rec.accountId !== 'string' || !rec.accountId || !sanitizedFinanceAccounts.some(a => a.id === rec.accountId)) ? { orphanedAccount: true } : {}), // R20P2-9
      // R23R25: 'Weekly'/شهري/سنوي reset to monthly.
      frequency: enumField(rec.frequency,
        ['daily', 'weekly', 'monthly', 'yearly'] as const, 'monthly',
        { 'يومي': 'daily', 'أسبوعي': 'weekly', 'شهري': 'monthly',
          'سنوي': 'yearly', annual: 'yearly' }),
      dueDayOfMonth: sanitizeOptionalNumber(rec.dueDayOfMonth),
      lastPaidDate: typeof rec.lastPaidDate === 'string' ? rec.lastPaidDate : undefined,
      createdAt: typeof rec.createdAt === 'string' ? rec.createdAt : new Date().toISOString(),
      updatedAt: parseUpdatedAt(rec.updatedAt),
      deleted: deletedRecordFlag(rec), // R23R23
      version: typeof rec.version === 'number' ? rec.version : 1
    });
  }

  // Sanitize Finance Installments
  const rawFinanceInstallments: any[] = Array.isArray(data.financeInstallments) ? data.financeInstallments : [];
  const sanitizedFinanceInstallments: FinanceInstallment[] = [];
  for (let i = 0; i < rawFinanceInstallments.length; i++) {
    const inst = rawFinanceInstallments[i];
    if (!inst || typeof inst !== 'object' || Array.isArray(inst)) continue;
    const id = refField(inst.id) || `finst_imp_${Date.now()}_${i}`;
    
    const orig = Math.max(0, sanitizeNumber(inst.originalAmount ?? inst.amount, 0));
    const down = Math.max(0, sanitizeNumber(inst.downPayment, 0));
    const instAmt = Math.max(0, sanitizeNumber(inst.installmentAmount ?? inst.amountPerInstallment, 0));
    const totalCount = sanitizeNumber(inst.totalInstallments, 1);
    const paidCount = sanitizeNumber(inst.paidInstallments ?? inst.currentInstallment, 0);
    const remaining = Math.max(0, sanitizeNumber(inst.remainingAmount ?? inst.remainingBalance, orig ? Math.max(0, orig - down - paidCount * instAmt) : 0));
    const dueDate = typeof inst.nextDueDate === 'string' ? inst.nextDueDate : (typeof inst.firstDueDate === 'string' ? inst.firstDueDate : (typeof inst.dueDate === 'string' ? inst.dueDate : formatLocalDate()));

    sanitizedFinanceInstallments.push({
      ...inst,
      id,
      name: typeof inst.name === 'string' ? inst.name : 'Installment',
      categoryId: refField(inst.categoryId) || '',
      accountId: refField(inst.accountId) || '', // R20-data4
      ...((typeof inst.accountId !== 'string' || !inst.accountId || !sanitizedFinanceAccounts.some(a => a.id === inst.accountId)) ? { orphanedAccount: true } : {}), // R20P2-9
      originalAmount: orig,
      downPayment: down,
      installmentAmount: instAmt,
      totalInstallments: totalCount,
      paidInstallments: paidCount,
      remainingAmount: remaining,
      // R23R25: 'MONTHLY'/أسبوعي kept raw for exact-match consumers.
      frequency: enumField(inst.frequency,
        ['daily', 'weekly', 'monthly', 'yearly'] as const, 'monthly',
        { 'يومي': 'daily', 'أسبوعي': 'weekly', 'شهري': 'monthly',
          'سنوي': 'yearly', annual: 'yearly' }),
      firstDueDate: typeof inst.firstDueDate === 'string' ? inst.firstDueDate : dueDate,
      nextDueDate: dueDate,
      // R23R25: 'Completed'/متأخر restored active.
      status: enumField(inst.status, ['active', 'completed', 'overdue'] as const,
        'active',
        { done: 'completed', 'مكتمل': 'completed', 'منتهي': 'completed',
          'متأخر': 'overdue', 'نشط': 'active' }),
      // R23R17: notificationsEnabled:'false' restored ON via Boolean().
      notificationsEnabled: boolField(inst.notificationsEnabled, true),
      notes: typeof inst.notes === 'string' ? inst.notes : undefined,
      createdAt: typeof inst.createdAt === 'string' ? inst.createdAt : new Date().toISOString(),
      updatedAt: parseUpdatedAt(inst.updatedAt),
      deleted: deletedRecordFlag(inst), // R23R23 status:'deleted' too
      version: typeof inst.version === 'number' ? inst.version : 1
    });
  }

  // Sanitize Lernstudio Sets
  const rawLernstudioSets: any[] = Array.isArray(data.lernstudioSets) ? data.lernstudioSets : [];
  const sanitizedLernstudioSets: LernstudioSet[] = [];
  for (let i = 0; i < rawLernstudioSets.length; i++) {
    const set = rawLernstudioSets[i];
    if (!set || typeof set !== 'object' || Array.isArray(set)) continue;
    const id = refField(set.id) || `set_${Date.now()}_${i}`;
    // N9-S2: a restore must reproduce the backup, not mutate it — do NOT
    // apply stripHeavyGrammarMediaForSync here. That strip is a P2P/sync
    // payload concern; on the restore path it permanently deleted data-URL
    // item images/audio from the teacher's own sets (including sets the
    // backup never contained, via the merge below). Media is preserved
    // verbatim; normalizeLernstudioSet only fixes shape.
    const normalized = normalizeLernstudioSet({
      ...set,
      id,
      title: typeof set.title === 'string' ? set.title : 'Untitled Set',
      level: set.level || 'A1',
      topic: typeof set.topic === 'string' ? set.topic : 'General',
      difficulty: set.difficulty || 'easy',
      items: Array.isArray(set.items) ? set.items : [],
      customExercises: Array.isArray(set.customExercises) ? set.customExercises : [],
      createdAt: typeof set.createdAt === 'string' ? set.createdAt : new Date().toISOString(),
      updatedAt: parseUpdatedAt(set.updatedAt)
    });
    sanitizedLernstudioSets.push(normalized);
  }

  // Sanitize School & HOD Settings
  const rawSchool = data.schoolSettings || data.profile?.schoolSettings;
  const sanitizedSchool = sanitizeSchoolSettings(rawSchool);

  const sanitizedProfile = isPlainRecord(data.profile) ? {
    ...data.profile,
    // R23R3: typed profile fields were spread raw — an object
    // email/currency/avatarUrl or a string workingDays reached
    // render/storage verbatim, and a corrupt schoolSettings that
    // sanitizeSchoolSettings rejected fell back to the RAW value.
    id: refField(data.profile.id) || 't1', // R23R30 numeric profile id
    displayName: typeof data.profile.displayName === 'string' ? data.profile.displayName : 'Teacher',
    // R23R7: name/defaultLocation spread raw — an object name reached
    // certificate teacherName and an object location the lesson form.
    name: strField(data.profile.name),
    defaultLocation: strField(data.profile.defaultLocation),
    displayNameEn: typeof data.profile.displayNameEn === 'string' ? data.profile.displayNameEn : (typeof data.profile.nameEn === 'string' ? data.profile.nameEn : undefined),
    displayNameAr: typeof data.profile.displayNameAr === 'string' ? data.profile.displayNameAr : (typeof data.profile.nameAr === 'string' ? data.profile.nameAr : undefined),
    nameEn: typeof data.profile.nameEn === 'string' ? data.profile.nameEn : (typeof data.profile.displayNameEn === 'string' ? data.profile.displayNameEn : undefined),
    nameAr: typeof data.profile.nameAr === 'string' ? data.profile.nameAr : (typeof data.profile.displayNameAr === 'string' ? data.profile.displayNameAr : undefined),
    email: strField(data.profile.email) || '',
    avatarUrl: safeAvatarUrl(data.profile.avatarUrl) || '',
    // R23R15: a lowercase code stayed lowercase in every amount.
    currency: (() => { const c = strField(data.profile.currency)?.trim();
      return c ? (/^[A-Za-z]{3}$/.test(c) ? c.toUpperCase() : c) : 'EGP'; })(),
    // R23R14 'DE' dropped; R23R17 BCP47 'de-DE'/'ar_EG' too.
    language: (() => { const l = typeof data.profile.language === 'string'
        ? data.profile.language.trim().toLowerCase().split(/[-_]/)[0] : '';
      return ['ar', 'en', 'de'].includes(l) ? l as 'ar' | 'en' | 'de' : undefined; })(),
    phone: strField(data.profile.phone),
    instaPayId: strField(data.profile.instaPayId),
    vodafoneCashNumber: strField(data.profile.vodafoneCashNumber),
    bankAccount: strField(data.profile.bankAccount),
    paymentLink: safeHttpLink(data.profile.paymentLink),
    instagramAccount: strField(data.profile.instagramAccount),
    whatsappNumber: strField(data.profile.whatsappNumber),
    isGoogleConnected: boolField(data.profile.isGoogleConnected, false),
    lastSyncedAt: strField(data.profile.lastSyncedAt) ?? null,
    workingHours: sanitizeWorkingHours(data.profile.workingHours)
      || { workingDays: [1, 2, 3, 4, 5, 6], startTime: '09:00', endTime: '21:00' },
    weeklyWorkingHours: sanitizeWeeklyWorkingHours(data.profile.weeklyWorkingHours),
    defaultZoomLink: safeHttpLink(data.profile.defaultZoomLink) || '',
    defaultMeetLink: safeHttpLink(data.profile.defaultMeetLink) || '',
    // R23R15: an invalid timezone survived restore and was sent to
    // Zoom verbatim — every meeting create then failed.
    defaultZoomTimezone: (() => { const tz = strField(data.profile.defaultZoomTimezone)?.trim();
      if (!tz) return undefined;
      // R23R17: canonicalize case ('africa/cairo' -> 'Africa/Cairo').
      try { return new Intl.DateTimeFormat('en-US', { timeZone: tz })
        .resolvedOptions().timeZone; }
      catch { return undefined; } })(),
    includeOfflineInGoogleCalendar: optBoolField(data.profile.includeOfflineInGoogleCalendar), // R23R14
    enableLessonAlerts: optBoolField(data.profile.enableLessonAlerts), // R23R14
    enableBrowserPush: optBoolField(data.profile.enableBrowserPush), // R23R14
    parentMessageTemplates: isPlainRecord(data.profile.parentMessageTemplates)
      ? Object.fromEntries(Object.entries(data.profile.parentMessageTemplates)
          .filter(([, v]) => typeof v === 'string'))
      : undefined,
    // R23R13: negative goals / fraction streak reached the dashboard
    // progress math verbatim.
    weeklyIncomeGoal: (() => { const g = finiteField(data.profile.weeklyIncomeGoal); return g !== undefined && g >= 0 ? g : undefined; })(),
    monthlyIncomeGoal: (() => { const g = finiteField(data.profile.monthlyIncomeGoal); return g !== undefined && g >= 0 ? g : undefined; })(),
    financeStreak: clampIntField(data.profile.financeStreak, 0, 100000),
    financeLastActivityDate: strField(data.profile.financeLastActivityDate),
    schoolSettings: sanitizedSchool
  } : undefined;

  // Sanitize RecentlyDeleted & PurgedRecordTombstone entries
  let sanitizedRecentlyDeleted: RecentlyDeletedData | undefined = undefined;
  const rawRec = data.recentlyDeleted || data.profile?.recentlyDeleted;
  if (rawRec && typeof rawRec === 'object' && !Array.isArray(rawRec)) {
    const rawPurged: any[] = Array.isArray(rawRec.purgedRecords) ? rawRec.purgedRecords : [];
    const sanitizedPurged: PurgedRecordTombstone[] = [];
    const validTombstoneTypes = new Set<PurgedRecordTombstone['type']>([
      'student',
      'group',
      'lesson',
      'schoolNotes',
      'notifications',
      'homeworkAssignments',
      'homeworkAssignment',
      'homeworkSubmissions',
      'certificates',
      'certificate',
      'hodStudents',
      'hodComplaints',
      'hodActionPlans',
      'hodVisits',
      'customAiBackgrounds',
      // S8-40: same type set as mergeEngine/types — these used to fall
      // back to 'student' and cascade against the wrong entity.
      'lernstudioSet',
      'lernstudioSets',
      'payment'
    ]);
    for (const p of rawPurged) {
      // R23R29: a numeric-id tombstone was dropped whole — the
      // purged record resurrects on the next merge.
      const purgedId = typeof p?.id === 'string' && p.id.trim() ? p.id.trim()
        : (typeof p?.id === 'number' && Number.isFinite(p.id)
          ? String(p.id) : '');
      if (!p || typeof p !== 'object' || !purgedId) continue;
      // S8-40: unknown types keep their raw type (purge by id, no
      // cascade) — never silently re-typed as 'student'.
      const validType: PurgedRecordTombstone['type'] = p.type;
      const updatedAt = sanitizeNumber(p.updatedAt, Date.now());
      sanitizedPurged.push({
        id: purgedId,
        type: validType,
        purgedAt: typeof p.purgedAt === 'string' && p.purgedAt.trim() ? p.purgedAt : new Date(updatedAt).toISOString(),
        updatedAt,
        originRevision: sanitizeNumber(p.originRevision, 1)
      });
    }

    const sanitizeDeletedEntries = <T extends { id: string }>(arr: any[]): { item: T; deletedAt: string }[] => {
      if (!Array.isArray(arr)) return [];
      const entries = arr
        .filter(e => e && typeof e === 'object' && e.item
          && ((typeof e.item.id === 'string' && e.item.id.trim())
            || (typeof e.item.id === 'number' && Number.isFinite(e.item.id))))
        .map(e => ({
          // R20-data14: preserve unlinkedStudentIds (group restore
          // re-linking) and other entry metadata.
          ...e,
          item: { ...e.item, id: String(e.item.id).trim() } as T,
          deletedAt: typeof e.deletedAt === 'string' && e.deletedAt.trim() ? e.deletedAt : new Date().toISOString(),
          ...(Array.isArray(e.unlinkedStudentIds)
            ? { unlinkedStudentIds: [...new Set(e.unlinkedStudentIds
                .filter((x: any) => typeof x === 'string' && x.trim())
                .map((x: string) => x.trim()))] }
            : {})
        }));
      // R23R29: duplicate trash entries for one id double-restored;
      // the newest deletion wins.
      const byId = new Map<string, typeof entries[number]>();
      for (const e of entries) {
        const prev = byId.get(e.item.id);
        if (!prev || Date.parse(e.deletedAt) >= Date.parse(prev.deletedAt)) {
          byId.set(e.item.id, e);
        }
      }
      return [...byId.values()];
    };

    sanitizedRecentlyDeleted = mergeRecentlyDeleted(
      { students: [], groups: [], lessons: [], purgedRecords: [] },
      {
        students: sanitizeDeletedEntries<Student>(rawRec.students),
        groups: sanitizeDeletedEntries<Group>(rawRec.groups),
        lessons: sanitizeDeletedEntries<Lesson>(rawRec.lessons),
        // S8-40: trashed sets/payments were dropped by sanitization.
        sets: sanitizeDeletedEntries<any>(rawRec.sets),
        payments: sanitizeDeletedEntries<any>(rawRec.payments),
        purgedRecords: mergePurgedTombstones([], sanitizedPurged)
      }
    );
  }

  const rawGrainLearning: any[] = Array.isArray(data.grainGroupLearningRecords) ? data.grainGroupLearningRecords : [];
  const sanitizedGrainLearning: GrainGroupLearningRecord[] = [];
  for (const item of rawGrainLearning) {
    const clean = sanitizeGrainGroupLearningRecord(item);
    if (clean) {
      if (!validGroupIds.has(clean.groupId) && rawGroups.length > 0) {
        clean.obsoleteGroup = true;
      }
      sanitizedGrainLearning.push(clean);
    }
  }

  // R20-data6: duplicate ids inside a collection are dropped here
  // (newest wins, R20-fix3) instead of entering replace-restore
  // doubled and being renamed at boot with references left pointing
  // at the first copy.
  // R20-fix3 (army16 P3-6): import avatar ceiling is storage-driven
  // (see INLINE_AVATAR_IMPORT_BUDGET_CHARS), not the 8 MB export
  // budget; any photo actually dropped is counted for the UI.
  const dedupedStudents = dedupeById(sanitizedStudents);
  const cappedStudents = capInlineAvatars(dedupedStudents, INLINE_AVATAR_IMPORT_BUDGET_CHARS);
  droppedAvatarCount += dedupedStudents.filter(
    (st, i) => typeof st?.avatarUrl === 'string' && st.avatarUrl && !cappedStudents[i]?.avatarUrl
  ).length;
  const sanitizedPayloadData = {
    ...data,
    students: cappedStudents,
    groups: dedupeById(sanitizedGroups),
    lessons: dedupeById(sanitizedLessons),
    payments: dedupeById(sanitizedPayments),
    notifications: dedupeById(sanitizedNotifications),
    certificates: dedupeById(sanitizedCertificates),
    hodStudents: dedupeById(sanitizedHodStudents),
    hodComplaints: dedupeById(sanitizedHodComplaints),
    hodActionPlans: dedupeById(sanitizedHodActionPlans),
    hodVisits: dedupeById(sanitizedHodVisits),
    customAiBackgrounds: dedupeById(sanitizedCustomBg),
    schoolNotes: dedupeById(sanitizedSchoolNotes),
    lernstudioSets: dedupeById(sanitizedLernstudioSets),
    financeAccounts: dedupeById(sanitizedFinanceAccounts),
    financeCategories: dedupeById(sanitizedFinanceCategories),
    financeTransactions: dedupeById(sanitizedFinanceTransactions),
    financeRecurring: dedupeById(sanitizedFinanceRecurring),
    financeInstallments: dedupeById(sanitizedFinanceInstallments),
    // R20P2-15: dedupe EVERY sanitized collection, incl. todos /
    // financeNotifications / zoom / grain (previously passed raw).
    grainGroupLearningRecords: dedupeById(sanitizedGrainLearning as any[]),
    // R23R28: financeNotifications was dedupe-only raw — object
    // title, string amount, 'Critical'/'Installment' spellings,
    // read:'false', junk dates and deleted:'yes' restored verbatim.
    financeNotifications: Array.isArray(data.financeNotifications)
      ? dedupeById(data.financeNotifications
          .filter((x: any) => x && typeof x === 'object' && !Array.isArray(x))
          .map((x: any, i: number) => ({
            ...x,
            // R23R29: a numeric id was regenerated, breaking refs.
            id: typeof x.id === 'string' && x.id.trim() ? x.id.trim()
              : (typeof x.id === 'number' && Number.isFinite(x.id)
                ? String(x.id) : `fnotif_imp_${i}`),
            title: strField(x.title) || 'Notification',
            message: strField(x.message) || '',
            amount: sanitizeOptionalNumber(x.amount),
            priority: enumField(x.priority,
              ['critical', 'warning', 'informational'] as const, 'informational',
              { high: 'critical', urgent: 'critical', 'حرجة': 'critical',
                'عالية': 'critical', 'تحذير': 'warning', 'متوسطة': 'warning',
                info: 'informational', 'معلومات': 'informational' }),
            read: boolField(x.read, false),
            relatedId: refField(x.relatedId),
            type: enumField(x.type,
              ['recurring', 'installment', 'investment', 'system'] as const,
              'system',
              { 'قسط': 'installment', 'أقساط': 'installment',
                'متكرر': 'recurring', 'استثمار': 'investment',
                'نظام': 'system' }),
            dueDate: isoDateField(x.dueDate) || undefined,
            createdAt: typeof x.createdAt === 'string'
              && Number.isFinite(Date.parse(x.createdAt))
              ? x.createdAt : new Date().toISOString(),
            updatedAt: parseUpdatedAt(x.updatedAt),
            deleted: deletedRecordFlag(x),
          })))
      : undefined,
    // R23R29: typed sanitizers (see helpers above) — these four
    // plus homework below were dedupe-only raw.
    groupWeeklySessions: sanitizeGroupWeeklySessions(data.groupWeeklySessions),
    zoomMeetingRecords: sanitizeZoomMeetingRecords(data.zoomMeetingRecords),
    zoomMeetingHistory: sanitizeZoomMeetingHistory(data.zoomMeetingHistory),
    grainRecordingMatches: sanitizeGrainRecordingMatches(data.grainRecordingMatches),
    schoolSettings: sanitizedSchool,
    profile: sanitizedProfile,
    // FIX165-E (07-2): top-level partial-backup sections were spread
    // raw via ...data above; sanitize their shapes before any
    // restore path folds them into the profile.
    workingHours: sanitizeWorkingHours(data.workingHours),
    parentMessageTemplates: data.parentMessageTemplates && typeof data.parentMessageTemplates === 'object' && !Array.isArray(data.parentMessageTemplates)
      ? Object.fromEntries(Object.entries(data.parentMessageTemplates).filter(([, v]) => typeof v === 'string'))
      : undefined,
    meetingLinks: data.meetingLinks && typeof data.meetingLinks === 'object' && !Array.isArray(data.meetingLinks)
      ? {
          ...(safeHttpLink(data.meetingLinks.defaultZoomLink) ? { defaultZoomLink: safeHttpLink(data.meetingLinks.defaultZoomLink) } : {}),
          ...(safeHttpLink(data.meetingLinks.defaultMeetLink) ? { defaultMeetLink: safeHttpLink(data.meetingLinks.defaultMeetLink) } : {}),
        }
      : undefined,
    recentlyDeleted: sanitizedRecentlyDeleted,
    // R23R29: padded/duplicate ids in the string-list sections
    // never matched the trimmed ids consumers look up.
    dismissedDashboardLessons: Array.isArray(data.dismissedDashboardLessons)
      ? [...new Set(data.dismissedDashboardLessons
          .map((id: any) => refField(id))
          .filter((id: any): id is string => !!id))] // R23R30 numeric ids
      : undefined,
    // R23R3: shape-sanitized (see helpers above) — raw sections
    // crashed render on restore; absent stays undefined.
    notificationSettings: sanitizeNotificationSettings(data.notificationSettings),
    inspirationSettings: sanitizeInspirationSettings(data.inspirationSettings),
    inspirationMessages: sanitizeInspirationMessages(data.inspirationMessages),
    reportLanguage: (() => { const l = typeof data.reportLanguage === 'string'
        ? data.reportLanguage.trim().toLowerCase().split(/[-_]/)[0] : '';
      return ['ar', 'en', 'de'].includes(l) ? l : undefined; })(), // R23R14/R17
    // R23R15: duplicate ids restored duplicate dock/sidebar tabs.
    mobileBottomNavOrder: Array.isArray(data.mobileBottomNavOrder)
      ? [...new Set(data.mobileBottomNavOrder
          .filter((id: any) => typeof id === 'string' && id.trim())
          .map((id: string) => id.trim()))]
      : undefined,
    sidebarNavOrder: Array.isArray(data.sidebarNavOrder)
      ? [...new Set(data.sidebarNavOrder
          .filter((id: any) => typeof id === 'string' && id.trim())
          .map((id: string) => id.trim()))]
      : undefined,
    // R23R12: todos passed raw — object text crashed the widget,
    // completed:'false' rendered done, impossible dueDate / junk
    // createdAt survived. Type every field; textless rows drop.
    todos: Array.isArray(data.todos) ? dedupeById(data.todos
      .filter((x: any) => x && typeof x === 'object' && !Array.isArray(x)
        && typeof x.text === 'string' && x.text.trim())
      .map((x: any, i: number) => ({
        ...x,
        id: typeof x.id === 'string' && x.id.trim() ? x.id.trim()
          : (typeof x.id === 'number' && Number.isFinite(x.id) ? String(x.id) : `todo_imp_${i}`),
        text: x.text,
        // R23R24: completed yes/on/'1' and done/isCompleted restored open.
        completed: deletedFlag(x.completed) || deletedFlag(x.done)
          || deletedFlag(x.isCompleted),
        dueDate: typeof x.dueDate === 'string' && normalizeDateToISO(x.dueDate)
          ? normalizeDateToISO(x.dueDate) : undefined,
        category: typeof x.category === 'string' ? x.category : undefined,
        createdAt: typeof x.createdAt === 'number' && Number.isFinite(x.createdAt) && x.createdAt > 0
          ? x.createdAt : parseUpdatedAt(x.createdAt),
        // R23R24: field-only deletedFlag resurrected todos tombstoned
        // as isDeleted/deletedAt/status:'deleted' (every other
        // collection already uses the whole-record flag).
        deleted: deletedRecordFlag(x),
      }))) : undefined,
    // P17 (fifth-pass 2026-12-07): the dispatch-queue / morning /
    // payment-reminder "sent" markers, carried as raw key/value pairs
    // (see whatsappQueueUtils.collectDispatchedSentState). Sanitized
    // below: only known sent-state keys, string JSON values, bounded
    // count + size, so a hostile backup cannot smuggle arbitrary keys
    // into localStorage on restore.
    dispatchedSentState: sanitizeDispatchedSentState(data.dispatchedSentState),
    // R23R2: theme/accentColor/pickerNames/prunedLessonIds/homework
    // used to pass through the ...data spread unsanitized. A corrupt
    // accentColor object was persisted and then crashed
    // applyAccentToDocument (.replace on a non-string) on every boot;
    // non-string picker/pruned entries and non-object homework rows
    // reached storage verbatim. Whitelist/filter like reportLanguage.
    theme: typeof data.theme === 'string' && ['light', 'dark', 'amoled', 'tinted'].includes(data.theme.trim().toLowerCase()) ? data.theme.trim().toLowerCase() : undefined, // R23R14 'Dark' dropped
    accentColor: typeof data.accentColor === 'string' && /^[A-Za-z0-9#_-]{1,32}$/.test(data.accentColor.trim())
      ? data.accentColor.trim() : undefined,
    pickerNames: Array.isArray(data.pickerNames)
      ? [...new Set(data.pickerNames
          .filter((n: any) => typeof n === 'string' && n.trim())
          .map((n: string) => n.trim()))].slice(0, 5000)
      : undefined,
    prunedLessonIds: Array.isArray(data.prunedLessonIds)
      ? [...new Set(data.prunedLessonIds
          .map((id: any) => refField(id))
          .filter((id: any): id is string => !!id))] // R23R30 numeric ids
      : undefined,
    homeworkAssignments: sanitizeHomeworkAssignments(data.homeworkAssignments),
    homeworkSubmissions: sanitizeHomeworkSubmissions(data.homeworkSubmissions),
    // R23R29: dashboardPrefs rode the ...data spread raw — a
    // non-record section restored verbatim.
    dashboardPrefs: isPlainRecord(data.dashboardPrefs)
      ? data.dashboardPrefs : undefined,
    localState: sanitizeBackupLocalState((data as any).localState),
    activeLessonSessionState:
      data.activeLessonSessionState && typeof data.activeLessonSessionState === 'object' &&
      !Array.isArray(data.activeLessonSessionState)
        ? {
            session:
              data.activeLessonSessionState.session &&
              typeof data.activeLessonSessionState.session === 'object' &&
              !Array.isArray(data.activeLessonSessionState.session) &&
              refField(data.activeLessonSessionState.session.lessonId)
                ? { ...data.activeLessonSessionState.session,
                    lessonId: refField(data.activeLessonSessionState.session.lessonId) }
                : null,
            updatedAt: sanitizeNumber(data.activeLessonSessionState.updatedAt, 0),
          }
        : undefined
  };

  // Team25: a collection whose every entry was junk sanitizes to
  // [] — indistinguishable from an intentionally empty section, so
  // a replace restore wiped the live collection behind a success
  // message. A non-empty raw section with zero usable records is
  // corruption; refuse the file instead.
  const junkOnlyChecks: { key: string; raw: unknown; clean: unknown }[] = [
    { key: 'students', raw: data.students, clean: sanitizedPayloadData.students },
    { key: 'groups', raw: data.groups, clean: sanitizedPayloadData.groups },
    { key: 'lessons', raw: data.lessons, clean: sanitizedPayloadData.lessons },
    { key: 'payments', raw: data.payments, clean: sanitizedPayloadData.payments },
    { key: 'notifications', raw: data.notifications, clean: sanitizedPayloadData.notifications },
    { key: 'certificates', raw: data.certificates, clean: sanitizedPayloadData.certificates },
    { key: 'schoolNotes', raw: data.schoolNotes, clean: sanitizedPayloadData.schoolNotes },
    { key: 'lernstudioSets', raw: data.lernstudioSets, clean: sanitizedPayloadData.lernstudioSets },
    { key: 'financeAccounts', raw: data.financeAccounts, clean: sanitizedPayloadData.financeAccounts },
    { key: 'financeTransactions', raw: data.financeTransactions, clean: sanitizedPayloadData.financeTransactions },
    { key: 'homeworkAssignments', raw: data.homeworkAssignments, clean: sanitizedPayloadData.homeworkAssignments },
    { key: 'homeworkSubmissions', raw: data.homeworkSubmissions, clean: sanitizedPayloadData.homeworkSubmissions },
    { key: 'todos', raw: data.todos, clean: sanitizedPayloadData.todos },
    // R23R5: the guard stopped at the collections above — a
    // junk-only hodVisits/financeTransactions/customAiBackgrounds
    // section sanitized to [] and a replace restore wiped the live
    // supervision/finance/background data behind a success message,
    // exactly what this check exists to refuse.
    { key: 'hodStudents', raw: data.hodStudents, clean: sanitizedPayloadData.hodStudents },
    { key: 'hodComplaints', raw: data.hodComplaints, clean: sanitizedPayloadData.hodComplaints },
    { key: 'hodActionPlans', raw: data.hodActionPlans, clean: sanitizedPayloadData.hodActionPlans },
    { key: 'hodVisits', raw: data.hodVisits, clean: sanitizedPayloadData.hodVisits },
    { key: 'customAiBackgrounds', raw: data.customAiBackgrounds, clean: sanitizedPayloadData.customAiBackgrounds },
    { key: 'financeCategories', raw: data.financeCategories, clean: sanitizedPayloadData.financeCategories },
    { key: 'financeRecurring', raw: data.financeRecurring, clean: sanitizedPayloadData.financeRecurring },
    { key: 'financeInstallments', raw: data.financeInstallments, clean: sanitizedPayloadData.financeInstallments },
    { key: 'financeNotifications', raw: data.financeNotifications, clean: sanitizedPayloadData.financeNotifications },
    { key: 'inspirationMessages', raw: data.inspirationMessages, clean: sanitizedPayloadData.inspirationMessages },
    { key: 'zoomMeetingRecords', raw: data.zoomMeetingRecords, clean: sanitizedPayloadData.zoomMeetingRecords },
    { key: 'zoomMeetingHistory', raw: data.zoomMeetingHistory, clean: sanitizedPayloadData.zoomMeetingHistory },
    { key: 'grainRecordingMatches', raw: data.grainRecordingMatches, clean: sanitizedPayloadData.grainRecordingMatches },
    { key: 'groupWeeklySessions', raw: data.groupWeeklySessions, clean: sanitizedPayloadData.groupWeeklySessions },
    { key: 'grainGroupLearningRecords', raw: data.grainGroupLearningRecords, clean: sanitizedPayloadData.grainGroupLearningRecords }
  ];
  for (const check of junkOnlyChecks) {
    if (Array.isArray(check.raw) && check.raw.length > 0 &&
        Array.isArray(check.clean) && check.clean.length === 0) {
      return {
        isValid: false,
        errorMessage: `Invalid backup format: '${check.key}' contains no usable records.`,
        version,
        data: { groups: [], students: [], lessons: [], payments: [], notifications: [] }
      };
    }
  }

  const cleanPayloadData = sanitizeEntityForGrainPrivacy(sanitizedPayloadData);

  return {
    isValid: true,
    version,
    data: cleanPayloadData,
    sanitizedData: cleanPayloadData,
    ...(droppedAvatarCount > 0
      ? {
          droppedAvatarCount,
          warnings: [
            `${droppedAvatarCount} student photo(s) were too large to restore and were dropped.`
          ]
        }
      : {})
  };
}

/**
 * Checks whether a specific data section key was explicitly present in the original raw backup payload.
 * Prevents partial backups (e.g. financial-only) from overwriting absent sections (e.g. students, groups, lessons) with empty arrays.
 */
export function hasBackupSection(rawPayload: any, key: string): boolean {
  if (!rawPayload || typeof rawPayload !== 'object' || Array.isArray(rawPayload)) return false;
  // R19-6: a corrupt wrapper must not fall back to sibling keys —
  // validation reads collections from the wrapper (empty), so
  // claiming the sibling section present applied that emptiness.
  if (
    Object.prototype.hasOwnProperty.call(rawPayload, 'data') &&
    rawPayload.data !== undefined &&
    (!rawPayload.data || typeof rawPayload.data !== 'object' || Array.isArray(rawPayload.data))
  ) return false;
  const rawData = (rawPayload.data && typeof rawPayload.data === 'object' && !Array.isArray(rawPayload.data))
    ? rawPayload.data
    : rawPayload;
  return Object.prototype.hasOwnProperty.call(rawData, key) && rawData[key] !== undefined;
}

/**
 * Applies sanitized backup sections onto an existing state object ONLY for keys explicitly present in the raw backup payload.
 */
export function applyPartialBackupSections<T extends Record<string, any>>(
  currentState: T,
  rawPayload: any,
  sanitizedData: Record<string, any>
): T {
  const nextState: Record<string, any> = { ...currentState };
  for (const key of Object.keys(sanitizedData)) {
    // R23R11: a crafted '__proto__' section swapped the restored
    // state's prototype instead of landing as data.
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    if (hasBackupSection(rawPayload, key)) {
      nextState[key] = sanitizedData[key];
    }
  }
  return nextState as T;
}

export function sanitizeSchoolSettings(raw: any): SchoolSettings | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;

  const stageManagers: StageManager[] = [];
  if (Array.isArray(raw.stageManagers)) {
    raw.stageManagers.forEach((m: any, idx: number) => {
      // R23R31: a deleted stage manager came back whole — the
      // rebuild dropped the tombstone (no deleted field in type).
      if (m && typeof m === 'object' && !Array.isArray(m)
        && !normalizeArchivedState(m).deleted) {
        stageManagers.push({
          id: refField(m.id) || `sm_${Date.now()}_${idx}`,
          name: typeof m.name === 'string' ? m.name : 'Stage Manager',
          phone: typeof m.phone === 'string' ? m.phone : '',
          gradeBand: typeof m.gradeBand === 'string' ? m.gradeBand : undefined,
          assignedGradeGroups: Array.isArray(m.assignedGradeGroups) ? m.assignedGradeGroups.filter((g: any) => typeof g === 'string') : undefined
        });
      }
    });
  }

  const stageSecretaries: StageSecretary[] = [];
  if (Array.isArray(raw.stageSecretaries)) {
    raw.stageSecretaries.forEach((s: any, idx: number) => {
      if (s && typeof s === 'object' && !Array.isArray(s)
        && !normalizeArchivedState(s).deleted) { // R23R31 as managers
        stageSecretaries.push({
          id: refField(s.id) || `sec_${Date.now()}_${idx}`,
          name: typeof s.name === 'string' ? s.name : 'Secretary',
          phone: typeof s.phone === 'string' ? s.phone : '',
          stageManagerId: refField(s.stageManagerId),
          stageManagerName: typeof s.stageManagerName === 'string' ? s.stageManagerName : undefined
        });
      }
    });
  }

  const visitRecords: VisitRecord[] = [];
  if (Array.isArray(raw.visitRecords)) {
    raw.visitRecords.forEach((v: any, idx: number) => {
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        visitRecords.push(sanitizeVisitRecord(v, idx)); // R23R6
      }
    });
  }

  const bookletObservations: BookletObservation[] = [];
  if (Array.isArray(raw.bookletObservations)) {
    raw.bookletObservations.forEach((b: any, idx: number) => {
      if (b && typeof b === 'object' && !Array.isArray(b)) {
        bookletObservations.push({
          ...b,
          id: refField(b.id) || `bk_${Date.now()}_${idx}`,
          className: typeof b.className === 'string' ? b.className : '',
          status: enumField(b.status, ['completed', 'partially_completed', 'not_completed', 'na'] as const, 'not_completed',
            { done: 'completed', complete: 'completed', finished: 'completed', 'تم': 'completed', 'مكتمل': 'completed', partial: 'partially_completed', in_progress: 'partially_completed', incomplete: 'not_completed', not_applicable: 'na', 'مكتمل_جزئيا': 'partially_completed', 'مكتمل_جزئياً': 'partially_completed', 'غير_مكتمل': 'not_completed', 'لا_ينطبق': 'na', 'مكتمل_جزئي': 'partially_completed', 'جزئي': 'partially_completed', 'كامل': 'completed', 'غير_منطبق': 'na', 'مكتملة': 'completed', 'جزئية': 'partially_completed', 'غير_مكتملة': 'not_completed', 'تم_جزئياً': 'partially_completed', 'منجز_جزئياً': 'partially_completed', 'تم_جزئيا': 'partially_completed', 'تم_إنجازه': 'completed', 'أنجز_بالكامل': 'completed', 'منجز': 'completed', 'أنجز': 'completed', 'جارٍ_العمل': 'partially_completed', 'جاري_العمل': 'partially_completed', 'قيد_المراجعة': 'partially_completed', 'قيد_التنفيذ': 'partially_completed', 'abgeschlossen': 'completed', 'erledigt': 'completed', 'teilweise': 'partially_completed', 'nicht_erledigt': 'not_completed', 'اكتملت': 'completed', 'غير_منجزة': 'not_completed' }), // R23R31 German booklet states reset to not_completed; // R23R29 in-progress booklet restored not_completed; R23R25/R24/R23
          deleted: deletedRecordFlag(b), // R23R14 tombstone R12 missed
          updatedAt: parseUpdatedAt(b.updatedAt)
        });
      }
    });
  }

  const weeklyPlanStatuses: WeeklyPlanStatusRecord[] = [];
  if (Array.isArray(raw.weeklyPlanStatuses)) {
    raw.weeklyPlanStatuses.forEach((w: any, idx: number) => {
      if (w && typeof w === 'object' && !Array.isArray(w)) {
        weeklyPlanStatuses.push({
          ...w,
          id: refField(w.id) || `wp_${Date.now()}_${idx}`,
          gradeBand: typeof w.gradeBand === 'string' ? w.gradeBand : 'Stage',
          status: enumField(w.status, ['sent', 'confirmed', 'issue', 'not_sent'] as const, 'not_sent',
            { 'وصلت_الخطة': 'confirmed', 'عندي_الخطة': 'confirmed', 'eingetroffen': 'confirmed', 'تم_تسليم_الخطة': 'sent', 'ناقصة': 'issue', 'incomplete': 'issue', 'الخطة_فيها_ملاحظات': 'issue', 'الخطة_وصلتنا': 'confirmed', 'bei_mir': 'confirmed', 'ist_da': 'confirmed', 'vorhanden': 'confirmed', 'liegt_vor': 'confirmed', 'has_errors': 'issue', 'الإرسال_تم': 'sent', 'weggeschickt': 'sent', 'rausgeschickt': 'sent', 'bei_uns': 'confirmed', 'ist_eingegangen': 'confirmed', 'bekommen': 'confirmed', 'liegt_uns_vor': 'confirmed', 'haben_wir': 'confirmed', 'وصلت': 'confirmed', 'استلمنا': 'confirmed', 'has_mistakes': 'issue', 'full_of_errors': 'issue', 'بها_أخطاء': 'issue', 'فيه_غلطات': 'issue', 'ارسلناها': 'sent', 'أرسلناها': 'sent', 'بعتناها': 'sent', 'وصلنا': 'confirmed', 'جالنا': 'confirmed', 'عندنا': 'confirmed', 'موجودة_عندنا': 'confirmed', 'تم_الارسال': 'sent', 'voller_fehler': 'issue', 'contains_errors': 'issue', 'فيها_أغلاط': 'issue', 'بها_أغلاط': 'issue', 'غلطات_كتير': 'issue', 'جاءتنا': 'confirmed', 'عندنا_الخطة': 'confirmed', 'الخطة_عندنا': 'confirmed', 'موجودة_لدينا': 'confirmed', 'لدينا': 'confirmed', 'received_it': 'confirmed', 'got_it': 'confirmed', 'تم_ارسالها': 'sent', 'أرسلنا': 'sent', 'ارسلنا': 'sent', 'بعثنا': 'sent', 'sent_it': 'sent', 'أخطاء_كثيرة': 'issue', 'غلطات_كثيرة': 'issue', 'many_errors': 'issue', 'lots_of_errors': 'issue', 'fehler_drin': 'issue', 'contains_mistakes': 'issue', 'full_of_mistakes': 'issue', 'وصلت_عندنا': 'confirmed', 'وصلت_لينا': 'confirmed', 'جت_لنا': 'confirmed', 'جات_لنا': 'confirmed', 'عندنا_دلوقتي': 'confirmed', 'معانا_الخطة': 'confirmed', 'الخطة_معانا': 'confirmed', 'أرسل_الخطة': 'sent', 'ارسل_الخطة': 'sent', 'أخطاء': 'issue', 'غلطات': 'issue', 'errors': 'issue', 'mistakes': 'issue', 'fehler': 'issue', 'viele_fehler': 'issue', 'lots_of_mistakes': 'issue', 'many_mistakes': 'issue', 'فيها_غلط': 'issue', 'فيه_خطأ': 'issue', 'خطأ_واحد': 'issue', 'غلطة': 'issue', 'fehler_drin_sind': 'issue', 'error_in_plan': 'issue', 'mistake_in_plan': 'issue', 'وصلت_إلينا': 'confirmed', 'وصل_إلينا': 'confirmed', 'we_received_it': 'confirmed', 'جت_عندي': 'confirmed', 'جات_عندي': 'confirmed', 'i_received_it': 'confirmed', 'plan_bekommen': 'confirmed', 'الخطة_أُرسلت': 'sent', 'أرسلنا_الخطة': 'sent', 'ارسلنا_الخطة': 'sent', 'بعتنا_الخطة': 'sent', 'تم_بعث_الخطة': 'sent', 'we_sent_the_plan': 'sent', 'plan_wurde_verschickt': 'sent', 'تحتاج_تصحيح': 'issue', 'يوجد_خطأ': 'issue', 'توجد_أخطاء': 'issue', 'needs_fixing': 'issue', 'we_got_the_plan': 'confirmed', 'wir_haben_den_plan': 'confirmed', 'haben_den_plan_erhalten': 'confirmed', 'الخطة_بقت_عندنا': 'confirmed', 'وصلت_الخطة_عندي': 'confirmed', 'جت_الخطة_عندي': 'confirmed', 'we_submitted_the_plan': 'sent', 'wir_haben_den_plan_gesendet': 'sent', 'haben_den_plan_gesendet': 'sent', 'أرسلنا_الخطة_للمشرف': 'sent', 'plan_wurde_eingereicht': 'sent', 'توجد_مشاكل': 'issue', 'has_a_problem': 'issue', 'في_مشكلة': 'issue', 'مشكلة_في_الخطة': 'issue', 'problem_in_plan': 'issue', 'plan_has_problems': 'issue', 'يوجد_مشاكل': 'issue', 'الخطة_معايا': 'confirmed', 'plan_bei_mir': 'confirmed', 'submitted_it': 'sent', 'فيها_مشاكل': 'issue', 'الخطة_فيها_مشكلة': 'issue', 'errors_in_plan': 'issue', 'plan_contains_errors': 'issue', 'plan_bei_uns': 'confirmed', 'we_have_it': 'confirmed', 'plan_has_mistakes': 'issue', 'mistakes_in_plan': 'issue', 'في_الخطة_أخطاء': 'issue', 'fehlerhafte_planung': 'issue', 'plan_abgesendet': 'sent', 'plan_ist_hier': 'confirmed', 'plan_liegt_hier': 'confirmed', 'the_plan_is_here': 'confirmed', 'تم_تقديم_الخطة': 'sent', 'plan_ist_fehlerhaft': 'issue', 'the_plan_is_ready': 'confirmed', 'plan_is_ready': 'confirmed', 'الخطة_جاهزة': 'confirmed', 'الخطة_موجودة': 'confirmed', 'plan_ist_fertig': 'confirmed', 'plan_was_sent': 'sent', 'plan_ist_falsch': 'issue', 'plan_ist_unvollständig': 'issue', 'plan_is_finished': 'confirmed', 'the_plan_is_finished': 'confirmed', 'plan_ist_bereit': 'confirmed', 'der_plan_ist_bereit': 'confirmed', 'الخطة_انتهت': 'confirmed', 'الخطة_خلصت': 'confirmed', 'plan_completed': 'confirmed', 'plan_is_complete': 'confirmed', 'der_plan_wurde_geschickt': 'sent', 'plan_is_wrong': 'issue', 'plan_enthält_fehler': 'issue', 'plan_is_done': 'confirmed', 'the_plan_is_done': 'confirmed', 'plan_ist_erledigt': 'confirmed', 'der_plan_ist_erledigt': 'confirmed', 'الخطة_اكتملت': 'confirmed', 'plan_is_completed': 'confirmed', 'the_plan_is_complete': 'confirmed', 'الخطة_تمت': 'confirmed', 'plan_finished': 'confirmed', 'plan_ready': 'confirmed', 'der_plan_ist_fertig': 'confirmed', 'plan_wurde_geschickt': 'sent', 'the_plan_was_sent': 'sent', 'der_plan_wurde_gesendet': 'sent', 'plan_is_incorrect': 'issue', 'plan_has_an_error': 'issue', 'der_plan_enthält_fehler': 'issue', 'plan_contains_an_error': 'issue', 'في_أخطاء_في_الخطة': 'issue', 'انتهت_الخطة': 'confirmed', 'خلصت_الخطة': 'confirmed', 'تم_الانتهاء_من_الخطة': 'confirmed', 'the_plan_completed': 'confirmed', 'the_plan_has_errors': 'issue', 'plan_has_error': 'issue', 'der_plan_hat_fehler': 'issue', 'plan_hat_fehler': 'issue', 'في_أخطاء_بالخطة': 'issue', 'الخطة_بها_أخطاء': 'issue', 'the_plan_has_an_error': 'issue', 'الخطة_بها_خطأ': 'issue', 'der_plan_hat_einen_fehler': 'issue', 'the_plan_contains_errors': 'issue', 'the_plan_contains_an_error': 'issue', 'الخطة_تحتوي_على_أخطاء': 'issue', 'الخطة_تحتوي_على_خطأ': 'issue', 'der_plan_enthält_einen_fehler': 'issue', 'the_plan_contains_error': 'issue', 'the_plan_contains_a_mistake': 'issue', 'the_plan_contains_mistakes': 'issue', 'plan_contains_error': 'issue', 'plan_contains_a_mistake': 'issue', 'plan_contains_mistakes': 'issue', 'الخطة_فيها_غلطة': 'issue', 'الخطة_فيها_غلطات': 'issue', 'الخطة_فيها_خطأ': 'issue', 'the_plan_has_a_mistake': 'issue', 'the_plan_has_mistakes': 'issue', 'the_plan_has_error': 'issue', 'plan_has_a_mistake': 'issue', // R23R80 the plan has a mistake/mistakes/error, plan has a mistake reset // R23R79 the/plan contains error/a mistake/mistakes, الخطة فيها غلطة/غلطات/خطأ reset // R23R78 the plan contains error(s), الخطة تحتوي على خطأ/أخطاء, der plan enthält einen fehler reset // R23R77 the plan has an error, الخطة بها خطأ, der plan hat einen fehler reset // R23R76 انتهت/خلصت الخطة, تم الانتهاء من الخطة, the plan completed, the plan has errors, plan has error, der plan/plan hat fehler, في أخطاء بالخطة, الخطة بها أخطاء reset // R23R75 plan is done/ist erledigt/الخطة اكتملت/تمت/finished/ready/der Plan ist fertig, plan wurde geschickt/the plan was sent/der Plan wurde gesendet, plan is incorrect/has an error/der Plan enthält Fehler/contains an error/في أخطاء في الخطة reset // R23R74 plan is finished/ist bereit/الخطة انتهت/خلصت/completed, der plan wurde geschickt, plan is wrong/enthält fehler reset // R23R73 plan is ready/الخطة جاهزة/موجودة/plan ist fertig/was sent/falsch/unvollständig reset // R23R72 plan ist/liegt hier/the plan is here/تم تقديم الخطة/plan ist fehlerhaft reset // R23R71 plan bei uns/we have it/plan has mistakes/في الخطة أخطاء/fehlerhafte Planung/plan abgesendet reset // R23R70 الخطة معايا/plan bei mir/submitted it/فيها مشاكل/errors in plan reset // R23R69 we got the plan/wir haben den Plan/الخطة بقت عندنا/we submitted/wir haben den Plan gesendet/توجد مشاكل/has a problem reset // R23R68 وصلت إلينا/أرسلنا الخطة/تحتاج تصحيح reset // R23R67 وصلت عندنا/معانا الخطة/أرسل الخطة/أخطاء/errors/fehler reset // R23R66 جاءتنا/تم ارسالها/أخطاء كثيرة reset; R23R65 وصلنا/تم الارسال/فيها أغلاط reset; R23R64 bei uns/وصلت/has mistakes/ارسلناها reset; R23R63 bei mir/has errors/الإرسال تم reset; R23R62 وصلت الخطة/تم تسليمها/ناقصة reset
             'استلمنا_الخطة': 'confirmed', 'plan_is_received': 'confirmed', 'plan_wurde_erhalten': 'confirmed', 'تم_تسلم_الخطة': 'confirmed', 'تسلمت_الخطة': 'confirmed', 'بعثت_الخطة': 'sent', 'أرفقت_الخطة': 'sent', 'plan_attached': 'sent', 'attached_the_plan': 'sent', 'تم_إرفاق_الخطة': 'sent', 'بعثتها': 'sent', 'الخطة_محتاجة_مراجعة': 'issue', 'plan_incomplete': 'issue', 'الخطة_فيها_أخطاء': 'issue', 'محتاجة_مراجعة': 'issue', 'plan_needs_review': 'issue', 'الخطة_عايزة_مراجعة': 'issue', 'الخطة_في_إيدي': 'confirmed', 'الخطة_بقت_في_إيدي': 'confirmed', 'eingegangen': 'confirmed', 'ارسلتها': 'sent', 'فيها_نقص': 'issue', 'الخطة_فيها_نقص': 'issue', 'fehler_im_plan': 'issue', 'plan_needs_changes': 'issue', 'الخطة_محتاجة_تغيير': 'issue', // R23R61 الخطة في إيدي/ارسلتها/فيها نقص reset to not_sent; R23R60
            acknowledged: 'confirmed', received: 'confirmed', approved: 'confirmed', pending: 'not_sent', delivered: 'sent', submitted: 'sent', 'تم_الإرسال': 'sent', 'تم_الاستلام': 'confirmed', 'مرسل': 'sent', 'مستلم': 'confirmed', 'مرفوض': 'issue', rejected: 'issue', 'لم_يتم_الإرسال': 'not_sent', 'مؤكد': 'confirmed', 'مشكلة': 'issue', 'فيه_مشكلة': 'issue', 'تم_التأكيد': 'confirmed', 'يوجد_مشكلة': 'issue', 'لم_ترسل': 'not_sent', 'بانتظار_التأكيد': 'sent', 'قيد_المراجعة': 'sent', 'تمت_المراجعة': 'confirmed', 'يحتاج_تعديل': 'issue', 'به_ملاحظات': 'issue', 'أرسل': 'sent', 'أرسلت': 'sent', 'متأخر': 'issue', 'متأخرة': 'issue', 'gesendet': 'sent', 'versendet': 'sent', 'bestätigt': 'confirmed', 'nicht_gesendet': 'not_sent', 'تم_إرسالها': 'sent', 'مؤكدة': 'confirmed', 'فيها_مشكلة': 'issue', 'معتمد': 'confirmed', 'معتمدة': 'confirmed', 'تم_الاعتماد': 'confirmed', 'genehmigt': 'confirmed', 'abgelehnt': 'issue', 'تمت_الموافقة': 'confirmed', 'موافق_عليه': 'confirmed', 'akzeptiert': 'confirmed', 'zugestimmt': 'confirmed', 'تم_الرفض': 'issue', 'يحتاج_مراجعة': 'issue', 'abgesendet': 'sent', 'eingereicht': 'sent', 'übermittelt': 'sent', 'uebermittelt': 'sent', 'تم_الاطلاع': 'confirmed', 'اطلع_عليه': 'confirmed', 'erhalten': 'confirmed', 'angekommen': 'confirmed', 'قيد_التنفيذ': 'sent', 'in_bearbeitung': 'sent', 'تمت_قراءته': 'confirmed', 'قرأته': 'confirmed', 'gelesen': 'confirmed', 'angesehen': 'confirmed', 'تم_رفعه': 'sent', 'مرفوع': 'sent', 'hochgeladen': 'sent', 'غير_مقبول': 'issue', 'فيه_ملاحظات': 'issue', 'nicht_akzeptiert': 'issue', 'تم_عرضه': 'confirmed', 'عرضته': 'confirmed', 'تم_فتحه': 'confirmed', 'geöffnet': 'confirmed', 'تمت_مشاهدته': 'confirmed', 'gesehen': 'confirmed', 'يحتاج_تعديلات': 'issue', 'به_أخطاء': 'issue', 'fehlerhaft': 'issue', 'تم_إرساله': 'sent', 'أرسلته': 'sent', 'abgeschickt': 'sent', 'تحت_المراجعة': 'sent', 'in_prüfung': 'sent', 'in_pruefung': 'sent', 'وصل': 'confirmed', 'empfangen': 'confirmed', 'يحتاج_تصحيح': 'issue', 'mit_anmerkungen': 'issue', 'تم_إرسالها_إليه': 'sent', 'أرسلتها': 'sent', 'بعته': 'sent', 'بعتها': 'sent', 'verschickt': 'sent', 'abgesandt': 'sent', 'قيد_الإرسال': 'sent', 'جاري_المراجعة': 'sent', 'wird_geprüft': 'sent', 'استلمته': 'confirmed', 'وصلني': 'confirmed', 'zur_kenntnis_genommen': 'confirmed', 'تم_العلم': 'confirmed', 'علمت_به': 'confirmed', 'فيه_أخطاء': 'issue', 'mit_fehlern': 'issue', 'zur_überarbeitung': 'issue', 'يرجى_التعديل': 'issue', 'بعتناه': 'sent', 'أرسلناه': 'sent', 'تم_إرسالها_للمراجعة': 'sent', 'قيد_التدقيق': 'sent', 'eingesandt': 'sent', 'استلمناه': 'confirmed', 'وصلتنا': 'confirmed', 'تم_استلامها': 'confirmed', 'يحتاج_إعادة': 'issue', 'لازم_يتعدل': 'issue', 'مطلوب_تعديل': 'issue', 'bitte_korrigieren': 'issue', 'korrektur_nötig': 'issue', 'بعتها_للمراجعة': 'sent', 'أرسلته_للمراجعة': 'sent', 'وصلته': 'sent', 'وصلها': 'sent', 'geschickt': 'sent', 'zugesandt': 'sent', 'weitergeleitet': 'sent', 'تم_تحويله': 'sent', 'حولته': 'sent', 'قيد_الاعتماد': 'sent', 'بانتظار_الاعتماد': 'sent', 'wartet_auf_genehmigung': 'sent', 'استلمتها': 'confirmed', 'استلمناها': 'confirmed', 'وصلتني': 'confirmed', 'وصلتنا_الخطة': 'confirmed', 'تم_استلامه': 'confirmed', 'أكد_الاستلام': 'confirmed', 'أكدت_الاستلام': 'confirmed', 'empfang_bestätigt': 'confirmed', 'bestätigt_erhalten': 'confirmed', 'gelesen_und_bestätigt': 'confirmed', 'قرأته_وأكدت': 'confirmed', 'مطلوب_مراجعة': 'issue', 'يرجى_المراجعة': 'issue', 'bitte_überprüfen': 'issue', 'muss_korrigiert_werden': 'issue', 'fehler_gefunden': 'issue', 'وجدت_أخطاء': 'issue', 'غير_مكتمل': 'issue', 'ناقص': 'issue', 'unvollständig': 'issue', 'fehlt_etwas': 'issue', 'أرسلناها_للمراجعة': 'sent', 'أرسلتها_للمراجعة': 'sent', 'وصلتهم': 'sent', 'geschickt_worden': 'sent', 'abgeschickt_worden': 'sent', 'weitergeleitet_worden': 'sent', 'قيد_الموافقة': 'sent', 'بانتظار_الموافقة': 'sent', 'wartet_auf_freigabe': 'sent', 'zur_genehmigung': 'sent', 'vorgelegt': 'sent', 'استلمته_وأكدت': 'confirmed', 'وصلتني_وأكدت': 'confirmed', 'تم_تأكيد_الاستلام': 'confirmed', 'empfang_wurde_bestätigt': 'confirmed', 'erhalten_und_bestätigt': 'confirmed', 'قرأتها_وأكدت': 'confirmed', 'شفتها_وأكدت': 'confirmed', 'فيها_أخطاء_كتير': 'issue', 'محتاجة_تعديل': 'issue', 'محتاج_تعديل': 'issue', 'bitte_nachbessern': 'issue', 'nachbesserung_nötig': 'issue', 'unvollständig_ausgefüllt': 'issue', 'ناقصة_بيانات': 'issue', 'فيه_نقص': 'issue', 'وديتها_للمراجعة': 'sent', 'سلمتها': 'sent', 'abgegeben': 'sent', 'zur_prüfung_geschickt': 'sent', 'في_انتظار_الاعتماد': 'sent', 'تمام_استلمت': 'confirmed', 'استلمت_تمام': 'confirmed', 'alles_erhalten': 'confirmed', 'empfang_ok': 'confirmed', 'وصلت_تمام': 'confirmed', 'فيها_ملاحظات': 'issue', 'عليها_ملاحظات': 'issue', 'محتاجة_تصحيح': 'issue', 'فيها_غلطات': 'issue', 'قيد_المراجعة_النهائية': 'sent', 'اتسلمت': 'confirmed', 'استلموها': 'confirmed', 'مستلمة': 'confirmed', 'فيها_أخطاء': 'issue', 'رجعت_بالتعديلات': 'issue', 'zurückgewiesen': 'issue', 'مرفوضة': 'issue', 'قيد_المراجعة_الأخيرة': 'sent', 'بانتظار_المراجعة_النهائية': 'sent', 'zur_endprüfung_geschickt': 'sent', 'in_der_endprüfung': 'sent', 'أرسلتها_للاعتماد': 'sent', 'استلموها_تمام': 'confirmed', 'تم_الاستلام_تماما': 'confirmed', 'مستلم_تماما': 'confirmed', 'empfang_bestätigt_ok': 'confirmed', 'alles_angekommen': 'confirmed', 'رجعت_للتصحيح': 'issue', 'zur_korrektur_zurück': 'issue', 'beanstandet': 'issue', 'مرفوضة_نهائيا': 'issue', 'بانتظار_توقيع_المشرف': 'sent', 'عند_المشرف_للتوقيع': 'sent', 'beim_supervisor_zur_unterschrift': 'sent', 'wartet_auf_unterschrift': 'sent', 'وقع_المشرف_عليها': 'confirmed', 'تم_التوقيع_والاستلام': 'confirmed', 'unterschrieben_und_erhalten': 'confirmed', 'signiert_zurück': 'confirmed', 'طلب_تعديلات_عليها': 'issue', 'تحتاج_تعديلات': 'issue', 'mit_änderungswünschen_zurück': 'issue', 'بانتظار_اعتماد_المشرف': 'sent', 'عند_الإدارة_للاعتماد': 'sent', 'zur_genehmigung_vorgelegt': 'sent', 'اعتمدها_المشرف': 'confirmed', 'genehmigt_und_bestätigt': 'confirmed', 'freigegeben': 'confirmed', 'طلب_تصحيحها': 'issue', 'mit_anmerkungen_zurück': 'issue', 'korrekturbedürftig': 'issue', 'بانتظار_المراجعة': 'sent', 'zur_prüfung_eingereicht': 'sent', 'eingereicht_und_wartet': 'sent', 'وصلت_للإدارة': 'sent', 'عند_المشرف': 'sent', 'اعتمدت': 'confirmed', 'تم_اعتمادها': 'confirmed', 'اعتماد_نهائي': 'confirmed', 'endgültig_genehmigt': 'confirmed', 'abgesegnet': 'confirmed', 'موافق_عليها': 'confirmed', 'تحتاج_تعديل': 'issue', 'mit_auflagen_zurück': 'issue', 'nachbesserungsbedürftig': 'issue', 'überarbeitungsbedürftig': 'issue', 'في_انتظار_المراجعة': 'sent', 'بانتظار_الرد': 'sent', 'منتظرة_الرد': 'sent', 'في_انتظار_الرد': 'sent', 'wartet_auf_antwort': 'sent', 'wartet_auf_rückmeldung': 'sent', 'rückmeldung_ausstehend': 'sent', 'antwort_ausstehend': 'sent', 'عند_الإدارة': 'sent', 'وصلت_للمشرف': 'sent', 'سلمتها_للمشرف': 'sent', 'awaiting_review': 'sent', 'awaiting_feedback': 'sent', 'pending_review': 'sent', 'تم_قبولها': 'confirmed', 'مقبولة': 'confirmed', 'قبلها_المشرف': 'confirmed', 'angenommen': 'confirmed', 'approved_by_supervisor': 'confirmed', 'accepted': 'confirmed', 'signed_off': 'confirmed', 'تم_التوقيع_عليها': 'confirmed', 'وقعها_المشرف': 'confirmed', 'رجعت_للتعديل': 'issue', 'needs_changes': 'issue', 'changes_requested': 'issue', 'returned_for_revision': 'issue', 'zur_überarbeitung_zurück': 'issue', 'بعتها_للمشرف': 'sent', 'submitted_for_review': 'sent', 'sent_for_approval': 'sent', 'تم_التسليم': 'sent', 'überarbeiten': 'issue', 'needs_revision': 'issue', 'رجعها_المشرف': 'issue', 'ملاحظات_المشرف': 'issue', 'أرسلتها_للمشرف': 'sent', 'بعتها_للإدارة': 'sent', 'تم_إرسالها_للمشرف': 'sent', sent_to_supervisor: 'sent', forwarded_to_supervisor: 'sent', 'an_den_supervisor_geschickt': 'sent', 'dem_supervisor_geschickt': 'sent', 'eingereicht_beim_supervisor': 'sent', 'رفعتها_للمشرف': 'sent', 'سلمتها_للإدارة': 'sent', 'وديتها_للمشرف': 'sent', 'طلب_تعديل': 'issue', 'طلبت_تعديلات': 'issue', 'المشرف_طلب_تعديل': 'issue', needs_correction: 'issue', correction_needed: 'issue', 'bitte_ändern': 'issue', 'änderung_nötig': 'issue', 'رجعها_بتعديلات': 'issue', 'عليها_تعديلات': 'issue', 'المشرف_وافق': 'confirmed', 'وافق_عليها_المشرف': 'confirmed', supervisor_approved: 'confirmed', 'vom_supervisor_genehmigt': 'confirmed', 'تمت_الموافقة_عليها': 'confirmed', 'موافقة_المشرف': 'confirmed', approved_and_confirmed: 'confirmed', 'أرسلت_الخطة': 'sent', 'تم_الرفع': 'sent', uploaded: 'sent', 'بعت_الخطة': 'sent', 'رفعت_الخطة': 'sent', submitted_the_plan: 'sent', plan_submitted: 'sent', returned_with_comments: 'issue', 'اتقبلت': 'confirmed', 'تم_إرسال_الخطة': 'sent', 'رفعتها': 'sent', plan_uploaded: 'sent', 'سلمت_الخطة': 'sent', 'خطة_مرسلة': 'sent', 'مرسلة': 'sent', 'أرسلت_الخطة_للمشرف': 'sent', 'بعت_الخطة_للمشرف': 'sent', 'الخطة_اتبعتت': 'sent', 'اتبعتت': 'sent', 'اترفعت': 'sent', 'رجعت_بتعديلات': 'issue', 'الخطة_اتبعتت_للمشرف': 'sent', 'بعتها_خلاص': 'sent', 'أرسلتها_خلاص': 'sent', plan_sent: 'sent', sent_the_plan: 'sent', 'الخطة_مرسلة_للمشرف': 'sent', 'تم_رفع_الخطة': 'sent', 'الخطة_اترفعت': 'sent', plan_hochgeladen: 'sent', 'رجعت_بملاحظات': 'issue', 'فيها_تعديلات': 'issue', returned_with_corrections: 'issue', sent_back_for_corrections: 'issue', 'المشرف_أكد_الاستلام': 'confirmed', supervisor_confirmed: 'confirmed', 'الخطة_وصلت_للمشرف': 'sent', plan_eingereicht: 'sent', 'طلب_تعديلات': 'issue', receipt_confirmed: 'confirmed', 'تم_استلام_الخطة': 'confirmed', plan_erhalten: 'confirmed', plan_received: 'confirmed', confirmed_receipt: 'confirmed', 'وصل_تأكيد_الاستلام': 'confirmed', plan_gesendet: 'sent', 'änderungen_angefordert': 'issue', revision_requested: 'issue', 'استلمت_الخطة': 'confirmed', 'وصلتني_الخطة': 'confirmed', 'plan_angekommen': 'confirmed', 'plan_eingegangen': 'confirmed', 'acknowledged_receipt': 'confirmed', 'تم_الإقرار_بالاستلام': 'confirmed', 'plan_bestätigt': 'confirmed', 'الخطة_وصلت': 'confirmed', 'plan_ist_da': 'confirmed', 'plan_received_thanks': 'confirmed', 'شكرا_وصلت_الخطة': 'confirmed', 'receipt_acknowledged': 'confirmed', 'bestätige_den_erhalt': 'confirmed', 'أؤكد_الاستلام': 'confirmed', 'تم_تأكيد_وصول_الخطة': 'confirmed', 'plan_abgeschickt': 'sent', 'plan_versendet': 'sent', 'submitted_plan': 'sent', 'plan_verschickt': 'sent', 'habe_den_plan_gesendet': 'sent', 'plan_is_sent': 'sent', 'changes_needed': 'issue', 'überarbeitung_nötig': 'issue', 'korrektur_angefordert': 'issue', 'في_ملاحظات_على_الخطة': 'issue', 'notes_on_the_plan': 'issue', 'anmerkungen_zum_plan': 'issue', 'عايز_تعديلات': 'issue', 'bitte_überarbeiten': 'issue', 'please_revise': 'issue', 'وصلت_الخطة_شكرا': 'confirmed', 'تم_استلام_خطتك': 'confirmed', 'استلمت_خطتك': 'confirmed', 'plan_erhalten_danke': 'confirmed', 'danke_plan_erhalten': 'confirmed', 'thanks_plan_received': 'confirmed', 'received_the_plan': 'confirmed', 'got_the_plan': 'confirmed', 'plan_got_it': 'confirmed', 'استلمتها_شكرا': 'confirmed', 'وصلتني_شكرا': 'confirmed', 'empfang_bestätigt_danke': 'confirmed', 'plan_übermittelt': 'sent', 'the_plan_is_sent': 'sent', 'plan_has_been_sent': 'sent', 'sent_you_the_plan': 'sent', 'أرسلت_لك_الخطة': 'sent', 'بعتلك_الخطة': 'sent', 'habe_den_plan_abgeschickt': 'sent', 'plan_wurde_gesendet': 'sent', 'الخطة_أرسلت': 'sent', 'تم_إرسال_خطتي': 'sent', 'needs_revision_please': 'issue', 'bitte_korrigieren_sie': 'issue', 'في_تعديلات_مطلوبة': 'issue', 'مطلوب_تعديلات': 'issue', 'korrekturen_nötig': 'issue', 'änderungen_nötig': 'issue', 'please_make_changes': 'issue', 'يرجى_إجراء_التعديلات': 'issue', 'عليها_تعديلات_مطلوبة': 'issue', 'الخطة_وصلت_يا_مستر': 'confirmed', 'وصلت_يا_مستر_شكرا': 'confirmed', 'plan_ist_angekommen': 'confirmed', 'der_plan_ist_da': 'confirmed', 'plan_angekommen_danke': 'confirmed', 'got_your_plan_thanks': 'confirmed', 'your_plan_arrived': 'confirmed', 'received_your_plan': 'confirmed', 'استلمت_الخطة_يا_مستر': 'confirmed', 'الخطة_عندي_شكرا': 'confirmed', 'plan_in_hand_thanks': 'confirmed', 'habe_den_plan_erhalten': 'confirmed', 'الخطة_اتبعتت_خلاص': 'sent', 'بعت_الخطة_خلاص': 'sent', 'die_planung_ist_raus': 'sent', 'sent_the_plan_over': 'sent', 'plan_dispatched': 'sent', 'أرسلت_الخطة_لحضرتك': 'sent', 'تم_إرسال_الخطة_للمشرف': 'sent', 'plan_submitted_already': 'sent', 'الخطة_محتاجة_تعديل': 'issue', 'محتاجة_شغل_تاني': 'issue', 'plan_braucht_korrektur': 'issue', 'bitte_überarbeiten_sie_den_plan': 'issue', 'plan_needs_work': 'issue', 'needs_another_look_please': 'issue', 'راجع_الخطة_تاني': 'issue', 'comments_on_the_plan': 'issue', 'الخطة_وصلتني': 'confirmed', 'شفت_الخطة': 'confirmed', 'رأيت_الخطة': 'confirmed', 'اطلعت_على_الخطة': 'confirmed', 'الخطة_قدامي': 'confirmed', 'i_have_the_plan': 'confirmed', 'plan_is_with_me': 'confirmed', 'plan_liegt_vor': 'confirmed', 'plan_gesehen': 'confirmed', 'habe_den_plan_gesehen': 'confirmed', 'الخطة_بقت_عندي': 'confirmed', 'تمام_الخطة_وصلت': 'confirmed', 'الخطة_اتبعتت_لحضرتك': 'sent', 'plan_sent_to_you': 'sent', 'i_sent_the_plan': 'sent', 'plan_geschickt': 'sent', 'habe_den_plan_geschickt': 'sent', 'uploaded_the_plan': 'sent', 'الخطة_ناقصة': 'issue', 'ناقصها_حاجة': 'issue', 'plan_has_errors': 'issue', 'plan_is_incomplete': 'issue', 'incomplete_plan': 'issue', 'plan_fehlerhaft': 'issue', 'plan_unvollständig': 'issue', 'صحح_الخطة': 'issue', 'عدل_الخطة': 'issue', 'الخطة_غلط': 'issue', 'wrong_plan': 'issue', 'الخطة_عندي': 'confirmed', 'الخطة_وصلت_عندي': 'confirmed', 'شفتها': 'confirmed', 'رأيتها': 'confirmed', 'اطلعت_عليها': 'confirmed', 'الخطة_موجودة_عندي': 'confirmed', 'plan_arrived': 'confirmed', 'plan_is_here': 'confirmed', 'ich_habe_den_plan': 'confirmed', 'تمام_وصلت': 'confirmed', 'الخطة_جاتني': 'confirmed', 'جاتني_الخطة': 'confirmed', 'ارسلت_الخطة': 'sent', 'اتبعتت_الخطة': 'sent', 'uploaded_plan': 'sent', 'sent_plan': 'sent', 'plan_forwarded': 'sent', 'forwarded_the_plan': 'sent', 'plan_weitergeleitet': 'sent', 'تم_ارسال_الخطة': 'sent', 'الخطة_غلطانة': 'issue', 'في_غلط_في_الخطة': 'issue', 'في_خطأ_في_الخطة': 'issue', 'الخطة_فيها_غلط': 'issue', 'عايزة_تصحيح': 'issue', 'عايزة_تعديل': 'issue', 'plan_needs_fixing': 'issue', 'plan_needs_correction': 'issue', 'fix_the_plan': 'issue', 'correct_the_plan': 'issue', 'plan_korrigieren': 'issue', 'plan_ändern': 'issue', 'plan_überarbeiten': 'issue', 'الخطة_مش_كاملة': 'issue', 'مش_كاملة': 'issue', 'غير_مكتملة': 'issue', 'الخطة_غير_مكتملة': 'issue' }), // R23R59 الخطة عندي/اتبعتت الخطة/الخطة غلطانة reset to not_sent; R23R58 الخطة وصلتني/الخطة اتبعتت لحضرتك/الخطة ناقصة reset to not_sent; R23R57 الخطة وصلت يا مستر/الخطة اتبعتت خلاص/الخطة محتاجة تعديل reset to not_sent; R23R56 وصلت الخطة شكرا/plan übermittelt/needs revision please reset to not_sent; R23R55 استلمت الخطة/plan angekommen/plan abgeschickt/changes needed reset to not_sent; R23R54 تم استلام الخطة/plan erhalten/plan gesendet/Änderungen angefordert reset to not_sent,, // R23R53 الخطة وصلت للمشرف/طلب تعديلات/receipt confirmed reset to not_sent,, // R23R52 الخطة اتبعتت للمشرف/رجعت بملاحظات reset to not_sent,, // R23R51 تم إرسال الخطة/اتبعتت/رجعت بتعديلات reset to not_sent,, // R23R50 أرسلت الخطة/returned with comments/اتقبلت reset to not_sent, // R23R49 أرسلتها للمشرف/طلب تعديل/المشرف وافق reset to not_sent, // R23R48 بعتها للمشرف/submitted for review/überarbeiten/needs revision reset to not_sent; // R23R47 في انتظار المراجعة/تم قبولها/رجعت للتعديل reset to not_sent, // R23R46 بانتظار المراجعة/تم اعتمادها/تحتاج تعديل reset to not_sent, // R23R45 بانتظار اعتماد المشرف/اعتمدها المشرف/طلب تصحيحها reset to not_sent, // R23R44 بانتظار توقيع المشرف/وقع المشرف عليها/طلب تعديلات reset to not_sent, // R23R43 قيد المراجعة الأخيرة/استلموها تمام/رجعت للتصحيح reset to not_sent,, // R23R42 قيد المراجعة النهائية/اتسلمت/فيها أخطاء reset to not_sent, // R23R41 وديتها للمراجعة/تمام استلمت/فيها ملاحظات reset to not_sent, // R23R40 أرسلناها للمراجعة/geschickt worden/استلمته وأكدت/محتاجة تعديل reset to not_sent, // R23R39 أرسلناها/geschickt/استلمتها/مطلوب مراجعة reset to not_sent, // R23R38b بعتناه/استلمناه/يحتاج إعادة reset to not_sent, // R23R38 بعته/verschickt/استلمته/فيه أخطاء reset to not_sent (resend risk), // R23R37 sent/received/needs-correction reset to not_sent; R23R36 viewed/opened + needs-fixes reset to not_sent; R23R35 read/uploaded/rejected reset to not_sent; R23R34 seen/in-progress reset to not_sent; R23R33 approval/rejection/sent spellings reset to not_sent (resend risk); // R23R31 gesendet plan restored not_sent (resend risk); // R23R29 late plan restored not_sent; R23R25/R24/R23
          deleted: deletedRecordFlag(w), // R23R14
          sentAt: isoDateField(w.sentAt) || undefined, // R23R13 junk sentAt
          secretaryName: typeof w.secretaryName === 'string' ? w.secretaryName : undefined,
          secretaryPhone: typeof w.secretaryPhone === 'string' ? w.secretaryPhone : undefined,
          weekNumber: clampIntField(w.weekNumber, 1, 60), // R23R13 -3/2.5/NaN
          customNotes: typeof w.customNotes === 'string' ? w.customNotes : undefined,
          gradesContent: sanitizeGradesContent(w.gradesContent)
        });
      }
    });
  }

  const stageReports: StageReportRecord[] = [];
  if (Array.isArray(raw.stageReports)) {
    raw.stageReports.forEach((r: any, idx: number) => {
      if (r && typeof r === 'object' && !Array.isArray(r)) {
        stageReports.push({
          ...r,
          id: refField(r.id) || `rep_${Date.now()}_${idx}`,
          weekTitle: typeof r.weekTitle === 'string' ? r.weekTitle : 'Report',
          stageManagerId: refField(r.stageManagerId) || '',
          stageManagerName: typeof r.stageManagerName === 'string' ? r.stageManagerName : '',
          contentAr: typeof r.contentAr === 'string' ? r.contentAr : '',
          status: enumField(r.status, ['sent', 'draft'] as const, 'draft',
            { 'تم_تسليم_الخطة': 'sent', 'ارسلتها': 'sent', 'الإرسال_تم': 'sent', 'weggeschickt': 'sent', 'rausgeschickt': 'sent', 'ارسلناها': 'sent', 'أرسلناها': 'sent', 'بعتناها': 'sent', 'تم_الارسال': 'sent', 'تم_ارسالها': 'sent', 'أرسلنا': 'sent', 'ارسلنا': 'sent', 'بعثنا': 'sent', 'sent_it': 'sent', 'أرسل_الخطة': 'sent', 'ارسل_الخطة': 'sent', 'الخطة_أُرسلت': 'sent', 'أرسلنا_الخطة': 'sent', 'ارسلنا_الخطة': 'sent', 'بعتنا_الخطة': 'sent', 'تم_بعث_الخطة': 'sent', 'we_sent_the_plan': 'sent', 'plan_wurde_verschickt': 'sent', 'we_submitted_the_plan': 'sent', 'wir_haben_den_plan_gesendet': 'sent', 'haben_den_plan_gesendet': 'sent', 'أرسلنا_الخطة_للمشرف': 'sent', 'plan_wurde_eingereicht': 'sent', 'submitted_it': 'sent', 'plan_abgesendet': 'sent', 'تم_تقديم_الخطة': 'sent', 'plan_was_sent': 'sent', 'der_plan_wurde_geschickt': 'sent', 'plan_wurde_geschickt': 'sent', 'the_plan_was_sent': 'sent', 'der_plan_wurde_gesendet': 'sent', // R23R75 plan wurde geschickt/the plan was sent/der Plan wurde gesendet draft // R23R74 der plan wurde geschickt draft // R23R73 plan was sent draft // R23R72 تم تقديم الخطة draft // R23R71 plan abgesendet draft; R23R69 we submitted/wir haben den Plan gesendet/أرسلنا الخطة للمشرف/plan wurde eingereicht draft // R23R68 الخطة أُرسلت/أرسلنا الخطة draft // R23R67 أرسل/ارسل الخطة draft; R23R66 تم ارسالها/أرسلنا/بعثنا/sent it draft; R23R65 تم الارسال draft; R23R64 ارسلناها draft; R23R63 الإرسال تم draft; R23R62 تم تسليم الخطة draft
             'بعثت_الخطة': 'sent', 'أرفقت_الخطة': 'sent', 'plan_attached': 'sent', 'attached_the_plan': 'sent', 'تم_إرفاق_الخطة': 'sent', 'بعثتها': 'sent', // R23R61 ارسلتها restored draft; R23R60 بعثت/أرفقت الخطة
            submitted: 'sent', delivered: 'sent', published: 'sent', shared: 'sent', 'تم_الإرسال': 'sent', 'تم_النشر': 'sent', 'مسودة': 'draft', 'مرسل': 'sent', 'تم_إرساله': 'sent', 'منشور': 'sent', 'تمت_مشاركته': 'sent', 'تمت_مشاركتها': 'sent', 'تم_التسليم': 'sent', 'سلم': 'sent', 'تم_الاعتماد': 'sent', 'معتمد': 'sent', 'اعتمد': 'sent', 'gesendet': 'sent', 'versendet': 'sent', 'geschickt': 'sent', 'entwurf': 'draft', 'genehmigt': 'sent', 'تم_إرسالها': 'sent', 'أرسلت': 'sent', 'abgesendet': 'sent', 'eingereicht': 'sent', 'übermittelt': 'sent', 'uebermittelt': 'sent', 'تمت_الموافقة': 'sent', 'موافق_عليه': 'sent', 'akzeptiert': 'sent', 'تم_الاطلاع': 'sent', 'erhalten': 'sent', 'in_bearbeitung': 'sent', 'تمت_قراءته': 'sent', 'gelesen': 'sent', 'تم_رفعه': 'sent', 'hochgeladen': 'sent', 'تم_فتحه': 'sent', 'geöffnet': 'sent', 'تم_عرضه': 'sent', 'gesehen': 'sent', 'أرسلته': 'sent', 'abgeschickt': 'sent', 'empfangen': 'sent', 'بعتها': 'sent', 'بعته': 'sent', 'verschickt': 'sent', 'abgesandt': 'sent', 'بعتناه': 'sent', 'أرسلناه': 'sent', 'eingesandt': 'sent', 'استلمناه': 'sent', 'تم_استلامها': 'sent', 'بعتها_للمراجعة': 'sent', 'استلمتها': 'sent', 'أرسلناها_للمراجعة': 'sent', 'أرسلتها_للمراجعة': 'sent', 'وصلتهم': 'sent', 'geschickt_worden': 'sent', 'abgeschickt_worden': 'sent', 'weitergeleitet_worden': 'sent', 'تم_إرسالها_للمراجعة': 'sent', 'قيد_الموافقة': 'sent', 'بانتظار_الموافقة': 'sent', 'wartet_auf_freigabe': 'sent', 'zur_genehmigung': 'sent', 'vorgelegt': 'sent', 'استلمته_وأكدت': 'sent', 'وصلتني_وأكدت': 'sent', 'تم_تأكيد_الاستلام': 'sent', 'empfang_wurde_bestätigt': 'sent', 'erhalten_und_bestätigt': 'sent', 'قرأتها_وأكدت': 'sent', 'شفتها_وأكدت': 'sent', 'وديتها_للمراجعة': 'sent', 'سلمتها': 'sent', 'abgegeben': 'sent', 'zur_prüfung_geschickt': 'sent', 'في_انتظار_الاعتماد': 'sent', 'تمام_استلمت': 'sent', 'استلمت_تمام': 'sent', 'alles_erhalten': 'sent', 'empfang_ok': 'sent', 'وصلت_تمام': 'sent', 'قيد_المراجعة_النهائية': 'sent', 'اتسلمت': 'sent', 'قيد_المراجعة_الأخيرة': 'sent', 'بانتظار_المراجعة_النهائية': 'sent', 'zur_endprüfung_geschickt': 'sent', 'in_der_endprüfung': 'sent', 'أرسلتها_للاعتماد': 'sent', 'استلموها_تمام': 'sent', 'تم_الاستلام_تماما': 'sent', 'مستلم_تماما': 'sent', 'empfang_bestätigt_ok': 'sent', 'alles_angekommen': 'sent', 'بانتظار_توقيع_المشرف': 'sent', 'عند_المشرف_للتوقيع': 'sent', 'beim_supervisor_zur_unterschrift': 'sent', 'wartet_auf_unterschrift': 'sent', 'وقع_المشرف_عليها': 'sent', 'تم_التوقيع_والاستلام': 'sent', 'unterschrieben_und_erhalten': 'sent', 'signiert_zurück': 'sent', 'بانتظار_اعتماد_المشرف': 'sent', 'عند_الإدارة_للاعتماد': 'sent', 'zur_genehmigung_vorgelegt': 'sent', 'اعتمدها_المشرف': 'sent', 'genehmigt_und_bestätigt': 'sent', 'freigegeben': 'sent', 'بانتظار_المراجعة': 'sent', 'zur_prüfung_eingereicht': 'sent', 'eingereicht_und_wartet': 'sent', 'وصلت_للإدارة': 'sent', 'عند_المشرف': 'sent', 'اعتمدت': 'sent', 'تم_اعتمادها': 'sent', 'اعتماد_نهائي': 'sent', 'endgültig_genehmigt': 'sent', 'abgesegnet': 'sent', 'موافق_عليها': 'sent', 'في_انتظار_المراجعة': 'sent', 'بانتظار_الرد': 'sent', 'منتظرة_الرد': 'sent', 'في_انتظار_الرد': 'sent', 'wartet_auf_antwort': 'sent', 'wartet_auf_rückmeldung': 'sent', 'rückmeldung_ausstehend': 'sent', 'antwort_ausstehend': 'sent', 'عند_الإدارة': 'sent', 'وصلت_للمشرف': 'sent', 'سلمتها_للمشرف': 'sent', 'awaiting_review': 'sent', 'awaiting_feedback': 'sent', 'pending_review': 'sent', 'تم_قبولها': 'sent', 'مقبولة': 'sent', 'قبلها_المشرف': 'sent', 'angenommen': 'sent', 'approved_by_supervisor': 'sent', 'accepted': 'sent', 'signed_off': 'sent', 'تم_التوقيع_عليها': 'sent', 'وقعها_المشرف': 'sent', 'بعتها_للمشرف': 'sent', 'submitted_for_review': 'sent', 'sent_for_approval': 'sent', 'أرسلتها_للمشرف': 'sent', 'بعتها_للإدارة': 'sent', 'تم_إرسالها_للمشرف': 'sent', sent_to_supervisor: 'sent', forwarded_to_supervisor: 'sent', 'an_den_supervisor_geschickt': 'sent', 'dem_supervisor_geschickt': 'sent', 'eingereicht_beim_supervisor': 'sent', 'رفعتها_للمشرف': 'sent', 'سلمتها_للإدارة': 'sent', 'وديتها_للمشرف': 'sent', 'أرسلت_الخطة': 'sent', 'تم_الرفع': 'sent', uploaded: 'sent', 'بعت_الخطة': 'sent', 'رفعت_الخطة': 'sent', submitted_the_plan: 'sent', plan_submitted: 'sent', 'تم_إرسال_الخطة': 'sent', 'رفعتها': 'sent', plan_uploaded: 'sent', 'سلمت_الخطة': 'sent', 'خطة_مرسلة': 'sent', 'مرسلة': 'sent', 'أرسلت_الخطة_للمشرف': 'sent', 'بعت_الخطة_للمشرف': 'sent', 'الخطة_اتبعتت': 'sent', 'اتبعتت': 'sent', 'اترفعت': 'sent', 'الخطة_اتبعتت_للمشرف': 'sent', 'بعتها_خلاص': 'sent', 'أرسلتها_خلاص': 'sent', plan_sent: 'sent', sent_the_plan: 'sent', 'الخطة_مرسلة_للمشرف': 'sent', 'تم_رفع_الخطة': 'sent', 'الخطة_اترفعت': 'sent', plan_hochgeladen: 'sent', 'الخطة_وصلت_للمشرف': 'sent', plan_eingereicht: 'sent', plan_gesendet: 'sent', plan_erhalten: 'sent', plan_abgeschickt: 'sent', plan_versendet: 'sent', 'plan_übermittelt': 'sent', 'the_plan_is_sent': 'sent', 'plan_has_been_sent': 'sent', 'sent_you_the_plan': 'sent', 'أرسلت_لك_الخطة': 'sent', 'بعتلك_الخطة': 'sent', 'habe_den_plan_abgeschickt': 'sent', 'plan_wurde_gesendet': 'sent', 'الخطة_أرسلت': 'sent', 'تم_إرسال_خطتي': 'sent', 'sent_the_plan_over': 'sent', 'plan_dispatched': 'sent', 'الخطة_اتبعتت_لحضرتك': 'sent', 'plan_sent_to_you': 'sent', 'i_sent_the_plan': 'sent', 'plan_geschickt': 'sent', 'habe_den_plan_geschickt': 'sent', 'uploaded_the_plan': 'sent', 'ارسلت_الخطة': 'sent', 'اتبعتت_الخطة': 'sent', 'uploaded_plan': 'sent', 'sent_plan': 'sent', 'plan_forwarded': 'sent', 'forwarded_the_plan': 'sent', 'plan_weitergeleitet': 'sent', 'تم_ارسال_الخطة': 'sent' }), // R23R59 اتبعتت الخطة/plan forwarded restored draft; R23R58 الخطة اتبعتت لحضرتك/plan sent to you restored draft; R23R57 sent the plan over/plan dispatched restored draft; R23R56 plan übermittelt/the plan is sent restored draft; R23R55 plan abgeschickt/versendet restored draft; R23R54 plan gesendet/erhalten restored draft,, // R23R53 الخطة وصلت للمشرف restored draft,, // R23R52 الخطة اتبعتت للمشرف restored draft,, // R23R51 تم إرسال الخطة/رفعتها restored draft,, // R23R50 أرسلت الخطة/uploaded restored draft, // R23R49 sent-to-supervisor spellings restored draft, // R23R48 sent spellings restored draft; // R23R47 في انتظار المراجعة/تم قبولها restored draft, // R23R46 بانتظار المراجعة/وصلت للإدارة restored draft, // R23R45 بانتظار اعتماد المشرف/اعتمدها المشرف restored draft, // R23R44 بانتظار توقيع المشرف/وقع المشرف عليها restored draft, // R23R43 قيد المراجعة الأخيرة/استلموها تمام restored draft,, // R23R42 قيد المراجعة النهائية restored draft, // R23R41 وديتها للمراجعة/تمام استلمت restored draft, // R23R40 أرسلناها للمراجعة/geschickt worden restored draft, // R23R39 بعتها للمراجعة/استلمتها restored draft, // R23R38b بعتناه/استلمناه restored draft, // R23R38 بعتها/abgesandt restored draft, // R23R37 sent/received restored draft; R23R36 opened/viewed restored draft; R23R35 read/uploaded restored draft; R23R34 seen/in-progress restored draft; R23R33 sent/approved spellings restored draft; // R23R31 gesendet report restored draft; // R23R29 approved report restored draft; R23R25/R24/R22/R23
          deleted: deletedRecordFlag(r), // R23R14
          // R23R13: negative/NaN timestamp rendered Invalid Date.
          // R23R15: epoch-seconds/far-future stamps too.
          timestamp: Number.isFinite(epochMsField(r.timestamp))
            ? epochMsField(r.timestamp) : Date.now()
        });
      }
    });
  }

  const stageFollowUps: StageFollowUpRecord[] = [];
  if (Array.isArray(raw.stageFollowUps)) {
    raw.stageFollowUps.forEach((f: any, idx: number) => {
      if (f && typeof f === 'object' && !Array.isArray(f)) {
        stageFollowUps.push({
          ...f,
          id: refField(f.id) || `sfu_${Date.now()}_${idx}`,
          stageManagerId: refField(f.stageManagerId) || '',
          stageManagerName: typeof f.stageManagerName === 'string' ? f.stageManagerName : '',
          gradeBand: typeof f.gradeBand === 'string' ? f.gradeBand : '',
          periodType: enumField(f.periodType, ['weekly', 'monthly', 'termly'] as const, 'weekly',
          { semester: 'termly', term: 'termly', week: 'weekly', month: 'monthly', 'شهري': 'monthly', 'أسبوعي': 'weekly', 'فصلي': 'termly' }), // R23R22; R23R23 week/month
          deleted: deletedRecordFlag(f), // R23R14
          // Team35: weekNumber may be a label ('الأسبوع 4').
          weekNumber: (typeof f.weekNumber === 'number' || (typeof f.weekNumber === 'string' && f.weekNumber.trim()))
            ? f.weekNumber : 1,
          date: isoDateField(f.date) || formatLocalDate(), // R23R13
          timestamp: Number.isFinite(epochMsField(f.timestamp))
            ? epochMsField(f.timestamp) : Date.now(), // R23R15 seconds/future
          teachersData: (Array.isArray(f.teachersData) ? f.teachersData : [])
            .filter((td: any) => isPlainRecord(td)).map(sanitizeTeacherStageEvaluation),
          overallStageNotes: typeof f.overallStageNotes === 'string' ? f.overallStageNotes : '',
          includeComplaints: optBoolField(f.includeComplaints),
          includeVisits: optBoolField(f.includeVisits),
          includeActionPlans: optBoolField(f.includeActionPlans),
          includeAttendance: optBoolField(f.includeAttendance),
          selectedComplaintIds: Array.isArray(f.selectedComplaintIds) ? stringArrayField(f.selectedComplaintIds) : undefined,
          selectedVisitIds: Array.isArray(f.selectedVisitIds) ? stringArrayField(f.selectedVisitIds) : undefined,
          selectedActionPlanIds: Array.isArray(f.selectedActionPlanIds) ? stringArrayField(f.selectedActionPlanIds) : undefined,
          includedVisits: Array.isArray(f.includedVisits)
            ? f.includedVisits.filter((v: any) => isPlainRecord(v)).map((v: any) => ({
                ...v,
                teacherName: strField(v.teacherName) || '',
                className: strField(v.className) || strField(v.class) || '',
                visitedDate: strField(v.visitedDate) || strField(v.date) || '',
                lessonTopic: strField(v.lessonTopic) || strField(v.topic) || '',
                overallScore: overallScoreField(v.overallScore),
                overallCategory: strField(v.overallCategory)
              }))
            : undefined,
          includedComplaints: Array.isArray(f.includedComplaints)
            ? f.includedComplaints.filter((c: any) => isPlainRecord(c)).map((c: any) => ({
                ...c,
                studentNameAr: strField(c.studentNameAr) || '',
                studentNameEn: strField(c.studentNameEn) || '',
                gradeClass: strField(c.gradeClass) || '',
                reason: strField(c.reason) || '',
                actionTaken: strField(c.actionTaken) || ''
              }))
            : undefined,
          includedActionPlans: Array.isArray(f.includedActionPlans)
            ? f.includedActionPlans.filter((a: any) => isPlainRecord(a))
                .map((a: any, i: number) => sanitizeActionPlanRecord(a, i))
            : undefined,
          attendanceSummary: isPlainRecord(f.attendanceSummary) ? {
            totalAbsences: Math.max(0, finiteField(f.attendanceSummary.totalAbsences) ?? 0), // R23R15
            totalLateArrivals: Math.max(0, finiteField(f.attendanceSummary.totalLateArrivals) ?? 0), // R23R15
            totalEarlyLeaves: Math.max(0, finiteField(f.attendanceSummary.totalEarlyLeaves) ?? 0), // R23R15
            totalDelayMinutes: Math.max(0, finiteField(f.attendanceSummary.totalDelayMinutes) ?? 0), // R23R15
            totalLostHours: Math.max(0, finiteField(f.attendanceSummary.totalLostHours) ?? 0), // R23R15
            mostAbsentTeachers: (Array.isArray(f.attendanceSummary.mostAbsentTeachers) ? f.attendanceSummary.mostAbsentTeachers : [])
              .filter((t: any) => isPlainRecord(t))
              .map((t: any) => ({ name: strField(t.name) || '', count: Math.max(0, finiteField(t.count) ?? 0) })),
            mostLateTeachers: (Array.isArray(f.attendanceSummary.mostLateTeachers) ? f.attendanceSummary.mostLateTeachers : [])
              .filter((t: any) => isPlainRecord(t))
              .map((t: any) => ({ name: strField(t.name) || '', minutes: Math.max(0, finiteField(t.minutes) ?? 0) })),
            mostEarlyLeaveTeachers: (Array.isArray(f.attendanceSummary.mostEarlyLeaveTeachers) ? f.attendanceSummary.mostEarlyLeaveTeachers : [])
              .filter((t: any) => isPlainRecord(t))
              .map((t: any) => ({ name: strField(t.name) || '', minutes: Math.max(0, finiteField(t.minutes) ?? 0) }))
          } : undefined
        });
      }
    });
  }

  const teachers: Teacher[] = [];
  if (Array.isArray(raw.teachers)) {
    raw.teachers.forEach((t: any, idx: number) => {
      if (t && typeof t === 'object' && !Array.isArray(t)) {
        teachers.push({
          id: refField(t.id) || `t_${Date.now()}_${idx}`,
          name: typeof t.name === 'string' ? t.name : 'Teacher',
          phone: typeof t.phone === 'string' ? t.phone : undefined,
          // R23R10: legacy archived:true/status:'archived' teacher
          // must not restore active (isActive is the archive flag).
          // R23R14: isActive:'false' restored the teacher active.
          // R23R31: a deleted teacher (deleted/deletedAt/isDeleted)
          // restored active — only archived was honoured.
          isActive: (normalizeArchivedState(t).archived
            || normalizeArchivedState(t).deleted) ? false
            : boolField(t.isActive, true),
          isHod: optBoolField(t.isHod),
          // R20-data11: rebuilding teachers dropped these fields.
          stage: typeof t.stage === 'string' ? t.stage : undefined,
          classes: Array.isArray(t.classes) ? t.classes.filter((c: any) => typeof c === 'string') : undefined,
          assignedClasses: Array.isArray(t.assignedClasses) ? t.assignedClasses.filter((c: any) => typeof c === 'string') : undefined
        });
      }
    });
  }

  const complaints: Complaint[] = [];
  if (Array.isArray(raw.complaints)) {
    raw.complaints.forEach((c: any, idx: number) => {
      if (c && typeof c === 'object' && !Array.isArray(c)) {
        complaints.push(sanitizeComplaintRecord(c, idx)); // R23R6
      }
    });
  }

  const actionPlans: StudentActionPlan[] = [];
  if (Array.isArray(raw.actionPlans)) {
    raw.actionPlans.forEach((a: any, idx: number) => {
      if (a && typeof a === 'object' && !Array.isArray(a)) {
        actionPlans.push(sanitizeActionPlanRecord(a, idx));
      }
    });
  }

  const parentComplaints: ParentComplaint[] = [];
  if (Array.isArray(raw.parentComplaints)) {
    raw.parentComplaints.forEach((p: any, idx: number) => {
      if (p && typeof p === 'object' && !Array.isArray(p)) {
        parentComplaints.push({
          ...p,
          id: refField(p.id) || `pc_${Date.now()}_${idx}`,
          teacherId: refField(p.teacherId) || '',
          studentName: typeof p.studentName === 'string' ? p.studentName : '',
          className: typeof p.className === 'string' ? p.className : '',
          description: typeof p.description === 'string' ? p.description : '',
          date: isoDateField(p.date) || formatLocalDate(), // R23R13
          // Team35: ParentComplaint status is new|in_progress|resolved.
          status: enumField(p.status, ['new', 'in_progress', 'resolved'] as const, 'new',
            { 'حلينا_المشكلة': 'resolved', 'حلينا_الشكوى': 'resolved', 'انحلت_المشكلة': 'resolved', 'خلصنا_الشكوى': 'resolved', 'complaint_finished': 'resolved', 'أغلقنا_الشكوى': 'resolved', // R23R64 أغلقنا الشكوى pending; R23R63 خلصنا الشكوى pending; R23R62 حلينا المشكلة pending
             'المشكلة_انحلت': 'resolved', 'الشكوى_انحلت': 'resolved', 'المشكلة_انتهت': 'resolved', 'انتهت_المشكلة': 'resolved', 'complaint_is_closed': 'resolved', 'beschwerde_geschlossen': 'resolved', // R23R61 انحلت المشكلة restored new; R23R60 المشكلة انتهت/complaint is closed
            closed: 'resolved', done: 'resolved', open: 'new', pending: 'new', 'تم_الحل': 'resolved', 'مغلق': 'resolved', 'مغلقة': 'resolved', 'مفتوحة': 'new', 'جديدة': 'new', under_review: 'in_progress', processing: 'in_progress', 'قيد_المعالجة': 'in_progress', 'قيد_المتابعة': 'in_progress', 'محلولة': 'resolved', 'تمت_المعالجة': 'resolved', 'تم_حلها': 'resolved', 'تم_التواصل': 'in_progress', 'تم_الرد': 'in_progress', 'بانتظار_الرد': 'in_progress', 'أغلقت': 'resolved', 'تم_الإغلاق': 'resolved',
              // R23R30: محلول/منتهية/قيد المراجعة/جديد/مفتوح/جارية and
              // terminal مرفوضة/rejected reset to new (counted pending).
              'محلول': 'resolved', 'منتهية': 'resolved', 'انتهت': 'resolved',
              'مرفوضة': 'resolved', 'مرفوض': 'resolved', rejected: 'resolved',
              dismissed: 'resolved', 'قيد_المراجعة': 'in_progress',
              'جارية': 'in_progress', 'جديد': 'new', 'مفتوح': 'new', 'neu': 'new', 'in_bearbeitung': 'in_progress', 'erledigt': 'resolved', 'geschlossen': 'resolved', 'abgelehnt': 'resolved', 'قيد_الحل': 'in_progress', 'تمت_تسويتها': 'resolved', 'gelöst': 'resolved', 'geloest': 'resolved', 'eskaliert': 'in_progress', 'مصعدة': 'in_progress', 'تم_التصعيد': 'in_progress', 'تمت_الاستجابة': 'in_progress', 'bearbeitet': 'in_progress', 'beantwortet': 'in_progress', 'offen': 'new', 'behoben': 'resolved', 'تم_إغلاق_الشكوى': 'resolved', 'أغلقت_الشكوى': 'resolved', 'تم_التعامل_معها': 'resolved', 'تم_حلها_نهائيا': 'resolved', 'تم_حل_الشكوى': 'resolved', 'أغلقت_نهائيا': 'resolved', 'انتهت_الشكوى': 'resolved', 'تمت_معالجتها': 'resolved', 'عالجتها': 'resolved', 'تم_حل_المشكلة': 'resolved', 'انحلت': 'resolved', 'اتحلت': 'resolved', 'gelöst_worden': 'resolved', 'erledigt_worden': 'resolved', 'أغلقناها': 'resolved', 'أغلقتها': 'resolved', 'قفلناها': 'resolved', 'خلصت_الشكوى': 'resolved', 'أغلقناها_نهائيا': 'resolved', 'قفلتها': 'resolved', 'خلصناها': 'resolved', 'تم_قفل_الشكوى': 'resolved', 'geschlossen_worden': 'resolved', 'abgeschlossen_worden': 'resolved', 'اتقفلت': 'resolved', 'erledigt_und_geschlossen': 'resolved', 'اتقفلت_الشكوى': 'resolved', 'قفلنا_الشكوى': 'resolved', 'erledigt_und_abgeschlossen': 'resolved', 'اتقفلت_نهائيا': 'resolved', 'قفلنا_الشكوى_نهائيا': 'resolved', 'endgültig_geschlossen': 'resolved', 'abgeschlossen_und_erledigt': 'resolved', 'تمت_معالجتها_وإغلاقها': 'resolved', 'اتعالجت_واتقفلت': 'resolved', 'bearbeitet_und_geschlossen': 'resolved', 'تم_حلها_وإغلاقها': 'resolved', 'اتحلت_واتقفلت': 'resolved', 'gelöst_und_geschlossen': 'resolved', 'اتحلت_نهائيا': 'resolved', 'تم_إغلاقها_بعد_الحل': 'resolved', 'abgeschlossen_und_gelöst': 'resolved', 'تم_حلها_وغلقها': 'resolved', 'أغلقت_بعد_الحل': 'resolved', 'resolved_and_closed': 'resolved', 'closed_after_resolution': 'resolved', 'تم_إنهاؤها': 'resolved', 'انتهت_وتم_إغلاقها': 'resolved', handled: 'resolved', settled: 'resolved', 'تمت_تسويتها_نهائيا': 'resolved', 'اتسوت': 'resolved', finally_resolved: 'resolved', 'تم_إنهاء_الشكوى': 'resolved', 'انتهت_وتم_حلها': 'resolved', 'تم_التصالح': 'resolved', reconciled: 'resolved', beigelegt: 'resolved', 'gütlich_beigelegt': 'resolved', 'اتصالحوا': 'resolved', 'تمت_المصالحة': 'resolved', 'تمت_التسوية': 'resolved', 'الشكوى_اتقفلت': 'resolved', 'تمت_معالجة_الشكوى': 'resolved', 'الشكوى_اتحلت': 'resolved', 'اتحلت_الشكوى': 'resolved', complaint_closed: 'resolved', complaint_resolved: 'resolved', beschwerde_erledigt: 'resolved', 'تم_غلق_الشكوى': 'resolved', complaint_handled: 'resolved', erledigte_beschwerde: 'resolved', beschwerde_gelöst: 'resolved', 'تم_الرد_على_الشكوى': 'resolved', closed_complaint: 'resolved', 'شكوى_منتهية': 'resolved', 'الشكوى_انتهت': 'resolved', beschwerde_abgeschlossen: 'resolved', 'complaint_solved': 'resolved', 'تم_التعامل_مع_الشكوى': 'resolved', 'شكوى_محلولة': 'resolved', 'complaint_done': 'resolved', 'complaint_is_resolved': 'resolved', 'resolved_complaint': 'resolved', 'beschwerde_ist_erledigt': 'resolved', 'شكوى_تم_حلها': 'resolved', 'complaint_fixed': 'resolved', 'تم_إصلاح_الشكوى': 'resolved', 'الشكوى_اتصلحت': 'resolved', 'beschwerde_behoben': 'resolved', 'beschwerde_gelöst_worden': 'resolved', 'issue_resolved': 'resolved', 'تم_حل_المشكلة_نهائيا': 'resolved', 'complaint_settled': 'resolved', 'شكوى_تسوت': 'resolved', 'تمت_تسوية_الشكوى': 'resolved', 'الشكوى_خلصت': 'resolved', 'case_closed': 'resolved', 'الموضوع_اتحل': 'resolved', 'problem_sorted': 'resolved', 'المشكلة_خلصت': 'resolved', 'issue_sorted_out': 'resolved', 'خلصنا_الموضوع': 'resolved', 'الموضوع_خلص': 'resolved', 'problem_solved': 'resolved', 'problem_gelöst': 'resolved', 'المشكلة_اتحلت': 'resolved', 'خلص_الموضوع': 'resolved', 'انتهى_الموضوع': 'resolved', 'اتحلت_المشكلة': 'resolved', 'الحل_تم': 'resolved', 'resolved_already': 'resolved', 'already_resolved': 'resolved', 'problem_behoben': 'resolved', 'تسوية_الموضوع': 'resolved', 'الموضوع_اتقفل': 'resolved', 'اتقفل_الموضوع': 'resolved', 'closed_already': 'resolved', 'already_closed': 'resolved' }), // R23R59 خلص الموضوع/resolved already restored new; R23R58 خلصنا الموضوع/problem solved restored new; R23R57 الشكوى خلصت/case closed restored new; R23R56 complaint fixed/تم إصلاح الشكوى restored new; R23R55 complaint solved/تم التعامل مع الشكوى restored new; R23R54 Beschwerde gelöst/تم الرد على الشكوى restored new,, // R23R53 complaint handled restored new,, // R23R52 تمت معالجة الشكوى restored new,, // R23R51 تمت التسوية/الشكوى اتقفلت restored new,, // R23R50 reconciled complaint restored new, // R23R49 settled complaint restored new, // R23R48 handled complaint restored new; // R23R47 تم حلها وغلقها restored new, // R23R46 اتحلت نهائيا restored new, // R23R45 تم حلها وإغلاقها restored new, // R23R44 تمت معالجتها وإغلاقها restored new, // R23R43 اتقفلت نهائيا restored new,, // R23R42 اتقفلت الشكوى restored new, // R23R41 اتقفلت/erledigt und geschlossen restored new, // R23R40 أغلقناها نهائيا/geschlossen worden restored new, // R23R39 أغلقناها restored new, // R23R38b تم حل المشكلة restored new, // R23R38 تم حل الشكوى restored new, // R23R37 finally-resolved restored new; R23R36 handled complaint restored new; R23R35 behoben/closed-complaint restored new; R23R33 responded/in-hand spellings restored new; // R23R31 erledigt complaint restored new; // R23R25, // R23R24, // R23R23 feminine Arabic complaint states
          deleted: deletedRecordFlag(p) // R23R14
        });
      }
    });
  }

  const staffAttendanceRecords: any[] = [];
  if (Array.isArray(raw.staffAttendanceRecords)) {
    raw.staffAttendanceRecords.forEach((a: any, idx: number) => {
      if (a && typeof a === 'object' && !Array.isArray(a)) {
        staffAttendanceRecords.push({
          ...a,
          id: refField(a.id) || `att_${Date.now()}_${idx}`,
          teacherId: refField(a.teacherId) || '',
          teacherName: typeof a.teacherName === 'string' ? a.teacherName : '',
          date: isoDateField(a.date) || formatLocalDate(), // R23R13
          type: enumField(a.type, ['absence', 'late_arrival', 'early_leave'] as const, 'absence',
            { 'اتأخر': 'late_arrival', 'متأخر_عن_المدرسة': 'late_arrival', 'spät_dran': 'late_arrival', 'جاء_متأخر': 'late_arrival', 'spät_angekommen': 'late_arrival', 'arrived_tardy_today': 'late_arrival', 'arrived_late_today': 'late_arrival', 'was_late': 'late_arrival', 'اتأخر_النهارده': 'late_arrival', 'late_today': 'late_arrival', 'اتأخر_اليوم': 'late_arrival', 'late_10_minutes': 'late_arrival', '10_minutes_late': 'late_arrival', 'تأخر_عشر_دقائق': 'late_arrival', 'متأخر_عشر_دقائق': 'late_arrival', 'تأخير_بسيط': 'late_arrival', 'tardiness': 'late_arrival', 'delayed_arrival': 'late_arrival', 'late_by_ten_minutes': 'late_arrival', 'ten_minutes_late': 'late_arrival', 'تأخر_10_دقائق': 'late_arrival', 'متأخر_10_دقائق': 'late_arrival', '10_دقائق_تأخير': 'late_arrival', 'verspätet_um_zehn_minuten': 'late_arrival', 'zehn_minuten_zu_spät': 'late_arrival', 'delayed_by_10_minutes': 'late_arrival', 'تأخر_ربع_ساعة': 'late_arrival', 'متأخر_ربع_ساعة': 'late_arrival', 'تأخير_ربع_ساعة': 'late_arrival', 'late_15_minutes': 'late_arrival', '15_minutes_late': 'late_arrival', 'quarter_hour_late': 'late_arrival', 'fünfzehn_minuten_zu_spät': 'late_arrival', 'verspätung_15_minuten': 'late_arrival', 'تأخر_عشرين_دقيقة': 'late_arrival', 'متأخر_عشرين_دقيقة': 'late_arrival', 'تأخير_عشرين_دقيقة': 'late_arrival', 'late_20_minutes': 'late_arrival', '20_minutes_late': 'late_arrival', 'zwanzig_minuten_zu_spät': 'late_arrival', 'verspätung_20_minuten': 'late_arrival', 'تأخرت_ربع_ساعة': 'late_arrival', 'وصلت_متأخر': 'late_arrival', 'جيت_متأخر': 'late_arrival', 'حضرت_متأخر': 'late_arrival', 'جئت_متأخرا': 'late_arrival', 'تأخرت_في_الحضور': 'late_arrival', 'جئت_متأخرة': 'late_arrival', 'ich_kam_zu_spät': 'late_arrival', 'ich_bin_zu_spät_gekommen': 'late_arrival', 'ich_kam_spät': 'late_arrival', 'ich_kam_spaet': 'late_arrival', 'ich_bin_verspätet': 'late_arrival', 'i_came_late': 'late_arrival', 'i_arrived_late': 'late_arrival', 'ich_bin_spät_gekommen': 'late_arrival', 'ich_bin_spaet_gekommen': 'late_arrival', 'ich_bin_verspätet_gekommen': 'late_arrival', 'ich_kam_spät_an': 'late_arrival', 'ich_kam_spaet_an': 'late_arrival', 'ich_bin_spät_angekommen': 'late_arrival', 'ich_bin_spaet_angekommen': 'late_arrival', 'ich_kam_verspätet_an': 'late_arrival', 'ich_bin_verspätet_angekommen': 'late_arrival', 'ich_kam_zu_spät_an': 'late_arrival', 'ich_bin_zu_spät_angekommen': 'late_arrival', 'ich_bin_zu_spaet_angekommen': 'late_arrival', 'ich_kam_zu_spaet_an': 'late_arrival', // R23R79 ich bin/kam zu spaet angekommen/an absence // R23R78 ich kam spät/spaet/verspätet/zu spät an, ich bin spät/spaet/verspätet/zu spät angekommen absence // R23R77 ich bin spät/spaet/verspätet gekommen absence // R23R76 ich kam spät/spaet, ich bin verspätet, i came/arrived late absence // R23R75 ich bin zu spät gekommen absence // R23R74 ich kam zu spät absence // R23R73 تأخرت في الحضور/جئت متأخرة absence // R23R72 حضرت متأخر/جئت متأخرا absence // R23R71 وصلت/جيت متأخر absence // R23R70 تأخرت ربع ساعة absence // R23R69 تأخر عشرين دقيقة/late 20 minutes absence // R23R68 تأخر ربع ساعة/late 15 minutes absence // R23R67 late 10 minutes/تأخر عشر دقائق/tardiness/delayed arrival absence; R23R66 late today/اتأخر اليوم absence; R23R65 was late/اتأخر النهارده absence; R23R64 arrived late today absence; R23R63 spät angekommen absence; R23R62 اتأخر absence
             'وصل_في_الحصة_الثانية': 'late_arrival', 'دخل_متأخر_الحصة': 'late_arrival', 'تأخر_عن_المدرسة': 'late_arrival', 'وصل_المدرسة_متأخر': 'late_arrival', // R23R61 جاء متأخر showed absence; R23R60 وصل في الحصة الثانية/تأخر عن المدرسة
            late: 'late_arrival', early: 'early_leave', absent: 'absence', sick: 'absence', sick_leave: 'absence', 'تأخير': 'late_arrival', 'حضور_متأخر': 'late_arrival', 'غياب': 'absence', 'إجازة_مرضية': 'absence', 'انصراف_مبكر': 'early_leave', 'خروج_مبكر': 'early_leave', 'متأخر': 'late_arrival', 'مريض': 'absence', 'تأخر': 'late_arrival', 'تأخير_صباحي': 'late_arrival', 'تأخير_عن_الحصة': 'late_arrival', 'انصراف_قبل_الموعد': 'early_leave', 'تأخر_عن_الطابور': 'late_arrival', 'تأخير_عن_الطابور': 'late_arrival',
              // R23R30: feminine/leave spellings (غائبة/متأخرة/مريضة/
              // إجازة/خروج مبكر/مغادرة مبكرة) reset to absence.
              'غائبة': 'absence', 'متأخرة': 'late_arrival', 'مريضة': 'absence',
              'إجازة': 'absence', 'اجازة': 'absence',
              'مغادرة_مبكرة': 'early_leave', 'abwesend': 'absence', 'verspätet': 'late_arrival', 'früher_gegangen': 'early_leave', 'krank': 'absence', 'urlaub': 'absence', 'حضور_متأخرة': 'late_arrival', 'انصراف_مبكرة': 'early_leave', 'تأخر_عن_الحضور': 'late_arrival', 'zu_spät': 'late_arrival', 'zu_spaet': 'late_arrival', 'انصرف_بدري': 'early_leave', 'مشي_بدري': 'early_leave', 'früh_gegangen': 'early_leave', 'frueh_gegangen': 'early_leave', 'fehlend': 'absence', 'حاضر_متأخر': 'late_arrival', 'verspätung': 'late_arrival', 'verspaetung': 'late_arrival', 'خروج_قبل_الموعد': 'early_leave', 'vorzeitig_gegangen': 'early_leave', 'وصل_متأخر': 'late_arrival', 'حضر_متأخراً': 'late_arrival', 'zu_spät_gekommen': 'late_arrival', 'غادر_مبكراً': 'early_leave', 'مشي_قبل_الموعد': 'early_leave', 'vorzeitig_verlassen': 'early_leave', 'تأخر_في_الوصول': 'late_arrival', 'verspätet_angekommen': 'late_arrival', 'انصرف_قبل_نهاية_اليوم': 'early_leave', 'früh_nach_hause': 'early_leave', 'حضر_متأخر': 'late_arrival', 'حضرت_متأخرة': 'late_arrival', 'وصلت_متأخرة': 'late_arrival', 'تأخرت': 'late_arrival', 'kam_zu_spät': 'late_arrival', 'verspätete_ankunft': 'late_arrival', 'انصرفت_مبكرا': 'early_leave', 'غادرت_مبكرة': 'early_leave', 'مشيت_بدري': 'early_leave', 'ging_früher': 'early_leave', 'früher_weg': 'early_leave', 'vorzeitiges_gehen': 'early_leave', 'وصل_متأخراً': 'late_arrival', 'تأخر_في_الحضور': 'late_arrival', 'متأخر_عن_الحضور': 'late_arrival', 'verspätet_erschienen': 'late_arrival', 'zu_spät_erschienen': 'late_arrival', 'انصرف_مبكراً': 'early_leave', 'انصرف_مبكرا': 'early_leave', 'غادر_قبل_الموعد': 'early_leave', 'مشي_قبل_نهاية_اليوم': 'early_leave', 'früh_weggegangen': 'early_leave', 'vorzeitig_weg': 'early_leave', 'وصلت_متأخرا': 'late_arrival', 'حضر_متأخرا': 'late_arrival', 'تأخرت_عن_الحصة': 'late_arrival', 'متأخرة_عن_الحضور': 'late_arrival', 'verspätet_gekommen': 'late_arrival', 'spät_erschienen': 'late_arrival', 'kam_verspätet': 'late_arrival', 'انصرفت_قبل_نهاية_اليوم': 'early_leave', 'غادرت_مبكرا': 'early_leave', 'مشيت_قبل_الموعد': 'early_leave', 'ging_vorzeitig': 'early_leave', 'وصل_متأخر_عن_الحصة': 'late_arrival', 'حضرت_متأخرا': 'late_arrival', 'تأخر_عن_الحصة': 'late_arrival', 'kam_zu_spät_zur_stunde': 'late_arrival', 'verspätet_zur_stunde': 'late_arrival', 'انصرف_قبل_نهاية_الدوام': 'early_leave', 'غادر_قبل_نهاية_اليوم': 'early_leave', 'ging_vor_dienstschluss': 'early_leave', 'frühzeitig_gegangen': 'early_leave', 'جه_متأخر': 'late_arrival', 'جت_متأخرة': 'late_arrival', 'وصلت_بعد_بداية_الحصة': 'late_arrival', 'kam_nach_stundenbeginn': 'late_arrival', 'خرج_قبل_نهاية_الدوام': 'early_leave', 'جاء_متأخرا': 'late_arrival', 'غادر_قبل_الوقت': 'early_leave', 'جاء_بعد_بداية_الحصة': 'late_arrival', 'وصل_بعد_ما_بدأت_الحصة': 'late_arrival', 'kam_verspätet_zur_stunde': 'late_arrival', 'حضر_بعد_بداية_الدوام': 'late_arrival', 'غادر_قبل_نهاية_الحصة': 'early_leave', 'مشي_قبل_ما_تخلص_الحصة': 'early_leave', 'ging_vor_stundenende': 'early_leave', 'انصرف_قبل_الوقت': 'early_leave', 'دخل_بعد_الجرس': 'late_arrival', 'وصل_متأخر_عن_الجرس': 'late_arrival', 'nach_dem_klingeln_gekommen': 'late_arrival', 'طلع_قبل_الجرس': 'early_leave', 'خرج_قبل_الجرس': 'early_leave', 'vor_dem_klingeln_gegangen': 'early_leave', 'وصل_بعد_الطابور': 'late_arrival', 'دخل_بعد_الطابور': 'late_arrival', 'nach_dem_appell_gekommen': 'late_arrival', 'مشي_قبل_الطابور': 'early_leave', 'vor_tagesende_gegangen': 'early_leave', 'وصل_متأخر_عن_الطابور': 'late_arrival', 'حضر_بعد_بداية_اليوم': 'late_arrival', 'متأخر_النهاردة': 'late_arrival', 'خرج_قبل_الطابور': 'early_leave', 'مشي_قبل_الجرس': 'early_leave', 'دخل_متأخر': 'late_arrival', 'جاء_بعد_الطابور': 'late_arrival', 'وصل_بعد_الجرس': 'late_arrival', 'حضر_بعد_الجرس': 'late_arrival', 'kam_nach_dem_klingeln': 'late_arrival', 'nach_schulbeginn_gekommen': 'late_arrival', 'وصلت_بعد_بداية_اليوم': 'late_arrival', 'دخلت_متأخرة': 'late_arrival', 'طلع_بدري': 'early_leave', 'خرج_بدري': 'early_leave', 'مشي_بدري_النهاردة': 'early_leave', 'ging_vorzeitig_nach_hause': 'early_leave', 'vor_schulschluss_gegangen': 'early_leave', 'انصرف_قبل_الجرس': 'early_leave', 'غادر_قبل_الجرس': 'early_leave', late_to_school: 'late_arrival', 'روح_بدري': 'early_leave', left_early: 'early_leave', arrived_late: 'late_arrival', came_late: 'late_arrival', 'دخل_متأخر_عن_الحصة': 'late_arrival', 'وصل_متأخر_عن_الدوام': 'late_arrival', 'متأخر_عن_الدوام': 'late_arrival', 'spät_gekommen': 'late_arrival', 'verspätet_zur_arbeit': 'late_arrival', late_for_work: 'late_arrival', went_home_early: 'early_leave', 'روحت_بدري': 'early_leave', 'انصرفت_قبل_الجرس': 'early_leave', 'früh_nach_hause_gegangen': 'early_leave', left_work_early: 'early_leave', early_departure: 'early_leave', 'تأخر_عن_الحصة_الأولى': 'late_arrival', 'وصل_بعد_بداية_الدوام': 'late_arrival', came_after_start: 'late_arrival', 'مشي_قبل_نهاية_الدوام': 'early_leave', left_before_end_of_day: 'early_leave', 'تأخرت_عن_الدوام': 'late_arrival', 'انصرفت_بدري': 'early_leave', 'ging_zu_früh': 'early_leave', 'وصلت_متأخرة_عن_الدوام': 'late_arrival', 'تأخرت_عن_الحصة_الأولى': 'late_arrival', 'دخلت_بعد_بداية_الحصة': 'late_arrival', 'kam_zu_spät_zur_arbeit': 'late_arrival', arrived_after_the_bell: 'late_arrival', 'حضرت_بعد_الجرس': 'late_arrival', 'روحت_قبل_نهاية_الدوام': 'early_leave', 'انصرفت_قبل_الموعد': 'early_leave', 'مشيت_قبل_نهاية_الدوام': 'early_leave', ging_vor_feierabend: 'early_leave', left_before_closing: 'early_leave', 'وصلت_بعد_بداية_الدوام': 'late_arrival', 'جت_متأخر': 'late_arrival', came_in_late: 'late_arrival', 'تأخر_عن_الدوام': 'late_arrival', late_to_work: 'late_arrival', 'متأخر_عن_العمل': 'late_arrival', 'حضر_بعد_الطابور': 'late_arrival', 'دخل_بعد_بداية_اليوم': 'late_arrival', came_after_the_bell: 'late_arrival', 'latecomer': 'late_arrival', 'متأخر_عن_الطابور': 'late_arrival', 'arrived_after_first_period': 'late_arrival', 'دخل_بعد_الحصة_الأولى': 'late_arrival', 'spät_zur_arbeit': 'late_arrival', 'morning_delay': 'late_arrival', 'late_this_morning': 'late_arrival', 'تأخر_صباحا': 'late_arrival', 'eingetroffen_verspätet': 'late_arrival', 'arrived_tardy': 'late_arrival', 'tardy': 'late_arrival', 'متأخر_اليوم': 'late_arrival', 'تأخر_اليوم': 'late_arrival', 'zu_spät_zur_schule': 'late_arrival', 'spät_zur_schule': 'late_arrival', 'late_to_class': 'late_arrival', 'متأخر_عن_الحصة': 'late_arrival', 'tardy_arrival': 'late_arrival', 'late_arrival_today': 'late_arrival', 'حضر_متأخر_اليوم': 'late_arrival', 'وصل_متأخر_اليوم': 'late_arrival', 'verspätet_zur_schule': 'late_arrival', 'spät_eingetroffen': 'late_arrival', 'eingetroffen_zu_spät': 'late_arrival', 'جه_متأخر_عن_الطابور': 'late_arrival', 'kam_nach_dem_appell': 'late_arrival', 'arrived_after_assembly': 'late_arrival', 'late_for_assembly': 'late_arrival', 'verspätet_zum_unterricht': 'late_arrival', 'late_for_the_lesson': 'late_arrival', 'first_period_late': 'late_arrival', 'جه_بعد_الطابور': 'late_arrival', 'بعد_الطابور': 'late_arrival', 'جه_بعد_بداية_اليوم': 'late_arrival' }), // R23R59 بعد الطابور showed absence; R23R58 جه بعد الطابور showed absence; R23R57 جه متأخر عن الطابور/late for assembly showed absence; R23R56 arrived tardy/متأخر اليوم showed absence; R23R55 latecomer/متأخر عن الطابور showed absence; R23R54 تأخر عن الدوام/late to work/حضر بعد الطابور showed absence,, // R23R53 وصلت بعد بداية الدوام showed absence,, // R23R52 وصلت متأخرة عن الدوام/روحت قبل نهاية الدوام showed absence,, // R23R51 تأخرت عن الدوام/انصرفت بدري showed absence,, // R23R50 تأخر عن الحصة الأولى/مشي قبل نهاية الدوام showed absence, // R23R49 arrived late/went home early showed absence, // R23R48 late to school/روح بدري/left early showed absence; // R23R47 دخل متأخر/طلع بدري showed absence, // R23R46 وصل متأخر عن الطابور/خرج قبل الطابور showed absence, // R23R45 وصل بعد الطابور/مشي قبل الطابور showed absence, // R23R44 دخل بعد الجرس/طلع قبل الجرس showed absence, // R23R43 جاء بعد بداية الحصة/غادر قبل نهاية الحصة showed absence,, // R23R42 جاء متأخرا/غادر قبل الوقت showed absence, // R23R41 جه متأخر/خرج قبل نهاية الدوام showed absence, // R23R40 وصل متأخر عن الحصة/انصرف قبل نهاية الدوام showed absence, // R23R39 وصلت متأخرا/غادرت مبكرا showed absence, // R23R38b وصل متأخراً/انصرف مبكراً showed absence, // R23R38 حضرت متأخرة/مشيت بدري showed absence, // R23R37 حضر متأخر (no tanween) showed absence; R23R36 late-arrival/left-before-end showed absence; R23R35 arrived-late/left-early showed absence; R23R34 حاضر متأخر/verspätung/خروج قبل الموعد showed absence; R23R33 late/early spellings showed absence; // R23R31 German attendance types reset to absence; // R23R25, // R23R24, // R23R14 case; R23R22 late/تأخير/غياب; R23R23 حضور متأخر/إجازة مرضية
          deleted: deletedRecordFlag(a), // R23R14 tombstone R12 missed
          updatedAt: parseUpdatedAt(a.updatedAt),
          // R23R13: uppercase absenceScope/absenceStatus spread raw —
          // consumers compare === 'lesson_based' / === 'unexcused', so
          // a lesson absence showed full-day and UNEXCUSED showed
          // excused. Object/junk values dropped, not spread.
          // R23R22: 'full-day'/'lesson based' scope and Arabic
          // مبرر/غير مبرر status spread as undefined (full-day and
          // excused defaults) — normalize like enumField does.
          // R23R24: يوم كامل/حصة/full/lesson scope spellings reset to
          // the full-day default (a lesson absence showed full-day).
          absenceScope: (() => {
            if (typeof a.absenceScope !== 'string') return undefined;
            const scope = normalizeDigits(a.absenceScope.trim()).toLowerCase().replace(/[-\s]+/g, '_'); // R23R52 Arabic-digit scope (٥ حصص) read undefined
            if (['full_day', 'full', 'يوم', 'einen_tag', 'أسبوع_كامل', 'شهر', 'one_month', 'einen_monat', 'أسبوع', 'one_week', 'eine_woche', 'يوم_واحد', 'يومين', 'ثلاثة_أيام', 'أسبوعين', 'شهر_كامل', 'two_days', 'three_days', 'two_weeks', 'zwei_tage', 'drei_tage', 'zwei_wochen', 'أربعة_أيام', 'خمسة_أيام', 'ستة_أيام', 'سبعة_أيام', 'ثلاثة_أسابيع', 'four_days', 'five_days', 'six_days', 'seven_days', 'three_weeks', 'vier_tage', 'fünf_tage', 'sechs_tage', 'sieben_tage', 'drei_wochen', 'ثمانية_أيام', 'تسعة_أيام', 'عشرة_أيام', 'أربعة_أسابيع', 'eight_days', 'nine_days', 'ten_days', 'four_weeks', 'acht_tage', 'neun_tage', 'zehn_tage', 'vier_wochen', 'أحد_عشر_يوما', 'اثنا_عشر_يوما', 'خمسة_أسابيع', 'eleven_days', 'twelve_days', 'five_weeks', 'elf_tage', 'zwölf_tage', 'fünf_wochen', 'ستة_أسابيع', 'six_weeks', 'sechs_wochen', 'ثلاثة_عشر_يوما', 'thirteen_days', 'dreizehn_tage', 'ein_monat', 'سبعة_أسابيع', 'seven_weeks', 'sieben_wochen', 'أربعة_عشر_يوما', 'fourteen_days', 'vierzehn_tage', 'شهران', 'two_months', 'zwei_monate', 'ثمانية_أسابيع', 'eight_weeks', 'acht_wochen', 'خمسة_عشر_يوما', 'fifteen_days', 'fünfzehn_tage', 'ثلاثة_أشهر', 'three_months', 'drei_monate', 'تسعة_أسابيع', 'nine_weeks', 'neun_wochen', 'ستة_عشر_يوما', 'sixteen_days', 'sechzehn_tage', 'أربعة_أشهر', 'four_months', 'vier_monate', 'عشرة_أسابيع', 'ten_weeks', 'zehn_wochen', 'سبعة_عشر_يوما', 'seventeen_days', 'siebzehn_tage', 'ثمانية_عشر_يوما', 'eighteen_days', 'achtzehn_tage', 'تسعة_عشر_يوما', 'nineteen_days', 'neunzehn_tage', 'عشرون_يوما', 'twenty_days', 'zwanzig_tage', 'أحد_عشر_أسبوعا', 'eleven_weeks', 'elf_wochen', 'خمسة_أشهر', 'five_months', 'fünf_monate', 'ستة_أشهر', 'six_months', 'sechs_monate', 'واحد_وعشرون_يوما', 'twenty_one_days', 'einundzwanzig_tage', 'اثنان_وعشرون_يوما', 'twenty_two_days', 'zweiundzwanzig_tage', 'ثلاثون_يوما', 'thirty_days', 'dreißig_tage', 'سبعة_أشهر', 'seven_months', 'sieben_monate', 'اثنا_عشر_أسبوعا', 'twelve_weeks', 'zwölf_wochen', 'ثلاثة_وعشرون_يوما', 'twenty_three_days', 'dreiundzwanzig_tage', 'أربعة_وعشرون_يوما', 'twenty_four_days', 'vierundzwanzig_tage', 'خمسة_وعشرون_يوما', 'twenty_five_days', 'fünfundzwanzig_tage', 'ستة_وعشرون_يوما', 'twenty_six_days', 'sechsundzwanzig_tage', 'سبعة_وعشرون_يوما', 'twenty_seven_days', 'siebenundzwanzig_tage', 'ثمانية_وعشرون_يوما', 'twenty_eight_days', 'achtundzwanzig_tage', 'ثمانية_وعشرين_يوما', 'تسعة_وعشرون_يوما', 'twenty_nine_days', 'neunundzwanzig_tage', 'تسعة_وعشرين_يوما', 'واحد_وثلاثون_يوما', 'واحد_وثلاثين_يوما', 'thirty_one_days', 'einunddreißig_tage', 'einunddreissig_tage', 'اتنين_وثلاثون_يوما', 'اتنين_وثلاثين_يوما', 'اثنين_وثلاثون_يوما', 'اثنان_وثلاثون_يوما', 'thirty_two_days', 'zweiunddreißig_tage', 'zweiunddreissig_tage', 'تلاتة_وثلاثون_يوما', 'ثلاثة_وثلاثون_يوما', 'تلاتة_وثلاثين_يوما', 'ثلاثة_وثلاثين_يوما', 'تلاتة_وتلاتين_يوما', 'thirty_three_days', 'dreiunddreißig_tage', 'dreiunddreissig_tage', 'أربعة_وثلاثون_يوما', 'أربعة_وثلاثين_يوما', 'اربعة_وثلاثون_يوما', 'اربعة_وثلاثين_يوما', 'أربعة_وتلاتين_يوما', 'thirty_four_days', 'vierunddreißig_tage', 'vierunddreissig_tage', 'خمسة_وثلاثون_يوما', 'خمسة_وثلاثين_يوما', 'خمسة_وتلاتين_يوما', 'thirty_five_days', 'fünfunddreißig_tage', 'fuenfunddreissig_tage', 'ستة_وثلاثون_يوما', 'ستة_وثلاثين_يوما', 'ستة_وتلاتين_يوما', 'thirty_six_days', 'sechsunddreißig_tage', 'sechsunddreissig_tage', 'سبعة_وثلاثون_يوما', 'سبعة_وثلاثين_يوما', 'سبعة_وتلاتين_يوما', 'thirty_seven_days', 'siebenunddreißig_tage', 'siebenunddreissig_tage', 'تمانية_وثلاثون_يوما', 'ثمانية_وثلاثون_يوما', 'تمانية_وثلاثين_يوما', 'ثمانية_وثلاثين_يوما', 'تمانية_وتلاتين_يوما', 'thirty_eight_days', 'achtunddreißig_tage', 'achtunddreissig_tage', 'تسعة_وثلاثون_يوما', 'تسعة_وثلاثين_يوما', 'تسعة_وتلاتين_يوما', 'تسع_وثلاثون_يوما', 'thirty_nine_days', 'neununddreißig_tage', 'neununddreissig_tage', 'أربعون_يوما', 'أربعين_يوما', 'اربعون_يوما', 'اربعين_يوما', 'forty_days', 'vierzig_tage', 'واحد_وأربعون_يوما', 'واحد_وأربعين_يوما', 'واحد_واربعون_يوما', 'واحد_واربعين_يوما', 'forty_one_days', 'einundvierzig_tage', 'اتنين_وأربعون_يوما', 'اتنين_وأربعين_يوما', 'اثنين_وأربعون_يوما', 'اثنين_وأربعين_يوما', 'اثنان_وأربعون_يوما', 'اثنان_وأربعين_يوما', 'اتنين_واربعون_يوما', 'اتنين_واربعين_يوما', 'اثنين_واربعون_يوما', 'اثنين_واربعين_يوما', 'اثنان_واربعون_يوما', 'اثنان_واربعين_يوما', 'forty_two_days', 'zweiundvierzig_tage', 'تلاتة_وأربعون_يوما', 'تلاتة_وأربعين_يوما', 'ثلاثة_وأربعون_يوما', 'ثلاثة_وأربعين_يوما', 'تلاتة_واربعون_يوما', 'تلاتة_واربعين_يوما', 'ثلاثة_واربعون_يوما', 'ثلاثة_واربعين_يوما', 'تلاتة_وأربعون', 'ثلاث_وأربعون_يوما', 'forty_three_days', 'dreiundvierzig_tage', 'أربعة_وأربعون_يوما', 'أربعة_وأربعين_يوما', 'اربعة_وأربعون_يوما', 'اربعة_وأربعين_يوما', 'أربعة_واربعون_يوما', 'أربعة_واربعين_يوما', 'اربعة_واربعون_يوما', 'اربعة_واربعين_يوما', 'أربعة_وأربعون', 'أربع_وأربعون_يوما', 'forty_four_days', 'vierundvierzig_tage', 'خمسة_وأربعون_يوما', 'خمسة_وأربعين_يوما', 'خمسه_وأربعون_يوما', 'خمسه_وأربعين_يوما', 'خمسة_واربعون_يوما', 'خمسة_واربعين_يوما', 'خمسه_واربعون_يوما', 'خمسه_واربعين_يوما', 'خمسة_وأربعون', 'خمس_وأربعون_يوما', 'forty_five_days', 'fünfundvierzig_tage', 'ستة_وأربعون_يوما', 'ستة_وأربعين_يوما', 'سته_وأربعون_يوما', 'سته_وأربعين_يوما', 'ستة_واربعون_يوما', 'ستة_واربعين_يوما', 'سته_واربعون_يوما', 'سته_واربعين_يوما', 'ستة_وأربعون', 'ست_وأربعون_يوما', 'forty_six_days', 'sechsundvierzig_tage', 'سبعة_وأربعون_يوما', 'سبعة_وأربعين_يوما', 'سبعه_وأربعون_يوما', 'سبعه_وأربعين_يوما', 'سبعة_واربعون_يوما', 'سبعة_واربعين_يوما', 'سبعه_واربعون_يوما', 'سبعه_واربعين_يوما', 'سبعة_وأربعون', 'سبع_وأربعون_يوما', 'forty_seven_days', 'ثمانية_وأربعون_يوما', 'ثمانية_وأربعين_يوما', 'تمانية_وأربعون_يوما', 'تمانية_وأربعين_يوما', 'ثمانيه_وأربعون_يوما', 'ثمانيه_وأربعين_يوما', 'تمانيه_وأربعون_يوما', 'تمانيه_وأربعين_يوما', 'ثمانية_واربعون_يوما', 'تمانية_واربعين_يوما', 'ثمانية_وأربعون', 'ثمن_وأربعون_يوما', 'forty_eight_days', 'achtundvierzig_tage', 'siebenundvierzig_tage', 'تسعة_وأربعون_يوما', 'تسعة_وأربعين_يوما', 'تسعه_وأربعون_يوما', 'تسعه_وأربعين_يوما', 'تسعة_واربعون_يوما', 'تسعة_واربعين_يوما', 'تسعه_واربعون_يوما', 'تسعه_واربعين_يوما', 'تسعة_وأربعون', 'تسع_وأربعون_يوما', 'forty_nine_days', 'neunundvierzig_tage', 'خمسون_يوما', 'خمسين_يوما', 'fifty_days', 'fünfzig_tage', 'واحد_وخمسون_يوما', 'واحد_وخمسين_يوما', 'احد_وخمسون_يوما', 'احد_وخمسين_يوما', 'أحد_وخمسون_يوما', 'أحد_وخمسين_يوما', 'واحدة_وخمسون_يوما', 'واحدة_وخمسين_يوما', 'إحدى_وخمسون_يوما', 'إحدى_وخمسين_يوما', 'واحد_وخمسون', 'fifty_one_days', 'einundfünfzig_tage', 'اتنين_وخمسون_يوما', 'اتنين_وخمسين_يوما', 'اثنين_وخمسون_يوما', 'اثنين_وخمسين_يوما', 'اثنان_وخمسون_يوما', 'اثنان_وخمسين_يوما', 'اثنتان_وخمسون_يوما', 'اثنتان_وخمسين_يوما', 'اثنتين_وخمسون_يوما', 'اثنتين_وخمسين_يوما', 'اتنين_وخمسون', 'fifty_two_days', 'zweiundfünfzig_tage', 'ثلاثة_وخمسون_يوما', 'ثلاثة_وخمسين_يوما', 'تلاتة_وخمسون_يوما', 'تلاتة_وخمسين_يوما', 'ثلاث_وخمسون_يوما', 'ثلاث_وخمسين_يوما', 'تلات_وخمسون_يوما', 'تلات_وخمسين_يوما', 'ثلاثه_وخمسون_يوما', 'ثلاثه_وخمسين_يوما', 'تلاتة_وخمسون', 'fifty_three_days', 'dreiundfünfzig_tage', 'أربعة_وخمسون_يوما', 'أربعة_وخمسين_يوما', 'اربعة_وخمسون_يوما', 'اربعة_وخمسين_يوما', 'أربع_وخمسون_يوما', 'أربع_وخمسين_يوما', 'اربع_وخمسون_يوما', 'اربع_وخمسين_يوما', 'أربعة_وخمسون', 'fifty_four_days', 'vierundfünfzig_tage', 'خمسة_وخمسون_يوما', 'خمسة_وخمسين_يوما', 'خمسه_وخمسون_يوما', 'خمسه_وخمسين_يوما', 'خمس_وخمسون_يوما', 'خمس_وخمسين_يوما', 'خمسة_وخمسون', 'fifty_five_days', 'fünfundfünfzig_tage', 'ستة_وخمسون_يوما', 'ستة_وخمسين_يوما', 'سته_وخمسون_يوما', 'سته_وخمسين_يوما', 'ست_وخمسون_يوما', 'ست_وخمسين_يوما', 'ستة_وخمسون', 'fifty_six_days', 'sechsundfünfzig_tage', 'سبعة_وخمسون_يوما', 'سبعة_وخمسين_يوما', 'سبعه_وخمسون_يوما', 'سبعه_وخمسين_يوما', 'سبع_وخمسون_يوما', 'سبع_وخمسين_يوما', 'سبعة_وخمسون', 'fifty_seven_days', 'siebenundfünfzig_tage', 'ثمانية_وخمسون_يوما', 'ثمانية_وخمسين_يوما', 'تمانية_وخمسون_يوما', 'تمانية_وخمسين_يوما', 'ثمانيه_وخمسون_يوما', 'ثمانيه_وخمسين_يوما', 'تمانيه_وخمسون_يوما', 'تمانيه_وخمسين_يوما', 'ثمان_وخمسون_يوما', 'ثمان_وخمسين_يوما', 'تمان_وخمسون_يوما', 'تمان_وخمسين_يوما', 'تسعة_وخمسون_يوما', 'تسعة_وخمسين_يوما', 'تسع_وخمسون_يوما', 'تسع_وخمسين_يوما', 'تسعه_وخمسون_يوما', 'تسعه_وخمسين_يوما', 'تسعة_وخمسون', 'fifty_nine_days', 'neunundfünfzig_tage', 'ستين_يوما', 'ستون_يوما', 'ستين', 'ستون', 'sixty_days', 'sechzig_tage', 'واحد_وستين_يوما', 'واحد_وستون_يوما', 'واحدة_وستين_يوما', 'واحدة_وستون_يوما', 'واحد_وستين', 'واحدة_وستين', 'sixty_one_days', 'einundsechzig_tage', 'اتنين_وستين_يوما', 'اتنين_وستون_يوما', 'اثنين_وستين_يوما', 'اثنين_وستون_يوما', 'اثنان_وستين_يوما', 'اثنان_وستون_يوما', 'اتنين_وستين', 'اثنين_وستين', 'sixty_two_days', 'zweiundsechzig_tage', 'تلاتة_وستين_يوما', 'تلاتة_وستون_يوما', 'ثلاثة_وستين_يوما', 'ثلاثة_وستون_يوما', 'ثلاث_وستين_يوما', 'ثلاث_وستون_يوما', 'تلات_وستين_يوما', 'تلات_وستون_يوما', 'ثلاثه_وستين_يوما', 'ثلاثه_وستون_يوما', 'تلاتة_وستين', 'sixty_three_days', 'dreiundsechzig_tage', 'أربعة_وستين_يوما', 'أربعة_وستون_يوما', 'اربعة_وستين_يوما', 'اربعة_وستون_يوما', 'أربع_وستين_يوما', 'أربع_وستون_يوما', 'اربع_وستين_يوما', 'اربع_وستون_يوما', 'أربعة_وستين', 'sixty_four_days', 'vierundsechzig_tage', 'خمسة_وستين_يوما', 'خمسة_وستون_يوما', 'خمس_وستين_يوما', 'خمس_وستون_يوما', 'خمسه_وستين_يوما', 'خمسه_وستون_يوما', 'خمسة_وستين', 'sixty_five_days', 'fünfundsechzig_tage', 'ستة_وستين_يوما', 'ستة_وستون_يوما', 'ست_وستين_يوما', 'ست_وستون_يوما', 'سته_وستين_يوما', 'سته_وستون_يوما', 'ستة_وستين', 'sixty_six_days', 'sechsundsechzig_tage', 'سبعة_وستين_يوما', 'سبعة_وستون_يوما', 'سبع_وستين_يوما', 'سبع_وستون_يوما', 'سبعه_وستين_يوما', 'سبعه_وستون_يوما', 'سبعة_وستين', 'sixty_seven_days', 'siebenundsechzig_tage', 'ثمانية_وستين_يوما', 'ثمانية_وستون_يوما', 'ثمان_وستين_يوما', 'ثمان_وستون_يوما', 'تمانية_وستين_يوما', 'تمانية_وستون_يوما', 'تمان_وستين_يوما', 'تمان_وستون_يوما', 'ثمانيه_وستين_يوما', 'ثمانيه_وستون_يوما', 'تمانيه_وستين_يوما', 'تمانيه_وستون_يوما', 'ثمانية_وستين', 'تمانية_وستين', 'sixty_eight_days', 'achtundsechzig_tage', /* R23R118 ثمانية/ثمان/تمانية/تمان/ثمانيه/تمانيه وستين/وستون يوما, ثمانية/تمانية وستين, sixty eight days, achtundsechzig Tage undefined (سبعة وستين يوما held) */ /* R23R117 سبعة/سبع/سبعه وستين/وستون يوما, سبعة وستين, sixty seven days, siebenundsechzig Tage undefined (ستة وستين يوما held) */ /* R23R116 ستة/ست/سته وستين/وستون يوما, ستة وستين, sixty six days, sechsundsechzig Tage undefined (خمسة وستين يوما held) */ /* R23R115 خمسة/خمس/خمسه وستين/وستون يوما, خمسة وستين, sixty five days, fünfundsechzig Tage undefined (أربعة وستين يوما held) */  /* R23R114 أربعة/اربعة/أربع/اربع وستين/وستون يوما, أربعة وستين, sixty four days, vierundsechzig Tage undefined (تلاتة وستين يوما held) */ /* R23R113 تلاتة/ثلاثة/ثلاث/تلات/ثلاثه وستين/وستون يوما, تلاتة وستين, sixty three days, dreiundsechzig Tage undefined (اتنين وستين يوما held) */ /* R23R112 اتنين/اثنين/اثنان وستين/وستون يوما, اتنين وستين, sixty two days, zweiundsechzig Tage undefined (واحد وستين يوما held) */ /* R23R111 واحد/واحدة وستين/وستون يوما, واحد وستين, sixty one days, einundsechzig Tage undefined (ستين يوما held) */ /* R23R110 ستين/ستون يوما, ستين, ستون, sixty days, sechzig Tage undefined (تسعة وخمسون يوما held) */ /* R23R109 تسعة/تسع/تسعه وخمسون/وخمسين يوما, fifty nine days, neunundfünfzig Tage undefined */ 'سبعين_يوما', 'سبعون_يوما', 'سبعين', 'seventy_days', 'siebzig_tage', /* R23R121 واحد/إحدى وسبعين/وسبعون يوما, واحد وسبعين, seventy one days, einundsiebzig Tage undefined (سبعين يوما held) */ 'واحد_وسبعين_يوما', 'واحد_وسبعون_يوما', 'إحدى_وسبعين_يوما', 'إحدى_وسبعون_يوما', 'احدى_وسبعين_يوما', 'احدى_وسبعون_يوما', 'واحد_وسبعين', 'seventy_one_days', 'einundsiebzig_tage', /* R23R122 اتنين/اثنين/اثنتين وسبعين/وسبعون يوما, اتنين وسبعين, seventy two days, zweiundsiebzig Tage undefined (واحد وسبعين يوما held) */ 'اتنين_وسبعين_يوما', 'اتنين_وسبعون_يوما', 'اثنين_وسبعين_يوما', 'اثنين_وسبعون_يوما', 'اثنتين_وسبعين_يوما', 'اثنتين_وسبعون_يوما', 'اتنين_وسبعين', 'seventy_two_days', 'zweiundsiebzig_tage', /* R23R123 تلاتة/ثلاثة/ثلاث وسبعين/وسبعون يوما, تلاتة وسبعين, seventy three days, dreiundsiebzig Tage undefined (اتنين وسبعين يوما held) */ 'تلاتة_وسبعين_يوما', 'تلاتة_وسبعون_يوما', 'ثلاثة_وسبعين_يوما', 'ثلاثة_وسبعون_يوما', 'ثلاث_وسبعين_يوما', 'ثلاث_وسبعون_يوما', 'تلاتة_وسبعين', 'seventy_three_days', 'dreiundsiebzig_tage', /* R23R124 أربعة/اربعة/أربع وسبعين/وسبعون يوما, أربعة وسبعين, seventy four days, vierundsiebzig Tage undefined (تلاتة وسبعين يوما held) */ 'أربعة_وسبعين_يوما', 'أربعة_وسبعون_يوما', 'اربعة_وسبعين_يوما', 'اربعة_وسبعون_يوما', 'أربع_وسبعين_يوما', 'أربع_وسبعون_يوما', 'أربعة_وسبعين', 'seventy_four_days', 'vierundsiebzig_tage', /* R23R125 خمسة/خمس وسبعين/وسبعون يوما, خمسة وسبعين, seventy five days, fünfundsiebzig Tage undefined (أربعة وسبعين يوما held) */ 'خمسة_وسبعين_يوما', 'خمسة_وسبعون_يوما', 'خمس_وسبعين_يوما', 'خمس_وسبعون_يوما', 'خمسة_وسبعين', 'seventy_five_days', 'fünfundsiebzig_tage', /* R23R126 ستة/ست/سته وسبعين/وسبعون يوما, ستة وسبعين, seventy six days, sechsundsiebzig Tage undefined (خمسة وسبعين يوما held) */ 'ستة_وسبعين_يوما', 'ستة_وسبعون_يوما', 'ست_وسبعين_يوما', 'ست_وسبعون_يوما', 'سته_وسبعين_يوما', 'سته_وسبعون_يوما', 'ستة_وسبعين', 'seventy_six_days', 'sechsundsiebzig_tage', /* R23R127 سبعة/سبع/سبعه وسبعين/وسبعون يوما, سبعة وسبعين, seventy seven days, siebenundsiebzig Tage undefined (ستة وسبعين يوما held) */ 'سبعة_وسبعين_يوما', 'سبعة_وسبعون_يوما', 'سبع_وسبعين_يوما', 'سبع_وسبعون_يوما', 'سبعه_وسبعين_يوما', 'سبعه_وسبعون_يوما', 'سبعة_وسبعين', 'seventy_seven_days', 'siebenundsiebzig_tage', /* R23R128 ثمانية/ثماني/تمانية/تماني وسبعين/وسبعون يوما, ثمانية/تمانية وسبعين, seventy eight days, achtundsiebzig Tage undefined (سبعة وسبعين يوما held) */ 'ثمانية_وسبعين_يوما', 'ثمانية_وسبعون_يوما', 'ثماني_وسبعين_يوما', 'ثماني_وسبعون_يوما', 'تمانية_وسبعين_يوما', 'تمانية_وسبعون_يوما', 'تماني_وسبعين_يوما', 'تماني_وسبعون_يوما', 'ثمانية_وسبعين', 'تمانية_وسبعين', 'seventy_eight_days', 'achtundsiebzig_tage', /* R23R129 تسعة/تسع/تسعه وسبعين/وسبعون يوما, تسعة وسبعين, seventy nine days, neunundsiebzig Tage undefined (ثمانية وسبعين يوما held) */ 'تسعة_وسبعين_يوما', 'تسعة_وسبعون_يوما', 'تسع_وسبعين_يوما', 'تسع_وسبعون_يوما', 'تسعه_وسبعين_يوما', 'تسعه_وسبعون_يوما', 'تسعة_وسبعين', 'seventy_nine_days', 'neunundsiebzig_tage', /* R23R130 تمانين/ثمانين/تمانون/ثمانون يوما, تمانين, ثمانين, eighty days, achtzig Tage undefined (تسعة وسبعين يوما held) */ 'تمانين_يوما', 'ثمانين_يوما', 'تمانون_يوما', 'ثمانون_يوما', 'تمانين', 'ثمانين', 'eighty_days', 'achtzig_tage', /* R23R131 واحد/احد وتمانين/وثمانين/وتمانون/وثمانون يوما, واحد وتمانين, eighty one days, einundachtzig Tage undefined (تمانين يوما held) */ 'واحد_وتمانين_يوما', 'واحد_وثمانين_يوما', 'واحد_وتمانون_يوما', 'واحد_وثمانون_يوما', 'احد_وتمانين_يوما', 'احد_وثمانين_يوما', 'واحد_وتمانين', 'واحد_وثمانين', 'eighty_one_days', 'einundachtzig_tage', /* R23R132 اتنين/اثنين/اتنان/اثنان وتمانين/وثمانين/وتمانون/وثمانون يوما, اتنين وتمانين, eighty two days, zweiundachtzig Tage undefined (واحد وتمانين يوما held) */ 'اتنين_وتمانين_يوما', 'اثنين_وتمانين_يوما', 'اتنان_وتمانين_يوما', 'اثنان_وتمانين_يوما', 'اتنين_وثمانين_يوما', 'اثنين_وثمانين_يوما', 'اتنين_وتمانون_يوما', 'اتنين_وثمانون_يوما', 'اتنين_وتمانين', 'اثنين_وتمانين', 'eighty_two_days', 'zweiundachtzig_tage', /* R23R133 تلاتة/ثلاثة/ثلاث/تلات/ثلاثه وتمانين/وتمانون يوما, تلاتة/ثلاثة وثمانين/وثمانون يوما, تلاتة وتمانين, eighty three days, dreiundachtzig Tage undefined (اتنين وتمانين يوما held) */ 'تلاتة_وتمانين_يوما', 'تلاتة_وتمانون_يوما', 'ثلاثة_وتمانين_يوما', 'ثلاثة_وتمانون_يوما', 'ثلاث_وتمانين_يوما', 'ثلاث_وتمانون_يوما', 'تلات_وتمانين_يوما', 'تلات_وتمانون_يوما', 'ثلاثه_وتمانين_يوما', 'ثلاثه_وتمانون_يوما', 'تلاتة_وثمانين_يوما', 'ثلاثة_وثمانين_يوما', 'تلاتة_وثمانون_يوما', 'تلاتة_وتمانين', 'eighty_three_days', 'dreiundachtzig_tage', /* R23R134 أربعة/اربعة/أربع/أربعه وتمانين/وتمانون يوما, أربعة وثمانين/وثمانون يوما, أربعة وتمانين, eighty four days, vierundachtzig Tage undefined (تلاتة وتمانين يوما held) */ 'أربعة_وتمانين_يوما', 'أربعة_وتمانون_يوما', 'اربعة_وتمانين_يوما', 'اربعة_وتمانون_يوما', 'أربع_وتمانين_يوما', 'أربع_وتمانون_يوما', 'أربعه_وتمانين_يوما', 'أربعه_وتمانون_يوما', 'أربعة_وثمانين_يوما', 'أربعة_وثمانون_يوما', 'أربعة_وتمانين', 'eighty_four_days', 'vierundachtzig_tage', /* R23R135 خمسة/خمسه/خمس وتمانين/وتمانون يوما, خمسة وثمانين/وثمانون يوما, خمسة وتمانين, eighty five days, fünfundachtzig Tage undefined (أربعة وتمانين يوما held) */ 'خمسة_وتمانين_يوما', 'خمسة_وتمانون_يوما', 'خمسه_وتمانين_يوما', 'خمسه_وتمانون_يوما', 'خمس_وتمانين_يوما', 'خمس_وتمانون_يوما', 'خمسة_وثمانين_يوما', 'خمسة_وثمانون_يوما', 'خمسة_وتمانين', 'eighty_five_days', 'fünfundachtzig_tage', /* R23R136 ستة/سته/ست وتمانين/وتمانون يوما, ستة وثمانين/وثمانون يوما, ستة وتمانين, eighty six days, sechsundachtzig Tage undefined (خمسة وتمانين يوما held) */ 'ستة_وتمانين_يوما', 'ستة_وتمانون_يوما', 'سته_وتمانين_يوما', 'سته_وتمانون_يوما', 'ست_وتمانين_يوما', 'ست_وتمانون_يوما', 'ستة_وثمانين_يوما', 'ستة_وثمانون_يوما', 'ستة_وتمانين', 'eighty_six_days', 'sechsundachtzig_tage', /* R23R137 سبعة/سبعه/سبع وتمانين/وتمانون يوما, سبعة وثمانين/وثمانون يوما, سبعة وتمانين, eighty seven days, siebenundachtzig Tage undefined (ستة وتمانين يوما held) */ 'سبعة_وتمانين_يوما', 'سبعة_وتمانون_يوما', 'سبعه_وتمانين_يوما', 'سبعه_وتمانون_يوما', 'سبع_وتمانين_يوما', 'سبع_وتمانون_يوما', 'سبعة_وثمانين_يوما', 'سبعة_وثمانون_يوما', 'سبعة_وتمانين', 'eighty_seven_days', 'siebenundachtzig_tage', /* R23R138 تمانية/تمانيه/تمان وتمانين/وتمانون يوما, تمانية وثمانين/وثمانون يوما, تمانية وتمانين, eighty eight days, achtundachtzig Tage undefined (سبعة وتمانين يوما held) */ 'تمانية_وتمانين_يوما', 'تمانية_وتمانون_يوما', 'تمانيه_وتمانين_يوما', 'تمانيه_وتمانون_يوما', 'تمان_وتمانين_يوما', 'تمان_وتمانون_يوما', 'تمانية_وثمانين_يوما', 'تمانية_وثمانون_يوما', 'تمانية_وتمانين', 'eighty_eight_days', 'achtundachtzig_tage', /* R23R139 تسعة/تسعه/تسع وتمانين/وتمانون يوما, تسعة وثمانين/وثمانون يوما, تسعة وتمانين, eighty nine days, neunundachtzig Tage undefined (تمانية وتمانين يوما held) */ 'تسعة_وتمانين_يوما', 'تسعة_وتمانون_يوما', 'تسعه_وتمانين_يوما', 'تسعه_وتمانون_يوما', 'تسع_وتمانين_يوما', 'تسع_وتمانون_يوما', 'تسعة_وثمانين_يوما', 'تسعة_وثمانون_يوما', 'تسعة_وتمانين', 'eighty_nine_days', 'neunundachtzig_tage', /* R23R140 تسعين/تسعون يوما, تسعين, ninety days, neunzig Tage undefined (تسعة وتمانين يوما held) */ 'تسعين_يوما', 'تسعون_يوما', 'تسعين', 'ninety_days', 'neunzig_tage', /* R23R141 واحد/واحدة وتسعين/وتسعون يوما, واحد وتسعين, ninety one days, einundneunzig Tage undefined (تسعين يوما held) */ 'واحد_وتسعين_يوما', 'واحد_وتسعون_يوما', 'واحدة_وتسعين_يوما', 'واحدة_وتسعون_يوما', 'واحد_وتسعين', 'ninety_one_days', 'einundneunzig_tage', /* R23R142 اثنين/اثنتين وتسعين/وتسعون يوما, اثنين وتسعين, ninety two days, zweiundneunzig Tage undefined (واحد وتسعين يوما held) */ 'اثنين_وتسعين_يوما', 'اثنين_وتسعون_يوما', 'اثنتين_وتسعين_يوما', 'اثنتين_وتسعون_يوما', 'اثنين_وتسعين', 'ninety_two_days', 'zweiundneunzig_tage', /* R23R147 سبعة/سبع وتسعين/وتسعون يوما, سبعة وتسعين, ninety seven days, siebenundneunzig Tage undefined (ستة وتسعين يوما held) */ 'سبعة_وتسعين_يوما', 'سبعة_وتسعون_يوما', 'سبع_وتسعين_يوما', 'سبع_وتسعون_يوما', 'سبعة_وتسعين', 'ninety_seven_days', 'siebenundneunzig_tage', /* R23R148 ثمانية/ثماني/ثمان وتسعين/وتسعون يوما, ثمانية وتسعين, ninety eight days, achtundneunzig Tage undefined (سبعة وتسعين يوما held) */ 'ثمانية_وتسعين_يوما', 'ثمانية_وتسعون_يوما', 'ثماني_وتسعين_يوما', 'ثماني_وتسعون_يوما', 'ثمان_وتسعين_يوما', 'ثمان_وتسعون_يوما', 'ثمانية_وتسعين', 'ninety_eight_days', 'achtundneunzig_tage', /* R23R149 تسعة/تسع وتسعين/وتسعون يوما, تسعة وتسعين, ninety nine days, neunundneunzig Tage undefined (ثمانية وتسعين يوما held) */ 'تسعة_وتسعين_يوما', 'تسعة_وتسعون_يوما', 'تسع_وتسعين_يوما', 'تسع_وتسعون_يوما', 'تسعة_وتسعين', /* R23R150 مائة/مئة يوما, مائة يوم, مائة, one hundred days, hundert Tage undefined (تسعة وتسعين يوما held) */ 'مائة_يوما', 'مائة_يوماً', 'مئة_يوما', 'مئة_يوماً', 'مائة_يوم', 'مائة', 'one_hundred_days', 'hundert_tage', /* R23R151 مائة/مئة وواحد يوما, مائة وواحد يوم, مائة وواحد, one hundred one days, hunderteins Tage undefined (مائة يوما held) */ 'مائة_وواحد_يوما', 'مائة_وواحد_يوماً', 'مئة_وواحد_يوما', 'مئة_وواحد_يوماً', 'مائة_وواحد_يوم', 'مائة_وواحد', 'one_hundred_one_days', 'hunderteins_tage', /* R23R152 مائة/مئة واثنان يوما, مائة واثنان يوم, مائة واثنان, one hundred two days, hundertzwei Tage undefined (مائة وواحد يوما held) */ 'مائة_واثنان_يوما', 'مائة_واثنان_يوماً', 'مئة_واثنان_يوما', 'مئة_واثنان_يوماً', 'مائة_واثنان_يوم', 'مائة_واثنان', 'one_hundred_two_days', 'hundertzwei_tage', /* R23R154 مائة/مئة وأربعة يوما, مائة وأربعة يوم, مائة وأربعة, one hundred four days, hundertvier Tage undefined (مائة وثلاثة يوما held) */ 'مائة_وأربعة_يوما', 'مائة_وأربعة_يوماً', 'مئة_وأربعة_يوما', 'مئة_وأربعة_يوماً', 'مائة_وأربعة_يوم', 'مائة_وأربعة', 'one_hundred_four_days', 'hundertvier_tage', /* R23R155 مائة/مئة وخمسة يوما, مائة وخمسة يوم, مائة وخمسة, one hundred five days, hundertfünf Tage undefined (مائة وأربعة يوما held) */ 'مائة_وخمسة_يوما', 'مائة_وخمسة_يوماً', 'مئة_وخمسة_يوما', 'مئة_وخمسة_يوماً', 'مائة_وخمسة_يوم', 'مائة_وخمسة', 'one_hundred_five_days', 'hundertfünf_tage', /* R23R156 مائة/مئة وستة يوما, مائة وستة يوم, مائة وستة, one hundred six days, hundertsechs Tage undefined (مائة وخمسة يوما held) */ 'مائة_وستة_يوما', 'مائة_وستة_يوماً', 'مئة_وستة_يوما', 'مئة_وستة_يوماً', 'مائة_وستة_يوم', 'مائة_وستة', 'one_hundred_six_days', 'hundertsechs_tage', /* R23R164 مائة/مئة وأربعة عشر يوما, مائة وأربعة عشر يوم, مائة وأربعة عشر, one hundred fourteen days, hundertvierzehn Tage undefined (مائة وثلاثة عشر يوما held) */ 'مائة_وأربعة_عشر_يوما', 'مائة_وأربعة_عشر_يوماً', 'مئة_وأربعة_عشر_يوما', 'مئة_وأربعة_عشر_يوماً', 'مائة_وأربعة_عشر_يوم', 'مائة_وأربعة_عشر', 'one_hundred_fourteen_days', 'hundertvierzehn_tage', 'hundertundvierzehn_tage', /* R23R163 مائة/مئة وثلاثة عشر يوما, مائة وثلاثة عشر يوم, مائة وثلاثة عشر, one hundred thirteen days, hundertdreizehn Tage undefined (مائة واثنا عشر يوما held) */ 'مائة_وثلاثة_عشر_يوما', 'مائة_وثلاثة_عشر_يوماً', 'مئة_وثلاثة_عشر_يوما', 'مئة_وثلاثة_عشر_يوماً', 'مائة_وثلاثة_عشر_يوم', 'مائة_وثلاثة_عشر', 'one_hundred_thirteen_days', 'hundertdreizehn_tage', 'hundertunddreizehn_tage', /* R23R162 مائة/مئة واثنا عشر يوما, مائة واثنا عشر يوم, مائة واثنا عشر, one hundred twelve days, hundertzwölf Tage undefined (مائة وأحد عشر يوما held) */ 'مائة_واثنا_عشر_يوما', 'مائة_واثنا_عشر_يوماً', 'مئة_واثنا_عشر_يوما', 'مئة_واثنا_عشر_يوماً', 'مائة_واثنا_عشر_يوم', 'مائة_واثنا_عشر', 'one_hundred_twelve_days', 'hundertzwölf_tage', /* R23R161 مائة/مئة وأحد عشر يوما, مائة وأحد عشر يوم, مائة وأحد عشر, one hundred eleven days, hundertelf Tage undefined (مائة وعشرة يوما held) */ 'مائة_وأحد_عشر_يوما', 'مائة_وأحد_عشر_يوماً', 'مئة_وأحد_عشر_يوما', 'مئة_وأحد_عشر_يوماً', 'مائة_وأحد_عشر_يوم', 'مائة_وأحد_عشر', 'one_hundred_eleven_days', 'hundertelf_tage', /* R23R160 مائة/مئة وعشرة يوما, مائة وعشرة يوم, مائة وعشرة, one hundred ten days, hundertzehn Tage undefined (مائة وتسعة يوما held) */ 'مائة_وعشرة_يوما', 'مائة_وعشرة_يوماً', 'مئة_وعشرة_يوما', 'مئة_وعشرة_يوماً', 'مائة_وعشرة_يوم', 'مائة_وعشرة', 'one_hundred_ten_days', 'hundertzehn_tage', /* R23R159 مائة/مئة وتسعة يوما, مائة وتسعة يوم, مائة وتسعة, one hundred nine days, hundertneun Tage undefined (مائة وثمانية يوما held) */ 'مائة_وتسعة_يوما', 'مائة_وتسعة_يوماً', 'مئة_وتسعة_يوما', 'مئة_وتسعة_يوماً', 'مائة_وتسعة_يوم', 'مائة_وتسعة', 'one_hundred_nine_days', 'hundertneun_tage', /* R23R158 مائة/مئة وثمانية يوما, مائة وثمانية يوم, مائة وثمانية, one hundred eight days, hundertacht Tage undefined (مائة وسبعة يوما held) */ 'مائة_وثمانية_يوما', 'مائة_وثمانية_يوماً', 'مئة_وثمانية_يوما', 'مئة_وثمانية_يوماً', 'مائة_وثمانية_يوم', 'مائة_وثمانية', 'one_hundred_eight_days', 'hundertacht_tage', /* R23R157 مائة/مئة وسبعة يوما, مائة وسبعة يوم, مائة وسبعة, one hundred seven days, hundertsieben Tage undefined (مائة وستة يوما held) */ 'مائة_وسبعة_يوما', 'مائة_وسبعة_يوماً', 'مئة_وسبعة_يوما', 'مئة_وسبعة_يوماً', 'مائة_وسبعة_يوم', 'مائة_وسبعة', 'one_hundred_seven_days', 'hundertsieben_tage', /* R23R153 مائة/مئة وثلاثة يوما, مائة وثلاثة يوم, مائة وثلاثة, one hundred three days, hundertdrei Tage undefined (مائة واثنان يوما held) */ 'مائة_وثلاثة_يوما', 'مائة_وثلاثة_يوماً', 'مئة_وثلاثة_يوما', 'مئة_وثلاثة_يوماً', 'مائة_وثلاثة_يوم', 'مائة_وثلاثة', 'one_hundred_three_days', 'hundertdrei_tage', 'ninety_nine_days', 'neunundneunzig_tage', /* R23R146 ستة/ست وتسعين/وتسعون يوما, ستة وتسعين, ninety six days, sechsundneunzig Tage undefined (خمسة وتسعين يوما held) */ 'ستة_وتسعين_يوما', 'ستة_وتسعون_يوما', 'ست_وتسعين_يوما', 'ست_وتسعون_يوما', 'ستة_وتسعين', 'ninety_six_days', 'sechsundneunzig_tage', /* R23R145 خمسة/خمس وتسعين/وتسعون يوما, خمسة وتسعين, ninety five days, fünfundneunzig Tage undefined (أربعة وتسعين يوما held) */ 'خمسة_وتسعين_يوما', 'خمسة_وتسعون_يوما', 'خمس_وتسعين_يوما', 'خمس_وتسعون_يوما', 'خمسة_وتسعين', 'ninety_five_days', 'fünfundneunzig_tage', /* R23R144 أربعة/أربع/اربعة وتسعين/وتسعون يوما, أربعة وتسعين, ninety four days, vierundneunzig Tage undefined (ثلاثة وتسعين يوما held) */ 'أربعة_وتسعين_يوما', 'أربعة_وتسعون_يوما', 'أربع_وتسعين_يوما', 'أربع_وتسعون_يوما', 'اربعة_وتسعين_يوما', 'اربعة_وتسعون_يوما', 'أربعة_وتسعين', 'ninety_four_days', 'vierundneunzig_tage', /* R23R143 ثلاثة/ثلاث/تلاتة وتسعين/وتسعون يوما, ثلاثة وتسعين, ninety three days, dreiundneunzig Tage undefined (اثنين وتسعين يوما held) */ 'ثلاثة_وتسعين_يوما', 'ثلاثة_وتسعون_يوما', 'ثلاث_وتسعين_يوما', 'ثلاث_وتسعون_يوما', 'تلاتة_وتسعين_يوما', 'تلاتة_وتسعون_يوما', 'ثلاثة_وتسعين', 'ninety_three_days', 'dreiundneunzig_tage', /* R23R120 سبعين/سبعون يوما, سبعين, seventy days, siebzig Tage undefined (تسعة وستين يوما held) */ 'تسعة_وستين_يوما', 'تسعة_وستون_يوما', 'تسع_وستين_يوما', 'تسع_وستون_يوما', 'تسعه_وستين_يوما', 'تسعه_وستون_يوما', 'تسعة_وستين', 'sixty_nine_days', 'neunundsechzig_tage', /* R23R119 تسعة/تسع/تسعه وستين/وستون يوما, تسعة وستين, sixty nine days, neunundsechzig Tage undefined (ثمانية وستين يوما held) */ 'ثمانية_وخمسون', 'fifty_eight_days', 'achtundfünfzig_tage', // R23R108 ثمانية/تمانية/ثمانيه/تمانيه/ثمان/تمان وخمسون/وخمسين يوما, fifty eight days, achtundfünfzig Tage undefined // R23R107 سبعة/سبعه/سبع وخمسون/وخمسين يوما, fifty seven days, siebenundfünfzig Tage undefined // R23R106 ستة/سته/ست وخمسون/وخمسين يوما, fifty six days, sechsundfünfzig Tage undefined // R23R105 خمسة/خمسه/خمس وخمسون/وخمسين يوما, fifty five days, fünfundfünfzig Tage undefined // R23R104 أربعة/اربعة/أربع/اربع وخمسون/وخمسين يوما, fifty four days, vierundfünfzig Tage undefined // R23R103 ثلاثة/تلاتة/ثلاث/تلات/ثلاثه وخمسون/وخمسين يوما, fifty three days, dreiundfünfzig Tage undefined // R23R102 اتنين/اثنين/اثنان/اثنتان/اثنتين وخمسون/وخمسين يوما, fifty two days, zweiundfünfzig Tage undefined // R23R101 واحد/احد/أحد/واحدة/إحدى وخمسون/وخمسين يوما, fifty one days, einundfünfzig Tage undefined // R23R100 خمسون/خمسين يوما, fifty days, fünfzig Tage undefined // R23R99 تسعة/تسعه/تسع وأربعون/وأربعين/واربعون/واربعين يوما, forty nine days, neunundvierzig Tage undefined // R23R98 ثمانية/تمانية/ثمانيه/تمانيه/ثمن وأربعون/وأربعين/واربعون/واربعين يوما, forty eight days, achtundvierzig Tage undefined // R23R97 سبعة/سبعه/سبع وأربعون/وأربعين/واربعون/واربعين يوما, forty seven days, siebenundvierzig Tage undefined // R23R96 ستة/سته/ست وأربعون/وأربعين/واربعون/واربعين يوما, forty six days, sechsundvierzig Tage undefined // R23R95 خمسة/خمسه وأربعون/وأربعين/واربعون/واربعين يوما, forty five days, fünfundvierzig Tage undefined // R23R94 أربعة/اربعة وأربعون/وأربعين/واربعون/واربعين يوما, forty four days, vierundvierzig Tage undefined // R23R93 تلاتة/ثلاثة وأربعون/وأربعين/واربعون/واربعين يوما, forty three days, dreiundvierzig Tage undefined // R23R92 اتنين/اثنين/اثنان وأربعون/وأربعين/واربعون/واربعين يوما, forty two days, zweiundvierzig Tage undefined // R23R91 واحد وأربعون/وأربعين يوما, forty one days, einundvierzig Tage undefined // R23R90 أربعون/أربعين يوما, forty days, vierzig Tage undefined // R23R89 تسعة وثلاثون/وثلاثين/وتلاتين يوما, thirty nine days, neununddreißig Tage undefined // R23R88 تمانية/ثمانية وثلاثون/وثلاثين/وتلاتين يوما, thirty eight days, achtunddreißig Tage undefined // R23R87 سبعة وثلاثون/وثلاثين/وتلاتين يوما, thirty seven days, siebenunddreißig Tage undefined // R23R86 ستة وثلاثون/وثلاثين/وتلاتين يوما, thirty six days, sechsunddreißig Tage undefined // R23R85 خمسة وثلاثون/وثلاثين/وتلاتين يوما, thirty five days, fünfunddreißig Tage undefined // R23R84 أربعة/اربعة وثلاثون/وثلاثين/وتلاتين يوما, thirty four days, vierunddreißig Tage undefined // R23R83 تلاتة/ثلاثة وثلاثون/وثلاثين/وتلاتين يوما, thirty three days, dreiunddreißig Tage undefined // R23R82 اتنين/اثنين/اثنان وثلاثون/وثلاثين يوما, thirty two days, zweiunddreißig Tage undefined 'full_day', // R23R81 واحد وثلاثون/وثلاثين يوما, thirty one days, einunddreißig Tage undefined // R23R79 ثمانية وعشرون/وعشرين يوما, twenty eight days, achtundzwanzig Tage undefined 'full', // R23R78 ستة/سبعة وعشرون يوما, twenty six/seven days, sechs-/siebenundzwanzig Tage undefined 'full_day', // R23R77 ثلاثة/أربعة/خمسة وعشرون يوما, twenty three/four/five days, drei-/vier-/fünfundzwanzig Tage undefined // R23R76 واحد/اثنان وعشرون يوما, twenty one/two days, ein-/zweiundzwanzig Tage, ثلاثون يوما/thirty days/dreißig Tage, سبعة أشهر/seven months, اثنا عشر أسبوعا/twelve weeks undefined // R23R75 سبعة/ثمانية/تسعة عشر/عشرون يوما, seventeen–twenty days, أحد عشر أسبوعا/eleven weeks, خمسة/ستة أشهر/five/six months undefined // R23R74 تسعة/عشرة أسابيع, nine/ten weeks, ستة عشر يوما, sixteen days, أربعة أشهر, four months undefined // R23R73 ثمانية أسابيع/eight weeks/خمسة عشر يوما/fifteen days/ثلاثة أشهر/three months undefined // R23R72 سبعة أسابيع/seven weeks/أربعة عشر يوما/fourteen days/شهران/two months undefined 'full', // R23R71 ستة أسابيع/six weeks/ثلاثة عشر يوما/thirteen days/ein Monat undefined // R23R70 أحد عشر يوما/خمسة أسابيع/eleven days/fünf Wochen undefined // R23R69 ثمانية أيام/أربعة أسابيع/eight days undefined // R23R68 أربعة أيام/ثلاثة أسابيع/four days undefined // R23R67 يوم واحد/يومين/أسبوعين/شهر كامل/two days/weeks/zwei Tage undefined; R23R66 يوم/einen Tag/أسبوع كامل/شهر/one month undefined
            'whole_day', 'يوم_كامل', 'كامل', 'ganzer_tag', 'اليوم_كله', 'طوال_اليوم', 'ganztägig', 'ganztags', 'اليوم_الدراسي_كامل', 'den_ganzen_tag', 'ganztägige', 'اليوم_بالكامل', 'ganztägig_abwesend', 'حصص_اليوم', 'كل_الحصص', 'alle_stunden', 'يوم_دراسي_كامل', 'ganzer_schultag', 'كل_اليوم', 'den_ganzen_schultag', 'الدوام_كامل', 'كامل_الدوام', 'voller_tag', 'يوم_العمل_كامل', 'الدوام_بالكامل', 'ganzer_arbeitstag', 'voller_arbeitstag', 'طول_الدوام', 'طول_اليوم', 'all_day', 'full_school_day', 'entire_day', 'whole_school_day', 'complete_day', 'full_working_day', 'school_day', 'entire_school_day', 'whole_working_day', 'full_day_at_school', 'يوم_مدرسي_كامل', 'اليوم_المدرسي_كله', 'voller_schultag', 'kompletter_tag', 'complete_school_day', 'دوام_كامل', 'اليوم_كله_في_المدرسة', 'من_أول_اليوم_لآخره', 'all_school_day', 'the_whole_school_day', 'يوم_كامل_في_المدرسة', 'absent_all_day', 'غائب_اليوم_كله', 'اليوم_بأكمله', 'كامل_اليوم', 'full_day_absent', 'غايب_طول_اليوم', 'من_الصبح_لآخر_اليوم', 'غايب_اليوم_كله', 'all_day_absent', 'whole_day_absent', 'absent_the_whole_day', 'ganzen_tag_abwesend', 'von_morgens_bis_abends', 'من_بداية_اليوم_لنهايته', 'كاملا_اليوم'].includes(scope)) return 'full_day' as const; // R23R59 غايب اليوم كله/all day absent undefined; R23R58 اليوم بأكمله/full day absent undefined; // R23R57 اليوم كله في المدرسة/all school day undefined; R23R56 entire school day/يوم مدرسي كامل undefined; R23R55 full school day/entire day undefined; R23R54 all day undefined; R23R41 طول اليوم undefined // R23R40 يوم العمل كامل/ganzer Arbeitstag undefined // R23R39 الدوام كامل/voller Tag undefined // R23R38 يوم دراسي كامل undefined // R23R37 حصص اليوم/كل الحصص undefined; R23R36 اليوم بالكامل undefined; R23R35; R23R34 اليوم كله/ganztägig undefined; R23R33 ganzer Tag
            if (['نصف_اليوم', 'teilweise', 'أول_حصتين', 'first_lesson', 'نصف_يوم', 'نص_يوم', 'partial_day', 'einzelne_stunden', 'teil_des_tages', 'ساعة_واحدة', 'single_period', 'eine_unterrichtsstunde', // R23R64 ساعة واحدة/single period undefined; R23R63 نص يوم/partial day undefined; R23R62 نصف اليوم/teilweise undefined
               'half_day', 'halber_tag', 'غياب_جزئي', 'partial_absence', 'حصص_معينة', 'some_lessons', 'einige_stunden', 'جزء_من_اليوم', 'part_of_the_day', // R23R61 أول حصتين/first lesson undefined; R23R60 نصف يوم/half day/غياب جزئي
              'lesson_based', 'lesson', 'period', 'حصة', 'حصة_واحدة', 'حصص', 'حصتين', 'stunde', 'stunden', 'فترة_واحدة', 'einzelstunde', 'بعض_الحصص', 'فترتين', 'einzelne_stunde', 'حصة_واحدة_فقط', 'nur_eine_stunde', 'أول_حصة', 'آخر_حصة', 'ثاني_حصة', 'ثالث_حصة', 'الحصة_الأولى', 'الحصة_الأخيرة', 'erste_stunde', 'letzte_stunde', 'حصتين_فقط', 'ثلاث_حصص', 'eine_stunde', 'zwei_stunden', 'أربع_حصص', 'خمس_حصص', 'drei_stunden', 'vier_stunden', 'ست_حصص', 'fünf_stunden', 'سبع_حصص', 'ثماني_حصص', 'sechs_stunden', 'sieben_stunden', 'acht_stunden', 'تسع_حصص', 'عشر_حصص', 'neun_stunden', 'zehn_stunden', 'إحدى_عشرة_حصة', 'اثنتا_عشرة_حصة', 'elf_stunden', 'zwölf_stunden', '11_حصة', '12_حصة', 'ثلاث_عشرة_حصة', 'أربع_عشرة_حصة', 'dreizehn_stunden', 'vierzehn_stunden', '13_حصة', '14_حصة', 'خمس_عشرة_حصة', 'ست_عشرة_حصة', 'سبع_عشرة_حصة', 'fünfzehn_stunden', 'sechzehn_stunden', 'siebzehn_stunden', '15_حصة', '16_حصة', 'ثماني_عشرة_حصة', 'تسع_عشرة_حصة', 'عشرون_حصة', 'achtzehn_stunden', 'neunzehn_stunden', 'zwanzig_stunden', '17_حصة', '18_حصة', '20_حصة', 'إحدى_وعشرون_حصة', 'ثلاث_وعشرون_حصة', 'einundzwanzig_stunden', 'zweiundzwanzig_stunden', '19_حصة', '21_حصة', '22_حصة', 'one_lesson', 'two_lessons', 'اثنتان_وعشرون_حصة', 'أربع_وعشرون_حصة', 'dreiundzwanzig_stunden', 'vierundzwanzig_stunden', '23_حصة', '24_حصة', 'three_lessons', 'four_lessons', 'خمس_وعشرون_حصة', 'fünfundzwanzig_stunden', '25_حصة', 'five_lessons', 'ستة_وعشرون_حصة', 'sechsundzwanzig_stunden', 'twenty_six_lessons', '26_حصة', 'سبعة_وعشرون_حصة', 'siebenundzwanzig_stunden', 'twenty_seven_lessons', 'ثمانية_وعشرون_حصة', 'achtundzwanzig_stunden', 'تسعة_وعشرون_حصة', 'neunundzwanzig_stunden', 'ثلاثون_حصة', 'dreißig_stunden', 'thirty_lessons', '30_حصة', 'فترة', 'periods', 'خمس_فترات', 'حصة_واحدة_بس', 'nur_eine_einzige_stunde', 'single_lesson', 'a_single_lesson', 'one_period', 'double_period', 'double_lesson', 'doppelstunde'] /* R23R54 double lesson/Doppelstunde scope undefined; R23R53 double period scope undefined; R23R52 periods/فترات scope undefined; R23R50 26-30 lesson scope undefined; R23R49 23-25 */.includes(scope)) return 'lesson_based' as const; // R23R46 خمس عشرة حصة/fünfzehn Stunden undefined // R23R45 ثلاث عشرة حصة/dreizehn Stunden undefined // R23R44 إحدى عشرة حصة/elf Stunden undefined // R23R43 تسع حصص/neun Stunden undefined // R23R42 سبع حصص/sechs Stunden undefined // R23R41 ست حصص/fünf Stunden undefined // R23R40 أربع حصص/drei Stunden undefined // R23R39 ثلاث حصص/eine Stunde undefined // R23R38 الحصة الأولى undefined // R23R37 أول/آخر حصة undefined; R23R36 حصة واحدة فقط undefined; R23R35; R23R34 فترة واحدة/einzelstunde undefined; R23R25, R23R33 حصتين/stunde undefined
            // R23R51: 31-40 حصة structural count forms read
            // undefined (full-day) — same shape rule as hod.
            if (/^\d+_(?:حصة|حصص|lessons?|stunden|periods?|فترات|فترة)$/.test(scope)
              || /^(?:one|two|three|four|five|six|seven|eight|nine|ten)_periods$/.test(scope)
              || /^(?:واحدة|اثنتان|ثلاث|أربع|خمس|ست|سبع|ثماني|تسع|عشر)_فترات$/.test(scope)
              || /^(?:six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:_(?:one|two|three|four|five|six|seven|eight|nine))?_lessons$/.test(scope)
              || /^[a-zäöüß]*(?:und)?(?:zwanzig|dreißig|vierzig|fünfzig|sechzig|siebzig|achtzig|neunzig)_stunden$/.test(scope)
              || /^(?:.+_)?(?:و?ثلاثون|و?أربعون|و?خمسون|و?ستون|و?سبعون|و?ثمانون|و?تسعون)_حصة$/.test(scope))
              return 'lesson_based';
            return undefined;
          })(),
          // R23R38b: إجازة بدون راتب read unexcused via the بدون
          // substring; annual/special/parental leave + حج/عمرة/
          // زواج/Urlaub lost the excused mark.
          absenceStatus: typeof a.absenceStatus === 'string'
            && ([
              () => [
              'كشف طبي', 'عنده كشف', 'كشف عند الدكتور', 'تحاليل', 'أشعة', 'رنين', 'جبس', 'كسر', 'إصابة',
              'تسمم', 'حساسية', 'ربو', 'سخونية', 'حمى', 'برد', 'إنفلونزا', 'كورونا', 'صداع', 'مغص', 'إسهال',
              'قيء', 'ترجيع', 'دوخة', 'إغماء', 'جراحة', 'مستشفى', 'طوارئ', 'زفاف', 'خطوبة', 'سفر',
              'ظروف خاصة',
            ].some((part) => a.absenceStatus.includes(part)),
              () => /fieber|erkältung|grippe|kopfschmerzen|reise|\bill\b|fever|\bflu\b|headache|wedding|travel/i.test(a.absenceStatus),
              () => [
              'إجازة عيد', 'وجع بطن', 'ألم أسنان', 'ضرس', 'التواء', 'ولادة', 'جلسة محكمة', 'امتحان',
            ].some((part) => a.absenceStatus.includes(part)),
              () => /zahnschmerzen|bauchschmerzen|rückenschmerzen|gericht|toothache|stomachache|backache|\bcourt\b/i.test(a.absenceStatus),
              () => [
              'حرارة', 'كحة', 'انفلونزا', 'صداع نصفي',
            ].some((part) => a.absenceStatus.includes(part)),
              () => /\bcold\b|\bmigraine\b/i.test(a.absenceStatus),
              () => [
              'زكام', 'رشح', 'عطس', 'وجع', 'ألم',
            ].some((part) => a.absenceStatus.includes(part)),
              () => /\bcough\b|sore throat|runny nose|vomiting|diarrhea|dizziness|husten/i.test(a.absenceStatus),
              () => [
              'سعال', 'احتقان', 'التهاب', 'غثيان', 'إرهاق', 'تعب شديد', 'جيوب أنفية', 'التهاب معدة',
            ].some((part) => a.absenceStatus.includes(part)),
              () => /nausea|exhaustion|fatigue|halsschmerzen|ohrenschmerzen|übelkeit|müdigkeit|\bpain\b|schwindel|erbrechen|durchfall|schmerzen|angina|bronchitis|sinusitis|gastritis|arthritis|otitis|conjunctivitis|stomach ache|kopfweh|migräne/i.test(a.absenceStatus),
              // R23R71 stomach ache/Kopfweh/Migräne lost excused || a.absenceStatus.includes('جيوب أنفية') || a.absenceStatus.includes('التهاب معدة') // R23R69 angina/bronchitis/sinusitis/gastritis/arthritis/جيوب أنفية/التهاب معدة lost excused // R23R68 pain/schwindel/erbrechen/durchfall/schmerzen lost excused // R23R67 سعال/احتقان/التهاب/غثيان/إرهاق/nausea/fatigue lost excused // R23R66 زكام/رشح/عطس/وجع/ألم/cough/sore throat lost excused; R23R65 حرارة/كحة/انفلونزا/cold/migraine lost excused; R23R64 وجع بطن/ألم أسنان/ولادة/toothache lost excused; R23R63 سخونية/حمى/صداع/طوارئ/زفاف/سفر lost excused; R23R62 كشف/تحاليل/كسر lost excused
              () => a.absenceStatus.includes('إجازة امتحانات'),
              () => /feiertag|prüfungsurlaub/i.test(a.absenceStatus),
              () => [
              'إجازة حج', 'إجازة عمرة', 'إجازة زواج', 'إجازة وفاة', 'إجازة بدون مرتب', 'مرافقة مريض',
              'إجازة مرافقة', 'حضور مؤتمر', 'دورة تدريبية', 'اجتماع خارجي',
            ].some((part) => a.absenceStatus.includes(part)),
              () => /konferenz|schulung|auswärtiger\s+termin|mutterschutz|elternzeit|sonderurlaub/i.test(a.absenceStatus),
              () => [
              'إجازة اضطرارية', 'إجازة وضع', 'إجازة رضاعة', 'مأمورية', 'تدريب', 'امتحانات', 'جنازة',
              'عملية جراحية',
            ].some((part) => a.absenceStatus.includes(part)),
              () => /krankschreibung|arbeitsunfähigkeit|dienstlich\s+abwesend|fortbildung|begräbnis|operation/i.test(a.absenceStatus),
              () => a.absenceStatus.includes('إجازة بدون راتب'),
              () => a.absenceStatus.includes('إجازة اعتيادية'), () => a.absenceStatus.includes('إجازة سنوية'),
              () => /(?:^|\s)حج(?:\s|$)/.test(a.absenceStatus), () => a.absenceStatus.includes('عمرة'),
              () => a.absenceStatus.includes('زواج'),
              () => /urlaub|elternzeit|hochzeit/i.test(a.absenceStatus),
              () => [
              'في جنازة', 'حضور جنازة', 'حادث طريق', 'عزاء قريب',
            ].some((part) => a.absenceStatus.includes(part)),
              () => /\baccident\b|\bunfall\b|road accident/i.test(a.absenceStatus),
              () => a.absenceStatus.trim() === 'عملية', () => a.absenceStatus.includes('في عملية'),
              () => /^(illness|hospital|krankenhausaufenthalt)$/i.test(a.absenceStatus.trim()),
            ].some((check) => check())) // R23R61 عملية/illness/hospital lost excused; R23R60 في جنازة/accident/unfall
            ? 'excused'
            : (typeof a.absenceStatus === 'string'
            && ['excused', 'unexcused', 'justified', 'unjustified'].includes(a.absenceStatus.trim().toLowerCase())
            ? (a.absenceStatus.trim().toLowerCase() === 'justified' ? 'excused'
              : a.absenceStatus.trim().toLowerCase() === 'unjustified' ? 'unexcused'
              : a.absenceStatus.trim().toLowerCase()) // R23R24 justified
            // R23R25: بعذر/بدون عذر (the display spellings) spread
            // as undefined — an unexcused absence showed excused.
            // R23R31: unentschuldigt / ohne Entschuldigung showed
            // excused; مصرح/بإذن lost their explicit excused mark.
            : (typeof a.absenceStatus === 'string'
                && (a.absenceStatus.includes('بدون') || a.absenceStatus.includes('غير')
                  || /unentschuldigt|unerlaubt|ohne\s+(?:entschuldigung|grund|erlaubnis)|keine\s+entschuldigung/i.test(a.absenceStatus)) // R23R36 unerlaubtes Fehlen showed excused; R23R34 ohne Grund/keine Entschuldigung showed excused
              ? 'unexcused'
              : (typeof a.absenceStatus === 'string'
                  && ([
                    'مبرر', 'بعذر', 'معذور', 'عذر مقبول', 'عذر طبي', 'إجازة مرضية', 'إجازة رسمية',
                    'مهمة رسمية', 'إجازة عارضة',
                    // R23R36 official/casual leave lost excused; R23R35 عذر طبي/إجازة مرضية; R23R34 معذور/عذر مقبول lost excused mark
                    'مصرح', 'بإذن', 'تعبان', 'عيان', 'عنده عزاء', 'عنده ظرف', 'عنده امتحان', 'عنده عملية',
                    'حادث',
                  ].some((part) => a.absenceStatus.includes(part))
                  || /familienangelegenheit|todesfall/i.test(a.absenceStatus)
                  || [
                    'جنازة', 'ظرف طارئ', 'حالة طارئة', 'ظرف قهري', 'المستشفى',
                  ].some((part) => a.absenceStatus.includes(part))
                  || /beerdigung|notfall|krankenhaus/i.test(a.absenceStatus)
                  // R23R47 جنازة/المستشفى lost the excused mark // R23R46 حادث lost the excused mark // R23R45 عنده عملية/Todesfall lost the excused mark // R23R44 عنده امتحان lost the excused mark // R23R43 عنده ظرف/Familienangelegenheit lost the excused mark // R23R42 تعبان/عيان lost the excused mark
                  || [
                    'شهادة مرضية', 'ظروف عائلية', 'وفاة قريب', 'إجازة أمومة', 'وفاة', 'ظروف صحية', 'مرض',
                    'إذن', 'طفل مريض', 'ابنها مريض', 'ظرف عائلي',
                  ].some((part) => a.absenceStatus.includes(part))
                  || /sick\s+child|bereavement\s+leave/i.test(a.absenceStatus)
                  // R23R51 sick child/طفل مريض/bereavement leave/ظرف عائلي lost excused // R23R38 maternity/bereavement/health/permission lost excused
                  || /entschuldigt|mit\s+entschuldigung|krankgemeldet|dienstlich\s+verhindert|ärztliches\s+attest|trauerfall|mutterschutz|krank|krankheit|mit\s+erlaubnis|sick\s+leave|bereavement|funeral\s+leave|familiennotfall|trauerurlaub|compassionate\s+leave|family\s+emergency|medical\s+leave|hospital\s+leave|parental\s+leave|maternity\s+leave|paternity\s+leave|childcare\s+leave/i.test(a.absenceStatus)
                  || [
                    'إجازة حداد', 'ظرف عائلي طارئ', 'إجازة طبية', 'إجازة مستشفى', 'إجازة أبوة', 'ابنه عيان',
                    'إجازة جنازة', 'إجازة رعاية طفل', 'أمر عائلي', 'شأن عائلي', 'موعد طبي', 'موعد أسنان',
                    'موعد عند الدكتور', 'بنته مريضة', 'ابنه مريض',
                  ].some((part) => a.absenceStatus.includes(part))
                  || /childcare\s+emergency|family\s+matter|medical\s+appointment|doctor\s+appointment|dental\s+appointment|arzttermin/i.test(a.absenceStatus)
                  || a.absenceStatus.includes('إجازة طارئة')
                  || /emergency\s+leave|valid\s+excuse|krankgeschrieben|sick\s+note|doctor\s+note|medical\s+certificate|funeral|force\s+majeure|höhere\s+gewalt|family\s+death/i.test(a.absenceStatus)
                  || a.absenceStatus.includes('شهادة طبية')
                  || a.absenceStatus.includes('تقرير طبي')
                  || a.absenceStatus.includes('عزاء')) // R23R54 sick note/شهادة طبية/force majeure lost excused // R23R53 emergency leave/إجازة طارئة lost excused // R23R52 childcare emergency/موعد طبي/Arzttermin lost excused // R23R50 parental/maternity leave lost excused // R23R49 حداد/medical leave lost excused // R23R48 عنده عزاء/sick leave/Familiennotfall lost excused; // R23R38 krank/Mutterschutz lost excused // R23R37 medical-cert/family/bereavement lost excused; R23R36 dienstlich verhindert; R23R35 krankgemeldet; R23R34
                    || (typeof a.absenceStatus === 'string'
                      && (/شهادة وفاة|death in family|مرض الأم|مرض الأب|hospital visit|زيارة مستشفى|court summons|استدعاء محكمة|gerichtstermin|grandmother died|وفاة العم|وفاة الخال|وفاة العمة|وفاة الخالة|uncle died|aunt died|مرض الزوجة|مرض الزوج|wife sick|husband sick|surgery|حادث سيارة|car accident|autounfall|إجازة حداد عائلي/i.test(a.absenceStatus)
                        || a.absenceStatus.trim().toLowerCase() === 'emergency' || /grandfather died|father died|mother died|وفاة زوجته|وفاة زوجها|son sick|daughter sick|ابنه في المستشفى|بنته في المستشفى|dental surgery|eye surgery|عملية في العين|broken arm|كسر في الذراع|fracture|إصابة عمل|work injury|arbeitsunfall|traffic accident|حادث مرور|verkehrsunfall|police summons|استدعاء شرطة|military summons|استدعاء جيش|جدته توفيت|عمه توفي|خالته توفيت|cousin died|ابن عمه توفي|حادث عربية|car crash|surgery scheduled|موعد عملية|hospital appointment|موعد مستشفى|محكمة|court hearing|جلسة محكمة|امتحان جامعة|university exam|والده توفي|والدته توفيت|أبوه مات|أمه ماتت|جده توفي|Vater verstorben|Mutter verstorben|دخل المستشفى|in hospital|im Krankenhaus|sick|Notfall in der Familie|والده مات|والدته ماتت|أبوه توفي|أمه توفيت|جده مات|جدته ماتت|أخوه توفي|أخته توفيت|زوجته توفيت|زوجها توفي|ابنه توفي|بنته توفيت|his father died|her mother died|vater gestorben|mutter gestorben|großvater gestorben|großmutter gestorben|دخلت المستشفى|بالمستشفى|hospitalized|hospitalised|admitted to hospital|ins krankenhaus|erkrankt|notfall zu hause|في عزاء/i.test(a.absenceStatus))) // R23R59 والده مات/hospitalized lost excused; R23R58 والده توفي/in hospital/sick lost excused; // R23R57 جدته توفيت/محكمة lost excused; R23R56 grandfather died/استدعاء شرطة lost excused; R23R55 شهادة وفاة/death in family/emergency lost excused
                ? 'excused' : undefined))),
          stageManagerId: refField(a.stageManagerId),
          notifiedAt: strField(a.notifiedAt),
          reason: typeof a.reason === 'string' ? a.reason : '',
          notes: strField(a.notes),
          stageName: strField(a.stageName),
          lessonClass: strField(a.lessonClass),
          // Arabic-digit period ('٣') is a legacy spelling, like visits.
          periodNumber: clampIntField(
            typeof a.periodNumber === 'string'
              ? Number(normalizeDigits(a.periodNumber.trim())) : a.periodNumber, 1, 16),
          delayMinutes: clampIntField(a.delayMinutes, 0, 1440),
          lostMinutes: clampIntField(a.lostMinutes, 0, 1440),
          scheduledArrivalTime: hhMmField(a.scheduledArrivalTime),
          actualArrivalTime: hhMmField(a.actualArrivalTime),
          scheduledLeaveTime: hhMmField(a.scheduledLeaveTime),
          actualLeaveTime: hhMmField(a.actualLeaveTime),
          // R23R16: top-level replacementTeacherId spread raw — an
          // object id poisoned the substitute-conflict maps.
          replacementTeacherId: refField(a.replacementTeacherId),
          replacementTeacherName: strField(a.replacementTeacherName),
          stageSecretaryName: strField(a.stageSecretaryName),
          notifiedSecretary: optBoolField(a.notifiedSecretary), // R23R14
          replacementAssignments: Array.isArray(a.replacementAssignments)
            ? a.replacementAssignments.filter((r: any) => isPlainRecord(r)).map((r: any) => ({
                ...r,
                periodNumber: clampIntField(r.periodNumber, 0, 16) ?? 0,
                className: strField(r.className) || '',
                replacementTeacherId: refField(r.replacementTeacherId),
                replacementTeacherName: strField(r.replacementTeacherName)
              }))
            : undefined
        });
      }
    });
  }

  // R23R3: nested supervision shapes were passed raw — a schedule day
  // holding a string/object (not an array) crashed getSchoolSettings'
  // .map on every supervision screen, presence/period values of the
  // wrong type broke timing math, and germanStudents rows without a
  // string gradeClass crashed HodStudents' toUpperCase filters.
  const sanitizePeriodRecords = (v: unknown): any[] =>
    (Array.isArray(v) ? v : [])
      .filter((r) => isPlainRecord(r))
      .map((r) => ({
        ...r,
        id: refField(r.id), // R23R30 numeric id
        source: strField(r.source),
        periodNumber: clampIntField(r.periodNumber, 0, 16) ?? 0, // R23R13
        subjectName: strField(r.subjectName),
        className: strField(r.className),
        notes: strField(r.notes),
        isCustomTime: optBoolField(r.isCustomTime), // R23R15 'true' dropped
        startTime: hhMmField(r.startTime), // R23R13 legacy '7:5'/'2:30 PM'
        endTime: hhMmField(r.endTime),
        teacherId: refField(r.teacherId),
        teacherName: strField(r.teacherName),
        dayKey: strField(r.dayKey),
        room: strField(r.room),
        sessionType: strField(r.sessionType)
      }));
  const sanitizeDaySchedule = (v: unknown): Record<string, any[]> | undefined => {
    if (!isPlainRecord(v)) return undefined;
    const out: Record<string, any[]> = {};
    // R23R15 Arabic-digit day keys; R23R17 legacy Sunday=7.
    const entries = Object.entries(v)
      .sort(([a], [b]) => Number(dayMapKey(b) === '7') - Number(dayMapKey(a) === '7'));
    for (const [day, records] of entries) {
      const key = canonicalDayKey(day);
      if (key) out[key] = sanitizePeriodRecords(records);
    }
    return out;
  };
  const presence = isPlainRecord(raw.presence)
    ? Object.fromEntries(Object.entries(raw.presence)
        .filter(([day]) => canonicalDayKey(day))
        .sort(([a], [b]) => Number(dayMapKey(b) === '7') - Number(dayMapKey(a) === '7'))
        .map(([day, p]: [string, any]) => [canonicalDayKey(day), {
          active: boolField(isPlainRecord(p) ? p.active : undefined, false),
          arrivalTime: hhMmField(isPlainRecord(p) ? p.arrivalTime : undefined) || '07:30',
          departureTime: hhMmField(isPlainRecord(p) ? p.departureTime : undefined) || '14:30'
        }]))
    : undefined;
  const periodSettings = isPlainRecord(raw.periodSettings) ? {
    periodsCount: Math.max(1, Math.min(16,
      Math.round(finiteField(raw.periodSettings.periodsCount) ?? 7))),
    firstPeriodStart: hhMmField(raw.periodSettings.firstPeriodStart) || '08:00',
    defaultDuration: Math.max(5, Math.min(240,
      Math.round(finiteField(raw.periodSettings.defaultDuration) ?? 45))),
    customDurations: isPlainRecord(raw.periodSettings.customDurations)
      ? Object.fromEntries(Object.entries(raw.periodSettings.customDurations)
          .filter(([k, v]) => /^\d+$/.test(dayMapKey(k)) && finiteField(v) !== undefined)
          .map(([k, v]) => [dayMapKey(k), Math.max(5, Math.min(240, Math.round(finiteField(v)!)))]))
      : {}
  } : undefined;
  const teacherSchedules = isPlainRecord(raw.teacherSchedules)
    ? Object.fromEntries(Object.entries(raw.teacherSchedules)
        .map(([teacherId, days]) => [teacherId, sanitizeDaySchedule(days)])
        .filter(([, days]) => days !== undefined))
    : undefined;
  const customTimedSessions = Array.isArray(raw.customTimedSessions)
    ? raw.customTimedSessions
        .filter((s: any) => isPlainRecord(s))
        .map((s: any, idx: number) => ({
          ...s,
          id: refField(s.id) || `cts_imp_${idx}`,
          teacherId: refField(s.teacherId) || '',
          teacherName: strField(s.teacherName),
          dayKey: dayKeyField(s.dayKey), // R23R13 numeric dayKey kept as number
          subjectName: strField(s.subjectName) || '',
          className: strField(s.className) || '',
          startTime: hhMmField(s.startTime) || '08:00',
          endTime: hhMmField(s.endTime) || '08:45',
          room: strField(s.room),
          notes: strField(s.notes),
          sessionType: strField(s.sessionType)
        }))
    : undefined;
  const germanStudents = Array.isArray(raw.germanStudents)
    ? raw.germanStudents
        .filter((s: any) => isPlainRecord(s))
        .map((s: any, idx: number) => ({
          ...s,
          id: refField(s.id) || `hod_imp_${idx}`,
          nameAr: strField(s.nameAr) || strField(s.name) || '',
          nameEn: strField(s.nameEn) || '',
          gradeClass: strField(s.gradeClass) || strField(s.className) || '',
          // R23R6: name/className/grade/status/gpa/createdAt spread raw.
          name: strField(s.name) || strField(s.nameAr) || '',
          className: strField(s.className) || strField(s.gradeClass) || '',
          grade: strField(s.grade),
          status: normalizeArchivedState(s).archived ? 'archived'
            : (typeof s.status === 'string' && s.status.trim() ? s.status.trim() : 'active'),
          archived: normalizeArchivedState(s).archived,
          gpa: finiteField(s.gpa),
          createdAt: strField(s.createdAt),
          updatedAt: parseUpdatedAt(s.updatedAt),
          deleted: normalizeArchivedState(s).deleted,
          gender: hodGenderField(s.gender), // R23R13 girl/female/أنثى -> Boy
          secondLanguage: 'German',
          busLine: strField(s.busLine) || ''
        }))
    : undefined;
  const termVisitPlannerSettings = isPlainRecord(raw.termVisitPlannerSettings) ? {
    ...raw.termVisitPlannerSettings,
    // R23R13: planner term/start/end spread raw (Arabic term never
    // matched filters, impossible dates broke the planner range) and
    // numeric workingDays were dropped entirely.
    term: normalizeTermValue(raw.termVisitPlannerSettings.term),
    startDate: isoDateField(raw.termVisitPlannerSettings.startDate),
    endDate: isoDateField(raw.termVisitPlannerSettings.endDate),
    workingDays: Array.isArray(raw.termVisitPlannerSettings.workingDays)
      ? [...new Set(raw.termVisitPlannerSettings.workingDays
          .map((d: unknown) => canonicalDayKey(
            typeof d === 'number' && Number.isInteger(d) ? String(d)
              : (typeof d === 'string' ? d : '')))
          .filter((d: string) => d))]
      : [],
    visitsPerTeacherPerClass: Math.max(1, Math.min(20,
      Math.round(finiteField(raw.termVisitPlannerSettings.visitsPerTeacherPerClass) ?? 1))),
    hodTeacherId: strField(raw.termVisitPlannerSettings.hodTeacherId),
    // R23R6: planner rows were plain-record-filtered only — object
    // teacherName/gradeClass/status crashed the planner render/print
    // and string counts poisoned coverage math. Type every field.
    plannedVisits: Array.isArray(raw.termVisitPlannerSettings.plannedVisits)
      ? raw.termVisitPlannerSettings.plannedVisits
          .filter((v: any) => isPlainRecord(v))
          .map((v: any, idx: number) => ({
            ...v,
            id: refField(v.id) || `pv_imp_${idx}`,
            term: normalizeTermValue(v.term),
            teacherId: refField(v.teacherId) || '',
            teacherName: strField(v.teacherName) || '',
            gradeClass: strField(v.gradeClass) || '',
            grade: strField(v.grade),
            sectionClass: strField(v.sectionClass),
            date: isoDateField(v.date) || formatLocalDate(), // R23R13
            dayKey: dayKeyField(v.dayKey),
            weekdayNameAr: strField(v.weekdayNameAr),
            weekdayNameEn: strField(v.weekdayNameEn),
            periodNumber: clampIntField(v.periodNumber, 0, 16) ?? 0,
            startTime: hhMmField(v.startTime),
            endTime: hhMmField(v.endTime),
            // R23R15: 'COMPLETED' reset to planned, 'true' lost.
            // R23R22: US 'canceled' resurrected a cancelled visit
            // as planned; done/postponed reset the same way.
            status: enumField(v.status,
              ['completed', 'planned', 'rescheduled', 'cancelled', 'unscheduled'] as const, 'planned',
              { canceled: 'cancelled', done: 'completed', finished: 'completed', visited: 'completed', missed: 'cancelled', skipped: 'cancelled', postponed: 'rescheduled', 'ملغي': 'cancelled', 'تم': 'completed', 'تمت_الزيارة': 'completed', 'لم_تتم': 'cancelled', 'مؤجلة': 'rescheduled', 'ملغية': 'cancelled', 'منجزة': 'completed', 'مجدولة': 'planned', 'غير_مجدولة': 'unscheduled', scheduled: 'planned', 'تمت': 'completed', 'ألغيت': 'cancelled', 'أجلت': 'rescheduled', 'زيارة_ملغية': 'cancelled', 'أعيد_جدولتها': 'rescheduled', 'تم_التنفيذ': 'completed', 'نفذت': 'completed', 'تأجلت': 'rescheduled', 'geplant': 'planned', 'abgeschlossen': 'completed', 'ausgefallen': 'cancelled', 'verschoben': 'rescheduled', 'abgesagt': 'cancelled', 'تمت_زيارتها': 'completed', 'أجلت_الزيارة': 'rescheduled' }), // R23R31 abgesagt visit resurrected as planned; // R23R25, // R23R24, // R23R23 visited/missed visit resurrected as planned
            isManualOverride: optBoolField(v.isManualOverride),
            actualVisitRecordId: refField(v.actualVisitRecordId),
            rescheduledFromDate: strField(v.rescheduledFromDate),
            rescheduledFromPeriod: finiteField(v.rescheduledFromPeriod),
            notes: strField(v.notes),
            conflictReason: strField(v.conflictReason),
            subjectName: strField(v.subjectName),
            updatedAt: parseUpdatedAt(v.updatedAt),
            deleted: deletedRecordFlag(v)
          }))
      : undefined,
    requirements: Array.isArray(raw.termVisitPlannerSettings.requirements)
      ? raw.termVisitPlannerSettings.requirements
          .filter((r: any) => isPlainRecord(r))
          .map((r: any, idx: number) => ({
            ...r,
            id: refField(r.id) || `req_imp_${idx}`,
            teacherId: refField(r.teacherId) || '',
            teacherName: strField(r.teacherName) || '',
            gradeClass: strField(r.gradeClass) || '',
            requiredVisitsCount: Math.max(0, Math.round(finiteField(r.requiredVisitsCount) ?? 0)),
            completedVisitsCount: Math.max(0, Math.round(finiteField(r.completedVisitsCount) ?? 0)),
            plannedVisitsCount: Math.max(0, Math.round(finiteField(r.plannedVisitsCount) ?? 0)),
            isSatisfied: boolField(r.isSatisfied, false), // R23R15 'true' lost
            availableSlotCount: Math.max(0, Math.round(finiteField(r.availableSlotCount) ?? 0)),
            conflictReason: strField(r.conflictReason)
          }))
      : undefined,
    lastGeneratedAt: strField(raw.termVisitPlannerSettings.lastGeneratedAt)
  } : undefined;

  return {
    ...raw,
    schoolName: typeof raw.schoolName === 'string' ? raw.schoolName : undefined,
    departmentName: typeof raw.departmentName === 'string' ? raw.departmentName : undefined,
    academicYear: typeof raw.academicYear === 'string' ? raw.academicYear : undefined,
    currentTerm: normalizeTermValue(raw.currentTerm), // R20-data11
    hodName: typeof raw.hodName === 'string' ? raw.hodName : undefined,
    // R23R6: any-scheme/unbounded logo URL survived restore (img src
    // + print HTML); same scheme/size rule as avatars.
    schoolLogoUrl: safeAvatarUrl(raw.schoolLogoUrl),
    presence,
    periodSettings,
    schedule: sanitizeDaySchedule(raw.schedule),
    stageManagers,
    stageSecretaries,
    visitRecords,
    bookletObservations,
    weeklyPlanStatuses,
    stageReports,
    stageFollowUps,
    teachers,
    teacherSchedules,
    complaints,
    actionPlans,
    parentComplaints,
    staffAttendanceRecords,
    customTimedSessions,
    germanStudents,
    termVisitPlannerSettings
  };
}

export function analyzeBackupPayload(
  rawParsed: any,
  currentAppState: {
    students: Student[];
    groups: Group[];
    lessons: Lesson[];
    payments: PaymentRecord[];
    notifications: NotificationItem[];
    profile: TeacherProfile;
  }
): RestoreAnalysisResult {
  try {
    if (!rawParsed || typeof rawParsed !== 'object') {
      return {
        isValid: false,
        isEncrypted: false,
        version: '1.0.0',
        timestamp: new Date().toISOString(),
        backupType: 'Partial',
        categories: [],
        counts: { students: 0, groups: 0, lessons: 0, attendance: 0, homework: 0, exams: 0, payments: 0, notifications: 0, settingsIncluded: false },
        impact: { addStudents: 0, updateStudents: 0, addGroups: 0, updateGroups: 0, addLessons: 0, updateLessons: 0, addPayments: 0, updatePayments: 0, duplicateEntries: 0, conflicts: 0 },
        errorMessage: 'Invalid or unreadable backup structure.'
      };
    }

    // Team25: everything the analysis hands the UI (version,
    // timestamp, backupType, categories, counts) is file-claimed
    // and was rendered verbatim — an object version/category or a
    // string categories field crashed the restore screen, and
    // 1e999 counts poisoned the impact numbers. Sanitize here.
    const knownCategoryIds = new Set(ALL_BACKUP_CATEGORIES.map(c => c.id));
    const sanitizeClaimedCategories = (raw: unknown): BackupCategory[] =>
      Array.isArray(raw)
        ? [...new Set(raw.filter((c): c is BackupCategory =>
            typeof c === 'string' && knownCategoryIds.has(c as BackupCategory)))]
        : [];
    const safeVersion = typeof rawParsed.version === 'string' && rawParsed.version.trim()
      ? rawParsed.version.trim().slice(0, 32)
      : (typeof rawParsed.version === 'number' && Number.isFinite(rawParsed.version)
          ? String(rawParsed.version) : '2.0.0');
    const safeTimestamp = typeof rawParsed.timestamp === 'string' &&
        Number.isFinite(Date.parse(rawParsed.timestamp))
      ? rawParsed.timestamp
      : new Date().toISOString();
    const safeCount = (v: unknown): number =>
      typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;

    if (rawParsed.encrypted && !rawParsed.data) {
      // An encrypted wrapper without a usable ciphertext string is
      // corrupt — it used to fall through to validation as an
      // empty-but-valid backup.
      if (typeof rawParsed.encryptedData !== 'string' || !rawParsed.encryptedData) {
        return {
          isValid: false,
          isEncrypted: true,
          version: safeVersion,
          timestamp: safeTimestamp,
          backupType: 'Partial',
          categories: [],
          counts: { students: 0, groups: 0, lessons: 0, attendance: 0, homework: 0, exams: 0, payments: 0, notifications: 0, settingsIncluded: false },
          impact: { addStudents: 0, updateStudents: 0, addGroups: 0, updateGroups: 0, addLessons: 0, updateLessons: 0, addPayments: 0, updatePayments: 0, duplicateEntries: 0, conflicts: 0 },
          errorMessage: 'Invalid backup file structure: encrypted data is missing or corrupted.'
        };
      }
      // Future-format encrypted backups are refused before the
      // password prompt, not after a successful decrypt.
      const encMajor = /^\s*v?(\d+)(?:\.|$)/i.exec(safeVersion);
      if (!encMajor || parseInt(encMajor[1], 10) > 2) {
        return {
          isValid: false,
          isEncrypted: true,
          version: safeVersion,
          timestamp: safeTimestamp,
          backupType: 'Partial',
          categories: [],
          counts: { students: 0, groups: 0, lessons: 0, attendance: 0, homework: 0, exams: 0, payments: 0, notifications: 0, settingsIncluded: false },
          impact: { addStudents: 0, updateStudents: 0, addGroups: 0, updateGroups: 0, addLessons: 0, updateLessons: 0, addPayments: 0, updatePayments: 0, duplicateEntries: 0, conflicts: 0 },
          errorMessage: `Unsupported backup version (v${safeVersion}). Please update the app to restore this backup.`
        };
      }
      const claimedCategories = sanitizeClaimedCategories(rawParsed.categories);
      return {
        isValid: true,
        isEncrypted: true,
        version: safeVersion,
        timestamp: safeTimestamp,
        backupType: rawParsed.backupType === 'Partial' ? 'Partial' : 'Full',
        categories: claimedCategories.length > 0
          ? claimedCategories
          : ALL_BACKUP_CATEGORIES.map(c => c.id),
        counts: {
          students: safeCount(rawParsed.counts?.students),
          groups: safeCount(rawParsed.counts?.groups),
          lessons: safeCount(rawParsed.counts?.lessons),
          attendance: safeCount(rawParsed.counts?.attendance),
          homework: safeCount(rawParsed.counts?.homework),
          exams: safeCount(rawParsed.counts?.exams),
          payments: safeCount(rawParsed.counts?.payments),
          notifications: safeCount(rawParsed.counts?.notifications),
          settingsIncluded: true
        },
        impact: { addStudents: 0, updateStudents: 0, addGroups: 0, updateGroups: 0, addLessons: 0, updateLessons: 0, addPayments: 0, updatePayments: 0, duplicateEntries: 0, conflicts: 0 },
        payload: rawParsed
      };
    }

    // Run schema validation and sanitization
    const validation = validateAndSanitizeBackupPayload(rawParsed);
    if (!validation.isValid) {
      return {
        isValid: false,
        isEncrypted: false,
        version: validation.version || '1.0.0',
        timestamp: new Date().toISOString(),
        backupType: 'Partial',
        categories: [],
        counts: { students: 0, groups: 0, lessons: 0, attendance: 0, homework: 0, exams: 0, payments: 0, notifications: 0, settingsIncluded: false },
        impact: { addStudents: 0, updateStudents: 0, addGroups: 0, updateGroups: 0, addLessons: 0, updateLessons: 0, addPayments: 0, updatePayments: 0, duplicateEntries: 0, conflicts: 0 },
        errorMessage: validation.errorMessage || 'Invalid backup structure.'
      };
    }

    // Standard or legacy backup
    const data = validation.data;
    const students: Student[] = data.students || [];
    const groups: Group[] = data.groups || [];
    const lessons: Lesson[] = data.lessons || [];
    const payments: PaymentRecord[] = data.payments || [];
    const notifications: NotificationItem[] = data.notifications || [];
    const schoolSettings = data.schoolSettings || data.profile?.schoolSettings;

    // Analyze impact
    const existingStudentIds = new Set(currentAppState.students.map(s => s.id));
    const existingStudentKeys = new Set(currentAppState.students.map(s => `${(s.name || '').trim().toLowerCase()}_${s.parentPhone || ''}`));
    let addStudents = 0;
    let updateStudents = 0;

    students.forEach(s => {
      const key = `${(s.name || '').trim().toLowerCase()}_${s.parentPhone || ''}`;
      if (existingStudentIds.has(s.id) || existingStudentKeys.has(key)) {
        updateStudents++;
      } else {
        addStudents++;
      }
    });

    const existingGroupIds = new Set(currentAppState.groups.map(g => g.id));
    const existingGroupNames = new Set(currentAppState.groups.map(g => (g.name || '').trim().toLowerCase()));
    let addGroups = 0;
    let updateGroups = 0;

    groups.forEach(g => {
      if (existingGroupIds.has(g.id) || existingGroupNames.has((g.name || '').trim().toLowerCase())) {
        updateGroups++;
      } else {
        addGroups++;
      }
    });

    const existingLessonIds = new Set(currentAppState.lessons.map(l => l.id));
    let addLessons = 0;
    let updateLessons = 0;

    lessons.forEach(l => {
      if (existingLessonIds.has(l.id)) {
        updateLessons++;
      } else {
        addLessons++;
      }
    });

    const existingPaymentIds = new Set(currentAppState.payments.map(p => p.id));
    let addPayments = 0;
    let updatePayments = 0;

    payments.forEach(p => {
      if (existingPaymentIds.has(p.id)) {
        updatePayments++;
      } else {
        addPayments++;
      }
    });

    const attendanceCount = lessons.filter(l => l.report?.attendanceStatus || l.report?.studentAttendance).length;
    const homeworkCount = lessons.filter(l => l.report?.homeworkStatus || l.report?.homeworkTitle).length;
    const examCount = lessons.filter(l => l.report?.quizScore !== undefined || l.report?.examScore !== undefined || l.report?.arabicExamScore).length;

    // Detect available categories (Team25: claimed list sanitized
    // to known ids, deduped — see above).
    const categories: BackupCategory[] = sanitizeClaimedCategories(rawParsed.categories);
    if (categories.length === 0) {
      if (students.length > 0) categories.push('students');
      if (groups.length > 0) categories.push('groups');
      if (lessons.length > 0) categories.push('schedule');
      if (payments.length > 0) categories.push('financial');
      if (notifications.length > 0) categories.push('notifications');
      if (attendanceCount > 0) categories.push('attendance');
      if (homeworkCount > 0) categories.push('homework');
      if (examCount > 0) categories.push('exams');
      if (schoolSettings && (
        (schoolSettings.stageManagers && schoolSettings.stageManagers.length > 0) ||
        (schoolSettings.visitRecords && schoolSettings.visitRecords.length > 0) ||
        (schoolSettings.weeklyPlanStatuses && schoolSettings.weeklyPlanStatuses.length > 0) ||
        (schoolSettings.stageReports && schoolSettings.stageReports.length > 0) ||
        (schoolSettings.stageFollowUps && schoolSettings.stageFollowUps.length > 0) ||
        (schoolSettings.complaints && schoolSettings.complaints.length > 0) ||
        (schoolSettings.actionPlans && schoolSettings.actionPlans.length > 0) ||
        (schoolSettings.teachers && schoolSettings.teachers.length > 0) ||
        schoolSettings.schoolName || schoolSettings.hodName
      )) {
        categories.push('school_hod');
      }
      if (data.certificates && data.certificates.length > 0) {
        categories.push('certificates');
      }
      if (data.schoolNotes && data.schoolNotes.length > 0) {
        categories.push('school_notes');
      }
      if (data.lernstudioSets && data.lernstudioSets.length > 0) {
        categories.push('lernstudio');
      }
      if (data.profile) {
        categories.push('settings', 'availability', 'templates', 'meeting_links');
      }
      // Team25: presence, not non-emptiness — a theme-only or
      // empty-section partial backup derived ZERO categories and
      // the restore button silently did nothing.
      // R23R5: derive presence categories from the section table
      // itself — the hand-kept list missed financeTransactions-only,
      // hodVisits-only, notificationSettings-only, pickerNames-only
      // (and ~15 more) partial backups, which derived ZERO
      // categories: nothing was pre-selected and the restore button
      // silently did nothing.
      for (const section of BACKUP_SECTION_CATEGORY) {
        if (hasBackupSection(rawParsed, section.key) && !categories.includes(section.category)) {
          categories.push(section.category);
        }
      }
    }

    return {
      isValid: true,
      isEncrypted: false,
      version: safeVersion,
      timestamp: safeTimestamp,
      backupType: rawParsed.backupType === 'Full' || rawParsed.backupType === 'Partial'
        ? rawParsed.backupType
        : (categories.length >= 10 ? 'Full' : 'Partial'),
      categories,
      counts: {
        students: students.length,
        groups: groups.length,
        lessons: lessons.length,
        attendance: attendanceCount,
        homework: homeworkCount,
        exams: examCount,
        payments: payments.length,
        notifications: notifications.length,
        lernstudioSets: data.lernstudioSets ? data.lernstudioSets.length : 0,
        settingsIncluded: !!data.profile
      },
      impact: {
        addStudents,
        updateStudents,
        addGroups,
        updateGroups,
        addLessons,
        updateLessons,
        addPayments,
        updatePayments,
        duplicateEntries: updateStudents + updateGroups + updateLessons + updatePayments,
        conflicts: 0
      },
      payload: rawParsed
    };
  } catch (err: any) {
    return {
      isValid: false,
      isEncrypted: false,
      version: '1.0.0',
      timestamp: new Date().toISOString(),
      backupType: 'Partial',
      categories: [],
      counts: { students: 0, groups: 0, lessons: 0, attendance: 0, homework: 0, exams: 0, payments: 0, notifications: 0, settingsIncluded: false },
      impact: { addStudents: 0, updateStudents: 0, addGroups: 0, updateGroups: 0, addLessons: 0, updateLessons: 0, addPayments: 0, updatePayments: 0, duplicateEntries: 0, conflicts: 0 },
      errorMessage: err.message || 'Failed to parse backup JSON.'
    };
  }
}

/**
 * OLD-P1-12p: replace-mode tombstone sweep for collections with no
 * tombstone type — payments and the five finance collections.
 *
 * There is no 'payment' / finance entry in the PurgedRecordTombstone
 * type union, and both validateAndSanitizeBackupPayload and
 * mergePurgedTombstones coerce an unknown tombstone type to 'student' —
 * so a type-filtered sweep (SmartBackupCenter's sweepPurgedFromReplace)
 * can never match a payment or finance record. But merge mode honours
 * them anyway: mergeEntities keys its purge map by tombstone *id*
 * (mergeEngine.ts), so any tombstone carrying a payment/finance
 * record's id sweeps it, whatever its type field says — and the cascade
 * check has no payment/finance branch, so the id match is the whole
 * mechanism. This helper mirrors exactly that: sweep by id against
 * every merged tombstone, type-agnostic. Used by SmartBackupCenter's
 * 'replace' restore for payments + finance collections, so a stale
 * backup can no longer resurrect a permanently deleted payment or
 * finance record. Returns a copy; never mutates `incoming`.
 */
export function sweepPurgedIdsFromReplace<T extends { id: string }>(
  incoming: T[] | undefined,
  purgedRecords: PurgedRecordTombstone[] | undefined | null
): T[] {
  if (!incoming) return [];
  if (!Array.isArray(purgedRecords) || purgedRecords.length === 0) return [...incoming];
  // R21-sync: restoredAt beats the tombstone here too — replace-mode
  // restore used to sweep a record the teacher had explicitly
  // restored after its purge (the Judy loop through the backup path).
  const purgedTimeById = new Map<string, number>();
  for (const p of purgedRecords) {
    // R23R11: numeric-id tombstones (legacy finance/payment rows)
    // were skipped, so replace restore resurrected the purged record.
    const rawId = typeof p?.id === 'string' ? p.id.trim()
      : (typeof p?.id === 'number' && Number.isFinite(p.id) ? String(p.id) : '');
    if (!p || !rawId) continue;
    const id = rawId;
    const t = Math.max(parseTimestampMs(p.purgedAt), parseTimestampMs(p.updatedAt), 1);
    purgedTimeById.set(id, Math.max(purgedTimeById.get(id) || 0, t));
  }
  if (purgedTimeById.size === 0) return [...incoming];
  return incoming.filter((it) => {
    if (!it || !it.id) return false;
    const t = purgedTimeById.get(String(it.id).trim());
    return t === undefined || isExplicitlyRestoredAfterPurge(it, t);
  });
}

// N9-S3: volatile metadata that must NOT make a built-in set look edited
// on its own (a plain re-save bumps updatedAt/version without changing
// content, and sync stamps travel with the record).
const LERNSTUDIO_SET_VOLATILE_KEYS = new Set([
  'updatedAt',
  'createdAt',
  'originRevision',
  'originDeviceId',
  'updatedByDeviceId',
  'createdByTeacherName',
  'createdByUid',
  'lastModifiedBy',
  'version',
  '_fieldUpdatedAt',
  '_baseSnapshot',
  'hlc'
]);

function omitVolatileSetKeys(value: any): any {
  if (Array.isArray(value)) return value.map(omitVolatileSetKeys);
  if (!value || typeof value !== 'object') return value;
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(value)) {
    if (LERNSTUDIO_SET_VOLATILE_KEYS.has(k)) continue;
    out[k] = omitVolatileSetKeys(v);
  }
  return out;
}

/**
 * N9-S3: true when a set with a built-in id still matches its pristine
 * default content-for-content (ignoring volatile metadata). A teacher edit
 * to a built-in set — fixed typo, reworded item — returns false, so the
 * restore merge keeps it as an override instead of reverting to default.
 * Exported for tests.
 */
export function isLernstudioSetPristine(set: any): boolean {
  if (!set || typeof set.id !== 'string') return false;
  const pristine = DEFAULT_LERNSTUDIO_SETS.find((d) => d.id === set.id);
  if (!pristine) return false;
  return (
    stableStringify(omitVolatileSetKeys(normalizeLernstudioSet(set))) ===
    stableStringify(omitVolatileSetKeys(normalizeLernstudioSet(pristine)))
  );
}

/**
 * Production backup import merge boundary.
 * Validates and sanitizes a raw backup payload (JSON string or parsed object),
 * merges it with an existing local workspace without wiping unrelated local active records,
 * enforces all local and imported PurgedRecordTombstones (including cascade rules),
 * and preserves built-in DEFAULT_LERNSTUDIO_SETS.
 */
export function mergeBackupPayloadIntoWorkspace(
  localWorkspace: WorkspaceMutableState,
  rawBackupInput: string | any
): {
  isValid: boolean;
  errorMessage?: string;
  mergedWorkspace: WorkspaceMutableState;
  workspace: WorkspaceMutableState;
} {
  try {
    // R23R20: BOM-prefixed backup text failed JSON.parse here too.
    const parsed = typeof rawBackupInput === 'string'
      ? JSON.parse(rawBackupInput.replace(/^\uFEFF/, '')) : rawBackupInput;
    const validation = validateAndSanitizeBackupPayload(parsed);
    if (!validation.isValid) {
      return {
        isValid: false,
        errorMessage: validation.errorMessage || 'Invalid backup file.',
        mergedWorkspace: localWorkspace,
        workspace: localWorkspace
      };
    }

    const data = validation.data;
    const nextWorkspace: WorkspaceMutableState = { ...localWorkspace };

    // 1. Merge recentlyDeleted first so both local and backup tombstones are active
    const mergedRec = mergeRecentlyDeleted(
      localWorkspace.recentlyDeleted,
      hasBackupSection(parsed, 'recentlyDeleted') ? data.recentlyDeleted : undefined
    );
    nextWorkspace.recentlyDeleted = mergedRec;
    const activePurged = mergedRec.purgedRecords || [];

    // 2. Merge core and extended collections while preserving existing local active records
    if (hasBackupSection(parsed, 'groups') && Array.isArray(data.groups)) {
      nextWorkspace.groups = mergeEntities(localWorkspace.groups || [], data.groups, {
        entityTypeName: 'group',
        purgedRecords: activePurged
      }).merged;
    }

    if (hasBackupSection(parsed, 'students') && Array.isArray(data.students)) {
      nextWorkspace.students = mergeEntities(localWorkspace.students || [], data.students, {
        entityTypeName: 'student',
        purgedRecords: activePurged
      }).merged;
    }

    if (hasBackupSection(parsed, 'lessons') && Array.isArray(data.lessons)) {
      nextWorkspace.lessons = mergeEntities(localWorkspace.lessons || [], data.lessons, {
        entityTypeName: 'lesson',
        purgedRecords: activePurged
      }).merged;
    }

    if (hasBackupSection(parsed, 'payments') && Array.isArray(data.payments)) {
      nextWorkspace.payments = mergeEntities(localWorkspace.payments || [], data.payments, {
        entityTypeName: 'payment',
        purgedRecords: activePurged
      }).merged;
    }

    const otherCollections = [
      'notifications',
      'certificates',
      'todos',
      'hodStudents',
      'hodComplaints',
      'hodActionPlans',
      'hodVisits',
      'schoolNotes',
      'financeAccounts',
      'financeCategories',
      'financeTransactions',
      'financeRecurring',
      'financeInstallments',
      'financeNotifications',
      'homeworkAssignments',
      'homeworkSubmissions',
      'grainGroupLearningRecords',
      'groupWeeklySessions',
      'zoomMeetingRecords',
      'zoomMeetingHistory',
      'grainRecordingMatches'
    ];

    for (const colKey of otherCollections) {
      if (hasBackupSection(parsed, colKey) && Array.isArray((data as any)[colKey])) {
        nextWorkspace[colKey] = mergeEntities((localWorkspace as any)[colKey] || [], (data as any)[colKey], {
          entityTypeName: colKey,
          purgedRecords: activePurged
        }).merged;
      }
    }

    if (hasBackupSection(parsed, 'lernstudioSets') && Array.isArray(data.lernstudioSets)) {
      const defaultIds = new Set(DEFAULT_LERNSTUDIO_SETS.map((d) => d.id));
      const isDefaultId = (s: any) => Boolean(s && s.id && defaultIds.has(s.id));
      // N9-S2: restore reproduces the backup — normalize shape only, never
      // strip media here (no stripHeavyGrammarMediaForSync). The old code
      // mapped BOTH local and incoming sets through the sync strip, so a
      // restore permanently deleted data-URL images/audio from the teacher's
      // own live sets, including sets the backup never contained.
      const incomingCustomOnly = (data.lernstudioSets as any[])
        .filter((s: any) => s && s.id && !isDefaultId(s))
        .map((s: any) => normalizeLernstudioSet(s));
      const localCustomOnly = ((localWorkspace.lernstudioSets as any[]) || [])
        .filter((s: any) => s && s.id && !isDefaultId(s))
        .map((s: any) => normalizeLernstudioSet(s));
      const mergedCustom = mergeEntities(localCustomOnly, incomingCustomOnly, { entityTypeName: 'lernstudioSets', purgedRecords: activePurged }).merged;
      // R20-sync5: keep soft-delete tombstones (deleted:true) — dropping
      // them let deleted custom sets resurrect on a later sync/restore.
      const customActive = mergedCustom
        .filter((s: any) => s)
        .map((s: any) => normalizeLernstudioSet(s));
      // N9-S3: a teacher CAN edit a built-in set in place (LernstudioView
      // shows the edit button for built-ins and saves under the original
      // id). The old code dropped every default-id record and re-appended
      // the pristine defaults, silently reverting those edits on restore.
      // Keep a local/incoming built-in record as an override when its
      // content differs from the pristine default; only untouched built-ins
      // fall back to DEFAULT_LERNSTUDIO_SETS.
      const incomingBuiltins = (data.lernstudioSets as any[])
        .filter(isDefaultId)
        .map((s: any) => normalizeLernstudioSet(s));
      const localBuiltins = ((localWorkspace.lernstudioSets as any[]) || [])
        .filter(isDefaultId)
        .map((s: any) => normalizeLernstudioSet(s));
      const mergedBuiltins = mergeEntities(localBuiltins, incomingBuiltins, { entityTypeName: 'lernstudioSets', purgedRecords: activePurged }).merged;
      const builtinOverrides = mergedBuiltins.filter(
        (s: any) => s && !normalizeArchivedState(s).deleted && !isLernstudioSetPristine(s) // R23R35 raw flag
      );
      const overrideIds = new Set(builtinOverrides.map((s: any) => s.id));
      // R20-data5/sync6: a permanently deleted (purged) or soft-deleted
      // built-in must NOT be re-seeded pristine.
      const purgedSetIds = new Set((activePurged || [])
        .filter((p: any) => p && (p.type === 'lernstudioSet' || p.type === 'lernstudioSets'))
        .map((p: any) => p.id));
      const deletedBuiltinIds = new Set(mergedBuiltins.filter((s: any) => s && normalizeArchivedState(s).deleted).map((s: any) => s.id));
      const pristineDefaults = DEFAULT_LERNSTUDIO_SETS.filter(
        (d) => !overrideIds.has(d.id) && !purgedSetIds.has(d.id) && !deletedBuiltinIds.has(d.id)
      );
      nextWorkspace.lernstudioSets = [...customActive, ...builtinOverrides, ...pristineDefaults];
    }

    if (hasBackupSection(parsed, 'dismissedDashboardLessons') && Array.isArray(data.dismissedDashboardLessons)) {
      nextWorkspace.dismissedDashboardLessons = mergeDismissedDashboardLessons(
        localWorkspace.dismissedDashboardLessons,
        data.dismissedDashboardLessons,
        true
      );
    }

    // 3. Enforce reverse tombstone sweep and cascade cleanup across the merged workspace
    enforcePurgedTombstonesOnWorkspace(nextWorkspace, activePurged);

    return {
      isValid: true,
      mergedWorkspace: nextWorkspace,
      workspace: nextWorkspace
    };
  } catch (err: any) {
    return {
      isValid: false,
      errorMessage: err?.message || 'Failed to merge backup payload.',
      mergedWorkspace: localWorkspace,
      workspace: localWorkspace
    };
  }
}

export interface AtomicBackupCommitEntry<T = any> {
  key: string;
  nextValue: T;
  prevStateValue: T;
  applyState?: (val: T) => void;
  persist?: (val: T) => Promise<void>;
  verify?: (val: T) => Promise<boolean>;
  rollbackPersist?: (prevVal: T, existedInStorage: boolean) => Promise<void>;
  readPreviousPersisted?: () => Promise<{ existed: boolean; value: T }>;
}

export interface AtomicBackupCommitResult {
  committedKeys: string[];
  rolledBackKeys: string[];
}

/**
 * Executes a multi-category backup restore as an atomic stage -> commit -> rollback transaction.
 * Reads pre-restore snapshots first, writes and durably verifies every category in sequence,
 * commits React state setters only after all categories verify cleanly, and rolls back every
 * previously mutated category (both storage and React state) in reverse order if any step fails.
 */
export async function executeAtomicBackupCommit(
  entries: AtomicBackupCommitEntry<any>[],
  options?: {
    storageAdapter?: {
      getItem: <T>(key: string) => Promise<T | null>;
      setItem: <T>(key: string, value: T) => Promise<void>;
      removeItem: (key: string) => Promise<void>;
      verifyDurableReadBack?: (keys: string[]) => Promise<boolean>;
      verifyDurableReadBackValue?: (key: string, expectedValue: any) => Promise<boolean>;
    };
  }
): Promise<AtomicBackupCommitResult> {
  if (!Array.isArray(entries) || entries.length === 0) {
    return { committedKeys: [], rolledBackKeys: [] };
  }
  // Team25: duplicate keys collided in the snapshot map — rollback
  // restored the wrong prior value for one of them.
  const seenCommitKeys = new Set<string>();
  for (const entry of entries) {
    if (!entry || typeof entry.key !== 'string' || !entry.key || seenCommitKeys.has(entry.key)) {
      throw new Error(`Atomic backup commit: duplicate or invalid entry key: ${String(entry?.key)}`);
    }
    seenCommitKeys.add(entry.key);
  }

  const store = options?.storageAdapter || storage;

  // Phase 1 (Stage & Snapshot): Read pre-restore persisted values before ANY write occurs
  const snapshots = new Map<string, { existed: boolean; value: any }>();
  for (const entry of entries) {
    if (entry.readPreviousPersisted) {
      const snap = await entry.readPreviousPersisted();
      snapshots.set(entry.key, snap);
    } else {
      const existingVal = await store.getItem<any>(entry.key);
      snapshots.set(entry.key, {
        existed: existingVal !== null && existingVal !== undefined,
        value: existingVal !== null && existingVal !== undefined ? existingVal : entry.prevStateValue
      });
    }
  }

  // Phase 2 (Ordered Durable Storage Commit + Readback Verification)
  const mutatedEntries: AtomicBackupCommitEntry<any>[] = [];
  try {
    for (const entry of entries) {
      mutatedEntries.push(entry);
      if (entry.persist) {
        await entry.persist(entry.nextValue);
      } else {
        await store.setItem(entry.key, entry.nextValue);
      }

      if (entry.verify) {
        const ok = await entry.verify(entry.nextValue);
        if (!ok) {
          throw new Error(`Durable readback verification failed for key: ${entry.key}`);
        }
      } else if (store.verifyDurableReadBackValue) {
        // R20-fix3 (broad-sync #5): presence-only verification let a
        // stale/diverged durable copy "verify" a restore commit.
        // Compare the actual durable value (marker-aware in the
        // storage service). Entries whose persist() stores a
        // transformed representation must supply their own verify().
        const ok = await store.verifyDurableReadBackValue(entry.key, entry.nextValue);
        if (!ok) {
          throw new Error(`Durable readback verification failed for key: ${entry.key}`);
        }
      } else if (store.verifyDurableReadBack) {
        const ok = await store.verifyDurableReadBack([entry.key]);
        if (!ok) {
          throw new Error(`Durable readback verification failed for key: ${entry.key}`);
        }
      }
    }

    // Phase 3 (State Commit): Apply React/memory setters ONLY after every storage write & readback passes
    for (const entry of entries) {
      if (entry.applyState) {
        entry.applyState(entry.nextValue);
      }
    }

    return {
      committedKeys: entries.map(e => e.key),
      rolledBackKeys: []
    };
  } catch (commitError: any) {
    // Phase 4 (Rollback): Revert every touched entry in reverse order across storage & state
    const rolledBackKeys: string[] = [];
    const rollbackErrors: string[] = [];

    for (let i = mutatedEntries.length - 1; i >= 0; i--) {
      const entry = mutatedEntries[i];
      const snap = snapshots.get(entry.key) || { existed: false, value: entry.prevStateValue };
      try {
        if (entry.rollbackPersist) {
          await entry.rollbackPersist(snap.value, snap.existed);
        } else if (snap.existed) {
          await store.setItem(entry.key, snap.value);
        } else {
          await store.removeItem(entry.key);
        }
        // Team7 (2026-12-22): a rollback write can be silently
        // dropped on the full store that just failed the commit —
        // claiming the key rolled back left half-restored data
        // behind a "nothing changed" message. Verify like the
        // commit phase does; an unverified rollback is a rollback
        // error, never a rolled-back key.
        if (entry.rollbackPersist && entry.verify && snap.existed) {
          // Custom persist stores a transformed shape: its own
          // verify() is the only honest read-back for it.
          const ok = await entry.verify(snap.value);
          if (!ok) throw new Error(`rollback readback verification failed for key: ${entry.key}`);
        } else if (!entry.rollbackPersist && snap.existed && store.verifyDurableReadBackValue) {
          const ok = await store.verifyDurableReadBackValue(entry.key, snap.value);
          if (!ok) throw new Error(`rollback readback verification failed for key: ${entry.key}`);
        } else if (!entry.rollbackPersist && !snap.existed && store.verifyDurableReadBackValue) {
          const stillThere = await store.getItem(entry.key);
          if (stillThere !== null && stillThere !== undefined) {
            throw new Error(`rollback removal verification failed for key: ${entry.key}`);
          }
        }
        rolledBackKeys.push(entry.key);
      } catch (rbErr: any) {
        rollbackErrors.push(`${entry.key}: ${rbErr?.message || 'rollback failed'}`);
      }
      try {
        if (entry.applyState) {
          entry.applyState(entry.prevStateValue);
        }
      } catch {
        // Best-effort state restoration
      }
    }

    const baseMsg = commitError?.message || 'Atomic backup commit failed';
    const err = new Error(
      rollbackErrors.length > 0
        ? `${baseMsg} (rollback errors: ${rollbackErrors.join('; ')})`
        : baseMsg
    );
    (err as any).rolledBackKeys = rolledBackKeys;
    (err as any).cause = commitError;
    throw err;
  }
}



