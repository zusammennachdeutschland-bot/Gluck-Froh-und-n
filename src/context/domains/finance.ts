/**
 * finance domain — extracted from src/context/AppContext.tsx
 * (refactor 2026-12-11, candidate 1). Finance domain: payment records, cycle payments, finance accounts / categories / transactions / recurring / installments / notifications.
 *
 * Each function takes the shared `ctx` store as its first argument;
 * `ctx.<name>` is exactly what the original code read as `<name>`.
 * Behaviour-preserving: bodies are the original bodies, only renamed.
 */

import type { AppCtx } from './ctx';
import { syncQueues } from './shared';
import { applyCycleExemptionToLesson, applyLessonPaymentToRecord, computePaymentRemainingBalance, deriveGroupLessonPaymentStatus, derivePaymentRecordStatus, planIncomeReversal, removeLessonPaymentFromRecord, round2 } from './financeMath';
import { DEFAULT_FINANCE_CATEGORIES } from '../../data/defaultFinanceCategories';
import { AICertificateBackground, AccentColor, ActiveLessonSession, AppLanguage, AttendanceStatus, BackupData, BackupIntegrityReport, CertificateRecord, Complaint, FinanceAccount, FinanceCategory, FinanceInstallment, FinanceNotification, FinanceRecurring, FinanceTransaction, GrainRecordingMatch, Group, GroupWeeklySession, HodGermanStudent, HomeworkStatus, InspirationDisplayMethod, InspirationFrequency, InspirationMessage, InspirationSettings, InspirationSource, Lesson, LessonReport, LessonStatus, NotificationItem, NotificationSettings, P2pHostStartResult, PaymentPlanType, PaymentRecord, PaymentStatus, PendingOutboxSummary, PresenceRoomState, PurgedRecordTombstone, RecentlyDeletedData, ScheduledNotificationItem, SchoolNote, Student, StudentActionPlan, StudentDocument, StudentPaymentDetail, SyncCycleReport, SyncHistoryEntry, SyncStatus, TeacherProfile, TeacherSettingsRecord, TodoItem, VisitRecord, ZoomMeetingHistory, ZoomMeetingRecord } from '../../types';
import { allocateAdvancePaymentFifo, buildCyclePaymentId, buildMovedStudentRecord, calculateDuePaymentCycles, calculateEstimatedPastDate, cleanInvented200FeesForLesson, convertPaidOnZeroEntriesToPending, formatPaymentLessonDateLabel, getStudentCyclePricing, linkPaidLessonsToAdvanceCredit, recalculatePendingPaymentsForGroupPriceChange, removeStudentPaymentFromLessons, sanitizePaymentLessonDates, selectDueCycleForQuickPay, shouldSkipFallbackPaymentMatch } from '../../utils/paymentUtils';
import { autoSyncEngine } from '../../services/sync/autoSyncEngine';
import { areDuplicateLessons, assignSessionNumberForNewLesson, buildBlockedLessonSlotSet, buildGroupCycleAnchorFields, buildLessonSlotSet, buildPreservedAnchorFieldsForBareStartingChange, calculateSequentialSessionNumber, checkOverlap, compareLessonsChronologically, deduplicateLessonList, deduplicateLessonsById, deduplicatePaymentsList, detectLostLessonSave, findInvalidBiweeklyAutoLessons, getGroupCycleInfo, isEffectivelyOfflineLesson, isGroupPerLesson, isPendingStatus, makeLessonSlotKey, normalizeTime, resequenceScheduledLessonsAfterChange, resolveDefaultGrade, resolveLessonCycleNumber, shouldRetainLessonInActiveWindow, stripAbsentStudentGradesFromReport } from '../../utils/lessonUtils';
import { formatLocalDate, formatLocalTimeCompact, normalizeDateToISO, parseLocalDate } from '../../utils/timeUtils';
import { detectLocalOriginPlatform, getActiveRecords, trackLocalDeletion, trackLocalMutation } from '../../services/sync/mutationTracker';
import { maybeScheduleFinanceSnapshot } from '../../services/financeSnapshotAuthTrigger';
import { computeAccountBalance, recalculateAllAccountBalances, recomputeInstallmentRemainingAmount, resolveFinanceAccountId, shouldSettlePendingCycleRecord, splitPaymentAcrossLessons } from '../../services/financeService';
import { requestPortalRepublish } from '../../shared/portalPublishEvents';
import { scheduleFinanceSnapshotPublish } from '../../services/financeSnapshotService';
import { recordStoragePersistenceFailure, storage } from '../../services/storageService';
export const DEFAULT_FINANCE_ACCOUNT: FinanceAccount = {
    id: 'acc_main_cash',
    name: 'الخزينة الرئيسية (كاش)',
    type: 'cash',
    openingBalance: 0,
    currentBalance: 0,
    currency: 'EGP',
    createdAt: new Date().toISOString(),
    updatedAt: Date.now(),
    version: 1
  };

  

  // Finance States

export function initialPaymentDeduplicationImpl(ctx: AppCtx) {const saved = ctx.initialData['dl_payments'];
    const raw: PaymentRecord[] = Array.isArray(saved) ? saved : [];
    return deduplicatePaymentsList(raw, ctx.initialLessonDeduplication.idMap);
}


export function filterActivePaymentsImpl(ctx: AppCtx, raw: PaymentRecord[]) {const seenIds = new Set<string>();
    return (Array.isArray(raw) ? raw : [])
      .map(p => {
        if (!p) return p;
        if (p.lessonDates && p.lessonDates.some((d: string) => !/\d{2}\/\d{2}\/\d{4}/.test(d))) {
          const fallbackBaseDate = p.dueDate || p.paidDate || formatLocalDate(new Date());
          return {
            ...p,
            lessonDates: sanitizePaymentLessonDates(p.lessonDates, fallbackBaseDate, p.bundleSize || 8)
          };
        }
        return p;
      })
      .filter(p => {
        if (!p || !p.id || seenIds.has(p.id)) return false;
        if (p.deleted) return false;
        seenIds.add(p.id);
        return true;
      });
}


export async function getHistoricalPaymentsImpl(ctx: AppCtx) {const full = await storage.getItem<PaymentRecord[]>('dl_payments');
    const source = full && Array.isArray(full) ? full : ctx.payments;
    return source.filter(p => !p.deleted);
}


export async function updateFullPaymentsStorageImpl(ctx: AppCtx, updater: (allPayments: PaymentRecord[]) => PaymentRecord[], opts?: { skipPortalRepublish?: boolean }) {return new Promise<PaymentRecord[]>((resolve, reject) => {
      syncQueues.payment = syncQueues.payment.then(async () => {
        try {
          const full = (ctx.fullPaymentsRef.current && ctx.fullPaymentsRef.current.length > 0)
            ? ctx.fullPaymentsRef.current
            : ((await storage.getItem<PaymentRecord[]>('dl_payments')) || ctx.payments);
          const rawUpdated = updater(full || []);
          
          // Deduplicate by payment.id strictly
          const seen = new Set<string>();
          const dedupedById: PaymentRecord[] = [];
          for (let i = rawUpdated.length - 1; i >= 0; i--) {
            const item = rawUpdated[i];
            if (item && item.id && !seen.has(item.id)) {
              seen.add(item.id);
              dedupedById.unshift(item);
            }
          }

          // Comprehensive payment deduplication
          const { deduplicated: deduped } = deduplicatePaymentsList(dedupedById);

          ctx.fullPaymentsRef.current = deduped;
          ctx.setPayments(ctx.filterActivePayments(deduped));
          await storage.setItem('dl_payments', deduped);
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('gluck-local-data-mutated'));
          }
          // Portal auto-update (2026-12-04): EVERY payment-status change
          // republishes the affected snapshots. This setter is the single
          // central trigger for all of them — recordPayment,
          // markCyclePaymentPaid / NotYet, advance / exempt / toggles,
          // updateLessonPaymentStatus, the MCP update/delete payment
          // record executors (via ctx), group-delete / purge cleanups.
          // The publisher hook debounces ~5s and hash-dedupes, so one user
          // action = at most one write per changed student; a pass that
          // finds nothing changed writes nothing. Best-effort only: the
          // payment write above already succeeded.
          if (!opts?.skipPortalRepublish) {
            try {
              requestPortalRepublish();
            } catch {
              // Publishing must never break the payment flow.
            }
          }
          resolve(deduped);
        } catch (e) {
          reject(e);
        }
      }).catch(err => {
        console.error('updateFullPaymentsStorage error:', err);
        reject(err);
      });
    });
}


export function effectL2383Impl(ctx: AppCtx) {if (!ctx.isInitializedRef.current) return;
    storage.setItem('dl_finance_accounts', ctx.financeAccounts);
}


export function effectL2387Impl(ctx: AppCtx) {if (!ctx.isInitializedRef.current) return;
    storage.setItem('dl_finance_categories', ctx.financeCategories);
}


export function effectL2391Impl(ctx: AppCtx) {if (!ctx.isInitializedRef.current) return;
    storage.setItem('dl_finance_transactions', ctx.financeTransactions);
}


export function effectL2395Impl(ctx: AppCtx) {if (!ctx.isInitializedRef.current) return;
    storage.setItem('dl_finance_recurring', ctx.financeRecurring);
}


export function effectL2399Impl(ctx: AppCtx) {if (!ctx.isInitializedRef.current) return;
    storage.setItem('dl_finance_installments', ctx.financeInstallments);
}


export function effectL2404Impl(ctx: AppCtx) {if (!ctx.isInitializedRef.current) return;
    storage.setItem('dl_finance_notifications', ctx.financeNotifications);
}


export function effectL2429Impl(ctx: AppCtx) {maybeScheduleFinanceSnapshot(
      ctx.bootSettled,
      ctx.homeworkOwnerUid,
      ctx.financeAccounts,
      ctx.financeTransactions,
      scheduleFinanceSnapshotPublish
    );
}


export function effectL2690Impl(ctx: AppCtx) {if (ctx.hasReconciledRef.current || !ctx.isInitializedRef.current) return;
    ctx.hasReconciledRef.current = true;

    // Check if default account needs to be added. S8-20: only when there
    // is NO account record at all — tombstones are evidence the teacher
    // deleted the defaults; resurrecting them undoes that deletion.
    if (ctx.financeAccounts.length === 0) {
      ctx.setFinanceAccounts([ctx.DEFAULT_FINANCE_ACCOUNT]);
    }
    
    // Merge new default categories if they are missing
    const hasNewCategories = ctx.financeCategories.some(c => c.id === 'exp_housing');
    if (!hasNewCategories) {
      ctx.setFinanceCategories(prev => {
        // Keep old ones, but maybe mark old default ones as isActive: false so they don't clutter the UI
        // We'll just append the new ones.
        const existingIds = new Set(prev.map(c => c.id));
        const toAdd = DEFAULT_FINANCE_CATEGORIES.filter(c => !existingIds.has(c.id));
        return [...prev, ...toAdd];
      });
    } else if (ctx.financeCategories.length === 0) {
      // S8-20: same tombstone rule as accounts — never resurrect deleted
      // default categories.
      ctx.setFinanceCategories(DEFAULT_FINANCE_CATEGORIES);
    }


    const defaultAccId = resolveFinanceAccountId(undefined, ctx.financeAccounts, ctx.DEFAULT_FINANCE_ACCOUNT.id);

    // Reconcile paid payments with missing finance transactions
    const existingTxPaymentIds = new Set(
      ctx.financeTransactions.filter(tx => !tx.deleted && tx.relatedPaymentId).map(tx => tx.relatedPaymentId)
    );

    // S8-20: income is minted only from money actually collected
    // (amountPaid > 0) — amountDue is a price, not income; using it
    // invented Finance income for paid records with nothing collected.
    // Also skip when every account is a tombstone: the tx would point at
    // a deleted default account.
    const hasLiveFinanceAccount = ctx.financeAccounts.some(a => !a.deleted) || ctx.financeAccounts.length === 0;
    const missingPaidPayments = !hasLiveFinanceAccount ? [] : ctx.payments.filter(p =>
      !p.deleted &&
      p.status === 'paid' &&
      (p.amountPaid || 0) > 0 &&
      !existingTxPaymentIds.has(p.id)
    );

    if (missingPaidPayments.length > 0) {
      let totalRecoveredAmount = 0;
      const newTransactions: FinanceTransaction[] = missingPaidPayments.map(p => {
        const amount = (p.amountPaid || 0);
        totalRecoveredAmount += amount;
        return ctx.wrapMutation({
          id: `ftx_reconcile_${p.id}`,
          type: 'income' as const,
          amount,
          accountId: p.financeAccountId || defaultAccId,
          categoryId: 'cat_student_fees',
          date: (p.paidDate || p.dueDate || formatLocalDate()).split('T')[0],
          note: `سداد اشتراك: ${p.studentName} (${p.groupName || 'مجموعة'})`,
          relatedStudentId: p.studentId,
          relatedPaymentId: p.id,
          createdAt: p.createdAt || new Date().toISOString(),
          updatedAt: Date.now(),
          version: 1
        });
      });

      ctx.setFinanceTransactions(prev => {
        const nextTxs = [...newTransactions, ...(prev || [])];
        ctx.setFinanceAccounts(accs => {
          const accounts = accs && accs.length > 0 ? accs : [ctx.DEFAULT_FINANCE_ACCOUNT];
          return recalculateAllAccountBalances(accounts, nextTxs);
        });
        return nextTxs;
      });
    }
    // P0-3: re-run once after boot settles — the mount run is skipped while
    // isInitializedRef is false, and first-run finance defaults depend on it.
}


