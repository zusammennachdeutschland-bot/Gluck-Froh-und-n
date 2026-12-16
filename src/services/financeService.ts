import { FinanceAccount, FinanceInstallment, FinanceRecurring, FinanceTransaction, PaymentRecord } from '../types';
import { v4 as uuidv4 } from 'uuid';

/**
 * S8-57/S8-134 (eighth review): THE signed effect of one transaction on
 * one account — the single sign rule every balance/display must share.
 * Credit accounts mirror money movements (their balance is debt owed);
 * `adjustment` is never mirrored (it corrects the balance in the
 * account's own units, so its own sign stands). 0 when the transaction
 * does not touch the account or is deleted.
 */
export const getSignedTransactionAmount = (
  tx: FinanceTransaction,
  accountId: string,
  accountType?: string
): number => {
  if (!tx || tx.deleted) return 0;
  const amount = tx.amount || 0;
  const mirror = accountType === 'credit' ? -1 : 1;
  if (tx.type === 'income' || tx.type === 'investment_return') {
    return tx.accountId === accountId ? mirror * amount : 0;
  }
  if (tx.type === 'expense') {
    return tx.accountId === accountId ? -mirror * amount : 0;
  }
  if (tx.type === 'adjustment') {
    return tx.accountId === accountId ? amount : 0;
  }
  if (tx.type === 'transfer') {
    let effect = 0;
    if (tx.accountId === accountId) effect -= mirror * amount;
    if (tx.toAccountId === accountId) effect += mirror * amount;
    return effect;
  }
  return 0;
};

/**
 * S8-62 (eighth review): contributions actually paid on/before a
 * historical day. Investment returns for a past day must be computed
 * on the capital that existed THAT day — the old base used today's
 * totalContributions for every historical day, crediting returns on
 * contributions not yet made.
 */
export const cumulativeContributionsAsOf = (
  contributions: { date: string; amount: number }[],
  asOfDateStr: string
): number => (contributions || []).reduce(
  (sum, c) => (c && c.date && c.date.substring(0, 10) <= asOfDateStr
    ? sum + (Number(c.amount) || 0)
    : sum),
  0
);

/**
 * Pure, deterministic calculation of an account's financial balance based on the ledger.
 * Single Source of Truth: FinanceTransactions
 *
 * G5 (sixth-pass 2026-12-07) — ONE convention, enforced here: a credit
 * account's `currentBalance` is the amount OWED, positive (spending grows
 * it, paying the bill shrinks it). Every display already assumed this
 * ("Used Balance", `creditLimit - currentBalance`, `totalDebt = Σ
 * currentBalance`, debt line only when `totalDebt > 0`), but the ledger
 * treated credit exactly like cash, so a 5000 EGP spend produced
 * `currentBalance = -5000`: available credit ABOVE the limit, net worth
 * INFLATED by the debt, and the debt line never rendered. So for
 * `type === 'credit'` the income/expense/transfer movements are mirrored
 * (expense adds to the debt, income/refund subtracts, a transfer TO the
 * card — paying the bill — subtracts, a transfer FROM the card adds).
 * `adjustment` is NOT mirrored: it is a direct correction of the balance
 * in the account's own units (a +2000 adjustment on a credit account means
 * "the debt is 2000 higher"). Cash/bank/wallet/investment accounts are
 * untouched. `initialBalance` is already in the account's own units (a
 * credit account opened owing 2000 carries `initialBalance: 2000`), so it
 * is never negated either.
 */
export const computeAccountBalance = (
  account: FinanceAccount,
  transactions: FinanceTransaction[]
): number => {
  if (!account) return 0;

  // Baseline initial balance (safeguard for migrated or newly created accounts)
  const initial = account.initialBalance !== undefined
    ? account.initialBalance
    : (account.openingBalance !== undefined ? account.openingBalance : 0);

  let balance = initial;

  if (!Array.isArray(transactions)) {
    return Math.round(balance * 100) / 100;
  }

  // Iterate deterministically through all non-deleted transactions.
  // Credit mirroring lives in getSignedTransactionAmount (S8-57).
  for (const tx of transactions) {
    balance += getSignedTransactionAmount(tx, account.id, account.type);
  }

  return Math.round(balance * 100) / 100;
};

