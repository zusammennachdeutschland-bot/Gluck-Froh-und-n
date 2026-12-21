import React, { useRef, useState, useEffect } from 'react';
import { useApp } from '../../../context/AppContext';
import { X, Save, CreditCard, Bell } from 'lucide-react';
import { FinanceInstallment } from '../../../types';
import { formatLocalDate, normalizeDateToISO } from '../../../utils/timeUtils';
import { defaultNewFinanceAccountId, resolveInstallmentStatusAfterEdit, recomputeInstallmentRemainingAmount, resolveInstallmentNextDueDateAfterEdit } from '../../../services/financeService';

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


/**
 * Review20 #11: save blockers the amount-mismatch prompt must not wave
 * through. A down payment above the principal is not an installment
 * expense (the excess was booked in full), and a cleared first-due
 * date saved nextDueDate: '' — a plan invisible to every due surface.
 * Pure so the guard is testable; checked in BOTH handleSave and the
 * save-anyway doSave path.
 */
export function installmentSaveBlockReason(
  originalAmount: number,
  downPayment: number,
  firstDueDate: string
): 'down-exceeds-original' | 'missing-first-due-date' | null {
  // Team14: 2026-02-31 matched the regex and saved a due date that
  // does not exist; non-finite amounts passed the > 0 checks.
  // Round21: a variant stored first-due date ("21.12.2026") is a real
  // date; a boolean amount is no amount (never 1).
  const dateStr = normalizeDateToISO(String(firstDueDate || '')) || '';
  if (!dateStr) return 'missing-first-due-date';
  const orig = money21(originalAmount);
  const down = money21(downPayment);
  if (!(orig > 0) || down < 0) return 'down-exceeds-original';
  if (down > orig) return 'down-exceeds-original';
  return null;
}

interface AddFinanceInstallmentModalProps {
  onClose: () => void;
  existingInstallment?: FinanceInstallment;
}

