import React, { useState, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { 
  BarChart2, FileDown, Share2, TrendingUp, AlertCircle, CheckCircle2,
  Clock, Calendar, DollarSign, ArrowUpRight, AlertTriangle, Filter, Check, ChevronDown, ChevronUp
} from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart as RePieChart, Pie, Cell } from 'recharts';
import { Lesson, PaymentRecord } from '../types';
import { calculateOverallAttendance, filterBillableReportLessons, filterBillableReportPayments } from '../utils/lessonUtils';
import { getReportUnpaidContributions, getStudentCyclePricing, isLessonBeforeStudentJoinedGroup } from '../utils/paymentUtils';
import { formatLocalDate, normalizeDateToISO } from '../utils/timeUtils';
import { reconcilePaymentHistoryEntries } from '../services/financeService';

// Review23 round20: variant stored tokens + boolean money on the
// report pay/collected surfaces (rounds 14-19 fixed neighbours).
const TOK35: Record<string, string> = { 'مدفوع': 'paid', 'معلق': 'pending', 'جزئي': 'partial', 'معفي': 'exempted', 'معفى': 'exempted', 'إعفاء': 'exemption', 'مكتملة': 'completed', 'ملغاة': 'cancelled', 'ملغية': 'cancelled', 'مجدولة': 'scheduled', 'جارية': 'in_progress', 'حاضر': 'present', 'غائب': 'absent', 'متأخر': 'late', 'أونلاين': 'online', 'اونلاين': 'online', 'حضوري': 'offline', 'محذوف': 'deleted', 'مؤرشف': 'archived', canceled: 'cancelled' };
const normTok20 = (v: unknown): string => { const t = String(v ?? '').trim().toLowerCase(); return TOK35[t] || t; }; // R35 Arabic/synonym tokens
// R23R23: grouped/Arabic-digit money read NaN (collected 0, due lost);
// boolean stays NaN so callers read it as no money.
const money20 = (v: unknown): number => {
  if (typeof v === 'boolean' || v === null || v === undefined) return NaN;
  if (typeof v === 'string') {
    const t = v.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
      .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/,/g, '').trim();
    return t ? Number(t) : NaN;
  }
  return Number(v);
};
// R23R23: deleted/archived/exempted flag spellings on report surfaces.
const boolish20 = (v: unknown): boolean => v === true || v === 1
  || (typeof v === 'string' && ['true', 'yes', 'on', 'y', '1', 'نعم'].includes(v.trim().toLowerCase()));
const stamp20 = (v: unknown): boolean => (typeof v === 'number' && Number.isFinite(v) && v > 0)
  || (typeof v === 'string' && v.trim() !== '' && !['0', 'false', 'null', 'no', 'لا'].includes(v.trim().toLowerCase()));
// R32: archivedAt/Arabic-status tombstones billed/collected here.
const isDeleted20 = (x: any): boolean => !!x && (boolish20(x.deleted) || boolish20(x.isDeleted)
  || stamp20(x.deletedAt) || stamp20(x.archivedAt)
  || ['deleted', 'archived', 'محذوف', 'مؤرشف'].includes(normTok20(x.status))
  || boolish20(x.archived) || boolish20(x.isArchived));
const isArchived20 = (x: any): boolean => !!x
  && (['archived', 'مؤرشف'].includes(normTok20(x.status)) || boolish20(x.archived) || boolish20(x.isArchived) || stamp20(x.archivedAt));

/**
 * Review 2026-12-16 P2: who the Reports 'سداد' button may actually bill
 * for a group lesson. Absent students, students who had not joined the
 * group yet on the lesson date, exempted entries and entries already
 * paid in full are NEVER billed; a partial entry is topped up to the
 * full share (`amount` is the lesson total — updateLessonPaymentStatus
 * swaps the partial share already inside the record, so only the
 * remainder is new money). `remaining` is that new money.
 */
export function resolveReportGroupPayTargets(
  lesson: Lesson,
  groupStudents: Array<{ id: string; groupId?: string; [key: string]: any }>,
  duePerStudent: number,
  group?: { [key: string]: any } | null,
  todayStr: string = formatLocalDate()
): Array<{ studentId: string; amount: number; remaining: number }> {
  const targets: Array<{ studentId: string; amount: number; remaining: number }> = [];
  // Review 2026-12-16 (13th) P7: a cancelled lesson bills nobody.
  // Team12: a deleted or exempted lesson billed its group; an
  // unparseable date bypassed the future guard and billed too.
  if (!lesson || isDeleted20(lesson) || normTok20(lesson.status) === 'cancelled') return targets; // R23R23
  if (boolish20((lesson as any).isExempted) || normTok20(lesson.paymentStatus) === 'exempted' || normTok20(lesson.report?.paymentStatus) === 'exempted') return targets; // R23R23 isExempted:'false' billed nobody
  // Review17 #1: a future lesson has not been taught — it bills
  // nobody today (advance money goes through the prepaid path, never
  // a one-tap 'paid' that books income for a lesson not yet held).
  const lessonIso = normalizeDateToISO(lesson.date || '');
  if (!lessonIso || lessonIso > todayStr) return targets;
  const seenStudentIds = new Set<string>();
  for (const st of groupStudents || []) {
    if (!st || isDeleted20(st) || isArchived20(st)) continue; // R23R23 variants
    // Round20: a duplicated student row was billed twice.
    const stId35 = String(st.id ?? '').trim(); // R35 padded dup billed twice
    if (stId35) { if (seenStudentIds.has(stId35)) continue; seenStudentIds.add(stId35); }
    // Review18 #17: old reports may carry the absence only in the
    // GENERAL attendance state, with no per-student map — the settle
    // button billed the absent group. Same precedence as the portal
    // billing predicate: the per-student entry wins, the general
    // state is the fallback.
    const attMap35: any = lesson.report?.studentAttendance || {};
    const attendance = (attMap35[st.id] ?? attMap35[stId35]
      ?? Object.entries(attMap35).find(([k]) => k.trim() === stId35)?.[1])
      || lesson.report?.attendanceStatus; // R35 padded attendance key
    if (normTok20(attendance) === 'absent') continue;
    if (isLessonBeforeStudentJoinedGroup(lesson, st as any, lesson.groupId || st.groupId)) continue;
    const payMap35: any = { ...((lesson.report?.studentPayments as any) || {}), ...((lesson.studentPayments as any) || {}) };
    const entry: any = payMap35[st.id] ?? payMap35[stId35]
      ?? Object.entries(payMap35).find(([k]) => k.trim() === stId35)?.[1]; // R35 padded payment key re-billed paid
    const entryStatus = normTok20(entry?.paymentStatus || entry?.status);
    if (entryStatus === 'exempted' || normTok20(entry?.paymentType) === 'exemption' || boolish20(entry?.isExempted)) continue; // R23R23
    // Team12: a 'paid' entry is settled even when its recorded
    // amountPaid is below the current price (discount/agreed sum) —
    // the remainder math re-billed the difference.
    if (entryStatus === 'paid') continue;
    // Review17 #2: THIS student's own price, not the group's. The
    // recorded per-student share wins; otherwise the canonical cycle
    // pricing (custom-bundle override beats the group price, exactly
    // as Finance dues and the lesson modal compute it); the lesson's
    // group amount is only the fallback when no price is recorded.
    const entryDue = money20(entry?.amountDue) || 0;
    const ownPrice = entryDue > 0
      ? entryDue
      : (getStudentCyclePricing(st as any, group as any).pricePerSession || 0);
    const dueFallback = money20(duePerStudent);
    const studentDue = ownPrice > 0 ? ownPrice : (Number.isFinite(dueFallback) ? dueFallback : 0);
    const alreadyPaid = entryStatus === 'partial'
      ? Math.max(0, money20(entry?.amountPaid ?? entry?.amount ?? 0) || 0)
      : 0;
    const remaining = Math.round((studentDue - alreadyPaid) * 100) / 100;
    if (remaining <= 0) continue;
    targets.push({ studentId: st.id, amount: studentDue, remaining });
  }
  return targets;
}
import { Pagination } from './common/Pagination';