export function effectL3399Impl(ctx: AppCtx) {if (!ctx.isInitializedRef.current) return;
    function syncPayments() {
      if (!ctx.payments) return;
      const currentPayments = ctx.payments;
      syncQueues.payment = syncQueues.payment.then(async () => {
        if (!ctx.isInitializedRef.current) return; // S8-4: wipe in progress
        const full = (await storage.getItem<PaymentRecord[]>('dl_payments')) || ctx.fullPaymentsRef.current || [];
        const activeMap = new Map(currentPayments.map(p => [p.id, p]));
        const fullIds = new Set(full.map(p => p.id));

        const merged = full.map(p => activeMap.get(p.id) || p);
        currentPayments.forEach(p => {
          if (!fullIds.has(p.id)) {
            merged.push(p);
          }
        });

        // Strict deduplication by payment ID (keeping latest occurrence)
        const seen = new Set<string>();
        const deduped: PaymentRecord[] = [];
        for (let i = merged.length - 1; i >= 0; i--) {
          const item = merged[i];
          if (item && item.id && !seen.has(item.id)) {
            seen.add(item.id);
            deduped.unshift(item);
          }
        }

        ctx.fullPaymentsRef.current = deduped;
        await storage.setItem('dl_payments', deduped);
      }).catch(err => console.error('Payment sync error:', err));
    }
    syncPayments();
}


export function registerFinanceActivityImpl(ctx: AppCtx) {ctx.setProfile(prev => {
      const today = formatLocalDate();
      if (prev.financeLastActivityDate === today) return prev; // Already registered today
      
      let newStreak = (prev.financeStreak || 0) + 1;
      if (prev.financeLastActivityDate) {
        const lastActivity = parseLocalDate(prev.financeLastActivityDate);
        const yesterday = new Date();
        yesterday.setDate(yesterday.getDate() - 1);
        
        const lastActivityStr = formatLocalDate(lastActivity);
        const yesterdayStr = formatLocalDate(yesterday);
        
        if (lastActivityStr !== yesterdayStr && lastActivityStr !== today) {
          newStreak = 1; // Streak broken
        }
      }
      
      const updated = { ...prev, financeStreak: newStreak, financeLastActivityDate: today };
      storage.setItem('dl_profile', updated);
      return updated;
    });
}


export function addFinanceAccountImpl(ctx: AppCtx, accountData: Omit<FinanceAccount, 'id' | 'createdAt' | 'updatedAt' | 'originRevision' | 'originDeviceId' | 'updatedByDeviceId' | 'deleted' | 'version'>) {const initBal = accountData.initialBalance !== undefined 
      ? accountData.initialBalance 
      : (accountData.currentBalance !== undefined ? accountData.currentBalance : (accountData.openingBalance || 0));
    const newAccount: FinanceAccount = {
      id: `facc_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      createdAt: new Date().toISOString(),
      updatedAt: Date.now(),
      version: 1,
      ...accountData,
      initialBalance: initBal,
      currentBalance: initBal,
    };
    const tracked = ctx.wrapMutation(newAccount);
    ctx.setFinanceAccounts(prev => {
      const nextAccounts = [tracked, ...(prev || [])];
      return recalculateAllAccountBalances(nextAccounts, ctx.financeTransactions);
    });
    return tracked;
}


export function updateFinanceAccountImpl(ctx: AppCtx, id: string, updates: Partial<FinanceAccount>) {ctx.setFinanceAccounts(prev => {
      const nextAccounts = (prev || []).map(acc => {
        if (acc.id === id) {
          return ctx.wrapMutation({ ...acc, ...updates, updatedAt: Date.now(), version: (acc.version || 1) + 1 });
        }
        return acc;
      });
      return recalculateAllAccountBalances(nextAccounts, ctx.financeTransactions);
    });
}


export function deleteFinanceAccountImpl(ctx: AppCtx, id: string) {ctx.setFinanceAccounts(prev => (prev || []).map(acc => acc.id === id ? ctx.wrapDeletion(acc) : acc));
}


export function addFinanceCategoryImpl(ctx: AppCtx, categoryData: Omit<FinanceCategory, 'id' | 'createdAt' | 'updatedAt' | 'originRevision' | 'originDeviceId' | 'updatedByDeviceId' | 'deleted' | 'version'>) {const newCat: FinanceCategory = {
      id: `fcat_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      createdAt: new Date().toISOString(),
      updatedAt: Date.now(),
      version: 1,
      ...categoryData,
    };
    const tracked = ctx.wrapMutation(newCat);
    ctx.setFinanceCategories(prev => [tracked, ...(prev || [])]);
    return tracked;
}


export function updateFinanceCategoryImpl(ctx: AppCtx, id: string, updates: Partial<FinanceCategory>) {ctx.setFinanceCategories(prev => (prev || []).map(cat => {
      if (cat.id === id) {
        return ctx.wrapMutation({ ...cat, ...updates, updatedAt: Date.now(), version: (cat.version || 1) + 1 });
      }
      return cat;
    }));
}


export function deleteFinanceCategoryImpl(ctx: AppCtx, id: string) {ctx.setFinanceCategories(prev => (prev || []).map(cat => cat.id === id ? ctx.wrapDeletion(cat) : cat));
}


export function addFinanceTransactionImpl(ctx: AppCtx, transactionData: Omit<FinanceTransaction, 'id' | 'createdAt' | 'updatedAt' | 'originRevision' | 'originDeviceId' | 'updatedByDeviceId' | 'deleted' | 'version'>) {// M22 (2026-12-06): resolve the account(s) first — a transaction must
    // never resurrect an arbitrary unknown/deleted account id. Unknown ids
    // land on the default cash account; only the default itself is ever
    // created here (see the setFinanceAccounts updater below).
    const resolvedAccountId = resolveFinanceAccountId(transactionData.accountId, ctx.financeAccounts, ctx.DEFAULT_FINANCE_ACCOUNT.id);
    const resolvedToAccountId = transactionData.toAccountId
      ? resolveFinanceAccountId(transactionData.toAccountId, ctx.financeAccounts, ctx.DEFAULT_FINANCE_ACCOUNT.id)
      : undefined;
    const newTx: FinanceTransaction = {
      id: `ftx_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      createdAt: new Date().toISOString(),
      updatedAt: Date.now(),
      version: 1,
      ...transactionData,
      accountId: resolvedAccountId,
      toAccountId: resolvedToAccountId,
    };
    const tracked = ctx.wrapMutation(newTx);
    
    ctx.setFinanceTransactions(prev => {
      const nextTxs = [tracked, ...(prev || [])];
      
      // Update account balances deterministically from the single source of truth
      ctx.setFinanceAccounts(prevAccs => {
        const accounts = (prevAccs && prevAccs.length > 0) ? prevAccs : [ctx.DEFAULT_FINANCE_ACCOUNT];
        // M22: only the known default account is ever created here — and
        // only when it is genuinely absent. Any other id was resolved to a
        // live account before the transaction was built, so it exists.
        let updatedList = accounts;
        const neededIds = [newTx.accountId, ...(newTx.type === 'transfer' && newTx.toAccountId ? [newTx.toAccountId] : [])];
        if (neededIds.includes(ctx.DEFAULT_FINANCE_ACCOUNT.id) && !accounts.some(a => a.id === ctx.DEFAULT_FINANCE_ACCOUNT.id)) {
          updatedList = [...accounts, { ...ctx.DEFAULT_FINANCE_ACCOUNT }];
        }
        
        const recalculated = recalculateAllAccountBalances(updatedList, nextTxs);
        return recalculated.map(acc => {
          if (acc.id === newTx.accountId || (newTx.type === 'transfer' && acc.id === newTx.toAccountId)) {
            return ctx.wrapMutation({
              ...acc,
              updatedAt: Date.now(),
              version: (acc.version || 1) + 1
            });
          }
          return acc;
        });
      });

      return nextTxs;
    });

    // Register streak gamification
    ctx.registerFinanceActivity();

    return tracked;
}


export function updateFinanceTransactionImpl(ctx: AppCtx, id: string, updates: Partial<FinanceTransaction>) {ctx.setFinanceTransactions(prev => {
      const nextTxs = (prev || []).map(tx => {
        if (tx.id === id) {
          return ctx.wrapMutation({ ...tx, ...updates, updatedAt: Date.now(), version: (tx.version || 1) + 1 });
        }
        return tx;
      });

      ctx.setFinanceAccounts(prevAccs => {
        const recalculated = recalculateAllAccountBalances(prevAccs || [], nextTxs);
        return recalculated;
      });

      return nextTxs;
    });
}


export function deleteFinanceTransactionImpl(ctx: AppCtx, id: string) {ctx.setFinanceTransactions(prev => {
      const target = (prev || []).find(tx => tx.id === id);
      if (!target) return prev || [];
      
      const nextTxs = (prev || []).map(tx => tx.id === id ? ctx.wrapDeletion(tx) : tx);
      
      ctx.setFinanceAccounts(prevAccs => {
        const recalculated = recalculateAllAccountBalances(prevAccs || [], nextTxs);
        return recalculated.map(acc => {
          if (acc.id === target.accountId || (target.type === 'transfer' && acc.id === target.toAccountId)) {
            return ctx.wrapMutation({
              ...acc,
              updatedAt: Date.now(),
              version: (acc.version || 1) + 1
            });
          }
          return acc;
        });
      });

      return nextTxs;
    });
}


export function addFinanceRecurringImpl(ctx: AppCtx, recurringData: Omit<FinanceRecurring, 'id' | 'createdAt' | 'updatedAt' | 'originRevision' | 'originDeviceId' | 'updatedByDeviceId' | 'deleted' | 'version'>) {const newRec: FinanceRecurring = {
      id: `frec_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      createdAt: new Date().toISOString(),
      updatedAt: Date.now(),
      version: 1,
      ...recurringData,
    };
    const tracked = ctx.wrapMutation(newRec);
    ctx.setFinanceRecurring(prev => [tracked, ...(prev || [])]);
    return tracked;
}


export function updateFinanceRecurringImpl(ctx: AppCtx, id: string, updates: Partial<FinanceRecurring>) {ctx.setFinanceRecurring(prev => (prev || []).map(rec => {
      if (rec.id === id) {
        return ctx.wrapMutation({ ...rec, ...updates, updatedAt: Date.now(), version: (rec.version || 1) + 1 });
      }
      return rec;
    }));
}


export function deleteFinanceRecurringImpl(ctx: AppCtx, id: string) {ctx.setFinanceRecurring(prev => (prev || []).map(rec => rec.id === id ? ctx.wrapDeletion(rec) : rec));
}


export function addFinanceInstallmentImpl(ctx: AppCtx, installmentData: Omit<FinanceInstallment, 'id' | 'createdAt' | 'updatedAt' | 'originRevision' | 'originDeviceId' | 'updatedByDeviceId' | 'deleted' | 'version'>) {const newInst: FinanceInstallment = {
      id: `finst_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      createdAt: new Date().toISOString(),
      updatedAt: Date.now(),
      version: 1,
      ...installmentData,
    };
    const tracked = ctx.wrapMutation(newInst);
    ctx.setFinanceInstallments(prev => [tracked, ...(prev || [])]);
    return tracked;
}


export function updateFinanceInstallmentImpl(ctx: AppCtx, id: string, updates: Partial<FinanceInstallment>) {ctx.setFinanceInstallments(prev => (prev || []).map(inst => {
      if (inst.id === id) {
        const next = { ...inst, ...updates };
        // F16 (fourth-pass 2026-12-07): editing the money terms recomputes
        // the remainder from original − down − paid × installment, so the
        // stored remainingAmount can never go stale (a 12000/12 plan, 6
        // paid, edited to 15000/15 used to keep remaining 6000 instead of
        // 9000). Name/date-only edits keep the stored remainder, and an
        // explicit remainingAmount in the update (e.g. handleMarkPaid
        // booking a payment) always wins.
        const moneyChanged = updates.originalAmount !== undefined || updates.downPayment !== undefined ||
          updates.installmentAmount !== undefined || updates.totalInstallments !== undefined;
        if (moneyChanged && updates.remainingAmount === undefined) {
          next.remainingAmount = recomputeInstallmentRemainingAmount(next.originalAmount, next.downPayment, next.paidInstallments, next.installmentAmount);
        }
        return ctx.wrapMutation({ ...next, updatedAt: Date.now(), version: (inst.version || 1) + 1 });
      }
      return inst;
    }));
}


export function deleteFinanceInstallmentImpl(ctx: AppCtx, id: string) {ctx.setFinanceInstallments(prev => (prev || []).map(inst => inst.id === id ? ctx.wrapDeletion(inst) : inst));
}


export function addFinanceNotificationImpl(ctx: AppCtx, notification: Omit<FinanceNotification, 'id' | 'createdAt' | 'updatedAt' | 'originRevision' | 'originDeviceId' | 'updatedByDeviceId' | 'deleted' | 'version'>) {const newNotif: FinanceNotification = ctx.wrapMutation({
      ...notification,
      id: `fn_notif_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
      createdAt: new Date().toISOString()
    });
    ctx.setFinanceNotifications(prev => [newNotif, ...(prev || [])]);
    
    // Also trigger the native phone notification
    ctx.addAppNotification(
      notification.title,
      notification.message,
      'payment'
    );
    
    return newNotif;
}


export function updateFinanceNotificationImpl(ctx: AppCtx, id: string, updates: Partial<FinanceNotification>) {ctx.setFinanceNotifications(prev => (prev || []).map(n => n.id === id ? ctx.wrapMutation({ ...n, ...updates }) : n));
}


export function markFinanceNotificationAsReadImpl(ctx: AppCtx, id: string) {ctx.setFinanceNotifications(prev => (prev || []).map(n => n.id === id ? ctx.wrapMutation({ ...n, read: true }) : n));
}


export function markAllFinanceNotificationsAsReadImpl(ctx: AppCtx) {ctx.setFinanceNotifications(prev => (prev || []).map(n => ctx.wrapMutation({ ...n, read: true })));
}


export function deleteFinanceNotificationImpl(ctx: AppCtx, id: string) {ctx.setFinanceNotifications(prev => (prev || []).map(n => n.id === id ? ctx.wrapMutation({ ...n, deleted: true }) : n));
}


