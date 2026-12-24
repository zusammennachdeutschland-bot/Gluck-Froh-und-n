import { FinanceAccount, FinanceCategory, FinanceInstallment, FinanceRecurring, FinanceTransaction, PaymentRecord } from '../types';
import { advanceDueDateByFrequency, formatLocalDate, normalizeDateToISO, parseHumanNumber } from '../utils/timeUtils';
import { normalizeDigits } from '../utils/phoneUtils';
import { v4 as uuidv4 } from 'uuid';
import { lookupFinanceRecordedToken } from '../shared/recordedTokenSynonyms';

/**
 * Review23 round13: ONE strict amount parser for the transaction
 * form guard and the booked amount. parseFloat read "1,000" as 1
 * (booking one pound for a thousand), could not read Arabic-digit
 * amounts at all, and accepted "100abc" as 100. Thousands separators
 * (comma/space/Arabic) and Arabic digits parse; trailing junk is NaN.
 */
export const parseFinanceTransactionAmount = (raw: unknown): number => {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : NaN;
  if (typeof raw !== 'string') return NaN;
  const t = normalizeDigits(raw).trim().replace(/٫/g, '.').replace(/٬/g, ',');
  if (!/^[+-]?(\d[\d\s.,]*|[.,]\d+)([eE][+-]?\d+)?$/.test(t)) return NaN;
  const num = parseHumanNumber(t);
  return Number.isFinite(num) ? num : NaN;
};