// Review23 round21: variant stored tokens / flag spellings / boolean
// money must read as canonical (boolean is not 1 EGP).
const normTok21 = (v: unknown): string => { const t = typeof v === 'string' ? v.trim().toLowerCase() : ''; return TOK35[t] || t; }; // R35 Arabic/synonym tokens
const boolish21 = (v: unknown): boolean => v === true || v === 1
  || (typeof v === 'string' && ['true', 'yes', 'on', 'y', '1', 'نعم'].includes(v.trim().toLowerCase()));
const stamp21 = (v: unknown): boolean => (typeof v === 'number' && Number.isFinite(v) && v > 0)
  || (typeof v === 'string' && v.trim() !== '' && !['0', 'false', 'null', 'no', 'لا'].includes(v.trim().toLowerCase()));
// R32: ONE gone-row reading — raw/boolish .deleted alone hid live
// deleted:'false' rows and let isDeleted/deletedAt/archivedAt/
// Arabic-status tombstones bill, count and export.
const isGone21 = (x: any): boolean => !!x && (boolish21(x.deleted) || boolish21(x.isDeleted)
  || stamp21(x.deletedAt) || stamp21(x.archivedAt)
  || ['deleted', 'archived', 'محذوف', 'مؤرشف'].includes(normTok21(x.status))
  || boolish21(x.archived) || boolish21(x.isArchived));
const isArchived21 = (x: any): boolean => !!x
  && (['archived', 'مؤرشف'].includes(normTok21(x.status)) || boolish21(x.archived) || boolish21(x.isArchived) || stamp21(x.archivedAt));
const isActive21 = (v: unknown): boolean =>
  !(v === false || v === 0
    || (typeof v === 'string' && ['false', 'no', 'off', 'n', '0'].includes(v.trim().toLowerCase())));
const money21 = (v: unknown): number => {
  // R32: Arabic-Indic/grouped/currency money is real; boolean is 0.
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v !== 'string') return 0;
  const t = v.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/٬/g, ',').replace(/٫/g, '.').replace(/[\s\u00a0\u202f]/g, '')
    .replace(/(EGP|LE|جنيه|ج\.?م\.?)/gi, '');
  if (!t) return 0;
  const norm = /^[-+]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t) ? t.replace(/,/g, '')
    : /^[-+]?\d+,\d{1,2}$/.test(t) ? t.replace(',', '.') : t.replace(/,/g, '');
  const n = Number(norm);
  return Number.isFinite(n) ? n : 0;
};


/**
 * Review 13 #65: merge fresh context rows over the loaded history.
 * A row that WAS in the active context set (`seenActiveIds`) and is
 * gone from `fresh` was deleted — drop it. A history-only row (older
 * than the context RAM window, never seen active) is kept.
 */
export function mergeReportRows<T extends { id: string }>(
  prev: T[],
  fresh: T[],
  seenActiveIds: ReadonlySet<string>
): T[] {
  const trimId20 = (v: unknown): string => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());
  const seenActive = new Set(Array.from(seenActiveIds || []).map(trimId20)); // R32 padded ids
  const freshById = new Map<string, T>();
  for (const item of fresh || []) if (item && trimId20(item.id) && !freshById.has(trimId20(item.id))) freshById.set(trimId20(item.id), item);
  // Round20: duplicate rows (sync echo) in prev/fresh duplicated the
  // report row, double-counting its money in weekly totals.
  const merged: T[] = [];
  const mergedIds = new Set<string>();
  for (const item of prev || []) {
    const id = trimId20(item?.id);
    if (!item || !id || mergedIds.has(id)) continue;
    if (!freshById.has(id) && seenActive.has(id)) continue;
    mergedIds.add(id);
    merged.push(freshById.get(id) ?? item);
  }
  for (const item of fresh || []) {
    const id = trimId20(item?.id);
    if (item && id && !mergedIds.has(id)) { mergedIds.add(id); merged.push(item); }
  }
  return merged;
}

/**
 * Review 15 #20: money actually collected on a record — a partial
 * payment counts the moment it is collected, not only when the cycle
 * completes (800 of 1600 used to read as 0 collected). Recorded
 * amountPaid wins even when 0 (fully discounted); only a legacy PAID
 * record with none falls back to its net due. An open record with no
 * amountPaid collected nothing — never invent it. Exempted = 0.
 */
export function reportCollectedAmount(p: PaymentRecord): number {
  if (!p || isDeleted20(p) || normTok20(p.status) === 'exempted' || normTok20((p as any).paymentType) === 'exemption') return 0; // R23R23
  // Review23 round4: Infinity amountPaid/due made weekly revenue Infinity.
  // Round20: boolean money read as 1 EGP collected.
  const finite = (v: unknown) => (Number.isFinite(money20(v)) ? money20(v) : 0);
  if (p.amountPaid !== undefined && p.amountPaid !== null) {
    return Math.max(0, finite(p.amountPaid));
  }
  if (normTok20(p.status) === 'paid') {
    return Math.max(0, finite(p.amountDue) - finite(p.discountAmount));
  }
  return 0;
}

/**
 * Review20 #2 (display side): collected money as dated entries. A
 * partial payment topped up later must land in the weeks the money
 * actually arrived — bucketing the whole amountPaid by the single
 * paidDate backdates the top-up to the first partial. When the record
 * carries a per-collection history (`paymentHistory`, written by the
 * payment paths), each entry buckets by its own date; without one
 * (legacy records) the whole collected amount keeps the old
 * paidDate/dueDate/createdAt bucket — never invent a split. Pure.
 */