export function reverseRecordIncomeTransactionsImpl(ctx: AppCtx, paymentRecordId: string, amountToReverse: number, extraRelatedId?: string) {const linked = (ctx.financeTransactions || []).filter(tx =>
      !tx.deleted && tx.type === 'income' &&
      (tx.relatedPaymentId === paymentRecordId || (extraRelatedId !== undefined && tx.relatedPaymentId === extraRelatedId))
    );
    const actions = planIncomeReversal(linked.map(tx => ({ id: tx.id, amount: tx.amount })), amountToReverse);
    actions.forEach(a => {
      if (a.action === 'delete') {
        ctx.deleteFinanceTransaction(a.id);
      } else if (a.action === 'update' && typeof a.amount === 'number') {
        ctx.updateFinanceTransaction(a.id, { amount: a.amount });
      }
    });
}


export function recordPaymentImpl(ctx: AppCtx, 
    paymentId: string,
    paidAmount: number,
    method: 'cash' | 'vodafone_cash' | 'bank_transfer' | 'instapay' | 'paypal',
    notes?: string,
    discountAmount: number = 0,
    advanceAmount: number = 0,
    refundAmount: number = 0,
    accountId?: string
  ) {const today = formatLocalDate();
    // M22 (2026-12-06): no explicit account → the DEFAULT cash account,
    // never the first account in the list.
    const targetAccountId = resolveFinanceAccountId(accountId, ctx.financeAccounts);
    let coveredLessonIds: string[] = [];
    let refundUnmarksLessonIds: string[] = [];
    let refundedAmount = 0;
    let refundRemainingPaid = 0;

    // N31 (third-pass 2026-12-07): the income transaction is minted only
    // AFTER the payment write resolves (see paymentsPromise.then below).
    // Minting it inside the updater left orphan income in Finance when
    // the durable payment write failed.
    let pendingIncomeTx: { amount: number; accountId: string; note: string; relatedStudentId: string; relatedPaymentId: string } | null = null;
    let linkStudentId = '';
    // P14 (fifth-pass 2026-12-07, N2 residual): the record totals for the
    // lessons this payment settles in full, so the .then lesson-marking
    // can write per-student entries (not just top-level paid flags).
    let coveredLessonPayment: { studentId: string; studentName: string; amountPaid: number; amountDue: number } | null = null;

    const paymentsPromise = ctx.updateFullPaymentsStorage(prev => {
      const mapped = prev.map(p => {
      if (p.id === paymentId) {
        linkStudentId = p.studentId;
        // F-P2-12: clamp at zero — a refund larger than the collected
        // amount must never drive amountPaid negative.
        const newPaid = Math.max(0, (p.amountPaid || 0) + paidAmount + advanceAmount - refundAmount);
        const totalDiscount = (p.discountAmount || 0) + discountAmount;
        const netDue = Math.max(0, p.amountDue - totalDiscount);
        const rem = Math.max(0, netDue - newPaid);
        // M23 (2026-12-06): 'paid' requires money to have moved (or a
        // discount that settles the whole due). The old `rem === 0` alone
        // flipped a 0-due record to paid on a 0-amount call.
        const newStatus: PaymentStatus = rem === 0 && (newPaid > 0 || totalDiscount > 0) ? 'paid' : newPaid > 0 ? 'partial' : 'pending';
        const wasPaid = p.status === 'paid';

        const recordLessonIds: string[] = [];
        if (p.lessonId && !p.lessonId.startsWith('virtual_')) recordLessonIds.push(p.lessonId);
        if (p.lessonIds && Array.isArray(p.lessonIds)) {
          p.lessonIds.forEach(id => {
            if (id && !id.startsWith('virtual_')) recordLessonIds.push(id);
          });
        }

        if (newStatus === 'paid') {
          coveredLessonIds = recordLessonIds;
          coveredLessonPayment = { studentId: p.studentId, studentName: p.studentName, amountPaid: newPaid, amountDue: p.amountDue };
        } else if (refundAmount > 0 && wasPaid) {
          // F-P2-12: a refund that drops the record out of 'paid' must
          // un-mark its lessons — they are no longer paid.
          refundUnmarksLessonIds = recordLessonIds;
          refundedAmount = refundAmount;
          refundRemainingPaid = newPaid;
        }

        // Auto-create transaction in Finance — staged here, minted only
        // once the payment write has persisted (N31, see .then below).
        if (paidAmount > 0) {
          pendingIncomeTx = {
            amount: paidAmount,
            accountId: targetAccountId,
            note: `سداد اشتراك: ${p.studentName} (${p.groupName})` + (notes ? ` - ${notes}` : ''),
            relatedStudentId: p.studentId,
            relatedPaymentId: p.id
          };
        }

        return ctx.wrapMutation({
          ...p,
          amountPaid: newPaid,
          discountAmount: totalDiscount,
          advanceAmount: (p.advanceAmount || 0) + advanceAmount,
          refundAmount: (p.refundAmount || 0) + refundAmount,
          remainingBalance: rem,
          status: newStatus,
          paidDate: newStatus === 'paid' ? today : (newPaid > 0 ? p.paidDate : undefined),
          financeAccountId: targetAccountId,
          notes: notes ? (p.notes ? `${p.notes} • ${notes}` : notes) : p.notes
        } as PaymentRecord);
      }
      return p;
    });
      // N11 (third-pass 2026-12-07): lessons settled in full by this
      // payment consume any advance credit that had waived them, so the
      // same credit cannot re-apply to later lessons.
      if (coveredLessonIds.length > 0 && linkStudentId) {
        const lessonSource = (ctx.fullLessonsRef.current && ctx.fullLessonsRef.current.length > 0) ? ctx.fullLessonsRef.current : ctx.lessons;
        return linkPaidLessonsToAdvanceCredit(mapped, linkStudentId, coveredLessonIds, lessonSource, ctx.wrapMutation);
      }
      return mapped;
    });

    paymentsPromise.then(() => {
      if (pendingIncomeTx) {
        const tx = pendingIncomeTx;
        ctx.addFinanceTransaction({
          type: 'income',
          amount: tx.amount,
          accountId: tx.accountId,
          categoryId: 'cat_student_fees',
          date: today,
          note: tx.note,
          relatedStudentId: tx.relatedStudentId,
          relatedPaymentId: tx.relatedPaymentId
        });
      }
      if (coveredLessonIds.length > 0) {
        const idsSet = new Set(coveredLessonIds);
        // P14 (fifth-pass 2026-12-07, N2 residual): write the per-student
        // entries too, not just the top-level paid flags — the
        // markCyclePaymentPaid accumulator reads ONLY these entries, so
        // a lesson marked paid here without one was later re-stamped
        // with just the second instalment's share, and a cancel/un-pay
        // reversed too little. Shares follow the record's lesson order
        // (lessonId first, then lessonIds).
        const paidShares = coveredLessonPayment
          ? splitPaymentAcrossLessons(coveredLessonPayment.amountPaid, coveredLessonIds.length)
          : [];
        const dueShares = coveredLessonPayment
          ? splitPaymentAcrossLessons(coveredLessonPayment.amountDue, coveredLessonIds.length)
          : [];
        ctx.updateFullLessonsStorage(allLessons => allLessons.map(l => {
          if (idsSet.has(l.id)) {
            const shareIdx = coveredLessonIds.indexOf(l.id);
            const entry = coveredLessonPayment ? {
              studentId: coveredLessonPayment.studentId,
              studentName: coveredLessonPayment.studentName,
              paymentStatus: 'paid' as PaymentStatus,
              amountPaid: paidShares[shareIdx] ?? paidShares[paidShares.length - 1] ?? 0,
              amountDue: dueShares[shareIdx] ?? dueShares[dueShares.length - 1] ?? 0
            } : undefined;
            return ctx.wrapMutation({
              ...l,
              paymentStatus: 'paid',
              // F-P2-10: never invent a 200 EGP amountPaid.
              amountPaid: l.amountPaid || l.amountDue || 0,
              studentPayments: entry
                ? { ...(l.studentPayments || {}), [entry.studentId]: entry }
                : l.studentPayments,
              report: l.report ? {
                ...l.report,
                paymentStatus: 'paid',
                amountPaid: l.report.amountPaid || l.amountPaid || l.amountDue || 0,
                studentPayments: entry
                  ? { ...(l.report.studentPayments || {}), [entry.studentId]: entry }
                  : l.report.studentPayments
              } : undefined
            } as Lesson);
          }
          return l;
        }));
      }
      if (refundUnmarksLessonIds.length > 0) {
        const idsSet = new Set(refundUnmarksLessonIds);
        ctx.updateFullLessonsStorage(allLessons => {
          // N9-F6: clear the refunded student's per-student entries too —
          // the old top-level-only flip left isLessonEffectivelyPaidForStudent
          // true, so the refunded debt stayed invisible in due cycles,
          // dispatch reminders and the standalone-record loop. The helper
          // recomputes each lesson from the entries that remain (another
          // student's paid entry keeps the lesson 'partial', not 'pending').
          const cleared = removeStudentPaymentFromLessons(allLessons, {
            studentId: linkStudentId,
            lessonIds: refundUnmarksLessonIds,
            lessonDates: []
          });
          return cleared.map((l, i) => {
            if (!idsSet.has(l.id)) return l;
            if (cleared[i] !== allLessons[i]) return ctx.wrapMutation(cleared[i]);
            // No settled entry existed (legacy top-level-only paid flag) —
            // fall back to the old top-level flip so the refund still shows.
            return ctx.wrapMutation({
              ...l,
              paymentStatus: 'pending',
              // Fully refunded: nothing was collected for this lesson.
              // Partially refunded: the remaining collected amount lives
              // on the record — attributing it per lesson would be a guess.
              amountPaid: refundRemainingPaid === 0 ? 0 : (l.amountPaid || 0),
              report: l.report ? {
                ...l.report,
                paymentStatus: 'pending',
                amountPaid: refundRemainingPaid === 0 ? 0 : (l.report.amountPaid || l.amountPaid || 0)
              } : undefined
            } as Lesson);
          });
        });
      }
      if (refundedAmount > 0) {
        // F-P2-12: reverse the refunded money out of Finance — the linked
        // income transaction(s) are deleted/shrunk, so the account balance
        // no longer counts money that was given back.
        ctx.reverseRecordIncomeTransactions(paymentId, refundedAmount);
      }
    }).catch(() => {
      // The storage write itself already logs the failure; the lesson and
      // reversal steps simply do not run when the refund never landed.
    });

    /* confetti removed */
}


export function addPaymentRecordImpl(ctx: AppCtx, record: Omit<PaymentRecord, 'id'>) {const rem = Math.max(0, (record.amountDue || 0) - (record.amountPaid || 0) - (record.discountAmount || 0));
    const newRecord: PaymentRecord = ctx.wrapMutation({
      ...record,
      id: `p_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`,
      remainingBalance: rem,
      createdAt: new Date().toISOString()
    } as PaymentRecord);
    ctx.updateFullPaymentsStorage(prev => [newRecord, ...prev]);
}


