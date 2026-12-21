import React, { useState } from 'react';
import { fmtDate } from '../../utils/timeUtils';
import { useApp } from '../../context/AppContext';
import { Plus, ArrowDownLeft, ArrowUpRight, ArrowLeftRight, Landmark, Search, Filter, Pencil, Trash2 } from 'lucide-react';
import { AddFinanceTransactionModal } from './modals/AddFinanceTransactionModal';
import { FinanceTransaction } from '../../types';
import { inAppConfirm } from '../../shared/inAppDialog';
import { transactionCurrency, resolveTransactionDisplayAmount, investmentCapitalEventAffectsMintedReturns, sortTransactionsByDateDesc } from '../../services/financeService';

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


// N30 (third-pass 2026-12-07): system transactions carry a real marker
// field (relatedInstallmentId / relatedRecurringId) instead of being
// recognised by note text — installment and recurring-bill transactions
// used to pass the manual test and could be edited/deleted out from under
// their schedules. The 'Recurring Contribution' note check stays for
// legacy investment-contribution txs, which have no marker field.
export const isManualFinanceTransaction = (tx: FinanceTransaction): boolean =>
  !tx.relatedPaymentId && !tx.relatedInstallmentId && !tx.relatedRecurringId && !tx.investmentPeriodKey && normTok21(tx.type) !== 'investment_return' && String(tx.note || '').trim() !== 'Recurring Contribution';

