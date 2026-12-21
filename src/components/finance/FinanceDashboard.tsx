import React, { useState, useMemo } from 'react';
import { fmtDate, normalizeDateToISO } from '../../utils/timeUtils'; // R23R24
import { useApp } from '../../context/AppContext';
import { 
  Edit3, Plus, Target, Users, ArrowRightLeft, TrendingUp, TrendingDown, 
  ArrowDownLeft, ArrowUpRight, Tag, Landmark, CreditCard, ChevronLeft, 
  CalendarDays, BarChart3
} from 'lucide-react';
import { 
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid 
} from 'recharts';
import { AddFinanceAccountModal } from './modals/AddFinanceAccountModal';
import { AddFinanceTransactionModal } from './modals/AddFinanceTransactionModal';
import { BalanceAdjustmentModal } from './modals/BalanceAdjustmentModal';
import { FinanceAccount } from '../../types';
import { FinanceCategoryManagerModal } from './modals/FinanceCategoryManagerModal';
import { calculateTodaysIncome, calculateStudentDueBannerTotals, calendarDayDiff, getSignedTransactionAmount, investmentCapitalBase, resolveTransactionDisplayAmount, sumAccountBalancesByCurrency, transactionCurrency, isKnownAccountTransaction, accountCurrencyOf, groupAmountsByCurrency, sortTransactionsByDateDesc, resolveInstallmentRemainingAmount, isFinanceRecurringActive, financeRecurringType, isFinanceRecurringEnded, installmentBookAmount, isDeletedFinanceRecord } from '../../services/financeService'; // R23R24
import { calculateDuePaymentCycles, calculateMonthlyIncomeForecast } from '../../utils/paymentUtils';
import { BankCard } from './BankCard';
import { dedupeInvestmentPeriodTransactions } from './FinanceAccounts';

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


/**
 * R23R23: typed monthly goal. parseFloat('30,000') saved a 30 EGP
 * goal and Arabic digits saved nothing. Grouped/Arabic input reads
 * as typed; empty/0 clears (0); junk/negative/Infinity is null —
 * keep the old goal, never invent one.
 */
export function resolveMonthlyGoalInput(raw: unknown): number | null {
  if (typeof raw !== 'string' && typeof raw !== 'number') return null;
  let t = String(raw)
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/٫/g, '.').trim();
  if (!t) return 0;
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/,/g, '');
  else if (/^\d+,\d{1,2}$/.test(t)) t = t.replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  const val = Number(t);
  return Number.isFinite(val) ? val : null;
}


/**
 * R23R24: the Cairo calendar month a finance transaction belongs
 * to, 'YYYY-MM' or ''. The old YYYY-MM prefix shortcut counted
 * invalid dates ('2026-12-99', '2026-123') and zoned timestamps on
 * their UTC month, variant dates (01/12/2026, Arabic digits) took
 * a second rule, and a non-string date crashed .startsWith.
 * One normalizer (normalizeDateToISO) decides every spelling.
 */
export function financeTxMonthKey(tx: { date?: unknown } | null | undefined): string {
  if (!tx || typeof tx.date !== 'string') return '';
  const iso = normalizeDateToISO(tx.date);
  return iso ? iso.slice(0, 7) : '';
}

/**
 * R23R24: EGP headline transactions for one month — live rows
 * only (every tombstone spelling out, deleted:'false' in),
 * known-account only (FIX165 ghost money), duplicate sync rows
 * (same trimmed id) once. Shared by this-month and the chart so
 * the two can never bucket a variant date differently.
 */
export function selectFinanceMonthTransactions(
  transactions: any[], accounts: any[], year: number, monthIndex: number,
): any[] {
  const key = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
  const seenIds = new Set<string>();
  return (transactions || []).filter(tx => {
    if (!tx || isDeletedFinanceRecord(tx)) return false;
    if (!isKnownAccountTransaction(tx, accounts)) return false;
    if (transactionCurrency(tx, accounts) !== 'EGP') return false;
    if (financeTxMonthKey(tx) !== key) return false;
    if (tx.id) {
      const id = String(tx.id).trim();
      if (seenIds.has(id)) return false;
      seenIds.add(id);
    }
    return true;
  });
}

interface FinanceDashboardProps {
  onNavigateTab?: (tab: 'dashboard' | 'accounts' | 'investments' | 'transactions' | 'student-payments' | 'recurring' | 'installments') => void;
}

