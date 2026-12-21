import React, { useRef, useState } from 'react';
import { useApp } from '../../../context/AppContext';
import { X, Save, Landmark, CreditCard, Wallet, Banknote, TrendingUp, RefreshCw, Palette, Building2, Check } from 'lucide-react';
import { FinanceAccount } from '../../../types';
import { BankCard, CARD_THEMES, getDefaultThemeForType } from '../BankCard';
import { formatLocalDate } from '../../../utils/timeUtils';
import { accountNumberLast4, invalidFinanceAccountMoneyField, investmentCapitalBase, resolveInvestmentCapitalEdit, resolveInvestmentEligibilityReset, financeAccountTypeCurrencyLock, DEFAULT_FINANCE_ACCOUNT_ID } from '../../../services/financeService';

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


interface AddFinanceAccountModalProps {
  onClose: () => void;
  existingAccount?: FinanceAccount;
  defaultType?: FinanceAccount['type'];
}

export const AddFinanceAccountModal: React.FC<AddFinanceAccountModalProps> = ({ onClose, existingAccount, defaultType }) => {
  const { _t, addFinanceAccount, updateFinanceAccount, financeTransactions, financeRecurring, financeInstallments, groups } = useApp();
  
  const [name, setName] = useState(existingAccount?.name || '');
  const [type, setType] = useState<FinanceAccount['type']>((normTok21(existingAccount?.type) || normTok21(defaultType) || 'bank') as FinanceAccount['type']);
  const [currency, setCurrency] = useState(String(existingAccount?.currency || 'EGP').trim().toUpperCase() || 'EGP');
  const [bankName, setBankName] = useState(existingAccount?.bankName || '');
  const [color, setColor] = useState<string>(existingAccount?.color || getDefaultThemeForType((normTok21(existingAccount?.type) || normTok21(defaultType) || 'bank') as FinanceAccount['type']));
  
  // Standard fields
  // Review19 #1: for an existing investment account the field is the
  // CURRENT capital (initialCapital — balance adjustments fold into
  // it), not the stale initialBalance. Seeding initialBalance made a
  // rename wipe a +10000 adjustment back to the opening capital.
  // Review20 (below threshold): the edit field is labelled "Current
  // Balance" and disabled for non-investment accounts, so seed it with
  // currentBalance — seeding initialBalance showed the OPENING balance
  // mislabelled as current (and in the live card preview). Save keeps
  // the stored initialBalance untouched on edit, so this is display.
  const [initialBalance, setInitialBalance] = useState(
    normTok21(existingAccount?.type) === 'investment'
      ? investmentCapitalBase(existingAccount).toString()
      : (existingAccount ? String(money21(existingAccount.currentBalance)) : '')
  );
  // Review20 money (army12): only the last 4 digits are ever kept —
  // seed/display/save all reduce to last4, never the full number.
  const [accountNumber, setAccountNumber] = useState(accountNumberLast4(existingAccount?.accountNumber) || '');
  const [moneyError, setMoneyError] = useState<string | null>(null);
  const [creditLimit, setCreditLimit] = useState((existingAccount?.creditLimit !== undefined && typeof existingAccount?.creditLimit !== 'boolean' ? String(money21(existingAccount?.creditLimit)) : ''));
  const [isActive, setIsActive] = useState(isActive21(existingAccount?.isActive));

  // Investment-specific fields
  const [annualReturnRate, setAnnualReturnRate] = useState((existingAccount?.annualInterestRate !== undefined && typeof existingAccount?.annualInterestRate !== 'boolean' ? String(money21(existingAccount?.annualInterestRate)) : ''));
  const [compoundingFrequency, setCompoundingFrequency] = useState<'daily' | 'monthly' | 'yearly'>(existingAccount?.compoundingFrequency || 'daily');
  const [reinvestReturns, setReinvestReturns] = useState(isActive21(existingAccount?.reinvestReturns));
  const [recurringContributionEnabled, setRecurringContributionEnabled] = useState(!!existingAccount?.recurringContributionAmount);
  const [recurringContributionAmount, setRecurringContributionAmount] = useState((existingAccount?.recurringContributionAmount !== undefined && typeof existingAccount?.recurringContributionAmount !== 'boolean' ? String(money21(existingAccount?.recurringContributionAmount)) : ''));
  const [recurringContributionFrequency, setRecurringContributionFrequency] = useState<'daily' | 'weekly' | 'monthly'>(existingAccount?.recurringContributionFrequency || 'monthly');
  const [nextContributionDate, setNextContributionDate] = useState(existingAccount?.nextContributionDate || formatLocalDate());

  // When type changes and user hasn't explicitly customized color, suggest matching default
  // Review16 #2: changing type/currency reinterprets the WHOLE history
  // (bank→credit flips income sign; USD relabels old EGP txns). Once
  // transactions exist both are locked — create a new account instead.
  // Army12 #4: live linked recurring bills/installments lock
  // type/currency too (scheduled money was priced in them), and the
  // default cash account is always locked (army12 #2).
  const typeCurrencyLock = existingAccount
    ? financeAccountTypeCurrencyLock(existingAccount.id, financeTransactions, financeRecurring, financeInstallments, undefined, groups)
    : null;
  const typeCurrencyLocked = !!typeCurrencyLock?.locked;

  const handleTypeChange = (newType: FinanceAccount['type']) => {
    if (typeCurrencyLocked) return;
    setType(newType);
    if (!existingAccount) {
      setColor(getDefaultThemeForType(newType));
    }
  };

  const savingRef = useRef(false);
  const handleSave = () => {
    if (!name.trim() || savingRef.current) return;
    
    const balanceNum = parseFloat(initialBalance) || 0;
    const limitNum = parseFloat(creditLimit) || 0;
    const returnRateNum = parseFloat(annualReturnRate) || 0;
    const recAmountNum = parseFloat(recurringContributionAmount) || 0;

    // Review20 money F4: a negative/zero recurring contribution (or a
    // negative return rate / credit limit) must not save — it minted
    // negative adjustments every period / showed negative credit.
    const invalidField = invalidFinanceAccountMoneyField({
      type, creditLimit: limitNum, annualInterestRate: returnRateNum,
      recurringContributionEnabled, recurringContributionAmount: recAmountNum,
      // Army12 #6 remainder: negative investment capital and a
      // cleared contribution date must not save either.
      initialBalance: type === 'investment' ? balanceNum : undefined,
      nextContributionDate,
    });
    if (invalidField) {
      setMoneyError(invalidField === 'recurringContributionAmount'
        ? _t('مبلغ المساهمة الدورية يجب أن يكون أكبر من صفر', 'Recurring contribution amount must be greater than zero', 'Der Beitrag muss größer als null sein')
        : invalidField === 'annualInterestRate'
          ? _t('العائد السنوي لا يمكن أن يكون سالباً', 'Annual return rate cannot be negative', 'Die Rendite darf nicht negativ sein')
          : invalidField === 'initialBalance'
            ? _t('رأس المال لا يمكن أن يكون سالباً', 'Capital cannot be negative', 'Das Kapital darf nicht negativ sein')
            : invalidField === 'nextContributionDate'
              ? _t('اختر تاريخاً صحيحاً للمساهمة الدورية القادمة', 'Choose a valid next contribution date', 'Bitte ein gültiges nächstes Beitragsdatum wählen')
              : _t('الحد الائتماني لا يمكن أن يكون سالباً', 'Credit limit cannot be negative', 'Das Kreditlimit darf nicht negativ sein'));
      return;
    }
    // Team14: Infinity opening balance (1e999) silently sanitized to
    // 0 on save for non-investment accounts.
    if (!Number.isFinite(balanceNum) || !Number.isFinite(limitNum)
      || !Number.isFinite(returnRateNum) || !Number.isFinite(recAmountNum)) {
      setMoneyError(_t('تحقق من الأرقام المدخلة', 'Check the numbers entered', 'Bitte die eingegebenen Zahlen prüfen'));
      return;
    }
    setMoneyError(null);
    savingRef.current = true;

    const baseData = {
      name: name.trim(),
      type: typeCurrencyLocked && existingAccount ? existingAccount.type : type,
      currency: typeCurrencyLocked && existingAccount ? existingAccount.currency : currency,
      bankName: bankName.trim() || undefined,
      color,
      accountNumber: accountNumberLast4(accountNumber),
      // Team14: the default cash account cannot be suspended — every
      // default-routed payment lands there and would resurrect it.
      isActive: existingAccount?.id === DEFAULT_FINANCE_ACCOUNT_ID ? true : isActive
    };

    // Review20 money I1: becoming eligible (reactivation, rate
    // leaving 0, type becoming investment, contribution turning
    // positive) resets accrual/contribution markers to today — the
    // ineligible gap must never mint retroactively at today's terms.
    // (Hoisted: the create branch reads it too.)
    const eligibilityReset = resolveInvestmentEligibilityReset(existingAccount, {
      type, isActive, annualInterestRate: returnRateNum,
      // FIX165 (team29 P2): a frequency change resets accrual markers.
      compoundingFrequency: type === 'investment' ? compoundingFrequency : undefined,
      recurringContributionAmount: recurringContributionEnabled ? recAmountNum : undefined,
      nextContributionDate,
    }, formatLocalDate());

    if (existingAccount) {
      // Review19 #1: only the delta vs the current capital moves the
      // opening balance — typing the current capital (110000 after a
      // +10000 adjustment) must not double the balance to 120000.
      const capitalEdit = type === 'investment'
        ? resolveInvestmentCapitalEdit(existingAccount, balanceNum)
        : null;
      updateFinanceAccount(existingAccount.id, {
        ...baseData,
        initialCapital: capitalEdit ? capitalEdit.initialCapital : existingAccount.initialCapital,
        initialBalance: capitalEdit ? capitalEdit.initialBalance : existingAccount.initialBalance,
        creditLimit: type === 'credit' ? limitNum : undefined,
        annualInterestRate: type === 'investment' ? returnRateNum : undefined,
        compoundingFrequency: type === 'investment' ? compoundingFrequency : undefined,
        reinvestReturns: type === 'investment' ? reinvestReturns : undefined,
        recurringContributionAmount: (type === 'investment' && recurringContributionEnabled) ? recAmountNum : undefined,
        recurringContributionFrequency: (type === 'investment' && recurringContributionEnabled) ? recurringContributionFrequency : undefined,
        nextContributionDate: (type === 'investment' && recurringContributionEnabled) ? nextContributionDate : undefined,
        // CROSS165-X8: the eligibility reset spreads LAST. It used to
        // spread before nextContributionDate, so reactivating a
        // suspended investment overwrote the reset-to-today with the
        // stale seeded date and Finance minted the whole suspended
        // gap of contributions retroactively.
        ...eligibilityReset,
      });
    } else {
      addFinanceAccount({
        ...baseData,
        currentBalance: balanceNum,
        initialBalance: balanceNum,
        initialCapital: type === 'investment' ? balanceNum : undefined,
        totalContributions: type === 'investment' ? 0 : undefined,
        accumulatedReturns: type === 'investment' ? 0 : undefined,
        investmentAccrualStartDate: type === 'investment' ? formatLocalDate() : undefined,
        lastCompoundedDate: type === 'investment' ? eligibilityReset.lastCompoundedDate : undefined,
        creditLimit: type === 'credit' ? limitNum : undefined,
        annualInterestRate: type === 'investment' ? returnRateNum : undefined,
        compoundingFrequency: type === 'investment' ? compoundingFrequency : undefined,
        reinvestReturns: type === 'investment' ? reinvestReturns : undefined,
        recurringContributionAmount: (type === 'investment' && recurringContributionEnabled) ? recAmountNum : undefined,
        recurringContributionFrequency: (type === 'investment' && recurringContributionEnabled) ? recurringContributionFrequency : undefined,
        nextContributionDate: eligibilityReset.nextContributionDate
          ?? ((type === 'investment' && recurringContributionEnabled) ? nextContributionDate : undefined),
      });
    }

    onClose();
  };

  const accountTypes = [
    { id: 'bank', label: _t('بنكي', 'Bank', 'Bankkonto'), icon: Landmark },
    { id: 'wallet', label: _t('محفظة', 'Wallet', 'Brieftasche'), icon: Wallet },
    { id: 'cash', label: _t('كاش', 'Cash', 'Bargeld'), icon: Banknote },
    { id: 'credit', label: _t('ائتمان', 'Credit', 'Kreditkarte'), icon: CreditCard },
    { id: 'investment', label: _t('استثمار', 'Investment', 'Investition'), icon: TrendingUp },
  ] as const;

  // Preview Object
  const previewAccount: Partial<FinanceAccount> = {
    name: name || _t('اسم الحساب', 'Account Name', 'Kontoname'),
    type,
    currency,
    bankName: bankName || undefined,
    color,
    accountNumber: accountNumber || '8824',
    currentBalance: parseFloat(initialBalance) || 0,
    creditLimit: type === 'credit' ? (parseFloat(creditLimit) || 0) : undefined,
    annualInterestRate: type === 'investment' ? (parseFloat(annualReturnRate) || 0) : undefined,
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-3 sm:p-4 overflow-y-auto">
      <div className="bg-surface border border-surface-border rounded-3xl w-full max-w-lg overflow-hidden shadow-2xl flex flex-col max-h-[92vh] animate-in zoom-in-95 duration-200">
        
        {/* Header */}
        <div className="flex items-center justify-between px-3.5 py-2.5 sm:px-5 sm:py-4 border-b border-surface-border bg-surface shrink-0">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl bg-primary/10 text-primary flex items-center justify-center font-bold shrink-0">
              <Landmark className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-xs sm:text-base font-black text-text-main truncate">
                {existingAccount ? _t('تعديل الحساب البنكي', 'Edit Account', 'Konto bearbeiten') : _t('إضافة حساب بنكي / محفظة', 'Add Account / Card', 'Neues Bankkonto')}
              </h3>
            </div>
          </div>
          <button aria-label={_t('إغلاق', 'Close', 'Schließen')} 
            onClick={onClose} 
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center w-11 h-11 rounded-full hover:bg-surface-hover flex items-center justify-center text-text-muted hover:text-text-main transition-colors shrink-0"
          >
            <X className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
        </div>
        
        <div className="p-3.5 sm:p-5 overflow-y-auto space-y-4 sm:space-y-5">
          
          {/* Live Card Preview */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-extrabold text-text-muted uppercase tracking-wider flex items-center gap-1.5">
                <Palette className="w-3.5 h-3.5 text-primary" />
                {_t('معاينة البطاقة الحية', 'Live Card Preview', 'Live-Kartenvorschau')}
              </label>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20">
                {_t('مظهر حقيقي', 'Real Look', 'Echte Vorschau')}
              </span>
            </div>
            <div className="max-w-sm mx-auto">
              <BankCard 
                account={previewAccount} 
                isInteractive={false} 
                size="md"
              />
            </div>
          </div>

          {/* Color Selection (User Choice) */}
          <div className="bg-surface-hover/50 p-3.5 rounded-2xl border border-surface-border">
            <label className="block text-xs font-bold text-text-main mb-2.5 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Palette className="w-3.5 h-3.5 text-primary" />
                {_t('لون البطاقة (اختر مظهرك المفضل)', 'Card Theme & Color', 'Kartenfarbe wählen')}
              </span>
              <span className="text-[11px] font-bold text-primary">
                {CARD_THEMES[color]?.nameAr || CARD_THEMES[color]?.name}
              </span>
            </label>
            <div className="grid grid-cols-5 sm:grid-cols-9 gap-2">
              {Object.values(CARD_THEMES).map(t => {
                const isSelected = color === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setColor(t.id)}
                    title={t.nameAr || t.name}
                    className={`h-9 w-full rounded-xl transition-all duration-200 flex items-center justify-center relative shadow-xs ${
                      isSelected 
                        ? 'ring-2 ring-primary ring-offset-2 ring-offset-surface scale-110' 
                        : 'hover:scale-105 opacity-85 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: t.previewColor }}
                  >
                    {isSelected && <Check className="w-4 h-4 text-white drop-shadow-md" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Account Name & Bank Name */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="fld-addfinanceaccountmodal-1" className="block text-xs font-bold text-text-muted mb-1.5">
                {_t('اسم الحساب', 'Account Name', 'Kontoname')} *
              </label>
              <input id="fld-addfinanceaccountmodal-1" 
                type="text" 
                value={name} 
                onChange={e => setName(e.target.value)} 
                placeholder={_t('مثال: الحساب الجاري، كاش', 'e.g. Current Account, Cash', 'z.B. Hauptkonto')}
                className="w-full min-w-0 min-h-11 px-3.5 py-2.5 bg-surface-hover border border-surface-border rounded-xl text-sm font-semibold focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all"
                autoFocus
              />
            </div>
            <div>
              <label htmlFor="fld-addfinanceaccountmodal-2" className="block text-xs font-bold text-text-muted mb-1.5 flex items-center gap-1">
                <Building2 className="w-3.5 h-3.5 text-text-muted" />
                {_t('اسم البنك / الجهة', 'Bank / Institution', 'Bank / Institut')}
              </label>
              <input id="fld-addfinanceaccountmodal-2" 
                type="text" 
                value={bankName} 
                onChange={e => setBankName(e.target.value)} 
                placeholder={_t('مثال: بنك مصر، CIB، فودافون', 'e.g. Bank Misr, CIB, Wise', 'z.B. CIB, NBE')}
                className="w-full min-w-0 min-h-11 px-3.5 py-2.5 bg-surface-hover border border-surface-border rounded-xl text-sm font-semibold focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all"
              />
            </div>
          </div>

          {/* Account Type Selector */}
          <div>
            <label className="block text-xs font-bold text-text-muted mb-2">
              {_t('نوع الحساب المالي', 'Account Type', 'Kontotyp')}
            </label>
            <div className="grid grid-cols-5 gap-1.5">
              {accountTypes.map(t => {
                const Icon = t.icon;
                const isSelected = type === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => handleTypeChange(t.id as any)}
                    disabled={typeCurrencyLocked && !isSelected}
                    title={typeCurrencyLocked ? _t('لا يمكن تغيير نوع الحساب بعد تسجيل عمليات عليه', 'Account type is locked once transactions exist', 'Kontotyp ist nach Buchungen gesperrt') : undefined}
                    className={`flex flex-col items-center justify-center p-2.5 rounded-2xl border transition-all ${
                      isSelected 
                        ? 'bg-primary text-white border-primary shadow-sm font-bold scale-[1.02]' 
                        : 'bg-surface-hover/70 border-surface-border text-text-muted hover:bg-surface-hover hover:text-text-main font-medium'
                    }`}
                  >
                    <Icon className="w-4 h-4 mb-1" />
                    <span className="text-[10px] text-center leading-tight truncate w-full">{t.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {typeCurrencyLocked && (
            <p className="text-[11px] font-bold text-amber-600 dark:text-amber-400">
              {typeCurrencyLock?.reason === 'default'
                ? _t('هذا هو الحساب الافتراضي (الخزينة الرئيسية) — نوعه وعملته مقفولان لأنه وجهة كل المدفوعات الافتراضية، ولا يمكن حذفه.', 'This is the default cash account — its type and currency are locked because all default-routed money lands here, and it cannot be deleted.', 'Dies ist das Standardkonto — Typ und Währung sind gesperrt, und es kann nicht gelöscht werden.')
                : typeCurrencyLock?.reason === 'linked-groups'
                  ? _t('نوع الحساب وعملته مقفولان لأنه حساب استلام مرتبط بمجموعة — تغييرهما كان سيعيد تفسير مدفوعات المجموعة القادمة. أنشئ حساباً جديداً بالنوع أو العملة المطلوبة.', 'Type and currency are locked because a group routes its payments to this account — changing them would reinterpret that group\'s future payments. Create a new account instead.', 'Typ und Währung sind gesperrt, da eine Gruppe ihre Zahlungen auf dieses Konto leitet. Bitte ein neues Konto anlegen.')
                  : typeCurrencyLock?.reason === 'linked-plans'
                  ? _t('نوع الحساب وعملته مقفولان لأن عليه فواتير دورية/أقساط مرتبطة — تغييرهما كان سيعيد تفسير تلك المدفوعات المجدولة. أنشئ حساباً جديداً بالنوع أو العملة المطلوبة.', 'Type and currency are locked because recurring bills/installments are linked to this account — changing them would reinterpret those scheduled payments. Create a new account instead.', 'Typ und Währung sind gesperrt, da Rechnungen/Raten mit diesem Konto verknüpft sind. Bitte ein neues Konto anlegen.')
                  : _t('نوع الحساب وعملته مقفولان لأن عليه عمليات مسجلة — تغييرهما كان سيعيد تفسير كل العمليات القديمة. أنشئ حساباً جديداً بالنوع أو العملة المطلوبة.', 'Type and currency are locked because this account has transactions — changing them would reinterpret its whole history. Create a new account instead.', 'Typ und Währung sind gesperrt, da Buchungen existieren. Bitte ein neues Konto anlegen.')}
            </p>
          )}

          {/* Currency & Balances */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="fld-addfinanceaccountmodal-3" className="block text-xs font-bold text-text-muted mb-1.5">{_t('العملة', 'Currency', 'Währung')}</label>
              <select id="fld-addfinanceaccountmodal-3"
                value={currency}
                disabled={typeCurrencyLocked}
                title={typeCurrencyLocked ? _t('لا يمكن تغيير عملة الحساب بعد تسجيل عمليات عليه', 'Currency is locked once transactions exist', 'Währung ist nach Buchungen gesperrt') : undefined}
                onChange={e => setCurrency(e.target.value)}
                className="w-full min-w-0 min-h-11 px-3 py-2.5 bg-surface-hover border border-surface-border rounded-xl text-sm font-bold focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none"
              >
                <option value="EGP">EGP (ج.م)</option>
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
                <option value="SAR">SAR (ر.س)</option>
                <option value="AED">AED (د.إ)</option>
                <option value="GBP">GBP (£)</option>
              </select>
            </div>
            <div>
              <label htmlFor="fld-addfinanceaccountmodal-4" className="block text-xs font-bold text-text-muted mb-1.5">
                {type === 'investment'
                  ? (existingAccount
                    ? _t('رأس المال الحالي', 'Current Capital', 'Aktuelles Kapital')
                    : _t('رأس المال الأولي', 'Initial Capital', 'Anfangskapital'))
                  : (existingAccount ? _t('الرصيد الحالي', 'Current Balance', 'Aktueller Saldo') : _t('الرصيد الافتتاحي', 'Initial Balance', 'Anfangssaldo'))}
              </label>
              <input id="fld-addfinanceaccountmodal-4" 
                type="number" 
                value={initialBalance} 
                onChange={e => setInitialBalance(e.target.value)} 
                disabled={!!existingAccount && type !== 'investment'}
                placeholder="0.00"
                className={`w-full min-w-0 min-h-11 px-3 py-2.5 bg-surface-hover border border-surface-border rounded-xl text-sm font-black focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none ${(existingAccount && type !== 'investment') ? 'opacity-60 cursor-not-allowed' : ''}`}
              />
            </div>
            <div>
              <label htmlFor="fld-addfinanceaccountmodal-5" className="block text-xs font-bold text-text-muted mb-1.5">{_t('رقم الحساب (آخر 4 أرقام)', 'Account / Card #', 'Konto-Nr.')}</label>
              <input id="fld-addfinanceaccountmodal-5" 
                type="text" 
                value={accountNumber}
                onChange={e => setAccountNumber(e.target.value.replace(/\D/g, '').slice(-4))}
                placeholder="e.g. 4821"
                inputMode="numeric"
                maxLength={4}
                className="w-full min-w-0 min-h-11 px-3 py-2.5 bg-surface-hover border border-surface-border rounded-xl text-sm font-mono font-bold focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none"
              />
            </div>
          </div>

          {/* Credit limit */}
          {type === 'credit' && (
            <div className="bg-surface-hover/60 p-3.5 rounded-2xl border border-surface-border">
              <label htmlFor="fld-addfinanceaccountmodal-6" className="block text-xs font-bold text-text-main mb-1.5">{_t('الحد الائتماني (Credit Limit)', 'Credit Limit', 'Kreditlimit')}</label>
              <input id="fld-addfinanceaccountmodal-6" 
                type="number" 
                value={creditLimit}
                min="0"
                onChange={e => setCreditLimit(e.target.value)} 
                placeholder="e.g. 50000"
                className="w-full min-w-0 min-h-11 px-3 py-2.5 bg-surface border border-surface-border rounded-xl text-sm font-black focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none"
              />
            </div>
          )}

          {/* Investment Settings */}
          {type === 'investment' && (
            <div className="space-y-4 border border-surface-border bg-surface-hover/30 p-4 rounded-2xl">
              <h4 className="text-sm font-bold text-primary flex items-center gap-2">
                <TrendingUp className="w-4 h-4" />
                {_t('إعدادات العائد والاستثمار', 'Investment Returns & Growth', 'Investitionseinstellungen')}
              </h4>
              
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="fld-addfinanceaccountmodal-7" className="block text-xs font-bold text-text-muted mb-1.5">{_t('العائد السنوي المتوقع %', 'Annual Return %', 'Jährliche Rendite %')}</label>
                  <input id="fld-addfinanceaccountmodal-7" 
                    type="number" 
                    value={annualReturnRate}
                    min="0"
                    onChange={e => setAnnualReturnRate(e.target.value)} 
                    placeholder="e.g. 18.5"
                    className="w-full min-w-0 min-h-11 px-3 py-2 bg-surface border border-surface-border rounded-xl text-sm font-bold focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="fld-addfinanceaccountmodal-8" className="block text-xs font-bold text-text-muted mb-1.5">{_t('دورية حساب الأرباح', 'Compounding', 'Zinseszins')}</label>
                  <select id="fld-addfinanceaccountmodal-8" 
                    value={compoundingFrequency} 
                    onChange={e => setCompoundingFrequency(e.target.value as any)}
                    className="w-full min-w-0 min-h-11 px-3 py-2 bg-surface border border-surface-border rounded-xl text-sm font-bold focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none"
                  >
                    <option value="daily">{_t('يومياً (Daily)', 'Daily', 'Täglich')}</option>
                    <option value="monthly">{_t('شهرياً (Monthly)', 'Monthly', 'Monatlich')}</option>
                    <option value="yearly">{_t('سنوياً (Yearly)', 'Yearly', 'Jährlich')}</option>
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-3 p-3 bg-surface border border-surface-border rounded-xl cursor-pointer">
                <input 
                  type="checkbox" 
                  checked={reinvestReturns} 
                  onChange={e => setReinvestReturns(e.target.checked)}
                  className="w-5 h-5 accent-primary rounded" 
                />
                <div>
                  <span className="text-xs font-bold block text-text-main">{_t('إعادة استثمار الأرباح تلقائياً (العائد المركب)', 'Auto-Reinvest Returns (Compound Interest)', 'Renditen reinvestieren')}</span>
                  <span className="text-[10px] text-text-muted">{_t('حساب العائد على رأس المال + الأرباح السابقة', 'Calculate return on capital + accumulated profits', 'Rendite auf Kapital + Gewinne')}</span>
                </div>
              </label>

              <div className="border border-surface-border rounded-xl overflow-hidden bg-surface">
                <label className="flex items-center gap-3 p-3 bg-surface-hover/70 cursor-pointer border-b border-surface-border">
                  <input 
                    type="checkbox" 
                    checked={recurringContributionEnabled} 
                    onChange={e => setRecurringContributionEnabled(e.target.checked)}
                    className="w-5 h-5 accent-primary rounded" 
                  />
                  <div className="flex items-center gap-1.5">
                    <RefreshCw className="w-4 h-4 text-primary" />
                    <span className="text-xs font-bold text-text-main">{_t('مساهمة دورية منتظمة', 'Recurring Contribution', 'Wiederkehrende Beiträge')}</span>
                  </div>
                </label>
                
                {recurringContributionEnabled && (
                  <div className="p-3 space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="fld-addfinanceaccountmodal-9" className="block text-[10px] font-bold text-text-muted mb-1.5">{_t('المبلغ الدوري', 'Amount', 'Betrag')}</label>
                        <input id="fld-addfinanceaccountmodal-9" 
                          type="number" 
                          value={recurringContributionAmount}
                          min="0"
                          onChange={e => setRecurringContributionAmount(e.target.value)} 
                          placeholder="0.00"
                          className="w-full px-2.5 py-1.5 bg-surface-hover border border-surface-border rounded-lg text-sm font-bold focus:ring-1 focus:ring-primary outline-none"
                        />
                      </div>
                      <div>
                        <label htmlFor="fld-addfinanceaccountmodal-10" className="block text-[10px] font-bold text-text-muted mb-1.5">{_t('التكرار', 'Frequency', 'Häufigkeit')}</label>
                        <select id="fld-addfinanceaccountmodal-10" 
                          value={recurringContributionFrequency} 
                          onChange={e => setRecurringContributionFrequency(e.target.value as any)}
                          className="w-full px-2.5 py-1.5 bg-surface-hover border border-surface-border rounded-lg text-sm font-bold focus:ring-1 focus:ring-primary outline-none"
                        >
                          <option value="daily">{_t('يومياً', 'Daily', 'Täglich')}</option>
                          <option value="weekly">{_t('أسبوعياً', 'Weekly', 'Wöchentlich')}</option>
                          <option value="monthly">{_t('شهرياً', 'Monthly', 'Monatlich')}</option>
                        </select>
                      </div>
                    </div>
                    <div>
                      <label htmlFor="fld-addfinanceaccountmodal-11" className="block text-[10px] font-bold text-text-muted mb-1.5">{_t('تاريخ الاستحقاق القادم', 'Next Due Date', 'Nächstes Datum')}</label>
                      <input id="fld-addfinanceaccountmodal-11" 
                        type="date" 
                        value={nextContributionDate} 
                        onChange={e => setNextContributionDate(e.target.value)} 
                        className="w-full px-2.5 py-1.5 bg-surface-hover border border-surface-border rounded-lg text-sm font-bold focus:ring-1 focus:ring-primary outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {existingAccount && (
            <label className="flex items-center gap-3 p-3 bg-surface-hover/60 border border-surface-border rounded-xl cursor-pointer">
              <input
                type="checkbox"
                checked={existingAccount.id === DEFAULT_FINANCE_ACCOUNT_ID ? true : isActive}
                disabled={existingAccount.id === DEFAULT_FINANCE_ACCOUNT_ID}
                onChange={e => setIsActive(e.target.checked)}
                className="w-5 h-5 accent-primary rounded"
              />
              <span className="text-xs font-bold text-text-main">{_t('الحساب نشط ويظهر في العمليات المالية', 'Active Account', 'Aktives Konto')}</span>
            </label>
          )}
        </div>
        
        {moneyError && (
          <p className="px-4 sm:px-5 pb-2 text-[11px] font-bold text-rose-600 dark:text-rose-400" role="alert">{moneyError}</p>
        )}
        {/* Footer Buttons */}
        <div className="p-4 sm:p-5 border-t border-surface-border shrink-0 bg-surface flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 min-w-0 py-3 px-4 bg-surface-hover hover:bg-surface-border text-text-main rounded-2xl font-bold transition-colors text-sm"
          >
            {_t('إلغاء', 'Cancel', 'Abbrechen')}
          </button>
          <button 
            type="button"
            onClick={handleSave}
            disabled={!name.trim()}
            className="flex-2 min-w-0 py-3 px-4 bg-primary hover:bg-primary-hover text-white rounded-2xl font-extrabold flex items-center justify-center gap-2 transition-all shadow-md hover:shadow-lg disabled:opacity-50 text-sm cursor-pointer"
          >
            <Save className="w-4 h-4" />
            {existingAccount ? _t('تحديث الحساب', 'Update Account', 'Konto aktualisieren') : _t('إنشاء وحفظ البطاقة', 'Create & Save Card', 'Konto erstellen')}
          </button>
        </div>
      </div>
    </div>
  );
};