export function markCyclePaymentPaidImpl(ctx: AppCtx, data: {
    studentId: string;
    studentName: string;
    groupId: string;
    groupName: string;
    amountDue: number;
    amountPaid: number;
    lessonDates: string[];
    lessonIds: string[];
    existingPaymentRecordId?: string;
    notes?: string;
    accountId?: string;
  }) {// P2-3 (re-review 2026-12-01): a cycle with no amount due is "no
    // price", never "0 due" — it must never be markable as paid. (Due
    // cycles exclude zero cycles, so this is defence in depth; the
    // prorate modal passes a teacher-typed amount that could still be 0.)
    if ((data.amountDue ?? 0) <= 0 && (data.amountPaid ?? 0) <= 0) {
      ctx.triggerToast(ctx._t('لا يمكن تعليم الدورة مدفوعة — لا يوجد سعر مسجّل لها. أدخل السعر أولاً.', 'Cannot mark this cycle paid — it has no price recorded. Enter the price first.', 'Dieser Zyklus kann nicht als bezahlt markiert werden – es ist kein Preis hinterlegt. Bitte zuerst den Preis eintragen.'));
      return Promise.resolve({ ok: false, error: 'no-price' });
    }
    const today = formatLocalDate();
    // M22 (2026-12-06): no explicit account → the DEFAULT cash account.
    const targetAccountId = resolveFinanceAccountId(data.accountId, ctx.financeAccounts);
    const targetIds = new Set((data.lessonIds || []).filter(id => !id.startsWith('virtual_')));

    const existingSources = (ctx.fullPaymentsRef.current && ctx.fullPaymentsRef.current.length > 0) ? ctx.fullPaymentsRef.current : ctx.payments;
    const recordRealIds = (p: any): string[] => [
      ...(p.lessonId ? [p.lessonId] : []),
      ...(Array.isArray(p.lessonIds) ? p.lessonIds : [])
    ].filter((id: any) => id && !id.startsWith('virtual_'));
    // Exact-set match first (same billing unit, same lessons).
    const exactSetMatch = (!data.existingPaymentRecordId && targetIds.size > 0)
      ? existingSources.find(p => {
          if (!p || p.deleted || p.studentId !== data.studentId) return false;
          const recIds = recordRealIds(p);
          return recIds.length === targetIds.size && recIds.every(id => targetIds.has(id));
        })
      : undefined;
    // GUARD (push 17 — one lesson = one payment record): the exact
    // set match above misses a paid record that covers only some of
    // these lessons (e.g. a single-lesson record made when the
    // lesson was marked paid, now settled again as a whole cycle).
    // Fall back to ANY record for this student that already contains
    // one of the target lessons — even if already 'paid' — and update
    // it in place instead of minting a second record for the same
    // lesson. The updater's accumulate math keeps re-settling an
    // already-paid record a no-op.
    // F5 (fourth-pass 2026-12-07): never hijack a record whose lessons
    // are a strict subset of the target cycle when the incoming payment
    // exceeds that record's own due — the single-lesson 400/400 record
    // above used to be re-settled at 1600/400 with all four lesson ids.
    const fallbackMatch = (!data.existingPaymentRecordId && targetIds.size > 0 && !exactSetMatch)
      ? existingSources.find(p => {
          if (!p || p.deleted || p.studentId !== data.studentId) return false;
          if (!recordRealIds(p).some(id => targetIds.has(id))) return false;
          return !shouldSkipFallbackPaymentMatch(recordRealIds(p), [...targetIds], data.amountPaid, p.amountDue);
        })
      : undefined;
    const matchedExistingRecord = data.existingPaymentRecordId
      ? existingSources.find(p => p && !p.deleted && p.id === data.existingPaymentRecordId)
      : (exactSetMatch ?? fallbackMatch);
    // F5: whether the match came from the overlap fallback (not an
    // explicit id, not the exact set) — the updater caps such a paid
    // record at its own due instead of re-settling it at the cycle total.
    const matchedViaFallback = !data.existingPaymentRecordId && !exactSetMatch && !!fallbackMatch;

    const resolvedExistingId = data.existingPaymentRecordId || matchedExistingRecord?.id;
    let finalPaymentId = resolvedExistingId || buildCyclePaymentId(data.studentId);

    // N2/N12 (third-pass 2026-12-07): whether THIS payment fully settles
    // the cycle, mirroring the updater's own accumulate math below (a
    // partial record's previous paid amount accumulates; an already-paid
    // record re-marked at/below its total is already settled). The lesson
    // entries and the duplicate-settle branch both read this — a partial
    // payment must never stamp lessons 'paid' or settle a duplicate.
    const recordDueForSettle = matchedExistingRecord?.amountDue ?? data.amountDue;
    const recordDiscountForSettle = Number(matchedExistingRecord?.discountAmount || 0);
    // P14 (fifth-pass 2026-12-07): captured at function scope — the lesson
    // accumulator below (in the updateFullLessonsStorage callback) reads it
    // as the fallback for a prior instalment's share. It was previously
    // declared inside the else block below, which left the later use
    // out of scope (TS2304).
    const prevPaidForSettle = matchedExistingRecord?.status === 'partial' ? (matchedExistingRecord.amountPaid || 0) : 0;
    let recordFullySettled: boolean;
    if (matchedExistingRecord?.status === 'paid' && data.amountPaid <= (matchedExistingRecord.amountPaid || 0)) {
      recordFullySettled = true;
    } else {
      recordFullySettled = computePaymentRemainingBalance(recordDueForSettle, prevPaidForSettle + data.amountPaid, recordDiscountForSettle) <= 0;
    }

    // F-P2-18: capture the storage promises so the caller can learn
    // whether the writes actually persisted (a failure used to vanish
    // into an unhandled rejection while the toast claimed success).
    const paymentsPromise = ctx.updateFullPaymentsStorage(prev => {
      let updatedExisting = false;

      const next = prev.map(p => {
        if (resolvedExistingId && p.id === resolvedExistingId) {
          updatedExisting = true;
          finalPaymentId = p.id;
          // H10 / R1-5 (2026-12-06): re-marking an already-paid record with
          // an amount at or below its recorded total changes nothing — the
          // payment is already settled. Without this, a retry (or a third
          // mark-paid tap) re-settled the record at the incremental amount
          // and regressed amountPaid.
          if (p.status === 'paid' && data.amountPaid <= (p.amountPaid || 0)) {
            return p;
          }
          const prevPaid = p.status === 'partial' ? (p.amountPaid || 0) : 0;
          const discount = Number(p.discountAmount || 0);
          let totalPaid = Math.round((prevPaid + data.amountPaid) * 100) / 100;
          // F5 (fourth-pass 2026-12-07): a paid record reached through the
          // overlap fallback keeps its own due as a ceiling and keeps its
          // own lesson set — the cycle payment still settles the lessons
          // (recordFullySettled below), but the record itself must never
          // read paid-above-due or claim lessons it never billed. (The
          // income tx still books the full cash collected — see the H10
          // reconcile below — so no money is lost by the cap.)
          const cappedByFallback = matchedViaFallback && p.status === 'paid';
          if (cappedByFallback) totalPaid = Math.min(totalPaid, Number(p.amountDue) || 0);
          const nextRemaining = Math.max(0, Math.round((p.amountDue - discount - totalPaid) * 100) / 100);
          return ctx.wrapMutation({
            ...p,
            amountPaid: totalPaid,
            remainingBalance: nextRemaining,
            // R1-12 (2026-12-06): keep the original paid date — re-marking
            // must not make the payment look freshly paid. A first
            // completion (no paid date yet) still stamps today.
            status: derivePaymentRecordStatus(totalPaid, p.amountDue, discount),
            paidDate: p.paidDate || today,
            lessonDates: cappedByFallback ? p.lessonDates : data.lessonDates,
            lessonIds: cappedByFallback ? p.lessonIds : data.lessonIds,
            financeAccountId: targetAccountId,
            notes: data.notes || `Bezahlt am ${today}`
          } as PaymentRecord);
        }
        // Settle any duplicate or lingering pending record for the same student whose lesson IDs are covered
        // P2-15 (review round 3): a pending record with no price
        // (amountDue 0) must never be settled as paid by another cycle's
        // payment — leave it pending until a price is set.
        // N12 (third-pass 2026-12-07): a PARTIAL payment must never fully
        // settle a duplicate — only a payment that fully settles the cycle
        // settles the duplicate billing of it. Otherwise the duplicate
        // stays open with its own remaining balance.
        if (recordFullySettled && (p.amountDue ?? 0) > 0 && shouldSettlePendingCycleRecord(p, { studentId: data.studentId, lessonIds: data.lessonIds, lessonDates: data.lessonDates })) {
          return ctx.wrapMutation({
            ...p,
            status: 'paid',
            amountPaid: p.amountDue,
            remainingBalance: 0,
            paidDate: p.paidDate || today,
            notes: `${p.notes || ''} (مسدد بالكامل)`.trim()
          } as PaymentRecord);
        }
        return p;
      });

      if (!updatedExisting) {
        // M26 / R1-20 (2026-12-06): the new record's status is derived
        // from its amounts — never hardcoded 'paid' with zero remaining.
        // A partial first payment used to be recorded as a fully-paid
        // cycle and the remaining debt silently vanished.
        const newRemaining = Math.max(0, Math.round((data.amountDue - data.amountPaid) * 100) / 100);
        const newStatus: PaymentStatus = newRemaining === 0 ? 'paid' : (data.amountPaid > 0 ? 'partial' : 'pending');
        const newRecord: PaymentRecord = ctx.wrapMutation({
          id: finalPaymentId,
          studentId: data.studentId,
          studentName: data.studentName,
          groupId: data.groupId,
          groupName: data.groupName,
          amountDue: data.amountDue,
          amountPaid: data.amountPaid,
          remainingBalance: newRemaining,
          dueDate: today,
          paidDate: newStatus === 'paid' ? today : undefined,
          status: newStatus,
          financeAccountId: targetAccountId,
          lessonDates: data.lessonDates,
          lessonIds: data.lessonIds,
          notes: data.notes || `Bezahlt am ${today}`,
          createdAt: new Date().toISOString()
        } as PaymentRecord);
        // N11: lessons paid here consume advance credit that waived them.
        const lessonSource = (ctx.fullLessonsRef.current && ctx.fullLessonsRef.current.length > 0) ? ctx.fullLessonsRef.current : ctx.lessons;
        return linkPaidLessonsToAdvanceCredit([newRecord, ...next], data.studentId, data.lessonIds, lessonSource, ctx.wrapMutation);
      }
      // N11: lessons paid here consume advance credit that waived them.
      const lessonSource = (ctx.fullLessonsRef.current && ctx.fullLessonsRef.current.length > 0) ? ctx.fullLessonsRef.current : ctx.lessons;
      return linkPaidLessonsToAdvanceCredit(next, data.studentId, data.lessonIds, lessonSource, ctx.wrapMutation);
    });

    // Update all covered lessons by lesson ID so paying one lesson never marks other lessons on the same date
    const targetDates = new Set<string>();
    if (targetIds.size === 0) {
      (data.lessonDates || []).forEach(dStr => {
        const match = dStr?.match(/(\d{1,2}\/\d{1,2}\/\d{4}|\d{4}-\d{1,2}-\d{1,2})/);
        if (match) targetDates.add(normalizeDateToISO(match[1]));
      });
    }

    // F-P2-18: capture the storage promise — see paymentsPromise above.
    const lessonsPromise = ctx.updateFullLessonsStorage(allLessons => {
      const matchingIndices: number[] = [];
      allLessons.forEach((l, idx) => {
        const matchesId = targetIds.has(l.id);
        const matchesDate = targetIds.size === 0 && (l.studentId === data.studentId || (l.groupId && l.groupId === data.groupId)) && targetDates.has(normalizeDateToISO(l.date));
        if (matchesId || matchesDate) {
          matchingIndices.push(idx);
        }
      });

      const splitCount = matchingIndices.length > 0 ? matchingIndices.length : Math.max(1, data.lessonIds.length);
      // P14 (fifth-pass 2026-12-07, N2 residual): the accumulator below
      // must add only the NEW money this call brings, and must credit the
      // money a prior instalment already collected. `data.amountPaid` is
      // new money except on an H10 no-op re-mark of an already-paid
      // record (re-adding it double-counted the lesson on every retry);
      // a paid record re-settled above its total brings only the excess.
      // And a prior instalment paid via recordPayment never wrote
      // per-student entries, so its share is invisible to prevEntryPaid
      // — `priorShares` carries this call's share of the record's
      // previous paid amount (prevPaidForSettle, captured before this
      // write) as the fallback.
      const newMoneyTotal = (matchedExistingRecord?.status === 'paid' && data.amountPaid <= (matchedExistingRecord.amountPaid || 0))
        ? 0
        : (matchedExistingRecord?.status === 'paid'
          ? Math.max(0, round2(data.amountPaid - (matchedExistingRecord.amountPaid || 0)))
          : data.amountPaid);
      const shares = splitPaymentAcrossLessons(newMoneyTotal, splitCount);
      const priorShares = splitPaymentAcrossLessons(prevPaidForSettle, splitCount);
      const dueShares = splitPaymentAcrossLessons(recordDueForSettle, splitCount);
      const shareByLessonIndex = new Map<number, number>();
      const priorShareByLessonIndex = new Map<number, number>();
      const dueShareByLessonIndex = new Map<number, number>();
      matchingIndices.forEach((lessonIdx, orderIdx) => {
        shareByLessonIndex.set(lessonIdx, shares[orderIdx] ?? shares[shares.length - 1]);
        priorShareByLessonIndex.set(lessonIdx, priorShares[orderIdx] ?? priorShares[priorShares.length - 1]);
        dueShareByLessonIndex.set(lessonIdx, dueShares[orderIdx] ?? dueShares[dueShares.length - 1]);
      });

      return allLessons.map((l, idx) => {
        if (shareByLessonIndex.has(idx)) {
          const perLessonFee = shareByLessonIndex.get(idx)!;
          const perLessonDue = dueShareByLessonIndex.get(idx)!;
          const currentStudentPayments = l.studentPayments || {};
          // N2 (third-pass 2026-12-07): a partial cycle payment must NOT
          // stamp the lesson 'paid'. The entry accumulates (previous paid
          // + this instalment's share) and reads 'partial' until the
          // record is fully settled — otherwise the remaining debt
          // vanishes from the due-cycles list, which reads these entries.
          const prevEntry: any = currentStudentPayments[data.studentId]
            || (l.report?.studentPayments as any)?.[data.studentId];
          const prevEntryPaid = Number(prevEntry?.amountPaid ?? prevEntry?.amount ?? 0) || 0;
          // P14: the entry already carries the money prior mark-paid
          // instalments attributed to this lesson; the record's previous
          // paid amount may hold MORE (a recordPayment instalment wrote
          // no entry). Credit the larger of the two as the prior money —
          // never both — then add this instalment's share.
          const priorShare = priorShareByLessonIndex.get(idx) ?? 0;
          const cumulativePaid = round2(Math.max(prevEntryPaid, priorShare) + perLessonFee);
          const entryStatus: PaymentStatus = recordFullySettled
            ? 'paid'
            : (cumulativePaid > 0 ? 'partial' : 'pending');
          const updatedStudentPayments = {
            ...currentStudentPayments,
            [data.studentId]: {
              studentId: data.studentId,
              studentName: data.studentName,
              paymentStatus: entryStatus,
              amountPaid: cumulativePaid,
              amountDue: perLessonDue
            }
          };

          const isGroupLesson = Boolean(l.groupId);
          let allGroupStudentsPaid = false;
          if (isGroupLesson) {
            const groupSts = ctx.students.filter(s => s.groupId === l.groupId && !s.deleted && s.status !== 'archived');
            allGroupStudentsPaid = groupSts.length > 0 && groupSts.every(gst => {
              const sp = updatedStudentPayments[gst.id];
              return sp?.paymentStatus === 'paid' || (sp as any)?.status === 'paid'
                || sp?.paymentStatus === 'exempted' || (sp as any)?.status === 'exempted';
            });
          }

          const overallStatus = isGroupLesson
            ? (allGroupStudentsPaid ? 'paid' : 'partial')
            : entryStatus;

          const totalPaidOnLesson = Object.values(updatedStudentPayments).reduce(
            (sum: number, sp: any) => sum + (sp?.amountPaid || sp?.amount || 0), 0
          );

          return ctx.wrapMutation({
            ...l,
            paymentStatus: overallStatus,
            amountPaid: totalPaidOnLesson,
            studentPayments: updatedStudentPayments,
            report: l.report ? {
              ...l.report,
              paymentStatus: overallStatus,
              amountPaid: totalPaidOnLesson,
              studentPayments: updatedStudentPayments
            } : undefined
          } as any);
        }
        return l;
      });
    });

    // N31 (third-pass 2026-12-07): the income reconciliation runs only
    // AFTER the payment write resolves. Minting it synchronously left
    // orphan income in Finance when the durable payment write failed.
    paymentsPromise.then(() => {
      if (data.amountPaid > 0) {
        const txNote = `دورة دراسية: ${data.studentName} (${data.groupName})` + (data.notes ? ` - ${data.notes}` : '');
        // H10 (2026-12-06): the income for a cycle is ONE transaction for
        // the record's TOTAL paid amount — never one per mark-paid tap. A
        // record settled in two instalments has two txs; re-marking paid used
        // to update the FIRST tx to the full amount while the second stayed,
        // double-counting income. Reconcile: keep the first linked tx at the
        // record total, delete any extra linked txs. An already-paid record
        // re-settled with an amount at or below its recorded total keeps
        // that total (idempotent re-mark).
        const prevPaidForTx = matchedExistingRecord?.status === 'partial' ? (matchedExistingRecord.amountPaid || 0) : 0;
        let totalPaidForTx = Math.round((prevPaidForTx + data.amountPaid) * 100) / 100;
        if (matchedExistingRecord?.status === 'paid' && data.amountPaid <= (matchedExistingRecord.amountPaid || 0)) {
          totalPaidForTx = matchedExistingRecord.amountPaid || 0;
        }
        const linkedTxs = ctx.financeTransactions.filter(
          tx => !tx.deleted && tx.type === 'income' && tx.relatedPaymentId === finalPaymentId
        );
        if (linkedTxs.length > 0) {
          ctx.updateFinanceTransaction(linkedTxs[0].id, {
            amount: totalPaidForTx,
            accountId: targetAccountId,
            note: txNote
          });
          linkedTxs.slice(1).forEach(tx => ctx.deleteFinanceTransaction(tx.id));
        } else {
          ctx.addFinanceTransaction({
            type: 'income',
            amount: totalPaidForTx,
            accountId: targetAccountId,
            categoryId: 'cat_student_fees',
            date: today,
            note: txNote,
            relatedStudentId: data.studentId,
            relatedPaymentId: finalPaymentId
          });
        }
      }
    }).catch(() => {
      // The payment write failed — no income is minted for it (N31).
    });

    // N2: the student reads 'paid' only when the cycle is fully settled;
    // a partial payment leaves them 'partial', never 'paid'.
    ctx.setStudents(prev => prev.map(s => s.id === data.studentId ? ctx.wrapMutation({ ...s, paymentStatus: recordFullySettled ? 'paid' : (data.amountPaid > 0 ? 'partial' : s.paymentStatus) } as Student) : s));
    autoSyncEngine.notifyMutation('payments', finalPaymentId);
    autoSyncEngine.notifyMutation('lessons', data.studentId);
    /* confetti removed */
    // F-P2-18: resolve with the real outcome of both storage writes —
    // ok:false (never a rejection) when either write failed.
    return Promise.all([paymentsPromise, lessonsPromise]).then(
      () => ({ ok: true as const }),
      (error: unknown) => ({ ok: false as const, error })
    );
}


