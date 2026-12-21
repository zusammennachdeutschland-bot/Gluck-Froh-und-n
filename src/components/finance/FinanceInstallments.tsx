import React, { useState, useMemo, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { Plus, CreditCard, CalendarDays, Wallet, AlertCircle, CheckCircle2, MoreVertical, Edit2, Trash2, Bell, Landmark, ShieldCheck } from 'lucide-react';
import { FinanceInstallment } from '../../types';
import { AddFinanceInstallmentModal } from './modals/AddFinanceInstallmentModal';
import { formatLocalDate, advanceDueDateByFrequency, fmtDate, fmtDateTime, normalizeDateToISO } from '../../utils/timeUtils';
import { calendarDayDiff, resolveFinanceAccountId, installmentBookAmount, monthlyCommitmentForInstallment, accountCurrencyOf, groupAmountsByCurrency, resolveInstallmentRemainingAmount } from '../../services/financeService';
import { inAppConfirm } from '../../shared/inAppDialog';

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


export const FinanceInstallments: React.FC = () => {
  const { 
    _t, financeInstallments, financeAccounts, addFinanceTransaction, 
    updateFinanceInstallment, deleteFinanceInstallment 
  } = useApp();
  
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingInstallment, setEditingInstallment] = useState<FinanceInstallment | undefined>();
  const [payingId, setPayingId] = useState<string | null>(null);
  const [selectedAccountId, setSelectedAccountId] = useState('');
  // M40 (2026-12-06): double-tap guard — ids being paid right now.
  const payingRef = useRef(new Set<string>());

  const activeInstallments = financeInstallments.filter(i => !isGone21(i));

  const handleMarkPaid = (inst: FinanceInstallment) => {
    // M40 (2026-12-06): read the freshest record from state — the card's
    // prop can be stale, and a completed plan must never be paid again.
    const freshest = financeInstallments.find(i => i.id === inst.id) || inst;
    const totalCount = money21(freshest.totalInstallments) || 1;
    const freshPaid = money21(freshest.paidInstallments);
    // Review 15 #3: remaining debt decides payability, not the stored
    // status/count — a completed plan edited up (remaining > 0, paid
    // already = total) must still be payable; a plan with nothing
    // left never is.
    const freshRemaining = resolveInstallmentRemainingAmount(freshest);
    if (freshRemaining <= 0) return;
    // M40: double-tap guard — two taps within 1.5s must not record the
    // same instalment twice.
    if (payingRef.current.has(inst.id)) return;
    payingRef.current.add(inst.id);
    setTimeout(() => payingRef.current.delete(inst.id), 1500);

    // M22 (2026-12-06): no explicit account → the DEFAULT cash account.
    // Review 2026-12-16 (#1/#6): resolve through the same helper the
    // select displays, so a deleted linked account pays from — and
    // shows — the default, never a hidden different account.
    const accId = resolveFinanceAccountId(selectedAccountId || freshest.accountId, financeAccounts);
    if (!accId) return;

    const instAmt = money21(freshest.installmentAmount);
    const paidCount = freshPaid;
    const remAmt = freshRemaining;
    const nextPaid = paidCount + 1;
    // F16 (fourth-pass 2026-12-07): the last installment settles the exact
    // remainder — never more (2 × 600 on a 1000 plan overpaid 200) and
    // never less (3 × 333.33 left 0.01 stranded on a completed plan). A
    // mid-plan payment never exceeds the remainder either.
    const bookAmt = installmentBookAmount(instAmt, remAmt, nextPaid >= totalCount && paidCount < totalCount);

    const todayStr = formatLocalDate();
    if (bookAmt > 0) {
      addFinanceTransaction({
        type: 'expense',
        amount: bookAmt,
        accountId: accId,
        categoryId: freshest.categoryId,
        date: todayStr,
        // N30 (third-pass 2026-12-07): real system marker — the transaction
        // list must not offer edit/delete on this tx.
        relatedInstallmentId: freshest.id,
        note: freshest.name + ' - ' + _t('قسط رقم', 'Installment #', 'Rate Nr.') + ' ' + (paidCount + 1)
      });
    }

    const remaining = Math.max(0, Math.round((remAmt - bookAmt) * 100) / 100);
    const newStatus = remaining === 0 ? 'completed' : 'active'; // #3: debt left = still active
    
    let nextDue = freshest.nextDueDate || freshest.firstDueDate || todayStr;
    if (newStatus === 'active') {
      // #7: anchor on the first due day so a Jan-31 plan returns to the
      // 31st after February instead of sticking to the 28th.
      // Review23 round3: a variant firstDueDate ("31.01.2026") lost
      // its anchor day, so the plan stuck to Feb's clamped 28th.
      const anchorIso = normalizeDateToISO(String(freshest.firstDueDate || ''));
      const anchorDay = anchorIso
        ? parseInt(anchorIso.substring(8, 10), 10) || undefined
        : undefined;
      nextDue = advanceDueDateByFrequency(nextDue, freshest.frequency, anchorDay);
    }

    updateFinanceInstallment(inst.id, {
      paidInstallments: nextPaid,
      remainingAmount: remaining,
      nextDueDate: nextDue,
      status: newStatus
    });

    setPayingId(null);
    // #1: the chosen account must not stick to the next plan's panel.
    setSelectedAccountId('');
  };

  const getStatus = (inst: FinanceInstallment) => {
    // #3: 'completed' only when nothing is left — legacy plans edited
    // up before the status fix carry remaining > 0 under 'completed'.
    const rem = resolveInstallmentRemainingAmount(inst);
    if (rem <= 0) return 'completed';
    const dueDateStr = inst.nextDueDate || inst.firstDueDate;
    if (!dueDateStr) return 'active';
    
    const diffDays = calendarDayDiff(dueDateStr) ?? Number.POSITIVE_INFINITY;
    
    if (diffDays < 0) return 'overdue';
    if (diffDays === 0) return 'today';
    if (diffDays <= 5) return 'soon';
    return 'active';
  };

  const summary = useMemo(() => {
    // Review 15 #4: EGP headline is EGP only; other currencies total
    // separately (no invented FX rate). #3: a plan with remaining
    // debt counts even under a stale 'completed' status.
    const remainingEntries: { currency: string; amount: number }[] = [];
    const monthlyEntries: { currency: string; amount: number }[] = [];
    let activeCount = 0;
    let dueSoonCount = 0;

    activeInstallments.forEach(inst => {
      const instAmt = money21(inst.installmentAmount);
      const remAmt = resolveInstallmentRemainingAmount(inst);
      if (remAmt <= 0) return;
      const currency = accountCurrencyOf(inst.accountId, financeAccounts);
      remainingEntries.push({ currency, amount: remAmt });
      // Review18 #19: the final remainder caps the commitment — a
      // 1000 installment with only 100 left commits 100 this month,
      // not 1000.
      monthlyEntries.push({ currency, amount: Math.min(monthlyCommitmentForInstallment(inst.frequency, instAmt), remAmt) });
      activeCount++;
      const status = getStatus(inst);
      if (status === 'soon' || status === 'today' || status === 'overdue') dueSoonCount++;
    });

    const remainingByCurrency = groupAmountsByCurrency(remainingEntries);
    const monthlyByCurrency = groupAmountsByCurrency(monthlyEntries);
    return {
      totalRemaining: remainingByCurrency.find(e => e.currency === 'EGP')?.total || 0,
      otherRemaining: remainingByCurrency.filter(e => e.currency !== 'EGP' && e.total !== 0),
      monthlyCommitment: monthlyByCurrency.find(e => e.currency === 'EGP')?.total || 0,
      otherMonthly: monthlyByCurrency.filter(e => e.currency !== 'EGP' && e.total !== 0),
      activeCount, dueSoonCount
    };
  }, [activeInstallments, financeAccounts]);

  return (
    <div className="space-y-3 pb-8 animate-in fade-in">
      
      {/* Summary Header */}
      <div className="bg-surface border border-surface-border rounded-xl p-3 sm:p-3.5 shadow-2xs">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5 mb-1">
              <CreditCard className="w-3.5 h-3.5 text-primary" />
              <h3 className="text-xs font-black uppercase tracking-wider text-text-main">
                {_t('الأقساط والالتزامات المالية', 'Installments & Debt', 'Raten & Schulden')}
              </h3>
            </div>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span className="text-xl sm:text-2xl font-black text-rose-500 tracking-tight font-sans">
                {summary.totalRemaining.toLocaleString('en-US')}
              </span>
              <span className="text-xs font-bold text-text-muted">EGP</span>
              <span className="text-[10px] text-text-muted">
                ({_t('المتبقي', 'Remaining', 'Verbleibend')})
              </span>
            </div>
            {summary.otherRemaining.map(entry => (
              <div key={entry.currency} className="text-[11px] font-bold text-text-muted font-sans">
                + {entry.total.toLocaleString('en-US')} {entry.currency}
              </div>
            ))}
          </div>

          <button 
            onClick={() => {
              setEditingInstallment(undefined);
              setIsAddModalOpen(true);
            }}
            className="min-h-11 px-3 py-1.5 bg-primary text-white rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1 shadow-2xs hover:bg-primary-hover cursor-pointer shrink-0 active:scale-95"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{_t('إضافة قسط', 'Add Installment', 'Rate hinzufügen')}</span>
          </button>
        </div>

        {/* Mini stats badges */}
        <div className="grid grid-cols-3 gap-2 mt-2.5 pt-2.5 border-t border-surface-border text-center">
          <div>
            <span className="text-[10px] text-text-muted block font-medium">{_t('أقساط جارية', 'Active', 'Aktive')}</span>
            <p className="font-black text-xs sm:text-sm text-text-main mt-0.5">{summary.activeCount}</p>
          </div>
          <div>
            <span className="text-[10px] text-text-muted block font-medium">{_t('التزام شهري', 'Monthly', 'Monatlich')}</span>
            <p className="font-black text-xs sm:text-sm text-text-main mt-0.5">{summary.monthlyCommitment.toLocaleString('en-US')} <span className="text-[10px] text-text-muted font-normal">EGP</span></p>
            {summary.otherMonthly.map(entry => (
              <p key={entry.currency} className="text-[10px] font-bold text-text-muted font-sans">+ {entry.total.toLocaleString('en-US')} {entry.currency}</p>
            ))}
          </div>
          <div>
            <span className="text-[10px] text-text-muted block font-medium">{_t('مستحق قريباً', 'Due Soon', 'Bald fällig')}</span>
            <p className={`font-black text-xs sm:text-sm mt-0.5 ${summary.dueSoonCount > 0 ? 'text-amber-500' : 'text-text-main'}`}>{summary.dueSoonCount}</p>
          </div>
        </div>
      </div>

      {/* Installment Cards List */}
      <div className="space-y-2">
        {activeInstallments.sort((a,b) => {
           const aDone = getStatus(a) === 'completed';
           const bDone = getStatus(b) === 'completed';
           if (aDone && !bDone) return 1;
           if (!aDone && bDone) return -1;
           return 0;
        }).map(inst => {
          const status = getStatus(inst);
          const origAmt = money21(inst.originalAmount);
          const instAmt = money21(inst.installmentAmount);
          const paidCount = money21(inst.paidInstallments);
          const totalCount = money21(inst.totalInstallments) || 1;
          const remAmt = resolveInstallmentRemainingAmount(inst);
          const paidAmt = Math.max(0, origAmt - remAmt);

          const progress = totalCount > 0 ? Math.min(100, Math.max(0, Math.round((paidCount / totalCount) * 100))) : 0;
          
          return (
            <div 
              key={inst.id} 
              className={`bg-surface border border-surface-border rounded-xl p-3 shadow-2xs relative transition-all ${
                status === 'completed' ? 'opacity-60 grayscale-[40%]' : 'hover:border-primary/40'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2.5">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-surface-hover text-primary flex items-center justify-center font-bold shrink-0">
                    <CreditCard className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="font-bold text-xs sm:text-sm text-text-main flex items-center gap-1.5">
                      {inst.name}
                      {isActive21(inst.notificationsEnabled) && status !== 'completed' && <Bell className="w-3 h-3 text-primary opacity-80" />}
                    </h4>
                    <p className="text-[10px] text-text-muted font-mono">
                      {paidCount} / {totalCount} {_t('أقساط مسددة', 'paid', 'bezahlt')} • {accountCurrencyOf(inst.accountId, financeAccounts)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 self-end sm:self-auto">
                  {status === 'overdue' && (
                    <span className="bg-rose-500/10 text-rose-600 dark:text-rose-400 px-2 py-0.5 rounded-full text-[10px] font-bold flex items-center gap-1 border border-rose-500/20">
                      <AlertCircle className="w-3 h-3" /> {_t('متأخر', 'Overdue', 'Überfällig')}
                    </span>
                  )}
                  {status === 'completed' && (
                    <span className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 px-2 py-0.5 rounded-full text-[10px] font-bold flex items-center gap-1 border border-emerald-500/20">
                      <CheckCircle2 className="w-3 h-3" /> {_t('مكتمل', 'Completed', 'Erledigt')}
                    </span>
                  )}
                  {(status === 'today' || status === 'soon') && (
                    <span className="bg-amber-500/10 text-amber-600 dark:text-amber-400 px-2 py-0.5 rounded-full text-[10px] font-bold flex items-center gap-1 border border-amber-500/20">
                      <CalendarDays className="w-3 h-3" /> {_t('قريباً', 'Due Soon', 'Bald fällig')}
                    </span>
                  )}
                </div>
              </div>

              {/* Financial Metrics Grid */}
              <div className="grid grid-cols-4 gap-1.5 sm:gap-2 mb-2.5 py-1.5 px-2 bg-surface-hover/50 rounded-lg text-center">
                <div>
                  <span className="text-[9px] text-text-muted block">{_t('الأصلي', 'Total', 'Total')}</span>
                  <p className="font-bold text-xs text-text-main font-sans mt-0.5">{origAmt.toLocaleString('en-US')}</p>
                </div>
                <div>
                  <span className="text-[9px] text-text-muted block">{_t('المدفوع', 'Paid', 'Bezahlt')}</span>
                  <p className="font-bold text-xs text-emerald-500 font-sans mt-0.5">{paidAmt.toLocaleString('en-US')}</p>
                </div>
                <div>
                  <span className="text-[9px] text-text-muted block">{_t('المتبقي', 'Left', 'Rest')}</span>
                  <p className="font-bold text-xs text-rose-500 font-sans mt-0.5">{remAmt.toLocaleString('en-US')}</p>
                </div>
                <div>
                  <span className="text-[9px] text-text-muted block">{_t('القسط', 'Rate', 'Rate')}</span>
                  <p className="font-bold text-xs text-primary font-sans mt-0.5">{instAmt.toLocaleString('en-US')}</p>
                </div>
              </div>

              {/* Progress Bar */}
              <div className="mb-2">
                <div className="flex justify-between text-[10px] font-bold mb-1">
                  <span className="text-text-muted">{_t('نسبة السداد', 'Progress', 'Fortschritt')}</span>
                  <span className="text-primary font-mono">{progress}%</span>
                </div>
                <div className="h-1.5 w-full bg-surface-hover rounded-full overflow-hidden">
                  <div 
                    className="h-full bg-primary rounded-full transition-all duration-700"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              </div>

              {/* Bottom Actions */}
              <div className="flex flex-wrap items-center justify-between gap-1 border-t border-surface-border pt-2">
                <div className="text-[10px] text-text-muted">
                  {status !== 'completed' && (inst.nextDueDate || inst.firstDueDate) && (
                    <div className="flex items-center gap-1">
                      <CalendarDays className="w-3 h-3 text-text-muted" />
                      <span>{_t('الاستحقاق:', 'Due:', 'Fällig:')} {fmtDate(inst.nextDueDate || inst.firstDueDate)}</span>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  <button 
                    onClick={() => { setEditingInstallment(inst); setIsAddModalOpen(true); }}
                    className="w-11 h-11 shrink-0 flex items-center justify-center text-text-muted hover:text-text-main hover:bg-surface-hover rounded-lg transition-colors cursor-pointer"
                    title={_t('تعديل', 'Edit', 'Bearbeiten')}
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                  <button 
                    onClick={async () => {
                      // Team14: deleting a plan with debt left erases
                      // it from tracking — name the remainder first.
                      const message = remAmt > 0
                        ? _t(`المتبقي على هذا القسط ${remAmt.toLocaleString('en-US')} ${accountCurrencyOf(inst.accountId, financeAccounts)} — حذفه سيمسح هذا الدين من التتبع. تأكيد الحذف؟`, `This plan still has ${remAmt.toLocaleString('en-US')} ${accountCurrencyOf(inst.accountId, financeAccounts)} remaining — deleting removes that debt from tracking. Confirm deletion?`, `Restbetrag ${remAmt.toLocaleString('en-US')} ${accountCurrencyOf(inst.accountId, financeAccounts)} wird mitgelöscht. Löschen bestätigen?`)
                        : _t('تأكيد حذف هذا القسط؟', 'Confirm deletion?', 'Löschen bestätigen?');
                      if (await inAppConfirm(message)) {
                        deleteFinanceInstallment(inst.id);
                      }
                    }}
                    className="w-11 h-11 shrink-0 flex items-center justify-center text-rose-500 hover:bg-rose-500/10 rounded-lg transition-colors cursor-pointer"
                    title={_t('حذف', 'Delete', 'Löschen')}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                  {remAmt > 0 && (
                    <button
                      onClick={() => { setSelectedAccountId(''); setPayingId(inst.id); }}
                      className="bg-primary hover:bg-primary-hover text-white text-[11px] font-bold px-3 min-h-11 rounded-lg transition-all shadow-2xs cursor-pointer active:scale-95 ml-1"
                    >
                      {_t('دفع القسط', 'Pay Rate', 'Zahlen')}
                    </button>
                  )}
                </div>
              </div>

              {/* Payment Confirmation Inline Panel */}
              {payingId === inst.id && (
                <div className="absolute inset-0 bg-surface/95 backdrop-blur-sm rounded-xl p-3 flex flex-col justify-center border border-primary/30 z-10 animate-in fade-in zoom-in-95">
                  <h4 className="font-bold text-center text-text-main text-xs mb-2">
                    {_t('تأكيد سداد القسط', 'Confirm Installment Payment', 'Ratenzahlung bestätigen')}
                    {/* Review19 #9: show what will actually be booked
                        (the capped remainder, e.g. 100 of a 1000
                        installment), never the nominal installment. */}
                    <span className="block text-sm text-primary font-black mt-0.5 font-sans">{installmentBookAmount(instAmt, remAmt, paidCount + 1 >= totalCount && paidCount < totalCount).toLocaleString('en-US')} {accountCurrencyOf(inst.accountId, financeAccounts)}</span>
                  </h4>
                  <div className="mb-2 max-w-xs mx-auto w-full">
                    <label className="block text-[10px] text-text-muted mb-0.5">{_t('حساب السحب', 'Deduct from Account', 'Konto')}</label>
                    <select
                      value={resolveFinanceAccountId(selectedAccountId || inst.accountId, financeAccounts)}
                      onChange={e => setSelectedAccountId(e.target.value)}
                      className="w-full min-h-11 px-2 py-1 bg-surface border border-surface-border rounded-lg text-xs font-bold focus:ring-1 focus:ring-primary outline-none"
                    >
                      {financeAccounts.filter(a => !isGone21(a) && (isActive21(a.isActive) || a.id === inst.accountId)).map(acc => (
                        <option key={acc.id} value={acc.id}>{acc.name} ({acc.currentBalance.toLocaleString('en-US')} {acc.currency})</option>
                      ))}
                    </select>
                  </div>
                  <div className="flex gap-1.5 max-w-xs mx-auto w-full">
                    <button
                      onClick={() => { setPayingId(null); setSelectedAccountId(''); }}
                      className="flex-1 min-h-11 py-1 bg-surface-hover hover:bg-surface-border text-text-main rounded-lg text-xs font-bold transition-colors cursor-pointer"
                    >
                      {_t('إلغاء', 'Cancel', 'Abbrechen')}
                    </button>
                    <button 
                      onClick={() => handleMarkPaid(inst)}
                      className="flex-1 min-h-11 py-1 bg-primary hover:bg-primary-hover text-white rounded-lg text-xs font-bold shadow-2xs transition-all cursor-pointer"
                    >
                      {_t('تأكيد السداد', 'Confirm Payment', 'Zahlung bestätigen')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
        
        {activeInstallments.length === 0 && (
          <div className="text-center py-8 bg-surface border border-surface-border border-dashed rounded-xl">
            <CreditCard className="w-8 h-8 text-text-muted mx-auto mb-2 opacity-40" />
            <p className="text-text-main font-bold text-xs">{_t('لا توجد أقساط مسجلة', 'No installments', 'Keine Raten')}</p>
            <p className="text-text-muted text-[10px] mt-0.5">{_t('أضف أول قسط أو التزام مالي للمتابعة التلقائية.', 'Add your first installment plan for tracking.', 'Fügen Sie Ihre erste Rate hinzu.')}</p>
          </div>
        )}
      </div>

      {isAddModalOpen && (
        <AddFinanceInstallmentModal 
          onClose={() => setIsAddModalOpen(false)}
          existingInstallment={editingInstallment}
        />
      )}
    </div>
  );
};
