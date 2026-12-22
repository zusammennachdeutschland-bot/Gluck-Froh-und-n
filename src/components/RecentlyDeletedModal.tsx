import React, { useState, useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { Trash2, RefreshCw, X, AlertTriangle, Users, BookOpen, Calendar, User, Wallet } from 'lucide-react';
import { inAppConfirm } from '../shared/inAppDialog';
import { overlayInHiddenBranch } from '../shared/backNavigation';
import { normalizeDateToISO, parseHumanNumber } from '../utils/timeUtils';

// Review23 round27: padded duplicate trash ids double-counted,
// whitespace/boolean ids rendered, boolean payment money displayed
// as "true EGP", grouped/Arabic money displayed raw, a boolean
// deletedAt displayed as 1 Jan 1970.
export function selectTrashBucket(bucket: unknown): any[] {
  if (!Array.isArray(bucket)) return [];
  const seen = new Set<string>();
  return bucket.filter((e: any) => {
    if (!e || typeof e !== 'object' || !e.item || typeof e.item !== 'object') return false;
    if (typeof e.item.id !== 'string' && typeof e.item.id !== 'number') return false;
    const id = String(e.item.id).trim();
    if (!id || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

export function trashPaymentMoneyDisplay(item: any): { paid: number; due: number; status: string } {
  const money = (v: unknown) => {
    const n = parseHumanNumber(v);
    return Number.isFinite(n) && n > 0 ? n : 0;
  };
  return {
    paid: money(item?.amountPaid),
    due: money(item?.amountDue),
    status: ({ 'مدفوعة': 'paid', 'مدفوع': 'paid', 'معلق': 'pending', 'جزئي': 'partial', 'معفي': 'exempted', 'معفية': 'exempted' } as Record<string,string>)[String(item?.status || '').trim().toLowerCase().replace(/[\s-]+/g, '_')] || (typeof item?.status === 'string' ? item.status.trim().toLowerCase() : ''), // R36
  };
}

export function formatTrashDeletedAt(deletedAt: unknown, unknownLabel: string): string {
  let d: Date | null = null;
  if (typeof deletedAt === 'number' && Number.isFinite(deletedAt) && deletedAt > 0) {
    // R36: seconds-epoch read as Jan 1970; future stamp is poison.
    d = new Date(deletedAt >= 1e9 && deletedAt < 1e11 ? deletedAt * 1000 : deletedAt);
  } else if (typeof deletedAt === 'string' && deletedAt.trim()
    && !['0', 'false', 'null', 'undefined'].includes(deletedAt.trim().toLowerCase())) {
    const iso = normalizeDateToISO(deletedAt.trim());
    d = iso ? new Date(`${iso}T12:00:00`) : new Date(deletedAt);
  }
  return !d || Number.isNaN(d.getTime()) || d.getTime() > Date.now() + 86400000 ? unknownLabel : d.toLocaleDateString(); // R36 future poison
}

export const RecentlyDeletedModal: React.FC = () => {
  const { 
    isRecentlyDeletedModalOpen, 
    setIsRecentlyDeletedModalOpen, 
    recentlyDeleted, 
    restoreItem, 
    permanentlyDeleteItem, 
    clearRecentlyDeleted,
    _t
  } = useApp();

  const rootRef = useRef<HTMLDivElement | null>(null);
  const [activeType, setActiveType] = useState<'all' | 'students' | 'groups' | 'lessons' | 'payments' | 'sets'>('all');
  // Team40: trash actions are guarded — double taps and
  // clear-vs-restore races cannot interleave.
  const [trashBusy, setTrashBusy] = useState(false);
  const trashBusyRef = useRef(false);
  const runTrashAction = async (fn: () => void) => {
    if (trashBusyRef.current) return;
    trashBusyRef.current = true;
    setTrashBusy(true);
    try {
      await Promise.resolve(fn());
    } finally {
      trashBusyRef.current = false;
      setTrashBusy(false);
    }
  };
  // Team40: corrupt trash (non-array buckets, entries without an
  // item/id, duplicate ids) must not crash the modal or inflate
  // counts — render only valid, deduped entries.
  const validBucket = selectTrashBucket;
  const trashStudents = validBucket(recentlyDeleted?.students);
  const trashGroups = validBucket(recentlyDeleted?.groups);
  const trashLessons = validBucket(recentlyDeleted?.lessons);
  const trashPayments = validBucket(recentlyDeleted?.payments);
  const trashSets = validBucket(recentlyDeleted?.sets);
  const formatDeletedAt = (deletedAt: unknown): string =>
    formatTrashDeletedAt(deletedAt, _t('تاريخ غير معروف', 'Unknown date', 'Unbekanntes Datum'));

  // S8-162: every individual permanent delete needs confirmation.
  const confirmPermanentDelete = async (type: 'student' | 'group' | 'lesson' | 'payment' | 'set', id: string, label: string) => {
    if (await inAppConfirm(_t(
      `حذف «${label}» نهائياً؟ لا يمكن التراجع عن هذا الإجراء.`,
      `Permanently delete "${label}"? This cannot be undone.`,
      `"${label}" endgültig löschen? Dies kann nicht rückgängig gemacht werden.`
    ))) {
      await runTrashAction(() => permanentlyDeleteItem(type, id));
    }
  };

  // Handle Escape key
  useEffect(() => {
    if (!isRecentlyDeletedModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        // Pass9 P3-2: hidden behind a drill-in page — Escape steps
        // the page back and reveals this modal intact.
        if (rootRef.current && overlayInHiddenBranch(rootRef.current)) return;
        setIsRecentlyDeletedModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isRecentlyDeletedModalOpen, setIsRecentlyDeletedModalOpen]);

  if (!isRecentlyDeletedModalOpen) return null;

  const totalCount = trashStudents.length + trashGroups.length + trashLessons.length + trashPayments.length + trashSets.length;

  return (
    <div ref={rootRef} className="fixed inset-0 z-50 flex items-end sm:items-center justify-center pt-[max(24px,env(safe-area-inset-top,24px))] bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200 p-0 sm:p-4 pb-0">
      <div role="dialog" aria-modal="true" aria-label={_t('سلة المحذوفات', 'Recently Deleted', 'Zuletzt gelöscht')} 
        className="w-full max-w-2xl bg-surface dark:bg-slate-800 rounded-t-[28px] sm:rounded-2xl shadow-2xl border border-surface-border dark:border-surface-border-soft overflow-hidden flex flex-col max-h-[85dvh] pb-safe-bottom sm:pb-0"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-3.5 py-2.5 sm:px-6 sm:py-4 border-b border-surface-border dark:border-surface-border-soft bg-surface-hover/80 shrink-0">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <div className="p-1.5 sm:p-2.5 rounded-lg sm:rounded-xl bg-primary-soft dark:bg-primary-soft text-primary dark:text-primary shrink-0">
              <Trash2 className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-xs sm:text-base font-bold text-text-main truncate">
                {_t('سلة المحذوفات', 'Recently Deleted', 'Zuletzt gelöscht')} ({totalCount})
              </h3>
              <p className="text-[10px] sm:text-xs text-text-muted truncate hidden sm:block">
                {_t('استعادة العناصر المحذوفة أو حذفها بشكل نهائي', 'Restore deleted items or remove them permanently', 'Gelöschte Elemente wiederherstellen oder dauerhaft entfernen')}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {totalCount > 0 && (
              <button
                disabled={trashBusy}
                onClick={async () => {
                  if (await inAppConfirm(_t('هل تريد بالتأكيد إفراغ سلة المحذوفات نهائياً؟ لا يمكن التراجع عن هذا الإجراء.', 'Are you sure you want to permanently empty the trash? This cannot be undone.', 'Möchten Sie den Papierkorb wirklich leeren? Dies kann nicht rückgängig gemacht werden.'))) {
                    await runTrashAction(() => clearRecentlyDeleted());
                  }
                }}
                className="min-h-[44px] inline-flex items-center px-2 py-1 sm:px-3 sm:py-1.5 text-[10px] sm:text-xs font-semibold text-primary hover:text-primary dark:text-primary hover:bg-primary-soft dark:hover:bg-primary-soft rounded-md sm:rounded-lg transition shrink-0"
              >
                {_t('إفراغ السلة', 'Empty Trash', 'Papierkorb leeren')}
              </button>
            )}
            <button
              onClick={() => setIsRecentlyDeletedModalOpen(false)}
              className="min-w-[44px] min-h-[44px] -my-1.5 inline-flex items-center justify-center rounded-lg text-text-muted/70 hover:text-slate-600 dark:hover:text-primary hover:bg-slate-200 dark:hover:bg-slate-700 transition shrink-0"
            >
              <X className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="flex items-center gap-1.5 sm:gap-2 px-3.5 py-2 sm:px-6 sm:py-3 border-b border-surface-border dark:border-surface-border-soft bg-background/50 dark:bg-surface/30 text-xs font-medium overflow-x-auto no-scrollbar shrink-0">
          <button
            onClick={() => setActiveType('all')}
            className={`min-h-[44px] inline-flex items-center px-3 py-1.5 rounded-lg transition ${
              activeType === 'all'
                ? 'bg-primary text-white font-semibold shadow-sm'
                : 'text-text-muted hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            {_t('الكل', 'All', 'Alle')} ({totalCount})
          </button>
          <button
            onClick={() => setActiveType('students')}
            className={`min-h-[44px] inline-flex items-center px-3 py-1.5 rounded-lg transition ${
              activeType === 'students'
                ? 'bg-primary text-white font-semibold shadow-sm'
                : 'text-text-muted hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            {_t('الطلاب', 'Students', 'Schüler')} ({trashStudents.length})
          </button>
          <button
            onClick={() => setActiveType('groups')}
            className={`min-h-[44px] inline-flex items-center px-3 py-1.5 rounded-lg transition ${
              activeType === 'groups'
                ? 'bg-primary text-white font-semibold shadow-sm'
                : 'text-text-muted hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            {_t('المجموعات', 'Groups', 'Gruppen')} ({trashGroups.length})
          </button>
          <button
            onClick={() => setActiveType('lessons')}
            className={`min-h-[44px] inline-flex items-center px-3 py-1.5 rounded-lg transition ${
              activeType === 'lessons'
                ? 'bg-primary text-white font-semibold shadow-sm'
                : 'text-text-muted hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            {_t('الحصص', 'Lessons', 'Lektionen')} ({trashLessons.length})
          </button>
          <button
            onClick={() => setActiveType('payments')}
            className={`min-h-[44px] inline-flex items-center px-3 py-1.5 rounded-lg transition ${
              activeType === 'payments'
                ? 'bg-primary text-white font-semibold shadow-sm'
                : 'text-text-muted hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            {_t('المدفوعات', 'Payments', 'Zahlungen')} ({trashPayments.length})
          </button>
          {/* M42 (2026-12-06): trashed learning sets */}
          <button
            onClick={() => setActiveType('sets')}
            className={`min-h-[44px] inline-flex items-center px-3 py-1.5 rounded-lg transition ${
              activeType === 'sets'
                ? 'bg-primary text-white font-semibold shadow-sm'
                : 'text-text-muted hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            {_t('المجموعات التعليمية', 'Learning sets', 'Lernsets')} ({trashSets.length})
          </button>
        </div>

        {/* Content List */}
        <div className="overflow-y-auto p-4 space-y-4 flex-1">
          {totalCount === 0 ? (
            <div className="py-12 text-center text-text-muted/70 dark:text-slate-500 space-y-2">
              <Trash2 className="w-10 h-10 mx-auto stroke-1 opacity-50" />
              <p className="text-sm font-medium">{_t('سلة المحذوفات فارغة', 'Trash is empty.', 'Der Papierkorb ist leer.')}</p>
              <p className="text-xs text-text-muted/70">{_t('العناصر المحذوفة تظهر هنا ويمكنك استعادتها بأي وقت.', 'Deleted items appear here and can be restored.', 'Gelöschte Elemente erscheinen hier und können wiederhergestellt werden.')}</p>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Students */}
              {(activeType === 'all' || activeType === 'students') && trashStudents.map(({ item, deletedAt }) => (
                <div 
                  key={item.id} 
                  className="p-3.5 bg-background/50 rounded-xl border border-surface-border dark:border-surface-border-soft flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-primary-soft dark:bg-primary-soft/40 text-primary dark:text-primary flex items-center justify-center font-bold text-xs shrink-0 active:scale-95 transition-all hover:bg-primary/20">
                      <User className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-text-main truncate">
                        {item.name} <span className="text-xs font-normal text-slate-500">({_t('طالب', 'Student', 'Schüler')})</span>
                      </p>
                      <p className="text-xs text-text-muted/70">
                        {_t('حُذف بتاريخ', 'Deleted on', 'Gelöscht am')} {formatDeletedAt(deletedAt)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => runTrashAction(() => restoreItem('student', item.id))} disabled={trashBusy}
                      className="min-h-[44px] px-3 py-1.5 bg-primary-soft dark:bg-primary-soft text-primary dark:text-primary hover:bg-primary-soft dark:hover:bg-primary-soft text-xs font-semibold rounded-lg flex items-center gap-1.5 transition"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      {_t('استعادة', 'Restore', 'Wiederherstellen')}
                    </button>
                    <button
                      disabled={trashBusy} onClick={() => confirmPermanentDelete('student', item.id, item.name)}
                      className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-1.5 text-text-muted/70 hover:text-primary dark:hover:text-primary rounded-lg transition"
                      title={_t('حذف نهائي', 'Delete permanently', 'Endgültig löschen')}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}

              {/* Groups */}
              {(activeType === 'all' || activeType === 'groups') && trashGroups.map(({ item, deletedAt }) => (
                <div 
                  key={item.id} 
                  className="p-3.5 bg-background/50 rounded-xl border border-surface-border dark:border-surface-border-soft flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-primary-soft dark:bg-primary-soft text-primary dark:text-primary flex items-center justify-center font-bold text-xs shrink-0">
                      <Users className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-text-main truncate">
                        {item.name} <span className="text-xs font-normal text-slate-500">({_t('مجموعة', 'Group', 'Gruppe')})</span>
                      </p>
                      <p className="text-xs text-text-muted/70">
                        {_t('حُذف بتاريخ', 'Deleted on', 'Gelöscht am')} {formatDeletedAt(deletedAt)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => runTrashAction(() => restoreItem('group', item.id))} disabled={trashBusy}
                      className="min-h-[44px] px-3 py-1.5 bg-primary-soft dark:bg-primary-soft text-primary dark:text-primary hover:bg-primary-soft dark:hover:bg-primary-soft text-xs font-semibold rounded-lg flex items-center gap-1.5 transition"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      {_t('استعادة', 'Restore', 'Wiederherstellen')}
                    </button>
                    <button
                      disabled={trashBusy} onClick={() => confirmPermanentDelete('group', item.id, item.name)}
                      className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-1.5 text-text-muted/70 hover:text-primary dark:hover:text-primary rounded-lg transition"
                      title={_t('حذف نهائي', 'Delete permanently', 'Endgültig löschen')}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}

              {/* Lessons */}
              {(activeType === 'all' || activeType === 'lessons') && trashLessons.map(({ item, deletedAt }) => (
                <div 
                  key={item.id} 
                  className="p-3.5 bg-background/50 rounded-xl border border-surface-border dark:border-surface-border-soft flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-primary-soft dark:bg-primary-soft text-primary dark:text-primary flex items-center justify-center font-bold text-xs shrink-0">
                      <Calendar className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-text-main truncate">
                        {item.title} <span className="text-xs font-normal text-slate-500">({item.date})</span>
                      </p>
                      <p className="text-xs text-text-muted/70">
                        {_t('حُذف بتاريخ', 'Deleted on', 'Gelöscht am')} {formatDeletedAt(deletedAt)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => runTrashAction(() => restoreItem('lesson', item.id))} disabled={trashBusy}
                      className="min-h-[44px] px-3 py-1.5 bg-primary-soft dark:bg-primary-soft text-primary dark:text-primary hover:bg-primary-soft dark:hover:bg-primary-soft text-xs font-semibold rounded-lg flex items-center gap-1.5 transition"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      {_t('استعادة', 'Restore', 'Wiederherstellen')}
                    </button>
                    <button
                      disabled={trashBusy} onClick={() => confirmPermanentDelete('lesson', item.id, item.title)}
                      className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-1.5 text-text-muted/70 hover:text-primary dark:hover:text-primary rounded-lg transition"
                      title={_t('حذف نهائي', 'Delete permanently', 'Endgültig löschen')}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
              {/* Payments — H12 (2026-12-06): payment records wiped by a
                  group cascade land in the trash so they can be restored
                  with the group (or on their own). */}
              {(activeType === 'all' || activeType === 'payments') && trashPayments.map(({ item, deletedAt }) => (
                <div
                  key={item.id}
                  className="p-3.5 bg-background/50 rounded-xl border border-surface-border dark:border-surface-border-soft flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-primary-soft dark:bg-primary-soft text-primary dark:text-primary flex items-center justify-center font-bold text-xs shrink-0">
                      <Wallet className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-text-main truncate">
                        {item.studentName} <span className="text-xs font-normal text-slate-500">({item.groupName || _t('دفعة', 'Payment', 'Zahlung')})</span>
                      </p>
                      <p className="text-xs text-text-muted/70">
                        {_t('حُذف بتاريخ', 'Deleted on', 'Gelöscht am')} {formatDeletedAt(deletedAt)} · {trashPaymentMoneyDisplay(item).paid}/{trashPaymentMoneyDisplay(item).due} EGP · {trashPaymentMoneyDisplay(item).status}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => runTrashAction(() => restoreItem('payment', item.id))} disabled={trashBusy}
                      className="min-h-[44px] px-3 py-1.5 bg-primary-soft dark:bg-primary-soft text-primary dark:text-primary hover:bg-primary-soft dark:hover:bg-primary-soft text-xs font-semibold rounded-lg flex items-center gap-1.5 transition"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      {_t('استعادة', 'Restore', 'Wiederherstellen')}
                    </button>
                    <button
                      disabled={trashBusy} onClick={() => confirmPermanentDelete('payment', item.id, item.studentName)}
                      className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-1.5 text-text-muted/70 hover:text-primary dark:hover:text-primary rounded-lg transition"
                      title={_t('حذف نهائي', 'Delete permanently', 'Endgültig löschen')}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}

              {/* M42 (2026-12-06): Learning sets */}
              {(activeType === 'all' || activeType === 'sets') && trashSets.map(({ item, deletedAt }) => (
                <div
                  key={item.id}
                  className="p-3.5 bg-background/50 rounded-xl border border-surface-border dark:border-surface-border-soft flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-primary-soft dark:bg-primary-soft text-primary dark:text-primary flex items-center justify-center font-bold text-xs shrink-0">
                      <BookOpen className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-text-main truncate">
                        {item.title} <span className="text-xs font-normal text-slate-500">({_t('مجموعة تعليمية', 'Learning set', 'Lernset')})</span>
                      </p>
                      <p className="text-xs text-text-muted/70">
                        {_t('حُذف بتاريخ', 'Deleted on', 'Gelöscht am')} {formatDeletedAt(deletedAt)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => runTrashAction(() => restoreItem('set', item.id))} disabled={trashBusy}
                      className="min-h-[44px] px-3 py-1.5 bg-primary-soft dark:bg-primary-soft text-primary dark:text-primary hover:bg-primary-soft dark:hover:bg-primary-soft text-xs font-semibold rounded-lg flex items-center gap-1.5 transition"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      {_t('استعادة', 'Restore', 'Wiederherstellen')}
                    </button>
                    <button
                      disabled={trashBusy} onClick={() => confirmPermanentDelete('set', item.id, item.title)}
                      className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-1.5 text-text-muted/70 hover:text-primary dark:hover:text-primary rounded-lg transition"
                      title={_t('حذف نهائي', 'Delete permanently', 'Endgültig löschen')}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
