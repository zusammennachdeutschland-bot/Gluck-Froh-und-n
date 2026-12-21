import React, { useRef, useState } from 'react';
import { useApp } from '../../../context/AppContext';
import { X, Save, Repeat, Bell, Wallet } from 'lucide-react';
import { FinanceRecurring } from '../../../types';
import { formatLocalDate, normalizeDateToISO } from '../../../utils/timeUtils';
import { defaultNewFinanceAccountId, resolveRecurringCategoryId } from '../../../services/financeService';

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


interface AddFinanceRecurringModalProps {
  onClose: () => void;
  existingRecurring?: FinanceRecurring;
}

export const AddFinanceRecurringModal: React.FC<AddFinanceRecurringModalProps> = ({ onClose, existingRecurring }) => {
  const { _t, addFinanceRecurring, updateFinanceRecurring, financeCategories, financeAccounts } = useApp();

  const [name, setName] = useState(existingRecurring?.name || '');
  const [type, setType] = useState<FinanceRecurring['type']>((normTok21(existingRecurring?.type) || 'expense') as FinanceRecurring['type']);
  const [amount, setAmount] = useState((existingRecurring?.amount !== undefined && typeof existingRecurring?.amount !== 'boolean' ? String(money21(existingRecurring?.amount)) : ''));
  // Review17 #19: a stored category of the WRONG type (legacy income
  // carrying an expense category) resolves to a same-type one instead
  // of silently persisting through every save.
  const [categoryId, setCategoryId] = useState(() =>
    resolveRecurringCategoryId(financeCategories, (normTok21(existingRecurring?.type) || 'expense') as FinanceRecurring['type'], existingRecurring?.categoryId));
  // Review19 #36: a NEW bill preselects only a live account — never a
  // suspended one the select does not list.
  const [accountId, setAccountId] = useState(existingRecurring?.accountId || defaultNewFinanceAccountId(financeAccounts));
  const [frequency, setFrequency] = useState<FinanceRecurring['frequency']>(existingRecurring?.frequency || 'monthly');
  const [startDate, setStartDate] = useState(existingRecurring?.startDate || formatLocalDate());
  const [nextDueDate, setNextDueDate] = useState(existingRecurring?.nextDueDate || formatLocalDate());
  const [endDate, setEndDate] = useState(existingRecurring?.endDate || '');
  const [autoGenerateTransaction, setAutoGenerateTransaction] = useState(boolish21(existingRecurring?.autoGenerateTransaction));
  const [notificationsEnabled, setNotificationsEnabled] = useState(isActive21(existingRecurring?.notificationsEnabled));
  // Team14: an inactive bill had NO way back — no toggle anywhere.
  const [isActive, setIsActive] = useState(isActive21(existingRecurring?.isActive));
  const [saveError, setSaveError] = useState<string | null>(null);
  const savingRef = useRef(false);

  const handleSave = () => {
    if (savingRef.current) return;
    // S8-134: amount must be a positive number — a negative recurring
    // expense/income inverts every balance it touches.
    // Team14: Infinity (1e999) is not a positive amount either, and
    // cleared/invalid dates saved a bill no due surface could see.
    const parsedAmount = parseFloat(amount);
    const validDate = (v: string) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
      const d = new Date(`${v}T00:00:00Z`);
      return !Number.isNaN(d.getTime()) && d.toISOString().substring(0, 10) === v;
    };
    if (!validDate(startDate) || !validDate(nextDueDate) || (endDate && (!validDate(endDate) || endDate < startDate))) {
      setSaveError(_t('تحقق من التواريخ — تاريخ الانتهاء لا يمكن أن يكون قبل تاريخ البدء', 'Check the dates — the end date cannot be before the start date', 'Bitte Daten prüfen — Enddatum darf nicht vor dem Startdatum liegen'));
      return;
    }
    setSaveError(null);
    // Review17 #19: never save a category whose type differs from the
    // recurring's type, whatever state holds.
    const saveCategoryId = resolveRecurringCategoryId(financeCategories, type, categoryId);
    // Review19 #36: the saved account must be one the select offers.
    const accountSelectable = financeAccounts.some(a =>
      a.id === accountId && !isGone21(a) && (isActive21(a.isActive) || a.id === existingRecurring?.accountId));
    if (!name.trim() || !Number.isFinite(parsedAmount) || !(parsedAmount > 0) || !saveCategoryId || !accountId || !accountSelectable) return;
    savingRef.current = true;

    // Review 2026-12-16 (#7): record the intended due day so paying a
    // Jan-31 bill through February returns to the 31st in March. Only
    // an explicit change of nextDueDate re-anchors it — editing the
    // amount of a clamped Feb-28 bill must not reset the anchor to 28.
    const anchorSource = nextDueDate || startDate || '';
    const dueDayOfMonth = existingRecurring && nextDueDate === (existingRecurring.nextDueDate || '')
      ? existingRecurring.dueDayOfMonth
      : (normalizeDateToISO(anchorSource)
        ? parseInt(normalizeDateToISO(anchorSource).substring(8, 10), 10) || undefined
        : undefined);

    if (existingRecurring) {
      updateFinanceRecurring(existingRecurring.id, {
        name: name.trim(),
        isActive,
        type,
        amount: parsedAmount,
        categoryId: saveCategoryId,
        accountId,
        frequency,
        startDate,
        dueDayOfMonth,
        nextDueDate: nextDueDate || undefined,
        endDate: endDate || undefined,
        autoGenerateTransaction,
        notificationsEnabled
      });
    } else {
      addFinanceRecurring({
        name: name.trim(),
        type,
        amount: parsedAmount,
        categoryId: saveCategoryId,
        accountId,
        frequency,
        startDate,
        dueDayOfMonth,
        nextDueDate: nextDueDate || undefined,
        endDate: endDate || undefined,
        autoGenerateTransaction,
        notificationsEnabled,
        isActive
      });
    }
    onClose();
  };

  const filteredCategories = financeCategories.filter(c => !isGone21(c) && normTok21(c.type) === normTok21(type) && (isActive21(c.isActive) || c.id === categoryId)); // Team14: deactivated categories are not offered
  const activeAccounts = financeAccounts.filter(a => !isGone21(a) && (isActive21(a.isActive) || a.id === existingRecurring?.accountId)); // #2: inactive accounts take no new operations

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-2 sm:p-4">
      <div className="bg-surface rounded-2xl w-full max-w-md overflow-hidden shadow-2xl flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between px-3.5 py-2.5 sm:p-4 border-b border-surface-border shrink-0">
          <h3 className="text-xs sm:text-base font-bold text-text-main flex items-center gap-2 truncate">
            <Repeat className="w-4 h-4 sm:w-5 sm:h-5 text-primary shrink-0" />
            <span className="truncate">{existingRecurring ? _t('تعديل معاملة متكررة', 'Edit Recurring Payment', 'Bearbeiten') : _t('إضافة معاملة متكررة', 'Add Recurring', 'Hinzufügen')}</span>
          </h3>
          <button aria-label={_t('إغلاق', 'Close', 'Schließen')} onClick={onClose} className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center w-11 h-11 shrink-0 flex items-center justify-center hover:bg-surface-hover rounded-lg text-text-muted transition-colors">
            <X className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
        </div>

        <div className="p-3.5 sm:p-4 overflow-y-auto space-y-3.5 sm:space-y-4">
          <div>
            <label htmlFor="fld-addfinancerecurringmodal-1" className="block text-xs font-bold text-text-muted mb-1.5">{_t('اسم المعاملة', 'Name', 'Name')} *</label>
            <input id="fld-addfinancerecurringmodal-1" 
              type="text" 
              value={name} 
              onChange={e => setName(e.target.value)} 
              placeholder={_t('مثال: إيجار الشقة، فاتورة الإنترنت', 'e.g. Rent, Internet Bill', 'z.B. Miete')}
              className="w-full min-w-0 min-h-11 px-3 py-2 bg-surface-hover border border-surface-border rounded-xl text-sm focus:ring-1 focus:ring-primary outline-none"
              autoFocus
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-text-muted mb-1.5">{_t('النوع', 'Type', 'Typ')}</label>
              <div className="flex bg-surface-hover rounded-xl p-1">
                <button
                  onClick={() => { setType('expense'); setCategoryId(resolveRecurringCategoryId(financeCategories, 'expense', categoryId)); }}
                  className={`flex-1 py-1.5 text-sm font-bold rounded-lg transition-colors ${type === 'expense' ? 'bg-surface shadow-xs text-rose-500' : 'text-text-muted'}`}
                >
                  {_t('مصروف', 'Expense', 'Ausgabe')}
                </button>
                <button
                  onClick={() => { setType('income'); setCategoryId(resolveRecurringCategoryId(financeCategories, 'income', categoryId)); }}
                  className={`flex-1 py-1.5 text-sm font-bold rounded-lg transition-colors ${type === 'income' ? 'bg-surface shadow-xs text-emerald-500' : 'text-text-muted'}`}
                >
                  {_t('دخل', 'Income', 'Einkommen')}
                </button>
              </div>
            </div>
            <div>
              <label htmlFor="fld-addfinancerecurringmodal-2" className="block text-xs font-bold text-text-muted mb-1.5">{_t('المبلغ', 'Amount', 'Betrag')} *</label>
              <input id="fld-addfinancerecurringmodal-2" 
                type="number" 
                value={amount} 
                onChange={e => setAmount(e.target.value)} 
                placeholder="0.00"
                className="w-full min-w-0 min-h-11 px-3 py-2 bg-surface-hover border border-surface-border rounded-xl text-sm focus:ring-1 focus:ring-primary outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="fld-addfinancerecurringmodal-3" className="block text-xs font-bold text-text-muted mb-1.5">{_t('التصنيف', 'Category', 'Kategorie')} *</label>
              <select id="fld-addfinancerecurringmodal-3" 
                value={categoryId} 
                onChange={e => setCategoryId(e.target.value)}
                className="w-full min-w-0 min-h-11 px-3 py-2 bg-surface-hover border border-surface-border rounded-xl text-sm focus:ring-1 focus:ring-primary outline-none"
              >
                <option value="" disabled>{_t('اختر تصنيف', 'Select Category', 'Kategorie wählen')}</option>
                {filteredCategories.map(c => (
                  <option key={c.id} value={c.id}>{c.icon} {c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="fld-addfinancerecurringmodal-4" className="block text-xs font-bold text-text-muted mb-1.5">{_t('الحساب', 'Account', 'Konto')} *</label>
              <select id="fld-addfinancerecurringmodal-4" 
                value={accountId} 
                onChange={e => setAccountId(e.target.value)}
                className="w-full min-w-0 min-h-11 px-3 py-2 bg-surface-hover border border-surface-border rounded-xl text-sm focus:ring-1 focus:ring-primary outline-none"
              >
                <option value="" disabled>{_t('اختر حساب', 'Select Account', 'Konto wählen')}</option>
                {activeAccounts.map(a => (
                  <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="fld-addfinancerecurringmodal-5" className="block text-xs font-bold text-text-muted mb-1.5">{_t('التكرار', 'Frequency', 'Häufigkeit')}</label>
            <select id="fld-addfinancerecurringmodal-5" 
              value={frequency} 
              onChange={e => setFrequency(e.target.value as any)}
              className="w-full min-w-0 min-h-11 px-3 py-2 bg-surface-hover border border-surface-border rounded-xl text-sm focus:ring-1 focus:ring-primary outline-none"
            >
              <option value="daily">{_t('يومياً', 'Daily', 'Täglich')}</option>
              <option value="weekly">{_t('أسبوعياً', 'Weekly', 'Wöchentlich')}</option>
              <option value="monthly">{_t('شهرياً', 'Monthly', 'Monatlich')}</option>
              <option value="yearly">{_t('سنوياً', 'Yearly', 'Jährlich')}</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="fld-addfinancerecurringmodal-6" className="block text-xs font-bold text-text-muted mb-1.5">{_t('تاريخ البدء', 'Start Date', 'Startdatum')}</label>
              <input id="fld-addfinancerecurringmodal-6" 
                type="date" 
                value={startDate} 
                onChange={e => setStartDate(e.target.value)}
                className="w-full min-w-0 min-h-11 px-3 py-2 bg-surface-hover border border-surface-border rounded-xl text-sm focus:ring-1 focus:ring-primary outline-none"
              />
            </div>
            <div>
              <label htmlFor="fld-addfinancerecurringmodal-7" className="block text-xs font-bold text-text-muted mb-1.5">{_t('تاريخ الاستحقاق القادم', 'Next Due Date', 'Nächstes Fälligkeitsdatum')}</label>
              <input id="fld-addfinancerecurringmodal-7" 
                type="date" 
                value={nextDueDate} 
                onChange={e => setNextDueDate(e.target.value)}
                className="w-full min-w-0 min-h-11 px-3 py-2 bg-surface-hover border border-surface-border rounded-xl text-sm focus:ring-1 focus:ring-primary outline-none"
              />
            </div>
          </div>

          {/* Team14: endDate existed in state/type/auto-register but
              had no input — it could never be set or cleared. */}
          <div>
            <label htmlFor="fld-addfinancerecurringmodal-end" className="block text-xs font-bold text-text-muted mb-1.5">{_t('تاريخ الانتهاء (اختياري)', 'End Date (Optional)', 'Enddatum (optional)')}</label>
            <input id="fld-addfinancerecurringmodal-end"
              type="date"
              value={endDate}
              onChange={e => setEndDate(e.target.value)}
              className="w-full min-w-0 min-h-11 px-3 py-2 bg-surface-hover border border-surface-border rounded-xl text-sm focus:ring-1 focus:ring-primary outline-none"
            />
          </div>

          <label className="flex items-center justify-between cursor-pointer p-4 bg-surface-hover rounded-xl border border-surface-border">
            <span className="text-sm font-bold text-text-main">{_t('نشطة', 'Active', 'Aktiv')}</span>
            <input
              type="checkbox"
              checked={isActive}
              onChange={e => setIsActive(e.target.checked)}
              className="w-5 h-5 accent-primary"
            />
          </label>

          <div className="space-y-2 mt-4 p-4 bg-surface-hover rounded-xl border border-surface-border">
            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-sm font-bold text-text-main flex items-center gap-2">
                <Bell className="w-4 h-4 text-primary" />
                {_t('تفعيل التنبيهات', 'Enable Notifications', 'Benachrichtigungen aktivieren')}
              </span>
              <input 
                type="checkbox"
                checked={notificationsEnabled}
                onChange={e => setNotificationsEnabled(e.target.checked)}
                className="w-5 h-5 accent-primary"
              />
            </label>
            <p className="text-xs text-text-muted pr-6">
              {_t('سيتم تذكيرك في تاريخ الاستحقاق.', 'You will be reminded on the due date.', 'Sie werden am Fälligkeitsdatum erinnert.')}
            </p>
          </div>
          
          <div className="space-y-2 p-4 bg-surface-hover rounded-xl border border-surface-border">
            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-sm font-bold text-text-main flex items-center gap-2">
                <Wallet className="w-4 h-4 text-primary" />
                {_t('تسجيل تلقائي', 'Auto Generate Transaction', 'Automatisch generieren')}
              </span>
              <input 
                type="checkbox"
                checked={autoGenerateTransaction}
                onChange={e => setAutoGenerateTransaction(e.target.checked)}
                className="w-5 h-5 accent-primary"
              />
            </label>
             <p className="text-xs text-text-muted pr-6">
              {_t('تسجيل الدفع تلقائياً في تاريخ الاستحقاق دون تدخل منك.', 'Automatically mark as paid on the due date.', 'Automatisch am Fälligkeitsdatum bezahlen.')}
            </p>
          </div>

        </div>

        <div className="p-4 border-t border-surface-border">
          {saveError && (
            <p className="text-xs font-bold text-rose-600 dark:text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-xl px-3 py-2 mb-3">{saveError}</p>
          )}
          <button
            onClick={handleSave}
            disabled={!name.trim() || !Number.isFinite(parseFloat(amount)) || !(parseFloat(amount) > 0) || !categoryId || !accountId}
            className="w-full py-3 bg-primary hover:bg-primary-hover text-white rounded-xl font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
          >
            <Save className="w-5 h-5" />
            {_t('حفظ', 'Save', 'Speichern')}
          </button>
        </div>
      </div>
    </div>
  );
};
