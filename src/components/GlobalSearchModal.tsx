import React, { useState, useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { Search, X, Users, BookOpen, Calendar, DollarSign, ArrowRight, User } from 'lucide-react';
import { normalizeSearchText, matchesSearchTokens } from '../utils/nameUtils';
import { normalizeDateToISO } from '../utils/timeUtils';
import { compareLessonsChronologically } from '../utils/lessonUtils';
import { deferUntilPagesClosed } from '../shared/deferredTabSwitch';
import { isDeletedRecord, isArchivedRecord, isLiveActiveRecord } from '../utils/studentGroupGuards';
import { overlayInHiddenBranch } from '../shared/backNavigation';

/**
 * Review18 #41: lessons/payments are capped at five results, so they
 * must be the NEWEST five — the unsorted filter returned the oldest
 * five in storage order and a recent lesson/payment never appeared.
 */
export function sortSearchLessonsNewestFirst<T extends { date?: string; time?: string }>(
  lessons: T[]
): T[] {
  // Fix165-L: comparator normalizes date AND 12h/non-padded time.
  return [...(lessons || [])].sort((a, b) => compareLessonsChronologically(b as any, a as any));
}

export function sortSearchPaymentsNewestFirst<
  T extends { paidDate?: string; dueDate?: string; createdAt?: string }
>(payments: T[]): T[] {
  // R23R25: variant dates ('21/12/2026', Arabic digits) and numeric
  // epoch createdAt sorted as junk text, burying the newest payment.
  const key = (p: T) => {
    const raw: any = p.paidDate || p.dueDate || p.createdAt || '';
    if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
      const d = new Date(raw);
      return Number.isFinite(d.getTime()) ? formatLocalDateKey25(d) : '';
    }
    return normalizeDateToISO(String(raw)) || '';
  };
  return [...(payments || [])].sort((a, b) => key(b).localeCompare(key(a)));
}
const formatLocalDateKey25 = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// R23R25: archived/deleted spelling variants were still found
// (archived = doesn't exist), deleted:'false' live rows were hidden,
// and duplicate sync rows took the five result slots. Variant
// paid/type labels and boolean amounts (invented 1 EGP) likewise.
const TOK35: Record<string, string> = { 'مدفوع': 'paid', 'معلق': 'pending', 'جزئي': 'partial', 'معفي': 'exempted', 'معفى': 'exempted', 'إعفاء': 'exemption', 'مكتملة': 'completed', 'ملغاة': 'cancelled', 'ملغية': 'cancelled', 'مجدولة': 'scheduled', 'جارية': 'in_progress', 'حاضر': 'present', 'غائب': 'absent', 'متأخر': 'late', 'أونلاين': 'online', 'اونلاين': 'online', 'حضوري': 'offline', 'محذوف': 'deleted', 'مؤرشف': 'archived', canceled: 'cancelled' };
const normTok25 = (v: unknown): string => { const t = typeof v === 'string' ? v.trim().toLowerCase() : ''; return TOK35[t] || t; }; // R35 Arabic/synonym tokens
export const searchPaymentIsPaid = (p: any): boolean => normTok25(p?.status) === 'paid';
export const searchGroupIsOnline = (g: any): boolean => normTok25(g?.type) === 'online';
export const searchPaymentAmount = (v: unknown): number => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v !== 'string') return 0;
  const latin = v.replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0))
    .replace(/,/g, '').trim();
  const n = Number(latin);
  return latin && Number.isFinite(n) ? n : 0;
};
const dedupeById25 = <T extends { id?: string }>(rows: T[]): T[] => {
  const seen = new Set<string>(); const out: T[] = [];
  for (const r of rows || []) {
    const id35 = typeof r?.id === 'string' ? r.id.trim() : ''; // R35 padded dup took result slots
    if (id35) { if (seen.has(id35)) continue; seen.add(id35); }
    out.push(r);
  }
  return out;
};
export function selectGlobalSearchMatches(
  data: { students?: any[]; groups?: any[]; lessons?: any[]; payments?: any[] },
  query: string,
): { students: any[]; groups: any[]; lessons: any[]; payments: any[] } {
  if (!normalizeSearchText(query || '')) return { students: [], groups: [], lessons: [], payments: [] };
  return {
    students: dedupeById25((data.students || []).filter((s: any) =>
      isLiveActiveRecord(s)
      && matchesSearchTokens([s.name, s.certificateName, s.parentName, s.studentPhone, s.parentPhone, s.grade], query))).slice(0, 5),
    groups: dedupeById25((data.groups || []).filter((g: any) =>
      isLiveActiveRecord(g) && matchesSearchTokens([g.name, g.grade], query))).slice(0, 5),
    lessons: dedupeById25(sortSearchLessonsNewestFirst((data.lessons || []).filter((l: any) =>
      !isDeletedRecord(l) && !isArchivedRecord(l) // R35 archived = doesn't exist
      && matchesSearchTokens([l.title, l.groupName, l.studentName, l.date], query)))).slice(0, 5),
    payments: dedupeById25(sortSearchPaymentsNewestFirst((data.payments || []).filter((p: any) =>
      !isDeletedRecord(p) && !isArchivedRecord(p) // R35 archived = doesn't exist
      && matchesSearchTokens([p.studentName, p.groupName, p.notes], query)))).slice(0, 5),
  };
}