export const FinanceTransactions: React.FC = () => {
  const { _t, financeTransactions, financeAccounts, financeCategories, deleteFinanceTransaction } = useApp();
  const [modalType, setModalType] = useState<'income' | 'expense' | 'transfer' | null>(null);
  const [editingTx, setEditingTx] = useState<FinanceTransaction | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState<string>('all');
  const [filterAccountId, setFilterAccountId] = useState<string>('all');

  // M28 (2026-12-06): only MANUAL transactions can be edited/deleted
  // here. System-linked ones must not be touched — a payment-linked tx is
  // recreated by the startup reconciliation for paid payments, investment
  // auto txs would desync totals, and recurring contributions are owned
  // by the recurring schedule. (The predicate lives at module level as
  // isManualFinanceTransaction; see below.)
  const isManualTx = isManualFinanceTransaction;

  const getAccountName = (id: string) => {
    return financeAccounts.find(a => a.id === id)?.name || _t('حساب محذوف', 'Deleted Account', 'Gelöschtes Konto');
  };

  // Team14: shared date sort (legacy rows without createdAt crashed
  // the inline comparator) and search covers category, destination
  // account and amount, not only note/source account.
  const filteredTxs = sortTransactionsByDateDesc(financeTransactions
    .filter(tx => !isGone21(tx))
    .filter(tx => {
      if (filterType !== 'all' && normTok21(tx.type) !== normTok21(filterType)) return false;
      if (filterAccountId !== 'all' && tx.accountId !== filterAccountId && tx.toAccountId !== filterAccountId) return false;
      if (searchTerm.trim()) {
        const query = searchTerm.trim().toLowerCase();
        const categoryName = financeCategories.find(c => c.id === tx.categoryId)?.name || '';
        return (tx.note || '').toLowerCase().includes(query)
          || getAccountName(tx.accountId).toLowerCase().includes(query)
          || (tx.toAccountId ? getAccountName(tx.toAccountId).toLowerCase().includes(query) : false)
          || categoryName.toLowerCase().includes(query)
          || String(Math.abs(money21(tx.amount))).includes(query);
      }
      return true;
    }));

  return (
    <div className="space-y-3 pb-8 animate-in fade-in">
      
      {/* Quick Action Buttons */}
      <div className="grid grid-cols-3 gap-2">
        <button 
          onClick={() => setModalType('income')} 
          className="bg-surface hover:bg-surface-hover text-emerald-600 dark:text-emerald-400 min-h-11 py-2 px-2.5 rounded-xl flex items-center justify-center gap-1.5 transition-all border border-surface-border font-bold text-xs shadow-2xs active:scale-95 cursor-pointer"
        >
          <ArrowDownLeft className="w-3.5 h-3.5" />
          <span>{_t('تسجيل دخل', 'Income', 'Einkommen')}</span>
        </button>
        <button 
          onClick={() => setModalType('expense')} 
          className="bg-surface hover:bg-surface-hover text-rose-600 dark:text-rose-400 min-h-11 py-2 px-2.5 rounded-xl flex items-center justify-center gap-1.5 transition-all border border-surface-border font-bold text-xs shadow-2xs active:scale-95 cursor-pointer"
        >
          <ArrowUpRight className="w-3.5 h-3.5" />
          <span>{_t('تسجيل مصروف', 'Expense', 'Ausgabe')}</span>
        </button>
        <button 
          onClick={() => setModalType('transfer')} 
          className="bg-surface hover:bg-surface-hover text-blue-600 dark:text-blue-400 min-h-11 py-2 px-2.5 rounded-xl flex items-center justify-center gap-1.5 transition-all border border-surface-border font-bold text-xs shadow-2xs active:scale-95 cursor-pointer"
        >
          <ArrowLeftRight className="w-3.5 h-3.5" />
          <span>{_t('تحويل حسابات', 'Transfer', 'Überweisung')}</span>
        </button>
      </div>

      {/* Filters Bar */}
      <div className="bg-surface border border-surface-border rounded-xl p-2 sm:p-2.5 flex flex-wrap gap-2 items-center justify-between shadow-2xs">
        <div className="flex items-center gap-2 flex-1 min-w-[180px]">
          <Search className="w-3.5 h-3.5 text-text-muted shrink-0" />
          <input
            type="text"
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            placeholder={_t('بحث في المعاملات...', 'Search transactions...', 'Transaktionen suchen...')}
            className="w-full min-h-11 bg-transparent text-xs font-semibold text-text-main placeholder:text-text-muted outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:rounded-md"
          />
        </div>
        <div className="flex items-center gap-1.5">
          <select
            value={filterType}
            onChange={e => setFilterType(e.target.value)}
            className="h-11 px-2 bg-surface-hover border border-surface-border rounded-lg text-xs font-bold text-text-main outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer min-w-0"
          >
            <option value="all">{_t('كل الأنواع', 'All Types', 'Alle Typen')}</option>
            <option value="income">{_t('دخل', 'Income', 'Einkommen')}</option>
            <option value="expense">{_t('مصروف', 'Expense', 'Ausgabe')}</option>
            <option value="transfer">{_t('تحويل', 'Transfer', 'Überweisung')}</option>
            <option value="adjustment">{_t('تسوية', 'Adjustment', 'Anpassung')}</option>
            <option value="investment_return">{_t('عائد استثمار', 'Investment Return', 'Rendite')}</option>
          </select>
          <select
            value={filterAccountId}
            onChange={e => setFilterAccountId(e.target.value)}
            className="h-11 px-2 bg-surface-hover border border-surface-border rounded-lg text-xs font-bold text-text-main outline-none focus-visible:ring-2 focus-visible:ring-primary max-w-[130px] cursor-pointer min-w-0"
          >
            <option value="all">{_t('كل الحسابات', 'All Accounts', 'Alle Konten')}</option>
            {financeAccounts.filter(a => !isGone21(a)).map(acc => (
              <option key={acc.id} value={acc.id}>{acc.name}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Transactions List */}
      <div className="bg-surface border border-surface-border rounded-xl overflow-hidden shadow-2xs">
        <div className="p-2.5 sm:p-3 border-b border-surface-border flex items-center justify-between">
          <h3 className="font-black text-xs uppercase tracking-wider text-text-main">{_t('سجل المعاملات والتحويلات', 'Transaction History', 'Transaktionsverlauf')}</h3>
          <span className="text-[11px] font-medium text-text-muted">{filteredTxs.length} {_t('عملية', 'records', 'Einträge')}</span>
        </div>
        
        {filteredTxs.length > 0 ? (
          <div className="divide-y divide-surface-border">
            {filteredTxs.map(tx => {
              // Review17 #21: an adjustment keeps its own sign/color.
              const displayAmount = resolveTransactionDisplayAmount(tx);
              const isPositive = normTok21(tx.type) !== 'transfer' && displayAmount > 0;
              const isNegative = normTok21(tx.type) !== 'transfer' && displayAmount < 0;
              return (
              <div key={tx.id} className="p-2.5 sm:p-3 flex items-center justify-between hover:bg-surface-hover/30 transition-colors">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                    isPositive ? 'bg-emerald-500/10 text-emerald-500' :
                    isNegative ? 'bg-rose-500/10 text-rose-500' : 'bg-blue-500/10 text-blue-500'
                  }`}>
                    {isPositive ? <ArrowDownLeft className="w-3.5 h-3.5" /> :
                     isNegative ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowLeftRight className="w-3.5 h-3.5" />}
                  </div>
                  <div className="min-w-0">
                    <h4 className="font-bold text-text-main text-xs truncate">
                      {tx.note || (
                        normTok21(tx.type) === 'income' ? _t('إيداع / دخل', 'Income', 'Einkommen') :
                        normTok21(tx.type) === 'expense' ? _t('سحب / مصروف', 'Expense', 'Ausgabe') :
                        _t('تحويل حسابات', 'Transfer', 'Überweisung')
                      )}
                    </h4>
                    <p className="text-[10px] text-text-muted mt-0.5">
                      {normTok21(tx.type) === 'transfer' 
                        ? `${getAccountName(tx.accountId)} ➔ ${getAccountName(tx.toAccountId!)}`
                        : getAccountName(tx.accountId)}
                      {' • '}
                      {fmtDate(tx.date)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <div className={`font-black text-xs sm:text-sm font-sans whitespace-nowrap ${
                    isPositive ? 'text-emerald-500' :
                    isNegative ? 'text-rose-500' : 'text-blue-500'
                }`}>
                  {isPositive ? '+' : ''}
                  {displayAmount.toLocaleString('en-US')} {transactionCurrency(tx, financeAccounts)}
                  </div>
                  {/* M28 (2026-12-06): icon-only edit/delete for MANUAL
                      transactions — system-linked ones have no actions. */}
                  {isManualTx(tx) && (
                    <>
                      <button
                        onClick={() => setEditingTx(tx)}
                        className="w-11 h-11 shrink-0 flex items-center justify-center text-text-muted hover:text-primary rounded-lg transition"
                        title={_t('تعديل', 'Edit', 'Bearbeiten')}
                        aria-label={_t('تعديل العملية', 'Edit transaction', 'Transaktion bearbeiten')}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={async () => {
                          // Review20 money I3: deleting an old capital
                          // event does not correct minted returns.
                          const affected = [tx.accountId, tx.toAccountId]
                            .map(id => financeAccounts.find(a => a.id === id))
                            .find(acc => investmentCapitalEventAffectsMintedReturns(acc, tx.date));
                          const message = affected
                            ? _t(`تنبيه: هذه العملية داخل فترة حُسبت عوائدها بالفعل في «${affected.name}» — حذفها لن يصحح العوائد المسجلة. حذف نهائياً؟`, `Warning: this transaction is inside a period whose returns are already minted on "${affected.name}" — deleting it will not correct those returns. Delete permanently?`, `Warnung: bereits gebuchte Renditen auf "${affected.name}" werden nicht korrigiert. Endgültig löschen?`)
                            : _t('حذف هذه العملية نهائياً؟', 'Delete this transaction permanently?', 'Diese Transaktion endgültig löschen?');
                          if (await inAppConfirm(message)) {
                            deleteFinanceTransaction(tx.id);
                          }
                        }}
                        className="w-11 h-11 shrink-0 flex items-center justify-center text-text-muted hover:text-rose-500 rounded-lg transition"
                        title={_t('حذف', 'Delete', 'Löschen')}
                        aria-label={_t('حذف العملية', 'Delete transaction', 'Transaktion löschen')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
              );
            })}
          </div>
        ) : (
          <div className="p-8 text-center">
            <Landmark className="w-8 h-8 text-text-muted mx-auto mb-2 opacity-40" />
            <p className="text-text-muted text-xs font-bold">
              {_t('لا توجد عمليات مسجلة تطابق البحث.', 'No transactions found.', 'Keine Transaktionen.')}
            </p>
          </div>
        )}
      </div>

      {modalType && (
        <AddFinanceTransactionModal 
          onClose={() => setModalType(null)} 
          type={modalType} 
        />
      )}

      {editingTx && (
        <AddFinanceTransactionModal
          onClose={() => setEditingTx(null)}
          type={(normTok21(editingTx.type) || 'expense') as 'income' | 'expense' | 'transfer' | 'adjustment'}
          editingTx={editingTx}
        />
      )}
    </div>
  );
};