/**
 * Recomputes and updates the cached currentBalance for all accounts deterministically.
 */
export const recalculateAllAccountBalances = (
  accounts: FinanceAccount[],
  transactions: FinanceTransaction[]
): FinanceAccount[] => {
  if (!accounts || !Array.isArray(accounts)) return [];
  const safeTxs = Array.isArray(transactions) ? transactions : [];

  return accounts.map(acc => {
    const safeAccount = { ...acc };
    // Baseline safeguard: preserve initialBalance if undefined.
    // M24 (2026-12-06): NEVER seed initialBalance from currentBalance.
    // currentBalance already includes every transaction, so stamping it as
    // the baseline and then adding all transactions on top in
    // computeAccountBalance doubles the balance once (and the corrupted
    // value persists). A legacy account with no recorded opening balance
    // starts from 0 — its balance is then exactly the sum of its
    // transactions, which are the single source of truth.
    if (safeAccount.initialBalance === undefined) {
      if (safeAccount.openingBalance !== undefined) {
        safeAccount.initialBalance = safeAccount.openingBalance;
      } else {
        safeAccount.initialBalance = 0;
      }
    }

    const derivedBalance = computeAccountBalance(safeAccount, safeTxs);
    return {
      ...safeAccount,
      currentBalance: derivedBalance,
    };
  });
};

/**
 * M22 (2026-12-06): resolve the account a payment/transaction belongs to.
 * An explicitly requested LIVE account wins. Otherwise the DEFAULT cash
 * account (acc_main_cash) wins — never the first account in the list, which
 * may be a bank or investment account. Only when the default is not a live
 * account either do we fall back to the first live one; with no live
 * accounts at all the id still names the default (created on first write).
 */
export const resolveFinanceAccountId = (
  requestedId: string | undefined | null,
  accounts: FinanceAccount[],
  defaultId = 'acc_main_cash'
): string => {
  const live = (accounts || []).filter(a => !a.deleted);
  if (requestedId && live.some(a => a.id === requestedId)) return requestedId;
  if (live.some(a => a.id === defaultId)) return defaultId;
  return live[0]?.id || defaultId;
};

/**
 * Review 2026-12-16 (#6): what deleting a finance account actually
 * costs, so the delete confirm can name it instead of a generic
 * "are you sure?". Deletion is a soft delete: the balance drops out of
 * every total (lists filter `deleted`), and any still-live recurring
 * bill / installment pointing at the account resolves to the DEFAULT
 * account at pay time (resolveFinanceAccountId) — silently, unless the
 * teacher was warned here. Counts only records that can still pay:
 * active recurring bills and uncompleted installments. Pure.
 */
export interface FinanceAccountDeletionImpact {
  balance: number;
  transactionCount: number;
  recurringCount: number;
  installmentCount: number;
  hasImpact: boolean;
}

export const getFinanceAccountDeletionImpact = (
  account: FinanceAccount,
  transactions: FinanceTransaction[] = [],
  recurring: FinanceRecurring[] = [],
  installments: FinanceInstallment[] = []
): FinanceAccountDeletionImpact => {
  const balance = Number(account?.currentBalance) || 0;
  const transactionCount = (transactions || []).filter(
    tx => tx && !tx.deleted && (tx.accountId === account?.id || tx.toAccountId === account?.id)
  ).length;
  const recurringCount = (recurring || []).filter(
    r => r && !r.deleted && r.isActive !== false && r.accountId === account?.id
  ).length;
  const installmentCount = (installments || []).filter(
    i => i && !i.deleted && i.status !== 'completed' && i.accountId === account?.id
  ).length;
  return {
    balance,
    transactionCount,
    recurringCount,
    installmentCount,
    hasImpact: Math.abs(balance) > 0.004 || transactionCount > 0 || recurringCount > 0 || installmentCount > 0,
  };
};

/**
 * Review 2026-12-16 (#24): one installment's monthly-equivalent
 * commitment. Yearly plans used to contribute 0 to the monthly total.
 */
