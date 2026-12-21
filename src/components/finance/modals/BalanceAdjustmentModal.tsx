import React, { useRef, useState } from 'react';
import { useApp } from '../../../context/AppContext';
import { X, Save, Edit2 } from 'lucide-react';
import { FinanceAccount } from '../../../types';
import { computeAccountBalance, investmentCapitalBase } from '../../../services/financeService';
import { formatLocalDate } from '../../../utils/timeUtils';
import { v4 as uuidv4 } from 'uuid';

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


interface BalanceAdjustmentModalProps {
  onClose: () => void;
  account: FinanceAccount;
}

export const BalanceAdjustmentModal: React.FC<BalanceAdjustmentModalProps> = ({ onClose, account }) => {
  const { _t, addFinanceTransaction, updateFinanceAccount, financeTransactions } = useApp();
  const currentDerivedBalance = computeAccountBalance(account, financeTransactions);
  
  const [newBalance, setNewBalance] = useState(currentDerivedBalance.toString());

  const savingRef = useRef(false);
  const handleSave = () => {
    // Team14: a double tap booked the adjustment twice; Infinity
    // (1e999) booked an infinite difference.
    if (savingRef.current) return;
    const balanceNum = parseFloat(newBalance);
    if (!Number.isFinite(balanceNum)) return;
    savingRef.current = true;
    
    const difference = Math.round((balanceNum - currentDerivedBalance) * 100) / 100;
    if (difference === 0) {
      onClose();
      return;
    }

    // Create adjustment transaction which updates account balance atomically
    addFinanceTransaction({
      type: 'adjustment',
      // Review18 #2: marker so deleting/editing this tx folds the
      // difference back out of an investment account's initialCapital
      // (legacy records are matched by the note prefix instead).
      balanceAdjustment: true,
      amount: difference,
      accountId: account.id,
      date: formatLocalDate(), // #26 local date, not UTC (month slip at dawn on the 1st)
      note: _t('تسوية رصيد', 'Balance Adjustment', 'Kontenabstimmung') + ` (${difference > 0 ? '+' : ''}${difference.toLocaleString('en-US')} ${account.currency})`
    });

    // If this is an investment account, keep initialCapital updated as well
    if (normTok21(account.type) === 'investment') {
      // Review21: recorded-0 capital stays 0 and string values add,
      // never concatenate (investmentCapitalBase, Review19 #1/#2).
      const currentCapital = investmentCapitalBase(account);
      updateFinanceAccount(account.id, {
        initialCapital: Math.max(0, Math.round((currentCapital + difference) * 100) / 100)
      });
    }

    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end md:justify-center items-center bg-black/60 backdrop-blur-xs">
      <div className="w-full md:w-full md:max-w-md bg-surface border-t md:border border-surface-border md:rounded-2xl shadow-2xl rounded-t-2xl overflow-hidden animate-in slide-in-from-bottom-10 md:zoom-in-95 duration-200">
        <div className="flex items-center justify-between px-3.5 py-2.5 sm:p-4 border-b border-surface-border shrink-0">
          <h3 className="text-xs sm:text-base font-bold flex items-center gap-2 truncate">
            <Edit2 className="w-4 h-4 sm:w-5 sm:h-5 text-primary shrink-0" />
            <span className="truncate">{_t('تعديل الرصيد', 'Edit Balance', 'Guthaben bearbeiten')} - {account.name}</span>
          </h3>
          <button aria-label={_t('إغلاق', 'Close', 'Schließen')} onClick={onClose} className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center w-11 h-11 shrink-0 flex items-center justify-center hover:bg-surface-hover rounded-lg text-text-muted cursor-pointer">
            <X className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
        </div>
        <div className="p-3.5 sm:p-4 pb-safe-bottom space-y-3 sm:space-y-4">
          <div className="p-4 bg-surface-hover rounded-xl text-center border border-surface-border">
            <div className="text-xs font-bold text-text-muted mb-1">{_t('الرصيد الحالي', 'Current Balance', 'Aktuelles Guthaben')}</div>
            <div className="text-xl font-black text-text-main">{currentDerivedBalance.toLocaleString('en-US')} {account.currency}</div>
          </div>
          
          <div>
            <label htmlFor="fld-balanceadjustmentmodal-1" className="block text-xs font-bold text-text-muted mb-1.5">{_t('الرصيد الجديد', 'New Balance', 'Neues Guthaben')}</label>
            <input id="fld-balanceadjustmentmodal-1" 
              type="number" 
              value={newBalance} 
              onChange={e => setNewBalance(e.target.value)} 
              className="w-full min-w-0 min-h-11 px-3 py-2 bg-surface border border-surface-border rounded-xl text-sm font-bold focus:ring-1 focus:ring-primary outline-hidden"
              autoFocus
            />
          </div>
          
          <button 
            onClick={handleSave} 
            disabled={!Number.isFinite(parseFloat(newBalance))}
            className="w-full flex items-center justify-center gap-2 py-3 bg-primary text-white rounded-xl font-bold disabled:opacity-50 mt-2 cursor-pointer"
          >
            <Save className="w-5 h-5" />
            {_t('حفظ الرصيد', 'Save Balance', 'Guthaben speichern')}
          </button>
        </div>
      </div>
    </div>
  );
};