export function reportCollectedEntries(
  p: PaymentRecord
): { date: string; amount: number }[] {
  const collected = reportCollectedAmount(p);
  if (collected <= 0) return [];
  const history = (p as PaymentRecord & {
    paymentHistory?: { date?: string; amount?: number }[];
  }).paymentHistory;
  if (Array.isArray(history) && history.length > 0) {
    const entries = history
      .map(h => ({
        date: normalizeDateToISO(String(h?.date || '')) || '', // Review23r3: variant/zoned history date
        amount: Number.isFinite(money20(h?.amount)) ? Math.max(0, money20(h?.amount)) : 0
      }))
      .filter(h => h.amount > 0 && /^\d{4}-\d{2}-\d{2}$/.test(h.date));
    // R20P2-2: reconcile to the collected total — a drifted history
    // must not make weekly revenue exceed total collected.
    if (entries.length > 0) {
      const fallback = normalizeDateToISO(String(p.paidDate || p.dueDate || p.createdAt || '')) || '';
      const reconciled = reconcilePaymentHistoryEntries(entries, collected, fallback);
      if (reconciled.length > 0) return reconciled;
    }
  }
  const d = normalizeDateToISO(String(p.paidDate || p.dueDate || p.createdAt || '')) || '';
  return d ? [{ date: d, amount: collected }] : [];
}

