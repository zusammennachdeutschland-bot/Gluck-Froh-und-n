import React, { useState } from 'react';
import { useApp } from '../../../context/AppContext';
import { X, Save, Edit2 } from 'lucide-react';
import { FinanceAccount } from '../../../types';
import { computeAccountBalance, investmentCapitalBase } from '../../../services/financeService';
import { formatLocalDate } from '../../../utils/timeUtils';
import { v4 as uuidv4 } from 'uuid';

interface BalanceAdjustmentModalProps {
  onClose: () => void;
  account: FinanceAccount;
}

export const BalanceAdjustmentModal: React.FC<BalanceAdjustmentModalProps> = ({ onClose, account }) => {
  const { _t, addFinanceTransaction, updateFinanceAccount, financeTransactions } = useApp();
  const currentDerivedBalance = computeAccountBalance(account, financeTransactions);
  
  const [newBalance, setNewBalance] = useState(currentDerivedBalance.toString());

  const handleSave = () => {
    const balanceNum = parseFloat(newBalance);
    if (isNaN(balanceNum)) return;
    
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
    if (account.type === 'investment') {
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
            disabled={isNaN(parseFloat(newBalance))}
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