export const FinanceDashboard: React.FC<FinanceDashboardProps> = ({ onNavigateTab }) => {
  const { 
    _t, profile, updateProfile, financeAccounts, financeTransactions, 
    financeRecurring, financeInstallments, financeCategories,
    students, groups, lessons, payments
  } = useApp();
  
  const [isEditingGoal, setIsEditingGoal] = useState(false);
  const [goalInput, setGoalInput] = useState(profile.monthlyIncomeGoal?.toString() || '');
  
  // Quick action modals
  const [txModalType, setTxModalType] = useState<'income' | 'expense' | 'transfer' | null>(null);
  const [isCategoryManagerOpen, setIsCategoryManagerOpen] = useState(false);

  // Accounts Management
  const [isAddAccountModalOpen, setIsAddAccountModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<FinanceAccount | undefined>();
  const [adjustingAccount, setAdjustingAccount] = useState<FinanceAccount | undefined>();
  const [viewingTxsAccountId, setViewingTxsAccountId] = useState<string | null>(null);

  const now = useMemo(() => new Date(), []);
  const currentMonth = now.getMonth();
  const currentYear = now.getFullYear();

  // --------------------------------------------------------------------------
  // 0. STUDENT PAYMENTS DUE CALCULATION (FOR CONDITIONAL SHORTCUT)
  // --------------------------------------------------------------------------
  const dueCycles = useMemo(() => {
    return calculateDuePaymentCycles(students, groups, lessons, payments);
  }, [students, groups, lessons, payments]);

  const { totalStudentsNeedingPayment, totalAmountDueFromStudents } = useMemo(() => {
    return calculateStudentDueBannerTotals(dueCycles, payments);
  }, [dueCycles, payments]);

  // --------------------------------------------------------------------------
  // 0.5 MONTHLY INCOME FORECAST (I5 — DISPLAY ONLY)
  // Due payment cycles grouped by the month their cycle completed.
  // Pure aggregation — never changes any payment record or status.
  // --------------------------------------------------------------------------
  const incomeForecast = useMemo(() => {
    return calculateMonthlyIncomeForecast(dueCycles);
  }, [dueCycles]);

  const forecastTotal = useMemo(() => {
    return incomeForecast.reduce((sum, m) => sum + m.totalAmount, 0);
  }, [incomeForecast]);

  const forecastMonthLabel = (year: number, month: number): string => {
    const monthNamesAr = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
    const monthNamesEn = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const monthNamesDe = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
    return `${_t(monthNamesAr[month], monthNamesEn[month], monthNamesDe[month])} ${year}`;
  };

  // --------------------------------------------------------------------------
  // FINANCIAL CALCULATIONS (THIS MONTH)
  // --------------------------------------------------------------------------
  const thisMonthTransactions = useMemo(
    () => selectFinanceMonthTransactions(financeTransactions, financeAccounts, currentYear, currentMonth),
    [financeTransactions, financeAccounts, currentMonth, currentYear]); // R23R24

  const incomeThisMonth = useMemo(() => {
    // Review20 #3: a return minted on two devices before sync counts
    // once here, exactly as it does in the account balance.
    return dedupeInvestmentPeriodTransactions(thisMonthTransactions)
      .filter(tx => normTok21(tx.type) === 'income' || normTok21(tx.type) === 'investment_return')
      .reduce((acc, tx) => acc + (money21(tx.amount)), 0);
  }, [thisMonthTransactions]);

  const expensesThisMonth = useMemo(() => {
    return thisMonthTransactions
      .filter(tx => normTok21(tx.type) === 'expense')
      .reduce((acc, tx) => acc + (money21(tx.amount)), 0);
  }, [thisMonthTransactions]);

  const netThisMonth = incomeThisMonth - expensesThisMonth;
  // L19 (2026-12-06): no invented goal — when the teacher never set one,
  // there is no goal (0) and no fake progress percent. The old fallback
  // made an unset goal look like a thirty-thousand EGP target.
  const currentGoal = money21(profile.monthlyIncomeGoal);
  const progressPercent = currentGoal > 0 ? Math.min(100, Math.round((incomeThisMonth / currentGoal) * 100)) : 0;
  const todaysIncome = calculateTodaysIncome(financeTransactions, financeAccounts);

  const activeAccounts = financeAccounts.filter(a => !isDeletedFinanceRecord(a)); // R23R24

  // #4: headline totals are EGP only; other currencies total
  // separately (no invented FX rate) and list under the headline.
  const isEgp = (acc: FinanceAccount) => String(acc.currency || 'EGP').trim().toUpperCase() === 'EGP';
  const accountAssetValue = (acc: FinanceAccount): number => {
    if (normTok21(acc.type) === 'credit') return 0;
    if (normTok21(acc.type) === 'investment') {
      const current = acc.currentBalance !== undefined && acc.currentBalance !== null && typeof acc.currentBalance !== 'boolean' ? money21(acc.currentBalance) : null;
      if (current !== null) return current;
      return investmentCapitalBase(acc) // Review19 #2: recorded 0 stays 0
        + (money21(acc.totalContributions)) + (money21(acc.accumulatedReturns));
    }
    return money21(acc.currentBalance);
  };
  const egpAccounts = activeAccounts.filter(isEgp);
  const totalCardsBalance = egpAccounts.reduce((sum, acc) => {
    if (normTok21(acc.type) === 'credit') return sum;
    return sum + (money21(acc.currentBalance));
  }, 0);
  const totalAssets = egpAccounts.reduce((sum, acc) => sum + accountAssetValue(acc), 0);
  const totalDebt = egpAccounts
    .filter(a => normTok21(a.type) === 'credit')
    .reduce((sum, acc) => sum + (money21(acc.currentBalance)), 0);
  const netWorth = totalAssets - totalDebt;
  const otherCurrencyNet = sumAccountBalancesByCurrency(
    activeAccounts.filter(acc => !isEgp(acc)),
    acc => normTok21(acc.type) === 'credit' ? -(money21(acc.currentBalance)) : accountAssetValue(acc)
  ).filter(entry => entry.total !== 0);

  // Upcoming Obligations (Bills & Installments due within next 7 days)
  // G7 (sixth-pass 2026-12-07): the old filter admitted `diff <= 7` with no
  // lower bound, so an overdue installment (diff < 0, stuck in the past
  // because installments advance only one period per payment) counted as
  // "upcoming" forever and inflated the amount. Overdue items now live in
  // their own bucket and get their own line below.
  const upcomingDues = useMemo(() => {
    let count = 0;
    let overdueCount = 0;
    // Review 15 #4: EGP amounts headline; other currencies separately.
    const upcomingEntries: { currency: string; amount: number }[] = [];
    const overdueEntries: { currency: string; amount: number }[] = [];

    financeInstallments.filter(i => !isDeletedFinanceRecord(i)).forEach(inst => {
      // #3: remaining debt counts even under a stale 'completed'.
      const remaining = resolveInstallmentRemainingAmount(inst);
      if (remaining <= 0) return;
      const dueDateStr = inst.nextDueDate || inst.firstDueDate;
      if (dueDateStr) {
        // Review17 #17: calendar-day diff — UTC/local midnight mixing
        // pushed a due date exactly 7 days out to diff 8.
        const diff = calendarDayDiff(dueDateStr) ?? Number.POSITIVE_INFINITY;
        // F16: next due is the smaller final remainder when remaining
        // (incl. the derived fallback above) is under one installment.
        // Team14: book-amount helper — a 0-amount legacy plan dues
        // its remainder, not 0.
        const nextDue = installmentBookAmount(money21(inst.installmentAmount), remaining,
          (money21(inst.paidInstallments)) + 1 >= (money21(inst.totalInstallments) || 1));
        const entry = { currency: accountCurrencyOf(inst.accountId, financeAccounts), amount: nextDue };
        if (diff >= 0 && diff <= 7) {
          count++;
          upcomingEntries.push(entry);
        } else if (diff < 0) {
          overdueCount++;
          overdueEntries.push(entry);
        }
      }
    });

    // Team14: typeless legacy bills are expenses (pay path defaults
    // them so); ended bills (next period past endDate) are not due.
    financeRecurring.filter(r => isFinanceRecurringActive(r) && financeRecurringType(r) === 'expense' && !isFinanceRecurringEnded(r)).forEach(rec => {
      const dueDateStr = rec.nextDueDate || rec.startDate;
      if (dueDateStr) {
        const diff = calendarDayDiff(dueDateStr) ?? Number.POSITIVE_INFINITY;
        const entry = { currency: accountCurrencyOf(rec.accountId, financeAccounts), amount: money21(rec.amount) };
        if (diff >= 0 && diff <= 7) {
          count++;
          upcomingEntries.push(entry);
        } else if (diff < 0) {
          overdueCount++;
          overdueEntries.push(entry);
        }
      }
    });

    const upcomingByCurrency = groupAmountsByCurrency(upcomingEntries);
    const overdueByCurrency = groupAmountsByCurrency(overdueEntries);
    return {
      count,
      amount: upcomingByCurrency.find(e => e.currency === 'EGP')?.total || 0,
      otherAmount: upcomingByCurrency.filter(e => e.currency !== 'EGP' && e.total !== 0),
      overdueCount,
      overdueAmount: overdueByCurrency.find(e => e.currency === 'EGP')?.total || 0,
      otherOverdueAmount: overdueByCurrency.filter(e => e.currency !== 'EGP' && e.total !== 0)
    };
  }, [financeInstallments, financeRecurring, financeAccounts]);

  // --------------------------------------------------------------------------
  // LAST 6 MONTHS DATA FOR THE BAR CHART
  // --------------------------------------------------------------------------
  const last6MonthsData = useMemo(() => {
    const result = [];
    const monthNamesAr = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
    const monthNamesEn = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const monthNamesDe = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const y = d.getFullYear();
      const m = d.getMonth();
      const prefix = `${y}-${String(m + 1).padStart(2, '0')}`;
      
      const label = _t(
        `${monthNamesAr[m]}`,
        `${monthNamesEn[m]}`,
        `${monthNamesDe[m]}`
      );

      const monthTxs = selectFinanceMonthTransactions(financeTransactions, financeAccounts, y, m); // R23R24

      // Review20 #3: period-key duplicates count once (see above).
      const income = dedupeInvestmentPeriodTransactions(monthTxs)
        .filter(tx => normTok21(tx.type) === 'income' || normTok21(tx.type) === 'investment_return')
        .reduce((sum, tx) => sum + (money21(tx.amount)), 0);

      const expense = monthTxs
        .filter(tx => normTok21(tx.type) === 'expense')
        .reduce((sum, tx) => sum + (money21(tx.amount)), 0);

      result.push({
        key: prefix,
        month: label,
        income,
        expense,
        net: income - expense,
      });
    }
    return result;
  }, [financeTransactions, financeAccounts, now, _t]);

  const sixMonthTotals = useMemo(() => {
    const totalInc = last6MonthsData.reduce((sum, item) => sum + item.income, 0);
    const totalExp = last6MonthsData.reduce((sum, item) => sum + item.expense, 0);
    return { totalInc, totalExp, net: totalInc - totalExp };
  }, [last6MonthsData]);

  // Top Expense Categories This Month
  const categoryExpenses = useMemo(() => {
    const map: Record<string, number> = {};
    thisMonthTransactions.filter(t => normTok21(t.type) === 'expense').forEach(tx => {
      const catId = tx.categoryId || 'uncategorized';
      map[catId] = (map[catId] || 0) + (money21(tx.amount));
    });
    return Object.entries(map).map(([catId, amount]) => {
      const cat = financeCategories.find(c => c.id === catId);
      return {
        id: catId,
        name: cat?.name || _t('بدون تصنيف', 'Uncategorized', 'Ohne Kategorie'),
        icon: cat?.icon || '🏷️',
        amount,
        percent: expensesThisMonth > 0 ? Math.round((amount / expensesThisMonth) * 100) : 0
      };
    }).sort((a, b) => b.amount - a.amount).slice(0, 3);
  }, [thisMonthTransactions, financeCategories, expensesThisMonth, _t]);

  const handleSaveGoal = () => {
    // Team14: Infinity saved as a goal; clearing the field must
    // clear the goal instead of silently keeping the old one.
    // R23R23: grouped/Arabic-digit input reads as typed.
    const val = resolveMonthlyGoalInput(goalInput);
    if (val !== null) updateProfile({ monthlyIncomeGoal: val });
    setIsEditingGoal(false);
  };

  const accountTxs = sortTransactionsByDateDesc(financeTransactions.filter(tx => !isDeletedFinanceRecord(tx) && (String(tx.accountId || '').trim() === String(viewingTxsAccountId || '').trim() || String(tx.toAccountId || '').trim() === String(viewingTxsAccountId || '').trim())));
  // Review16 #27: "recent" means newest by DATE — raw array order is
  // insertion/sync order, so a backdated or synced tx displaced newer ones.
  const recentTxs = sortTransactionsByDateDesc(financeTransactions.filter(tx => !isDeletedFinanceRecord(tx))).slice(0, 5);

  // Custom Chart Tooltip
  const CustomChartTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      const incomeVal = payload.find((p: any) => p.dataKey === 'income')?.value || 0;
      const expenseVal = payload.find((p: any) => p.dataKey === 'expense')?.value || 0;
      const netVal = incomeVal - expenseVal;
      return (
        <div className="bg-surface/95 backdrop-blur-md border border-surface-border p-3 rounded-2xl shadow-xl text-xs space-y-1.5 min-w-[160px] z-50">
          <p className="font-extrabold text-text-main border-b border-surface-border pb-1">{label}</p>
          <div className="flex items-center justify-between text-emerald-500 font-bold gap-3">
            <span>{_t('الدخل', 'Income', 'Einkommen')}:</span>
            <span className="font-sans font-black">+{incomeVal.toLocaleString('en-US')} EGP</span>
          </div>
          <div className="flex items-center justify-between text-rose-500 font-bold gap-3">
            <span>{_t('المصروف', 'Expense', 'Ausgaben')}:</span>
            <span className="font-sans font-black">-{expenseVal.toLocaleString('en-US')} EGP</span>
          </div>
          <div className={`flex items-center justify-between font-black pt-1.5 border-t border-surface-border gap-3 ${netVal >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
            <span>{_t('الصافي', 'Net', 'Saldo')}:</span>
            <span className="font-sans">{netVal >= 0 ? '+' : ''}{netVal.toLocaleString('en-US')} EGP</span>
          </div>
        </div>
      );
    }
    return null;
  };

  if (viewingTxsAccountId) {
    const account = financeAccounts.find(a => a.id === viewingTxsAccountId);
    return (
      <div className="space-y-4 animate-in fade-in pb-16">
        <div className="flex items-center justify-between">
          <h3 className="font-extrabold text-text-main text-base">{_t('معاملات الحساب', 'Account Transactions', 'Kontotransaktionen')} - {account?.name}</h3>
          <button 
            onClick={() => setViewingTxsAccountId(null)} 
            className="px-3.5 py-1.5 bg-surface-hover hover:bg-surface-border rounded-xl text-xs font-bold transition-colors cursor-pointer"
          >
            {_t('رجوع', 'Back', 'Zurück')}
          </button>
        </div>
        <div className="bg-surface border border-surface-border rounded-2xl divide-y divide-surface-border overflow-hidden shadow-2xs">
          {accountTxs.length > 0 ? accountTxs.map(tx => {
            // S8-134: one signed-amount rule (investment_return and
            // adjustments included, credit mirrored) — the old
            // income/transfer-in-only check showed returns as negative
            // and a negative adjustment as '--x'.
            const signed = getSignedTransactionAmount(tx, viewingTxsAccountId, account?.type);
            return (
            <div key={tx.id} className="p-3.5 flex justify-between items-center hover:bg-surface-hover/50 transition-colors">
              <div>
                <p className="text-sm font-bold text-text-main">{tx.note || tx.type}</p>
                <p className="text-xs text-text-muted">{fmtDate(tx.date)}</p>
              </div>
              <span className={`text-sm font-black font-sans ${signed >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                {signed > 0 ? '+' : ''}{signed.toLocaleString('en-US')} {String(account?.currency || 'EGP').trim().toUpperCase()}
              </span>
            </div>
            );
          }) : (
            <div className="p-8 text-center text-xs text-text-muted">{_t('لا توجد معاملات مسجلة', 'No transactions found', 'Keine Transaktionen')}</div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2.5 sm:space-y-3 animate-in fade-in pb-10">
      
      {/* ------------------------------------------------------------------ */}
      {/* 0. SHORTCUT BANNER: STUDENT PAYMENTS (CONDITIONAL: ONLY IF DUE)   */}
      {/* ------------------------------------------------------------------ */}
      {totalStudentsNeedingPayment > 0 && (
        <div 
          onClick={() => onNavigateTab?.('student-payments')}
          className="bg-primary/10 hover:bg-primary/15 border border-primary/25 rounded-xl p-2.5 sm:p-3 flex items-center justify-between gap-3 cursor-pointer transition-all shadow-2xs group"
        >
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-primary/20 text-primary flex items-center justify-center shrink-0">
              <Users className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                <h4 className="font-bold text-xs sm:text-sm text-text-main group-hover:text-primary transition-colors">
                  {_t('مستحقات طلاب بحاجة إلى تحصيل', 'Student Payments Due', 'Fällige Schülerzahlungen')}
                </h4>
              </div>
              <p className="text-[11px] text-text-muted mt-0.5">
                {totalStudentsNeedingPayment} {_t('طلاب لديهم حصص أو دورات مكتملة', 'students awaiting payment', 'ausstehende Zahlungen')}
                {' • '}
                <span className="font-bold text-primary font-sans">{totalAmountDueFromStudents.toLocaleString('en-US')} EGP</span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 text-[11px] font-bold text-primary bg-primary/15 px-2.5 py-1 rounded-lg shrink-0 group-hover:bg-primary group-hover:text-white transition shadow-2xs">
            <span>{_t('تحصيل', 'Collect', 'Kassieren')}</span>
            <ChevronLeft className="w-3.5 h-3.5 rtl:rotate-0 ltr:rotate-180" />
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* 1. TOTAL NET WORTH & ASSETS HERO SUMMARY                           */}
      {/* ------------------------------------------------------------------ */}
      <div className="bg-surface border border-surface-border rounded-xl p-3 sm:p-3.5 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-text-muted uppercase tracking-wider">
              <Landmark className="w-3.5 h-3.5 text-primary" />
              <span>{_t('إجمالي الرصيد وصافي الثروة', 'Total Net Worth & Balance', 'Gesamtes Nettovermögen')}</span>
            </div>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-2xl sm:text-3xl font-black text-text-main font-sans tracking-tight">
                {netWorth.toLocaleString('en-US')}
              </span>
              <span className="text-xs font-bold text-text-muted">EGP</span>
            </div>
            {otherCurrencyNet.length > 0 && (
              <div className="text-[11px] font-bold text-text-muted mt-0.5">
                {otherCurrencyNet.map(entry => `${entry.total.toLocaleString('en-US')} ${entry.currency}`).join(' • ')}
              </div>
            )}

            {/* Asset Breakdown Badges */}
            <div className="flex flex-wrap items-center gap-2 mt-2 text-xs">
              <div className="inline-flex items-center gap-1 bg-surface-hover/70 px-2 py-0.5 rounded-md border border-surface-border text-text-muted">
                <CreditCard className="w-3 h-3 text-primary" />
                <span>{_t('البطاقات والحسابات:', 'Cards & Accounts:', 'Konten:')}</span>
                <strong className="text-text-main font-sans">{totalCardsBalance.toLocaleString('en-US')} EGP</strong>
              </div>
              {totalDebt > 0 && (
                <div className="inline-flex items-center gap-1 bg-rose-500/10 px-2 py-0.5 rounded-md border border-rose-500/20 text-rose-600 dark:text-rose-400">
                  <span>{_t('ائتمان:', 'Credit:', 'Kredit:')}</span>
                  <strong className="font-sans">-{totalDebt.toLocaleString('en-US')} EGP</strong>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* 1.5 MONTHLY GOAL CARD                                             */}
      {/* ------------------------------------------------------------------ */}
      <div className="bg-surface border border-surface-border rounded-xl p-2 sm:p-2.5 shadow-2xs">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-1.5">
            <Target className="w-3.5 h-3.5 text-primary" />
            <h3 className="text-xs font-black text-text-main uppercase tracking-wider">{_t('الهدف المالي الشهري', 'Monthly Goal', 'Monatsziel')}</h3>
          </div>
          {profile.financeStreak && profile.financeStreak > 0 ? (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400">
              🔥 {profile.financeStreak} {_t('يوم متتالي', 'day streak', 'Tage')}
            </span>
          ) : null}
        </div>
        
        {isEditingGoal ? (
          <div className="flex items-center gap-2 mb-2">
            <input
              type="number"
              value={goalInput}
              onChange={e => setGoalInput(e.target.value)}
              className="flex-1 min-w-0 min-h-11 px-3 py-1.5 bg-surface-hover border border-surface-border rounded-lg text-xs font-bold text-text-main focus:outline-none focus:ring-1 focus:ring-primary"
              autoFocus
            />
            <button onClick={handleSaveGoal} className="min-h-11 px-3 py-1.5 bg-primary text-white text-xs font-bold rounded-lg cursor-pointer shadow-2xs shrink-0">
              {_t('حفظ', 'Save', 'Speichern')}
            </button>
            <button onClick={() => setIsEditingGoal(false)} className="min-h-11 px-2.5 py-1.5 bg-surface-hover text-text-muted text-xs font-bold rounded-lg cursor-pointer shrink-0">
              {_t('إلغاء', 'Cancel', 'Abbrechen')}
            </button>
          </div>
        ) : (
          <div className="flex items-end justify-between mb-2 cursor-pointer group" onClick={() => setIsEditingGoal(true)}>
            <div>
              <div className="text-lg sm:text-xl font-black text-text-main font-sans tracking-tight">
                {incomeThisMonth.toLocaleString('en-US')} {currentGoal > 0 && (<span className="text-xs text-text-muted font-bold">/ {currentGoal.toLocaleString('en-US')} EGP</span>)}
              </div>
              <div className="text-[11px] font-medium text-primary mt-0.5 flex items-center gap-1 group-hover:underline">
                {currentGoal > 0 ? (
                  <><span>{progressPercent}% {_t('منجز', 'completed', 'erreicht')}</span>
                  <Edit3 className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity" /></>
                ) : (
                  <><span>{_t('لم يتم تحديد هدف بعد — اضغط لتحديد هدف', 'No goal set — tap to set one', 'Kein Ziel festgelegt – tippen, um eines zu setzen')}</span>
                  <Edit3 className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity" /></>
                )}
              </div>
            </div>
            <div className="text-end">
              <div className="text-[10px] text-text-muted">{_t("دخل اليوم", "Today", "Heute")}</div>
              <div className="text-xs sm:text-sm font-black text-emerald-500 font-sans">+{todaysIncome.toLocaleString('en-US')} EGP</div>
            </div>
          </div>
        )}

        <div className="h-1.5 w-full bg-surface-hover rounded-full overflow-hidden">
          <div 
            className={`h-full transition-all duration-700 ${progressPercent >= 100 ? 'bg-emerald-500' : 'bg-primary'}`}
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* 2. ACTIVE CARDS                                                    */}
      {/* ------------------------------------------------------------------ */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5">
              <CreditCard className="w-3.5 h-3.5 text-primary" />
              <h3 className="text-xs font-black text-text-main uppercase tracking-wider">
                {_t('البطاقات والحسابات', 'Cards & Accounts', 'Konten')}
              </h3>
            </div>
            {/* Total Balance Badge */}
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-surface border border-surface-border rounded-full text-xs shadow-2xs">
              <span className="text-[10px] font-bold text-text-muted">{_t('الإجمالي:', 'Total:', 'Gesamt:')}</span>
              <span className="font-black text-text-main font-sans">
                {totalCardsBalance.toLocaleString('en-US')} EGP
              </span>
            </div>
          </div>

          {/* Quick Add Buttons */}
          <div className="flex items-center gap-1.5">
            <button 
              onClick={() => { setEditingAccount(undefined); setIsAddAccountModalOpen(true); }}
              className="flex items-center gap-1 min-h-11 px-2.5 py-1 bg-surface hover:bg-surface-hover border border-surface-border text-primary rounded-lg text-xs font-bold transition cursor-pointer shadow-2xs active:scale-95"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{_t('إضافة بطاقة', 'Add Card', 'Karte')}</span>
            </button>
          </div>
        </div>

        {activeAccounts.length === 0 ? (
          <div className="flex overflow-x-auto snap-x snap-mandatory gap-2.5 pb-2 pt-1 hide-scrollbar w-full scroll-smooth">
            <div className="w-[2vw] sm:hidden shrink-0" />

            {/* Quick Starter Card 1: Add Bank/Cash Card */}
            <div 
              onClick={() => { setEditingAccount(undefined); setIsAddAccountModalOpen(true); }}
              className="snap-center shrink-0 w-[85vw] sm:w-[340px] aspect-[1.586/1] rounded-2xl border-2 border-dashed border-primary/30 hover:border-primary/60 bg-primary/5 hover:bg-primary/10 p-5 flex flex-col justify-between cursor-pointer transition-all duration-200 group text-center select-none shadow-2xs"
            >
              <div className="flex justify-between items-start">
                <div className="w-9 h-9 rounded-xl bg-primary/15 text-primary flex items-center justify-center group-hover:scale-105 transition-transform">
                  <CreditCard className="w-5 h-5" />
                </div>
                <span className="text-[10px] font-bold text-primary bg-primary/10 px-2 py-0.5 rounded-md">
                  {_t('حساب مالي', 'Account', 'Konto')}
                </span>
              </div>
              <div className="space-y-1 my-auto">
                <h4 className="font-black text-sm text-text-main group-hover:text-primary transition-colors">
                  {_t('+ إضافة أول بطاقة أو حساب', '+ Add First Card / Account', '+ Erstes Konto hinzufügen')}
                </h4>
                <p className="text-[11px] text-text-muted">
                  {_t('خزينة كاش، محفظة إلكترونية، أو حساب بنكي', 'Cash, wallet, or bank account', 'Bargeld, Wallet oder Bankkonto')}
                </p>
              </div>
              <div className="text-[11px] font-bold text-primary flex items-center justify-center gap-1">
                <span>{_t('إضافة الآن', 'Add Now', 'Jetzt hinzufügen')}</span>
                <Plus className="w-3.5 h-3.5" />
              </div>
            </div>

            <div className="w-[2vw] sm:hidden shrink-0" />
          </div>
        ) : (
          <div className="flex overflow-x-auto snap-x snap-mandatory gap-2.5 pb-2 pt-1 hide-scrollbar w-full scroll-smooth">
            <div className="w-[2vw] sm:hidden shrink-0" />
            
            {/* Bank Cards */}
            {activeAccounts.map(account => (
              <div key={account.id} className="snap-center shrink-0 w-[85vw] sm:w-[340px]">
                <BankCard
                  account={account}
                  size="sm"
                  actionButtonLabel={_t('العمليات', 'Txs', 'Txs')}
                  onActionButtonClick={() => setViewingTxsAccountId(account.id)}
                />
              </div>
            ))}

            <div className="w-[2vw] sm:hidden shrink-0" />
          </div>
        )}
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* 3. QUICK ACTION BUTTONS                                            */}
      {/* ------------------------------------------------------------------ */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <button 
          onClick={() => setTxModalType('income')}
          className="flex items-center justify-center gap-1.5 min-h-11 py-2 px-2.5 bg-surface hover:bg-surface-hover border border-surface-border text-emerald-600 dark:text-emerald-400 rounded-xl transition font-bold text-xs cursor-pointer active:scale-95 shadow-2xs"
        >
          <ArrowDownLeft className="w-3.5 h-3.5" />
          <span>{_t('تسجيل دخل', 'Income', 'Einkommen')}</span>
        </button>
        <button 
          onClick={() => setTxModalType('expense')}
          className="flex items-center justify-center gap-1.5 min-h-11 py-2 px-2.5 bg-surface hover:bg-surface-hover border border-surface-border text-rose-600 dark:text-rose-400 rounded-xl transition font-bold text-xs cursor-pointer active:scale-95 shadow-2xs"
        >
          <ArrowUpRight className="w-3.5 h-3.5" />
          <span>{_t('تسجيل مصروف', 'Expense', 'Ausgabe')}</span>
        </button>
        <button 
          onClick={() => setTxModalType('transfer')}
          className="flex items-center justify-center gap-1.5 min-h-11 py-2 px-2.5 bg-surface hover:bg-surface-hover border border-surface-border text-blue-600 dark:text-blue-400 rounded-xl transition font-bold text-xs cursor-pointer active:scale-95 shadow-2xs"
        >
          <ArrowRightLeft className="w-3.5 h-3.5" />
          <span>{_t('تحويل حسابات', 'Transfer', 'Überweisung')}</span>
        </button>
        <button 
          onClick={() => setIsCategoryManagerOpen(true)}
          className="flex items-center justify-center gap-1.5 min-h-11 py-2 px-2.5 bg-surface hover:bg-surface-hover border border-surface-border text-text-muted hover:text-text-main rounded-xl transition font-bold text-xs cursor-pointer active:scale-95 shadow-2xs"
        >
          <Tag className="w-3.5 h-3.5" />
          <span>{_t('التصنيفات', 'Categories', 'Kategorien')}</span>
        </button>
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* 4. TOTAL NET & FINANCIAL REPORTS IN LINES                         */}
      {/* ------------------------------------------------------------------ */}
      <div className="bg-surface border border-surface-border rounded-xl overflow-hidden shadow-2xs">
        <div className="p-2 sm:p-2.5 border-b border-surface-border flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Landmark className="w-3.5 h-3.5 text-primary" />
            <h3 className="font-black text-xs text-text-main uppercase tracking-wider">
              {_t('التقرير المالي والتدفق النقدي', 'Financial Breakdown & Cash Flow', 'Finanzübersicht')}
            </h3>
          </div>
          <span className="text-[11px] text-text-muted font-medium">
            {now.toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}
          </span>
        </div>

        <div className="divide-y divide-surface-border">
          
          {/* Line 1: Total Net Worth */}
          <div className="p-2 sm:p-2.5 flex items-center justify-between hover:bg-surface-hover/30 transition-colors">
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-lg bg-surface-hover text-primary flex items-center justify-center shrink-0">
                <Landmark className="w-3.5 h-3.5" />
              </div>
              <div>
                <h4 className="font-bold text-xs sm:text-sm text-text-main">
                  {_t('إجمالي صافي الثروة والأصول', 'Total Net Worth & Assets', 'Gesamtes Nettovermögen')}
                </h4>
                <p className="text-[10px] text-text-muted">
                  {activeAccounts.length} {_t('حسابات نشطة', 'active accounts', 'aktive Konten')}
                  {totalDebt > 0 && ` • ${_t('ائتمان', 'Credit', 'Kredit')}: ${totalDebt.toLocaleString('en-US')} EGP`}
                </p>
              </div>
            </div>
            <div className="text-end">
              <span className="text-sm sm:text-base font-black text-text-main font-sans">
                {netWorth.toLocaleString('en-US')}
              </span>
              <span className="text-[10px] font-bold text-text-muted ms-1">EGP</span>
            </div>
          </div>

          {/* Line 2: Income This Month */}
          <div className="p-2 sm:p-2.5 flex items-center justify-between hover:bg-surface-hover/30 transition-colors">
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-lg bg-emerald-500/10 text-emerald-500 flex items-center justify-center shrink-0">
                <ArrowDownLeft className="w-3.5 h-3.5" />
              </div>
              <div>
                <h4 className="font-bold text-xs sm:text-sm text-text-main">
                  {_t('إجمالي الدخل الشهري', 'Total Monthly Income', 'Gesamteinnahmen')}
                </h4>
                <p className="text-[10px] text-text-muted">
                  {thisMonthTransactions.filter(t => normTok21(t.type) === 'income' || normTok21(t.type) === 'investment_return').length} {_t('عمليات إيداع', 'records', 'Einnahmen')}
                  {todaysIncome > 0 && ` • ${_t('اليوم', 'Today', 'Heute')}: +${todaysIncome.toLocaleString('en-US')} EGP`}
                </p>
              </div>
            </div>
            <div className="text-end">
              <span className="text-sm sm:text-base font-black text-emerald-500 font-sans">
                +{incomeThisMonth.toLocaleString('en-US')}
              </span>
              <span className="text-[10px] font-bold text-emerald-500/80 ms-1">EGP</span>
            </div>
          </div>

          {/* Line 3: Expenses This Month */}
          <div className="p-2 sm:p-2.5 flex items-center justify-between hover:bg-surface-hover/30 transition-colors">
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-lg bg-rose-500/10 text-rose-500 flex items-center justify-center shrink-0">
                <ArrowUpRight className="w-3.5 h-3.5" />
              </div>
              <div>
                <h4 className="font-bold text-xs sm:text-sm text-text-main">
                  {_t('إجمالي المصروفات الشهرية', 'Total Monthly Expenses', 'Gesamtausgaben')}
                </h4>
                <p className="text-[10px] text-text-muted">
                  {thisMonthTransactions.filter(t => normTok21(t.type) === 'expense').length} {_t('عملية صرف', 'records', 'Ausgaben')}
                </p>
              </div>
            </div>
            <div className="text-end">
              <span className="text-sm sm:text-base font-black text-rose-500 font-sans">
                -{expensesThisMonth.toLocaleString('en-US')}
              </span>
              <span className="text-[10px] font-bold text-rose-500/80 ms-1">EGP</span>
            </div>
          </div>

          {/* Line 4: Net Flow This Month */}
          <div className="p-2 sm:p-2.5 flex items-center justify-between hover:bg-surface-hover/30 transition-colors">
            <div className="flex items-center gap-2.5">
              <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                netThisMonth >= 0 ? 'bg-emerald-500/10 text-emerald-500' : 'bg-rose-500/10 text-rose-500'
              }`}>
                {netThisMonth >= 0 ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
              </div>
              <div>
                <h4 className="font-bold text-xs sm:text-sm text-text-main">
                  {_t('صافي التدفق المالي للشهر', 'Monthly Net Cash Flow', 'Monatssaldo')}
                </h4>
                <p className="text-[10px] text-text-muted">
                  {currentGoal > 0 ? `${progressPercent}% ${_t('من الهدف', 'of goal', 'vom Ziel')}` : _t('لا يوجد هدف شهري محدد', 'No monthly goal set', 'Kein Monatsziel festgelegt')}
                </p>
              </div>
            </div>
            <div className="text-end">
              <span className={`text-sm sm:text-base font-black font-sans ${netThisMonth >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                {netThisMonth > 0 ? '+' : ''}{netThisMonth.toLocaleString('en-US')}
              </span>
              <span className={`text-[10px] font-bold ms-1 ${netThisMonth >= 0 ? 'text-emerald-500/80' : 'text-rose-500/80'}`}>EGP</span>
            </div>
          </div>

          {/* Line 5: Upcoming Dues */}
          {upcomingDues.count > 0 && (
            <div 
              onClick={() => onNavigateTab?.(financeInstallments.length > 0 ? 'installments' : 'recurring')}
              className="p-2 sm:p-2.5 flex items-center justify-between hover:bg-amber-500/5 transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-amber-500/10 text-amber-500 flex items-center justify-center shrink-0">
                  <CalendarDays className="w-3.5 h-3.5" />
                </div>
                <div>
                  <h4 className="font-bold text-xs sm:text-sm text-text-main group-hover:text-amber-600 transition-colors">
                    {_t('التزامات وفواتير مستحقة قريباً', 'Upcoming Obligations (7 days)', 'Anstehende Zahlungen')}
                  </h4>
                  <p className="text-[10px] text-text-muted">
                    {upcomingDues.count} {_t('فواتير أو أقساط', 'due items', 'fällige Posten')}
                  </p>
                </div>
              </div>
              <div className="text-end">
                <span className="text-sm sm:text-base font-black text-amber-500 font-sans">
                  {upcomingDues.amount.toLocaleString('en-US')}
                </span>
                <span className="text-[10px] font-bold text-amber-500/80 ms-1">EGP</span>
                {upcomingDues.otherAmount.map(entry => (
                  <div key={entry.currency} className="text-[10px] font-bold text-text-muted font-sans">+ {entry.total.toLocaleString('en-US')} {entry.currency}</div>
                ))}
              </div>
            </div>
          )}

          {/* Line 5b (G7): Overdue Obligations — kept out of the upcoming
              bucket above so a months-overdue installment is never again
              presented as "due soon". */}
          {upcomingDues.overdueCount > 0 && (
            <div
              onClick={() => onNavigateTab?.(financeInstallments.length > 0 ? 'installments' : 'recurring')}
              className="p-2 sm:p-2.5 flex items-center justify-between hover:bg-rose-500/5 transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-rose-500/10 text-rose-500 flex items-center justify-center shrink-0">
                  <CalendarDays className="w-3.5 h-3.5" />
                </div>
                <div>
                  <h4 className="font-bold text-xs sm:text-sm text-text-main group-hover:text-rose-600 transition-colors">
                    {_t('التزامات متأخرة', 'Overdue Obligations', 'Überfällige Zahlungen')}
                  </h4>
                  <p className="text-[10px] text-text-muted">
                    {upcomingDues.overdueCount} {_t('فواتير أو أقساط', 'due items', 'fällige Posten')}
                  </p>
                </div>
              </div>
              <div className="text-end">
                <span className="text-sm sm:text-base font-black text-rose-500 font-sans">
                  {upcomingDues.overdueAmount.toLocaleString('en-US')}
                </span>
                <span className="text-[10px] font-bold text-rose-500/80 ms-1">EGP</span>
                {upcomingDues.otherOverdueAmount.map(entry => (
                  <div key={entry.currency} className="text-[10px] font-bold text-text-muted font-sans">+ {entry.total.toLocaleString('en-US')} {entry.currency}</div>
                ))}
              </div>
            </div>
          )}

        </div>
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* 5. 6-MONTH COMPARISON BAR CHART (RECHARTS)                         */}
      {/* ------------------------------------------------------------------ */}
      <div className="bg-surface border border-surface-border rounded-xl p-2 sm:p-2.5 shadow-2xs space-y-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5">
            <BarChart3 className="w-3.5 h-3.5 text-primary" />
            <h3 className="font-black text-xs text-text-main uppercase tracking-wider">
              {_t('مقارنة الدخل والمصروفات (6 أشهر)', 'Income vs Expenses (6 Months)', 'Einnahmen vs Ausgaben')}
            </h3>
          </div>
          <div className="flex items-center gap-3 text-[11px] font-medium">
            <div className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
              <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block"></span>
              <span>{_t('الدخل', 'Income', 'Einkommen')}</span>
            </div>
            <div className="flex items-center gap-1 text-rose-600 dark:text-rose-400">
              <span className="w-2 h-2 rounded-full bg-rose-500 inline-block"></span>
              <span>{_t('المصروفات', 'Expenses', 'Ausgaben')}</span>
            </div>
          </div>
        </div>

        {/* Mini 6-Month Summary Header */}
        <div className="grid grid-cols-3 gap-2 py-1 border-b border-surface-border text-center">
          <div>
            <div className="text-[10px] text-text-muted">{_t('الدخل', 'Income', 'Einnahmen')}</div>
            <div className="text-xs font-black text-emerald-500 font-sans">+{sixMonthTotals.totalInc.toLocaleString('en-US')}</div>
          </div>
          <div>
            <div className="text-[10px] text-text-muted">{_t('المصروف', 'Expenses', 'Ausgaben')}</div>
            <div className="text-xs font-black text-rose-500 font-sans">-{sixMonthTotals.totalExp.toLocaleString('en-US')}</div>
          </div>
          <div>
            <div className="text-[10px] text-text-muted">{_t('الصافي', 'Net', 'Saldo')}</div>
            <div className={`text-xs font-black font-sans ${sixMonthTotals.net >= 0 ? 'text-primary' : 'text-rose-500'}`}>
              {sixMonthTotals.net >= 0 ? '+' : ''}{sixMonthTotals.net.toLocaleString('en-US')}
            </div>
          </div>
        </div>

        {/* Chart Render */}
        <div className="h-44 sm:h-48 w-full pt-1">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={last6MonthsData} margin={{ top: 6, right: 6, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} opacity={0.1} />
              <XAxis 
                dataKey="month" 
                tick={{ fontSize: 10, fill: 'currentColor', opacity: 0.6 }}
                tickLine={false}
                axisLine={false}
              />
              <YAxis 
                tick={{ fontSize: 9, fill: 'currentColor', opacity: 0.5 }}
                tickLine={false}
                axisLine={false}
                tickFormatter={(val) => val >= 1000 ? `${Math.round(val / 1000)}k` : val}
              />
              <Tooltip content={<CustomChartTooltip />} />
              <Bar 
                dataKey="income" 
                name={_t('الدخل', 'Income', 'Einkommen')} 
                fill="#10b981" 
                radius={[4, 4, 0, 0]} 
                maxBarSize={22}
              />
              <Bar 
                dataKey="expense" 
                name={_t('المصروفات', 'Expenses', 'Ausgaben')} 
                fill="#f43f5e" 
                radius={[4, 4, 0, 0]} 
                maxBarSize={22}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* 5.5 MONTHLY INCOME FORECAST (I5 — DUE STUDENT CYCLES BY MONTH)    */}
      {/* ------------------------------------------------------------------ */}
      {incomeForecast.length > 0 && (
        <div className="bg-surface border border-surface-border rounded-xl overflow-hidden shadow-2xs">
          <div
            onClick={() => onNavigateTab?.('student-payments')}
            className="p-2 sm:p-2.5 border-b border-surface-border flex items-center justify-between cursor-pointer hover:bg-surface-hover/30 transition-colors group"
          >
            <div className="flex items-center gap-1.5">
              <TrendingUp className="w-3.5 h-3.5 text-primary" />
              <h3 className="font-black text-xs text-text-main uppercase tracking-wider group-hover:text-primary transition-colors">
                {_t('توقّع الدخل الشهري', 'Monthly Income Forecast', 'Monatliche Einkommensprognose')}
              </h3>
            </div>
            <span className="text-[11px] text-text-muted font-medium">
              {_t('دورات مستحقة • للعرض فقط', 'Due cycles • display only', 'Fällige Zyklen • nur Anzeige')}
            </span>
          </div>

          <div className="divide-y divide-surface-border">
            {incomeForecast.map((monthRow) => (
              <div
                key={monthRow.monthKey}
                onClick={() => onNavigateTab?.('student-payments')}
                className="p-2 sm:p-2.5 flex items-center justify-between hover:bg-surface-hover/30 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-lg bg-emerald-500/10 text-emerald-500 flex items-center justify-center shrink-0">
                    <CalendarDays className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <h4 className="font-bold text-xs sm:text-sm text-text-main">
                      {forecastMonthLabel(monthRow.year, monthRow.month)}
                    </h4>
                    <p className="text-[10px] text-text-muted">
                      {monthRow.cycleCount} {_t('دورة', 'cycles', 'Zyklen')}
                      {' • '}
                      {monthRow.studentCount} {_t('طلاب', 'students', 'Schüler')}
                    </p>
                  </div>
                </div>
                <div className="text-end">
                  <span className="text-sm sm:text-base font-black text-emerald-500 font-sans">
                    +{monthRow.totalAmount.toLocaleString('en-US')}
                  </span>
                  <span className="text-[10px] font-bold text-emerald-500/80 ms-1">EGP</span>
                </div>
              </div>
            ))}

            {/* Total expected */}
            <div className="p-2 sm:p-2.5 flex items-center justify-between bg-emerald-500/5">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <TrendingUp className="w-3.5 h-3.5" />
                </div>
                <h4 className="font-black text-xs sm:text-sm text-text-main">
                  {_t('إجمالي الدخل المتوقع', 'Total Expected Income', 'Gesamte erwartete Einnahmen')}
                </h4>
              </div>
              <div className="text-end">
                <span className="text-sm sm:text-base font-black text-emerald-600 dark:text-emerald-400 font-sans">
                  +{forecastTotal.toLocaleString('en-US')}
                </span>
                <span className="text-[10px] font-bold text-emerald-500/80 ms-1">EGP</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* 6. TOP SPENDING & RECENT TRANSACTIONS                              */}
      {/* ------------------------------------------------------------------ */}
      
      {/* Top Expense Categories Breakdown Line Items */}
      {categoryExpenses.length > 0 && (
        <div className="bg-surface border border-surface-border rounded-xl p-2 sm:p-2.5 shadow-2xs space-y-1.5">
          <div className="flex items-center justify-between px-0.5">
            <h4 className="font-black text-xs text-text-main uppercase tracking-wider">
              {_t('أعلى تصنيفات المصروفات', 'Top Categories', 'Hauptausgaben')}
            </h4>
            <button 
              onClick={() => setIsCategoryManagerOpen(true)}
              className="text-primary text-[11px] font-bold hover:underline cursor-pointer"
            >
              {_t('عرض الكل', 'View all', 'Alle')}
            </button>
          </div>
          <div className="space-y-2">
            {categoryExpenses.map(item => (
              <div key={item.id} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-text-main font-bold flex items-center gap-1">
                    <span>{item.icon}</span> {item.name}
                  </span>
                  <span className="text-text-muted font-sans text-[11px] font-bold">
                    {item.amount.toLocaleString('en-US')} EGP <span className="text-primary">({item.percent}%)</span>
                  </span>
                </div>
                <div className="h-1 w-full bg-surface-hover rounded-full overflow-hidden">
                  <div 
                    className="h-full bg-primary/70 rounded-full transition-all duration-500" 
                    style={{ width: `${item.percent}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Recent Activity List Lines */}
      <div className="bg-surface border border-surface-border rounded-xl overflow-hidden shadow-2xs">
        <div className="p-2 sm:p-2.5 border-b border-surface-border flex items-center justify-between">
          <h3 className="font-black text-xs text-text-main uppercase tracking-wider">
            {_t('آخر العمليات المالية', 'Recent Transactions', 'Letzte Transaktionen')}
          </h3>
          <button 
            onClick={() => onNavigateTab?.('transactions')}
            className="text-primary text-xs font-bold hover:underline cursor-pointer flex items-center gap-0.5"
          >
            <span>{_t('السجل', 'All', 'Alle')}</span>
            <ChevronLeft className="w-3 h-3 rtl:rotate-0 ltr:rotate-180" />
          </button>
        </div>
        
        {recentTxs.length > 0 ? (
          <div className="divide-y divide-surface-border">
            {recentTxs.map(tx => {
              const acc = financeAccounts.find(a => a.id === tx.accountId);
              // Review17 #21: an adjustment keeps its own sign.
              const displayAmount = resolveTransactionDisplayAmount(tx);
              const isIncome = normTok21(tx.type) !== 'transfer' && displayAmount > 0;
              const isExpense = normTok21(tx.type) !== 'transfer' && displayAmount < 0;
              return (
                <div key={tx.id} className="p-2 sm:p-2.5 flex items-center justify-between hover:bg-surface-hover/30 transition-colors">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                      isIncome ? 'bg-emerald-500/10 text-emerald-500' : 
                      isExpense ? 'bg-rose-500/10 text-rose-500' : 'bg-blue-500/10 text-blue-500'
                    }`}>
                      {isIncome ? <ArrowDownLeft className="w-3.5 h-3.5" /> : 
                       isExpense ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowRightLeft className="w-3.5 h-3.5" />}
                    </div>
                    <div className="min-w-0">
                      <h4 className="font-bold text-xs text-text-main truncate">
                        {tx.note || (isIncome ? _t('دخل', 'Income', 'Einkommen') : isExpense ? _t('مصروف', 'Expense', 'Ausgabe') : _t('تحويل', 'Transfer', 'Transfer'))}
                      </h4>
                      <p className="text-[10px] text-text-muted">
                        {acc?.name || _t('حساب', 'Account', 'Konto')} • {fmtDate(tx.date)}
                      </p>
                    </div>
                  </div>
                  <div className={`font-black text-xs sm:text-sm font-sans whitespace-nowrap ${
                    isIncome ? 'text-emerald-500' : isExpense ? 'text-rose-500' : 'text-blue-500'
                  }`}>
                    {isIncome ? '+' : ''}{displayAmount.toLocaleString('en-US')} {transactionCurrency(tx, financeAccounts)}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="p-6 text-center text-xs text-text-muted">
            {_t('لا توجد عمليات مسجلة حديثاً.', 'No recent activity.', 'Keine Transaktionen.')}
          </div>
        )}
      </div>

      {/* Modals */}
      {isAddAccountModalOpen && (
        <AddFinanceAccountModal 
          onClose={() => {
            setIsAddAccountModalOpen(false);
            setEditingAccount(undefined);
          }}
          existingAccount={editingAccount}
        />
      )}

      {adjustingAccount && (
        <BalanceAdjustmentModal
          account={adjustingAccount}
          onClose={() => setAdjustingAccount(undefined)}
        />
      )}

      {txModalType && (
        <AddFinanceTransactionModal
          type={txModalType}
          onClose={() => setTxModalType(null)}
        />
      )}

      {isCategoryManagerOpen && (
        <FinanceCategoryManagerModal
          onClose={() => setIsCategoryManagerOpen(false)}
        />
      )}
    </div>
  );
};