export const AddFinanceInstallmentModal: React.FC<AddFinanceInstallmentModalProps> = ({ onClose, existingInstallment }) => {
  const { _t, addFinanceInstallment, updateFinanceInstallment, addFinanceTransaction, financeCategories, financeAccounts } = useApp();

  const [name, setName] = useState(existingInstallment?.name || '');
  const [categoryId, setCategoryId] = useState(existingInstallment?.categoryId || (financeCategories.find(c => normTok21(c.type) === 'expense' && !isGone21(c) && isActive21(c.isActive))?.id || '')); // Team14: never preselect a deactivated category
  // Review19 #36: a NEW plan preselects only a live account — never a
  // suspended one the select does not list.
  const [accountId, setAccountId] = useState(existingInstallment?.accountId || defaultNewFinanceAccountId(financeAccounts));
  
  const [originalAmount, setOriginalAmount] = useState(existingInstallment?.originalAmount?.toString() || '');
  const [downPayment, setDownPayment] = useState(existingInstallment?.downPayment?.toString() || '0');
  const [totalInstallments, setTotalInstallments] = useState(existingInstallment?.totalInstallments?.toString() || '12');
  const [installmentAmount, setInstallmentAmount] = useState(existingInstallment?.installmentAmount?.toString() || '');
  
  const [frequency, setFrequency] = useState(normTok21(existingInstallment?.frequency) || 'monthly');
  const [firstDueDate, setFirstDueDate] = useState(normalizeDateToISO(String(existingInstallment?.firstDueDate || '')) || formatLocalDate());
  
  const [notes, setNotes] = useState(existingInstallment?.notes || '');
  const [notificationsEnabled, setNotificationsEnabled] = useState(isActive21(existingInstallment?.notificationsEnabled));
  // F16 (fourth-pass 2026-12-07): installment × count mismatch warning.
  const [amountWarning, setAmountWarning] = useState<null | { expected: number; remaining: number }>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const savingRef = useRef(false);

  // Auto-calculate installment amount if left empty
  useEffect(() => {
    if (originalAmount && totalInstallments && !existingInstallment) {
      const orig = parseFloat(originalAmount) || 0;
      const down = parseFloat(downPayment) || 0;
      const count = parseInt(totalInstallments) || 1;
      const remaining = Math.max(0, orig - down);
      
      const calcAmount = remaining / count;
      setInstallmentAmount(calcAmount.toFixed(2));
    }
  }, [originalAmount, downPayment, totalInstallments, existingInstallment]);

  // Review19 #36: the saved account must be one the select offers
  // (live, or the plan's own existing account on edit).
  const accountSelectable = financeAccounts.some(a =>
    a.id === accountId && !isGone21(a) && (isActive21(a.isActive) || a.id === existingInstallment?.accountId));

  const handleSave = () => {
    if (savingRef.current) return;
    if (!name.trim() || !originalAmount || !totalInstallments || !installmentAmount || !categoryId || !accountId || !accountSelectable) return;

    const orig = parseFloat(originalAmount);
    const down = parseFloat(downPayment) || 0;
    const count = parseInt(totalInstallments);
    const instAmt = parseFloat(installmentAmount);
    // S8-134: reject non-positive amounts/count and a negative down
    // payment — they invert balances and remaining-amount math.
    if (!Number.isFinite(orig) || !Number.isFinite(instAmt) || !Number.isFinite(down) || !(orig > 0) || !(instAmt > 0) || !(count >= 1) || !(down >= 0)) return;
    // Review20 #11: down > principal / no first-due date never save.
    const blockReason = installmentSaveBlockReason(orig, down, firstDueDate);
    if (blockReason) {
      setSaveError(blockReason === 'down-exceeds-original'
        ? _t('المقدم أكبر من المبلغ الأصلي — صحّح أحد الرقمين قبل الحفظ', 'Down payment exceeds the original amount — fix one of the numbers before saving', 'Anzahlung übersteigt den Gesamtbetrag – bitte korrigieren')
        : _t('اختر تاريخ أول استحقاق قبل الحفظ', 'Pick the first due date before saving', 'Bitte das erste Fälligkeitsdatum wählen'));
      return;
    }
    // Review16 #4: fewer installments than already paid is impossible
    // history — block instead of leaving a dead active plan.
    if (existingInstallment && count < (money21(existingInstallment.paidInstallments))) {
      setSaveError(_t(
        `عدد الأقساط لا يمكن أن يكون أقل من المدفوع بالفعل (${money21(existingInstallment.paidInstallments)})`,
        `Installment count cannot be less than already paid (${money21(existingInstallment.paidInstallments)})`,
        `Die Ratenanzahl kann nicht kleiner als die bereits bezahlten Raten sein (${money21(existingInstallment.paidInstallments)})`
      ));
      return;
    }
    setSaveError(null);
    const remaining = Math.max(0, orig - down);
    const expectedTotal = Math.round(instAmt * count * 100) / 100;
    // F16 (fourth-pass 2026-12-07): warn when the typed installment does
    // not add up to the amount being split — the last installment absorbs
    // the difference at pay time. Offer to fix the amount, or save as-is.
    if (Math.abs(expectedTotal - remaining) > 0.01) {
      setAmountWarning({ expected: expectedTotal, remaining });
      return;
    }
    doSave(orig, down, count, instAmt, remaining);
  };

  const doSave = (orig: number, down: number, count: number, instAmt: number, remaining: number) => {
    if (savingRef.current) return;
    // S8-134: same guard on the save-anyway path. #36: account too.
    if (!Number.isFinite(orig) || !Number.isFinite(instAmt) || !Number.isFinite(down) || !(orig > 0) || !(instAmt > 0) || !(count >= 1) || !(down >= 0) || !accountSelectable) return;
    // Review20 #11: save-anyway must not bypass these either.
    const blockReason = installmentSaveBlockReason(orig, down, firstDueDate);
    if (blockReason) {
      setAmountWarning(null);
      setSaveError(blockReason === 'down-exceeds-original'
        ? _t('المقدم أكبر من المبلغ الأصلي — صحّح أحد الرقمين قبل الحفظ', 'Down payment exceeds the original amount — fix one of the numbers before saving', 'Anzahlung übersteigt den Gesamtbetrag – bitte korrigieren')
        : _t('اختر تاريخ أول استحقاق قبل الحفظ', 'Pick the first due date before saving', 'Bitte das erste Fälligkeitsdatum wählen'));
      return;
    }
    savingRef.current = true;
    if (existingInstallment) {
      // Review16 #4: count == paid (or nothing remaining) completes the
      // plan; raising the count above paid reactivates it. The modal
      // save-anyway path bypasses handleSave, so re-check here too.
      if (count < (money21(existingInstallment.paidInstallments))) {
        savingRef.current = false;
        setSaveError(_t('عدد الأقساط أقل من المدفوع بالفعل', 'Installment count is less than already paid', 'Ratenanzahl kleiner als bereits bezahlt'));
        return;
      }
      const remainingAfterEdit = recomputeInstallmentRemainingAmount(orig, down, money21(existingInstallment.paidInstallments), instAmt);
      updateFinanceInstallment(existingInstallment.id, {
        name: name.trim(),
        categoryId,
        accountId,
        originalAmount: orig,
        downPayment: down,
        installmentAmount: instAmt,
        totalInstallments: count,
        // Review21: remaining debt is never 'completed' (Review15 #3)
        // — editing a finished plan's amount up (count == paid) left
        // real debt under a completed status, hidden from every
        // status-filtered surface.
        status: remainingAfterEdit > 0 ? 'active'
          : resolveInstallmentStatusAfterEdit(money21(existingInstallment.paidInstallments), count, remainingAfterEdit),
        frequency,
        firstDueDate,
        // Review17 #20: re-anchoring firstDueDate/frequency must move
        // nextDueDate too, or the plan stays overdue until paid.
        // Review21: reactivating a completed plan moves it too.
        nextDueDate: resolveInstallmentNextDueDateAfterEdit(
          existingInstallment, firstDueDate, frequency,
          normTok21(existingInstallment.status) === 'completed' && remainingAfterEdit > 0
        ),
        notes,
        notificationsEnabled
      });
      // Review16 #3 (edit path): changing the down payment books the
      // delta — extra down payment is an expense, a reduced one refunds.
      const downDelta = Math.round((down - (money21(existingInstallment.downPayment))) * 100) / 100;
      if (downDelta !== 0) {
        addFinanceTransaction({
          type: downDelta > 0 ? 'expense' : 'income',
          amount: Math.abs(downDelta),
          accountId,
          categoryId,
          date: formatLocalDate(),
          relatedInstallmentId: existingInstallment.id,
          note: name + ' - ' + _t('تعديل مقدم قسط', 'Installment down payment adjustment', 'Anzahlung angepasst')
        });
      }
    } else {
      const created = addFinanceInstallment({
        name: name.trim(),
        categoryId,
        accountId,
        originalAmount: orig,
        downPayment: down,
        installmentAmount: instAmt,
        totalInstallments: count,
        paidInstallments: 0,
        remainingAmount: remaining,
        frequency,
        firstDueDate,
        nextDueDate: firstDueDate,
        // Review18 #18: down payment covering (or exceeding) the
        // principal leaves nothing to pay — the plan is completed at
        // birth, not active with a phantom monthly commitment.
        status: remaining <= 0 ? 'completed' : 'active',
        notificationsEnabled,
        notes
      });
      // Review16 #3: the down payment is money already paid — deduct it
      // from the account like every installment payment. It was counted
      // in paid totals (remaining = original − down) with no expense tx,
      // so the account balance never dropped.
      if (down > 0) {
        addFinanceTransaction({
          type: 'expense',
          amount: down,
          accountId,
          categoryId,
          date: formatLocalDate(),
          relatedInstallmentId: created.id,
          note: name + ' - ' + _t('مقدم قسط', 'Installment down payment', 'Anzahlung')
        });
      }
    }
    onClose();
  };

  const filteredCategories = financeCategories.filter(c => !isGone21(c) && normTok21(c.type) === 'expense' && (isActive21(c.isActive) || c.id === categoryId)); // Team14
  const activeAccounts = financeAccounts.filter(a => !isGone21(a) && (isActive21(a.isActive) || a.id === existingInstallment?.accountId)); // #2: inactive accounts take no new operations

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-2 sm:p-4">
      <div className="bg-surface rounded-2xl w-full max-w-md overflow-hidden shadow-2xl flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between px-3.5 py-2.5 sm:p-4 border-b border-surface-border shrink-0">
          <h3 className="text-xs sm:text-base font-bold text-text-main flex items-center gap-2 truncate">
            <CreditCard className="w-4 h-4 sm:w-5 sm:h-5 text-primary shrink-0" />
            <span className="truncate">{existingInstallment ? _t('تعديل قسط', 'Edit Installment', 'Rate bearbeiten') : _t('إضافة قسط جديد', 'Add Installment', 'Neue Rate')}</span>
          </h3>
          <button aria-label={_t('إغلاق', 'Close', 'Schließen')} onClick={onClose} className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center w-11 h-11 shrink-0 flex items-center justify-center hover:bg-surface-hover rounded-lg text-text-muted transition-colors">
            <X className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
        </div>

        <div className="p-3.5 sm:p-4 overflow-y-auto space-y-3.5 sm:space-y-4">
          <div>
            <label htmlFor="fld-addfinanceinstallmentmodal-1" className="block text-xs font-bold text-text-muted mb-1.5">{_t('اسم أو وصف القسط', 'Name / Description', 'Name')} *</label>
            <input id="fld-addfinanceinstallmentmodal-1" 
              type="text" 
              value={name} 
              onChange={e => setName(e.target.value)} 
              placeholder={_t('مثال: آيفون، سيارة', 'e.g. Phone, Car', 'z.B. Telefon, Auto')}
              className="w-full min-w-0 min-h-11 px-3 py-2 bg-surface-hover border border-surface-border rounded-xl text-sm focus:ring-1 focus:ring-primary outline-none"
              autoFocus
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="fld-addfinanceinstallmentmodal-2" className="block text-xs font-bold text-text-muted mb-1.5">{_t('التصنيف', 'Category', 'Kategorie')} *</label>
              <select id="fld-addfinanceinstallmentmodal-2" 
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
              <label htmlFor="fld-addfinanceinstallmentmodal-3" className="block text-xs font-bold text-text-muted mb-1.5">{_t('حساب الدفع', 'Account', 'Konto')} *</label>
              <select id="fld-addfinanceinstallmentmodal-3" 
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

          <div className="grid grid-cols-2 gap-3 bg-surface-hover p-3 rounded-xl border border-surface-border">
            <div>
              <label htmlFor="fld-addfinanceinstallmentmodal-4" className="block text-xs font-bold text-text-muted mb-1.5">{_t('المبلغ الأصلي الإجمالي', 'Total Original Amount', 'Gesamtbetrag')} *</label>
              <input id="fld-addfinanceinstallmentmodal-4" 
                type="number" 
                value={originalAmount} 
                onChange={e => setOriginalAmount(e.target.value)} 
                placeholder="24000"
                className="w-full min-w-0 min-h-11 px-3 py-2 bg-surface border border-surface-border rounded-lg text-sm focus:ring-1 focus:ring-primary outline-none"
              />
            </div>
            <div>
              <label htmlFor="fld-addfinanceinstallmentmodal-5" className="block text-xs font-bold text-text-muted mb-1.5">{_t('المقدم (إن وجد)', 'Down Payment (Optional)', 'Anzahlung')}</label>
              <input id="fld-addfinanceinstallmentmodal-5" 
                type="number" 
                value={downPayment} 
                onChange={e => setDownPayment(e.target.value)} 
                placeholder="4000"
                className="w-full min-w-0 min-h-11 px-3 py-2 bg-surface border border-surface-border rounded-lg text-sm focus:ring-1 focus:ring-primary outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="fld-addfinanceinstallmentmodal-6" className="block text-xs font-bold text-text-muted mb-1.5">{_t('عدد الأقساط', 'No. of Installments', 'Anzahl der Raten')} *</label>
              <input id="fld-addfinanceinstallmentmodal-6" 
                type="number" 
                value={totalInstallments} 
                onChange={e => setTotalInstallments(e.target.value)} 
                placeholder="12"
                className="w-full min-w-0 min-h-11 px-3 py-2 bg-surface-hover border border-surface-border rounded-xl text-sm focus:ring-1 focus:ring-primary outline-none"
              />
            </div>
            <div>
              <label htmlFor="fld-addfinanceinstallmentmodal-7" className="block text-xs font-bold text-text-muted mb-1.5">{_t('قيمة القسط', 'Installment Amount', 'Ratenbetrag')} *</label>
              <input id="fld-addfinanceinstallmentmodal-7" 
                type="number" 
                value={installmentAmount} 
                onChange={e => setInstallmentAmount(e.target.value)} 
                placeholder="0.00"
                className="w-full min-w-0 min-h-11 px-3 py-2 bg-surface-hover border border-surface-border rounded-xl text-sm focus:ring-1 focus:ring-primary outline-none font-bold text-primary"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="fld-addfinanceinstallmentmodal-8" className="block text-xs font-bold text-text-muted mb-1.5">{_t('دورية الدفع', 'Frequency', 'Häufigkeit')}</label>
              <select id="fld-addfinanceinstallmentmodal-8" 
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
            <div>
              <label htmlFor="fld-addfinanceinstallmentmodal-9" className="block text-xs font-bold text-text-muted mb-1.5">{_t('تاريخ أول استحقاق', 'First Due Date', 'Erstes Fälligkeitsdatum')}</label>
              <input id="fld-addfinanceinstallmentmodal-9" 
                type="date" 
                value={firstDueDate} 
                onChange={e => setFirstDueDate(e.target.value)}
                className="w-full min-w-0 min-h-11 px-3 py-2 bg-surface-hover border border-surface-border rounded-xl text-sm focus:ring-1 focus:ring-primary outline-none"
              />
            </div>
          </div>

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

        </div>

        <div className="p-4 border-t border-surface-border space-y-3">
          {amountWarning && (
            <div className="p-3 bg-amber-500/10 border border-amber-500/40 rounded-xl space-y-2">
              <p className="text-xs font-bold text-amber-700 dark:text-amber-300 leading-relaxed">
                {_t(
                  `قيمة القسط × عدد الأقساط (${amountWarning.expected.toFixed(2)}) لا تساوي المبلغ المتبقي بعد المقدم (${amountWarning.remaining.toFixed(2)}). القسط الأخير سيتحمّل الفرق عند الدفع.`,
                  `Installment × count (${amountWarning.expected.toFixed(2)}) does not equal the amount left after the down payment (${amountWarning.remaining.toFixed(2)}). The last installment will absorb the difference when paid.`,
                  `Rate × Anzahl (${amountWarning.expected.toFixed(2)}) ergibt nicht den Restbetrag nach der Anzahlung (${amountWarning.remaining.toFixed(2)}). Die letzte Rate gleicht die Differenz beim Bezahlen aus.`
                )}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const count = parseInt(totalInstallments) || 1;
                    setInstallmentAmount((amountWarning.remaining / count).toFixed(2));
                    setAmountWarning(null);
                  }}
                  className="flex-1 py-2 bg-amber-500/20 hover:bg-amber-500/30 text-amber-700 dark:text-amber-300 rounded-lg font-bold text-xs cursor-pointer transition-colors"
                >
                  {_t('تعديل قيمة القسط', 'Adjust installment amount', 'Ratenbetrag anpassen')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const orig = parseFloat(originalAmount);
                    const down = parseFloat(downPayment) || 0;
                    const count = parseInt(totalInstallments);
                    const instAmt = parseFloat(installmentAmount);
                    doSave(orig, down, count, instAmt, Math.max(0, orig - down));
                  }}
                  className="flex-1 py-2 bg-surface-hover hover:bg-surface-border text-text-main rounded-lg font-bold text-xs cursor-pointer transition-colors"
                >
                  {_t('حفظ كما هو', 'Save anyway', 'Trotzdem speichern')}
                </button>
              </div>
            </div>
          )}
          {saveError && (
            <p className="text-xs font-bold text-rose-600 dark:text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-xl px-3 py-2">{saveError}</p>
          )}
          <button
            onClick={handleSave}
            disabled={!name.trim() || !(parseFloat(originalAmount) > 0) || !(parseInt(totalInstallments) >= 1) || !(parseFloat(installmentAmount) > 0) || !((parseFloat(downPayment) || 0) >= 0) || !categoryId || !accountId || !firstDueDate}
            className="w-full py-3 bg-primary hover:bg-primary-hover text-white rounded-xl font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-50 shadow-xs"
          >
            <Save className="w-5 h-5" />
            {_t('حفظ القسط', 'Save Installment', 'Rate speichern')}
          </button>
        </div>
      </div>
    </div>
  );
};
