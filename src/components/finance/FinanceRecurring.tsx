import React, { useState, useMemo, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { Plus, Repeat, CalendarCheck, CheckCircle2, MoreVertical, Edit2, Trash2, CalendarDays, Wallet, AlertCircle, TrendingUp, TrendingDown, Bell } from 'lucide-react';
import { FinanceRecurring as FinanceRecurringType } from '../../types';
import { AddFinanceRecurringModal } from './modals/AddFinanceRecurringModal';
import { parseLocalDate, formatLocalDate, fmtDate, fmtDateTime, normalizeDateToISO } from '../../utils/timeUtils';
import { calendarDayDiff, resolveFinanceAccountId, accountCurrencyOf, groupAmountsByCurrency, isFinanceRecurringActive, financeRecurringType, isFinanceRecurringEnded } from '../../services/financeService';
import { inAppConfirm } from '../../shared/inAppDialog';

// Review23 round21: variant stored tokens / flag spellings / boolean
// money must read as canonical (boolean is not 1 EGP).
const TOK35: Record<string, string> = { 'مدفوع': 'paid', 'معلق': 'pending', 'جزئي': 'partial', 'معفي': 'exempted', 'معفى': 'exempted', 'إعفاء': 'exemption', 'غير مدفوع': 'not_paid', 'مكتملة': 'completed', 'مكتمل': 'completed', 'ملغاة': 'cancelled', 'ملغية': 'cancelled', 'مجدولة': 'scheduled', 'جارية': 'in_progress', 'حاضر': 'present', 'غائب': 'absent', 'متأخر': 'late', 'أونلاين': 'online', 'اونلاين': 'online', 'حضوري': 'offline', 'محذوف': 'deleted', 'مؤرشف': 'archived', 'مصروف': 'expense', 'مصروفات': 'expense', 'دخل': 'income', 'تحويل': 'transfer', 'نقدي': 'cash', 'كاش': 'cash', 'بنك': 'bank', 'محفظة': 'wallet', 'استثمار': 'investment', 'شهري': 'monthly', 'أسبوعي': 'weekly', 'سنوي': 'yearly', 'يومي': 'daily', 'باقة': 'package', 'بالحصة': 'per_lesson', canceled: 'cancelled' };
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


export interface RecurringCatchUpResult {
  /** First due date after today (the schedule's new nextDueDate). */
  nextDueDate: string;
  /** Most recent due date on/before today — the period a payment now
   * settles (the base date itself when paying early). */
  lastDueDate: string;
  /** Overdue periods stepped past without billing — all due dates on/before
   * today except the most recent one, which is the period this payment covers. */
  skippedPeriods: { dueDate: string; amount: number }[];
}

/**
 * N32 (third-pass 2026-12-07): step a recurring bill's due date forward
 * past today (M40 behaviour) AND report which overdue periods the step
 * skipped, so they can be recorded as skipped instead of silently
 * forgiven. Pure: unit-tested in src/tests/thirdPassFinanceW2.test.ts.
 */
export const computeRecurringCatchUp = (
  baseDueStr: string,
  todayStr: string,
  frequency: FinanceRecurringType['frequency'],
  amount: number,
  // Review 2026-12-16 (#7): the bill's ORIGINAL due day (dueDayOfMonth).
  // Anchoring on the base date alone loses it across payments: Jan 31
  // pays to Feb 28, and the next payment then anchors on 28 forever.
  anchorDay?: number
): RecurringCatchUpResult => {
  const baseDate = parseLocalDate(baseDueStr);
  // Team14: an unparseable base/today used to mint 'NaN-NaN-NaN' as
  // nextDueDate, permanently breaking the schedule. Keep the base.
  // Review23 round5: keeping a JUNK base ("junk") persisted it as the
  // bill's nextDueDate on manual pay — the schedule stayed broken
  // forever. A variant base normalizes to ISO; junk becomes '' (no
  // due date, the not-yet-due shape every reader handles). A junk
  // today keeps the normalized base untouched.
  const baseIso = normalizeDateToISO(String(baseDueStr || '')) || '';
  if (Number.isNaN(baseDate.getTime()) || Number.isNaN(parseLocalDate(todayStr).getTime())) {
    return { nextDueDate: baseIso, lastDueDate: baseIso, skippedPeriods: [] };
  }
  const dayOfMonth = anchorDay && anchorDay >= 1 && anchorDay <= 31
    ? Math.floor(anchorDay)
    : baseDate.getDate();
  const todayMidnight = parseLocalDate(todayStr);

  const freq21 = normTok21(frequency);
  const advanceOnce = (d: Date): Date => {
    const next = new Date(d);
    if (freq21 === 'daily') {
      next.setDate(next.getDate() + 1);
    } else if (freq21 === 'monthly' || (freq21 !== 'weekly' && freq21 !== 'yearly')) {
      // Integrator: dropped the redundant !== 'daily' (daily handled
      // above; TS2367 no-overlap). Unknown legacy values still land
      // in this monthly branch.
      // R2-B 2026-12-21: an unknown/legacy frequency fell into the
      // daily else-branch below, minting a skipped period (debt) for
      // EVERY day overdue. Monthly is the legacy default elsewhere.
      const targetMonth = next.getMonth() + 1;
      const targetYear = next.getFullYear() + Math.floor(targetMonth / 12);
      const month = ((targetMonth % 12) + 12) % 12;
      const lastDay = new Date(targetYear, month + 1, 0).getDate();
      return new Date(targetYear, month, Math.min(dayOfMonth, lastDay));
    } else if (freq21 === 'weekly') {
      next.setDate(next.getDate() + 7);
    } else if (freq21 === 'yearly') {
      // F17 (fourth-pass 2026-12-07): clamp Feb 29 to Feb 28 in non-leap
      // years, anchored on the base day-of-month like the monthly branch
      // — bare setFullYear drifted the bill to Mar 1 forever.
      const targetYear = next.getFullYear() + 1;
      const lastDay = new Date(targetYear, next.getMonth() + 1, 0).getDate();
      return new Date(targetYear, next.getMonth(), Math.min(dayOfMonth, lastDay));
    } else {
      next.setDate(next.getDate() + 1);
    }
    return next;
  };

  // S8-61 (eighth review): paying EARLY (base due date still in the
  // future) settles that upcoming period — advance one period from
  // the base date. The old loop only stepped past today, so an early
  // payment left nextDueDate unchanged and the bill came due again
  // on the same date as if never paid.
  // Review23 round3: compare CALENDAR dates, not instants — daily/
  // weekly setDate steps drift an hour across Egypt's DST change
  // (midnight -> 01:00), so a nextDue of "today 01:00" compared
  // greater than today-midnight and the catch-up stopped a day
  // early, re-billing today as the next due date.
  const todayIso = formatLocalDate(todayMidnight);
  if (formatLocalDate(baseDate) > todayIso) {
    return { nextDueDate: formatLocalDate(advanceOnce(baseDate)), lastDueDate: formatLocalDate(baseDate), skippedPeriods: [] };
  }

  const overdueDates: string[] = [];
  let nextDue = new Date(baseDate);
  let steps = 0;
  // Team14: the 1200 cap silently forgave every period past it (a
  // daily bill ~3.3 years overdue) and reported a wrong lastDueDate.
  // 12000 steps covers 32 years daily; each step is trivial date math.
  while (formatLocalDate(nextDue) <= todayIso && steps < 12000) {
    overdueDates.push(formatLocalDate(nextDue));
    nextDue = advanceOnce(nextDue);
    steps++;
  }
  if (formatLocalDate(nextDue) <= todayIso) {
    nextDue = advanceOnce(todayMidnight);
  }

  return {
    nextDueDate: formatLocalDate(nextDue),
    lastDueDate: overdueDates[overdueDates.length - 1] || formatLocalDate(baseDate),
    // R2-B: a corrupt amount stored NaN/negative skipped debt.
    skippedPeriods: overdueDates.slice(0, -1).map(dueDate => ({
      dueDate,
      amount: Math.max(0, money21(amount)),
    }))
  };
};

/**
 * S8-133 (eighth review): is a recurring bill due for a finance
 * notification today? Active bills only, EVERY frequency, judged by
 * nextDueDate (falling back to startDate) — the old check was
 * monthly-only and lastPaidDate-based, so inactive bills notified,
 * weekly/daily/yearly bills never did, and a monthly bill paid early
 * for next month still notified.
 */
/** Review16 #6: total still owed for skipped periods. Pure. */
export const skippedPeriodsTotal = (
  rec: Pick<FinanceRecurringType, 'skippedPeriods'>
): number => Math.round(((rec?.skippedPeriods || []).reduce(
  // Review23 round3: a corrupt negative/Infinity skipped amount
  // dragged the owed total below zero / to Infinity.
  (sum, sp) => sum + Math.max(0, money21(sp?.amount)), 0
)) * 100) / 100;

export const isRecurringDue = (
  rec: Pick<FinanceRecurringType, 'isActive' | 'nextDueDate' | 'startDate' | 'deleted' | 'endDate'>,
  todayStr: string
): boolean => {
  // Team14: undefined isActive = active (one rule everywhere), and a
  // period after endDate never comes due.
  if (!isFinanceRecurringActive(rec) || isFinanceRecurringEnded(rec)) return false;
  // Review23 round3: a variant stored due date ("28.11.2026") compared
  // lexicographically against ISO today — overdue bills never came
  // due, future ones ("05.01.2027") came due immediately.
  const dueStr = normalizeDateToISO(String(rec.nextDueDate || rec.startDate || ''));
  if (!dueStr) return false;
  return dueStr <= (normalizeDateToISO(todayStr) || todayStr);
};

export const FinanceRecurring: React.FC = () => {
  const { 
    _t, financeRecurring, financeAccounts, financeCategories, 
    addFinanceTransaction, updateFinanceRecurring, deleteFinanceRecurring 
  } = useApp();
  
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingRecurring, setEditingRecurring] = useState<FinanceRecurringType | undefined>();
  const [payingId, setPayingId] = useState<string | null>(null);
  const [selectedAccountId, setSelectedAccountId] = useState('');
  // M40 (2026-12-06): double-tap guard — ids being paid right now.
  const payingRef = useRef(new Set<string>());

  const activeRecurring = financeRecurring.filter(r => !isGone21(r));

  const handleMarkPaid = (rec: FinanceRecurringType) => {
    // M40 (2026-12-06): never pay an inactive recurring bill, and never
    // double-pay from a double tap. The freshest record is read from
    // state — the card's prop can be stale.
    const freshest = financeRecurring.find(r => r.id === rec.id) || rec;
    if (!isFinanceRecurringActive(freshest) || isFinanceRecurringEnded(freshest)) return;
    if (!(money21(freshest.amount) > 0)) return;
    if (payingRef.current.has(rec.id)) return;
    payingRef.current.add(rec.id);
    setTimeout(() => payingRef.current.delete(rec.id), 1500);

    // M22 (2026-12-06): no explicit account → the DEFAULT cash account.
    // Review 2026-12-16 (#1/#6): resolve through the same helper the
    // select displays, so a deleted linked account pays from — and
    // shows — the default, never a hidden different account.
    const accId = resolveFinanceAccountId(selectedAccountId || freshest.accountId, financeAccounts);
    if (!accId) return;

    const todayStr = formatLocalDate();
    // Team14: book the FRESHEST terms — the card prop can predate an
    // edit of amount/type/category/name made while the panel was open.
    addFinanceTransaction({
      type: financeRecurringType(freshest),
      amount: money21(freshest.amount),
      accountId: accId,
      categoryId: freshest.categoryId,
      date: todayStr,
      // N30 (third-pass 2026-12-07): real system marker — the transaction
      // list must not offer edit/delete on this tx.
      relatedRecurringId: rec.id,
      note: freshest.name + ' - ' + _t('دفع متكرر', 'Recurring Payment', 'Wiederkehrende Zahlung')
    });

    // Determine next due date based on frequency using local calendar math.
    // M40 (2026-12-06): step forward from the base date until the due date
    // is after today — a months-overdue bill must not stay "overdue" right
    // after payment. Capped at 1200 steps; if still past, anchor on today
    // + one period. The monthly step clamps to the target month's last day
    // (Jan 31 → Feb 28 → Mar 31) instead of overflowing.
    // N32 (third-pass 2026-12-07): the periods stepped past are recorded
    // as skipped on the bill — one payment settles the most recent period
    // only; the missed ones are NOT silently forgiven.
    const baseDueStr = freshest.nextDueDate || freshest.startDate || todayStr;
    // #7: keep the original due day across the February clamp — persist
    // it on the bill the first time we pay, then anchor on it forever.
    const anchorDay = freshest.dueDayOfMonth && freshest.dueDayOfMonth >= 1 && freshest.dueDayOfMonth <= 31
      ? Math.floor(freshest.dueDayOfMonth)
      : parseLocalDate(baseDueStr).getDate();
    const { nextDueDate, skippedPeriods } = computeRecurringCatchUp(baseDueStr, todayStr, freshest.frequency, money21(freshest.amount), anchorDay);

    updateFinanceRecurring(rec.id, {
      lastPaidDate: todayStr,
      nextDueDate,
      dueDayOfMonth: anchorDay,
      ...(skippedPeriods.length > 0
        ? { skippedPeriods: [...(freshest.skippedPeriods || []), ...skippedPeriods] }
        : {})
    });

    setPayingId(null);
    // #1: the chosen account must not stick to the next bill's panel.
    setSelectedAccountId('');
  };

  // Review16 #6: skipped periods were a visible count but unpayable
  // debt. Pay the OLDEST skipped period from the bill's account
  // (resolved like handleMarkPaid) and drop it from the list.
  const handlePaySkippedPeriod = (rec: FinanceRecurringType) => {
    const freshest = financeRecurring.find(r => r.id === rec.id) || rec;
    if (isGone21(freshest)) return; // R32
    // Review23 round5: variant dueDates sorted lexicographically —
    // "01.12.2026" read older than "2026-11-01", so the wrong period
    // was settled first. Chronological, like every other date sort.
    const skipped = [...(freshest.skippedPeriods || [])].sort((a, b) =>
      (normalizeDateToISO(String(a.dueDate || '')) || String(a.dueDate || ''))
        .localeCompare(normalizeDateToISO(String(b.dueDate || '')) || String(b.dueDate || '')));
    if (skipped.length === 0) return;
    if (payingRef.current.has(rec.id)) return;
    payingRef.current.add(rec.id);
    setTimeout(() => payingRef.current.delete(rec.id), 1500);
    const accId = resolveFinanceAccountId(freshest.accountId, financeAccounts);
    if (!accId) return;
    const oldest = skipped[0];
    const amount = money21(oldest.amount);
    // Review23 round5: Infinity > 0 passed and booked an infinite
    // transaction (skippedPeriodsTotal already guarded its sum).
    if (!(amount > 0) || !Number.isFinite(amount)) return;
    addFinanceTransaction({
      type: financeRecurringType(freshest),
      amount,
      accountId: accId,
      categoryId: freshest.categoryId,
      date: formatLocalDate(),
      relatedRecurringId: freshest.id,
      note: freshest.name + ' - ' + _t(`فترة متأخرة ${oldest.dueDate}`, `Skipped period ${oldest.dueDate}`, `Übersprungener Zeitraum ${oldest.dueDate}`)
    });
    updateFinanceRecurring(rec.id, { skippedPeriods: skipped.slice(1) });
  };

  const getStatus = (rec: FinanceRecurringType) => {
    if (!isFinanceRecurringActive(rec) || isFinanceRecurringEnded(rec)) return 'inactive';
    if (!rec.nextDueDate) return 'upcoming';
    
    // Review17 #17: exact calendar-day diff in every timezone.
    const diffDays = calendarDayDiff(rec.nextDueDate) ?? Number.POSITIVE_INFINITY;
    
    if (diffDays < 0) return 'overdue';
    if (diffDays === 0) return 'today';
    if (diffDays <= 5) return 'soon';
    return 'upcoming';
  };

  const calculateMonthlyEquivalent = (amount: number, freq: string) => {
    switch (freq) {
      case 'daily': return amount * 30;
      case 'weekly': return amount * 4;
      case 'yearly': return amount / 12;
      case 'monthly':
      default: return amount;
    }
  };

  const summary = useMemo(() => {
    // Review 15 #4: EGP headline is EGP only; bills linked to other-
    // currency accounts total separately with their own label.
    const monthlyEntries: { currency: string; amount: number }[] = [];
    let dueSoon = 0;
    let overdue = 0;

    activeRecurring.forEach(rec => {
      if (financeRecurringType(rec) === 'expense' && isFinanceRecurringActive(rec) && !isFinanceRecurringEnded(rec)) {
        monthlyEntries.push({
          currency: accountCurrencyOf(rec.accountId, financeAccounts),
          amount: calculateMonthlyEquivalent(money21(rec.amount), rec.frequency)
        });
      }
      const status = getStatus(rec);
      if (status === 'overdue') overdue++;
      if (status === 'soon' || status === 'today') dueSoon++;
    });

    const byCurrency = groupAmountsByCurrency(monthlyEntries);
    return {
      totalMonthlyCost: byCurrency.find(e => e.currency === 'EGP')?.total || 0,
      otherMonthly: byCurrency.filter(e => e.currency !== 'EGP' && e.total !== 0),
      dueSoon, overdue
    };
  }, [activeRecurring, financeAccounts]);

  const getStatusBadge = (status: string, diffDays: number) => {
    switch (status) {
      case 'overdue': 
        return (
          <span className="bg-rose-500/10 text-rose-600 dark:text-rose-400 px-2.5 py-0.5 rounded-full text-[10px] font-black flex items-center gap-1 border border-rose-500/20">
            <AlertCircle className="w-3 h-3" /> {_t('متأخر', 'Overdue', 'Überfällig')} ({Math.abs(diffDays)}d)
          </span>
        );
      case 'today': 
        return (
          <span className="bg-amber-500/10 text-amber-600 dark:text-amber-400 px-2.5 py-0.5 rounded-full text-[10px] font-black flex items-center gap-1 border border-amber-500/20">
            <AlertCircle className="w-3 h-3" /> {_t('اليوم', 'Due Today', 'Fällig heute')}
          </span>
        );
      case 'soon': 
        return (
          <span className="bg-blue-500/10 text-blue-600 dark:text-blue-400 px-2.5 py-0.5 rounded-full text-[10px] font-black flex items-center gap-1 border border-blue-500/20">
            <CalendarDays className="w-3 h-3" /> {_t('قريباً', 'Due in', 'Fällig in')} {diffDays}d
          </span>
        );
      case 'inactive': 
        return (
          <span className="bg-surface-hover text-text-muted px-2.5 py-0.5 rounded-full text-[10px] font-bold border border-surface-border">
            {_t('غير نشط', 'Inactive', 'Inaktiv')}
          </span>
        );
      default: 
        return (
          <span className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 px-2.5 py-0.5 rounded-full text-[10px] font-black flex items-center gap-1 border border-emerald-500/20">
            <CheckCircle2 className="w-3 h-3" /> {_t('مستقبلي', 'Upcoming', 'Anstehend')}
          </span>
        );
    }
  };

  return (
    <div className="space-y-3 pb-8 animate-in fade-in">
      
      {/* Summary Header */}
      <div className="bg-surface border border-surface-border rounded-xl p-3 sm:p-3.5 shadow-2xs">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5 mb-1">
              <Repeat className="w-3.5 h-3.5 text-primary" />
              <h3 className="text-xs font-black uppercase tracking-wider text-text-main">
                {_t('الفواتير والمدفوعات المتكررة', 'Recurring Bills', 'Wiederkehrende Zahlungen')}
              </h3>
            </div>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span className="text-xl sm:text-2xl font-black text-text-main tracking-tight font-sans">
                {summary.totalMonthlyCost.toLocaleString('en-US')}
              </span>
              <span className="text-xs font-bold text-text-muted">
                EGP / {_t('شهرياً', 'Month', 'Monat')}
              </span>
            </div>
            {summary.otherMonthly.map(entry => (
              <div key={entry.currency} className="text-[11px] font-bold text-text-muted font-sans">
                + {entry.total.toLocaleString('en-US')} {entry.currency} / {_t('شهرياً', 'Month', 'Monat')}
              </div>
            ))}
          </div>

          <button 
            onClick={() => {
              setEditingRecurring(undefined);
              setIsAddModalOpen(true);
            }}
            className="min-h-11 px-3 py-1.5 bg-primary text-white rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1 shadow-2xs hover:bg-primary-hover cursor-pointer shrink-0 active:scale-95"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{_t('إضافة فاتورة', 'Add Bill', 'Hinzufügen')}</span>
          </button>
        </div>

        {/* Mini Stats */}
        <div className="grid grid-cols-3 gap-2 mt-2.5 pt-2.5 border-t border-surface-border text-center">
          <div>
            <span className="text-[10px] text-text-muted block font-medium">{_t('نشط', 'Active', 'Aktive')}</span>
            <p className="font-black text-xs sm:text-sm text-text-main mt-0.5">{activeRecurring.filter(r => isFinanceRecurringActive(r) && !isFinanceRecurringEnded(r)).length}</p>
          </div>
          <div>
            <span className="text-[10px] text-text-muted block font-medium">{_t('استحقاق قريب', 'Due Soon', 'Bald fällig')}</span>
            <p className="font-black text-xs sm:text-sm text-blue-500 mt-0.5">{summary.dueSoon}</p>
          </div>
          <div>
            <span className="text-[10px] text-text-muted block font-medium">{_t('متأخرات', 'Overdue', 'Überfällig')}</span>
            <p className={`font-black text-xs sm:text-sm mt-0.5 ${summary.overdue > 0 ? 'text-rose-500' : 'text-text-main'}`}>{summary.overdue}</p>
          </div>
        </div>
      </div>

      {/* Recurring Items List */}
      <div className="space-y-2">
        {activeRecurring.sort((a,b) => {
          const aStat = getStatus(a);
          const bStat = getStatus(b);
          const priority = { overdue: 0, today: 1, soon: 2, upcoming: 3, inactive: 4 };
          return (priority[aStat as keyof typeof priority] || 5) - (priority[bStat as keyof typeof priority] || 5);
        }).map(rec => {
          const cat = financeCategories.find(c => c.id === rec.categoryId);
          const acc = financeAccounts.find(a => a.id === rec.accountId);
          const status = getStatus(rec);
          
          const diffDays = rec.nextDueDate ? (calendarDayDiff(rec.nextDueDate) ?? 0) : 0;

          return (
            <div key={rec.id} className={`bg-surface border border-surface-border rounded-xl p-3 shadow-2xs relative hover:border-primary/40 transition-all ${payingId === rec.id ? 'min-h-[204px]' : ''}`}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-base bg-surface-hover shrink-0`}>
                    {cat?.icon || '🏷️'}
                  </div>
                  <div>
                    <h4 className="font-bold text-xs sm:text-sm text-text-main flex items-center gap-1.5">
                      {rec.name}
                      {rec.notificationsEnabled && <Bell className="w-3 h-3 text-primary opacity-80" />}
                    </h4>
                    <p className="text-[10px] text-text-muted flex items-center gap-1">
                      <span className="capitalize">{rec.frequency}</span> • {cat?.name || _t('بدون تصنيف', 'No Category', 'Keine Kategorie')}
                    </p>
                  </div>
                </div>
                
                <div className="flex items-center justify-between sm:justify-end gap-2">
                  <p className={`font-black text-sm sm:text-base font-sans ${financeRecurringType(rec) === 'income' ? 'text-emerald-500' : 'text-text-main'}`}>
                    {financeRecurringType(rec) === 'income' ? '+' : ''}{(money21(rec.amount)).toLocaleString('en-US')} {accountCurrencyOf(rec.accountId, financeAccounts)}
                  </p>
                  <div>
                    {getStatusBadge(status, diffDays)}
                  </div>
                </div>
              </div>

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1 border-t border-surface-border pt-2">
                <div className="flex flex-wrap items-center gap-2 text-[10px] text-text-muted font-medium min-w-0">
                  <div className="flex items-center gap-1">
                    <CalendarDays className="w-3 h-3" />
                    <span>{rec.nextDueDate ? fmtDate(rec.nextDueDate) : _t('غير محدد', 'Not set', 'Nicht festgelegt')}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <Wallet className="w-3 h-3" />
                    <span className="truncate max-w-[100px]">{acc?.name || _t('محذوف', 'Deleted', 'Gelöscht')}</span>
                  </div>
                  {/* N32: skipped overdue periods stay visible on the bill instead of vanishing. */}
                  {rec.skippedPeriods && rec.skippedPeriods.length > 0 && (
                    <span className="text-amber-600 dark:text-amber-400 font-bold flex items-center gap-1.5">
                      {_t(
                        `${rec.skippedPeriods.length} فترات متأخرة غير مدفوعة (${skippedPeriodsTotal(rec).toLocaleString('en-US')} ${accountCurrencyOf(rec.accountId, financeAccounts)})`,
                        `${rec.skippedPeriods.length} unpaid skipped periods (${skippedPeriodsTotal(rec).toLocaleString('en-US')} ${accountCurrencyOf(rec.accountId, financeAccounts)})`,
                        `${rec.skippedPeriods.length} unbezahlte Zeiträume (${skippedPeriodsTotal(rec).toLocaleString('en-US')} ${accountCurrencyOf(rec.accountId, financeAccounts)})`
                      )}
                      <button
                        onClick={() => handlePaySkippedPeriod(rec)}
                        className="bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 text-[10px] font-black px-2 py-0.5 rounded-lg transition-colors cursor-pointer active:scale-95"
                        title={_t('دفع أقدم فترة متأخرة', 'Pay oldest skipped period', 'Ältesten Zeitraum bezahlen')}
                      >
                        {_t('دفع الأقدم', 'Pay oldest', 'Älteste zahlen')}
                      </button>
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  <button 
                    onClick={() => { setEditingRecurring(rec); setIsAddModalOpen(true); }}
                    className="w-11 h-11 shrink-0 flex items-center justify-center text-text-muted hover:text-text-main hover:bg-surface-hover rounded-lg transition-colors cursor-pointer"
                    title={_t('تعديل', 'Edit', 'Bearbeiten')}
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                  <button 
                    onClick={async () => {
                      // Team14: deleting a bill with unpaid skipped
                      // periods erases that debt — name it first.
                      const skippedTotal = skippedPeriodsTotal(rec);
                      const message = skippedTotal > 0
                        ? _t(`عليها فترات متأخرة غير مدفوعة بقيمة ${skippedTotal.toLocaleString('en-US')} ${accountCurrencyOf(rec.accountId, financeAccounts)} — حذفها سيمسح هذا الدين من التتبع. تأكيد الحذف؟`, `It has unpaid skipped periods totalling ${skippedTotal.toLocaleString('en-US')} ${accountCurrencyOf(rec.accountId, financeAccounts)} — deleting removes that debt from tracking. Confirm deletion?`, `Unbezahlte Zeiträume über ${skippedTotal.toLocaleString('en-US')} ${accountCurrencyOf(rec.accountId, financeAccounts)} werden mitgelöscht. Löschen bestätigen?`)
                        : _t('تأكيد حذف هذه المعاملة؟', 'Confirm deletion?', 'Löschen bestätigen?');
                      if (await inAppConfirm(message)) {
                        deleteFinanceRecurring(rec.id);
                      }
                    }}
                    className="w-11 h-11 shrink-0 flex items-center justify-center text-rose-500 hover:bg-rose-500/10 rounded-lg transition-colors cursor-pointer"
                    title={_t('حذف', 'Delete', 'Löschen')}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                  {status !== 'inactive' && (
                    <button
                      onClick={() => { setSelectedAccountId(''); setPayingId(rec.id); }}
                      className="bg-primary hover:bg-primary-hover text-white text-[11px] font-bold px-3 min-h-11 rounded-lg transition-all shadow-2xs ml-1 cursor-pointer active:scale-95"
                    >
                      {_t('دفع الآن', 'Pay', 'Zahlen')}
                    </button>
                  )}
                </div>
              </div>

              {/* Payment Confirmation Inline Panel */}
              {payingId === rec.id && (
                <div className="absolute inset-0 bg-surface/95 backdrop-blur-sm rounded-xl p-3 flex flex-col justify-center overflow-y-auto overscroll-contain border border-primary/30 z-10 animate-in fade-in zoom-in-95">
                  <h4 className="font-bold text-center text-text-main text-xs mb-2">
                    {_t('تأكيد دفع الفاتورة', 'Confirm Bill Payment', 'Zahlung bestätigen')}
                    <span className="block text-sm text-primary font-black mt-0.5 font-sans">{(money21(rec.amount)).toLocaleString('en-US')} {accountCurrencyOf(rec.accountId, financeAccounts)}</span>
                  </h4>
                  <div className="mb-2 max-w-xs mx-auto w-full">
                    <label className="block text-[10px] text-text-muted mb-0.5">{_t('حساب الدفع', 'Account', 'Konto')}</label>
                    <select
                      value={resolveFinanceAccountId(selectedAccountId || rec.accountId, financeAccounts)}
                      onChange={e => setSelectedAccountId(e.target.value)}
                      className="w-full min-h-11 px-2 py-1 bg-surface border border-surface-border rounded-lg text-xs font-bold focus:ring-1 focus:ring-primary outline-none"
                    >
                      {financeAccounts.filter(a => !isGone21(a) && (isActive21(a.isActive) || a.id === rec.accountId)).map(acc => (
                        <option key={acc.id} value={acc.id}>{acc.name} ({acc.currentBalance.toLocaleString('en-US')} {acc.currency})</option>
                      ))}
                    </select>
                  </div>
                  <div className="flex gap-1.5 max-w-xs mx-auto w-full">
                    <button
                      onClick={() => { setPayingId(null); setSelectedAccountId(''); }}
                      className="flex-1 min-h-11 py-1 bg-surface-hover hover:bg-surface-border text-text-main rounded-lg text-xs font-bold transition-colors cursor-pointer"
                    >
                      {_t('إلغاء', 'Cancel', 'Abbrechen')}
                    </button>
                    <button 
                      onClick={() => handleMarkPaid(rec)}
                      className="flex-1 min-h-11 py-1 bg-primary hover:bg-primary-hover text-white rounded-lg text-xs font-bold shadow-2xs transition-all cursor-pointer"
                    >
                      {_t('تأكيد الدفع', 'Confirm', 'Bestätigen')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
        
        {activeRecurring.length === 0 && (
          <div className="text-center py-8 bg-surface border border-surface-border border-dashed rounded-xl">
            <Repeat className="w-8 h-8 text-text-muted mx-auto mb-2 opacity-40" />
            <p className="text-text-main font-bold text-xs">{_t('لا توجد فواتير أو التزامات متكررة', 'No recurring payments', 'Keine wiederkehrenden Zahlungen')}</p>
            <p className="text-text-muted text-[10px] mt-0.5">{_t('أضف اشتراكاتك أو الإيجار لتتبعها بانتظام.', 'Add subscriptions or bills for easy tracking.', 'Fügen Sie monatliche Rechnungen hinzu.')}</p>
          </div>
        )}
      </div>

      {isAddModalOpen && (
        <AddFinanceRecurringModal 
          onClose={() => setIsAddModalOpen(false)}
          existingRecurring={editingRecurring}
        />
      )}
    </div>
  );
};
