// Perf 2026-12-22: TAB_SUBS/SUB_LABELS_AR live in this tiny module so the
// tab views can read their valid sub lists WITHOUT statically importing
// aiAssistant (Boody's whole brain, ~1.8MB source + zod) into the entry
// chunk. aiAssistant re-exports both, so its public API is unchanged.
/** Shared tab->sub map: prompt, validator, local aliases and the views'
 * usePendingSub valid lists all read THIS, so they can never drift. */
export const TAB_SUBS: Record<string, string[]> = {
  payments: ['dashboard', 'accounts', 'investments', 'transactions', 'student-payments', 'recurring', 'installments'],
  students: ['summary', 'students', 'groups', 'archive'],
  hod: ['overview', 'timetables', 'stage_managers', 'plans', 'term_visit_planner', 'action_plans', 'staff', 'students', 'complaints'],
  settings: ['sync', 'zoom', 'repair', 'profile', 'school', 'payment', 'grain', 'cloud', 'messages', 'contacts', 'language', 'notifications', 'inspiration', 'downloaded_files', 'backup', 'about', 'danger'],
  worship: ['tracker', 'race', 'prayer', 'hisn', 'quran', 'tasbih', 'settings'],
};
export const SUB_LABELS_AR: Record<string, string> = {
  dashboard: 'لوحة المالية', accounts: 'الحسابات', investments: 'الاستثمارات', transactions: 'المعاملات',
  'student-payments': 'دفع الطلاب', recurring: 'المتكرر', installments: 'الأقساط',
  summary: 'ملخص الطلاب', students: 'الطلاب', groups: 'المجموعات', archive: 'الأرشيف',
  overview: 'نظرة عامة', timetables: 'جداول الإشراف', stage_managers: 'مسؤولي المراحل', plans: 'الخطط',
  term_visit_planner: 'زيارات الترم', action_plans: 'خطط العمل', staff: 'الطاقم', complaints: 'الشكاوى',
  sync: 'المزامنة', zoom: 'زوم', repair: 'الإصلاح', profile: 'الملف الشخصي', school: 'المدرسة',
  payment: 'الدفع', grain: 'Grain', cloud: 'السحابة', messages: 'الرسائل', contacts: 'جهات الاتصال',
  language: 'اللغة', notifications: 'الإشعارات', inspiration: 'الإلهام', downloaded_files: 'الملفات المحملة',
  backup: 'النسخ الاحتياطي', about: 'حول والتحديث', danger: 'منطقة الخطر',
  tracker: 'المتابعة', race: 'السباق', prayer: 'مواقيت الصلاة', hisn: 'حصن المسلم', quran: 'القرآن',
  tasbih: 'التسبيح', settings: 'إعدادات العبادة',
};
