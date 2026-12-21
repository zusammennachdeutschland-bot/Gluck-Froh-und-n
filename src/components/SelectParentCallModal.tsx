import React from 'react';
import { Student } from '../types';
import { Phone, MessageCircle, X, User, Flame } from 'lucide-react';
import { buildWhatsAppUrl, openWhatsAppUrl, cleanPhoneNumberForTel, formatContactDisplay } from '../utils/phoneUtils';
import { isLiveActiveRecord } from '../utils/studentGroupGuards';

// Review23 round27: archived/deleted students were offered for
// call/WhatsApp, duplicates double-listed, a blank parentPhone
// blocked the recorded fallback, boolean/object phones became a
// callable "true"/"[object Object]".
export function selectParentCallStudents(students: Student[] | null | undefined): Student[] {
  const seen = new Set<string>();
  return (students || []).filter((st) => {
    if (!st || !isLiveActiveRecord(st)) return false;
    const key = typeof st.id === 'string' || typeof st.id === 'number' ? String(st.id).trim() : '';
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function resolveParentCallPhone(
  student: Student | null | undefined,
  contactMode: 'parent' | 'student'
): string {
  if (!student) return '';
  const candidates = contactMode === 'student'
    ? [(student as any).studentPhone, (student as any).studentUsername]
    : [(student as any).parentPhone, (student as any).phone, (student as any).parentUsername];
  for (const raw of candidates) {
    if (typeof raw === 'string' && raw.trim()) return raw.trim();
    if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return String(raw);
  }
  return '';
}

interface SelectParentCallModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  students: Student[];
  _t: (ar: string, en: string, de: string) => string;
  onStartWhatsAppQueue?: () => void;
  contactMode?: 'parent' | 'student';
}

export const SelectParentCallModal: React.FC<SelectParentCallModalProps> = ({
  isOpen,
  onClose,
  title,
  students,
  _t,
  onStartWhatsAppQueue,
  contactMode = 'parent'
}) => {
  const liveStudents = selectParentCallStudents(students);
  if (!isOpen) return null;

  const handleCall = (phone?: string) => {
    if (!phone) return;
    const clean = cleanPhoneNumberForTel(phone);
    if (clean) {
      window.open(`tel:${clean}`, '_self');
    }
  };

  const handleWhatsApp = (phone?: string) => {
    if (!phone || !phone.trim()) return;
    const url = buildWhatsAppUrl(phone);
    if (url && url !== 'https://wa.me/') {
      openWhatsAppUrl(url);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-200">
      <div role="dialog" aria-modal="true" aria-label={title} 
        className="bg-surface border border-surface-border rounded-2xl shadow-xl w-full max-w-md overflow-hidden flex flex-col max-h-[85vh] animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-surface-border bg-primary-soft/30">
          <div className="flex items-center gap-2 min-w-0">
            <Phone className="w-4 h-4 text-primary shrink-0" />
            <h3 className="text-sm font-black text-text-main truncate">
              {title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-1 rounded-lg text-text-muted hover:text-text-main hover:bg-surface-hover transition-colors cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {onStartWhatsAppQueue && liveStudents.length > 1 && (
          <div className="px-3.5 py-2 bg-emerald-500/10 border-b border-emerald-500/20 flex items-center justify-between gap-2 shrink-0">
            <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
              {_t(`إرسال تقارير ورسائل للجميع (${liveStudents.length})؟`, `Dispatch to all (${liveStudents.length})?`, `An alle senden?`)}
            </span>
            <button
              type="button"
              onClick={() => {
                onClose();
                onStartWhatsAppQueue();
              }}
              className="min-h-[44px] px-3 py-1 bg-primary hover:bg-primary-hover text-white rounded-lg text-xs font-black shadow-2xs flex items-center gap-1.5 transition-all cursor-pointer active:scale-95"
            >
              <Flame className="w-3.5 h-3.5 text-amber-300" />
              <span>{_t('طابور الإرسال ⚡', 'WhatsApp Queue ⚡', 'Warteschlange ⚡')}</span>
            </button>
          </div>
        )}

        {/* Modal Content - Student Contacts List */}
        <div className="p-3 overflow-y-auto space-y-2 divide-y divide-surface-border/50">
          {liveStudents.length === 0 ? (
            <p className="text-xs text-text-muted text-center py-4">
              {_t('لا يوجد طلاب مسجلون في هذه المجموعة', 'No students registered in this group', 'Keine Schüler in dieser Gruppe')}
            </p>
          ) : (
            liveStudents.map((st) => {
              const primaryPhone = resolveParentCallPhone(st, contactMode);
              const displayPhone = primaryPhone ? formatContactDisplay(primaryPhone) : '';

              return (
                <div key={st.id} className="pt-2 first:pt-0 flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5 text-primary shrink-0" />
                      <h4 className="text-xs font-bold text-text-main truncate">
                        {st.name}
                      </h4>
                    </div>
                    {contactMode === 'parent' && st.parentName && (
                      <p className="text-[11px] text-text-muted truncate mt-0.5">
                        {_t(`ولي الأمر: ${st.parentName}`, `Parent: ${st.parentName}`, `Elternteil: ${st.parentName}`)}
                      </p>
                    )}
                    {displayPhone ? (
                      <p className="text-[11px] font-mono font-medium text-primary dir-ltr text-right truncate mt-0.5">
                        {displayPhone}
                      </p>
                    ) : (
                      <p className="text-[10.5px] text-rose-500 italic mt-0.5">
                        {_t('لا يوجد رقم هاتف', 'No phone number', 'Keine Telefonnummer')}
                      </p>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={!primaryPhone}
                      onClick={() => handleCall(primaryPhone)}
                      className="flex items-center gap-1 px-2.5 min-h-[44px] rounded-lg bg-primary text-white hover:bg-primary-hover disabled:opacity-40 text-xs font-bold transition-all shadow-2xs cursor-pointer active:scale-95"
                      title={contactMode === 'student' ? _t('اتصال بالطالب', 'Call Student', 'Schüler anrufen') : _t('اتصال بولي الأمر', 'Call Parent', 'Anrufen')}
                    >
                      <Phone className="w-3.5 h-3.5" />
                      <span>{_t('اتصال', 'Call', 'Anrufen')}</span>
                    </button>
                    <button
                      type="button"
                      disabled={!primaryPhone}
                      onClick={() => handleWhatsApp(primaryPhone)}
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg bg-surface hover:bg-primary-soft text-text-muted hover:text-primary border border-surface-border hover:border-primary-border disabled:opacity-40 transition-all cursor-pointer active:scale-95"
                      title={_t('واتساب', 'WhatsApp', 'WhatsApp')}
                    >
                      <MessageCircle className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-3 border-t border-surface-border bg-surface-hover/30 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 min-h-[44px] text-xs font-bold rounded-xl border border-surface-border text-text-muted hover:text-text-main transition-colors cursor-pointer"
          >
            {_t('إغلاق', 'Close', 'Schließen')}
          </button>
        </div>
      </div>
    </div>
  );
};
