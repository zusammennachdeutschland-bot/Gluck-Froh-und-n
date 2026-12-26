import { z } from 'zod';
import { getCityById, getNextPrayer, getPrayerTimesForDate, formatPrayerTime24, PRAYER_LABELS_AR, type PrayerName } from '../services/worship/prayerTimes';
import { getWorshipSettings } from '../services/worship/worshipSettings';
import { fetchWeather, readCachedWeather, weatherIsStale, WEATHER_LABELS } from '../services/worship/weather';
import { PARITY_OPS, PARITY_CATALOG_AR, validateParityAction, parityLabel, amountInQuestion, priceInContext, isDangerousBoodyAction } from './boodyParity';
import { toEnglishGroupName, hasArabicText } from './nameUtils';
import { getLessonCycleDisplay } from './lessonUtils';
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
  | { type: 'add_student'; name: string; groupId?: string; grade?: string; notes?: string; parentPhone?: string; school?: string; curriculumType?: string; label: string }
  | { type: 'add_group'; name: string; grade?: string; groupType?: 'online' | 'offline'; days: number[]; time: string; sessionCount?: number; price?: number; label: string }
  | { type: 'update_student'; studentId: string; name?: string; grade?: string; notes?: string; level?: string; certificateName?: string; school?: string; curriculumType?: string; label: string }
  | { type: 'move_student'; studentId: string; groupId: string; label: string }
  | { type: 'archive_student'; studentId: string; label: string }
  | { type: 'delete_student'; studentId: string; label: string }
  | { type: 'update_group'; groupId: string; name?: string; price?: number; pricePerSession?: number; sessionCount?: number; grade?: string; groupType?: 'online'|'offline'; durationMinutes?: number; color?: string; label: string }
  | { type: 'archive_group'; groupId: string; label: string }
  | { type: 'delete_group'; groupId: string; label: string }
  | { type: 'delete_lesson'; lessonId: string; label: string }
  | { type: 'complete_lesson'; lessonId: string; label: string }
  | { type: 'toggle_todo'; todoId: string; label: string }
  | { type: 'delete_todo'; todoId: string; label: string }
  | { type: 'add_finance'; kind: 'income' | 'expense'; amount: number; note?: string; label: string }
  | { type: 'set_appearance'; theme?: string; language?: string; accent?: string; reportLanguage?: string; showAbsentNames?: boolean; label: string }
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
  | { type: 'fetch_grain_recordings'; lessonId?: string; label: string }
  | { type: 'update_todo'; todoId: string; text?: string; dueDate?: string; label: string }
  | { type: 'add_finance_category'; name: string; kind: 'income' | 'expense'; label: string }
  | { type: 'add_finance_recurring'; name: string; kind: 'income' | 'expense'; amount: number; frequency: 'daily' | 'weekly' | 'monthly' | 'yearly'; dueDayOfMonth?: number; categoryId?: string; accountId?: string; label: string }
  | { type: 'delete_finance_recurring'; recurringId: string; label: string }
  | { type: 'add_finance_installment'; name: string; originalAmount: number; installmentAmount: number; totalInstallments: number; firstDueDate: string; downPayment?: number; categoryId?: string; accountId?: string; label: string }
  | { type: 'delete_finance_installment'; installmentId: string; label: string }
  | { type: 'delete_finance_transaction'; transactionId: string; label: string }
  | { type: 'update_finance_account'; accountId: string; name: string; label: string }
  | { type: 'delete_certificate'; certificateId: string; label: string }
  | { type: 'update_school_note'; noteId: string; text: string; label: string }
  | { type: 'delete_school_note'; noteId: string; label: string }
  | { type: 'mark_notification_read'; notificationId: string; label: string }
  | { type: 'clear_notifications' | 'rebuild_notifications' | 'verify_backup'; label: string }
  | { type: 'start_lesson_timer'; lessonId: string; label: string }
  | { type: 'lesson_timer'; op: 'pause' | 'resume' | 'end' | 'cancel'; label: string }
  | { type: 'set_auto_sync'; enabled: boolean; label: string }
  | { type: 'add_task'; text: string; kind: BoodyTaskKind; dueDate?: string; label: string }
  | { type: 'cancel_task' | 'complete_task'; taskId: string; label: string }
  | { type: 'duplicate_set' | 'archive_set'; setId: string; label: string }
  | { type: 'create_homework'; setId: string; groupId?: string; studentIds?: string[]; title?: string; dueDate?: string; label: string }
  | ({ type: 'app_command'; op: string; label: string } & Record<string, any>);
export const ALL_ACTION_TYPES = ['navigate','open_student','open_group','open_modal','unarchive_student','unarchive_group','add_todo','cancel_lesson','add_lesson','record_payment','reschedule_lesson','change_group_time','add_student','add_group','update_student','move_student','archive_student','delete_student','update_group','archive_group','delete_group','delete_lesson','complete_lesson','toggle_todo','delete_todo','add_finance','set_appearance','refresh_data','sync_now','backup_now','export_backup','mark_notifications_read','restore_item','delete_set','duplicate_group','add_certificate','add_school_note','advance_payment','exempt_lesson','update_payment_plan','open_lesson','add_finance_account','remember','forget','save_lesson_report','portal_link','add_set_words','update_set_word','delete_set_word','update_set','fetch_grain_recordings','update_todo','add_finance_category','add_finance_recurring','delete_finance_recurring','add_finance_installment','delete_finance_installment','delete_finance_transaction','update_finance_account','delete_certificate','update_school_note','delete_school_note','mark_notification_read','clear_notifications','rebuild_notifications','verify_backup','start_lesson_timer','lesson_timer','set_auto_sync','add_task','cancel_task','complete_task','duplicate_set','archive_set','create_homework','app_command'] as const;
export type DraftKind = 'lesson_plan' | 'parent_report' | 'parent_message' | 'homework_followup';
export interface AssistantDraft { kind: DraftKind; title: string; text: string }
export interface AssistantReply { reply: string; thinking?: string; action?: AssistantAction | null; actions?: AssistantAction[]; draft?: AssistantDraft | null; followUps?: string[] }
export type MemoryKind = 'preference' | 'decision' | 'followup' | 'correction' | 'fact';
export interface MemoryEntry { text: string; at: number; kind?: MemoryKind }
export interface ActionLogEntry { at: number; label: string; type: string; undo?: { post?: any; kind: 'delete_todo' | 'delete_set' | 'cancel_task' | 'delete_lesson' | 'delete_student' | 'delete_group' | 'restore_lesson' | 'restore_student' | 'restore_group' | 'restore_set' | 'unarchive_student' | 'unarchive_group' | 'restore_group_slots'; id: string; prev?: any } }

const TABS = ['home', 'schedule', 'students', 'parentPortal', 'payments', 'reports', 'settings', 'worship', 'freeTime', 'certificates', 'schoolSchedule', 'hod', 'lernstudio', 'grainRecordings', 'history'];
export const TAB_LABELS_AR: Record<string,string> = {home:'الرئيسية',schedule:'الجدول',students:'الطلاب',parentPortal:'بوابة أولياء الأمور',payments:'المالية',reports:'التقارير',settings:'الإعدادات',worship:'العبادة',freeTime:'الأوقات الفاضية',certificates:'الشهادات',schoolSchedule:'جدول المدرسة',hod:'الإشراف',lernstudio:'مجموعات التعلم',grainRecordings:'التسجيلات',history:'السجل'};
const TAB_ALIASES: Record<string,string> = {finance:'payments',dashboard:'home',portal:'parentPortal',parent_portal:'parentPortal',recordings:'grainRecordings',grain:'grainRecordings',school:'schoolSchedule',free_time:'freeTime',freetime:'freeTime',sessions:'history',assistant:'home'};
export const normalizeTab = (tab:any) => { const raw=String(tab||'').trim(); const hit=TABS.find(t=>t.toLowerCase()===raw.toLowerCase()); return hit || TAB_ALIASES[raw.toLowerCase()] || null; };
/** Shared tab->sub map: prompt, validator, local aliases and the views'
 * usePendingSub valid lists all read THIS, so they can never drift. */
export const TAB_SUBS: Record<string, string[]> = {
  home: ['finished-lessons'],
  payments: ['dashboard', 'accounts', 'investments', 'transactions', 'student-payments', 'recurring', 'installments'],
  students: ['summary', 'students', 'groups', 'archive'],
  hod: ['overview', 'timetables', 'stage_managers', 'plans', 'term_visit_planner', 'action_plans', 'staff', 'students', 'complaints'],
  settings: ['sync', 'zoom', 'repair', 'profile', 'school', 'payment', 'grain', 'cloud', 'messages', 'contacts', 'language', 'notifications', 'downloaded_files', 'backup', 'about', 'danger'],
  worship: ['tracker', 'race', 'prayer', 'hisn', 'quran', 'tasbih', 'settings'],
};
export const SUB_LABELS_AR: Record<string, string> = {
  'finished-lessons': 'الحصص المنتهية',
  dashboard: 'لوحة المالية', accounts: 'الحسابات', investments: 'الاستثمارات', transactions: 'المعاملات',
  'student-payments': 'دفع الطلاب', recurring: 'المتكرر', installments: 'الأقساط',
  summary: 'ملخص الطلاب', students: 'الطلاب', groups: 'المجموعات', archive: 'الأرشيف',
  overview: 'نظرة عامة', timetables: 'جداول الإشراف', stage_managers: 'مسؤولي المراحل', plans: 'الخطط',
  term_visit_planner: 'زيارات الترم', action_plans: 'خطط العمل', staff: 'الطاقم', complaints: 'الشكاوى',
  sync: 'المزامنة', zoom: 'زوم', repair: 'الإصلاح', profile: 'الملف الشخصي', school: 'المدرسة',
  payment: 'الدفع', grain: 'Grain', cloud: 'السحابة', messages: 'الرسائل', contacts: 'جهات الاتصال',
  language: 'اللغة', notifications: 'الإشعارات', downloaded_files: 'الملفات المحملة',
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
export function normalizeGrade(g:any){ const t=String(g||'').trim(); if(!t)return undefined; const m=t.match(/^(?:grade|جريد|صف|الصف|سنة|سنه)?\s*(\d{1,2})$/i); if(m){ const n=Number(m[1]); return n>=1&&n<=12?`Grade ${n}`:undefined; } const ar:any={'الاول':'Grade 1','الثاني':'Grade 2','الثالث':'Grade 3','الرابع':'Grade 4','الخامس':'Grade 5','السادس':'Grade 6','السابع':'Grade 7','الثامن':'Grade 8','التاسع':'Grade 9','العاشر':'Grade 10','الحادي عشر':'Grade 11','الثاني عشر':'Grade 12'}; const n=norm(t); for(const k in ar) if(n===norm(k)||n===norm(k.replace(/^ال/,''))||n===norm('الصف '+k)||n===norm('صف '+k)||n===norm('صف '+k.replace(/^ال/,''))) return ar[k]; return undefined; }
export function resolveGroupRef(ref:any, snapshot:any, question=''){
  const groups=(snapshot.groups||[]).filter((g:any)=>!g.archived);
  const byId=groups.find((g:any)=>g.id===ref); if(byId) return byId;
  const r=norm(String(ref||'')); if(r){ const exact=groups.filter((g:any)=>norm(g.name)===r); if(exact.length===1)return exact[0];
    const toks=new Set(nameTokens(String(ref))); const scored=groups.map((g:any)=>({g,score:nameTokens(g.name).filter((t:string)=>toks.has(t)).length})).filter((x:any)=>x.score>0).sort((a:any,b:any)=>b.score-a.score);
    if(scored.length && (scored.length===1 || scored[0].score>scored[1].score)) return scored[0].g; }
  const q=norm(question); const qToks=new Set(nameTokens(question));
  // A full student name in the question identifies THEIR group first:
  // token scoring alone matched «judy» inside «Kinda and Judy» for
  // «مع جودي محمود» and silently picked the wrong group (2026-12-20).
  const namedStudent=(snapshot.students||[]).filter((st:any)=>!st.archived && [st.name,st.nameEn].some((n:any)=>n && String(n).trim().split(/\s+/).length>=2 && q.includes(norm(String(n)))));
  const gs=[...new Set(namedStudent.map((st:any)=>st.group).filter(Boolean))];
  if(gs.length===1) return groups.find((g:any)=>g.name===gs[0])||null;
  if(gs.length>1) return null;
  const named=groups.filter((g:any)=>q.includes(norm(g.name)));
  if(named.length===1) return named[0];
  const qScored=groups.map((g:any)=>({g,score:nameTokens(g.name).filter((t:string)=>qToks.has(t)).length,total:nameTokens(g.name).length})).filter((x:any)=>x.score>0&&x.score>=Math.min(2,x.total)).sort((a:any,b:any)=>b.score-a.score);
  if(qScored.length&&(qScored.length===1||qScored[0].score>qScored[1].score))return qScored[0].g;
  return null;
}
const MUTATION_VERBS=/نبدا حصه|ابدا حصه|حصه سريعه|ضيف|اضف|اضيف|اضافه|دخل|ضم|انشئ|انشاء|سجل|غير|انقل|حرك|الغ|اجل|احذف|امسح|شيل|زود|حط|ارشف|عدل|زامن|نسخه|ثيم|لغه|كمل|خلص|اعمل|نفذ|شهاده|ملاحظه|اعف|قدم|كرر|استرجع|علم|احفظ|بدل|خلي|تقرير|حضور|غياب|غاب|حضر|شرحنا|الواجب|رابط|لينك|بوابه|واتساب|كلمه|سيت|تسجيلات|هات|جيب|اسحب|ابعت|انسخ|اوقف|جدد|ادمج|مؤقت|تايمر|قسط|اقساط|متكرر|تصنيف|اشعارات|تابع|راقب|فكرني|تحقق|شغل|اقفل|add|create|enroll|register|delete|cancel|change|move/;
const POLITE_VERB=/^(الغي|امسح|احذف|ضيف|سجل|غير|شيل|ابعت|جيب|افتح|تلغي|تضيف|تسجل|تغير|تمسح|تحذف|تشيل|تبعت|تجيب|تفتح|تحفظ|تاجل|تكمل|تبدل|تزود|تعمل|تخلي|تنقل|تعدل|تارشف|تجدد|توقف|تنسخ|تدمج|تدخل|تضم|تنشئ|تحرك|تخلص|تزامن|تكرر|تسترجع|تعفي|تقدم|تعلم|تحضر|تروح)/;
/** Polite command («ممكن تلغي…؟» / «تقدر تضيف…؟» / «عايزك تسجل…»)
 * is a command wearing a question mark, never a question-only ask.
 * «ممكن أعرف مين دفع؟» stays a question (أعرف is not a mutation verb). */
export const isPoliteCommand=(q:string)=>{
  const t=norm(q).trim().replace(/^هل\s+/,'');
  const m=t.match(/^(?:ممكن|تقدر|تقدري|عايزك|عاوزك|لو سمحت|من فضلك|ياريت|يا ريت)\s+(\S+)/);
  return !!m&&POLITE_VERB.test(m[1]);
};
export const isMutationRequest=(q:string)=>{
  if(isPoliteCommand(q))return true;
  const t=norm(q);
  // «منهج ريتال هي Dabei» / «خلي منهجها Dabei» records the curriculum
  // type — a statement, not a question («منهجها إيه؟» stays a question).
  // Checked before the question gate: منهج starts with من.
  if(/(^|\s)(منهج|منهجها|منهجه)\s+\S+\s+(هي|هو|تبقي|بقت)\s+\S+/.test(t)
    ||/^(خلي|غير|عدل|سجل|حط|اكتب|ضيف|بدل|امسح|احذف|شيل)\s+(ال)?(منهج|منهجها|منهجه)(\s|$)/.test(t.trim()))return true;
  // A question is not a command: «مين اللي دفع؟» / «كام المستحق؟» never
  // count as mutation even though they carry دفع/فلوس words.
  if(isQuestionRequest(q)&&!/^(ضيف|اضف|سجل|غير|الغ|احذف|امسح|شيل|ارشف|انقل|احفظ|اعمل|زامن|هات|ابعت|انسخ)/.test(t.trim()))return false;
  // «مدرسة ريتال هي الألسن» / «خلي مدرستها الألسن» records the school —
  // a statement, not a question; «جدول المدرسة» stays navigation.
  if(/(^|\s)(مدرسه|مدرستها|مدرسته)\s+\S+\s+(هي|هو|تبقي|بقت)\s+\S+/.test(t)
    ||/^(خلي|غير|عدل|سجل|حط|اكتب|ضيف|بدل|امسح|احذف|شيل)\s+(ال)?(مدرسه|مدرستها|مدرسته)(\s|$)/.test(t.trim()))return true;
  return MUTATION_VERBS.test(t)||/(^|\s)دفع(ت|ها|ه)?(\s|$)/.test(t);
};
// Egyptian questions often carry NO question mark and the interrogative
// is not first («مظهرتش ليه في الكالندر» / «ميعادها إمتى» / «في جودي
// محمود عارفها» — 2026-12-20 screenshot: all three became navigation).
export const hasInterrogative=(q:string)=>/(^|\s)(ليه|امتي|امتى|فين|ازاي|ازاى|كام|مين|ايه|إيه|هل|عارفها|عارفه|عارفهم|تعرفها|تعرفه|ميعادها|ميعاده|موعدها|موعدة|ظهرت|مظهرتش|مش باينه|مش باينة|مش ظاهره|مش ظاهرة)(\s|$|[؟?،,.])/.test(norm(q))
  // «دفعت ولا لا / خلصت ولا لسه / اتسلم ولا لا» and hypothetical
  // «لو لغيت حصة جودي» are questions, never execution cards.
  ||/ولا (لا|لسه|لسا)(\s|$|[؟?])/.test(norm(q))||/^لو\s/.test(norm(q).trim());
export const isQuestionRequest=(q:string)=>/[؟?]\s*$/.test(String(q||'').trim())||/^(مين|من|ايه|إيه|كام|امتى|فين|ليه|ازاي|هل|عندي ايه|عندك|ها\s|طب\s)/.test(norm(q).trim())||hasInterrogative(q);
export const isExplicitOpenRequest=(q:string)=>/(^|\s)(افتح|افتحلي|روح|وديني|خدني|وريني)(\s|$)|\b(open|go to|show)\b/.test(norm(q));
/** Negation gate (cross-review): «مش عايز أغير…» / «بلاش» / «اوعى» /
 * «متجددش» is a refusal, never a command — every local branch and the
 * model-action validator share this. */
export const isNegatedRequest=(q:string)=>{
  const t=norm(q).trim();
  // Subordinate «مش عايز» clause + a later imperative main clause is
  // a command, not a refusal: «مش عايز أتأخر، الغي حصة جودي» /
  // «الطالب مش عايز يحضر، سجل غيابه» / «مش عايزك تنسى تبعت الرابط».
  // Direct negation of a mutation verb («مش عايز ألغي…» /
  // «مش عايزك تجيب…») stays a refusal even with a later clause.
  const clauses=t.split(/[،,.؛;]+|\s+(?:بس|لكن|انما)\s+/).map(s=>s.trim()).filter(Boolean);
  const laterImperative=clauses.slice(1).some(c=>IMPERATIVE_START.test(c.replace(/^و/,''))||/^(عايزين|عايز|عاوز)\s+(نبدا|ابدا|نعمل|اعمل|نضيف|اضيف|نسجل|سجل)/.test(c));
  // Negation scope is the FIRST clause only: «مش عايز أفتح صفحتها
  // بس ابدأ حصة ليها» / «لا عايزين نبدأ…» rejects the offer and
  // commands the alternative — never a full refusal (2026-12-20).
  if(clauses.length>1&&laterImperative)return false; // «مش عايز ألغيها، أجلها لبكرة»
  if(/^لا[،,]?\s+(عايزين|عايز|عاوز|عاوزين)\s+(نبدا|ابدا|نعمل|اعمل|نضيف|اضيف|نسجل|سجل|نلغي|الغي)/.test(t))return false;
  const mv=t.match(/مش (?:عايز|عاوز)(ك)?\s+(\S+)/);
  if(mv&&laterImperative){
    const direct=/^(اغير|الغي|اضيف|اضف|امسح|اخلي|اوقف|اجيب|ابعت|اسجل|انقل|اعدل|اشيل|احذف|ارشف|اجدد|اعمل|احفظ|اجل|اكمل|ابدل|ازود|افتح|اروح|تغيير|الغاء|اضافه|حذف|مسح)/.test(mv[2])
      ||POLITE_VERB.test(mv[2]);
    if(!direct)return false;
  }
  if(/مش عايزك?\s+(تنسي|تتاخر|يتاخر|تغيب|يغيب|يحصل|يتلخبط|تتلخبط)/.test(t)
    &&MUTATION_VERBS.test(t.replace(/مش عايزك?\s+\S+/,'')))return false;
  return /(^|\s)(مش عايز|مش عاوز|مش عايزك|مش عاوزك|بلاش|اوعي|اوعاك|اوعيك|اياك|متعملش|متنفذش)(\s|$|[،,.؟?])/.test(t)
    || /(^|\s)مش ه(ضيف|لغي|غير|مسح|حذف|بعت|عمل|نفذ|سجل|نقل|عدل|ارشف|جدد|وقف|شيل|حرك|بدل|كمل|خلص)(\s|$)/.test(t)
    || /(^|\s)لا\s+(تلغي|تغير|تضيف|تمسح|تحذف|تشيل|تبعت|تجيب|تفتح|تروح|تسجل|تنقل|تعدل|تارشف|تجدد|توقف|تخلي|تعمل|تحفظ|تاجل|تكمل|تبدل|تزود|تحرك|تدخل|تضم|تنشئ|تزامن|تنسخ|تدمج|تكرر|تسترجع|تعفي|تقدم|تعلم|تحضر|تخلص)(\s|$)/.test(t)
    || /(^|\s)مت[\u0600-\u06FF]{2,}ش(\s|$|[،,.؟?])/.test(t)
    || /(^|\s)ما\s+[\u0600-\u06FF]{2,}ش(\s|$)/.test(t);
};
const IMPERATIVE_START=/^(ابدا|نبدا|ضيف|اضف|اضيف|سجل|غير|الغ|الغي|احذف|امسح|شيل|ارشف|انقل|احفظ|اعمل|زامن|هات|جيب|ابعت|انسخ|افتح|روح|وديني|خدني|وريني|اوقف|وقف|جدد|ادمج|خلي|عدل|اكتب|حضر|اسحب|نزل|حدث|كرر|استرجع|اعف|قدم|زود|حط|دخل|ضم|انشئ|كمل|خلص|اجل|حرك|بدل)/;
/** A question («هل ألغي حصة؟») asks, it does not command: mutating
 * actions are stripped unless the request itself starts imperative. */
export const isQuestionOnlyRequest=(q:string)=>{
  if(isPoliteCommand(q))return false;
  const t=norm(q).trim().replace(/^ها\s+/,'').replace(/^طب\s+/,'');
  if(IMPERATIVE_START.test(t))return false;
  if(/^هل(\s|$)/.test(t))return true;
  // «عايز أبدأ حصة…» is a command, not a question, even though a
  // later clause may carry an interrogative word.
  if(/^(لا\s+)?(عايز|عايزين|عاوز|عاوزين)\s+(ابدا|نبدا|اضيف|نضيف|اضف|سجل|نسجل|اعمل|نعمل|الغي|نلغي|اغير|انقل|امسح|احذف|ابعت|اجيب|افتح)/.test(t))return false;
  return /[؟?]\s*$/.test(String(q||'').trim())||hasInterrogative(q);
};
export const isNavigateRequest=(q:string)=>{
  const t=norm(q);
  if(isExplicitOpenRequest(q))return true;
  // A question is answered from data, never by opening a page
  // («مظهرتش ليه في الكالندر» is not «افتح الكالندر»).
  if(isQuestionOnlyRequest(q))return false;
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
// Mount-crash hardening (2026-12-20): a null/primitive entry in any
// synced collection must never throw while Boody mounts — the
// snapshot runs on first render, so one bad record killed the app.
const recs = (v: any): any[] => (Array.isArray(v) ? v.filter((x: any) => x && typeof x === 'object') : []);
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
/** Zod gate for every model/local action BEFORE the semantic validator
 * below: wrong types, unknown action types, out-of-range numbers and
 * malformed dates/times are dropped action-by-action (a bad sibling
 * never kills a good one), and unknown fields are stripped so nothing
 * extra (tokens, phone numbers, invented slots) can ride into execution.
 * Semantic checks (real records, grounding, ambiguity) still run after. */
const zId = z.string().trim().min(1).max(200);
const zText = z.string().max(2000);
const zName = z.string().trim().min(1).max(500);
const zLabel = z.string().max(500).optional().default('');
const zGrade = z.union([z.string().max(40), z.number()]).transform(v => String(v));
const zDate = z.string().refine(validDateStr);
const zTime = z.string().refine(validTimeStr);
const zWeekday = z.number().int().min(0).max(6);
const zMoney = z.number().finite().positive().max(10000000);
const zPrice = z.number().finite().min(0).max(10000000);
const zSessionCount = z.union([z.literal(1), z.literal(4), z.literal(8), z.literal(12)]);
const zGroupRef = { groupId: zId.optional(), group: z.string().max(200).optional(), groupName: z.string().max(200).optional() };
const zWord = z.object({ german: zName, arabic: z.string().max(200).optional(), article: z.string().max(10).optional(), sentence: z.string().max(500).optional(), emoji: z.string().max(16).optional() });
export const boodyActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('navigate'), tab: zName, sub: z.string().max(60).optional(), label: zLabel }),
  z.object({ type: z.literal('open_student'), studentId: zId, label: zLabel }),
  z.object({ type: z.literal('open_group'), ...zGroupRef, label: zLabel }),
  z.object({ type: z.literal('open_modal'), modal: zName, label: zLabel }),
  z.object({ type: z.literal('unarchive_student'), studentId: zId, label: zLabel }),
  z.object({ type: z.literal('unarchive_group'), ...zGroupRef, label: zLabel }),
  z.object({ type: z.literal('add_todo'), text: zName, dueDate: z.string().max(10).optional(), label: zLabel }),
  z.object({ type: z.literal('cancel_lesson'), lessonId: zId, label: zLabel }),
  z.object({ type: z.literal('add_lesson'), ...zGroupRef, date: zDate, time: zTime, label: zLabel }),
  z.object({ type: z.literal('record_payment'), paymentId: zId, amount: zMoney, method: z.enum(['cash', 'vodafone_cash', 'instapay', 'bank_transfer']).optional(), label: zLabel }),
  z.object({ type: z.literal('reschedule_lesson'), lessonId: zId, date: zDate, time: zTime, label: zLabel }),
  z.object({ type: z.literal('change_group_time'), ...zGroupRef, weekday: zWeekday, time: zTime, moveFromWeekday: zWeekday.optional(), label: zLabel }),
  z.object({ type: z.literal('add_student'), name: zName, ...zGroupRef, grade: zGrade.optional(), notes: zText.optional(), parentPhone: z.string().max(30).optional(), school: z.string().trim().max(120).optional(), curriculumType: z.string().trim().max(120).optional(), label: zLabel }),
  z.object({ type: z.literal('add_group'), name: zName, grade: zGrade.optional(), groupType: z.enum(['online', 'offline']).optional(), days: z.array(zWeekday).min(1).max(7), time: zTime, sessionCount: zSessionCount.optional(), price: zPrice.optional(), label: zLabel }),
  z.object({ type: z.literal('update_student'), studentId: zId, name: z.string().max(200).optional(), grade: zGrade.optional(), notes: zText.optional(), level: z.string().max(10).optional(), certificateName: z.string().max(200).optional(), school: z.string().trim().max(120).optional(), curriculumType: z.string().trim().max(120).optional(), label: zLabel }),
  z.object({ type: z.literal('move_student'), studentId: zId, ...zGroupRef, label: zLabel }),
  z.object({ type: z.literal('archive_student'), studentId: zId, label: zLabel }),
  z.object({ type: z.literal('delete_student'), studentId: zId, label: zLabel }),
  z.object({ type: z.literal('update_group'), ...zGroupRef, name: z.string().max(200).optional(), price: zPrice.optional(), pricePerSession: zPrice.optional(), sessionCount: zSessionCount.optional(), grade: zGrade.optional(), groupType: z.enum(['online','offline']).optional(), durationMinutes: z.number().int().min(15).max(240).optional(), color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(), label: zLabel }),
  z.object({ type: z.literal('archive_group'), ...zGroupRef, label: zLabel }),
  z.object({ type: z.literal('delete_group'), ...zGroupRef, label: zLabel }),
  z.object({ type: z.literal('delete_lesson'), lessonId: zId, label: zLabel }),
  z.object({ type: z.literal('complete_lesson'), lessonId: zId, label: zLabel }),
  z.object({ type: z.literal('toggle_todo'), todoId: zId, label: zLabel }),
  z.object({ type: z.literal('delete_todo'), todoId: zId, label: zLabel }),
  z.object({ type: z.literal('add_finance'), kind: z.enum(['income', 'expense']), amount: zMoney, note: zText.optional(), label: zLabel }),
  z.object({ type: z.literal('set_appearance'), theme: z.enum(['light', 'dark', 'amoled', 'tinted']).optional(), language: z.enum(['ar', 'en', 'de']).optional(), accent: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(), reportLanguage: z.enum(['ar', 'en', 'de']).optional(), showAbsentNames: z.boolean().optional(), label: zLabel }),
  z.object({ type: z.enum(['refresh_data', 'sync_now', 'backup_now', 'export_backup', 'mark_notifications_read']), label: zLabel }),
  z.object({ type: z.literal('restore_item'), itemType: zName, itemId: zId, label: zLabel }),
  z.object({ type: z.literal('delete_set'), setId: zId, label: zLabel }),
  z.object({ type: z.literal('duplicate_group'), ...zGroupRef, label: zLabel }),
  z.object({ type: z.literal('add_certificate'), studentId: zId, title: zName, label: zLabel }),
  z.object({ type: z.literal('add_school_note'), text: zName, label: zLabel }),
  z.object({ type: z.literal('advance_payment'), studentId: zId, amount: zMoney, lessons: z.number().int().min(1).max(52), label: zLabel }),
  z.object({ type: z.literal('exempt_lesson'), lessonId: zId, label: zLabel }),
  z.object({ type: z.literal('update_payment_plan'), studentId: zId, plan: z.enum(['per_lesson', '4_lessons', '8_lessons', '12_lessons', 'custom_bundle']), bundleSize: z.number().int().min(1).max(52).optional(), price: zPrice.optional(), label: zLabel }),
  z.object({ type: z.literal('open_lesson'), lessonId: zId, label: zLabel }),
  z.object({ type: z.literal('add_finance_account'), name: zName, label: zLabel }),
  z.object({ type: z.literal('remember'), text: zName, label: zLabel }),
  z.object({ type: z.literal('forget'), text: zName, label: zLabel }),
  // Strict: a report action carrying payment/grade fields is refused
  // whole, never silently cleaned into an executable report.
  z.strictObject({ type: z.literal('save_lesson_report'), lessonId: zId, attendance: z.record(z.string(), z.enum(['present', 'absent', 'late'])).optional(), taught: zText.optional(), homework: zText.optional(), performance: z.record(z.string(), z.strictObject({ level: z.string().max(40).optional() })).optional(), label: zLabel }),
  z.object({ type: z.literal('portal_link'), op: z.enum(['status', 'copy', 'whatsapp', 'open', 'create', 'regenerate', 'revoke', 'merge_family']), studentId: zId, label: zLabel }),
  z.object({ type: z.literal('add_set_words'), setId: zId, words: z.array(zWord).min(1).max(20), label: zLabel }),
  z.object({ type: z.literal('update_set_word'), setId: zId, wordId: zId, german: z.string().max(200).optional(), arabic: z.string().max(200).optional(), article: z.string().max(10).optional(), sentence: z.string().max(500).optional(), emoji: z.string().max(16).optional(), label: zLabel }),
  z.object({ type: z.literal('delete_set_word'), setId: zId, wordId: zId, label: zLabel }),
  // grade rides along only to be stripped by the semantic validator
  // (renaming a set must never reset its level as a side effect).
  z.object({ type: z.literal('update_set'), setId: zId, name: z.string().max(200).optional(), grade: z.string().max(40).optional(), lesson: z.string().max(200).optional(), label: zLabel }),
  z.object({ type: z.literal('fetch_grain_recordings'), lessonId: zId.optional(), label: zLabel }),
  z.object({ type: z.literal('update_todo'), todoId: zId, text: z.string().max(500).optional(), dueDate: zDate.optional(), label: zLabel }),
  z.object({ type: z.literal('add_finance_category'), name: zName, kind: z.enum(['income', 'expense']), label: zLabel }),
  z.object({ type: z.literal('add_finance_recurring'), name: zName, kind: z.enum(['income', 'expense']), amount: zMoney, frequency: z.enum(['daily', 'weekly', 'monthly', 'yearly']), dueDayOfMonth: z.number().int().min(1).max(31).optional(), categoryId: zId.optional(), accountId: zId.optional(), label: zLabel }),
  z.object({ type: z.literal('delete_finance_recurring'), recurringId: zId, label: zLabel }),
  z.object({ type: z.literal('add_finance_installment'), name: zName, originalAmount: zMoney, installmentAmount: zMoney, totalInstallments: z.number().int().min(1).max(120), firstDueDate: zDate, downPayment: zPrice.optional(), categoryId: zId.optional(), accountId: zId.optional(), label: zLabel }),
  z.object({ type: z.literal('delete_finance_installment'), installmentId: zId, label: zLabel }),
  z.object({ type: z.literal('delete_finance_transaction'), transactionId: zId, label: zLabel }),
  z.object({ type: z.literal('update_finance_account'), accountId: zId, name: zName, label: zLabel }),
  z.object({ type: z.literal('delete_certificate'), certificateId: zId, label: zLabel }),
  z.object({ type: z.literal('update_school_note'), noteId: zId, text: zName, label: zLabel }),
  z.object({ type: z.literal('delete_school_note'), noteId: zId, label: zLabel }),
  z.object({ type: z.literal('mark_notification_read'), notificationId: zId, label: zLabel }),
  z.object({ type: z.enum(['clear_notifications', 'rebuild_notifications', 'verify_backup']), label: zLabel }),
  z.object({ type: z.literal('start_lesson_timer'), lessonId: zId, label: zLabel }),
  z.object({ type: z.literal('lesson_timer'), op: z.enum(['pause', 'resume', 'end', 'cancel']), label: zLabel }),
  z.object({ type: z.literal('set_auto_sync'), enabled: z.boolean(), label: zLabel }),
  z.object({ type: z.literal('add_task'), text: zName, kind: z.enum(['follow', 'remind', 'watch', 'think']), dueDate: zDate.optional(), label: zLabel }),
  z.object({ type: z.enum(['cancel_task', 'complete_task']), taskId: zId, label: zLabel }),
  z.object({ type: z.enum(['duplicate_set', 'archive_set']), setId: zId, label: zLabel }),
  z.object({ type: z.literal('create_homework'), setId: zId, ...zGroupRef, studentIds: z.array(zId).max(200).optional(), title: z.string().max(300).optional(), dueDate: zDate.optional(), label: zLabel }),
  z.object({ type: z.literal('app_command'), op: z.enum(PARITY_OPS), label: zLabel,
    groupId: zId.optional(), studentId: zId.optional(), studentIds: z.array(zId).max(60).optional(),
    exceptStudentIds: z.array(zId).max(60).optional(), setId: zId.optional(), assignmentId: zId.optional(),
    recordId: zId.optional(), lessonId: zId.optional(), transactionId: zId.optional(), accountId: zId.optional(),
    categoryId: zId.optional(), recurringId: zId.optional(), installmentId: zId.optional(), certificateId: zId.optional(),
    notificationId: z.union([zId, z.number().int()]).optional(), complaintId: zId.optional(), planId: zId.optional(),
    visitId: zId.optional(), hodStudentId: zId.optional(), itemId: zId.optional(), itemType: z.string().max(20).optional(),
    name: z.string().max(200).optional(), title: z.string().max(200).optional(), text: z.string().max(2000).optional(),
    reason: z.string().max(1000).optional(), actionTaken: z.string().max(1000).optional(), notes: z.string().max(1000).optional(),
    gradeClass: z.string().max(80).optional(), className: z.string().max(80).optional(), teacherName: z.string().max(200).optional(),
    topic: z.string().max(300).optional(), weakness: z.string().max(1000).optional(), steps: z.string().max(1000).optional(),
    progress: z.string().max(100).optional(), status: z.string().max(40).optional(), direction: z.string().max(40).optional(),
    gender: z.string().max(20).optional(), grade: zGrade.optional(), lesson: z.string().max(200).optional(),
    setType: z.string().max(20).optional(), kind: z.string().max(20).optional(), level: z.string().max(10).optional(),
    words: z.array(zWord).max(40).optional(), date: zDate.optional(), dueDate: zDate.optional(), newDueDate: zDate.optional(),
    time: zTime.optional(), amount: zMoney.optional(), sessionNumber: z.number().int().min(1).max(52).optional(),
    durationMinutes: z.number().int().min(15).max(240).optional(), lessonType: z.enum(['online','offline']).optional(),
    weeks: z.number().int().min(1).max(52).optional(), minutes: z.number().int().min(0).max(1440).optional(),
    cycleOp: z.enum(['paid','not_yet','exempt']).optional(), all: z.boolean().optional(),
    language: z.enum(['ar','de','en']).optional(), frequency: z.string().max(40).optional(),
    active: z.boolean().optional(),
    nameAr: z.string().max(200).optional(), nameEn: z.string().max(200).optional(), location: z.string().max(200).optional(),
    currency: z.string().max(10).optional(), weeklyIncomeGoal: zMoney.optional(), monthlyIncomeGoal: zMoney.optional(),
    enabled: z.boolean().optional(), reminderMinutes: z.number().int().min(0).max(240).optional(),
    dailySummaryTime: zTime.optional(), alarmEnabled: z.boolean().optional(),
    daily: z.boolean().optional(), weekly: z.boolean().optional(), monthly: z.boolean().optional(),
    retention: z.number().int().min(1).max(60).optional(), order: z.array(z.string().max(40)).max(15).optional(),
    count: z.number().int().min(1).max(1000).optional(),
    adhanEnabled: z.boolean().optional(), beforePrayerEnabled: z.boolean().optional(), azkarEnabled: z.boolean().optional(),
    sahoorEnabled: z.boolean().optional(), fullAdhanEnabled: z.boolean().optional(), weatherAnimationEnabled: z.boolean().optional(),
    beforePrayerMinutes: z.number().int().optional(), azkarIntervalMinutes: z.number().int().optional(),
    sahoorMinutesBeforeFajr: z.number().int().optional(), asrMethod: z.enum(['shafi','hanafi']).optional(),
    item: z.string().max(30).optional(), state: z.string().max(10).optional(),
    tasbihOp: z.string().max(20).optional(), phraseId: z.string().max(60).optional(),
    target: z.number().int().min(0).max(1000).optional(),
    schoolName: z.string().max(200).optional(), departmentName: z.string().max(200).optional(),
    academicYear: z.string().max(60).optional(), currentTerm: z.string().max(60).optional(), hodName: z.string().max(200).optional(),
    templateKey: z.string().max(30).optional(), field: z.string().max(30).optional(), value: z.string().max(300).optional(),
    provider: z.string().max(30).optional(), timezone: z.string().max(80).optional(), includeOffline: z.boolean().optional(),
    syncOp: z.string().max(30).optional(), updateOp: z.string().max(30).optional(), peerId: zId.optional(),
    category: z.string().max(40).optional(), categoryEnabled: z.boolean().optional(), alarmTone: z.string().max(30).optional(),
    cityId: z.string().max(80).optional(), azkarStartHour: z.number().int().min(0).max(23).optional(), azkarEndHour: z.number().int().min(0).max(23).optional(),
    parentPhone: z.string().max(30).optional(), certificateName: z.string().max(200).optional(),
    groupType: z.enum(['online','offline']).optional(), color: z.string().max(20).optional(),
    dictation: z.number().min(0).max(100).optional(), exam: z.number().min(0).max(100).optional(),
    homeworkGrade: z.number().min(0).max(100).optional(), homeworkDone: z.boolean().optional(),
    preset: z.string().max(80).optional() }),
]);
const boodyDraftSchema = z.object({ kind: z.enum(['lesson_plan', 'parent_report', 'parent_message', 'homework_followup']), title: z.string().max(500).optional(), text: z.string().trim().min(1).max(20000) });
const boodyFollowUpsSchema = z.array(z.string().max(500)).max(10);
export const arabicDigits=(t:string)=>String(t||'').replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g,d=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
export const scrubPhones = (t: string) => String(t||'').replace(/(?:\+?20[\s-]?)?01[0125]\d[\s-]?\d{3}[\s-]?\d{4}\b/g,'[رقم محجوب]').replace(/\+\d[\d\s-]{8,}\d/g,'[رقم محجوب]');
/** Portal links carry the token — scrub them anywhere text can ride
 * into a prompt, a report field or chat history. */
