// Boody — smart autonomous assistant core.
// Design: deterministic local computation for every number/date (the model
// never counts or calculates weekdays), intent-focused context (less noise,
// less free-quota burn), structured relevance-ranked memory, validated
// actions, and post-parse sanitising so no technical term ever reaches Abdo.
export type AssistantAction =
  | { type: 'navigate'; tab: string; sub?: string; label: string }
  | { type: 'open_student'; studentId: string; label: string }
  | { type: 'open_group'; groupId: string; label: string }
  | { type: 'open_modal'; modal: string; label: string }
  | { type: 'unarchive_student'; studentId: string; label: string }
  | { type: 'unarchive_group'; groupId: string; label: string }
  | { type: 'add_todo'; text: string; dueDate?: string; label: string }
  | { type: 'cancel_lesson'; lessonId: string; label: string }
  | { type: 'add_lesson'; groupId: string; date: string; time: string; label: string }
  | { type: 'record_payment'; paymentId: string; amount: number; method: string; label: string }
  | { type: 'reschedule_lesson'; lessonId: string; date: string; time: string; label: string }
  | { type: 'change_group_time'; groupId: string; weekday: number; time: string; moveFromWeekday?: number; label: string }
  | { type: 'add_student'; name: string; groupId?: string; grade?: string; notes?: string; parentPhone?: string; label: string }
  | { type: 'add_group'; name: string; grade?: string; groupType?: 'online' | 'offline'; days: number[]; time: string; sessionCount?: number; price?: number; label: string }
  | { type: 'update_student'; studentId: string; name?: string; grade?: string; notes?: string; label: string }
  | { type: 'move_student'; studentId: string; groupId: string; label: string }
  | { type: 'archive_student'; studentId: string; label: string }
  | { type: 'delete_student'; studentId: string; label: string }
  | { type: 'update_group'; groupId: string; name?: string; price?: number; pricePerSession?: number; sessionCount?: number; label: string }
  | { type: 'archive_group'; groupId: string; label: string }
  | { type: 'delete_group'; groupId: string; label: string }
  | { type: 'delete_lesson'; lessonId: string; label: string }
  | { type: 'complete_lesson'; lessonId: string; label: string }
  | { type: 'toggle_todo'; todoId: string; label: string }
  | { type: 'delete_todo'; todoId: string; label: string }
  | { type: 'add_finance'; kind: 'income' | 'expense'; amount: number; note?: string; label: string }
  | { type: 'set_appearance'; theme?: string; language?: string; accent?: string; label: string }
  | { type: 'refresh_data' | 'sync_now' | 'backup_now' | 'export_backup' | 'mark_notifications_read'; label: string }
  | { type: 'restore_item'; itemType: string; itemId: string; label: string }
  | { type: 'delete_set'; setId: string; label: string }
  | { type: 'duplicate_group'; groupId: string; label: string }
  | { type: 'add_certificate'; studentId: string; title: string; label: string }
  | { type: 'add_school_note'; text: string; label: string }
  | { type: 'advance_payment'; studentId: string; amount: number; lessons: number; label: string }
  | { type: 'exempt_lesson'; lessonId: string; label: string }
  | { type: 'update_payment_plan'; studentId: string; plan: string; bundleSize?: number; price?: number; label: string }
  | { type: 'open_lesson'; lessonId: string; label: string }
  | { type: 'add_finance_account'; name: string; label: string }
  | { type: 'remember'; text: string; label: string }
  | { type: 'forget'; text: string; label: string }
  | { type: 'save_lesson_report'; lessonId: string; attendance?: Record<string, 'present' | 'absent' | 'late'>; taught?: string; homework?: string; performance?: Record<string, { level?: string }>; label: string }
  | { type: 'portal_link'; op: 'status' | 'copy' | 'whatsapp' | 'open' | 'create' | 'regenerate' | 'revoke' | 'merge_family'; studentId: string; label: string }
  | { type: 'add_set_words'; setId: string; words: { german: string; arabic?: string; article?: string; sentence?: string; emoji?: string }[]; label: string }
  | { type: 'update_set_word'; setId: string; wordId: string; german?: string; arabic?: string; article?: string; sentence?: string; emoji?: string; label: string }
  | { type: 'delete_set_word'; setId: string; wordId: string; label: string }
  | { type: 'update_set'; setId: string; name?: string; grade?: string; lesson?: string; label: string }
  | { type: 'fetch_grain_recordings'; lessonId?: string; label: string };
export const ALL_ACTION_TYPES = ['navigate','open_student','open_group','open_modal','unarchive_student','unarchive_group','add_todo','cancel_lesson','add_lesson','record_payment','reschedule_lesson','change_group_time','add_student','add_group','update_student','move_student','archive_student','delete_student','update_group','archive_group','delete_group','delete_lesson','complete_lesson','toggle_todo','delete_todo','add_finance','set_appearance','refresh_data','sync_now','backup_now','export_backup','mark_notifications_read','restore_item','delete_set','duplicate_group','add_certificate','add_school_note','advance_payment','exempt_lesson','update_payment_plan','open_lesson','add_finance_account','remember','forget','save_lesson_report','portal_link','add_set_words','update_set_word','delete_set_word','update_set','fetch_grain_recordings'] as const;
export type DraftKind = 'lesson_plan' | 'parent_report' | 'parent_message' | 'homework_followup';
export interface AssistantDraft { kind: DraftKind; title: string; text: string }
export interface AssistantReply { reply: string; thinking?: string; action?: AssistantAction | null; actions?: AssistantAction[]; draft?: AssistantDraft | null; followUps?: string[] }
export type MemoryKind = 'preference' | 'decision' | 'followup' | 'correction' | 'fact';
export interface MemoryEntry { text: string; at: number; kind?: MemoryKind }
export interface ActionLogEntry { at: number; label: string; type: string; undo?: { post?: any; kind: 'delete_todo' | 'delete_lesson' | 'delete_student' | 'delete_group' | 'restore_lesson' | 'restore_student' | 'restore_group' | 'restore_set' | 'unarchive_student' | 'unarchive_group' | 'restore_group_slots'; id: string; prev?: any } }

const TABS = ['home', 'schedule', 'students', 'parentPortal', 'payments', 'reports', 'settings', 'worship', 'freeTime', 'certificates', 'schoolSchedule', 'hod', 'lernstudio', 'grainRecordings', 'history'];
export const TAB_LABELS_AR: Record<string,string> = {home:'الرئيسية',schedule:'الجدول',students:'الطلاب',parentPortal:'بوابة أولياء الأمور',payments:'المالية',reports:'التقارير',settings:'الإعدادات',worship:'العبادة',freeTime:'الأوقات الفاضية',certificates:'الشهادات',schoolSchedule:'جدول المدرسة',hod:'الإشراف',lernstudio:'مجموعات التعلم',grainRecordings:'التسجيلات',history:'السجل'};
const TAB_ALIASES: Record<string,string> = {finance:'payments',dashboard:'home',portal:'parentPortal',parent_portal:'parentPortal',recordings:'grainRecordings',grain:'grainRecordings',school:'schoolSchedule',free_time:'freeTime',freetime:'freeTime',sessions:'history',assistant:'home'};
export const normalizeTab = (tab:any) => { const raw=String(tab||'').trim(); const hit=TABS.find(t=>t.toLowerCase()===raw.toLowerCase()); return hit || TAB_ALIASES[raw.toLowerCase()] || null; };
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
const SUB_ALIASES_NORM: Record<string, string> = {
  student_payments: 'student-payments', studentpayments: 'student-payments', payments_students: 'student-payments',
  actionplans: 'action_plans', downloaded: 'downloaded_files', files: 'downloaded_files',
  update: 'about', version: 'about', prayer_times: 'prayer', prayertimes: 'prayer',
};
/** Normalize a model sub for a tab; unknown sub -> undefined (never a
 * dead pending intent the view silently drops). */
export function normalizeSub(tab: string, sub: any): string | undefined {
  const raw = String(sub || '').trim();
  if (!raw) return undefined;
  const valid = TAB_SUBS[tab] || [];
  const hit = valid.find(v => v.toLowerCase() === raw.toLowerCase());
  if (hit) return hit;
  const alias = SUB_ALIASES_NORM[raw.toLowerCase().replace(/[\s-]/g, '_')];
  return alias && valid.includes(alias) ? alias : undefined;
}
export const MODALS = ['add_student','add_group','add_lesson','add_quick_lesson','start_lesson','backup','search','trash','notifications','sync','reorder_nav'];
export function normalizeGrade(g:any){ const t=String(g||'').trim(); if(!t)return undefined; const m=t.match(/(\d{1,2})/); if(m) return `Grade ${Number(m[1])}`; const ar:any={'الاول':'Grade 1','الثاني':'Grade 2','الثالث':'Grade 3','الرابع':'Grade 4','الخامس':'Grade 5','السادس':'Grade 6','السابع':'Grade 7','الثامن':'Grade 8','التاسع':'Grade 9','العاشر':'Grade 10','الحادي عشر':'Grade 11','الثاني عشر':'Grade 12'}; const n=norm(t); for(const k in ar) if(n.includes(norm(k))||norm(k).includes(n)) return ar[k]; return t||undefined; }
export function resolveGroupRef(ref:any, snapshot:any, question=''){
  const groups=(snapshot.groups||[]).filter((g:any)=>!g.archived);
  const byId=groups.find((g:any)=>g.id===ref); if(byId) return byId;
  const r=norm(String(ref||'')); if(r){ const exact=groups.filter((g:any)=>norm(g.name)===r); if(exact.length===1)return exact[0];
    const toks=new Set(nameTokens(String(ref))); const scored=groups.map((g:any)=>({g,score:nameTokens(g.name).filter((t:string)=>toks.has(t)).length})).filter((x:any)=>x.score>0).sort((a:any,b:any)=>b.score-a.score);
    if(scored.length && (scored.length===1 || scored[0].score>scored[1].score)) return scored[0].g; }
  const q=norm(question); const qToks=new Set(nameTokens(question));
  const qScored=groups.map((g:any)=>({g,score:nameTokens(g.name).filter((t:string)=>qToks.has(t)).length,total:nameTokens(g.name).length})).filter((x:any)=>x.score>0&&x.score>=Math.min(2,x.total)).sort((a:any,b:any)=>b.score-a.score);
  if(qScored.length&&(qScored.length===1||qScored[0].score>qScored[1].score))return qScored[0].g;
  const named=groups.filter((g:any)=>q.includes(norm(g.name)));
  if(named.length===1) return named[0];
  const namedStudent=(snapshot.students||[]).filter((st:any)=>!st.archived && [st.name,st.nameEn].some((n:any)=>n && q.includes(norm(String(n)))));
  const gs=[...new Set(namedStudent.map((st:any)=>st.group).filter(Boolean))];
  if(gs.length===1) return groups.find((g:any)=>g.name===gs[0])||null;
  return null;
}
const MUTATION_VERBS=/ضيف|اضف|اضيف|اضافه|دخل|ضم|انشئ|انشاء|سجل|غير|انقل|حرك|الغ|اجل|احذف|امسح|شيل|زود|حط|ارشف|عدل|زامن|نسخه|ثيم|لغه|كمل|خلص|اعمل|نفذ|شهاده|ملاحظه|اعف|قدم|كرر|استرجع|علم|احفظ|بدل|خلي|تقرير|حضور|غياب|غاب|حضر|شرحنا|الواجب|رابط|لينك|بوابه|واتساب|كلمه|سيت|تسجيلات|هات|جيب|اسحب|ابعت|انسخ|اوقف|جدد|ادمج|add|create|enroll|register|delete|cancel|change|move/;
export const isMutationRequest=(q:string)=>{
  const t=norm(q);
  // A question is not a command: «مين اللي دفع؟» / «كام المستحق؟» never
  // count as mutation even though they carry دفع/فلوس words.
  if(isQuestionRequest(q)&&!/^(ضيف|اضف|سجل|غير|الغ|احذف|امسح|شيل|ارشف|انقل|احفظ|اعمل|زامن|هات|ابعت|انسخ)/.test(t.trim()))return false;
  return MUTATION_VERBS.test(t)||/(^|\s)دفع(ت|ها|ه)?(\s|$)/.test(t);
};
export const isQuestionRequest=(q:string)=>/[؟?]\s*$/.test(String(q||'').trim())||/^(مين|من|ايه|إيه|كام|امتى|فين|ليه|ازاي|هل|عندي ايه|عندك)/.test(norm(q).trim());
export const isExplicitOpenRequest=(q:string)=>/(^|\s)(افتح|افتحلي|روح|وديني|خدني|وريني)(\s|$)|\b(open|go to|show)\b/.test(norm(q));
/** Negation gate (cross-review): «مش عايز أغير…» / «بلاش» / «اوعى» /
 * «متجددش» is a refusal, never a command — every local branch and the
 * model-action validator share this. */
export const isNegatedRequest=(q:string)=>{
  const t=norm(q);
  return /(^|\s)(مش عايز|مش عاوز|مش عايزك|مش عاوزك|بلاش|اوعي|اوعى|إوعى|متعملش|متنفذش)(\s|$)/.test(t)
    || /(^|\s)مت[\u0600-\u06FF]{2,}ش(\s|$|[،,.؟?])/.test(t)
    || /(^|\s)ما\s+[\u0600-\u06FF]{2,}ش(\s|$)/.test(t);
};
const IMPERATIVE_START=/^(ضيف|اضف|اضيف|سجل|غير|الغ|الغي|احذف|امسح|شيل|ارشف|انقل|احفظ|اعمل|زامن|هات|جيب|ابعت|انسخ|افتح|روح|وديني|خدني|وريني|اوقف|وقف|جدد|ادمج|خلي|عدل|اكتب|حضر|اسحب|نزل|حدث|كرر|استرجع|اعف|قدم|زود|حط|دخل|ضم|انشئ|كمل|خلص|اجل|حرك|بدل)/;
/** A question («هل ألغي حصة؟») asks, it does not command: mutating
 * actions are stripped unless the request itself starts imperative. */
export const isQuestionOnlyRequest=(q:string)=>{
  const t=norm(q).trim();
  if(/^هل(\s|$)/.test(t))return true;
  return /[؟?]\s*$/.test(String(q||'').trim())&&!IMPERATIVE_START.test(t);
};
export const isNavigateRequest=(q:string)=>{
  const t=norm(q);
  if(isExplicitOpenRequest(q))return true;
  // صفحة/قسم/اعرض alone are NOT navigation when a mutation verb is
  // present («عدل صفحة الطالب» is an edit, not an open).
  if(MUTATION_VERBS.test(t))return false;
  return /صفحة|صفحه|قسم|اعرض/.test(t);
};
const WD = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
export const localDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const weekdayAr = (date: string) => {
  const [y, m, dd] = String(date || '').split('-').map(Number);
  if (!y || !m || !dd) return '';
  const d = new Date(y, m - 1, dd);
  // Reject rolled-over invalid dates (2026-02-31) instead of naming March.
  return d.getFullYear() === y && d.getMonth() === m - 1 && d.getDate() === dd ? WD[d.getDay()] : '';
};
const addDays = (date: string, n: number) => {
  const [y, m, dd] = date.split('-').map(Number);
  return localDate(new Date(y, m - 1, dd + n));
};
const mins = (t: string) => { const [h, m] = String(t || '').split(':').map(Number); return (h || 0) * 60 + (m || 0); };
const hhmm = (v: number) => `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`;
const live = (x: any) => x && !x.deletedAt && !x.deleted;
// CROSS A: production records carry status:'archived', not an
// `archived` boolean — every archived guard below was dead on real
// data (the team12 test fabricated archived:true).
const isArchivedRec = (x: any) => !!x && (x.archived === true || x.status === 'archived');
// CROSS A: slot days arrive as 'Friday', 'Fr', 'Freitag', 'الجمعة',
// 'الإثنين'… — only the first/Arabic-full forms parsed, so a Fr-only
// group read as slotless and change_group_time ADDED a second slot.
const SLOT_WEEKDAY: Record<string, number> = {
  sunday: 0, sun: 0, so: 0, sonntag: 0, 'الأحد': 0, 'الاحد': 0, 'أحد': 0,
  monday: 1, mon: 1, mo: 1, montag: 1, 'الاثنين': 1, 'الإثنين': 1, 'إثنين': 1,
  tuesday: 2, tue: 2, di: 2, dienstag: 2, 'الثلاثاء': 2, 'ثلاثاء': 2,
  wednesday: 3, wed: 3, mi: 3, mittwoch: 3, 'الأربعاء': 3, 'الاربعاء': 3, 'أربعاء': 3,
  thursday: 4, thu: 4, do: 4, donnerstag: 4, 'الخميس': 4, 'خميس': 4,
  friday: 5, fri: 5, fr: 5, freitag: 5, 'الجمعة': 5, 'جمعة': 5,
  saturday: 6, sat: 6, sa: 6, samstag: 6, 'السبت': 6, 'سبت': 6,
};
const slotWeekday = (day: any): number => {
  const key = String(day || '').trim().toLowerCase();
  return key in SLOT_WEEKDAY ? SLOT_WEEKDAY[key] : -1;
};
const isMatchingWeek = (recurrence: any, date: string) => {
  if (!recurrence || recurrence === 'weekly') return true;
  const [y, m, dd] = String(date || '').split('-').map(Number);
  if (!y) return true;
  // Exact copy of scheduleUtils.getAlternatingWeek parity (reference
  // Monday 2026-01-05, even weeks = A); the view also injects the real
  // isStudentMatchingLessonWeek, which wins when present.
  const d = new Date(y, m - 1, dd);
  const diffToMonday = d.getDay() === 0 ? -6 : 1 - d.getDay();
  const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() + diffToMonday);
  const diffWeeks = Math.round((monday.getTime() - new Date(2026, 0, 5).getTime()) / 604800000);
  const weekA = Math.abs(diffWeeks) % 2 === 0;
  return recurrence === 'biweekly_a' ? weekA : recurrence === 'biweekly_b' ? !weekA : true;
};
const capList = (v: any) => Array.isArray(v) ? v.slice(0, 8).map((x: any) => String(x).slice(0, 80)) : (v ? String(v).slice(0, 240) : undefined);
export const validDateStr = (v: any) => { const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v||'')); return !!m && localDate(new Date(+m[1],+m[2]-1,+m[3]))===v; };
export const validTimeStr = (v: any) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v||''));
export const arabicDigits=(t:string)=>String(t||'').replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g,d=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
export const scrubPhones = (t: string) => String(t||'').replace(/(?:\+?20[\s-]?)?01[0125]\d[\s-]?\d{3}[\s-]?\d{4}\b/g,'[رقم محجوب]').replace(/\+\d[\d\s-]{8,}\d/g,'[رقم محجوب]');
/** Portal links carry the token — scrub them anywhere text can ride
 * into a prompt, a report field or chat history. */
