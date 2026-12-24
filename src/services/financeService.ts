import { FinanceAccount, FinanceCategory, FinanceInstallment, FinanceRecurring, FinanceTransaction, PaymentRecord } from '../types';
import { advanceDueDateByFrequency, formatLocalDate, normalizeDateToISO } from '../utils/timeUtils';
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
  const amount = Number(tx.amount) || 0; // army12 #7: string amounts must add, never concatenate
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
  // Army12 #7: a restored string baseline ("1000") used to CONCATENATE
  // with every signed amount (1000 + 500 -> 1000500). Coerce here as
  // defence in depth, whatever path the record arrived by.
  const initial = account.initialBalance !== undefined && account.initialBalance !== null
    ? (Number(account.initialBalance) || 0)
    : (Number(account.openingBalance) || 0);

  let balance = initial;

  if (!Array.isArray(transactions)) {
    return Math.round(balance * 100) / 100;
  }

  // Iterate deterministically through all non-deleted transactions.
  // Credit mirroring lives in getSignedTransactionAmount (S8-57).
  // Review16 #1: a period key identifies ONE generated investment
  // contribution/return. Two devices generating the same period before
  // syncing must count once in the balance even if both records survive.
  const seenPeriodKeys = new Set<string>();
  for (const tx of transactions) {
    if (tx && !tx.deleted && tx.investmentPeriodKey) {
      if (seenPeriodKeys.has(tx.investmentPeriodKey)) continue;
      seenPeriodKeys.add(tx.investmentPeriodKey);
    }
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
    // Review20 money (army12): every recalculation also migrates a
    // stored full account/card number down to its last 4 digits.
    const safeAccount = sanitizeFinanceAccountNumbers(sanitizeFinanceAccountNumber({ ...acc }));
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
export const DEFAULT_FINANCE_ACCOUNT_ID = 'acc_main_cash';

export const resolveFinanceAccountId = (
  requestedId: string | undefined | null,
  accounts: FinanceAccount[],
  defaultId = DEFAULT_FINANCE_ACCOUNT_ID
): string => {
  // Review 15 #2: an account switched inactive ("يظهر في العمليات
  // المالية" off) must not receive new operations — neither as the
  // explicit choice nor as the default/first-live fallback. Its
  // balance still exists and lists/totals still show it; only new
  // money movement resolves elsewhere.
  const live = (accounts || []).filter(a => a && !a.deleted && a.isActive !== false);
  if (requestedId && live.some(a => a.id === requestedId)) return requestedId;
  if (live.some(a => a.id === defaultId)) return defaultId;
  // Army12 #2: with the default gone (legacy/synced deletion — deleting
  // it is blocked now), the fallback used to be live[0], and accounts
  // are prepended on creation, so ALL future default money silently
  // rerouted to the NEWEST account, possibly investment/credit. Fall
  // back deterministically to the OLDEST live cash account, then the
  // oldest ordinary (non-credit, non-investment) account, then the
  // oldest live account of any type. With none live, the default id
  // stands and addFinanceTransaction resurrects/creates it visibly.
  const oldestFirst = live
    .map((a, index) => ({ a, index }))
    .sort((x, y) => String(x.a.createdAt || '').localeCompare(String(y.a.createdAt || '')) || y.index - x.index)
    .map(x => x.a);
  const fallback = oldestFirst.find(a => a.type === 'cash')
    || oldestFirst.find(a => a.type !== 'credit' && a.type !== 'investment')
    || oldestFirst[0];
  return fallback?.id || defaultId;
};

/**
 * Army12 #2: the default cash account is the landing place for every
 * payment/bill/installment that resolves "to default" — deleting it
 * rerouted all of that money (or, with no live account left, posted
 * it into the deleted record where no total shows it). It can be
 * renamed/recoloured, never deleted. Pure.
 */
export const canDeleteFinanceAccount = (
  accountId: string | undefined | null,
  defaultId = DEFAULT_FINANCE_ACCOUNT_ID
): boolean => !!accountId && accountId !== defaultId;

/**
 * Army12 #2: make sure the default account exists AND is live before
 * money posts to it. The old auto-create guard only checked presence,
 * so a deleted/inactive default record suppressed creation and the
 * transaction landed invisibly on the deleted account. A deleted or
 * suspended default is resurrected (its ledger balance becomes
 * visible again); a missing one is created from `defaultAccount`.
 * Same list back when the default is already live. Pure.
 */
export const ensureLiveDefaultFinanceAccount = (
  accounts: FinanceAccount[],
  defaultAccount: FinanceAccount
): FinanceAccount[] => {
  const list = accounts || [];
  const existing = list.find(a => a && a.id === defaultAccount.id);
  if (!existing) return [...list, { ...defaultAccount }];
  if (!existing.deleted && existing.isActive !== false) return list;
  return list.map(a => (a.id === defaultAccount.id
    ? { ...a, deleted: false, isActive: true }
    : a));
};

/**
 * Army12 #4 (+ #2): when an account's type/currency may no longer
 * change. Transactions lock it (Review16 #2 — changing them
 * reinterprets history); LIVE linked recurring bills / installments
 * lock it too — the scheduled future movements were priced in this
 * type/currency (bank->credit flips the sign rule for every future
 * bill payment; EGP->USD relabels a 5,000 EGP installment as $5,000).
 * The default cash account is always locked (its type/currency ARE
 * the default-money semantics). Pure.
 */
export interface FinanceAccountTypeCurrencyLock {
  locked: boolean;
  reason: 'default' | 'transactions' | 'linked-plans' | 'linked-groups' | null;
  recurringCount: number;
  installmentCount: number;
  groupCount: number;
}
export const financeAccountTypeCurrencyLock = (
  accountId: string | undefined | null,
  transactions: FinanceTransaction[] = [],
  recurring: FinanceRecurring[] = [],
  installments: FinanceInstallment[] = [],
  defaultId = DEFAULT_FINANCE_ACCOUNT_ID,
  // Cross-fix P3-2: groups routing their payments to this account
  // (Group.defaultFinanceAccountId) lock it too — flipping EGP->USD
  // or bank->credit before the first transaction reinterprets every
  // future payment those groups send here.
  groups: Array<{ defaultFinanceAccountId?: string; deleted?: boolean; status?: string }> = []
): FinanceAccountTypeCurrencyLock => {
  const groupCount = (groups || []).filter(
    g => g && !g.deleted && g.status !== 'archived' && accountId && g.defaultFinanceAccountId === accountId
  ).length;
  const recurringCount = (recurring || []).filter(
    r => r && !r.deleted && r.isActive !== false && r.accountId === accountId
  ).length;
  const installmentCount = (installments || []).filter(
    i => i && !i.deleted && i.status !== 'completed' && i.accountId === accountId
  ).length;
  if (accountId && accountId === defaultId) {
    return { locked: true, reason: 'default', recurringCount, installmentCount, groupCount };
  }
  const hasTransactions = (transactions || []).some(
    tx => tx && !tx.deleted && (tx.accountId === accountId || tx.toAccountId === accountId)
  );
  if (hasTransactions) return { locked: true, reason: 'transactions', recurringCount, installmentCount, groupCount };
  if (recurringCount + installmentCount > 0) {
    return { locked: true, reason: 'linked-plans', recurringCount, installmentCount, groupCount };
  }
  if (groupCount > 0) {
    return { locked: true, reason: 'linked-groups', recurringCount, installmentCount, groupCount };
  }
  return { locked: false, reason: null, recurringCount, installmentCount, groupCount };
};

/**
 * Army12 #7: coerce an account's numeric fields to real numbers. A
 * legacy/hand-edited backup could restore them as strings
 * (initialBalance "1000"), and every `+=` downstream then
 * concatenated instead of adding — balance, investment totals and
 * contribution amounts alike. Present-but-unusable values become
 * undefined (absent), never a string; currentBalance falls back to
 * 0. Same object back when nothing changes. Pure.
 */
const FINANCE_ACCOUNT_NUMERIC_FIELDS = [
  'initialBalance', 'openingBalance', 'initialCapital', 'totalContributions',
  'accumulatedReturns', 'creditLimit', 'annualInterestRate', 'annualRate',
  'recurringContributionAmount',
] as const;
export const sanitizeFinanceAccountNumbers = <T extends Record<string, any>>(account: T): T => {
  if (!account || typeof account !== 'object') return account;
  let changed = false;
  const next: Record<string, any> = { ...account };
  for (const field of FINANCE_ACCOUNT_NUMERIC_FIELDS) {
    const value = next[field];
    if (value === undefined || value === null) continue;
    const num = typeof value === 'number' ? value : Number(value);
    const clean = Number.isFinite(num) ? num : undefined;
    if (clean !== value) { next[field] = clean; changed = true; }
  }
  if (next.currentBalance !== undefined && typeof next.currentBalance !== 'number') {
    const num = Number(next.currentBalance);
    next.currentBalance = Number.isFinite(num) ? num : 0;
    changed = true;
  } else if (typeof next.currentBalance === 'number' && !Number.isFinite(next.currentBalance)) {
    next.currentBalance = 0;
    changed = true;
  }
  return changed ? (next as T) : account;
};

/**
 * Army12 #10: an investment period is due when its calendar DATE has
 * arrived — string comparison, never `new Date('YYYY-MM-DD') <= now`
 * (UTC midnight = 02:00 Cairo, so today's contribution/return did
 * not mint between 00:00 and 02:00). Pure.
 */
export const isInvestmentPeriodDue = (
  periodDateStr: string | undefined | null,
  todayStr: string
): boolean => {
  const iso = normalizeDateToISO(String(periodDateStr || '').substring(0, 10));
  return !!iso && iso <= todayStr;
};

/**
 * Review20 money F1: where a NEW transaction books. A balance
 * adjustment is a correction OF the named account, not a new
 * operation — it must land on that account even when suspended
 * (rerouting it moved the default account while the modal showed the
 * suspended one adjusted, and desynced investment capital from the
 * ledger). Every other transaction keeps the live-account rule. A
 * deleted/unknown named account still resolves away. Pure.
 */
export const resolveFinanceTransactionAccountId = (
  tx: { accountId?: string; type?: string; note?: string; balanceAdjustment?: boolean },
  accounts: FinanceAccount[],
  defaultId = 'acc_main_cash'
): string => {
  if (tx?.accountId && isBalanceAdjustmentTransaction(tx)
    && (accounts || []).some(a => a && a.id === tx.accountId && !a.deleted)) {
    return tx.accountId;
  }
  return resolveFinanceAccountId(tx?.accountId, accounts, defaultId);
};

/**
 * Review20 money F1: a group's default receiving account only counts
 * while it is LIVE. A suspended default used to be accepted by the
 * payment surfaces (their selects list live accounts only), so the
 * displayed account, the group-intended account and the booked
 * account could all differ silently. Falls back to the default cash
 * account, visibly (the select shows it). Pure.
 */
export const resolveGroupDefaultFinanceAccountId = (
  groupDefaultId: string | undefined | null,
  accounts: FinanceAccount[],
  defaultId = 'acc_main_cash'
): string => {
  const live = (accounts || []).filter(a => a && !a.deleted && a.isActive !== false);
  if (groupDefaultId && live.some(a => a.id === groupDefaultId)) return groupDefaultId;
  return resolveFinanceAccountId(undefined, accounts, defaultId);
};

/**
 * Review20 money (army12): only the last 4 digits of an account/card
 * number may be stored or shown. The full number used to persist in
 * plaintext (local storage, sync, backups) although every display
 * masked it and auto-payment matching only ever needs the last 4.
 * Non-digit separators are stripped; fewer than 4 digits keeps what
 * was entered (it cannot be a full card number). Pure.
 */
export const accountNumberLast4 = (value: unknown): string | undefined => {
  const digits = String(value ?? '').replace(/\D/g, '');
  if (!digits) return undefined;
  return digits.length > 4 ? digits.slice(-4) : digits;
};

/** Army12: an account with its number reduced to last4 — same object
 * back when nothing changes, so migration writes only real changes. */
export const sanitizeFinanceAccountNumber = <T extends { accountNumber?: string }>(account: T): T => {
  if (!account || account.accountNumber === undefined) return account;
  const last4 = accountNumberLast4(account.accountNumber);
  if (last4 === account.accountNumber) return account;
  return { ...account, accountNumber: last4 };
};

/**
 * Review17 #17: whole CALENDAR days from today to a due date. Parsing
 * 'YYYY-MM-DD' with `new Date()` yields UTC midnight while "today" was
 * local midnight — east of UTC that made a due date exactly 7 days out
 * measure 7.x days, Math.ceil pushed it to 8, and the "next 7 days"
 * obligations window silently became 6. Both sides are normalized to
 * ISO calendar dates and compared in UTC, so the result is exact in
 * every timezone. Null when either date is unusable.
 */
export const calendarDayDiff = (
  dateStr: string | undefined | null,
  todayStr: string = formatLocalDate()
): number | null => {
  const dueIso = normalizeDateToISO(String(dateStr || ''));
  const todayIso = normalizeDateToISO(String(todayStr || ''));
  if (!dueIso || !todayIso) return null;
  const toUtc = (iso: string) => Date.UTC(
    Number(iso.substring(0, 4)), Number(iso.substring(5, 7)) - 1, Number(iso.substring(8, 10))
  );
  return Math.round((toUtc(dueIso) - toUtc(todayIso)) / 86400000);
};

/**
 * Review17 #21: the signed amount a transaction LIST should show.
 * An adjustment carries its own sign (a +500 correction raised the
 * balance) — lists that treated "not income" as negative showed it
 * red as '-500', and a -500 correction as '--500'. With an account
 * context this is exactly getSignedTransactionAmount; without one,
 * income/return read +, expense -, adjustment keeps its sign, and a
 * transfer stays unsigned (it moves money between own accounts).
 */
export const resolveTransactionDisplayAmount = (
  tx: FinanceTransaction,
  accountId?: string,
  accountType?: string
): number => {
  if (!tx) return 0;
  if (accountId) return getSignedTransactionAmount(tx, accountId, accountType);
  const amount = Number(tx.amount) || 0;
  if (tx.type === 'income' || tx.type === 'investment_return') return Math.abs(amount);
  if (tx.type === 'expense') return -Math.abs(amount);
  return amount;
};

/**
 * Review17 #18: can the transaction form save? An adjustment is a
 * signed correction with NO category — the old form demanded a
 * positive amount and a category, so editing a negative adjustment
 * could never save. Income/expense still need amount > 0 + category;
 * a transfer needs two different accounts and one currency.
 */
export const canSaveFinanceTransactionForm = (form: {
  type: string;
  amount: string;
  categoryId?: string;
  accountId?: string;
  toAccountId?: string;
  crossCurrency?: boolean;
}): boolean => {
  const amount = parseFloat(form.amount);
  if (!form.accountId || !Number.isFinite(amount)) return false;
  if (form.type === 'adjustment') return amount !== 0;
  if (!(amount > 0)) return false;
  if (form.type === 'transfer') {
    return Boolean(form.toAccountId) && form.toAccountId !== form.accountId && !form.crossCurrency;
  }
  return Boolean(form.categoryId);
};

/**
 * Review17 #19: the category a recurring form may keep for its type.
 * Switching a new recurring from expense to income kept the default
 * EXPENSE category id (the select no longer listed it, but state held
 * it), so every generated income carried an expense category. A
 * category of the wrong type resolves to the first live category of
 * the right type, or '' when none exists (save stays blocked).
 */
export const resolveRecurringCategoryId = (
  categories: FinanceCategory[],
  type: 'income' | 'expense',
  currentId?: string
): string => {
  const live = (categories || []).filter(c => c && !c.deleted && c.type === type);
  if (currentId && live.some(c => c.id === currentId)) return currentId;
  return live[0]?.id || '';
};

/**
 * Review17 #20: nextDueDate after editing a plan's first due date or
 * frequency. The edit used to save firstDueDate/frequency only, so an
 * overdue plan re-anchored to a future first date stayed overdue
 * forever (only paying moved it). The next due is the NEW first date
 * advanced one period per installment already paid; an unchanged
 * schedule (or a completed plan) keeps its stored nextDueDate.
 */
export const resolveInstallmentNextDueDateAfterEdit = (
  existing: Pick<FinanceInstallment, 'firstDueDate' | 'frequency' | 'nextDueDate' | 'paidInstallments' | 'status'>,
  firstDueDate: string,
  frequency: string,
  // Review21: the edit puts a completed plan back into debt
  // (remaining > 0 / count raised). Its stored nextDueDate is the
  // LAST PAID due date — keeping it made the reactivated plan
  // instantly overdue. Recompute as first due advanced one period
  // per installment already paid, like a schedule change.
  reactivated = false
): string => {
  if (!existing) return firstDueDate;
  if (existing.status === 'completed' && !reactivated) return existing.nextDueDate || firstDueDate;
  if (!reactivated && firstDueDate === existing.firstDueDate && frequency === existing.frequency) {
    return existing.nextDueDate || firstDueDate;
  }
  let next = firstDueDate;
  const anchorDay = /^\d{4}-\d{2}-\d{2}/.test(firstDueDate)
    ? parseInt(firstDueDate.substring(8, 10), 10) || undefined
    : undefined;
  const paid = Math.max(0, Math.floor(Number(existing.paidInstallments) || 0));
  for (let i = 0; i < paid; i++) {
    next = advanceDueDateByFrequency(next, frequency, anchorDay);
  }
  return next;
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
 * Review18 #2: a balance-adjustment transaction (BalanceAdjustmentModal)
 * folds its difference into an investment account's initialCapital, so
 * deleting/editing it must fold the difference back out — otherwise
 * returns keep compounding on money that no longer exists. Identified
 * by the marker the modal now stamps, or (legacy records) by the
 * modal's own note prefix in any UI language. A manual 'adjustment'
 * from the transaction form and the generated 'Recurring
 * Contribution' never folded into capital and are NOT matched. Pure.
 */
export const isBalanceAdjustmentTransaction = (
  tx: { type?: string; note?: string; balanceAdjustment?: boolean } | null | undefined
): boolean => {
  if (!tx || tx.type !== 'adjustment') return false;
  if (tx.balanceAdjustment === true) return true;
  const note = String(tx.note || '');
  return note.startsWith('تسوية رصيد')
    || note.startsWith('Balance Adjustment')
    || note.startsWith('Kontenabstimmung');
};

/** Review18 #2: initialCapital after applying a signed capital delta
 * (adjustment created +diff, deleted -amount, edited new-old). Never
 * below zero — capital cannot be negative. Pure. */
export const investmentCapitalAfterDelta = (capital: number, delta: number): number =>
  Math.max(0, Math.round(((Number(capital) || 0) + (Number(delta) || 0)) * 100) / 100);

/**
 * Review19 #1/#2: an investment account's capital base. `initialCapital`
 * is authoritative WHEN RECORDED — including 0. The old
 * `initialCapital || initialBalance` fell back to the opening balance
 * after a balance adjustment zeroed the capital, so an empty account
 * kept minting returns on the phantom old capital. Only a legacy
 * account with no initialCapital at all falls back. Pure.
 */
export const investmentCapitalBase = (
  account: { initialCapital?: number; initialBalance?: number } | null | undefined
): number => {
  if (!account) return 0;
  if (account.initialCapital !== undefined && account.initialCapital !== null) {
    return Math.max(0, Number(account.initialCapital) || 0);
  }
  return Math.max(0, Number(account.initialBalance) || 0);
};

/**
 * Review19 #1: saving the account-edit form for an investment account.
 * The form's capital field shows the CURRENT capital (initialCapital,
 * which balance adjustments fold into — e.g. 110000 after a +10000
 * adjustment on 100000). Only the DELTA against that current capital
 * moves initialBalance: an unchanged field (renaming the account)
 * changes nothing, and typing the current capital can never double it
 * (the adjustment transaction already carries the +10000 in the
 * ledger). Capital never goes below zero. Pure.
 */
export const resolveInvestmentCapitalEdit = (
  existing: { initialCapital?: number; initialBalance?: number },
  enteredCapital: number
): { initialCapital: number; initialBalance: number } => {
  const currentCapital = investmentCapitalBase(existing);
  const nextCapital = Math.max(0, Math.round((Number(enteredCapital) || 0) * 100) / 100);
  const delta = Math.round((nextCapital - currentCapital) * 100) / 100;
  return {
    initialCapital: nextCapital,
    initialBalance: Math.round(((Number(existing?.initialBalance) || 0) + delta) * 100) / 100,
  };
};

/**
 * Review19 #36: default account for a NEW installment/recurring form.
 * Only a live (non-deleted, active) account may be preselected — the
 * old first-non-deleted pick could seed a suspended account that the
 * select did not even list, silently linking the plan to it (pay time
 * then resolved elsewhere). '' when no live account exists, so save
 * stays blocked instead of linking a phantom. Pure.
 */
export const defaultNewFinanceAccountId = (accounts: FinanceAccount[]): string => {
  const live = (accounts || []).filter(a => a && !a.deleted && a.isActive !== false);
  if (live.length === 0) return '';
  return resolveFinanceAccountId(undefined, accounts);
};

/**
 * Review18 #3: fraction of a monthly/yearly return period the capital
 * actually existed. A yearly investment created 31 Dec used to mint a
 * FULL year's return on 1 Jan (12% of 100000 = 12000 for one day), and
 * a monthly one a full month for one day. The trigger date pays for
 * the period ENDING on it (monthly: the previous month, yearly: the
 * previous year); the fraction is elapsed days from the accrual start
 * (account creation) to the trigger, over the period's days, clamped
 * to [0,1]. Daily returns are already per-day (fraction 1). An
 * unknown/unparseable accrual start keeps the legacy full period —
 * no rate or date is invented. Pure.
 */
export const investmentReturnPeriodFraction = (
  frequency: string,
  triggerDateStr: string,
  accrualStartStr: string | undefined | null
): number => {
  if (frequency !== 'monthly' && frequency !== 'yearly') return 1;
  const triggerIso = normalizeDateToISO(String(triggerDateStr || '').substring(0, 10));
  const startIso = normalizeDateToISO(String(accrualStartStr || '').substring(0, 10));
  if (!triggerIso || !startIso) return 1;
  const toUtc = (iso: string) => Date.UTC(
    Number(iso.substring(0, 4)), Number(iso.substring(5, 7)) - 1, Number(iso.substring(8, 10))
  );
  const trigger = toUtc(triggerIso);
  const year = Number(triggerIso.substring(0, 4));
  const month = Number(triggerIso.substring(5, 7));
  const periodStart = frequency === 'yearly'
    ? Date.UTC(year - 1, 0, 1)
    : Date.UTC(year, month - 2, 1);
  const periodDays = Math.round((trigger - periodStart) / 86400000);
  if (periodDays <= 0) return 1;
  const elapsedDays = Math.round((trigger - Math.max(periodStart, toUtc(startIso))) / 86400000);
  return Math.min(1, Math.max(0, elapsedDays / periodDays));
};

/**
 * Review18 #20: what still references a finance category, so deleting
 * it cannot orphan the references. The delete guard used to check
 * transactions only — a parent category used by a recurring bill and
 * owning a subcategory deleted cleanly: the subcategory vanished from
 * the manager (parents list only) and paying the bill later minted a
 * transaction linked to a deleted category. Any blocker means
 * deactivate instead of delete (same as the transaction rule). Pure.
 */
export const financeCategoryDeletionBlockers = (
  categoryId: string,
  refs: {
    transactions?: { categoryId?: string; deleted?: boolean }[];
    recurring?: { categoryId?: string; deleted?: boolean }[];
    installments?: { categoryId?: string; deleted?: boolean }[];
    categories?: { id: string; parentId?: string; deleted?: boolean }[];
  }
): string[] => {
  const blockers: string[] = [];
  if (!categoryId) return blockers;
  if ((refs.transactions || []).some(tx => tx && !tx.deleted && tx.categoryId === categoryId)) blockers.push('transactions');
  if ((refs.recurring || []).some(r => r && !r.deleted && r.categoryId === categoryId)) blockers.push('recurring');
  if ((refs.installments || []).some(i => i && !i.deleted && i.categoryId === categoryId)) blockers.push('installments');
  if ((refs.categories || []).some(c => c && !c.deleted && c.parentId === categoryId)) blockers.push('subcategories');
  return blockers;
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

/**
 * FIX165 (team04 P3): a transaction whose account no longer exists is
 * ghost money — it appears in no balance, so headline income/expense
 * sums must exclude it (R20P2-9 did this for today's income only;
 * the dashboard month/chart/category sums still counted orphans,
 * whose currency defaults to EGP). With no accounts known at all the
 * caller cannot judge, so nothing is excluded (today-income parity).
 */
export const isKnownAccountTransaction = (
  tx: { accountId?: string },
  accounts: FinanceAccount[] | undefined | null
): boolean => {
  if (!accounts || accounts.length === 0) return true;
  return Boolean(tx?.accountId) && accounts.some(a => a && a.id === tx.accountId);
};

/** #4: currency of the account a transaction belongs to (EGP when unknown). */
export const transactionCurrency = (
  tx: { accountId?: string },
  accounts: FinanceAccount[]
): string => accountCurrencyOf(tx?.accountId, accounts);

/**
 * Review 15 #4: currency of the account a recurring bill / installment
 * / transaction is linked to (EGP when the account is unknown). A
 * deleted account keeps its currency for labelling historical rows.
 */
export const accountCurrencyOf = (
  accountId: string | undefined | null,
  accounts: FinanceAccount[]
): string => {
  const acc = (accounts || []).find(a => a && a.id === accountId);
  return (acc?.currency || 'EGP').toUpperCase();
};

/**
 * Review 15 #4: amounts grouped by currency, EGP first. Headline
 * totals read the EGP entry only; other currencies list separately
 * with their own label — never folded in 1:1 (no invented FX rate).
 */
export const groupAmountsByCurrency = (
  entries: { currency: string; amount: number }[]
): { currency: string; total: number }[] => {
  const byCurrency = new Map<string, number>();
  for (const entry of entries || []) {
    if (!entry) continue;
    const currency = (entry.currency || 'EGP').toUpperCase();
    byCurrency.set(currency, Math.round(((byCurrency.get(currency) || 0) + (Number(entry.amount) || 0)) * 100) / 100);
  }
  return [...byCurrency.entries()]
    .map(([currency, total]) => ({ currency, total }))
    .sort((a, b) => (a.currency === 'EGP' ? -1 : b.currency === 'EGP' ? 1 : a.currency.localeCompare(b.currency)));
};

/**
 * Review 15 #21: dated capital movements of an investment account —
 * deposits (income / transfer in / recurring contribution) add to the
 * return base, withdrawals (expense / transfer out) reduce it, each
 * from its own date. `investment_return` is excluded (reinvested
 * returns enter the base through accumulatedReturns, never twice) and
 * balance-adjustment corrections are excluded (that modal already
 * folds them into initialCapital). Pure.
 */
export const investmentCapitalEvents = (
  transactions: FinanceTransaction[],
  accountId: string
): { date: string; amount: number }[] => dedupeInvestmentPeriodTransactions(transactions || [])
  // Review20 money I2: period-key duplicates (same contribution minted
  // on two devices, both rows surviving sync) count ONCE here too —
  // the balance already deduped them, but the return base counted a
  // duplicated contribution twice and compounded on phantom capital.
  .filter(tx => tx && !tx.deleted && tx.date && (
    tx.type === 'income' || tx.type === 'expense' || tx.type === 'transfer'
    || (tx.type === 'adjustment' && tx.note === 'Recurring Contribution')
  ))
  .map(tx => ({
    date: String(tx.date).substring(0, 10),
    amount: getSignedTransactionAmount(tx, accountId),
  }))
  .filter(event => event.amount !== 0);

/**
 * Review20 money F2: average-daily capital base for a monthly/yearly
 * return trigger. The old base was period-END capital × the full
 * period rate — a deposit two days before the trigger minted a whole
 * month/year of return, and a withdrawal on the last day erased it.
 * Capital is weighted by the days it was actually present in the
 * period ending on the trigger (monthly: previous month, yearly:
 * previous year): `capitalBase` (+ reinvested returns) counts from
 * `accrualStart` (account creation / re-eligibility, clamped to the
 * period), each dated capital event from its own date. The running
 * balance is floored at 0 per segment, never negative. Pure.
 */
export const investmentPeriodReturnBase = (args: {
  frequency: string;
  triggerDateStr: string;
  capitalBase: number;
  events: { date: string; amount: number }[];
  reinvestedReturns?: number;
  accrualStartStr?: string | null;
}): number => {
  const triggerIso = normalizeDateToISO(String(args.triggerDateStr || '').substring(0, 10));
  if (!triggerIso || (args.frequency !== 'monthly' && args.frequency !== 'yearly')) {
    return Math.max(0, (Number(args.capitalBase) || 0)
      + cumulativeContributionsAsOf(args.events || [], triggerIso || '9999-12-31')
      + (Number(args.reinvestedReturns) || 0));
  }
  const toUtc = (iso: string) => Date.UTC(
    Number(iso.substring(0, 4)), Number(iso.substring(5, 7)) - 1, Number(iso.substring(8, 10))
  );
  const trigger = toUtc(triggerIso);
  const year = Number(triggerIso.substring(0, 4));
  const month = Number(triggerIso.substring(5, 7));
  const periodStart = args.frequency === 'yearly'
    ? Date.UTC(year - 1, 0, 1)
    : Date.UTC(year, month - 2, 1);
  const periodDays = Math.round((trigger - periodStart) / 86400000);
  if (periodDays <= 0) return 0;
  const accrualIso = normalizeDateToISO(String(args.accrualStartStr || '').substring(0, 10));
  const capitalFrom = accrualIso ? Math.max(periodStart, toUtc(accrualIso)) : periodStart;
  // Segments: [fromMs, balanceDeltaAtFrom]. The opening capital joins
  // at capitalFrom; events before the period are already present at
  // periodStart (but not before the account started accruing).
  const deltas = new Map<number, number>();
  const addDelta = (ms: number, amount: number) => {
    if (ms >= trigger) return;
    deltas.set(ms, (deltas.get(ms) || 0) + amount);
  };
  addDelta(capitalFrom, (Number(args.capitalBase) || 0) + (Number(args.reinvestedReturns) || 0));
  for (const event of args.events || []) {
    const iso = normalizeDateToISO(String(event?.date || '').substring(0, 10));
    if (!iso) continue;
    addDelta(Math.max(periodStart, capitalFrom, toUtc(iso)), Number(event.amount) || 0);
  }
  const points = [...deltas.keys()].sort((a, b) => a - b);
  let balance = 0;
  let weighted = 0;
  for (let i = 0; i < points.length; i++) {
    balance += deltas.get(points[i]) || 0;
    const until = i + 1 < points.length ? points[i + 1] : trigger;
    const days = Math.round((until - points[i]) / 86400000);
    if (days > 0) weighted += Math.max(0, balance) * days;
  }
  return Math.round((weighted / periodDays) * 100) / 100;
};

/**
 * Review20 money I1: markers to stamp when an account BECOMES
 * eligible to mint. While suspended / at a 0% rate / not an
 * investment, neither marker advanced — on reactivation the loop
 * minted the whole ineligible gap retroactively at today's terms.
 * Becoming eligible resets accrual to today: returns accrue from
 * today (`investmentAccrualStartDate`, lastCompounded = today so the
 * gap is never scanned), and a stale contribution date moves to
 * today (due once, never the whole gap). An account that was
 * already eligible keeps its markers — active-but-unopened catch-up
 * still works. Pure.
 */
export interface InvestmentEligibilityTerms {
  type?: string;
  isActive?: boolean;
  annualInterestRate?: number;
  compoundingFrequency?: string;
  recurringContributionAmount?: number;
  nextContributionDate?: string;
}
export const resolveInvestmentEligibilityReset = (
  existing: InvestmentEligibilityTerms | null | undefined,
  next: InvestmentEligibilityTerms,
  todayStr: string
): { lastCompoundedDate?: string; investmentAccrualStartDate?: string; nextContributionDate?: string } => {
  const reset: { lastCompoundedDate?: string; investmentAccrualStartDate?: string; nextContributionDate?: string } = {};
  const wasReturnEligible = !!existing && existing.type === 'investment'
    && existing.isActive !== false && (Number(existing.annualInterestRate) || 0) > 0;
  const isReturnEligible = next.type === 'investment'
    && next.isActive !== false && (Number(next.annualInterestRate) || 0) > 0;
  // FIX165 (team29 P2): changing the compounding frequency while
  // eligible re-minted the already-compounded part of the period at
  // the new frequency (daily through 15 Jan -> monthly minted a full
  // January on 1 Feb). A frequency change resets accrual like
  // becoming eligible: the first new-frequency period time-weights
  // from the change date. An absent frequency reads as the modal's
  // 'daily' default, so legacy records saved unchanged keep catch-up.
  const frequencyChanged = wasReturnEligible && isReturnEligible
    && (existing?.compoundingFrequency || 'daily') !== (next.compoundingFrequency || 'daily');
  if (isReturnEligible && (!wasReturnEligible || frequencyChanged)) {
    reset.lastCompoundedDate = todayStr;
    reset.investmentAccrualStartDate = todayStr;
  }
  const wasContributionEligible = !!existing && existing.type === 'investment'
    && existing.isActive !== false && (Number(existing.recurringContributionAmount) || 0) > 0;
  const isContributionEligible = next.type === 'investment'
    && next.isActive !== false && (Number(next.recurringContributionAmount) || 0) > 0;
  if (isContributionEligible && !wasContributionEligible) {
    const wanted = String(next.nextContributionDate || '').substring(0, 10);
    reset.nextContributionDate = wanted && wanted > todayStr ? wanted : todayStr;
  }
  return reset;
};

/**
 * Review20 money F4: account-modal money fields that must never save
 * negative/zero. A −500 recurring contribution minted a −500
 * adjustment every period; a saved 0 silently killed the schedule
 * while its toggle showed on. Returns the first invalid field, or
 * null when the save may proceed. Pure.
 */
export const invalidFinanceAccountMoneyField = (form: {
  type: string;
  creditLimit?: number;
  annualInterestRate?: number;
  recurringContributionEnabled?: boolean;
  recurringContributionAmount?: number;
  /** Army12 #6 remainder: the capital field, passed only for
   * investment accounts (a negative cash/bank balance can be a real
   * overdraft; negative investment capital cannot — returns clamp
   * it to 0 while the balance stays negative and a later rename-save
   * rewrote capital to 0). */
  initialBalance?: number;
  /** Army12 #6 remainder: a cleared contribution date stored '' and
   * generation silently stopped forever while the modal redisplayed
   * today as if scheduled. */
  nextContributionDate?: string;
}): 'creditLimit' | 'annualInterestRate' | 'recurringContributionAmount'
  | 'initialBalance' | 'nextContributionDate' | null => {
  if (form.type === 'credit' && (Number(form.creditLimit) || 0) < 0) return 'creditLimit';
  if (form.type === 'investment' && (Number(form.annualInterestRate) || 0) < 0) return 'annualInterestRate';
  if (form.type === 'investment' && form.initialBalance !== undefined
    && (Number(form.initialBalance) || 0) < 0) return 'initialBalance';
  if (form.type === 'investment' && form.recurringContributionEnabled
    && !((Number(form.recurringContributionAmount) || 0) > 0)) return 'recurringContributionAmount';
  if (form.type === 'investment' && form.recurringContributionEnabled
    && form.nextContributionDate !== undefined
    && !normalizeDateToISO(String(form.nextContributionDate || '').substring(0, 10))) {
    return 'nextContributionDate';
  }
  return null;
};

/**
 * Review20 money I3: does a manual capital event dated `dateStr`
 * fall inside a period whose returns are already minted? Backdating
 * a deposit/withdrawal (or editing/deleting an old one) into a
 * compounded period never corrects the minted return rows — the
 * surfaces warn before saving instead of silently desyncing. Pure.
 */
export const investmentCapitalEventAffectsMintedReturns = (
  account: { type?: string; lastCompoundedDate?: string } | null | undefined,
  dateStr: string | undefined | null
): boolean => {
  if (!account || account.type !== 'investment' || !account.lastCompoundedDate) return false;
  const date = String(dateStr || '').substring(0, 10);
  return !!date && date <= String(account.lastCompoundedDate).substring(0, 10);
};

/**
 * Review 15 #3: an installment plan's status after its money terms
 * are edited. Remaining debt > 0 is never 'completed' (the debt hid
 * with no pay button); a remainder edited down to 0 completes it.
 */
export const installmentStatusForRemaining = (
  remainingAmount: number
): 'active' | 'completed' => (Number(remainingAmount) || 0) > 0 ? 'active' : 'completed';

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

  const accountTxs = dedupeInvestmentPeriodTransactions(transactions).filter(
    tx => !tx.deleted && (tx.accountId === accountId || tx.toAccountId === accountId)
  ); // R20-finance3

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

/** R20-finance3: one investmentPeriodKey = ONE generated return.
 * Two devices minting the same period before sync both survive sync;
 * balance deduped but income sums counted it twice. Every income
 * surface should run transactions through this first (exported for
 * FinanceDashboard/FinanceAccounts). Deleted rows pass through so
 * callers' own deleted checks keep working; first live row wins. */
export const dedupeInvestmentPeriodTransactions = (transactions: FinanceTransaction[]): FinanceTransaction[] => {
  const seen = new Set<string>();
  return (transactions || []).filter(tx => {
    if (!tx || tx.deleted || !tx.investmentPeriodKey) return true;
    if (seen.has(tx.investmentPeriodKey)) return false;
    seen.add(tx.investmentPeriodKey);
    return true;
  });
};

/** R20-finance2: per-collection history for a payment record. A
 * partial then top-up used to bucket the WHOLE amountPaid on the
 * first paidDate. History entries {date, amount} record each actual
 * collection; legacy records seed from their prior paid amount/date. */
export interface PaymentHistoryEntry { date: string; amount: number }
const roundMoney2 = (v: number): number => Math.round((Number(v) || 0) * 100) / 100;
/** R20P2-2: reconcile a collection history to the record's actual
 * collected total. History drifted from amountPaid after refunds /
 * reductions / legacy partials with no paidDate, so gains counted
 * more (or less) than was collected. Excess is trimmed from the
 * NEWEST entries first (a refund reverses the latest collection);
 * a shortfall is seeded on the fallback date (paid/due/created) so
 * the total always equals amountPaid. Pure. */
export const reconcilePaymentHistoryEntries = (
  entries: Array<{ date?: unknown; amount?: unknown }> | null | undefined,
  totalCollected: number,
  fallbackDate?: string | null
): PaymentHistoryEntry[] => {
  const total = Math.max(0, roundMoney2(totalCollected));
  if (total <= 0) return [];
  const clean: PaymentHistoryEntry[] = (Array.isArray(entries) ? entries : [])
    .filter((h: any) => h && typeof h.date === 'string' && h.date && Number(h.amount) > 0)
    .map((h: any) => ({ date: String(h.date).substring(0, 10), amount: roundMoney2(Number(h.amount)) }))
    .filter(h => h.amount > 0);
  let sum = roundMoney2(clean.reduce((acc, e) => acc + e.amount, 0));
  if (sum > total) {
    let excess = roundMoney2(sum - total);
    for (let i = clean.length - 1; i >= 0 && excess > 0; i--) {
      const cut = Math.min(clean[i].amount, excess);
      clean[i] = { ...clean[i], amount: roundMoney2(clean[i].amount - cut) };
      excess = roundMoney2(excess - cut);
    }
    const trimmed = clean.filter(e => e.amount > 0);
    clean.length = 0; clean.push(...trimmed);
    sum = roundMoney2(clean.reduce((acc, e) => acc + e.amount, 0));
  }
  if (sum < total) {
    const shortfall = roundMoney2(total - sum);
    const seedDate = (fallbackDate && String(fallbackDate).substring(0, 10)) || clean[0]?.date || '';
    if (seedDate) {
      const idx = clean.findIndex(e => e.date === seedDate);
      if (idx >= 0) clean[idx] = { ...clean[idx], amount: roundMoney2(clean[idx].amount + shortfall) };
      else clean.unshift({ date: seedDate, amount: shortfall });
    } else if (clean.length > 0) {
      clean[0] = { ...clean[0], amount: roundMoney2(clean[0].amount + shortfall) };
    }
  }
  return clean;
};
export const appendPaymentHistory = (
  record: PaymentRecord,
  prevPaid: number,
  delta: number,
  date: string
): PaymentHistoryEntry[] => {
  const fallback = String((record as any)?.paidDate || (record as any)?.dueDate || (record as any)?.createdAt || date || '').substring(0, 10);
  // Reconcile what was collected BEFORE this delta to prevPaid first:
  // a legacy partial without paidDate seeds on due/created date, and
  // a stale over-long history (unrecorded refund) is trimmed — the
  // delta then lands on a history that sums to prevPaid + delta.
  const history = reconcilePaymentHistoryEntries((record as any)?.paymentHistory, prevPaid, fallback);
  if (delta > 0 && date) history.push({ date: date.substring(0, 10), amount: roundMoney2(delta) });
  if (delta < 0) return reconcilePaymentHistoryEntries(history, Math.max(0, roundMoney2(prevPaid + delta)), fallback);
  return history;
};

export const calculateTodaysIncome = (transactions: FinanceTransaction[], accounts?: FinanceAccount[]) => {
  const now = new Date();
  const cairoNow = new Date(now.toLocaleString('en-US', { timeZone: 'Africa/Cairo' }));
  const todayPrefix = `${cairoNow.getFullYear()}-${String(cairoNow.getMonth() + 1).padStart(2, '0')}-${String(cairoNow.getDate()).padStart(2, '0')}`;

  let todayIncome = 0;
  for (const tx of dedupeInvestmentPeriodTransactions(transactions)) { // R20-finance3
    // R20P2-9: an orphan transaction (no account, or an account that
    // no longer exists) is ghost income — it appears in no balance,
    // so it must not inflate the headline either.
    if (!tx.accountId) continue;
    if (!isKnownAccountTransaction(tx, accounts)) continue;
    // #4: with accounts known, only EGP income counts toward the EGP
    // headline — a USD account's income is not pounds.
    if (accounts && transactionCurrency(tx, accounts) !== 'EGP') continue;
    if (!tx.deleted && tx.date && tx.date.startsWith(todayPrefix)) {
      if (tx.type === 'income' || tx.type === 'investment_return') {
        // FIX165 (team04 P3): string amounts must add, never concatenate.
        todayIncome += Number(tx.amount) || 0;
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
/** Review16 #1: deterministic identity of one generated investment
 * contribution/return period — same on every device, so the generated
 * transaction id and dedupe key collide instead of doubling. Pure. */
export const investmentPeriodKeyFor = (
  accountId: string,
  kind: 'contribution' | 'return',
  dateStr: string
): string => `${accountId}:${kind}:${String(dateStr || '').substring(0, 10)}`;

/** Review16 #1: the already-generated tx for a period, if any. Legacy
 * records carry no key, so fall back to account+type+note+date. Pure. */
export const findInvestmentPeriodTx = (
  transactions: FinanceTransaction[],
  accountId: string,
  kind: 'contribution' | 'return',
  dateStr: string
): FinanceTransaction | undefined => {
  const key = investmentPeriodKeyFor(accountId, kind, dateStr);
  const day = String(dateStr || '').substring(0, 10);
  return (transactions || []).find(tx => tx && !tx.deleted && tx.accountId === accountId && (
    tx.investmentPeriodKey === key ||
    (!tx.investmentPeriodKey && String(tx.date || '').substring(0, 10) === day && (
      kind === 'return'
        ? tx.type === 'investment_return'
        : tx.type === 'adjustment' && tx.note === 'Recurring Contribution'
    ))
  ));
};

/** Review16 #27: newest first by transaction date (createdAt breaks
 * same-day ties). Pure — returns a copy, never mutates state. */
export const sortTransactionsByDateDesc = <T extends { date?: string; createdAt?: string }>(
  transactions: T[]
): T[] => [...(transactions || [])].sort((a, b) => {
  const byDate = String(b?.date || '').substring(0, 10).localeCompare(String(a?.date || '').substring(0, 10));
  if (byDate !== 0) return byDate;
  return String(b?.createdAt || '').localeCompare(String(a?.createdAt || ''));
});

/** Review16 #4: status after editing an installment's count/terms.
 * count == paid completes the plan (pay button was dead yet status
 * stayed active forever); count > paid (re)activates it. count < paid
 * is rejected by the modal before save. Pure. */
export const resolveInstallmentStatusAfterEdit = (
  paidInstallments: number,
  totalInstallments: number,
  remainingAmount: number
): 'active' | 'completed' =>
  (Number(totalInstallments) || 0) <= (Number(paidInstallments) || 0) || (Number(remainingAmount) || 0) <= 0
    ? 'completed'
    : 'active';

/** Review16 #26: a transaction save is valid only with a real calendar
 * date and LIVE account(s) — editing a tx whose account was deleted
 * (or clearing the date) used to save silently. Pure. */
export const isValidFinanceTransactionInput = (
  input: { type: string; accountId?: string; toAccountId?: string; date?: string },
  liveAccountIds: string[]
): boolean => {
  const date = String(input?.date || '').trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return false;
  const parsed = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (parsed.getFullYear() !== Number(m[1]) || parsed.getMonth() !== Number(m[2]) - 1 || parsed.getDate() !== Number(m[3])) return false;
  const live = new Set(liveAccountIds || []);
  if (!input.accountId || !live.has(input.accountId)) return false;
  if (input.type === 'transfer' && (!input.toAccountId || !live.has(input.toAccountId))) return false;
  return true;
};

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
// Review21: legacy 'unpaid' is open debt too (AppContext and
// shouldSettlePendingCycleRecord already treat it as open) — a
// standalone unpaid record was invisible in the banner total.
const OPEN_BANNER_STATUSES = new Set(['not_paid', 'unpaid', 'partial', 'due', 'overdue', 'pending', 'not_yet']);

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
  // Review19 #37: a cycle contributing 0 (unresolved historical price,
  // fully covered share) is a pricing problem, not a student to
  // collect from — it must not inflate the banner's student count
  // ("1 student to collect — 0 EGP").
  const positiveCycleStudentIds: (string | undefined)[] = [];
  for (const cycle of safeCycles) {
    const sid = cycle.studentId
      || (cycle.existingPaymentRecordId ? studentIdByRecordIdEarly.get(cycle.existingPaymentRecordId) : undefined)
      || studentIdByRecordIdEarly.get(cycle.id);
    const share = proratedShare(
      sid,
      (cycle.lessonIds || []).filter(id => id && !id.startsWith('virtual_')),
      Math.max(0, Number(cycle.amountDue) || 0)
    );
    cycleTotal += share;
    if (share > 0) positiveCycleStudentIds.push(sid || `cycle:${cycle.id}`);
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
  // (Identity resolution happens in the cycle loop above, #37.)
  const studentKeys = new Set<string>();
  for (const sid of positiveCycleStudentIds) {
    studentKeys.add(sid && !sid.startsWith('cycle:') ? `student:${sid}` : sid || 'cycle:unknown');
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

/**
 * Review19 #10: day/week/month student-payment gains. A PARTIAL
 * payment is money collected — the old paid-only filter showed 0 for
 * an 800-of-1600 payment today and dumped the whole 1600 into the
 * completion day. Any live record that actually collected money
 * (amountPaid > 0, status paid or partial) counts on its paidDate;
 * exemptions/refunds collected nothing and never count, and a
 * 0-paid record contributes 0. Pure.
 */
export const computeStudentPaymentGains = (
  payments: PaymentRecord[],
  todayStr: string = formatLocalDate()
): {
  dailyPayments: PaymentRecord[];
  weeklyPayments: PaymentRecord[];
  monthlyPayments: PaymentRecord[];
  dailyTotal: number;
  weeklyTotal: number;
  monthlyTotal: number;
} => {
  const collected = (payments || []).filter(p =>
    p && !p.deleted
    // Review21: cash collected on a due/overdue/unpaid record is a
    // partial collection mislabelled by status — it counts like
    // 'partial'. pending/not_yet stay out (future-cycle credit).
    && (p.status === 'paid' || p.status === 'partial' || p.status === 'due'
      || String(p.status || '') === 'overdue' || String(p.status || '') === 'unpaid'
      || p.status === 'not_paid')
    && p.paymentType !== 'exemption' && p.paymentType !== 'refund'
    && (Number(p.amountPaid) || 0) > 0
  );
  const dateOf = (p: PaymentRecord): string =>
    normalizeDateToISO(String(p.paidDate || p.dueDate || '').substring(0, 10)) || '';
  // R20-finance2: bucket each collection on ITS day when history
  // exists; legacy records keep the single-paidDate behaviour.
  const entriesOf = (p: PaymentRecord): PaymentHistoryEntry[] => {
    // R20P2-2: never trust the raw history sum — reconcile to
    // amountPaid so a drifted history cannot inflate/deflate gains.
    const h = (p as any).paymentHistory;
    const normalized = (Array.isArray(h) ? h : [])
      .filter((e: any) => e && Number(e.amount) > 0 && normalizeDateToISO(String(e.date || '').substring(0, 10)))
      .map((e: any) => ({ date: normalizeDateToISO(String(e.date).substring(0, 10)), amount: Number(e.amount) }));
    const reconciled = reconcilePaymentHistoryEntries(normalized, Number(p.amountPaid) || 0, dateOf(p));
    return reconciled.length > 0 ? reconciled : [{ date: dateOf(p), amount: Number(p.amountPaid) || 0 }];
  };
  const inDaily = (p: PaymentRecord) => entriesOf(p).some(e => e.date === todayStr);
  const inWeekly = (p: PaymentRecord) => entriesOf(p).some(e => {
    const diff = calendarDayDiff(e.date, todayStr);
    return diff !== null && diff <= 0 && diff >= -6;
  });
  const inMonthly = (p: PaymentRecord) => entriesOf(p).some(e => e.date.startsWith(todayStr.substring(0, 7)));
  const daily = collected.filter(inDaily);
  const weekly = collected.filter(inWeekly);
  const monthly = collected.filter(inMonthly);
  const sumWindow = (pred: (e: PaymentHistoryEntry) => boolean): number =>
    Math.round(collected.reduce((sum, p) => sum + entriesOf(p).filter(pred).reduce((s, e) => s + e.amount, 0), 0) * 100) / 100;
  return {
    dailyPayments: daily,
    weeklyPayments: weekly,
    monthlyPayments: monthly,
    dailyTotal: sumWindow(e => e.date === todayStr),
    weeklyTotal: sumWindow(e => { const d = calendarDayDiff(e.date, todayStr); return d !== null && d <= 0 && d >= -6; }),
    monthlyTotal: sumWindow(e => e.date.startsWith(todayStr.substring(0, 7))),
  };
};