export const GlobalSearchModal: React.FC = () => {
  const { 
    isGlobalSearchOpen, 
    setIsGlobalSearchOpen, 
    students, 
    groups, 
    lessons, 
    payments, 
    setActiveTab,
    openLessonControl,
    setGlobalSearchTarget,
    profile,
    _t
  } = useApp();

  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement | null>(null);

  // R15-36: Escape closes AND clears the query (it used to leave the old
  // search text behind for the next open).
  useEffect(() => {
    if (!isGlobalSearchOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        // Pass9 P3-2: hidden behind a drill-in page (lesson tap opened
        // over search) — Escape belongs to the page; reveal search
        // (and its query) intact instead of closing invisibly.
        if (rootRef.current && overlayInHiddenBranch(rootRef.current)) return;
        setIsGlobalSearchOpen(false);
        setQuery('');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isGlobalSearchOpen, setIsGlobalSearchOpen]);

  // Any other close path (tab switch, hardware back) also clears the query.
  useEffect(() => {
    if (!isGlobalSearchOpen) setQuery('');
  }, [isGlobalSearchOpen]);

  if (!isGlobalSearchOpen) return null;

  const q = normalizeSearchText(query);

  // Fix165-L: tokenised (every word, any field/order) + phone digit
  // equivalence, instead of whole-phrase substring of one field.
  const matched = selectGlobalSearchMatches({ students, groups, lessons, payments }, query);
  const matchedStudents = matched.students;
  const matchedGroups = matched.groups;
  const matchedLessons = matched.lessons;
  const matchedPayments = matched.payments;

  const totalResults = matchedStudents.length + matchedGroups.length + matchedLessons.length + matchedPayments.length;

  const handleClose = () => {
    setIsGlobalSearchOpen(false);
    setQuery('');
  };

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-label={_t('بحث شامل', 'Global search', 'Globale Suche')}
      data-dismissable
      className="fixed inset-0 z-50 flex items-start justify-center pt-[max(2rem,calc(env(safe-area-inset-top,24px)+1rem))] p-2 sm:px-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={handleClose}
    >
      <div 
        className="w-full max-w-2xl bg-surface dark:bg-slate-800 rounded-2xl sm:rounded-lg shadow-2xl border border-surface-border dark:border-surface-border-soft overflow-hidden flex flex-col max-h-[85vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Header Input */}
        <div className="relative flex items-center px-3 py-2.5 sm:px-4 sm:py-3.5 border-b border-surface-border dark:border-surface-border-soft">
          <Search className="w-4 h-4 sm:w-5 sm:h-5 text-text-muted/70 dark:text-slate-500 ms-1.5 me-2 sm:ms-2 sm:me-3 shrink-0" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
                        placeholder={_t('ابحث عن طالب أو مجموعة أو حصة أو دفعة...', 'Search student, group, lesson or payment...', 'Suchen nach Schüler, Gruppe, Lektion oder Zahlung...')}
            aria-label={_t('بحث شامل', 'Global search', 'Globale Suche')}
            autoFocus
            className="w-full bg-transparent text-text-main placeholder-slate-400 text-xs sm:text-sm focus:outline-none"
          />
          {query && (
            <button
              onClick={() => setQuery('')}
              aria-label={_t('مسح البحث', 'Clear search', 'Suche löschen')}
              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center p-1 rounded-full text-text-muted/70 hover:text-slate-600 dark:hover:text-primary shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <button
            onClick={handleClose}
            aria-label={_t('إغلاق البحث', 'Close search', 'Suche schließen')}
            className="ms-2 sm:ms-3 min-h-[44px] px-3 text-[10px] sm:text-xs font-medium text-slate-500 bg-slate-100 dark:bg-slate-700 dark:text-slate-300 rounded-md sm:rounded-lg hover:bg-slate-200 dark:hover:bg-slate-600 transition shrink-0"
          >
            ESC
          </button>
        </div>

        <div role="status" aria-live="polite" className="sr-only">
          {q ? _t(`${totalResults} نتيجة`, `${totalResults} result${totalResults === 1 ? '' : 's'}`, `${totalResults} Ergebnis${totalResults === 1 ? '' : 'se'}`) : ''}
        </div>
        {/* Results Container */}
        <div className="overflow-y-auto p-4 space-y-4 flex-1">
          {!q ? (
            <div className="py-12 text-center text-text-muted/70 dark:text-slate-500 space-y-2">
              <Search className="w-10 h-10 mx-auto stroke-1 opacity-50" />
              <p className="text-sm">{_t('اكتب اسم أو مجموعة أو تاريخ أو كلمة للبحث.', 'Type a name, group, date or keyword.', 'Geben Sie einen Namen, eine Gruppe, ein Datum oder ein Schlüsselwort ein.')}</p>
            </div>
          ) : totalResults === 0 ? (
            <div className="py-12 text-center text-text-muted">
              <p className="text-base font-medium">{_t(`لا توجد نتائج لـ "${query}"`, `No results for "${query}"`, `Keine Ergebnisse gefunden für "${query}"`)}</p>
              <p className="text-xs text-text-muted/70 mt-1">{_t('تأكد من الإملاء أو جرّب كلمة تانية.', 'Check the spelling or try another term.', 'Überprüfen Sie die Rechtschreibung oder versuchen Sie einen anderen Begriff.')}</p>
            </div>
          ) : (
            <>
              {/* Students Section */}
              {matchedStudents.length > 0 && (
                <div>
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-text-muted/70 dark:text-slate-500 mb-2">
                    <User className="w-3.5 h-3.5" />
                    {_t('الطلاب', 'Students', 'Schüler')} ({matchedStudents.length})
                  </div>
                  <div className="space-y-1.5">
                    {matchedStudents.map(student => (
                      <button
                        key={student.id}
                        onClick={() => {
                          // R15-36: open the student, not just the tab.
                          // Pass4 P2-2: defer target+tab together — under an open
                          // drill-in page the target was consumed invisibly.
                          deferUntilPagesClosed(() => {
                            setGlobalSearchTarget({ kind: 'student', id: student.id, nonce: Date.now() });
                            setActiveTab('students');
                          }, { kind: `search:student:${student.id}`, priority: 1, singleton: 'search' });
                          handleClose();
                        }}
                        className="w-full text-start min-h-[44px] p-3 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-700/50 transition flex items-center justify-between group"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-full bg-primary-soft dark:bg-primary-soft/40 text-primary dark:text-primary flex items-center justify-center font-bold text-sm active:scale-95 transition-all hover:bg-primary/20">
                            {(student.name || '').substring(0, 2).toUpperCase()}
                          </div>
                          <div>
                            <p className="text-sm font-semibold text-text-main group-hover:text-primary dark:group-hover:text-primary">
                              {student.name}
                            </p>
                            <p className="text-xs text-text-muted">
                              {student.grade} • {_t('ولي الأمر', 'Parent', 'Eltern')}: {student.parentName || '—'}
                            </p>
                          </div>
                        </div>
                        <ArrowRight className="w-4 h-4 text-text-muted/70 opacity-0 group-hover:opacity-100 transition rtl:rotate-180 shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Groups Section */}
              {matchedGroups.length > 0 && (
                <div>
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-text-muted/70 dark:text-slate-500 mb-2">
                    <Users className="w-3.5 h-3.5" />
                    {_t('المجموعات', 'Groups', 'Gruppen')} ({matchedGroups.length})
                  </div>
                  <div className="space-y-1.5">
                    {matchedGroups.map(group => (
                      <button
                        key={group.id}
                        onClick={() => {
                          // R15-36: open the group, not just the tab.
                          // Pass4 P2-2: defer target+tab together — under an open
                          // drill-in page the target was consumed invisibly.
                          deferUntilPagesClosed(() => {
                            setGlobalSearchTarget({ kind: 'group', id: group.id, nonce: Date.now() });
                            setActiveTab('students');
                          }, { kind: `search:group:${group.id}`, priority: 1, singleton: 'search' });
                          handleClose();
                        }}
                        className="w-full text-start min-h-[44px] p-3 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-700/50 transition flex items-center justify-between group"
                      >
                        <div className="flex items-center gap-3">
                          <div
                            className="w-3 h-9 rounded-full" 
                            style={{ backgroundColor: group.color || '#3b82f6' }}
                          />
                          <div>
                            <p className="text-sm font-semibold text-text-main group-hover:text-primary dark:group-hover:text-primary">
                              {group.name}
                            </p>
                            <p className="text-xs text-text-muted">
                              {group.grade} • {searchGroupIsOnline(group) ? `🌐 ${_t('أونلاين', 'Online', 'Online')}` : `📍 ${_t('حضوري', 'In person', 'Präsenz')}`}
                            </p>
                          </div>
                        </div>
                        <ArrowRight className="w-4 h-4 text-text-muted/70 opacity-0 group-hover:opacity-100 transition rtl:rotate-180 shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Lessons Section */}
              {matchedLessons.length > 0 && (
                <div>
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-text-muted/70 dark:text-slate-500 mb-2">
                    <Calendar className="w-3.5 h-3.5" />
                    {_t('الحصص', 'Lessons', 'Lektionen')} ({matchedLessons.length})
                  </div>
                  <div className="space-y-1.5">
                    {matchedLessons.map(lesson => (
                      <button
                        key={lesson.id}
                        onClick={() => {
                          openLessonControl(lesson);
                          handleClose();
                        }}
                        className="w-full text-start min-h-[44px] p-3 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-700/50 transition flex items-center justify-between group"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-primary-soft dark:bg-primary-soft text-primary dark:text-primary flex items-center justify-center font-bold text-xs">
                            {lesson.time}
                          </div>
                          <div>
                            <p className="text-sm font-semibold text-text-main group-hover:text-primary dark:group-hover:text-primary">
                              {lesson.title}
                            </p>
                            <p className="text-xs text-text-muted">
                              {lesson.date} • {lesson.groupName} ({lesson.durationMinutes} {_t('دقيقة', 'min', 'Min.')})
                            </p>
                          </div>
                        </div>
                        <ArrowRight className="w-4 h-4 text-text-muted/70 opacity-0 group-hover:opacity-100 transition rtl:rotate-180 shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Payments Section */}
              {matchedPayments.length > 0 && (
                <div>
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-text-muted/70 dark:text-slate-500 mb-2">
                    <DollarSign className="w-3.5 h-3.5" />
                    {_t('المدفوعات', 'Payments', 'Zahlungen')} ({matchedPayments.length})
                  </div>
                  <div className="space-y-1.5">
                    {matchedPayments.map(payment => (
                      <button
                        key={payment.id}
                        onClick={() => {
                          // R15-36: open the payment, not just the tab.
                          // Pass4 P2-2: defer target+tab together — under an open
                          // drill-in page the target was consumed invisibly.
                          deferUntilPagesClosed(() => {
                            setGlobalSearchTarget({ kind: 'payment', id: payment.id, nonce: Date.now() });
                            setActiveTab('payments');
                          }, { kind: `search:payment:${payment.id}`, priority: 1, singleton: 'search' });
                          handleClose();
                        }}
                        className="w-full text-start min-h-[44px] p-3 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-700/50 transition flex items-center justify-between group"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-primary-soft dark:bg-primary-soft text-primary dark:text-primary flex items-center justify-center font-bold text-xs">
                            {searchPaymentAmount(payment.amountDue)} {profile.currency || 'EGP'}
                          </div>
                          <div>
                            <p className="text-sm font-semibold text-text-main group-hover:text-primary dark:group-hover:text-primary">
                              {payment.studentName} ({payment.groupName})
                            </p>
                            <p className="text-xs text-text-muted">
                              {_t('المدفوع', 'Paid', 'Bezahlt')}: {searchPaymentAmount(payment.amountPaid)} {profile.currency || 'EGP'} • {_t('الحالة', 'Status', 'Status')}: {searchPaymentIsPaid(payment) ? _t('مدفوع', 'Paid', 'Bezahlt') : _t('مفتوح', 'Open', 'Offen')}
                            </p>
                          </div>
                        </div>
                        <ArrowRight className="w-4 h-4 text-text-muted/70 opacity-0 group-hover:opacity-100 transition rtl:rotate-180 shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
