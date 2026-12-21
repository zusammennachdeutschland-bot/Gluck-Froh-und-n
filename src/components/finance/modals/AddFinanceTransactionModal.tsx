
import React, { useRef, useState, useMemo } from 'react';
import { ArrowLeftRight, X, Save, Search, ChevronRight, Tag, Clock } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { FinanceCategory, FinanceTransaction } from '../../../types';
import { formatLocalDate } from '../../../utils/timeUtils';
import { canSaveFinanceTransactionForm, parseFinanceTransactionAmount, resolveFinanceAccountId, isCrossCurrencyTransfer, isValidFinanceTransactionInput, investmentCapitalEventAffectsMintedReturns } from '../../../services/financeService';
import { inAppConfirm } from '../../../shared/inAppDialog';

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


interface Props {
  type: 'income' | 'expense' | 'transfer' | 'adjustment';
  onClose: () => void;
  /** M28 (2026-12-06): when set, the modal edits this manual transaction
   * in place instead of adding a new one. */
  editingTx?: FinanceTransaction;
}

export const AddFinanceTransactionModal: React.FC<Props> = ({ type, onClose, editingTx }) => {
  const { financeAccounts, financeCategories, financeTransactions, addFinanceTransaction, updateFinanceTransaction, _t, language } = useApp();
  

  const [amount, setAmount] = useState(editingTx && typeof editingTx.amount !== 'boolean' ? String(money21(editingTx.amount)) : '');
  const [categoryId, setCategoryId] = useState(editingTx?.categoryId || '');
  const activeAccounts = useMemo(() => financeAccounts.filter(a => !isGone21(a) && (isActive21(a.isActive) || a.id === editingTx?.accountId || a.id === editingTx?.toAccountId)), [financeAccounts]); // #2: inactive accounts take no new operations
  // N33 (third-pass 2026-12-07): default to the DEFAULT cash account via
  // resolveFinanceAccountId (M22 semantics) — never the first account in
  // the list, which may be a bank or investment account.
  const [accountId, setAccountId] = useState(() => editingTx?.accountId || resolveFinanceAccountId(undefined, activeAccounts));
  const [toAccountId, setToAccountId] = useState(editingTx?.toAccountId || '');
  const [date, setDate] = useState(() => editingTx?.date || formatLocalDate());
  const [note, setNote] = useState(editingTx?.note || '');

  // Auto-set account if empty but accounts exist
  React.useEffect(() => {
    if (!accountId && activeAccounts.length > 0) {
      setAccountId(resolveFinanceAccountId(undefined, activeAccounts));
    }
  }, [accountId, activeAccounts]);

  // Category Picker State
  const [isSelectingCategory, setIsSelectingCategory] = useState(false);
  const [categorySearch, setCategorySearch] = useState('');
  const [selectedParentId, setSelectedParentId] = useState<string | null>(null);

  const title = editingTx
    ? _t('تعديل العملية', 'Edit Transaction', 'Transaktion bearbeiten')
    : type === 'income' 
    ? _t('إضافة دخل', 'Add Income', 'Einnahmen hinzufügen')
    : type === 'expense' 
    ? _t('إضافة مصروف', 'Add Expense', 'Ausgaben hinzufügen')
    : _t('تحويل بين الحسابات', 'Transfer', 'Überweisen');

  // Build category tree
  const relevantCategories = useMemo(() => 
    financeCategories.filter(c => normTok21(c.type) === normTok21(type) && !isGone21(c) && isActive21(c.isActive)),
  [financeCategories, type]);

  // Team14: an orphan subcategory (parent deleted/deactivated)
  // surfaces as a top-level row — it was invisible in the picker
  // except via search, unlike the category manager.
  const parents = useMemo(() => relevantCategories.filter(
    c => !c.parentId || !relevantCategories.some(p => p.id === c.parentId)
  ), [relevantCategories]);
  const getSubcategories = (parentId: string) => relevantCategories.filter(c => c.parentId === parentId);

  // Recent categories for quick selection
  const recentCategories = useMemo(() => {
    const recentTx = financeTransactions
      .filter(tx => !isGone21(tx) && normTok21(tx.type) === normTok21(type) && tx.categoryId)
      .sort((a, b) => b.updatedAt - a.updatedAt);
    
    const uniqueIds = Array.from(new Set(recentTx.map(tx => tx.categoryId)));
    return uniqueIds.slice(0, 5).map(id => relevantCategories.find(c => c.id === id)).filter(Boolean) as FinanceCategory[];
  }, [financeTransactions, type, relevantCategories]);

  // Search Results
  const searchResults = useMemo(() => {
    if (!categorySearch.trim()) return [];
    const term = categorySearch.toLowerCase();
    return relevantCategories.filter(c => c.name.toLowerCase().includes(term) || (c.icon && c.icon.includes(term)));
  }, [categorySearch, relevantCategories]);

  const [saveError, setSaveError] = useState<string | null>(null);
  const savingRef = useRef(false);

  const handleSave = async () => {
    if (savingRef.current) return;
    // Review17 #18: an adjustment is signed and category-less — the
    // old positive-amount + category demands made it unsavable.
    // Team14: editing a tx whose category was deleted/deactivated/
    // retyped showed 'Select Category' yet saved the stale id.
    const categoryUsable = type === 'transfer' || type === 'adjustment'
      || relevantCategories.some(c => c.id === categoryId)
      || (editingTx && categoryId === editingTx.categoryId
        && financeCategories.some(c => c.id === categoryId && !isGone21(c) && normTok21(c.type) === normTok21(type)));
    if (!categoryUsable) {
      setSaveError(_t('اختر تصنيفاً صالحاً قبل الحفظ', 'Choose a valid category before saving', 'Bitte eine gültige Kategorie wählen'));
      return;
    }
    if (!canSaveFinanceTransactionForm({
      type, amount, categoryId, accountId, toAccountId,
      crossCurrency: type === 'transfer' && isCrossCurrencyTransfer(
        activeAccounts.find(a => a.id === accountId),
        activeAccounts.find(a => a.id === toAccountId)
      ),
    })) return;
    // Review16 #26: deleted account / empty or invalid date must not
    // save — the tx would vanish from balances or sort nowhere.
    if (!isValidFinanceTransactionInput({ type, accountId, toAccountId, date }, activeAccounts.map(a => a.id))) {
      setSaveError(_t('اختر حساباً موجوداً وتاريخاً صحيحاً قبل الحفظ', 'Choose an existing account and a valid date before saving', 'Bitte ein vorhandenes Konto und ein gültiges Datum wählen'));
      return;
    }
    setSaveError(null);
    // Review20 money I3: a manual capital event dated inside an
    // already-compounded period does not correct the minted returns
    // — warn before saving instead of silently desyncing them.
    const affectedInvestment = [accountId, toAccountId, editingTx?.accountId, editingTx?.toAccountId]
      .map(id => financeAccounts.find(a => a.id === id))
      .find(acc => investmentCapitalEventAffectsMintedReturns(acc, date)
        || (editingTx && investmentCapitalEventAffectsMintedReturns(acc, editingTx.date)));
    if (affectedInvestment && type !== 'adjustment') {
      const proceed = await inAppConfirm(_t(
        `تنبيه: تاريخ هذه العملية داخل فترة حُسبت عوائدها بالفعل في حساب الاستثمار «${affectedInvestment.name}». العوائد المسجلة لن تُصحَّح تلقائياً. متابعة الحفظ؟`,
        `Warning: this date falls inside a period whose returns are already minted on investment account "${affectedInvestment.name}". Minted returns will not be corrected automatically. Save anyway?`,
        `Warnung: Dieses Datum liegt in einem Zeitraum, dessen Renditen auf "${affectedInvestment.name}" bereits gebucht sind. Trotzdem speichern?`));
      if (!proceed) return;
    }
    if (type === 'transfer' && (!accountId || !toAccountId)) return;
    // N33 (third-pass 2026-12-07): refuse a self-transfer — picking "to"
    // first and then changing "from" to the same account used to save a
    // net-zero transfer that performance reporting counted as +amount.
    if (type === 'transfer' && accountId === toAccountId) return;
    // #4: no FX rate exists — a cross-currency transfer must not book
    // 100 USD as 100 EGP. Block it; record each side in its own
    // currency instead.
    if (type === 'transfer' && isCrossCurrencyTransfer(
      activeAccounts.find(a => a.id === accountId),
      activeAccounts.find(a => a.id === toAccountId)
    )) return;

    savingRef.current = true;
    // M28 (2026-12-06): editing a manual transaction updates it in place
    // (amount/category/account/date/note) instead of adding a duplicate.
    if (editingTx) {
      updateFinanceTransaction(editingTx.id, {
        amount: parseFinanceTransactionAmount(amount),
        categoryId: type !== 'transfer' && type !== 'adjustment' ? categoryId : (editingTx.categoryId || ''),
        accountId,
        toAccountId: type === 'transfer' ? toAccountId : undefined,
        date,
        note
      });
      onClose();
      return;
    }

    addFinanceTransaction({
      amount: parseFinanceTransactionAmount(amount),
      type,
      categoryId: type !== 'transfer' ? categoryId : '',
      accountId,
      toAccountId: type === 'transfer' ? toAccountId : undefined,
      date,
      note
    });

    onClose();
  };

  const getFullCategoryName = (catId: string) => {
    const cat = relevantCategories.find(c => c.id === catId);
    if (!cat) return _t('اختر التصنيف...', 'Select Category...', 'Kategorie wählen...');
    if (cat.parentId) {
      const parent = relevantCategories.find(c => c.id === cat.parentId);
      return parent ? `${parent.icon || ''} ${parent.name} -> ${cat.name}` : `${cat.icon || ''} ${cat.name}`;
    }
    return `${cat.icon || ''} ${cat.name}`;
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-2 sm:p-4">
      <div className="bg-surface rounded-2xl w-full max-w-md overflow-hidden shadow-2xl flex flex-col max-h-[90vh]">
        {isSelectingCategory ? (
          <div className="flex flex-col h-full">
            <div className="flex items-center justify-between px-3.5 py-2.5 sm:p-4 border-b border-surface-border shrink-0">
              <h3 className="text-xs sm:text-base font-bold flex items-center gap-2 truncate">
                {selectedParentId && !categorySearch ? (
                  <button onClick={() => setSelectedParentId(null)} className="p-1 hover:bg-surface-hover rounded-lg shrink-0">
                    <ArrowLeftRight className={`w-4 h-4 sm:w-5 sm:h-5 ${language === 'ar' ? 'rotate-180' : ''}`} />
                  </button>
                ) : (
                  <Tag className="w-4 h-4 sm:w-5 sm:h-5 text-primary shrink-0" />
                )}
                <span className="truncate">{_t('اختر التصنيف', 'Select Category', 'Kategorie wählen')}</span>
              </h3>
              <button onClick={() => { setIsSelectingCategory(false); setSelectedParentId(null); setCategorySearch(''); }} className="w-11 h-11 shrink-0 flex items-center justify-center hover:bg-surface-hover rounded-lg text-text-muted">
                <X className="w-4 h-4 sm:w-5 sm:h-5" />
              </button>
            </div>
            
            <div className="p-3 border-b border-surface-border">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" />
                <input 
                  type="text" 
                  value={categorySearch}
                  onChange={e => setCategorySearch(e.target.value)}
                  placeholder={_t('بحث...', 'Search...', 'Suchen...')}
                  className="w-full pl-9 pr-4 py-2 bg-surface-hover rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {categorySearch.trim() ? (
                searchResults.length > 0 ? (
                  searchResults.map(cat => {
                    const parent = cat.parentId ? relevantCategories.find(c => c.id === cat.parentId) : null;
                    return (
                      <button 
                        key={cat.id} 
                        onClick={() => { setCategoryId(cat.id); setIsSelectingCategory(false); setCategorySearch(''); setSelectedParentId(null); }}
                        className="w-full flex items-center gap-3 p-3 text-start hover:bg-surface-hover rounded-xl"
                      >
                        <span className="text-2xl">{cat.icon || (parent?.icon) || '🏷️'}</span>
                        <div className="flex flex-col">
                          <span className="text-sm font-bold">{cat.name}</span>
                          {parent && <span className="text-xs text-text-muted">{parent.name}</span>}
                        </div>
                      </button>
                    )
                  })
                ) : (
                  <p className="text-center text-xs text-text-muted py-8">{_t('لا توجد نتائج', 'No results', 'Keine Ergebnisse')}</p>
                )
              ) : selectedParentId ? (
                <>
                  <div className="p-2 mb-1">
                    <span className="text-xs font-bold text-text-muted uppercase tracking-wider">
                      {relevantCategories.find(c => c.id === selectedParentId)?.name}
                    </span>
                  </div>
                  {getSubcategories(selectedParentId).map(cat => (
                    <button 
                      key={cat.id} 
                      onClick={() => { setCategoryId(cat.id); setIsSelectingCategory(false); setSelectedParentId(null); }}
                      className="w-full flex items-center gap-3 p-3 text-start hover:bg-surface-hover rounded-xl"
                    >
                      <span className="text-xl">{cat.icon || '🏷️'}</span>
                      <span className="text-sm font-bold">{cat.name}</span>
                    </button>
                  ))}
                  {getSubcategories(selectedParentId).length === 0 && (
                     <button 
                      onClick={() => { setCategoryId(selectedParentId); setIsSelectingCategory(false); setSelectedParentId(null); }}
                      className="w-full flex items-center gap-3 p-3 text-start hover:bg-surface-hover rounded-xl"
                    >
                      <span className="text-xl">{relevantCategories.find(c => c.id === selectedParentId)?.icon || '🏷️'}</span>
                      <span className="text-sm font-bold">{_t('استخدام هذا التصنيف الأساسي', 'Use this main category', 'Hauptkategorie verwenden')}</span>
                    </button>
                  )}
                </>
              ) : (
                <>
                  {recentCategories.length > 0 && (
                    <div className="mb-4">
                      <div className="p-2 flex items-center gap-2">
                        <Clock className="w-4 h-4 text-text-muted" />
                        <span className="text-xs font-bold text-text-muted">{_t('الأكثر استخداماً', 'Recent', 'Kürzlich')}</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 px-2">
                        {recentCategories.map(cat => {
                           const parent = cat.parentId ? relevantCategories.find(c => c.id === cat.parentId) : null;
                           return (
                            <button 
                              key={`recent_${cat.id}`}
                              onClick={() => { setCategoryId(cat.id); setIsSelectingCategory(false); }}
                              className="flex items-center gap-2 p-2 bg-surface border border-surface-border hover:border-primary rounded-xl text-start"
                            >
                              <span className="text-lg">{cat.icon || parent?.icon || '🏷️'}</span>
                              <span className="text-xs font-medium truncate">{cat.name}</span>
                            </button>
                           )
                        })}
                      </div>
                    </div>
                  )}

                  <div className="p-2">
                    <span className="text-xs font-bold text-text-muted">{_t('جميع التصنيفات', 'All Categories', 'Alle Kategorien')}</span>
                  </div>
                  {parents.map(parent => (
                    <button 
                      key={parent.id} 
                      onClick={() => {
                        const subs = getSubcategories(parent.id);
                        if (subs.length > 0) {
                          setSelectedParentId(parent.id);
                        } else {
                          setCategoryId(parent.id); 
                          setIsSelectingCategory(false);
                        }
                      }}
                      className="w-full flex items-center justify-between p-3 hover:bg-surface-hover rounded-xl"
                    >
                      <div className="flex items-center gap-3 text-start">
                        <span className="text-2xl">{parent.icon || '📁'}</span>
                        <span className="text-sm font-bold">{parent.name}</span>
                      </div>
                      {getSubcategories(parent.id).length > 0 && (
                        <ChevronRight className={`w-4 h-4 text-text-muted ${language === 'ar' ? 'rotate-180' : ''}`} />
                      )}
                    </button>
                  ))}
                </>
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between px-3.5 py-2.5 sm:p-4 border-b border-surface-border shrink-0">
              <h3 className="text-xs sm:text-base font-bold flex items-center gap-2 truncate">
                <ArrowLeftRight className={`w-4 h-4 sm:w-5 sm:h-5 shrink-0 ${type === 'income' ? 'text-emerald-500' : type === 'expense' ? 'text-red-500' : 'text-blue-500'}`} />
                <span className="truncate">{title}</span>
              </h3>
              <button aria-label={_t('إغلاق', 'Close', 'Schließen')} onClick={onClose} className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center w-11 h-11 shrink-0 flex items-center justify-center hover:bg-surface-hover rounded-lg text-text-muted">
                <X className="w-4 h-4 sm:w-5 sm:h-5" />
              </button>
            </div>
            
            <div className="p-3.5 sm:p-4 space-y-3.5 sm:space-y-4 overflow-y-auto">
              <div>
                <label htmlFor="fld-addfinancetransactionmodal-1" className="block text-xs font-bold text-text-muted mb-1.5">{_t('المبلغ', 'Amount', 'Betrag')}</label>
                <input id="fld-addfinancetransactionmodal-1"
                  type="text" inputMode="decimal"
                  value={amount} 
                  onChange={e => setAmount(e.target.value)} 
                  placeholder="0.00"
                  className="w-full min-w-0 min-h-11 px-3 py-2 bg-surface-hover border border-surface-border rounded-xl text-lg font-bold focus:ring-1 focus:ring-primary outline-none"
                  autoFocus
                />
              </div>

              {type !== 'transfer' && type !== 'adjustment' && (
                <div>
                  <label className="block text-xs font-bold text-text-muted mb-1.5">{_t('التصنيف', 'Category', 'Kategorie')}</label>
                  <button 
                    onClick={() => setIsSelectingCategory(true)}
                    className="w-full flex items-center justify-between px-3 py-3 bg-surface-hover border border-surface-border rounded-xl focus:ring-1 focus:ring-primary outline-none"
                  >
                    <span className="text-sm font-medium">{getFullCategoryName(categoryId)}</span>
                    <ChevronRight className={`w-4 h-4 text-text-muted ${language === 'ar' ? 'rotate-180' : ''}`} />
                  </button>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="fld-addfinancetransactionmodal-2" className="block text-xs font-bold text-text-muted mb-1.5">{type === 'transfer' ? _t('من حساب', 'From Account', 'Von Konto') : _t('الحساب', 'Account', 'Konto')}</label>
                  <select id="fld-addfinancetransactionmodal-2" 
                    value={accountId} 
                    onChange={e => setAccountId(e.target.value)}
                    className="w-full min-w-0 min-h-11 px-3 py-2 bg-surface-hover border border-surface-border rounded-xl text-sm focus:ring-1 focus:ring-primary outline-none"
                  >
                    <option value="" disabled>{_t('اختر...', 'Select...', 'Wählen...')}</option>
                    {activeAccounts.map(a => (
                      <option key={a.id} value={a.id}>{a.name}</option>
                    ))}
                  </select>
                </div>
                
                {type === 'transfer' ? (
                  <div>
                    <label htmlFor="fld-addfinancetransactionmodal-3" className="block text-xs font-bold text-text-muted mb-1.5">{_t('إلى حساب', 'To Account', 'Nach Konto')}</label>
                    <select id="fld-addfinancetransactionmodal-3" 
                      value={toAccountId} 
                      onChange={e => setToAccountId(e.target.value)}
                      className="w-full min-w-0 min-h-11 px-3 py-2 bg-surface-hover border border-surface-border rounded-xl text-sm focus:ring-1 focus:ring-primary outline-none"
                    >
                      <option value="">{_t('اختر...', 'Select...', 'Wählen...')}</option>
                      {activeAccounts.filter(a => a.id !== accountId).map(a => (
                        <option key={a.id} value={a.id}>{a.name}</option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div>
                    <label htmlFor="fld-addfinancetransactionmodal-4" className="block text-xs font-bold text-text-muted mb-1.5">{_t('التاريخ', 'Date', 'Datum')}</label>
                    <input id="fld-addfinancetransactionmodal-4" 
                      type="date" 
                      value={date} 
                      onChange={e => setDate(e.target.value)}
                      className="w-full min-w-0 min-h-11 px-3 py-2 bg-surface-hover border border-surface-border rounded-xl text-sm focus:ring-1 focus:ring-primary outline-none"
                    />
                  </div>
                )}
              </div>

              {type === 'transfer' && (
                <div>
                  <label htmlFor="fld-addfinancetransactionmodal-5" className="block text-xs font-bold text-text-muted mb-1.5">{_t('التاريخ', 'Date', 'Datum')}</label>
                  <input id="fld-addfinancetransactionmodal-5" 
                    type="date" 
                    value={date} 
                    onChange={e => setDate(e.target.value)}
                    className="w-full min-w-0 min-h-11 px-3 py-2 bg-surface-hover border border-surface-border rounded-xl text-sm focus:ring-1 focus:ring-primary outline-none"
                  />
                </div>
              )}

              <div>
                <label htmlFor="fld-addfinancetransactionmodal-6" className="block text-xs font-bold text-text-muted mb-1.5">{_t('ملاحظات (اختياري)', 'Notes (Optional)', 'Notizen (Optional)')}</label>
                <input id="fld-addfinancetransactionmodal-6" 
                  type="text" 
                  value={note} 
                  onChange={e => setNote(e.target.value)} 
                  placeholder={_t('أي تفاصيل إضافية...', 'Any additional details...', 'Weitere Details...')}
                  className="w-full min-w-0 min-h-11 px-3 py-2 bg-surface-hover border border-surface-border rounded-xl text-sm focus:ring-1 focus:ring-primary outline-none"
                />
              </div>

              {type === 'transfer' && isCrossCurrencyTransfer(
                activeAccounts.find(a => a.id === accountId),
                activeAccounts.find(a => a.id === toAccountId)
              ) && (
                <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-lg px-2.5 py-2">
                  {_t('لا يمكن التحويل بين عملتين مختلفتين — سجّل كل جهة بعملتها (مصروف من الأول ودخل للثاني بالمبلغ الفعلي).', 'Transfers between different currencies are not supported — record each side in its own currency.', 'Überweisungen zwischen verschiedenen Währungen sind nicht möglich – erfassen Sie jede Seite in ihrer Währung.')}
                </p>
              )}
              {saveError && (
                <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-lg px-2.5 py-2">{saveError}</p>
              )}
              <button
                onClick={handleSave}
                disabled={!canSaveFinanceTransactionForm({ type, amount, categoryId, accountId, toAccountId, crossCurrency: type === 'transfer' && isCrossCurrencyTransfer(activeAccounts.find(a => a.id === accountId), activeAccounts.find(a => a.id === toAccountId)) })}
                className="w-full flex items-center justify-center gap-2 py-3 bg-primary hover:bg-primary-hover text-white rounded-xl font-bold disabled:opacity-50 mt-2 transition-colors cursor-pointer shadow-2xs"
              >
                <Save className="w-5 h-5" />
                {_t('حفظ', 'Save', 'Speichern')}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