export function markCyclePaymentNotYetImpl(ctx: AppCtx, data: {
    studentId: string;
    studentName: string;
    groupId: string;
    groupName: string;
    amountDue: number;
    lessonDates: string[];
    lessonIds: string[];
    existingPaymentRecordId?: string;
  }) {// N28 (third-pass 2026-12-07): with no id, resolve the record first —
    // an existing open record for the same student with overlapping lesson
    // ids is updated in place instead of minting a duplicate pending
    // record (a rapid double-tap used to mint two records for one cycle
    // and double-count the due total).
    let resolvedExistingId = data.existingPaymentRecordId;
    if (!resolvedExistingId) {
      const sources = (ctx.fullPaymentsRef.current && ctx.fullPaymentsRef.current.length > 0) ? ctx.fullPaymentsRef.current : ctx.payments;
      const targetIds = new Set((data.lessonIds || []).filter(id => id && !id.startsWith('virtual_')));
      const found = targetIds.size > 0 ? sources.find(p => {
        if (!p || p.deleted || p.studentId !== data.studentId) return false;
        if (p.status === 'paid' || p.status === 'exempted') return false;
        const recIds = [...(p.lessonIds || []), ...(p.lessonId ? [p.lessonId] : [])].filter(id => id && !id.startsWith('virtual_'));
        return recIds.some(id => targetIds.has(id));
      }) : undefined;
      if (found) resolvedExistingId = found.id;
    }
    if (!resolvedExistingId) {
      const today = formatLocalDate();
      const newRecord: PaymentRecord = ctx.wrapMutation({
        // N9-F11: random suffix (as addPaymentRecord does) — two taps in
        // the same millisecond used to mint the same id twice.
        id: `pay_due_${data.studentId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        studentId: data.studentId,
        studentName: data.studentName,
        groupId: data.groupId,
        groupName: data.groupName,
        amountDue: data.amountDue,
        amountPaid: 0,
        remainingBalance: data.amountDue,
        dueDate: today,
        status: 'pending',
        lessonDates: data.lessonDates,
        lessonIds: data.lessonIds,
        notes: 'Noch offen (In Erwartung)',
        createdAt: new Date().toISOString()
      } as PaymentRecord);
      ctx.updateFullPaymentsStorage(prev => {
        // N9-F11: the N28 pre-check above reads a snapshot — two taps
        // before the first write lands both see no existing record and
        // both mint. Re-check inside the queued updater (which sees the
        // first write) and skip the mint when a live open record already
        // covers one of these lessons.
        const targetIds = new Set((data.lessonIds || []).filter(id => id && !id.startsWith('virtual_')));
        if (targetIds.size > 0) {
          const dup = prev.find(p => {
            if (!p || p.deleted || p.studentId !== data.studentId) return false;
            if (p.status === 'paid' || p.status === 'exempted') return false;
            const recIds = [...(p.lessonIds || []), ...(p.lessonId ? [p.lessonId] : [])].filter(id => id && !id.startsWith('virtual_'));
            return recIds.some(id => targetIds.has(id));
          });
          if (dup) return prev;
        }
        return [newRecord, ...prev];
      });
      return;
    }
    // M25 (2026-12-06): with an existing record the old code did nothing
    // — the "mark as unpaid invoice" tap in Finance silently failed and
    // the prorated invoice stayed settled. Update the record in place:
    // the passed amountDue is the NET amount still owed, so the record's
    // amountDue is rebuilt as paid + discount + that net amount (keeping
    // its remaining balance equal to the passed amount). Paid and exempted
    // records are never reopened this way.
    ctx.updateFullPaymentsStorage(prev => prev.map(p => {
      if (p.id !== resolvedExistingId || p.deleted || p.status === 'paid' || p.status === 'exempted') return p;
      if (!(data.amountDue > 0)) return p;
      const paid = Number(p.amountPaid || 0);
      const discount = Number(p.discountAmount || 0);
      const nextDue = Math.max(0, round2(paid + discount + data.amountDue));
      return ctx.wrapMutation({
        ...p,
        amountDue: nextDue,
        remainingBalance: computePaymentRemainingBalance(nextDue, paid, discount),
        status: derivePaymentRecordStatus(paid, nextDue, discount),
        paidDate: paid > 0 ? p.paidDate : undefined,
        lessonDates: data.lessonDates,
        lessonIds: data.lessonIds,
        notes: 'Noch offen (In Erwartung)'
      } as PaymentRecord);
    }));
}


export function recordAdvancePaymentImpl(ctx: AppCtx, data: {
    studentId: string;
    studentName: string;
    groupId: string;
    groupName: string;
    numberOfLessons: number;
    amount: number;
    accountId?: string;
    notes?: string;
  }) {// S8-60 (eighth review): a zero/negative advance is not a payment —
    // no FIFO materialization of debts, no status flip, no writes.
    if (!(Number(data.amount) > 0)) return;
    const today = formatLocalDate();
    // M22 (2026-12-06): no explicit account → the DEFAULT cash account.
    const targetAccountId = resolveFinanceAccountId(data.accountId, ctx.financeAccounts);
    const finalPaymentId = `pay_adv_${data.studentId}_${Date.now()}`;
    // P6: FIFO allocation — apply paid amount to oldest due debts first, preserve unpaid remainders,
    // and convert ONLY the excess cash into advance lesson credit (never double-counting money or income).
    // S8-19: the allocation is computed INSIDE the queued updater from
    // `prev` — computing it from a snapshot taken before the queue and
    // writing that snapshot back overwrote any payment change that
    // landed in between.
    let allocation: ReturnType<typeof allocateAdvancePaymentFifo> | null = null;
    const paymentsPromise = ctx.updateFullPaymentsStorage((prev) => {
      const currentLessonsSource = (ctx.fullLessonsRef.current && ctx.fullLessonsRef.current.length > 0)
        ? ctx.fullLessonsRef.current
        : ctx.lessons;
      allocation = allocateAdvancePaymentFifo(
        {
          studentId: data.studentId,
          studentName: data.studentName,
          groupId: data.groupId,
          groupName: data.groupName,
          numberOfLessons: data.numberOfLessons,
          amount: data.amount,
          accountId: targetAccountId,
          notes: data.notes,
          todayStr: today,
          paymentId: finalPaymentId
        },
        prev,
        ctx.students,
        ctx.groups,
        currentLessonsSource,
        ctx.wrapMutation
      );
      return allocation.updatedPayments;
    });

    // N31: side effects only after the payment write lands — and only
    // then is `allocation` (computed inside the updater) final.
    paymentsPromise.then(() => {
    if (!allocation) return;
    const settledAllocation = allocation;
    // Mark lessons covered by any debt record that became fully settled via FIFO
    if (settledAllocation.fullySettledLessonIds.length > 0) {
      const allocation = settledAllocation;
      const settledSet = new Set(allocation.fullySettledLessonIds);
      ctx.updateFullLessonsStorage(allLessons =>
        allLessons.map(l => {
          if (!l || !settledSet.has(l.id)) return l;
          const existingSp = l.studentPayments?.[data.studentId];
          const updatedStudentPayments = {
            ...(l.studentPayments || {}),
            [data.studentId]: {
              studentId: data.studentId,
              studentName: data.studentName,
              paymentStatus: 'paid' as const,
              amountPaid: existingSp?.amountDue || l.amountDue || 0,
              amountDue: existingSp?.amountDue || l.amountDue || 0
            }
          };
          const isGroupLesson = Boolean(l.groupId);
          let allGroupStudentsPaid = false;
          if (isGroupLesson) {
            const groupSts = ctx.students.filter(s => s.groupId === l.groupId && !s.deleted && s.status !== 'archived');
            allGroupStudentsPaid = groupSts.length > 0 && groupSts.every(gst => {
              const sp = updatedStudentPayments[gst.id];
              return sp?.paymentStatus === 'paid' || (sp as any)?.status === 'paid'
                || sp?.paymentStatus === 'exempted' || (sp as any)?.status === 'exempted';
            });
          }
          const overallStatus = isGroupLesson ? (allGroupStudentsPaid ? 'paid' : 'partial') : 'paid';
          return ctx.wrapMutation({
            ...l,
            paymentStatus: overallStatus,
            studentPayments: updatedStudentPayments,
            report: l.report ? {
              ...l.report,
              paymentStatus: overallStatus,
              studentPayments: updatedStudentPayments
            } : undefined
          } as any);
        })
      );
    }

    // Strictly ONE treasury income transaction for the cash actually received (`data.amount`)
    if (data.amount > 0) {
      const txNote = settledAllocation.allocatedToDebtAmount > 0 && settledAllocation.excessAdvanceAmount > 0
        ? `سداد FIFO (${settledAllocation.allocatedToDebtAmount} للديون + ${settledAllocation.excessAdvanceAmount} رصيد مقدم لعدد ${settledAllocation.excessAdvanceLessons} حصص): ${data.studentName} (${data.groupName})`
        : settledAllocation.allocatedToDebtAmount > 0
          ? `سداد ديون مستحقة FIFO: ${data.studentName} (${data.groupName})`
          : `سداد حصص مقدم: ${data.studentName} (${settledAllocation.excessAdvanceLessons} حصص - ${data.groupName})` + (data.notes ? ` - ${data.notes}` : '');
      ctx.addFinanceTransaction({
        type: 'income',
        amount: data.amount,
        accountId: targetAccountId,
        categoryId: 'cat_student_fees',
        date: today,
        note: txNote,
        relatedStudentId: data.studentId,
        relatedPaymentId: settledAllocation.primaryPaymentRecordId
      });
    }

    const hasRemainingUnpaidDebt = settledAllocation.updatedPayments.some(
      p => !p.deleted && p.studentId === data.studentId && p.status !== 'paid' && p.status !== 'exempted' && (p.remainingBalance ?? (p.amountDue - (p.amountPaid || 0) - (p.discountAmount || 0))) > 0
    );
    ctx.setStudents(prev => prev.map(s => s.id === data.studentId ? ctx.wrapMutation({ ...s, paymentStatus: hasRemainingUnpaidDebt ? 'partial' : 'paid' } as Student) : s));
    autoSyncEngine.notifyMutation('payments', settledAllocation.primaryPaymentRecordId);
    }).catch(() => {
      // The payment write failed — no income is minted for it (N31).
    });
    /* confetti removed */
}


export function exemptCyclePaymentImpl(ctx: AppCtx, data: {
    studentId: string;
    studentName: string;
    groupId: string;
    groupName: string;
    lessonIds: string[];
    existingPaymentRecordId?: string;
    notes?: string;
  }) {const today = formatLocalDate();

    // 1. Mark lessons as exempted — including the per-student payment
    // state in `studentPayments` and the lesson report (N29, third-pass
    // 2026-12-07: the old code left the report still reading 'paid' with
    // the old amounts while the lesson itself read 'exempted').
    // N9-F1: a shared group lesson exempts ONLY this student — see
    // applyCycleExemptionToLesson (S8-18 mirror). The old inline code
    // zeroed paymentStatus/amountDue/amountPaid on the whole lesson.
    if (data.lessonIds && data.lessonIds.length > 0) {
      ctx.updateFullLessonsStorage(prev => prev.map(l => {
        if (data.lessonIds.includes(l.id)) {
          const groupStudentIds = l.groupId
            ? ctx.students
              .filter(st => !st.deleted && st.status !== 'archived' && st.groupId === l.groupId)
              .map(st => st.id)
            : [];
          return ctx.wrapMutation(applyCycleExemptionToLesson(l, data.studentId, groupStudentIds));
        }
        return l;
      }));
    }

    // 2. Soft-delete the existing payment record (never hard-delete — the
    // record is money history) and save an exemption record with 0 amount.
    // H11 (2026-12-06): the old hard-delete kept the collected money in
    // Finance while the debt record vanished. The collected amount is
    // reversed out of Finance with the record.
    // N29 (third-pass 2026-12-07): with no record id, fall back to a
    // lesson-id lookup (as updateLessonPaymentStatus does) — otherwise the
    // lessons were zeroed while the payment record stayed fully live.
    const exemptSources = (ctx.fullPaymentsRef.current && ctx.fullPaymentsRef.current.length > 0) ? ctx.fullPaymentsRef.current : ctx.payments;
    const exemptRecordIds = (p: PaymentRecord): string[] =>
      Array.from(new Set([...(p.lessonIds || []), ...(p.lessonId ? [p.lessonId] : [])].filter(Boolean)));
    const exemptTarget = data.existingPaymentRecordId
      ? (ctx.fullPaymentsRef.current || []).find(p => p.id === data.existingPaymentRecordId)
      : exemptSources.find(p => {
          if (!p || p.deleted || p.studentId !== data.studentId || p.status === 'exempted') return false;
          const ids = exemptRecordIds(p);
          return ids.length > 0 && ids.some(id => (data.lessonIds || []).includes(id));
        });
    const resolvedExemptId = exemptTarget?.id;
    // Money to reverse out of Finance: the whole collected amount when
    // the record is fully covered by the exemption, otherwise only the
    // exempted lessons' pro-rata share of a fully-paid record.
    let collectedAmount = 0;
    if (exemptTarget) {
      const targetIds = exemptRecordIds(exemptTarget);
      const exemptedCount = targetIds.filter(id => (data.lessonIds || []).includes(id)).length;
      const fullyCovered = targetIds.length > 0 && exemptedCount >= targetIds.length;
      if (fullyCovered) {
        collectedAmount = exemptTarget.amountPaid || 0;
      } else if (exemptTarget.status === 'paid' && targetIds.length > 0 && exemptedCount > 0) {
        const share = Math.round(((Number(exemptTarget.amountDue) || 0) / targetIds.length) * exemptedCount * 100) / 100;
        collectedAmount = Math.min(exemptTarget.amountPaid || 0, share);
      }
    }
    // P13 (fifth-pass 2026-12-07, N31 residual): the Finance reversal
    // runs only AFTER the payment write resolves — the old synchronous
    // call deleted/shrank the income transaction while the dl_payments
    // write was still in flight, so a failed write left the record paid
    // with its money gone from Finance. Mirrors toggleQuickPaymentStatus.
    const paymentsPromise = ctx.updateFullPaymentsStorage(prev => {
      let remainingPayments = prev;
      if (resolvedExemptId) {
        const liveTarget = prev.find(p => p.id === resolvedExemptId);
        const targetIds = liveTarget ? exemptRecordIds(liveTarget) : [];
        const fullyCovered = targetIds.length > 0 && targetIds.every(id => (data.lessonIds || []).includes(id));
        if (fullyCovered) {
          remainingPayments = prev.map(p => p.id === resolvedExemptId ? ctx.wrapDeletion(p) : p);
        } else if (liveTarget && targetIds.length > 0) {
          // The record also bills lessons that stay payable: shrink it by
          // the exempted lessons' share instead of killing the whole debt
          // (same share math as exemptSingleLesson).
          const exemptedCount = targetIds.filter(id => (data.lessonIds || []).includes(id)).length;
          const share = Math.round(((Number(liveTarget.amountDue) || 0) / targetIds.length) * exemptedCount * 100) / 100;
          const nextDue = Math.max(0, round2((Number(liveTarget.amountDue) || 0) - share));
          const nextPaid = liveTarget.status === 'paid'
            ? Math.max(0, round2((Number(liveTarget.amountPaid) || 0) - share))
            : (Number(liveTarget.amountPaid) || 0);
          const discount = Number(liveTarget.discountAmount || 0);
          const remainingIds = (liveTarget.lessonIds || []).filter(id => !(data.lessonIds || []).includes(id));
          remainingPayments = prev.map(p => p.id === resolvedExemptId ? ctx.wrapMutation({
            ...p,
            amountDue: nextDue,
            amountPaid: nextPaid,
            remainingBalance: computePaymentRemainingBalance(nextDue, nextPaid, discount),
            status: derivePaymentRecordStatus(nextPaid, nextDue, discount),
            lessonId: p.lessonId && (data.lessonIds || []).includes(p.lessonId) ? (remainingIds[0] || undefined) : p.lessonId,
            lessonIds: remainingIds,
            paidDate: nextPaid > 0 ? p.paidDate : undefined
          } as PaymentRecord) : p);
        }
      }
      const exemptionRecord: PaymentRecord = ctx.wrapMutation({
        id: `pay_exempt_${data.studentId}_${Date.now()}`,
        studentId: data.studentId,
        studentName: data.studentName,
        groupId: data.groupId,
        groupName: data.groupName,
        amountDue: 0,
        amountPaid: 0,
        remainingBalance: 0,
        status: 'exempted',
        paymentType: 'exemption',
        dueDate: today,
        paidDate: today,
        lessonIds: data.lessonIds || [],
        notes: data.notes || 'تم الإعفاء من الدفع ومسح الاستحقاق',
        createdAt: new Date().toISOString()
      } as PaymentRecord);
      return [exemptionRecord, ...remainingPayments];
    });
    paymentsPromise.then(() => {
      if (exemptTarget && collectedAmount > 0) {
        ctx.reverseRecordIncomeTransactions(exemptTarget.id, collectedAmount);
      }
    }).catch(() => {
      // The payment write failed — no Finance reversal is applied.
    });

    autoSyncEngine.notifyMutation('payments', `exempt_${data.studentId}`);
    autoSyncEngine.notifyMutation('lessons', data.studentId);
}


export function exemptSingleLessonImpl(ctx: AppCtx, lessonId: string, notes?: string) {const today = formatLocalDate();
    const targetLesson = ctx.lessons.find(l => l.id === lessonId);
    if (!targetLesson) return;

    ctx.updateFullLessonsStorage(prev => prev.map(l => {
      if (l.id === lessonId) {
        // S8-18: a group lesson is exempted only in THIS student's entry
        // — zeroing the whole lesson erased every other student's fee.
        if (l.groupId && targetLesson.studentId) {
          const nextStudentPayments = {
            ...(l.studentPayments || {}),
            [targetLesson.studentId]: {
              ...((l.studentPayments || {})[targetLesson.studentId] || {}),
              studentId: targetLesson.studentId,
              paymentStatus: 'exempted' as PaymentStatus,
              status: 'exempted' as PaymentStatus,
              amountPaid: 0,
              amount: 0
            }
          };
          const groupStudentIds = ctx.students
            .filter(st => !st.deleted && st.status !== 'archived' && st.groupId === l.groupId)
            .map(st => st.id);
          return ctx.wrapMutation({
            ...l,
            studentPayments: nextStudentPayments,
            paymentStatus: groupStudentIds.length > 0
              ? deriveGroupLessonPaymentStatus(nextStudentPayments as any, groupStudentIds)
              : l.paymentStatus,
            report: l.report ? { ...l.report, studentPayments: nextStudentPayments as any } : l.report
          } as Lesson);
        }
        return ctx.wrapMutation({
          ...l,
          paymentStatus: 'exempted' as PaymentStatus,
          amountDue: 0,
          amountPaid: 0
        } as Lesson);
      }
      return l;
    }));

    // H11 (2026-12-06): a multi-lesson record keeps the exempted lesson's
    // share in its amounts no longer — drop the lesson and its share of the
    // price. A record already paid in full gives that share back (same
    // money-back rule as cancelling a paid lesson); a pending/partial
    // record just owes less. Single-lesson records still die with the
    // lesson. (lessonId + lessonIds can name the same lesson twice — the
    // id set is deduplicated before counting.)
    const lessonDateIso = targetLesson.date ? normalizeDateToISO(targetLesson.date) : '';
    const recordLessonIds = (p: PaymentRecord): string[] =>
      Array.from(new Set([...(p.lessonIds || []), ...(p.lessonId ? [p.lessonId] : [])].filter(Boolean)));
    const exemptSources = (ctx.fullPaymentsRef.current && ctx.fullPaymentsRef.current.length > 0) ? ctx.fullPaymentsRef.current : ctx.payments;
    const exemptPlans: { recordId: string; share: number; wasPaid: boolean }[] = [];
    exemptSources.forEach(p => {
      if (!p || p.deleted || p.status === 'exempted') return;
      // S8-18: only this student's records — a shared lesson id must not
      // exempt (or reverse) another student's money.
      if (targetLesson.studentId && p.studentId !== targetLesson.studentId) return;
      const ids = recordLessonIds(p);
      if (!ids.includes(lessonId)) return;
      // S8-18: single-lesson records get a reversal plan too — they used
      // to be hard-deleted with their collected income left in Finance.
      const share = ids.length <= 1
        ? (Number(p.amountPaid) || 0)
        : Math.round(((Number(p.amountDue) || 0) / ids.length) * 100) / 100;
      exemptPlans.push({ recordId: p.id, share, wasPaid: p.status === 'paid' || (Number(p.amountPaid) || 0) > 0 });
    });

    // P13 (fifth-pass 2026-12-07, N31 residual): same staging as
    // exemptCyclePayment — reverse Finance income only after the
    // payment write resolves, mirroring toggleQuickPaymentStatus.
    const paymentsPromise = ctx.updateFullPaymentsStorage(prev => {
      const updated = prev
        .map(p => {
          if (p.deleted || p.status === 'exempted') return p;
          if (targetLesson.studentId && p.studentId !== targetLesson.studentId) return p;
          const ids = recordLessonIds(p);
          if (!ids.includes(lessonId)) return p;
          // S8-18: soft-delete the single-lesson record (tombstone syncs,
          // income reversed via exemptPlans) instead of hard-filtering it.
          if (ids.length <= 1) return ctx.wrapDeletion(p);
          const plan = exemptPlans.find(r => r.recordId === p.id);
          const share = plan ? plan.share : Math.round(((Number(p.amountDue) || 0) / ids.length) * 100) / 100;
          const remainingIds = (p.lessonIds || []).filter(id => id !== lessonId);
          const lessonIdGone = p.lessonId === lessonId || !p.lessonId;
          const nextDue = Math.max(0, round2((Number(p.amountDue) || 0) - share));
          const nextPaid = p.status === 'paid' ? Math.max(0, round2((Number(p.amountPaid) || 0) - share)) : (Number(p.amountPaid) || 0);
          const discount = Number(p.discountAmount || 0);
          const remainingDates = (p.lessonDates || []).filter(d => {
            if (!lessonDateIso) return true;
            const m = d?.match(/(\d{1,2}\/\d{1,2}\/\d{4}|\d{4}-\d{1,2}-\d{1,2})/);
            return !(m && normalizeDateToISO(m[1]) === lessonDateIso);
          });
          return ctx.wrapMutation({
            ...p,
            amountDue: nextDue,
            amountPaid: nextPaid,
            remainingBalance: computePaymentRemainingBalance(nextDue, nextPaid, discount),
            status: derivePaymentRecordStatus(nextPaid, nextDue, discount),
            lessonId: lessonIdGone ? (remainingIds[0] || undefined) : p.lessonId,
            lessonIds: remainingIds,
            lessonDates: remainingDates,
            paidDate: nextPaid > 0 ? p.paidDate : undefined
          } as PaymentRecord);
        });
      const exemptionRecord: PaymentRecord = ctx.wrapMutation({
        id: `pay_exempt_l_${lessonId}_${Date.now()}`,
        studentId: targetLesson.studentId || '',
        studentName: targetLesson.studentName || targetLesson.groupName || targetLesson.title,
        groupId: targetLesson.groupId || '',
        groupName: targetLesson.groupName || 'Gruppe',
        lessonId: targetLesson.id,
        lessonIds: [targetLesson.id],
        amountDue: 0,
        amountPaid: 0,
        remainingBalance: 0,
        dueDate: targetLesson.date || today,
        paidDate: today,
        status: 'exempted',
        paymentType: 'exemption',
        notes: notes || 'تم الإعفاء من الدفع للحصة الفردية ومسح الاستحقاق',
        createdAt: new Date().toISOString()
      } as PaymentRecord);
      return [exemptionRecord, ...updated];
    });
    paymentsPromise.then(() => {
      exemptPlans.forEach(plan => {
        if (plan.wasPaid && plan.share > 0) ctx.reverseRecordIncomeTransactions(plan.recordId, plan.share);
      });
    }).catch(() => {
      // The payment write failed — no Finance reversal is applied.
    });

    autoSyncEngine.notifyMutation('lessons', lessonId);
}


export function toggleQuickPaymentStatusImpl(ctx: AppCtx, paymentId: string) {const today = formatLocalDate();
    // H9 (2026-12-06): a 0-amount record can never be marked paid — no
    // price, no payment. Refuse with the price prompt instead of writing
    // a paid record with 0 due / 0 paid. (Un-paying a paid record is
    // unaffected — the toggle's other direction.)
    const targetRec = ctx.payments.find(p => p.id === paymentId)
      || (ctx.fullPaymentsRef.current || []).find(p => p.id === paymentId);
    // S8-17: an exempted record is settled by exemption — the quick
    // toggle must never convert it into a payment.
    if (targetRec && (targetRec.status === 'exempted' || targetRec.paymentType === 'exemption')) {
      return;
    }
    if (targetRec && targetRec.status !== 'paid' && (targetRec.amountDue || 0) <= 0) {
      ctx.triggerToast(ctx._t('لا يمكن تعليم الدورة مدفوعة — لا يوجد سعر مسجّل لها. أدخل السعر أولاً.', 'Cannot mark this cycle paid — it has no price recorded. Enter the price first.', 'Dieser Zyklus kann nicht als bezahlt markiert werden – es ist kein Preis hinterlegt. Bitte zuerst den Preis eintragen.'));
      return;
    }
    // S8-17: derive the student BEFORE the async write — the updater
    // runs inside the payment queue, so reading a variable it sets
    // synchronously afterwards always saw '' and the student status
    // never updated.
    const targetStId = targetRec?.studentId || '';
    let newStStatus: PaymentStatus = 'pending';
    // M22 (2026-12-06): no explicit account → the DEFAULT cash account.
    const targetAccountId = resolveFinanceAccountId(undefined, ctx.financeAccounts);
    // N3/N14/N31 (third-pass 2026-12-07): Finance side-effects are staged
    // here and applied only AFTER the payment write resolves (see .then
    // below) — never inside the updater, and never for money already
    // collected. The pay branch books only the REMAINDER, and the un-pay
    // branch reverses ALL linked income, not just the first transaction.
    let pendingIncomeTx: { amount: number; accountId: string; note: string; relatedStudentId: string; relatedPaymentId: string } | null = null;
    let pendingReversal: { paymentId: string; amount: number } | null = null;
    // F2 (fourth-pass 2026-12-07): the lesson-level entries the record's
    // payment wrote — cleared only after the payment write lands (N31).
    let pendingLessonClear: { studentId: string; groupId?: string; lessonIds: string[]; lessonDates: string[] } | null = null;

    const paymentsPromise = ctx.updateFullPaymentsStorage(prev => prev.map(p => {
      if (p.id === paymentId) {
        if (p.status === 'exempted' || p.paymentType === 'exemption') return p;
        const isPaid = p.status === 'paid' || (p.amountPaid >= p.amountDue && p.amountDue > 0);
        if (isPaid) {
          newStStatus = 'pending';
          // N14: reverse every linked income transaction for the amount
          // actually collected — a record settled in two instalments has
          // two txs, and voiding only the first left orphan income.
          pendingReversal = { paymentId, amount: p.amountPaid || 0 };
          // F2: the lessons this record paid for still carry 'paid'
          // studentPayments entries (written by markCyclePaymentPaid).
          // Without clearing them the reopened debt stays invisible in
          // every due surface — the lessons look paid while the record
          // is pending again.
          pendingLessonClear = {
            studentId: p.studentId,
            groupId: p.groupId,
            lessonIds: [...(p.lessonIds || []), ...(p.lessonId ? [p.lessonId] : [])],
            lessonDates: p.lessonDates || []
          };
          return ctx.wrapMutation({
            ...p,
            amountPaid: 0,
            // N9-F5: the remainder is due − paid − discount — writing
            // amountDue alone re-adds the discount to the reopened debt.
            remainingBalance: computePaymentRemainingBalance(p.amountDue, 0, p.discountAmount),
            status: 'pending',
            paidDate: undefined
          } as PaymentRecord);
        } else {
          // H9 defence in depth: the pre-check above normally refuses a
          // 0-amount record, but the storage updater must never write a
          // paid record with 0 due even if the pre-check raced past it.
          // (The student status below only flips when the record does.)
          if ((p.amountDue || 0) <= 0) {
            return p;
          }
          newStStatus = 'paid';
          // N3: book only the remainder (due − paid − discount), never the
          // full amountDue again — a partial record's already-paid money
          // was booked once already. Skip the tx entirely when the
          // remainder is 0 (e.g. a discount settles the rest).
          const remainder = computePaymentRemainingBalance(p.amountDue, p.amountPaid, p.discountAmount);
          if (remainder > 0) {
            pendingIncomeTx = {
              amount: remainder,
              accountId: p.financeAccountId || targetAccountId,
              note: `سداد اشتراك (1-كليك): ${p.studentName} (${p.groupName})`,
              relatedStudentId: p.studentId,
              relatedPaymentId: p.id
            };
          }
          return ctx.wrapMutation({
            ...p,
            amountPaid: round2((p.amountPaid || 0) + remainder),
            remainingBalance: 0,
            status: 'paid',
            paidDate: today,
            financeAccountId: p.financeAccountId || targetAccountId
          } as PaymentRecord);
        }
      }
      return p;
    }));

    // N31: mint/reverse Finance transactions only once the payment write
    // has persisted — a failed write must leave no orphan income behind.
    paymentsPromise.then(() => {
      if (pendingIncomeTx) {
        const tx = pendingIncomeTx;
        ctx.addFinanceTransaction({
          type: 'income',
          amount: tx.amount,
          accountId: tx.accountId,
          categoryId: 'cat_student_fees',
          date: today,
          note: tx.note,
          relatedStudentId: tx.relatedStudentId,
          relatedPaymentId: tx.relatedPaymentId
        });
      }
      if (pendingReversal) {
        ctx.reverseRecordIncomeTransactions(pendingReversal.paymentId, pendingReversal.amount);
      }
      if (pendingLessonClear) {
        const clear = pendingLessonClear;
        ctx.updateFullLessonsStorage(prevLessons => {
          const next = removeStudentPaymentFromLessons(prevLessons, clear);
          if (next.every((l, i) => l === prevLessons[i])) return prevLessons;
          return next.map((l, i) => (l === prevLessons[i] ? l : ctx.wrapMutation(l)));
        });
      }
      // S8-17: student status follows the landed write (newStStatus is
      // set inside the queued updater, so it is only final here).
      if (targetStId) {
        ctx.setStudents(prev => prev.map(s => s.id === targetStId ? ctx.wrapMutation({ ...s, paymentStatus: newStStatus } as Student) : s));
      }
    }).catch(() => {
      // The payment write failed — no Finance side-effect is applied.
    });
}


export function toggleStudentPaymentStatusImpl(ctx: AppCtx, studentId: string) {const today = formatLocalDate();
    const targetSt = ctx.students.find(s => s.id === studentId);
    if (!targetSt) return;

    // FIX (Abdo 2026-12-04, bug #1): the quick "اتدفع" button must NEVER
    // touch a paid record. The old fallback `|| payments.find(...)` picked
    // ANY record when no unpaid one existed — i.e. a paid one — and the
    // toggle then flipped it to unpaid, zeroed amountPaid and voided the
    // Finance income. One tap on a paid student cancelled their payment.
    // Paid-ness uses the toggle's own definition (status 'paid', or the
    // amount fully paid), so the button can never hand it a paid record.
    const isRecordPaid = (p: PaymentRecord) =>
      p.status === 'paid' || (p.amountPaid >= p.amountDue && p.amountDue > 0);
    const existingPayment = ctx.payments.find(p => p.studentId === studentId && !isRecordPaid(p));

    if (existingPayment) {
      ctx.toggleQuickPaymentStatus(existingPayment.id);
    } else if (ctx.payments.some(p => p.studentId === studentId)) {
      // Every record this student has is already paid — change nothing.
      ctx.triggerToast('الطالب دافع خلاص');
    } else {
      // Create payment record and mark as paid
      // No-fee rule (Abdo 2026-12-01): never invent 200 EGP. A student with
      // no monthly fee gets amount 0; the record stays visible in Finance so
      // he can type the real price himself. N9-F2: the paid path below
      // routes through markCyclePaymentPaid (which refuses a <= 0 cycle)
      // and only runs when the due cycle's amountDue > 0, so no invented
      // income is recorded for a 0 fee.
      const fee = targetSt.monthlyFee || 0;
      const grp = ctx.groups.find(g => g.id === targetSt.groupId);
      // M22 (2026-12-06): no explicit account → the DEFAULT cash account.
      const targetAccountId = resolveFinanceAccountId(undefined, ctx.financeAccounts);
      const newPayId = `pay_st_${studentId}_${Date.now()}`;

      // H9 (2026-12-06): a 0-amount record can never be marked paid. With
      // no fee recorded the tap creates a PENDING record (still visible in
      // Finance so the real price can be typed in) — no paidDate, no Finance
      // transaction, and the student stays unpaid.
      if (fee <= 0) {
        const pendingRec: PaymentRecord = ctx.wrapMutation({
          id: newPayId,
          studentId: targetSt.id,
          studentName: targetSt.name,
          groupId: targetSt.groupId,
          groupName: grp?.name || 'Einzelunterricht',
          amountDue: 0,
          amountPaid: 0,
          remainingBalance: 0,
          dueDate: today,
          paidDate: undefined,
          status: 'pending',
          financeAccountId: targetAccountId,
          notes: 'Schnell-Buchung (1-Klick Status) — بلا سعر مسجّل'
        } as PaymentRecord);
        ctx.updateFullPaymentsStorage(prev => [pendingRec, ...prev]);
        ctx.triggerToast(ctx._t('لا يوجد سعر مسجّل لهذا الطالب — أدخل السعر أولاً.', 'This student has no price recorded — enter the price first.', 'Für diesen Schüler ist kein Preis hinterlegt – bitte zuerst den Preis eintragen.'));
        return;
      }

      // N9-F2: never mint a paid record attached to no lesson — the
      // student's completed lessons stay due in Finance and the dispatch
      // queue while the student reads 'paid', and the booked income
      // (monthlyFee) need not equal the group cycle price at all. Settle
      // the student's current due cycle through markCyclePaymentPaid
      // instead (record + per-student lesson entries + Finance income,
      // all from the cycle price). With no due cycle there is nothing to
      // pay for, so refuse instead of inventing a payment.
      const lessonSource = (ctx.fullLessonsRef.current && ctx.fullLessonsRef.current.length > 0)
        ? ctx.fullLessonsRef.current
        : ctx.lessons;
      const dueCycle = selectDueCycleForQuickPay(
        calculateDuePaymentCycles([targetSt], ctx.groups, lessonSource, ctx.payments),
        targetSt.groupId || ''
      );
      if (!dueCycle || !(dueCycle.amountDue > 0)) {
        ctx.triggerToast(ctx._t('لا توجد حصص مستحقة لهذا الطالب بعد — لا يمكن تعليمه مدفوعاً بدون حصة مستحقة.', 'This student has no due lessons yet — they cannot be marked paid without a due lesson.', 'Für diesen Schüler sind noch keine Stunden fällig – er kann ohne fällige Stunde nicht als bezahlt markiert werden.'));
        return;
      }
      void ctx.markCyclePaymentPaid({
        studentId: targetSt.id,
        studentName: targetSt.name,
        groupId: dueCycle.groupId || targetSt.groupId || '',
        groupName: dueCycle.groupName || grp?.name || 'Einzelunterricht',
        amountDue: dueCycle.amountDue,
        amountPaid: dueCycle.amountDue,
        lessonDates: dueCycle.lessonDates || [],
        lessonIds: dueCycle.lessonIds || [],
        notes: 'Schnell-Buchung (1-Klick Status)'
      });
    }
}


export function updateStudentPaymentPlanImpl(ctx: AppCtx, 
    studentId: string,
    paymentPlan: 'per_lesson' | '4_lessons' | '8_lessons' | '12_lessons' | 'custom_bundle',
    pricePerLesson?: number,
    bundleSize?: number,
    customBundlePrice?: number
  ) {ctx.setStudents(prev => prev.map(s => {
      if (s.id === studentId) {
        return ctx.wrapMutation({
          ...s,
          paymentPlan,
          pricePerLesson: pricePerLesson ?? s.pricePerLesson,
          bundleSize: bundleSize ?? s.bundleSize,
          customBundlePrice: customBundlePrice ?? s.customBundlePrice
        } as Student);
      }
      return s;
    }));
    /* confetti removed */
}


export function updateLessonPaymentStatusImpl(ctx: AppCtx, lessonId: string, status: PaymentStatus, customAmountPaid?: number, accountId?: string, targetStudentId?: string, lessonSnapshot?: Lesson) {// Projected lessons (shown from the schedule, no stored row yet) must
    // still register in Finance when the report card says paid — the
    // snapshot the modal is showing is the lesson (2026-12-09). Without
    // it this silently no-opped while the card/toast claimed Bezahlt.
    const targetLesson = (ctx.fullLessonsRef.current || []).find(l => l.id === lessonId)
      || ctx.lessons.find(l => l.id === lessonId)
      || (lessonSnapshot?.id === lessonId ? lessonSnapshot : undefined);
    if (!targetLesson) return;
    if (status === 'paid' && targetLesson.status === 'cancelled') return;

    // BUG-09 fix (extended P2-3, re-review 2026-12-01): a lesson with no
    // recorded price is NEVER assumed to cost 200 EGP — and a price of 0
    // IS "no price", not a free lesson (a genuinely free lesson is
    // 'exempted'). Marking a lesson paid when the amount that would be
    // recorded is 0 is blocked with a clear error instead of writing a
    // fictional payment. This covers the LessonControlModal toggle too:
    // it passes an explicit amount, but that amount is the per-student
    // fee — which is 0 when there is no price — so the old "no explicit
    // amount" carve-out let paid-at-0 straight through. (The two
    // quick-mark buttons guard at the UI and never reach this branch
    // without a price.)
    const hasPrice = targetLesson.amountDue !== undefined && targetLesson.amountDue !== null;
    const due = hasPrice ? targetLesson.amountDue : 0;
    const finalPaid = customAmountPaid !== undefined
      ? customAmountPaid
      : (status === 'paid' ? due : 0);
    if (status === 'paid' && finalPaid <= 0) {
      ctx.triggerToast(ctx._t('لا يمكن تعليم الحصة مدفوعة — لا يوجد سعر مسجّل لها. أدخل السعر أولاً.', 'Cannot mark this lesson paid — it has no price recorded. Enter the price first.', 'Diese Stunde kann nicht als bezahlt markiert werden – es ist kein Preis hinterlegt. Bitte zuerst den Preis eintragen.'));
      return;
    }

    const today = formatLocalDate();
    // M22 (2026-12-06): no explicit account → the DEFAULT cash account.
    const targetAccountId = resolveFinanceAccountId(accountId, ctx.financeAccounts);

    const effectiveStudentId = targetStudentId || targetLesson.studentId;

    // #1 fix (review 2026-12-06): the student a newly created payment
    // record — and its linked income transaction — belongs to. For a group
    // lesson this is ONLY the student actually tapped (targetStudentId) or
    // the lesson's own student for 1:1 lessons. A group lesson with no
    // tapped student stays unattributed ('') instead of silently landing
    // on the first roster member, who never paid.
    const resolvedStudentId = effectiveStudentId || '';

    // F-P1-4/F-P1-5(a): what this lesson already contributed to the student's
    // payment record (pre-call snapshot). Paying swaps this share out for
    // the new amount instead of adding on top (re-saving an already-paid
    // lesson is a no-op, correcting the amount adjusts the total); un-paying
    // subtracts exactly this share — and its income transaction — back out.
    const prevStudentPayEntry: any = effectiveStudentId
      ? (targetLesson.studentPayments?.[effectiveStudentId] || (targetLesson.report?.studentPayments as any)?.[effectiveStudentId])
      : undefined;
    const lessonAlreadyPaidForStudent = effectiveStudentId
      ? (prevStudentPayEntry?.paymentStatus === 'paid' || prevStudentPayEntry?.status === 'paid')
      : targetLesson.paymentStatus === 'paid';
    const prevLessonContribution = lessonAlreadyPaidForStudent
      ? (Number(prevStudentPayEntry?.amountPaid ?? prevStudentPayEntry?.amount ?? targetLesson.amountPaid) || 0)
      : 0;

    // Update lesson status, studentPayments, and report. A projected
    // lesson with no stored row is materialized from the snapshot so the
    // paid entry persists (same pattern as saveLessonReport/cancel).
    const applyPaymentToLesson = (l: Lesson): Lesson => {
        const currentStudentPayments = l.studentPayments || {};
        const updatedStudentPayments = effectiveStudentId ? {
          ...currentStudentPayments,
          [effectiveStudentId]: {
            studentId: effectiveStudentId,
            studentName: ctx.students.find(s => s.id === effectiveStudentId)?.name || targetLesson.studentName || 'Schüler',
            paymentStatus: status,
            amountPaid: finalPaid,
            amountDue: due
          }
        } : currentStudentPayments;

        const isGroupLesson = Boolean(l.groupId);
        const groupStudentIds = isGroupLesson
          ? ctx.students.filter(s => s.groupId === l.groupId && !s.deleted && s.status !== 'archived').map(s => s.id)
          : [];
        // F-P1-5(b): the overall status is recomputed from the per-student
        // entries that remain — never from the stale l.paymentStatus, so
        // un-marking one student of a fully-paid group cannot leave the
        // lesson reading 'paid'.
        const overallStatus = isGroupLesson
          ? (groupStudentIds.length === 0 ? status : deriveGroupLessonPaymentStatus(updatedStudentPayments, groupStudentIds))
          : status;

        const totalPaidOnLesson = Object.keys(updatedStudentPayments).length > 0
          ? Object.values(updatedStudentPayments).reduce((sum: number, sp: any) => sum + (sp?.amountPaid || sp?.amount || 0), 0)
          : finalPaid;

        return ctx.wrapMutation({
          ...l,
          paymentStatus: overallStatus,
          amountPaid: totalPaidOnLesson,
          studentPayments: Object.keys(updatedStudentPayments).length > 0 ? updatedStudentPayments : l.studentPayments,
          report: l.report ? {
            ...l.report,
            paymentStatus: overallStatus,
            amountPaid: totalPaidOnLesson,
            studentPayments: effectiveStudentId ? {
              ...(l.report.studentPayments || {}),
              [effectiveStudentId]: {
                status,
                amount: finalPaid
              }
            } : l.report.studentPayments
          } : undefined
        } as Lesson);
    };
    const lessonUpdater = (allLessons: Lesson[]) =>
      allLessons.some(l => l.id === lessonId)
        ? allLessons.map(l => (l.id === lessonId ? applyPaymentToLesson(l) : l))
        : [applyPaymentToLesson(targetLesson), ...allLessons];

    ctx.updateFullLessonsStorage(lessonUpdater);
    autoSyncEngine.notifyMutation('lessons', lessonId);

    // Update student payment status for individual student
    if (effectiveStudentId) {
      ctx.setStudents(prev => prev.map(s => s.id === effectiveStudentId ? ctx.wrapMutation({ ...s, paymentStatus: status } as Student) : s));
      autoSyncEngine.notifyMutation('students', effectiveStudentId);
    }

    // Sync corresponding payment records in payments list (match by
    // lessonId ONLY — BUG-09 fix: the old date-only fallback merged two
    // same-day lessons for one student into a single payment record).
    const existingPaymentSources = (ctx.fullPaymentsRef.current && ctx.fullPaymentsRef.current.length > 0) ? ctx.fullPaymentsRef.current : ctx.payments;
    const preMatchedPayment = existingPaymentSources.find(p => {
      if (!p || p.deleted) return false;
      // N9-F7: an exempted record is never a match here — matching it
      // suppressed the fresh record AND booked Finance income against the
      // exemption record's id (see the updater below).
      if (p.status === 'exempted' || p.paymentType === 'exemption') return false;
      if (effectiveStudentId && p.studentId && p.studentId !== effectiveStudentId) return false;
      const matchesId = p.lessonId === lessonId || (p.lessonIds && p.lessonIds.includes(lessonId));
      return Boolean(matchesId);
    });
    let paymentRecordId = preMatchedPayment?.id || `pay_l_${lessonId}_${Date.now()}`;

    const paymentUpdater = (prevPayments: PaymentRecord[]) => {
      let matchedAny = false;
      const updated = prevPayments.map(p => {
        // Strictly match student if effectiveStudentId is present
        if (effectiveStudentId && p.studentId && p.studentId !== effectiveStudentId) {
          return p;
        }
        const matchesId = p.lessonId === lessonId || (p.lessonIds && p.lessonIds.includes(lessonId));
        if (matchesId) {
          // N9-F7: an exempted record is never re-billed here AND never
          // counts as matched — counting it suppressed the fresh
          // single-lesson record, so the lesson read paid with no payment
          // record and Finance booked income against the exemption id.
          if (p.status === 'exempted' || p.paymentType === 'exemption') return p;
          matchedAny = true;
          paymentRecordId = p.id;
          const discount = Number(p.discountAmount || 0);
          // ADD, don't replace: paying swaps this lesson's previous share
          // for the new amount on top of what the cycle already collected;
          // un-paying takes exactly this lesson's share back out. The
          // status is derived from the amounts — 'paid' ONLY when nothing
          // remains due, so one paid lesson leaves a 2400 cycle partial
          // at 600 with 1800 still due instead of flipping it to 'paid'.
          const nextPaid = status === 'paid'
            ? applyLessonPaymentToRecord(p.amountPaid || 0, prevLessonContribution, finalPaid)
            : removeLessonPaymentFromRecord(p.amountPaid || 0, prevLessonContribution);
          const nextStatus = derivePaymentRecordStatus(nextPaid, p.amountDue, discount);
          const existingIds = p.lessonIds || [];
          const updatedIds = existingIds.includes(lessonId) ? existingIds : [...existingIds, lessonId];
          return ctx.wrapMutation({
            ...p,
            amountPaid: nextPaid,
            remainingBalance: computePaymentRemainingBalance(p.amountDue, nextPaid, discount),
            status: nextStatus,
            lessonIds: updatedIds,
            financeAccountId: targetAccountId,
            paidDate: nextStatus === 'paid' ? (p.paidDate || today) : (nextPaid > 0 ? p.paidDate : undefined)
          } as PaymentRecord);
        }
        return p;
      });

      if (matchedAny) {
        return updated;
      } else {
        // #1 fix (review 2026-12-06): the record belongs to the student
        // actually tapped (resolvedStudentId, derived from
        // effectiveStudentId above) — never to the first roster member of
        // the group. studentObj is only used for the display name.
        const studentObj = effectiveStudentId
          ? ctx.students.find(s => s.id === effectiveStudentId)
          : undefined;
        const resolvedStudentName = targetLesson.studentName || studentObj?.name || targetLesson.groupName || targetLesson.title;

        const newRec: PaymentRecord = ctx.wrapMutation({
          id: paymentRecordId,
          studentId: resolvedStudentId,
          studentName: resolvedStudentName,
          groupId: targetLesson.groupId || '',
          groupName: targetLesson.groupName || 'Gruppe',
          lessonId: targetLesson.id,
          lessonIds: [targetLesson.id],
          lessonDates: [targetLesson.date],
          amountDue: due,
          amountPaid: finalPaid,
          remainingBalance: computePaymentRemainingBalance(due, finalPaid, 0),
          dueDate: targetLesson.date,
          paidDate: finalPaid > 0 ? today : undefined,
          status: derivePaymentRecordStatus(finalPaid, due, 0),
          financeAccountId: targetAccountId,
          notes: `حصة منتهية (${targetLesson.date}): ${targetLesson.title}`
        } as PaymentRecord);
        return [newRec, ...prevPayments];
      }
    };

    const paymentsPromise = ctx.updateFullPaymentsStorage(paymentUpdater);
    autoSyncEngine.notifyMutation('payments', lessonId);

    // N31 (third pass 2026-12-07): keep the linked income in step with the
    // record ONLY once the payment write has persisted — minting it
    // synchronously left orphan income behind when the write failed.
    // F-P1-4/F-P1-5(a): the record's new total is mirrored here from the
    // pre-call snapshot using the same math as the updater. Paying only
    // ever adds the NEW money (a re-save tops nothing up); un-paying
    // reverses exactly this lesson's share.
    paymentsPromise.then(() => {
      const nextRecordPaid = preMatchedPayment && preMatchedPayment.status !== 'exempted'
        ? (status === 'paid'
            ? applyLessonPaymentToRecord(preMatchedPayment.amountPaid || 0, prevLessonContribution, finalPaid)
            : removeLessonPaymentFromRecord(preMatchedPayment.amountPaid || 0, prevLessonContribution))
        : (preMatchedPayment ? (preMatchedPayment.amountPaid || 0) : null);
      const txNote = `سداد حصة: ${targetLesson.studentName || targetLesson.groupName || targetLesson.title}`;
      if (status === 'paid' && finalPaid > 0) {
        const nextPaid = nextRecordPaid ?? finalPaid;
        const linkedTxs = (ctx.financeTransactions || []).filter(
          tx => !tx.deleted && tx.type === 'income' && (tx.relatedPaymentId === paymentRecordId || tx.relatedPaymentId === `pay_l_${lessonId}`)
        );
        const linkedTotal = linkedTxs.reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);
        if (linkedTxs.length === 0) {
          ctx.addFinanceTransaction({
            type: 'income',
            amount: finalPaid,
            accountId: targetAccountId,
            categoryId: 'cat_student_fees',
            date: today,
            note: txNote,
            relatedStudentId: resolvedStudentId,
            relatedPaymentId: paymentRecordId || `pay_l_${lessonId}`
          });
        } else if (linkedTotal < nextPaid) {
          const newestTx = linkedTxs[0];
          ctx.updateFinanceTransaction(newestTx.id, {
            amount: Math.round(((Number(newestTx.amount) || 0) + (nextPaid - linkedTotal)) * 100) / 100,
            accountId: targetAccountId,
            note: txNote
          });
        } else if (linkedTotal > nextPaid) {
          // Amount corrected downwards while still paid: shrink the linked income.
          ctx.reverseRecordIncomeTransactions(paymentRecordId, linkedTotal - nextPaid, `pay_l_${lessonId}`);
        }
        /* confetti removed */
      } else if (status !== 'paid' && prevLessonContribution > 0) {
        // F-P1-5(a): reversing a payment takes its money back out of
        // Finance — the income transaction and the account balance go with it.
        ctx.reverseRecordIncomeTransactions(paymentRecordId, prevLessonContribution, `pay_l_${lessonId}`);
      }
    }).catch(() => {
      // The payment write failed — no Finance side-effect is applied.
    });
    // OLD-17: memoized so the provider value holds its identity across
    // renders that do not touch this function's inputs.
}


export function activePaymentsImpl(ctx: AppCtx) {
  return (getActiveRecords(ctx.payments));
}


export function activeFinanceAccountsImpl(ctx: AppCtx) {
  return (getActiveRecords(ctx.financeAccounts || []));
}


export function activeFinanceCategoriesImpl(ctx: AppCtx) {
  return (getActiveRecords(ctx.financeCategories || []));
}


export function activeFinanceTransactionsImpl(ctx: AppCtx) {
  return (getActiveRecords(ctx.financeTransactions || []));
}


export function activeFinanceRecurringImpl(ctx: AppCtx) {
  return (getActiveRecords(ctx.financeRecurring || []));
}


export function activeFinanceInstallmentsImpl(ctx: AppCtx) {
  return (getActiveRecords(ctx.financeInstallments || []));
}


export function activeFinanceNotificationsImpl(ctx: AppCtx) {
  return (getActiveRecords(ctx.financeNotifications || []));
}
