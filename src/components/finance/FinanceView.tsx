import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { PieChart, ArrowRightLeft, Landmark, Repeat, CreditCard, Bell, ChevronLeft, FileText, Wallet, Users, TrendingUp } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { calculateDuePaymentCycles } from '../../utils/paymentUtils';
import { formatLocalDate, normalizeDateToISO } from '../../utils/timeUtils';
import { cumulativeContributionsAsOf, investmentCapitalBase, investmentCapitalEvents, resolveFinanceAccountId, investmentPeriodKeyFor, findInvestmentPeriodTx, investmentReturnPeriodFraction } from '../../services/financeService';

import { FinanceDashboard } from './FinanceDashboard';
import { FinanceAccounts } from './FinanceAccounts';
import { FinanceTransactions } from './FinanceTransactions';
import { FinanceRecurring, isRecurringDue, computeRecurringCatchUp } from './FinanceRecurring';
import { FinanceInstallments } from './FinanceInstallments';
import { FinanceStudentPayments } from './FinanceStudentPayments';
import { FinanceInvestmentsView } from './investments/FinanceInvestmentsView';

// M39 (2026-12-06): cap on investment catch-up transactions minted per
// mount, shared across all accounts and both loops. A stale account (e.g.
// a year of missed daily contributions) used to mint hundreds of
// transactions in one mount, freezing the app.
const MAX_INVESTMENT_CATCHUP_PER_MOUNT = 100;

/**
 * Review20 #13: an installment is due when its due DATE has arrived —
 * calendar-date comparison, not `new Date(dueDateStr) <= now` (UTC
 * midnight of tomorrow's due date is already <= local now from ~02:00
 * Cairo today, so tomorrow's installment alerted a day early). Pure.
 */
export function isInstallmentDueOnOrBefore(
  dueDateStr: string | undefined | null,
  todayStr: string
): boolean {
  if (!dueDateStr) return false;
  const iso = normalizeDateToISO(String(dueDateStr).substring(0, 10)) || String(dueDateStr).substring(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) && iso <= todayStr;
}

/**
 * Review20 #13: one notification per DUE PERIOD, keyed on the
 * period's own due date. The old dedupe keyed on the CURRENT month
 * (and stamped dueDate: today), so a late-January bill first notified
 * on 1 Feb suppressed February's own notification. Pure.
 */
export function financeNotificationExistsForPeriod(
  notifications: { relatedId?: string; dueDate?: string; deleted?: boolean }[] | undefined | null,
  relatedId: string,
  periodDueDateStr: string
): boolean {
  return (notifications || []).some(n =>
    n && !n.deleted && n.relatedId === relatedId && n.dueDate === periodDueDateStr
  );
}