// Recorded-token synonyms (R38 + R58-R164 synthetic rounds): the
// dictionary stack now lives once in
// ../shared/recordedTokenSynonyms (shared with paymentUtils,
// compact grouped encoding, decoded lazily on first lookup) instead
// of a ~720 KB copy in each file inside the entry chunk. Lookup
// semantics are unchanged (see that module for the exact deltas).
const normTokenRaw = (v: unknown): string => {
  if (typeof v !== 'string') return '';
  const t = v.normalize('NFKC').trim().toLowerCase().replace(/[\u064B-\u0652\u0670\u0640\u200B-\u200F\uFEFF]/g, '').replace(/[\s-]+/g, '_').replace(/^[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+/u, '').replace(/[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+$/u, '').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
  return lookupFinanceRecordedToken(t) || t;
};
// Perf 2026-12-22: this runs per lesson/payment row per render. Tokens repeat
// heavily (status/type/...), so cache by raw string; bounded, cleared whole.
const normTokenCache = new Map<string, string>();
const normToken = (v: unknown): string => {
  if (typeof v !== 'string') return '';
  const hit = normTokenCache.get(v);
  if (hit !== undefined) return hit;
  const out = normTokenRaw(v);
  if (normTokenCache.size >= 2048) normTokenCache.clear();
  normTokenCache.set(v, out);
  return out;
};

// Review23 round21: a boolean is not 1 EGP / one installment / a 1%
// rate. Stored money/count fields read through these strict readers
// (grouped/Arabic-digit strings still parse, like transaction amounts).
const moneyNum = (v: unknown): number => {
  const n = parseFinanceTransactionAmount(v);
  return Number.isFinite(n) ? n : 0;
};
const countNum = (v: unknown): number => { // R32 Arabic/grouped counts
  const n = parseFinanceTransactionAmount(v);
  return Number.isFinite(n) ? n : 0;
};
// isActive flag spellings from sync/import ('false'/0/no/off) are
// suspended exactly like boolean false; undefined stays active.
const isActiveFlag = (v: unknown): boolean =>
  !(v === false || v === 0
    || (typeof v === 'string' && ['false', 'no', 'off', 'n', '0'].includes(v.trim().toLowerCase())));
const boolishFlag = (v: unknown): boolean =>
  v === true || v === 1
  || (typeof v === 'string' && ['true', 'yes', 'on', 'y', '1', 'نعم'].includes(v.trim().toLowerCase()));

/**
 * R23R24: ONE deleted reading for finance/payment records. Live
 * sync rows bypass backup sanitize, so deleted:'false' (truthy)
 * zeroed signed amounts and suspended bills, while
 * isDeleted/deletedAt/status:'deleted' still moved money.
 * deleted:'false' is live; every tombstone spelling is absent.
 */
const stampFlag = (v: unknown): boolean =>
  (typeof v === 'number' && Number.isFinite(v) && v > 0)
  || (typeof v === 'string' && v.trim() !== ''
    && !['0', 'false', 'null', 'no', 'لا'].includes(v.trim().toLowerCase()));
export const isDeletedFinanceRecord = (x: any): boolean => !!x
  && (boolishFlag(x.deleted) || boolishFlag(x.isDeleted)
    || boolishFlag(x.archived) || boolishFlag(x.isArchived) // R32 archived = gone
    || stampFlag(x.deletedAt) || stampFlag(x.archivedAt)
    || ['deleted', 'archived', 'محذوف', 'مؤرشف'].includes(normToken(x.status)));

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
  if (!tx || isDeletedFinanceRecord(tx)) return 0;
  // army12 #7: string amounts must add, never concatenate.
  // Review23 round3: an Infinity amount poisoned every balance.
  // Round14: a "1,000"/Arabic-digit stored amount read 0 and a
  // boolean booked 1 — the strict form parser is the reader too;
  // capitalised type/accountType read 0 / never mirrored.
  const amountRaw = parseFinanceTransactionAmount(tx.amount);
  const amount = Number.isFinite(amountRaw) ? amountRaw : 0;
  const mirror = normToken(accountType) === 'credit' ? -1 : 1;
  // R41: a finance 'refund' tx is money back in; kept local because
  // paymentType 'refund' (a payment record) must stay distinct.
  const txType = normToken(tx.type) === 'refund' ? 'income' : normToken(tx.type);
  if (txType === 'income' || txType === 'investment_return') {
    return tx.accountId === accountId ? mirror * amount : 0;
  }
  if (txType === 'expense') {
    return tx.accountId === accountId ? -mirror * amount : 0;
  }
  if (txType === 'adjustment') {
    return tx.accountId === accountId ? amount : 0;
  }
  if (txType === 'transfer') {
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
): number => {
  // Review23 round3: variant contribution/as-of dates ("05.01.2027")
  // compared lexicographically and counted future capital early.
  const asOfIso = normalizeDateToISO(String(asOfDateStr || '')) || asOfDateStr;
  return (contributions || []).reduce(
    (sum, c) => {
      const iso = c?.date ? normalizeDateToISO(String(c.date)) : '';
      const amt = moneyNum(c?.amount);
      return iso && iso <= asOfIso && Number.isFinite(amt) ? sum + amt : sum;
    },
    0
  );
};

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
    ? moneyNum(account.initialBalance)
    : moneyNum(account.openingBalance);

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
  // Review23 round6: duplicate transaction rows (same id, sync echo)
  // double-counted the balance — gains dedupe by id (round5), the
  // ledger did not. First live row wins.
  const seenTxIds = new Set<string>();
  for (const tx of transactions) {
    if (tx && !isDeletedFinanceRecord(tx) && tx.id) {
      const txId = String(tx.id).trim(); // R23R24 padded sync id is same row
      if (seenTxIds.has(txId)) continue;
      seenTxIds.add(txId);
    }
    if (tx && !isDeletedFinanceRecord(tx) && tx.investmentPeriodKey) {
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
  const live = (accounts || []).filter(a => a && !isDeletedFinanceRecord(a) && isActiveFlag(a.isActive));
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
  const fallback = oldestFirst.find(a => normToken(a.type) === 'cash')
    || oldestFirst.find(a => normToken(a.type) !== 'credit' && normToken(a.type) !== 'investment')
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
): boolean => !!accountId && String(accountId).trim() !== String(defaultId).trim();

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
  // Review23 round13: duplicate default rows (sync echo) both came
  // back live and double-counted the default balance in totals.
  // Exactly one live default: the first row, resurrected if needed;
  // later duplicates stay deleted.
  let seenDefault = false;
  let changed = false;
  const next = list.map(a => {
    if (!a || a.id !== defaultAccount.id) return a;
    if (seenDefault) {
      if ((a as any).deleted !== true || isActiveFlag(a.isActive)) changed = true;
      return { ...a, deleted: true, isActive: false };
    }
    seenDefault = true;
    // R23R24: a variant tombstone (isDeleted/deletedAt/status) is
    // still deleted — resurrecting must clear every spelling or
    // money posts into an account no total shows.
    if (!isDeletedFinanceRecord(a) && isActiveFlag(a.isActive)) return a;
    changed = true;
    return {
      ...a, deleted: false, isActive: true,
      isDeleted: false, deletedAt: undefined,
      archived: false, isArchived: false, archivedAt: undefined, // R32 clear every spelling
      ...(['deleted', 'archived', 'محذوف', 'مؤرشف'].includes(normToken((a as any).status)) ? { status: undefined } : {}),
    } as typeof a;
  });
  return changed ? next : list;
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
    g => g && !isDeletedFinanceRecord(g) && accountId && String(g.defaultFinanceAccountId || '').trim() === String(accountId).trim() // R32 gone/padded
  ).length;
  const recurringCount = (recurring || []).filter(
    r => r && !isDeletedFinanceRecord(r) && isActiveFlag(r.isActive) && r.accountId === accountId
  ).length;
  const installmentCount = (installments || []).filter(
    i => i && !isDeletedFinanceRecord(i) && normToken(i.status) !== 'completed' && i.accountId === accountId // round16
  ).length;
  if (accountId && accountId === defaultId) {
    return { locked: true, reason: 'default', recurringCount, installmentCount, groupCount };
  }
  const hasTransactions = (transactions || []).some(
    tx => tx && !isDeletedFinanceRecord(tx) && (tx.accountId === accountId || tx.toAccountId === accountId)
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
    // Review23 round13: Arabic-digit / comma-grouped string balances
    // ("١٠٠٠" / "1,000") Number()-parsed to NaN and were zeroed; a
    // boolean became 1. Human-number parse for strings only.
    const num = typeof value === 'number' ? value
      : typeof value === 'string' ? parseHumanNumber(value) : NaN;
    const clean = Number.isFinite(num) ? num : undefined;
    if (clean !== value) { next[field] = clean; changed = true; }
  }
  if (next.currentBalance !== undefined && typeof next.currentBalance !== 'number') {
    const num = typeof next.currentBalance === 'string'
      ? parseHumanNumber(next.currentBalance) : NaN;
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
  const iso = normalizeDateToISO(String(periodDateStr || ''));
  return !!iso && iso <= (normalizeDateToISO(String(todayStr || '')) || todayStr);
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
    && (accounts || []).some(a => a && a.id === tx.accountId && !isDeletedFinanceRecord(a))) {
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
  const live = (accounts || []).filter(a => a && !isDeletedFinanceRecord(a) && isActiveFlag(a.isActive));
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
  // Review23 round13: Arabic-Indic digits are digits — \D stripped
  // them, so an Arabic-typed account number lost its last4 entirely.
  const digits = normalizeDigits(String(value ?? '')).replace(/\D/g, '');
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
  const amountRaw = parseFinanceTransactionAmount(tx.amount);
  const amount = Number.isFinite(amountRaw) ? amountRaw : 0;
  const txType = normToken(tx.type);
  if (txType === 'income' || txType === 'investment_return') return Math.abs(amount);
  if (txType === 'expense') return -Math.abs(amount);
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
  const amount = parseFinanceTransactionAmount(form.amount);
  if (!form.accountId || !Number.isFinite(amount)) return false;
  const formType = normToken(form.type);
  if (formType === 'adjustment') return amount !== 0;
  if (!(amount > 0)) return false;
  if (formType === 'transfer') {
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
  // Review23 round15: capitalised category type hid it from the picker.
  const sameType = (categories || []).filter(c => c && !isDeletedFinanceRecord(c) && normToken(c.type) === normToken(type));
  // Team14 2026-12-21: a deactivated category must never be AUTO-picked
  // for a new/switched bill (the transaction picker already hides
  // inactive categories), but a bill already carrying it keeps it on
  // an unrelated edit instead of silently switching category.
  if (currentId && sameType.some(c => c.id === currentId)) return currentId;
  return sameType.find(c => isActiveFlag(c.isActive))?.id || '';
};

/**
 * Team14 2026-12-21: ONE active rule for recurring bills. `isActive`
 * is optional and legacy/synced bills may not carry it — summary,
 * dashboard and widget already read undefined as active
 * (`isActive !== false`), while due-check/pay/status read it as
 * inactive, so such a bill counted in the monthly total yet could
 * never be paid or notified. Undefined = active everywhere. Pure.
 */
export const isFinanceRecurringActive = (
  rec: { isActive?: boolean; deleted?: boolean } | null | undefined
): boolean => !!rec && !isDeletedFinanceRecord(rec) && isActiveFlag(rec.isActive); // R23R24

/** Team14: legacy bills may carry no type — every pay path already
 * defaults them to expense, so totals must too. Pure. */
export const financeRecurringType = (
  rec: { type?: string } | null | undefined
): 'income' | 'expense' => (normToken(rec?.type) === 'income' ? 'income' : 'expense');

/**
 * Team14: a bill whose next period falls after its endDate has
 * ENDED — it must not notify, count as upcoming/monthly, or be
 * payable for a period outside its range (auto-register already
 * honoured endDate; manual pay/due/dashboard did not). Pure.
 */
export const isFinanceRecurringEnded = (
  rec: { nextDueDate?: string; startDate?: string; endDate?: string } | null | undefined
): boolean => {
  if (!rec?.endDate) return false;
  const end = normalizeDateToISO(String(rec.endDate));
  const due = normalizeDateToISO(String(rec.nextDueDate || rec.startDate || ''));
  return !!end && !!due && due > end;
};

/**
 * Team14: category-tree guard. The manager offered orphan
 * subcategories as parents and let a parent with subcategories be
 * reparented — both create a third level that no list/picker renders
 * (one subcategory level only), so categories silently vanished.
 * Pure.
 */
export const financeCategoryParentBlockReason = (
  categories: FinanceCategory[],
  editingId: string | null | undefined,
  parentId: string | null | undefined,
  type: 'income' | 'expense' | 'transfer'
): 'self' | 'parent-missing' | 'parent-type-mismatch' | 'parent-is-subcategory' | 'has-subcategories' | null => {
  if (!parentId) return null;
  if (editingId && parentId === editingId) return 'self';
  const live = (categories || []).filter(c => c && !isDeletedFinanceRecord(c));
  const parent = live.find(c => c.id === parentId);
  if (!parent) return 'parent-missing';
  if (normToken(parent.type) !== normToken(type)) return 'parent-type-mismatch'; // round15
  if (parent.parentId) return 'parent-is-subcategory';
  if (editingId && live.some(c => c.parentId === editingId)) return 'has-subcategories';
  return null;
};

/** Team14: duplicate category name within same type+parent (trimmed,
 * case-insensitive) — duplicates made picker rows indistinguishable
 * and split category totals. Pure. */
export const isDuplicateFinanceCategoryName = (
  categories: FinanceCategory[],
  candidate: { name: string; type: string; parentId?: string; excludeId?: string }
): boolean => {
  // Review23 round15: capitalised type / double-spaced name let a
  // duplicate category through.
  const normName = (v: unknown) => String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const name = normName(candidate?.name);
  if (!name) return false;
  return (categories || []).some(c => c && !isDeletedFinanceRecord(c)
    && c.id !== candidate.excludeId
    && normToken(c.type) === normToken(candidate.type)
    && (c.parentId || '') === (candidate.parentId || '')
    && normName(c.name) === name);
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
  if (normToken(existing.status) === 'completed' && !reactivated) return existing.nextDueDate || firstDueDate; // round16
  if (!reactivated && firstDueDate === existing.firstDueDate && frequency === existing.frequency) {
    return existing.nextDueDate || firstDueDate;
  }
  // Review23 round3: a variant firstDueDate lost its anchor day; a
  // corrupt paidInstallments (1e9) looped the edit save forever; an
  // unparseable first date must stay '' instead of re-anchoring on
  // today inside advanceDueDateByFrequency's empty-base fallback.
  const firstIso = normalizeDateToISO(String(firstDueDate || ''));
  if (!firstIso) return '';
  let next = firstIso;
  const anchorDay = parseInt(firstIso.substring(8, 10), 10) || undefined;
  const paidRaw = Math.floor(countNum(existing.paidInstallments));
  const paid = Math.min(12000, Math.max(0, Number.isFinite(paidRaw) ? paidRaw : 0));
  for (let i = 0; i < paid && next; i++) {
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
  const balance = moneyNum(account?.currentBalance);
  const transactionCount = (transactions || []).filter(
    tx => tx && !isDeletedFinanceRecord(tx) && (tx.accountId === account?.id || tx.toAccountId === account?.id)
  ).length;
  const recurringCount = (recurring || []).filter(
    r => r && !isDeletedFinanceRecord(r) && isActiveFlag(r.isActive) && r.accountId === account?.id
  ).length;
  const installmentCount = (installments || []).filter(
    i => i && !isDeletedFinanceRecord(i) && normToken(i.status) !== 'completed' && i.accountId === account?.id // round16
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
  const amt = Math.max(0, moneyNum(installmentAmount));
  // Review23 round15: capitalised Weekly/Yearly/Daily read as monthly.
  const freq = normToken(frequency);
  if (freq === 'weekly') return amt * 4;
  if (freq === 'yearly') return Math.round((amt / 12) * 100) / 100;
  if (freq === 'daily') return amt * 30;
  // R39: quarterly/semiannual/biweekly/every-2-months/semimonthly
  // read as monthly (3x/6x/0.5x/2x/0.5x commitment).
  if (freq === 'quarterly') return Math.round((amt / 3) * 100) / 100;
  if (freq === 'semiannual') return Math.round((amt / 6) * 100) / 100;
  if (freq === 'biweekly' || freq === 'semimonthly') return amt * 2;
  if (freq === 'every_2_months') return Math.round((amt / 2) * 100) / 100;
  // R41: كل يومين / twice-weekly read as monthly (15x/8x off).
  if (freq === 'every_2_days') return amt * 15;
  if (freq === 'twice_weekly') return amt * 8;
  // R42: thrice-weekly / every-3-days read as monthly (12x/10x off).
  if (freq === 'thrice_weekly') return amt * 12;
  if (freq === 'four_times_monthly') return amt * 4; // R44
  if (freq === 'three_times_monthly') return amt * 3; // R45
  if (freq === 'four_times_weekly') return amt * 16; // R46
  if (freq === 'every_3_days') return amt * 10;
  if (freq === 'every_4_days') return Math.round(amt * 7.5 * 100) / 100; // R50
  if (freq === 'every_5_days') return amt * 6; // R50
  if (freq === 'every_6_days') return amt * 5; // R51
  if (freq === 'every_10_days') return amt * 3; // R51
  if (freq === 'every_4_months') return Math.round((amt / 4) * 100) / 100; // R51
  if (freq === 'every_5_months') return Math.round((amt / 5) * 100) / 100; // R51
  if (freq === 'every_7_days') return Math.round(amt * 30 / 7 * 100) / 100; // R52
  if (freq === 'every_8_days') return Math.round(amt * 30 / 8 * 100) / 100; // R52
  if (freq === 'every_7_months') return Math.round((amt / 7) * 100) / 100; // R52
  if (freq === 'every_8_months') return Math.round((amt / 8) * 100) / 100; // R52
  if (freq === 'every_9_days') return Math.round(amt * 30 / 9 * 100) / 100; // R53
  if (freq === 'every_9_months') return Math.round((amt / 9) * 100) / 100; // R53
  if (freq === 'every_10_months') return Math.round((amt / 10) * 100) / 100; // R53
  if (freq === 'every_11_days') return Math.round(amt * 30 / 11 * 100) / 100; // R54
  if (freq === 'every_40_days') return Math.round(amt * 30 / 40 * 100) / 100; // R54
  if (freq === 'every_11_months') return Math.round((amt / 11) * 100) / 100; // R54
  if (freq === 'every_12_months') return Math.round((amt / 12) * 100) / 100; // R54
  if (freq === 'every_13_days') return Math.round(amt * 30 / 13 * 100) / 100; // R55
  if (freq === 'every_15_days') return amt * 2; // R55
  if (freq === 'every_50_days') return Math.round(amt * 30 / 50 * 100) / 100; // R55
  if (freq === 'every_13_months') return Math.round((amt / 13) * 100) / 100; // R55
  if (freq === 'every_14_days') return Math.round(amt * 30 / 14 * 100) / 100; // R56
  if (freq === 'every_16_days') return Math.round(amt * 30 / 16 * 100) / 100; // R56
  if (freq === 'every_60_days') return Math.round(amt * 30 / 60 * 100) / 100; // R56
  if (freq === 'every_14_months') return Math.round((amt / 14) * 100) / 100; // R56
  if (freq === 'every_17_days') return Math.round(amt * 30 / 17 * 100) / 100; // R57
  if (freq === 'every_18_days') return Math.round(amt * 30 / 18 * 100) / 100; // R57
  if (freq === 'every_70_days') return Math.round(amt * 30 / 70 * 100) / 100; // R57
  if (freq === 'every_17_months') return Math.round((amt / 17) * 100) / 100; // R57
  if (freq === 'every_19_days') return Math.round(amt * 30 / 19 * 100) / 100; // R58
  if (freq === 'every_19_months') return Math.round((amt / 19) * 100) / 100; // R58
  if (freq === 'every_20_days') return Math.round(amt * 30 / 20 * 100) / 100; // R58
  if (freq === 'every_20_months') return Math.round((amt / 20) * 100) / 100; // R58
  if (freq === 'every_80_days') return Math.round(amt * 30 / 80 * 100) / 100; // R58
  if (freq === 'every_90_days') return Math.round(amt * 30 / 90 * 100) / 100; // R58
  if (freq === 'every_21_days') return Math.round(amt * 30 / 21 * 100) / 100; // R59
  if (freq === 'every_21_months') return Math.round((amt / 21) * 100) / 100; // R59
  if (freq === 'every_25_days') return Math.round(amt * 30 / 25 * 100) / 100; // R59
  if (freq === 'every_100_days') return Math.round(amt * 30 / 100 * 100) / 100; // R59
  if (freq === 'every_100_months') return Math.round((amt / 100) * 100) / 100; // R59
  if (freq === 'every_200_days') return Math.round(amt * 30 / 200 * 100) / 100; // R59
  if (freq === 'every_27_days') return Math.round(amt * 30 / 27 * 100) / 100; // R61
  if (freq === 'every_27_months') return Math.round((amt / 27) * 100) / 100; // R61
  if (freq === 'every_30_days') return amt; // R61
  if (freq === 'every_31_days') return Math.round(amt * 30 / 31 * 100) / 100; // R61
  if (freq === 'every_400_days') return Math.round(amt * 30 / 400 * 100) / 100; // R61
  if (freq === 'every_400_months') return Math.round((amt / 400) * 100) / 100; // R61
  if (freq === 'every_500_days') return Math.round(amt * 30 / 500 * 100) / 100; // R61
  // R43: generic every-N (every 4 weeks / alle 3 Monate / كل 3 شهور)
  // read as monthly, overstating a 6-month bill 6x.
  const generic43 = normalizeDigits(freq).match(/^(?:every|alle|كل)_(\d+)_(weeks?|months?|days?|years?|wochen|monate|tage|jahre|أسابيع|اسابيع|أسبوع|اسبوع|شهور|أشهر|اشهر|شهر|أيام|ايام|يوم|سنوات|سنين|سنه)$/);
  if (generic43) {
    const n43 = Math.max(1, Math.min(3660, Number(generic43[1])) /* R61: 366 cap truncated 400-day/month */);
    const unit43 = generic43[2];
    const perMonth = /^(weeks?|wochen|أسابيع|اسابيع|أسبوع|اسبوع)$/.test(unit43) ? 4 / n43
      : /^(days?|tage|أيام|ايام|يوم)$/.test(unit43) ? 30 / n43
      : /^(years?|jahre|سنوات|سنين|سنه)$/.test(unit43) ? 1 / (12 * n43) : 1 / n43;
    return Math.round(amt * perMonth * 100) / 100;
  }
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
  if (!tx || normToken(tx.type) !== 'adjustment') return false;
  if (tx.balanceAdjustment === true) return true;
  const note = String(tx.note || '');
  return note.startsWith('تسوية رصيد')
    || note.startsWith('Balance Adjustment')
    || note.startsWith('Kontenabstimmung');
};

/** Review18 #2: initialCapital after applying a signed capital delta
 * (adjustment created +diff, deleted -amount, edited new-old). Never
 * below zero — capital cannot be negative. Pure. */
export const investmentCapitalAfterDelta = (capital: number, delta: number): number => {
  const cap = moneyNum(capital);
  const del = moneyNum(delta);
  return Math.max(0, Math.round((cap + del) * 100) / 100);
};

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
  // Review23 round13: an Infinity capital minted returns on Infinity.
  const capitalRaw = parseFinanceTransactionAmount(account.initialCapital);
  if (account.initialCapital !== undefined && account.initialCapital !== null
    && Number.isFinite(capitalRaw)) {
    return Math.max(0, capitalRaw);
  }
  return Math.max(0, moneyNum(account.initialBalance));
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
  // Review23 round13: a non-finite entered capital keeps the current
  // capital instead of writing Infinity into the account.
  const enteredRaw = parseFinanceTransactionAmount(enteredCapital);
  const nextCapital = Number.isFinite(enteredRaw)
    ? Math.max(0, Math.round(enteredRaw * 100) / 100)
    : currentCapital;
  const delta = Math.round((nextCapital - currentCapital) * 100) / 100;
  return {
    initialCapital: nextCapital,
    initialBalance: Math.round((moneyNum(existing?.initialBalance) + delta) * 100) / 100,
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
  const live = (accounts || []).filter(a => a && !isDeletedFinanceRecord(a) && isActiveFlag(a.isActive));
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
  // Review23 round15: capitalised Monthly minted a full-period return.
  const freq = normToken(frequency);
  if (freq !== 'monthly' && freq !== 'yearly') return 1;
  const triggerIso = normalizeDateToISO(String(triggerDateStr || ''));
  const startIso = normalizeDateToISO(String(accrualStartStr || ''));
  if (!triggerIso || !startIso) return 1;
  const toUtc = (iso: string) => Date.UTC(
    Number(iso.substring(0, 4)), Number(iso.substring(5, 7)) - 1, Number(iso.substring(8, 10))
  );
  const trigger = toUtc(triggerIso);
  const year = Number(triggerIso.substring(0, 4));
  const month = Number(triggerIso.substring(5, 7));
  const periodStart = freq === 'yearly'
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
  if ((refs.transactions || []).some(tx => tx && !isDeletedFinanceRecord(tx) && tx.categoryId === categoryId)) blockers.push('transactions');
  if ((refs.recurring || []).some(r => r && !isDeletedFinanceRecord(r) && r.categoryId === categoryId)) blockers.push('recurring');
  if ((refs.installments || []).some(i => i && !isDeletedFinanceRecord(i) && i.categoryId === categoryId)) blockers.push('installments');
  if ((refs.categories || []).some(c => c && !isDeletedFinanceRecord(c) && c.parentId === categoryId)) blockers.push('subcategories');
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
    if (!acc || isDeletedFinanceRecord(acc)) continue;
    const currency = String(acc.currency || 'EGP').trim().toUpperCase() || 'EGP';
    const v = moneyNum(valueOf(acc));
    byCurrency.set(currency, Math.round(((byCurrency.get(currency) || 0) + v) * 100) / 100);
  }
  return [...byCurrency.entries()]
    .map(([currency, total]) => ({ currency, total }))
    .sort((a, b) => (a.currency === 'EGP' ? -1 : b.currency === 'EGP' ? 1 : a.currency.localeCompare(b.currency)));
};

/** #4: a transfer between different currencies has no honest 1:1 amount. */
const normalizeCurrencyCode = (currency?: string | null): string =>
  String(currency || 'EGP').trim().toUpperCase() || 'EGP';

export const isCrossCurrencyTransfer = (
  from: { currency?: string } | undefined | null,
  to: { currency?: string } | undefined | null
): boolean => !!from && !!to
  // Review23 round13: a whitespace currency normalized to '' and
  // read as cross-currency against EGP, blocking the transfer.
  && normalizeCurrencyCode(from.currency) !== normalizeCurrencyCode(to.currency);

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
  return Boolean(tx?.accountId) && accounts.some(a => a && String(a.id).trim() === String(tx.accountId).trim()); // R23R24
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
  const acc = (accounts || []).find(a => a && String(a.id).trim() === String(accountId || '').trim()); // R23R24
  return normalizeCurrencyCode(acc?.currency);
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
    const currency = String(entry.currency || 'EGP').trim().toUpperCase() || 'EGP';
    const v = moneyNum(entry.amount);
    byCurrency.set(currency, Math.round(((byCurrency.get(currency) || 0) + v) * 100) / 100);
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
  .filter(tx => tx && !isDeletedFinanceRecord(tx) && tx.date && (
    normToken(tx.type) === 'income' || normToken(tx.type) === 'expense' || normToken(tx.type) === 'transfer'
    || (normToken(tx.type) === 'adjustment' && tx.note === 'Recurring Contribution')
  ))
  .map(tx => ({
    // Review23 round3: a variant/zoned tx date kept its raw prefix,
    // so the return base weighted the capital from the wrong day.
    date: normalizeDateToISO(String(tx.date)),
    amount: getSignedTransactionAmount(tx, accountId),
  }))
  .filter(event => event.amount !== 0 && !!event.date);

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
  const triggerIso = normalizeDateToISO(String(args.triggerDateStr || ''));
  const freq = normToken(args.frequency); // round15: capitalised Monthly used full base
  if (!triggerIso || (freq !== 'monthly' && freq !== 'yearly')) {
    return Math.max(0, moneyNum(args.capitalBase)
      + cumulativeContributionsAsOf(args.events || [], triggerIso || '9999-12-31')
      + moneyNum(args.reinvestedReturns));
  }
  const toUtc = (iso: string) => Date.UTC(
    Number(iso.substring(0, 4)), Number(iso.substring(5, 7)) - 1, Number(iso.substring(8, 10))
  );
  const trigger = toUtc(triggerIso);
  const year = Number(triggerIso.substring(0, 4));
  const month = Number(triggerIso.substring(5, 7));
  const periodStart = freq === 'yearly'
    ? Date.UTC(year - 1, 0, 1)
    : Date.UTC(year, month - 2, 1);
  const periodDays = Math.round((trigger - periodStart) / 86400000);
  if (periodDays <= 0) return 0;
  const accrualIso = normalizeDateToISO(String(args.accrualStartStr || ''));
  const capitalFrom = accrualIso ? Math.max(periodStart, toUtc(accrualIso)) : periodStart;
  // Segments: [fromMs, balanceDeltaAtFrom]. The opening capital joins
  // at capitalFrom; events before the period are already present at
  // periodStart (but not before the account started accruing).
  const deltas = new Map<number, number>();
  const addDelta = (ms: number, amount: number) => {
    if (ms >= trigger) return;
    deltas.set(ms, (deltas.get(ms) || 0) + amount);
  };
  addDelta(capitalFrom, moneyNum(args.capitalBase) + moneyNum(args.reinvestedReturns));
  for (const event of args.events || []) {
    const iso = normalizeDateToISO(String(event?.date || ''));
    if (!iso) continue;
    addDelta(Math.max(periodStart, capitalFrom, toUtc(iso)), moneyNum(event.amount));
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
  const wasReturnEligible = !!existing && normToken(existing.type) === 'investment'
    && isActiveFlag(existing.isActive) && moneyNum(existing.annualInterestRate) > 0;
  const isReturnEligible = normToken(next.type) === 'investment'
    && isActiveFlag(next.isActive) && moneyNum(next.annualInterestRate) > 0;
  // FIX165 (team29 P2): changing the compounding frequency while
  // eligible re-minted the already-compounded part of the period at
  // the new frequency (daily through 15 Jan -> monthly minted a full
  // January on 1 Feb). A frequency change resets accrual like
  // becoming eligible: the first new-frequency period time-weights
  // from the change date. An absent frequency reads as the modal's
  // 'daily' default, so legacy records saved unchanged keep catch-up.
  const frequencyChanged = wasReturnEligible && isReturnEligible
    && (normToken(existing?.compoundingFrequency) || 'daily') !== (normToken(next.compoundingFrequency) || 'daily');
  if (isReturnEligible && (!wasReturnEligible || frequencyChanged)) {
    // Review23 round4: variant todayStr written raw into both stamps
    // (the contribution branch below already normalized).
    const todayIso = normalizeDateToISO(String(todayStr || '')) || todayStr;
    reset.lastCompoundedDate = todayIso;
    reset.investmentAccrualStartDate = todayIso;
  }
  const wasContributionEligible = !!existing && normToken(existing.type) === 'investment'
    && isActiveFlag(existing.isActive) && moneyNum(existing.recurringContributionAmount) > 0;
  const isContributionEligible = normToken(next.type) === 'investment'
    && isActiveFlag(next.isActive) && moneyNum(next.recurringContributionAmount) > 0;
  if (isContributionEligible && !wasContributionEligible) {
    // Review23 round3: a variant wanted date compared raw against
    // ISO today and could reset the schedule into the past/future.
    const wanted = normalizeDateToISO(String(next.nextContributionDate || ''));
    const todayIso = normalizeDateToISO(String(todayStr || '')) || todayStr;
    reset.nextContributionDate = wanted && wanted > todayIso ? wanted : todayIso;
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
  // Team14: Infinity (typed 1e999) passed every `< 0` check and was
  // silently sanitized to 0/undefined on save — block it by name.
  if (normToken(form.type) === 'credit' && form.creditLimit !== undefined
    && (!Number.isFinite(parseFinanceTransactionAmount(form.creditLimit)) || moneyNum(form.creditLimit) < 0)) return 'creditLimit';
  if (normToken(form.type) === 'investment' && form.annualInterestRate !== undefined
    && (!Number.isFinite(parseFinanceTransactionAmount(form.annualInterestRate)) || moneyNum(form.annualInterestRate) < 0)) return 'annualInterestRate';
  if (normToken(form.type) === 'investment' && form.initialBalance !== undefined
    && (!Number.isFinite(parseFinanceTransactionAmount(form.initialBalance)) || moneyNum(form.initialBalance) < 0)) return 'initialBalance';
  if (normToken(form.type) === 'investment' && form.recurringContributionEnabled
    && !(Number.isFinite(parseFinanceTransactionAmount(form.recurringContributionAmount)) && moneyNum(form.recurringContributionAmount) > 0)) return 'recurringContributionAmount';
  if (normToken(form.type) === 'investment' && form.recurringContributionEnabled
    && form.nextContributionDate !== undefined
    && !normalizeDateToISO(String(form.nextContributionDate || ''))) {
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
  if (!account || normToken(account.type) !== 'investment' || !account.lastCompoundedDate) return false;
  // Review23 round3: variant dates compared raw — a backdated event
  // inside a minted period slipped past the warning.
  const date = normalizeDateToISO(String(dateStr || ''));
  const last = normalizeDateToISO(String(account.lastCompoundedDate));
  return !!date && !!last && date <= last;
};

/**
 * Review 15 #3: an installment plan's status after its money terms
 * are edited. Remaining debt > 0 is never 'completed' (the debt hid
 * with no pay button); a remainder edited down to 0 completes it.
 */
export const installmentStatusForRemaining = (
  remainingAmount: number
): 'active' | 'completed' => moneyNum(remainingAmount) > 0 ? 'active' : 'completed';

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
    tx => !isDeletedFinanceRecord(tx) && (tx.accountId === accountId || tx.toAccountId === accountId)
  ); // R20-finance3

  let todayChange = 0;
  let monthChange = 0;

  for (const tx of accountTxs) {
    if (!tx.date) continue;
    
    // Review23 round3: variant/zoned tx dates never matched the ISO
    // prefixes — today's/month's change silently dropped them
    // (calculateTodaysIncome already normalized; this did not).
    const txIso = normalizeDateToISO(String(tx.date));
    const isToday = txIso === todayPrefix;
    const isThisMonth = txIso.startsWith(monthPrefix);
    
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
  // Review23 round6: same-id duplicate rows double-counted today's
  // income / account performance through this helper too.
  const seenIds = new Set<string>();
  return (transactions || []).filter(tx => {
    if (!tx || isDeletedFinanceRecord(tx)) return true;
    if (tx.id) {
      const txId = String(tx.id).trim(); // R23R24 padded sync id is same row
      if (seenIds.has(txId)) return false;
      seenIds.add(txId);
    }
    if (!tx.investmentPeriodKey) return true;
    if (seen.has(tx.investmentPeriodKey)) return false;
    seen.add(tx.investmentPeriodKey);
    return true;
  });
};

/** R20-finance2: per-collection history for a payment record. A
 * partial then top-up used to bucket the WHOLE amountPaid on the
 * first paidDate. History entries {date, amount} record each actual
 * collection; legacy records seed from their prior paid amount/date. */
export interface PaymentHistoryEntry {
  date: string;
  amount: number;
  /** Sandbox 2026-12-22: one cash receipt can land on several
   * records (FIFO debt settlement + advance credit + sub-lesson
   * remainder). Entries minted by that single collection share this
   * id so gains count ONE payment, not one per split record. */
  collectionId?: string;
}
const roundMoney2 = (v: number): number => Math.round(moneyNum(v) * 100) / 100;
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
    .filter((h: any) => h && typeof h.date === 'string' && h.date && moneyNum(h.amount) > 0)
    .map((h: any) => ({
      date: normalizeDateToISO(String(h.date)) || String(h.date).substring(0, 10),
      amount: roundMoney2(h.amount),
      ...(typeof h.collectionId === 'string' && h.collectionId.trim()
        ? { collectionId: h.collectionId.trim() } : {}),
    })) // Review23r2: zoned/DD.MM history dates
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
    const seedDate = (fallbackDate && (normalizeDateToISO(String(fallbackDate)) || String(fallbackDate).substring(0, 10))) || clean[0]?.date || '';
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
  date: string,
  collectionId?: string
): PaymentHistoryEntry[] => {
  const fallbackRaw = String((record as any)?.paidDate || (record as any)?.dueDate || (record as any)?.createdAt || date || '');
  const fallback = normalizeDateToISO(fallbackRaw) || fallbackRaw.substring(0, 10);
  // Reconcile what was collected BEFORE this delta to prevPaid first:
  // a legacy partial without paidDate seeds on due/created date, and
  // a stale over-long history (unrecorded refund) is trimmed — the
  // delta then lands on a history that sums to prevPaid + delta.
  // Review23 round6: non-finite prevPaid/delta minted Infinity
  // history entries that poisoned gains.
  prevPaid = moneyNum(prevPaid);
  delta = moneyNum(delta);
  const history = reconcilePaymentHistoryEntries((record as any)?.paymentHistory, prevPaid, fallback);
  // Team7 2026-12-21: a dateless delta vanished from history, so
  // gains under-counted the collection. Seed it on the fallback date.
  if (delta > 0) {
    const seed = (date && (normalizeDateToISO(date) || date.substring(0, 10))) || fallback;
    if (seed) history.push({
      date: seed, amount: roundMoney2(delta),
      ...(collectionId ? { collectionId } : {}),
    });
    else return reconcilePaymentHistoryEntries(history, Math.max(0, roundMoney2(prevPaid + delta)), fallback);
  }
  if (delta < 0) return reconcilePaymentHistoryEntries(history, Math.max(0, roundMoney2(prevPaid + delta)), fallback);
  return history;
};

export const calculateTodaysIncome = (transactions: FinanceTransaction[], accounts?: FinanceAccount[]) => {
  const now = new Date();
  const cairoNow = new Date(now.toLocaleString('en-US', { timeZone: 'Africa/Cairo' }));
  const todayPrefix = `${cairoNow.getFullYear()}-${String(cairoNow.getMonth() + 1).padStart(2, '0')}-${String(cairoNow.getDate()).padStart(2, '0')}`;

  let todayIncome = 0;
  // R30: duplicate transaction rows (same padded id, sync echo)
  // double-counted today's income — the balance dedupes by id,
  // this headline did not.
  const seenTxIds = new Set<string>();
  for (const tx of dedupeInvestmentPeriodTransactions(transactions)) { // R20-finance3
    if (tx && !isDeletedFinanceRecord(tx) && String(tx.id ?? '').trim()) {
      const txId = String(tx.id).trim();
      if (seenTxIds.has(txId)) continue;
      seenTxIds.add(txId);
    }
    // R20P2-9: an orphan transaction (no account, or an account that
    // no longer exists) is ghost income — it appears in no balance,
    // so it must not inflate the headline either.
    if (!tx.accountId) continue;
    if (!isKnownAccountTransaction(tx, accounts)) continue;
    // #4: with accounts known, only EGP income counts toward the EGP
    // headline — a USD account's income is not pounds.
    if (accounts && transactionCurrency(tx, accounts) !== 'EGP') continue;
    // Team14: a zoned ISO date (2026-12-20T23:30:00Z = 21 Dec Cairo)
    // must bucket on its Cairo calendar day, not its UTC prefix.
    if (!isDeletedFinanceRecord(tx) && tx.date && normalizeDateToISO(String(tx.date)) === todayPrefix) {
      if (normToken(tx.type) === 'income' || normToken(tx.type) === 'investment_return') {
        // FIX165 (team04 P3): string amounts must add, never concatenate.
        const amt = parseFinanceTransactionAmount(tx.amount);
        todayIncome += Number.isFinite(amt) ? amt : 0;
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
  // R30: padded student/lesson ids never settled the pending
  // record (debt stayed after payment); a deleted record settled.
  if (!record || isDeletedFinanceRecord(record)) return false;
  if (String(record.studentId ?? '').trim() !== String(paidCycle.studentId ?? '').trim()
    || !String(record.studentId ?? '').trim()) return false;
  const st = normToken(record.status); // round15: capitalised Pending never settled
  if (st !== 'not_yet' && st !== 'pending' && st !== 'unpaid') return false;

  const targetIds = new Set(
    (Array.isArray(paidCycle.lessonIds) ? paidCycle.lessonIds : [])
      .map(id => String(id ?? '').trim())
      .filter(id => id && !id.startsWith('virtual_'))
  );
  if (targetIds.size === 0) return false;

  const recordRealIds = [
    ...((Array.isArray(record.lessonIds) ? record.lessonIds : [])
      .map(id => String(id ?? '').trim())
      .filter(id => id && !id.startsWith('virtual_'))),
    ...(String(record.lessonId ?? '').trim()
      && !String(record.lessonId).trim().startsWith('virtual_')
      ? [String(record.lessonId).trim()] : [])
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
): number => {
  // Team7 2026-12-21: negative down-payment/paid-count/installment
  // inflated the remainder above the original amount.
  const original = Math.max(0, moneyNum(originalAmount));
  const down = Math.min(original, Math.max(0, moneyNum(downPayment)));
  const paidCount = Math.max(0, countNum(paidInstallments));
  const per = Math.max(0, moneyNum(installmentAmount));
  return Math.max(0, Math.round((original - down - paidCount * per) * 100) / 100);
};

/**
 * The remainder every installment surface must read: the stored
 * remainingAmount when recorded (clamped/rounded — a stored negative
 * or sub-cent remainder kept a settled plan 'active' and payable for
 * 0), otherwise recomputed WITH the down payment. The inline
 * fallbacks in FinanceInstallments/Dashboard/View omitted the down
 * payment, so a legacy plan with no remainingAmount billed the down
 * payment a second time. Pure.
 */
export const resolveInstallmentRemainingAmount = (
  inst: Pick<FinanceInstallment, 'remainingAmount' | 'originalAmount' | 'downPayment' | 'paidInstallments' | 'installmentAmount'>
): number => {
  if (inst && inst.remainingAmount !== undefined && inst.remainingAmount !== null
    && (typeof inst.remainingAmount === 'number' || typeof inst.remainingAmount === 'string')) {
    const stored = Math.max(0, Math.round(moneyNum(inst.remainingAmount) * 100) / 100);
    // B1 2026-12-21: a stale/synced stored remainder above the plan
    // total (original - down) billed money that never existed.
    const original = Math.max(0, moneyNum(inst.originalAmount));
    if (original > 0) {
      const cap = Math.max(0, Math.round((original - Math.min(original, Math.max(0, moneyNum(inst.downPayment)))) * 100) / 100);
      return Math.min(stored, cap);
    }
    return stored;
  }
  return recomputeInstallmentRemainingAmount(
    inst?.originalAmount, inst?.downPayment, inst?.paidInstallments, inst?.installmentAmount
  );
};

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
  // Review23 round3: the same period day in variant format
  // ("21.12.2026" vs "2026-12-21") minted two different keys, so
  // dedupe missed and the period generated twice.
): string => `${accountId}:${kind}:${normalizeDateToISO(String(dateStr || '')) || String(dateStr || '').substring(0, 10)}`;

/** Review16 #1: the already-generated tx for a period, if any. Legacy
 * records carry no key, so fall back to account+type+note+date. Pure. */
export const findInvestmentPeriodTx = (
  transactions: FinanceTransaction[],
  accountId: string,
  kind: 'contribution' | 'return',
  dateStr: string
): FinanceTransaction | undefined => {
  const key = investmentPeriodKeyFor(accountId, kind, dateStr);
  const day = normalizeDateToISO(String(dateStr || '')) || String(dateStr || '').substring(0, 10);
  return (transactions || []).find(tx => tx && !isDeletedFinanceRecord(tx) && tx.accountId === accountId && (
    tx.investmentPeriodKey === key ||
    (!tx.investmentPeriodKey && normalizeDateToISO(String(tx.date || '')) === day && (
      kind === 'return'
        ? normToken(tx.type) === 'investment_return'
        : normToken(tx.type) === 'adjustment' && tx.note === 'Recurring Contribution'
    ))
  ));
};

/** Review16 #27: newest first by transaction date (createdAt breaks
 * same-day ties). Pure — returns a copy, never mutates state. */
export const sortTransactionsByDateDesc = <T extends { date?: string; createdAt?: string }>(
  transactions: T[]
): T[] => [...(transactions || [])].sort((a, b) => {
  // Review23 round3: variant/zoned dates sorted by raw prefix — a
  // December variant row sank below November ISO rows.
  const dayOf = (t?: { date?: string }) =>
    normalizeDateToISO(String(t?.date || '')) || String(t?.date || '').substring(0, 10);
  const byDate = dayOf(b).localeCompare(dayOf(a));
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
): 'active' | 'completed' => {
  // Team7 2026-12-21: remaining debt is never 'completed' — count
  // edited to 0 (or below paid) hid a live remainder with no pay
  // button, contradicting installmentStatusForRemaining.
  if (moneyNum(remainingAmount) > 0) return 'active';
  return countNum(totalInstallments) <= countNum(paidInstallments)
    ? 'completed'
    : 'active';
};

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
  // Review23 round13: the shared guard let a self-transfer through
  // (only the modal blocked it separately).
  if (normToken(input.type) === 'transfer' && (!input.toAccountId || !live.has(input.toAccountId)
    || input.toAccountId === input.accountId)) return false;
  return true;
};

export const installmentBookAmount = (
  installmentAmount: number,
  remainingAmount: number,
  isLast: boolean
): number => {
  const rem = Math.max(0, moneyNum(remainingAmount));
  const per = Math.max(0, moneyNum(installmentAmount));
  // Team14: a legacy plan with installmentAmount 0/negative and debt
  // left booked 0 per tap while paidInstallments kept rising and the
  // remainder never moved — settle the remainder instead.
  if (per <= 0) return Math.round(rem * 100) / 100;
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

export interface StudentDueCycleShare<T = { id: string; studentId?: string; existingPaymentRecordId?: string; amountDue?: number; lessonIds?: string[] }> {
  cycle: T;
  /** Fresh-lesson share of the cycle amount (P2-18 prorate). */
  amountDue: number;
  studentId?: string;
}
export interface StudentDueStandaloneShare {
  payment: PaymentRecord;
  /** Fresh-lesson share of the record's net remainder (P2-18). */
  amountDue: number;
}

/**
 * Sandbox 2026-12-22: ONE due computation for every surface. The
 * Finance overview totalled due cycles PLUS standalone open records
 * (this function), while the student-payments page totalled and
 * listed due cycles only — the overview showed 100 EGP due and the
 * student page showed no package due for the same student. Both
 * surfaces now consume these shares: the overview sums them, the
 * student page lists the standalone records as due rows at exactly
 * their share and sums the same shares.
 */
export const computeStudentDueShares = <T extends { id: string; studentId?: string; existingPaymentRecordId?: string; amountDue?: number; lessonIds?: string[] }>(
  dueCycles: T[],
  payments: PaymentRecord[],
  // Live Team A 2026-12-22: when the roster is known (even empty —
  // cleanup deleted the last student), a due whose student is gone
  // (purged/archived/deleted) is not debt. Standalone shares never
  // checked this, so open records resurrected as 100 due / 350 total
  // after cleanup. Undefined = roster unknown, legacy behaviour.
  students?: { id?: string }[]
): { cycleShares: StudentDueCycleShare<T>[]; standaloneShares: StudentDueStandaloneShare[] } => {
  const liveStudentIds = Array.isArray(students)
    ? new Set(students.filter(st => st && !isDeletedFinanceRecord(st))
      .map(st => String(st.id || '').trim()).filter(Boolean))
    : null;
  // Review23 round8: duplicate rows (same id, sync echo) counted
  // twice in the banner when they carried no lesson ids to prorate
  // by — gains (round5), the ledger (round6) and unpaid singles
  // already dedupe by id; the banner did not. First live row wins.
  const seenBannerCycleIds = new Set<string>();
  const safeCycles = (Array.isArray(dueCycles) ? dueCycles : []).filter(cycle => {
    if (!cycle?.id) return Boolean(cycle);
    if (seenBannerCycleIds.has(cycle.id)) return false;
    seenBannerCycleIds.add(cycle.id);
    return true;
  });
  const seenBannerPaymentIds = new Set<string>();
  const safePayments = (Array.isArray(payments) ? payments : []).filter(p => {
    if (!p || isDeletedFinanceRecord(p) || !p.id) return true;
    if (seenBannerPaymentIds.has(p.id)) return false;
    seenBannerPaymentIds.add(p.id);
    return true;
  });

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
    if (!p || isDeletedFinanceRecord(p)) continue;
    if (normToken(p.status) === 'paid' || normToken(p.status) === 'exempted' || normToken(p.paymentType) === 'exemption') { // round16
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
  const cycleShares: StudentDueCycleShare<T>[] = [];
  for (const cycle of safeCycles) {
    const sid = cycle.studentId
      || (cycle.existingPaymentRecordId ? studentIdByRecordIdEarly.get(cycle.existingPaymentRecordId) : undefined)
      || studentIdByRecordIdEarly.get(cycle.id);
    if (liveStudentIds && (!sid || !liveStudentIds.has(String(sid).trim()))) continue;
    const share = proratedShare(
      sid,
      (cycle.lessonIds || []).filter(id => id && !id.startsWith('virtual_')),
      Math.max(0, moneyNum(cycle.amountDue))
    );
    cycleShares.push({ cycle, amountDue: share, studentId: sid });
  }

  // B1 2026-12-21: negative/non-finite paid or discount (corrupt or
  // synced rows) must never inflate debt above the gross amountDue.
  const bannerNet = (p: PaymentRecord): number => {
    const legacyRec = p as PaymentRecord & { amount?: number; paidAmount?: number };
    const due = Math.max(0, moneyNum(legacyRec.amountDue ?? legacyRec.amount));
    const paid = Math.max(0, moneyNum(legacyRec.amountPaid ?? legacyRec.paidAmount));
    const discount = Math.max(0, moneyNum(legacyRec.discountAmount));
    return Math.max(0, Math.round((due - paid - discount) * 100) / 100);
  };
  const standalonePendingList = safePayments.filter(p => {
    const st = normToken(p.status); // round16
    // F18 (fourth-pass 2026-12-07): the live open statuses are 'due',
    // 'overdue', 'pending' and 'not_yet' — 'not_paid' is a status nothing
    // writes. A record in one of those states that no due cycle covers
    // was invisible in the banner. ('not_paid' stays listed for legacy
    // rows.) Only records with a positive net remainder count — a 0-due
    // pending record (fee not set) owes nothing and must not inflate the
    // student count.
    if (isDeletedFinanceRecord(p) || !OPEN_BANNER_STATUSES.has(st) || coveredRecordIds.has(p.id)) return false;
    if (liveStudentIds && (!p.studentId || !liveStudentIds.has(String(p.studentId).trim()))) return false;
    if (normToken(p.paymentType) === 'advance_payment' || normToken(p.paymentType) === 'exemption') return false; // round16
    const realIds = realIdsOf(p);
    // Advance-remainder credit for a future cycle is not a debt yet.
    // Sandbox 2026-12-22: the orphan-remainder shape is advanceAmount
    // cash with NO lessons (the same shape FIFO and gains use) — a
    // remainder that later gains lessonDates labels must not flip
    // into overview debt while no due cycle lists it.
    if ((st === 'not_yet' || st === 'pending') && realIds.length === 0
      && (moneyNum((p as any).advanceAmount) > 0
        || ((p.lessonDates || []).length === 0 && moneyNum(p.amountPaid) > 0))) return false;
    const covered = p.studentId ? coveredLessonsByStudent.get(p.studentId) : undefined;
    if (realIds.length > 0 && covered && realIds.every(id => covered.has(id))) return false;
    return bannerNet(p) > 0;
  });

  // Duplicate/partially-overlapping pending records: each contributes
  // only its fresh-lesson share (P2-18); a share rounding to 0 does
  // not count the student either.
  const standaloneShares: StudentDueStandaloneShare[] = [];
  for (const p of standalonePendingList) {
    const computed = bannerNet(p);
    const share = proratedShare(p.studentId, realIdsOf(p), computed);
    if (share <= 0) continue;
    standaloneShares.push({ payment: p, amountDue: share });
  }

  return { cycleShares, standaloneShares };
};

export const calculateStudentDueBannerTotals = (
  dueCycles: { id: string; studentId?: string; existingPaymentRecordId?: string; amountDue?: number; lessonIds?: string[] }[],
  payments: PaymentRecord[],
  students?: { id?: string }[]
): { totalStudentsNeedingPayment: number; totalAmountDueFromStudents: number } => {
  const { cycleShares, standaloneShares } = computeStudentDueShares(dueCycles, payments, students);
  // Review 2026-12-14 (#28): the banner counts STUDENTS, not cycles.
  // One student with two due cycles (or a cycle plus a standalone
  // record) is one student needing payment. A cycle without a
  // studentId resolves through its backing payment record; only a
  // cycle/record with no student identity at all counts on its own.
  // Review19 #37: a cycle contributing 0 (unresolved historical
  // price, fully covered share) is a pricing problem, not a student
  // to collect from — it must not inflate the banner's student count
  // ("1 student to collect — 0 EGP").
  const studentKeys = new Set<string>();
  for (const { cycle, amountDue, studentId } of cycleShares) {
    if (amountDue <= 0) continue;
    studentKeys.add(studentId ? `student:${studentId}` : `cycle:${cycle.id}`);
  }
  for (const { payment: p } of standaloneShares) {
    studentKeys.add(p.studentId ? `student:${p.studentId}` : `payment:${p.id}`);
  }
  const total = cycleShares.reduce((sum, s) => sum + s.amountDue, 0)
    + standaloneShares.reduce((sum, s) => sum + s.amountDue, 0);
  return {
    totalStudentsNeedingPayment: studentKeys.size,
    totalAmountDueFromStudents: Math.round(total * 100) / 100,
  };
};

/**
 * Money unity 2026-12-22 (team 3/12): due-item count + total for the
 * home PaymentAlertsCard and the Finance student-payments badge.
 * Both totalled due cycles only (summarizeDueCyclesForBanner / a raw
 * cycle filter), so a standalone open record — the sandbox invoiced
 * 100, a partial or discounted remainder no due cycle covers — was
 * invisible there while the Finance overview and student page showed
 * it due. Count is due ITEMS (positive cycle shares + standalone
 * records); total is exactly the overview total, from the same
 * shares. A 0 share (unresolved price / fully covered) counts
 * neither, matching the banner's student count.
 */
export const summarizeStudentDueForBanner = (
  dueCycles: { id: string; studentId?: string; existingPaymentRecordId?: string; amountDue?: number; lessonIds?: string[] }[],
  payments: PaymentRecord[],
  students?: { id?: string }[]
): { count: number; total: number } => {
  const { cycleShares, standaloneShares } = computeStudentDueShares(dueCycles, payments, students);
  const count = cycleShares.filter(s => s.amountDue > 0).length + standaloneShares.length;
  const total = cycleShares.reduce((sum, s) => sum + s.amountDue, 0)
    + standaloneShares.reduce((sum, s) => sum + s.amountDue, 0);
  return { count, total: Math.round(total * 100) / 100 };
};

/**
 * Money unity 2026-12-22 (team 3/12): forecast input cycles built
 * from the same due shares — each due cycle at its prorated share
 * (paid coverage / overlap already removed) plus every standalone
 * open record as its own due item at its net share, bucketed by its
 * lesson dates (else its due date). The Finance forecast used to
 * raw-sum due cycles only: standalone dues never appeared as
 * expected income and overlapping cycles double-counted against the
 * overview total. needsPricingReview rides through on the cycle, so
 * the forecast still excludes unknown-price money. Pure/display.
 */
export const buildDueForecastCycles = <T extends { id: string; studentId?: string; existingPaymentRecordId?: string; amountDue?: number; lessonIds?: string[] }>(
  dueCycles: T[],
  payments: PaymentRecord[],
  students?: { id?: string; name?: string }[]
): (T | {
  id: string; studentId: string; studentName: string; groupId: string; groupName: string;
  cycleLength: number; amountDue: number; lessonDates: string[]; completedLessonDates: string[];
  lessonIds: string[]; status: 'due'; existingPaymentRecordId: string;
})[] => {
  const { cycleShares, standaloneShares } = computeStudentDueShares(dueCycles, payments, students);
  // Live Team A: live student name beats the record's stale snapshot.
  const liveNameById = new Map((students || [])
    .filter(st => st && st.id && st.name)
    .map(st => [String(st.id).trim(), st.name as string]));
  return [
    ...cycleShares.map(({ cycle, amountDue }) => ({ ...cycle, amountDue })),
    ...standaloneShares.map(({ payment: rec, amountDue }) => ({
      id: rec.id,
      studentId: rec.studentId || '',
      studentName: liveNameById.get(String(rec.studentId || '').trim()) || rec.studentName || '',
      groupId: rec.groupId || '',
      groupName: rec.groupName || '',
      cycleLength: Math.max(1, moneyNum(rec.bundleSize) || 1),
      amountDue,
      lessonDates: (rec.lessonDates && rec.lessonDates.length > 0)
        ? rec.lessonDates
        : (rec.dueDate ? [rec.dueDate] : []),
      completedLessonDates: rec.lessonDates || [],
      lessonIds: [...new Set([...(rec.lessonIds || []), ...(rec.lessonId ? [rec.lessonId] : [])]
        .filter(id => id && !id.startsWith('virtual_')))],
      status: 'due' as const,
      existingPaymentRecordId: rec.id,
    })),
  ];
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
  // Review23 round3: an Infinity total split into Infinity/NaN
  // shares; a corrupt huge count built a billion-entry array.
  const safeTotal = round2(moneyNum(amountPaid));
  const countRaw = countNum(count);
  if (!Number.isFinite(countRaw) || countRaw <= 1) {
    return [safeTotal];
  }
  const n = Math.min(10000, Math.floor(countRaw));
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
  todayStr = normalizeDateToISO(todayStr) || todayStr;
  // Review23 round5: duplicate payment rows (same id, sync overlap)
  // double-counted daily/weekly/monthly gains — every other money
  // surface dedupes by id (deduplicatePaymentsList at ingress, the
  // banner by lesson ids). First row wins, like the lesson dedupe.
  const seenPaymentIds = new Set<string>();
  const collected = (payments || []).filter(p => {
    if (p && p.id) {
      const pid = String(p.id).trim(); // R23R24 padded sync id is same row
      if (seenPaymentIds.has(pid)) return false;
      seenPaymentIds.add(pid);
    }
    return p && !isDeletedFinanceRecord(p)
    // Review21: cash collected on a due/overdue/unpaid record is a
    // partial collection mislabelled by status — it counts like
    // 'partial'. pending/not_yet stay out (future-cycle credit) —
    // EXCEPT the orphan advance-remainder shape (Review23 round7):
    // pending, advanceAmount > 0, no lessons. That record IS cash
    // already received (the sub-lesson remainder of an advance, or
    // the whole excess when no price is recorded yet); excluding it
    // made gains total less than the cash taken that day, while the
    // sibling advance record from the same payment counted. A plain
    // pending debt record (lessons attached / no advanceAmount)
    // still stays out, so no debt duplicate double-counts.
    && (normToken(p.status) === 'paid' || normToken(p.status) === 'partial' || normToken(p.status) === 'due' // round16
      || normToken(p.status) === 'overdue' || normToken(p.status) === 'unpaid'
      || normToken(p.status) === 'not_paid'
      || (normToken(p.status) === 'pending' && moneyNum((p as any).advanceAmount) > 0
        && ![...(p.lessonIds || []), ...(p.lessonId ? [p.lessonId] : [])]
          .some(id => id && !String(id).startsWith('virtual_'))))
    && normToken(p.paymentType) !== 'exemption' && normToken(p.paymentType) !== 'refund' // round16
    // Review23 round4: Infinity amountPaid made daily/weekly/monthly
    // gains Infinity (round3 guarded the banner/balance surfaces).
    && moneyNum(p.amountPaid) > 0;
  });
  const dateOf = (p: PaymentRecord): string =>
    // Review23r2: substring(0,10) before normalize dropped the zone of a
    // zoned ISO paidDate — a Cairo-evening collection bucketed a day early.
    normalizeDateToISO(String(p.paidDate || p.dueDate || '')) || '';
  // R20-finance2: bucket each collection on ITS day when history
  // exists; legacy records keep the single-paidDate behaviour.
  const entriesOf = (p: PaymentRecord): PaymentHistoryEntry[] => {
    // R20P2-2: never trust the raw history sum — reconcile to
    // amountPaid so a drifted history cannot inflate/deflate gains.
    const h = (p as any).paymentHistory;
    const normalized = (Array.isArray(h) ? h : [])
      .filter((e: any) => e && moneyNum(e.amount) > 0 && normalizeDateToISO(String(e.date || '')))
      .map((e: any) => ({
        date: normalizeDateToISO(String(e.date)) as string,
        amount: moneyNum(e.amount),
        ...(typeof e.collectionId === 'string' && e.collectionId.trim()
          ? { collectionId: e.collectionId.trim() } : {}),
      }));
    const reconciled = reconcilePaymentHistoryEntries(normalized, moneyNum(p.amountPaid), dateOf(p));
    return reconciled.length > 0 ? reconciled : [{
      date: dateOf(p), amount: moneyNum(p.amountPaid),
      ...((p as any).collectionId ? { collectionId: String((p as any).collectionId) } : {}),
    }];
  };
  // Sandbox 2026-12-22: the counter read "2 payments" after ONE
  // advance payment, because that single cash receipt is split
  // across records (advance credit + sub-lesson remainder, and any
  // FIFO-settled debt). The list behind the counter is therefore
  // grouped by COLLECTION, not by record: history entries sharing a
  // collectionId are one payment; legacy splits (advance record
  // `pay_adv_…` + remainder `pay_adv_…_rem`, minted before the stamp
  // existed) group by that id pair. Totals below still sum every
  // entry, so grouping changes the count/list only, never the money.
  // A representative row carries the collection's window amount, so
  // the period list sums to the period total.
  const windowList = (pred: (e: PaymentHistoryEntry) => boolean): PaymentRecord[] => {
    const inWindow = collected
      .map(p => ({ p, entries: entriesOf(p).filter(pred) }))
      .filter(x => x.entries.length > 0);
    const windowIds = new Set(inWindow.map(x => String(x.p.id || '').trim()).filter(Boolean));
    const legacyBaseOf = (p: PaymentRecord): string | null => {
      const id = String(p.id || '').trim();
      if (!id) return null;
      const base = id.endsWith('_rem') ? id.slice(0, -4) : id;
      // Only an advance/remainder pair groups — a lone `_rem` record
      // (its advance sibling collected in another window) stays its
      // own payment in this window.
      return windowIds.has(base) && windowIds.has(`${base}_rem`) ? base : null;
    };
    const groups = new Map<string, { record: PaymentRecord; amount: number }>();
    for (const { p, entries } of inWindow) {
      const partitions = new Map<string, number>();
      for (const e of entries) {
        const legacyBase = e.collectionId ? null : legacyBaseOf(p);
        const key = e.collectionId
          ? `collection:${e.collectionId}`
          : legacyBase
            ? `collection:${legacyBase}`
            : `record:${String(p.id || '').trim() || p.studentId || 'unknown'}`;
        partitions.set(key, (partitions.get(key) || 0) + e.amount);
      }
      for (const [key, amount] of partitions) {
        const existing = groups.get(key);
        if (!existing) {
          groups.set(key, { record: p, amount });
        } else {
          existing.amount += amount;
          // The advance record names the collection best in the list.
          if (normToken(existing.record.paymentType) !== 'advance_payment'
            && normToken(p.paymentType) === 'advance_payment') {
            existing.record = p;
          }
        }
      }
    }
    return [...groups.values()].map(({ record, amount }) => ({
      ...record,
      amountPaid: Math.round(amount * 100) / 100,
    }));
  };
  const daily = windowList(e => e.date === todayStr);
  const weekly = windowList(e => {
    const diff = calendarDayDiff(e.date, todayStr);
    return diff !== null && diff <= 0 && diff >= -6;
  });
  const monthly = windowList(e => e.date.startsWith(todayStr.substring(0, 7)));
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

