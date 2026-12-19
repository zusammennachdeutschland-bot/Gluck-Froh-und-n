import React, { useState, useEffect } from 'react';
import { useApp } from '../../../context/AppContext';
import { X, Save, CreditCard, Bell } from 'lucide-react';
import { FinanceInstallment } from '../../../types';
import { formatLocalDate } from '../../../utils/timeUtils';
import { defaultNewFinanceAccountId, resolveInstallmentStatusAfterEdit, recomputeInstallmentRemainingAmount, resolveInstallmentNextDueDateAfterEdit } from '../../../services/financeService';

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
  if (!/^\d{4}-\d{2}-\d{2}$/.test((firstDueDate || '').trim())) {
    return 'missing-first-due-date';
  }
  if (downPayment > originalAmount) return 'down-exceeds-original';
  return null;
}

interface AddFinanceInstallmentModalProps {
  onClose: () => void;
  existingInstallment?: FinanceInstallment;
}

export const AddFinanceInstallmentModal: React.FC<AddFinanceInstallmentModalProps> = ({ onClose, existingInstallment }) => {
  const { _t, addFinanceInstallment, updateFinanceInstallment, addFinanceTransaction, financeCategories, financeAccounts } = useApp();

  const [name, setName] = useState(existingInstallment?.name || '');
  const [categoryId, setCategoryId] = useState(existingInstallment?.categoryId || (financeCategories.find(c => c.type === 'expense' && !c.deleted)?.id || ''));
  // Review19 #36: a NEW plan preselects only a live account — never a
  // suspended one the select does not list.
  const [accountId, setAccountId] = useState(existingInstallment?.accountId || defaultNewFinanceAccountId(financeAccounts));
  
  const [originalAmount, setOriginalAmount] = useState(existingInstallment?.originalAmount?.toString() || '');
  const [downPayment, setDownPayment] = useState(existingInstallment?.downPayment?.toString() || '0');
  const [totalInstallments, setTotalInstallments] = useState(existingInstallment?.totalInstallments?.toString() || '12');
  const [installmentAmount, setInstallmentAmount] = useState(existingInstallment?.installmentAmount?.toString() || '');
  
  const [frequency, setFrequency] = useState(existingInstallment?.frequency || 'monthly');
  const [firstDueDate, setFirstDueDate] = useState(existingInstallment?.firstDueDate || formatLocalDate());
  
  const [notes, setNotes] = useState(existingInstallment?.notes || '');
  const [notificationsEnabled, setNotificationsEnabled] = useState(existingInstallment?.notificationsEnabled !== false);
  // F16 (fourth-pass 2026-12-07): installment × count mismatch warning.
  const [amountWarning, setAmountWarning] = useState<null | { expected: number; remaining: number }>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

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
    a.id === accountId && !a.deleted && (a.isActive !== false || a.id === existingInstallment?.accountId));

  const handleSave = () => {
    if (!name.trim() || !originalAmount || !totalInstallments || !installmentAmount || !categoryId || !accountId || !accountSelectable) return;

    const orig = parseFloat(originalAmount);
    const down = parseFloat(downPayment) || 0;
    const count = parseInt(totalInstallments);
    const instAmt = parseFloat(installmentAmount);
    // S8-134: reject non-positive amounts/count and a negative down
    // payment — they invert balances and remaining-amount math.
    if (!(orig > 0) || !(instAmt > 0) || !(count >= 1) || !(down >= 0)) return;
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
    if (existingInstallment && count < (existingInstallment.paidInstallments || 0)) {
      setSaveError(_t(
        `عدد الأقساط لا يمكن أن يكون أقل من المدفوع بالفعل (${existingInstallment.paidInstallments || 0})`,
        `Installment count cannot be less than already paid (${existingInstallment.paidInstallments || 0})`,
        `Die Ratenanzahl kann nicht kleiner als die bereits bezahlten Raten sein (${existingInstallment.paidInstallments || 0})`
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
    // S8-134: same guard on the save-anyway path. #36: account too.
    if (!(orig > 0) || !(instAmt > 0) || !(count >= 1) || !(down >= 0) || !accountSelectable) return;
    // Review20 #11: save-anyway must not bypass these either.
    const blockReason = installmentSaveBlockReason(orig, down, firstDueDate);
    if (blockReason) {
      setAmountWarning(null);
      setSaveError(blockReason === 'down-exceeds-original'
        ? _t('المقدم أكبر من المبلغ الأصلي — صحّح أحد الرقمين قبل الحفظ', 'Down payment exceeds the original amount — fix one of the numbers before saving', 'Anzahlung übersteigt den Gesamtbetrag – bitte korrigieren')
        : _t('اختر تاريخ أول استحقاق قبل الحفظ', 'Pick the first due date before saving', 'Bitte das erste Fälligkeitsdatum wählen'));
      return;
    }
    if (existingInstallment) {
      // Review16 #4: count == paid (or nothing remaining) completes the
      // plan; raising the count above paid reactivates it. The modal
      // save-anyway path bypasses handleSave, so re-check here too.
      if (count < (existingInstallment.paidInstallments || 0)) {
        setSaveError(_t('عدد الأقساط أقل من المدفوع بالفعل', 'Installment count is less than already paid', 'Ratenanzahl kleiner als bereits bezahlt'));
        return;
      }
      const remainingAfterEdit = recomputeInstallmentRemainingAmount(orig, down, existingInstallment.paidInstallments || 0, instAmt);
      updateFinanceInstallment(existingInstallment.id, {
        name,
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
          : resolveInstallmentStatusAfterEdit(existingInstallment.paidInstallments || 0, count, remainingAfterEdit),
        frequency,
        firstDueDate,
        // Review17 #20: re-anchoring firstDueDate/frequency must move
        // nextDueDate too, or the plan stays overdue until paid.
        // Review21: reactivating a completed plan moves it too.
        nextDueDate: resolveInstallmentNextDueDateAfterEdit(
          existingInstallment, firstDueDate, frequency,
          existingInstallment.status === 'completed' && remainingAfterEdit > 0
        ),
        notes,
        notificationsEnabled
      });
      // Review16 #3 (edit path): changing the down payment books the
      // delta — extra down payment is an expense, a reduced one refunds.
      const downDelta = Math.round((down - (existingInstallment.downPayment || 0)) * 100) / 100;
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
        name,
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

  const filteredCategories = financeCategories.filter(c => !c.deleted && c.type === 'expense');
  const activeAccounts = financeAccounts.filter(a => !a.deleted && (a.isActive !== false || a.id === existingInstallment?.accountId)); // #2: inactive accounts take no new operations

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
