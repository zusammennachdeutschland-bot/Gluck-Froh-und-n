import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { PieChart, ArrowRightLeft, Landmark, Repeat, CreditCard, Bell, ChevronLeft, FileText, Wallet, Users, TrendingUp } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { calculateDuePaymentCycles } from '../../utils/paymentUtils';
import { formatLocalDate } from '../../utils/timeUtils';
import { cumulativeContributionsAsOf } from '../../services/financeService';

import { FinanceDashboard } from './FinanceDashboard';
import { FinanceAccounts } from './FinanceAccounts';
import { FinanceTransactions } from './FinanceTransactions';
import { FinanceRecurring, isRecurringDue } from './FinanceRecurring';
import { FinanceInstallments } from './FinanceInstallments';
import { FinanceStudentPayments } from './FinanceStudentPayments';
import { FinanceInvestmentsView } from './investments/FinanceInvestmentsView';

// M39 (2026-12-06): cap on investment catch-up transactions minted per
// mount, shared across all accounts and both loops. A stale account (e.g.
// a year of missed daily contributions) used to mint hundreds of
// transactions in one mount, freezing the app.
const MAX_INVESTMENT_CATCHUP_PER_MOUNT = 100;

export const FinanceView: React.FC = () => {
  const { _t, payments, financeRecurring, financeInstallments, financeNotifications, addFinanceNotification, markAllFinanceNotificationsAsRead, updateFinanceAccount, addFinanceTransaction, financeAccounts, financeTransactions, students, groups, lessons } = useApp();
  const [activeTab, setActiveTab] = useState<'dashboard' | 'accounts' | 'investments' | 'transactions' | 'student-payments' | 'recurring' | 'installments'>('dashboard');

  const pendingPayments = payments.filter(p => p.status === 'not_paid' || p.status === 'partial');
  
  const dueCycles = calculateDuePaymentCycles(students, groups, lessons, payments);
  const dueCount = dueCycles.length;

  // S8-133: active bills of EVERY frequency whose nextDueDate has
  // arrived (isRecurringDue) — not monthly-only by lastPaidDate.
  const dueRecurring = financeRecurring.filter(rec => isRecurringDue(rec, formatLocalDate()));

  const dueInstallments = financeInstallments.filter(inst => !inst.deleted).filter(inst => {
    if (inst.status !== 'active') return false;
    const paidCount = inst.paidInstallments ?? (Array.isArray((inst as any).payments) ? (inst as any).payments.length : 0);
    const totalCount = inst.totalInstallments ?? (inst as any).totalMonths ?? 1;
    if (paidCount >= totalCount) return false;
    const dueDateStr = inst.nextDueDate || inst.firstDueDate || (inst as any).startDate;
    if (!dueDateStr) return false;
    const nextDate = new Date(dueDateStr);
    const today = new Date();
    return nextDate <= today;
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

    financeAccounts.filter(a => !a.deleted && a.type === 'investment').forEach(acc => {
      let needsUpdate = false;
      const updates: any = {};
      // S8-62: dated contribution evidence for the return base —
      // past contribution transactions plus any minted in this mount
      // (state has not caught up with those yet).
      const contributionEvents: { date: string; amount: number }[] =
        (financeTransactions || [])
          .filter(tx => tx && !tx.deleted && tx.accountId === acc.id &&
            tx.type === 'adjustment' && tx.note === 'Recurring Contribution')
          .map(tx => ({ date: formatLocalDate(new Date(tx.date)), amount: tx.amount || 0 }));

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
          // Add transaction
          addFinanceTransaction({
            accountId: acc.id,
            amount: acc.recurringContributionAmount,
            type: 'adjustment',
            note: 'Recurring Contribution',
            // #26: local date, not UTC — a UTC stamp at dawn on the
            // 1st falls in the previous month.
            date: formatLocalDate(nextDate)
          });
          catchupMinted++;
          contributionEvents.push({ date: formatLocalDate(nextDate), amount: acc.recurringContributionAmount });

          newContributions += acc.recurringContributionAmount;
          newBalance += acc.recurringContributionAmount;
          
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
              returnRate = (rate / 100) / 12;
              shouldCalculate = true;
            } else if (acc.compoundingFrequency === 'yearly' && lastDate.getMonth() === 0 && lastDate.getDate() === 1) {
              returnRate = (rate / 100);
              shouldCalculate = true;
            }

            if (shouldCalculate) {
              // S8-62: capital as of THIS historical day — initial
              // capital plus contributions paid on/before it (never
              // today's total), plus returns so far when reinvesting.
              const contributionsAsOf = cumulativeContributionsAsOf(
                contributionEvents, formatLocalDate(lastDate)
              );
              const baseCapital = acc.reinvestReturns
                ? (acc.initialCapital || acc.initialBalance || 0) + contributionsAsOf + newReturns
                : (acc.initialCapital || acc.initialBalance || 0) + contributionsAsOf;
                
              const dailyProfit = baseCapital * returnRate;
              
              if (dailyProfit > 0) {
                addFinanceTransaction({
                  accountId: acc.id,
                  amount: dailyProfit,
                  type: 'investment_return',
                  note: 'Investment Return',
                  date: formatLocalDate(lastDate) // #26 local, not UTC
                });
                catchupMinted++;

                newReturns += dailyProfit;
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

  // Auto-generate notifications
  const hasCheckedNotificationsRef = React.useRef(false);
  useEffect(() => {
    if (hasCheckedNotificationsRef.current) return;
    hasCheckedNotificationsRef.current = true;
    const today = formatLocalDate();
    
    // Check due recurring
    dueRecurring.forEach(rec => {
      // S8-133: one notification per DUE PERIOD. Monthly bills keep
      // the year-month dedupe; daily/weekly/yearly bills dedupe on
      // their exact due date, so each period can notify once.
      const recDueStr = (rec.nextDueDate || rec.startDate || today).substring(0, 10);
      const existing = financeNotifications.find(n => n.relatedId === rec.id && !n.deleted &&
        (rec.frequency === 'monthly'
          ? n.dueDate?.startsWith(today.substring(0, 7))
          : n.dueDate === recDueStr));
      if (!existing) {
        addFinanceNotification({
          title: 'Payment Due Today',
          message: rec.name,
          amount: rec.amount,
          priority: 'critical',
          read: false,
          relatedId: rec.id,
          type: 'recurring',
          dueDate: rec.frequency === 'monthly' ? today : recDueStr
        });
      }
    });

    // Check due installments
    dueInstallments.forEach(inst => {
      const existing = financeNotifications.find(n => n.relatedId === inst.id && !n.deleted && n.dueDate?.startsWith(today.substring(0,7)));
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
          dueDate: today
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