export const monthlyCommitmentForInstallment = (frequency: string, installmentAmount: number): number => {
  const amt = Math.max(0, Number(installmentAmount) || 0);
  if (frequency === 'weekly') return amt * 4;
  if (frequency === 'yearly') return Math.round((amt / 12) * 100) / 100;
  if (frequency === 'daily') return amt * 30;
  return amt; // monthly (and legacy unknown frequencies read as monthly)
};

/**
 * Review 2026-12-16 (#4): balances grouped by currency. Summing every
 * account and labelling the total EGP counted a 100 USD balance as
 * 100 EGP. No FX rate exists in the app and none may be invented —
 * each currency totals separately.
 */
export const sumAccountBalancesByCurrency = (
  accounts: FinanceAccount[],
  valueOf: (acc: FinanceAccount) => number
): { currency: string; total: number }[] => {
  const byCurrency = new Map<string, number>();
  for (const acc of accounts || []) {
    if (!acc || acc.deleted) continue;
    const currency = (acc.currency || 'EGP').toUpperCase();
    byCurrency.set(currency, Math.round(((byCurrency.get(currency) || 0) + (Number(valueOf(acc)) || 0)) * 100) / 100);
  }
  return [...byCurrency.entries()]
    .map(([currency, total]) => ({ currency, total }))
    .sort((a, b) => (a.currency === 'EGP' ? -1 : b.currency === 'EGP' ? 1 : a.currency.localeCompare(b.currency)));
};

/** #4: a transfer between different currencies has no honest 1:1 amount. */
export const isCrossCurrencyTransfer = (
  from: { currency?: string } | undefined | null,
  to: { currency?: string } | undefined | null
): boolean => !!from && !!to
  && (from.currency || 'EGP').toUpperCase() !== (to.currency || 'EGP').toUpperCase();

/** #4: currency of the account a transaction belongs to (EGP when unknown). */
export const transactionCurrency = (
  tx: { accountId?: string },
  accounts: FinanceAccount[]
): string => {
  const acc = (accounts || []).find(a => a && !a.deleted && a.id === tx?.accountId);
  return (acc?.currency || 'EGP').toUpperCase();
};

export const calculateAccountPerformance = (
  accountId: string,
  transactions: FinanceTransaction[],
  accountType?: string
) => {
  const now = new Date();
  
  // Use Cairo timezone explicitly
  const cairoNow = new Date(now.toLocaleString('en-US', { timeZone: 'Africa/Cairo' }));
  const todayPrefix = `${cairoNow.getFullYear()}-${String(cairoNow.getMonth() + 1).padStart(2, '0')}-${String(cairoNow.getDate()).padStart(2, '0')}`;
  const monthPrefix = `${cairoNow.getFullYear()}-${String(cairoNow.getMonth() + 1).padStart(2, '0')}`;

  const accountTxs = transactions.filter(
    tx => !tx.deleted && (tx.accountId === accountId || tx.toAccountId === accountId)
  );

  let todayChange = 0;
  let monthChange = 0;

  for (const tx of accountTxs) {
    if (!tx.date) continue;
    
    // Parse using string prefixes (safe, avoids timezone shift bugs)
    const isToday = tx.date.startsWith(todayPrefix);
    const isThisMonth = tx.date.startsWith(monthPrefix);
    
    // N9-F12: one sign rule — route the per-account effect through
    // getSignedTransactionAmount (G5 credit mirroring). A transfer TO a
    // credit account (paying the bill) reduces the owed balance; an
    // expense on the card grows it. The old inline signs ignored that.
    const effectiveAmount = getSignedTransactionAmount(tx, accountId, accountType);

    if (isToday) todayChange += effectiveAmount;
    if (isThisMonth) monthChange += effectiveAmount;
  }

  // Round to 2 decimal places to avoid floating point issues
  todayChange = Math.round(todayChange * 100) / 100;
  monthChange = Math.round(monthChange * 100) / 100;

  return { todayChange, monthChange };
};