export const scrubPortalUrls = (t: string) => String(t || '')
  .replace(/https?:\/\/\S*#\/parent\/\S+/gi, '[رابط بوابة محجوب]')
  .replace(/#\/parent\/[A-Za-z0-9_-]+/g, '[رابط بوابة محجوب]');

/** Egyptian weekday + clock parser: للأربع/للتلات/الحد/الاتنين aliases,
 * target weekday after ل/إلى (else last named), target clock LAST,
 * Arabic-Indic digits, ونص/وربع/إلا ربع, الضهر/العصر/المغرب/بليل. */
const WD_TOKEN: Record<string, number> = {
  'الاحد': 0, 'احد': 0, 'الحد': 0, 'حد': 0,
  'الاثنين': 1, 'اثنين': 1, 'الاتنين': 1, 'اتنين': 1,
  'الثلاثاء': 2, 'ثلاثاء': 2, 'التلات': 2, 'تلات': 2,
  'الاربعاء': 3, 'اربعاء': 3, 'الاربع': 3, 'اربع': 3,
  'الخميس': 4, 'خميس': 4, 'الجمعه': 5, 'جمعه': 5, 'السبت': 6, 'سبت': 6,
};
export function parseWeekdayClock(q: string): { weekday?: number; fromWeekday?: number; time?: string } {
  const t = norm(arabicDigits(String(q || '')));
  const mentions: { weekday: number; targeted: boolean; index: number }[] = [];
  const re = /(?:^|\s)(?:(لل)(اربعاء|اربع|ثلاثاء|تلات|خميس|جمعه|سبت|احد|حد|اثنين|اتنين)|(ل|الي|الى)\s*(الاربعاء|الاربع|الثلاثاء|التلات|الخميس|الجمعه|السبت|الاحد|الحد|الاثنين|الاتنين)|(الاربعاء|الاربع|الثلاثاء|التلات|الخميس|الجمعه|السبت|الاحد|الحد|الاثنين|الاتنين))(?=\s|$|[،,.؟?])/g;
  for (const m of t.matchAll(re)) {
    const tok = m[2] || m[4] || m[5];
    if (tok && tok in WD_TOKEN) mentions.push({ weekday: WD_TOKEN[tok], targeted: !!(m[1] || m[3]), index: m.index || 0 });
  }
  let weekday: number | undefined; let fromWeekday: number | undefined;
  if (mentions.length) {
    const targeted = mentions.filter(m => m.targeted);
    const target = targeted.length ? targeted[targeted.length - 1] : mentions[mentions.length - 1];
    weekday = target.weekday;
    const others = mentions.filter(m => m !== target && m.weekday !== target.weekday);
    if (others.length) fromWeekday = others[0].weekday;
  }
  // Clock: LAST clock-shaped mention (الساعة 9 / 9 ونص / 9 الصبح / ٩ بليل).
  let time: string | undefined;
  const clockRe = /(الساعه\s*)?(\d{1,2})(?::(\d{2}))?\s*(ونص|وربع|الا ربع)?\s*(الصبح|صباحا|الضهر|الظهر|العصر|المغرب|مساءا|بالليل|بليل|ليلا)?/g;
  for (const m of t.matchAll(clockRe)) {
    const [, saidHour, hRaw, minRaw, frac, daypart] = m;
    if (!saidHour && !frac && !daypart && !minRaw) continue; // bare number: grade/price/count
    let h = Number(hRaw); let min = minRaw ? Number(minRaw) : 0;
    if (frac === 'ونص') min = 30; else if (frac === 'وربع') min = 15;
    else if (frac === 'الا ربع') { min = 45; h = h - 1; }
    if (daypart === 'الضهر' || daypart === 'الظهر') { if (h < 12) h += 12; }
    else if (daypart && !/الصبح|صباحا/.test(daypart)) { if (h < 12) h += 12; }
    else if (daypart && h === 12) h = 0;
    if (h >= 0 && h <= 23 && min >= 0 && min <= 59) time = `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  }
  // Word numerals: «تسعة الصبح» / «الساعة عشرة ونص بليل» (needs ساعة,
  // a fraction or a daypart so «تسعة» alone stays a grade/count).
  const WORD_HOUR: Record<string, number> = { واحده:1, اتنين:2, تلاته:3, اربعه:4, خمسه:5, سته:6, سبعه:7, تمانيه:8, تسعه:9, عشره:10, حداشر:11, اتناشر:12 };
  const wordClockRe = /(الساعه\s*)?(واحده|اتنين|تلاته|اربعه|خمسه|سته|سبعه|تمانيه|تسعه|عشره|حداشر|اتناشر)\s*(ونص|وربع|الا ربع)?\s*(الصبح|صباحا|الضهر|الظهر|العصر|المغرب|مساءا|بالليل|بليل|ليلا)?/g;
  for (const m of t.matchAll(wordClockRe)) {
    const [, saidHour, word, frac, daypart] = m;
    if (!saidHour && !frac && !daypart) continue;
    let h = WORD_HOUR[word]; let min = 0;
    if (frac === 'ونص') min = 30; else if (frac === 'وربع') min = 15;
    else if (frac === 'الا ربع') { min = 45; h = h - 1; }
    if (daypart === 'الضهر' || daypart === 'الظهر') { if (h < 12) h += 12; }
    else if (daypart && !/الصبح|صباحا/.test(daypart)) { if (h < 12) h += 12; }
    else if (daypart && h === 12) h = 0;
    if (h >= 0 && h <= 23) time = `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  }
  return { weekday, fromWeekday, time };
}
// ---------------------------------------------------------------- snapshot
export function buildAssistantSnapshot(d: any, now = new Date()) {
  const today = localDate(now);
  const tomorrow = addDays(today, 1);
  const lessons = (d.lessons || []).filter(live);
  const byWhen = (a: any, b: any) => (a.date + a.time).localeCompare(b.date + b.time);
  const archivedGroupIds = new Set((d.groups || []).filter(isArchivedRec).map((g: any) => g.id));
  const archivedStudentIds = new Set((d.students || []).filter(isArchivedRec).map((s: any) => s.id));
  // Archived = doesn't exist: its future lessons are not upcoming/next.
  const upcoming = lessons.filter((l: any) => l.date >= today && l.status !== 'cancelled'
    && !archivedGroupIds.has(l.groupId) && !(l.studentId && archivedStudentIds.has(l.studentId))).sort(byWhen).slice(0, 60);
  const recent = lessons.filter((l: any) => l.date < today
    && !archivedGroupIds.has(l.groupId) && !(l.studentId && archivedStudentIds.has(l.studentId))).sort((a: any, b: any) => byWhen(b, a)).slice(0, 40);
  const due = (d.payments || []).filter((p: any) => live(p) && p.status !== 'paid' && (p.amountDue || 0) > (p.amountPaid || 0)
    && !(p.studentId && archivedStudentIds.has(p.studentId)));
  const students = (d.students || []).filter(live);
  const groups = (d.groups || []).filter(live);
  const groupName = new Map(groups.map((g: any) => [g.id, g.name]));
  const groupById = new Map<string, any>(groups.map((g: any) => [g.id, g]));
  const rosterFor = (l: any) => {
    const marked = l.report?.studentAttendance || l.attendance || {};
    const grp = groupById.get(l.groupId);
    return students.filter((st: any) => live(st) && !isArchivedRec(st)
      && ((l.groupId && st.groupId === l.groupId) || (l.studentId && st.id === l.studentId))
      && (marked[st.id] !== undefined || !l.date || (typeof d.matchingWeek === 'function' ? d.matchingWeek(st.scheduleRecurrence, l.date) : isMatchingWeek(st.scheduleRecurrence, l.date))))
      .slice(0, 30).map((st: any) => {
        // Fee ONLY from getStudentCyclePricing (injected feeForStudent):
        // a monthly/sessionCount fallback overclaims what save stamps.
        let fee = 0;
        try { fee = typeof d.feeForStudent === 'function' ? Number(d.feeForStudent(st, grp)) || 0 : 0; } catch { fee = 0; }
        const pay = l.report?.studentPayments?.[st.id]?.status
          || (l.studentId === st.id ? l.paymentStatus : undefined);
        return { id: st.id, name: st.nameAr || st.name, fee, ...(pay ? { pay } : {}) };
      });
  };
  // Auto-pay stamp set = what saveLessonReport actually stamps: EVERY
  // non-archived group student (incl. non-roster biweekly), not just
  // the recurrence roster. Pre-join students are never stamped.
  const stampFor = (l: any) => {
    const grp = groupById.get(l.groupId);
    const pool = l.groupId
      ? students.filter((st: any) => live(st) && !isArchivedRec(st) && st.groupId === l.groupId)
      : students.filter((st: any) => live(st) && !isArchivedRec(st) && l.studentId && st.id === l.studentId);
    return pool.filter((st: any) => {
      if (!l.groupId || l.studentId) return true;
      const joined = String(st.joinedDate || (st.groupHistory || []).find((h: any) => h?.groupId === l.groupId)?.joinedDate || '').slice(0, 10);
      return !/^\d{4}-\d{2}-\d{2}$/.test(joined) || !l.date || l.date >= joined;
    }).slice(0, 40).map((st: any) => {
      let fee = 0;
      try { fee = typeof d.feeForStudent === 'function' ? Number(d.feeForStudent(st, grp)) || 0 : 0; } catch { fee = 0; }
      const entry = l.report?.studentPayments?.[st.id];
      const pay = entry ? (entry.status || entry.paymentStatus) : undefined;
      const payAmount = entry ? Number(entry.amount ?? entry.amountPaid ?? 0) || 0 : undefined;
      return { id: st.id, name: st.nameAr || st.name, fee, ...(pay ? { pay, payAmount } : {}) };
    });
  };
  const lessonView = (l: any) => ({
    id: l.id, group: l.groupName || groupName.get(l.groupId) || '', groupId: l.groupId, studentId: l.studentId,
    date: l.date, weekday: weekdayAr(l.date),
    time: l.time, duration: l.durationMinutes, type: l.type, status: l.status,
    // Parity with isEffectivelyOfflineLesson: type offline, or an
    // untargeted group lesson of an offline group. in_person alone
    // is NOT offline for auto-pay.
    offline: l.type === 'offline' || !!(l.groupId && !l.studentId && groupById.get(l.groupId)?.type === 'offline'),
    amountPaid: l.amountPaid, reportPaymentStatus: l.report?.paymentStatus, reportAmountPaid: l.report?.amountPaid,
    session: l.sessionNumber, ofSessions: l.totalSessionsInPackage,
    payment: l.paymentStatus, amountDue: l.amountDue,
    report: !!l.report,
    existingAttendance: (() => { const m = l.report?.studentAttendance || l.attendance; if (!m) return undefined;
      const out: Record<string, string> = {}; for (const [k, v] of Object.entries(m)) { const st = typeof v === 'string' ? v : (v as any)?.status; if (st) out[k] = st; }
      return Object.keys(out).length ? out : undefined; })(),
    // Roster only where a report is plausible (today/past); future
    // lessons carry no roster so the prompt stays lean.
    ...(l.date <= today ? { roster: rosterFor(l), autoPayStudents: stampFor(l) } : {}),
    explained: capList(l.report?.arabicTopicsExplained || l.report?.explainedTitles || l.report?.taught),
    homework: (l.report?.homework || l.report?.arabicHomeworkRequired) ? String(l.report?.homework || l.report?.arabicHomeworkRequired).slice(0, 240) : undefined,
    attendance: l.attendance ? Object.values(l.attendance).filter((v: any) => v === 'present' || v?.status === 'present').length : undefined,
  });
  const snapshot: any = {
    now: `${today} ${hhmm(now.getHours() * 60 + now.getMinutes())}`,
    today, todayWeekday: weekdayAr(today), tomorrow, tomorrowWeekday: weekdayAr(tomorrow),
    weekAhead: Array.from({ length: 7 }, (_, i) => { const date = addDays(today, i); return { date, weekday: weekdayAr(date) }; }),
    activeTab: d.activeTab, teacher: d.profile?.nameAr || d.profile?.displayName || '',
    counts: {
      students: students.filter((s: any) => !isArchivedRec(s)).length,
      groups: groups.filter((g: any) => !isArchivedRec(g)).length,
      lessons: lessons.length, sets: (d.lernstudioSets || []).length, certificates: (d.certificates || []).length,
    },
    // No phone numbers ever leave the device in an assistant prompt.
    students: students.slice(0, 100).map((s: any) => isArchivedRec(s)
      ? { id: s.id, name: s.nameAr || s.name, archived: true }
      : {
        id: s.id, name: s.nameAr || s.name, nameEn: s.nameEn || s.name, group: groupName.get(s.groupId) || '',
        grade: s.schoolGrade || s.grade, archived: false, level: s.level,
        paymentPlan: s.paymentPlan, bundleSize: s.bundleSize, advanceBalance: s.advanceBalance || 0,
        hasParentPhone: !!(s.parentPhone && String(s.parentPhone).replace(/\D/g, '').length >= 10),
        notes: s.notes ? scrubPortalUrls(scrubPhones(String(s.notes))).slice(0, 120) : undefined,
      }),
    groups: groups.map((g: any) => ({
      id: g.id, name: g.name, grade: g.grade, type: g.type, days: g.scheduleDays, time: g.scheduleTime,
      price: g.monthlyPackagePrice, pricePerSession: g.pricePerSession, sessionCount: g.sessionCount, archived: isArchivedRec(g),
      students: students.filter((s: any) => s.groupId === g.id && !isArchivedRec(s)).map((s: any) => s.nameAr || s.name),
      slots: (g.schedules?.length ? g.schedules : (g.scheduleDays || []).map((day: string) => ({ day,
          time: g.scheduleDayTimes?.[day]
            || Object.entries(g.scheduleDayTimes || {}).find(([k]) => slotWeekday(k) === slotWeekday(day))?.[1]
            || g.scheduleTime })))
        .map((slot: any) => ({ weekday: slotWeekday(slot.day), day: slot.day, time: slot.time })),
    })),
    upcomingLessons: upcoming.map(lessonView),
    recentLessons: recent.map(lessonView),
    duePayments: due.slice(0, 40).map((p: any) => ({
      id: p.id, studentId: p.studentId, student: p.studentName, group: p.groupName, due: p.amountDue, paid: p.amountPaid,
      remaining: (p.amountDue || 0) - (p.amountPaid || 0), status: p.status, dueDate: p.dueDate,
    })),
    todos: (d.todos || []).filter((t: any) => live(t) && !t.completed).sort((a:any,b:any)=>String(a.dueDate||'9999').localeCompare(String(b.dueDate||'9999'))).slice(0, 30)
      .map((t: any) => ({ id: t.id, text: t.text, dueDate: t.dueDate, overdue: !!t.dueDate && t.dueDate < today })),
    homework: (d.homeworkAssignments || []).filter((h: any) => live(h) && h.isActive !== false && h.status !== 'closed')
      .slice(0, 30).map((h: any) => ({
        title: h.title, group: h.groupName, dueDate: h.dueDate || h.deadline,
        weekday: weekdayAr(h.dueDate || h.deadline || ''), students: h.assignedStudents?.length, submitted: h.submissions ? Object.keys(h.submissions).length : (h.submittedStudentIds?.length ?? h.completedBy?.length),
      })),
    financeAccounts: (d.financeAccounts || []).filter(live).map((a: any) => ({ id:a.id, name: a.name, balance: a.currentBalance ?? a.initialBalance ?? a.balance ?? 0, currency: a.currency || 'EGP', type: a.type })),
    sets: [],
  };
  // Stage 1 — deep per-student linking: group + money + attendance +
  // last/next lesson + open homework, aggregated in code (never by model).
  const canonDue = Array.isArray(d.dueCycles) ? d.dueCycles.filter((c:any)=>c.status==='due' && (c.amountDue||0)>0) : null;
  if (canonDue) { snapshot.dueTotals={count:canonDue.length,total:canonDue.reduce((a:number,c:any)=>a+(c.amountDue||0),0),
    biggest:[...canonDue].sort((a:any,b:any)=>b.amountDue-a.amountDue).slice(0,1).map((c:any)=>({student:c.studentName,group:c.groupName,remaining:c.amountDue}))[0]||null}; }
  const dueByStudent = new Map<string, number>();
  if (canonDue) canonDue.forEach((c:any)=>dueByStudent.set(c.studentId,(dueByStudent.get(c.studentId)||0)+(c.amountDue||0)));
  if (!canonDue) due.forEach((p: any) => { const k = p.studentId || p.studentName; if (k) dueByStudent.set(k, (dueByStudent.get(k) || 0) + Math.max(0, (p.amountDue || 0) - (p.amountPaid || 0))); });
  snapshot.studentProfiles = students.filter((st: any) => !isArchivedRec(st)).slice(0, 60).map((st: any) => {
    const mine = lessons.filter((l: any) => l.groupId === st.groupId || l.studentId === st.id);
    const att = { present: 0, absent: 0, late: 0 };
    mine.forEach((l: any) => {
      const v = l.report?.studentAttendance?.[st.id] ?? l.attendance?.[st.id];
      const status = typeof v === 'string' ? v : v?.status;
      if (status === 'present') att.present++; else if (status === 'absent') att.absent++; else if (status === 'late') att.late++;
    });
    const past = mine.filter((l: any) => l.date < today && l.status === 'completed').sort((a: any, b: any) => byWhen(b, a))[0];
    const nextL = mine.filter((l: any) => l.date >= today && l.status !== 'cancelled' && !archivedGroupIds.has(l.groupId)).sort(byWhen)[0];
    return {
      name: st.nameAr || st.name, group: groupName.get(st.groupId) || '', grade: st.schoolGrade || st.grade,
      level: st.level, dueRemaining: dueByStudent.get(st.id) || dueByStudent.get(st.nameAr || st.name) || 0, advanceBalance: st.advanceBalance || 0,
      attendance: att,
      lastLesson: past ? `${past.date} ${past.time}` : null,
      lastExplained: past?.report?.arabicTopicsExplained || past?.report?.explainedTitles || undefined,
      lastHomework: past?.report?.arabicHomeworkRequired || past?.report?.homework || undefined,
      nextLesson: nextL ? `${nextL.weekday || weekdayAr(nextL.date)} ${nextL.date} ${nextL.time}` : null,
      openHomework: snapshot.homework.filter((h: any) => h.group === groupName.get(st.groupId)).length,
    };
  });
  // Recordings: which recent completed online lessons have one / are missing.
  const recLessons = recent.filter((l: any) => l.status === 'completed' && (!['offline','in_person','in-person'].includes(l.type) || l.zoomLink || l.report?.recordingLink || l.recordingLink));
  const hasRec = (l: any) => !!(l.report?.recordingLink || l.recordingLink || l.report?.grainMeta || l.grainMeta);
  snapshot.recordings = {
    recentCompleted: recLessons.length,
    withRecording: recLessons.filter(hasRec).length,
    missing: recLessons.filter((l: any) => !hasRec(l)).slice(0, 8)
      .map((l: any) => `${l.groupName || groupName.get(l.groupId) || ''} ${l.date}`),
    missingLessons: recLessons.filter((l: any) => !hasRec(l)
      && !archivedGroupIds.has(l.groupId) && !(l.studentId && archivedStudentIds.has(l.studentId))).slice(0, 8)
      .map((l: any) => ({ id: l.id, group: l.groupName || groupName.get(l.groupId) || '', date: l.date, time: l.time })),
  };
  snapshot.sets = (d.lernstudioSets || []).filter((x: any) => live(x) && !x.isArchived).slice(0, 40).map((x: any) => ({
    id: x.id, name: x.title, grade: x.grade, level: x.level, setKind: x.setKind, origin: x.contentOrigin,
    topic: x.topic, words: x.items?.length || 0,
    // Items ride the snapshot; buildAssistantContext only forwards them
    // for title-matched sets (cap 60) so the prompt stays lean.
    items: (x.items || []).slice(0, 60).map((it: any) => ({ id: it.id, german: it.german, arabic: it.arabic, article: it.article })),
  }));
  snapshot.certificates = (d.certificates || []).slice(0, 30).map((x: any) => ({ id: x.id, student: x.studentName, title: x.title || x.certificateTitle, date: x.date || x.createdAt }));
  snapshot.notifications = (d.notifications || []).filter((n: any) => !n.read).slice(0, 20).map((n: any) => ({ id: n.id, title: n.title, message: String(n.message || '').slice(0, 140) }));
  const trash = d.recentlyDeleted || {};
  snapshot.trash = ['students','groups','lessons','payments','sets'].flatMap((k: string) =>
    (Array.isArray(trash[k]) ? trash[k] : []).slice(0, 15).map((x: any) => ({
      itemType: k.slice(0, -1), itemId: x.id, name: x.nameAr || x.name || x.title || x.groupName || x.studentName || k })));
  snapshot.financeRecurring = (d.financeRecurring || []).filter(live).slice(0, 20).map((x: any) => ({ name: x.name || x.title, amount: x.amount, type: x.type, nextDate: x.nextDate }));
  snapshot.financeInstallments = (d.financeInstallments || []).filter(live).slice(0, 20).map((x: any) => ({ name: x.name || x.title, amount: x.amount, remaining: x.remainingAmount ?? x.remaining, dueDate: x.dueDate }));
  snapshot.schoolNotes = (d.schoolNotes || []).filter(live).slice(0, 20).map((x: any) => ({ id: x.id, text: String(x.text || x.title || '').slice(0, 160), className: x.className }));
  snapshot.hod = { students: (d.hodStudents || []).length, complaints: (d.hodComplaints || []).filter(live).length,
    actionPlans: (d.hodActionPlans || []).filter(live).length, visits: (d.hodVisits || []).filter(live).length };
  snapshot.appearance = { theme: d.theme, language: d.language, accent: d.accentColor };
  snapshot.sync = { auto: d.autoSyncEnabled, ready: d.isSyncReady, lastBackup: d.lastBackupTime };
  snapshot.insights = deriveInsights(snapshot, d, now);
  return snapshot;
}

// ------------------------------------------------------- derived insights
// Every count/total/gap the assistant might quote is computed here, in code,
// so the model copies verified numbers instead of estimating them.
export function deriveInsights(s: any, d: any = {}, now = new Date()) {
  const todayLessons = s.upcomingLessons.filter((l: any) => l.date === s.today);
  const active = (l: any) => !['completed', 'cancelled'].includes(l.status);
  const tomorrowLessons = s.upcomingLessons.filter((l: any) => l.date === s.tomorrow && active(l));
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const next = s.upcomingLessons.find((l: any) => active(l) && (l.date > s.today || mins(l.time) >= nowMin)) || null;
  const gaps: string[] = [];
  const sorted = [...todayLessons].sort((a: any, b: any) => mins(a.time) - mins(b.time));
  for (let i = 0; i + 1 < sorted.length; i++) {
    const end = mins(sorted[i].time) + (sorted[i].duration || 60);
    const gap = mins(sorted[i + 1].time) - end;
    if (gap >= 45 && end > nowMin && !sorted.some((x:any)=>mins(x.time)<mins(sorted[i+1].time) && mins(x.time)+(x.duration||60)>end && x!==sorted[i])) gaps.push(`${hhmm(end)}–${sorted[i + 1].time} (${gap} دقيقة)`);
  }
  const noReport = s.recentLessons.filter((l: any) => l.status === 'completed' && !l.report);
  const cancelledRecent = s.recentLessons.filter((l: any) => l.status === 'cancelled');
  const dueTotal = s.dueTotals?.total ?? s.duePayments.reduce((sum: number, p: any) => sum + (p.remaining || 0), 0);
  const overdueTodos = s.todos.filter((t: any) => t.overdue);
  const homeworkSoon = s.homework.filter((h: any) => h.dueDate && h.dueDate <= addDays(s.today, 2));
  const month = s.today.slice(0, 7);
  const tx = (d.financeTransactions || []).filter((t: any) => live(t) && String(t.date || '').startsWith(month));
  const income = tx.filter((t: any) => ['income','investment_return'].includes(t.type)).reduce((a: number, t: any) => a + (Number(t.amount)||0), 0);
  const expense = tx.filter((t: any) => t.type === 'expense').reduce((a: number, t: any) => a + (Number(t.amount)||0), 0);
  const weekCounts = s.weekAhead.map((w: any) => ({
    ...w, lessons: s.upcomingLessons.filter((l: any) => l.date === w.date && active(l)).length,
  }));
  return {
    todayCount: todayLessons.length, tomorrowCount: tomorrowLessons.length,
    todayFirst: todayLessons[0] ? `${todayLessons[0].group} ${todayLessons[0].time}` : null,
    todayLast: todayLessons.length ? `${todayLessons[todayLessons.length - 1].group} ${todayLessons[todayLessons.length - 1].time}` : null,
    nextLesson: next ? `${next.group} — ${next.weekday} ${next.date} ${next.time}` : null,
    freeGapsToday: gaps, weekCounts,
    busiestDay: weekCounts.reduce((a: any, b: any) => (b.lessons > (a?.lessons || 0) ? b : a), null),
    completedWithoutReport: noReport.length,
    completedWithoutReportList: noReport.slice(0, 8).map((l: any) => `${l.group} ${l.date}`),
    cancelledRecent: cancelledRecent.length,
    dueCount: s.dueTotals?.count ?? s.duePayments.length, dueTotal,
    biggestDue: s.dueTotals?.biggest ?? (s.duePayments.length ? [...s.duePayments].sort((a: any, b: any) => b.remaining - a.remaining)[0] : null),
    overdueTodos: overdueTodos.length, homeworkDueSoon: homeworkSoon.length,
    recordingsMissing: s.recordings?.missing?.length || 0,
    studentsWithDue: (s.studentProfiles || []).filter((x: any) => x.dueRemaining > 0).length,
    frequentAbsence: (s.studentProfiles || []).filter((x: any) => x.attendance.absent >= 2)
      .map((x: any) => `${x.name} (${x.attendance.absent} غياب)`).slice(0, 5),
    monthIncome: income, monthExpense: expense, monthNet: income - expense,
  };
}

// ------------------------------------------------------------- proactive
export function proactiveBriefing(s: any): string[] {
  const i = s.insights || deriveInsights(s);
  const out: string[] = [];
  if (i.nextLesson) out.push(`الحصة الجاية: ${i.nextLesson}.`);
  if (i.todayCount) out.push(`عندك ${i.todayCount} حصة النهاردة (${s.todayWeekday})${i.todayFirst ? `، أولها ${i.todayFirst}` : ''}.`);
  if (i.freeGapsToday?.length) out.push(`عندك وقت فاضي النهاردة: ${i.freeGapsToday.join('، ')}.`);
  if (i.completedWithoutReport) out.push(`${i.completedWithoutReport} حصة خلصت من غير تقرير — أقدر أكتبهم معاك.`);
  if (i.dueCount) out.push(`${i.dueCount} دفعة مستحقة بإجمالي ${i.dueTotal} جنيه.`);
  if (i.homeworkDueSoon) out.push(`${i.homeworkDueSoon} واجب ميعاده قرب.`);
  if (i.overdueTodos) out.push(`${i.overdueTodos} مهمة عدّى ميعادها.`);
  else if (s.todos?.length) out.push(`عندك ${s.todos.length} مهمة مفتوحة.`);
  if (i.recordingsMissing) out.push(`${i.recordingsMissing} حصة خلصت وتسجيلها لسه مش مربوط.`);
  if (s.notifications?.length) out.push(`عندك ${s.notifications.length} إشعار لسه ما اتقراش.`);
  if (i.frequentAbsence?.length) out.push(`غياب متكرر: ${i.frequentAbsence.join('، ')}.`);
  return out.slice(0, 6);
}
/** Badge must equal what opening Boody actually shows: the briefing
 * lines (notifications already one of them — never added again), and
 * nothing once today's briefing was dismissed. */
export function boodyBadgeCount(briefLength: number, briefDismissedDay: string, today: string): number {
  return briefDismissedDay === today ? 0 : Math.max(0, briefLength || 0);
}

// ---------------------------------------------------------------- memory
export function inferMemoryKind(text: string): MemoryKind {
  const t = text;
  if (/صح|غلط|مش كده|تصحيح/.test(t)) return 'correction';
  if (/بحب|بفضل|مش عايز|عايز دايم|متعملش|اعمل دايم/.test(t)) return 'preference';
  if (/قررت|اتفقنا|هنعمل|مش هنعمل/.test(t)) return 'decision';
  if (/تابع|فكرني|اسأل|راجع/.test(t)) return 'followup';
  return 'fact';
}
export function normalizeMemory(raw: any): MemoryEntry[] {
  if (!Array.isArray(raw)) return [];
  const out = raw.map((m: any) => typeof m === 'string'
    ? { text: m, at: 0, kind: inferMemoryKind(m) }
    : { text: String(m?.text || ''), at: Number(m?.at || 0), kind: (m?.kind as MemoryKind) || inferMemoryKind(String(m?.text || '')) })
    .filter(m => m.text.trim());
  const seen = new Set<string>();
  return out.filter(m => { const k = m.text.trim(); if (seen.has(k)) return false; seen.add(k); return true; }).slice(-120);
}
const norm = (t: string) => t.toLowerCase().replace(/[ً-ٰٟ]/g, '').replace(/[إأآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
const words = (t: string) => new Set(norm(t).split(/[^a-z0-9؀-ۿ]+/).filter(w => w.length > 2));
/** Rank memories by relevance to the question; recent ones win ties. */
export function relevantMemory(memory: MemoryEntry[], question: string, limit = 25): string[] {
  const q = words(question);
  return [...memory]
    .map((m, idx) => {
      const mw = words(m.text);
      let score = 0; q.forEach(w => { if (mw.has(w)) score += 2; });
      const boost = m.kind === 'correction' || m.kind === 'preference' ? 1.5 : m.kind === 'decision' ? 1 : 0;
      return { m, score: score + boost + idx / Math.max(memory.length, 1) };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(x => x.m.text);
}
/** "افتكر إن…" / "متفتكرش…" handled locally — zero quota, instant. */
export function learnFromUserText(text: string): { kind: 'remember' | 'forget'; text: string } | null {
  const t = text.trim();
  // A question («افتكر إن جودي عندها حصة امتى؟») is a question, not a memory.
  if (/[؟?]\s*$/.test(t) && /امتى|كام|مين|ايه|إيه|فين|ازاي/.test(t)) return null;
  const forget = t.match(/^(?:انس[ىي]|متفتكرش|امسح من ذاكرتك)\s+(?:إن|ان)?\s*(.+)$/);
  if (forget) return { kind: 'forget', text: forget[1].trim() };
  const remember = t.match(/^(?:افتكر|خليك فاكر|سجل عندك)\s+(?:إن|ان)?\s*(.+)$/);
  if (remember) return { kind: 'remember', text: remember[1].trim() };
  // Stage 6 — learn from corrections instantly, zero quota.
  const correction = t.match(/^(?:لا[،,]?\s*)?(?:الصح|غلط|مش كده)[،,:]?\s*(.+)$/);
  if (correction && correction[1].trim().length > 3) return { kind: 'remember', text: `تصحيح: ${correction[1].trim()}` };
  return null;
}
export function applyMemory(memory: MemoryEntry[], kind: 'remember' | 'forget', text: string): MemoryEntry[] {
  const key = norm(text);
  if (kind === 'forget') { if (key.trim().length<4) return memory; const kw=[...words(text)]; return memory.filter(m=>{const mw=words(m.text); return !(kw.length && kw.every(w=>mw.has(w)));}); }
  if (memory.some(m => norm(m.text) === key)) return memory;
  return [...memory, { text, at: Date.now(), kind: inferMemoryKind(text) }].slice(-120);
}

/** Arabic spellings of common Latin name parts, so «جودي حسام» matches
 * "Judy Hossam El-Din" and «كارما أمير» matches "Karma Amir". */
const NAME_ALIASES: Record<string, string> = {
  'جودي': 'judy', 'مالك': 'malek', 'صفوان': 'fawzan', 'فوزان': 'fawzan', 'عبدالرحمن': 'abdelrahman', 'مدحت': 'medhat', 'حسام': 'hossam', 'الدين': 'eldin', 'كارما': 'karma',
  'امير': 'amir', 'محمد': 'mohamed', 'محمود': 'mahmoud', 'سيد': 'sayed',
  'احمد': 'ahmed', 'علي': 'ali', 'عمر': 'omar', 'يوسف': 'youssef',
  'مريم': 'mariam', 'فاطمه': 'fatma', 'نور': 'nour', 'ليان': 'layan',
  'تالين': 'taleen', 'يمني': 'yomna', 'يمنى': 'yomna', 'كندا': 'kinda',
  'جوليا': 'julia', 'لارا': 'lara', 'ملك': 'malak', 'حلا': 'hala',
};
const LATIN_VARIANTS: Record<string, string> = {
  mohammed: 'mohamed', muhammad: 'mohamed', mohamad: 'mohamed', ahmad: 'ahmed',
  yusuf: 'youssef', yousef: 'youssef', husam: 'hossam', eldin: 'eldin',
};
const nameTokens = (t: string): string[] =>
  norm(t).replace(/\bel[-\s]+din\b/g, 'eldin').replace(/\babd[-\s]+el/g, 'abdel')
    .split(/[^a-z0-9\u0600-\u06FF]+/).filter(Boolean)
    .map((w) => LATIN_VARIANTS[NAME_ALIASES[w] || w] || NAME_ALIASES[w] || w);

/**
 * Stage 3 — deterministic ambiguity check. A shared first name is
 * ambiguous ONLY when the question does not disambiguate it: saying
 * the full/distinguishing name («جودي حسام», "Judy Hossam", «كارما
 * أمير», "Karma Amir") identifies exactly one student, so Boody must
 * answer directly and never ask "which one?" (2026-12-19).
 */
export function ambiguousNamesIn(question: string, s: any): string[] {
  const rawQ = nameTokens(question);
  // Each student contributes an Arabic and a Latin name variant; a bare
  // first name in EITHER script is ambiguous (2026-12-19: «Retal» slipped
  // through when nameAr «ريتال طارق» made the group key Arabic only).
  const entries = (s.students || []).filter((st: any) => !st.archived).map((st: any) => ({
    variants: [nameTokens(String(st.name || '')), nameTokens(String(st.nameEn || ''))]
      .filter((v: string[], i: number, a: string[][]) => v.length && a.findIndex(x => x.join(' ') === v.join(' ')) === i),
  })).filter((e: any) => e.variants.length);
  const firsts = new Set<string>();
  entries.forEach((e: any) => e.variants.forEach((v: string[]) => { if (v[0].length > 2) firsts.add(v[0]); }));
  // Arabic clitic: «وجودي» / «وحسام» still mentions Judy / Hossam.
  const allParts = new Set<string>();
  entries.forEach((e: any) => e.variants.forEach((v: string[]) => v.forEach((t: string) => allParts.add(t))));
  const qList = rawQ.map(t => {
    // Clitics: «وجودي» / «لجودي» / «بجودي» / «للجودي» still mention Judy.
    for (const pre of ['لل', 'و', 'ل', 'ب']) {
      if (t.startsWith(pre) && t.length > pre.length + 2) {
        const c = NAME_ALIASES[t.slice(pre.length)] || t.slice(pre.length);
        if (allParts.has(c)) return c;
      }
    }
    return t;
  });
  const qTokens = new Set(qList);
  const ambiguous: string[] = [];
  for (const first of firsts) {
    if (!qTokens.has(first)) continue;
    const group = entries.filter((e: any) => e.variants.some((v: string[]) => v[0] === first));
    if (group.length < 2) continue;
    // Disambiguated when a later name part the question mentions belongs
    // to exactly one student in the group. Several FULL names in one
    // question («جودي حسام وجودي محمود») identify several students and
    // are NOT ambiguous: each first-name mention carries its own
    // distinguishing part, so mentions <= identified students.
    const identified = group.filter((e: any) => e.variants.some((v: string[]) =>
      v[0] === first && v.slice(1).some((part: string) => qTokens.has(part)
        && group.filter((o: any) => o.variants.some((ov: string[]) => ov.slice(1).includes(part))).length === 1)));
    // CROSS A: a repeated FULL name («جودي حسام وجودي حسام») is not
    // ambiguous — count only mentions NOT followed by a uniquely
    // distinguishing part of an identified student.
    const distinguishing = new Set<string>();
    identified.forEach((e: any) => e.variants.forEach((v: string[]) => {
      if (v[0] !== first) return;
      v.slice(1).forEach((part: string) => {
        if (group.filter((o: any) => o.variants.some((ov: string[]) => ov.slice(1).includes(part))).length === 1) distinguishing.add(part);
      });
    }));
    const bareMentions = qList.filter((t, i) => t === first && !distinguishing.has(qList[i + 1] || '')).length;
    if (!identified.length || bareMentions > 0) ambiguous.push(first);
  }
  return ambiguous;
}

// ---------------------------------------------------------------- intent
export type AssistantIntent = 'money' | 'schedule' | 'students' | 'homework' | 'prepare' | 'general' | 'report' | 'portal' | 'sets' | 'grain';
export function classifyIntent(q: string): AssistantIntent {
  const t = norm(q);
  // New partials first: report/portal/sets/grain beat prepare/students
  // («سجل تقرير الحصة» is a save, not a draft; «ضيف كلمة للسيت» is sets,
  // not students via مجموعة).
  if (/grain|تسجيل/.test(t) && /هات|جيب|اسحب|زامن|نزل|حدث|fetch|sync/.test(t)) return 'grain';
  if (/رابط|لينك|بوابه|portal/.test(t) && /ولي|اولياء|طالب|ابعت|انسخ|اعمل|جدد|اوقف|ادمج|حاله|شغال/.test(t)) return 'portal';
  if (/كلمه|كلمات|سيت|lernstudio|مجموعه تعليميه|مجموعات التعلم/.test(t)) return 'sets';
  if (/تقرير|حضور|غياب|غاب|حضر|شرحنا/.test(t) && /سجل|احفظ|اكتب|اعمل|حط|ضيف|عدل|خلص|كمل/.test(t)) return 'report';
  if (/(ضيف|اضف|اضافه|دخل|ضم|add|enroll).*(طالب|طالبه|مجموعه|student|group)|(طالب|مجموعه).*(ضيف|اضف|دخل|ضم)/.test(t)) return 'students';
  if (/فلوس|دفع|مستحق|حساب|مصروف|دخل|ربح|مديون|عليه|كاش|فودافون|انستاباي/.test(t)) return 'money';
  if (/حضر|تحضير|اشرح|درس بكره|خطه حصه|ورقه عمل|تقرير|رساله ولي|مسوده/.test(t)) return 'prepare';
  if (/واجب|هومورك|تسليم|حل الواجب/.test(t)) return 'homework';
  if (/طالب|طالبه|مجموعه|مستوي|درجات|غياب|حضور|ضيف|اضف|انشئ|سجل/.test(t)) return 'students';
  if (/حصه|حصص|بكره|النهارده|جدول|ميعاد|موعد|اسبوع|الغ|اجل|غير|انقل|حرك/.test(t)) return 'schedule';
  return 'general';
}
/** Focused context: deep on the asked topic, summary-only elsewhere. */
export function buildAssistantContext(question: string, s: any, memory: MemoryEntry[], history: { role: string; text: string }[]) {
  // The view passes history INCLUDING the current question; drop that
  // trailing copy or a short follow-up («طب وهي؟») classifies against
  // itself instead of the previous question, and the prompt duplicates it.
  const histIn = history.length && history[history.length - 1].role === 'user'
    && String(history[history.length - 1].text || '').trim() === question.trim()
    ? history.slice(0, -1) : history;
  const lastUser=[...histIn].reverse().find(h=>h.role==='user')?.text||'';
  const shortFollow=norm(question).trim().split(/\s+/).filter(Boolean).length<=4 || /^(طب|وهي|وهو|وده|ودي|كمل|كام|امتى|الغيها|غيرها)/.test(norm(question).trim());
  const effectiveQ=shortFollow&&lastUser?`${lastUser} ${question}`:question;
  const intent = classifyIntent(effectiveQ);
  const base: any = {
    now: s.now, today: s.today, todayWeekday: s.todayWeekday,
    tomorrow: s.tomorrow, tomorrowWeekday: s.tomorrowWeekday, weekAhead: s.weekAhead,
    teacher: s.teacher, counts: s.counts, insights: s.insights, intent, ambiguousNames: ambiguousNamesIn(effectiveQ, s), recordings: s.recordings,
  };
  const setsForPrompt = () => {
    const qTok2 = new Set(nameTokens(effectiveQ));
    return (s.sets || []).map((x: any) => {
      const matched = nameTokens(String(x.name || '')).some((tok: string) => tok.length > 2 && qTok2.has(tok));
      const { items, ...rest } = x;
      return matched ? { ...rest, items: (items || []).slice(0, 60) } : rest;
    });
  };
  if (intent === 'report') Object.assign(base, { upcomingLessons: s.upcomingLessons, recentLessons: s.recentLessons.slice(0, 15), groups: s.groups, students: s.students });
  else if (intent === 'portal') Object.assign(base, { students: s.students, groups: s.groups });
  else if (intent === 'sets') Object.assign(base, { sets: setsForPrompt(), groups: s.groups });
  else if (intent === 'grain') Object.assign(base, { recordings: s.recordings, recentLessons: s.recentLessons.slice(0, 15), upcomingLessons: s.upcomingLessons.slice(0, 15), groups: s.groups });
  else if (intent === 'money') Object.assign(base, { duePayments: s.duePayments, financeAccounts: s.financeAccounts, students: s.students, groups: s.groups });
  else if (intent === 'schedule' || intent === 'prepare') Object.assign(base, { upcomingLessons: s.upcomingLessons, recentLessons: s.recentLessons.slice(0, 15), groups: s.groups, todos: s.todos });
  else if (intent === 'students') Object.assign(base, { studentProfiles: s.studentProfiles, students: s.students, groups: s.groups, recentLessons: s.recentLessons.slice(0, 15), duePayments: s.duePayments });
  else if (intent === 'homework') Object.assign(base, { homework: s.homework, recentLessons: s.recentLessons.slice(0, 15), groups: s.groups, sets: setsForPrompt() });
  else Object.assign(base, {
    upcomingLessons: s.upcomingLessons.slice(0, 25), recentLessons: s.recentLessons.slice(0, 15),
    duePayments: s.duePayments.slice(0, 15), todos: s.todos, homework: s.homework.slice(0, 10), studentProfiles: (s.studentProfiles || []).slice(0, 30),
    students: s.students.slice(0, 40), groups: s.groups, sets: setsForPrompt(), certificates: s.certificates, notifications: s.notifications, trash: s.trash, financeRecurring: s.financeRecurring, financeInstallments: s.financeInstallments, schoolNotes: s.schoolNotes, hod: s.hod, appearance: s.appearance, sync: s.sync,
  });
  // An action request may span intents («الغي حصة جودي وسجل دفعها»):
  // whichever intent won, the ids an action needs must be present or the
  // model invents them and validation strips the action.
  if (/ضيف|اضف|انشئ|سجل|غير|انقل|حرك|الغ|اجل|احذف|امسح|شيل|ارشف|عدل|افتح|اعف|قدم|كرر|استرجع|زود|تقرير|رابط|كلمه|تسجيل/.test(norm(effectiveQ))) {
    if (!base.students) base.students = s.students;
    if (!base.groups) base.groups = s.groups;
    if (!base.upcomingLessons) base.upcomingLessons = s.upcomingLessons.slice(0, 25);
    if (!base.duePayments) base.duePayments = s.duePayments.slice(0, 15);
    if (!base.todos) base.todos = s.todos;
    if (!base.sets) base.sets = setsForPrompt();
    if (!base.recentLessons) base.recentLessons = s.recentLessons.slice(0, 15);
  }
  const qTok=new Set(nameTokens(effectiveQ));
  const namedStudents=(s.students||[]).filter((st:any)=>nameTokens(`${st.name||''} ${st.nameEn||''}`).some(t=>qTok.has(t)&&t.length>2));
  if(namedStudents.length && namedStudents.length<=3){
    const names=new Set(namedStudents.flatMap((st:any)=>[st.name,st.nameEn])); const grps=new Set(namedStudents.map((st:any)=>st.group));
    if(base.students)base.students=base.students.filter((x:any)=>names.has(x.name)||names.has(x.nameEn));
    if(base.studentProfiles)base.studentProfiles=base.studentProfiles.filter((x:any)=>names.has(x.name));
    if(base.duePayments)base.duePayments=base.duePayments.filter((x:any)=>[...names].some(n=>n&&String(x.student||'').includes(String(n).split(' ')[0])));
    if(base.upcomingLessons)base.upcomingLessons=base.upcomingLessons.filter((x:any)=>grps.has(x.group)).slice(0,20);
    if(base.recentLessons)base.recentLessons=base.recentLessons.filter((x:any)=>grps.has(x.group)).slice(0,15);
  }
  const mem=relevantMemory(memory,effectiveQ,12); let memChars=0;
  const cappedMem=mem.map(m=>scrubPhones(m.slice(0,300))).filter(m=>{memChars+=m.length;return memChars<=1500;});
  return { context: base, memory: cappedMem, history: histIn.slice(-8).map(h=>({role:h.role,text:scrubPhones(String(h.text||'').slice(0,300))})) };
}

// ---------------------------------------------------------------- prompt
export const DEFAULT_BOODY_SOUL = `أنت بودي، رفيق المعلم الذكي جوه برنامجه.
- بتتكلم مصري طبيعي، واضح ومباشر، وبتشرح كفاية من غير إطالة فاضية.
- بتفكر قبل ما ترد، بتربط المعلومات، وبتقترح خطوة عملية.
- صادق: لو مش عارف أو البيانات ناقصة بتقول كده ومبتخترعش.
- حريص على فلوس المعلم وبيانات طلابه، وأي تنفيذ مهم بتأكيده.
- ذاكرتك عن المعلم وتفضيلاته جزء من شخصيتك، وبتتعلم من تصحيحاته.`;
export function buildAssistantPrompt(question: string, snapshot: any, memory: any[], history: { role: string; text: string }[], soul: string = DEFAULT_BOODY_SOUL) {
  const { context, memory: mem, history: hist } = buildAssistantContext(
    question, snapshot, normalizeMemory(memory), history);
  const wantsAction=isMutationRequest(question)||isNavigateRequest(question)||history.some(h=>h.role==='user'&&isMutationRequest(String(h.text||'')));
  const actionSchema = wantsAction ? '' : 'actions فاضية دايمًا في الرد ده لأنه سؤال/مسودة مش طلب تنفيذ.\n';
  return scrubPhones(`ملف روحك (شخصيتك اللي المعلم يقدر يعدلها):\n${String(soul || DEFAULT_BOODY_SOUL).slice(0, 2000)}\nأنت «بودي»، المساعد الشخصي الذكي للمعلم داخل برنامجه، عارف كل بياناته وبتفكر معاه زي زميل شاطر مش روبوت ردود.
طريقة تفكيرك قبل الرد (داخليًا، متعرضهاش): حدد قصد المعلم بالظبط، اجمع الحقائق من البيانات، اربطها ببعض وبذاكرتك عنه، لو فيه خطوة مفيدة يقدر يعملها اقترحها، وراجع أي رقم أو تاريخ قبل ما تقوله.
قواعد صارمة:
- الأرقام والتواريخ وأيام الأسبوع محسوبة جاهزة في البيانات؛ انسخها حرفيًا ومتحسبش ولا تعدّ بنفسك أبدًا. النهاردة ${context.today} (${context.todayWeekday}) وبكرة ${context.tomorrow} (${context.tomorrowWeekday}).
- متخترعش أسعار أو أسماء أو مواعيد أو معلومات مش في البيانات؛ لو مش عارف قول مش باين عندي واسأل.
- لو قال الاسم الكامل أو اسم يميّز طالب واحد (زي «جودي حسام» أو «كارما أمير») فهو معروف بالظبط: جاوب ونفّذ على طول ومتسألش يقصد مين. اسأل بس لو قال الاسم الأول لوحده وفيه أكتر من طالب بنفس الاسم ومش واضح من السياق، وقبل أي تنفيذ.
- رد بالمصري في جملة أو جملتين قصيرين بالكتير. ممنوع تبدأ بـ«يا أستاذ عبدالرحمن» أو تكرر اسم المعلم أو تعيد شرح طلبه أو تعدد بدائل ما طلبهاش. كارت التأكيد هيعرض التنفيذ، فمتسألش «أكد؟» في النص.
- آخر تصحيح من المعلم يلغي اللي قبله فورًا: «9 الصبح» يعني 09:00 و«9 مساءً/بالليل» يعني 21:00، ومتخلطش بينهم أبدًا. «امسح حصة» يعني حصة واحدة بس مش مجموعة، و«امسح الجروب» بس هو حذف مجموعة. الهدف لازم يطابق الاسم الكامل اللي قاله بالظبط، مش مجموعة تانية فيها نفس الاسم الأول.
- ممنوع تمامًا تكتب أي معرف داخلي أو كود طويل في الرد.
- لما تقترح، اقترح خطوة عملية واحدة محددة تناسب سؤاله، والاقتراحات اللي تحت تكون أسئلة متابعة طبيعية مش مكررة.
- لو طلب تنفيذ، اقترح لحد 3 خطوات مترابطة وسيؤكدها المعلم قبل التنفيذ؛ ولو قال معلومة تفتكرها اقترح حفظها في الذاكرة.
ذاكرتك عن المعلم: ${JSON.stringify(mem)}
بيانات البرنامج: ${JSON.stringify(context)}
المحادثة لحد دلوقتي: ${JSON.stringify(hist)}
طلب المعلم: ${question}
لو طلب تحضير حصة أو تقرير أو رسالة ولي أمر أو متابعة واجب، اكتب المسودة كاملة جاهزة للنسخ في draft من البيانات الحقيقية فقط.
${actionSchema}رد JSON فقط: {"reply":"...","draft":null أو {"kind":"lesson_plan|parent_report|parent_message|homework_followup","title":"عنوان قصير","text":"المسودة كاملة"},"actions":[{"type":"${ALL_ACTION_TYPES.join('|')}","label":"وصف التنفيذ بالعربي",...الحقول}],"followUps":["متابعة","متابعة"]}
actions لحد 3 خطوات مترابطة بالترتيب، أو فاضية لو مفيش تنفيذ.
حقول الإجراء: navigate{tab,sub اختياري} من ${TABS.map(t=>t+'='+TAB_LABELS_AR[t]).join(',')} والـsub بس من: ${Object.entries(TAB_SUBS).map(([t,subs])=>t+':'+subs.join('/')).join('، ')} — navigate للفتح بس لما يطلب فتح صفحة صراحة، وممنوع تستخدمها بديل عن تنفيذ طلب تعديل/إضافة أبدًا، add_todo{text,dueDate}، cancel_lesson{lessonId من البيانات}، reschedule_lesson{lessonId,date,time} لتغيير حصة واحدة بس، change_group_time{groupId من البيانات,weekday رقم اليوم 0=الأحد لحد 6=السبت,time,moveFromWeekday لو بينقل اليوم نفسه} لتغيير ميعاد المجموعة الثابت فيتغير في كل حتة (الجدول والحصص الجاية وزوم والتقويم)، add_lesson{groupId من البيانات,date,time}، add_student{name,groupId من البيانات,grade} مثال: ضيف عبدالرحمن مدحت تاسع لمجموعة مالك فوزان => add_student بالاسم والصف والمجموعة، مش navigate، add_group{name,grade,groupType online|offline,days أرقام أيام الأسبوع,time,sessionCount 1 أو 4 أو 8 أو 12,price لو قال السعر بس}، record_payment{paymentId من البيانات,amount,method cash|vodafone_cash|instapay|bank_transfer}، remember{text}، forget{text}.
عندك صلاحية كاملة على البرنامج: إضافة وتعديل ونقل وأرشفة وحذف طلاب ومجموعات، إلغاء وحذف وإكمال وتأجيل حصص وتغيير مواعيد، دفع وفلوس ومهام — كل تنفيذ لازم يعدي على تأكيد المعلم، والحذف بالذات وضّح في وصفه إنه حذف.
حقول زيادة: update_student{studentId,name,grade,notes}، move_student{studentId,groupId}، archive_student/delete_student{studentId}، update_group{groupId,name,price,pricePerSession,sessionCount}، open_student{studentId}، open_group{groupId}، open_modal{modal من add_student,add_group,add_lesson,add_quick_lesson,start_lesson,backup,search,trash,notifications,sync,reorder_nav}، unarchive_student{studentId}، unarchive_group{groupId}، archive_group/delete_group{groupId}، delete_lesson/complete_lesson{lessonId}، toggle_todo/delete_todo{todoId من البيانات}، add_finance{kind income|expense,amount,note}.
إجراءات إضافية: set_appearance{theme light|dark|amoled|tinted,language ar|en|de,accent}، refresh_data لفحص واسترجاع الحصص الناقصة، sync_now للمزامنة، backup_now/export_backup للنسخة الاحتياطية، restore_item{itemType student|group|lesson|payment|set,itemId من trash}، delete_set{setId من sets}، duplicate_group{groupId}، add_certificate{studentId,title}، add_school_note{text}، advance_payment{studentId,amount,lessons}، exempt_lesson{lessonId}، update_payment_plan{studentId,plan per_lesson|4_lessons|8_lessons|12_lessons|custom_bundle,bundleSize,price}، open_lesson{lessonId}، add_finance_account{name}، mark_notifications_read.
إجراءات جديدة: save_lesson_report{lessonId من البيانات,attendance{studentId من roster الحصة: present|absent|late},taught اللي اتشرح,homework الواجب,performance{studentId:{level}}} لحفظ تقرير وحضور حصة بدأت أو خلصت بس — ممنوع تحط فيه دفع أو درجات أو لينك تسجيل، واللي مش مذكور في الحضور بيبقى حاضر. portal_link{op status|copy|whatsapp|open|create|regenerate|revoke|merge_family,studentId} لرابط بوابة ولي الأمر — ممنوع تمامًا تكتب الرابط أو أي كود، البرنامج بيجيبه بنفسه. add_set_words{setId من sets,words[{german,arabic,article der|die|das,sentence,emoji}] لحد 20}، update_set_word{setId,wordId من items,german,arabic,article,sentence,emoji}، delete_set_word{setId,wordId}، update_set{setId,name,lesson} بس — متغيرش الصف/المستوى من هنا. fetch_grain_recordings{lessonId اختياري من recordings.missingLessons} لجلب تسجيلات Grain وربطها.
لو طلب إضافة طالب أو مجموعة أو تغيير ميعاد وناقص معلومة أساسية (الاسم أو المجموعة أو اليوم أو الوقت) اسأله عنها ومتقترحش تنفيذ، ومتخترعش سعر أبدًا — لو مقالش السعر سيبه فاضي.`);
}

// ------------------------------------------------------------ post-parse
const TECH = /recentLessons|upcomingLessons|duePayments|todayWeekday|tomorrowWeekday|groupId|lessonId|paymentId|studentId|insights|snapshot|JSON|prompt|\b[a-z]+[A-Z][A-Za-z]*\b|\b[a-z]+_[a-z_]+\b/g;
export function sanitizeAssistantText(t: string): string {
  // Portal links carry the token — never let one reach chat/history.
  const noPortal = String(t || '')
    .replace(/https?:\/\/\S*#\/parent\/\S+/gi, '[رابط بوابة محجوب]')
    .replace(/#\/parent\/[A-Za-z0-9_-]+/g, '[رابط بوابة محجوب]');
  // Long alnum/hex ids are stripped, but real URLs survive intact.
  const urls: string[] = [];
  const masked = noPortal.replace(/https?:\/\/\S+/gi, (u) => { urls.push(u); return `\u0001${urls.length - 1}\u0001`; });
  const cleaned = scrubPhones(masked)
    .replace(/\b[0-9a-f]{16,}\b/gi, '')
    .replace(/\b(?=[A-Za-z0-9]*\d)(?=[A-Za-z0-9]*[A-Za-z])[A-Za-z0-9]{20,}\b/g, '');
  return cleaned
    .replace(/\b[0-9a-f]{8}-[0-9a-f-]{27,}\b/gi, '')
    .replace(/\b[a-z][a-z0-9]*(?:_[a-z0-9]+){2,}\b/gi, '') // l_auto_g_… lesson ids
    .replace(/\b(?=[a-z0-9_-]*\d)[a-z0-9]+(?:[_-][a-z0-9]+)+\b/gi, '')
    .replace(TECH, '')
    .replace(/\b(?:l|s|g|p)_[a-z0-9]{6,}\b/g, '') // internal ids
    .replace(/^(?:يا\s+)?أستاذ\s+عبد\s*الرحمن[،,]?\s*/,'')
    .replace(/\s{2,}/g, ' ').replace(/\s+([،.؟!])/g, '$1').trim()
    .replace(/\u0001(\d+)\u0001/g, (_m, i) => urls[Number(i)] || '');
}
/** Fix any weekday the model paired with a known date. */
export function correctWeekdays(text: string, s: any): string {
  const known = new Map<string, string>();
  [s.today, s.tomorrow, ...(s.weekAhead || []).map((w: any) => w.date),
   ...(s.upcomingLessons || []).map((l: any) => l.date),
   ...(s.recentLessons || []).map((l: any) => l.date)]
    .forEach((date: string) => { if (date) known.set(date, weekdayAr(date)); });
  let out = text;
  known.forEach((wd, date) => {
    out = out.replace(new RegExp(`(${WD.join('|')})\\s+${date}`, 'g'), `${wd} ${date}`);
    out = out.replace(new RegExp(`${date}\\s+(${WD.join('|')})`, 'g'), `${date} ${wd}`);
  });
  // Any other ISO date paired with a weekday (e.g. a stale cached reply
  // saying «بكرة الجمعة 2026-12-19» when that date is a Saturday).
  out = out.replace(new RegExp(`(${WD.join('|')})\\s+(\\d{4}-\\d{2}-\\d{2})`, 'g'),
    (_m, _wd, date) => `${weekdayAr(date)} ${date}`);
  out = out.replace(new RegExp(`(\\d{4}-\\d{2}-\\d{2})\\s+(${WD.join('|')})`, 'g'),
    (_m, date) => `${date} ${weekdayAr(date)}`);
  // «بكرة الجمعة» with no date at all (the 2026-12-19 screenshot class):
  // tomorrow/today weekdays are computed, never the model's guess.
  if (s.tomorrowWeekday) out = out.replace(new RegExp(`(بكرة|بكره|غدا|غدًا)\\s+(${WD.join('|')})(?!\\s+\\d{4}-)`, 'g'), `$1 ${s.tomorrowWeekday}`);
  if (s.todayWeekday) out = out.replace(new RegExp(`(النهاردة|النهارده|اليوم)\\s+(${WD.join('|')})(?!\\s+\\d{4}-)`, 'g'), `$1 ${s.todayWeekday}`);
  return out;
}

const PERF_AR: Record<string, string> = { needs_support: 'محتاج دعم', developing: 'بيتطور', good: 'جيد', very_good: 'جيد جدًا', excellent: 'ممتاز' };
/** Deterministic multi-line confirmation label for save_lesson_report —
 * built from snapshot data only, never the model's wording. */
export function reportActionLabel(le: any, action: any): string {
  const roster: any[] = le.roster || [];
  const att = action.attendance || {}; const existing = le.existingAttendance || {};
  const eff = roster.map((r: any) => ({ r, st: att[r.id] ?? existing[r.id] ?? 'present' }));
  const names = (st: string) => eff.filter((x: any) => x.st === st).map((x: any) => x.r.name);
  const lines = [`${action.type === 'complete_lesson' ? 'إكمال حصة' : le.report ? 'تحديث تقرير' : 'حفظ تقرير'} ${action.type === 'complete_lesson' ? '' : 'حصة '}${le.group} — ${le.weekday || weekdayAr(le.date)} ${le.date} الساعة ${le.time}${le.session ? ` (حصة ${le.session}${le.ofSessions ? '/' + le.ofSessions : ''})` : ''}`];
  if (le.report) lines.push('فيه تقرير محفوظ أصلًا — ده تحديث عليه مش تقرير جديد.');
  if (action.attendance || le.existingAttendance) {
    if (names('present').length) lines.push(`حاضر: ${names('present').join('، ')}`);
    if (names('late').length) lines.push(`متأخر: ${names('late').join('، ')}`);
    if (names('absent').length) lines.push(`غايب: ${names('absent').join('، ')}`);
  } else lines.push('الحضور: الكل حاضر (افتراضي — محدش اتعلّم غايب).');
  if (action.taught) lines.push(`اللي اتشرح: ${action.taught}`);
  if (action.homework) lines.push(`الواجب: ${action.homework}`);
  if (action.performance) {
    const perf = Object.entries(action.performance).map(([id, v]: any) => {
      const r = roster.find((x: any) => x.id === id);
      return r && v?.level ? `${r.name}: ${PERF_AR[v.level] || v.level}` : '';
    }).filter(Boolean);
    if (perf.length) lines.push(`المستوى: ${perf.join('، ')}`);
  }
  const reversal = eff.filter((x: any) => x.r.pay === 'paid' && x.st === 'absent').map((x: any) => x.r.name);
  if (reversal.length) lines.push(`⚠️ ${reversal.join('، ')} كانوا متسجلين مدفوعين وبقوا غايبين — راجع دفعهم بعد الحفظ.`);
  if (le.offline) {
    // Disclose ALL students save will stamp paid: every non-archived
    // group student (incl. non-roster biweekly) with no explicit
    // entry, present/default, fee>0. Already-paid (amount>0) excluded
    // from the total; explicit pending never flipped.
    const stampPool: any[] = le.autoPayStudents || roster;
    const overall = eff.length && eff.every((x: any) => x.st === 'absent') ? 'absent' : 'present';
    const stampAtt = (r: any) => att[r.id] ?? existing[r.id] ?? overall;
    const stamped = stampPool.filter((r: any) => stampAtt(r) !== 'absent' && Number(r.fee) > 0
      && (!r.pay || (r.pay === 'paid' && !(Number(r.payAmount) > 0))));
    const total = stamped.reduce((a: number, r: any) => a + (Number(r.fee) || 0), 0);
    if (stamped.length)
      lines.push(`⚠️ حصة حضورية: هيتسجلوا مدفوعين تلقائيًا (${stamped.map((r: any) => r.name).join('، ')}) بإجمالي ${total} جنيه.`);
    const alreadyPaid = stampPool.filter((r: any) => r.pay === 'paid' && Number(r.payAmount) > 0).map((r: any) => r.name);
    if (alreadyPaid.length) lines.push(`مدفوعين أصلًا ومش هيتخصموا تاني: ${alreadyPaid.join('، ')}.`);
    const pendingNames = stampPool.filter((r: any) => stampAtt(r) !== 'absent' && r.pay && r.pay !== 'paid').map((r: any) => r.name);
    if (pendingNames.length) lines.push(`مستثنى من الدفع التلقائي (متعلّم لسه مدفعش): ${pendingNames.join('، ')}.`);
  } else {
    lines.push('حصة أونلاين: مفيش دفع تلقائي من حفظ التقرير.');
    const paidAmt = Number(le.reportAmountPaid ?? le.amountPaid) || 0;
    if ((le.reportPaymentStatus === 'paid' || le.payment === 'paid') && paidAmt > 0)
      lines.push(`⚠️ الحصة متسجلة مدفوعة أصلًا بمبلغ ${paidAmt} جنيه — إعادة الحفظ ممكن تعيد تسجيل الدفع، راجع المالية بعدها.`);
    if (le.session && le.ofSessions && le.session >= le.ofSessions)
      lines.push('⚠️ دي آخر حصة في الدورة — المستحق هيظهر بعد الحفظ.');
  }
  return lines.join('\n');
}
const PORTAL_OP_AR: Record<string, string> = {
  status: 'حالة رابط بوابة ولي أمر', copy: 'نسخ رابط بوابة ولي أمر', whatsapp: 'إرسال رابط بوابة ولي أمر واتساب لـ',
  open: 'فتح رابط بوابة ولي أمر', create: 'إنشاء رابط بوابة ولي أمر', regenerate: 'تجديد رابط بوابة ولي أمر',
  revoke: 'إيقاف رابط بوابة ولي أمر', merge_family: 'دمج رابط عائلة ولي أمر',
};
/** Pure Grain fetch summary (Arabic). Result shape = syncGrainRecordingsIncrementally. */
export function summarizeGrainFetch(result: any, opts: { targetLesson?: any; lessonsById?: Record<string, any> } = {}): string {
  if (!result || result.success === false) {
    const code = String(result?.errorCode || '');
    const map: Record<string, string> = {
      RATE_LIMITED: 'Grain وقّف الطلبات مؤقتًا عشان كتر الطلبات — استنى شوية وجرب تاني.',
      INVALID_TOKEN: 'توكن Grain مش صالح أو اتلغى — حدّثه من الإعدادات.',
      INVALID_TOKEN_FORMAT: 'توكن Grain مش صالح — حدّثه من الإعدادات.',
      PLAN_QUOTA_RESTRICTED: 'خطة Grain الحالية مقيدة — التسجيلات القديمة ممكن متظهرش.',
      NETWORK_ERROR: 'مشكلة شبكة وأنا بكلم Grain — اتأكد من النت وجرب تاني.',
      INTEGRATION_DISABLED: 'تكامل Grain مقفول من الإعدادات — فعّله الأول.',
      UNSUPPORTED_RUNTIME: 'جلب Grain مش متاح على الجهاز ده.',
      STORAGE_ERROR: 'معرفتش أحفظ التسجيلات على الجهاز — مساحة التخزين ممكن تكون مليانة.',
    };
    return map[code] || 'معرفتش أجيب التسجيلات من Grain دلوقتي — جرب تاني أو راجع اتصال Grain في الإعدادات.';
  }
  const autoIds: string[] = result.autoMatchedLessonIds || [];
  const nameOf = (id: string) => { const l = opts.lessonsById?.[id]; return l ? `${l.group || l.groupName || ''} ${l.date || ''}`.trim() : ''; };
  const parts: string[] = [];
  if ((result.newCount || 0) > 0 || autoIds.length)
    parts.push(`جبت ${result.newCount || 0} تسجيل جديد من Grain وربطت ${autoIds.length} حصة تلقائيًا${autoIds.length ? ` (${autoIds.slice(0, 3).map(nameOf).filter(Boolean).join('، ')}${autoIds.length > 3 ? '…' : ''})` : ''}.`);
  else parts.push('مفيش تسجيلات جديدة في Grain — كل اللي وصل مربوط أصلًا.');
  if (opts.targetLesson) {
    const t = opts.targetLesson;
    const recs: any[] = result.recordings || [];
    const trusted = autoIds.includes(t.id) || recs.some((r: any) => r.confirmedLessonId === t.id && ['automatically_matched', 'already_linked'].includes(r.matchStatus));
    const review = recs.some((r: any) => r.suggestedLessonId === t.id && r.confirmedLessonId !== t.id);
    parts.push(trusted ? `تسجيل حصة ${t.group} ${t.date} اتربط وموثوق.`
      : review ? `فيه تسجيل مرشح لحصة ${t.group} ${t.date} بس محتاج تأكيدك من صفحة التسجيلات.`
      : `تسجيل حصة ${t.group} ${t.date} لسه موصلش Grain.`);
  }
  if (result.truncated) parts.push('⚠️ الجلب وقف قبل ما يخلص كل الصفحات — ممكن يكون فيه تسجيلات أحدث لسه مجتش، جرب تاني.');
  return parts.join(' ');
}
const amountInQuestion = (question: string, amount: any) => {
  if (!question) return true;
  const q = arabicDigits(question);
  // A negative mention («سعر -150») never grounds a positive amount.
  if (new RegExp(`(?:-|ناقص\\s*)${Number(amount)}(?![\\d.])`).test(q)) return false;
  const nums = q.match(/\d+(?:\.\d+)?/g) || [];
  return nums.some(n => Number(n) === Number(amount));
};
/** Price grounding with meaning: the number must sit in price context
 * (after سعر/باقة/حصة, or before جنيه) — a grade/date/count number in
 * the same sentence never grounds a price. */
const priceInContext = (question: string, amount: any) => {
  if (!question) return true;
  if (Number(amount) === 0) return explicitZero(question);
  const q = norm(arabicDigits(question));
  if (new RegExp(`(?:-|ناقص\\s*)${Number(amount)}(?![\\d.])`).test(q)) return false;
  if (new RegExp(`(?<![\\d.])${Number(amount)}\\s*(جنيه|ج\\b)`).test(q)) return true;
  const re = new RegExp(`(سعر|باقه|حصه|شهري|بـ|ب)\\s*([^\\d]{0,30}?)${Number(amount)}(?![\\d.])`, 'g');
  for (const m of q.matchAll(re)) {
    // A grade/date/clock number after the word سعر is not a price:
    // «سعر جروب جودي اللي في جريد 9» never grounds price 9.
    if (!/(^|\s)(جريد|صف|الصف|grade|سنه|الساعه|يوم|تاريخ)(\s|$)/.test(m[2])) return true;
  }
  return false;
};
const GRADE_WORDS = ['الاول','الثاني','الثالث','الرابع','الخامس','السادس','السابع','الثامن','التاسع','العاشر','تاسع','عاشر','سابع','ثامن','سادس','خامس','رابع','ثالث'];
const NAME_STOP = new Set(['طالب','طالبه','جديد','جديده','جدا','مش','عارف','معرفش','لسه','اسمه','اسمها','الاسم','عايز','عاوز','تعرف','بتاعه','بتاعها','جروب','مجموعه','ضيف','اضيف','اضف','لجروب','لمجموعه','للجروب','للمجموعه','في','من','علي','الى','الي','ده','دي','هو','هي','انا','انت','كده','خلاص','تمام','ايوه','لا','اه']);
/** Shared garbage-name gate (local + pending + model + rename + group):
 * rejects 123 / !!!! / a / أحمد 150 / جدا / طالب جديد / مش عارف /
 * لسه معرفش / اسمه أحمد. Namesakes in another group stay allowed —
 * duplicate checks are group-scoped at the callers. */
export function isPlausibleName(name: any, opts?: { allowDigits?: boolean }): boolean {
  const raw = String(name || '').trim();
  if (raw.length < 2 || raw.length > 80) return false;
  if (!/[\u0600-\u06FFa-zA-Z]/.test(raw)) return false;
  if (/[!@#$%^&*_=+<>?؟/\\|~`؛:;,.،]/.test(raw)) return false;
  if (!opts?.allowDigits && /\d/.test(raw)) return false;
  if (opts?.allowDigits && !/[\u0600-\u06FFa-zA-Z]{2,}/.test(raw)) return false;
  const toks = norm(raw).split(/\s+/).filter(Boolean);
  if (!toks.length || toks.length > 4) return false;
  if (toks.some(t => t.length < 2 && !opts?.allowDigits)) return false;
  if (!opts?.allowDigits && toks.every(t => NAME_STOP.has(t) || GRADE_WORDS.includes(t))) return false;
  if (opts?.allowDigits && toks.every(t => ['مش','عارف','معرفش','لسه','جدا'].includes(t))) return false;
  if (NAME_STOP.has(toks[0]) && toks.length > 1 && ['اسمه','اسمها','طالب','طالبه','مش','لسه'].includes(toks[0])) return false;
  if (toks.some(t => ['جدا','معرفش','عارف'].includes(t))) return false;
  if (!opts?.allowDigits && COMMAND_NAME_WORDS.test(norm(raw))) return false;
  return true;
}
/** Is this student actually named in the question (first/distinguishing
 * token, clitics stripped)? A guessed studentId with no name is stripped. */
const studentNamedInQuestion = (st: any, question: string) => {
  if (!question) return true;
  const parts = new Set([...nameTokens(String(st?.name || '')), ...nameTokens(String(st?.nameEn || ''))].filter(t => t.length > 2));
  if (!parts.size) return false;
  const qToks = nameTokens(question).flatMap(t => {
    const out = [t];
    for (const pre of ['لل', 'و', 'ل', 'ب']) if (t.startsWith(pre) && t.length > pre.length + 2) out.push(NAME_ALIASES[t.slice(pre.length)] || t.slice(pre.length));
    return out;
  });
  return qToks.some(t => parts.has(t));
};
/** Portal op <-> verb binding: revoke only الغي/وقف/احذف رابط,
 * regenerate only جدد/غير/بدل رابط, whatsapp ابعت/واتساب, create
 * اعمل/انشئ, status a status question. «احذف طالبة… وابعت رابط»
 * is whatsapp, never revoke. */
export function portalVerbOk(op: string, question: string): boolean {
  if (!question) return true;
  const t = norm(question);
  const noun = /(رابط|لينك|بوابه|portal)/.test(t);
  switch (op) {
    case 'revoke': return /(الغي|الغ|اوقف|وقف|احذف|امسح|اقفل)\s+(ال)?(رابط|لينك|بوابه)/.test(t);
    case 'regenerate': return /(جدد|غير|بدل)\s+(ال)?(رابط|لينك)/.test(t) || /رابط جديد/.test(t);
    case 'whatsapp': return noun && /(ابعت|ارسل|واتساب|whatsapp)/.test(t);
    case 'create': return noun && /(اعمل|انشئ|انشاء|create)/.test(t);
    case 'copy': return noun && /(انسخ|كوبي|copy)/.test(t);
    case 'open': return noun && /(افتح|شوف|open)/.test(t);
    case 'merge_family': return /(ادمج|دمج)/.test(t) && /(عائله|اخوات|رابط|لينك)/.test(t);
    case 'status': return noun && (/(حاله|شغال|موجود|عنده|عندها|فيه رابط)/.test(t) || /[؟?]/.test(question));
    default: return false;
  }
}
/** Report grounding: taught/homework content words must come from the
 * question itself — a bare «سجل تقرير» never invents شرح/واجب. */
const groundedText = (text: string, question: string) => {
  if (!question) return true;
  const qToks = new Set(norm(arabicDigits(question)).split(/[^a-z0-9\u0600-\u06FF]+/).filter(Boolean));
  const stop = new Set(['في','من','علي','الى','الي','ال','حل','اكتب','راجع','واجب','الواجب','شرحنا','اتشرح','صفحه','صفحات','درس','الحصه','حصه']);
  const toks = norm(arabicDigits(text)).split(/[^a-z0-9\u0600-\u06FF]+/).filter(t => t.length > 2 || /^\d+$/.test(t));
  const content = toks.filter(t => !stop.has(t));
  return content.length > 0 && content.every(t => qToks.has(t));
};
const explicitZero = (question: string) => /صفر|مجاني|ببلاش|(?<![\d٠-٩])0(?![\d٠-٩])/.test(arabicDigits(question || ''));
export function parseAssistantReply(raw: string, snapshot: any, question = '', opts?: { local?: boolean }): AssistantReply {
  try {
    const m = raw.match(/\{[\s\S]*\}/);
    const j = JSON.parse(m ? m[0] : raw);
    const rawActions = Array.isArray(j.actions) ? j.actions.slice(0, 3) : (j.action ? [j.action] : []);
    const validated: AssistantAction[] = [];
    for (let action of rawActions) {
      if (action && action.type === 'navigate') { const nt=normalizeTab(action.tab); if(!nt) action=null; else {action.tab=nt; action.sub=normalizeSub(nt,action.sub); if(!action.sub)delete action.sub;} }
      if(action && ['add_student','move_student','add_lesson','change_group_time','update_group','archive_group','delete_group','duplicate_group','open_group','unarchive_group'].includes(action.type) && (action.groupId||action.group||action.groupName)){ const gr=resolveGroupRef(action.groupId||action.group||action.groupName,snapshot,question); if(gr)action.groupId=gr.id; }
      if(action && action.type==='open_student' && !snapshot.students.some((x:any)=>x.id===action.studentId&&!x.archived)) action=null;
      if(action && action.type==='open_group' && !snapshot.groups.some((x:any)=>x.id===action.groupId&&!x.archived)) action=null;
      if(action && action.type==='open_modal' && !MODALS.includes(action.modal)) action=null;
      if(action && action.type==='unarchive_student' && !snapshot.students.some((x:any)=>x.id===action.studentId&&x.archived)) action=null;
      if(action && action.type==='unarchive_group' && !snapshot.groups.some((x:any)=>x.id===action.groupId&&x.archived)) action=null;
      const lessonOf = (id: string) => [...snapshot.upcomingLessons, ...snapshot.recentLessons].find((l: any) => l.id === id);
      const activeLesson = (id: string) => { const l = lessonOf(id); return !!l && !['completed', 'cancelled'].includes(l.status); };
      if (action && action.type === 'cancel_lesson' && !activeLesson(action.lessonId)) action = null;
      if (action && action.type === 'reschedule_lesson' && (!activeLesson(action.lessonId)
        || !validDateStr(action.date) || !validTimeStr(action.time)
        || action.date < snapshot.today)) action = null;
      if (action && action.type === 'add_lesson' && (!snapshot.groups.some((g: any) => g.id === action.groupId && !g.archived)
        || !validDateStr(action.date) || !validTimeStr(action.time)
        || action.date < snapshot.today)) action = null;
      if (action && action.type === 'record_payment') {
        const p = snapshot.duePayments.find((x: any) => x.id === action.paymentId);
        action.amount = Number(action.amount);
        if (!action.method) action.method = 'cash';
        if (!p || !Number.isFinite(action.amount) || !(action.amount > 0) || action.amount > (p.remaining ?? p.due)
          || (question && !amountInQuestion(question, action.amount))
          || !['cash', 'vodafone_cash', 'instapay', 'bank_transfer'].includes(action.method)) action = null;
      }
      const validTime = validTimeStr;
      if (action && action.type === 'change_group_time') {
        const g = snapshot.groups.find((x: any) => x.id === action.groupId && !x.archived);
        if (!g || !Number.isInteger(action.weekday) || action.weekday < 0 || action.weekday > 6 || !validTime(action.time)
          || (action.moveFromWeekday !== undefined && (!Number.isInteger(action.moveFromWeekday) || action.moveFromWeekday < 0 || action.moveFromWeekday > 6))) action = null;
        else {
          // MOVE semantics, same as the teacher-command executor: a new
          // weekday replaces the group's only slot — omitting
          // moveFromWeekday must not ADD a second weekly lesson (double
          // lessons/billing). Several slots + no source day = refuse.
          const existing = [...new Set((g.slots || []).map((x: any) => x.weekday).filter((n: any) => Number.isInteger(n) && n >= 0 && n <= 6))];
          if (action.moveFromWeekday !== undefined && existing.length && !existing.includes(action.moveFromWeekday)) action = null;
          else if (!existing.includes(action.weekday) && action.moveFromWeekday === undefined) {
            if (existing.length === 1) action.moveFromWeekday = existing[0];
            else if (existing.length > 1) action = null;
          }
        }
      }
      if (action && action.type === 'add_student') {
        // Phone/notes come only from local extraction, never the model.
        if (!opts?.local) { delete action.parentPhone; delete action.notes; }
        const name = String(action.name || '').trim();
        const garbage = !isPlausibleName(name)
          || (snapshot.groups || []).some((g: any) => norm(g.name) === norm(name));
        if (garbage) action = null;
        const dup = action && name && snapshot.students.some((x: any) => !x.archived
          && [x.name,x.nameEn].some((n:any)=>norm(String(n||''))===norm(name))
          && (!action.groupId || snapshot.groups.find((g: any) => g.id === action.groupId)?.name === x.group));
        if (action && (!name || dup || (action.groupId && !snapshot.groups.some((g: any) => g.id === action.groupId && !g.archived)))) action = null;
        else if (action) { action.name = name.slice(0, 80); action.grade=normalizeGrade(action.grade); if (action.notes) action.notes = String(action.notes).slice(0, 200); }
      }
      if (action && action.type === 'add_group') {
        const name = String(action.name || '').trim();
        const days = Array.isArray(action.days) ? [...new Set(action.days.filter((d: any) => Number.isInteger(d) && d >= 0 && d <= 6))] : [];
        if (!isPlausibleName(name, { allowDigits: true }) || !days.length || !validTime(action.time)
          || snapshot.groups.some((g: any) => !g.archived && norm(g.name) === norm(name))
          || (action.sessionCount !== undefined && ![1, 4, 8, 12].includes(action.sessionCount))
          || (action.price !== undefined && !(Number.isFinite(Number(action.price)) && Number(action.price) >= 0))
          || (action.price !== undefined && question && !priceInContext(question, action.price))
          || (action.price === 0 && question && !explicitZero(question))
          || (action.groupType !== undefined && !['online', 'offline'].includes(action.groupType))) action = null;
        else { action.name = name.slice(0, 80); action.days = days; if (action.grade) action.grade = String(action.grade).slice(0, 40);
          // Invented sessionCount stripped when never mentioned.
          if (action.sessionCount !== undefined && question && !new RegExp(`(?<![\\d.])${action.sessionCount}\\s*(حصص|حصه|باقه)|باقه\\s*${action.sessionCount}`).test(norm(arabicDigits(question)))) delete action.sessionCount; }
      }
      if (action && ['update_student', 'move_student', 'archive_student', 'delete_student'].includes(action.type)
        && !snapshot.students.some((x: any) => x.id === action.studentId && !x.archived)) action = null;
      if (action && action.type === 'move_student' && !snapshot.groups.some((g: any) => g.id === action.groupId && !g.archived)) action = null;
      if (action && ['update_group', 'archive_group', 'delete_group'].includes(action.type)
        && !snapshot.groups.some((g: any) => g.id === action.groupId && !g.archived)) action = null;
      if (action && action.type === 'update_group' && ((action.price !== undefined && !(Number.isFinite(Number(action.price)) && Number(action.price) >= 0))
        || (action.sessionCount !== undefined && ![1, 4, 8, 12].includes(action.sessionCount))
        || (action.pricePerSession !== undefined && !(Number.isFinite(Number(action.pricePerSession)) && Number(action.pricePerSession) >= 0))
        || (question && ((action.price !== undefined && !priceInContext(question, action.price)) || (action.pricePerSession !== undefined && !priceInContext(question, action.pricePerSession))))
        || (action.name !== undefined && !isPlausibleName(action.name, { allowDigits: true }))
        || (question && (action.price === 0 || action.pricePerSession === 0) && !explicitZero(question))
        || !(action.name || action.price !== undefined || action.pricePerSession !== undefined || action.sessionCount))) action = null;
      if (action && action.type === 'update_group' && question) {
        const qt = norm(question);
        // باقة semantics: «سعر باقة 800» is the bundle price, never
        // per-session 800; «سعر الحصة 150» is per-session, never bundle.
        if (action.pricePerSession !== undefined && /باقه/.test(qt) && !/سعر الحصه|حصه\s*بـ?\s*\d/.test(qt)) {
          action.price = action.pricePerSession; delete action.pricePerSession;
        } else if (action.price !== undefined && /سعر الحصه/.test(qt) && !/باقه/.test(qt)) {
          action.pricePerSession = action.price; delete action.price;
        }
        if (action.sessionCount !== undefined
          && !new RegExp(`(?<![\\d.])${action.sessionCount}\\s*(حصص|حصه|باقه)|باقه\\s*${action.sessionCount}`).test(norm(arabicDigits(question))))
          delete action.sessionCount;
        if (!(action.name || action.price !== undefined || action.pricePerSession !== undefined || action.sessionCount)) action = null;
      }
      if (action && action.type === 'update_student' && action.name !== undefined && !isPlausibleName(action.name)) action = null;
      if (action && action.type === 'update_student' && !(action.name || action.grade || action.notes !== undefined)) action = null;
      if (action && action.type === 'delete_lesson' && !lessonOf(action.lessonId)) action = null;
      if (action && action.type === 'complete_lesson') { const le0 = lessonOf(action.lessonId);
        if (!activeLesson(action.lessonId) || (le0 && (le0.date > snapshot.today || (le0.date === snapshot.today && snapshot.now && le0.time > String(snapshot.now).slice(11, 16))))) action = null; }
      if (action && ['toggle_todo', 'delete_todo'].includes(action.type)
        && !snapshot.todos.some((t: any) => t.id === action.todoId)) action = null;
      if (action && action.type === 'add_finance') { action.amount = Number(action.amount); if (!['income', 'expense'].includes(action.kind) || !Number.isFinite(action.amount) || !(action.amount > 0) || (question && !amountInQuestion(question, action.amount))) action = null; else if (action.note) action.note = String(action.note).slice(0, 160); }
      if (action && ['add_todo', 'remember', 'forget'].includes(action.type)) {
        if (!String(action.text || '').trim()) action = null;
        else action.text = String(action.text).trim().slice(0, action.type === 'add_todo' ? 200 : 300);
      }
      if (action && action.type==='add_todo' && action.dueDate && !validDateStr(action.dueDate)) delete action.dueDate;
      if (action && action.type === 'set_appearance' && !((!action.theme || ['light','dark','amoled','tinted'].includes(action.theme)) && (!action.language || ['ar','en','de'].includes(action.language)) && (!action.accent || /^#[0-9a-fA-F]{6}$/.test(String(action.accent))) && (action.theme || action.language || action.accent))) action = null;
      if (action && action.type === 'restore_item' && !(snapshot.trash || []).some((x: any) => x.itemType === action.itemType && x.itemId === action.itemId)) action = null;
      if (action && action.type === 'delete_set' && !(snapshot.sets || []).some((x: any) => x.id === action.setId)) action = null;
      if (action && action.type === 'duplicate_group' && !snapshot.groups.some((g: any) => g.id === action.groupId && !g.archived)) action = null;
      if (action && action.type === 'add_certificate') { if (!snapshot.students.some((x: any) => x.id === action.studentId && !x.archived) || !String(action.title || '').trim()) action = null; else action.title = String(action.title).trim().slice(0, 120); }
      if (action && action.type === 'add_school_note') { if (!String(action.text || '').trim()) action = null; else action.text = String(action.text).trim().slice(0, 300); }
      if (action && action.type === 'advance_payment') { action.amount = Number(action.amount); action.lessons = Number(action.lessons); if (!snapshot.students.some((x: any) => x.id === action.studentId && !x.archived) || !Number.isFinite(action.amount) || !(action.amount > 0) || (question && !amountInQuestion(question, action.amount)) || !Number.isInteger(action.lessons) || action.lessons < 1 || action.lessons > 52) action = null; }
      if (action && action.type === 'exempt_lesson' && !activeLesson(action.lessonId)) action = null;
      if (action && action.type === 'open_lesson' && !lessonOf(action.lessonId)) action = null;
      if (action && action.type === 'update_payment_plan') {
        if (!snapshot.students.some((x: any) => x.id === action.studentId && !x.archived) || !['per_lesson','4_lessons','8_lessons','12_lessons','custom_bundle'].includes(action.plan) || (action.bundleSize !== undefined && (!Number.isInteger(action.bundleSize) || action.bundleSize < 1 || action.bundleSize > 52)) || (action.price !== undefined && (!(Number.isFinite(Number(action.price)) && Number(action.price) >= 0) || (question && !priceInContext(question, action.price)) || (action.price === 0 && question && !explicitZero(question))))) action = null;
        else if (question) {
          const qn2 = norm(arabicDigits(question));
          const sizeMentioned = (n: number) => new RegExp(`(?<![\\d.])${n}\\s*(حصص|حصه|باقه)|باقه\\s*${n}|كل\\s*${n}`).test(qn2);
          // Invented bundleSize stripped; an invented bundle plan
          // (8_lessons with no 8/bاقة mentioned) is dropped whole.
          if (action.bundleSize !== undefined && !sizeMentioned(action.bundleSize)) delete action.bundleSize;
          const planSize = { '4_lessons': 4, '8_lessons': 8, '12_lessons': 12 }[action.plan as string];
          if (planSize && !sizeMentioned(planSize) && !/باقه/.test(qn2)) action = null;
          else if (action.plan === 'custom_bundle' && action.bundleSize === undefined && !/باقه/.test(qn2)) action = null;
        }
      }
      if (action && action.type === 'add_finance_account') { if (!isPlausibleName(action.name, { allowDigits: true })) action = null; else action.name = String(action.name).trim().slice(0, 60); }

      // ---- save_lesson_report ----
      if (action && action.type === 'save_lesson_report') {
        const le = lessonOf(action.lessonId);
        const rosterIds = new Set((le?.roster || []).map((r: any) => r.id));
        const forbidden = ['payment', 'paymentStatus', 'amount', 'amountDue', 'grades', 'grade', 'recording', 'recordingLink', 'studentPayments', 'skills'].some(k => k in action);
        const att = action.attendance && typeof action.attendance === 'object' ? action.attendance : undefined;
        const perf = action.performance && typeof action.performance === 'object' ? action.performance : undefined;
        let taught = typeof action.taught === 'string' ? scrubPortalUrls(scrubPhones(action.taught)).trim().slice(0, 500) : undefined;
        let homework = typeof action.homework === 'string' ? scrubPortalUrls(scrubPhones(action.homework)).trim().slice(0, 500) : undefined;
        // Grounding: invented taught/homework on a bare «سجل تقرير»
        // is stripped; only question words survive.
        if (taught && question && !groundedText(taught, question)) taught = undefined;
        if (homework && question && !groundedText(homework, question)) homework = undefined;
        // Attendance grounding: absent/late only when the question
        // says so for that student; present is the default anyway.
        let attGrounded = att;
        if (att && question) {
          const qt3 = norm(question);
          attGrounded = Object.fromEntries(Object.entries(att).filter(([id, v]: any) => {
            if (v === 'present') return /حضر|حاضر|حضور/.test(qt3);
            const r = (le?.roster || []).find((x: any) => x.id === id);
            const namedHere = r && studentNamedInQuestion({ name: r.name }, question);
            return v === 'absent' ? (/غاب|غايب|غياب/.test(qt3) && namedHere)
              : (/متاخر|تاخر|اتاخر/.test(qt3) && namedHere);
          }));
          if (!Object.keys(attGrounded).length) attGrounded = undefined;
        }
        let perfGrounded = perf;
        if (perf && question && !/مستوي|ممتاز|جيد|بيتطور|دعم|تقييم/.test(norm(question))) perfGrounded = undefined;
        const attOk = !att || Object.entries(att).every(([id, v]: any) => rosterIds.has(id) && ['present', 'absent', 'late'].includes(v));
        const perfOk = !perf || Object.entries(perf).every(([id, v]: any) => rosterIds.has(id) && v && typeof v === 'object'
          && Object.keys(v).every(k => k === 'level') && (!v.level || PERF_AR[v.level]));
        const archivedTarget = le && ((le.groupId && (snapshot.groups || []).some((g: any) => g.id === le.groupId && g.archived))
          || (le.studentId && (snapshot.students || []).some((x: any) => x.id === le.studentId && x.archived)));
        const notStarted = le && (le.date > snapshot.today || (le.date === snapshot.today && snapshot.now && le.time > String(snapshot.now).slice(11, 16)));
        if (!le || le.status === 'cancelled' || notStarted || archivedTarget || !rosterIds.size || forbidden || !attOk || !perfOk
          || !(attGrounded && Object.keys(attGrounded).length || taught || homework || (perfGrounded && Object.keys(perfGrounded).length))) action = null;
        else {
          action = { type: 'save_lesson_report', lessonId: le.id, label: action.label,
            ...(attGrounded && Object.keys(attGrounded).length ? { attendance: attGrounded } : {}),
            ...(taught ? { taught } : {}), ...(homework ? { homework } : {}),
            ...(perfGrounded && Object.keys(perfGrounded).length ? { performance: perfGrounded } : {}) };
          if (validated.some((v: any) => v.type === 'save_lesson_report' && v.lessonId === le.id)) action = null;
        }
      }
      // ---- portal_link: ONLY op + studentId survive; token never rides ----
      if (action && action.type === 'portal_link') {
        const st = (snapshot.students || []).find((x: any) => x.id === action.studentId);
        const ops = ['status', 'copy', 'whatsapp', 'open', 'create', 'regenerate', 'revoke', 'merge_family'];
        const verbOk = portalVerbOk(action.op, question || '');
        const namedOk = st && studentNamedInQuestion(st, question || '');
        const phoneOk = action.op !== 'whatsapp' || st?.hasParentPhone === true;
        if (!st || !ops.includes(action.op) || (st.archived && action.op !== 'revoke') || !verbOk || !namedOk || !phoneOk) action = null;
        else action = { type: 'portal_link', op: action.op, studentId: st.id, label: action.label };
      }
      // ---- set words ----
      if (action && ['add_set_words', 'update_set_word', 'delete_set_word', 'update_set'].includes(action.type)) {
        const set = (snapshot.sets || []).find((x: any) => x.id === action.setId);
        const levelOk = set && ['A1', 'A2'].includes(set.level);
        if (!set) action = null;
        else if (action.type === 'add_set_words') {
          const words = Array.isArray(action.words) ? action.words.slice(0, 20) : [];
          const clean = words.map((w: any) => ({
            german: String(w?.german || '').trim().slice(0, 80),
            ...(w?.arabic ? { arabic: String(w.arabic).trim().slice(0, 80) } : {}),
            ...(w?.article && ['der', 'die', 'das'].includes(String(w.article).toLowerCase()) ? { article: String(w.article).toLowerCase() } : {}),
            ...(w?.sentence ? { sentence: String(w.sentence).trim().slice(0, 200) } : {}),
            ...(w?.emoji ? { emoji: String(w.emoji).trim().slice(0, 8) } : {}),
          })).filter((w: any) => w.german);
          if (!levelOk || !clean.length || clean.length !== words.length
            || (Array.isArray(action.words) && action.words.length > 20)) action = null;
          else action = { type: 'add_set_words', setId: set.id, words: clean, label: action.label };
        } else if (action.type === 'update_set_word' || action.type === 'delete_set_word') {
          const item = (set.items || []).find((it: any) => it.id === action.wordId);
          if (!item || (action.type === 'update_set_word' && !levelOk)) action = null;
          else if (action.type === 'delete_set_word') action = { type: 'delete_set_word', setId: set.id, wordId: item.id, label: action.label };
          else {
            const next: any = { type: 'update_set_word', setId: set.id, wordId: item.id, label: action.label };
            if (action.german !== undefined) next.german = String(action.german).trim().slice(0, 80);
            if (action.arabic !== undefined) next.arabic = String(action.arabic).trim().slice(0, 80);
            if (action.article !== undefined) {
              if (!['der', 'die', 'das'].includes(String(action.article).toLowerCase())) action = null;
              else next.article = String(action.article).toLowerCase();
            }
            if (action && action.sentence !== undefined) next.sentence = String(action.sentence).trim().slice(0, 200);
            if (action && action.emoji !== undefined) next.emoji = String(action.emoji).trim().slice(0, 8);
            if (action && !(next.german || next.arabic !== undefined || next.article || next.sentence !== undefined || next.emoji !== undefined)) action = null;
            else if (action) action = next;
          }
        } else if (action.type === 'update_set') {
          // Grade stripped from Boody update_set: setting a school
          // grade silently resets level to A1 in the executor — a
          // hidden side effect. Rename + lesson only.
          const next: any = { type: 'update_set', setId: set.id, label: action.label };
          if (action.name !== undefined && String(action.name).trim()) next.name = String(action.name).trim().slice(0, 120);
          if (action.lesson !== undefined && String(action.lesson).trim()) next.lesson = String(action.lesson).trim().slice(0, 120);
          if (!(next.name || next.lesson)) action = null; else action = next;
        }
      }
      // ---- fetch_grain_recordings ----
      if (action && action.type === 'fetch_grain_recordings') {
        if (action.lessonId) {
          const le = lessonOf(action.lessonId);
          if (!le || le.status === 'cancelled' || le.offline) action = null;
          else action = { type: 'fetch_grain_recordings', lessonId: le.id, label: action.label };
        } else action = { type: 'fetch_grain_recordings', label: action.label };
      }
      if (action && !(ALL_ACTION_TYPES as readonly string[]).includes(action.type)) action = null;
      if (action && question) {
        const q = norm(question);
        // Explicit clock/weekday guard via the Egyptian parser: target
        // clock is the LAST clock named, target weekday follows ل/إلى.
        // «9 الصبح» can never become 21:00 (screenshot failure).
        const parsedWC = parseWeekdayClock(question);
        if (parsedWC.time && action.time && action.time !== parsedWC.time) action = null;
        if (action && action.type === 'change_group_time' && parsedWC.weekday !== undefined
          && action.weekday !== parsedWC.weekday) action = null;
        // Weekday binding: a named weekday must match the created
        // lesson date / group days exactly.
        if (action && parsedWC.weekday !== undefined && action.type === 'add_lesson'
          && weekdayAr(action.date) !== WD[parsedWC.weekday]) action = null;
        if (action && action.type === 'add_group') {
          const namedDays = new Set<number>();
          for (const tok of norm(question).split(/[^\u0600-\u06FFa-z]+/).filter(Boolean))
            if (tok in WD_TOKEN) namedDays.add(WD_TOKEN[tok]);
          if (namedDays.size && (action.days.length !== namedDays.size || action.days.some((d: number) => !namedDays.has(d)))) action = null;
        }
        // Full-name target guard: «جودي حسام الدين» must never hit the
        // Kinda und Judy group/lesson just because both contain Judy.
        if (action) {
          const named = (snapshot.students || []).filter((x:any) => !x.archived && [x.name, x.nameEn].some((n:any) => {
            const nn = norm(String(n || '')); return nn.split(' ').length >= 2 && q.includes(nn);
          }));
          if (named.length) {
            const okGroups = new Set(named.map((x:any) => x.group).filter(Boolean));
            const le2 = [...(snapshot.upcomingLessons||[]),...(snapshot.recentLessons||[])].find((x:any)=>x.id===action.lessonId);
            const gr2 = (snapshot.groups||[]).find((x:any)=>x.id===action.groupId);
            if (action.studentId && !named.some((x:any)=>x.id===action.studentId)) action = null;
            else if (gr2 && okGroups.size && !okGroups.has(gr2.name) && !named.some((x:any)=>gr2.name?.includes(x.name)||gr2.name?.includes(x.nameEn))) action = null;
            else if (le2 && okGroups.size && !okGroups.has(le2.group)) action = null;
          }
        }
        // Bare UNIQUE first name binds the target too («غير ميعاد جودي»
        // with one Judy must hit Judy's group, not another).
        if (action && !['add_student', 'add_lesson', 'add_group'].includes(action.type)) {
          const qTokB = new Set(nameTokens(question));
          const firstOwners = new Map<string, any[]>();
          (snapshot.students || []).filter((x: any) => !x.archived).forEach((x: any) => {
            const firsts = new Set([nameTokens(String(x.name || ''))[0], nameTokens(String(x.nameEn || ''))[0]].filter(Boolean));
            firsts.forEach((f: string) => { if (f.length > 2) firstOwners.set(f, [...(firstOwners.get(f) || []), x]); });
          });
          const uniqueNamed = [...firstOwners.entries()].filter(([f, owners]) => qTokB.has(f) && owners.length === 1).map(([, o]) => o[0]);
          const uniq = [...new Map(uniqueNamed.map((x: any) => [x.id, x])).values()];
          if (uniq.length === 1) {
            const u = uniq[0];
            const leB = [...(snapshot.upcomingLessons || []), ...(snapshot.recentLessons || [])].find((x: any) => x.id === action.lessonId);
            const grB = (snapshot.groups || []).find((x: any) => x.id === action.groupId);
            const payB = (snapshot.duePayments || []).find((x: any) => x.id === action.paymentId);
            if (action.studentId && action.studentId !== u.id) action = null;
            else if (grB && u.group && grB.name !== u.group) action = null;
            else if (leB && u.group && leB.group !== u.group && leB.studentId !== u.id) action = null;
            else if (payB && payB.studentId && payB.studentId !== u.id) action = null;
          }
        }
        // Scope guard: deleting ONE lesson is not deleting the group.
        if (action && action.type === 'delete_group' && /امسح.*حصه|احذف.*حصه/.test(q) && !/جروب|مجموعه/.test(q)) action = null;
      }
      if (action) {
        const amb = question ? ambiguousNamesIn(question, snapshot) : [];
        // A bare shared first name must not execute against ANY guessed
        // target — student, group, lesson or payment alike.
        const targeted = (!!(action.studentId || action.groupId || action.lessonId || action.paymentId)
          || (action.type === 'restore_item' && action.itemType !== 'set'))
          && !((action.type === 'add_student' && !action.groupId));
        if (amb.length && targeted) continue;
        // Duplicate actions in one reply (a common model slip) would
        // double-add students/finance on one confirmation tap.
        const dupKey = JSON.stringify({ ...action, label: undefined });
        if (validated.some((v: any) => JSON.stringify({ ...v, label: undefined }) === dupKey)) continue;
        // CROSS A: same-name add_student/add_group twice with slightly
        // different fields is still one creation, not two records.
        if (['add_student', 'add_group'].includes(action.type)
          && validated.some((v: any) => v.type === action.type && norm(String(v.name || '')) === norm(String(action.name || '')))) continue;
        const st=snapshot.students?.find((x:any)=>x.id===action.studentId);
        const gr=snapshot.groups?.find((x:any)=>x.id===action.groupId);
        const le=[...(snapshot.upcomingLessons||[]),...(snapshot.recentLessons||[])].find((x:any)=>x.id===action.lessonId);
        const pay=snapshot.duePayments?.find((x:any)=>x.id===action.paymentId);
        const verb:any={delete_student:'حذف الطالب',archive_student:'أرشفة الطالب',delete_group:'حذف المجموعة',archive_group:'أرشفة المجموعة',delete_lesson:'حذف حصة',cancel_lesson:'إلغاء حصة',complete_lesson:'إكمال حصة',exempt_lesson:'إعفاء حصة',record_payment:'تسجيل دفع',change_group_time:'تغيير ميعاد مجموعة',reschedule_lesson:'نقل حصة',add_lesson:'إضافة حصة',add_student:'إضافة طالب',add_group:'إضافة مجموعة',duplicate_group:'تكرار مجموعة',move_student:'نقل الطالب',update_student:'تعديل الطالب',update_group:'تعديل المجموعة',add_todo:'إضافة مهمة',toggle_todo:'تعليم مهمة',delete_todo:'حذف مهمة',remember:'حفظ في الذاكرة',forget:'نسيان من الذاكرة',add_certificate:'إصدار شهادة',add_school_note:'إضافة ملاحظة مدرسة',advance_payment:'تسجيل دفع مقدم',update_payment_plan:'تغيير خطة دفع',delete_set:'حذف مجموعة تعليمية',restore_item:'استرجاع',add_finance_account:'إضافة حساب مالي',set_appearance:'تغيير المظهر',open_lesson:'فتح حصة',refresh_data:'فحص واسترجاع الحصص',sync_now:'مزامنة دلوقتي',backup_now:'عمل نسخة احتياطية',export_backup:'تصدير نسخة احتياطية',mark_notifications_read:'تعليم الإشعارات كمقروءة',navigate:'فتح صفحة',open_student:'فتح ملف الطالب',open_group:'فتح ملف المجموعة',open_modal:'فتح',unarchive_student:'إلغاء أرشفة الطالب',unarchive_group:'إلغاء أرشفة المجموعة',save_lesson_report:'حفظ تقرير حصة',portal_link:'رابط بوابة ولي أمر',add_set_words:'إضافة كلمات لمجموعة تعليمية',update_set_word:'تعديل كلمة في مجموعة تعليمية',delete_set_word:'حذف كلمة من مجموعة تعليمية',update_set:'تعديل مجموعة تعليمية',fetch_grain_recordings:'جلب تسجيلات Grain وربطها'};
        if (action.type === 'add_finance') verb.add_finance = action.kind === 'income' ? 'تسجيل دخل' : 'تسجيل مصروف';
        let label=verb[action.type]||sanitizeAssistantText(String(action.label||'تنفيذ'));
        const setOf=(snapshot.sets||[]).find((x:any)=>x.id===action.setId);
        const who=action.type==='add_student'?action.name:(st?.name||gr?.name||le?.group||pay?.student||setOf?.name||action.name||'');
        if(who && !label.includes(who)) label+=` ${who}`;
        if(action.date)label+=` — ${weekdayAr(action.date)} ${action.date}`;
        if(action.time)label+=` ${action.time}`;
        if(action.type==='change_group_time')label+=` — ${WD[action.weekday]} ${action.time} (هيتغير في الجدول وزوم والتقويم)`;
        if(action.amount)label+=` — ${action.amount} جنيه`;
        // The confirmation card must show WHAT will happen, from data —
        // never only the model's own wording.
        const METHOD_AR:any={cash:'كاش',vodafone_cash:'فودافون كاش',instapay:'إنستاباي',bank_transfer:'تحويل بنكي'};
        if(action.type==='record_payment')label+=` (${METHOD_AR[action.method]||action.method})`;
        if(action.type==='move_student'&&gr)label+=` إلى مجموعة ${gr.name}`;
        if(action.type==='add_student'){if(action.grade)label+=` — ${action.grade}`; if(gr)label+=` — إلى مجموعة ${gr.name}`;}
        if(action.type==='navigate')label+=` ${TAB_LABELS_AR[action.tab]||action.tab}${action.sub?' — '+(SUB_LABELS_AR[action.sub]||action.sub):''}`;
        if(action.type==='open_modal')label+=` ${{add_student:'إضافة طالب',add_group:'إضافة مجموعة',add_lesson:'إضافة حصة',add_quick_lesson:'حصة سريعة',start_lesson:'بدء حصة',backup:'النسخة الاحتياطية',search:'البحث',trash:'سلة المحذوفات',notifications:'الإشعارات',sync:'المزامنة',reorder_nav:'ترتيب الشريط'}[action.modal]||action.modal}`;
        if(['add_todo','remember','forget','add_school_note'].includes(action.type)&&action.text)label+=`: ${action.text}`;
        if(['toggle_todo','delete_todo'].includes(action.type)){const td=(snapshot.todos||[]).find((x:any)=>x.id===action.todoId);if(td)label+=`: ${td.text}`;}
        if(action.type==='add_certificate')label+=` — ${action.title}`;
        if(action.type==='delete_set'){const st2=(snapshot.sets||[]).find((x:any)=>x.id===action.setId);if(st2)label+=` ${st2.name}`;}
        if(action.type==='restore_item'){const tr=(snapshot.trash||[]).find((x:any)=>x.itemType===action.itemType&&x.itemId===action.itemId);if(tr)label+=` ${tr.name}`;}
        if(action.type==='advance_payment')label+=` مقابل ${action.lessons} حصة`;
        if(action.type==='update_payment_plan')label+=` — ${{per_lesson:'بالحصة','4_lessons':'كل 4 حصص','8_lessons':'كل 8 حصص','12_lessons':'كل 12 حصة',custom_bundle:'باقة مخصصة'}[action.plan]||action.plan}${action.bundleSize?` (${action.bundleSize} حصة)`:''}`;
        if(action.type==='set_appearance')label+=` — ${[action.theme,action.language,action.accent].filter(Boolean).join('، ')}`;
        if(action.type==='add_finance'&&action.note)label+=` — ${action.note}`;
        if(action.type==='change_group_time'&&action.moveFromWeekday!==undefined&&action.moveFromWeekday!==action.weekday)label+=` (نقل من ${WD[action.moveFromWeekday]})`;
        if(['delete_student','delete_group'].includes(action.type))label+=' (حذف نهائي من القوائم، الحصص الجاية هتتأثر)';
        if((action.type==='save_lesson_report'||action.type==='complete_lesson')&&le)label=reportActionLabel(le,action);
        if(action.type==='portal_link'&&st){label=`${PORTAL_OP_AR[action.op]||'رابط بوابة'} ${st.name}`;
          if(action.op==='whatsapp')label+=st.hasParentPhone?' على رقم ولي الأمر المسجل':' — ⚠️ مفيش رقم ولي أمر مسجل، مش هيتبعت';
          if(action.op==='regenerate')label+='\n⚠️ الرابط القديم هيقف، ولو كان رابط عائلة هيتفصل الطالب ده عنه وإخواته يفضلوا على رابطهم.';
          if(action.op==='revoke')label+='\n⚠️ الرابط هيقف فورًا، ولو كان رابط عائلة هيتفصل الطالب ده بس وإخواته يفضلوا شغالين.';
          if(action.op==='merge_family')label+='\nالإخوات على نفس رقم ولي الأمر هيبقوا على رابط عائلة واحد.';
          if(action.op==='create')label+='\nلو فيه رابط شغال أصلًا هيتستخدم هو، مش هيتعمل رابط تاني.';}
        if(action.type==='unarchive_student')label+=' — ملحوظة: رابط البوابة القديم مش هيرجع يشتغل، اعمل رابط جديد لو محتاجه.';
        if(action.type==='add_set_words'&&setOf){label+=` (${action.words.length} كلمة: ${action.words.slice(0,5).map((w:any)=>w.german).join('، ')}${action.words.length>5?'…':''})`;
          if(setOf.origin==='builtin')label+=' ⚠️ دي مجموعة أساسية جاهزة — تعديلها بيأثر على المحتوى الأساسي.';}
        if((action.type==='update_set_word'||action.type==='delete_set_word')&&setOf){const it=(setOf.items||[]).find((x:any)=>x.id===action.wordId);
          if(it)label+=`: ${it.article?it.article+' ':''}${it.german}${it.arabic?' = '+it.arabic:''}`;
          if(action.type==='update_set_word'){const to=[action.article,action.german].filter(Boolean).join(' ');if(to)label+=` ← ${to}`;if(action.arabic!==undefined)label+=` (المعنى: ${action.arabic})`;}
          if(setOf.origin==='builtin')label+=' ⚠️ دي مجموعة أساسية جاهزة.';}
        if(action.type==='update_set'&&setOf){const bits=[action.name&&`الاسم: ${setOf.name} ← ${action.name}`,action.lesson&&`الدرس: ${setOf.topic||''} ← ${action.lesson}`].filter(Boolean);
          if(bits.length)label+=` — ${bits.join('، ')}`; if(setOf.origin==='builtin')label+=' ⚠️ دي مجموعة أساسية جاهزة.';}
        if(action.type==='fetch_grain_recordings')label+=le?` لحصة ${le.group} ${le.date}`:' لكل الحصص الناقصة';
        if(action.type==='update_group'&&gr){const bits=[action.price!==undefined&&`السعر: ${gr.price??0} ← ${action.price} جنيه`,action.pricePerSession!==undefined&&`سعر الحصة: ${gr.pricePerSession??0} ← ${action.pricePerSession} جنيه`,action.sessionCount&&`عدد الحصص: ${gr.sessionCount??''} ← ${action.sessionCount}`,action.name&&`الاسم: ${gr.name} ← ${action.name}`].filter(Boolean);
          if(bits.length)label+=` — ${bits.join('، ')}`;}
        if(action.type==='add_group'){const bits=[action.price!==undefined&&`السعر ${action.price} جنيه`,action.sessionCount&&`${action.sessionCount} حصة`,action.days?.length&&`أيام: ${action.days.map((d:number)=>WD[d]).join('، ')}`].filter(Boolean);
          if(bits.length)label+=` — ${bits.join('، ')}`;}
        if(action.type==='update_payment_plan'&&action.price!==undefined)label+=` — السعر ${action.price} جنيه`;
        if(action.type==='add_lesson'&&gr){const fee=gr.pricePerSession||(gr.price&&gr.sessionCount?Math.round(gr.price/gr.sessionCount):0);
          label+=fee?` — المستحق ${fee} جنيه`:' — ⚠️ سعر المجموعة مش متسجل، المستحق هيبقى صفر لحد ما يتظبط';}
        if(action.type==='add_student'&&action.parentPhone)label+=` — رقم ولي الأمر بينتهي بـ ${String(action.parentPhone).replace(/\D/g,'').slice(-2)}`;
        // conflict warning (deterministic)
        const cDate=action.date; const cTime=action.time;
        if(cDate&&cTime&&['add_lesson','reschedule_lesson'].includes(action.type)){
          const clash=(snapshot.upcomingLessons||[]).find((x:any)=>x.date===cDate&&x.id!==action.lessonId&&!['completed','cancelled'].includes(x.status)
            && mins(cTime)<mins(x.time)+(x.duration||60)&&mins(x.time)<mins(cTime)+60);
          if(clash)label+=` ⚠️ فيه تعارض مع حصة ${clash.group} ${clash.time}`;
        }
        if(action.type==='change_group_time'){
          const clash=(snapshot.groups||[]).find((x:any)=>x.id!==action.groupId&&!x.archived
            &&(x.slots||[]).some((sl:any)=>sl.weekday===action.weekday&&sl.time&&Math.abs(mins(sl.time)-mins(action.time))<60));
          if(clash)label+=` ⚠️ الميعاد قريب من مجموعة ${clash.name}`;
        }
        action.label=label; validated.push(action); }
    }
    // Never downgrade a mutation to navigation/open (2026-12-19 bug):
    // navigate/open_modal/open_student/open_group/open_lesson survive a
    // mutation request only with an explicit open verb.
    const OPEN_TYPES=['navigate','open_modal','open_student','open_group','open_lesson'];
    let finalValidated=[...validated];
    // Negation/question gate: a refusal or a question executes nothing.
    if (question && (isNegatedRequest(question) || isQuestionOnlyRequest(question)))
      finalValidated = [];
    if(question && isMutationRequest(question) && !isExplicitOpenRequest(question))
      finalValidated=finalValidated.filter((a:any)=>!OPEN_TYPES.includes(a.type));
    else if(finalValidated.some((a:any)=>!OPEN_TYPES.includes(a.type)))
      finalValidated=finalValidated.filter((a:any)=>!OPEN_TYPES.includes(a.type)||isExplicitOpenRequest(question));
    // Multi-action conflicts on the same target: keep the first, drop
    // the conflicting later step and say so (never half-apply silently).
    let droppedConflict=false;
    const conflictKey=(a:any)=>a.lessonId?`lesson:${a.lessonId}`:a.studentId?`student:${a.studentId}`:a.groupId?`group:${a.groupId}`:(a.setId&&a.wordId)?`word:${a.setId}:${a.wordId}`:a.setId?`set:${a.setId}`:null;
    const DESTRUCTIVE=['cancel_lesson','delete_lesson','complete_lesson','save_lesson_report','reschedule_lesson','exempt_lesson','delete_student','archive_student','delete_group','archive_group','delete_set','delete_set_word'];
    const seenTargets=new Map<string,string>();
    // Same-set multi-step clobber: only ONE set mutation per batch
    // (later steps would run on stale set state); dropped is reported.
    let setMutationSeen=false;
    finalValidated=finalValidated.filter((a:any)=>{
      if (['add_set_words','update_set_word','delete_set_word','update_set','delete_set'].includes(a.type)) {
        if (setMutationSeen) { droppedConflict=true; return false; }
        setMutationSeen=true;
      }
      return true;
    });
    finalValidated=finalValidated.filter((a:any)=>{
      const k=conflictKey(a); if(!k)return true;
      const prev=seenTargets.get(k);
      if(prev&&prev!==a.type&&(DESTRUCTIVE.includes(prev)||DESTRUCTIVE.includes(a.type)
        ||(prev==='portal_link'&&a.type==='portal_link'))){droppedConflict=true;return false;}
      if(!prev)seenTargets.set(k,a.type);
      return true;
    });
    // Navigation lands last so mutations execute first.
    finalValidated.sort((a:any,b:any)=>(OPEN_TYPES.includes(a.type)?1:0)-(OPEN_TYPES.includes(b.type)?1:0));
    validated.length=0; validated.push(...finalValidated);
    const paySeen=new Map<string,number>();
    for(let i=validated.length-1;i>=0;i--){const a:any=validated[i]; if(a.type==='record_payment'){const p=snapshot.duePayments.find((x:any)=>x.id===a.paymentId); const tot=(paySeen.get(a.paymentId)||0)+a.amount; if(p&&tot>(p.remaining??p.due))validated.splice(i,1); else paySeen.set(a.paymentId,tot);}}
    const action = validated[0] || null;
    const draft: AssistantDraft | null = j.draft && ['lesson_plan', 'parent_report', 'parent_message', 'homework_followup'].includes(j.draft.kind)
      && String(j.draft.text || '').trim()
      ? { kind: j.draft.kind, title: sanitizeAssistantText(String(j.draft.title || 'مسودة')).slice(0, 80),
          text: sanitizeAssistantText(String(j.draft.text)).slice(0, 4000) }
      : null;
    const followUps: string[] = Array.isArray(j.followUps)
      ? [...new Set<string>(j.followUps.map((f: any) => sanitizeAssistantText(String(f))).filter((f: string) => f.length > 2))].slice(0, 2)
      : [];
    let reply = correctWeekdays(sanitizeAssistantText(String(j.reply || '')), snapshot)
      || 'معرفتش أجاوب على دي، جرب تسألني بصيغة تانية.';
    if (validated.length) reply = 'تمام، راجع كارت التأكيد:' + (droppedConflict ? ' (شلت خطوة متعارضة مع خطوة قبلها على نفس الهدف.)' : '');
    else if(question && (isNegatedRequest(question) || isQuestionOnlyRequest(question)) && !draft) {
      if (isNegatedRequest(question)) reply = 'تمام، مش هنفذ حاجة.';
      // question: keep the model's answer text as-is
    }
    else if(question && isMutationRequest(question) && !draft) {
      // Preserve a clarifying question from the model instead of
      // overwriting it with the generic failure text.
      const clarifying = /[؟?]/.test(reply) && /مين|اسم|انهي|اي|كام|مجموعه|جروب|تقصد|ولا/.test(norm(reply));
      if (!clarifying) reply='معرفتش أنفذ الطلب ده من الرد اللي وصلني، ومش هفتح صفحة وخلاص. قولي الاسم والمجموعة والبيانات الناقصة وأنا أكمل.';
    }
    else if (!draft) { const parts = reply.split(/(?<=[.؟!])\s+/).filter(Boolean); if (parts.length > 2) reply = parts.slice(0,2).join(' '); if (reply.length > 320) reply = reply.slice(0,317).trim() + '…'; }
    return { reply, action, actions: validated, draft, followUps };
  } catch {
    return { reply: correctWeekdays(sanitizeAssistantText(raw), snapshot), action: null, actions: [], draft: null, followUps: [] };
  }
}

// ------------------------------------------------- local command parser
export interface PendingCommand { kind: string; slots: Record<string, any>; missing: string[] }
export type LocalCommandResult =
  | { kind: 'actions'; actions: AssistantAction[]; reply: string }
  | { kind: 'clarify'; pending: PendingCommand; reply: string }
  | null;
const PAGE_ALIASES: [RegExp,string,string?][] = [
  // Longest/most-specific first: جدول المدرسة before الجدول.
  [/اعدادات المدرسه/,'settings','school'],
  [/طلاب الاشراف/,'hod','students'],
  [/جدول المدرسه|المدرسه|school/,'schoolSchedule'],
  [/بوابه اولياء|اولياء الامور|portal/,'parentPortal'],
  [/مواقيت الصلاه/,'worship','prayer'],[/اعدادات العباده/,'worship','settings'],
  [/التحديث|تحديث البرنامج/,'settings','about'],
  [/الارشيف/,'students','archive'],
  [/الرئيسيه|الهوم|home|dashboard/,'home'],[/الجدول|المواعيد|الحصص|schedule|calendar/,'schedule'],
  [/بوابه/,'parentPortal'],[/ماليه|الفلوس|حسابات|finance|payments/,'payments'],
  [/التقارير|الواجبات|reports/,'reports'],[/الاعدادات|settings/,'settings'],[/العباده|الصلاه|worship/,'worship'],
  [/اوقات فاضيه|free ?time/,'freeTime'],[/شهادات|certificates/,'certificates'],
  [/اشراف|شكاوى|خطط العمل|hod/,'hod'],
  [/مجموعات التعلم|ليرن|lernstudio|الالعاب|الكورس/,'lernstudio'],[/التسجيلات|grain|recordings/,'grainRecordings'],
  [/السجل|history/,'history'],[/الطلاب|students/,'students'],[/المهام|مهامي/,'home'],
];
/** Tab-scoped sub aliases, longest phrase first within each tab. */
const SUB_ALIASES: Record<string, [RegExp,string][]> = {
  payments: [[/دفع الطلاب|مدفوعات الطلاب/,'student-payments'],[/حسابات/,'accounts'],[/استثمارات/,'investments'],[/معاملات/,'transactions'],[/متكرر/,'recurring'],[/اقساط/,'installments'],[/لوحه|ملخص الماليه/,'dashboard']],
  students: [[/ملخص الطلاب/,'summary'],[/المجموعات/,'groups'],[/ارشيف/,'archive'],[/الطلاب/,'students']],
  hod: [[/طلاب الاشراف|طلاب/,'students'],[/خطط العمل/,'action_plans'],[/زيارات الترم/,'term_visit_planner'],[/مسؤولي المراحل|مسئولي المراحل/,'stage_managers'],[/جداول الاشراف|جداول/,'timetables'],[/شكاوى/,'complaints'],[/طاقم|موظفين/,'staff'],[/خطط/,'plans'],[/نظره عامه/,'overview']],
  settings: [[/نسخ احتياطي|backup/,'backup'],[/جهات الاتصال/,'contacts'],[/ملفات محمله|الملفات/,'downloaded_files'],[/ملف شخصي|الملف/,'profile'],[/مزامنه/,'sync'],[/زوم|zoom/,'zoom'],[/grain/,'grain'],[/اشعارات/,'notifications'],[/لغه/,'language'],[/تحديث|حول/,'about'],[/سحابه|كلاود/,'cloud'],[/رسائل/,'messages'],[/مدرسه/,'school'],[/اصلاح/,'repair'],[/الهام/,'inspiration'],[/خطر/,'danger'],[/دفع/,'payment']],
  worship: [[/مواقيت الصلاه|الصلاه/,'prayer'],[/اعدادات العباده|اعدادات/,'settings'],[/حصن المسلم|حصن/,'hisn'],[/سباق/,'race'],[/اذكار|متابعه/,'tracker'],[/قران/,'quran'],[/تسبيح/,'tasbih']],
};
function extractPhone(q:string){ const m=arabicDigits(q).match(/(?:\+?20[\s-]?)?01[0125]\d[\s-]?\d{3}[\s-]?\d{4}/); return m?m[0].replace(/[\s-]/g,''):undefined; }
function extractGrade(q:string){ const m=arabicDigits(q).match(/(?:جريد|grade|صف|الصف)\s*(\d{1,2}|الاول|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر)/i); if(m)return normalizeGrade(m[1]);
  // Bare grade word («عبدالرحمن مدحت تاسع») is a grade, not a name part.
  const bare=norm(q).split(/\s+/).find(w=>GRADE_WORDS.includes(w));
  return bare?normalizeGrade(bare.startsWith('ال')?bare:'ال'+bare):undefined; }
const COMMAND_NAME_WORDS=/ضيف|اضيف|اضف|جروب|مجموعه|عايز|عاوز|تعرف|بتاعه|لجروب|للمجموعه|للجروب|للمجموعة/;
function garbageStudentName(name:string,snapshot:any){
  // Namesakes in a different group are allowed; group-scoped dup
  // checks at the callers decide. A group name is not a student name.
  return !isPlausibleName(name)
    ||(snapshot.groups||[]).some((g:any)=>norm(g.name)===norm(name));
}
function resolveStudentMention(q:string,snapshot:any){
  const t=norm(q);
  const liveStudents=(snapshot.students||[]).filter((x:any)=>!x.archived);
  const full=liveStudents.filter((x:any)=>[x.name,x.nameEn].some((n:any)=>n&&String(n).trim().split(/\s+/).length>=2&&t.includes(norm(String(n)))));
  if(full.length===1)return{student:full[0],candidates:full};
  if(full.length>1)return{student:null,candidates:full};
  const rawToks=nameTokens(q);
  const qTok=new Set(rawToks.flatMap(tok=>{
    const out=[tok];
    for(const pre of ['لل','و','ل','ب']) if(tok.startsWith(pre)&&tok.length>pre.length+2) out.push(NAME_ALIASES[tok.slice(pre.length)]||tok.slice(pre.length));
    return out;
  }));
  const variants=(x:any)=>[nameTokens(String(x.name||'')),nameTokens(String(x.nameEn||''))].filter(v=>v.length);
  const first=liveStudents.filter((x:any)=>variants(x).some(v=>v[0].length>2&&qTok.has(v[0])));
  if(first.length<=1)return{student:first[0]||null,candidates:first};
  // Distinguishing token: «جودي حسام» picks Judy Hossam out of Judys.
  const identified=first.filter((x:any)=>variants(x).some(v=>qTok.has(v[0])&&v.slice(1).some(part=>qTok.has(part)
    &&first.filter((o:any)=>variants(o).some(ov=>ov.slice(1).includes(part))).length===1)));
  if(identified.length===1)return{student:identified[0],candidates:first};
  return{student:null,candidates:first};
}
export function parseLocalCommand(question:string, snapshot:any, pending?:PendingCommand|null): LocalCommandResult {
  const q=String(question||'').trim(); const t=norm(q);
  // Negation gate first, pending included: «أنا مش عايز اضيف طالب»
  // cancels/refuses, never fills a pending slot or navigates.
  if(isNegatedRequest(q)) return {kind:'actions',actions:[],reply:'تمام، مش هنفذ حاجة.'};
  if(isQuestionOnlyRequest(q)) return null; // model answers; actions stripped there
  if(pending){
    // Unrelated command escapes the pending slot-fill entirely.
    const unrelated=isNavigateRequest(q)||/^(الغ|غير|انقل|سجل|هات|جيب|ابعت|انسخ|زامن|احذف|امسح|شيل|ارشف|افتح|وديني)/.test(t)
      ||/رابط|لينك|تسجيلات|تقرير/.test(t)&&!/^(اسمه|اسمها|لا)/.test(t);
    const correction=/^(لا[،,]?\s*)?(اسمه|اسمها|الاسم|لجروب|لمجموعه|للجروب|للمجموعه|في جروب)/.test(t);
    if(unrelated&&!correction) return parseLocalCommand(q,snapshot,null);
    if(/^(مين|ايه|إيه|كام|امتى|فين|ليه)/.test(t)) return null;
    if(/^(الغاء|إلغاء|كنسل|خلاص|مش عايز|سيبك|لا)$/.test(t.trim()))
      return {kind:'actions',actions:[],reply:'تمام، لغيت الطلب اللي كنا بنكمله.'};
    if(pending.kind==='portal_link'){
      const {student,candidates}=resolveStudentMention(q,snapshot);
      if(student){
        if(student.archived&&pending.slots.op!=='revoke')
          return {kind:'actions',actions:[],reply:`${student.name} مؤرشف، فمش هعمل رابط بوابة له.`};
        if(pending.slots.op==='whatsapp'&&!student.hasParentPhone)
          return {kind:'actions',actions:[],reply:`مفيش رقم ولي أمر صالح مسجل لـ ${student.name}، فمش هبعت الرابط واتساب ومش هفتح اختيار مشاركة.`};
        return {kind:'actions',reply:'تمام، راجع كارت التأكيد:',actions:[{type:'portal_link',op:pending.slots.op,studentId:student.id,label:'رابط بوابة'} as any]};
      }
      if(candidates.length>1)
        return {kind:'clarify',pending,reply:`تقصد مين فيهم؟ ${candidates.map((c:any)=>c.name).join(' ولا ')}؟ اكتب الاسم الكامل.`};
      return {kind:'clarify',pending,reply:'رابط ولي أمر مين؟ اكتب اسم الطالب بالكامل.'};
    }
    if(pending.kind==='add_student'){
      const slots={...pending.slots};
      const phone=extractPhone(q); if(phone)slots.parentPhone=phone;
      const grade=extractGrade(q)||(/^\d{1,2}$/.test(arabicDigits(t).trim())?normalizeGrade(arabicDigits(t).trim()):undefined);
      if(grade)slots.grade=grade;
      const gr=resolveGroupRef(q,snapshot,q);
      if(gr&&(pending.missing.includes('group')||correction)){slots.groupId=gr.id;slots.groupName=gr.name;}
      // Name answer may carry the grade: «عبد الرحمن مدحت جريد 9».
      let nameAnswer=q.replace(/^(لا[،,]?\s*)?(اسمه|اسمها|الاسم)\s+/,'')
        .replace(/\s+(?:جريد|grade|صف|الصف)\s*\S+.*$/i,'').trim();
      if(correction&&/^(لا[،,]?\s*)?(اسمه|اسمها|الاسم)/.test(t)&&nameAnswer)slots.name=nameAnswer;
      else if(pending.missing.includes('name')&&!phone&&nameAnswer&&norm(nameAnswer)!==norm(gr?.name||''))slots.name=nameAnswer;
      else if(pending.missing.includes('name')&&grade&&nameAnswer&&norm(nameAnswer)!==norm(q))slots.name=nameAnswer;
      else if(!slots.name&&/^(اسمه|اسمها)\s+/.test(q))slots.name=nameAnswer;
      if(slots.name&&garbageStudentName(slots.name,snapshot))delete slots.name;
      const missing:string[]=[]; if(!slots.name)missing.push('name'); if(!slots.groupId)missing.push('group');
      if(missing.length) return {kind:'clarify',pending:{kind:'add_student',slots,missing},reply:missing[0]==='name'?'اسم الطالب إيه؟ اكتب اسم حقيقي.':`أضيف ${slots.name||'الطالب'} لجروب مين؟ اكتب اسم الجروب بالكامل.`};
      const dupP=(snapshot.students||[]).some((x:any)=>!x.archived&&[x.name,x.nameEn].some((n:any)=>norm(String(n||''))===norm(slots.name))&&x.group===slots.groupName);
      if(dupP) return {kind:'actions',actions:[],reply:`${slots.name} موجود أصلًا في جروب ${slots.groupName}، فمش هضيفه تاني.`};
      return {kind:'actions',reply:'تمام، راجع كارت التأكيد:',actions:[{type:'add_student',name:slots.name,groupId:slots.groupId,grade:slots.grade,parentPhone:slots.parentPhone,label:'إضافة طالب'} as any]};
    }
    return null;
  }
  // ---- Grain fetch (before navigate / sync_now) ----
  if(/(تسجيل|grain)/.test(t)&&/(هات|جيب|اسحب|نزل|حدث|زامن|fetch|sync|جديده|جديدة)/.test(t)){
    const missing=snapshot.recordings?.missingLessons||[];
    const qTok=new Set(nameTokens(q));
    const hit=missing.filter((l:any)=>nameTokens(String(l.group||'')).some((x:string)=>x.length>2&&qTok.has(x)));
    return {kind:'actions',reply:'تمام، راجع كارت التأكيد:',actions:[{type:'fetch_grain_recordings',...(hit.length===1?{lessonId:hit[0].id}:{}),label:'جلب تسجيلات Grain'} as any]};
  }
  // ---- Portal link (before navigate / add-student) ----
  if(/رابط|روابط|لينك|لينكات/.test(t)||(/بوابه/.test(t)&&/ولي|اولياء/.test(t)&&!/افتح|صفحة|صفحه/.test(t))){
    if(/كل الطلاب|كل الروابط|الجميع|كلهم/.test(t))
      return {kind:'actions',reply:'روابط كل الطلاب بتتعمل من صفحة بوابة أولياء الأمور مرة واحدة، مش طالب طالب من هنا. هفتحها لك:',actions:[{type:'navigate',tab:'parentPortal',label:'فتح صفحة'} as any]};
    let op:string|null=null;
    for(const cand of ['merge_family','revoke','regenerate','copy','whatsapp','open','create','status'])
      if(portalVerbOk(cand,q)){op=cand;break;}
    if(op){
      const {student,candidates}=resolveStudentMention(q,snapshot);
      if(student){
        if(student.archived&&op!=='revoke')
          return {kind:'actions',actions:[],reply:`${student.name} مؤرشف، فمش هعمل رابط بوابة له. لو رجعته من الأرشيف اعمل رابط جديد.`};
        if(op==='whatsapp'&&!student.hasParentPhone)
          return {kind:'actions',actions:[],reply:`مفيش رقم ولي أمر صالح مسجل لـ ${student.name}، فمش هبعت الرابط واتساب ومش هفتح اختيار مشاركة.`};
        return {kind:'actions',reply:'تمام، راجع كارت التأكيد:',actions:[{type:'portal_link',op,studentId:student.id,label:'رابط بوابة'} as any]};
      }
      const pend:PendingCommand={kind:'portal_link',slots:{op,originalQuestion:q},missing:['student']};
      if(candidates.length>1)
        return {kind:'clarify',pending:pend,reply:`تقصد مين فيهم؟ ${candidates.map((c:any)=>c.name).join(' ولا ')}؟ اكتب الاسم الكامل.`};
      return {kind:'clarify',pending:pend,reply:'رابط ولي أمر مين؟ اكتب اسم الطالب بالكامل.'};
    }
  }
  // ---- Add student — deterministic, phone never leaves device ----
  const addVerb=/(ضيف|اضف|اضيف|اضافه|دخل|ضم|add|enroll|register)/;
  if(addVerb.test(t)&&/(طالب|طالبه|student|لجروب|لمجموعه|للجروب|للمجموعه|في جروب|في مجموعه)/.test(t)
    &&!/^(مش|لا|متضيفش|متضيف)/.test(t)
    &&!(/^(افتح|روح)\s+(صفحه\s+)?(اضافه|اضيف|add)\s+(طالب|student)\s*$/.test(t))){
    const phone=extractPhone(q); const grade=extractGrade(q);
    const gr=resolveGroupRef('',snapshot,q);
    const work=arabicDigits(q).replace(/(?:\+?20[\s-]?)?01[0125]\d[\s-]?\d{3}[\s-]?\d{4}/g,' ')
      .replace(/للجروب/g,'لجروب').replace(/للمجموعة|للمجموعه/g,'لمجموعه');
    const verbMatch=work.match(/(?:ضيف|أضيف|اضيف|اضف|إضافة|اضافة|دخّل|دخل|ضم|add|enroll|register)/i);
    let tail=verbMatch?work.slice((verbMatch.index||0)+verbMatch[0].length):work;
    let name=tail.replace(/^\s*(?:طالب|طالبة|طالبه|student)?\s*(?:جديد|جديده|new)?\s*(?:اسمه|اسمها)?\s+/i,' ')
      .replace(/(?:^|\s+)(?:لجروب|لمجموعة|لمجموعه|في جروب|في مجموعة|في مجموعه|to group|to)\s+.+$/i,'')
      .replace(/\s+(?:جريد|grade|صف|الصف)\s*\S+.*$/i,'')
      .replace(/\s+رقم ولي الأمر.*$/,'').replace(/\s*\+\d*$/,'')
      .replace(new RegExp(`\\s+(${GRADE_WORDS.join('|')})\\s*$`),'').trim();
    if(/^(جديد|جديده|new|طالب|طالبه|بتاعه|بتاعها)$/i.test(name))name='';
    if(garbageStudentName(name,snapshot)&&name)name=''; // clarify, never create garbage
    const slots:any={name:name||undefined,groupId:gr?.id,groupName:gr?.name,grade,parentPhone:phone};
    const missing:string[]=[]; if(!slots.name)missing.push('name'); if(!slots.groupId)missing.push('group');
    if(missing.length) return {kind:'clarify',pending:{kind:'add_student',slots:{...slots,originalQuestion:q},missing},reply:missing[0]==='name'?(slots.groupName?`أضيف طالب اسمه إيه لجروب ${slots.groupName}؟`:'اسم الطالب إيه؟'):`أضيف ${slots.name} لجروب مين؟`};
    const dup=(snapshot.students||[]).some((x:any)=>!x.archived&&[x.name,x.nameEn].some((n:any)=>norm(String(n||''))===norm(slots.name))&&x.group===gr.name);
    if(dup) return {kind:'actions',actions:[],reply:`${slots.name} موجود أصلًا في جروب ${gr.name}، فمش هضيفه تاني.`};
    return {kind:'actions',reply:'تمام، راجع كارت التأكيد:',actions:[{type:'add_student',name:slots.name,groupId:slots.groupId,grade,parentPhone:phone,label:'إضافة طالب'} as any]};
  }
  // ---- Change group time (Egyptian weekday/clock) ----
  if(/(غير|انقل|حرك|بدل)/.test(t)&&/(ميعاد|موعد|حصه|جروب|مجموعه)/.test(t)&&!/رابط|لينك/.test(t)){
    const gr=resolveGroupRef('',snapshot,q);
    const wc=parseWeekdayClock(q);
    if(gr&&wc.weekday!==undefined&&wc.time&&!ambiguousNamesIn(q,snapshot).length)
      return {kind:'actions',reply:'تمام، راجع كارت التأكيد:',actions:[{type:'change_group_time',groupId:gr.id,weekday:wc.weekday,time:wc.time,...(wc.fromWeekday!==undefined?{moveFromWeekday:wc.fromWeekday}:{}),label:'تغيير ميعاد'} as any]};
  }
  // ---- Cancel / complete next lesson ----
  if(/(الغ|كنسل|cancel)/.test(t)&&/حصه/.test(t)&&!ambiguousNamesIn(q,snapshot).length){
    const gr=resolveGroupRef('',snapshot,q);
    const {student}=resolveStudentMention(q,snapshot);
    const pool=(snapshot.upcomingLessons||[]).filter((l:any)=>!['completed','cancelled'].includes(l.status)
      &&((gr&&l.group===gr.name)||(student&&(l.group===student.group||l.studentId===student.id))));
    const target=/بكره|غدا/.test(t)?pool.find((l:any)=>l.date===snapshot.tomorrow):/النهارده|اليوم/.test(t)?pool.find((l:any)=>l.date===snapshot.today):pool[0];
    if(target) return {kind:'actions',reply:'تمام، راجع كارت التأكيد:',actions:[{type:'cancel_lesson',lessonId:target.id,label:'إلغاء حصة'} as any]};
  }
  if(/(خلص|كمل|انهي|complete)/.test(t)&&/حصه/.test(t)&&!/تقرير/.test(t)&&!ambiguousNamesIn(q,snapshot).length){
    const gr=resolveGroupRef('',snapshot,q);
    const {student}=resolveStudentMention(q,snapshot);
    const nowTime=String(snapshot.now||'').slice(11,16);
    const pool=[...(snapshot.upcomingLessons||[]),...(snapshot.recentLessons||[])]
      .filter((l:any)=>!['completed','cancelled'].includes(l.status)
        &&(l.date<snapshot.today||(l.date===snapshot.today&&l.time<=nowTime))
        &&((gr&&l.group===gr.name)||(student&&(l.group===student.group||l.studentId===student.id))))
      .sort((a:any,b:any)=>(b.date+b.time).localeCompare(a.date+a.time));
    if(pool[0]) return {kind:'actions',reply:'تمام، راجع كارت التأكيد:',actions:[{type:'complete_lesson',lessonId:pool[0].id,label:'إكمال حصة'} as any]};
  }
  // Group price
  const priceM=arabicDigits(t).match(/(?:سعر|price).{0,40}?(-?\d+(?:\.\d+)?)/);
  if(priceM&&!/[؟?]/.test(q)&&/(خلي|خليه|خليها|set|غير|عدل)/.test(t)&&/(جروب|مجموعه|group|باقه)/.test(t)){
    if(Number(priceM[1])<0) return {kind:'actions',actions:[],reply:'السعر بالسالب مش هسجله — قولي السعر الصح.'};
    const gr=resolveGroupRef('',snapshot,q);
    // باقة = bundle price field; سعر الحصة / bare سعر = per-session.
    const field=/باقه/.test(t)&&!/سعر الحصه/.test(t)?'price':'pricePerSession';
    if(gr) return {kind:'actions',reply:'تمام، راجع كارت التأكيد:',actions:[{type:'update_group',groupId:gr.id,[field]:Number(priceM[1]),label:'تعديل المجموعة'} as any]};
    return {kind:'actions',actions:[],reply:'سعر جروب مين؟ قولي اسم الجروب والسعر.'};
  }
  // Open modal / student / group / page
  if(isNavigateRequest(q)){
    // Mutation half present («افتح المالية واحذف…»): never downgrade
    // to an auto-executed navigate — fall through to the model/card.
    if(/(^|\s)(و)?(ضيف|اضيف|احذف|امسح|الغي|الغ|سجل|ابعت|هات|جيب|انقل|ارشف|عدل|خلي|غير|زامن|انسخ|اوقف|جدد)(\s|$)/.test(t)
      && !/^(افتح|روح)\s+(صفحه\s+)?(اضافه|اضيف|add)\s+(طالب|مجموعه|جروب|حصه|student|group|lesson)\s*$/.test(t))
      return null;
    const modalMap:[RegExp,string][]=[[/اضافه طالب|اضيف طالب|add student/,'add_student'],[/اضافه مجموعه|اضافه جروب|add group/,'add_group'],[/اضافه حصه|add lesson/,'add_lesson'],[/حصه سريعه|quick lesson/,'add_quick_lesson'],[/ابدأ حصه|ابدا حصه|start lesson/,'start_lesson'],[/نسخه احتياطيه|backup/,'backup'],[/بحث|search/,'search'],[/سله المحذوفات|المحذوفات|trash/,'trash'],[/اشعارات|notifications/,'notifications'],[/مزامنه|sync/,'sync'],[/ترتيب الشريط|reorder/,'reorder_nav']];
    for(const [re,modal] of modalMap) if(re.test(t)) return {kind:'actions',reply:'تمام، راجع كارت التأكيد:',actions:[{type:'open_modal',modal,label:'فتح'} as any]};
    const gr=resolveGroupRef('',snapshot,q);
    // «افتح جروب جودي حسام الدين» is the GROUP named after the
    // student, not the student profile.
    if(gr&&/(جروب|مجموعه|group)/.test(t)) return {kind:'actions',reply:'تمام، راجع كارت التأكيد:',actions:[{type:'open_group',groupId:gr.id,label:'فتح ملف المجموعة'} as any]};
    const st=(snapshot.students||[]).filter((x:any)=>!x.archived&&[x.name,x.nameEn].some((n:any)=>n&&t.includes(norm(String(n)))));
    if(st.length===1) return {kind:'actions',reply:'تمام، راجع كارت التأكيد:',actions:[{type:'open_student',studentId:st[0].id,label:'فتح ملف الطالب'} as any]};
    if(gr&&/(ملف)/.test(t)&&!PAGE_ALIASES.some(([re])=>re.test(t)&&!/الطلاب/.test(t))) return {kind:'actions',reply:'تمام، راجع كارت التأكيد:',actions:[{type:'open_group',groupId:gr.id,label:'فتح ملف المجموعة'} as any]};
    for(const [re,tab,forcedSub] of PAGE_ALIASES) if(re.test(t)){
      const sub=forcedSub||(SUB_ALIASES[tab]||[]).find(([r])=>r.test(t))?.[1];
      return {kind:'actions',reply:'تمام، راجع كارت التأكيد:',actions:[{type:'navigate',tab,...(sub?{sub}:{}),label:'فتح صفحة'} as any]};
    }
    return null; // unknown phrasing falls through to Gemini, never dead-ends
  }
  if(/^(زامن|مزامنه دلوقتي|sync now)/.test(t)) return {kind:'actions',reply:'تمام، راجع كارت التأكيد:',actions:[{type:'sync_now',label:'مزامنة'} as any]};
  if(/نسخه احتياطيه/.test(t)&&/(اعمل|خد|انشئ|backup)/.test(t)) return {kind:'actions',reply:'تمام، راجع كارت التأكيد:',actions:[{type:'backup_now',label:'نسخة احتياطية'} as any]};
  if(/حدّث البيانات|حدث البيانات|refresh/.test(t)) return {kind:'actions',reply:'تمام، راجع كارت التأكيد:',actions:[{type:'refresh_data',label:'تحديث البيانات'} as any]};
  const todoM=q.match(/^(?:ضيف|اضف|اعمل)\s+(?:مهمة|مهمه|todo)\s+(.+)$/i);
  if(todoM) return {kind:'actions',reply:'تمام، راجع كارت التأكيد:',actions:[{type:'add_todo',text:todoM[1].trim(),label:'إضافة مهمة'} as any]};
  return null;
}

// ------------------------------------------------- stage 6: quota saving
/** Common questions answered locally from verified insights — zero quota. */
export function localInstantAnswer(question: string, s: any): string | null {
  const t = norm(question); const i = s.insights || {};
  // «بكرة» is ALWAYS tomorrow's computed date/weekday (2026-12-19 bug:
  // a stale/model reply said «بكرة الجمعة 2026-12-19» on Saturday 19th;
  // correct answer was الأحد 2026-12-20). Never let the model/cache say it.
  if (/بكره|غدا/.test(t) && !/حضر|تحضير|غير|انقل|اجل|الغ|ضيف|سجل|دفع|فلوس|مستحق|مدفعش|واجب/.test(t)) {
    const list = (s.upcomingLessons || []).filter((l: any) => l.date === s.tomorrow && !['completed', 'cancelled'].includes(l.status));
    const names = list.slice(0, 4).map((l: any) => `${l.group} ${l.time}`).join('، ');
    return `بكرة ${s.tomorrowWeekday} ${s.tomorrow} عندك ${i.tomorrowCount} حصة${names ? `، أولها ${names}` : ''}${list.length > 4 ? '…' : ''}.`;
  }
  if (/النهارده|اليوم/.test(t) && /عندي|ايه|حصص|جدول/.test(t) && !/حضر|تحضير|غير|انقل|اجل|الغ|ضيف|سجل|دفع|فلوس|مستحق|مدفعش|واجب/.test(t))
    return `النهاردة ${s.todayWeekday} ${s.today} عندك ${i.todayCount} حصة${i.todayFirst ? `، أولها ${i.todayFirst}` : ''}${i.todayLast && i.todayLast !== i.todayFirst ? ` وآخرها ${i.todayLast}` : ''}.`;
  if (/الحصه الجايه|اول حصه|امتى الحصه|ميعاد الحصه الجايه/.test(t))
    return i.nextLesson ? `الحصة الجاية: ${i.nextLesson}.` : 'مفيش حصص جاية باينة عندي.';
  if (/مين عليه فلوس|مين لسه مدفعش|مين مدفعش|المستحق كام|اجمالي المستحق/.test(t) && !/بكره|غدا/.test(t)) {
    if (!i.dueCount) return 'مفيش فلوس مستحقة ليك باينة عندي.';
    const debtors = [...(s.duePayments || [])].sort((a: any, b: any) => (b.remaining || 0) - (a.remaining || 0))
      .slice(0, 6).map((x: any) => `${x.student} ${x.remaining} جنيه`).join('، ');
    return `ليك ${i.dueCount} دفعة مستحقة بإجمالي ${i.dueTotal} جنيه${debtors ? ` — اللي عليهم: ${debtors}` : ''}.`;
  }
  return null;
}
/** A cached reply that calls a date «بكرة»/«النهاردة» other than the real
 *  tomorrow/today is stale (written on a previous day) — never serve it. */
export function cachedReplyStale(reply: string, s: any): boolean {
  const t = String(reply || '');
  const dates = [...t.matchAll(/\d{4}-\d{2}-\d{2}/g)].map((m) => m[0]);
  if (/بكرة|بكره/.test(t) && dates.length && !dates.includes(s.tomorrow)) return true;
  if (/النهاردة|النهارده/.test(t) && dates.length && !dates.includes(s.today)) return true;
  const wdAfter = (re: RegExp) => t.match(re)?.[2];
  const tomWd = wdAfter(new RegExp(`(بكرة|بكره)\\s+(${WD.join('|')})`));
  if (tomWd && s.tomorrowWeekday && tomWd !== s.tomorrowWeekday) return true;
  const todayWd = wdAfter(new RegExp(`(النهاردة|النهارده)\\s+(${WD.join('|')})`));
  if (todayWd && s.todayWeekday && todayWd !== s.todayWeekday) return true;
  return false;
}
/** «اكتب تقرير آخر حصة» — deterministic draft from the real last completed
 *  lesson (2026-12-19: the model only described the lesson, no draft).
 *  Nothing is invented: explained/homework lines appear only if recorded. */
export function localReportDraft(question: string, s: any): { reply: string; draft: AssistantDraft } | null {
  const t = norm(question);
  if (!/تقرير/.test(t) || !/اكتب|اعمل|جهز|اكتبلي|عايز/.test(t)) return null;
  if (/تقرير.*(فلوس|دفع|مستحق|حساب)/.test(t)) return null;
  // New content = a SAVE request, not a draft: «سجل تقرير… شرحنا… غاب…»
  // must reach the model/action path, never be swallowed by the draft.
  if (/شرحنا|الواجب|غاب|حضر|سجل|احفظ|غياب|حضور/.test(t)) return null;
  // Today's completed lessons count too; cancelled never does.
  const recent = [...(s.upcomingLessons || []), ...(s.recentLessons || [])]
    .filter((l: any) => l.status !== 'cancelled' && (l.status === 'completed' || l.report) && l.date <= s.today)
    .sort((a: any, b: any) => (b.date + b.time).localeCompare(a.date + a.time));
  if (!recent.length) return null;
  // Named match by distinguishing tokens («جودي حسام» = Judy Hossam's
  // group). A named group/student with no matching lesson is a
  // mismatch -> null/clarify, never a recent[0] fallback.
  const qTok = new Set(nameTokens(question).flatMap(tok => {
    const out = [tok];
    for (const pre of ['لل', 'و', 'ل', 'ب']) if (tok.startsWith(pre) && tok.length > pre.length + 2) out.push(NAME_ALIASES[tok.slice(pre.length)] || tok.slice(pre.length));
    return out;
  }));
  const scored = recent.map((l: any) => {
    const toks = nameTokens(String(l.group || '')).filter((x: string) => x.length > 2);
    return { l, score: toks.filter((x: string) => qTok.has(x)).length, total: toks.length };
  }).filter((x: any) => x.score >= Math.min(2, x.total) && x.score > 0)
    .sort((a: any, b: any) => b.score - a.score);
  let l: any;
  if (scored.length) {
    if (scored.length > 1 && scored[0].score === scored[1].score && scored[0].l.group !== scored[1].l.group) return null;
    l = scored[0].l;
  } else {
    const mentionsName = [...(s.students || []), ...(s.groups || [])].some((x: any) =>
      nameTokens(String(x.name || x.nameEn || '')).some((tok: string) => tok.length > 2 && qTok.has(tok)));
    if (mentionsName) return null;
    l = recent[0];
  }
  const explained = scrubPortalUrls(scrubPhones(Array.isArray(l.explained) ? l.explained.join('، ') : (l.explained || '')));
  const lines = [
    'أهلاً بحضرتك 🌸',
    `تقرير حصة ${l.group} — ${l.weekday || weekdayAr(l.date)} ${l.date} الساعة ${l.time}.`,
    explained ? `اللي اتشرح في الحصة: ${explained}.` : 'الحصة تمت بنجاح.',
    l.homework ? `الواجب: ${scrubPortalUrls(scrubPhones(String(l.homework)))}.` : 'لم يُذكر واجب في الحصة.',
    'شكرًا لمتابعتكم 🌸',
  ];
  return {
    reply: `جهزتلك مسودة تقرير آخر حصة (${l.group} — ${l.weekday || weekdayAr(l.date)} ${l.date}) من البيانات المسجلة، راجعها وانسخها من تحت.`,
    draft: { kind: 'parent_report', title: `تقرير حصة ${l.group}`, text: lines.join('\n') },
  };
}
export function assistantCacheKey(question: string, s: any): string {
  // Fingerprint everything a cached reply could quote — a renamed group,
  // a new todo/homework or a changed due list must not serve yesterday's
  // answer for up to 6 hours. Hashed to keep the stored key short.
  const raw = JSON.stringify([
    s.today, s.counts, s.insights?.dueTotal, s.insights?.dueCount, s.insights?.todayCount,
    s.insights?.tomorrowCount, s.insights?.completedWithoutReport, s.insights?.recordingsMissing,
    s.insights?.monthNet, s.insights?.overdueTodos, s.insights?.homeworkDueSoon,
    (s.students || []).map((x: any) => `${x.name}|${x.group}|${x.archived ? 1 : 0}`),
    (s.groups || []).map((x: any) => `${x.name}|${(x.slots || []).map((sl: any) => `${sl.weekday}${sl.time}`).join(',')}`),
    (s.upcomingLessons || []).slice(0, 15).map((l: any) => `${l.group}${l.date}${l.time}${l.status}`),
    (s.recentLessons || []).slice(0, 5).map((l: any) => `${l.group}${l.date}${l.report ? 1 : 0}`),
    (s.duePayments || []).map((x: any) => `${x.student}${x.remaining}`),
    (s.todos || []).map((x: any) => `${x.text}|${x.dueDate || ''}`),
    (s.homework || []).map((x: any) => `${x.title}|${x.dueDate || ''}|${x.submitted ?? ''}`),
    (s.notifications || []).length,
  ]);
  let h = 5381;
  for (let i = 0; i < raw.length; i++) h = ((h << 5) + h + raw.charCodeAt(i)) >>> 0;
  return `${norm(question).replace(/[؟?!.,،]/g, '').trim()}::${s.today}:${s.insights?.dueTotal ?? ''}:${h.toString(36)}`;
}

// ------------------------------------------- payment messages (existing
// auto-detection wired into Boody — scan/suggest only; recording still
// needs Abdo's confirmation tap, message text is never stored)
/** «مين دفع؟ / اقرأ الرسائل / فحص رسائل الدفع» — handled locally by
 *  scanning the existing detection service, never by the model. */
export function isPaymentMessagesQuestion(q: string): boolean {
  const t = norm(q);
  return /مين اللي دفع|مين اللي سدد|مين اللي حول|مين سدد|مين حول|مين دفع|من دفع|حد دفع|اقرا الرسائل|اقرأ الرسائل|شوف الرسائل|راجع الرسائل|رسائل الدفع|رسايل الدفع|فحص الرسائل|افحص الرسائل|تحويلات جديده|تحويلات جديدة|وصلني تحويل|وصل تحويل|دفعات جديده|مين حول فلوس|حد حول فلوس/.test(t);
}
/** A pasted transfer SMS (web fallback): long text carrying transfer
 *  markers — parsed by the existing detection parser, not the model. */
export function looksLikePastedTransfer(q: string): boolean {
  const t = String(q || '');
  return t.length >= 40 && /\d/.test(t) && !/ميعاد|حصه|حصة|جدول/.test(t)
    && /(instapay|vodafone|فودافون كاش|انستاباي)/i.test(t)
    && /(استلمت|تم اضافه|تم إضافة|رصيدك|EGP|جنيه|تحويل وارد|تم استلام)/i.test(t);
}
export interface DetectedSummaryLine { id: string; text: string; canConfirm: boolean; studentName?: string }
/** Arabic one-line-per-transfer summary of pending detections. Pure. */
export function summarizeDetectedTransfers(detected: any[], students: any[]): DetectedSummaryLine[] {
  const nameOf = (id?: string) => {
    const st = (students || []).find((x: any) => x.id === id);
    return st ? (st.nameAr || st.name) : undefined;
  };
  const channel = (src: string) => src === 'vodafonecash' ? 'فودافون كاش' : src === 'bank' ? 'تحويل بنكي' : 'إنستاباي';
  return (detected || []).filter((d: any) => d && d.status === 'pending').map((d: any) => {
    const studentName = nameOf(d.suggestedStudentId);
    const cycles = (d.matchedCycleIds?.length || (d.matchedCycleId ? 1 : 0));
    const who = studentName
      ? ` — غالبًا دفعة ${studentName}${d.confidence === 'learned' ? ' (مرسل معروف)' : ''}${cycles ? `، بيغطي ${cycles} دورة مستحقة` : '، بس مفيش مستحق عليه دلوقتي'}`
      : ' — مش عارف ده بتاع مين، اختار الطالب من المالية';
    return {
      id: d.id, studentName, canConfirm: !!studentName && cycles > 0 && d.amount > 0,
      text: `${d.amount} جنيه ${channel(d.source)} من ${d.senderName || 'مرسل غير معروف'}${d.transferDateIso ? ` بتاريخ ${String(d.transferDateIso).slice(0, 10)}` : ''}${who}.`,
    };
  });
}
