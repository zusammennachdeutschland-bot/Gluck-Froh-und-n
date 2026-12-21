import React, { useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { calculateDuePaymentCycles, isGroupMissingPricing } from '../utils/paymentUtils';
import { summarizeDueCyclesForBanner } from '../utils/moneyUi20261215';
import { AlertTriangle, ChevronRight, Wallet } from 'lucide-react';

// Review23 round26: variant deleted/archived spellings read
// canonically — a deleted:'false' unpriced group must warn, an
// archived/deleted one must not (it doesn't exist), duplicates once.
const TOK35: Record<string, string> = { 'مدفوع': 'paid', 'معلق': 'pending', 'جزئي': 'partial', 'معفي': 'exempted', 'معفى': 'exempted', 'إعفاء': 'exemption', 'غير مدفوع': 'not_paid', 'مكتملة': 'completed', 'مكتمل': 'completed', 'ملغاة': 'cancelled', 'ملغية': 'cancelled', 'مجدولة': 'scheduled', 'جارية': 'in_progress', 'حاضر': 'present', 'غائب': 'absent', 'متأخر': 'late', 'أونلاين': 'online', 'اونلاين': 'online', 'حضوري': 'offline', 'محذوف': 'deleted', 'مؤرشف': 'archived', 'مصروف': 'expense', 'مصروفات': 'expense', 'دخل': 'income', 'تحويل': 'transfer', 'نقدي': 'cash', 'كاش': 'cash', 'بنك': 'bank', 'محفظة': 'wallet', 'استثمار': 'investment', 'شهري': 'monthly', 'أسبوعي': 'weekly', 'سنوي': 'yearly', 'يومي': 'daily', 'باقة': 'package', 'بالحصة': 'per_lesson', canceled: 'cancelled' };
const normTok26 = (v: unknown): string => { const t = typeof v === 'string' ? v.trim().toLowerCase() : ''; return TOK35[t] || t; }; // R35 Arabic/synonym tokens
// R32: 'on'/'y'/'1'/نعم flags + archivedAt/Arabic-status tombstones.
const flag26 = (v: unknown): boolean => v === true || v === 1 || ['true', 'yes', 'on', 'y', '1', 'نعم'].includes(normTok26(v));
const trimId26 = (v: unknown): string => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());
const isGone26 = (e: any): boolean => Boolean(e) && (
  flag26(e.deleted) || flag26(e.isDeleted)
  || (typeof e.deletedAt === 'string' && e.deletedAt.trim() !== '' && !['false', 'no', '0'].includes(normTok26(e.deletedAt)))
  || (typeof e.deletedAt === 'number' && e.deletedAt > 0)
  || ['deleted', 'archived', 'محذوف', 'مؤرشف'].includes(normTok26(e.status))
  || (typeof e.archivedAt === 'string' && e.archivedAt.trim() !== '' && !['false', 'no', '0'].includes(normTok26(e.archivedAt)))
  || (typeof e.archivedAt === 'number' && e.archivedAt > 0)
  || flag26(e.archived) || flag26(e.isArchived));

export function selectMissingPricingGroups(groups: any[]): any[] {
  const seen = new Set<string>(); const out: any[] = [];
  for (const g of groups || []) {
    if (!g || isGone26(g) || !isGroupMissingPricing(g)) continue;
    const id = trimId26(g.id);
    if (id) { if (seen.has(id)) continue; seen.add(id); }
    out.push(g);
  }
  return out;
}

export const PaymentAlertsCard: React.FC = () => {
  const { students, groups, lessons, payments, profile, language, setActiveTab, t } = useApp();

  // Helper for inline translations
  

  const dueCycles = useMemo(() => {
    return calculateDuePaymentCycles(students, groups, lessons, payments);
  }, [students, groups, lessons, payments]);

  // Groups with NO price at all: the pricing math returns 0 for them (never
  // an invented number since push2), so their cycles never appear in the due
  // list — they need a visible warning so the teacher sets the price.
  // Never show an invented number as if it were real.
  const pricingGroups = useMemo(() => selectMissingPricingGroups(groups || []), [groups]);

  // P2-18: partially-overlapping pending records share lessons —
  // count/sum only the not-yet-counted share, never double-count.
  const bannerSummary = useMemo(() => summarizeDueCyclesForBanner(dueCycles), [dueCycles]);
  const totalPendingAmount = bannerSummary.total;

  if (bannerSummary.count === 0 && pricingGroups.length === 0) {
    return null;
  }

  const currency = profile.currency || (t('auto_egp'));

  const pricingTitle =
    language === 'ar'
      ? 'مجموعات من غير سعر — راجع السعر'
      : language === 'de'
        ? 'Gruppen ohne Preis — bitte prüfen'
        : 'Groups without a price — please review';
  // P2-6 (re-review 2026-12-01): the old hint claimed the app assumed an
  // invented package price for a group without a price. Since push2 it
  // computes 0 and the cycle simply never appears in the due list — the
  // hint now says so.
  const pricingHint =
    language === 'ar'
      ? 'من غير سعر، البرنامج مش بيحسب أي مبلغ — والدورة مش هتظهر في المستحقات لحد ما تحدد سعر المجموعة من إعداداتها.'
      : language === 'de'
        ? 'Ohne Preis rechnet das Programm keinen Betrag — der Zyklus erscheint nicht in den fälligen Zahlungen, bis der Gruppenpreis gesetzt ist.'
        : 'Without a price the app charges nothing — the cycle won\'t appear in due payments until you set the group price.';

  return (
    <div className="space-y-2.5">
    {bannerSummary.count > 0 ? (
    <div className="bg-primary-soft dark:bg-primary-soft border border-primary-border dark:border-primary-border rounded-xl p-2.5 shadow-2xs transition-all font-sans">
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-primary/15 text-primary dark:text-primary flex items-center justify-center shrink-0 border border-primary-border/20">
            <Wallet className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-black text-primary dark:text-primary truncate">
                {t('payments_pending')}
              </span>
              <span className="text-[10px] font-extrabold bg-primary-soft dark:bg-primary-soft text-primary dark:text-primary px-1.5 py-0.2 rounded-full font-mono">
                {bannerSummary.count}
              </span>
            </div>
            <p className="text-[11px] font-black text-primary dark:text-primary font-mono mt-0.5">
              {totalPendingAmount.toLocaleString('en-US')} {currency} {t('payments_total_pending')}
            </p>
          </div>
        </div>

        <button
          onClick={() => setActiveTab('payments')}
          className="bg-primary hover:bg-primary-hover active:scale-95 text-primary-fg font-bold text-xs px-2.5 py-1.5 rounded-lg transition-all flex items-center gap-1 shrink-0 cursor-pointer shadow-xs"
        >
          <span>{t('open')}</span>
          <ChevronRight className="w-3 h-3" />
        </button>
      </div>
    </div>
    ) : null}
    {pricingGroups.length > 0 ? (
      <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl p-2.5 shadow-2xs font-sans">
        <div className="flex items-start gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-black text-amber-800 dark:text-amber-300">{pricingTitle}</p>
            <p className="text-[11px] font-bold text-amber-700 dark:text-amber-400 mt-0.5 leading-relaxed">{pricingHint}</p>
            <p className="text-[11px] font-black text-amber-800 dark:text-amber-300 mt-1">
              {pricingGroups.map((g) => g.name).join('، ')}
            </p>
          </div>
        </div>
      </div>
    ) : null}
    </div>
  );
};