export const calculateTodaysIncome = (transactions: FinanceTransaction[], accounts?: FinanceAccount[]) => {
  const now = new Date();
  const cairoNow = new Date(now.toLocaleString('en-US', { timeZone: 'Africa/Cairo' }));
  const todayPrefix = `${cairoNow.getFullYear()}-${String(cairoNow.getMonth() + 1).padStart(2, '0')}-${String(cairoNow.getDate()).padStart(2, '0')}`;

  let todayIncome = 0;
  for (const tx of transactions) {
    // #4: with accounts known, only EGP income counts toward the EGP
    // headline — a USD account's income is not pounds.
    if (accounts && transactionCurrency(tx, accounts) !== 'EGP') continue;
    if (!tx.deleted && tx.date && tx.date.startsWith(todayPrefix)) {
      if (tx.type === 'income' || tx.type === 'investment_return') {
        todayIncome += tx.amount;
      }
    }
  }

  return Math.round(todayIncome * 100) / 100;
};

/**
 * Fix #1: Determines whether an existing pending payment record belongs to the exact cycle being settled
 * (by overlapping non-virtual lessonIds or lessonDates), preventing unrelated cycles in the same group from being settled.
 */
export const shouldSettlePendingCycleRecord = (
  record: PaymentRecord,
  paidCycle: { studentId: string; groupId?: string; lessonIds?: string[]; lessonDates?: string[] }
): boolean => {
  if (record.studentId !== paidCycle.studentId) return false;
  const st = String(record.status || '');
  if (st !== 'not_yet' && st !== 'pending' && st !== 'unpaid') return false;

  const targetIds = new Set(
    (paidCycle.lessonIds || []).filter(id => typeof id === 'string' && !id.startsWith('virtual_'))
  );
  if (targetIds.size === 0) return false;

  const recordRealIds = [
    ...((record.lessonIds || []).filter(id => typeof id === 'string' && !id.startsWith('virtual_'))),
    ...(record.lessonId && !record.lessonId.startsWith('virtual_') ? [record.lessonId] : [])
  ];
  if (recordRealIds.length === 0) return false;

  return recordRealIds.every(id => targetIds.has(id));
};

/**
 * F16 (fourth-pass 2026-12-07): remainder of an installment plan after
 * `paidCount` installments — original − down payment − paid × installment.
 * Used when the money terms of a plan are edited, so the stored
 * remainingAmount can never go stale. Pure.
 */
export const recomputeInstallmentRemainingAmount = (
  originalAmount: number,
  downPayment: number,
  paidInstallments: number,
  installmentAmount: number
): number => Math.max(0, Math.round(((Number(originalAmount) || 0) - (Number(downPayment) || 0) - (Number(paidInstallments) || 0) * (Number(installmentAmount) || 0)) * 100) / 100);

/**
 * F16 (fourth-pass 2026-12-07): what one installment payment books. The
 * last installment settles the exact remainder — never more (2 × 600 on a
 * 1000 plan overpaid 200) and never less (3 × 333.33 left 0.01 stranded on
 * a completed plan). A mid-plan payment never exceeds the remainder
 * either. Pure.
 */
export const installmentBookAmount = (
  installmentAmount: number,
  remainingAmount: number,
  isLast: boolean
): number => {
  const rem = Math.max(0, Number(remainingAmount) || 0);
  const per = Math.max(0, Number(installmentAmount) || 0);
  return Math.round((isLast ? rem : Math.min(per, rem)) * 100) / 100;
};

/**
 * Fix #2: Computes total students needing payment and total amount due without double-counting records
 * already represented in dueCycles and using amountDue/amountPaid so NaN never occurs.
 * F18: live open statuses for the standalone list ('not_paid' is legacy-only).
 */
const OPEN_BANNER_STATUSES = new Set(['not_paid', 'partial', 'due', 'overdue', 'pending', 'not_yet']);