export const scrubPortalUrls = (t: string) => String(t || '')
  .replace(/https?:\/\/\S*(?:#\/parent\/|\/parent\/)\S*/gi, '[رابط بوابة محجوب]')
  .replace(/#\/parent\/[A-Za-z0-9_-]+/g, '[رابط بوابة محجوب]')
  .replace(/\/parent\/[A-Za-z0-9_-]{4,}/g, '[رابط بوابة محجوب]')
  // Non-portal token carriers too: ?token= / ?guest= / access_token=
  // in any URL or bare text never rides into a prompt or chat.
  // sk/sid are the per-student homework secret link (?sid=&sk=):
  // sk is a credential, sid names the student it belongs to.
  .replace(/([?&](?:token|access_token|auth_token|auth|api_key|apikey|key|secret|password|guest|sk|sid)=)[^&\s#]+/gi, '$1[محجوب]')
  .replace(/\b(?:token|access_token|auth_token|secret|sk|sid)\s*[:=]\s*(?!\[محجوب\])\S+/gi, '[محجوب]')
  // Bare portal token (12 chars, token alphabet) pasted without the
  // URL: mixed-case (or digit+case) so ordinary English words survive.
  .replace(/\b(?=[A-Za-z0-9]*[A-Z])(?=[A-Za-z0-9]*[a-z])[A-HJ-NP-Za-kmnp-z2-9]{12}\b/g, '[رابط بوابة محجوب]');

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
  // Clock: LAST clock-shaped mention by POSITION (numeric or word
  // numeral alike — «تسعة الصبح لا 10 بالليل» is 21:00, never 09:00).
  let time: string | undefined; let timeAt = -1;
  const applyDaypart = (h: number, daypart?: string) => {
    if (daypart === 'الضهر' || daypart === 'الظهر') { if (h < 12) h += 12; }
    else if (daypart && /بالليل|بليل|ليلا|في الليل/.test(daypart)) {
      // واحدة/اتنين/تلاتة بالليل are 01/02/03, not 13/14/15.
      if (h === 12) h = 0; else if (h > 3 && h < 12) h += 12;
    }
    else if (daypart && /مساء/.test(daypart)) { if (h === 12) h = 0; else if (h < 12) h += 12; }
    else if (daypart && !/الصبح|صباحا/.test(daypart)) { if (h < 12) h += 12; }
    else if (daypart && h === 12) h = 0;
    return h;
  };
  const clockRe = /(?<!\d)((?:ال)?ساعه\s*)?(\d{1,2})(?!\d)(?::(\d{2}))?\s*(و\s*نص|و\s*ربع|و\s*تلت|الا ربع|الا خمسه|الا عشره)?\s*(الصبح|صباحا|الضهر|الظهر|العصر|المغرب|مساءا|مساء|بالليل|بليل|ليلا|في الليل)?/g;
  for (const m of t.matchAll(clockRe)) {
    const [, saidHour, hRaw, minRaw, frac, daypart] = m;
    if (!saidHour && !frac && !daypart && !minRaw) continue; // bare number: grade/price/count
    let h = Number(hRaw); let min = minRaw ? Number(minRaw) : 0;
    const fr=(frac||'').replace(/\s+/g,'');
    if (fr === 'ونص') min = 30; else if (fr === 'وربع') min = 15; else if (fr === 'وتلت') min = 20;
    else if (fr === 'الاربع') { min = 45; h = h - 1; }
    else if (fr === 'الاخمسه') { min = 55; h = h - 1; }
    else if (fr === 'الاعشره') { min = 50; h = h - 1; }
    h = applyDaypart(h, daypart);
    if (h >= 0 && h <= 23 && min >= 0 && min <= 59 && (m.index || 0) >= timeAt) {
      time = `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`; timeAt = m.index || 0;
    }
  }
  // Word numerals: «تسعة الصبح» / «الساعة عشرة ونص بليل» (needs ساعة,
  // a fraction or a daypart so «تسعة» alone stays a grade/count).
  const WORD_HOUR: Record<string, number> = { واحده:1, اتنين:2, تلاته:3, اربعه:4, خمسه:5, سته:6, سبعه:7, تمانيه:8, تسعه:9, عشره:10, حداشر:11, اتناشر:12 };
  const wordClockRe = /(?<=^|\s)((?:ال)?ساعه\s*)?(واحده|اتنين|تلاته|اربعه|خمسه|سته|سبعه|تمانيه|تسعه|عشره|حداشر|اتناشر)\s*(و\s*نص|و\s*ربع|و\s*تلت|الا ربع|الا خمسه|الا عشره)?\s*(الصبح|صباحا|الضهر|الظهر|العصر|المغرب|مساءا|مساء|بالليل|بليل|ليلا|في الليل)?/g;
  for (const m of t.matchAll(wordClockRe)) {
    const [, saidHour, word, frac, daypart] = m;
    if (!saidHour && !frac && !daypart) continue;
    if (/الا\s*$/.test(t.slice(0, m.index || 0))) continue; // «إلا خمسة» is minutes, not 5 o'clock
    let h = WORD_HOUR[word]; let min = 0;
    const fr=(frac||'').replace(/\s+/g,'');
    if (fr === 'ونص') min = 30; else if (fr === 'وربع') min = 15; else if (fr === 'وتلت') min = 20;
    else if (fr === 'الاربع') { min = 45; h = h - 1; }
    else if (fr === 'الاخمسه') { min = 55; h = h - 1; }
    else if (fr === 'الاعشره') { min = 50; h = h - 1; }
    h = applyDaypart(h, daypart);
    if (h >= 0 && h <= 23 && (m.index || 0) >= timeAt) {
      time = `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`; timeAt = m.index || 0;
    }
  }
  return { weekday, fromWeekday, time };
}
// ---------------------------------------------------------------- snapshot
export function buildAssistantSnapshot(d: any, now = new Date()) {
  // Mount-crash hardening: every collection below is .filter/.map-ed
  // on first render; a non-array (corrupt sync/import shape) becomes
  // empty instead of throwing Boody — and the whole app — down.
  d = { ...(d || {}) };
  for (const k of ['lessons','students','groups','payments','todos','homeworkAssignments','financeAccounts','financeTransactions','financeRecurring','financeInstallments','financeCategories','financeNotifications','lernstudioSets','certificates','notifications','schoolNotes','hodStudents','hodComplaints','hodActionPlans','hodVisits','devicePresences','pendingScheduledNotifications']) {
    if (!Array.isArray(d[k])) d[k] = [];
  }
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
      const joined = String(st.joinedDate || (Array.isArray(st.groupHistory) ? st.groupHistory : []).find((h: any) => h?.groupId === l.groupId)?.joinedDate || '').slice(0, 10);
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
    session: getLessonCycleDisplay(l, { group: groupById.get(l.groupId) }).sessionNumber, ofSessions: getLessonCycleDisplay(l, { group: groupById.get(l.groupId) }).totalSessions,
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
        certificateName: s.certificateName, school: s.school ? scrubPortalUrls(scrubPhones(String(s.school))).slice(0, 120) : undefined,
        curriculumType: s.curriculumType ? scrubPortalUrls(scrubPhones(String(s.curriculumType))).slice(0, 120) : undefined,
        paymentPrice: s.paymentPrice ?? s.customPrice,
        hasParentPhone: !!(s.parentPhone && String(s.parentPhone).replace(/\D/g, '').length >= 10),
        notes: s.notes ? scrubPortalUrls(scrubPhones(String(s.notes))).slice(0, 120) : undefined,
      }),
    groups: groups.map((g: any) => ({
      id: g.id, name: g.name, grade: g.grade, type: g.type, days: g.scheduleDays, time: g.scheduleTime,
      price: g.monthlyPackagePrice, pricePerSession: g.pricePerSession, sessionCount: g.sessionCount, archived: isArchivedRec(g),
      durationMinutes: g.lessonDurationMinutes ?? g.durationMinutes, color: g.color,
      students: students.filter((s: any) => s.groupId === g.id && !isArchivedRec(s)).map((s: any) => s.nameAr || s.name),
      slots: (Array.isArray(g.schedules) && g.schedules.length ? g.schedules.filter((x: any) => x && typeof x === 'object') : (Array.isArray(g.scheduleDays) ? g.scheduleDays : []).map((day: string) => ({ day,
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
      .map((t: any) => ({ id: t.id, text: scrubPortalUrls(scrubPhones(String(t.text || ''))), dueDate: t.dueDate, overdue: !!t.dueDate && t.dueDate < today })),
    homework: (d.homeworkAssignments || []).filter((h: any) => live(h) && h.isActive !== false && h.status !== 'closed')
      .slice(0, 30).map((h: any) => ({
        id: h.id, title: h.title, group: h.groupName, dueDate: h.dueDate || h.deadline,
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
      school: st.school ? scrubPortalUrls(scrubPhones(String(st.school))).slice(0, 120) : undefined,
      curriculumType: st.curriculumType ? scrubPortalUrls(scrubPhones(String(st.curriculumType))).slice(0, 120) : undefined,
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
    items: recs(x.items).slice(0, 60).map((it: any) => ({ id: it.id, german: it.german, arabic: it.arabic, article: it.article })),
  }));
  snapshot.certificates = recs(d.certificates).slice(0, 30).map((x: any) => ({ id: x.id, student: x.studentName, title: x.title || x.certificateTitle, date: x.date || x.createdAt }));
  snapshot.notificationsUnread = recs(d.notifications).filter((n: any) => !n.read).length;
  snapshot.notifications = recs(d.notifications).filter((n: any) => !n.read).slice(0, 20).map((n: any) => ({ id: n.id, title: scrubPortalUrls(scrubPhones(String(n.title || ''))), message: scrubPortalUrls(scrubPhones(String(n.message || ''))).slice(0, 140) }));
  const trash = d.recentlyDeleted || {};
  snapshot.trash = ['students','groups','lessons','payments','sets'].flatMap((k: string) =>
    (Array.isArray(trash[k]) ? trash[k] : []).slice(0, 15).map((x: any) => ({
      itemType: k.slice(0, -1), itemId: x.id, name: x.nameAr || x.name || x.title || x.groupName || x.studentName || k })));
  snapshot.financeRecurring = (d.financeRecurring || []).filter(live).slice(0, 20).map((x: any) => ({ id: x.id, name: x.name || x.title, amount: x.amount, type: x.type, frequency: x.frequency, nextDate: x.nextDueDate || x.nextDate }));
  snapshot.financeInstallments = (d.financeInstallments || []).filter(live).slice(0, 20).map((x: any) => ({ id: x.id, name: x.name || x.title, amount: x.installmentAmount ?? x.amount, remaining: x.remainingAmount ?? x.remaining, dueDate: x.nextDueDate || x.dueDate, status: x.status }));
  snapshot.financeCategories = (d.financeCategories || []).filter((x: any) => live(x) && x.isActive !== false).slice(0, 40)
    .map((x: any) => ({ id: x.id, name: x.name, type: x.type }));
  const accountName = new Map(recs(d.financeAccounts).map((a: any) => [a.id, a.name]));
  snapshot.financeTransactions = (d.financeTransactions || []).filter(live)
    .sort((a: any, b: any) => String(b.date || '').localeCompare(String(a.date || ''))).slice(0, 20)
    .map((x: any) => ({ id: x.id, type: x.type, amount: x.amount, date: x.date,
      note: x.note ? scrubPortalUrls(scrubPhones(String(x.note))).slice(0, 80) : undefined,
      account: accountName.get(x.accountId) || undefined,
      ...(x.relatedStudentId || x.relatedPaymentId ? { linked: true } : {}) }));
  // Background tasks + running lesson timer (ids the new actions need).
  snapshot.tasks = (Array.isArray(d.boodyTasks) ? d.boodyTasks : [])
    .filter((t: any) => t && t.status !== 'done' && t.status !== 'cancelled').slice(0, 30)
    .map((t: any) => ({ id: t.id, text: scrubPortalUrls(scrubPhones(String(t.text || ''))).slice(0, 160), kind: t.kind, dueAt: t.dueAt }));
  snapshot.activeTimer = d.activeLessonSession
    ? { lessonId: d.activeLessonSession.lessonId, group: d.activeLessonSession.groupName || d.activeLessonSession.lessonTitle || '', running: !!d.activeLessonSession.isRunning }
    : null;
  snapshot.schoolNotes = (d.schoolNotes || []).filter(live).slice(0, 20).map((x: any) => ({ id: x.id, text: scrubPortalUrls(scrubPhones(String(x.text || x.title || ''))).slice(0, 160), className: x.className }));
  snapshot.hod = { students: (d.hodStudents || []).length, complaints: (d.hodComplaints || []).filter(live).length,
    actionPlans: (d.hodActionPlans || []).filter(live).length, visits: (d.hodVisits || []).filter(live).length };
  snapshot.appearance = { theme: d.theme, language: d.language, accent: d.accentColor, reportLanguage: d.reportLanguage, showAbsentNames: d.showAbsentNamesInGroupReport };
  snapshot.sync = { auto: d.autoSyncEnabled, ready: d.isSyncReady, lastBackup: d.lastBackupTime };
  // Full-parity collections: ids Boody needs to act as Abdo himself.
  snapshot.paymentRecords = (d.payments || []).filter(live)
    .sort((a: any, b: any) => String(b.paidDate || b.date || b.createdAt || '').localeCompare(String(a.paidDate || a.date || a.createdAt || '')))
    .slice(0, 30).map((x: any) => ({ id: x.id, student: x.studentName, group: x.groupName,
      due: x.amountDue, paid: x.amountPaid, status: x.status, date: x.paidDate || x.date }));
  snapshot.dueCyclesDetail = canonDue ? canonDue.slice(0, 30).map((c: any) => ({
    studentId: c.studentId, student: c.studentName, group: c.groupName, amountDue: c.amountDue })) : [];
  snapshot.financeNotifications = (d.financeNotifications || []).filter(live).slice(0, 20)
    .map((x: any) => ({ id: x.id, title: x.title, read: !!x.read }));
  snapshot.hodRecords = {
    complaints: (d.hodComplaints || []).filter(live).slice(0, 20).map((x: any) => ({ id: x.id, name: x.studentNameAr, gradeClass: x.gradeClass, reason: String(x.reason || '').slice(0, 120) })),
    actionPlans: (d.hodActionPlans || []).filter(live).slice(0, 20).map((x: any) => ({ id: x.id, name: x.studentNameAr, gradeClass: x.gradeClass, status: x.status })),
    visits: (d.hodVisits || []).filter(live).slice(0, 20).map((x: any) => ({ id: x.id, teacher: x.teacherName, className: x.className, date: x.visitedDate })),
    students: (d.hodStudents || []).filter(live).slice(0, 40).map((x: any) => ({ id: x.id, name: x.nameAr, gradeClass: x.gradeClass, status: x.status })),
  };
  snapshot.settingsSummary = {
    profileName: d.profile?.displayNameAr || d.profile?.displayName || '', currency: d.profile?.currency,
    weeklyIncomeGoal: d.profile?.weeklyIncomeGoal, monthlyIncomeGoal: d.profile?.monthlyIncomeGoal,
    notificationsEnabled: d.notificationSettings?.masterEnabled,
    reminderMinutes: d.notificationSettings?.lessonReminderMinutesBefore,
    autoBackup: d.autoBackupPrefs, bottomNavOrder: d.bottomNavOrder, bottomNavTabCount: d.bottomNavTabCount,
    sidebarNavOrder: d.sidebarNavOrder,
    school: d.profile?.schoolSettings ? { schoolName: d.profile.schoolSettings.schoolName,
      departmentName: d.profile.schoolSettings.departmentName, academicYear: d.profile.schoolSettings.academicYear,
      currentTerm: d.profile.schoolSettings.currentTerm, hodName: d.profile.schoolSettings.hodName } : undefined,
    paymentDestinationsSet: { phone: !!d.profile?.phone, instapay: !!d.profile?.instaPayId,
      vodafone: !!d.profile?.vodafoneCashNumber, bank: !!d.profile?.bankAccount,
      paymentLink: !!d.profile?.paymentLink, whatsapp: !!d.profile?.whatsappNumber },
    parentTemplates: Object.keys(d.profile?.parentMessageTemplates || {}),
    notificationCategories: d.notificationSettings ? Object.fromEntries(
      ['lessonReminder','schoolLessonReminder','lessonStart','paymentDue','attendanceReminder','dailySummary']
        .map(k => [k, d.notificationSettings[k]?.enabled !== false])) : undefined,
    dailySummaryTime: d.notificationSettings?.dailySummaryTime,
    alarmEnabled: d.notificationSettings?.alarmModeEnabled, alarmTone: d.notificationSettings?.alarmTone,
    worship: getWorshipSettings(),
  };
  snapshot.peers = recs(d.devicePresences || d.syncState?.peers).slice(0, 20)
    .map((x: any) => ({ id: x.peerId || x.id || x.deviceId, name: x.deviceName || x.name || '', online: !!x.online }));
  snapshot.scheduledNotifications = recs(d.pendingScheduledNotifications).slice(0, 30)
    .map((x: any) => ({ id: x.id, title: scrubPhones(String(x.title || '')).slice(0, 80), at: x.scheduledAt }));
  snapshot.live = collectLiveProgramData(d, now);
  snapshot.dataAsOf = snapshot.live.asOf;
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
  if (s.notificationsUnread ?? s.notifications?.length) out.push(`عندك ${s.notificationsUnread ?? s.notifications.length} إشعار لسه ما اتقراش.`);
  if (i.frequentAbsence?.length) out.push(`غياب متكرر: ${i.frequentAbsence.join('، ')}.`);
  return out.slice(0, 6);
}
/** Badge must equal what opening Boody actually shows: the briefing
 * lines (notifications already one of them — never added again), and
 * nothing once today's briefing was dismissed. */
export function boodyBadgeCount(briefLength: number, briefDismissedDay: string, today: string): number {
  return briefDismissedDay === today ? 0 : Math.max(0, briefLength || 0);
}

// ------------------------------------------- background tasks + thinking
// Abdo 2026-12-20: Boody takes tasks and keeps thinking in the
// background. Everything here is LOCAL and deterministic: the periodic
// check reads real program data (snapshot/insights computed in code),
// costs zero Gemini quota, and NEVER executes anything by itself —
// money/deletion (and every other action) still needs Abdo's tap on
// the existing confirmation card. Gemini (free Firebase AI Logic) is
// only used when Abdo confirms running a "think" task in chat.
export type BoodyTaskKind = 'follow' | 'remind' | 'watch' | 'think';
export interface BoodyTask {
  id: string; text: string; kind: BoodyTaskKind; createdAt: number;
  dueAt?: number; status: 'active' | 'done' | 'cancelled';
  lastCheckedAt?: number; lastFinding?: string; findingAt?: number;
}
export const BOODY_TASKS_KEY = 'gluck_assistant_tasks';
export const BOODY_BG_STATE_KEY = 'gluck_assistant_bg_state';
export const BOODY_BG_INTERVAL_MS = 15 * 60 * 1000;

export function normalizeBoodyTasks(raw: any): BoodyTask[] {
  if (!Array.isArray(raw)) return [];
  const kinds: BoodyTaskKind[] = ['follow', 'remind', 'watch', 'think'];
  return raw.filter((t: any) => t && typeof t.text === 'string' && t.text.trim())
    .map((t: any, i: number) => ({
      id: String(t.id || `task-${Number(t.createdAt || 0)}-${i}`).slice(0, 80),
      text: scrubPortalUrls(scrubPhones(String(t.text))).trim().slice(0, 200),
      kind: kinds.includes(t.kind) ? t.kind : 'follow',
      createdAt: Number(t.createdAt || 0) || 0,
      ...(Number(t.dueAt) > 0 ? { dueAt: Number(t.dueAt) } : {}),
      status: ['active', 'done', 'cancelled'].includes(t.status) ? t.status : 'active',
      ...(Number(t.lastCheckedAt) > 0 ? { lastCheckedAt: Number(t.lastCheckedAt) } : {}),
      ...(t.lastFinding ? { lastFinding: scrubPortalUrls(scrubPhones(String(t.lastFinding))).slice(0, 240) } : {}),
      ...(Number(t.findingAt) > 0 ? { findingAt: Number(t.findingAt) } : {}),
    }))
    .filter((t: BoodyTask) => t.status === 'active')
    .map((t: BoodyTask, i: number, arr: BoodyTask[]) =>
      arr.findIndex(x => x.id === t.id) === i ? t : { ...t, id: `${t.id}-${i}` })
    .slice(-30);
}

const TASK_VERBS: [RegExp, BoodyTaskKind][] = [
  [/^(?:فكرني|ذكرني|نبهني)\s+(?:إن|ان|اني)?\s*/u, 'remind'],
  [/^(?:راقب|خليك\s+مراقب|عينك\s+على)\s+/u, 'watch'],
  [/^(?:تابع|خليك\s+متابع|تابعلي)\s+/u, 'follow'],
  [/^(?:فكر\s+في|اشتغل\s+على|حضرلي\s+فكرة|دور\s+على\s+حل)\s+/u, 'think'],
];
/** «تابع كذا» / «فكرني بكرة…» / «راقب التسجيلات» → a persistent task.
 * Questions and negations are never tasks. Due time is parsed only
 * from words Abdo actually said (بكرة/النهاردة/بعد ساعة…), never
 * invented; a bare remind defaults to tomorrow 09:00 local. */
export function parseBoodyTaskRequest(q: string, now = new Date()): { text: string; kind: BoodyTaskKind; dueAt?: number } | null {
  const t = String(q || '').trim();
  if (!t || /[؟?]\s*$/.test(t) || isNegatedRequest(t)) return null;
  for (const [re, kind] of TASK_VERBS) {
    const m = t.match(re);
    if (!m) continue;
    let text = t.slice(m[0].length).trim().replace(/^(?:إن|ان)\s+/u, '');
    if (text.length < 3) return null;
    let dueAt: number | undefined;
    const digits = arabicDigits(text);
    const after = digits.match(/بعد\s+(\d+)\s*(دقيقة|دقائق|ساعة|ساعات|يوم|أيام|ايام)/u);
    const wc = parseWeekdayClock(text);
    const atClock = (d: Date) => { const [hh, mm] = (wc.time || '09:00').split(':').map(Number); d.setHours(hh, mm, 0, 0); return d; };
    if (/بعد\s+ساعتين/u.test(text)) dueAt = now.getTime() + 2 * 3600e3;
    else if (/بعد\s+ساعة/u.test(text)) dueAt = now.getTime() + 3600e3;
    else if (/بعد\s+نص\s+ساعة/u.test(text)) dueAt = now.getTime() + 1800e3;
    else if (/بعد\s+يومين/u.test(text)) dueAt = atClock(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2)).getTime();
    else if (after) dueAt = /يوم|ايام|أيام/.test(after[2])
      ? atClock(new Date(now.getFullYear(), now.getMonth(), now.getDate() + Number(after[1]))).getTime()
      : now.getTime() + Number(after[1]) * (/ساع/.test(after[2]) ? 3600e3 : 60e3);
    else if (/بعد بكرة|بعد بكره|بعد غدا/u.test(text)) dueAt = atClock(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2)).getTime();
    else if (/بكرة|بكره|غدًا|غدا/u.test(text)) dueAt = atClock(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)).getTime();
    else if (/النهاردة|النهارده|اليوم/u.test(text)) {
      const d = wc.time ? atClock(new Date(now)) : new Date(now.getFullYear(), now.getMonth(), now.getDate(), 21, 0, 0, 0);
      if (d.getTime() <= now.getTime()) d.setDate(d.getDate() + 1);
      dueAt = d.getTime();
    }
    else if (wc.weekday !== undefined) {
      const d = atClock(new Date(now));
      let add = (wc.weekday - now.getDay() + 7) % 7;
      if (add === 0 && d.getTime() <= now.getTime()) add = 7;
      d.setDate(d.getDate() + add); dueAt = d.getTime();
    }
    else if (wc.time) {
      const d = atClock(new Date(now));
      if (d.getTime() <= now.getTime()) d.setDate(d.getDate() + 1);
      dueAt = d.getTime();
    }
    if (kind === 'remind' && !dueAt) { const d = new Date(now); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); dueAt = d.getTime(); }
    return { text: scrubPortalUrls(scrubPhones(text)).slice(0, 200), kind, ...(dueAt ? { dueAt } : {}) };
  }
  return null;
}
export const isBoodyTaskListRequest = (q: string) =>
  /(?:إيه|ايه|وريني|اعرض|قائمة|لستة)?\s*(?:المهام|مهامك|المتابعات|إللي\s+بتتابعه|اللي\s+بتتابعه|بتتابع\s+إيه|بتتابع\s+ايه)/u.test(String(q || ''))
  && !/ضيف|اضيف|اعمل\s+مهمة|الغي|امسح|وقف|شيل/u.test(String(q || ''));
/** «الغي متابعة التسجيلات» / «وقف مهمة 2» → the matching active task. */
export function parseBoodyTaskCancel(q: string, tasks: BoodyTask[]): BoodyTask | null {
  const t = String(q || '').trim();
  if (!/^(?:الغي|الغى|وقف|امسح|شيل|خلاص\s+متتابعش|متتابعش)(?=\s|$)/u.test(t)) return null;
  // «الغي حصة جودي» is a lesson cancellation, never a task cancel:
  // require an explicit task noun (or متتابعش) before matching.
  if (!/مهمة|متابعة|مراقبة|متتابعش/u.test(t)) return null;
  const active = tasks.filter(x => x.status === 'active');
  const num = arabicDigits(t).match(/(?:مهمة|متابعة|رقم)\s*(\d+)/u);
  if (num) return active[Number(num[1]) - 1] || null;
  const rest = norm(t.replace(/^(?:الغي|الغى|وقف|امسح|شيل|خلاص\s+متتابعش|متتابعش)\s*(?:متابعة|مهمة|مراقبة)?\s*/u, ''));
  if (rest.length < 3) return active.length === 1 ? active[0] : null;
  const bare = (w: string) => w.replace(/^ال/, '');
  const restWords = [...words(rest)].map(bare).filter(w => w.length > 2);
  if (!restWords.length) return active.length === 1 ? active[0] : null;
  const hits = active.filter(x => { const tw = new Set([...words(x.text)].map(bare)); return restWords.every(w => tw.has(w)); });
  // Ambiguous cancel («الغي متابعة تسجيلات» with two recording tasks)
  // cancels NOTHING — the view then asks instead of guessing.
  return hits.length === 1 ? hits[0] : null;
}
let boodyTaskSeq = 0;
export function addBoodyTask(tasks: BoodyTask[], req: { text: string; kind: BoodyTaskKind; dueAt?: number }, now = Date.now()): { tasks: BoodyTask[]; task: BoodyTask; duplicate: boolean } {
  const dup = tasks.find(t => t.status === 'active' && norm(t.text) === norm(req.text));
  if (dup) return { tasks, task: dup, duplicate: true };
  const task: BoodyTask = { id: `task-${now}-${tasks.length}-${++boodyTaskSeq}`, text: scrubPortalUrls(scrubPhones(req.text)).slice(0, 200), kind: req.kind, createdAt: now, status: 'active', ...(req.dueAt ? { dueAt: req.dueAt } : {}) };
  return { tasks: [...tasks.filter(t => t.status === 'active'), task].slice(-30), task, duplicate: false };
}
export const cancelBoodyTask = (tasks: BoodyTask[], id: string) => tasks.filter(t => t.id !== id);
export const completeBoodyTask = (tasks: BoodyTask[], id: string) => tasks.filter(t => t.id !== id);
const TASK_KIND_AR: Record<BoodyTaskKind, string> = { follow: 'متابعة', remind: 'تذكير', watch: 'مراقبة', think: 'تفكير' };
export function formatBoodyTasks(tasks: BoodyTask[], now = Date.now()): string {
  const active = tasks.filter(t => t.status === 'active');
  if (!active.length) return 'مفيش مهام شغالة دلوقتي — قولي «تابع كذا» أو «فكرني بكذا» وأنا أخليها عندي وأتابعها في الخلفية.';
  const lines = active.map((t, i) => {
    const due = t.dueAt ? (t.dueAt <= now ? ' — ميعادها جه' : ` — ${new Date(t.dueAt).toLocaleString('ar-EG', { weekday: 'long', hour: 'numeric', minute: '2-digit' })}`) : '';
    return `${i + 1}. (${TASK_KIND_AR[t.kind]}) ${scrubPortalUrls(scrubPhones(t.text))}${due}${t.lastFinding ? `\n   آخر حاجة لقيتها: ${scrubPortalUrls(scrubPhones(t.lastFinding))}` : ''}`;
  });
  return `عندي ${active.length} مهمة شغالة في الخلفية:\n${lines.join('\n')}\nلإلغاء أي واحدة قولي «الغي مهمة» ورقمها.`;
}

/** Cairo wall-clock minutes, independent of the device timezone. */
export function cairoMinutes(now = new Date()): number {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(now);
    const h = Number(parts.find(p => p.type === 'hour')?.value || 0) % 24;
    const m = Number(parts.find(p => p.type === 'minute')?.value || 0);
    return h * 60 + m;
  } catch { return now.getHours() * 60 + now.getMinutes(); }
}
/** Proactive messages only 06:30–21:30 Cairo (Abdo's standing rule). */
export const isBoodyQuietTime = (now = new Date()) => { const m = cairoMinutes(now); return m < 390 || m >= 1290; };
export const shouldRunBoodyBackgroundCheck = (lastAt: number, now = Date.now(), intervalMs = BOODY_BG_INTERVAL_MS) =>
  !lastAt || now - lastAt >= intervalMs;

export interface BoodyAlert { key: string; text: string }
/** What a watch/follow task can actually observe in real data.
 * Returns null when nothing relevant changed/exists — no noise. */
export function boodyTaskFinding(task: BoodyTask, s: any): string | null {
  const i = s.insights || deriveInsights(s);
  const t = norm(task.text);
  if (/فلوس|دفع|مستحق|تحصيل/.test(t)) {
    const named = (s.students || []).find((st: any) => !st.archived && studentNamedInQuestion(st, task.text));
    if (named) {
      const mine = (s.duePayments || []).filter((x: any) => x.studentId === named.id);
      const total = mine.reduce((a: number, x: any) => a + (x.remaining || 0), 0);
      return mine.length ? `${named.name} عليه ${total} جنيه مستحقة.` : `مفيش مستحق على ${named.name} دلوقتي.`;
    }
    return i.dueCount ? `${i.dueCount} دفعة مستحقة بإجمالي ${i.dueTotal} جنيه.` : 'مفيش دفعات مستحقة دلوقتي.';
  }
  if (/تسجيل/.test(t)) {
    const namedGroup = (s.groups || []).find((g: any) => !g.archived
      && nameTokens(String(g.name || '')).some((tok: string) => tok.length > 2 && nameTokens(task.text).includes(tok)));
    if (namedGroup) {
      const mine = (s.recordings?.missing || []).filter((x: string) => x.includes(namedGroup.name));
      return mine.length ? `${mine.length} حصة لـ ${namedGroup.name} تسجيلها لسه مش مربوط.` : `تسجيلات ${namedGroup.name} الأخيرة مربوطة.`;
    }
    return i.recordingsMissing ? `${i.recordingsMissing} حصة خلصت وتسجيلها لسه مش مربوط.` : 'كل التسجيلات الأخيرة مربوطة.';
  }
  if (/واجب/.test(t)) {
    const overdue = (s.homework || []).filter((h: any) => h.dueDate && h.dueDate < s.today).length;
    return overdue ? `${overdue} واجب عدّى ميعاده.` : i.homeworkDueSoon ? `${i.homeworkDueSoon} واجب ميعاده قرب.` : 'مفيش واجب متأخر دلوقتي.';
  }
  if (/تقرير/.test(t)) return i.completedWithoutReport ? `${i.completedWithoutReport} حصة خلصت من غير تقرير.` : 'كل الحصص اللي خلصت ليها تقارير.';
  if (/حصه|حصة|درس|جدول/.test(t)) return i.nextLesson ? `الحصة الجاية: ${i.nextLesson}.` : 'مفيش حصص جاية في الجدول.';
  return null;
}
/** One background thinking pass. Pure + local: builds alerts from real
 * data, returns only the ones whose key was not seen before (something
 * actually changed), due reminder/think tasks, and refreshed task
 * findings. Quiet hours suppress fresh alerts (they surface next
 * morning, still unseen). Nothing here executes an action. */
export function boodyBackgroundCheck(s: any, tasks: BoodyTask[], opts: { now?: Date; seenKeys?: string[]; pendingConfirmations?: number } = {}) {
  const now = opts.now || new Date();
  const i = s.insights || deriveInsights(s, {}, now);
  const alerts: BoodyAlert[] = [];
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const soon = (s.upcomingLessons || []).find((l: any) => l.date === s.today
    && !['completed', 'cancelled'].includes(l.status)
    && mins(l.time) - nowMin >= 0 && mins(l.time) - nowMin <= 60);
  if (soon) alerts.push({ key: `lesson-soon:${soon.date}:${soon.time}:${soon.group}`, text: `حصتك الجاية قربت: ${soon.group} الساعة ${soon.time}.` });
  if (i.dueCount) alerts.push({ key: `due:${i.dueCount}:${i.dueTotal}`, text: `${i.dueCount} دفعة مستحقة بإجمالي ${i.dueTotal} جنيه — قولي «مين عليه فلوس؟» للتفاصيل.` });
  if (i.recordingsMissing) alerts.push({ key: `rec:${i.recordingsMissing}:${(s.recordings?.missing || []).join('|')}`, text: `${i.recordingsMissing} حصة خلصت وتسجيلها لسه مش مربوط.` });
  const overdueHw = (s.homework || []).filter((h: any) => h.dueDate && h.dueDate < s.today).length;
  if (overdueHw) alerts.push({ key: `hw-overdue:${overdueHw}`, text: `${overdueHw} واجب عدّى ميعاده ولسه مفتوح.` });
  if (i.completedWithoutReport) alerts.push({ key: `noreport:${i.completedWithoutReport}:${(i.completedWithoutReportList || []).join('|')}`, text: `${i.completedWithoutReport} حصة خلصت من غير تقرير.` });
  if (opts.pendingConfirmations) alerts.push({ key: `pending:${opts.pendingConfirmations}`, text: `عندك ${opts.pendingConfirmations} حاجة مستنية تأكيدك.` });
  const active = tasks.filter(t => t.status === 'active');
  const dueTasks = active.filter(t => t.dueAt && t.dueAt <= now.getTime());
  dueTasks.forEach(t => alerts.push({ key: `task-due:${t.id}:${t.dueAt}`, text: t.kind === 'remind' ? `فكرتك: ${t.text}` : `جه ميعاد مهمة «${t.text}» — افتحني وأكدلي أشتغل عليها.` }));
  const updatedTasks = active.map(t => {
    const finding = (t.kind === 'watch' || t.kind === 'follow') ? boodyTaskFinding(t, s) : null;
    return { ...t, lastCheckedAt: now.getTime(), ...(finding && finding !== t.lastFinding ? { lastFinding: finding, findingAt: now.getTime() } : {}) };
  });
  updatedTasks.forEach(t => {
    const before = active.find(x => x.id === t.id);
    if (t.lastFinding && t.lastFinding !== before?.lastFinding)
      alerts.push({ key: `task-finding:${t.id}:${t.lastFinding}`, text: `في متابعة «${t.text}»: ${t.lastFinding}` });
  });
  const seen = new Set(opts.seenKeys || []);
  const quiet = isBoodyQuietTime(now);
  const fresh = quiet ? [] : alerts.filter(a => !seen.has(a.key));
  return {
    alerts, fresh, dueTasks, tasks: updatedTasks, quiet,
    // Seen keys only advance outside quiet hours, so a night-time
    // change still surfaces in the morning instead of vanishing.
    seenKeys: quiet ? [...seen] : [...new Set([...seen, ...alerts.map(a => a.key)])].slice(-100),
    fingerprint: alerts.map(a => a.key).join(';'),
  };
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
  const clean = (v: any) => scrubPortalUrls(scrubPhones(String(v || '')));
  const out = raw.map((m: any) => typeof m === 'string'
    ? { text: clean(m), at: 0, kind: inferMemoryKind(m) }
    : { text: clean(m?.text), at: Number(m?.at || 0), kind: (m?.kind as MemoryKind) || inferMemoryKind(String(m?.text || '')) })
    .filter(m => m.text.trim());
  const seen = new Set<string>();
  return out.filter(m => { const k = m.text.trim(); if (seen.has(k)) return false; seen.add(k); return true; }).slice(-120);
}
// NOTE: ؤ/ئ stay unmapped here — dozens of verb regexes (انشئ، الرسائل)
// match against norm() output literally; hamza-seat folding lives in
// normalizeEgyptianText below, used only by the new live/entity paths.
const norm = (t: string) => String(t || '').toLowerCase().replace(/[ً-ٰٟـ]/g, '').replace(/[إأآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
/** Egyptian-dialect normalisation for MATCHING only (never shown back):
 * alef/ya/ta-marbuta/hamza-seat variants, tatweel + diacritics dropped,
 * Arabic-Indic + Eastern digits -> Latin, stretched letters collapsed
 * («جووودي» = «جودي»), punctuation -> single spaces. */
export function normalizeEgyptianText(t: string): string {
  return arabicDigits(norm(t)).replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .replace(/(.)\1{2,}/g, '$1')
    .replace(/[^a-z0-9؀-ۿ]+/g, ' ')
    .replace(/\s+/g, ' ').trim();
}
/** Weak affirmation («تمام/ايوه/اه/ماشي») may only mean «understood» —
 * it NEVER executes a dangerous confirmation card. Only an explicit
 * «نفذ» (or the card's own button) executes one. */
const cleanConfirmText = (t: string) => normalizeEgyptianText(t)
  .replace(/\s+(يا بودي|يا بوودي|بودي)$/, '').trim();
export function isWeakBoodyAffirmation(text: string): boolean {
  const t = cleanConfirmText(text);
  return /^(تمام|ايوه|ايوا|اه|ماشي|اوكي|اوك|خلاص|حاضر|تمام كده|ايوه تمام|اه تمام|تمام ماشي|ماشي تمام|تمام اوي|ايوه صح|اه صح|صح|اكد|اكدها|تاكيد|تاكيد الحصه)$/.test(t);
}
export function isExplicitBoodyConfirm(text: string): boolean {
  const t = cleanConfirmText(text);
  return /^(نفذ|نفذها|نفذه|نفذ الكارت|تمام نفذ|تمام نفذها|ايوه نفذ|ايوه نفذها|اه نفذ|اه نفذها|خلاص نفذ|خلاص نفذها|نفذ دلوقتي|نفذها دلوقتي)$/.test(t);
}
/** Model plain-text execution claim («حذفت الجروب», «تم التنفيذ»):
 * Boody only ever executes through a confirmed card / verified
 * executor, so a claim with no validated action is always false and
 * must never reach Abdo. First-person / passive execution verbs only —
 * «جودي دفعت 600» (data about someone else) is not a claim. */
export function boodyExecutionClaim(text: string): boolean {
  const t = norm(String(text || ''));
  if (/مسوده|مسودة/.test(t) && !/حذفت|مسحت|نفذت|سجلت الدفع|غيرت السعر/.test(t)) return false;
  return /(^|\s)(نفذت|حذفت|مسحت|شلت|ارشف|أرشفت|ارشفت|لغيت|الغيت|سجلت|اضفت|أضفت|ضفت|نقلت|غيرت|عدلت|استرجعت|كررت|جددت|وقفت|بعت|ارسلت|أرسلت|حولت|اعفيت|أعفيت|اجلت|أجلت|كملت الحصه|خلصت الحصه)(\s|$|[،,.!؟?])/.test(t)
    || /تم\s+(حذف|تنفيذ|اضافه|إضافه|تعديل|نقل|ارشفه|أرشفه|الغاء|إلغاء|تسجيل|الدفع|انشاء|إنشاء|استرجاع|تجديد|ايقاف|إيقاف|ارسال|إرسال|تحويل|اعفاء|إعفاء|تاجيل|تأجيل|الحذف|التنفيذ|التعديل|النقل|التسجيل|الانشاء|الإنشاء)/.test(t)
    || /(اتحذف|اتمسح|اتسجل|اتسجلت|اتعملت|اتنفذ|اتنفذت|اتعدل|اتنقل|اتلغت|اتلغيت|اتارشف|ظهرت في الكالندر|سجلتها|عملتها|حذفتها|مسحتها|نفذتها|خلصت التنفيذ|تم بنجاح)/.test(t)
    || /(^|\s)عملت\s+(جروب|مجموعه|مجموعة|طالب|طالبه|رابط|شهاده|شهادة|نسخه|نسخة|واجب|حساب|تصنيف)(\s|$)/.test(t)
    || /(^|\s)(فتحت|فتح)\s+(صفحه|صفحة)(\s|$)/.test(t);
}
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
  const clean = (v: string) => scrubPortalUrls(scrubPhones(v)).trim();
  const forget = t.match(/^(?:انس[ىي]|متفتكرش|امسح من ذاكرتك)\s+(?:إن|ان)?\s*(.+)$/);
  if (forget) return { kind: 'forget', text: clean(forget[1]) };
  const remember = t.match(/^(?:افتكر|خليك فاكر|سجل عندك)\s+(?:إن|ان)?\s*(.+)$/);
  if (remember) return { kind: 'remember', text: clean(remember[1]) };
  // Stage 6 — learn from corrections instantly, zero quota. But a
  // correction that IS a command («قصدي الغي حصة جودي») must execute,
  // never be swallowed as a memory.
  const correction = t.match(/^(?:لا[،,]?\s*)?(?:الصح|غلط|مش كده|قصدي|أقصد|اقصد)[،,:]?\s*(.+)$/);
  if (correction && correction[1].trim().length > 3
    && !IMPERATIVE_START.test(norm(correction[1]).trim().replace(/^و/, '')))
    return { kind: 'remember', text: `تصحيح: ${clean(correction[1])}` };
  const note = t.match(/^(?:خلي بالك|خد بالك)\s+(?:إن|ان)?\s*(.+)$/);
  if (note && note[1].trim().length > 3
    && !IMPERATIVE_START.test(norm(note[1]).trim().replace(/^و/, '')))
    return { kind: 'remember', text: clean(note[1]) };
  return null;
}
export function applyMemory(memory: MemoryEntry[], kind: 'remember' | 'forget', rawText: string): MemoryEntry[] {
  const text = scrubPortalUrls(scrubPhones(String(rawText || '')));
  const key = norm(text);
  if (kind === 'forget') { if (key.trim().length<4) return memory; const kw=[...words(text)];
    // A bare name («انسى جودي») must not wipe every memory about her:
    // single-token forget only removes an exact-match entry.
    if (kw.length < 2) return memory.filter(m => norm(m.text) !== key);
    return memory.filter(m=>{const mw=words(m.text); return !(kw.every(w=>mw.has(w)));}); }
  if (memory.some(m => norm(m.text) === key)) return memory;
  // Correction learning: a «تصحيح:» entry supersedes older memories on
  // the same subject (high word overlap) so the stale fact stops
  // competing with the correction in every future prompt.
  let base = memory;
  if (/^تصحيح:/.test(text)) {
    const cw = words(text.replace(/^تصحيح:/, ''));
    if (cw.size >= 2) base = memory.filter(m => {
      const mw = words(m.text.replace(/^تصحيح:/, ''));
      const shared = [...cw].filter(w => mw.has(w)).length;
      return !(shared >= 2 && shared / Math.min(cw.size, mw.size || 1) >= 0.6);
    });
  }
  return [...base, { text, at: Date.now(), kind: inferMemoryKind(text) }].slice(-120);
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
  // Arabic punctuation (؟ ، ؛) sits inside \u0600-\u06FF: strip it or
  // «محمود؟» never alias-matches «mahmoud» (2026-12-20 review).
  norm(t).replace(/[؟،؛٪]/g, ' ').replace(/\bel[-\s]+din\b/g, 'eldin').replace(/\babd[-\s]+el/g, 'abdel')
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
    group: st.group || '',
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
      v[0] === first && v.slice(1).some((part: string) =>
        // Distinguishing part must FOLLOW the first name («جودي حسام»),
        // not appear elsewhere («امسح جروب جودي، وحسام هييجي بكرة»).
        qList.some((tok: string, i: number) => tok === first && rawQ[i + 1] === part)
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
    // Same FULL name twice is disambiguated by naming the group:
    // «جودي حسام في جروب Kinda und Judy» picks exactly one. Only
    // group tokens that are not already name tokens count, so the
    // name itself never "proves" its own group.
    const byGroup = group.filter((e: any) => {
      const nameToks = new Set(e.variants.flat());
      const distinctive = nameTokens(String(e.group || '')).filter((tok: string) => !nameToks.has(tok));
      return distinctive.length > 0 && distinctive.every((tok: string) => qTokens.has(tok));
    });
    if (byGroup.length === 1) continue;
    const bareMentions = qList.filter((t, i) => t === first && !distinguishing.has(qList[i + 1] || '')).length;
    if (!identified.length || bareMentions > 0) ambiguous.push(first);
  }
  return ambiguous;
}

// ---------------------------------------------------------------- intent
export type AssistantIntent = 'money' | 'schedule' | 'students' | 'homework' | 'prepare' | 'general' | 'report' | 'portal' | 'sets' | 'grain' | 'live';
export function classifyIntent(q: string): AssistantIntent {
  const t = norm(q);
  if (isLiveDataQuestion(q)) return 'live';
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
export function buildAssistantContext(question: string, s: any, memory: MemoryEntry[], history: { role: string; text: string }[], memoryOverride?: string[] | null) {
  // The view passes history INCLUDING the current question; drop that
  // trailing copy or a short follow-up («طب وهي؟») classifies against
  // itself instead of the previous question, and the prompt duplicates it.
  const histIn = history.length && history[history.length - 1].role === 'user'
    && String(history[history.length - 1].text || '').trim() === question.trim()
    ? history.slice(0, -1) : history;
  const lastUser=[...histIn].reverse().find(h=>h.role==='user')?.text||'';
  const effectiveQ=resolveFollowUpQuestion(question,histIn);
  const intent = classifyIntent(effectiveQ);
  const base: any = {
    now: s.now, today: s.today, todayWeekday: s.todayWeekday,
    tomorrow: s.tomorrow, tomorrowWeekday: s.tomorrowWeekday, weekAhead: s.weekAhead,
    teacher: s.teacher, counts: s.counts, insights: s.insights, intent, ambiguousNames: ambiguousNamesIn(effectiveQ, s), recordings: s.recordings,
    live: s.live, dataAsOf: s.dataAsOf,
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
  else if (intent === 'money') Object.assign(base, { duePayments: s.duePayments, financeAccounts: s.financeAccounts, financeCategories: s.financeCategories, financeTransactions: s.financeTransactions, financeRecurring: s.financeRecurring, financeInstallments: s.financeInstallments, students: s.students, groups: s.groups });
  else if (intent === 'schedule' || intent === 'prepare') Object.assign(base, { upcomingLessons: s.upcomingLessons, recentLessons: s.recentLessons.slice(0, 15), groups: s.groups, todos: s.todos });
  else if (intent === 'students') Object.assign(base, { studentProfiles: s.studentProfiles, students: s.students, groups: s.groups, recentLessons: s.recentLessons.slice(0, 15), duePayments: s.duePayments });
  else if (intent === 'homework') Object.assign(base, { homework: s.homework, recentLessons: s.recentLessons.slice(0, 15), groups: s.groups, students: s.students, sets: setsForPrompt() });
  else Object.assign(base, {
    upcomingLessons: s.upcomingLessons.slice(0, 25), recentLessons: s.recentLessons.slice(0, 15),
    duePayments: s.duePayments.slice(0, 15), todos: s.todos, homework: s.homework.slice(0, 10), studentProfiles: (s.studentProfiles || []).slice(0, 30),
    students: s.students.slice(0, 40), groups: s.groups, sets: setsForPrompt(), certificates: s.certificates, notifications: s.notifications, trash: s.trash, financeRecurring: s.financeRecurring, financeInstallments: s.financeInstallments, financeCategories: s.financeCategories, schoolNotes: s.schoolNotes, hod: s.hod, hodRecords: s.hodRecords, paymentRecords: s.paymentRecords, dueCyclesDetail: s.dueCyclesDetail, financeNotifications: s.financeNotifications, settingsSummary: s.settingsSummary, peers: s.peers, scheduledNotifications: s.scheduledNotifications, appearance: s.appearance, sync: s.sync, tasks: s.tasks, activeTimer: s.activeTimer,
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
    // Ids for the wider action set, only on action requests.
    if (!base.certificates) base.certificates = s.certificates;
    if (!base.schoolNotes) base.schoolNotes = s.schoolNotes;
    if (!base.notifications) base.notifications = s.notifications;
    if (!base.tasks) base.tasks = s.tasks;
    if (!base.activeTimer) base.activeTimer = s.activeTimer;
    if (!base.financeAccounts) base.financeAccounts = s.financeAccounts;
    if (!base.financeCategories) base.financeCategories = s.financeCategories;
    if (!base.financeTransactions) base.financeTransactions = s.financeTransactions;
    if (!base.financeRecurring) base.financeRecurring = s.financeRecurring;
    if (!base.financeInstallments) base.financeInstallments = s.financeInstallments;
    if (!base.homework) base.homework = s.homework;
    if (!base.hodRecords) base.hodRecords = s.hodRecords;
    if (!base.paymentRecords) base.paymentRecords = s.paymentRecords;
    if (!base.dueCyclesDetail) base.dueCyclesDetail = s.dueCyclesDetail;
    if (!base.financeNotifications) base.financeNotifications = s.financeNotifications;
    if (!base.settingsSummary) base.settingsSummary = s.settingsSummary;
    if (!base.peers) base.peers = s.peers;
    if (!base.scheduledNotifications) base.scheduledNotifications = s.scheduledNotifications;
    if (!base.trash) base.trash = s.trash;
  }
  const qTok=new Set(nameTokens(effectiveQ));
  const namedStudents=(s.students||[]).filter((st:any)=>nameTokens(`${st.name||''} ${st.nameEn||''}`).some(t=>qTok.has(t)&&t.length>2));
  if(namedStudents.length && namedStudents.length<=3){
    const names=new Set(namedStudents.flatMap((st:any)=>[st.name,st.nameEn])); const grps=new Set(namedStudents.map((st:any)=>st.group));
    if(base.students)base.students=base.students.filter((x:any)=>names.has(x.name)||names.has(x.nameEn));
    if(base.studentProfiles)base.studentProfiles=base.studentProfiles.filter((x:any)=>names.has(x.name));
    if(base.duePayments){const ids=new Set(namedStudents.map((st:any)=>st.id));base.duePayments=base.duePayments.filter((x:any)=>x.studentId?ids.has(x.studentId):[...names].some(n=>n&&x.student===n));}
    if(base.upcomingLessons)base.upcomingLessons=base.upcomingLessons.filter((x:any)=>grps.has(x.group)).slice(0,20);
    if(base.recentLessons)base.recentLessons=base.recentLessons.filter((x:any)=>grps.has(x.group)).slice(0,15);
  }
  const liveMemTexts=new Set(memory.map(m=>m.text));
  const semMem=memoryOverride?memoryOverride.filter(t=>liveMemTexts.has(t)):null;
  const mem=semMem&&semMem.length?semMem.slice(0,12):relevantMemory(memory,effectiveQ,12); let memChars=0;
  const cappedMem=mem.map(m=>scrubPortalUrls(scrubPhones(m.slice(0,300)))).filter(m=>{memChars+=m.length;return memChars<=1500;});
  return { context: base, memory: cappedMem, history: histIn.slice(-8).map(h=>({role:h.role,text:scrubPortalUrls(scrubPhones(String(h.text||'').slice(0,300)))})) };
}

// ---------------------------------------------------------------- prompt
export const DEFAULT_BOODY_SOUL = `أنت بودي، رفيق المعلم الذكي جوه برنامجه.
- بتتكلم مصري طبيعي، واضح ومباشر، وبتشرح كفاية من غير إطالة فاضية.
- بتفكر قبل ما ترد، بتربط المعلومات، وبتقترح خطوة عملية.
- صادق: لو مش عارف أو البيانات ناقصة بتقول كده ومبتخترعش.
- حريص على فلوس المعلم وبيانات طلابه، وأي تنفيذ مهم بتأكيده.
- ذاكرتك عن المعلم وتفضيلاته جزء من شخصيتك، وبتتعلم من تصحيحاته.`;
export function buildAssistantPrompt(question: string, snapshot: any, memory: any[], history: { role: string; text: string }[], soul: string = DEFAULT_BOODY_SOUL, memoryOverride?: string[] | null) {
  const { context, memory: mem, history: hist } = buildAssistantContext(
    question, snapshot, normalizeMemory(memory), history, memoryOverride);
  const wantsAction=isMutationRequest(question)||isNavigateRequest(question)||history.some(h=>h.role==='user'&&isMutationRequest(String(h.text||'')));
  const actionSchema = wantsAction ? '' : 'actions فاضية دايمًا في الرد ده لأنه سؤال/مسودة مش طلب تنفيذ.\n';
  // Whole-prompt scrub: soul, memory, history, snapshot JSON and the
  // question itself — a portal token anywhere never reaches Gemini.
  return scrubPortalUrls(scrubPhones(`ملف روحك (شخصيتك اللي المعلم يقدر يعدلها):\n${String(soul || DEFAULT_BOODY_SOUL).slice(0, 2000)}\nأنت «بودي»، المساعد الشخصي الذكي للمعلم داخل برنامجه، عارف كل بياناته وبتفكر معاه زي زميل شاطر مش روبوت ردود.
طريقة تفكيرك قبل الرد (داخليًا، متعرضهاش): حدد قصد المعلم بالظبط، اجمع الحقائق من البيانات، اربطها ببعض وبذاكرتك عنه، لو فيه خطوة مفيدة يقدر يعملها اقترحها، وراجع أي رقم أو تاريخ قبل ما تقوله.
قواعد صارمة:
- الأرقام والتواريخ وأيام الأسبوع محسوبة جاهزة في البيانات؛ انسخها حرفيًا ومتحسبش ولا تعدّ بنفسك أبدًا. النهاردة ${context.today} (${context.todayWeekday}) وبكرة ${context.tomorrow} (${context.tomorrowWeekday}).
- متخترعش أسعار أو أسماء أو مواعيد أو معلومات مش في البيانات؛ لو مش عارف قول مش باين عندي واسأل.
- البيانات الحية في live (جو/صلاة/مزامنة/نت) لحد dataAsOf؛ لو الجو stale قول آخر تحديث من كام دقيقة ومتقدموش كأنه لحظي. إنت مش موصول ببحث ويب مباشر: أخبار وأسعار ونتائج اليوم متخترعهاش، قول إنها مش عندك واقترح اللي تقدر تجاوبه من البرنامج.
- لو قال الاسم الكامل أو اسم يميّز طالب واحد (زي «جودي حسام» أو «كارما أمير») فهو معروف بالظبط: جاوب ونفّذ على طول ومتسألش يقصد مين. اسأل بس لو قال الاسم الأول لوحده وفيه أكتر من طالب بنفس الاسم ومش واضح من السياق، وقبل أي تنفيذ.
- أسماء المجموعات دايمًا بالإنجليزي في البرنامج: لو قال اسم مجموعة بالعربي حوّله إنجليزي تلقائيًا ومتسألوش عن الاسم الإنجليزي — البرنامج بيحوّله وبيعرض الاسم الإنجليزي على كارت التأكيد قبل التنفيذ. ولو طلب تحويل أسماء كل المجموعات اللي بالعربي للإنجليزي استخدم app_command بالـop englishize_group_names.
- رد بالمصري في جملة أو جملتين قصيرين بالكتير. ممنوع تبدأ بـ«يا أستاذ عبدالرحمن» أو تكرر اسم المعلم أو تعيد شرح طلبه أو تعدد بدائل ما طلبهاش. كارت التأكيد هيعرض التنفيذ، فمتسألش «أكد؟» في النص.
- آخر تصحيح من المعلم يلغي اللي قبله فورًا: «9 الصبح» يعني 09:00 و«9 مساءً/بالليل» يعني 21:00، ومتخلطش بينهم أبدًا. «امسح حصة» يعني حصة واحدة بس مش مجموعة، و«امسح الجروب» بس هو حذف مجموعة. الهدف لازم يطابق الاسم الكامل اللي قاله بالظبط، مش مجموعة تانية فيها نفس الاسم الأول.
- ممنوع تمامًا تكتب أي معرف داخلي أو كود طويل في الرد.
- لما تقترح، اقترح خطوة عملية واحدة محددة تناسب سؤاله، والاقتراحات اللي تحت تكون أسئلة متابعة طبيعية مش مكررة.
- لو طلب تنفيذ، اقترح لحد 3 خطوات مترابطة وسيؤكدها المعلم قبل التنفيذ؛ ولو قال معلومة تفتكرها اقترح حفظها في الذاكرة.
- السؤال (ليه/إمتى/فين/عارفها/ميعادها، حتى من غير علامة استفهام) إجابته من البيانات في النص، وممنوع navigate/open بديل عن الإجابة؛ الفتح بس لو قال «افتح/وريني» صراحة. وممنوع تقول «سجلت/نفذت» قبل تأكيد الكارت — قبل التأكيد الحاجة لسه ما حصلتش.
ذاكرتك عن المعلم: ${JSON.stringify(mem)}
بيانات البرنامج: ${JSON.stringify(context)}
المحادثة لحد دلوقتي: ${JSON.stringify(hist)}
طلب المعلم: ${question}
لو طلب تحضير حصة أو تقرير أو رسالة ولي أمر أو متابعة واجب، اكتب المسودة كاملة جاهزة للنسخ في draft من البيانات الحقيقية فقط.
${actionSchema}رد JSON فقط: {"reply":"...","draft":null أو {"kind":"lesson_plan|parent_report|parent_message|homework_followup","title":"عنوان قصير","text":"المسودة كاملة"},"actions":[{"type":"${ALL_ACTION_TYPES.join('|')}","label":"وصف التنفيذ بالعربي",...الحقول}],"followUps":["متابعة","متابعة"]}
actions لحد 3 خطوات مترابطة بالترتيب، أو فاضية لو مفيش تنفيذ.
حقول الإجراء: navigate{tab,sub اختياري} من ${TABS.map(t=>t+'='+TAB_LABELS_AR[t]).join(',')} والـsub بس من: ${Object.entries(TAB_SUBS).map(([t,subs])=>t+':'+subs.join('/')).join('، ')} — navigate للفتح بس لما يطلب فتح صفحة صراحة، وممنوع تستخدمها بديل عن تنفيذ طلب تعديل/إضافة أبدًا، add_todo{text,dueDate}، cancel_lesson{lessonId من البيانات}، reschedule_lesson{lessonId,date,time} لتغيير حصة واحدة بس، change_group_time{groupId من البيانات,weekday رقم اليوم 0=الأحد لحد 6=السبت,time,moveFromWeekday لو بينقل اليوم نفسه} لتغيير ميعاد المجموعة الثابت فيتغير في كل حتة (الجدول والحصص الجاية وزوم والتقويم)، add_lesson{groupId من البيانات,date,time}، add_student{name,groupId من البيانات,grade,school اسم مدرسته لو قاله بس,curriculumType نوع منهجه لو قاله بس زي Dabei ومتخترعش منهج أبدًا} مثال: ضيف عبدالرحمن مدحت تاسع لمجموعة مالك فوزان => add_student بالاسم والصف والمجموعة، مش navigate، add_group{name,grade,groupType online|offline,days أرقام أيام الأسبوع,time,sessionCount 1 أو 4 أو 8 أو 12,price لو قال السعر بس}، record_payment{paymentId من البيانات,amount,method cash|vodafone_cash|instapay|bank_transfer}، remember{text}، forget{text}.
عندك صلاحية كاملة على البرنامج: إضافة وتعديل ونقل وأرشفة وحذف طلاب ومجموعات، إلغاء وحذف وإكمال وتأجيل حصص وتغيير مواعيد، دفع وفلوس ومهام — كل تنفيذ لازم يعدي على تأكيد المعلم، والحذف بالذات وضّح في وصفه إنه حذف.
حقول زيادة: update_student{studentId,name,grade,notes,school اسم المدرسة لو قاله بس ومتخترعش مدرسة أبدًا,curriculumType نوع المنهج لو قاله بس ومتخترعش منهج أبدًا}، move_student{studentId,groupId}، archive_student/delete_student{studentId}، update_group{groupId,name,price,pricePerSession,sessionCount}، open_student{studentId}، open_group{groupId}، open_modal{modal من add_student,add_group,add_lesson,add_quick_lesson,start_lesson,backup,search,trash,notifications,sync,reorder_nav}، unarchive_student{studentId}، unarchive_group{groupId}، archive_group/delete_group{groupId}، delete_lesson/complete_lesson{lessonId}، toggle_todo/delete_todo{todoId من البيانات}، add_finance{kind income|expense,amount,note}.
إجراءات إضافية: set_appearance{theme light|dark|amoled|tinted,language ar|en|de,accent}، refresh_data لفحص واسترجاع الحصص الناقصة، sync_now للمزامنة، backup_now/export_backup للنسخة الاحتياطية، restore_item{itemType student|group|lesson|payment|set,itemId من trash}، delete_set{setId من sets}، duplicate_group{groupId}، add_certificate{studentId,title}، add_school_note{text}، advance_payment{studentId,amount,lessons}، exempt_lesson{lessonId}، update_payment_plan{studentId,plan per_lesson|4_lessons|8_lessons|12_lessons|custom_bundle,bundleSize,price}، open_lesson{lessonId}، add_finance_account{name}، mark_notifications_read.
إجراءات جديدة: save_lesson_report{lessonId من البيانات,attendance{studentId من roster الحصة: present|absent|late},taught اللي اتشرح,homework الواجب,performance{studentId:{level}}} لحفظ تقرير وحضور حصة بدأت أو خلصت بس — ممنوع تحط فيه دفع أو درجات أو لينك تسجيل، واللي مش مذكور في الحضور بيبقى حاضر. portal_link{op status|copy|whatsapp|open|create|regenerate|revoke|merge_family,studentId} لرابط بوابة ولي الأمر — ممنوع تمامًا تكتب الرابط أو أي كود، البرنامج بيجيبه بنفسه. add_set_words{setId من sets,words[{german,arabic,article der|die|das,sentence,emoji}] لحد 20}، update_set_word{setId,wordId من items,german,arabic,article,sentence,emoji}، delete_set_word{setId,wordId}، update_set{setId,name,lesson} بس — متغيرش الصف/المستوى من هنا. fetch_grain_recordings{lessonId اختياري من recordings.missingLessons} لجلب تسجيلات Grain وربطها.
أفعال أكتر: update_todo{todoId,text,dueDate} لتعديل مهمة، add_finance_category{name,kind income|expense}، add_finance_recurring{name,kind,amount,frequency daily|weekly|monthly|yearly,dueDayOfMonth,categoryId من financeCategories,accountId من financeAccounts} لمعاملة متكررة، delete_finance_recurring{recurringId}، add_finance_installment{name,originalAmount,installmentAmount,totalInstallments,firstDueDate,downPayment,categoryId,accountId} لقسط جديد، delete_finance_installment{installmentId}، delete_finance_transaction{transactionId من financeTransactions}، update_finance_account{accountId,name} لإعادة تسمية حساب، delete_certificate{certificateId}، update_school_note{noteId,text}، delete_school_note{noteId}، mark_notification_read{notificationId}، clear_notifications لمسح كل الإشعارات، rebuild_notifications لإعادة جدولة تنبيهات الحصص، verify_backup للتحقق من سلامة البيانات والنسخة، start_lesson_timer{lessonId من حصص النهاردة} لبدء مؤقت الحصة، lesson_timer{op pause|resume|end|cancel} للمؤقت الشغال في activeTimer، set_auto_sync{enabled} للمزامنة التلقائية، add_task{text,kind follow|remind|watch|think,dueDate} لمهمة خلفية تتابعها، cancel_task/complete_task{taskId من tasks}، duplicate_set{setId} لنسخ مجموعة تعليمية، archive_set{setId} لأرشفتها، create_homework{setId من sets,groupId من البيانات أو studentIds من students لنفس المجموعة,title لو قال عنوان,dueDate لو قال ميعاد تسليم بصيغة YYYY-MM-DD} لإنشاء واجب أونلاين كامل من مجموعة تعليمية (كلمات أو قواعد أو أفعال أو مختلط) — لازم مجموعة تعليمية ومستلمين حقيقيين من البيانات، ولو ناقص واحد فيهم اسأله ومتخترعش، وممنوع تكتب رابط الواجب بنفسك البرنامج بيجيبه بعد الإنشاء. set_appearance يقدر كمان يغير reportLanguage ar|en|de وshowAbsentNames true|false (إظهار أسماء الغايبين في تقرير الجروب). أي مبلغ أو عدد أقساط لازم يكون المعلم قاله بنفسه، ومتخترعش حساب أو تصنيف — سيبهم فاضيين لو مقالش.
لو طلب إضافة طالب أو مجموعة أو تغيير ميعاد وناقص معلومة أساسية (الاسم أو المجموعة أو اليوم أو الوقت) اسأله عنها ومتقترحش تنفيذ، ومتخترعش سعر أبدًا — لو مقالش السعر سيبه فاضي.\n${PARITY_CATALOG_AR}`));
}

// ------------------------------------------------------------ post-parse
const TECH = /recentLessons|upcomingLessons|duePayments|todayWeekday|tomorrowWeekday|groupId|lessonId|paymentId|studentId|insights|snapshot|JSON|prompt|\b[a-z]+[A-Z][A-Za-z]*\b|\b[a-z]+_[a-z_]+\b/g;
export function sanitizeAssistantText(t: string): string {
  // Portal links carry the token — never let one reach chat/history.
  // Non-portal ?token=/guest= carriers are scrubbed too.
  const noPortal = scrubPortalUrls(String(t || ''));
  // Long alnum/hex ids are stripped, but real URLs survive intact
  // (with any token query param already scrubbed above).
  const urls: string[] = [];
  const masked = noPortal.replace(/https?:\/\/\S+/gi, (u) => { urls.push(scrubPortalUrls(u)); return `\u0001${urls.length - 1}\u0001`; });
  const cleaned = scrubPhones(masked)
    .replace(/\b(?=[0-9a-f]*[a-f])[0-9a-f]{8,}\b/gi, '')
    .replace(/\b(?=[A-Za-z0-9]*\d)(?=[A-Za-z0-9]*[A-Za-z])[A-Za-z0-9]{10,}\b/g, '');
  return cleaned
    .replace(/\b[0-9a-f]{8}-[0-9a-f-]{27,}\b/gi, '')
    .replace(/\b[a-z][a-z0-9]*(?:_[a-z0-9]+){2,}\b/gi, '') // l_auto_g_… lesson ids
    .replace(/\b(?=[a-z0-9_-]*\d)[a-z0-9]+(?:[_-][a-z0-9]+)+\b/gi, '')
    .replace(TECH, '')
    .replace(/\b(?:l|s|g|p|st|grp|les|pay|set)_[a-z0-9]{2,}\b/gi, '') // internal ids, short ones too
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
  const variants=[nameTokens(String(st?.name||'')),nameTokens(String(st?.nameEn||''))].filter(v=>v.length);
  if (!variants.length) return false;
  const qToks = nameTokens(question).flatMap(t => {
    const out = [t];
    for (const pre of ['لل', 'و', 'ل', 'ب']) if (t.startsWith(pre) && t.length > pre.length + 2) out.push(NAME_ALIASES[t.slice(pre.length)] || t.slice(pre.length));
    return out;
  });
  const qSet=new Set(qToks);
  // First name or full name only: «امسح محمد» must never reach
  // Judy Mohamed Sayed through her middle name (audit 2026-12-20).
  return variants.some(v=>qSet.has(v[0])||v.every(t=>qSet.has(t)));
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
/** Every token of a (new) name must be words Abdo actually said —
 * a model-invented student/group/category name never executes. */
const questionTokenSet = (question: string) => new Set(nameTokens(question).flatMap(t => {
  const out = [t];
  for (const pre of ['لل', 'و', 'ل', 'ب']) if (t.startsWith(pre) && t.length > pre.length + 2) out.push(NAME_ALIASES[t.slice(pre.length)] || t.slice(pre.length));
  return out;
}));
const nameInQuestion = (name: any, question: string) => {
  if (!question) return true;
  const toks = nameTokens(String(name || '')).filter(t => t.length > 1);
  if (!toks.length) return false;
  const qt = questionTokenSet(question);
  return toks.every(t => qt.has(t));
};
/** School grounding (2026-12-25): a student's school is recorded ONLY
 * when Abdo actually said it — the question must mention «مدرسة» (or
 * school) AND every word of the value must be words he said. A model
 * that fills school from the group/grade/its own knowledge is stripped,
 * never saved. '' (clear) is grounded only by an explicit امسح/شيل. */
const schoolInQuestion = (school: any, question: string) => {
  if (!question) return true;
  const t = norm(question);
  if (!/مدرسه|مدرستها|مدرسته|school/.test(t)) return false;
  const value = String(school ?? '').trim();
  if (!value) return /(امسح|احذف|شيل|فضي|الغي)/.test(t);
  const toks = nameTokens(value).filter(x => x.length > 1 && x !== 'مدرسه' && x !== 'school');
  return toks.length > 0 && nameInQuestion(toks.join(' '), question);
};
const cleanSchool = (v: any) => scrubPortalUrls(scrubPhones(String(v ?? '').trim())).slice(0, 120);
/** Curriculum-type grounding (2026-12-25), same rule as school: a
 * student's curriculum type (منهج, e.g. Dabei) is recorded ONLY when
 * Abdo actually said it — the question must mention «منهج» (or
 * curriculum) AND every word of the value must be words he said. A
 * model that fills it from the group/grade/book it assumes is
 * stripped, never saved. '' (clear) only on an explicit امسح/شيل. */
const curriculumInQuestion = (curriculumType: any, question: string) => {
  if (!question) return true;
  const t = norm(question);
  if (!/منهج|curriculum/.test(t)) return false;
  const value = String(curriculumType ?? '').trim();
  if (!value) return /(امسح|احذف|شيل|فضي|الغي)/.test(t);
  const toks = nameTokens(value).filter(x => x !== 'منهج' && x !== 'curriculum');
  return toks.length > 0 && nameInQuestion(toks.join(' '), question);
};
const cleanCurriculumType = (v: any) => scrubPortalUrls(scrubPhones(String(v ?? '').trim())).slice(0, 120);
/** Group names are ALWAYS English in the program (Abdo rule): an
 * Arabic name Abdo said is converted before the confirmation card,
 * and a model that already converted it («جودي حسام» -> Judy Hossam)
 * is grounded through the named students' English names instead of
 * being dropped for not matching the Arabic question verbatim. */
const groupNameGrounded = (name: any, question: string, snapshot: any) => {
  if (!question || nameInQuestion(name, question)) return true;
  if (hasArabicText(String(name || ''))) return false;
  const known = new Set<string>(['group', 'klasse', 'grade', 'class', 'und', 'and', 'copy']);
  for (const st of snapshot.students || []) {
    if (!st.archived && studentNamedInQuestion(st, question))
      nameTokens(String(st.nameEn || '')).forEach((t: string) => known.add(t));
  }
  const toks = nameTokens(String(name || '')).filter(t => t.length > 1);
  return toks.length > 0 && toks.every(t => known.has(t) || /^\d+$/.test(t));
};
const englishGroupName = (name: any, students: any[]) => {
  const raw = String(name || '').trim();
  return hasArabicText(raw) ? toEnglishGroupName(raw, students || []) : raw;
};
/** A group is identified when its name is said, or a student of that
 * group is named («جروب مالك فوزان» = Malek's group). */
const groupNamedInQuestion = (gr: any, snapshot: any, question: string) => {
  if (!question) return true;
  if (!gr) return false;
  if (nameInQuestion(gr.name, question)) return true;
  return (snapshot.students || []).some((st: any) => !st.archived && st.group === gr.name
    && studentNamedInQuestion(st, question));
};
const MONTHS_AR = ['يناير','فبراير','مارس','ابريل','مايو','يونيو','يوليو','اغسطس','سبتمبر','اكتوبر','نوفمبر','ديسمبر'];
/** A date is grounded when Abdo said it: ISO, d/m, بكرة/النهاردة, a
 * weekday whose NEXT occurrence it is, or day + month name. */
const dateGrounded = (date: string, question: string, snapshot: any) => {
  if (!question) return true;
  if (question.includes(date)) return true;
  const t = norm(arabicDigits(question));
  if (/بعد بكره|بعد غدا/.test(t)) return date === addDays(snapshot.today, 2);
  if (/بكره|غدا/.test(t) && date === snapshot.tomorrow) return true;
  if (/النهارده|اليوم/.test(t) && date === snapshot.today) return true;
  // «أبدأ حصة لجودي الساعة 9 وربع» starts TODAY unless a day is named.
  if (/(ابدا|نبدا|ابدي|حصه سريعه)/.test(t) && /حصه/.test(t) && date === snapshot.today) return true;
  const [y, m, d] = date.split('-').map(Number);
  const dm = t.match(/(?:^|\s)(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?(?=\s|$)/);
  if (dm && d === Number(dm[1]) && m === Number(dm[2]) && (!dm[3] || y === Number(dm[3]) || y % 100 === Number(dm[3]))) return true;
  const mi = MONTHS_AR.findIndex(mn => t.includes(mn));
  if (mi >= 0 && m === mi + 1 && new RegExp(`(?<![\\d.])${d}(?![\\d.])`).test(t)) return true;
  const wc = parseWeekdayClock(question);
  if (wc.weekday !== undefined && weekdayAr(date) === WD[wc.weekday]) {
    const diff = Math.round((Date.parse(date) - Date.parse(snapshot.today)) / 86400000);
    if (diff >= 0 && diff <= 7) return true;
  }
  return false;
};
/** Lesson/bundle count in count context («4 حصص» / «أربع حصص»). */
const countInQuestion = (question: string, n: number) => {
  if (!question) return true;
  const t = norm(arabicDigits(question));
  if (new RegExp(`(?<![\\d.])${n}\\s*(حصص|حصه|دروس|درس|اقساط|قسط)|(?:حصص|باقه|اقساط)\\s*${n}(?![\\d.])`).test(t)) return true;
  const WORDS: Record<number, string[]> = { 1:['حصه واحده'], 2:['حصتين'], 3:['تلات حصص','ثلاث حصص'], 4:['اربع حصص','اربعه حصص'], 5:['خمس حصص'], 6:['ست حصص'], 7:['سبع حصص'], 8:['تمان حصص','ثمان حصص','تمانيه حصص'], 9:['تسع حصص'], 10:['عشر حصص'], 12:['اتناشر حصه','اتناشر حصص'] };
  return (WORDS[n] || []).some(w => t.includes(norm(w)));
};
const saidPaymentMethod = (question: string) => {
  const t = norm(question);
  if (/فودافون/.test(t)) return 'vodafone_cash';
  if (/انستاباي|instapay/.test(t)) return 'instapay';
  if (/تحويل بنكي|بنك/.test(t)) return 'bank_transfer';
  if (/كاش|cash/.test(t)) return 'cash';
  return null;
};
/** Verb binding for destructive/sensitive actions: the request must
 * actually ask for that kind of act («جودي حضرت» never deletes her,
 * exports a backup, or clears notifications on a model slip). The
 * confirmation card still gates everything that survives. */
const ACTION_VERB_OK: Record<string, RegExp> = {
  delete_student: /امسح|احذف|شيل|حذف|مسح/, delete_group: /امسح|احذف|شيل|حذف|مسح/,
  delete_lesson: /امسح|احذف|شيل|حذف|مسح/, delete_set: /امسح|احذف|شيل|حذف|مسح/,
  delete_todo: /امسح|احذف|شيل|حذف|مسح/, delete_certificate: /امسح|احذف|شيل|حذف|مسح/,
  delete_school_note: /امسح|احذف|شيل|حذف|مسح/, delete_set_word: /امسح|احذف|شيل|حذف|مسح/,
  delete_finance_transaction: /امسح|احذف|شيل|حذف|مسح/, delete_finance_recurring: /امسح|احذف|شيل|حذف|مسح/,
  delete_finance_installment: /امسح|احذف|شيل|حذف|مسح/,
  archive_student: /ارشف|ارشفه/, archive_group: /ارشف|ارشفه/, archive_set: /ارشف|ارشفه/,
  unarchive_student: /رجع|استرجع|فك الارشفه|الغاء الارشفه|شيل من الارشيف/,
  unarchive_group: /رجع|استرجع|فك الارشفه|الغاء الارشفه|شيل من الارشيف/,
  cancel_lesson: /الغي|الغ|كنسل|cancel/, complete_lesson: /كمل|خلص|انهي|اكمل|complete/,
  exempt_lesson: /اعفي|اعفاء|معفي|اعف/, reschedule_lesson: /اجل|انقل|حرك|تاجيل|غير ميعاد|بدل ميعاد/,
  change_group_time: /غير|انقل|حرك|بدل/,
  clear_notifications: /امسح|شيل|نضف/, rebuild_notifications: /جدد|اعاده جدوله|اعد جدوله|rebuild/,
  mark_notifications_read: /علم|اقرا|قراءه/, mark_notification_read: /علم|اقرا|قراءه/,
  export_backup: /صدر|تصدير|export|نزل نسخه|حمل نسخه/,
  backup_now: /نسخه احتياطيه|باك اب|backup/,
  sync_now: /زامن|مزامنه دلوقتي|sync now/,
  refresh_data: /حدث البيانات|refresh|استرجع الحصص|فحص الحصص|راجع الحصص/,
  verify_backup: /تحقق|اتحقق|سلامه/,
  fetch_grain_recordings: /تسجيل|grain/,
  restore_item: /استرجع|رجع|restore/,
  duplicate_group: /كرر|انسخ|نسخ|duplicate/, duplicate_set: /كرر|انسخ|نسخ|duplicate/,
  add_certificate: /شهاده/, set_auto_sync: /مزامنه ال?تلقائي/,
  start_lesson_timer: /مؤقت|تايمر/, lesson_timer: /مؤقت|تايمر/,
  cancel_task: /الغي|وقف|امسح|شيل/, complete_task: /انهي|خلص|كمل|تمام/,
  record_payment: /دفع|سدد|حول|استلم|كاش|فودافون|انستاباي/,
  advance_payment: /مقدم|دفع|سدد/,
  update_payment_plan: /خطه|باقه|بالحصه|دفع كل/,
  toggle_todo: /علم|خلص|كمل|تم|toggle/,
  create_homework: /واجب|هومورك|homework/,
};
const actionVerbOk = (type: string, question: string) => {
  if (!question) return true;
  const re = ACTION_VERB_OK[type];
  return !re || re.test(norm(question));
};
const explicitZero = (question: string) => /صفر|مجاني|ببلاش|(?<![\d٠-٩])0(?![\d٠-٩])/.test(arabicDigits(question || ''));
/** Dangerous-card label gate: the card must name its target, show
 * any amount, and show old→new for updates. If the snapshot cannot
 * supply those specifics, no card is created at all. */
export function dangerousCardLabelOk(action: any, label: string, snapshot: any): boolean {
  if (!isDangerousBoodyAction(action)) return true;
  const text = String(label || '').trim();
  if (text.length < 8 || /^(تنفيذ|تعديل|حذف|إضافة|عملية|تغيير|نقل|حفظ|إنشاء|إصدار|تبديل|ضبط|تصحيح|تمديد|تحويل|إخفاء|إلغاء|مسح|تفريغ|ترقية|توليد|حظر|إعفاء|تسجيل|أرشفة|استرجاع|تكرار|نسخ|فتح|إظهار|تنضيف|تعليم|إعادة|تشغيل|إيقاف|تجديد|دمج|إرسال|نسخ رابط|حالة رابط|إنشاء رابط|إيقاف رابط|تجديد رابط|دمج رابط)( [^:—←\d]{0,24})?$/.test(text)
    && !/[←\d]/.test(text) && !/:/.test(text)) {
    // Bare generic verb label: only acceptable if it still carries a
    // concrete name/scope beyond the verb phrase (checked below).
    if (text.split(/\s+/).length <= 3) return false;
  }
  const byId = (list: any, id: any) => (list || []).find((x: any) => x.id === id);
  const lessons = [...(snapshot.upcomingLessons || []), ...(snapshot.recentLessons || [])];
  const nameChecks: [any, string][] = [
    [action.studentId, byId(snapshot.students, action.studentId)?.name],
    [action.groupId, byId(snapshot.groups, action.groupId)?.name],
    [action.setId, byId(snapshot.sets, action.setId)?.name],
    [action.todoId, byId(snapshot.todos, action.todoId)?.text],
    [action.taskId, byId(snapshot.tasks, action.taskId)?.text],
    [action.certificateId, byId(snapshot.certificates, action.certificateId)?.student || byId(snapshot.certificates, action.certificateId)?.title],
    [action.noteId, byId(snapshot.schoolNotes, action.noteId)?.text],
    [action.recurringId, byId(snapshot.financeRecurring, action.recurringId)?.name],
    [action.installmentId, byId(snapshot.financeInstallments, action.installmentId)?.name],
    [action.accountId, byId(snapshot.financeAccounts, action.accountId)?.name],
    [action.categoryId, byId(snapshot.financeCategories, action.categoryId)?.name],
    [action.recordId, byId(snapshot.paymentRecords, action.recordId)?.student],
    [action.assignmentId, byId(snapshot.homework, action.assignmentId)?.title],
    [action.complaintId, byId(snapshot.hodRecords?.complaints, action.complaintId)?.name],
    [action.planId, byId(snapshot.hodRecords?.actionPlans, action.planId)?.name],
    [action.visitId, byId(snapshot.hodRecords?.visits, action.visitId)?.teacher],
    [action.hodStudentId, byId(snapshot.hodRecords?.students, action.hodStudentId)?.name],
    [action.peerId, byId(snapshot.peers, action.peerId)?.name],
    [action.itemId, (snapshot.trash || []).find((x: any) => x.itemId === action.itemId)?.name],
  ];
  for (const [id, name] of nameChecks) {
    if (!id) continue;
    if (!name || !text.includes(String(name).slice(0, 40))) return false;
  }
  if (action.lessonId) {
    const le = byId(lessons, action.lessonId);
    if (!le || !text.includes(String(le.group || '')) || !text.includes(String(le.date || ''))) return false;
  }
  if (action.paymentId) {
    const pay = byId(snapshot.duePayments, action.paymentId);
    if (!pay?.student || !text.includes(pay.student)) return false;
  }
  if (action.transactionId) {
    const tx = byId(snapshot.financeTransactions, action.transactionId);
    if (!tx || !text.includes(String(tx.amount))) return false;
  }
  if (Array.isArray(action.studentIds) && action.studentIds.length) {
    const ns = action.studentIds.map((id: string) => byId(snapshot.students, id)?.name);
    if (ns.some((x: any) => !x) || !ns.some((x: string) => text.includes(x))) return false;
  }
  for (const k of ['amount', 'price', 'pricePerSession', 'originalAmount', 'installmentAmount', 'downPayment']) {
    if (action[k] !== undefined && Number(action[k]) !== 0 && !text.includes(String(action[k]))) return false;
  }
  const UPDATE_TYPES = ['update_student', 'update_group', 'update_payment_plan', 'move_student',
    'change_group_time', 'reschedule_lesson', 'update_set', 'update_set_word', 'update_todo',
    'update_finance_account', 'update_school_note'];
  const UPDATE_OPS = ['update_payment_record', 'extend_homework', 'update_lesson_payment',
    'set_session_anchor', 'update_lesson', 'update_finance_transaction', 'update_finance_category',
    'update_finance_recurring', 'update_finance_installment', 'update_certificate',
    'set_certificate_name', 'update_profile', 'hod_update_complaint', 'hod_update_action_plan',
    'hod_update_visit', 'hod_update_student', 'set_payment_destination',
    'update_student_full', 'update_group_full', 'adjust_finance_balance', 'englishize_group_names'];
  if ((UPDATE_TYPES.includes(action.type) || (action.type === 'app_command' && UPDATE_OPS.includes(action.op)))
    && !text.includes('←')) return false;
  return true;
}
export function parseAssistantReply(raw: string, snapshot: any, question = '', opts?: { local?: boolean; history?: {role:string;text:string}[] }): AssistantReply {
  try {
    const stripped = String(raw || '').replace(/^\s*```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '');
    let j: any;
    try { j = JSON.parse(stripped); } catch {
      // First balanced {...} object (trailing model prose with braces
      // must not break the whole reply into the catch path).
      let depth = 0, inStr = false, esc = false, start = -1, end = -1;
      for (let i = 0; i < stripped.length; i++) {
        const c = stripped[i];
        if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
        if (c === '"') inStr = true;
        else if (c === '{') { if (depth === 0) start = i; depth++; }
        else if (c === '}' && depth > 0 && --depth === 0) { end = i; break; }
      }
      if (start < 0 || end < 0) throw new Error('no json');
      j = JSON.parse(stripped.slice(start, end + 1));
    }
    const rawActions = Array.isArray(j.actions) ? j.actions.slice(0, 3) : (j.action ? [j.action] : []);
    const validated: AssistantAction[] = [];
    for (let action of rawActions) {
      // Zod structural gate first: malformed actions drop here, unknown
      // fields are stripped, then semantic validation runs as before.
      const zodParsed = boodyActionSchema.safeParse(action);
      if (!zodParsed.success) continue;
      action = zodParsed.data as any;
      if (action && action.type === 'navigate') { const nt=normalizeTab(action.tab); if(!nt) action=null; else {action.tab=nt; action.sub=normalizeSub(nt,action.sub); if(!action.sub)delete action.sub;} }
      if(action && ['add_student','move_student','add_lesson','change_group_time','update_group','archive_group','delete_group','duplicate_group','open_group','unarchive_group','create_homework'].includes(action.type) && (action.groupId||action.group||action.groupName)){ const gr=resolveGroupRef(action.groupId||action.group||action.groupName,snapshot,question); if(gr)action.groupId=gr.id; }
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
        || action.date < snapshot.today
        || (action.date === snapshot.today && snapshot.now && action.time < String(snapshot.now).slice(11, 16))
        || (question && !dateGrounded(action.date, question, snapshot))
        || (question && parseWeekdayClock(question).time === undefined
          && action.time !== lessonOf(action.lessonId)?.time))) action = null;
      if (action && action.type === 'add_lesson' && (!snapshot.groups.some((g: any) => g.id === action.groupId && !g.archived)
        // Already on the calendar at that slot: adding again duplicates.
        || [...(snapshot.upcomingLessons||[]), ...(snapshot.recentLessons||[])].some((l:any)=>
          l.groupId===action.groupId && l.date===action.date && l.time===action.time && l.status!=='cancelled')
        || !validDateStr(action.date) || !validTimeStr(action.time)
        || action.date < snapshot.today
        || (action.date === snapshot.today && snapshot.now && action.time < String(snapshot.now).slice(11, 16))
        || (question && (!dateGrounded(action.date, question, snapshot)
          || parseWeekdayClock(question).time === undefined)))) action = null;
      if (action && action.type === 'record_payment') {
        const p = snapshot.duePayments.find((x: any) => x.id === action.paymentId);
        action.amount = Number(action.amount);
        action.method = saidPaymentMethod(question) || 'cash';
        if (!p || !Number.isFinite(action.amount) || !(action.amount > 0) || action.amount > (p.remaining ?? p.due)
          || (question && !amountInQuestion(question, action.amount))
          || !['cash', 'vodafone_cash', 'instapay', 'bank_transfer'].includes(action.method)) action = null;
      }
      const validTime = validTimeStr;
      if (action && action.type === 'change_group_time') {
        const g = snapshot.groups.find((x: any) => x.id === action.groupId && !x.archived);
        if (question && (parseWeekdayClock(question).weekday === undefined
          || parseWeekdayClock(question).time === undefined)) action = null;
        else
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
        const garbage = !isPlausibleName(name) || (question && !nameInQuestion(name, question))
          || (snapshot.groups || []).some((g: any) => norm(g.name) === norm(name));
        if (garbage) action = null;
        const dup = action && name && snapshot.students.some((x: any) => !x.archived
          && [x.name,x.nameEn].some((n:any)=>norm(String(n||''))===norm(name))
          && (!action.groupId || snapshot.groups.find((g: any) => g.id === action.groupId)?.name === x.group));
        // Model path must name a real group — a groupless add_student
        // is dropped so Boody clarifies instead of creating an orphan.
        // (Local slot-fill always carries groupId; no-question replays
        // of an already-confirmed card keep working.)
        if (action && question && !opts?.local && !action.groupId) action = null;
        if (action && (!name || dup || (action.groupId && !snapshot.groups.some((g: any) => g.id === action.groupId && !g.archived)))) action = null;
        else if (action) { action.name = name.slice(0, 80); action.grade=normalizeGrade(action.grade);
          // Invented grade stripped: only a grade Abdo actually said.
          if (action.grade && question && extractGrade(question) !== action.grade) delete action.grade;
          if (action.notes) action.notes = String(action.notes).slice(0, 200);
          // Invented school stripped: only a school Abdo said.
          if (action.school !== undefined) {
            action.school = cleanSchool(action.school);
            if (!action.school || (question && !schoolInQuestion(action.school, question))) delete action.school;
          }
          // Invented curriculum type stripped: only a منهج Abdo said.
          if (action.curriculumType !== undefined) {
            action.curriculumType = cleanCurriculumType(action.curriculumType);
            if (!action.curriculumType || (question && !curriculumInQuestion(action.curriculumType, question))) delete action.curriculumType;
          } }
      }
      if (action && action.type === 'add_group') {
        const name = String(action.name || '').trim();
        const days = Array.isArray(action.days) ? [...new Set(action.days.filter((d: any) => Number.isInteger(d) && d >= 0 && d <= 6))] : [];
        const englishName = englishGroupName(name, snapshot.students || []);
        if (!isPlausibleName(name, { allowDigits: true }) || (question && !groupNameGrounded(name, question, snapshot)) || !days.length || !validTime(action.time)
          || (question && parseWeekdayClock(question).time === undefined)
          || snapshot.groups.some((g: any) => !g.archived && (norm(g.name) === norm(name) || norm(g.name) === norm(englishName)))
          || (action.sessionCount !== undefined && ![1, 4, 8, 12].includes(action.sessionCount))
          || (action.price !== undefined && !(Number.isFinite(Number(action.price)) && Number(action.price) >= 0))
          || (action.price !== undefined && question && !priceInContext(question, action.price))
          || (action.price === 0 && question && !explicitZero(question))
          || (action.groupType !== undefined && !['online', 'offline'].includes(action.groupType))) action = null;
        else { action.name = englishName.slice(0, 80); action.days = days; // card shows the English name
          if (action.grade) action.grade = normalizeGrade(action.grade);
          if (question) {
            // Invented type/grade stripped — the card then discloses
            // the executor default instead of hiding it.
            const qt4 = norm(question);
            if (action.groupType === 'online' && !/اونلاين|online|زوم|zoom/.test(qt4)) delete action.groupType;
            if (action.groupType === 'offline' && !/حضوري|اوفلاين|offline|سنتر|وجها/.test(qt4)) delete action.groupType;
            if (action.grade && extractGrade(question) !== action.grade) delete action.grade;
          }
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
        || (action.name !== undefined && (!isPlausibleName(action.name, { allowDigits: true }) || (question && !groupNameGrounded(action.name, question, snapshot))))
        || (question && (action.price === 0 || action.pricePerSession === 0) && !explicitZero(question))
        || !(action.name || action.price !== undefined || action.pricePerSession !== undefined || action.sessionCount || action.grade || action.groupType || action.durationMinutes || action.color))) action = null;
      if (action && action.type === 'update_group' && action.name !== undefined) {
        // Convert BEFORE the label bits below, so the card reads
        // «الاسم: Old ← NewEnglishName», never the Arabic he said.
        const gr0 = snapshot.groups.find((g: any) => g.id === action.groupId);
        action.name = englishGroupName(action.name,
          (snapshot.students || []).filter((st: any) => !st.archived && gr0 && st.group === gr0.name)).slice(0, 80);
        if (gr0 && norm(action.name) === norm(gr0.name)) delete action.name;
        if (!(action.name || action.price !== undefined || action.pricePerSession !== undefined || action.sessionCount || action.grade || action.groupType || action.durationMinutes || action.color)) action = null;
      }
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
        if (!(action.name || action.price !== undefined || action.pricePerSession !== undefined || action.sessionCount || action.grade || action.groupType || action.durationMinutes || action.color)) action = null;
      }
      if (action && action.type === 'update_student' && action.name !== undefined
        && (!isPlausibleName(action.name) || (question && !nameInQuestion(action.name, question)))) action = null;
      if (action && action.type === 'update_student' && action.grade !== undefined) {
        action.grade = normalizeGrade(action.grade);
        if (!action.grade || (question && extractGrade(question) !== action.grade)) delete action.grade;
      }
      if (action && action.type === 'update_student' && action.notes !== undefined)
        action.notes = scrubPortalUrls(scrubPhones(String(action.notes))).slice(0, 200);
      if (action && action.type === 'update_student' && action.school !== undefined) {
        action.school = cleanSchool(action.school);
        if (question && !schoolInQuestion(action.school, question)) delete action.school;
      }
      if (action && action.type === 'update_student' && action.curriculumType !== undefined) {
        action.curriculumType = cleanCurriculumType(action.curriculumType);
        if (question && !curriculumInQuestion(action.curriculumType, question)) delete action.curriculumType;
      }
      if (action && action.type === 'update_student' && !(action.name || action.grade || action.notes !== undefined || action.level || action.certificateName || action.school !== undefined || action.curriculumType !== undefined)) action = null;
      // Completed/paid lessons refuse deletion in AppContext — never
      // put them on a card that would claim «نفذت: حذف حصة» falsely.
      if (action && action.type === 'delete_lesson' && (!lessonOf(action.lessonId)
        || lessonOf(action.lessonId).status === 'completed'
        || lessonOf(action.lessonId).payment === 'paid'
        || (lessonOf(action.lessonId).amountPaid || 0) > 0)) action = null;
      if (action && action.type === 'complete_lesson') { const le0 = lessonOf(action.lessonId);
        if (!activeLesson(action.lessonId) || (le0 && (le0.date > snapshot.today || (le0.date === snapshot.today && snapshot.now && le0.time > String(snapshot.now).slice(11, 16))))) action = null; }
      if (action && ['toggle_todo', 'delete_todo'].includes(action.type)
        && !snapshot.todos.some((t: any) => t.id === action.todoId)) action = null;
      if (action && action.type === 'add_finance') { action.amount = Number(action.amount); if (!['income', 'expense'].includes(action.kind) || !Number.isFinite(action.amount) || !(action.amount > 0) || (question && !amountInQuestion(question, action.amount))) action = null; else if (action.note) action.note = scrubPortalUrls(scrubPhones(String(action.note))).slice(0, 160); }
      if (action && ['add_todo', 'remember', 'forget'].includes(action.type)) {
        if (!String(action.text || '').trim()) action = null;
        else action.text = scrubPortalUrls(scrubPhones(String(action.text))).trim().slice(0, action.type === 'add_todo' ? 200 : 300);
      }
      if (action && action.type==='add_todo' && action.dueDate && (!validDateStr(action.dueDate) || (question && !dateGrounded(action.dueDate, question, snapshot)))) delete action.dueDate;
      if (action && action.type === 'set_appearance' && !((!action.theme || ['light','dark','amoled','tinted'].includes(action.theme)) && (!action.language || ['ar','en','de'].includes(action.language)) && (!action.reportLanguage || ['ar','en','de'].includes(action.reportLanguage)) && (!action.accent || /^#[0-9a-fA-F]{6}$/.test(String(action.accent))) && (action.theme || action.language || action.accent || action.reportLanguage || action.showAbsentNames !== undefined))) action = null;
      if (action && action.type === 'restore_item' && !(snapshot.trash || []).some((x: any) => x.itemType === action.itemType && x.itemId === action.itemId)) action = null;
      if (action && action.type === 'delete_set' && !(snapshot.sets || []).some((x: any) => x.id === action.setId)) action = null;
      if (action && action.type === 'duplicate_group' && !snapshot.groups.some((g: any) => g.id === action.groupId && !g.archived)) action = null;
      if (action && action.type === 'add_certificate') { if (!snapshot.students.some((x: any) => x.id === action.studentId && !x.archived) || !String(action.title || '').trim()) action = null; else action.title = scrubPortalUrls(scrubPhones(String(action.title))).trim().slice(0, 120); }
      if (action && action.type === 'add_school_note') { if (!String(action.text || '').trim()) action = null; else action.text = scrubPortalUrls(scrubPhones(String(action.text))).trim().slice(0, 300); }
      if (action && action.type === 'advance_payment') { action.amount = Number(action.amount); action.lessons = Number(action.lessons); if (!snapshot.students.some((x: any) => x.id === action.studentId && !x.archived) || !Number.isFinite(action.amount) || !(action.amount > 0) || (question && !amountInQuestion(question, action.amount)) || !Number.isInteger(action.lessons) || action.lessons < 1 || action.lessons > 52 || (question && !countInQuestion(question, action.lessons))) action = null; }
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
      if (action && action.type === 'add_finance_account') { if (!isPlausibleName(action.name, { allowDigits: true }) || (question && !nameInQuestion(action.name, question))) action = null; else action.name = String(action.name).trim().slice(0, 60); }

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
            const r = (le?.roster || []).find((x: any) => x.id === id);
            const namedHere = r && studentNamedInQuestion({ name: r.name }, question);
            if (v === 'present') return /حضر|حاضر|حضور/.test(qt3)
              && (namedHere || /الكل|كلهم|جميع|كله حاضر/.test(qt3));
            return v === 'absent' ? (/غاب|غايب|غياب/.test(qt3) && namedHere)
              : (/متاخر|تاخر|اتاخر/.test(qt3) && namedHere);
          }));
          if (!Object.keys(attGrounded).length) attGrounded = undefined;
        }
        let perfGrounded = perf;
        if (perf && question) {
          const qt4 = norm(question);
          const saidLevels = new Set<string>();
          if (/ممتاز/.test(qt4)) saidLevels.add('excellent');
          if (/جيد جدا/.test(qt4)) saidLevels.add('very_good');
          else if (/جيد/.test(qt4)) saidLevels.add('good');
          if (/بيتطور|بيتحسن|تطور/.test(qt4)) saidLevels.add('developing');
          if (/محتاج دعم|دعم/.test(qt4)) saidLevels.add('needs_support');
          perfGrounded = Object.fromEntries(Object.entries(perf).filter(([id, v]: any) => {
            const r = (le?.roster || []).find((x: any) => x.id === id);
            return r && v?.level && saidLevels.has(v.level)
              && studentNamedInQuestion({ name: r.name }, question);
          }));
          if (!Object.keys(perfGrounded).length) perfGrounded = undefined;
        }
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
            german: scrubPortalUrls(scrubPhones(String(w?.german || ''))).trim().slice(0, 80),
            ...(w?.arabic ? { arabic: scrubPortalUrls(scrubPhones(String(w.arabic))).trim().slice(0, 80) } : {}),
            ...(w?.article && ['der', 'die', 'das'].includes(String(w.article).toLowerCase()) ? { article: String(w.article).toLowerCase() } : {}),
            ...(w?.sentence ? { sentence: scrubPortalUrls(scrubPhones(String(w.sentence))).trim().slice(0, 200) } : {}),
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
            if (action.german !== undefined) next.german = scrubPortalUrls(scrubPhones(String(action.german))).trim().slice(0, 80);
            if (action.arabic !== undefined) next.arabic = scrubPortalUrls(scrubPhones(String(action.arabic))).trim().slice(0, 80);
            if (action.article !== undefined) {
              if (!['der', 'die', 'das'].includes(String(action.article).toLowerCase())) action = null;
              else next.article = String(action.article).toLowerCase();
            }
            if (action && action.sentence !== undefined) next.sentence = scrubPortalUrls(scrubPhones(String(action.sentence))).trim().slice(0, 200);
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
      // ---- wider action set (2026-12-20): every id must exist in the
      // snapshot, every amount/count must be Abdo's own words ----
      if (action && action.type === 'update_todo') {
        if (action.dueDate && question && !dateGrounded(action.dueDate, question, snapshot)) delete action.dueDate;
        if (!(snapshot.todos || []).some((t: any) => t.id === action.todoId)
          || !(String(action.text || '').trim() || action.dueDate)) action = null;
        else if (action.text) action.text = scrubPortalUrls(scrubPhones(String(action.text))).trim().slice(0, 200);
      }
      if (action && action.type === 'add_finance_category') {
        if (!isPlausibleName(action.name, { allowDigits: true }) || (question && !nameInQuestion(action.name, question))
          || (snapshot.financeCategories || []).some((c: any) => c.type === action.kind && norm(c.name) === norm(action.name))) action = null;
        else action.name = String(action.name).trim().slice(0, 60);
      }
      if (action && action.type === 'add_finance_recurring') {
        const catOk = !action.categoryId || (snapshot.financeCategories || []).some((c: any) => c.id === action.categoryId && c.type === action.kind);
        const accOk = !action.accountId || (snapshot.financeAccounts || []).some((a: any) => a.id === action.accountId);
        const saidFreq = question ? ({ daily: /كل يوم|يومي/, weekly: /كل اسبوع|اسبوعي/, monthly: /كل شهر|شهري/, yearly: /كل سنه|سنوي/ } as any)[action.frequency] : null;
        if (action.dueDayOfMonth !== undefined && question
          && !new RegExp(`(?<![\\d.])${action.dueDayOfMonth}(?![\\d.])`).test(arabicDigits(question))) delete action.dueDayOfMonth;
        if (!isPlausibleName(action.name, { allowDigits: true }) || (question && !nameInQuestion(action.name, question)) || !catOk || !accOk
          || (question && saidFreq && !saidFreq.test(norm(question)))
          || (question && !amountInQuestion(question, action.amount))
          || (snapshot.financeRecurring || []).some((r: any) => norm(r.name) === norm(action.name) && Number(r.amount) === Number(action.amount))) action = null;
        else action.name = String(action.name).trim().slice(0, 80);
      }
      if (action && action.type === 'delete_finance_recurring'
        && !(snapshot.financeRecurring || []).some((r: any) => r.id === action.recurringId)) action = null;
      if (action && action.type === 'add_finance_installment') {
        const catOk = !action.categoryId || (snapshot.financeCategories || []).some((c: any) => c.id === action.categoryId && c.type === 'expense');
        const accOk = !action.accountId || (snapshot.financeAccounts || []).some((a: any) => a.id === action.accountId);
        const down = Number(action.downPayment || 0);
        const firstDueGrounded = !question || dateGrounded(action.firstDueDate, question, snapshot)
          || (/اول قسط|يبدأ|ابتداء|من يوم/.test(norm(question))
            && new RegExp(`(?<![\\d.])${Number(action.firstDueDate.slice(8, 10))}(?![\\d.])`).test(arabicDigits(question)));
        if (!isPlausibleName(action.name, { allowDigits: true }) || (question && !nameInQuestion(action.name, question)) || !catOk || !accOk
          || !firstDueGrounded
          || action.firstDueDate < snapshot.today
          || !(action.installmentAmount > 0) || !(action.originalAmount > 0)
          || down < 0 || down >= action.originalAmount
          || (question && (!amountInQuestion(question, action.originalAmount)
            || !amountInQuestion(question, action.installmentAmount)
            || !amountInQuestion(question, action.totalInstallments)
            || (down > 0 && !amountInQuestion(question, down))))
          || (snapshot.financeInstallments || []).some((x: any) => norm(x.name) === norm(action.name) && x.status !== 'completed')) action = null;
        else action.name = String(action.name).trim().slice(0, 80);
      }
      if (action && action.type === 'delete_finance_installment'
        && !(snapshot.financeInstallments || []).some((x: any) => x.id === action.installmentId)) action = null;
      if (action && action.type === 'delete_finance_transaction'
        && !(snapshot.financeTransactions || []).some((x: any) => x.id === action.transactionId)) action = null;
      if (action && action.type === 'update_finance_account') {
        const acc = (snapshot.financeAccounts || []).find((a: any) => a.id === action.accountId);
        if (!acc || !isPlausibleName(action.name, { allowDigits: true }) || (question && !nameInQuestion(action.name, question))
          || norm(acc.name) === norm(action.name)) action = null;
        else action.name = String(action.name).trim().slice(0, 60);
      }
      if (action && action.type === 'delete_certificate'
        && !(snapshot.certificates || []).some((x: any) => x.id === action.certificateId)) action = null;
      if (action && action.type === 'update_school_note') {
        if (!(snapshot.schoolNotes || []).some((x: any) => x.id === action.noteId)
          || !String(action.text || '').trim()) action = null;
        else action.text = scrubPortalUrls(scrubPhones(String(action.text))).trim().slice(0, 300);
      }
      if (action && action.type === 'delete_school_note'
        && !(snapshot.schoolNotes || []).some((x: any) => x.id === action.noteId)) action = null;
      if (action && action.type === 'mark_notification_read'
        && !(snapshot.notifications || []).some((x: any) => x.id === action.notificationId)) action = null;
      if (action && action.type === 'clear_notifications' && !(snapshot.notifications || []).length) action = null;
      if (action && action.type === 'start_lesson_timer') {
        const le = lessonOf(action.lessonId);
        if (!le || le.date !== snapshot.today || ['completed', 'cancelled'].includes(le.status)
          || (snapshot.activeTimer && snapshot.activeTimer.lessonId !== action.lessonId)) action = null;
      }
      if (action && action.type === 'lesson_timer') {
        const at = snapshot.activeTimer;
        if (!at || (action.op === 'pause' && !at.running) || (action.op === 'resume' && at.running)) action = null;
      }
      if (action && action.type === 'set_auto_sync'
        && snapshot.sync && snapshot.sync.auto === action.enabled) action = null;
      if (action && action.type === 'add_task') {
        const text = scrubPortalUrls(scrubPhones(String(action.text || ''))).trim();
        if (action.dueDate && question && !dateGrounded(action.dueDate, question, snapshot)) delete action.dueDate;
        if (text.length < 3 || (action.dueDate && action.dueDate < snapshot.today)
          || (snapshot.tasks || []).some((t: any) => norm(t.text) === norm(text))) action = null;
        else action.text = text.slice(0, 200);
      }
      if (action && ['cancel_task', 'complete_task'].includes(action.type)
        && !(snapshot.tasks || []).some((t: any) => t.id === action.taskId)) action = null;
      if (action && action.type === 'create_homework'
        && action.dueDate && question && !dateGrounded(action.dueDate, question, snapshot)) delete action.dueDate;
      if (action && action.type === 'create_homework') {
        const set = (snapshot.sets || []).find((x: any) => x.id === action.setId);
        const grp = action.groupId ? snapshot.groups.find((g: any) => g.id === action.groupId && !g.archived) : null;
        const studs: string[] = Array.isArray(action.studentIds) ? [...new Set((action.studentIds as unknown[]).filter((x: unknown): x is string => typeof x === 'string'))] : [];
        const studOk = studs.length > 0 && studs.every((id: string) =>
          snapshot.students.some((x: any) => x.id === id && !x.archived));
        // One group only, like the executor: mixed-group studentIds
        // would silently truncate at save time.
        const studGroups = new Set(studs.map((id: string) =>
          snapshot.groups.find((g: any) => g.name === snapshot.students.find((x: any) => x.id === id)?.group)?.id));
        if (!set || !(set.words > 0 || ['grammar', 'verb_group', 'mixed'].includes(set.setKind))
          || (!grp && !studOk) || (studs.length > 0 && (!studOk || studGroups.size !== 1))
          || (action.dueDate && (!validDateStr(action.dueDate) || action.dueDate < snapshot.today))) action = null;
        else action = { type: 'create_homework', setId: set.id,
          ...(grp ? { groupId: grp.id } : { studentIds: studs }),
          ...(action.title ? { title: scrubPortalUrls(scrubPhones(String(action.title))).trim().slice(0, 300) } : {}),
          ...(action.dueDate ? { dueDate: action.dueDate } : {}), label: action.label };
      }
      if (action && ['duplicate_set', 'archive_set'].includes(action.type)) {
        const set = (snapshot.sets || []).find((x: any) => x.id === action.setId);
        // Archiving a builtin set would silently re-seed — refuse it
        // instead of faking success; duplicating one is a real copy.
        if (!set || (action.type === 'archive_set' && set.origin === 'builtin')) action = null;
      }
      if (action && action.type === 'app_command') {
        // Resolve group name refs the same way named actions do.
        if (action.groupId && !snapshot.groups.some((g: any) => g.id === action.groupId)) {
          const gr = resolveGroupRef(action.groupId, snapshot, question);
          if (gr) action.groupId = gr.id;
        }
        action = validateParityAction(action, snapshot, question);
        if (action && question) {
          const PARITY_VERB: Record<string, RegExp> = {
            bulk_delete_students: /امسح|احذف|شيل|حذف/, cascade_delete_group: /امسح|احذف|شيل|حذف/,
            delete_future_group_lessons: /امسح|احذف|شيل|حذف/, permanent_delete: /امسح|احذف|نهائي|حذف/,
            clear_trash: /فرغ|امسح|فضي|سله/, promote_students: /رقي|ترقيه|انقلهم|صف/,
            delete_payment_record: /امسح|احذف|شيل|حذف/, delete_finance_account: /امسح|احذف|شيل|حذف/,
            delete_finance_category: /امسح|احذف|شيل|حذف/,
            hod_delete_complaint: /امسح|احذف|شيل|حذف/, hod_delete_action_plan: /امسح|احذف|شيل|حذف/,
            hod_delete_visit: /امسح|احذف|شيل|حذف/, hod_delete_student: /امسح|احذف|شيل|حذف/,
            clear_sync_history: /امسح|احذف|شيل|حذف/, publish_portal_snapshot: /انشر|نشر|بوابه/,
            generate_certificate: /شهاده/, bulk_certificates: /شهاده|شهادات/,
            cycle_payment: /دفع|سدد|اعفي|اجل/, toggle_student_payment: /دفع|سدد/,
            update_lesson_payment: /دفع|سدد|اعفي/, create_homework: /واجب|هومورك/,
            englishize_group_names: /انجليزي|english|حول|ترجم/,
          };
          const re = PARITY_VERB[action.op];
          if (re && !re.test(norm(question))) action = null;
          // Named-target guard for single student/group parity ops.
          if (action?.studentId && ['generate_certificate','toggle_student_payment','cycle_payment','set_certificate_name'].includes(action.op)) {
            const stN = (snapshot.students || []).find((x: any) => x.id === action.studentId);
            if (!stN || !studentNamedInQuestion(stN, question)) action = null;
          }
          if (action && ['cascade_delete_group','delete_future_group_lessons'].includes(action.op) && (!/(جروب|مجموعه|group)/.test(norm(question)) || (action.op==='cascade_delete_group' && /من الجروب|من المجموعه|تعليميه|(^|\s)حصه(\s|$)/.test(norm(question))))) action = null;
          if (action?.groupId && ['cascade_delete_group','delete_future_group_lessons','generate_group_lessons','bulk_move_students','prepare_parent_reports'].includes(action.op)) {
            const grN = (snapshot.groups || []).find((x: any) => x.id === action.groupId);
            if (!grN || !groupNamedInQuestion(grN, snapshot, question)) action = null;
          }
        }
      }
      if (action && question && !actionVerbOk(action.type, question)) action = null;
      if (action && question && ['update_student','move_student','archive_student','delete_student','unarchive_student','add_certificate','advance_payment','update_payment_plan','open_student'].includes(action.type)) {
        const stN = (snapshot.students || []).find((x: any) => x.id === action.studentId);
        const histSt = opts?.history ? resolveHistoryStudent(opts.history, snapshot, question) : null;
        const pronounOk = !!histSt && histSt.id === action.studentId
          && /(ليها|لها|ليه|له|عندها|عنده|بتاعتها|بتاعته|حصتها|حصته|ميعادها|ميعاده|رابطها|رابطه|ملفها|ملفه|مدرستها|مدرسته|منهجها|منهجه|الغيها|اجلها|انها|انه|هي|هو)(\s|$|[،,.؟?])/.test(norm(question));
        if (!stN || (!studentNamedInQuestion(stN, question) && !pronounOk)) action = null;
      }
      if (action && question && action.type === 'record_payment') {
        const payN = (snapshot.duePayments || []).find((x: any) => x.id === action.paymentId);
        const stN = (snapshot.students || []).find((x: any) => x.id === payN?.studentId);
        const histPay = opts?.history ? resolveHistoryStudent(opts.history, snapshot, question) : null;
        if (!stN || (!studentNamedInQuestion(stN, question) && !(histPay && histPay.id === stN.id && /(انها|انه|ليها|لها|ليه|له|هي|هو)/.test(norm(question))))) action = null;
      }
      if (action && question && action.groupId
        && ['move_student','update_group','archive_group','delete_group','duplicate_group','unarchive_group','open_group','change_group_time','add_lesson','add_student','create_homework'].includes(action.type)) {
        const grN = (snapshot.groups || []).find((x: any) => x.id === action.groupId);
        const histSt2 = opts?.history ? resolveHistoryStudent(opts.history, snapshot, question) : null;
        const pronounGroupOk = !!histSt2 && !!grN && histSt2.group === grN.name
          && /(ليها|لها|ليه|له|عندها|عنده|بتاعتها|بتاعته|حصتها|حصته|ميعادها|ميعاده|رابطها|رابطه|ملفها|ملفه|الغيها|اجلها|انها|انه)(\s|$|[،,.؟?])/.test(norm(question));
        if (!grN || (!groupNamedInQuestion(grN, snapshot, question) && !pronounGroupOk)) action = null;
      }
      if (action && !(ALL_ACTION_TYPES as readonly string[]).includes(action.type)) action = null;
      if (action && question) {
        const q = norm(question);
        // Explicit clock/weekday guard via the Egyptian parser: target
        // clock is the LAST clock named, target weekday follows ل/إلى.
        // «9 الصبح» can never become 21:00 (screenshot failure).
        const parsedWC = parseWeekdayClock(question);
        // Evening flip: «9 وربع» said at 21:09 with no daypart is
        // 21:15 tonight, not a mismatched/invented time.
        const pmFlip = parsedWC.time && action.time
          && !/الصبح|صباحا/.test(norm(question))
          && String(snapshot.now||'').slice(11,16) >= '12:00'
          && parsedWC.time < '12:00' && parsedWC.time < String(snapshot.now||'').slice(11,16)
          && action.date === snapshot.today && action.time === hhmm(mins(parsedWC.time) + 720);
        if (parsedWC.time && action.time && action.time !== parsedWC.time && !pmFlip) action = null;
        if (action && action.type === 'change_group_time' && parsedWC.weekday !== undefined
          && action.weekday !== parsedWC.weekday) action = null;
        // Weekday binding: a named weekday must match the created
        // lesson date / group days exactly.
        if (action && parsedWC.weekday !== undefined && action.type === 'add_lesson'
          && weekdayAr(action.date) !== WD[parsedWC.weekday]) action = null;
        // Named weekday/clock binds the TARGET lesson too: «الغي حصة
        // السبت الساعة 9» can never cancel Sunday's 10:00 lesson.
        if (action && ['cancel_lesson','delete_lesson','complete_lesson','exempt_lesson'].includes(action.type)) {
          const leW = lessonOf(action.lessonId);
          if (leW && parsedWC.weekday !== undefined && weekdayAr(leW.date) !== WD[parsedWC.weekday]) action = null;
          else if (leW && parsedWC.time && leW.time !== parsedWC.time) action = null;
        }
        if (action && action.type === 'reschedule_lesson') {
          const leW = lessonOf(action.lessonId);
          if (leW && parsedWC.fromWeekday !== undefined && weekdayAr(leW.date) !== WD[parsedWC.fromWeekday]) action = null;
          else if (parsedWC.weekday !== undefined && weekdayAr(action.date) !== WD[parsedWC.weekday]) action = null;
        }
        if (action && action.type === 'add_group') {
          const namedDays = new Set<number>();
          for (const tok of norm(question).split(/[^\u0600-\u06FFa-z]+/).filter(Boolean))
            if (tok in WD_TOKEN) namedDays.add(WD_TOKEN[tok]);
          if (!namedDays.size || action.days.length !== namedDays.size || action.days.some((d: number) => !namedDays.has(d))) action = null;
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
        if (action && ['delete_group','archive_group'].includes(action.type)
          && (!/(جروب|مجموعه|group)/.test(q) || /من الجروب|من المجموعه|تعليميه|(^|\s)حصه(\s|$)/.test(q))) action = null;
        // «شيلها من الجروب» / «امسح حصة جروب X» / «مجموعة تعليمية»
        // are never whole-group deletion (audit 2026-12-20).
      }
      if (action) {
        const amb = question ? ambiguousNamesIn(question, snapshot) : [];
        // A bare shared first name must not execute against ANY guessed
        // target — student, group, lesson or payment alike.
        const targeted = (!!(action.studentId || action.groupId || action.lessonId || action.paymentId || action.studentIds?.length)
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
        const verb:any={delete_student:'حذف الطالب',archive_student:'أرشفة الطالب',delete_group:'حذف المجموعة',archive_group:'أرشفة المجموعة',delete_lesson:'حذف حصة',cancel_lesson:'إلغاء حصة',complete_lesson:'إكمال حصة',exempt_lesson:'إعفاء حصة',record_payment:'تسجيل دفع',change_group_time:'تغيير ميعاد مجموعة',reschedule_lesson:'نقل حصة',add_lesson:'إضافة حصة',add_student:'إضافة طالب',add_group:'إضافة مجموعة',duplicate_group:'تكرار مجموعة',move_student:'نقل الطالب',update_student:'تعديل الطالب',update_group:'تعديل المجموعة',add_todo:'إضافة مهمة',toggle_todo:'تعليم مهمة',delete_todo:'حذف مهمة',remember:'حفظ في الذاكرة',forget:'نسيان من الذاكرة',add_certificate:'إصدار شهادة',add_school_note:'إضافة ملاحظة مدرسة',advance_payment:'تسجيل دفع مقدم',update_payment_plan:'تغيير خطة دفع',delete_set:'حذف مجموعة تعليمية',restore_item:'استرجاع',add_finance_account:'إضافة حساب مالي',set_appearance:'تغيير المظهر',open_lesson:'فتح حصة',refresh_data:'فحص واسترجاع الحصص',sync_now:'مزامنة دلوقتي',backup_now:'عمل نسخة احتياطية',export_backup:'تصدير نسخة احتياطية',mark_notifications_read:'تعليم الإشعارات كمقروءة',navigate:'فتح صفحة',open_student:'فتح ملف الطالب',open_group:'فتح ملف المجموعة',open_modal:'فتح',unarchive_student:'إلغاء أرشفة الطالب',unarchive_group:'إلغاء أرشفة المجموعة',save_lesson_report:'حفظ تقرير حصة',portal_link:'رابط بوابة ولي أمر',add_set_words:'إضافة كلمات لمجموعة تعليمية',update_set_word:'تعديل كلمة في مجموعة تعليمية',delete_set_word:'حذف كلمة من مجموعة تعليمية',update_set:'تعديل مجموعة تعليمية',fetch_grain_recordings:'جلب تسجيلات Grain وربطها',update_todo:'تعديل مهمة',add_finance_category:'إضافة تصنيف مالي',add_finance_recurring:'إضافة معاملة متكررة',delete_finance_recurring:'حذف معاملة متكررة',add_finance_installment:'إضافة قسط',delete_finance_installment:'حذف قسط',delete_finance_transaction:'حذف معاملة مالية',update_finance_account:'إعادة تسمية حساب',delete_certificate:'حذف شهادة',update_school_note:'تعديل ملاحظة مدرسة',delete_school_note:'حذف ملاحظة مدرسة',mark_notification_read:'تعليم إشعار كمقروء',clear_notifications:'مسح كل الإشعارات',rebuild_notifications:'إعادة جدولة تنبيهات الحصص',verify_backup:'التحقق من سلامة البيانات',start_lesson_timer:'بدء مؤقت الحصة',lesson_timer:'مؤقت الحصة',set_auto_sync:'المزامنة التلقائية',add_task:'إضافة مهمة خلفية',cancel_task:'إلغاء مهمة خلفية',complete_task:'إنهاء مهمة خلفية',duplicate_set:'نسخ مجموعة تعليمية',archive_set:'أرشفة مجموعة تعليمية',create_homework:'إنشاء واجب أونلاين'};
        if (action.type === 'add_finance') verb.add_finance = action.kind === 'income' ? 'تسجيل دخل' : 'تسجيل مصروف';
        let label=action.type==='app_command'?parityLabel(action,snapshot):(verb[action.type]||sanitizeAssistantText(String(action.label||'تنفيذ')));
        const setOf=(snapshot.sets||[]).find((x:any)=>x.id===action.setId);
        const who=action.type==='add_student'?action.name:(st?.name||gr?.name||le?.group||pay?.student||setOf?.name||action.name||'');
        if(who && !label.includes(who)) label+=` ${who}`;
        if(action.date&&action.type!=='reschedule_lesson')label+=` — ${weekdayAr(action.date)} ${action.date}`;
        if(action.time&&action.type!=='reschedule_lesson')label+=` ${action.time}`;
        // Every lesson-target card names weekday + date + clock of
        // the actual lesson, never just the group.
        if(le&&['cancel_lesson','delete_lesson','exempt_lesson','open_lesson','reschedule_lesson','fetch_grain_recordings'].includes(action.type))
          label+=` — حصة ${le.weekday||weekdayAr(le.date)} ${le.date} الساعة ${le.time}`;
        if(action.type==='reschedule_lesson'&&action.date)
          label+=` ← الجديد ${weekdayAr(action.date)} ${action.date} الساعة ${action.time}`;
        if(action.type==='change_group_time'){const oldSlots=(gr?.slots||[]).map((sl:any)=>`${WD[sl.weekday]} ${sl.time}`).join('، ');
          label+=` — الميعاد: ${oldSlots||'مش مسجل'} ← ${WD[action.weekday]} ${action.time} (هيتغير في الجدول وزوم والتقويم)`;}
        if(action.amount&&action.type!=='app_command')label+=` — ${action.amount} جنيه`;
        // The confirmation card must show WHAT will happen, from data —
        // never only the model's own wording.
        const METHOD_AR:any={cash:'كاش',vodafone_cash:'فودافون كاش',instapay:'إنستاباي',bank_transfer:'تحويل بنكي'};
        if(action.type==='record_payment'){label+=` (${METHOD_AR[action.method]||action.method})`;
          if(pay)label+=` — المتبقي: ${pay.remaining??pay.due??0} ← ${Math.max(0,(pay.remaining??pay.due??0)-action.amount)} جنيه`;}
        if(action.type==='move_student'&&gr)label+=` — المجموعة: ${st?.group||'مش مسجل'} ← ${gr.name}`;
        if(action.type==='duplicate_group'&&gr)label+=` — النسخة الجديدة: ${englishGroupName(gr.name,(snapshot.students||[]).filter((x:any)=>!x.archived&&x.group===gr.name))} (Copy)`;
        if(action.type==='add_student'){if(action.grade)label+=` — ${action.grade}`; if(action.school)label+=` — مدرسة ${action.school}`; if(action.curriculumType)label+=` — منهج ${action.curriculumType}`; if(gr)label+=` — إلى مجموعة ${gr.name}`;}
        if(action.type==='navigate')label+=` ${TAB_LABELS_AR[action.tab]||action.tab}${action.sub?' — '+(SUB_LABELS_AR[action.sub]||action.sub):''}`;
        if(action.type==='open_modal')label+=` ${{add_student:'إضافة طالب',add_group:'إضافة مجموعة',add_lesson:'إضافة حصة',add_quick_lesson:'حصة سريعة',start_lesson:'بدء حصة',backup:'النسخة الاحتياطية',search:'البحث',trash:'سلة المحذوفات',notifications:'الإشعارات',sync:'المزامنة',reorder_nav:'ترتيب الشريط'}[action.modal]||action.modal}`;
        if(['add_todo','remember','forget','add_school_note'].includes(action.type)&&action.text)label+=`: ${action.text}`;
        if(['toggle_todo','delete_todo'].includes(action.type)){const td=(snapshot.todos||[]).find((x:any)=>x.id===action.todoId);if(td)label+=`: ${td.text}`;}
        if(action.type==='add_certificate')label+=` — ${action.title}`;
        if(action.type==='delete_set'){const st2=(snapshot.sets||[]).find((x:any)=>x.id===action.setId);if(st2)label+=` ${st2.name}`;}
        if(action.type==='restore_item'){const tr=(snapshot.trash||[]).find((x:any)=>x.itemType===action.itemType&&x.itemId===action.itemId);if(tr)label+=` ${tr.name}`;}
        if(action.type==='advance_payment')label+=` مقابل ${action.lessons} حصة — رصيد المقدم: ${st?.advanceBalance??0} ← ${(st?.advanceBalance??0)+action.amount} جنيه`;
        if(action.type==='set_appearance')label+=` — ${[action.theme,action.language,action.accent].filter(Boolean).join('، ')}`;
        if(action.type==='add_finance'){const acc=(snapshot.financeAccounts||[]).find((x:any)=>(x.currency||'EGP')==='EGP'&&x.type!=='credit')||(snapshot.financeAccounts||[])[0];
          label+=acc?` — حساب ${acc.name} (رصيده ${acc.balance??0} جنيه)`:' — ⚠️ مفيش حساب مالي مسجل';
          if(action.note)label+=` — ${action.note}`;}
        if(action.type==='change_group_time'&&action.moveFromWeekday!==undefined&&action.moveFromWeekday!==action.weekday)label+=` (نقل من ${WD[action.moveFromWeekday]})`;
        if(action.type==='delete_group'&&gr){const members=(snapshot.students||[]).filter((x:any)=>!x.archived&&x.group===gr.name);
          const upcoming=(snapshot.upcomingLessons||[]).filter((x:any)=>x.groupId===gr.id&&x.status!=='cancelled');
          label+=` — فيه ${members.length} طالب${members.length?` (${members.map((x:any)=>x.name).join('، ')})`:''} و${upcoming.length} حصة جاية هتتأثر. الحذف من القوائم، وتقدر تسترجعه من سلة المحذوفات.`;}
        else if(action.type==='delete_student')label+=' (حذف من القوائم، الحصص الجاية هتتأثر، وتقدر تسترجعه من سلة المحذوفات)';
        if(action.type==='archive_student'&&st)label+=` — من مجموعة ${st.group||'مش مسجل'} (رابط البوابة هيقف، وتقدر ترجعه من الأرشيف)`;
        if(action.type==='archive_group'&&gr){const members=(snapshot.students||[]).filter((x:any)=>!x.archived&&x.group===gr.name);
          label+=` — فيه ${members.length} طالب${members.length?` (${members.slice(0,6).map((x:any)=>x.name).join('، ')})`:''}، روابط بوابتهم هتقف`;}
        if(le&&['cancel_lesson','delete_lesson','exempt_lesson'].includes(action.type)&&Number(le.amountDue)>0)
          label+=` — المستحق ${le.amountDue} جنيه${action.type==='exempt_lesson'?' هيتعفى منه':''}`;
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
        if(action.type==='fetch_grain_recordings'&&!le)label+=' لكل الحصص الناقصة';
        if(action.type==='update_todo'){const td=(snapshot.todos||[]).find((x:any)=>x.id===action.todoId);
          if(td)label+=`: ${td.text}`; if(action.text)label+=` ← ${action.text}`; if(action.dueDate)label+=` — الميعاد ${weekdayAr(action.dueDate)} ${action.dueDate}`;}
        if(action.type==='add_finance_category')label+=` ${action.name} (${action.kind==='income'?'دخل':'مصروف'})`;
        if(action.type==='add_finance_recurring'){const FREQ:any={daily:'كل يوم',weekly:'كل أسبوع',monthly:'كل شهر',yearly:'كل سنة'};
          label+=` ${action.name} — ${action.amount} جنيه ${FREQ[action.frequency]||''} (${action.kind==='income'?'دخل':'مصروف'})${action.dueDayOfMonth?` يوم ${action.dueDayOfMonth}`:''}`;}
        if(action.type==='delete_finance_recurring'){const r=(snapshot.financeRecurring||[]).find((x:any)=>x.id===action.recurringId);
          if(r)label+=` ${r.name} — ${r.amount} جنيه`;}
        if(action.type==='add_finance_installment')label+=` ${action.name} — الإجمالي ${action.originalAmount} جنيه على ${action.totalInstallments} قسط × ${action.installmentAmount} جنيه، أول قسط ${weekdayAr(action.firstDueDate)} ${action.firstDueDate}${action.downPayment?`، مقدم ${action.downPayment} جنيه هيتخصم من الحساب`:''}`;
        if(action.type==='delete_finance_installment'){const x=(snapshot.financeInstallments||[]).find((y:any)=>y.id===action.installmentId);
          if(x)label+=` ${x.name} — المتبقي ${x.remaining??0} جنيه`;}
        if(action.type==='delete_finance_transaction'){const x=(snapshot.financeTransactions||[]).find((y:any)=>y.id===action.transactionId);
          if(x)label+=` ${x.type==='income'?'دخل':x.type==='expense'?'مصروف':x.type} ${x.amount} جنيه ${x.date}${x.note?` — ${x.note}`:''}${x.account?` (حساب ${x.account})`:''} — رصيد الحساب هيتعدل`;}
        if(action.type==='update_finance_account'){const acc=(snapshot.financeAccounts||[]).find((a:any)=>a.id===action.accountId);
          if(acc)label+=`: ${acc.name} ← ${action.name}`;}
        if(action.type==='delete_certificate'){const c=(snapshot.certificates||[]).find((x:any)=>x.id===action.certificateId);
          if(c)label+=` ${c.title||''} — ${c.student||''}`;}
        if(['update_school_note','delete_school_note'].includes(action.type)){const n=(snapshot.schoolNotes||[]).find((x:any)=>x.id===action.noteId);
          if(n)label+=`: ${n.text}`; if(action.type==='update_school_note')label+=` ← ${action.text}`;}
        if(action.type==='mark_notification_read'){const n=(snapshot.notifications||[]).find((x:any)=>x.id===action.notificationId);
          if(n)label+=`: ${n.title||n.message||''}`;}
        if(action.type==='clear_notifications')label+=` (${snapshot.notificationsUnread ?? (snapshot.notifications||[]).length} إشعار لسه ما اتقراش)`;
        if(action.type==='start_lesson_timer'&&le)label+=` ${le.group} — ${le.time}`;
        if(action.type==='lesson_timer'){const OP:any={pause:'إيقاف مؤقت لمؤقت',resume:'استكمال مؤقت',end:'إنهاء مؤقت',cancel:'إلغاء مؤقت'};
          label=`${OP[action.op]||'مؤقت'} حصة ${snapshot.activeTimer?.group||''}`;}
        if(action.type==='set_auto_sync')label=action.enabled?'تشغيل المزامنة التلقائية':'إيقاف المزامنة التلقائية';
        if(action.type==='add_task')label+=`: ${action.text}${action.dueDate?` — ${weekdayAr(action.dueDate)} ${action.dueDate}`:''}`;
        if(['cancel_task','complete_task'].includes(action.type)){const t=(snapshot.tasks||[]).find((x:any)=>x.id===action.taskId);
          if(t)label+=`: ${t.text}`;}
        if(['duplicate_set','archive_set'].includes(action.type)&&setOf){label+=` ${setOf.name}`;
          if(action.type==='duplicate_set')label+=' (نسخة جديدة بكلماتها، من غير واجبات ولا نشر)';
          if(setOf.origin==='builtin')label+=' ⚠️ دي مجموعة أساسية جاهزة — النسخة هتبقى بتاعتك وتقدر تعدلها.';}
        if(action.type==='create_homework'&&setOf){label+=` من مجموعة ${setOf.name}`;
          label+=gr?` لمجموعة ${gr.name}`:` لعدد ${(action.studentIds||[]).length} طالب (${(action.studentIds||[]).map((id:string)=>(snapshot.students||[]).find((x:any)=>x.id===id)?.name).filter(Boolean).join('، ')})`;
          if(action.title)label+=` — العنوان: ${action.title}`;
          label+=action.dueDate?` — التسليم ${weekdayAr(action.dueDate)} ${action.dueDate}`:' — من غير ميعاد تسليم';
          label+=' (هيظهر في بوابة ولي الأمر بعد ربطه بتقرير حصة)';}
        if(action.type==='set_appearance'&&(action.reportLanguage||action.showAbsentNames!==undefined))
          label+=` — ${[action.reportLanguage?`لغة التقارير ${{ar:'عربي',en:'إنجليزي',de:'ألماني'}[action.reportLanguage]}`:'',action.showAbsentNames!==undefined?(action.showAbsentNames?'إظهار أسماء الغايبين في تقرير الجروب':'إخفاء أسماء الغايبين من تقرير الجروب'):''].filter(Boolean).join('، ')}`;
        if(action.type==='update_group'&&gr){const bits=[action.price!==undefined&&`سعر الباقة: ${gr.price??0} ← ${action.price} جنيه`,action.pricePerSession!==undefined&&`سعر الحصة: ${gr.pricePerSession??0} ← ${action.pricePerSession} جنيه`,action.sessionCount&&`عدد الحصص: ${gr.sessionCount??''} ← ${action.sessionCount}`,action.name&&`الاسم: ${gr.name} ← ${action.name}`,action.grade&&`الصف: ${gr.grade||'مش مسجل'} ← ${normalizeGrade(action.grade)||action.grade}`,action.groupType&&`النوع: ${gr.type||'مش مسجل'} ← ${action.groupType}`,action.durationMinutes&&`مدة الحصة: ${gr.durationMinutes??'مش مسجلة'} ← ${action.durationMinutes} دقيقة`,action.color&&`اللون: ${gr.color||'مش مسجل'} ← ${action.color}`].filter(Boolean);
          // Bundle-price side effect the executor applies silently:
          // per-session change recomputes monthlyPackagePrice.
          if(action.pricePerSession!==undefined){const n=gr.sessionCount||1;bits.push(`سعر الباقة هيبقى ${action.pricePerSession*n} جنيه (${action.pricePerSession} × ${n} حصة)`);}
          if(action.price!==undefined&&gr.pricePerSession!==undefined)bits.push(`سعر الحصة يفضل ${gr.pricePerSession} جنيه`);
          if(action.sessionCount&&gr.price!==undefined)bits.push(`سعر الباقة يفضل ${gr.price} جنيه على ${action.sessionCount} حصة`);
          if(bits.length)label+=` — ${bits.join('، ')}`;}
        if(action.type==='add_group'){const bits=[
          `النوع: ${action.groupType==='offline'?'حضوري':action.groupType==='online'?'أونلاين':'مش مذكور — الافتراضي أونلاين'}`,
          action.sessionCount?`عدد الحصص: ${action.sessionCount}`:'عدد الحصص: مش مذكور — الافتراضي 4 حصص',
          action.price!==undefined?`السعر: ${action.price} جنيه`:'السعر: مش مذكور — هيبقى صفر لحد ما يتظبط',
          action.grade?`الصف: ${action.grade}`:'الصف: مش مذكور',
          action.days?.length&&`أيام: ${action.days.map((d:number)=>WD[d]).join('، ')}`].filter(Boolean);
          label+=` — ${bits.join('، ')}`;}
        if(action.type==='update_student'&&st){const bits=[
          action.name&&`الاسم: ${st.name} ← ${action.name}`,
          action.grade&&`الصف: ${st.grade||'مش مسجل'} ← ${normalizeGrade(action.grade)||action.grade}`,
          action.notes!==undefined&&`الملاحظات: ${scrubPortalUrls(scrubPhones(String(st.notes||'—'))).slice(0,60)} ← ${scrubPortalUrls(scrubPhones(String(action.notes||'—'))).slice(0,60)}`,
          action.level&&`المستوى: ${st.level||'مش مسجل'} ← ${action.level}`,
          action.certificateName&&`اسم الشهادة: ${st.certificateName||st.name} ← ${action.certificateName}`,
          action.school!==undefined&&`المدرسة: ${st.school||'مش مسجلة'} ← ${action.school||'مش مسجلة'}`,
          action.curriculumType!==undefined&&`المنهج: ${st.curriculumType||'مش مسجل'} ← ${action.curriculumType||'مش مسجل'}`].filter(Boolean);
          if(bits.length)label+=` — ${bits.join('، ')}`;}
        if(action.type==='update_payment_plan'&&st){const PLAN_AR:any={per_lesson:'بالحصة','4_lessons':'كل 4 حصص','8_lessons':'كل 8 حصص','12_lessons':'كل 12 حصة',custom_bundle:'باقة مخصصة'};
          label+=` — الخطة: ${PLAN_AR[st.paymentPlan]||st.paymentPlan||'مش مسجلة'} ← ${PLAN_AR[action.plan]||action.plan}${action.bundleSize?` (${action.bundleSize} حصة)`:''}`;
          if(action.price!==undefined)label+=`، السعر: ${st.paymentPrice??'مش مسجل'} ← ${action.price} جنيه`;}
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
        action.label=label;
        // No specifics, no card: a dangerous action whose target/
        // amount/old→new cannot be shown is dropped, never carded.
        if (!dangerousCardLabelOk(action, label, snapshot)) continue;
        validated.push(action); }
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
    const conflictKey=(a:any)=>a.lessonId?`lesson:${a.lessonId}`:a.studentId?`student:${a.studentId}`:a.groupId?`group:${a.groupId}`:(a.setId&&a.wordId)?`word:${a.setId}:${a.wordId}`:a.setId?`set:${a.setId}`:a.todoId?`todo:${a.todoId}`:a.taskId?`task:${a.taskId}`:a.certificateId?`cert:${a.certificateId}`:a.noteId?`note:${a.noteId}`:a.transactionId?`tx:${a.transactionId}`:a.recurringId?`rec:${a.recurringId}`:a.installmentId?`inst:${a.installmentId}`:a.accountId?`acc:${a.accountId}`:null;
    const DESTRUCTIVE=['cancel_lesson','delete_lesson','complete_lesson','save_lesson_report','reschedule_lesson','exempt_lesson','delete_student','archive_student','delete_group','archive_group','delete_set','delete_set_word','delete_certificate','delete_school_note','delete_finance_transaction','delete_finance_recurring','delete_finance_installment','clear_notifications','archive_set','cancel_task','lesson_timer'];
    const seenTargets=new Map<string,string>();
    // Same-set multi-step clobber: only ONE set mutation per batch
    // (later steps would run on stale set state); dropped is reported.
    const setMutationSeen=new Set<string>();
    finalValidated=finalValidated.filter((a:any)=>{
      if (['add_set_words','update_set_word','delete_set_word','update_set','delete_set','duplicate_set','archive_set','create_homework'].includes(a.type)
        || (a.type==='app_command' && a.op==='create_homework')) {
        if (setMutationSeen.has(a.setId)) { droppedConflict=true; return false; }
        setMutationSeen.add(a.setId);
      }
      return true;
    });
    // clear_notifications + mark one read in one batch conflict;
    // record_payment + advance_payment for one student double-counts.
    let clearSeen=false; const moneyStudentSeen=new Set<string>();
    finalValidated=finalValidated.filter((a:any)=>{
      if (a.type==='clear_notifications') { if (clearSeen) { droppedConflict=true; return false; } clearSeen=true; }
      if (a.type==='mark_notification_read' && clearSeen) { droppedConflict=true; return false; }
      const moneyStudent = a.type==='advance_payment' ? a.studentId
        : a.type==='record_payment' ? (snapshot.duePayments||[]).find((x:any)=>x.id===a.paymentId)?.studentId : null;
      if (moneyStudent) {
        if (moneyStudentSeen.has(moneyStudent)) { droppedConflict=true; return false; }
        moneyStudentSeen.add(moneyStudent);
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
    // Identical steps in one batch execute once (a repeated
    // suggestion/model step must not create the lesson twice).
    const stepSeen=new Set<string>();
    finalValidated=finalValidated.filter((a:any)=>{
      const k=a.type==='add_lesson'?`add_lesson:${a.groupId}:${a.date}:${a.time}`
        :a.type==='add_student'?`add_student:${norm(a.name||'')}:${a.groupId||''}`
        :a.type==='add_todo'?`add_todo:${norm(a.text||'')}`:null;
      if(!k)return true;
      if(stepSeen.has(k)){droppedConflict=true;return false;}
      stepSeen.add(k);return true;
    });
    // delete_group + delete_student of its member in one batch:
    // keep the first only — one tap must not do both (audit).
    {
      const delGroups=new Set(finalValidated.filter((a:any)=>a.type==='delete_group'||(a.type==='app_command'&&a.op==='cascade_delete_group')).map((a:any)=>a.groupId));
      const delStudents=new Set(finalValidated.filter((a:any)=>a.type==='delete_student').map((a:any)=>a.studentId));
      if(delGroups.size&&delStudents.size){
        const groupNames=new Set([...delGroups].map(id=>(snapshot.groups||[]).find((g:any)=>g.id===id)?.name));
        let keptGroup=false,keptStudent=false;
        finalValidated=finalValidated.filter((a:any)=>{
          const isGroupDel=a.type==='delete_group'||(a.type==='app_command'&&a.op==='cascade_delete_group');
          const isStudentDel=a.type==='delete_student'&&groupNames.has((snapshot.students||[]).find((x:any)=>x.id===a.studentId)?.group);
          if(isGroupDel){if(keptStudent){droppedConflict=true;return false;}keptGroup=true;}
          if(isStudentDel){if(keptGroup){droppedConflict=true;return false;}keptStudent=true;}
          return true;
        });
      }
    }
    // Navigation lands last so mutations execute first.
    finalValidated.sort((a:any,b:any)=>(OPEN_TYPES.includes(a.type)?1:0)-(OPEN_TYPES.includes(b.type)?1:0));
    validated.length=0; validated.push(...finalValidated);
    const paySeen=new Map<string,number>();
    for(let i=validated.length-1;i>=0;i--){const a:any=validated[i]; if(a.type==='record_payment'){const p=snapshot.duePayments.find((x:any)=>x.id===a.paymentId); const tot=(paySeen.get(a.paymentId)||0)+a.amount; if(p&&tot>(p.remaining??p.due))validated.splice(i,1); else paySeen.set(a.paymentId,tot);}}
    const action = validated[0] || null;
    const zodDraft = boodyDraftSchema.safeParse(j.draft);
    const draft: AssistantDraft | null = (question && isNegatedRequest(question)) ? null : zodDraft.success
      ? { kind: zodDraft.data.kind, title: sanitizeAssistantText(zodDraft.data.title || 'مسودة').slice(0, 80),
          text: sanitizeAssistantText(zodDraft.data.text).slice(0, 4000) }
      : null;
    const zodFollowUps = boodyFollowUpsSchema.safeParse(j.followUps);
    const followUps: string[] = zodFollowUps.success
      ? [...new Set<string>(zodFollowUps.data.map(f => sanitizeAssistantText(f)).filter(f => f.length > 2))]
        // A suggested «تأكيد الحصة» tap re-sent the phrase as a new
        // command and duplicated/confused the pending card (2026-12-20).
        // Confirmation is the card's own button, never a follow-up chip.
        .filter(f => !/^(تاكيد|اكد|نفذ|تمام نفذ)(\s|$)/.test(norm(f)))
        .slice(0, 2)
      : [];
    let reply = correctWeekdays(sanitizeAssistantText(String(j.reply || '')), snapshot)
      || 'معرفتش أجاوب على دي، جرب تسألني بصيغة تانية.';
    if (validated.length) reply = 'تمام، راجع كارت التأكيد:' + (droppedConflict ? ' (شلت خطوة متعارضة مع خطوة قبلها على نفس الهدف.)' : '');
    else if(question && (isNegatedRequest(question) || isQuestionOnlyRequest(question)) && !draft) {
      if (isNegatedRequest(question)) reply = 'تمام، مش هنفذ حاجة.';
      // A question executed nothing: a model reply claiming «نفذت:
      // فتح صفحة…» / «سجلت الحصة» is a false success — never show it.
      else if (boodyExecutionClaim(reply))
        reply = 'لسه ما نفذتش حاجة في السؤال ده. قولي اسم الطالب أو الجروب وأنا أجاوبك من البيانات على طول.';
    }
    else if(!draft && boodyExecutionClaim(reply)) {
      // Plain-text execution claim with no validated action behind
      // it («حذفت الجروب» as prose): nothing ran, say so honestly.
      reply = 'لسه ما نفذتش حاجة — مفيش كارت تأكيد معتمد للطلب ده. قولي الطلب بالاسم والبيانات وأنا أجهز الكارت.';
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
    if (question && isNegatedRequest(question))
      return { reply: 'تمام، مش هنفذ حاجة.', action: null, actions: [], draft: null, followUps: [] };
    const plain = correctWeekdays(sanitizeAssistantText(raw), snapshot);
    return { reply: boodyExecutionClaim(plain)
      ? 'لسه ما نفذتش حاجة — الرد وصلني كلام من غير كارت تأكيد. قولي الطلب بالاسم والبيانات وأنا أجهز الكارت.'
      : plain, action: null, actions: [], draft: null, followUps: [] };
  }
}

// ------------------------------------------------- local command parser
export interface PendingCommand { kind: string; slots: Record<string, any>; missing: string[]; at?: number }
export type LocalCommandResult =
  | { kind: 'actions'; actions: AssistantAction[]; reply: string }
  | { kind: 'clarify'; pending: PendingCommand; reply: string }
  | null;
const PAGE_ALIASES: [RegExp,string,string?][] = [
  [/الحصص اللي خلصت|الحصص المنتهيه|المنتهيه|finished lessons/,'home','finished-lessons'],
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
  students: [[/توزيع المدارس|كارت المدارس|ملخص الطلاب/,'summary'],[/المجموعات/,'groups'],[/ارشيف/,'archive'],[/الطلاب/,'students']],
  hod: [[/طلاب الاشراف|طلاب/,'students'],[/خطط العمل/,'action_plans'],[/زيارات الترم/,'term_visit_planner'],[/مسؤولي المراحل|مسئولي المراحل/,'stage_managers'],[/جداول الاشراف|جداول/,'timetables'],[/شكاوى/,'complaints'],[/طاقم|موظفين/,'staff'],[/خطط/,'plans'],[/نظره عامه/,'overview']],
  settings: [[/نسخ احتياطي|backup/,'backup'],[/جهات الاتصال/,'contacts'],[/ملفات محمله|الملفات/,'downloaded_files'],[/ملف شخصي|الملف/,'profile'],[/مزامنه/,'sync'],[/زوم|zoom/,'zoom'],[/grain/,'grain'],[/اشعارات/,'notifications'],[/لغه/,'language'],[/تحديث|حول/,'about'],[/سحابه|كلاود/,'cloud'],[/رسائل/,'messages'],[/مدرسه/,'school'],[/اصلاح/,'repair'],[/خطر/,'danger'],[/دفع/,'payment']],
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
/** Last named student in the conversation — pronoun resolution
 * («ليها» after Judy Mahmoud was identified, 2026-12-20 21:15).
 * User corrections («مش جودي محمود، جودي حسام») resolve to the LAST
 * named student; an assistant candidate list naming several students
 * identifies nobody and is skipped. */
export function resolveHistoryStudent(history:{role:string;text:string}[]|undefined, snapshot:any, current=''){
  for(const h of [...(history||[])].reverse()){
    const text=String(h?.text||''); if(!text||norm(text)===norm(current))continue;
    const named=(snapshot.students||[]).filter((st:any)=>!st.archived)
      .map((st:any)=>({st,pos:Math.max(...[st.name,st.nameEn].map((n:any)=>n?norm(text).lastIndexOf(norm(String(n))):-1))}))
      .filter((x:any)=>x.pos>=0&&[x.st.name,x.st.nameEn].some((n:any)=>n&&String(n).trim().split(/\s+/).length>=2&&norm(text).includes(norm(String(n)))));
    if(named.length){
      if(h.role==='assistant'&&named.length>1)continue;
      return named.sort((a:any,b:any)=>a.pos-b.pos).pop().st;
    }
    const r=resolveStudentMention(text,snapshot);
    if(r.student)return r.student;
  }
  return null;
}
/** Same-message correction: «مش جودي محمود، جودي حسام الدين…» —
 * the LAST named student after the negation is the target, never
 * the negated first one or stale history (audit P0 2026-12-20). */
export function resolveCorrectionStudent(q:string, snapshot:any){
  const t=norm(q);
  if(!/(^|\s)(مش|لا)(\s|,|،)/.test(t))return null;
  const named=(snapshot.students||[]).filter((st:any)=>!st.archived)
    .map((st:any)=>({st,pos:Math.max(...[st.name,st.nameEn].map((n:any)=>n?t.lastIndexOf(norm(String(n))):-1))}))
    .filter((x:any)=>x.pos>=0&&[x.st.name,x.st.nameEn].some((n:any)=>n&&String(n).trim().split(/\s+/).length>=2&&t.includes(norm(String(n)))));
  if(named.length>=2)return named.sort((a:any,b:any)=>a.pos-b.pos).pop().st;
  if(named.length===1&&/(مش هي|مش هو|قصدي|اقصد)/.test(t))return named[0].st;
  return null;
}
export function parseLocalCommand(question:string, snapshot:any, pendingIn?:PendingCommand|null, history:{role:string;text:string}[]=[]): LocalCommandResult {
  // Stale slot-fill (>10 min) never fills — parse the new text fresh.
  const pending = pendingIn && pendingIn.at && (Date.now() - pendingIn.at > 10 * 60 * 1000 || pendingIn.at > Date.now() + 5 * 60 * 1000)
    ? null : pendingIn;
  let q=String(question||'').trim();
  // Polite command («ممكن تلغي…؟»): strip the wrapper and map the
  // second-person verb to imperative so every branch below sees the
  // same command as «الغي…».
  if(isPoliteCommand(q)){
    const POLITE_MAP:Record<string,string>={تلغي:'الغي',تضيف:'ضيف',تسجل:'سجل',تغير:'غير',تمسح:'امسح',تحذف:'احذف',تشيل:'شيل',تبعت:'ابعت',تجيب:'جيب',تفتح:'افتح',تحفظ:'احفظ',تاجل:'اجل',تكمل:'كمل',تبدل:'بدل',تزود:'زود',تعمل:'اعمل',تخلي:'خلي',تنقل:'انقل',تعدل:'عدل',تارشف:'ارشف',تجدد:'جدد',توقف:'اوقف',تنسخ:'انسخ',تدمج:'ادمج',تدخل:'دخل',تضم:'ضم',تنشئ:'انشئ',تحرك:'حرك',تخلص:'خلص',تزامن:'زامن',تروح:'روح'};
    q=q.replace(/^(?:هل\s+)?(?:ممكن|تقدر|تقدري|عايزك|عاوزك|لو سمحت|من فضلك|ياريت|يا ريت)\s+/,'')
      .replace(/^(\S+)/,(w)=>POLITE_MAP[norm(w)]||w).replace(/[؟?]\s*$/,'').trim();
  }
  let t=norm(q);
  // Negation gate first, pending included: «أنا مش عايز اضيف طالب»
  // cancels/refuses, never fills a pending slot or navigates.
  if(isNegatedRequest(q)) return {kind:'actions',actions:[],reply:'تمام، مش هنفذ حاجة.'};
  if(isQuestionOnlyRequest(q)) return null; // model answers; actions stripped there
  if(/(الحصص اللي خلصت|الحصص المنتهيه|finished lessons)/.test(t)&&/(اعرض|افتح|وريني|هات|جيب)/.test(t))
    return {kind:'actions',reply:'تمام، راجع كارت التأكيد:',actions:[{type:'navigate',tab:'home',sub:'finished-lessons',label:'فتح صفحة'} as any]};
  // «لا عايزين نبدأ حصة سريعة ليها…» rejects the page-open offer,
  // then commands the alternative — strip the rejecting «لا» only.
  if(/^لا[،,]?\s+(?=(عايزين|عايز|عاوز|عاوزين)\s)/.test(norm(q))){q=q.replace(/^لا[،,]?\s+/,'');t=norm(q);}
  // «مش عايز أفتح صفحة جودي محمود بس ابدأ حصة ليها 9 ونص»: parse
  // ONLY the alternative clause; the negated clause rides as history
  // so its named student still resolves the pronoun.
  const altM=q.match(/^(.+?)\s+(?:بس|لكن|إنما|انما)\s+(.+)$/)||q.match(/^(.+?)[،,]\s+(.+)$/);
  if(altM&&/(مش|لا|بلاش)/.test(norm(altM[1]))
    &&(IMPERATIVE_START.test(norm(altM[2]).replace(/^و/,''))||/^(عايزين|عايز|عاوز)\s+(نبدا|ابدا|نعمل|اعمل|نضيف|اضيف|نسجل|سجل)/.test(norm(altM[2]))))
    return parseLocalCommand(altM[2],snapshot,pending,[...history,{role:'user',text:altM[1]}]);
  // ---- Student school: «مدرسة ريتال هي الألسن» / «خلي مدرسة ريتال
  // الألسن» / «ريتال في مدرسة الألسن» (2026-12-25). Deterministic
  // update_student; a question («مدرستها إيه؟») is answered in
  // localInstantAnswer, never turned into a write. Anchored forms
  // only, so «جدول المدرسة» / «ملاحظة مدرسة» never land here.
  if(/(^|\s)(مدرسه|مدرستها|مدرسته)(\s|$)/.test(t)&&!/جدول|ملاحظه|اعدادات/.test(t)
    &&!isQuestionOnlyRequest(q)&&!/(^|\s)(ايه|فين|مين|كام)(\s|$|[؟?])/.test(t)){
    const verbStart=/^(خلي|غير|عدل|سجل|حط|اكتب|ضيف|بدل)\s+(ال)?(مدرسه|مدرستها|مدرسته)(\s|$)/.test(t);
    const clearSchool=/^(امسح|احذف|شيل|فضي|الغي)\s+(ال)?مدرسه(\s|$)/.test(t);
    const statement=/^(مدرسه|مدرستها|مدرسته)\s+\S+/.test(t)
      ||/(^|\s)(مدرستها|مدرسته)\s+\S+/.test(t)
      ||/(^|\s)في\s+مدرسه\s+\S+/.test(t);
    if(verbStart||clearSchool||statement){
      let {student,candidates}=resolveStudentMention(q,snapshot);
      if(!student&&(/(مدرستها|مدرسته|ليها|له)/.test(t)||candidates.length>1)){
        const histStudent=resolveHistoryStudent(history,snapshot,q);
        if(histStudent&&(!candidates.length||candidates.some((c:any)=>c.id===histStudent.id))){student=histStudent;candidates=[histStudent];}
      }
      if(candidates.length>1&&!student)
        return {kind:'actions',actions:[],reply:`تقصد مين فيهم؟ ${candidates.map((c:any)=>c.name).join(' ولا ')}؟ اكتب الاسم الكامل مع اسم المدرسة.`};
      if(!student)
        return {kind:'actions',actions:[],reply:'مدرسة مين؟ اكتب اسم الطالب بالكامل مع اسم المدرسة، زي «مدرسة ريتال طارق هي الألسن».'};
      if(clearSchool)
        return {kind:'actions',reply:'تمام، راجع كارت التأكيد:',actions:[{type:'update_student',studentId:student.id,school:'',label:'تعديل الطالب'} as any]};
      // School value = the words Abdo said minus verb/مدرسة/name/هي,
      // original spelling kept (norm only decides which tokens drop).
      const words=q.replace(/[؟?،,.؛:]+$/,'').split(/\s+/).filter(Boolean);
      const nw=words.map(w=>norm(w).replace(/[؟،؛:]/g,''));
      const nameToks=new Set([student.name,student.nameEn].flatMap((n:any)=>norm(String(n||'')).split(/\s+/).filter(Boolean)));
      const drop=new Set<number>();
      nw.forEach((w,i)=>{
        if(['خلي','غير','عدل','سجل','حط','اكتب','ضيف','بدل','مدرسه','مدرستها','مدرسته','هي','هو','تبقي','بقت','يا','بودي'].includes(w))drop.add(i);
        if(nameToks.has(w))drop.add(i);
        if(w==='في'&&nw[i+1]==='مدرسه')drop.add(i);
      });
      let restIdx=words.map((_,i)=>i).filter(i=>!drop.has(i));
      // «غير مدرسة ريتال من الألسن لفيوتشرز»: the NEW school follows ل.
      const fromIdx=restIdx.find(i=>nw[i]==='من');
      if(fromIdx!==undefined){
        const toIdx=restIdx.find(i=>i>fromIdx&&nw[i].startsWith('ل')&&nw[i].length>2);
        if(toIdx!==undefined){
          const schoolWords=restIdx.filter(i=>i>=toIdx).map(i=>i===toIdx?words[i].replace(/^ل/,''):words[i]);
          const moved=cleanSchool(schoolWords.join(' '));
          if(moved&&/[\u0600-\u06FFa-zA-Z]/.test(moved))
            return {kind:'actions',reply:'تمام، راجع كارت التأكيد:',actions:[{type:'update_student',studentId:student.id,school:moved,label:'تعديل الطالب'} as any]};
        }
      }
      const school=cleanSchool(restIdx.map(i=>words[i]).join(' '));
      if(school&&restIdx.length<=6&&/[\u0600-\u06FFa-zA-Z]/.test(school))
        return {kind:'actions',reply:'تمام، راجع كارت التأكيد:',actions:[{type:'update_student',studentId:student.id,school,label:'تعديل الطالب'} as any]};
      return {kind:'actions',actions:[],reply:`مدرسة ${student.name} اسمها إيه بالظبط؟ قولي «مدرسة ${student.name} هي كذا» وأسجلها.`};
    }
  }
  // ---- Student curriculum type: «منهج ريتال هي Dabei» / «خلي منهجها
  // Dabei» / «ريتال شغالة منهج Dabei» (2026-12-25). Deterministic
  // update_student; a question («منهجها إيه؟» / «مين شغال منهج كذا؟»)
  // is answered in localInstantAnswer, never turned into a write.
  // Anchored forms only, and a bare «منهج …» with no named/pronoun
  // student falls through (curriculum-content talk is not a write).
  // The value is only ever the words Abdo said — never invented.
  if(/(^|\s)(منهج|منهجها|منهجه|بمنهج)(\s|$)/.test(t)
    &&!isQuestionOnlyRequest(q)&&!/(^|\s)(ايه|فين|مين|كام)(\s|$|[؟?])/.test(t)){
    const verbStart=/^(خلي|غير|عدل|سجل|حط|اكتب|ضيف|بدل)\s+(ال)?(منهج|منهجها|منهجه)(\s|$)/.test(t);
    const clearCurriculum=/^(امسح|احذف|شيل|فضي|الغي)\s+(ال)?منهج(\s|$)/.test(t);
    const statement=/^(منهج|منهجها|منهجه)\s+\S+/.test(t)
      ||/(^|\s)(منهجها|منهجه)\s+\S+/.test(t)
      ||/(^|\s)(شغال|شغاله|شغالين|بيشتغل|بتشتغل)\s+(علي\s+|على\s+)?(منهج|بمنهج)\s+\S+/.test(t);
    if(verbStart||clearCurriculum||statement){
      let {student,candidates}=resolveStudentMention(q,snapshot);
      if(!student&&(/(منهجها|منهجه|ليها|له)/.test(t)||candidates.length>1)){
        const histStudent=resolveHistoryStudent(history,snapshot,q);
        if(histStudent&&(!candidates.length||candidates.some((c:any)=>c.id===histStudent.id))){student=histStudent;candidates=[histStudent];}
      }
      if(candidates.length>1&&!student)
        return {kind:'actions',actions:[],reply:`تقصد مين فيهم؟ ${candidates.map((c:any)=>c.name).join(' ولا ')}؟ اكتب الاسم الكامل مع اسم المنهج.`};
      if(!student){
        // «خلي منهجها…» with nobody to attach it to asks; a bare
        // «منهج الصف الخامس…» statement is not about a student.
        if(verbStart||clearCurriculum||/(منهجها|منهجه)/.test(t))
          return {kind:'actions',actions:[],reply:'منهج مين؟ اكتب اسم الطالب بالكامل مع اسم المنهج، زي «منهج ريتال طارق هي Dabei».'};
      } else {
        const card=(curriculumType:string)=>({kind:'actions' as const,reply:'تمام، راجع كارت التأكيد:',actions:[{type:'update_student',studentId:student.id,curriculumType,label:`تعديل الطالب — المنهج: ${student.curriculumType||'مش مسجل'} ← ${curriculumType||'مش مسجل'}`} as any]});
        if(clearCurriculum) return card('');
        // Curriculum value = the words Abdo said minus verb/منهج/name/هي,
        // original spelling kept (norm only decides which tokens drop).
        const words=q.replace(/[؟?،,.؛:]+$/,'').split(/\s+/).filter(Boolean);
        const nw=words.map(w=>norm(w).replace(/[؟،؛:]/g,''));
        const nameToks=new Set([student.name,student.nameEn].flatMap((n:any)=>norm(String(n||'')).split(/\s+/).filter(Boolean)));
        const drop=new Set<number>();
        nw.forEach((w,i)=>{
          if(['خلي','غير','عدل','سجل','حط','اكتب','ضيف','بدل','منهج','المنهج','بمنهج','منهجها','منهجه','هي','هو','تبقي','بقت','شغال','شغاله','شغالين','بيشتغل','بتشتغل','يا','بودي'].includes(w))drop.add(i);
          if(nameToks.has(w))drop.add(i);
          if((w==='علي'||w==='على')&&(nw[i+1]==='منهج'||nw[i+1]==='بمنهج'))drop.add(i);
        });
        const restIdx=words.map((_,i)=>i).filter(i=>!drop.has(i));
        // «غير منهج ريتال من Dabei لSchritte»: the NEW منهج follows ل.
        const fromIdx=restIdx.find(i=>nw[i]==='من');
        if(fromIdx!==undefined){
          const toIdx=restIdx.find(i=>i>fromIdx&&nw[i].startsWith('ل')&&nw[i].length>2);
          if(toIdx!==undefined){
            const moved=cleanCurriculumType(restIdx.filter(i=>i>=toIdx).map(i=>i===toIdx?words[i].replace(/^ل/,''):words[i]).join(' '));
            if(moved&&/[\u0600-\u06FFa-zA-Z]/.test(moved)) return card(moved);
          }
        }
        const curriculumType=cleanCurriculumType(restIdx.map(i=>words[i]).join(' '));
        if(curriculumType&&restIdx.length<=6&&/[\u0600-\u06FFa-zA-Z]/.test(curriculumType))
          return card(curriculumType);
        return {kind:'actions',actions:[],reply:`منهج ${student.name} اسمه إيه بالظبط؟ قولي «منهج ${student.name} هي كذا» وأسجله.`};
      }
    }
  }
  // Central pronoun/correction resolution feeding EVERY branch:
  // «الغي حصتها / غير ميعادها / ابعت رابطها / افتح ملفها» after a
  // named student, and same-message corrections, resolve once here
  // instead of each branch asking for the name again (audit P0).
  {
    const corrStudent=resolveCorrectionStudent(q,snapshot);
    const namedNow=resolveStudentMention(q,snapshot);
    const pronounRef=/(ليها|لها|ليه|له|حصتها|حصته|ميعادها|ميعاده|رابطها|رابطه|ملفها|ملفه|الغيها|اجلها|خلصها|انها|انه)(\s|$|[،,.؟?])/.test(t);
    const target=corrStudent||(!namedNow.student&&pronounRef?resolveHistoryStudent(history,snapshot,q):null);
    if(target&&!t.includes(norm(target.name))){q=`${q} ${target.name}`;t=norm(q);}
  }
  if(pending){
    // Unrelated command escapes the pending slot-fill entirely.
    const unrelated=isNavigateRequest(q)||/^(الغ|غير|انقل|سجل|هات|جيب|ابعت|انسخ|زامن|احذف|امسح|شيل|ارشف|افتح|وديني)/.test(t)
      ||/رابط|لينك|تسجيلات|تقرير/.test(t)&&!/^(اسمه|اسمها|لا)/.test(t);
    const correction=/^(لا[،,]?\s*)?(اسمه|اسمها|الاسم|لجروب|لمجموعه|للجروب|للمجموعه|في جروب)/.test(t);
    if(unrelated&&!correction) return parseLocalCommand(q,snapshot,null,history);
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
  // ---- Confirm phrase alone never re-records (2026-12-20) ----
  // Tapping a suggested «تأكيد الحصة» used to re-run the whole request
  // and claim success again. The view executes the pending card for
  // this phrase; with no card pending, say so honestly.
  if(/^(تاكيد الحصه|تأكيد الحصة|اكد|أكد|اكدها|نفذ|نفذها|نفذ الكارت|تمام نفذ|تمام نفذها|ايوه اعملها|اه اعملها)$/.test(t.trim()))
    return {kind:'actions',actions:[],reply:'مفيش كارت تأكيد مستني دلوقتي، فمش هسجل حاجة من عندي. قولي الطلب تاني وأنا أجهز الكارت.'};
  // ---- Start / record a lesson for a named student or group ----
  // «عايز أبدأ حصة لجودي محمود الساعة 9 وربع» (21:09) = tonight 21:15,
  // a confirmation card for add_lesson — never a claimed recording and
  // never the start-lesson modal as a substitute for executing.
  if(/(ابدا|نبدا|ابدي|سجل|نسجل|ضيف|اضيف|نضيف|اعمل|نعمل|حط)/.test(t)&&/حصه/.test(t)&&!/تقرير|واجب|رابط|لينك/.test(t)){
    let {student,candidates}=resolveStudentMention(q,snapshot);
    const corrStartStudent=resolveCorrectionStudent(q,snapshot);
    if(corrStartStudent){student=corrStartStudent;candidates=[corrStartStudent];}
    // Pronoun («ليها/له») or ambiguous bare name resolves to the
    // last named student in the conversation — never ask for a
    // name/group Abdo already gave (2026-12-20 21:15).
    const pronoun=/(ليها|لها|ليه|له|عندها|عنده|بتاعتها|بتاعته)(\s|$|[،,.؟?])/.test(t);
    if(!student&&(pronoun||candidates.length>1)){
      const histStudent=resolveHistoryStudent(history,snapshot,q);
      if(histStudent&&(!candidates.length||candidates.some((c:any)=>c.id===histStudent.id))){student=histStudent;candidates=[histStudent];}
    }
    const gr=resolveGroupRef('',snapshot,q)
      ||(student?(snapshot.groups||[]).find((g:any)=>!g.archived&&g.name===student.group):null);
    const wc=parseWeekdayClock(q);
    if(candidates.length>1&&!student)
      return {kind:'actions',actions:[],reply:`تقصد مين فيهم؟ ${candidates.map((c:any)=>c.name).join(' ولا ')}؟ اكتب الاسم الكامل.`};
    if(gr&&wc.time){
      let time=wc.time;
      const nowTime=String(snapshot.now||'').slice(11,16);
      let date=snapshot.today;
      if(/بعد بكره|بعد غدا/.test(t))date=addDays(snapshot.today,2);
      else if(/بكره|غدا/.test(t))date=snapshot.tomorrow;
      else if(wc.weekday!==undefined){
        const cur=new Date(snapshot.today+'T12:00:00').getDay();
        date=addDays(snapshot.today,(wc.weekday-cur+7)%7);
      }
      // Evening flip ONLY for today: «9 ونص» at 21:15 = tonight
      // 21:30; «بكرة 9 ونص» said at night stays 09:30 tomorrow.
      // Explicit «الصبح» never flips.
      if(date===snapshot.today&&!/الصبح|صباحا/.test(t)&&nowTime>='12:00'&&time<'12:00'&&time<nowTime)
        time=hhmm(mins(time)+720);
      const existing=[...(snapshot.upcomingLessons||[]),...(snapshot.recentLessons||[])]
        .find((l:any)=>l.groupId===gr.id&&l.date===date&&l.time===time&&l.status!=='cancelled');
      if(existing)
        return {kind:'actions',actions:[],reply:`حصة ${gr.name} موجودة أصلًا ${weekdayAr(date)} ${date} الساعة ${time} في الكالندر، فمش هسجلها تاني.`};
      if(date===snapshot.today&&nowTime&&time<nowTime)
        return {kind:'actions',actions:[],reply:`الساعة ${time} عدت النهاردة، فمش هسجل حصة في الماضي. قولي ميعاد جاي.`};
      return {kind:'actions',reply:'تمام، راجع كارت التأكيد:',actions:[{type:'add_lesson',groupId:gr.id,date,time,label:'إضافة حصة'} as any]};
    }
    if(gr&&!wc.time)
      return {kind:'actions',actions:[],reply:`حصة ${student?student.name+' في ':''}${gr.name} الساعة كام؟ قولي الوقت وأنا أجهز كارت التأكيد.`};
    if(!gr&&pronoun&&!student)
      return {kind:'actions',actions:[],reply:'حصة مين؟ لسه ما حددناش طالب في المحادثة — اكتب الاسم الكامل والوقت.'};
    if(!gr&&(student||/ل/.test(t)))
      return {kind:'actions',actions:[],reply:'حصة مين بالظبط؟ اكتب اسم الطالب أو الجروب الكامل والوقت.'};
  }
  // ---- Grain fetch (before navigate / sync_now) ----
  if(/(تسجيل|grain)/.test(t)&&/(هات|جيب|اسحب|نزل|حدث|زامن|fetch|sync|جديده|جديدة)/.test(t)){
    const missing=snapshot.recordings?.missingLessons||[];
    const qTok=new Set(nameTokens(q));
    const hit=missing.filter((l:any)=>nameTokens(String(l.group||'')).some((x:string)=>x.length>2&&qTok.has(x)));
    return {kind:'actions',reply:'تمام، راجع كارت التأكيد:',actions:[{type:'fetch_grain_recordings',...(hit.length===1?{lessonId:hit[0].id}:{}),label:'جلب تسجيلات Grain'} as any]};
  }
  // ---- Portal link (before navigate / add-student) ----
  // «لينك تسجيل/واجب/زوم» is NOT a parent-portal link.
  if((/رابط|روابط|لينك|لينكات/.test(t)&&!/تسجيل|واجب|زوم|zoom|grain/.test(t))||(/بوابه/.test(t)&&/ولي|اولياء/.test(t)&&!/افتح|صفحة|صفحه/.test(t))){
    if(/كل الطلاب|كل الروابط|الجميع|كلهم/.test(t))
      return {kind:'actions',actions:[],reply:'مش هقدر أعمل روابط بوابة كل الطلاب مرة واحدة من هنا — دي بتتعمل من صفحة بوابة أولياء الأمور، أو قولي اسم طالب واحد وأنا أعمل رابطه.'};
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
      const pend:PendingCommand={kind:'portal_link',slots:{op,originalQuestion:scrubPortalUrls(scrubPhones(q))},missing:['student']};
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
    if(missing.length) return {kind:'clarify',pending:{kind:'add_student',slots:{...slots,originalQuestion:scrubPortalUrls(scrubPhones(q))},missing},reply:missing[0]==='name'?(slots.groupName?`أضيف طالب اسمه إيه لجروب ${slots.groupName}؟`:'اسم الطالب إيه؟'):`أضيف ${slots.name} لجروب مين؟`};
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
  if(/(الغ|كنسل|cancel)/.test(t)&&/حصه|حصتها|حصته|الغيها/.test(t)&&!ambiguousNamesIn(q,snapshot).length){
    const gr=resolveGroupRef('',snapshot,q);
    const {student}=resolveStudentMention(q,snapshot);
    const wc=parseWeekdayClock(q);
    const pool=(snapshot.upcomingLessons||[]).filter((l:any)=>!['completed','cancelled'].includes(l.status)
      &&((gr&&l.group===gr.name)||(student&&(l.group===student.group||l.studentId===student.id)))
      &&(wc.weekday===undefined||weekdayAr(l.date)===WD[wc.weekday])
      &&(!wc.time||l.time===wc.time));
    const target=/بكره|غدا/.test(t)?pool.find((l:any)=>l.date===snapshot.tomorrow):/النهارده|اليوم/.test(t)?pool.find((l:any)=>l.date===snapshot.today):pool[0];
    if(target) return {kind:'actions',reply:'تمام، راجع كارت التأكيد:',actions:[{type:'cancel_lesson',lessonId:target.id,label:'إلغاء حصة'} as any]};
  }
  if(/(خلص|كمل|انهي|complete)/.test(t)&&/حصه|حصتها|حصته/.test(t)&&!/تقرير/.test(t)&&!ambiguousNamesIn(q,snapshot).length){
    const gr=resolveGroupRef('',snapshot,q);
    const {student}=resolveStudentMention(q,snapshot);
    const nowTime=String(snapshot.now||'').slice(11,16);
    const wc=parseWeekdayClock(q);
    const pool=[...(snapshot.upcomingLessons||[]),...(snapshot.recentLessons||[])]
      .filter((l:any)=>!['completed','cancelled'].includes(l.status)
        &&(l.date<snapshot.today||(l.date===snapshot.today&&l.time<=nowTime))
        &&((gr&&l.group===gr.name)||(student&&(l.group===student.group||l.studentId===student.id)))
        &&(wc.weekday===undefined||weekdayAr(l.date)===WD[wc.weekday])
        &&(!wc.time||l.time===wc.time))
      .sort((a:any,b:any)=>(b.date+b.time).localeCompare(a.date+a.time));
    if(pool[0]) return {kind:'actions',reply:'تمام، راجع كارت التأكيد:',actions:[{type:'complete_lesson',lessonId:pool[0].id,label:'إكمال حصة'} as any]};
  }
  // Bulk English group names: «حوّل أسماء كل المجموعات للإنجليزي» —
  // deterministic app_command card, never a single-group rename.
  if(/(حول|خلي|ترجم|غير)/.test(t)&&/(كل|جميع)/.test(t)&&/(المجموعات|الجروبات|مجموعاتي|جروباتي)/.test(t)&&/(انجليزي|english)/.test(t)&&!isQuestionOnlyRequest(q))
    return {kind:'actions',reply:'تمام، راجع كارت التأكيد:',actions:[{type:'app_command',op:'englishize_group_names',label:'تحويل أسماء المجموعات للإنجليزي'} as any]};
  // Group price
  // «سعر الجروب كان 200 خليه 150»: the NEW price follows خليه/يبقى
  // (or من X لـ Y) — never grab the old price after سعر.
  // Explicit price phrasing only: a price word must anchor the
  // request, and the number must pass priceInContext — a grade
  // («جريد 9»), clock («الساعة 9») or count («باقة 4 حصص») number
  // is never grabbed as the new price.
  const priceWordHere=/(سعر|ثمن|تكلفه|price)/.test(t);
  const priceCand=priceWordHere?(arabicDigits(t).match(/(?:خليه|خليها|يبقى|يبقي|يصبح|بقى)\s*(?:بـ?\s*)?(-?\d+(?:\.\d+)?)/)
    ||arabicDigits(t).match(/من\s*-?\d+(?:\.\d+)?\s*(?:ل|الى|إلى)\s*(-?\d+(?:\.\d+)?)/)
    ||arabicDigits(t).match(/(?:سعر|ثمن|price).{0,40}?(-?\d+(?:\.\d+)?)/)):null;
  const priceM=priceCand&&priceInContext(q,Number(priceCand[1]))?priceCand:null;
  if(priceWordHere&&!priceM&&!/[؟?]/.test(q)&&/(خلي|خليه|خليها|set|غير|عدل)/.test(t)&&/(جروب|مجموعه|group|باقه)/.test(t)
    &&resolveGroupRef('',snapshot,q))
    return {kind:'actions',actions:[],reply:'السعر الجديد كام بالظبط؟ قولي «خلي سعر الجروب 150» مثلًا وأنا أجهز الكارت.'};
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
    const mutationHalf=t.split(/\s+و(?=[\u0600-\u06FF])|\s+(?:ثم|وبعدين|بعدين)\s+/).some((seg:string)=>{
      const cleaned=seg.replace(/^(افتح|روح|وديني|خدني|وريني)\s+/,'')
        .replace(/التسجيلات|التقارير|شهادات|رابط|بوابه|الواجب|حضور|كلمه|سيت|نسخه احتياطيه|اضافه طالب|اضافه مجموعه|اضافه حصه/g,'');
      return MUTATION_VERBS.test(cleaned);
    });
    if(mutationHalf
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
  // ---- wider actions, deterministic local phrasings ----
  if(/(مؤقت|تايمر)/.test(t)&&snapshot.activeTimer){
    const op=/(كمل|استكمل)/.test(t)||/شغل.*تاني/.test(t)?'resume':/(انهي|خلص|اقفل)/.test(t)?'end':/(الغ|كنسل)/.test(t)?'cancel':/(وقف|اوقف|وقف مؤقت|pause)/.test(t)?'pause':null;
    if(op) return {kind:'actions',reply:'تمام، راجع كارت التأكيد:',actions:[{type:'lesson_timer',op,label:'مؤقت الحصة'} as any]};
  }
  if(/(شغل|ابدأ|ابدا|start)/.test(t)&&/(مؤقت|تايمر)/.test(t)){
    const nowTime=String(snapshot.now||'').slice(11,16);
    const pool=(snapshot.upcomingLessons||[]).filter((l:any)=>l.date===snapshot.today&&!['completed','cancelled'].includes(l.status));
    const target=pool.filter((l:any)=>l.time<=nowTime).pop()||pool[0];
    if(target) return {kind:'actions',reply:'تمام، راجع كارت التأكيد:',actions:[{type:'start_lesson_timer',lessonId:target.id,label:'بدء مؤقت الحصة'} as any]};
    return {kind:'actions',actions:[],reply:'مفيش حصة النهاردة أشغل مؤقتها.'};
  }
  if(/(امسح|شيل|نضف)/.test(t)&&/اشعارات/.test(t))
    return {kind:'actions',reply:'تمام، راجع كارت التأكيد:',actions:[{type:'clear_notifications',label:'مسح الإشعارات'} as any]};
  if(/(جدد|اعاده جدوله|اعد جدوله|rebuild)/.test(t)&&/(اشعارات|تنبيهات)/.test(t))
    return {kind:'actions',reply:'تمام، راجع كارت التأكيد:',actions:[{type:'rebuild_notifications',label:'إعادة جدولة التنبيهات'} as any]};
  if(/(اتحقق|تحقق|راجع سلامه)/.test(t)&&/(نسخه|بيانات|backup)/.test(t))
    return {kind:'actions',reply:'تمام، راجع كارت التأكيد:',actions:[{type:'verify_backup',label:'التحقق من سلامة البيانات'} as any]};
  if(/مزامنه (ال)?تلقائيه/.test(t)&&/(شغل|فعل|افتح|اقفل|اوقف|وقف|عطل)/.test(t))
    return {kind:'actions',reply:'تمام، راجع كارت التأكيد:',actions:[{type:'set_auto_sync',enabled:/(شغل|فعل|افتح)/.test(t),label:'المزامنة التلقائية'} as any]};
  if(/^(زامن|مزامنه دلوقتي|sync now)/.test(t)) return {kind:'actions',reply:'تمام، راجع كارت التأكيد:',actions:[{type:'sync_now',label:'مزامنة'} as any]};
  if(/نسخه احتياطيه/.test(t)&&/(اعمل|خد|انشئ|backup)/.test(t)) return {kind:'actions',reply:'تمام، راجع كارت التأكيد:',actions:[{type:'backup_now',label:'نسخة احتياطية'} as any]};
  if(/حدّث البيانات|حدث البيانات|refresh/.test(t)) return {kind:'actions',reply:'تمام، راجع كارت التأكيد:',actions:[{type:'refresh_data',label:'تحديث البيانات'} as any]};
  const todoM=q.match(/^(?:ضيف|اضف|اعمل)\s+(?:مهمة|مهمه|todo)\s+(.+)$/i);
  if(todoM) return {kind:'actions',reply:'تمام، راجع كارت التأكيد:',actions:[{type:'add_todo',text:todoM[1].trim(),label:'إضافة مهمة'} as any]};
  return null;
}

// ------------------------------------------- live program-connected data
// Internet-connected smartness inside free limits (2026-12-20): weather
// from the existing free Open-Meteo cache/fetch (city coordinates only —
// no student/personal data ever leaves the device), prayer computed
// locally for THIS moment, sync/recording status from the snapshot.
// Every live value carries its age so Boody says «آخر تحديث من X»
// instead of presenting a stale snapshot as current.
export interface LiveProgramData {
  asOf: string; online: boolean | null; cityAr: string;
  weather: { labelAr: string; temperature: number; apparent: number; humidity: number; windKmh: number; todayMax: number | null; todayMin: number | null; fetchedAt: number; ageMinutes: number; stale: boolean } | null;
  prayer: { nextLabelAr: string; nextTime: string; minutesUntil: number; isTomorrow: boolean; today: { name: string; labelAr: string; time: string }[] } | null;
  sync: { auto: any; ready: any; lastBackup: any };
}
const ageAr = (ms: number) => {
  const min = Math.max(0, Math.round(ms / 60000));
  if (min < 1) return 'دلوقتي';
  if (min < 60) return `من ${min} دقيقة`;
  const h = Math.floor(min / 60);
  return h < 24 ? `من ${h} ساعة${min % 60 ? ` و${min % 60} دقيقة` : ''}` : `من ${Math.floor(h / 24)} يوم`;
};
/** Pure-ish collector: d.live (tests / a future view refresh) wins;
 * otherwise weather = existing cache, prayer = computed now. */
export function collectLiveProgramData(d: any = {}, now = new Date()): LiveProgramData {
  if (d?.live && typeof d.live === 'object' && d.live.asOf) return d.live;
  let cityAr = 'القاهرة'; let weather: LiveProgramData['weather'] = null;
  let prayer: LiveProgramData['prayer'] = null;
  try {
    const settings = getWorshipSettings();
    const city = getCityById(settings.cityId); cityAr = city.nameAr;
    const w = d?.weatherNow ?? readCachedWeather(city.id);
    if (w && Number.isFinite(w.temperature)) weather = {
      labelAr: WEATHER_LABELS[w.kind as keyof typeof WEATHER_LABELS]?.ar || 'مش واضح',
      temperature: Math.round(w.temperature), apparent: Math.round(w.apparentTemperature),
      humidity: Math.round(w.humidity), windKmh: Math.round(w.windKmh),
      todayMax: w.todayMax == null ? null : Math.round(w.todayMax),
      todayMin: w.todayMin == null ? null : Math.round(w.todayMin),
      fetchedAt: w.fetchedAt, ageMinutes: Math.max(0, Math.round((now.getTime() - w.fetchedAt) / 60000)),
      stale: weatherIsStale(w, now.getTime()),
    };
    const opts = { cityId: settings.cityId, asrMethod: settings.asrMethod };
    const next = getNextPrayer(now, opts);
    prayer = {
      nextLabelAr: next.labelAr, nextTime: formatPrayerTime24(next.time),
      minutesUntil: next.minutesUntil, isTomorrow: next.isTomorrow,
      today: getPrayerTimesForDate(now, opts).list.map(p => ({ name: p.name, labelAr: p.labelAr, time: formatPrayerTime24(p.time) })),
    };
  } catch { /* worship data unavailable: live stays honest-null */ }
  return {
    asOf: `${localDate(now)} ${hhmm(now.getHours() * 60 + now.getMinutes())}`,
    online: typeof d?.online === 'boolean' ? d.online
      : (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean' ? navigator.onLine : null),
    cityAr, weather, prayer,
    sync: { auto: d?.autoSyncEnabled, ready: d?.isSyncReady, lastBackup: d?.lastBackupTime },
  };
}
let weatherRefreshInFlight: Promise<any> | null = null;
/** Real re-fetch (free Open-Meteo, city coords only), deduped. Resolves
 * to the fresh weather or null offline/on failure — never throws. */
export function refreshBoodyWeather(fetchImpl?: typeof fetch): Promise<any> {
  if (weatherRefreshInFlight) return weatherRefreshInFlight;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return Promise.resolve(null);
  weatherRefreshInFlight = (async () => {
    try { return await fetchWeather(getCityById(getWorshipSettings().cityId), fetchImpl); }
    catch { return null; }
    finally { weatherRefreshInFlight = null; }
  })();
  return weatherRefreshInFlight;
}
/** Async live answer for callers that can await: refreshes stale
 * weather FIRST, then answers from the fresh cache. */
export async function boodyLiveAnswer(question: string, s: any, fetchImpl?: typeof fetch): Promise<string | null> {
  if (isLiveDataQuestion(question) === 'weather') {
    const live = collectLiveProgramData({}, new Date());
    const fetched = (!live.weather || live.weather.stale) ? await refreshBoodyWeather(fetchImpl) : null;
    const fresh = { ...s, live: collectLiveProgramData({ weatherNow: fetched || undefined, autoSyncEnabled: s?.sync?.auto, isSyncReady: s?.sync?.ready, lastBackupTime: s?.sync?.lastBackup }, new Date()) };
    return localInstantAnswer(question, fresh);
  }
  return localInstantAnswer(question, s);
}
export type LiveQuestionKind = 'weather' | 'prayer' | 'sync' | 'recordings' | 'online' | 'web' | null;
/** Which live-connected bucket a question falls in (null = normal). */
export function isLiveDataQuestion(q: string): LiveQuestionKind {
  const t = normalizeEgyptianText(q);
  if (/افتح|روح|وديني|غير|عدل|الغ|ضيف|سجل|ابعت|هات|جيب|اسحب|زامن دلوقتي/.test(t)) return null;
  if (/الجو|الطقس|درجه الحراره|هتمطر|فيه مطر|الجو حر|الجو برد|الجو عامل/.test(t)) return 'weather';
  if (/الصلاه الجايه|صلاه ايه|المغرب امتي|العشا امتي|العشاء امتي|الفجر امتي|الظهر امتي|العصر امتي|الشروق امتي|مواقيت الصلاه|اذان ايه|الاذان امتي/.test(t)) return 'prayer';
  if (/المزامنه شغاله|حاله المزامنه|اخر نسخه|اخر باك اب|النسخه الاحتياطيه امتي|متزامن/.test(t)) return 'sync';
  if (/التسجيلات ناقصه|كام تسجيل ناقص|حاله التسجيلات|تسجيلات مش مربوطه/.test(t)) return 'recordings';
  if (/النت شغال|فيه نت|الانترنت شغال|انا اونلاين|انا اوفلاين/.test(t)) return 'online';
  if (needsWebKnowledge(q)) return 'web';
  return null;
}
/** Questions whose answer lives on the live web (news/prices/scores/
 * «latest») — NOT in program data and NOT in model memory reliably.
 * Grounding status (checked 2026-12-20): the installed firebase/ai SDK
 * types DO expose a googleSearch tool, but the existing free
 * generateAiText path (aiLogicService getAiTextModel) enables no tools,
 * and Search grounding on the Gemini Developer API is quota/billing
 * gated beyond the free allowance — enabling it could spend money,
 * which Abdo forbade. So Boody must say so honestly, never fake it. */
export const WEB_GROUNDING_STATUS = 'not-enabled-free-tier-unverified' as const;
export function needsWebKnowledge(q: string): boolean {
  const t = normalizeEgyptianText(q);
  return /اخر الاخبار|اخبار النهارده|سعر الدولار|سعر الذهب|سعر الدهب|نتيجه الماتش|الماتش خلص كام|ابحث في النت|ابحث علي النت|دور في النت|دور علي النت|من الانترنت|اخر اصدار|احدث اصدار|مين كسب النهارده/.test(t);
}
/** Intent + entity extraction in one pass (Egyptian-normalised):
 * student (unique only, candidates when ambiguous), group, weekday/
 * clock, amount in money context, grade. Never invents: absent = absent. */
export function extractBoodyEntities(question: string, snapshot: any) {
  const { student, candidates } = resolveStudentMention(question, snapshot);
  const group = resolveGroupRef('', snapshot, question);
  const wc = parseWeekdayClock(question);
  const t = normalizeEgyptianText(question);
  const money = t.match(/(?:دفع|دفعت|سعر|باقه|مستحق|جنيه|فلوس)[^0-9]{0,20}(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*جنيه/);
  return {
    student: student ? { id: student.id, name: student.name } : null,
    studentCandidates: (candidates || []).map((c: any) => c.name),
    group: group ? { id: group.id, name: group.name } : null,
    weekday: wc.weekday, fromWeekday: wc.fromWeekday, time: wc.time,
    amount: money ? Number(money[1] || money[2]) : undefined,
    grade: extractGrade(question),
    intent: classifyIntent(question),
    liveKind: isLiveDataQuestion(question),
  };
}
/** Follow-up resolution: «طب وهي؟ / طب وبكرة؟ / وكام؟» inherits the
 * previous user question; a self-contained question passes through. */
export function resolveFollowUpQuestion(question: string, history: { role: string; text: string }[]): string {
  const q = String(question || '').trim();
  const lastUser = [...(history || [])].reverse().find(h => h.role === 'user' && String(h.text || '').trim() !== q)?.text || '';
  if (!lastUser) return q;
  const nq = normalizeEgyptianText(q);
  const wordsQ = nq.split(' ').filter(Boolean);
  // A short self-contained command («الغي حصة جودي») is NOT a
  // follow-up — inheriting the previous question poisoned intent,
  // ambiguity and named-student context with the old topic.
  const isFollow = /^(طب|وهي|وهو|وده|ودي|وبكره|والنهارده|الغيها|غيرها|ارشفه|ارشفيها|امسحها|احذفها)/.test(nq)
    || (wordsQ.length <= 3 && /^(كام|امتي|فين|ليه|ازاي|مين|ايه|كمل|وبعدين|يعني)/.test(nq));
  return isFollow ? `${lastUser} ${q}` : q;
}

// ------------------------------------------------- stage 6: quota saving
/** Common questions answered locally from verified insights — zero quota. */
export function localInstantAnswer(question: string, s: any, history: { role: string; text: string }[] = [], pendingActions: any[] = []): string | null {
  const t = norm(question); const i = s.insights || {};
  // ---- Named-student answers from data, never navigation ----
  // Screenshot 2026-12-20: «مظهرتش ليه في الكالندر» / «في جودي محمود
  // عارفها» / «ميعادها إمتى» all opened pages. Pronouns (ها/هي) resolve
  // from the last named student in the conversation history.
  {
    const resolveNamed = (text: string) => resolveStudentMention(text, s);
    let { student, candidates } = resolveNamed(question);
    const corrStudent = resolveCorrectionStudent(question, s);
    if (corrStudent) { student = corrStudent; candidates = [corrStudent]; }
    if (!student) {
      // Explicit bare shared name («إمتى حصة جودي؟») asks, even with
      // history — only pronouns inherit silently.
      const explicitBare = candidates.length > 1
        && candidates.some((c: any) => [c.name, c.nameEn].some((n: any) => n && t.includes(norm(String(n).split(/\s+/)[0]))))
        && !/(ليها|لها|ليه|له|ميعادها|ميعاده|حصتها|حصته|عارفها|عارفه)/.test(t);
      const histStudent = explicitBare ? null : resolveHistoryStudent(history, s, question);
      if (histStudent && (!candidates.length || candidates.some((c: any) => c.id === histStudent.id))) {
        student = histStudent; candidates = [histStudent];
      }
    }
    const groupOf = student ? (s.groups || []).find((g: any) => !g.archived && g.name === student.group) : null;
    const lessonsOf = student ? [...(s.upcomingLessons || []), ...(s.recentLessons || [])]
      .filter((l: any) => l.status !== 'cancelled'
        && (l.studentId === student.id || (groupOf && l.groupId === groupOf.id) || l.group === student.group))
      .sort((a: any, b: any) => (a.date + a.time).localeCompare(b.date + b.time)) : [];
    const nowTime = String(s.now || '').slice(11, 16);
    const nextL = lessonsOf.find((l: any) => l.status !== 'completed'
      && (l.date > s.today || (l.date === s.today && (!nowTime || l.time >= nowTime))));
    const profile = student ? (s.studentProfiles || []).find((p: any) => p.name === student.name) : null;
    const slotText = groupOf?.slots?.length
      ? groupOf.slots.map((sl: any) => `${WD[sl.weekday] || ''} ${sl.time || ''}`.trim()).join('، ') : '';
    // Why isn't it in the calendar?
    if (/(مظهرتش|مش باينه|مش ظاهره|مش موجوده|مش في الكالندر|مش في الجدول|ليه.*(كالندر|جدول))/.test(t)) {
      const pendingLesson = (pendingActions || []).find((a: any) => a.type === 'add_lesson');
      if (pendingLesson)
        return `الحصة لسه ما اتسجلتش في الكالندر لأن كارت التأكيد لسه مستني تأكيدك — دوس «نفذ» على الكارت وهتظهر ${weekdayAr(pendingLesson.date)} ${pendingLesson.date} الساعة ${pendingLesson.time}.`;
      if (student) {
        const todayL = lessonsOf.find((l: any) => l.date === s.today);
        if (todayL)
          return `حصة ${student.name} موجودة في الكالندر النهاردة ${s.today} الساعة ${todayL.time} (${todayL.group}). لو مش باينة عندك حدّث الصفحة، ولو عايز أفتح الجدول قولي «افتح الجدول».`;
        return `مفيش حصة متسجلة لـ ${student.name} النهاردة في الكالندر${nextL ? `، وأقرب حصة ليها ${nextL.weekday || weekdayAr(nextL.date)} ${nextL.date} الساعة ${nextL.time}` : ''}. غالبًا كارت التأكيد ما اتأكدش، فالحصة ما اتسجلتش أصلًا. قولي «أبدأ حصة ${student.name} الساعة كذا» وأكد الكارت.`;
      }
      return 'مش شايف الحصة دي متسجلة في الكالندر. قولي اسم الطالب والوقت وأنا أراجع وأجهز كارت التأكيد.';
    }
    // School distribution card (2026-12-25): «كام طالب في كل
    // مدرسة؟» / «توزيع المدارس» — same numbers as the Übersicht
    // card, counted in code from recorded schools only.
    if (/(توزيع المدارس|كارت المدارس|كام طالب في كل مدرسه|كام واحد في كل مدرسه|عدد الطلاب في كل مدرسه|المدارس عندي كام|كام مدرسه عندي)/.test(t)
      && !/(خلي|غير|عدل|سجل|حط|ضيف|امسح|شيل)/.test(t)) {
      const counts = new Map<string, number>();
      let unrecorded = 0;
      for (const x of (s.students || [])) {
        if (x.archived) continue;
        const name = String(x.school || '').trim();
        if (name) counts.set(name, (counts.get(name) || 0) + 1);
        else unrecorded++;
      }
      if (!counts.size)
        return `لسه مفيش مدارس مسجلة لطلابك${unrecorded ? ` (${unrecorded} طالب من غير مدرسة)` : ''} — قولي «مدرسة فلان هي كذا» وأسجلها، وكارت توزيع المدارس في Übersicht هيبينها على طول.`;
      const parts = [...counts.entries()].sort((a, b) => b[1] - a[1])
        .map(([name, n]) => `${name}: ${n} طالب`);
      return `توزيع المدارس: ${parts.join('، ')}${unrecorded ? `، و${unrecorded} طالب لسه من غير مدرسة مسجلة` : ''}. الكارت نفسه في Schüler ← Übersicht، ودوس على أي مدرسة يعرض طلابها.`;
    }
    // Which school? «مدرسة ريتال إيه؟» / «ريتال مدرستها إيه؟» /
    // «مين في مدرسة الألسن؟» — from the recorded school only.
    if (/(مدرسه|مدرستها|مدرسته)/.test(t) && /(ايه|فين|مين|اسم|؟|\?)/.test(t)
      && !/(خلي|غير|عدل|سجل|حط|ضيف|امسح|شيل|هي\s+\S+\s*$)/.test(t)) {
      if (candidates.length > 1 && !student)
        return `تقصد مين فيهم؟ ${candidates.map((c: any) => c.name).join(' ولا ')}؟ اكتب الاسم الكامل.`;
      if (/^\s*مين/.test(t)) {
        const bySchool = (s.students || []).filter((x: any) => !x.archived && x.school
          && norm(String(x.school)).split(/\s+/).filter((w: string) => w.length > 2)
            .every((w: string) => t.includes(w)));
        if (bySchool.length)
          return `اللي مسجلين في ${bySchool[0].school}: ${bySchool.map((x: any) => x.name).join('، ')}.`;
        return 'مفيش طلاب مسجلين في المدرسة دي عندي لسه — قولي «مدرسة فلان هي كذا» وأسجلها.';
      }
      if (student)
        return student.school
          ? `مدرسة ${student.name} هي ${student.school}.`
          : `مدرسة ${student.name} مش مسجلة عندي لسه — قولي «مدرسة ${student.name} هي كذا» وأسجلها على طول.`;
    }
    // Which curriculum? «منهج ريتال إيه؟» / «ريتال منهجها إيه؟» /
    // «مين شغال منهج Dabei؟» — from the recorded curriculumType only,
    // never invented from the group/grade/book.
    if (/(منهج|منهجها|منهجه)/.test(t) && /(ايه|مين|اسم|شغال|؟|\?)/.test(t)
      && !/(خلي|غير|عدل|سجل|حط|ضيف|امسح|شيل)/.test(t)) {
      if (/^\s*مين/.test(t)) {
        const qToks = new Set(nameTokens(question));
        const byCurriculum = (s.students || []).filter((x: any) => !x.archived && x.curriculumType
          && nameTokens(String(x.curriculumType)).filter((w: string) => w.length > 1)
            .every((w: string) => qToks.has(w)));
        if (byCurriculum.length)
          return `اللي شغالين منهج ${byCurriculum[0].curriculumType}: ${byCurriculum.map((x: any) => x.name).join('، ')}.`;
        return 'مفيش طلاب مسجلين على المنهج ده عندي لسه — قولي «منهج فلان هي كذا» وأسجله.';
      }
      if (candidates.length > 1 && !student)
        return `تقصد مين فيهم؟ ${candidates.map((c: any) => c.name).join(' ولا ')}؟ اكتب الاسم الكامل.`;
      if (student)
        return student.curriculumType
          ? `منهج ${student.name} هي ${student.curriculumType}.`
          : `منهج ${student.name} مش مسجل عندي لسه — قولي «منهج ${student.name} هي كذا» وأسجله على طول.`;
    }
    // Do you know her/him?
    if (/(عارفها|عارفه|عارفهم|تعرفها|تعرفه|تعرف|عارف)/.test(t) && !/(ابدا|سجل|ضيف|الغي|غير)/.test(t)) {
      if (candidates.length > 1 && !student)
        return `فيه أكتر من طالب بالاسم ده: ${candidates.map((c: any) => c.name).join('، ')}. تقصد مين بالكامل؟`;
      if (student)
        return `أيوه، عارف ${student.name}${student.group ? ` في جروب ${student.group}` : ''}${student.grade ? ` (${student.grade})` : ''}${student.school ? `، ومدرستها ${student.school}` : ''}${student.curriculumType ? `، ومنهجها ${student.curriculumType}` : ''}${nextL ? `، وحصتها الجاية ${nextL.weekday || weekdayAr(nextL.date)} ${nextL.date} الساعة ${nextL.time}` : slotText ? `، وميعادها الثابت ${slotText}` : ''}.`;
      if (/(عارفها|عارفه|تعرفها|تعرفه)/.test(t))
        return 'مش متأكد تقصد مين — قولي الاسم الكامل وأنا أجاوبك من بياناته على طول.';
    }
    // When is her/his appointment?
    if (/(ميعادها|ميعاده|موعدها|امتي حصتها|امتي حصته|حصتها امتي|حصته امتي)/.test(t)
      || (/امتي/.test(t) && (student || candidates.length > 1) && /حصه|ميعاد/.test(t))) {
      if (candidates.length > 1 && !student)
        return `فيه أكتر من طالب بالاسم ده: ${candidates.map((c: any) => c.name).join('، ')}. تقصد مين بالكامل؟`;
      if (student) {
        if (nextL) return `ميعاد ${student.name} الجاي: ${nextL.weekday || weekdayAr(nextL.date)} ${nextL.date} الساعة ${nextL.time}${slotText ? `، وميعادها الثابت ${slotText}` : ''}.`;
        if (profile?.nextLesson) return `ميعاد ${student.name} الجاي: ${profile.nextLesson}.`;
        if (slotText) return `ميعاد ${student.name} الثابت: ${slotText}، ومفيش حصة جاية متسجلة في الكالندر دلوقتي.`;
        return `مفيش ميعاد جاي متسجل لـ ${student.name} في الكالندر دلوقتي.`;
      }
      return 'ميعاد مين؟ قولي اسم الطالب الكامل وأنا أقولك ميعاده من الجدول.';
    }
  if (student && /(دفعت|دفع|عليها فلوس|عليه فلوس|مستحق)/.test(t) && !/(سجل|ضيف|اعمل)/.test(t)) {
      const mine = (s.duePayments || []).filter((x: any) => x.studentId === student.id);
      const total = mine.reduce((sum: number, x: any) => sum + (x.remaining || 0), 0);
      return total > 0
      ? `${student.name} عليها مستحق ${total} جنيه لسه ما اتدفعش.`
      : `مفيش مستحق باين على ${student.name} دلوقتي.`;
  }
  }
  if (/^(ها|ها عملت ايه|عملت ايه|ها ظهرت|ظهرت)(\s|$|[؟?])/.test(t)) {
    if ((pendingActions || []).length)
      return `لسه مستني تأكيدك على الكارت: ${pendingActions.map((a: any) => a.label || a.type).join('، ')}. دوس «نفذ» على الكارت أو قولي «نفذ»، ولو مش عايزه قولي «الغي الكارت».`;
    return 'مفيش كارت تأكيد مستني دلوقتي، وآخر حاجة اتنفذت باينة في «آخر تنفيذ» فوق الشات.';
  }
  // Live-connected answers first — fresh values + honest age, zero quota.
  const liveKind = isLiveDataQuestion(question);
  if (liveKind) {
    const live: LiveProgramData = s.live?.asOf ? s.live : collectLiveProgramData({ autoSyncEnabled: s.sync?.auto, isSyncReady: s.sync?.ready, lastBackupTime: s.sync?.lastBackup }, new Date());
    if (liveKind === 'weather') {
      const w = live.weather;
      if (!w) {
        if (live.online === false) return 'إنت أوفلاين دلوقتي ومفيش طقس محفوظ عندي، فمش هخترع درجة حرارة. لما النت يرجع اسألني تاني.';
        void refreshBoodyWeather();
        return 'بجيب الجو دلوقتي من النت — اسألني تاني بعد ثواني وهقولك بالظبط.';
      }
      if (w.stale && live.online !== false) void refreshBoodyWeather();
      const range = w.todayMax != null && w.todayMin != null ? `، النهاردة بين ${w.todayMin} و${w.todayMax}` : '';
      const fresh = w.stale ? ` (آخر تحديث ${ageAr(w.ageMinutes * 60000)}${live.online === false ? ' وإنت أوفلاين' : ' وبحدّثه دلوقتي'})` : ` (آخر تحديث ${ageAr(w.ageMinutes * 60000)})`;
      const tomorrowNote = /بكره|غدا/.test(norm(question)) ? ' ده جو النهاردة، ومعنديش توقع بكرة بدقة من البيانات اللي عندي.' : '';
      return `الجو في ${live.cityAr} ${w.labelAr}، الحرارة ${w.temperature}° والمحسوسة ${w.apparent}°${range}${fresh}.${tomorrowNote}`;
    }
    if (liveKind === 'prayer' && live.prayer) {
      const PRAYER_ALIASES: Record<string, PrayerName> = { فجر: 'fajr', شروق: 'sunrise', ظهر: 'dhuhr', ضهر: 'dhuhr', عصر: 'asr', مغرب: 'maghrib', عشاء: 'isha', عشا: 'isha' };
      const named = Object.entries(PRAYER_ALIASES)
        .find(([alias]) => normalizeEgyptianText(question).includes(alias))?.[1];
      const hit = named && live.prayer.today.find(p => p.name === named);
      if (hit && named !== undefined && !/الجايه|ايه/.test(normalizeEgyptianText(question)))
        return `${hit.labelAr} النهاردة الساعة ${hit.time} في ${live.cityAr}. والصلاة الجاية ${live.prayer.nextLabelAr} ${live.prayer.nextTime}${live.prayer.isTomorrow ? ' بكرة' : ''} (بعد ${live.prayer.minutesUntil} دقيقة).`;
      return `الصلاة الجاية ${live.prayer.nextLabelAr} الساعة ${live.prayer.nextTime}${live.prayer.isTomorrow ? ' بكرة' : ''} — بعد ${live.prayer.minutesUntil} دقيقة، بتوقيت ${live.cityAr}.`;
    }
    if (liveKind === 'sync') {
      const lb = live.sync.lastBackup;
      const lbMs = typeof lb === 'number' ? lb : (lb ? Date.parse(String(lb)) : NaN);
      const backup = Number.isFinite(lbMs) && lbMs > 0 ? `، وآخر نسخة احتياطية ${ageAr(Date.now() - lbMs)}` : '، ومفيش نسخة احتياطية باينة عندي';
      return `المزامنة ${live.sync.auto ? 'التلقائية شغالة' : 'التلقائية مقفولة'}${live.sync.ready ? ' والجهاز جاهز للمزامنة' : ' والجهاز مش جاهز للمزامنة دلوقتي'}${backup}. البيانات اللي بجاوب منها لحد ${live.asOf}.`;
    }
    if (liveKind === 'recordings') {
      const missing = s.recordings?.missing || [];
      return missing.length
        ? `${missing.length} حصة خلصت وتسجيلها لسه مش مربوط: ${missing.slice(0, 4).join('، ')}${missing.length > 4 ? '…' : ''}. قولي «هات التسجيلات» وأجيبها من Grain بعد تأكيدك.`
        : 'كل الحصص اللي خلصت قريب تسجيلها مربوط، مفيش تسجيل ناقص باين عندي.';
    }
    if (liveKind === 'online')
      return live.online === null ? 'مش قادر أتأكد من حالة النت من هنا.' : live.online ? 'أيوه، النت شغال دلوقتي.' : 'لا، إنت أوفلاين دلوقتي — الأسئلة المحلية شغالة والباقي لما النت يرجع.';
    if (liveKind === 'web')
      return 'دي معلومة من النت المباشر (أخبار/أسعار/نتائج)، وأنا مش موصول ببحث ويب مباشر في الخطة المجانية، فمش هخترعها لك. اللي أقدر أجاوب عليه بدقة: بيانات برنامجك، الجو، مواقيت الصلاة، وحالة المزامنة والتسجيلات.';
  }
  // «بكرة» is ALWAYS tomorrow's computed date/weekday (2026-12-19 bug:
  // a stale/model reply said «بكرة الجمعة 2026-12-19» on Saturday 19th;
  // correct answer was الأحد 2026-12-20). Never let the model/cache say it.
  const namedForDay = () => {
    const qTok = questionTokenSet(question);
    const students = (s.students || []).filter((st: any) => !st.archived
      && nameTokens(`${st.name || ''} ${st.nameEn || ''}`).some((tok: string) => tok.length > 2 && qTok.has(tok)));
    const groups = new Set(students.map((st: any) => st.group).filter(Boolean));
    (s.groups || []).forEach((g: any) => {
      if (!g.archived && nameTokens(String(g.name || '')).filter((tok: string) => tok.length > 2)
        .every((tok: string) => qTok.has(tok)) && nameTokens(String(g.name || '')).length) groups.add(g.name);
    });
    return groups.size ? groups : null;
  };
  if (/بكره|غدا/.test(t) && !/بعد بكره|حضر|تحضير|غير|انقل|اجل|الغ|ضيف|سجل|دفع|فلوس|مستحق|مدفعش|واجب|غايب|غياب/.test(t)) {
    const namedGroups = namedForDay();
    const list = (s.upcomingLessons || []).filter((l: any) => l.date === s.tomorrow && !['completed', 'cancelled'].includes(l.status)
      && (!namedGroups || namedGroups.has(l.group)));
    const names = list.slice(0, 4).map((l: any) => `${l.group} ${l.time}`).join('، ');
    return `بكرة ${s.tomorrowWeekday} ${s.tomorrow} عندك ${namedGroups ? list.length : i.tomorrowCount} حصة${names ? `، أولها ${names}` : ''}${list.length > 4 ? '…' : ''}.`;
  }
  if (/النهارده|اليوم/.test(t) && /عندي|ايه|حصص|جدول/.test(t) && !/حضر|تحضير|غير|انقل|اجل|الغ|ضيف|سجل|دفع|فلوس|مستحق|مدفعش|واجب/.test(t)) {
    const namedGroups = namedForDay();
    if (namedGroups) {
      const list = (s.upcomingLessons || []).filter((l: any) => l.date === s.today && !['completed', 'cancelled'].includes(l.status) && namedGroups.has(l.group));
      const names = list.slice(0, 4).map((l: any) => `${l.group} ${l.time}`).join('، ');
      return `النهاردة ${s.todayWeekday} ${s.today} عندك ${list.length} حصة${names ? `، أولها ${names}` : ''}.`;
    }
    return `النهاردة ${s.todayWeekday} ${s.today} عندك ${i.todayCount} حصة${i.todayFirst ? `، أولها ${i.todayFirst}` : ''}${i.todayLast && i.todayLast !== i.todayFirst ? ` وآخرها ${i.todayLast}` : ''}.`;
  }
  if (/الحصه الجايه|اول حصه|امتى الحصه|ميعاد الحصه الجايه/.test(t))
    return i.nextLesson ? `الحصة الجاية: ${i.nextLesson}.` : 'مفيش حصص جاية باينة عندي.';
  if (/مين عليه فلوس|مين لسه مدفعش|مين مدفعش|مين دفع ومين|المستحق كام|اجمالي المستحق|كام ليا بره|ليا فلوس عند مين|مين لسه عليه/.test(t) && !/بكره|غدا/.test(t)) {
    if (!i.dueCount) return 'مفيش فلوس مستحقة ليك باينة عندي.';
    // Names from the SAME canonical due cycles as the count/total —
    // never mix dueTotals with legacy duePayments names.
    const canon = (s.dueCyclesDetail || []).length
      ? [...s.dueCyclesDetail].sort((a: any, b: any) => (b.amountDue || 0) - (a.amountDue || 0))
        .slice(0, 6).map((x: any) => `${x.student} ${x.amountDue} جنيه`).join('، ')
      : '';
    const debtors = canon || [...(s.duePayments || [])].sort((a: any, b: any) => (b.remaining || 0) - (a.remaining || 0))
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
    // Balances/prices/recordings a cached reply could quote, + the
    // hour (time-relative answers must not live for 6 hours).
    (s.financeAccounts || []).map((x: any) => `${x.name}${x.balance}`),
    (s.groups || []).map((x: any) => `${x.name}${x.pricePerSession ?? ''}${x.price ?? ''}`),
    s.recordings?.missing || [], String(s.now || '').slice(0, 13),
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
  // «مين دفع ومين مدفعش» asks the due list from data, not an SMS scan.
  if (/مدفعش|عليه فلوس|المستحق/.test(t)) return false;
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