export const FinanceView: React.FC = () => {
  const { _t, payments, financeRecurring, financeInstallments, financeNotifications, addFinanceNotification, markAllFinanceNotificationsAsRead, updateFinanceAccount, updateFinanceRecurring, addFinanceTransaction, financeAccounts, financeTransactions, students, groups, lessons, globalSearchTarget } = useApp();
  const [activeTab, setActiveTab] = useState<'dashboard' | 'accounts' | 'investments' | 'transactions' | 'student-payments' | 'recurring' | 'installments'>('dashboard');

  // R15-36: a global-search payment result lands on student payments,
  // where FinanceStudentPayments surfaces that payment.
  useEffect(() => {
    if (globalSearchTarget?.kind === 'payment') setActiveTab('student-payments');
  }, [globalSearchTarget]);

  const pendingPayments = payments.filter(p => p.status === 'not_paid' || p.status === 'partial');
  
  const dueCycles = calculateDuePaymentCycles(students, groups, lessons, payments);
  const dueCount = dueCycles.length;

  // S8-133: active bills of EVERY frequency whose nextDueDate has
  // arrived (isRecurringDue) — not monthly-only by lastPaidDate.
  const dueRecurring = financeRecurring.filter(rec => isRecurringDue(rec, formatLocalDate()));

  const dueInstallments = financeInstallments.filter(inst => !inst.deleted).filter(inst => {
    // Review 15 #2: notifications switched off means off.
    if (inst.notificationsEnabled === false) return false;
    // Review 15 #3: remaining debt is due even under a stale
    // 'completed' status / paid count already at the total.
    const remaining = inst.remainingAmount
      ?? Math.max(0, (inst.originalAmount || 0) - (inst.paidInstallments || 0) * (inst.installmentAmount || 0));
    if (remaining <= 0) return false;
    const dueDateStr = inst.nextDueDate || inst.firstDueDate || (inst as any).startDate;
    // Review20 #13: calendar-date due check (no UTC-midnight early alert).
    return isInstallmentDueOnOrBefore(dueDateStr, formatLocalDate());
  });


  // Process Investments (Contributions & Returns) once per mount/day
  const hasProcessedInvestmentsRef = React.useRef(false);
  useEffect(() => {
    if (hasProcessedInvestmentsRef.current) return;
    hasProcessedInvestmentsRef.current = true;

    const todayStr = formatLocalDate();
    const todayDate = new Date();
    // M39: shared across every account and both loops below.
    let catchupMinted = 0;

    financeAccounts.filter(a => !a.deleted && a.isActive !== false && a.type === 'investment').forEach(acc => { // #2: inactive = no new operations
      let needsUpdate = false;
      const updates: any = {};
      // S8-62: dated contribution evidence for the return base —
      // past contribution transactions plus any minted in this mount
      // (state has not caught up with those yet).
      // Review 15 #21: ALL dated capital movements, not contributions
      // only — a withdrawal/expense/transfer-out reduces the return
      // base from its date; deposits raise it. Returns and balance
      // adjustments are excluded inside the helper (no double count).
      const contributionEvents: { date: string; amount: number }[] =
        investmentCapitalEvents(financeTransactions || [], acc.id);

      // Process recurring contributions
      if (acc.recurringContributionAmount && acc.nextContributionDate) {
        let nextDate = new Date(acc.nextContributionDate);
        // F17 (fourth-pass 2026-12-07): anchor on the original
        // contribution day (the advanceOnce pattern in FinanceRecurring)
        // so a clamped February still leads back to the 31st in March.
        const contributionDay = nextDate.getDate();
        let newContributions = acc.totalContributions || 0;
        let newBalance = acc.currentBalance;
        
        while (nextDate <= todayDate && catchupMinted < MAX_INVESTMENT_CATCHUP_PER_MOUNT) {
          // Review16 #1: write the dedupe key + deterministic id, and
          // skip minting when this period already exists (generated on
          // another device and synced, or legacy same-day record).
          const periodDate = formatLocalDate(nextDate);
          const periodKey = investmentPeriodKeyFor(acc.id, 'contribution', periodDate);
          const existingTx = findInvestmentPeriodTx(financeTransactions || [], acc.id, 'contribution', periodDate);
          if (!existingTx) {
            addFinanceTransaction({
              id: `ftx_inv_${periodKey.replace(/[^A-Za-z0-9_-]/g, '_')}`,
              accountId: acc.id,
              amount: acc.recurringContributionAmount,
              type: 'adjustment',
              note: 'Recurring Contribution',
              investmentPeriodKey: periodKey,
              // #26: local date, not UTC — a UTC stamp at dawn on the
              // 1st falls in the previous month.
              date: periodDate
            });
            catchupMinted++;
            contributionEvents.push({ date: periodDate, amount: acc.recurringContributionAmount });
          }
          const bookedAmount = existingTx ? (existingTx.amount || 0) : acc.recurringContributionAmount;
          newContributions += bookedAmount;
          newBalance += bookedAmount;
          
          // Advance date
          if (acc.recurringContributionFrequency === 'daily') nextDate.setDate(nextDate.getDate() + 1);
          else if (acc.recurringContributionFrequency === 'weekly') nextDate.setDate(nextDate.getDate() + 7);
          else if (acc.recurringContributionFrequency === 'monthly') {
            // F17: clamp to the target month's last day — bare setMonth
            // overflowed Jan 31 to Mar 3, so February was never minted
            // and the schedule drifted to the 3rd forever.
            const targetMonth = nextDate.getMonth() + 1;
            const targetYear = nextDate.getFullYear() + Math.floor(targetMonth / 12);
            const month = ((targetMonth % 12) + 12) % 12;
            const lastDay = new Date(targetYear, month + 1, 0).getDate();
            nextDate = new Date(targetYear, month, Math.min(contributionDay, lastDay));
          }
          else nextDate.setDate(nextDate.getDate() + 1); // fallback
          
          needsUpdate = true;
        }
        
        if (needsUpdate) {
          updates.totalContributions = newContributions;
          updates.nextContributionDate = formatLocalDate(nextDate);
        }
      }
      
      // Return Generation
      const rate = acc.annualInterestRate || 0;
      if (rate > 0 && acc.compoundingFrequency) {
        // If already compounded today, skip
        if (acc.lastCompoundedDate === todayStr) {
          // no-op
        } else {
          let lastDate = acc.lastCompoundedDate ? new Date(acc.lastCompoundedDate) : new Date(acc.createdAt);
          // Start from next day
          lastDate.setDate(lastDate.getDate() + 1);
          
          let newReturns = acc.accumulatedReturns || 0;
          let returnsNeedsUpdate = false;
          // M39: the last date whose compounding was actually evaluated.
          // When the cap stops the loop mid-way, the resume marker is this
          // date — NOT today — so the unprocessed days are re-scanned on
          // the next mount instead of being skipped forever.
          let processedThrough: Date | null = null;

          while (lastDate <= todayDate && catchupMinted < MAX_INVESTMENT_CATCHUP_PER_MOUNT) {
            processedThrough = new Date(lastDate);
            let returnRate = 0;
            let shouldCalculate = false;
            
            if (acc.compoundingFrequency === 'daily') {
              returnRate = (rate / 100) / 365;
              shouldCalculate = true;
            } else if (acc.compoundingFrequency === 'monthly' && lastDate.getDate() === 1) {
              // Review18 #3: pro-rate by the elapsed part of the period
              // — an investment created on the 31st must not mint a
              // full month's return the next day.
              returnRate = ((rate / 100) / 12) * investmentReturnPeriodFraction(
                'monthly', formatLocalDate(lastDate), acc.createdAt
              );
              shouldCalculate = true;
            } else if (acc.compoundingFrequency === 'yearly' && lastDate.getMonth() === 0 && lastDate.getDate() === 1) {
              // Review18 #3: created 31 Dec -> 1/365 of the annual
              // return on 1 Jan, never the full year for one day.
              returnRate = (rate / 100) * investmentReturnPeriodFraction(
                'yearly', formatLocalDate(lastDate), acc.createdAt
              );
              shouldCalculate = true;
            }

            if (shouldCalculate) {
              // S8-62: capital as of THIS historical day — initial
              // capital plus contributions paid on/before it (never
              // today's total), plus returns so far when reinvesting.
              const contributionsAsOf = cumulativeContributionsAsOf(
                contributionEvents, formatLocalDate(lastDate)
              );
              // #21: never below zero — capital withdrawn in full
              // earns nothing, and never mints a negative return.
              // Review19 #2: capital zeroed by an adjustment is 0 —
              // the old `|| initialBalance` minted returns on the
              // phantom opening capital of an empty account.
              const baseCapital = Math.max(0, acc.reinvestReturns
                ? investmentCapitalBase(acc) + contributionsAsOf + newReturns
                : investmentCapitalBase(acc) + contributionsAsOf);
                
              const dailyProfit = baseCapital * returnRate;
              
              if (dailyProfit > 0) {
                // Review16 #1: dedupe key + deterministic id; an
                // already-generated period (other device) is booked
                // into the totals once, never minted twice.
                const periodDate = formatLocalDate(lastDate);
                const periodKey = investmentPeriodKeyFor(acc.id, 'return', periodDate);
                const existingTx = findInvestmentPeriodTx(financeTransactions || [], acc.id, 'return', periodDate);
                if (!existingTx) {
                  addFinanceTransaction({
                    id: `ftx_inv_${periodKey.replace(/[^A-Za-z0-9_-]/g, '_')}`,
                    accountId: acc.id,
                    amount: dailyProfit,
                    type: 'investment_return',
                    note: 'Investment Return',
                    investmentPeriodKey: periodKey,
                    date: periodDate // #26 local, not UTC
                  });
                  catchupMinted++;
                }
                newReturns += existingTx ? (existingTx.amount || 0) : dailyProfit;
                returnsNeedsUpdate = true;
              }
            }
            
            lastDate.setDate(lastDate.getDate() + 1);
          }
          
          if (returnsNeedsUpdate) {
            updates.accumulatedReturns = newReturns;
            needsUpdate = true;
          }

          // M39: resume from the last processed date (see processedThrough
          // above). Uncapped runs process through today, so this equals
          // todayStr exactly as before.
          // N13 (third-pass 2026-12-07): advance the marker ONLY when at
          // least one day was actually processed. When the shared cap is
          // exhausted by the contributions loop, this loop runs zero
          // iterations (processedThrough stays null) and stamping today
          // would skip the unprocessed returns forever.
          if (processedThrough) {
            updates.lastCompoundedDate = formatLocalDate(processedThrough);
            needsUpdate = true;
          }
        }
      }
      
      if (needsUpdate && Object.keys(updates).length > 0) {
        updateFinanceAccount(acc.id, updates);
      }
    });
  }, [financeAccounts, updateFinanceAccount, addFinanceTransaction]);

  // Review 15 #2: auto-register ("تسجيل تلقائي") was written by the
  // modal and read by nobody. A due bill with the switch on now
  // registers itself once when Finance opens on/after its due date —
  // same transaction + catch-up semantics as the manual Pay button
  // (most recent period settles, earlier missed periods are recorded
  // as skipped, nextDueDate advances so it can never register twice).
  const hasAutoRegisteredRef = React.useRef(false);
  useEffect(() => {
    if (hasAutoRegisteredRef.current) return;
    hasAutoRegisteredRef.current = true;
    const today = formatLocalDate();
    financeRecurring
      .filter(rec => rec.autoGenerateTransaction && isRecurringDue(rec, today) && (rec.amount || 0) > 0)
      .forEach(rec => {
        const baseDueStr = (rec.nextDueDate || rec.startDate || today).substring(0, 10);
        // A period after the bill's end date never auto-registers.
        if (rec.endDate && baseDueStr > rec.endDate.substring(0, 10)) return;
        const anchorDay = rec.dueDayOfMonth && rec.dueDayOfMonth >= 1 && rec.dueDayOfMonth <= 31
          ? Math.floor(rec.dueDayOfMonth)
          : parseInt(baseDueStr.substring(8, 10), 10) || undefined;
        // Review20 pass3 core #4: clamp the catch-up to endDate — when the
        // app is first opened after BOTH the last in-range period and a
        // post-end period passed, the old `lastDueDate > endDate` return
        // abandoned the final in-range period forever (no transaction, no
        // reminder). Settling as of endDate registers that final period,
        // records earlier ones skipped, and advances nextDueDate past end.
        const endDateStr = rec.endDate ? rec.endDate.substring(0, 10) : null;
        const catchUpThrough = endDateStr && endDateStr < today ? endDateStr : today;
        const { nextDueDate, lastDueDate, skippedPeriods } =
          computeRecurringCatchUp(baseDueStr, catchUpThrough, rec.frequency, rec.amount, anchorDay);
        if (endDateStr && lastDueDate > endDateStr) return;
        addFinanceTransaction({
          type: rec.type || 'expense',
          amount: rec.amount,
          accountId: resolveFinanceAccountId(rec.accountId, financeAccounts),
          categoryId: rec.categoryId,
          date: lastDueDate,
          relatedRecurringId: rec.id,
          note: rec.name + ' - ' + _t('دفع متكرر', 'Recurring Payment', 'Wiederkehrende Zahlung')
        });
        updateFinanceRecurring(rec.id, {
          lastPaidDate: lastDueDate,
          nextDueDate,
          dueDayOfMonth: anchorDay,
          ...(skippedPeriods.length > 0
            ? { skippedPeriods: [...(rec.skippedPeriods || []), ...skippedPeriods] }
            : {})
        });
      });
  }, [financeRecurring, financeAccounts, addFinanceTransaction, updateFinanceRecurring]);

  // Auto-generate notifications
  const hasCheckedNotificationsRef = React.useRef(false);
  useEffect(() => {
    if (hasCheckedNotificationsRef.current) return;
    hasCheckedNotificationsRef.current = true;
    const today = formatLocalDate();
    
    // Check due recurring — #2: notifications off means off, and an
    // auto-registering bill settles itself (no reminder for it).
    dueRecurring
      .filter(rec => rec.notificationsEnabled !== false && !rec.autoGenerateTransaction)
      .forEach(rec => {
      // S8-133: one notification per DUE PERIOD. Review20 #13: EVERY
      // frequency dedupes on the period's exact due date and stamps
      // that date — the old monthly current-month key let a late
      // January bill notified on 1 Feb suppress February's alert.
      const recDueStr = (rec.nextDueDate || rec.startDate || today).substring(0, 10);
      const existing = financeNotificationExistsForPeriod(financeNotifications, rec.id, recDueStr);
      if (!existing) {
        addFinanceNotification({
          title: 'Payment Due Today',
          message: rec.name,
          amount: rec.amount,
          priority: 'critical',
          read: false,
          relatedId: rec.id,
          type: 'recurring',
          dueDate: recDueStr
        });
      }
    });

    // Check due installments — Review20 #13: dedupe/stamp on the
    // installment period's own due date, not the current month, so a
    // late-notified period cannot suppress the next period's alert.
    dueInstallments.forEach(inst => {
      const instDueStr = (inst.nextDueDate || inst.firstDueDate || (inst as any).startDate || today).substring(0, 10);
      const existing = financeNotificationExistsForPeriod(financeNotifications, inst.id, instDueStr);
      if (!existing) {
        addFinanceNotification({
          title: 'Installment Due',
          message: inst.name,
          // #24: monthlyAmount is never written — the installment's
          // own amount (capped at the remainder) is the due amount.
          amount: Math.min(inst.installmentAmount || 0, inst.remainingAmount ?? (inst.installmentAmount || 0)),
          priority: 'warning',
          read: false,
          relatedId: inst.id,
          type: 'installment',
          dueDate: instDueStr
        });
      }
    });
  }, [dueRecurring, dueInstallments, financeNotifications, addFinanceNotification]);

  const unreadCount = financeNotifications.filter(n => !n.read && !n.deleted).length;

  const tabs = [
    { id: 'dashboard', label: _t('نظرة', 'Overview', 'Übersicht'), icon: PieChart },
    { id: 'accounts', label: _t('الحسابات', 'Accounts', 'Konten'), icon: Wallet },
    { id: 'investments', label: _t('الاستثمار', 'Investments', 'Investitionen'), icon: TrendingUp },
    { id: 'transactions', label: _t('المعاملات', 'History', 'Historie'), icon: ArrowRightLeft },
    { id: 'student-payments', label: _t('الطلاب', 'Students', 'Schüler'), icon: Users, badge: dueCount > 0 ? dueCount : null },
    { id: 'recurring', label: _t('متكرر', 'Recurring', 'Wiederkehrend'), icon: Repeat },
    { id: 'installments', label: _t('أقساط', 'Installments', 'Raten'), icon: CreditCard },
  ] as const;

  return (
    <div className="space-y-2 sm:space-y-2.5 max-w-7xl mx-auto pb-8">
      {/* Tabs Navigation (Same UI as HOD Hub) */}
      <div className="flex w-full items-center justify-start sm:justify-center gap-1 bg-surface p-1 rounded-xl border border-surface-border shadow-2xs overflow-x-auto no-scrollbar">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`relative h-8 sm:h-9 flex items-center justify-center rounded-lg transition-all duration-200 cursor-pointer select-none ${
                isActive 
                  ? 'bg-primary text-white px-2 sm:px-3 gap-1 sm:gap-1.5 shadow-xs font-black shrink-0' 
                  : 'w-7 sm:w-9 text-text-muted hover:bg-surface-hover hover:text-text-main shrink-0'
              }`}
              title={tab.label}
            >
              <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              {(tab as any).badge && (
                <span className="absolute -top-1 -right-1 bg-red-500 text-white text-[8px] font-bold px-1 min-w-[14px] h-[14px] rounded-full flex items-center justify-center shadow-sm z-10">
                  {(tab as any).badge}
                </span>
              )}
              {isActive && <span className="text-[10px] sm:text-[11px] font-bold whitespace-nowrap overflow-hidden">{tab.label}</span>}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      <div className="relative min-h-[400px]">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.15 }}
          >
            {activeTab === 'dashboard' && <FinanceDashboard onNavigateTab={(tab) => setActiveTab(tab as any)} />}
            {activeTab === 'accounts' && <FinanceAccounts />}
            {activeTab === 'investments' && <FinanceInvestmentsView />}
            {activeTab === 'transactions' && <FinanceTransactions />}
            {activeTab === 'student-payments' && <FinanceStudentPayments />}
            {activeTab === 'recurring' && <FinanceRecurring />}
            {activeTab === 'installments' && <FinanceInstallments />}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
};