export const calculateStudentDueBannerTotals = (
  dueCycles: { id: string; studentId?: string; existingPaymentRecordId?: string; amountDue?: number; lessonIds?: string[] }[],
  payments: PaymentRecord[]
): { totalStudentsNeedingPayment: number; totalAmountDueFromStudents: number } => {
  const safeCycles = Array.isArray(dueCycles) ? dueCycles : [];
  const safePayments = Array.isArray(payments) ? payments : [];

  const coveredRecordIds = new Set<string>();
  for (const cycle of safeCycles) {
    if (cycle.id) coveredRecordIds.add(cycle.id);
    if (cycle.existingPaymentRecordId) coveredRecordIds.add(cycle.existingPaymentRecordId);
  }

  // Tenth review P1-4: lesson-coverage checks, mirroring
  // calculateDuePaymentCycles. A pending record whose lessons are
  // already covered by a due cycle, a paid/exempted record, or an
  // already-counted standalone record is a duplicate billing of the
  // same lessons — counting it double-counts the banner total.
  const realIdsOf = (p: PaymentRecord): string[] => [
    ...((p.lessonIds || []).filter(id => typeof id === 'string' && id && !id.startsWith('virtual_'))),
    ...(p.lessonId && !p.lessonId.startsWith('virtual_') ? [p.lessonId] : [])
  ];
  const coveredLessonsByStudent = new Map<string, Set<string>>();
  const coverLessons = (studentId: string | undefined, ids: string[]) => {
    if (!studentId || ids.length === 0) return;
    if (!coveredLessonsByStudent.has(studentId)) coveredLessonsByStudent.set(studentId, new Set());
    ids.forEach(id => coveredLessonsByStudent.get(studentId)!.add(id));
  };
  for (const p of safePayments) {
    if (!p || p.deleted) continue;
    if (p.status === 'paid' || p.status === 'exempted' || p.paymentType === 'exemption') {
      coverLessons(p.studentId, realIdsOf(p));
    }
  }
  // P2-18 (review 2026-12-15): prorate per-student lesson-ID overlap
  // sequentially — a cycle/record contributes only the share of its
  // amount for lessons not already counted for that student (paid
  // coverage first, then earlier cycles/records). Fully overlapping
  // contributes 0. No real lesson IDs = count in full.
  const proratedShare = (studentId: string | undefined, ids: string[], amount: number): number => {
    const unique = [...new Set(ids)];
    if (unique.length === 0 || !studentId) return amount;
    const covered = coveredLessonsByStudent.get(studentId);
    const fresh = covered ? unique.filter(id => !covered.has(id)) : unique;
    coverLessons(studentId, fresh);
    return Math.round((amount * fresh.length / unique.length) * 100) / 100;
  };
  const studentIdByRecordIdEarly = new Map<string, string>();
  for (const p of safePayments) {
    if (p?.id && p.studentId) studentIdByRecordIdEarly.set(p.id, p.studentId);
  }
  let cycleTotal = 0;
  for (const cycle of safeCycles) {
    const sid = cycle.studentId
      || (cycle.existingPaymentRecordId ? studentIdByRecordIdEarly.get(cycle.existingPaymentRecordId) : undefined)
      || studentIdByRecordIdEarly.get(cycle.id);
    cycleTotal += proratedShare(
      sid,
      (cycle.lessonIds || []).filter(id => id && !id.startsWith('virtual_')),
      Math.max(0, Number(cycle.amountDue) || 0)
    );
  }

  const standalonePendingList = safePayments.filter(p => {
    const st = String(p.status || '');
    // F18 (fourth-pass 2026-12-07): the live open statuses are 'due',
    // 'overdue', 'pending' and 'not_yet' — 'not_paid' is a status nothing
    // writes. A record in one of those states that no due cycle covers
    // was invisible in the banner. ('not_paid' stays listed for legacy
    // rows.) Only records with a positive net remainder count — a 0-due
    // pending record (fee not set) owes nothing and must not inflate the
    // student count.
    if (p.deleted || !OPEN_BANNER_STATUSES.has(st) || coveredRecordIds.has(p.id)) return false;
    if (p.paymentType === 'advance_payment' || p.paymentType === 'exemption') return false;
    const realIds = realIdsOf(p);
    // Advance-remainder credit for a future cycle is not a debt yet.
    if ((st === 'not_yet' || st === 'pending') && realIds.length === 0 && (p.lessonDates || []).length === 0 && (Number(p.amountPaid) || 0) > 0) return false;
    const covered = p.studentId ? coveredLessonsByStudent.get(p.studentId) : undefined;
    if (realIds.length > 0 && covered && realIds.every(id => covered.has(id))) return false;
    const legacyRec = p as PaymentRecord & { amount?: number; paidAmount?: number };
    const net = Math.max(0, Math.round(((Number(legacyRec.amountDue ?? legacyRec.amount ?? 0) || 0) - (Number(legacyRec.amountPaid ?? legacyRec.paidAmount ?? 0) || 0) - (Number(legacyRec.discountAmount ?? 0) || 0)) * 100) / 100);
    return net > 0;
  });

  // Duplicate/partially-overlapping pending records: each contributes
  // only its fresh-lesson share (P2-18); a share rounding to 0 does
  // not count the student either.
  const dedupedStandalonePendingList: PaymentRecord[] = [];
  let pendingTotal = 0;
  for (const p of standalonePendingList) {
    const legacyRec = p as PaymentRecord & { amount?: number; paidAmount?: number };
    const due = Number(legacyRec.amountDue ?? legacyRec.amount ?? 0) || 0;
    const paid = Number(legacyRec.amountPaid ?? legacyRec.paidAmount ?? 0) || 0;
    const discount = Number(legacyRec.discountAmount ?? 0) || 0;
    const computed = Math.max(0, Math.round((due - paid - discount) * 100) / 100);
    const share = proratedShare(p.studentId, realIdsOf(p), computed);
    if (share <= 0) continue;
    dedupedStandalonePendingList.push(p);
    pendingTotal += share;
  }

  // Review 2026-12-14 (#28): the banner counts STUDENTS, not cycles.
  // One student with two due cycles (or a cycle plus a standalone
  // record) is one student needing payment. A cycle without a
  // studentId resolves through its backing payment record; only a
  // cycle/record with no student identity at all counts on its own.
  const studentIdByRecordId = new Map<string, string>();
  for (const p of safePayments) {
    if (p?.id && p.studentId) studentIdByRecordId.set(p.id, p.studentId);
  }
  const studentKeys = new Set<string>();
  for (const cycle of safeCycles) {
    const studentId = cycle.studentId
      || (cycle.existingPaymentRecordId ? studentIdByRecordId.get(cycle.existingPaymentRecordId) : undefined)
      || studentIdByRecordId.get(cycle.id);
    studentKeys.add(studentId ? `student:${studentId}` : `cycle:${cycle.id}`);
  }
  for (const p of dedupedStandalonePendingList) {
    studentKeys.add(p.studentId ? `student:${p.studentId}` : `payment:${p.id}`);
  }

  return {
    totalStudentsNeedingPayment: studentKeys.size,
    totalAmountDueFromStudents: Math.round((cycleTotal + pendingTotal) * 100) / 100,
  };
};