export const ReportsView: React.FC = () => {
  const { lessons: activeLessons, payments: activePayments, getHistoricalLessons, getHistoricalPayments, updateLesson, updateLessonPaymentStatus, profile, openLessonControl, t, _t, groups, students, triggerToast } = useApp();

  const [lessons, setLessons] = useState<Lesson[]>(activeLessons);
  const [payments, setPayments] = useState<PaymentRecord[]>(activePayments);
  const [loadingHistory, setLoadingHistory] = useState(true);

  // #65: ids ever seen in the active context set. A seen id missing
  // from a later fresh set was deleted; history-only ids never enter.
  const seenActiveLessonIdsRef = React.useRef<Set<string>>(new Set(activeLessons.map(l => l.id)));
  const seenActivePaymentIdsRef = React.useRef<Set<string>>(new Set(activePayments.map(p => p.id)));

  const historyLoadedRef = React.useRef(false);
  React.useEffect(() => {
    // N9-L16: load history exactly once. The getters' identities change
    // whenever context lessons/payments change, so an unguarded effect
    // re-read storage — which can land BEFORE the async storage write
    // of the change that triggered it — and overwrite fresh state with
    // stale rows.
    if (historyLoadedRef.current) return;
    historyLoadedRef.current = true;
    let isMounted = true;
    Promise.all([getHistoricalLessons(), getHistoricalPayments()])
      .then(([histLessons, histPayments]) => {
        if (isMounted) {
          if (histLessons && histLessons.length > 0) setLessons(histLessons);
          if (histPayments && histPayments.length > 0) setPayments(histPayments);
        }
      })
      .catch(() => {
        // #65: a rejected load must not freeze on 'loading' forever —
        // fall back to the active context rows already on screen.
      })
      .finally(() => {
        if (isMounted) setLoadingHistory(false);
      });
    return () => { isMounted = false; };
  }, [getHistoricalLessons, getHistoricalPayments]);

  // N9-L16: after the history load, keep the KPIs fresh from context
  // state directly — context updates in the same queued op as the storage
  // write, so it can never lag behind it the way a storage re-read can.
  React.useEffect(() => {
    if (loadingHistory) return;
    setLessons(prev => mergeReportRows(prev, activeLessons, seenActiveLessonIdsRef.current));
    setPayments(prev => mergeReportRows(prev, activePayments, seenActivePaymentIdsRef.current));
    for (const l of activeLessons) seenActiveLessonIdsRef.current.add(l.id);
    for (const p of activePayments) seenActivePaymentIdsRef.current.add(p.id);
  }, [activeLessons, activePayments, loadingHistory]);
  const [showDebugModal, setShowDebugModal] = useState(false);

  const [activeFilter, setActiveFilter] = useState<'all' | 'this_week' | 'paid' | 'unpaid'>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(5); // 5 weeks per page
  const [expandedWeeks, setExpandedWeeks] = useState<Record<string, boolean>>({});

  // Reset pagination when filter changes
  React.useEffect(() => {
    setCurrentPage(1);
  }, [activeFilter]);

  // Helper to format date display (DD.MM.YYYY)
  // Review23 round3: variant stored dates mangled ("21-12-2026" ->
  // "2026.12.21", zoned ISO -> garbage) — normalize first.
  const formatDateDisplay = (dateStr: string) => {
    if (!dateStr) return '';
    const iso = normalizeDateToISO(String(dateStr));
    if (!iso) return dateStr;
    const parts = iso.split('-');
    return `${parts[2]}.${parts[1]}.${parts[0]}`;
  };

  // Helper to compute start of week date (Monday)
  const getWeekStart = (d: Date): Date => {
    const date = new Date(d);
    const day = date.getDay();
    const diff = date.getDate() - day + (day === 0 ? -6 : 1); // adjust when day is sunday
    return new Date(date.setDate(diff));
  };

  const getWeekKey = (dateStr: string) => {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return _t('أخرى', 'Other', 'Sonstige');
    const monday = getWeekStart(d);
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);

    const formatShort = (date: Date) => 
      `${date.getDate().toString().padStart(2, '0')}.${(date.getMonth() + 1).toString().padStart(2, '0')}`;

    return `${_t('أسبوع', 'Week', 'Woche')} ${formatShort(monday)} – ${formatShort(sunday)} (${monday.getFullYear()})`;
  };

  // Filter out deleted and exempted lessons/payments (#4)
  const validLessons = useMemo(() => {
    return filterBillableReportLessons(lessons, students);
  }, [lessons, students]);

  const validPayments = useMemo(() => {
    return filterBillableReportPayments(payments, students);
  }, [payments, students]);

  // Group lessons by week (memoized)
  const sortedLessons = useMemo(() => {
    return [...validLessons].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [validLessons]);

  // Filter lessons (memoized)
  const filteredLessons = useMemo(() => {
    const today = new Date();
    const currentWeekStart = getWeekStart(today);
    const currentWeekStartStr = formatLocalDate(currentWeekStart);

    return sortedLessons.filter(l => {
      if (activeFilter === 'paid') return normTok21(l.paymentStatus) === 'paid';
      // Team12: 'unpaid' listed cancelled, exempted and future
      // scheduled lessons as if they were open debt.
      if (activeFilter === 'unpaid') return normTok21(l.status) === 'completed' && normTok21(l.paymentStatus) !== 'paid' && normTok21(l.paymentStatus) !== 'exempted';
      if (activeFilter === 'this_week') {
        const lDate = new Date(l.date);
        const lWeekStart = getWeekStart(lDate);
        return formatLocalDate(lWeekStart) === currentWeekStartStr;
      }
      return true;
    });
  }, [sortedLessons, activeFilter]);

  // Grouping by week key (memoized)
  const weeksGrouped = useMemo(() => {
    const map: Record<string, Lesson[]> = {};
    filteredLessons.forEach(l => {
      const key = getWeekKey(l.date);
      if (!map[key]) map[key] = [];
      map[key].push(l);
    });
    return map;
  }, [filteredLessons]);

  const weekEntries = useMemo(() => Object.entries(weeksGrouped), [weeksGrouped]);
  const totalWeeks = weekEntries.length;
  const totalPages = Math.max(1, Math.ceil(totalWeeks / pageSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);

  const paginatedWeekEntries = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return weekEntries.slice(start, start + pageSize);
  }, [weekEntries, safePage, pageSize]);

  // Toggle week expansion
  const toggleWeekExpand = (weekTitle: string) => {
    setExpandedWeeks(prev => ({
      ...prev,
      [weekTitle]: prev[weekTitle] !== undefined ? !prev[weekTitle] : false // default is true (open)
    }));
  };

  const isWeekOpen = (weekTitle: string) => {
    return expandedWeeks[weekTitle] !== false; // open by default
  };

  // Precomputed financial metrics for each week (single pass O(W + P) instead of O(W * P * 2))
  const weekFinancialsMap = useMemo(() => {
    const result: Record<string, { weekRevenue: number; weekUnpaid: number }> = {};
    // Review20 money P2: unpaid = the same debt Finance counts
    // (no future-cycle credit, no archived/ghost, overlaps prorated).
    const unpaidContributions = getReportUnpaidContributions(validPayments, students, formatLocalDate());
    weekEntries.forEach(([weekTitle, weekLessons]) => {
      if (!weekLessons || weekLessons.length === 0) {
        result[weekTitle] = { weekRevenue: 0, weekUnpaid: 0 };
        return;
      }
      const sampleLessonDate = new Date(weekLessons[0].date);
      const wStart = getWeekStart(sampleLessonDate);
      const wEnd = new Date(wStart);
      wEnd.setDate(wStart.getDate() + 6);
      const wStartStr = formatLocalDate(wStart);
      const wEndStr = formatLocalDate(wEnd);

      let rev = 0;
      let unp = 0;
      for (let i = 0; i < validPayments.length; i++) {
        const p = validPayments[i];
        // #20 + Review20 #2: collected money (incl. partial) lands in
        // the week it was paid; a topped-up partial splits by its
        // per-collection history when the record carries one.
        for (const entry of reportCollectedEntries(p)) {
          if (entry.date >= wStartStr && entry.date <= wEndStr) rev += entry.amount;
        }
      }
      for (const { record: p, amount } of unpaidContributions) {
        const d = normalizeDateToISO(String(p.dueDate || p.createdAt || '')) || ''; // Review23r3: variant dueDate weekly bucket
        if (d >= wStartStr && d <= wEndStr) unp += amount;
      }
      result[weekTitle] = { weekRevenue: rev, weekUnpaid: unp };
    });
    return result;
  }, [weekEntries, validPayments, students]);

  // Overall Financial & Session Metrics (memoized)
  const totalCollectedRevenue = useMemo(() => {
    // #20: partial collections count now, not at cycle completion.
    return validPayments.reduce((sum, p) => sum + reportCollectedAmount(p), 0);
  }, [validPayments]);

  const totalUnpaidAmount = useMemo(() => {
    // Review20 money P2: same contributions as the weekly unpaid —
    // Finance's debt, not a raw record sum (future-cycle advance
    // credit, overlapping records and archived students excluded).
    return Math.round(getReportUnpaidContributions(validPayments, students, formatLocalDate())
      .reduce((sum, c) => sum + c.amount, 0) * 100) / 100;
  }, [validPayments, students]);

  const completedSessionsCount = useMemo(() => validLessons.filter(l => normTok21(l.status) === 'completed').length, [validLessons]);

  const unpaidLastSessionsCount = useMemo(() => {
    // #23: only lessons already taught — a future scheduled last
    // lesson is not an unpaid alert yet.
    return validLessons.filter(
      l => normTok21(l.status) === 'completed' && normTok21(l.paymentStatus) !== 'paid' && normTok21(l.paymentStatus) !== 'exempted'
        && money21(l.sessionNumber) > 0 && money21(l.sessionNumber) === money21(l.totalSessionsInPackage)
    ).length;
  }, [validLessons]);

  // Mark as paid quick handler — BUG-09 fix (extended P2-3, re-review
  // 2026-12-01): a lesson with no recorded price is NEVER assumed to cost
  // 200 EGP. Block with an explicit error instead of writing a fictional
  // payment — and a price of 0 IS "no price", so it blocks too instead of
  // marking paid for 0.
  const handleMarkAsPaid = (e: React.MouseEvent, lesson: Lesson) => {
    e.stopPropagation();
    // Review 2026-12-16 (13th) P7: a cancelled lesson is never
    // payable. updateLessonPaymentStatus already refuses it, but the
    // single-student branch below then wrote a fake 'paid' via
    // updateLesson — refuse here, before any write.
    if (normTok21(lesson.status) === 'cancelled') {
      triggerToast(_t('هذه الحصة ملغاة — لا يمكن تسجيل سداد لها', 'This lesson is cancelled — it cannot be marked paid', 'Diese Stunde ist abgesagt – sie kann nicht als bezahlt markiert werden.'));
      return;
    }
    // Review17 #1: never book income today for a lesson not yet taught.
    const lessonIso = normalizeDateToISO(lesson.date || '');
    if (lessonIso && lessonIso > formatLocalDate()) {
      triggerToast(_t('هذه الحصة لم تُدرَّس بعد — لا يمكن تسجيل سداد لها قبل موعدها', 'This lesson has not been taught yet — it cannot be marked paid before its date', 'Diese Stunde hat noch nicht stattgefunden – sie kann nicht vor ihrem Termin als bezahlt markiert werden.'));
      return;
    }
    if (!(money21(lesson.amountDue) > 0)) { // round21 boolean/missing due = no price, never paid
      triggerToast(_t('لا يوجد سعر مسجّل لهذه الحصة — أدخل السعر قبل تعليمها مدفوعة', 'This lesson has no price recorded — enter its price before marking it paid', 'Für diese Stunde ist kein Preis hinterlegt – bitte zuerst den Preis eintragen.'));
      return;
    }
    const due = money21(lesson.amountDue);
    // N9-L1: a group lesson has one share per student — marking it paid
    // must settle EVERY student's per-student entry (and mint one payment
    // record per student), never a single unattributed top-level 'paid'
    // while the per-student dues stay open and reminders keep firing.
    // The per-student calls derive the top-level status themselves, so
    // no direct updateLesson paid write happens here for groups.
    // Review21: studentId wins — marking a 1:1 lesson (groupId carried)
    // paid billed every classmate.
    if (lesson.groupId && !lesson.studentId) {
      const groupStudents = students
        .filter(s => s.groupId === lesson.groupId && !isGone21(s) && !isArchived21(s));
      if (groupStudents.length === 0) {
        triggerToast(_t('لا يوجد طلاب نشطون في هذه المجموعة — لا يمكن تعليم الحصة مدفوعة', 'This group has no active students — the lesson cannot be marked paid', 'Diese Gruppe hat keine aktiven Schüler – die Stunde kann nicht als bezahlt markiert werden.'));
        return;
      }
      // P2: bill only students who were actually in this lesson and
      // still owe — never absent / pre-join / exempt / already-paid,
      // and a partial entry only tops up its remainder.
      const targets = resolveReportGroupPayTargets(lesson, groupStudents, due, groups.find(g => g.id === lesson.groupId) || null);
      if (targets.length === 0) {
        triggerToast(_t('لا يوجد طالب مستحق للسداد في هذه الحصة — الغائب ومن لم ينضم بعد والمعفى والمسدد لا يُحاسَب', 'No student owes payment for this lesson — absent, not-yet-joined, exempt and already-paid students are not billed', 'Kein Schüler schuldet für diese Stunde – Abwesende, noch nicht Eingetretene, Befreite und bereits Bezahlte werden nicht berechnet.'));
        return;
      }
      targets.forEach(t => updateLessonPaymentStatus(lesson.id, 'paid', t.amount, undefined, t.studentId));
      const newMoney = targets.reduce((sum, t) => sum + t.remaining, 0);
      setLessons(prev => prev.map(l => l.id === lesson.id ? { ...l, paymentStatus: 'paid', amountPaid: (money21(l.amountPaid)) + newMoney } : l));
      return;
    }
    // P2 (single student): an absent student is never billed, and a
    // partial lesson tops up to the full amount (the partial share
    // already in the record is swapped, not added to).
    const singleEntry: any = lesson.studentId
      ? ((lesson.studentPayments as any)?.[lesson.studentId] || (lesson.report?.studentPayments as any)?.[lesson.studentId])
      : undefined;
    const singleAbsent = normTok21(lesson.report?.attendanceStatus) === 'absent'
      || (lesson.studentId ? lesson.report?.studentAttendance?.[lesson.studentId] === 'absent' : false);
    if (singleAbsent || (singleEntry?.paymentStatus || singleEntry?.status) === 'exempted') {
      triggerToast(_t('لا يمكن تسجيل سداد لحصة غاب عنها الطالب أو معفاة', 'An absent or exempt lesson cannot be marked paid', 'Eine Stunde mit Abwesenheit oder Befreiung kann nicht als bezahlt markiert werden.'));
      return;
    }
    // Review17 #2 (single): the student's own recorded share / cycle
    // price wins over the lesson's group amount.
    const singleStudent = lesson.studentId ? students.find(s => s.id === lesson.studentId) : undefined;
    const singleEntryDue = money21(singleEntry?.amountDue);
    const singleOwnPrice = singleEntryDue > 0
      ? singleEntryDue
      : (singleStudent
        ? (getStudentCyclePricing(singleStudent, groups.find(g => g.id === singleStudent.groupId)).pricePerSession || 0)
        : 0);
    const singleDue = singleOwnPrice > 0 ? singleOwnPrice : due;
    updateLessonPaymentStatus(lesson.id, 'paid', singleDue);
    updateLesson(lesson.id, {
      paymentStatus: 'paid',
      amountPaid: singleDue
    });
    setLessons(prev => prev.map(l => l.id === lesson.id ? { ...l, paymentStatus: 'paid', amountPaid: singleDue } : l));
    /* confetti removed */
  };

  // Revenue chart data: last 8 weeks only for visual clarity and speed
  const chartData = useMemo(() => {
    return weekEntries.slice(0, 8).map(([weekLabel]) => {
      const fin = weekFinancialsMap[weekLabel] || { weekRevenue: 0, weekUnpaid: 0 };
      return {
        name: weekLabel.split(' ')[1] || weekLabel,
        Einnahmen: fin.weekRevenue,
        Offen: fin.weekUnpaid
      };
    }).reverse();
  }, [weekEntries, weekFinancialsMap]);

  // Attendance breakdown
  const { presentCount, lateCount, absentCount } = calculateOverallAttendance(validLessons, students);
  const attendanceData = [
    { name: _t('حاضر', 'Present', 'Anwesend'), value: presentCount, color: '#10B981' },
    { name: _t('متأخر', 'Late', 'Verspätet'), value: lateCount, color: '#F59E0B' },
    { name: _t('غائب', 'Absent', 'Abwesend'), value: absentCount, color: '#EF4444' }
  ];

  // Q11: Abdo has no printer — Share the report summary, or Save-as-PDF (browser print dialog,
  // scoped by @media print in index.css to this report only). No whole-app printing anymore.
  const buildReportShareText = () => {
    const lines = [
      `${_t('تقرير الحصص والإيرادات', 'Sessions & Revenue Report', 'Sitzungs- & Einnahmenbericht')} — ${new Date().toLocaleDateString()}`,
      `${_t('المحصل', 'Collected', 'Einnahmen')}: ${totalCollectedRevenue} ${profile.currency} | ${_t('المتبقي', 'Due', 'Offen')}: ${totalUnpaidAmount} ${profile.currency}`,
      `${_t('حصص مكتملة', 'Completed sessions', 'Absolvierte Sitzungen')}: ${completedSessionsCount} | ${_t('آخر دفعات مستحقة', 'Last payments due', 'Letzte Honorare offen')}: ${unpaidLastSessionsCount}`,
      '',
      ...weekEntries.map(([weekTitle, weekLessons]) => {
        const fin = weekFinancialsMap[weekTitle] || { weekRevenue: 0, weekUnpaid: 0 };
        return `${weekTitle}: ${weekLessons.length} ${_t('حصة', 'sessions', 'Sitzungen')} — ${_t('محصل', 'collected', 'eingenommen')} ${fin.weekRevenue} ${profile.currency} — ${_t('متبقي', 'due', 'offen')} ${fin.weekUnpaid} ${profile.currency}`;
      })
    ];
    return lines.join('\n');
  };

  const handleSaveReportPdf = () => {
    window.print();
  };

  const handleShareReport = async () => {
    const text = buildReportShareText();
    try {
      if (typeof navigator !== 'undefined' && (navigator as any).share) {
        await (navigator as any).share({ title: _t('تقرير الحصص والإيرادات', 'Sessions & Revenue Report', 'Bericht'), text });
        return;
      }
      throw new Error('no-share');
    } catch (err) {
      // Cancelling the native share sheet is a decision, not a failure:
      // do nothing — never overwrite the clipboard or toast "copied"
      // (same contract as reportCardShare's 'cancelled').
      if ((err as { name?: string })?.name === 'AbortError') return;
      // Fallback: copy the summary so it can be pasted into WhatsApp.
      try {
        await navigator.clipboard.writeText(text);
        triggerToast(_t('تم نسخ ملخص التقرير — الصقه في واتساب', 'Report summary copied — paste it into WhatsApp', 'Berichtszusammenfassung kopiert'));
      } catch {
        triggerToast(_t('تعذرت المشاركة من المتصفح ده', 'Sharing is not available in this browser', 'Teilen ist in diesem Browser nicht möglich'));
      }
    }
  };

  return (
    <div id="report-export-area" className="space-y-2.5 sm:space-y-3">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-4">
        <div>
          <h2 className="text-xs sm:text-sm font-black uppercase tracking-wider text-text-main flex items-center gap-1.5 sm:gap-2">
            <BarChart2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-primary shrink-0" />
            <span>{_t('التقارير والإحصائيات', 'Reports & Analytics', 'Berichte & Analysen')}</span>
          </h2>
          <p className="text-[10px] sm:text-[11px] text-text-muted font-bold mt-0.5">
            {_t(
              'متابعة الحصص، الإيرادات الأسبوعية والتحصيل المالي',
              'Sessions, weekly revenue & payment tracking',
              'Sitzungen, wöchentliche Einnahmen & Bezahlungs-Kontrolle'
            )}
          </p>
        </div>

        <div className="report-actions flex items-center gap-2 shrink-0">
          <button
            onClick={handleShareReport}
            className="bg-primary hover:bg-primary-hover text-white font-bold text-[10.5px] sm:text-xs px-3 py-1.5 sm:py-2 min-h-[44px] rounded-lg transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs shrink-0"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>{_t('مشاركة', 'Share', 'Teilen')}</span>
          </button>
          <button
            onClick={handleSaveReportPdf}
            className="bg-primary hover:bg-primary-hover text-white font-bold text-[10.5px] sm:text-xs px-3 py-1.5 sm:py-2 min-h-[44px] rounded-lg transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs shrink-0"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>{_t('حفظ PDF', 'Save PDF', 'Als PDF')}</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2">
        <div className="bg-surface border border-surface-border rounded-lg p-2 sm:p-2.5 shadow-2xs">
          <span className="block text-[9px] font-bold text-text-muted/70 uppercase tracking-wider">
            {_t('الإيرادات المحصلة', 'Collected Revenue', 'Eingenommene Gebühren')}
          </span>
          <div className="flex items-baseline gap-1 mt-0.5">
            <span className="text-base sm:text-lg font-black font-mono text-primary">
              +{totalCollectedRevenue.toLocaleString('en-US')}
            </span>
            <span className="text-[10px] font-bold text-text-muted">{profile.currency}</span>
          </div>
          <span className="text-[9px] text-primary font-bold flex items-center gap-1 mt-1">
            <TrendingUp className="w-3 h-3" /> {_t('مدفوع من الحصص', 'Paid from sessions', 'Aus Sitzungen bezahlt')}
          </span>
        </div>

        <div className="bg-surface border border-surface-border rounded-lg p-2 sm:p-2.5 shadow-2xs">
          <span className="block text-[9px] font-bold text-text-muted/70 uppercase tracking-wider">
            {_t('المبالغ المستحقة / المعلقة', 'Unpaid / Due Amount', 'Ausstehende Beträge')}
          </span>
          <div className="flex items-baseline gap-1 mt-0.5">
            <span className="text-base sm:text-lg font-black font-mono text-primary">
              {totalUnpaidAmount.toLocaleString('en-US')}
            </span>
            <span className="text-[10px] font-bold text-text-muted">{profile.currency}</span>
          </div>
          <span className="text-[9px] text-primary font-bold flex items-center gap-1 mt-1">
            <Clock className="w-3 h-3" /> {_t('دفعات معلقة', 'Pending payments', 'Ausstehende Zahlungen')}
          </span>
        </div>

        <div className="bg-surface border border-surface-border rounded-lg p-2 sm:p-2.5 shadow-2xs">
          <span className="block text-[9px] font-bold text-text-muted/70 uppercase tracking-wider">
            {_t('الحصص المكتملة', 'Completed Sessions', 'Abgeschlossene Sitzungen')}
          </span>
          <div className="flex items-baseline gap-1 mt-0.5">
            <span className="text-base sm:text-lg font-black font-mono text-primary">
              {completedSessionsCount}
            </span>
            <span className="text-[10px] font-bold text-text-muted">{_t('حصة', 'Sessions', 'Sitzungen')}</span>
          </div>
          <span className="text-[9px] text-text-muted font-bold mt-1 block">
            {_t('إجمالي الحصص المنفذة', 'Total conducted sessions', 'Gesamt durchgeführte Sitzungen')}
          </span>
        </div>

        <div className="bg-surface border border-surface-border rounded-lg p-2 sm:p-2.5 shadow-2xs transition-all">
          <span className="block text-[9px] font-bold text-text-muted uppercase tracking-wider">
            {_t('آخر حصة غير مسددة', 'Last Session Unpaid', 'Letzte Sitzung Unbezahlt')}
          </span>
          <div className="flex items-baseline gap-1 mt-0.5">
            <span className={`text-base sm:text-lg font-black font-mono ${unpaidLastSessionsCount > 0 ? 'text-primary' : 'text-text-main'}`}>
              {unpaidLastSessionsCount}
            </span>
            <span className="text-[10px] font-bold text-text-muted">{_t('باقات', 'Packages', 'Pakete')}</span>
          </div>
          <span className="text-[9px] text-text-muted font-bold flex items-center gap-1 mt-1">
            <AlertTriangle className={`w-3 h-3 ${unpaidLastSessionsCount > 0 ? 'text-primary' : 'text-text-muted'}`} />
            {unpaidLastSessionsCount > 0 
              ? _t('يجب التحصيل فوراً!', 'Urgent collection needed!', 'Dringend kassieren!') 
              : _t('الوضع المالي ممتاز', 'All up to date', 'Alles im grünen Bereich')}
          </span>
        </div>
      </div>

      {/* WEEKLY SESSIONS & MONEY LOG LIST */}
      <div className="bg-surface border border-surface-border rounded-lg p-2 sm:p-2.5 shadow-2xs space-y-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-surface-border pb-2">
          <div>
            <h3 className="text-xs font-black text-text-main uppercase tracking-wider flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-primary" />
              <span>{_t('سجل الحصص والإيرادات الأسبوعي', 'Weekly Sessions & Revenue Log', 'Wöchentliches Sitzungs- & Einnahmen-Protokoll')}</span>
            </h3>
            <p className="text-[10px] text-text-muted font-bold mt-0.5">
              {_t(
                'عرض تفصيلي لكل حصة مع حالة التحصيل وتنبيهات السداد',
                'Detailed session breakdown with payment and reminder alerts',
                'Jede Sitzung mit erhaltenem Honorar und Bezahlungs-Warnungen'
              )}
            </p>
          </div>

          {/* Filter Pills */}
          <div className="flex flex-wrap items-center gap-1 bg-surface-hover/80 p-0.5 rounded-lg border border-surface-border text-[10px] font-bold max-w-full">
            <button
              onClick={() => setActiveFilter('all')}
              className={`px-2.5 py-0.5 min-h-[44px] rounded transition-all cursor-pointer ${
                activeFilter === 'all'
                  ? 'bg-primary text-white shadow-2xs font-black'
                  : 'text-text-muted hover:text-text-main'
              }`}
            >
              {_t('الكل', 'All', 'Alle')}
            </button>
            <button
              onClick={() => setActiveFilter('this_week')}
              className={`px-2.5 py-0.5 min-h-[44px] rounded transition-all cursor-pointer ${
                activeFilter === 'this_week'
                  ? 'bg-primary text-white shadow-2xs font-black'
                  : 'text-text-muted hover:text-text-main'
              }`}
            >
              {_t('هذا الأسبوع', 'This Week', 'Diese Woche')}
            </button>
            <button
              onClick={() => setActiveFilter('paid')}
              className={`px-2.5 py-0.5 min-h-[44px] rounded transition-all cursor-pointer ${
                activeFilter === 'paid'
                  ? 'bg-primary text-white shadow-2xs font-black'
                  : 'text-text-muted hover:text-text-main'
              }`}
            >
              {_t('مدفوع', 'Paid', 'Bezahlt')}
            </button>
            <button
              onClick={() => setActiveFilter('unpaid')}
              className={`px-2.5 py-0.5 min-h-[44px] rounded transition-all cursor-pointer ${
                activeFilter === 'unpaid'
                  ? 'bg-primary text-white shadow-2xs font-black'
                  : 'text-text-muted hover:text-text-main'
              }`}
            >
              {_t('غير مدفوع', 'Unpaid', 'Unbezahlt')}
            </button>
          </div>
        </div>

        {/* List grouped by week */}
        {totalWeeks === 0 ? (
          <div className="text-center py-4 text-text-muted/70 text-xs font-bold italic">
            {_t('لا توجد حصص مطابقة لخيارات الفلترة الحالية.', 'No sessions found for the selected filter.', 'Keine Sitzungen für die ausgewählte Filteroption gefunden.')}
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between text-[11px] font-bold px-1 text-text-muted">
              <span>
                {_t('عرض الأسابيع', 'Showing weeks', 'Wochen')}: {paginatedWeekEntries.length} {_t('من أصل', 'of', 'von')} {totalWeeks}
              </span>
              <span>
                {_t('صفحة', 'Page', 'Seite')} {safePage} / {totalPages}
              </span>
            </div>

            {paginatedWeekEntries.map(([weekTitle, weekLessons]) => {
              const fin = weekFinancialsMap[weekTitle] || { weekRevenue: 0, weekUnpaid: 0 };
              const open = isWeekOpen(weekTitle);

              return (
                <div key={weekTitle} className="space-y-1.5 border border-surface-border rounded-lg overflow-hidden bg-surface">
                  {/* Week Header */}
                  <button
                    type="button"
                    onClick={() => toggleWeekExpand(weekTitle)}
                    aria-expanded={open}
                    aria-label={`${weekTitle} — ${weekLessons.length} ${_t('حصة', 'Sessions', 'Sitzungen')}`}
                    className="w-full text-start bg-surface-hover/80 hover:bg-surface-hover px-3 py-2 flex flex-wrap items-center justify-between gap-1.5 border-b border-surface-border cursor-pointer transition-colors select-none min-h-[44px]"
                  >
                    <span className="flex items-center gap-1.5">
                      <span aria-hidden="true" className="text-text-muted p-0.5 rounded">
                        {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </span>
                      <span className="font-extrabold text-xs text-text-main font-mono">
                        📅 {weekTitle}
                      </span>
                      <span className="text-[9px] bg-surface px-1.5 py-0.5 rounded border border-surface-border font-bold text-text-muted">
                        {weekLessons.length} {_t('حصة', 'Sessions', 'Sitzungen')}
                      </span>
                    </span>

                    <span className="flex items-center gap-2 text-xs font-mono font-bold">
                      <span className="text-primary flex items-center gap-1 text-[11px]">
                        <DollarSign className="w-3 h-3" />
                        +{fin.weekRevenue} {profile.currency}
                      </span>
                      {fin.weekUnpaid > 0 && (
                        <span className="text-primary flex items-center gap-1 bg-primary-soft px-1.5 py-0.5 rounded border border-primary-border text-[10px]">
                          ⚠️ {fin.weekUnpaid} {profile.currency} {_t('متبقي', 'due', 'offen')}
                        </span>
                      )}
                    </span>
                  </button>

                  {/* Session Rows */}
                  {open && (
                    <div className="divide-y divide-surface-border p-0.5 animate-in fade-in duration-150">
                      {weekLessons.map(l => {
                        const isLastSession = normTok21(l.status) !== 'cancelled' && money21(l.sessionNumber) > 0 && money21(l.sessionNumber) === money21(l.totalSessionsInPackage);
                        // Team12: a future scheduled / exempted last
                        // session showed the urgent unpaid warning
                        // (the KPI above already requires completed).
                        const isUnpaidLastSession = isLastSession && normTok21(l.status) === 'completed' && normTok21(l.paymentStatus) !== 'paid' && normTok21(l.paymentStatus) !== 'exempted';

                        return (
                          <div 
                            key={l.id}
                            onClick={() => openLessonControl(l)}
                            className="p-1.5 sm:p-2 rounded-lg transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-2 cursor-pointer hover:bg-surface-hover"
                          >
                            {/* Left: Group name, date, session info */}
                            <div className="space-y-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-bold text-xs text-text-main truncate max-w-xs">
                                  {l.groupName || l.title}
                                </span>

                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-primary-soft text-primary border border-primary-border font-mono">
                                  {_t('حصة', 'Session', 'Sitzung')} {money21(l.sessionNumber)}/{money21(l.totalSessionsInPackage)}
                                </span>

                                {normTok21(l.status) === 'completed' ? (
                                  <span className="text-[9px] font-bold text-primary bg-primary-soft px-1.5 py-0.5 rounded flex items-center gap-0.5 border border-primary-border/40">
                                    <CheckCircle2 className="w-2.5 h-2.5" /> {_t('مكتملة', 'Completed', 'Absolviert')}
                                  </span>
                                ) : normTok21(l.status) === 'cancelled' ? (
                                  <span className="text-[9px] font-bold text-text-muted bg-surface-hover px-1.5 py-0.5 rounded flex items-center gap-0.5 border border-surface-border">
                                    <Clock className="w-2.5 h-2.5" /> {_t('ملغاة', 'Cancelled', 'Abgesagt')}
                                  </span>
                                ) : (
                                  <span className="text-[9px] font-bold text-text-muted bg-surface-hover px-1.5 py-0.5 rounded flex items-center gap-0.5 border border-surface-border active:scale-95 transition-all">
                                    <Clock className="w-2.5 h-2.5" /> {_t('مجدولة', 'Scheduled', 'Geplant')}
                                  </span>
                                )}

                                {/* UNPAID LAST SESSION WARNING BADGE */}
                                {isUnpaidLastSession && (
                                  <span className="text-[9px] font-bold text-primary bg-primary-soft px-2 py-0.5 rounded flex items-center gap-1 border border-primary-border animate-pulse">
                                    <AlertCircle className="w-3 h-3" />
                                    {_t('آخر دفعة مستحقة!', 'Last payment due!', 'Letztes Honorar offen!')}
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-2 text-[10px] text-text-muted font-bold">
                                <span className="font-mono">{formatDateDisplay(l.date)} {_t('الساعة', 'at', 'um')} {l.time}</span>
                                <span>•</span>
                                <span>{l.grade}</span>
                                <span>•</span>
                                <span>{normTok21(l.type) === 'online' ? _t('أونلاين', 'Online', 'Online') : _t('حضوري', 'In-Person', 'Vor Ort')}</span>
                              </div>
                            </div>

                            {/* Right: Payment collected status & action */}
                            <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                              <div className="text-right">
                                {normTok21(l.paymentStatus) === 'paid' ? (
                                  <div>
                                    <span className="font-bold font-mono text-xs text-primary">
                                      +{money21(l.amountPaid) || money21(l.amountDue)} {profile.currency}
                                    </span>
                                    <span className="block text-[9px] font-bold text-primary uppercase">
                                      ✓ {_t('تم السداد', 'Paid', 'Bezahlt')}
                                    </span>
                                  </div>
                                ) : normTok21(l.paymentStatus) === 'partial' ? (
                                  <div>
                                    <span className="font-bold font-mono text-xs text-primary">
                                      +{money21(l.amountPaid)} {profile.currency}
                                    </span>
                                    <span className="block text-[9px] font-bold text-text-muted uppercase">
                                      {_t('سداد جزئي', 'Partial', 'Teilweise')} ({l.amountDue - (money21(l.amountPaid))} {_t('متبقي', 'due', 'offen')})
                                    </span>
                                  </div>
                                ) : (
                                  <div>
                                    <span className="font-bold font-mono text-xs text-text-muted">
                                      0 {profile.currency}
                                    </span>
                                    <span className="block text-[9px] font-bold text-text-muted uppercase">
                                      ⚠️ {_t('غير مسدد', 'Unpaid', 'Offen')} ({money21(l.amountDue)} {profile.currency})
                                    </span>
                                  </div>
                                )}
                              </div>

                              {/* Action Button to mark paid quickly */}
                              {normTok21(l.paymentStatus) !== 'paid' && normTok21(l.paymentStatus) !== 'exempted' && normTok21(l.status) !== 'cancelled'
                                && normalizeDateToISO(l.date || '') !== ''
                                && !(normalizeDateToISO(l.date || '') > formatLocalDate()) && (
                                <button
                                  onClick={(e) => handleMarkAsPaid(e, l)}
                                  className="px-3 py-1 min-h-[44px] bg-primary hover:bg-primary-hover text-white rounded-lg text-xs font-bold transition-all shadow-2xs flex items-center gap-1 cursor-pointer shrink-0"
                                  title={_t('تحديد كمسدد', 'Mark as paid', 'Als bezahlt markieren')}
                                >
                                  <Check className="w-3 h-3" />
                                  <span>{_t('سداد', 'Pay', 'Bezahlen')}</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Pagination Controls */}
            {totalWeeks > 0 && (
              <Pagination
                currentPage={safePage}
                totalPages={totalPages}
                totalItems={totalWeeks}
                pageSize={pageSize}
                onPageChange={(page) => setCurrentPage(page)}
                onPageSizeChange={(newSize) => {
                  setPageSize(newSize);
                  setCurrentPage(1);
                }}
                pageSizeOptions={[4, 6, 10, 20]}
                itemName={_t('أسابيع', 'weeks', 'Wochen')}
                className="mt-3"
              />
            )}
          </>
        )}
      </div>

      {/* Revenue & Attendance Visual Charts */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Weekly Revenue Bar Chart */}
        <div className="bg-surface border border-surface-border rounded-xl p-4 shadow-2xs space-y-3">
          <h3 className="text-xs font-bold text-text-main uppercase tracking-wider flex items-center gap-1.5">
            <TrendingUp className="w-4 h-4 text-primary" />
            <span>{_t('الإيرادات الأسبوعية', 'Weekly Revenue', 'Wöchentlicher Umsatz')} ({profile.currency})</span>
          </h3>

          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <XAxis dataKey="name" stroke="var(--color-text-muted)" fontSize={10} />
                <YAxis stroke="var(--color-text-muted)" fontSize={10} />
                <Tooltip />
                <Bar dataKey="Einnahmen" name={_t('المحصل', 'Collected', 'Einnahmen')} fill="var(--color-primary)" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Offen" name={_t('المتبقي', 'Due', 'Offen')} fill="var(--color-text-muted)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Attendance Breakdown */}
        <div className="bg-surface border border-surface-border rounded-xl p-4 shadow-2xs space-y-3">
          <h3 className="text-xs font-bold text-text-main uppercase tracking-wider flex items-center gap-1.5">
            <BarChart2 className="w-4 h-4 text-primary" />
            <span>{_t('نظرة عامة على الحضور والغياب', 'Attendance Overview', 'Anwesenheitsübersicht')}</span>
          </h3>

          <div className="h-48 w-full flex items-center justify-center">
            <ResponsiveContainer width="100%" height="100%">
              <RePieChart>
                <Pie data={attendanceData} dataKey="value" cx="50%" cy="50%" innerRadius={35} outerRadius={60} paddingAngle={4}>
                  {attendanceData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip />
              </RePieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};