/**
 * Fix #3: Applies a payment state updater to the full archive list as well as active RAM state,
 * ensuring quick toggles and pending cycle records are never lost on subsequent archive syncs.
 */
export const applyFullPaymentsUpdate = (
  fullPayments: PaymentRecord[],
  updater: (prev: PaymentRecord[]) => PaymentRecord[],
  filterActive: (all: PaymentRecord[]) => PaymentRecord[]
): { nextFull: PaymentRecord[]; nextActive: PaymentRecord[] } => {
  const nextFull = updater(fullPayments);
  const nextActive = filterActive(nextFull);
  return { nextFull, nextActive };
};

/**
 * Task 4: Splits a package payment across `count` lessons so that the per-lesson amounts
 * sum to `amountPaid` exactly (putting any rounding remainder on the last lesson).
 */
export const splitPaymentAcrossLessons = (amountPaid: number, count: number): number[] => {
  const round2 = (v: number) => Math.round(v * 100) / 100;
  const safeTotal = round2(Number(amountPaid) || 0);
  if (!Number.isFinite(count) || count <= 1) {
    return [safeTotal];
  }
  const n = Math.floor(count);
  const isIntegerTotal = Number.isInteger(safeTotal);
  const baseShare = isIntegerTotal
    ? Math.floor(safeTotal / n)
    : Math.floor((safeTotal * 100) / n) / 100;
  const shares: number[] = [];
  let allocated = 0;
  for (let i = 0; i < n - 1; i++) {
    shares.push(baseShare);
    allocated = round2(allocated + baseShare);
  }
  shares.push(round2(safeTotal - allocated));
  return shares;
};

